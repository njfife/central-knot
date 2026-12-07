// History's entries about agents, as worked examples on plain values (src/historyactions.ts): what each entry says, the
// action it offers for the agent as the library holds it now, and when it offers none. The same on real files, with the
// click each action runs: tests/agents.test.ts and tests/agentswalk.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canUndoBatch, choiceUndoWords, doneWords, reversedWords, entriesNow, entryKind, everythingAction, everythingDone, everythingPlan, everythingSentence, libraryAction, libraryEntry, librarySentence, overClause, restorePlan, restoresAddition, stillAdded, undoesAddition, undoneAddedWords, versionChoices, whoseVersion, type ItemNow } from '../src/historyactions.ts';
import { libraryWords } from '../src/libraryrow.ts';
import { newItem, type LibraryItem } from '../src/library.ts';
import type { HarnessId, HistoryEvent, HomeView, LibraryFacts } from '../src/types.ts';
import { toolNames } from '../src/words.ts';

const tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
const at = '2026-11-08T09:20:00.000Z';
/** "reviewer", On at version 'b' (edited in Codex), with the earlier 'a' and a copy that gave way, 'x'. */
const item = (changes: Partial<LibraryItem> = {}): LibraryItem => ({ ...newItem('reviewer', 'reviewer'), on: true, hash: 'b', versions: [
  { hash: 'b', at, from: { how: 'edited', harness: 'codex-cli' } }, { hash: 'x', at, from: { how: 'was-in', harness: 'copilot-cli' } }, { hash: 'a', at, from: { how: 'found', harness: 'claude-cli' } }], ...changes });
const entry = (fields: Partial<HistoryEvent>): HistoryEvent => ({ id: 'e', at, key: 'agent:reviewer', item: 'reviewer', kind: 'edit', losers: [], orderProved: true, ...fields });
/** Nothing waits in the tools: no copy holds an edit not taken in, and these three are managed (historyactions.ts ItemNow). */
const settled: ItemNow = { managed: tools as HarnessId[], pending: [] };
const offered = (event: HistoryEvent, agent: LibraryItem | undefined) => { const action = libraryAction(event, agent, settled); return action && [action.label, action.change]; };
const asIs = { key: 'reviewer', on: true, except: [] };

test('An Off entry offers Turn it on while the agent is Off, and nothing once it is On again', () => {
  const off = entry({ kind: 'off', cause: 'switch', losers: [{ tool: 'claude-cli', hash: 'b' }, { tool: 'codex-cli', hash: 'b' }] });
  assert.equal(librarySentence(off, libraryWords.agents, tools)?.text, 'Turned off and removed from Claude Code and Codex. Central Knot keeps it.');
  assert.deepEqual(offered(off, item({ on: false })), ['Turn it on', { ...asIs, on: true }]);
  assert.equal(offered(off, item()), undefined);
});

test('A copy deleted by hand says where, and its entry turns the agent on again', () => {
  const byHand = entry({ kind: 'off', cause: 'deleted-by-hand', winner: { tool: 'copilot-cli', hash: 'b' }, losers: [{ tool: 'claude-cli', hash: 'b' }] });
  assert.equal(librarySentence(byHand, libraryWords.agents, tools)?.text, 'Its copy was deleted in Copilot CLI, so it was turned off and removed from Claude Code. Central Knot keeps it.');
  assert.deepEqual(offered(byHand, item({ on: false }))?.[0], 'Turn it on');
});

test('An On entry offers Turn it off while the agent is On; a found agent taken in says where it was found, and one Pull brought says so', () => {
  const on = entry({ kind: 'on', cause: 'switch', losers: tools.map(tool => ({ tool: tool as 'claude-cli', hash: 'b' })) });
  assert.equal(librarySentence(on, libraryWords.agents, tools)?.text, 'Turned on in all 3 tools.');
  assert.deepEqual(offered(on, item()), ['Turn it off', { ...asIs, on: false }]);
  assert.equal(offered(on, item({ on: false })), undefined);
  const takenIn = entry({ kind: 'on', cause: 'found', winner: { tool: 'claude-cli', hash: 'a' }, losers: [{ tool: 'codex-cli', hash: '' }] });
  assert.equal(librarySentence(takenIn, libraryWords.agents, tools)?.text, 'Found in Claude Code and taken into Central Knot; put in Codex.');
  const pulled = entry({ kind: 'on', cause: 'pulled', via: 'repo', losers: tools.map(tool => ({ tool: tool as 'claude-cli', hash: '' })) });
  assert.equal(librarySentence(pulled, libraryWords.agents, tools)?.text, 'Pulled from the Git repo into Central Knot; put in all 3 tools.');
  assert.deepEqual(offered(pulled, item())?.[0], 'Turn it off');
});

test('One harness’s switch: its entry turns that harness on or off again, while that would change something', () => {
  const out = entry({ kind: 'off', only: 'codex-cli', losers: [{ tool: 'codex-cli', hash: 'b' }] });
  assert.equal(librarySentence(out, libraryWords.agents, tools)?.text, 'Kept out of Codex; its copy there was removed. Central Knot keeps it.');
  assert.deepEqual(offered(out, item({ except: ['codex-cli', 'copilot-cli'] })), ['Turn it on in Codex', { ...asIs, except: ['copilot-cli'] }]);
  assert.equal(offered(out, item()), undefined, 'it is in Codex again');
  assert.equal(offered(out, item({ on: false, except: ['codex-cli'] })), undefined, 'the whole agent is off: its row’s switch comes first');
  const back = entry({ kind: 'on', only: 'codex-cli', losers: [{ tool: 'codex-cli', hash: 'b' }] });
  assert.equal(librarySentence(back, libraryWords.agents, tools)?.text, 'Turned on in Codex.');
  assert.deepEqual(offered(back, item()), ['Turn it off in Codex', { ...asIs, except: ['codex-cli'] }]);
  assert.equal(offered(back, item({ except: ['codex-cli'] })), undefined);
});

test('Several harnesses’ keep-outs changed at once while the agent stays On (a profile switch’s Undo): one entry names each, and its Undo puts them all back while they are as it left them', () => {
  const both = entry({ kind: 'off', cause: 'switch', exceptOnly: true, wasExcept: ['codex-cli'], nowExcept: ['copilot-cli', 'pi-cli'], losers: [{ tool: 'copilot-cli', hash: 'b' }] });
  assert.equal(librarySentence(both, libraryWords.agents, tools)?.text, 'Kept out of Copilot CLI and Pi; back in Codex.');
  assert.deepEqual(offered(both, item({ except: ['pi-cli', 'copilot-cli'] })), ['Undo', { ...asIs, except: ['codex-cli'] }]);
  assert.equal(offered(both, item({ except: ['pi-cli'] })), undefined, 'changed since: nothing to put back');
  const back = entry({ kind: 'on', cause: 'switch', exceptOnly: true, wasExcept: ['copilot-cli', 'codex-cli'], nowExcept: [], losers: [] });
  assert.equal(librarySentence(back, libraryWords.agents, tools)?.text, 'Back in Copilot CLI and Codex.');
  assert.deepEqual(offered(back, item()), ['Undo', { ...asIs, except: ['copilot-cli', 'codex-cli'] }]);
});

test('A content change offers Undo: the version from before it made current, unless it is current already or no longer a version', () => {
  const edit = entry({ kind: 'edit', winner: { tool: 'codex-cli', hash: 'b' }, previous: 'a', losers: [{ tool: 'claude-cli', hash: 'a' }] });
  assert.equal(librarySentence(edit, libraryWords.agents, tools)?.text, 'Edited in Codex; that became the current version, in Claude Code too.');
  // What made it is the entry's cause alone: Pull's own entries say so, with or without a new version.
  const pulled = entry({ kind: 'edit', cause: 'pulled', previous: 'a', version: 'b', losers: [{ tool: 'claude-cli', hash: 'a' }] });
  assert.equal(librarySentence(pulled, libraryWords.agents, tools)?.text, 'Pulled from the Git repo; that became the current version, in Claude Code.');
  assert.match(librarySentence({ ...pulled, previous: undefined, losers: [] }, libraryWords.agents, tools)!.text, /^Pulled from the Git repo: Claude Code’s own settings for it/);
  assert.equal(librarySentence(entry({ kind: 'deleted', cause: 'pulled', losers: [] }), libraryWords.agents, tools)?.text, 'Removed in the Git repo, so Pull deleted it from Central Knot. History keeps it.');
  assert.deepEqual(offered(edit, item()), ['Undo', { ...asIs, version: 'a' }]);
  assert.equal(offered(edit, item({ hash: 'a' })), undefined, 'the earlier version is current already');
  assert.equal(offered({ ...edit, previous: 'gone' }, item()), undefined, 'not a version of this agent');
  assert.deepEqual(offered(edit, item({ on: false }))?.[1], { key: 'reviewer', on: false, except: [], version: 'a' }, 'an Off agent’s version changes too; it stays off');
  // Once later changes came, an older entry's action says what it does: it doesn't roll back everything after it.
  const older = libraryAction(edit, item({ hash: 'x' }), settled);
  assert.deepEqual([older?.label, older?.help, older?.change], [
    'Use the version before this',
    'Make the version from before this change current again, in every tool it is on in. Its later changes stay as versions; nothing else changes.',
    { ...asIs, version: 'a' },
  ]);
  assert.equal(libraryAction(edit, item(), settled)?.help, 'Make the version from before this change current again, in every tool it is on in');
  assert.equal(libraryAction(edit, item({ on: false, hash: 'x' }), settled)?.help, 'Make the version from before this change current again. Its later changes stay as versions; nothing else changes.');
  const current = entry({ kind: 'current', version: 'a', previous: 'b', losers: [{ tool: 'claude-cli', hash: 'b' }] });
  // Named via whoseVersion when the kept version names a tool, and as theVersion when it names none; shared minute keeps seconds.
  assert.match(librarySentence(current, libraryWords.agents, tools, item({ hash: 'a' }))!.text, /^Claude Code’s version \(.*\d:\d\d:\d\d.*\) was made current, in Claude Code\.$/);
  const pulledItem = item({ hash: 'p', versions: [{ hash: 'p', at, from: { how: 'pulled' } }, ...item().versions] });
  assert.match(librarySentence({ ...current, version: 'p' }, libraryWords.agents, tools, pulledItem)!.text, /^The version pulled from the Git repo \(.*\d:\d\d:\d\d.*\) was made current, in Claude Code\.$/);
  // An entry that undid another (that one's undoneBy names it) reads as an Undo, so the two never read alike.
  assert.match(librarySentence(current, libraryWords.agents, tools, item({ hash: 'a' }), true)!.text, /^The version from .*\d:\d\d:\d\d.* is current again, in Claude Code\.$/);
  assert.deepEqual(offered(current, item({ hash: 'a' }))?.[1], { ...asIs, version: 'b' });
});

test('Competing edits and a choice among found copies offer each copy that gave way, while its version is not the current one', () => {
  const conflict = entry({ kind: 'conflict', winner: { tool: 'codex-cli', hash: 'b' }, previous: 'a', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'claude-cli', hash: 'a' }] });
  assert.equal(librarySentence(conflict, libraryWords.agents, tools)?.text, 'Codex’s edit was the latest, so it became the current version. Copilot CLI’s is kept as a version.');
  // Where no time decided (an entry stored by the engine before the library holds the same false where its tool order did):
  assert.equal(librarySentence({ ...conflict, orderProved: false }, libraryWords.agents, tools)?.text, 'Codex’s edit became the current version, though the times can’t tell which edit came last. Copilot CLI’s is kept as a version.');
  assert.deepEqual(versionChoices(conflict, item()), [{ tool: 'copilot-cli', tools: ['copilot-cli'], hash: 'x' }]);
  const shared = { ...conflict, losers: [{ tool: 'copilot-cli' as const, hash: 'x' }, { tool: 'pi-cli' as const, hash: 'x' }] };
  assert.deepEqual(versionChoices(shared, item()), [{ tool: 'copilot-cli', tools: ['copilot-cli', 'pi-cli'], hash: 'x' }]);
  assert.deepEqual([whoseVersion(['copilot-cli', 'pi-cli']), overClause(['claude-cli']), overClause(['copilot-cli', 'pi-cli'])], [
    'Copilot CLI and Pi’s version',
    'Claude Code’s own copy was written over and kept as a version.',
    'Copilot CLI and Pi’s own copies were written over and kept as a version.',
  ]);
  assert.deepEqual(libraryAction(conflict, item(), settled, 'x')?.change, { ...asIs, version: 'x' });
  assert.deepEqual(versionChoices(conflict, item({ hash: 'x' })), [], 'that copy’s version is current now');
  assert.equal(libraryAction(conflict, item(), settled, 'a'), undefined, 'only a copy the entry offers');
  const chosen = entry({ kind: 'chosen', winner: { tool: 'codex-cli', hash: 'b' }, losers: [{ tool: 'copilot-cli', hash: 'x' }], tookFrom: [{ tool: 'codex-cli', hash: 'b' }, { tool: 'copilot-cli', hash: 'x' }] });
  assert.equal(librarySentence(chosen, libraryWords.agents, tools)?.text, 'You chose Codex’s copy; Copilot CLI’s is kept as a version.');
  assert.deepEqual(versionChoices(chosen, item()), [{ tool: 'copilot-cli', tools: ['copilot-cli'], hash: 'x' }]);
  // While the item is as the choice left it, its Undo takes it out again and gives each tool its own copy back.
  assert.deepEqual(offered(chosen, item()), ['Undo', { ...asIs, deleted: true, giveBack: { 'codex-cli': 'b', 'copilot-cli': 'x' } }]);
  assert.equal(offered(chosen, item({ hash: 'x' })), undefined, 'not once it has moved on');
});

test('A conflict with three or more losing tools formats them through options.tools without formatting unused event.losers', () => {
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const multi = entry({
    kind: 'conflict',
    winner: { tool: 'codex-cli', hash: 'b' },
    previous: 'a',
    losers: [
      { tool: 'claude-cli', hash: 'a' },
      { tool: 'copilot-cli', hash: 'x' },
      { tool: 'pi-cli', hash: 'y' },
      { tool: 'opencode-cli', hash: 'z' },
    ],
  });
  const calls: string[][] = [];
  const formatted = librarySentence(multi, libraryWords.agents, six, undefined, false, {
    row: true,
    tools: (touched, inHome) => {
      calls.push(touched);
      return `[${touched.length}/${inHome.length}]`;
    },
  });
  assert.deepEqual(calls, [['copilot-cli', 'pi-cli', 'opencode-cli']]);
  assert.equal(formatted?.text, 'Codex’s edit was the latest, so it became the current version. Edits from [3/6] are kept as versions.');
  assert.equal(librarySentence(multi, libraryWords.agents, six)?.text,
    'Codex’s edit was the latest, so it became the current version. Edits from Copilot CLI, Pi and OpenCode are kept as versions.');
  // When the row offers one or more version choices (options.choices), conflict and chosen drop their kept-versions clause; kept-edit and on keep theirs.
  const oneConflict = entry({ kind: 'conflict', winner: { tool: 'codex-cli', hash: 'b' }, previous: 'a', losers: [{ tool: 'pi-cli', hash: 'y' }] });
  const twoChosen = entry({ kind: 'chosen', winner: { tool: 'codex-cli', hash: 'b' }, losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] });
  const keptEdit = entry({ kind: 'kept-edit', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] });
  const onOver = entry({ kind: 'on', cause: 'switch', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }], tookFrom: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] });
  const onOnlyOver = entry({ kind: 'on', cause: 'switch', only: 'pi-cli', losers: [{ tool: 'pi-cli', hash: 'y' }], tookFrom: [{ tool: 'pi-cli', hash: 'y' }] });
  assert.equal(librarySentence(multi, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    'Codex’s edit was the latest, so it became the current version.');
  assert.equal(librarySentence(oneConflict, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    'Codex’s edit was the latest, so it became the current version.');
  assert.equal(librarySentence(oneConflict, libraryWords.agents, six, undefined, false, { row: true })?.text,
    'Codex’s edit was the latest, so it became the current version. Pi’s is kept as a version.');
  assert.equal(librarySentence(twoChosen, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    'You chose Codex’s copy.');
  assert.equal(librarySentence(keptEdit, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    librarySentence(keptEdit, libraryWords.agents, six, undefined, false, { row: true })?.text);
  assert.equal(librarySentence(onOver, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    'Turned on in Copilot CLI and Pi. Copilot CLI and Pi’s own copies were written over and kept as a version.');
  assert.equal(librarySentence(onOver, libraryWords.agents, six, undefined, false, { row: true })?.text,
    'Turned on in Copilot CLI and Pi. Copilot CLI and Pi’s own copies were written over and kept as a version.');
  assert.equal(librarySentence(onOnlyOver, libraryWords.agents, six, undefined, false, { row: true, choices: true })?.text,
    'Turned on in Pi. Pi’s own copy was written over and kept as a version.');
  assert.equal(librarySentence(onOnlyOver, libraryWords.agents, six, undefined, false, { row: true })?.text,
    'Turned on in Pi. Pi’s own copy was written over and kept as a version.');
});

test('A library conflict with no losing tools recorded reads its prefix alone without calling options.tools', () => {
  const noLosers = entry({ kind: 'conflict', winner: { tool: 'codex-cli', hash: 'b' }, previous: 'a', losers: [{ tool: 'claude-cli', hash: 'a' }] });
  const calls: string[][] = [];
  const opts = { row: true, tools: (touched: string[]) => { calls.push(touched); return 'UNEXPECTED'; } };
  assert.equal(librarySentence(noLosers, libraryWords.agents, tools, undefined, false, opts)?.text,
    'Codex’s edit was the latest, so it became the current version.');
  assert.equal(librarySentence({ ...noLosers, losers: [], orderProved: false }, libraryWords.agents, tools, undefined, false, opts)?.text,
    'Codex’s edit became the current version, though the times can’t tell which edit came last.');
  assert.deepEqual(calls, []);
});

test('A deletion offers Restore while the agent is deleted; every other entry of a deleted agent offers nothing', () => {
  const deleted = entry({ kind: 'deleted', losers: tools.map(tool => ({ tool: tool as 'claude-cli', hash: 'b' })) });
  const gone = item({ deleted: { at } });
  assert.equal(librarySentence(deleted, libraryWords.agents, tools)?.text, 'Deleted from Central Knot and removed from all 3 tools. History keeps it.');
  assert.equal(librarySentence(deleted, libraryWords.agents, tools, undefined, false, { row: true })?.text, 'Deleted from Central Knot and removed from all 3 tools.');
  const gaveBackDel = entry({ kind: 'deleted', losers: [{ tool: 'codex-cli', hash: 'b' }], gaveBack: ['claude-cli'] });
  assert.equal(librarySentence(gaveBackDel, libraryWords.agents, tools, undefined, false, { row: true })?.text, 'Taken out of Central Knot again and removed from Codex; Claude Code keeps its own copy, as before.');
  assert.deepEqual(offered(deleted, gone), ['Restore', { ...asIs, deleted: false }]);
  assert.equal(offered(deleted, item()), undefined, 'it is back already');
  assert.equal(offered(entry({ kind: 'edit', previous: 'a' }), gone), undefined);
  assert.deepEqual(versionChoices(entry({ kind: 'chosen', losers: [{ tool: 'copilot-cli', hash: 'x' }] }), gone), []);
  assert.equal(librarySentence(entry({ kind: 'restored' }), libraryWords.agents, tools)?.text, 'Restored to Central Knot.');
  // Over newer copies of that name, which were kept as versions before the write.
  const over = entry({ kind: 'restored', losers: [{ tool: 'claude-cli', hash: 'n' }, { tool: 'codex-cli', hash: 'm' }, { tool: 'copilot-cli', hash: '' }] });
  assert.equal(librarySentence(over, libraryWords.agents, tools)?.text, 'Restored to Central Knot and put back in all 3 tools. Your newer copies of reviewer in Claude Code and Codex are kept as versions.');
});

test('An entry whose action was used offers nothing, and its row says what became of it', () => {
  assert.equal(offered(entry({ kind: 'off', undoneBy: 'later' }), item({ on: false })), undefined);
  // Reversed from History, by its own action: Restored for a deletion, Undone for every other entry, a switch's too.
  assert.deepEqual(['off', 'on', 'deleted', 'edit'].map(kind => doneWords(entry({ kind: kind as 'off' }))), ['Undone', 'Undone', 'Restored', 'Undone']);
  assert.deepEqual((['off', 'on'] as const).map(kind => doneWords(entry({ kind, cause: 'switch', exceptOnly: true, wasExcept: ['codex-cli'], nowExcept: ['pi-cli'] }))), ['Undone', 'Undone']);
  // Reversed by a later, separate switch (historypage.ts supersededSwitch): Turned back on, or off.
  assert.deepEqual((['off', 'on'] as const).map(kind => reversedWords(entry({ kind, cause: 'switch' }))), ['Turned back on', 'Turned back off']);
  // A found item taken in, by Add or by Synchronize everything: its action is its Undo.
  assert.deepEqual([doneWords(entry({ kind: 'on', cause: 'found' })), doneWords(entry({ kind: 'on', cause: 'sync-everything' })), doneWords(entry({ kind: 'chosen' }))], ['Undone', 'Undone', 'Undone']);
});

test('Entries from before the library: one naming an earlier version offers Undo; copies an earlier engine added offer nothing; an unknown agent, nothing', () => {
  assert.deepEqual(offered(entry({ kind: 'restored', winner: { tool: 'claude-cli', hash: 'b' }, previous: 'a' }), item())?.[0], 'Undo');
  assert.equal(librarySentence(entry({ kind: 'restored', winner: { tool: 'claude-cli', hash: 'b' }, previous: 'a' }), libraryWords.agents, tools), undefined, 'the general sentence still holds');
  assert.equal(offered(entry({ kind: 'added', previous: 'a' }), item()), undefined);
  assert.equal(offered(entry({ kind: 'off' }), undefined), undefined);
});

test('Whose an entry is: an agent’s and a server’s by their prefix (a server named as written before the library), a skill’s by its bare key, a colon and all; a Pull of Claude Code’s own settings, the base, a profile, a Manage switch or Synchronize everything is none of these', () => {
  assert.equal(libraryEntry(entry({ settingsFile: { path: '/x', kept: '/y', wrote: 'z' } })), undefined);
  assert.deepEqual(libraryEntry(entry({})), { kind: 'agents', key: 'reviewer' });
  assert.deepEqual(libraryEntry(entry({ key: 'notes' })), { kind: 'skills', key: 'notes' });
  assert.deepEqual([libraryEntry(entry({ key: 'mcp:docs' })), libraryEntry(entry({ key: 'mcp:GitHub' }))], [{ kind: 'mcp', key: 'docs' }, { kind: 'mcp', key: 'github' }]);
  const none = [entry({ key: 'profiles:switch', kind: 'profile' }), entry({ key: 'instructions:base', base: { text: '' } as never }), entry({ key: 'tool:codex-cli', kind: 'managing' }),
    entry({ key: 'home:everything', kind: 'everything' })];
  for (const other of none) assert.deepEqual([libraryEntry(other), entryKind(other)], [undefined, undefined], other.key);
  // A key with no kind's prefix is a skill's, whatever its name holds: a folder may be named with a colon.
  assert.deepEqual(libraryEntry(entry({ key: 'review:fix', kind: 'on' })), { kind: 'skills', key: 'review:fix' });
});

test('A skill whose folder is named agent:review, beside an agent review: its entry says it is a skill’s, and an entry from before entries said their kind is read by its key, as it always was', () => {
  const skills = entry({ key: 'agent:review', of: 'skill', kind: 'off' }), agents = entry({ key: 'agent:review', of: 'agent', kind: 'off' });
  assert.deepEqual([libraryEntry(skills), libraryEntry(agents)], [{ kind: 'skills', key: 'agent:review' }, { kind: 'agents', key: 'review' }]);
  assert.deepEqual(libraryEntry(entry({ key: 'agent:review', kind: 'off' })), { kind: 'agents', key: 'review' });
});

test('Synchronize everything’s Restore passes over an item only for a later entry of its own kind and key: an edit to the agent review leaves the skill agent:review’s Restore in, as entries say their kind', () => {
  const undo = rule('undo', false, { everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['gone'], left: [], keptIn: [] } } });
  const gone = (of?: 'skill') => entry({ id: 'gone', key: 'agent:review', item: 'agent:review', kind: 'deleted', losers: [], ...(of ? { of } : {}) });
  const agentEdit = (of?: 'agent') => entry({ id: 'agent-edit', key: 'agent:review', item: 'review', kind: 'edit', ...(of ? { of } : {}) });
  assert.deepEqual(restorePlan(undo, [gone('skill'), undo, agentEdit('agent')], about(item({ deleted: { at } }))).back.map(event => event.id), ['gone']);
  // Entries from before they said their kind are both read as the agent's, as they always were: the edit passes the item over.
  assert.deepEqual(restorePlan(undo, [gone(), undo, agentEdit()], about(item({ deleted: { at } }))).passed, ['agent:review']);
});

test('A skill’s entries from before the library that no click can say again show as past: Remove, Disable, take-over, copies added', () => {
  const skill = { ...item(), key: 'notes', name: 'notes' };
  for (const kind of ['removed', 'switched', 'took-over', 'added'] as const) assert.equal(libraryAction(entry({ key: 'notes', kind, previous: 'a' }), skill, settled), undefined, kind);
  // A skill's copies taken over now, and a tool's switch cleared, are said in the skill's words. A take-over has no Undo; a
  // cleared switch's Undo sets it again (tests/skills.test.ts, Clear the switch).
  assert.equal(librarySentence(entry({ key: 'notes', kind: 'switched', switched: [{ tool: 'codex-cli', disabled: false }] }), libraryWords.skills, tools)?.text, 'Codex’s own switch for it was cleared: Codex loads it again.');
  assert.equal(librarySentence(entry({ key: 'notes', kind: 'switched', switched: [{ tool: 'codex-cli', disabled: true }] }), libraryWords.skills, tools), undefined, 'a Disable from before the library keeps the general sentence');
  assert.match(librarySentence(entry({ key: 'notes', kind: 'took-over', losers: [{ tool: 'codex-cli', hash: 'x', path: '/h/.agents/skills/notes' }] }), libraryWords.skills, tools)!.text, /^Took over the copy at \/h\/\.agents\/skills\/notes: Codex has Central Knot’s copy now/);
});

test('An action leaves the rest of the agent as it is: one kept out of a tool stays kept out of it', () => {
  const edit = entry({ kind: 'edit', previous: 'a', winner: { tool: 'codex-cli', hash: 'b' } });
  assert.deepEqual(offered(edit, item({ except: ['copilot-cli'] })), ['Undo', { key: 'reviewer', on: true, except: ['copilot-cli'], version: 'a' }]);
});

// ---------- Synchronize everything's own entries (src/everything.ts) ----------

const rule = (id: string, on: boolean, more: Partial<HistoryEvent> = {}): HistoryEvent =>
  ({ id, at, key: 'home:everything', item: 'Synchronize everything', kind: 'everything', everything: { ruleOn: on }, losers: [], orderProved: true, ...more });
/** reviewer, taken in by the rule from Claude Code at 'b' and put in Codex. */
const ruleTook = (id: string, more: Partial<HistoryEvent> = {}) => entry({ id, kind: 'on', cause: 'sync-everything', winner: { tool: 'claude-cli', hash: 'b' }, losers: [{ tool: 'codex-cli', hash: '' }], tookFrom: [{ tool: 'claude-cli', hash: 'b' }], ...more });

/** The EntryItem every entry here reads (historyactions.ts): the agent as given, and what the tools hold of it now. */
const about = (agent: LibraryItem | undefined = item(), now = settled) => () => ({ item: agent, now });

test('A switch-on’s Undo takes back what the rule took in after it, up to the next switch, and switches the rule off only while no switch came after it', () => {
  const on = rule('on', true), took = ruleTook('took'), off = rule('off', false), later = ruleTook('later');
  assert.deepEqual(everythingPlan(on, [on, took], about()).takeBack.map(event => event.id), ['took']);
  assert.deepEqual(everythingAction(on, [on, took], about()), { label: 'Undo', help: 'Turn off ‘Add found items automatically’ and take back the 1 item it took in since, each tool it was found in keeping its own copy' });
  // Switched off in Settings since: it takes back what it took in, and leaves the rule as it is; what came after the next switch is another's.
  assert.deepEqual([everythingPlan(on, [on, took, off, later], about()).takeBack.map(event => event.id), everythingPlan(on, [on, took, off], about()).switchOff], [['took'], false]);
  assert.equal(everythingAction(on, [on, took, off], about())?.help, 'Take back the 1 item it took in since, each tool it was found in keeping its own copy');
  // Nothing left to do: none, as for a plain switch-off, and one already undone.
  assert.equal(everythingAction(on, [on, took, off], about(item({ on: false }))), undefined);
  assert.deepEqual([everythingAction(off, [on, took, off], about()), everythingAction({ ...on, undoneBy: 'x' }, [on, took], about())], [undefined, undefined]);
  // With nothing taken in yet it still switches the rule off.
  assert.equal(everythingAction(on, [on], about())?.help, 'Turn off ‘Add found items automatically’');
});

test('A take-in is taken back only while every place it was found in still holds the copy it held then, in a tool still managed; its own Undo the same', () => {
  const on = rule('on', true), chosen = entry({ id: 'chosen', item: 'picked', kind: 'chosen', winner: { tool: 'codex-cli', hash: 'b' }, losers: [] });
  const why = (agent: LibraryItem | undefined, now = settled) => everythingPlan(on, [on, ruleTook('took'), chosen], about(agent, now)).left;
  assert.deepEqual(why(item({ on: false })), [{ item: 'reviewer', why: 'off' }, { item: 'picked', why: 'off' }], 'a chosen copy is named by why its own Undo is gone');
  assert.deepEqual(why(item()), [{ item: 'picked', why: 'chosen' }], 'one chosen with its own Undo');
  assert.deepEqual(why(item({ hash: 'a' }))[0], { item: 'reviewer', why: 'changed' });
  // What a band says it added counts every take-in, one left in too; a copy chosen is no take-in.
  assert.equal(everythingPlan(on, [on, ruleTook('took'), chosen], about(item({ hash: 'a' }))).added, 1);
  assert.deepEqual(why(item(), { ...settled, pending: ['codex-cli'] })[0], { item: 'reviewer', why: 'changed' }, 'a copy holds an edit not taken in yet');
  assert.deepEqual(why(item(), { ...settled, managed: ['copilot-cli', 'codex-cli'] })[0], { item: 'reviewer', why: 'left-out' }, 'the tool it was found in is left out');
  assert.deepEqual(why(item({ except: ['claude-cli'] }))[0], { item: 'reviewer', why: 'kept-out' });
  assert.deepEqual(why(item({ deleted: { at } }))[0], { item: 'reviewer', why: 'deleted' });
  // Found in Copilot CLI another way as well (~/.agents/skills), which holds Central Knot's copy now: taken over.
  const shared = ruleTook('took', { foundIn: ['claude-cli', 'copilot-cli'] });
  assert.deepEqual(everythingPlan(on, [on, shared], about(item({ applied: { 'copilot-cli': 'b' } }))).left, [{ item: 'reviewer', why: 'taken-over' }]);
  assert.equal(libraryAction(shared, item({ applied: { 'copilot-cli': 'b' } }), settled)?.change.deleted, undefined, 'its own Undo (out of Central Knot again) is not offered either');
  assert.equal(libraryAction(shared, item(), settled)?.change.deleted, true);
  assert.deepEqual(everythingPlan(on, [on, ruleTook('took', { undoneBy: 'x' })], about()), { added: 0, takeBack: [], left: [], switchOff: true, keptIn: [] });
  // A tool a take-in wrote that isn't managed now keeps Central Knot's copy until it is.
  assert.deepEqual(everythingPlan(on, [on, ruleTook('took')], about(item(), { ...settled, managed: ['claude-cli'] })).keptIn, ['codex-cli']);
});

test('An added line names what History hasn’t seen undone: the other of two, where it was found, and every name while History isn’t read or has pruned one', () => {
  const notice = { kind: 'taken-in' as const, items: ['deploy', 'review'], keys: ['deploy', 'review'], from: ['claude-cli', 'codex-cli'] as HarnessId[], history: 'take-deploy', histories: ['take-deploy', 'take-review'] };
  const deploy = ruleTook('take-deploy', { foundIn: ['claude-cli'], undoneBy: 'gone-deploy' }), review = ruleTook('take-review', { foundIn: ['codex-cli'], settingsChanged: ['Pi’s list changed.'] });
  const now = stillAdded(notice, [deploy, review]);
  assert.deepEqual([now.named.map(each => [each.name, each.key, each.id]), now.words], [[['review', 'review', 'take-review']], { items: ['review'], from: ['codex-cli'], settingsChanged: ['Pi’s list changed.'] }]);
  assert.deepEqual([stillAdded(notice, undefined).words, stillAdded(notice, [review]).named.map(each => each.name)], [notice, ['deploy', 'review']]);
});

test('An added line’s Undo is a take-in by the rule whose own action takes it out again: not its Turn it off once changed, not a click’s Add; its Restore only of a deletion such an Undo made', () => {
  const took = ruleTook('took'), byClick = ruleTook('took', { cause: 'found' });
  assert.deepEqual([undoesAddition(took, libraryAction(took, item(), settled)?.change), undoesAddition(took, libraryAction(took, item({ hash: 'a' }), settled)?.change), undoesAddition(byClick, libraryAction(byClick, item(), settled)?.change)], [true, false, false]);
  const gone = entry({ id: 'gone', kind: 'deleted' }), deleted = item({ deleted: { at } });
  assert.deepEqual([restoresAddition(gone, libraryAction(gone, deleted, settled)?.change, [ruleTook('took', { undoneBy: 'gone' }), gone]), restoresAddition(gone, libraryAction(gone, deleted, settled)?.change, [gone])], [true, false]);
});

test('Bulk copy choices’ batch Undo covers chosen and converged found take-ins (never a rule take-in or an edited copy’s Turn it off), and its Restore covers only deletions of those', () => {
  const chosen = entry({ id: 'ch', kind: 'chosen', winner: { tool: 'claude-cli', hash: 'b' }, foundIn: ['claude-cli'], tookFrom: [{ tool: 'claude-cli', hash: 'b' }], losers: [] });
  const converged = ruleTook('cv', { cause: 'found' });
  const byRule = ruleTook('rl');
  assert.deepEqual([
    undoesAddition(chosen, libraryAction(chosen, item(), settled)?.change, 'chosen'),
    undoesAddition(converged, libraryAction(converged, item(), settled)?.change, 'chosen'),
    undoesAddition(converged, libraryAction(converged, item({ hash: 'a' }), settled)?.change, 'chosen'),
    undoesAddition(chosen, libraryAction(chosen, item({ hash: 'a' }), settled)?.change, 'chosen'),
    undoesAddition(byRule, libraryAction(byRule, item(), settled)?.change, 'chosen'),
    undoesAddition(chosen, libraryAction(chosen, item(), settled)?.change),
    canUndoBatch(chosen, about(), 'chosen'),
    canUndoBatch(byRule, about(), 'chosen'),
    canUndoBatch(byRule, about()),
  ], [true, true, false, false, false, false, true, false, true]);
  const gone = entry({ id: 'gone', kind: 'deleted' }), deleted = item({ deleted: { at } }), restoreChange = libraryAction(gone, deleted, settled)?.change;
  assert.deepEqual([
    restoresAddition(gone, restoreChange, [{ ...chosen, undoneBy: 'gone' }, gone], 'chosen'),
    restoresAddition(gone, restoreChange, [{ ...converged, undoneBy: 'gone' }, gone], 'chosen'),
    restoresAddition(gone, restoreChange, [{ ...byRule, undoneBy: 'gone' }, gone], 'chosen'),
    restoresAddition(gone, restoreChange, [gone], 'chosen'),
    restoresAddition(gone, restoreChange, [{ ...chosen, undoneBy: 'gone' }, gone]),
  ], [true, true, false, false, false]);
});

test('An added line’s Undo says what is out of Central Knot again, what went and what stayed; what it passed over, by why; and nothing done', () => {
  assert.equal(undoneAddedWords(['deploy', 'lint'], [], false), 'deploy and lint are out of Central Knot again. The copies Central Knot put in other tools are gone; the tools they were found in keep theirs.');
  assert.equal(undoneAddedWords(['deploy'], [{ item: 'review', why: 'changed' }, { item: 'tidy', why: 'gone' }], false),
    'deploy is out of Central Knot again. The copies Central Knot put in other tools are gone; the tools it was found in keep theirs. Not taken back: review (changed since) and tidy (no longer in History).');
  assert.equal(undoneAddedWords([], [{ item: 'review', why: 'done' }], false), 'Nothing was taken back: review (undone already).');
  assert.equal(undoneAddedWords(['deploy'], [{ item: 'lint', why: 'changed' }], true), 'deploy is back in Central Knot. Not restored: lint (changed since).');
  // Copy-choice Undo shares one writing between hover and band (Settings names the removed items fold below; Library omits that clause; partial write-back failure says so).
  assert.equal(choiceUndoWords(['draft', 'polish', 'triage'], true), 'Take draft, polish and triage out of Central Knot again: each tool gets back what it had before.');
  assert.equal(choiceUndoWords(['plug-bulk', 'z-bulk'], true, false, true), 'Take plug-bulk and z-bulk out of Central Knot again: each tool gets back what it had before. Plugin switches turned on with this press stay on.');
  assert.equal(undoneAddedWords(['draft', 'polish', 'triage'], [], false, 'chosen', true), 'draft, polish and triage are out of Central Knot again, and listed with the removed items below. Each tool has what it had before.');
  assert.equal(undoneAddedWords(['draft'], [], false, 'chosen', true), 'draft is out of Central Knot again, and listed with the removed items below. Each tool has what it had before.');
  assert.equal(undoneAddedWords(['draft', 'polish'], [], false, 'chosen', false), 'draft and polish are out of Central Knot again. Each tool has what it had before.');
  assert.equal(undoneAddedWords(['plug-bulk', 'z-bulk'], [], false, 'chosen', false, false, true), 'plug-bulk and z-bulk are out of Central Knot again. Each tool has what it had before. Plugin switches turned on with this press stay on.');
  assert.equal(undoneAddedWords([], [], false, 'chosen', true, true), 'Could not put every tool’s copy back.');
  assert.equal(undoneAddedWords([], [], false, 'chosen', false, true, true), 'Could not put every tool’s copy back. Plugin switches turned on with this press stay on.');
  // Singular tool wording when all undone items were found in a single tool; plural for multiple or unknown provenance.
  assert.equal(undoneAddedWords(['local-triage'], [], false, 'added', false, false, false, 1),
    'local-triage is out of Central Knot again. The copies Central Knot put in other tools are gone; the tool it was found in keeps its own.');
  assert.equal(undoneAddedWords(['deploy', 'lint'], [], false, 'added', false, false, false, 1),
    'deploy and lint are out of Central Knot again. The copies Central Knot put in other tools are gone; the tool they were found in keeps its own.');
  assert.equal(undoneAddedWords(['local-triage'], [], false, 'added', false, false, false, 2),
    'local-triage is out of Central Knot again. The copies Central Knot put in other tools are gone; the tools it was found in keep theirs.');
});

test('A switch-on, a switch-off and an Undo say what they did; the Undo’s entry offers Restore while it can put an item back, passing over one touched since', () => {
  assert.equal(everythingSentence(rule('on', true)).text, 'Switched on.');
  assert.equal(everythingSentence(rule('off', false)).text, 'Switched off: what turns up in a tool waits in the Library for Add.');
  const deleted = entry({ id: 'gone', kind: 'deleted', gaveBack: ['claude-cli'], losers: [{ tool: 'codex-cli', hash: 'b' }] });
  // An Undo an earlier build recorded, which left in a server found in Claude Code (LeftIn `claude-code`), still says so.
  const undo = rule('undo', false, { everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['gone'], left: [{ item: 'docs', why: 'claude-code' }], keptIn: [] } } });
  assert.equal(everythingSentence(undo).text, 'Undone: switched off. 1 item is out of Central Knot; each tool it was found in keeps its own. Left in: docs (found in Claude Code: no Undo).');
  const twoUndone = rule('undo2', false, { everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['gone', 'gone2'], left: [], keptIn: [] } } });
  assert.equal(everythingSentence(twoUndone).text, 'Undone: switched off. 2 items are out of Central Knot; each tool they were found in keeps its own.');
  const giveBackFailed = rule('undo-fail', false, { everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['gone'], left: [], keptIn: ['codex-cli'], giveBackFailed: true } } });
  assert.equal(everythingSentence(giveBackFailed).text, 'Undone: switched off. 1 item is out of Central Knot. Codex isn’t managed now, so it keeps Central Knot’s copy until it is.');
  const stayedOnOne = rule('undo-keep-on-one', true, { everything: { ruleOn: true, undo: { switchedOff: false, itemUndos: ['gone'], left: [], keptIn: [] } } });
  assert.equal(everythingSentence(stayedOnOne).text, 'Undone: 1 item is out of Central Knot; each tool it was found in keeps its own.');
  const stayedOn = rule('undo-keep-on', true, { everything: { ruleOn: true, undo: { switchedOff: false, itemUndos: ['gone', 'gone2'], left: [], keptIn: [] } } });
  assert.equal(everythingSentence(stayedOn).text, 'Undone: 2 items are out of Central Knot; each tool they were found in keeps its own.');
  const stayedOnZero = rule('undo-zero', true, { everything: { ruleOn: true, undo: { switchedOff: false, itemUndos: [], left: [], keptIn: [] } } });
  assert.equal(everythingSentence(stayedOnZero).text, 'Undone: nothing was taken back.');
  assert.equal(everythingAction(rule('on', true), [rule('on', true), ruleTook('t1'), ruleTook('t2')], about())?.help,
    'Turn off ‘Add found items automatically’ and take back the 2 items it took in since, each tool they were found in keeping its own');
  assert.deepEqual(everythingAction(undo, [deleted, undo], about(item({ deleted: { at } }))), { label: 'Restore', help: 'Turn ‘Add found items automatically’ back on and put back the 1 item this took out of Central Knot, which the switch-on’s Undo then takes back again' });
  assert.deepEqual(everythingAction(undo, [deleted, undo, rule('later-off', false)], about(item({ deleted: { at } }))), { label: 'Restore', help: 'Put back the 1 item this took out of Central Knot, which the switch-on’s Undo then takes back again' });
  assert.equal(everythingDone(undo, [], 1, true), 'The ‘Add found items automatically’ setting is back on. Restored 1 item; the switch-on’s Undo takes it back.');
  assert.equal(everythingDone(undo, [], 2, true), 'The ‘Add found items automatically’ setting is back on. Restored 2 items; the switch-on’s Undo takes them back.');
  assert.equal(everythingDone(undo, [], 1, false), 'Restored 1 item; the switch-on’s Undo takes it back.');
  assert.equal(librarySentence(ruleTook('took'), libraryWords.agents, tools)?.text, 'Found in Claude Code and added automatically to Central Knot; put in Codex.');
  assert.equal(librarySentence(ruleTook('took-only', { losers: [] }), libraryWords.agents, tools)?.text, 'Found in Claude Code and added automatically to Central Knot.');
  assert.equal(everythingAction(undo, [deleted, undo], about(item())), undefined, 'added again since: nothing to restore');
  // Added again, edited and deleted since the Undo: its own Restore is offered, but the Undo's Restore passes it over.
  const touched = [deleted, undo, entry({ id: 'again', kind: 'deleted', losers: [] })];
  assert.deepEqual([restorePlan(undo, touched, about(item({ deleted: { at } }))).passed, everythingAction(undo, touched, about(item({ deleted: { at } })))], [['reviewer'], undefined]);
  // A pass that removed its copy from a tool managed again since (`in-line`) changed nothing of the item: it still comes back.
  assert.deepEqual(restorePlan(undo, [deleted, undo, entry({ id: 'line', kind: 'deleted', cause: 'in-line', losers: [] })], about(item({ deleted: { at } }))).back.map(event => event.id), ['gone']);
  assert.equal(everythingSentence(rule('undo', false, { everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: [], left: [], keptIn: [] } } })).text, 'Undone: switched off; nothing was taken back.');
});

test('Use the plugin’s (library.ts TAKE): its entry says what happened; its Undo makes his version current, his own, On and kept out as before, while it carries the link; then Use the version before this; its Undo’s entry offers nothing', () => {
  const took = entry({ cause: 'plugin-taken', previous: 'a', version: 'b', link: 'plugin:geo@team', took: { on: false, except: ['codex-cli'], copies: { 'copilot-cli': 'a' } }, losers: [{ tool: 'claude-cli', hash: 'a' }] });
  assert.equal(librarySentence(took, libraryWords.agents, tools)?.text,
    'Use the plugin’s: the plugin geo’s version became current, in Claude Code; yours is kept as a version, and each other tool with your copy keeps it as its own.');
  const back = { key: 'reviewer', on: false, except: ['codex-cli'], version: 'a', untake: { 'copilot-cli': 'a' } };
  assert.deepEqual(offered(took, item({ source: 'geo-id' })), ['Undo', back]);
  assert.deepEqual(offered(took, item({ source: 'geo-id', hash: 'x' })), ['Use the version before this', back], 'the plugin updated meanwhile');
  assert.deepEqual(offered(took, item())?.[0], 'Use the version before this', 'let go by an edit: his first version is not current');
  assert.equal(offered(took, item({ hash: 'a' })), undefined, 'his own again at his version: nothing to go back to');
  const undone = entry({ kind: 'current', cause: 'plugin-taken', previous: 'b', version: 'a', losers: [{ tool: 'claude-cli', hash: 'b' }] });
  assert.equal(librarySentence(undone, libraryWords.agents, tools, item(), true)?.text, 'Your version is current again, in Claude Code.');
  assert.equal(offered(undone, item({ hash: 'a' })), undefined);
});

test('An Off row turned on in one tool records wasExcept and nowExcept: exact Undo restores earlier keep-outs while still as left (even with tookFrom), else plain Turn it off, and older entries undo as before', () => {
  const onlyClaude: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const onOnly = entry({ kind: 'on', cause: 'switch', wasExcept: ['codex-cli', 'pi-cli'], nowExcept: onlyClaude, losers: [{ tool: 'claude-cli', hash: '' }] });
  assert.equal(librarySentence(onOnly, libraryWords.skills, tools)?.text, 'Turned on in Claude Code; kept out of every other tool.');
  // With alsoRead recorded at the click: names the readers, and Undo ignores the field.
  const onAlsoRead = { ...onOnly, alsoRead: ['opencode-cli' as HarnessId] };
  assert.equal(librarySentence(onAlsoRead, libraryWords.skills, tools)?.text, 'Turned on in Claude Code; OpenCode reads it too; kept out of the rest.');
  assert.deepEqual(offered(onAlsoRead, item({ except: onlyClaude })), ['Undo', { key: 'reviewer', on: false, except: ['codex-cli', 'pi-cli'] }]);
  assert.equal(librarySentence({ ...onOnly, alsoRead: ['opencode-cli', 'pi-cli'] }, libraryWords.skills, tools)?.text,
    'Turned on in Claude Code; OpenCode and Pi read it too; kept out of the rest.');
  // Plain switch On with alsoRead (keep-outs unchanged, left on in Claude Code alone): gains the reader clause.
  const plainAlso = entry({ kind: 'on', cause: 'switch', losers: [{ tool: 'claude-cli', hash: '' }], alsoRead: ['opencode-cli'] });
  assert.equal(librarySentence(plainAlso, libraryWords.skills, tools)?.text, 'Turned on in Claude Code; OpenCode reads it too.');
  assert.equal(librarySentence({ ...plainAlso, alsoRead: ['opencode-cli', 'pi-cli'] }, libraryWords.skills, tools)?.text,
    'Turned on in Claude Code; OpenCode and Pi read it too.');
  // While keep-outs still equal nowExcept (order-independent), Undo puts Off and the earlier keep-outs back exactly.
  assert.deepEqual(offered(onOnly, item({ except: [...onlyClaude].reverse() })), ['Undo', { key: 'reviewer', on: false, except: ['codex-cli', 'pi-cli'] }]);
  // Empty wasExcept (kept out of nothing before) still restores exact Undo.
  const fromNone = entry({ kind: 'on', cause: 'switch', wasExcept: [], nowExcept: onlyClaude, losers: [{ tool: 'claude-cli', hash: '' }] });
  assert.deepEqual(offered(fromNone, item({ except: onlyClaude })), ['Undo', { key: 'reviewer', on: false, except: [] }]);
  // Once keep-outs changed since (Codex let back in), only plain Turn it off is offered, keeping the current keep-outs.
  const codexIn: HarnessId[] = ['copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  assert.deepEqual(offered(onOnly, item({ except: codexIn })), ['Turn it off', { key: 'reviewer', on: false, except: codexIn }]);
  assert.equal(offered(onOnly, item({ on: false, except: onlyClaude })), undefined);
  // With both wasExcept/nowExcept and tookFrom (Claude Code had its own copy): Undo is offered only while keep-outs AND copies are as left.
  const withOwn = entry({ kind: 'on', cause: 'switch', version: 'b', wasExcept: ['codex-cli'], nowExcept: onlyClaude,
    tookFrom: [{ tool: 'claude-cli', hash: 'a' }], losers: [{ tool: 'claude-cli', hash: 'a' }] });
  assert.deepEqual(offered(withOwn, item({ except: onlyClaude })),
    ['Undo', { key: 'reviewer', on: false, except: ['codex-cli'], giveBack: { 'claude-cli': 'a' } }]);
  assert.deepEqual(offered(withOwn, item({ except: codexIn })),
    ['Turn it off', { key: 'reviewer', on: false, except: codexIn }]);
  assert.deepEqual(offered(withOwn, item({ hash: 'c', except: onlyClaude })),
    ['Turn it off', { key: 'reviewer', on: false, except: onlyClaude }]);
  // An entry where more than one keep-out changed leaving several tools on does not claim "every other tool" and still offers exact Undo while as left.
  const multiKeepOuts = entry({ kind: 'on', cause: 'switch', wasExcept: ['codex-cli'], nowExcept: ['codex-cli', 'pi-cli', 'antigravity-cli'],
    losers: [{ tool: 'claude-cli', hash: '' }, { tool: 'copilot-cli', hash: '' }] });
  assert.equal(librarySentence(multiKeepOuts, libraryWords.skills, tools)?.text, 'Turned on in Claude Code and Copilot CLI.');
  assert.deepEqual(offered(multiKeepOuts, item({ except: ['codex-cli', 'pi-cli', 'antigravity-cli'] })),
    ['Undo', { key: 'reviewer', on: false, except: ['codex-cli'] }]);
  assert.deepEqual(offered(multiKeepOuts, item({ except: ['codex-cli'] })),
    ['Turn it off', { key: 'reviewer', on: false, except: ['codex-cli'] }]);
  // Undo's own Off entry records the reverse pair and can undo back to one tool while still as left.
  const undoEntry = entry({ kind: 'off', cause: 'switch', wasExcept: onlyClaude, nowExcept: ['codex-cli', 'pi-cli'], losers: [{ tool: 'claude-cli', hash: 'b' }] });
  assert.equal(librarySentence(undoEntry, libraryWords.skills, tools)?.text, 'Turned off and removed from Claude Code. Central Knot keeps it.');
  assert.deepEqual(offered(undoEntry, item({ on: false, except: ['codex-cli', 'pi-cli'] })), ['Undo', { key: 'reviewer', on: true, except: onlyClaude }]);
  assert.equal(offered(undoEntry, item({ on: true, except: ['codex-cli', 'pi-cli'] })), undefined);
  // An older entry without wasExcept/nowExcept still offers plain Turn it off, leaving current keep-outs as they are.
  const older = entry({ kind: 'on', cause: 'switch', losers: [{ tool: 'claude-cli', hash: '' }] });
  assert.deepEqual(offered(older, item({ except: onlyClaude })), ['Turn it off', { key: 'reviewer', on: false, except: onlyClaude }]);
});

test('Copilot CLI MCP cleared-switch History action works on Found and Library rows only when managed, exact copy, and verified cleared-rule state hold', () => {
  const cleared = entry({
    key: 'mcp:docs-api', of: 'mcp', item: 'Docs-API', kind: 'switched', only: 'copilot-cli',
    switched: [{ tool: 'copilot-cli', disabled: false, serverName: 'Docs-API' }],
  });
  const reversed = entry({
    key: 'mcp:docs-api', of: 'mcp', item: 'Docs-API', kind: 'switched', cause: 'switch', only: 'copilot-cli',
    switched: [{ tool: 'copilot-cli', disabled: true, serverName: 'Docs-API' }],
  });
  assert.equal(librarySentence(cleared, libraryWords.mcp, tools)?.text, 'Copilot CLI’s own switch for it was cleared: Copilot CLI loads it again.');
  assert.equal(librarySentence(cleared, libraryWords.mcp, ['claude-cli'])?.text, 'Copilot CLI’s own switch for it was cleared: Copilot CLI loads it again. Copilot CLI isn’t managed now.');
  assert.equal(librarySentence(reversed, libraryWords.mcp, tools)?.text, 'Off again in Copilot CLI’s settings.');
  assert.equal(librarySentence(reversed, libraryWords.mcp, ['claude-cli'])?.text, 'Off again in Copilot CLI’s settings. Copilot CLI isn’t managed now.');

  const makeHome = (row: Partial<LibraryFacts> | undefined, managed: HarnessId[] = tools as HarnessId[], lib?: LibraryItem): Pick<HomeView, 'skills' | 'mcp' | 'agents' | 'sync'> => ({
    sync: { managed, present: managed, writes: {}, access: { allowed: true, reason: '' }, gate: { state: 'ready' }, caughtUp: [], arrived: [] },
    skills: { tools: managed, items: [], library: {}, access: { allowed: true, reason: '' }, gate: { state: 'ready' }, problems: [], unread: [], notices: [] },
    agents: { tools: managed, items: [], library: {}, access: { allowed: true, reason: '' }, gate: { state: 'ready' }, problems: [], unread: [], notices: [] },
    mcp: {
      tools: managed,
      items: row ? [{ key: 'docs-api', name: 'Docs-API', description: '', copies: {}, on: !!lib?.on, except: [], cannot: {}, edited: [], ...row }] : [],
      library: lib ? { 'docs-api': lib } : {},
      access: { allowed: true, reason: '' }, gate: { state: 'ready' }, problems: [], unread: [], notices: [],
    },
  });
  const copilotCopy = (folder: string) => ({ 'copilot-cli': { hash: 'h1', directory: '/h/.copilot/mcp-config.json', rootLabel: 'Copilot CLI', lines: 0, modified: '', summary: 'Command · npx', writable: true, folder } });
  const actionOn = (home: Pick<HomeView, 'skills' | 'mcp' | 'agents' | 'sync'>, ev: HistoryEvent = cleared) => {
    const { item: libItem, now } = entriesNow(home)(ev);
    return libraryAction(ev, libItem, now);
  };

  // Found row (no library item) with exact copy and verified cleared state offers Undo with a UI-only no-op Change.
  const foundHome = makeHome({ copies: copilotCopy('Docs-API'), copilotCleared: 'Docs-API' });
  assert.deepEqual(actionOn(foundHome), {
    label: 'Undo',
    help: 'Turn Docs-API off again in Copilot CLI’s own settings',
    change: { key: 'docs-api', on: false, except: [] },
  });

  // In-library row preserves item shape in UI-only no-op Change.
  const libItem = { ...newItem('docs-api', 'Docs-API'), on: true, except: ['codex-cli'] as HarnessId[] };
  assert.deepEqual(actionOn(makeHome({ copies: copilotCopy('Docs-API'), copilotCleared: 'Docs-API' }, tools as HarnessId[], libItem)), {
    label: 'Undo',
    help: 'Turn Docs-API off again in Copilot CLI’s own settings',
    change: { key: 'docs-api', on: true, except: ['codex-cli'] },
  });

  // Absent switchedOff alone is NOT sufficient (missing/blank/wrong-shaped settings.json leaves copilotCleared undefined).
  assert.equal(actionOn(makeHome({ copies: copilotCopy('Docs-API') })), undefined);
  assert.equal(actionOn(makeHome({ copies: copilotCopy('Docs-API') }, tools as HarnessId[], libItem)), undefined, 'in-library row never falls through to skill switch branch');
  // Renamed / case-mismatched standalone copy, unmanaged Copilot CLI, already undone, or legacy entry without serverName: no Undo.
  assert.equal(actionOn(makeHome({ copies: copilotCopy('docs-api'), copilotCleared: 'docs-api' })), undefined);
  assert.equal(actionOn(makeHome({ copies: copilotCopy('docs-api'), copilotCleared: 'Docs-API' })), undefined);
  assert.equal(actionOn(makeHome({ copies: copilotCopy('Docs-API'), copilotCleared: 'Docs-API' }, ['claude-cli', 'codex-cli'])), undefined);
  assert.equal(actionOn(foundHome, { ...cleared, undoneBy: 'rev-1' }), undefined);
  assert.equal(actionOn(foundHome, { ...cleared, switched: [{ tool: 'copilot-cli', disabled: false }] }), undefined);
  assert.equal(actionOn(foundHome, reversed), undefined);
});

/**
 * The sentences an Undo or a History action makes, each as History's row says it and as a result says it after the item's name
 * (app.ts: the one-click Undo's band and sayLibraryAction join "<name>: " and lower the first letter). One entry per form.
 */
const followsName: [string, HistoryEvent, string, boolean?][] = [
  ['on in one tool, placed there for the first time or again', entry({ kind: 'on', only: 'codex-cli', losers: [{ tool: 'codex-cli', hash: 'b' }] }), 'Turned on in Codex.'],
  ['on (its switch)', entry({ kind: 'on', cause: 'switch', losers: tools.map(tool => ({ tool: tool as HarnessId, hash: 'b' })) }), 'Turned on in all 3 tools.'],
  ['on (its switch), read by another tool too', entry({ kind: 'on', cause: 'switch', alsoRead: ['opencode-cli'], losers: [{ tool: 'claude-cli', hash: 'b' }, { tool: 'codex-cli', hash: 'b' }] }),
    'Turned on in Claude Code and Codex; OpenCode reads it too.'],
  ['kept out of one tool, which has its own copy back', entry({ kind: 'off', only: 'codex-cli', gaveBack: ['codex-cli'], losers: [] }), 'Kept out of Codex, which has its own copy back, as before. Central Knot keeps it.'],
  ['kept out of one tool', entry({ kind: 'off', only: 'codex-cli', losers: [{ tool: 'codex-cli', hash: 'b' }] }), 'Kept out of Codex; its copy there was removed. Central Knot keeps it.'],
  ['off (its switch)', entry({ kind: 'off', cause: 'switch', losers: [{ tool: 'claude-cli', hash: 'b' }, { tool: 'codex-cli', hash: 'b' }] }), 'Turned off and removed from Claude Code and Codex. Central Knot keeps it.'],
  ['Keep mine’s Undo', entry({ kind: 'current', previous: 'b', version: 'b', losers: [] }),
    'Yours stays current; the source’s version is no longer marked as declined or taken, and the source’s row says whether an update waits.'],
  ['Use the plugin’s Undo', entry({ kind: 'current', cause: 'plugin-taken', previous: 'b', version: 'a', losers: [{ tool: 'claude-cli', hash: 'b' }] }), 'Your version is current again, in Claude Code.', true],
  ['a version’s Undo', entry({ kind: 'current', previous: 'b', version: 'a', losers: [{ tool: 'claude-cli', hash: 'b' }] }), 'The version before is current again, in Claude Code.', true],
  ['a take-in’s Undo', entry({ kind: 'deleted', gaveBack: ['claude-cli'], losers: [{ tool: 'codex-cli', hash: 'b' }] }),
    'Taken out of Central Knot again and removed from Codex; Claude Code keeps its own copy, as before. History keeps it.'],
  ['Let Copilot CLI load it’s Undo', entry({ kind: 'switched', cause: 'switch', only: 'copilot-cli', switched: [{ tool: 'copilot-cli', disabled: true, serverName: 'reviewer' }] }),
    'Off again in Copilot CLI’s settings.'],
];

test('An Undo’s or a History action’s sentence reads after the item’s name: every form, in each kind’s words', () => {
  for (const kind of ['agents', 'skills', 'mcp'] as const) {
    for (const [form, event, said, undid] of followsName) assert.equal(librarySentence(event, libraryWords[kind], tools, undefined, undid)?.text, said, `${kind}: ${form}`);
  }
});

test('None of those sentences has a colon in its words or starts with a tool’s name, so "<name>: <sentence>" has one colon and no lowered tool', () => {
  for (const [form, event, , undid] of followsName) {
    const text = librarySentence(event, libraryWords.skills, tools, undefined, undid)!.text;
    assert.ok(!text.includes(': '), `${form}: ${text}`);
    assert.ok(!Object.values(toolNames).some(name => text.startsWith(name)), `${form}: ${text}`);
  }
});
