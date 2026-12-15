// A library item's row as worked examples on plain values (src/libraryrow.ts), an agent's on the Library: where it
// stands, what each harness's mark says, when its switch asks which copy, and the click each control sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLDED_VERSIONS, PLUGIN_FOLLOWS, TOOL_STATE_WORDS, addLabel, asksWhichCopy, copiesDiffer, drawsLibrarySwitch, waitsForSync, canAdd, fromSourceWords, inHarnessDoes, isObservedOpenCodeReader, pluginToolsCard, rowClicks, foldVersions, harnessIs, loadsFrom, madeFrom, placeOf, libraryWords, ruleSays, sentences, showsPlaceTag, statusLine, stillIn, stillReadWords, switchLabel, switchedOffWords, tabToolSwitch, toolSwitch, versionChange, versionOrigin, type LibraryRow } from '../src/libraryrow.ts';
import { readAgainst, wordDiff } from '../src/diff.ts';
import { newItem, plan, takeInAnswer, type Copies, type FoundKey, type LibraryItem } from '../src/library.ts';
import { anyOn, kindSource } from '../src/itemrow.ts';
import { withPluginOnly } from '../src/pluginrows.ts';
import type { HarnessId, HomeView, LibraryFacts } from '../src/types.ts';

const { harnessLine, noticeWords, placeTag, said } = sentences(libraryWords.agents);

const tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
/** "reviewer" On at version 'b', applied to all three harnesses. */
const item = (changes: Partial<LibraryItem> = {}): LibraryItem => ({ ...newItem('reviewer', 'reviewer'), on: true, hash: 'b',
  versions: [{ hash: 'b', at: '2026-11-08T09:20:00.000Z', from: { how: 'found', harness: 'claude-cli' } }], applied: { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, ...changes });
/**
 * The row agents.ts gives the page for `agent` when the harnesses hold `hashes`: for an agent in the library, its plan from
 * those copies (a harness in `cannot` is held, one in `unseen` unknown, as librarypass.ts copiesOf reads them); for a found
 * one, the take-in table's answers from the copies that can be read (librarypass.ts foundKey).
 */
function row(hashes: LibraryRow['hashes'], more: Partial<LibraryRow> = {}, agent?: LibraryItem): LibraryRow {
  const copyOf = (tool: string): Copies[keyof Copies] => (more.unseen?.[tool] ? { is: 'unseen', why: more.unseen[tool]! } : more.cannot?.[tool] ? { is: 'held', why: more.cannot[tool]! }
    : hashes?.[tool] !== undefined ? { is: 'present', hash: hashes[tool]!, at: 0 } : { is: 'absent' });
  const copies: Copies = Object.fromEntries(tools.map(tool => [tool, copyOf(tool)]));
  const found: FoundKey = { copies: tools.flatMap(tool => (hashes?.[tool] !== undefined && !more.unseen?.[tool] ? [{ harness: tool as HarnessId, hash: hashes[tool]! }] : [])), deleted: !!agent?.deleted };
  const takeInAnswers = { click: takeInAnswer('click', found), rule: takeInAnswer('rule', found) };
  return { key: 'reviewer', name: 'reviewer', hashes, ...(agent && !agent.deleted ? { plan: plan(agent, copies) } : { takeInAnswers }), ...more };
}
const marks = (hashes: LibraryRow['hashes'], agent: LibraryItem | undefined, more: Partial<LibraryRow> = {}) => tools.map(tool => harnessIs(row(hashes, more, agent), agent, tool));
/** A row and its item, for the functions that take both. */
const withItem = (hashes: LibraryRow['hashes'], agent: LibraryItem) => [row(hashes, {}, agent), agent] as const;
const markIn = (hashes: LibraryRow['hashes'], agent: LibraryItem, tool: string) => harnessIs(row(hashes, {}, agent), agent, tool);
const lineIn = (hashes: LibraryRow['hashes'], agent: LibraryItem | undefined, tool: string, where: string, more: Partial<LibraryRow> = {}) => harnessLine(row(hashes, more, agent), agent, tool, where);

test('A skill whose copy in Claude Code sits beside a folder named like it but for case (a case-sensitive disk) can’t be removed there: Off and Delete say it is still in Claude Code, and so does its row', () => {
  // deploy is On in all three tools; then the person makes ~/.claude/skills/Deploy, another skill. Claude Code's copy of
  // deploy is unseen (skillfiles.ts readSkillsFolder), so no pass removes it, and no click's result names that tool.
  const skills = sentences(libraryWords.skills), all = { 'claude-cli': 'a', 'copilot-cli': 'a', 'codex-cli': 'a' };
  const twins = { 'claude-cli': 'Two folders whose names differ only by case are in Claude Code’s skills folder. Rename one so Central Knot can tell them apart.' };
  const deploy: LibraryRow = { key: 'deploy', name: 'deploy', hashes: all, unseen: twins }, on = { ...newItem('deploy', 'deploy'), on: true, applied: all };
  const noneFailed: string[] = [];
  assert.equal(skills.said.off('deploy', stillIn(deploy, on, noneFailed, tools), tools),
    'deploy is off, but still in Claude Code.');
  assert.equal(skills.said.deleted('deploy', true, stillIn(deploy, on, noneFailed, tools), tools), 'deploy is deleted from Central Knot, but still in Claude Code. History can restore it.');
  // Off, its copy in Claude Code is still the one Central Knot wrote there: nothing was removed.
  const off = { ...newItem('deploy', 'deploy'), on: false, applied: { 'claude-cli': 'a' } };
  assert.deepEqual(skills.placeTag({ ...deploy, hashes: { 'claude-cli': 'a' } }, off, tools), { text: 'still in Claude Code', title: twins['claude-cli'] });
  // With nothing unseen, each says what it always said.
  const seen: LibraryRow = { key: 'deploy', name: 'deploy', hashes: all };
  assert.deepEqual([skills.said.off('deploy', stillIn(seen, on, noneFailed, tools), tools), skills.said.deleted('deploy', true, stillIn(seen, on, noneFailed, tools), tools), skills.placeTag({ key: 'deploy' }, { ...off, applied: {} }, tools)?.text],
    ['deploy is off: no tool has it.', 'deploy is deleted from Central Knot, and out of every tool. History can restore it.', 'in Central Knot only']);
});

test('A tool whose whole settings file can’t be read has every MCP server unseen: Off, Delete and the row say “still in” it only of a server Central Knot wrote there', () => {
  // Codex's config.toml has a typo, so every server is unseen in Codex (librarypass.ts copyIn), written there or not. docs is
  // kept out of Codex and was never written there; relay was written there before the typo.
  const servers = sentences(libraryWords.mcp), noneFailed: string[] = [], both = { 'claude-cli': 'a', 'copilot-cli': 'a' };
  const typo = { 'codex-cli': '/home/me/.codex/config.toml could not be read as TOML, so its servers are not offered and it is never written.' };
  const rowOf = (key: string): LibraryRow => ({ key, name: key, hashes: both, unseen: typo });
  const docs = { ...newItem('docs', 'docs'), on: true, except: ['codex-cli'] as HarnessId[], applied: both };
  const relay = { ...newItem('relay', 'relay'), on: true, applied: { ...both, 'codex-cli': 'a' } };
  // After Off, Claude Code's and Copilot CLI's entries are gone; Codex's can't be read.
  const says = (key: string, on: LibraryItem, afterOff: LibraryItem) => [servers.said.off(key, stillIn(rowOf(key), on, noneFailed, tools), tools),
    servers.said.deleted(key, true, stillIn(rowOf(key), on, noneFailed, tools), tools), servers.placeTag({ ...rowOf(key), hashes: {} }, afterOff, tools)?.text];
  assert.deepEqual(says('docs', docs, { ...docs, on: false, applied: {} }), [
    'docs is off: no tool has it.',
    'docs is deleted from Central Knot, and out of every tool. History can restore it.', 'in Central Knot only']);
  assert.deepEqual(says('relay', relay, { ...relay, on: false, applied: { 'codex-cli': 'a' } }), [
    'relay is off, but still in Codex.',
    'relay is deleted from Central Knot, but still in Codex. History can restore it.', 'still in Codex']);
});

test('An agent stands in one of three places: on, off (in Central Knot only), or found; a deleted one is found again', () => {
  assert.deepEqual([placeOf(item()), placeOf(item({ on: false })), placeOf(undefined), placeOf(item({ deleted: { at: 'then' } }))], ['on', 'off', 'found', 'found']);
});

test('An On agent’s marks say what the next pass does in each harness', () => {
  assert.deepEqual(marks({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, item()), ['current', 'current', 'current']);
  // Edited in Copilot CLI; Codex's copy was deleted by hand: the edit becomes the current version, and the agent turns Off.
  assert.deepEqual(marks({ 'claude-cli': 'b', 'copilot-cli': 'c' }, item()), ['leaving', 'edited', 'deleted-by-hand']);
  // The current version moved on to 'c' and reached only Claude Code yet; nothing was ever applied to Codex.
  const moved = item({ hash: 'c', applied: { 'claude-cli': 'c', 'copilot-cli': 'b' } });
  assert.deepEqual(marks({ 'claude-cli': 'c', 'copilot-cli': 'b' }, moved), ['current', 'gets-it', 'gets-it']);
  assert.match(lineIn({ 'claude-cli': 'b', 'copilot-cli': 'c', 'codex-cli': 'b' }, item(), 'copilot-cli', 'Copilot CLI'), /^Edited in Copilot CLI\. It becomes the current version when sync runs/);
  // Off, or kept out: the edit still becomes the current version, and then the copy goes.
  assert.match(lineIn({ 'copilot-cli': 'c' }, item({ on: false }), 'copilot-cli', 'Copilot CLI'), /becomes the current version, then its copy here is removed: the agent is off\.$/);
  assert.match(lineIn({ 'claude-cli': 'b', 'copilot-cli': 'c', 'codex-cli': 'b' }, item({ except: ['copilot-cli'] }), 'copilot-cli', 'Copilot CLI'), /reaches the other tools, then its copy here is removed: the agent is kept out of this tool\.$/);
});

test('Two edits no pass has taken in yet: only the latest is marked as the one that becomes current; the other is written over', () => {
  const both = { 'claude-cli': 'c', 'copilot-cli': 'b', 'codex-cli': 'd' };
  const copies: Copies = { 'claude-cli': { is: 'present', hash: 'c', at: 1 }, 'copilot-cli': { is: 'present', hash: 'b', at: 0 }, 'codex-cli': { is: 'present', hash: 'd', at: 2 } };
  const agentRow = { ...row(both), plan: plan(item(), copies) };
  assert.deepEqual(tools.map(tool => harnessIs(agentRow, item(), tool)), ['gets-it', 'gets-it', 'edited']);
});

test('A harness the agent is kept out of: no copy, a copy still to go, or a copy of its own that is left alone', () => {
  const out = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  assert.equal(markIn({ 'claude-cli': 'b', 'copilot-cli': 'b' }, out, 'codex-cli'), 'kept-out');
  assert.equal(markIn({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'x' }, out, 'codex-cli'), 'own-copy');
  assert.equal(markIn({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, item({ except: ['codex-cli'] }), 'codex-cli'), 'leaving');
});

test('What stands in a tool’s place for an item’s own switch, one rule for the Library row and a plugin’s page: its switch; none where it can’t go; the tool’s own state where it isn’t kept out; his own copy where it is; a plugin’s Off item’s switch where it is placed alone', () => {
  const on = item(), all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, out = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  const at = (hashes: LibraryRow['hashes'], agent: LibraryItem | undefined, more: Partial<LibraryRow> = {}) => tools.map(tool => toolSwitch(row(hashes, more, agent), agent, tool));
  assert.deepEqual(at(all, on), ['switch', 'switch', 'switch']);
  // Kept out of Codex: its switch puts it back; with a copy of his there, Codex has its own copy.
  assert.deepEqual([at({ 'claude-cli': 'b', 'copilot-cli': 'b' }, out)[2], at({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'x' }, out)[2]], ['switch', 'own-copy']);
  // Codex's own settings keep it off; Codex has it another way; Codex can't take it; Codex's copy can't be read (unseen).
  assert.deepEqual([at(all, on, { switchedOff: ['codex-cli'] })[2], at({ 'claude-cli': 'b', 'copilot-cli': 'b' }, on, { anotherWay: { 'codex-cli': 'claude-cli' } })[2],
    at(all, on, { cannot: { 'codex-cli': 'Codex can’t hold it.' } })[2],
    at(all, on, { unseen: { 'codex-cli': 'Codex folder couldn’t be read.' } })[2],
    at({}, item({ on: false, applied: {} }), { unseen: { 'codex-cli': 'Codex folder couldn’t be read.' } })[2]],
  ['switched-off', 'another-way', 'cannot', 'unseen', 'unseen']);
  assert.equal(TOOL_STATE_WORDS.unseen, 'Can’t read');
  // Not in Central Knot; Off and from a plugin; but where it is placed alone in Codex (library.ts A PLUGIN, PLACED ALONE), its switch there.
  const plugin = { fromSource: { link: 'plugin:kit@team' } as LibraryRow['fromSource'] };
  assert.deepEqual([at({ 'claude-cli': 'a' }, undefined), at({}, item({ on: false, applied: {} }), plugin), at({}, item({ on: false, applied: {} }), { ...plugin, aloneIn: ['codex-cli'] })],
    [['none', 'none', 'none'], ['none', 'none', 'none'], ['none', 'none', 'switch']]);
});

test('On a tool’s own tab and opened rows, tabToolSwitch and toolSwitch answer unseen (Can’t read) for any library item whose copy can’t be read while keeping found rows unchanged', () => {
  const unseen = { unseen: { 'copilot-cli': '/tmp/home/.copilot/mcp-config.json could not be read as JSON.' } };
  const onAll = item(), onOut = item({ except: ['copilot-cli'], applied: { 'claude-cli': 'b', 'codex-cli': 'b' } }), off = item({ on: false, applied: {} });
  const hashes = { 'claude-cli': 'b', 'codex-cli': 'b' };
  const plugin = { ...unseen, fromSource: { link: 'plugin:kit@team' } as LibraryRow['fromSource'] };
  assert.equal(TOOL_STATE_WORDS.unseen, 'Can’t read');
  assert.deepEqual([
    tabToolSwitch(row(hashes, unseen, onAll), onAll, 'copilot-cli'),
    tabToolSwitch(row(hashes, unseen, onOut), onOut, 'copilot-cli'),
    tabToolSwitch(row({}, unseen, off), off, 'copilot-cli'),
    tabToolSwitch(row(hashes, { ...unseen, switchedOff: ['copilot-cli'] }, onAll), onAll, 'copilot-cli'),
  ], ['unseen', 'unseen', 'unseen', 'unseen']);
  assert.deepEqual([
    toolSwitch(row(hashes, unseen, onAll), onAll, 'copilot-cli'),
    toolSwitch(row(hashes, unseen, onOut), onOut, 'copilot-cli'),
    toolSwitch(row({}, unseen, off), off, 'copilot-cli'),
  ], ['unseen', 'unseen', 'unseen']);
  assert.deepEqual([
    tabToolSwitch(row({ 'claude-cli': 'a' }, unseen), undefined, 'copilot-cli'),
    tabToolSwitch(row({}, plugin, off), off, 'copilot-cli'),
    tabToolSwitch(row({}, { ...plugin, aloneIn: ['copilot-cli'] }, off), off, 'copilot-cli'),
  ], ['none', 'none', 'unseen']);
});

test('An Off agent has no copy anywhere; one that turns up is its harness’s own; a found agent’s copies are just there', () => {
  const off = item({ on: false, applied: {} });
  assert.deepEqual(marks({ 'codex-cli': 'x' }, off), ['none', 'none', 'own-copy']);
  assert.match(lineIn({ 'codex-cli': 'x' }, off, 'codex-cli', 'Codex'), /left alone while the agent is off/);
  assert.deepEqual(marks({ 'claude-cli': 'a' }, undefined), ['own-copy', 'none', 'none']);
  assert.equal(lineIn({ 'claude-cli': 'a' }, undefined, 'claude-cli', 'Claude Code'), 'Has it.');
});

test('A harness that can’t be given a copy, or whose copy can’t be read, says why in its own words', () => {
  const why = { cannot: { 'codex-cli': 'Codex can’t store this name (é). Rename it in Claude Code to use it there.' }, unseen: { 'copilot-cli': 'Copilot CLI’s file for this agent is there but could not be read.' } };
  const agent = item({ applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  assert.deepEqual(marks({ 'claude-cli': 'b' }, agent, why), ['current', 'unseen', 'cannot']);
  assert.equal(lineIn({ 'claude-cli': 'b' }, agent, 'codex-cli', 'Codex', why), 'Codex can’t store this name (é). Rename it in Claude Code to use it there.');
});

test('A found row’s Add says the take-in table’s answer for a click: it asks which copy only where the copies differ, and an item in the library has none', () => {
  // The answers are library.ts takeInAnswer's, which each kind's view gives its found rows (tests/agents.test.ts has them on real files).
  const differing = row({ 'claude-cli': 'a', 'codex-cli': 'x' }, { takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } } });
  const same = row({ 'claude-cli': 'a', 'codex-cli': 'a' }, { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'a' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'a' }, chosen: false } } });
  const none = row({}, { takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } } });
  const inLibrary = row({ 'claude-cli': 'b' }, {}, item());
  assert.deepEqual([asksWhichCopy(differing), asksWhichCopy(same), asksWhichCopy(none), asksWhichCopy(inLibrary)], [true, false, false, false]);
  assert.deepEqual([canAdd(differing), canAdd(same), canAdd(none), canAdd(inLibrary)], [true, true, false, false]);
});

test('Each control sends the agent as it is with one thing changed', () => {
  const here = row({ 'claude-cli': 'b' }), agent = item({ except: ['copilot-cli'] });
  const asIs = { key: 'reviewer', on: true, except: ['copilot-cli'], seenOn: true };
  assert.deepEqual(rowClicks.off(here, agent), { ...asIs, on: false, scopeFrom: asIs.except });
  assert.deepEqual(rowClicks.on(here, item({ on: false, except: ['copilot-cli'] })), { ...asIs, seenOn: false, scopeFrom: asIs.except });
  assert.deepEqual(rowClicks.inHarness(here, agent, 'codex-cli', true), { ...asIs, except: ['copilot-cli', 'codex-cli'] });
  assert.deepEqual(rowClicks.inHarness(here, agent, 'copilot-cli', false), { ...asIs, except: [] });
  assert.deepEqual(rowClicks.makeCurrent(here, agent, 'a'), { ...asIs, version: 'a' });
  assert.deepEqual(rowClicks.remove(here, agent), { ...asIs, deleted: true });
  // A found agent: taken in, with the copy chosen where they differ, as it was seen.
  assert.deepEqual(rowClicks.on(row({ 'claude-cli': 'a', 'codex-cli': 'x' }), undefined, 'codex-cli'), { key: 'reviewer', on: true, except: [], seenOn: false, use: 'codex-cli', useHash: 'x' });
});

test('While an edit waits in one tool, the others have the current version and get that edit; an On row drops the bold summary line', () => {
  const waiting = { 'claude-cli': 'b', 'copilot-cli': 'c', 'codex-cli': 'b' };
  assert.equal(statusLine(...withItem(waiting, item()), tools), '');
  assert.equal(lineIn(waiting, item(), 'claude-cli', 'Claude Code'), 'Has the current version. It gets Copilot CLI’s edit when sync runs.');
  // A copy the library doesn't have yet is kept as a version before it is written over.
  assert.match(lineIn({ 'claude-cli': 'b', 'codex-cli': 'x' }, item({ applied: { 'claude-cli': 'b' } }), 'codex-cli', 'Codex'), /^Has another copy\. It gets the current version when sync runs; before it is written over, a copy Central Knot doesn’t have yet is kept as a version\.$/);
});

test('While a copy deleted by hand waits for sync, the deleted tool’s line says it turns off once; On statusLine stays empty', () => {
  const deleted = { 'copilot-cli': 'b', 'codex-cli': 'b' };
  assert.equal(statusLine(...withItem(deleted, item()), tools), '');
  assert.equal(lineIn(deleted, item(), 'claude-cli', 'Claude Code'),
    'Its copy was deleted in Claude Code. When sync runs, the agent turns off; Central Knot keeps it.');
});

test('A tool that can’t take the agent is said on its line; the On status line stays empty', () => {
  const why = { cannot: { 'copilot-cli': 'Copilot CLI can’t store this name (é). Rename it in Claude Code to use it there.', 'codex-cli': 'Codex can’t store this name (é). Rename it in Claude Code to use it there.' } };
  const agent = item({ applied: { 'claude-cli': 'b' } });
  assert.equal(statusLine(row({ 'claude-cli': 'b' }, why, agent), agent, tools), '');
});

test('Reading a version against the current one compares word by word and keeps its line breaks', () => {
  const words = (kind: string) => wordDiff('Read the whole change,\nthen report:\n1. Bugs', 'Read the change,\nthen report:\n1. Bugs and more').filter(part => part.kind === kind && part.text.trim()).map(part => part.text);
  assert.deepEqual([words('removed'), words('added')], [['whole'], ['and', 'more']]);
  assert.equal(wordDiff('a\nb', 'a\nb').map(part => part.text).join(''), 'a\nb');
});

test('Read marks the words a line changed a little; a line that changed mostly is shown whole, the current one’s struck, then this one’s', () => {
  const marks = (current: string, text: string) => readAgainst(current, text).map(run => `${run.kind}:${run.text}`);
  assert.deepEqual(marks('Reviews a change before it is merged.\n', 'Edited. Reviews a change before it is merged.\n'), ['added:Edited.', 'same: Reviews a change before it is merged.\n']);
  assert.deepEqual(marks('description: Review a pull request for correctness.\nKeep it short.\n', 'description: Read a small diff and summarize it.\nKeep it short.\n'),
    ['removed:description: Review a pull request for correctness.\n', 'added:description: Read a small diff and summarize it.\n', 'same:Keep it short.\n']);
});

test('A version’s note says what it changed, or what a copy that gave way differs in; one made current again says what it went back to', () => {
  assert.deepEqual([versionChange('first'), versionChange({ changed: ['prompt'] }), versionChange({ changed: ['name', 'description'] }), versionChange({ differs: ['prompt'] }), versionChange({ differs: ['description', 'prompt'] }), versionChange('none'), versionChange('unknown')],
    ['first version', 'prompt changed', 'name and description changed', 'prompt differs', 'description and prompt differ', '', '']);
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const found = { hash: 'a', at: at(9), from: { how: 'found' as const, harness: 'claude-cli' as const } }, again = { hash: 'a', at: at(1), from: { how: 'made-current' as const } };
  const item = { versions: [again, { hash: 'b', at: at(5), from: { how: 'edited' as const, harness: 'codex-cli' as const } }, found] };
  assert.equal(madeFrom(item, again), found);
  // Nine minutes ago reads "yesterday at" in the first minutes after midnight.
  assert.match(versionOrigin(item, again), /^back to: found in Claude Code, (yesterday at )?\d+:\d\d/);
  assert.equal(versionOrigin(item, item.versions[1]), 'edited in Codex');
});

test('The status line drops the bold On summary, keeps Off without an Off · prefix, and keeps Found', () => {
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' };
  assert.equal(statusLine(row(all, {}, item()), item(), tools), '');
  assert.equal(statusLine(...withItem({ 'claude-cli': 'b', 'copilot-cli': 'b' }, item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } })), tools), '');
  assert.equal(statusLine(...withItem({ 'claude-cli': 'b' }, item({ applied: { 'claude-cli': 'b' } })), tools), '');
  assert.equal(statusLine(...withItem({ 'codex-cli': 'x' }, item({ on: false, applied: {} })), tools), 'In Central Knot and Codex. On puts it in each tool below that can take it. Codex has a copy of its own.');
  const differing = row({ 'claude-cli': 'a', 'codex-cli': 'x' }, { takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } } });
  assert.equal(statusLine(differing, undefined, tools), 'Not in Central Knot · in Claude Code and Codex, with different copies. Add it to keep it in Central Knot and put it in every tool.');
  // With Add found items automatically on, a found row says what the rule does with it.
  assert.equal(statusLine(differing, undefined, tools, true), 'Not in Central Knot · in Claude Code and Codex, with different copies. Add it to keep it in Central Knot and put it in every tool. Its copies differ. Choose which one to add.');
  assert.deepEqual([ruleSays({ take: { harness: 'claude-cli', hash: 'a' }, chosen: false }), ruleSays({ wait: 'choice' }), ruleSays({ leave: 'switched-off' }), ruleSays({ leave: 'deleted' }), ruleSays({ leave: 'no-copy' })], [
    'Central Knot adds it automatically when sync runs.',
    'Its copies differ. Choose which one to add.',
    'It’s off in every tool that has it. Use Add to bring it in.',
    'It was deleted from Central Knot, so it will not be added by itself again. Add, or Restore in History, brings it back.',
    '',
  ]);
});

test('The switch says what a click does: off everywhere, or on everywhere; a found agent’s Add says it takes it in, or asks which copy', () => {
  assert.equal(switchLabel(...withItem({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, item()), tools), 'reviewer: on. Click to take it out of every tool; Central Knot keeps it.');
  assert.equal(switchLabel(...withItem({ 'codex-cli': 'x' }, item({ on: false, applied: {} })), tools), 'reviewer: off, in Central Knot and Codex. Click to put it in each tool that can take it; Codex has a copy of its own, which is kept as versions first.');
  assert.equal(addLabel(row({ 'claude-cli': 'a' }), undefined, tools), 'Not in Central Knot · in Claude Code. Add reviewer to Central Knot and put it in every tool.');
  assert.equal(addLabel(row({ 'claude-cli': 'a', 'codex-cli': 'x' }), undefined, tools, 'closed'), 'Choose copy of reviewer: its copies differ. Click to choose which one Central Knot takes in.');
  assert.equal(addLabel(row({ 'claude-cli': 'a', 'codex-cli': 'x' }), undefined, tools, 'open'), 'Choose copy of reviewer: its copies differ. Click to close the question.');
  // The two tools it is in have their copies (a copy missing where Central Knot put one was deleted by hand: no tool loads it there).
  const all = row({ 'claude-cli': 'b', 'copilot-cli': 'b' }), notInCodex = { 'claude-cli': 'b', 'copilot-cli': 'b' };
  assert.deepEqual([placeTag(all, item(), tools)?.text, placeTag(row({}), item({ on: false, applied: {} }), tools)?.text, placeTag(all, undefined, tools)?.text], [undefined, 'in Central Knot only', 'not in Central Knot']);
  // Kept out of a tool (partial) shows on the closed row too: where it is, so it never reads as on everywhere.
  assert.deepEqual(placeTag(all, item({ except: ['codex-cli'], applied: notInCodex }), tools), { text: 'in 2 of 3 tools · kept out of Codex', title: 'Kept out of Codex. Its switch there, in the opened row, puts it back.' });
  assert.equal(switchLabel(all, item({ except: ['codex-cli'], applied: notInCodex }), tools), 'reviewer: on in 2 of 3 tools. Click to take it out of every tool; Central Knot keeps it.');
  // So does a tool that can't take it: the tag says where it can be (by exclusion when > half), its tooltip why.
  const why = 'Codex can’t store this name (é). Rename it in Claude Code to use it there.';
  const cannotOnly = row({ 'claude-cli': 'b', 'copilot-cli': 'b' }, { cannot: { 'codex-cli': why } }, item());
  assert.deepEqual(placeTag(cannotOnly, item(), tools), { text: 'not in Codex', title: why });
  const keptOut = item({ except: ['copilot-cli'] }), cannot = row({ 'claude-cli': 'b' }, { cannot: { 'codex-cli': why } }, keptOut);
  assert.deepEqual(placeTag(cannot, keptOut, tools), { text: 'in 1 of 3 tools · kept out of Copilot CLI', title: `${why} Kept out of Copilot CLI. Its switch there, in the opened row, puts it back.` });
  // A tool that still holds an older copy (its folder can't be written) has it, so the tag doesn't say "only".
  const locked = row({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'a' }, { cannot: { 'codex-cli': 'Codex’s agents folder can’t be written.' } }, item());
  assert.equal(placeTag(locked, item(), tools), undefined);
});

test('An Off agent on through its plugin in two tools names them in its page’s order: on Codex’s page, Codex first', () => {
  // The row holds the tools in its kind's own order; each page says them with its own tool first (matrix.ts toolsFor).
  const through = row({}, { pluginOn: ['claude-cli', 'codex-cli'] }), off = item({ on: false, applied: {} }), onCodexPage = ['codex-cli', 'claude-cli', 'copilot-cli'];
  assert.deepEqual([placeTag(through, off, tools)?.text, placeTag(through, off, onCodexPage)?.text, statusLine(through, off, onCodexPage, false)],
    ['on in Claude Code and Codex only, through its plugin', 'on in Codex and Claude Code only, through its plugin',
      'On in Codex and Claude Code only, through its plugin. On puts it in each tool below that can take it.']);
  assert.equal(placeTag(through, off, onCodexPage)?.title, 'Central Knot keeps this agent and its versions. Codex and Claude Code have it on through its plugin: its switch there, in the opened row, turns that off.');
});

test('The switch counts the tools an item is on in as its tag does: a tool that can’t take it is not one of them', () => {
  // triage, a skill of the plugin issue-tracker, which is kept out of every tool but OpenCode: the three tools that install
  // plugins can't be given it (the plugin isn't there), Pi keeps it out, and OpenCode has it.
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const away = 'Its plugin issue-tracker is kept out of this tool.';
  const triage: LibraryRow = { key: 'triage', name: 'triage', hashes: { 'opencode-cli': 'b' }, cannot: { 'claude-cli': away, 'copilot-cli': away, 'codex-cli': away } };
  const kept = item({ except: ['pi-cli'], applied: { 'opencode-cli': 'b' } });
  assert.equal(placeTag(triage, kept, five)?.text, 'in 1 of 5 tools · kept out of Pi');
  assert.equal(switchLabel(triage, kept, five), 'triage: on in 1 of 5 tools. Click to take it out of every tool; Central Knot keeps it.');
});

test('A plugin’s item says only what its keep-outs prove (a placement keeps it out of each tool it never put it in): not in a tool, and on there once let in, never “again”', () => {
  const two = ['pi-cli', 'opencode-cli'], plugin = { link: 'plugin:issue-tracker@team' };
  const triage: LibraryRow = { key: 'triage', name: 'triage', hashes: { 'opencode-cli': 'b' }, fromSource: plugin };
  const kept = item({ except: ['pi-cli'], applied: { 'opencode-cli': 'b' } });
  assert.deepEqual(placeTag(triage, kept, two), { text: 'in 1 of 2 tools · not in Pi', title: 'Not in Pi. Its switch there, in the opened row, puts it in.' });
  assert.deepEqual([said.inHarness('triage', 'pi-cli', false, false, true), said.inHarness('triage', 'pi-cli', true, false, true)],
    ['triage is on in Pi.', 'triage is kept out of Pi. Central Knot keeps its file for when you turn it on there.'], 'a take-out he clicks is still said as one');
  assert.deepEqual([inHarnessDoes('Pi', true, 'file', true), inHarnessDoes('Pi', false, 'file', true)], ['Click to put it in Pi.', 'Click to keep it out of Pi: its copy there goes, and Central Knot keeps it.']);
  // A tool kept out that runs a copy of its own is said as running it, not as not having it.
  const running: LibraryRow = { ...triage, hashes: { 'opencode-cli': 'b', 'pi-cli': 'x' } };
  assert.deepEqual(placeTag(running, kept, two), { text: 'in 2 of 2 tools · 1 runs its own copy', title: 'Pi runs its own copy. Its switch there, in the opened row, puts it in.' });
  // His own item: kept out is his choice, so it is said as one.
  const his = { ...triage, fromSource: undefined };
  assert.deepEqual([placeTag(his, kept, two)?.text, said.inHarness('triage', 'pi-cli', false, false), inHarnessDoes('Pi', true, 'file')],
    ['in 1 of 2 tools · kept out of Pi', 'triage is on in Pi again.', 'Click to put it in Pi again, its file as it was.']);
});

test('A plugin’s item put only in Copilot CLI names every tool it is confirmed not in, Codex too (held by its plugin, kept out of nothing), never one it can’t read, and says a tool’s own switch apart', () => {
  // release-notes, of the plugin release-helper installed in Claude Code alone; Put only placed it in Copilot CLI, which keeps it
  // out of the three tools that take no plugins (library.ts A PLUGIN). Codex takes plugins but hasn't this one: its plugin holds it
  // there (a cannot), so it is in no keep-out, and is still a tool it is not in.
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], skills = sentences(libraryWords.skills);
  const notes = { ...newItem('release-notes', 'release-notes'), on: true, hash: 'b', except: ['pi-cli', 'opencode-cli', 'antigravity-cli'] as HarnessId[], applied: { 'copilot-cli': 'b' } };
  const placed: LibraryRow = { key: 'release-notes', name: 'release-notes', hashes: { 'copilot-cli': 'b' }, fromSource: { link: 'plugin:release-helper@ck-test-market' },
    pluginOn: ['claude-cli'], getsWithPlugin: ['codex-cli'], cannot: { 'codex-cli': 'Codex gets it with release-helper, which isn’t installed there.' } };
  assert.deepEqual(skills.placeTag(placed, notes, six), { text: 'in 2 of 6 tools · not in Codex, Pi, OpenCode and Antigravity',
    title: 'Codex gets it with release-helper, which isn’t installed there. Not in Codex, Pi, OpenCode and Antigravity. Its switch there, in the opened row, puts it in.' });
  // Pi kept out but its copy unread: it is named nowhere, as a tool it is confirmed not in or as one it is in.
  assert.equal(skills.placeTag({ ...placed, unseen: { 'pi-cli': 'Pi’s skills folder can’t be read.' } }, notes, six)?.text, 'in 2 of 6 tools · not in Codex, OpenCode and Antigravity');
  // OpenCode kept out but running a copy of its own: counted, and said as running it.
  assert.equal(skills.placeTag({ ...placed, hashes: { 'copilot-cli': 'b', 'opencode-cli': 'his' } }, notes, six)?.text, 'in 3 of 6 tools · 1 runs its own copy · not in Codex, Pi and Antigravity');
  // Antigravity kept out with a copy its own switch has off: said by that switch, not as not there.
  assert.equal(skills.placeTag({ ...placed, hashes: { 'copilot-cli': 'b', 'antigravity-cli': 'his' }, switchedOff: ['antigravity-cli'] }, notes, six)?.text,
    'in 2 of 6 tools · not in Codex, Pi and OpenCode · switched off in Antigravity');
  // His own item kept out of the same three: kept out is his choice, said as one; Codex, held, is no keep-out of his.
  assert.equal(skills.placeTag({ ...placed, fromSource: undefined, getsWithPlugin: undefined }, notes, six)?.text, 'in 2 of 6 tools · kept out of Pi, OpenCode and Antigravity');
});

test('Whether a tool loads an item, and from which copy, is one answer: Central Knot’s, one it doesn’t write (which an Off leaves), a plugin’s, unknown or none', () => {
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], at = (folder: string) => ({ folder: 'notes', name: 'notes', skillFile: `${folder}/notes/SKILL.md`, switchedOff: false });
  const notes = { ...newItem('notes', 'notes'), on: true, hash: 'a', applied: { 'claude-cli': 'a', 'codex-cli': 'a' } };
  // Claude Code: its own folder's copy, Central Knot's. Copilot CLI: the shared folder's. Codex: Central Knot's and the shared
  // folder's (two copies). Pi: a copy that can't be seen for sure. OpenCode: Claude Code's, in Claude Code's folder, which it reads.
  const row: LibraryRow = { key: 'notes', name: 'notes', hashes: { 'claude-cli': 'a', 'codex-cli': 'a' }, unseen: { 'pi-cli': 'Pi’s copy can’t be read.' },
    anotherWay: { 'copilot-cli': 'shared', 'codex-cli': 'shared', 'opencode-cli': 'Claude Code’s' },
    loads: { 'claude-cli': { ...at('~/.claude/skills'), in: 'claude-cli' }, 'copilot-cli': at('~/.agents/skills'), 'codex-cli': { ...at('~/.codex/skills'), in: 'codex-cli' }, 'opencode-cli': { ...at('~/.claude/skills'), in: 'claude-cli' } } };
  // Only Copilot CLI's stays after an Off: OpenCode's goes with Claude Code's copy, and which of Codex's two it would then load isn't read.
  assert.deepEqual(five.map(tool => loadsFrom(row, notes, tool)), ['central-knot', 'elsewhere', 'central-knot', 'unknown', 'central-knot']);
  // A tool whose own switch has it off loads none; a plugin's copy on there is a plugin's.
  assert.deepEqual([loadsFrom({ ...row, switchedOff: ['copilot-cli'] }, notes, 'copilot-cli'), loadsFrom({ key: 'notes', pluginOn: ['claude-cli'] }, notes, 'claude-cli')], [undefined, 'plugin']);
});

test('After Use the plugin’s in Pi, his server’s row counts the five tools that load it, four running their own copies, as its tag and its switch say; the take’s Undo gives the row back as before', () => {
  // tracker, his in five tools; the plugin's taken in Pi (library.ts TAKE): its version current and written in Pi alone, the
  // four others kept out and let go, so each keeps running his copy, which Central Knot didn't put there.
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], servers = sentences(libraryWords.mcp);
  const present = (hashes: Record<string, string>) => Object.fromEntries(Object.entries(hashes).map(([tool, hash]) => [tool, { is: 'present', hash, at: 0 }])) as Copies;
  const his = Object.fromEntries(five.map(tool => [tool, 'his'])), takenIn = { ...his, 'pi-cli': 'kit' };
  const taken = { ...newItem('tracker', 'tracker'), on: true, hash: 'kit', except: five.filter(tool => tool !== 'pi-cli') as HarnessId[], applied: { 'pi-cli': 'kit' } };
  const after: LibraryRow = { key: 'tracker', name: 'tracker', hashes: takenIn, plan: plan(taken, present(takenIn)) };
  assert.deepEqual(five.map(tool => loadsFrom(after, taken, tool)), ['elsewhere', 'elsewhere', 'elsewhere', 'central-knot', 'elsewhere']);
  assert.deepEqual([servers.placeTag(after, taken, five)?.text, switchLabel(after, taken, five)],
    ['in 5 of 5 tools · 4 run their own copies', 'tracker: on in 5 of 5 tools; 4 run their own copies. Click to take it out of every tool; Central Knot keeps it.']);
  // Undone (librarypass.ts untake): his version current again, applied in every tool, kept out of none.
  const back = { ...taken, hash: 'his', except: [], applied: his }, before: LibraryRow = { key: 'tracker', name: 'tracker', hashes: his, plan: plan(back, present(his)) };
  assert.deepEqual([servers.placeTag(before, back, five), switchLabel(before, back, five)], [undefined, 'tracker: on. Click to take it out of every tool; Central Knot keeps it.']);
});

test('After a take, a tool kept out that reads another tool’s copy of his is a reader too: OpenCode, reading Claude Code’s folder, counts, and its tag part says it has it another way', () => {
  // triage, his skill in Claude Code, Copilot CLI and Codex (OpenCode reads Claude Code's folder); the plugin's taken in Pi.
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], skills = sentences(libraryWords.skills);
  const at = (tool: string, inTool: HarnessId) => ({ folder: 'triage', name: 'triage', skillFile: `~/${tool}/triage/SKILL.md`, switchedOff: false, in: inTool });
  const hashes = { 'claude-cli': 'his', 'copilot-cli': 'his', 'codex-cli': 'his', 'pi-cli': 'kit' };
  const taken = { ...newItem('triage', 'triage'), on: true, hash: 'kit', except: five.filter(tool => tool !== 'pi-cli') as HarnessId[], applied: { 'pi-cli': 'kit' } };
  const copies = Object.fromEntries(Object.entries(hashes).map(([tool, hash]) => [tool, { is: 'present', hash, at: 0 }])) as Copies;
  const row: LibraryRow = { key: 'triage', name: 'triage', hashes, plan: plan(taken, copies), anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' },
    loads: { 'claude-cli': at('claude', 'claude-cli'), 'copilot-cli': at('copilot', 'copilot-cli'), 'codex-cli': at('codex', 'codex-cli'), 'pi-cli': at('pi', 'pi-cli'), 'opencode-cli': at('claude', 'claude-cli') } };
  assert.deepEqual([skills.placeTag(row, taken, five)?.text, switchLabel(row, taken, five)], ['in 5 of 5 tools · 3 run their own copies · OpenCode has it another way',
    'triage: on in 5 of 5 tools; 3 run their own copies; OpenCode has it another way. Click to take it out of every tool; Central Knot keeps it.']);
});

test('Kept out of OpenCode, which reads Claude Code’s folder where Central Knot’s copy stays: OpenCode still loads it, counted and said as having it another way', () => {
  const three = ['claude-cli', 'codex-cli', 'opencode-cli'], skills = sentences(libraryWords.skills);
  const notes = { ...newItem('notes', 'notes'), on: true, hash: 'a', except: ['opencode-cli'] as HarnessId[], applied: { 'claude-cli': 'a', 'codex-cli': 'a' } };
  const hashes = { 'claude-cli': 'a', 'codex-cli': 'a' }, copies = Object.fromEntries(Object.entries(hashes).map(([tool, hash]) => [tool, { is: 'present', hash, at: 0 }])) as Copies;
  const row: LibraryRow = { key: 'notes', name: 'notes', hashes, plan: plan(notes, copies), anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    loads: { 'opencode-cli': { folder: 'notes', name: 'notes', skillFile: '~/.claude/skills/notes/SKILL.md', switchedOff: false, in: 'claude-cli' } } };
  assert.deepEqual([skills.placeTag(row, notes, three)?.text, switchLabel(row, notes, three)],
    ['in 3 of 3 tools · OpenCode has it another way', 'notes: on in 3 of 3 tools; OpenCode has it another way. Click to take it out of every tool; Central Knot keeps it.']);
});

test('What a result says of Off skills tools still read another way, one click and a run alike: one sentence for the skills the same tools read, none for a tool whose own switch has it off', () => {
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  // Read by `readers` through a link into the shared folder, with no copy of Central Knot's; `off`: those whose own switch has it off.
  const linked = (key: string, readers: string[], off: string[] = []): { name: string; row: LibraryRow } => ({ name: key, row: { key, name: key, hashes: {},
    anotherWay: Object.fromEntries(readers.map(tool => [tool, 'It has it through a link in its skills folder (to ~/.agents/skills), which is not Central Knot’s copy.'])),
    loads: Object.fromEntries(readers.map(tool => [tool, { folder: key, name: key, skillFile: `/home/me/.agents/skills/${key}/SKILL.md`, switchedOff: off.includes(tool) }])) } });
  const plain = (key: string) => ({ name: key, row: { key, name: key, hashes: {} } });
  assert.deepEqual(stillReadWords([linked('a', ['codex-cli', 'pi-cli']), linked('b', ['codex-cli', 'pi-cli']), plain('c'), plain('d')], five), ['Codex and Pi still read a and b another way.']);
  assert.deepEqual(stillReadWords(['a', 'b', 'c'].map(key => linked(key, five)), five), ['All 5 tools still read a, b and c another way.']);
  assert.deepEqual(stillReadWords([linked('a', ['codex-cli', 'pi-cli']), linked('b', ['codex-cli'])], five), ['Codex and Pi still read a another way.', 'Codex still reads b another way.']);
  // Pi's own switch has it off: Pi doesn't read it, whatever link it has, and so does the row's tag.
  assert.deepEqual(stillReadWords([linked('a', ['codex-cli', 'pi-cli'], ['pi-cli'])], five), ['Codex still reads a another way.']);
  assert.equal(sentences(libraryWords.skills).placeTag(linked('a', ['codex-cli', 'pi-cli'], ['pi-cli']).row, { ...newItem('a', 'a'), on: false }, five)?.text, 'in Central Knot and Codex');
  assert.deepEqual([copiesDiffer(['draft']), copiesDiffer(['draft (agent)', 'review'])],
    ['draft has differing copies. Choose which copy every tool uses.', 'draft (agent) and review have differing copies. Choose which copy every tool uses for each.']);
  // Who still reads what, and what waits, is the point of these sentences: every name is said, never "and 2 more".
  const names = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual([stillReadWords(names.map(key => linked(key, ['codex-cli', 'pi-cli'])), five), copiesDiffer(names)],
    [['Codex and Pi still read a, b, c, d and e another way.'], 'a, b, c, d and e have differing copies. Choose which copy every tool uses for each.']);
});

test('An Off skill whose only copy left is one a tool has switched off in its own settings: the tool has it and doesn’t read it, and nothing says no tool has it', () => {
  // notes is in Codex through a link into the shared folder, and Codex's own switch has it off: Codex doesn't load it.
  const notes: LibraryRow = { key: 'notes', name: 'notes', hashes: {}, anotherWay: { 'codex-cli': 'Codex has it through a link in its skills folder (to ~/.agents/skills/notes), which is not Central Knot’s copy.' },
    loads: { 'codex-cli': { folder: 'notes', name: 'notes', skillFile: '/home/me/.agents/skills/notes/SKILL.md', switchedOff: true } } };
  const off = { ...newItem('notes', 'notes'), on: false }, skills = sentences(libraryWords.skills);
  assert.deepEqual(skills.placeTag(notes, off, tools), { text: 'in Central Knot · switched off in Codex', title: 'Central Knot keeps this skill and its versions. Codex has a copy switched off in its own settings.' });
  assert.equal(switchLabel(notes, off, tools), 'notes: off, in Central Knot · switched off in Codex. Click to put it in each tool that can take it.');
  assert.deepEqual([stillReadWords([{ name: 'notes', row: notes }], tools), switchedOffWords(notes, tools)], [[], ['Codex has a copy switched off in its own settings.']]);
  assert.equal(skills.said.off('notes', [], tools, [], [], switchedOffWords(notes, tools)),
    'notes is off. Codex has a copy switched off in its own settings.');
});

test('The switch of an Off item says where it is as its row does: a removal still owed first, then a copy that can’t be seen for sure', () => {
  // Codex's removal was refused (its file couldn't be written): the plan still removes it there, so the row reads "still in Codex until sync runs".
  const off = item({ on: false, applied: { 'codex-cli': 'b' } }), owed = row({ 'codex-cli': 'b' }, {}, off);
  assert.deepEqual([placeTag(owed, off, tools)?.text, switchLabel(owed, off, tools)],
    ['still in Codex until sync runs', 'reviewer: off, still in Codex until sync runs. Click to put it in each tool that can take it.']);
  const twins = { 'claude-cli': 'Two folders whose names differ only by case are in Claude Code’s skills folder.' };
  const unseen = row({ 'claude-cli': 'b' }, { unseen: twins }, item({ on: false, applied: { 'claude-cli': 'b' } }));
  assert.deepEqual([placeTag(unseen, item({ on: false, applied: { 'claude-cli': 'b' } }), tools)?.text, switchLabel(unseen, item({ on: false, applied: { 'claude-cli': 'b' } }), tools)],
    ['still in Claude Code', 'reviewer: off, still in Claude Code. Click to put it in each tool that can take it.']);
  // The opened row's status line says the same place.
  assert.deepEqual([statusLine(owed, off, tools), statusLine(unseen, item({ on: false, applied: { 'claude-cli': 'b' } }), tools)].map(line => line.split('. ')[0]),
    ['Still in Codex until sync runs', 'Still in Claude Code']);
});

test('A click’s result says what happened, and never claims a harness where it didn’t', () => {
  assert.equal(said.off('reviewer', [], tools), 'reviewer is off: no tool has it.');
  assert.match(said.off('reviewer', ['codex-cli'], tools), /^reviewer is off, but still in Codex\./);
  assert.equal(said.takenIn('reviewer', tools, tools), 'reviewer is in Central Knot now, and on in all 3 tools.');
  assert.equal(said.takenIn('reviewer', ['claude-cli', 'codex-cli'], tools, 'codex-cli'), 'reviewer is in Central Knot now, with Codex’s copy, and on in Claude Code and Codex. The other copies are kept as its versions.');
  assert.deepEqual([said.inHarness('reviewer', 'codex-cli', true, false), said.inHarness('reviewer', 'codex-cli', false, false), said.inHarness('reviewer', 'codex-cli', true, true)],
    ['reviewer is kept out of Codex. Central Knot keeps its file for when you turn it on there.', 'reviewer is on in Codex again.', 'reviewer couldn’t be taken out of Codex yet.']);
  assert.equal(said.madeCurrent('reviewer', item().versions[0], '9:20:05 AM', tools, tools), 'reviewer: the version found in Claude Code, 9:20:05 AM, is current again, in all 3 tools.');
  // Off: no tool gets it, and the result says so.
  assert.match(said.madeCurrent('reviewer', item().versions[0], '9:20:05 AM', undefined, tools), /is current again\. It is Off, so no tool was changed\.$/);
  assert.deepEqual([said.deleted('reviewer', true), said.deleted('reviewer', false)],
    ['reviewer is deleted from Central Knot, and out of every tool. History can restore it.', 'reviewer is deleted from Central Knot. History can restore it.']);
});

test('A notice says what sync did by itself, and which action its button runs; of two edits, "the latest" only where times proved it', () => {
  const notice = (kind: 'edit' | 'conflict' | 'deleted-by-hand', losers: ('claude-cli' | 'copilot-cli')[], orderProved = true) => noticeWords({ kind, item: 'reviewer', winner: 'codex-cli', losers, orderProved });
  assert.deepEqual([notice('edit', ['claude-cli']).text, notice('edit', ['claude-cli']).action], ['reviewer was edited in Codex; that is its current version now, in Claude Code too.', 'undo']);
  assert.equal(notice('conflict', ['copilot-cli']).text, 'reviewer: Codex’s edit is the latest, so it is the current version. Copilot CLI’s is kept as a version.');
  assert.equal(notice('conflict', ['copilot-cli'], false).text, 'reviewer: Codex’s edit is the current version, though the times can’t tell which edit came last. Copilot CLI’s is kept as a version.');
  assert.deepEqual([notice('deleted-by-hand', ['claude-cli']).text, notice('deleted-by-hand', ['claude-cli']).action], ['reviewer was deleted in Codex, so it is off and was taken out of Claude Code. Central Knot keeps it.', 'turn-on']);
});

test('A long versions list folds to its newest four, and says how many more there are; four fit without a fold', () => {
  const versions = (count: number) => Array.from({ length: count }, (_, index) => ({ hash: String(index), at: '2026-11-08T09:20:00.000Z', from: { how: 'edited' as const } }));
  assert.deepEqual([foldVersions(versions(4), false).rest, foldVersions(versions(5), false).rest, foldVersions(versions(5), false).shown.length], [0, 1, FOLDED_VERSIONS]);
  assert.deepEqual([foldVersions(versions(9), true).rest, foldVersions(versions(9), true).shown.length, foldVersions([], false).rest], [0, 9, 0]);
});

test('A library kind’s rows reach the item pages through itemrow.ts kindSource as the view has them, the same rows for the same read', () => {
  const facts = (key: string, on: boolean, except: LibraryFacts['except'] = []): LibraryFacts => ({ key, name: key, description: '', copies: {}, on, except, cannot: {}, edited: [] });
  const home = (items: LibraryFacts[]) => ({ skills: { tools, items: [], library: {} }, mcp: { tools, items: [], library: {} },
    agents: { tools, items, library: { reviewer: item() } } }) as unknown as HomeView;
  const read = home([facts('reviewer', true, ['codex-cli']), facts('writer', false)]);
  const source = kindSource(read, 'agents');
  assert.deepEqual(source.facts.map(fact => [fact.key, fact.on, fact.except]), [['reviewer', true, ['codex-cli']], ['writer', false, []]]);
  assert.equal(source.library.reviewer.on, true);
  assert.equal(kindSource(read, 'agents').facts, source.facts, 'the same rows for the same read, so a page that caches by them keeps them');
  assert.deepEqual([anyOn(read), anyOn(home([facts('writer', false)]))], [true, false], 'an item On in the library counts; one Off does not');
});

test('The sentences that name the item or its copies are in the kind’s words: an agent, and its file', () => {
  const out = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  assert.equal(lineIn({ 'claude-cli': 'b', 'copilot-cli': 'b' }, out, 'codex-cli', 'Codex'), 'Kept out of this tool. Central Knot keeps its file for when you turn it on here.');
  assert.equal(lineIn({ 'claude-cli': 'b', 'copilot-cli': 'b' }, item(), 'codex-cli', 'Codex'), 'Its copy was deleted in Codex. When sync runs, the agent turns off; Central Knot keeps it.');
  assert.deepEqual([placeTag(row({}), item({ on: false }), tools)?.title, placeTag(row({ 'codex-cli': 'x' }), undefined, tools)?.title],
    ['Central Knot keeps this agent and its versions. No tool has it until you turn it on.', 'A tool has this agent; Central Knot doesn’t yet. Add it to keep it in Central Knot and put it in every tool.']);
  assert.equal(noticeWords({ kind: 'deleted-by-hand', item: 'reviewer', winner: 'codex-cli', losers: [], orderProved: true }).help, 'Put reviewer back in every tool, each file as it was');
});

test('The same sentences in another kind’s words name that kind and its copies, never an agent or a file', () => {
  const notes = sentences({ item: 'note', an: 'a note', many: 'notes', copy: 'page', shared: '', own: () => '', body: 'Text' });
  const out = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  const said = [
    notes.harnessLine(row({ 'claude-cli': 'b', 'copilot-cli': 'b' }, {}, out), out, 'codex-cli', 'Codex'),
    notes.harnessLine(row({ 'claude-cli': 'b', 'copilot-cli': 'b' }, {}, item()), item(), 'codex-cli', 'Codex'),
    notes.harnessLine(row({ 'copilot-cli': 'c' }, {}, item({ on: false })), item({ on: false }), 'copilot-cli', 'Copilot CLI'),
    notes.placeTag(row({}), item({ on: false }), tools)?.title, notes.placeTag(row({ 'codex-cli': 'x' }), undefined, tools)?.title,
    notes.said.off('plan', [], tools), notes.said.inHarness('plan', 'codex-cli', true, false),
    notes.noticeWords({ kind: 'deleted-by-hand', item: 'plan', winner: 'codex-cli', losers: [], orderProved: true }).help,
  ];
  assert.deepEqual(said, [
    'Kept out of this tool. Central Knot keeps its page for when you turn it on here.',
    'Its copy was deleted in Codex. When sync runs, the note turns off; Central Knot keeps it.',
    'Edited in Copilot CLI. When sync runs it becomes the current version, then its copy here is removed: the note is off.',
    'Central Knot keeps this note and its versions. No tool has it until you turn it on.',
    'A tool has this note; Central Knot doesn’t yet. Add it to keep it in Central Knot and put it in every tool.',
    'plan is off: no tool has it.',
    'plan is kept out of Codex. Central Knot keeps its page for when you turn it on there.',
    'Put plan back in every tool, each page as it was',
  ]);
  assert.ok(said.every(line => !/\bagent|\bfile\b/.test(line ?? '')), 'no word of the agents’ own');
});

test('What waits for the next pass (waitsForSync: the Overview card’s changes waiting to sync): nothing where every copy is current, or where the one missing can’t be given; an edit to take in; a copy to write; a copy deleted by hand, the only one too, where nothing is left to remove', () => {
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, onlyInCodex = item({ applied: { 'codex-cli': 'b' } }), notCodex = item({ applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  // `cannot`: a tool the plan would write to that can't take it (librarypass.ts copiesOf: an MCP transport it can't hold, say).
  const waits = (hashes: LibraryRow['hashes'], agent = item(), edited: HarnessId[] = [], cannot: LibraryRow['cannot'] = {}) =>
    waitsForSync({ on: agent.on, edited, cannot, plan: row(hashes, {}, agent).plan });
  const cannotTake = { 'codex-cli': 'Codex can’t run a server over this transport.' };
  assert.deepEqual([waits(all), waits({ 'claude-cli': 'b', 'copilot-cli': 'b' }, notCodex, [], cannotTake), waits({ ...all, 'codex-cli': 'c' }, item(), ['codex-cli']),
    waits({ 'claude-cli': 'b', 'copilot-cli': 'b' }, notCodex), waits({ 'claude-cli': 'b', 'copilot-cli': 'b' }), waits({}, onlyInCodex)], [false, false, true, true, true, true]);
  // The last waits as a hand deletion alone: it turns Off at the next pass, with no copy left to remove.
  assert.deepEqual([row({}, {}, onlyInCodex).plan?.turnedOffBy, row({}, {}, onlyInCodex).plan?.remove], ['codex-cli', []]);
});

test('An On item unseen or held in every tool states why on its tool lines; the bold On summary stays empty', () => {
  const why = 'The plugins record is damaged. Nothing was written or deleted. Put the record back, then try again. Its plugins’ items are held as they are until then. The next sync takes them up again once the record is back.';
  const unseen = Object.fromEntries(tools.map(tool => [tool, why]));
  assert.equal(statusLine(row({}, { unseen }, item()), item(), tools), '');
  assert.equal(lineIn({}, item(), 'claude-cli', 'Claude Code', { unseen }), why);
  const pluginOnly = Object.fromEntries(tools.map(tool => [tool, `${tool} gets it only with the plugin partial, and the plugin is kept out.`]));
  assert.equal(statusLine(row({}, { cannot: pluginOnly }, item({ applied: {} })), item({ applied: {} }), tools), '');
  assert.equal(statusLine(row({}, { cannot: { 'claude-cli': pluginOnly['claude-cli'] } }, item({ applied: {} })), item({ applied: {} }), ['claude-cli']), '');
  const keptOld = 'Codex will not load a skill with no YAML frontmatter.';
  assert.equal(statusLine(row({ 'codex-cli': 'a' }, { cannot: { 'codex-cli': keptOld } }, item({ applied: { 'codex-cli': 'a' } })), item({ applied: { 'codex-cli': 'a' } }), ['codex-cli']), '');
  assert.equal(statusLine(row({ 'codex-cli': 'a' }, { cannot: { 'claude-cli': pluginOnly['claude-cli'], 'codex-cli': keptOld } }, item({ applied: { 'codex-cli': 'a' } })),
    item({ applied: { 'codex-cli': 'a' } }), ['claude-cli', 'codex-cli']), '');
});

test('An Off row offers one tool only: rowClicks.onOnly keeps every other tool out, Off lines mark kept-out tools, status and switch label tell where On puts it back, and said.onOnly names any other tool that still has it', () => {
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] as const;
  const skills = sentences(libraryWords.skills);
  const offTwo = item({ on: false, except: ['codex-cli', 'pi-cli'], applied: {} });
  // One click: on in Claude Code only, keeping every other known harness out so a tool managed later doesn't get it.
  assert.deepEqual(rowClicks.onOnly(row({}), offTwo, 'claude-cli'), {
    key: 'reviewer', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], seenOn: false,
  });
  // Off lines: Kept out where in except, blank otherwise; plugin-sourced Off rows keep today's line; On rows unchanged.
  assert.deepEqual(six.map(tool => skills.harnessLine(row({}, {}, offTwo), offTwo, tool, tool)), ['', '', 'Kept out', 'Kept out', '', '']);
  const pluginOff = row({}, { fromSource: { link: 'plugin:kit@market' } }, offTwo);
  assert.equal(skills.harnessLine(pluginOff, offTwo, 'pi-cli', 'Pi'), 'No copy while it is off.');
  assert.equal(skills.harnessLine(row({}, {}, item({ except: ['codex-cli'], applied: {} })), item({ except: ['codex-cli'], applied: {} }), 'codex-cli', 'Codex'),
    'Kept out of this tool. Central Knot keeps its folder for when you turn it on here.');
  // Off status and switch label: every tool, 4 of 6, 1 tool only, kept out of every tool, and removal still owed.
  const offAll = item({ on: false, except: [], applied: {} });
  const offOne = item({ on: false, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: {} });
  const offNone = item({ on: false, except: [...six], applied: {} });
  assert.deepEqual([statusLine(row({}), offAll, six), statusLine(row({}), offAll, six.slice(0, 5), false), statusLine(row({}), offTwo, six), statusLine(row({}), offOne, six), statusLine(row({}), offNone, six)], [
    'On puts it in each tool below that can take it.',
    'On puts it in each tool below that can take it.',
    'On puts it back in 4 of 6 tools.',
    'On puts it back in Claude Code only.',
    'Kept out of every tool; turn on in a tool below.',
  ]);
  assert.equal(statusLine.length, 3, 'statusLine keeps only row, item, tools (optional everything=false; no dead _leftOut)');
  assert.deepEqual([switchLabel(row({}), offAll, six), switchLabel(row({}), offTwo, six), switchLabel(row({}), offOne, six), switchLabel(row({}), offNone, six)], [
    'reviewer: off, in Central Knot only. Click to put it in each tool that can take it.',
    'reviewer: off, in Central Knot only. Click to put it back in Claude Code, Copilot CLI, OpenCode and Antigravity.',
    'reviewer: off, in Central Knot only. Click to put it back in Claude Code.',
    'reviewer: off, in Central Knot only. Click to turn it on (kept out of every tool).',
  ]);
  // A removal still owed keeps offPlace's "Still in … until sync runs." before the On sentence.
  const owed = item({ on: false, except: ['codex-cli'], applied: { 'codex-cli': 'b' } });
  assert.equal(statusLine(row({ 'codex-cli': 'b' }, {}, owed), owed, tools), 'Still in Codex until sync runs. On puts it back in 2 of 3 tools.');
  // An On row drops its bold status line; OpenCode's own line says it reads Claude Code's copy.
  const onClaudeOnly = item({ on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'claude-cli': 'b' } });
  const openReads: LibraryRow = {
    key: 'bench-runner', hashes: { 'claude-cli': 'b' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['claude-cli'] },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    loads: { 'opencode-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.claude/skills/bench-runner/SKILL.md', switchedOff: false, in: 'claude-cli' } },
  };
  assert.equal(statusLine(openReads, onClaudeOnly, six), '');
  // said.onOnly: failure, clean one-tool-only, missing fresh row or unmanaged tool (no "only"), OpenCode reading Claude Code's folder, link reader, own copy in another tool, shared folder + pluginOn.
  assert.equal(skills.said.onOnly('bench-runner', 'claude-cli', true, row({}), six), 'bench-runner couldn’t be put in Claude Code.');
  assert.equal(skills.said.onOnly('bench-runner', 'codex-cli', false, { key: 'bench-runner', hashes: { 'codex-cli': 'b' } }, six), 'bench-runner is on in Codex only.');
  assert.equal(skills.said.onOnly('bench-runner', 'codex-cli', false, undefined, six), 'bench-runner is on in Codex.');
  assert.equal(skills.said.onOnly('left-out-test', 'codex-cli', false, { key: 'left-out-test', hashes: { 'codex-cli': 'b' } },
    ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], undefined, { leftOut: ['copilot-cli'] }),
    'left-out-test is on in Codex.');
  assert.equal(skills.said.onOnly('bench-runner', 'claude-cli', false, openReads, six, onClaudeOnly),
    'bench-runner is on in Claude Code. OpenCode reads it too.');
  // Where another sentence of the result names OpenCode (a tool's tab: readersNow), this one leaves it to that one, and says no "only".
  assert.equal(skills.said.onOnly('bench-runner', 'claude-cli', false, openReads, six, onClaudeOnly, { told: ['opencode-cli'] }), 'bench-runner is on in Claude Code.');
  const linkedOther: LibraryRow = {
    key: 'bench-runner', hashes: { 'claude-cli': 'b' },
    anotherWay: { 'pi-cli': 'Pi has a link at ~/.pi/agent/skills/bench-runner to ~/shared/bench-runner.' },
    loads: { 'pi-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.pi/agent/skills/bench-runner/SKILL.md', switchedOff: false } },
  };
  assert.equal(skills.said.onOnly('bench-runner', 'claude-cli', false, linkedOther, six, onClaudeOnly),
    'bench-runner is on in Claude Code. Pi reads it too.');
  const onCodexOnly = item({ on: true, except: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'codex-cli': 'b' } });
  const ownInCopilot: LibraryRow = {
    key: 'own-test', hashes: { 'codex-cli': 'b', 'copilot-cli': 'x' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['copilot-cli'], current: ['codex-cli'] },
  };
  assert.equal(skills.said.onOnly('own-test', 'codex-cli', false, ownInCopilot, six, onCodexOnly),
    'own-test is on in Codex. Copilot CLI has its own copy.');
  const ownInTwo: LibraryRow = {
    key: 'own-test', hashes: { 'codex-cli': 'b', 'copilot-cli': 'x', 'pi-cli': 'y' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['copilot-cli', 'pi-cli'], current: ['codex-cli'] },
  };
  assert.equal(skills.said.onOnly('own-test', 'codex-cli', false, ownInTwo, six, onCodexOnly),
    'own-test is on in Codex. Copilot CLI and Pi have their own copies.');
  const sharedAndPlugin: LibraryRow = {
    key: 'bench-runner', hashes: { 'claude-cli': 'b' }, pluginOn: ['copilot-cli'],
    anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills/bench-runner, which is not Central Knot’s.' },
    loads: { 'codex-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.agents/skills/bench-runner/SKILL.md', switchedOff: false } },
  };
  assert.equal(skills.said.onOnly('bench-runner', 'claude-cli', false, sharedAndPlugin, six, onClaudeOnly),
    'bench-runner is on in Claude Code. Codex reads it too. Copilot CLI has it on through its plugin.');
});

test('Opened-row shared cards, own-settings label, and armed Delete use the short wording with History’s days and no deleteOffer', () => {
  assert.deepEqual([libraryWords.skills.shared, libraryWords.agents.shared, libraryWords.mcp.shared], [
    'Each tool it is on in gets the same folder: files as they are, scripts runnable.',
    'Name, description and prompt are shared; the rest stays in each tool’s file.',
    'Command, arguments, environment, or URL and headers are shared; the rest stays in each tool’s file.',
  ]);
  assert.deepEqual([libraryWords.agents.own(['tools', 'model']), libraryWords.mcp.own(['timeout']), libraryWords.mcp.own(['tools'], 'Copilot CLI'), libraryWords.skills.own()], [
    'Keeps its own “tools” and “model” settings.',
    'Keeps its own “timeout” setting.',
    'Copilot CLI keeps its own “tools” setting.',
    '',
  ]);
  assert.equal(said.deleteArmed(7), 'Removed from Central Knot and every tool it manages. History can restore it for 7 days.');
  assert.equal(said.deleteArmed(30), 'Removed from Central Knot and every tool it manages. History can restore it for 30 days.');
  assert.equal('deleteOffer' in said, false);
});

test('Opened-row tool lines (detailLine) drop standing filler while closed-row marks (harnessLine) keep whole sentences', () => {
  const skills = sentences(libraryWords.skills), agents = sentences(libraryWords.agents), servers = sentences(libraryWords.mcp);
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' };
  const onItem = item();
  // Current: opened row is blank; closed row's mark keeps the whole sentence.
  assert.deepEqual(skills.detailLine(row(all, {}, onItem), onItem, 'claude-cli', 'Claude Code'), []);
  assert.equal(skills.harnessLine(row(all, {}, onItem), onItem, 'claude-cli', 'Claude Code'), 'Has the current version.');
  // Kept out on an On row: opened row is blank; closed row's mark keeps the whole sentence.
  const out = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } });
  assert.deepEqual(skills.detailLine(row({ 'claude-cli': 'b', 'copilot-cli': 'b' }, {}, out), out, 'codex-cli', 'Codex'), []);
  assert.equal(skills.harnessLine(row({ 'claude-cli': 'b', 'copilot-cli': 'b' }, {}, out), out, 'codex-cli', 'Codex'),
    'Kept out of this tool. Central Knot keeps its folder for when you turn it on here.');
  // Off row: ordinary Off row drops Kept out from the middle (its Off switch hover carries "kept out"); plugin-sourced Off row (no switch) keeps Kept out; readBy names readers before the click on ordinary Off rows only.
  const offTwo = item({ on: false, except: ['codex-cli', 'pi-cli'], applied: {} });
  const plainOff = row({}, {}, offTwo);
  assert.deepEqual(skills.detailLine(plainOff, offTwo, 'codex-cli', 'Codex'), []);
  assert.deepEqual(skills.detailLine(plainOff, offTwo, 'claude-cli', 'Claude Code'), []);
  const offWithReader = row({}, { readBy: { 'claude-cli': ['opencode-cli'] } }, offTwo);
  assert.deepEqual(skills.detailLine(offWithReader, offTwo, 'claude-cli', 'Claude Code'), [{ text: 'If on, OpenCode reads it too' }]);
  assert.deepEqual(skills.detailLine(offWithReader, offTwo, 'opencode-cli', 'OpenCode'), []);
  const offClaudeOut = item({ on: false, except: ['claude-cli'], applied: {} });
  assert.deepEqual(skills.detailLine(row({}, { readBy: { 'claude-cli': ['opencode-cli'] } }, offClaudeOut), offClaudeOut, 'claude-cli', 'Claude Code'),
    [{ text: 'If on, OpenCode reads it too' }]);
  assert.deepEqual(skills.detailLine(row({}, { readBy: { 'claude-cli': ['opencode-cli', 'pi-cli'] } }, offTwo), offTwo, 'claude-cli', 'Claude Code'),
    [{ text: 'If on, OpenCode and Pi read it too' }]);
  assert.deepEqual(skills.detailLine(row(all, { readBy: { 'claude-cli': ['opencode-cli'] } }, onItem), onItem, 'claude-cli', 'Claude Code'), []);
  const onClaudeOut = item({ except: ['claude-cli'], applied: { 'copilot-cli': 'b', 'codex-cli': 'b' } });
  assert.deepEqual(skills.detailLine(row({ 'copilot-cli': 'b', 'codex-cli': 'b' }, { readBy: { 'claude-cli': ['opencode-cli'] } }, onClaudeOut), onClaudeOut, 'claude-cli', 'Claude Code'), []);
  const pluginOff = row({}, { fromSource: { link: 'plugin:kit@market' }, readBy: { 'claude-cli': ['opencode-cli'] } }, offTwo);
  assert.deepEqual(skills.detailLine(pluginOff, offTwo, 'pi-cli', 'Pi'), [{ text: 'Kept out' }]);
  assert.deepEqual(skills.detailLine(pluginOff, offTwo, 'claude-cli', 'Claude Code'), []);
  assert.equal(skills.harnessLine(pluginOff, offTwo, 'pi-cli', 'Pi'), 'No copy while it is off.');
  // Found row with no copy omits middle filler (closed-row harnessLine keeps it); a tool waiting on another's folder reads readBy (not the sentence text).
  assert.deepEqual(skills.detailLine(row({ 'claude-cli': 'a' }), undefined, 'codex-cli', 'Codex'), []);
  assert.equal(skills.harnessLine(row({ 'claude-cli': 'a' }), undefined, 'codex-cli', 'Codex'), 'No copy. Adding it puts it here.');
  assert.deepEqual(skills.detailLine(row({ 'codex-cli': 'a' }, { anotherWay: { 'opencode-cli': 'Any wording.' }, readBy: { 'claude-cli': ['opencode-cli'] } }), undefined, 'opencode-cli', 'OpenCode'),
    [{ text: 'Gets it from Claude Code’s skills folder once it is on there.' }]);
  // Active folder reader moves behind Via <ShortTool> in quietState (omitted from detailLine when switch place renders; kept in detailLine only when no switch place renders); closed-row harnessLine stays whole.
  const opencodeReads = row({ 'claude-cli': 'b' }, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
  }, onItem);
  assert.deepEqual(skills.detailLine(opencodeReads, onItem, 'opencode-cli', 'OpenCode'), []);
  assert.deepEqual(skills.quietState(opencodeReads, onItem, 'opencode-cli', 'OpenCode'), {
    kind: 'via', from: 'claude-cli', word: 'Via Claude',
    card: 'OpenCode reads this skill from Claude Code’s folder; Central Knot writes nothing to OpenCode meanwhile.',
  });
  assert.equal(skills.harnessLine(opencodeReads, onItem, 'opencode-cli', 'OpenCode'),
    'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder. Nothing of Central Knot’s goes there while it does.');
  // Kept out, yet reading Claude Code's copy: where observed (`loads`), no switch renders so Via Claude stands in the switch's place with the kept-out card and detailLine is empty (kept in detailLine only if switch place is suppressed or a switch renders).
  const opencodeKeptOut = item({ except: ['opencode-cli'], applied: { 'claude-cli': 'b' } });
  const opencodeObserved = row({ 'claude-cli': 'b' }, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'notes', name: 'notes', skillFile: '/home/.claude/skills/notes/SKILL.md', in: 'claude-cli', switchedOff: false } },
  }, onItem);
  assert.deepEqual(skills.detailLine(opencodeReads, opencodeKeptOut, 'opencode-cli', 'OpenCode'), [{
    text: 'Reads Claude Code’s copy',
    card: 'Kept out of this tool, but OpenCode reads Claude Code’s copy. Keeping it out stops only a folder of Central Knot’s here.',
  }]);
  assert.equal(skills.quietState(opencodeReads, opencodeKeptOut, 'opencode-cli', 'OpenCode'), undefined);
  assert.deepEqual(skills.detailLine(opencodeObserved, opencodeKeptOut, 'opencode-cli', 'OpenCode'), []);
  assert.deepEqual(skills.quietState(opencodeObserved, opencodeKeptOut, 'opencode-cli', 'OpenCode'), {
    kind: 'via', from: 'claude-cli', word: 'Via Claude',
    card: 'Kept out of this tool, but OpenCode reads Claude Code’s copy. Keeping it out stops only a folder of Central Knot’s here.',
  });
  assert.deepEqual(skills.detailLine(opencodeObserved, opencodeKeptOut, 'opencode-cli', 'OpenCode', [], false, false), [{
    text: 'Reads Claude Code’s copy',
    card: 'Kept out of this tool, but OpenCode reads Claude Code’s copy. Keeping it out stops only a folder of Central Knot’s here.',
  }]);
  const opencodeWaiting = row({}, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder.' },
    readBy: { 'claude-cli': ['opencode-cli'] },
  }, opencodeKeptOut);
  assert.equal(skills.harnessLine(opencodeWaiting, opencodeKeptOut, 'opencode-cli', 'OpenCode'),
    'Kept out of this tool, but OpenCode reads Claude Code’s skills folder once it’s on there. Keeping it out stops only a folder of Central Knot’s here.');
  const codexSharedOut = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b' } });
  assert.equal(skills.harnessLine(row({}, { anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s.' } }, codexSharedOut), codexSharedOut, 'codex-cli', 'Codex'),
    'Kept out of this tool, but Codex has it another way. Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s. Keeping it out stops only a folder of Central Knot’s here.');
  assert.deepEqual(skills.detailLine(row(all, { readsFrom: { 'opencode-cli': 'claude-cli' } }, onItem), onItem, 'claude-cli', 'Claude Code'), [{
    text: 'Also read by OpenCode',
    card: 'OpenCode reads Claude Code’s copy. Turning it off here gives OpenCode its own copy, so OpenCode keeps it.',
    readers: ['opencode-cli'],
  }]);
  const twoRead = row(all, { readsFrom: { 'opencode-cli': 'claude-cli', 'pi-cli': 'claude-cli' } }, onItem);
  assert.deepEqual(skills.detailLine(twoRead, onItem, 'claude-cli', 'Claude Code'), [{
    text: 'Also read by Pi and OpenCode',
    card: 'Pi and OpenCode read Claude Code’s copy. Turning it off here gives Pi and OpenCode their own copies, so they keep it.',
    readers: ['pi-cli', 'opencode-cli'],
  }]);
  const notCkCopy = row({}, { anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' } }, onItem);
  assert.deepEqual(skills.detailLine(notCkCopy, onItem, 'opencode-cli', 'OpenCode'), []);
  assert.deepEqual(skills.quietState(notCkCopy, onItem, 'opencode-cli', 'OpenCode'), {
    kind: 'another-way', word: 'Via Claude',
    card: 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s. Nothing of Central Knot’s goes there while it does.',
  });
  const sharedWay = row({}, { anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s.' } }, onItem);
  assert.deepEqual(skills.detailLine(sharedWay, onItem, 'codex-cli', 'Codex'), []);
  assert.deepEqual(skills.quietState(sharedWay, onItem, 'codex-cli', 'Codex'), {
    kind: 'another-way', word: 'Shared copy',
    card: 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s. Nothing of Central Knot’s goes there while it does.',
  });
  // Own switch & own settings kept; closed mark keeps whole own-switch sentence.
  assert.match(servers.harnessLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI'),
    /It is switched off in Copilot CLI’s own settings: Copilot CLI doesn’t start it\. Central Knot leaves that switch as it is/);
  // Shortened middle states: own-copy (with ownCopy mark flag), waits states (clock + Waits for sync), unseen behind Can't read; current with anotherWay stays blank.
  const bothWays: LibraryRow = {
    key: 'notes',
    hashes: { 'claude-cli': 'b', 'opencode-cli': 'x' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['opencode-cli'], current: ['claude-cli'] },
  };
  // A copy of its own beside the way it has it too: short Own copy label + ownCopy mark flag, and both behind its (?).
  assert.deepEqual(skills.detailLine(bothWays, onItem, 'opencode-cli', 'OpenCode'), [{
    text: 'Own copy', card: skills.harnessLine(bothWays, onItem, 'opencode-cli', 'OpenCode'), ownCopy: true,
  }]);
  assert.match(skills.detailLine(bothWays, onItem, 'opencode-cli', 'OpenCode')[0]!.card!, /^OpenCode reads Claude Code’s copy.* has it both ways\.$/);
  const currentWithOther: LibraryRow = { key: 'notes', hashes: all, anotherWay: { 'claude-cli': 'Extra note.' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['claude-cli'] } };
  assert.deepEqual(skills.detailLine(currentWithOther, onItem, 'claude-cli', 'Claude Code'), []);
  // A copy of its own: short Own copy + ownCopy mark flag, why it is left alone behind its (?); the closed row's mark keeps the whole sentence.
  const ownCopyItem = item({ on: false, applied: {} }), keptFirst = 'before it is written over, a copy Central Knot doesn’t have yet is kept as a version.';
  assert.deepEqual(skills.detailLine(row({ 'codex-cli': 'x' }, {}, ownCopyItem), ownCopyItem, 'codex-cli', 'Codex'), [
    { text: 'Own copy', card: `It is left alone while the skill is off; ${keptFirst}`, ownCopy: true },
  ]);
  assert.equal(skills.harnessLine(row({ 'codex-cli': 'x' }, {}, ownCopyItem), ownCopyItem, 'codex-cli', 'Codex'), `Has a copy of its own. It is left alone while the skill is off; ${keptFirst}`);
  const keptOut = item({ except: ['codex-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b' } }), theirs = row({ 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'x' }, {}, keptOut);
  assert.deepEqual(agents.detailLine(theirs, keptOut, 'codex-cli', 'Codex'), [{ text: 'Own copy', card: `It is left alone while this tool is kept out; ${keptFirst}`, ownCopy: true }]);
  // A server's own settings in that tool join the same card, not lost beside it.
  assert.deepEqual(servers.detailLine(theirs, keptOut, 'codex-cli', 'Codex', ['timeout']), [
    { text: 'Own copy', card: `It is left alone while this tool is kept out; ${keptFirst} Codex keeps its own “timeout” setting.`, ownCopy: true },
  ]);
  const waiting = { 'claude-cli': 'b', 'copilot-cli': 'c', 'codex-cli': 'b' };
  for (const [tool, where] of [['claude-cli', 'Claude Code'], ['copilot-cli', 'Copilot CLI']] as const) {
    assert.deepEqual(agents.detailLine(row(waiting, {}, onItem), onItem, tool, where), [{ text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(row(waiting, {}, onItem), onItem, tool, where) }]);
  }
  const deletedRow = row({ 'copilot-cli': 'b', 'codex-cli': 'b' }, {}, onItem);
  assert.deepEqual(agents.detailLine(deletedRow, onItem, 'claude-cli', 'Claude Code'), [{ text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(deletedRow, onItem, 'claude-cli', 'Claude Code') }]);
  assert.deepEqual(agents.detailLine(deletedRow, onItem, 'copilot-cli', 'Copilot CLI'), [{ text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(deletedRow, onItem, 'copilot-cli', 'Copilot CLI') }]);
  const unseenWhy = { unseen: { 'copilot-cli': 'Copilot CLI’s file could not be read.' } };
  assert.deepEqual(agents.detailLine(row(all, unseenWhy, onItem), onItem, 'copilot-cli', 'Copilot CLI'), []);
  assert.deepEqual(agents.quietState(row(all, unseenWhy, onItem), onItem, 'copilot-cli', 'Copilot CLI'), {
    kind: 'unseen', word: 'Can’t read', card: unseenWhy.unseen['copilot-cli'],
  });
  // When switch place is suppressed (plugin route), unseen stays in detailLine.
  assert.deepEqual(agents.detailLine(row(all, unseenWhy, onItem), onItem, 'copilot-cli', 'Copilot CLI', [], false, false), [{ text: unseenWhy.unseen['copilot-cli'] }]);
});

test('Pi agent detailLine shows As a skill (?) only where Pi holds the file, not when deleted by hand or still waiting', () => {
  const agents = sentences(libraryWords.agents);
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' };
  const onItem = item(), withPi = item({ applied: { ...onItem.applied, 'pi-cli': 'b' } });
  const piRow: LibraryRow = { key: 'reviewer', hashes: { ...all, 'pi-cli': 'b' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'] } };
  const shortCard = 'Pi has no agents: this is a skill file, with no context, tool limits or model of its own.';
  const card = `${shortCard} Deleting it in Pi turns the agent off everywhere.`;
  assert.deepEqual(agents.detailLine(piRow, withPi, 'pi-cli', 'Pi'), [{ text: 'As a skill', card }]);
  assert.deepEqual(agents.detailLine({ ...piRow, switchedOff: ['pi-cli'] }, withPi, 'pi-cli', 'Pi', [], true), [{ text: 'As a skill', card }, { text: 'Off in its settings' }]);
  assert.deepEqual(agents.quietState({ ...piRow, switchedOff: ['pi-cli'] }, withPi, 'pi-cli', 'Pi'), { kind: 'switched-off', word: 'Switched off', card: 'Pi doesn’t load it.' });
  // Leaving and Pi's own copy: deleting it in Pi does not turn the agent off everywhere, so the card omits that sentence.
  const piLeaving: LibraryRow = { key: 'reviewer', hashes: { ...all, 'pi-cli': 'b' }, plan: { orderProved: true, write: [], remove: ['pi-cli'], keep: [], forget: [], ownCopy: [], current: ['claude-cli', 'copilot-cli', 'codex-cli'] } };
  const keptOutPi = item({ except: ['pi-cli'], applied: { ...onItem.applied, 'pi-cli': 'b' } });
  assert.deepEqual(agents.detailLine(piLeaving, keptOutPi, 'pi-cli', 'Pi'), [{ text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(piLeaving, keptOutPi, 'pi-cli', 'Pi') }, { text: 'As a skill', card: shortCard }]);
  const piOwnOff = item({ on: false, applied: {} });
  const piOwnRow: LibraryRow = { key: 'reviewer', hashes: { 'pi-cli': 'x' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: [] } };
  assert.deepEqual(agents.detailLine(piOwnRow, piOwnOff, 'pi-cli', 'Pi'), [
    { text: 'Own copy', card: 'It is left alone while the agent is off; before it is written over, a copy Central Knot doesn’t have yet is kept as a version.', ownCopy: true },
    { text: 'As a skill', card: shortCard },
  ]);
  assert.deepEqual(agents.detailLine({ key: 'reviewer', hashes: { 'pi-cli': 'x' } }, undefined, 'pi-cli', 'Pi'), [{ text: 'As a skill', card: shortCard }]);
  assert.deepEqual(agents.quietState({ key: 'reviewer', hashes: { 'pi-cli': 'x' } }, undefined, 'pi-cli', 'Pi'), { kind: 'own-copy', word: 'Has it' });
  const piDeleted: LibraryRow = { key: 'reviewer', hashes: all, plan: { orderProved: true, write: [], remove: ['claude-cli', 'copilot-cli', 'codex-cli'], keep: [], forget: [], ownCopy: [], current: [], turnedOffBy: 'pi-cli' } };
  assert.deepEqual(agents.detailLine(piDeleted, withPi, 'pi-cli', 'Pi'), [{ text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(piDeleted, withPi, 'pi-cli', 'Pi') }]);
  const piPending: LibraryRow = { key: 'reviewer', hashes: all, plan: { orderProved: true, write: ['pi-cli'], remove: [], keep: [], forget: [], ownCopy: [], current: ['claude-cli', 'copilot-cli', 'codex-cli'] } };
  assert.deepEqual(agents.detailLine(piPending, onItem, 'pi-cli', 'Pi'), [{ text: 'Waits for sync', icon: 'clock', card: 'Gets it when sync runs next.' }]);
  assert.deepEqual(agents.detailLine({ key: 'reviewer', hashes: all, cannot: { 'pi-cli': 'Pi already has a skill named reviewer.' } }, onItem, 'pi-cli', 'Pi'), []);
  assert.deepEqual(agents.quietState({ key: 'reviewer', hashes: all, cannot: { 'pi-cli': 'Pi already has a skill named reviewer.' } }, onItem, 'pi-cli', 'Pi'), {
    kind: 'cannot', word: 'Can’t take it', card: 'Pi already has a skill named reviewer.',
  });
  assert.deepEqual(agents.detailLine(row({}, {}, item({ on: false, applied: {} })), item({ on: false, applied: {} }), 'pi-cli', 'Pi'), []);
});

test('MCP server Off in settings carries Off in its settings (?) beside Let it load, moves non-clearable switched-off behind Switched off quietState, and omits standalone gear parts', () => {
  const skills = sentences(libraryWords.skills), servers = sentences(libraryWords.mcp);
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, onItem = item();
  assert.deepEqual(servers.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', ['tools'], true), [
    {
      text: 'Off in its settings',
      card: 'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Use Let it load here, or turn it back on in Copilot CLI’s own settings. Copilot CLI keeps its own “tools” setting.',
    },
  ]);
  // canClear defaults to false (no third rule checking row.hashes): moves behind Switched off quietState with the full card.
  assert.deepEqual(servers.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI'), []);
  assert.deepEqual(servers.quietState(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI'), {
    kind: 'switched-off', word: 'Switched off',
    card: 'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Turn it back on in Copilot CLI’s own settings.',
  });
  // Line without a state (?) card emits no standalone gear part for own settings (matrix.ts puts it in In each tool (?)).
  assert.deepEqual(servers.detailLine(row(all, {}, onItem), onItem, 'claude-cli', 'Claude Code', ['timeout']), []);
  assert.deepEqual(servers.detailLine(row(all, { switchedOff: ['codex-cli'] }, onItem), onItem, 'codex-cli', 'Codex'), []);
  assert.deepEqual(servers.quietState(row(all, { switchedOff: ['codex-cli'] }, onItem), onItem, 'codex-cli', 'Codex'), {
    kind: 'switched-off', word: 'Switched off',
    card: 'Codex doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Turn it back on in Codex’s own settings.',
  });
  assert.equal(servers.placeTag(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, tools)?.title,
    'Switched off in Copilot CLI’s own settings: each tool’s own switch, which Central Knot leaves as it is. Turn it back on in that tool’s own settings.');
  assert.deepEqual(skills.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', [], true), [
    { text: 'Off in its settings' },
  ]);
});

test('A plugin’s agent on in Claude Code through the plugin names Codex as unable to take it, never Claude Code; with the plugin off in Claude Code, the line says not in Claude Code or Codex', () => {
  const five: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const link = 'plugin:release-helper@team-tools';
  const held = (claudeWhy: string) => ({
    'claude-cli': claudeWhy,
    'copilot-cli': 'Copilot CLI gets it only with the plugin release-helper, and it isn’t installed there (its line on the plugin’s page says why).',
    'codex-cli': 'Codex gets it only with the plugin release-helper, and it isn’t installed there (its line on the plugin’s page says why).',
  });
  const agent = {
    ...newItem('release-reviewer', 'release-reviewer'),
    on: true,
    hash: 'b',
    except: ['pi-cli', 'opencode-cli'] as HarnessId[],
    applied: {},
  };
  const home = {
    agents: { tools: five, items: [], library: {} },
    pluginItems: [{ tool: 'claude-cli', plugin: 'release-helper', marketName: 'team-tools', items: [] }],
  } as unknown as HomeView;
  const getsWithPlugin = withPluginOnly(home, 'agents', { fromSource: { link } });
  const rowWith = (claudeWhy: string, pluginOn: string[]): LibraryRow => {
    const cannot = held(claudeWhy);
    const copies: Copies = Object.fromEntries(five.map(tool => [
      tool,
      cannot[tool as keyof typeof cannot] ? { is: 'held' as const, why: cannot[tool as keyof typeof cannot] } : { is: 'absent' as const },
    ]));
    return { key: 'release-reviewer', name: 'release-reviewer', fromSource: { link }, hashes: {}, cannot, getsWithPlugin, pluginOn, plan: plan(agent, copies) };
  };
  assert.equal(
    statusLine(rowWith('Claude Code has it with the plugin release-helper, so no separate copy is placed there.', ['claude-cli']), agent, five),
    '',
  );
  assert.equal(
    statusLine(rowWith('Claude Code has it with the plugin release-helper, turned off there, so no separate copy is placed there.', []), agent, five),
    '',
  );
});

test('A library row from a Git source names Sync this source and Replace mine in its directions', () => {
  const link = 'https://github.com/team/notes';
  assert.equal(fromSourceWords({ link }).before,
    'From github.com/team/notes, a source. What changes there comes in once a day while Automatic sync is on, and at Sync this source on ');
  assert.equal(fromSourceWords({ link, nextWaits: true }).before,
    'From github.com/team/notes, a source. You changed it here, or a tool’s copy of it can’t be read just now, so the source’s next change will wait for you to Merge, Replace mine or Keep mine on ');
  const waiting = fromSourceWords({ link, waits: true });
  assert.match(waiting.after, /and Replace mine takes it as it is; either keeps yours as a version\./);
  assert.match(waiting.tag?.title ?? '', /and Replace mine takes it as it is; either keeps yours as a version\./);
  // A plugin link keeps its hover tag and drops the standing paragraph at the bottom of details.
  const fromPlugin = fromSourceWords({ link: 'plugin:issue-tracker@team-tools' });
  assert.deepEqual([fromPlugin.tag?.text, fromPlugin.before, fromPlugin.after], ['from the plugin issue-tracker', '', '']);
  assert.equal(fromPlugin.tag?.title, 'Copies placed here follow the plugin’s updates; a change you make to it here makes it your own, no longer the plugin’s.');
});

test('showsPlaceTag hides routine Found and Off tags under their own headings, keeps non-routine rows and every tag under other headings', () => {
  const plainFound = row({ 'claude-cli': 'a' });
  const cantAdd = row({}, { unseen: { 'claude-cli': 'Cannot read.' } });
  const cannotFound = row({ 'claude-cli': 'a' }, { cannot: { 'codex-cli': 'Codex can’t take it.' } });
  const sharedFound = row({ 'claude-cli': 'a' }, { anotherWay: { 'codex-cli': 'Codex reads ~/.agents/skills.' } });
  const readerTools = ['claude-cli', 'codex-cli', 'opencode-cli'];
  const readerFound = row({ 'claude-cli': 'a' }, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    readBy: { 'claude-cli': ['opencode-cli'] },
  });
  // Pending folder-reader (no readsFrom yet, only readBy): fails if the readBy check is dropped.
  const pendingReaderFound = row({ 'codex-cli': 'a' }, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder, so it gets the skill from there once it is on in Claude Code.' },
    readBy: { 'claude-cli': ['opencode-cli'] },
  });
  const off = item({ on: false, applied: {} });
  const plainOff = row({}, {}, off);
  const offOwn = row({ 'codex-cli': 'x' }, {}, off);
  const offReaders = row({}, {
    anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills.' },
    loads: { 'codex-cli': { folder: 'reviewer', name: 'reviewer', skillFile: '~/.agents/skills/reviewer/SKILL.md', switchedOff: false } },
  }, off);
  const offPlugin = row({}, { pluginOn: ['claude-cli'] }, off);
  const offSwitched = row({}, {
    anotherWay: { 'codex-cli': 'Codex has a link.' },
    loads: { 'codex-cli': { folder: 'reviewer', name: 'reviewer', skillFile: '~/.codex/skills/reviewer/SKILL.md', switchedOff: true } },
  }, off);
  const offOwedItem = item({ on: false, applied: { 'codex-cli': 'b' } });
  const offOwed = row({ 'codex-cli': 'b' }, {}, offOwedItem);
  // Under Found: routine plain found (including active and pending folder-readers) hides; !canAdd, cannot, non-reader anotherWay, and pinned Off stay.
  assert.deepEqual([
    showsPlaceTag('found', plainFound, undefined, tools),
    showsPlaceTag('found', readerFound, undefined, readerTools),
    showsPlaceTag('found', pendingReaderFound, undefined, readerTools),
    showsPlaceTag('found', cantAdd, undefined, tools),
    showsPlaceTag('found', cannotFound, undefined, tools),
    showsPlaceTag('found', sharedFound, undefined, tools),
    showsPlaceTag('found', plainOff, off, tools),
  ], [false, false, false, true, true, true, true]);
  // Under Off: routine Off hides; own copy, other-reader, pluginOn, switchedOff, and pending removal stay.
  assert.deepEqual([
    showsPlaceTag('off', plainOff, off, tools),
    showsPlaceTag('off', offOwn, off, tools),
    showsPlaceTag('off', offReaders, off, tools),
    showsPlaceTag('off', offPlugin, off, tools),
    showsPlaceTag('off', offSwitched, off, tools),
    showsPlaceTag('off', offOwed, offOwedItem, tools),
  ], [false, true, true, true, true, true]);
  // Under Off, kept tags drop "in Central Knot" and name own/other-reader copies as "another copy in …"; outside Off, the whole tag stays.
  assert.deepEqual([
    placeTag(offSwitched, off, tools, [], true)?.text,
    placeTag(offSwitched, off, tools, [], false)?.text,
    placeTag(offOwn, off, tools, [], true)?.text,
    placeTag(offOwn, off, tools, [], false)?.text,
    placeTag(offReaders, off, tools, [], true)?.text,
    placeTag(offReaders, off, tools, [], false)?.text,
    placeTag(offPlugin, off, tools, [], true)?.text,
    placeTag(cantAdd, undefined, tools)?.warn,
    placeTag(plainFound, undefined, tools)?.warn,
  ], [
    'switched off in Codex',
    'in Central Knot · switched off in Codex',
    'another copy in Codex',
    'in Central Knot and Codex',
    'another copy in Codex',
    'in Central Knot and Codex',
    'on in Claude Code only, through its plugin',
    true,
    undefined,
  ]);
  // Under Results and On: routine tags stay; under Not in <tool> (away), routine Found hides while Off stays.
  for (const heading of ['results', 'on'] as const) {
    assert.deepEqual([showsPlaceTag(heading, plainFound, undefined, tools), showsPlaceTag(heading, plainOff, off, tools)], [true, true]);
  }
  assert.deepEqual([showsPlaceTag('away', plainFound, undefined, tools), showsPlaceTag('away', plainOff, off, tools)], [false, true]);
});

test('takenInWords keeps the lead by default, drops it for Settings, gives a count alone for the header, and never points to History', () => {
  const { takenInParts, takenInWords } = sentences(libraryWords.skills);
  const one = { items: ['notes'], from: ['claude-cli' as HarnessId] };
  const two = { items: ['notes', 'lint'], from: ['claude-cli' as HarnessId, 'codex-cli' as HarnessId] };
  const three = { items: ['alpha', 'beta', 'gamma'], from: ['claude-cli' as HarnessId] };
  const fourteen = { items: Array.from({ length: 14 }, (_, i) => `workflow-${String(i + 1).padStart(2, '0')}`), from: ['claude-cli' as HarnessId] };
  const withPi = { items: ['found-one'], from: ['claude-cli' as HarnessId], settingsChanged: ['+skills/found-one/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out.'] };
  assert.equal(takenInWords(one), 'Automatically added 1 skill found in Claude Code: notes.');
  assert.equal(takenInWords(two), 'Automatically added 2 skills found in Claude Code and Codex: notes and lint.');
  assert.equal(takenInWords(one, { names: false }), 'Automatically added 1 skill found in Claude Code.');
  assert.equal(takenInWords(two, { names: false }), 'Automatically added 2 skills found in Claude Code and Codex.');
  assert.equal(takenInWords(one, { lead: false, names: false }), 'Added 1 skill from Claude Code.');
  assert.equal(takenInWords(fourteen, { lead: false, names: false }), 'Added 14 skills from Claude Code.');
  assert.equal(takenInWords(withPi, { lead: false, names: false }), 'Added 1 skill from Claude Code.');
  assert.equal(takenInWords(withPi), 'Automatically added 1 skill found in Claude Code: found-one. +skills/found-one/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out.');
  assert.equal(takenInWords(withPi, { lead: false }), 'Added skill found-one from Claude Code. +skills/found-one/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out.');
  assert.equal(takenInWords(one, { lead: false }), 'Added skill notes from Claude Code.');
  assert.equal(takenInWords(two, { lead: false }), 'Added 2 skills from Claude Code and Codex: notes and lint.');
  assert.deepEqual(takenInParts(one, { lead: false }), ['Added skill ', { index: 0, name: 'notes' }, ' from Claude Code.']);
  assert.deepEqual(takenInParts(three, { lead: false }), ['Added 3 skills from Claude Code: ', { index: 0, name: 'alpha' }, ', ', { index: 1, name: 'beta' }, ' and ', { index: 2, name: 'gamma' }, '.']);
  assert.deepEqual(takenInParts(two), ['Automatically added 2 skills found in Claude Code and Codex: ', { index: 0, name: 'notes' }, ' and ', { index: 1, name: 'lint' }, '.']);
});

test('said.off is one sentence, where it is or that no tool has it: what Off keeps is its switch’s and its heading’s to say', () => {
  const skills = sentences(libraryWords.skills);
  assert.equal(skills.said.off('workflow-02', ['claude-cli'], tools), 'workflow-02 is off, but still in Claude Code.');
  assert.equal(skills.said.off('workflow-02', [], tools), 'workflow-02 is off: no tool has it.');
  assert.equal(skills.said.off('workflow-02', [], tools, ['pi-cli']), 'workflow-02 is off: no tool Central Knot manages has it.');
  assert.equal(skills.said.off('workflow-02', [], tools, [], ['codex-cli']), 'workflow-02 is off, but Codex has a copy of its own.');
});

test('placeTag omits placement tag when all capable tools load the item (including via plugin), uses “not in …” above half, and retains “… only” at or below half', () => {
  const fiveAgents = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const sixSkills = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const onAll = item({ applied: Object.fromEntries(sixSkills.map(t => [t, 'b'])) });

  // 5/5 agents where Copilot CLI loads it through a plugin (cannot + pluginOn): zero capable tools missing -> omit tag.
  const pluginLoaded = row(
    { 'claude-cli': 'b', 'codex-cli': 'b', 'pi-cli': 'b', 'opencode-cli': 'b' },
    { cannot: { 'copilot-cli': 'Copilot CLI has this agent through the plugin doc-kit.' }, pluginOn: ['copilot-cli'] },
    onAll,
  );
  assert.equal(placeTag(pluginLoaded, onAll, fiveAgents), undefined);

  // 5/6 skills (missing Codex only): > half -> "not in Codex".
  const fiveOfSix = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b', 'opencode-cli': 'b', 'antigravity-cli': 'b' },
    { cannot: { 'codex-cli': 'Codex cannot take it.' } },
    onAll,
  );
  assert.deepEqual(placeTag(fiveOfSix, onAll, sixSkills), { text: 'not in Codex', title: 'Codex cannot take it.' });

  // 4/6 skills (missing Codex and Antigravity): > half -> "not in Codex and Antigravity".
  const fourOfSix = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b', 'opencode-cli': 'b' },
    { cannot: { 'codex-cli': 'Codex cannot take it.', 'antigravity-cli': 'Antigravity cannot take it.' } },
    onAll,
  );
  assert.deepEqual(placeTag(fourOfSix, onAll, sixSkills), { text: 'not in Codex and Antigravity', title: 'Codex cannot take it. Antigravity cannot take it.' });

  // 3/6 skills (exactly half) and 1/2 (exactly half): retain "… only".
  const threeOfSix = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b' },
    { cannot: { 'codex-cli': 'No.', 'opencode-cli': 'No.', 'antigravity-cli': 'No.' } },
    onAll,
  );
  assert.equal(placeTag(threeOfSix, onAll, sixSkills)?.text, 'Claude Code, Copilot CLI and Pi only');
  const oneOfTwo = row({ 'claude-cli': 'b' }, { cannot: { 'codex-cli': 'No.' } }, onAll);
  assert.equal(placeTag(oneOfTwo, onAll, ['claude-cli', 'codex-cli'])?.text, 'Claude Code only');

  // Unread tool or locally switched-off tool alongside a cannot tool is never falsely named under "not in …".
  const withUnread = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b', 'opencode-cli': 'b' },
    { cannot: { 'codex-cli': 'Codex cannot take it.' }, unseen: { 'antigravity-cli': 'Antigravity could not be read.' } },
    onAll,
  );
  assert.equal(placeTag(withUnread, onAll, sixSkills)?.text, 'not in Codex');
  const withSwitchedOff = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b', 'opencode-cli': 'b', 'antigravity-cli': 'b' },
    { cannot: { 'codex-cli': 'Codex cannot take it.' }, switchedOff: ['pi-cli'] },
    onAll,
  );
  assert.equal(placeTag(withSwitchedOff, onAll, sixSkills)?.text, 'not in Codex · switched off in Pi');

  // Preserve unread-tool caution at <= half coverage too: never emit exhaustive "… only" or "in no tool" when a capable tool is unread.
  const twoOfFiveMixed = row(
    { 'claude-cli': 'b', 'copilot-cli': 'b' },
    { cannot: { 'codex-cli': 'Codex cannot take it.' }, unseen: { 'pi-cli': 'Pi could not be read.' }, switchedOff: ['opencode-cli'] },
    onAll,
  );
  assert.equal(placeTag(twoOfFiveMixed, onAll, fiveAgents)?.text, 'not in Codex · switched off in OpenCode');

  const zeroOfFiveUnread = row(
    {},
    { cannot: { 'codex-cli': 'Codex cannot take it.' }, unseen: { 'pi-cli': 'Pi could not be read.' }, switchedOff: ['opencode-cli'] },
    onAll,
  );
  assert.equal(placeTag(zeroOfFiveUnread, onAll, fiveAgents)?.text, 'not in Claude Code, Copilot CLI and Codex · switched off in OpenCode');

  const zeroOfFiveAllCannotOrUnread = row(
    {},
    { cannot: { 'claude-cli': 'No.', 'copilot-cli': 'No.', 'codex-cli': 'No.', 'opencode-cli': 'No.' }, unseen: { 'pi-cli': 'Pi could not be read.' } },
    onAll,
  );
  assert.equal(placeTag(zeroOfFiveAllCannotOrUnread, onAll, fiveAgents)?.text, 'not in Claude Code, Copilot CLI, Codex and OpenCode');
});

test('W13: placeTag emits "On in Claude Code · also read by OpenCode" under strict predicate, keeps truthful tooltip and generic counts elsewhere, and showsPlaceTag drops routine Found under away', () => {
  const skills = sentences(libraryWords.skills);
  const agents = sentences(libraryWords.agents);
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const claudeOnly = item({ on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'claude-cli': 'b' } });
  const baseRow: LibraryRow = {
    key: 'bench-runner', name: 'bench-runner', hashes: { 'claude-cli': 'b' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['claude-cli'] },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.claude/skills/bench-runner/SKILL.md', switchedOff: false, in: 'claude-cli' } },
  };
  const tag = skills.placeTag(baseRow, claudeOnly, six)!;
  assert.equal(tag.text, 'On in Claude Code · also read by OpenCode');
  assert.match(tag.title, /On in Claude Code; OpenCode reads Claude Code’s copy\./);
  assert.equal(tag.title.includes('Kept out of Copilot CLI, Codex, Pi and Antigravity.'), true, tag.title);
  assert.equal(tag.title.includes('OpenCode and Antigravity'), false, 'tooltip must not list OpenCode as kept out or direct to removed switch');
  assert.equal(tag.title.includes('Its switch there'), false, 'tooltip must not refer to removed switch');

  // Two-tool home (Claude Code + OpenCode only, zero exclusions): short status and clean tooltip still apply.
  const twoTools: HarnessId[] = ['claude-cli', 'opencode-cli'];
  const twoIncluded = item({ on: true, except: [], applied: { 'claude-cli': 'b' } });
  const twoTag = skills.placeTag(baseRow, twoIncluded, twoTools)!;
  assert.equal(twoTag.text, 'On in Claude Code · also read by OpenCode');
  assert.equal(twoTag.title, 'On in Claude Code; OpenCode reads Claude Code’s copy.');
  assert.equal(isObservedOpenCodeReader(baseRow, claudeOnly, 'opencode-cli'), true);
  assert.equal(isObservedOpenCodeReader(baseRow, claudeOnly, 'pi-cli'), false, 'suppression helper is explicitly scoped to OpenCode');

  // Preserves independent status clauses (e.g., pluginOff in another tool).
  const withPlugOff = skills.placeTag({ ...baseRow, pluginOff: ['copilot-cli'], fromSource: { link: 'plugin:kit@team' } }, claudeOnly, six)!;
  assert.equal(withPlugOff.text, 'On in Claude Code · also read by OpenCode · turned off in Copilot CLI');

  // Strict negatives must keep generic "in N of M tools":
  // 1) Non-skill (agent):
  assert.match(agents.placeTag(baseRow, claudeOnly, six)!.text, /^in 2 of 6 tools/);
  // 2) Claude Code copy not Central Knot's (not applied):
  const notCk = item({ on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: {} });
  assert.match(skills.placeTag(baseRow, notCk, six)!.text, /^in 2 of 6 tools/);
  // 3) OpenCode has its own copy:
  assert.match(skills.placeTag({ ...baseRow, hashes: { 'claude-cli': 'b', 'opencode-cli': 'x' } }, claudeOnly, six)!.text, /^in 2 of 6 tools/);
  // 4) OpenCode disabled in own settings:
  assert.match(skills.placeTag({ ...baseRow, switchedOff: ['opencode-cli'], loads: { 'opencode-cli': { ...baseRow.loads!['opencode-cli']!, switchedOff: true } } }, claudeOnly, six)!.text, /^in 1 of 6 tools/);
  // 5) OpenCode reads shared folder instead of Claude Code's copy (loads.in absent):
  assert.match(skills.placeTag({ ...baseRow, readsFrom: undefined, loads: { 'opencode-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.agents/skills/bench-runner/SKILL.md', switchedOff: false } } }, claudeOnly, six)!.text, /^in 2 of 6 tools/);
  // 6) Five-tool stillLoadsFlow case (3+ loaders): keeps generic count and truthful tooltip without pointing to OpenCode's removed switch.
  const fiveLoad = item({ on: true, except: ['opencode-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b', 'pi-cli': 'b' } });
  const fiveRow: LibraryRow = { ...baseRow, hashes: { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b', 'pi-cli': 'b' } };
  const fiveTag = skills.placeTag(fiveRow, fiveLoad, six.slice(0, 5))!;
  assert.equal(fiveTag.text, 'in 5 of 5 tools · OpenCode reads Claude Code’s copy');
  assert.equal(fiveTag.title, 'OpenCode reads Claude Code’s copy.');
  const fiveMixed = skills.placeTag(
    { ...baseRow, hashes: { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b' } },
    item({ on: true, except: ['codex-cli', 'opencode-cli'], applied: { 'claude-cli': 'b', 'copilot-cli': 'b', 'pi-cli': 'b' } }),
    six.slice(0, 5),
  )!;
  assert.equal(fiveMixed.text, 'in 4 of 5 tools · OpenCode reads Claude Code’s copy · kept out of Codex');
  assert.equal(fiveMixed.title, 'Kept out of Codex. Its switch there, in the opened row, puts it back. OpenCode reads Claude Code’s copy.');
  const fivePluginTag = skills.placeTag({ ...fiveRow, fromSource: { link: 'plugin:kit@team' } }, fiveLoad, six.slice(0, 5))!;
  assert.equal(fivePluginTag.text, 'in 5 of 5 tools · OpenCode reads Claude Code’s copy');
  assert.equal(fivePluginTag.title, 'OpenCode reads Claude Code’s copy.');
  // 7) Another managed tool is not kept out (e.g. cannot without except) or unread:
  const notAllOut = item({ on: true, except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'claude-cli': 'b' } });
  assert.match(skills.placeTag({ ...baseRow, cannot: { 'copilot-cli': 'Cannot take.' } }, notAllOut, six)!.text, /^in 2 of 6 tools/);
  assert.match(skills.placeTag({ ...baseRow, unseen: { 'codex-cli': 'Unread.' } }, claudeOnly, six)!.text, /^in 2 of 6 tools/);

  // showsPlaceTag drops routine addable Found tag under away, keeping non-addable and cannot warnings.
  const addable = row({ 'copilot-cli': 'a' });
  const unaddable = row({}, { takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } } });
  const blocked = row({ 'copilot-cli': 'a' }, { cannot: { 'codex-cli': 'Read-only.' } });
  assert.equal(showsPlaceTag('away', addable, undefined, tools), false);
  assert.equal(showsPlaceTag('away', unaddable, undefined, tools), true);
  assert.equal(showsPlaceTag('away', blocked, undefined, tools), true);
});

test('takenIn names active and awaiting folder readers from refreshed row facts and falls back for other ways; an opened row’s place tag keeps its count', () => {
  const skills = sentences(libraryWords.skills);
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const activeReader: LibraryRow = { key: 'style-check', readsFrom: { 'opencode-cli': 'claude-cli' }, anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' } };
  assert.equal(skills.said.takenIn('style-check', ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'], six, 'claude-cli', ['opencode-cli'], activeReader),
    'style-check is in Central Knot now, with Claude Code’s copy, and on in Claude Code, Copilot CLI, Codex, Pi and Antigravity; OpenCode reads Claude Code’s copy. The other copies are kept as its versions.');
  const waitingReader: LibraryRow = { key: 'style-check', readBy: { 'claude-cli': ['opencode-cli'] }, anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder, so it gets the skill from there once it is on in Claude Code.' } };
  assert.equal(skills.said.takenIn('style-check', ['copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'], six, undefined, ['opencode-cli'], waitingReader),
    'style-check is in Central Knot now, and on in Copilot CLI, Codex, Pi and Antigravity; OpenCode reads Claude Code’s skills folder once it’s on there.');
  const sharedOther: LibraryRow = { key: 'notes', anotherWay: { 'copilot-cli': 'Copilot CLI also reads a copy at ~/.agents/skills.' } };
  assert.equal(skills.said.takenIn('notes', ['claude-cli'], six, undefined, ['copilot-cli'], sharedOther),
    'notes is in Central Knot now, and on in Claude Code; Copilot CLI has it another way.');

  // Opened row's placeTag keeps "in N of M tools" and full tooltip, omitting the tool list already shown on the lines below.
  const partialRow: LibraryRow = {
    key: 'release-notes', fromSource: { link: 'plugin:release-helper@team' },
    hashes: { 'copilot-cli': 'b' }, pluginOn: ['claude-cli'],
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['copilot-cli'] },
  };
  const partialItem = item({ on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'copilot-cli': 'b' } });
  const closedTag = skills.placeTag(partialRow, partialItem, six, [], false, false)!;
  const openedTag = skills.placeTag(partialRow, partialItem, six, [], false, true)!;
  assert.equal(closedTag.text, 'in 2 of 6 tools · not in Codex, Pi, OpenCode and Antigravity');
  assert.equal(openedTag.text, 'in 2 of 6 tools');
  assert.equal(openedTag.title, closedTag.title);
});

test('W16 last list (Item 4): switchLabel omits below while opened-row statusLine keeps below', () => {
  const offAll = item({ on: false, applied: {} });
  assert.equal(statusLine(row({}, {}, offAll), offAll, tools), 'On puts it in each tool below that can take it.');
  assert.equal(switchLabel(row({}, {}, offAll), offAll, tools), 'reviewer: off, in Central Knot only. Click to put it in each tool that can take it.');
  assert.equal(switchLabel(...withItem({ 'codex-cli': 'x' }, offAll), tools),
    'reviewer: off, in Central Knot and Codex. Click to put it in each tool that can take it; Codex has a copy of its own, which is kept as versions first.');
});

test('W16 last list (Item 5): PLUGIN_FOLLOWS matches In each tool card after Put only in any tool', () => {
  assert.equal(PLUGIN_FOLLOWS, 'Copies placed here follow the plugin’s updates; a change you make to it here makes it your own, no longer the plugin’s.');
  assert.equal(fromSourceWords({ link: 'plugin:release-helper@team' }).tag?.title, PLUGIN_FOLLOWS);
});

test('An Off item’s switch names each tool its On puts it back in, only those that can take it: none that can’t, none whose plugin brings it there', () => {
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const off = (except: string[]) => item({ on: false, except: except as HarnessId[], applied: {} });
  // From release-helper, placed alone in Copilot CLI, kept out of Claude Code, Codex and OpenCode: Copilot CLI, Pi and Antigravity.
  const fromPlugin = off(['claude-cli', 'codex-cli', 'opencode-cli']);
  assert.match(switchLabel(row({}, { fromSource: { link: 'plugin:release-helper@team' }, aloneIn: ['copilot-cli'] }, fromPlugin), fromPlugin, six),
    / Click to put it back in Copilot CLI, Pi and Antigravity\.$/);
  // Not placed alone in Copilot CLI: the plugin brings it there, so On doesn't; Codex can't take it: not named either.
  assert.match(switchLabel(row({}, { fromSource: { link: 'plugin:release-helper@team' } }, fromPlugin), fromPlugin, six), / Click to put it back in Pi and Antigravity\.$/);
  const ownOff = off(['claude-cli']);
  assert.match(switchLabel(row({}, { cannot: { 'codex-cli': 'Codex can’t read it.' } }, ownOff), ownOff, six), / Click to put it back in Copilot CLI, Pi, OpenCode and Antigravity\.$/);
  // One tool, and every tool, as before; the opened row's status line keeps its count.
  const one = off(['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']);
  assert.match(switchLabel(row({}, {}, one), one, six), / Click to put it back in Claude Code\.$/);
  assert.match(switchLabel(row({}, {}, off([])), off([]), six), / Click to put it in each tool that can take it\.$/);
  assert.equal(statusLine(row({}, {}, fromPlugin), fromPlugin, six), 'On puts it back in 3 of 6 tools.');
});

test('A plugin item’s In each tool (?) card: one paragraph for each visible switch route, With plugin where a line shows it, then its notes, each once', () => {
  assert.deepEqual(pluginToolsCard('release-helper', { item: 'release-notes', kind: 'skill', noPlugins: ['Pi', 'OpenCode', 'Antigravity'], alone: true, withPlugin: true }), [
    'Plugin or its items: a ticked box means release-helper is in that tool and on (in Pi, OpenCode and Antigravity: its items are there, following it). Tick installs it or puts its items there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'This skill: the switch puts only release-notes in that tool or takes it out; a copy put in alone follows release-helper’s updates, and a change you make to it there makes it your own.',
    'With plugin: that tool loads it only with the whole plugin.',
  ]);
  // Every tool takes plugins: no parenthesis, and a tick only installs; a Library row's shared sentence leads; notes after, each once.
  assert.deepEqual(pluginToolsCard('tracker', { item: 'jira', kind: 'server', noPlugins: [], alone: true, shared: 'Shared.', switchNotes: ['By name.'], notes: ['Whole.', 'Whole.'] }), [
    'Shared.',
    'Whole plugin: a ticked box means tracker is in that tool and on. Tick installs it there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'This server: the switch puts only jira in that tool or takes it out; a copy put in alone follows tracker’s updates, and a change you make to it there makes it your own.',
    'By name.',
    'Whole.',
  ]);
  // Unlisted one-skill Claude Code plugin: only a whole-plugin switch is visible, no puts-only paragraph.
  assert.deepEqual(pluginToolsCard('lone-tool', { item: 'lone', kind: 'skill', noPlugins: ['Pi'], wholeSwitch: true }), [
    'Plugin or its items: a ticked box means lone-tool is in that tool and on (in Pi: its items are there, following it). Tick installs it or puts its items there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'This skill: the switch turns the whole plugin lone-tool off in that tool.',
  ]);
  // Only own-item switches visible (no Put-only/alone lines): no puts-only paragraph.
  assert.deepEqual(pluginToolsCard('tracker', { item: 'jira', kind: 'server', noPlugins: [], switching: true }), [
    'Whole plugin: a ticked box means tracker is in that tool and on. Tick installs it there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'This server: the switch turns jira on or off in that tool’s own settings; the plugin’s files stay as they are.',
  ]);
  // No visible switch at all (e.g. unlisted multi-skill Claude Code plugin): omit every This <kind> switch paragraph.
  assert.deepEqual(pluginToolsCard('release-helper', { item: 'release-notes', kind: 'skill', noPlugins: [], withPlugin: true }), [
    'Whole plugin: a ticked box means release-helper is in that tool and on. Tick installs it there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'With plugin: that tool loads it only with the whole plugin.',
  ]);
  // Both own-item and whole-plugin switches visible, plus Put-only elsewhere.
  assert.deepEqual(pluginToolsCard('solo-kit', { item: 'solo', kind: 'skill', noPlugins: ['Pi'], switching: true, wholeSwitch: true, alone: true }), [
    'Plugin or its items: a ticked box means solo-kit is in that tool and on (in Pi: its items are there, following it). Tick installs it or puts its items there; untick turns it off there and keeps it installed. Hooks and commands come only with the whole plugin.',
    'This skill, where that tool switches one skill: the switch turns solo on or off in that tool’s own settings; the plugin’s files stay as they are.',
    'This skill, where that tool has no single-skill switch: the switch turns the whole plugin solo-kit off in that tool.',
    'This skill, elsewhere: the switch puts only solo in that tool or takes it out; a copy put in alone follows solo-kit’s updates, and a change you make to it there makes it your own.',
  ]);
});

test('Opened-row middle notes shorten own-copy, readers, waits-for-sync and switched-off, drop Kept out when an Off switch renders, and move found/Off clauses into addLabel and switchLabel', () => {
  const skills = sentences(libraryWords.skills), agents = sentences(libraryWords.agents), servers = sentences(libraryWords.mcp);
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' };
  const onItem = item(), offAll = item({ on: false, applied: {} });
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];

  // 1. TOOL_STATE_WORDS['own-copy'] reads Own copy.
  assert.equal(TOOL_STATE_WORDS['own-copy'], 'Own copy');

  // 2. own-copy on a Library item: short Own copy with its card and ownCopy marker.
  const ownOffRow: LibraryRow = {
    key: 'a11y-check', name: 'a11y-check', hashes: { 'pi-cli': 'x' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: [] },
  };
  assert.deepEqual(skills.detailLine(ownOffRow, offAll, 'pi-cli', 'Pi'), [{
    text: 'Own copy',
    card: 'It is left alone while the skill is off; before it is written over, a copy Central Knot doesn’t have yet is kept as a version.',
    ownCopy: true,
  }]);

  // 3. Kept-out tool on an ordinary Off row drops Kept out from middle; plugin-sourced Off row (no switch) keeps Kept out.
  const offTwo = item({ on: false, except: ['codex-cli', 'pi-cli'], applied: {} });
  assert.deepEqual(skills.detailLine(row({}, {}, offTwo), offTwo, 'codex-cli', 'Codex'), []);
  const pluginOff = row({}, { fromSource: { link: 'plugin:kit@market' } }, offTwo);
  assert.deepEqual(skills.detailLine(pluginOff, offTwo, 'pi-cli', 'Pi'), [{ text: 'Kept out' }]);

  // 4. Readers: Also read by OpenCode with card (including giving sentence when On and reader is wanted; without when reader is kept out).
  const onReaders = row(all, { readsFrom: { 'opencode-cli': 'claude-cli' } }, onItem);
  assert.deepEqual(skills.detailLine(onReaders, onItem, 'claude-cli', 'Claude Code'), [{
    text: 'Also read by OpenCode',
    card: 'OpenCode reads Claude Code’s copy. Turning it off here gives OpenCode its own copy, so OpenCode keeps it.',
    readers: ['opencode-cli'],
  }]);
  const keptOutOc = item({ except: ['opencode-cli'], applied: { 'claude-cli': 'b' } });
  assert.deepEqual(skills.detailLine(row({ 'claude-cli': 'b' }, { readsFrom: { 'opencode-cli': 'claude-cli' } }, keptOutOc), keptOutOc, 'claude-cli', 'Claude Code'), [{
    text: 'Also read by OpenCode',
    card: 'OpenCode reads Claude Code’s copy.',
    readers: ['opencode-cli'],
  }]);

  // 5. Waits-for-sync states (gets-it, edited, deleted-by-hand, leaving): clock + Waits for sync + today's hasLine card.
  const edited = row({ 'claude-cli': 'b', 'copilot-cli': 'c', 'codex-cli': 'b' }, {}, onItem);
  assert.deepEqual(agents.detailLine(edited, onItem, 'copilot-cli', 'Copilot CLI'), [{
    text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(edited, onItem, 'copilot-cli', 'Copilot CLI'),
  }]);
  assert.deepEqual(agents.detailLine(edited, onItem, 'claude-cli', 'Claude Code'), [{
    text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(edited, onItem, 'claude-cli', 'Claude Code'),
  }]);
  const deletedByHand = row({ 'copilot-cli': 'b', 'codex-cli': 'b' }, {}, onItem);
  assert.deepEqual(agents.detailLine(deletedByHand, onItem, 'claude-cli', 'Claude Code'), [{
    text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(deletedByHand, onItem, 'claude-cli', 'Claude Code'),
  }]);
  assert.deepEqual(agents.detailLine(deletedByHand, onItem, 'copilot-cli', 'Copilot CLI'), [{
    text: 'Waits for sync', icon: 'clock', card: agents.harnessLine(deletedByHand, onItem, 'copilot-cli', 'Copilot CLI'),
  }]);

  // 6. switched-off: beside Let it load (canClear=true) -> Off in its settings with card omitting old button instruction while keeping own-settings alternative; without Let it load -> empty (Switched off quiet word carries it).
  assert.deepEqual(servers.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', ['tools'], true), [{
    text: 'Off in its settings',
    card: 'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Use Let it load here, or turn it back on in Copilot CLI’s own settings. Copilot CLI keeps its own “tools” setting.',
  }]);
  assert.deepEqual(servers.detailLine(row(all, { switchedOff: ['codex-cli'] }, onItem), onItem, 'codex-cli', 'Codex'), []);
  assert.deepEqual(skills.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', [], true), [{
    text: 'Off in its settings',
  }]);

  // 7. addLabel: found item with copies that differ + rule on, and plain found item with cannot (no "(see below)").
  const diffFound = row({ 'claude-cli': 'a', 'codex-cli': 'x' });
  assert.equal(addLabel(diffFound, undefined, tools, undefined, true),
    'Not in Central Knot · in Claude Code and Codex, with different copies. Its copies differ. Choose which one to add. Add reviewer to Central Knot and put it in every tool.');
  const cannotFound = row({ 'claude-cli': 'a' }, { cannot: { 'codex-cli': 'Codex can’t take it.' } });
  assert.equal(addLabel(cannotFound, undefined, tools, undefined, true),
    'Not in Central Knot · in Claude Code. Central Knot adds it automatically when sync runs. Add reviewer to Central Knot and put it in Copilot CLI; Codex can’t take it.');

  // 8. switchLabel: a11y-check names Pi's own copy, and Off rows with outside readers or kept-out own copies name them too.
  assert.equal(switchLabel(ownOffRow, offAll, six),
    'a11y-check: off, in Central Knot and Pi. Click to put it in each tool that can take it; Pi has a copy of its own, which is kept as versions first.');
  const offWithReader: LibraryRow = {
    key: 'a11y-check', name: 'a11y-check',
    anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' },
    loads: { 'opencode-cli': { in: 'claude-cli', folder: 'a11y-check', name: 'a11y-check', skillFile: '/home/.claude/skills/a11y-check/SKILL.md', switchedOff: false } },
  };
  assert.equal(switchLabel(offWithReader, offAll, six),
    'a11y-check: off, in Central Knot and OpenCode. OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s. Click to put it in each tool that can take it.');
  const offKeptOutOwn = item({ on: false, except: ['pi-cli'], applied: {} });
  assert.equal(switchLabel(ownOffRow, offKeptOutOwn, six),
    'a11y-check: off, in Central Knot and Pi. Click to put it back in Claude Code, Copilot CLI, Codex, OpenCode and Antigravity. Pi has a copy of its own.');
});

test('Copilot CLI MCP Off-in-settings card uses grammatical Let it load sentence without an orphaned Or', () => {
  const servers = sentences(libraryWords.mcp);
  const all = { 'claude-cli': 'b', 'copilot-cli': 'b', 'codex-cli': 'b' }, onItem = item();
  const [part] = servers.detailLine(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', ['tools'], true);
  assert.equal(part?.text, 'Off in its settings');
  assert.equal(part?.card,
    'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Use Let it load here, or turn it back on in Copilot CLI’s own settings. Copilot CLI keeps its own “tools” setting.');
  assert.doesNotMatch(part?.card ?? '', /\. Or turn it back on/);
  // Without canClear, quietState carries Switched off with the plain own-settings sentence.
  const quiet = servers.quietState(row(all, { switchedOff: ['copilot-cli'] }, onItem), onItem, 'copilot-cli', 'Copilot CLI', [], false);
  assert.equal(quiet?.card,
    'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Turn it back on in Copilot CLI’s own settings.');
});

test('Found rows drop repeated No copy middle filler and move Has it to quietState when switch place renders', () => {
  const skills = sentences(libraryWords.skills), agents = sentences(libraryWords.agents);
  const foundSkill = row({ 'claude-cli': 'a' });
  // Absent tools on a found row stay quiet in detailLine & quietState, while closed-row harnessLine keeps the full tooltip.
  assert.deepEqual(skills.detailLine(foundSkill, undefined, 'codex-cli', 'Codex'), []);
  assert.equal(skills.quietState(foundSkill, undefined, 'codex-cli', 'Codex'), undefined);
  assert.equal(skills.harnessLine(foundSkill, undefined, 'codex-cli', 'Codex'), 'No copy. Adding it puts it here.');
  // Present tool on a found row moves Has it into quietState (no card unless anotherWay coexists) and empties the middle.
  assert.deepEqual(skills.detailLine(foundSkill, undefined, 'claude-cli', 'Claude Code'), []);
  assert.deepEqual(skills.quietState(foundSkill, undefined, 'claude-cli', 'Claude Code'), { kind: 'own-copy', word: 'Has it' });
  assert.equal(skills.harnessLine(foundSkill, undefined, 'claude-cli', 'Claude Code'), 'Has it.');
  // Found agent in Pi keeps As a skill (?) in the middle while Has it moves to quietState (or stays in detailLine if hasSwitchPlace=false).
  const foundPiAgent: LibraryRow = { key: 'reviewer', hashes: { 'pi-cli': 'x' } };
  assert.deepEqual(agents.detailLine(foundPiAgent, undefined, 'pi-cli', 'Pi').map(p => p.text), ['As a skill']);
  assert.deepEqual(agents.quietState(foundPiAgent, undefined, 'pi-cli', 'Pi'), { kind: 'own-copy', word: 'Has it' });
  assert.deepEqual(agents.detailLine(foundPiAgent, undefined, 'pi-cli', 'Pi', [], false, false).map(p => p.text), ['Has it.', 'As a skill']);
  // Found copy that also has anotherWay keeps its both-ways card on Has it.
  const bothWaysFound: LibraryRow = { key: 'notes', hashes: { 'codex-cli': 'x' }, anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s.' } };
  assert.deepEqual(skills.quietState(bothWaysFound, undefined, 'codex-cli', 'Codex'), {
    kind: 'own-copy', word: 'Has it',
    card: 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s. It also has a folder of its own, which Central Knot leaves alone: it has it both ways.',
  });
  // Prospective reader on a found row still explains that it gets it from Claude Code once added.
  assert.deepEqual(skills.detailLine(row({ 'codex-cli': 'a' }, { anotherWay: { 'opencode-cli': 'Any wording.' }, readBy: { 'claude-cli': ['opencode-cli'] } }), undefined, 'opencode-cli', 'OpenCode'),
    [{ text: 'Gets it from Claude Code’s skills folder once it is on there.' }]);
});

test('drawsLibrarySwitch is exported from libraryrow.ts and encodes one shared switch-visibility rule', () => {
  const onItem = item();
  const keptOutOwn = item({ except: ['pi-cli'], applied: { 'claude-cli': 'b' } });
  const observedOc = row({ 'claude-cli': 'b' }, {
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'notes', name: 'notes', skillFile: '/home/.claude/skills/notes/SKILL.md', in: 'claude-cli', switchedOff: false } },
  }, onItem);
  const ocOut = item({ except: ['opencode-cli'], applied: { 'claude-cli': 'b' } });
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'b' }, {}, onItem), onItem, 'claude-cli'), true, 'normal switch draws');
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'b' }, {}, onItem), onItem, 'claude-cli', false), false, 'hasSwitchPlace=false suppresses switch');
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'a' }), undefined, 'claude-cli'), false, 'found item draws no switch');
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'b', 'pi-cli': 'x' }, {}, keptOutOwn), keptOutOwn, 'pi-cli'), true, 'kept-out own-copy still draws switch');
  assert.equal(drawsLibrarySwitch(observedOc, ocOut, 'opencode-cli'), false, 'observed OpenCode reader hides switch');
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'b' }, { cannot: { 'codex-cli': 'No.' } }, onItem), onItem, 'codex-cli'), false, 'cannot hides switch');
  assert.equal(drawsLibrarySwitch(row({ 'claude-cli': 'b' }, { switchedOff: ['codex-cli'] }, onItem), onItem, 'codex-cli'), false, 'switched-off hides switch');
});

test('placeTag compact mode shortens partial On rows to in M of N tools while keeping full tooltip, strict Claude/OpenCode wording, and off/warn suffixes', () => {
  const skills = sentences(libraryWords.skills);
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  // Taken-apart sibling: Claude Code + OpenCode reader, plugin holds Copilot CLI & Codex (not in item.except).
  const takenApartItem = item({ on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'claude-cli': 'b' } });
  const takenApartRow: LibraryRow = {
    key: 'changelog-check', name: 'changelog-check', hashes: { 'claude-cli': 'b' },
    fromSource: { link: 'plugin:release-helper@ck-test-market' },
    getsWithPlugin: ['copilot-cli', 'codex-cli'],
    cannot: { 'copilot-cli': 'Copilot CLI gets it with release-helper.', 'codex-cli': 'Codex gets it with release-helper.' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'changelog-check', name: 'changelog-check', skillFile: '~/.claude/skills/changelog-check/SKILL.md', switchedOff: false, in: 'claude-cli' } },
  };
  const compact = skills.placeTag(takenApartRow, takenApartItem, six, [], false, false, true)!;
  assert.equal(compact.text, 'in 2 of 6 tools');
  assert.match(compact.title, /Not in Copilot CLI, Codex, Pi and Antigravity\./);
  assert.match(compact.title, /OpenCode reads Claude Code’s copy\./);
  // Default (non-compact) remains unchanged.
  assert.equal(skills.placeTag(takenApartRow, takenApartItem, six)!.text, 'in 2 of 6 tools · OpenCode reads Claude Code’s copy · not in Copilot CLI, Codex, Pi and Antigravity');
  // Strict Claude + OpenCode qualification keeps its dedicated wording even in compact mode.
  const strictItem = item({ on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'claude-cli': 'b' } });
  const strictRow: LibraryRow = {
    key: 'bench-runner', name: 'bench-runner', hashes: { 'claude-cli': 'b' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '~/.claude/skills/bench-runner/SKILL.md', switchedOff: false, in: 'claude-cli' } },
  };
  assert.equal(skills.placeTag(strictRow, strictItem, six, [], false, false, true)!.text, 'On in Claude Code · also read by OpenCode');
  // Meaningful suffixes (pluginOff, switchedOff) and found warnings survive compact mode.
  assert.equal(skills.placeTag({ ...takenApartRow, switchedOff: ['antigravity-cli'] }, takenApartItem, six, [], false, false, true)!.text, 'in 2 of 6 tools · switched off in Antigravity');
  assert.equal(skills.placeTag({ key: 'bad', hashes: {} }, undefined, six, [], false, false, true)!.warn, true);
});

test('placeTag compact mode on user-owned server and skill rows carries own-copy and another-way explanations into hover title', () => {
  const five = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const servers = sentences(libraryWords.mcp), skills = sentences(libraryWords.skills);
  const present = (hashes: Record<string, string>) => Object.fromEntries(Object.entries(hashes).map(([tool, hash]) => [tool, { is: 'present', hash, at: 0 }])) as Copies;

  // 1. Server tracker fixture (Pi has Central Knot's copy, 4 kept-out tools run their own copies).
  const his = Object.fromEntries(five.map(tool => [tool, 'his'])), takenIn = { ...his, 'pi-cli': 'kit' };
  const tracker = { ...newItem('tracker', 'tracker'), on: true, hash: 'kit', except: five.filter(tool => tool !== 'pi-cli') as HarnessId[], applied: { 'pi-cli': 'kit' } };
  const trackerRow: LibraryRow = { key: 'tracker', name: 'tracker', hashes: takenIn, plan: plan(tracker, present(takenIn)) };
  const trackerCompact = servers.placeTag(trackerRow, tracker, five, [], false, false, true)!;
  assert.equal(trackerCompact.text, 'in 5 of 5 tools');
  assert.equal(trackerCompact.title, 'Kept out of Claude Code, Copilot CLI, Codex and OpenCode. Claude Code, Copilot CLI, Codex and OpenCode run their own copies. Its switch there, in the opened row, puts it back.');
  // Non-compact keeps visible own-copy clause and original tooltip unchanged.
  assert.equal(servers.placeTag(trackerRow, tracker, five)!.title, 'Kept out of Claude Code, Copilot CLI, Codex and OpenCode. Its switch there, in the opened row, puts it back.');

  // 2. Skill triage fixture (3 kept-out tools run own copies + OpenCode has it another way).
  const at = (tool: string, inTool: HarnessId) => ({ folder: 'triage', name: 'triage', skillFile: `~/${tool}/triage/SKILL.md`, switchedOff: false, in: inTool });
  const triageHashes = { 'claude-cli': 'his', 'copilot-cli': 'his', 'codex-cli': 'his', 'pi-cli': 'kit' };
  const triage = { ...newItem('triage', 'triage'), on: true, hash: 'kit', except: five.filter(tool => tool !== 'pi-cli') as HarnessId[], applied: { 'pi-cli': 'kit' } };
  const triageRow: LibraryRow = {
    key: 'triage', name: 'triage', hashes: triageHashes, plan: plan(triage, present(triageHashes)),
    anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' },
    loads: { 'claude-cli': at('claude', 'claude-cli'), 'copilot-cli': at('copilot', 'copilot-cli'), 'codex-cli': at('codex', 'codex-cli'), 'pi-cli': at('pi', 'pi-cli'), 'opencode-cli': at('claude', 'claude-cli') },
  };
  const triageCompact = skills.placeTag(triageRow, triage, five, [], false, false, true)!;
  assert.equal(triageCompact.text, 'in 5 of 5 tools');
  assert.equal(triageCompact.title, 'Kept out of Claude Code, Copilot CLI, Codex and OpenCode. Claude Code, Copilot CLI and Codex run their own copies. OpenCode has it another way. Its switch there, in the opened row, puts it back.');

  // Observed OpenCode reader (readsFrom set) uses readerNote instead of duplicating "OpenCode has it another way."
  const triageObserved = skills.placeTag({ ...triageRow, readsFrom: { 'opencode-cli': 'claude-cli' } }, triage, five, [], false, false, true)!;
  assert.equal(triageObserved.text, 'in 5 of 5 tools');
  assert.equal(triageObserved.title, 'Kept out of Claude Code, Copilot CLI and Codex. Claude Code, Copilot CLI and Codex run their own copies. Its switch there, in the opened row, puts it back. OpenCode reads Claude Code’s copy.');

  // 3. Skill notes fixture (kept out of OpenCode alone, which has it another way without readsFrom).
  const three = ['claude-cli', 'codex-cli', 'opencode-cli'];
  const notes = { ...newItem('notes', 'notes'), on: true, hash: 'a', except: ['opencode-cli'] as HarnessId[], applied: { 'claude-cli': 'a', 'codex-cli': 'a' } };
  const notesHashes = { 'claude-cli': 'a', 'codex-cli': 'a' };
  const notesRow: LibraryRow = {
    key: 'notes', name: 'notes', hashes: notesHashes, plan: plan(notes, present(notesHashes)),
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    loads: { 'opencode-cli': { folder: 'notes', name: 'notes', skillFile: '~/.claude/skills/notes/SKILL.md', switchedOff: false, in: 'claude-cli' } },
  };
  const notesCompact = skills.placeTag(notesRow, notes, three, [], false, false, true)!;
  assert.equal(notesCompact.text, 'in 3 of 3 tools');
  assert.equal(notesCompact.title, 'Kept out of OpenCode. OpenCode has it another way. Its switch there, in the opened row, puts it back.');
});
