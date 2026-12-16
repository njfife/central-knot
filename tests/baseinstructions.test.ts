import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { lockSkip, withLock } from './fslock.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { syncOnceReport } from '../src/homepass.ts';
import { discover } from '../src/discovery.ts';
import { applyBase, baseView, instructionsView, saveInstruction, undoBase } from '../src/instructions.ts';
import { brokenBlock, fileWithBase, splitBase, withBase, withOwn, withoutBase } from '../src/basetext.ts';
import { instructionPass, recoverInstruction } from '../src/instructionpass.ts';
import { libraryGate, readRecord, saveRecord, sha256, type ShareContext } from '../src/share.ts';
import type { BaseApply, HarnessId, InstructionWrite } from '../src/types.ts';

test('The base block goes after a file’s own text (ending it with a line break), is replaced in place, and comes out leaving the own text', () => {
  const own = '# Mine\n- Keep this exactly.';
  const added = withBase(own, 'Shared one.\n');
  assert.equal(splitBase(added).own, own + '\n');
  assert.equal(splitBase(added).copy, 'Shared one.\n');
  // Text someone put after the block stays after it when the base changes.
  const later = `${added}Tail of my own.\n`;
  const changed = withBase(later, 'Shared two.\n');
  assert.ok(changed.startsWith(own) && changed.endsWith('Tail of my own.\n') && changed.includes('Shared two.') && !changed.includes('Shared one.'));
  assert.equal(withoutBase(changed), `${own}\nTail of my own.\n`);
  // Own text edited in the editor: the block stays as it is, after it.
  assert.equal(splitBase(withOwn(added, 'New own.\n')).copy, 'Shared one.\n');
  // A file holding only the base is never emptied when the base comes out, and a start with no end runs to the end of the file.
  assert.equal(withoutBase(withBase('', 'Only shared.\n')), 'Only shared.\n');
  assert.deepEqual(splitBase('Mine.\n<!-- Central Knot base instructions: start -->\nhalf'), { own: 'Mine.\n', copy: 'half' });
});

const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
async function sandbox(present: HarnessId[] = tools) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-base-')));
  const home = join(base, 'home');
  for (const folder of ['.claude', '.copilot', '.codex', ...(present.includes('pi-cli') ? ['.pi/agent'] : [])]) await mkdir(join(home, folder), { recursive: true });
  const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real') };
  const snapshots = () => Promise.all(present.map(harness => discover({ home, mode: 'custom', harness })));
  // What the review would have shown: every file with the hash it holds now.
  const seen = async () => Object.fromEntries((await instructionsView(context, await snapshots())).map(file => [file.tool, { path: file.path, hash: file.hash, location: file.location }]));
  /** Saves `text` as the base for `chosen`, as reviewed just now. */
  const set = async (text: string, chosen: HarnessId[], more: Partial<BaseApply> = {}) => applyBase(context, await snapshots(), { text, expected: (await baseView(context)).hash, seen: await seen(), tools: chosen, ...more });
  const file = (path: string) => join(home, path);
  /** How a tool's file holds the base now. */
  const state = async (tool: HarnessId) => (await instructionsView(context, await snapshots())).find(entry => entry.tool === tool)!.base!.state;
  return { home, context, snapshots, seen, set, file, state, cleanup: () => rm(base, { recursive: true, force: true }) };
}

test('Starting from one tool’s instructions shares them; a change after the review stops the save; Undo puts every file back', async () => {
  const box = await sandbox();
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), copilot = box.file('.copilot/copilot-instructions.md');
  try {
    await writeFile(claude, 'Be brief.\n');
    await writeFile(codex, 'Codex only.\n');
    const first = await box.set('Be brief.\n', tools, { adopt: 'claude-cli' });
    assert.deepEqual(first.left, []);
    assert.equal(splitBase(await readFile(claude, 'utf8')).own, '');
    assert.equal(splitBase(await readFile(codex, 'utf8')).own, 'Codex only.\n');
    assert.equal(splitBase(await readFile(copilot, 'utf8')).copy, 'Be brief.\n');

    // A tool file changed after the review stops the save before anything is written.
    const stale = await box.seen();
    const before = await readFile(claude, 'utf8');
    await writeFile(claude, `${before}Typed after the review.\n`);
    const stopped = await applyBase(box.context, await box.snapshots(), { text: 'Other.\n', expected: (await baseView(box.context)).hash, seen: stale, tools });
    assert.ok(stopped.changed && !(await readFile(codex, 'utf8')).includes('Other.') && (await baseView(box.context)).text === 'Be brief.\n');
    await writeFile(claude, before);

    // base.md edited outside Central Knot: a save reviewed before that writes nothing, and an Undo of an older save is refused.
    const baseFile = box.file('.central-knot/instructions/base.md');
    const reviewedHash = (await baseView(box.context)).hash;
    await writeFile(baseFile, 'Edited in base.md.\n');
    assert.ok((await applyBase(box.context, await box.snapshots(), { text: 'Other.\n', expected: reviewedHash, seen: await box.seen(), tools })).changed);
    assert.equal((await undoBase(box.context, await box.snapshots(), first.undo!)).written.length, 0);
    assert.equal(await readFile(baseFile, 'utf8'), 'Edited in base.md.\n');
    await writeFile(baseFile, 'Be brief.\n');

    // Undo: every file back byte for byte, the file the save created gone, no tool on the list.
    await undoBase(box.context, await box.snapshots(), first.undo!);
    assert.equal(await readFile(claude, 'utf8'), 'Be brief.\n');
    assert.equal(await readFile(codex, 'utf8'), 'Codex only.\n');
    await assert.rejects(stat(copilot));
    assert.deepEqual((await baseView(box.context)).tools, []);
  } finally { await box.cleanup(); }
});

test('A copy edited in a tool’s file stays until the person chooses, also after using it as the base and undoing that', async () => {
  const box = await sandbox();
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  try {
    await writeFile(codex, 'Codex only.\n');
    await box.set('Be brief.\n', tools);
    await writeFile(codex, (await readFile(codex, 'utf8')).replace('Be brief.', 'Be very brief.'));
    assert.equal(await box.state('codex-cli'), 'edited');
    const second = await box.set('Be brief.\nCite files.\n', tools);
    assert.deepEqual(second.left, [{ tool: 'codex-cli', why: 'edited' }]);
    assert.match(await readFile(codex, 'utf8'), /Be very brief\./);
    assert.match(await readFile(claude, 'utf8'), /Cite files\./);

    // Put the base back in Codex, then undo that: Codex's edited copy returns exactly.
    const editedCodex = await readFile(codex, 'utf8');
    const putBack = await box.set('Be brief.\nCite files.\n', tools, { overwrite: ['codex-cli'] });
    assert.equal(splitBase(await readFile(codex, 'utf8')).copy, 'Be brief.\nCite files.\n');
    await undoBase(box.context, await box.snapshots(), putBack.undo!);
    assert.equal(await readFile(codex, 'utf8'), editedCodex);

    // Use Codex's copy as the base, then undo that: the copy is still Codex's own edit, and the next save leaves it alone.
    const adopted = await box.set(splitBase(editedCodex).copy!, tools);
    assert.match(await readFile(claude, 'utf8'), /Be very brief\./);
    await undoBase(box.context, await box.snapshots(), adopted.undo!);
    assert.equal(await box.state('codex-cli'), 'edited');
    assert.deepEqual((await box.set('Be brief.\nCite files.\nAnd more.\n', tools)).left, [{ tool: 'codex-cli', why: 'edited' }]);
    assert.equal(await readFile(codex, 'utf8'), editedCodex);
  } finally { await box.cleanup(); }
});

test('Taking a tool off takes the block out, keeps own text and edited copies, and adding it again never repeats the base', async t => {
  const box = await sandbox();
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), copilot = box.file('.copilot/copilot-instructions.md');
  try {
    await writeFile(codex, 'Codex only.\n');
    await writeFile(claude, 'Claude only.\n');
    await box.set('Be brief.\n', tools);
    await box.set('Shared.\n', tools);
    // Copilot's file deleted meanwhile is not created again; Codex's edited copy stays; Claude keeps its own text.
    await rm(copilot);
    await writeFile(codex, (await readFile(codex, 'utf8')).replace('Shared.', 'Shared, mine.'));
    const off = await box.set('Shared.\n', ['claude-cli']);
    assert.ok((await readFile(claude, 'utf8')).startsWith('Claude only.\n\n<!--'));
    assert.match(await readFile(codex, 'utf8'), /Shared, mine\./);
    assert.deepEqual(off.left, [{ tool: 'codex-cli', why: 'edited' }]);
    await assert.rejects(stat(copilot));

    // A file that held only the base keeps it as plain text when taken off; added again (even after a failed write), that text
    // goes back into the block instead of being repeated.
    await box.set('Shared.\n', ['claude-cli', 'copilot-cli']);
    await box.set('Shared.\n', ['claude-cli']);
    assert.equal(await readFile(copilot, 'utf8'), 'Shared.\n');
    await t.test('a failed write into a read-only folder keeps the plain-text record for the retry', { skip: lockSkip }, async () => {
      const blocked = await withLock(box.file('.copilot'), 'dir-readonly', () => box.set('Shared.\n', ['claude-cli', 'copilot-cli']));
      assert.ok(blocked.left.some(entry => entry.tool === 'copilot-cli' && entry.why === 'failed'));
      // Taken off again before the retry (nothing to change in the file): the record of the plain text stays.
      await box.set('Shared.\n', ['claude-cli']);
      assert.equal(await readFile(copilot, 'utf8'), 'Shared.\n');
    });
    await box.set('Shared.\n', ['claude-cli', 'copilot-cli']);
    await box.set('Shared, now.\n', ['claude-cli', 'copilot-cli']);
    assert.deepEqual(splitBase(await readFile(copilot, 'utf8')), { own: '', copy: 'Shared, now.\n' });

    // Text that merely matches an earlier base is the tool's own: a new base goes after it.
    await writeFile(claude, 'Be brief.\n');
    await box.set('Use tabs.\n', ['claude-cli', 'copilot-cli']);
    assert.ok((await readFile(claude, 'utf8')).startsWith('Be brief.\n\n<!--'));
  } finally { await box.cleanup(); }
});

test('Tools reading one linked file are one destination: chosen together and written once', async () => {
  const box = await sandbox();
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  try {
    await writeFile(claude, 'Mine.\n');
    await symlink(claude, codex);
    assert.deepEqual((await instructionsView(box.context, await box.snapshots())).find(file => file.tool === 'codex-cli')!.sameFile, ['claude-cli']);
    const captured: InstructionWrite[] = [];
    box.context.instructionWritten = file => captured.push(file);
    // Started from Codex's AGENTS.md (the second reader): the text moves into the block once, not repeated.
    const saved = await box.set('Mine.\n', ['claude-cli', 'codex-cli'], { adopt: 'codex-cli' });
    assert.deepEqual([saved.written.length, saved.left], [1, []]);
    assert.deepEqual(captured.map(file => [file.readers, file.before, file.after]),
      [[['claude-cli', 'codex-cli'], 'Mine.\n', await readFile(claude, 'utf8')]]);
    assert.deepEqual(splitBase(await readFile(claude, 'utf8')), { own: '', copy: 'Mine.\n' });
    // Unticking one of them leaves the file with the base, since the other still reads it; a base edit writes it once.
    await box.set('Shared.\n', ['codex-cli']);
    const edited = await box.set('Shared, again.\n', ['codex-cli']);
    assert.deepEqual([edited.written.length, edited.left], [1, []]);
    assert.deepEqual(splitBase(await readFile(claude, 'utf8')), { own: '', copy: 'Shared, again.\n' });
  } finally { await box.cleanup(); }
});

test('Putting back an earlier version of a tool’s file reads as an older base, not an edit made there', async () => {
  const box = await sandbox();
  const codex = box.file('.codex/AGENTS.md');
  try {
    await writeFile(codex, 'Codex only.\n');
    await box.set('Be brief.\n', tools);
    const older = await readFile(codex, 'utf8');
    await box.set('Be brief.\nCite files.\n', tools);
    const now = await readFile(codex, 'utf8');
    await saveInstruction(box.context, await box.snapshots(), 'codex-cli', older, (await box.seen())['codex-cli']!.hash, true);
    assert.equal(await box.state('codex-cli'), 'older');
    assert.equal((await box.set('Be brief.\nCite files.\n', tools)).left.length, 0);
    assert.equal(await readFile(codex, 'utf8'), now);
    // Saving its own text from its editor keeps the block as it is.
    await saveInstruction(box.context, await box.snapshots(), 'codex-cli', withOwn(now, 'Codex, reworded.\n'), (await box.seen())['codex-cli']!.hash);
    assert.deepEqual([splitBase(await readFile(codex, 'utf8')).own, await box.state('codex-cli')], ['Codex, reworded.\n', 'same']);
    // A version whose copy was edited by hand back then stays protected as an edit when put back.
    const handEdited = (await readFile(codex, 'utf8')).replace('Cite files.', 'Cite every file.');
    await saveInstruction(box.context, await box.snapshots(), 'codex-cli', handEdited, (await box.seen())['codex-cli']!.hash, true);
    assert.equal(await box.state('codex-cli'), 'edited');
  } finally { await box.cleanup(); }
});

test('An Undo that leaves a file changed since alone keeps its record, so its copy still reads as Central Knot’s', async () => {
  const box = await sandbox();
  const codex = box.file('.codex/AGENTS.md');
  try {
    await writeFile(codex, 'Codex only.\n');
    await box.set('Be brief.\n', tools);
    const second = await box.set('Be brief.\nCite files.\n', tools);
    await writeFile(codex, `Codex, edited since.\n${(await readFile(codex, 'utf8')).replace('Codex only.\n', '')}`);
    const undone = await undoBase(box.context, await box.snapshots(), second.undo!);
    assert.deepEqual(undone.left, [{ tool: 'codex-cli', why: 'edited' }]);
    assert.equal(await box.state('codex-cli'), 'older');
  } finally { await box.cleanup(); }
});

test('A file linked after the base was saved counts as chosen for every tool reading it', async () => {
  const box = await sandbox();
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  try {
    await writeFile(claude, 'Mine.\n');
    await box.set('Shared.\n', ['claude-cli']);
    await symlink(claude, codex);
    const codexFile = (await instructionsView(box.context, await box.snapshots())).find(file => file.tool === 'codex-cli')!;
    assert.deepEqual([codexFile.base!.chosen, codexFile.base!.state], [true, 'same']);
  } finally { await box.cleanup(); }
});

test('Pi with only a CLAUDE.md gets the base in that file, so no new AGENTS.md shadows it', async () => {
  const box = await sandbox(['claude-cli', 'pi-cli']);
  try {
    await writeFile(box.file('.pi/agent/CLAUDE.md'), 'Pi own.\n');
    await box.set('Shared.\n', ['pi-cli']);
    await assert.rejects(stat(box.file('.pi/agent/AGENTS.md')));
    assert.deepEqual(splitBase(await readFile(box.file('.pi/agent/CLAUDE.md'), 'utf8')), { own: 'Pi own.\n', copy: 'Shared.\n' });
  } finally { await box.cleanup(); }
});

test('A save and its Undo act on the file the review named: an override that appears is never written or removed', async () => {
  const box = await sandbox();
  const agents = join(box.home, '.codex/AGENTS.md'), override = join(box.home, '.codex/AGENTS.override.md');
  try {
    const save = async () => applyBase(box.context, await box.snapshots(), { text: 'Shared.\n', expected: (await baseView(box.context)).hash, seen: reviewed, tools: ['codex-cli'] });
    // Reviewed, then an override appears with the same text: Codex now reads another file, so nothing is saved.
    await writeFile(agents, 'Mine.\n');
    let reviewed = await box.seen();
    await writeFile(override, 'Mine.\n');
    assert.ok((await save()).changed);
    await rm(override); await rm(agents);
    // Saved (creating AGENTS.md), then an override appears: Undo removes the file it created and leaves the override.
    reviewed = await box.seen();
    const saved = await save();
    await writeFile(override, await readFile(agents, 'utf8'));
    const undone = await undoBase(box.context, await box.snapshots(), saved.undo!);
    assert.deepEqual(undone.left, []);
    await assert.rejects(stat(agents));
    assert.ok((await stat(override)).isFile());
  } finally { await box.cleanup(); }
});

test('Editing local lines preserves all untouched bytes on both sides of the original block', () => {
  const block = withBase('', 'Shared.\n').replaceAll('\n', '\r\n');
  const file = 'Before.\r\n\r\n' + block + 'Tail.\nLast line';
  assert.equal(withOwn(file, splitBase(file).own), file);
  assert.equal(withOwn(file, splitBase(file).own + '\nMore.'), file + '\nMore.');
  assert.equal(withOwn(file, 'Changed.\r\nTail.\nLast line'), file.replace('Before.', 'Changed.'));
  assert.equal(withOwn(file, 'Before.\r\nChanged.\nLast line'), file.replace('Tail.', 'Changed.'));
  assert.equal(withOwn(block + 'Tail.', 'Tail.\nNew.'), block + 'Tail.\nNew.');
  assert.equal(withBase(file, 'New.\n'), file.replace('Shared.\r\n', 'New.\n'));
});

const agedEdit = async (path: string, from: string, to: string) => {
  await writeFile(path, (await readFile(path, 'utf8')).replace(from, to));
  await utimes(path, new Date(0), new Date(0));
};
const noDraft = () => false;
const pass = async (box: Awaited<ReturnType<typeof sandbox>>, active = true, draft = noDraft) =>
  instructionPass(box.context, await box.snapshots(), active, draft);

test('Automatic edits reach other managed tools, preserve local spans, and support checked Undo and keep only here', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), local = box.file('.copilot/copilot-instructions.md');
  await writeFile(claude, 'Before.\r\n');
  await writeFile(codex, 'Mine.\n');
  await writeFile(local, 'Excluded.\n');
  await box.set('Rule.', ['claude-cli', 'codex-cli']);
  const a = await readFile(claude, 'utf8') + 'Tail.\r\n', b = await readFile(codex, 'utf8');
  await writeFile(claude, a);
  await agedEdit(claude, 'Rule.', 'Rule.\nAdded.');
  assert.equal((await pass(box)).outcome, undefined, 'a home without a sync record is left alone');
  await libraryGate(box.context, { start: true });
  assert.equal((await pass(box, false)).outcome, undefined);
  assert.equal((await pass(box, true, () => true)).outcome, undefined);
  assert.equal(await readFile(codex, 'utf8'), b);
  const synced = await pass(box), change = synced.outcome!;
  assert.match(syncOnceReport([], undefined, [synced]).text, /Updated shared instructions in Codex/);
  assert.equal(syncOnceReport([], undefined, [{ seen: '', status: 'compare' }]).warn, true);
  assert.deepEqual([change.origins, change.recipients, change.excluded, change.addition], [['claude-cli'], ['codex-cli'], ['copilot-cli'], 'Added.\n']);
  assert.equal((await baseView(box.context)).last?.id, change.id);
  assert.deepEqual([change.action, change.path, change.sourceHash, change.recoveryId], ['automatic', claude, sha256(await readFile(claude)), change.id]);
  assert.deepEqual(change.written, [{ tool: 'codex-cli', path: codex, afterHash: sha256(await readFile(codex)),
    readers: ['codex-cli'], before: b, after: await readFile(codex, 'utf8') }]);
  assert.equal((await baseView(box.context)).last?.written[0].before, undefined, 'file diffs belong only in history');
  assert.deepEqual(change.local, ['claude-cli', 'codex-cli']);
  assert.equal(await readFile(claude, 'utf8'), a.replace('Rule.', 'Rule.\nAdded.'));
  assert.equal(await readFile(codex, 'utf8'), b.replace('Rule.', 'Rule.\nAdded.'));
  assert.equal((await pass(box)).outcome, undefined);
  const recover = async (id: string, action: 'undo' | 'keep') => recoverInstruction(box.context, await box.snapshots(), id, action, noDraft);
  assert.equal((await recover(change.id, 'undo')).stopped, undefined);
  assert.equal(await readFile(claude, 'utf8'), a);
  assert.equal(await readFile(codex, 'utf8'), b);
  assert.equal((await pass(box)).outcome, undefined, 'Undo sticks');
  await agedEdit(claude, 'Rule.', 'Rule.\nAdded.');
  const next = (await pass(box)).outcome!;
  assert.ok((await recover(change.id, 'keep')).stopped, 'an older event id cannot change the files');
  assert.equal((await recover(next.id, 'keep')).stopped, undefined);
  assert.equal(await readFile(claude, 'utf8'), a + 'Added.\n');
  assert.equal(await readFile(codex, 'utf8'), b);
  assert.equal(await readFile(local, 'utf8'), 'Excluded.\n');
  assert.equal((await pass(box)).outcome, undefined);
});

test('Choosing all current tools on first share follows future tools. Linked files have one diff naming every reader.', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), local = box.file('.copilot/copilot-instructions.md');
  await writeFile(codex, 'Local text.');
  await symlink(codex, local);
  await libraryGate(box.context, { start: true });
  await box.set('One.', tools);
  assert.equal((await baseView(box.context)).all, true);
  await agedEdit(claude, 'One.', 'Two.');
  const forward = (await pass(box)).outcome!;
  assert.equal(forward.written.length, 1);
  assert.deepEqual(new Set(forward.written[0].readers), new Set(['codex-cli', 'copilot-cli']));
  await agedEdit(codex, 'Two.', 'Three.');
  const back = (await pass(box)).outcome!;
  assert.deepEqual(new Set(back.readers), new Set(['codex-cli', 'copilot-cli']));
});

test('All tools follows a later managed tool, preserves old notes, handles an excluded linked reader and does not broaden legacy lists', async t => {
  const present: HarnessId[] = ['claude-cli'];
  const box = await sandbox(present);
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  const codex = box.file('.codex/AGENTS.md'), claude = box.file('.claude/CLAUDE.md');
  await box.set('One.', present, { all: false });
  present.push('codex-cli');
  await writeFile(codex, 'Private note.\r\n');
  assert.equal((await pass(box)).outcome, undefined);
  present.pop();
  await box.set('Shared.', present, { all: true });
  present.push('codex-cli');
  assert.deepEqual((await pass(box)).outcome?.recipients, ['codex-cli']);
  assert.equal(await readFile(codex, 'utf8'), withBase('Private note.\r\n', 'Shared.'));
  assert.equal((await pass(box)).outcome, undefined);
  await saveRecord(box.home, { ...(await readRecord(box.home)).record!, leftOut: ['codex-cli'] });
  await rm(codex);
  await symlink(claude, codex);
  await agedEdit(claude, 'Shared.', 'Only this file.');
  assert.equal((await pass(box)).outcome, undefined);
  assert.equal((await baseView(box.context)).text, 'Shared.');
  assert.ok((await instructionsView(box.context, await box.snapshots()))[0].blocked);
});

test('Competing, partial, unknown and missing blocks wait for comparison. A stale decision cannot overwrite files or tool choices', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  await box.set('One.', tools, { all: true });
  await agedEdit(claude, 'One.', 'Two.');
  const old = await readFile(codex, 'utf8');
  for (const text of [old.replace('One.', 'Three.'), old.split('One.')[0] + 'Half', old + old, 'Local only.', '', Buffer.from([0xff])]) {
    await writeFile(codex, text);
    await utimes(codex, new Date(0), new Date(0));
    assert.equal((await pass(box)).outcome, undefined);
    assert.equal((await baseView(box.context)).text, 'One.');
    assert.deepEqual(await readFile(codex), Buffer.from(text));
  }
  await writeFile(codex, old);
  const review = await box.seen(), revision = (await baseView(box.context)).revision;
  await agedEdit(codex, 'One.', 'Three.');
  assert.ok((await box.set('Two.', tools, { overwrite: tools, seen: review })).changed);
  assert.equal((await box.set('Two.', tools, { overwrite: tools, retainDraft: 'Unsubmitted.' })).left.length, 0);
  assert.ok((await baseView(box.context)).versions.some(v => v.firstLine === 'Unsubmitted.'));
  assert.ok((await instructionsView(box.context, await box.snapshots())).find(f => f.tool === 'codex-cli')!.versions.some(v => v.firstLine.includes('Central Knot')));
  assert.ok((await box.set('One.', tools, { revision })).changed);
  assert.equal((await pass(box)).outcome, undefined);
});

test('A new override cannot claim the role of the known shared file, even with intact markers', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Old.', tools, { all: true });
  const override = box.file('.codex/AGENTS.override.md');
  await writeFile(override, withBase('Mine.', 'Unknown.'));
  await utimes(override, new Date(0), new Date(0));
  assert.equal((await pass(box)).outcome, undefined);
  assert.equal((await baseView(box.context)).text, 'Old.');
  assert.equal((await instructionsView(box.context, await box.snapshots())).find(file => file.tool === 'codex-cli')!.base?.issue, 'unknown');
});

test('Undo of accepting an edited copy keeps the returned version from being silently re-adopted', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Old.', tools, { all: true });
  const claude = box.file('.claude/CLAUDE.md');
  await agedEdit(claude, 'Old.', 'Outside.');
  const accepted = await box.set('Outside.\n', tools, { overwrite: tools });
  assert.ok(accepted.undo);
  await undoBase(box.context, await box.snapshots(), accepted.undo);
  assert.equal((await pass(box)).outcome, undefined);
  assert.equal((await baseView(box.context)).text, 'Old.');
  assert.equal(splitBase(await readFile(claude, 'utf8')).copy, 'Outside.\n');
});

test('An older restored copy stays put. A later external edit is never inferred from local text', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Old.', tools, { all: true });
  const claude = box.file('.claude/CLAUDE.md');
  const old = await readFile(claude, 'utf8');
  await box.set('Current.', tools);
  await saveInstruction(box.context, await box.snapshots(), 'claude-cli', old, (await box.seen())['claude-cli']!.hash, true);
  assert.equal((await pass(box)).outcome, undefined);
  await writeFile(claude, old + 'Local note.');
  assert.equal((await pass(box)).outcome, undefined);
  assert.equal(await readFile(claude, 'utf8'), old + 'Local note.');
  assert.equal((await baseView(box.context)).text, 'Current.');
});

test('Unreadable files prevent inference. A failed destination retries only itself and does not pollute activity', { skip: lockSkip }, async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('First.', tools, { all: true });
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), copilot = box.file('.copilot/copilot-instructions.md');
  await agedEdit(claude, 'First.', 'Second.');
  const held = await withLock(codex, 'file-unreadable', () => pass(box));
  assert.equal(held.status, 'blocked');
  assert.equal(held.outcome, undefined);
  assert.equal((await baseView(box.context)).text, 'First.');
  assert.equal(splitBase(await readFile(copilot, 'utf8')).copy, 'First.\n');
  await withLock(box.file('.codex'), 'dir-readonly', async () => {
    const partial = await pass(box);
    assert.deepEqual(partial.outcome?.recipients, ['copilot-cli']);
    assert.deepEqual(partial.outcome?.left, [{ tool: 'codex-cli', why: 'failed' }]);
    assert.equal((await pass(box)).outcome, undefined);
    const dest = (await instructionsView(box.context, await box.snapshots())).find(file => file.tool === 'codex-cli')!;
    assert.equal(dest.versions.length, 1, 'an unchanged failure does not accumulate duplicate backups');
  });
  assert.equal(splitBase(await readFile(codex, 'utf8')).copy, 'First.\n');
  const caught = await pass(box);
  assert.deepEqual(caught.outcome?.recipients, ['codex-cli']);
  assert.equal(splitBase(await readFile(codex, 'utf8')).copy, 'Second.\n');
  assert.equal((await pass(box)).outcome, undefined);
});

test('Broken markers cannot supply a shared version. An explicit repair keeps uncertain text local', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('First.', tools, { all: true });
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  const broken = (await readFile(claude, 'utf8')).replace(/First\.[\s\S]*$/, 'Maybe local.\n');
  await writeFile(claude, broken);
  assert.equal((await pass(box)).status, 'compare');
  assert.equal((await box.set('First.', tools, { overwrite: ['claude-cli'] })).left.length, 0);
  assert.deepEqual(splitBase(await readFile(claude, 'utf8')), { own: 'Maybe local.\n', copy: 'First.\n' });
  assert.equal(splitBase(await readFile(codex, 'utf8')).own, '');
  assert.equal((await pass(box)).outcome, undefined);
});

test('Editing both paragraphs never splits a word and a damaged marker never eats adjacent text', () => {
  const block = withBase('', 'Shared.\n');
  assert.equal(withOwn('Before.\n' + block + 'note.\n', 'Revised.\nfootnote.\n'), 'Revised.\n' + block + 'footnote.\n');
  const damaged = [block.trimEnd() + 'Local.\n', block.replace('end -->', 'en') + 'Local.\n'];
  for (const text of damaged) {
    const repair = fileWithBase(text, 'Shared.', heldRepair);
    assert.ok('next' in repair);
    assert.equal(brokenBlock(repair.next), false);
    assert.ok(repair.next.includes('Local.\n'));
    assert.deepEqual(fileWithBase(repair.next, 'Shared.', heldRepair), repair);
  }
});
const heldRepair = { chosen: true, action: 'putBack' as const };

test('A legacy home verifies a matching binding silently before accepting future shared edits', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  const list = box.file('.central-knot/instructions/base-tools.json');
  await box.set('Shared.', tools);
  const legacy = JSON.parse(await readFile(list, 'utf8'));
  delete legacy.locations;
  await writeFile(list, JSON.stringify(legacy));
  const override = box.file('.codex/AGENTS.override.md');
  await writeFile(override, withBase('', 'Unsure.'));
  await utimes(override, new Date(0), new Date(0));
  assert.equal((await pass(box)).status, 'compare');
  assert.equal((await baseView(box.context)).text, 'Shared.');
  await rm(override);
  assert.equal((await pass(box)).outcome, undefined);
  await agedEdit(box.file('.codex/AGENTS.md'), 'Shared.', 'Verified.');
  assert.equal((await pass(box)).outcome?.after, 'Verified.\n');
});

test('An excluded tool with an unreadable override cannot stop the selected readers', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Shared.', ['claude-cli', 'copilot-cli']);
  await writeFile(box.file('.codex/AGENTS.override.md'), Buffer.from([0xff]));
  await agedEdit(box.file('.claude/CLAUDE.md'), 'Shared.', 'Changed.');
  assert.deepEqual((await pass(box)).outcome?.recipients, ['copilot-cli']);
});

test('An identical replacement or a new linked reader cannot redirect Only in, a shared save or recovery', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Shared.', tools, { all: true });
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md');
  const opened = (await instructionsView(box.context, await box.snapshots()))[0];
  const stale = await box.seen();
  await rm(claude); await symlink(codex, claude);
  assert.ok((await saveInstruction(box.context, await box.snapshots(), opened.tool,
    'Only Claude.\n' + opened.text, opened.hash, false, undefined, opened.path, opened.location)).stopped);
  assert.ok((await box.set('Other.', tools, { seen: stale })).changed);
  await rm(claude); await writeFile(claude, opened.text);
  await agedEdit(codex, 'Shared.', 'Shared.\nAdded.');
  const result = (await pass(box)).outcome!;
  const override = box.file('.codex/AGENTS.override.md');
  const original = await readFile(codex, 'utf8');
  await writeFile(override, original);
  assert.ok((await recoverInstruction(box.context, await box.snapshots(), result.id, 'keep', noDraft)).stopped);
  assert.equal(await readFile(override, 'utf8'), original);
});

test('A restored reader keeps its older block during both automatic sharing and recovery for other readers', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  const codex = box.file('.codex/AGENTS.md');
  await box.set('Old.', tools, { all: true });
  const old = await readFile(codex, 'utf8');
  await box.set('Now.', tools);
  await saveInstruction(box.context, await box.snapshots(), 'codex-cli', old, (await box.seen())['codex-cli']!.hash, true);
  await agedEdit(box.file('.claude/CLAUDE.md'), 'Now.', 'Now.\nAdded.');
  const edit = await pass(box);
  assert.deepEqual(edit.outcome?.recipients, ['copilot-cli']);
  assert.equal((await recoverInstruction(box.context, await box.snapshots(), edit.outcome!.id, 'undo', noDraft)).stopped, undefined);
  assert.equal(await readFile(codex, 'utf8'), old);
  assert.equal((await baseView(box.context)).text, 'Now.');
});

test('Editing both sides keeps the last line before and the first line after, even when the tail is removed', () => {
  const block = withBase('', 'Shared.');
  const text = 'A.\nB.\n\n' + block + 'C.\nD.\n';
  assert.equal(withOwn(text, 'A.\nB2.\nC2.\nD.\n'), 'A.\nB2.\n\n' + block + 'C2.\nD.\n');
  assert.equal(withOwn(text, 'A.\nB2.\n'), 'A.\nB2.\n\n' + block);
});

test('A damaged tool list keeps files and session content readable and prevents saves', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  await box.set('Keep.', tools, { all: true });
  const path = box.file('.central-knot/instructions/base-tools.json');
  const saved = await readFile(path, 'utf8');
  await writeFile(path, '{');
  const files = await instructionsView(box.context, await box.snapshots(), true, false);
  assert.equal(files.length, 3);
  assert.match(files[0].text, /Keep\./);
  assert.match((await baseView(box.context)).problem!, /base-tools.json/);
  assert.ok((await saveInstruction(box.context, await box.snapshots(), files[0].tool, 'Other.', files[0].hash)).stopped);
  assert.ok((await box.set('Other.', tools)).stopped);
  assert.equal((await pass(box)).status, 'blocked');
  assert.equal(await readFile(path, 'utf8'), '{');
  await writeFile(path, saved);
  assert.equal((await baseView(box.context)).text, 'Keep.');
});

test('Undo does not follow a redirected link even to a file with byte-identical text', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  const claude = box.file('.claude/CLAUDE.md'), elsewhere = box.file('different.md');
  await writeFile(claude, 'Local.');
  const saved = await box.set('Shared.', ['claude-cli']);
  const identical = await readFile(claude, 'utf8');
  await rm(claude);
  await writeFile(elsewhere, identical);
  await symlink(elsewhere, claude);
  const result = await undoBase(box.context, await box.snapshots(), saved.undo!);
  assert.deepEqual(result.left, [{ tool: 'claude-cli', why: 'edited' }]);
  assert.equal(await readFile(elsewhere, 'utf8'), identical);
});

test('Adopting local instructions after a base already exists replaces the shared block once (including symlinked files) and Undo restores exact bytes', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), copilot = box.file('.copilot/copilot-instructions.md');
  await writeFile(claude, 'Claude local rule.\n');
  await writeFile(codex, 'Codex only.\n');
  await box.set('Initial shared.\n', ['claude-cli', 'codex-cli']);
  const claudeBefore = await readFile(claude, 'utf8');
  const codexBefore = await readFile(codex, 'utf8');
  assert.equal(splitBase(claudeBefore).own, 'Claude local rule.\n');
  assert.equal(splitBase(claudeBefore).copy, 'Initial shared.\n');

  // Revisit: adopt Claude's local instructions to replace the existing base without duplicating generated blocks.
  const replaced = await box.set('Claude local rule.\n', ['claude-cli', 'codex-cli'], { adopt: 'claude-cli' });
  assert.deepEqual(replaced.left, []);
  const claudeAfter = await readFile(claude, 'utf8');
  const codexAfter = await readFile(codex, 'utf8');
  assert.equal((claudeAfter.match(/<!-- Central Knot base instructions: start/g) ?? []).length, 1, 'exactly one generated block in CLAUDE.md');
  assert.deepEqual(splitBase(claudeAfter), { own: '', copy: 'Claude local rule.\n' });
  assert.deepEqual(splitBase(codexAfter), { own: 'Codex only.\n', copy: 'Claude local rule.\n' });
  assert.equal((codexAfter.match(/<!-- Central Knot base instructions: start/g) ?? []).length, 1, 'exactly one generated block in AGENTS.md');
  await assert.rejects(stat(copilot), 'excluded tool stays untouched');
  const versions = (await baseView(box.context)).versions.map(v => v.firstLine);
  assert.ok(versions.includes('Initial shared.'), 'previous base stays in Earlier versions');

  // Undo restores every file and base.md byte for byte.
  const undone = await undoBase(box.context, await box.snapshots(), replaced.undo!);
  assert.deepEqual(undone.left, []);
  assert.equal(await readFile(claude, 'utf8'), claudeBefore);
  assert.equal(await readFile(codex, 'utf8'), codexBefore);
  assert.equal((await baseView(box.context)).text, 'Initial shared.\n');

  // Multiple tools reading one symlinked file with an existing shared block + local lines: adopt writes once with one block.
  await rm(codex);
  await symlink(claude, codex);
  await box.set('Existing shared.\n', ['claude-cli', 'codex-cli']);
  const linkedBefore = await readFile(claude, 'utf8');
  assert.equal(splitBase(linkedBefore).own, 'Claude local rule.\n');
  const linkedReplaced = await box.set('Claude local rule.\n', ['claude-cli', 'codex-cli'], { adopt: 'claude-cli' });
  assert.deepEqual([linkedReplaced.written.length, linkedReplaced.left], [1, []]);
  const linkedAfter = await readFile(claude, 'utf8');
  assert.equal((linkedAfter.match(/<!-- Central Knot base instructions: start/g) ?? []).length, 1, 'symlinked multi-tool file keeps one generated block');
  assert.deepEqual(splitBase(linkedAfter), { own: '', copy: 'Claude local rule.\n' });
  await undoBase(box.context, await box.snapshots(), linkedReplaced.undo!);
  assert.equal(await readFile(claude, 'utf8'), linkedBefore);

  // Excluded plain source file included in `seen`: editing or deleting it right before Save stops applyBase without writing.
  await rm(codex);
  await writeFile(claude, 'Plain Claude source.\n');
  await writeFile(codex, 'Codex only.\n');
  await box.set('Restricted shared.\n', ['codex-cli'], { all: false });
  const snapshots = await box.snapshots();
  const baseBefore = await baseView(box.context);
  const filesNow = await instructionsView(box.context, snapshots);
  const seen = Object.fromEntries(filesNow.filter(f => f.tool === 'codex-cli' || f.tool === 'claude-cli')
    .map(f => [f.tool, { path: f.path, hash: f.hash, ...(f.location ? { location: f.location } : {}) }]));
  await writeFile(claude, 'Plain Claude source.\nEdited outside.\n');
  const stoppedEdit = await applyBase(box.context, snapshots, {
    text: 'Plain Claude source.\n', all: false, tools: ['codex-cli'], expected: baseBefore.hash, revision: baseBefore.revision, seen, adopt: 'claude-cli',
  });
  assert.ok(stoppedEdit.stopped && stoppedEdit.changed, 'excluded source edit stops Save via seen');
  assert.equal((await baseView(box.context)).text, 'Restricted shared.\n');
  await rm(claude);
  const stoppedDelete = await applyBase(box.context, snapshots, {
    text: 'Plain Claude source.\n', all: false, tools: ['codex-cli'], expected: baseBefore.hash, revision: baseBefore.revision, seen, adopt: 'claude-cli',
  });
  assert.ok(stoppedDelete.stopped && stoppedDelete.changed, 'excluded source deletion stops Save via seen');
  // Unchanged excluded plain source allows Save to update only Codex and leaves CLAUDE.md untouched.
  await writeFile(claude, 'Plain Claude source.\n');
  const freshFiles = await instructionsView(box.context, snapshots);
  const freshSeen = Object.fromEntries(freshFiles.filter(f => f.tool === 'codex-cli' || f.tool === 'claude-cli')
    .map(f => [f.tool, { path: f.path, hash: f.hash, ...(f.location ? { location: f.location } : {}) }]));
  const restrictedSaved = await applyBase(box.context, snapshots, {
    text: 'Plain Claude source.\n', all: false, tools: ['codex-cli'], expected: baseBefore.hash, revision: baseBefore.revision, seen: freshSeen, adopt: 'claude-cli',
  });
  assert.equal(restrictedSaved.stopped, undefined);
  assert.deepEqual(restrictedSaved.written.map(w => w.tool), ['codex-cli']);
  assert.equal(await readFile(claude, 'utf8'), 'Plain Claude source.\n', 'excluded plain source file stays untouched');

  // Failed adoption write (read-only .claude folder) followed by writable folder + automatic catch-up must never duplicate instructions.
  await writeFile(claude, 'Adopt me once.\n');
  await writeFile(codex, 'Codex only.\n');
  await box.set('Before failed adopt.\n', ['claude-cli', 'codex-cli']);
  const claudeBeforeFail = await readFile(claude, 'utf8');
  const claudeDir = join(box.home, '.claude');
  await withLock(claudeDir, 'dir-readonly', async () => {
    const failed = await box.set('Adopt me once.\n', ['claude-cli', 'codex-cli'], { adopt: 'claude-cli' });
    assert.deepEqual(failed.left, [{ tool: 'claude-cli', why: 'failed' }]);
    assert.equal(await readFile(claude, 'utf8'), claudeBeforeFail);
  });
  const passAfterRevisit = await instructionPass(box.context, await box.snapshots(), true, () => false);
  assert.equal(passAfterRevisit.status, undefined, 'automatic catch-up does not overwrite or compare a failed adoption source');
  assert.equal(await readFile(claude, 'utf8'), claudeBeforeFail, 'failed revisit adoption never duplicates lines on catch-up');
  // Explicit retry of adopt once writable moves local text cleanly into one shared block.
  const retryRevisit = await box.set('Adopt me once.\n', ['claude-cli', 'codex-cli'], { adopt: 'claude-cli' });
  assert.deepEqual(retryRevisit.left, []);
  assert.deepEqual(splitBase(await readFile(claude, 'utf8')), { own: '', copy: 'Adopt me once.\n' });
  assert.equal(((await readFile(claude, 'utf8')).match(/<!-- Central Knot base instructions: start/g) ?? []).length, 1);

  // Initial adoption failure (no existing base block in CLAUDE.md) also protects CLAUDE.md from catch-up duplication.
  const box2 = await sandbox();
  t.after(box2.cleanup);
  const claude2 = box2.file('.claude/CLAUDE.md'), codex2 = box2.file('.codex/AGENTS.md');
  await writeFile(claude2, 'Initial adopt once.\n');
  await writeFile(codex2, 'Codex2 only.\n');
  await withLock(join(box2.home, '.claude'), 'dir-readonly', async () => {
    const failedInit = await box2.set('Initial adopt once.\n', ['claude-cli', 'codex-cli'], { all: true, adopt: 'claude-cli' });
    assert.deepEqual(failedInit.left, [{ tool: 'claude-cli', why: 'failed' }]);
  });
  const passAfterInit = await instructionPass(box2.context, await box2.snapshots(), true, () => false);
  assert.equal(passAfterInit.status, undefined);
  assert.equal(await readFile(claude2, 'utf8'), 'Initial adopt once.\n', 'failed initial adoption never duplicates lines on catch-up');
  const retryInit = await box2.set('Initial adopt once.\n', ['claude-cli', 'codex-cli'], { all: true, adopt: 'claude-cli' });
  assert.deepEqual(retryInit.left, []);
  assert.deepEqual(splitBase(await readFile(claude2, 'utf8')), { own: '', copy: 'Initial adopt once.\n' });
});

test('adoptSourceProblem excludes missing, empty, base-only, leftPlain, blocked, edited and broken-marker files while allowing clean files with local text', async () => {
  const { adoptSourceProblem } = await import('../src/basetext.ts');
  assert.equal(adoptSourceProblem(undefined), 'missing');
  assert.equal(adoptSourceProblem({ exists: false, text: '', base: undefined }), 'missing');
  assert.equal(adoptSourceProblem({ exists: false, text: '', blocked: 'Unreadable', base: undefined }), 'blocked');
  assert.equal(adoptSourceProblem({ exists: true, text: '   \n', base: undefined }), 'empty');
  assert.equal(adoptSourceProblem({ exists: true, text: 'Local.\n', blocked: 'Unreadable' }), 'blocked');
  assert.equal(adoptSourceProblem({ exists: true, text: withBase('', 'Shared.\n'), base: { chosen: true, state: 'same', own: '', copy: 'Shared.\n' } }), 'empty');
  assert.equal(adoptSourceProblem({ exists: true, text: 'Shared.\n', base: { chosen: false, state: 'missing', own: 'Shared.\n', copy: undefined, leftPlain: true } }), 'empty');
  assert.equal(adoptSourceProblem({ exists: true, text: withBase('Local.\n', 'Edited.\n'), base: { chosen: true, state: 'edited', own: 'Local.\n', copy: 'Edited.\n' } }), 'edited');
  assert.equal(adoptSourceProblem({ exists: true, text: 'Local.\n<!-- Central Knot base instructions: end -->\n', base: undefined }), 'edited');
  assert.equal(adoptSourceProblem({ exists: true, text: 'Local.\n', base: undefined }), undefined);
  assert.equal(adoptSourceProblem({ exists: true, text: withBase('Local.\n', 'Shared.\n'), base: { chosen: true, state: 'same', own: 'Local.\n', copy: 'Shared.\n' } }), undefined);
  assert.equal(adoptSourceProblem({ exists: true, text: withBase('Local.\n', 'Older.\n'), base: { chosen: true, state: 'older', issue: 'restored', own: 'Local.\n', copy: 'Older.\n' } }), undefined);
});

const blockCount = (text: string) => (text.match(/<!-- Central Knot base instructions: start/g) ?? []).length;

test('CLAUDE.md import, post-Undo re-import, before/after replacement, leftPlain re-inclusion and marker refusal preserve local additions without duplicate blocks', async t => {
  const box = await sandbox();
  t.after(box.cleanup);
  await libraryGate(box.context, { start: true });
  const claude = box.file('.claude/CLAUDE.md'), codex = box.file('.codex/AGENTS.md'), copilot = box.file('.copilot/copilot-instructions.md');
  const styleRule = box.file('.claude/rules/style.md');
  await mkdir(box.file('.claude/rules'), { recursive: true });
  await writeFile(styleRule, 'Prefer short functions.\n');
  const claudeInitial = 'Be concise.\n@./rules/style.md\n', codexInitial = 'Codex local line';
  await writeFile(claude, claudeInitial);
  await writeFile(codex, codexInitial);

  // Initial import -> Undo (leaving empty base.md) -> immediate re-import keeps one block per tool and preserves @import resolution.
  const first = await box.set(claudeInitial, tools, { all: true, adopt: 'claude-cli' });
  assert.deepEqual([first.left, blockCount(await readFile(claude, 'utf8')), blockCount(await readFile(codex, 'utf8'))], [[], 1, 1]);
  assert.equal((await instructionsView(box.context, await box.snapshots(), true)).find(f => f.tool === 'claude-cli')?.parts?.some(p => p.path === styleRule), true);
  assert.deepEqual((await undoBase(box.context, await box.snapshots(), first.undo!)).left, []);
  assert.deepEqual([await readFile(claude, 'utf8'), await readFile(codex, 'utf8')], [claudeInitial, codexInitial]);
  await assert.rejects(stat(copilot));
  const reimported = await box.set(claudeInitial, tools, { all: true, adopt: 'claude-cli' });
  assert.deepEqual([reimported.left, blockCount(await readFile(claude, 'utf8')), splitBase(await readFile(claude, 'utf8')).own], [[], 1, '']);

  // Untick Copilot (leaving leftPlain text), add before+after local spans (CRLF in Codex), then replace from CLAUDE.md while re-including Copilot.
  await box.set(claudeInitial, ['claude-cli', 'codex-cli'], { all: false });
  assert.equal((await instructionsView(box.context, await box.snapshots())).find(f => f.tool === 'copilot-cli')!.base?.leftPlain, true);
  const claudeBefore = `Claude head.\n\n${await readFile(claude, 'utf8')}Claude tail.\n`;
  const codexBefore = `Codex head.\r\n\r\n${(await readFile(codex, 'utf8')).replaceAll('\n', '\r\n')}Codex tail.\r\n`;
  await writeFile(claude, claudeBefore);
  await writeFile(codex, codexBefore);

  const nextShared = `${splitBase(claudeBefore).own}Added in review.\n`;
  const replaced = await box.set(nextShared, tools, { all: true, adopt: 'claude-cli' });
  const [cText, xText, pText] = await Promise.all([readFile(claude, 'utf8'), readFile(codex, 'utf8'), readFile(copilot, 'utf8')]);
  assert.deepEqual([replaced.left, blockCount(cText), blockCount(xText), blockCount(pText)], [[], 1, 1, 1]);
  assert.deepEqual([splitBase(cText), splitBase(pText)], [{ own: '', copy: nextShared }, { own: '', copy: nextShared }]);
  assert.ok(xText.startsWith('Codex head.\r\n\r\nCodex local line\r\n\r\n<!-- ') && xText.endsWith('Codex tail.\r\n') && splitBase(xText).copy === nextShared);
  assert.equal((await pass(box)).outcome, undefined);

  // Undo restores exact bytes (including Copilot leftPlain), and marker injection in shared text is refused.
  assert.deepEqual((await undoBase(box.context, await box.snapshots(), replaced.undo!)).left, []);
  assert.deepEqual([await readFile(claude, 'utf8'), await readFile(codex, 'utf8'), await readFile(copilot, 'utf8')], [claudeBefore, codexBefore, claudeInitial]);
  assert.equal((await instructionsView(box.context, await box.snapshots())).find(f => f.tool === 'copilot-cli')!.base?.leftPlain, true);
  const injected = await box.set(withBase('', 'Nested.\n'), ['claude-cli', 'codex-cli'], { all: false, adopt: 'claude-cli' });
  assert.match(injected.stopped ?? '', /without Central Knot section markers/);
  assert.equal(injected.written.length, 0);
});
