// A click's Undo leaves every tool's folder as it was before the click, for both library kinds: the copies the click wrote
// are taken out again, and a copy it took over from a tool (wrote over, or adopted because it was already the same) is that
// tool's own again. Each test clicks as the page does (tests/skillclicks.ts, tests/agentclicks.ts) and undoes the click as
// the strip's Undo does (the History action of each entry the click made).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { restoreAgent } from '../src/agents.ts';
import { setSyncEverything } from '../src/everything.ts';
import { readHistory } from '../src/history.ts';
import { libraryEntry, librarySentence } from '../src/historyactions.ts';
import { asksWhichCopy, libraryWords, rowClicks, sentences } from '../src/libraryrow.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import type { ShareContext } from '../src/share.ts';
import { restoreSkill } from '../src/skills.ts';
import type { HarnessId } from '../src/types.ts';
import * as agent from './agentclicks.ts';
import { lockSkip, withLock } from './fslock.ts';
import { bytes, choose, everywhere, folderOf, historyActions, historyOf, inTool, pass, put, roots, sandbox, seen, send, skillText, turnOff, turnOn, undo } from './skillclicks.ts';
import { colonNameSkip } from './wincompat.ts';

test('Undo right after taking in a found skill: the copies it made go, the tool it was found in keeps its folder, and the skill is found again', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    const before = await everywhere(box);
    const click = await turnOn(box);
    assert.notEqual(click, 'choose');
    assert.ok((click as Awaited<ReturnType<typeof send>>).made?.length, 'the take-in offers an Undo');
    await undo(box, click as Awaited<ReturnType<typeof send>>);
    assert.deepEqual(await everywhere(box), before);
    const { item } = await seen(box);
    assert.ok(!item || item.deleted, 'found again');
    const said = librarySentence((await historyOf(box)).at(-1)!, libraryWords.skills, box.tools);
    assert.equal(said?.text, 'Undone: taken out of Central Knot again and removed from Copilot CLI and Codex; Claude Code keeps its own copy, as before. History keeps it.');
    await pass(box);
    assert.deepEqual(await everywhere(box), before, 'and a later pass leaves it so');
  } finally { await box.cleanup(); }
});

test('Undo of taking in a found skill whose copies differed: each tool has its own copy back, the chosen one and the other', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex’s own.') });
    const before = await everywhere(box);
    assert.equal(await turnOn(box), 'choose');
    const click = await choose(box, 'claude-cli');
    await undo(box, click);
    await pass(box);
    assert.deepEqual(await everywhere(box), before);
  } finally { await box.cleanup(); }
});

test('Undo of a skill’s Off (Turn these off’s, row by row) where it was kept out of Codex: it is back in the tools it had, and still not in Codex', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await inTool(box, 'codex-cli', true);
    const before = await everywhere(box);
    const click = await turnOff(box);
    assert.ok(Object.values(await everywhere(box)).every(copy => copy === undefined), 'off in every tool');
    await undo(box, click);
    assert.deepEqual([await everywhere(box), (await seen(box)).item!.except], [before, ['codex-cli']]);
  } finally { await box.cleanup(); }
});

test('A skill whose folder is named agent:review: the History entry its Off makes says it is a skill’s', { skip: colonNameSkip }, async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Review it.', 'agent:review') }, [], 'agent:review');
    await turnOn(box, box.context, 'agent:review');
    await turnOff(box, box.context, 'agent:review');
    const made = (await historyOf(box, box.context, 'agent:review')).filter(event => event.kind === 'off');
    assert.deepEqual(made.map(event => [event.of, libraryEntry(event)]), [['skill', { kind: 'skills', key: 'agent:review' }]]);
  } finally { await box.cleanup(); }
});

test('Undo of letting a skill into a tool that held its own copy: that copy is back as it was, and the tool is kept out again', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await inTool(box, 'codex-cli', true);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex’s own.') });
    await pass(box);
    const before = await bytes(folderOf(box, 'codex-cli'));
    const click = await inTool(box, 'codex-cli', false);
    assert.notDeepEqual(await bytes(folderOf(box, 'codex-cli')), before, 'let in, Codex has the current version');
    await undo(box, click);
    await pass(box);
    assert.deepEqual(await bytes(folderOf(box, 'codex-cli')), before);
    assert.deepEqual((await seen(box)).item!.except, ['codex-cli']);
  } finally { await box.cleanup(); }
});

test('Undo of keeping a skill out of Claude Code, where OpenCode has it both ways: OpenCode’s own folder stays', async () => {
  const box = await sandbox(['claude-cli', 'opencode-cli']);
  try {
    await put(box, 'claude-cli');
    await put(box, 'opencode-cli');
    await turnOn(box);
    const before = await everywhere(box);
    const { row, item } = await seen(box);
    const click = await send(box, rowClicks.inHarness(row, item, 'claude-cli', true));
    await undo(box, click);
    await pass(box);
    assert.deepEqual(await everywhere(box), before);
  } finally { await box.cleanup(); }
});

test('Undo of turning an agent on over a different copy made by hand in one tool: that file is back as it was', async () => {
  const box = await agent.sandbox();
  try {
    await agent.write(box, 'claude-cli', agent.claudeAgent());
    await agent.turnOn(box);
    await agent.turnOff(box);
    await agent.write(box, 'codex-cli', agent.codexAgent('Mine, by hand.\n'));
    await agent.pass(box);
    const before = await agent.filesOf(box);
    const { row, item } = await agent.seen(box);
    const click = await agent.applyClick(box, rowClicks.on(row, item));
    await agent.undo(box, click);
    await agent.pass(box);
    assert.deepEqual(await agent.filesOf(box), before);
  } finally { await box.cleanup(); }
});

// Only an Undo gives copies back, and only while the item is as its click left it; any other action leaves every copy Central Knot's.
test('History’s Turn it off on a take-in edited since takes it out of every tool: no copy is given back', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await writeFile(join(folderOf(box, 'copilot-cli'), 'SKILL.md'), skillText('Edited later.'));
    await pass(box);
    const found = (await historyActions(box)).find(action => action.event.cause === 'found')!;
    assert.equal(found.label, 'Turn it off');
    await found.run();
    await pass(box);
    assert.deepEqual(Object.values(await everywhere(box)).filter(Boolean), [], 'no tool has it');
    assert.equal((await seen(box)).item!.on, false);
  } finally { await box.cleanup(); }
});

test('A take-in’s Undo is not offered once a tool it was found in is kept out: Undo would leave that tool without its copy', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await inTool(box, 'claude-cli', true);
    const found = (await historyActions(box)).find(action => action.event.cause === 'found');
    assert.equal(found?.label, 'Turn it off');
  } finally { await box.cleanup(); }
});

test('Undo of letting a skill into Codex, whose own copy Codex itself won’t load: that copy is back as it was', async () => {
  const box = await sandbox();
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await inTool(box, 'codex-cli', true);
    await put(box, 'codex-cli', { 'SKILL.md': '---\nname: notes\n---\n\nCodex’s own draft.\n' });
    await pass(box);
    const before = await bytes(folderOf(box, 'codex-cli'));
    const click = await inTool(box, 'codex-cli', false);
    await undo(box, click);
    await pass(box);
    assert.deepEqual(await bytes(folderOf(box, 'codex-cli')), before);
  } finally { await box.cleanup(); }
});

test('Undo of a chosen agent with Claude Code’s folder locked: Claude Code keeps the copy it has through later syncs, with no removal logged', { skip: lockSkip }, async () => {
  const box = await agent.sandbox();
  try {
    await agent.write(box, 'claude-cli', agent.claudeAgent('Claude’s own.\n'));
    await agent.write(box, 'codex-cli', agent.codexAgent('Codex’s own.\n'));
    const chosen = await agent.choose(box, 'codex-cli');
    const chosenClaude = await agent.readOf(box, 'claude-cli');
    const chosenCodex = await agent.readOf(box, 'codex-cli');
    assert.match(chosenClaude!, /Codex’s own\./);
    let undone!: Awaited<ReturnType<typeof restoreAgent>>;
    let unseenWhileLocked: string | undefined;
    await withLock(dirname(agent.fileOf(box, 'claude-cli')), 'dir-readonly', async () => {
      undone = await restoreAgent(box.context, box.tools, chosen.made![0]!);
      unseenWhileLocked = (await agent.seen(box)).row.unseen?.['claude-cli'];
    });
    assert.deepEqual(undone.results.filter(entry => entry.harness === 'claude-cli'), [
      { item: 'reviewer', harness: 'claude-cli', outcome: 'held', message: 'Couldn’t put Claude Code’s own copy back: it keeps the copy it has.' },
    ]);
    await setSyncEverything(box.context, true);
    await agent.pass(box);
    await agent.pass(box);
    assert.equal(await agent.readOf(box, 'claude-cli'), chosenClaude, 'Claude Code’s file survives byte for byte');
    assert.equal(await agent.readOf(box, 'codex-cli'), chosenCodex, 'Codex holds its own copy');
    assert.equal((await agent.historyOf(box)).some(event => event.cause === 'in-line' && event.kind === 'deleted'), false, 'no removal entry logged');
    assert.equal(unseenWhileLocked, undefined, 'removed item no longer promises to remove Claude Code’s copy');
    const undoEntry = (await agent.historyOf(box)).at(-1)!;
    assert.deepEqual(undoEntry.gaveBack, ['codex-cli']);
    assert.equal(
      librarySentence(undoEntry, libraryWords.agents, box.tools)?.text,
      'Undone: taken out of Central Knot again and removed from Copilot CLI; Codex keeps its own copy, as before. History keeps it.',
    );
    const { row, item } = await agent.seen(box);
    assert.ok(item?.deleted, 'item stays out of Central Knot');
    assert.equal(item.versions.length, 2, 'both versions kept');
    assert.ok(row.takeInAnswers && 'take' in row.takeInAnswers.click, 'listed as found with Add');
    assert.deepEqual(row.takeInAnswers.rule, { leave: 'deleted' }, 'Synchronize everything does not take it back in');
    await agent.write(box, 'claude-cli', agent.claudeAgent('Edited after Undo.\n'));
    assert.equal(asksWhichCopy((await agent.seen(box)).row), true, 'differing copies offer Choose copy');
  } finally { await box.cleanup(); }
});

test('Undo of a chosen skill or MCP server with one tool locked leaves that tool the copy it has through later syncs', { skip: lockSkip }, async t => {
  await t.test('skill with Claude Code’s skills folder read-only', async () => {
    const box = await sandbox();
    try {
      await put(box, 'claude-cli', { 'SKILL.md': skillText('Claude’s own.') });
      await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex’s own.') });
      const chosen = await choose(box, 'codex-cli');
      const chosenClaude = await bytes(folderOf(box, 'claude-cli'));
      const chosenCodex = await bytes(folderOf(box, 'codex-cli'));
      const undone = await withLock(join(box.home, roots['claude-cli']), 'dir-readonly', () => restoreSkill(box.context, box.tools, chosen.made![0]!));
      assert.deepEqual(undone.results.filter(entry => entry.harness === 'claude-cli'), [
        { item: 'notes', harness: 'claude-cli', outcome: 'held', message: 'Couldn’t put Claude Code’s own copy back: it keeps the copy it has.' },
      ]);
      await pass(box);
      await pass(box);
      assert.deepEqual(await bytes(folderOf(box, 'claude-cli')), chosenClaude);
      assert.deepEqual(await bytes(folderOf(box, 'codex-cli')), chosenCodex);
      assert.equal((await historyOf(box)).some(event => event.cause === 'in-line' && event.kind === 'deleted'), false);
      const { row, item } = await seen(box);
      assert.ok(item?.deleted && item.versions.length === 2);
      assert.ok(row.takeInAnswers && 'take' in row.takeInAnswers.click);
    } finally { await box.cleanup(); }
  });
  await t.test('MCP server with Copilot CLI’s settings folder read-only', async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-undo-mcp-')));
    try {
      const home = join(base, 'home');
      const tools: HarnessId[] = ['copilot-cli', 'codex-cli'];
      const copilotFile = join(home, '.copilot/mcp-config.json');
      const codexFile = join(home, '.codex/config.toml');
      await mkdir(dirname(copilotFile), { recursive: true });
      await mkdir(dirname(codexFile), { recursive: true });
      await writeFile(copilotFile, `${JSON.stringify({ mcpServers: { docs: { type: 'local', command: 'copilot-docs', args: [] } } }, null, 2)}\n`);
      await writeFile(codexFile, '[mcp_servers.docs]\ncommand = "codex-docs"\nargs = []\n');
      const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
      const chosen = await applyServers(context, tools, [{ key: 'docs', on: true, except: [], use: 'codex-cli' }]);
      const chosenCopilot = await readFile(copilotFile, 'utf8');
      const chosenCodex = await readFile(codexFile, 'utf8');
      assert.match(chosenCopilot, /codex-docs/);
      const undone = await withLock(dirname(copilotFile), 'dir-readonly', () => restoreServer(context, tools, chosen.made![0]!));
      assert.deepEqual(undone.results.filter(entry => entry.harness === 'copilot-cli'), [
        { item: 'docs', harness: 'copilot-cli', outcome: 'held', message: 'Couldn’t put Copilot CLI’s own copy back: it keeps the copy it has.' },
      ]);
      await applyServers(context, tools, [], { background: true });
      await applyServers(context, tools, [], { background: true });
      assert.equal(await readFile(copilotFile, 'utf8'), chosenCopilot);
      assert.equal(await readFile(codexFile, 'utf8'), chosenCodex);
      assert.equal((await readHistory(context)).some(event => event.key === 'mcp:docs' && event.cause === 'in-line' && event.kind === 'deleted'), false);
      const view = await serversView(context, tools);
      const item = view.library.docs;
      const fact = view.items.find(entry => entry.key === 'docs');
      assert.ok(item?.deleted && item.versions.length === 2);
      assert.ok(fact?.takeInAnswers && 'take' in fact.takeInAnswers.click);
    } finally { await rm(base, { recursive: true, force: true }); }
  });
});

test('Switch’s exact Undo with Codex’s folder locked leaves Codex’s copy unchanged through later syncs and never claims Central Knot didn’t put it there', { skip: lockSkip }, async () => {
  const box = await agent.sandbox();
  try {
    await agent.write(box, 'claude-cli', agent.claudeAgent());
    await agent.turnOn(box);
    await agent.turnOff(box);
    await agent.write(box, 'codex-cli', agent.codexAgent('Mine, by hand.\n'));
    await agent.pass(box);
    const { row: beforeRow, item: beforeItem } = await agent.seen(box);
    const turnedOn = await agent.applyClick(box, rowClicks.on(beforeRow, beforeItem));
    const overwrittenCodex = await agent.readOf(box, 'codex-cli');
    assert.match(overwrittenCodex!, /Be brief\./);
    const undone = await withLock(dirname(agent.fileOf(box, 'codex-cli')), 'dir-readonly', () => restoreAgent(box.context, box.tools, turnedOn.made![0]!));
    assert.deepEqual(undone.results.filter(entry => entry.harness === 'codex-cli'), [
      { item: 'reviewer', harness: 'codex-cli', outcome: 'held', message: 'Couldn’t put Codex’s own copy back: it keeps the copy it has.' },
    ]);
    await agent.pass(box);
    await agent.pass(box);
    assert.equal(await agent.readOf(box, 'codex-cli'), overwrittenCodex, 'Codex’s file stays unchanged');
    assert.equal((await agent.historyOf(box)).some(event => event.cause === 'in-line'), false, 'no in-line removal logged');
    const { row, item } = await agent.seen(box);
    assert.equal(item?.on, false);
    assert.equal(
      sentences(libraryWords.agents).harnessLine(row, item, 'codex-cli', 'Codex'),
      'Has a copy of its own. It is left alone while the agent is off; before it is written over, a copy Central Knot doesn’t have yet is kept as a version.',
    );
  } finally { await box.cleanup(); }
});
