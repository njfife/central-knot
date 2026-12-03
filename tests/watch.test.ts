// Linux recursive folder watcher (src/watch.ts watchTree): unreadable children at start, a file moved out as its folder locks,
// edits in a readable sibling, replacement at the same path, permission recovery, symlinked folders and loops, and silence after close.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { watchTree } from '../src/watch.ts';
import { lockPath, lockSkip, makeWritableTree, withLock } from './fslock.ts';

const skip = process.platform !== 'linux' ? 'Linux recursive folder watcher only' : lockSkip;

async function waitFor(holds: () => boolean, limitMs = 2000): Promise<boolean> {
  const end = Date.now() + limitMs;
  while (Date.now() < end) {
    if (holds()) return true;
    await wait(20);
  }
  return holds();
}

interface Fixture {
  dir: string;
  uncaught: string[];
  track(handle: { close(): void }): { close(): void };
}

async function withFixture(run: (fixture: Fixture) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join('/tmp', 'ck-watch-'));
  const handles: { close(): void }[] = [];
  const uncaught: string[] = [];
  const saved = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException');
  const trap = (error: Error) => { uncaught.push(`${(error as NodeJS.ErrnoException).code ?? 'ERR'}: ${error.message}`); };
  process.on('uncaughtException', trap);
  try {
    await run({
      dir,
      uncaught,
      track(handle) { handles.push(handle); return handle; },
    });
  } finally {
    for (const handle of handles) { try { handle.close(); } catch { /* already closed */ } }
    await wait(50);
    process.off('uncaughtException', trap);
    for (const listener of saved) process.on('uncaughtException', listener);
    await makeWritableTree(dir).catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}

test('starting with an unreadable child still watches a readable sibling', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const locked = join(root, 'locked');
    const sibling = join(root, 'ok');
    const file = join(sibling, 'SKILL.md');
    mkdirSync(locked, { recursive: true });
    mkdirSync(sibling, { recursive: true });
    writeFileSync(file, 'before');

    await withLock(locked, 'dir-unreadable', async () => {
      let sawMarker = false;
      track(watchTree(root, () => {
        if (readFileSync(file, 'utf8') === 'sibling-after-start') sawMarker = true;
      }));
      await wait(150);
      writeFileSync(file, 'sibling-after-start');
      assert.equal(await waitFor(() => sawMarker), true, 'edit in readable sibling should call back');
      assert.deepEqual(uncaught, []);
    });
  });
});

test('moving a file out and locking its folder in the same turn throws no uncaught exception', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const agents = join(dir, 'agents');
    const file = join(agents, 'reviewer.md');
    mkdirSync(agents, { recursive: true });
    writeFileSync(file, 'hello');

    track(watchTree(agents, () => {}));
    await wait(100);
    // Synchronous chmodSync keeps the move and the lock in one turn (lockPath awaits realpath first, letting the move event drain).
    renameSync(file, join(dir, 'reviewer.md'));
    chmodSync(agents, 0o000);
    try {
      await wait(250);
      assert.deepEqual(uncaught, []);
    } finally {
      chmodSync(agents, 0o755);
    }
  });
});

test('locking a child folder leaves edits in a readable sibling calling back', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const locked = join(root, 'locked');
    const nested = join(root, 'sibling', 'nested');
    const file = join(nested, 'SKILL.md');
    mkdirSync(locked, { recursive: true });
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(locked, 'SKILL.md'), 'locked');
    writeFileSync(file, 'initial');

    let armed = false;
    let sawMarker = false;
    track(watchTree(root, () => {
      if (armed && readFileSync(file, 'utf8') === 'sibling-only-marker') sawMarker = true;
    }));
    await wait(100);

    await withLock(locked, 'dir-unreadable', async () => {
      await wait(200);
      assert.deepEqual(uncaught, []);
      armed = true;
      writeFileSync(file, 'sibling-only-marker');
      assert.equal(await waitFor(() => sawMarker), true, 'nested edit in readable sibling should call back');
      assert.deepEqual(uncaught, []);
    });
  });
});

test('a folder replaced at the same path calls back on a later edit inside, and the old folder does not', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'notes');
    const deep = join(sub, 'deep');
    const other = join(root, 'other');
    const file = join(deep, 'SKILL.md');
    mkdirSync(deep, { recursive: true });
    mkdirSync(other, { recursive: true });
    writeFileSync(file, 'old');
    // Another link elsewhere reaches the inner folder, so pruning the replaced parent leaves the inner path in the map.
    symlinkSync(deep, join(other, 'alias'));

    const replacement = join(dir, 'replacement');
    mkdirSync(join(replacement, 'deep'), { recursive: true });
    writeFileSync(join(replacement, 'deep', 'SKILL.md'), 'fresh');

    let calls = 0;
    let sawMarker = false;
    track(watchTree(root, () => {
      calls++;
      try { if (readFileSync(file, 'utf8') === 'replaced-marker') sawMarker = true; } catch { /* mid-swap */ }
    }));
    await wait(100);

    const aside = join(dir, 'aside');
    renameSync(sub, aside);
    renameSync(replacement, sub);
    await wait(200);

    // Editing the moved-aside folder must not call back: its handle was dropped.
    const beforeAside = calls;
    writeFileSync(join(aside, 'deep', 'SKILL.md'), 'aside-edit');
    await wait(200);
    assert.equal(calls, beforeAside, 'moved-aside folder should no longer be watched');

    writeFileSync(file, 'replaced-marker');
    assert.equal(await waitFor(() => sawMarker), true, 'edit inside replaced folder should call back');
    assert.deepEqual(uncaught, []);
  });
});

test('a child folder made readable again calls back on a later edit inside', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'notes');
    const deep = join(sub, 'deep');
    const file = join(deep, 'SKILL.md');
    mkdirSync(deep, { recursive: true });
    writeFileSync(file, 'before');

    const unlock = await lockPath(sub, 'dir-unreadable');
    try {
      let sawMarker = false;
      track(watchTree(root, () => {
        try { if (readFileSync(file, 'utf8') === 'reopened-marker') sawMarker = true; } catch { /* locked */ }
      }));
      await wait(150);
      await unlock();
      await wait(200);

      writeFileSync(file, 'reopened-marker');
      assert.equal(await waitFor(() => sawMarker), true, 'edit inside reopened folder should call back');
      assert.deepEqual(uncaught, []);
    } finally {
      await unlock();
    }
  });
});

test('the watched root made unreadable and readable again calls back on a later nested edit', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'notes');
    const file = join(sub, 'SKILL.md');
    mkdirSync(sub, { recursive: true });
    writeFileSync(file, 'before');

    let sawMarker = false;
    track(watchTree(root, () => {
      try { if (readFileSync(file, 'utf8') === 'root-restored-marker') sawMarker = true; } catch { /* locked */ }
    }));
    await wait(100);

    const unlock = await lockPath(root, 'dir-unreadable');
    try {
      await wait(200);
      assert.deepEqual(uncaught, []);
      await unlock();
      await wait(200);

      writeFileSync(file, 'root-restored-marker');
      assert.equal(await waitFor(() => sawMarker), true, 'nested edit after root becomes readable again should call back');
      assert.deepEqual(uncaught, []);
    } finally {
      await unlock();
    }
  });
});

test('symlinked directories are watched once, loops end, and removing the link drops its target', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'sub');
    const ext = join(dir, 'ext');
    const nested = join(ext, 'nested');
    const extFile = join(nested, 'SKILL.md');
    const subFile = join(sub, 'once.txt');
    mkdirSync(sub, { recursive: true });
    mkdirSync(nested, { recursive: true });
    writeFileSync(subFile, 'initial');
    writeFileSync(extFile, 'initial');
    const link = join(root, 'linked');
    symlinkSync(ext, link);
    symlinkSync(root, join(sub, 'loop'));

    let calls = 0;
    let sawMarker = false;
    track(watchTree(root, () => {
      calls++;
      if (readFileSync(extFile, 'utf8') === 'linked-marker') sawMarker = true;
    }));
    await wait(150);

    // Keying by real path watches sub once despite the loop back to root (without realpath deduplication, Linux ELOOP attaches ~40 duplicates).
    const beforeSub = calls;
    writeFileSync(subFile, 'edited');
    await wait(150);
    const subCalls = calls - beforeSub;
    assert.ok(subCalls >= 1 && subCalls <= 4, `expected 1–4 callbacks for one edit in sub, got ${subCalls}`);

    writeFileSync(extFile, 'linked-marker');
    assert.equal(await waitFor(() => sawMarker), true, 'edit inside symlinked directory should call back');

    unlinkSync(link);
    await wait(200);
    const afterUnlink = calls;
    writeFileSync(extFile, 'after-unlink');
    await wait(200);
    assert.equal(calls, afterUnlink, 'unlinked external directory should no longer be watched');
    assert.deepEqual(uncaught, []);
  });
});

test('close stops further callbacks', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'notes');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(sub, 'SKILL.md'), 'before');

    let calls = 0;
    const handle = track(watchTree(root, () => { calls++; }));
    await wait(100);
    handle.close();
    await wait(100);

    calls = 0;
    writeFileSync(join(root, 'top.txt'), 'after');
    writeFileSync(join(sub, 'SKILL.md'), 'after');
    mkdirSync(join(root, 'fresh'), { recursive: true });
    writeFileSync(join(root, 'fresh', 'new.txt'), 'after');
    await wait(250);
    assert.equal(calls, 0, 'no callbacks should arrive after close()');
    assert.deepEqual(uncaught, []);
  });
});

test('a missing or unreadable root at start throws nothing and closes cleanly', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const locked = join(dir, 'locked-root');
    mkdirSync(locked, { recursive: true });
    await withLock(locked, 'dir-unreadable', async () => {
      track(watchTree(join(dir, 'missing-root'), () => {}));
      track(watchTree(locked, () => {}));
      await wait(100);
      assert.deepEqual(uncaught, []);
    });
  });
});

test('a symlink to a file watches its target folder non-recursively and drops it when unlinked', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const agents = join(dir, 'agents');
    const outside = join(dir, 'outside');
    const outsideSub = join(outside, 'nested');
    const target = join(outside, 'inspector.md');
    const nestedFile = join(outsideSub, 'sub.txt');
    const link = join(agents, 'inspector.md');
    mkdirSync(agents, { recursive: true });
    mkdirSync(outsideSub, { recursive: true });
    writeFileSync(target, 'initial');
    writeFileSync(nestedFile, 'sub-initial');
    symlinkSync(target, link);

    let calls = 0;
    let sawEdit = false;
    let sawAtomic = false;
    track(watchTree(agents, () => {
      calls++;
      try {
        const text = readFileSync(target, 'utf8');
        if (text === 'linked-file-edit') sawEdit = true;
        if (text === 'linked-file-atomic') sawAtomic = true;
      } catch { /* mid-replace */ }
    }));
    await wait(150);

    writeFileSync(target, 'linked-file-edit');
    assert.equal(await waitFor(() => sawEdit), true, 'in-place edit at linked file target should call back');

    const tmp = join(outside, 'inspector.md.tmp');
    writeFileSync(tmp, 'linked-file-atomic');
    renameSync(tmp, target);
    assert.equal(await waitFor(() => sawAtomic), true, 'atomic save replacing linked file target should call back');

    // Only the target file's own parent directory is watched (non-recursively), not subdirectories inside it.
    await wait(150);
    const beforeNested = calls;
    writeFileSync(nestedFile, 'sub-edited');
    await wait(200);
    assert.equal(calls, beforeNested, 'subdirectory of linked file parent should not be watched');

    unlinkSync(link);
    await wait(200);
    const afterUnlink = calls;
    writeFileSync(target, 'after-unlink');
    await wait(200);
    assert.equal(calls, afterUnlink, 'target parent folder should stop watching once the file link is removed');
    assert.deepEqual(uncaught, []);
  });
});

test('removing one of two links in different folders keeps watching the shared target until the last link is removed', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const archived = join(root, 'archived');
    const outside = join(dir, 'outside', 'linked');
    const deep = join(outside, 'deep');
    const file = join(deep, 'SKILL.md');
    const alias = join(archived, 'alias');
    const zlink = join(root, 'zlink');
    mkdirSync(archived, { recursive: true });
    mkdirSync(deep, { recursive: true });
    writeFileSync(file, 'initial');
    symlinkSync(outside, alias);
    symlinkSync(outside, zlink);

    let calls = 0;
    let sawBoth = false;
    let sawRemaining = false;
    track(watchTree(root, () => {
      calls++;
      const text = readFileSync(file, 'utf8');
      if (text === 'both-links-marker') sawBoth = true;
      if (text === 'remaining-link-marker') sawRemaining = true;
    }));
    await wait(150);

    writeFileSync(file, 'both-links-marker');
    assert.equal(await waitFor(() => sawBoth), true, 'edit while both links exist should call back');

    unlinkSync(alias);
    await wait(200);
    writeFileSync(file, 'remaining-link-marker');
    assert.equal(await waitFor(() => sawRemaining), true, 'edit through remaining link should still call back after first link is removed');

    unlinkSync(zlink);
    await wait(200);
    const afterLast = calls;
    writeFileSync(file, 'after-last-link');
    await wait(200);
    assert.equal(calls, afterLast, 'shared target should stop watching once the last link is removed');
    assert.deepEqual(uncaught, []);
  });
});

test('a directory link added later upgrades a linked file parent to watch its subdirectories', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'root');
    const outside = join(dir, 'outside');
    const nested = join(outside, 'nested');
    const target = join(outside, 'inspector.md');
    const nestedFile = join(nested, 'sub.txt');
    mkdirSync(root, { recursive: true });
    mkdirSync(nested, { recursive: true });
    writeFileSync(target, 'initial');
    writeFileSync(nestedFile, 'sub-initial');
    symlinkSync(target, join(root, 'inspector.md'));

    let sawNested = false;
    track(watchTree(root, () => {
      if (readFileSync(nestedFile, 'utf8') === 'upgraded-nested') sawNested = true;
    }));
    await wait(150);

    symlinkSync(outside, join(root, 'linked-dir'));
    await wait(200);
    writeFileSync(nestedFile, 'upgraded-nested');
    assert.equal(await waitFor(() => sawNested), true, 'nested edit should call back once a directory link upgrades the watched parent');
    assert.deepEqual(uncaught, []);
  });
});

test('a linked target outside the root replaced at the same path calls back on a later edit, and the old folder does not', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const outside = join(dir, 'outside', 'linked');
    const file = join(outside, 'SKILL.md');
    const replacement = join(dir, 'outside-replacement');
    mkdirSync(root, { recursive: true });
    mkdirSync(outside, { recursive: true });
    mkdirSync(replacement, { recursive: true });
    writeFileSync(file, 'old');
    writeFileSync(join(replacement, 'SKILL.md'), 'fresh');
    symlinkSync(outside, join(root, 'linked'));

    let calls = 0;
    let sawMarker = false;
    track(watchTree(root, () => {
      calls++;
      try { if (readFileSync(file, 'utf8') === 'replaced-outside-marker') sawMarker = true; } catch { /* mid-swap */ }
    }));
    await wait(150);

    const aside = join(dir, 'outside-aside');
    renameSync(outside, aside);
    renameSync(replacement, outside);
    await wait(200);

    const beforeAside = calls;
    writeFileSync(join(aside, 'SKILL.md'), 'aside-edit');
    await wait(200);
    assert.equal(calls, beforeAside, 'moved-aside linked target should no longer be watched');

    writeFileSync(file, 'replaced-outside-marker');
    assert.equal(await waitFor(() => sawMarker), true, 'edit inside replaced linked target should call back');
    assert.deepEqual(uncaught, []);
  });
});

test('a watched root replaced at the same path calls back on a later nested edit, and the old root does not', { skip }, async () => {
  await withFixture(async ({ dir, uncaught, track }) => {
    const root = join(dir, 'skills');
    const sub = join(root, 'notes');
    const file = join(sub, 'SKILL.md');
    const replacement = join(dir, 'replacement');
    mkdirSync(sub, { recursive: true });
    mkdirSync(join(replacement, 'notes'), { recursive: true });
    writeFileSync(file, 'old');
    writeFileSync(join(replacement, 'notes', 'SKILL.md'), 'fresh');

    let calls = 0;
    let sawMarker = false;
    track(watchTree(root, () => {
      calls++;
      try { if (readFileSync(file, 'utf8') === 'replaced-root-marker') sawMarker = true; } catch { /* mid-swap */ }
    }));
    await wait(150);

    const aside = join(dir, 'root-aside');
    renameSync(root, aside);
    renameSync(replacement, root);
    await wait(200);

    const beforeAside = calls;
    writeFileSync(join(aside, 'notes', 'SKILL.md'), 'aside-edit');
    await wait(200);
    assert.equal(calls, beforeAside, 'moved-aside root should no longer be watched');

    writeFileSync(file, 'replaced-root-marker');
    assert.equal(await waitFor(() => sawMarker), true, 'nested edit inside replaced root should call back');

    const gone = join(dir, 'root-gone');
    renameSync(root, gone);
    await wait(200);
    const beforeGone = calls;
    writeFileSync(join(gone, 'notes', 'SKILL.md'), 'gone-edit');
    await wait(200);
    assert.equal(calls, beforeGone, 'root renamed aside without replacement should drop its handle and children');
    assert.deepEqual(uncaught, []);
  });
});
