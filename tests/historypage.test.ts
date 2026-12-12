// History page rendering (historypage.ts): Keep control in empty/no-managed states (via noToolsState),
// empty-state wording, recorded tool-list folds (all-tools, library & legacy conflicts), and zero-loser conflicts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppPreferences, HarnessId, HistoryEvent, HomeView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
let onRestore: ((choice?: string) => Partial<{ results: unknown[]; harnessWrites: number; reloads: unknown[]; made: string[]; stopped?: string }> | void) | undefined;
const settings: AppPreferences = { appearance: 'system', historyDays: 30, pluginUpdates: true, pluginText: true, signIn: { on: false, available: true } };
const noop = () => {};
installDom({
  getSettings: async () => ({ ...settings }),
  restore: async (_id: string, _home: string, choice?: string) => ({ results: [], harnessWrites: 1, reloads: [], made: [], ...(onRestore?.(choice) ?? {}) }),
  refresh: async () => state.home!,
  history: async () => ({ events: state.history.data ?? [], days: 30 }),
  skillVersionFile: async (key: string, hash: string) => ({ files: ['SKILL.md'], text: `${key}@${hash} current text.` }),
  onPluginTextChanged: noop, onUpdatesChanged: noop, onPluginUpdatesChanged: noop, onNavigate: noop,
  onSettingsChanged: noop, onSyncChanged: noop, onSessionCostsChanged: noop, onSaid: noop,
}, { byId: id => findById(rendered, id) ?? null });

const { restoreEvent, saidInStatusBar, setRenderer, state } = await import('../src/app.ts');
const { loadSettings } = await import('../src/settingspage.ts');
const { forgetHistoryFolds, historyPage, historyVisit } = await import('../src/historypage.ts');

const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
const makeHome = (present: HarnessId[], managed: HarnessId[]): HomeView => {
  const kind = { tools: managed, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  return {
    home: '/tmp/fake-history-home', mode: 'custom', label: 'Test home', readId: 1, syncOn: true,
    sync: { managed, present, leftOut: present.filter(tool => !managed.includes(tool)), access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills: kind, mcp: kind, agents: kind, pluginItems: [], profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
};

const draw = () => (rendered = historyPage() as unknown as FakeNode);
setRenderer(() => { draw(); });
state.page = 'history';
await loadSettings();

const allFolds = (node: unknown): FakeNode[] => {
  if (!node || typeof node !== 'object') return [];
  const el = node as FakeNode;
  return [...(el.tag === 'details' && el.classList.contains('fold') ? [el] : []), ...(el.children ?? []).flatMap(allFolds)];
};
const openFold = (node: FakeNode, id: string) => {
  const details = findById(node, id) as unknown as { open: boolean; ontoggle?: (event: unknown) => void };
  assert.ok(details, `expected fold #${id}`);
  details.open = true;
  details.ontoggle?.({ currentTarget: details });
  return rendered!;
};

test('History keeps the Keep selector reachable in empty/no-managed states via noToolsState', () => {
  state.history.state = 'ready';
  state.history.data = [];
  for (const [present, buttonId, label] of [[[], 'history-choose-home', 'Choose another home…'], [['claude-cli', 'codex-cli'], 'history-open-harnesses', 'Open Harnesses']] as [HarnessId[], string, string][]) {
    state.home = makeHome(present, []);
    const page = draw();
    assert.equal(textOf(findById(page, 'history-keep-label')), 'Keep history for');
    assert.ok(findById(page, 'history-days'));
    assert.equal(textOf(findById(page, buttonId)), label);
    assert.equal(findById(page, 'history-scroll'), undefined);
    assert.equal(findById(page, 'history-no-tools-scroll')?.classList.contains('scroll'), true);
  }
  state.home = makeHome(['claude-cli', 'codex-cli'], ['claude-cli', 'codex-cli']);
  const page = draw();
  assert.equal(textOf(findById(page, 'history-keep-label')), 'Keep history for');
  assert.equal(textOf(findNode(page, el => el.classList.contains('empty-body'))), 'Edits, sync results and tool checks will appear here.');
});

test('History folds all-tools and conflict losers, leaves unrecorded and zero-loser conflicts unfolded', () => {
  forgetHistoryFolds();
  state.home = makeHome(six, six);
  state.home.agents.library.reviewer = {
    key: 'reviewer', name: 'reviewer', on: true, hash: 'w',
    versions: ['w', 'x', 'y', 'z', 'p'].map(hash => ({ hash, at: '2026-11-27T10:00:00.000Z', from: { how: 'edited', tool: 'codex-cli' } })),
    except: [], applied: {}, own: {},
  };
  state.history.state = 'ready';
  const at = '2026-11-27T10:00:00.000Z';
  const five = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] as HarnessId[];
  const conflictBase = { at, winner: { tool: 'codex-cli' as HarnessId, hash: 'w' }, previous: 'p', kind: 'conflict' as const, orderProved: true };
  state.history.data = [
    { id: 'unrecorded', at, key: 'instructions:old-del', item: 'old-del', kind: 'deleted', winner: { tool: 'claude-cli', hash: 'a' }, losers: [], orderProved: true },
    { id: 'all-six', at, key: 'notes', of: 'skill', item: 'notes', kind: 'off', cause: 'switch', losers: six.map(tool => ({ tool, hash: 'b' })), orderProved: true },
    { id: 'del-five', at, key: 'old-draft', of: 'skill', item: 'old-draft', kind: 'deleted', losers: five.map(tool => ({ tool, hash: 'b' })), orderProved: true },
    { id: 'on-over', at, key: 'draft-over', of: 'skill', item: 'draft-over', kind: 'on', cause: 'switch', losers: five.map(tool => ({ tool, hash: '' })), tookFrom: [{ tool: 'claude-cli', hash: 'old' }], orderProved: true },
    { ...conflictBase, id: 'lib-conflict', key: 'agent:reviewer', of: 'agent', item: 'reviewer', losers: [{ tool: 'claude-cli', hash: 'p' }, { tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }, { tool: 'opencode-cli', hash: 'z' }] },
    { ...conflictBase, id: 'lib-conflict-gone', key: 'agent:old-reviewer', of: 'agent', item: 'old-reviewer', losers: [{ tool: 'claude-cli', hash: 'p' }, { tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }, { tool: 'opencode-cli', hash: 'z' }] },
    { ...conflictBase, id: 'legacy-conflict', key: '', item: 'clash', losers: [{ tool: 'claude-cli', hash: 'p' }, { tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }, { tool: 'old-cli' as HarnessId, hash: 'z' }] },
    { ...conflictBase, id: 'legacy-no-losers', key: '', item: 'lone-clash', losers: [] },
    { ...conflictBase, id: 'legacy-no-losers-order', key: '', item: 'lone-clash-2', losers: [{ tool: 'claude-cli', hash: 'p' }], orderProved: false },
  ] satisfies HistoryEvent[];

  let page = draw();
  const about = (id: string) => findNode(findById(page, `history-row-${id}`), el => el.classList.contains('history-about'));

  for (const [id, text, opened] of [
    ['unrecorded', 'Deleted in Claude Code, then removed from the other tools it synced to.'],
    ['all-six', 'Turned off and removed from all 6 tools', 'Claude Code, Copilot CLI, Codex, Pi, OpenCode and Antigravity'],
    ['del-five', 'Deleted from Central Knot and removed from 5 of 6 tools', 'Claude Code, Copilot CLI, Pi, OpenCode and Antigravity'],
    ['on-over', 'Turned on in 5 of 6 tools — Claude Code’s own copy was written over and kept as a version.', 'Claude Code, Copilot CLI, Pi, OpenCode and Antigravity'],
    ['lib-conflict', 'Codex’s edit was the latest, so it became the current version.'],
    ['lib-conflict-gone', 'Codex’s edit was the latest, so it became the current version. Edits from 3 of 6 tools are kept as versions.', 'Copilot CLI, Pi and OpenCode'],
    ['legacy-conflict', 'Codex’s edit won over edits in 3 tools', 'Copilot CLI, Pi and old-cli'],
    ['legacy-no-losers', 'Codex’s edit won over another’s.'],
    ['legacy-no-losers-order', 'Codex’s edit won over another’s. Order not proved; the fixed tool order decided.'],
  ] as [string, string, string?][]) {
    assert.equal(allFolds(about(id)).length, opened ? 1 : 0, id);
    assert.equal(textOf(about(id)), text, id);
    if (opened) {
      page = openFold(page, `history-tools-${id}-0`);
      assert.equal(textOf(findById(page, `history-tools-names-${id}-0`)), opened, id);
    }
  }
  const trigger = findById(page, 'history-versions-lib-conflict');
  assert.equal(textOf(trigger), 'Use another version…');
  assert.equal(findById(page, 'history-lib-conflict-copilot-cli'), undefined);
});

test('History version fold: shared-tool line, file mark per kept version, 1-choice row with mark and no clause, acting() disables Use', () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.home = makeHome(six, six);
  const madeAt = '2026-11-27T10:00:00.000Z';
  const versions = (hashes: string[]) => hashes.map(hash => ({ hash, at: madeAt, from: { how: 'edited' as const, harness: 'codex-cli' as HarnessId } }));
  state.home.agents.library.reviewer = { key: 'reviewer', name: 'reviewer', on: true, hash: 'w', versions: versions(['w', 'x', 'y', 'z', 'p']), except: [], applied: {}, own: {} };
  const base = { at: madeAt, key: 'agent:reviewer', of: 'agent' as const, item: 'reviewer', orderProved: true };
  state.history.state = 'ready';
  state.history.data = [
    { ...base, id: 'c-dup', kind: 'conflict', winner: { tool: 'codex-cli', hash: 'w' }, previous: 'p', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'x' }, { tool: 'opencode-cli', hash: 'z' }] },
    { ...base, id: 'c1', kind: 'conflict', winner: { tool: 'codex-cli', hash: 'w' }, previous: 'p', losers: [{ tool: 'pi-cli', hash: 'y' }] },
    { ...base, id: 'on-one', kind: 'on', cause: 'switch', losers: [{ tool: 'claude-cli', hash: 'x' }], tookFrom: [{ tool: 'claude-cli', hash: 'x' }] },
    { ...base, id: 'on-pair', kind: 'on', cause: 'switch', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'x' }], tookFrom: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'x' }] },
    { ...base, id: 'on-two', kind: 'on', cause: 'switch', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }], tookFrom: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] },
  ];

  let page = draw();
  // 1-choice conflict row omits kept-versions clause; on rows keep the overwritten-copy clause on the row and use the plain hover on Use.
  const row1 = findById(page, 'history-row-c1')!;
  const onOneRow = findById(page, 'history-row-on-one')!;
  assert.deepEqual([
    textOf(findById(row1, 'history-c1-pi-cli')),
    findById(row1, 'history-c1-pi-cli')?.attrs.title,
    findNode(findNode(row1, el => el.classList.contains('history-choice-one')), el => el.classList.contains('row-file-btn'))?.attrs.title,
    textOf(findNode(row1, el => el.classList.contains('history-about'))),
    textOf(findNode(onOneRow, el => el.classList.contains('history-about'))),
    findById(page, 'history-on-one-claude-cli')?.attrs.title,
    findById(page, 'history-on-pair-copilot-cli')?.attrs.title,
  ], ['Use Pi’s version', 'Make Pi’s version of reviewer the current one', 'Read Pi’s version', 'Codex’s edit was the latest, so it became the current version.',
    'Turned on in Claude Code. Claude Code’s own copy was written over and kept as a version.',
    'Make Claude Code’s version of reviewer the current one',
    'Make Copilot CLI and Pi’s version of reviewer the current one']);
  page = openFold(page, 'history-versions-fold-on-two');
  assert.equal(findById(page, 'history-on-two-copilot-cli')?.attrs.title, 'Use Copilot CLI’s version');

  // Shared hash shares one line with combined name, file mark, and Use (accessible name + hover).
  page = openFold(page, 'history-versions-fold-c-dup');
  const dupList = findById(page, 'history-versions-list-c-dup')!;
  const dupLines = dupList.children as FakeNode[];
  assert.deepEqual(dupLines.map(li => [
    textOf(findNode(li, el => el.classList.contains('history-version-who'))),
    findNode(li, el => el.classList.contains('row-file-btn'))?.attrs.title,
    textOf(findNode(li, el => el.classList.contains('btn'))),
    findNode(li, el => el.classList.contains('btn'))?.attrs['aria-label'],
    findNode(li, el => el.classList.contains('btn'))?.attrs.title,
  ]), [
    ['Copilot CLI and Pi’s version', 'Read Copilot CLI and Pi’s version', 'Use', 'Use Copilot CLI and Pi’s version', 'Use Copilot CLI and Pi’s version'],
    ['OpenCode’s version', 'Read OpenCode’s version', 'Use', 'Use OpenCode’s version', 'Use OpenCode’s version'],
  ]);

  // acting() disables Use with busy title.
  state.busy = 'Syncing…';
  page = draw();
  const busyUse = findById(page, 'history-c-dup-copilot-cli')!;
  assert.deepEqual(['disabled' in busyUse.attrs, busyUse.attrs.title], [true, 'Syncing…']);
  state.busy = undefined;
  forgetHistoryFolds();
});

test('History keyboard Use moves focus to the same row’s next Use, then surviving single link, then row', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.home = makeHome(six, six);
  const madeAt = '2026-11-27T10:00:00.000Z';
  const versions = (hashes: string[]) => hashes.map(hash => ({ hash, at: madeAt, from: { how: 'edited' as const, harness: 'codex-cli' as HarnessId } }));
  state.home.agents.library.reviewer = { key: 'reviewer', name: 'reviewer', on: true, hash: 'w', versions: versions(['w', 'x', 'y', 'z', 'p']), except: [], applied: {}, own: {} };
  const base = { at: madeAt, key: 'agent:reviewer', of: 'agent' as const, item: 'reviewer', orderProved: true };
  state.history.state = 'ready';
  state.history.data = [
    { ...base, id: 'c3', kind: 'conflict', winner: { tool: 'codex-cli', hash: 'w' }, previous: 'p', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }, { tool: 'opencode-cli', hash: 'z' }] },
    { ...base, id: 'ch2', kind: 'chosen', winner: { tool: 'codex-cli', hash: 'w' }, losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] },
  ];
  const pressKey = (id: string) => { const el = findById(rendered, id)!; el.focus(); el.onclick?.({ detail: 0, stopPropagation() {} }); };

  // 3→2: focuses next Use in same row.
  openFold(draw(), 'history-versions-fold-c3');
  onRestore = choice => { if (choice) state.home!.agents.library.reviewer!.hash = choice; };
  pressKey('history-c3-copilot-cli');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'history-c3-pi-cli');

  // 2→1: focuses surviving single link; 1→0 (no choice left): focuses row with tabIndex -1.
  state.home.agents.library.reviewer.hash = 'w';
  openFold(draw(), 'history-versions-fold-ch2');
  pressKey('history-ch2-copilot-cli');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'history-ch2-pi-cli');
  onRestore = choice => {
    state.home!.agents.library.reviewer!.hash = choice!;
    state.home!.agents.library.reviewer!.versions = versions(['w', choice!]);
  };
  pressKey('history-ch2-pi-cli');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual([(document.activeElement as unknown as FakeNode)?.attrs.id, findById(rendered, 'history-row-ch2')?.tabIndex], ['history-row-ch2', -1]);
  onRestore = undefined;
  forgetHistoryFolds();
});

const at = '2026-11-27T10:00:00.000Z';
const entry = (id: string, key: string, kind: 'on' | 'off' | 'deleted', minutes: number): HistoryEvent => ({ id, at: new Date(Date.parse(at) + minutes * 60_000).toISOString(),
  key, of: 'skill', item: key, kind, cause: 'switch', losers: [{ tool: 'claude-cli', hash: 'n' }], orderProved: true });
/**
 * A home whose library holds notes, Off, and gone, deleted (a tombstone), of which Claude Code still holds a found copy; draft
 * it has no record of. Each named in History, notes twice.
 */
function markedHome() {
  forgetHistoryFolds();
  state.home = makeHome(six, six);
  const held = { key: 'notes', name: 'notes', hash: 'n', versions: [], except: [], applied: {}, own: {} };
  state.home.snapshots = [{ harness: 'claude-cli', skills: [{ folder: 'gone', directory: '/found/gone', realDirectory: '/found/gone', rootLabel: '~/.claude/skills' }] }] as unknown as HomeView['snapshots'];
  state.home.skills = { ...state.home.skills, items: [{ key: 'notes', name: 'notes', on: false, copies: {}, except: [] }, { key: 'gone', name: 'gone', copies: {}, except: [] }],
    library: { notes: { ...held, on: false }, gone: { ...held, key: 'gone', name: 'gone', on: false, deleted: { at } } } } as unknown as HomeView['skills'];
  const entries = [entry('notes-on', 'notes', 'on', 0), entry('notes-off', 'notes', 'off', 1), entry('gone-deleted', 'gone', 'deleted', 2), entry('draft-off', 'draft', 'off', 2.5)];
  state.history.state = 'ready';
  state.history.data = entries;
  let page = draw();
  return { entries, draw: () => (page = draw()),
    inRow: (id: string, part: string) => findNode(findById(page, `history-row-${id}`), el => el.classList.contains(part)),
    name: (id: string) => findNode(findById(page, `history-row-${id}`), el => el.tag === 'strong')?.attrs.title };
}

test('History marks a name Central Knot holds now, and one it deleted (its last version kept); the name of one it no longer holds is muted and says so, one with no record has no mark; a file opens under the row pressed, stays there through a newer entry, and goes with its row', () => {
  const marked = markedHome(), { entries, inRow, name } = marked;
  assert.deepEqual(['notes-on', 'notes-off', 'gone-deleted', 'draft-off'].map(id => [!!inRow(id, 'row-file-btn'), name(id)]),
    [[true, 'notes'], [true, 'notes'], [true, 'gone: no longer in Central Knot'], [false, 'draft: no longer in Central Knot']]);
  inRow('notes-on', 'row-file-btn')!.click();
  marked.draw();
  assert.deepEqual(['notes-on', 'notes-off'].map(id => !!inRow(id, 'details-file-only')), [true, false]);
  state.history.data = [...entries, entry('notes-on-again', 'notes', 'on', 3)];
  marked.draw();
  assert.deepEqual(['notes-on', 'notes-off', 'notes-on-again'].map(id => !!inRow(id, 'details-file-only')), [true, false, false]);
  // Keep shortened past its row, another row of notes still drawn: the file goes with its row, and does not come back with it.
  state.history.data = entries.slice(1);
  marked.draw();
  state.history.data = entries;
  assert.equal(findNode(marked.draw(), el => el.classList.contains('details-file-only')), undefined);
  // Shortened until no entry is left: the same.
  inRow('notes-off', 'row-file-btn')!.click();
  state.history.data = [];
  marked.draw();
  state.history.data = entries;
  assert.equal(findNode(marked.draw(), el => el.classList.contains('details-file-only')), undefined);
  // A stored file that holds one entry twice: History draws, the first of the two rows has the mark, and its file opens there.
  state.history.data = [entries[0], entries[0]];
  const page = marked.draw();
  const all = (node: unknown, part: string): FakeNode[] => (!node || typeof node !== 'object' ? []
    : [...((node as FakeNode).classList?.contains(part) ? [node as FakeNode] : []), ...((node as FakeNode).children ?? []).flatMap(child => all(child, part))]);
  assert.equal(all(page, 'row-file-btn').length, 1);
  all(page, 'row-file-btn')[0]!.click();
  assert.equal(all(draw(), 'details-file-only').length, 1);
});

test('History: a deleted item restored while its last version kept is open under its row: its mark is the current version’s, and the kept one closes', () => {
  const marked = markedHome(), { inRow } = marked;
  inRow('gone-deleted', 'row-file-btn')!.click();
  marked.draw();
  assert.equal(!!inRow('gone-deleted', 'details-file-only'), true);
  // Restore lifts the tombstone (librarypass.ts): the item is held again, at the version it kept.
  delete (state.home!.skills.library.gone as { deleted?: unknown }).deleted;
  marked.draw();
  assert.deepEqual([!!inRow('gone-deleted', 'details-file-only'), inRow('gone-deleted', 'row-file-btn')?.attrs.id], [false, 'file-skills-gone-gone-deleted']);
});

test('History result band naming one item marks its bold name, tints the row it describes, opens its text in .bands under the band, and closes when the band goes', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.home = makeHome(six, six);
  const active = { key: 'active-skill', name: 'active-skill', on: true, hash: 'v-copilot', versions: [], except: [], applied: {}, own: {} };
  state.home.skills = { ...state.home.skills, items: [{ key: 'active-skill', name: 'active-skill', on: true, copies: {}, except: [] }], library: { 'active-skill': active } } as unknown as HomeView['skills'];
  state.history.state = 'ready';
  state.history.data = [entry('ev-use', 'active-skill', 'on', 0)];
  state.outcome = { page: 'history', item: 'active-skill', rows: [{ kind: 'skills', key: 'active-skill' }], historyBand: true,
    text: 'active-skill: Copilot CLI’s version is now current.', undo: { id: 'ev-use', label: 'Undo' } };
  let page = draw();
  const band = findNode(page, el => el.classList.contains('band-done'));
  const mark = findById(band, 'file-skills-active-skill-band');
  assert.ok(mark, 'single-item History band carries the item’s file mark');
  assert.equal(textOf(findNode(band, el => el.classList.contains('band-text'))), 'active-skill: Copilot CLI’s version is now current.');
  assert.equal(textOf(findById(band, 'outcome-undo')), 'Undo');
  assert.equal(findById(page, 'history-row-ev-use')?.classList.contains('history-band-row'), true, 'band tints the row it describes');
  assert.equal(findById(page, 'history-row-ev-use')?.classList.contains('file-anchored'), false);
  mark.click();
  await new Promise(resolve => setImmediate(resolve));
  page = draw();
  const bands = findNode(page, el => el.classList.contains('bands'))!;
  const bandChildren = bands.children.filter((child): child is FakeNode => !!child && typeof child === 'object');
  const panel = bandChildren.at(-1);
  assert.equal(panel?.attrs.id, 'file-panel-history', 'band panel opens in .bands, under the band');
  assert.equal(findById(findById(page, 'history-scroll'), 'file-panel-history'), undefined, 'scroll does not hold the band’s panel');
  assert.equal(textOf(findNode(panel, el => el.tag === 'pre')), 'active-skill@v-copilot current text.');
  assert.equal(findNode(findById(page, 'history-row-ev-use'), el => el.classList.contains('details-file-only')), undefined, 'row does not hold the band’s panel');
  // Closing the band closes its open panel and clears the row tint.
  findById(page, 'outcome-dismiss')!.click();
  page = draw();
  assert.deepEqual([findById(page, 'file-panel-history'), findById(page, 'history-row-ev-use')?.classList.contains('history-band-row')], [undefined, false]);
  // A status-bar-only outcome (no band shown) also closes an open band panel and clears the row tint.
  state.outcome = { page: 'history', item: 'active-skill', rows: [{ kind: 'skills', key: 'active-skill' }], historyBand: true, undo: { id: 'ev-use', label: 'Undo' }, text: 'active-skill: Copilot CLI’s version is now current.' };
  findById(draw(), 'file-skills-active-skill-band')!.click();
  assert.ok(findById(draw(), 'file-panel-history'));
  state.outcome = { page: 'history', item: 'active-skill', rows: [{ kind: 'skills', key: 'active-skill' }], undo: { id: 'ev-use', label: 'Undo' }, text: 'active-skill: undone.' };
  page = draw();
  assert.deepEqual([findById(page, 'file-panel-history'), findById(page, 'history-row-ev-use')?.classList.contains('history-band-row')], [undefined, false]);
  state.outcome = undefined;
});

test('History band after Use names the pressed version choice with Undo, groups shared tools, keeps the new row’s sentence, and leaves refusals as today', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const madeAt = '2026-11-27T10:00:00.000Z';
  const versions = [
    { hash: 'w', at: madeAt, from: { how: 'edited' as const, harness: 'codex-cli' as HarnessId } },
    { hash: 'x', at: madeAt, from: { how: 'edited' as const, harness: 'copilot-cli' as HarnessId } },
    { hash: 'y', at: madeAt, from: { how: 'edited' as const, harness: 'pi-cli' as HarnessId } },
    { hash: 'p', at: madeAt, from: { how: 'found' as const, harness: 'claude-cli' as HarnessId } },
  ];
  state.home.skills.library['active-skill'] = { key: 'active-skill', name: 'active-skill', on: true, hash: 'w', versions, except: [], applied: {}, own: {} };
  const base = { at: madeAt, key: 'active-skill', of: 'skill' as const, item: 'active-skill', kind: 'conflict' as const, winner: { tool: 'codex-cli' as HarnessId, hash: 'w' }, previous: 'p', orderProved: true };
  state.history.state = 'ready';
  state.history.data = [
    { ...base, id: 'c1', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] },
    { ...base, id: 'c-shared', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'x' }] },
  ];
  let seq = 0;
  onRestore = choice => {
    const id = `made-${++seq}`;
    state.home!.skills.library['active-skill']!.hash = choice!;
    state.history.data = [...state.history.data!, {
      id, at: madeAt, key: 'active-skill', of: 'skill', item: 'active-skill', kind: 'current', version: choice!, previous: 'w',
      losers: [{ tool: 'claude-cli', hash: 'w' }, { tool: 'codex-cli', hash: 'w' }], orderProved: true,
    }];
    return { results: [], harnessWrites: 2, reloads: [], made: [id] };
  };
  const clickUse = async (id: string) => {
    findById(rendered, id)!.onclick?.({ detail: 1, stopPropagation() {} });
    await new Promise(resolve => setTimeout(resolve, 10));
    return draw();
  };
  openFold(draw(), 'history-versions-fold-c1');
  let page = await clickUse('history-c1-copilot-cli');
  assert.equal(textOf(findNode(page, el => el.classList.contains('band-text'))), 'active-skill: Copilot CLI’s version is now current.');
  assert.equal(textOf(findById(page, 'outcome-undo')), 'Undo');
  assert.equal(findById(page, 'history-row-made-1')?.classList.contains('history-band-row'), true);
  assert.match(textOf(findNode(findById(page, 'history-row-made-1'), el => el.classList.contains('history-about'))), /^Copilot CLI’s version \(.*\) was made current, in Claude Code and Codex\.$/);

  state.home.skills.library['active-skill']!.hash = 'w';
  draw();
  page = await clickUse('history-c-shared-copilot-cli');
  assert.equal(textOf(findNode(page, el => el.classList.contains('band-text'))), 'active-skill: Copilot CLI and Pi’s version is now current.');
  assert.equal(textOf(findById(page, 'outcome-undo')), 'Undo');

  state.home.skills.library['active-skill']!.hash = 'w';
  draw();
  onRestore = () => ({ results: [], harnessWrites: 0, reloads: [], made: [], stopped: 'That version is no longer in Central Knot’s store, so it can’t be made current.' });
  page = await clickUse('history-c1-copilot-cli');
  assert.deepEqual([
    textOf(findNode(page, el => el.classList.contains('band-text'))),
    findById(page, 'outcome-undo'),
    !!findNode(page, el => el.classList.contains('tone-warning')),
  ], ['active-skill: That version is no longer in Central Knot’s store, so it can’t be made current.', undefined, true]);
  onRestore = undefined;
  state.outcome = undefined;
  forgetHistoryFolds();
});

test('History Undo of Use the plugin’s with a held give-back shows the warning band on History, while non-History status-bar warnings stay in the status bar', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const madeAt = '2026-11-27T10:00:00.000Z';
  const versions = [
    { hash: 'a', at: madeAt, from: { how: 'found' as const, harness: 'opencode-cli' as HarnessId } },
    { hash: 'b', at: madeAt, from: { how: 'source' as const, link: 'plugin:kit@team' } },
  ];
  state.home.mcp.library.maps = { key: 'maps', name: 'maps', on: true, hash: 'b', source: 'plugin:kit@team', versions, except: [], applied: { 'pi-cli': 'b', 'opencode-cli': 'a' }, own: {} };
  const took: HistoryEvent = {
    id: 'took-1', at: madeAt, key: 'mcp:maps', of: 'mcp', item: 'maps', kind: 'edit', cause: 'plugin-taken',
    previous: 'a', version: 'b', link: 'plugin:kit@team',
    took: { on: true, except: ['pi-cli'], copies: { 'opencode-cli': 'a' } },
    losers: [{ tool: 'pi-cli', hash: 'pi-own' }], orderProved: true,
  };
  state.history.state = 'ready';
  state.history.data = [took];
  onRestore = () => {
    state.home!.mcp.library.maps = { key: 'maps', name: 'maps', on: true, hash: 'a', versions, except: ['pi-cli'], applied: { 'opencode-cli': 'a' }, own: {} };
    state.history.data = [
      { ...took, undoneBy: 'undone-1' },
      { id: 'undone-1', at: '2026-11-27T10:01:00.000Z', key: 'mcp:maps', of: 'mcp', item: 'maps', kind: 'current', cause: 'plugin-taken', previous: 'b', version: 'a', losers: [], orderProved: true },
    ];
    return {
      results: [{ item: 'maps', harness: 'pi-cli', outcome: 'held', message: 'Couldn’t put Pi’s own copy back: it keeps the copy it has.' }],
      harnessWrites: 0, reloads: [], made: ['undone-1'],
    };
  };
  draw();
  const undoBtn = findById(rendered, 'history-took-1');
  assert.ok(undoBtn, 'History row offers Undo for the plugin-taken entry');
  undoBtn.onclick?.({ detail: 1, stopPropagation() {} });
  await new Promise(resolve => setTimeout(resolve, 10));
  const page = draw();
  const band = findNode(page, el => el.classList.contains('band-done'));
  assert.equal(saidInStatusBar(state.outcome!), false, 'refused History Undo must not be routed to the status bar');
  assert.ok(band, 'warning band renders on History');
  assert.equal(!!findNode(band, el => el.classList.contains('tone-warning')), true, 'band shows warning icon');
  assert.equal(findById(band, 'outcome-undo'), undefined, 'plugin-taken Undo has no Restore button');
  assert.equal(textOf(findNode(band, el => el.classList.contains('band-text'))), 'maps: your version is current again. Couldn’t put Pi’s own copy back: it keeps the copy it has.');
  // A non-History status-bar warning (e.g. Plugins’ feed check) stays in the status bar.
  assert.equal(saidInStatusBar({ page: 'plugins', item: 'team', warn: true, text: 'Newer team couldn’t be used. The ones here stay in use.' }), true);
  onRestore = undefined;
  state.outcome = undefined;
  forgetHistoryFolds();
});

test('History Find narrows by item name across days, clears on Escape/Clear/Clear Find, keeps actions working while narrowed, and resets on leave', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const today = new Date();
  const atOffset = (daysAgo: number, mins: number) =>
    new Date(new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 12, 0, 0).getTime() - mins * 60_000).toISOString();
  const versions = ['w', 'x', 'y', 'p'].map(hash => ({ hash, at: atOffset(0, 10), from: { how: 'edited' as const, harness: 'codex-cli' as HarnessId } }));
  state.home.snapshots = [{ harness: 'pi-cli', cliVersion: '1.0', skills: [] }] as unknown as HomeView['snapshots'];
  state.home.skills = {
    ...state.home.skills,
    items: [{ key: 'legacy-skill', name: 'legacy-skill', on: true, copies: {}, except: [] }],
    library: { 'legacy-skill': { key: 'legacy-skill', name: 'legacy-skill', on: true, hash: 'w', versions, except: [], applied: {}, own: {} } },
  } as unknown as HomeView['skills'];
  const events: HistoryEvent[] = [];
  const push = (id: string, item: string, daysAgo: number, mins: number, extra: Partial<HistoryEvent> = {}) =>
    events.push({ id, at: atOffset(daysAgo, mins), key: item, of: 'skill', item, kind: 'on', cause: 'switch', version: 'w', losers: [{ tool: 'codex-cli', hash: '' }], orderProved: true, ...extra });
  // 40 entries across 3 days: 6 for legacy-skill (4 today, 0 yesterday, 2 three days ago).
  for (let i = 0; i < 12; i++) push(`d3-${i}`, `other-old-${i}`, 3, 20 + i);
  push('leg-d3-a', 'legacy-skill', 3, 130);
  push('leg-d3-b', 'legacy-skill', 3, 125);
  for (let i = 0; i < 14; i++) push(`d1-${i}`, `yesterday-item-${i}`, 1, 10 + i);
  for (let i = 0; i < 8; i++) push(`d0-${i}`, `today-item-${i}`, 0, 30 + i);
  push('leg-d0-1', 'legacy-skill', 0, 20);
  push('leg-d0-2', 'legacy-skill', 0, 15);
  push('leg-clash', 'legacy-skill', 0, 10, { kind: 'conflict', winner: { tool: 'codex-cli', hash: 'w' }, previous: 'p', losers: [{ tool: 'copilot-cli', hash: 'x' }, { tool: 'pi-cli', hash: 'y' }] });
  push('leg-undo', 'legacy-skill', 0, 5, { kind: 'edit', winner: { tool: 'codex-cli', hash: 'w' }, previous: 'p', losers: [{ tool: 'pi-cli', hash: 'p' }] });
  state.history.state = 'ready';
  state.history.data = events;

  const type = (value: string) => {
    const input = findById(rendered, 'history-find') as (FakeNode & { oninput?: (e: unknown) => void }) | undefined;
    assert.ok(input, 'expected #history-find');
    input.oninput?.({ target: { value } });
    return rendered!;
  };
  const rowsIn = (page: FakeNode) => page.querySelectorAll('.history-row');
  const daysIn = (page: FakeNode) => page.querySelectorAll('.history-day').map(textOf);

  // Example 1: 40 entries, 6 for legacy-skill; case-insensitive match hides days with none and computes times on filtered rows.
  let page = draw();
  assert.equal(findById(page, 'history-find')?.attrs.placeholder, 'Search events');
  const whenOf = (root: FakeNode, id: string) => textOf(findNode(findById(root, `history-row-${id}`), el => el.classList.contains('history-when')));
  const d3Time = whenOf(page, 'leg-d3-b');
  assert.notEqual(d3Time, whenOf(page, 'd0-7'));
  assert.equal(rowsIn(page).length, 40);
  assert.equal(daysIn(page).length, 3);
  page = type('LEGACY');
  assert.equal(rowsIn(page).length, 6);
  assert.equal(textOf(findById(page, 'history-find-count')), '6 of 40');
  assert.equal(daysIn(page).length, 2);
  assert.equal(daysIn(page).includes('Yesterday'), false);
  assert.equal(whenOf(page, 'leg-d3-b'), d3Time);
  // Search also matches sentence text and affected tools.
  assert.equal(rowsIn(type('Turned')).length, 38);
  assert.equal(rowsIn(type('codex')).length, 40);

  // Example 2: Escape clears and keeps focus in the box; Escape when empty does not preventDefault; Clear button does the same.
  page = type('legacy');
  const esc = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  (findById(page, 'history-find') as FakeNode & { onkeydown?: (e: unknown) => void }).onkeydown?.(esc);
  assert.deepEqual([esc.defaultPrevented, rowsIn(rendered!).length, (findById(rendered!, 'history-find') as unknown as { value?: string })?.value, findById(rendered!, 'history-find-count'), (document.activeElement as unknown as FakeNode)?.attrs.id],
    [true, 40, '', undefined, 'history-find']);
  const emptyEsc = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  (findById(rendered!, 'history-find') as FakeNode & { onkeydown?: (e: unknown) => void }).onkeydown?.(emptyEsc);
  assert.equal(emptyEsc.defaultPrevented, false);
  page = type('legacy');
  findById(page, 'history-find-clear')!.click();
  assert.deepEqual([rowsIn(rendered!).length, (findById(rendered!, 'history-find') as unknown as { value?: string })?.value, (document.activeElement as unknown as FakeNode)?.attrs.id], [40, '', 'history-find']);

  // Example 3: zzz shows Nothing matches with Clear Find; clicking restores whole list.
  page = type('zzz');
  assert.deepEqual([rowsIn(page).length, textOf(findById(page, 'history-find-count')), textOf(findNode(page, el => el.classList.contains('empty-title'))), textOf(findNode(page, el => el.classList.contains('empty-body'))), textOf(findById(page, 'history-find-clear-empty'))],
    [0, '0 of 40', 'Nothing matches', '“zzz”', 'Clear Find']);
  findById(page, 'history-find-clear-empty')!.click();
  assert.deepEqual([rowsIn(rendered!).length, (document.activeElement as unknown as FakeNode)?.attrs.id], [40, 'history-find']);

  // Example 4: while narrowed, file mark, kept-versions list, Undo, and band with mark all work, keeping the filter and showing the new matching row.
  page = type('legacy');
  findNode(findById(page, 'history-row-leg-d0-1'), el => el.classList.contains('row-file-btn'))!.click();
  assert.equal(!!findNode(findById(rendered!, 'history-row-leg-d0-1'), el => el.classList.contains('details-file-only')), true);
  page = openFold(rendered!, 'history-versions-fold-leg-clash');
  assert.ok(findById(page, 'history-versions-list-leg-clash'));
  let restored = 0;
  assert.equal(textOf(findById(page, 'history-leg-undo')), 'Undo');
  onRestore = () => {
    restored += 1;
    state.home!.skills.library['legacy-skill']!.hash = 'p';
    state.history.data = [
      ...state.history.data!.map(ev => (ev.id === 'leg-undo' ? { ...ev, undoneBy: 'leg-undone' } : ev)),
      { id: 'leg-undone', at: atOffset(0, 1), key: 'legacy-skill', of: 'skill', item: 'legacy-skill', kind: 'current', version: 'p', previous: 'w', losers: [{ tool: 'pi-cli', hash: 'w' }], orderProved: true },
    ];
    return { results: [], harnessWrites: 1, reloads: [{ tool: 'pi-cli', kind: 'skill', on: true }], made: ['leg-undone'] };
  };
  findById(page, 'history-leg-undo')!.onclick?.({ detail: 1, stopPropagation() {} });
  await new Promise(resolve => setTimeout(resolve, 10));
  page = draw();
  assert.equal(restored, 1);
  assert.ok(findNode(page, el => el.classList.contains('band-done')));
  findById(page, 'file-skills-legacy-skill-band')!.click();
  assert.ok(findById(findNode(draw(), el => el.classList.contains('bands')), 'file-panel-history'));
  assert.equal((findById(rendered!, 'history-find') as unknown as { value?: string })?.value, 'legacy');
  assert.equal(textOf(findById(rendered!, 'history-find-count')), '7 of 41');
  assert.equal(rowsIn(rendered!)[0]?.attrs.id, 'history-row-leg-undone');

  // Example 5: leaving History resets Find so returning shows the whole list.
  forgetHistoryFolds();
  page = draw();
  assert.deepEqual([rowsIn(page).length, (findById(page, 'history-find') as unknown as { value?: string })?.value], [41, '']);
  onRestore = undefined;
  state.outcome = undefined;
});

test('History Find does not flash an older row brought to index 0, while keeping .row-flash on the actual newest entry', () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const now = Date.now();
  const recent = (id: string, item: string, msAgo: number): HistoryEvent => ({
    id, at: new Date(now - msAgo).toISOString(), key: item, of: 'skill', item, kind: 'on', cause: 'switch',
    version: 'w', losers: [{ tool: 'codex-cli', hash: '' }], orderProved: true,
  });
  state.history.state = 'ready';
  state.history.data = [recent('older-ev', 'older-skill', 2000), recent('newest-ev', 'newest-skill', 1000)];
  const type = (value: string) => {
    (findById(rendered, 'history-find') as FakeNode & { oninput?: (e: unknown) => void }).oninput?.({ target: { value } });
    return rendered!;
  };
  let page = draw();
  assert.deepEqual([findById(page, 'history-row-newest-ev')?.classList.contains('row-flash'), findById(page, 'history-row-older-ev')?.classList.contains('row-flash')], [true, false]);
  page = type('older');
  assert.equal(findById(page, 'history-row-older-ev')?.classList.contains('row-flash'), false);
  page = type('newest');
  assert.equal(findById(page, 'history-row-newest-ev')?.classList.contains('row-flash'), true);
  forgetHistoryFolds();
});

test('History says every time in minutes, under its day: two rows six seconds apart in one minute both read that minute, and the list’s order says which came first', () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const today = new Date();
  const at = (daysAgo: number, seconds: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 20, 20, seconds).toISOString();
  const event = (id: string, item: string, when: string): HistoryEvent => ({ id, at: when, key: item, of: 'skill', item, kind: 'on', cause: 'switch', version: 'w', losers: [{ tool: 'codex-cli', hash: '' }], orderProved: true });
  state.history.state = 'ready';
  state.history.data = [event('yesterday', 'older-skill', at(1, 0)), event('first', 'draft-rfc', at(0, 51)), event('second', 'notes', at(0, 57))];
  const page = draw();
  const rows = page.querySelectorAll('.history-row').map(row => [row.attrs.id, textOf(findNode(row, el => el.classList.contains('history-when')))]);
  assert.deepEqual(rows.map(([id]) => id), ['history-row-second', 'history-row-first', 'history-row-yesterday'], 'newest first');
  assert.ok(rows.every(([, when]) => /^\d{1,2}:\d{2}(\s?[AP]M)?$/.test(when!)), `every time in minutes, none to the second: ${JSON.stringify(rows)}`);
  assert.equal(rows[0]![1], rows[1]![1], 'the two rows in one minute read alike');
  forgetHistoryFolds();
});

test('History renders muted status on unmarked reversed whole-item switch rows only, without mutating events or adding .history-undone', () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.outcome = undefined;
  state.home = makeHome(six, six);
  const at = '2026-11-27T10:00:00.000Z';
  const libItem = (key: string, on: boolean, extra: Record<string, unknown> = {}) => ({
    key, name: key, on, hash: 'w',
    versions: [{ hash: 'w', at, from: { how: 'found', harness: 'claude-cli' } }],
    except: [], applied: {}, own: {}, ...extra,
  });
  Object.assign(state.home.skills.library, {
    'now-on': libItem('now-on', true),
    'now-off': libItem('now-off', false),
    'tombstone-on': libItem('tombstone-on', true, { deleted: { at } }),
    'except-codex': libItem('except-codex', true, { except: ['codex-cli'] }),
    'except-pi': libItem('except-pi', true, { except: ['pi-cli'] }),
    'except-none': libItem('except-none', true, { except: [] }),
  });
  const base = { at, of: 'skill' as const, losers: [], orderProved: true };
  const events: HistoryEvent[] = [
    // Both directions of unmarked reversed whole-item switches.
    { ...base, id: 'sup-off', key: 'now-on', item: 'now-on', kind: 'off', cause: 'switch' },
    { ...base, id: 'sup-on', key: 'now-off', item: 'now-off', kind: 'on', cause: 'switch' },
    // Unchanged state keeps its existing action button.
    { ...base, id: 'same-off', key: 'now-off', item: 'now-off', kind: 'off', cause: 'switch' },
    { ...base, id: 'same-on', key: 'now-on', item: 'now-on', kind: 'on', cause: 'switch' },
    // Missing item and deleted tombstone with matching opposite bit get no inferred status.
    { ...base, id: 'missing-item', key: 'no-such-skill', item: 'no-such-skill', kind: 'off', cause: 'switch' },
    { ...base, id: 'tombstone-off', key: 'tombstone-on', item: 'tombstone-on', kind: 'off', cause: 'switch' },
    // Scoped, multi-tool keep-out, in-line, take-in, and tookFrom rows get no inferred status.
    { ...base, id: 'only-off', key: 'now-on', item: 'now-on', kind: 'off', cause: 'switch', only: 'codex-cli' },
    { ...base, id: 'except-only', key: 'except-codex', item: 'except-codex', kind: 'off', cause: 'switch', exceptOnly: true, wasExcept: ['codex-cli'], nowExcept: ['pi-cli'] },
    { ...base, id: 'inline-off', key: 'now-on', item: 'now-on', kind: 'off', cause: 'in-line' },
    { ...base, id: 'found-on', key: 'now-off', item: 'now-off', kind: 'on', cause: 'found' },
    { ...base, id: 'sync-on', key: 'now-off', item: 'now-off', kind: 'on', cause: 'sync-everything' },
    { ...base, id: 'took-from-on', key: 'now-off', item: 'now-off', kind: 'on', cause: 'switch', tookFrom: [{ tool: 'claude-cli', hash: 'gone' }] },
    // Recorded keep-out snapshots: both recorded + matching passes (including empty arrays); mismatched or half-recorded fails.
    { ...base, id: 'keep-match', key: 'except-codex', item: 'except-codex', kind: 'off', cause: 'switch', wasExcept: ['codex-cli'], nowExcept: [] },
    { ...base, id: 'keep-empty-match', key: 'except-none', item: 'except-none', kind: 'off', cause: 'switch', wasExcept: [], nowExcept: ['codex-cli'] },
    { ...base, id: 'keep-mismatch', key: 'except-pi', item: 'except-pi', kind: 'off', cause: 'switch', wasExcept: ['codex-cli'], nowExcept: [] },
    { ...base, id: 'keep-half-was', key: 'except-none', item: 'except-none', kind: 'off', cause: 'switch', wasExcept: [] },
    { ...base, id: 'keep-half-now', key: 'except-none', item: 'except-none', kind: 'off', cause: 'switch', nowExcept: [] },
    // A switch reversed by its own action on History is marked .history-undone and says Undone (a later switch's says Turned back on, above).
    { ...base, id: 'marked-off', key: 'now-on', item: 'now-on', kind: 'off', cause: 'switch', undoneBy: 'restore-1' },
    // A keep-out change in several tools at once, Undone: the item stayed On, so it says Undone, not Turned back on.
    { ...base, id: 'marked-except-only', key: 'except-codex', item: 'except-codex', kind: 'off', cause: 'switch', exceptOnly: true, wasExcept: ['pi-cli'], nowExcept: ['codex-cli'], undoneBy: 'restore-2' },
  ];
  state.history.state = 'ready';
  state.history.data = events;

  const page = draw();
  const inspect = (id: string) => {
    const row = findById(page, `history-row-${id}`)!;
    const acts = findNode(row, el => el.classList.contains('history-actions'))!;
    return {
      undone: row.classList.contains('history-undone'),
      done: textOf(findNode(acts, el => el.classList.contains('history-done'))) || null,
      btn: textOf(findNode(acts, el => el.tag === 'button')) || null,
    };
  };

  for (const [id, expected] of [
    ['sup-off', { undone: false, done: 'Turned back on', btn: null }],
    ['sup-on', { undone: false, done: 'Turned back off', btn: null }],
    ['same-off', { undone: false, done: null, btn: 'Turn it on' }],
    ['same-on', { undone: false, done: null, btn: 'Turn it off' }],
    ['missing-item', { undone: false, done: null, btn: null }],
    ['tombstone-off', { undone: false, done: null, btn: null }],
    ['only-off', { undone: false, done: null, btn: null }],
    ['except-only', { undone: false, done: null, btn: null }],
    ['inline-off', { undone: false, done: null, btn: null }],
    ['found-on', { undone: false, done: null, btn: null }],
    ['sync-on', { undone: false, done: null, btn: null }],
    ['took-from-on', { undone: false, done: null, btn: null }],
    ['keep-match', { undone: false, done: 'Turned back on', btn: null }],
    ['keep-empty-match', { undone: false, done: 'Turned back on', btn: null }],
    ['keep-mismatch', { undone: false, done: null, btn: null }],
    ['keep-half-was', { undone: false, done: null, btn: null }],
    ['keep-half-now', { undone: false, done: null, btn: null }],
    ['marked-off', { undone: true, done: 'Undone', btn: null }],
    ['marked-except-only', { undone: true, done: 'Undone', btn: null }],
  ] as [string, { undone: boolean; done: string | null; btn: string | null }][]) {
    assert.deepEqual(inspect(id), expected, id);
  }
  // Unmarked events are never mutated.
  assert.equal(events.find(e => e.id === 'sup-off')!.undoneBy, undefined);
  assert.equal(events.find(e => e.id === 'sup-on')!.undoneBy, undefined);
  forgetHistoryFolds();
});

test('History renders Applied profile with Undo for applied entries while preserving Switched to and Undo switch for switches and older entries', () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.busy = undefined;
  state.home = makeHome(['claude-cli', 'codex-cli'], ['claude-cli', 'codex-cli']);
  state.home.skills.library.draft = {
    key: 'draft', name: 'draft', on: true, hash: 'h',
    versions: [{ hash: 'h', at: '2026-12-02T10:00:00.000Z', from: { how: 'edited', harness: 'claude-cli' } }],
    except: [], applied: {}, own: {},
  };
  state.home.skills.library.notes = {
    key: 'notes', name: 'notes', on: false, hash: 'h',
    versions: [{ hash: 'h', at: '2026-12-02T10:00:00.000Z', from: { how: 'edited', harness: 'claude-cli' } }],
    except: [], applied: {}, own: {},
  };
  const at = '2026-12-02T10:00:00.000Z';
  state.history.state = 'ready';
  state.history.data = [
    { id: 'apply-undoable', at, key: 'profiles:switch', item: 'Everyday', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Everyday', toId: 'everyday', applied: true, on: [{ id: 'skill:draft', name: 'draft' }], off: [] } } as HistoryEvent,
    { id: 'apply-not-undoable', at, key: 'profiles:switch', item: 'Everyday', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Everyday', toId: 'everyday', applied: true, on: [{ id: 'skill:notes', name: 'notes' }], off: [] } } as HistoryEvent,
    { id: 'apply-undo-row', at, key: 'profiles:switch', item: 'Everyday', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Everyday', undoOf: 'apply-prev', applied: true, on: [], off: [{ id: 'skill:draft', name: 'draft' }] } } as HistoryEvent,
    { id: 'switch-undoable', at, key: 'profiles:switch', item: 'Focus', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Focus', toId: 'focus', on: [{ id: 'skill:draft', name: 'draft' }], off: [] } },
    { id: 'switch-undo-row', at, key: 'profiles:switch', item: 'Focus', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Focus', undoOf: 'switch-prev', on: [], off: [{ id: 'skill:draft', name: 'draft' }] } },
    { id: 'legacy-switch', at, key: 'profiles:switch', item: 'Legacy', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Legacy' } },
    { id: 'migrated-switch', at, key: 'profiles:switch', item: 'Old', kind: 'profile', losers: [], orderProved: true,
      profile: { toName: 'Old', migrated: true, on: [], off: [{ id: 'skill:notes', name: 'notes' }] } },
  ];
  const page = draw();
  const rowInfo = (id: string) => {
    const row = findById(page, `history-row-${id}`)!;
    const about = textOf(findNode(row, el => el.classList.contains('history-about')));
    const btn = findById(row, `history-${id}`);
    return { about, btn: btn ? textOf(btn) : null };
  };
  assert.deepEqual(rowInfo('apply-undoable'), { about: 'Applied profile Everyday: 1 item turned on.', btn: 'Undo' });
  assert.deepEqual(rowInfo('apply-not-undoable'), { about: 'Applied profile Everyday: 1 item turned on.', btn: null });
  assert.deepEqual(rowInfo('apply-undo-row'), { about: 'Undid Apply of profile Everyday: 1 item turned off.', btn: null });
  assert.deepEqual(rowInfo('switch-undoable'), { about: 'Switched to Focus: 1 item turned on.', btn: 'Undo switch' });
  assert.deepEqual(rowInfo('switch-undo-row'), { about: 'Undid the switch to Focus: 1 item turned off.', btn: null });
  assert.deepEqual(rowInfo('legacy-switch'), { about: 'Switched to Legacy with each tool’s own switches, before profiles were sets of items.', btn: null });
  assert.deepEqual(rowInfo('migrated-switch'), {
    about: 'Profiles are sets of items now: 1 item Old held off in every tool is off now, and the switches profiles had set in tools are released.',
    btn: 'Undo switch',
  });
  forgetHistoryFolds();
});

test('Legacy Synchronize everything History entries display, label, filter, and bold on Restore as Add found items automatically', async () => {
  forgetHistoryFolds();
  state.page = 'history';
  state.outcome = undefined;
  state.busy = undefined;
  state.home = makeHome(['claude-cli', 'codex-cli'], ['claude-cli', 'codex-cli']);
  state.home.skills.library.notes = {
    key: 'notes', name: 'notes', on: false, hash: 'h1',
    versions: [{ hash: 'h1', at, from: { how: 'found', harness: 'claude-cli' } }],
    except: [], applied: {}, own: {}, deleted: { at },
  };
  const legacyOn: HistoryEvent = {
    id: 'legacy-on', at, key: 'home:everything', item: 'Synchronize everything', kind: 'everything',
    everything: { ruleOn: true }, losers: [], orderProved: true,
  };
  const deletedNote: HistoryEvent = {
    id: 'del-note', at, key: 'notes', of: 'skill', item: 'notes', kind: 'deleted',
    losers: [{ tool: 'codex-cli', hash: 'h1' }], orderProved: true,
  };
  const legacyUndo: HistoryEvent = {
    id: 'legacy-undo', at: '2026-11-27T10:02:00.000Z', key: 'home:everything', item: 'Synchronize everything', kind: 'everything',
    everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['del-note'], left: [], keptIn: [] } }, losers: [], orderProved: true,
  };
  state.history.state = 'ready';
  state.history.data = [legacyOn];

  const page = draw();
  const row = findById(page, 'history-row-legacy-on')!;
  const strong = findNode(row, el => el.tag === 'strong')!;
  const undoBtn = findById(row, 'history-legacy-on')!;
  assert.equal(textOf(strong), 'Add found items automatically');
  assert.equal(strong.attrs.title, 'Add found items automatically');
  assert.equal(undoBtn.attrs['aria-label'], 'Undo Add found items automatically: Turn off ‘Add found items automatically’');

  // Find matches the new display name and does not match the legacy stored string.
  const typeFind = (value: string) => {
    const input = findById(rendered, 'history-find') as unknown as { value: string; oninput?: (e: { target: { value: string } }) => void };
    input.value = value;
    input.oninput?.({ target: input });
    return rendered!;
  };
  assert.ok(findById(typeFind('add found'), 'history-row-legacy-on'));
  assert.equal(findById(typeFind('synchronize'), 'history-row-legacy-on'), undefined);
  typeFind('');

  // Restore on a legacy Undo entry passes the new name through sayEverything and bolds it in outcomeBand.
  const restoredNote: HistoryEvent = {
    id: 'rest-note', at: '2026-11-27T10:03:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'restored',
    losers: [{ tool: 'codex-cli', hash: 'h1' }], orderProved: true,
  };
  state.history.data = [deletedNote, legacyUndo];
  onRestore = () => {
    state.history.data = [deletedNote, { ...legacyUndo, undoneBy: 'rest-note' }, restoredNote];
    return {
      results: [{ item: 'notes', harness: 'claude-cli', outcome: 'written', message: '' }],
      harnessWrites: 1,
      reloads: [{ tool: 'claude-cli', kind: 'mcp', on: true }],
      made: ['rest-note'],
    };
  };
  try {
    await restoreEvent('legacy-undo');
    const restoredOutcome = state.outcome as { item?: string; text?: string } | undefined;
    assert.equal(restoredOutcome?.item, 'Add found items automatically');
    assert.equal(restoredOutcome?.text, 'The ‘Add found items automatically’ setting is back on. Restored 1 item; the switch-on’s Undo takes it back.');
    const withBand = draw();
    const band = findNode(withBand, el => el.attrs['data-outcome'] !== undefined);
    assert.ok(band, 'Restore with reload advice draws outcomeBand on History');
    const bold = findNode(band, el => el.tag === 'strong' && el.classList.contains('item-name'));
    assert.equal(textOf(bold), 'Add found items automatically');

    // Refused Restore on a legacy entry also records the new name.
    state.history.data = [deletedNote, legacyUndo];
    onRestore = () => ({ stopped: 'The home is read-only.', results: [], harnessWrites: 0, reloads: [], made: [] });
    await restoreEvent('legacy-undo');
    const refusedOutcome = state.outcome as { item?: string } | undefined;
    assert.equal(refusedOutcome?.item, 'Add found items automatically');
  } finally {
    onRestore = undefined;
    state.outcome = undefined;
    forgetHistoryFolds();
  }
});

test('Plugin outcomes find the exact linked change under Skills. Whole plugins and MCP reports never offer library Undo.', () => {
  forgetHistoryFolds();
  state.home = makeHome(six, six);
  state.page = 'history';
  const at = new Date().toISOString();
  const event = { at, key: '', losers: [], kind: 'activity' as const, orderProved: true };
  state.history.data = [
    { ...event, id: 'linked', key: 'release-notes', item: 'release-notes', kind: 'edit', of: 'skill', cause: 'source', link: 'plugin:release-helper@team' },
    { ...event, id: 'plugin', item: 'release-helper', activity: { kind: 'plugin', trigger: 'automatic', source: 'team', plugin: 'release-helper', run: 'r',
      reports: [
        { action: 'update', tool: 'claude-cli', outcome: 'updated', changed: true, previousVersion: '1', version: '2', message: 'Updated.' },
        { action: 'update-items', tool: 'pi-cli', outcome: 'failed', message: 'Could not write.', linked: [
          { kind: 'skill', name: 'release-notes', history: 'linked', destinations: [] },
        ] },
      ] } },
    { ...event, id: 'check', item: 'Linear', activity: { kind: 'check', tool: 'codex-cli', names: ['Linear'], answer: { servers: { Linear: { is: 'not-known' } } } } },
    { ...event, id: 'signin', item: 'Linear', activity: { kind: 'signin', tool: 'claude-cli', name: 'Linear', end: { failed: 'stopped' } } },
  ];
  const page = draw();
  assert.equal(page.querySelectorAll('.history-row').length, 3);
  assert.match(textOf(page), /Couldn’t tell/);
  assert.match(textOf(page), /Stopped/);
  assert.match(textOf(page), /Update incomplete · 1 → 2/);
  for (const id of ['plugin', 'check', 'signin']) assert.equal(findById(page, 'history-' + id), undefined);
  const selector = findById(page, 'history-kind') as unknown as { onchange(e: unknown): void };
  selector.onchange({ target: { value: 'Skills' } });
  assert.equal(rendered!.querySelectorAll('.history-row').length, 1);
  findById(rendered, 'history-expand-plugin')!.click();
  assert.match(textOf(findById(rendered, 'history-detail-plugin')), /Automatic update.*Pi.*Could not write/);
  assert.ok(findById(rendered, 'history-row-linked'));
  forgetHistoryFolds();
});

test('Back restores this feed visit. A new visit sees all events, including unfamiliar activity without library controls.', () => {
  forgetHistoryFolds();
  state.home = makeHome(six, six);
  state.page = 'history';
  state.history.state = 'ready';
  const base = { at: new Date().toISOString(), kind: 'activity' as const, losers: [], orderProved: true };
  state.history.data = [
    { ...base, id: 'oldapp', key: 'activity:oldapp', item: 'New action', activity: { kind: 'future' } as unknown as HistoryEvent['activity'] },
    { ...base, id: 'hook', key: 'activity:hook', item: 'SessionStart',
      activity: { kind: 'hook', tool: 'claude-cli', path: 'settings.json', event: 'SessionStart', before: 'old line', after: 'new line' } },
  ];
  const initial = draw();
  assert.match(textOf(initial), /newer version/);
  assert.equal(findById(initial, 'history-oldapp'), undefined);
  const input = findById(initial, 'history-find') as unknown as { oninput(e: unknown): void };
  input.oninput({ target: { value: 'old line' } });
  findById(rendered, 'history-expand-hook')!.click();
  const back = historyVisit();
  forgetHistoryFolds();
  assert.equal(draw().querySelectorAll('.history-row').length, 2);
  back();
  const again = draw();
  assert.equal(again.querySelectorAll('.history-row').length, 1);
  assert.ok(findById(again, 'history-detail-hook'));
  forgetHistoryFolds();
});

test('Long documents compare only their edited span. Empty file changes and a final newline remain distinguishable.', async () => {
  const { changedText, eventDiff } = await import('../src/activityview.ts');
  const edge = 'other line\n'.repeat(2000);
  assert.equal(changedText({ before: edge + 'old\n' + edge, after: edge + 'new\n' + edge }), 'old\nnew');
  assert.equal(textOf(eventDiff('d', { before: '', after: null })), 'Empty file removed');
  assert.equal(textOf(eventDiff('c', { before: null, after: '' })), 'Empty file created');
  assert.equal(textOf(eventDiff('n', { before: 'one', after: 'one\n' })), 'Final newline added');
});
