// Library Used cell words by Sort (matrix.ts usedCellWords), reload step rendering (reloadLines), row-hiding rules (matrix.ts tableOf), tool-tab single mark, What the marks mean disclosure, section jump and docked description priority.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyAgents, agentsView } from '../src/agents.ts';
import { applyServers, serversView } from '../src/servers.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import type { ShareContext } from '../src/share.ts';
import { dayWords, DAY_MS } from '../src/model.ts';
import { newItem, type LibraryItem } from '../src/library.ts';
import { destinationResult } from '../src/destinations.ts';
import { switchDrawn } from '../src/libraryrow.ts';
import { pin, type RowOrder } from '../src/itemrow.ts';
import { copilotByName } from '../src/pluginswitch.ts';
import { reloadAdvice } from '../src/reload.ts';
import type { Outcome } from '../src/app.ts';
import type { LineAim } from '../src/pluginstate.ts';
import { icons } from '../src/icons.ts';
import { pluginLink } from '../src/sourcelink.ts';
import type { Change, HarnessId, HistoryEvent, HomeView, ItemNotice, LibraryFacts, OfferedPart, PluginDetail, PluginsView, ToolCopy } from '../src/types.ts';
import { resetPageData } from '../src/pagedata.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let nextRefresh: (() => Promise<HomeView | null>) | undefined;
let nextLook: (() => Promise<HomeView | null>) | undefined;
let nextSearch: ((text: string) => Promise<{ ready: boolean; home: string; readId?: number; rows: { id: string; excerpt?: string; kind?: 'skill' | 'mcp' | 'agent'; item?: { kind: 'skill' | 'mcp' | 'agent'; name: string; description: string; plugin: string; marketName: string; source: string } }[] }>) | undefined;
let searchPublished: (() => void) | undefined;
let nextPlugins: ((fresh?: boolean, readId?: number, local?: boolean) => Promise<unknown>) | undefined;
let nextPluginDetail: ((source: string, plugin: string, local?: boolean) => Promise<PluginDetail | null>) | undefined;
let nextTurnPlugin: ((...args: unknown[]) => Promise<unknown>) | undefined;
let nextUndoPluginTurn: ((...args: unknown[]) => Promise<unknown>) | undefined;
let nextApplySkills: ((changes: Change[]) => Promise<unknown>) | undefined;
let nextApplyServers: ((changes: Change[]) => Promise<unknown>) | undefined;
let nextApplyAgents: ((changes: Change[]) => Promise<unknown>) | undefined;
let drawnTree: FakeNode | undefined;
let historyEvents: HistoryEvent[] = [];
const undoCalls: unknown[][] = [];
/** The Plugins page's view main answers (null: none), and each plugin turn the page sent main, with every argument. */
let pluginsView: PluginsView | null = null;
const turnCalls: unknown[][] = [];
/**
 * What main was asked to do: each skills pass's changes, each whole plugin turned in a tool (`plugin what tool`), each plugin's skill
 * switched (`plugin/skill on|off tool`); `held`, while set, keeps a skills pass from ending, so the clicks after it wait their turn.
 */
const sentToMain = { skills: [] as Change[][], plugins: [] as string[], held: undefined as Promise<void> | undefined };
const shownFiles: string[] = [];
const { dispatch } = installDom({
  showFile: (path: string) => { shownFiles.push(path); },
  // Each change goes through in Claude Code, as main says it: removed there once kept out, written there otherwise.
  applySkills: async (changes: Change[]) => {
    sentToMain.skills.push(changes);
    if (nextApplySkills) return nextApplySkills(changes);
    await sentToMain.held;
    const results = changes.map(change => ({ item: change.key, harness: 'claude-cli', outcome: change.except.includes('claude-cli') ? 'removed' : 'written', message: '' }));
    return { results, writes: results.length, reloads: [] };
  },
  applyServers: async (changes: Change[]) => (nextApplyServers ? nextApplyServers(changes) : { results: [], writes: 0, reloads: [] }),
  applyAgents: async (changes: Change[]) => (nextApplyAgents ? nextApplyAgents(changes) : { results: [], writes: 0, reloads: [] }),
  turnPlugin: async (...call: unknown[]) => {
    turnCalls.push(call);
    const [source, plugin, what, tool, home] = call as [string, string, string, string | undefined, unknown];
    if (nextTurnPlugin) return nextTurnPlugin(source, plugin, what, tool, home);
    sentToMain.plugins.push(`${plugin} ${what} ${tool}`);
    return { done: [] };
  },
  setPluginSkill: async (_source: string, _market: string, plugin: string, skill: string, tool: HarnessId, on: boolean) => {
    sentToMain.plugins.push(`${plugin}/${skill} ${on ? 'on' : 'off'} ${tool}`);
    return { reports: [{ tool, outcome: on ? 'skill-on' : 'skill-off', changed: true, message: 'Done.', runs: [] }] };
  },
  setPluginOn: async (source: string, marketName: string, plugin: string, tool: HarnessId, on: boolean) => {
    sentToMain.plugins.push(`${plugin} whole-${on ? 'on' : 'off'} ${tool} ${source || marketName}`);
    return { reports: [{ tool, outcome: on ? 'plugin-on' : 'plugin-off', changed: true, message: 'Done.', runs: [] }] };
  },
  refresh: () => (nextRefresh ? nextRefresh() : Promise.resolve(null)),
  look: () => (nextLook ? nextLook() : Promise.resolve(state.home ?? null)),
  plugins: (fresh?: boolean, readId?: number, local?: boolean) => (nextPlugins ? nextPlugins(fresh, readId, local) : Promise.resolve(pluginsView)),
  pluginDetail: (source: string, plugin: string, local?: boolean) => (nextPluginDetail ? nextPluginDetail(source, plugin, local) : Promise.resolve(null)),
  undoPluginTurn: (...args: unknown[]) => (nextUndoPluginTurn ? nextUndoPluginTurn(...args) : Promise.resolve({ done: [] })),
  history: async () => ({ events: historyEvents }),
  // Every entry sent is taken back, as main's undoAdded does when none changed since; History then says each undone.
  undoAdded: async (...call: unknown[]) => {
    undoCalls.push(call);
    const ids = call[1] as string[];
    historyEvents = historyEvents.map(event => (ids.includes(event.id) ? { ...event, undoneBy: `del-${event.id}` } : event));
    return { results: [], harnessWrites: 0, reloads: [], undid: ids.map(id => ({ id, by: `del-${id}` })), passed: [] };
  },
  search: (text: string) => (nextSearch ? nextSearch(text) : Promise.resolve({ ready: false, home: '', rows: [] })),
  onSearchPublished: (cb: () => void) => { searchPublished = cb; },
  skillFoundFile: async (key: string, tool?: string) => ({ files: ['SKILL.md'], text: `${key} skill in ${tool}` }),
  skillPluginFile: async (_at: unknown, file?: string) => ({ files: ['SKILL.md'], text: `plugin ${file ?? 'SKILL.md'}` }),
  skillVersionFile: async (key: string, hash: string, file?: string) => ({ files: ['SKILL.md'], text: `${key} stored ${hash} ${file ?? 'SKILL.md'}` }),
  agentFile: async (_home: string, key: string, tool?: string) => ({ files: [tool === 'codex-cli' ? `${key}.toml` : `${key}.md`], directory: `/home/.${tool}/agents`, text: `${key} agent in ${tool}` }),
  serverEntry: async (_home: string, key: string, tool?: string) => ({ files: [tool === 'codex-cli' ? 'config.toml' : '.claude.json'], directory: '/home', holder: tool === 'codex-cli' ? 'mcp_servers' : 'mcpServers', text: `{ "server": "${key}", "tool": "${tool}" }` }),
  pluginItemTexts: async (_plugin: string, _market: string, kind: string, name: string) => [{ tool: 'claude-cli', text: kind === 'mcp' ? `{\n  "command": "${name}"\n}` : `Prompt for ${name}.` }],
}, { byId: id => (drawnTree ? findById(drawnTree, id) ?? null : null) });
Object.assign(globalThis, {
  Node: class { static [Symbol.hasInstance](x: unknown) { return !!x && typeof x === 'object' && 'tag' in x; } },
  CSS: { escape: (value: string) => value },
});
// In the order the page's entry (renderer.ts) loads them: settingspage.ts first, before matrix.ts.
await import('../src/settingspage.ts');
const { claimWaitingOutcome, closeResult, drawPage, forgetHistoryReads, keepingFocus, oweHomeRead, pinnedRows, readAgain, readHomeOnce, rerender, runSwitches, setRenderer, showPage, state, unpin } = await import('../src/app.ts');
const { h, runAfterLayout } = await import('../src/dom.ts');
const { backFromFiles, closeFilesList, emptyList, findInHome, flipInHarness, headerNotices, holdOrder, itemsTable, libraryTable, listResult, noticeKindsShown, openFiles, openKind, outcomeBand, reloadLines, resultInHeader, rowByKey, showRow, skillsBrowser, usedCellWords } = await import('../src/matrix.ts');
const { offsetsNow } = await import('../src/places.ts');
const { namesMarked, settleFileBox } = await import('../src/filepanel.ts');
const { drop, endRun } = await import('../src/clicklist.ts');
const { openWalkthrough } = await import('../src/firstsetup.ts');
const { selecting, startSelecting, stopSelecting } = await import('../src/selection.ts');
const { pluginsResult, runBand } = await import('../src/pluginspage.ts');
const { isLibraryPrepTurn, loadPlugins, market, resultOn, retire, turnFromLine, turnPlugin } = await import('../src/pluginstate.ts');
const app = state;

const findAll = (node: unknown, match: (el: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && match(el)) out.push(el);
  for (const child of el.children ?? []) findAll(child, match, out);
  return out;
};

const FIVE: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
const OLD_AT = '2026-09-01T00:00:00.000Z';
const makeCopy = (name: string, hash = `h-${name}`): ToolCopy => ({
  hash, directory: `/home/.claude/skills/${name}`, rootLabel: '~/.claude/skills', lines: 4, modified: OLD_AT, summary: `The ${name} skill.`, writable: true, folder: name,
});
const makeItem = (key: string, on: boolean, except: HarnessId[] = []): LibraryItem => ({
  ...newItem(key, key), on, except,
  applied: on ? Object.fromEntries(FIVE.filter(tool => !except.includes(tool)).map(tool => [tool, `h-${key}`])) : {},
  versions: [{ hash: `h-${key}`, at: OLD_AT, from: { how: 'found', harness: 'claude-cli' } }],
});
const makeFact = (key: string, overrides: Partial<LibraryFacts> = {}): LibraryFacts => ({
  key, name: key, description: `Desc for ${key}.`, copies: {}, on: false, except: [], cannot: {}, edited: [], ...overrides,
});

function makeFiveToolHome(skills: LibraryFacts[], library: Record<string, LibraryItem>, pluginItems: HomeView['pluginItems'] = []): HomeView {
  const empty = { tools: FIVE, items: [] as LibraryFacts[], library: {} as Record<string, LibraryItem>, access: { allowed: true }, gate: { state: 'ready' as const }, problems: [], notices: [], unread: [] };
  return {
    home: '/tool-page-unit',
    mode: 'actual',
    label: 'Test home',
    syncOn: true,
    snapshots: FIVE.map(harness => ({ harness, root: `/home/.${harness}`, discovery: 'found', detection: 'Installed', probe: { version: '1.0.0', detail: '' }, skills: [], issues: [] })),
    sync: { managed: FIVE, present: FIVE, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills: { ...empty, items: skills, library },
    mcp: empty,
    agents: empty,
    pluginItems,
    profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
}

function installFiveToolFixture() {
  setRenderer(() => {});
  const onSkill = makeFact('alpha', {
    on: true,
    except: ['codex-cli'],
    copies: { 'claude-cli': makeCopy('alpha'), 'copilot-cli': makeCopy('alpha'), 'pi-cli': makeCopy('alpha') },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    readBy: { 'claude-cli': ['opencode-cli'] },
    loads: { 'opencode-cli': { folder: 'alpha', name: 'alpha', skillFile: '/home/.claude/skills/alpha/SKILL.md', in: 'claude-cli', switchedOff: false } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli', 'copilot-cli', 'pi-cli'], ownCopy: [] },
  });
  const foundSkill = makeFact('found-one', {
    copies: { 'claude-cli': makeCopy('found-one') },
    takeInAnswers: {
      click: { take: { harness: 'claude-cli', hash: 'h-found-one', at: Date.parse(OLD_AT) }, chosen: false },
      rule: { take: { harness: 'claude-cli', hash: 'h-found-one', at: Date.parse(OLD_AT) }, chosen: false },
    },
  });
  const awaySkill = makeFact('other-only', {
    copies: { 'copilot-cli': makeCopy('other-only') },
    takeInAnswers: {
      click: { take: { harness: 'copilot-cli', hash: 'h-other-only', at: Date.parse(OLD_AT) }, chosen: false },
      rule: { take: { harness: 'copilot-cli', hash: 'h-other-only', at: Date.parse(OLD_AT) }, chosen: false },
    },
  });
  const offSkill = makeFact('off-one');
  const library = { alpha: makeItem('alpha', true, ['codex-cli']), 'off-one': makeItem('off-one', false) };
  const pluginItems: HomeView['pluginItems'] = [
    { tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', off: false, listed: true, items: [{ kind: 'skill', name: 'triage', description: 'Triages.' }] },
    { tool: 'copilot-cli', plugin: 'kit', source: '/market', marketName: 'team', off: false, listed: true, items: [{ kind: 'skill', name: 'triage', description: 'Triages.' }] },
  ];
  app.home = makeFiveToolHome([onSkill, foundSkill, awaySkill, offSkill], library, pluginItems);
  unpin();
  return { onSkill, library };
}

test('usedCellWords shows the Sort’s figure (recency in the unused filter), keeps no-use and use unknown, and drops hover when blank', () => {
  const usedAt = new Date(Date.now() - 2 * DAY_MS - 3_600_000).toISOString();
  const sinceAt = new Date(Date.now() - 18 * DAY_MS).toISOString();
  const since = dayWords(sinceAt);
  const usedBy = (sessions: string): Record<RowOrder, string> => ({ 'most-used': sessions, used: '2 days ago', name: '', updated: '' });
  for (const order of ['most-used', 'used', 'name', 'updated'] as RowOrder[]) {
    const pluralText = usedBy('28 sessions')[order], singleText = usedBy('1 session')[order];
    assert.deepEqual(usedCellWords({ used: usedAt, sessions: 28 }, order), { text: pluralText, hover: pluralText ? 'Used 2 days ago · 28 sessions.' : '' });
    assert.deepEqual(usedCellWords({ used: usedAt, sessions: 1 }, order), { text: singleText, hover: singleText ? 'Used 2 days ago · 1 session.' : '' });
    assert.deepEqual(usedCellWords({ used: usedAt, sessions: 28 }, order, true), { text: '2 days ago', hover: 'Used 2 days ago · 28 sessions.' });
    assert.deepEqual(usedCellWords({ noneSeen: true }, order), { text: 'no use seen', hover: 'No use seen in 30 days.' });
    assert.deepEqual(usedCellWords({ noneSeen: true, since: sinceAt }, order), { text: 'no use seen', hover: `No use seen · records from ${since}.` });
    assert.deepEqual(usedCellWords(undefined, order), { text: 'use unknown', hover: 'No tool that has it on can tell whether it was used.' });
  }
});

test('reloadLines says each command once paired with its own note, distinguishes command rows from plain-text steps, and keeps secondary commands and desktop caveats', () => {
  // Five-tool skill write: Claude Code needs no reload, leaving four tools' steps.
  const fourSkill = reloadAdvice([
    { tool: 'claude-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'copilot-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'codex-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'pi-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'antigravity-cli', kind: 'skill', key: 'draft-rfc', on: true },
  ]);
  const view = reloadLines(fourSkill, 'whole') as unknown as FakeNode;
  const rows = findAll(view, el => el.className.split(/\s+/).includes('reload-row'));
  const partShape = (el: FakeNode): unknown => (
    el.tag === 'button' ? ['button', textOf(el), el.attrs['data-copy']]
      : el.className === 'reload-cmd-part' ? ['reload-cmd-part', (el.children ?? []).map(child => partShape(child as FakeNode))]
      : [el.className, textOf(el)]
  );
  const rowShape = (row: FakeNode) => ({
    cmdRow: row.className.split(/\s+/).includes('reload-row-cmd'),
    parts: (row.children ?? []).map(child => partShape(child as FakeNode)),
  });
  assert.deepEqual(rows.map(rowShape), [
    { cmdRow: true, parts: [['button', 'Copilot CLI: /skills reload', '/skills reload']] },
    { cmdRow: false, parts: [['reload-row-text', 'Codex picks it up at the next turn; if not, start a new chat.']] },
    { cmdRow: true, parts: [['button', 'Pi: /reload', '/reload']] },
    { cmdRow: true, parts: [['button', 'Antigravity: /skills reload', '/skills reload'], ['reload-row-note', 'Optional: it only refreshes the CLI’s slash menu.']] },
  ]);
  // Secondary command + desktop app caveat (Codex MCP both + Claude MCP both): each command paired with its purpose and grouped before "or" on wrap.
  const bothMcp = reloadAdvice([
    { tool: 'claude-cli', kind: 'mcp', key: 'docs', on: true },
    { tool: 'codex-cli', kind: 'mcp', key: 'docs', on: true },
  ], { 'claude-cli': 'both', 'codex-cli': 'both' });
  const mcpRows = findAll(reloadLines(bothMcp, 'whole') as unknown as FakeNode, el => el.className.split(/\s+/).includes('reload-row'));
  assert.deepEqual(mcpRows.map(rowShape), [
    { cmdRow: true, parts: [['button', 'Claude Code: claude --continue', 'claude --continue'], ['reload-row-note', 'Restart (keeps the chat), or restart Claude desktop.']] },
    { cmdRow: true, parts: [
      ['button', 'Codex: /new', '/new'], ['reload-row-note', 'for a new chat,'],
      ['reload-cmd-part', [
        ['reload-row-note', 'or'],
        ['button', 'codex resume --last', 'codex resume --last'],
        ['reload-row-note', 'to restart and keep the chat; restart the ChatGPT desktop app if it is open.'],
      ]],
    ] },
  ]);
});

test('reloadLines renders 1 tool entry inline (retaining alternate commands, caveats and plain instructions), folds 2+ behind How to reload N tools everywhere (headers and bands), and keeps whole unfolded', () => {
  const outcomeA: Outcome = { page: 'history', text: 'Done A.' };
  const outcomeB: Outcome = { page: 'history', text: 'Done B.' };
  // 1 shown step (even with alternate command + caveat or plain text) -> inline, no disclosure.
  const onePlain = reloadAdvice([{ tool: 'codex-cli', kind: 'skill', key: 'notes', on: true }]);
  const onePlainNode = reloadLines(onePlain, outcomeA) as unknown as FakeNode;
  assert.equal(onePlainNode.tag, 'div');
  assert.equal(findById(onePlainNode, 'outcome-reloads-fold'), undefined);
  assert.match(textOf(onePlainNode), /Codex picks it up at the next turn/);
  const oneDualCmd = reloadAdvice([{ tool: 'codex-cli', kind: 'mcp', key: 'docs', on: true }]);
  const oneDualNode = reloadLines(oneDualCmd, outcomeA) as unknown as FakeNode;
  assert.equal(oneDualNode.tag, 'div');
  assert.equal(findById(oneDualNode, 'outcome-reloads-fold'), undefined);
  assert.ok(findById(oneDualNode, 'outcome-copy-codex-cli') && findById(oneDualNode, 'outcome-copy-codex-cli-1'), '1 tool keeps alternate command inline');
  // 2 shown steps from 3 raw writes -> folds behind How to reload 2 tools.
  const twoShown = reloadAdvice([
    { tool: 'claude-cli', kind: 'skill', key: 'notes', on: true },
    { tool: 'copilot-cli', kind: 'skill', key: 'notes', on: true },
    { tool: 'pi-cli', kind: 'skill', key: 'notes', on: true },
  ]);
  const foldedTwo = reloadLines(twoShown, outcomeA) as unknown as FakeNode;
  assert.equal(foldedTwo.tag, 'details');
  assert.equal(foldedTwo.attrs.id, 'outcome-reloads-fold');
  assert.equal(textOf(findById(foldedTwo, 'outcome-reloads-toggle')), 'How to reload 2 tools');
  // 4 shown steps -> folds behind How to reload 4 tools; open state persists per owner and resets for a new owner.
  const fourShown = reloadAdvice([
    { tool: 'claude-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'copilot-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'codex-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'pi-cli', kind: 'skill', key: 'draft-rfc', on: true },
    { tool: 'antigravity-cli', kind: 'skill', key: 'draft-rfc', on: true },
  ]);
  const folded = reloadLines(fourShown, outcomeA) as unknown as FakeNode;
  assert.equal(folded.tag, 'details');
  assert.equal('open' in folded.attrs, false);
  assert.equal(textOf(findById(folded, 'outcome-reloads-toggle')), 'How to reload 4 tools');
  (folded as unknown as { open: boolean; ontoggle: (event: { currentTarget: unknown }) => void }).open = true;
  (folded as unknown as { ontoggle: (event: { currentTarget: unknown }) => void }).ontoggle({ currentTarget: folded });
  assert.equal('open' in (reloadLines(fourShown, outcomeA) as unknown as FakeNode).attrs, true);
  assert.equal('open' in (reloadLines(fourShown, outcomeB) as unknown as FakeNode).attrs, false);
  // Header whole result ('whole') never folds; 0 steps returns null.
  assert.equal((reloadLines(fourShown, 'whole') as unknown as FakeNode).tag, 'div');
  assert.equal(reloadLines(reloadAdvice([{ tool: 'claude-cli', kind: 'skill', key: 'notes', on: true }]), outcomeA), null);
  // Instructions runBand follows the same 2+ fold rule, and Plugins header uses reloadLines (folded when 2+, unfolded in whole).
  const prevPage = state.page, prevHome = state.home, prevShown = state.shownWhole, prevOutcome = state.outcome;
  const okStep = (tool: HarnessId) => ({ source: 'm', marketName: 'team', plugin: 'kit', tool, action: 'install-items' as const, report: { tool, outcome: 'installed' as const, changed: true, message: 'ok', runs: [], reloads: [{ tool, kind: 'mcp' as const, key: 'docs', on: true }] } });
  const failStep = { source: 'm', marketName: 'team', plugin: 'bad', tool: 'claude-cli' as const, action: 'install' as const, report: { tool: 'claude-cli' as const, outcome: 'failed' as const, changed: false, message: 'failed', runs: [] } };
  try {
    state.home = makeHome('/tmp/ck-reload-unit', []);
    state.outcome = undefined;
    state.page = 'instructions';
    const insRun = { done: [okStep('claude-cli'), okStep('pi-cli')], undo: false, home: '/tmp/ck-reload-unit', place: 'instructions' as const };
    market.lastRun = insRun;
    const insBand = runBand() as unknown as FakeNode;
    assert.equal(findById(insBand, 'outcome-reloads-fold')?.tag, 'details');
    assert.equal(textOf(findById(insBand, 'outcome-reloads-toggle')), 'How to reload 2 tools');
    state.page = 'plugins';
    const plugRun = { done: [failStep, okStep('claude-cli'), okStep('codex-cli'), okStep('pi-cli')], undo: false, home: '/tmp/ck-reload-unit', place: 'plugins' as const };
    market.lastRun = plugRun;
    state.shownWhole = undefined;
    const foldedParts = pluginsResult() as unknown as FakeNode[];
    assert.equal(textOf(findById(foldedParts[2], 'outcome-reloads-toggle')), 'How to reload 3 tools');
    assert.equal(findById(foldedParts[1], 'problems-show-all')?.attrs['data-has-advice'], undefined);
    state.shownWhole = market.lastRun;
    const parts = pluginsResult() as unknown as FakeNode[];
    const problemAt = parts.findIndex(part => !!findNode(part, el => el.className.split(/\s+/).includes('problem-line')));
    const reloadAt = parts.findIndex(part => part.className.split(/\s+/).includes('reload-list'));
    assert.ok(problemAt >= 0 && reloadAt > problemAt, `Plugins header whole puts problems (${problemAt}) before reload rows (${reloadAt})`);
    assert.equal(parts.some(part => !!findById(part, 'outcome-reloads-fold')), false, 'Plugins header whole never folds reload rows');
  } finally {
    state.page = 'instructions'; market.lastRun = undefined;
    state.page = 'plugins'; market.lastRun = undefined;
    state.page = prevPage; state.home = prevHome; state.shownWhole = prevShown; state.outcome = prevOutcome;
  }
});

/** Lets the page's awaits run on to the next call to main. */
const settled = async () => { for (let round = 0; round < 20; round++) await new Promise(done => setImmediate(done)); };
/** No click in the page's list and no run open, as a test of clicks starts. */
const noClicks = () => { drop(() => true); endRun(); };
/** A switch's or Add's click, as a person makes it. */
const press = (control: FakeNode | undefined) => { assert.ok(control, 'the control is drawn'); control.onclick!({ stopPropagation() {} }); };

/** Native dialog methods in the renderer's DOM stub. Inspect the review before any wider press. */
function openScope(control: FakeNode | undefined): FakeNode {
  assert.ok(control && !control.disabled);
  const create = document.createElement;
  document.createElement = ((tag: string) => Object.assign(create(tag), tag === 'dialog' ? { showModal() {}, close() {} } : {})) as typeof create;
  const calls = [turnCalls.length, sentToMain.skills.length, sentToMain.plugins.length];
  try { control.click(); } finally { document.createElement = create; }
  const dialog = findNode(document.body, el => el.tag === 'dialog' && el.classList.contains('skill-review'));
  assert.ok(dialog, `review for ${control.id}`);
  assert.deepEqual([turnCalls.length, sentToMain.skills.length, sentToMain.plugins.length], calls, 'opening a review is read-only');
  return dialog;
}
function confirmScope(control: FakeNode | undefined) {
  const dialog = openScope(control);
  const confirm = findNode(dialog, el => el.id.startsWith('scope-all-'));
  assert.ok(confirm && !confirm.disabled);
  confirm.click();
}
/** The words drawn in a row's switch place, and that place's switch if it holds one. */
const switchPlace = (tree: FakeNode, key: string) => {
  const cell = findAll(findAll(tree, el => el.attrs['data-key'] === key)[0], el => el.className.split(/\s+/).includes('ov-managed'))[0]!;
  return { words: textOf(cell), title: findAll(cell, el => !!el.attrs.title)[0]?.attrs.title, toggle: findAll(cell, el => el.attrs.role === 'switch')[0] };
};

test('tool tab draws this tool’s mark only where it says more than the row’s switch, and each row’s switch, a plugin’s row’s too, is named for this tool alone, with no Every tool head', () => {
  installFiveToolFixture();
  const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const alphaRow = findAll(tabTree, el => el.attrs['data-key'] === 'skills-alpha')[0]!;
  const pluginRow = findAll(tabTree, el => el.className.split(/\s+/).includes('ov-plugin-row'))[0]!;
  const marksOf = (row: FakeNode) => findAll(row, el => el.className.split(/\s+/).includes('tool-mark')).map(el => [el.dataset.tool ?? null, el.dataset.state ?? null, el.className.split(/\s+/).includes('mark-blank')]);
  // Claude Code has alpha, and triage through kit, as their switches say: each mark's place is held blank, its words still the row's.
  assert.deepEqual([marksOf(alphaRow), marksOf(pluginRow)], [[[null, null, true]], [[null, null, true]]]);
  assert.equal(findAll(alphaRow, el => el.className.split(/\s+/).includes('tool-marks'))[0]!.attrs['aria-label'], 'Claude Code: has the current version.');
  assert.ok(findAll(pluginRow, el => el.className.split(/\s+/).includes('tool-marks'))[0]!.attrs['aria-label'], 'the plugin’s row keeps its words');
  // Where the mark says more than the switch: OpenCode reads alpha from Claude Code's folder; Codex keeps it out.
  const markOn = (tool: HarnessId) => marksOf(findAll(itemsTable('skills', tool) as unknown as FakeNode, el => el.attrs['data-key'] === 'skills-alpha')[0]!);
  assert.deepEqual([markOn('opencode-cli'), markOn('codex-cli')], [[['opencode-cli', 'another-way', false]], [['codex-cli', 'kept-out', false]]]);
  // OpenCode reads Claude Code's folder (readBy), so keeping alpha out of Claude Code says so before the click.
  assert.equal(findById(tabTree, 'switch-skills-alpha')!.attrs['aria-label'],
    'alpha in Claude Code: on. Click to keep it out of Claude Code: its copy there goes, and Central Knot keeps it. OpenCode reads it from there too. Turning it off here gives OpenCode its own copy, so OpenCode keeps it.');
  assert.equal(findById(tabTree, 'switch-skills-off-one')!.attrs['aria-label'], 'off-one in Claude Code: off. Click to turn it on in Claude Code only.');
  assert.equal(findAll(pluginRow, el => el.attrs.role === 'switch').length, 0, 'Claude Code plugin skill row omits a misleading per-skill switch');
  const pluginState = findNode(pluginRow, el => el.classList.contains('tab-state'))!;
  assert.deepEqual([textOf(pluginState), pluginState.classList.contains('tab-state-whole')], ['On', true], 'the item’s state there, drawn the width of a switch');
  assert.equal(pluginState.attrs.title, 'On in Claude Code with kit. Open this row for plugin controls and to see whether kit can be taken apart here.');
  assert.equal(findAll(tabTree, el => el.className.split(/\s+/).includes('ov-tab-head')).length, 0, 'a tool’s tab heads no switch column');
});

test('on OpenCode’s tab a skill it reads from Claude Code’s folder shows Via Claude in the switch’s place, also once it is on in Claude Code only', () => {
  installFiveToolFixture();
  const shared = switchPlace(itemsTable('skills', 'opencode-cli') as unknown as FakeNode, 'skills-alpha');
  assert.deepEqual([shared.words, shared.title, shared.toggle], ['Via Claude', 'OpenCode reads Claude Code’s skills folder.', undefined]);
  // Turned on in Claude Code only (rowClicks.onOnly), OpenCode is kept out, yet it still reads Claude Code's copy: its word stands, not a switch.
  const onlyHere = makeFact('beta', {
    on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], copies: { 'claude-cli': makeCopy('beta') },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' }, readsFrom: { 'opencode-cli': 'claude-cli' },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  app.home = makeFiveToolHome([onlyHere], { beta: makeItem('beta', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']) });
  const kept = switchPlace(itemsTable('skills', 'opencode-cli') as unknown as FakeNode, 'skills-beta');
  assert.deepEqual([kept.words, kept.toggle], ['Via Claude', undefined]);
});

test('a tool that can’t take an item shows Can’t take it in the switch’s place on its own tab, its reason on hover', () => {
  installFiveToolFixture();
  const cant = makeFact('gamma', {
    on: true, copies: { 'claude-cli': makeCopy('gamma') }, cannot: { 'pi-cli': 'Pi can’t store a skill with this name.' },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  app.home = makeFiveToolHome([cant], { gamma: makeItem('gamma', true) });
  const place = switchPlace(itemsTable('skills', 'pi-cli') as unknown as FakeNode, 'skills-gamma');
  assert.deepEqual([place.words, place.title, place.toggle], ['Can’t take it', 'Pi can’t store a skill with this name.', undefined]);
});

test('on a tool’s tab a row’s switch changes that tool alone: Claude Code On/Off change Claude Code alone, and a switchable plugin skill row turns only Copilot CLI’s copy', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0; sentToMain.plugins.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  drawnTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  press(findById(drawnTree, 'switch-skills-alpha'));
  await settled();
  press(findById(drawnTree, 'switch-skills-off-one'));
  await settled();
  const others: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  assert.deepEqual(sentToMain.skills, [
    [{ key: 'alpha', on: true, except: ['codex-cli', 'claude-cli'], seenOn: true }],
    [{ key: 'off-one', on: true, except: others, seenOn: false }],
  ]);
  // A tool with a per-item skill switch (Copilot CLI) keeps its live plugin-row switch and turns only Copilot CLI's copy.
  Object.assign(app, { harness: 'copilot-cli', harnessTab: 'skills' });
  drawnTree = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
  press(findAll(findAll(drawnTree, el => el.className.split(/\s+/).includes('ov-plugin-row'))[0], el => el.attrs.role === 'switch')[0]);
  await settled();
  assert.deepEqual(sentToMain.plugins, ['kit/triage off copilot-cli']);
  drawnTree = undefined;
});

test('a run of clicks on Claude Code’s tab is one result naming Claude Code, and keeps saying what OpenCode, which reads Claude Code’s folder, has now', async () => {
  const { library } = installFiveToolFixture();
  const before = app.home!;
  noClicks();
  sentToMain.skills.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  // As main leaves it after each click: alpha kept out of Claude Code, OpenCode given a copy of its own; then off-one on in Claude Code only.
  const onlyClaude: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const alphaOut = { except: ['codex-cli', 'claude-cli'] as HarnessId[], copies: { 'copilot-cli': makeCopy('alpha'), 'pi-cli': makeCopy('alpha'), 'opencode-cli': makeCopy('alpha') }, anotherWay: {}, readsFrom: {}, readBy: {}, loads: {} };
  const homeAfter = (offOneOn: boolean) => makeFiveToolHome(before.skills.items.map(fact => (fact.key === 'alpha' ? { ...fact, ...alphaOut }
    : fact.key === 'off-one' && offOneOn ? { ...fact, on: true, except: onlyClaude, copies: { 'claude-cli': makeCopy('off-one') } } : fact)),
  { ...library, alpha: makeItem('alpha', true, ['codex-cli', 'claude-cli']), ...(offOneOn ? { 'off-one': makeItem('off-one', true, onlyClaude) } : {}) }, before.pluginItems);
  const reads = [homeAfter(false), homeAfter(true)];
  nextRefresh = async () => reads.shift() ?? homeAfter(true);
  try {
    drawnTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    press(findById(drawnTree, 'switch-skills-alpha'));
    press(findById(drawnTree, 'switch-skills-off-one'));
    await settled();
    assert.equal(sentToMain.skills.length, 2);
    assert.equal(app.outcome?.text, '1 skill is off in Claude Code: alpha; 1 skill is on in Claude Code: off-one. alpha: OpenCode has its own copy now.');
  } finally { nextRefresh = undefined; drawnTree = undefined; }
});

/** The five-tool home with one row's facts changed (`patch`) and its library item put as `item`: as main reads it after a change. */
const homeWithRow = (home: HomeView, key: string, patch: Partial<LibraryFacts>, item?: LibraryItem) => makeFiveToolHome(
  home.skills.items.map(fact => (fact.key === key ? { ...fact, ...patch } : fact)), { ...home.skills.library, ...(item ? { [key]: item } : {}) }, home.pluginItems);
/** Holds the next skills pass until the returned function lets it end. */
const holdPass = () => { let release = () => {}; sentToMain.held = new Promise(done => { release = () => { sentToMain.held = undefined; done(); }; }); return release; };
/** A row's switch on a tool's tab, drawn afresh. */
const tabSwitchOf = (tool: HarnessId, key: string) => { drawnTree = itemsTable('skills', tool) as unknown as FakeNode; return findById(drawnTree, `switch-skills-${key}`); };
const OUT_OF_CLAUDE: Partial<LibraryFacts> = { except: ['codex-cli', 'claude-cli'], copies: { 'copilot-cli': makeCopy('alpha'), 'pi-cli': makeCopy('alpha') }, anotherWay: {}, readsFrom: {}, loads: {},
  plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli', 'pi-cli'], ownCopy: [] } };

test('a tool’s switch waiting its turn is refused once the row is not as it was clicked: the item turned Off, or this tool’s copy edited', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  try {
    // Kept out of Claude Code, its switch there clicked to put it back, waiting behind off-one's; meanwhile it is turned Off everywhere.
    const keptOut = homeWithRow(app.home!, 'alpha', OUT_OF_CLAUDE, makeItem('alpha', true, ['codex-cli', 'claude-cli']));
    app.home = keptOut;
    let release = holdPass();
    press(tabSwitchOf('claude-cli', 'off-one'));
    press(tabSwitchOf('claude-cli', 'alpha'));
    nextRefresh = async () => homeWithRow(keptOut, 'alpha', { on: false, except: [] }, makeItem('alpha', false));
    release();
    await settled();
    assert.deepEqual(sentToMain.skills.map(changes => changes[0]!.key), ['off-one'], 'an Off item is never turned on in Claude Code alone by a click made while it was On');
    assert.ok(app.outcome?.reasons?.includes('alpha changed in Claude Code since the page was read. Nothing was changed.'), JSON.stringify(app.outcome));

    // On in Claude Code, its switch there clicked off, waiting; meanwhile its copy there is edited (the next pass takes it in).
    installFiveToolFixture();
    noClicks();
    sentToMain.skills.length = 0;
    const fixture = app.home!, alphaPlan = fixture.skills.items.find(fact => fact.key === 'alpha')!.plan!;
    release = holdPass();
    press(tabSwitchOf('claude-cli', 'off-one'));
    press(tabSwitchOf('claude-cli', 'alpha'));
    nextRefresh = async () => homeWithRow(fixture, 'alpha', { plan: { ...alphaPlan, takeIn: 'claude-cli', current: ['copilot-cli', 'pi-cli'] } });
    release();
    await settled();
    assert.deepEqual(sentToMain.skills.map(changes => changes[0]!.key), ['off-one'], 'an edited copy is not removed by a click made on the copy before it');
  } finally { nextRefresh = undefined; drawnTree = undefined; sentToMain.held = undefined; }
});

test('a second click turning back a tool’s click still running is built on what the first left, keeps another tool’s keep-out, and the run says only the last of what OpenCode has', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  const before = app.home!;
  try {
    const release = holdPass();
    press(tabSwitchOf('claude-cli', 'alpha'));
    // Drawn as the running click asks (off), its pending switch keeps the tool and the readers in its words.
    const pending = tabSwitchOf('claude-cli', 'alpha')!;
    assert.equal(pending.attrs['aria-label'], 'alpha in Claude Code: being turned off. OpenCode reads it from there too.');
    press(pending);
    // After the first: kept out of Claude Code, OpenCode given its own copy; after the second: back, OpenCode reading Claude Code's again.
    const reads = [homeWithRow(before, 'alpha', { ...OUT_OF_CLAUDE, copies: { ...OUT_OF_CLAUDE.copies, 'opencode-cli': makeCopy('alpha') } }, makeItem('alpha', true, ['codex-cli', 'claude-cli'])), before];
    nextRefresh = async () => reads.shift() ?? before;
    release();
    await settled();
    assert.deepEqual(sentToMain.skills.map(changes => changes[0]!.except), [['codex-cli', 'claude-cli'], ['codex-cli']], 'Codex stays kept out');
    assert.equal(app.outcome?.text, '1 skill is on in Claude Code: alpha. alpha: OpenCode reads it from there too.');
  } finally { nextRefresh = undefined; drawnTree = undefined; sentToMain.held = undefined; }
});

test('a second click turning back a tool’s click still running is refused where that click left the copy edited there meanwhile', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  const before = app.home!, onlyClaude: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  try {
    const release = holdPass();
    press(tabSwitchOf('claude-cli', 'off-one'));
    press(tabSwitchOf('claude-cli', 'off-one'));
    // The first left it on in Claude Code only, and its copy there was edited before the second's turn (the next pass takes it in).
    nextRefresh = async () => homeWithRow(before, 'off-one', { on: true, except: onlyClaude, copies: { 'claude-cli': makeCopy('off-one') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [], takeIn: 'claude-cli' } }, makeItem('off-one', true, onlyClaude));
    release();
    await settled();
    assert.deepEqual(sentToMain.skills.map(changes => changes[0]!.on), [true], 'the edited copy is not removed');
    assert.ok(app.outcome?.reasons?.includes('off-one changed in Claude Code since the page was read. Nothing was changed.'), JSON.stringify(app.outcome?.reasons));
  } finally { nextRefresh = undefined; drawnTree = undefined; sentToMain.held = undefined; }
});

test('an Off skill turned on from Claude Code’s tab says once that OpenCode reads it from there', async () => {
  installFiveToolFixture();
  noClicks();
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  const reading = { anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' }, readsFrom: { 'opencode-cli': 'claude-cli' as HarnessId },
    loads: { 'opencode-cli': { folder: 'off-one', name: 'off-one', skillFile: '/home/.claude/skills/off-one/SKILL.md', in: 'claude-cli' as HarnessId, switchedOff: false } } };
  const before = homeWithRow(app.home!, 'off-one', { readBy: { 'claude-cli': ['opencode-cli'] } });
  app.home = before;
  nextRefresh = async () => homeWithRow(before, 'off-one', { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], copies: { 'claude-cli': makeCopy('off-one') }, ...reading },
    makeItem('off-one', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']));
  try {
    press(tabSwitchOf('claude-cli', 'off-one'));
    await settled();
    assert.equal(app.outcome?.text, 'off-one is on in Claude Code. OpenCode reads it from there too.');
  } finally { nextRefresh = undefined; drawnTree = undefined; }
});

test('a skill Copilot CLI has through a plugin: its switch on Copilot CLI’s tab turns that item, is refused while it can’t be written, once the plugin no longer brings it, and when another plugin brings it now', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0; sentToMain.plugins.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  // triage, a skill of his in Claude Code, that Copilot CLI has through the plugin kit.
  const triage = makeFact('triage', { on: true, copies: { 'claude-cli': makeCopy('triage') }, plugin: { 'copilot-cli': { plugin: 'kit', marketplace: 'team' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } });
  const home = makeFiveToolHome([...app.home!.skills.items, triage], { ...app.home!.skills.library, triage: makeItem('triage', true) }, app.home!.pluginItems);
  app.home = home;
  try {
    const drawn = tabSwitchOf('copilot-cli', 'triage')!;
    assert.match(drawn.attrs['aria-label'] ?? '', /^triage in Copilot CLI: on\. Click to turn it off in Copilot CLI\./);
    press(drawn);
    await settled();
    assert.deepEqual(sentToMain.plugins, ['kit/triage off copilot-cli'], 'Copilot CLI’s own switch for the one skill');

    // Its switch there held (Copilot CLI's settings unreadable), as the page read it once the click waits: refused, saying why.
    noClicks();
    sentToMain.plugins.length = 0;
    app.home = home;
    let release = holdPass();
    press(tabSwitchOf('copilot-cli', 'alpha'));
    press(tabSwitchOf('copilot-cli', 'triage'));
    nextRefresh = async () => makeFiveToolHome(home.skills.items, home.skills.library, home.pluginItems!.map(install => (install.tool === 'copilot-cli' ? { ...install, switchesHeld: 'Copilot CLI’s settings can’t be read.' } : install)));
    release();
    await settled();
    assert.deepEqual(sentToMain.plugins, []);
    assert.ok(app.outcome?.reasons?.includes('triage: nothing changed. Still on in Copilot CLI: Copilot CLI’s settings can’t be read.'), JSON.stringify(app.outcome?.reasons));

    // The plugin uninstalled from Copilot CLI meanwhile: refused, never "nothing left to change".
    noClicks();
    app.home = home;
    release = holdPass();
    press(tabSwitchOf('copilot-cli', 'alpha'));
    press(tabSwitchOf('copilot-cli', 'triage'));
    nextRefresh = async () => makeFiveToolHome(home.skills.items, home.skills.library, home.pluginItems!.filter(install => install.tool !== 'copilot-cli'));
    release();
    await settled();
    assert.deepEqual(sentToMain.plugins, []);
    assert.ok(app.outcome?.reasons?.includes('triage changed in Copilot CLI since the page was read. Nothing was changed.'), JSON.stringify(app.outcome?.reasons));

    // kit gone from Copilot CLI meanwhile, and another plugin, other-kit, bringing triage there: refused, never other-kit's switch turned.
    noClicks();
    app.home = home;
    release = holdPass();
    press(tabSwitchOf('copilot-cli', 'alpha'));
    press(tabSwitchOf('copilot-cli', 'triage'));
    const otherKit = { tool: 'copilot-cli' as HarnessId, plugin: 'other-kit', source: '/market', marketName: 'team', off: false, listed: true, items: [{ kind: 'skill' as const, name: 'triage', description: 'Triages.' }] };
    nextRefresh = async () => makeFiveToolHome(home.skills.items.map(fact => (fact.key === 'triage' ? { ...fact, plugin: { 'copilot-cli': { plugin: 'other-kit', marketplace: 'team' } } } : fact)),
      home.skills.library, [...home.pluginItems!.filter(install => install.tool !== 'copilot-cli'), otherKit]);
    release();
    await settled();
    assert.deepEqual(sentToMain.plugins, []);
    assert.ok(app.outcome?.reasons?.includes('triage changed in Copilot CLI since the page was read. Nothing was changed.'), JSON.stringify(app.outcome?.reasons));
  } finally { nextRefresh = undefined; drawnTree = undefined; sentToMain.held = undefined; }
});

test('a switchable plugin row’s switch on a tool’s tab, while its click is out, keeps the tool in its pending label', async () => {
  installFiveToolFixture();
  noClicks();
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  try {
    const release = holdPass();
    press(tabSwitchOf('copilot-cli', 'alpha'));
    const pluginSwitch = () => findAll(findAll(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, el => el.className.split(/\s+/).includes('ov-plugin-row'))[0], el => el.attrs.role === 'switch')[0];
    press(pluginSwitch());
    assert.equal(pluginSwitch()!.attrs['aria-label'], 'triage in Copilot CLI: being turned off.');
    release();
    await settled();
  } finally { drawnTree = undefined; sentToMain.held = undefined; }
});

test('tool tab places What the marks mean by the toolbar with one entry per visual look of the marks it draws, none where every mark is the switch’s, and keeps every tool in opened details', () => {
  installFiveToolFixture();
  // Claude Code's tab: every row's mark there says what its switch says, so no mark is drawn and there is no key.
  assert.equal(findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'mark-legend'), undefined);
  // Codex's: alpha is kept out of it, a mark of its own.
  const tabTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
  const toolbar = findAll(tabTree, el => el.className.split(/\s+/).includes('toolbar'))[0]!;
  const legendFold = findById(toolbar, 'mark-legend');
  assert.ok(legendFold && legendFold.tag === 'details', 'What the marks mean disclosure sits in the toolbar');
  assert.equal('open' in legendFold.attrs, false, 'What the marks mean starts closed');
  const toggleEl = findById(legendFold, 'mark-legend-toggle')!;
  assert.equal(textOf(toggleEl), 'What the marks mean');
  assert.equal(toggleEl.attrs['aria-controls'], 'mark-legend-body');
  assert.equal(findById(tabTree, 'mark-legend-body'), undefined, 'legend body stays hidden while closed');

  // Toggle open through fold's ontoggle handler and verify one entry per visual look directly under toolbar.
  (legendFold as unknown as { open: boolean; ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open: true } });
  const openTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
  const body = findById(openTree, 'mark-legend-body');
  assert.ok(body, 'opening What the marks mean draws #mark-legend-body below the toolbar');
  const legendItems = findAll(body, el => el.className.split(/\s+/).includes('legend-item')).map(el => textOf(el));
  assert.deepEqual(legendItems, ['Kept out']);
  // Tool tab preserves open key across Files -> Back and across a home change in forgetOtherHomes (matching next).
  const prevPage = app.page, prevHarness = app.harness, prevTab = app.harnessTab, prevHome = app.home;
  app.page = 'harnesses';
  app.harness = 'codex-cli';
  app.harnessTab = 'skills';
  openFiles('alpha');
  backFromFiles();
  assert.ok(findById(itemsTable('skills', 'codex-cli') as unknown as FakeNode, 'mark-legend-body'), 'tool tab keeps What the marks mean open after Files -> Back');
  app.home = { ...prevHome!, home: '/tool-tab-other-home' };
  assert.ok(findById(itemsTable('skills', 'codex-cli') as unknown as FakeNode, 'mark-legend-body'), 'tool tab keeps What the marks mean open across forgetOtherHomes');
  app.home = prevHome;
  app.page = prevPage;
  app.harness = prevHarness;
  app.harnessTab = prevTab;
  // Close again to leave view clean for later tests.
  const openFold = findById(itemsTable('skills', 'codex-cli') as unknown as FakeNode, 'mark-legend') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void };
  openFold.ontoggle({ currentTarget: { open: false } });

  // Opening a row on the tool tab still lists all 5 tools in order, Claude Code first.
  findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'open-skills-alpha')!.click();
  const openedTabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.deepEqual(findAll(openedTabTree, el => el.className.split(/\s+/).includes('details-tool-label')).map(el => textOf(el)),
    ['Claude Code', 'Copilot CLI', 'Codex', 'Pi', 'OpenCode']);
  findById(openedTabTree, 'open-skills-alpha')!.click();
});

test('tool tab section jump lists all drawn section names without counts, sets data-section on plugins, and omits jump for a single section', () => {
  const { onSkill, library } = installFiveToolFixture();
  const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const pluginHead = findAll(tabTree, el => el.className.split(/\s+/).includes('ov-section-plugins'))[0]!;
  assert.equal(pluginHead.dataset.section, 'plugins', 'pluginSection sets data-section="plugins"');

  const jump = findAll(tabTree, el => el.className.split(/\s+/).includes('section-jump'))[0];
  assert.ok(jump, 'tool tab renders section jump when multiple sections are drawn');
  assert.equal(textOf(findAll(jump, el => el.className.split(/\s+/).includes('section-jump-lead'))[0]), 'Jump to:');
  const links = findAll(jump, el => el.className.split(/\s+/).includes('section-jump-link'));
  assert.deepEqual(links.map(el => [el.attrs.id, textOf(el), 'hidden' in el.attrs]), [
    ['jump-on', 'On', false],
    ['jump-found', 'Found', false],
    ['jump-plugins', 'From plugins', false],
    ['jump-away', 'Not in Claude Code', false],
    ['jump-off', 'Off', false],
  ]);

  // Single-section tool tab omits the section jump.
  app.home = makeFiveToolHome([onSkill], { alpha: library.alpha });
  const singleTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.equal(findAll(singleTree, el => el.className.split(/\s+/).includes('section-jump')).length, 0);
});

test('Library and its Files view keep all tool marks, pin grouped What the marks mean outside the scroll area (forgotten on way in), and the Library draws Jump to', () => {
  installFiveToolFixture();
  openKind('skills');
  const libTree = libraryTable() as unknown as FakeNode;
  const libAlpha = findAll(libTree, el => el.attrs['data-key'] === 'skills-alpha')[0]!;
  const libPlugin = findAll(libTree, el => el.className.split(/\s+/).includes('ov-plugin-row'))[0]!;
  assert.equal(findAll(libAlpha, el => el.className.split(/\s+/).includes('tool-mark')).length, 5);
  assert.equal(findAll(libPlugin, el => el.className.split(/\s+/).includes('tool-mark')).length, 5);
  const scroller = findAll(libTree, el => el.className.split(/\s+/).includes('matrix'))[0]!;
  const foot = findAll(libTree, el => el.className.split(/\s+/).includes('legend-foot'))[0];
  const toolbar = findAll(libTree, el => el.className.split(/\s+/).includes('toolbar'))[0]!;
  assert.equal(findById(toolbar, 'mark-legend'), undefined, 'Library does not place What the marks mean in the toolbar');
  assert.equal(findAll(scroller, el => el.className.split(/\s+/).includes('legend-foot')).length, 0, 'Library pins .legend-foot outside .scroll.matrix');
  const legendFold = findById(foot, 'mark-legend');
  assert.ok(legendFold && legendFold.tag === 'details', 'Library places What the marks mean in .legend-foot');
  assert.equal('open' in legendFold.attrs, false, 'Library What the marks mean starts closed');
  const toggleEl = findById(legendFold, 'mark-legend-toggle')!;
  assert.equal(textOf(toggleEl), 'What the marks mean');
  assert.equal(toggleEl.attrs['aria-controls'], 'mark-legend-body');
  assert.equal(findById(libTree, 'mark-legend-body'), undefined, 'Library legend body stays absent while closed');
  assert.equal(findAll(libTree, el => el.className.split(/\s+/).includes('legend-item')).length, 0);

  const openLibraryLegend = () => {
    const foldEl = findById(libraryTable() as unknown as FakeNode, 'mark-legend') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void };
    foldEl.ontoggle({ currentTarget: { open: true } });
    return libraryTable() as unknown as FakeNode;
  };
  const openTree = openLibraryLegend();
  const openFoot = findAll(openTree, el => el.className.split(/\s+/).includes('legend-foot'))[0]!;
  const body = findById(openFoot, 'mark-legend-body')!;
  const openFold = findById(openFoot, 'mark-legend')!;
  assert.ok(body, 'opening Library What the marks mean draws #mark-legend-body in .legend-foot');
  assert.ok(openFoot.children.indexOf(body) < openFoot.children.indexOf(openFold), 'opened Library key renders above its toggle');
  const items = findAll(body, el => el.className.split(/\s+/).includes('legend-item')).map(el => textOf(el));
  assert.deepEqual(items, ['Has a copy', 'No copy', 'Kept out', 'Has it another way, not from Central Knot']);

  // openKind, another home, and another segment forget the open key (re-entry visit is checked in e2e harnessFlow).
  openKind('skills');
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'mark-legend-body'), undefined, 'openKind forgets open key');
  openLibraryLegend();
  const savedHome = app.home;
  app.home = { ...savedHome!, home: '/library-other-home' };
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'mark-legend-body'), undefined, 'another home forgets open key');
  app.home = savedHome;
  openLibraryLegend();
  app.libraryKind = 'all';
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'mark-legend-body'), undefined, 'another segment forgets open key');
  openKind('skills');
  assert.equal(findAll(libTree, el => el.className.split(/\s+/).includes('section-jump')).length, 1);

  const filesTree = skillsBrowser(() => ({ where: [], contents: [] }), () => {}) as unknown as FakeNode;
  const firstListRow = findAll(filesTree, el => el.className.split(/\s+/).includes('list-row'))[0]!;
  assert.equal(findAll(firstListRow, el => el.className.split(/\s+/).includes('tool-mark')).length, 5);
});

test('On the Library an Off item’s row draws no struck marks, only what differs (a copy still to leave); a plugin’s item off in one tool keeps its struck mark; the key leaves Off out', () => {
  setRenderer(() => {});
  const plan = (over: Partial<NonNullable<LibraryFacts['plan']>>) => ({ orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [], ...over });
  // Off and in no tool; Off with Codex's folder still to go when sync runs, and the same where that removal is held (Codex's
  // folder can't be written just now: still in Codex until sync runs); On, with its plugin's copy off in Copilot CLI.
  const nowhere = makeFact('off-one');
  const leaving = makeFact('leaving-one', { copies: { 'codex-cli': makeCopy('leaving-one') }, plan: plan({ remove: ['codex-cli'] }) });
  const held = makeFact('held-one', { copies: { 'codex-cli': makeCopy('held-one') }, cannot: { 'codex-cli': 'Codex’s skills folder can’t be written.' }, plan: plan({ remove: ['codex-cli'] }) });
  const plugOff = makeFact('plug-off', {
    copies: { 'claude-cli': makeCopy('plug-off') }, plugin: { 'copilot-cli': { plugin: 'other-kit', marketplace: 'team', off: true } }, plan: plan({ current: ['claude-cli'] }),
  });
  app.home = makeFiveToolHome([nowhere, leaving, held, plugOff],
    { 'off-one': makeItem('off-one', false), 'leaving-one': makeItem('leaving-one', false), 'held-one': makeItem('held-one', false), 'plug-off': makeItem('plug-off', true) });
  unpin();
  openKind('skills');
  const tree = libraryTable() as unknown as FakeNode;
  const marksOf = (key: string) => findAll(findAll(tree, el => el.attrs['data-key'] === `skills-${key}`)[0], el => el.className.split(/\s+/).includes('tool-mark'));
  const drawn = (key: string) => marksOf(key).filter(el => !el.className.includes('mark-blank')).map(el => [el.dataset.tool, el.dataset.look]);
  assert.equal(marksOf('off-one').length, 5, 'a place for every tool');
  assert.deepEqual(drawn('off-one'), [], 'nothing struck through on an item that is Off everywhere');
  const label = findAll(findAll(tree, el => el.attrs['data-key'] === 'skills-off-one')[0], el => el.className.split(/\s+/).includes('tool-marks'))[0]!.attrs['aria-label'];
  for (const name of ['Claude Code', 'Copilot CLI', 'Codex', 'Pi', 'OpenCode']) assert.ok(label?.includes(`${name}: no copy while it is off.`), `its label still names ${name}: ${label}`);
  assert.deepEqual(drawn('leaving-one'), [['codex-cli', 'waits']], 'the copy still to leave Codex keeps its glyph');
  assert.deepEqual(drawn('held-one'), [['codex-cli', 'waits']], 'a held removal is drawn as its tag says it: removed when sync runs, not can’t take it');
  assert.deepEqual(drawn('plug-off').find(([tool]) => tool === 'copilot-cli'), ['copilot-cli', 'off'], 'a plugin’s item off in Copilot CLI keeps its struck mark');
  const foot = findAll(tree, el => el.className.split(/\s+/).includes('legend-foot'))[0]!;
  (findById(foot, 'mark-legend') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open: true } });
  const keyed = findAll(findById(libraryTable() as unknown as FakeNode, 'mark-legend-body'), el => el.className.split(/\s+/).includes('legend-item')).map(el => textOf(el));
  assert.deepEqual(keyed, ['Has a copy', 'Off there', 'Removed when sync runs']);
  (findById(libraryTable() as unknown as FakeNode, 'mark-legend') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open: false } });
});

test('Each (?) on an opened row’s tool line opens its own card: an Off agent Pi has a copy of its own of, as a skill', () => {
  setRenderer(() => {});
  const base = makeFiveToolHome([], {});
  const fact = makeFact('reviewer', { copies: { 'pi-cli': makeCopy('reviewer', 'h-own') }, plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: ['pi-cli'] } });
  app.home = { ...base, agents: { ...base.agents, tools: FIVE, items: [fact], library: { reviewer: makeItem('reviewer', false) } } } as HomeView;
  unpin();
  Object.assign(app, { page: 'library', libraryKind: 'agents', libraryView: 'list', outcome: undefined, busy: undefined });
  openKind('agents');
  findById(libraryTable() as unknown as FakeNode, 'open-agents-reviewer')!.click();
  const tree = libraryTable() as unknown as FakeNode;
  const piLine = findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Pi')!;
  const marks = findAll(piLine, el => el.classList.contains('info-mark'));
  assert.deepEqual(marks.map(mark => [mark.attrs.id, textOf(findById(tree, mark.attrs['aria-describedby']!)!)]), [
    ['line-info-agents-reviewer-pi-cli', 'It is left alone while the agent is off; before it is written over, a copy Central Knot doesn’t have yet is kept as a version.'],
    ['line-info-agents-reviewer-pi-cli-2', 'Pi has no agents: this is a skill file, with no context, tool limits or model of its own.'],
  ]);
});

test('domstub maps hyphenated data-* attributes to camelCase dataset keys', () => {
  const probe = document.createElement('div') as unknown as FakeNode;
  probe.setAttribute('data-foo-bar', 'ok');
  assert.equal(probe.dataset.fooBar, 'ok');
});

test('settleDescriptions hides only the long-name row’s description when docked, while keeping name-cut on undocked tables', () => {
  const runSettle = (docked: boolean) => {
    const tableClasses = new Set<string>();
    const makeRow = (mainWidth: number, cutAboutWidth: number, rawAboutWidth: number) => {
      const classes = new Set<string>();
      const cell = {
        clientWidth: 460,
        classList: {
          add: (...names: string[]) => names.forEach(n => classes.add(n)),
          remove: (...names: string[]) => names.forEach(n => classes.delete(n)),
          contains: (name: string) => classes.has(name),
        },
        querySelector: (sel: string) => (sel === '.ov-name-main' ? { offsetWidth: mainWidth } : null),
      };
      const about = {
        offsetTop: 0,
        offsetHeight: 40,
        get clientWidth() { return classes.has('name-cut') ? cutAboutWidth : rawAboutWidth; },
        parentElement: cell,
      };
      return { classes, cell, about };
    };
    const longRow = makeRow(320, 210, 60);
    const shortRow = makeRow(120, 260, 260);
    const rows = [longRow, shortRow];
    const table = {
      classList: {
        remove: (...names: string[]) => names.forEach(n => tableClasses.delete(n)),
        toggle: (name: string, on: boolean) => { if (on) tableClasses.add(name); else tableClasses.delete(name); },
        contains: (name: string) => tableClasses.has(name),
      },
      closest: (sel: string) => (docked && sel === '.docked' ? {} : null),
      querySelectorAll: (sel: string) => {
        if (sel === '.ov-name-about') return rows.map(r => r.about);
        if (sel === '.name-cut') return rows.filter(r => r.classes.has('name-cut')).map(r => r.cell);
        if (sel === '.name-cut, .no-about') return rows.filter(r => r.classes.has('name-cut') || r.classes.has('no-about')).map(r => r.cell);
        return [];
      },
    };
    const prevAll = document.querySelectorAll;
    (document as unknown as { querySelectorAll: (sel: string) => unknown[] }).querySelectorAll = (sel: string) => (sel === '.ov' ? [table] : []);
    try { runAfterLayout(); } finally { (document as unknown as { querySelectorAll: typeof prevAll }).querySelectorAll = prevAll; }
    return {
      tableNoAbout: tableClasses.has('no-about'),
      longNameCut: longRow.classes.has('name-cut'),
      longCellNoAbout: longRow.classes.has('no-about'),
      shortCellNoAbout: shortRow.classes.has('no-about'),
    };
  };
  assert.deepEqual(runSettle(false), { tableNoAbout: false, longNameCut: true, longCellNoAbout: false, shortCellNoAbout: false });
  assert.deepEqual(runSettle(true), { tableNoAbout: false, longNameCut: false, longCellNoAbout: true, shortCellNoAbout: false });
});

test('settleDescriptions drops only a cramped tagged row’s own description while keeping short fitting tagged and untagged neighbors visible', () => {
  const tableClasses = new Set<string>();
  const makeRow = ({ tagged, mainWidth, aboutWidth, wrapped = false }: { tagged: boolean; mainWidth: number; aboutWidth: number; wrapped?: boolean }) => {
    const classes = new Set<string>();
    const cell = {
      clientWidth: 420,
      classList: {
        add: (...names: string[]) => names.forEach(n => classes.add(n)),
        remove: (...names: string[]) => names.forEach(n => classes.delete(n)),
        contains: (name: string) => classes.has(name),
      },
      querySelector: (sel: string) => {
        if (sel === '.ov-name-main') return { offsetWidth: mainWidth };
        if (sel === ':scope > .row-tag') return tagged ? {} : null;
        return null;
      },
    };
    const about = {
      offsetTop: wrapped ? 40 : 0,
      offsetHeight: 40,
      clientWidth: aboutWidth,
      parentElement: cell,
    };
    return { classes, cell, about };
  };
  const crampedTag = makeRow({ tagged: true, mainWidth: 120, aboutWidth: 40, wrapped: true });
  const fittingTag = makeRow({ tagged: true, mainWidth: 110, aboutWidth: 180 });
  const untaggedNeighbor = makeRow({ tagged: false, mainWidth: 130, aboutWidth: 260 });
  const rows = [crampedTag, fittingTag, untaggedNeighbor];
  const table = {
    classList: {
      remove: (...names: string[]) => names.forEach(n => tableClasses.delete(n)),
      toggle: (name: string, on: boolean) => { if (on) tableClasses.add(name); else tableClasses.delete(name); },
      contains: (name: string) => tableClasses.has(name),
    },
    closest: () => null,
    querySelectorAll: (sel: string) => {
      if (sel === '.ov-name-about') return rows.map(r => r.about);
      if (sel === '.name-cut') return rows.filter(r => r.classes.has('name-cut')).map(r => r.cell);
      if (sel === '.name-cut, .no-about') return rows.filter(r => r.classes.has('name-cut') || r.classes.has('no-about')).map(r => r.cell);
      return [];
    },
  };
  const prevAll = document.querySelectorAll;
  (document as unknown as { querySelectorAll: (sel: string) => unknown[] }).querySelectorAll = (sel: string) => (sel === '.ov' ? [table] : []);
  try { runAfterLayout(); } finally { (document as unknown as { querySelectorAll: typeof prevAll }).querySelectorAll = prevAll; }
  assert.deepEqual({
    tableNoAbout: tableClasses.has('no-about'),
    crampedNoAbout: crampedTag.classes.has('no-about'),
    fittingNoAbout: fittingTag.classes.has('no-about'),
    untaggedNoAbout: untaggedNeighbor.classes.has('no-about'),
  }, {
    tableNoAbout: false,
    crampedNoAbout: true,
    fittingNoAbout: false,
    untaggedNoAbout: false,
  });
});

const emptyKind = (tools: HarnessId[]) => ({ tools, items: [], library: {}, notices: [], gate: { state: 'open' }, unread: [], problems: [], access: { allowed: true } });

function makeHome(homePath: string, skills: Record<string, unknown>[], library: Record<string, unknown> = {}, notices: ItemNotice[] = []): HomeView {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  return {
    home: homePath, label: 'Test', syncOn: true, mode: 'fixture', readId: 1, snapshots: [],
    sync: { managed: tools, present: tools, caughtUp: [], gate: { state: 'open' }, access: { allowed: true } },
    skills: { ...emptyKind(tools), items: skills, library, notices },
    mcp: emptyKind(tools),
    agents: emptyKind(tools),
    pluginItems: [],
  } as unknown as HomeView;
}

const fromSelect = (tree: unknown, value: string) => {
  let select = findById(tree, 'item-from') as (FakeNode & { onchange?: (event: unknown) => void }) | undefined;
  if (!select) {
    (findById(tree, 'library-filter') as FakeNode | undefined)?.click();
    select = findById(libraryTable(), 'item-from') as (FakeNode & { onchange?: (event: unknown) => void }) | undefined;
  }
  assert.ok(select?.onchange, 'From select is drawn');
  select.onchange({ target: { value } });
};

test('hiding an open differing row with From clears comparing before header reads listResult and headerNotices', () => {
  setRenderer(() => {});
  const packLink = pluginLink('pack', 'team');
  const notice: ItemNotice = { kind: 'edit', key: 'alpha', item: 'alpha', history: 'ev-alpha', winner: 'claude-cli', losers: [], orderProved: true };
  state.home = makeHome('/tmp/matrix-header-rule', [
    { key: 'alpha', name: 'alpha', description: 'Alpha skill.', copies: { 'claude-cli': { hash: 'h1', directory: '/a' }, 'copilot-cli': { hash: 'h2', directory: '/b' } }, hashes: { 'claude-cli': 'h1', 'copilot-cli': 'h2' }, except: [], fromSource: { link: packLink, title: 'pack', waits: false, removed: false }, takeInAnswers: { click: { wait: 'differs' }, rule: { wait: 'differs' } } },
    { key: 'beta', name: 'beta', description: 'Beta skill.', copies: { 'claude-cli': { hash: 'h3', directory: '/c' } }, hashes: { 'claude-cli': 'h3' }, except: [] },
  ], {}, [notice]);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 10, shownWhole: undefined });
  openKind('skills');
  state.said.seq = 1;
  state.outcome = { page: 'library', text: 'Earlier result for alpha.', rows: [{ kind: 'skills', key: 'alpha' }], said: 1, act: { label: 'Undo', id: 'outcome-undo', run: () => {} } };
  const first = libraryTable();
  state.said.seq = 2;
  findById(first, 'open-skills-alpha')?.click();
  // Open the Notices card so syncNotice draws alpha's name as whole (button when closed, strong when open).
  headerNotices(false)?.control.click();
  assert.equal(listResult().length, 0, 'older result steps aside while alpha copy question is open');
  assert.equal(findById(headerNotices(false)?.lines, 'notice-open-ev-alpha'), undefined, 'open row name is not a link while open');
  // Now hide alpha via From: Your own, and read header BEFORE libraryTable() (as renderer.ts renderHeader precedes renderPage).
  const drawn = libraryTable();
  fromSelect(drawn, 'yours');
  const headerAfter = listResult();
  const noticesAfter = headerNotices(false);
  assert.ok(headerAfter.some(band => textOf(band).includes('Earlier result for alpha.')), 'result shows immediately in header once From hides the open row');
  assert.ok(findById(noticesAfter?.lines, 'notice-open-ev-alpha'), 'notice name links immediately in header once From hides the open row');
});

test('hiding a closed row with an armed Delete disarms it so reopening it does not show Delete it now', () => {
  setRenderer(() => {});
  const packLink = pluginLink('pack', 'team');
  const libItem = { ...newItem('alpha', 'alpha'), on: true, hash: 'h1', applied: { 'claude-cli': 'h1' } };
  state.home = makeHome('/tmp/matrix-armed-delete', [
    { key: 'alpha', name: 'alpha', description: 'Alpha skill.', on: true, copies: { 'claude-cli': { hash: 'h1', directory: '/a' } }, hashes: { 'claude-cli': 'h1' }, except: [], fromSource: { link: packLink, title: 'pack', waits: false, removed: false } },
    { key: 'beta', name: 'beta', description: 'Beta skill.', on: true, copies: { 'claude-cli': { hash: 'h3', directory: '/c' } }, hashes: { 'claude-cli': 'h3' }, except: [] },
  ], { alpha: libItem });
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 20, shownWhole: undefined, outcome: undefined });
  openKind('skills');
  // Open alpha and arm Delete.
  findById(libraryTable(), 'open-skills-alpha')?.click();
  findById(libraryTable(), 'delete-skills-alpha')?.click();
  assert.ok(findById(libraryTable(), 'delete-confirm-skills-alpha'), 'Delete it now is armed');
  // Close alpha's details, hide alpha with From: Your own, draw, restore From: Anywhere, reopen alpha.
  findById(libraryTable(), 'open-skills-alpha')?.click();
  fromSelect(libraryTable(), 'yours');
  libraryTable();
  fromSelect(libraryTable(), 'anywhere');
  findById(libraryTable(), 'open-skills-alpha')?.click();
  const reopened = libraryTable();
  assert.equal(findById(reopened, 'delete-confirm-skills-alpha'), undefined, 'armed Delete is disarmed after hidden while closed');
  assert.ok(findById(reopened, 'delete-skills-alpha'), 'quiet Delete… button is shown again');
});

test('tableOf skips drawnRows when nothing is open, armed or viewing a file, and still reconciles when a row is open', () => {
  setRenderer(() => {});
  let originReads = 0;
  const alpha = { key: 'alpha', name: 'alpha', description: 'Alpha skill.', copies: { 'claude-cli': { hash: 'h1', directory: '/a' } }, hashes: { 'claude-cli': 'h1' }, except: [] };
  state.home = makeHome('/tmp/matrix-cost-nothing', [alpha]);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 25, shownWhole: undefined, outcome: undefined });
  openKind('skills');
  // Warm pluginsHere's WeakMap cache and factsCache on this home, then instrument the cached row's fromSource.
  libraryTable();
  const cached = rowByKey('skills', 'alpha')!;
  Object.defineProperty(cached, 'fromSource', { enumerable: true, configurable: true, get() { originReads++; return undefined; } });
  originReads = 0;
  listResult();
  headerNotices(false);
  noticeKindsShown();
  assert.equal(originReads, 0, 'tableOf does not run drawnRows when nothing is open, armed or viewing a file');
  // Opening a row makes tableOf run the reconcile again.
  findById(libraryTable(), 'open-skills-alpha')?.click();
  originReads = 0;
  listResult();
  headerNotices(false);
  noticeKindsShown();
  assert.equal(originReads, 3, 'tableOf still reconciles across header and sidebar calls when a row is open');
});

test('Escape while Library Find’s answer is still out keeps an open body-matched row open', async () => {
  setRenderer(() => {});
  const alpha = { key: 'alpha', name: 'alpha', description: 'Alpha skill.', copies: { 'claude-cli': { hash: 'h1', directory: '/a' } }, hashes: { 'claude-cli': 'h1' }, except: [] };
  const beta = { key: 'beta', name: 'beta', description: 'Beta skill.', copies: { 'claude-cli': { hash: 'h3', directory: '/c' } }, hashes: { 'claude-cli': 'h3' }, except: [] };
  state.home = makeHome('/tmp/matrix-escape-find', [alpha, beta]);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 28, shownWhole: undefined, outcome: undefined });
  openKind('skills');
  findById(libraryTable(), 'open-skills-alpha')?.click();
  assert.equal(findById(libraryTable(), 'open-skills-alpha')?.attrs['aria-expanded'], 'true', 'alpha starts open');
  let reply: ((answer: { ready: boolean; home: string; rows: { id: string }[] }) => void) | undefined;
  nextSearch = () => new Promise(resolve => { reply = resolve; });
  try {
    const input = findById(libraryTable(), 'find') as (FakeNode & { oninput?: (event: unknown) => void }) | undefined;
    assert.ok(input?.oninput, 'Find input is drawn');
    // Type text matching only in alpha's body (not key or description); main has not answered yet.
    input.oninput({ target: { value: 'bodyneedle' } });
    assert.ok(reply, 'Library Find sent a search request to main');
    dispatch('keydown', { key: 'Escape', target: { id: 'find' } });
    const afterEscape = libraryTable();
    assert.equal(findById(afterEscape, 'open-skills-alpha')?.attrs['aria-expanded'], 'true', 'Escape while Find’s answer is still out keeps the open row open');
    reply({ ready: true, home: '/tmp/matrix-escape-find', rows: [] });
    await new Promise(done => setImmediate(done));
    // Once Find actually receives an answer excluding alpha (without Escape), alpha closes and stays closed once Find is cleared.
    const inputAgain = findById(libraryTable(), 'find') as (FakeNode & { oninput?: (event: unknown) => void }) | undefined;
    inputAgain?.oninput?.({ target: { value: 'nomatch' } });
    reply?.({ ready: true, home: '/tmp/matrix-escape-find', rows: [] });
    await new Promise(done => setImmediate(done));
    assert.equal(findById(libraryTable(), 'open-skills-alpha'), undefined, 'answered Find hides alpha');
    dispatch('keydown', { key: 'Escape', target: { id: 'find' } });
    assert.equal(findById(libraryTable(), 'open-skills-alpha')?.attrs['aria-expanded'], 'false', 'answered Find closed alpha so clearing Find leaves it closed');
  } finally {
    nextSearch = undefined;
  }
});

test('openKind with a key not yet in state.home awaits the owed home read and opens through reveal even under From: Your own', async () => {
  setRenderer(() => {});
  const packLink = pluginLink('pack', 'team');
  const beta = { key: 'beta', name: 'beta', description: 'Beta skill.', copies: { 'claude-cli': { hash: 'h3', directory: '/c' } }, hashes: { 'claude-cli': 'h3' }, except: [] };
  const fromPlugin = { key: 'from-plugin', name: 'from-plugin', description: 'New plugin skill.', copies: { 'claude-cli': { hash: 'h4', directory: '/d' } }, hashes: { 'claude-cli': 'h4' }, except: [], fromSource: { link: packLink, title: 'pack', waits: false, removed: false } };
  const homeBefore = makeHome('/tmp/matrix-waiting-open', [beta]);
  const homeAfter = makeHome('/tmp/matrix-waiting-open', [beta, fromPlugin]);
  const homeGone = makeHome('/tmp/matrix-waiting-open', [beta]);
  state.home = homeBefore;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 30, shownWhole: undefined, outcome: undefined });
  openKind('skills');
  // Leave the Library filtered to From: Your own (which hides plugin-sourced rows).
  fromSelect(libraryTable(), 'yours');
  libraryTable();
  let resolveRefresh: ((view: HomeView | null) => void) | undefined;
  let refreshCalls = 0;
  nextRefresh = () => { refreshCalls++; return new Promise<HomeView | null>(resolve => { resolveRefresh = resolve; }); };
  try {
    // Plugin page enables a plugin (oweHomeRead + in-flight readHomeOnce) and user follows Its items link before refresh lands.
    state.page = 'plugins';
    oweHomeRead();
    const readDone = readHomeOnce();
    openKind('skills', { key: 'from-plugin' });
    // Intermediate render on homeBefore before refresh lands.
    listResult();
    libraryTable();
    // Owed home read returns homeAfter (containing from-plugin): reveal lets go of From: Your own and opens it.
    resolveRefresh!(homeAfter);
    await readDone;
    await new Promise(done => setImmediate(done));
    const arrived = libraryTable();
    assert.equal(refreshCalls, 1, 'shares the in-flight readHomeOnce instead of starting a second refresh');
    assert.equal(findById(arrived, 'open-skills-from-plugin')?.attrs['aria-expanded'], 'true', 'row opens through reveal once the owed home read brings it');
    // Once open, if a later read removes it and another brings it back, it closes instead of reopening.
    state.home = homeGone;
    libraryTable();
    state.home = homeAfter;
    const backAgain = libraryTable();
    assert.equal(findById(backAgain, 'open-skills-from-plugin')?.attrs['aria-expanded'], 'false', 'row stays closed once a read genuinely dropped it');
    // When owed read resolves without the requested item, nothing opens and From stays untouched.
    fromSelect(libraryTable(), 'yours');
    libraryTable();
    state.page = 'plugins';
    oweHomeRead();
    openKind('skills', { key: 'never-there' });
    resolveRefresh!(homeAfter);
    await new Promise(done => setImmediate(done));
    const missing = libraryTable();
    assert.equal(findById(missing, 'open-skills-from-plugin'), undefined, 'From: Your own stays untouched when the owed read does not hold the requested row');
  } finally {
    nextRefresh = undefined;
  }
});

test('Library header result for a single item keeps its bold name with no file mark', () => {
  installFiveToolFixture();
  const prevPage = app.page, prevOutcome = app.outcome, prevKind = app.libraryKind, prevView = app.libraryView;
  try {
    app.page = 'library';
    app.libraryKind = 'skills';
    app.libraryView = 'list';
    app.outcome = { page: 'library', items: ['alpha'], rows: [{ kind: 'skills', key: 'alpha' }], band: true, text: 'alpha is off: no tool has it. Central Knot keeps it.' };
    const header = listResult() as unknown as FakeNode[];
    const bold = header.flatMap(node => findAll(node, el => el.tag === 'strong' && el.classList.contains('item-name')));
    const marks = header.flatMap(node => findAll(node, el => el.classList.contains('row-file-btn')));
    assert.deepEqual([bold.map(textOf), marks.length], [['alpha'], 0]);
    // Passing a mark to outcomeBand attaches it once after the first bold occurrence with trailing punctuation kept together.
    app.page = 'history';
    app.outcome = { page: 'history', item: 'alpha', rows: [{ kind: 'skills', key: 'alpha' }], band: true, text: 'alpha: alpha is now current.' };
    const markEl = document.createElement('button') as unknown as HTMLElement;
    markEl.className = 'row-file-btn';
    const band = outcomeBand(undefined, new Map([['alpha', { mark: markEl }]])) as unknown as FakeNode;
    assert.equal(textOf(findNode(band, el => el.classList.contains('band-text'))), 'alpha: alpha is now current.');
    assert.equal(findAll(band, el => el.classList.contains('row-file-btn')).length, 1);
    const alphaSpan = findNode(band, el => el.classList.contains('band-name-mark'))!;
    assert.equal(textOf(alphaSpan), 'alpha:');
    assert.equal(alphaSpan.classList.contains('mark-with-punct'), false, 'colon after mark does not get .mark-with-punct');
    // Passing a map of marks attaches each name's mark once in order, keeping trailing commas inside .band-name-mark.
    app.page = 'settings';
    app.outcome = { page: 'settings', items: ['draft', 'polish', 'triage'], rows: [{ kind: 'skills', key: 'draft' }, { kind: 'skills', key: 'polish' }, { kind: 'skills', key: 'triage' }], band: true, settingsBand: true,
      text: 'draft, polish and triage are out of Central Knot again, and listed with the removed items below. Each tool has what it had before.' };
    const mk = (id: string) => { const el = document.createElement('button') as unknown as HTMLElement; el.className = 'row-file-btn'; el.setAttribute('id', id); return { mark: el }; };
    const multi = outcomeBand(undefined, new Map([['draft', mk('m-draft')], ['polish', mk('m-polish')], ['triage', mk('m-triage')]])) as unknown as FakeNode;
    assert.deepEqual(findAll(multi, el => el.classList.contains('row-file-btn')).map(el => el.attrs.id), ['m-draft', 'm-polish', 'm-triage']);
    assert.deepEqual(findAll(multi, el => el.classList.contains('band-name-mark')).map(el => [textOf(el), el.classList.contains('mark-with-punct')]),
      [['draft,', true], ['polish', false], ['triage', false]]);
  } finally {
    app.page = prevPage;
    app.outcome = prevOutcome;
    app.libraryKind = prevKind;
    app.libraryView = prevView;
  }
});

const markupOf = (node: unknown): unknown => {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return null;
  const el = node as FakeNode & { value?: string };
  const attrs = Object.fromEntries(Object.entries(el.attrs).sort(([a], [b]) => a.localeCompare(b)));
  if (el.tag === 'option' && el.value !== undefined) attrs.value = el.value;
  const cls = el.className.trim();
  const minWidth = typeof el.style?.minWidth === 'string' && el.style.minWidth ? el.style.minWidth : undefined;
  return {
    tag: el.tag,
    ...(cls ? { class: cls } : {}),
    ...(Object.keys(attrs).length ? { attrs } : {}),
    ...(minWidth ? { minWidth } : {}),
    children: (el.children ?? []).map(markupOf).filter(child => child !== null && child !== ''),
  };
};

test('Library toolbar groups controls, keeps Put in order in words at held width, uses short waiting, hides Copies differ at 0 while holding its visit room, and leaves tool tab bar identical to next', () => {
  const { onSkill, library } = installFiveToolFixture();
  const differing = makeFact('clash', {
    copies: { 'claude-cli': makeCopy('clash', 'h1'), 'copilot-cli': makeCopy('clash', 'h2') },
    takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } },
  });
  const waitingSkill = makeFact('waiter', {
    on: true,
    copies: { 'claude-cli': makeCopy('waiter') },
    plan: { orderProved: true, keep: [], write: ['copilot-cli'], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const pluginItems: HomeView['pluginItems'] = [
    { tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', off: false, listed: true, items: [{ kind: 'skill', name: 'triage', description: 'Triages.' }] },
  ];
  const home = makeFiveToolHome([onSkill, differing, makeFact('off-one'), waitingSkill], { alpha: library.alpha, 'off-one': library['off-one'], waiter: makeItem('waiter', true) }, pluginItems);
  home.syncOn = false;
  home.agents = { ...home.agents, unread: ['claude-cli'] };
  app.home = home;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 40 });
  openKind('all');
  let libTree!: FakeNode;
  drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
  const bar = findAll(libTree, el => el.className.split(/\s+/).includes('library-toolbar'))[0];
  assert.ok(bar, 'Library draws .library-toolbar');
  assert.deepEqual(bar.children.map(c => (c as FakeNode).className.split(/\s+/)[0]), ['toolbar-lead', 'toolbar-group']);
  assert.equal(findAll(findById(libTree, 'chip-attention'), el => el.tag === 'svg').length, 0, 'Library Copies differ has no ± glyph');
  const selectBtn = findById(libTree, 'library-select')!;
  assert.equal(findAll(selectBtn, el => el.tag === 'svg').length, 0, 'Select has no tick icon');
  assert.equal(selectBtn.className.split(/\s+/).includes('collapsible'), false, 'Select never collapses to icon');
  assert.equal(textOf(bar).includes('Nothing waiting · sync off'), false, 'Nothing waiting · sync off leaves the Library bar');
  // Item 1 & Short-list 3: Library waiting count says what waits (1 to sync, 12 to sync, reserving 99 to sync; same hover "N change(s) waiting").
  const waitEl = findAll(bar, el => el.className.split(/\s+/).includes('apply-waiting'))[0]!;
  assert.equal(textOf(waitEl), '1 to sync');
  assert.equal(waitEl.attrs.title, '1 change waiting');
  assert.equal(textOf(bar).includes('change'), false, 'Library bar never says "change" or "changes"');
  assert.equal(textOf(findAll(bar, el => el.className.split(/\s+/).includes('apply-state') && el.className.split(/\s+/).includes('band-unshown'))[0]), '99 to sync');
  // Plural waiting count (12 to sync, hover "12 changes waiting").
  const twelve = Array.from({ length: 12 }, (_, i) => makeFact(`wait-${i + 1}`, { on: true, copies: { 'claude-cli': makeCopy(`wait-${i + 1}`, `e-${i + 1}`) }, edited: ['claude-cli'] }));
  const twelveLib = Object.fromEntries(twelve.map(f => [f.key, makeItem(f.key, true)]));
  app.home = { ...makeFiveToolHome(twelve, twelveLib), syncOn: false };
  const twelveBar = findAll(libraryTable() as unknown as FakeNode, el => el.className.split(/\s+/).includes('library-toolbar'))[0]!;
  const twelveWait = findAll(twelveBar, el => el.className.split(/\s+/).includes('apply-waiting'))[0]!;
  assert.equal(textOf(twelveWait), '12 to sync');
  assert.equal(twelveWait.attrs.title, '12 changes waiting');
  app.home = home;
  drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
  // Known-empty MCP shows no 0 and is faint; unread Agents keeps 0?; non-empty Skills keeps count.
  const mcpSeg = findById(libTree, 'library-kind-mcp')!;
  assert.equal(mcpSeg.tag, 'button');
  assert.equal(mcpSeg.className.split(/\s+/).includes('kind-seg-empty'), true);
  assert.equal(textOf(mcpSeg), 'MCP servers');
  assert.equal(textOf(findById(libTree, 'library-kind-agents')!), 'Agents0?');
  // Zero-shift .order-slot.band-stack sits at the leading left edge of .toolbar-group before Filter/Sort, while Sort stays always visible before <select>.
  const rightGroup = findAll(bar, el => el.className.split(/\s+/).includes('toolbar-group'))[0]!;
  const groupClasses = rightGroup.children.map(c => (c as FakeNode).className.split(/\s+/)[0]);
  assert.ok(groupClasses.indexOf('order-slot') < groupClasses.indexOf('order'), '.order-slot sits before Sort in .toolbar-group');
  const idleOrder = findAll(bar, el => el.className.split(/\s+/).includes('order'))[0]!;
  assert.deepEqual(idleOrder.children.map(c => [(c as FakeNode).tag, (c as FakeNode).className.split(/\s+/)[0]]), [
    ['label', 'order-word'],
    ['span', 'select'],
  ]);
  assert.equal(textOf(idleOrder.children[0]), 'Sort');
  const idleSlot = findAll(bar, el => el.className.split(/\s+/).includes('order-slot'))[0]!;
  assert.ok(idleSlot.className.split(/\s+/).includes('band-stack'), 'order-slot uses .band-stack to hold Put in order width');
  assert.deepEqual(idleSlot.children.map(c => [(c as FakeNode).tag, (c as FakeNode).className, textOf(c)]), [
    ['span', 'order-put-room band-unshown', 'Put in order'],
  ]);
  pin(pinnedRows(app.pinned.list), 'skills-off-one', 'on');
  const heldTree = libraryTable() as unknown as FakeNode;
  const heldOrder = findAll(heldTree, el => el.className.split(/\s+/).includes('order'))[0]!;
  assert.equal(textOf(heldOrder.children[0]), 'Sort', 'Sort label stays visible while Put in order shows');
  const heldSlot = findAll(heldTree, el => el.className.split(/\s+/).includes('order-slot'))[0]!;
  const putBtn = findById(heldTree, 'put-in-order')!;
  assert.equal(putBtn.tag, 'button');
  assert.equal(textOf(putBtn), 'Put in order');
  assert.equal(putBtn.attrs['aria-label'], undefined, 'visible text "Put in order" is its accessible name');
  assert.deepEqual(heldSlot.children.map(c => [(c as FakeNode).tag, textOf(c)]), [['button', 'Put in order'], ['span', 'Put in order']]);
  assert.equal(findById(heldTree, 'item-order')?.attrs['aria-label'], 'Sort by');
  unpin();
  // Item 2: Copies differ never shows 0 when narrowed (From: Any plugin leaves 0 differing) or resolved, and holds empty room (.chip-room.band-unshown) for the rest of the visit.
  findById(libTree, 'library-filter')!.click();
  (findById(libraryTable() as unknown as FakeNode, 'item-from') as FakeNode & { onchange: (e: unknown) => void }).onchange({ target: { value: 'plugins' } });
  const narrowed = libraryTable() as unknown as FakeNode;
  assert.equal(findById(narrowed, 'chip-attention'), undefined, 'Copies differ is not shown at 0 when narrowed');
  assert.equal(findAll(narrowed, el => el.className.split(/\s+/).includes('chip-room') && el.className.split(/\s+/).includes('band-unshown')).length, 1, 'holds empty room once shown in the visit');
  findById(narrowed, 'from-clear')!.click();
  // When pressed over an empty kind segment (MCP), Copies differ stays pressed without showing 0.
  findById(libraryTable() as unknown as FakeNode, 'chip-attention')!.click();
  app.libraryKind = 'mcp';
  const pressedEmpty = findById(libraryTable() as unknown as FakeNode, 'chip-attention')!;
  assert.equal(pressedEmpty.attrs['aria-pressed'], 'true');
  assert.equal(textOf(pressedEmpty), 'Copies differ', 'pressed Copies differ at 0 shows no 0');
  app.libraryKind = 'all';
  findById(libraryTable() as unknown as FakeNode, 'chip-attention')!.click();
  // Resolving the last difference keeps empty room during the visit, and a new visit drops the room.
  const quietHome = makeFiveToolHome([onSkill, makeFact('off-one')], { alpha: library.alpha, 'off-one': library['off-one'] });
  app.home = quietHome;
  const resolvedSameVisit = libraryTable() as unknown as FakeNode;
  assert.equal(findById(resolvedSameVisit, 'chip-attention'), undefined);
  assert.equal(findAll(resolvedSameVisit, el => el.className.split(/\s+/).includes('chip-room')).length, 1, 'resolving last difference keeps empty room in same visit');
  app.visit = 41;
  const quietNewVisit = libraryTable() as unknown as FakeNode;
  assert.equal(findAll(quietNewVisit, el => el.className.split(/\s+/).includes('chip-room')).length, 0, 'new visit drops empty Copies differ room');
  // Item 9: Whole-bar markup comparison for a tool's own tab: routine-only Claude Code drops What the marks mean, while Copilot CLI (with waiter pending sync) keeps it.
  app.home = home;
  assert.equal(findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'mark-legend'), undefined, 'routine-only tool tab drops mark legend');
  const tabTree = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
  const tabBar = findAll(tabTree, el => el.className.split(/\s+/).includes('toolbar'))[0]!;
  assert.deepEqual(markupOf(tabBar), {
    tag: 'div',
    class: 'toolbar fit-bar',
    children: [
      {
        tag: 'div',
        class: 'find',
        children: [
          { tag: 'svg', class: 'icon find-glyph', children: [] },
          { tag: 'input', class: 'find-input', attrs: { 'aria-label': 'Find', id: 'find', placeholder: 'Find', spellcheck: 'false', type: 'text' }, children: [] },
        ],
      },
      {
        tag: 'div',
        class: 'chips',
        attrs: { 'aria-label': 'Show only', role: 'group' },
        children: [
          {
            tag: 'button',
            class: 'chip chip-warn',
            attrs: { 'aria-label': 'Copies differ 1', 'aria-pressed': 'false', 'data-tip': 'Copies differ', id: 'chip-attention', type: 'button' },
            children: [
              { tag: 'svg', class: 'icon chip-icon', children: [] },
              { tag: 'span', class: 'chip-label', children: ['Copies differ'] },
              { tag: 'span', class: 'chip-count', minWidth: '1ch', children: ['1'] },
            ],
          },
        ],
      },
      {
        tag: 'span',
        class: 'from',
        children: [
          { tag: 'label', class: 'from-word', attrs: { for: 'item-from' }, children: ['From'] },
          {
            tag: 'span',
            class: 'select select-bar from-select',
            children: [
              {
                tag: 'select',
                attrs: { 'aria-label': 'From', id: 'item-from', title: 'Anywhere' },
                children: [
                  { tag: 'option', attrs: { selected: '', value: 'anywhere' }, children: ['Anywhere'] },
                  { tag: 'option', attrs: { value: 'yours' }, children: ['Your own'] },
                  {
                    tag: 'optgroup',
                    attrs: { label: 'Plugins' },
                    children: [
                      { tag: 'option', attrs: { value: 'plugins' }, children: ['Any plugin'] },
                      { tag: 'option', attrs: { value: 'plugin:kit@team' }, children: ['kit'] },
                    ],
                  },
                ],
              },
              { tag: 'svg', class: 'icon', children: [] },
            ],
          },
        ],
      },
      {
        tag: 'span',
        class: 'order-slot band-stack',
        children: [
          { tag: 'span', class: 'order-put-room band-unshown', attrs: { 'aria-hidden': 'true' }, children: ['Put in order'] },
        ],
      },
      {
        tag: 'div',
        class: 'toolbar-end',
        children: [
          {
            tag: 'span',
            class: 'band-stack',
            children: [
              {
                tag: 'span',
                class: 'apply-state band-unshown',
                children: [
                  { tag: 'svg', class: 'icon', children: [] },
                  '99',
                  { tag: 'span', class: 'apply-words', children: [' changes waiting'] },
                ],
              },
              {
                tag: 'span',
                class: 'apply-state apply-quiet band-unshown',
                children: [
                  { tag: 'svg', class: 'icon tone-muted', children: [] },
                  'Nothing waiting · sync off',
                ],
              },
              {
                tag: 'span',
                class: 'apply-state apply-waiting',
                attrs: { title: '1 change waiting' },
                children: [
                  { tag: 'svg', class: 'icon tone-warning', children: [] },
                  '1',
                  { tag: 'span', class: 'apply-words', children: [' change waiting'] },
                ],
              },
            ],
          },
          {
            tag: 'details',
            class: 'fold',
            attrs: { id: 'mark-legend' },
            children: [
              {
                tag: 'summary',
                class: 'fold-head',
                attrs: { 'aria-controls': 'mark-legend-body', id: 'mark-legend-toggle' },
                children: [
                  'What the marks mean',
                  { tag: 'svg', class: 'icon tone-faint fold-chevron', children: [] },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
});

test('Library Filter holds only filters, usage controls sit in the foot line, combined/unused bands offer Include used and focus Filter, and Escape/visit/home reset Filter', () => {
  const { onSkill, library } = installFiveToolFixture();
  const pluginItems: HomeView['pluginItems'] = [
    { tool: 'claude-cli', plugin: 'kit-super-long-name-plugin', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'triage', description: 'Triage.', path: 'skills/triage' }] },
  ];
  const home = makeFiveToolHome([onSkill], { alpha: library.alpha }, pluginItems);
  const prevUsage = app.usage;
  const prevGetById = document.getElementById;
  let currentTree: FakeNode | undefined;
  setRenderer(() => { currentTree = libraryTable() as unknown as FakeNode; });
  document.getElementById = ((id: string) => (currentTree ? findById(currentTree, id) ?? null : null)) as unknown as typeof document.getElementById;
  app.home = home;
  app.usage = { state: 'ready', gen: 1, data: { at: '2026-11-28T08:44:00.000Z', tools: [{ tool: 'claude-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] }] } };
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 41 });
  openKind('all');
  try {
    const closed = (currentTree = libraryTable() as unknown as FakeNode);
    const door = findById(closed, 'library-filter')!;
    assert.equal(door.attrs['aria-expanded'], 'false');
    assert.equal(findById(closed, 'library-filter-panel'), undefined);
    assert.equal(findById(closed, 'item-from'), undefined);
    // Item 4: usage controls live in .legend-foot, even when Filter is closed or a segment has no rows.
    const foot = findAll(closed, el => el.className.split(/\s+/).includes('legend-foot'))[0]!;
    assert.ok(findById(foot, 'mark-legend') && findById(foot, 'usage-when') && findById(foot, 'collect-usage'), 'foot line holds What the marks mean and usage controls');
    door.click();
    const opened = currentTree!;
    assert.equal(findById(opened, 'library-filter')?.attrs['aria-expanded'], 'true');
    const panel = findById(opened, 'library-filter-panel')!;
    assert.ok(findById(panel, 'item-from') && findById(panel, 'chip-unused'), 'Filter panel holds From and No use seen');
    assert.equal(findById(panel, 'usage-when'), undefined, 'usage-when left Filter panel');
    assert.equal(findById(panel, 'collect-usage'), undefined, 'collect-usage left Filter panel');
    // Choosing From closes panel, turns Filter on, and shows #from-band with From anywhere.
    (findById(panel, 'item-from') as FakeNode & { onchange: (e: unknown) => void }).onchange({ target: { value: 'yours' } });
    const fromOn = currentTree!;
    assert.equal(findById(fromOn, 'library-filter-panel'), undefined, 'From choice closes panel');
    assert.equal(findById(fromOn, 'library-filter')?.className.split(/\s+/).includes('filter-on'), true);
    assert.ok(textOf(findById(fromOn, 'from-band')).includes('From: Your own'));
    assert.equal(textOf(findById(fromOn, 'from-clear')), 'From anywhere');
    // Item 5: Adding No use seen combines both into one #unused-band in exact order:
    // From: Your own, From anywhere, (·), 1 with no use seen in 30 days., What's counted, Include used.
    findById(fromOn, 'library-filter')!.click();
    findById(currentTree!, 'chip-unused')!.click();
    const both = currentTree!;
    assert.equal(findById(both, 'from-band'), undefined, 'combined band replaces standalone from-band');
    const uBand = findById(both, 'unused-band')!;
    const bandText = findAll(uBand, el => el.className.split(/\s+/).includes('band-text'))[0]!;
    const pieces = findAll(bandText, el => el.className.split(/\s+/).some(c => ['from-active-label', 'usage-lead'].includes(c)) || ['from-clear', 'unused-counted-toggle', 'unused-clear'].includes(el.attrs.id ?? ''));
    assert.deepEqual(pieces.map(el => [el.attrs.id || el.className, textOf(el)]), [
      ['from-active-label', 'From: Your own'],
      ['from-clear', 'From anywhere'],
      ['usage-lead', '1 with no use seen in 30 days.'],
      ['unused-counted-toggle', 'What’s counted'],
      ['unused-clear', 'Show all'],
    ]);
    assert.ok(findById(uBand, 'turn-unused-off'));
    // Item 5 & 6: Include used clears unused filter alone (leaving From intact) and moves focus to Filter.
    const includeBtn = findById(uBand, 'unused-clear')!;
    includeBtn.focus();
    includeBtn.click();
    const fromAfterIncludeUsed = currentTree!;
    assert.equal(findById(fromAfterIncludeUsed, 'unused-band'), undefined, 'Include used cleared unused filter');
    assert.ok(findById(fromAfterIncludeUsed, 'from-band'), 'Include used left From intact');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'library-filter', 'focus moves to Filter after Include used');
    // Re-add No use seen, then From anywhere clears From alone, leaves unused band WITH Include used, and moves focus to Filter.
    findById(fromAfterIncludeUsed, 'library-filter')!.click();
    findById(currentTree!, 'chip-unused')!.click();
    const fromClearBtn = findById(currentTree!, 'from-clear')!;
    fromClearBtn.focus();
    fromClearBtn.click();
    const unusedOnly = currentTree!;
    assert.equal(findById(unusedOnly, 'from-clear'), undefined, 'From anywhere cleared From');
    assert.ok(findById(unusedOnly, 'unused-band') && findById(unusedOnly, 'unused-clear'), 'standalone unused band also has Include used');
    assert.equal(findById(unusedOnly, 'library-filter')?.className.split(/\s+/).includes('filter-on'), true);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'library-filter', 'focus moves to Filter after From anywhere');
    // Clicking Include used on standalone unused band clears it and focuses Filter.
    const soloInclude = findById(unusedOnly, 'unused-clear')!;
    soloInclude.focus();
    soloInclude.click();
    assert.equal(findById(currentTree!, 'unused-band'), undefined);
    assert.equal(findById(currentTree!, 'library-filter')?.className.split(/\s+/).includes('filter-on'), false);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'library-filter', 'focus moves to Filter after standalone Include used');
    // Short-list 1 & 2: source with items but none unused + unused filter -> empty list with BOTH clears on #unused-band, and full hover title on plugin label.
    findById(currentTree!, 'library-filter')!.click();
    (findById(currentTree!, 'item-from') as FakeNode & { onchange: (e: unknown) => void }).onchange({ target: { value: pluginLink('kit-super-long-name-plugin', 'team') } });
    const pluginLabel = findAll(findById(currentTree!, 'from-band'), el => el.className.split(/\s+/).includes('from-active-label'))[0]!;
    assert.equal(pluginLabel.attrs.title, 'From: kit-super-long-name-plugin', 'plugin From label always carries whole text on hover');
    findById(currentTree!, 'library-filter')!.click();
    findById(currentTree!, 'chip-unused')!.click();
    const emptyBoth = currentTree!;
    assert.equal(findById(emptyBoth, 'from-band'), undefined, 'empty combined band replaces standalone from-band');
    const emptyBand = findById(emptyBoth, 'unused-band');
    assert.ok(emptyBand, 'empty list with both filters shows combined band');
    assert.equal(findById(emptyBand, 'turn-unused-off'), undefined);
    assert.equal(findById(emptyBand, 'unused-counted-toggle'), undefined);
    assert.equal(findById(emptyBand, 'unused-show-other'), undefined);
    const emptyPieces = findAll(findAll(emptyBand, el => el.className.split(/\s+/).includes('band-text'))[0]!,
      el => el.className.split(/\s+/).some(c => ['from-active-label', 'usage-lead'].includes(c)) || ['from-clear', 'unused-clear'].includes(el.attrs.id ?? ''));
    assert.deepEqual(emptyPieces.map(el => [el.attrs.id || el.className, textOf(el)]), [
      ['from-active-label', 'From: kit-super-long-name-plugin'],
      ['from-clear', 'From anywhere'],
      ['usage-lead', '0 with no use seen in 30 days.'],
      ['unused-clear', 'Show all'],
    ]);
    const emptyInclude = findById(emptyBand, 'unused-clear')!;
    emptyInclude.focus();
    emptyInclude.click();
    assert.equal(findById(currentTree!, 'unused-band'), undefined, 'Include used clears unused filter from empty list');
    assert.ok(findById(currentTree!, 'from-band'), 'Include used keeps From active so the plugin item returns');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'library-filter', 'focus moves to Filter after empty-list Include used');
    findById(currentTree!, 'from-clear')!.click();
    // Escape closes open Filter without leaving Select mode; visit/home change also closes Filter.
    findById(currentTree!, 'library-select')!.click();
    findById(currentTree!, 'library-filter')!.click();
    assert.ok(findById(currentTree!, 'library-filter-panel') && findById(currentTree!, 'select-bar'));
    dispatch('keydown', { key: 'Escape', target: { id: 'library-filter' } });
    const afterEsc = currentTree!;
    assert.equal(findById(afterEsc, 'library-filter-panel'), undefined, 'Escape closes Filter');
    assert.ok(findById(afterEsc, 'select-bar'), 'Escape leaves Select mode open');
    findById(afterEsc, 'library-select')!.click();
    findById(currentTree!, 'library-filter')!.click();
    app.visit = 42;
    assert.equal(findById(libraryTable() as unknown as FakeNode, 'library-filter-panel'), undefined, 'new Library visit closes Filter');
    findById(libraryTable() as unknown as FakeNode, 'library-filter')!.click();
    app.home = { ...home, home: '/other-filter-home' };
    assert.equal(findById(libraryTable() as unknown as FakeNode, 'library-filter-panel'), undefined, 'new home closes Filter');
  } finally {
    document.getElementById = prevGetById;
    setRenderer(() => {});
    app.usage = prevUsage;
  }
});

test('Opened plugin rows in the Library retire Show its SKILL.md and use the top file mark (with Back to details and copy selector for differing copies)', async () => {
  await withLiveLibraryDom(async () => {
    const pluginItems: HomeView['pluginItems'] = [
      { tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '2.0.0', off: false, listed: true,
        items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage' }, { kind: 'agent', name: 'helper', description: 'Helps.' }, { kind: 'mcp', name: 'issues', description: '', runs: 'npx issues' }] },
      { tool: 'copilot-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '1.9.0', off: false, listed: true,
        items: [{ kind: 'skill', name: 'triage', description: 'Triages (old).', path: 'skills/triage' }] },
    ];
    state.home = makeFiveToolHome([], {}, pluginItems);
    Object.assign(state, { page: 'library', libraryKind: 'agents', libraryView: 'list', visit: 31, shownWhole: undefined, outcome: undefined });
    openKind('agents');
    let tree = libraryTable() as unknown as FakeNode;
    const agentRowId = 'agents-kit@team/helper';
    findById(tree, `open-${agentRowId}`)!.click();
    tree = libraryTable() as unknown as FakeNode;
    assert.deepEqual([!!findById(tree, `pfile-${agentRowId}`), !!findById(tree, `file-${agentRowId}`)], [false, true]);
    findById(tree, `file-${agentRowId}`)!.click();
    await new Promise(done => setImmediate(done));
    tree = libraryTable() as unknown as FakeNode;
    assert.deepEqual([textOf(findNode(tree, el => el.classList.contains('file-open-name'))), textOf(findNode(tree, el => el.tag === 'pre'))],
      ['Claude Code’s copy', 'Prompt for helper.']);
    // Plugin skill also retires the bottom Show its SKILL.md link and uses the top file mark with Back to details and copy selector.
    openKind('skills');
    tree = libraryTable() as unknown as FakeNode;
    const skillRowId = 'skills-kit@team/triage';
    findById(tree, `open-${skillRowId}`)!.click();
    tree = libraryTable() as unknown as FakeNode;
    assert.deepEqual([!!findById(tree, `pfile-${skillRowId}`), !!findById(tree, `file-${skillRowId}`)], [false, true]);
    findById(tree, `file-${skillRowId}`)!.click();
    await new Promise(done => setImmediate(done));
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findById(tree, `file-details-${skillRowId}`)), 'Back to details');
    const chooser = findNode(tree, el => el.tag === 'select' && el.attrs['aria-label'] === 'Copy to show')!;
    assert.ok(chooser, 'copy selector is available for differing installed plugin skill copies');
    assert.equal(chooser.children.length, 2, 'both Claude Code and Copilot CLI copies are selectable');
    findById(tree, `file-details-${skillRowId}`)!.click();
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, `file-details-${skillRowId}`), undefined, 'Back to details returns to opened row details');
  });
});

test('Library copy question card marks open in place without closing the question, handle Escape/Select/row-mark switching, agents/MCP/3-tool shared cards, and walkthrough Skip/Leave', async () => {
  const settle = () => new Promise(done => setImmediate(done));
  const three: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const differs = { click: { wait: 'choice' as const, latest: 'h2' }, rule: { wait: 'choice' as const, latest: 'h2' } };
  const skillFact = makeFact('review', {
    copies: {
      'claude-cli': { ...makeCopy('review', 'h1'), directory: '/home/.claude/skills/review' },
      'copilot-cli': { ...makeCopy('review', 'h1'), directory: '/home/.copilot/skills/review' },
      'codex-cli': { ...makeCopy('review', 'h2'), directory: '/home/.codex/skills/review' },
    },
    folderHashes: { '/home/.claude/skills/review': 'h1', '/home/.copilot/skills/review': 'h1', '/home/.codex/skills/review': 'h2' },
    takeInAnswers: differs,
  });
  const agentFact = makeFact('scout', {
    copies: {
      'claude-cli': { hash: 'a1', directory: '/home/.claude/agents/scout.md', rootLabel: '', folder: 'scout', lines: 3, modified: OLD_AT, summary: 'Scout one.', writable: true },
      'codex-cli': { hash: 'a2', directory: '/home/.codex/agents/scout.toml', rootLabel: '', folder: 'scout', lines: 3, modified: OLD_AT, summary: 'Scout two.', writable: true },
    },
    takeInAnswers: differs,
  });
  const mcpFact = makeFact('docs', {
    copies: {
      'claude-cli': { hash: 'm1', directory: '/home/.claude.json', rootLabel: '', folder: 'docs', lines: 0, modified: '', summary: 'HTTP · https://a.test', writable: true },
      'codex-cli': { hash: 'm2', directory: '/home/.codex/config.toml', rootLabel: '', folder: 'docs', lines: 0, modified: '', summary: 'HTTP · https://b.test', writable: true },
    },
    namedIn: ['claude-cli', 'codex-cli'],
    takeInAnswers: differs,
  });
  const kindBox = (items: LibraryFacts[]) => ({ tools: three, items, library: {}, access: { allowed: true }, gate: { state: 'ready' as const }, problems: [], notices: [], unread: [] });
  state.home = {
    home: '/tmp/matrix-copy-q1', label: 'Test', syncOn: true, mode: 'fixture', readId: 1,
    snapshots: three.map(harness => ({ harness, skills: [{ folder: 'review', directory: `/home/.${harness.split('-')[0]}/skills/review`, realDirectory: `/home/.${harness.split('-')[0]}/skills/review`, rootLabel: `~/.${harness.split('-')[0]}/skills` }] })),
    sync: { managed: three, present: three, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills: kindBox([skillFact]), agents: kindBox([agentFact]), mcp: kindBox([mcpFact]),
    pluginItems: [], profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 40, shownWhole: undefined, outcome: undefined });
  const drawLib = () => { drawnTree = libraryTable() as unknown as FakeNode; return drawnTree; };
  setRenderer(() => { drawLib(); });
  openKind('all');
  drawLib();

  // Worked examples 2 & 5: 3 tools with 2 sharing a copy -> 2 cards; card mark opens in place while question stays open; skill keeps Read both copies; Escape refocuses mark.
  findById(drawnTree, 'open-skills-review')!.click();
  const qMarks = findAll(findNode(drawnTree, el => el.classList.contains('compare-block')), el => el.classList.contains('row-file-btn'));
  assert.deepEqual(qMarks.map(el => el.attrs.id), ['file-skills-review-card-claude-cli', 'file-skills-review-card-codex-cli']);
  assert.ok(findById(drawnTree, 'diff-skills-review'), 'skill in Library keeps Read both copies');
  // Each card's mark says Open, the first word of its accessible name, pressed or not: its aria-pressed says whether its copy is open.
  const cardMarks = () => ['claude-cli', 'codex-cli'].map(tool => findById(drawnTree, `file-skills-review-card-${tool}`)!)
    .map(mark => [textOf(mark), mark.attrs['aria-label']!.startsWith('Open '), mark.attrs['aria-pressed']]);
  assert.deepEqual(cardMarks(), [['Open', true, 'false'], ['Open', true, 'false']]);
  findById(drawnTree, 'file-skills-review-card-codex-cli')!.click();
  await settle();
  assert.deepEqual(cardMarks(), [['Open', true, 'false'], ['Open', true, 'true']]);
  const qBlock = findNode(drawnTree, el => el.classList.contains('compare-block'));
  assert.ok(qBlock, 'copy question stays open when a card mark opens');
  assert.equal(findNode(drawnTree, el => el.classList.contains('file-to-details')), undefined, 'card mark does not replace details');
  assert.deepEqual([
    textOf(findNode(qBlock, el => el.classList.contains('file-open-item'))),
    textOf(findNode(qBlock, el => el.classList.contains('file-open-now'))),
    !!findNode(qBlock, el => el.tag === 'select'),
    textOf(findNode(qBlock, el => el.tag === 'pre')),
  ], ['review', 'Codex’s copy', false, 'review skill in codex-cli']);

  // Switching from card mark to row's own mark closes the question and opens row file with chooser and item name (no pinned copy label); reopening and pressing Escape in Select mode closes file first, then exits Select.
  findById(drawnTree, 'file-skills-review')!.click();
  await settle();
  assert.deepEqual([!!findNode(drawnTree, el => el.classList.contains('compare-block')), !!findNode(drawnTree, el => el.tag === 'select'), textOf(findNode(drawnTree, el => el.classList.contains('file-open-item'))), findNode(drawnTree, el => el.classList.contains('file-open-now'))], [false, true, 'review', undefined]);
  findById(drawnTree, 'open-skills-review')!.click();
  startSelecting();
  drawLib();
  findById(drawnTree, 'file-skills-review-card-claude-cli')!.click();
  await settle();
  assert.ok(findNode(drawnTree, el => el.classList.contains('file-open-box')), 'card mark works in Select mode');
  dispatch('keydown', { key: 'Escape', target: {} });
  assert.deepEqual([!!findNode(drawnTree, el => el.classList.contains('file-open-box')), !!findNode(drawnTree, el => el.classList.contains('compare-block')), selecting(), (document.activeElement as unknown as FakeNode | null)?.attrs.id],
    [false, true, true, 'file-skills-review-card-claude-cli']);
  dispatch('keydown', { key: 'Escape', target: {} });
  assert.equal(selecting(), false, 'second Escape ends Select mode');
  stopSelecting();

  // Worked example 4: agent has card marks and NO parallel inline reader (Read both copies); MCP server has card marks opening its entry.
  findById(drawnTree, 'open-agents-scout')!.click();
  assert.equal(findById(drawnTree, 'diff-agents-scout'), undefined, 'agent inline reader link is gone');
  findById(drawnTree, 'file-agents-scout-card-codex-cli')!.click();
  await settle();
  assert.deepEqual([textOf(findNode(drawnTree, el => el.classList.contains('file-open-now'))), textOf(findNode(drawnTree, el => el.tag === 'pre'))],
    ['Codex’s copy', 'scout agent in codex-cli']);
  findById(drawnTree, 'open-mcp-docs')!.click();
  findById(drawnTree, 'file-mcp-docs-card-codex-cli')!.click();
  await settle();
  assert.deepEqual([textOf(findNode(drawnTree, el => el.classList.contains('file-open-now'))), textOf(findNode(drawnTree, el => el.tag === 'pre'))],
    ['Codex’s copy', '{ "server": "docs", "tool": "codex-cli" }']);

  // Worked example 6: walkthrough band has card marks, no Read both copies, opens inside band, and clears on Skip and Leave.
  openWalkthrough();
  const walk = () => findById(drawnTree, 'walkthrough');
  assert.equal(findById(walk(), 'walk-diff-skills-review'), undefined, 'walkthrough omits Read both copies');
  findById(walk(), 'file-skills-review-walk-codex-cli')!.click();
  await settle();
  assert.deepEqual([textOf(findNode(walk(), el => el.classList.contains('file-open-item'))), textOf(findNode(walk(), el => el.tag === 'pre'))],
    ['review', 'review skill in codex-cli']);
  findById(walk(), 'walk-skip')!.click();
  assert.equal(findNode(drawnTree, el => el.classList.contains('file-open-box')), undefined, 'Skip clears open walk file');
  findById(walk(), 'file-mcp-docs-walk-codex-cli')!.click();
  await settle();
  assert.equal(textOf(findNode(walk(), el => el.tag === 'pre')), '{ "server": "docs", "tool": "codex-cli" }');
  findById(walk(), 'walk-leave')!.click();
  assert.equal(findNode(drawnTree, el => el.classList.contains('file-open-box')), undefined, 'Leave clears open walk file');
  drawnTree = undefined;
});

test('3-way copy question regrouping on Refresh closes a stale pinned card file in Library and walkthrough', async () => {
  const settle = () => new Promise(done => setImmediate(done));
  const three: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const differs = { click: { wait: 'choice' as const, latest: 'h2' }, rule: { wait: 'choice' as const, latest: 'h2' } };
  const kindBox = (items: LibraryFacts[]) => ({ tools: three, items, library: {}, access: { allowed: true }, gate: { state: 'ready' as const }, problems: [], notices: [], unread: [] });
  const triHome = (codexHash: string, readId: number): HomeView => ({
    home: '/tmp/matrix-copy-q1-tri', label: 'Test', syncOn: true, mode: 'fixture', readId,
    snapshots: three.map(harness => ({ harness, skills: [{ folder: 'review', directory: `/home/.${harness.split('-')[0]}/skills/review`, realDirectory: `/home/.${harness.split('-')[0]}/skills/review`, rootLabel: `~/.${harness.split('-')[0]}/skills` }] })),
    sync: { managed: three, present: three, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills: kindBox([makeFact('review', {
      copies: {
        'claude-cli': { ...makeCopy('review', 'h1'), directory: '/home/.claude/skills/review' },
        'copilot-cli': { ...makeCopy('review', 'h2'), directory: '/home/.copilot/skills/review' },
        'codex-cli': { ...makeCopy('review', codexHash), directory: '/home/.codex/skills/review' },
      },
      folderHashes: { '/home/.claude/skills/review': 'h1', '/home/.copilot/skills/review': 'h2', '/home/.codex/skills/review': codexHash },
      takeInAnswers: differs,
    })]),
    agents: kindBox([]), mcp: kindBox([]), pluginItems: [], profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView);
  const drawLib = () => { drawnTree = libraryTable() as unknown as FakeNode; return drawnTree; };
  setRenderer(() => { drawLib(); });
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 41, shownWhole: undefined, outcome: undefined });
  state.home = triHome('h3', 1);
  openKind('all');
  drawLib();
  findById(drawnTree, 'open-skills-review')!.click();
  findById(drawnTree, 'file-skills-review-card-codex-cli')!.click();
  await settle();
  assert.ok(findNode(drawnTree, el => el.classList.contains('file-open-box')), '3-way Codex card opens');
  state.home = triHome('h1', 2);
  drawLib();
  assert.deepEqual([
    findAll(findNode(drawnTree, el => el.classList.contains('compare-block')), el => el.classList.contains('row-file-btn')).map(el => el.attrs.id),
    findNode(drawnTree, el => el.classList.contains('file-open-box')),
  ], [['file-skills-review-card-claude-cli', 'file-skills-review-card-copilot-cli'], undefined]);
  state.home = triHome('h3', 3);
  openWalkthrough();
  const walk = () => findById(drawnTree, 'walkthrough');
  findById(walk(), 'file-skills-review-walk-codex-cli')!.click();
  await settle();
  assert.ok(findNode(walk(), el => el.classList.contains('file-open-box')), '3-way walk Codex card opens');
  state.home = triHome('h1', 4);
  drawLib();
  assert.equal(findNode(walk(), el => el.classList.contains('file-open-box')), undefined, 'regrouping closes stale walk panel');
  findById(walk(), 'walk-leave')!.click();
  drawnTree = undefined;
});

test('A taken-in notice gives only a count in the header line and lists every name in the notices card', () => {
  const names = Array.from({ length: 14 }, (_, i) => `workflow-${String(i + 1).padStart(2, '0')}`);
  const home = makeFiveToolHome(names.map(name => makeFact(name, { on: true })), Object.fromEntries(names.map(name => [name, makeItem(name, true)])));
  home.home = '/taken-in-header-unit';
  const piNote = '+skills/workflow-01/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out.';
  home.skills.notices = [{ kind: 'taken-in', items: names, keys: names, from: ['claude-cli'], history: 'take-14', histories: names.map(name => `h-${name}`), settingsChanged: [piNote] }];
  state.home = home;
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 32, shownWhole: undefined, outcome: undefined });
  openKind('all');
  libraryTable();
  const folded = headerNotices(false);
  const foldedText = textOf(findNode(folded?.lines, el => el.className.split(/\s+/).includes('notice-text'))).replace(/ · .*$/, '');
  assert.equal(foldedText, 'Added 14 skills from Claude Code.');
  assert.equal(names.some(name => foldedText.includes(name)), false);
  assert.equal(foldedText.includes(piNote), false);
  (folded!.control as unknown as FakeNode).click();
  const opened = headerNotices(false);
  const cardText = textOf(findNode(opened?.lines, el => el.className.split(/\s+/).includes('notice-text'))).replace(/ · .*$/, '');
  assert.equal(opened?.card, true);
  assert.equal(names.every(name => cardText.includes(name)), true);
  assert.equal(cardText.includes(piNote), true);
  assert.equal(cardText.includes('History can undo'), false);
  state.shownWhole = undefined;
});

test('a file mark with a comma, period or semicolon after it tightens beside it; one before a colon or a word does not', () => {
  const mark = () => document.createElement('button') as unknown as HTMLElement;
  const parts = namesMarked([{ index: 0, name: 'alpha' }, ': ', { index: 1, name: 'beta' }, ', ', { index: 2, name: 'gamma' }, '; ', { index: 3, name: 'delta' }, ' and ', { index: 4, name: 'eps' }, '.'], mark, 'span.band-name-mark');
  const spans = parts.filter(part => !!part && typeof part === 'object') as unknown as FakeNode[];
  assert.deepEqual(spans.map(span => [textOf(span), span.classList.contains('mark-with-punct')]),
    [['alpha:', false], ['beta,', true], ['gamma;', true], ['delta', false], ['eps.', true]]);
});

test('A taken-in notice in the notices card has its own Undo of what it still names and a file mark after each name, opening its file in the card', async () => {
  const settle = async () => { for (let round = 0; round < 3; round++) await new Promise(resolve => setImmediate(resolve)); };
  const names = Array.from({ length: 14 }, (_, i) => `workflow-${String(i + 1).padStart(2, '0')}`);
  const take = (key: string) => ({ id: `h-${key}`, at: OLD_AT, kind: 'on', of: 'skill', key, item: key, losers: [], orderProved: true, cause: 'sync-everything',
    version: `h-${key}`, winner: { tool: 'claude-cli', hash: `h-${key}` }, tookFrom: [{ tool: 'claude-cli', hash: `h-${key}` }], foundIn: ['claude-cli'] }) as HistoryEvent;
  const home = makeFiveToolHome(names.map(name => makeFact(name, { on: true, copies: { 'claude-cli': makeCopy(name) } })), Object.fromEntries(names.map(name => [name, { ...makeItem(name, true), hash: `h-${name}` }])));
  home.home = '/taken-in-card-unit';
  const group = { kind: 'taken-in' as const, items: names, keys: names, from: ['claude-cli' as HarnessId], history: 'take-group', histories: names.map(name => `h-${name}`) };
  home.skills.notices = [group];
  historyEvents = names.map(take);
  // A new home's History, as app.ts accept starts it: not read yet, for any take-in.
  resetPageData(state.history);
  forgetHistoryReads();
  state.home = home;
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 34, shownWhole: undefined, outcome: undefined });
  openKind('all');
  libraryTable();
  (headerNotices(false)!.control as unknown as FakeNode).click();
  const card = () => headerNotices(false)?.lines;
  const sentence = () => textOf(findNode(card(), el => el.className.split(/\s+/).includes('notice-text'))).replace(/ · .*$/, '');
  card();
  await settle();
  // History, read once for the card, lets it offer the batch Undo of all 14, beside History; the sentence points nowhere else.
  const undo = findById(card(), 'notice-undo-take-group');
  assert.deepEqual([textOf(undo), undo?.attrs.title?.startsWith('Take workflow-01, workflow-02'), !!findById(card(), 'notice-history-take-group'), sentence().includes('History can undo')],
    ['Undo all 14', true, true, false]);
  // Each name has its file mark, kept with its name and its punctuation.
  const marks = findAll(card(), el => el.classList.contains('row-file-btn'));
  assert.deepEqual(marks.map(mark => mark.attrs.id), names.map(name => `file-skills-${name}-notice-take-group`));
  const kept = findAll(card(), el => el.classList.contains('band-name-mark'));
  assert.deepEqual([kept.length, textOf(kept[0]), kept[0]!.classList.contains('mark-with-punct'), textOf(kept.at(-2)), kept.at(-2)!.classList.contains('mark-with-punct'), textOf(kept.at(-1)), kept.at(-1)!.classList.contains('mark-with-punct')],
    [14, 'workflow-01,', true, 'workflow-13', false, 'workflow-14.', true]);
  // A mark's press opens that item's file under the notice, in the card, and a redraw keeps it.
  findById(card(), 'file-skills-workflow-03-notice-take-group')!.click();
  await settle();
  const anchored = () => findNode(card(), el => el.classList.contains('sync-notice') && el.classList.contains('file-anchored'));
  assert.match(textOf(findNode(anchored(), el => el.classList.contains('file-open-box'))), /workflow-03 stored h-workflow-03 SKILL\.md/);
  libraryTable();
  assert.match(textOf(findNode(anchored(), el => el.classList.contains('file-open-box'))), /workflow-03 stored h-workflow-03 SKILL\.md/, 'a redraw keeps it');
  findById(card(), 'file-skills-workflow-03-notice-take-group')!.click();
  await settle();
  assert.equal(anchored(), undefined);
  // One undone by History since, one changed since: the sentence names the 13 left, and the Undo counts the 12 it takes back.
  historyEvents = historyEvents.map(event => (event.key === 'workflow-01' ? { ...event, undoneBy: 'del-01' } : event));
  state.history.data = historyEvents;
  home.skills.library['workflow-02'] = { ...makeItem('workflow-02', true), hash: 'h-later' };
  const twelve = findById(card(), 'notice-undo-take-group');
  assert.deepEqual([textOf(twelve), sentence().includes('workflow-01'), findAll(card(), el => el.classList.contains('row-file-btn')).length], ['Undo 12', false, 13]);
  // Its press sends the entries it takes back, not the first's alone.
  nextRefresh = async () => home;
  twelve!.onclick?.({ currentTarget: twelve, stopPropagation() {} });
  await settle();
  assert.deepEqual(undoCalls.at(-1)?.slice(0, 2), ['skills', names.slice(2).map(name => `h-${name}`)]);
  // workflow-02 stays: its words and its mark stay too, what the Undo did said under them with its Restore.
  assert.deepEqual([sentence(), !!findById(card(), 'file-skills-workflow-02-notice-take-group'), textOf(findById(card(), 'outcome-undo')), findById(card(), 'notice-undo-take-group')],
    ['Automatically added 1 skill found in Claude Code: workflow-02.', true, 'Restore', undefined]);
  nextRefresh = undefined;
  state.outcome = undefined;
  if (!headerNotices(false)?.card) (headerNotices(false)!.control as unknown as FakeNode).click();
  // A notice of one item, not undone, says Undo. A long name of several words wraps at its spaces, as the sentence does: only its
  // last word is kept with its mark and punctuation.
  historyEvents = names.map(take);
  state.history.data = historyEvents;
  state.dismissed.add('take-group');
  home.skills.notices = [{ ...group, items: ['quarterly incident review summary'], keys: ['workflow-05'], histories: ['h-workflow-05'], history: 'take-one' }];
  card();
  await settle();
  const long = findNode(card(), el => el.classList.contains('band-name-mark'));
  assert.deepEqual([textOf(findById(card(), 'notice-undo-take-one')), textOf(long), sentence()],
    ['Undo', 'summary.', 'Automatically added 1 skill found in Claude Code: quarterly incident review summary.']);
  // Folded, the line has neither Undo nor marks.
  state.shownWhole = undefined;
  const line = headerNotices(false)?.lines;
  assert.deepEqual([findById(line, 'notice-undo-take-one'), findNode(line, el => el.classList.contains('row-file-btn'))], [undefined, undefined]);
  resetPageData(state.history);
  forgetHistoryReads();
  state.dismissed.delete('take-group');
  historyEvents = [];
});

test('listResult and pluginsResult draw only one warning icon when line 1 already warns, and omit item+tool on line 2 only for a lone partial Off refusal', () => {
  installFiveToolFixture();
  const prevPage = app.page, prevOutcome = app.outcome, prevSkillsRes = app.skillsResult, prevRun = market.lastRun, prevProb = market.problem;
  try {
    app.page = 'library';
    app.libraryKind = 'all';
    app.libraryView = 'list';
    const failClaude = { item: 'alpha', harness: 'claude-cli' as const, outcome: 'failed' as const, message: 'Could not remove Claude Code’s copy yet.' };
    const failCopilot = { item: 'alpha', harness: 'copilot-cli' as const, outcome: 'failed' as const, message: 'Could not remove Copilot CLI’s copy yet.' };
    app.outcome = { page: 'library', items: ['alpha'], rows: [{ kind: 'skills', key: 'alpha' }], warn: true, namesShortfall: true, band: true, text: 'alpha is off, but still in Claude Code.' };
    app.skillsResult = { results: [failClaude], writes: 0, reloads: [] };
    const singleOff = listResult() as unknown as FakeNode[];
    assert.equal(singleOff.flatMap(node => findAll(node, el => el.classList.contains('tone-warning'))).length, 1);
    assert.equal(textOf(findNode(singleOff[1], el => el.classList.contains('problem-text'))), 'Could not remove Claude Code’s copy yet.');
    // Two refused tools on the same Off click keep item (Tool): on line 2.
    app.skillsResult = { results: [failClaude, failCopilot], writes: 0, reloads: [] };
    const multiTool = listResult() as unknown as FakeNode[];
    assert.equal(textOf(findNode(multiTool[1], el => el.classList.contains('problem-text'))), 'alpha (Claude Code): Could not remove Claude Code’s copy yet.');
    // An On failure (no namesShortfall) keeps item (Tool): on line 2.
    app.outcome = { page: 'library', items: ['alpha'], rows: [{ kind: 'skills', key: 'alpha' }], warn: true, band: true, text: 'Didn’t go through in every tool: alpha is on.' };
    app.skillsResult = { results: [failClaude], writes: 0, reloads: [] };
    const onFail = listResult() as unknown as FakeNode[];
    assert.equal(textOf(findNode(onFail[1], el => el.classList.contains('problem-text'))), 'alpha (Claude Code): Could not remove Claude Code’s copy yet.');
    // Standalone problem band keeps both its warning icon and item (Tool): prefix.
    app.outcome = undefined;
    const alone = listResult() as unknown as FakeNode[];
    assert.equal(alone.flatMap(node => findAll(node, el => el.classList.contains('tone-warning'))).length, 1);
    assert.equal(textOf(findNode(alone[0], el => el.classList.contains('problem-text'))), 'alpha (Claude Code): Could not remove Claude Code’s copy yet.');
    app.page = 'plugins';
    const failStep = { source: 'm', marketName: 'team', plugin: 'bad', tool: 'claude-cli' as const, action: 'install' as const, report: { tool: 'claude-cli' as const, outcome: 'failed' as const, changed: false, message: 'failed', runs: [] } };
    market.lastRun = { done: [failStep], undo: false, home: app.home!.home, place: 'plugins' };
    market.problem = undefined;
    const plugWithWarn = pluginsResult() as unknown as FakeNode[];
    assert.equal(plugWithWarn.flatMap(node => findAll(node, el => el.classList.contains('tone-warning'))).length, 1);
    market.lastRun = undefined;
    market.problem = 'Marketplace unreachable.';
    const plugAlone = pluginsResult() as unknown as FakeNode[];
    assert.equal(plugAlone.flatMap(node => findAll(node, el => el.classList.contains('tone-warning'))).length, 1);
  } finally {
    app.page = prevPage; app.outcome = prevOutcome; app.skillsResult = prevSkillsRes; market.lastRun = prevRun; market.problem = prevProb;
  }
});

test('folded header notices share the sync icon lead and syncNotice opens its occurrence-safe file inside Notices', async () => {
  const alpha = { ...makeItem('alpha', true), hash: 'h-alpha' };
  const home = makeFiveToolHome([makeFact('alpha', { on: true, copies: { 'claude-cli': makeCopy('alpha') } })], { alpha });
  home.home = '/notice-file-unit';
  home.skills.notices = [
    { kind: 'taken-in', items: ['alpha'], keys: ['alpha'], from: ['claude-cli'], history: 'ev-take-l3', histories: ['h-alpha'] },
    { kind: 'edit', key: 'alpha', item: 'alpha', history: 'ev-alpha-l3', winner: 'claude-cli', losers: [], orderProved: true },
  ];
  state.home = home;
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 33, shownWhole: undefined, outcome: undefined });
  openKind('all');
  libraryTable();
  const foldedEdit = headerNotices(false);
  const lead = findNode(foldedEdit?.lines, el => el.classList.contains('notice-source'));
  assert.deepEqual([textOf(lead), lead?.attrs.title, lead?.attrs['aria-label']], ['', 'Automatic change', 'Automatic change']);
  assert.ok(((findNode(lead, el => el.tag === 'svg') as unknown as { innerHTML?: string })?.innerHTML ?? '').includes(icons['refresh-cw']), 'folded syncNotice lead uses refresh-cw sync glyph');
  const mark = findById(foldedEdit?.lines, 'file-skills-alpha-notice-ev-alpha-l3');
  assert.ok(mark, 'folded syncNotice draws occurrence-specific file mark');
  mark!.click();
  await new Promise(resolve => setImmediate(resolve));
  const opened = headerNotices(false);
  assert.equal(opened?.card, true, 'pressing folded notice file mark opens Notices card');
  assert.ok(findNode(opened?.lines, el => el.classList.contains('file-open-box')), 'file panel opens inside Notices card');
  assert.match(textOf(findNode(opened?.lines, el => el.classList.contains('file-open-box'))), /alpha stored h-alpha SKILL\.md/);
  // Closing the card clears the notice file cleanly.
  state.shownWhole = undefined;
  assert.equal(findNode(headerNotices(false)?.lines, el => el.classList.contains('file-open-box')), undefined);
  // Changing the Library segment while the card is open also clears the notice file cleanly.
  findById(headerNotices(false)?.lines, 'file-skills-alpha-notice-ev-alpha-l3')!.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(findNode(headerNotices(false)?.lines, el => el.classList.contains('file-open-box')));
  openKind('skills');
  assert.equal(findNode(headerNotices(false)?.lines, el => el.classList.contains('file-open-box')), undefined);
  state.shownWhole = undefined;
  openKind('all');
  home.skills.notices = [{ kind: 'taken-in', items: ['alpha'], keys: ['alpha'], from: ['claude-cli'], history: 'ev-take-l3-2', histories: ['h-alpha'] }];
  const foldedTaken = headerNotices(false);
  const takenLead = findNode(foldedTaken?.lines, el => el.classList.contains('notice-source'));
  assert.deepEqual([textOf(takenLead), takenLead?.attrs.title, takenLead?.attrs['aria-label']], ['', 'Automatic change', 'Automatic change']);
  assert.ok(((findNode(takenLead, el => el.tag === 'svg') as unknown as { innerHTML?: string })?.innerHTML ?? '').includes(icons['refresh-cw']), 'folded takenInNotice lead uses refresh-cw sync glyph');
  assert.equal(findNode(foldedTaken?.lines, el => el.classList.contains('row-file-btn')), undefined, 'takenInNotice has no file mark');
});

test('settleFileBox inside #notices-card clamps to a 160px minimum when a tall See change sibling pushes the box down', () => {
  const doc = globalThis.document as unknown as { querySelector: (sel: string) => unknown };
  const prevQuery = doc.querySelector, prevStyle = globalThis.getComputedStyle;
  let boxTop = 620, cardBottom = 528, cardMax: string | undefined;
  const scroller = {
    id: 'notices-card',
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 48, bottom: cardBottom, height: cardBottom - 48 }),
    querySelector: (sel: string) => (sel === '.notices-head' ? { offsetHeight: 28 } : sel === '.file-anchored' ? { getBoundingClientRect: () => ({ top: 84, bottom: 720, height: 636 }) } : null),
  };
  const pre = { offsetHeight: 80 };
  const box = {
    style: {} as Record<string, string>,
    offsetHeight: 160,
    clientHeight: 160,
    scrollHeight: 160,
    parentElement: { id: '', previousElementSibling: null },
    closest: (sel: string) => (sel.includes('#notices-card') ? scroller : null),
    getBoundingClientRect: () => ({ top: boxTop, bottom: boxTop + 160, height: 160 }),
    querySelectorAll: (sel: string) => (sel === 'pre.content' ? [pre] : []),
  };
  doc.querySelector = (sel: string) => (sel === '.file-open-box' ? box : null);
  globalThis.getComputedStyle = ((el: unknown) => (el === pre
    ? { lineHeight: '18px', paddingTop: '8px', paddingBottom: '8px' }
    : { paddingBottom: '8px', scrollMarginBottom: '0px', maxHeight: cardMax })) as unknown as typeof getComputedStyle;
  try {
    settleFileBox();
    assert.equal(box.style.maxHeight, '160px', 'tall See change sibling leaves a readable 160px file box instead of 0px');
    boxTop = 128;
    settleFileBox();
    assert.equal(box.style.maxHeight, '392px', 'without a tall sibling, file box uses the room available in #notices-card');
    // The card as tall as its notices so far (it grows to the window less 120px): the box has the room up to that cap.
    cardBottom = 248;
    cardMax = '699px';
    settleFileBox();
    assert.equal(box.style.maxHeight, '611px', 'a short card leaves the box the room up to its own cap, not 160px');
  } finally {
    doc.querySelector = prevQuery;
    globalThis.getComputedStyle = prevStyle;
  }
});

test('settleFileBox leaves a Library standalone file panel’s scrollTop unchanged when its row is scrolled above the viewport and the window narrows with the footer already fitting', () => {
  const doc = globalThis.document as unknown as { querySelector: (sel: string) => unknown };
  const prevQuery = doc.querySelector, prevStyle = globalThis.getComputedStyle;
  let listWidth = 1000;
  const scroller = {
    id: 'library-scroll',
    scrollTop: 120,
    getBoundingClientRect: () => ({ top: 48, bottom: 528, height: 480, width: listWidth }),
    querySelector: () => null,
  };
  const before = {
    getAttribute: (name: string) => (name === 'data-key' ? 'skills:alpha' : null),
    matches: (sel: string) => sel.split(',').some(part => ['.ov-row', '.ov-row.ov-file-anchored'].includes(part.trim())),
    getBoundingClientRect: () => ({ top: 80 - scroller.scrollTop, bottom: 120 - scroller.scrollTop, height: 40 }),
  };
  const pre = { offsetHeight: 160 };
  const panel = {
    id: '',
    previousElementSibling: before,
    matches: (sel: string) => sel === '.details.details-file-only',
    getBoundingClientRect: () => ({ top: 120 - scroller.scrollTop, bottom: 380 - scroller.scrollTop, height: 260 }),
  };
  const box = {
    style: {} as Record<string, string>,
    offsetHeight: 240,
    clientHeight: 240,
    scrollHeight: 240,
    parentElement: panel,
    closest: (sel: string) => (sel.includes('.scroll') ? scroller : null),
    getBoundingClientRect: () => ({ top: 128 - scroller.scrollTop, bottom: 368 - scroller.scrollTop, height: 240 }),
    querySelectorAll: (sel: string) => (sel === 'pre.content' ? [pre] : []),
  };
  doc.querySelector = (sel: string) => (sel === '.file-open-box' ? box : null);
  globalThis.getComputedStyle = ((el: unknown) => (el === pre
    ? { lineHeight: '18px', paddingTop: '8px', paddingBottom: '8px' }
    : el === before
      ? { scrollMarginTop: '8px' }
      : { paddingBottom: '8px', scrollMarginBottom: '0px', maxHeight: 'none' })) as unknown as typeof getComputedStyle;
  try {
    settleFileBox();
    assert.equal(scroller.scrollTop, 120);
    listWidth = 800;
    settleFileBox();
    assert.equal(scroller.scrollTop, 120, 'narrowing with parent row scrolled up and footer fitting leaves scrollTop unchanged');
  } finally {
    doc.querySelector = prevQuery;
    globalThis.getComputedStyle = prevStyle;
  }
});

test('An opened row’s versions fold while there is one (nothing to compare) and show while there are two; Where each copy is and an MCP server’s Settings files start folded and stay as he leaves them across redraws; an MCP tool line has no Show in folder of its own', () => {
  const { onSkill, library } = installFiveToolFixture();
  // beta: two versions, the current one first.
  const beta = makeItem('beta', true);
  beta.versions = [{ hash: 'h-beta', at: OLD_AT, from: { how: 'edited', harness: 'claude-cli' } }, { hash: 'h-beta-0', at: '2026-08-01T00:00:00.000Z', from: { how: 'found', harness: 'claude-cli' } }];
  const relay = makeItem('relay', true);
  const relayFact = makeFact('relay', { on: true, copies: { 'claude-cli': { ...makeCopy('relay'), directory: '/home/.claude.json' }, 'copilot-cli': { ...makeCopy('relay'), directory: '/home/.copilot/mcp-config.json' } } });
  app.home = { ...app.home!, skills: { ...app.home!.skills, items: [onSkill, makeFact('beta', { on: true, copies: { 'claude-cli': makeCopy('beta') } })], library: { ...library, beta } },
    mcp: { ...app.home!.mcp, items: [relayFact], library: { relay } } } as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', outcome: undefined });
  openKind('all');
  const open = (key: string) => { findById(libraryTable() as unknown as FakeNode, `open-${key}`)!.click(); return libraryTable() as unknown as FakeNode; };
  const toggled = (fold: FakeNode | undefined, open: boolean) => (fold as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open } });
  let tree = open('skills-alpha');
  const versions = findById(tree, 'versions-fold-skills-alpha');
  assert.deepEqual([versions?.tag, 'open' in (versions?.attrs ?? {}), textOf(findById(tree, 'versions-toggle-skills-alpha'))], ['details', false, 'Versions 1'], 'one version: folded, its count in its summary');
  const where = findById(tree, 'where-fold-skills-alpha');
  assert.deepEqual([where?.tag, 'open' in (where?.attrs ?? {}), textOf(findById(tree, 'where-toggle-skills-alpha'))], ['details', false, 'Where each copy is']);
  assert.ok(findNode(tree, el => el.className.split(/\s+/).includes('details-folds')), 'the two summaries share one line');
  toggled(where, true);
  toggled(findById(libraryTable() as unknown as FakeNode, 'versions-fold-skills-alpha'), true);
  tree = libraryTable() as unknown as FakeNode;
  assert.deepEqual(['open' in findById(tree, 'where-fold-skills-alpha')!.attrs, 'open' in findById(tree, 'versions-fold-skills-alpha')!.attrs], [true, true], 'opened, each stays open at the next draw');
  tree = open('skills-beta');
  assert.equal('open' in (findById(tree, 'versions-fold-skills-beta')?.attrs ?? {}), true, 'two versions: shown');
  tree = open('mcp-relay');
  const mcpLines = findAll(tree, el => el.className.split(/\s+/).includes('details-tool'));
  assert.ok(mcpLines.length > 0);
  assert.equal(mcpLines.some(line => !!findNode(line, el => el.className.split(/\s+/).includes('details-path-show'))), false, 'no Show in folder on a tool’s line');
  const settings = findById(tree, 'where-fold-mcp-relay');
  assert.deepEqual([settings?.tag, 'open' in (settings?.attrs ?? {}), textOf(findById(tree, 'where-toggle-mcp-relay'))], ['details', false, 'Settings files']);
  toggled(settings, true);
  tree = libraryTable() as unknown as FakeNode;
  const paths = findAll(findById(tree, 'where-fold-mcp-relay'), el => el.className.split(/\s+/).includes('details-path-line')).map(textOf);
  assert.deepEqual(paths.map(line => line.includes('Show in folder')), [true, true], 'opened, each settings file with its Show in folder');
});

test('An opened row’s tool line says what the tool has and its use in one wrapping cell; Delete… sits on its last line without redundant Files and contents', () => {
  const { onSkill } = installFiveToolFixture();
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', outcome: undefined });
  openKind('all');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-alpha')!.click();
  const tree = libraryTable() as unknown as FakeNode;
  void onSkill;
  const says = findAll(tree, el => el.className.split(/\s+/).includes('details-tool-says'));
  assert.ok(says.length >= 5, 'each tool’s words in one wrapping cell');
  assert.ok(says.every(cell => !!findNode(cell, el => el.className.split(/\s+/).includes('details-tool-line'))));
  const last = findAll(tree, el => el.className.split(/\s+/).includes('details-folds'))[0];
  assert.ok(last, 'the foot line');
  assert.deepEqual([!!findById(last!, 'files-skills-alpha'), !!findById(last!, 'delete-skills-alpha')], [false, true], 'Delete… sits on the one foot line without redundant Files link');
});

test('Skill details point where they open across layout changes and add only that skill to missing managed destinations', async () => {
  const before = state.wide;
  installFiveToolFixture();
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 51, outcome: undefined, busy: undefined, wide: true });
  openKind('skills');
  const draw = () => libraryTable() as unknown as FakeNode;
  const arrow = () => findById(draw(), 'open-skills-alpha')!;
  try {
    assert.equal(arrow().dataset.placement, 'dock');
    press(arrow());
    assert.deepEqual([arrow().attrs['aria-expanded'], arrow().dataset.placement], ['true', 'dock']);
    state.wide = false;
    assert.deepEqual([arrow().attrs['aria-expanded'], arrow().dataset.placement], ['true', 'inline']);
    sentToMain.skills.length = 0;
    press(findById(draw(), 'add-all-skills-alpha'));
    await settled();
    assert.deepEqual(sentToMain.skills[0]?.map(c => [c.key, c.on, c.except, c.scopeFrom, c.addOnly]), [['alpha', true, [], ['codex-cli'], ['codex-cli']]]);
  } finally { state.wide = before; noClicks(); }
});

test('Add to all on an Off skill guards new writes, leaving a folder reader, a personal copy and an unread tool alone', async () => {
  const off = makeFact('notes', { copies: { 'pi-cli': makeCopy('notes', 'personal') } });
  state.home = makeFiveToolHome([off], { notes: makeItem('notes', false) });
  state.home.skills.readsFrom = { 'opencode-cli': 'claude-cli' };
  state.home.skills.unread = ['copilot-cli'];
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 557, busy: undefined });
  openKind('skills');
  sentToMain.skills.length = 0;
  try {
    press(findById(libraryTable(), 'open-skills-notes'));
    press(findById(libraryTable(), 'add-all-skills-notes'));
    await settled();
    const change = sentToMain.skills[0]![0]!;
    assert.deepEqual(change.addOnly, ['claude-cli', 'codex-cli']);
    assert.deepEqual([...change.except].sort(), ['copilot-cli', 'opencode-cli', 'pi-cli']);
  } finally { noClicks(); }
});

test('Put only on Pi’s line of a plugin’s skill sends the item by its key in the Library, its folder’s name, not the name its SKILL.md gives it', async () => {
  const pluginItems: HomeView['pluginItems'] = [{ tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '2.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'Triage Helper', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] }];
  state.home = { ...makeFiveToolHome([], {}, pluginItems), readId: 41 } as HomeView;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: {}, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder', plugins: [{ name: 'kit', description: '' }],
      states: { kit: { 'claude-cli': { state: 'installed', version: '2.0.0' } } },
      switches: { kit: { entry: { id: 'kit-id', source: '/market', marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
        tools: { 'pi-cli': { wanted: false, has: 'none', takes: true } } } } }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 52, outcome: undefined });
  openKind('skills');
  const rowId = 'skills-kit@team/triage helper';
  findById(libraryTable() as unknown as FakeNode, `open-${rowId}`)!.click();
  await new Promise(done => setImmediate(done));
  const put = findById(libraryTable() as unknown as FakeNode, `line-${rowId}-pi-cli`);
  assert.equal(put?.attrs.role, 'switch');
  assert.equal(put?.attrs['aria-label'], 'Put only Triage Helper here');
  turnCalls.length = 0;
  put!.click();
  for (let round = 0; round < 10 && !turnCalls.length; round++) await new Promise(done => setImmediate(done));
  assert.deepEqual(turnCalls[0]?.slice(2), ['let-in', 'pi-cli', '/tool-page-unit', { kind: 'skill', key: 'triage' }]);
  pluginsView = null;
});

test('Put only on Claude Code’s line of a plugin’s skill installed in Copilot CLI alone: its Whole plugin box says the plugin isn’t installed there, and Put only’s hover that OpenCode reads it too if on', async () => {
  const pluginItems: HomeView['pluginItems'] = [{ tool: 'copilot-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '2.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] }];
  const home = { ...makeFiveToolHome([], {}, pluginItems), readId: 43 } as HomeView;
  state.home = { ...home, skills: { ...home.skills, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder', plugins: [{ name: 'kit', description: '' }],
      states: { kit: { 'copilot-cli': { state: 'installed', version: '2.0.0' } } },
      switches: { kit: { entry: { id: 'kit-id', source: '/market', marketName: 'team', plugin: 'kit', on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
        tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } } }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 53, outcome: undefined });
  openKind('skills');
  const rowId = 'skills-kit@team/triage';
  findById(libraryTable() as unknown as FakeNode, `open-${rowId}`)!.click();
  await new Promise(done => setImmediate(done));
  const tree = libraryTable() as unknown as FakeNode;
  const put = findById(tree, `line-${rowId}-claude-cli`);
  const claudeHead = findAll(tree, el => el.classList.contains('details-tool-head')).find(el => textOf(el).includes('Claude Code'));
  const lineText = textOf(findNode(claudeHead, el => el.classList.contains('details-tool-line')));
  assert.deepEqual([put?.attrs.role, put?.attrs['aria-label'], lineText, put?.attrs.title, findById(tree, `line-all-${rowId}-claude-cli`)?.attrs.title],
    ['switch', 'Put only triage here', '', 'Puts only triage into Claude Code, following kit. If on, OpenCode reads it too.', 'Review installing the whole kit plugin in Claude Code.']);
  pluginsView = null;
});

/** kit, installed in Claude Code alone with its skill triage, as the Plugins page's view lists it: Put only on each other tool's line. */
function kitOnlyInClaude(readId: number) {
  const pluginItems: HomeView['pluginItems'] = [{ tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '2.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] }];
  state.home = { ...makeFiveToolHome([], {}, pluginItems), readId } as HomeView;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder', plugins: [{ name: 'kit', description: '' }],
      states: { kit: { 'claude-cli': { state: 'installed', version: '2.0.0' } } },
      switches: { kit: { entry: { id: 'kit-id', source: '/market', marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
        tools: { 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true } } } } }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  return pluginItems;
}
/** The home after Put only triage in Copilot CLI: triage a Library item from kit, On in Copilot CLI, on in Claude Code through kit. */
const triagePutInCopilot = (pluginItems: HomeView['pluginItems'], readId: number) => {
  const others: HarnessId[] = ['codex-cli', 'pi-cli', 'opencode-cli'];
  const fact = makeFact('triage', { on: true, except: others, copies: { 'copilot-cli': makeCopy('triage') }, fromSource: { link: pluginLink('kit', 'team') },
    plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team', name: 'triage' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: [] } });
  return { ...makeFiveToolHome([fact], { triage: { ...makeItem('triage', true, [...others, 'claude-cli']), applied: { 'copilot-cli': 'h-triage' } } }, pluginItems), readId } as HomeView;
};

/** Runs a Put only handoff test with live keepingFocus + libraryTable renderer, CSS.escape, rAF, getComputedStyle, and document.querySelector wired to the drawn tree so applyOutcome and focus handoff match production. */
async function withLiveLibraryDom(body: () => Promise<void>): Promise<void> {
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevQuery = document.querySelector;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px', getPropertyValue: () => '0' });
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { setImmediate(() => cb(0)); return 1; }) as typeof requestAnimationFrame;
  (document as unknown as { querySelector: (sel: string) => FakeNode | null }).querySelector = (sel: string) => (drawnTree ? drawnTree.querySelector(sel) : null);
  setRenderer(() => keepingFocus(() => {
    drawnTree = libraryTable() as unknown as FakeNode;
    if (document.activeElement && document.activeElement !== document.body && !drawnTree.contains(document.activeElement)) {
      (document as unknown as { activeElement: unknown }).activeElement = document.body;
    }
  }));
  try { await body(); } finally {
    setRenderer(() => {});
    drawnTree = undefined;
    (document as unknown as { activeElement: unknown }).activeElement = null;
    (document as unknown as { querySelector: typeof prevQuery }).querySelector = prevQuery;
    globalThis.requestAnimationFrame = prevRaf;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  }
}

test('Put only on a plugin’s row keeps its details open: the row the item gets in the Library opens in its place once the home is read again, the plugin’s row folded into it', async () => {
  await withLiveLibraryDom(async () => {
    const pluginItems = kitOnlyInClaude(61);
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 61, outcome: undefined, busy: undefined });
    openKind('skills');
    const from = 'skills-kit@team/triage';
    findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
    await new Promise(done => setImmediate(done));
    nextTurnPlugin = async () => ({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }], back: [] });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 62);
    try {
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      const tree = libraryTable() as unknown as FakeNode;
      assert.deepEqual([!!findAll(tree, el => el.attrs['data-key'] === from).length, findAll(tree, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded']],
        [false, 'true'], 'the plugin’s row is gone, and triage’s own row is open in its place');
      assert.ok(findAll(tree, el => el.attrs['data-result'] === 'copilot-cli:skill:triage').length > 0,
        'its Copilot CLI line result is drawn in the open row');
      assert.equal(state.outcome, undefined, 'no duplicate header fallback when the line result is on screen');
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; pluginsView = null; }
  });
});

test('Put all on a plugin’s row keeps its details open as Put only does, and the focus it had goes to its line’s Undo', async () => {
  await withLiveLibraryDom(async () => {
    const pluginItems = kitOnlyInClaude(65);
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 65, outcome: undefined, busy: undefined });
    openKind('skills');
    const from = 'skills-kit@team/triage';
    findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
    await new Promise(done => setImmediate(done));
    const all = findById(libraryTable() as unknown as FakeNode, `line-all-${from}-pi-cli`)!;
    assert.deepEqual([textOf(all), all.attrs['aria-haspopup']], ['Add more…', 'dialog']);
    all.focus();
    nextTurnPlugin = async () => ({ done: [{ tool: 'pi-cli', plugin: 'kit', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: '1 skill is on in Pi.', runs: [] } }],
      back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'], writeIn: 'pi-cli' }] });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 66);
    try {
      confirmScope(all);
      await settled();
      const tree = libraryTable() as unknown as FakeNode;
      assert.deepEqual([!!findAll(tree, el => el.attrs['data-key'] === from).length, findAll(tree, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded']], [false, 'true']);
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'line-undo-skills-triage-pi-cli', 'the focus goes to Pi’s line’s Undo');
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; pluginsView = null; retire('kit'); }
  });
});

test('Put only on a plugin’s row whose details he closed while it ran leaves the Library’s row closed', async () => {
  await withLiveLibraryDom(async () => {
    const pluginItems = kitOnlyInClaude(63);
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 63, outcome: undefined, busy: undefined });
    openKind('skills');
    const from = 'skills-kit@team/triage';
    findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
    await new Promise(done => setImmediate(done));
    let letGo = () => {};
    nextTurnPlugin = () => new Promise(done => { letGo = () => done({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }], back: [] }); });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 64);
    try {
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      letGo();
      await settled();
      assert.equal(findAll(libraryTable() as unknown as FakeNode, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'false');
      assert.equal(state.outcome?.text, 'triage: put in Copilot CLI.', 'closed row still delivers result via header fallback');
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; pluginsView = null; }
  });
});

test('Put only handoff survives a partial cleanup failure, defers across a stale Library Find answer until the refreshed answer lands, and does not open after switching segment', async () => {
  await withLiveLibraryDom(async () => {
    // Partial cleanup failure where placement committed: folded into skills-triage, so canonical row stays open with its failure result.
    let pluginItems = kitOnlyInClaude(71);
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 71, outcome: undefined, busy: undefined });
    openKind('skills');
    const from = 'skills-kit@team/triage';
    findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
    await new Promise(done => setImmediate(done));
    nextTurnPlugin = async () => ({ done: [
      { tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } },
      { tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'failed', changed: false, message: 'Cleanup failed.', runs: [] } },
    ], back: [] });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 72);
    try {
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      const tree = libraryTable() as unknown as FakeNode;
      assert.equal(findAll(tree, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'partial cleanup failure keeps committed canonical row open');
      assert.ok(findAll(tree, el => el.attrs['data-failed'] === 'true').length > 0, 'failure result is shown on the line');

      // Stale Library Find answer: Find still holds old plugin id `from` (readId 73) when refresh lands (readId 74);
      // superseded/dropped and older-readId Find replies do not consume pendingOpen; once readId 74 delivers `skills-triage`,
      // handoff clears temporary header fallback, draws line result + clickable /skills reload chip, and restores focus to line Undo.
      pluginItems = kitOnlyInClaude(73);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 73, outcome: undefined, busy: undefined });
      openKind('skills');
      let searchRows = [{ id: from }];
      let searchReadId = 73;
      let releaseFirstSearch: (() => void) | undefined;
      let holdNextSearch = false;
      nextSearch = async () => {
        if (holdNextSearch) {
          holdNextSearch = false;
          await new Promise<void>(done => { releaseFirstSearch = done; });
          return { ready: true, home: '/tool-page-unit', readId: 73, rows: [{ id: from }] };
        }
        return { ready: true, home: '/tool-page-unit', readId: searchReadId, rows: searchRows };
      };
      const find = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      find.value = 'triage';
      find.oninput?.({ target: find });
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      const putBtn = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putBtn.focus();
      nextTurnPlugin = async () => ({
        done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [], reloads: [{ tool: 'copilot-cli', kind: 'skill', key: 'triage', on: true }] } }],
        back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'remove' }],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, 74);
      press(putBtn);
      await settled();
      assert.equal(state.outcome?.text, 'triage: put in Copilot CLI.', 'temporary header fallback appears while Find is still stale');
      // 1) Stale readId 73 reply must NOT consume pendingOpen.
      searchPublished?.();
      await settled();
      assert.equal(state.outcome?.text, 'triage: put in Copilot CLI.', 'stale readId 73 Find reply keeps pendingOpen waiting');
      // 2) Overlapping superseded search (first held at readId 73 -> dropped, second fresh at readId 74 -> wins) completes handoff cleanly.
      holdNextSearch = true;
      searchPublished?.();
      searchReadId = 74;
      searchRows = [{ id: 'skills-triage' }];
      searchPublished?.();
      releaseFirstSearch?.();
      await settled();
      const deferredTree = libraryTable() as unknown as FakeNode;
      assert.equal(findAll(deferredTree, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'deferred Find handoff opens canonical row when refreshed Find lands');
      assert.equal(state.outcome, undefined, 'temporary header fallback is cleared once line result renders on canonical row');
      assert.equal(textOf(findAll(deferredTree, el => el.className.split(/\s+/).includes('details-tool-result-text'))[0]), 'Put in Copilot CLI.', 'command reload step is not duplicated as plain text; the line names no item, its row does');
      const copyChip = findById(deferredTree, 'line-copy-skills-triage-copilot-cli')!;
      assert.ok(copyChip, 'clickable reload copy button renders inline on the line');
      assert.equal(textOf(copyChip), 'Copilot CLI: /skills reload');
      assert.equal(copyChip.attrs['data-copy'], '/skills reload');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'line-undo-skills-triage-copilot-cli', 'keyboard focus transfers to line Undo after deferred Find handoff');

      // Ordering (i): search:published delivers canonical skills-triage (readId 75) BEFORE refresh() resolves HomeView(readId 75).
      pluginItems = kitOnlyInClaude(74);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 74, outcome: undefined, busy: undefined });
      openKind('skills');
      searchReadId = 74;
      searchRows = [{ id: from }];
      const findAhead = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      findAhead.value = 'triage';
      findAhead.oninput?.({ target: findAhead });
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      const putAhead = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putAhead.focus();
      let releaseRefresh = () => {};
      nextTurnPlugin = async () => {
        searchReadId = 75;
        searchRows = [{ id: 'skills-triage' }];
        searchPublished?.();
        await settled();
        return {
          done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [], reloads: [{ tool: 'copilot-cli', kind: 'skill', key: 'triage', on: true }] } }],
          back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'remove' }],
        };
      };
      nextRefresh = () => new Promise(done => { releaseRefresh = () => done(triagePutInCopilot(pluginItems, 75)); });
      press(putAhead);
      await settled();
      // Even if an unrelated rerender() through keepingFocus lands while search (readId 75) is ahead of HomeView (readId 74),
      // the open plugin row stays drawn and waitingFocus survives for the Put only handoff.
      rerender();
      const midTree = drawnTree!;
      releaseRefresh();
      await settled();
      const aheadTree = libraryTable() as unknown as FakeNode;
      assert.equal(findAll(aheadTree, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'early search:published before refresh() still hands off canonical row open');
      assert.equal(state.outcome, undefined, 'no duplicate header fallback on early search:published ordering');
      assert.equal(findById(aheadTree, 'line-copy-skills-triage-copilot-cli')?.attrs['data-copy'], '/skills reload');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'line-undo-skills-triage-copilot-cli', 'keyboard focus moves to line Undo on early search:published ordering');
      assert.equal(findAll(midTree, el => el.attrs['data-key'] === from)[0]?.attrs['aria-expanded'], 'true', 'intermediate redraw keeps open plugin row mounted');
      assert.ok(findById(midTree, `line-${from}-copilot-cli`), 'intermediate redraw keeps Put only button mounted');
      assert.equal(textOf(findNode(findAll(midTree, el => el.attrs['data-section'] === 'results')[0], el => el.className.split(/\s+/).includes('ov-section-count'))), '1', 'intermediate redraw keeps Results count');
      assert.ok(!textOf(midTree).includes('Nothing matches'), 'intermediate redraw does not render Nothing matches');

      // Deferred Find handoff when destination is filtered out of refreshed Find: row stays closed and header fallback stays.
      pluginItems = kitOnlyInClaude(76);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 76, outcome: undefined, busy: undefined });
      openKind('skills');
      searchReadId = 76;
      searchRows = [{ id: from }];
      const findMiss = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      findMiss.value = 'triage';
      findMiss.oninput?.({ target: findMiss });
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      nextTurnPlugin = async () => ({
        done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [] } }],
        back: [],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, 77);
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      searchReadId = 77;
      searchRows = [];
      searchPublished?.();
      await settled();
      assert.equal((state.outcome as Outcome | undefined)?.text, 'triage: put in Copilot CLI.', 'header fallback remains when refreshed Find filters destination out');

      // Refused / stopped and failed Put only turns never run afterRead handoff even if refresh returns a folded canonical row.
      for (const [vid, reply] of [
        [78, { stopped: 'Refused at gate.', done: [] }],
        [79, { done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'failed', changed: false, message: 'Refused.', runs: [] } }], back: [] }],
      ] as const) {
        pluginItems = kitOnlyInClaude(vid);
        noClicks();
        nextSearch = undefined;
        Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: vid, outcome: undefined, busy: undefined });
        openKind('skills');
        findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
        await new Promise(done => setImmediate(done));
        nextTurnPlugin = async () => reply;
        nextRefresh = async () => triagePutInCopilot(pluginItems, vid + 10);
        press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
        await settled();
        assert.equal(findAll(libraryTable() as unknown as FakeNode, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'false', `uncommitted Put only (visit ${vid}) never migrates View.comparing`);
      }

      // Plain non-command reload step stays in .details-tool-result-text with no copy chip.
      pluginItems = kitOnlyInClaude(80);
      noClicks();
      nextSearch = undefined;
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 80, outcome: undefined, busy: undefined });
      openKind('skills');
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      nextTurnPlugin = async () => ({
        done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [], reloads: [{ tool: 'copilot-cli', kind: 'agent', key: 'triage', on: true }] } }],
        back: [],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, 81);
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      const plainTree = libraryTable() as unknown as FakeNode;
      assert.equal(textOf(findAll(plainTree, el => el.className.split(/\s+/).includes('details-tool-result-text'))[0]), 'Put in Copilot CLI. In Copilot CLI, start a new session.');
      assert.equal(findById(plainTree, 'line-copy-skills-triage-copilot-cli'), undefined);

      // Switching Library segment (Skills -> Agents) while Put only runs leaves skills-triage closed when returning to Skills.
      pluginItems = kitOnlyInClaude(82);
      noClicks();
      nextSearch = undefined;
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 82, outcome: undefined, busy: undefined });
      openKind('skills');
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      let letGo = () => {};
      nextTurnPlugin = () => new Promise(done => { letGo = () => done({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [] } }], back: [] }); });
      nextRefresh = async () => triagePutInCopilot(pluginItems, 83);
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      state.libraryKind = 'agents';
      letGo();
      await settled();
      state.libraryKind = 'skills';
      assert.equal(findAll(libraryTable() as unknown as FakeNode, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'false', 'segment switch during Put only prevents handoff');
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; nextSearch = undefined; pluginsView = null; }
  });
});

test('Library Find keeps its prior answer while search is ahead of HomeView: body-text matches, repeated early publications, catch-up, brand-new Find text, and home switch', async () => {
  await withLiveLibraryDom(async () => {
    const from = 'skills-kit@team/triage';
    const typeFind = async (text: string) => {
      const box = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      box.value = text;
      box.oninput?.({ target: box });
      await settled();
    };
    const resultsCount = (tree: FakeNode) => textOf(findNode(findAll(tree, el => el.attrs['data-section'] === 'results')[0], el => el.className.split(/\s+/).includes('ov-section-count')));
    const putOk = {
      done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Put triage.', runs: [], reloads: [{ tool: 'copilot-cli', kind: 'skill', key: 'triage', on: true }] } }],
      back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'remove' }],
    };
    let releaseRefresh = () => {};
    try {
      // 1) Row matched only by file body text (not name/description): intermediate rerender() while search (readId 85) is ahead of HomeView (readId 84)
      // keeps the open plugin row, its Put only button, its excerpt, and its Results count instead of showing "Nothing matches"; catch-up to 85 hands off immediately.
      let pluginItems = kitOnlyInClaude(84);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 84, outcome: undefined, busy: undefined });
      openKind('skills');
      let searchReadId = 84;
      let searchRows: { id: string; excerpt?: string }[] = [{ id: from, excerpt: 'matched bodyonlyneedle in file' }];
      nextSearch = async () => ({ ready: true, home: '/tool-page-unit', readId: searchReadId, rows: searchRows });
      await typeFind('bodyonlyneedle');
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      const putBody = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putBody.focus();
      nextTurnPlugin = async () => putOk;
      nextRefresh = () => new Promise(done => { releaseRefresh = () => done(triagePutInCopilot(pluginItems, 85)); });
      press(putBody);
      await settled();
      searchReadId = 85;
      searchRows = [{ id: 'skills-triage', excerpt: 'matched bodyonlyneedle in file' }];
      searchPublished?.();
      await settled();
      rerender();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === from)[0]?.attrs['aria-expanded'], 'true', 'body-text match keeps open plugin row while search is ahead');
      assert.ok(findById(drawnTree!, `line-${from}-copilot-cli`)?.disabled, 'Put only button stays mounted and disabled while search is ahead');
      assert.equal(resultsCount(drawnTree!), '1', 'Results count stays 1 while search is ahead');
      assert.ok(textOf(drawnTree!).includes('matched bodyonlyneedle in file'), 'body-text excerpt comes from priorAnswer while search is ahead');
      assert.ok(!textOf(drawnTree!).includes('Nothing matches'), 'Nothing matches is not drawn while search is ahead');
      releaseRefresh();
      await settled();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'once HomeView catches up to 85, answerFor serves 85 and expands canonical row');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'line-undo-skills-triage-copilot-cli', 'focus moves to line Undo after body-text match catch-up');

      // 2) Two early search:published updates (87 with identical rows -> 'same', then 88 with skills-triage) while HomeView is still 86
      // keep priorAnswer (86) intact across both updates, then serve 88 immediately once HomeView catches up.
      pluginItems = kitOnlyInClaude(86);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 86, outcome: undefined, busy: undefined });
      openKind('skills');
      searchReadId = 86;
      searchRows = [{ id: from, excerpt: 'secondneedle excerpt' }];
      await typeFind('secondneedle');
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      const putTwice = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putTwice.focus();
      releaseRefresh = () => {};
      nextTurnPlugin = async () => putOk;
      nextRefresh = () => new Promise(done => { releaseRefresh = () => done(triagePutInCopilot(pluginItems, 88)); });
      press(putTwice);
      await settled();
      searchReadId = 87;
      searchRows = [{ id: from, excerpt: 'secondneedle excerpt' }];
      searchPublished?.();
      await settled();
      searchReadId = 88;
      searchRows = [{ id: 'skills-triage', excerpt: 'secondneedle excerpt' }];
      searchPublished?.();
      await settled();
      rerender();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === from)[0]?.attrs['aria-expanded'], 'true', 'second early search:published keeps priorAnswer (86) intact');
      assert.ok(findById(drawnTree!, `line-${from}-copilot-cli`), 'Put only button survives two early search publications');
      assert.equal(resultsCount(drawnTree!), '1', 'Results count survives two early search publications');
      assert.ok(textOf(drawnTree!).includes('secondneedle excerpt'), 'priorAnswer excerpt survives two early search publications');
      assert.ok(!textOf(drawnTree!).includes('Nothing matches'), 'Nothing matches does not appear after two early search publications');
      releaseRefresh();
      await settled();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'canonical row opens once HomeView catches up to 88');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'line-undo-skills-triage-copilot-cli', 'focus moves to line Undo once HomeView catches up to 88');

      // 3) Brand-new Find text typed while search is already ahead (priorAnswer has a different text) does not close an open row in tableOf.
      kitOnlyInClaude(89);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 89, outcome: undefined, busy: undefined });
      openKind('skills');
      searchReadId = 89;
      searchRows = [{ id: from }];
      await typeFind('triage');
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      searchReadId = 90;
      searchRows = [{ id: 'skills-triage' }];
      searchPublished?.();
      await settled();
      searchRows = [];
      await typeFind('nomatchxyz');
      rerender();
      // Clearing Find shows whether tableOf kept View.comparing open while search (90) was ahead of HomeView (89).
      findById(drawnTree!, 'find-clear')!.click();
      await settled();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === from)[0]?.attrs['aria-expanded'], 'true', 'brand-new Find text typed while search is ahead does not close open row in tableOf');

      // 4) When findAnswer is not ahead and a new Find gets no index ({ ready: false }), priorAnswer never resurrects an earlier text's answer.
      searchReadId = 89;
      searchRows = [{ id: from, excerpt: 'bodyonly match' }];
      await typeFind('priorbody');
      searchRows = [];
      await typeFind('othertext');
      nextSearch = async () => ({ ready: false, home: '', rows: [] });
      await typeFind('priorbody');
      rerender();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === from).length, 0, 'no-index reply does not resurrect an earlier text from priorAnswer when findAnswer is not ahead');

      // 5) Switching to another home and back: if the first Find answer back on the first home arrives ahead of it, the old visit's kept answer is not shown.
      const homeA = state.home!;
      nextSearch = async () => ({ ready: true, home: '/tool-page-unit', readId: searchReadId, rows: searchRows });
      searchReadId = 89;
      searchRows = [{ id: from }];
      await typeFind('switchneedle');
      searchReadId = 90;
      searchRows = [];
      searchPublished?.();
      await settled();
      state.home = { ...homeA, home: '/other-home', readId: 1 };
      nextSearch = async () => ({ ready: false, home: '', rows: [] });
      findInHome('/other-home');
      await settled();
      state.home = homeA;
      nextSearch = async () => ({ ready: true, home: '/tool-page-unit', readId: 91, rows: [] });
      findInHome('/tool-page-unit');
      await settled();
      rerender();
      assert.equal(findAll(drawnTree!, el => el.attrs['data-key'] === from).length, 0,
        'switching to another home and back does not show stale matches from the earlier visit when the first Find answer arrives ahead of the home');
    } finally { releaseRefresh(); await settled(); nextTurnPlugin = undefined; nextRefresh = undefined; nextSearch = undefined; pluginsView = null; }
  });
});

test('An opened plugin’s row says once, in its In each tool card, what each column does and that a copy put in alone follows the plugin; no strip, and no tool line says it', async () => {
  kitOnlyInClaude(65);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 65, outcome: undefined });
  openKind('skills');
  const from = 'skills-kit@team/triage';
  findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
  await new Promise(done => setImmediate(done));
  let tree = libraryTable() as unknown as FakeNode;
  const card = () => findAll(findById(tree, `shared-${from}-card`)!, el => el.classList.contains('info-line')).map(textOf);
  // Claude Code's line is the item's switch, which turns the whole plugin (it is this skill alone): no With plugin paragraph.
  const said = [
    'Add more… reviews the whole kit plugin or the items the tool can use. Add to all adds only triage to eligible tools.',
    'This skill, where kit is installed: the switch turns the whole plugin kit off in that tool.',
    'This skill, elsewhere: the switch puts only triage in that tool or takes it out; a copy put in alone follows kit’s updates, and a change you make to it there makes it your own.',
    'Claude Code’s switch turns the whole plugin kit off.',
    'Claude Code loads plugins whole.',
  ];
  assert.equal(findAll(tree, el => el.className.split(/\s+/).includes('plugin-strip')).length, 0);
  assert.deepEqual(card(), said);
  assert.deepEqual(findAll(tree, el => el.className.split(/\s+/).includes('details-tool-line')).map(textOf).filter(text => /follow|Switch for this item only/i.test(text)), []);
  const piPut = findById(tree, `line-${from}-pi-cli`);
  assert.deepEqual([piPut?.attrs.role, piPut?.attrs['aria-label']], ['switch', 'Put only triage here']);
  // The Plugins page's view not read: no line offers Put only, so the card omits the puts-only line and describes only the visible whole-plugin switch.
  market.read.state = 'reading';
  pluginsView = null;
  market.read.data = undefined as unknown as typeof market.read.data;
  tree = libraryTable() as unknown as FakeNode;
  assert.deepEqual(card(), [
    'This skill: the switch turns the whole plugin kit off in that tool.',
    'Claude Code’s switch turns the whole plugin kit off.',
    'Claude Code loads plugins whole.',
  ]);
  findById(tree, `open-${from}`)!.click();
});

test('a displaced pinned row shows Now on or Now off beside its name on the Library (never while its click waits or under Find) and omits the redundant pill on a tool’s tab while staying pinned until Put in order', async () => {
  installFiveToolFixture();
  noClicks();
  sentToMain.skills.length = 0;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  const others: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const drawTab = () => { let tree!: FakeNode; drawPage(() => { tree = itemsTable('skills', 'claude-cli') as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const now = (tree: FakeNode, key: string) => {
    const name = findAll(findAll(tree, el => el.attrs['data-key'] === key)[0], el => el.className.split(/\s+/).includes('ov-name-main'))[0];
    return findAll(name, el => el.className.split(/\s+/).includes('row-now')).map(textOf).join('|') || null;
  };
  const before = app.home!;
  try {
    // Tool tab: closed rows switched On / Off stay pinned under their old headings with Put in order, updated switches/tags, quiet inline moved cue, and zero .row-now pills.
    const movedText = (tree: FakeNode, role: string) => findAll(findNode(tree, el => el.attrs['data-section'] === role)!, el => el.classList.contains('ov-section-moved')).map(textOf);
    const movedTip = (tree: FakeNode, role: string) => findNode(findNode(tree, el => el.attrs['data-section'] === role)!, el => el.classList.contains('ov-section-moved'))?.attrs.title;
    const movedOnText = (tree: FakeNode, role: string) => findAll(findNode(tree, el => el.attrs['data-section'] === role)!, el => el.classList.contains('ov-section-moved-on')).map(textOf);
    const rowElOf = (tree: FakeNode, key: string) => findNode(tree, el => el.attrs['data-key'] === key)!;
    const release = holdPass();
    press(findById(drawTab(), 'switch-skills-off-one'));
    press(findById(drawTab(), 'switch-skills-alpha'));
    nextRefresh = async () => homeWithRow(homeWithRow(before, 'off-one', { on: true, except: others, copies: { 'claude-cli': makeCopy('off-one') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } }, makeItem('off-one', true, others)),
    'alpha', OUT_OF_CLAUDE, makeItem('alpha', true, ['codex-cli', 'claude-cli']));
    const waiting = drawTab();
    assert.deepEqual([now(waiting, 'skills-off-one'), now(waiting, 'skills-alpha')], [null, null], 'while the clicks wait, no row claims a state the read hasn’t shown');
    assert.deepEqual([movedText(waiting, 'off'), movedText(waiting, 'on')], [[], []], 'while the clicks wait, tool-tab headings show no moved cue');
    assert.equal(rowElOf(waiting, 'skills-off-one').classList.contains('ov-row-moved'), false, 'pending Off->On row does not get committed moved class');
    assert.equal(rowElOf(waiting, 'skills-alpha').classList.contains('ov-row-moved'), false, 'pending On->Away row does not get committed moved class');
    release();
    await settled();
    const moved = drawTab();
    assert.deepEqual([now(moved, 'skills-off-one'), now(moved, 'skills-alpha'), now(moved, 'skills-found-one')], [null, null, null], 'tool tab rows never render redundant Now on / Now off pills');
    assert.equal(rowElOf(moved, 'skills-off-one').classList.contains('ov-row-moved'), true, 'displaced Off->On row carries .ov-row-moved');
    assert.equal(rowElOf(moved, 'skills-off-one').classList.contains('ov-row-moved-on'), true, 'displaced Off->On row carries .ov-row-moved-on');
    assert.equal(rowElOf(moved, 'skills-alpha').classList.contains('ov-row-moved'), true, 'displaced On->Away row carries .ov-row-moved');
    assert.equal(rowElOf(moved, 'skills-alpha').classList.contains('ov-row-moved-on'), false, 'displaced On->Away row does not carry .ov-row-moved-on');
    assert.equal(rowElOf(moved, 'skills-found-one').classList.contains('ov-row-moved'), false, 'undisplaced row does not carry .ov-row-moved');
    assert.ok(findById(moved, 'put-in-order'), 'tool tab toolbar still offers Put in order while rows are held');
    assert.equal(findById(moved, 'switch-skills-off-one')?.attrs['aria-checked'], 'true');
    assert.equal(findById(moved, 'switch-skills-alpha')?.attrs['aria-checked'], 'false');
    const offHead = findNode(moved, el => el.attrs['data-section'] === 'off')!;
    const onHead = findNode(moved, el => el.attrs['data-section'] === 'on')!;
    assert.deepEqual(findAll(offHead, el => el.className.includes('ov-section-after')).map(textOf), [], 'tool tab Off heading omits Just changed / Put in order');
    assert.deepEqual(findAll(onHead, el => el.className.includes('ov-section-after')).map(textOf), [], 'tool tab On heading omits Just changed / Put in order');
    assert.equal(textOf(findNode(offHead, el => el.className.includes('ov-section-count'))!), '0', 'lone moved Off row leaves Off count at 0');
    assert.deepEqual(movedText(moved, 'off'), ['·1 now on']);
    assert.deepEqual(movedOnText(moved, 'off'), ['1 now on'], 'now-on heading cue wraps in .ov-section-moved-on');
    assert.equal(movedTip(moved, 'off'), 'Kept in place so the list doesn’t move under you. Put in order moves it under On.');
    assert.deepEqual(movedText(moved, 'on'), ['·1 not in Claude Code·1 still in Off']);
    assert.deepEqual(movedOnText(moved, 'on'), [], 'non-On moved heading cue omits .ov-section-moved-on');
    assert.equal(movedTip(moved, 'on'), 'Kept in place so the list doesn’t move under you. Put in order moves it under Not in Claude Code. Put in order moves it here from Off.');
    // Short-tab Find hides the pinned moved Off row and restores its moved cue once Find matches it again.
    const tabFind = findById(moved, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    tabFind.value = 'alpha';
    tabFind.oninput?.({ target: tabFind });
    const filteredTab = drawTab();
    assert.equal(findNode(filteredTab, el => el.attrs['data-section'] === 'off'), undefined, 'Find hides the Off heading when its pinned moved row does not match');
    assert.deepEqual(movedText(filteredTab, 'on'), ['·1 not in Claude Code'], 'matching pinned moved row keeps its cue under Find');
    tabFind.value = '';
    tabFind.oninput?.({ target: tabFind });
    const restoredTab = drawTab();
    assert.deepEqual(movedText(restoredTab, 'off'), ['·1 now on'], 'clearing Find restores the pinned moved Off row and its cue');
    // Destination-only cue: when On has no outgoing moved row of its own while off-one is still pinned in Off, On shows "·1 still in Off".
    const savedAlphaItem = app.home!.skills.library.alpha;
    const savedAlphaFact = app.home!.skills.items.find(each => each.key === 'alpha')!;
    app.home = homeWithRow(app.home!, 'alpha', { ...savedAlphaFact, except: ['codex-cli'], copies: { 'claude-cli': makeCopy('alpha') } }, makeItem('alpha', true, ['codex-cli']));
    const destOnlyTab = drawTab();
    assert.deepEqual(movedText(destOnlyTab, 'on'), ['·1 still in Off'], 'destination On heading reconciles its live count with the row still pinned in Off');
    assert.equal(movedTip(destOnlyTab, 'on'), 'Kept in place so the list doesn’t move under you. Put in order moves it here from Off.');
    app.home = homeWithRow(app.home!, 'alpha', savedAlphaFact, savedAlphaItem);
    // Mixed destinations under On (one kept out -> away, one turned off -> off) collapse to "2 changed", while a filter-only pin in the same section emits no moved cue.
    const secondOn = makeFact('beta', { on: true, except: [], copies: { 'claude-cli': makeCopy('beta') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } });
    app.home = {
      ...app.home!,
      skills: {
        ...app.home!.skills,
        items: [...app.home!.skills.items, { ...secondOn, on: false, copies: {}, plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] } }],
        library: { ...app.home!.skills.library, beta: makeItem('beta', false, []) },
      },
    } as HomeView;
    pin(pinnedRows(app.pinned.list), 'skills-beta', 'on');
    const mixedTab = drawTab();
    assert.deepEqual(movedText(mixedTab, 'on'), ['·2 changed·1 still in Off']);
    assert.equal(movedTip(mixedTab, 'on'), 'Kept in place so the list doesn’t move under you. Put in order moves them under their new headings. Put in order moves it here from Off.');
    // Found heading with syncEverything on prefers the moved cue over the hidden Found live note when a Found row moves to On, and On shows "2 pinned elsewhere" across Off + Found.
    app.home = {
      ...app.home!,
      sync: { ...app.home!.sync, syncEverything: true },
      skills: {
        ...app.home!.skills,
        items: app.home!.skills.items.map(each => (each.key === 'found-one'
          ? { ...each, on: true, copies: { 'claude-cli': makeCopy('found-one') }, plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } }
          : each)),
        library: { ...app.home!.skills.library, 'found-one': makeItem('found-one', true, []) },
      },
    } as HomeView;
    pin(pinnedRows(app.pinned.list), 'skills-found-one', 'found');
    const foundMovedTab = drawTab();
    assert.deepEqual(movedText(foundMovedTab, 'found'), ['·1 now on']);
    assert.deepEqual(movedOnText(foundMovedTab, 'found'), ['1 now on']);
    assert.deepEqual(movedText(foundMovedTab, 'on'), ['·2 changed·2 pinned elsewhere']);
    assert.deepEqual(movedOnText(foundMovedTab, 'on'), []);
    // Mixed heading containing a now-On row keeps "2 changed" (no .ov-section-moved-on) while the now-On row keeps .ov-row-moved.ov-row-moved-on.
    pinnedRows(app.pinned.list).rows.delete('skills-alpha');
    pin(pinnedRows(app.pinned.list), 'skills-alpha', 'off');
    const mixedOffTab = drawTab();
    assert.deepEqual(movedText(mixedOffTab, 'off'), ['·2 changed·1 still in On']);
    assert.deepEqual(movedOnText(mixedOffTab, 'off'), []);
    assert.equal(rowElOf(mixedOffTab, 'skills-off-one').classList.contains('ov-row-moved-on'), true);
    assert.equal(rowElOf(mixedOffTab, 'skills-alpha').classList.contains('ov-row-moved'), true);
    assert.equal(rowElOf(mixedOffTab, 'skills-alpha').classList.contains('ov-row-moved-on'), false);
    assert.equal(findAll(findNode(foundMovedTab, el => el.attrs['data-section'] === 'found')!, el => el.className.includes('ov-section-after')).length, 0, 'moved cue replaces hidden Found note');
    unpin();
    const ordered = drawTab();
    assert.deepEqual([now(ordered, 'skills-off-one'), now(ordered, 'skills-alpha')], [null, null]);
    assert.equal(findAll(ordered, el => el.classList.contains('ov-section-moved')).length, 0, 'Put in order clears all tool-tab moved cues');
    assert.equal(findAll(ordered, el => el.classList.contains('ov-row-moved')).length, 0, 'Put in order clears all displaced row classes');
    // A row pinned under its own live section (e.g. still On, pinned only because a filter changed) never triggers .ov-section-moved or .ov-row-moved.
    pin(pinnedRows(app.pinned.list), 'skills-found-one', 'on');
    const sameSecTab = drawTab();
    assert.equal(findAll(sameSecTab, el => el.classList.contains('ov-section-moved')).length, 0, 'same-section pin never renders .ov-section-moved');
    assert.equal(findAll(sameSecTab, el => el.classList.contains('ov-row-moved')).length, 0, 'same-section pin never renders .ov-row-moved');
    // Library rows never get .ov-row-moved even when pinned across headings.
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
    openKind('skills');
    pin(pinnedRows(app.pinned.list), 'skills-off-one', 'off');
    const libPinned = drawLib();
    assert.equal(findAll(libPinned, el => el.classList.contains('ov-row-moved')).length, 0, 'Library rows never get tool-tab .ov-row-moved');
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills' });
    unpin();

    // Mixed-version plugin: Claude's matching copy folds onto the Found/own agent row so Claude's tab lists it once (not twice), while Copilot's differing copy stays on its standalone PluginRow.
    const mixedHome = makeFiveToolHome([], {});
    mixedHome.agents = {
      ...mixedHome.agents,
      tools: ['claude-cli', 'copilot-cli', 'codex-cli'],
      items: [{
        key: 'reviewer', name: 'reviewer', description: 'Reviews code.', on: false, except: [], cannot: {}, edited: [],
        copies: { 'codex-cli': makeCopy('reviewer') },
        plugin: { 'claude-cli': { plugin: 'review-kit', marketplace: 'team', version: '1.0.0', name: 'reviewer' } },
      } as unknown as HomeView['agents']['items'][number]],
      library: {},
    };
    mixedHome.pluginItems = [
      { tool: 'claude-cli', plugin: 'review-kit', source: '/market', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', description: 'Reviews code.' }] },
      { tool: 'copilot-cli', plugin: 'review-kit', source: '/market', marketName: 'team', version: '2.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', description: 'Copilot v2 reviewer.' }] },
    ];
    app.home = mixedHome;
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'agents', visit: 39 });
    const claudeAgentsTab = itemsTable('agents', 'claude-cli') as unknown as FakeNode;
    assert.deepEqual(findAll(claudeAgentsTab, el => !!el.attrs['data-key']).map(el => el.attrs['data-key']), ['agents-reviewer'],
      'Claude Code’s Agents tab lists folded reviewer once, not duplicated by Copilot CLI’s differing plugin copy');
    Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'agents', visit: 40 });
    const copilotAgentsTab = itemsTable('agents', 'copilot-cli') as unknown as FakeNode;
    assert.deepEqual(findAll(copilotAgentsTab, el => !!el.attrs['data-key']).map(el => el.attrs['data-key']), ['agents-review-kit@team/reviewer', 'agents-reviewer'],
      'Copilot CLI’s Agents tab keeps Copilot CLI’s differing plugin copy visible alongside the Found row');
    // Library Agents: on the retained standalone PluginRow, Claude Code's cell hover, tool-marks aria-label, and opened row line state truthfully that its copy is shown on the reviewer row (never "doesn't have").
    Object.assign(app, { page: 'library', libraryKind: 'agents', libraryView: 'list', visit: 40.5 });
    openKind('agents');
    const mixedLib = libraryTable() as unknown as FakeNode;
    const mixedRow = findNode(mixedLib, el => el.attrs['data-key'] === 'agents-review-kit@team/reviewer')!;
    const claudeCell = findById(mixedRow, 'cell-agents-review-kit@team/reviewer-claude-cli')! as FakeNode & { title?: string };
    const claudeTitle = claudeCell.title ?? claudeCell.attrs.title ?? '';
    const marksLabel = findNode(mixedRow, el => el.classList.contains('tool-marks'))!.attrs['aria-label'] ?? '';
    assert.equal(claudeTitle, 'Claude Code has review-kit installed; its copy is shown on the reviewer row');
    assert.ok(!claudeTitle.includes('doesn’t have') && marksLabel.includes('Claude Code has review-kit installed; its copy is shown on the reviewer row') && !marksLabel.includes('doesn’t have'),
      `cell title and aria-label must not claim Claude Code lacks the agent: ${marksLabel}`);
    findById(mixedLib, 'open-agents-review-kit@team/reviewer')!.click();
    const mixedOpen = libraryTable() as unknown as FakeNode;
    const claudeDetail = findAll(mixedOpen, el => el.classList.contains('details-tool'))
      .find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    // Its This agent cell: a dash, whose card says where its copy is shown.
    const claudeLineText = wordIn(cellOf(claudeDetail, 'item'))?.[1] ?? '';
    assert.equal(claudeLineText, 'Claude Code has review-kit installed; its copy is shown on the reviewer row.');
    assert.ok(!claudeLineText.includes('doesn’t have'), 'opened PluginRow Claude Code line must not say Claude Code lacks the agent');
    app.home = before;
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 41 });

    // Library: displaced pinned rows also show Now on / Now off beside their names (distinct from .row-tag), clear on Put in order, and never draw under Library Find Results.
    installFiveToolFixture();
    noClicks();
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 90, outcome: undefined, busy: undefined });
    openKind('skills');
    const libBefore = app.home!;
    const releaseLib = holdPass();
    press(findById(drawLib(), 'switch-skills-off-one'));
    press(findById(drawLib(), 'switch-skills-alpha'));
    nextRefresh = async () => homeWithRow(homeWithRow(libBefore, 'off-one', { on: true, except: [], copies: { 'claude-cli': makeCopy('off-one') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } }, makeItem('off-one', true, [])),
    'alpha', { on: false, except: [], copies: {},
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] } }, makeItem('alpha', false, []));
    assert.deepEqual([now(drawLib(), 'skills-off-one'), now(drawLib(), 'skills-alpha')], [null, null], 'Library never shows Now on/off while clicks wait');
    releaseLib();
    await settled();
    const libMoved = drawLib();
    assert.deepEqual([now(libMoved, 'skills-off-one'), now(libMoved, 'skills-alpha'), now(libMoved, 'skills-found-one')], ['Now on', 'Now off', null]);
    assert.equal(findAll(libMoved, el => el.className.includes('ov-section-moved')).length, 0, 'Library keeps .row-now and never renders .ov-section-moved');
    assert.equal(findAll(libMoved, el => el.className.split(/\s+/).includes('row-now') && el.className.split(/\s+/).includes('row-tag')).length, 0, '.row-now stays distinct from .row-tag');
    press(findById(libMoved, 'put-in-order'));
    const libOrdered = drawLib();
    assert.deepEqual([now(libOrdered, 'skills-off-one'), now(libOrdered, 'skills-alpha')], [null, null]);
    // Under Library Find's single Results heading, even a pinned displaced row does not draw .row-now.
    const findEl = findById(libOrdered, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    nextSearch = async () => ({ ready: true, home: '/tool-page-unit', rows: [{ id: 'skills-alpha' }] });
    findEl.value = 'alpha';
    findEl.oninput?.({ target: findEl });
    await settled();
    assert.equal(findAll(drawLib(), el => el.className.split(/\s+/).includes('row-now')).length, 0, 'Library Find Results never draws .row-now');
    findEl.value = '';
    findEl.oninput?.({ target: findEl });
  } finally { nextRefresh = undefined; nextSearch = undefined; drawnTree = undefined; sentToMain.held = undefined; }
});

test('a tool tab’s mark legend reads from visible shown rows so filtering out the sole exception hides its legend key', () => {
  const onlyRoutine = makeFact('routine', { on: true, except: [], copies: { 'claude-cli': makeCopy('routine') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } });
  const onlyException = makeFact('special', { on: true, except: ['claude-cli'], copies: {},
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] } });
  app.home = makeFiveToolHome([onlyRoutine, onlyException], { routine: makeItem('routine', true, []), special: makeItem('special', true, ['claude-cli']) });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 91, busy: undefined, outcome: undefined });
  const before = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.ok(findById(before, 'mark-legend-toggle'), 'legend toggle is shown when the kept-out exception row is visible');
  const find = findById(before, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
  find.value = 'routine';
  find.oninput?.({ target: find });
  const filtered = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.equal(findById(filtered, 'mark-legend-toggle'), undefined, 'legend toggle disappears once Find hides the sole exception row');
  find.value = '';
  find.oninput?.({ target: find });
});

test('the Library draws Jump to over its headings as a tool’s tab does (shown once the list overflows), never while Find has text', () => {
  installFiveToolFixture();
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 66, outcome: undefined });
  openKind('skills');
  const tree = libraryTable() as unknown as FakeNode;
  const jump = findAll(tree, el => el.className.split(/\s+/).includes('section-jump'))[0];
  assert.ok(jump, 'the Library draws Jump to');
  assert.deepEqual(findAll(jump, el => el.className.split(/\s+/).includes('section-jump-link')).map(el => [el.attrs.id, textOf(el)]),
    [['jump-on', 'On'], ['jump-found', 'Found'], ['jump-plugins', 'From plugins'], ['jump-off', 'Off']]);
  const page = findAll(tree, el => el.className.split(/\s+/).includes('page'))[0] ?? tree;
  const children = (page.children ?? []).flatMap(child => ((child as FakeNode).className?.includes('dock-main') ? (child as FakeNode).children : [child])) as FakeNode[];
  assert.ok(children.indexOf(jump) < children.findIndex(el => el.className?.split(/\s+/).includes('matrix')), 'outside the list, before it');
  assert.equal(findAll(jump, el => el.className.split(/\s+/).includes('fit-bar')).length, 0);
  const find = findById(tree, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
  find.value = 'alpha';
  find.oninput?.({ target: find });
  assert.equal(findAll(libraryTable() as unknown as FakeNode, el => el.className.split(/\s+/).includes('section-jump')).length, 0, 'Find’s one heading has no jump');
  find.value = '';
  find.oninput?.({ target: find });
});

test('a closed row’s own file names its item in the file’s head, beside its files, a plugin’s row’s too; an open row’s inline reader keeps the item name while a docked reader leaves it to the dock head', async () => {
  installFiveToolFixture();
  app.home!.pluginItems![0]!.items[0]!.path = 'skills/triage';
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 67, outcome: undefined, wide: false });
  openKind('skills');
  const itemIn = (tree: FakeNode) => findAll(findAll(tree, el => el.className.split(/\s+/).includes('file-open-head'))[0], el => el.className.split(/\s+/).includes('file-open-item')).map(textOf);
  findById(libraryTable() as unknown as FakeNode, 'file-skills-off-one')!.click();
  await settled();
  let tree = libraryTable() as unknown as FakeNode;
  assert.deepEqual(itemIn(tree), ['off-one'], 'the closed row’s file names its item in its head');
  assert.ok(findAll(findAll(tree, el => el.className.split(/\s+/).includes('file-open-head'))[0], el => el.className.split(/\s+/).includes('file-open-tabs')).length, 'beside its files');
  findById(tree, 'file-skills-off-one')!.click();
  findById(libraryTable() as unknown as FakeNode, 'file-skills-kit@team/triage')!.click();
  await settled();
  assert.deepEqual(itemIn(libraryTable() as unknown as FakeNode), ['triage'], 'a plugin’s row’s too');
  findById(libraryTable() as unknown as FakeNode, 'file-skills-kit@team/triage')!.click();
  // The row open inline (placement === 'row'): its file keeps the item name beside Back to details so scrolling the row off top never leaves an unnamed file.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-off-one')!.click();
  findById(libraryTable() as unknown as FakeNode, 'file-skills-off-one')!.click();
  await settled();
  tree = libraryTable() as unknown as FakeNode;
  assert.ok(findAll(tree, el => el.className.split(/\s+/).includes('file-to-details')).length, 'in the details’ place');
  assert.deepEqual(itemIn(tree), ['off-one'], 'inline open-row reader keeps item name');
  // Docked (placement === 'dock'): sticky .dock-head already names the item, so the file head does not repeat it.
  app.wide = true;
  const dockTree = libraryTable() as unknown as FakeNode;
  const dock = findNode(dockTree, el => el.classList.contains('dock'))!;
  assert.equal(textOf(findNode(dock, el => el.classList.contains('dock-head') && !!findNode(el, n => n.tag === 'h2')) && findNode(dock, el => el.tag === 'h2')!), 'off-one');
  assert.deepEqual(itemIn(dock), [], 'docked reader omits duplicate item name');
  app.wide = false;
  findById(tree, 'open-skills-off-one')!.click();
  // Open plugin row inline file reader also keeps its item name.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-kit@team/triage')!.click();
  findById(libraryTable() as unknown as FakeNode, 'file-skills-kit@team/triage')!.click();
  await settled();
  const pluginOpenTree = libraryTable() as unknown as FakeNode;
  assert.ok(findAll(pluginOpenTree, el => el.className.split(/\s+/).includes('file-to-details')).length, 'plugin row in details’ place');
  assert.deepEqual(itemIn(pluginOpenTree), ['triage'], 'inline open plugin-row reader keeps item name');
  findById(pluginOpenTree, 'open-skills-kit@team/triage')!.click();
});

test('libraryMark preserves proper-noun capitalization for OpenCode and other tools in hover tooltips', () => {
  installFiveToolFixture();
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 71 });
  openKind('all');
  const tree = libraryTable() as unknown as FakeNode;
  const ocCell = findById(tree, 'cell-skills-alpha-opencode-cli')! as FakeNode & { title?: string };
  assert.equal(ocCell.title, 'OpenCode: OpenCode reads Claude Code’s skills folder. Nothing of Central Knot’s goes there while it does.');
  assert.equal(ocCell.title?.includes('openCode'), false, 'never lowercases OpenCode to openCode');
  // Non-proper-noun lead still lowercases as before.
  const codexCell = findById(tree, 'cell-skills-alpha-codex-cli')! as FakeNode & { title?: string };
  assert.match(codexCell.title ?? '', /^Codex: [a-z]/);
});

test('Notices popover uses quiet Dismiss text links inside .notice-actions for both syncNotice and takenInNotice, keeps single × on #notices-close, and moves focus cleanly on dismiss', () => {
  const { onSkill, library } = installFiveToolFixture();
  const betaSkill = makeFact('beta', { on: true, copies: { 'claude-cli': makeCopy('beta') } });
  const home = makeFiveToolHome([onSkill, betaSkill], { alpha: library.alpha, beta: makeItem('beta', true) });
  home.skills.notices = [
    { kind: 'taken-in', items: ['alpha'], keys: ['alpha'], from: ['claude-cli'], history: 'ev-d1', histories: ['h1'] },
    { kind: 'edit', key: 'beta', item: 'beta', history: 'ev-d2', winner: 'claude-cli', losers: [], orderProved: true },
    { kind: 'edit', key: 'alpha', item: 'alpha', history: 'ev-d3', winner: 'copilot-cli', losers: [], orderProved: true },
  ];
  state.home = home;
  state.dismissed.clear();
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 72, shownWhole: undefined, outcome: undefined });
  openKind('all');

  const refreshBtn = makeElement('button');
  refreshBtn.attrs.id = 'header-refresh';
  const drawCard = () => {
    const host = makeElement('div');
    host.children.push(refreshBtn);
    const h = headerNotices(false);
    if (h?.lines) host.children.push(h.lines as unknown as FakeNode);
    if (h?.control) host.children.push(h.control as unknown as FakeNode);
    drawnTree = host;
    return h;
  };
  setRenderer(() => { drawCard(); });

  // Folded header notice keeps bare × close button (.notice-dismiss).
  const folded = drawCard()!;
  assert.equal(folded.card, false);
  const foldedDismiss = findNode(folded.lines, el => el.classList.contains('notice-dismiss'))!;
  assert.ok(foldedDismiss, 'folded header notice keeps .notice-dismiss ×');
  assert.ok(findNode(foldedDismiss, el => el.tag === 'svg'), 'folded dismiss renders × icon');

  // Open #notices-card: single × on #notices-close, per-notice Dismiss text links inside .notice-actions for BOTH renderers.
  findById(folded.control, 'notices')!.click();
  const open = drawCard()!;
  assert.equal(open.card, true);
  assert.deepEqual(findAll(open.lines, el => el.classList.contains('band-dismiss')).map(el => el.attrs.id), ['notices-close'], 'only #notices-close uses × inside #notices-card');
  const notices = findAll(open.lines, el => el.classList.contains('sync-notice'));
  assert.equal(notices.length, 3);
  for (const row of notices) {
    const actions = findNode(row, el => el.classList.contains('notice-actions'))!;
    const dismiss = findNode(actions, el => (el.attrs.id ?? '').startsWith('notice-dismiss-'))!;
    assert.ok(dismiss, 'Dismiss link lives inside .notice-actions');
    assert.equal(textOf(dismiss), 'Dismiss');
    assert.equal(dismiss.classList.contains('text-action'), true);
    assert.equal(findNode(dismiss, el => el.tag === 'svg'), undefined, 'no × glyph on card per-notice Dismiss');
    assert.ok(dismiss.attrs['aria-label']?.startsWith('Dismiss this notice'), 'preserves item-specific accessible name');
  }

  // Dismiss first notice (newest: ev-d3) -> focus moves to next notice's Dismiss (ev-d2).
  findById(drawnTree, 'notice-dismiss-ev-d3')!.click();
  assert.equal(findById(drawnTree, 'notice-dismiss-ev-d3'), undefined);
  assert.ok(findById(drawnTree, 'notice-dismiss-ev-d2')!.focused > 0, 'focus moves to next notice Dismiss');

  // Dismiss last notice (ev-d1) -> focus moves to previous notice's Dismiss (ev-d2).
  findById(drawnTree, 'notice-dismiss-ev-d1')!.click();
  assert.equal(findById(drawnTree, 'notice-dismiss-ev-d1'), undefined);
  assert.ok(findById(drawnTree, 'notice-dismiss-ev-d2')!.focused > 0, 'focus moves to previous notice Dismiss');

  // Dismiss final remaining notice (ev-d2) -> card and Notices disappear, focus moves to #header-refresh!
  findById(drawnTree, 'notice-dismiss-ev-d2')!.click();
  assert.equal(findById(drawnTree, 'notices-card'), undefined);
  assert.equal(findById(drawnTree, 'notices'), undefined);
  assert.ok(refreshBtn.focused > 0, 'final dismissal moves focus to #header-refresh');

  // When #header-refresh is disabled on final dismissal, focus falls back to surviving #find (never drops to document.body).
  state.dismissed.clear();
  state.shownWhole = undefined;
  home.skills.notices = [
    { kind: 'edit', key: 'alpha', item: 'alpha', history: 'ev-d4', winner: 'copilot-cli', losers: [], orderProved: true },
  ];
  refreshBtn.attrs.disabled = '';
  const findInput = makeElement('input');
  findInput.attrs.id = 'find';
  const navLib = makeElement('button');
  navLib.attrs.id = 'nav-library';
  const drawDisabledCard = () => {
    const host = makeElement('div');
    host.children.push(refreshBtn, findInput, navLib);
    const h = headerNotices(false);
    if (h?.lines) host.children.push(h.lines as unknown as FakeNode);
    if (h?.control) host.children.push(h.control as unknown as FakeNode);
    drawnTree = host;
    return h;
  };
  setRenderer(() => { drawDisabledCard(); });
  const foldedDisabled = drawDisabledCard()!;
  findById(foldedDisabled.control, 'notices')!.click();
  drawDisabledCard();
  findById(drawnTree, 'notice-dismiss-ev-d4')!.click();
  assert.equal(findById(drawnTree, 'notices-card'), undefined);
  assert.ok(findInput.focused > 0, 'falls back to #find when #header-refresh is disabled');
  setRenderer(() => {});
  drawnTree = undefined;
});

test('A Find hit’s button names its plugin with what its plan does and where: Set up for a mix of acts, else Install, Turn on or Put its items; Add to Central Knot for one already in its tool', async () => {
  const { catalogInstallParts } = await import('../src/matrix.ts');
  const plan = (targets: HarnessId[], what: 'on' | 'add' = 'on') => ({ canRun: true as const, what, targets, tip: '' });
  // Claude Code has an installed copy that is off: the plan turns it on there (pluginstatus.ts catalogInstallPlan).
  const offInClaude = (tool: HarnessId) => tool === 'claude-cli';
  // The button's words: the plugin's name between the parts (catalogRow).
  const said = (from: Parameters<typeof catalogInstallParts>[0], turnsOn = (_: HarnessId) => false) => catalogInstallParts(from, turnsOn).join('audit-kit');
  // A mix: Claude Code and Codex install it, Pi gets its items (the hover names which).
  assert.equal(said(plan(['claude-cli', 'codex-cli', 'pi-cli'])), 'Set up audit-kit in 3 tools');
  assert.equal(said(plan(['claude-cli', 'codex-cli']), offInClaude), 'Set up audit-kit in 2 tools', 'turned on in one, installed in the other');
  assert.deepEqual([
    said(plan(['claude-cli', 'copilot-cli', 'codex-cli'])),
    said(plan(['codex-cli'])),
    said(plan(['copilot-cli'], 'add')),
    said(plan(['claude-cli']), offInClaude),
    said(plan(['pi-cli'])),
    said(plan(['pi-cli', 'opencode-cli', 'antigravity-cli'])),
    said(plan([], 'add')),
    said({ canRun: false, reason: 'Kept out of every tool here.' }),
  ], [
    'Install audit-kit in 3 tools',
    'Install audit-kit in Codex',
    'Install audit-kit in Copilot CLI',
    'Turn audit-kit on in Claude Code',
    'Put audit-kit’s items in Pi',
    'Put audit-kit’s items in 3 tools',
    'Add audit-kit to Central Knot',
    'Install audit-kit',
  ]);
});

test('catalogGroup removes go-elsewhere note, warms marketplace view, renders inline Install outside .ov-name-fit, and installs/undoes with focus survival', async () => {
  installFiveToolFixture();
  const home = app.home!;
  (home as { readId?: number }).readId = 99;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 73, outcome: undefined });
  openKind('all');

  const hitId = 'catalog:["/market","devkit","skill","skills/changelog/SKILL.md"]';
  const catalogHit = {
    id: hitId,
    kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'changelog-writer', description: 'Writes changelogs.', plugin: 'devkit', marketName: 'team', source: '/market' },
  };
  let pluginsRequested = 0;
  const mockView = {
    home: home.home,
    tools: ['claude-cli', 'codex-cli'] as HarnessId[],
    clis: { 'claude-cli': true, 'codex-cli': true },
    canWrite: true,
    desktopOnly: {},
    via: {},
    versions: {},
    suggested: [],
    marketplaces: [{
      source: '/market', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'devkit', description: 'Dev kit.' }],
      states: { devkit: {} },
      switches: {
        devkit: {
          tools: {
            'claude-cli': { wanted: false, has: 'none', takes: true },
            'codex-cli': { wanted: false, has: 'none', takes: true },
          },
        },
      },
    }],
  };
  nextSearch = async () => ({ ready: true, home: home.home, rows: [catalogHit] });
  nextPlugins = async () => { pluginsRequested++; return mockView; };
  const turnCalls: unknown[][] = [];
  const undoTurnCalls: unknown[][] = [];
  nextTurnPlugin = async (...args: unknown[]) => {
    turnCalls.push(args);
    return {
      done: [
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } },
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'install', report: { tool: 'codex-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } },
      ],
      before: null,
      back: [
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'remove' },
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'remove' },
      ],
    };
  };
  nextUndoPluginTurn = async (...args: unknown[]) => {
    undoTurnCalls.push(args);
    return {
      done: [
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] } },
        { source: '/market', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'remove', report: { tool: 'codex-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] } },
      ],
    };
  };
  nextRefresh = async () => home;

  const drawAll = () => {
    const host = makeElement('div');
    for (const band of listResult()) host.children.push(band as unknown as FakeNode);
    host.children.push(libraryTable() as unknown as FakeNode);
    drawnTree = host;
    return host;
  };
  setRenderer(() => { drawAll(); });

  try {
    // Type into Find so catalogGroup renders.
    const initial = drawAll();
    const findEl = findById(initial, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'changelog';
    findEl.oninput?.({ target: findEl });
    await new Promise(resolve => setTimeout(resolve, 25));

    const tree = drawAll();
    const head = findAll(tree, el => el.attrs['data-section'] === 'catalog')[0]!;
    assert.equal(textOf(head).includes('to install it there'), false, 'go-elsewhere note is deleted from catalog heading');
    assert.ok(pluginsRequested > 0, 'catalogGroup warms marketplace view via wantView');

    const row = findAll(tree, el => el.classList.contains('ov-catalog-row'))[0]!;
    const nameFit = findNode(row, el => el.classList.contains('ov-name-fit'))!;
    const badge = findNode(row, el => el.classList.contains('row-part'))!;
    const installBtn = findNode(row, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.ok(installBtn, 'catalogRow renders inline #catalog-install-* button');
    assert.equal(textOf(installBtn), 'Install devkit in 2 tools');
    assert.equal(installBtn.attrs['aria-label'], 'Install devkit in 2 tools, from team');
    assert.equal(textOf(badge), 'from devkit');
    assert.equal(badge.attrs.title, 'In the plugin devkit, in the marketplace team');
    assert.equal(findNode(nameFit, el => el === installBtn), undefined, 'Install button sits outside .ov-name-fit 40px wrapping box');
    assert.equal('disabled' in installBtn.attrs, false);
    assert.equal(installBtn.attrs.title, 'Installs devkit in Claude Code and Codex. Undo reverses it.');

    // Click Install -> runs turnPlugin('on'), refreshes, shows Library header Undo, and focuses #outcome-undo!
    installBtn.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(turnCalls.length, 1);
    assert.deepEqual(turnCalls[0], ['/market', 'devkit', 'on', undefined, home.home]);
    const undoBtn = findById(drawnTree, 'outcome-undo')!;
    assert.ok(undoBtn, 'Library header shows Undo after catalog Install');
    assert.ok(undoBtn.focused > 0, 'focus moves to surviving #outcome-undo');

    // Click Undo -> calls undoPluginTurn, refreshes, and moves focus to #find!
    undoBtn.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(undoTurnCalls.length, 1);
    assert.ok(findById(drawnTree, 'find')!.focused > 0, 'focus moves to surviving #find after Undo');
  } finally {
    setRenderer(() => {});
    nextSearch = undefined;
    nextPlugins = undefined;
    nextTurnPlugin = undefined;
    nextUndoPluginTurn = undefined;
    nextRefresh = undefined;
    drawnTree = undefined;
  }
});

test('Disabled long-slug catalog Install button preserves full plugin name in title and aria-description on both !plan.canRun and busy/acting paths', async () => {
  const longSlug = 'platform-engineering-release-automation-toolkit';
  const homePath = '/home-catalog-disabled-tooltip';
  app.home = makeHome(homePath, [{ key: 'existing', name: 'existing', description: 'Existing skill.', copies: {}, on: true, except: [], cannot: {}, edited: [] }], { existing: { ...newItem('existing', 'existing'), on: true } });
  const home = app.home!;
  (home as { readId?: number }).readId = 101;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 74, outcome: undefined, busy: undefined });
  openKind('all');

  const hit = {
    id: `catalog:["/market","${longSlug}","skill","skills/release-check/SKILL.md"]`,
    kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'release-check', description: 'Checks release gates.', plugin: longSlug, marketName: 'team', source: '/market' },
  };
  nextSearch = async () => ({ ready: true, home: homePath, rows: [hit] });
  nextPlugins = async () => ({
    home: homePath,
    tools: ['claude-cli'] as HarnessId[],
    clis: { 'claude-cli': true },
    canWrite: false,
    whyReadOnly: 'This home is preview only.',
    desktopOnly: {},
    via: {},
    versions: {},
    suggested: [],
    marketplaces: [{
      source: '/market', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: longSlug, description: 'Long toolkit.' }],
      states: { [longSlug]: {} },
      switches: { [longSlug]: { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } },
    }],
  });
  const drawAll = () => {
    const host = makeElement('div');
    host.children.push(libraryTable() as unknown as FakeNode);
    drawnTree = host;
    return host;
  };
  setRenderer(() => { drawAll(); });

  try {
    const initial = drawAll();
    const findEl = findById(initial, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'release';
    findEl.oninput?.({ target: findEl });
    await new Promise(resolve => setTimeout(resolve, 25));

    // 1. !plan.canRun disabled path (read-only home / loading marketplace):
    const disabledRow = findAll(drawAll(), el => el.classList.contains('ov-catalog-row'))[0]!;
    const disabledBtn = findNode(disabledRow, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.ok(disabledBtn, 'renders disabled long-slug catalog Install button');
    assert.equal('disabled' in disabledBtn.attrs, true);
    assert.equal(textOf(disabledBtn), `Install ${longSlug}`);
    assert.equal(disabledBtn.attrs['aria-label'], `Install ${longSlug}, from team`);
    assert.ok(disabledBtn.attrs.title?.includes(longSlug), `disabled title names full slug: ${disabledBtn.attrs.title}`);
    assert.ok(disabledBtn.attrs.title?.includes('preview only') || disabledBtn.attrs.title?.includes(': '), `disabled title includes disabled reason: ${disabledBtn.attrs.title}`);
    assert.equal(disabledBtn.attrs['aria-description'], disabledBtn.attrs.title);

    // 2. Busy / acting() disabled path:
    app.busy = 'Applying the last change…';
    const busyRow = findAll(drawAll(), el => el.classList.contains('ov-catalog-row'))[0]!;
    const busyBtn = findNode(busyRow, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.equal('disabled' in busyBtn.attrs, true);
    assert.ok(busyBtn.attrs.title?.includes(longSlug), `busy title names full slug: ${busyBtn.attrs.title}`);
    assert.ok(busyBtn.attrs.title?.includes(': '), `busy title includes busy reason: ${busyBtn.attrs.title}`);
    assert.equal(busyBtn.attrs['aria-description'], busyBtn.attrs.title);
  } finally {
    app.busy = undefined;
    setRenderer(() => {});
    nextSearch = undefined;
    nextPlugins = undefined;
    drawnTree = undefined;
  }
});

test('W14: tool-tab Not in <Tool> shows "Not in Central Knot" strictly on away && drawnAsAdd && canAdd outside .ov-name-main while copies differ stays inside .ov-name-main', () => {
  const addable = makeFact('other-only', { copies: { 'copilot-cli': makeCopy('other-only') },
    takeInAnswers: { click: { take: { harness: 'copilot-cli', hash: 'h-other-only', at: Date.parse(OLD_AT) }, chosen: false }, rule: { take: { harness: 'copilot-cli', hash: 'h-other-only', at: Date.parse(OLD_AT) }, chosen: false } } });
  const differing = makeFact('style-check-with-a-very-long-skill-name', { copies: { 'copilot-cli': makeCopy('style-check', 'h-a'), 'pi-cli': makeCopy('style-check', 'h-b') },
    takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } } });
  const cant = makeFact('unreadable-other', { copies: { 'copilot-cli': makeCopy('unreadable-other') },
    takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } } });
  const home = makeFiveToolHome([addable, differing, cant], {});
  state.home = home;
  Object.assign(state, { page: 'harnesses', harness: 'claude-cli', visit: 90, outcome: undefined });
  const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const addRow = findAll(tabTree, el => el.attrs['data-key'] === 'skills-other-only')[0]!;
  const diffRow = findAll(tabTree, el => el.attrs['data-key'] === 'skills-style-check-with-a-very-long-skill-name')[0]!;
  const cantRow = findAll(tabTree, el => el.attrs['data-key'] === 'skills-unreadable-other')[0]!;
  const directTags = (row: FakeNode) => (findNode(row, el => el.classList.contains('ov-name'))!.children as FakeNode[])
    .filter(child => child && typeof child === 'object' && child.classList?.contains('row-tag')).map(textOf);
  const mainTags = (row: FakeNode) => findAll(findNode(row, el => el.classList.contains('ov-name-main'))!, el => el.classList.contains('row-tag')).map(textOf);
  assert.deepEqual([mainTags(addRow), directTags(addRow)], [[], ['Not in Central Knot']], 'addable Found row under Away shows Not in Central Knot outside .ov-name-main');
  assert.equal(textOf(findById(addRow, 'add-skills-other-only')), 'Add to all');
  assert.deepEqual([mainTags(diffRow), directTags(diffRow)], [['copies differ'], ['Not in Central Knot']], 'differing Found row under Away keeps copies differ inside .ov-name-main and Not in Central Knot outside');
  assert.equal(textOf(findById(diffRow, 'add-skills-style-check-with-a-very-long-skill-name')), 'Choose…');
  assert.deepEqual([mainTags(cantRow), directTags(cantRow)], [[], ['can’t be added']], 'unreadable Found row keeps can’t be added without Not in Central Knot');
  // Library Found keeps ordinary wording (no Not in Central Knot tag).
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 91 });
  openKind('skills');
  const libTree = libraryTable() as unknown as FakeNode;
  const libRow = findAll(libTree, el => el.attrs['data-key'] === 'skills-other-only')[0]!;
  assert.equal(findNode(libRow, el => el.classList.contains('row-tag')), undefined, 'Library Found drops routine tag');
});

test('W12: settleDescriptions drops description on cramped long-name tagged row without adding .name-cut', () => {
  const tableClasses = new Set<string>();
  const classes = new Set<string>();
  const cell = {
    clientWidth: 460,
    classList: {
      add: (...names: string[]) => names.forEach(n => classes.add(n)),
      remove: (...names: string[]) => names.forEach(n => classes.delete(n)),
      contains: (name: string) => classes.has(name),
    },
    querySelector: (sel: string) => {
      if (sel === '.ov-name-main') return { offsetWidth: 320 };
      if (sel === ':scope > .row-tag') return {};
      return null;
    },
  };
  const about = {
    offsetTop: 0,
    offsetHeight: 40,
    get clientWidth() { return classes.has('name-cut') ? 140 : 40; },
    parentElement: cell,
  };
  const table = {
    classList: {
      remove: (...names: string[]) => names.forEach(n => tableClasses.delete(n)),
      toggle: (name: string, on: boolean) => { if (on) tableClasses.add(name); else tableClasses.delete(name); },
      contains: (name: string) => tableClasses.has(name),
    },
    closest: () => null,
    querySelectorAll: (sel: string) => {
      if (sel === '.ov-name-about') return [about];
      if (sel === '.name-cut') return classes.has('name-cut') ? [cell] : [];
      if (sel === '.name-cut, .no-about') return classes.has('name-cut') || classes.has('no-about') ? [cell] : [];
      return [];
    },
  };
  const prevAll = document.querySelectorAll;
  (document as unknown as { querySelectorAll: (sel: string) => unknown[] }).querySelectorAll = (sel: string) => (sel === '.ov' ? [table] : []);
  try { runAfterLayout(); } finally { (document as unknown as { querySelectorAll: typeof prevAll }).querySelectorAll = prevAll; }
  assert.deepEqual({ tableNoAbout: tableClasses.has('no-about'), nameCut: classes.has('name-cut'), cellNoAbout: classes.has('no-about') },
    { tableNoAbout: false, nameCut: false, cellNoAbout: true });
});

test('W12: plugin-only Library switch stripes for partial managed coverage (1 of 5), stays solid on 1-tool tab and 1-of-1 Library, and keeps click scoped to existing copies', () => {
  const pluginItems: HomeView['pluginItems'] = [{ tool: 'copilot-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '2.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] }];
  state.home = makeFiveToolHome([], {}, pluginItems);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 92, outcome: undefined });
  openKind('skills');
  const libSw = findById(libraryTable() as unknown as FakeNode, 'switch-skills-kit@team/triage')!;
  assert.deepEqual([libSw.attrs['aria-checked'], libSw.classList.contains('switch-partial')], ['true', true], '1 of 5 managed tools on Library is striped');

  // Same copy on Copilot CLI's own tool tab stays solid (1 of 1 in tab scope).
  Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', visit: 93 });
  const tabSw = findById(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, 'switch-skills-kit@team/triage')!;
  assert.deepEqual([tabSw.attrs['aria-checked'], tabSw.classList.contains('switch-partial')], ['true', false], '1 of 1 on Copilot CLI tab stays solid');

  // Matching managed coverage (1 of 1 managed tools on Library) stays solid.
  const oneTool: HarnessId[] = ['copilot-cli'];
  state.home = { ...makeFiveToolHome([], {}, pluginItems), sync: { ...state.home!.sync, managed: oneTool, present: oneTool },
    skills: { ...state.home!.skills, tools: oneTool } } as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 94 });
  openKind('skills');
  const solidSw = findById(libraryTable() as unknown as FakeNode, 'switch-skills-kit@team/triage')!;
  assert.deepEqual([solidSw.attrs['aria-checked'], solidSw.classList.contains('switch-partial')], ['true', false], '1 of 1 managed tools on Library stays solid');
});

test('active canonical plugin-linked row keeps Put all items here beside Pi/OpenCode item switches when unticked, its box ticked read-only once its items are there, and offers it on a tab too', async () => {
  const pluginItems = kitOnlyInClaude(95);
  state.home = triagePutInCopilot(pluginItems, 95);
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [{ name: 'kit', description: '', components: { skills: 2, commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { kit: { 'claude-cli': { state: 'installed', version: '2.0.0' } } },
      switches: { kit: { entry: { id: 'kit-id', source: '/market', marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli'] },
        tools: { 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: true, has: 'items', takes: true } } } } }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 95, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  const tree = libraryTable() as unknown as FakeNode;
  const piSwitch = findById(tree, 'enable-skills-triage-pi-cli');
  const piAll = findById(tree, 'line-all-skills-triage-pi-cli');
  const openCodeAll = findById(tree, 'line-all-skills-triage-opencode-cli');
  const copilotAll = findById(tree, 'line-all-skills-triage-copilot-cli');
  const sharedCard = textOf(findById(tree, 'shared-skills-triage-card'));
  assert.ok(piSwitch, 'Pi keeps its ordinary item switch');
  assert.equal(textOf(piAll), 'Add more…', 'unticked Pi offers whole placement beside its switch');
  assert.equal(piAll?.attrs.title, 'Review all compatible items from kit for Pi.');
  assert.deepEqual([openCodeAll?.attrs['aria-checked'], !!openCodeAll && 'disabled' in openCodeAll.attrs, openCodeAll && textOf(openCodeAll)], ['mixed', true, ''], 'OpenCode’s box, some of kit’s items there, stays as its page has it, read-only, with no verb');
  assert.equal(copilotAll?.attrs['aria-haspopup'], 'dialog', 'a blocked native install offers compatible items only after review');
  assert.ok(sharedCard.includes('a copy put in alone follows kit’s updates'), `In each tool card explains update following once: ${sharedCard}`);
  assert.equal(findNode(tree, el => el.classList.contains('plugin-strip')), undefined, 'no strip: the row’s tag names the plugin');
  // Clicking Put kit’s eligible items here dispatches whole placement (no `only` argument).
  turnCalls.length = 0;
  confirmScope(piAll);
  for (let round = 0; round < 10 && !turnCalls.length; round++) await new Promise(done => setImmediate(done));
  assert.deepEqual(turnCalls[0]?.slice(0, 5), ['/market', 'kit', 'let-in', 'pi-cli', '/tool-page-unit']);
  assert.equal(turnCalls[0]?.[5], undefined, 'whole placement sends no `only` item');
  // Its click done (while it waits or runs, its box is off: lineBusy), on Copilot CLI's tab.
  await settled();
  noClicks();
  // On Copilot CLI's tab the same row's Pi line offers the whole placement as the Library's does (it writes Pi alone: marketplaces.ts
  // turn), beside Pi's own switch for the Library's item; nothing under the lines sends him to the Library.
  Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: 96 });
  findById(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, 'open-skills-triage')!.click();
  const tab = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
  const tabAll = findById(tab, 'line-all-skills-triage-pi-cli');
  assert.deepEqual([!!findById(tab, 'enable-skills-triage-pi-cli'), tabAll && textOf(tabAll), findNode(tab, el => (el.attrs.id ?? '').startsWith('library-place-'))],
    [true, 'Add more…', undefined]);
  turnCalls.length = 0;
  confirmScope(tabAll);
  for (let round = 0; round < 10 && !turnCalls.length; round++) await new Promise(done => setImmediate(done));
  assert.deepEqual([state.page, turnCalls[0]?.slice(0, 4), turnCalls[0]?.[5]], ['harnesses', ['/market', 'kit', 'let-in', 'pi-cli'], undefined], 'pressed on the tab, the whole placement into Pi, with no `only` item');
  pluginsView = null;
});

test('a tool that lacks a plugin installed in two tools from two marketplaces of one name offers no install or placement: which source it would take can’t be told; from one source, it offers them from that source', async () => {
  const kitIn = (tool: HarnessId, source: string): NonNullable<HomeView['pluginItems']>[number] => ({ tool, plugin: 'kit', source, marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] });
  const listing = (source: string) => ({ source, name: 'team', origins: ['central-knot'], sourceLabel: source, kind: 'folder', plugins: [{ name: 'kit', description: '' }], states: { kit: {} },
    switches: { kit: { entry: { id: `kit${source}`, source, marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli'] }, tools: { 'copilot-cli': { wanted: false, has: 'none', takes: true } } } } });
  const copilotLine = async (installs: HomeView['pluginItems'], visit: number) => {
    state.home = { ...makeFiveToolHome([], {}, installs), readId: visit } as HomeView;
    pluginsView = { home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
      marketplaces: [listing('/market-a'), listing('/market-b')] } as unknown as PluginsView;
    market.read.data = pluginsView;
    market.read.state = 'ready';
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit, outcome: undefined });
    openKind('skills');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-kit@team/triage')!.click();
    await new Promise(done => setImmediate(done));
    const tree = libraryTable() as unknown as FakeNode;
    const line = findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    return { why: wordIn(cellOf(line, 'whole'))?.[1], put: findById(tree, 'line-skills-kit@team/triage-copilot-cli'), install: findById(tree, 'line-all-skills-kit@team/triage-copilot-cli') };
  };
  try {
    const two = await copilotLine([kitIn('claude-cli', '/market-a'), kitIn('codex-cli', '/market-b')], 98);
    assert.deepEqual([two.why, two.put, two.install],
      ['Not installed in Copilot CLI. More than one marketplace here named “team” lists kit, so which one to install it from can’t be told here.', undefined, undefined]);
    const one = await copilotLine([kitIn('claude-cli', '/market-a'), kitIn('codex-cli', '/market-a')], 99);
    assert.deepEqual([one.why, !!one.put, textOf(one.install!), one.install!.attrs.title?.startsWith('Review installing the whole kit plugin in Copilot CLI.')], [undefined, true, 'Add more…', true]);
    turnCalls.length = 0;
    confirmScope(one.install);
    for (let round = 0; round < 10 && !turnCalls.length; round++) await settled();
    assert.deepEqual(turnCalls[0]?.slice(0, 4), ['/market-a', 'kit', 'let-in', 'copilot-cli']);
    retire('kit');
  } finally { pluginsView = null; }
});

test('W12: canonical Put all never adopts another same-named marketplace’s native install — resolves unique provenance or suppresses as ambiguous', async () => {
  const bInstall: HomeView['pluginItems'] = [{ tool: 'claude-cli', plugin: 'kit', source: '/market-b', marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'b-only', description: 'From B.', path: 'skills/b-only', keyName: 'b-only' }] }];
  const mkComps = (skillNames: string[]) => ({ skills: skillNames.length, skillNames, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] });
  const twoMarkets = (withProvenance: boolean) => ({
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [
      { source: '/market-a', name: 'team', origins: ['central-knot'], sourceLabel: 'team A', kind: 'folder',
        plugins: [{ name: 'kit', description: '', components: mkComps(['triage', 'a-extra']) }],
        states: { kit: {} },
        switches: { kit: { entry: { id: 'kit-a', source: '/market-a', marketName: 'team', plugin: 'kit', on: true, except: ['pi-cli', 'opencode-cli'] },
          tools: { 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } } } },
        ...(withProvenance ? { items: { kit: { lines: [{ kind: 'skill', key: 'triage', name: 'triage', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli'] }], on: {}, of: { 'pi-cli': 2 } } } } : {}) },
      { source: '/market-b', name: 'team', origins: ['central-knot'], sourceLabel: 'team B', kind: 'folder',
        plugins: [{ name: 'kit', description: '', components: mkComps(['b-only', 'b-extra']) }],
        states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
        switches: { kit: { entry: { id: 'kit-b', source: '/market-b', marketName: 'team', plugin: 'kit', on: true, except: ['pi-cli', 'opencode-cli'] },
          tools: { 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } } } },
        ...(withProvenance ? { items: { kit: { lines: [{ kind: 'skill', key: 'triage', name: 'triage', state: 'not-brought', why: 'another source has it' }], on: {}, of: { 'pi-cli': 2 } } } } : {}) },
    ],
  }) as unknown as PluginsView;

  // 1) Without provenance lines proving A: ambiguous across both `team` marketplaces -> Put all is suppressed, NEVER targets /market-b!
  state.home = triagePutInCopilot(bInstall, 96);
  pluginsView = twoMarkets(false);
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 96, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'line-all-skills-triage-pi-cli'), undefined, 'ambiguous same-named marketplaces suppress canonical Put all rather than targeting B’s native install');
  Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: 96 });
  findById(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, 'open-skills-triage')!.click();
  assert.equal(findById(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, 'line-all-skills-triage-pi-cli'), undefined, 'on a tool’s tab the same: no Put all where it can’t be told which marketplace’s');

  // 2) With provenance lines proving A owns canonical skills-triage: Put all targets /market-a, NEVER /market-b!
  state.home = triagePutInCopilot(bInstall, 97);
  pluginsView = twoMarkets(true);
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 97, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  const piAll = findById(libraryTable() as unknown as FakeNode, 'line-all-skills-triage-pi-cli');
  assert.equal(textOf(piAll), 'Add more…', 'proven marketplace A enables canonical Put items');
  turnCalls.length = 0;
  confirmScope(piAll);
  for (let round = 0; round < 10 && !turnCalls.length; round++) await new Promise(done => setImmediate(done));
  assert.deepEqual(turnCalls[0]?.slice(0, 5), ['/market-a', 'kit', 'let-in', 'pi-cli', '/tool-page-unit'], 'dispatches to proven marketplace A, never B');

  // 3) Marketplace A stops listing `kit` while same-named B remains listed & natively installed, canonical row has persisted source `kit-a` -> suppressed, NEVER targets /market-b!
  const fromA = triagePutInCopilot(bInstall, 98);
  fromA.skills.library.triage!.source = 'kit-a';
  state.home = fromA;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [
      { source: '/market-a', name: 'team', origins: ['central-knot'], sourceLabel: 'team A', kind: 'folder', plugins: [], states: {}, switches: {} },
      { source: '/market-b', name: 'team', origins: ['central-knot'], sourceLabel: 'team B', kind: 'folder',
        plugins: [{ name: 'kit', description: '', components: mkComps(['b-only', 'b-extra']) }],
        states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
        switches: { kit: { entry: { id: 'kit-b', source: '/market-b', marketName: 'team', plugin: 'kit', on: true, except: ['pi-cli', 'opencode-cli'] },
          tools: { 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } } } } },
    ],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 98, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'line-all-skills-triage-pi-cli'), undefined, 'A dropping kit never falls back to same-named B');

  // 4) Even if A is removed from marketplaces leaving only B (id `kit-b`), persisted source `kit-a` mismatch still suppresses B!
  const fromAOnlyB = triagePutInCopilot(bInstall, 99);
  fromAOnlyB.skills.library.triage!.source = 'kit-a';
  state.home = fromAOnlyB;
  pluginsView = { ...(pluginsView as unknown as Record<string, unknown>), marketplaces: [pluginsView.marketplaces[1]!] } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 99, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'line-all-skills-triage-pi-cli'), undefined, 'source record mismatch suppresses sole remaining B');
  pluginsView = null;
});

test('Choosing between found skill copies does not turn on a matching whole plugin or change its siblings', async () => {
  await withReleaseHelper(async () => {
    const name = 'release-notes';
    releaseHelper({ claudeOff: true, skills: [makeFact(name, {
      copies: { 'copilot-cli': makeCopy(name, 'h1'), 'codex-cli': makeCopy(name, 'h2') },
      plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', name, off: true } },
      takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } },
    })] });
    const tree = await openedIn('skills-release-notes');
    assert.equal(findById(tree, 'add-all-skills-release-notes'), undefined);
    sentToMain.skills.length = 0;
    nextRefresh = async () => state.home!;
    press(findById(tree, 'use-skills-release-notes-copilot-cli'));
    await settled();
    assert.equal(sentToMain.skills[0]?.[0]?.use, 'copilot-cli');
    assert.deepEqual([sentToMain.plugins, turnCalls], [[], []]);
  });
});

test('W12: rendered canonical row detects independent local v2-only skill conflicts via offered skillNames while ignoring stale v1 names', async () => {
  const v1Install: HomeView['pluginItems'] = [{ tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [
      { kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' },
      { kind: 'skill', name: 'old', description: 'Old v1 skill.', path: 'skills/old', keyName: 'old' },
    ] }];
  const v2Market = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [{ name: 'kit', description: '', components: { skills: 2, skillNames: ['triage', 'new'], commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
      switches: { kit: { entry: { id: 'kit-id', source: '/market', marketName: 'team', plugin: 'kit', on: true, except: ['pi-cli', 'opencode-cli'] },
        tools: { 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } } } } }],
  } as unknown as PluginsView;
  const makeV2Home = (extraPiSkill: string, readId: number) => {
    const others: HarnessId[] = ['codex-cli', 'pi-cli', 'opencode-cli'];
    const triageFact = makeFact('triage', { on: true, except: others,
      copies: { 'copilot-cli': makeCopy('triage'), 'pi-cli': makeCopy('triage', 'h-pi-own-triage') },
      fromSource: { link: pluginLink('kit', 'team') },
      plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team', name: 'triage' } },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: ['pi-cli'] } });
    const localExtra = makeFact(extraPiSkill, { on: false, copies: { 'pi-cli': makeCopy(extraPiSkill) } });
    return { ...makeFiveToolHome([triageFact, localExtra], {
      triage: { ...makeItem('triage', true, [...others, 'claude-cli']), applied: { 'copilot-cli': 'h-triage' } },
    }, v1Install), readId } as HomeView;
  };

  // 1) Pi has independent local copies of `triage` and v2-offered `new` -> ALL v2 skills conflict -> Put all is suppressed!
  state.home = makeV2Home('new', 100);
  pluginsView = v2Market;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 100, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  assert.equal(findById(libraryTable() as unknown as FakeNode, 'line-all-skills-triage-pi-cli'), undefined, 'all offered v2 skills clashing locally in Pi suppresses Put all');

  // 2) Pi has independent local copies of `triage` and stale v1 `old` -> v2 `new` can still go in -> Put all stays available!
  state.home = makeV2Home('old', 101);
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 101, outcome: undefined });
  openKind('skills');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
  await new Promise(done => setImmediate(done));
  const tree = libraryTable() as unknown as FakeNode;
  const more = findById(tree, 'line-all-skills-triage-pi-cli');
  assert.equal(textOf(more), 'Add more…', 'the other v2 skill can still be placed');
  const review = openScope(more);
  assert.equal(findById(review, 'scope-only-skills-triage-pi-cli'), undefined, 'the review cannot replace a personal copy');
  press(findById(review, 'scope-cancel-skills-triage-pi-cli'));
  assert.equal(!!findById(tree, 'enable-skills-triage-pi-cli')?.disabled, true, 'the direct placement cannot replace it either');
  pluginsView = null;
});

test('W12: unused-row hover keeps source plugin and overlap plugin distinct across overlap-only, source-only, and mixed rows', () => {
  const mkItem = (key: string) => ({ key, name: key, on: true, hash: `h-${key}`, versions: [{ hash: `h-${key}`, at: OLD_AT, from: { how: 'found' as const, harness: 'claude-cli' as const } }], except: [], applied: { 'claude-cli': `h-${key}` }, own: {} });
  const overlapOnly = makeFact('overlap-only', { on: true, copies: { 'claude-cli': makeCopy('overlap-only') }, plugin: { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'team' } } });
  const multiOverlap = makeFact('multi-overlap', { on: true, copies: { 'claude-cli': makeCopy('multi-overlap') }, plugin: { 'claude-cli': { plugin: 'doc-kit', marketplace: 'team' }, 'copilot-cli': { plugin: 'other', marketplace: 'team' } } });
  const sourceOnly = makeFact('source-only', { on: true, copies: { 'claude-cli': makeCopy('source-only') }, fromSource: { link: 'plugin:original@team' } });
  const mixed = makeFact('mixed-row', { on: true, copies: { 'claude-cli': makeCopy('mixed-row') }, fromSource: { link: 'plugin:original@team' }, plugin: { 'copilot-cli': { plugin: 'other', marketplace: 'team' } } });
  const mixedOwn = makeFact('mixed-own', { on: true, copies: { 'claude-cli': makeCopy('mixed-own') }, fromSource: { link: 'plugin:original@team' }, plugin: { 'claude-cli': { plugin: 'original', marketplace: 'team' }, 'copilot-cli': { plugin: 'other', marketplace: 'team' } } });
  const plain = makeFact('plain-old', { on: true, copies: { 'claude-cli': makeCopy('plain-old') } });
  const home = makeFiveToolHome([overlapOnly, multiOverlap, sourceOnly, mixed, mixedOwn, plain], {
    'overlap-only': mkItem('overlap-only'), 'multi-overlap': mkItem('multi-overlap'), 'source-only': mkItem('source-only'), 'mixed-row': mkItem('mixed-row'), 'mixed-own': mkItem('mixed-own'), 'plain-old': mkItem('plain-old'),
  });
  const prevUsage = app.usage;
  let currentTree: FakeNode | undefined;
  setRenderer(() => { currentTree = libraryTable() as unknown as FakeNode; });
  app.home = home;
  app.usage = { state: 'ready', gen: 1, data: { at: '2026-11-28T08:44:00.000Z', tools: [{ tool: 'claude-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] }] } };
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 98 });
  openKind('skills');
  try {
    currentTree = libraryTable() as unknown as FakeNode;
    findById(currentTree, 'library-filter')!.click();
    findById(currentTree!, 'chip-unused')!.click();
    const skipCell = (key: string) => {
      const row = findAll(currentTree!, el => el.attrs['data-key'] === `skills-${key}`)[0]!;
      return findNode(row, el => el.classList.contains('ov-used-skip'))!;
    };
    const skipText = (key: string) => textOf(findNode(skipCell(key), el => el.classList.contains('ov-used-skip-text')));
    assert.equal(skipText('overlap-only'), 'Also in doc-kit');
    assert.ok(skipCell('overlap-only').attrs.title?.includes('Also in doc-kit in Copilot CLI. Review it on its own row.'), skipCell('overlap-only').attrs.title);
    assert.equal(skipText('multi-overlap'), 'Also in a plugin');
    assert.equal(skipText('source-only'), 'From a plugin');
    assert.ok(skipCell('source-only').attrs.title?.includes('From original. Review it on its own row.'), skipCell('source-only').attrs.title);
    assert.equal(skipText('mixed-row'), 'From a plugin');
    assert.ok(skipCell('mixed-row').attrs.title?.includes('From original. Also in other in Copilot CLI. Review it on its own row.'), skipCell('mixed-row').attrs.title);
    assert.equal(skipText('mixed-own'), 'From a plugin');
    assert.ok(skipCell('mixed-own').attrs.title?.includes('From original in Claude Code. Also in other in Copilot CLI. Review it on its own row.'), skipCell('mixed-own').attrs.title);
  } finally {
    app.usage = prevUsage;
    setRenderer(() => {});
  }
});

test('W13: libraryHarnessSwitch hides contradictory Off switch for observed OpenCode reader, keeps disabled/own-copy switches, and Claude Skills Off row shows readBy hint', async () => {
  const { toolSwitch } = await import('../src/libraryrow.ts');
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const claudeOnlyExcept: HarnessId[] = ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const benchFact = makeFact('bench-runner', {
    on: true, except: claudeOnlyExcept, copies: { 'claude-cli': makeCopy('bench-runner') },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'bench-runner', name: 'bench-runner', skillFile: '/home/.claude/skills/bench-runner/SKILL.md', switchedOff: false, in: 'claude-cli' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const disabledReader = makeFact('disabled-reader', {
    on: true, except: claudeOnlyExcept, copies: { 'claude-cli': makeCopy('disabled-reader') },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': { folder: 'disabled-reader', name: 'disabled-reader', skillFile: '/home/.claude/skills/disabled-reader/SKILL.md', switchedOff: true, in: 'claude-cli' } },
    switchedOff: ['opencode-cli'],
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const offWithReader = makeFact('off-shared', { on: false, readBy: { 'claude-cli': ['opencode-cli'] } });
  const offNoReader = makeFact('off-plain', { on: false });
  const offPlugin = makeFact('off-plugin', { on: false, readBy: { 'claude-cli': ['opencode-cli'] }, fromSource: { link: pluginLink('kit', 'team') } });
  const benchItem: LibraryItem = { ...makeItem('bench-runner', true, claudeOnlyExcept), applied: { 'claude-cli': 'h-bench-runner' } };
  const disItem: LibraryItem = { ...makeItem('disabled-reader', true, claudeOnlyExcept), applied: { 'claude-cli': 'h-disabled-reader' } };
  const baseHome = makeFiveToolHome([benchFact, disabledReader, offWithReader, offNoReader, offPlugin], {
    'bench-runner': benchItem, 'disabled-reader': disItem, 'off-shared': makeItem('off-shared', false),
    'off-plain': makeItem('off-plain', false), 'off-plugin': makeItem('off-plugin', false),
  });
  state.home = { ...baseHome, sync: { ...baseHome.sync, managed: six }, skills: { ...baseHome.skills, tools: six, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 110, outcome: undefined });
  openKind('skills');

  // toolSwitch itself is preserved unchanged.
  assert.equal(toolSwitch({ ...benchFact, hashes: { 'claude-cli': 'h-bench-runner' } }, benchItem, 'opencode-cli'), 'switch');

  // Closed bench-runner shows "On in Claude Code · also read by OpenCode"; opened, it drops the routine place tag (the tool lines show both), OpenCode has no switch and no duplicate "Another way" state word (line already says Reads Claude Code's copy).
  const closedTree = libraryTable() as unknown as FakeNode;
  const closedBench = findAll(closedTree, el => el.attrs['data-key'] === 'skills-bench-runner')[0]!;
  assert.equal(textOf(findNode(closedBench, el => el.classList.contains('row-tag'))), 'On in Claude Code · also read by OpenCode');
  findById(closedTree, 'open-skills-bench-runner')!.click();
  const openTree = libraryTable() as unknown as FakeNode;
  const benchRow = findAll(openTree, el => el.attrs['data-key'] === 'skills-bench-runner')[0]!;
  assert.equal(findNode(benchRow, el => el.classList.contains('row-tag')), undefined);
  assert.equal(findById(openTree, 'enable-skills-bench-runner-opencode-cli'), undefined, 'no contradictory Off switch for observed OpenCode reader');
  const openCodeTool = findAll(openTree, el => el.classList.contains('details-tool'))
    .find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'OpenCode')!;
  assert.equal(findNode(openCodeTool, el => el.classList.contains('tool-switch-word-own')), undefined, 'opened row omits duplicate Another way state word');
  assert.ok(findById(openTree, 'enable-skills-bench-runner-claude-cli'), 'Claude Code keeps its On switch');
  assert.ok(findById(openTree, 'enable-skills-bench-runner-copilot-cli'), 'other kept-out tools keep their Off switches');

  // Open disabled-reader: readsFrom coexists with switchedOff -> OpenCode still keeps its Off switch (no false Another way).
  findById(openTree, 'open-skills-disabled-reader')!.click();
  const disTree = libraryTable() as unknown as FakeNode;
  assert.ok(findById(disTree, 'enable-skills-disabled-reader-opencode-cli'), 'disabled reader keeps its switch');

  // Claude Code Skills tab Off rows move the qualified OpenCode hint into the Off (?) card, keep per-row tags clean, and clear it when no eligible row remains.
  Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 111 });
  const claudeTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const sharedRow = findAll(claudeTab, el => el.attrs['data-key'] === 'skills-off-shared')[0]!;
  const plainRow = findAll(claudeTab, el => el.attrs['data-key'] === 'skills-off-plain')[0]!;
  const plugRow = findAll(claudeTab, el => el.attrs['data-key'] === 'skills-off-plugin')[0]!;
  const offHead = findAll(claudeTab, el => el.dataset.section === 'off')[0]!;
  const offCardEl = findById(offHead, 'section-off-info-card')!;
  const offReaderEl = findNode(offHead, el => el.classList.contains('ov-section-reader-note'))!;
  assert.ok(offReaderEl, 'Off heading shows OpenCode reader note once');
  assert.match(textOf(offReaderEl), /If on, OpenCode reads some of them too/);
  assert.ok(textOf(offCardEl).includes('If on, OpenCode reads some of them too.'), textOf(offCardEl));
  assert.deepEqual(findAll(sharedRow, el => el.classList.contains('row-tag')).map(textOf), [], 'collapsed Off row omits repeated OpenCode tag');
  assert.deepEqual(findAll(plainRow, el => el.classList.contains('row-tag')).map(textOf), []);
  assert.deepEqual(findAll(plugRow, el => el.classList.contains('row-tag')).map(textOf), ['from the plugin kit']);

  // Queued turn-on on Claude Code's tab hides the Off card forecast immediately while the only eligible click is pending.
  let releaseClick!: () => void;
  sentToMain.held = new Promise<void>(resolve => { releaseClick = resolve; });
  try {
    findById(claudeTab, 'switch-skills-off-shared')!.click();
    const pendingTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.equal(textOf(findById(pendingTab, 'section-off-info-card')!).includes('OpenCode reads'), false, 'queued On hides Off card forecast');
  } finally {
    drop(() => true);
    endRun();
    releaseClick();
    sentToMain.held = undefined;
  }

  // Disabled switch (preview-only / unwritable home) also omits the Off card forecast.
  const writableHome = state.home!;
  state.home = { ...writableHome, sync: { ...writableHome.sync, access: { allowed: false, reason: 'Preview only.' } } } as HomeView;
  try {
    const roTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.equal(findById(roTab, 'switch-skills-off-shared')!.hasAttribute('disabled'), true, 'tab switch is disabled');
    assert.equal(textOf(findById(roTab, 'section-off-info-card')!).includes('OpenCode reads'), false, 'disabled switch hides Off card forecast');
  } finally {
    state.home = writableHome;
  }
});

test('W13: catalogRow shows full-width wrapping destination scope (actionable, zero-target Add, and unavailable reasons); its button alone in the action cell, its name the one way to the plugin’s page', async () => {
  installFiveToolFixture();
  const home = app.home!;
  (home as { readId?: number }).readId = 112;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 112, outcome: undefined, busy: undefined });
  openKind('all');

  const hitId = 'catalog:["/market","audit-kit","skill","skills/audit-check/SKILL.md"]';
  const hit = {
    id: hitId, kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'audit-check', description: 'Audit skill.', plugin: 'audit-kit', marketName: 'team-tools', source: '/market' },
  };
  let mockView: PluginsView = {
    home: home.home, tools: ['claude-cli', 'codex-cli', 'pi-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: '/market', origins: ['central-knot'], name: 'team-tools', kind: 'folder', sourceLabel: 'team-tools',
      plugins: [{ name: 'audit-kit', description: 'Audit kit.', components: { skills: 1, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { 'audit-kit': {} },
      switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true } } } },
    }],
  };
  nextSearch = async () => ({ ready: true, home: home.home, rows: [hit] });
  nextPlugins = async () => mockView;
  setRenderer(() => { libraryTable(); });

  try {
    const initial = libraryTable() as unknown as FakeNode;
    const findEl = findById(initial, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'audit-check';
    findEl.oninput?.({ target: findEl });
    await new Promise(resolve => setTimeout(resolve, 25));

    const tree = libraryTable() as unknown as FakeNode;
    const row = findAll(tree, el => el.classList.contains('ov-catalog-row'))[0]!;
    const installBtn = findNode(row, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    const nameLink = (of: FakeNode) => findNode(of, el => el.classList.contains('ov-name-text'))!;
    assert.equal(findNode(row, el => el.classList.contains('ov-catalog-scope')), undefined, 'enabled Install omits visible .ov-catalog-scope');
    assert.equal(installBtn.attrs.title, 'Installs audit-kit (1 skill and hooks) in Claude Code and Codex; puts its eligible items in Pi. Undo reverses it.');
    assert.equal(installBtn.attrs['aria-description'], installBtn.attrs.title);
    assert.deepEqual([textOf(installBtn), installBtn.attrs['aria-label']], ['Set up audit-kit in 3 tools', 'Set up audit-kit in 3 tools, from team-tools'], 'installed in two tools and its items put in Pi: Set up, the hover naming which');
    assert.equal(findNode(row, el => (el.attrs.id ?? '').startsWith('catalog-open-')), undefined, 'no second way to the plugin’s page');
    assert.deepEqual(findNode(row, el => el.classList.contains('ov-catalog-action'))!.children, [installBtn], 'the action cell holds the button alone');
    // The skill's name is the way to its plugin's page, and its description says where it goes, marketplace and all.
    assert.equal(textOf(nameLink(row)), 'audit-check');
    assert.deepEqual([nameLink(row).attrs.title, nameLink(row).attrs['aria-description']], Array(2).fill('Open the plugin audit-kit from team-tools in Plugin marketplaces'));

    // Clicking the name navigates to exact marketplace source and plugin on Plugins page.
    nameLink(row).click();
    assert.equal(app.page, 'plugins');
    assert.equal(market.nav?.source, '/market');
    assert.equal(market.nav?.plugin, 'audit-kit');

    // Unavailable plan (read-only home): scope shows plan.reason while Open stays enabled.
    app.page = 'library';
    (home as { readId?: number }).readId = 113;
    mockView = { ...mockView, canWrite: false, reason: 'This home is preview only.' };
    libraryTable();
    await new Promise(resolve => setTimeout(resolve, 25));
    const roRow = findAll(libraryTable() as unknown as FakeNode, el => el.classList.contains('ov-catalog-row'))[0]!;
    assert.equal(textOf(findNode(roRow, el => el.classList.contains('ov-catalog-scope'))), 'This home is preview only.');
    assert.equal('disabled' in nameLink(roRow).attrs, false, 'the name stays a way to the plugin’s page independently of Install eligibility');

    // Zero-target Library-only Add preview: keeps actual Add preview on button hover/accessible description and omits .ov-catalog-scope.
    (home as { readId?: number }).readId = 114;
    mockView = {
      ...mockView, canWrite: true, reason: undefined, tools: ['claude-cli'],
      marketplaces: [{
        ...mockView.marketplaces[0]!,
        states: { 'audit-kit': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/audit-kit', version: '1.0.0' } } },
        switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } } },
      }],
    };
    libraryTable();
    await new Promise(resolve => setTimeout(resolve, 25));
    const addRow = findAll(libraryTable() as unknown as FakeNode, el => el.classList.contains('ov-catalog-row'))[0]!;
    assert.equal(findNode(addRow, el => el.classList.contains('ov-catalog-scope')), undefined);
    const addBtn = findNode(addRow, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.equal(addBtn.attrs.title, 'Add audit-kit to Central Knot (already in Claude Code). Undo reverses it.');
    assert.equal(addBtn.attrs['aria-description'], addBtn.attrs.title);
    assert.deepEqual([textOf(addBtn), addBtn.attrs['aria-label']], ['Add audit-kit to Central Knot', 'Add audit-kit to Central Knot, from team-tools'], 'a plugin already in its one tool is added, not installed');

    // An installed copy that is off in its one tool: the click turns it on there.
    (home as { readId?: number }).readId = 115;
    mockView = { ...mockView, marketplaces: [{ ...mockView.marketplaces[0]!,
      states: { 'audit-kit': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/audit-kit', version: '1.0.0', off: true } } } }] };
    libraryTable();
    await new Promise(resolve => setTimeout(resolve, 25));
    const onBtn = findNode(findAll(libraryTable() as unknown as FakeNode, el => el.classList.contains('ov-catalog-row'))[0]!, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.deepEqual([textOf(onBtn), onBtn.attrs['aria-label'], onBtn.attrs.title], ['Turn audit-kit on in Claude Code', 'Turn audit-kit on in Claude Code, from team-tools', 'Turns audit-kit (1 skill and hooks) on in Claude Code. Undo reverses it.']);

    // Stale source-A hit when only same-named source-B still lists audit-kit: its name preserves exact source A without falling back to B.
    (home as { readId?: number }).readId = 1141;
    mockView = {
      ...mockView, canWrite: true, reason: undefined, tools: ['claude-cli'],
      marketplaces: [{
        ...mockView.marketplaces[0]!, source: '/market-b', name: 'team-tools',
        states: { 'audit-kit': {} },
        switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } },
      }],
    };
    libraryTable();
    await new Promise(resolve => setTimeout(resolve, 25));
    const staleRow = findAll(libraryTable() as unknown as FakeNode, el => el.classList.contains('ov-catalog-row'))[0]!;
    assert.equal(textOf(findNode(staleRow, el => el.classList.contains('ov-catalog-scope'))), 'It is no longer listed here.');
    nameLink(staleRow).click();
    assert.equal(app.page, 'plugins');
    assert.equal(market.nav.source, '/market', 'preserves stale hit source A directly');
    assert.equal(market.nav.marketName, undefined, 'does not attach marketName fallback to same-named source B');
    assert.equal(market.nav.plugin, 'audit-kit');
  } finally {
    setRenderer(() => {});
    nextSearch = undefined;
    nextPlugins = undefined;
  }
});

test('W13: Library installed Claude Code skill line shows Uninstall plugin… and gates placement promise on current marketplace view, exact offered-item key/readability, and enabled arm / open confirm', async () => {
  const mkDetail = (offeredItems: OfferedPart[], opts: { offered?: boolean; problem?: string } = {}): PluginDetail => ({
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
    offered: opts.offered ?? true, ...(opts.problem ? { problem: opts.problem } : {}), offeredItems,
  });
  const mkView = (opts: { gone?: boolean; source?: string; stale?: boolean; problem?: string } = {}): PluginsView => ({
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: opts.source ?? '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      ...(opts.stale ? { stale: true } : {}), ...(opts.problem ? { problem: opts.problem } : {}),
      plugins: [{
        name: 'release-helper', description: '', ...(opts.gone ? { gone: true } : {}),
        components: { skills: 2, skillNames: ['release-notes', 'changelog-check'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'release-helper': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/release-helper', version: '0.4.1' } } },
      switches: { 'release-helper': { entry: { on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } },
    }],
  });
  const mkInstall = (opts: { source?: string; keyName?: string } = {}) => [{
    tool: 'claude-cli' as HarnessId, plugin: 'release-helper', marketName: 'team', version: '0.4.1', listed: true, source: opts.source ?? '/market',
    items: [
      { kind: 'skill' as const, name: 'release-notes', ...(opts.keyName ? { keyName: opts.keyName } : {}), description: 'Drafts release notes.' },
      { kind: 'skill' as const, name: 'changelog-check', description: '' },
      { kind: 'agent' as const, name: 'release-reviewer', description: '' },
    ],
    hooks: [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 1 }],
  }, {
    tool: 'copilot-cli' as HarnessId, plugin: 'release-helper', marketName: 'team', version: '0.4.1', listed: true, source: opts.source ?? '/market',
    items: [{ kind: 'skill' as const, name: 'release-notes', ...(opts.keyName ? { keyName: opts.keyName } : {}), description: 'Drafts release notes.' }],
  }];
  let detailNow: PluginDetail | null = mkDetail([
    { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
  ]);
  nextPluginDetail = async () => detailNow;
  const rowKey = 'release-helper@team/release-notes';
  const flush = async () => { await new Promise(done => setImmediate(done)); await new Promise(done => setImmediate(done)); };
  const claudeLineOf = (tree: FakeNode) => findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(el).includes('Claude Code'))!;

  state.home = { ...makeFiveToolHome([], {}, mkInstall()), readId: 115 } as HomeView;
  pluginsView = mkView();
  market.details.clear();
  market.previous.clear();
  market.asking = undefined;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 115, outcome: undefined });
  openKind('skills');
  setRenderer(() => { libraryTable(); });

  try {
    findById(libraryTable() as unknown as FakeNode, `open-skills-${rowKey}`)!.click();
    await flush();
    const tree = libraryTable() as unknown as FakeNode;
    const uninstallBtn = findById(tree, `uninstall-skills-${rowKey}-claude-cli`)!;
    const claudeLineText = (tree: FakeNode) => textOf(findNode(claudeLineOf(tree)!, n => n.classList.contains('details-tool-line')));
    assert.deepEqual([textOf(uninstallBtn), uninstallBtn.attrs['aria-label']], ['Uninstall…', 'Uninstall release-helper from Claude Code…']);
    // Nothing more on the line; its This skill cell's With plugin card says how to have it here alone; Uninstall…'s hover too.
    assert.equal(claudeLineText(tree), '');
    assert.deepEqual(wordIn(cellOf(claudeLineOf(tree)!, 'item')), ['With plugin', 'On in Claude Code with release-helper. Claude Code has no switch for a single skill of a plugin, so release-notes turns off with the whole plugin. Review the other items first. To have it here alone: Uninstall…, then this switch puts it in alone.']);
    assert.equal(uninstallBtn.attrs.title, 'Uninstall release-helper from Claude Code… Claude Code loads plugins whole: uninstall it to place just this skill here.');
    assert.equal(uninstallBtn.attrs['aria-description'], 'Claude Code loads plugins whole: uninstall it to place just this skill here.');

    // Equivalent source spelling recognized via market.view per-tool installation state still offers the placement promise on Uninstall hover.
    state.home = { ...makeFiveToolHome([], {}, mkInstall({ source: 'https://github.com/Acme/Tools.git' })), readId: 1151 } as HomeView;
    pluginsView = mkView({ source: 'acme/tools' });
    market.details.clear();
    libraryTable();
    await flush();
    assert.equal(findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'],
      'Claude Code loads plugins whole: uninstall it to place just this skill here.');

    // Restore standard source for remaining gates.
    state.home = { ...makeFiveToolHome([], {}, mkInstall()), readId: 1152 } as HomeView;
    pluginsView = mkView();
    market.details.clear();
    libraryTable();
    await flush();

    // When Uninstall confirmation is open and its fresh detail read completes, the line stays concise and confirmation wording stays untouched.
    findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)!.click();
    await flush();
    const askTree = libraryTable() as unknown as FakeNode;
    assert.equal(claudeLineText(askTree), '');
    assert.equal(textOf(findById(askTree, `uninstall-skills-${rowKey}-claude-cli-confirm`)), 'Uninstall from Claude Code');
    market.asking = undefined;

    // Select mode disables the arm -> placement promise is omitted from Uninstall hover.
    startSelecting();
    const selTitle = findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'] ?? '';
    assert.equal(selTitle, 'Claude Code loads plugins whole.');
    stopSelecting();

    // Failed marketplace refresh (cached positive market.read.data and cached offeredItems still present) -> placement promise omitted.
    market.read.state = 'failed';
    const failedTitle = findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'] ?? '';
    assert.equal(failedTitle, 'Claude Code loads plugins whole.', 'failed refresh must not reuse cached positive listing data');

    // Refresh in progress -> placement promise omitted.
    market.read.state = 'reading';
    const readingTitle = findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'] ?? '';
    assert.equal(readingTitle, 'Claude Code loads plugins whole.', 'in-flight refresh must not reuse cached positive listing data');
    market.read.state = 'ready';

    // Dropped plugin (gone: true) -> Uninstall release-helper… still shown, but placement promise omitted.
    pluginsView = mkView({ gone: true });
    market.read.data = pluginsView;
    const goneTree = libraryTable() as unknown as FakeNode;
    const goneUninstall = findById(goneTree, `uninstall-skills-${rowKey}-claude-cli`)!;
    assert.equal(textOf(goneUninstall), 'Uninstall…');
    assert.equal(goneUninstall.attrs['aria-description'], 'Claude Code loads plugins whole.');
    pluginsView = mkView();
    market.read.data = pluginsView;

    // Unreadable offered item (e.g., unreadable companion file) -> placement promise omitted even when components.skillNames still names it.
    detailNow = mkDetail([{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes', unreadable: 'Companion file unreadable' }]);
    market.details.clear();
    libraryTable();
    await flush();
    assert.equal(findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'], 'Claude Code loads plugins whole.');

    // Moved folder key with unchanged frontmatter display name: installed key 'old-folder' vs marketplace 'new-folder' -> placement promise omitted.
    state.home = { ...makeFiveToolHome([], {}, mkInstall({ keyName: 'old-folder' })), readId: 1153 } as HomeView;
    detailNow = mkDetail([{ kind: 'skill', path: 'skills/new-folder', key: 'new-folder', name: 'release-notes' }]);
    market.details.clear();
    libraryTable();
    await flush();
    libraryTable();
    await flush();
    assert.equal(findById(libraryTable() as unknown as FakeNode, `uninstall-skills-${rowKey}-claude-cli`)?.attrs['aria-description'],
      'Claude Code loads plugins whole.', 'moved folder key must not promise standalone placement');
  } finally {
    setRenderer(() => {});
    market.asking = undefined;
    market.details.clear();
    market.previous.clear();
    stopSelecting();
    pluginsView = null;
    nextPluginDetail = undefined;
  }
});

test('W13: Not in <Tool> heading has (?) card qualifying folder readers, and Choose… toggles copy question on differing rows while Add names its destination', () => {
  const plain = makeFact('local-notes', {
    copies: { 'copilot-cli': makeCopy('local-notes') },
    takeInAnswers: { click: { take: { harness: 'copilot-cli', hash: 'h-local-notes', at: Date.parse(OLD_AT) }, chosen: false }, rule: { take: { harness: 'copilot-cli', hash: 'h-local-notes', at: Date.parse(OLD_AT) }, chosen: false } },
  });
  const differing = makeFact('style-check', {
    copies: { 'claude-cli': makeCopy('style-check', 'h-a'), 'copilot-cli': makeCopy('style-check', 'h-b') },
    takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } },
  });
  const baseHome = makeFiveToolHome([plain, differing], {});
  state.home = { ...baseHome, skills: { ...baseHome.skills, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;

  // Codex Skills tab: Not in Codex (?) says "in Codex alone", style-check renders Choose… (.add-choose) with add-* ID and second-click close.
  Object.assign(state, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills', visit: 116 });
  let codexTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
  const codexCard = textOf(findById(codexTree, 'section-away-info-card'));
  assert.match(codexCard, /A switch turns an item on in Codex alone\./);
  assert.match(codexCard, /Add brings a found item into Central Knot and turns it on in each tool that can take it; Choose… lets you pick which differing copy to use\./);
  assert.equal(codexCard.includes('eligible managed tools'), false, 'Not in <Tool> card drops "eligible managed tools"');

  const chooseBtn = findById(codexTree, 'add-skills-style-check')!;
  const addBtn = findById(codexTree, 'add-skills-local-notes')!;
  assert.equal(textOf(chooseBtn), 'Choose…');
  assert.equal(chooseBtn.classList.contains('add-choose'), true);
  assert.equal(chooseBtn.attrs['aria-label'], 'Choose copy of style-check');
  assert.match(chooseBtn.attrs.title ?? '', /^Choose copy of style-check: its copies differ\. Click to choose which one Central Knot takes in\.$/);
  assert.equal(textOf(addBtn), 'Add to all');
  assert.equal(addBtn.classList.contains('add-choose'), false);

  // First click opens copy question; second click closes it.
  chooseBtn.click();
  codexTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
  assert.ok(findNode(codexTree, el => el.classList.contains('compare-block')), 'first click opens copy question');
  assert.match(findById(codexTree, 'add-skills-style-check')!.attrs.title ?? '', /Click to close the question\.$/);
  findById(codexTree, 'add-skills-style-check')!.click();
  codexTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
  assert.equal(findNode(codexTree, el => el.classList.contains('compare-block')), undefined, 'second click closes copy question');

  // Claude Code Skills tab qualifies OpenCode reading Claude Code's skills folder.
  Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 117 });
  const claudeTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const claudeCard = textOf(findById(claudeTree, 'section-away-info-card'));
  assert.match(claudeCard, /A switch turns an item on in Claude Code \(OpenCode also reads Claude Code’s skills folder\)\./);
});

test('Copilot CLI switched-off MCP row drops hand-edit note while keeping exact case-different Copilot copy spelling in Let Copilot CLI load it title and shared-plugin warning', () => {
  const docsFact = makeFact('docs', {
    name: 'docs',
    on: true,
    copies: {
      'claude-cli': { hash: 'h1', directory: '/home/.claude.json', rootLabel: '', folder: 'docs', lines: 0, modified: OLD_AT, summary: 'HTTP https://docs.example.test', writable: true },
      'copilot-cli': { hash: 'h1', directory: '/srv/custom-copilot/mcp-config.json', rootLabel: '', folder: 'Docs-API', lines: 0, modified: OLD_AT, summary: 'HTTP https://docs.example.test', writable: true },
    },
    switchedOff: ['copilot-cli'],
  });
  const sharedInstall: HomeView['pluginItems'] = [{
    tool: 'copilot-cli', plugin: 'api-kit', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'mcp', name: 'Docs-API', description: '' }],
  }];
  const base = makeFiveToolHome([], {}, sharedInstall);
  const snapshots = base.snapshots.map(snapshot => (snapshot.harness === 'copilot-cli' ? { ...snapshot, root: '/srv/custom-copilot' } : snapshot));
  state.home = {
    ...base,
    home: '/home',
    snapshots,
    mcp: { ...base.mcp, items: [docsFact], library: { docs: makeItem('docs', true, []) } },
  } as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'mcp', libraryView: 'list', visit: 118, outcome: undefined, wide: false });
  openKind('mcp');
  let tree = libraryTable() as unknown as FakeNode;
  findById(tree, 'open-mcp-docs')!.click();
  tree = libraryTable() as unknown as FakeNode;
  assert.equal(findById(tree, 'copilot-off-note-mcp-docs-copilot-cli'), undefined, 'hand-edit note is dropped when Let Copilot CLI load it is offered');
  assert.match(findById(tree, 'clear-switch-mcp-docs-copilot-cli')?.attrs.title ?? '', /Remove “Docs-API” from Copilot CLI’s disabledMcpServers list/);
  assert.equal(textOf(findById(tree, 'copilot-off-shared-mcp-docs-copilot-cli')),
    'Also enables “Docs-API” in Copilot CLI plugin api-kit (shared bare name).');
  assert.equal(findById(tree, 'copilot-off-shared-mcp-docs-claude-cli'), undefined, 'non-Copilot tools never get the Copilot note');
  // Non-switched-off Copilot MCP row renders no note.
  state.home = { ...state.home, mcp: { ...state.home.mcp, items: [{ ...docsFact, switchedOff: [] }] } } as HomeView;
  tree = libraryTable() as unknown as FakeNode;
  assert.equal(findById(tree, 'copilot-off-shared-mcp-docs-copilot-cli'), undefined);
});

test('after a placement, a plugin-linked row’s Pi line offers Put all items here beside its switch in the Library and on a tool’s tab, and its In each tool card says what the switch does once, whatever its lines show', () => {
  const link = pluginLink('release-helper', 'team');
  const piHome = makeFiveToolHome([
    makeFact('release-notes', {
      on: true,
      fromSource: { link },
      except: ['pi-cli', 'opencode-cli'],
      copies: { 'copilot-cli': makeCopy('release-notes') },
      readsFrom: { 'opencode-cli': 'claude-cli' },
      loads: { 'opencode-cli': { folder: 'release-notes', name: 'release-notes', skillFile: '/home/.claude/skills/release-notes/SKILL.md', in: 'claude-cli', switchedOff: false } },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy.' },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
    }),
  ], {
    'release-notes': { ...makeItem('release-notes', true, ['pi-cli', 'opencode-cli']), applied: { 'copilot-cli': 'h-release-notes' } },
  });
  pluginsView = {
    home: piHome.home,
    canWrite: true,
    tools: FIVE,
    clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
    desktopOnly: {},
    via: {},
    versions: {},
    suggested: [],
    marketplaces: [{
      name: 'team',
      source: '/market',
      origins: ['central-knot'],
      sourceLabel: 'team',
      kind: 'folder',
      plugins: [{ name: 'release-helper', description: '', version: '1.0.0', components: { skills: 2, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
      switches: { 'release-helper': {
        entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
        tools: { 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } },
      } },
    }],
  } as unknown as PluginsView;
  market.read = { state: 'ready', data: pluginsView, gen: 1 } as typeof market.read;
  state.home = piHome;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 119, outcome: undefined, wide: false });
  openKind('skills');
  try {
    let tree = libraryTable() as unknown as FakeNode;
    findById(tree, 'open-skills-release-notes')!.click();
    tree = libraryTable() as unknown as FakeNode;
    const lineFor = (label: string) => findAll(tree, el => el.classList.contains('details-tool'))
      .find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))) === label)!;
    const piLine = textOf(findNode(lineFor('Pi'), el => el.classList.contains('details-tool-line')));
    assert.equal(piLine.includes('Switch for this item only'), false, `tool line omits repeated Switch for this item only, got: ${piLine}`);
    assert.equal(textOf(findById(tree, 'line-all-skills-release-notes-pi-cli')), 'Add more…');
    const libraryCard = textOf(findById(tree, 'shared-skills-release-notes-card'));
    assert.ok(libraryCard.includes('This skill: the switch puts only release-notes in that tool or takes it out; a copy put in alone follows release-helper’s updates'), libraryCard);
    // On a tool's tab, Pi's line and the card as in the Library: the whole placement offered beside Pi's switch, which puts only this item.
    Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: 120 });
    findById(itemsTable('skills', 'copilot-cli') as unknown as FakeNode, 'open-skills-release-notes')!.click();
    const tabTree = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
    assert.deepEqual([textOf(findById(tabTree, 'line-all-skills-release-notes-pi-cli')!), textOf(findById(tabTree, 'shared-skills-release-notes-card'))], ['Add more…', libraryCard]);
    Object.assign(state, { page: 'library', visit: 121 });
    // Observed OpenCode reader stays clean.
    const ocLine = textOf(findNode(lineFor('OpenCode'), el => el.classList.contains('details-tool-line')));
    assert.equal(ocLine.includes('Switch for this item only'), false, `observed OpenCode reader stays clean, got: ${ocLine}`);
    // An own copy in Pi: the card says the same; it says what the column does, not what each line shows.
    const occupied = { ...piHome.skills.items[0]!, copies: { ...piHome.skills.items[0]!.copies, 'pi-cli': makeCopy('release-notes', 'h-own') }, plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: ['pi-cli'] } };
    state.home = { ...piHome, skills: { ...piHome.skills, items: [occupied] } } as HomeView;
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findById(tree, 'shared-skills-release-notes-card')), libraryCard);
  } finally {
    pluginsView = null;
    market.read.state = 'reading';
    market.read.data = undefined as unknown as typeof market.read.data;
  }
});

test('W14: Select toolbar forecast binds explicitly to Turn on / Turn off and handles agreeing vs differing outcomes', () => {
  const skills = ['alpha', 'bravo', 'charlie'].map(k => makeFact(k, { on: k !== 'charlie', copies: k !== 'charlie' ? { 'claude-cli': makeCopy(k) } : {} }));
  const lib = { alpha: makeItem('alpha', true, []), bravo: makeItem('bravo', true, []), charlie: makeItem('charlie', false, []) };
  const base = makeFiveToolHome(skills, lib);
  const withProfiles = (profiles: HomeView['profiles']): HomeView => ({ ...base, profiles });
  state.home = withProfiles({
    last: 'p-everyday',
    profiles: [{ id: 'p-everyday', name: 'Everyday', items: ['skill:alpha', 'skill:bravo'], switchesPluginItems: false }],
  });
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 120, outcome: undefined });
  openKind('skills');
  startSelecting();
  const focusForecast = (tree: FakeNode, id: string) => {
    const node = findById(tree, id) as FakeNode & { onfocus?: (event: unknown) => void };
    node.onfocus?.({ currentTarget: node });
    return [node.attrs['aria-description'] ?? '', node.attrs.title ?? ''];
  };
  try {
    // 1. Only On row ticked -> no visible #select-profile; focus/hover on Turn off carries forecast.
    let tree = libraryTable() as unknown as FakeNode;
    findById(tree, 'tick-skills-alpha')!.click();
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, 'select-profile'), undefined);
    assert.deepEqual(focusForecast(tree, 'select-turn-off'), ['The status bar will say Everyday · changed.', 'The status bar will say Everyday · changed.']);
    // 2. Both On and Off rows ticked -> each button carries its own forecast on focus.
    findById(tree, 'tick-skills-charlie')!.click();
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, 'select-profile'), undefined);
    assert.deepEqual(focusForecast(tree, 'select-turn-on'), ['The status bar will say Everyday · changed.', 'The status bar will say Everyday · changed.']);
    assert.deepEqual(focusForecast(tree, 'select-turn-off'), ['The status bar will say Everyday · changed.', 'The status bar will say Everyday · changed.']);
    // 3. Turn on vs Turn off lead to different profile outcomes -> each control reports its own.
    state.home = withProfiles({
      profiles: [
        { id: 'p-1', name: 'Everyday', items: ['skill:alpha', 'skill:bravo'], switchesPluginItems: false },
        { id: 'p-2', name: 'All-off', items: ['skill:alpha', 'skill:bravo'], switchesPluginItems: false },
        { id: 'p-3', name: 'With-charlie', items: ['skill:alpha', 'skill:bravo', 'skill:charlie'], switchesPluginItems: false },
      ],
      last: 'p-1',
    });
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, 'select-profile'), undefined);
    assert.equal(focusForecast(tree, 'select-turn-on')[0], 'Everyday and All-off stay saved but stop being the profiles in use.');
    assert.equal(focusForecast(tree, 'select-turn-off')[0], 'The status bar will say Everyday · changed.');
  } finally {
    stopSelecting();
  }
});

test('Select bulk delete keeps the profiles note in a named help card beside the question (not in the result) and forecasts on Delete N focus', async () => {
  const tricky = ['alpha', 'bravo', 'a, b ($&)', 'foo.*bar', 'echo'];
  const facts = tricky.map(name => makeFact(name, { name, on: true, copies: { 'claude-cli': makeCopy(name) } }));
  const lib = Object.fromEntries(tricky.map(name => [name, { ...makeItem(name, true, []), name }]));
  state.home = makeFiveToolHome(facts, lib);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 121, outcome: undefined, busy: undefined });
  openKind('skills');
  nextRefresh = async () => state.home!;
  startSelecting();
  try {
    let tree = libraryTable() as unknown as FakeNode;
    for (const name of tricky) {
      findById(tree, `tick-skills-${name}`)!.click();
      tree = libraryTable() as unknown as FakeNode;
    }
    findById(tree, 'select-turn-off')!.click();
    await new Promise(done => setTimeout(done, 20));
    assert.equal(state.outcome?.text, 'Turned off 5 skills: a, b ($&), alpha, bravo, echo and foo.*bar.', 'bulk turn lists all 5 names literally without and N more or $& expansion');

    startSelecting();
    tree = libraryTable() as unknown as FakeNode;
    for (const name of tricky) {
      findById(tree, `tick-skills-${name}`)!.click();
      tree = libraryTable() as unknown as FakeNode;
    }
    findById(tree, 'select-delete')!.click();
    tree = libraryTable() as unknown as FakeNode;
    const selectText = findNode(findById(tree, 'select-bar')!, el => el.classList.contains('select-text'))!;
    assert.equal(textOf(selectText).includes('Deleted items stay selected in saved profiles'), false, 'visible question omits profile note');
    const helpMark = findById(tree, 'select-delete-profiles-info');
    assert.equal(helpMark?.attrs['aria-label'], 'About deleted items in saved profiles');
    assert.equal(textOf(findById(tree, 'select-delete-profiles-info-card')), 'Deleted items stay selected in saved profiles and are skipped until restored.');
    assert.equal(findById(tree, 'select-delete-now')?.attrs['aria-describedby'], 'select-delete-profiles-info-card');
    assert.equal(findById(tree, 'select-profile-delete'), undefined);
    findById(tree, 'select-delete-now')!.click();
    await new Promise(done => setTimeout(done, 20));
    assert.equal(state.outcome?.text, 'Deleted 5 skills: a, b ($&), alpha, bravo, echo and foo.*bar. History can restore them.', 'bulk delete result omits profile note');
  } finally {
    stopSelecting();
    nextRefresh = undefined;
  }
});

test('Library plugin warning result folds 2+ reloads behind How to reload N tools, draws Everyday · changed neither on Row 2 nor in Show all details, and keeps collapsed Find plugin tag shortening', async () => {
  const link = pluginLink('audit-kit', 'team-tools');
  const auditFact = makeFact('audit-check', {
    on: true,
    fromSource: { link },
    except: ['codex-cli'],
    copies: { 'claude-cli': makeCopy('audit-check') },
  });
  state.home = makeFiveToolHome([auditFact], { 'audit-check': makeItem('audit-check', true, ['codex-cli']) });
  Object.assign(state, {
    page: 'library', libraryKind: 'all', libraryView: 'list', visit: 122, shownWhole: undefined, wide: false,
    outcome: {
      page: 'library',
      text: 'audit-kit: installed in Claude Code, not in Codex. Everyday · changed',
      warn: true,
      band: true,
      plugins: ['audit-kit'],
      reasons: ['Codex: Not installed. It gave no reason (exit code 9).'],
      reloads: [{ tool: 'claude-cli', kind: 'skill', plugin: 'audit-kit' }, { tool: 'copilot-cli', kind: 'skill', plugin: 'audit-kit' }],
      profileLine: 'Everyday · changed',
    },
  });
  openKind('all');
  const headerBands = listResult() as unknown as FakeNode[];
  assert.equal(headerBands.some(node => node.classList.contains('result-row2') || node.classList.contains('result-plugin-warn')), false);
  assert.equal(headerBands.some(node => !!findNode(node, el => el.classList.contains('band-profile'))), false, 'no Everyday · changed on folded Row 2');
  assert.equal(textOf(headerBands[0]).includes('Everyday · changed'), false, 'Everyday · changed omitted from folded lead');
  const showAllBtn = findById(headerBands[1], 'problems-show-all') as (FakeNode & { onclick?: () => void }) | undefined;
  assert.ok(showAllBtn, 'Show all control is drawn on the problem line');
  assert.equal(showAllBtn!.attrs['data-has-advice'], undefined);
  assert.equal(textOf(findById(headerBands[2], 'outcome-reloads-toggle')), 'How to reload 2 tools');
  showAllBtn!.onclick?.();
  const wholeBands = listResult() as unknown as FakeNode[];
  assert.equal(textOf(wholeBands[0]).includes('Everyday · changed'), false, 'nor in its Show all: the status bar names it');
  assert.equal(findById(wholeBands[1], 'problems-show-all'), undefined, 'Show less moved out of problem lines into Row 1');
  (findById(wholeBands[0], 'problems-show-all') as FakeNode & { onclick?: () => void }).onclick?.();
  assert.equal(state.shownWhole, undefined, 'clicking Show less folds the result back');
  // At every width (including 860), row 2's problem text keeps the same 20px left edge as row 1 and the How to reload fold.
  const css = await (await import('node:fs/promises')).readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /^\.header-result > \.band:not\(\.band-done\) > \.band-lines:first-child \{ padding-left: 20px; \}/m,
    'row 2 problem text aligns at 20px at every width rather than dropping alignment under 900px');

  // Collapsed Library Find row with both tool-state tag and plugin-source tag marks "the plugin " collapsible via .row-tag-short/.row-tag-long (narrow table hides it, wide table shows full text); opening details OR file view removes .row-tag-short completely.
  nextSearch = async () => ({ ready: true, home: '/tool-page-unit', rows: [{ id: 'skills-audit-check' }] });
  try {
    let tree = libraryTable() as unknown as FakeNode;
    const findEl = findById(tree, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'audit-check';
    findEl.oninput?.({ target: findEl });
    await new Promise(done => setTimeout(done, 20));
    tree = libraryTable() as unknown as FakeNode;
    const closedRow = findNode(tree, el => el.attrs['data-key'] === 'skills-audit-check')!;
    const closedTag = findNode(closedRow, el => el.classList.contains('row-tag-plugin'))!;
    assert.equal(textOf(closedTag), 'from the plugin audit-kit');
    assert.equal(closedTag.classList.contains('row-tag-short'), true);
    assert.equal(textOf(findNode(closedTag, el => el.classList.contains('row-tag-long'))), 'the plugin ');
    assert.match(closedTag.attrs.title ?? '', /from the plugin audit-kit/);
    // Opening row details removes .row-tag-short so full text always renders.
    findById(tree, 'open-skills-audit-check')!.click();
    tree = libraryTable() as unknown as FakeNode;
    const openRow = findNode(tree, el => el.attrs['data-key'] === 'skills-audit-check')!;
    const openTag = findNode(openRow, el => el.classList.contains('row-tag-plugin'))!;
    assert.equal(textOf(openTag), 'from the plugin audit-kit');
    assert.equal(openTag.classList.contains('row-tag-short'), false);
    assert.equal(findNode(openTag, el => el.classList.contains('row-tag-long')), undefined);
    // Closing details and opening the row's file view also keeps full text (no .row-tag-short).
    findById(tree, 'open-skills-audit-check')!.click();
    tree = libraryTable() as unknown as FakeNode;
    findById(tree, 'file-skills-audit-check')!.click();
    await new Promise(done => setImmediate(done));
    tree = libraryTable() as unknown as FakeNode;
    const fileRow = findNode(tree, el => el.attrs['data-key'] === 'skills-audit-check')!;
    const fileTag = findNode(fileRow, el => el.classList.contains('row-tag-plugin'))!;
    assert.equal(textOf(fileTag), 'from the plugin audit-kit');
    assert.equal(fileTag.classList.contains('row-tag-short'), false);
    assert.equal(findNode(fileTag, el => el.classList.contains('row-tag-long')), undefined);
    findById(tree, 'file-skills-audit-check')!.click();
    findEl.value = '';
    findEl.oninput?.({ target: findEl });
  } finally {
    nextSearch = undefined;
  }
});

test('W14: tool-tab "Whole plugin" scope tag gates strictly on tool plugin switch path and !hasOwnSwitch', () => {
  const link = pluginLink('release-helper', 'team');
  const pluginItems: HomeView['pluginItems'] = [
    {
      tool: 'claude-cli', plugin: 'release-helper', source: '/m', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'changelog-check', description: 'Checks changelog.' },
        { kind: 'skill', name: 'release-notes', description: 'Release notes.' },
        { kind: 'agent', name: 'release-reviewer', description: 'Reviews.' },
        { kind: 'mcp', name: 'tracker-api', description: '', runs: 'npx tracker' },
      ],
    },
    {
      tool: 'copilot-cli', plugin: 'doc-kit', source: '/m', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'pdf-reader', description: 'Reads PDFs.' },
        { kind: 'agent', name: 'doc-agent', description: 'Doc agent.' },
      ],
    },
  ];
  // Canonical skill placed alone in Copilot CLI (with plugin provenance), while Claude Code gets it through the plugin.
  const soloNotes = makeFact('release-notes', {
    on: true,
    fromSource: { link },
    copies: { 'copilot-cli': makeCopy('release-notes') },
    plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', version: '1.0.0', name: 'release-notes' } },
  });
  const base = makeFiveToolHome([soloNotes], { 'release-notes': makeItem('release-notes', true, []) }, pluginItems);
  state.home = base;

  const hasWhole = (tree: FakeNode, key: string) => findAll(findNode(tree, el => el.attrs['data-key'] === key)!, el => el.classList.contains('row-tag')).map(textOf).includes('Whole plugin');
  const switchOf = (tree: FakeNode, key: string) => findNode(findNode(tree, el => el.attrs['data-key'] === key)!, el => el.attrs.role === 'switch');
  const tabStateOf = (tree: FakeNode, key: string) => findNode(findNode(tree, el => el.attrs['data-key'] === key)!, el => el.classList.contains('tab-state'));

  // Claude Code Skills: omits Whole plugin chip and replaces misleading per-skill switch with its static state (On) + whole-plugin tooltip.
  Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 123, outcome: undefined });
  const claudeSkills = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.equal(hasWhole(claudeSkills, 'skills-release-helper@team/changelog-check'), false, 'Claude plugin skill omits Whole plugin chip');
  assert.equal(hasWhole(claudeSkills, 'skills-release-notes'), false, 'Claude canonical skill omits Whole plugin chip');
  assert.equal(switchOf(claudeSkills, 'skills-release-helper@team/changelog-check'), undefined, 'Claude plugin skill omits misleading per-skill switch');
  assert.equal(switchOf(claudeSkills, 'skills-release-notes'), undefined, 'Claude folded plugin skill omits misleading per-skill switch');
  const changelogState = tabStateOf(claudeSkills, 'skills-release-helper@team/changelog-check')!;
  const releaseNotesState = tabStateOf(claudeSkills, 'skills-release-notes')!;
  assert.deepEqual([textOf(changelogState), changelogState.classList.contains('tab-state-whole')], ['On', true]);
  assert.equal(changelogState.attrs.title, 'On in Claude Code with release-helper. Open this row for plugin controls and to see whether release-helper can be taken apart here.');
  assert.deepEqual([textOf(releaseNotesState), releaseNotesState.classList.contains('tab-state-whole')], ['On', true]);
  assert.equal(releaseNotesState.attrs.title, 'On in Claude Code with release-helper. Open this row for plugin controls and to see whether release-helper can be taken apart here.');

  // Claude Code Agents & MCP: per-item switches stay present and ordinary (no chip and no whole-plugin claim).
  const claudeAgents = itemsTable('agents', 'claude-cli') as unknown as FakeNode;
  assert.equal(hasWhole(claudeAgents, 'agents-release-helper@team/release-reviewer'), false, 'Claude plugin agent stays ordinary');
  const agentSw = switchOf(claudeAgents, 'agents-release-helper@team/release-reviewer');
  assert.ok(agentSw, 'Claude plugin agent keeps live switch');
  assert.equal(/everything release-helper brings/i.test(agentSw.attrs.title ?? ''), false);
  const claudeMcp = itemsTable('mcp', 'claude-cli') as unknown as FakeNode;
  assert.equal(hasWhole(claudeMcp, 'mcp-release-helper@team/tracker-api'), false, 'Claude plugin MCP stays ordinary');
  const mcpSw = switchOf(claudeMcp, 'mcp-release-helper@team/tracker-api');
  assert.ok(mcpSw, 'Claude plugin MCP keeps live switch');
  assert.equal(/everything release-helper brings/i.test(mcpSw.attrs.title ?? ''), false);

  // Copilot CLI Agents: omits chip and replaces misleading per-agent switch with its static state (On) + whole-plugin tooltip.
  Object.assign(state, { harness: 'copilot-cli', harnessTab: 'agents', visit: 124 });
  const copilotAgents = itemsTable('agents', 'copilot-cli') as unknown as FakeNode;
  assert.equal(hasWhole(copilotAgents, 'agents-doc-kit@team/doc-agent'), false, 'Copilot plugin agent omits Whole plugin chip');
  assert.equal(switchOf(copilotAgents, 'agents-doc-kit@team/doc-agent'), undefined, 'Copilot plugin agent omits misleading per-agent switch');
  const docAgentState = tabStateOf(copilotAgents, 'agents-doc-kit@team/doc-agent')!;
  assert.equal(textOf(docAgentState), 'On');
  assert.equal(docAgentState.attrs.title, 'Copilot CLI has no switch for a single agent of a plugin (on with doc-kit). Open this row for plugin controls.');

  // Copilot CLI Skills: solo copy with plugin provenance AND Copilot plugin skill both keep live switches.
  const copilotSkills = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
  assert.equal(hasWhole(copilotSkills, 'skills-release-notes'), false, 'Copilot solo copy with plugin provenance stays clean');
  assert.equal(hasWhole(copilotSkills, 'skills-doc-kit@team/pdf-reader'), false, 'Copilot plugin skill stays ordinary');
  assert.ok(switchOf(copilotSkills, 'skills-release-notes'), 'Copilot solo copy keeps live switch');
  assert.ok(switchOf(copilotSkills, 'skills-doc-kit@team/pdf-reader'), 'Copilot plugin skill keeps live switch');

  // Library list never adds "Whole plugin" tag and keeps its cross-tool pluginRowSwitch even when only one tool contributes an item.
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 125 });
  openKind('skills');
  const libSkills = libraryTable() as unknown as FakeNode;
  assert.equal(hasWhole(libSkills, 'skills-release-helper@team/changelog-check'), false, 'Library plugin skill does not show Whole plugin tag');
  assert.equal(findById(libSkills, 'switch-skills-release-helper@team/changelog-check')?.dataset.state, 'on', 'whole-plugin action opens details');
});

/** A home whose tools have whole plugins in each way a tool's tab can meet them, and the Plugins page's view of their listings (wholePluginTab). */
const makeUnlistedHome = ({ claudeOff = false, copilotOff = false, allowed = true }: { claudeOff?: boolean; copilotOff?: boolean; allowed?: boolean } = {}) => {
  const pluginItems: HomeView['pluginItems'] = [
    // Unlisted multi-item Claude Code skill plugin (no source / not in any marketplace).
    {
      tool: 'claude-cli', plugin: 'unlisted-kit', marketName: 'unlisted-mkt', version: '1.0.0', off: claudeOff, listed: false,
      items: [
        { kind: 'skill', name: 'unlisted-a', description: 'Unlisted A.' },
        { kind: 'skill', name: 'unlisted-b', description: 'Unlisted B.' },
      ],
    },
    // Unlisted multi-item Copilot CLI agent plugin.
    {
      tool: 'copilot-cli', plugin: 'doc-unlisted', marketName: 'unlisted-mkt', version: '1.0.0', off: copilotOff, listed: false,
      items: [
        { kind: 'agent', name: 'doc-a', description: 'Agent A.' },
        { kind: 'agent', name: 'doc-b', description: 'Agent B.' },
      ],
    },
    // A multi-item Claude Code skill plugin from a marketplace Claude Code registers, whose catalog dropped it (the view keeps it, gone).
    {
      tool: 'claude-cli', plugin: 'gone-kit', source: '/gone-mkt', marketName: 'gone-mkt', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'gone-a', description: 'Gone A.' },
        { kind: 'skill', name: 'gone-b', description: 'Gone B.' },
      ],
    },
    // Ambiguous multi-item Claude Code skill plugin (two marketplaces share marketName 'same-mkt' and both list 'ambig-kit').
    {
      tool: 'claude-cli', plugin: 'ambig-kit', marketName: 'same-mkt', version: '1.0.0', off: false, listed: false,
      items: [
        { kind: 'skill', name: 'ambig-a', description: 'Ambig A.' },
        { kind: 'skill', name: 'ambig-b', description: 'Ambig B.' },
      ],
    },
    // Claude Code has it from a marketplace it doesn't register (no source), while another tool's listing has it: its turn is
    // still Claude Code's own setting, never the plugins record's turn (which also takes items placed alone elsewhere out).
    {
      tool: 'claude-cli', plugin: 'elsewhere-kit', marketName: 'elsewhere-mkt', version: '1.0.0', off: false, listed: false,
      items: [
        { kind: 'skill', name: 'elsewhere-a', description: 'Elsewhere A.' },
        { kind: 'skill', name: 'elsewhere-b', description: 'Elsewhere B.' },
      ],
    },
    // Installed in two tools at two versions from a marketplace no tool here registers; Copilot CLI's older copy lacks vers-a.
    {
      tool: 'claude-cli', plugin: 'vers-kit', marketName: 'vers-mkt', version: '0.3.0', off: false, listed: false,
      items: [
        { kind: 'skill', name: 'vers-a', description: 'Vers A.' },
        { kind: 'skill', name: 'vers-b', description: 'Vers B.' },
      ],
    },
    {
      tool: 'copilot-cli', plugin: 'vers-kit', marketName: 'vers-mkt', version: '0.2.0', off: false, listed: false,
      items: [{ kind: 'skill', name: 'vers-b', description: 'Vers B.' }],
    },
    // A plugin that is one skill alone, from a marketplace Claude Code and Copilot CLI register, listed, in both.
    {
      tool: 'claude-cli', plugin: 'solo-kit', source: '/listed-mkt', marketName: 'listed-mkt', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'solo-a', description: 'Solo A.' }],
    },
    {
      tool: 'copilot-cli', plugin: 'solo-kit', source: '/listed-mkt', marketName: 'listed-mkt', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'solo-a', description: 'Solo A.' }],
    },
    // listed-kit in Copilot CLI too, whose skills each have a switch of their own there.
    {
      tool: 'copilot-cli', plugin: 'listed-kit', source: '/listed-mkt', marketName: 'listed-mkt', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'listed-a', description: 'Listed A.' },
        { kind: 'skill', name: 'listed-b', description: 'Listed B.' },
      ],
    },
    // off-kit: on in Claude Code, off in Copilot CLI (whose skills have switches of their own), listed, its box free to turn it on there.
    ...(['claude-cli', 'copilot-cli'] as const).map(tool => ({
      tool, plugin: 'off-kit', source: '/listed-mkt', marketName: 'listed-mkt', version: '1.0.0', off: tool === 'copilot-cli', listed: true,
      items: [{ kind: 'skill' as const, name: 'off-a', description: 'Off A.' }, { kind: 'skill' as const, name: 'off-b', description: 'Off B.' }],
    })),
    // Installed from the Anthropic Directory (no marketplace source).
    {
      tool: 'claude-cli', plugin: 'dir-kit', marketName: 'anthropic-plugin-directory', version: '1.0.0', off: false, listed: false,
      items: [
        { kind: 'skill', name: 'dir-a', description: 'Dir A.' },
        { kind: 'skill', name: 'dir-b', description: 'Dir B.' },
      ],
    },
    // Listed multi-item Claude Code skill plugin (existing listed Turn the plugin off + Uninstall controls stay intact).
    {
      tool: 'claude-cli', plugin: 'listed-kit', source: '/listed-mkt', marketName: 'listed-mkt', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'listed-a', description: 'Listed A.' },
        { kind: 'skill', name: 'listed-b', description: 'Listed B.' },
      ],
    },
  ];
  const base = makeFiveToolHome([], {}, pluginItems);
  return {
    ...base,
    home: '/unlisted-multi-unit',
    readId: 501,
    sync: { ...base.sync, access: allowed ? { allowed: true } : { allowed: false, reason: 'Preview only' } },
  } as unknown as HomeView;
};
const listedMarketView: PluginsView = {
  home: '/unlisted-multi-unit',
  canWrite: true,
  tools: FIVE,
  clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
  marketplaces: [
    { source: '/same-1', name: 'same-mkt', kind: 'folder', sourceLabel: '/same-1', origins: ['central-knot'], readAt: OLD_AT, plugins: [{ name: 'ambig-kit', description: 'One.' }], states: { 'ambig-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p1' } } } },
    { source: '/same-2', name: 'same-mkt', kind: 'folder', sourceLabel: '/same-2', origins: ['central-knot'], readAt: OLD_AT, plugins: [{ name: 'ambig-kit', description: 'Two.' }], states: { 'ambig-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p2' } } } },
    // Its catalog was read (fetchedAt) and no longer lists gone-kit, which Claude Code still has: kept, marked gone (marketplaces.ts entryView).
    {
      source: '/gone-mkt', name: 'gone-mkt', kind: 'folder', sourceLabel: '/gone-mkt', origins: ['claude-cli'], readAt: OLD_AT, fetchedAt: OLD_AT,
      plugins: [{ name: 'gone-kit', description: 'Stays installed as it is until you uninstall it.', gone: true }],
      states: { 'gone-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p5' } } },
    },
    {
      source: '/elsewhere-mkt', name: 'elsewhere-mkt', kind: 'folder', sourceLabel: '/elsewhere-mkt', origins: ['copilot-cli'], readAt: OLD_AT,
      plugins: [{ name: 'elsewhere-kit', description: 'Elsewhere.' }],
      states: { 'elsewhere-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p4' } } },
      switches: { 'elsewhere-kit': { entry: { id: 'e2', source: '/elsewhere-mkt', marketName: 'elsewhere-mkt', plugin: 'elsewhere-kit', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } },
    },
    {
      source: '/listed-mkt', name: 'listed-mkt', kind: 'folder', sourceLabel: '/listed-mkt', origins: ['central-knot'], readAt: OLD_AT,
      plugins: [{ name: 'listed-kit', description: 'Listed.' }, { name: 'solo-kit', description: 'Solo.' }, { name: 'off-kit', description: 'Off.' }],
      states: {
        'listed-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p3' }, 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/p7' } },
        'solo-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p6' }, 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/p8' } },
        'off-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p9' }, 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/p10', off: true } },
      },
      // listed-kit in Claude Code and Copilot CLI, kept out of Codex and Pi, which lack it: their lines put only its item there, or install it (Codex).
      switches: { 'listed-kit': { entry: { id: 'e1', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', on: true, except: ['codex-cli', 'pi-cli'] },
        tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: true, has: 'whole', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true },
          'pi-cli': { wanted: false, has: 'none', takes: true } } },
        'off-kit': { entry: { id: 'e3', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'off-kit', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: true, has: 'whole', takes: true } } } },
    },
  ],
} as unknown as PluginsView;
/** Runs `check` on a tool's tab over makeUnlistedHome, with the Plugins page's view read, and puts the module's state back after. */
async function wholePluginTab(check: (drawTab: (kind: 'skills' | 'agents', tool: HarnessId) => FakeNode) => Promise<void>) {
  noClicks();
  sentToMain.plugins.length = 0;
  turnCalls.length = 0;
  const savedMarket = { data: market.read.data, state: market.read.state };
  try {
    pluginsView = listedMarketView;
    market.read.data = listedMarketView;
    market.read.state = 'ready';
    app.home = makeUnlistedHome();
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 510, outcome: undefined, busy: undefined });
    await check((kind, tool) => { let tree!: FakeNode; drawPage(() => { tree = itemsTable(kind, tool) as unknown as FakeNode; }); drawnTree = tree; return tree; });
  } finally {
    nextRefresh = undefined;
    pluginsView = null;
    market.read.data = savedMarket.data;
    market.read.state = savedMarket.state;
    drawnTree = undefined;
    app.busy = undefined;
  }
}

test('on a tool’s tab a whole-plugin item’s line turns the plugin as its row’s switch did (the tool’s own setting by its installed id), with the busy and read-only guards, and the Library’s line is unchanged', async () => {
  await wholePluginTab(async drawTab => {
    // 1. A multi-item Claude Code skill plugin no marketplace here lists (no source): the closed row says On; its line turns
    // the plugin off by Claude Code's own setting (setPluginOn).
    const rowKeyA = 'skills-unlisted-kit@unlisted-mkt/unlisted-a';
    let tab = drawTab('skills', 'claude-cli');
    const rowA = findNode(tab, el => el.attrs['data-key'] === rowKeyA)!;
    assert.equal(findNode(rowA, el => el.attrs.role === 'switch'), undefined);
    assert.equal(textOf(findNode(rowA, el => el.classList.contains('tab-state'))!), 'On');
    press(findById(tab, `open-${rowKeyA}`));
    tab = drawTab('skills', 'claude-cli');
    const claudeLineOn = findAll(tab, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    const offBtn = findById(claudeLineOn, `line-${rowKeyA}-claude-cli`)!;
    assert.ok(offBtn, 'its line on the tab has the plugin’s box, ticked');
    assert.deepEqual([textOf(offBtn), offBtn.attrs['aria-haspopup'], offBtn.attrs.title],
      ['Turn off plugin…', 'dialog', 'unlisted-kit 1.0.0 in Claude Code: on. Turns the whole plugin unlisted-kit off in Claude Code, with its 1 other skill.']);
    assert.equal(textOf(findNode(claudeLineOn, el => el.classList.contains('details-tool-line'))!), '');
    assert.equal(wordIn(cellOf(claudeLineOn, 'item'))?.[0], 'With plugin');
    // The row's In each tool (?) card says once where the plugin is from and what Claude Code's own commands still do (not the turn
    // this line has), reached by the keyboard, not the tag's hover alone; each other tool's line a dash under Whole plugin, the reason on its card.
    assert.ok(findAll(findById(tab, `shared-${rowKeyA}-card`)!, el => el.classList.contains('info-line')).map(textOf).includes('Installed in Claude Code from the marketplace “unlisted-mkt”, which isn’t added in Central Knot or in that tool now, so the plugin has no page here. Claude Code’s own plugin commands update or remove it.'));
    assert.ok(!findNode(findNode(tab, el => el.attrs['data-key'] === rowKeyA)!, el => el.classList.contains('row-part'))!.attrs.title!.includes('Installed in'));
    const lineOf = (tool: string) => findAll(tab, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === tool)!;
    assert.deepEqual(wordIn(cellOf(lineOf('Copilot CLI'), 'whole')), ['–', 'Can’t install here. Not installed in Copilot CLI. Its marketplace “unlisted-mkt” isn’t added in Central Knot or in any tool here, so it can’t be installed from here.']);
    assert.deepEqual(wordIn(cellOf(lineOf('Pi'), 'whole')), ['–', 'Can’t put its items here. Pi takes no plugins, and its marketplace “unlisted-mkt” isn’t added in Central Knot or in any tool here, so its items can’t be put there.']);
    nextRefresh = async () => makeUnlistedHome({ claudeOff: true });
    confirmScope(offBtn);
    await settled();
    assert.deepEqual(sentToMain.plugins, ['unlisted-kit whole-off claude-cli unlisted-mkt']);

    // 2. Once off: closed row shows Off (keeping noSingleSwitch scope tooltip); opened row exposes Turn the plugin on via setPluginOn.
    tab = drawTab('skills', 'claude-cli');
    const rowAOff = findNode(tab, el => el.attrs['data-key'] === rowKeyA)!;
    const stateOff = findNode(rowAOff, el => el.classList.contains('tab-state'))!;
    assert.equal(textOf(stateOff), 'Off');
    assert.equal(stateOff.attrs.title, 'Claude Code has no switch for a single skill of a plugin (unlisted-kit is off). Open this row for plugin controls.');
    const claudeLineOff = findAll(tab, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    const onBtn = findById(claudeLineOff, `line-all-${rowKeyA}-claude-cli`)!;
    assert.ok(onBtn, 'off, its line has the plugin’s box, unticked');
    assert.deepEqual([textOf(onBtn), onBtn.attrs.title],
      ['Turn on plugin…', 'unlisted-kit 1.0.0 in Claude Code: installed, turned off. Turns the whole plugin unlisted-kit on in Claude Code, with its 1 other skill.']);
    assert.equal(textOf(findNode(claudeLineOff, el => el.classList.contains('details-tool-line'))!), '');
    assert.equal(wordIn(cellOf(claudeLineOff, 'item'))?.[0], 'Plugin off');
    nextRefresh = async () => makeUnlistedHome({ claudeOff: false });
    confirmScope(onBtn);
    await settled();
    assert.deepEqual(sentToMain.plugins, ['unlisted-kit whole-off claude-cli unlisted-mkt', 'unlisted-kit whole-on claude-cli unlisted-mkt']);

    // 3. A read-only home and a busy page disable the turn, saying why.
    app.home = makeUnlistedHome({ claudeOff: false, allowed: false });
    tab = drawTab('skills', 'claude-cli');
    const roBtn = findById(tab, `line-${rowKeyA}-claude-cli`)!;
    assert.equal('disabled' in roBtn.attrs, true, 'read-only home disables Turn the plugin off');
    assert.equal(roBtn.attrs.title, 'Preview only');
    app.home = makeUnlistedHome({ claudeOff: false, allowed: true });
    app.busy = 'Working…';
    tab = drawTab('skills', 'claude-cli');
    const busyBtn = findById(tab, `line-${rowKeyA}-claude-cli`)!;
    assert.equal('disabled' in busyBtn.attrs, true, 'busy state disables Turn the plugin off');
    assert.equal(busyBtn.attrs.title, 'Working…');
    app.busy = undefined;

    // 4. From the Anthropic Directory (no source): its line offers Claude Code's own turn too; the Library's line keeps where to act.
    sentToMain.plugins.length = 0;
    const dirKey = 'skills-dir-kit@anthropic-plugin-directory/dir-a';
    press(findById(drawTab('skills', 'claude-cli'), `open-${dirKey}`));
    tab = drawTab('skills', 'claude-cli');
    assert.equal(findById(tab, `line-${dirKey}-claude-cli`)!.attrs['aria-haspopup'], 'dialog', 'a Directory copy is turned by Claude Code’s own setting: its box');

    // 5. From a marketplace Claude Code registers, whose listing has it: its row promises the controls its line has, Turn the plugin
    // off by Claude Code's own setting, and Uninstall… on the tab as in the Library.
    const listedKey = 'skills-listed-kit@listed-mkt/listed-a';
    assert.equal(findNode(findNode(drawTab('skills', 'claude-cli'), el => el.attrs['data-key'] === listedKey)!, el => el.classList.contains('tab-state'))?.attrs.title,
      'On in Claude Code with listed-kit. Open this row for plugin controls and to see whether listed-kit can be taken apart here.');
    press(findById(drawTab('skills', 'claude-cli'), `open-${listedKey}`));
    tab = drawTab('skills', 'claude-cli');
    const listedBtn = findById(tab, `line-${listedKey}-claude-cli`)!;
    assert.equal(listedBtn.attrs['aria-haspopup'], 'dialog');
    assert.ok(findById(tab, `uninstall-${listedKey}-claude-cli`), 'Uninstall… on a tool’s tab too');
    // Its click and its Undo are Claude Code's own setter with the copy's source and installed id, never the plugins record's turn.
    sentToMain.plugins.length = 0;
    turnCalls.length = 0;
    nextRefresh = async () => app.home!;
    confirmScope(listedBtn);
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['listed-kit whole-off claude-cli /listed-mkt'], []]);
    app.outcome?.act?.run();
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['listed-kit whole-off claude-cli /listed-mkt', 'listed-kit whole-on claude-cli /listed-mkt'], []]);
    app.outcome = undefined;

    // 6. Copilot CLI's Agents tab: its multi-item copy no listing has turns off and back on the same way.
    sentToMain.plugins.length = 0;
    Object.assign(app, { harness: 'copilot-cli', harnessTab: 'agents', visit: 511 });
    const docKey = 'agents-doc-unlisted@unlisted-mkt/doc-a';
    press(findById(drawTab('agents', 'copilot-cli'), `open-${docKey}`));
    let agTab = drawTab('agents', 'copilot-cli');
    const agOff = findById(agTab, `line-${docKey}-copilot-cli`)!;
    assert.equal(agOff.attrs['aria-checked'], 'true');
    nextRefresh = async () => makeUnlistedHome({ copilotOff: true });
    press(agOff);
    await settled();
    agTab = drawTab('agents', 'copilot-cli');
    const agOn = findById(agTab, `line-${docKey}-copilot-cli`)!;
    assert.equal(agOn.attrs['aria-checked'], 'false');
    nextRefresh = async () => makeUnlistedHome({ copilotOff: false });
    press(agOn);
    await settled();
    assert.deepEqual(sentToMain.plugins, ['doc-unlisted whole-off copilot-cli unlisted-mkt', 'doc-unlisted whole-on copilot-cli unlisted-mkt']);

    // 7. The Library (no tool's tab) keeps its cross-tool row switch, and its line keeps its words for a copy no listing has.
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 512 });
    openKind('skills');
    let libTree!: FakeNode;
    drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
    drawnTree = libTree;
    assert.ok(findById(libTree, `switch-${rowKeyA}`), 'Library keeps cross-tool switch on unlisted plugin row');
    press(findById(libTree, `open-${rowKeyA}`));
    drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
    // No turn in the Library: the plugin's box ticked, read-only, its hover saying why it can't be turned off from here.
    const libBox = findById(libTree, `line-${rowKeyA}-claude-cli`)!;
    assert.deepEqual([libBox.attrs['aria-checked'], 'disabled' in libBox.attrs, libBox.attrs.title], ['true', true,
      'unlisted-kit 1.0.0 in Claude Code: on. Its marketplace “unlisted-mkt” isn’t added in Central Knot or in any tool here, so it can’t be turned off from here.'], 'the Library’s line has no turn');
    press(findById(libTree, `open-${dirKey}`));
    drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
    const dirBox = findById(libTree, `line-${dirKey}-claude-cli`)!;
    assert.deepEqual([dirBox.attrs['aria-checked'], 'disabled' in dirBox.attrs, dirBox.attrs.title], ['true', true,
      'dir-kit 1.0.0 in Claude Code: on. Claude Code has its copy from the Anthropic Directory: update or uninstall it in Claude Code (/plugin).'], 'a Directory copy: its box read-only in the Library');
    assert.match(textOf(libTree), /Claude Code has its copy from the Anthropic Directory: update or uninstall it in Claude Code \(\/plugin\)\./);
  });
});

test('on a tool’s tab Turn the plugin off of an item its tool loads whole is that tool’s own setting, where another tool’s listing has the plugin too: never the plugins record’s turn, which also takes items placed alone elsewhere out', async () => {
  await wholePluginTab(async drawTab => {
    // Claude Code registers no marketplace for elsewhere-kit (no source), and Copilot CLI's listing has it.
    const elsewhereKey = 'skills-elsewhere-kit@elsewhere-mkt/elsewhere-a';
    press(findById(drawTab('skills', 'claude-cli'), `open-${elsewhereKey}`));
    const elsewhereBtn = findById(drawTab('skills', 'claude-cli'), `line-${elsewhereKey}-claude-cli`)!;
    assert.equal(elsewhereBtn.attrs['aria-haspopup'], 'dialog');
    confirmScope(elsewhereBtn);
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['elsewhere-kit whole-off claude-cli elsewhere-mkt'], []]);
  });
});

test('on a tool’s tab two marketplaces of one name listing a plugin its tool registers no marketplace for take no turn away: the tool turns it by its installed id', async () => {
  await wholePluginTab(async drawTab => {
    // Two marketplaces named same-mkt list ambig-kit, and Claude Code registers neither (no source).
    const ambigKey = 'skills-ambig-kit@same-mkt/ambig-a';
    let tab = drawTab('skills', 'claude-cli');
    assert.equal(findNode(findNode(tab, el => el.attrs['data-key'] === ambigKey)!, el => el.classList.contains('tab-state'))?.attrs.title,
      'On in Claude Code with ambig-kit. Open this row for plugin controls and to see whether ambig-kit can be taken apart here.');
    press(findById(tab, `open-${ambigKey}`));
    tab = drawTab('skills', 'claude-cli');
    const ambigBtn = findById(tab, `line-${ambigKey}-claude-cli`)!;
    assert.equal(ambigBtn?.attrs['aria-haspopup'], 'dialog', 'two listings of its name take no turn away');
    confirmScope(ambigBtn);
    await settled();
    assert.deepEqual(sentToMain.plugins, ['ambig-kit whole-off claude-cli same-mkt']);
    assert.deepEqual(turnCalls, [], 'no plugins-record turn');
  });
});

test('a plugin its registered marketplace dropped (the listing’s gone mark): Claude Code’s tab keeps its turn, and the other tools’ lines say the marketplace no longer lists it', async () => {
  await wholePluginTab(async drawTab => {
    const goneKey = 'skills-gone-kit@gone-mkt/gone-a';
    press(findById(drawTab('skills', 'claude-cli'), `open-${goneKey}`));
    const tab = drawTab('skills', 'claude-cli');
    const whyOf = (tool: string) => wordIn(cellOf(findAll(tab, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === tool)!, 'whole'));
    // Copilot CLI's own record of its plugins isn't in this view (its mark `unknown`): what it has isn't known, so no "Not installed".
    assert.deepEqual(whyOf('Copilot CLI'), ['–', 'Can’t install here. Its marketplace “gone-mkt” no longer lists gone-kit, so it can’t be installed from here.']);
    assert.deepEqual(whyOf('Pi'), ['–', 'Can’t put its items here. Pi takes no plugins, and its marketplace “gone-mkt” no longer lists gone-kit, so its items can’t be put there.']);
    assert.equal(findById(tab, `line-${goneKey}-claude-cli`)!.attrs['aria-haspopup'], 'dialog', 'Claude Code turns its copy by its own setting, listed or not: its box');
    assert.equal(findNode(findNode(tab, el => el.attrs['data-key'] === goneKey)!, el => el.classList.contains('tab-state'))?.attrs.title,
      'On in Claude Code with gone-kit. Open this row for plugin controls and to see whether gone-kit can be taken apart here.');
  });
});

test('on a tool’s tab every line acts on the tool it names: another tool’s whole-plugin switch and turn by that tool’s own setting, Uninstall… on each line that has it, Put only and Install where it lacks it, and the whole placement offered as in the Library', async () => {
  await wholePluginTab(async drawTab => {
    const lineIn = (tab: FakeNode, tool: string) => findAll(tab, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === tool)!;
    const opened = (tool: HarnessId, key: string) => {
      Object.assign(app, { harness: tool, harnessTab: 'skills' });
      press(findById(drawTab('skills', tool), `open-${key}`));
      return drawTab('skills', tool);
    };
    // A plugin of one item: on Copilot CLI's tab, Claude Code's Whole plugin switch turns it off there by Claude Code's own setting;
    // on Claude Code's tab, Copilot CLI's switch for the skill (its own there) turns that skill alone in Copilot CLI.
    const soloKey = 'skills-solo-kit@listed-mkt/solo-a';
    let tab = opened('copilot-cli', soloKey);
    const claudeSolo = findById(tab, `enable-${soloKey}-claude-cli`)!;
    // Its switch says it turns the whole plugin (it is this skill alone), under This skill: the line says nothing more.
    assert.deepEqual([textOf(findNode(lineIn(tab, 'Claude Code'), el => el.classList.contains('details-tool-line'))!), claudeSolo.attrs['aria-label']?.endsWith('Click to turn the whole plugin solo-kit off in Claude Code.'), !!cellOf(lineIn(tab, 'Claude Code'), 'item') && !!findById(cellOf(lineIn(tab, 'Claude Code'), 'item')!, `enable-${soloKey}-claude-cli`)], ['', true, true]);
    nextRefresh = async () => app.home!;
    confirmScope(claudeSolo);
    await settled();
    press(findById(drawTab('skills', 'copilot-cli'), `open-${soloKey}`));
    tab = opened('claude-cli', soloKey);
    press(findById(tab, `enable-${soloKey}-copilot-cli`));
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['solo-kit whole-off claude-cli /listed-mkt', 'solo-kit/solo-a off copilot-cli'], []]);
    press(findById(drawTab('skills', 'claude-cli'), `open-${soloKey}`));
    // A plugin of many items: on Copilot CLI's tab, Claude Code's Turn the plugin off is Claude Code's own setting, never the box's untick.
    const listedKey = 'skills-listed-kit@listed-mkt/listed-a';
    sentToMain.plugins.length = 0;
    tab = opened('copilot-cli', listedKey);
    const claudeTurn = findById(tab, `line-${listedKey}-claude-cli`)!;
    assert.equal(claudeTurn.attrs['aria-haspopup'], 'dialog');
    confirmScope(claudeTurn);
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['listed-kit whole-off claude-cli /listed-mkt'], []]);
    // Uninstall… on each line whose tool has the plugin; Codex, which lacks it, puts only this skill or installs the whole plugin;
    // Pi puts only this skill or all of the plugin's items, as in the Library; nothing under the lines sends him there.
    assert.deepEqual(['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'].map(tool => !!findById(tab, `uninstall-${listedKey}-${tool}`)), [true, true, false, false]);
    assert.deepEqual([findById(tab, `line-${listedKey}-codex-cli`)?.attrs.role, textOf(findById(tab, `line-all-${listedKey}-codex-cli`)!)], ['switch', 'Add more…']);
    assert.equal(textOf(findNode(lineIn(tab, 'Codex'), el => el.classList.contains('details-tool-line'))!), '');
    assert.ok(findById(tab, `line-all-${listedKey}-codex-cli`)!.attrs.title!.startsWith('Review installing the whole listed-kit plugin in Codex.'));
    assert.deepEqual([findById(tab, `line-${listedKey}-pi-cli`)?.attrs.role, textOf(findById(tab, `line-all-${listedKey}-pi-cli`)!), findById(tab, `library-place-${listedKey}`)],
      ['switch', 'Add more…', undefined]);
    // Put only from a tab is aimed at its tool alone, and its result, with its line not on screen, is told on that tool's tab.
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    nextRefresh = async () => app.home!;
    press(findById(tab, `line-${listedKey}-pi-cli`));
    const told = () => app.outcome?.plugins?.includes('listed-kit@/listed-mkt');
    for (let round = 0; round < 10 && !told(); round++) await settled();
    assert.deepEqual(turnCalls[0]?.slice(0, 4), ['/listed-mkt', 'listed-kit', 'let-in', 'pi-cli']);
    assert.deepEqual([app.outcome?.page, app.outcome?.tool, app.outcome?.tab], ['harnesses', 'copilot-cli', 'skills']);
    app.outcome = undefined;
    assert.deepEqual(resultOn('pi-cli', item, target)?.at, { home: app.home!.home, page: 'harnesses', tool: 'copilot-cli', tab: 'skills' }, 'its line’s result, once the header’s is closed, keeps where it was pressed');
    assert.equal((turnCalls[0]?.[5] as { key?: string } | undefined)?.key, 'listed-a', 'Put only names its item');
    retire('listed-kit');
    // Its Whole plugin box on the same line, Put all items here: the whole placement into Pi, aimed at Pi alone, with no item.
    turnCalls.length = 0;
    confirmScope(findById(drawTab('skills', 'copilot-cli'), `line-all-${listedKey}-pi-cli`) ?? findById(opened('copilot-cli', listedKey), `line-all-${listedKey}-pi-cli`));
    for (let round = 0; round < 10 && !told(); round++) await settled();
    assert.deepEqual([turnCalls[0]?.slice(0, 4), turnCalls[0]?.[5]], [['/listed-mkt', 'listed-kit', 'let-in', 'pi-cli'], undefined]);
    app.outcome = undefined;
    retire('listed-kit');
    // Pressed there and left for the Library before it ends: said in the status bar, not on the Library; told on that tab on his return.
    app.outcome = undefined;
    turnCalls.length = 0;
    press(findById(drawTab('skills', 'copilot-cli'), `line-${listedKey}-pi-cli`));
    Object.assign(app, { page: 'library' });
    for (let round = 0; round < 10 && !resultOn('pi-cli', item, target); round++) await settled();
    assert.equal(app.outcome, undefined, 'nothing told on the Library');
    Object.assign(app, { page: 'harnesses' });
    claimWaitingOutcome();
    const back = app.outcome as Outcome | undefined;
    assert.deepEqual([back?.tool, back?.tab, back?.plugins], ['copilot-cli', 'skills', ['listed-kit@/listed-mkt']]);
    retire('listed-kit');
    // An off plugin whose items have switches of their own: on its own tab, Turn the plugin on ticks its box for that tool alone (let-in).
    turnCalls.length = 0;
    const offKey = 'skills-off-kit@listed-mkt/off-a';
    tab = opened('copilot-cli', offKey);
    const copilotOn = findById(tab, `line-all-${offKey}-copilot-cli`)!;
    assert.equal(textOf(copilotOn), 'Turn on plugin…');
    confirmScope(copilotOn);
    for (let round = 0; round < 10 && !turnCalls.length; round++) await settled();
    assert.deepEqual(turnCalls[0]?.slice(0, 4), ['/listed-mkt', 'off-kit', 'let-in', 'copilot-cli']);
    retire('off-kit');
    // A said line says the item's own state there: listed-a switched off alone in Copilot CLI, its plugin on, is Off.
    app.home!.pluginItems!.find(install => install.tool === 'copilot-cli' && install.plugin === 'listed-kit')!.skillsOff = ['listed-a'];
    tab = opened('claude-cli', listedKey);
    assert.equal(findById(tab, `enable-${listedKey}-copilot-cli`)?.attrs['aria-checked'], 'false');
  });
});

test('a line’s result lands where it was pressed: pressed on Claude Code’s tab, the row opened on Copilot CLI’s tab before it ends draws neither result nor Undo, and Claude Code’s tab tells it on return', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a', target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    const opened = (tool: HarnessId) => { if (!findById(drawTab('skills', tool), `line-${key}-pi-cli`)) press(findById(drawTab('skills', tool), `open-${key}`)); };
    opened('claude-cli');
    let release!: () => void;
    const held = new Promise<void>(done => { release = done; });
    nextTurnPlugin = async () => { await held; return { done: [] }; };
    nextRefresh = async () => app.home!;
    press(findById(drawTab('skills', 'claude-cli'), `line-${key}-pi-cli`));
    await settled();
    Object.assign(app, { harness: 'copilot-cli' });
    opened('copilot-cli');
    release();
    for (let round = 0; round < 10; round++) await settled();
    const copilotTab = drawTab('skills', 'copilot-cli');
    assert.deepEqual([resultOn('pi-cli', item, target), findById(copilotTab, `line-undo-${key}-pi-cli`), app.outcome], [undefined, undefined, undefined]);
    Object.assign(app, { harness: 'claude-cli' });
    claimWaitingOutcome();
    const told = app.outcome as Outcome | undefined;
    assert.deepEqual([told?.tool, told?.tab, told?.act?.label], ['claude-cli', 'skills', 'Undo']);
    nextTurnPlugin = undefined;
    retire('listed-kit');
  });
});

test('a line’s Undo says what its click put back: after Put only, the item it put there; after Put all items here, the plugin’s items', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a', target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    const op = { source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'pi-cli' as HarnessId };
    const report = (outcome: string, message: string) => ({ tool: 'pi-cli', outcome, changed: true, message, runs: [] });
    nextRefresh = async () => app.home!;
    const undone = async (id: string, alone: boolean) => {
      if (!findById(drawTab('skills', 'claude-cli'), `${id}-${key}-pi-cli`)) press(findById(drawTab('skills', 'claude-cli'), `open-${key}`));
      nextTurnPlugin = async () => ({ done: [{ ...op, action: 'install-items', report: report('installed', '1 of its 2 skills is on in Pi.') }], before: null,
        back: [{ ...op, action: 'items-back', items: [], tools: ['pi-cli'], writeIn: 'pi-cli', ...(alone ? { alone: true } : {}) }] });
      (alone ? press : confirmScope)(findById(drawTab('skills', 'claude-cli'), `${id}-${key}-pi-cli`));
      // Told in the tab's header, its line's row drawn anew; once that is closed, on its line.
      const told = () => app.outcome?.plugins?.includes('listed-kit@/listed-mkt');
      for (let round = 0; round < 10 && !told(); round++) await settled();
      app.outcome = undefined;
      nextUndoPluginTurn = async () => ({ done: [{ ...op, action: 'items-back', report: report('uninstalled', 'Its items are as they were in Pi.') }] });
      resultOn('pi-cli', item, target)!.undo!();
      for (let round = 0; round < 10 && !told(); round++) await settled();
      const words = (app.outcome as Outcome | undefined)?.text;
      app.outcome = undefined;
      retire('listed-kit');
      return words;
    };
    assert.equal(await undone('line', true), 'Undone: listed-a is out of Pi again.');
    assert.equal(await undone('line-all', false), 'Undone: listed-kit’s items are out of Pi again.');
    nextTurnPlugin = undefined;
    nextUndoPluginTurn = undefined;
  });
});

test('a result pressed in the Library whose run reached another tool too keeps its Undo there: the same line on a tool’s tab draws neither result nor Undo', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a', target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 530 });
    openKind('skills');
    press(findById(libraryTable() as unknown as FakeNode, `open-${key}`));
    drawnTree = libraryTable() as unknown as FakeNode;
    // Its run put the item in Pi and took a copy placed alone out of Codex (as a Library Off from the last tool does).
    const step = (tool: HarnessId, outcome: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action: 'plugin-on', report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    nextTurnPlugin = async () => ({ done: [step('pi-cli', 'installed'), step('codex-cli', 'uninstalled')], back: [{ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'pi-cli', action: 'plugin-off' }] });
    nextRefresh = async () => app.home!;
    press(findById(drawnTree, `line-${key}-pi-cli`));
    for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
    app.outcome = undefined;
    assert.ok(resultOn('pi-cli', item, target)?.undo, 'in the Library its line has the result and its Undo');
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 531 });
    press(findById(drawTab('skills', 'claude-cli'), `open-${key}`));
    const tab = drawTab('skills', 'claude-cli');
    assert.deepEqual([resultOn('pi-cli', item, target), findById(tab, `line-undo-${key}-pi-cli`)], [undefined, undefined]);
    nextTurnPlugin = undefined;
    retire('listed-kit');
  });
});

test('a Library result that reached another tool keeps its place across its Undo: an Undo stopped before its first step leaves Undo the rest in the Library, and a tool’s tab draws neither', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a', target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 532 });
    openKind('skills');
    press(findById(libraryTable() as unknown as FakeNode, `open-${key}`));
    drawnTree = libraryTable() as unknown as FakeNode;
    const op = (tool: HarnessId, action: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action });
    const step = (tool: HarnessId, outcome: string) => ({ ...op(tool, 'plugin-on'), report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    nextTurnPlugin = async () => ({ done: [step('pi-cli', 'installed'), step('codex-cli', 'uninstalled')], back: [op('pi-cli', 'plugin-off'), op('codex-cli', 'plugin-on')] });
    nextRefresh = async () => app.home!;
    // Told in the Library's header, as it was pressed there; once that is closed, on its line.
    const told = async () => { for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled(); app.outcome = undefined; };
    press(findById(drawnTree, `line-${key}-pi-cli`));
    await told();
    // Its Undo stops before its first step (the plugins record couldn't be read): both steps are left, for Undo the rest.
    nextUndoPluginTurn = async () => ({ stopped: 'The plugins record couldn’t be read. Nothing was changed.', done: [] });
    resultOn('pi-cli', item, target)!.undo!();
    await told();
    assert.ok(resultOn('pi-cli', item, target)?.rest, 'in the Library its line has Undo the rest');
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 533 });
    press(findById(drawTab('skills', 'claude-cli'), `open-${key}`));
    const tab = drawTab('skills', 'claude-cli');
    assert.deepEqual([resultOn('pi-cli', item, target), findById(tab, `line-undo-${key}-pi-cli`)], [undefined, undefined]);
    nextTurnPlugin = undefined;
    nextUndoPluginTurn = undefined;
    retire('listed-kit');
  });
});

test('a line’s result says what its run did in the tool an earlier result was for: a Library Off that also took Codex’s copy placed alone out never says Codex stays on', async () => {
  await wholePluginTab(async () => {
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 534 });
    const op = (tool: HarnessId, action: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action });
    const step = (tool: HarnessId, action: string, outcome: string) => ({ ...op(tool, action), report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    const aim = (tool: HarnessId, act: LineAim['act'], only = false): LineAim => ({ home: app.home!.home, ...target, tool, act, item, ...(only ? { only: { kind: 'skill' as const, key: 'listed-a' } } : {}) });
    nextRefresh = async () => app.home!;
    // Put only in Codex: its result keeps its Undo.
    nextTurnPlugin = async () => ({ done: [step('codex-cli', 'items-back', 'installed')], back: [op('codex-cli', 'items-back')] });
    // Each told in the Library's header, as it was pressed there; once that is closed, on its line.
    const told = async () => { for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled(); app.outcome = undefined; };
    turnFromLine(aim('codex-cli', 'let-in', true));
    await told();
    assert.ok(resultOn('codex-cli', item, target)?.undo, 'Codex’s line has its result and Undo');
    // Then Off from the last tool it is in, Claude Code, which takes the copy placed alone in Codex out too.
    nextTurnPlugin = async () => ({ done: [step('claude-cli', 'plugin-off', 'plugin-off'), step('codex-cli', 'items-back', 'uninstalled')], back: [op('codex-cli', 'items-back'), op('claude-cli', 'plugin-on')] });
    turnFromLine(aim('claude-cli', 'keep-out'));
    await told();
    const words = resultOn('claude-cli', item, target)?.words ?? '';
    assert.deepEqual([words.includes('Codex stays'), words.includes('taken out of Codex')], [false, true], words);
    nextTurnPlugin = undefined;
    retire('listed-kit');
  });
});

test('a Library item’s own link decides its plugin’s listing: installed from two marketplaces of one name, Codex’s line still puts it there and installs it, from the item’s', async () => {
  const kitIn = (tool: HarnessId, source: string): NonNullable<HomeView['pluginItems']>[number] => ({ tool, plugin: 'kit', source, marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }] });
  const others: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'];
  const fact = makeFact('triage', { on: true, except: others, copies: { 'pi-cli': makeCopy('triage') }, fromSource: { link: pluginLink('kit', 'team') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] } });
  state.home = { ...makeFiveToolHome([fact], { triage: { ...makeItem('triage', true, others), applied: { 'pi-cli': 'h-triage' } } }, [kitIn('claude-cli', '/market-a'), kitIn('copilot-cli', '/market-b')]), readId: 133 } as HomeView;
  const listing = (source: string, linked: boolean) => ({ source, name: 'team', origins: ['central-knot'], sourceLabel: source, kind: 'folder', plugins: [{ name: 'kit', description: '' }],
    states: { kit: { [source === '/market-a' ? 'claude-cli' : 'copilot-cli']: { state: 'installed', version: '1.0.0' } } },
    switches: { kit: { entry: { id: `kit${source}`, source, marketName: 'team', plugin: 'kit', on: true, except: ['codex-cli'] }, tools: { 'codex-cli': { wanted: false, has: 'none', takes: true } } } },
    items: { kit: { lines: [{ kind: 'skill', key: 'triage', name: 'triage', ...(linked ? { state: 'linked', on: true, except: others } : { state: 'not-brought', why: 'another source has it' }) }], on: {}, of: {} } } });
  pluginsView = { home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [listing('/market-a', true), listing('/market-b', false)] } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  try {
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 133, outcome: undefined });
    openKind('skills');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-triage')!.click();
    await new Promise(done => setImmediate(done));
    const tree = libraryTable() as unknown as FakeNode;
    const install = findById(tree, 'line-all-skills-triage-codex-cli');
    assert.deepEqual([findById(tree, 'line-skills-triage-codex-cli')?.attrs.role, install && textOf(install)], ['switch', 'Add more…']);
    turnCalls.length = 0;
    confirmScope(install);
    for (let round = 0; round < 10 && !turnCalls.length; round++) await settled();
    assert.deepEqual(turnCalls[0]?.slice(0, 4), ['/market-a', 'kit', 'let-in', 'codex-cli']);
    retire('kit');
  } finally { pluginsView = null; }
});

test('an opened row’s line leaves out the reload step the header’s band shows for one tool, and keeps it where the band folds several', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a', plugin = 'listed-kit@listed-mkt';
    const claudeLine = () => textOf(findNode(findAll(drawTab('skills', 'claude-cli'), el => el.classList.contains('details-tool'))
      .find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!, el => el.classList.contains('details-tool-line'))!);
    if (!findById(drawTab('skills', 'claude-cli'), `line-${key}-claude-cli`)) press(findById(drawTab('skills', 'claude-cli'), `open-${key}`));
    const change = (tool: HarnessId) => ({ tool, kind: 'skill' as const, key: 'listed-a', on: true, plugin });
    app.outcome = { page: 'harnesses', tool: 'claude-cli', tab: 'skills', text: 'Done.', band: true, reloads: [change('claude-cli')] };
    assert.equal(claudeLine(), '', 'one tool: the band shows its step, the line does not');
    app.outcome = { page: 'harnesses', tool: 'claude-cli', tab: 'skills', text: 'Done.', band: true, reloads: [change('claude-cli'), change('codex-cli')] };
    assert.equal(claudeLine(), 'In Claude Code, type /reload-plugins.', 'several, folded in the band: the line says its own');
    app.outcome = undefined;
  });
});

test('on a tool’s tab, a Library item Off that the tool still has through its plugin sits under Only through a plugin, beside the plugins’ own rows; in the Library it stays under Off', () => {
  const pluginItems = kitOnlyInClaude(140);
  const fact = makeFact('triage', { on: false, except: [], fromSource: { link: pluginLink('kit', 'team') }, plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team', name: 'triage' } } });
  state.home = { ...makeFiveToolHome([fact], { triage: { ...makeItem('triage', false), unplaced: true } }, pluginItems), readId: 140 } as HomeView;
  const sectionOfRow = (tree: FakeNode) => {
    const group = findAll(tree, el => el.attrs.role === 'rowgroup').find(each => !!findNode(each, n => n.attrs['data-key'] === 'skills-triage'));
    return group && findNode(group, n => n.classList.contains('ov-section'))?.attrs['data-section'];
  };
  try {
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 140, outcome: undefined });
    const tab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.deepEqual([sectionOfRow(tab), textOf(findNode(findAll(tab, el => el.attrs.role === 'rowgroup').find(each => !!findNode(each, n => n.attrs['data-key'] === 'skills-triage'))!, n => n.classList.contains('ov-section-title'))!)],
      ['plugins', 'From plugins']);
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 141 });
    openKind('skills');
    assert.equal(sectionOfRow(libraryTable() as unknown as FakeNode), 'off');
  } finally { pluginsView = null; market.read.state = 'reading'; }
});

test('a line pressed in the Library is aimed at the Library: its result told there, with no tab', async () => {
  await wholePluginTab(async () => {
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 520 });
    openKind('skills');
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    press(findById(libraryTable() as unknown as FakeNode, `open-${key}`));
    drawnTree = libraryTable() as unknown as FakeNode;
    nextRefresh = async () => app.home!;
    press(findById(drawnTree, `line-${key}-pi-cli`));
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' };
    for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
    assert.deepEqual([app.outcome?.page, app.outcome?.tool, app.outcome?.tab], ['library', undefined, undefined]);
    app.outcome = undefined;
    assert.equal(resultOn('pi-cli', { kind: 'skill', name: 'listed-a' }, target)?.at?.page, 'library');
    retire('listed-kit');
  });
});

test('on a tool’s tab a plugin that is one item alone keeps its Whole plugin switch, and its click is that tool’s own setting too, never the plugins record’s turn', async () => {
  await wholePluginTab(async drawTab => {
    const soloKey = 'skills-solo-kit@listed-mkt/solo-a';
    press(findById(drawTab('skills', 'claude-cli'), `open-${soloKey}`));
    const solo = findById(drawTab('skills', 'claude-cli'), `enable-${soloKey}-claude-cli`)!;
    assert.equal(solo.attrs.role, 'switch');
    nextRefresh = async () => app.home!;
    confirmScope(solo);
    await settled();
    assert.deepEqual([sentToMain.plugins, turnCalls], [['solo-kit whole-off claude-cli /listed-mkt'], []]);
  });
});

test('the In each tool (?) card of a plugin no marketplace here lists names, on its opened row, each tool it is installed in once, with each version where they differ, an older copy without this item too', async () => {
  await wholePluginTab(async drawTab => {
    const versKey = 'skills-vers-kit@vers-mkt/vers-a';
    press(findById(drawTab('skills', 'claude-cli'), `open-${versKey}`));
    const card = findAll(findById(drawTab('skills', 'claude-cli'), `shared-${versKey}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    assert.deepEqual(card.filter(line => /vers-mkt|0\.3\.0/.test(line)), [
      'Installed in Claude Code 0.3.0 and Copilot CLI 0.2.0 from the marketplace “vers-mkt”, which isn’t added in Central Knot or in those tools now, so the plugin has no page here. Each tool’s own plugin commands update or remove it.']);
  });
});

test('W14: docked revealHandoff tracks both list and dock scrollTop — wheeling list cancels second alignment, while zero user scroll re-aligns dock on detail settlement', async () => {
  await withLiveLibraryDom(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px' });
    const runDockedCase = async (visit: number, readId: number, wheelListBetweenFrames: boolean) => {
      let listScroll = 200, dockScroll = 0;
      let rowRect = { top: 100, bottom: 140, height: 40 }, resRect = { top: 480, bottom: 520, height: 40 };
      const applyGeometry = () => {
        if (!drawnTree) return;
        const rowEl = drawnTree.querySelector('.ov-row[data-key="skills-triage"]');
        const listEl = rowEl?.closest('.scroll');
        const resEl = drawnTree.querySelector('[data-result="copilot-cli:skill:triage"]');
        const resBox = resEl?.closest('.details-tool-results') ?? resEl;
        const dockEl = resBox?.closest('.scroll');
        if (listEl) { listEl.rect = { top: 150, bottom: 450, height: 300 }; listEl.scrollTop = listScroll; }
        if (dockEl && dockEl !== listEl) { dockEl.rect = { top: 150, bottom: 450, height: 300 }; dockEl.scrollTop = dockScroll; }
        if (rowEl) rowEl.rect = { ...rowRect };
        if (resBox) resBox.rect = { ...resRect };
      };
      setRenderer(() => keepingFocus(() => { drawnTree = libraryTable() as unknown as FakeNode; applyGeometry(); }));
      const pluginItems = kitOnlyInClaude(readId);
      pluginsView!.marketplaces[0]!.states.kit!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/kit', version: '2.0.0' };
      pluginsView!.marketplaces[0]!.switches!.kit!.tools['claude-cli'] = { wanted: true, has: 'whole', takes: true };
      market.details.clear();
      market.previous.clear();
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit, outcome: undefined, busy: undefined, wide: true });
      openKind('skills');
      const from = 'skills-kit@team/triage';
      let resolveDetail!: (value: Awaited<ReturnType<NonNullable<typeof nextPluginDetail>>>) => void;
      nextPluginDetail = () => new Promise(done => { resolveDetail = done; });
      nextTurnPlugin = async () => ({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }], back: [] });
      nextRefresh = async () => triagePutInCopilot(pluginItems, readId + 1);
      // Pre-open plugin row and start Put only while holding pluginDetail open.
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      frames.length = 0;
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      applyGeometry();
      // Frame 1 aligns both list (pullUp 50 -> 150) and dock (520 - 450 + 12 = 82).
      assert.ok(frames.length >= 1, 'frame 1 scheduled');
      const f1 = frames.splice(0);
      for (const fn of f1) fn();
      const rowEl1 = drawnTree!.querySelector('.ov-row[data-key="skills-triage"]')!;
      const listEl1 = rowEl1.closest('.scroll')!;
      const dockEl1 = drawnTree!.querySelector('[data-result="copilot-cli:skill:triage"]')!.closest('.scroll')!;
      assert.notEqual(dockEl1, listEl1, 'docked mode has independent list and dock scrollers');
      assert.equal(listEl1.scrollTop, 150, 'frame 1 reveals canonical row in list');
      assert.equal(dockEl1.scrollTop, 82, 'frame 1 reveals result in independent dock scroller');
      listScroll = listEl1.scrollTop;
      dockScroll = dockEl1.scrollTop;
      // Between frame 1 and async pluginDetail settlement, simulate user wheeling list (or leaving both untouched).
      if (wheelListBetweenFrames) {
        listScroll = 420;
        rowRect = { top: 50, bottom: 90, height: 40 };
      } else {
        rowRect = { top: 150, bottom: 190, height: 40 };
      }
      resRect = { top: 445, bottom: 470, height: 25 };
      resolveDetail({ offered: true, offeredItems: { skills: ['triage'] } } as unknown as Parameters<typeof resolveDetail>[0]);
      await settled();
      assert.ok(frames.length >= 1, 'frame 2 scheduled on detail settlement');
      const f2 = frames.splice(0);
      for (const fn of f2) fn();
      const listEl2 = drawnTree!.querySelector('.ov-row[data-key="skills-triage"]')!.closest('.scroll')!;
      const dockEl2 = drawnTree!.querySelector('[data-result="copilot-cli:skill:triage"]')!.closest('.scroll')!;
      return { listTop: listEl2.scrollTop, dockTop: dockEl2.scrollTop };
    };
    try {
      const wheeled = await runDockedCase(130, 130, true);
      assert.deepEqual(wheeled, { listTop: 420, dockTop: 82 }, 'wheeling list in docked mode cancels the second alignment without pulling list back');
      const settledDock = await runDockedCase(132, 134, false);
      assert.deepEqual(settledDock, { listTop: 150, dockTop: 114 }, 'without user scroll in docked mode, second alignment scrolls dock to reveal expanded result');
    } finally {
      state.wide = false;
      nextPluginDetail = undefined;
      nextTurnPlugin = undefined;
      nextRefresh = undefined;
      pluginsView = null;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('A Put only’s result is placed by what the page’s scroll to its new row found: wholly in view after it, on its line; taller than its dock, still cut after it, in the header', async () => {
  await withLiveLibraryDom(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px' });
    /** Put only triage in Copilot CLI with its result drawn at `resRect` in a dock from 150 to 450 px: where the result is after frame 1's scroll. */
    const putOnly = async (visit: number, readId: number, resRect: { top: number; bottom: number; height: number }) => {
      const applyGeometry = () => {
        if (!drawnTree) return;
        const rowEl = drawnTree.querySelector('.ov-row[data-key="skills-triage"]'), listEl = rowEl?.closest('.scroll');
        const resEl = drawnTree.querySelector('[data-result="copilot-cli:skill:triage"]'), resBox = resEl?.closest('.details-tool-results') ?? resEl, dockEl = resBox?.closest('.scroll');
        if (listEl) { listEl.rect = { top: 150, bottom: 450, height: 300 }; listEl.scrollTop = 200; }
        if (dockEl && dockEl !== listEl) { dockEl.rect = { top: 150, bottom: 450, height: 300 }; dockEl.scrollTop = 0; }
        if (rowEl) rowEl.rect = { top: 160, bottom: 200, height: 40 };
        if (resBox) resBox.rect = { ...resRect };
      };
      setRenderer(() => keepingFocus(() => { drawnTree = libraryTable() as unknown as FakeNode; applyGeometry(); }));
      const pluginItems = kitOnlyInClaude(readId);
      pluginsView!.marketplaces[0]!.states.kit!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/kit', version: '2.0.0' };
      pluginsView!.marketplaces[0]!.switches!.kit!.tools['claude-cli'] = { wanted: true, has: 'whole', takes: true };
      market.details.clear();
      market.previous.clear();
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit, outcome: undefined, busy: undefined, wide: true });
      openKind('skills');
      const from = 'skills-kit@team/triage';
      nextPluginDetail = async () => ({ offered: true, offeredItems: { skills: ['triage'] } }) as unknown as Awaited<ReturnType<NonNullable<typeof nextPluginDetail>>>;
      nextTurnPlugin = async () => ({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }], back: [] });
      nextRefresh = async () => triagePutInCopilot(pluginItems, readId + 1);
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      frames.length = 0;
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      applyGeometry();
      // Frame 1's scroll places the result; a later frame (its plugin's detail read) only aligns again.
      for (let round = 0; round < 5 && frames.length; round++) { for (const fn of frames.splice(0)) fn(); await settled(); }
      return { header: state.outcome?.text?.startsWith('triage: put in Copilot CLI') ?? false, line: !!resultOn('copilot-cli', { kind: 'skill', name: 'triage' }, { plugin: 'kit', marketName: 'team', source: '/market' }) };
    };
    try {
      assert.deepEqual(await putOnly(140, 140, { top: 480, bottom: 520, height: 40 }), { header: false, line: true }, 'below the dock as drawn, wholly in view after the dock scrolls 82 px: on its line');
      assert.deepEqual(await putOnly(142, 144, { top: 480, bottom: 820, height: 340 }), { header: true, line: false }, 'taller than the dock: still cut after its scroll, so in the header');
    } finally {
      state.wide = false;
      nextPluginDetail = undefined;
      nextTurnPlugin = undefined;
      nextRefresh = undefined;
      pluginsView = null;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('opened plugin skill and agent: single-item placement an Off switch under This <kind>, the plugin’s box under Whole plugin (ticked, unticked, Install), Uninstall… beside it', async () => {
  const pluginItems: HomeView['pluginItems'] = [{
    tool: 'claude-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '0.4.1', off: false, listed: true,
    items: [
      { kind: 'skill', name: 'release-notes', description: 'Drafts release notes.', path: 'skills/release-notes', keyName: 'release-notes' },
      { kind: 'agent', name: 'release-reviewer', description: 'Reviews releases.', path: 'agents/release-reviewer.md', keyName: 'release-reviewer' },
    ],
    hooks: [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 1 }],
  }];
  state.home = { ...makeFiveToolHome([], {}, pluginItems), readId: 201 } as HomeView;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [{
        name: 'release-helper', displayName: 'Release Helper', description: '',
        components: { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'release-helper': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/release-helper', version: '0.4.1' } } },
      switches: {
        'release-helper': {
          entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
          tools: {
            'claude-cli': { wanted: true, has: 'whole', takes: true },
            'copilot-cli': { wanted: false, has: 'none', takes: true },
            'codex-cli': { wanted: false, has: 'none', takes: true },
            'pi-cli': { wanted: false, has: 'none', takes: true },
          },
        },
      },
    }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  const prevUsage = state.usage;
  state.usage = { state: 'failed', gen: 1 };
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 201, outcome: undefined, busy: undefined });
  openKind('all');
  try {
    const skillRowId = 'skills-release-helper@team/release-notes';
    findById(libraryTable() as unknown as FakeNode, `open-${skillRowId}`)!.click();
    await new Promise(done => setImmediate(done));
    const tree = libraryTable() as unknown as FakeNode;
    // Copilot CLI single-skill placement renders an Off switch with full accessible label, placement title/description, and compact single-skill cue.
    const copilotCtrl = findById(tree, `line-${skillRowId}-copilot-cli`)!;
    assert.equal(copilotCtrl.attrs.role, 'switch');
    assert.equal(copilotCtrl.attrs['aria-checked'], 'false');
    assert.equal(copilotCtrl.attrs['aria-label'], 'Put only release-notes here');
    assert.equal(copilotCtrl.attrs.title, 'Puts only release-notes into Copilot CLI, following release-helper.');
    assert.equal(copilotCtrl.attrs['aria-description'], 'Puts only release-notes into Copilot CLI, following release-helper.');
    assert.equal(copilotCtrl.classList.contains('tool-switch'), true, 'Library single-item button.tool-switch holds both word and track so hovering Off shows tooltip');
    assert.equal(textOf(findNode(copilotCtrl, el => el.classList.contains('tool-switch-word'))!), 'Off');
    const copilotLine = findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    assert.equal(textOf(findNode(copilotLine, el => el.classList.contains('details-tool-line'))!), '');
    assert.equal(textOf(findById(cellOf(copilotLine, 'whole')!, `line-all-${skillRowId}-copilot-cli`)!), 'Add more…');

    // Select mode preserves the disabled reason on the native button.tool-switch holding both word and track.
    startSelecting();
    const selSwitch = findById(libraryTable() as unknown as FakeNode, `line-${skillRowId}-copilot-cli`)!;
    assert.equal(selSwitch.hasAttribute('disabled'), true);
    assert.equal(selSwitch.attrs['aria-label'], 'Put only release-notes here');
    assert.equal(selSwitch.attrs.title, 'Done ends selecting');
    assert.equal(selSwitch.classList.contains('tool-switch'), true, 'disabled Library button.tool-switch carries whyOff directly for both word and track');
    stopSelecting();

    // On Claude Code's tab Copilot CLI's line acts as in the Library, on Copilot CLI alone: its Put only switch (native button.tool-switch titled on itself), and Install under Whole plugin.
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 202 });
    findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, `open-${skillRowId}`)!.click();
    const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const tabPut = findById(tabTree, `line-${skillRowId}-copilot-cli`)!;
    assert.deepEqual([tabPut.attrs.role, tabPut.classList.contains('tool-switch'), tabPut.attrs.title, tabPut.parent?.attrs.title],
      ['switch', true, 'Puts only release-notes into Copilot CLI, following release-helper.', undefined]);
    const tabCopilotLine = findAll(tabTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    assert.deepEqual([textOf(findNode(tabCopilotLine, el => el.classList.contains('details-tool-line'))!), textOf(findById(tabCopilotLine, `line-all-${skillRowId}-copilot-cli`)!)],
      ['', 'Add more…']);
    Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 201 });

    // Claude Code, on whole: its box ticked and Uninstall… (named by pluginTitle on its hover) under Whole plugin, With plugin under This skill.
    const claudeLine = findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    const claudeWhole = cellOf(claudeLine, 'whole')!;
    assert.deepEqual([textOf(findById(claudeWhole, `uninstall-${skillRowId}-claude-cli`)!), findById(claudeWhole, `uninstall-${skillRowId}-claude-cli`)!.attrs['aria-label']], ['Uninstall…', 'Uninstall Release Helper from Claude Code…']);
    assert.equal(findById(claudeWhole, `line-${skillRowId}-claude-cli`)!.attrs['aria-haspopup'], 'dialog');
    assert.equal(wordIn(cellOf(claudeLine, 'item'))?.[0], 'With plugin');
    assert.equal(findNode(claudeLine, el => el.attrs.role === 'switch'), undefined, 'a whole-only item has no switch of its own');

    // Off: its box unticked, Plugin off; a whole-only Install (his own copy there) is the box alone; an installed Copilot plugin skill
    // without usage keeps Uninstall… under Whole plugin beside an empty .details-tool-line.
    const mp = pluginsView!.marketplaces[0]!;
    mp.states['release-helper']['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/release-helper', version: '0.4.1', off: true } as unknown as typeof mp.states['release-helper']['claude-cli'];
    mp.switches!['release-helper']!.tools['claude-cli'] = { wanted: false, has: 'whole', takes: true };
    state.home!.pluginItems![0]!.off = true;
    const offTree = libraryTable() as unknown as FakeNode;
    const claudeOffLine = findAll(offTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    const claudeOffWhole = cellOf(claudeOffLine, 'whole')!;
    assert.equal(textOf(findById(claudeOffWhole, `line-all-${skillRowId}-claude-cli`)), 'Turn on plugin…');
    assert.equal(textOf(findById(claudeOffWhole, `uninstall-${skillRowId}-claude-cli`)!), 'Uninstall…');
    assert.equal(wordIn(cellOf(claudeOffLine, 'item'))?.[0], 'Plugin off');
    assert.equal(findNode(claudeOffLine, el => el.attrs.role === 'switch'), undefined);
    // Whole-only Install fallback (user's own copy clashes in Copilot CLI -> putOnly omitted) also stays in .details-tool-says.
    state.home!.skills.items = [makeFact('release-notes', { copies: { 'copilot-cli': makeCopy('release-notes') } })];
    const clashTree = libraryTable() as unknown as FakeNode;
    const copilotClash = findAll(clashTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    assert.equal(textOf(findById(cellOf(copilotClash, 'whole')!, `line-all-${skillRowId}-copilot-cli`)!), 'Add more…');
    const clashItem = cellOf(copilotClash, 'item')!;
    assert.equal(findNode(clashItem, el => el.attrs.role === 'switch'), undefined);
    assert.deepEqual(wordIn(clashItem), ['Own copy', 'Copilot CLI has its own copy of release-notes. Adding other items leaves it unchanged.']);
    // Installed Copilot skill with empty line and no usage keeps Uninstall as a direct non-line child of .details-tool-says.
    mp.states['release-helper']['copilot-cli'] = { state: 'installed', path: '/home/.copilot/plugins/release-helper', version: '0.4.1' } as unknown as typeof mp.states['release-helper']['claude-cli'];
    mp.switches!['release-helper']!.entry!.except = ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
    mp.switches!['release-helper']!.tools['copilot-cli'] = { wanted: true, has: 'whole', takes: true };
    state.home = { ...state.home!, skills: { ...state.home!.skills, items: [] }, pluginItems: [...state.home!.pluginItems!, { ...pluginItems[0]!, tool: 'copilot-cli', off: false }] };
    const copilotInstalledTree = libraryTable() as unknown as FakeNode;
    const copilotInst = findAll(copilotInstalledTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    const copilotInstSays = findNode(copilotInst, el => el.classList.contains('details-tool-says'))!;
    assert.equal(textOf(findNode(copilotInstSays, el => el.classList.contains('details-tool-line'))!), '');
    assert.equal(findNode(copilotInstSays, el => el.classList.contains('details-usage')), undefined);
    assert.equal(textOf(findById(cellOf(copilotInst, 'whole')!, `uninstall-${skillRowId}-copilot-cli`)!), 'Uninstall…');

    // Non-skill (agent) placement renders the same uniform Off switch with preserved action name, ID, and title.
    const agentRowId = 'agents-release-helper@team/release-reviewer';
    findById(libraryTable() as unknown as FakeNode, `open-${agentRowId}`)!.click();
    await new Promise(done => setImmediate(done));
    const agentTree = libraryTable() as unknown as FakeNode;
    const codexAgentCtrl = findById(agentTree, `line-${agentRowId}-codex-cli`)!;
    assert.equal(codexAgentCtrl.attrs.role, 'switch', 'agent placement uses uniform Off switch');
    assert.equal(codexAgentCtrl.attrs['aria-checked'], 'false');
    assert.equal(codexAgentCtrl.attrs['aria-label'], 'Put only release-reviewer here');
    assert.equal(codexAgentCtrl.attrs.title, 'Puts only release-reviewer into Codex, following release-helper.');
    assert.ok(findNode(agentTree, el => el.classList.contains('line-cell-item') && el.contains(codexAgentCtrl)), 'agent placement stays under This agent');
  } finally {
    stopSelecting();
    state.usage = prevUsage;
    pluginsView = null;
  }
});

test('opened Library Skills suppresses exact cardless OpenCode mirror on Claude Code, omits duplicate state word, moves routine standalone Off forecast behind In each tool (?), and moves full Files link to both reader paths', async () => {
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const claudeCopy = { hash: 'h-1', directory: '/home/.claude/skills/bench', rootLabel: '', folder: 'bench', lines: 4, modified: '2026-10-01T00:00:00.000Z', summary: 'Bench.', writable: true };
  const mkItem = (key: string, on: boolean, except: HarnessId[] = []): LibraryItem => ({ ...makeItem(key, on, except), applied: on ? { 'claude-cli': 'h-1' } : {} });
  const sharedFact: LibraryFacts = {
    key: 'bench', name: 'bench', description: 'Bench.', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'],
    copies: { 'claude-cli': claudeCopy }, cannot: {}, edited: [],
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder.' },
    readsFrom: { 'opencode-cli': 'claude-cli' }, readBy: { 'claude-cli': ['opencode-cli'] },
    loads: { 'opencode-cli': { folder: 'bench', name: 'bench', skillFile: '/home/.claude/skills/bench/SKILL.md', in: 'claude-cli', switchedOff: false } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  };
  const multiReaderFact: LibraryFacts = {
    ...sharedFact, key: 'multi', name: 'multi',
    readsFrom: { 'opencode-cli': 'claude-cli', 'pi-cli': 'claude-cli' }, readBy: { 'claude-cli': ['opencode-cli', 'pi-cli'] },
  };
  const offPlainFact: LibraryFacts = {
    key: 'off-plain', name: 'off-plain', description: 'Plain off.', on: false, except: [], copies: {}, cannot: {}, edited: [],
  };
  const offPartialFact: LibraryFacts = {
    key: 'off-partial', name: 'off-partial', description: 'Partial off.', on: false, except: ['codex-cli', 'pi-cli'], copies: {}, cannot: {}, edited: [],
  };
  const unreadableFound: LibraryFacts = {
    key: 'bad-found', name: 'bad-found', description: '', on: false, except: [], copies: {}, cannot: { 'claude-cli': 'Unreadable.' }, edited: [],
  };
  const baseHome = makeFiveToolHome([sharedFact, multiReaderFact, offPlainFact, offPartialFact, unreadableFound], {
    bench: mkItem('bench', true, sharedFact.except), multi: mkItem('multi', true, multiReaderFact.except),
    'off-plain': mkItem('off-plain', false), 'off-partial': mkItem('off-partial', false, ['codex-cli', 'pi-cli']),
  });
  state.home = { ...baseHome, sync: { ...baseHome.sync, managed: six }, skills: { ...baseHome.skills, tools: six, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 202, outcome: undefined, busy: undefined });
  openKind('skills');

  // 1. Observed OpenCode reader: Claude Code suppresses exact OpenCode mirror while keeping switch aria-label; OpenCode shows quiet Via Claude in the switch's place.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-bench')!.click();
  const benchTree = libraryTable() as unknown as FakeNode;
  const toolOf = (tree: FakeNode, label: string) => findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === label)!;
  const claudeRow = toolOf(benchTree, 'Claude Code'), ocRow = toolOf(benchTree, 'OpenCode');
  assert.equal(textOf(findNode(claudeRow, el => el.classList.contains('details-tool-line'))!), '', 'exact OpenCode mirror suppressed on Claude Code');
  assert.match(findById(claudeRow, 'enable-skills-bench-claude-cli')!.attrs['aria-label'] ?? '', /OpenCode reads it from there too\./);
  assert.equal(findNode(ocRow, el => el.classList.contains('tool-switch-word-own')), undefined, 'OpenCode receiving row omits duplicate Another way word');
  assert.equal(textOf(findNode(ocRow, el => el.classList.contains('details-tool-line'))!), '', 'OpenCode middle stays clear once Via Claude stands in the switch place');
  assert.equal(textOf(findById(ocRow, 'line-state-skills-bench-opencode-cli')!), 'Via Claude');
  // Footer omits redundant Files and contents link.
  assert.equal(findById(benchTree, 'files-skills-bench'), undefined, 'opened details footer removes Files and contents link');

  // 2. Multi-reader note is preserved on Claude Code.
  findById(benchTree, 'open-skills-multi')!.click();
  const multiClaude = toolOf(libraryTable() as unknown as FakeNode, 'Claude Code');
  assert.ok(textOf(findNode(multiClaude, el => el.classList.contains('details-tool-line'))!).includes('Also read by Pi and OpenCode'));

  // 3. Routine standalone Off forecast lives behind In each tool (?) and no opened row draws bold .details-status; partial Off keeps back-in tools on its switch hover.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-off-plain')!.click();
  const offPlainTree = libraryTable() as unknown as FakeNode;
  const offPlainHead = findNode(offPlainTree, el => el.classList.contains('details-head'))!;
  assert.equal(findNode(offPlainHead, el => el.classList.contains('details-status')), undefined, 'plain Off row omits standing forecast above description');
  assert.equal((offPlainHead.children[0] as FakeNode)?.classList.contains('details-description'), true, 'plain Off row puts description first');
  assert.equal(textOf(offPlainHead.children[0] as FakeNode), 'Plain off.');
  assert.ok(textOf(findById(offPlainTree, 'shared-skills-off-plain-card')!).includes('On puts it in each tool below that can take it.'), 'routine Off forecast lives in In each tool (?) card');
  assert.equal(findById(offPlainTree, 'switch-skills-off-plain')!.attrs['aria-label'], 'off-plain: off, in Central Knot only. Click to put it in each tool that can take it.');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-off-partial')!.click();
  const offPartialTree = libraryTable() as unknown as FakeNode;
  assert.equal(findNode(offPartialTree, el => el.classList.contains('details-status')), undefined, 'partial Off row also omits bold .details-status');
  assert.match(findById(offPartialTree, 'switch-skills-off-partial')!.attrs['aria-label'] ?? '', /Click to put it back in Claude Code, Copilot CLI, OpenCode and Antigravity\./);

  // 4. Both ordinary matrix reader paths (collapsed row AND openedPart expanded/docked, on Library AND tool Skills tab) include full Files link.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-off-partial')!.click(); // close
  findById(libraryTable() as unknown as FakeNode, 'file-skills-bench')!.click();
  await new Promise(done => setImmediate(done));
  const collapsedFileTree = libraryTable() as unknown as FakeNode;
  const collapsedFull = findById(collapsedFileTree, 'files-skills-bench');
  assert.ok(collapsedFull && findNode(collapsedFileTree, el => el.classList.contains('file-open-controls'))?.contains(collapsedFull), 'collapsed row reader has full Files link');
  assert.ok(findNode(collapsedFileTree, el => el.classList.contains('details-row-file')), 'collapsed row reader carries scoped .details-row-file');
  findById(collapsedFileTree, 'file-skills-bench')!.click(); // close file

  findById(libraryTable() as unknown as FakeNode, 'open-skills-bench')!.click();
  findById(libraryTable() as unknown as FakeNode, 'file-skills-bench')!.click();
  await new Promise(done => setImmediate(done));
  const openedFileTree = libraryTable() as unknown as FakeNode;
  const openedFull = findById(openedFileTree, 'files-skills-bench');
  assert.ok(openedFull && findNode(openedFileTree, el => el.classList.contains('file-to-details')), 'openedPart reader keeps Back to details and full Files link');
  assert.ok(findNode(openedFileTree, el => el.classList.contains('details-row-file')), 'openedPart reader carries scoped .details-row-file');
  openedFull!.click();
  assert.equal(state.libraryView, 'files', 'full Files link opens Files view');
  backFromFiles();
  assert.equal(state.libraryView, 'list', 'Back returns to Library list');

  // Tool Skills tab keeps Claude Code mirror text (suppression is Library-only), omits Library-only .details-row-file on its file readers, and still carries full Files link returning cleanly on Back.
  Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 203 });
  findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'open-skills-bench')!.click();
  const tabOpenTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const tabClaudeRow = toolOf(tabOpenTree, 'Claude Code');
  assert.ok(textOf(findNode(tabClaudeRow, el => el.classList.contains('details-tool-line'))!).includes('Also read by OpenCode'), 'Harness tab does not strip Claude Code mirror text');
  findById(tabOpenTree, 'file-skills-bench')!.click();
  await new Promise(done => setImmediate(done));
  const tabOpenedFileTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  assert.ok(findById(tabOpenedFileTree, 'files-skills-bench'), 'Skills tab expanded reader keeps full Files link');
  assert.equal(findNode(tabOpenedFileTree, el => el.classList.contains('details-row-file')), undefined, 'Skills tab expanded reader omits Library-only .details-row-file');
  findById(tabOpenedFileTree, 'file-skills-bench')!.click();
  findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'open-skills-bench')!.click();
  findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'file-skills-bench')!.click();
  await new Promise(done => setImmediate(done));
  const tabFileTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  const tabFull = findById(tabFileTree, 'files-skills-bench');
  assert.ok(tabFull, 'Skills tab collapsed reader has full Files link');
  assert.equal(findNode(tabFileTree, el => el.classList.contains('details-row-file')), undefined, 'Skills tab collapsed reader omits Library-only .details-row-file');
  tabFull!.click();
  assert.deepEqual([state.page, state.libraryView], ['library', 'files']);
  backFromFiles();
  assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'claude-cli', 'skills']);
});

test('W15 PR3B: Name-sort suppresses negative usage stamps on collapsed Found/Plugin rows while Off-everywhere rows stay blank, bulk Delete includes profile note on question & named success (not zero change), and Claude Skills lifts OpenCode Off note & renames sections', async () => {
  const { onSkill, library } = installFiveToolFixture();
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const foundSkill = makeFact('beta', {
    copies: { 'claude-cli': makeCopy('beta') },
    takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-beta', at: Date.parse(OLD_AT) }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h-beta', at: Date.parse(OLD_AT) }, chosen: false } },
  });
  const offWithReader: LibraryFacts = makeFact('off-read', { readBy: { 'claude-cli': ['opencode-cli'] } });
  const offNoReader: LibraryFacts = makeFact('off-plain');
  const pluginItems: HomeView['pluginItems'] = [{
    tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'skill', name: 'plug-skill', description: 'Plug.', path: 'skills/plug-skill', keyName: 'plug-skill' }],
  }];
  const baseHome = makeFiveToolHome([onSkill, foundSkill, offWithReader, offNoReader], {
    alpha: library.alpha, 'off-read': makeItem('off-read', false), 'off-plain': makeItem('off-plain', false),
  }, pluginItems);
  const prevUsage = state.usage;
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const flagStore = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => flagStore.get(k) ?? null,
      setItem: (k: string, v: string) => { flagStore.set(k, v); },
      removeItem: (k: string) => { flagStore.delete(k); },
    },
  });
  state.home = { ...baseHome, sync: { ...baseHome.sync, managed: six }, skills: { ...baseHome.skills, tools: six, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
  state.usage = { state: 'ready', gen: 2, data: { at: '2026-11-28T08:44:00.000Z', tools: [{ tool: 'claude-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] }] } };
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 204, outcome: undefined, busy: undefined });
  openKind('skills');

  try {
    const usedText = (tree: FakeNode, key: string) => {
      const rowEl = findAll(tree, el => el.attrs['data-key'] === key)[0]!;
      const cell = findNode(rowEl, el => el.classList.contains('ov-used'))!;
      return { text: textOf(cell), title: cell.attrs.title };
    };
    // 1. Collapsed Name sort: On row keeps "no use seen", Found / Only through a plugin / Off suppress negative stamps while keeping .ov-used cell.
    const nameTree = libraryTable() as unknown as FakeNode;
    assert.equal(usedText(nameTree, 'skills-alpha').text, 'no use seen', 'On row keeps negative stamp under Name sort');
    assert.deepEqual(usedText(nameTree, 'skills-beta'), { text: '', title: undefined }, 'collapsed Found row suppresses negative stamp under Name sort');
    assert.deepEqual(usedText(nameTree, 'skills-kit@team/plug-skill'), { text: '', title: undefined }, 'collapsed plugin row suppresses negative stamp under Name sort');
    assert.deepEqual(usedText(nameTree, 'skills-off-read'), { text: '', title: undefined }, 'collapsed Off row suppresses negative stamp under Name sort');

    // Off-everywhere rows with no recent use stay blank in .ov-used (never showing "use unknown") when opened, with file open, under Last used, and under Find;
    // Found rows in a tracked tool still restore "no use seen".
    findById(nameTree, 'open-skills-off-read')!.click();
    assert.deepEqual(usedText(libraryTable() as unknown as FakeNode, 'skills-off-read'), { text: '', title: undefined }, 'open Off-everywhere row stays blank instead of use unknown');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-off-read')!.click();
    findById(libraryTable() as unknown as FakeNode, 'file-skills-off-read')!.click();
    assert.deepEqual(usedText(libraryTable() as unknown as FakeNode, 'skills-off-read'), { text: '', title: undefined }, 'Off-everywhere row with open file stays blank');
    findById(libraryTable() as unknown as FakeNode, 'file-skills-off-read')!.click();
    findById(libraryTable() as unknown as FakeNode, 'open-skills-beta')!.click();
    assert.equal(usedText(libraryTable() as unknown as FakeNode, 'skills-beta').text, 'no use seen', 'open Found row restores no use seen');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-beta')!.click();

    // Non-Name sort (Last used), Library Find (Best match / Results), and unused filter keep Found negative stamps visible while Off-everywhere stays blank.
    const orderSel = findById(libraryTable() as unknown as FakeNode, 'item-order') as FakeNode & { onchange: (e: unknown) => void };
    orderSel.onchange({ target: { value: 'used' } });
    assert.equal(usedText(libraryTable() as unknown as FakeNode, 'skills-beta').text, 'no use seen', 'Last used sort keeps Found negative stamp');
    assert.deepEqual(usedText(libraryTable() as unknown as FakeNode, 'skills-off-read'), { text: '', title: undefined }, 'Last used sort keeps Off-everywhere blank');
    orderSel.onchange({ target: { value: 'name' } });
    nextSearch = async () => ({ ready: true, home: '/tool-page-unit', readId: state.home?.readId, rows: [{ id: 'skills-beta' }, { id: 'skills-off-read' }, { id: 'skills-kit@team/plug-skill' }] });
    (findById(libraryTable() as unknown as FakeNode, 'find') as FakeNode & { oninput: (e: unknown) => void }).oninput({ target: { value: 'b' } });
    await new Promise(done => setTimeout(done, 20));
    const findTree = libraryTable() as unknown as FakeNode;
    assert.equal(usedText(findTree, 'skills-beta').text, 'no use seen', 'Library Find keeps Found negative stamp');
    assert.deepEqual(usedText(findTree, 'skills-off-read'), { text: '', title: undefined }, 'Library Find keeps Off-everywhere blank');
    (findById(findTree, 'find') as FakeNode & { oninput: (e: unknown) => void }).oninput({ target: { value: '' } });
    nextSearch = undefined;

    // 2. Bulk Delete confirmation puts the profiles note in its named help card (not inline text), and zero-change refusal omits it.
    startSelecting();
    findById(libraryTable() as unknown as FakeNode, 'tick-skills-alpha')!.click();
    findById(libraryTable() as unknown as FakeNode, 'select-delete')!.click();
    const askBar = findById(libraryTable() as unknown as FakeNode, 'select-bar')!;
    const copies = findAll(askBar, el => el.classList.contains('select-line'));
    assert.equal(copies.length, 2, 'visible and hidden measuring copies both present');
    assert.equal(copies.some(line => textOf(findNode(line, el => el.classList.contains('select-text'))!).includes('Deleted items stay selected in saved profiles')), false, 'inline delete question omits profile note');
    assert.equal(textOf(findById(askBar, 'select-delete-profiles-info-card')), 'Deleted items stay selected in saved profiles and are skipped until restored.');
    const origApply = window.centralKnot.applySkills;
    (window.centralKnot as { applySkills: unknown }).applySkills = async () => ({ stopped: 'The skills record is damaged.', results: [], reloads: [] });
    nextRefresh = async () => state.home!;
    try {
      findById(askBar, 'select-delete-now')!.click();
      await new Promise(done => setTimeout(done, 20));
      assert.equal(state.outcome?.text?.includes('Deleted items stay selected in saved profiles'), false, 'zero-change bulk Delete omits profile note');
      assert.match(state.outcome?.text ?? '', /Nothing changed\./);
    } finally {
      (window.centralKnot as { applySkills: unknown }).applySkills = origApply;
      nextRefresh = undefined;
    }
    stopSelecting();

    // 3. Claude Code Skills tab: unified headings ("Not in Claude Code", "Off"), qualified OpenCode note in Off (?) card, rows keep switch forecast without repeated tag, and no tool-tab heading Put in order.
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 205 });
    const mixedTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.deepEqual(findAll(mixedTab, el => el.classList.contains('section-jump-link')).map(el => [el.attrs.id, textOf(el)]), [
      ['jump-on', 'On'], ['jump-found', 'Found'], ['jump-plugins', 'From plugins'], ['jump-off', 'Off'],
    ]);
    const mixedOffHead = findAll(mixedTab, el => el.dataset.section === 'off')[0]!;
    const mixedOffCard = findById(mixedOffHead, 'section-off-info-card')!;
    assert.equal(textOf(findNode(mixedOffHead, el => el.classList.contains('ov-section-title'))!), 'Off');
    assert.match(textOf(findNode(mixedOffHead, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads some of them too/);
    assert.ok(textOf(mixedOffCard).includes('If on, OpenCode reads some of them too.'), textOf(mixedOffCard));
    const readRow = findAll(mixedTab, el => el.attrs['data-key'] === 'skills-off-read')[0]!;
    assert.deepEqual(findAll(readRow, el => el.classList.contains('row-tag')).map(textOf), [], 'collapsed Off row omits repeated OpenCode tag');
    assert.match(findById(readRow, 'switch-skills-off-read')!.attrs['aria-label'] ?? '', /OpenCode reads it from there too\./);

    // Other harness tabs keep "Not in <Tool>" and "Off".
    const copilotTab = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
    const copilotOff = findAll(copilotTab, el => el.dataset.section === 'off')[0]!;
    assert.equal(textOf(findNode(copilotOff, el => el.classList.contains('ov-section-title'))!), 'Off');

    // Two eligible Off skills with distinct reader sets (OpenCode vs Pi+OpenCode) say "some of them" in Off card and preserve per-switch forecasts.
    const offReadMulti: LibraryFacts = makeFact('off-read-multi', { readBy: { 'claude-cli': ['pi-cli', 'opencode-cli'] } });
    state.home = { ...baseHome, sync: { ...baseHome.sync, managed: six }, skills: { ...baseHome.skills, tools: six, items: [onSkill, offWithReader, offReadMulti], library: { ...baseHome.skills.library, 'off-read-multi': makeItem('off-read-multi', false) }, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
    const distinctTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const distinctCardText = textOf(findById(distinctTab, 'section-off-info-card')!);
    assert.ok(distinctCardText.includes('If on, Pi and OpenCode read some of them too.'), distinctCardText);
    assert.equal(distinctCardText.includes('read it too'), false, 'distinct eligible reader sets must not emit unqualified union');
    assert.match(findById(distinctTab, 'switch-skills-off-read')!.attrs['aria-label'] ?? '', /OpenCode reads it from there too\./);
    assert.match(findById(distinctTab, 'switch-skills-off-read-multi')!.attrs['aria-label'] ?? '', /Pi and OpenCode read it from there too\./);

    // Unmixed Off section also puts the reader note in the Off card, and pinning a row shows no tool-tab heading Put in order.
    const offRead2: LibraryFacts = makeFact('off-read-2', { readBy: { 'claude-cli': ['opencode-cli'] } });
    state.home = { ...baseHome, sync: { ...baseHome.sync, managed: six }, skills: { ...baseHome.skills, tools: six, items: [onSkill, offWithReader, offRead2], library: { ...baseHome.skills.library, 'off-read-2': makeItem('off-read-2', false) }, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
    let unmixedTab!: FakeNode;
    drawPage(() => { unmixedTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode; });
    assert.ok(textOf(findById(unmixedTab, 'section-off-info-card')!).includes('If on, OpenCode reads them too.'));
    pin(pinnedRows(state.pinned.list), 'skills-off-read', 'off');
    state.home.skills.library['off-read'] = makeItem('off-read', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']);
    state.home.skills.items = [onSkill, { ...offWithReader, on: true, copies: { 'claude-cli': makeCopy('off-read') } }, offRead2];
    let pinnedTab!: FakeNode;
    drawPage(() => { pinnedTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode; });
    const pinnedHeadText = textOf(findAll(pinnedTab, el => el.dataset.section === 'off')[0]!);
    assert.equal(pinnedHeadText.includes('Put in order'), false, 'tool-tab Off heading omits Put in order');
    assert.ok(textOf(findById(pinnedTab, 'section-off-info-card')!).includes('If on, OpenCode reads it too.'));
    assert.match(textOf(findNode(findAll(pinnedTab, el => el.dataset.section === 'off')[0]!, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads it too/);
    assert.match(textOf(findNode(findAll(pinnedTab, el => el.dataset.section === 'off')[0]!, el => el.classList.contains('ov-section-moved'))!), /1 now on/);
    unpin();
  } finally {
    stopSelecting();
    state.usage = prevUsage;
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
});

test('opened Library row usage keeps recent use and unread faults inline, draws clock marks ONLY for older recorded dates on active rows, and hides clocks on rows Off everywhere (library and plugin)', () => {
  const recentAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const olderAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  const onSkill = makeFact('active', {
    on: true,
    except: ['opencode-cli'],
    copies: { 'claude-cli': makeCopy('active'), 'copilot-cli': makeCopy('active'), 'codex-cli': makeCopy('active'), 'pi-cli': makeCopy('active') },
  });
  const offSkill = makeFact('idle-off', { on: false, copies: {} });
  const offPlugin: HomeView['pluginItems'] = [{
    tool: 'claude-cli', plugin: 'quiet-kit', source: '/market', marketName: 'team', version: '1.0.0', off: true, listed: true,
    items: [{ kind: 'skill', name: 'quiet-plug', description: 'Quiet.', path: 'skills/quiet-plug', keyName: 'quiet-plug' }],
  }];
  const baseHome = makeFiveToolHome([onSkill, offSkill], { active: makeItem('active', true, ['opencode-cli']), 'idle-off': makeItem('idle-off', false) }, offPlugin);
  const prevUsage = state.usage;
  state.home = baseHome;
  state.usage = {
    state: 'ready',
    gen: 9,
    data: {
      at: recentAt,
      tools: [
        { tool: 'claude-cli', sessions: 10, recent: 10, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'active', sessions: [0, 1, 2, 3].map(i => Date.parse(recentAt) - i * 60_000), last: recentAt }, { kind: 'skill', name: 'quiet-plug', sessions: [], last: olderAt }] },
        { tool: 'copilot-cli', sessions: 5, recent: 5, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'active', sessions: [], last: olderAt }, { kind: 'skill', name: 'idle-off', sessions: [], last: olderAt }] },
        { tool: 'codex-cli', sessions: 0, recent: 0, from: OLD_AT, skipped: 2, unread: true, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
        { tool: 'pi-cli', sessions: 2, recent: 2, from: OLD_AT, tells: {}, used: [] },
        { tool: 'opencode-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
      ],
    },
  };
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 210, outcome: undefined, busy: undefined });
  openKind('skills');
  try {
    findById(libraryTable() as unknown as FakeNode, 'open-skills-active')!.click();
    const onTree = libraryTable() as unknown as FakeNode;
    // Recent use stays visible inline without an info-mark button.
    const claudeUsage = findById(onTree, 'usage-skills-active-claude-cli')!;
    assert.match(textOf(claudeUsage), /^used 2 days ago · 4 sessions$/);
    assert.equal(findById(claudeUsage, 'usage-info-skills-active-claude-cli'), undefined);
    // Unread fault moves off the line to Codex's focusable label card (no inline use unknown, no redundant native title).
    assert.equal(findById(onTree, 'usage-skills-active-codex-cli'), undefined);
    const codexUnreadCard = findById(onTree, 'usage-unread-skills-active-codex-cli-card')!;
    assert.equal(textOf(codexUnreadCard), 'Codex’s use couldn’t be read: 2 session files couldn’t be read.');
    assert.equal(findById(onTree, 'usage-unread-skills-active-codex-cli')?.attrs.title, undefined);
    // Older recorded date stays inline with a decorative clock (NO button); a tool that has it on and can't tell its use (Pi) says nothing (an unknown is a blank); kept-out / zero use (OpenCode) stays blank.
    const copilotUsage = findById(onTree, 'usage-skills-active-copilot-cli')!;
    assert.equal(findById(onTree, 'usage-info-skills-active-copilot-cli'), undefined);
    assert.match(textOf(copilotUsage), /^last used 5 weeks ago$/);
    assert.ok(findNode(copilotUsage, el => el.tag === 'svg'));
    assert.equal(findById(onTree, 'usage-skills-active-pi-cli'), undefined, 'a tool that has it on and can’t tell its use: blank');
    assert.equal(findById(onTree, 'usage-skills-active-opencode-cli'), undefined, 'zero use / kept-out without date stays blank');

    // Canonical row Off everywhere hides all clocks (including older date) while unread faults live on the tool label.
    findById(onTree, 'open-skills-idle-off')!.click();
    const offTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(offTree, 'usage-skills-idle-off-claude-cli'), undefined);
    assert.equal(findById(offTree, 'usage-skills-idle-off-copilot-cli'), undefined, 'Off-everywhere canonical row draws no clock');
    assert.equal(findById(offTree, 'usage-skills-idle-off-pi-cli'), undefined);
    assert.equal(findById(offTree, 'usage-skills-idle-off-opencode-cli'), undefined);
    assert.equal(findById(offTree, 'usage-skills-idle-off-codex-cli'), undefined);
    assert.equal(textOf(findById(offTree, 'usage-unread-skills-idle-off-codex-cli-card')!), 'Codex’s use couldn’t be read: 2 session files couldn’t be read.');

    // Plugin-only row Off everywhere (!rowItems(row).some(itemOn)) hides clocks by the same rule while unread faults live on the tool label (keyboard-focusable).
    findById(offTree, 'open-skills-quiet-kit@team/quiet-plug')!.click();
    const offPlugTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(offPlugTree, 'usage-skills-quiet-kit@team/quiet-plug-claude-cli'), undefined, 'Off-everywhere plugin row draws no clock');
    assert.equal(findById(offPlugTree, 'usage-skills-quiet-kit@team/quiet-plug-codex-cli'), undefined);
    const plugUnreadBtn = findById(offPlugTree, 'usage-unread-skills-quiet-kit@team/quiet-plug-codex-cli')!;
    assert.equal(plugUnreadBtn.tag, 'button', 'pluginDetails unread fault renders keyboard-focusable infoMark on tool name');
    assert.equal(plugUnreadBtn.attrs.title, undefined);
    assert.equal(textOf(findById(offPlugTree, 'usage-unread-skills-quiet-kit@team/quiet-plug-codex-cli-card')!), 'Codex’s use couldn’t be read: 2 session files couldn’t be read.');
  } finally {
    state.usage = prevUsage;
  }
});

test('Copilot CLI switched-off MCP line drops gear button, folds own settings into state card or In each tool card, and keeps older clock glued beside line text', () => {
  const olderAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  const mcpFact = makeFact('docs', {
    on: true,
    copies: {
      'claude-cli': { ...makeCopy('docs'), ownPart: ['timeout'] },
      'copilot-cli': { ...makeCopy('docs'), ownPart: ['tools'] },
      'codex-cli': makeCopy('docs'),
    },
    switchedOff: ['copilot-cli'],
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli', 'copilot-cli', 'codex-cli'], ownCopy: [] },
  });
  const sharedInstall: HomeView['pluginItems'] = [{
    tool: 'copilot-cli', plugin: 'shared-docs', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
    items: [{ kind: 'mcp', name: 'docs', description: '' }],
  }];
  const base = makeFiveToolHome([], {}, sharedInstall);
  const prevUsage = state.usage;
  state.home = {
    ...base,
    mcp: { ...base.mcp, tools: FIVE, items: [mcpFact], library: { docs: makeItem('docs', true) } },
  } as HomeView;
  state.usage = {
    state: 'ready', gen: 10,
    data: { at: new Date().toISOString(), tools: [{ tool: 'copilot-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'mcp', name: 'docs', sessions: [], last: olderAt }] }] },
  };
  Object.assign(state, { page: 'library', libraryKind: 'mcp', libraryView: 'list', visit: 211, outcome: undefined, busy: undefined });
  openKind('mcp');
  try {
    findById(libraryTable() as unknown as FakeNode, 'open-mcp-docs')!.click();
    let tree = libraryTable() as unknown as FakeNode;
    const copilotRow = findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    // No hand-edit note, no Switched off state word, no standalone gear buttons anywhere.
    assert.equal(findById(tree, 'copilot-off-note-mcp-docs-copilot-cli'), undefined);
    assert.equal(findNode(copilotRow, el => el.classList.contains('tool-switch-word-own')), undefined);
    assert.equal(findById(tree, 'own-info-mcp-docs-copilot-cli'), undefined, 'no gear on Copilot CLI');
    assert.equal(findById(tree, 'own-info-mcp-docs-claude-cli'), undefined, 'no gear on Claude Code');
    assert.ok(findById(tree, 'clear-switch-mcp-docs-copilot-cli'));
    assert.equal(textOf(findById(tree, 'copilot-off-shared-mcp-docs-copilot-cli')!),
      'Also enables “docs” in Copilot CLI plugin shared-docs (shared bare name).');
    // Copilot CLI's own tools setting goes at the end of its state's (?) card (with Let it load beside it); Claude Code's timeout goes into In each tool (?).
    assert.equal(textOf(findById(tree, 'line-info-mcp-docs-copilot-cli-card')!),
      'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Use Let it load here, or turn it back on in Copilot CLI’s own settings. Copilot CLI keeps its own “tools” setting.');
    assert.equal(textOf(findById(tree, 'shared-mcp-docs-card')!),
      'Command, arguments, environment, or URL and headers are shared; the rest stays in each tool’s file. Claude Code keeps its own “timeout” setting.');
    // Older-use date stays inline beside Copilot CLI's non-empty line with decorative clock and NO clock button.
    const copilotUsage = findById(copilotRow, 'usage-mcp-docs-copilot-cli')!;
    assert.match(textOf(copilotUsage), /^last used 5 weeks ago$/);
    assert.ok(findNode(copilotUsage, el => el.tag === 'svg') && !findNode(copilotUsage, el => el.tag === 'button'));
    assert.equal(textOf(findNode(copilotRow, el => el.classList.contains('details-tool-line'))!).includes('last used'), false, 'usage text stays out of .details-tool-line');

    // Without a shared enabled plugin, copilot-off-shared is absent too.
    state.home = { ...state.home, pluginItems: [] } as HomeView;
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, 'copilot-off-shared-mcp-docs-copilot-cli'), undefined);

    // Without a Copilot CLI standalone copy (action not offered), Switched off stands in the switch's place carrying the card.
    const noCopyMcp = { ...mcpFact, copies: { 'claude-cli': makeCopy('docs'), 'codex-cli': makeCopy('docs') } };
    state.home = { ...state.home, mcp: { ...state.home.mcp, items: [noCopyMcp] } } as HomeView;
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(tree, 'clear-switch-mcp-docs-copilot-cli'), undefined);
    assert.equal(textOf(findById(tree, 'line-state-mcp-docs-copilot-cli')!), 'Switched off');
    assert.equal(textOf(findById(tree, 'line-state-mcp-docs-copilot-cli-card')!),
      'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Turn it back on in Copilot CLI’s own settings.');

    // Single-tool home with own settings still draws In each tool (?) so own field names remain reachable.
    state.home = { ...state.home, mcp: { ...state.home.mcp, tools: ['claude-cli'], items: [mcpFact] } } as HomeView;
    tree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findById(tree, 'shared-mcp-docs-card')!),
      'Command, arguments, environment, or URL and headers are shared; the rest stays in each tool’s file. Claude Code keeps its own “timeout” setting.');
  } finally {
    state.usage = prevUsage;
  }
});

test('Add result (turnOn) uses refreshed row facts to name active or awaiting folder readers', async () => {
  const foundSkill = makeFact('style-check', {
    on: false,
    copies: { 'codex-cli': makeCopy('style-check') },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder, so it gets the skill from there once it is on in Claude Code.' },
    readBy: { 'claude-cli': ['opencode-cli'] },
    takeInAnswers: {
      click: { take: { harness: 'codex-cli', hash: 'h-style-check', at: Date.parse(OLD_AT) }, chosen: false },
      rule: { take: { harness: 'codex-cli', hash: 'h-style-check', at: Date.parse(OLD_AT) }, chosen: false },
    },
  });
  const base = makeFiveToolHome([foundSkill], {});
  state.home = base;
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 212, outcome: undefined, busy: undefined });
  openKind('skills');
  const origApply = window.centralKnot.applySkills;
  try {
    // 1. Add succeeds in Claude Code -> refreshed row has readsFrom['opencode-cli'] = 'claude-cli' -> "OpenCode reads Claude Code’s copy."
    (window.centralKnot as { applySkills: unknown }).applySkills = async () => ({ results: [{ item: 'style-check', harness: 'claude-cli', outcome: 'written' }], reloads: [] });
    nextRefresh = async () => makeFiveToolHome([makeFact('style-check', {
      on: true,
      copies: { 'claude-cli': makeCopy('style-check'), 'copilot-cli': makeCopy('style-check'), 'codex-cli': makeCopy('style-check'), 'pi-cli': makeCopy('style-check') },
      readsFrom: { 'opencode-cli': 'claude-cli' },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    })], { 'style-check': makeItem('style-check', true) });
    findById(libraryTable() as unknown as FakeNode, 'add-skills-style-check')!.click();
    await new Promise(done => setTimeout(done, 25));
    assert.equal(state.outcome?.text, 'style-check is in Central Knot now, and on in Claude Code, Copilot CLI, Codex and Pi; OpenCode reads Claude Code’s copy.');

    // 2. Add where Claude Code is blocked (cannot) -> refreshed row has no readsFrom, only readBy -> "OpenCode reads Claude Code’s skills folder once it’s on there."
    endRun();
    const blockedSkill = makeFact('style-check', {
      on: false,
      copies: { 'codex-cli': makeCopy('style-check') },
      cannot: { 'claude-cli': 'Claude Code has a link there.' },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder, so it gets the skill from there once it is on in Claude Code.' },
      readBy: { 'claude-cli': ['opencode-cli'] },
      takeInAnswers: {
        click: { take: { harness: 'codex-cli', hash: 'h-style-check', at: Date.parse(OLD_AT) }, chosen: false },
        rule: { take: { harness: 'codex-cli', hash: 'h-style-check', at: Date.parse(OLD_AT) }, chosen: false },
      },
    });
    state.home = makeFiveToolHome([blockedSkill], {});
    state.outcome = undefined;
    (window.centralKnot as { applySkills: unknown }).applySkills = async () => ({
      results: [
        { item: 'style-check', harness: 'copilot-cli', outcome: 'written' },
        { item: 'style-check', harness: 'codex-cli', outcome: 'written' },
        { item: 'style-check', harness: 'pi-cli', outcome: 'written' },
      ],
      reloads: [],
    });
    nextRefresh = async () => makeFiveToolHome([makeFact('style-check', {
      on: true,
      copies: { 'copilot-cli': makeCopy('style-check'), 'codex-cli': makeCopy('style-check'), 'pi-cli': makeCopy('style-check') },
      cannot: { 'claude-cli': 'Claude Code has a link there.' },
      readBy: { 'claude-cli': ['opencode-cli'] },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s skills folder, so it gets the skill from there once it is on in Claude Code.' },
    })], { 'style-check': makeItem('style-check', true) });
    findById(libraryTable() as unknown as FakeNode, 'add-skills-style-check')!.click();
    await new Promise(done => setTimeout(done, 25));
    assert.equal((state.outcome as Outcome | undefined)?.text, 'style-check is in Central Knot now, and on in Copilot CLI, Codex and Pi; OpenCode reads Claude Code’s skills folder once it’s on there.');
  } finally {
    (window.centralKnot as { applySkills: unknown }).applySkills = origApply;
    nextRefresh = undefined;
  }
});

test('W16 R1: plugin row In each tool card, Claude Code explanation on Uninstall & card (even armed), usage in words, Plugin off, opened head tag, and copilotClearName', async () => {
  const olderAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  const prevUsage = state.usage;
  const pluginItems: HomeView['pluginItems'] = [
    {
      tool: 'claude-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'release-notes', description: 'Notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        { kind: 'agent', name: 'release-reviewer', description: 'Reviews.', path: 'agents/release-reviewer.md', keyName: 'release-reviewer' },
      ],
    },
    {
      tool: 'copilot-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '1.0.0', off: true, listed: true,
      items: [
        { kind: 'skill', name: 'release-notes', description: 'Notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        { kind: 'agent', name: 'release-reviewer', description: 'Reviews.', path: 'agents/release-reviewer.md', keyName: 'release-reviewer' },
      ],
    },
  ];
  const partialSkill = makeFact('partial', {
    on: true,
    except: ['codex-cli', 'pi-cli', 'opencode-cli'],
    copies: { 'claude-cli': makeCopy('partial'), 'copilot-cli': makeCopy('partial') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli', 'copilot-cli'], ownCopy: [] },
  });
  const base = makeFiveToolHome([partialSkill], { partial: makeItem('partial', true, ['codex-cli', 'pi-cli', 'opencode-cli']) }, pluginItems);
  state.home = { ...base, readId: 88 } as HomeView;
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [{ name: 'release-helper', description: '', components: { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '1.0.0' }, 'copilot-cli': { state: 'installed', version: '1.0.0' } } },
      switches: {
        'release-helper': {
          entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
          tools: {
            'claude-cli': { wanted: true, has: 'installed', takes: true },
            'copilot-cli': { wanted: false, has: 'installed', takes: true },
            'codex-cli': { wanted: false, has: 'none', takes: true },
            'pi-cli': { wanted: false, has: 'none', takes: true },
            'opencode-cli': { wanted: false, has: 'none', takes: true },
          },
        },
      },
    }],
  } as unknown as PluginsView;
  resetPageData(market.read);
  market.details.clear();
  market.previous.clear();
  market.asking = undefined;
  setRenderer(() => { libraryTable(); });
  nextPluginDetail = async () => ({
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
    offered: true,
    offeredItems: [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }],
  } as PluginDetail);
  state.usage = {
    state: 'ready', gen: 11,
    data: { at: new Date().toISOString(), tools: [{ tool: 'claude-cli', sessions: 2, recent: 2, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'release-notes', sessions: [], last: olderAt }] }] },
  };
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 215, outcome: undefined, busy: undefined });
  openKind('skills');
  try {
    // 1. Closed partial Library row shows compact "in 2 of 5 tools" (full keep-outs in tooltip); opened row drops routine place tag and tool marks while its tool lines are shown, and restores both when closed.
    const closedTree = libraryTable() as unknown as FakeNode;
    const closedPartial = findAll(closedTree, el => el.attrs['data-key'] === 'skills-partial')[0]!;
    const closedTag = findNode(closedPartial, el => el.classList.contains('row-tag'))!;
    assert.equal(textOf(closedTag), 'in 2 of 5 tools');
    assert.match(closedTag.attrs.title ?? '', /Kept out of Codex, Pi and OpenCode\./);
    findById(closedTree, 'open-skills-partial')!.click();
    const openedTree = libraryTable() as unknown as FakeNode;
    const openedPartial = findAll(openedTree, el => el.attrs['data-key'] === 'skills-partial')[0]!;
    assert.equal(findNode(openedPartial, el => el.classList.contains('row-tag')), undefined);
    assert.equal(findNode(openedPartial, el => el.classList.contains('ov-marks'))?.children.length, 0);
    findById(openedTree, 'open-skills-partial')!.click();
    const reclosedTree = libraryTable() as unknown as FakeNode;
    const reclosedPartial = findAll(reclosedTree, el => el.attrs['data-key'] === 'skills-partial')[0]!;
    const reclosedTag = findNode(reclosedPartial, el => el.classList.contains('row-tag'))!;
    assert.equal(textOf(reclosedTag), 'in 2 of 5 tools');
    assert.equal(reclosedTag.attrs.title, closedTag.attrs.title);

    // 2. Items 1, 2, 4 (usage in words), 5 (Plugin off on an off whole-plugin install):
    const skillRowId = 'skills-release-helper@team/release-notes';
    findById(openedTree, `open-${skillRowId}`)!.click();
    await new Promise(done => setTimeout(done, 25));
    const skillTree = libraryTable() as unknown as FakeNode;
    const claudeUninstall = findById(skillTree, `uninstall-${skillRowId}-claude-cli`)!;
    const claudeExplain = 'Claude Code loads plugins whole: uninstall it to place just this skill here.';
    assert.equal(claudeUninstall.attrs.title, `Uninstall release-helper from Claude Code… ${claudeExplain}`);
    assert.equal(claudeUninstall.attrs['aria-description'], claudeExplain);
    const cardLines = (tree: FakeNode, id: string) => findAll(findById(tree, `shared-${id}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    assert.deepEqual(cardLines(skillTree, skillRowId).slice(1), [
      'This skill: the switch puts only release-notes in that tool or takes it out; a copy put in alone follows release-helper’s updates, and a change you make to it there makes it your own.',
      'With plugin: that tool loads it only with the whole plugin.', claudeExplain]);
    // Older date on Claude Code's line renders inline with decorative clock (no clock button, no .details-tool-tail wrapper).
    const claudeLine = findAll(skillTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    const claudeUsage = findById(claudeLine, `usage-${skillRowId}-claude-cli`)!;
    assert.match(textOf(claudeUsage), /^last used 5 weeks ago$/);
    assert.ok(findNode(claudeUsage, el => el.tag === 'svg') && !findNode(claudeUsage, el => el.tag === 'button'));
    // Copilot CLI has the plugin installed and OFF -> its box unticked, Plugin off under This skill (Item 5), nothing more on the line (Item 6).
    const copilotLine = findAll(skillTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
    assert.equal(wordIn(cellOf(copilotLine, 'item'))?.[0], 'Plugin off');
    assert.equal(textOf(findNode(copilotLine, el => el.classList.contains('details-tool-line'))!), '');
    // Arming Uninstall removes the button, yet In each tool (?) STILL carries Claude Code's explanation (Item 2).
    claudeUninstall.click();
    await new Promise(done => setTimeout(done, 25));
    const armedTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(armedTree, `uninstall-${skillRowId}-claude-cli`), undefined);
    assert.ok(textOf(findById(armedTree, `shared-${skillRowId}-card`)!).includes(claudeExplain), 'explanation stays in In each tool (?) while Uninstall confirm is open');

    // 3. Plugin agent row: Claude Code switch drops "Switches only this agent"; card says what This agent's switch does, where the
    // plugin is installed (that tool's own setting) and elsewhere (a placement alone).
    openKind('agents');
    const agentRowId = 'agents-release-helper@team/release-reviewer';
    findById(libraryTable() as unknown as FakeNode, `open-${agentRowId}`)!.click();
    const agentTree = libraryTable() as unknown as FakeNode;
    const agentClaude = findAll(agentTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!;
    assert.equal(textOf(findNode(agentClaude, el => el.classList.contains('details-tool-line'))!), '');
    assert.deepEqual(cardLines(agentTree, agentRowId).slice(1, 3), [
      'This agent, where release-helper is installed: the switch turns release-reviewer on or off in that tool’s own settings; the plugin’s files stay as they are.',
      'This agent, elsewhere: the switch puts only release-reviewer in that tool or takes it out; a copy put in alone follows release-helper’s updates, and a change you make to it there makes it your own.']);

    // 4. Item 9: single exported copilotClearName rule in librarypages.ts.
    const { copilotClearName } = await import('../src/librarypages.ts') as { copilotClearName?: (row: unknown) => string | undefined };
    assert.equal(typeof copilotClearName, 'function', 'copilotClearName exported from librarypages.ts');
    const mcpOff = makeFact('docs', { on: true, copies: { 'copilot-cli': makeCopy('docs') }, switchedOff: ['copilot-cli'] });
    state.home = { ...state.home, mcp: { ...state.home.mcp, items: [mcpOff] } } as HomeView;
    assert.equal(copilotClearName!({ ...mcpOff, kind: 'mcp' }), 'docs');
    assert.equal(copilotClearName!({ ...mcpOff, kind: 'mcp', switchedOff: [] }), undefined);
    assert.equal(copilotClearName!({ ...mcpOff, kind: 'skills' }), undefined);
    state.home = { ...state.home, mcp: { ...state.home.mcp, items: [{ ...mcpOff, copies: {} }] } } as HomeView;
    assert.equal(copilotClearName!({ ...mcpOff, kind: 'mcp' }), undefined);
  } finally {
    state.usage = prevUsage;
    pluginsView = null;
    nextPluginDetail = undefined;
  }
});

test('W16 last list (Items 1, 2, 3): usage in words with no clock button, row head no recent use seen, Copilot MCP & single-item switch-scope cards, and sole-supplier Claude Code gating', async () => {
  // Item 1a: usedCellWords says "no recent use seen" when an older use exists, "no use seen" otherwise.
  assert.deepEqual((usedCellWords as (f: unknown, o: string, u?: boolean, older?: boolean) => unknown)({ noneSeen: true }, 'name', false, true),
    { text: 'no recent use seen', hover: 'No use seen in 30 days.' });
  assert.deepEqual((usedCellWords as (f: unknown, o: string, u?: boolean, older?: boolean) => unknown)({ noneSeen: true }, 'name', false, false),
    { text: 'no use seen', hover: 'No use seen in 30 days.' });

  const recentAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const olderAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const olderSkill = makeFact('legacy-deploy', {
    on: true,
    copies: { 'claude-cli': makeCopy('legacy-deploy'), 'copilot-cli': makeCopy('legacy-deploy'), 'codex-cli': makeCopy('legacy-deploy'), 'pi-cli': makeCopy('legacy-deploy'), 'antigravity-cli': makeCopy('legacy-deploy') },
  });
  const soleClaudePlugin: HomeView['pluginItems'] = [
    {
      tool: 'claude-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '0.4.1', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'release-notes', description: 'Notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        { kind: 'skill', name: 'changelog-check', description: 'Check.', path: 'skills/changelog-check', keyName: 'changelog-check' },
      ],
    },
    {
      tool: 'claude-cli', plugin: 'solo-kit', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'solo-skill', description: 'Solo.', path: 'skills/solo-skill', keyName: 'solo-skill' }],
    },
    {
      tool: 'copilot-cli', plugin: 'shared-docs', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'mcp', name: 'docs', description: '', runs: 'https://docs.example.test/mcp' }],
    },
  ];
  const baseHome = makeFiveToolHome([olderSkill], { 'legacy-deploy': makeItem('legacy-deploy', true) }, soleClaudePlugin);
  const homeSix: HomeView = {
    ...baseHome,
    sync: { ...baseHome.sync, managed: six },
    skills: { ...baseHome.skills, tools: six },
    mcp: { ...baseHome.mcp, tools: six },
  };
  const prevUsage = state.usage;
  state.home = homeSix;
  state.usage = {
    state: 'ready',
    gen: 20,
    data: {
      at: recentAt,
      tools: [
        { tool: 'claude-cli', sessions: 8, recent: 8, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'legacy-deploy', sessions: [], last: olderAt }] },
        { tool: 'copilot-cli', sessions: 4, recent: 4, from: OLD_AT, tells: { skill: 'sure', mcp: 'seen' }, used: [] },
        { tool: 'codex-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'seen', agent: 'seen', mcp: 'sure' }, used: [] },
        { tool: 'pi-cli', sessions: 0, recent: 0, from: OLD_AT, skipped: 2, unread: true, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
        { tool: 'opencode-cli', sessions: 3, recent: 3, from: OLD_AT, tells: { skill: 'sure', agent: 'sure' }, used: [] },
        // antigravity-cli intentionally omitted (history not read)
      ],
    },
  };
  pluginsView = {
    home: homeSix.home,
    tools: six, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      name: 'team', source: '/market', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [
        { name: 'release-helper', description: 'Helper.', version: '0.4.1', components: { skills: 2, skillNames: ['release-notes', 'changelog-check'], commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
        { name: 'solo-kit', description: 'Solo.', version: '1.0.0', components: { skills: 1, skillNames: ['solo-skill'], commands: 1, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
        { name: 'shared-docs', description: 'Docs.', version: '1.0.0', components: { skills: 0, commands: 0, agents: 0, mcp: 1, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
      ],
      states: {
        'release-helper': { 'claude-cli': { state: 'installed', version: '0.4.1' }, 'copilot-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } },
        'solo-kit': { 'claude-cli': { state: 'installed', version: '1.0.0' }, 'copilot-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } },
        'shared-docs': { 'copilot-cli': { state: 'installed', version: '1.0.0' }, 'claude-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } },
      },
      switches: {
        'release-helper': { entry: { id: 'p1', source: '/market', plugin: 'release-helper', marketName: 'team', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'installed', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } } },
        'solo-kit': { entry: { id: 'p2', source: '/market', plugin: 'solo-kit', marketName: 'team', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'installed', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } } },
        'shared-docs': { entry: { id: 'p3', source: '/market', plugin: 'shared-docs', marketName: 'team', on: true, except: [] }, tools: { 'copilot-cli': { wanted: true, has: 'installed', takes: true }, 'claude-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } } },
      },
    }],
  } as unknown as PluginsView;
  resetPageData(market.read);
  market.details.clear();
  market.previous.clear();
  market.asking = undefined;
  setRenderer(() => { libraryTable(); });
  nextPluginDetail = async (_source, plugin) => ({
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
    offered: true,
    offeredItems: plugin === 'solo-kit'
      ? [{ kind: 'skill', path: 'skills/solo-skill', key: 'solo-skill', name: 'solo-skill' }]
      : [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }],
  } as PluginDetail);
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 220, outcome: undefined, busy: undefined });
  openKind('skills');
  try {
    // Item 1b: opened legacy-deploy row — head says "no recent use seen"; Claude Code shows inline "last used 5 weeks ago" with decorative clock (NO button); Codex & Antigravity, which can't tell, are blank; Copilot CLI (read & none seen) is blank; undated unread (Pi) has NO clock.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-legacy-deploy')!.click();
    const legacyTree = libraryTable() as unknown as FakeNode;
    const legacyHead = findAll(legacyTree, el => el.attrs['data-key'] === 'skills-legacy-deploy')[0]!;
    assert.equal(textOf(findNode(legacyHead, el => el.classList.contains('ov-used'))!), 'no recent use seen');
    const claudeUsage = findById(legacyTree, 'usage-skills-legacy-deploy-claude-cli')!;
    assert.match(textOf(claudeUsage), /^last used 5 weeks ago$/);
    assert.ok(findNode(claudeUsage, el => el.tag === 'svg'), 'older use keeps decorative clock');
    assert.equal(findById(claudeUsage, 'usage-info-skills-legacy-deploy-claude-cli'), undefined, 'no clock button');
    assert.equal(findById(legacyTree, 'usage-skills-legacy-deploy-copilot-cli'), undefined, 'read & none seen stays blank');
    assert.equal(findById(legacyTree, 'usage-skills-legacy-deploy-codex-cli'), undefined, 'Codex, which can’t tell its use, says nothing');
    assert.equal(findById(legacyTree, 'usage-skills-legacy-deploy-antigravity-cli'), undefined, 'Antigravity, which reads no sessions, says nothing');
    assert.equal(findById(legacyTree, 'usage-skills-legacy-deploy-pi-cli'), undefined, 'undated unread omits inline usage element');
    assert.equal(textOf(findById(legacyTree, 'usage-unread-skills-legacy-deploy-pi-cli-card')!), 'Pi’s use couldn’t be read: 2 session files couldn’t be read.');

    // Item 1c: Collecting state shows words alone (no clock glyph).
    const savedUsage = state.usage;
    state.usage = { state: 'reading', gen: 21 };
    const readingTree = libraryTable() as unknown as FakeNode;
    const collecting = findById(readingTree, 'usage-skills-legacy-deploy-claude-cli')!;
    assert.equal(textOf(collecting), 'Collecting usage statistics…');
    assert.equal(findNode(collecting, el => el.tag === 'svg'), undefined, 'collecting state omits clock glyph');
    state.usage = savedUsage;

    // Item 3: Sole-supplier Claude Code PluginRow omits "uninstall it to place just this skill here" on both Uninstall and In each tool (?), while keeping whole-plugin explanation; absent Antigravity stays blank (no "use unknown").
    const soleId = 'skills-release-helper@team/release-notes';
    findById(libraryTable() as unknown as FakeNode, `open-${soleId}`)!.click();
    await new Promise(done => setTimeout(done, 25));
    const soleTree = libraryTable() as unknown as FakeNode;
    const soleUn = findById(soleTree, `uninstall-${soleId}-claude-cli`)!;
    const lines = (tree: FakeNode, id: string) => findAll(findById(tree, `shared-${id}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    assert.equal(soleUn.attrs.title, 'Uninstall release-helper from Claude Code… Claude Code loads plugins whole.');
    assert.equal(soleUn.attrs['aria-description'], 'Claude Code loads plugins whole.');
    assert.deepEqual([lines(soleTree, soleId).at(-1), lines(soleTree, soleId).some(line => /uninstall it to place/.test(line))], ['Claude Code loads plugins whole.', false]);
    assert.equal(wordIn(cellOf(findAll(soleTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Claude Code')!, 'item'))?.[1].includes('To have it here alone'), false);
    assert.equal(findById(soleTree, `usage-${soleId}-antigravity-cli`), undefined, 'absent plugin tool does not say use unknown');

    // Item 2a: Single-item whole-plugin switch in Claude Code is NOT counted as itemSwitch and states whole-plugin scope (including commands) in In each tool (?).
    const soloId = 'skills-solo-kit@team/solo-skill';
    findById(libraryTable() as unknown as FakeNode, `open-${soloId}`)!.click();
    await new Promise(done => setTimeout(done, 25));
    const soloTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(lines(soloTree, soloId).slice(-2), ['Claude Code’s switch turns the whole plugin solo-kit off, with its 1 command.', 'Claude Code loads plugins whole.']);

    // Item 2b: Installed Copilot CLI plugin MCP server states bare-name scope in In each tool (?), after what This server's switch does.
    openKind('mcp');
    const mcpId = 'mcp-shared-docs@team/docs';
    findById(libraryTable() as unknown as FakeNode, `open-${mcpId}`)!.click();
    const mcpTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(lines(mcpTree, mcpId).slice(1), [
      'This server, where shared-docs is installed: the switch turns docs on or off in that tool’s own settings; the plugin’s files stay as they are.',
      'This server, elsewhere: the switch puts only docs in that tool or takes it out; a copy put in alone follows shared-docs’s updates, and a change you make to it there makes it your own.',
      'Copilot CLI goes by the name, so any other server named “docs” there goes off too.']);
  } finally {
    state.usage = prevUsage;
    pluginsView = null;
    nextPluginDetail = undefined;
  }
});

test('Found heading (?) card qualifies skips as automatic adding while Add found items automatically is on', () => {
  installFiveToolFixture();
  const prevHome = app.home, prevPage = app.page, prevKind = app.libraryKind, prevView = app.libraryView;
  try {
    app.page = 'library';
    app.libraryKind = 'skills';
    app.libraryView = 'list';
    app.home = { ...app.home!, sync: { ...app.home!.sync, syncEverything: false } };
    assert.equal(textOf(findById(libraryTable() as unknown as FakeNode, 'section-found-info-card')),
      'In a tool, not yet in Central Knot. Add keeps an item in Central Knot and turns it on in managed tools.');
    app.home = { ...app.home!, sync: { ...app.home!.sync, syncEverything: true } };
    assert.equal(textOf(findById(libraryTable() as unknown as FakeNode, 'section-found-info-card')),
      'In a tool, not yet in Central Knot. Add keeps an item in Central Knot and turns it on in managed tools. When adding automatically, Central Knot skips items whose copies differ, can’t be read, were removed earlier, or are switched off in every tool that has them.');
  } finally {
    app.home = prevHome;
    app.page = prevPage;
    app.libraryKind = prevKind;
    app.libraryView = prevView;
  }
});

test('Find promotes exact uninstalled catalog hits above Results (outside counts and Select), keeps Results first on own exact hit, hides enabled install scope from page while keeping hover and disabled reason, and separates same-name marketplace line results', async () => {
  installFiveToolFixture();
  const home = app.home!;
  (home as { readId?: number }).readId = 220;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 220, outcome: undefined, busy: undefined });
  openKind('all');

  const hitA = {
    id: 'catalog:["/market-a","audit-kit","skill","skills/audit-check/SKILL.md"]', kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'audit-check', description: 'Audit skill A.', plugin: 'audit-kit', marketName: 'market-a', source: '/market-a' },
  };
  const hitB = {
    id: 'catalog:["/market-b","audit-kit","skill","skills/audit-check/SKILL.md"]', kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'audit-check', description: 'Audit skill B.', plugin: 'audit-kit', marketName: 'market-b', source: '/market-b' },
  };
  let mockView: PluginsView = {
    home: home.home, tools: ['claude-cli', 'codex-cli', 'pi-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [
      {
        source: '/market-a', origins: ['central-knot'], name: 'market-a', kind: 'folder', sourceLabel: 'market-a',
        plugins: [{ name: 'audit-kit', description: 'Audit A.', components: { skills: 1, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
        states: { 'audit-kit': {} },
        switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } },
      },
      {
        source: '/market-b', origins: ['central-knot'], name: 'market-b', kind: 'folder', sourceLabel: 'market-b',
        plugins: [{ name: 'audit-kit', description: 'Audit B.', components: { skills: 1, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
        states: { 'audit-kit': {} },
        switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } },
      },
    ],
  };
  nextSearch = async text => ({
    ready: true, home: home.home,
    rows: text === 'only-lib'
      ? [{ id: 'skills-alpha' }]
      : text === 'alpha'
        ? [{ id: 'skills-alpha' }, { ...hitA, item: { ...hitA.item, name: 'alpha' } }]
        : [{ id: 'skills-alpha' }, hitA, hitB],
  });
  nextPlugins = async () => mockView;
  setRenderer(() => { libraryTable(); });

  try {
    const initial = libraryTable() as unknown as FakeNode;
    const findEl = findById(initial, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'audit-check';
    findEl.oninput?.({ target: findEl });
    await new Promise(resolve => setTimeout(resolve, 25));

    const tree = libraryTable() as unknown as FakeNode;
    const sectionOrder = findAll(tree, el => el.classList.contains('ov-section')).map(el => el.dataset.section);
    assert.deepEqual(sectionOrder, ['catalog', 'results'], 'exact uninstalled catalog hits sit above Library results with no empty catalog group below');
    const allSeg = findNode(tree, el => el.attrs.id === 'library-kind-all')!;
    const skillsSeg = findNode(tree, el => el.attrs.id === 'library-kind-skills')!;
    assert.equal(textOf(allSeg), 'All1', 'Library count excludes promoted catalog hits');
    assert.equal(allSeg.attrs.title, 'All: 1 in your Library', 'Find kind segment tooltip scopes count to your Library');
    assert.equal(skillsSeg.attrs.title, 'Skills: 1 in your Library');
    const resultsSec = findNode(tree, el => el.dataset.section === 'results')!;
    assert.equal(textOf(findNode(resultsSec, el => el.tag === 'strong')!), 'In your Library', 'Library section reads In your Library beside catalog hits');
    assert.equal(textOf(findNode(resultsSec, el => el.classList.contains('ov-section-count'))!), '1', 'Library results count excludes promoted catalog hits');
    assert.equal(textOf(resultsSec), 'In your Library1', 'In your Library count excludes promoted catalog hits');

    // Unread warning title keeps precedence over Find's in-your-Library scope tooltip.
    const prevUnread = home.skills.unread;
    home.skills.unread = ['claude-cli'];
    const unreadTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(unreadTree, el => el.attrs.id === 'library-kind-skills')!.attrs.title, 'Skills: 1 known; some couldn’t be read');
    home.skills.unread = prevUnread;

    // Enabled catalog Install omits visible .ov-catalog-scope while preserving hover/accessible description.
    const catRows = findAll(tree, el => el.classList.contains('ov-catalog-row'));
    assert.equal(catRows.length, 2);
    assert.equal(findNode(catRows[0], el => el.classList.contains('ov-catalog-scope')), undefined, 'enabled catalog Install omits visible scope paragraph');
    const installBtn = findNode(catRows[0], el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.match(installBtn.attrs.title ?? '', /Installs audit-kit/);
    assert.equal(installBtn.attrs['aria-description'], installBtn.attrs.title);

    // Select mode excludes promoted catalog hits.
    startSelecting();
    const selTree = libraryTable() as unknown as FakeNode;
    assert.equal(findAll(selTree, el => el.classList.contains('ov-catalog-row') && !!findNode(el, c => c.classList.contains('row-tick'))).length, 0, 'catalog hits have no Select checkbox');
    stopSelecting();

    // Disabled catalog Install keeps plan.reason visible in .ov-catalog-scope.
    (home as { readId?: number }).readId = 221;
    mockView = { ...mockView, canWrite: false, reason: 'This home is preview only.' };
    libraryTable();
    await new Promise(resolve => setTimeout(resolve, 25));
    const disRow = findAll(libraryTable() as unknown as FakeNode, el => el.classList.contains('ov-catalog-row'))[0]!;
    assert.equal(textOf(findNode(disRow, el => el.classList.contains('ov-catalog-scope'))), 'This home is preview only.');

    // When the Library itself has an exact match ("alpha"), In your Library stays first alongside catalog hits.
    const find2 = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    find2.value = 'alpha';
    find2.oninput?.({ target: find2 });
    await new Promise(resolve => setTimeout(resolve, 25));
    const alphaTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(findAll(alphaTree, el => el.classList.contains('ov-section')).map(el => el.dataset.section), ['results', 'catalog']);
    assert.equal(textOf(findNode(findNode(alphaTree, el => el.dataset.section === 'results')!, el => el.tag === 'strong')!), 'In your Library');

    // When catalogHits is empty, the heading stays Results while kindSwitch keeps its Library scope hover.
    const find3 = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
    find3.value = 'only-lib';
    find3.oninput?.({ target: find3 });
    await new Promise(resolve => setTimeout(resolve, 25));
    const onlyLibTree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findNode(findNode(onlyLibTree, el => el.dataset.section === 'results')!, el => el.tag === 'strong')!), 'Results');
    assert.equal(findNode(onlyLibTree, el => el.attrs.id === 'library-kind-all')!.attrs.title, 'All: 1 in your Library');

    // Same-name plugin items from two marketplaces never share a line result or Undo.
    nextTurnPlugin = async () => ({ done: [{ tool: 'codex-cli', plugin: 'audit-kit', report: { tool: 'codex-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }], back: [{ source: '/market-a', marketName: 'market-a', plugin: 'audit-kit', tool: 'codex-cli', action: 'uninstall' }] });
    nextRefresh = async () => home;
    turnFromLine({ home: home.home, source: '/market-a', marketName: 'market-a', plugin: 'audit-kit', tool: 'codex-cli', act: 'install', item: { kind: 'skill', name: 'audit-check' } });
    await settled();
    app.outcome = undefined;
    assert.ok(resultOn('codex-cli', { kind: 'skill', name: 'audit-check' }, { plugin: 'audit-kit', marketName: 'market-a', source: '/market-a' }), 'market-a sees its own line result');
    assert.equal(resultOn('codex-cli', { kind: 'skill', name: 'audit-check' }, { plugin: 'audit-kit', marketName: 'market-b', source: '/market-b' }), undefined, 'market-b does not inherit market-a line result or Undo');
    retire('audit-kit', { marketName: 'market-b' });
    assert.ok(resultOn('codex-cli', { kind: 'skill', name: 'audit-check' }, { plugin: 'audit-kit', marketName: 'market-a', source: '/market-a' }), 'retiring market-b leaves market-a line result intact');
    retire('audit-kit', { marketName: 'market-a' });
    assert.equal(resultOn('codex-cli', { kind: 'skill', name: 'audit-check' }, { plugin: 'audit-kit', marketName: 'market-a', source: '/market-a' }), undefined, 'retiring market-a clears its own line result');
  } finally {
    stopSelecting();
    setRenderer(() => {});
    nextSearch = undefined;
    nextPlugins = undefined;
    nextTurnPlugin = undefined;
    nextRefresh = undefined;
  }
});

test('tool-tab plugin rows drop the Whole plugin chip while keeping switch scope and disabled reasons, and standalone switches name exceptions without stripes', () => {
  const skills: LibraryFacts[] = [
    makeFact('kept-out-skill', { copies: { 'claude-cli': makeCopy('kept-out-skill') }, on: true, except: ['codex-cli'] }),
    makeFact('ext-off-skill', { copies: { 'claude-cli': makeCopy('ext-off-skill'), 'copilot-cli': makeCopy('ext-off-skill') }, on: true, switchedOff: ['copilot-cli'] }),
    makeFact('canon-plugin-skill', {
      copies: { 'pi-cli': makeCopy('canon-plugin-skill') }, on: true,
      plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', name: 'canon-plugin-skill' } },
      fromSource: { link: pluginLink('release-helper', 'team') },
    }),
  ];
  const library: Record<string, LibraryItem> = {
    'kept-out-skill': makeItem('kept-out-skill', true, ['codex-cli']),
    'ext-off-skill': makeItem('ext-off-skill', true, []),
    'canon-plugin-skill': makeItem('canon-plugin-skill', true, []),
  };
  const pluginItems: HomeView['pluginItems'] = [
    {
      tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', version: '1.0.0', listed: true,
      items: [
        { kind: 'skill', name: 'changelog-check', description: 'Checks changelog.' },
        { kind: 'skill', name: 'canon-plugin-skill', description: 'Canonical.' },
        { kind: 'mcp', name: 'tracker-api', description: '', runs: 'https://tracker.example.test/mcp', transport: 'http' },
      ],
    },
  ];
  app.home = { ...makeFiveToolHome(skills, library, pluginItems), home: '/chip-and-stripe-unit' };
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 222, outcome: undefined, busy: undefined });
  const tab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
  for (const key of ['skills-release-helper@team/changelog-check', 'skills-canon-plugin-skill']) {
    const rowEl = findNode(tab, el => el.attrs['data-key'] === key)!;
    assert.equal(findAll(rowEl, el => el.classList.contains('row-tag')).map(textOf).includes('Whole plugin'), false, `${key} omits Whole plugin chip`);
    assert.equal(findNode(rowEl, el => el.attrs.role === 'switch'), undefined, `${key} omits misleading per-skill switch on Claude Code tab`);
    const st = findNode(rowEl, el => el.classList.contains('tab-state'))!;
    assert.equal(textOf(st), 'On');
    assert.equal(st.attrs.title, 'On in Claude Code with release-helper. Open this row for plugin controls and to see whether release-helper can be taken apart here.');
  }
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 223 });
  openKind('skills');
  const lib = libraryTable() as unknown as FakeNode;
  const keptSw = findById(lib, 'switch-skills-kept-out-skill')!;
  const extSw = findById(lib, 'switch-skills-ext-off-skill')!;
  assert.equal(keptSw.classList.contains('switch-partial'), false);
  assert.equal(extSw.classList.contains('switch-partial'), false);
  assert.equal(textOf(findById(lib, 'scope-skills-kept-out-skill')), 'Except Codex…');
  assert.equal(textOf(findById(lib, 'scope-skills-ext-off-skill')), 'Only in…');
  assert.match(keptSw.attrs.title ?? '', /Kept out of Codex\./, 'kept-out switch hover names kept-out tool');
  assert.match(extSw.attrs.title ?? '', /Switched off in Copilot CLI’s own settings\./, 'externally-off switch hover names externally-off tool');
});

test('rows changed by their switch hold in place (closed, open details, or open file alone) with Now on/off, no tool-tab heading note, and regroup on Put in order or leaving the page', async () => {
  installFiveToolFixture();
  noClicks();
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 224, outcome: undefined, busy: undefined });
  openKind('skills');
  const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const drawTab = () => { let tree!: FakeNode; drawPage(() => { tree = itemsTable('skills', 'claude-cli') as unknown as FakeNode; }); drawnTree = tree; return tree; };
  setRenderer(() => { drawLib(); });
  const sectionOfRow = (tree: FakeNode, key: string) => {
    for (const group of findAll(tree, el => el.attrs.role === 'rowgroup')) {
      const sec = findNode(group, el => el.classList.contains('ov-section'))?.dataset.section;
      if (findNode(group, el => el.attrs['data-key'] === key)) return sec;
    }
    return undefined;
  };
  const before = app.home!, prevUsage = app.usage;
  try {
    // 1. Library closed row turned On holds under Off with Now on and Put in order; Put in order regroups it under On.
    const swOffOne = findById(drawLib(), 'switch-skills-off-one')!;
    nextRefresh = async () => homeWithRow(before, 'off-one', { on: true, except: [], copies: { 'claude-cli': makeCopy('off-one') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } }, makeItem('off-one', true, []));
    press(swOffOne);
    await settled();
    const heldClosed = drawLib();
    assert.equal(sectionOfRow(heldClosed, 'skills-off-one'), 'off', 'closed row holds under Off after its write lands');
    const nowOnPill = findNode(findNode(heldClosed, el => el.attrs['data-key'] === 'skills-off-one'), el => el.classList.contains('row-now'))!;
    assert.equal(textOf(nowOnPill), 'Now on');
    assert.equal(nowOnPill.attrs.title, 'Kept in place so the list doesn’t move under you. Put in order moves it under On.');
    assert.equal(nowOnPill.attrs['aria-description'], nowOnPill.attrs.title);
    const libPut = findById(heldClosed, 'put-in-order')!;
    assert.ok(libPut, 'Library shows Put in order while closed row is held');
    assert.equal(libPut.attrs.title, 'Moves the rows you just changed under their new headings.');
    assert.equal(libPut.attrs['aria-description'], libPut.attrs.title);
    press(libPut);
    assert.equal(sectionOfRow(drawnTree!, 'skills-off-one'), 'on', 'Put in order regroups closed row under On');
    assert.equal(findById(drawnTree!, 'put-in-order'), undefined, 'Put in order clears once rows are in order');

    // 2. Row open by its file alone also holds under its old heading until Put in order or leaving the page.
    const withOn = app.home!;
    press(findById(drawLib(), 'file-skills-alpha'));
    await settled();
    nextRefresh = async () => homeWithRow(withOn, 'alpha', { on: false, except: [], copies: {},
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] } }, makeItem('alpha', false, []));
    press(findById(drawLib(), 'switch-skills-alpha'));
    await settled();
    const heldFile = drawLib();
    assert.equal(sectionOfRow(heldFile, 'skills-alpha'), 'on', 'row open by its file alone holds under On with Now off');
    const nowOffLib = findNode(findNode(heldFile, el => el.attrs['data-key'] === 'skills-alpha'), el => el.classList.contains('row-now'))!;
    assert.equal(textOf(nowOffLib), 'Now off');
    assert.equal(nowOffLib.attrs.title, 'Kept in place so the list doesn’t move under you. Put in order moves it under Off.');
    assert.equal(nowOffLib.attrs['aria-description'], nowOffLib.attrs.title);
    assert.ok(findById(heldFile, 'put-in-order'), 'Library shows Put in order while file-open row is held');
    // Leaving the list for another page/tab releases pins; drawing Library again regroups alpha under Off.
    drawPage(() => {});
    assert.equal(sectionOfRow(drawLib(), 'skills-alpha'), 'off', 'leaving the page regroups held rows on return');

    // 3. Tool tab closed row holds under On with NO .row-now pill, NO heading pin note, and toolbar Put in order that regroups and keeps focus on an existing control.
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 225 });
    setRenderer(() => { keepingFocus(() => { drawTab(); }); });
    const tabBefore = app.home!;
    nextRefresh = async () => homeWithRow(tabBefore, 'off-one', { on: true, except: ['claude-cli'], copies: {},
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] } }, makeItem('off-one', true, ['claude-cli']));
    press(findById(drawTab(), 'switch-skills-off-one'));
    await settled();
    const heldTab = drawTab();
    assert.equal(sectionOfRow(heldTab, 'skills-off-one'), 'on', 'tool tab closed row holds under On after its write lands');
    assert.equal(findNode(findNode(heldTab, el => el.attrs['data-key'] === 'skills-off-one'), el => el.classList.contains('row-now')), undefined, 'tool tab closed row omits redundant Now off pill');
    const onHead = findNode(heldTab, el => el.dataset.section === 'on');
    assert.equal(findById(heldTab, 'put-in-order-on'), undefined, 'tool tab heading has no Put in order note');
    assert.doesNotMatch(textOf(onHead), /Just changed|Put in order/, 'tool tab heading stays quiet while a row is held');
    const tabPut = findById(heldTab, 'put-in-order')!;
    assert.ok(tabPut, 'tool tab toolbar shows Put in order while a row is held');
    assert.equal(tabPut.attrs.title, 'Moves the rows you just changed under their new headings.');
    assert.equal(tabPut.attrs['aria-description'], tabPut.attrs.title);
    (document as { activeElement: FakeNode | null }).activeElement = tabPut;
    press(tabPut);
    assert.equal(sectionOfRow(drawnTree!, 'skills-off-one'), 'away', 'toolbar Put in order regroups the tool-tab row under Not in Claude Code');
    assert.equal(findById(drawnTree!, 'put-in-order'), undefined, 'toolbar Put in order clears after regrouping');
    assert.ok(findById(drawnTree!, (document.activeElement as FakeNode | null)?.attrs?.id ?? ''), 'focus lands on a control that is still drawn after Put in order');

    // 4. Usage hold (holdOrder) stays held until Put in order.
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 226 });
    setRenderer(() => { drawLib(); });
    const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const bag = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => bag.get(k) ?? null, setItem: (k: string, v: string) => { bag.set(k, String(v)); }, removeItem: (k: string) => { bag.delete(k); } } });
    try {
      app.home = homeWithRow(withOn, 'alpha', { on: true, except: [], copies: { 'claude-cli': makeCopy('alpha') },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } }, makeItem('alpha', true, []));
      const nowIso = new Date().toISOString();
      app.usage = { state: 'ready', gen: 1, data: { at: nowIso, tools: [{ tool: 'claude-cli', sessions: 10, recent: 10, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'off-one', sessions: [0, 1, 2, 3, 4], last: nowIso }, { kind: 'skill', name: 'alpha', sessions: [0], last: nowIso }] }] } };
      const orderSel = findById(drawLib(), 'item-order') as FakeNode & { value: string; onchange?: (e: unknown) => void };
      orderSel.value = 'most-used';
      orderSel.onchange?.({ target: orderSel });
      drawLib();
      holdOrder();
      app.usage = { state: 'ready', gen: 2, data: { at: nowIso, tools: [{ tool: 'claude-cli', sessions: 10, recent: 10, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'off-one', sessions: [0], last: nowIso }, { kind: 'skill', name: 'alpha', sessions: [0, 1, 2, 3, 4, 5, 6, 7, 8], last: nowIso }] }] } };
      const heldByUsage = drawLib();
      assert.ok(findById(heldByUsage, 'put-in-order'), 'usage refresh holds order and shows Put in order');
      press(findById(heldByUsage, 'put-in-order'));
      assert.equal(findById(drawnTree!, 'put-in-order'), undefined, 'Put in order releases usage hold');
    } finally {
      if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
      else delete (globalThis as Record<string, unknown>).localStorage;
    }
  } finally {
    unpin();
    setRenderer(() => {});
    nextRefresh = undefined;
    app.usage = prevUsage;
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
    const orderSel = findById(drawLib(), 'item-order') as (FakeNode & { value: string; onchange?: (e: unknown) => void }) | undefined;
    if (orderSel) { orderSel.value = 'name'; orderSel.onchange?.({ target: orderSel }); }
  }
});

test('line results and rendered Undo match two spellings of one source, never match a personal row without a plugin target, and survive acting on another marketplace namesake', async () => {
  const eastListing = 'https://github.com/Acme/Market-East.git';
  const eastInstall = 'acme/market-east';
  const westListing = 'https://github.com/Acme/Market-West.git';
  const westInstall = 'acme/market-west';
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const emptyKind = { tools, items: [] as LibraryFacts[], library: {} as Record<string, LibraryItem>, access: { allowed: true }, gate: { state: 'ready' as const }, problems: [], notices: [], unread: [] };
  const home = {
    home: '/line-result-isolation-unit', mode: 'actual', label: 'Line result test', syncOn: true, readId: 301,
    sync: { managed: tools, present: tools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills: emptyKind,
    mcp: emptyKind,
    agents: {
      ...emptyKind,
      items: [makeFact('same-agent', { on: true, copies: { 'claude-cli': makeCopy('same-agent'), 'copilot-cli': makeCopy('same-agent') } })],
      library: { 'same-agent': makeItem('same-agent', true, []) },
    },
    pluginItems: [
      { tool: 'claude-cli', plugin: 'alpha', marketName: 'market-east', source: eastInstall, version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'same-agent', description: 'East agent.' }, { kind: 'agent', name: 'east-only', description: 'East only.' }] },
      { tool: 'copilot-cli', plugin: 'alpha', marketName: 'market-east', source: eastInstall, version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'east-only', description: 'East only.' }] },
      { tool: 'claude-cli', plugin: 'alpha', marketName: 'market-west', source: westInstall, version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'same-agent', description: 'West agent.' }, { kind: 'agent', name: 'west-only', description: 'West only.' }] },
    ],
    profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
  const eastMarket = {
    source: eastListing, origins: ['central-knot' as const], name: 'market-east', kind: 'git' as const, sourceLabel: 'Acme/Market-East',
    plugins: [{ name: 'alpha', description: 'East alpha.', components: { skills: 0, commands: 0, agents: 2, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
    states: { alpha: { 'claude-cli': { state: 'installed' as const, path: '/east/claude', version: '1.0.0' }, 'copilot-cli': { state: 'installed' as const, path: '/east/copilot', version: '1.0.0' } } },
    switches: { alpha: { tools: { 'claude-cli': { wanted: true, has: 'whole' as const, takes: true }, 'copilot-cli': { wanted: true, has: 'whole' as const, takes: true } } } },
  };
  const westMarket = {
    source: westListing, origins: ['central-knot' as const], name: 'market-west', kind: 'git' as const, sourceLabel: 'Acme/Market-West',
    plugins: [{ name: 'alpha', description: 'West alpha.', components: { skills: 0, commands: 0, agents: 2, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
    states: { alpha: { 'claude-cli': { state: 'installed' as const, path: '/west/claude', version: '1.0.0' }, 'copilot-cli': { state: 'installed' as const, path: '/west/copilot', version: '1.0.0' } } },
    switches: { alpha: { tools: { 'claude-cli': { wanted: true, has: 'whole' as const, takes: true }, 'copilot-cli': { wanted: true, has: 'whole' as const, takes: true } } } },
  };
  const mockPlugins = { home: home.home, tools, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces: [eastMarket, westMarket] };
  const undoTurnCalls: unknown[][] = [];
  nextPlugins = async () => mockPlugins;
  nextRefresh = async () => home;
  nextTurnPlugin = async (source, plugin, _what, tool) => ({
    done: [{ source, tool: tool ?? 'copilot-cli', plugin, report: { tool: tool ?? 'copilot-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    back: [{ source, marketName: String(source).includes('East') ? 'market-east' : 'market-west', plugin, tool: tool ?? 'copilot-cli', action: 'plugin-on' }],
  });
  nextUndoPluginTurn = async (...args) => {
    undoTurnCalls.push(args);
    return { done: [{ source: args[0], tool: 'copilot-cli', plugin: args[1], report: { tool: 'copilot-cli', outcome: 'plugin-on', changed: true, message: 'Turned back on.', runs: [] } }] };
  };
  app.home = home;
  Object.assign(app, { page: 'library', libraryKind: 'agents', libraryView: 'list', visit: 226, outcome: undefined, busy: undefined });
  openKind('agents');
  const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
  setRenderer(() => { drawLib(); });

  const origQS = document.querySelector;
  document.querySelector = ((selector: string) => drawnTree?.querySelector(selector) ?? null) as typeof document.querySelector;
  try {
    drawLib();
    await settled();

    // 1. Open East's row and trigger a line action on East (source spelled as full HTTPS URL with capitals & .git).
    press(findById(drawLib(), 'open-agents-alpha@market-east/same-agent'));
    turnFromLine({ home: home.home, source: eastListing, marketName: 'market-east', plugin: 'alpha', tool: 'copilot-cli', act: 'keep-out', item: { kind: 'agent', name: 'same-agent' } });
    await settled();
    assert.equal(app.outcome, undefined, 'line result stays on East’s visible line instead of falling back to header');

    // 2. Absent target (personal item of the same name) MUST NOT show East's line result or rendered Undo.
    press(findById(drawLib(), 'open-agents-same-agent'));
    const personalTree = drawLib();
    assert.equal(findNode(personalTree, el => el.classList.contains('details-tool-result')), undefined, 'personal item without plugin target shows no plugin line result');
    assert.equal(findById(personalTree, 'line-undo-agents-same-agent-copilot-cli'), undefined, 'personal item without plugin target renders no plugin Undo button');

    // 3. West's namesake row MUST NOT show East's line result or Undo.
    press(findById(drawLib(), 'open-agents-alpha@market-west/same-agent'));
    assert.equal(findNode(drawLib(), el => el.classList.contains('details-tool-result')), undefined, 'West row does not show East line result');

    // 4. Acting on West from a closed row (runSwitches) AND from Plugins (turnPlugin) MUST NOT retire East's line result or Undo.
    await runSwitches([{ source: westInstall, marketName: 'market-west', plugin: 'alpha', tool: 'copilot-cli', action: 'plugin-off' }]);
    turnPlugin(westMarket, 'alpha', 'off', 'copilot-cli');
    await settled();

    // 5. East's row (install source spelled 'acme/market-east', different from listing 'https://github.com/Acme/Market-East.git')
    //    STILL renders East's line result AND pressing its rendered Undo button executes East's Undo against East's source.
    // Test with market.view temporarily absent too (so only the row's 'acme/market-east' spelling is compared to East's 'https://github.com/Acme/Market-East.git' result).
    const savedView = market.read.data;
    market.read.data = undefined;
    press(findById(drawLib(), 'open-agents-alpha@market-east/same-agent'));
    const eastTree = drawLib();
    const eastUndo = findById(eastTree, 'line-undo-agents-alpha@market-east/same-agent-copilot-cli');
    assert.ok(findNode(eastTree, el => el.classList.contains('details-tool-result')), 'East row matches two spellings of one source');
    assert.ok(eastUndo, 'East row renders its Undo button even when tool install spells source differently from listing');
    market.read.data = savedView;
    const beforeUndoCount = undoTurnCalls.length;
    press(eastUndo);
    await settled();
    assert.equal(undoTurnCalls.length, beforeUndoCount + 1, 'pressing the rendered Undo button executes undoPluginTurn');
    assert.equal(undoTurnCalls.at(-1)?.[0], eastListing, 'rendered Undo button acts on East’s marketplace source');
  } finally {
    document.querySelector = origQS;
    retire('alpha');
    setRenderer(() => {});
    nextPlugins = undefined;
    nextRefresh = undefined;
    nextTurnPlugin = undefined;
    nextUndoPluginTurn = undefined;
  }
});

test('Library Sort labels Most used with its 30-day span and widens the select rule to fit it', () => {
  installFiveToolFixture();
  Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 225 });
  openKind('skills');
  const tree = libraryTable() as unknown as FakeNode;
  const orderSel = findById(tree, 'item-order')!;
  const opts = findAll(orderSel, el => el.tag === 'option').map(el => [(el as FakeNode & { value?: string }).value, textOf(el)]);
  assert.deepEqual(opts, [['name', 'Name'], ['updated', 'Last updated'], ['used', 'Last used'], ['most-used', 'Most used (30 days)']]);
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const m = css.match(/\.library-toolbar \.order \.select select\s*\{[^}]*width:\s*calc\(([0-9.]+)em/);
  assert.ok(m && Number(m[1]) >= 11, `expected widened Sort select rule in style.css, got ${m?.[0] ?? 'none'}`);
});

test('Tool-tab Copies differ -> Choose… -> Use this copy drives real writes, files left, result and focus for Skills (with OpenCode via Claude Code, Find/From, 2nd differing item, and tool-first same-content group), MCP servers and Agents', async () => {
  const base = await realpath(await mkdtemp('/tmp/ck-copy-gate-'));
  const homeDir = join(base, 'home');
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'];
  const context: ShareContext = { home: homeDir, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  const skillMd = (name: string, body: string) => `---\nname: ${name}\ndescription: ${name} skill\n---\n\n${body}\n`;
  const agentMd = (name: string, body: string) => `---\nname: ${name}\ndescription: ${name} agent\n---\n\n${body}\n`;
  const agentToml = (name: string, body: string) => `name = "${name}"\ndescription = "${name} agent"\ndeveloper_instructions = """\n${body}\n"""\n`;
  const write = async (rel: string, text: string) => {
    const file = join(homeDir, rel);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, text, 'utf8');
  };
  const readIf = async (rel: string) => {
    try { return await readFile(join(homeDir, rel), 'utf8'); } catch { return null; }
  };
  // Skills:
  // 1) style-check: Claude Code vs Copilot CLI (OpenCode reads Claude Code's folder, no own copy)
  // 2) lint-check: 2nd differing skill (must stay untouched when style-check is chosen)
  // 3) shared-guide: Claude Code & Codex have IDENTICAL content, Copilot CLI differs -> representative flips to Codex on Codex's tab
  await write('.claude/skills/style-check/SKILL.md', skillMd('style-check', 'Claude style copy.'));
  await write('.copilot/skills/style-check/SKILL.md', skillMd('style-check', 'Copilot style copy.'));
  await write('.claude/skills/lint-check/SKILL.md', skillMd('lint-check', 'Claude lint copy.'));
  await write('.copilot/skills/lint-check/SKILL.md', skillMd('lint-check', 'Copilot lint copy.'));
  await write('.claude/skills/shared-guide/SKILL.md', skillMd('shared-guide', 'Shared guide v1.'));
  await write('.codex/skills/shared-guide/SKILL.md', skillMd('shared-guide', 'Shared guide v1.'));
  await write('.copilot/skills/shared-guide/SKILL.md', skillMd('shared-guide', 'Copilot guide v2.'));
  await mkdir(join(homeDir, '.config/opencode/skills'), { recursive: true });
  // MCP servers: docs-api (differing) + other-api (2nd differing, must stay untouched)
  await write('.claude.json', JSON.stringify({
    mcpServers: {
      'docs-api': { command: 'npx', args: ['-y', 'claude-docs'] },
      'other-api': { command: 'npx', args: ['-y', 'claude-other'] },
    },
  }, null, 2));
  await write('.copilot/mcp-config.json', JSON.stringify({
    mcpServers: {
      'docs-api': { command: 'npx', args: ['-y', 'copilot-docs'] },
      'other-api': { command: 'npx', args: ['-y', 'copilot-other'] },
    },
  }, null, 2));
  // Agents: reviewer (differing) + triage (2nd differing, must stay untouched)
  await write('.claude/agents/reviewer.md', agentMd('reviewer', 'Claude reviewer prompt.'));
  await write('.codex/agents/reviewer.toml', agentToml('reviewer', 'Codex reviewer prompt.'));
  await write('.claude/agents/triage.md', agentMd('triage', 'Claude triage prompt.'));
  await write('.codex/agents/triage.toml', agentToml('triage', 'Codex triage prompt.'));

  const buildHome = async (): Promise<HomeView> => {
    const skills = await skillsView(context, tools);
    return {
      home: homeDir, mode: 'custom', label: 'Copy gate home', syncOn: true, readId: 1, practice: false,
      snapshots: tools.map(harness => ({
        harness, root: join(homeDir, `.${harness}`), discovery: 'found', detection: 'Installed', probe: { state: 'ok', version: '1.0.0', detail: '' },
        skills: skills.items.flatMap(entry => {
          const found = entry.copies[harness];
          return found ? [{ folder: found.folder, name: entry.name, directory: found.directory, realDirectory: found.directory, rootLabel: found.rootLabel }] : [];
        }),
        issues: [],
      })),
      sync: { present: tools, managed: tools, writes: {}, caughtUp: [], arrived: [], access: { allowed: true }, gate: { state: 'ready' } },
      skills,
      mcp: await serversView(context, tools),
      agents: await agentsView(context, tools),
      pluginItems: [], pluginRecordsUnread: [], profiles: { profiles: [], plugins: [] }, otherApps: [],
    } as unknown as HomeView;
  };

  let activeKind: 'skills' | 'mcp' | 'agents' = 'skills';
  let activeTool: HarnessId = 'opencode-cli';
  const drawTab = () => {
    let tree!: FakeNode;
    drawPage(() => { tree = itemsTable(activeKind, activeTool) as unknown as FakeNode; });
    drawnTree = tree;
    return tree;
  };
  const settled = async () => {
    for (let i = 0; i < 60 && (app.busy || !app.outcome); i++) await new Promise(done => setTimeout(done, 10));
    await new Promise(done => setTimeout(done, 10));
  };
  const press = (el: FakeNode | undefined) => { assert.ok(el, 'expected element to press'); el.focus(); el.click(); };
  const origQS = document.querySelector;
  const origCE = document.createElement;
  document.querySelector = ((selector: string) => drawnTree?.querySelector(selector) ?? null) as typeof document.querySelector;
  document.createElement = ((tag: string) => {
    const el = origCE(tag) as unknown as FakeNode & { cloneNode?: () => FakeNode };
    el.cloneNode = () => makeElement(tag);
    return el as unknown as HTMLElement;
  }) as typeof document.createElement;
  setRenderer(() => { drawTab(); });
  nextRefresh = buildHome;
  nextApplySkills = changes => applySkills(context, tools, changes);
  nextApplyServers = changes => applyServers(context, tools, changes);
  nextApplyAgents = changes => applyAgents(context, tools, changes);
  try {
    app.home = await buildHome();
    Object.assign(app, { page: 'harnesses', harness: 'opencode-cli', harnessTab: 'skills', visit: 300, outcome: undefined, busy: undefined });
    // 1. Skills on OpenCode's tab (reads Claude Code's folder), with active Find & From and 2+ differing items on page.
    let tree = drawTab();
    assert.equal(textOf(findById(tree, 'chip-attention')), 'Copies differ3', 'all 3 differing skills visible to OpenCode before narrowing');
    // Narrow with From='yours' and Find='style' -> chip stays visible showing 1; non-matching Find shows 0.
    const fromSel = findById(tree, 'item-from') as FakeNode & { value?: string; onchange?: (e: unknown) => void };
    fromSel.value = 'yours';
    fromSel.onchange!({ target: fromSel });
    const findEl = findById(drawnTree, 'find') as FakeNode & { value?: string; oninput?: (e: unknown) => void };
    findEl.value = 'nomatch';
    findEl.oninput!({ target: findEl });
    assert.equal(textOf(findById(drawnTree, 'chip-attention')), 'Copies differ0', 'chip remains visible with 0 when Find hides differing rows');
    const findEl2 = findById(drawnTree, 'find') as FakeNode & { value?: string; oninput?: (e: unknown) => void };
    findEl2.value = 'style';
    findEl2.oninput!({ target: findEl2 });
    assert.equal(textOf(findById(drawnTree, 'chip-attention')), 'Copies differ1', 'chip counts matching differing row under Find + From');
    press(findById(drawnTree, 'chip-attention'));
    assert.equal(findById(drawnTree, 'chip-attention')?.attrs['aria-pressed'], 'true');
    assert.ok(findById(drawnTree, 'add-skills-style-check'), 'style-check filtered into view');
    assert.equal(findById(drawnTree, 'add-skills-lint-check'), undefined, 'second differing skill hidden by active Find');
    // Clear Find while chip stays on -> both style-check and lint-check appear under Found.
    const findEl3 = findById(drawnTree, 'find') as FakeNode & { value?: string; oninput?: (e: unknown) => void };
    findEl3.value = '';
    findEl3.oninput!({ target: findEl3 });
    assert.ok(findById(drawnTree, 'add-skills-style-check') && findById(drawnTree, 'add-skills-lint-check'), 'both differing skills shown under chip');
    press(findById(drawnTree, 'add-skills-style-check'));
    assert.ok(findById(drawnTree, 'file-skills-style-check-card-claude-cli'), 'Claude Code file mark present');
    assert.ok(findById(drawnTree, 'file-skills-style-check-card-copilot-cli'), 'Copilot CLI file mark present');
    assert.equal(textOf(findById(drawnTree, 'diff-skills-style-check')), 'Read both copies');
    press(findById(drawnTree, 'use-skills-style-check-claude-cli'));
    await settled();
    assert.match(await readIf('.copilot/skills/style-check/SKILL.md') ?? '', /Claude style copy\./, 'Copilot CLI got Claude Code copy');
    assert.match(await readIf('.claude/skills/style-check/SKILL.md') ?? '', /Claude style copy\./, 'Claude Code kept its copy');
    assert.equal(await readIf('.config/opencode/skills/style-check/SKILL.md'), null, 'OpenCode got no duplicate own copy (reads Claude Code folder)');
    assert.match(await readIf('.copilot/skills/lint-check/SKILL.md') ?? '', /Copilot lint copy\./, '2nd differing skill untouched');
    assert.match(app.outcome?.text ?? '', /style-check.*Claude Code/, 'result names chosen skill and source tool');
    // OpenCode reads style-check via Claude Code's folder ("Another way"), so it has no tool switch of its own once taken in.
    assert.equal(findById(drawnTree, 'switch-skills-style-check'), undefined);
    assert.equal(textOf(findNode(drawnTree, el => el.classList.contains('tab-state'))), 'Via Claude');

    // 2. Same-content group on Codex's tab: Codex comes first in tool order, becoming the group's representative.
    activeKind = 'skills';
    activeTool = 'codex-cli';
    Object.assign(app, { harness: 'codex-cli', harnessTab: 'skills', outcome: undefined });
    drawTab();
    press(findById(drawnTree, 'chip-attention'));
    press(findById(drawnTree, 'add-skills-shared-guide'));
    const codexGroupBtn = findById(drawnTree, 'use-skills-shared-guide-codex-cli');
    assert.ok(codexGroupBtn, 'Codex becomes representative of the Codex + Claude Code same-content group on Codex’s tab');
    assert.equal(codexGroupBtn.attrs['aria-label'], 'Use Codex and Claude Code’s copy');
    assert.ok(findById(drawnTree, 'file-skills-shared-guide-card-codex-cli'), 'file mark uses Codex representative');
    assert.equal(findById(drawnTree, 'use-skills-shared-guide-claude-cli'), undefined, 'duplicate same-content tool has no separate button');
    press(codexGroupBtn);
    await settled();
    assert.match(await readIf('.copilot/skills/shared-guide/SKILL.md') ?? '', /Shared guide v1\./, 'Copilot CLI got same-content group copy');
    assert.match(await readIf('.codex/skills/shared-guide/SKILL.md') ?? '', /Shared guide v1\./, 'Codex kept its copy');
    assert.match(await readIf('.claude/skills/shared-guide/SKILL.md') ?? '', /Shared guide v1\./, 'Claude Code kept its copy');
    assert.match(app.outcome?.text ?? '', /shared-guide/, 'result names shared-guide');
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'switch-skills-shared-guide', 'focus moves to shared-guide switch');

    // 3. MCP servers on Copilot CLI's tab (with 2nd differing server untouched and no Read both copies).
    activeKind = 'mcp';
    activeTool = 'copilot-cli';
    Object.assign(app, { harness: 'copilot-cli', harnessTab: 'mcp', outcome: undefined });
    drawTab();
    assert.equal(textOf(findById(drawnTree, 'chip-attention')), 'Copies differ2');
    press(findById(drawnTree, 'chip-attention'));
    press(findById(drawnTree, 'add-mcp-docs-api'));
    assert.equal(findById(drawnTree, 'diff-mcp-docs-api'), undefined, 'Read both copies is Skills-only');
    assert.ok(findById(drawnTree, 'file-mcp-docs-api-card-copilot-cli') && findById(drawnTree, 'file-mcp-docs-api-card-claude-cli'));
    press(findById(drawnTree, 'use-mcp-docs-api-copilot-cli'));
    await settled();
    const claudeMcp = JSON.parse(await readIf('.claude.json') ?? '{}');
    assert.deepEqual(claudeMcp.mcpServers['docs-api'].args, ['-y', 'copilot-docs'], 'Claude Code got Copilot CLI MCP copy');
    assert.deepEqual(claudeMcp.mcpServers['other-api'].args, ['-y', 'claude-other'], '2nd differing MCP server untouched');
    assert.match(app.outcome?.text ?? '', /docs-api.*Copilot CLI/, 'result names chosen MCP server');
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'switch-mcp-docs-api', 'focus moves to docs-api switch');

    // 4. Agents on Codex's tab (with 2nd differing agent untouched).
    activeKind = 'agents';
    activeTool = 'codex-cli';
    Object.assign(app, { harness: 'codex-cli', harnessTab: 'agents', outcome: undefined });
    drawTab();
    assert.equal(textOf(findById(drawnTree, 'chip-attention')), 'Copies differ2');
    press(findById(drawnTree, 'chip-attention'));
    press(findById(drawnTree, 'add-agents-reviewer'));
    assert.equal(findById(drawnTree, 'diff-agents-reviewer'), undefined, 'Read both copies is Skills-only');
    assert.ok(findById(drawnTree, 'file-agents-reviewer-card-codex-cli') && findById(drawnTree, 'file-agents-reviewer-card-claude-cli'));
    press(findById(drawnTree, 'use-agents-reviewer-codex-cli'));
    await settled();
    assert.match(await readIf('.claude/agents/reviewer.md') ?? '', /Codex reviewer prompt\./, 'Claude Code got Codex agent copy');
    assert.match(await readIf('.claude/agents/triage.md') ?? '', /Claude triage prompt\./, '2nd differing agent untouched');
    assert.match(app.outcome?.text ?? '', /reviewer.*Codex/, 'result names chosen agent');
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'switch-agents-reviewer', 'focus moves to reviewer switch');
  } finally {
    document.querySelector = origQS;
    document.createElement = origCE;
    setRenderer(() => {});
    nextRefresh = undefined;
    nextApplySkills = undefined;
    nextApplyServers = undefined;
    nextApplyAgents = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('tool-tab copy choice carries OpenCode shared-folder note, resultInHeader stays true when left out from Instructions, and backFromFiles validates stale tools', () => {
  // 1. resultInHeader: left-out tool on instructions tab shows header result band; managed tool on instructions keeps false.
  app.home = makeFiveToolHome([], {});
  app.home.sync.present = ['claude-cli', 'codex-cli'];
  app.home.sync.managed = ['codex-cli'];
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'instructions' });
  assert.equal(resultInHeader(), true, 'left-out tool on instructions tab keeps header result band');
  app.home.sync.managed = ['claude-cli', 'codex-cli'];
  assert.equal(resultInHeader(), false, 'managed tool on instructions tab keeps card-local band');

  // 2. OpenCode shared-folder read note on tool tab's compareChoices (verified route + negative route guards).
  const copy = (tool: HarnessId, hash: string): ToolCopy => ({
    hash, directory: `/home/.${tool}/skills/style-check`, rootLabel: '', folder: 'style-check', lines: 5, modified: OLD_AT, summary: `Copy in ${tool}`, writable: true,
  });
  const baseLoad = { folder: 'style-check', name: 'style-check', skillFile: '/home/.claude/skills/style-check/SKILL.md', in: 'claude-cli' as HarnessId, switchedOff: false };
  const mkSkill = (extra: Record<string, unknown> = {}): LibraryFacts => ({
    key: 'style-check', name: 'style-check', description: 'Style check.', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p') },
    takeInAnswers: { click: { wait: 'choice', latest: 'h-c' }, rule: { wait: 'choice', latest: 'h-c' } },
    choiceWrites: { 'h-c': ['copilot-cli', 'pi-cli'], 'h-p': ['claude-cli', 'pi-cli'] },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': baseLoad },
    ...extra,
  } as unknown as LibraryFacts);
  const drawOpen = (skill: LibraryFacts, opts: { managed?: HarnessId[]; unread?: HarnessId[]; tool?: HarnessId } = {}) => {
    const managed = opts.managed ?? ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'];
    const home = makeFiveToolHome([skill], {});
    home.sync.present = managed;
    home.sync.managed = managed;
    home.skills.tools = managed;
    home.skills.unread = opts.unread ?? [];
    app.home = home;
    const tool = opts.tool ?? 'opencode-cli';
    Object.assign(app, { page: 'harnesses', harness: tool, harnessTab: 'skills', visit: 320 });
    let tree!: FakeNode;
    setRenderer(() => { drawPage(() => { tree = itemsTable('skills', tool) as unknown as FakeNode; }); drawnTree = tree; });
    drawPage(() => { tree = itemsTable('skills', tool) as unknown as FakeNode; });
    drawnTree = tree;
    findById(drawnTree, 'add-skills-style-check')!.click();
    return textOf(findNode(drawnTree, el => el.classList.contains('compare-note')));
  };
  try {
    const verifiedNote = drawOpen(mkSkill());
    assert.ok(verifiedNote.includes('OpenCode reads this skill from Claude Code’s skills folder.'), `expected OpenCode shared-folder note on tool tab, got: ${verifiedNote}`);
    const claudeTabNote = drawOpen(mkSkill(), { tool: 'claude-cli' });
    assert.ok(claudeTabNote.includes('OpenCode reads this skill from Claude Code’s skills folder.'), `expected OpenCode shared-folder note on Claude Code tab too, got: ${claudeTabNote}`);
    // Negative guards: own copy, left-out OpenCode, unread OpenCode, unseen Claude, cannot, switchedOff, switchProblem, missing readsFrom -> omitted.
    const negatives: [string, LibraryFacts, { managed?: HarnessId[]; unread?: HarnessId[]; tool?: HarnessId }?][] = [
      ['own copy', mkSkill({ copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p'), 'opencode-cli': copy('opencode-cli', 'h-o') } })],
      ['left-out OpenCode', mkSkill(), { managed: ['claude-cli', 'copilot-cli', 'pi-cli'], tool: 'claude-cli' }],
      ['unread OpenCode', mkSkill(), { unread: ['opencode-cli'], tool: 'claude-cli' }],
      ['unseen Claude', mkSkill({ unseen: { 'claude-cli': 'Unreadable' } })],
      ['cannot OpenCode', mkSkill({ cannot: { 'opencode-cli': 'Locked' } })],
      ['load switchedOff', mkSkill({ loads: { 'opencode-cli': { ...baseLoad, switchedOff: true } } })],
      ['fact switchedOff', mkSkill({ switchedOff: ['opencode-cli'] })],
      ['switchProblem', mkSkill({ switchProblem: { 'opencode-cli': 'Bad config' } })],
      ['missing readsFrom', mkSkill({ readsFrom: {} })],
    ];
    for (const [label, fact, opts] of negatives) {
      assert.equal(drawOpen(fact, opts).includes('OpenCode reads this skill'), false, `${label}: must omit OpenCode note`);
    }

    // 3. backFromFiles keeps a differing skill's open row & copy question across showPage's draw, and clears a stale uninstalled tool.
    const diffFact = mkSkill({
      key: 'alpha', name: 'alpha',
      copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'codex-cli': copy('codex-cli', 'h-p') },
      choiceWrites: { 'h-c': ['codex-cli'], 'h-p': ['claude-cli'] },
      loads: {}, readsFrom: {},
    });
    const home = makeFiveToolHome([diffFact], {});
    home.sync.present = ['claude-cli', 'codex-cli'];
    home.sync.managed = ['claude-cli', 'codex-cli'];
    app.home = home;
    Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills' });
    let drawnBack: FakeNode | undefined;
    setRenderer(() => { if (app.page === 'harnesses' && app.harness === 'codex-cli') drawnBack = itemsTable('skills', 'codex-cli') as unknown as FakeNode; });
    const beforeFiles = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
    findById(beforeFiles, 'add-skills-alpha')!.click();
    openFiles('alpha');
    assert.equal(app.page, 'library');
    backFromFiles();
    assert.equal(findNode(drawnBack!, el => el.dataset.key === 'skills-alpha')?.attrs['aria-expanded'], 'true', 'backFromFiles keeps differing row open across showPage draw');
    assert.ok(findNode(drawnBack!, el => el.classList.contains('compare-block')), 'backFromFiles keeps copy question open');
    // Returning to Harnesses from another page via showPage('harnesses') starts tab tables fresh (closing stale opened rows).
    showPage('library');
    showPage('harnesses');
    assert.equal(findNode(drawnBack!, el => el.dataset.key === 'skills-alpha')?.attrs['aria-expanded'], 'false', 'showPage(harnesses) from another page clears stale opened row');
    // Uninstall Codex while in Files view, then press Back.
    openFiles('alpha');
    home.sync.present = ['claude-cli'];
    home.sync.managed = ['claude-cli'];
    backFromFiles();
    assert.notEqual(app.harness, 'codex-cli', 'backFromFiles must not restore an uninstalled tool');
  } finally {
    setRenderer(() => {});
  }
});

test('visiting order from Most used names and arrow keeps saved Sort untouched, tints Sort with its hover saying the visit (no word beside it), survives Refresh and Find, binds to home, and ends on exits', async () => {
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const bag = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => { bag.set(k, String(v)); },
      removeItem: (k: string) => { bag.delete(k); },
    },
  });
  const prevUsage = app.usage;
  const makeUsageHome = (homePath: string) => {
    const makeSkill = (key: string, at: string) => ({
      fact: makeFact(key, {
        on: true,
        copies: { 'claude-cli': makeCopy(key) },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
      }),
      item: {
        ...makeItem(key, true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']),
        versions: [{ hash: `h-${key}`, at, from: { how: 'found' as const, harness: 'claude-cli' as const } }],
      },
    });
    const alpha = makeSkill('alpha', '2026-09-01T00:00:00.000Z');
    const echo = makeSkill('echo', '2026-09-02T00:00:00.000Z');
    const charlie = makeSkill('charlie', '2026-09-03T00:00:00.000Z');
    const home = makeFiveToolHome([alpha.fact, echo.fact, charlie.fact], { alpha: alpha.item, echo: echo.item, charlie: charlie.item });
    return { ...home, home: homePath, readId: 401 } as HomeView;
  };
  const nowIso = new Date().toISOString();
  const usageReady = {
    state: 'ready' as const,
    gen: 1,
    data: {
      at: nowIso,
      tools: [{
        tool: 'claude-cli' as const,
        sessions: 10,
        recent: 10,
        from: OLD_AT,
        tells: { skill: 'sure' as const, mcp: 'sure' as const, agent: 'sure' as const },
        used: [
          { kind: 'skill' as const, name: 'alpha', sessions: [0, 1, 2, 3], last: nowIso },
          { kind: 'skill' as const, name: 'echo', sessions: [0, 1], last: nowIso },
          { kind: 'skill' as const, name: 'charlie', sessions: [0], last: nowIso },
        ],
      }],
    },
  };
  const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const selectedOpt = (tree: FakeNode) => findNode(findById(tree, 'item-order'), el => el.tag === 'option' && 'selected' in el.attrs) as (FakeNode & { value?: string }) | undefined;
  const orderBar = (tree: FakeNode) => findNode(tree, el => el.classList.contains('order'))!;
  const rowKeys = (tree: FakeNode) => findAll(tree, el => el.classList.contains('ov-row')).map(el => el.dataset.key);
  const expectedVisitNote = 'Most used (30 days) for this visit. Your saved Sort is Last updated.';
  /** While a visiting order holds: Sort's select tinted, its hover saying so. */
  const visiting = (tree: FakeNode) => [!!findNode(tree, el => el.classList.contains('order-visiting')), findById(tree, 'item-order')?.attrs.title];
  const VISITING = [true, expectedVisitNote];
  const expectedFindVisitTip = 'Best match while Find has text; Most used (30 days) for this visit comes back when Find is cleared';
  const expectedFindSavedTip = 'Best match while Find has text; the Sort you chose comes back when Find is cleared';
  const homeA = makeUsageHome('/visiting-order-home-a');
  const homeB = makeUsageHome('/visiting-order-home-b');
  try {
    setRenderer(() => { if (app.page === 'library') drawLib(); });
    app.home = homeA;
    app.usage = usageReady;
    bag.set('ck-items-by-last-updated', '1');
    Object.assign(app, { page: 'overview', libraryKind: 'all', libraryView: 'list', visit: 300 });

    // 1. Open via Most used item name: row expands, sorted by Most used (30 days), Sort tinted with the visit on its hover, saved flag untouched.
    openKind('skills', { key: 'echo', order: 'most-used' });
    const tree1 = drawLib();
    const sel1 = findById(tree1, 'item-order')!;
    assert.equal(selectedOpt(tree1)?.value, 'most-used');
    assert.equal(textOf(selectedOpt(tree1)), 'Most used (30 days)');
    assert.ok(findNode(tree1, el => el.classList.contains('order-visiting')), '.order-visiting present while visiting');
    assert.equal(orderBar(tree1).attrs.title, expectedVisitNote);
    assert.equal(sel1.attrs.title, expectedVisitNote);
    assert.equal(sel1.attrs['aria-description'], expectedVisitNote);
    assert.equal(findNode(tree1, el => el.dataset.key === 'skills-echo')?.attrs['aria-expanded'], 'true');
    assert.deepEqual(rowKeys(tree1), ['skills-alpha', 'skills-echo', 'skills-charlie']);
    assert.equal(bag.get('ck-items-by-last-updated'), '1');
    assert.equal(bag.get('ck-items-by-most-used'), undefined);

    // 2. Refresh (readAgain) on the same visit keeps visiting order.
    nextRefresh = async () => homeA;
    await readAgain();
    const afterRefresh = drawLib();
    assert.equal(selectedOpt(afterRefresh)?.value, 'most-used');
    assert.deepEqual(visiting(afterRefresh), VISITING);
    assert.ok(findNode(afterRefresh, el => el.classList.contains('order-visiting')));

    // 3. Find suspends visiting order to disabled Best match with visiting tooltip and no tint; clearing Find restores it.
    nextSearch = async text => ({ ready: true, home: homeA.home, readId: homeA.readId, rows: text ? [{ id: 'skills-echo' }] : [] });
    const findInput = findById(afterRefresh, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findInput.oninput?.({ target: { value: 'echo' } });
    await new Promise(resolve => setImmediate(resolve));
    const whileFind = drawLib();
    const findSel = findById(whileFind, 'item-order')!;
    assert.equal(selectedOpt(whileFind)?.value, 'best');
    assert.equal(textOf(selectedOpt(whileFind)), 'Best match');
    assert.equal(findSel.disabled, true);
    assert.equal(orderBar(whileFind).attrs.title, expectedFindVisitTip);
    assert.equal(findSel.attrs.title, undefined);
    assert.equal(findSel.attrs['aria-description'], undefined);
    assert.equal(findNode(whileFind, el => el.classList.contains('order-visiting')), undefined);
    const findInput2 = findById(whileFind, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findInput2.oninput?.({ target: { value: '' } });
    const afterFindClear = drawLib();
    assert.equal(selectedOpt(afterFindClear)?.value, 'most-used');
    assert.deepEqual(visiting(afterFindClear), VISITING);
    assert.ok(findNode(afterFindClear, el => el.classList.contains('order-visiting')));

    // 4. Exit 1 (another kind): clicking #library-kind-all restores saved Sort; returning to #library-kind-skills stays saved Sort.
    findById(afterFindClear, 'library-kind-all')!.click();
    const onAll = drawLib();
    assert.equal(selectedOpt(onAll)?.value, 'updated');
    assert.equal(findNode(onAll, el => el.classList.contains('order-visiting')), undefined);
    assert.equal(orderBar(onAll).attrs.title, 'The order of the rows under each heading');
    assert.equal(findById(onAll, 'item-order')?.attrs.title, 'Sort by');
    assert.equal(findById(onAll, 'item-order')?.attrs['aria-description'], undefined);
    findById(onAll, 'library-kind-skills')!.click();
    const backToSkills = drawLib();
    assert.equal(selectedOpt(backToSkills)?.value, 'updated');
    assert.equal(findNode(backToSkills, el => el.classList.contains('order-visiting')), undefined);

    // Non-visiting Find keeps the standard saved-Sort tooltip.
    const findInputPlain = findById(backToSkills, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findInputPlain.oninput?.({ target: { value: 'echo' } });
    await new Promise(resolve => setImmediate(resolve));
    const plainFind = drawLib();
    assert.equal(orderBar(plainFind).attrs.title, expectedFindSavedTip);
    const findInputPlainClear = findById(plainFind, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findInputPlainClear.oninput?.({ target: { value: '' } });

    // Same kind-switch exit after Most used -> link (openKind with order and no key).
    showPage('overview');
    openKind('skills', { order: 'most-used' });
    const viaArrow = drawLib();
    assert.equal(selectedOpt(viaArrow)?.value, 'most-used');
    assert.deepEqual(visiting(viaArrow), VISITING);
    findById(viaArrow, 'library-kind-mcp')!.click();
    const afterArrowSwitch = drawLib();
    assert.equal(selectedOpt(afterArrowSwitch)?.value, 'updated');
    assert.equal(findNode(afterArrowSwitch, el => el.classList.contains('order-visiting')), undefined);

    // 5. Exit 2 (leave Library): navigate to Overview and back to Library drops visiting order.
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    assert.equal(selectedOpt(drawLib())?.value, 'most-used');
    showPage('overview');
    showPage('library');
    const afterLeave = drawLib();
    assert.equal(selectedOpt(afterLeave)?.value, 'updated');
    assert.equal(findNode(afterLeave, el => el.classList.contains('order-visiting')), undefined);

    // 6. Exit 3 (openKind without order on same visit) drops visiting order.
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    assert.equal(selectedOpt(drawLib())?.value, 'most-used');
    openKind('skills');
    const afterPlainOpen = drawLib();
    assert.equal(selectedOpt(afterPlainOpen)?.value, 'updated');
    assert.equal(findNode(afterPlainOpen, el => el.classList.contains('order-visiting')), undefined);

    // 7. Exit 4 (user picks a Sort in #item-order): picking 'name' clears all three orderFlags and drops the visit.
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    const beforePick = drawLib();
    assert.deepEqual(visiting(beforePick), VISITING);
    const pickSel = findById(beforePick, 'item-order') as FakeNode & { value: string; onchange?: (e: unknown) => void };
    pickSel.value = 'name';
    pickSel.onchange?.({ target: pickSel });
    const afterPick = drawLib();
    assert.equal(selectedOpt(afterPick)?.value, 'name');
    assert.equal(findNode(afterPick, el => el.classList.contains('order-visiting')), undefined);
    assert.deepEqual([bag.get('ck-items-by-most-used'), bag.get('ck-items-by-last-used'), bag.get('ck-items-by-last-updated')], [undefined, undefined, undefined]);

    // 8. Already saved as Most used: no .order-visiting, normal tooltips.
    bag.set('ck-items-by-most-used', '1');
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    const alreadyMost = drawLib();
    assert.equal(selectedOpt(alreadyMost)?.value, 'most-used');
    assert.equal(findNode(alreadyMost, el => el.classList.contains('order-visiting')), undefined);
    assert.equal(orderBar(alreadyMost).attrs.title, 'The order of the rows under each heading');
    assert.equal(findById(alreadyMost, 'item-order')?.attrs.title, 'Sort by');
    assert.equal(findById(alreadyMost, 'item-order')?.attrs['aria-description'], undefined);

    // 9. Home binding:
    // (a) Home A has askedOrder; switching to Home B on Library drops Home A's override.
    bag.delete('ck-items-by-most-used');
    bag.set('ck-items-by-last-updated', '1');
    app.home = homeA;
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    assert.equal(selectedOpt(drawLib())?.value, 'most-used');
    app.home = homeB;
    const onHomeB = drawLib();
    assert.equal(selectedOpt(onHomeB)?.value, 'updated');
    assert.equal(findNode(onHomeB, el => el.classList.contains('order-visiting')), undefined);

    // (b) Home A was on Library, switch to Home B (Overview), click Most used name in Home B -> Home B's first Library draw keeps askedOrder.
    app.home = homeA;
    showPage('library');
    drawLib();
    app.home = homeB;
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    const firstHomeBLib = drawLib();
    assert.equal(selectedOpt(firstHomeBLib)?.value, 'most-used');
    assert.deepEqual(visiting(firstHomeBLib), VISITING);
    assert.ok(findNode(firstHomeBLib, el => el.classList.contains('order-visiting')));
  } finally {
    nextRefresh = undefined;
    nextSearch = undefined;
    app.usage = prevUsage;
    setRenderer(() => {});
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
  }
});

test('openKind with key and order clears left-over matching Find so visiting order applies, while openKind with key alone keeps matching Find', async () => {
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const bag = new Map<string, string>([['ck-items-by-last-updated', '1']]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => { bag.set(k, String(v)); },
      removeItem: (k: string) => { bag.delete(k); },
    },
  });
  const prevUsage = app.usage;
  const nowIso = new Date().toISOString();
  const makeSkill = (key: string, at: string) => ({
    fact: makeFact(key, {
      on: true,
      copies: { 'claude-cli': makeCopy(key) },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
    }),
    item: {
      ...makeItem(key, true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']),
      versions: [{ hash: `h-${key}`, at, from: { how: 'found' as const, harness: 'claude-cli' as const } }],
    },
  });
  const alpha = makeSkill('alpha', '2026-09-01T00:00:00.000Z');
  const echo = makeSkill('echo', '2026-09-02T00:00:00.000Z');
  const home = { ...makeFiveToolHome([alpha.fact, echo.fact], { alpha: alpha.item, echo: echo.item }), home: '/visiting-order-find-clear', readId: 402 } as HomeView;
  const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const selectedOpt = (tree: FakeNode) => findNode(findById(tree, 'item-order'), el => el.tag === 'option' && 'selected' in el.attrs) as (FakeNode & { value?: string }) | undefined;
  try {
    setRenderer(() => { if (app.page === 'library') drawLib(); });
    app.home = home;
    app.usage = {
      state: 'ready',
      gen: 1,
      data: {
        at: nowIso,
        tools: [{
          tool: 'claude-cli',
          sessions: 5,
          recent: 5,
          from: OLD_AT,
          tells: { skill: 'sure', mcp: 'sure', agent: 'sure' },
          used: [
            { kind: 'skill', name: 'alpha', sessions: [0, 1, 2], last: nowIso },
            { kind: 'skill', name: 'echo', sessions: [0], last: nowIso },
          ],
        }],
      },
    };
    nextSearch = async text => ({ ready: true, home: home.home, readId: home.readId, rows: text ? [{ id: 'skills-echo' }] : [] });
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 320 });
    const startTree = drawLib();
    const findEl = findById(startTree, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findEl.oninput?.({ target: { value: 'echo' } });
    await new Promise(resolve => setImmediate(resolve));

    // Plain key link without order keeps matching Find.
    showPage('overview');
    openKind('skills', { key: 'echo' });
    const plainTree = drawLib();
    assert.equal((findById(plainTree, 'find') as FakeNode & { value?: string })?.value, 'echo');

    // Key + order clears matching Find so Most used (30 days) applies rather than Best match.
    showPage('overview');
    openKind('skills', { key: 'echo', order: 'most-used' });
    const orderedTree = drawLib();
    assert.equal((findById(orderedTree, 'find') as FakeNode & { value?: string })?.value, '');
    assert.equal(selectedOpt(orderedTree)?.value, 'most-used');
    assert.deepEqual([!!findNode(orderedTree, el => el.classList.contains('order-visiting')), findById(orderedTree, 'item-order')?.attrs.title],
      [true, 'Most used (30 days) for this visit. Your saved Sort is Last updated.'], 'Sort tinted, the visit on its hover');
    assert.equal(findNode(orderedTree, el => el.dataset.key === 'skills-echo')?.attrs['aria-expanded'], 'true');
  } finally {
    nextSearch = undefined;
    app.usage = prevUsage;
    setRenderer(() => {});
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
  }
});

test('unreadable kind rows on a tool tab show Can’t read (never a live switch) while readable plugin rows keep their switch, and warning bands shorten paths with Show in folder across tabs, empty lists and Library All', () => {
  noClicks();
  shownFiles.length = 0;
  const homeDir = '/tmp/my home';
  const copMcpFile = `${homeDir}/.copilot/mcp-config.json`;
  const codexMcpFile = `${homeDir}/.codex/config.toml`;
  const codexSkillsDir = `${homeDir}/.codex/skills`;
  const copProblem = `${copMcpFile} could not be read as JSON, so its servers are not offered and it is never written.`;
  const codexMcpProblem = `${codexMcpFile} could not be read as TOML, so its servers are not offered and it is never written.`;
  const codexSkillsProblem = `Codex’s skills folder ${codexSkillsDir} is there but could not be read. Nothing changes there until it reads again.`;
  const sharedTextOnly = 'The shared skills folder …/.agents/skills is not available just now.';
  const sharedHoldReason = 'Codex waits for the shared skills folder to be available again.';
  const pluginRecordHoldReason = 'Central Knot’s plugins record could not be read, so items linked to plugins are left as they are.';
  const mcpStop = 'The MCP record is damaged.';
  const docsFact = makeFact('docs', {
    on: true, except: [], copies: { 'claude-cli': makeCopy('docs') },
    unseen: { 'copilot-cli': copProblem },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const draftFact = makeFact('draft', {
    on: false, except: [], copies: {}, switchedOff: ['copilot-cli'],
    unseen: { 'copilot-cli': copProblem },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] },
  });
  const foldedMcpFact = makeFact('folded-mcp', {
    on: true, except: [], copies: { 'claude-cli': makeCopy('folded-mcp') },
    plugin: { 'copilot-cli': { plugin: 'ops', marketplace: 'team', name: 'folded-mcp' } },
    unseen: { 'copilot-cli': copProblem },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const foundMcpFact = makeFact('found-mcp', {
    on: false, except: [], copies: { 'claude-cli': makeCopy('found-mcp') },
    unseen: { 'copilot-cli': copProblem },
    takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h' }, chosen: false } },
  });
  const sharedSkillFact = makeFact('shared-one', {
    on: true, except: [], copies: { 'claude-cli': makeCopy('shared-one') },
    unseen: { 'codex-cli': sharedHoldReason },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const recordHeldSkillFact = makeFact('record-held', {
    on: true, except: [], copies: { 'claude-cli': makeCopy('record-held'), 'codex-cli': makeCopy('record-held') },
    unseen: { 'codex-cli': pluginRecordHoldReason },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli', 'codex-cli'], ownCopy: [] },
  });
  const pluginItems: HomeView['pluginItems'] = [
    { tool: 'copilot-cli', plugin: 'ops', source: '/market', marketName: 'team', off: false, listed: true,
      items: [{ kind: 'mcp', name: 'tracker-api', description: 'Tracks issues.' }, { kind: 'mcp', name: 'folded-mcp', description: 'Folded server.' }] },
  ];
  const makeUnreadableHome = (mode: 'actual' | 'custom', withStop = false): HomeView => {
    const base = makeFiveToolHome([sharedSkillFact, recordHeldSkillFact], { 'shared-one': makeItem('shared-one', true, []), 'record-held': makeItem('record-held', true, []) }, pluginItems);
    return {
      ...base,
      home: homeDir,
      mode,
      mcp: {
        ...base.mcp,
        items: [docsFact, draftFact, foldedMcpFact, foundMcpFact],
        library: { docs: makeItem('docs', true, []), draft: makeItem('draft', false, []), 'folded-mcp': makeItem('folded-mcp', true, []) },
        gate: withStop ? { state: 'stopped' as const, reason: mcpStop } : { state: 'ready' as const },
        problems: withStop ? [mcpStop, copProblem, codexMcpProblem] : [copProblem, codexMcpProblem],
        problemPaths: { [copProblem]: copMcpFile, [codexMcpProblem]: codexMcpFile },
        unread: ['copilot-cli', 'codex-cli'],
        unreadReasons: { 'copilot-cli': copProblem, 'codex-cli': codexMcpProblem },
      },
      skills: {
        ...base.skills,
        problems: [codexSkillsProblem, sharedTextOnly],
        problemPaths: { [codexSkillsProblem]: codexSkillsDir },
        unread: ['codex-cli'],
        unreadReasons: { 'codex-cli': codexSkillsProblem },
      },
    } as unknown as HomeView;
  };
  const drawTab = (kind: 'mcp' | 'skills', tool: HarnessId) => {
    let tree!: FakeNode;
    drawPage(() => { tree = itemsTable(kind, tool) as unknown as FakeNode; });
    drawnTree = tree;
    return tree;
  };
  const sectionOfRow = (tree: FakeNode, key: string) => findAll(tree, el => el.attrs.role === 'rowgroup')
    .find(group => findNode(group, el => el.attrs['data-key'] === key))
    ?.children.find(el => (el as FakeNode).classList?.contains('ov-section')) as FakeNode | undefined;
  try {
    // 1. Actual home on Copilot CLI MCP tab: On, Off & Found rows with unknown presence sit under Couldn't read (no Not in Copilot CLI heading),
    // readable standalone and folded plugin servers keep live switches under Only through a plugin / On, and warning shortens to ~/ with Show in folder.
    app.home = makeUnreadableHome('actual');
    Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'mcp', visit: 340 });
    const actualTab = drawTab('mcp', 'copilot-cli');
    const unreadHead = findNode(actualTab, el => el.attrs['data-section'] === 'unread')!;
    assert.ok(unreadHead, 'unreadable Copilot CLI rows sit under data-section="unread"');
    assert.equal(textOf(findNode(unreadHead, el => el.className.includes('ov-section-title'))!), 'Couldn’t read');
    assert.equal(textOf(findNode(unreadHead, el => el.className.includes('ov-section-count'))!), '3');
    assert.equal(textOf(findById(actualTab, 'section-unread-info-card')!),
      'Central Knot couldn’t confirm these copies in Copilot CLI. Their files or entries are left alone while they can’t be read.');
    assert.equal(findNode(actualTab, el => el.attrs['data-section'] === 'away'), undefined, 'no Not in Copilot CLI heading renders when every unseen row is unread');
    assert.deepEqual(findAll(actualTab, el => el.className.includes('section-jump-link')).map(el => [el.attrs.id, textOf(el)]),
      [['jump-on', 'On'], ['jump-plugins', 'Only through a plugin'], ['jump-unread', 'Couldn’t read']]);
    const shortCopActual = '~/.copilot/mcp-config.json could not be read as JSON, so its servers are not offered and it is never written.';
    const shortCopCustom = '…/.copilot/mcp-config.json could not be read as JSON, so its servers are not offered and it is never written.';
    for (const key of ['docs', 'draft']) {
      assert.equal(sectionOfRow(actualTab, `mcp-${key}`)?.attrs['data-section'], 'unread', `${key} groups under Couldn’t read`);
      assert.equal(findById(actualTab, `switch-mcp-${key}`), undefined, `${key} has no live switch when Copilot CLI MCP is unreadable`);
      const row = findNode(actualTab, el => el.attrs['data-key'] === `mcp-${key}`)!;
      const stateEl = findNode(row, el => el.classList.contains('tab-state'))!;
      const mark = findNode(row, el => el.classList.contains('tool-mark'))! as FakeNode & { title?: string };
      const marksWrap = findNode(row, el => el.classList.contains('tool-marks'))!;
      assert.equal(textOf(stateEl), 'Can’t read');
      assert.equal(stateEl.attrs.title, shortCopActual);
      assert.equal(stateEl.attrs.title?.includes(homeDir), false);
      assert.equal(mark.dataset.state, 'unseen');
      if (key === 'docs') {
        assert.equal(mark.title, `Copilot CLI: ${shortCopActual}`);
        assert.equal(marksWrap.attrs['aria-label'], `Copilot CLI: ${shortCopActual}`);
      } else {
        assert.ok(mark.title?.startsWith(`Copilot CLI: ${shortCopActual}`), `switched-off unseen mark shortens path: ${mark.title}`);
        assert.equal(mark.title?.includes(homeDir), false);
        assert.ok(marksWrap.attrs['aria-label']?.startsWith(`Copilot CLI: ${shortCopActual}`));
        assert.equal(marksWrap.attrs['aria-label']?.includes(homeDir), false);
      }
    }
    const foundRow = findNode(actualTab, el => el.attrs['data-key'] === 'mcp-found-mcp')!;
    assert.equal(sectionOfRow(actualTab, 'mcp-found-mcp')?.attrs['data-section'], 'unread', 'addable Found server groups under Couldn’t read');
    assert.ok(findAll(foundRow, el => el.classList.contains('row-tag-scope')).some(el => textOf(el) === 'Not in Central Knot'), 'Found row under Couldn’t read carries Not in Central Knot pill');
    assert.ok(findById(actualTab, 'add-mcp-found-mcp'), 'Found row under Couldn’t read keeps Add button');
    assert.equal(sectionOfRow(actualTab, 'mcp-folded-mcp')?.attrs['data-section'], 'on', 'folded readable-plugin row stays under On');
    assert.equal(findById(actualTab, 'switch-mcp-folded-mcp')?.attrs['aria-checked'], 'true', 'folded readable-plugin row keeps its live plugin switch');
    const pluginRow = findNode(actualTab, el => el.classList.contains('ov-plugin-row') && textOf(el).includes('tracker-api'))!;
    assert.equal(findNode(findAll(actualTab, el => el.attrs.role === 'rowgroup').find(group => group.children.includes(pluginRow))!, el => el.classList.contains('ov-section'))?.attrs['data-section'], 'plugins');
    const pluginSwitch = findNode(pluginRow, el => el.attrs.role === 'switch')!;
    assert.equal(pluginSwitch.attrs['aria-checked'], 'true', 'readable plugin server keeps its live On switch');
    const copBand = findAll(actualTab, el => el.classList.contains('band')).find(el => textOf(el).includes('mcp-config.json'))!;
    assert.ok(textOf(copBand).includes('~/.copilot/mcp-config.json'), 'actual home shortens warning path to ~/');
    assert.ok(!textOf(copBand).includes(homeDir), 'raw home path does not appear in visible warning band text');
    const copMono = findNode(copBand, el => el.classList.contains('mono'))!;
    assert.equal(textOf(copMono), '~/.copilot/mcp-config.json');
    assert.equal(copMono.attrs.title, copMcpFile);
    const copShow = findNode(copBand, el => el.classList.contains('details-path-show'))!;
    assert.equal(textOf(copShow), 'Show in folder');
    press(copShow);
    assert.deepEqual(shownFiles, [copMcpFile]);

    // 2. Non-file unseen causes (shared-skills hold and plugin-record hold) on Codex Skills tab:
    // read-but-record-held row (copies present) stays under On; shared-hold row (copies absent) groups under Couldn't read; both keep exact Can't read tooltips.
    Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills', visit: 341 });
    const codexSkillsTab = drawTab('skills', 'codex-cli');
    assert.equal(sectionOfRow(codexSkillsTab, 'skills-shared-one')?.attrs['data-section'], 'unread', 'shared-hold row with no copy sits under Couldn’t read');
    assert.equal(sectionOfRow(codexSkillsTab, 'skills-record-held')?.attrs['data-section'], 'on', 'read-but-record-held row stays under On');
    assert.equal(findNode(findNode(codexSkillsTab, el => el.attrs['data-key'] === 'skills-shared-one')!, el => el.classList.contains('tab-state'))?.attrs.title, sharedHoldReason);
    assert.equal(findNode(findNode(codexSkillsTab, el => el.attrs['data-key'] === 'skills-record-held')!, el => el.classList.contains('tab-state'))?.attrs.title, pluginRecordHoldReason);

    // 3. Custom home shortens to …/ on Harnesses band + tooltips (and prefers exact problemPaths[reason] over a different unreadPaths[tool]), and emptyList also renders shortened path + Show in folder.
    const customHome = makeUnreadableHome('custom');
    customHome.mcp.unreadPaths = { 'copilot-cli': `${homeDir}/.copilot/other.json` };
    app.home = customHome;
    Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'mcp', visit: 342 });
    const customTab = drawTab('mcp', 'copilot-cli');
    const customDocsRow = findNode(customTab, el => el.attrs['data-key'] === 'mcp-docs')!;
    assert.equal(findNode(customDocsRow, el => el.classList.contains('tab-state'))?.attrs.title, shortCopCustom);
    assert.equal((findNode(customDocsRow, el => el.classList.contains('tool-mark')) as (FakeNode & { title?: string }) | undefined)?.title, `Copilot CLI: ${shortCopCustom}`);
    assert.equal(findNode(customDocsRow, el => el.classList.contains('tool-marks'))?.attrs['aria-label'], `Copilot CLI: ${shortCopCustom}`);
    const customCopBand = findAll(customTab, el => el.classList.contains('band')).find(el => textOf(el).includes('mcp-config.json'))!;
    assert.equal(textOf(findNode(customCopBand, el => el.classList.contains('mono'))!), '…/.copilot/mcp-config.json');
    assert.ok(!textOf(customCopBand).includes(homeDir));
    const emptyTree = emptyList(document.createElement('p') as unknown as HTMLElement, { kind: 'mcp', tool: 'copilot-cli' }) as unknown as FakeNode;
    const emptyBand = findAll(emptyTree, el => el.classList.contains('band')).find(el => textOf(el).includes('mcp-config.json'))!;
    assert.equal(textOf(findNode(emptyBand, el => el.classList.contains('mono'))!), '…/.copilot/mcp-config.json');
    assert.ok(findNode(emptyBand, el => el.classList.contains('details-path-show')));

    // 4. Library All (several === true): preserves kind prefixes, multiple tools, deduplication, gate suppression, Show in folder for path-bearing warnings, plain text for text-only warnings, and unshortened Library mark titles.
    shownFiles.length = 0;
    const sharedAcrossKinds = `${homeDir}/.pi/agent/skills could not be read.`;
    const multiHome = makeUnreadableHome('custom', true);
    multiHome.skills.problems.push(sharedAcrossKinds);
    multiHome.skills.problemPaths = { ...multiHome.skills.problemPaths, [sharedAcrossKinds]: `${homeDir}/.pi/agent/skills` };
    multiHome.agents.problems = [sharedAcrossKinds];
    multiHome.agents.problemPaths = { [sharedAcrossKinds]: `${homeDir}/.pi/agent/skills` };
    app.home = multiHome;
    Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 343 });
    let libTree!: FakeNode;
    drawPage(() => { libTree = libraryTable() as unknown as FakeNode; });
    const libDocsCopMark = findById(libTree, 'cell-mcp-docs-copilot-cli')! as FakeNode & { title?: string };
    assert.equal(libDocsCopMark.title, `Copilot CLI: ${copProblem}`, 'Library mark tooltips remain unshortened');
    drawnTree = libTree;
    const bandsWrap = findNode(libTree, el => el.classList.contains('bands'))!;
    const dangerBands = findAll(bandsWrap, el => el.classList.contains('band-danger'));
    assert.equal(dangerBands.length, 1);
    assert.ok(textOf(dangerBands[0]).includes(`MCP servers: ${mcpStop}`), 'gate stop renders in danger band with kind prefix');
    const warnBands = findAll(bandsWrap, el => el.classList.contains('band') && !el.classList.contains('band-danger'));
    // mcpStop is suppressed from warning bands; 5 distinct warnings remain (3 skills, 2 mcp, with the shared skills+agents warning deduplicated once).
    assert.equal(warnBands.length, 5, 'gate stop is omitted from warning bands and shared warning is deduplicated once');
    const byText = (part: string) => warnBands.find(el => textOf(el).includes(part))!;
    assert.ok(textOf(byText('mcp-config.json')).startsWith('MCP servers: …/.copilot/mcp-config.json'));
    assert.ok(textOf(byText('config.toml')).startsWith('MCP servers: …/.codex/config.toml'));
    assert.ok(textOf(byText('.codex/skills')).startsWith('Skills: Codex’s skills folder …/.codex/skills'));
    assert.ok(textOf(byText('.pi/agent/skills')).startsWith('Skills and agents: …/.pi/agent/skills'));
    const textOnlyBand = byText(sharedTextOnly);
    assert.equal(textOf(textOnlyBand), `Skills: ${sharedTextOnly}`);
    assert.equal(findNode(textOnlyBand, el => el.classList.contains('mono')), undefined, 'text-only warning renders no mono path span');
    assert.equal(findNode(textOnlyBand, el => el.classList.contains('details-path-show')), undefined, 'text-only warning renders no Show in folder button');
    press(findNode(byText('mcp-config.json'), el => el.classList.contains('details-path-show'))!);
    press(findNode(byText('.pi/agent/skills'), el => el.classList.contains('details-path-show'))!);
    assert.deepEqual(shownFiles, [copMcpFile, `${homeDir}/.pi/agent/skills`]);
  } finally {
    drawnTree = undefined;
    shownFiles.length = 0;
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
  }
});

test('Put in order stays available on a tool tab when a lone visible row (or a Find-filtered row) changes heading without changing flattened row ID order', async () => {
  noClicks();
  const soloOn = makeFact('solo', {
    on: true, except: [], copies: { 'claude-cli': makeCopy('solo') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const betaOff = makeFact('beta', {
    on: false, except: [], copies: {},
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] },
  });
  const drawTab = () => { let tree!: FakeNode; drawPage(() => { tree = itemsTable('skills', 'claude-cli') as unknown as FakeNode; }); drawnTree = tree; return tree; };
  const sectionOfRow = (tree: FakeNode, key: string) => {
    for (const group of findAll(tree, el => el.attrs.role === 'rowgroup')) {
      const sec = findNode(group, el => typeof el.attrs['data-section'] === 'string')?.attrs['data-section'];
      if (findNode(group, el => el.attrs['data-key'] === key)) return sec;
    }
    return undefined;
  };
  try {
    // 1. Single row on tool tab moved from On -> Not in Claude Code keeps Put in order even though flattened ID list is ['skills-solo'] either way.
    app.home = makeFiveToolHome([soloOn], { solo: makeItem('solo', true, []) });
    unpin();
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 350 });
    setRenderer(() => { drawTab(); });
    const startSolo = app.home!;
    nextRefresh = async () => homeWithRow(startSolo, 'solo', {
      on: true, except: ['claude-cli'], copies: {},
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] },
    }, makeItem('solo', true, ['claude-cli']));
    press(findById(drawTab(), 'switch-skills-solo'));
    await settled();
    const heldSolo = drawTab();
    assert.equal(sectionOfRow(heldSolo, 'skills-solo'), 'on', 'lone row holds under On until Put in order');
    const soloPut = findById(heldSolo, 'put-in-order');
    assert.ok(soloPut, 'Put in order is shown for a lone visible row whose heading changed');
    assert.equal(findAll(heldSolo, el => el.classList.contains('row-now')).length, 0, 'no .row-now pill on tool tab');
    press(soloPut);
    assert.equal(sectionOfRow(drawnTree!, 'skills-solo'), 'away', 'Put in order moves lone row under Not in Claude Code');
    assert.equal(findById(drawnTree!, 'put-in-order'), undefined, 'Put in order clears once lone row is in order');

    // 2. Two-row list (alpha On, beta Off) where alpha moves to Off preserves alphabetical ID order [alpha, beta] yet changes alpha's heading, and Find narrowing to alpha also keeps Put in order until toggled back.
    const alphaOn = makeFact('alpha', {
      on: true, except: [], copies: { 'claude-cli': makeCopy('alpha') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
    });
    app.home = makeFiveToolHome([alphaOn, betaOff], { alpha: makeItem('alpha', true, []), beta: makeItem('beta', false, []) });
    unpin();
    Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 351 });
    const startTwo = app.home!;
    const findEl = findById(drawTab(), 'find') as FakeNode & { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'alpha';
    findEl.oninput?.({ target: findEl });
    nextRefresh = async () => homeWithRow(startTwo, 'alpha', {
      on: true, except: ['claude-cli'], copies: {},
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] },
    }, makeItem('alpha', true, ['claude-cli']));
    press(findById(drawTab(), 'switch-skills-alpha'));
    await settled();
    const heldFiltered = drawTab();
    assert.equal(sectionOfRow(heldFiltered, 'skills-alpha'), 'on');
    assert.ok(findById(heldFiltered, 'put-in-order'), 'Find-filtered lone visible row shows Put in order when its heading changed');
    // Toggling back to On restores the pinned heading, so Put in order disappears cleanly without clicking it.
    nextRefresh = async () => startTwo;
    press(findById(heldFiltered, 'switch-skills-alpha'));
    await settled();
    assert.equal(findById(drawTab(), 'put-in-order'), undefined, 'Put in order clears when row returns to its pinned heading');
    findEl.value = '';
    findEl.oninput?.({ target: findEl });
  } finally {
    nextRefresh = undefined;
    drawnTree = undefined;
    setRenderer(() => {});
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list' });
  }
});

test('opened plugin and canonical plugin-linked rows head their two cells Whole plugin and This <kind>, with exceptional switch qualifiers, on every such row, and personal rows have neither', async () => {
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const pluginItems: HomeView['pluginItems'] = [
    {
      tool: 'claude-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '0.4.1', off: false, listed: true,
      items: [
        { kind: 'skill', name: 'release-notes', description: 'Drafts release notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        { kind: 'agent', name: 'release-reviewer', description: 'Reviews releases.', path: 'agents/release-reviewer.md', keyName: 'release-reviewer' },
      ],
      hooks: [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 1 }],
    },
    {
      tool: 'claude-cli', plugin: 'solo-kit', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'solo-skill', description: 'Solo.', path: 'skills/solo-skill', keyName: 'solo-skill' }],
    },
    {
      tool: 'copilot-cli', plugin: 'shared-docs', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
      items: [
        { kind: 'mcp', name: 'docs', description: 'Command · npx docs', path: '.mcp.json', keyName: 'docs' },
        { kind: 'mcp', name: 'folded-docs', description: 'Command · npx folded-docs', path: '.mcp.json', keyName: 'folded-docs' },
      ],
    },
  ];
  const personalFact = makeFact('code-review', { on: true, copies: { 'claude-cli': makeCopy('code-review') }, plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] } });
  const canonicalFact = makeFact('linked-skill', {
    on: true,
    except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'],
    copies: { 'copilot-cli': makeCopy('linked-skill') },
    fromSource: { link: 'plugin:release-helper@team' },
    plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', name: 'linked-skill' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
  });
  const foldedMcpFact = makeFact('folded-docs', {
    on: true,
    except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'],
    copies: { 'claude-cli': makeCopy('folded-docs') },
    fromSource: { link: 'plugin:shared-docs@team' },
    plugin: { 'copilot-cli': { plugin: 'shared-docs', marketplace: 'team', name: 'folded-docs' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const baseHome = makeFiveToolHome([personalFact, canonicalFact], {
    'code-review': makeItem('code-review', true),
    'linked-skill': { ...makeItem('linked-skill', true, ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']), source: 'rh-id' },
  }, pluginItems);
  state.home = {
    ...baseHome,
    readId: 301,
    sync: { ...baseHome.sync, managed: six, present: six },
    skills: { ...baseHome.skills, tools: six },
    mcp: { ...baseHome.mcp, tools: six, items: [foldedMcpFact], library: { ...baseHome.mcp.library, 'folded-docs': { ...makeItem('folded-docs', true, ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']), source: 'sd-id' } } },
    agents: { ...baseHome.agents, tools: six },
  } as HomeView;
  pluginsView = {
    home: baseHome.home, tools: six, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [
        { name: 'release-helper', displayName: 'Release Helper', description: '', components: { skills: 2, skillNames: ['release-notes', 'linked-skill'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
        { name: 'solo-kit', displayName: 'Solo Kit', description: '', components: { skills: 1, skillNames: ['solo-skill'], commands: 1, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
        { name: 'shared-docs', displayName: 'Shared Docs', description: '', components: { skills: 0, commands: 0, agents: 0, mcp: 1, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } },
      ],
      states: {
        'release-helper': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/release-helper', version: '0.4.1' } },
        'solo-kit': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/solo-kit', version: '1.0.0' } },
        'shared-docs': { 'copilot-cli': { state: 'installed', path: '/home/.copilot/plugins/shared-docs', version: '1.0.0' } },
      },
      switches: {
        'release-helper': {
          entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] },
          tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } },
        },
        'solo-kit': {
          entry: { id: 'sk-id', source: '/market', marketName: 'team', plugin: 'solo-kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] },
          tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } },
        },
        'shared-docs': {
          entry: { id: 'sd-id', source: '/market', marketName: 'team', plugin: 'shared-docs', on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] },
          tools: { 'copilot-cli': { wanted: true, has: 'whole', takes: true }, 'claude-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true }, 'antigravity-cli': { wanted: false, has: 'none', takes: true } },
        },
      },
      items: {
        'release-helper': { lines: [{ kind: 'skill', key: 'linked-skill', state: 'linked' }] },
      },
    }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  const prevUsage = state.usage;
  state.usage = { state: 'failed', gen: 1 };
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 301, outcome: undefined, busy: undefined, wide: false });
  openKind('all');
  const toolLineOf = (tree: FakeNode, label: string) => findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === label)!;
  try {
    // 1. PluginRow skill: the heads Whole plugin and This skill, .details-tools-plugin, each whole-plugin act a box under Whole plugin.
    const heads = (tree: FakeNode) => findAll(tree, el => el.classList.contains('details-tools-col')).map(textOf);
    const skillId = 'skills-release-helper@team/release-notes';
    findById(libraryTable() as unknown as FakeNode, `open-${skillId}`)!.click();
    const skillTree = libraryTable() as unknown as FakeNode;
    const head = findNode(skillTree, el => el.classList.contains('details-tools-head'))!;
    assert.ok(head.classList.contains('details-tools-head-cols'));
    assert.deepEqual(heads(skillTree), ['This skill', 'Plugin']);
    assert.ok(findNode(skillTree, el => el.classList.contains('details-tools'))!.classList.contains('details-tools-plugin'));
    const boxIn = (tree: FakeNode, id: string) => { const box = findById(tree, id)!; return [box.attrs['aria-haspopup'], textOf(box)]; };
    assert.deepEqual(boxIn(skillTree, `line-${skillId}-claude-cli`), ['dialog', 'Turn off plugin…']);
    assert.deepEqual(boxIn(skillTree, `line-all-${skillId}-copilot-cli`), ['dialog', 'Add more…']);
    assert.deepEqual(boxIn(skillTree, `line-all-${skillId}-pi-cli`), ['dialog', 'Add more…']);

    // 2. PluginRow agent: This agent's head and .details-tools-plugin.
    const agentId = 'agents-release-helper@team/release-reviewer';
    findById(libraryTable() as unknown as FakeNode, `open-${agentId}`)!.click();
    const agentTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(agentTree), ['Plugin or its items', 'This agent']);
    assert.ok(findNode(agentTree, el => el.classList.contains('details-tools'))!.classList.contains('details-tools-plugin'));

    // 3. Mixed MCP PluginRow: This server's head + Copilot CLI bare-name switch visibly qualified as "Same-name servers" with clickable (?) infoMark (distinct line-info-plugin prefix, no hover-only title) while In each tool card keeps full explanation.
    const mcpId = 'mcp-shared-docs@team/docs';
    findById(libraryTable() as unknown as FakeNode, `open-${mcpId}`)!.click();
    const mcpTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(mcpTree), ['Plugin or its items', 'This server']);
    assert.ok(findNode(mcpTree, el => el.classList.contains('details-tools'))!.classList.contains('details-tools-plugin'));
    const copilotMcp = toolLineOf(mcpTree, 'Copilot CLI');
    const copilotLine = findNode(copilotMcp, el => el.classList.contains('details-tool-line'))!;
    assert.ok('data-info-block' in copilotLine.attrs, 'Same-name servers line marks data-info-block for infoMark placement');
    assert.equal(copilotLine.children.filter((c): c is string => typeof c === 'string').join(''), 'Same-name servers', 'Copilot CLI MCP switch visibly qualifies bare-name scope beside This server');
    assert.equal(copilotLine.attrs.title, undefined, 'Same-name servers uses infoMark card instead of competing hover-only title');
    const pluginMark = findById(copilotLine, `line-info-plugin-${mcpId}-copilot-cli`)!;
    assert.ok(pluginMark && pluginMark.classList.contains('info-mark'), 'PluginRow Same-name servers renders clickable infoMark with line-info-plugin prefix');
    assert.equal(pluginMark.attrs['aria-label'], 'About Same-name servers');
    assert.equal(pluginMark.attrs['aria-describedby'], `line-info-plugin-${mcpId}-copilot-cli-card`);
    assert.equal(textOf(findById(copilotLine, `line-info-plugin-${mcpId}-copilot-cli-card`)!), copilotByName('docs', false), 'infoMark card carries full copilotByName explanation');
    assert.ok(textOf(findById(mcpTree, `shared-${mcpId}-card`)!).includes('Copilot CLI goes by the name'));

    // 3b. Folded canonical MCP ItemRow on Copilot CLI: Same-name servers (?) keeps canonical line-info prefix (distinct from line-info-plugin).
    findById(libraryTable() as unknown as FakeNode, 'open-mcp-folded-docs')!.click();
    const foldedMcpTree = libraryTable() as unknown as FakeNode;
    const foldedCopilotLine = findNode(toolLineOf(foldedMcpTree, 'Copilot CLI'), el => el.classList.contains('details-tool-line'))!;
    assert.equal(foldedCopilotLine.children.filter((c): c is string => typeof c === 'string').join(''), 'Same-name servers');
    assert.equal(foldedCopilotLine.attrs.title, undefined);
    const canonicalMark = findById(foldedCopilotLine, 'line-info-mcp-folded-docs-copilot-cli')!;
    assert.ok(canonicalMark && canonicalMark.classList.contains('info-mark'), 'folded canonical ItemRow keeps line-info prefix');
    assert.equal(findById(foldedCopilotLine, 'line-info-plugin-mcp-folded-docs-copilot-cli'), undefined);
    assert.equal(textOf(findById(foldedCopilotLine, 'line-info-mcp-folded-docs-copilot-cli-card')!), copilotByName('folded-docs', false));

    // 4. 1-item plugin: Claude Code's switch under This skill says on its hover that it turns the whole plugin (no spurious (?) mark).
    const soloId = 'skills-solo-kit@team/solo-skill';
    findById(libraryTable() as unknown as FakeNode, `open-${soloId}`)!.click();
    const soloTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(soloTree), ['This skill', 'Plugin']);
    const soloLine = findNode(toolLineOf(soloTree, 'Claude Code'), el => el.classList.contains('details-tool-line'))!;
    assert.equal(textOf(soloLine), '');
    assert.equal(findNode(soloLine, el => el.classList.contains('info-mark')), undefined);
    assert.match(findById(cellOf(toolLineOf(soloTree, 'Claude Code'), 'item')!, `enable-${soloId}-claude-cli`)!.attrs['aria-label']!, /Click to turn the whole plugin solo-kit off in Claude Code\.$/);

    // 5. Canonical plugin-linked ItemRow: its heads, .details-tools-plugin, and placeWholeAlt's box.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-linked-skill')!.click();
    const linkedTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(linkedTree), ['This skill', 'Plugin']);
    assert.ok(findNode(linkedTree, el => el.classList.contains('details-tools'))!.classList.contains('details-tools-plugin'));
    assert.deepEqual(boxIn(linkedTree, 'line-all-skills-linked-skill-pi-cli'), ['dialog', 'Add more…']);

    // 6. Ordinary personal ItemRow: no heads and no .details-tools-plugin.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-code-review')!.click();
    const personalTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(personalTree), []);
    assert.equal(findNode(personalTree, el => el.classList.contains('details-tools-plugin')), undefined);

    // 7. 1-tool Claude Code-only multi-item plugin (no single-item switch on any line): its one line in the same columns, under the same heads.
    state.home = { ...state.home!, sync: { ...state.home!.sync, managed: ['claude-cli'], present: ['claude-cli'] }, skills: { ...state.home!.skills, tools: ['claude-cli'] } } as HomeView;
    findById(libraryTable() as unknown as FakeNode, `open-${skillId}`)!.click();
    const oneToolTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(heads(oneToolTree), ['This skill', 'Plugin']);
    assert.ok(findNode(oneToolTree, el => el.classList.contains('details-tools-plugin')));
  } finally {
    state.usage = prevUsage;
    pluginsView = null;
  }
});

test('skillsBrowser toggles narrow single-pane files list, preserves reader scroll and clears stale Find on Back, preserves filesListOpen on placed restoration, and uses .fold.details-paths for Where each copy is', () => {
  const alpha = makeFact('alpha', { on: true, copies: { 'claude-cli': makeCopy('alpha') } });
  const beta = makeFact('beta', { on: true, copies: { 'claude-cli': makeCopy('beta') } });
  state.home = makeFiveToolHome([alpha, beta], { alpha: makeItem('alpha', true), beta: makeItem('beta', true) });
  Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'files', item: 'alpha', visit: 302 });
  let capturedOffsetsOnSelect: Map<string, number> | undefined;
  const drawFiles = () => {
    const tree = skillsBrowser(
      () => ({ where: [h('p.copy-entry', {}, 'Claude Code copy')], contents: [h('pre.content', {}, 'Body')] }),
      key => {
        capturedOffsetsOnSelect = offsetsNow();
        state.item = key;
        syncDraw();
      },
    ) as unknown as FakeNode;
    const isOpen = findNode(tree, el => el.classList.contains('files-split'))!.classList.contains('files-list-open');
    const detailCol = findById(tree, 'skill-detail') as FakeNode & { offsetParent?: unknown };
    const detailScroll = findById(tree, 'detail-scroll') as FakeNode & { offsetParent?: unknown; scrollLeft?: number };
    const listEl = findById(tree, 'skills-list') as FakeNode & { offsetParent?: unknown };
    detailCol.offsetParent = isOpen ? null : tree;
    detailScroll.offsetParent = isOpen ? null : tree;
    listEl.offsetParent = isOpen ? tree : null;
    drawnTree = tree;
    return tree;
  };
  const syncDraw = () => drawFiles();
  setRenderer(() => { syncDraw(); });
  try {
    openFiles('alpha', false);

    // Initial state: focused reader (.files-split without .files-list-open), button "Skills (2)" with no hover for skills left out, wherePaths uses .fold.details-paths.
    const first = drawnTree!;
    const split = findNode(first, el => el.classList.contains('files-split'))!;
    assert.ok(split, 'Files view marks .split with .files-split');
    assert.equal(split.classList.contains('files-list-open'), false, 'narrow Files starts in focused reader mode');
    const toggleBtn = findById(first, 'files-list-toggle')!;
    assert.equal(textOf(toggleBtn), 'Skills (2)');
    assert.equal(toggleBtn.attrs['aria-expanded'], 'false');
    assert.equal(toggleBtn.attrs['aria-controls'], 'skills-list');
    assert.equal(toggleBtn.attrs.title, undefined, 'no hover when no skill only through a plugin is left out');
    assert.equal(toggleBtn.attrs['aria-description'], undefined);
    // The list's head counts it as the toggle does (wide content shows the list and no toggle).
    const head = (tree: FakeNode) => findNode(tree, el => el.classList.contains('list-head'))!;
    assert.deepEqual([textOf(head(first)), head(first).attrs.title], ['Skills (2)', undefined]);

    // With 1 and 2 skills only through a plugin, the toggle counts the list against the Library's Skills and its hover says why (singular and plural).
    const prevPluginItems = state.home!.pluginItems;
    state.home = {
      ...state.home!,
      pluginItems: [{
        tool: 'claude-cli', plugin: 'issue-tracker', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
        items: [{ kind: 'skill', name: 'triage', description: 'Triage.', path: 'skills/triage', keyName: 'triage' }],
      }],
    } as HomeView;
    const onePluginBtn = findById(syncDraw(), 'files-list-toggle')!;
    assert.equal(textOf(onePluginBtn), 'Skills (2 of 3)');
    assert.equal(onePluginBtn.attrs.title, '1 skill only through a plugin isn’t listed here: the Library lists it.');
    assert.equal(onePluginBtn.attrs['aria-description'], onePluginBtn.attrs.title);
    const oneHead = head(drawnTree!);
    assert.deepEqual([textOf(oneHead), oneHead.attrs.title, oneHead.attrs['aria-description']], ['Skills (2 of 3)', onePluginBtn.attrs.title, onePluginBtn.attrs.title]);
    state.home = {
      ...state.home!,
      pluginItems: [{
        tool: 'claude-cli', plugin: 'issue-tracker', source: '/market', marketName: 'team', version: '1.0.0', off: false, listed: true,
        items: [
          { kind: 'skill', name: 'triage', description: 'Triage.', path: 'skills/triage', keyName: 'triage' },
          { kind: 'skill', name: 'release-notes', description: 'Notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        ],
      }],
    } as HomeView;
    const twoPluginBtn = findById(syncDraw(), 'files-list-toggle')!;
    assert.equal(textOf(twoPluginBtn), 'Skills (2 of 4)');
    assert.equal(twoPluginBtn.attrs.title, '2 skills only through a plugin aren’t listed here: the Library lists them.');
    assert.equal(twoPluginBtn.attrs['aria-description'], twoPluginBtn.attrs.title);
    assert.deepEqual([textOf(head(drawnTree!)), head(drawnTree!).attrs.title], ['Skills (2 of 4)', twoPluginBtn.attrs.title]);
    state.home = { ...state.home!, pluginItems: prevPluginItems } as HomeView;
    syncDraw();

    // Where each copy is uses .fold.details-paths > summary.fold-head with label before .fold-chevron, preserving manual toggle across redraws.
    const where = findNode(first, el => el.tag === 'details' && el.classList.contains('details-paths'))! as FakeNode & { open?: boolean };
    assert.ok(where.classList.contains('fold'), 'Where each copy is uses .fold styling matching Versions');
    const summary = findNode(where, el => el.tag === 'summary' && el.classList.contains('fold-head'))!;
    assert.equal(textOf(summary), 'Where each copy is');
    assert.equal(summary.children[0], 'Where each copy is', 'label precedes chevron');
    assert.ok((summary.children[1] as FakeNode)?.classList.contains('fold-chevron'), 'chevron carries .fold-chevron');
    where.open = false;
    summary.click();
    const afterOpen = syncDraw();
    const whereAfter = findNode(afterOpen, el => el.tag === 'details' && el.classList.contains('details-paths'))!;
    assert.equal('open' in whereAfter.attrs, true, 'manual open override survives redraw');

    // Scroll alpha reader to 240, toggle list open and return via Show file & Escape: scrollTop 240 is restored each time.
    findById(drawnTree!, 'detail-scroll')!.scrollTop = 240;
    findById(drawnTree!, 'files-list-toggle')!.click();
    const opened = drawnTree!;
    assert.equal(findNode(opened, el => el.classList.contains('files-split'))!.classList.contains('files-list-open'), true);
    const showFileBtn = findById(opened, 'files-list-toggle')!;
    assert.equal(textOf(showFileBtn), 'Show file');
    assert.ok((showFileBtn.attrs['aria-label'] ?? '').includes('Show file') && (showFileBtn.attrs['aria-label'] ?? '').includes('alpha'));
    assert.equal(showFileBtn.attrs['aria-expanded'], 'true');
    assert.equal(findById(opened, 'detail-scroll')!.scrollTop, 0, 'hidden reader has DOM scrollTop 0 while list is open');
    assert.equal(offsetsNow().get('detail-scroll'), 240, 'offsetsNow exposes saved hidden reader scrollTop for Back history');

    // openFiles(key, true) (Back/Forward restoration) preserves filesListOpen, while openFiles(key, false) resets it.
    openFiles('alpha', true);
    assert.equal(findNode(drawnTree!, el => el.classList.contains('files-split'))!.classList.contains('files-list-open'), true, 'placed restore preserves filesListOpen');
    // Returning via Show file restores alpha's 240 scrollTop.
    findById(drawnTree!, 'files-list-toggle')!.click();
    assert.equal(findNode(drawnTree!, el => el.classList.contains('files-split'))!.classList.contains('files-list-open'), false, 'Show file returns to focused reader');
    assert.equal(findById(drawnTree!, 'detail-scroll')!.scrollTop, 240, 'Show file restores narrow reader scrollTop');

    // Returning via Escape (closeFilesList()) also restores scrollTop 240.
    findById(drawnTree!, 'files-list-toggle')!.click();
    assert.equal(closeFilesList(), true);
    assert.equal(findById(drawnTree!, 'detail-scroll')!.scrollTop, 240, 'Escape (closeFilesList) restores narrow reader scrollTop');

    // Fresh openFiles resets filesListOpen and clears saved scrollTop.
    findById(drawnTree!, 'files-list-toggle')!.click();
    openFiles('alpha', false);
    assert.equal(findNode(drawnTree!, el => el.classList.contains('files-split'))!.classList.contains('files-list-open'), false, 'fresh openFiles resets filesListOpen');
    assert.equal(findById(drawnTree!, 'detail-scroll')!.scrollTop, 0);

    // Narrow A (scrolled 240) -> list -> Find "beta" -> pick B -> B opens at 0, offsetsNow recorded 240 for A, and Back (openFiles('alpha', true)) clears stale Find so reopening list shows alpha selected.
    findById(drawnTree!, 'detail-scroll')!.scrollTop = 240;
    findById(drawnTree!, 'files-list-toggle')!.click();
    const findBox = findById(drawnTree!, 'skills-find') as FakeNode & { oninput?: (e: unknown) => void };
    findBox.oninput?.({ target: { value: 'beta' } });
    assert.equal(findById(drawnTree!, 'list-skills-alpha'), undefined, 'Find "beta" hides alpha');
    assert.ok(findById(drawnTree!, 'list-skills-beta'), 'Find "beta" shows beta');
    capturedOffsetsOnSelect = undefined;
    findById(drawnTree!, 'list-skills-beta')!.click();
    const savedOnSelect = capturedOffsetsOnSelect as Map<string, number> | undefined;
    assert.equal(state.item, 'beta');
    assert.equal(savedOnSelect?.get('detail-scroll'), 240, 'choosing B captures A’s saved reader scrollTop for Back');
    assert.equal(findById(drawnTree!, 'detail-scroll')!.scrollTop, 0, 'newly selected B starts at top');
    assert.equal(findNode(drawnTree!, el => el.classList.contains('files-split'))!.classList.contains('files-list-open'), false, 'picking a skill returns to focused reader');

    // Back to A clears stale Find ("beta") that hid alpha, so reopening narrow list shows alpha visible and selected.
    openFiles('alpha', true);
    findById(drawnTree!, 'files-list-toggle')!.click();
    assert.equal((findById(drawnTree!, 'skills-find') as FakeNode & { attrs: Record<string, string> }).attrs.value ?? '', '', 'Back to hidden skill clears stale Find');
    const alphaRow = findById(drawnTree!, 'list-skills-alpha')!;
    assert.ok(alphaRow, 'reopening narrow list after Back shows alpha');
    assert.equal(alphaRow.classList.contains('selected'), true, 'alpha is selected in reopened narrow list');

    // Typing a query that hides alpha, returning via Show file, and reopening the list (Skills) also clears stale Find hiding alpha.
    (findById(drawnTree!, 'skills-find') as FakeNode & { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'beta' } });
    findById(drawnTree!, 'files-list-toggle')!.click();
    findById(drawnTree!, 'files-list-toggle')!.click();
    assert.ok(findById(drawnTree!, 'list-skills-alpha')?.classList.contains('selected'), 'reopening narrow list clears stale Find hiding current selection');

    // Leaving Files via backFromFiles while narrow list is open keeps saved reader scroll through departure offsetsNow(), then clears it.
    findById(drawnTree!, 'files-list-toggle')!.click();
    findById(drawnTree!, 'detail-scroll')!.scrollTop = 240;
    findById(drawnTree!, 'files-list-toggle')!.click();
    let capturedOnBack: Map<string, number> | undefined;
    setRenderer(() => { capturedOnBack = offsetsNow(); });
    backFromFiles();
    const savedOnBack = capturedOnBack as Map<string, number> | undefined;
    assert.equal(savedOnBack?.get('detail-scroll'), 240, 'backFromFiles preserves saved reader scroll through departure offsetsNow()');
    assert.equal(offsetsNow().get('detail-scroll'), undefined, 'backFromFiles clears saved reader scroll right after departure');
  } finally {
    setRenderer(() => {});
    drawnTree = undefined;
  }
});

test('single-tool plain Off row keeps In each tool (?) with moved routine note, and usedCell separates Off-everywhere blank from On-untracked use unknown and Off-with-recent-use', () => {
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const nowIso = new Date().toISOString();
  const offPlain = makeFact('off-solo', { description: 'Solo off.' });
  const offRecent = makeFact('off-used', { description: 'Off with recent sessions.' });
  const onAgyOnly = makeFact('agy-only', {
    on: true,
    except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'],
    copies: { 'antigravity-cli': makeCopy('agy-only') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['antigravity-cli'], ownCopy: [] },
  });
  const onClaude = makeFact('claude-on', {
    on: true,
    copies: { 'claude-cli': makeCopy('claude-on') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const prevUsage = state.usage;
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const flagStore = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => flagStore.get(k) ?? null,
      setItem: (k: string, v: string) => { flagStore.set(k, String(v)); },
      removeItem: (k: string) => { flagStore.delete(k); },
    },
  });
  try {
    // 1. Single-tool plain Off row still renders In each tool (?) with the moved routine Off note.
    const oneTool = makeFiveToolHome([offPlain], { 'off-solo': makeItem('off-solo', false) });
    state.home = { ...oneTool, sync: { ...oneTool.sync, managed: ['claude-cli'], present: ['claude-cli'] }, skills: { ...oneTool.skills, tools: ['claude-cli'] } } as HomeView;
    state.usage = { state: 'failed', gen: 1 };
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 303, wide: false });
    openKind('skills');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-off-solo')!.click();
    const soloTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(soloTree, el => el.classList.contains('details-status')), undefined);
    assert.ok(textOf(findById(soloTree, 'shared-skills-off-solo-card')!).includes('On puts it in each tool below that can take it.'), '1-tool plain Off row keeps In each tool (?) card with moved note');

    // 2. usedCell: Off-everywhere without recent use -> blank; On-only-in-untracked (Antigravity) -> use unknown; Off-with-recent-sessions -> recent figure; On-in-tracked -> no use seen.
    const sixBase = makeFiveToolHome([offPlain, offRecent, onAgyOnly, onClaude], {
      'off-solo': makeItem('off-solo', false),
      'off-used': makeItem('off-used', false),
      'agy-only': makeItem('agy-only', true, onAgyOnly.except),
      'claude-on': makeItem('claude-on', true),
    });
    state.home = { ...sixBase, sync: { ...sixBase.sync, managed: six, present: six }, skills: { ...sixBase.skills, tools: six } } as HomeView;
    state.usage = {
      state: 'ready', gen: 2,
      data: {
        at: nowIso,
        tools: [
          { tool: 'claude-cli', sessions: 4, recent: 4, from: OLD_AT, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'off-used', sessions: [0, 1], last: nowIso }] },
          { tool: 'antigravity-cli', sessions: 0, recent: 0, tells: {}, used: [] },
        ],
      },
    };
    openKind('skills');
    const usedOf = (tree: FakeNode, id: string) => {
      const row = findAll(tree, el => el.attrs['data-key'] === id)[0]!;
      const cell = findNode(row, el => el.classList.contains('ov-used'))!;
      return { text: textOf(cell), title: cell.attrs.title };
    };
    const orderSel = findById(libraryTable() as unknown as FakeNode, 'item-order') as FakeNode & { onchange: (e: unknown) => void };
    orderSel.onchange({ target: { value: 'most-used' } });
    const mostTree = libraryTable() as unknown as FakeNode;
    assert.deepEqual(usedOf(mostTree, 'skills-off-solo'), { text: '', title: undefined }, 'Off-everywhere with no recent use stays blank');
    assert.equal(usedOf(mostTree, 'skills-agy-only').text, 'use unknown', 'On in untracked Antigravity only keeps use unknown');
    assert.equal(usedOf(mostTree, 'skills-claude-on').text, 'no use seen', 'On in tracked Claude Code keeps no use seen');
    assert.equal(usedOf(mostTree, 'skills-off-used').text, '2 sessions', 'Off item with recent recorded sessions keeps its session count');
    orderSel.onchange({ target: { value: 'name' } });
  } finally {
    state.usage = prevUsage;
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
});

test('opened unreadable MCP, Skills, and Agents rows omit ordinary per-tool switches, preserve plugin controls, and refuse stale flipInHarness clicks', async () => {
  const unseenMcp = makeFact('relay', {
    on: true,
    copies: { 'claude-cli': makeCopy('relay') },
    unseen: { 'copilot-cli': 'mcp-config.json could not be read as JSON.' },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const unseenOffSkill = makeFact('quiet-skill', {
    on: false,
    copies: {},
    unseen: { 'claude-cli': 'Skills folder could not be read.' },
  });
  const unseenAgent = makeFact('checker', {
    on: true,
    copies: { 'claude-cli': makeCopy('checker') },
    unseen: { 'codex-cli': 'Agents folder could not be read.' },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const unseenPlugged = makeFact('plug-keep', {
    on: true,
    copies: { 'copilot-cli': makeCopy('plug-keep') },
    unseen: { 'claude-cli': 'Skills folder could not be read.', 'codex-cli': 'Skills folder could not be read.' },
    plugin: { 'claude-cli': { plugin: 'demo-pack', marketplace: 'demo-market', name: 'plug-keep' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
  });
  const plugItems: HomeView['pluginItems'] = [{
    tool: 'claude-cli', plugin: 'demo-pack', source: '/market', marketName: 'demo-market', version: '1.0.0', off: false, listed: true,
    items: [
      { kind: 'skill', name: 'plug-keep', description: 'Plugin skill.', path: 'skills/plug-keep', keyName: 'plug-keep' },
      { kind: 'skill', name: 'plug-other', description: 'Other skill.', path: 'skills/plug-other', keyName: 'plug-other' },
    ],
  }];
  const base = makeFiveToolHome([unseenOffSkill, unseenPlugged], { 'quiet-skill': makeItem('quiet-skill', false), 'plug-keep': makeItem('plug-keep', true) }, plugItems);
  state.home = {
    ...base,
    mcp: { ...base.mcp, items: [unseenMcp], library: { relay: makeItem('relay', true) } },
    agents: { ...base.agents, items: [unseenAgent], library: { checker: makeItem('checker', true) } },
  } as HomeView;
  pluginsView = {
    home: base.home, tools: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'],
    clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{
      source: '/market', name: 'demo-market', origins: ['central-knot'], sourceLabel: 'demo-market', kind: 'folder',
      plugins: [{
        name: 'demo-pack', displayName: 'Demo Pack', description: '',
        components: { skills: 2, skillNames: ['plug-keep', 'plug-other'], commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'demo-pack': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/demo-pack', version: '1.0.0' } } },
      switches: {
        'demo-pack': {
          entry: { id: 'dp-id', source: '/market', marketName: 'demo-market', plugin: 'demo-pack', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
          tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'codex-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true }, 'opencode-cli': { wanted: false, has: 'none', takes: true } },
        },
      },
    }],
  } as unknown as PluginsView;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 304, outcome: undefined, wide: false });
  try {
  openKind('all');

  // Library: MCP On row with unseen Copilot CLI shows Can't read in switch place (with reason card) and omits Copilot CLI switch while keeping Claude Code switch.
  findById(libraryTable() as unknown as FakeNode, 'open-mcp-relay')!.click();
  const mcpTree = libraryTable() as unknown as FakeNode;
  const copilotLine = findAll(mcpTree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === 'Copilot CLI')!;
  assert.equal(textOf(findNode(copilotLine, el => el.classList.contains('details-tool-line'))!), '');
  assert.equal(textOf(findById(copilotLine, 'line-state-mcp-relay-copilot-cli')!), 'Can’t read');
  assert.equal(textOf(findById(copilotLine, 'line-state-mcp-relay-copilot-cli-card')!), 'mcp-config.json could not be read as JSON.');
  assert.equal(findById(mcpTree, 'enable-mcp-relay-copilot-cli'), undefined, 'unseen MCP tool omits On/Off switch');
  assert.ok(findById(mcpTree, 'enable-mcp-relay-claude-cli'), 'readable MCP tool keeps switch');

  // Harnesses tab: tabSwitch shows "Can’t read" with unseen hover and opening the row omits the unseen tool switch.
  Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'mcp', visit: 305 });
  findById(itemsTable('mcp', 'copilot-cli') as unknown as FakeNode, 'open-mcp-relay')!.click();
  const tabMcpTree = itemsTable('mcp', 'copilot-cli') as unknown as FakeNode;
  const tabState = findNode(tabMcpTree, el => el.classList.contains('tab-state'))!;
  assert.ok(tabState, 'Harnesses tab renders .tab-state instead of a live switch when tool is unseen');
  assert.equal(textOf(tabState), 'Can’t read');
  assert.equal(tabState.attrs.title, 'mcp-config.json could not be read as JSON.');
  assert.equal(findById(tabMcpTree, 'enable-mcp-relay-copilot-cli'), undefined, 'Harnesses tab opened row omits unseen tool switch');

  // Library: Off skill and On agent with unseen tools also omit those tools' switches.
  Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 306 });
  openKind('all');
  findById(libraryTable() as unknown as FakeNode, 'open-skills-quiet-skill')!.click();
  const offSkillTree = libraryTable() as unknown as FakeNode;
  assert.equal(findById(offSkillTree, 'enable-skills-quiet-skill-claude-cli'), undefined, 'unseen Off skill omits Claude Code switch');
  assert.ok(findById(offSkillTree, 'enable-skills-quiet-skill-copilot-cli'), 'readable Off skill tool keeps switch');

  findById(libraryTable() as unknown as FakeNode, 'open-agents-checker')!.click();
  const agentTree = libraryTable() as unknown as FakeNode;
  assert.equal(findById(agentTree, 'enable-agents-checker-codex-cli'), undefined, 'unseen agent tool omits Codex switch');
  assert.ok(findById(agentTree, 'enable-agents-checker-claude-cli'), 'readable agent tool keeps switch');

  // Plugin-sourced tool keeps its plugin control even when another tool (or the same tool's skills folder) is unseen, while non-plugin unseen tool omits its ordinary switch.
  findById(libraryTable() as unknown as FakeNode, 'open-skills-plug-keep')!.click();
  const pluggedTree = libraryTable() as unknown as FakeNode;
  assert.ok(findById(pluggedTree, 'line-skills-plug-keep-claude-cli'), 'plugin control survives alongside unseen folder');
  assert.equal(findById(pluggedTree, 'enable-skills-plug-keep-codex-cli'), undefined, 'non-plugin unseen tool still omits switch');

  // Stale flipInHarness click drawn while readable refuses when look() sees the tool became unseen.
  let applied = 0;
  const origApplyServers = window.centralKnot.applyServers;
  const origLook = window.centralKnot.look;
  const readableRelay = makeFact('relay', {
    on: true,
    copies: { 'claude-cli': makeCopy('relay'), 'copilot-cli': makeCopy('relay') },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli', 'copilot-cli'], ownCopy: [] },
  });
  const drawnReadable = switchDrawn({ key: 'relay', hashes: { 'claude-cli': 'h-relay', 'copilot-cli': 'h-relay' }, plan: readableRelay.plan }, state.home!.mcp.library.relay, 'copilot-cli');
  assert.deepEqual(drawnReadable, { at: 'switch', is: 'current', out: false }, 'drawn state starts as a readable switch');
  (window.centralKnot as { applyServers: unknown }).applyServers = async () => { applied++; return { results: [], reloads: [] }; };
  (window.centralKnot as { look: unknown }).look = async () => state.home!;
  state.outcome = undefined;
  let resolveDone!: () => void;
  const done = new Promise<void>(resolve => { resolveDone = resolve; });
  setRenderer(() => { if (state.outcome) resolveDone(); });
  try {
    flipInHarness('mcp', 'relay', 'relay', 'copilot-cli', drawnReadable);
    await done;
    const outcome = state.outcome as Outcome | undefined;
    assert.equal(applied, 0, 'flipInHarness refuses when readable switch became unseen');
    assert.equal(outcome?.refused, true);
    assert.match(outcome?.text ?? '', /Nothing was changed\./);
  } finally {
    setRenderer(() => {});
    (window.centralKnot as { applyServers: unknown }).applyServers = origApplyServers;
    (window.centralKnot as { look: unknown }).look = origLook;
  }
  } finally {
    pluginsView = null;
  }
});

test('an opened row is revealed never upward and not after it closed; an untouched Library plugin row is revealed again after a redraw on shrink, undock and the listing\'s arrival, never after the person scrolled', async () => {
  await withLiveLibraryDom(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevGetById = document.getElementById;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '8px', marginTop: '0px', marginBottom: '0px' });

    const pluginItems: HomeView['pluginItems'] = [{
      tool: 'claude-cli', plugin: 'release-helper', source: '/market', marketName: 'team', version: '0.4.1', off: false, listed: true,
      // release-tidy only puts a row after release-notes, for a reveal that must not measure it once release-notes closed.
      items: [{ kind: 'skill', name: 'release-notes', description: 'Drafts release notes.', path: 'skills/release-notes', keyName: 'release-notes' },
        { kind: 'skill', name: 'release-tidy', description: 'Tidies.', path: 'skills/release-tidy', keyName: 'release-tidy' }],
    }];
    const makeMarket = (ver: string) => ({
      home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
      marketplaces: [{
        source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
        plugins: [{ name: 'release-helper', displayName: 'Release Helper', description: '', components: { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
        states: { 'release-helper': { 'claude-cli': { state: 'installed', path: '/home/.claude/plugins/release-helper', version: ver } } },
        switches: { 'release-helper': { entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli'] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: false, has: 'none', takes: true } } } },
      }],
    }) as unknown as PluginsView;

    const mainNode = makeElement('main') as FakeNode & { clientWidth: number; clientHeight: number };
    mainNode.id = 'main';
    const geom = { listTop: 100, listH: 600, rowTop: 220, rowH: 40, underH: 300, mainW: 1084, mainH: 760, savedScroll: 0 };
    const wireSiblings = (node: FakeNode) => {
      const els = node.children.filter((c): c is FakeNode => !!c && typeof c === 'object' && 'tag' in c);
      for (let i = 0; i < els.length; i++) {
        (els[i] as FakeNode & { nextElementSibling: FakeNode | null }).nextElementSibling = els[i + 1] ?? null;
        wireSiblings(els[i]!);
      }
    };
    const applyLayout = (tree: FakeNode, initialScroll: number) => {
      wireSiblings(tree);
      mainNode.clientWidth = geom.mainW;
      mainNode.clientHeight = geom.mainH;
      const list = tree.querySelector('.scroll') as (FakeNode & { clientHeight: number; offsetHeight: number }) | null;
      if (list) {
        list.clientHeight = geom.listH;
        list.offsetHeight = geom.listH;
        list.rect = { top: geom.listTop, bottom: geom.listTop + geom.listH, height: geom.listH };
        list.scrollTop = initialScroll;
      }
      const row = tree.querySelector('.ov-row[data-key="skills-release-helper@team/release-notes"]') as (FakeNode & { nextElementSibling?: FakeNode | null; offsetHeight: number }) | null;
      if (row) {
        const y = geom.listTop + geom.rowTop - (list?.scrollTop ?? 0);
        row.offsetHeight = geom.rowH;
        row.rect = { top: y, bottom: y + geom.rowH, height: geom.rowH };
        // Whatever follows the row reaches underH below it: its details box, or once the row closed, the next row.
        const under = row.nextElementSibling as (FakeNode & { offsetHeight: number }) | null;
        if (under) {
          under.offsetHeight = geom.underH;
          under.rect = { top: y + geom.rowH, bottom: y + geom.rowH + geom.underH, height: geom.underH };
        }
        const opened = row.parent?.classList.contains('ov-opened') ? row.parent : null;
        if (opened) opened.rect = { top: y, bottom: y + geom.rowH + (under ? geom.underH : 0), height: geom.rowH + (under ? geom.underH : 0) };
      }
    };
    // Mimic renderer.ts: replace page tree, runAfterLayout() while new scroller is at 0, then restore saved scrollTop.
    const redrawLikeRenderer = (overrideScroll?: number) => {
      const prevList = drawnTree?.querySelector('.scroll');
      geom.savedScroll = overrideScroll !== undefined ? overrideScroll : (prevList ? prevList.scrollTop : geom.savedScroll);
      drawnTree = libraryTable() as unknown as FakeNode;
      applyLayout(drawnTree, 0);
      runAfterLayout();
      const nextList = drawnTree.querySelector('.scroll');
      if (nextList) {
        nextList.scrollTop = geom.savedScroll;
        applyLayout(drawnTree, geom.savedScroll);
      }
    };
    const flushFrames = () => {
      for (const fn of frames.splice(0)) fn();
      if (drawnTree) applyLayout(drawnTree, drawnTree.querySelector('.scroll')?.scrollTop ?? geom.savedScroll);
    };
    const listTop = () => drawnTree!.querySelector('.scroll')!.scrollTop;

    document.getElementById = (id: string) => (id === 'main' ? (mainNode as unknown as HTMLElement) : prevGetById(id));
    state.home = { ...makeFiveToolHome([makeFact('alpha', { on: true })], { alpha: makeItem('alpha', true) }, pluginItems), readId: 401 } as HomeView;
    const prevUsage = state.usage;
    state.usage = { state: 'failed', gen: 1 };
    pluginsView = makeMarket('0.4.1');
    market.read.data = pluginsView;
    market.read.state = 'ready';
    market.details.clear();
    market.previous.clear();
    setRenderer(() => redrawLikeRenderer());

    try {
      const id = 'skills-release-helper@team/release-notes';
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 401, outcome: undefined, busy: undefined, wide: false });
      openKind('all');

      // 1. Clamped initial reveal: row already anchored at relTop = 0 (< scrollMarginTop 8) must NOT scroll upward by -8px.
      geom.rowTop = 40; // relTop = 40 - 40 = 0 < 8
      geom.listH = 260; // past > 0 so revealInline runs
      redrawLikeRenderer(40);
      findById(drawnTree!, `open-${id}`)!.click();
      flushFrames();
      assert.equal(listTop(), 40, 'clamped room keeps top-anchored row at scrollTop 40 instead of scrolling upward to 32');

      // 2. Stale frame guard: closing the row before the initial reveal rAF runs must not measure the next row (release-tidy) or scroll.
      findById(drawnTree!, `open-${id}`)!.click(); // close
      flushFrames();
      geom.rowTop = 200;
      geom.listH = 350;
      redrawLikeRenderer(0);
      findById(drawnTree!, `open-${id}`)!.click(); // open (queues rAF)
      findById(drawnTree!, `open-${id}`)!.click(); // close before rAF fires
      const closedRow = drawnTree!.querySelector(`.ov-row[data-key="${id}"]`) as (FakeNode & { nextElementSibling?: FakeNode | null }) | null;
      assert.equal(closedRow?.nextElementSibling?.attrs['data-key'], 'skills-release-helper@team/release-tidy');
      flushFrames();
      assert.equal(listTop(), 0, 'stale initial reveal frame after close leaves scrollTop untouched');

      // 3. Inline-to-inline shrink (1316 -> 860), temporary band immunity, and ordinary redraw stability.
      geom.listH = 600; geom.rowTop = 220; geom.underH = 300; geom.mainW = 1084; geom.mainH = 760;
      redrawLikeRenderer(0);
      findById(drawnTree!, `open-${id}`)!.click();
      flushFrames();
      assert.equal(listTop(), 0, 'fits at 1316×822 sidebar open without scrolling');
      // Temporarily taller band shrinks list height without changing #main or toolbar height -> must NOT scroll.
      geom.listH = 460;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 0, 'temporarily taller band without resize/wrap leaves scrollTop untouched');
      // Actual viewport shrink + toolbar wrap -> scrolls past = (220+40+300) - 352 = 208 (clamped by room = 220-8 = 212).
      geom.mainW = 804; geom.mainH = 500; geom.listH = 352;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 208, 'viewport shrink after scroll restoration reveals all 6 tools (past=208 <= room=212)');
      // Ordinary same-height redraw keeps scrollTop exact.
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 208, 'ordinary redraw leaves settled scrollTop untouched');

      // 4. Opening the sidebar moves the open row from the dock to under its row, the list as tall as before (a brand-new list, saved offset 60).
      findById(drawnTree!, `open-${id}`)!.click(); // close
      flushFrames();
      state.wide = true;
      geom.listH = 560; geom.rowTop = 260; geom.underH = 400; geom.mainW = 1260; geom.mainH = 760;
      redrawLikeRenderer(60);
      findById(drawnTree!, `open-${id}`)!.click(); // open docked
      flushFrames();
      assert.equal(listTop(), 60, 'opening while docked does not touch list scrollTop');
      // relTop = 260 - 60 = 200, room = 192, past = (100 + 200 + 40 + 400) - (100 + 560) = 80 -> scrollTop = 60 + 80 = 140.
      state.wide = false;
      geom.mainW = 1084;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 140, 'leaving the dock at the same list height reveals the panel under the row');

      // 4b. A docked row that a shrink leaves wholly below the list stays out of view when it comes back under its row: the row starts
      // at 100 + 400 = 500, past the list's end at 100 + 352 = 452, where past = 388 and room = 392 would otherwise pull it up.
      findById(drawnTree!, `open-${id}`)!.click(); // close
      flushFrames();
      state.wide = true;
      geom.listH = 560; geom.rowTop = 400; geom.underH = 300; geom.mainW = 1260; geom.mainH = 760;
      redrawLikeRenderer(0);
      findById(drawnTree!, `open-${id}`)!.click(); // open docked, the row in view
      flushFrames();
      state.wide = false;
      geom.mainW = 804; geom.mainH = 500; geom.listH = 352;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 0, 'a row wholly below the list after it leaves the dock is not pulled back into view');

      // 4c. A link opens the row (a notice's name: showRow) and the app scrolls it up a frame later (here to 100); that scroll is the
      // app's, not the person's, so a later shrink still reveals the panel.
      findById(drawnTree!, `open-${id}`)!.click(); // close
      flushFrames();
      geom.listH = 600; geom.rowTop = 240; geom.underH = 300; geom.mainW = 1084; geom.mainH = 760;
      redrawLikeRenderer(0);
      showRow('skills', 'release-helper@team/release-notes');
      const linked = drawnTree!.querySelector(`.ov-row[data-key="${id}"]`)!;
      (linked.parent?.classList.contains('ov-opened') ? linked.parent : linked).scrollIntoView = () => { drawnTree!.querySelector('.scroll')!.scrollTop = 100; applyLayout(drawnTree!, 100); };
      flushFrames();
      assert.equal(listTop(), 100, 'the link scrolls its row up the list');
      geom.mainW = 804; geom.mainH = 500; geom.listH = 352;
      redrawLikeRenderer();
      flushFrames();
      // The row starts at 100 + 240 - 100 = 240: past = (240 + 40 + 300) - 452 = 128, room = 240 - 100 - 8 = 132 -> 100 + 128 = 228.
      assert.equal(listTop(), 228, 'a shrink after a link opened the row reveals its panel');

      // 5. A listing that arrives after the row opened, at a nonzero saved scrollTop; growth with the same listing; then the person's scroll.
      findById(drawnTree!, `open-${id}`)!.click(); // close
      flushFrames();
      market.read.data = undefined;
      market.read.state = 'reading';
      geom.listH = 352; geom.rowTop = 180; geom.underH = 220; geom.mainW = 804; geom.mainH = 500;
      redrawLikeRenderer(80);
      findById(drawnTree!, `open-${id}`)!.click(); // relTop = 100, bottom = 100+40+220 = 360, past = 8 -> initial reveal moves scrollTop to 88
      flushFrames();
      assert.equal(listTop(), 88, 'initial reveal aligns pre-listing height at nonzero scroll');
      // Listing arrives and grows panel by 30px (underH: 220 -> 250, past = 30, room = 84) -> scrollTop moves 88 -> 118.
      market.read.data = makeMarket('0.4.2');
      market.read.state = 'ready';
      geom.underH = 250;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 118, 'marketplace listing settlement reveals newly grown panel lines');
      // The panel growing on a redraw with the same listing (a line's own result, say) leaves the list where it is.
      geom.underH = 270;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 118, 'growth without a new listing leaves scrollTop untouched');

      // Manual scroll guard: the person scrolls (leaving the row visible), an ordinary redraw puts that offset back, then shrink + listing growth must NOT move scrollTop.
      const scroller = drawnTree!.querySelector('.scroll')!;
      scroller.scrollTop = 150;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 150, 'ordinary redraw preserves manual scroll position');
      // A file opened under another row (alpha's own mark) is revealed under alpha; the person's scroll of the plugin row still holds.
      findById(drawnTree!, 'file-skills-alpha')!.click();
      await settled();
      flushFrames();
      assert.equal(listTop(), 150, 'opening another row’s file leaves the list where the person put it');
      market.read.data = makeMarket('0.4.3');
      geom.mainW = 760; geom.mainH = 440; geom.listH = 300; geom.underH = 290;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 150, 'after manual scroll and another row’s file, neither shrink nor a new listing moves scrollTop while the open row remains visible');

      // Ordinary non-plugin row is excluded from automatic shrink settle.
      findById(drawnTree!, `open-${id}`)!.click(); // close plugin row
      flushFrames();
      geom.listH = 600; geom.mainW = 1084; geom.mainH = 760;
      redrawLikeRenderer(0);
      findById(drawnTree!, 'open-skills-alpha')!.click();
      flushFrames();
      geom.mainW = 804; geom.mainH = 500; geom.listH = 200;
      redrawLikeRenderer();
      flushFrames();
      assert.equal(listTop(), 0, 'ordinary non-plugin row does not auto-scroll on shrink');
    } finally {
      state.wide = false;
      state.usage = prevUsage;
      pluginsView = null;
      market.read.data = undefined;
      market.details.clear();
      market.previous.clear();
      document.getElementById = prevGetById;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

// ---------- An opened plugin item's lines: a Whole plugin box and a This <kind> control on each (matrix.ts pluginLine) ----------

const RH_NOTES = 'skills-release-helper@team/release-notes', RH_REVIEWER = 'agents-release-helper@team/release-reviewer';
let releaseHelperReads = 9000;
/**
 * release-helper 0.4.1 installed in Claude Code alone (release-notes, release-reviewer and a hook), listed by team at /market and
 * recorded On, kept out of every other tool; `more` turns it off there (`claudeOff`), changes its record (`on`, `except`, `alone`),
 * puts its items in Pi (`pi`: all of them, or some), adds Library items, or lists it nowhere (`unlisted`).
 */
function releaseHelper(more: { claudeOff?: boolean; on?: boolean; except?: HarnessId[]; alone?: Partial<Record<HarnessId, string[]>>; pi?: 'all' | 'some';
  skills?: LibraryFacts[]; library?: Record<string, LibraryItem>; copilot?: 'whole'; copilotVersion?: string; unlisted?: true; solo?: true } = {}) {
  // `solo`: the plugin is release-notes alone, with no hooks: Claude Code's switch for it turns the whole plugin.
  const install = (tool: HarnessId, off = false, version = '0.4.1'): NonNullable<HomeView['pluginItems']>[number] => ({ tool, plugin: 'release-helper', source: '/market', marketName: 'team', version, off, listed: !more.unlisted,
    items: [{ kind: 'skill', name: 'release-notes', description: 'Drafts release notes.', path: 'skills/release-notes', keyName: 'release-notes' },
      ...(more.solo ? [] : [{ kind: 'agent', name: 'release-reviewer', description: 'Reviews releases.', path: 'agents/release-reviewer.md', keyName: 'release-reviewer' }])],
    hooks: more.solo ? [] : [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 1 }] } as unknown as NonNullable<HomeView['pluginItems']>[number]);
  // A read of its own each time, so the Plugins page's view is read for it (pluginstate.ts wantView) as this home's; its items placed
  // alone (`alone`) as its record's entry, which the home's profiles view carries too (pluginrows.ts placedAloneIn).
  const home = makeFiveToolHome(more.skills ?? [], more.library ?? {}, [install('claude-cli', more.claudeOff), ...(more.copilot ? [install('copilot-cli', false, more.copilotVersion)] : [])]);
  state.home = { ...home, readId: ++releaseHelperReads,
    profiles: { profiles: [], plugins: more.alone ? [{ id: 'rh-id', plugin: 'release-helper', marketName: 'team', on: true, alone: more.alone }] : [] } } as HomeView;
  const installed = { state: 'installed', path: '/home/.claude/plugins/release-helper', version: '0.4.1', ...(more.claudeOff ? { off: true } : {}) };
  pluginsView = {
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: more.unlisted ? [] : [{
      source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder',
      plugins: [{ name: 'release-helper', displayName: 'Release Helper', description: '',
        components: { skills: 1, skillNames: ['release-notes'], commands: 0, agents: more.solo ? 0 : 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: !more.solo, hooksIn: more.solo ? [] : ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
      states: { 'release-helper': { 'claude-cli': installed, ...(more.copilot ? { 'copilot-cli': { state: 'installed', path: '/home/.copilot/plugins/release-helper', version: more.copilotVersion ?? '0.4.1' } } : {}) } },
      switches: { 'release-helper': {
        entry: { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: more.on ?? true, except: more.except ?? ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], ...(more.alone ? { alone: more.alone } : {}) },
        tools: {
          'claude-cli': { wanted: !more.claudeOff, has: 'whole', takes: true },
          'copilot-cli': { wanted: !!more.copilot, has: more.copilot ? 'whole' : 'none', takes: true },
          'codex-cli': { wanted: false, has: 'none', takes: true },
          'pi-cli': { wanted: !!more.pi, has: more.pi ? 'items' : 'none', takes: true },
          'opencode-cli': { wanted: false, has: 'none', takes: true },
        },
      } },
      ...(more.pi ? { items: { 'release-helper': { lines: [], on: { 'pi-cli': more.pi === 'all' ? 2 : 1 }, of: { 'pi-cli': 2 } } } } : {}),
    }],
  } as unknown as PluginsView;
  // As a read of its own (pagedata.ts putPageData): a read of an earlier one still on its way is dropped when it lands.
  market.read.gen++;
  market.read.data = pluginsView;
  market.read.state = 'ready';
  market.details.clear();
  market.asking = undefined;
}
/** A tool's line in an opened row, by its tool's name. */
const lineFor = (tree: FakeNode, tool: string) => findAll(tree, el => el.classList.contains('details-tool')).find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === tool)!;
/** A line's Whole plugin cell or This <kind> cell. */
const cellOf = (line: FakeNode, which: 'whole' | 'item') => findNode(line, el => el.classList.contains(`line-cell-${which}`));
/** A cell's word mark (⧉ With plugin, ⧉ Plugin off, –) and its card's words. */
const wordIn = (cell: FakeNode | undefined) => { const mark = cell && findNode(cell, el => el.classList.contains('info-mark')); return mark ? [textOf(mark), textOf(findById(cell!, `${mark.attrs.id}-card`)!)] : undefined; };
/** Opens `rowId` in the Library (every kind) or on `tool`'s tab of `kind`, and gives the table as drawn then. */
async function openedIn(rowId: string, where: { tool?: HarnessId; kind?: 'skills' | 'agents' | 'mcp' } = {}) {
  const draw = () => (where.tool ? itemsTable(where.kind ?? 'skills', where.tool) : libraryTable()) as unknown as FakeNode;
  if (where.tool) Object.assign(state, { page: 'harnesses', harness: where.tool, harnessTab: where.kind ?? 'skills', visit: 901, outcome: undefined, busy: undefined });
  else { Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 900, outcome: undefined, busy: undefined }); openKind('all'); }
  if (!findNode(draw(), el => el.attrs['data-key'] === rowId && el.classList.contains('open'))) findById(draw(), `open-${rowId}`)!.click();
  await settled();
  return draw();
}
async function withReleaseHelper(check: () => Promise<void>) {
  noClicks();
  const prevUsage = state.usage;
  state.usage = { state: 'failed', gen: 1 };
  turnCalls.length = 0;
  sentToMain.plugins.length = 0;
  try { await check(); } finally {
    state.usage = prevUsage;
    pluginsView = null;
    market.read.data = undefined;
    market.details.clear();
    market.asking = undefined;
    nextTurnPlugin = undefined;
    nextRefresh = undefined;
    retire('release-helper');
    noClicks();
  }
}

test('Closed whole-plugin skill opens a reviewable row and Add to all sends just its key to eligible tools', async () => {
  await withReleaseHelper(async () => {
    // A personal Pi copy projects that OpenCode would read a future Claude copy. No such copy exists yet.
    releaseHelper({ skills: [makeFact('release-notes', {
      copies: { 'pi-cli': makeCopy('release-notes', 'personal') },
      anotherWay: { 'opencode-cli': 'Reads Claude Code’s folder if placed there.' },
      way: { 'opencode-cli': { kind: 'tool-folder', from: 'claude-cli', managed: true } },
    })] });
    Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 942, outcome: undefined, busy: undefined });
    openKind('all');
    const review = findById(libraryTable(), `switch-${RH_NOTES}`)!;
    assert.deepEqual([review.dataset.state, review.dataset.partial, textOf(review)], ['on', 'true', 'OnReview…']);
    review.click();
    await loadPlugins(true, state.home!.readId);
    assert.deepEqual([turnCalls, sentToMain.plugins], [[], []]);
    state.home!.skills.unread = ['copilot-cli'];
    const add = findById(libraryTable(), `add-all-${RH_NOTES}`)!;
    assert.doesNotMatch(add.attrs.title!, /Claude Code|Pi|Copilot/);
    assert.match(add.attrs.title!, /OpenCode/);
    nextRefresh = async () => state.home!;
    add.click();
    await settled();
    assert.deepEqual(turnCalls, [['/market', 'release-helper', 'let-in', undefined, state.home!.home,
      { kind: 'skill', key: 'release-notes' }, undefined, ['codex-cli', 'opencode-cli']]]);
  });
});

test('A skill scope review survives equivalent rereads, but a changed copy, selection, compatibility or listing invalidates it', async () => {
  await withReleaseHelper(async () => {
    const own = makeFact('release-notes', { copies: { 'pi-cli': makeCopy('release-notes', 'mine') } });
    releaseHelper({ skills: [own] });
    const tab = () => itemsTable('skills', 'claude-cli');
    await openedIn(RH_NOTES, { tool: 'claude-cli' });
    const key = '/market\u0000release-helper', id = `${RH_NOTES}-pi-cli`;
    const detail = { offered: true, reviewRevision: 'listed', offeredItems: [
      { kind: 'skill', key: 'release-notes', name: 'release-notes', path: 'skills/release-notes' },
      { kind: 'agent', key: 'lead', name: 'lead', path: 'agents/lead.md' },
    ] } as PluginDetail;
    const home = state.home!, view = market.view!;
    const reread = () => {
      state.home = { ...structuredClone(home), readId: ++releaseHelperReads };
      market.read.data = structuredClone(view);
      market.details.set(key, { reading: false, value: structuredClone(detail) });
    };
    for (const change of [
      () => { state.home!.skills.items[0]!.copies['pi-cli']!.hash = 'other'; },
      () => { state.home!.pluginItems = []; },
      () => { state.home!.agents.unread = ['pi-cli']; },
      () => { market.view!.marketplaces[0]!.plugins[0]!.version = '2.0.0'; },
      () => { market.view!.marketplaces[0]!.source = '/different'; },
      () => { market.view!.canWrite = false; },
    ]) {
      reread();
      const dialog = openScope(findById(tab(), `line-all-${id}`));
      reread();
      change();
      press(findById(dialog, `scope-all-${id}`));
      assert.match(textOf(dialog), /changed/);
      assert.equal(turnCalls.length, 0);
      press(findById(dialog, `scope-cancel-${id}`));
    }
    reread();
    const dialog = openScope(findById(tab(), `line-all-${id}`));
    reread();
    nextRefresh = async () => state.home!;
    press(findById(dialog, `scope-all-${id}`));
    await settled();
    assert.equal(turnCalls.length, 1);
    assert.deepEqual(turnCalls.at(0), ['/market', 'release-helper', 'let-in', 'pi-cli', home.home, undefined, undefined, undefined, 'listed']);
  });
});

for (const scenario of ['listing', 'comparison', 'drift', 'failure', 'Cancel', 'Escape', 'navigation']) {
  test(`Claude tab whole Off confirmed during a background refresh · ${scenario}`, () => withReleaseHelper(async () => {
    releaseHelper();
    const named = (name: string, path: string) => ({ name, path, description: '', text: 'Body' });
    const skills = [named('release-notes', 'skills/release-notes')], agents = [named('release-reviewer', 'agents/release-reviewer.md')];
    const commands = [named('release-notes', 'commands/release-notes.md')];
    const detail: PluginDetail = {
      offered: true, reviewRevision: 'same', version: '0.4.1', skills, agents, commands, instructions: [],
      hooks: [], hooksByTool: {}, onlyInstructions: false, lspServers: [], mcpServers: [], mcpUsesPluginRoot: false, bin: false,
      offeredItems: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', path: skills[0]!.path },
        { kind: 'agent', key: 'release-reviewer', name: 'release-reviewer', path: agents[0]!.path }],
      installed: { 'claude-cli': { skills, agents, commands, instructions: [], version: '0.4.1' } },
    };
    const id = `${RH_NOTES}-claude-cli`;
    const redraw = () => { drawnTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode; };
    let list!: () => void, finish!: (value: PluginDetail | null) => void;
    const listing = new Promise<void>(done => { list = done; });
    const comparison = new Promise<PluginDetail | null>(done => { finish = done; });
    const original = nextPluginDetail, originalList = nextPlugins;
    nextPluginDetail = async () => detail;
    let dialog: FakeNode | undefined;
    try {
      await loadPlugins(true, state.home!.readId);
      setRenderer(redraw);
      drawnTree = await openedIn(RH_NOTES, { tool: 'claude-cli' });
      dialog = openScope(findById(drawnTree, `line-all-${id}`));
      assert.match(textOf(dialog), /1 command/);
      nextPluginDetail = () => comparison;
      nextPlugins = async () => { await listing; return pluginsView; };
      const refresh = loadPlugins(false, state.home!.readId);
      if (scenario !== 'listing') { list(); await refresh; }
      assert.equal(textOf(findById(drawnTree, `line-${id}`)), 'Turn off plugin…');
      nextRefresh = async () => state.home!;
      const confirm = findById(dialog, `scope-all-${id}`);
      press(confirm);
      press(confirm);
      assert.equal(dialog.attrs['aria-busy'], 'true');
      list();
      await refresh;
      assert.deepEqual(sentToMain.plugins, [], 'confirmation waits for the comparison even after the listing arrives');
      if (scenario === 'Cancel') press(findById(dialog, `scope-cancel-${id}`));
      if (scenario === 'Escape') (dialog as unknown as HTMLElement).onkeydown!({ key: 'Escape', preventDefault() {}, stopPropagation() {} } as KeyboardEvent);
      if (scenario === 'navigation') state.visit++;
      if (scenario === 'Cancel' || scenario === 'Escape') assert.equal(dialog.parent, undefined);
      finish(scenario === 'failure' ? null : { ...structuredClone(detail), reviewRevision: scenario === 'drift' ? 'changed-command' : 'same' });
      await settled();
      assert.equal(dialog.hasAttribute('aria-busy'), false);
      const approved = scenario === 'listing' || scenario === 'comparison';
      assert.deepEqual(sentToMain.plugins, approved ? ['release-helper whole-off claude-cli /market'] : [], textOf(dialog));
      if (scenario === 'drift' || scenario === 'failure') assert.match(textOf(dialog), /changed/);
    } finally {
      list();
      finish(detail);
      dialog?.remove();
      nextPluginDetail = original;
      nextPlugins = originalList;
      setRenderer(() => {});
      drawnTree = undefined;
    }
  }));
}

test('Blocked native review counts compatible items only and refuses a changed review before dispatch', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    pluginsView!.clis['copilot-cli'] = false;
    pluginsView!.marketplaces[0]!.switches!['release-helper']!.tools['copilot-cli']!.takes = false;
    await openedIn(RH_NOTES);
    const key = '/market\u0000release-helper';
    const detail = { offered: true, reviewRevision: 'first', offeredItems: [
      { kind: 'skill', key: 'release-notes', name: 'release-notes', path: 'skills/release-notes' },
      { kind: 'agent', key: 'lead', name: 'lead', path: 'agents/lead.md' },
      { kind: 'mcp', key: 'docs', name: 'docs', path: '.mcp.json', cannot: { 'copilot-cli': 'Unavailable.' } },
    ] } as PluginDetail;
    market.details.set(key, { reading: false, value: detail });
    const more = () => findById(libraryTable(), `line-all-${RH_NOTES}-copilot-cli`)!;
    const dialog = openScope(more());
    assert.match(textOf(dialog), /1 skill and 1 agent/);
    assert.match(textOf(dialog), /incompatible · 1 MCP server/);
    assert.equal(textOf(findById(dialog, `scope-only-${RH_NOTES}-copilot-cli`)), 'Add only release-notes');
    market.details.set(key, { reading: false, value: { ...detail, reviewRevision: 'second' } });
    press(findById(dialog, `scope-all-${RH_NOTES}-copilot-cli`));
    assert.equal(turnCalls.length, 0);
    assert.match(textOf(dialog), /changed/);
    press(findById(dialog, `scope-cancel-${RH_NOTES}-copilot-cli`));
    nextRefresh = async () => state.home!;
    confirmScope(more());
    await settled();
    assert.deepEqual(turnCalls[0]?.slice(0, 6), ['/market', 'release-helper', 'place-items', 'copilot-cli', state.home!.home, undefined]);
    assert.equal(turnCalls[0]?.[8], 'second');
  });
});

test('an opened skill leads with its switch or state, then offers wider actions for review in the Library and on a tool tab', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    for (const where of [{}, { tool: 'claude-cli' as HarnessId }]) {
      const tree = await openedIn(RH_NOTES, where), label = where.tool ? 'on Claude Code’s tab' : 'in the Library';
      const heads = findNode(tree, el => el.classList.contains('details-tools-head'))!;
      assert.deepEqual(findAll(heads, el => el.classList.contains('details-tools-col')).map(textOf), ['This skill', 'Plugin'], label);
      // Claude Code: ☑ and Uninstall…; This skill: ⧉ With plugin, its card says why.
      const claude = lineFor(tree, 'Claude Code'), box = findById(claude, `line-${RH_NOTES}-claude-cli`)!;
      assert.deepEqual([box.attrs['aria-haspopup'], box.attrs.title, box.attrs['aria-label'], textOf(box)],
        ['dialog', 'release-helper 0.4.1 in Claude Code: on. Turns the whole plugin release-helper off in Claude Code, with its 1 agent and 1 hook.',
          'Turn off plugin… release-helper in Claude Code', 'Turn off plugin…'], label);
      assert.ok(cellOf(claude, 'whole') && findById(cellOf(claude, 'whole')!, `line-${RH_NOTES}-claude-cli`), label);
      assert.equal(textOf(findById(cellOf(claude, 'whole')!, `uninstall-${RH_NOTES}-claude-cli`)!), 'Uninstall…', label);
      assert.deepEqual(wordIn(cellOf(claude, 'item')), ['With plugin', 'On in Claude Code with release-helper. Claude Code has no switch for a single skill of a plugin, so release-notes turns off with the whole plugin. Review the other items first.'], label);
      assert.equal(textOf(findNode(claude, el => el.classList.contains('details-tool-line'))!), '', `${label}: nothing more on Claude Code’s line`);
      // Copilot CLI: ☐ Install, and Put only's Off switch.
      const copilot = lineFor(tree, 'Copilot CLI'), install = findById(cellOf(copilot, 'whole')!, `line-all-${RH_NOTES}-copilot-cli`)!;
      assert.deepEqual([install.attrs['aria-haspopup'], textOf(install), install.attrs.title],
        ['dialog', 'Add more…', 'Review installing the whole release-helper plugin in Copilot CLI.'], label);
      const put = findById(cellOf(copilot, 'item')!, `line-${RH_NOTES}-copilot-cli`)!;
      assert.deepEqual([put.attrs.role, put.attrs['aria-checked'], put.attrs['aria-label']], ['switch', 'false', 'Put only release-notes here'], label);
      assert.equal(textOf(findNode(copilot, el => el.classList.contains('details-tool-line'))!), '', `${label}: Plugin not installed is in the box’s hover now`);
      // Pi: ☐ Put all items here, and Put only's Off switch.
      const pi = lineFor(tree, 'Pi'), putAll = findById(cellOf(pi, 'whole')!, `line-all-${RH_NOTES}-pi-cli`)!;
      assert.deepEqual([putAll.attrs['aria-haspopup'], textOf(putAll), putAll.attrs.title],
        ['dialog', 'Add more…', 'Review all compatible items from release-helper for Pi.'], label);
      assert.equal(findById(cellOf(pi, 'item')!, `line-${RH_NOTES}-pi-cli`)?.attrs.role, 'switch', label);
      // What went: the strip, the bold line, and every link beside a switch.
      assert.deepEqual([findNode(tree, el => el.classList.contains('plugin-strip')), findNode(tree, el => el.classList.contains('details-status')), findNode(tree, el => el.classList.contains('details-tool-alt'))],
        [undefined, undefined, undefined], label);
    }
  });
});

test('each other state of a plugin item’s two cells: installed and off, some of its items in Pi, an item with its own switch, a Codex agent, a plugin’s own row with its items in Pi, an unlisted plugin, a Library item’s Pi line', async () => {
  await withReleaseHelper(async () => {
    // Installed and off in Claude Code: ☐ and Uninstall…, ⧉ Plugin off.
    releaseHelper({ claudeOff: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] });
    let claude = lineFor(await openedIn(RH_NOTES), 'Claude Code');
    const offBox = findById(claude, `line-all-${RH_NOTES}-claude-cli`)!;
    assert.deepEqual([textOf(offBox), offBox.attrs.title], ['Turn on plugin…', 'release-helper 0.4.1 in Claude Code: installed, turned off. Turns release-helper on in Claude Code.']);
    assert.deepEqual(wordIn(cellOf(claude, 'item')), ['Plugin off', 'release-helper is installed in Claude Code and turned off, so release-notes is off there. Choose Turn on plugin… to review everything that comes on.']);
    // Its items in Pi, all or some: the plugin's own row's Pi box ticked, or ⊟; this item isn't there: – under This skill.
    releaseHelper({ pi: 'all', except: ['copilot-cli', 'codex-cli', 'opencode-cli'] });
    let pi = lineFor(await openedIn(RH_NOTES), 'Pi');
    let piBox = findNode(cellOf(pi, 'whole')!, el => el.attrs.role === 'checkbox')!;
    assert.deepEqual([piBox.attrs['aria-checked'], piBox.attrs.title, 'disabled' in piBox.attrs], ['true', 'release-helper’s items are in Pi, following the plugin.', true]);
    assert.deepEqual(wordIn(cellOf(pi, 'item')), ['–', 'release-helper’s other items are in Pi, following the plugin; this one isn’t.']);
    releaseHelper({ pi: 'some', except: ['copilot-cli', 'codex-cli', 'opencode-cli'] });
    pi = lineFor(await openedIn(RH_NOTES), 'Pi');
    piBox = findNode(cellOf(pi, 'whole')!, el => el.attrs.role === 'checkbox')!;
    assert.deepEqual([piBox.attrs['aria-checked'], piBox.attrs.title], ['mixed', 'Some of release-helper’s items are in Pi, following the plugin.']);
    // An item with its own switch there (an agent in Claude Code): the plugin's box ticked, read-only, Uninstall… after it; its switch.
    releaseHelper();
    claude = lineFor(await openedIn(RH_REVIEWER), 'Claude Code');
    assert.deepEqual(findAll(cellOf(claude, 'whole')!, el => !!el.attrs.id).map(el => el.attrs.id), [`line-${RH_REVIEWER}-claude-cli`, `uninstall-${RH_REVIEWER}-claude-cli`]);
    assert.equal(findById(cellOf(claude, 'item')!, `enable-${RH_REVIEWER}-claude-cli`)?.attrs.role, 'switch');
    // A Codex agent: clickable Install plugin (skips agents) box beside Put only's switch (hover states Codex doesn't load a plugin's agents).
    const codex = lineFor(await openedIn(RH_REVIEWER), 'Codex');
    const codexBox = findNode(cellOf(codex, 'whole')!, el => el.attrs.role === 'checkbox');
    assert.ok(codexBox && textOf(findNode(codexBox, el => el.classList.contains('line-box-verb'))!) === 'Install plugin' && textOf(findNode(codexBox, el => el.classList.contains('line-box-sub'))!) === 'skips agents' && !('disabled' in codexBox.attrs));
    assert.equal(findById(cellOf(codex, 'item')!, `line-${RH_REVIEWER}-codex-cli`)?.attrs.role, 'switch');
    // Copilot CLI has it whole, and so on its agents: Codex lacks the agent: – with the reason.
    releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    const copilotAgent = lineFor(await openedIn(RH_REVIEWER), 'Copilot CLI');
    assert.ok(findById(cellOf(copilotAgent, 'whole')!, `uninstall-${RH_REVIEWER}-copilot-cli`), 'Copilot CLI’s copy: Uninstall…');
    // An unlisted plugin: – on each line it can't reach, the reason on its card.
    releaseHelper({ unlisted: true });
    const unlisted = await openedIn(RH_NOTES);
    assert.deepEqual(wordIn(cellOf(lineFor(unlisted, 'Copilot CLI'), 'whole')), ['–', 'Can’t install here. Not installed in Copilot CLI. Its marketplace “team” isn’t added in Central Knot or in any tool here, so it can’t be installed from here.']);
    assert.deepEqual(wordIn(cellOf(lineFor(unlisted, 'Pi'), 'whole')), ['–', 'Can’t put its items here. Pi takes no plugins, and its marketplace “team” isn’t added in Central Knot or in any tool here, so its items can’t be put there.']);
    // A Library item from the plugin, On in Pi by its own switch: ☐ Put all items here beside it.
    const notes = makeFact('release-notes', { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'], copies: { 'pi-cli': makeCopy('release-notes') }, fromSource: { link: pluginLink('release-helper', 'team') },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] } });
    releaseHelper({ skills: [notes], library: { 'release-notes': { ...makeItem('release-notes', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-release-notes', applied: { 'pi-cli': 'h-release-notes' } } } });
    const libPi = lineFor(await openedIn('skills-release-notes'), 'Pi');
    assert.deepEqual([textOf(findById(cellOf(libPi, 'whole')!, 'line-all-skills-release-notes-pi-cli')!), findById(cellOf(libPi, 'item')!, 'enable-skills-release-notes-pi-cli')?.attrs.role], ['Add more…', 'switch']);
    // Off, kept out of all but Pi: no bold line over its description; its switch's hover names where On puts it back.
    const offNotes = makeFact('release-notes', { on: false, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'], fromSource: { link: pluginLink('release-helper', 'team') } });
    releaseHelper({ skills: [offNotes], library: { 'release-notes': { ...makeItem('release-notes', false, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-release-notes' } } });
    const offTree = await openedIn('skills-release-notes');
    assert.deepEqual([findNode(offTree, el => el.classList.contains('details-status')), findById(offTree, 'switch-skills-release-notes')?.attrs['aria-label']?.endsWith('Click to put it back in Pi.')], [undefined, true]);
  });
});

test('every box and switch on a plugin item’s lines sends the call its line sent: Install and Put all items here tick its box, the Library’s untick keeps it out, a tab’s goes by the tool’s own setting', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    nextRefresh = async () => state.home!;
    const sent = async (id: string, where: { tool?: HarnessId } = {}) => {
      turnCalls.length = 0;
      sentToMain.plugins.length = 0;
      nextTurnPlugin = async () => ({ done: [] });
      const action = findById(await openedIn(RH_NOTES, where), id)!;
      if (action.attrs.role === 'switch') press(action); else confirmScope(action);
      for (let round = 0; round < 10 && !turnCalls.length && !sentToMain.plugins.length; round++) await settled();
      noClicks();
      retire('release-helper');
      return turnCalls.length ? turnCalls[0]!.slice(0, 4).concat(turnCalls[0]![5] ? [turnCalls[0]![5]] : []) : sentToMain.plugins;
    };
    assert.deepEqual(await sent(`line-${RH_NOTES}-claude-cli`), ['/market', 'release-helper', 'keep-out', 'claude-cli']);
    assert.deepEqual(await sent(`line-all-${RH_NOTES}-copilot-cli`), ['/market', 'release-helper', 'let-in', 'copilot-cli']);
    assert.deepEqual(await sent(`line-${RH_NOTES}-copilot-cli`), ['/market', 'release-helper', 'let-in', 'copilot-cli', { kind: 'skill', key: 'release-notes' }]);
    assert.deepEqual(await sent(`line-all-${RH_NOTES}-pi-cli`), ['/market', 'release-helper', 'let-in', 'pi-cli']);
    assert.deepEqual(await sent(`line-${RH_NOTES}-pi-cli`), ['/market', 'release-helper', 'let-in', 'pi-cli', { kind: 'skill', key: 'release-notes' }]);
    // On Claude Code's tab its own line turns the plugin by Claude Code's own setting; another tool's line acts as in the Library.
    assert.deepEqual(await sent(`line-${RH_NOTES}-claude-cli`, { tool: 'claude-cli' }), ['release-helper whole-off claude-cli /market']);
    assert.deepEqual(await sent(`line-all-${RH_NOTES}-copilot-cli`, { tool: 'claude-cli' }), ['/market', 'release-helper', 'let-in', 'copilot-cli']);
    // Off in Claude Code: its box ticks it there for Claude Code alone, in the Library and, where a listing has it, on the tab too.
    releaseHelper({ claudeOff: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] });
    assert.deepEqual(await sent(`line-all-${RH_NOTES}-claude-cli`), ['/market', 'release-helper', 'let-in', 'claude-cli']);
    assert.deepEqual(await sent(`line-all-${RH_NOTES}-claude-cli`, { tool: 'claude-cli' }), ['/market', 'release-helper', 'let-in', 'claude-cli']);
  });
});

test('the Library’s box on the last tool a plugin is in use in says before its untick which tools its items placed alone go off in too, and where they are off already', async () => {
  await withReleaseHelper(async () => {
    const title = async () => findById(await openedIn(RH_NOTES), `line-${RH_NOTES}-claude-cli`)!.attrs.title;
    const plain = 'release-helper 0.4.1 in Claude Code: on. Turns the whole plugin release-helper off in Claude Code, with its 1 agent and 1 hook.';
    // release-reviewer placed alone in Codex, on there: its untick takes it out too.
    const reviewerIn = (except: HarnessId[]) => ({ 'release-reviewer': { ...makeItem('release-reviewer', true, except) } });
    releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] }, library: undefined });
    state.home = { ...state.home!, agents: { ...state.home!.agents, library: reviewerIn(['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli']) } };
    assert.equal(await title(), `${plain} Its items placed alone in Codex go off too.`);
    // A second tool that has it but is kept out of it doesn't keep it on: still the last (Copilot CLI's own copy stays on, so nothing says "everywhere").
    releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] }, copilot: 'whole', except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] });
    state.home = { ...state.home!, agents: { ...state.home!.agents, library: reviewerIn(['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli']) } };
    assert.equal(await title(), `${plain} Its items placed alone in Codex go off too.`);
    // Its copy placed alone is off already: it is still reached.
    releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] } });
    state.home = { ...state.home!, agents: { ...state.home!.agents, library: reviewerIn(['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']) } };
    assert.equal(await title(), `${plain} It also affects its items placed alone in Codex, off there already.`);
    // Copilot CLI has it on too: not the last; and with nothing placed alone, nothing to say.
    releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] }, copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    assert.equal(await title(), plain);
    releaseHelper();
    assert.equal(await title(), plain);
  });
});

test('the In each tool (?) card of a plugin’s item says what each column does in three short paragraphs, and With plugin only where a line shows it', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    const card = (tree: FakeNode) => findAll(findById(tree, `shared-${RH_NOTES}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    const three = [
      'Add more… reviews the whole release-helper plugin or the items the tool can use. Add to all adds only release-notes to eligible tools.',
      'This skill: the switch puts only release-notes in that tool or takes it out; a copy put in alone follows release-helper’s updates, and a change you make to it there makes it your own.',
      'With plugin: that tool loads it only with the whole plugin.',
    ];
    assert.deepEqual(card(await openedIn(RH_NOTES)).slice(0, 3), three);
    assert.deepEqual(card(await openedIn(RH_NOTES, { tool: 'claude-cli' })).slice(0, 3), three);
  });
});

test('the plugin’s tag on an opened row opens its page, saying which version from which marketplace; closed, it is the row’s tag as before', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    const tag = findById(await openedIn(RH_NOTES), `open-whole-${RH_NOTES}`)!;
    assert.deepEqual([tag.tag, textOf(tag), tag.attrs.title], ['button', 'from release-helper ›', 'release-helper 0.4.1, from team. Opens its page.']);
    press(tag);
    assert.deepEqual([state.page, market.nav?.plugin, market.nav?.source], ['plugins', 'release-helper', '/market']);
    Object.assign(state, { page: 'library' });
    findById(libraryTable() as unknown as FakeNode, `open-${RH_NOTES}`)!.click();
    assert.equal(findById(libraryTable() as unknown as FakeNode, `open-whole-${RH_NOTES}`), undefined, 'closed, no link');
  });
});

test('Put only’s result on its line says what it did without the row’s name, as its Undo’s does; the header keeps the whole sentence', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    nextRefresh = async () => state.home!;
    const op = { source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli' as HarnessId };
    nextTurnPlugin = async () => ({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Done.', runs: [] } }], before: null, back: [{ ...op, action: 'items-back', items: [], tools: ['copilot-cli'] }] });
    press(findById(await openedIn(RH_NOTES), `line-${RH_NOTES}-copilot-cli`));
    const target = { plugin: 'release-helper', marketName: 'team', source: '/market' }, item = { kind: 'skill' as const, name: 'release-notes' };
    // Told in the header (this page's stub draws no line to measure) in its whole words; once that is closed, on its line in its own.
    const told = async () => { for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('release-helper@/market'); round++) await settled(); const text = (app.outcome as Outcome | undefined)?.text; app.outcome = undefined; return text; };
    assert.equal(await told(), 'release-notes: put in Copilot CLI.');
    const said = resultOn('copilot-cli', item, target)!;
    assert.deepEqual([said.words, said.lineWords], ['release-notes: put in Copilot CLI.', 'Put in Copilot CLI.']);
    const drawn = () => textOf(findNode(lineFor(libraryTable() as unknown as FakeNode, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text'))!);
    assert.equal(drawn(), 'Put in Copilot CLI.');
    nextUndoPluginTurn = async () => ({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'uninstalled', changed: true, message: 'Done.', runs: [] } }] });
    said.undo!();
    assert.equal(await told(), 'Undone: release-notes is out of Copilot CLI again.');
    const undone = resultOn('copilot-cli', item, target)!;
    assert.deepEqual([undone.words, undone.lineWords], ['Undone: release-notes is out of Copilot CLI again.', 'Undone: out of Copilot CLI again.']);
    assert.equal(drawn(), 'Undone: out of Copilot CLI again.');
    nextUndoPluginTurn = undefined;
  });
});

// ---------- Fix round 1: the Whole plugin column the same on every line, true words, nothing harder to reach, focus, Undo on its line ----------

/** A line's Whole plugin box, where it has one. */
const boxIn = (line: FakeNode) => findNode(cellOf(line, 'whole')!, el => el.attrs.role === 'checkbox' || el.classList.contains('skill-more'));
/** release-notes, a Library item from release-helper: On, a copy in each of `copies`, kept out of `except`, Claude Code's through release-helper, placed alone where the record says. */
const notesItem = (copies: HarnessId[], except: HarnessId[], on = true) => ({
  skills: [makeFact('release-notes', { on, except, copies: Object.fromEntries(copies.map(tool => [tool, makeCopy('release-notes')])), fromSource: { link: pluginLink('release-helper', 'team') },
    plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', name: 'release-notes' } },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: copies, ownCopy: [] } })],
  library: { 'release-notes': { ...makeItem('release-notes', on, except), hash: 'h-release-notes', source: 'rh-id', applied: Object.fromEntries(copies.map(tool => [tool, 'h-release-notes'])) } },
});

test('the Whole plugin column says the plugin’s state the same on every line: ticked wherever it is in that tool and on, its hover saying what turns it off there, Uninstall… set apart; a dash, with why, where no box can be', async () => {
  await withReleaseHelper(async () => {
    // Claude Code's agent has a switch of its own: the box is ticked, nothing to untick it there; its hover says what does.
    releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    let tree = await openedIn(RH_REVIEWER);
    const claude = lineFor(tree, 'Claude Code'), claudeBox = boxIn(claude)!;
    assert.deepEqual([claudeBox.attrs['aria-checked'], 'disabled' in claudeBox.attrs, claudeBox.attrs.title],
      ['true', true, 'release-helper 0.4.1 in Claude Code: on. This agent’s switch turns release-reviewer on or off there. Uninstall… removes it from Claude Code.']);
    // Uninstall… apart from the box, after a "·", so it never reads as the box's word.
    assert.deepEqual(findAll(cellOf(claude, 'whole')!, el => el.attrs.role === 'checkbox' || el.classList.contains('meta-dot') || el.classList.contains('plugin-uninstall'))
      .map(el => (el.attrs.role === 'checkbox' ? 'box' : textOf(el))), ['box', '·', 'Uninstall…']);
    // Codex loads no plugin's agents and hasn't the plugin: clickable Install plugin (skips agents) box stating the limit on hover.
    const codexAgentBox = boxIn(lineFor(tree, 'Codex'))!;
    assert.deepEqual([codexAgentBox.attrs['aria-checked'], 'disabled' in codexAgentBox.attrs,
      textOf(findNode(codexAgentBox, el => el.classList.contains('line-box-verb'))!), textOf(findNode(codexAgentBox, el => el.classList.contains('line-box-sub'))!)],
    ['false', false, 'Install plugin', 'skips agents']);
    assert.match(codexAgentBox.attrs.title ?? '', /Codex doesn’t load a plugin’s agents, so installing release-helper won’t bring release-reviewer there; use its switch first to place it alone\./);
    // Copilot CLI has it whole, and release-notes has a switch of its own there: ticked too.
    tree = await openedIn(RH_NOTES);
    const copilotBox = boxIn(lineFor(tree, 'Copilot CLI'))!;
    assert.deepEqual([copilotBox.attrs['aria-checked'], 'disabled' in copilotBox.attrs], ['true', true]);
    // Its marketplace added nowhere here: Claude Code's box ticked, nothing to untick it, why on its hover.
    releaseHelper({ unlisted: true });
    const unlistedBox = boxIn(lineFor(await openedIn(RH_NOTES), 'Claude Code'))!;
    assert.deepEqual([unlistedBox.attrs['aria-checked'], 'disabled' in unlistedBox.attrs, unlistedBox.attrs.title],
      ['true', true, 'release-helper 0.4.1 in Claude Code: on. Its marketplace “team” isn’t added in Central Knot or in any tool here, so it can’t be turned off from here.']);
    // A Library item put alone in Copilot CLI: clickable mixed Install box.
    releaseHelper({ ...notesItem(['copilot-cli'], ['codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
    const aloneCopBox = boxIn(lineFor(await openedIn('skills-release-notes'), 'Copilot CLI'))!;
    assert.deepEqual([aloneCopBox.attrs['aria-haspopup'], 'disabled' in aloneCopBox.attrs, textOf(aloneCopBox)], ['dialog', false, 'Add more…']);
    assert.match(aloneCopBox.attrs.title ?? '', /Review installing the whole release-helper plugin in Copilot CLI/);
    // Its items in Pi (its box on the plugin's page ticked): Pi's box stays ticked on the Library's row, unticked only on the plugin's page.
    releaseHelper({ ...notesItem(['pi-cli'], ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), pi: 'all', except: ['copilot-cli', 'codex-cli', 'opencode-cli'] });
    const piBox = boxIn(lineFor(await openedIn('skills-release-notes'), 'Pi'))!;
    assert.deepEqual([piBox.attrs['aria-checked'], 'disabled' in piBox.attrs, piBox.attrs.title], ['true', true, 'release-helper’s items are in Pi, following the plugin.']);
  });
});

test('true words: With plugin says what turns it on and off where its box can’t; the card says an installed item’s own switch changes the tool’s setting; Claude Code’s switch for a one-item plugin says its Codex copy placed alone goes off too', async () => {
  await withReleaseHelper(async () => {
    releaseHelper({ unlisted: true });
    assert.deepEqual(wordIn(cellOf(lineFor(await openedIn(RH_NOTES), 'Claude Code'), 'item')), ['With plugin',
      'On in Claude Code with release-helper. Claude Code has no switch for a single skill of a plugin, so release-notes is on there while release-helper is. Its marketplace “team” isn’t added in Central Knot or in any tool here, so it can’t be turned off from here.']);
    // Copilot CLI has it whole, with release-notes's own switch there; Pi and OpenCode offer Put only.
    releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    const card = findAll(findById(await openedIn(RH_NOTES), `shared-${RH_NOTES}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    assert.deepEqual(card.slice(1, 3), [
      'This skill, where release-helper is installed: the switch turns release-notes on or off in that tool’s own settings; the plugin’s files stay as they are.',
      'This skill, elsewhere: the switch puts only release-notes in that tool or takes it out; a copy put in alone follows release-helper’s updates, and a change you make to it there makes it your own.']);
    // release-helper as release-notes alone, on in Claude Code, release-notes placed alone in Codex: the Library's switch says so.
    releaseHelper({ solo: true, ...notesItem(['codex-cli'], ['copilot-cli', 'pi-cli', 'opencode-cli']), alone: { 'codex-cli': ['skill:release-notes'] } });
    assert.match(findById(await openedIn('skills-release-notes'), 'enable-skills-release-notes-claude-cli')!.attrs['aria-label']!,
      /^release-notes in Claude Code: on\. .* Its items placed alone in Codex go off too\.$/);
  });
});

test('nothing became harder to reach: the In each tool (?) card says each tool’s version where they differ, where an unlisted plugin is handled, and what the last tool’s untick also turns off', async () => {
  await withReleaseHelper(async () => {
    const card = (tree: FakeNode, row: string) => findAll(findById(tree, `shared-${row}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    releaseHelper({ copilot: 'whole', copilotVersion: '0.5.0', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    assert.ok(card(await openedIn(RH_NOTES), RH_NOTES).includes('release-helper: Claude Code 0.4.1 and Copilot CLI 0.5.0.'));
    releaseHelper({ unlisted: true });
    assert.ok(card(await openedIn(RH_NOTES), RH_NOTES).some(line => /^Installed in Claude Code from the marketplace “team”, which isn’t added in Central Knot/.test(line)));
    releaseHelper({ ...notesItem(['codex-cli'], ['copilot-cli', 'pi-cli', 'opencode-cli']), alone: { 'codex-cli': ['skill:release-notes'] } });
    assert.ok(card(await openedIn('skills-release-notes'), 'skills-release-notes').includes(
      'If you turn off release-helper in Claude Code, its items placed alone in Codex go off too.'));
  });
});

test('the Files view’s pane keeps the plugin’s page a click away: its tag beside the item’s name', async () => {
  await withReleaseHelper(async () => {
    releaseHelper(notesItem(['claude-cli'], ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']));
    await openedIn('skills-release-notes');
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'files', item: 'release-notes', visit: 950 });
    const pane = skillsBrowser(() => ({ where: [], contents: [] }), () => {}) as unknown as FakeNode;
    const tag = findById(pane, 'strip-skills-release-notes-release-helper');
    assert.deepEqual([tag?.tag, tag?.attrs.title], ['button', 'release-helper 0.4.1, from team. Opens its page.']);
    Object.assign(state, { libraryView: 'list' });
  });
});

test('after a line’s act that put nothing in, the focus a pressed control had goes to its result: Close where it has no Undo', async () => {
  await withLiveLibraryDom(async () => {
    releaseHelper();
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 960, outcome: undefined, busy: undefined });
    openKind('all');
    findById(libraryTable() as unknown as FakeNode, `open-${RH_NOTES}`)!.click();
    await settled();
    nextRefresh = async () => state.home!;
    try {
      // Refused, and already there with the record as it was (no Undo); an already reply that changed the record has its Undo, focused as after any act.
      const before = { id: 'rh-id', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] };
      for (const reply of [{ stopped: 'A different copy of release-notes is in Copilot CLI now. Nothing was changed.', done: [] }, { done: [], before }]) {
        nextTurnPlugin = async () => reply;
        const put = findById(drawnTree!, `line-${RH_NOTES}-copilot-cli`)!;
        put.focus();
        press(put);
        await settled();
        assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, `line-close-${RH_NOTES}-copilot-cli`, JSON.stringify(reply));
        retire('release-helper');
        noClicks();
      }
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; pluginsView = null; market.read.data = undefined; }
  });
});

test('Put only’s Undo pressed on the line of the row that stays open, which no longer names the plugin, says its result on that line', async () => {
  await withLiveLibraryDom(async () => {
    // release-notes put alone in Copilot CLI: a Library item, its row open; its Undo leaves the item there with no link to the plugin.
    releaseHelper({ ...notesItem(['copilot-cli'], ['codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 970, outcome: undefined, busy: undefined });
    openKind('all');
    findById(libraryTable() as unknown as FakeNode, 'open-skills-release-notes')!.click();
    await settled();
    const aim: LineAim = { home: state.home!.home, source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli', act: 'let-in', item: { kind: 'skill', name: 'release-notes' }, only: { kind: 'skill', key: 'release-notes' } };
    const op = { source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli' as HarnessId };
    nextRefresh = async () => state.home!;
    nextTurnPlugin = async () => ({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Done.', runs: [] } }], before: null, back: [{ ...op, action: 'items-back', items: [], tools: ['copilot-cli'] }] });
    try {
      turnFromLine(aim);
      await settled();
      const undo = findById(drawnTree!, 'line-undo-skills-release-notes-copilot-cli')!;
      assert.ok(undo, 'its result and Undo on its line');
      // Its Undo: the record's entry gone, the item kept, out of Copilot CLI, linked to no plugin.
      const unlinked = makeFact('release-notes', { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], copies: {} });
      nextRefresh = async () => ({ ...state.home!, readId: ++releaseHelperReads, profiles: { profiles: [], plugins: [] },
        skills: { ...state.home!.skills, items: [unlinked], library: { 'release-notes': { ...makeItem('release-notes', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']) } } } }) as HomeView;
      nextUndoPluginTurn = async () => ({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'uninstalled', changed: true, message: 'Done.', runs: [] } }] });
      press(undo);
      await settled();
      assert.deepEqual([textOf(findNode(lineFor(drawnTree!, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text'))!), state.outcome?.text],
        ['Undone: out of Copilot CLI again.', undefined]);
      // Conflicting target on the same open row never inherits the unlinked Undo result (neither through the DOM nor directly).
      const undoneRes = resultOn('copilot-cli', { kind: 'skill', name: 'release-notes' }, { plugin: 'release-helper', marketName: 'team', source: '/market' })!;
      const opened = { row: undoneRes.shownOn!.row, opening: undoneRes.shownOn!.opening };
      assert.ok(resultOn('copilot-cli', { kind: 'skill', name: 'release-notes' }, undefined, opened), 'resultOn matches unlinked row on exact opening and visit');
      assert.equal(resultOn('copilot-cli', { kind: 'skill', name: 'release-notes' }, { plugin: 'other-kit', marketName: 'other-mkt', source: '/other' }, opened), undefined, 'resultOn rejects conflicting target even on the same opening and visit');
      assert.equal(resultOn('copilot-cli', { kind: 'skill', name: 'release-notes' }, undefined, { row: opened.row, opening: opened.opening + 1 }), undefined, 'resultOn rejects different opening on the same visit');
      const otherLink = pluginLink('other-kit', 'other-mkt');
      const otherFact = makeFact('release-notes', { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], copies: {}, fromSource: { link: otherLink } });
      const prevHome = state.home!;
      state.home = { ...prevHome, readId: ++releaseHelperReads, skills: { ...prevHome.skills, items: [otherFact] } } as HomeView;
      rerender();
      assert.equal(findNode(lineFor(drawnTree!, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text')), undefined, 'conflicting plugin link does not inherit unlinked Undo result');
      state.home = prevHome;
      rerender();
      assert.equal(textOf(findNode(lineFor(drawnTree!, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text'))!), 'Undone: out of Copilot CLI again.');
      // Closing and reopening the unlinked row on the same Library visit drops the old Undo result.
      findById(drawnTree!, 'open-skills-release-notes')!.click();
      findById(drawnTree!, 'open-skills-release-notes')!.click();
      assert.equal(findNode(lineFor(drawnTree!, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text')), undefined, 'reopened unlinked row on the same visit does not show old Undo result');
      // If the user leaves and returns (new visit) while Undo is in flight, shownOn keeps the click's visit and does not match the later visit.
      retire('release-helper');
      releaseHelper({ ...notesItem(['copilot-cli'], ['codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
      rerender();
      nextRefresh = async () => state.home!;
      nextTurnPlugin = async () => ({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Done.', runs: [] } }], before: null, back: [{ ...op, action: 'items-back', items: [], tools: ['copilot-cli'] }] });
      turnFromLine(aim);
      await settled();
      const undo2 = findById(drawnTree!, 'line-undo-skills-release-notes-copilot-cli')!;
      let finishUndo!: () => void;
      nextUndoPluginTurn = () => new Promise(resolve => { finishUndo = () => resolve({ done: [{ ...op, action: 'items-back', report: { tool: 'copilot-cli', outcome: 'uninstalled', changed: true, message: 'Done.', runs: [] } }] }); });
      nextRefresh = async () => ({ ...state.home!, readId: ++releaseHelperReads, profiles: { profiles: [], plugins: [] },
        skills: { ...state.home!.skills, items: [unlinked], library: { 'release-notes': { ...makeItem('release-notes', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']) } } } }) as HomeView;
      press(undo2);
      state.visit++;
      finishUndo();
      await settled();
      assert.equal(findNode(lineFor(drawnTree!, 'Copilot CLI'), el => el.classList.contains('details-tool-result-text')), undefined, 'Undo result does not adopt a later visit that started while Undo ran');
    } finally { nextTurnPlugin = undefined; nextUndoPluginTurn = undefined; nextRefresh = undefined; retire('release-helper'); pluginsView = null; market.read.data = undefined; }
  });
});

test('a Copilot CLI MCP server’s read-only Whole plugin hover never claims the switch changes that server alone', async () => {
  await withReleaseHelper(async () => {
    releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    const mcp = { kind: 'mcp' as const, name: 'tracker-api', description: 'Command · npx tracker', keyName: 'tracker-api' };
    state.home = { ...state.home!, readId: ++releaseHelperReads, pluginItems: state.home!.pluginItems!.map(each => ({ ...each, items: [...each.items, mcp] })) } as HomeView;
    const tree = await openedIn('mcp-release-helper@team/tracker-api');
    const copilotBox = boxIn(lineFor(tree, 'Copilot CLI'))!;
    assert.equal(copilotBox.attrs.title, 'release-helper 0.4.1 in Copilot CLI: on. This server’s switch turns tracker-api on or off there. Uninstall… removes it from Copilot CLI.');
    assert.equal(copilotBox.attrs.title!.includes('alone'), false);
  });
});

test('the In each tool (?) card describes only visible switch routes: an unlisted one-skill Claude Code plugin omits puts-only and says its switch turns the whole plugin', async () => {
  await withReleaseHelper(async () => {
    const card = (tree: FakeNode) => findAll(findById(tree, `shared-${RH_NOTES}-card`)!, el => el.classList.contains('info-line')).map(textOf);
    releaseHelper({ unlisted: true, solo: true });
    const soloCard = card(await openedIn(RH_NOTES));
    assert.equal(soloCard.some(line => line.includes('puts only release-notes')), false, JSON.stringify(soloCard));
    assert.ok(soloCard.includes('This skill: the switch turns the whole plugin release-helper off in that tool.'), JSON.stringify(soloCard));
    // Unlisted multi-skill plugin: no line draws any switch under This skill, so no switch paragraph appears.
    releaseHelper({ unlisted: true });
    const multiCard = card(await openedIn(RH_NOTES));
    assert.equal(multiCard.some(line => line.startsWith('This skill')), false, JSON.stringify(multiCard));
    assert.ok(multiCard.includes('With plugin: that tool loads it only with the whole plugin.'), JSON.stringify(multiCard));
  });
});

test('a Put only copy switched off in a tool that takes plugins keeps clickable unticked Install when installable and falls back to off dash when unlisted', async () => {
  await withReleaseHelper(async () => {
    releaseHelper({ ...notesItem([], ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
    const installBox = boxIn(lineFor(await openedIn('skills-release-notes'), 'Copilot CLI'))!;
    assert.deepEqual([installBox.attrs['aria-haspopup'], 'disabled' in installBox.attrs, textOf(installBox)], ['dialog', false, 'Add more…']);
    releaseHelper({ ...notesItem([], ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] }, unlisted: true });
    const dash = wordIn(cellOf(lineFor(await openedIn('skills-release-notes'), 'Copilot CLI'), 'whole'))!;
    assert.match(dash[1]!, /Can’t install here\./);
  });
});

test('a line’s result omits an unverified stays claim when a Put only item is missing from the home or when the reread failed', async () => {
  await wholePluginTab(async () => {
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 985 });
    const op = (tool: HarnessId, action: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action });
    const step = (tool: HarnessId, action: string, outcome: string) => ({ ...op(tool, action), report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    const aim = (tool: HarnessId, act: LineAim['act'], only = false): LineAim => ({ home: app.home!.home, ...target, tool, act, item, ...(only ? { only: { kind: 'skill' as const, key: 'listed-a' } } : {}) });
    const told = async () => { for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled(); app.outcome = undefined; };
    try {
      // Missing Put-only item in app.home: omit "Codex stays on", keep "Undo is for Claude Code." when undoes.
      nextRefresh = async () => app.home!;
      nextTurnPlugin = async () => ({ done: [step('codex-cli', 'items-back', 'installed')], back: [op('codex-cli', 'items-back')] });
      turnFromLine(aim('codex-cli', 'let-in', true));
      await told();
      nextTurnPlugin = async () => ({ done: [step('claude-cli', 'plugin-off', 'plugin-off')], back: [op('claude-cli', 'plugin-on')] });
      turnFromLine(aim('claude-cli', 'keep-out'));
      await told();
      const missingWords = resultOn('claude-cli', item, target)?.words ?? '';
      assert.deepEqual([missingWords.includes('Codex stays'), missingWords.includes('Undo is for Claude Code.')], [false, true], missingWords);
      // Missing Put-only item when the later act has no Undo: omits both stays and Undo-is-for.
      retire('listed-kit');
      nextTurnPlugin = async () => ({ done: [step('codex-cli', 'items-back', 'installed')], back: [op('codex-cli', 'items-back')] });
      turnFromLine(aim('codex-cli', 'let-in', true));
      await told();
      nextTurnPlugin = async () => ({ done: [], stopped: 'Blocked.' });
      turnFromLine(aim('claude-cli', 'keep-out'));
      await told();
      const missingNoUndo = resultOn('claude-cli', item, target)?.words ?? '';
      assert.deepEqual([missingNoUndo.includes('Codex stays'), missingNoUndo.includes('Undo is for')], [false, false], missingNoUndo);
      // Failed reread after the later act: even when the item exists in the stale home, omit "Codex stays ...".
      retire('listed-kit');
      app.home = { ...app.home!, skills: { ...app.home!.skills, library: { ...app.home!.skills.library, 'listed-a': makeItem('listed-a', true, []) } } } as HomeView;
      nextRefresh = async () => app.home!;
      nextTurnPlugin = async () => ({ done: [step('codex-cli', 'items-back', 'installed')], back: [op('codex-cli', 'items-back')] });
      turnFromLine(aim('codex-cli', 'let-in', true));
      await told();
      nextRefresh = async () => { throw new Error('refresh failed'); };
      nextTurnPlugin = async () => ({ done: [step('claude-cli', 'plugin-off', 'plugin-off')], back: [op('claude-cli', 'plugin-on')] });
      turnFromLine(aim('claude-cli', 'keep-out'));
      await told();
      const unreadWords = resultOn('claude-cli', item, target)?.words ?? '';
      assert.deepEqual([unreadWords.includes('Codex stays'), unreadWords.includes('Undo is for Claude Code.'), unreadWords.includes('The page couldn’t be read again after it')], [false, true, true], unreadWords);
    } finally { nextTurnPlugin = undefined; nextRefresh = undefined; retire('listed-kit'); }
  });
});

test('a line’s result says what is now in the tool an earlier result was for: Codex’s copy placed alone, kept out since, stays off', async () => {
  await wholePluginTab(async () => {
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 980 });
    const op = (tool: HarnessId, action: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action });
    const step = (tool: HarnessId, action: string, outcome: string) => ({ ...op(tool, action), report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    const aim = (tool: HarnessId, act: LineAim['act'], only = false): LineAim => ({ home: app.home!.home, ...target, tool, act, item, ...(only ? { only: { kind: 'skill' as const, key: 'listed-a' } } : {}) });
    nextRefresh = async () => app.home!;
    const told = async () => { for (let round = 0; round < 10 && !app.outcome?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled(); app.outcome = undefined; };
    nextTurnPlugin = async () => ({ done: [step('codex-cli', 'items-back', 'installed')], back: [op('codex-cli', 'items-back')] });
    turnFromLine(aim('codex-cli', 'let-in', true));
    await told();
    // Kept out of Codex since, by its own switch there.
    app.home = { ...app.home!, skills: { ...app.home!.skills, library: { ...app.home!.skills.library, 'listed-a': makeItem('listed-a', true, ['codex-cli']) } } } as HomeView;
    nextTurnPlugin = async () => ({ done: [step('claude-cli', 'plugin-off', 'plugin-off')], back: [op('claude-cli', 'plugin-on')] });
    turnFromLine(aim('claude-cli', 'keep-out'));
    await told();
    const words = resultOn('claude-cli', item, target)?.words ?? '';
    assert.deepEqual([words.includes('Codex stays on'), words.includes('Codex stays off')], [false, true], words);
    nextTurnPlugin = undefined;
    retire('listed-kit');
  });
});

test('a Whole plugin box with a verb is named by it first: its accessible name holds the word it shows, then its hover', async () => {
  await withReleaseHelper(async () => {
    releaseHelper();
    const tree = await openedIn(RH_NOTES);
    for (const [tool, where] of [['copilot-cli', 'Copilot CLI'], ['pi-cli', 'Pi']] as const) {
      const box = findById(tree, `line-all-${RH_NOTES}-${tool}`)!;
      assert.deepEqual([textOf(box), box.attrs['aria-label']], ['Add more…', `Add more… release-helper in ${where}`], tool);
    }
  });
});

// ---------- Opened row wrapper, lighter open head, clickable switch word, and unobscured inSight ----------

test('opened rows under their row wrap head and details (or file) in div.ov-opened[role="none"]; docked, closed and standalone file rows do not', async () => {
  await withReleaseHelper(async () => {
    const partial = makeFact('partial', {
      on: true,
      copies: { 'claude-cli': makeCopy('partial'), 'copilot-cli': makeCopy('partial') },
    });
    const differs = makeFact('clash', {
      on: false,
      copies: { 'claude-cli': makeCopy('clash', 'a'), 'copilot-cli': makeCopy('clash', 'b') },
      takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } },
    });
    const blocked = makeFact('blocked', {
      on: false,
      copies: {},
      cannot: { 'claude-cli': 'Invalid name.' },
    });
    releaseHelper({
      skills: [partial, differs, blocked],
      library: { partial: makeItem('partial', true, ['codex-cli', 'pi-cli', 'opencode-cli']) },
    });
    const prevWide = state.wide;
    try {
      state.wide = false;
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 990, outcome: undefined, busy: undefined });
      openKind('all');
      const draw = () => libraryTable() as unknown as FakeNode;
      const rowOf = (tree: FakeNode, key: string) => findNode(tree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === key)!;
      const marksOf = (rowEl: FakeNode) => findNode(rowEl, el => el.classList.contains('ov-marks'))!;

      // Closed rows are not wrapped and keep tool marks + compact place tag.
      const closed = draw();
      assert.equal(findAll(closed, el => el.classList.contains('ov-opened')).length, 0);
      assert.equal(findAll(marksOf(rowOf(closed, 'skills-partial')), el => el.classList.contains('tool-marks')).length, 1);
      assert.equal(textOf(findNode(rowOf(closed, 'skills-partial'), el => el.classList.contains('row-tag'))!), 'in 2 of 5 tools');

      // Opened library item under its row: wrapped in div.ov-opened[role="none"] with empty .ov-marks cell and no routine place tag.
      findById(closed, 'open-skills-partial')!.click();
      const openItem = draw();
      const partialRow = rowOf(openItem, 'skills-partial');
      assert.equal(partialRow.parent?.classList.contains('ov-opened'), true);
      assert.equal(partialRow.parent?.attrs.role, 'none');
      assert.equal(partialRow.parent?.children.length, 2);
      assert.equal((partialRow.parent?.children[1] as FakeNode).classList.contains('details'), true);
      assert.equal(marksOf(partialRow).children.filter(Boolean).length, 0, 'open head keeps .ov-marks cell empty');
      assert.equal(findNode(partialRow, el => el.classList.contains('row-tag')), undefined, 'open head drops routine place tag');

      // Closing restores marks and compact place tag and unwraps.
      findById(openItem, 'open-skills-partial')!.click();
      const reclosed = draw();
      assert.equal(findAll(reclosed, el => el.classList.contains('ov-opened')).length, 0);
      assert.equal(findAll(marksOf(rowOf(reclosed, 'skills-partial')), el => el.classList.contains('tool-marks')).length, 1);
      assert.equal(textOf(findNode(rowOf(reclosed, 'skills-partial'), el => el.classList.contains('row-tag'))!), 'in 2 of 5 tools');

      // Standalone file opened from a closed row is NOT wrapped.
      findById(reclosed, 'file-skills-partial')!.click();
      const standaloneFile = draw();
      assert.equal(findAll(standaloneFile, el => el.classList.contains('ov-opened')).length, 0);
      assert.equal(findAll(marksOf(rowOf(standaloneFile, 'skills-partial')), el => el.classList.contains('tool-marks')).length, 1);
      findById(standaloneFile, 'file-skills-partial')!.click();

      // Opened row with file in details' place: wrapped in div.ov-opened holding [.ov-row.open.ov-file-anchored, .details.details-file-only], keeping marks and place tag.
      findById(draw(), 'open-skills-partial')!.click();
      findById(draw(), 'file-skills-partial')!.click();
      const fileInRow = draw();
      const fileRow = rowOf(fileInRow, 'skills-partial');
      assert.equal(fileRow.parent?.classList.contains('ov-opened'), true);
      assert.equal((fileRow.parent?.children[1] as FakeNode).classList.contains('details-file-only'), true);
      assert.equal(findAll(marksOf(fileRow), el => el.classList.contains('tool-marks')).length, 1, 'file-in-details keeps marks');
      assert.ok(findNode(fileRow, el => el.classList.contains('row-tag')), 'file-in-details keeps place tag');

      // Opened plugin row under its row: wrapped in div.ov-opened, empty .ov-marks cell, plugin tag link kept.
      findById(draw(), `open-${RH_NOTES}`)!.click();
      const openPlugin = draw();
      const pluginRow = rowOf(openPlugin, RH_NOTES);
      assert.equal(pluginRow.parent?.classList.contains('ov-opened'), true);
      assert.equal(pluginRow.parent?.attrs.role, 'none');
      assert.equal((pluginRow.parent?.children[1] as FakeNode).classList.contains('details-plugin'), true);
      assert.equal(marksOf(pluginRow).children.filter(Boolean).length, 0);
      assert.equal(findById(pluginRow, `open-whole-${RH_NOTES}`)?.tag, 'button');

      // Docked open row (state.wide = true): NOT wrapped in div.ov-opened; still drops marks/place tag while details are shown.
      state.wide = true;
      const dockedTree = draw();
      assert.equal(findAll(dockedTree, el => el.classList.contains('ov-opened')).length, 0);
      assert.equal(marksOf(rowOf(dockedTree, RH_NOTES)).children.filter(Boolean).length, 0);
      state.wide = false;

      // Copy chooser row: wrapped under its row, keeps div.ov-marks, copies differ, and place tag (no tool lines below to repeat them).
      findById(draw(), 'open-skills-clash')!.click();
      const chooserTree = draw();
      const clashRow = rowOf(chooserTree, 'skills-clash');
      assert.equal(clashRow.parent?.classList.contains('ov-opened'), true);
      assert.equal(findAll(marksOf(clashRow), el => el.classList.contains('tool-marks')).length, 1, 'copy chooser keeps tool marks');
      assert.equal(textOf(findById(clashRow, 'decide-skills-clash')!), 'copies differ');

      // Found row that can't be added (empty status line): keeps "can’t be added" warning tag in the open head.
      findById(draw(), 'open-skills-blocked')!.click();
      const blockedTree = draw();
      const blockedRow = rowOf(blockedTree, 'skills-blocked');
      assert.equal(textOf(findNode(blockedRow, el => el.classList.contains('row-tag-warn'))!), 'can’t be added');
      assert.equal(marksOf(blockedRow).children.filter(Boolean).length, 0);
    } finally { state.wide = prevWide; }
  });
});

test('open head on a non-Claude tool tab preserves Off reader forecasts absent from tool lines and drops ones already on the line', async () => {
  await withReleaseHelper(async () => {
    const plainOff = makeFact('plain-off', { on: false, readBy: { 'codex-cli': ['opencode-cli'] } });
    const ownCopyOff = makeFact('own-off', { on: false, copies: { 'codex-cli': makeCopy('own-off') }, readBy: { 'codex-cli': ['opencode-cli'] } });
    const pluginOff = makeFact('plug-off', { on: false, fromSource: { link: pluginLink('release-helper', 'team') }, readBy: { 'codex-cli': ['opencode-cli'] } });
    releaseHelper({
      alone: { 'codex-cli': ['skill:plug-off'] },
      skills: [plainOff, ownCopyOff, pluginOff],
      library: {
        'plain-off': makeItem('plain-off', false),
        'own-off': makeItem('own-off', false),
        'plug-off': { ...makeItem('plug-off', false), source: 'rh-id' },
      },
    });
    const tagsOf = (tree: FakeNode, key: string) => findAll(findNode(tree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === key)!, el => el.classList.contains('row-tag') && !el.classList.contains('row-tag-source')).map(textOf);

    const openPlain = await openedIn('skills-plain-off', { tool: 'codex-cli', kind: 'skills' });
    assert.deepEqual(tagsOf(openPlain, 'skills-plain-off'), [], 'plain Off line already prints If on, OpenCode reads it too');

    const openOwn = await openedIn('skills-own-off', { tool: 'codex-cli', kind: 'skills' });
    assert.deepEqual(tagsOf(openOwn, 'skills-own-off'), ['If on, OpenCode reads it too'], 'own-copy Off line omits reader forecast so open head keeps it');

    const openPlug = await openedIn('skills-plug-off', { tool: 'codex-cli', kind: 'skills' });
    assert.deepEqual(tagsOf(openPlug, 'skills-plug-off'), ['If on, OpenCode reads it too'], 'plugin-linked Off line omits reader forecast so open head keeps it');
  });
});

test('all four switch sites (pluginItemSwitch, Put only, libraryHarnessSwitch On/Off, and Files view) put the aria-hidden word inside the native button while static info marks stay unchanged', async () => {
  await withReleaseHelper(async () => {
    const ownOn = makeFact('own-on', { on: true, copies: { 'claude-cli': makeCopy('own-on'), 'codex-cli': makeCopy('own-on') } });
    const ownOff = makeFact('own-off', { on: false });
    releaseHelper({
      copilot: 'whole',
      skills: [ownOn, ownOff],
      library: { 'own-on': makeItem('own-on', true), 'own-off': makeItem('own-off', false) },
    });
    const checkWordButton = (btn: FakeNode | undefined, expectedWord: string, label: string) => {
      assert.ok(btn, `${label}: switch button drawn`);
      assert.equal(btn!.tag, 'button', label);
      assert.equal(btn!.classList.contains('tool-switch'), true, `${label}: button carries .tool-switch`);
      assert.equal(btn!.attrs.role, 'switch', label);
      const word = findNode(btn!, el => el.classList.contains('tool-switch-word'));
      assert.equal(word?.parent, btn, `${label}: word sits directly inside native switch button`);
      assert.equal(word?.attrs['aria-hidden'], 'true', label);
      assert.equal(textOf(word), expectedWord, label);
    };

    // 1. pluginItemSwitch (Copilot CLI installed skill) & 2. Put only (Codex):
    const pluginTree = await openedIn(RH_NOTES);
    checkWordButton(findById(pluginTree, `enable-${RH_NOTES}-copilot-cli`), 'On', 'pluginItemSwitch');
    checkWordButton(findById(pluginTree, `line-${RH_NOTES}-codex-cli`), 'Off', 'Put only');
    // Static info mark (Claude Code With plugin) is not a switch button.
    const staticMark = findById(pluginTree, `line-scope-${RH_NOTES}-claude-cli`)!;
    assert.equal(staticMark.classList.contains('info-mark'), true);
    assert.equal(staticMark.attrs.role, undefined);

    // 3. libraryHarnessSwitch On & Off in Library table:
    const onTree = await openedIn('skills-own-on');
    checkWordButton(findById(onTree, 'enable-skills-own-on-codex-cli'), 'On', 'libraryHarnessSwitch On');
    const offTree = await openedIn('skills-own-off');
    checkWordButton(findById(offTree, 'enable-skills-own-off-codex-cli'), 'Off', 'libraryHarnessSwitch Off');

    // 4. libraryHarnessSwitch reused in the Files view:
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'files', item: 'own-on', visit: 995 });
    const filesTree = skillsBrowser(() => ({ where: [], contents: [] }), () => {}) as unknown as FakeNode;
    checkWordButton(findById(filesTree, 'enable-skills-own-on-codex-cli'), 'On', 'Files view libraryHarnessSwitch');
    Object.assign(state, { libraryView: 'list' });
  });
});

test('a line result concealed behind sticky opened-row heads is not counted inSight and falls back to the header', async () => {
  await wholePluginTab(async () => {
    const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' }, item = { kind: 'skill' as const, name: 'listed-a' };
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 996, outcome: undefined });
    const op = (tool: HarnessId, action: string) => ({ source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool, action });
    const step = (tool: HarnessId, action: string, outcome: string) => ({ ...op(tool, action), report: { tool, outcome, changed: true, message: 'Done.', runs: [] } });
    const aim: LineAim = { home: app.home!.home, ...target, tool: 'claude-cli', act: 'keep-out', item };

    const scroller = makeElement('div');
    scroller.className = 'scroll matrix';
    scroller.rect = { top: 100, bottom: 500, height: 400 };
    const opened = makeElement('div');
    opened.className = 'ov-opened';
    const head = makeElement('div');
    head.className = 'ov-row open';
    head.rect = { top: 100, bottom: 140, height: 40 };
    const details = makeElement('div');
    details.className = 'details';
    const section = makeElement('div');
    section.className = 'details-tools-section';
    const cols = makeElement('p');
    cols.className = 'details-tools-head';
    cols.rect = { top: 140, bottom: 167, height: 27 };
    const resEl = makeElement('p');
    resEl.className = 'details-tool-result';
    section.append(cols, resEl);
    details.append(section);
    opened.append(head, details);
    scroller.append(opened);
    opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? head : null);

    const prevQuery = document.querySelector;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevCSS = (globalThis as Record<string, unknown>).CSS;
    (globalThis as Record<string, unknown>).CSS = { escape: (s: string) => s };
    (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({ position: el === head || el === cols ? 'sticky' : 'static' });
    document.querySelector = ((sel: string) => (sel.includes('data-result=') ? resEl : null)) as typeof document.querySelector;
    nextRefresh = async () => app.home!;
    nextTurnPlugin = async () => ({ done: [step('claude-cli', 'plugin-off', 'plugin-off')], back: [op('claude-cli', 'plugin-on')] });
    try {
      // Concealed behind the 67px sticky head + column heads (top = 120 < 100 + 67): must fall back to header.
      resEl.rect = { top: 120, bottom: 144, height: 24 };
      turnFromLine(aim);
      for (let i = 0; i < 10 && !app.outcome; i++) await settled();
      assert.ok(app.outcome, 'concealed result triggers header fallback');

      // Below the 67px sticky clearance (top = 170 >= 100 + 67): stays on line with no header fallback.
      retire('listed-kit');
      app.outcome = undefined;
      resEl.rect = { top: 170, bottom: 194, height: 24 };
      turnFromLine(aim);
      for (let i = 0; i < 10 && !resultOn('claude-cli', item, target); i++) await settled();
      assert.equal(app.outcome, undefined, 'unobscured result stays on its line');
    } finally {
      document.querySelector = prevQuery;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
      if (prevCSS === undefined) delete (globalThis as Record<string, unknown>).CSS;
      else (globalThis as Record<string, unknown>).CSS = prevCSS;
      nextRefresh = undefined;
      nextTurnPlugin = undefined;
      retire('listed-kit');
    }
  });
});

test('settleFileBox uses the .ov-opened wrapper natural top when a sticky open file head is clamped at viewport top', () => {
  const doc = globalThis.document as unknown as { querySelector: (sel: string) => unknown };
  const prevQuery = doc.querySelector;
  const prevStyle = globalThis.getComputedStyle;
  const scroller = { scrollTop: 80, clientWidth: 800, clientHeight: 400, getBoundingClientRect: () => ({ top: 100, bottom: 500, height: 400, width: 800 }), querySelector: () => null };
  // Wrapper's natural top is scrolled 80px above the viewport (y = 20), while the sticky open row head is clamped at y = 100.
  const opened = { getBoundingClientRect: () => ({ top: 20, bottom: 380, height: 360 }) };
  const stickyRow = { matches: (sel: string) => sel === '.ov-row' || sel === '.ov-row.ov-file-anchored', closest: (sel: string) => (sel === '.ov-opened' ? opened : null), getBoundingClientRect: () => ({ top: 100, bottom: 140, height: 40 }) };
  const panel = { matches: (sel: string) => sel.includes('.details-file-only'), previousElementSibling: stickyRow, getBoundingClientRect: () => ({ top: 60, bottom: 380, height: 320 }) };
  const pre = { style: {} as Record<string, string>, scrollHeight: 800, offsetHeight: 200 };
  const box = {
    style: {} as Record<string, string>, offsetHeight: 240, clientHeight: 240, scrollHeight: 240, parentElement: panel,
    closest: (sel: string) => (sel.includes('.scroll') ? scroller : null),
    getBoundingClientRect: () => ({ top: 140, bottom: 380, height: 240 }),
    querySelectorAll: (sel: string) => (sel === 'pre.content' ? [pre] : []),
  };
  doc.querySelector = (sel: string) => (sel === '.file-open-box' ? box : null);
  globalThis.getComputedStyle = ((el: unknown) => (el === pre
    ? { lineHeight: '18px', paddingTop: '8px', paddingBottom: '8px' }
    : el === stickyRow ? { scrollMarginTop: '8px' } : { paddingBottom: '8px', scrollMarginBottom: '0px', maxHeight: 'none' })) as unknown as typeof getComputedStyle;
  try {
    settleFileBox();
    // With natural top (20): top - from = 140 - 20 = 120 -> room = 400 - 120 - 8 = 272 -> maxHeight = '272px'.
    // If stickyRow's clamped top (100) were used instead, top - from would be 40 -> room = 352px (80px too tall).
    assert.equal(box.style.maxHeight, '272px');
  } finally {
    doc.querySelector = prevQuery;
    globalThis.getComputedStyle = prevStyle;
  }
});

test('settleSectionJump subtracts wrapped .ov-opened > .details height so Jump to stays hidden when closed rows fit', async () => {
  await withLiveLibraryDom(async () => {
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ marginTop: '0px', marginBottom: '0px', scrollMarginTop: '8px' });
    try {
      const { onSkill, library } = installFiveToolFixture();
      const offSkill = makeFact('beta', { on: false });
      state.home = makeFiveToolHome([onSkill, offSkill], { ...library, beta: makeItem('beta', false) });
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 997, outcome: undefined, busy: undefined, wide: false });
      openKind('all');
      findById(libraryTable() as unknown as FakeNode, 'open-skills-alpha')!.click();
      drawnTree = libraryTable() as unknown as FakeNode;
      const prevQuery = document.querySelector;
      const jump = findNode(drawnTree, el => el.classList.contains('section-jump'))! as FakeNode & { hidden: boolean; parentElement?: unknown };
      const scroller = findNode(drawnTree, el => el.classList.contains('scroll'))! as FakeNode & { clientHeight: number };
      const table = findNode(scroller, el => el.classList.contains('ov'))! as FakeNode & { offsetHeight: number };
      const openDetails = findNode(drawnTree, el => el.classList.contains('details'))! as FakeNode & { offsetHeight: number };
      const closedRow = findNode(drawnTree, el => el.classList.contains('ov-row') && !el.classList.contains('open'))! as FakeNode & { offsetHeight: number };
      const openRowEl = findNode(drawnTree, el => el.classList.contains('ov-row') && el.classList.contains('open'))! as FakeNode & { offsetHeight: number };
      assert.equal(openRowEl.parent?.classList.contains('ov-opened'), true);
      assert.equal(openDetails.parent?.classList.contains('ov-opened'), true);
      // Closed list is 200px (fits inside 400px scroller); open details add 320px -> table is 520px.
      scroller.clientHeight = 400;
      table.offsetHeight = 520;
      closedRow.offsetHeight = 40;
      openRowEl.offsetHeight = 40;
      openDetails.offsetHeight = 320;
      jump.parentElement = { querySelector: (sel: string) => (sel.includes('.scroll') ? scroller : null) };
      scroller.querySelector = (sel: string) => (sel === '.ov' ? table : null);
      table.querySelector = (sel: string) => (sel.includes(':not(.open)') ? closedRow : null);
      table.querySelectorAll = (sel: string) => (sel.includes('.ov-opened > .details') ? [openDetails] : sel.includes('.ov-opened > .ov-row.open') ? [openRowEl] : []);
      document.querySelector = ((sel: string) => (sel.includes('.section-jump') ? jump : prevQuery(sel))) as typeof document.querySelector;
      try {
        runAfterLayout();
        assert.equal(jump.hidden, true, 'subtracting wrapped .ov-opened > .details leaves 200 <= 400 so Jump to stays hidden');
      } finally {
        document.querySelector = prevQuery;
      }
    } finally {
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('revealHandoff clears sticky heads via stickyTopClear and pulls up from the wrapper natural top via rowAnchor', async () => {
  await withLiveLibraryDom(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    const runInlineCase = async (visit: number, readId: number, openedTop: number, resTop: number) => {
      let headEl: FakeNode | null = null, colsEl: FakeNode | null = null;
      (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({
        scrollMarginTop: '0px',
        position: el === headEl || el === colsEl ? 'sticky' : 'static',
      });
      const applyGeometry = () => {
        if (!drawnTree) return;
        const rowEl = drawnTree.querySelector('.ov-row[data-key="skills-triage"]');
        const opened = rowEl?.closest('.ov-opened');
        const listEl = rowEl?.closest('.scroll');
        const cols = opened ? findNode(opened, el => el.classList.contains('details-tools-head')) : null;
        const resEl = drawnTree.querySelector('[data-result="copilot-cli:skill:triage"]');
        const resBox = resEl?.closest('.details-tool-results') ?? resEl;
        headEl = rowEl ?? null;
        colsEl = cols ?? null;
        if (listEl) { listEl.rect = { top: 150, bottom: 450, height: 300 }; listEl.scrollTop = 200; }
        // Sticky open head clamped at list.top (150) while .ov-opened carries the natural top (`openedTop`).
        if (rowEl) rowEl.rect = { top: 150, bottom: 190, height: 40 };
        if (cols) cols.rect = { top: 190, bottom: 217, height: 27 };
        if (opened) {
          opened.rect = { top: openedTop, bottom: openedTop + 340, height: 340 };
          opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? (rowEl ?? null) : sel.includes('.details-tools-head') ? (cols ?? null) : null);
        }
        if (resBox) resBox.rect = { top: resTop, bottom: resTop + 26, height: 26 };
      };
      setRenderer(() => keepingFocus(() => { drawnTree = libraryTable() as unknown as FakeNode; applyGeometry(); }));
      const pluginItems = kitOnlyInClaude(readId);
      pluginsView!.marketplaces[0]!.states.kit!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/kit', version: '2.0.0' };
      pluginsView!.marketplaces[0]!.switches!.kit!.tools['claude-cli'] = { wanted: true, has: 'whole', takes: true };
      market.details.clear();
      market.previous.clear();
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit, outcome: undefined, busy: undefined, wide: false });
      openKind('skills');
      const from = 'skills-kit@team/triage';
      nextTurnPlugin = async () => ({ done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }], back: [] });
      nextRefresh = async () => triagePutInCopilot(pluginItems, readId + 1);
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await new Promise(done => setImmediate(done));
      frames.length = 0;
      press(findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`));
      await settled();
      applyGeometry();
      for (const fn of frames.splice(0)) fn();
      return drawnTree!.querySelector('.ov-row[data-key="skills-triage"]')!.closest('.scroll')!.scrollTop;
    };
    try {
      // Result at y=170 is concealed behind sticky head+cols (150+67=217): must scroll up by ceil(217-170+4)=51 -> 149.
      assert.equal(await runInlineCase(998, 998, 100, 170), 149, 'concealed handoff result scrolls clear below sticky heads');
      // Result at y=240 is clear, while natural wrapper top (100) is 50px above list.top (150) with sticky row clamped at 150: pullUp scrolls up 50 -> 150.
      assert.equal(await runInlineCase(999, 1001, 100, 240), 150, 'handoff pulls up from .ov-opened natural top rather than clamped sticky row');
    } finally {
      nextTurnPlugin = undefined;
      nextRefresh = undefined;
      pluginsView = null;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('lineUninstall scrolls an obscured confirmation box clear below sticky heads (inline and docked) and Back to details reveals the first details control below sticky head', async () => {
  await withReleaseHelper(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevQuery = document.querySelector;
    const prevGetById = document.getElementById;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    const wire = (node: FakeNode) => {
      const kids = node.children.filter((c): c is FakeNode => typeof c === 'object');
      kids.forEach((c, i) => { (c as FakeNode & { nextElementSibling?: FakeNode | null }).nextElementSibling = kids[i + 1] ?? null; wire(c); });
    };
    releaseHelper({});
    let tree: FakeNode;
    let headEl: FakeNode | null = null, colsEl: FakeNode | null = null;
    (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({
      scrollMarginTop: '8px',
      position: el === headEl || el === colsEl ? 'sticky' : 'static',
    });
    const prevWide = state.wide;
    try {
      // 1. Inline Uninstall… with .uninstall-ask at y=165 behind 67px sticky heads (list.top=150): must scroll up by 150+67-165+4=56 -> 144.
      state.wide = false;
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 1005, outcome: undefined, busy: undefined });
      openKind('all');
      tree = libraryTable() as unknown as FakeNode;
      findById(tree, `open-${RH_NOTES}`)!.click();
      setRenderer(() => { tree = libraryTable() as unknown as FakeNode; wire(tree); });
      tree = libraryTable() as unknown as FakeNode;
      wire(tree);
      tree.querySelector('.scroll')!.scrollTop = 200;
      document.querySelector = ((sel: string) => tree.querySelector(sel)) as typeof document.querySelector;
      document.getElementById = ((id: string) => findById(tree, id) ?? null) as unknown as typeof document.getElementById;
      frames.length = 0;
      findById(tree, `uninstall-${RH_NOTES}-claude-cli`)!.click();
      const rowInline = tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`)!;
      const opened = rowInline.closest('.ov-opened')!;
      const list = rowInline.closest('.scroll')!;
      const details = (rowInline as FakeNode & { nextElementSibling?: FakeNode }).nextElementSibling!;
      const cols = findNode(details, el => el.classList.contains('details-tools-head'))!;
      const ask = findById(tree, `uninstall-${RH_NOTES}-claude-cli-cancel`)!.closest('.uninstall-ask')!;
      headEl = rowInline; colsEl = cols;
      list.rect = { top: 150, bottom: 500, height: 350 }; list.scrollTop = 200;
      rowInline.rect = { top: 150, bottom: 190, height: 40 };
      cols.rect = { top: 190, bottom: 217, height: 27 };
      opened.rect = { top: 80, bottom: 420, height: 340 };
      details.rect = { top: 120, bottom: 420, height: 300 };
      ask.rect = { top: 165, bottom: 205, height: 40 };
      opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? rowInline : sel.includes('.details-tools-head') ? cols : null);
      for (const fn of frames.splice(0)) fn();
      assert.equal(list.scrollTop, 144, 'inline Uninstall… scrolls obscured ask box clear below 67px sticky heads');

      // 2. Docked Uninstall… with .uninstall-ask at y=160 behind 29px dock column heads (dock.top=150): must scroll up by 150+29-160+4=23 -> 77.
      findById(tree, `uninstall-${RH_NOTES}-claude-cli-cancel`)!.click();
      state.wide = true;
      tree = libraryTable() as unknown as FakeNode;
      wire(tree);
      frames.length = 0;
      findById(tree, `uninstall-${RH_NOTES}-claude-cli`)!.click();
      const dock = findById(tree, 'dock-scroll')!;
      const dockCols = findNode(dock, el => el.classList.contains('details-tools-head'))!;
      const dockAsk = findById(tree, `uninstall-${RH_NOTES}-claude-cli-cancel`)!.closest('.uninstall-ask')!;
      headEl = null; colsEl = dockCols;
      dock.rect = { top: 150, bottom: 500, height: 350 }; dock.scrollTop = 100;
      dockCols.rect = { top: 150, bottom: 179, height: 29 };
      dockAsk.rect = { top: 160, bottom: 200, height: 40 };
      dock.querySelector = (sel: string) => (sel.includes('.details-tools-head') ? dockCols : null);
      for (const fn of frames.splice(0)) fn();
      assert.equal(dock.scrollTop, 77, 'docked Uninstall… scrolls obscured ask box clear below 29px sticky column heads');

      // 3. Back to details scrolls an obscured first focusable details control clear below the 40px sticky head and focuses with preventScroll.
      state.wide = false;
      tree = libraryTable() as unknown as FakeNode;
      wire(tree);
      findById(tree, `file-${RH_NOTES}`)!.click();
      await new Promise(done => setImmediate(done));
      tree = libraryTable() as unknown as FakeNode;
      wire(tree);
      const backBtn = findById(tree, `file-details-${RH_NOTES}`)!;
      let focusedOpts: unknown;
      setRenderer(() => {
        tree = libraryTable() as unknown as FakeNode;
        wire(tree);
        const r = tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`)!;
        const op = r.closest('.ov-opened')!;
        const sc = r.closest('.scroll')!;
        const dt = (r as FakeNode & { nextElementSibling?: FakeNode }).nextElementSibling!;
        const cl = findNode(dt, el => el.classList.contains('details-tools-head'))!;
        const firstBtn = findNode(dt, el => el.tag === 'button' && !el.disabled)!;
        headEl = r; colsEl = cl;
        sc.rect = { top: 150, bottom: 500, height: 350 }; sc.scrollTop = 100;
        r.rect = { top: 150, bottom: 190, height: 40 };
        cl.rect = { top: 190, bottom: 217, height: 27 };
        firstBtn.rect = { top: 160, bottom: 180, height: 20 };
        op.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? r : sel.includes('.details-tools-head') ? cl : null);
        dt.querySelector = () => firstBtn;
        (firstBtn as FakeNode & { focus: (opts?: unknown) => void }).focus = opts => { focusedOpts = opts; };
      });
      document.querySelector = ((sel: string) => (sel.includes('+ .details')
        ? (tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`) as (FakeNode & { nextElementSibling?: FakeNode }) | null)?.nextElementSibling ?? null
        : tree.querySelector(sel))) as typeof document.querySelector;
      backBtn.click();
      // First focusable control is inside .details-tools-head (info mark) or .details-head -> clears 40px sticky head + 8px pad: 100 + (160 - (150 + 40) - 8) = 62.
      assert.equal(tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`)!.closest('.scroll')!.scrollTop, 62, 'Back to details scrolls first details control clear below sticky head');
      assert.deepEqual(focusedOpts, { preventScroll: true });
    } finally {
      setRenderer(() => {});
      state.wide = prevWide;
      document.querySelector = prevQuery;
      document.getElementById = prevGetById;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('toResult scrolls a preventScroll-restored line Undo clear below sticky opened-row heads on the next frame', async () => {
  await withReleaseHelper(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevQuery = document.querySelector;
    const prevActive = Object.getOwnPropertyDescriptor(document, 'activeElement');
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    let headEl: FakeNode | null = null, colsEl: FakeNode | null = null, activeEl: FakeNode | null = null;
    (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({
      position: el === headEl || el === colsEl ? 'sticky' : 'static',
    });
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => activeEl, set: el => { activeEl = el; } });
    const prevWide = state.wide;
    try {
      state.wide = false;
      releaseHelper({});
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 1012, outcome: undefined, busy: undefined });
      openKind('all');
      let tree = libraryTable() as unknown as FakeNode;
      findById(tree, `open-${RH_NOTES}`)!.click();
      setRenderer(() => {
        tree = libraryTable() as unknown as FakeNode;
        const sc = tree.querySelector('.scroll');
        if (sc) sc.rect = { top: 150, bottom: 500, height: 350 };
        const res = tree.querySelector('[data-result]');
        if (res) res.rect = { top: 240, bottom: 270, height: 30 };
      });
      document.querySelector = ((sel: string) => tree.querySelector(sel)) as typeof document.querySelector;
      const op = { source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'claude-cli' as HarnessId, action: 'plugin-off' };
      nextTurnPlugin = async () => ({ done: [{ ...op, report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Off.', runs: [] } }], back: [{ ...op, action: 'plugin-on' }] });
      nextRefresh = async () => state.home!;
      tree = libraryTable() as unknown as FakeNode;
      frames.length = 0;
      // Press Claude Code's Whole plugin box to run a line act that triggers toResult's focus handoff + rAF reveal.
      confirmScope(findById(tree, `line-${RH_NOTES}-claude-cli`));
      await settled();
      const rowEl = tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`)!;
      const opened = rowEl.closest('.ov-opened')!;
      const list = rowEl.closest('.scroll')!;
      const cols = findNode(opened, el => el.classList.contains('details-tools-head'))!;
      const undo = findById(tree, `line-undo-${RH_NOTES}-claude-cli`)!;
      const resBox = undo.closest('.details-tool-results') ?? undo.closest('.details-tool-result') ?? undo;
      headEl = rowEl; colsEl = cols; activeEl = undo;
      list.rect = { top: 150, bottom: 500, height: 350 }; list.scrollTop = 200;
      rowEl.rect = { top: 150, bottom: 190, height: 40 };
      cols.rect = { top: 190, bottom: 217, height: 27 };
      resBox.rect = { top: 165, bottom: 195, height: 30 };
      opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? rowEl : sel.includes('.details-tools-head') ? cols : null);
      for (const fn of frames.splice(0)) fn();
      // Result box at y=165 behind 67px sticky heads (150+67=217) with pad 8 -> 200 + (165 - 217 - 8) = 140.
      assert.equal(list.scrollTop, 140, 'toResult rAF reveals obscured focused line result clear below 67px sticky heads');
    } finally {
      setRenderer(() => {});
      state.wide = prevWide;
      nextTurnPlugin = undefined;
      nextRefresh = undefined;
      retire('release-helper');
      document.querySelector = prevQuery;
      if (prevActive) Object.defineProperty(document, 'activeElement', prevActive);
      else delete (document as unknown as Record<string, unknown>).activeElement;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('clicking the file mark on a deeply scrolled opened row reveals the inline reader by scrolling upward to the wrapper natural top, while openRow never scrolls upward', async () => {
  await withReleaseHelper(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevQuery = document.querySelector;
    const prevWide = state.wide;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '8px', position: 'sticky' });
    const wire = (node: FakeNode) => {
      const kids = node.children.filter((c): c is FakeNode => typeof c === 'object');
      kids.forEach((c, i) => { (c as FakeNode & { nextElementSibling?: FakeNode | null }).nextElementSibling = kids[i + 1] ?? null; wire(c); });
    };
    const geom = { listTop: 100, listH: 360, rowNatTop: 40, rowH: 40, underH: 220, savedScroll: 420 };
    let tree: FakeNode;
    const applyGeometry = (scrollTop: number) => {
      wire(tree);
      const list = tree.querySelector('.scroll')!;
      list.scrollTop = scrollTop;
      list.rect = { top: geom.listTop, bottom: geom.listTop + geom.listH, height: geom.listH };
      const row = tree.querySelector(`.ov-row[data-key="${RH_NOTES}"]`) as (FakeNode & { nextElementSibling?: FakeNode | null }) | null;
      if (!row) return;
      const natY = geom.listTop + geom.rowNatTop - scrollTop;
      // Sticky open head clamps at list.top while .ov-opened keeps its natural (above-viewport) top.
      row.rect = { top: Math.max(geom.listTop, natY), bottom: Math.max(geom.listTop, natY) + geom.rowH, height: geom.rowH };
      const under = row.nextElementSibling;
      if (under) under.rect = { top: natY + geom.rowH, bottom: natY + geom.rowH + geom.underH, height: geom.underH };
      const opened = row.parent?.classList.contains('ov-opened') ? row.parent : null;
      if (opened) opened.rect = { top: natY, bottom: natY + geom.rowH + (under ? geom.underH : 0), height: geom.rowH + (under ? geom.underH : 0) };
    };
    try {
      state.wide = false;
      releaseHelper({});
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 1020, outcome: undefined, busy: undefined });
      openKind('all');
      setRenderer(() => { tree = libraryTable() as unknown as FakeNode; applyGeometry(geom.savedScroll); });
      document.querySelector = ((sel: string) => tree.querySelector(sel)) as typeof document.querySelector;
      tree = libraryTable() as unknown as FakeNode;
      applyGeometry(0);
      findById(tree, `open-${RH_NOTES}`)!.click();
      frames.length = 0;

      // 1. Deeply scrolled (scrollTop = 420, natTop = 40 -> natY = -280, reader wholly above list.top = 100): clicking file mark scrolls up to 40 - 8 = 32.
      geom.rowNatTop = 40;
      geom.savedScroll = 420;
      applyGeometry(420);
      findById(tree, `file-${RH_NOTES}`)!.click();
      await new Promise(done => setImmediate(done));
      for (const fn of frames.splice(0)) fn();
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 32, 'explicit file open from deeply scrolled pinned head scrolls up to wrapper natural top minus scroll-margin');

      // 2. Near top of list (natTop = 0, scrollTop = 420): clamps cleanly at 0 instead of negative scrollTop.
      findById(tree, `file-${RH_NOTES}`)!.click(); // close file
      frames.length = 0;
      geom.rowNatTop = 0;
      geom.savedScroll = 420;
      applyGeometry(420);
      findById(tree, `file-${RH_NOTES}`)!.click();
      await new Promise(done => setImmediate(done));
      for (const fn of frames.splice(0)) fn();
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 0, 'explicit file open near top of list clamps scrollTop at 0');

      // 3. Non-explicit openRow with room < 0 (natTop = 40, scrollTop = 40 -> room = -8): still never scrolls upward.
      findById(tree, `open-${RH_NOTES}`)!.click(); // close row
      frames.length = 0;
      geom.rowNatTop = 40;
      geom.savedScroll = 40;
      geom.underH = 400;
      applyGeometry(40);
      findById(tree, `open-${RH_NOTES}`)!.click();
      for (const fn of frames.splice(0)) fn();
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 40, 'openRow keeps never scrolling upward when room < 0');
    } finally {
      setRenderer(() => {});
      state.wide = prevWide;
      document.querySelector = prevQuery;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('details and pluginDetails wrap toolsHead and details-tools inside div.details-tools-section while leaving folds and actions outside', async () => {
  await withReleaseHelper(async () => {
    const ownSkill = makeFact('own-skill', { on: true, copies: { 'claude-cli': makeCopy('own-skill') } });
    const ownItem = makeItem('own-skill', true);
    releaseHelper({ skills: [ownSkill], library: { 'own-skill': ownItem } });

    // 1. pluginDetails (PluginRow): toolsHead and .details-tools share div.details-tools-section directly inside .details.
    const pluginTree = await openedIn(RH_NOTES);
    const pluginDetailsEl = findNode(pluginTree, el => el.classList.contains('details'))!;
    const pluginHeads = findNode(pluginDetailsEl, el => el.classList.contains('details-tools-head'))!;
    const pluginTools = findNode(pluginDetailsEl, el => el.classList.contains('details-tools'))!;
    assert.equal(pluginHeads.parent, pluginTools.parent, 'pluginDetails: toolsHead and .details-tools share one wrapper');
    assert.equal(pluginHeads.parent?.tag, 'div');
    assert.equal(pluginHeads.parent?.classList.contains('details-tools-section'), true, 'pluginDetails: wrapper has .details-tools-section');
    assert.equal(pluginHeads.parent?.parent, pluginDetailsEl, 'pluginDetails: wrapper is a direct child of .details');

    // 2. details (ItemRow with Versions fold and Delete… on one foot line): toolsHead + .details-tools inside .details-tools-section, foot line outside; arming Delete replaces foot with .details-actions outside .details-tools-section.
    const itemTree = await openedIn('skills-own-skill');
    const itemDetailsEl = findNode(itemTree, el => el.classList.contains('details'))!;
    const itemHeads = findNode(itemDetailsEl, el => el.classList.contains('details-tools-head'))!;
    const itemTools = findNode(itemDetailsEl, el => el.classList.contains('details-tools'))!;
    const folds = findNode(itemDetailsEl, el => el.classList.contains('details-folds'))!;
    assert.equal(itemHeads.parent, itemTools.parent, 'details: toolsHead and .details-tools share one wrapper');
    assert.equal(itemHeads.parent?.tag, 'div');
    assert.equal(itemHeads.parent?.classList.contains('details-tools-section'), true, 'details: wrapper has .details-tools-section');
    assert.equal(itemHeads.parent?.parent, itemDetailsEl, 'details: wrapper is a direct child of .details');
    assert.equal(folds.parent, itemDetailsEl, 'details-folds (with unarmed Delete…) sits directly under .details outside .details-tools-section');
    assert.ok(findById(folds, 'delete-skills-own-skill'), 'unarmed Delete… lives inside .details-folds');
    findById(folds, 'delete-skills-own-skill')!.click();
    const armedTree = libraryTable() as unknown as FakeNode;
    const armedDetails = findNode(armedTree, el => el.classList.contains('details'))!;
    const actions = findNode(armedDetails, el => el.classList.contains('details-actions'))!;
    assert.equal(actions.parent, armedDetails, 'armed details-actions sits directly under .details outside .details-tools-section');
  });
});

test('own-item opened rows draw quiet words in the switch’s place, Let it load as a quiet micro outline button, and keyboard-accessible Off keep-out / usage-unread states', () => {
  const prevHome = state.home, prevUsage = state.usage, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const skillFact = makeFact('states-skill', {
    on: true,
    copies: { 'claude-cli': makeCopy('states-skill') },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    anotherWay: {
      'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.',
      'codex-cli': 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s.',
    },
    switchedOff: ['pi-cli'],
    takeOver: { 'pi-cli': { kind: 'link', path: '/home/.pi/agent/skills/states-skill' } },
    cannot: { 'antigravity-cli': 'Antigravity can’t take this skill.' },
    unseen: { 'copilot-cli': 'Copilot CLI’s folder could not be read.' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const mcpFact = makeFact('docs', {
    on: true,
    copies: {
      'claude-cli': makeCopy('docs'),
      'copilot-cli': { ...makeCopy('docs'), ownPart: ['tools'] },
      'codex-cli': { ...makeCopy('docs'), ownPart: ['timeout'] },
    },
    switchedOff: ['copilot-cli', 'codex-cli'],
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli', 'copilot-cli', 'codex-cli'], ownCopy: [] },
  });
  const offKeptSkill = makeFact('off-kept', {
    on: false,
    except: ['codex-cli'],
    copies: {},
    readBy: { 'claude-cli': ['opencode-cli'] },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: [] },
  });
  const foundWithRule = makeFact('found-rule', {
    on: false,
    copies: { 'claude-cli': makeCopy('found-rule') },
    takeInAnswers: {
      click: { take: { harness: 'claude-cli', hash: 'h-found-rule', at: 0 }, chosen: false },
      rule: { take: { harness: 'claude-cli', hash: 'h-found-rule', at: 0 }, chosen: false },
    },
  });
  const ownKeptSkill = makeFact('own-kept', {
    on: true,
    except: ['pi-cli'],
    copies: { 'claude-cli': makeCopy('own-kept'), 'pi-cli': makeCopy('own-kept', 'h-pi-own') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: ['pi-cli'] },
  });
  const olderAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX, syncEverything: true },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [skillFact, offKeptSkill, foundWithRule, ownKeptSkill],
        library: {
          'states-skill': makeItem('states-skill', true),
          'off-kept': makeItem('off-kept', false, ['codex-cli']),
          'own-kept': makeItem('own-kept', true, ['pi-cli']),
        },
      },
      mcp: {
        ...base.mcp,
        tools: SIX,
        items: [mcpFact],
        library: { docs: makeItem('docs', true) },
      },
    } as unknown as HomeView;
    state.usage = {
      state: 'ready', gen: 55,
      data: {
        at: new Date().toISOString(),
        tools: [
          { tool: 'claude-cli', sessions: 0, recent: 0, skipped: 2, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'states-skill', sessions: [], last: olderAt }] },
          { tool: 'codex-cli', sessions: 0, recent: 0, unread: true, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
        ],
      },
    };
    Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 410, outcome: undefined, busy: undefined });
    openKind('all');

    const lineByTool = (tree: FakeNode, label: string) => findAll(tree, el => el.classList.contains('details-tool'))
      .find(el => textOf(findNode(el, n => n.tag === 'strong' && n.parent?.closest?.('.details-tool-label') !== null) ?? findNode(el, n => n.classList.contains('details-tool-label'))!) === label)!;

    // 1. Quiet words in the switch's place, middle empty for replaced states, Let it load as quiet outline micro button.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-states-skill')!.click();
    const statesTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(statesTree, el => el.classList.contains('details-status')), undefined, 'no bold details-status on opened row');

    const checkQuiet = (toolLabel: string, id: string, word: string, cardSub: string) => {
      const rowEl = lineByTool(statesTree, toolLabel);
      const mark = findById(rowEl, id)!;
      const card = findById(rowEl, `${id}-card`)!;
      assert.ok(mark && mark.classList.contains('line-word'), `${toolLabel}: quiet word button renders`);
      assert.equal(textOf(mark), word, `${toolLabel}: quiet word text`);
      assert.ok(textOf(card).includes(cardSub), `${toolLabel}: card carries reason (${textOf(card)})`);
      assert.equal(textOf(findNode(rowEl, el => el.classList.contains('details-tool-line'))!), '', `${toolLabel}: middle omits duplicated reason`);
    };
    checkQuiet('OpenCode', 'line-state-skills-states-skill-opencode-cli', 'Via Claude', 'OpenCode reads this skill from Claude Code’s folder');
    checkQuiet('Codex', 'line-state-skills-states-skill-codex-cli', 'Shared copy', '~/.agents/skills');
    checkQuiet('Antigravity', 'line-state-skills-states-skill-antigravity-cli', 'Can’t take it', 'Antigravity can’t take this skill.');
    checkQuiet('Copilot CLI', 'line-state-skills-states-skill-copilot-cli', 'Can’t read', 'Copilot CLI’s folder could not be read.');

    // Pi switched-off skill with Take over: Take over stays before Let it load so Let it load sits in the switch's place; middle says Off in its settings.
    const piBtn = findById(statesTree, 'clear-switch-skills-states-skill-pi-cli')!;
    const piExtra = findNode(lineByTool(statesTree, 'Pi'), el => el.classList.contains('details-tool-extra'))!;
    assert.deepEqual(piExtra.children.map(el => (el as FakeNode).attrs.id),
      ['take-over-skills-states-skill-pi-cli', 'clear-switch-skills-states-skill-pi-cli'],
      'Take over precedes Let it load so Let it load sits in the switch’s place');
    assert.equal(textOf(piBtn), 'Let it load');
    assert.ok(piBtn.classList.contains('btn') && piBtn.classList.contains('outline') && piBtn.classList.contains('micro'), 'Let it load is outline micro button');
    assert.match(piBtn.attrs.title ?? '', /^Clear Pi’s own switch for states-skill/);
    assert.equal(textOf(findNode(lineByTool(statesTree, 'Pi'), el => el.classList.contains('details-tool-line'))!), 'Off in its settings');

    // Usage read errors: no "use unknown" on the line; dated unread keeps "last used ..."; tool label drops redundant native title and keeps keyboard-focusable infoMark card.
    assert.equal(findById(statesTree, 'usage-skills-states-skill-codex-cli'), undefined, 'undated unread usage omits inline use unknown');
    const codexUnreadMark = findById(statesTree, 'usage-unread-skills-states-skill-codex-cli')!;
    const codexUnreadCard = findById(statesTree, 'usage-unread-skills-states-skill-codex-cli-card')!;
    const codexLabel = findNode(lineByTool(statesTree, 'Codex'), el => el.classList.contains('details-tool-label'))!;
    assert.equal(codexLabel.attrs.title, undefined);
    assert.equal(codexUnreadMark.attrs.title, undefined);
    assert.ok(codexUnreadMark && codexUnreadMark.tag === 'button', 'usage unread has keyboard-focusable mark');
    assert.equal(textOf(codexUnreadCard), 'Codex’s use couldn’t be read: its sessions couldn’t be read.');
    const claudeUsage = findById(statesTree, 'usage-skills-states-skill-claude-cli')!;
    assert.match(textOf(claudeUsage), /^last used 5 weeks ago$/);
    assert.equal(textOf(findById(statesTree, 'usage-unread-skills-states-skill-claude-cli-card')!),
      'Claude Code’s use couldn’t be read: 2 session files couldn’t be read.');

    // 2. MCP docs: Copilot CLI has Let it load + Off in its settings (?); Codex (no Let it load) has Switched off quiet word with its card + own settings.
    findById(libraryTable() as unknown as FakeNode, 'open-mcp-docs')!.click();
    const docsTree = libraryTable() as unknown as FakeNode;
    const copClear = findById(docsTree, 'clear-switch-mcp-docs-copilot-cli')!;
    assert.equal(textOf(copClear), 'Let it load');
    assert.ok(copClear.classList.contains('btn') && copClear.classList.contains('outline') && copClear.classList.contains('micro'));
    assert.match(copClear.attrs.title ?? '', /^Remove “docs” from Copilot CLI’s disabledMcpServers list/);
    assert.equal(textOf(findById(docsTree, 'line-info-mcp-docs-copilot-cli-card')!),
      'Copilot CLI doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Use Let it load here, or turn it back on in Copilot CLI’s own settings. Copilot CLI keeps its own “tools” setting.');
    const codexSwitched = findById(docsTree, 'line-state-mcp-docs-codex-cli')!;
    assert.equal(textOf(codexSwitched), 'Switched off');
    assert.equal(textOf(findById(docsTree, 'line-state-mcp-docs-codex-cli-card')!),
      'Codex doesn’t start it. Central Knot leaves that switch as it is, so it is still off there after Off and On. Turn it back on in Codex’s own settings. Codex keeps its own “timeout” setting.');
    assert.equal(textOf(findNode(lineByTool(docsTree, 'Codex'), el => el.classList.contains('details-tool-line'))!), '');

    // 3. Off row with saved keep-out: no p.details-status, no Kept out in middle, Off switch aria-label/title names kept out.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-off-kept')!.click();
    const offTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(offTree, el => el.classList.contains('details-status')), undefined, 'partial Off row draws no details-status');
    assert.equal(textOf(findNode(lineByTool(offTree, 'Codex'), el => el.classList.contains('details-tool-line'))!), '');
    assert.equal(findById(offTree, 'enable-skills-off-kept-codex-cli')!.attrs['aria-label'],
      'off-kept in Codex: off, kept out. Click to turn it on in Codex only.');

    // 4. Found row with syncEverything on: no p.details-status, Add button hover/aria-label includes Not in Central Knot and ruleSays.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-found-rule')!.click();
    const foundTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(foundTree, el => el.classList.contains('details-status')), undefined, 'found row draws no details-status');
    const addBtn = findById(foundTree, 'add-skills-found-rule')!;
    assert.equal(addBtn.attrs.title,
      'Not in Central Knot · in Claude Code. Central Knot adds it automatically when sync runs. Add found-rule to Central Knot and put it in every tool.');

    // 5. On row kept out of Pi with Pi's own copy: middle names Own copy, switch face stays Off, hover keeps grammar.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-own-kept')!.click();
    const ownKeptTree = libraryTable() as unknown as FakeNode;
    const piToggle = findById(ownKeptTree, 'enable-skills-own-kept-pi-cli')!;
    assert.equal(textOf(findNode(piToggle, el => el.classList.contains('tool-switch-word'))!), 'Off');
    assert.match(piToggle.attrs['aria-label'] ?? '', /own-kept in Pi: kept out, running its own copy\./);
  } finally {
    state.home = prevHome; state.usage = prevUsage; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('one foot line holds Versions 1, Where each copy is, source link with full sentence hover, and Delete…; armed Delete replaces the foot line; harness tab Off keeps still-present/reader help', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const base = makeFiveToolHome([], {});
  const sourcedSkill = makeFact('sourced', {
    on: true,
    copies: { 'claude-cli': makeCopy('sourced') },
    fromSource: { link: 'github.com/team/notes (main)', waits: true },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const tabOffSkill = makeFact('tab-off', {
    on: false,
    copies: {},
    anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' },
    loads: { 'opencode-cli': { in: 'claude-cli', folder: 'tab-off', name: 'tab-off', skillFile: '/home/.claude/skills/tab-off/SKILL.md', switchedOff: false } },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: [] },
  });
  try {
    state.home = {
      ...base,
      skills: {
        ...base.skills,
        items: [sourcedSkill, tabOffSkill],
        library: {
          sourced: makeItem('sourced', true),
          'tab-off': makeItem('tab-off', false),
        },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 411, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-sourced')!.click();
    const tree = libraryTable() as unknown as FakeNode;
    const foot = findNode(tree, el => el.classList.contains('details-folds'))!;
    assert.ok(foot, 'foot line (.details-folds) renders');
    assert.equal(findNode(tree, el => el.classList.contains('details-actions')), undefined, 'unarmed Delete shares the foot line instead of a separate .details-actions bar');
    const versionsToggle = findById(foot, 'versions-toggle-skills-sourced')!;
    const whereToggle = findById(foot, 'where-toggle-skills-sourced')!;
    const srcLink = findById(foot, 'from-source-skills-sourced')!;
    const delBtn = findById(foot, 'delete-skills-sourced')!;
    assert.equal(textOf(versionsToggle), 'Versions 1');
    assert.equal(textOf(whereToggle), 'Where each copy is');
    assert.equal(textOf(srcLink), 'From github.com/team/notes (main) ›');
    assert.ok(srcLink.attrs.title?.includes('From github.com/team/notes (main), a source, which has a newer version.'), srcLink.attrs.title);
    assert.equal(srcLink.attrs['aria-description'], srcLink.attrs.title);
    assert.ok(findNode(srcLink, el => el.tag === 'svg' && el.classList.contains('tone-warning')), 'waiting source keeps warning tone glyph');
    assert.equal(textOf(delBtn), 'Delete…');

    // Armed Delete replaces the foot line with Cancel, Delete it now, and the warning note.
    delBtn.click();
    const armedTree = libraryTable() as unknown as FakeNode;
    assert.equal(findNode(armedTree, el => el.classList.contains('details-folds')), undefined, 'armed Delete replaces the foot line');
    assert.ok(findById(armedTree, 'delete-cancel-skills-sourced'), 'Cancel present');
    assert.ok(findById(armedTree, 'delete-confirm-skills-sourced'), 'Delete it now present');
    assert.ok(findById(armedTree, 'delete-note-skills-sourced'), 'Delete warning note present');
    findById(armedTree, 'delete-cancel-skills-sourced')!.click();
    assert.ok(findById(libraryTable() as unknown as FakeNode, 'versions-toggle-skills-sourced'), 'Cancel restores the foot line');

    // Harness tab Off row (where switchLabel is bypassed): moves other-reader/still-present facts into In each tool (?) card.
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 412 });
    findById(itemsTable('skills', 'claude-cli') as unknown as FakeNode, 'open-skills-tab-off')!.click();
    const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.equal(findNode(tabTree, el => el.classList.contains('details-status')), undefined, 'harness tab draws no details-status');
    const sharedCard = textOf(findById(tabTree, 'shared-skills-tab-off-card')!);
    assert.ok(sharedCard.includes('In Central Knot and OpenCode.'), sharedCard);
    assert.ok(sharedCard.includes('OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.'), sharedCard);
  } finally {
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Own copy ▤ opens Pi’s copy in details’ place across equal-bytes redraws and secondary tabs, and Back / Escape restore focus to the originating mark with sticky clearance', async () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit, prevWide = state.wide;
  const origFound = window.centralKnot.skillFoundFile;
  const prevGetById = document.getElementById;
  const prevQuery = document.querySelector;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  let tree: FakeNode;
  const focused: { id: string; preventScroll?: boolean }[] = [];
  const calls: string[] = [];
  window.centralKnot.skillFoundFile = async (key: string, tool?: string, root?: string, file = 'SKILL.md') => {
    calls.push(`${key}:${tool}:${root}:${file}`);
    return {
      files: ['SKILL.md', 'notes.md'],
      directory: `/home/.pi/agent/skills/${key}`,
      text: file === 'notes.md' ? 'Pi extra notes' : 'Pi own SKILL.md',
    };
  };
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const makeA11yHome = (piHash: string, hasSnapshot = true): HomeView => ({
    ...base,
    sync: { ...base.sync, managed: SIX, present: SIX },
    snapshots: hasSnapshot ? [{ harness: 'pi-cli', skills: [{ folder: 'a11y-check', directory: '/home/.pi/agent/skills/a11y-check', realDirectory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' }] }] : [],
    skills: {
      ...base.skills,
      tools: SIX,
      items: [{
        ...makeFact('a11y-check', {
          on: false,
          copies: { 'pi-cli': { ...makeCopy('a11y-check'), hash: piHash, directory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' } },
          plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli'] },
        }),
        folderHashes: { '/home/.pi/agent/skills/a11y-check': piHash },
      }],
      library: { 'a11y-check': { ...makeItem('a11y-check', false), hash: 'h-same' } },
    },
  } as unknown as HomeView);
  try {
    state.wide = false;
    state.home = makeA11yHome('h-same', true);
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 413, outcome: undefined, busy: undefined });
    openKind('skills');
    const redraw = () => {
      tree = libraryTable() as unknown as FakeNode;
      // Attach sticky geometry for Back/Escape clearance verification.
      const scroller = findNode(tree, el => el.classList.contains('scroll')) as (FakeNode & { scrollTop: number; getBoundingClientRect?: () => unknown }) | undefined;
      if (scroller) { scroller.scrollTop = 200; scroller.getBoundingClientRect = () => ({ top: 100, bottom: 500, left: 0, right: 800, width: 800, height: 400 }); }
      const opened = findNode(tree, el => el.classList.contains('ov-opened'));
      const openHead = opened && findNode(opened, el => el.classList.contains('ov-row') && el.classList.contains('open')) as (FakeNode & { getBoundingClientRect?: () => unknown }) | undefined;
      if (openHead) openHead.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 0, right: 800, width: 800, height: 40 });
      const headsBar = opened && findNode(opened, el => el.classList.contains('details-tools-head')) as (FakeNode & { getBoundingClientRect?: () => unknown }) | undefined;
      if (headsBar) headsBar.getBoundingClientRect = () => ({ top: 140, bottom: 168, left: 0, right: 800, width: 800, height: 28 });
      const piMark = findById(tree, 'file-skills-a11y-check-own-pi-cli') as (FakeNode & { getBoundingClientRect?: () => unknown; focus?: (opts?: { preventScroll?: boolean }) => void }) | undefined;
      if (piMark) {
        // Place mark obscured behind the 68px sticky heads (view top 100 + 68 = 168; mark top = 120).
        piMark.getBoundingClientRect = () => ({ top: 120, bottom: 140, left: 200, right: 220, width: 20, height: 20 });
        piMark.focus = (opts?: { preventScroll?: boolean }) => { focused.push({ id: piMark.attrs.id!, preventScroll: opts?.preventScroll }); };
      }
      return tree;
    };
    setRenderer(() => { redraw(); });
    document.getElementById = ((id: string) => findById(tree, id) ?? null) as typeof document.getElementById;
    document.querySelector = ((sel: string) => (sel.includes('.details') ? findNode(tree, el => el.classList.contains('details')) ?? null : null)) as typeof document.querySelector;
    (globalThis as Record<string, unknown>).getComputedStyle = (el: FakeNode) => ({ position: el.classList?.contains('open') || el.classList?.contains('details-tools-head') ? 'sticky' : 'static', scrollMarginTop: '0px' });

    redraw();
    findById(tree!, 'open-skills-a11y-check')!.click();
    const mark = findById(tree!, 'file-skills-a11y-check-own-pi-cli')!;
    assert.ok(mark, 'Own copy ▤ mark renders on Pi’s line');
    assert.equal(mark.attrs.title, 'Open Pi’s own copy of a11y-check');

    // Equal bytes: open Pi's copy -> replaces details in place, survives redraw, switches secondary tab, Back restores focus to mark with sticky clearance.
    mark.click();
    await new Promise(done => setImmediate(done));
    redraw();
    assert.ok(findById(tree!, 'file-details-skills-a11y-check'), 'Back to details present while Pi’s own copy replaces details');
    assert.equal(textOf(findNode(tree!, el => el.classList.contains('file-open-now'))!), 'Pi’s copy');
    assert.equal(textOf(findNode(tree!, el => el.tag === 'pre')!), 'Pi own SKILL.md');
    assert.equal(calls.at(-1), 'a11y-check:pi-cli:~/.pi/agent/skills:SKILL.md');

    // Switch to secondary tab and redraw.
    const notesTab = findAll(tree!, el => el.classList.contains('file-tab')).find(el => textOf(el) === 'notes.md')!;
    notesTab.click();
    await new Promise(done => setImmediate(done));
    redraw();
    assert.equal(textOf(findNode(tree!, el => el.tag === 'pre')!), 'Pi extra notes');
    assert.equal(calls.at(-1), 'a11y-check:pi-cli:~/.pi/agent/skills:notes.md');

    // Back to details restores focus to originating mark with sticky clearance.
    focused.length = 0;
    findById(tree!, 'file-details-skills-a11y-check')!.click();
    assert.deepEqual(focused, [{ id: 'file-skills-a11y-check-own-pi-cli', preventScroll: true }]);
    const scrollerAfterBack = findNode(tree!, el => el.classList.contains('scroll')) as unknown as { scrollTop: number };
    assert.ok(scrollerAfterBack.scrollTop < 200, `Back scrolled obscured mark clear of sticky heads (${scrollerAfterBack.scrollTop})`);

    // Differing bytes through Escape also restores focus to originating mark with sticky clearance.
    state.home = makeA11yHome('h-diff', true);
    redraw();
    findById(tree!, 'file-skills-a11y-check-own-pi-cli')!.click();
    await new Promise(done => setImmediate(done));
    redraw();
    assert.equal(textOf(findNode(tree!, el => el.classList.contains('file-open-now'))!), 'Pi’s copy');
    focused.length = 0;
    dispatch('keydown', { key: 'Escape' });
    assert.deepEqual(focused, [{ id: 'file-skills-a11y-check-own-pi-cli', preventScroll: true }]);

    // Known copy failing IPC read renders 'Its file couldn’t be read.' cleanly instead of hanging.
    window.centralKnot.skillFoundFile = (async () => null) as typeof window.centralKnot.skillFoundFile;
    findById(tree!, 'file-skills-a11y-check-own-pi-cli')!.click();
    await new Promise(done => setImmediate(done));
    redraw();
    assert.ok(textOf(tree!).includes('Its file couldn’t be read.'), 'failed pinned own-copy read shows readable fallback');
    findById(tree!, 'file-details-skills-a11y-check')!.click();

    // Files view (`inFiles`) omits Own copy ▤ mark (Files view shows copies directly and has no openedPart reader).
    openFiles('a11y-check', false);
    const filesTree = skillsBrowser(() => ({ where: [], contents: [] }), () => {}) as unknown as FakeNode;
    assert.equal(findById(filesTree, 'file-skills-a11y-check-own-pi-cli'), undefined, 'Files view omits dead Own copy ▤ mark');
    assert.ok(findById(filesTree, 'line-info-skills-a11y-check-pi-cli'), 'Files view still keeps Own copy (?) card');
    backFromFiles();

    // Unresolvable copy (no Pi snapshot): draws no file mark, keeps Own copy (?) text/card.
    state.home = makeA11yHome('h-diff', false);
    redraw();
    assert.equal(findById(tree!, 'file-skills-a11y-check-own-pi-cli'), undefined, 'unresolvable own copy draws no mark');
    assert.ok(findById(tree!, 'line-info-skills-a11y-check-pi-cli'), 'Own copy (?) card remains');
  } finally {
    setRenderer(() => {});
    window.centralKnot.skillFoundFile = origFound;
    document.getElementById = prevGetById;
    document.querySelector = prevQuery;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit; state.wide = prevWide;
  }
});

test('clicking the pinned head file mark on a scrolled copies-differ row scrolls upward to reveal the standalone reader, while a closed-row file click stays put', async () => {
  await withReleaseHelper(async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevQuery = document.querySelector;
    const prevWide = state.wide;
    const frames: (() => void)[] = [];
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '8px', position: 'sticky' });
    const wire = (node: FakeNode) => {
      const kids = node.children.filter((c): c is FakeNode => typeof c === 'object');
      kids.forEach((c, i) => { (c as FakeNode & { nextElementSibling?: FakeNode | null }).nextElementSibling = kids[i + 1] ?? null; wire(c); });
    };
    const clash = makeFact('clash', {
      on: false,
      copies: { 'claude-cli': makeCopy('clash', 'a'), 'copilot-cli': makeCopy('clash', 'b') },
      takeInAnswers: { click: { wait: 'choice' }, rule: { wait: 'choice' } },
    });
    const clashId = 'skills-clash';
    const geom = { listTop: 100, listH: 360, rowNatTop: 40, rowH: 40, underH: 220, savedScroll: 420 };
    let tree: FakeNode;
    const applyGeometry = (scrollTop: number) => {
      wire(tree);
      const list = tree.querySelector('.scroll')!;
      list.scrollTop = scrollTop;
      list.rect = { top: geom.listTop, bottom: geom.listTop + geom.listH, height: geom.listH };
      const row = tree.querySelector(`.ov-row[data-key="${clashId}"]`) as (FakeNode & { nextElementSibling?: FakeNode | null }) | null;
      if (!row) return;
      const natY = geom.listTop + geom.rowNatTop - scrollTop;
      const opened = row.parent?.classList.contains('ov-opened') ? row.parent : null;
      row.rect = opened
        ? { top: Math.max(geom.listTop, natY), bottom: Math.max(geom.listTop, natY) + geom.rowH, height: geom.rowH }
        : { top: natY, bottom: natY + geom.rowH, height: geom.rowH };
      const under = row.nextElementSibling;
      if (under) under.rect = { top: natY + geom.rowH, bottom: natY + geom.rowH + geom.underH, height: geom.underH };
      if (opened) opened.rect = { top: natY, bottom: natY + geom.rowH + (under ? geom.underH : 0), height: geom.rowH + (under ? geom.underH : 0) };
    };
    try {
      state.wide = false;
      releaseHelper({ skills: [clash] });
      for (const snap of state.home!.snapshots) {
        if (snap.harness === 'claude-cli' || snap.harness === 'copilot-cli') {
          const dir = `/home/.${snap.harness.split('-')[0]}/skills/clash`;
          snap.skills = [{ folder: 'clash', directory: dir, realDirectory: dir, rootLabel: `~/.${snap.harness.split('-')[0]}/skills` } as typeof snap.skills[number]];
        }
      }
      Object.assign(state, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 1025, outcome: undefined, busy: undefined });
      openKind('all');
      setRenderer(() => { tree = libraryTable() as unknown as FakeNode; applyGeometry(geom.savedScroll); });
      document.querySelector = ((sel: string) => tree.querySelector(sel)) as typeof document.querySelector;
      tree = libraryTable() as unknown as FakeNode;
      applyGeometry(0);

      // 1. Open the differing row, open a copy inside the question, scroll deeply so the head pins, then click the head's file mark.
      findById(tree, `open-${clashId}`)!.click();
      assert.ok(tree.querySelector('.ov-opened > .details-differs'), 'copies-differ row opens inline inside .ov-opened');
      frames.length = 0;
      findById(tree, `file-${clashId}-card-claude-cli`)!.click();
      await new Promise(done => setImmediate(done));
      frames.length = 0;
      assert.ok(tree.querySelector('.details-differs .file-open-box'), 'card file mark opens the copy inside the question');

      geom.rowNatTop = 40;
      geom.savedScroll = 420;
      applyGeometry(420);
      findById(tree, `file-${clashId}`)!.click();
      await new Promise(done => setImmediate(done));
      for (const fn of frames.splice(0)) fn();
      assert.equal(tree.querySelector('.details-differs'), null, 'head file mark closes the copy question');
      assert.ok(tree.querySelector('.details-file-only'), 'head file mark opens the standalone reader');
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 32, 'pinned head file mark on scrolled copies-differ row scrolls upward to row natural top minus scroll-margin');

      // 2. Close the standalone file, scroll deeply again, and click the closed row's file mark: must not scroll upward.
      findById(tree, `file-${clashId}`)!.click();
      frames.length = 0;
      geom.rowNatTop = 40;
      geom.savedScroll = 420;
      applyGeometry(420);
      findById(tree, `file-${clashId}`)!.click();
      await new Promise(done => setImmediate(done));
      for (const fn of frames.splice(0)) fn();
      assert.ok(tree.querySelector('.details-file-only'), 'closed row opens standalone file');
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 420, 'closed-row file click keeps never scrolling upward');

      // 3. Wide window (docked): a copies-differ row still opens inline, so its pinned head file mark scrolls upward and clamps at 0.
      findById(tree, `file-${clashId}`)!.click();
      frames.length = 0;
      state.wide = true;
      tree = libraryTable() as unknown as FakeNode;
      applyGeometry(0);
      findById(tree, `open-${clashId}`)!.click();
      frames.length = 0;
      findById(tree, `file-${clashId}-card-claude-cli`)!.click();
      await new Promise(done => setImmediate(done));
      frames.length = 0;
      geom.rowNatTop = 0;
      geom.savedScroll = 420;
      applyGeometry(420);
      findById(tree, `file-${clashId}`)!.click();
      await new Promise(done => setImmediate(done));
      for (const fn of frames.splice(0)) fn();
      assert.equal(tree.querySelector('.scroll')!.scrollTop, 0, 'wide copies-differ pinned head file mark scrolls upward and clamps at 0');
    } finally {
      setRenderer(() => {});
      state.wide = prevWide;
      document.querySelector = prevQuery;
      globalThis.requestAnimationFrame = prevRaf;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    }
  });
});

test('Take-apart switch on Claude Code line in Library & Claude tab (not Copilot tab): Off opens question with Cancel/Escape refocus, Take apart calls main, cards explain it, and result/Undo + tab-disappearance fallback work', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    const detailKey = '/listed-mkt\u0000listed-kit';
    const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true,
      skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
      commands: [named('cut', 'commands/cut.md')],
      agents: [],
      instructions: [],
      onlyInstructions: false,
      hooks: [hook('PreToolUse'), hook('Stop')],
      hooksByTool: { 'claude-cli': [hook('PreToolUse'), hook('Stop')] },
      mcpServers: [],
      mcpUsesPluginRoot: false,
      lspServers: [],
      bin: false,
      version: '1.0.0',
      offeredItems: [
        { kind: 'skill', path: 'skills/listed-a', key: 'listed-a', name: 'listed-a' },
        { kind: 'skill', path: 'skills/listed-b', key: 'listed-b', name: 'listed-b' },
      ],
      installed: {
        'claude-cli': {
          skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
          commands: [named('cut', 'commands/cut.md')],
          agents: [],
          instructions: [],
          hooks: [hook('PreToolUse'), hook('Stop')],
          mcpServers: [],
          lspServers: [],
          version: '1.0.0',
        },
      },
    };
    const prevDetail = nextPluginDetail;
    const prevTurn = nextTurnPlugin;
    const prevUndo = nextUndoPluginTurn;
    nextPluginDetail = async () => detail;
    market.details.set(detailKey, { reading: false, value: detail });
    const listedEntry = listedMarketView.marketplaces.find(m => m.source === '/listed-mkt')!;
    listedEntry.states['listed-kit']!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/listed-kit', version: '1.0.0' };
    await loadPlugins(false, app.home!.readId);
    market.details.set(detailKey, { reading: false, value: detail });
    const prevReadId = app.home!.readId;
    const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
    try {
      // 1. On Copilot CLI's tab: Claude Code's line offers Take apart switch at line-…-claude-cli too (W23-4 cross-tab Take apart).
      Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: 700, outcome: undefined });
      press(findById(drawTab('skills', 'copilot-cli'), `open-${key}`));
      const copTab = drawTab('skills', 'copilot-cli');
      assert.equal(findById(copTab, `line-${key}-claude-cli`)?.attrs.role, 'switch', 'Copilot CLI tab offers take-apart switch on Claude Code line');

      // 2. On Library: Claude Code's line draws On switch at line-…-claude-cli and Whole plugin box at line-all-…-claude-cli.
      Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 701, outcome: undefined });
      openKind('skills');
      let lib = drawLib();
      press(findById(lib, `open-${key}`));
      lib = drawLib();
      const sw = findById(lib, `line-${key}-claude-cli`);
      const box = findById(lib, `line-all-${key}-claude-cli`);
      assert.ok(sw, 'take-apart switch drawn at line-…-claude-cli');
      assert.deepEqual([sw.attrs.role, sw.attrs['aria-checked']], ['switch', 'true']);
      assert.equal(box?.attrs['aria-haspopup'], 'dialog', 'review moved to line-all-…-claude-cli (no duplicate id)');
      // In each tool (?) card explains Claude Code's take-apart switch.
      const card = findAll(findById(lib, `shared-${key}-card`)!, el => el.classList.contains('info-line')).map(textOf).join('\n');
      assert.match(card, /This skill, in Claude Code:.*uninstalls listed-kit there and puts the parts Claude Code can load separately back with their own switches\./);

      // 3. Clicking Off opens the question with zero calls to main; Cancel and Escape close it cleanly.
      turnCalls.length = 0;
      setRenderer(() => { lib = drawLib(); });
      press(sw);
      await settled();
      lib = drawLib();
      assert.equal(turnCalls.length, 0, 'opening question makes no turnPlugin call');
      const ask = findNode(lib, el => el.classList.contains('uninstall-ask'));
      assert.ok(ask, 'confirmation question rendered under line');
      assert.match(textOf(ask), /Claude Code loads listed-kit whole\. To turn listed-a off alone, Central Knot uninstalls listed-kit there and puts back listed-b/);
      assert.match(textOf(ask), /listed-kit’s 2 hooks and 1 command stop\./);
      const cancelBtn = findById(lib, `take-apart-${key}-claude-cli-cancel`)!;
      assert.ok(cancelBtn, 'Cancel button uses take-apart-…-cancel id');
      press(cancelBtn);
      lib = drawLib();
      assert.equal(findNode(lib, el => el.classList.contains('uninstall-ask')), undefined, 'Cancel closes question');
      assert.equal(turnCalls.length, 0, 'Cancel makes no main call');

      // Re-open and close with Escape.
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      const askEsc = findNode(lib, el => el.classList.contains('uninstall-ask'))!;
      let stoppedProp = false;
      (askEsc as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.({ key: 'Escape', stopPropagation: () => { stoppedProp = true; } });
      lib = drawLib();
      assert.equal(stoppedProp, true, 'Escape stops propagation');
      assert.equal(findNode(lib, el => el.classList.contains('uninstall-ask')), undefined, 'Escape closes question');
      assert.equal(turnCalls.length, 0, 'Escape makes no main call');

      // 4. Confirm sends turnPlugin(..., 'take-apart', 'claude-cli', home, { kind: 'skill', key: 'listed-a' }) and formats result & Undo words.
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      const confirmBtn = findById(lib, `take-apart-${key}-claude-cli-confirm`)!;
      assert.ok(confirmBtn, 'Confirm button uses take-apart-…-confirm id');
      const opBase = { source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'claude-cli' as HarnessId };
      nextTurnPlugin = async () => ({
        done: [
          { ...opBase, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } },
          { ...opBase, action: 'install-items', part: { kind: 'skill', name: 'listed-b' }, report: { tool: 'claude-cli', outcome: 'installed', message: 'Put listed-b.', runs: [], changed: true } },
        ],
        before: { id: 'id-listed', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', on: true, except: [] },
        back: [
          { ...opBase, action: 'items-back', alone: true, writeIn: 'claude-cli', tools: ['claude-cli'], items: [] },
          { ...opBase, action: 'install' },
        ],
      });
      nextRefresh = async () => app.home!;
      const outcomeNow = () => app.outcome as Outcome | undefined;
      press(confirmBtn);
      for (let round = 0; round < 10 && !outcomeNow()?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
      assert.deepEqual(turnCalls[0], ['/listed-mkt', 'listed-kit', 'take-apart', 'claude-cli', app.home!.home, { kind: 'skill', key: 'listed-a' }, {
        placed: ['skill:listed-b'], ownSettings: false, installedVersion: '1.0.0', offeredVersion: '1.0.0', copy: 'same',
        hooks: 2, hooksUnread: false, commands: 1, lspServers: [], outputStyles: [], stoppedParts: [],
      }]);
      assert.match(outcomeNow()?.text ?? '', /^listed-kit taken apart in Claude Code: listed-b placed; listed-a is off\. listed-kit’s 2 hooks and 1 command stopped\./);
      const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' };
      app.outcome = undefined;
      const lineRes = resultOn('claude-cli', { kind: 'skill', name: 'listed-a' }, target);
      assert.match(lineRes?.lineWords ?? '', /^Taken apart: listed-b placed; listed-a is off\. listed-kit’s 2 hooks and 1 command stopped\./);

      // 5. Undo formats "Undone: listed-kit is installed in Claude Code again, whole." when version is unchanged / wasVersion absent.
      nextUndoPluginTurn = async () => ({
        done: [
          { ...opBase, action: 'items-back', alone: true, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Items back.', runs: [], changed: true } },
          { ...opBase, action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true, version: '1.0.0' } },
        ],
      });
      lineRes!.undo!();
      for (let round = 0; round < 10 && !outcomeNow()?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
      assert.match(outcomeNow()?.text ?? '', /^Undone: listed-kit is installed in Claude Code again, whole\.$/);
      app.outcome = undefined;
      retire('listed-kit');

      // 6. On Claude Code's Skills tab: take-apart switch offered; when the target row disappears after take-apart, Undo stays in the tab header.
      Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 702, outcome: undefined });
      market.details.set(detailKey, { reading: false, value: detail });
      let claudeTab = drawTab('skills', 'claude-cli');
      press(findById(claudeTab, `open-${key}`));
      claudeTab = drawTab('skills', 'claude-cli');
      assert.equal(findById(claudeTab, `line-${key}-claude-cli`)?.attrs.role, 'switch', 'Claude Code Skills tab offers take-apart switch');
      setRenderer(() => { claudeTab = drawTab('skills', 'claude-cli'); });
      press(findById(claudeTab, `line-${key}-claude-cli`));
      await settled();
      claudeTab = drawTab('skills', 'claude-cli');
      nextRefresh = async () => ({ ...app.home!, readId: prevReadId + 5, pluginItems: app.home!.pluginItems!.filter(p => !(p.plugin === 'listed-kit' && p.tool === 'claude-cli')) });
      press(findById(claudeTab, `take-apart-${key}-claude-cli-confirm`));
      for (let round = 0; round < 10 && !outcomeNow()?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
      assert.deepEqual([outcomeNow()?.page, outcomeNow()?.tool, outcomeNow()?.tab, outcomeNow()?.act?.label], ['harnesses', 'claude-cli', 'skills', 'Undo'], 'tab disappearance keeps Undo in Claude Code Skills tab header');
      retire('listed-kit');
    } finally {
      setRenderer(() => {});
      market.asking = undefined;
      market.details.delete(detailKey);
      nextPluginDetail = prevDetail;
      nextTurnPlugin = prevTurn;
      nextUndoPluginTurn = prevUndo;
    }
  });
});

test('Take-apart requires a fresh ownership read, never seeds stale personal names, reopens on changed consequences, avoids duplicate stop text, and keeps the Off-row plugin tag when expanded', async () => {
  await wholePluginTab(async () => {
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    const detailKey = '/listed-mkt\u0000listed-kit';
    const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true,
      skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
      commands: [named('cut', 'commands/cut.md')],
      agents: [],
      instructions: [],
      onlyInstructions: false,
      hooks: [hook('PreToolUse'), hook('Stop')],
      hooksByTool: { 'claude-cli': [hook('PreToolUse'), hook('Stop')] },
      mcpServers: [],
      mcpUsesPluginRoot: false,
      lspServers: [],
      bin: false,
      version: '1.0.0',
      offeredItems: [
        { kind: 'skill', path: 'skills/listed-a', key: 'listed-a', name: 'listed-a' },
        { kind: 'skill', path: 'skills/listed-b', key: 'listed-b', name: 'listed-b' },
      ],
      installed: {
        'claude-cli': {
          skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
          commands: [named('cut', 'commands/cut.md')],
          agents: [],
          instructions: [],
          hooks: [hook('PreToolUse'), hook('Stop')],
          mcpServers: [],
          lspServers: [],
          version: '1.0.0',
        },
      },
    };
    const prevDetail = nextPluginDetail, prevTurn = nextTurnPlugin, prevLook = window.centralKnot.look;
    const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
    nextPluginDetail = async () => detail;
    const listedEntry = listedMarketView.marketplaces.find(m => m.source === '/listed-mkt')!;
    listedEntry.states['listed-kit']!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/listed-kit', version: '1.0.0' };
    await loadPlugins(false, app.home!.readId);
    market.details.set(detailKey, { reading: false, value: detail });
    try {
      Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 710, outcome: undefined });
      openKind('skills');
      let lib = drawLib();
      press(findById(lib, `open-${key}`));
      lib = drawLib();
      setRenderer(() => { lib = drawLib(); });

      // 1. Failed fresh ownership read (look rejects) MUST keep Take apart disabled and NOT fall back to old home.
      (window.centralKnot as { look: unknown }).look = async () => { throw new Error('look failed'); };
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      const disabledConfirm = findById(lib, `take-apart-${key}-claude-cli-confirm`);
      assert.equal(disabledConfirm?.hasAttribute('disabled'), true, 'Take apart stays disabled when fresh ownership look() fails');
      press(findById(lib, `take-apart-${key}-claude-cli-cancel`));
      lib = drawLib();

      // 2. When fresh look() succeeds and shows personal copy gone (even if old home had it), stale personal name is NOT seeded.
      const prevItems = app.home!.skills.items;
      const freshHomeClean = { ...app.home!, skills: { ...app.home!.skills, items: [...prevItems] } };
      app.home = {
        ...app.home!,
        skills: {
          ...app.home!.skills,
          items: [...prevItems, makeFact('listed-b', { on: false, copies: { 'claude-cli': makeCopy('listed-b', 'mine') } })],
        },
      };
      // Also make a second eligible skill so the row's switch is offered on the stale home while listed-b looks personal on the stale home.
      const twoSiblingDetail: PluginDetail = {
        ...detail,
        skills: [...detail.skills, named('listed-c', 'skills/listed-c')],
        offeredItems: [...detail.offeredItems!, { kind: 'skill', path: 'skills/listed-c', key: 'listed-c', name: 'listed-c' }],
        installed: { 'claude-cli': { ...detail.installed!['claude-cli']!, skills: [...detail.installed!['claude-cli']!.skills, named('listed-c', 'skills/listed-c')] } },
      };
      nextPluginDetail = async () => twoSiblingDetail;
      market.details.set(detailKey, { reading: false, value: twoSiblingDetail });
      (window.centralKnot as { look: unknown }).look = async () => freshHomeClean;
      lib = drawLib();
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      const askClean = textOf(findNode(lib, el => el.classList.contains('uninstall-ask'))!);
      assert.equal(askClean.includes('Your own listed-b'), false, `fresh ownership read must not seed stale personal names: ${askClean}`);
      assert.match(askClean, /puts back listed-b and listed-c/);

      // 3. Returning { changed: true } from turnPlugin refreshes and reopens the question with the Changed notice.
      nextTurnPlugin = async () => ({ stopped: 'What taking listed-kit apart would do changed since this was read, so nothing was changed.', changed: true, done: [] });
      nextRefresh = async () => freshHomeClean;
      press(findById(lib, `take-apart-${key}-claude-cli-confirm`));
      for (let round = 0; round < 12; round++) await settled();
      lib = drawLib();
      const reopened = findNode(lib, el => el.classList.contains('uninstall-ask'));
      assert.ok(reopened, 'changed refusal reopens the confirmation question');
      assert.match(textOf(reopened), /Changed since this was read; nothing was written\./);
      press(findById(lib, `take-apart-${key}-claude-cli-cancel`));
      lib = drawLib();

      // 4. Stopped placement carrying same message in both result.stopped and failed install-items step prints it ONCE, and result names plugin instead of dangling "Its".
      const opBase = { source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'claude-cli' as HarnessId };
      nextTurnPlugin = async () => ({
        stopped: 'The home on screen is not the one open.',
        done: [
          { ...opBase, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } },
          { ...opBase, action: 'install-items', part: { kind: 'skill', name: 'listed-b' }, report: { tool: 'claude-cli', outcome: 'failed', message: 'The home on screen is not the one open.', runs: [], changed: false } },
        ],
        before: { id: 'id-listed', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', on: true, except: [] },
        back: [{ ...opBase, action: 'install' }],
      });
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      press(findById(lib, `take-apart-${key}-claude-cli-confirm`));
      const outcomeNow = () => app.outcome as Outcome | undefined;
      for (let round = 0; round < 10 && !outcomeNow()?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
      const outcomeText = outcomeNow()?.text ?? '';
      assert.equal((outcomeText.match(/The home on screen is not the one open/g) ?? []).length, 1, `header stop text must appear once, got: ${outcomeText}`);
      app.outcome = undefined;
      const resLine = resultOn('claude-cli', { kind: 'skill', name: 'listed-a' }, { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' });
      const resText = resLine?.lineWords ?? '';
      assert.equal((resText.match(/The home on screen is not the one open/g) ?? []).length, 1, `stop text must appear once, got: ${resText}`);
      assert.match(resText, /listed-kit’s 2 hooks and 1 command stopped\./, `result names plugin explicitly: ${resText}`);
      assert.equal(/\bIts /.test(resText), false, `no dangling "Its " in result: ${resText}`);
      retire('listed-kit');

      // 5. Expanded Off row whose plugin is back on in Claude Code keeps "on in Claude Code only, through its plugin" visible.
      app.home = {
        ...freshHomeClean,
        skills: {
          ...freshHomeClean.skills,
          items: [makeFact('off-via-plugin', { on: false, plugin: { 'claude-cli': { plugin: 'listed-kit', marketplace: 'listed-mkt', source: '/listed-mkt' } }, fromSource: { link: 'plugin:listed-kit@listed-mkt' } })],
          library: { 'off-via-plugin': makeItem('off-via-plugin', false) },
        },
        pluginItems: [],
      };
      lib = drawLib();
      press(findById(lib, 'open-skills-off-via-plugin'));
      lib = drawLib();
      const offRow = findAll(lib, el => el.attrs['data-key'] === 'skills-off-via-plugin')[0]!;
      const offTag = findNode(offRow, el => el.classList.contains('row-tag') && !el.classList.contains('row-tag-source'));
      assert.equal(textOf(offTag), 'on in Claude Code only, through its plugin', 'expanded Off row keeps through-its-plugin qualification visible');
    } finally {
      setRenderer(() => {});
      market.asking = undefined;
      market.details.delete(detailKey);
      nextPluginDetail = prevDetail;
      nextTurnPlugin = prevTurn;
      (window.centralKnot as { look: unknown }).look = prevLook;
    }
  });
});

test('Take-apart drift refresh stays read-only, gates confirmation on unreadable target skills, names placed/stopped/unread-hook tails, and pairs the result icon with its text', async () => {
  await wholePluginTab(async () => {
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    const detailKey = '/listed-mkt\u0000listed-kit';
    const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true,
      skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
      commands: [named('cut', 'commands/cut.md')],
      agents: [named('listed-agent', 'agents/listed-agent.md')],
      instructions: [],
      onlyInstructions: false,
      hooks: [hook('PreToolUse')],
      hooksByTool: { 'claude-cli': [hook('PreToolUse')] },
      mcpServers: [{ name: 'local-helper', runs: 'node', entry: '{}' }],
      mcpUsesPluginRoot: true,
      lspServers: [],
      bin: false,
      version: '1.0.0',
      offeredItems: [
        { kind: 'skill', path: 'skills/listed-a', key: 'listed-a', name: 'listed-a' },
        { kind: 'skill', path: 'skills/listed-b', key: 'listed-b', name: 'listed-b' },
        { kind: 'agent', path: 'agents/listed-agent.md', key: 'listed-agent', name: 'listed-agent' },
        { kind: 'mcp', path: 'mcp/local-helper', key: 'local-helper', name: 'local-helper', leftOut: true },
      ],
      installed: {
        'claude-cli': {
          skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
          commands: [named('cut', 'commands/cut.md')],
          agents: [named('listed-agent', 'agents/listed-agent.md')],
          instructions: [],
          hooks: [],
          hooksUnread: ['hooks/hooks.json'],
          mcpServers: [{ name: 'local-helper', runs: 'node', entry: '{}' }],
          lspServers: [],
          version: '1.0.0',
        },
      },
    };
    const prevDetail = nextPluginDetail, prevTurn = nextTurnPlugin, prevPlugins = nextPlugins, prevRefresh = nextRefresh, prevLook = window.centralKnot.look;
    const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
    const detailLocals: (boolean | undefined)[] = [];
    nextPluginDetail = async (_s, _p, local) => { detailLocals.push(local); return detail; };
    const listedEntry = listedMarketView.marketplaces.find(m => m.source === '/listed-mkt')!;
    listedEntry.states['listed-kit']!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/listed-kit', version: '1.0.0' };
    await loadPlugins(false, app.home!.readId);
    market.details.set(detailKey, { reading: false, value: detail });
    try {
      Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 715, outcome: undefined });
      openKind('skills');
      let lib = drawLib();
      press(findById(lib, `open-${key}`));
      lib = drawLib();
      setRenderer(() => { lib = drawLib(); });

      // 1. Target skills unreadable (unread / stopped gate / target unseen) MUST disable confirm even when an agent sibling is readable.
      const baseHome = app.home!;
      for (const [label, brokenHome] of [
        ['skills unread includes claude-cli', { ...baseHome, skills: { ...baseHome.skills, unread: ['claude-cli' as HarnessId] } }],
        ['skills gate stopped', { ...baseHome, skills: { ...baseHome.skills, gate: { state: 'stopped' as const, reason: 'skills.json unreadable' } } }],
        ['target skill unseen in claude-cli', { ...baseHome, skills: { ...baseHome.skills, items: [...baseHome.skills.items, { ...makeFact('listed-a'), unseen: { 'claude-cli': 'Folder unreadable.' } }] } }],
      ] as const) {
        (window.centralKnot as { look: unknown }).look = async () => brokenHome;
        press(findById(lib, `line-${key}-claude-cli`));
        await settled();
        lib = drawLib();
        assert.equal(findById(lib, `take-apart-${key}-claude-cli-confirm`)?.hasAttribute('disabled'), true, `confirm stays disabled when ${label} despite readable agent sibling`);
        press(findById(lib, `take-apart-${key}-claude-cli-cancel`));
        lib = drawLib();
      }

      // 2. Drift refusal ({ changed: true }) uses read-only look() and local plugins(..., true) — NEVER calls refresh() or writable plugins().
      let refreshCalls = 0, lookCalls = 0;
      const pluginsCalls: (boolean | undefined)[] = [];
      nextRefresh = async () => { refreshCalls++; return baseHome; };
      nextPlugins = async (_fresh, _readId, local) => { pluginsCalls.push(local); return pluginsView; };
      (window.centralKnot as { look: unknown }).look = async () => { lookCalls++; return { ...baseHome, readId: (baseHome.readId ?? 0) + 1 }; };
      nextTurnPlugin = async () => ({ stopped: 'What taking listed-kit apart would do changed since this was read, so nothing was changed.', changed: true, done: [] });
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      refreshCalls = 0; lookCalls = 0; pluginsCalls.length = 0; detailLocals.length = 0;
      press(findById(lib, `take-apart-${key}-claude-cli-confirm`));
      for (let round = 0; round < 12; round++) await settled();
      lib = drawLib();
      assert.equal(refreshCalls, 0, 'drift branch must never call api().refresh() (sync pass)');
      assert.ok(lookCalls >= 1, 'drift branch reads home via read-only api().look()');
      assert.ok(pluginsCalls.length >= 1 && pluginsCalls.every(local => local === true), `drift branch must call read-only plugins(..., true), got ${JSON.stringify(pluginsCalls)}`);
      assert.ok(detailLocals.includes(true), `drift reopen refreshes detail read-only, got ${JSON.stringify(detailLocals)}`);
      assert.match(textOf(findNode(lib, el => el.classList.contains('uninstall-ask'))!), /Changed since this was read; nothing was written\./);
      press(findById(lib, `take-apart-${key}-claude-cli-cancel`));
      lib = drawLib();

      // 3. Successful take-apart result says "placed", includes aim.confirm.stoppedParts (local-helper) and hooksUnread, and pairs icon + text inside .details-tool-result-lead.
      const opBase = { source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'claude-cli' as HarnessId };
      nextRefresh = async () => baseHome;
      nextPlugins = async () => pluginsView;
      nextTurnPlugin = async () => ({
        done: [
          { ...opBase, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } },
          { ...opBase, action: 'install-items', part: { kind: 'skill', name: 'listed-b' }, report: { tool: 'claude-cli', outcome: 'installed', message: 'Put listed-b.', runs: [], changed: true } },
          { ...opBase, action: 'install-items', part: { kind: 'agent', name: 'listed-agent' }, report: { tool: 'claude-cli', outcome: 'installed', message: 'Put listed-agent.', runs: [], changed: true } },
        ],
        before: { id: 'id-listed', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', on: true, except: [] },
        back: [{ ...opBase, action: 'install' }],
      });
      press(findById(lib, `line-${key}-claude-cli`));
      await settled();
      lib = drawLib();
      press(findById(lib, `take-apart-${key}-claude-cli-confirm`));
      const outcomeNow = () => app.outcome as Outcome | undefined;
      for (let round = 0; round < 10 && !outcomeNow()?.plugins?.includes('listed-kit@/listed-mkt'); round++) await settled();
      const headerText = outcomeNow()?.text ?? '';
      assert.match(headerText, /^listed-kit taken apart in Claude Code: listed-b and listed-agent placed; listed-a is off\./, `header uses "placed": ${headerText}`);
      assert.match(headerText, /listed-kit’s hooks couldn’t be read, so any hooks it had stopped too\./, `header includes unread hooks: ${headerText}`);
      assert.match(headerText, /local-helper stopped too\./, `header includes stoppedParts (local-helper): ${headerText}`);
      app.outcome = undefined;
      const lineRes = resultOn('claude-cli', { kind: 'skill', name: 'listed-a' }, { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' });
      const resText = lineRes?.lineWords ?? '';
      assert.match(resText, /^Taken apart: listed-b and listed-agent placed; listed-a is off\./, `result uses "placed": ${resText}`);
      assert.equal(resText.includes('put back alone'), false, `result avoids "put back alone": ${resText}`);
      assert.match(resText, /listed-kit’s hooks couldn’t be read, so any hooks it had stopped too\./, `result includes unread hooks: ${resText}`);
      assert.match(resText, /local-helper stopped too\./, `result includes stoppedParts (local-helper): ${resText}`);
      lib = drawLib();
      const resultNode = findNode(lib, el => el.classList.contains('details-tool-result'));
      const leadNode = resultNode ? findNode(resultNode, el => el.classList.contains('details-tool-result-lead')) : undefined;
      assert.ok(leadNode, 'result pairs icon and text inside .details-tool-result-lead');
      assert.ok(leadNode && findNode(leadNode, el => el.tag === 'svg'), '.details-tool-result-lead holds the icon');
      assert.ok(leadNode && findNode(leadNode, el => el.classList.contains('details-tool-result-text')), '.details-tool-result-lead holds .details-tool-result-text');
      retire('listed-kit');
    } finally {
      setRenderer(() => {});
      market.asking = undefined;
      market.details.delete(detailKey);
      nextPluginDetail = prevDetail;
      nextTurnPlugin = prevTurn;
      nextPlugins = prevPlugins;
      nextRefresh = prevRefresh;
      (window.centralKnot as { look: unknown }).look = prevLook;
    }
  });
});

test('entering an inline own-copy reader focuses Back to details without stealing focus on secondary tab switches', async () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit, prevWide = state.wide;
  const origFound = window.centralKnot.skillFoundFile;
  const prevGetById = document.getElementById;
  const prevQuery = document.querySelector;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  let tree: FakeNode;
  const focused: { id: string; preventScroll?: boolean }[] = [];
  window.centralKnot.skillFoundFile = async (key: string, _tool?: string, _root?: string, file = 'SKILL.md') => ({
    files: ['SKILL.md', 'notes.md'],
    directory: `/home/.pi/agent/skills/${key}`,
    text: file === 'notes.md' ? 'Pi notes body' : 'Pi SKILL body',
  });
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  try {
    state.wide = false;
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      snapshots: [{ harness: 'pi-cli', skills: [{ folder: 'a11y-check', directory: '/home/.pi/agent/skills/a11y-check', realDirectory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' }] }],
      skills: {
        ...base.skills,
        tools: SIX,
        items: [{
          ...makeFact('a11y-check', {
            on: false,
            copies: { 'pi-cli': { ...makeCopy('a11y-check'), hash: 'h-pi-diff', directory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' } },
            plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli'] },
          }),
          folderHashes: { '/home/.pi/agent/skills/a11y-check': 'h-pi-diff' },
        }],
        library: { 'a11y-check': { ...makeItem('a11y-check', false), hash: 'h-stored' } },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 420, outcome: undefined, busy: undefined });
    openKind('skills');
    const attach = (node: FakeNode) => {
      const scroller = findNode(node, el => el.classList.contains('scroll')) as (FakeNode & { scrollTop: number; getBoundingClientRect?: () => unknown }) | undefined;
      if (scroller) { scroller.scrollTop = 180; scroller.getBoundingClientRect = () => ({ top: 100, bottom: 500, left: 0, right: 800, width: 800, height: 400 }); }
      for (const id of ['file-details-skills-a11y-check', 'file-skills-a11y-check-own-pi-cli']) {
        const el = findById(node, id) as (FakeNode & { getBoundingClientRect?: () => unknown; focus?: (opts?: { preventScroll?: boolean }) => void }) | undefined;
        if (el) {
          el.getBoundingClientRect = () => ({ top: 120, bottom: 140, left: 100, right: 220, width: 120, height: 20 });
          el.focus = (opts?: { preventScroll?: boolean }) => { focused.push({ id, preventScroll: opts?.preventScroll }); };
        }
      }
      return node;
    };
    const redraw = () => { tree = attach(libraryTable() as unknown as FakeNode); return tree; };
    setRenderer(() => { redraw(); });
    document.getElementById = ((id: string) => findById(tree, id) ?? null) as typeof document.getElementById;
    document.querySelector = ((sel: string) => (sel.includes('.details') ? findNode(tree, el => el.classList.contains('details')) ?? null : null)) as typeof document.querySelector;
    (globalThis as Record<string, unknown>).getComputedStyle = (el: FakeNode) => ({ position: el.classList?.contains('open') || el.classList?.contains('details-tools-head') ? 'sticky' : 'static', scrollMarginTop: '0px' });

    redraw();
    findById(tree!, 'open-skills-a11y-check')!.click();
    focused.length = 0;
    findById(tree!, 'file-skills-a11y-check-own-pi-cli')!.click();
    assert.deepEqual(focused, [{ id: 'file-details-skills-a11y-check', preventScroll: true }],
      'entering inline own-copy reader moves keyboard focus to Back to details via focusCleared');
    await new Promise(done => setImmediate(done));
    redraw();

    // Switching secondary tab inside the same pinned copy does not steal focus back to Back to details.
    focused.length = 0;
    const notesTab = findAll(tree!, el => el.classList.contains('file-tab')).find(el => textOf(el) === 'notes.md')!;
    notesTab.click();
    await new Promise(done => setImmediate(done));
    redraw();
    assert.deepEqual(focused, [], 'switching secondary tab does not jump focus back to Back to details');

    // Back restores focus to the originating own-copy mark.
    findById(tree!, 'file-details-skills-a11y-check')!.click();
    assert.deepEqual(focused, [{ id: 'file-skills-a11y-check-own-pi-cli', preventScroll: true }]);
  } finally {
    setRenderer(() => {});
    window.centralKnot.skillFoundFile = origFound;
    document.getElementById = prevGetById;
    document.querySelector = prevQuery;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit; state.wide = prevWide;
  }
});

test('pinned tool-copy reader labels its Files link Browse skill files while unpinned row readers keep Open in Files', async () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const origFound = window.centralKnot.skillFoundFile;
  window.centralKnot.skillFoundFile = async (key: string, _tool?: string, _root?: string, file = 'SKILL.md') => ({
    files: ['SKILL.md', 'notes.md'],
    directory: `/home/.pi/agent/skills/${key}`,
    text: file === 'notes.md' ? 'Pi notes body' : 'Pi SKILL body',
  });
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      snapshots: [{ harness: 'pi-cli', skills: [{ folder: 'a11y-check', directory: '/home/.pi/agent/skills/a11y-check', realDirectory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' }] }],
      skills: {
        ...base.skills,
        tools: SIX,
        items: [{
          ...makeFact('a11y-check', {
            on: false,
            copies: { 'pi-cli': { ...makeCopy('a11y-check'), hash: 'h-pi-diff', directory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' } },
            plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli'] },
          }),
          folderHashes: { '/home/.pi/agent/skills/a11y-check': 'h-pi-diff' },
        }],
        library: { 'a11y-check': { ...makeItem('a11y-check', false), hash: 'h-stored' } },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 4201, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-a11y-check')!.click();
    findById(libraryTable() as unknown as FakeNode, 'file-skills-a11y-check-own-pi-cli')!.click();
    await new Promise(done => setImmediate(done));
    const pinnedTree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findById(pinnedTree, 'files-skills-a11y-check')!), 'Open in Files',
      'pinned tool-copy reader labels its Files link Open in Files');

    findById(pinnedTree, 'file-details-skills-a11y-check')!.click();
    findById(libraryTable() as unknown as FakeNode, 'file-skills-a11y-check')!.click();
    await new Promise(done => setImmediate(done));
    assert.equal(textOf(findById(libraryTable() as unknown as FakeNode, 'files-skills-a11y-check')!), 'Open in Files',
      'unpinned row file reader keeps Open in Files');
  } finally {
    window.centralKnot.skillFoundFile = origFound;
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Select mode keeps found-sync forecast and saved keep-out names reachable in the focusable In each tool card', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const deletedFound = makeFact('old-draft', {
    on: false,
    copies: { 'claude-cli': makeCopy('old-draft') },
    takeInAnswers: {
      click: { take: { harness: 'claude-cli', hash: 'h-old-draft', at: 0 }, chosen: false },
      rule: { leave: 'deleted' },
    },
  });
  const offKept = makeFact('bench-runner', {
    on: false,
    except: ['codex-cli', 'pi-cli'],
    copies: {},
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: [] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX, syncEverything: true },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [deletedFound, offKept],
        library: { 'bench-runner': makeItem('bench-runner', false, ['codex-cli', 'pi-cli']) },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 421, outcome: undefined, busy: undefined });
    openKind('skills');

    // Outside Select mode, In each tool (?) does not duplicate the deleted-found forecast or saved keep-out list.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-old-draft')!.click();
    assert.doesNotMatch(textOf(findById(libraryTable() as unknown as FakeNode, 'shared-skills-old-draft-card')!), /will not be added by itself again/);

    // In Select mode, checkbox replaces Add and disables tool switches, so In each tool (?) carries both.
    startSelecting();
    const selFoundTree = libraryTable() as unknown as FakeNode;
    const foundCard = textOf(findById(selFoundTree, 'shared-skills-old-draft-card')!);
    assert.match(foundCard, /Not in Central Knot · in Claude Code\./);
    assert.match(foundCard, /It was deleted from Central Knot, so it will not be added by itself again\./);

    findById(selFoundTree, 'open-skills-bench-runner')!.click();
    const selOffTree = libraryTable() as unknown as FakeNode;
    const offCard = textOf(findById(selOffTree, 'shared-skills-bench-runner-card')!);
    assert.match(offCard, /On puts it back in 4 of 6 tools\./);
    assert.match(offCard, /Kept out of Codex and Pi\./);

    // Leaving Select mode removes the Select-only forecast and saved keep-out sentence from In each tool (?).
    stopSelecting();
    const afterOffCard = textOf(findById(libraryTable() as unknown as FakeNode, 'shared-skills-bench-runner-card')!);
    assert.doesNotMatch(afterOffCard, /Kept out of Codex and Pi\./);
    assert.doesNotMatch(afterOffCard, /On puts it back in 4 of 6 tools\./);
  } finally {
    stopSelecting();
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('ordinary On and Found skills suppress Also read by OpenCode whenever OpenCode draws Via Claude, and Found rows put Has it on the right with blank absent lines', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const onOrdinary = makeFact('code-review', {
    on: true,
    copies: {
      'claude-cli': makeCopy('code-review'), 'copilot-cli': makeCopy('code-review'),
      'codex-cli': makeCopy('code-review'), 'pi-cli': makeCopy('code-review'), 'antigravity-cli': makeCopy('code-review'),
    },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'], ownCopy: [] },
  });
  const onWaiting = makeFact('wait-review', {
    on: true,
    copies: { 'claude-cli': makeCopy('wait-review'), 'codex-cli': makeCopy('wait-review', 'h-edit') },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    plan: { orderProved: true, takeIn: 'codex-cli', write: ['claude-cli'], remove: [], keep: [], forget: [], current: [], ownCopy: [] },
  });
  const foundDraft = makeFact('found-draft', {
    on: false,
    copies: { 'claude-cli': makeCopy('found-draft') },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
    takeInAnswers: {
      click: { take: { harness: 'claude-cli', hash: 'h-found-draft', at: 0 }, chosen: false },
      rule: { take: { harness: 'claude-cli', hash: 'h-found-draft', at: 0 }, chosen: false },
    },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [onOrdinary, onWaiting, foundDraft],
        library: { 'code-review': makeItem('code-review', true), 'wait-review': makeItem('wait-review', true) },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 422, outcome: undefined, busy: undefined });
    openKind('skills');
    const lineOf = (tree: FakeNode, label: string) => findAll(tree, el => el.classList.contains('details-tool'))
      .find(el => textOf(findNode(el, n => n.classList.contains('details-tool-label'))!) === label)!;

    // Ordinary On skill (OpenCode NOT in except): Via Claude on OpenCode suppresses Also read by OpenCode on Claude Code.
    findById(libraryTable() as unknown as FakeNode, 'open-skills-code-review')!.click();
    const onTree = libraryTable() as unknown as FakeNode;
    assert.equal(textOf(findById(onTree, 'line-state-skills-code-review-opencode-cli')!), 'Via Claude');
    assert.equal(textOf(findNode(lineOf(onTree, 'Claude Code'), el => el.classList.contains('details-tool-line'))!), '',
      'ordinary On skill suppresses Also read by OpenCode when OpenCode renders Via Claude');

    // Waiting On skill: suppresses only Also read by OpenCode while keeping Waits for sync on Claude Code.
    findById(onTree, 'open-skills-wait-review')!.click();
    const waitTree = libraryTable() as unknown as FakeNode;
    const waitClaudeLine = findNode(lineOf(waitTree, 'Claude Code'), el => el.classList.contains('details-tool-line'))!;
    assert.equal(textOf(findNode(waitClaudeLine, el => el.classList.contains('details-tool-waits'))!), 'Waits for sync',
      'waiting On skill keeps Waits for sync');
    assert.doesNotMatch(textOf(waitClaudeLine), /Also read by OpenCode/,
      'waiting On skill suppresses Also read by OpenCode while keeping Waits for sync');

    // Found skill: suppresses Also read by OpenCode, puts quiet Has it on Claude Code's right column, leaves absent lines blank.
    findById(waitTree, 'open-skills-found-draft')!.click();
    const foundTree = libraryTable() as unknown as FakeNode;
    const claudeFound = lineOf(foundTree, 'Claude Code');
    assert.equal(textOf(findNode(claudeFound, el => el.classList.contains('details-tool-line'))!), '',
      'found skill Claude Code middle is clean (no Has it. and no Also read by OpenCode)');
    const hasItEl = findById(claudeFound, 'line-state-skills-found-draft-claude-cli')!;
    assert.ok(hasItEl && hasItEl.tag === 'span' && hasItEl.classList.contains('details-tool-state'), 'Has it renders as quiet non-button state span in right column');
    assert.equal(textOf(hasItEl), 'Has it');
    assert.equal(textOf(findById(foundTree, 'line-state-skills-found-draft-opencode-cli')!), 'Via Claude');
    for (const absent of ['Copilot CLI', 'Codex', 'Pi', 'Antigravity']) {
      const absentRow = lineOf(foundTree, absent);
      assert.equal(textOf(findNode(absentRow, el => el.classList.contains('details-tool-line'))!), '', `${absent}: no repeated No copy filler`);
      assert.equal(findNode(absentRow, el => el.classList.contains('details-tool-actions')), undefined, `${absent}: right column stays quiet/blank`);
    }
  } finally {
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('kept-out own-copy switch face says Off, and one loading the shared copy says Shared copy', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const onKeptOwn = makeFact('kept-own', {
    on: true,
    except: ['pi-cli', 'codex-cli'],
    copies: { 'claude-cli': makeCopy('kept-own'), 'pi-cli': makeCopy('kept-own', 'h-pi-own') },
    anotherWay: { 'codex-cli': 'Codex also reads a copy at ~/.agents/skills, which is not Central Knot’s.' },
    loads: { 'codex-cli': { folder: 'kept-own', name: 'kept-own', skillFile: '/home/.agents/skills/kept-own/SKILL.md', switchedOff: false } },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: ['pi-cli'] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [onKeptOwn],
        library: { 'kept-own': makeItem('kept-own', true, ['pi-cli', 'codex-cli']) },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 423, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-kept-own')!.click();
    const keptTree = libraryTable() as unknown as FakeNode;
    const piSwitch = findById(keptTree, 'enable-skills-kept-own-pi-cli')!;
    assert.equal(textOf(findNode(piSwitch, el => el.classList.contains('tool-switch-word'))!), 'Off',
      'kept-out switch face says Off when middle already names Own copy');
    assert.match(piSwitch.attrs['aria-label'] ?? '', /kept-own in Pi: kept out, running its own copy\./);
    const codexSwitch = findById(keptTree, 'enable-skills-kept-own-codex-cli')!;
    assert.equal(textOf(findNode(codexSwitch, el => el.classList.contains('tool-switch-word'))!), 'Shared copy',
      'kept-out switch loading the shared copy says so');
  } finally {
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Off-row tool switches warn when that tool has an own copy that will be kept as a version first', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const offOwn = makeFact('a11y-check', {
    on: false,
    except: ['copilot-cli'],
    copies: { 'pi-cli': makeCopy('a11y-check', 'h-pi'), 'copilot-cli': makeCopy('a11y-check', 'h-cop') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli', 'copilot-cli'] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [offOwn],
        library: { 'a11y-check': makeItem('a11y-check', false, ['copilot-cli']) },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 424, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-a11y-check')!.click();
    const offTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(offTree, 'enable-skills-a11y-check-pi-cli')!.attrs['aria-label'],
      'a11y-check in Pi: off. Click to turn it on in Pi only. Pi’s own copy is kept as a version first.');
    assert.equal(findById(offTree, 'enable-skills-a11y-check-copilot-cli')!.attrs['aria-label'],
      'a11y-check in Copilot CLI: off, kept out. Click to turn it on in Copilot CLI only. Copilot CLI’s own copy is kept as a version first.');
    assert.equal(findById(offTree, 'enable-skills-a11y-check-codex-cli')!.attrs['aria-label'],
      'a11y-check in Codex: off. Click to turn it on in Codex only.');
  } finally {
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('unreadable usage tool label removes redundant native titles while keeping focusable card and dotted-underline CSS cue', () => {
  const prevHome = state.home, prevUsage = state.usage, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const skill = makeFact('unread-row', {
    on: true,
    copies: { 'claude-cli': makeCopy('unread-row'), 'codex-cli': makeCopy('unread-row') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli', 'codex-cli'], ownCopy: [] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: { ...base.skills, tools: SIX, items: [skill], library: { 'unread-row': makeItem('unread-row', true) } },
    } as unknown as HomeView;
    state.usage = {
      state: 'ready', gen: 57,
      data: {
        at: new Date().toISOString(),
        tools: [{ tool: 'codex-cli', sessions: 0, recent: 0, unread: true, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] }],
      },
    };
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 425, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-unread-row')!.click();
    const tree = libraryTable() as unknown as FakeNode;
    const codexUnreadBtn = findById(tree, 'usage-unread-skills-unread-row-codex-cli')!;
    const codexLabel = findAll(tree, el => el.classList.contains('details-tool-label'))
      .find(el => textOf(findNode(el, n => n.tag === 'strong')!) === 'Codex')!;
    assert.equal(codexLabel.attrs.title, undefined, 'span.details-tool-label omits redundant native title');
    assert.equal(codexUnreadBtn.attrs.title, undefined, 'usage-unread infoMark button omits redundant native title');
    assert.equal(codexUnreadBtn.attrs['aria-label'], 'About Codex usage');
    assert.equal(textOf(findById(tree, 'usage-unread-skills-unread-row-codex-cli-card')!),
      'Codex’s use couldn’t be read: its sessions couldn’t be read.');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.details-tool-label\s+\.info-mark\.line-word\s*>\s*strong\s*\{[^}]*text-decoration:\s*underline\s+dotted/,
      'unreadable usage tool name carries dotted underline visual cue');
  } finally {
    state.home = prevHome; state.usage = prevUsage; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Waits for sync aligns vertically with its (?) mark in style.css', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.details-tool-waits\s*\{[^}]*vertical-align:\s*middle/,
    'Waits for sync aligns vertically on the same axis as (?)');
});

test('Let it load uses normal outline-button ink in style.css', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const letLoadRule = css.match(/\.details-tool-actions\s+\.btn\.let-load\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(letLoadRule, /color:\s*var\(--ink\)/, 'Let it load uses normal outline-button var(--ink)');
  assert.doesNotMatch(letLoadRule, /color:\s*var\(--ink-soft\)/, 'Let it load does not use muted var(--ink-soft)');
});

test('Select mode replaces disabled turn-on-below wording when every tool is excluded on an Off row', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const allOut = makeFact('all-out', {
    on: false,
    except: SIX,
    copies: {},
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: [] },
  });
  const allOutOwn = makeFact('all-out-own', {
    on: false,
    except: SIX,
    copies: { 'pi-cli': makeCopy('all-out-own', 'h-pi') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli'] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [allOut, allOutOwn],
        library: {
          'all-out': makeItem('all-out', false, SIX),
          'all-out-own': makeItem('all-out-own', false, SIX),
        },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 426, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-all-out')!.click();
    startSelecting();
    const allOutCard = textOf(findById(libraryTable() as unknown as FakeNode, 'shared-skills-all-out-card')!);
    assert.doesNotMatch(allOutCard, /turn on in a tool below/, 'Select card never tells the user to press disabled tool switches');
    assert.match(allOutCard, /Kept out of every tool\. Choose Done to change individual tools\./);
    assert.equal((allOutCard.match(/Kept out of/g) ?? []).length, 1, 'Select card states all-excluded status once without repeating every tool name');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-all-out-own')!.click();
    const ownCard = textOf(findById(libraryTable() as unknown as FakeNode, 'shared-skills-all-out-own-card')!);
    assert.doesNotMatch(ownCard, /turn on in a tool below/);
    assert.match(ownCard, /In Central Knot and Pi\. Kept out of every tool\. Choose Done to change individual tools\. Pi has a copy of its own\./);

    stopSelecting();
    const afterCard = textOf(findById(libraryTable() as unknown as FakeNode, 'shared-skills-all-out-own-card')!);
    assert.doesNotMatch(afterCard, /Choose Done to change individual tools/);
  } finally {
    stopSelecting();
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Off-row own-copy switch warns only when turning the tool on will actually replace its copy', () => {
  const prevHome = state.home, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const bothWays = makeFact('both-ways', {
    on: false,
    copies: { 'claude-cli': makeCopy('both-ways', 'h-cl'), 'opencode-cli': makeCopy('both-ways', 'h-oc') },
    anotherWay: { 'opencode-cli': 'OpenCode reads a copy in Claude Code’s skills folder, which is not Central Knot’s.' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['claude-cli', 'opencode-cli'] },
  });
  const readsFromOwn = makeFact('reads-from-own', {
    on: false,
    copies: { 'opencode-cli': makeCopy('reads-from-own', 'h-oc') },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['opencode-cli'] },
  });
  const sameAndDiff = makeFact('same-and-diff', {
    on: false,
    copies: { 'pi-cli': makeCopy('same-and-diff', 'h-stored'), 'codex-cli': makeCopy('same-and-diff', 'h-codex-diff'), 'opencode-cli': makeCopy('same-and-diff', 'h-oc-only') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli', 'codex-cli', 'opencode-cli'] },
  });
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [bothWays, readsFromOwn, sameAndDiff],
        library: {
          'both-ways': { ...makeItem('both-ways', false), hash: 'h-stored' },
          'reads-from-own': { ...makeItem('reads-from-own', false), hash: 'h-stored' },
          'same-and-diff': { ...makeItem('same-and-diff', false), hash: 'h-stored' },
        },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 427, outcome: undefined, busy: undefined });
    openKind('skills');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-both-ways')!.click();
    const bothTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(bothTree, 'enable-skills-both-ways-claude-cli')!.attrs['aria-label'],
      'both-ways in Claude Code: off. Click to turn it on in Claude Code only. Claude Code’s own copy is kept as a version first.',
      'ordinary own copy keeps version warning');
    assert.equal(findById(bothTree, 'enable-skills-both-ways-opencode-cli')!.attrs['aria-label'],
      'both-ways in OpenCode: off. Click to turn it on in OpenCode only.',
      'OpenCode reading Claude Code’s copy omits false version warning because its own copy is left alone');

    findById(bothTree, 'open-skills-reads-from-own')!.click();
    const readsTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(readsTree, 'enable-skills-reads-from-own-opencode-cli')!.attrs['aria-label'],
      'reads-from-own in OpenCode: off. Click to turn it on in OpenCode only.',
      'readsFrom own copy omits false version warning');

    findById(readsTree, 'open-skills-same-and-diff')!.click();
    const sameTree = libraryTable() as unknown as FakeNode;
    assert.equal(findById(sameTree, 'enable-skills-same-and-diff-pi-cli')!.attrs['aria-label'],
      'same-and-diff in Pi: off. Click to turn it on in Pi only.',
      'same-content own copy omits false version warning because Central Knot leaves matching bytes in place');
    assert.equal(findById(sameTree, 'enable-skills-same-and-diff-codex-cli')!.attrs['aria-label'],
      'same-and-diff in Codex: off. Click to turn it on in Codex only. Codex’s own copy is kept as a version first.',
      'differing own copy keeps version warning');
    assert.equal(findById(sameTree, 'enable-skills-same-and-diff-opencode-cli')!.attrs['aria-label'],
      'same-and-diff in OpenCode: off. Click to turn it on in OpenCode only. OpenCode’s own copy is kept as a version first.',
      'standalone OpenCode own copy without anotherWay keeps version warning');
  } finally {
    state.home = prevHome; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('Used cell drops Open the row hover when open and omits Open the row for why without an unread-sessions fault', () => {
  const prevHome = state.home, prevUsage = state.usage, prevPage = state.page, prevKind = state.libraryKind, prevVisit = state.visit;
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const bag = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => bag.get(k) ?? null, setItem: (k: string, v: string) => { bag.set(k, String(v)); }, removeItem: (k: string) => { bag.delete(k); } },
  });
  const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const base = makeFiveToolHome([], {});
  const twoDaysAgo = new Date(Date.now() - 2 * DAY_MS - 3600_000).toISOString();
  const usedRow = makeFact('used-row', {
    on: true,
    copies: { 'claude-cli': makeCopy('used-row') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const noneRow = makeFact('none-row', {
    on: true,
    copies: { 'claude-cli': makeCopy('none-row') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli'], ownCopy: [] },
  });
  const noRecordRow = makeFact('no-record-row', {
    on: true,
    except: ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'],
    copies: { 'pi-cli': makeCopy('no-record-row'), 'opencode-cli': makeCopy('no-record-row') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['pi-cli', 'opencode-cli'], ownCopy: [] },
  });
  const unreadRow = makeFact('unread-on-row', {
    on: true,
    except: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'],
    copies: { 'codex-cli': makeCopy('unread-on-row') },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['codex-cli'], ownCopy: [] },
  });
  const usedTitleOf = (tree: FakeNode, key: string) => {
    const rowEl = findAll(tree, el => el.attrs['data-key'] === `skills-${key}`)[0]!;
    const cell = findNode(rowEl, el => el.classList.contains('ov-used'))!;
    return { text: textOf(cell), title: cell.attrs.title };
  };
  try {
    state.home = {
      ...base,
      sync: { ...base.sync, managed: SIX, present: SIX },
      skills: {
        ...base.skills,
        tools: SIX,
        items: [usedRow, noneRow, noRecordRow, unreadRow],
        library: {
          'used-row': makeItem('used-row', true),
          'none-row': makeItem('none-row', true),
          'no-record-row': makeItem('no-record-row', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli']),
          'unread-on-row': makeItem('unread-on-row', true, ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']),
        },
      },
    } as unknown as HomeView;
    state.usage = {
      state: 'ready', gen: 58,
      data: {
        at: new Date().toISOString(),
        tools: [
          { tool: 'claude-cli', sessions: 2, recent: 2, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [{ kind: 'skill', name: 'used-row', sessions: [1, 2], last: twoDaysAgo }] },
          { tool: 'codex-cli', sessions: 0, recent: 0, unread: true, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
          { tool: 'pi-cli', sessions: 1, recent: 1, tells: { skill: 'seen', mcp: 'sure', agent: 'sure' }, used: [] },
          { tool: 'opencode-cli', sessions: 0, recent: 0, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
        ],
      },
    };
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 428, outcome: undefined, busy: undefined });
    openKind('skills');

    // Switch to Last used so used-row displays its figure cell and hover.
    const orderSel = findById(libraryTable() as unknown as FakeNode, 'item-order') as FakeNode & { onchange: (e: unknown) => void };
    orderSel.onchange({ target: { value: 'used' } });
    const closedTree = libraryTable() as unknown as FakeNode;

    assert.deepEqual(usedTitleOf(closedTree, 'used-row'),
      { text: '2 days ago', title: 'Used 2 days ago · 2 sessions. Open the row for each tool’s figure.' },
      'closed used row keeps Open the row for each tool’s figure');
    assert.deepEqual(usedTitleOf(closedTree, 'none-row'),
      { text: 'no use seen', title: 'No use seen in 30 days. Open the row for each tool’s figure.' },
      'closed unused row keeps Open the row for each tool’s figure');
    assert.deepEqual(usedTitleOf(closedTree, 'no-record-row'),
      { text: 'use unknown', title: 'No tool that has it on can tell whether it was used.' },
      'closed use-unknown row with only not-sure/no-sessions on its tools omits untrue Open the row for why even while an absent tool is unread');
    assert.deepEqual(usedTitleOf(closedTree, 'unread-on-row'),
      { text: 'use unknown', title: 'No tool that has it on can tell whether it was used. Open the row for why.' },
      'closed use-unknown row whose on-tool has an unread-sessions fault keeps Open the row for why');

    // Opening each row drops Open the row for … from its Used cell hover.
    findById(closedTree, 'open-skills-used-row')!.click();
    assert.equal(usedTitleOf(libraryTable() as unknown as FakeNode, 'used-row').title, 'Used 2 days ago · 2 sessions.');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-none-row')!.click();
    assert.equal(usedTitleOf(libraryTable() as unknown as FakeNode, 'none-row').title, 'No use seen in 30 days.');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-no-record-row')!.click();
    assert.equal(usedTitleOf(libraryTable() as unknown as FakeNode, 'no-record-row').title, 'No tool that has it on can tell whether it was used.');

    findById(libraryTable() as unknown as FakeNode, 'open-skills-unread-on-row')!.click();
    assert.equal(usedTitleOf(libraryTable() as unknown as FakeNode, 'unread-on-row').title, 'No tool that has it on can tell whether it was used.');
  } finally {
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
    state.home = prevHome; state.usage = prevUsage; state.page = prevPage; state.libraryKind = prevKind; state.visit = prevVisit;
  }
});

test('W23 R1 item 2: Take apart discards obsolete ownership read on row close (no stuck Comparing…) and completes inside Library Files view', async t => {
  await wholePluginTab(async () => {
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    const detailKey = '/listed-mkt\u0000listed-kit';
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true,
      skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0',
      offeredItems: [
        { kind: 'skill', path: 'skills/listed-a', key: 'listed-a', name: 'listed-a' },
        { kind: 'skill', path: 'skills/listed-b', key: 'listed-b', name: 'listed-b' },
      ],
      installed: {
        'claude-cli': {
          skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')],
          commands: [], agents: [], instructions: [], hooks: [], mcpServers: [], lspServers: [], version: '1.0.0',
        },
      },
    };
    const prevDetail = nextPluginDetail, prevLook = nextLook;
    let finishLook: ((h: HomeView | null) => void) | undefined;
    nextPluginDetail = async () => detail;
    const listedEntry = listedMarketView.marketplaces.find(m => m.source === '/listed-mkt')!;
    listedEntry.states['listed-kit']!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/listed-kit', version: '1.0.0' };
    await loadPlugins(false, app.home!.readId);
    market.details.set(detailKey, { reading: false, value: detail });
    const drawLib = () => { let tree!: FakeNode; drawPage(() => { tree = libraryTable() as unknown as FakeNode; }); drawnTree = tree; return tree; };
    const drawFiles = () => { let tree!: FakeNode; drawPage(() => { tree = skillsBrowser(() => ({ where: [], contents: [] }), () => {}) as unknown as FakeNode; }); drawnTree = tree; return tree; };
    try {
      await t.test('close-during-preflight -> resolve -> reopen clears stale Comparing state', async () => {
        Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 710, outcome: undefined });
        openKind('skills');
        let lib = drawLib();
        press(findById(lib, `open-${key}`));
        lib = drawLib();
        nextLook = () => new Promise(resolve => { finishLook = resolve; });
        setRenderer(() => { lib = drawLib(); });
        press(findById(lib, `line-${key}-claude-cli`));
        assert.match(textOf(findNode(lib, el => el.classList.contains('take-apart-ask'))!), /Comparing Claude Code’s copy…/);
        press(findById(lib, `open-${key}`));
        assert.equal(findNode(lib, el => el.classList.contains('take-apart-ask')), undefined, 'closing row unmounts details');
        finishLook!(app.home!);
        await settled();
        press(findById(lib, `open-${key}`));
        const stuck = findNode(lib, el => el.classList.contains('take-apart-ask'));
        assert.equal(stuck, undefined, 'obsolete in-flight ownership read clears stale question on row close');
        nextLook = () => Promise.resolve(app.home!);
        press(findById(lib, `line-${key}-claude-cli`));
        await settled();
        const freshAsk = findNode(lib, el => el.classList.contains('take-apart-ask'))!;
        assert.ok(freshAsk, 're-clicking Take apart opens fresh question');
        assert.match(textOf(freshAsk), /Claude Code loads listed-kit whole/);
        assert.equal(findById(lib, `take-apart-${key}-claude-cli-confirm`)?.disabled, false, 'Confirm enabled after fresh preflight');
        // A background refresh can start while the user is reviewing the question.
        market.read.state = 'reading';
        lib = drawLib();
        assert.equal(findById(lib, `take-apart-${key}-claude-cli-confirm`)?.disabled, true);
        assert.match(textOf(findNode(lib, el => el.classList.contains('take-apart-ask'))!), /Comparing Claude Code’s copy…/);
        market.read.state = 'ready';
        lib = drawLib();
        assert.equal(findById(lib, `take-apart-${key}-claude-cli-confirm`)?.disabled, false, 'the reviewed choice returns after refresh');
        press(findById(lib, `take-apart-${key}-claude-cli-cancel`));
      });

      await t.test('Library Files view preflight settles cleanly and enables Confirm', async () => {
        market.asking = undefined;
        nextLook = () => Promise.resolve(app.home!);
        const link = pluginLink('listed-kit', 'listed-mkt');
        app.home = {
          ...app.home!,
          skills: {
            ...app.home!.skills,
            items: [{
              key: 'listed-a', name: 'listed-a', copies: {}, paths: {}, cannot: {},
              fromSource: { link, label: 'listed-kit' },
              plugin: { 'claude-cli': { plugin: 'listed-kit', marketplace: 'listed-mkt' } },
              plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] },
            }],
            library: { 'listed-a': { key: 'listed-a', name: 'listed-a', hash: 'h', on: true, except: [], applied: {}, source: 'plugin-listed-kit', versions: [{ hash: 'h', at: '2026-01-01T00:00:00Z', from: { how: 'source', link, label: 'listed-kit' } }] } },
          },
        } as unknown as HomeView;
        await loadPlugins(false, app.home!.readId);
        market.details.set(detailKey, { reading: false, value: detail });
        Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'files', item: 'listed-a', visit: 711, outcome: undefined });
        let filesTree = drawFiles();
        setRenderer(() => { filesTree = drawFiles(); });
        const filesSw = findById(filesTree, 'line-skills-listed-a-claude-cli');
        assert.ok(filesSw, 'Library Files view renders Claude Code Take apart switch on linked plugin skill');
        press(filesSw);
        await settled();
        const filesAsk = findNode(filesTree, el => el.classList.contains('take-apart-ask'));
        assert.ok(filesAsk, 'Library Files view keeps Take apart question open after preflight');
        assert.match(textOf(filesAsk), /Claude Code loads listed-kit whole/, 'Library Files view preflight settles past Comparing…');
        assert.equal(findById(filesTree, 'take-apart-skills-listed-a-claude-cli-confirm')?.disabled, false, 'Confirm enabled in Library Files view');
      });

      await t.test('list -> openFiles before look() resolves redraws away the obsolete band while protecting superseding questions', async () => {
        market.asking = undefined;
        let finishListLook: ((h: HomeView | null) => void) | undefined;
        let finishFilesLook: ((h: HomeView | null) => void) | undefined;
        const link = pluginLink('listed-kit', 'listed-mkt');
        app.home = {
          ...app.home!,
          skills: {
            ...app.home!.skills,
            items: [{
              key: 'listed-a', name: 'listed-a', copies: {}, paths: {}, cannot: {},
              fromSource: { link, label: 'listed-kit' },
              plugin: { 'claude-cli': { plugin: 'listed-kit', marketplace: 'listed-mkt' } },
              plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] },
            }],
            library: { 'listed-a': { key: 'listed-a', name: 'listed-a', hash: 'h', on: true, except: [], applied: {}, source: 'plugin-listed-kit', versions: [{ hash: 'h', at: '2026-01-01T00:00:00Z', from: { how: 'source', link, label: 'listed-kit' } }] } },
          },
        } as unknown as HomeView;
        await loadPlugins(false, app.home!.readId);
        market.details.set(detailKey, { reading: false, value: detail });
        Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', item: undefined, visit: 712, outcome: undefined });
        openKind('skills');
        let rendered = drawLib();
        setRenderer(() => { rendered = app.libraryView === 'files' ? drawFiles() : drawLib(); });
        press(findById(rendered, 'open-skills-listed-a'));
        nextLook = () => new Promise(resolve => { finishListLook = resolve; });
        press(findById(rendered, 'line-skills-listed-a-claude-cli'));
        assert.match(textOf(findNode(rendered, el => el.classList.contains('take-apart-ask'))!), /Comparing Claude Code’s copy…/);
        // Transition to Files while the list view's look() is still in flight.
        openFiles('listed-a');
        assert.equal(app.libraryView, 'files');
        const whileInFlight = findNode(rendered, el => el.classList.contains('take-apart-ask'));
        assert.ok(whileInFlight, 'Files initially shows the shared in-flight Comparing band');
        assert.equal(findById(rendered, 'take-apart-skills-listed-a-claude-cli-confirm')?.disabled, true);
        // Once the obsolete list look() resolves, it must clear AND redraw away the rendered band in Files.
        finishListLook!(app.home!);
        await settled();
        assert.equal(findNode(rendered, el => el.classList.contains('take-apart-ask')), undefined, 'obsolete list look() redraws away the still-rendered band in Files');
        assert.equal(market.asking, undefined, 'market.asking cleared');

        // Superseding question protection: stale list look() resolving after a newer Files question opens must not clear the newer one.
        Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', item: undefined, visit: 713, outcome: undefined });
        openKind('skills');
        rendered = drawLib();
        if (!findById(rendered, 'line-skills-listed-a-claude-cli')) press(findById(rendered, 'open-skills-listed-a'));
        assert.ok(findById(rendered, 'line-skills-listed-a-claude-cli'), 'row open in list for superseding check');
        nextLook = () => new Promise(resolve => { finishListLook = resolve; });
        press(findById(rendered, 'line-skills-listed-a-claude-cli'));
        openFiles('listed-a');
        await settled();
        assert.ok(findById(rendered, 'take-apart-skills-listed-a-claude-cli-cancel'), 'in-flight band rendered in Files');
        press(findById(rendered, 'take-apart-skills-listed-a-claude-cli-cancel'));
        nextLook = () => new Promise(resolve => { finishFilesLook = resolve; });
        press(findById(rendered, 'line-skills-listed-a-claude-cli'));
        assert.ok(findNode(rendered, el => el.classList.contains('take-apart-ask')), 'superseding Files question opened');
        finishListLook!(app.home!);
        await settled();
        assert.ok(findNode(rendered, el => el.classList.contains('take-apart-ask')), 'stale list look() does not clear superseding Files question');
        finishFilesLook!(app.home!);
        await settled();
        assert.match(textOf(findNode(rendered, el => el.classList.contains('take-apart-ask'))!), /Claude Code loads listed-kit whole/);
        assert.equal(findById(rendered, 'take-apart-skills-listed-a-claude-cli-confirm')?.disabled, false);
      });
    } finally {
      setRenderer(() => {});
      nextPluginDetail = prevDetail;
      nextLook = prevLook;
      market.asking = undefined;
    }
  });
});

test('W23: Uninstalled Find catalog hits show "from <plugin>" with marketplace tooltip across duplicate-name marketplaces, and expanded Library rows give .ov-name-main non-shrinking priority', async () => {
  // 1. CSS check: expanded switch row .ov-name-main has non-shrinking priority bounded by cell width (same as closed rows).
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.ov-switch-row\.open:not\(\.ov-file-anchored\)\s*>\s*\.ov-name-fit\s*>\s*\.ov-name-main\s*\{\s*flex:\s*0\s+1\s+auto/, 'expanded switch row .ov-name-main must not shrink alongside secondary tags');
  assert.match(css, /:where\(\.ov-switch-row\)\s*>\s*\.ov-name-fit\s*>\s*\.ov-name-main\s*\{\s*flex:\s*0\s+0\s+auto;\s*max-width:\s*100%;\s*\}/, 'all switch rows give .ov-name-main non-shrinking priority without overriding .ov-name-fit.name-cut specificity');

  // 2. Duplicate-name uninstalled catalog hits show "from audit-kit" with marketplace name in tooltip.
  installFiveToolFixture();
  const home = app.home!;
  (home as { readId?: number }).readId = 320;
  Object.assign(app, { page: 'library', libraryKind: 'all', libraryView: 'list', visit: 320, outcome: undefined, busy: undefined });
  openKind('all');
  const hitA = { id: 'catalog:["/market-a","audit-kit","skill","skills/audit-check/SKILL.md"]', kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'audit-check', description: 'Audit skill A.', plugin: 'audit-kit', marketName: 'market-a', source: '/market-a' } };
  const hitB = { id: 'catalog:["/market-b","audit-kit","skill","skills/audit-check/SKILL.md"]', kind: 'skill' as const,
    item: { kind: 'skill' as const, name: 'audit-check', description: 'Audit skill B.', plugin: 'audit-kit', marketName: 'market-b', source: '/market-b' } };
  nextSearch = async () => ({ ready: true, home: home.home, rows: [hitA, hitB] });
  nextPlugins = async () => ({
    home: home.home, tools: ['claude-cli', 'codex-cli', 'pi-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [
      { source: '/market-a', origins: ['central-knot'], name: 'market-a', kind: 'folder', sourceLabel: 'market-a', plugins: [{ name: 'audit-kit', description: 'A.' }], states: { 'audit-kit': {} }, switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } } },
      { source: '/market-b', origins: ['central-knot'], name: 'market-b', kind: 'folder', sourceLabel: 'market-b', plugins: [{ name: 'audit-kit', description: 'B.' }], states: { 'audit-kit': {} }, switches: { 'audit-kit': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: true } } } } },
    ],
  });
  setRenderer(() => { libraryTable(); });
  const initial = libraryTable() as unknown as FakeNode;
  const findEl = findById(initial, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
  findEl.value = 'audit-check';
  findEl.oninput?.({ target: findEl });
  await new Promise(resolve => setTimeout(resolve, 25));
  const tree = libraryTable() as unknown as FakeNode;
  const catRows = findAll(tree, el => el.classList.contains('ov-catalog-row'));
  assert.equal(catRows.length, 2);
  for (const [idx, marketName] of [[0, 'market-a'], [1, 'market-b']] as const) {
    const tag = findNode(catRows[idx]!, el => el.classList.contains('row-part'))!;
    assert.equal(textOf(tag), 'from audit-kit', `catalog hit ${idx} badge displays plugin name`);
    assert.equal(tag.attrs.title, `In the plugin audit-kit, in the marketplace ${marketName}`, `catalog hit ${idx} tooltip preserves marketplace name`);
    const btn = findNode(catRows[idx]!, el => (el.attrs.id ?? '').startsWith('catalog-install-'))!;
    assert.match(btn.attrs['aria-label'] ?? '', new RegExp(`from ${marketName}`));
  }
});

test('W23: Take apart Undo formats "again, whole as <version>." only when both versions are known and differ, and inline Undo hands open state back to restored PluginRow', async () => {
  installFiveToolFixture();
  const baseHome = app.home!;
  const origTurn = nextTurnPlugin, origUndo = nextUndoPluginTurn, origRefresh = nextRefresh, origPlugins = nextPlugins;
  const opBase = { source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'claude-cli' as const };
  const target = { plugin: 'release-helper', marketName: 'team', source: '/team-mkt' };
  const outcomeNow = () => app.outcome as Outcome | undefined;
  try {
    Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 325, outcome: undefined, busy: undefined });
    openKind('skills');
    nextRefresh = async () => ({ ...baseHome, readId: 326 });
    nextPlugins = async () => ({ home: baseHome.home, tools: ['claude-cli', 'copilot-cli'], clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces: [] });

    // 1. Take apart Undo version cases: changed (0.4.1 -> 0.5.0), changed + deleted options, unchanged (0.4.1 -> 0.4.1), unknown removed.
    const cases: [string | undefined, string | undefined, true | undefined, string][] = [
      ['0.4.1', '0.5.0', undefined, 'Undone: release-helper is installed in Claude Code again, whole as 0.5.0.'],
      ['0.4.1', '0.5.0', true, 'Undone: release-helper is installed in Claude Code again, whole as 0.5.0. Without its saved options.'],
      ['0.4.1', '0.4.1', undefined, 'Undone: release-helper is installed in Claude Code again, whole.'],
      [undefined, '0.5.0', undefined, 'Undone: release-helper is installed in Claude Code again, whole.'],
    ];
    for (const [wasVersion, version, deleted, expected] of cases) {
      retire('release-helper');
      app.outcome = undefined;
      nextTurnPlugin = async () => ({
        done: [{ ...opBase, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } }],
        before: null,
        back: [{ ...opBase, action: 'install', ...(wasVersion ? { wasVersion } : {}), ...(deleted ? { deleted } : {}) } as never],
      });
      nextUndoPluginTurn = async () => ({
        done: [{ ...opBase, action: 'install', ...(wasVersion ? { wasVersion } : {}), ...(deleted ? { deleted } : {}), report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true, ...(version ? { version } : {}) } } as never],
      });
      turnFromLine({ home: baseHome.home, source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'claude-cli', act: 'take-apart', item: { kind: 'skill', name: 'release-notes' } });
      for (let i = 0; i < 10 && !outcomeNow()?.plugins?.includes('release-helper@/team-mkt'); i++) await settled();
      app.outcome = undefined;
      const res = resultOn('claude-cli', { kind: 'skill', name: 'release-notes' }, target);
      res!.undo!();
      for (let i = 0; i < 10 && !outcomeNow()?.text; i++) await settled();
      assert.equal(outcomeNow()?.text, expected);
    }

    // 2. Guarded reverse row-handoff: canonical Library row opened with inline Put only Undo -> Undo deletes canonical row and restores PluginRow -> PluginRow stays open!
    retire('release-helper');
    app.outcome = undefined;
    await withLiveLibraryDom(async () => {
      const pluginInstall = {
        tool: 'claude-cli' as const, plugin: 'release-helper', marketName: 'team', source: '/team-mkt', listed: true, version: '0.4.1',
        items: [{ kind: 'skill' as const, name: 'release-notes', keyName: 'release-notes', description: 'Drafts release notes.' }],
      };
      const canonicalItem = {
        key: 'release-notes', name: 'release-notes', description: 'Drafts release notes.', kind: 'skills' as const,
        copies: { 'copilot-cli': 'h1' }, hashes: { 'copilot-cli': 'h1' }, state: { 'copilot-cli': 'synced' as const },
        fromSource: { link: 'plugin:release-helper@team' },
        plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
      };
      const canonicalLib = { key: 'release-notes', name: 'release-notes', on: true, hash: 'h1', versions: [], except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'copilot-cli': 'h1' }, own: {}, source: 'p1' };
      noClicks();
      Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 330, outcome: undefined, busy: undefined });
      app.home = {
        ...baseHome, readId: 330,
        pluginItems: [pluginInstall],
        skills: { ...baseHome.skills, items: [canonicalItem], library: { 'release-notes': canonicalLib } },
      } as unknown as HomeView;
      const restoredHome = {
        ...baseHome, readId: 331,
        pluginItems: [pluginInstall],
        skills: { ...baseHome.skills, items: [], library: {} },
      } as unknown as HomeView;
      const copOp = { source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli' as const };
      nextTurnPlugin = async () => ({
        done: [{ ...copOp, action: 'install-items', report: { tool: 'copilot-cli', outcome: 'installed', message: 'Put.', runs: [], changed: true } }],
        before: null,
        back: [{ ...copOp, action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [{ kind: 'skill', key: 'release-notes', on: false, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], unplaced: true, placedIn: 'copilot-cli' }] }],
      });
      nextUndoPluginTurn = async () => ({
        done: [{ ...copOp, action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', report: { tool: 'copilot-cli', outcome: 'uninstalled', message: 'Out.', runs: [], changed: true } }],
      });
      nextRefresh = async () => app.home!;
      openKind('skills');
      findById(libraryTable() as unknown as FakeNode, 'open-skills-release-notes')!.click();
      await settled();
      turnFromLine({ home: baseHome.home, source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli', act: 'place', only: { kind: 'skill', key: 'release-notes' }, item: { kind: 'skill', name: 'release-notes' } });
      await settled();
      const undoBtn = findById(libraryTable() as unknown as FakeNode, 'line-undo-skills-release-notes-copilot-cli');
      assert.ok(undoBtn, 'inline Undo rendered on canonical row');
      nextRefresh = async () => restoredHome;
      undoBtn!.click();
      await settled();
      const tree = libraryTable() as unknown as FakeNode;
      const restoredRow = findAll(tree, el => el.classList.contains('ov-row') && (el.attrs['data-key'] ?? '').includes('release-helper@team/release-notes'))[0];
      assert.ok(restoredRow, 'restored plugin-only row is drawn after cleanup');
      assert.equal(restoredRow.attrs['aria-expanded'], 'true', 'reverse row-handoff keeps restored plugin-only row expanded');
      assert.ok(findAll(tree, el => el.attrs['data-result'] === 'copilot-cli:skill:release-notes').length > 0, 'Undo result renders inline on restored PluginRow');
    });

    // 3. Blocked Put all with trailing cleanup-items still counts as Library-preparation-only for "Undo Library changes".
    const heldDone = [{ source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'pi-cli' as const, action: 'install-items' as const,
      report: { tool: 'pi-cli' as const, outcome: 'held' as const, message: 'Pi has its own release-notes.', runs: [], changed: false } }];
    const itemsBackOp = { source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'pi-cli' as const, action: 'items-back' as const,
      items: [{ kind: 'skill' as const, key: 'release-notes', on: false, except: ['pi-cli' as const], unplaced: true as const }] };
    const cleanOp = { source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'pi-cli' as const, action: 'cleanup-items' as const, clean: 'tok-1' };
    assert.equal(isLibraryPrepTurn({ home: baseHome.home, done: heldDone, undo: false, turn: { source: '/team-mkt', plugin: 'release-helper', back: [itemsBackOp, cleanOp], before: null } }), true, 'items-back + cleanup-items stays Library-prep-only');
    assert.equal(isLibraryPrepTurn({ home: baseHome.home, done: heldDone, undo: false, turn: { source: '/team-mkt', plugin: 'release-helper', back: [cleanOp], before: null } }), false, 'cleanup-items alone does not count as items-back prep');
  } finally {
    nextTurnPlugin = origTurn; nextUndoPluginTurn = origUndo; nextRefresh = origRefresh; nextPlugins = origPlugins;
    retire('release-helper');
    app.home = baseHome;
  }
});

test('W23-4: Harnesses inline sticky CSS drops .details-tools-head stickiness and 76px reserve while preserving Library and dock', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.ov-page:not\(\.harness-tab-body\)\s+\.ov-opened\s+\.details-tools-head\s*\{[^}]*position:\s*sticky/, 'only non-Harnesses .ov-opened .details-tools-head sticks');
  assert.doesNotMatch(css, /^\.ov-opened\s+\.details-tools-head\s*\{/m, 'unscoped .ov-opened .details-tools-head sticky rule is gone');
  assert.match(css, /\.ov-page:not\(\.harness-tab-body\)\s+\.ov-opened\s+\.details-tools-section:has\(>\s*\.details-tools-head\)\s*>\s*\.details-tools\s*\{\s*--opened-sticky-clear:\s*76px;\s*\}/, '76px reserve scoped off Harnesses');
  assert.match(css, /\.dock-scroll\s+\.details-tools-head\s*\{[^}]*position:\s*sticky/, 'dock sticky column heads preserved');
  assert.match(css, /\.ov-opened\s*>\s*\.ov-row\.open\s*\{[^}]*position:\s*sticky/, 'Harnesses still keeps .ov-row.open sticky');
});

test('W23-4: Harnesses ask reveal keeps .details-tool-head + ask (and .details-head description when it fits) in view and rechecks after async expansion while honoring user scroll', async () => {
  await withLiveLibraryDom(async () => {
    const origDetail = nextPluginDetail, origPlugins = nextPlugins;
    const prevQuery = document.querySelector;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    const prevRaf = globalThis.requestAnimationFrame;
    const frames: (() => void)[] = [];
    const flushFrames = () => { for (const fn of frames.splice(0)) fn(); };
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
    nextPlugins = undefined;
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const fullDetail: PluginDetail = {
      offered: true, version: '0.4.1',
      skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
      commands: [], agents: [named('release-reviewer', 'agents/release-reviewer.md')],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
      offeredItems: [
        { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
        { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
        { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
      ],
      installed: {
        'claude-cli': {
          skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
          commands: [], agents: [named('release-reviewer', 'agents/release-reviewer.md')],
          instructions: [], hooks: [], mcpServers: [], lspServers: [], version: '0.4.1',
        },
      },
    };
    let resolveFreshDetail: ((v: PluginDetail | null) => void) | undefined;
    let calls = 0;
    nextPluginDetail = () => (++calls === 1 ? Promise.resolve(fullDetail) : new Promise(resolve => { resolveFreshDetail = resolve; }));
    try {
      releaseHelper();
      Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 979, outcome: undefined, busy: undefined, wide: false });
      await loadPlugins(true, state.home!.readId);
      market.details.clear();
      calls = 0;
      let scrollTop = 60;
      const wireSiblings = (node: FakeNode) => {
        const els = node.children.filter((c): c is FakeNode => !!c && typeof c === 'object' && 'tag' in c);
        for (let i = 0; i < els.length; i++) {
          (els[i] as FakeNode & { nextElementSibling: FakeNode | null }).nextElementSibling = els[i + 1] ?? null;
          wireSiblings(els[i]!);
        }
      };
      const syncGeometry = () => {
        if (!drawnTree) return;
        wireSiblings(drawnTree);
        const scroller = findNode(drawnTree!, el => el.classList.contains('scroll'));
        if (!scroller) return;
        Object.defineProperty(scroller, 'scrollTop', {
          configurable: true,
          get: () => scrollTop,
          set: (v: number) => { scrollTop = Math.max(0, v); },
        });
        scroller.getBoundingClientRect = () => ({ top: 100, bottom: 420, height: 320, left: 0, right: 800, width: 800 });
        const opened = findNode(drawnTree!, el => el.classList.contains('ov-opened'));
        const row = findNode(drawnTree!, el => el.classList.contains('ov-row') && el.attrs['data-key'] === RH_NOTES);
        const under = opened ? findNode(opened, el => el.classList.contains('details')) : undefined;
        if (opened) {
          opened.getBoundingClientRect = () => ({ top: 100 - scrollTop, bottom: 600 - scrollTop, height: 500, left: 0, right: 800, width: 800 });
          opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? (row ?? null) : null);
        }
        if (row) row.getBoundingClientRect = () => ({ top: 100, bottom: 140, height: 40, left: 0, right: 800, width: 800 });
        if (under) {
          const head = findNode(under, el => el.classList.contains('details-head'));
          if (head) head.getBoundingClientRect = () => ({ top: 152 - scrollTop, bottom: 176 - scrollTop, height: 24, left: 0, right: 800, width: 800 });
          const claudeLine = lineFor(drawnTree!, 'Claude Code');
          const toolHead = claudeLine ? findNode(claudeLine, el => el.classList.contains('details-tool-head')) : undefined;
          const ask = claudeLine ? findNode(claudeLine, el => el.classList.contains('uninstall-ask')) : undefined;
          const expanded = ask ? !textOf(ask).includes('Comparing') : false;
          const askH = expanded ? 200 : 36;
          if (toolHead) toolHead.getBoundingClientRect = () => ({ top: 260 - scrollTop, bottom: 296 - scrollTop, height: 36, left: 0, right: 800, width: 800 });
          if (ask) ask.getBoundingClientRect = () => ({ top: 300 - scrollTop, bottom: 300 + askH - scrollTop, height: askH, left: 0, right: 800, width: 800 });
          under.getBoundingClientRect = () => ({ top: 140 - scrollTop, bottom: (expanded ? 640 : 480) - scrollTop, height: expanded ? 500 : 340, left: 0, right: 800, width: 800 });
        }
      };
      setRenderer(() => keepingFocus(() => {
        drawnTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
        syncGeometry();
        runAfterLayout();
      }));
      (globalThis as Record<string, unknown>).getComputedStyle = (el: FakeNode) => ({
        position: el.classList?.contains('open') ? 'sticky' : 'static',
        scrollMarginTop: '8px',
      });
      document.querySelector = ((sel: string) => {
        if (sel.includes('.ov-row[data-key=')) return findNode(drawnTree!, el => el.classList.contains('ov-row') && el.attrs['data-key'] === RH_NOTES) ?? null;
        return null;
      }) as typeof document.querySelector;

      rerender();
      if (!findNode(drawnTree!, el => el.attrs['data-key'] === RH_NOTES && el.classList.contains('open'))) findById(drawnTree!, `open-${RH_NOTES}`)!.click();
      await settled();
      await settled();
      // 1. User slightly scrolled past description (scrollTop = 60 -> desc.top = 92 < 140): initial short "Comparing…" fits with description, so reveal pulls description into view!
      scrollTop = 60;
      frames.length = 0;
      findById(drawnTree!, `line-${RH_NOTES}-claude-cli`)!.click();
      flushFrames();
      await settled();
      const descAfterOpen = findNode(drawnTree!, el => el.classList.contains('details-head'))!.getBoundingClientRect();
      assert.ok(descAfterOpen.top >= 140 - 1, `short ask pulls description below 40px sticky head when it fits (got top=${descAfterOpen.top})`);
      // 2. Async fresh detail expands ask from 36px to 200px (bottom 500 - scrollTop > 420!): recheck scrolls down so BOTH toolHead (top >= 140) and expanded ask (bottom <= 420) stay in view!
      resolveFreshDetail?.(fullDetail);
      await settled();
      flushFrames();
      await settled();
      const claudeAfter = lineFor(drawnTree!, 'Claude Code');
      const headRect = findNode(claudeAfter, el => el.classList.contains('details-tool-head'))!.getBoundingClientRect();
      const askRect = findNode(claudeAfter, el => el.classList.contains('uninstall-ask'))!.getBoundingClientRect();
      assert.ok(headRect.top >= 140 - 1, `Claude Code toolHead stays below 40px sticky head (got top=${headRect.top})`);
      assert.ok(askRect.bottom <= 420 + 1, `expanded Take apart ask stays inside list viewport bottom (got bottom=${askRect.bottom})`);
      // 3. User scroll while "Comparing…" cancels post-expansion recheck (never fights user scroll).
      findById(drawnTree!, `take-apart-${RH_NOTES}-claude-cli-cancel`)!.click();
      await settled();
      scrollTop = 10;
      frames.length = 0;
      findById(drawnTree!, `line-${RH_NOTES}-claude-cli`)!.click();
      flushFrames();
      await settled();
      const userScrolledTo = scrollTop + 25;
      scrollTop = userScrolledTo;
      resolveFreshDetail?.(fullDetail);
      await settled();
      flushFrames();
      await settled();
      assert.equal(scrollTop, userScrolledTo, 'manual user scroll cancels pending Harnesses ask recheck');
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      document.querySelector = prevQuery;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
      nextPluginDetail = origDetail;
      nextPlugins = origPlugins;
      market.asking = undefined;
    }
  });
});

test('W23-4: Plugin or its items heading vs Whole plugin, clickable Install in aloneIn and Codex agent paths, and kept-off unplugged-plug icon across all three wholeCell branches', async () => {
  await withReleaseHelper(async () => {
    // 1. Mixed-tool table renders "Plugin or its items"; all-native table renders "Whole plugin".
    releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
    const mixedTree = await openedIn(RH_REVIEWER);
    assert.deepEqual(findAll(mixedTree, el => el.classList.contains('details-tools-col')).map(textOf), ['Plugin or its items', 'This agent']);

    // Codex agent row: clickable Install box beside Put only, hover stating Codex doesn't load a plugin's agents and release-reviewer uses its own switch.
    const codexAgentLine = lineFor(mixedTree, 'Codex');
    const codexAgentBox = boxIn(codexAgentLine)!;
    assert.ok(codexAgentBox, 'Codex agent row draws clickable Install box instead of dash');
    assert.equal(codexAgentBox.attrs['aria-checked'], 'false');
    assert.equal('disabled' in codexAgentBox.attrs, false);
    assert.equal(textOf(findNode(codexAgentBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
    assert.equal(textOf(findNode(codexAgentBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
    assert.match(codexAgentBox.attrs.title ?? '', /Codex doesn’t load a plugin’s agents, so installing release-helper won’t bring release-reviewer there; use its switch first to place it alone\./);

    // 2. Canonical aloneIn (Copilot CLI with release-notes placed alone): clickable mixed ('some') Install box, and unticked Install when switched off there.
    releaseHelper({ ...notesItem(['copilot-cli'], ['codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
    const aloneOnTree = await openedIn('skills-release-notes');
    const copAloneBox = boxIn(lineFor(aloneOnTree, 'Copilot CLI'))!;
    assert.ok(copAloneBox, 'canonical aloneIn Copilot CLI renders clickable Install box instead of dash');
    assert.equal(copAloneBox.attrs['aria-haspopup'], 'dialog');
    assert.equal('disabled' in copAloneBox.attrs, false);
    assert.equal(textOf(copAloneBox), 'Add more…');
    assert.equal(findById(aloneOnTree, 'enable-skills-release-notes-copilot-cli')?.attrs['aria-checked'], 'true');

    // Switched Off in Copilot CLI (still in aloneIn, item On in Codex): clickable unticked Install box.
    releaseHelper({ ...notesItem(['codex-cli'], ['copilot-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'], 'codex-cli': ['skill:release-notes'] } });
    const aloneOffTree = await openedIn('skills-release-notes');
    const copOffBox = boxIn(lineFor(aloneOffTree, 'Copilot CLI'))!;
    assert.ok(copOffBox, 'switched-off aloneIn Copilot CLI still renders clickable Install box');
    assert.equal(copOffBox.attrs['aria-haspopup'], 'dialog');
    assert.equal('disabled' in copOffBox.attrs, false);
    assert.equal(textOf(copOffBox), 'Add more…');

    // All-native managed tools -> heading says "Whole plugin".
    const nativeOnlyTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
    state.home = {
      ...state.home!,
      readId: ++releaseHelperReads,
      sync: { ...state.home!.sync, managed: nativeOnlyTools, present: nativeOnlyTools },
      skills: { ...state.home!.skills, tools: nativeOnlyTools },
      agents: { ...state.home!.agents, tools: nativeOnlyTools },
      mcp: { ...state.home!.mcp, tools: nativeOnlyTools },
    } as HomeView;
    const nativeTree = await openedIn('skills-release-notes');
    assert.deepEqual(findAll(nativeTree, el => el.classList.contains('details-tools-col')).map(textOf), ['This skill', 'Plugin']);

    // 3. Kept-off unplugged-plug icon (.cell-not-brought + unplug icon, aria-checked="false") across all 3 wholeCell branches:
    const hasUnplug = (box: FakeNode | undefined) => !!box
      && box.attrs['aria-checked'] === 'false'
      && !!findNode(box, el => el.classList.contains('cell-not-brought'))
      && !!findNode(box, el => el.tag === 'svg' && (((el as unknown as { innerHTML?: string }).innerHTML) ?? '').includes(icons.unplug));

    // (a) let-in clickable button (listed kept-off in Claude Code on Library)
    releaseHelper({ claudeOff: true });
    const letInBox = boxIn(lineFor(await openedIn(RH_NOTES), 'Claude Code'));
    assert.equal(textOf(letInBox), 'Turn on plugin…');
    assert.equal('disabled' in letInBox!.attrs, false, 'let-in button remains enabled');

    // (b) through-tool turn (unlisted kept-off in Claude Code on Claude Code's tab)
    releaseHelper({ claudeOff: true, unlisted: true });
    const turnBox = boxIn(lineFor(await openedIn(RH_NOTES, { tool: 'claude-cli', kind: 'skills' }), 'Claude Code'));
    assert.equal(textOf(turnBox), 'Turn on plugin…');
    assert.equal('disabled' in turnBox!.attrs, false, 'through-tool turn remains enabled');

    // (c) installed read-only fallback (unlisted kept-off in Claude Code on Library)
    const roBox = boxIn(lineFor(await openedIn(RH_NOTES), 'Claude Code'));
    assert.equal(hasUnplug(roBox), true, 'installed read-only kept-off fallback renders dotted unplugged-plug box with aria-checked=false');
    assert.equal('disabled' in roBox!.attrs, true, 'read-only fallback stays disabled');
  });
});

test('W23-4: Cross-tab Take apart on Codex Skills tab (canonical & plugin-only), conditional closed-row hover, and Confirm/Undo focus recovery', async () => {
  await withLiveLibraryDom(async () => {
    const origDetail = nextPluginDetail, origTurn = nextTurnPlugin, origUndo = nextUndoPluginTurn, origRefresh = nextRefresh, origPlugins = nextPlugins;
    nextPlugins = undefined;
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true, version: '0.4.1',
      skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
      commands: [], agents: [named('release-reviewer', 'agents/release-reviewer.md')],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
      offeredItems: [
        { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
        { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
        { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
      ],
      installed: {
        'claude-cli': {
          skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
          commands: [], agents: [named('release-reviewer', 'agents/release-reviewer.md')],
          instructions: [], hooks: [], mcpServers: [], lspServers: [], version: '0.4.1',
        },
      },
    };
    nextPluginDetail = async () => detail;
    try {
      // 1. Closed-row hover on Claude Code's Skills tab mentions taking the plugin apart conditionally.
      releaseHelper();
      Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 980, outcome: undefined, busy: undefined });
      const claudeTab = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
      const claudeRow = findAll(claudeTab, el => el.classList.contains('ov-plugin-row') && (el.attrs['data-key'] ?? '').includes('release-notes'))[0]!;
      const closedHover = findNode(claudeRow, el => el.classList.contains('tab-state'))!.attrs.title ?? '';
      assert.match(closedHover, /Open this row for plugin controls and to see whether release-helper can be taken apart here\./);
      assert.doesNotMatch(closedHover, /has no switch for a single skill/);

      // 2. Plugin-only row opened on Copilot CLI's Skills tab (plugin also installed in Copilot CLI) triggers detail read and renders Take apart switch on Claude Code's line.
      releaseHelper({ copilot: 'whole', except: ['codex-cli', 'pi-cli', 'opencode-cli'] });
      await loadPlugins(true, state.home!.readId);
      market.details.clear();
      Object.assign(state, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: 981, outcome: undefined, busy: undefined, wide: false });
      setRenderer(() => keepingFocus(() => { drawnTree = itemsTable('skills', 'copilot-cli') as unknown as FakeNode; }));
      drawnTree = itemsTable('skills', 'copilot-cli') as unknown as FakeNode;
      if (!findNode(drawnTree, el => el.attrs['data-key'] === RH_NOTES && el.classList.contains('open'))) findById(drawnTree, `open-${RH_NOTES}`)!.click();
      await settled();
      await settled();
      const pluginCopilotSw = findById(drawnTree!, `line-${RH_NOTES}-claude-cli`);
      assert.equal(pluginCopilotSw?.attrs.role, 'switch', 'plugin-only row opened on non-Claude tab offers Take apart switch on Claude Code’s line');

      // 2b. Personal/unlinked row in Codex that also comes through Claude Code's plugin (rowSurvivesUninstall === false) still triggers detail read on Codex's tab!
      const personalInCodex = makeFact('release-notes', { on: true, except: ['copilot-cli', 'pi-cli', 'opencode-cli'], copies: { 'codex-cli': makeCopy('release-notes') },
        plugin: { 'claude-cli': { plugin: 'release-helper', marketplace: 'team', name: 'release-notes' } },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['codex-cli'], ownCopy: [] } });
      releaseHelper({ skills: [personalInCodex], library: { 'release-notes': { ...makeItem('release-notes', true, ['copilot-cli', 'pi-cli', 'opencode-cli']), hash: 'h-release-notes', applied: { 'codex-cli': 'h-release-notes' } } } });
      await loadPlugins(true, state.home!.readId);
      market.details.clear();
      Object.assign(state, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills', visit: 9815, outcome: undefined, busy: undefined, wide: false });
      setRenderer(() => keepingFocus(() => { drawnTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode; }));
      drawnTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
      if (!findNode(drawnTree, el => el.attrs['data-key'] === 'skills-release-notes' && el.classList.contains('open'))) findById(drawnTree, 'open-skills-release-notes')!.click();
      await settled();
      await settled();
      assert.equal(findById(drawnTree!, 'line-skills-release-notes-claude-cli')?.attrs.role, 'switch', 'unlinked row on Codex tab still triggers Claude detail read and Take apart switch');

      // 3. Canonical row (release-notes placed alone in Codex) opened on Codex's Skills tab: Take apart switch -> Confirm via keyboard -> focus recovers to Claude's inline Undo (not BODY!), then Undo recovers focus to enabled control!
      releaseHelper({ ...notesItem(['codex-cli'], ['copilot-cli', 'pi-cli', 'opencode-cli']), alone: { 'codex-cli': ['skill:release-notes'] } });
      await loadPlugins(true, state.home!.readId);
      market.details.clear();
      Object.assign(state, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills', visit: 982, outcome: undefined, busy: undefined, wide: false });
      setRenderer(() => keepingFocus(() => { drawnTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode; }));
      drawnTree = itemsTable('skills', 'codex-cli') as unknown as FakeNode;
      if (!findNode(drawnTree, el => el.attrs['data-key'] === 'skills-release-notes' && el.classList.contains('open'))) findById(drawnTree, 'open-skills-release-notes')!.click();
      await settled();
      await settled();
      const canonSw = findById(drawnTree!, 'line-skills-release-notes-claude-cli')!;
      assert.equal(canonSw.attrs.role, 'switch', 'canonical row on Codex tab offers Take apart switch on Claude Code’s line');
      canonSw.focus();
      canonSw.click();
      await settled();
      await settled();
      const confirmBtn = findById(drawnTree!, 'take-apart-skills-release-notes-claude-cli-confirm')!;
      assert.ok(confirmBtn && !('disabled' in confirmBtn.attrs), 'Take apart confirm button enabled after fresh reads');
      const takenHome = {
        ...state.home!,
        readId: ++releaseHelperReads,
        pluginItems: [],
        skills: {
          ...state.home!.skills,
          items: [makeFact('release-notes', { on: true, except: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'], copies: { 'codex-cli': makeCopy('release-notes') }, fromSource: { link: pluginLink('release-helper', 'team') },
            plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['codex-cli'], ownCopy: [] } })],
        },
      } as HomeView;
      const claudeOp = { source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'claude-cli' as HarnessId };
      nextTurnPlugin = async () => ({
        done: [
          { ...claudeOp, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] } },
          { ...claudeOp, action: 'install-items', part: { kind: 'skill', name: 'changelog-check' }, report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Put.', runs: [] } },
        ],
        before: null,
        back: [{ ...claudeOp, action: 'install' }],
      });
      nextRefresh = async () => takenHome;
      confirmBtn.focus();
      confirmBtn.click();
      await settled();
      await settled();
      assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'line-undo-skills-release-notes-claude-cli', 'Confirm unmount carries focus to Claude Code’s inline Undo on Codex’s tab');

      // Keyboard Undo on Claude's inline Undo recovers focus to an enabled control (never BODY).
      const beforeUndoHome = { ...state.home!, readId: ++releaseHelperReads } as HomeView;
      nextUndoPluginTurn = async () => ({
        done: [{ ...claudeOp, action: 'install', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Back.', runs: [] } }],
      });
      nextRefresh = async () => beforeUndoHome;
      const undoBtn = findById(drawnTree!, 'line-undo-skills-release-notes-claude-cli')!;
      undoBtn.focus();
      undoBtn.click();
      await settled();
      await settled();
      const afterUndoFocus = document.activeElement as unknown as FakeNode | null;
      assert.ok(afterUndoFocus && afterUndoFocus.attrs.id && !('disabled' in afterUndoFocus.attrs), `focus after Undo lands on an enabled control (got ${afterUndoFocus?.attrs.id ?? 'BODY'})`);
    } finally {
      nextPluginDetail = origDetail; nextTurnPlugin = origTurn; nextUndoPluginTurn = origUndo; nextRefresh = origRefresh; nextPlugins = origPlugins;
      retire('release-helper');
      market.asking = undefined;
    }
  });
});

test('W23-4: Canonical Pi Put all near viewport bottom reveals result inline and focuses line Undo; scrolled away falls back to header and focuses outcome-undo; intentional focus stays put', async () => {
  await withLiveLibraryDom(async () => {
    const origTurn = nextTurnPlugin, origRefresh = nextRefresh, origPlugins = nextPlugins;
    const prevQuery = document.querySelector;
    const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
    nextPlugins = undefined;
    try {
      releaseHelper({ ...notesItem(['copilot-cli'], ['codex-cli', 'pi-cli', 'opencode-cli']), alone: { 'copilot-cli': ['skill:release-notes'] } });
      await loadPlugins(true, state.home!.readId);
      Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 985, outcome: undefined, busy: undefined, wide: false });
      noClicks();
      let scrollTop = 0;
      const applyPiRects = (piHeadTop: number, piResBottom: number) => {
        const scroller = findNode(drawnTree!, el => el.classList.contains('scroll'))!;
        Object.defineProperty(scroller, 'scrollTop', {
          configurable: true,
          get: () => scrollTop,
          set: (v: number) => { scrollTop = Math.max(0, v); },
        });
        scroller.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300, left: 0, right: 800, width: 800 });
        const row = findNode(drawnTree!, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-release-notes');
        const opened = row?.closest('.ov-opened');
        if (row) row.getBoundingClientRect = () => ({ top: 100, bottom: 140, height: 40, left: 0, right: 800, width: 800 });
        if (opened) opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? (row ?? null) : null);
        const piLine = lineFor(drawnTree!, 'Pi');
        if (piLine) {
          const head = findNode(piLine, el => el.classList.contains('details-tool-head'));
          if (head) head.getBoundingClientRect = () => ({ top: piHeadTop - scrollTop, bottom: piHeadTop + 32 - scrollTop, height: 32, left: 0, right: 800, width: 800 });
          const res = findNode(piLine, el => el.classList.contains('details-tool-result'));
          if (res) res.getBoundingClientRect = () => ({ top: piHeadTop + 36 - scrollTop, bottom: piResBottom - scrollTop, height: piResBottom - (piHeadTop + 36), left: 0, right: 800, width: 800 });
        }
      };
      let piHeadTop = 356, piResBottom = 428;
      setRenderer(() => keepingFocus(() => {
        const headerOutcome = outcomeBand() as unknown as FakeNode | null;
        const headerWrap = makeElement('div');
        headerWrap.attrs = { id: 'header' };
        if (headerOutcome) headerWrap.append(headerOutcome);
        const page = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
        const root = makeElement('div');
        root.append(headerWrap, page);
        drawnTree = root;
        applyPiRects(piHeadTop, piResBottom);
      }));
      (globalThis as Record<string, unknown>).getComputedStyle = (el: FakeNode) => ({ position: el.classList?.contains('open') ? 'sticky' : 'static', scrollMarginTop: '8px' });
      document.querySelector = ((sel: string) => {
        if (sel.includes('data-result=')) return findNode(drawnTree!, el => !!el.attrs['data-result']) ?? null;
        if (sel.includes('.ov-row[data-key=')) return findNode(drawnTree!, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-release-notes') ?? null;
        return null;
      }) as typeof document.querySelector;
      rerender();
      if (!findNode(drawnTree!, el => el.attrs['data-key'] === 'skills-release-notes' && el.classList.contains('open'))) findById(drawnTree!, 'open-skills-release-notes')!.click();
      await settled();

      const piOp = { source: '/market', marketName: 'team', plugin: 'release-helper', tool: 'pi-cli' as HarnessId };
      nextTurnPlugin = async () => ({
        done: [{ ...piOp, action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: '2 skills and 1 agent are on in Pi.', runs: [] } }],
        before: null,
        back: [{ ...piOp, action: 'items-back', items: [], tools: ['pi-cli'] }],
      });
      const afterPiHome = { ...state.home!, readId: ++releaseHelperReads } as HomeView;
      nextRefresh = async () => afterPiHome;

      // 1. Pi's tool head in sight [356..388] inside [140..400], result overflows [392..428]: reveals inline & focuses line-undo!
      const piAll = findById(drawnTree!, 'line-all-skills-release-notes-pi-cli')!;
      piAll.focus();
      confirmScope(piAll);
      await settled();
      assert.equal(state.outcome, undefined, 'Pi result stays inline on Pi’s visible line instead of header fallback');
      assert.ok(scrollTop > 0, 'scroll container moved down just enough to reveal Pi’s newly drawn result');
      assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'line-undo-skills-release-notes-pi-cli', 'focus lands on Pi’s inline Undo');

      // 2. Scrolled away (Pi tool head above sticky top: top = 90 < 140): falls back to header and focuses #outcome-undo (not BODY)!
      retire('release-helper');
      scrollTop = 0;
      piHeadTop = 90; piResBottom = 158;
      rerender();
      const piAll2 = findById(drawnTree!, 'line-all-skills-release-notes-pi-cli')!;
      piAll2.focus();
      confirmScope(piAll2);
      await settled();
      assert.ok((state.outcome as { text?: string } | undefined)?.text?.includes('Pi'), 'scrolled-away Pi line still falls back to header');
      assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'outcome-undo', 'header fallback focuses enabled #outcome-undo instead of BODY');

      // 3. Intentional focus move while running preserves the user's focus (#find).
      retire('release-helper');
      state.outcome = undefined;
      scrollTop = 0;
      piHeadTop = 356; piResBottom = 428;
      rerender();
      let finishPi!: () => void;
      nextTurnPlugin = () => new Promise(resolve => {
        finishPi = () => resolve({
          done: [{ ...piOp, action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: '2 skills and 1 agent are on in Pi.', runs: [] } }],
          before: null,
          back: [{ ...piOp, action: 'items-back', items: [], tools: ['pi-cli'] }],
        });
      });
      const piAll3 = findById(drawnTree!, 'line-all-skills-release-notes-pi-cli')!;
      piAll3.focus();
      confirmScope(piAll3);
      await settled();
      const findBox = findById(drawnTree!, 'find')!;
      findBox.focus();
      finishPi();
      await settled();
      assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'find', 'intentional focus move to #find is preserved');
    } finally {
      document.querySelector = prevQuery;
      if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
      else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
      nextTurnPlugin = origTurn; nextRefresh = origRefresh; nextPlugins = origPlugins;
      retire('release-helper');
    }
  });
});

test('W23-4: Claude Code Skills tab collapsed Off row shows pre-click OpenCode note, control row omits it, and Files view shares single footer, drops duplicate OpenCode tag, and labels pinned reader Open in Files', async () => {
  await withReleaseHelper(async () => {
    const sharedOff = makeFact('bench-runner', { on: false, readBy: { 'claude-cli': ['opencode-cli'] } });
    const plainOff = makeFact('quiet-off', { on: false });
    const syncedSkill = makeFact('code-review', {
      on: true,
      copies: { 'claude-cli': makeCopy('code-review', 'h-cr'), 'copilot-cli': makeCopy('code-review', 'h-cr') },
      loads: { 'opencode-cli': { folder: 'code-review', name: 'code-review', skillFile: '/home/.claude/skills/code-review/SKILL.md', in: 'claude-cli', switchedOff: false } },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
      readsFrom: { 'opencode-cli': 'claude-cli' },
      readBy: { 'claude-cli': ['opencode-cli'] },
      plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['claude-cli', 'copilot-cli'], ownCopy: [] },
    });
    const ownCopySkill = makeFact('a11y-check', {
      on: false,
      copies: { 'pi-cli': makeCopy('a11y-check', 'h-pi-own') },
      plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: [], ownCopy: ['pi-cli'] },
    });
    releaseHelper({
      skills: [sharedOff, plainOff, syncedSkill, ownCopySkill],
      library: {
        'bench-runner': makeItem('bench-runner', false),
        'quiet-off': makeItem('quiet-off', false),
        'code-review': { ...makeItem('code-review', true), hash: 'h-cr', applied: { 'claude-cli': 'h-cr', 'copilot-cli': 'h-cr' } },
        'a11y-check': { ...makeItem('a11y-check', false), hash: 'h-stored' },
      },
    });
    state.home = {
      ...state.home!,
      readId: ++releaseHelperReads,
      snapshots: [{ harness: 'pi-cli', skills: [{ folder: 'a11y-check', directory: '/home/.pi/agent/skills/a11y-check', realDirectory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' }] }],
    } as unknown as HomeView;

    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 988, outcome: undefined, busy: undefined });
    const claudeClosed = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const rowTagsOf = (tree: FakeNode, key: string) => findAll(findNode(tree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === key)!, el => el.classList.contains('row-tag')).map(textOf);
    assert.deepEqual(rowTagsOf(claudeClosed, 'skills-bench-runner'), [], 'collapsed Off row on Claude Code Skills tab omits repeated OpenCode note');
    assert.match(textOf(findNode(findAll(claudeClosed, el => el.dataset.section === 'off')[0]!, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads some of them too/);
    assert.deepEqual(rowTagsOf(claudeClosed, 'skills-quiet-off'), [], 'control row without readers shows no reader tag');
    const claudeOpen = await openedIn('skills-bench-runner', { tool: 'claude-cli', kind: 'skills' });
    assert.deepEqual(rowTagsOf(claudeOpen, 'skills-bench-runner'), [], 'opened Off row deduplicates note already shown on Claude Code line');

    // 2. Files view: drops duplicate "Also read by OpenCode" when OpenCode renders "Via Claude", and puts Versions + Where each copy is + Delete… in ONE .details-folds footer (no .files-tail).
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'files', item: 'code-review', visit: 989 });
    const filesTree = skillsBrowser(() => ({ where: [h('div.copy-entry', {}, 'Claude path')], contents: [] }), () => {}) as unknown as FakeNode;
    const claudeLineInFiles = lineFor(filesTree, 'Claude Code');
    const openCodeLineInFiles = lineFor(filesTree, 'OpenCode');
    assert.equal(textOf(openCodeLineInFiles).includes('Via Claude'), true, 'OpenCode line renders Via Claude in Files view');
    assert.equal(textOf(claudeLineInFiles).includes('Also read by OpenCode'), false, 'Files view drops duplicate Also read by OpenCode on Claude Code line');
    assert.equal(findAll(filesTree, el => el.classList.contains('files-tail')).length, 0, 'non-differing Files view omits separate .files-tail');
    const folds = findNode(filesTree, el => el.classList.contains('details-folds'))!;
    assert.ok(folds, 'Files view renders single .details-folds footer');
    assert.ok(findNode(folds, el => el.attrs.id === 'versions-fold-skills-code-review'), 'Versions fold is inside .details-folds');
    assert.ok(findNode(folds, el => el.tag === 'details' && el.classList.contains('details-paths')), 'Where each copy is fold is inside .details-folds');
    assert.ok(findNode(folds, el => el.attrs.id === 'delete-skills-code-review'), 'Delete… is inside .details-folds');

    // 3. Pinned own-copy reader on opened Library row labels Files link "Open in Files" (not "Browse skill files").
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 990 });
    const openA11y = await openedIn('skills-a11y-check');
    const ownBtn = findById(openA11y, 'file-skills-a11y-check-own-pi-cli')!;
    assert.ok(ownBtn, 'own-copy file mark drawn on Pi line');
    ownBtn.click();
    await settled();
    const readerTree = libraryTable() as unknown as FakeNode;
    const filesBtn = findById(readerTree, 'files-skills-a11y-check')!;
    assert.equal(textOf(filesBtn), 'Open in Files', 'pinned own-copy reader uses Open in Files');
  });
});

test('W23-R1 #10: Guarded reverse row-handoff under Library Find keeps restored PluginRow open with inline Undo result and focus', async () => {
  installFiveToolFixture();
  const baseHome = app.home!;
  const origTurn = nextTurnPlugin, origUndo = nextUndoPluginTurn, origRefresh = nextRefresh, origPlugins = nextPlugins, origSearch = nextSearch;
  try {
    retire('release-helper');
    app.outcome = undefined;
    await withLiveLibraryDom(async () => {
      const pluginInstall = {
        tool: 'claude-cli' as const, plugin: 'release-helper', marketName: 'team', source: '/team-mkt', listed: true, version: '0.4.1',
        items: [{ kind: 'skill' as const, name: 'release-notes', keyName: 'release-notes', description: 'Drafts release notes.' }],
      };
      const canonicalItem = {
        key: 'release-notes', name: 'release-notes', description: 'Drafts release notes.', kind: 'skills' as const,
        copies: { 'copilot-cli': 'h1' }, hashes: { 'copilot-cli': 'h1' }, state: { 'copilot-cli': 'synced' as const },
        fromSource: { link: 'plugin:release-helper@team' },
        plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
      };
      const canonicalLib = { key: 'release-notes', name: 'release-notes', on: true, hash: 'h1', versions: [], except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'copilot-cli': 'h1' }, own: {}, source: 'p1' };
      noClicks();
      Object.assign(app, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 335, outcome: undefined, busy: undefined });
      app.home = {
        ...baseHome, readId: 335,
        pluginItems: [pluginInstall],
        skills: { ...baseHome.skills, items: [canonicalItem], library: { 'release-notes': canonicalLib } },
      } as unknown as HomeView;
      const restoredHome = {
        ...baseHome, readId: 336,
        pluginItems: [pluginInstall],
        skills: { ...baseHome.skills, items: [], library: {} },
      } as unknown as HomeView;
      const restoredRowId = 'skills-release-helper@team/release-notes';
      const copOp = { source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli' as const };
      let searchReadId = 335;
      nextSearch = async () => ({
        ready: true, home: baseHome.home, readId: searchReadId,
        rows: searchReadId < 336 ? [{ id: 'skills-release-notes' }] : [{ id: restoredRowId }],
      });
      nextTurnPlugin = async () => ({
        done: [{ ...copOp, action: 'install-items', report: { tool: 'copilot-cli', outcome: 'installed', message: 'Put.', runs: [], changed: true } }],
        before: null,
        back: [{ ...copOp, action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [{ kind: 'skill', key: 'release-notes', on: false, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], unplaced: true, placedIn: 'copilot-cli' }] }],
      });
      nextUndoPluginTurn = async () => ({
        done: [{ ...copOp, action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', report: { tool: 'copilot-cli', outcome: 'uninstalled', message: 'Out.', runs: [], changed: true } }],
      });
      nextRefresh = async () => app.home!;
      openKind('skills');
      const input = findById(libraryTable() as unknown as FakeNode, 'find') as (FakeNode & { oninput?: (e: unknown) => void }) | undefined;
      input!.oninput!({ target: { value: 'release-notes' } });
      await settled();
      findById(libraryTable() as unknown as FakeNode, 'open-skills-release-notes')!.click();
      await settled();
      turnFromLine({ home: baseHome.home, source: '/team-mkt', marketName: 'team', plugin: 'release-helper', tool: 'copilot-cli', act: 'place', only: { kind: 'skill', key: 'release-notes' }, item: { kind: 'skill', name: 'release-notes' } });
      await settled();
      const undoBtn = findById(libraryTable() as unknown as FakeNode, 'line-undo-skills-release-notes-copilot-cli')!;
      assert.ok(undoBtn, 'inline Undo rendered under Find');
      undoBtn.focus();
      let finishPlugins!: (v: unknown) => void;
      nextRefresh = async () => {
        searchReadId = 336;
        setTimeout(() => { searchPublished?.(); }, 0);
        return restoredHome;
      };
      nextPlugins = () => new Promise(resolve => { finishPlugins = resolve; });
      undoBtn.click();
      await new Promise(done => setTimeout(done, 15));
      finishPlugins({ home: baseHome.home, tools: ['claude-cli', 'copilot-cli'], clis: {}, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces: [] });
      await settled();
      const tree = libraryTable() as unknown as FakeNode;
      const restoredRow = findAll(tree, el => el.classList.contains('ov-row') && (el.attrs['data-key'] ?? '').includes('release-helper@team/release-notes'))[0];
      assert.ok(restoredRow, 'restored plugin-only row is drawn under Find');
      assert.equal(restoredRow.attrs['aria-expanded'], 'true', 'reverse row-handoff keeps restored plugin-only row expanded under Find');
      assert.ok(findAll(tree, el => el.attrs['data-result'] === 'copilot-cli:skill:release-notes').length > 0, 'Undo result renders inline under Find');
      assert.equal(app.outcome, undefined, 'Undo result does not fall back to Library header under Find');
    });
  } finally {
    nextTurnPlugin = origTurn; nextUndoPluginTurn = origUndo; nextRefresh = origRefresh; nextPlugins = origPlugins; nextSearch = origSearch;
    const input = findById(libraryTable() as unknown as FakeNode, 'find') as (FakeNode & { oninput?: (e: unknown) => void }) | undefined;
    input?.oninput?.({ target: { value: '' } });
    retire('release-helper');
    app.home = baseHome;
  }
});

test('W23-4 R1 #1: same-named marketplaces qualify Codex agent Install dispatch and Copilot standalone installed state by canonical source', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins, origTurn = nextTurnPlugin, origRefresh = nextRefresh;
    nextPlugins = undefined;
    const dispatched: unknown[][] = [];
    const baseComponents = { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
    const mkEntry = (source: string, id: string, opts: { linked?: boolean; claudeVersion?: string; copilotVersion?: string }) => ({
      source, name: 'team', origins: ['central-knot'], sourceLabel: source, kind: 'folder',
      plugins: [{ name: 'release-helper', displayName: 'Release Helper', description: '', components: baseComponents }],
      states: {
        'release-helper': {
          ...(opts.claudeVersion ? { 'claude-cli': { state: 'installed', path: `/home/.claude/plugins/${id}`, version: opts.claudeVersion } } : {}),
          ...(opts.copilotVersion ? { 'copilot-cli': { state: 'installed', path: `/home/.copilot/plugins/${id}`, version: opts.copilotVersion } } : {}),
        },
      },
      switches: {
        'release-helper': {
          entry: { id, source, marketName: 'team', plugin: 'release-helper', on: true, except: ['codex-cli', 'pi-cli', 'opencode-cli', ...(opts.copilotVersion ? [] : ['copilot-cli']), ...(opts.claudeVersion ? [] : ['claude-cli'])] },
          tools: {
            'claude-cli': { wanted: !!opts.claudeVersion, has: opts.claudeVersion ? 'whole' : 'none', takes: true },
            'copilot-cli': { wanted: !!opts.copilotVersion, has: opts.copilotVersion ? 'whole' : 'none', takes: true },
            'codex-cli': { wanted: false, has: 'none', takes: true },
            'pi-cli': { wanted: false, has: 'none', takes: true },
            'opencode-cli': { wanted: false, has: 'none', takes: true },
          },
        },
      },
      ...(opts.linked ? {
        items: {
          'release-helper': {
            lines: [
              { kind: 'agent', key: 'release-reviewer', state: 'linked' },
              { kind: 'skill', key: 'release-notes', state: 'linked' },
            ],
            on: {}, of: {},
          },
        },
      } : {}),
    });
    const bClaude = {
      tool: 'claude-cli' as const, plugin: 'release-helper', source: '/market', marketName: 'team', version: '9.9.9', off: false, listed: true,
      items: [{ kind: 'skill' as const, name: 'release-notes', description: 'B skill.', path: 'skills/release-notes', keyName: 'release-notes' }],
      hooks: [],
    } as unknown as NonNullable<HomeView['pluginItems']>[number];
    const bCopilot = {
      tool: 'copilot-cli' as const, plugin: 'release-helper', source: '/market', marketName: 'team', version: '9.9.9', off: false, listed: true,
      items: [{ kind: 'skill' as const, name: 'release-notes', description: 'B skill.', path: 'skills/release-notes', keyName: 'release-notes' }],
      hooks: [],
    } as unknown as NonNullable<HomeView['pluginItems']>[number];
    const agentFact = {
      ...makeFact('release-reviewer', {
        on: true,
        copies: { 'pi-cli': makeCopy('release-reviewer', 'h-rev') },
        fromSource: { link: 'plugin:release-helper@team' },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] },
      }),
    };
    const skillFact = makeFact('release-notes', {
      on: true,
      copies: { 'copilot-cli': makeCopy('release-notes', 'h-notes') },
      fromSource: { link: 'plugin:release-helper@team' },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['copilot-cli'], ownCopy: [] },
    });
    try {
      const home = makeFiveToolHome([skillFact], {
        'release-notes': { ...makeItem('release-notes', true, ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli']), hash: 'h-notes', source: 'rh-a', applied: { 'copilot-cli': 'h-notes' } },
      }, [bClaude, bCopilot]);
      state.home = {
        ...home,
        readId: ++releaseHelperReads,
        agents: {
          ...home.agents,
          tools: FIVE,
          items: [agentFact],
          library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-rev', source: 'rh-a', applied: { 'pi-cli': 'h-rev' } } },
        },
        profiles: { profiles: [], plugins: [{ id: 'rh-a', plugin: 'release-helper', marketName: 'team', on: true, alone: { 'copilot-cli': ['skill:release-notes'] } }] },
      } as unknown as HomeView;
      pluginsView = {
        home: state.home.home, tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
        marketplaces: [
          mkEntry('/market-a', 'rh-a', { linked: true }),
          mkEntry('/market', 'rh-b', { claudeVersion: '9.9.9', copilotVersion: '9.9.9' }),
        ],
      } as unknown as PluginsView;
      market.read.gen++;
      market.read.data = pluginsView;
      market.read.state = 'ready';
      await loadPlugins(true, state.home.readId);

      nextTurnPlugin = async (...args) => {
        dispatched.push(args);
        return { done: [{ tool: args[3] as HarnessId, plugin: 'release-helper', report: { tool: args[3] as HarnessId, outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }], back: [] };
      };
      nextRefresh = async () => state.home!;

      // A. Canonical agent linked to A (/market-a) with B (/market) installed in Claude Code and Codex empty: Codex Install dispatches to A, never B.
      const agentTree = await openedIn('agents-release-reviewer');
      const codexBox = boxIn(lineFor(agentTree, 'Codex'))!;
      assert.ok(codexBox, 'Codex renders Install box on A’s canonical agent');
      assert.equal(textOf(findNode(codexBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(codexBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
      codexBox.click();
      await settled();
      assert.equal(dispatched.length, 1, 'Codex Install dispatched one turnPlugin call');
      assert.equal(dispatched[0]![0], '/market-a', 'Codex Install dispatches to canonical marketplace A (/market-a), never B (/market)');
      assert.equal(dispatched[0]![1], 'release-helper');
      assert.equal(dispatched[0]![3], 'codex-cli');

      // B. Canonical skill placed alone in Copilot CLI linked to A (/market-a) while ONLY B (/market, 9.9.9) is installed in Copilot CLI:
      // must NOT render B's 9.9.9 version or read-only checked box; offers clickable mixed Install for A (/market-a).
      const skillTree = await openedIn('skills-release-notes');
      const copBox = boxIn(lineFor(skillTree, 'Copilot CLI'))!;
      assert.ok(copBox, 'Copilot CLI renders box on A’s standalone skill');
      assert.equal((copBox.attrs.title ?? '').includes('9.9.9'), false, 'Copilot box does not show B’s 9.9.9 version');
      assert.equal(copBox.attrs['aria-haspopup'], 'dialog');
      assert.equal('disabled' in copBox.attrs, false, 'Copilot box for A is clickable');
      assert.equal(textOf(copBox), 'Add more…');
      dispatched.length = 0;
      confirmScope(copBox);
      await settled();
      assert.equal(dispatched.length, 1, 'Copilot Install dispatched one turnPlugin call');
      assert.equal(dispatched[0]![0], '/market-a', 'Copilot Install dispatches to A (/market-a), never B (/market)');

      // C. Ambiguous control: two same-named marketplaces where NEITHER proves canonical provenance must not adopt B (/market).
      state.home = {
        ...state.home,
        readId: ++releaseHelperReads,
        skills: { ...state.home.skills, library: { 'release-notes': { ...state.home.skills.library['release-notes']!, source: 'unlisted-id' } } },
        agents: { ...state.home.agents, library: { 'release-reviewer': { ...state.home.agents.library['release-reviewer']!, source: 'unlisted-id' } } },
      } as unknown as HomeView;
      pluginsView = {
        ...pluginsView,
        marketplaces: [
          mkEntry('/market-a', 'rh-a', { linked: false }),
          mkEntry('/market', 'rh-b', { claudeVersion: '9.9.9', copilotVersion: '9.9.9' }),
        ],
      } as unknown as PluginsView;
      market.read.gen++;
      market.read.data = pluginsView;
      market.read.state = 'ready';
      await loadPlugins(true, state.home.readId);

      const ambAgentTree = await openedIn('agents-release-reviewer');
      assert.equal(boxIn(lineFor(ambAgentTree, 'Codex')), undefined, 'ambiguous two same-named marketplaces do not render Codex Install borrowing B');
      const ambSkillTree = await openedIn('skills-release-notes');
      assert.equal(boxIn(lineFor(ambSkillTree, 'Copilot CLI')), undefined, 'ambiguous two same-named marketplaces do not render B’s checked box on Copilot CLI');
    } finally {
      nextPlugins = origPlugins; nextTurnPlugin = origTurn; nextRefresh = origRefresh;
    }
  });
});

test('W23-4 Last #1a: Codex !loadsKind does not fall back to same-named marketplace B when marketplace A drops the plugin', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins, origTurn = nextTurnPlugin, origRefresh = nextRefresh;
    nextPlugins = undefined;
    const dispatched: unknown[][] = [];
    const baseComponents = { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
    const agentFact = makeFact('release-reviewer', {
      on: true,
      copies: { 'pi-cli': makeCopy('release-reviewer', 'h-rev') },
      fromSource: { link: 'plugin:release-helper@team' },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] },
    });
    try {
      const home = makeFiveToolHome([], {}, []);
      state.home = {
        ...home,
        readId: ++releaseHelperReads,
        agents: {
          ...home.agents,
          tools: FIVE,
          items: [agentFact],
          library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-rev', source: 'rh-a', applied: { 'pi-cli': 'h-rev' } } },
        },
        profiles: { profiles: [], plugins: [] },
      } as unknown as HomeView;
      pluginsView = {
        home: state.home.home, tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
        marketplaces: [
          // Marketplace A stays configured under name "team" but dropped release-helper from its catalog/entries.
          { source: '/market-a', name: 'team', origins: ['central-knot'], sourceLabel: '/market-a', kind: 'folder', plugins: [], states: {}, switches: {} },
          // Marketplace B shares name "team" and still lists release-helper.
          {
            source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: '/market', kind: 'folder',
            plugins: [{ name: 'release-helper', displayName: 'Release Helper', description: '', components: baseComponents }],
            states: { 'release-helper': {} },
            switches: {
              'release-helper': {
                entry: { id: 'rh-b', source: '/market', marketName: 'team', plugin: 'release-helper', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
                tools: {
                  'claude-cli': { wanted: false, has: 'none', takes: true },
                  'copilot-cli': { wanted: false, has: 'none', takes: true },
                  'codex-cli': { wanted: false, has: 'none', takes: true },
                  'pi-cli': { wanted: false, has: 'none', takes: true },
                  'opencode-cli': { wanted: false, has: 'none', takes: true },
                },
              },
            },
          },
        ],
      } as unknown as PluginsView;
      market.read.gen++;
      market.read.data = pluginsView;
      market.read.state = 'ready';
      await loadPlugins(true, state.home.readId);
      nextTurnPlugin = async (...args) => {
        dispatched.push(args);
        return { done: [{ tool: args[3] as HarnessId, plugin: 'release-helper', report: { tool: args[3] as HarnessId, outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }], back: [] };
      };
      nextRefresh = async () => state.home!;

      const tree = await openedIn('agents-release-reviewer');
      const codexLine = lineFor(tree, 'Codex');
      const codexBox = boxIn(codexLine);
      if (codexBox) { codexBox.click(); await settled(); }
      assert.equal(dispatched.length, 0, 'zero turnPlugin calls dispatched to /market (B)');
      assert.equal(codexBox?.attrs.id, undefined, 'when marketplace A drops release-helper, Codex does not offer Install for same-named marketplace B');
    } finally {
      nextPlugins = origPlugins; nextTurnPlugin = origTurn; nextRefresh = origRefresh;
    }
  });
});

test('W23-4 Last #1b: Codex !loadsKind does not fall back to same-named marketplace B when marketplace A is removed, while preserving an uncontested compatible single listing', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins, origTurn = nextTurnPlugin, origRefresh = nextRefresh;
    nextPlugins = undefined;
    const dispatched: unknown[][] = [];
    const baseComponents = { skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksIn: ['claude-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
    const agentFact = makeFact('release-reviewer', {
      on: true,
      copies: { 'pi-cli': makeCopy('release-reviewer', 'h-rev') },
      fromSource: { link: 'plugin:release-helper@team' },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] },
    });
    const mkListing = (source: string, id?: string) => ({
      source, name: 'team', origins: ['central-knot'], sourceLabel: source, kind: 'folder',
      plugins: [{ name: 'release-helper', displayName: 'Release Helper', description: '', components: baseComponents }],
      states: { 'release-helper': {} },
      switches: {
        'release-helper': {
          ...(id ? { entry: { id, source, marketName: 'team', plugin: 'release-helper', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] } } : {}),
          tools: {
            'claude-cli': { wanted: false, has: 'none', takes: true },
            'copilot-cli': { wanted: false, has: 'none', takes: true },
            'codex-cli': { wanted: false, has: 'none', takes: true },
            'pi-cli': { wanted: false, has: 'none', takes: true },
            'opencode-cli': { wanted: false, has: 'none', takes: true },
          },
        },
      },
    });
    try {
      const home = makeFiveToolHome([], {}, []);
      state.home = {
        ...home,
        readId: ++releaseHelperReads,
        agents: {
          ...home.agents,
          tools: FIVE,
          items: [agentFact],
          library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-rev', source: 'rh-a', applied: { 'pi-cli': 'h-rev' } } },
        },
        profiles: { profiles: [], plugins: [] },
      } as unknown as HomeView;
      // 1. Marketplace A is removed from the marketplace list; only B (/market, rh-b) remains under name "team".
      pluginsView = {
        home: state.home.home, tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
        marketplaces: [mkListing('/market', 'rh-b')],
      } as unknown as PluginsView;
      market.read.gen++;
      market.read.data = pluginsView;
      market.read.state = 'ready';
      await loadPlugins(true, state.home.readId);
      nextTurnPlugin = async (...args) => {
        dispatched.push(args);
        return { done: [{ tool: args[3] as HarnessId, plugin: 'release-helper', report: { tool: args[3] as HarnessId, outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }], back: [] };
      };
      nextRefresh = async () => state.home!;

      const removedTree = await openedIn('agents-release-reviewer');
      const removedBox = boxIn(lineFor(removedTree, 'Codex'));
      if (removedBox) { removedBox.click(); await settled(); }
      assert.equal(dispatched.length, 0, 'zero turnPlugin calls dispatched to /market (B)');
      assert.equal(removedBox?.attrs.id, undefined, 'when marketplace A is removed, Codex does not offer Install for same-named marketplace B');

      // 2. Uncontested compatible single listing (only /market-a configured, item.source unset, no conflict) still offers & dispatches Codex Install.
      state.home = {
        ...state.home,
        readId: ++releaseHelperReads,
        agents: {
          ...state.home.agents,
          library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-rev', applied: { 'pi-cli': 'h-rev' } } },
        },
      } as unknown as HomeView;
      pluginsView = { ...pluginsView, marketplaces: [mkListing('/market-a', 'rh-a')] } as unknown as PluginsView;
      market.read.gen++;
      market.read.data = pluginsView;
      market.read.state = 'ready';
      await loadPlugins(true, state.home.readId);

      const compatTree = await openedIn('agents-release-reviewer');
      const compatBox = boxIn(lineFor(compatTree, 'Codex'))!;
      assert.ok(compatBox, 'uncontested compatible single listing still offers Codex Install');
      assert.equal(textOf(findNode(compatBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(compatBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
      compatBox.click();
      await settled();
      assert.equal(dispatched.length, 1, 'uncontested compatible single listing dispatches Codex Install');
      assert.equal(dispatched[0]![0], '/market-a', 'dispatches to the sole compatible marketplace /market-a');
    } finally {
      nextPlugins = origPlugins; nextTurnPlugin = origTurn; nextRefresh = origRefresh;
    }
  });
});

test('W23-4 R1 #2: deferred Put only header fallback redraws #header Undo and focuses it after the click queue settles', async () => {
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  const prevQuery = document.querySelector;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const origTurn = nextTurnPlugin, origRefresh = nextRefresh, origPlugins = nextPlugins;
  const frames: (() => void)[] = [];
  const flushFrames = () => { for (const fn of frames.splice(0)) fn(); };
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px', getPropertyValue: () => '0' });
  (document as unknown as { querySelector: (sel: string) => FakeNode | null }).querySelector = (sel: string) => (drawnTree ? drawnTree.querySelector(sel) : null);
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;
  const drawHost = () => {
    const host = makeElement('div');
    for (const band of listResult()) {
      (band as unknown as FakeNode).parent = host;
      host.children.push(band as unknown as FakeNode);
    }
    const table = libraryTable() as unknown as FakeNode;
    table.parent = host;
    host.children.push(table);
    // Give the moved canonical row's scroll list + result geometry that cannot fit in sight so revealHandoff returns false!
    const scroller = findNode(table, el => el.classList.contains('scroll'));
    if (scroller) {
      scroller.scrollTop = 0;
      scroller.getBoundingClientRect = () => ({ top: 100, bottom: 300, height: 200, left: 0, right: 800, width: 800 });
    }
    const res = findNode(table, el => !!el.attrs['data-result']);
    if (res) res.getBoundingClientRect = () => ({ top: 650, bottom: 950, height: 300, left: 0, right: 800, width: 800 });
    drawnTree = host;
    if (document.activeElement && document.activeElement !== document.body && !drawnTree.contains(document.activeElement)) {
      (document as unknown as { activeElement: unknown }).activeElement = document.body;
    }
  };
  setRenderer(() => keepingFocus(drawHost));
  try {
    nextPlugins = undefined;
    const pluginItems = kitOnlyInClaude(961);
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 961, outcome: undefined, busy: undefined });
    openKind('skills');
    drawHost();
    const from = 'skills-kit@team/triage';
    findById(drawnTree!, `open-${from}`)!.click();
    await settled();
    nextTurnPlugin = async () => ({
      done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }],
      back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [] }],
    });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 962);

    const putBtn = findById(drawnTree!, `line-${from}-copilot-cli`)!;
    putBtn.focus();
    press(putBtn);
    await settled();
    // Click queue is now settled (acting() === false); deferred rAF callback has not run yet.
    assert.ok(frames.length > 0, 'Put only scheduled deferred revealHandoff frame');
    assert.equal(findById(drawnTree!, 'outcome-undo'), undefined, 'header Undo is not drawn before deferred fallback runs');

    // Now run deferred revealHandoff -> returns false -> triggers elsewhere() after the click queue settled!
    flushFrames();
    await settled();

    const headerUndo = findById(drawnTree!, 'outcome-undo');
    assert.ok(headerUndo, 'deferred header fallback redrew #header with #outcome-undo');
    assert.equal((document.activeElement as FakeNode | null)?.attrs?.id, 'outcome-undo', 'keyboard focus moved to rendered #outcome-undo');
    assert.equal(findNode(drawnTree!, el => !!el.attrs['data-result']), undefined, 'inline line result cleared after falling back to header');
  } finally {
    setRenderer(() => {});
    globalThis.requestAnimationFrame = prevRaf;
    nextTurnPlugin = origTurn; nextRefresh = origRefresh; nextPlugins = origPlugins;
    drawnTree = undefined;
    (document as unknown as { activeElement: unknown }).activeElement = null;
    (document as unknown as { querySelector: typeof prevQuery }).querySelector = prevQuery;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
    retire('kit');
  }
});

test('W23-4 R1 #3a: Codex plugin-only agent Install-first hover agrees with installed state (no switch promised; installed row shows Uninstall and dash)', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins;
    nextPlugins = undefined;
    try {
      // 1. Pre-click on plugin-only agent row with Codex empty: Install hover warns Codex doesn't load plugin agents and does NOT promise "still uses its own switch".
      releaseHelper();
      await loadPlugins(true, state.home!.readId);
      const before = await openedIn(RH_REVIEWER);
      const codexBefore = lineFor(before, 'Codex');
      const installBox = boxIn(codexBefore)!;
      assert.equal(textOf(findNode(installBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(installBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
      assert.equal((installBox.attrs.title ?? '').includes('still uses its own switch'), false, 'plugin-only Codex agent Install hover must not promise a post-install switch');
      assert.match(installBox.attrs.title ?? '', /Codex doesn’t load a plugin’s agents, so installing release-helper won’t bring release-reviewer there; use its switch first to place it alone\./);

      // 2. Post-install state (Install-first, agent never placed alone): Uninstall… under Plugin or its items and dash under This agent with zero switches.
      const codexInstall = {
        tool: 'codex-cli' as const, plugin: 'release-helper', source: '/market', marketName: 'team', version: '0.4.1', off: false, listed: true,
        items: [{ kind: 'skill' as const, name: 'release-notes', description: 'Drafts release notes.', path: 'skills/release-notes', keyName: 'release-notes' }],
        hooks: [],
      } as unknown as NonNullable<HomeView['pluginItems']>[number];
      state.home = { ...state.home!, readId: ++releaseHelperReads, pluginItems: [...(state.home!.pluginItems ?? []), codexInstall] } as HomeView;
      const mkt = pluginsView!.marketplaces[0]!;
      mkt.states['release-helper']!['codex-cli'] = { state: 'installed', path: '/home/.codex/plugins/release-helper', version: '0.4.1' };
      mkt.switches!['release-helper']!.tools['codex-cli'] = { wanted: true, has: 'whole', takes: true };
      market.read.gen++;
      await loadPlugins(true, state.home.readId);

      const after = await openedIn(RH_REVIEWER);
      const codexAfter = lineFor(after, 'Codex');
      assert.equal(textOf(findById(cellOf(codexAfter, 'whole')!, `uninstall-${RH_REVIEWER}-codex-cli`)!), 'Uninstall…', 'post-install Codex row shows Uninstall…');
      assert.deepEqual(wordIn(cellOf(codexAfter, 'item')), ['–', 'Codex has release-helper installed, but Codex doesn’t load a plugin’s agents.'], 'post-install Codex row shows dash under This agent');
      assert.equal(findAll(codexAfter, el => el.attrs.role === 'switch').length, 0, 'post-install plugin-only Codex row has zero switches');

      // 3. Contrast: canonical agent placed alone in Codex (aloneIn) promises "keeps its own switch" AND keeps its own Library switch after Install.
      releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] } });
      const aloneAgent = makeFact('release-reviewer', {
        on: true,
        copies: { 'codex-cli': makeCopy('release-reviewer', 'h-rev') },
        fromSource: { link: 'plugin:release-helper@team' },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['codex-cli'], ownCopy: [] },
      });
      state.home = {
        ...state.home!,
        readId: ++releaseHelperReads,
        agents: {
          ...state.home!.agents,
          tools: FIVE,
          items: [aloneAgent],
          library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli']), hash: 'h-rev', source: 'rh-id', applied: { 'codex-cli': 'h-rev' } } },
        },
      } as HomeView;
      market.read.gen++;
      await loadPlugins(true, state.home.readId);
      const aloneTree = await openedIn('agents-release-reviewer');
      const aloneBox = boxIn(lineFor(aloneTree, 'Codex'))!;
      assert.equal(aloneBox.attrs['aria-checked'], 'mixed');
      assert.match(aloneBox.attrs.title ?? '', /Codex doesn’t load a plugin’s agents; release-reviewer keeps its own switch\./);
    } finally {
      nextPlugins = origPlugins;
    }
  });
});

test('W23-4 R1 #3b: Plugin off and With plugin cards name Plugin or its items on mixed tables and Whole plugin on plugin-only tables', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins;
    nextPlugins = undefined;
    try {
      // 1. Mixed table (5 tools including Pi & OpenCode -> column header "Plugin or its items")
      releaseHelper();
      await loadPlugins(true, state.home!.readId);
      const mixedOn = await openedIn(RH_NOTES);
      assert.deepEqual(wordIn(cellOf(lineFor(mixedOn, 'Claude Code'), 'item')),
        ['With plugin', 'On in Claude Code with release-helper. Claude Code has no switch for a single skill of a plugin, so release-notes turns off with the whole plugin. Review the other items first.']);
      releaseHelper({ claudeOff: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] });
      await loadPlugins(true, state.home!.readId);
      const mixedOff = await openedIn(RH_NOTES);
      assert.deepEqual(wordIn(cellOf(lineFor(mixedOff, 'Claude Code'), 'item')),
        ['Plugin off', 'release-helper is installed in Claude Code and turned off, so release-notes is off there. Choose Turn on plugin… to review everything that comes on.']);

      // 2. Plugin-only table (only Claude Code + Copilot CLI + Codex -> column header "Whole plugin")
      const onlyNative = ['claude-cli', 'copilot-cli', 'codex-cli'] as HarnessId[];
      releaseHelper();
      state.home = { ...state.home!, readId: ++releaseHelperReads, skills: { ...state.home!.skills, tools: onlyNative }, agents: { ...state.home!.agents, tools: onlyNative }, mcp: { ...state.home!.mcp, tools: onlyNative } } as HomeView;
      pluginsView = { ...pluginsView!, tools: onlyNative };
      market.read.gen++;
      await loadPlugins(true, state.home.readId);
      const nativeOn = await openedIn(RH_NOTES);
      assert.deepEqual(findAll(findNode(nativeOn, el => el.classList.contains('details-tools-head'))!, el => el.classList.contains('details-tools-col')).map(textOf), ['This skill', 'Plugin']);
      assert.deepEqual(wordIn(cellOf(lineFor(nativeOn, 'Claude Code'), 'item')),
        ['With plugin', 'On in Claude Code with release-helper. Claude Code has no switch for a single skill of a plugin, so release-notes turns off with the whole plugin. Review the other items first.']);
      releaseHelper({ claudeOff: true, except: onlyNative });
      state.home = { ...state.home!, readId: ++releaseHelperReads, skills: { ...state.home!.skills, tools: onlyNative }, agents: { ...state.home!.agents, tools: onlyNative }, mcp: { ...state.home!.mcp, tools: onlyNative } } as HomeView;
      pluginsView = { ...pluginsView!, tools: onlyNative };
      market.read.gen++;
      await loadPlugins(true, state.home.readId);
      const nativeOff = await openedIn(RH_NOTES);
      assert.deepEqual(wordIn(cellOf(lineFor(nativeOff, 'Claude Code'), 'item')),
        ['Plugin off', 'release-helper is installed in Claude Code and turned off, so release-notes is off there. Choose Turn on plugin… to review everything that comes on.']);
    } finally {
      nextPlugins = origPlugins;
    }
  });
});

test('selective items-only mixed box offers clickable Put all items here with count sub-line on both canonical and plugin-only rows, while non-selective mixed keeps read-only count', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins;
    nextPlugins = undefined;
    try {
      // 1. Canonical Library row after Put only in Pi (selective: ['pi-cli'], 1 of 2 on in Pi): clickable mixed box sending let-in without only.
      const notes = makeFact('release-notes', {
        on: true,
        except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'],
        copies: { 'pi-cli': makeCopy('release-notes') },
        fromSource: { link: pluginLink('release-helper', 'team') },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] },
      });
      releaseHelper({
        pi: 'some',
        except: ['copilot-cli', 'codex-cli', 'opencode-cli'],
        skills: [notes],
        library: { 'release-notes': { ...makeItem('release-notes', true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']), hash: 'h-release-notes', source: 'rh-id', applied: { 'pi-cli': 'h-release-notes' } } },
      });
      pluginsView!.marketplaces[0]!.switches!['release-helper']!.entry!.selective = ['pi-cli'];
      market.read.gen++;
      await loadPlugins(true, state.home!.readId);

      const libTree = await openedIn('skills-release-notes');
      const piWhole = cellOf(lineFor(libTree, 'Pi'), 'whole')!;
      const piBox = findById(piWhole, 'line-all-skills-release-notes-pi-cli')!;
      assert.ok(piBox, 'selective canonical Pi renders clickable Put all box');
      assert.deepEqual([piBox.attrs['aria-haspopup'], 'disabled' in piBox.attrs], ['dialog', false]);
      assert.equal(textOf(piBox), 'Add more…1 of 2');
      assert.equal(textOf(findNode(piBox, el => el.classList.contains('line-box-sub'))!), '1 of 2');
      assert.equal(piBox.attrs.title, 'Review all compatible items from release-helper for Pi.');

      turnCalls.length = 0;
      nextTurnPlugin = async () => ({ done: [], before: null, back: [] });
      nextRefresh = async () => state.home!;
      confirmScope(piBox);
      await settled();
      assert.deepEqual(turnCalls[0]?.slice(0, 6), ['/market', 'release-helper', 'let-in', 'pi-cli', state.home!.home, undefined], 'clicking selective mixed box widens via let-in with no only');

      // 2. Plugin-only row (release-reviewer) while Pi is selective: clickable mixed Put all items here + 1 of 2 beside Put only switch.
      const revTree = await openedIn(RH_REVIEWER);
      const revPi = lineFor(revTree, 'Pi');
      const revBox = findById(cellOf(revPi, 'whole')!, `line-all-${RH_REVIEWER}-pi-cli`)!;
      assert.ok(revBox, 'selective plugin-only Pi renders clickable mixed box');
      assert.deepEqual([revBox.attrs['aria-checked'], 'disabled' in revBox.attrs], ['mixed', false]);
      assert.equal(textOf(findNode(revBox, el => el.classList.contains('line-box-verb'))!), 'Put all items here');
      assert.equal(textOf(findNode(revBox, el => el.classList.contains('line-box-sub'))!), '1 of 2');
      assert.equal(findById(cellOf(revPi, 'item')!, `line-${RH_REVIEWER}-pi-cli`)?.attrs.role, 'switch');

      // 3. Non-selective mixed Pi (no selective marker): read-only mixed box showing 1 of 2 count.
      delete pluginsView!.marketplaces[0]!.switches!['release-helper']!.entry!.selective;
      market.read.gen++;
      await loadPlugins(true, state.home!.readId);
      const nonSelTree = await openedIn('skills-release-notes');
      const nonSelBox = findById(cellOf(lineFor(nonSelTree, 'Pi'), 'whole')!, 'line-all-skills-release-notes-pi-cli')!;
      assert.deepEqual([nonSelBox.attrs['aria-checked'], 'disabled' in nonSelBox.attrs, textOf(nonSelBox)], ['mixed', true, '1 of 2']);
    } finally {
      nextPlugins = origPlugins;
    }
  });
});

test('Codex agent Install button labels Install plugin with skips agents sub-line in all three install branches while keeping plain Install on Codex skills and Copilot agents', async () => {
  await withReleaseHelper(async () => {
    const origPlugins = nextPlugins;
    nextPlugins = undefined;
    try {
      // 1. Plugin-only agent beside Put only (wholeCell control.only branch) + Copilot CLI agent control.
      releaseHelper();
      await loadPlugins(true, state.home!.readId);
      const revTree = await openedIn(RH_REVIEWER);
      const codexBox = boxIn(lineFor(revTree, 'Codex'))!;
      assert.equal(textOf(findNode(codexBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(codexBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
      const copBox = boxIn(lineFor(revTree, 'Copilot CLI'))!;
      assert.equal(textOf(findNode(copBox, el => el.classList.contains('line-box-verb'))!), 'Install');
      assert.equal(findNode(copBox, el => el.classList.contains('line-box-sub')), undefined, 'Copilot CLI agent keeps plain Install');

      // 2. Codex skill control keeps plain Install.
      const skillTree = await openedIn(RH_NOTES);
      const codexSkillBox = boxIn(lineFor(skillTree, 'Codex'))!;
      assert.equal(textOf(codexSkillBox), 'Add more…');
      assert.equal(findNode(codexSkillBox, el => el.classList.contains('line-box-sub')), undefined, 'Codex skill keeps plain Install');

      // 3. Plugin-only Codex agent without Put only (clashing own agent in Codex -> wholeCell plain button branch).
      const ownAgent = makeFact('release-reviewer', { copies: { 'codex-cli': makeCopy('release-reviewer', 'own') } });
      state.home = { ...state.home!, readId: ++releaseHelperReads, agents: { ...state.home!.agents, tools: FIVE, items: [ownAgent], library: {} } } as HomeView;
      market.read.gen++;
      await loadPlugins(true, state.home.readId);
      const clashTree = await openedIn(RH_REVIEWER);
      const clashCodexBox = boxIn(lineFor(clashTree, 'Codex'))!;
      assert.equal(textOf(findNode(clashCodexBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(clashCodexBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');

      // 4. Canonical agent placed alone in Codex (libraryWhole native install branch).
      releaseHelper({ alone: { 'codex-cli': ['agent:release-reviewer'] } });
      const aloneAgent = makeFact('release-reviewer', {
        on: true, copies: { 'codex-cli': makeCopy('release-reviewer', 'h-rev') },
        fromSource: { link: 'plugin:release-helper@team' },
        plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['codex-cli'], ownCopy: [] },
      });
      state.home = {
        ...state.home!, readId: ++releaseHelperReads,
        agents: { ...state.home!.agents, tools: FIVE, items: [aloneAgent], library: { 'release-reviewer': { ...makeItem('release-reviewer', true, ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli']), hash: 'h-rev', source: 'rh-id', applied: { 'codex-cli': 'h-rev' } } } },
      } as HomeView;
      market.read.gen++;
      await loadPlugins(true, state.home.readId);
      const aloneTree = await openedIn('agents-release-reviewer');
      const aloneBox = boxIn(lineFor(aloneTree, 'Codex'))!;
      assert.equal(textOf(findNode(aloneBox, el => el.classList.contains('line-box-verb'))!), 'Install plugin');
      assert.equal(textOf(findNode(aloneBox, el => el.classList.contains('line-box-sub'))!), 'skips agents');
    } finally {
      nextPlugins = origPlugins;
    }
  });
});

test('closed Library On rows with tool marks use compact placeTag and short plugin source tag while open, file-anchored, and tab rows keep full tags', async () => {
  await withReleaseHelper(async () => {
    const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    const takenApart = makeFact('changelog-check', {
      on: true,
      copies: { 'claude-cli': makeCopy('changelog-check', 'h-cc') },
      fromSource: { link: pluginLink('release-helper', 'team') },
      cannot: { 'copilot-cli': 'Copilot CLI gets it with release-helper.', 'codex-cli': 'Codex gets it with release-helper.' },
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' },
      readsFrom: { 'opencode-cli': 'claude-cli' },
      loads: { 'opencode-cli': { folder: 'changelog-check', name: 'changelog-check', skillFile: '~/.claude/skills/changelog-check/SKILL.md', switchedOff: false, in: 'claude-cli' } },
      plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['claude-cli'], ownCopy: [] },
    });
    const libItem = { ...makeItem('changelog-check', true, ['pi-cli', 'opencode-cli', 'antigravity-cli']), hash: 'h-cc', source: 'rh-id', applied: { 'claude-cli': 'h-cc' } };
    releaseHelper({ skills: [takenApart], library: { 'changelog-check': libItem } });
    state.home = { ...state.home!, skills: { ...state.home!.skills, tools: six, items: [takenApart], library: { 'changelog-check': libItem } } } as HomeView;

    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 991 });
    openKind('skills');
    const closedTree = libraryTable() as unknown as FakeNode;
    const closedRow = findNode(closedTree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-changelog-check')!;
    const placeEl = findNode(closedRow, el => el.classList.contains('row-tag') && !el.classList.contains('row-tag-source'))!;
    const srcEl = findNode(closedRow, el => el.classList.contains('row-tag-source'))!;
    assert.equal(textOf(placeEl), 'in 2 of 6 tools');
    assert.match(placeEl.attrs.title ?? '', /Not in Copilot CLI, Codex, Pi and Antigravity\./);
    assert.equal(srcEl.classList.contains('row-tag-short'), true, 'closed Library On row enables .row-tag-short on plugin source');

    // File-anchored row keeps full placeTag and non-short sourceTag.
    press(findById(closedRow, 'file-skills-changelog-check'));
    await settled();
    const anchoredTree = libraryTable() as unknown as FakeNode;
    const anchoredRow = findNode(anchoredTree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-changelog-check')!;
    const anchoredPlace = findNode(anchoredRow, el => el.classList.contains('row-tag') && !el.classList.contains('row-tag-source'))!;
    const anchoredSrc = findNode(anchoredRow, el => el.classList.contains('row-tag-source'))!;
    assert.equal(textOf(anchoredPlace), 'in 2 of 6 tools · OpenCode reads Claude Code’s copy · not in Copilot CLI, Codex, Pi and Antigravity');
    assert.equal(anchoredSrc.classList.contains('row-tag-short'), false, 'file-anchored row keeps full plugin source');
    press(findById(anchoredRow, 'file-skills-changelog-check'));
    await settled();

    // Claude Code tab (not Library) keeps non-short source tag and full placeTag.
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 992 });
    const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const tabRow = findNode(tabTree, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-changelog-check')!;
    assert.equal(findNode(tabRow, el => el.classList.contains('row-tag-source'))?.classList.contains('row-tag-short'), false, 'tool tab does not enable .row-tag-short');
  });
});

test('opening Take apart hides prior line result without floating reload and restores it on Cancel/Escape while leaving Uninstall and unrelated tools untouched', async () => {
  await wholePluginTab(async drawTab => {
    const key = 'skills-listed-kit@listed-mkt/listed-a';
    const detailKey = '/listed-mkt\u0000listed-kit';
    const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
    const detail: PluginDetail = {
      offered: true, skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')], commands: [], agents: [], instructions: [],
      onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0',
      offeredItems: [
        { kind: 'skill', path: 'skills/listed-a', key: 'listed-a', name: 'listed-a' },
        { kind: 'skill', path: 'skills/listed-b', key: 'listed-b', name: 'listed-b' },
      ],
      installed: { 'claude-cli': { skills: [named('listed-a', 'skills/listed-a'), named('listed-b', 'skills/listed-b')], commands: [], agents: [], instructions: [], hooks: [], mcpServers: [], lspServers: [], version: '1.0.0' } },
    };
    const prevDetail = nextPluginDetail, prevTurn = nextTurnPlugin, prevUndo = nextUndoPluginTurn, prevRefresh = nextRefresh, prevPlugins = nextPlugins;
    nextPlugins = undefined;
    nextPluginDetail = async () => detail;
    const listedEntry = listedMarketView.marketplaces.find(m => m.source === '/listed-mkt')!;
    listedEntry.states['listed-kit']!['claude-cli'] = { state: 'installed', path: '/home/.claude/plugins/listed-kit', version: '1.0.0' };
    market.asking = undefined;
    market.read.gen++;
    await loadPlugins(true, app.home!.readId);
    market.details.set(detailKey, { reading: false, value: detail });
    try {
      Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 994, outcome: undefined });
      let tabTree = drawTab('skills', 'claude-cli');
      press(findById(tabTree, `open-${key}`));
      tabTree = drawTab('skills', 'claude-cli');
      setRenderer(() => { tabTree = drawTab('skills', 'claude-cli'); });

      // Seed a prior "Undone:" result on Claude Code's line via turnFromLine + Undo (just as an earlier Take apart + Undo leaves on the line).
      const opBase = { source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'claude-cli' as HarnessId };
      nextTurnPlugin = async () => ({
        done: [{ ...opBase, action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } }],
        before: { id: 'id-listed', source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', on: true, except: [] },
        back: [{ ...opBase, action: 'install' }],
      });
      nextUndoPluginTurn = async () => ({
        done: [{ ...opBase, action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true, version: '1.0.0' } }],
      });
      nextRefresh = async () => app.home!;
      turnFromLine({ home: app.home!.home, source: '/listed-mkt', marketName: 'listed-mkt', plugin: 'listed-kit', tool: 'claude-cli', act: 'take-apart', item: { kind: 'skill', name: 'listed-a' }, only: { kind: 'skill', key: 'listed-a' } });
      await settled();
      app.outcome = undefined;
      const target = { plugin: 'listed-kit', marketName: 'listed-mkt', source: '/listed-mkt' };
      resultOn('claude-cli', { kind: 'skill', name: 'listed-a' }, target)!.undo!();
      await settled();
      app.outcome = undefined;
      tabTree = drawTab('skills', 'claude-cli');
      const claudeBefore = lineFor(tabTree, 'Claude Code');
      assert.match(textOf(findNode(claudeBefore, el => el.classList.contains('details-tool-result'))!), /Undone:/, 'prior Undone result is shown before opening Take apart');

      // Open Take apart: prior result is hidden while confirmation is open!
      press(findById(tabTree, `line-${key}-claude-cli`));
      await settled();
      tabTree = drawTab('skills', 'claude-cli');
      const claudeOpen = lineFor(tabTree, 'Claude Code');
      assert.ok(findNode(claudeOpen, el => el.classList.contains('take-apart-ask')), 'Take apart confirmation is open');
      assert.equal(findNode(claudeOpen, el => el.classList.contains('details-tool-result')), undefined, 'prior result is hidden while Take apart ask is open');

      // Cancel restores the prior result.
      press(findById(tabTree, `take-apart-${key}-claude-cli-cancel`));
      tabTree = drawTab('skills', 'claude-cli');
      assert.match(textOf(findNode(lineFor(tabTree, 'Claude Code'), el => el.classList.contains('details-tool-result'))!), /Undone:/, 'Cancel brings prior result back');

      // Reopen & Escape also hides then restores the prior result.
      press(findById(tabTree, `line-${key}-claude-cli`));
      await settled();
      tabTree = drawTab('skills', 'claude-cli');
      assert.equal(findNode(lineFor(tabTree, 'Claude Code'), el => el.classList.contains('details-tool-result')), undefined, 'reopening hides prior result again');
      const askEsc = findNode(lineFor(tabTree, 'Claude Code'), el => el.classList.contains('take-apart-ask'))!;
      (askEsc as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.({ key: 'Escape', stopPropagation: () => {} });
      tabTree = drawTab('skills', 'claude-cli');
      assert.match(textOf(findNode(lineFor(tabTree, 'Claude Code'), el => el.classList.contains('details-tool-result'))!), /Undone:/, 'Escape brings prior result back');

      // Ordinary Uninstall… keeps the prior result visible.
      press(findById(tabTree, `uninstall-${key}-claude-cli`));
      await settled();
      tabTree = drawTab('skills', 'claude-cli');
      const claudeUninst = lineFor(tabTree, 'Claude Code');
      assert.ok(findNode(claudeUninst, el => el.classList.contains('uninstall-ask')), 'Uninstall confirmation is open');
      assert.ok(findNode(claudeUninst, el => el.classList.contains('details-tool-result')), 'ordinary Uninstall leaves prior result visible');
      press(findById(tabTree, `uninstall-${key}-claude-cli-cancel`));
    } finally {
      nextPluginDetail = prevDetail;
      nextTurnPlugin = prevTurn;
      nextUndoPluginTurn = prevUndo;
      nextRefresh = prevRefresh;
      nextPlugins = prevPlugins;
      retire('listed-kit');
    }
  });
});

test('Claude Code Skills tab shows OpenCode Off heading note once (singular/plural/mixed, coexisting with movedNote) and omits repeated collapsed row tag while keeping file-anchored cue', async () => {
  await withReleaseHelper(async () => {
    const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    const offA = makeFact('off-a', { on: false, readBy: { 'claude-cli': ['opencode-cli'] } });
    const offB = makeFact('off-b', { on: false, readBy: { 'claude-cli': ['opencode-cli'] } });
    const offPlain = makeFact('off-plain', { on: false });
    const setupTab = (items: LibraryFacts[], library: Record<string, LibraryItem>) => {
      releaseHelper({ skills: items, library });
      state.home = { ...state.home!, skills: { ...state.home!.skills, tools: six, items, library, readsFrom: { 'opencode-cli': 'claude-cli' } } } as HomeView;
      Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', visit: 993, outcome: undefined, busy: undefined });
      return itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    };

    // 1. Single Off row -> singular "If on, OpenCode reads it too" on Off heading; collapsed row has no repeated row-tag; switch keeps forecast.
    const oneTab = setupTab([offA], { 'off-a': makeItem('off-a', false) });
    const oneHead = findAll(oneTab, el => el.dataset.section === 'off')[0]!;
    assert.match(textOf(findNode(oneHead, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads it too/);
    const oneRow = findNode(oneTab, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-off-a')!;
    assert.deepEqual(findAll(oneRow, el => el.classList.contains('row-tag')).map(textOf), [], 'collapsed Off row omits repeated OpenCode tag');
    assert.match(findById(oneRow, 'switch-skills-off-a')!.attrs['aria-label'] ?? '', /OpenCode reads it from there too\./);

    // File-anchored Off row preserves the per-row cue.
    press(findById(oneRow, 'file-skills-off-a'));
    await settled();
    const anchoredOne = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const anchoredRow = findNode(anchoredOne, el => el.classList.contains('ov-row') && el.attrs['data-key'] === 'skills-off-a')!;
    assert.deepEqual(findAll(anchoredRow, el => el.classList.contains('row-tag')).map(textOf), ['If on, OpenCode reads it too'], 'file-anchored Off row keeps cue');
    press(findById(anchoredRow, 'file-skills-off-a'));
    await settled();

    // 2. Multiple Off rows (all eligible vs mixed eligible) -> "reads them too" vs "reads some of them too".
    const allTab = setupTab([offA, offB], { 'off-a': makeItem('off-a', false), 'off-b': makeItem('off-b', false) });
    assert.match(textOf(findNode(findAll(allTab, el => el.dataset.section === 'off')[0]!, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads them too/);
    const mixedTab = setupTab([offA, offPlain], { 'off-a': makeItem('off-a', false), 'off-plain': makeItem('off-plain', false) });
    assert.match(textOf(findNode(findAll(mixedTab, el => el.dataset.section === 'off')[0]!, el => el.classList.contains('ov-section-reader-note'))!), /If on, OpenCode reads some of them too/);
  });
});

test('revealHandoff uses the marketplace-qualified selector exclusively and never measures another same-named marketplace’s result', async () => {
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  const prevQuery = document.querySelector;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const origTurn = nextTurnPlugin, origRefresh = nextRefresh, origPlugins = nextPlugins;
  const frames: (() => void)[] = [];
  const flushFrames = () => { for (const fn of frames.splice(0)) fn(); };
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px', getPropertyValue: () => '0' });
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return frames.length; }) as typeof requestAnimationFrame;

  const eastSource = '/market-east';
  const westSource = '/market-west';
  const sameNamedView = (): PluginsView => ({
    home: '/tool-page-unit', tools: FIVE, clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [
      {
        source: eastSource, name: 'team', origins: ['central-knot'], sourceLabel: 'team (east)', kind: 'folder',
        plugins: [{ name: 'kit', description: 'East kit' }],
        states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
        switches: { kit: { entry: { id: 'kit-east', source: eastSource, marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
          tools: { 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true } } } },
      },
      {
        source: westSource, name: 'team', origins: ['central-knot'], sourceLabel: 'team (west)', kind: 'folder',
        plugins: [{ name: 'kit', description: 'West kit' }],
        states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0' } } },
        switches: { kit: { entry: { id: 'kit-west', source: westSource, marketName: 'team', plugin: 'kit', on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
          tools: { 'copilot-cli': { wanted: false, has: 'none', takes: true }, 'pi-cli': { wanted: false, has: 'none', takes: true } } } },
      },
    ],
  } as unknown as PluginsView);

  // Build a decoy in-sight result belonging to /market-west (same marketplace name "team", same plugin "kit", same skill "triage").
  const westDecoy = makeElement('p');
  westDecoy.className = 'details-tool-result';
  westDecoy.attrs['data-result'] = 'copilot-cli:skill:triage';
  westDecoy.attrs['data-result-plugin'] = `kit@${westSource}`;
  westDecoy.getBoundingClientRect = () => ({ top: 140, bottom: 180, height: 40, left: 0, right: 800, width: 800 });

  let injectOnlyWestDecoy = false;
  (document as unknown as { querySelector: (sel: string) => FakeNode | null }).querySelector = (sel: string) => {
    if (!drawnTree) return null;
    if (injectOnlyWestDecoy && sel.startsWith('[data-result="copilot-cli:skill:triage"]')) {
      // Simulate /market-east's inline element being absent while /market-west's same-name result is in sight in the DOM.
      return sel.includes(`[data-result-plugin="kit@${eastSource}"]`) ? null : westDecoy;
    }
    return drawnTree.querySelector(sel);
  };

  const drawHost = () => {
    const host = makeElement('div');
    for (const band of listResult()) {
      (band as unknown as FakeNode).parent = host;
      host.children.push(band as unknown as FakeNode);
    }
    const table = libraryTable() as unknown as FakeNode;
    table.parent = host;
    host.children.push(table);
    const scroller = findNode(table, el => el.classList.contains('scroll'));
    if (scroller) {
      scroller.scrollTop = 0;
      scroller.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300, left: 0, right: 800, width: 800 });
      westDecoy.parent = scroller;
    }
    drawnTree = host;
  };
  setRenderer(() => keepingFocus(drawHost));

  try {
    const pluginItems: HomeView['pluginItems'] = [{
      tool: 'claude-cli', plugin: 'kit', marketName: 'team', source: eastSource, version: '1.0.0', off: false, listed: true,
      items: [{ kind: 'skill', name: 'triage', description: 'Triages.', path: 'skills/triage', keyName: 'triage' }],
    }];
    pluginsView = sameNamedView();
    market.read.data = pluginsView;
    market.read.state = 'ready';
    nextPlugins = async () => pluginsView;
    noClicks();
    Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 997, outcome: undefined, busy: undefined });
    state.home = { ...makeFiveToolHome([], {}, pluginItems), readId: 997 } as HomeView;
    openKind('skills');
    drawHost();
    const openBtn = findAll(drawnTree!, el => (el.attrs.id ?? '').startsWith('open-skills-kit@'))[0]!;
    const fromKey = openBtn.attrs.id!.slice('open-'.length);
    openBtn.click();
    await settled();

    nextTurnPlugin = async () => ({
      done: [{ source: eastSource, marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'install-items', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }],
      back: [{ source: eastSource, marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [] }],
    });
    nextRefresh = async () => triagePutInCopilot(pluginItems, 998);

    const putBtn = findById(drawnTree!, `line-${fromKey}-copilot-cli`)!;
    putBtn.focus();
    press(putBtn);
    await settled();

    injectOnlyWestDecoy = true;
    flushFrames();
    await settled();

    assert.ok(findById(drawnTree!, 'outcome-undo'), 'when /market-east’s qualified result is absent, revealHandoff must NOT measure /market-west’s decoy and must fall back to the header');
  } finally {
    setRenderer(() => {});
    globalThis.requestAnimationFrame = prevRaf;
    nextTurnPlugin = origTurn; nextRefresh = origRefresh; nextPlugins = origPlugins;
    pluginsView = null;
    drawnTree = undefined;
    (document as unknown as { querySelector: typeof prevQuery }).querySelector = prevQuery;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
    retire('kit');
  }
});

test('settlePendingOpen verifies result liveness before changing open row or claiming focus, and preserves deliberate focus move during Find wait', async () => {
  await withLiveLibraryDom(async () => {
    const origSearch = nextSearch, origTurn = nextTurnPlugin, origRefresh = nextRefresh, origPlugins = nextPlugins;
    const from = 'skills-kit@team/triage';
    try {
      nextPlugins = undefined;
      // 1. User dismisses temporary header fallback while Find is still reading -> late Find reply sees dead result and does NOT open canonical row or steal focus!
      let searchReadId = 1001;
      let searchRows = [{ id: from }];
      nextSearch = async () => ({ ready: true, home: '/tool-page-unit', readId: searchReadId, rows: searchRows });
      let pluginItems = kitOnlyInClaude(1001);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 1001, outcome: undefined, busy: undefined });
      openKind('skills');
      const findEl = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      findEl.value = 'triage';
      findEl.oninput?.({ target: findEl });
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await settled();
      const putBtn = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putBtn.focus();
      nextTurnPlugin = async () => ({
        done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }],
        back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'remove' }],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, 1002);
      press(putBtn);
      await settled();
      assert.ok(state.outcome?.text.includes('triage: put in Copilot CLI.'), 'temporary header fallback active while Find is stale');

      // Dismiss the header result and focus #find BEFORE refreshed search lands.
      closeResult();
      findById(drawnTree!, 'find')!.focus();
      searchReadId = 1002;
      searchRows = [{ id: 'skills-triage' }];
      searchPublished?.();
      await settled();
      const afterDead = libraryTable() as unknown as FakeNode;
      assert.equal(findAll(afterDead, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'false', 'dismissed header result prevents late Find handoff from opening canonical row');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'find', 'dismissed header result preserves focus on #find');

      // 2. Deliberate focus move to #find while live deferred Find handoff waits -> row still opens inline, but focus stays on #find!
      retire('kit');
      searchReadId = 1003;
      searchRows = [{ id: from }];
      pluginItems = kitOnlyInClaude(1003);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: 1003, outcome: undefined, busy: undefined });
      openKind('skills');
      const find2 = findById(libraryTable() as unknown as FakeNode, 'find')! as FakeNode & { value: string; oninput?: (e: unknown) => void };
      find2.value = 'triage';
      find2.oninput?.({ target: find2 });
      await settled();
      findById(libraryTable() as unknown as FakeNode, `open-${from}`)!.click();
      await settled();
      const putBtn2 = findById(libraryTable() as unknown as FakeNode, `line-${from}-copilot-cli`)!;
      putBtn2.focus();
      nextRefresh = async () => triagePutInCopilot(pluginItems, 1004);
      press(putBtn2);
      await settled();
      // User deliberately moves focus to #find while waiting for refreshed search reply.
      findById(drawnTree!, 'find')!.focus();
      searchReadId = 1004;
      searchRows = [{ id: 'skills-triage' }];
      searchPublished?.();
      await settled();
      const afterMoved = libraryTable() as unknown as FakeNode;
      assert.equal(findAll(afterMoved, el => el.attrs['data-key'] === 'skills-triage')[0]?.attrs['aria-expanded'], 'true', 'live deferred handoff opens canonical row');
      assert.equal(state.outcome, undefined, 'live deferred handoff clears temporary header');
      assert.equal((document.activeElement as unknown as FakeNode)?.attrs.id, 'find', 'deliberate focus move to #find during Find wait is never stolen');
    } finally {
      nextSearch = origSearch; nextTurnPlugin = origTurn; nextRefresh = origRefresh; nextPlugins = origPlugins;
      const input = findById(libraryTable() as unknown as FakeNode, 'find') as (FakeNode & { value: string; oninput?: (e: unknown) => void }) | undefined;
      if (input) { input.value = ''; input.oninput?.({ target: input }); }
      pluginsView = null;
      retire('kit');
    }
  });
});

test('defaultHeaderUndoTarget focuses rendered inline line-undo (partial retry) or line-close (completed) when a header Undo finishes inline', async () => {
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevQuery = document.querySelector;
  const origTurn = nextTurnPlugin, origUndo = nextUndoPluginTurn, origRefresh = nextRefresh, origPlugins = nextPlugins;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  (globalThis as Record<string, unknown>).getComputedStyle = () => ({ scrollMarginTop: '0px', getPropertyValue: () => '0' });
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { setImmediate(() => cb(0)); return 1; }) as typeof requestAnimationFrame;
  (document as unknown as { querySelector: (sel: string) => FakeNode | null }).querySelector = (sel: string) => (drawnTree ? drawnTree.querySelector(sel) : null);

  let inlineVisible = false;
  const drawHost = () => {
    const host = makeElement('div');
    for (const band of listResult()) {
      (band as unknown as FakeNode).parent = host;
      host.children.push(band as unknown as FakeNode);
    }
    const table = libraryTable() as unknown as FakeNode;
    table.parent = host;
    host.children.push(table);
    const scroller = findNode(table, el => el.classList.contains('scroll'));
    if (scroller) scroller.getBoundingClientRect = () => ({ top: 100, bottom: 300, height: 200, left: 0, right: 800, width: 800 });
    const res = findNode(table, el => !!el.attrs['data-result']);
    if (res) res.getBoundingClientRect = () => (inlineVisible
      ? { top: 140, bottom: 180, height: 40, left: 0, right: 800, width: 800 }
      : { top: 650, bottom: 950, height: 300, left: 0, right: 800, width: 800 });
    drawnTree = host;
    if (document.activeElement && document.activeElement !== document.body && !drawnTree.contains(document.activeElement)) {
      (document as unknown as { activeElement: unknown }).activeElement = document.body;
    }
  };
  setRenderer(() => keepingFocus(drawHost));

  try {
    nextPlugins = undefined;
    const runHeaderUndo = async (partial: boolean, readId: number) => {
      inlineVisible = false;
      const pluginItems = kitOnlyInClaude(readId);
      noClicks();
      Object.assign(state, { page: 'library', libraryKind: 'skills', libraryView: 'list', visit: readId, outcome: undefined, busy: undefined });
      openKind('skills');
      drawHost();
      const from = 'skills-kit@team/triage';
      findById(drawnTree!, `open-${from}`)!.click();
      await settled();
      nextTurnPlugin = async () => ({
        done: [{ tool: 'copilot-cli', plugin: 'kit', report: { tool: 'copilot-cli', outcome: 'placed', changed: true, message: 'Put triage.', runs: [] } }],
        back: [{ source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [] }],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, readId + 1);
      const putBtn = findById(drawnTree!, `line-${from}-copilot-cli`)!;
      putBtn.focus();
      press(putBtn);
      await settled();
      const headerUndo = findById(drawnTree!, 'outcome-undo')!;
      assert.ok(headerUndo, 'initial Put only fell back to header Undo while line was off-screen');

      // Now bring the open row's result back into sight, focus header #outcome-undo, and trigger Undo from keyboard.
      inlineVisible = true;
      headerUndo.focus();
      nextUndoPluginTurn = async () => ({
        done: [{
          source: '/market', marketName: 'team', plugin: 'kit', tool: 'copilot-cli', action: 'items-back', alone: true, tools: ['copilot-cli'], writeIn: 'copilot-cli', items: [],
          report: partial
            ? { tool: 'copilot-cli', outcome: 'failed', changed: false, message: 'Retry needed.', runs: [] }
            : { tool: 'copilot-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] },
        }],
      });
      nextRefresh = async () => triagePutInCopilot(pluginItems, readId + 2);
      press(headerUndo);
      await settled();
      return (document.activeElement as FakeNode | null)?.attrs.id ?? null;
    };

    assert.equal(await runHeaderUndo(true, 1010), 'line-undo-skills-triage-copilot-cli',
      'header Undo finishing inline with partial retry focuses rendered #line-undo-... rather than #find');
    retire('kit');
    assert.equal(await runHeaderUndo(false, 1020), 'line-close-skills-triage-copilot-cli',
      'header Undo finishing inline cleanly focuses rendered #line-close-... rather than #find');
  } finally {
    setRenderer(() => {});
    drawnTree = undefined;
    (document as unknown as { activeElement: unknown }).activeElement = null;
    (document as unknown as { querySelector: typeof prevQuery }).querySelector = prevQuery;
    globalThis.requestAnimationFrame = prevRaf;
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
    nextTurnPlugin = origTurn; nextUndoPluginTurn = origUndo; nextRefresh = origRefresh; nextPlugins = origPlugins;
    pluginsView = null;
    retire('kit');
  }
});

test('Destination results distinguish a disabled entry, an incompatible server, a disabled plugin and a failed removal', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'];
  const change: Change = { key: 'docs', on: true, except: ['pi-cli'] };
  const message = destinationResult('docs', change, {
    ...change, kind: 'mcp', description: '', copies: { 'claude-cli': 'h', 'pi-cli': 'h' }, switchedOff: ['claude-cli'],
    plugin: { 'copilot-cli': { plugin: 'docs', name: 'docs', marketplace: 'tools', off: true } },
    cannot: { 'codex-cli': 'Codex has no SSE transport.' },
  }, tools, ['claude-cli', 'pi-cli'], ['claude-cli']);
  assert.match(message, /Off in Claude Code settings/);
  assert.match(message, /Off in the plugin in Copilot CLI/);
  assert.match(message, /Codex has no SSE transport/);
  assert.match(message, /Removal pending in Pi/);
  assert.doesNotMatch(message, /Not confirmed|Provided separately|Other copies/);
});
