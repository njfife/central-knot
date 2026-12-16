// Take over and its Undo on real folders (src/skilltakeover.ts): what moves and comes back byte for byte, times and all; what
// is refused before anything is written; and a stop or a crash between any two steps, after which a pass changes nothing it
// shouldn't and Undo again finishes. Resolve skills' Apply and Undo on the same folders. Each test builds its own home.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { lstat, mkdir, readFile, readdir, readlink, realpath, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readHistory } from '../src/history.ts';
import { libraryAction } from '../src/historyactions.ts';
import { pendingChanges } from '../src/library.ts';
import { removeFolder, folderIdentity } from '../src/skillfiles.ts';
import { initialDraft, previewResolution, resolvableSkills, withPreset } from '../src/skillresolve.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import { resolveSkills, takeOver, undoResolution, undoTakeOver } from '../src/skilltakeover.ts';
import { storeDirectory, type ShareContext } from '../src/share.ts';
import { takenFolder } from '../src/skillstore.ts';
import { switchPath } from '../src/skillswitch.ts';
import type { HarnessId, HomeView, TakeOverExpected } from '../src/types.ts';
import { lockPath, lockSkip } from './fslock.ts';
import { bytes, folderOf, itemOf, pass, put, roots, sandbox, seen, skillText, turnOn, type Box, type Tool } from './skillclicks.ts';

const posixOnly = process.platform === 'win32' && 'links and modes as POSIX keeps them';
type Entry = { is: 'dir' | 'file' | 'link'; mode?: number; text?: string; to?: string; at?: number };
/** Every entry under a folder, with modes, texts, link texts and times: what an Undo must leave exactly as it was. */
async function snapshot(root: string, found: Record<string, Entry> = {}, prefix = ''): Promise<Record<string, Entry>> {
  for (const entry of (await readdir(root, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(root, entry.name), info = await lstat(path), name = `${prefix}${entry.name}`;
    if (info.isSymbolicLink()) found[name] = { is: 'link', to: await readlink(path) };
    else if (info.isDirectory()) { found[name] = { is: 'dir', mode: info.mode & 0o777, at: info.mtimeMs }; await snapshot(path, found, `${name}/`); }
    else found[name] = { is: 'file', mode: info.mode & 0o777, text: await readFile(path, 'utf8'), at: info.mtimeMs };
  }
  return found;
}
/** The tools' own folders and the shared one, as a take-over and its Undo touch them (Central Knot's own folder left out). */
const homeNow = async (box: Box) => Object.fromEntries(await Promise.all(
  [...Object.values(roots), '.agents/skills', '.pi/agent/settings.json', '.codex/config.toml'].map(async at => [at, await snapshot(join(box.home, at)).then(s => (Object.keys(s).length ? s : undefined))
    .then(async s => s ?? (await readFile(join(box.home, at), 'utf8').catch(() => undefined)))] as const)));

/**
 * The owner's case: `notes` in ~/.agents/skills (read by Copilot CLI, Codex and Pi), Claude Code linking to it, the skill On
 * in Central Knot; its folder dated in the past with a Finder leftover beside SKILL.md.
 */
async function sharedHome(present: Tool[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'], link = true) {
  const box = await sandbox(present), shared = join(box.home, '.agents/skills/notes');
  await mkdir(join(shared, 'scripts'), { recursive: true });
  await writeFile(join(shared, 'SKILL.md'), skillText('In the shared folder.'));
  await writeFile(join(shared, 'scripts/run.sh'), '#!/bin/sh\necho hi\n', { mode: 0o755 });
  await writeFile(join(shared, '.DS_Store'), 'finder');
  const then = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
  for (const path of [join(shared, 'scripts/run.sh'), join(shared, 'SKILL.md'), join(shared, '.DS_Store'), join(shared, 'scripts'), shared]) await utimes(path, then, then);
  if (link) await symlink('../../.agents/skills/notes', folderOf(box, 'claude-cli'));
  await turnOn(box);
  return { box, shared };
}
const expectedOf = async (box: Box, tool: HarnessId): Promise<TakeOverExpected> => {
  const way = (await seen(box)).fact!.way![tool]!;
  assert.ok(way.kind === 'shared' || way.kind === 'link', `${tool} has it through ${way.kind}`);
  return { kind: way.kind, path: way.path, hash: way.hash, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), ...(way.kind === 'shared' ? { links: way.links } : {}) };
};
const tookOver = async (box: Box) => (await readHistory(box.context)).filter(event => event.kind === 'took-over' && event.cause !== 'take-over-undo');
const deletedHere = async (box: Box) => (await readHistory(box.context)).filter(event => event.cause === 'deleted-by-hand').map(event => event.item);
/** The Undo History offers for an entry, as its button decides it. */
async function offersUndo(box: Box, id: string) {
  const { item, fact } = await seen(box), event = (await readHistory(box.context)).find(each => each.id === id)!;
  return libraryAction(event, item, { managed: box.tools, pending: fact?.plan ? pendingChanges(fact.plan) : [] }, undefined, fact?.loads)?.label;
}

test('Take over of a shared folder moves it whole into Central Knot’s keeping, and its Undo puts back every byte, mode and time, the link and the switches', { skip: posixOnly }, async () => {
  const { box, shared } = await sharedHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await writeFile(switchPath(box.context, 'pi-cli'), JSON.stringify({ skills: ['-~/.agents/skills/notes/SKILL.md', 'mine'] }, null, 2));
    await pass(box);
    const before = await homeNow(box), expected = await expectedOf(box, 'codex-cli');
    assert.deepEqual(expected.links, [{ tool: 'claude-cli', path: folderOf(box, 'claude-cli'), linkTo: '../../.agents/skills/notes' }]);
    const done = await takeOver(box.context, box.tools, 'notes', 'codex-cli', false, expected);
    assert.equal(done.stopped, undefined);
    const [entry] = await tookOver(box);
    assert.deepEqual([await bytes(shared), (await lstat(folderOf(box, 'claude-cli'))).isDirectory(), entry!.takenOver!.tools.map(each => each.tool).sort()],
      [undefined, true, ['claude-cli', 'codex-cli', 'copilot-cli', 'pi-cli']]);
    for (const tool of ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'] as const) assert.match(await readFile(join(folderOf(box, tool), 'SKILL.md'), 'utf8'), /In the shared folder\./, tool);
    // Kept whole, Finder's leftover too, at its old time.
    const kept = join(storeDirectory(box.home), 'taken', entry!.id, 'notes');
    assert.equal((await readFile(join(kept, '.DS_Store'), 'utf8')), 'finder');
    assert.match(JSON.parse(await readFile(switchPath(box.context, 'pi-cli'), 'utf8')).skills.join(' '), /-skills\/notes\/SKILL\.md/, 'Pi keeps its new copy off as it had the shared one');
    assert.equal(await offersUndo(box, entry!.id), 'Undo');
    // A pass after it changes nothing and turns nothing off.
    assert.deepEqual([(await pass(box)).writes, await deletedHere(box)], [0, []]);
    const undone = await undoTakeOver(box.context, box.tools, entry!.id);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(await homeNow(box), before, 'every byte, mode, time and link as before the take-over');
    assert.deepEqual([(await readHistory(box.context)).find(each => each.id === entry!.id)!.undoneBy !== undefined, (await itemOf(box))!.on, await offersUndo(box, entry!.id)], [true, true, undefined]);
    assert.deepEqual([(await pass(box)).writes, await deletedHere(box), await homeNow(box)], [0, [], before], 'and a pass after the Undo changes nothing');
    assert.deepEqual(await readdir(join(storeDirectory(box.home), 'taken')), [], 'nothing kept for it any more');
  } finally { await box.cleanup(); }
});

test('Take over of a link replaces it with Central Knot’s copy and leaves what it led to alone; Undo makes the same link again', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    const elsewhere = join(box.home, 'mine/notes');
    await mkdir(elsewhere, { recursive: true });
    await writeFile(join(elsewhere, 'SKILL.md'), skillText('Mine, elsewhere.'));
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Mine, elsewhere.') });
    await symlink(elsewhere, folderOf(box, 'claude-cli'));
    await turnOn(box);
    const before = await homeNow(box), outside = await bytes(elsewhere);
    const done = await takeOver(box.context, box.tools, 'notes', 'claude-cli', false, await expectedOf(box, 'claude-cli'));
    assert.deepEqual([done.stopped, (await lstat(folderOf(box, 'claude-cli'))).isDirectory(), await bytes(elsewhere)], [undefined, true, outside]);
    const [entry] = await tookOver(box);
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual([await homeNow(box), await readlink(folderOf(box, 'claude-cli')), await bytes(elsewhere)], [before, elsewhere, outside]);
  } finally { await box.cleanup(); }
});

test('A link’s text is read from the folder that really holds it: through a linked ~/.claude it leads elsewhere, so it is no link to the shared folder and stays', { skip: posixOnly }, async () => {
  const box = await sandbox(['copilot-cli']);
  try {
    // ~/.claude is a link to deep/claude: ../../.agents/skills/notes from there is deep/.agents/skills/notes, not ~/.agents/skills/notes.
    await mkdir(join(box.home, 'deep/claude/skills'), { recursive: true });
    await symlink(join(box.home, 'deep/claude'), join(box.home, '.claude'));
    const other = join(box.home, 'deep/.agents/skills/notes');
    await mkdir(other, { recursive: true });
    await writeFile(join(other, 'SKILL.md'), skillText('The same text, in another folder.'));
    await mkdir(join(box.home, '.agents/skills/notes'), { recursive: true });
    await writeFile(join(box.home, '.agents/skills/notes/SKILL.md'), skillText('The same text, in another folder.'));
    await symlink('../../.agents/skills/notes', join(box.home, '.claude/skills/notes'));
    box.tools.push('claude-cli');
    await turnOn(box);
    const expected = await expectedOf(box, 'copilot-cli');
    assert.deepEqual(expected.links, [], 'Claude Code’s link leads into deep/, not to this folder');
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli', false, expected)).stopped, undefined);
    assert.equal(await readlink(join(box.home, '.claude/skills/notes')), '../../.agents/skills/notes', 'its link is left as it is');
  } finally { await box.cleanup(); }
});

test('Take over is declined, saying why, and nothing is written: the shared folder a link, a Git folder inside, a link chain into it, an edit not taken in, a store that doesn’t read back, a copy changed since the page', { skip: posixOnly }, async () => {
  const cases: [string, (box: Box, shared: string) => Promise<void>, RegExp][] = [
    ['shared folder a link', async box => {
      const moved = join(box.home, 'agents-elsewhere');
      await rename(join(box.home, '.agents'), moved);
      await symlink(moved, join(box.home, '.agents'));
    }, /The shared skills folder \(…\/\.agents\/skills\) is a link or leads elsewhere/],
    ['a Git folder', async (_box, shared) => { await mkdir(join(shared, '.git'), { recursive: true }); await writeFile(join(shared, '.git/HEAD'), 'ref'); }, /It holds a Git folder \(\.git\)/],
    ['a link chain', async box => {
      await mkdir(join(box.home, 'hop'), { recursive: true });
      await symlink(join(box.home, '.agents/skills/notes'), join(box.home, 'hop/notes'));
      await mkdir(join(box.home, roots['codex-cli']), { recursive: true });
      await symlink(join(box.home, 'hop/notes'), folderOf(box, 'codex-cli', 'notes-hop'));
    }, /Codex reaches it through another link \(…\/\.codex\/skills\/notes-hop\)/],
    ['an edit not taken in', async box => { await writeFile(join(folderOf(box, 'claude-cli'), 'SKILL.md'), skillText('Edited in Claude Code.')); }, /Claude Code holds a change to notes no pass has taken in yet/],
  ];
  for (const [name, arrange, said] of cases) {
    const { box, shared } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli'], false);
    try {
      await applySkills(box.context, box.tools, []);
      await arrange(box, shared);
      const before = await homeNow(box), history = await readHistory(box.context);
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      assert.match(done.stopped ?? '', said, name);
      assert.match(done.stopped ?? '', /Nothing was changed\./, name);
      assert.deepEqual([await homeNow(box), (await readHistory(box.context)).length], [before, history.length], name);
    } finally { await box.cleanup(); }
  }
  // A version in the store whose bytes no longer match: refused before anything moves.
  const { box, shared } = await sharedHome(['claude-cli', 'copilot-cli'], false);
  try {
    const way = (await seen(box)).fact!.way!['copilot-cli']!;
    assert.equal(way.kind, 'shared');
    const stored = join(storeDirectory(box.home), 'items/skills/notes/versions', way.kind === 'shared' ? way.hash : '');
    await mkdir(stored, { recursive: true });
    await writeFile(join(stored, 'SKILL.md'), 'damaged');
    const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
    assert.match(done.stopped ?? '', /(The version Central Knot keeps of it|Central Knot’s current version of notes) doesn’t read back( from its store)? as it should\. Nothing was changed\./);
    assert.ok(await bytes(shared), 'the shared folder stays');
    // A copy changed after the page showed it: refused, its new content untouched.
    await rm(stored, { recursive: true });
    const expected = await expectedOf(box, 'copilot-cli');
    await writeFile(join(shared, 'SKILL.md'), skillText('Changed after the page showed it.'));
    const stale = await takeOver(box.context, box.tools, 'notes', 'copilot-cli', false, expected);
    assert.match(stale.stopped ?? '', /changed since you looked at it\. Nothing was changed/);
    assert.match(await readFile(join(shared, 'SKILL.md'), 'utf8'), /Changed after the page showed it/);
  } finally { await box.cleanup(); }
});

test('A shared entry that is itself a link goes as a link, what it leads to untouched, and Undo makes it again; a tool’s own link to what it leads to declines it', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli']);
  try {
    const target = join(box.home, 'ext/notes');
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'SKILL.md'), skillText('Kept elsewhere.'));
    await mkdir(join(box.home, '.agents/skills'), { recursive: true });
    await symlink(target, join(box.home, '.agents/skills/notes'));
    await symlink(target, folderOf(box, 'claude-cli'));
    await turnOn(box);
    // Claude Code links straight to what the shared link leads to: declined (a chain of links is never taken apart).
    assert.match((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped ?? '', /Claude Code reaches it through another link \(…\/\.claude\/skills\/notes\)/);
    await rm(folderOf(box, 'claude-cli'));
    await pass(box);
    const before = await homeNow(box), outside = await bytes(target), expected = await expectedOf(box, 'copilot-cli');
    assert.deepEqual([expected.linkTo, expected.links], [target, []]);
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli', false, expected)).stopped, undefined);
    assert.deepEqual([await lstat(join(box.home, '.agents/skills/notes')).catch(() => undefined), await bytes(target)], [undefined, outside]);
    const [entry] = await tookOver(box);
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual([await homeNow(box), await bytes(target)], [before, outside]);
  } finally { await box.cleanup(); }
});

test('Undo is refused, with nothing changed, where a tool’s skills folder was replaced since (a link, or another folder in its place), or something else is where the shared folder was', { skip: posixOnly }, async () => {
  for (const swap of ['link', 'folder', 'occupied'] as const) {
    const { box, shared } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli']);
    try {
      await takeOver(box.context, box.tools, 'notes', 'codex-cli');
      const [entry] = await tookOver(box), root = join(box.home, roots['copilot-cli']), aside = join(box.home, 'copilot-aside');
      if (swap === 'occupied') await mkdir(shared);
      else {
        await rename(root, aside);
        if (swap === 'link') await symlink(aside, root);
        else { await mkdir(root); await rename(join(aside, 'notes'), join(root, 'notes')); }
      }
      const before = await homeNow(box), undone = await undoTakeOver(box.context, box.tools, entry!.id);
      assert.match(undone.stopped ?? '', swap === 'occupied' ? /Something else is at …\/\.agents\/skills\/notes now\. Nothing was changed\./ : /Copilot CLI’s skills folder isn’t the one it was\. Nothing was changed\./, swap);
      assert.deepEqual([await homeNow(box), (await readHistory(box.context)).find(each => each.id === entry!.id)!.undoneBy], [before, undefined], swap);
    } finally { await box.cleanup(); }
  }
});

test('removeFolder checks the folder it removes from just before it moves anything: one replaced since is refused (CK_CHANGED) and left as it is', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli']);
  try {
    await put(box, 'claude-cli');
    const root = join(box.home, roots['claude-cli']), identity = (await folderIdentity(root))!, copy = await bytes(folderOf(box, 'claude-cli'));
    await rename(root, `${root}-old`);
    await mkdir(root);
    await rename(join(`${root}-old`, 'notes'), folderOf(box, 'claude-cli'));
    const hash = (await seen(box)).fact!.copies['claude-cli']!.hash;
    await assert.rejects(removeFolder(box.context, folderOf(box, 'claude-cli'), hash, identity), (error: NodeJS.ErrnoException) => error.code === 'CK_CHANGED');
    assert.deepEqual(await bytes(folderOf(box, 'claude-cli')), copy);
  } finally { await box.cleanup(); }
});

test('A move that fails part way puts back what moved and leaves no entry; one whose putting back fails too keeps its entry, whose Undo finishes it', { skip: lockSkip || posixOnly }, async () => {
  {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      const before = await homeNow(box), history = (await readHistory(box.context)).length, item = await itemOf(box);
      const versions = await readdir(join(storeDirectory(box.home), 'items/skills/notes/versions'));
      await mkdir(join(storeDirectory(box.home), 'taken'), { recursive: true });
      // Central Knot's keeping can't be written: declined before anything is written.
      const unlock = await lockPath(join(storeDirectory(box.home), 'taken'), 'dir-readonly');
      try { assert.match((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped ?? '', /^Central Knot’s own folder can’t be written\. Nothing was changed\.$/); }
      finally { await unlock(); }
      // The folder can't move once the link went: the link comes back, and the item, its versions and History are as they were.
      box.context.fault = step => { if (step === 'take-over-move') throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', /^Could not take it over: .*Nothing was changed\.$/);
      assert.deepEqual([await homeNow(box), (await readHistory(box.context)).length], [before, history], 'the link is back and History has no entry for it');
      assert.deepEqual([await itemOf(box), await readdir(join(storeDirectory(box.home), 'items/skills/notes/versions')), await readdir(join(storeDirectory(box.home), 'taken'))],
        [item, versions, []], 'the item as it was (its versions, what it had through the shared folder), nothing stored, nothing kept');
    } finally { await box.cleanup(); }
  }
  {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      const before = await homeNow(box), link = folderOf(box, 'claude-cli');
      // The shared folder can't move, and by then something else stands where Claude Code's link was.
      box.context.fault = step => { if (step === 'take-over-move') { writeFileSync(link, 'mine'); throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); } };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', /Central Knot’s own folder is on another disk.*Part of it moved; its Undo puts it back\./);
      const [entry] = await tookOver(box);
      assert.deepEqual(done.made, [entry!.id], 'the entry stays, and the result names it for its Undo');
      await rm(link);
      assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
      assert.deepEqual(await homeNow(box), before);
    } finally { await box.cleanup(); }
  }
  {
    // History that can't be read is never written while a failed move is put back.
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      const file = join(storeDirectory(box.home), 'history.json');
      box.context.fault = step => { if (step === 'take-over-move') { writeFileSync(file, '{ not history'); throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); } };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', /Nothing was changed\./);
      assert.equal(await readFile(file, 'utf8'), '{ not history', 'left as it was, for a person to recover');
    } finally { await box.cleanup(); }
  }
});

test('A crash right after the entry is written, or after the links went: a pass after it turns nothing off, and its Undo puts back what moved', { skip: posixOnly }, async () => {
  for (const step of ['take-over-link', 'take-over-move'] as const) {
    const { box } = await sharedHome();
    try {
      const before = await homeNow(box);
      box.context.fault = at => { if (at === step) throw new Error('crash'); };
      await assert.rejects(takeOver(box.context, box.tools, 'notes', 'codex-cli'), /crash/);
      box.context.fault = undefined;
      await pass(box);
      assert.deepEqual([(await itemOf(box))!.on, await deletedHere(box)], [true, []], step);
      const [entry] = await tookOver(box);
      assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined, step);
      await pass(box);
      assert.deepEqual(await homeNow(box), before, step);
    } finally { await box.cleanup(); }
  }
});

test('An Undo that stops after the first tool’s copy, or crashes at any step, survives an ordinary pass, and Undo again finishes it byte for byte', { skip: posixOnly }, async () => {
  for (const [step, crash] of [['undo-copy-out', false], ['undo-copy-out', true], ['undo-shared-back', true], ['undo-applied-let-go', true]] as const) {
    const { box } = await sharedHome();
    try {
      const before = await homeNow(box);
      await takeOver(box.context, box.tools, 'notes', 'codex-cli');
      const [entry] = await tookOver(box);
      let once = true;
      box.context.fault = at => { if (at === step && once) { once = false; throw crash ? new Error('crash') : Object.assign(new Error('the disk said no'), { code: 'EIO' }); } };
      if (crash) await assert.rejects(undoTakeOver(box.context, box.tools, entry!.id), /crash/);
      else assert.match((await undoTakeOver(box.context, box.tools, entry!.id)).stopped ?? '', /^Could not put it all back: .*click Undo again to finish\.$/);
      box.context.fault = undefined;
      const label = `${step}${crash ? ' (crash)' : ''}`;
      assert.equal((await readHistory(box.context)).find(each => each.id === entry!.id)!.undoneBy, undefined, label);
      await pass(box);
      assert.deepEqual([(await itemOf(box))!.on, await deletedHere(box)], [true, []], label);
      assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined, label);
      await pass(box);
      assert.deepEqual(await homeNow(box), before, label);
    } finally { await box.cleanup(); }
  }
});

test('Undo takes out only the copies the take-over put in, exactly as it put them: one holding a file Central Knot didn’t put there stays, and one edited as the Undo goes stops it, stays his, and Undo again finishes the rest', { skip: posixOnly }, async () => {
  const { box } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
    const [entry] = await tookOver(box);
    // His own copy appears in a folder of another name: never Central Knot's to take out.
    await put(box, 'codex-cli', { 'SKILL.md': skillText('His own.', 'notes-mine') }, [], 'notes-mine');
    // A file of his inside Codex's copy (one the version leaves out, Finder's): Undo refuses, with nothing changed.
    await writeFile(join(folderOf(box, 'codex-cli'), '.DS_Store'), 'finder');
    const before = await homeNow(box), refused = await undoTakeOver(box.context, box.tools, entry!.id);
    assert.match(refused.stopped ?? '', /Codex’s copy holds something Central Knot didn’t put there, so it stays\. Nothing was changed\./);
    assert.deepEqual(await homeNow(box), before);
    await rm(join(folderOf(box, 'codex-cli'), '.DS_Store'));
    // Copilot CLI's copy edited, as the Undo goes: it stops and keeps the edit.
    box.context.fault = at => { if (at === 'undo-applied-let-go') writeFileSync(join(folderOf(box, 'copilot-cli'), 'SKILL.md'), skillText('Edited meanwhile.')); };
    const undone = await undoTakeOver(box.context, box.tools, entry!.id);
    box.context.fault = undefined;
    assert.match(undone.stopped ?? '', /changed/);
    assert.deepEqual([await readFile(join(folderOf(box, 'copilot-cli'), 'SKILL.md'), 'utf8'), (await readHistory(box.context)).find(each => each.id === entry!.id)!.undoneBy,
      await readFile(join(folderOf(box, 'codex-cli', 'notes-mine'), 'SKILL.md'), 'utf8')], [skillText('Edited meanwhile.'), undefined, skillText('His own.', 'notes-mine')]);
    // Central Knot let go of that copy before it went: it is his own now, beside the shared folder that is back; a pass leaves it.
    await pass(box);
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual([await readFile(join(folderOf(box, 'copilot-cli'), 'SKILL.md'), 'utf8'), await readlink(folderOf(box, 'claude-cli')), await offersUndo(box, entry!.id), await deletedHere(box)],
      [skillText('Edited meanwhile.'), '../../.agents/skills/notes', undefined, []]);
  } finally { await box.cleanup(); }
});

test('Undo is refused while the skill is off, kept out of a tool it gave a copy to, or holds an edit not taken in', { skip: posixOnly }, async () => {
  for (const change of ['off', 'kept out', 'edit'] as const) {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      const [entry] = await tookOver(box), item = (await itemOf(box))!;
      if (change === 'off') await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [] }]);
      else if (change === 'kept out') await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: ['copilot-cli'] }]);
      else await writeFile(join(folderOf(box, 'copilot-cli'), 'SKILL.md'), skillText('Edited, not taken in.'));
      const before = await homeNow(box), undone = await undoTakeOver(box.context, box.tools, entry!.id);
      assert.match(undone.stopped ?? '', { off: /It is off now/, 'kept out': /It is kept out of Copilot CLI now/, edit: /Copilot CLI holds a change no pass has taken in yet/ }[change], change);
      assert.deepEqual(await homeNow(box), before, change);
      void item;
    } finally { await box.cleanup(); }
  }
});

test('Pi and Codex: the switch Take over carried to Central Knot’s copy is taken back exactly by its Undo, his other entries where they were; a rule or entry of his for the new copy’s path declines it', { skip: posixOnly }, async () => {
  const { box } = await sharedHome(['claude-cli', 'codex-cli', 'pi-cli'], false);
  try {
    const shared = join(box.home, '.agents/skills/notes/SKILL.md'), own = join(box.home, roots['codex-cli'], 'notes/SKILL.md');
    const piList = (skills: string[]) => writeFile(switchPath(box.context, 'pi-cli'), JSON.stringify({ skills }, null, 2));
    const codexRules = (extra = '') => writeFile(switchPath(box.context, 'codex-cli'), `[[skills.config]]\npath = ${JSON.stringify(shared)}\nenabled = false\n${extra}`);
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    // His rule for the path Central Knot's copy would have, or his entry for it in Pi's list: declined, nothing changed.
    for (const [why, arrange] of [
      [/Codex’s own settings name …\/\.codex\/skills\/notes\/SKILL\.md already/, async () => { await piList(['!*']); await codexRules(`\n[[skills.config]]\npath = ${JSON.stringify(own)}\nenabled = true\n`); }],
      [/Pi’s own settings name …\/\.pi\/agent\/skills\/notes\/SKILL\.md already/, async () => { await piList(['!*', '+skills/notes/SKILL.md']); await codexRules(); }],
    ] as const) {
      await arrange();
      await pass(box);
      const before = await homeNow(box);
      assert.match((await takeOver(box.context, box.tools, 'notes', 'codex-cli')).stopped ?? '', why);
      assert.deepEqual(await homeNow(box), before);
    }
    await piList(['!*', '-~/.agents/skills/notes/SKILL.md', '+other']);
    await codexRules();
    await pass(box);
    const before = await homeNow(box);
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'codex-cli')).stopped, undefined);
    assert.match(await readFile(switchPath(box.context, 'codex-cli'), 'utf8'), new RegExp(`path = ${JSON.stringify(own).replace(/[\\/.]/g, '\\$&')}\\nenabled = false`));
    // His own edit to Pi's list meanwhile stays where he put it.
    const list = JSON.parse(await readFile(switchPath(box.context, 'pi-cli'), 'utf8')).skills as string[];
    await piList([...list.slice(0, 1), 'mine-meanwhile', ...list.slice(1)]);
    const [entry] = await tookOver(box);
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual(JSON.parse(await readFile(switchPath(box.context, 'pi-cli'), 'utf8')).skills, ['!*', 'mine-meanwhile', '-~/.agents/skills/notes/SKILL.md', '+other']);
    await piList(['!*', '-~/.agents/skills/notes/SKILL.md', '+other']);
    assert.deepEqual(await homeNow(box), before);
  } finally { await box.cleanup(); }
});

// ---------- Resolve skills ----------

/** The Skills page's home as the planner reads it. */
const homeOf = async (box: Box): Promise<HomeView> => {
  const view = await skillsView(box.context, box.tools);
  return { skills: view, sync: { managed: view.tools, writes: {} } } as unknown as HomeView;
};

test('Resolve skills: the newest copy where one is told, a shared folder and a link taken over, a skill changed since the preview left alone; its Undo puts every one back', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    const dated = async (dir: string, when: Date) => { for (const path of [join(dir, 'SKILL.md'), dir]) await utimes(path, when, when); };
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Newer in Claude.', 'newer') }, [], 'newer'); await dated(folderOf(box, 'claude-cli', 'newer'), recent);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Older in Codex.', 'newer') }, [], 'newer'); await dated(folderOf(box, 'codex-cli', 'newer'), old);
    await mkdir(join(box.home, '.agents/skills/shared'), { recursive: true });
    await writeFile(join(box.home, '.agents/skills/shared/SKILL.md'), skillText('Shared.', 'shared'));
    const ext = join(box.home, 'ext/linked');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText('Linked.', 'linked'));
    await symlink(ext, folderOf(box, 'claude-cli', 'linked'));
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex.', 'linked') }, [], 'linked');
    await applySkills(box.context, box.tools, [{ key: 'linked', on: true, except: [], seenOn: false, use: 'codex-cli' }]);
    const before = await homeNow(box), home = await homeOf(box), skills = resolvableSkills(home);
    assert.deepEqual(skills.map(skill => [skill.key, skill.needsChoice, !!skill.newest, !!skill.shared, skill.links.map(link => link.tool)]),
      [['linked', false, false, false, ['claude-cli']], ['newer', true, true, false, []], ['shared', false, false, true, []]]);
    const draft = withPreset(skills, withPreset(skills, initialDraft(skills), 'links'), 'shared'), preview = previewResolution(skills, draft, home);
    assert.deepEqual([preview.active, preview.adds, preview.links.map(link => link.tool), preview.shared.map(each => each.name)], [3, ['newer', 'shared'], ['claude-cli'], ['shared']]);
    // linked changes after the preview: left alone.
    await writeFile(join(ext, 'SKILL.md'), skillText('Changed after the preview.', 'linked'));
    const done = await resolveSkills(box.context, box.tools, preview.plan);
    assert.deepEqual(done.items.map(item => [item.key, item.status]), [['linked', 'changed'], ['newer', 'done'], ['shared', 'done']]);
    assert.deepEqual([await readFile(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), 'utf8'), await lstat(join(box.home, '.agents/skills/shared')).catch(() => undefined),
      (await lstat(folderOf(box, 'claude-cli', 'linked'))).isSymbolicLink()], [skillText('Newer in Claude.', 'newer'), undefined, true]);
    await writeFile(join(ext, 'SKILL.md'), skillText('Linked.', 'linked'));
    const undone = await undoResolution(box.context, box.tools, done.items.filter(item => item.made.length));
    assert.deepEqual([undone.skipped, undone.undone.length], [[], done.made.length]);
    await pass(box);
    const after = await homeNow(box);
    // Codex's older copy came back as its own; the newer one in Claude Code is as it was.
    assert.deepEqual([after['.agents'], after['.claude/skills']], [before['.agents'], before['.claude/skills']]);
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), 'utf8'), skillText('Older in Codex.', 'newer'));
  } finally { await box.cleanup(); }
});

test('Resolve skills’ Undo stops a skill at the first of its entries it can’t undo: the Add before a take-over still in place is passed over, so that take-over’s Undo can come later', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli']);
  try {
    const ext = join(box.home, 'ext/linked');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText('Linked.', 'linked'));
    await symlink(ext, folderOf(box, 'claude-cli', 'linked'));
    const home = await homeOf(box), skills = resolvableSkills(home), draft = withPreset(skills, initialDraft(skills), 'links');
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, home).plan);
    assert.deepEqual(done.items.map(item => [item.key, item.status, item.made.length]), [['linked', 'done', 2]]);
    // Something stands where the link was: its Undo can't put it back, and the Add stays too.
    await rm(folderOf(box, 'claude-cli', 'linked'), { recursive: true });
    await mkdir(folderOf(box, 'claude-cli', 'linked'));
    await writeFile(join(folderOf(box, 'claude-cli', 'linked'), 'SKILL.md'), skillText('Something else.', 'linked'));
    await pass(box);
    const undone = await undoResolution(box.context, box.tools, done.items.filter(item => item.made.length));
    assert.deepEqual([undone.undone, undone.skipped.map(each => each.id)], [[], [...done.made].reverse()]);
    assert.match(undone.skipped[1]!.reason, /waits for its later step to be undone first/);
    assert.equal((await itemOf(box, 'linked'))?.on, true, 'the skill stays in Central Knot');
  } finally { await box.cleanup(); }
});

test('Resolve skills offers no newest where the newest copy can’t be loaded by a tool that loads another, nor a skill with a change no pass took in', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': '---\nname: notes\ndescription: ""\n---\n\nNewer, no description.\n' });
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Older, loads everywhere.') });
    for (const [tool, when] of [['claude-cli', recent], ['codex-cli', old]] as const) for (const path of [join(folderOf(box, tool), 'SKILL.md'), folderOf(box, tool)]) await utimes(path, when, when);
    const [skill] = resolvableSkills(await homeOf(box));
    assert.deepEqual([skill!.needsChoice, skill!.newest, skill!.ambiguous], [true, undefined, 'The newest copy can’t be loaded by Codex: choose a copy.']);
    assert.deepEqual(initialDraft([skill!])[skill!.key]!.copy, 'skip');
  } finally { await box.cleanup(); }
  void realpath; void stat;
});

// ---------- What is declined, and what can't be swapped in ----------

test('Where Take over keeps a folder takes only an entry id and one folder’s name, under real folders: anything else is refused, and History’s writes never look there', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli']);
  try {
    const store = storeDirectory(box.home), taken = join(store, 'taken');
    await mkdir(join(taken, 'entry-1'), { recursive: true });
    for (const [entry, name] of [['..', 'notes'], ['a/b', 'notes'], ['...json', 'notes'], ['', 'notes'], ['entry-1', '..'], ['entry-1', 'a/b']]) {
      assert.deepEqual(await takenFolder(box.context, entry, name), { refused: 'Central Knot’s own folder for what it keeps isn’t as it should be, so nothing is moved there.' }, `${entry} ${name}`);
    }
    assert.equal(await takenFolder(box.context, 'entry-1', 'notes'), join(taken, 'entry-1', 'notes'));
    // A link in place of the taken folder is never followed.
    await rename(taken, join(box.base, 'elsewhere'));
    await symlink(join(box.base, 'elsewhere'), taken);
    assert.ok(typeof await takenFolder(box.context, 'entry-1', 'notes') === 'object');
    // Files there that look like notes, or aren't JSON, are nothing to History's writes.
    await rm(taken);
    await mkdir(taken);
    await writeFile(join(taken, '...json'), '{ "at": "2000-01-01T00:00:00Z" }');
    await writeFile(join(taken, 'broken.json'), '{ not json');
    await put(box, 'claude-cli');
    await turnOn(box);
    assert.deepEqual([(await readdir(taken)).sort(), (await readHistory(box.context)).length > 0], [['...json', 'broken.json'], true]);
  } finally { await box.cleanup(); }
});

test('A folder or entry swapped in just before a link goes, or the folder taken over: nothing of it is touched, and nothing was changed', { skip: posixOnly }, async () => {
  for (const swap of ['root', 'leaf', 'shared'] as const) {
    const { box, shared } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      const before = await homeNow(box), link = folderOf(box, 'claude-cli'), root = join(box.home, roots['claude-cli']);
      box.context.fault = step => {
        if (swap === 'root' && step === 'take-over-link') { renameSync(root, `${root}-old`); mkdirSync(root); writeFileSync(link, 'his file'); }
        if (swap === 'leaf' && step === 'take-over-link') { rmSync(link); writeFileSync(link, 'his file'); }
        if (swap === 'shared' && step === 'take-over-move') { renameSync(shared, `${shared}-old`); mkdirSync(shared); writeFileSync(join(shared, 'SKILL.md'), 'his folder'); }
      };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', /^Could not take it over: .*(no longer the folder Central Knot read|changed just now)/, swap);
      if (swap === 'shared') assert.equal(await readFile(join(shared, 'SKILL.md'), 'utf8'), 'his folder', 'the folder in its place stays');
      else assert.equal(await readFile(link, 'utf8'), 'his file', 'his file stays');
      // What it had moved (Claude Code's link, where the shared folder was swapped) is back, and no entry stays.
      assert.deepEqual([(await tookOver(box)).length, swap === 'shared' ? await readlink(link) : 'n/a'], [0, swap === 'shared' ? '../../.agents/skills/notes' : 'n/a'], swap);
      assert.match(done.stopped ?? '', /Nothing was changed\./, swap);
      void before;
    } finally { await box.cleanup(); }
  }
});

test('Undo is refused, with nothing changed, where the folder Central Knot kept was swapped (a link, or another folder in its place)', { skip: posixOnly }, async () => {
  for (const swap of ['link', 'folder'] as const) {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      const [entry] = await tookOver(box), kept = join(storeDirectory(box.home), 'taken', entry!.id, 'notes'), other = join(box.base, 'other');
      await mkdir(other);
      await writeFile(join(other, 'SKILL.md'), skillText('Something else.'));
      await rename(kept, `${kept}-moved`);
      if (swap === 'link') await symlink(other, kept); else await rename(other, kept);
      const before = await homeNow(box), undone = await undoTakeOver(box.context, box.tools, entry!.id);
      assert.match(undone.stopped ?? '', /The folder Central Knot kept for this Undo isn’t the one it moved\. Nothing was changed\./, swap);
      assert.deepEqual(await homeNow(box), before, swap);
    } finally { await box.cleanup(); }
  }
});

test('Take over is declined, saying why, where its Undo couldn’t put everything back: a tool with a copy of its own (its .git too), a link of a tool kept out, a link beside it in the shared folder, a link into a folder inside it, a folder that can’t be written, a tool that can’t load the version', { skip: lockSkip || posixOnly }, async () => {
  const cases: [string, (box: Box) => Promise<(() => Promise<void>) | void>, RegExp][] = [
    ['own copy', async box => { await put(box, 'codex-cli', { 'SKILL.md': skillText('In the shared folder.'), '.git/HEAD': 'ref' }); }, /Codex also has a copy of its own, which Central Knot’s would go over/],
    ['kept out', async box => { await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: ['claude-cli'] }]); }, /It is kept out of Claude Code, whose link to it would go with nothing in its place/],
    ['sibling', async box => { await symlink('notes', join(box.home, '.agents/skills/notes-alias')); }, /“notes-alias” in the shared skills folder links to it/],
    ['subfolder', async box => { await symlink(join(box.home, '.agents/skills/notes/scripts'), join(box.home, roots['codex-cli'], 'notes-scripts')); }, /Codex reaches it through another link/],
    ['read-only', async box => lockPath(join(box.home, roots['codex-cli']), 'dir-readonly'), /Codex’s skills folder can’t be written, so it would be left with no copy/],
    // Whatever of its name a tool's own folder holds, that the copy put in would meet: a folder with no SKILL.md, a file, a link to nothing, a copy under another case.
    ['README only', async box => { await mkdir(folderOf(box, 'codex-cli'), { recursive: true }); await writeFile(join(folderOf(box, 'codex-cli'), 'README.md'), 'mine'); }, /Codex has something of that name that can’t be read for sure/],
    ['a file', async box => { await writeFile(folderOf(box, 'codex-cli'), 'mine'); }, /Codex also has “notes” in its skills folder, which Central Knot’s copy would meet/],
    ['a link to nothing', async box => { await symlink('/nowhere/notes', folderOf(box, 'codex-cli')); }, /Codex also has “notes” in its skills folder, which Central Knot’s copy would meet/],
    ['another case', async box => { await put(box, 'codex-cli', { 'SKILL.md': skillText('In the shared folder.') }, [], 'Notes'); }, /Codex also has a copy of its own, which Central Knot’s would go over/],
    // Where the disk tells case apart: a link under another case beside it in the shared folder, or in a tool's own folder.
    ...(process.platform === 'linux' ? [
      ['a sibling in another case', async (box: Box) => { await symlink('notes', join(box.home, '.agents/skills/Notes')); }, /“Notes” in the shared skills folder links to it/],
      ['a second link in another case', async (box: Box) => { await symlink('../../.agents/skills/notes', folderOf(box, 'claude-cli', 'NOTES')); }, /Claude Code has something of that name that can’t be read for sure/],
    ] as [string, (box: Box) => Promise<void>, RegExp][] : []),
  ];
  for (const [name, arrange, said] of cases) {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli']);
    let unlock: (() => Promise<void>) | void = undefined;
    try {
      unlock = await arrange(box);
      const before = await homeNow(box), done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      assert.match(done.stopped ?? '', said, name);
      assert.deepEqual([await homeNow(box), (await tookOver(box)).length], [before, 0], name);
    } finally { if (unlock) await unlock(); await box.cleanup(); }
  }
  // A version a reader can't load (no description, which Codex needs): it would be left with none.
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    await put(box, 'claude-cli', { 'SKILL.md': '---\nname: notes\ndescription: ""\n---\n\nNo description.\n' });
    await turnOn(box);
    await mkdir(join(box.home, '.agents/skills/notes'), { recursive: true });
    await writeFile(join(box.home, '.agents/skills/notes/SKILL.md'), skillText('In the shared folder.'));
    const done = await takeOver(box.context, box.tools, 'notes', 'codex-cli');
    assert.match(done.stopped ?? '', /Codex would be left with no copy, so it stays where it is\. Nothing was changed\./);
  } finally { await box.cleanup(); }
});

test('OpenCode, reading Claude Code’s folder that gets a copy, is no tool the take-over gives one to: keeping it out later leaves the Undo offered', { skip: posixOnly }, async () => {
  const { box } = await sharedHome(['claude-cli', 'copilot-cli', 'opencode-cli']);
  try {
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped, undefined);
    const [entry] = await tookOver(box);
    assert.deepEqual(entry!.takenOver!.tools.map(each => each.tool).sort(), ['claude-cli', 'copilot-cli']);
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: ['opencode-cli'] }]);
    assert.equal(await offersUndo(box, entry!.id), 'Undo');
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
  } finally { await box.cleanup(); }
});

// ---------- Resolve skills: each skill read again, Undo only by its exact Undo, times kept ----------

/** Two copies of a found skill, Claude Code's newer, and one tied: the copy question's cases. */
async function differingHome() {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5)), tie = new Date(Date.UTC(2026, 0, 3));
  const dated = async (tool: Tool, name: string, body: string, when: Date) => {
    await put(box, tool, { 'SKILL.md': skillText(body, name) }, [], name);
    for (const path of [join(folderOf(box, tool, name), 'SKILL.md'), folderOf(box, tool, name)]) await utimes(path, when, when);
  };
  await dated('claude-cli', 'newer', 'Newer in Claude.', recent); await dated('codex-cli', 'newer', 'Older in Codex.', old);
  await dated('claude-cli', 'tied', 'Tied in Claude.', tie); await dated('codex-cli', 'tied', 'Tied in Codex.', tie);
  return box;
}

test('Resolve skills’ Undo gives each copy back at its own time: the newest is still the newest, and a tie still waits for a choice', { skip: posixOnly }, async () => {
  const box = await differingHome();
  try {
    const home = await homeOf(box), skills = resolvableSkills(home), draft = initialDraft(skills);
    draft.tied = { ...draft.tied!, copy: { tool: 'codex-cli', hash: skills.find(skill => skill.key === 'tied')!.groups.find(group => group.tool === 'codex-cli')!.hash } };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, home).plan);
    assert.deepEqual(done.items.map(item => [item.key, item.status]), [['newer', 'done'], ['tied', 'done']]);
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual(undone.skipped, []);
    const again = resolvableSkills(await homeOf(box));
    assert.deepEqual(again.map(skill => [skill.key, skill.newest?.tool, !!skill.ambiguous]), [['newer', 'claude-cli', false], ['tied', undefined, true]]);
  } finally { await box.cleanup(); }
});

test('Resolve skills’ Undo undoes a step only by its exact Undo: a skill edited since keeps its edit and stays in Central Knot, never turned off or set back', { skip: posixOnly }, async () => {
  const box = await differingHome();
  try {
    const home = await homeOf(box), skills = resolvableSkills(home).filter(skill => skill.key === 'newer');
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, initialDraft(skills), home).plan);
    await writeFile(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), skillText('Edited in Codex after.', 'newer'));
    await pass(box);
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.undone, undone.skipped.map(each => [each.item, each.reason])], [[], [['newer', 'It changed since, so it isn’t undone here.']]]);
    const item = (await itemOf(box, 'newer'))!;
    assert.deepEqual([item.on, !!item.deleted, await readFile(join(folderOf(box, 'claude-cli', 'newer'), 'SKILL.md'), 'utf8')], [true, false, skillText('Edited in Codex after.', 'newer')]);
    // A skill one of whose steps is no longer in History is passed over whole, by its name.
    const gone = await undoResolution(box.context, box.tools, [{ key: 'newer', name: 'newer', made: ['no-such-entry', ...done.made] }]);
    assert.deepEqual([gone.undone, gone.skipped.every(each => each.item === 'newer' && /no longer in History/.test(each.reason))], [[], true]);
  } finally { await box.cleanup(); }
});

test('Resolve skills reads each skill again just before its steps: one changed by an earlier skill’s steps is left as it is', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli']);
  try {
    for (const name of ['alpha', 'beta']) { await mkdir(join(box.home, '.agents/skills', name), { recursive: true }); await writeFile(join(box.home, '.agents/skills', name, 'SKILL.md'), skillText('Shared.', name)); }
    const home = await homeOf(box), skills = resolvableSkills(home), draft = withPreset(skills, initialDraft(skills), 'shared');
    let once = true;
    box.context.fault = step => { if (step === 'take-over-move' && once) { once = false; writeFileSync(join(box.home, '.agents/skills/beta/SKILL.md'), skillText('Changed meanwhile.', 'beta')); } };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, home).plan);
    box.context.fault = undefined;
    assert.deepEqual(done.items.map(item => [item.key, item.status]), [['alpha', 'done'], ['beta', 'changed']]);
    assert.equal(await readFile(join(box.home, '.agents/skills/beta/SKILL.md'), 'utf8'), skillText('Changed meanwhile.', 'beta'));
  } finally { await box.cleanup(); }
});

// ---------- R5: what a person keeps in a folder, what meets a take-over as it goes, and what its rolling back never writes over ----------

test('Resolve skills never goes over a copy holding what no version keeps (.git, an editor’s draft~): no newest is offered, an Apply asking for it is refused naming it, and an Undo meeting one put in since leaves it', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Older in Claude.', 'draft'), '.git/HEAD': 'ref: refs/heads/main\n', 'draft~': 'backup' }, [], 'draft');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Newer in Codex.', 'draft') }, [], 'draft');
    for (const [tool, when] of [['claude-cli', old], ['codex-cli', recent]] as const) for (const path of [join(folderOf(box, tool, 'draft'), 'SKILL.md'), folderOf(box, tool, 'draft')]) await utimes(path, when, when);
    const mine = await bytes(folderOf(box, 'claude-cli', 'draft')), codexBefore = await snapshot(folderOf(box, 'codex-cli', 'draft'));
    const home = await homeOf(box), [skill] = resolvableSkills(home);
    const codex = skill!.groups.find(group => group.tool === 'codex-cli')!, claude = skill!.groups.find(group => group.tool === 'claude-cli')!;
    assert.deepEqual([skill!.newest, claude.overwrites], [undefined, undefined]);
    assert.match(codex.overwrites ?? '', /Claude Code’s copy holds \.git/);
    assert.match(skill!.ambiguous ?? '', /Claude Code’s copy holds \.git.*: choose a copy\./);
    // Use newest leaves it alone.
    assert.deepEqual(previewResolution([skill!], withPreset([skill!], initialDraft([skill!]), 'newest'), home).plan, []);
    // An Apply that asks for the newer copy anyway is refused, naming what it would go over; nothing is written.
    const forced = await resolveSkills(box.context, box.tools, [{ key: 'draft', name: 'draft', expected: skill!.expected, takeIn: { tool: 'codex-cli', hash: codex.hash } }]);
    assert.deepEqual(forced.items.map(item => [item.status, item.made]), [['failed', []]]);
    assert.match(forced.items[0]!.message, /Claude Code’s copy holds \.git, which Central Knot’s copy would leave out, so it is left as it is\./);
    assert.deepEqual([await bytes(folderOf(box, 'claude-cli', 'draft')), await snapshot(folderOf(box, 'codex-cli', 'draft')), await itemOf(box, 'draft')], [mine, codexBefore, undefined]);
    // His own copy chosen: it stays as it is, .git and all, and Codex gets it.
    const draft = initialDraft([skill!]);
    draft.draft = { ...draft.draft!, copy: { tool: 'claude-cli', hash: claude.hash } };
    const done = await resolveSkills(box.context, box.tools, previewResolution([skill!], draft, home).plan);
    assert.deepEqual(done.items.map(item => item.status), ['done']);
    assert.deepEqual([await bytes(folderOf(box, 'claude-cli', 'draft')), await readFile(join(folderOf(box, 'codex-cli', 'draft'), 'SKILL.md'), 'utf8')], [mine, skillText('Older in Claude.', 'draft')]);
    // An editor's swap file put in Codex's copy since: Undo leaves the skill as it is and says why, the file kept.
    await writeFile(join(folderOf(box, 'codex-cli', 'draft'), '.SKILL.md.swp'), 'swap');
    const held = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([held.undone, held.skipped.map(each => each.reason)], [[], ['Codex’s copy holds .SKILL.md.swp, which Undo would take with it, so it isn’t undone here.']]);
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'draft'), '.SKILL.md.swp'), 'utf8'), 'swap');
    // Once it is gone, Undo again gives Codex's copy back exactly, its times too, and his own is as it was.
    await rm(join(folderOf(box, 'codex-cli', 'draft'), '.SKILL.md.swp'));
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], done.made.length]);
    assert.deepEqual([await bytes(folderOf(box, 'claude-cli', 'draft')), await snapshot(folderOf(box, 'codex-cli', 'draft'))], [mine, codexBefore]);
  } finally { await box.cleanup(); }
});

test('Resolve skills’ Undo gives a copy back with every file’s and folder’s own time, and one refused while a folder can’t be written is undone by a retry', { skip: lockSkip || posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    const at = (day: number) => new Date(Date.UTC(2026, 0, day, 3, 4, 5, 123));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Newer in Claude.') });
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Older in Codex.'), 'scripts/run.sh': { text: '#!/bin/sh\n', mode: 0o755 }, 'notes.md': 'his notes' });
    const codex = folderOf(box, 'codex-cli');
    for (const [path, day] of [['SKILL.md', 1], ['scripts/run.sh', 2], ['notes.md', 3], ['scripts', 4], ['', 5]] as const) await utimes(join(codex, path), at(day), at(day));
    for (const path of [join(folderOf(box, 'claude-cli'), 'SKILL.md'), folderOf(box, 'claude-cli')]) await utimes(path, at(9), at(9));
    const before = await snapshot(codex), home = await homeOf(box), skills = resolvableSkills(home);
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, withPreset(skills, initialDraft(skills), 'newest'), home).plan);
    assert.deepEqual(done.items.map(item => item.status), ['done']);
    // Codex's folder can't be written: refused before anything is marked undone, and said.
    const unlock = await lockPath(join(box.home, roots['codex-cli']), 'dir-readonly');
    let refused;
    try { refused = await undoResolution(box.context, box.tools, done.items); } finally { await unlock(); }
    assert.deepEqual([refused.undone, refused.skipped.map(each => each.reason)], [[], ['Codex’s skills folder can’t be written, so it isn’t undone here.']]);
    assert.equal((await readHistory(box.context)).filter(event => event.undoneBy).length, 0, 'nothing marked undone');
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], done.made.length]);
    const after = await snapshot(codex);
    assert.deepEqual(Object.keys(after), Object.keys(before));
    for (const [path, entry] of Object.entries(before)) {
      assert.deepEqual({ ...after[path], at: undefined }, { ...entry, at: undefined }, path);
      assert.ok(Math.abs(after[path]!.at! - entry.at!) <= 2, `${path} keeps its own time`);
    }
    assert.ok(Math.abs((await stat(codex)).mtimeMs - at(5).getTime()) <= 2, 'the folder keeps its own time');
  } finally { await box.cleanup(); }
});

test('Something that comes into a tool’s skills folder while the shared folder moves, or that folder swapped then: nothing is put there, what moved goes back, and what met it is as it was', { skip: posixOnly }, async () => {
  const cases: [string, (box: Box) => void, RegExp, (box: Box) => Promise<unknown>, unknown][] = [
    ['an entry of its name', box => { mkdirSync(folderOf(box, 'codex-cli')); writeFileSync(join(folderOf(box, 'codex-cli'), 'README.md'), 'mine'); },
      /Codex has “notes” in its skills folder now, so nothing is put in its place\./, async box => [await readdir(folderOf(box, 'codex-cli')), await readFile(join(folderOf(box, 'codex-cli'), 'README.md'), 'utf8')], [['README.md'], 'mine']],
    ['the folder swapped', box => { const root = join(box.home, roots['codex-cli']); renameSync(root, `${root}-was`); mkdirSync(root); writeFileSync(join(root, 'keep.txt'), 'mine'); },
      /Codex’s skills folder changed just now, so nothing is put in it\./, async box => [await readdir(join(box.home, roots['codex-cli'])), await readFile(join(box.home, roots['codex-cli'], 'keep.txt'), 'utf8')], [['keep.txt'], 'mine']],
  ];
  for (const [name, meet, said, what, was] of cases) {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli']);
    try {
      // The item as it was (what it has through the shared folder is a pass's own reading of the folders since).
      const kept = async () => { const { throughShared: _through, ...rest } = (await itemOf(box))!; return rest; };
      const { [roots['codex-cli']]: _codex, ...before } = await homeNow(box), item = await kept();
      box.context.fault = step => { if (step === 'take-over-move') meet(box); };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', said, name);
      assert.match(done.stopped ?? '', /Nothing was changed\.$/, name);
      const { [roots['codex-cli']]: _after, ...after } = await homeNow(box);
      assert.deepEqual([after, (await tookOver(box)).length, await kept(), await what(box)], [before, 0, item, was], name);
    } finally { await box.cleanup(); }
  }
});

test('An Undo that meets a file put in a copy the moment before that copy goes (.git, a draft~) leaves the copy as it is; with it taken away, Undo again finishes', { skip: posixOnly }, async () => {
  const { box } = await sharedHome(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    const before = await homeNow(box);
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped, undefined);
    const [entry] = await tookOver(box), copies = entry!.takenOver!.tools.map(each => folderOf(box, each.tool as Tool));
    let once = true;
    box.context.fault = step => {
      if (step !== 'before-remove' || !once) return;
      once = false;
      for (const copy of copies) { mkdirSync(join(copy, '.git'), { recursive: true }); writeFileSync(join(copy, '.git/HEAD'), 'ref'); writeFileSync(join(copy, 'draft~'), 'backup'); }
    };
    const stopped = await undoTakeOver(box.context, box.tools, entry!.id);
    box.context.fault = undefined;
    assert.match(stopped.stopped ?? '', /holds (\.git|draft~), which Central Knot’s copy leaves out, so it stays as it is\..*click Undo again to finish\./);
    for (const copy of copies) assert.deepEqual([await readFile(join(copy, '.git/HEAD'), 'utf8'), await readFile(join(copy, 'draft~'), 'utf8')], ['ref', 'backup'], copy);
    for (const copy of copies) { await rm(join(copy, '.git'), { recursive: true }); await rm(join(copy, 'draft~')); }
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual(await homeNow(box), before);
  } finally { await box.cleanup(); }
});

test('A take-over that can’t finish never writes over a skills record it can’t read or of a newer format, and never takes out a version it didn’t store', { skip: posixOnly }, async () => {
  for (const record of ['{ not a record', JSON.stringify({ format: 99, items: {} })]) {
    const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
    try {
      const file = join(storeDirectory(box.home), 'skills.json'), versions = join(storeDirectory(box.home), 'items/skills/notes/versions');
      assert.ok(await readFile(file, 'utf8'));
      const kept = await readdir(versions);
      box.context.fault = step => { if (step === 'take-over-move') { writeFileSync(file, record); throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); } };
      const done = await takeOver(box.context, box.tools, 'notes', 'copilot-cli');
      box.context.fault = undefined;
      assert.match(done.stopped ?? '', /^Could not take it over: .*What moved is back; Central Knot’s record of it couldn’t be put back/);
      assert.deepEqual([await readFile(file, 'utf8'), await readdir(versions)], [record, kept], 'left as it was, for a person to recover');
    } finally { await box.cleanup(); }
  }
  // Something at the place in the store a version of the copy would have, that isn't that version: declined, and it stays.
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    const ext = join(box.home, 'ext/linked');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText('Linked.', 'linked'));
    await symlink(ext, folderOf(box, 'claude-cli', 'linked'));
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex.', 'linked') }, [], 'linked');
    await applySkills(box.context, box.tools, [{ key: 'linked', on: true, except: [], seenOn: false, use: 'codex-cli' }]);
    const way = (await skillsView(box.context, box.tools)).items.find(each => each.key === 'linked')!.way!['claude-cli']!;
    assert.ok(way.kind === 'link');
    const place = join(storeDirectory(box.home), 'items/skills/linked/versions', way.hash);
    await mkdir(place, { recursive: true });
    await writeFile(join(place, 'his.txt'), 'not a version');
    const done = await takeOver(box.context, box.tools, 'linked', 'claude-cli');
    assert.match(done.stopped ?? '', /The version Central Knot keeps of it doesn’t read back as it should\. Nothing was changed\./);
    assert.deepEqual([await readdir(place), await readFile(join(place, 'his.txt'), 'utf8'), (await lstat(folderOf(box, 'claude-cli', 'linked'))).isSymbolicLink()], [['his.txt'], 'not a version', true]);
  } finally { await box.cleanup(); }
});

test('A take-over not undone yet stays in History past its days, its Undo the only way back to the folder kept; once undone, it goes with them', { skip: posixOnly }, async () => {
  const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
  try {
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped, undefined);
    const [entry] = await tookOver(box), later = Date.now() + 400 * 86_400_000;
    const at: ShareContext = { ...box.context, historyDays: 30, now: () => later };
    assert.deepEqual((await readHistory(at)).map(event => event.id), [entry!.id], 'only the take-over: everything else of its time is past its days');
    assert.equal((await undoTakeOver(at, box.tools, entry!.id)).stopped, undefined);
    const after: ShareContext = { ...at, now: () => later + 400 * 86_400_000 };
    assert.deepEqual(await readHistory(after), []);
  } finally { await box.cleanup(); }
});

test('Undo of a take-over goes by the shared entry’s own name where the disk tells case apart: another entry under another case is no reason to refuse, and stays', { skip: process.platform !== 'linux' && 'only where the disk tells case apart' }, async () => {
  const { box } = await sharedHome(['claude-cli', 'copilot-cli']);
  try {
    const before = await homeNow(box);
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'copilot-cli')).stopped, undefined);
    const [entry] = await tookOver(box), other = join(box.home, '.agents/skills/Notes');
    await mkdir(other);
    await writeFile(join(other, 'README.md'), 'his');
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual([await readdir(other), await readFile(join(other, 'README.md'), 'utf8')], [['README.md'], 'his']);
    await rm(other, { recursive: true });
    assert.deepEqual(await homeNow(box), before);
  } finally { await box.cleanup(); }
});

test('Resolve skills: a tool’s skills folder an earlier skill’s steps made is no change to a later skill, but one locked since is', { skip: lockSkip || posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli', 'pi-cli']);
  try {
    await rm(join(box.home, roots['pi-cli']), { recursive: true });
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    for (const name of ['alpha', 'beta', 'gamma']) {
      await put(box, 'claude-cli', { 'SKILL.md': skillText('Newer in Claude.', name) }, [], name);
      await put(box, 'codex-cli', { 'SKILL.md': skillText('Older in Codex.', name) }, [], name);
      for (const [tool, when] of [['claude-cli', recent], ['codex-cli', old]] as const) for (const path of [join(folderOf(box, tool, name), 'SKILL.md'), folderOf(box, tool, name)]) await utimes(path, when, when);
    }
    const home = await homeOf(box), skills = resolvableSkills(home);
    assert.equal(home.skills.folders?.roots['pi-cli']?.id, undefined, 'Pi’s skills folder isn’t there yet');
    const plan = previewResolution(skills, withPreset(skills, initialDraft(skills), 'newest'), home).plan;
    const first = await resolveSkills(box.context, box.tools, plan.slice(0, 2));
    assert.deepEqual(first.items.map(item => [item.key, item.status]), [['alpha', 'done'], ['beta', 'done']]);
    assert.equal(await readFile(join(folderOf(box, 'pi-cli', 'beta'), 'SKILL.md'), 'utf8'), skillText('Newer in Claude.', 'beta'));
    // Codex's skills folder can't be written since the preview: gamma is left as it is.
    const unlock = await lockPath(join(box.home, roots['codex-cli']), 'dir-readonly');
    try {
      const last = await resolveSkills(box.context, box.tools, plan.slice(2));
      assert.deepEqual(last.items.map(item => [item.key, item.status]), [['gamma', 'changed']]);
    } finally { await unlock(); }
  } finally { await box.cleanup(); }
});

test('Take over of OpenCode’s own link while Claude Code, whose folder it reads, holds Central Knot’s copy: OpenCode is given no copy of its own, and Undo makes its link again', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'opencode-cli']);
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText() });
    await turnOn(box);
    const ext = join(box.home, 'ext/notes'), link = join(box.home, roots['opencode-cli'], 'notes');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText());
    await mkdir(join(box.home, roots['opencode-cli']), { recursive: true });
    await symlink(ext, link);
    const before = await homeNow(box);
    assert.equal((await takeOver(box.context, box.tools, 'notes', 'opencode-cli')).stopped, undefined);
    const [entry] = await tookOver(box);
    assert.deepEqual([entry!.takenOver!.tools, await lstat(link).catch(() => undefined)], [[], undefined]);
    assert.equal((await undoTakeOver(box.context, box.tools, entry!.id)).stopped, undefined);
    assert.deepEqual(await homeNow(box), before);
  } finally { await box.cleanup(); }
});
