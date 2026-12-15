// The page's one list of clicks (clicklist.ts), on the page's own code with a stand-in for main: each test clicks, then answers
// main's calls one at a time and reads what the page holds in between. First the Plugins page's switch (pluginstate.ts
// turnPlugin), then an item page's row switches (app.ts queueClick) and that their result stays until its ×, a newer result or
// another page (app.ts closeResult, tell, leaveResults: no timer); then, on the same code, a background notice taken during a click
// or a home read, and when the rows a click pins are let go (app.ts pinnedRows, drawPage).
// A trap here: `t.mock.method` on a method a test has mocked already is undone oldest first, so the earlier mock is put back and
// stays after the test. Mock it once a test, and change its answer with `mock.mockImplementation`.
import { mock, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Change, HarnessId, HomeView, InstalledPlugin, InstructionFile, ItemNotice, MarketplaceView, PassResult, PluginTurn, PluginTurnResult, PluginsView, ProfileSwitchResult } from '../src/types.ts';
import type { PageKind } from '../src/app.ts';
import { reverse, type PluginOp } from '../src/pluginplan.ts';

/** Main, as the page sees it: each switch click waits until the test answers it; every other call is counted. */
const main = {
  sent: [] as string[], reads: { plugins: 0, home: 0 }, followUps: { repo: 0, sources: 0 },
  /** The History entries an Undo asked main to put back, in the order asked. */
  restored: [] as string[],
  answers: [] as ((result: PluginTurnResult) => void)[],
  /** An item page's clicks, each a pass main runs (applySkills), answered by the test with what it did (pass). */
  passes: [] as ((result: PassResult) => void)[],
  pass(result: PassResult) { this.passes.shift()!(result); return settled(); },
  syncChanged: () => {},
  profileSwitched: (_result: ProfileSwitchResult) => {},
  windowShown: () => {},
  visibilityChange: () => {},
  /** Run as the home is read: a click made meanwhile, say. */
  duringHomeRead: undefined as (() => void) | undefined,
  answer(result: PluginTurnResult = { done: [] }) { this.answers.shift()!(result); return settled(); },
};
const api = {
  onNavigate(_callback: (command: string) => void) {},
  turnPlugin: (_source: string, plugin: string, what: PluginTurn) => { main.sent.push(`${plugin} ${what}`); return new Promise<PluginTurnResult>(done => main.answers.push(done)); },
  applySkills: (changes: Change[]) => { main.sent.push(changes.map(change => `${change.key} ${change.on ? 'on' : 'off'}, seen ${change.seenOn ? 'on' : 'off'}`).join()); return new Promise<PassResult>(done => main.passes.push(done)); },
  history: async () => ({ events: [{ id: 'delete-bar', key: 'bar', kind: 'deleted' }], days: 30 }),
  applyAgents: (changes: Change[]) => { main.sent.push(`agent ${changes.map(change => `${change.key} ${change.on ? 'on' : 'off'}`).join()}`); return new Promise<PassResult>(done => main.passes.push(done)); },
  applyServers: (changes: Change[]) => { main.sent.push(`server ${changes.map(change => `${change.key} ${change.on ? 'on' : 'off'}`).join()}`); return new Promise<PassResult>(done => main.passes.push(done)); },
  restore: async (id: string) => { main.restored.push(id); return { results: [], reloads: [] }; },
  undoAdded: async (_kind: string, _ids: string[], _home: string, _putBack: boolean, _mode?: string): Promise<unknown> => null,
  plugins: async (_fresh?: boolean, _readId?: number): Promise<PluginsView | null> => { main.reads.plugins++; return view; },
  refresh: async (): Promise<HomeView | null> => { main.reads.home++; main.duringHomeRead?.(); return null; },
  repo: async () => { main.followUps.repo++; return null; },
  sources: async () => { main.followUps.sources++; return null; },
  setPluginSkill: async () => ({ reports: [report('skill-off', 'Turned off.')] }),
  setPluginOn: async () => ({ reports: [report('plugin-off', 'Turned off.')] }),
  addMarketplace: async (_source: string): Promise<{ problem?: string; view?: PluginsView }> => ({}),
  selectHome: async (): Promise<HomeView | null> => null,
  undoPluginTurn: async (_source: string, plugin: string) => { main.sent.push(`${plugin} undone`); return { done: [] }; },
  onSyncChanged: (listener: () => void) => { main.syncChanged = listener; },
  onProfileSwitched: (listener: (result: ProfileSwitchResult) => void) => { main.profileSwitched = listener; },
  onWindowShown: (listener: () => void) => { main.windowShown = listener; },
  syncNow: async (_home: string): Promise<unknown> => null,
  pullRepo: async (_home: string): Promise<unknown> => null,
  switchProfile: async (_id: string, _home: string): Promise<unknown> => null,
  saveProfile: async (_profile: unknown, _home: string): Promise<unknown> => null,
  deleteProfile: async (_id: string, _home: string): Promise<unknown> => null,
  setSyncEverything: async (_on: boolean, _home: string, _first?: boolean): Promise<unknown> => null,
  // A home's usage, read as it opens (app.ts collectUsage): none here; one that failed would be said in the status bar.
  readUsage: async () => ({ at: '2026-11-20T00:00:00.000Z', tools: [] }),
};
// The page's modules, loaded under node with no window: the little of the DOM they touch as they load and redraw. An element keeps
// what is appended to it, so a test can read the words a part draws (textOf).
const element = (): any => {
  const classes = new Set<string>();
  return {
    attrs: {} as Record<string, string>, dataset: {}, style: { setProperty() {} },
    get disabled() { return 'disabled' in this.attrs; },
    classList: {
      toggle(name: string, on?: boolean) { if (on === undefined ? !classes.has(name) : on) classes.add(name); else classes.delete(name); },
      add(...names: string[]) { for (const name of names) classes.add(name); },
      remove(...names: string[]) { for (const name of names) classes.delete(name); },
      contains(name: string) { return classes.has(name); },
    },
    children: [] as any[], content: {}, parent: null as any,
    setAttribute(k: string, v: string) { this.attrs[k] = v; }, addEventListener() {},
    replaceChildren(...kids: unknown[]) { this.children = kids; for (const kid of kids) if (kid && typeof kid === 'object') (kid as any).parent = this; },
    append(...kids: unknown[]) { for (const kid of kids) { this.children.push(kid); if (kid && typeof kid === 'object') (kid as any).parent = this; } },
    appendChild() {}, focus() {}, querySelectorAll() { return []; },
    querySelector(sel: string) {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        const walk = (node: any): any => {
          for (const kid of node.children ?? []) {
            if (kid && typeof kid === 'object') {
              if (String(kid.className ?? '').split(/\s+/).includes(cls)) return kid;
              const hit = walk(kid);
              if (hit) return hit;
            }
          }
          return null;
        };
        const hit = walk(this);
        if (hit) return hit;
      }
      return element();
    },
    after(...kids: unknown[]) {
      if (!this.parent) return;
      const at = this.parent.children.indexOf(this);
      if (at >= 0) {
        this.parent.children.splice(at + 1, 0, ...kids);
        for (const kid of kids) if (kid && typeof kid === 'object') (kid as any).parent = this.parent;
      }
    },
  };
};
const findById = (node: any, id: string): any => {
  if (!node || typeof node === 'string') return undefined;
  if (node.id === id || node.attrs?.id === id) return node;
  for (const child of node.children ?? []) { const hit = findById(child, id); if (hit) return hit; }
  return undefined;
};
/** The first element under `node` with the class `name`. */
const byClass = (node: any, name: string): any => {
  if (!node || typeof node !== 'object') return undefined;
  if (String(node.className ?? '').split(/\s+/).includes(name)) return node;
  for (const child of node.children ?? []) { const hit = byClass(child, name); if (hit) return hit; }
  return undefined;
};
const textOf = (node: any): string => (typeof node === 'string' ? node : (node?.children ?? []).map(textOf).join(''));
/**
 * A line's result as the page draws it, `top` px down the page, in a scrolling list from 0 to 500 px: pluginstate.ts sayResult
 * asks its bounds as the act ends, so whether it is in sight is the test's to set. `below`: the height of a profile sentence drawn
 * under it, in the box the two share (matrix.ts resultLine's .details-tool-results).
 */
const lineDrawn = (top = 100, below = 0): any => {
  const list = { getBoundingClientRect: () => ({ top: 0, bottom: 500, height: 500 }) };
  const whole = below ? { getBoundingClientRect: () => ({ top, bottom: top + 20 + below, height: 20 + below }), closest: (sel: string) => (sel === '.scroll' ? list : null) } : null;
  return Object.assign(element(), {
    getBoundingClientRect: () => ({ top, bottom: top + 20, height: 20 }), closest: (sel: string) => (sel === '.scroll' ? list : sel === '.details-tool-results' ? whole : null),
  });
};
const announcement = element();
const isHidden = (node: any): boolean => !!node?.classList?.contains('visually-hidden') || String(node?.className ?? '').split(/\s+/).includes('visually-hidden');
/** What the status bar draws in sight (omitting a quiet bar and any visually-hidden spoken tail). */
const visibleInBar = (): string => (isHidden(announcement) ? '' : announcement.children.filter((kid: any) => !isHidden(kid)).map(textOf).join(''));
/** First sentence in the status bar (.said-first): the part that stays in sight at 860 px when .said-rest drops. */
const firstInBar = (): string => (isHidden(announcement) ? '' : announcement.children.filter((kid: any) => String(kid?.className ?? '').split(/\s+/).includes('said-first')).map(textOf).join(''));
Object.assign(globalThis, {
  window: { centralKnot: new Proxy(api, { get: (known, name) => (known as Record<string | symbol, unknown>)[name] ?? (() => Promise.resolve(null)) }), addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
  document: { body: element(), documentElement: element(), activeElement: null, hidden: false, hasFocus: () => true, getElementById: (id: string) => id === 'announcement' ? announcement : element(), querySelector: () => null, querySelectorAll: () => [], addEventListener(name: string, fn: () => void) { if (name === 'visibilitychange') main.visibilityChange = fn; }, createElement: element, createTextNode: element },
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 0,
});
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Macintosh' } });
// In the order the page's entry (renderer.ts) loads them: settingspage.ts first.
const { settingsPage } = await import('../src/settingspage.ts');
const { acting, announce, applyByKind, applyClick, askFlash, busy, closeResult, deleteProfileDef, drawPage, flashRequests, lastResult, leaveResults, pinnedRows, profileUseLine, profilesBefore, saveProfileDef, selectOff, switchToProfile, whyKindReadOnly, whyReadOnly,
  addTakenOut, loadHome, problemKey, queueClick, readAgain, restoreEvent, saidInStatusBar, setHome, setRenderer, showPage, syncNow, tell, undoAdded, state: app } = await import('../src/app.ts');
const { repo, repoPage } = await import('../src/repopage.ts');
const { addMarketplace, applyPluginOps, clickOn, closeRun, forgetMarketplace, harnessSwitchId, lastLines, lineBox, lineBusy, market, pluginBusy, resetMarket, resultOn, runReloads, sessionOffId, shownPlugins, turnFromLine, turnPlugin, undoLabel, undoLast, undoOps, usePlugins, viewCurrent } = await import('../src/pluginstate.ts');
const { clickList, drop, endRun, takeBack, wantedOn } = await import('../src/clicklist.ts');
const { pin, rowId } = await import('../src/itemrow.ts');
const { backgroundProblems, copyQuestion, headerNotices, libraryTable, listResult, openKind, outcomeBand, profileSpan, theseOff, toTurnOff, turnTheseOff } = await import('../src/matrix.ts');
const { openWalkthrough, setupLead, walkingAt, walkthroughBand } = await import('../src/firstsetup.ts');
const { pluginsResult, runBand } = await import('../src/pluginspage.ts');
const { changedName, profileCameIntoUse, profileLeftUse } = await import('../src/words.ts');
const { instructionBands, instructionCard } = await import('../src/instructionspage.ts');
const { hooksPage, pluginOffButton, toolHooks } = await import('../src/hookspage.ts');
const { sessionStrip } = await import('../src/sessionhooks.ts');
const { versionsList } = await import('../src/editparts.ts');
const { timesApart } = await import('../src/model.ts');
const { newItem } = await import('../src/library.ts');
const { keptBack } = await import('../src/clickplan.ts');
const { clickNote, clickWords, toolBox } = await import('../src/pluginparts.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { toolNow } = await import('../src/pluginstatus.ts');

/** Lets the page's awaits run on to the next call to main (not by a timer: the fade's test holds them). */
const settled = async () => { for (let round = 0; round < 20; round++) await new Promise(done => setImmediate(done)); };
const plugin = (name: string) => ({ name, description: '' });
const view = {
  home: '/home', tools: ['claude-cli'] as HarnessId[], clis: {}, canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [],
  marketplaces: [{ source: '/market', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder', plugins: ['alpha', 'beta', 'gamma'].map(plugin), states: {},
    switches: {} }],
} as unknown as PluginsView;
const entry = view.marketplaces[0]!;
const report = (outcome: 'installed' | 'skill-off' | 'plugin-off' | 'failed', message: string) => ({ tool: 'claude-cli' as const, outcome, changed: outcome !== 'failed', message, runs: [] });
const installed = (name: string): PluginTurnResult => ({ done: [{ source: '/market', marketName: 'team', plugin: name, tool: 'claude-cli', action: 'install', report: report('installed', 'Installed.') }], before: null, back: [] });
const refused = (name: string): PluginTurnResult => ({ done: [{ source: '/market', marketName: 'team', plugin: name, tool: 'claude-cli', action: 'install', report: report('failed', `Not installed. Plugin "${name}" not found.`) }] });
const stopped = 'It is no longer listed here, so nothing was changed. Read the page again.';
const states = () => market.clicks.map(click => `${click.plugin} ${click.state}`);
const words = (name: string) => clickWords(clickOn('/market', name)!).text;

function start() {
  // Each test starts with no click in the list and no run open.
  drop(() => true);
  endRun();
  resetMarket();
  Object.assign(main, { sent: [], restored: [], reads: { plugins: 0, home: 0 }, followUps: { repo: 0, sources: 0 }, answers: [], duringHomeRead: undefined });
  (document as unknown as { hidden: boolean }).hidden = false;
  const none = { tools: [], items: [], notices: [], library: {} };
  app.home = { home: '/home', sync: { present: [], managed: [], gate: { state: 'open' } }, skills: none, mcp: none, agents: none } as unknown as typeof app.home;
  Object.assign(app, { page: 'plugins', outcome: undefined, libraryKind: 'all' });
  market.read.data = view;
}

test('Clicks wait their turn: main gets one at a time, in the order clicked, and the other plugin actions are off, saying why', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'on');
  await settled();
  assert.deepEqual(states(), ['alpha running', 'beta waiting']);
  assert.deepEqual(main.sent, ['alpha on']);
  // Each clicked plugin's switch is off; another plugin's is not. The other plugin actions are off, and say why.
  assert.deepEqual([pluginBusy('/market', 'alpha'), pluginBusy('/market', 'beta'), pluginBusy('/market', 'gamma')], [true, true, false]);
  assert.equal(acting(), 'Waits until the switches clicked are done.');
  await main.answer(installed('alpha'));
  assert.deepEqual(main.sent, ['alpha on', 'beta on']);
  await main.answer(installed('beta'));
  assert.deepEqual([clickList.running, acting()], [false, undefined]);
  // The one Undo is the last click that finished: beta's.
  assert.equal(market.lastRun?.turn?.plugin, 'beta');
  // While the run's result is on screen, the next click joins the run; once it is closed, the next click starts a new one.
  closeRun();
  turnPlugin(entry, 'gamma', 'off');
  assert.deepEqual(states(), ['gamma running']);
  await settled();
  await main.answer();
});

test('A click that ended is read back at once: its switch is free while the next one runs, and the home waits for the list’s end', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'on');
  await settled();
  await main.answer(installed('alpha'));
  assert.deepEqual(states(), ['alpha ended', 'beta running']);
  assert.deepEqual(main.reads, { plugins: 1, home: 0 });
  assert.equal(pluginBusy('/market', 'alpha'), false);
  assert.equal(pluginBusy('/market', 'beta'), true);
  await main.answer(installed('beta'));
  assert.deepEqual(main.reads, { plugins: 2, home: 1 });
});

test('A row says its click’s aim while it waits and runs, then its short row line; the plugin panel shows only while waiting or running', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'keep-out', 'claude-cli');
  turnPlugin(entry, 'gamma', 'let-in', 'claude-cli');
  await settled();
  assert.deepEqual([words('alpha'), words('beta'), words('gamma')], ['Turning on…', 'Waiting to turn off in Claude Code', 'Waiting to turn on in Claude Code']);
  assert.deepEqual(['alpha', 'beta', 'gamma'].map(name => !!clickNote(entry, name)), [true, true, true]);
  await main.answer(installed('alpha'));
  assert.deepEqual([words('alpha'), words('beta')], ['Installed in Claude Code.', 'Turning off in Claude Code…']);
  assert.deepEqual([clickNote(entry, 'alpha'), !!clickNote(entry, 'alpha', true), !!clickNote(entry, 'beta')], [null, true, true]);
  await main.answer({ stopped, done: [] });
  await main.answer(refused('gamma'));
  assert.deepEqual(['alpha', 'beta', 'gamma'].map(name => clickWords(clickOn('/market', name)!).failed), [false, true, true]);
  assert.deepEqual(['alpha', 'beta', 'gamma'].map(name => clickWords(clickOn('/market', name)!).text), ['Installed in Claude Code.', 'Not done', 'Didn’t go through in Claude Code.']);
  assert.deepEqual(['alpha', 'beta', 'gamma'].map(name => clickNote(entry, name)), [null, null, null]);
  assert.deepEqual(['alpha', 'beta', 'gamma'].map(name => !!clickNote(entry, name, true)), [true, true, true]);
});

test('A click that ends with nothing to do leaves the panel note and header empty and says it once in sight in the status bar', async () => {
  start();
  market.nav = { ...market.nav, source: '/market', plugin: 'alpha' };
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  assert.ok(clickNote(entry, 'alpha'), 'panel note shows while running');
  await main.answer({ done: [], before: null, back: [] });
  await settled();
  assert.deepEqual([clickNote(entry, 'alpha'), pluginsResult(), firstInBar(), visibleInBar(), app.said.text, app.said.quiet],
    [null, [], 'Nothing changed for alpha.', 'Nothing changed for alpha.', 'Nothing changed for alpha.', false]);
});

test('Two clicks in turn where one succeeds and the other changes nothing lead with the unchanged click in sight, without repeating the header', async () => {
  const undoable = (name: string, tool: HarnessId = 'claude-cli', reloads?: { tool: HarnessId; kind: 'plugin'; plugin: string; on: true }[]): PluginTurnResult => ({
    done: [{ source: '/market', marketName: 'team', plugin: name, tool, action: 'install', report: { ...report('installed', 'Installed.'), tool, ...(reloads ? { reloads } : {}) } }],
    before: null,
    back: [{ source: '/market', marketName: 'team', plugin: name, tool, action: 'plugin-off' }],
  });
  const withClaudeCli = () => {
    (app.home as unknown as { snapshots: unknown[] }).snapshots = [{ harness: 'claude-cli', detection: 'Installed', probe: {} }];
  };

  // Two tool-box clicks on the same plugin's page: first installs in Claude Code (shown in header via reload advice), second changes nothing in Codex.
  // The status bar shows ONLY the unchanged click (not repeating the header's sentence).
  start();
  withClaudeCli();
  market.nav = { ...market.nav, source: '/market', plugin: 'alpha' };
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  turnPlugin(entry, 'alpha', 'let-in', 'codex-cli');
  await settled();
  await main.answer(undoable('alpha', 'claude-cli', [{ tool: 'claude-cli', kind: 'plugin', plugin: 'alpha', on: true }]));
  await main.answer({ done: [], before: null, back: [] });
  await settled();
  assert.equal(pluginsResult().length > 0, true, 'header holds Claude Code’s install result');
  assert.deepEqual([firstInBar(), visibleInBar(), announcement.title, app.said.text, app.said.quiet],
    ['Nothing changed for alpha in Codex.', 'Nothing changed for alpha in Codex.', 'Nothing changed for alpha in Codex.',
      'Nothing changed for alpha in Codex. alpha: installed in Claude Code.', false]);

  // Reverse order: first changes nothing, second succeeds with Undo in the header -> status bar shows only the unchanged click in sight.
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'on');
  await settled();
  await main.answer({ done: [], before: null, back: [] });
  await main.answer(undoable('beta'));
  await settled();
  assert.equal(pluginsResult().length > 0, true, 'header holds the undoable result');
  assert.deepEqual([firstInBar(), visibleInBar(), announcement.title, app.said.text, app.said.quiet],
    ['Nothing changed for alpha.', 'Nothing changed for alpha.', 'Nothing changed for alpha.',
      'Nothing changed for alpha. beta: installed in Claude Code.', false]);

  // Header holds nothing (first succeeded without reloads or surviving Undo, second changed nothing): status bar leads with the unchanged click so 860 keeps it in sight.
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'on');
  await settled();
  await main.answer(undoable('alpha'));
  await main.answer({ done: [], before: null, back: [] });
  await settled();
  assert.deepEqual(pluginsResult(), [], 'header is empty');
  assert.deepEqual([firstInBar(), visibleInBar(), app.said.text, app.said.quiet],
    ['Nothing changed for beta.', 'Nothing changed for beta. alpha: installed in Claude Code.',
      'Nothing changed for beta. alpha: installed in Claude Code.', false]);

  // Whole-switch click after a box click on the same plugin: names the plugin's other tools, never "Nothing changed for alpha." beside "alpha: installed in Codex.".
  start();
  (app.home as unknown as { snapshots: unknown[] }).snapshots = [{ harness: 'codex-cli', detection: 'Installed', probe: {} }];
  market.nav = { ...market.nav, source: '/market', plugin: 'alpha' };
  turnPlugin(entry, 'alpha', 'let-in', 'codex-cli');
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  await main.answer(undoable('alpha', 'codex-cli', [{ tool: 'codex-cli', kind: 'plugin', plugin: 'alpha', on: true }]));
  await main.answer({ done: [], before: null, back: [] });
  await settled();
  assert.equal(pluginsResult().length > 0, true, 'header holds Codex’s install result');
  assert.deepEqual([firstInBar(), visibleInBar(), announcement.title, app.said.text],
    ['Nothing changed for alpha’s other tools.', 'Nothing changed for alpha’s other tools.', 'Nothing changed for alpha’s other tools.',
      'Nothing changed for alpha’s other tools. alpha: installed in Codex.']);
});

test('A click that fails in the middle says why on its row, the clicks after it still run, and the list’s end is said as a whole', async () => {
  start();
  for (const name of ['alpha', 'beta', 'gamma']) turnPlugin(entry, name, 'on');
  await settled();
  await main.answer(installed('alpha'));
  await main.answer({ stopped, done: [] });
  assert.deepEqual(states(), ['alpha ended', 'beta ended', 'gamma running']);
  await main.answer(installed('gamma'));
  assert.deepEqual(main.sent, ['alpha on', 'beta on', 'gamma on']);
  assert.deepEqual(main.reads, { plugins: 3, home: 1 });
  // The status line and the toolbar say the whole list; every failure of it is in the problems band, with its plugin.
  assert.equal(app.said.text, 'alpha: installed in Claude Code; gamma: installed in Claude Code. beta failed.');
  assert.deepEqual(lastLines().filter(line => !line.ok).map(line => `${line.plugin}: ${line.text}`), [`beta: ${stopped}`]);
  // The one Undo stays the last click's.
  assert.equal(market.lastRun?.turn?.plugin, 'gamma');
});

test('Another home opened while clicks wait: those not yet sent are dropped, and nothing of the list shows there', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  turnPlugin(entry, 'beta', 'on');
  await settled();
  // As app.ts accept does when another home opens.
  resetMarket();
  await main.answer(installed('alpha'));
  assert.deepEqual(main.sent, ['alpha on']);
  assert.deepEqual([states(), clickList.running, market.lastRun], [[], false, undefined]);
  assert.deepEqual(main.reads, { plugins: 0, home: 0 });
});

test('A pass that changes the home while the list runs is read once, by the list’s own read at its end', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  // The click wrote a tool's settings file: main's pass says the home changed.
  main.syncChanged();
  await settled();
  assert.equal(main.reads.home, 0);
  await main.answer(installed('alpha'));
  await settled();
  assert.deepEqual(main.reads, { plugins: 1, home: 1 });
});

test('A click made while the home is read at the list’s end runs too, and the home is read again after it', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  main.duringHomeRead = () => { main.duringHomeRead = undefined; turnPlugin(entry, 'beta', 'on'); };
  await main.answer(installed('alpha'));
  assert.deepEqual(states(), ['alpha ended', 'beta running']);
  assert.deepEqual([main.sent, clickList.running], [['alpha on', 'beta on'], true]);
  await main.answer(installed('beta'));
  assert.deepEqual([main.reads, clickList.running, pluginBusy('/market', 'beta')], [{ plugins: 2, home: 2 }, false, false]);
});

/** One click on alpha, run to the list's end. */
async function alphaInstalled() {
  start();
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  await main.answer(installed('alpha'));
  await settled();
}

test('A list’s rows are its news: Undo, a plugin action, takes them away', async () => {
  await alphaInstalled();
  assert.deepEqual(states(), ['alpha ended']);
  undoLast();
  await settled();
  assert.deepEqual(main.sent, ['alpha on', 'alpha undone']);
  assert.deepEqual(states(), []);
});

test('A list’s rows are its news: the person’s Refresh takes them away', async () => {
  await alphaInstalled();
  await readAgain();
  assert.deepEqual(states(), []);
});

test('A list’s rows are its news: an item page’s switch for a plugin’s item takes them away', async () => {
  await alphaInstalled();
  await applyClick({ kind: 'skills', items: [], rows: [], changes: [], said: '', pluginsOnly: true, plugins: { ops: [] } });
  assert.deepEqual(states(), []);
});

test('Beside a sentence naming several plugins, Undo names the one it reverses: the last click’s', async () => {
  start();
  for (const name of ['alpha', 'beta']) turnPlugin(entry, name, 'on');
  await settled();
  await main.answer(installed('alpha'));
  await main.answer(installed('beta'));
  assert.equal(app.said.text, 'alpha: installed in Claude Code; beta: installed in Claude Code.');
  assert.equal(undoLabel(), 'Undo beta');
  // A list of one names one plugin: plain Undo.
  await alphaInstalled();
  assert.equal(undoLabel(), 'Undo');
});

test('A plugin that partly failed is said once at the list’s end, with where it went and where not', async () => {
  start();
  for (const name of ['alpha', 'beta']) turnPlugin(entry, name, 'on');
  await settled();
  await main.answer(installed('alpha'));
  const codexRefused = { ...report('failed', 'Not installed. Codex refused it.'), tool: 'codex-cli' as const };
  await main.answer({ done: [...installed('beta').done, { source: '/market', marketName: 'team', plugin: 'beta', tool: 'codex-cli', action: 'install', report: codexRefused }], before: null, back: [] });
  assert.equal(app.said.text, 'alpha: installed in Claude Code; beta: installed in Claude Code, not in Codex.');
  // Its failure, with why, is in the problems band, as any failure is.
  assert.deepEqual(lastLines().filter(line => !line.ok).map(line => `${line.plugin}: ${line.text}`), ['beta: Codex: Not installed. Codex refused it.']);
});

test('After two clicks on one plugin’s boxes, Undo names the click it reverses: the plugin and its tool', async () => {
  start();
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(installed('alpha'));
  await main.answer(installed('alpha'));
  assert.equal(undoLabel(), 'Undo alpha in Claude Code');
});

test('A later click on a plugin in a tool is what the run’s sentence says of that tool: a tick then an untick of Claude Code reads turned off', async () => {
  start();
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(installed('alpha'));
  await main.answer({ done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: '', runs: [] } }], before: null, back: [] });
  assert.deepEqual(lastLines().map(line => line.text), ['turned off in Claude Code']);
});

test('A box’s hover says only what its click and its Undo do there: a copy already off in its tool’s own settings; a tick on an Off plugin another tool has on', () => {
  const two = { ...view, tools: ['claude-cli', 'copilot-cli'], clis: { 'claude-cli': true, 'copilot-cli': true } } as PluginsView;
  const drawn = (on: boolean, states: MarketplaceView['states'][string]) => {
    const shown = { ...entry, states: { alpha: states } } as MarketplaceView;
    const tools = Object.fromEntries(two.tools.map(tool => [tool, owedTo({ on, except: [] }, tool, toolNow(two, shown, 'alpha', tool, undefined, false), two.tools)]));
    return { ...shown, switches: { alpha: { entry: { on, except: [] }, tools } } };
  };
  const hover = (shown: MarketplaceView, tool: HarnessId) => findById(toolBox(two, shown, plugin('alpha'), tool, 0, undefined), `pbox-0-alpha-${tool}`)?.attrs.title;
  // On here, and turned off in Claude Code with its own command: unticked kept-off box; one tick turns it on, Undo turns it off.
  assert.equal(hover(drawn(true, { 'claude-cli': { state: 'installed', path: '/x', off: true } }), 'claude-cli'),
    'Off in Claude Code: still installed, with its data and settings. Click to turn alpha on in Claude Code. Undo turns it off again.');
  // Off here, and on in Claude Code by its own command: a tick on Copilot CLI's kept copy turns it on there, not there alone.
  assert.equal(hover(drawn(false, { 'claude-cli': { state: 'installed', path: '/x' }, 'copilot-cli': { state: 'installed', path: '/y', off: true } }), 'copilot-cli'),
    'Off in Copilot CLI: still installed, with its data and settings. Click to turn alpha on in Copilot CLI. Undo turns it off again.');
  // Ticked on Copilot CLI's live folder copy: says turned off, kept installed, never taken out.
  assert.equal(hover(drawn(true, { 'copilot-cli': { state: 'installed', path: '/y', live: true } }), 'copilot-cli'),
    'Copilot CLI: installed, loaded live from the marketplace folder. Click to turn alpha off in Copilot CLI, kept installed: it stays off until you tick it again. Undo turns it on again.');
});

test('A new run on Plugins clears what an earlier action’s stop said, as before; a click joining a run leaves it', async () => {
  start();
  market.problem = 'Stopped before beta: Codex refused it.';
  market.lastRun = { done: [], undo: false, home: '/home' };
  turnPlugin(entry, 'alpha', 'on');
  assert.equal(market.problem, undefined);
  market.problem = 'Stopped: a later word.';
  turnPlugin(entry, 'beta', 'on');
  assert.equal(market.problem, 'Stopped: a later word.');
  await settled();
  await main.answer(installed('alpha'));
  await main.answer(installed('beta'));
});

// ---------- An item page's switches ----------

/** Each item On or Off as main last answered for it (On before), by its row id: what a row's state is now, as the page would read it from its view. */
const onNow = new Map<string, boolean>();
/** A skill's switch (or `kind`'s) clicked on the page open, as matrix.ts flip sends it: drawn as the row was (its latest unended click's state, else as it is now). */
function flip(name: string, on: boolean, made = () => {}, kind: PageKind = 'skills') {
  const id = rowId(kind, name), seen = wantedOn(kind, name) ?? onNow.get(id) ?? true;
  queueClick({ kind, key: name, on }, name, () => {
    made();
    return { kind, items: [name], rows: [{ kind, key: name }], changes: [{ key: name, on, except: [], seenOn: seen }], offClick: !on, said: (notIn: HarnessId[]) => `${name} is ${on ? 'on' : 'off'}${notIn.length ? ', but still in Claude Code' : ''}.` };
  }, () => onNow.get(id) ?? true);
}
/** What main did of one click on `kind`'s row: the item written or removed in Claude Code, or the click refused as a whole, or a write that failed. */
const did = (name: string, on = false, kind: PageKind = 'skills'): PassResult => { onNow.set(rowId(kind, name), on); return { results: [{ item: name, harness: 'claude-cli', outcome: on ? 'written' : 'removed', message: '' }], writes: 1, reloads: [] }; };
const refusedAsStale = (name: string): PassResult => ({ results: [{ item: name, outcome: 'held', unchanged: true, message: `${name} changed since the page was read. Nothing was changed; read again.` }], writes: 0, reloads: [] });

const failedWrite = (name: string): PassResult => ({ results: [{ item: name, harness: 'claude-cli', outcome: 'failed', message: 'Its folder couldn’t be written.' }], writes: 0, reloads: [] });

function onLibrary() {
  start();
  onNow.clear();
  flashRequests.clear();
  Object.assign(app, { page: 'library', harness: undefined });
}

/** The Library, on a home of one skill (its notices in the header: headerNotices): the next read brings `change`, every read after it the home as it was. */
function backgroundWhileReading(t: TestContext, change: 'skills' | 'agents' | 'caught up' = 'skills') {
  onLibrary();
  const tools = ['copilot-cli'];
  const kind = { tools, items: [], notices: [], gate: { state: 'open' }, unread: [], problems: [] };
  const home = { home: '/home', label: 'Practice', sync: { managed: tools, present: tools, caughtUp: [], gate: { state: 'open' }, access: { allowed: true } },
    skills: { ...kind, items: [{ key: 'notes', name: 'notes', description: '', copies: {}, except: [], on: true }], library: { bar: { key: 'bar', name: 'bar', deleted: true, except: [] } } }, mcp: kind, agents: kind } as unknown as HomeView;
  app.home = home;
  const notice: ItemNotice = { kind: 'deleted-by-hand', key: 'notes', item: 'notes', history: 'deletion',
    winner: 'copilot-cli', losers: [], orderProved: true };
  const reads = t.mock.method(api, 'refresh', async () => home);
  const background: HomeView = change === 'caught up'
    ? { ...home, sync: { ...home.sync, caughtUp: [{ item: 'bar', harness: 'copilot-cli', outcome: 'written', message: '', of: 'skills' }] } }
    : { ...home, [change]: { ...home[change], notices: [notice] } };
  reads.mock.mockImplementationOnce(async () => background);
  return home;
}

test('Refresh draws the notice a background read brought while the page was busy', async t => {
  backgroundWhileReading(t);
  const draws: string[][] = [];
  setRenderer(() => { if (!acting()) draws.push(app.home!.skills.notices.map(n => n.history)); });
  try {
    main.syncChanged();
    await readAgain();
    assert.deepEqual(draws[0], ['deletion']);
    assert.doesNotMatch(app.said.text, /Nothing changed/);
  } finally { setRenderer(() => {}); }
});

test('Refresh beside a notice an earlier read drew says what it read and stops there; once the notice is dismissed, it says "Nothing changed"', async t => {
  backgroundWhileReading(t);
  main.syncChanged();
  await settled();
  const noticeDrawn = () => textOf(headerNotices(false)?.lines).includes('notes was deleted in Copilot CLI');
  assert.equal(noticeDrawn(), true);
  await readAgain();
  assert.deepEqual([app.said.text, noticeDrawn(), app.said.quiet], ['Read 1 skill, 0 MCP servers and 0 agents.', true, false]);
  // Dismissed by its ×, or by its Undo, which History offers too, where the list isn't drawn again before the next Refresh.
  // (The tests after this one bring the same notice again.)
  app.dismissed.add('deletion');
  t.after(() => app.dismissed.delete('deletion'));
  await readAgain();
  assert.deepEqual([app.said.text, noticeDrawn(), app.said.quiet], ['Read 1 skill, 0 MCP servers and 0 agents. Nothing changed.', false, true]);
});

test('Another home opened from beside the last home’s notice says "Nothing changed": that notice goes with its home', async t => {
  const home = backgroundWhileReading(t);
  main.syncChanged();
  await settled();
  assert.match(textOf(headerNotices(false)?.lines), /notes was deleted in Copilot CLI/);
  t.mock.method(api, 'selectHome', async () => ({ ...home, home: '/other', label: 'Other' }));
  await loadHome('custom');
  assert.match(app.said.text, /^Opened Other\. Read 1 skill, 0 MCP servers and 0 agents\. Nothing changed\./);
  assert.equal(app.outcome?.act?.label?.startsWith('Go back to '), true, 'switching away from a home with On items keeps a visible outcome band');
  // Switching from a home with no On items and nothing changed is screen-reader-only on every page and width.
  for (const item of app.home!.skills.items) item.on = false;
  for (const item of Object.values(app.home!.skills.library)) item.on = false;
  t.mock.method(api, 'selectHome', async () => ({ ...home, home: '/quiet', label: 'Quiet' }));
  await loadHome('custom');
  assert.equal(app.said.text, 'Opened Quiet. Read 1 skill, 0 MCP servers and 0 agents. Nothing changed.');
  assert.deepEqual([app.outcome, app.said.quiet], [undefined, true], 'routine home switch with nothing changed and no syncing home left is screen-reader-only');
});

test('A deletion notice held during Delete leaves the finished result and its Undo in the header: the notice is only counted', async t => {
  backgroundWhileReading(t);
  main.syncChanged();
  const click = applyClick({ kind: 'skills', items: ['bar'], rows: [{ kind: 'skills', key: 'bar' }], changes: [{ key: 'bar', on: true, except: [], deleted: true }], said: 'Deleted bar.' });
  await main.pass({ ...did('bar'), made: ['delete-bar'] });
  await click;
  assert.deepEqual([app.said.text, app.outcome?.text, app.outcome?.act?.label], ['Sync changed notes.', 'Deleted bar.', 'Undo']);
});

for (const [change, status, notices] of [
  ['skills', 'Sync changed notes.', ['deletion']],
  ['caught up', 'Opened Practice. Read 1 skill, 0 MCP servers and 0 agents.', []],
] as const) {
  test(`Opening the selected home with a held ${change === 'skills' ? 'notice' : 'catch-up'}: the status and notices on its first finished draw`, async t => {
    const home = backgroundWhileReading(t, change);
    t.mock.method(api, 'selectHome', async () => home);
    const draws: { status: string; notices: string[] }[] = [];
    setRenderer(() => {
      if (!acting()) draws.push({ status: announcement.dataset.text, notices: app.home!.skills.notices.map(n => n.history) });
    });
    try {
      main.syncChanged();
      await loadHome('fixture');
      assert.deepEqual(draws[0], { status, notices });
    } finally { setRenderer(() => {}); }
  });
}

test('Four switches clicked in a row: each row is drawn as clicked at once, main gets one at a time, and the header says the run once', async () => {
  onLibrary();
  for (const name of ['a', 'b', 'c', 'd']) flip(name, false);
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map(name => wantedOn('skills', name)), [false, false, false, false, undefined]);
  await settled();
  assert.deepEqual(main.sent, ['a off, seen on']);
  // The page acts, saying why its other writes are off; the rows' switches still take clicks (they join the list).
  assert.equal(acting(), 'Waits until the switches clicked are done.');
  await main.pass(did('a'));
  assert.equal(app.outcome?.text, '1 skill is off: a; 3 to go.');
  for (const name of ['b', 'c', 'd']) await main.pass(did(name));
  assert.deepEqual(main.sent, ['a off, seen on', 'b off, seen on', 'c off, seen on', 'd off, seen on']);
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, main.reads.home], ['4 skills are off: a, b, c and d.', false, 4]);
  assert.deepEqual([clickList.running, acting(), wantedOn('skills', 'a')], [false, undefined, undefined]);
});

test('A second click on a row whose click still waits takes it back: nothing is sent for it, and it is drawn as it was', async () => {
  onLibrary();
  flip('a', false);
  flip('b', false);
  await settled();
  assert.equal(takeBack('skills', 'b'), true);
  assert.equal(wantedOn('skills', 'b'), undefined);
  await main.pass(did('a'));
  assert.deepEqual([main.sent, app.outcome?.text], [['a off, seen on'], 'a is off.']);
});

test('A second click on a row whose click runs is not a take-back: it runs after, from the state its row was drawn in, and is said as it left the row', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  assert.equal(takeBack('skills', 'a'), false);
  flip('a', true);
  assert.equal(wantedOn('skills', 'a'), true);
  await main.pass(did('a'));
  await main.pass(did('a', true));
  assert.deepEqual([main.sent, app.outcome?.text], [['a off, seen on', 'a on, seen off'], '1 skill is on: a.']);
});

test('Three clicks where the second is refused: the first and third are done, and the result says first that the second didn’t go through, its reason a problem line', async () => {
  onLibrary();
  for (const name of ['a', 'b', 'c']) flip(name, false);
  await settled();
  await main.pass(did('a'));
  await main.pass(refusedAsStale('b'));
  await main.pass(did('c'));
  assert.deepEqual([main.sent.length, app.outcome?.text, app.outcome?.reasons, app.outcome?.warn], [3, '1 of 3 didn’t go through in every tool: b. 2 skills are off: a and c.', ['b changed since the page was read. Nothing was changed; read again.'], true]);
});

test('A click is worked out in its turn, after the home is read for the click before it', async () => {
  onLibrary();
  const readsWhenMade: number[] = [];
  flip('a', false, () => readsWhenMade.push(main.reads.home));
  flip('b', false, () => readsWhenMade.push(main.reads.home));
  await settled();
  await main.pass(did('a'));
  await main.pass(did('b'));
  assert.deepEqual(readsWhenMade, [0, 1]);
});

test('A click with nothing left to change in its turn (the click before it took its whole plugin with it) counts as asked: no problem line', async () => {
  onLibrary();
  flip('a', false);
  queueClick({ kind: 'skills', key: 'b', on: false }, 'b', () => undefined, () => false);
  await settled();
  await main.pass(did('a'));
  assert.deepEqual([main.sent, app.outcome?.text, app.outcome?.reasons, app.outcome?.warn], [['a off, seen on'], '2 skills are off: a and b.', [], false]);
});

test('A click soon after the run’s last click ended joins the run; once its × ends it, the next click starts a new run', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  await main.pass(did('a'));
  flip('b', false);
  await settled();
  await main.pass(did('b'));
  assert.equal(app.outcome?.text, '2 skills are off: a and b.');
  closeResult();
  flip('c', false);
  await settled();
  await main.pass(did('c'));
  assert.equal(app.outcome?.text, 'c is off.');
});

test('Each row is said as the run left it: a row a later click turned back on is said on', async () => {
  onLibrary();
  flip('a', false);
  flip('b', false);
  await settled();
  await main.pass(did('a'));
  // b's click, as main ran it, also put a back on (as a plugin's whole switch does).
  onNow.set(rowId('skills', 'a'), true);
  await main.pass(did('b'));
  assert.equal(app.outcome?.text, '1 skill is off: b; 1 skill is on: a.');
});

test('A click that failed is said first as not gone through in every tool, and not counted among those done; its own sentence is no reason (its problem line says it)', async () => {
  onLibrary();
  for (const name of ['a', 'b', 'c']) flip(name, false);
  await settled();
  await main.pass(did('a'));
  await main.pass(failedWrite('b'));
  await main.pass(did('c'));
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.warn], ['1 of 3 didn’t go through in every tool: b. 2 skills are off: a and c.', [], true]);
});

// Off in Central Knot and in Codex, but Claude Code's folder couldn't be written: the click did part of its work.
const partly = (name: string): PassResult => { onNow.set(rowId('skills', name), false); return { results: [{ item: name, harness: 'codex-cli', outcome: 'removed', message: '' }, { item: name, harness: 'claude-cli', outcome: 'failed', message: 'Its folder couldn’t be written.' }], writes: 1, reloads: [] }; };

test('One click that left something undone says so first for On failures, while a partial Off refusal keeps its concise "still in" sentence', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  await main.pass(failedWrite('a'));
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.namesShortfall], ['a is off, but still in Claude Code.', true, true]);
  closeResult();
  flip('b', true);
  await settled();
  await main.pass(failedWrite('b'));
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.namesShortfall], ['Didn’t go through in every tool: b is on, but still in Claude Code.', true, undefined]);
});

test('A row clicked again after its click failed is said as its last click left it: no lead, no reason and no problem line left from before', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  await main.pass(failedWrite('a'));
  flip('a', true);
  await settled();
  await main.pass(did('a', true));
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.warn, app.skillsResult?.results.filter(keptBack)], ['1 skill is on: a.', [], false, []]);
});

test('A row whose next click is refused whole still says what its click before left undone: in the lead, its problem line, and no "Nothing changed"', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  await main.pass(partly('a'));
  flip('a', true);
  await settled();
  await main.pass(refusedAsStale('a'));
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.skillsResult?.results.filter(keptBack).map(entry => entry.harness)],
    ['1 of 1 didn’t go through in every tool: a. 1 is off.', ['a changed since the page was read. Nothing was changed; read again.'], ['claude-cli']]);
});

test('A run where every row fell short names them once: the lead names them, the sentence after it counts them', async () => {
  onLibrary();
  for (const name of ['a', 'b', 'c']) flip(name, false);
  await settled();
  for (const name of ['a', 'b', 'c']) await main.pass(partly(name));
  assert.equal(app.outcome?.text, '3 of 3 didn’t go through in every tool: a, b and c. All 3 are off.');
});

/**
 * A home whose skills, now Off, are `keys`: those in `linked` read by Codex and Pi through links into the shared folder, with no copy
 * of Central Knot's (skills.ts anotherWay), and `draft`, found with copies that differ, waiting for a choice of copy.
 */
function linkedHome(keys: string[], linked: string[]) {
  const tools = ['claude-cli', 'codex-cli', 'pi-cli'], readers = ['codex-cli', 'pi-cli'];
  const reads = (key: string) => (linked.includes(key) ? { anotherWay: Object.fromEntries(readers.map(tool => [tool, 'It has it through a link in its skills folder, which is not Central Knot’s copy.'])),
    loads: Object.fromEntries(readers.map(tool => [tool, { folder: key, name: key, skillFile: `/home/.agents/skills/${key}/SKILL.md`, switchedOff: false }])) } : {});
  const draft = { key: 'draft', name: 'draft', copies: { 'claude-cli': { hash: 'x' }, 'codex-cli': { hash: 'y' } }, takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } } };
  const empty = { tools, items: [], notices: [], problems: [], unread: [], library: {} };
  app.home = { home: '/home', label: 'Practice', sync: { present: tools, managed: tools, caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: { ...empty, items: [...keys.map(key => ({ key, name: key, copies: {}, ...reads(key) })), draft], library: Object.fromEntries(keys.map(key => [key, newItem(key, key)])) }, mcp: empty, agents: empty } as unknown as HomeView;
}
/** draft's Add in its turn: its copies differ, so the pass waits for a choice (librarypass.ts addClicked). */
const waitsForChoice: PassResult = { results: [{ item: 'draft', outcome: 'held', differs: true, message: 'Copies differ. Choose which copy to use.' }], writes: 0, reloads: [] };

test('A run of four Offs, two of them still read by Codex and Pi through links: after what went through, one sentence names the two and the tools that still read them', async () => {
  onLibrary();
  linkedHome(['a', 'b', 'c', 'd'], ['a', 'b']);
  for (const name of ['a', 'b', 'c', 'd']) flip(name, false);
  await settled();
  for (const name of ['a', 'b', 'c', 'd']) await main.pass(did(name));
  // It is no failure: no warning, and no reason.
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons], ['4 skills are off: a, b, c and d. Codex and Pi still read a and b another way.', false, []]);
});

test('A run where one row waits for a choice of copy: it is not counted On or Off, it is no reason, and a sentence says it waits', async () => {
  onLibrary();
  linkedHome(['a'], ['a']);
  flip('a', false);
  flip('draft', true);
  await settled();
  await main.pass(did('a'));
  await main.pass(waitsForChoice);
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons],
    ['1 skill is off: a. Codex and Pi still read a another way. draft has differing copies. Choose which copy every tool uses.', false, []]);
});

test('A row a refusal left Off, which tools still read, says both: first that it didn’t go through, then among the rows still read', async () => {
  onLibrary();
  linkedHome(['a', 'b'], ['a', 'b']);
  flip('a', false);
  flip('b', false);
  await settled();
  // a is Off in Central Knot, and its removal failed in Claude Code.
  onNow.set(rowId('skills', 'a'), false);
  await main.pass(failedWrite('a'));
  await main.pass(did('b'));
  assert.equal(app.outcome?.text, '1 of 2 didn’t go through in every tool: a. 1 skill is off: b. Codex and Pi still read a and b another way.');
});

test('Sync once is a new result too: a refused Off’s line from before goes when its result lands', async t => {
  onLibrary();
  linkedHome(['a'], []);
  flip('a', false);
  await settled();
  await main.pass(failedWrite('a'));
  assert.equal(app.skillsResult?.results.filter(keptBack).length, 1);
  t.mock.method(api, 'syncNow', async () => ({ view: app.home, text: 'Synced once.', reasons: [], warn: false, history: false, reloads: [] }));
  await syncNow();
  assert.deepEqual([app.outcome?.text, app.skillsResult?.results.filter(keptBack) ?? []], ['Synced once.', []]);
});

test('The background’s line for a failed removal stands while the view still owes that removal, in Automatic sync’s own words while it is on; one no longer owed is not said', () => {
  onLibrary();
  linkedHome(['a', 'b'], []);
  // a's removal from Claude Code is still owed; b's went through at a later pass in the same delivered history (main.ts keepPass).
  const plan = (remove: string[]) => ({ orderProved: true, keep: [], write: [], remove, forget: [], current: [], ownCopy: [] });
  const items = app.home!.skills.items as unknown as { key: string; plan?: unknown }[];
  items.find(item => item.key === 'a')!.plan = plan(['claude-cli']);
  items.find(item => item.key === 'b')!.plan = plan([]);
  const failed = (item: string) => ({ item, harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, of: 'skills' as const, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' });
  app.home!.sync.caughtUp = [failed('a'), failed('b'), { item: 'b', harness: 'claude-cli', outcome: 'removed', of: 'skills', message: 'Removed. Central Knot keeps it.' }];
  app.home!.syncOn = true;
  assert.deepEqual(backgroundProblems().map(({ problem, retried }) => [problem.item, retried]), [['a', true]]);
  app.home!.syncOn = false;
  assert.deepEqual(backgroundProblems().map(({ problem, retried }) => [problem.item, retried]), [['a', false]]);
});

test('Under a result with no problem line of its own, the background’s lines show in their own band with their own ×, which closes them and leaves the result; under one with its own, they wait', t => {
  onLibrary();
  linkedHome(['a'], []);
  const plan = (remove: string[]) => ({ orderProved: true, keep: [], write: [], remove, forget: [], current: [], ownCopy: [] });
  (app.home!.skills.items as unknown as { key: string; plan?: unknown }[]).find(item => item.key === 'a')!.plan = plan(['claude-cli']);
  const failed = { item: 'a', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, of: 'skills' as const, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' };
  app.home!.sync.caughtUp = [failed];
  app.home!.syncOn = true;
  t.after(() => app.dismissed.delete(problemKey(failed)));
  const background = 'Automatic sync still couldn’t remove Claude Code’s copy of a. Central Knot will try again.';
  app.outcome = { page: 'library', band: true, text: 'b is off.', rows: [{ kind: 'skills', key: 'b' }] };
  const drawn = listResult();
  assert.deepEqual([drawn.length, textOf(drawn[0]).startsWith('b is off.'), textOf(drawn[1]).includes(background), !!findById(drawn[0], 'outcome-dismiss'), !!findById(drawn[1], 'problems-dismiss')],
    [2, true, true, true, true], 'the result, then the background’s line in a band of its own, each with its ×');
  findById(drawn[1], 'problems-dismiss').onclick({ stopPropagation() {} });
  assert.deepEqual([app.outcome?.text, listResult().map(node => textOf(node)).join(' | ').includes(background)], ['b is off.', false], 'its × closes it and leaves the result');
  app.dismissed.delete(problemKey(failed));
  // A result's own advice (a tool's stale marketplace) stays in a band of the result's, apart from the background's.
  app.outcome = { page: 'library', band: true, text: 'b is off.', stale: [{ tool: 'claude-cli', source: '/market', marketName: 'team', staleMarketplace: true, plugin: 'alpha', ok: false, text: '', short: '' }] };
  const withAdvice = listResult(), apart = (node: unknown) => 'data-background' in (node as { attrs: Record<string, string> }).attrs;
  assert.deepEqual([withAdvice.length, textOf(withAdvice[1]).startsWith('Claude Code uses its own copy of team'), apart(withAdvice[1]), apart(withAdvice[2]), textOf(withAdvice[2]).includes(background)],
    [3, true, false, true, true], 'the result, its advice in a band of its own, then the background’s line apart');
  app.outcome = { page: 'library', band: true, warn: true, text: 'Didn’t go through in every tool: b.', reasons: ['b (Codex): Could not write Codex’s copy.'] };
  assert.equal(listResult().map(node => textOf(node)).join(' | ').includes(background), false, 'under a result with a line of its own they wait');
});

test('A closed removal failure stays closed while owed, clears once no longer owed even with stale caughtUp, and returns if owed again', t => {
  onLibrary();
  const plan = (remove: string[]) => ({ orderProved: true, keep: [], write: [], remove, forget: [], current: [], ownCopy: [] });
  const tools = ['claude-cli', 'codex-cli', 'pi-cli'];
  const failedRemoval = {
    item: 'a', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, of: 'skills' as const,
    message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.',
  };
  const failedWrite = {
    item: 'b', harness: 'claude-cli' as const, outcome: 'failed' as const, of: 'skills' as const,
    message: 'Could not write Claude Code’s copy.',
  };
  const viewWith = (removeA: string[], caughtUp: HomeView['sync']['caughtUp']) => {
    const empty = { tools, items: [], notices: [], problems: [], unread: [], library: {} };
    const skills = {
      ...empty,
      items: [{ key: 'a', name: 'a', copies: {}, plan: plan(removeA) }, { key: 'b', name: 'b', copies: {}, plan: plan([]) }],
      library: { a: newItem('a', 'a'), b: newItem('b', 'b') },
    };
    return {
      home: '/home', label: 'Practice', syncOn: true, snapshots: [],
      sync: { present: tools, managed: tools, caughtUp, access: { allowed: true }, gate: { state: 'ready' } },
      skills, mcp: empty, agents: empty,
    } as unknown as HomeView;
  };
  const removalKey = problemKey(failedRemoval);
  const writeKey = problemKey(failedWrite);
  t.after(() => {
    app.dismissed.delete(removalKey);
    app.dismissed.delete(writeKey);
  });
  setHome(viewWith(['claude-cli'], [failedRemoval, failedWrite]), { reload: false });
  assert.deepEqual(backgroundProblems().map(({ problem, retried }) => [problem.item, retried]), [['a', true], ['b', false]]);
  app.dismissed.add(removalKey);
  app.dismissed.add(writeKey);
  setHome(viewWith(['claude-cli'], [failedRemoval, failedWrite]), { reload: false });
  assert.deepEqual([app.dismissed.has(removalKey), app.dismissed.has(writeKey), backgroundProblems()], [true, true, []]);
  setHome(viewWith([], [failedRemoval, failedWrite]), { reload: false });
  assert.deepEqual([app.dismissed.has(removalKey), app.dismissed.has(writeKey)], [false, true]);
  setHome(viewWith(['claude-cli'], [failedRemoval]), { reload: false });
  assert.deepEqual([app.dismissed.has(writeKey), backgroundProblems().map(({ problem, retried }) => [problem.item, retried])], [false, [['a', true]]]);
});

test('Sync once from the menu on Plugin marketplaces, an older run’s result there: the header draws Sync once’s result and its reasons, not the run’s', () => {
  start();
  market.lastRun = { done: installed('alpha').done, undo: false, home: '/home' };
  app.outcome = { page: 'plugins', band: true, warn: true, text: 'Not everything was synced.', reasons: [['notes', ' (Codex): Could not remove Codex’s copy yet.']] };
  const drawn = pluginsResult().map(textOf).join(' | ');
  assert.match(drawn, /Not everything was synced\./);
  assert.match(drawn, /notes \(Codex\): Could not remove Codex’s copy yet\./);
  assert.doesNotMatch(drawn, /alpha/);
});

test('A newer result with an action of its own takes an older refusal’s place on Plugin marketplaces: Remove from this list says itself with Add back, a Refresh between or not', async () => {
  // Each order: whether a Refresh came between, whether Add back is drawn, whether the old refusal still is.
  const seen: [boolean, boolean, boolean][] = [];
  for (const refresh of [false, true]) {
    start();
    turnPlugin(entry, 'alpha', 'on');
    await settled();
    await main.answer({ stopped, done: [] });
    if (refresh) await readAgain();
    await forgetMarketplace('/market');
    const drawn = pluginsResult();
    seen.push([refresh, drawn.some(node => !!findById(node, 'outcome-add-back')), drawn.map(textOf).join(' | ').includes(stopped)]);
  }
  assert.deepEqual(seen, [[false, true, false], [true, true, false]]);
});

test('A new run lets go every kind’s earlier click reasons: after two refusals stood 9 seconds, past the time a click joins their run (clicklist.ts JOIN_MS), an agent switched with no problem has no reason and no problem line, and the skills’ notices stay', async t => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    onLibrary();
    homeWith(t, [{ kind: 'skills', key: 'a' }, { kind: 'skills', key: 'b' }, { kind: 'agents', key: 'helper' }]);
    const notice: ItemNotice = { kind: 'deleted-by-hand', key: 'notes', item: 'notes', history: 'deletion', winner: 'claude-cli', losers: [], orderProved: true };
    flip('a', false);
    flip('b', false);
    await settled();
    await main.pass(failedWrite('a'));
    await main.pass({ ...failedWrite('b'), notices: [notice] });
    assert.equal(app.skillsResult?.results.filter(keptBack).length, 2);
    mock.timers.tick(9000);
    flip('helper', false, undefined, 'agents');
    await settled();
    await main.pass(offMade('agents', 'helper'));
    assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.skillsResult?.results.filter(keptBack), app.skillsResult?.notices], ['helper is off.', [], [], [notice]]);
  } finally { mock.timers.reset(); }
});

test('An Undo lets go every kind’s earlier click reasons: after a run whose skill was refused and whose agent went off, its Undo shows no skill’s problem line', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'a' }, { kind: 'agents', key: 'helper' }]);
  flip('a', false);
  flip('helper', false, undefined, 'agents');
  await settled();
  await main.pass(failedWrite('a'));
  await main.pass(offMade('agents', 'helper'));
  assert.equal(app.skillsResult?.results.filter(keptBack).length, 1);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, app.skillsResult?.results.filter(keptBack)], [['off-agents-helper'], 'Undone: helper is as before.', []]);
});

test('A run made on one tool’s page is said there only: on another tool’s page, the status bar says it, and no row there flashes', async () => {
  onLibrary();
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli' });
  flip('a', false);
  await settled();
  // As harnesspage.ts goHarness does: another tool's page, its header empty, the run ended.
  app.harness = 'codex-cli';
  leaveResults();
  await main.pass(did('a'));
  assert.deepEqual([app.outcome, app.said.text, flashRequests.has('skills-a')], [undefined, 'a is off.', false]);
  // A click there is a run of its own, said in its own header.
  flip('b', false);
  await settled();
  await main.pass(did('b'));
  assert.equal(app.outcome?.text, 'b is off.');
});

test('A click on a tool’s tab is that tool’s: the Library’s switch of its row, or another tool’s, neither takes it back nor is drawn from it; a refusal in its turn is said', async () => {
  onLibrary();
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills' });
  flip('a', false);
  // Claude Code's switch of b, waiting behind a's click, as matrix.ts tabFlip sends it; refused in its turn (its switch no longer stands).
  queueClick({ kind: 'skills', key: 'b', on: false, tool: 'claude-cli' }, 'b', () => 'b changed in Claude Code since the page was read. Nothing was changed.', () => true);
  assert.deepEqual([wantedOn('skills', 'b'), wantedOn('skills', 'b', 'codex-cli'), wantedOn('skills', 'b', 'claude-cli')], [undefined, undefined, false]);
  assert.deepEqual([takeBack('skills', 'b'), takeBack('skills', 'b', 'codex-cli'), clickList.turns.length], [false, false, 2]);
  await main.pass(did('a'));
  assert.deepEqual([main.sent, app.outcome?.warn, app.outcome?.reasons], [['a off, seen on'], true, ['b changed in Claude Code since the page was read. Nothing was changed.']]);
  // Its own switch takes a waiting click back.
  flip('c', false);
  queueClick({ kind: 'skills', key: 'b', on: false, tool: 'claude-cli' }, 'b', () => undefined, () => true);
  assert.equal(takeBack('skills', 'b', 'claude-cli'), true);
  await main.pass(did('c'));
});

test('A skill and an agent both named review are clicked apart: the agent’s click on Codex’s Agents tab waits; on the Library, review’s switch takes nothing back', async () => {
  onLibrary();
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'agents' });
  flip('a', false, undefined, 'agents');
  flip('review', false, undefined, 'agents');
  await settled();
  // To the Library before the agent's click runs: the skill's switch is a click of its own, not a take-back of the agent's.
  showPage('library');
  assert.equal(takeBack('skills', 'review'), false);
  flip('review', false);
  assert.deepEqual([wantedOn('agents', 'review'), wantedOn('skills', 'review')], [false, false]);
  await main.pass(did('a', false, 'agents'));
  await main.pass(did('review', false, 'agents'));
  await main.pass(did('review'));
  assert.deepEqual(main.sent, ['agent a off', 'agent review off', 'review off, seen on']);
  // The skill's row flashes on the Library; the agent's click was made on another page, said in the status bar, and flashes no row.
  assert.deepEqual([app.outcome?.text, flashRequests.has('skills-review'), flashRequests.has('agents-review')], ['review is off.', true, false]);
  // Back on Codex's Agents tab, an agent's click said there flashes the agent's row, not a skill's of its name.
  closeResult();
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'agents' });
  flip('notes', false, undefined, 'agents');
  await settled();
  await main.pass(did('notes', false, 'agents'));
  assert.deepEqual([app.outcome?.text, flashRequests.has('agents-notes'), flashRequests.has('skills-notes')], ['notes is off.', true, false]);
});

test('A click on Codex’s Agents tab that ends while Codex’s Skills tab is open is said in the status bar only: that header is the skills’', async () => {
  onLibrary();
  app.home!.sync.managed = ['codex-cli'];
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'agents' });
  flip('release-notes', false, undefined, 'agents');
  await settled();
  // As harnesspage.ts goHarness does for another tab: the header emptied, the run ended.
  app.harnessTab = 'skills';
  leaveResults();
  await main.pass(did('release-notes'));
  assert.deepEqual([app.outcome, app.said.text, flashRequests.has('agents-release-notes')], [undefined, 'release-notes is off.', false]);
});

test('A plugin’s skill named like your own: its switch’s click, and its Undo, ask for the plugin’s row’s flash, never your own’s', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'release-notes' }]);
  const key = 'issue-tracker@team/release-notes', theirs = `skills-${key}`;
  queueClick({ kind: 'skills', key, on: false }, 'release-notes', () => ({ kind: 'skills', items: ['release-notes'], rows: [{ kind: 'skills', key }], changes: [{ key: 'release-notes', on: false, except: [] }], said: 'release-notes is off in Claude Code.' }), () => false);
  await settled();
  await main.pass({ ...did('release-notes'), made: ['off-skills-release-notes'] });
  assert.deepEqual([flashRequests.has(theirs), flashRequests.has('skills-release-notes')], [true, false]);
  flashRequests.clear();
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, flashRequests.has(theirs), flashRequests.has('skills-release-notes')], ['Undone: release-notes is as before.', true, false]);
});

// ---------- Rows of several kinds in one result ----------

/**
 * A home whose library holds these items, Off as their clicks leave them (`on`: On, before a click), each with its row's facts
 * (`plugin`: a tool has it through a plugin too) and the History entry its Off made (`off-<kind>-<key>`, in this order, a second
 * apart): what an Undo decides its actions on (historyactions.ts libraryAction). `stopped`: a kind whose own record is damaged,
 * which stops its writes alone. Returns History's entries, which a test may change.
 */
function homeWith(t: TestContext, items: { kind: PageKind; key: string; plugin?: true }[], { stopped, on = false }: { stopped?: PageKind; on?: boolean } = {}) {
  const record = { 'skills': '', mcp: 'mcp:', agents: 'agent:' };
  const facts = (kind: PageKind) => items.filter(item => item.kind === kind).map(item => ({ key: item.key, name: item.key, copies: {}, ...(item.plugin ? { plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team' } } } : {}) }));
  const view = (kind: PageKind) => ({ tools: ['claude-cli', 'codex-cli'], items: facts(kind), notices: [], problems: [], unread: [], access: { allowed: true },
    gate: kind === stopped ? { state: 'stopped', reason: 'The MCP record is damaged. Nothing was written or deleted.' } : { state: 'ready' },
    library: Object.fromEntries(items.filter(item => item.kind === kind).map(item => [item.key, { ...newItem(item.key, item.key), on }])) });
  app.home = { home: '/home', label: 'Practice', sync: { present: ['claude-cli', 'codex-cli'], managed: ['claude-cli', 'codex-cli'], caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: view('skills'), mcp: view('mcp'), agents: view('agents'), profiles: { profiles: [] } } as unknown as HomeView;
  const events = items.map((item, at) => ({ id: `off-${item.kind}-${item.key}`, key: `${record[item.kind]}${item.key}`, kind: 'off', at: new Date(Date.UTC(2026, 10, 18, 9, 0, at)).toISOString() }));
  t.mock.method(api, 'history', async () => ({ events, days: 30 }));
  return events;
}
/** What main did of one kind's click: `name` off in Claude Code, and the History entry its Off made. */
const offMade = (kind: PageKind, name: string): PassResult => ({ ...did(name, false, kind), made: [`off-${kind}-${name}`] });
/** A row of `kind` as the page draws it, On, in the tools named. */
const itemRow = (kind: PageKind, name: string, copies: Record<string, string> = { 'claude-cli': `${name}-1` }) => ({ kind, key: name, name, description: '', copies, on: true, except: [] });

test('Turn these off clicked on the Library, then History opened before it is done: its result and its Undo stay the Library’s', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  turnTheseOff(theseOff([itemRow('skills', 'notes')]), [{ kind: 'agents', key: 'plug-1' }]);
  await settled();
  showPage('history');
  app.home!.skills.library.notes!.on = false;
  await main.pass(offMade('skills', 'notes'));
  // Its result names the page it was clicked on, so History's header shows neither it nor its Undo (matrix.ts outcomeShown).
  assert.deepEqual([app.outcome?.page, app.outcome?.act?.label, app.outcome?.unusedLeft], ['library', 'Undo', [{ kind: 'agents', key: 'plug-1' }]]);
});

test('Turn these off where one skill’s Off is refused as stale: the result says that one first, counts, names and flashes the one it turned off, and its Undo is about that one alone', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'spare' }], { on: true });
  turnTheseOff(theseOff([itemRow('skills', 'notes'), itemRow('skills', 'spare')]));
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [...did('notes').results, ...refusedAsStale('spare').results], writes: 1, reloads: [], made: ['off-skills-notes'] });
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, flashRequests.has('skills-notes'), flashRequests.has('skills-spare')],
    ['1 of 2 didn’t go through in every tool: spare. Turned off 1 skill with no use seen in the last 30 days: notes.',
      ['spare changed since the page was read. Nothing was changed; read again.'], true, false]);
  // The result kept is about notes alone too: its names, which its band makes bold (matrix.ts outcomeBand), and its rows.
  assert.deepEqual([app.outcome?.items, app.outcome?.rows], [['notes'], [{ kind: 'skills', key: 'notes', name: 'notes' }]]);
  flashRequests.clear();
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, flashRequests.has('skills-notes'), flashRequests.has('skills-spare')], [['off-skills-notes'], 'Undone: notes is as before.', true, false]);
});

test('An Undo across kinds whose plugin switch can’t be turned back and whose agent’s entry is stopped names nothing as before', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'agents', key: 'review' }]);
  // A plugin's skill switched off in Claude Code; its Undo, turning it back on there, fails.
  let calls = 0;
  t.mock.method(api, 'setPluginSkill', async () => ({ reports: [calls++ ? report('failed', 'Couldn’t turn it on.') : report('skill-off', 'Turned off.')] }));
  t.mock.method(api, 'restore', async (id: string) => { main.restored.push(id); return { stopped: 'The agents record is damaged.', results: [], reloads: [] }; });
  queueClick({ kind: 'skills', key: 'bar', on: false }, 'bar', () => ({ kind: 'skills', items: ['bar'], rows: [{ kind: 'skills', key: 'bar' }], changes: [], said: 'bar is off in Claude Code.', pluginsOnly: true,
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', skill: 'bar', action: 'skill-off' }] } }), () => false);
  flip('review', false, undefined, 'agents');
  await settled();
  await main.pass(offMade('agents', 'review'));
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn], ['Not all of it could be undone.', true]);
});

test('An Undo started on the Library, then History opened before it is done: its confirmation stays the Library’s', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }]);
  flip('notes', false);
  await settled();
  await main.pass(offMade('skills', 'notes'));
  app.outcome!.act!.run();
  showPage('history');
  await settled();
  // Its result names the page it was started on (app.ts busy), so History's header doesn't show it (matrix.ts outcomeShown).
  assert.deepEqual([main.restored, app.outcome?.text, app.outcome?.page], [['off-skills-notes'], 'Undone: notes is as before.', 'library']);
});

test('Turn these off where every kind refuses: nothing is turned off; the result says first what didn’t go through, and each kind’s reason is a line led by its name', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'mcp', key: 'github' }], { on: true });
  turnTheseOff(theseOff([itemRow('skills', 'notes'), itemRow('mcp', 'github')]), [{ kind: 'agents', key: 'plug-1' }]);
  await settled();
  await main.pass({ stopped: 'The skills record is damaged.', results: [], writes: 0, reloads: [] });
  await main.pass({ stopped: 'The MCP record is damaged.', results: [], writes: 0, reloads: [] });
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.act, flashRequests.size, app.outcome?.unusedLeft],
    ['2 of 2 didn’t go through in every tool: notes and github. Nothing changed.', ['Skills: The skills record is damaged.', 'MCP servers: The MCP record is damaged.'], undefined, 0, undefined]);
});

test('An Undo one of whose History entries is gone says not all of it could be undone, and puts back the rest', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'spare' }]);
  flip('notes', false);
  flip('spare', false);
  await settled();
  await main.pass(offMade('skills', 'notes'));
  await main.pass(offMade('skills', 'spare'));
  // The Undo is offered with both entries in History; spare's then goes from it (History's days pruned it, say) before the click.
  assert.equal(app.outcome?.act?.label, 'Undo');
  history.splice(history.findIndex(event => event.id === 'off-skills-spare'), 1);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, app.outcome?.reasons, app.outcome?.warn],
    [['off-skills-notes'], 'Not all of it could be undone.', ['1 History entry it was to put back is no longer in History.'], true]);
});

test('A skill and an agent both named review, and a server, switched on one page: one run, three counted, each review with its kind, each row flashed, and one Undo puts back all three, newest first', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'review' }, { kind: 'agents', key: 'review' }, { kind: 'mcp', key: 'github' }]);
  // Three kinds clicked on the Library, one place whatever its segment: one run, whatever each row's kind.
  flip('review', false);
  flip('review', false, undefined, 'agents');
  flip('github', false, undefined, 'mcp');
  // Two rows of one name are two rows: each is drawn as its own click asks.
  assert.deepEqual([wantedOn('skills', 'review'), wantedOn('agents', 'review'), wantedOn('mcp', 'github')], [false, false, false]);
  await settled();
  await main.pass(offMade('skills', 'review'));
  await main.pass(offMade('agents', 'review'));
  await main.pass(offMade('mcp', 'github'));
  assert.deepEqual(main.sent, ['review off, seen on', 'agent review off', 'server github off']);
  assert.equal(app.outcome?.text, '3 items are off: review (skill), review (agent) and github.');
  // The names it says, which its band makes bold, each review with its kind.
  assert.deepEqual(app.outcome?.items, ['review (skill)', 'review (agent)', 'github']);
  assert.deepEqual(['skills-review', 'agents-review', 'mcp-github'].map(id => flashRequests.has(id)), [true, true, true]);
  // Each kind's last result, which its problem lines are read from, holds its own clicks' results alone.
  assert.deepEqual((['skills', 'agents', 'mcp'] as const).map(kind => lastResult(kind)?.results.map(entry => entry.item)), [['review'], ['review'], ['github']]);
  flashRequests.clear();
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(main.restored, ['off-mcp-github', 'off-agents-review', 'off-skills-review']);
  assert.equal(app.outcome?.text, 'Undone: review (skill), review (agent) and github are as before.');
  assert.deepEqual(['skills-review', 'agents-review', 'mcp-github'].map(id => flashRequests.has(id)), [true, true, true]);
});

test('Turn these off across kinds, from the No use seen chip: a skill only some tools have is turned off, an agent a plugin also brings is left to its row, a server whose record is damaged is skipped and named first, and the agents after it go on; Undo puts back what went', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'mcp', key: 'github' }, { kind: 'agents', key: 'planner' }, { kind: 'agents', key: 'reviewer', plugin: true }], { stopped: 'mcp', on: true });
  const notes = itemRow('skills', 'notes'), github = itemRow('mcp', 'github', { 'claude-cli': 'github-1', 'codex-cli': 'github-1' });
  const planner = itemRow('agents', 'planner', { 'claude-cli': 'planner-1', 'codex-cli': 'planner-1' }), reviewer = itemRow('agents', 'reviewer');
  // The chip's band hands Turn these off its rows but the agent a plugin also brings, which is left to its own row.
  const off = toTurnOff([planner, reviewer, github, notes]);
  assert.deepEqual(off.map(row => row.key), ['planner', 'github', 'notes']);
  // A row's controls ask their own kind's gate: the server's record stops servers only.
  assert.deepEqual([whyKindReadOnly(app.home!, 'mcp'), whyKindReadOnly(app.home!, 'skills'), whyReadOnly(app.home!)], ['The MCP record is damaged. Nothing was written or deleted.', undefined, undefined]);
  turnTheseOff(theseOff(off));
  await settled();
  // Main turns each off; the home as it reads then has it Off, which its Undo is decided on.
  app.home!.skills.library.notes!.on = app.home!.agents.library.planner!.on = false;
  await main.pass(offMade('skills', 'notes'));
  // Kind by kind, in turn: the servers' click goes once the skills' is done, and main refuses it; the agents' goes after it.
  await main.pass({ stopped: 'The MCP record is damaged. Nothing was written or deleted.', results: [], writes: 0, reloads: [] });
  await main.pass(offMade('agents', 'planner'));
  assert.deepEqual(main.sent, ['notes off, seen on', 'server github off', 'agent planner off']);
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.warn, app.outcome?.act?.label],
    ['1 of 3 didn’t go through in every tool: github. Turned off 2 items with no use seen in the last 30 days: notes and planner.',
      ['MCP servers: The MCP record is damaged. Nothing was written or deleted.'], true, 'Undo']);
  app.outcome!.act!.run();
  await settled();
  // Each entry's Undo puts its item back in the tools it had, and only those: tests/undo.test.ts, on real files.
  assert.deepEqual([main.restored, app.outcome?.text], [['off-agents-planner', 'off-skills-notes'], 'Undone: notes and planner are as before.']);
});

test('Turn these off with a skill and an agent of one name, the skill kept back by a tool: the lead names it by its kind, and the sentence after it names only what went through', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'review' }, { kind: 'agents', key: 'review' }], { on: true });
  turnTheseOff(theseOff([itemRow('skills', 'review'), itemRow('agents', 'review')]));
  await settled();
  app.home!.skills.library.review!.on = app.home!.agents.library.review!.on = false;
  await main.pass({ ...partly('review'), made: ['off-skills-review'] });
  await main.pass(offMade('agents', 'review'));
  assert.equal(app.outcome?.text, '1 of 2 didn’t go through in every tool: review (skill). Turned off 1 agent with no use seen in the last 30 days: review.');
});

test('Turn these off where every row it turned off is kept back by a tool: the lead names them, the sentence after it counts them', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'spare' }], { on: true });
  turnTheseOff(theseOff([itemRow('skills', 'notes'), itemRow('skills', 'spare')]));
  await settled();
  app.home!.skills.library.notes!.on = app.home!.skills.library.spare!.on = false;
  await main.pass({ results: [...partly('notes').results, ...partly('spare').results], writes: 2, reloads: [], made: ['off-skills-notes', 'off-skills-spare'] });
  assert.equal(app.outcome?.text, '2 of 2 didn’t go through in every tool: notes and spare. Both are off.');
});

test('Turn these off where one refreshed skill still loads in Codex from another copy: the result says Codex still reads that one another way, and leaves out the one with no other copy', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'spare' }, { kind: 'skills', key: 'standup' }], { on: true });
  const codexShared = {
    anotherWay: { 'codex-cli': 'Codex reads a copy in ~/.agents/skills, which is not Central Knot’s.' },
    loads: { 'codex-cli': { folder: 'spare', name: 'spare', skillFile: '/home/.agents/skills/spare/SKILL.md', switchedOff: false } },
  };
  t.mock.method(api, 'refresh', async () => ({
    ...app.home!,
    skills: {
      ...app.home!.skills,
      items: [{ key: 'spare', name: 'spare', copies: {}, ...codexShared }, { key: 'standup', name: 'standup', copies: {} }] as unknown as HomeView['skills']['items'],
      library: { spare: { ...newItem('spare', 'spare'), on: false }, standup: { ...newItem('standup', 'standup'), on: false } },
    },
  }));
  turnTheseOff(theseOff([itemRow('skills', 'spare'), itemRow('skills', 'standup')]));
  await settled();
  await main.pass({ results: [...did('spare').results, ...did('standup').results], writes: 2, reloads: [], made: ['off-skills-spare', 'off-skills-standup'] });
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons, app.outcome?.act?.label],
    ['Turned off 2 skills with no use seen in the last 30 days: spare and standup. Codex still reads spare another way.', false, [], 'Undo']);
});

test('Turn these off where a kind with a shared skill is refused and an MCP server goes through: only rows Off afterwards get the still-read sentence', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'spare' }, { kind: 'mcp', key: 'github' }], { stopped: 'skills', on: true });
  app.home!.skills.items = [{
    key: 'spare', name: 'spare', copies: {},
    anotherWay: { 'codex-cli': 'Codex reads a copy in ~/.agents/skills, which is not Central Knot’s.' },
    loads: { 'codex-cli': { folder: 'spare', name: 'spare', skillFile: '/home/.agents/skills/spare/SKILL.md', switchedOff: false } },
  }] as unknown as HomeView['skills']['items'];
  turnTheseOff(theseOff([itemRow('skills', 'spare'), itemRow('mcp', 'github')]));
  await settled();
  await main.pass({ stopped: 'The skills record is damaged. Nothing was written or deleted.', results: [], writes: 0, reloads: [] });
  app.home!.mcp.library.github!.on = false;
  await main.pass(offMade('mcp', 'github'));
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.warn, app.outcome?.act?.label],
    ['1 of 2 didn’t go through in every tool: spare. Turned off 1 MCP server with no use seen in the last 30 days: github.',
      ['Skills: The skills record is damaged. Nothing was written or deleted.'], true, 'Undo']);
  // Even if a kind went through, a row that is On again in the refreshed view does not get the still-read sentence.
  app.home!.skills.gate = { state: 'ready' };
  turnTheseOff(theseOff([itemRow('skills', 'spare'), itemRow('mcp', 'github')]));
  await settled();
  await main.pass(offMade('skills', 'spare'));
  app.home!.mcp.library.github!.on = false;
  await main.pass(offMade('mcp', 'github'));
  assert.equal(app.outcome?.text, 'Turned off 2 items with no use seen in the last 30 days: spare and github.');
});

test('An Undo across kinds whose agent’s entry is stopped: the agents’ entries before it are left, the skill’s and the server’s still go back, and it says so, the stop led by its kind', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'review' }, { kind: 'agents', key: 'review' }, { kind: 'agents', key: 'notes' }, { kind: 'mcp', key: 'github' }]);
  const stop = 'The agents record is damaged. Nothing was written or deleted.';
  t.mock.method(api, 'restore', async (id: string) => { main.restored.push(id); return id === 'off-agents-notes' ? { stopped: stop, results: [], reloads: [] } : { results: [], reloads: [] }; });
  flip('review', false);
  flip('review', false, undefined, 'agents');
  flip('notes', false, undefined, 'agents');
  flip('github', false, undefined, 'mcp');
  await settled();
  for (const [kind, name] of [['skills', 'review'], ['agents', 'review'], ['agents', 'notes'], ['mcp', 'github']] as const) await main.pass(offMade(kind, name));
  app.outcome!.act!.run();
  await settled();
  // Newest first: the server's, then the agent notes's, which stops; the agent review's is left, and the skill's goes back.
  assert.deepEqual(main.restored, ['off-mcp-github', 'off-agents-notes', 'off-skills-review']);
  assert.deepEqual([app.outcome?.text, app.outcome?.reasons, app.outcome?.warn], ['Not all of it could be undone; review (skill) and github are as before.', [`Agents: ${stop}`], true]);
});

test('A notice’s ask to flash a row lapses after its time, and a fresh ask then takes its place; Undo’s ask waits for the row', () => {
  flashRequests.clear();
  askFlash('skills-notes', Date.now() - 1);
  askFlash('skills-notes', Date.now() + 3000);
  assert.ok(flashRequests.get('skills-notes')! > Date.now());
  flashRequests.set('skills-standup', Infinity);
  askFlash('skills-standup', Date.now() + 3000);
  assert.equal(flashRequests.get('skills-standup'), Infinity);
});

test('A click 8 seconds after the run’s last click ended starts a new run (clicklist.ts JOIN_MS); the run’s result shows until then', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    onLibrary();
    flip('a', false);
    await settled();
    await main.pass(refusedAsStale('a'));
    mock.timers.tick(8000);
    assert.equal(app.outcome?.text, 'Didn’t go through in every tool: a changed since the page was read. Nothing was changed; read again.');
    flip('b', false);
    await settled();
    await main.pass(did('b'));
    assert.deepEqual([app.outcome?.text, app.outcome?.reasons], ['b is off.', []]);
  } finally { mock.timers.reset(); }
});

test('× ends the run: its clicks still waiting go on as a run of their own, whose result names only them', async () => {
  onLibrary();
  for (const name of ['a', 'b', 'c']) flip(name, false);
  await settled();
  await main.pass(did('a'));
  assert.equal(app.outcome?.text, '1 skill is off: a; 2 to go.');
  closeResult();
  await main.pass(did('b'));
  assert.equal(app.outcome?.text, '1 skill is off: b; 1 to go.');
  await main.pass(did('c'));
  assert.equal(app.outcome?.text, '2 skills are off: b and c.');
});

test('Another page opened and left while a run is carried out does not end it: the run is said whole, and its one Undo puts back all of it', async t => {
  onLibrary();
  homeWith(t, ['a', 'b', 'c'].map(key => ({ kind: 'skills', key })));
  for (const name of ['a', 'b', 'c']) flip(name, false);
  await settled();
  await main.pass(offMade('skills', 'a'));
  showPage('history');
  showPage('library');
  await main.pass(offMade('skills', 'b'));
  await main.pass(offMade('skills', 'c'));
  assert.equal(app.outcome?.text, '3 skills are off: a, b and c.');
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(main.restored, ['off-skills-c', 'off-skills-b', 'off-skills-a']);
});

test('A run left for another page: its result is said in the status bar, never in the header of the page open', async () => {
  onLibrary();
  flip('a', false);
  await settled();
  showPage('history');
  await main.pass(did('a'));
  assert.deepEqual([app.outcome, app.said.text], [undefined, 'a is off.']);
});

/** The result told last, read afresh (an assert that it is gone can't narrow later reads). */
const lastSaid = () => app.outcome;
test('A result stays, with its Undo, a minute after the run’s last click, and so does its Undo’s confirmation; each goes at its ×, a newer result or another page', async t => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    onLibrary();
    homeWith(t, ['a', 'b', 'c'].map(key => ({ kind: 'skills', key })));
    flip('a', false);
    flip('b', false);
    await settled();
    await main.pass(offMade('skills', 'a'));
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, '1 skill is off: a; 1 to go.');
    await main.pass(offMade('skills', 'b'));
    mock.timers.tick(60_000);
    assert.deepEqual([app.outcome?.text, app.outcome?.act?.label], ['2 skills are off: a and b.', 'Undo']);
    // Its Undo's confirmation stays a minute too, until its ×.
    app.outcome!.act!.run();
    await settled();
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, 'Undone: a and b are as before.');
    closeResult();
    assert.equal(lastSaid(), undefined);
    // A newer result takes the place of the one before it.
    flip('c', false);
    await settled();
    await main.pass(offMade('skills', 'c'));
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, 'c is off.');
    flip('a', false);
    await settled();
    await main.pass(refusedAsStale('a'));
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, 'Didn’t go through in every tool: a changed since the page was read. Nothing was changed; read again.');
    // Another page lets it go, and the Library again has none of it.
    showPage('history');
    showPage('library');
    assert.equal(lastSaid(), undefined);
  } finally { mock.timers.reset(); }
});

test('A click 7 seconds after the run’s last click ended joins its run (clicklist.ts JOIN_MS), whose result then says both', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    onLibrary();
    flip('a', false);
    await settled();
    await main.pass(did('a'));
    mock.timers.tick(7000);
    flip('b', false);
    await settled();
    mock.timers.tick(2000);
    assert.equal(app.outcome?.text, 'a is off.');
    await main.pass(did('b'));
    assert.equal(app.outcome?.text, '2 skills are off: a and b.');
  } finally { mock.timers.reset(); }
});

// ---------- Rows pinned where they were ----------

/** The keys pinned on the list on screen now. */
const pinnedNow = () => [...app.pinned.rows.keys()];
/** A draw of MCP servers on which docs's own switch was clicked. */
const docsPinned = () => drawPage(() => pin(pinnedRows('MCP servers'), 'docs', 'on'));

test('A draw of the same list keeps the rows pinned on it; a draw of another list, or of none, lets them go', () => {
  start();
  docsPinned();
  drawPage(() => pinnedRows('MCP servers'));
  assert.deepEqual(pinnedNow(), ['docs']);
  drawPage(() => pinnedRows('Agents'));
  assert.deepEqual(pinnedNow(), []);
  docsPinned();
  drawPage(() => {});
  assert.deepEqual(pinnedNow(), []);
});

test('A read outside a draw only reads: the Plugins list read in the background leaves the rows pinned on MCP servers alone', () => {
  start();
  docsPinned();
  shownPlugins(entry);
  assert.deepEqual(pinnedNow(), ['docs']);
});

test('Refresh lets every pinned row go', async () => {
  start();
  docsPinned();
  await readAgain();
  assert.deepEqual(pinnedNow(), []);
});

test('Find keeps a pinned plugin where it was: gamma, pinned first, stays first with Find typed', () => {
  start();
  drawPage(() => { shownPlugins(entry); pin(app.pinned, 'gamma', 0); });
  market.nav.find = 'a';
  let order: string[] = [];
  drawPage(() => { order = shownPlugins(entry).map(plugin => plugin.name); });
  market.nav.find = '';
  assert.deepEqual(order, ['gamma', 'alpha', 'beta']);
});

// ---------- × on a result ----------

test('× on the run’s result closes its problem lines too', async () => {
  start();
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  await main.answer(refused('alpha'));
  market.problem = stopped;
  assert.equal(lastLines().filter(line => !line.ok).length, 1);
  closeRun();
  assert.deepEqual([lastLines(), market.problem], [[], undefined]);
});

// A plugin's switch clicked on Instructions or on a tool's Instructions tab (I2b's Turn off, a click as a tool's Plugins tab makes it):
// each is a place of its own (pluginstate.ts pluginsResultPlace), said on that page (pluginspage.ts runBand), never in the header.
const onPage = (page: 'plugins' | 'instructions' | 'hooks') => Object.assign(app, { page, harness: undefined });
const onTab = (harnessTab: 'plugins' | 'instructions', harness: HarnessId = 'claude-cli') => {
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  Object.assign(app, { page: 'harnesses', harness, harnessTab });
};
/** The run of the place open now, read afresh each time (a narrowing assert can't pin it). */
const runHere = () => market.lastRun;
const turnedOff = (tool: HarnessId = 'claude-cli', outcome: 'plugin-off' | 'failed' = 'plugin-off'): PluginTurnResult => ({
  done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool, action: 'plugin-off', report: { tool, outcome, changed: outcome !== 'failed', message: outcome === 'failed' ? 'Still on in Claude Code. It stopped with exit code 9.' : 'Turned off.', runs: [] } }],
  before: null, back: outcome === 'failed' ? [] : [{ source: '/market', marketName: 'team', plugin: 'alpha', tool, action: 'plugin-on' }] });

test('A switch clicked on Instructions keeps its result and Undo there through two visits; Plugins and Claude Code’s two tabs have none of it', async () => {
  start();
  onPage('instructions');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff());
  const here = () => [market.lastRun?.turn?.plugin, undoOps().length];
  assert.deepEqual(here(), ['alpha', 1]);
  for (const elsewhere of [() => onPage('plugins'), () => onTab('plugins'), () => onTab('instructions')]) {
    elsewhere();
    assert.deepEqual(here(), [undefined, 0]);
  }
  onPage('instructions');
  assert.deepEqual(here(), ['alpha', 1]);
});

test('A switch clicked on Codex’s Instructions tab is that tab’s alone, not Codex’s Plugins tab’s nor the Instructions page’s, and its Undo is said there', async () => {
  start();
  onTab('instructions', 'codex-cli');
  turnPlugin(entry, 'alpha', 'keep-out', 'codex-cli');
  await settled();
  await main.answer(turnedOff('codex-cli'));
  onTab('plugins', 'codex-cli');
  assert.equal(runHere(), undefined);
  onPage('instructions');
  assert.equal(runHere(), undefined);
  onTab('instructions', 'codex-cli');
  undoLast();
  await settled();
  assert.deepEqual([main.sent.at(-1), runHere()?.undo], ['alpha undone', true]);
  onTab('plugins', 'codex-cli');
  assert.equal(runHere(), undefined);
});

test('A run’s result stays a minute on Instructions and on Plugins; leaving Plugins takes Plugins’ clean result, and nothing of Instructions’', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    start();
    onPage('instructions');
    turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
    await settled();
    await main.answer(turnedOff());
    mock.timers.tick(60_000);
    assert.equal(runHere()?.turn?.plugin, 'alpha');
    onPage('plugins');
    turnPlugin(entry, 'beta', 'on');
    await settled();
    await main.answer(installed('beta'));
    mock.timers.tick(60_000);
    assert.equal(runHere()?.done[0]?.plugin, 'beta');
    showPage('history');
    onPage('plugins');
    assert.equal(runHere(), undefined);
    onPage('instructions');
    assert.equal(runHere()?.turn?.plugin, 'alpha');
  } finally { mock.timers.reset(); }
});

/**
 * Claude Code's card on Instructions, its strip showing alpha's group and beta's (beta keeps the strip there once alpha leaves it), and
 * where a run's band is drawn: on the card (under its strip) and in the bands above the cards.
 */
function claudeStrip() {
  const hook = { declaredIn: '/home/.claude/plugins/cache/team/alpha/1.0.0/hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo alpha' } };
  const alpha = { tool: 'claude-cli', plugin: 'alpha', marketName: 'team', items: [], listed: true, source: '/market', hooks: [hook] } as unknown as InstalledPlugin;
  const beta = { ...alpha, plugin: 'beta', hooks: [{ ...hook, declaredIn: '/home/.claude/plugins/cache/team/beta/1.0.0/hooks/hooks.json' }] } as InstalledPlugin;
  const file = { tool: 'claude-cli', path: '/home/.claude/CLAUDE.md', exists: true, text: '', hash: 'h', readers: 'Claude Code', notes: [], versions: [] } as unknown as InstructionFile;
  Object.assign(app.home!, { pluginItems: [alpha, beta], mode: 'custom', snapshots: [] });
  Object.assign(app.home!.sync, { access: { allowed: true } });
  app.instructions.data = [file];
  const drawnIn = () => [!!findById(instructionCard(file), 'plugins-result'), !!findById(instructionBands(), 'plugins-result')];
  return { alpha, beta, drawnIn };
}

test('A switch’s result is said under that tool’s rows on the page or tab it was clicked on, while they are drawn there; else at the top of that page; never on Plugin marketplaces; Undo reopens a closed fold unless focus moved', async t => {
  assert.equal(typeof hooksPage, 'function', 'hooksPage exported');
  start();
  onPage('hooks');
  const { alpha, beta } = claudeStrip();
  const pageBand = () => {
    const page = hooksPage();
    const card = findById(page, 'session-claude-cli');
    const bands = byClass(page, 'bands');
    return [!!findById(card, 'plugins-result'), !!findById(bands, 'plugins-result')];
  };
  // 1. On Instruction hooks: refusal under Claude Code's rows; turning off alpha with beta still there keeps band under Claude Code's rows; both off moves band to page top; Plugin marketplaces shows none of it.
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff('claude-cli', 'failed'));
  assert.deepEqual(pageBand(), [true, false], 'refusal sits under Claude Code’s rows on Instruction hooks');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  Object.assign(app.home!, { pluginItems: [{ ...alpha, off: true }, beta] });
  await main.answer(turnedOff());
  assert.deepEqual(pageBand(), [true, false], 'turning off alpha with beta remaining keeps result under Claude Code’s rows');
  onPage('plugins');
  assert.deepEqual(pluginsResult(), [], 'Plugin marketplaces shows none of Instruction hooks’ result');
  onPage('hooks' as any);
  // Both off: Claude Code's card leaves, band moves to top of Instruction hooks.
  Object.assign(app.home!, { pluginItems: [{ ...alpha, off: true }, { ...beta, off: true }] });
  assert.deepEqual(pageBand(), [false, true], 'emptied tool card moves result band to top of Instruction hooks');
  closeRun();
  assert.deepEqual(pageBand(), [false, false]);

  // 2. Run in two tools on Instruction hooks is said at the top.
  Object.assign(app.home!, { pluginItems: [alpha, beta] });
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  turnPlugin(entry, 'alpha', 'keep-out', 'codex-cli');
  await settled();
  await main.answer(turnedOff('claude-cli', 'failed'));
  await main.answer(turnedOff('codex-cli'));
  assert.deepEqual(pageBand(), [false, true], 'two-tool run sits at top of Instruction hooks');
  closeRun();

  // 3. On Instructions: fold open keeps result under Claude Code's rows; closing fold moves band to instructionBands(); Undo from closed fold reopens the fold and restores focus to sessionOffId (unless user moved focus elsewhere).
  onPage('instructions');
  const file = app.instructions.data![0]!;
  const insBand = () => [!!findById(instructionCard(file), 'plugins-result'), !!findById(instructionBands(), 'plugins-result')];
  findById(instructionCard(file), 'hooks-fold-claude-cli')!.onclick();
  assert.equal(!!findById(instructionCard(file), 'session-claude-cli'), true, 'fold opened');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  Object.assign(app.home!, { pluginItems: [{ ...alpha, off: true }, beta] });
  await main.answer(turnedOff());
  assert.deepEqual(insBand(), [true, false], 'on Instructions with fold open, result stays under Claude Code’s rows');
  // Close fold: band moves above cards.
  findById(instructionCard(file), 'hooks-fold-claude-cli')!.onclick();
  assert.deepEqual([!!findById(instructionCard(file), 'session-claude-cli'), ...insBand()], [false, false, true], 'closing fold moves band to instructionBands()');
  // Undo from closed fold reopens fold and focuses sessionOffId.
  const readyView = {
    ...view, clis: { 'claude-cli': true },
    marketplaces: [{
      ...entry,
      switches: {
        alpha: { state: 'on', tools: { 'claude-cli': { ticked: true } } },
        beta: { state: 'on', tools: { 'claude-cli': { ticked: true } } },
      },
    }],
  } as unknown as PluginsView;
  market.read.data = readyView;
  market.read.state = 'ready';
  t.mock.method(api, 'plugins', async () => readyView);
  const focused: string[] = [];
  const undoBtn = { ...element(), id: 'plugins-undo', focus() { focused.push('plugins-undo'); } };
  const offId = sessionOffId('claude-cli', '/market', 'alpha');
  let latestCard: any;
  setRenderer(() => { latestCard = instructionCard(file); });
  t.mock.method(document, 'getElementById', (id: string) => {
    if (id === 'announcement') return announcement;
    if (id === 'plugins-undo') return undoBtn;
    const hit = findById(latestCard, id);
    return hit ? { ...hit, focus() { focused.push(id); } } : null;
  });
  (document as any).activeElement = undoBtn;
  t.after(() => { (document as any).activeElement = null; setRenderer(() => {}); });
  t.mock.method(api, 'undoPluginTurn', async (_s: string, _p: string, _b: unknown, back: PluginOp[]) => {
    Object.assign(app.home!, { pluginItems: [alpha, beta] });
    return { done: back.map(op => ({ source: op.source, marketName: 'team', plugin: op.plugin, tool: op.tool, action: op.action, report: { tool: op.tool, outcome: 'plugin-on' as const, changed: true, message: 'Turned on.', runs: [] } })) };
  });
  t.mock.method(api, 'refresh', async () => app.home!);
  undoLast();
  await settled();
  assert.equal(!!findById(latestCard, 'session-claude-cli'), true, 'successful Undo reopens the initiating fold');
  assert.equal(focused.at(-1), offId, 'Undo returns focus to the restored Turn off button');
  // If user deliberately moved focus elsewhere while Undo ran, closed fold does NOT reopen.
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  Object.assign(app.home!, { pluginItems: [{ ...alpha, off: true }, beta] });
  await main.answer(turnedOff());
  findById(instructionCard(file), 'hooks-fold-claude-cli')!.onclick();
  assert.equal(!!findById(instructionCard(file), 'session-claude-cli'), false, 'fold closed before second Undo');
  const otherEl = { ...element(), id: 'ins-edit-claude-cli', isConnected: true, focus() { focused.push('ins-edit-claude-cli'); } };
  t.mock.method(api, 'undoPluginTurn', async (_s: string, _p: string, _b: unknown, back: PluginOp[]) => {
    (document as any).activeElement = otherEl;
    Object.assign(app.home!, { pluginItems: [alpha, beta] });
    return { done: back.map(op => ({ source: op.source, marketName: 'team', plugin: op.plugin, tool: op.tool, action: op.action, report: { tool: op.tool, outcome: 'plugin-on' as const, changed: true, message: 'Turned on.', runs: [] } })) };
  });
  undoLast();
  await settled();
  assert.equal(!!findById(latestCard, 'session-claude-cli'), false, 'closed fold stays closed when user moved focus elsewhere');
  assert.notEqual(focused.at(-1), offId, 'focus stays away from restored Turn off button when user moved focus');
});

test('pluginOffButton decides label (short, its plugin and tool in its accessible name), hover, hooksOff, wait/failed states, and wantView keeps lineBox cached while Instructions button waits', async t => {
  const hook = { declaredIn: '/h/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo a' } };
  const install = { tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'one', description: '' }], hooks: [hook] } as unknown as InstalledPlugin;
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: true }, canWrite: true }),
    { kind: 'button', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', also: '1 skill and 1 hook', title: 'Turns alpha off in Claude Code, with its 1 skill and 1 hook. Undo turns it on again.' });
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: true }, canWrite: true, hooksOff: true }),
    { kind: 'button', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', also: '1 skill', title: 'Turns alpha off in Claude Code, with its 1 skill. Undo turns it on again.' });
  assert.deepEqual(pluginOffButton(install, { current: false, readState: 'reading' }),
    { kind: 'wait', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', disabled: 'Reading marketplaces…', why: 'Reading…' });
  assert.deepEqual(pluginOffButton(install, { current: false, readState: 'failed', box: { ticked: true } }),
    { kind: 'wait', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', disabled: 'Marketplaces could not be read.', why: 'Marketplaces could not be read.' });
  // A listed plugin is on in its tool as the list was read (sessionhooks.ts): a box unticked since (its copy turned off by hand, say)
  // still offers the button, whose Off is that tool's own setting alone.
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: false }, canWrite: true }),
    { kind: 'button', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', also: '1 skill and 1 hook', title: 'Turns alpha off in Claude Code, with its 1 skill and 1 hook. Undo turns it on again.' });
  const waitingClick = { state: 'waiting' as const, tool: 'claude-cli' as const, what: 'tool-off' as const, said: { waiting: 'Waiting to turn off in Claude Code', running: 'Turning off in Claude Code…' } };
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: true }, canWrite: true, click: waitingClick }),
    { kind: 'wait', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', disabled: 'Waiting to turn off in Claude Code', why: 'Waiting to turn off in Claude Code' });
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: true }, canWrite: true, click: { ...waitingClick, state: 'running' } }),
    { kind: 'wait', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', disabled: 'Turning off in Claude Code…', why: 'Turning off in Claude Code…' });
  // Its own Off ended, its copy off now, and the list not read again yet: it still says it turns off, until the group goes.
  assert.deepEqual(pluginOffButton(install, { current: true, readState: 'ready', box: { ticked: false }, canWrite: true, click: { ...waitingClick, state: 'ended' } }),
    { kind: 'wait', label: 'Turn off plugin', name: 'Turn off plugin alpha in Claude Code', disabled: 'Turning off in Claude Code…', why: 'Turning off in Claude Code…' });
  // Start from a ready, actionable view (readId 6), then bump readId to 7: lineBox keeps its cached box for other pages, while Instructions’ own button waits and never trusts a failed read.
  start();
  onPage('instructions');
  claudeStrip();
  const ready = { ...view, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed' } } },
      switches: { alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
        tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } } }] } as unknown as PluginsView;
  let resolveRead: ((v: PluginsView | null) => void) | undefined;
  t.after(() => resolveRead?.(null));
  const pluginsMock = t.mock.method(api, 'plugins', async () => { main.reads.plugins++; return ready; });
  app.home!.readId = 6;
  const drawStrip = (file: InstructionFile) => toolHooks(file, sessionStrip(file.tool, app.home?.pluginItems ?? [], file)!, null);
  drawStrip(app.instructions.data![0]!);
  await settled();
  const id = sessionOffId('claude-cli', '/market', 'alpha');
  const actionable = drawStrip(app.instructions.data![0]!);
  assert.deepEqual([viewCurrent(), 'disabled' in (findById(actionable, id)?.attrs ?? {}), !!lineBox('alpha', 'team', '/market', 'claude-cli').box], [true, false, true]);
  pluginsMock.mock.mockImplementation(() => { main.reads.plugins++; return new Promise<PluginsView | null>(done => { resolveRead = done; }); });
  app.home!.readId = 7;
  const first = drawStrip(app.instructions.data![0]!);
  drawStrip(app.instructions.data![0]!);
  assert.equal(!!lineBox('alpha', 'team', '/market', 'claude-cli').box, true);
  await settled();
  assert.deepEqual([main.reads.plugins, findById(first, id)?.attrs.disabled, textOf(first).includes('Reading…')], [2, '', true]);
  resolveRead?.(null);
  resolveRead = undefined;
  await settled();
  const afterFail = drawStrip(app.instructions.data![0]!);
  assert.deepEqual([viewCurrent(), !!lineBox('alpha', 'team', '/market', 'claude-cli').box, findById(afterFail, id)?.attrs.disabled, textOf(afterFail).includes('Marketplaces could not be read.')], [false, true, '', true]);
});

test('Every cannot-turn-off group on Instructions draws compact Can’t be turned off here with a (?) holding the full explanation and command, and keeps error warnings standing', async t => {
  const findByClass = (node: any, cls: string, out: any[] = []): any[] => {
    if (!node || typeof node === 'string') return out;
    if (String(node.className ?? '').split(/\s+/).includes(cls)) out.push(node);
    for (const child of node.children ?? []) findByClass(child, cls, out);
    return out;
  };
  let mView: PluginsView = view;
  t.mock.method(api, 'plugins', async () => mView);
  const renderOne = async (install: InstalledPlugin, opts: { canWrite?: boolean; hasCli?: boolean } = {}) => {
    start();
    onPage('instructions');
    const file = { tool: install.tool, path: `/home/.${install.tool}/AGENTS.md`, exists: true, text: '', hash: 'h', readers: 'Tool', notes: [], versions: [] } as unknown as InstructionFile;
    Object.assign(app.home!, { readId: 50, pluginItems: [install], mode: 'custom', snapshots: [] });
    Object.assign(app.home!.sync, { access: { allowed: opts.canWrite ?? true } });
    app.instructions.data = [file];
    mView = { ...view, canWrite: opts.canWrite ?? true, tools: [install.tool], clis: { [install.tool]: opts.hasCli ?? true },
      marketplaces: [{ ...entry, plugins: [{ name: install.plugin, description: '' }],
        states: { [install.plugin]: { [install.tool]: install.problem ? { state: 'not-known', reason: install.problem } : { state: 'installed' } } },
        switches: { [install.plugin]: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: install.plugin, on: true, except: [] },
          tools: { [install.tool]: { wanted: true, has: 'whole', takes: true } } } } }] } as unknown as PluginsView;
    const drawStrip = () => toolHooks(file, sessionStrip(file.tool, app.home?.pluginItems ?? [], file)!, null);
    drawStrip();
    await settled();
    const card = drawStrip();
    const [group] = findByClass(card, 'session-group');
    const [head] = findByClass(group, 'session-head');
    return {
      buttons: findByClass(head, 'btn').length,
      whys: findByClass(group, 'session-why').map(node => {
        const [label] = findByClass(node, 'session-why-text');
        const [mark] = findByClass(node, 'info-mark');
        const [tip] = findByClass(node, 'info-card');
        return label && mark && tip
          ? { text: textOf(label), describedBy: !!tip.attrs.id && mark.attrs['aria-describedby'] === tip.attrs.id, detail: textOf(tip) }
          : { text: textOf(node), describedBy: false, detail: '' };
      }),
      warnings: findByClass(group, 'session-warning').map(textOf),
    };
  };
  const hook = { declaredIn: '/h/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo a' } };
  const copilotHook = { declaredIn: '/h/hooks.json', event: 'sessionStart', at: 0, launch: { shell: 'echo a' } };
  const base = (more: Partial<InstalledPlugin>): InstalledPlugin => ({ tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [], hooks: [hook], ...more });
  const cant = (detail: string) => ({ buttons: 0, whys: [{ text: 'Can’t be turned off here', describedBy: true, detail }], warnings: [] });

  // 1. Read-only home: compact state + (?) card, no dead button, no duplicate warning.
  assert.deepEqual(await renderOne(base({}), { canWrite: false }),
    cant('Saving is off in this home; open a writable home or turn it off in Claude Code.'));
  // 2. Folder unreadable (permission denied) and unreadable contents: one path, one standing warning line, no grey why line.
  const unreadableExpected = { buttons: 0, whys: [], warnings: ['Can’t read its hooks or turn it off here: its files couldn’t be read; check permissions on its folder.'] };
  assert.deepEqual(await renderOne(base({ hooks: undefined, problem: 'Claude Code lists it, but its files couldn’t be read.', problemKind: 'unreadable' })), unreadableExpected);
  assert.deepEqual(await renderOne(base({ hooks: undefined, problem: 'Its files couldn’t be read.', problemKind: 'unreadable' })), unreadableExpected);
  // 3. Files gone (vanished): one standing warning line naming what to check, no second line with the same cause.
  assert.deepEqual(await renderOne(base({ hooks: undefined, problem: 'Claude Code lists it, but its files are not where it records them.', problemKind: 'missing' })), {
    buttons: 0, whys: [], warnings: ['Can’t read its hooks or turn it off here: its files are missing; check its folder or reinstall it in Claude Code.'],
  });
  // 4. Not in this tool's marketplaces: compact state + (?) holding the explanation and terminal command (none for Codex), and Anthropic Directory.
  assert.deepEqual(await renderOne(base({ plugin: 'unlisted', marketName: 'other', source: undefined, listed: false })),
    cant('Claude Code doesn’t list its marketplace; run claude plugin disable unlisted@other --scope user.'));
  assert.deepEqual(await renderOne(base({ tool: 'copilot-cli', plugin: 'unlisted', marketName: 'other', source: undefined, listed: false, hooks: [copilotHook] })),
    cant('Copilot CLI doesn’t list its marketplace; run copilot plugin disable unlisted@other.'));
  assert.deepEqual(await renderOne(base({ tool: 'copilot-cli', plugin: 'unlisted', marketName: 'other', source: undefined, listed: false, live: true, hooks: [copilotHook] })),
    cant('Copilot CLI doesn’t list its marketplace; run copilot plugin uninstall unlisted@other.'));
  assert.deepEqual(await renderOne(base({ tool: 'codex-cli', plugin: 'unlisted', marketName: 'other', source: undefined, listed: false })),
    cant('Codex doesn’t list its marketplace; set enabled = false in Codex’s config.toml.'));
  assert.deepEqual(await renderOne(base({ plugin: 'dir-one', marketName: 'anthropic-plugin-directory', source: undefined, listed: false })),
    cant('It comes from the Anthropic Directory; turn it off in Claude Code (/plugin).'));
  // 5. Missing CLI: compact state + (?) holding why it can't be turned off here and what to do.
  assert.deepEqual(await renderOne(base({ tool: 'copilot-cli', hooks: [copilotHook] }), { hasCli: false }),
    cant('Copilot CLI’s command-line tool wasn’t found; install it and click Refresh.'));
});

test('Same plugin in two tools locks both while busy, keeps pressed group disabled until home read, focuses band on failure, and keeps other buttons steady (no Reading blink)', async t => {
  start();
  onPage('hooks');
  const { alpha, beta } = claudeStrip();
  const alphaWithSkill = { ...alpha, items: [{ kind: 'skill', name: 'one', description: '' }] } as unknown as InstalledPlugin;
  const codexInstall = { ...alphaWithSkill, tool: 'codex-cli' as const };
  const codexFile = { tool: 'codex-cli', path: '/home/.codex/AGENTS.md', exists: true, text: '', hash: 'h2', readers: 'Codex', notes: [], versions: [] } as unknown as InstructionFile;
  app.home!.pluginItems = [alphaWithSkill, beta, codexInstall];
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  app.instructions.data = [app.instructions.data![0]!, codexFile];
  const drawStrip = (file: InstructionFile) => toolHooks(file, sessionStrip(file.tool, app.home?.pluginItems ?? [], file)!, null);
  const readyView = (claudeOff: boolean) => ({ ...view, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
    marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed', off: claudeOff }, 'codex-cli': { state: 'installed' } }, beta: { 'claude-cli': { state: 'installed' } } },
      switches: {
        alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: claudeOff ? ['claude-cli'] : [] },
          tools: { 'claude-cli': { wanted: !claudeOff, has: 'whole', takes: true }, 'codex-cli': { wanted: true, has: 'whole', takes: true } } },
        beta: { entry: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: [] },
          tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } },
      } }] }) as unknown as PluginsView;
  let nextView = readyView(false);
  t.mock.method(api, 'plugins', async () => { main.reads.plugins++; return nextView; });
  app.home!.readId = 10;
  drawStrip(app.instructions.data[0]!);
  await settled();
  const claudeId = sessionOffId('claude-cli', '/market', 'alpha'), betaId = sessionOffId('claude-cli', '/market', 'beta'), codexId = sessionOffId('codex-cli', '/market', 'alpha');
  const focused: string[] = [];
  t.mock.method(document, 'getElementById', (id: string) => id === 'announcement' ? announcement
    : id === 'plugins-result' ? { ...element(), id, focus() { focused.push(id); } } : null);
  (document as unknown as { activeElement: unknown }).activeElement = document.body;
  t.after(() => { (document as unknown as { activeElement: unknown }).activeElement = null; });
  // Failure with no Undo focuses #plugins-result (which has tabindex=-1) and does not append "with its ...".
  findById(drawStrip(app.instructions.data[0]!), claudeId)?.onclick();
  await main.answer(turnedOff('claude-cli', 'failed'));
  assert.deepEqual([focused.at(-1), findById(drawStrip(app.instructions.data[0]!), 'plugins-result')?.attrs.tabindex, textOf(drawStrip(app.instructions.data[0]!)).includes('with its')], ['plugins-result', '-1', false]);
  // Press on Claude Code locks both alpha buttons while busy; before home read removes the group, pressed button stays disabled while Codex and beta stay live; after home read bumps readId, beta never blinks Reading….
  nextView = readyView(true);
  findById(drawStrip(app.instructions.data[0]!), claudeId)?.onclick();
  assert.deepEqual([findById(drawStrip(app.instructions.data[0]!), claudeId)?.attrs.disabled, findById(drawStrip(codexFile), codexId)?.attrs.disabled], ['', '']);
  let holdHome: (() => void) | undefined;
  t.after(() => holdHome?.());
  t.mock.method(api, 'refresh', () => { main.reads.home++; return new Promise<HomeView | null>(done => { holdHome = () => done({ ...app.home!, readId: 11, pluginItems: [{ ...alphaWithSkill, off: true }, beta, codexInstall] } as HomeView); }); });
  await main.answer(turnedOff('claude-cli'));
  assert.deepEqual([findById(drawStrip(app.instructions.data[0]!), claudeId)?.attrs.disabled, 'disabled' in (findById(drawStrip(codexFile), codexId)?.attrs ?? {})], ['', false]);
  const readsBeforeHome = main.reads.plugins;
  holdHome?.();
  holdHome = undefined;
  await settled();
  const cardAfter = drawStrip(app.instructions.data[0]!);
  assert.deepEqual([
    'disabled' in (findById(cardAfter, betaId)?.attrs ?? {}),
    textOf(cardAfter).includes('Reading…'),
    main.reads.plugins,
  ], [false, false, readsBeforeHome]);
});

test('Failed marketplaces re-read after a press marks the view failed, blocks a second press before home read, and keeps the first Undo', async t => {
  start();
  onPage('instructions');
  claudeStrip();
  const drawStrip = (file: InstructionFile) => toolHooks(file, sessionStrip(file.tool, app.home?.pluginItems ?? [], file)!, null);
  const ready = { ...view, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed' } } },
      switches: { alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
        tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } } }] } as unknown as PluginsView;
  const pluginsMock = t.mock.method(api, 'plugins', async () => { main.reads.plugins++; return ready; });
  app.home!.readId = 20;
  drawStrip(app.instructions.data![0]!);
  await settled();
  const id = sessionOffId('claude-cli', '/market', 'alpha');
  let holdHome: (() => void) | undefined;
  t.after(() => holdHome?.());
  t.mock.method(api, 'refresh', () => { main.reads.home++; return new Promise<HomeView | null>(done => { holdHome = () => done(null); }); });
  pluginsMock.mock.mockImplementation(async () => { main.reads.plugins++; return null; });
  findById(drawStrip(app.instructions.data![0]!), id)?.onclick();
  await main.answer(turnedOff('claude-cli'));
  const cardBetween = drawStrip(app.instructions.data![0]!);
  assert.deepEqual([market.read.state, viewCurrent(), findById(cardBetween, id)?.attrs.disabled, textOf(cardBetween).includes('Marketplaces could not be read.')], ['failed', false, '', true]);
  // A second click while failed does not run or replace the first press's Undo.
  const sentBefore = main.sent.length;
  findById(cardBetween, id)?.onclick();
  await settled();
  assert.deepEqual([main.sent.length, undoOps('instructions').length > 0], [sentBefore, true]);
  holdHome?.();
  holdHome = undefined;
  await settled();
});

test('Undo reads the home before marketplaces for the returned readId, and with two plugins off reverses only the latest from a home holding both off', async t => {
  start();
  onPage('instructions');
  const { alpha, beta } = claudeStrip();
  app.home!.pluginItems = [alpha, beta];
  const drawStrip = (file: InstructionFile) => toolHooks(file, sessionStrip(file.tool, app.home?.pluginItems ?? [], file)!, null);
  const off = new Set<string>();
  let readId = 30;
  const viewNow = () => ({ ...view, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed', off: off.has('alpha') } }, beta: { 'claude-cli': { state: 'installed', off: off.has('beta') } } },
      switches: {
        alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: off.has('alpha') ? ['claude-cli'] : [] }, tools: { 'claude-cli': { wanted: !off.has('alpha'), has: 'whole', takes: true } } },
        beta: { entry: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: off.has('beta') ? ['claude-cli'] : [] }, tools: { 'claude-cli': { wanted: !off.has('beta'), has: 'whole', takes: true } } },
      } }] }) as unknown as PluginsView;
  const order: string[] = [];
  t.mock.method(api, 'plugins', async (_fresh?: boolean, forReadId?: number) => { order.push(`plugins:${forReadId}`); main.reads.plugins++; return viewNow(); });
  t.mock.method(api, 'refresh', async () => {
    order.push(`home:${readId}`);
    main.reads.home++;
    return { ...app.home!, readId, pluginItems: [alpha, beta].map(item => (off.has(item.plugin) ? { ...item, off: true } : item)) } as HomeView;
  });
  t.mock.method(api, 'undoPluginTurn', async (_source: string, name: string, _before: unknown, back: PluginOp[]) => {
    main.sent.push(`${name} undone`);
    for (const op of back) if (op.action === 'plugin-on') off.delete(op.plugin);
    readId++;
    return { done: back.map(op => ({ source: op.source, marketName: op.marketName ?? 'team', plugin: op.plugin, tool: op.tool, action: op.action, report: { tool: op.tool, outcome: 'plugin-on' as const, changed: true, message: 'Turned on.', runs: [] } })) };
  });
  app.home!.readId = readId;
  drawStrip(app.instructions.data![0]!);
  await settled();
  const alphaId = sessionOffId('claude-cli', '/market', 'alpha'), betaId = sessionOffId('claude-cli', '/market', 'beta');
  // Turn alpha off, then beta off in the same run; the home now holds both off.
  findById(drawStrip(app.instructions.data![0]!), alphaId)?.onclick();
  off.add('alpha');
  readId++;
  await main.answer(turnedOff('claude-cli'));
  findById(drawStrip(app.instructions.data![0]!), betaId)?.onclick();
  off.add('beta');
  readId++;
  await main.answer({ done: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'claude-cli', action: 'plugin-off', report: report('plugin-off', 'Turned off.') }],
    before: null, back: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'claude-cli', action: 'plugin-on' }] });
  assert.deepEqual(app.home!.pluginItems?.filter(p => !p.off).map(p => p.plugin), []);
  // Now Undo from a home with both off: home (readId 33) must be read BEFORE plugins(false, 33), restoring only beta.
  order.length = 0;
  undoLast();
  await settled();
  assert.deepEqual([order, main.sent.at(-1), app.home!.pluginItems?.filter(p => !p.off).map(p => p.plugin)],
    [['home:33', 'plugins:33'], 'beta undone', ['beta']]);
});

test('On a tool’s Instructions tab the band follows the card shown there: a run in Claude Code made on Codex’s tab is said above its card', async () => {
  start();
  const { drawnIn } = claudeStrip();
  onTab('instructions', 'codex-cli');
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff('claude-cli', 'failed'));
  assert.equal(drawnIn()[1], true);
});

test('A refusal on Instructions before any step ran stays through Refresh: the band still names it, until its ×', async () => {
  start();
  onPage('instructions');
  app.instructions.data = [];
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer({ stopped, done: [] });
  const said = () => textOf(instructionBands());
  assert.equal(said(), `alpha: ${stopped}`);
  await readAgain();
  assert.equal(said(), `alpha: ${stopped}`);
  closeRun();
  assert.equal(said(), '');
});

test('A newer result told on Instructions, the base saved with its Undo, takes the plugin run’s place: one result above the cards', async () => {
  start();
  onPage('instructions');
  app.instructions.data = [];
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff());
  tell({ page: 'instructions', text: 'Base instructions saved in CLAUDE.md.', act: { label: 'Undo', id: 'outcome-undo-base', run: () => {} } });
  assert.deepEqual([runHere(), findById(instructionBands(), 'plugins-result'), !!findById(instructionBands(), 'outcome-undo-base')], [undefined, undefined, true]);
});

test('A background problem closed with its × is remembered by its kind too: a skill’s and an agent’s of one name and reason are two', () => {
  const failed = { item: 'review', harness: 'claude-cli', outcome: 'failed', message: 'Could not write.' } as const;
  assert.notEqual(problemKey({ ...failed, of: 'skills' }), problemKey({ ...failed, of: 'agents' }));
});

test('× on an item list’s result closes what its click could not do too', () => {
  start();
  app.outcome = { page: 'library', text: 'docs is on in Claude Code.' } as typeof app.outcome;
  app.mcpResult = { results: [{ item: 'docs', harness: 'codex-cli', outcome: 'failed', message: 'Could not write.' }], writes: 0 } as unknown as typeof app.mcpResult;
  closeResult();
  assert.deepEqual([app.outcome, app.mcpResult], [undefined, undefined]);
});

test('a tool left out keeps its own Harnesses place without a tab', async () => {
  start();
  app.home = { home: '/home', sync: { present: ['claude-cli', 'codex-cli'], managed: ['claude-cli'] } } as unknown as HomeView;
  const { fullPlace } = await import('../src/places.ts');
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills' });
  assert.deepEqual(fullPlace(), { page: 'harnesses', tool: 'codex-cli' });
});

/** Render just the history record and capture the window command listener on the stand-in page. */
async function watchTravel(t: TestContext) {
  const { listenForTravel, recordDraw } = await import('../src/places.ts');
  let navigate!: (command: string) => void;
  t.mock.method(window.centralKnot, 'onNavigate', (callback: typeof navigate) => { navigate = callback; });
  t.mock.method(document, 'getElementById', (id: string) => id === 'announcement' ? announcement : { ...element(), scrollTo() {} });
  listenForTravel();
  // A draw over a page with no scrolling areas.
  const draw = () => recordDraw(new Map());
  setRenderer(draw);
  t.after(() => setRenderer(() => {}));
  return { navigate, recordDraw: draw };
}

test('Back returns to the MCP explanation tab of a tool absent from the MCP view', async t => {
  start();
  homeWith(t, []);
  app.home!.mcp.tools = ['claude-cli'];
  Object.assign(app, { page: 'harnesses', harness: undefined });
  const { goHarness } = await import('../src/harnesspage.ts');
  const { navigate, recordDraw } = await watchTravel(t);
  recordDraw();
  await settled();
  goHarness('codex-cli', 'mcp');
  await settled();
  goHarness('codex-cli', 'about');
  await settled();
  navigate('browser-backward');
  assert.equal(app.harnessTab, 'mcp');
});

test('places.ts resolves Harnesses left-out, vanished and zero-tool visits deterministically on Back and Forward', async t => {
  start();
  homeWith(t, []);
  app.home!.sync.present = ['claude-cli', 'codex-cli'];
  app.home!.sync.managed = ['claude-cli'];
  const { fullPlace } = await import('../src/places.ts');
  const { goHarness } = await import('../src/harnesspage.ts');

  // 1. Left-out installed tool keeps { page: 'harnesses', tool: 'codex-cli' } (no tab).
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills' });
  assert.deepEqual(fullPlace(), { page: 'harnesses', tool: 'codex-cli' });

  // 2. Default when state.harness is undefined picks first installed tool.
  Object.assign(app, { page: 'harnesses', harness: undefined, harnessTab: 'skills' });
  assert.deepEqual(fullPlace(), { page: 'harnesses', tool: 'claude-cli', tab: 'skills' });

  // 3. Zero tools installed gives { page: 'harnesses' }.
  app.home!.sync.present = [];
  app.home!.sync.managed = [];
  assert.deepEqual(fullPlace(), { page: 'harnesses' });

  // 4. Real Back/Forward: vanished historical tool repairs deterministically to present[0] (independent of current state.harness), and left-out tabs collapse.
  app.home!.sync.present = ['claude-cli', 'copilot-cli', 'codex-cli'];
  app.home!.sync.managed = ['claude-cli', 'copilot-cli', 'codex-cli'];
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'about' });
  const { navigate, recordDraw } = await watchTravel(t);
  recordDraw();
  await settled();
  goHarness('codex-cli', 'skills');
  await settled();
  goHarness('copilot-cli', 'mcp');
  await settled();
  // Leave Codex out: Back from Copilot CLI collapses Codex's skills+about visits to one left-out Codex visit (no tab).
  app.home!.sync.managed = ['claude-cli', 'copilot-cli'];
  navigate('browser-backward');
  assert.deepEqual(fullPlace(), { page: 'harnesses', tool: 'codex-cli' });
  // Uninstall Codex while on Copilot CLI: Back from Copilot CLI resolves vanished Codex deterministically to present[0] ('claude-cli'), NOT current tool ('copilot-cli').
  navigate('browser-forward');
  assert.deepEqual(fullPlace(), { page: 'harnesses', tool: 'copilot-cli', tab: 'mcp' });
  app.home!.sync.present = ['claude-cli', 'copilot-cli'];
  navigate('browser-backward');
  assert.equal(app.harness, 'claude-cli', 'vanished historical target resolves to present[0], independent of current tool');
  // 5. Unchanged Harnesses visit preserves Place identity in leftAt so Back restores its scroll offset via putBack().
  const scroller = { ...element(), id: 'table-skills-claude-cli', scrollTop: 0, scrollTo() {} };
  const { recordDraw: recordWithScroll, putBack } = await import('../src/places.ts');
  t.mock.method(document, 'getElementById', (id: string) => id === 'table-skills-claude-cli' ? scroller : id === 'announcement' ? announcement : { ...element(), scrollTo() {} });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills' });
  recordWithScroll(new Map());
  await settled();
  app.page = 'settings';
  const { noteMove } = await import('../src/app.ts');
  noteMove();
  recordWithScroll(new Map([['table-skills-claude-cli', 420]]));
  await settled();
  scroller.scrollTop = 0;
  navigate('browser-backward');
  putBack();
  assert.equal(scroller.scrollTop, 420, 'Back to unchanged Harnesses tab preserves Place identity and restores scrollTop');
});

for (const stale of [false, true]) test(`a plugin link left during a read returns by marketplace name (catalog ${stale ? 'stale' : 'unread'})`, async t => {
  start();
  homeWith(t, []);
  app.home!.home = stale ? '/stale-catalog' : '/unread-catalog';
  const { navigate } = await watchTravel(t);
  const { fullPlace } = await import('../src/places.ts');
  const beta = { ...entry, source: '/beta', name: 'Beta' };
  const catalog = { ...view, marketplaces: [entry, beta] };
  let finishRead!: (v: PluginsView) => void;
  t.mock.method(api, 'plugins', () => new Promise<PluginsView>(resolve => { finishRead = resolve; }));
  const { loadPlugins } = await import('../src/pluginstate.ts');
  market.read.data = stale ? view : undefined; // The old catalog lists gamma only in the other marketplace.
  market.nav = { source: '/alternate-spelling', marketName: 'Beta', plugin: 'gamma', tab: 'plugins', find: '' };
  const first = loadPlugins();
  await settled();
  assert.equal(fullPlace().marketName, 'Beta');
  showPage('history');
  await settled();
  const finishFirst = finishRead;
  if (stale) navigate('browser-backward');
  finishFirst(catalog);
  await first;
  if (!stale) navigate('browser-backward');
  finishRead(catalog);
  await settled();
  const { source, plugin } = fullPlace();
  assert.deepEqual([source, plugin], ['/beta', 'gamma']);
});

test('Reload advice settles on final state across one run and its combined Undo (Item 1a: On then Off, then Undo)', async t => {
  onLibrary();
  const events = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: false });
  events.splice(0, events.length,
    { id: 'on-skills-notes', key: 'notes', kind: 'on', at: '2026-11-21T10:00:00.000Z' },
    { id: 'off-skills-notes', key: 'notes', kind: 'off', at: '2026-11-21T10:00:01.000Z' });
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    // Undo replays newest first: undoing Off writes the skill, then undoing On removes it again.
    return id === 'off-skills-notes'
      ? { results: [], reloads: [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: true }, { tool: 'codex-cli', kind: 'skill', key: 'notes', on: true }] }
      : { results: [], reloads: [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: false }, { tool: 'codex-cli', kind: 'skill', key: 'notes', on: false }] };
  });
  onNow.set(rowId('skills', 'notes'), false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = true;
  onNow.set(rowId('skills', 'notes'), true);
  await main.pass({ results: [{ item: 'notes', harness: 'pi-cli', outcome: 'written', message: '' }], writes: 1, made: ['on-skills-notes'], reloads: [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: true }, { tool: 'codex-cli', kind: 'skill', key: 'notes', on: true }] });
  assert.deepEqual(app.outcome?.reloads?.map(each => each.tool), ['pi-cli', 'codex-cli']);
  flip('notes', false);
  await settled();
  app.home!.skills.library.notes!.on = false;
  onNow.set(rowId('skills', 'notes'), false);
  await main.pass({ results: [{ item: 'notes', harness: 'pi-cli', outcome: 'removed', message: '' }], writes: 1, made: ['off-skills-notes'], reloads: [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: false }, { tool: 'codex-cli', kind: 'skill', key: 'notes', on: false }] });
  assert.equal(app.outcome?.reloads, undefined, 'turning Off in the same run cancels the earlier On reload advice');
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(main.restored, ['off-skills-notes', 'on-skills-notes']);
  assert.equal(app.outcome?.reloads, undefined, 'combined Undo of On then Off ends back at Off and advises nothing');
});

test('Plugin runReloads settles tick Pi, tick OpenCode, untick Pi in one run to OpenCode only (Item 1b)', async () => {
  start();
  resetMarket();
  const step = (tool: 'pi-cli' | 'opencode-cli', on: boolean): PluginTurnResult => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool, action: on ? 'install-items' : 'remove-items',
      report: { tool, outcome: on ? 'installed' : 'uninstalled', changed: true, message: on ? 'Installed.' : 'Removed.', runs: [],
        reloads: [{ tool, kind: 'skill', key: 'helper', on, plugin: 'alpha@team' }] } }],
    before: null, back: [],
  });
  turnPlugin(entry, 'alpha', 'on', 'pi-cli');
  turnPlugin(entry, 'alpha', 'on', 'opencode-cli');
  turnPlugin(entry, 'alpha', 'off', 'pi-cli');
  await settled();
  await main.answer(step('pi-cli', true));
  await main.answer(step('opencode-cli', true));
  await main.answer(step('pi-cli', false));
  assert.deepEqual(runReloads().items.map(item => [item.tool, item.chip]), [['opencode-cli', 'OpenCode: opencode --continue']]);
});

test('Resume with empty click.changes preserves confirmed writes from its pass for reload advice (Short list 1b)', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  applyClick({ kind: 'skills', changes: [], items: [], rows: [], said: 'Resumed: sync carries on from the record as it is.' });
  await settled();
  await main.pass({ results: [{ item: 'notes', harness: 'pi-cli', outcome: 'written', message: 'Added.' }], writes: 1, reloads: [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: true }] });
  assert.deepEqual(app.outcome?.reloads, [{ tool: 'pi-cli', kind: 'skill', key: 'notes', on: true }]);
});

test('A refused profile Undo says that nothing was undone, naming the profile, without doubling it on a gate refusal', async t => {
  start();
  const events = homeWith(t, []);
  (events as unknown[]).splice(0, events.length, { id: 'sw-1', kind: 'profile', item: 'PluginOnly', at: '2026-11-21T00:00:00.000Z',
    profile: { toName: 'PluginOnly', on: [], off: [], copilotCleared: [{ id: 'mcp:issues', name: 'issues', server: 'issues' }] } });
  app.page = 'profiles';
  let reply: { results: never[]; stopped?: string; harnessWrites: number; reloads: never[] } = {
    stopped: 'Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.',
    results: [], harnessWrites: 0, reloads: [],
  };
  t.mock.method(api, 'restore', async () => reply);
  await restoreEvent('sw-1');
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.refused, app.outcome?.history],
    ['Undo switch to PluginOnly: nothing was undone. Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.', true, true, true]);
  reply = { stopped: 'Automatic sync is paused. Nothing was undone.', results: [], harnessWrites: 0, reloads: [] };
  await restoreEvent('sw-1');
  assert.equal(app.outcome?.text, 'Undo switch to PluginOnly: nothing was undone. Automatic sync is paused.');
  // Apply Undo refusal does not use "applying" as a noun and collapses "Nothing to undo: …" into one sentence without doubling.
  (events as unknown[]).push({ id: 'ap-1', kind: 'profile', item: 'Everyday', at: '2026-11-21T00:01:00.000Z',
    profile: { toName: 'Everyday', applied: true, on: [], off: [] } });
  reply = { stopped: 'Nothing to undo: each item that Apply changed was changed again since.', results: [], harnessWrites: 0, reloads: [] };
  await restoreEvent('ap-1');
  assert.equal(app.outcome?.text, 'Undo Apply of Everyday: nothing was undone; each item that Apply changed was changed again since.');
  reply = { stopped: 'That Apply has nothing to undo.', results: [], harnessWrites: 0, reloads: [] };
  await restoreEvent('ap-1');
  assert.equal(app.outcome?.text, 'Undo Apply of Everyday: nothing to undo.');
});

test('A menu-bar profile switch waits while the page is busy, then lands its view, result and follow-ups once the action ends', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  const afterView = { ...app.home!, label: 'AfterMenu', profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
  const switchResult: ProfileSwitchResult = { name: 'Focus', on: ['notes'], off: [], left: [], results: [], event: 'sw-menu',
    profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] }, view: afterView, reloads: [] };
  flip('notes', false);
  await settled();
  try {
    assert.ok(acting());
    main.profileSwitched(switchResult);
    await settled();
    assert.notEqual(app.home?.label, 'AfterMenu');
    assert.equal(app.outcome?.text, undefined);
    app.page = 'sources';
    await main.pass(did('notes'));
    await settled();
    assert.deepEqual([app.home?.label, app.outcome?.text, main.followUps.sources], ['AfterMenu', 'Switched to Focus: 1 item turned on.', 1]);
  } finally { while (main.passes.length) await main.pass(did('notes')); }
});

test('A menu-bar profile switch whose view brings a fresh sync notice announces “Sync changed” while keeping the switch’s result', async t => {
  const home = backgroundWhileReading(t);
  const notice: ItemNotice = { kind: 'deleted-by-hand', key: 'notes', item: 'notes', history: 'menu-deletion',
    winner: 'copilot-cli', losers: [], orderProved: true };
  const withNotice = { ...home, skills: { ...home.skills, notices: [notice] }, mcp: { ...home.mcp, library: {} }, agents: { ...home.agents, library: {} },
    profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
  main.profileSwitched({ name: 'Focus', on: ['notes'], off: [], left: [], results: [], event: 'sw-notice',
    profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] }, view: withNotice, reloads: [] });
  await settled();
  assert.deepEqual([app.said.text, app.said.notices, app.outcome?.text],
    ['Sync changed notes.', ['menu-deletion'], 'Switched to Focus: 1 item turned on.']);
});

test('A result that lands while the window is hidden is still there a minute after the window shows again', async t => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    onLibrary();
    homeWith(t, [{ kind: 'skills', key: 'notes' }]);
    const afterView = { ...app.home!, profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
    (document as unknown as { hidden: boolean }).hidden = true;
    main.visibilityChange();
    main.profileSwitched({ name: 'Focus', on: ['notes'], off: [], left: [], results: [], event: 'sw-hidden',
      profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] }, view: afterView, reloads: [] });
    await settled();
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, 'Switched to Focus: 1 item turned on.');
    (document as unknown as { hidden: boolean }).hidden = false;
    main.visibilityChange();
    mock.timers.tick(60_000);
    assert.equal(app.outcome?.text, 'Switched to Focus: 1 item turned on.');
  } finally {
    (document as unknown as { hidden: boolean }).hidden = false;
    mock.timers.reset();
  }
});

test('A clean profile Undo confirmation stays on Profiles a minute on, until its ×, as a warning, a refusal and a switch result do', async t => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    start();
    const events = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
    const outcome = () => app.outcome;
    (events as unknown[]).splice(0, events.length, { id: 'sw-2', kind: 'profile', item: 'Focus', at: '2026-11-21T00:00:00.000Z',
      profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] } });
    app.page = 'profiles';
    let reply: { results: never[]; harnessWrites: number; stopped?: string; switched?: { on: string[]; off: string[]; left: string[] }; reloads: never[] } = { results: [], harnessWrites: 1, switched: { on: [], off: ['notes'], left: [] }, reloads: [] };
    t.mock.method(api, 'restore', async () => reply);
    await restoreEvent('sw-2');
    mock.timers.tick(60_000);
    assert.equal(outcome()?.text, 'Undone: 1 item turned off.');
    closeResult();
    assert.equal(outcome(), undefined);
    reply = { results: [], harnessWrites: 0, switched: { on: [], off: ['notes'], left: ['standup'] }, reloads: [] };
    await restoreEvent('sw-2');
    mock.timers.tick(60_000);
    assert.equal(outcome()?.warn, true);
    assert.match(outcome()?.text ?? '', /^Undone:/);
    reply = { stopped: 'Automatic sync is paused. Nothing was undone.', results: [], harnessWrites: 0, reloads: [] };
    await restoreEvent('sw-2');
    mock.timers.tick(60_000);
    assert.equal(outcome()?.refused, true);
    const afterView = { ...app.home!, profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
    main.profileSwitched({ name: 'Focus', on: ['notes'], off: [], left: [], results: [], event: 'sw-2',
      profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] }, view: afterView, reloads: [] });
    await settled();
    mock.timers.tick(60_000);
    assert.deepEqual([outcome()?.text, outcome()?.act?.label], ['Switched to Focus: 1 item turned on.', 'Undo switch']);
  } finally { mock.timers.reset(); }
});

// ---------- Results that say what happened: queued Add waiting for a choice, and superseded Undo problems ----------

test('A queued Add whose copies differ on disk says the copy question alone and runs no plugin switches', async t => {
  onLibrary();
  linkedHome(['a'], []);
  const pluginCalls = t.mock.method(api, 'setPluginSkill', async () => ({ reports: [report('skill-off', 'Turned off.')] }));
  queueClick({ kind: 'skills', key: 'draft', on: true }, 'draft', () => ({
    kind: 'skills', items: ['draft'], rows: [{ kind: 'skills', key: 'draft' }],
    changes: [{ key: 'draft', on: true, except: [], seenOn: false }],
    said: () => 'draft is in Central Knot now, and on in all 3 tools.',
    also: ['A plugin note that should not appear before a choice.'],
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', skill: 'draft', action: 'skill-on' }], said: 'Turned on alpha.' },
  }), () => false);
  await settled();
  await main.pass(waitsForChoice);
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons, app.outcome?.act, pluginCalls.mock.callCount()],
    ['draft has differing copies. Choose which copy every tool uses.', false, undefined, undefined, 0]);
});

test('A run of three clicks (an On, a queued Add whose copies differ, an Off): the On and Off are counted, the Add’s wait is said once, and its plugin switches do not run', async t => {
  onLibrary();
  linkedHome(['a', 'b'], []);
  onNow.set(rowId('skills', 'a'), false);
  onNow.set(rowId('skills', 'b'), true);
  const pluginCalls = t.mock.method(api, 'setPluginSkill', async () => ({ reports: [report('skill-off', 'Turned off.')] }));
  flip('a', true);
  queueClick({ kind: 'skills', key: 'draft', on: true }, 'draft', () => ({
    kind: 'skills', items: ['draft'], rows: [{ kind: 'skills', key: 'draft' }],
    changes: [{ key: 'draft', on: true, except: [], seenOn: false }],
    said: () => 'draft is in Central Knot now, and on in all 3 tools.',
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', skill: 'draft', action: 'skill-on' }], said: 'Turned on alpha.' },
  }), () => false);
  flip('b', false);
  await settled();
  await main.pass(did('a', true));
  await main.pass(waitsForChoice);
  await main.pass(did('b', false));
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons, pluginCalls.mock.callCount()],
    ['1 skill is off: b; 1 skill is on: a. draft has differing copies. Choose which copy every tool uses.', false, [], 0]);
});

test('An Undo after two clicks on one item drops an earlier tool failure once a later restore of that item puts it right', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  history.push({ id: 'on-skills-notes', key: 'notes', kind: 'on', at: '2026-11-18T09:00:02.000Z' });
  const claudeFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' };
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    if (id === 'on-skills-notes') {
      app.home!.skills.library.notes!.on = false;
      return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'removed' as const, message: '' }, claudeFail], reloads: [] };
    }
    // Turning notes back On finds Claude Code already holding the current version, so restore emits no result for Claude Code.
    app.home!.skills.library.notes!.on = true;
    return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
  });
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [{ item: 'notes', harness: 'codex-cli', outcome: 'removed', message: '' }, claudeFail], writes: 1, made: ['off-skills-notes'], reloads: [] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, app.outcome?.warn, app.outcome?.reasons, app.skillsResult?.results.filter(keptBack)],
    [['on-skills-notes', 'off-skills-notes'], 'Undone: notes is as before.', false, [], []]);
});

test('An Undo keeps an earlier tool failure when the refreshed view still shows that tool unsettled', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  history.push({ id: 'on-skills-notes', key: 'notes', kind: 'on', at: '2026-11-18T09:00:02.000Z' });
  const claudeFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' };
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    if (id === 'on-skills-notes') return { results: [claudeFail], reloads: [] };
    // The refreshed view still owes a removal in Claude Code, so the earlier failure was not put right.
    (app.home!.skills.items[0] as unknown as { plan: { write: string[]; remove: string[] } }).plan = { write: [], remove: ['claude-cli'] };
    return { results: [], reloads: [] };
  });
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [claudeFail], writes: 1, made: ['off-skills-notes'], reloads: [] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack).map(entry => [entry.item, entry.harness])],
    ['Not all of notes could be put back.', true, [['notes', 'claude-cli']]]);
});

test('A real failure at Undo stays warned and names the tool and copy', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  const claudeFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' };
  t.mock.method(api, 'restore', async (id: string) => { main.restored.push(id); return { results: [claudeFail], reloads: [] }; });
  flip('notes', false);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass(offMade('skills', 'notes'));
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack)],
    ['Not all of notes could be put back.', true, [claudeFail]]);
});

test('An Undo over two different items warns only about the one that truly could not be undone', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'spare' }], { on: true });
  history.push({ id: 'on-skills-notes', key: 'notes', kind: 'on', at: '2026-11-18T09:00:05.000Z' });
  const failFor = (item: string) => ({ item, harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Claude Code’s copy yet. Central Knot will try again.' });
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    if (id === 'on-skills-notes') return { results: [failFor('notes')], reloads: [] };
    if (id === 'off-skills-notes') return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
    return { results: [failFor('spare')], reloads: [] };
  });
  flip('spare', false);
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.spare!.on = false;
  await main.pass(offMade('skills', 'spare'));
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [failFor('notes')], writes: 1, made: ['off-skills-notes'], reloads: [] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack).map(entry => [entry.item, entry.harness])],
    ['Not all of spare could be put back.', true, [['spare', 'claude-cli']]]);
});

test('An Undo whose two restores of one item both fail in the same tool keeps only the latest failure', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  history.push({ id: 'on-skills-notes', key: 'notes', kind: 'on', at: '2026-11-18T09:00:02.000Z' });
  const firstFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'First failure.' };
  const secondFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'held' as const, message: 'Second failure.' };
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    return { results: [id === 'on-skills-notes' ? firstFail : secondFail], reloads: [] };
  });
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ ...did('notes', false), made: ['off-skills-notes'] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack)],
    ['Not all of notes could be put back.', true, [secondFail]]);
});

test('An Undo after a single Off warns and names a tool whose locked folder left its copy missing even when restore emitted no result', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  app.home!.sync.managed = ['claude-cli', 'copilot-cli', 'codex-cli'];
  app.home!.skills.tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const copilotLocked = 'Copilot CLI’s skills folder can’t be written, so Central Knot can’t change the skill there.';
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    app.home!.skills.library.notes!.on = true;
    app.home!.skills.items[0]!.cannot = { 'copilot-cli': copilotLocked };
    // Locked folder holding no file is `held` in librarypass.ts, so restore emits no DestinationResult for Copilot CLI.
    return { results: [{ item: 'notes', harness: 'claude-cli' as const, outcome: 'written' as const, message: '' }, { item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
  });
  flip('notes', false);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass(offMade('skills', 'notes'));
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack).map(entry => [entry.item, entry.harness, entry.message])],
    ['Not all of notes could be put back.', true, [['notes', 'copilot-cli', copilotLocked]]]);
});

test('An Undo after three alternating clicks drops Claude Code’s settled failure and warns about Copilot CLI’s missing copy', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  app.home!.sync.managed = ['claude-cli', 'copilot-cli', 'codex-cli'];
  app.home!.skills.tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
  history.push(
    { id: 'on-skills-notes-2', key: 'notes', kind: 'on', at: '2026-11-18T09:00:02.000Z' },
    { id: 'off-skills-notes-3', key: 'notes', kind: 'off', at: '2026-11-18T09:00:03.000Z' },
  );
  const claudeFail = { item: 'notes', harness: 'claude-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Claude Code’s copy yet.' };
  const copilotLocked = 'Copilot CLI’s skills folder can’t be written, so Central Knot can’t change the skill there.';
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    if (id === 'off-skills-notes-3') { app.home!.skills.library.notes!.on = true; return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] }; }
    if (id === 'on-skills-notes-2') { app.home!.skills.library.notes!.on = false; return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'removed' as const, message: '' }, claudeFail], reloads: [] }; }
    app.home!.skills.library.notes!.on = true;
    app.home!.skills.items[0]!.cannot = { 'copilot-cli': copilotLocked };
    return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
  });
  flip('notes', false);
  flip('notes', true);
  flip('notes', false);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [claudeFail], writes: 1, made: ['off-skills-notes'], reloads: [] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes-2'] });
  app.home!.skills.library.notes!.on = false;
  await main.pass({ results: [claudeFail], writes: 1, made: ['off-skills-notes-3'], reloads: [] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack).map(entry => [entry.item, entry.harness, entry.message])],
    [['off-skills-notes-3', 'on-skills-notes-2', 'off-skills-notes'], 'Not all of notes could be put back.', true, [['notes', 'copilot-cli', copilotLocked]]]);
});

test('An Undo after four alternating clicks drops Copilot CLI’s settled failure and warns about Claude Code’s missing copy', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  app.home!.sync.managed = ['claude-cli', 'copilot-cli', 'codex-cli'];
  app.home!.skills.tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
  history.push(
    { id: 'on-skills-notes-2', key: 'notes', kind: 'on', at: '2026-11-18T09:00:02.000Z' },
    { id: 'off-skills-notes-3', key: 'notes', kind: 'off', at: '2026-11-18T09:00:03.000Z' },
    { id: 'on-skills-notes-4', key: 'notes', kind: 'on', at: '2026-11-18T09:00:04.000Z' },
  );
  const copilotFail = { item: 'notes', harness: 'copilot-cli' as const, outcome: 'failed' as const, removal: true, message: 'Could not remove Copilot CLI’s copy yet.' };
  const claudeLocked = 'Claude Code’s skills folder can’t be written, so Central Knot can’t change the skill there.';
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    if (id === 'on-skills-notes-4') { app.home!.skills.library.notes!.on = false; return { results: [{ item: 'notes', harness: 'claude-cli' as const, outcome: 'removed' as const, message: '' }], reloads: [] }; }
    if (id === 'off-skills-notes-3') { app.home!.skills.library.notes!.on = true; return { results: [{ item: 'notes', harness: 'copilot-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] }; }
    if (id === 'on-skills-notes-2') { app.home!.skills.library.notes!.on = false; return { results: [copilotFail], reloads: [] }; }
    app.home!.skills.library.notes!.on = true;
    app.home!.skills.items[0]!.cannot = { 'claude-cli': claudeLocked };
    return { results: [{ item: 'notes', harness: 'codex-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
  });
  flip('notes', false);
  flip('notes', true);
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ ...did('notes', false), made: ['off-skills-notes'] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes-2'] });
  app.home!.skills.library.notes!.on = false;
  await main.pass({ ...did('notes', false), made: ['off-skills-notes-3'] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes-4'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([main.restored, app.outcome?.text, app.outcome?.warn, app.skillsResult?.results.filter(keptBack).map(entry => [entry.item, entry.harness, entry.message])],
    [['on-skills-notes-4', 'off-skills-notes-3', 'on-skills-notes-2', 'off-skills-notes'], 'Not all of notes could be put back.', true, [['notes', 'claude-cli', claudeLocked]]]);
});

test('An Undo does not warn about a tool that holds an MCP server through a plugin', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'mcp', key: 'issues' }], { on: true });
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    app.home!.mcp.library.issues!.on = true;
    app.home!.mcp.items[0]!.plugin = { 'codex-cli': { plugin: 'kit', marketplace: 'team' } };
    app.home!.mcp.items[0]!.cannot = { 'codex-cli': 'Codex has this MCP server through plugin kit.' };
    return { results: [{ item: 'issues', harness: 'claude-cli' as const, outcome: 'written' as const, message: '' }], reloads: [] };
  });
  flip('issues', false, undefined, 'mcp');
  await settled();
  app.home!.mcp.library.issues!.on = false;
  await main.pass(offMade('mcp', 'issues'));
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.mcpResult?.results.filter(keptBack)],
    ['Undone: issues is as before.', false, []]);
});

test('An Undo restores History entries written in the same millisecond newest-first', async t => {
  onLibrary();
  const history = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  const sameMs = '2026-11-18T09:00:01.000Z';
  history[0]!.at = sameMs;
  history.push({ id: 'on-skills-notes', key: 'notes', kind: 'on', at: sameMs });
  flip('notes', false);
  flip('notes', true);
  await settled();
  app.home!.skills.library.notes!.on = false;
  await main.pass({ ...did('notes', false), made: ['off-skills-notes'] });
  app.home!.skills.library.notes!.on = true;
  await main.pass({ ...did('notes', true), made: ['on-skills-notes'] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(main.restored, ['on-skills-notes', 'off-skills-notes']);
});

/** A differing found skill `draft` in Claude Code and Copilot CLI, with Codex holding `draft` switched off through plugin `kit`. */
function differingPluginHome(t: TestContext) {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const empty = { tools, items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} };
  const draftFact = {
    key: 'draft', name: 'draft', description: 'Draft skill.', on: false, except: [], cannot: {}, edited: [],
    copies: {
      'claude-cli': { hash: 'h1', directory: '/home/.claude/skills/draft', rootLabel: 'Claude Code', lines: 3, modified: '2026-11-18T08:00:00.000Z', summary: 'Older.', writable: true, folder: 'draft' },
      'copilot-cli': { hash: 'h2', directory: '/home/.copilot/skills/draft', rootLabel: 'Copilot CLI', lines: 3, modified: '2026-11-18T09:00:00.000Z', summary: 'Newer.', writable: true, folder: 'draft' },
    },
    plugin: { 'codex-cli': { plugin: 'kit', marketplace: 'team', off: true } },
    anotherWay: { 'codex-cli': 'Codex has it through plugin kit.' },
    takeInAnswers: { click: { wait: 'copies-differ', latest: 'h2' }, rule: { wait: 'copies-differ', latest: 'h2' } },
  };
  const pluginInstall = { tool: 'codex-cli' as const, plugin: 'kit', source: '/market', marketName: 'team', off: false, skillsOff: ['draft'], items: [{ kind: 'skill' as const, name: 'draft' }] };
  app.home = {
    home: '/home', label: 'Practice', sync: { present: tools, managed: tools, caughtUp: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true },
    skills: { ...empty, items: [draftFact], library: {} }, mcp: empty, agents: empty, pluginItems: [pluginInstall],
  } as unknown as HomeView;
  t.mock.method(api, 'refresh', async () => app.home);
  const switched: unknown[][] = [];
  t.mock.method(api, 'setPluginSkill', async (...args: unknown[]) => {
    switched.push(args);
    pluginInstall.skillsOff = [];
    return { reports: [report('skill-off', 'Turned on.')] };
  });
  return {
    switched,
    takeIn: () => {
      app.home!.skills.library.draft = { ...newItem('draft', 'draft'), on: true };
      const chosen = { ...draftFact, on: true, copies: { ...draftFact.copies, 'claude-cli': { ...draftFact.copies['claude-cli'], hash: 'h2' } } };
      delete (chosen as Record<string, unknown>).takeInAnswers;
      app.home!.skills.items = [chosen as unknown as typeof app.home.skills.items[0]];
    },
  };
}

/** A second differing found skill, `notes`, with no dates to go by: Use the latest for the rest is offered (two are left), and skips it. */
const undatedSecond = () => app.home!.skills.items.push({
  key: 'notes', name: 'notes', description: '', on: false, except: [], cannot: {}, edited: [], copies: { 'claude-cli': { hash: 'n1' }, 'copilot-cli': { hash: 'n2' } },
  takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } },
} as unknown as NonNullable<typeof app.home>['skills']['items'][number]);
/** Every node under `node` with the class `cls`, in the order drawn. */
const classed = (node: any, cls: string, out: any[] = []): any[] => {
  if (!node || typeof node === 'string') return out;
  if (String(node.className ?? '').split(/\s+/).includes(cls)) out.push(node);
  for (const child of node.children ?? []) classed(child, cls, out);
  return out;
};
/** The copy question of differingPluginHome's `draft`, as a row asks it. */
const draftQuestion = () => copyQuestion({ kinds: ['skills'], view: { filter: 'all', order: 'name', from: 'anywhere', find: '' } } as any, 'skills', 'draft', () => {});

test('The copy question says once what any choice does, naming only the tools every choice that can be made writes to (the engine’s answer for each copy); a card says no more unless another tool keeps reading a copy of its own from elsewhere', async t => {
  onLibrary();
  differingPluginHome(t);
  const effects = (question: ReturnType<typeof draftQuestion>) => classed(question, 'version').map(card => textOf(classed(card, 'version-effect')[0]));
  const note = (question: ReturnType<typeof draftQuestion>) => textOf(classed(question, 'compare-note')[0]);
  /** A new view, as main sends one (the page reads its rows once per view), Pi managed too, with what each copy's choice writes. */
  const withWrites = (choiceWrites: Record<string, HarnessId[]>, more: object = {}) => {
    app.home = structuredClone(app.home!);
    Object.assign(app.home.skills, { tools: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'] });
    Object.assign(app.home.skills.items[0]!, { choiceWrites, ...more });
    return draftQuestion();
  };
  // Codex has the skill through its plugin and Pi's folder can't be seen: neither choice writes anywhere new.
  let question = withWrites({ h1: [], h2: [] });
  assert.deepEqual([note(question), effects(question)], ['Applies at once and keeps any replaced copies as versions.', ['', '']]);
  // Pi gets it whichever copy is chosen, Codex only with Claude Code's (Copilot CLI's is its plugin's content): only Pi is named.
  assert.equal(note(withWrites({ h1: ['codex-cli', 'pi-cli'], h2: ['pi-cli'] })), 'Applies at once: adds it to Pi, and keeps any replaced copies as versions.');
  // Copilot CLI's copy can't be chosen: what it would write doesn't count, so Codex is named too.
  assert.equal(note(withWrites({ h1: ['codex-cli', 'pi-cli'], h2: ['pi-cli'] }, { choiceBlocks: { 'copilot-cli': [{ tool: 'claude-cli', reason: 'Claude Code will not load it.' }] } })),
    'Applies at once: adds it to Codex and Pi, and keeps any replaced copies as versions.');
  // Codex holds a copy of its own in a folder it reads that Central Knot doesn't write: each choice that leaves it says so.
  const shared = { hash: 'h3', directory: '/home/.agents/skills/draft', rootLabel: '~/.agents/skills', lines: 3, summary: 'Shared.', writable: true, folder: 'draft' };
  question = withWrites({ h1: ['pi-cli'], h2: ['pi-cli'], h3: ['pi-cli'] }, { choiceBlocks: {}, plugin: {}, anotherWay: { 'codex-cli': 'Codex reads it from ~/.agents/skills.' }, copies: { ...app.home!.skills.items[0]!.copies, 'codex-cli': shared } });
  assert.equal(note(question), 'Applies at once: adds it to Pi, and keeps any replaced copies as versions.');
  assert.deepEqual(effects(question), ['Codex keeps reading its copy from elsewhere, which Central Knot doesn’t write.', 'Codex keeps reading its copy from elsewhere, which Central Knot doesn’t write.', '']);
});

test('Choosing a copy on a row runs the plugin switch for another tool holding that skill off through a plugin', async t => {
  onLibrary();
  const { switched, takeIn } = differingPluginHome(t);
  const question = copyQuestion({ kinds: ['skills'], view: { filter: 'all', order: 'name', from: 'anywhere', find: '' } } as any, 'skills', 'draft', () => {});
  const button = findById(question, 'walk-use-skills-draft-copilot-cli');
  assert.ok(button, 'row copy choice button exists');
  button.onclick();
  await settled();
  takeIn();
  await main.pass({ results: [{ item: 'draft', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: ['chosen-draft'], reloads: [] });
  assert.equal(switched.length, 1);
  assert.deepEqual(switched[0]?.slice(0, 6), ['/market', 'team', 'kit', 'draft', 'codex-cli', true]);
});

test('Manual Add on a folded Found agent matching a disabled multi-item Copilot CLI plugin leaves the plugin disabled and its companion agent untouched', async t => {
  onLibrary();
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const empty = { tools, items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} };
  const reviewerFact = {
    key: 'reviewer', name: 'reviewer', description: 'Reviews code.', on: false, except: [], cannot: {}, edited: [],
    copies: {
      'claude-cli': { hash: 'h1', directory: '/home/.claude/agents/reviewer.md', rootLabel: 'Claude Code', lines: 4, modified: '2026-12-01T08:00:00.000Z', summary: 'Reviews code.', writable: true },
    },
    plugin: { 'copilot-cli': { plugin: 'review-kit', marketplace: 'team', off: true } },
    anotherWay: { 'copilot-cli': 'Copilot CLI has it through plugin review-kit.' },
    takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h1' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h1' }, chosen: false } },
  };
  const copilotInstall = {
    tool: 'copilot-cli' as const, plugin: 'review-kit', source: '/market', marketName: 'team', off: true,
    items: [
      { kind: 'agent' as const, name: 'reviewer', description: 'Reviews code.' },
      { kind: 'agent' as const, name: 'companion', description: 'Companion agent that must stay off.' },
    ],
  };
  app.home = {
    home: '/home', label: 'Practice', sync: { present: tools, managed: tools, caughtUp: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false },
    skills: empty, mcp: empty, agents: { ...empty, items: [reviewerFact], library: {} }, pluginItems: [copilotInstall],
  } as unknown as HomeView;
  app.libraryKind = 'agents';
  const pluginToggled: unknown[][] = [];
  t.mock.method(api, 'turnPlugin', async (...args: unknown[]) => {
    pluginToggled.push(['turnPlugin', ...args]);
    copilotInstall.off = false;
    return { done: [] };
  });
  t.mock.method(api, 'setPluginOn', async (...args: unknown[]) => {
    pluginToggled.push(['setPluginOn', ...args]);
    copilotInstall.off = false;
    return { reports: [report('plugin-off', 'Turned on.')] };
  });
  t.mock.method(api, 'refresh', async () => app.home);
  const before = libraryTable();
  const addBtn = findById(before, 'add-agents-reviewer');
  assert.ok(addBtn, 'folded Found agent renders manual Add button');
  addBtn.onclick({ stopPropagation() {} });
  await settled();
  app.home!.agents.library.reviewer = { ...newItem('reviewer', 'reviewer'), on: true };
  const taken = { ...reviewerFact, on: true, copies: { ...reviewerFact.copies, 'codex-cli': { hash: 'h1' } } };
  delete (taken as Record<string, unknown>).takeInAnswers;
  app.home!.agents.items = [taken as unknown as typeof app.home.agents.items[0]];
  await main.pass({ results: [{ item: 'reviewer', harness: 'codex-cli', outcome: 'written', message: '' }], writes: 1, made: ['added-reviewer'], reloads: [] });
  assert.deepEqual(pluginToggled, [], 'manual Add on a Found row must not schedule plugin-enabling ops');
  assert.equal(copilotInstall.off, true, 'disabled multi-item Copilot CLI plugin stays off so companion agent is not turned on');
  assert.ok(!(app.outcome?.text ?? '').includes('all 3 tools') && !(app.outcome?.text ?? '').includes('Copilot CLI'),
    `outcome must not claim Copilot CLI has it on while plugin stayed off: ${app.outcome?.text}`);
});

test('Use the latest for the rest runs the plugin switch for chosen items held off through a plugin', async t => {
  onLibrary();
  const { switched, takeIn } = differingPluginHome(t);
  openWalkthrough();
  assert.equal(findById(walkthroughBand(['skills'], () => null), 'walk-use-latest'), undefined, 'one item left: its own latest copy is the main button, so no rest');
  undatedSecond();
  openWalkthrough();
  const band = walkthroughBand(['skills'], () => null);
  const button = findById(band, 'walk-use-latest');
  assert.ok(button, 'Use the latest for the rest button exists');
  button.onclick();
  await settled();
  takeIn();
  await main.pass({ results: [{ item: 'draft', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: ['chosen-draft'], reloads: [] });
  assert.equal(switched.length, 1);
  assert.deepEqual(switched[0]?.slice(0, 6), ['/market', 'team', 'kit', 'draft', 'codex-cli', true]);
});

test('Use the latest for the rest carries reloads from both its chosen library writes and its plugin switches through tellWritten', async t => {
  onLibrary();
  const { takeIn } = differingPluginHome(t);
  const pluginReload = { tool: 'codex-cli' as const, kind: 'skill' as const, key: 'draft', on: true, plugin: 'kit@team' };
  const chosenReload = { tool: 'pi-cli' as const, kind: 'skill' as const, key: 'draft', on: true };
  const bystanderReload = { tool: 'opencode-cli' as const, kind: 'skill' as const, key: 'unrelated', on: true };
  t.mock.method(api, 'setPluginSkill', async () => ({ reports: [{ ...report('skill-off', 'Turned on.'), tool: 'codex-cli' as const, reloads: [pluginReload] }] }));
  undatedSecond();
  openWalkthrough();
  const band = walkthroughBand(['skills'], () => null);
  findById(band, 'walk-use-latest').onclick();
  await settled();
  takeIn();
  await main.pass({ results: [{ item: 'draft', harness: 'pi-cli', outcome: 'written', message: '' }], writes: 1, made: ['chosen-draft'], reloads: [chosenReload, bystanderReload] });
  assert.deepEqual(app.outcome?.reloads, [chosenReload, pluginReload]);
});

test('Use the latest for the rest in the walkthrough passes dated and undated items and advances to what still waits', async t => {
  onLibrary();
  const { takeIn } = differingPluginHome(t);
  const staleFact = {
    ...app.home!.skills.items[0]!, key: 'stale', name: 'stale',
  };
  const docsFact = {
    key: 'docs', name: 'docs', description: '', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': { hash: 'm1' }, 'codex-cli': { hash: 'm2' } },
    takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } },
  };
  app.home!.skills.items.push(staleFact);
  app.home!.mcp = { ...app.home!.mcp, items: [docsFact as unknown as NonNullable<typeof app.home>['mcp']['items'][number]] };
  openWalkthrough();
  assert.equal(walkingAt()?.key, 'draft');
  findById(walkthroughBand(['skills', 'mcp'], () => null), 'walk-use-latest').onclick();
  await settled();
  // draft is taken in; stale changed meanwhile so it stays waiting; docs has no dates and is skipped.
  takeIn();
  app.home!.skills.items.push(staleFact);
  await main.pass({ results: [{ item: 'draft', harness: 'claude-cli', outcome: 'written', message: '' }, { item: 'stale', harness: 'claude-cli', outcome: 'held', unchanged: true, chooseAgain: true, message: 'Changed.' }], writes: 1, made: ['chosen-draft'], reloads: [] });
  const afterStale = walkthroughBand(['skills', 'mcp'], () => null);
  assert.deepEqual([walkingAt()?.key, textOf(afterStale).includes('3 of 3')], ['stale', true]);

  // With only one dated item (taken in) and one undated item (docs) left, the walkthrough finishes passing both and reports docs skipped.
  app.home!.skills.items = [staleFact];
  openWalkthrough();
  findById(walkthroughBand(['skills', 'mcp'], () => null), 'walk-use-latest').onclick();
  await settled();
  app.home!.skills.items = [];
  await main.pass({ results: [{ item: 'stale', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: ['chosen-stale'], reloads: [] });
  const doneBand = walkthroughBand(['skills', 'mcp'], () => null);
  assert.deepEqual([walkingAt(), textOf(doneBand).includes('done'), textOf(doneBand).includes('1 skipped item still waits for a choice')], [undefined, true, true]);
});

test('Walkthrough Use the latest for the rest replaces the History hover, keeps its Undo in header with plugin-switch scope, and drops “Every item has a copy chosen” after Undo until Restore', async t => {
  onLibrary();
  const { takeIn } = differingPluginHome(t);
  const live = (key: string) => ({
    key, name: key, on: true, hash: 'h-new', except: [], applied: { 'claude-cli': 'h-new', 'copilot-cli': 'h-new' },
    versions: [{ hash: 'h-old', at: '2026-11-27T08:00:00Z', from: { how: 'was-in', harness: 'claude-cli' } }, { hash: 'h-new', at: '2026-11-27T09:00:00Z', from: { how: 'chosen', harness: 'copilot-cli' } }],
  });
  const chosenEv = (id: string, key: string) => ({
    id, at: '2026-11-28T00:00:00Z', kind: 'chosen', of: 'skill', key, item: key, orderProved: true,
    winner: { tool: 'copilot-cli', hash: 'h-new' }, losers: [{ tool: 'claude-cli', hash: 'h-old' }],
    foundIn: ['claude-cli', 'copilot-cli'], tookFrom: [{ tool: 'claude-cli', hash: 'h-old' }, { tool: 'copilot-cli', hash: 'h-new' }],
  });
  const second = { ...app.home!.skills.items[0]!, key: 'second', name: 'second', plugin: {} };
  app.home!.skills.items.push(second);
  let hist = [chosenEv('ch-draft', 'draft'), chosenEv('ch-second', 'second')];
  t.mock.method(api, 'history', async () => ({ events: hist, days: 30 }));
  openWalkthrough();
  const band = walkthroughBand(['skills'], () => null);
  assert.equal(findById(band, 'walk-use-latest').attrs.title,
    'For each of the 2 items left, use the copy changed last. You can undo all 2 at once.');

  let focusedId = '';
  let headerUndo: ReturnType<typeof findById>;
  setRenderer(() => {
    const [res] = listResult();
    headerUndo = res ? findById(res, 'outcome-undo') : undefined;
  });
  t.after(() => setRenderer(() => {}));
  t.mock.method(document, 'getElementById', (id: string) => {
    if (id === 'announcement') return announcement;
    if (id === 'outcome-undo' && headerUndo) return { ...element(), id, focus() { focusedId = id; } };
    return null;
  });

  findById(band, 'walk-use-latest').onclick();
  await settled();
  takeIn();
  app.home!.skills.library = { draft: live('draft') as any, second: live('second') as any };
  await main.pass({ results: [], writes: 2, made: ['ch-draft', 'ch-second'], reloads: [] });
  assert.equal(app.outcome?.act, undefined, 'useLatest stores no redundant act on Outcome');
  const drawnUndo = findById(listResult()[0], 'outcome-undo');
  assert.deepEqual([app.outcome?.text, app.outcome?.history, textOf(drawnUndo), focusedId],
    ['Used the latest copy for 2 items.', undefined, 'Undo all 2', 'outcome-undo']);
  assert.equal(drawnUndo?.attrs.title,
    'Take draft and second out of Central Knot again: each tool gets back what it had before. Plugin switches turned on with this press stay on.');
  assert.ok(textOf(walkthroughBand(['skills'], () => null)).includes('Every item has a copy chosen.'));

  const undoCalls: unknown[][] = [];
  t.mock.method(api, 'undoAdded', async (...call: unknown[]) => {
    undoCalls.push(call);
    const putBack = call[3] === true;
    app.home!.skills.library = {
      draft: { ...live('draft'), ...(putBack ? {} : { deleted: { at: '2026-11-28T00:01:00Z' } }) } as any,
      second: { ...live('second'), ...(putBack ? {} : { deleted: { at: '2026-11-28T00:01:00Z' } }) } as any,
    };
    return putBack
      ? { results: [], harnessWrites: 2, reloads: [], undid: [{ id: 'del-draft', by: 'res-draft' }, { id: 'del-second', by: 'res-second' }], passed: [] }
      : { results: [], harnessWrites: 2, reloads: [], undid: [{ id: 'ch-draft', by: 'del-draft' }, { id: 'ch-second', by: 'del-second' }], passed: [] };
  });
  drawnUndo!.onclick({ stopPropagation() {} });
  await settled();
  assert.deepEqual(undoCalls[0], ['skills', ['ch-draft', 'ch-second'], '/home', false, 'chosen']);
  const drawnRestore = findById(listResult()[0], 'outcome-undo');
  assert.deepEqual([app.outcome?.text, textOf(drawnRestore)],
    ['draft and second are out of Central Knot again. Each tool has what it had before. Plugin switches turned on with this press stay on.', 'Restore all 2']);
  const afterUndoWalk = textOf(walkthroughBand(['skills'], () => null));
  assert.equal(afterUndoWalk.includes('Every item has a copy chosen.'), false);
  assert.ok(afterUndoWalk.includes('No found item waits for a choice of copy now.'));

  drawnRestore!.onclick({ stopPropagation() {} });
  await settled();
  assert.deepEqual(undoCalls[1], ['skills', ['del-draft', 'del-second'], '/home', true, 'chosen']);
  assert.ok(textOf(walkthroughBand(['skills'], () => null)).includes('Every item has a copy chosen.'));
});

test('Mixed-kind bulk copy Undo across skills, MCP servers and agents reports a refused kind once and Restore sends only the kinds that went', async t => {
  onLibrary();
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const waitingItem = (key: string) => ({
    key, name: key, description: '', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': { hash: 'h-old' }, 'codex-cli': { hash: 'h-new' } },
    takeInAnswers: { click: { wait: 'choice', latest: 'h-new' }, rule: { wait: 'choice', latest: 'h-new' } },
  });
  const live = (key: string) => ({
    key, name: key, on: true, hash: 'h-new', except: [], applied: { 'claude-cli': 'h-new', 'codex-cli': 'h-new' },
    versions: [{ hash: 'h-old', at: '2026-11-27T08:00:00Z', from: { how: 'was-in', harness: 'claude-cli' } }, { hash: 'h-new', at: '2026-11-27T09:00:00Z', from: { how: 'chosen', harness: 'codex-cli' } }],
  });
  const ev = (id: string, of: 'skill' | 'mcp' | 'agent', key: string) => ({
    id, at: '2026-11-28T00:00:00Z', kind: 'chosen', of, key: of === 'mcp' ? `mcp:${key}` : of === 'agent' ? `agent:${key}` : key, item: key, orderProved: true,
    winner: { tool: 'codex-cli', hash: 'h-new' }, losers: [{ tool: 'claude-cli', hash: 'h-old' }],
    foundIn: ['claude-cli', 'codex-cli'], tookFrom: [{ tool: 'claude-cli', hash: 'h-old' }, { tool: 'codex-cli', hash: 'h-new' }],
  });
  const empty = { tools, items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} };
  app.home = {
    home: '/home', label: 'Practice', syncOn: true,
    sync: { managed: tools, present: tools, caughtUp: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true },
    skills: { ...empty, items: [waitingItem('alpha')] },
    mcp: { ...empty, items: [waitingItem('docs')] },
    agents: { ...empty, items: [waitingItem('planner')] },
    pluginItems: [], profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
  t.mock.method(api, 'history', async () => ({ events: [ev('ch-sk', 'skill', 'alpha'), ev('ch-mc', 'mcp', 'docs'), ev('ch-ag', 'agent', 'planner')], days: 30 }));
  t.mock.method(api, 'refresh', async () => app.home);
  openWalkthrough();
  findById(walkthroughBand(['skills', 'mcp', 'agents'], () => null), 'walk-use-latest').onclick();
  await settled();
  await main.pass({ results: [], writes: 1, made: ['ch-sk'], reloads: [] });
  await main.pass({ results: [], writes: 1, made: ['ch-mc'], reloads: [] });
  app.home.skills.items = []; app.home.skills.library = { alpha: live('alpha') as any };
  app.home.mcp.items = []; app.home.mcp.library = { docs: live('docs') as any };
  app.home.agents.items = []; app.home.agents.library = { planner: live('planner') as any };
  await main.pass({ results: [], writes: 1, made: ['ch-ag'], reloads: [] });
  assert.equal(app.outcome?.act, undefined);
  const drawnUndo = findById(listResult()[0], 'outcome-undo');
  assert.deepEqual([textOf(drawnUndo), drawnUndo?.attrs.title?.includes('Plugin switches')], ['Undo all 3', false]);

  const calls: unknown[][] = [];
  t.mock.method(api, 'undoAdded', async (...call: unknown[]) => {
    calls.push(call);
    const [kind, ids, , putBack] = call as [PageKind, string[], string, boolean];
    if (kind === 'mcp') return { stopped: 'The MCP servers record is damaged.', results: [], harnessWrites: 0, reloads: [], undid: [], passed: [] };
    return { results: [], harnessWrites: 1, reloads: [], undid: ids.map(id => ({ id, by: `${putBack ? 'res' : 'del'}-${kind}` })), passed: [] };
  });
  drawnUndo!.onclick({ stopPropagation() {} });
  await settled();
  assert.deepEqual(calls.map(call => [call[0], call[1], call[3], call[4]]), [
    ['skills', ['ch-sk'], false, 'chosen'],
    ['mcp', ['ch-mc'], false, 'chosen'],
    ['agents', ['ch-ag'], false, 'chosen'],
  ]);
  const drawnRestore = findById(listResult()[0], 'outcome-undo');
  assert.deepEqual([app.outcome?.warn, app.outcome?.reasons, textOf(drawnRestore)],
    [true, ['MCP servers: The MCP servers record is damaged.'], 'Restore all 2']);
  assert.equal(app.outcome?.text,
    'alpha and planner are out of Central Knot again. Each tool has what it had before.');
  drawnRestore!.onclick({ stopPropagation() {} });
  await settled();
  assert.deepEqual(calls.slice(3).map(call => [call[0], call[1], call[3], call[4]]), [
    ['skills', ['del-skills'], true, 'chosen'],
    ['agents', ['del-agents'], true, 'chosen'],
  ]);
  assert.equal(app.outcome?.text, 'alpha and planner are back in Central Knot.');
});

test('Profile Undo and menu-bar profile switches carry reloads through turnedOutcome and tellWritten (and coalesced menu switches settle)', async t => {
  onLibrary();
  const events = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  (events as unknown[]).splice(0, events.length, { id: 'sw-rel', kind: 'profile', item: 'Focus', at: '2026-11-21T00:00:00.000Z',
    profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] } });
  const piOn = { tool: 'pi-cli' as const, kind: 'skill' as const, key: 'notes', on: true };
  const piOff = { tool: 'pi-cli' as const, kind: 'skill' as const, key: 'notes', on: false };
  const claudeMcp = { tool: 'claude-cli' as const, kind: 'mcp' as const, key: 'docs', on: true };
  t.mock.method(api, 'restore', async () => ({ results: [], harnessWrites: 1, switched: { on: ['notes'], off: [], left: [] }, reloads: [piOn] }));
  app.page = 'profiles';
  await restoreEvent('sw-rel');
  assert.deepEqual(app.outcome?.reloads, [piOn]);
  // Menu-bar switch while idle carries its reloads through switchOutcome -> turnedOutcome -> tellWritten.
  const afterView = { ...app.home!, profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
  main.profileSwitched({ name: 'Focus', on: ['notes'], off: [], left: [], results: [], event: 'sw-rel',
    profile: { toName: 'Focus', on: [{ id: 'skill:notes', name: 'notes' }], off: [] }, view: afterView, reloads: [piOn] });
  await settled();
  assert.deepEqual(app.outcome?.reloads, [piOn]);
  // Two menu-bar switches arriving while busy coalesce and settle chronologically (piOn then piOff drops Pi, keeps Copilot skill and Claude MCP).
  const copilotOn = { tool: 'copilot-cli' as const, kind: 'skill' as const, key: 'standup', on: true };
  onLibrary();
  flip('notes', false);
  await settled();
  try {
    main.profileSwitched({ name: 'First', on: ['notes', 'standup'], off: [], left: [], results: [], event: 'sw-1',
      profile: { toName: 'First', on: [{ id: 'skill:notes', name: 'notes' }, { id: 'skill:standup', name: 'standup' }], off: [] }, view: afterView, reloads: [piOn, copilotOn] });
    main.profileSwitched({ name: 'Second', on: ['docs'], off: ['notes'], left: [], results: [], event: 'sw-2',
      profile: { toName: 'Second', on: [{ id: 'mcp:docs', name: 'docs' }], off: [{ id: 'skill:notes', name: 'notes' }] }, view: afterView, reloads: [piOff, claudeMcp] });
    await main.pass(did('notes'));
    await settled();
    assert.deepEqual(app.outcome?.reloads, [copilotOn, claudeMcp]);
  } finally { while (main.passes.length) await main.pass(did('notes')); }
});

test('An editor’s earlier-versions list floors how long ago each version was, matching model.ts timesApart (and floors days too)', () => {
  const now = new Date(2026, 10, 22, 12, 0, 0, 0).getTime();
  mock.timers.enable({ apis: ['Date'], now });
  try {
    const agoSeconds = (seconds: number) => new Date(now - seconds * 1000).toISOString();
    const cases: [number, string][] = [
      [30, 'just now'], [59, 'just now'], [60, '1 min ago'], [90, '1 min ago'],
      [59 * 60, '59 min ago'], [60 * 60, '1 h ago'], [119 * 60, '1 h ago'],
      [1439 * 60, '23 h ago'], [1440 * 60, '1 d ago'], [36 * 3600, '1 d ago'],
    ];
    const versions = cases.map(([seconds], index) => ({ id: `v${index}`, at: agoSeconds(seconds), firstLine: '', lines: 1, differs: 1 }));
    const list = versionsList(versions, { id: id => `r-${id}`, disabled: false, run: () => {} }) as unknown as { children: { children: unknown[] }[] };
    const shown = list.children[1]!.children.map(row => textOf(row).match(/\(([^)]+)\)/)?.[1]);
    assert.deepEqual(shown, cases.map(([, expected]) => expected));
    // Every sub-day case matches timesApart's own words for that same moment.
    for (const [seconds, expected] of cases.slice(0, 7)) assert.deepEqual(timesApart([agoSeconds(seconds)], now), [expected]);
  } finally { mock.timers.reset(); }
});

test('On another plugin’s page (or after Refresh), the header omits "Last change" / "Undone" when nothing succeeded, and names what changed or was undone when it did', () => {
  const resultText = () => {
    const run = pluginsResult()[0] as unknown as { children?: { className?: string }[] } | undefined;
    return textOf(run?.children?.find(child => child?.className === 'toolbar-result-text'));
  };
  // Nothing changed (every tool refused), viewed on another plugin's page and after Refresh: no empty "Last change: .".
  start();
  market.lastRun = { done: refused('alpha').done, undo: false, home: '/home' };
  market.nav = { source: '/market', tab: 'plugins', find: '', plugin: 'beta' };
  assert.equal(resultText(), 'alpha didn’t go through in Claude Code. ');
  market.nav.plugin = undefined;
  market.lastRun.reread = true;
  assert.equal(resultText(), 'alpha didn’t go through in Claude Code. ');
  // One thing changed, viewed on another plugin's page: "Last change: alpha.".
  start();
  market.lastRun = { done: installed('alpha').done, undo: false, home: '/home' };
  market.nav = { source: '/market', tab: 'plugins', find: '', plugin: 'beta' };
  assert.equal(resultText(), 'Last change: alpha.');
  // An Undo that undid one plugin (with another step still left to undo), viewed on another plugin's page: "Undone: alpha.".
  start();
  const undoneAlpha: PluginTurnResult['done'][number] = { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove',
    report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Uninstalled.', runs: [] } };
  market.lastRun = { done: [undoneAlpha], undo: true, home: '/home', rest: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'remove' }] };
  market.nav = { source: '/market', tab: 'plugins', find: '', plugin: 'beta' };
  assert.equal(resultText(), 'Undone: alpha. Not everything was undone.');
  // An Undo where every tool refused, viewed on another plugin's page: no empty "Undone: .".
  start();
  market.lastRun = { done: refused('alpha').done, undo: true, home: '/home', rest: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }] };
  market.nav = { source: '/market', tab: 'plugins', find: '', plugin: 'beta' };
  assert.equal(resultText(), 'Nothing was undone.');
});

/** Builds a History-page restore fixture with `notes` and `standup`, mocked restore/refresh replies, and profiles. */
function historyRestoreWorld(t: TestContext, events: Record<string, unknown>[],
  { beforeOn, afterOn, beforeDeleted = [], profiles, last, reply }: {
    beforeOn: Record<string, boolean>; afterOn: Record<string, boolean>; beforeDeleted?: string[];
    profiles: { id: string; name: string; items: string[] }[]; last?: string; reply: Record<string, unknown>;
  }) {
  start();
  const slot = homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'standup' }], { on: false });
  (slot as unknown[]).splice(0, slot.length, ...events);
  app.page = 'history';
  const base = app.home!;
  const viewWith = (on: Record<string, boolean>, deleted: string[]): HomeView => {
    const view = structuredClone(base);
    for (const [key, isOn] of Object.entries(on)) view.skills.library[key]!.on = isOn;
    for (const key of deleted) view.skills.library[key]!.deleted = { at: '2026-11-25T09:00:00.000Z' };
    view.profiles = { profiles: profiles.map(profile => ({ ...profile, switchesPluginItems: true })), plugins: [], ...(last ? { last } : {}) };
    return view;
  };
  app.home = viewWith(beforeOn, beforeDeleted);
  const nextView = viewWith(afterOn, []);
  t.mock.method(api, 'restore', async () => reply as never);
  t.mock.method(api, 'refresh', async () => nextView);
}

const HISTORY_STANDUP_OFF = [
  { id: 'off-1', kind: 'off', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:02:00.000Z', losers: [], orderProved: true, undoneBy: 'on-1' },
  { id: 'on-1', kind: 'on', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:03:00.000Z', losers: [{ tool: 'claude-cli', hash: 'h1' }], orderProved: true },
];
const STANDUP_WRITTEN = { results: [{ item: 'standup', harness: 'claude-cli', outcome: 'written', message: 'Written.' }], harnessWrites: 1, made: ['on-1'], reloads: [] };

test('History Undo that ends Everyday and Backup, Everyday the one last switched to: its band ends at its own sentence and stays a band, the status bar names Everyday · changed, and the whole is spoken', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] }, backup = { id: 'p-2', name: 'Backup', items: ['skill:notes'] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday, backup], last: 'p-1', reply: STANDUP_WRITTEN });
  await restoreEvent('off-1');
  assert.deepEqual([app.outcome?.profileLine, saidInStatusBar(app.outcome!)], ['Everyday · changed', false], 'the profile it ended keeps the result in its band');
  const band = textOf(byClass(outcomeBand(), 'band-text'));
  assert.ok(band.startsWith('standup: ') && !band.includes('· changed'), `the band ends at the result’s own sentence: ${band}`);
  assert.deepEqual([/ Everyday · changed$/.test(app.said.text), app.said.quiet], [true, true], 'spoken whole, shown by the band and the status bar’s profile item');
});

test('An Undo that leaves Everyday · changed draws it on no result, folded or under Show all, nor as a line result’s second line: the status bar names it', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday], reply: STANDUP_WRITTEN });
  const exactBefore = structuredClone(app.home!);
  exactBefore.profiles = { profiles: [everyday], plugins: [], inferred: 'p-1' };
  const driftedAfter = structuredClone(exactBefore);
  driftedAfter.skills.library.standup!.on = true;
  app.home = exactBefore;
  app.page = 'library';
  t.mock.method(api, 'refresh', async () => driftedAfter);
  await restoreEvent('off-1');
  assert.equal(app.outcome?.profileLine, 'Everyday · changed');
  const drawn = () => listResult().map(textOf).join(' ');
  assert.deepEqual([drawn().startsWith('standup: '), drawn().includes('· changed')], [true, false], 'folded');
  app.shownWhole = app.outcome;
  assert.deepEqual([drawn().startsWith('standup: '), drawn().includes('· changed')], [true, false], 'under Show all');
  app.shownWhole = undefined;
  assert.equal(profileSpan(app.outcome?.profileLine), null);
});

test('History Undo that ends Everyday, the one last switched to, while Focus comes into use says it stopped being in use, as before', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const focus = { id: 'p-2', name: 'Focus', items: ['skill:notes', 'skill:standup'] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday, focus], last: 'p-1', reply: STANDUP_WRITTEN });
  await restoreEvent('off-1');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');
});

test('History Undo that stops Everyday matching says so even when another profile (Focus) now matches', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const focus = { id: 'p-2', name: 'Focus', items: ['skill:notes', 'skill:standup'] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday, focus], reply: STANDUP_WRITTEN });
  await restoreEvent('off-1');
  assert.match(app.outcome?.text ?? '', /Everyday stopped being the profile in use\.$/);
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');
});

test('History Undo compares profiles by id, not name, when another profile of the same name matches after', async t => {
  const first = { id: 'p-1', name: 'Work', items: ['skill:notes'] };
  const second = { id: 'p-2', name: 'Work', items: ['skill:notes', 'skill:standup'] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [first, second], reply: STANDUP_WRITTEN });
  await restoreEvent('off-1');
  assert.match(app.outcome?.text ?? '', /Work stopped being the profile in use\.$/);
  assert.equal(app.outcome?.profileLine, 'Work stopped being the profile in use.');
});

test('History Restore of a deleted library item that ends Everyday appends the profile sentence and sets profileLine', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const events = [
    { id: 'del-1', kind: 'deleted', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:00:00.000Z', losers: [], orderProved: true, undoneBy: 'res-1' },
    { id: 'res-1', kind: 'restored', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:01:00.000Z', losers: [{ tool: 'claude-cli', hash: '' }], orderProved: true },
  ];
  const reply = { results: [{ item: 'standup', harness: 'claude-cli', outcome: 'written', message: 'Restored.' }], harnessWrites: 1, made: ['res-1'], reloads: [] };
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: true }, afterOn: { notes: true, standup: true }, beforeDeleted: ['standup'], profiles: [everyday], reply });
  await restoreEvent('del-1');
  assert.match(app.outcome?.text ?? '', /^standup: restored to Central Knot.*Everyday stopped being the profile in use\.$/);
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');
});

test('History Undo ending two matching profiles uses the plural sentence', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const backup = { id: 'p-2', name: 'Backup', items: ['skill:notes'] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday, backup], reply: STANDUP_WRITTEN });
  await restoreEvent('off-1');
  assert.match(app.outcome?.text ?? '', /Everyday and Backup stopped being the profiles in use\.$/);
  assert.equal(app.outcome?.profileLine, 'Everyday and Backup stopped being the profiles in use.');
});

test('History Restore when two profiles matched before and one of them still matches after adds no profile sentence', async t => {
  // While standup is deleted, both Everyday and Focus match; restoring standup leaves Focus still matching.
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const focus = { id: 'p-2', name: 'Focus', items: ['skill:notes', 'skill:standup'] };
  const events = [
    { id: 'del-1', kind: 'deleted', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:00:00.000Z', losers: [], orderProved: true, undoneBy: 'res-1' },
    { id: 'res-1', kind: 'restored', item: 'standup', key: 'standup', of: 'skill', at: '2026-11-25T10:01:00.000Z', losers: [{ tool: 'claude-cli', hash: '' }], orderProved: true },
  ];
  const reply = { results: [{ item: 'standup', harness: 'claude-cli', outcome: 'written', message: 'Restored.' }], harnessWrites: 1, made: ['res-1'], reloads: [] };
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: true }, afterOn: { notes: true, standup: true }, beforeDeleted: ['standup'], profiles: [everyday, focus], reply });
  await restoreEvent('del-1');
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('History Undo refused whole (heldWhole, no made) adds no profile sentence even if the refreshed view matches no profile', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const reply = { results: [{ item: 'standup', outcome: 'held', message: 'Waits for the shared skills folder.' }], harnessWrites: 0, made: [], reloads: [] };
  historyRestoreWorld(t, HISTORY_STANDUP_OFF, { beforeOn: { notes: true, standup: false }, afterOn: { notes: false, standup: false }, profiles: [everyday], reply });
  await restoreEvent('off-1');
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.refused, true);
});

test('Synchronize everything Undo ending Everyday appends the profile sentence, keeps history on History, and dismisses only undone take-ins', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const events = [
    { id: 'ev-on', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:00:00.000Z', losers: [], orderProved: true, everything: { ruleOn: true } },
    { id: 'take-undone', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'notes', key: 'notes', at: '2026-11-25T10:00:10.000Z', losers: [], orderProved: true, undoneBy: 'u-1' },
    { id: 'take-left', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'standup', key: 'standup', at: '2026-11-25T10:00:20.000Z', losers: [], orderProved: true },
    { id: 'ev-undo', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:01:00.000Z', losers: [], orderProved: true,
      everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['u-1'], left: [{ item: 'standup', why: 'changed' }], keptIn: [] } } },
  ];
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: false, standup: false }, profiles: [everyday], reply: { results: [], harnessWrites: 1, made: ['ev-undo'], reloads: [] } });
  await restoreEvent('ev-on');
  assert.match(app.outcome?.text ?? '', /Everyday stopped being the profile in use\.$/);
  assert.deepEqual([app.outcome?.profileLine, app.outcome?.history, app.dismissed.has('take-undone'), app.dismissed.has('take-left')],
    ['Everyday stopped being the profile in use.', true, true, false]);
});

test('Synchronize everything Restore ending Everyday appends the profile sentence, keeps history on History, and keeps dismissed take-ins dismissed', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const events = [
    { id: 'ev-undo', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:01:00.000Z', losers: [], orderProved: true,
      everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['u-1'], left: [], keptIn: [] } } },
  ];
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday], reply: { results: [], harnessWrites: 1, made: ['r-1'], reloads: [] } });
  app.dismissed.add('take-undone');
  await restoreEvent('ev-undo');
  assert.match(app.outcome?.text ?? '', /Everyday stopped being the profile in use\.$/);
  assert.deepEqual([app.outcome?.profileLine, app.outcome?.history, app.dismissed.has('take-undone')],
    ['Everyday stopped being the profile in use.', true, true]);
});

test('Multi-item taken-in notice stays when either item is left in (both orders) and goes once every item it names is undone', async t => {
  const twoNotice = () => ({ kind: 'taken-in' as const, items: ['alpha', 'beta'], keys: ['alpha', 'beta'], from: ['claude-cli' as const], history: 'take-alpha', histories: ['take-alpha', 'take-beta'] });
  const runCase = async (alphaUndone: boolean, betaUndone: boolean, extra?: () => Promise<void>) => {
    const itemUndos = [...(alphaUndone ? ['u-a'] : []), ...(betaUndone ? ['u-b'] : [])];
    const events: Record<string, unknown>[] = [
      { id: 'ev-on', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:00:00.000Z', losers: [], orderProved: true, everything: { ruleOn: true } },
      { id: 'take-alpha', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'alpha', key: 'alpha', at: '2026-11-25T10:00:10.000Z', losers: [], orderProved: true, ...(alphaUndone ? { undoneBy: 'u-a' } : {}) },
      { id: 'take-beta', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'beta', key: 'beta', at: '2026-11-25T10:00:11.000Z', losers: [], orderProved: true, ...(betaUndone ? { undoneBy: 'u-b' } : {}) },
      { id: 'ev-undo', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:01:00.000Z', losers: [], orderProved: true, everything: { ruleOn: false, undo: { switchedOff: true, itemUndos, left: [], keptIn: [] } } },
    ];
    historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: false, standup: false }, profiles: [], reply: { results: [], harnessWrites: 1, made: ['ev-undo'], reloads: [] } });
    app.dismissed.clear();
    app.page = 'settings';
    app.home!.skills.notices = [twoNotice()];
    await restoreEvent('ev-on');
    if (extra) { events[2].undoneBy = 'u-b'; await extra(); }
    return [app.dismissed.has('take-alpha'), !!findById(settingsPage(), 'setting-sync-everything-added-skills-take-alpha')];
  };
  // Order B: alpha (first) taken back, beta left in -> line stays; then undoing beta alone clears it.
  assert.deepEqual(await runCase(true, false), [false, true], 'alpha undone, beta left in: stays');
  assert.deepEqual(await runCase(true, false, () => restoreEvent('take-beta')), [true, false], 'beta undone later: goes');
  // Order A: beta (second) taken back, alpha left in -> line stays; both taken back -> line goes.
  assert.deepEqual(await runCase(false, true), [false, true], 'beta undone, alpha left in: stays');
  assert.deepEqual(await runCase(true, true), [true, false], 'both undone: goes');
});

test('An added line’s Undo of twelve take-ins is one call to main and one band: what is out again, its Restore of just those deletions, and the line gone', async t => {
  const names = Array.from({ length: 12 }, (_, at) => `skill-${at}`), ids = names.map((_, at) => `take-${at}`);
  const events = names.map((name, at) => ({ id: ids[at], kind: 'on', cause: 'sync-everything', of: 'skill', item: name, key: name, at: '2026-11-25T10:00:10.000Z', losers: [], orderProved: true }));
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: false }, profiles: [], reply: {} });
  app.page = 'settings';
  app.dismissed.clear();
  app.home!.skills.notices = [{ kind: 'taken-in', items: names, keys: names, from: ['claude-cli'], history: ids[0], histories: ids }];
  const asked: unknown[][] = [];
  t.mock.method(api, 'undoAdded', async (...call: unknown[]) => {
    asked.push(call);
    for (const event of events) (event as Record<string, unknown>).undoneBy = `gone-${event.id}`;
    return { results: [], harnessWrites: 12, reloads: [], undid: call[3] ? [] : ids.map(id => ({ id, by: `gone-${id}` })), passed: [] };
  });
  await undoAdded('skills', new Map(ids.map((id, at) => [id, names[at]])));
  assert.deepEqual([asked, app.outcome?.text, app.outcome?.act?.label, app.outcome?.settingsBand, app.dismissed.has(ids[0])],
    [[['skills', ids, '/home', false, 'added']], `${names.slice(0, -1).join(', ')} and skill-11 are out of Central Knot again. The copies Central Knot put in other tools are gone; the tools they were found in keep theirs.`, 'Restore', true, true]);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(asked[1], ['skills', ids.map(id => `gone-${id}`), '/home', true, 'added'], 'Restore sends the deletions that Undo made, and no other');
});

test('An added line’s Undo uses singular tool copy when undone take-ins came from one tool (including legacy fallback) and plural for multiple or unknown tools', async t => {
  const runUndo = async (sub: typeof t, events: Record<string, unknown>[], undidIds: string[]) => {
    historyRestoreWorld(sub, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: false }, profiles: [], reply: {} });
    app.page = 'settings';
    app.dismissed.clear();
    sub.mock.method(api, 'undoAdded', async () => ({
      results: [], harnessWrites: undidIds.length, reloads: [],
      undid: undidIds.map(id => ({ id, by: `gone-${id}` })), passed: [],
    }));
    await undoAdded('skills', new Map(events.map(ev => [String(ev.id), String(ev.item)])));
    return app.outcome?.text;
  };
  await t.test('1 item from 1 tool uses singular', async sub => {
    assert.equal(
      await runUndo(sub, [{ id: 't1', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'local-triage', key: 'local-triage', at: '2026-11-25T10:00:10.000Z', losers: [], foundIn: ['claude-cli'] }], ['t1']),
      'local-triage is out of Central Knot again. The copies Central Knot put in other tools are gone; the tool it was found in keeps its own.',
    );
  });
  await t.test('1 item from 2 tools uses plural', async sub => {
    assert.equal(
      await runUndo(sub, [{ id: 't2', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'local-triage', key: 'local-triage', at: '2026-11-25T10:00:10.000Z', losers: [], foundIn: ['claude-cli', 'codex-cli'] }], ['t2']),
      'local-triage is out of Central Knot again. The copies Central Knot put in other tools are gone; the tools it was found in keep theirs.',
    );
  });
  await t.test('2 items from the same 1 tool (including legacy winner fallback) uses singular', async sub => {
    assert.equal(
      await runUndo(sub, [
        { id: 't3', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'alpha', key: 'alpha', at: '2026-11-25T10:00:10.000Z', losers: [], foundIn: ['claude-cli'] },
        { id: 't4', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'beta', key: 'beta', at: '2026-11-25T10:00:11.000Z', losers: [], winner: { tool: 'claude-cli', hash: 'h1' } },
      ], ['t3', 't4']),
      'alpha and beta are out of Central Knot again. The copies Central Knot put in other tools are gone; the tool they were found in keeps its own.',
    );
  });
  await t.test('2 items with one missing provenance falls back to plural', async sub => {
    assert.equal(
      await runUndo(sub, [
        { id: 't5', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'alpha', key: 'alpha', at: '2026-11-25T10:00:10.000Z', losers: [], foundIn: ['claude-cli'] },
        { id: 't6', kind: 'on', cause: 'sync-everything', of: 'skill', item: 'beta', key: 'beta', at: '2026-11-25T10:00:11.000Z', losers: [] },
      ], ['t5', 't6']),
      'alpha and beta are out of Central Knot again. The copies Central Knot put in other tools are gone; the tools they were found in keep theirs.',
    );
  });
});

test('The taken-out list’s Add is the Library row’s own Add, said in Settings’ band; refused where its copies came to differ since the page was drawn', async t => {
  start();
  homeWith(t, [{ kind: 'skills', key: 'notes' }]);
  app.home!.skills.library.notes!.deleted = { at: '2026-11-25T09:00:00.000Z' };
  app.page = 'settings';
  const added = addTakenOut('skills', 'notes');
  await settled();
  assert.equal(main.sent.at(-1), 'notes on, seen off');
  await main.pass({ results: [{ item: 'notes', harness: 'claude-cli', outcome: 'held', differs: true, unchanged: true, message: 'Its copies differ.' }], writes: 0, reloads: [] });
  await added;
  assert.deepEqual([app.outcome?.page, app.outcome?.rows, app.outcome?.text], ['settings', [{ kind: 'skills', key: 'notes' }], 'notes has differing copies. Choose which copy every tool uses.']);
  const band = (node: any): boolean => typeof node === 'object' && !!node && (node.attrs?.['data-outcome'] !== undefined || (node.children ?? []).some(band));
  assert.ok(band(settingsPage()), 'Settings draws a click’s result on an item in its band');
});

test('An added line’s Undo that ends once Settings was left draws no band there or when Settings opens again', async t => {
  historyRestoreWorld(t, [], { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: false }, profiles: [], reply: {} });
  app.page = 'settings';
  let answer: (result: unknown) => void = () => {};
  t.mock.method(api, 'undoAdded', () => new Promise(done => { answer = done; }));
  const pressed = undoAdded('skills', new Map([['take-notes', 'notes']]));
  showPage('library');
  showPage('settings');
  answer({ results: [], harnessWrites: 1, reloads: [], undid: [{ id: 'take-notes', by: 'gone-notes' }], passed: [] });
  await pressed;
  assert.equal(app.outcome, undefined);
});

test('Synchronize everything Restore that puts nothing back (made empty, 0 writes) adds no profile sentence', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const events = [
    { id: 'ev-undo', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', at: '2026-11-25T10:01:00.000Z', losers: [], orderProved: true,
      everything: { ruleOn: false, undo: { switchedOff: true, itemUndos: ['u-1'], left: [], keptIn: [] } } },
  ];
  const none = { results: [{ item: 'standup', outcome: 'held', message: 'standup was added, changed or deleted since the Undo, so it stays as it is.' }], harnessWrites: 0, made: [], reloads: [] };
  historyRestoreWorld(t, events, { beforeOn: { notes: true, standup: false }, afterOn: { notes: true, standup: true }, profiles: [everyday], reply: none });
  await restoreEvent('ev-undo');
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('Bulk Turn failure, differing Add, and already-on plugin row say exact facts on every path', async t => {
  const { startSelecting, stopSelecting, tickRow } = await import('../src/selection.ts');
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const empty = { tools, items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} };
  const skillFact = (key: string, extra: Record<string, unknown> = {}) => ({ key, name: key, description: '', copies: {}, except: [], cannot: {}, edited: [], ...extra });
  const setupSelectHome = () => {
    onLibrary();
    app.libraryView = 'list';
    app.libraryKind = 'all';
    app.home = {
      home: '/home', label: 'Practice', sync: { managed: tools, present: tools, caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
      skills: {
        ...empty,
        items: [
          skillFact('alpha', { on: true, copies: { 'claude-cli': {}, 'copilot-cli': {}, 'codex-cli': {} } }),
          skillFact('charlie', { on: true, copies: { 'claude-cli': {}, 'copilot-cli': {}, 'codex-cli': {} } }),
          skillFact('delta', { on: false }),
          skillFact('clash', { on: false, copies: { 'claude-cli': { hash: 'a' }, 'copilot-cli': { hash: 'b' } }, takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } } }),
          skillFact('lima', { on: false, copies: { 'claude-cli': { hash: 'l' } }, takeInAnswers: { click: { take: 'claude-cli' }, rule: { take: 'claude-cli' } } }),
        ],
        library: {
          alpha: { ...newItem('alpha', 'alpha'), on: true },
          charlie: { ...newItem('charlie', 'charlie'), on: true },
          delta: { ...newItem('delta', 'delta'), on: false },
        },
      },
      mcp: empty,
      agents: empty,
      pluginItems: [{ tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', off: false, items: [{ kind: 'skill', name: 'zulu' }] }],
    } as unknown as HomeView;
    t.mock.method(api, 'refresh', async () => app.home);
  };
  try {
    await t.test('1c. Two rows failing in two different tools each get their own reason line with no pooled sentence; mixed path also names the failed row’s tool', async () => {
      setupSelectHome();
      startSelecting();
      const order = ['skills-alpha', 'skills-charlie', 'skills-delta', 'skills-clash'];
      for (const row of order) tickRow(row, order, false);
      findById(libraryTable(), 'select-turn-off').onclick();
      await settled();
      await main.pass({ results: [
        { item: 'alpha', harness: 'claude-cli', outcome: 'failed', message: 'couldn’t remove' },
        { item: 'alpha', harness: 'copilot-cli', outcome: 'removed', message: '' },
        { item: 'alpha', harness: 'codex-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'claude-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'copilot-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'codex-cli', outcome: 'failed', message: 'couldn’t remove' },
      ], writes: 4, made: ['off-alpha', 'off-charlie'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '2 of 2 didn’t go through in every tool: alpha and charlie. 1 was already off. 1 not turned off.');
      assert.deepEqual(app.outcome?.reasons, ['alpha: still in Claude Code', 'charlie: still in Codex', 'clash: not in Central Knot']);

      // Mixed path: alpha goes through, charlie fails in Copilot CLI -> charlie still has its own reason line.
      setupSelectHome();
      startSelecting();
      for (const row of order) tickRow(row, order, false);
      findById(libraryTable(), 'select-turn-off').onclick();
      await settled();
      await main.pass({ results: [
        { item: 'alpha', harness: 'claude-cli', outcome: 'removed', message: '' },
        { item: 'alpha', harness: 'copilot-cli', outcome: 'removed', message: '' },
        { item: 'alpha', harness: 'codex-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'claude-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'codex-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'copilot-cli', outcome: 'failed', message: 'couldn’t remove' },
      ], writes: 5, made: ['off-alpha', 'off-charlie'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '1 of 2 didn’t go through in every tool: charlie. Turned off 1 skill: alpha. 1 was already off. 1 not turned off.');
      assert.deepEqual(app.outcome?.reasons, ['charlie: still in Copilot CLI', 'clash: not in Central Knot']);
    });

    await t.test('1. Only taken row fails in a tool: names Copilot CLI, never claims "1 is off", keeps already/not-turned-off counts', async () => {
      setupSelectHome();
      startSelecting();
      const order1 = ['skills-charlie', 'skills-clash', 'skills-delta'];
      for (const row of order1) tickRow(row, order1, false);
      const bar1 = libraryTable();
      findById(bar1, 'select-turn-off').onclick();
      await settled();
      await main.pass({ results: [
        { item: 'charlie', harness: 'claude-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'codex-cli', outcome: 'removed', message: '' },
        { item: 'charlie', harness: 'copilot-cli', outcome: 'failed', message: 'couldn’t remove' },
      ], writes: 2, made: ['off-charlie'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '1 of 1 didn’t go through in every tool: charlie. 1 was already off. 1 not turned off.');
      assert.deepEqual(app.outcome?.reasons, ['charlie: still in Copilot CLI', 'clash: not in Central Knot']);
    });

    await t.test('2. Found row whose copies came to differ before Refresh: not counted as turned on, named with its reason', async () => {
      setupSelectHome();
      startSelecting();
      const order2 = ['skills-delta', 'skills-lima'];
      for (const row of order2) tickRow(row, order2, false);
      const bar2 = libraryTable();
      findById(bar2, 'select-turn-on').onclick();
      await settled();
      await main.pass({ results: [
        { item: 'delta', harness: 'claude-cli', outcome: 'written', message: '' },
        { item: 'lima', outcome: 'held', differs: true, message: 'Copies differ. Choose which copy to use.' },
      ], writes: 1, made: ['on-delta'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '1 of 2 didn’t go through in every tool: lima. Turned on 1 skill: delta.');
      assert.deepEqual(app.outcome?.items, ['delta']);
      assert.deepEqual(app.outcome?.reasons, ['lima: its copies differ (its row asks which to use)']);
      assert.equal(app.outcome?.warn, true);
    });

    await t.test('3. Plugin row already on is counted as "already on" for Turn on, not listed under "not turned on"', async () => {
      setupSelectHome();
      startSelecting();
      const zuluId = 'plugin-skills-kit@team/zulu';
      const order3 = ['skills-delta', zuluId];
      for (const row of order3) tickRow(row, order3, false);
      const bar3 = libraryTable();
      findById(bar3, 'select-turn-on').onclick();
      await settled();
      await main.pass({ results: [{ item: 'delta', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: ['on-delta'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, 'Turned on 1 skill: delta. 1 was already on.');
      assert.deepEqual(app.outcome?.reasons, []);
      // selectOff is active only on the Library's list while Select's mode is on, never on the Files view or another page.
      app.page = 'library';
      app.libraryView = 'list';
      assert.equal(selectOff(), undefined);
      startSelecting();
      assert.equal(selectOff(), 'Done ends selecting');
      app.libraryView = 'files';
      assert.equal(selectOff(), undefined);
      app.libraryView = 'list';
      app.page = 'harnesses';
      assert.equal(selectOff(), undefined);
    });
    await t.test('1b. Turn on failure path names missing tool, never claims "1 is on", and differing-only Add keeps already count', async () => {
      setupSelectHome();
      startSelecting();
      const order = ['skills-charlie', 'skills-delta', 'skills-clash'];
      for (const row of order) tickRow(row, order, false);
      const bar = libraryTable();
      findById(bar, 'select-turn-on').onclick();
      await settled();
      await main.pass({ results: [
        { item: 'delta', harness: 'claude-cli', outcome: 'written', message: '' },
        { item: 'delta', harness: 'codex-cli', outcome: 'written', message: '' },
        { item: 'delta', harness: 'copilot-cli', outcome: 'failed', message: 'locked' },
      ], writes: 2, made: ['on-delta'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '1 of 1 didn’t go through in every tool: delta. 1 was already on. 1 not turned on.');
      assert.deepEqual(app.outcome?.reasons, ['delta: not in Copilot CLI', 'clash: its copies differ (its row asks which to use)']);

      // Only taken row is a found skill whose copies came to differ before Refresh, alongside an already-on row.
      setupSelectHome();
      startSelecting();
      const orderDiff = ['skills-charlie', 'skills-lima'];
      for (const row of orderDiff) tickRow(row, orderDiff, false);
      findById(libraryTable(), 'select-turn-on').onclick();
      await settled();
      await main.pass({ results: [{ item: 'lima', outcome: 'held', differs: true, message: 'Copies differ.' }], writes: 0, reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, '1 of 1 didn’t go through in every tool: lima. Nothing changed. 1 was already on.');
      assert.deepEqual(app.outcome?.reasons, ['lima: its copies differ (its row asks which to use)']);
      assert.equal(app.outcome?.warn, true);
    });

    await t.test('4. Loose plugin-origin item (no throughItems) is taken; throughItems row and unaddable found row are left with their reasons; bar puts reasons beside Delete', async () => {
      setupSelectHome();
      app.home!.skills.items.push(
        skillFact('loose', { on: true, fromSource: { link: 'plugin:team/kit' }, copies: { 'claude-cli': {} } }) as any,
        skillFact('bound', { on: true, plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team' } }, anotherWay: { 'claude-cli': 'Through kit.' }, copies: { 'codex-cli': {} } }) as any,
        skillFact('unreadable', { on: false, copies: {}, takeInAnswers: { click: { leave: 'no-readable' }, rule: { leave: 'no-readable' } } }) as any,
      );
      app.home!.skills.library.loose = { ...newItem('loose', 'loose'), on: true };
      app.home!.skills.library.bound = { ...newItem('bound', 'bound'), on: true };
      app.home!.pluginItems!.push({ tool: 'claude-cli', plugin: 'kit', source: '/market', marketName: 'team', off: false, listed: true, items: [{ kind: 'skill', name: 'bound', description: '' }] });
      startSelecting();
      const order = ['skills-loose', 'skills-bound', 'skills-unreadable'];
      for (const row of order) tickRow(row, order, false);
      const tree = libraryTable();
      // Bar places "1 can't be deleted ›" right after Delete… (not before Turn on).
      const line = findById(tree, 'select-bar').children[0];
      assert.deepEqual(line.children.map((child: unknown) => textOf(child)).filter(Boolean), ['3 selected', 'Turn on', 'Turn off 1', 'Delete…', '1 can’t be deleted ›']);
      // Turn off takes loose (no tool has it through a plugin), leaves bound (plugin switch) and unreadable (found).
      findById(tree, 'select-turn-off').onclick();
      await settled();
      await main.pass({ results: [{ item: 'loose', harness: 'claude-cli', outcome: 'removed', message: '' }], writes: 1, made: ['off-loose'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, 'Turned off 1 skill: loose. 2 not turned off.');
      assert.deepEqual(app.outcome?.reasons, [
        'bound comes with the plugin “kit”: use its row’s own switch',
        'unreadable: not in Central Knot',
      ]);
      // Turn on with delta (off) + unreadable (!canAdd) leaves unreadable with "nothing can be added yet".
      startSelecting();
      const orderOn = ['skills-delta', 'skills-unreadable'];
      for (const row of orderOn) tickRow(row, orderOn, false);
      findById(libraryTable(), 'select-turn-on').onclick();
      await settled();
      await main.pass({ results: [{ item: 'delta', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: ['on-delta'], reloads: [] });
      await settled();
      assert.equal(app.outcome?.text, 'Turned on 1 skill: delta. 1 not turned on.');
      assert.deepEqual(app.outcome?.reasons, ['unreadable: nothing can be added yet']);
    });

    await t.test('5. Outside Select mode, busy controls keep their own tooltips and armed Take over Cancel disables while busy (and stays live in Select)', async () => {
      const { libraryPages } = await import('../src/librarypages.ts');
      const { versionList } = await import('../src/versionlist.ts');
      setupSelectHome();
      const charlie = app.home!.skills.items.find(each => each.key === 'charlie')!;
      charlie.switchedOff = ['claude-cli'];
      charlie.takeOver = { 'claude-cli': { kind: 'shared', path: '/home/.agents/skills/charlie' } } as any;
      const charlieRow = { kind: 'skills' as const, ...charlie };
      // Arm Take over… while idle.
      const idleBox = libraryPages.skills.tool!(charlieRow as any, 'claude-cli')!;
      findById(idleBox, 'take-over-skills-charlie-claude-cli').onclick({ stopPropagation() {} });
      // Busy outside Select mode: tooltips stay their own words, Cancel is disabled.
      app.busy = 'Applying…';
      try {
        const busyActions = libraryPages.skills.tool!(charlieRow as any, 'claude-cli')!;
        const clearBtn = findById(busyActions, 'clear-switch-skills-charlie-claude-cli');
        const cancelBtn = findById(busyActions, 'take-over-cancel-skills-charlie-claude-cli');
        const confirmBtn = findById(busyActions, 'take-over-confirm-skills-charlie-claude-cli');
        assert.equal(clearBtn.attrs.title.startsWith('Clear Claude Code’s own switch'), true);
        assert.equal(confirmBtn.attrs.title.startsWith('Remove the copy'), true);
        assert.equal(cancelBtn.attrs.disabled, '');
        const item = { ...newItem('charlie', 'charlie'), on: true, versions: [
          { hash: 'h2', at: '2026-11-25T10:00:00Z', from: { how: 'found', in: 'claude-cli' } },
          { hash: 'h1', at: '2026-11-24T10:00:00Z', from: { how: 'found', in: 'claude-cli' } },
        ] };
        const busyVersions = versionList({ item: item as any, rowId: 'skills-charlie', canWrite: false, unfolded: true, onUnfold: () => {}, now: Date.now(), onRead: () => {}, onMakeCurrent: () => {} });
        const makeCur = findById(busyVersions, 'version-current-skills-charlie-1');
        assert.equal(makeCur.title, 'Make this the current version of charlie, in every tool it is on in. Undo makes today’s current again.');
      } finally { app.busy = undefined; }
      // Inside Select mode (idle): writing buttons show "Done ends selecting", Cancel stays live.
      startSelecting();
      const selActions = libraryPages.skills.tool!(charlieRow as any, 'claude-cli')!;
      assert.equal(findById(selActions, 'clear-switch-skills-charlie-claude-cli').attrs.title, 'Done ends selecting');
      assert.equal(findById(selActions, 'take-over-confirm-skills-charlie-claude-cli').attrs.title, 'Done ends selecting');
      assert.equal(findById(selActions, 'take-over-cancel-skills-charlie-claude-cli').attrs.disabled, undefined);
      // Disarm armed state for clean teardown.
      findById(selActions, 'take-over-cancel-skills-charlie-claude-cli').onclick({ stopPropagation() {} });
    });
  } finally { stopSelecting(); }
});

// ---------- Every result that ends the profile in use says so (app.ts tell, clicklist.ts Run, repopage.ts Pull) ----------

/** Builds a Library world with `notes` and `standup` and named profiles, returning a helper that clones the home with updated on-states. */
function profileActWorld(t: TestContext, { beforeOn, profiles }: {
  beforeOn: Record<string, boolean>; profiles: { id: string; name: string; items: string[] }[];
}) {
  onLibrary();
  const events = homeWith(t, [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'standup' }], { on: false });
  const base = app.home!;
  const viewWith = (on: Record<string, boolean>, homePath = base.home): HomeView => {
    const view = structuredClone(base);
    view.home = homePath;
    for (const [key, isOn] of Object.entries(on)) view.skills.library[key]!.on = isOn;
    view.profiles = { profiles: profiles.map(profile => ({ ...profile, switchesPluginItems: true })), plugins: [] };
    return view;
  };
  app.home = viewWith(beforeOn);
  return { events, viewWith };
}

test('Row switch ending Everyday appends profileLeftUse; on then off in one run adds none; whole-refused adds none', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  let nextView = viewWith({ notes: true, standup: true });
  t.mock.method(api, 'refresh', async () => nextView);

  // Single row switch turning standup on ends Everyday.
  flip('standup', true);
  await settled();
  await main.pass(did('standup', true));
  assert.equal(app.outcome?.text, 'standup is on. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // Turning standup back off in the same run brings Everyday back: no profile sentence.
  nextView = viewWith({ notes: true, standup: false });
  flip('standup', false);
  await settled();
  await main.pass(did('standup', false));
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);

  // New run: refused whole click adds no sentence even when the refreshed view matches no profile.
  closeResult();
  nextView = viewWith({ notes: false, standup: false });
  flip('standup', true);
  await settled();
  await main.pass(refusedAsStale('standup'));
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('Before a click, a row’s switch says on hover/focus the profile in use it would end; while another click waits, “may”; opened row and armed Delete omit visible profile lines', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  // Drawn, the page asks which tools are installed too (app.ts leftOutTools).
  const drawable = (on: Record<string, boolean>) => { const view = viewWith(on); view.sync.present = view.sync.managed; return view; };
  app.home = drawable({ notes: true, standup: false });
  t.mock.method(api, 'refresh', async () => drawable({ notes: false, standup: false }));
  const drawn = (key: string) => findById(libraryTable(), `switch-skills-${key}`);
  const hover = (key: string) => { const node = drawn(key); node.onmouseenter({ currentTarget: node }); return node.attrs.title as string; };
  assert.doesNotMatch(drawn('notes').attrs.title, /profile in use/, 'drawn, its hover is its own words: the rest is worked out as the pointer comes');
  assert.match(hover('notes'), /keeps it\. Everyday stays saved but stops being the profile in use\.$/, 'its Off ends Everyday');
  const notes = drawn('notes');
  notes.onfocus({ currentTarget: notes });
  assert.deepEqual([notes.attrs['aria-label'], notes.attrs['aria-description']], [notes.attrs.title.replace(/ Everyday stays.*$/, ''), 'Everyday stays saved but stops being the profile in use.'], 'focused, its name stays; what it ends is its description');
  assert.match(hover('standup'), / Everyday stays saved but stops being the profile in use\.$/, 'its On ends Everyday');
  findById(libraryTable(), 'open-skills-notes').onclick({ stopPropagation() {} });
  assert.equal(findById(libraryTable(), 'profile-ends-skills-notes'), undefined, 'no visible profile-ends line on opened row');
  findById(libraryTable(), 'delete-skills-notes').onclick({ stopPropagation() {} });
  assert.equal(findById(libraryTable(), 'delete-profile-skills-notes'), undefined, 'no visible profile-stop beside armed Delete');
  const delConfirm = findById(libraryTable(), 'delete-confirm-skills-notes');
  assert.equal(typeof delConfirm.onfocus, 'function', 'armed Delete carries endsOnHover focus handler');
  delConfirm.onfocus({ currentTarget: delConfirm });
  assert.equal(delConfirm.attrs['aria-description'], 'Everyday stays saved but stops being the profile in use.', 'deleting Everyday’s sole live item leaves it empty, ending Everyday as the profile in use');
  findById(libraryTable(), 'delete-cancel-skills-notes').onclick({ stopPropagation() {} });
  flip('notes', false);
  await settled();
  assert.match(hover('standup'), / Everyday stays saved but may stop being the profile in use\.$/, 'notes’s click, waiting, may already end it');
  await main.pass(did('notes', false));
  assert.doesNotMatch(hover('standup'), /profile in use/, 'Everyday is no longer in use: nothing to end');
});

test('In Select’s bar, profile forecasts live on Turn on, Turn off and Delete N focus/hover with no visible profile-stop line', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  app.home = viewWith({ notes: true, standup: false });
  app.home.sync.present = app.home.sync.managed;
  const { startSelecting, stopSelecting, tickRow } = await import('../src/selection.ts');
  t.after(stopSelecting);
  startSelecting();
  const order = ['skills-standup', 'skills-notes'], bar = () => findById(libraryTable(), 'select-bar').children[0].children.map((part: any) => part.attrs?.id ?? textOf(part));
  const focusDesc = (id: string) => { const node = findById(libraryTable(), id); node.onfocus?.({ currentTarget: node }); return node.attrs['aria-description'] ?? ''; };
  tickRow('skills-standup', order, false);
  assert.deepEqual(bar(), ['1 selected', 'select-turn-on', 'select-turn-off', 'select-delete'], 'no #select-profile span in Select bar');
  assert.equal(focusDesc('select-turn-on'), 'Everyday stays saved but stops being the profile in use.');
  tickRow('skills-notes', order, false);
  assert.deepEqual(bar(), ['2 selected', 'select-turn-on', 'select-turn-off', 'select-delete']);
  assert.equal(focusDesc('select-turn-off'), 'Everyday stays saved but stops being the profile in use.');
  // While busy, disabled buttons keep their disabled reason on hover rather than overwriting it with a profile forecast.
  app.busy = 'Working…';
  try {
    const busyOff = findById(libraryTable(), 'select-turn-off');
    busyOff.onmouseenter?.({ currentTarget: busyOff });
    assert.deepEqual([busyOff.attrs.title, busyOff.attrs['aria-description']], ['Working…', 'Working…']);
  } finally { app.busy = ''; }
});

test('Keeping his server out of Copilot CLI ends Mine where a plugin’s server of its name there is on only by his: that switch says so before the press', async t => {
  onLibrary();
  Object.assign(app, { libraryView: 'list', libraryKind: 'all' });
  homeWith(t, [{ kind: 'mcp', key: 'issues' }], { on: true });
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  Object.assign(app.home!.sync, { managed: tools, present: tools });
  for (const kind of ['skills', 'mcp', 'agents'] as const) app.home![kind].tools = tools;
  Object.assign(app.home!, { pluginItems: [{ tool: 'copilot-cli', plugin: 'kit', marketName: 'team', listed: true, items: [{ kind: 'mcp', name: 'issues', description: '' }] }],
    profiles: { profiles: [{ id: 'mine', name: 'Mine', items: ['mcp:issues'], switchesPluginItems: true }], plugins: [] } });
  findById(libraryTable(), 'open-mcp-issues').onclick({ stopPropagation() {} });
  const said = (tool: string) => { const node = findById(libraryTable(), `enable-mcp-issues-${tool}`); node.onfocus({ currentTarget: node }); return node.attrs['aria-description']; };
  assert.deepEqual([said('copilot-cli'), said('claude-cli')], ['Mine stays saved but stops being the profile in use.', ''], 'out of Copilot CLI, kit’s issues is on by no name Mine has; out of Claude Code, it still is');
  // In Select's Delete question, Delete 1 keeps both the saved-profiles card and the profile forecast in aria-describedby reading order without clobbering via aria-description.
  const { startSelecting, stopSelecting, tickRow } = await import('../src/selection.ts');
  t.after(stopSelecting);
  startSelecting();
  tickRow(rowId('mcp', 'issues'), [rowId('mcp', 'issues')], false);
  findById(libraryTable(), 'select-delete').onclick();
  const askTree = libraryTable();
  const delNow = findById(askTree, 'select-delete-now');
  delNow.onfocus?.({ currentTarget: delNow });
  assert.equal(delNow.attrs['aria-description'], undefined, 'Delete N avoids aria-description so aria-describedby carries both descriptions');
  assert.equal(delNow.attrs['aria-describedby'], 'select-delete-profiles-info-card select-delete-forecast');
  assert.equal(textOf(findById(askTree, 'select-delete-profiles-info-card')), 'Deleted items stay selected in saved profiles and are skipped until restored.');
  assert.equal(textOf(findById(askTree, 'select-delete-forecast')), 'Mine stays saved but stops being the profile in use.');
  assert.equal(delNow.attrs.title, 'Mine stays saved but stops being the profile in use.');
});

test('Leaving the Library mid-run still announces the ended profile in the status bar', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  t.mock.method(api, 'refresh', async () => viewWith({ notes: true, standup: true }));
  flip('standup', true);
  await settled();
  showPage('history');
  await main.pass(did('standup', true));
  assert.equal(app.outcome, undefined);
  assert.equal(app.said.text, 'standup is on. Everyday stopped being the profile in use.');
});

test('applyClick (tool switch / plugin switch) appends profileLeftUse when it ends the profile and skips when refused', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  let nextView = viewWith({ notes: false, standup: false });
  t.mock.method(api, 'refresh', async () => nextView);

  // Effective applyClick ends Everyday.
  applyClick({ kind: 'skills', items: ['notes'], rows: [{ kind: 'skills', key: 'notes' }], changes: [{ key: 'notes', on: false, except: [], seenOn: true }], said: 'notes is off.' });
  await settled();
  await main.pass(did('notes', false));
  assert.equal(app.outcome?.text, 'notes is off. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // Stopped applyClick adds no profile sentence even if refreshed home matches no profile.
  app.home = viewWith({ notes: true, standup: false });
  nextView = viewWith({ notes: false, standup: false });
  applyClick({ kind: 'skills', items: ['notes'], rows: [{ kind: 'skills', key: 'notes' }], changes: [{ key: 'notes', on: false, except: [], seenOn: true }], said: 'notes is off.' });
  await settled();
  await main.pass({ stopped: 'The skills record is damaged.', results: [], writes: 0, reloads: [] });
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('applyByKind (Turn these off) and Library Undo append profileLeftUse only when they end the profile in use', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  let nextView = viewWith({ notes: false, standup: false });
  t.mock.method(api, 'refresh', async () => nextView);

  // Turn these off ends Everyday.
  turnTheseOff(theseOff([itemRow('skills', 'notes')]));
  await settled();
  await main.pass(offMade('skills', 'notes'));
  assert.match(app.outcome?.text ?? '', /Everyday stopped being the profile in use\.$/);
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // Its Undo restores Everyday (no profile before): no sentence.
  nextView = viewWith({ notes: true, standup: false });
  app.outcome!.act!.run();
  await settled();
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);

  // Clicking standup off brings Everyday into use; its Undo turns standup back on and ends Everyday.
  app.home = viewWith({ notes: true, standup: true });
  nextView = viewWith({ notes: true, standup: false });
  flip('standup', false);
  await settled();
  await main.pass(offMade('skills', 'standup'));
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  nextView = viewWith({ notes: true, standup: true });
  app.outcome!.act!.run();
  await settled();
  assert.equal(app.outcome?.text, 'Undone: standup is as before. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // applyByKind refused whole adds no sentence.
  app.home = viewWith({ notes: true, standup: false });
  nextView = viewWith({ notes: false, standup: false });
  turnTheseOff(theseOff([itemRow('skills', 'notes')]));
  await settled();
  await main.pass({ stopped: 'The skills record is damaged.', results: [], writes: 0, reloads: [] });
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
});

test('Sync once appends profileLeftUse when it ends the profile and skips when nothing was synced', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  const afterView = viewWith({ notes: true, standup: true });

  t.mock.method(api, 'syncNow', async () => ({ view: afterView, text: 'Took in standup.', reasons: [], warn: false, history: false, reloads: [], did: true }));
  await syncNow();
  assert.equal(app.outcome?.text, 'Took in standup. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // Sync once with nothing synced (did: false) adds no sentence even if the returned view matches no profile.
  app.home = viewWith({ notes: true, standup: false });
  t.mock.method(api, 'syncNow', async () => ({ view: afterView, text: 'Not everything was synced.', reasons: ['The skills record is damaged.'], warn: true, history: false, reloads: [], did: false }));
  await syncNow();
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('Git repo Pull appends profileLeftUse when it ends the profile, keeping History note, and skips when nothing moved', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  app.page = 'repo';
  const connected = {
    connected: true, url: 'https://example.com/cfg.git', branch: 'main', access: { allowed: true },
    latest: { id: 'abcdef1234567', subject: 'Add standup' }, incoming: [{ kind: 'skill', key: 'standup', name: 'standup', change: 'added' }], outgoing: [],
  } as any;
  repo.view = connected;
  let afterView = viewWith({ notes: true, standup: true });
  t.mock.method(api, 'refresh', async () => afterView);
  let reply: Record<string, unknown> = { view: { ...connected, base: connected.latest, incoming: [] }, results: [{ item: 'standup', harness: 'claude-cli', outcome: 'written', message: 'Written.' }], pulled: 1 };
  t.mock.method(api as any, 'pullRepo', async () => reply);

  findById(repoPage(), 'repo-pull').onclick({ detail: 1 });
  await settled();
  assert.equal(app.outcome?.text, 'Pulled 1 change into your tools. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.note, 'Undo it in History.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');

  // Pull that moved nothing adds no profile sentence.
  app.home = viewWith({ notes: true, standup: false });
  repo.view = connected;
  reply = { view: { ...connected, base: connected.latest, incoming: [] }, results: [], pulled: 0 };
  findById(repoPage(), 'repo-pull').onclick({ detail: 1 });
  await settled();
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
  assert.equal(app.outcome?.profileLine, undefined);
});

test('Profile switches, profile definition edits/deletes, and home changes add no profile sentence', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const focus = { id: 'p-2', name: 'Focus', items: ['skill:notes', 'skill:standup'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday, focus] });
  const focusView = viewWith({ notes: true, standup: true });

  // Switching from Everyday to Focus via Profiles / status bar: no sentence.
  t.mock.method(api as any, 'switchProfile', async () => ({ name: 'Focus', on: ['standup'], off: [], left: [], results: [], reloads: [], view: focusView }));
  await switchToProfile('p-2');
  assert.match(app.outcome?.text ?? '', /^Switched to Focus:/);
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);

  // Saving a profile edit with band=true that changes matching: no sentence.
  app.home = viewWith({ notes: true, standup: false });
  t.mock.method(api as any, 'saveProfile', async () => ({ id: 'p-1', profiles: { profiles: [{ ...everyday, items: ['skill:notes', 'skill:standup'], switchesPluginItems: true }], plugins: [] } }));
  await saveProfileDef({ id: 'p-1', switchesPluginItems: true }, 'Everyday now switches plugin items for good.', true);
  assert.equal(app.outcome?.text, 'Everyday now switches plugin items for good.');

  // Deleting the profile in use: no sentence.
  app.home = viewWith({ notes: true, standup: false });
  t.mock.method(api as any, 'deleteProfile', async () => ({ profiles: { profiles: [focus], plugins: [] } }));
  await deleteProfileDef('p-1');
  assert.equal(app.outcome?.text, 'Deleted the profile Everyday. No item changed.');

  // Home changed mid-act: no sentence.
  app.home = viewWith({ notes: true, standup: false }, '/home-a');
  t.mock.method(api, 'refresh', async () => viewWith({ notes: true, standup: true }, '/home-b'));
  applyClick({ kind: 'skills', items: ['standup'], rows: [{ kind: 'skills', key: 'standup' }], changes: [{ key: 'standup', on: true, except: [], seenOn: false }], said: 'standup is on.' });
  await settled();
  await main.pass(did('standup', true));
  assert.equal(app.outcome?.text, 'standup is on.');

  // Opening a home via loadHome (even the same path): no sentence.
  app.home = viewWith({ notes: true, standup: false }, '/home-a');
  t.mock.method(api, 'selectHome', async () => viewWith({ notes: true, standup: true }, '/home-a'));
  await loadHome('fixture');
  assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);
});

test('Two runs queued side by side on two tabs: only the first run says the profile stopped being in use', async t => {
  start();
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:standup', 'mcp:github'] };
  homeWith(t, [{ kind: 'skills', key: 'standup' }, { kind: 'mcp', key: 'github' }], { on: true });
  const base = app.home!;
  const viewWith = (skillOn: boolean, mcpOn: boolean): HomeView => {
    const view = structuredClone(base);
    view.skills.library.standup!.on = skillOn;
    view.mcp.library.github!.on = mcpOn;
    view.profiles = { profiles: [{ ...everyday, switchesPluginItems: true }], plugins: [] };
    return view;
  };
  app.home = viewWith(true, true);
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'skills';
  const refreshed = [viewWith(false, true), viewWith(false, false)];
  t.mock.method(api, 'refresh', async () => refreshed.shift()!);

  // First run starts on Claude Code's Skills tab (turning standup off ends Everyday).
  queueClick({ kind: 'skills', key: 'standup', on: false }, 'standup',
    () => ({ kind: 'skills', items: ['standup'], rows: [{ kind: 'skills', key: 'standup' }], changes: [{ key: 'standup', on: false, except: [], seenOn: true }], said: 'standup is off.' }),
    () => false);
  await settled();
  // While the first run is still running, switch to the MCP tab and queue a second run turning github off.
  app.harnessTab = 'mcp';
  queueClick({ kind: 'mcp', key: 'github', on: false }, 'github',
    () => ({ kind: 'mcp', items: ['github'], rows: [{ kind: 'mcp', key: 'github' }], changes: [{ key: 'github', on: false, except: [], seenOn: true }], said: 'github is off.' }),
    () => false);
  await settled();

  // First run finishes (announced in status bar since MCP tab is open): names Everyday leaving use.
  await main.pass(did('standup', false));
  assert.equal(app.said.text, 'standup is off. Everyday stopped being the profile in use.');
  // Second run starts and finishes after Everyday already left use: must NOT say Everyday stopped being in use.
  await main.pass(did('github', false));
  assert.equal(app.outcome?.text, 'github is off.');
  assert.equal(app.outcome?.profileLine, undefined);

  // Clicking × (endRun) while a click is in flight still preserves that click's before-snapshot.
  app.home = viewWith(true, true);
  app.harnessTab = 'skills';
  refreshed.push(viewWith(false, true));
  queueClick({ kind: 'skills', key: 'standup', on: false }, 'standup',
    () => ({ kind: 'skills', items: ['standup'], rows: [{ kind: 'skills', key: 'standup' }], changes: [{ key: 'standup', on: false, except: [], seenOn: true }], said: 'standup is off.' }),
    () => false);
  await settled();
  endRun();
  await main.pass(did('standup', false));
  assert.equal(app.outcome?.text, 'standup is off. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');
});

/** Synchronize everything switched on, and the pass right after adding standup by the rule, as History lists them (everything.ts, librarypass.ts). */
const switchedOn = { id: 'on-1', at: '2026-11-27T09:00:00.000Z', key: 'home:everything', item: 'Synchronize everything', kind: 'everything', everything: { ruleOn: true }, losers: [], orderProved: true };
const ruleAdded = { id: 'took-standup', at: '2026-11-27T09:00:01.000Z', key: 'standup', item: 'standup', kind: 'on', cause: 'sync-everything',
  winner: { tool: 'claude-cli', hash: 'b' }, losers: [{ tool: 'codex-cli', hash: '' }], tookFrom: [{ tool: 'claude-cli', hash: 'b' }], orderProved: true };
/** The band's Undo after a switch-on: what it does, with no count that later passes would make untrue. */
const undoSays = 'Turns off the ‘Add found items automatically’ setting. Also takes back the items the setting added, except any changed since.';

test('First setup’s Yes is Settings’ switch, answering: on the Overview, what it added counted from History, the profile sentence once, and the switch-on’s own Undo', async t => {
  const everyday = { id: 'p-1', name: 'Everyday', items: ['skill:notes'] };
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: true, standup: false }, profiles: [everyday] });
  const clash = {
    key: 'clash', name: 'clash', description: '', on: false, copies: { 'claude-cli': { hash: 'a' }, 'copilot-cli': { hash: 'b' } },
    except: [], cannot: {}, edited: [], takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } },
  };
  const before = viewWith({ notes: true, standup: false });
  before.syncOn = true;
  before.sync.syncEverything = undefined;
  before.skills.items.push(clash as never);
  const after = viewWith({ notes: true, standup: true });
  after.syncOn = true;
  after.sync.syncEverything = true;
  after.skills.items.push(clash as never);
  before.sync.present = before.sync.managed;
  app.home = before;
  app.page = 'overview';
  const set = t.mock.method(api, 'setSyncEverything', async () => ({ view: after, reloads: [], event: switchedOn.id }));
  t.mock.method(api, 'history', async () => ({ events: [switchedOn, ruleAdded], days: 30 }));

  // The walk Yes opens is the window's: left after, so no later test finds it open.
  t.after(() => findById(walkthroughBand(['skills'], () => null), 'walk-leave')?.onclick());

  findById(setupLead(app.home!)!, 'setup-yes').onclick();
  await settled();
  assert.deepEqual(set.mock.calls.map(call => call.arguments), [[true, '/home', true]]);
  // clash waits for a choice of copy, and Automatic sync is on: Yes opens the walkthrough at it, on the Overview.
  assert.deepEqual([app.page, app.outcome?.page, walkingAt()?.key], ['overview', 'overview', 'clash']);
  assert.equal(app.outcome?.text, 'The ‘Add found items automatically’ setting is on. Added 1 item. Everyday stopped being the profile in use.');
  assert.equal(app.outcome?.profileLine, 'Everyday stopped being the profile in use.');
  assert.deepEqual([app.outcome?.act?.label, app.outcome?.act?.title], ['Undo', undoSays]);
  // Its click is History's restore of that entry (app.ts restoreEvent).
  const restore = t.mock.method(api, 'restore', async () => ({ results: [], reloads: [] }));
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(restore.mock.calls.map(call => call.arguments[0]), [switchedOn.id]);
});

test('First setup’s question counts as found only what is found in his tools: 2 ready to add, beside 2 in Central Knot, Off and in no tool, is "2 of 2 ready to add"', async t => {
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: false, standup: false }, profiles: [] });
  const home = viewWith({ notes: false, standup: false });
  Object.assign(home.sync, { syncEverything: undefined, present: home.sync.managed });
  // Found in Claude Code only, new to Central Knot: Yes adds each (the take-in table's answer, library.ts takeInAnswer).
  const ready = (key: string) => ({ key, name: key, description: '', on: false, copies: { 'claude-cli': { hash: key } }, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { take: { harness: 'claude-cli', hash: key } }, rule: { take: { harness: 'claude-cli', hash: key } } } });
  home.skills.items.push(ready('alpha') as never, ready('beta') as never);
  const lead2 = setupLead(home)!;
  assert.deepEqual([textOf(findById(lead2, 'setup-question-title')), textOf(findById(lead2, 'setup-now')), findById(lead2, 'setup-breakdown'), textOf(findById(lead2, 'setup-future')), textOf(findById(lead2, 'setup-undo-note')), textOf(findById(lead2, 'setup-question-info-card'))],
    ['Sync skills, MCP servers and agents', '2 of 2 ready to add (wait until sync runs).', undefined,
      'Turns on ‘Add found items automatically’: each Sync once adds any ready items then, and turning on Automatic sync adds items as they become ready, including in tools you add later (differing copies wait for your choice).',
      'You can undo this.', 'Each ready item goes to compatible managed tools that lack it. Undo takes back the items it added, but for any changed since.']);
  // One item: still leads with 1 of 1 ready to add.
  home.skills.items.pop();
  const lead1 = setupLead(home)!;
  assert.deepEqual([textOf(findById(lead1, 'setup-question-title')), textOf(findById(lead1, 'setup-now')), findById(lead1, 'setup-breakdown')],
    ['Sync skills, MCP servers and agents', '1 of 1 ready to add (waits until sync runs).', undefined]);
});

test('First setup’s question says under it what of the found items Yes doesn’t add now: from plugins, copy choice, on hold and left as is, each only where there are some', async t => {
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: false, standup: false }, profiles: [] });
  const home = viewWith({ notes: false, standup: false });
  Object.assign(home.sync, { syncEverything: undefined, present: home.sync.managed });
  // One found item per answer of the take-in table's rule column (library.ts takeInAnswer).
  const found = (key: string, rule: object) => ({ key, name: key, description: '', on: false, copies: { 'claude-cli': { hash: key } }, except: [], cannot: {}, edited: [], takeInAnswers: { click: rule, rule } });
  home.skills.items.push(found('alpha', { take: { harness: 'claude-cli', hash: 'alpha' } }) as never, found('clash', { wait: 'copies-differ' }) as never, found('gone', { leave: 'deleted' }) as never);
  home.pluginItems = [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'skill', name: 'yankee' }, { kind: 'skill', name: 'zulu' }] }] as HomeView['pluginItems'];
  const said = (view: HomeView) => {
    const lead = setupLead(view)!;
    return [textOf(findById(lead, 'setup-question-title')), textOf(findById(lead, 'setup-now')), findById(lead, 'setup-breakdown') ? textOf(findById(lead, 'setup-breakdown')) : undefined];
  };
  assert.deepEqual(said(home), [
    'Sync skills, MCP servers and agents',
    '1 of 5 ready to add (waits until sync runs); 4 stay untouched.',
    '1 needs a copy choice Choose copy · 1 left as is (removed earlier) · 2 only from plugins',
  ]);
  // A kind whose record stops it: its found items are on hold, and the line under the breakdown says why.
  const stopped = structuredClone(home);
  // Two found agents: counted as items, not as the one kind they are.
  stopped.agents = { ...stopped.agents, gate: { state: 'stopped', reason: 'The agents record is damaged.' },
    items: [found('scout', { take: { harness: 'claude-cli', hash: 'scout' } }) as never, found('ranger', { take: { harness: 'claude-cli', hash: 'ranger' } }) as never] } as HomeView['agents'];
  assert.deepEqual([...said(stopped), textOf(classed(setupLead(stopped)!, 'setup-text')[0])], [
    'Sync skills, MCP servers and agents',
    '1 of 7 ready to add (waits until sync runs); 6 stay untouched.',
    '1 needs a copy choice Choose copy · 2 on hold · 1 left as is (removed earlier) · 2 only from plugins',
    'Found agents wait until their record can be used.',
  ]);
  // Every found item ready to add: leading count with zero exception fragments.
  const ready = structuredClone(home);
  ready.skills.items = ready.skills.items.filter(item => item.key !== 'clash' && item.key !== 'gone');
  ready.pluginItems = [];
  assert.deepEqual(said(ready), [
    'Sync skills, MCP servers and agents',
    '1 of 1 ready to add (waits until sync runs).',
    undefined,
  ]);
  // Nothing new found: explains nothing new, omits breakdown, keeps future note clear, and keeps Undo note concise.
  const empty = structuredClone(ready);
  empty.skills.items = empty.skills.items.filter(item => item.key !== 'alpha');
  const emptyLead = setupLead(empty)!;
  assert.deepEqual([textOf(findById(emptyLead, 'setup-question-title')), textOf(findById(emptyLead, 'setup-now')), findById(emptyLead, 'setup-breakdown'), textOf(findById(emptyLead, 'setup-undo-note')), textOf(findById(emptyLead, 'setup-question-info-card'))], [
    'Sync skills, MCP servers and agents',
    'Nothing new in your tools; turning auto-add on changes nothing now.',
    undefined,
    'You can undo this.',
    'Each item that becomes ready later goes to compatible managed tools that lack it. Undo takes back the items it added, but for any changed since.',
  ]);
});

test('First setup’s No: its hover says what is on stays on only where something is; its band names the setting, and its Turn on is the same switch as Yes, with the same result', async t => {
  const { viewWith } = profileActWorld(t, { beforeOn: { notes: false, standup: false }, profiles: [] });
  const asked = (on: Record<string, boolean>) => {
    const view = viewWith(on);
    // What is on, as each row says it (itemrow.ts anyOn reads the rows).
    for (const item of view.skills.items) item.on = on[item.key] ?? false;
    Object.assign(view.sync, { syncEverything: undefined, present: view.sync.managed });
    view.syncOn = true;
    return view;
  };
  const noSays = (home: HomeView) => findById(setupLead(home)!, 'setup-no').attrs;
  const nothingOn = noSays(asked({ notes: false, standup: false }));
  assert.deepEqual([nothingOn.title, noSays(asked({ notes: true, standup: false })).title],
    ['Leaves it off: each found item waits in the Library for Add.', 'Leaves it off: what is on stays on, and each found item waits in the Library for Add.']);
  // Said to the keyboard too: the button's description is its hover.
  assert.equal(nothingOn['aria-description'], nothingOn.title);
  const foundView = (on: Record<string, boolean>) => {
    const view = asked(on);
    view.skills.library = Object.fromEntries(Object.entries(view.skills.library).filter(([key]) => on[key]));
    for (const item of view.skills.items) {
      if (!view.skills.library[item.key]) {
        item.cannot = item.cannot ?? {};
        item.takeInAnswers = { click: { take: { harness: 'claude-cli', hash: 'h1' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h1' }, chosen: false } };
      }
    }
    return view;
  };
  // With no personal Found facts (all items are already in Library Off): Turn on is the sole action.
  app.home = asked({ notes: false, standup: false });
  app.page = 'overview';
  const leftNoFound = structuredClone(app.home);
  leftNoFound.sync.syncEverything = false;
  const setNoFound = t.mock.method(api, 'setSyncEverything', async () => ({ view: leftNoFound, reloads: [] }));
  findById(setupLead(app.home!)!, 'setup-no').onclick();
  await settled();
  assert.deepEqual([app.outcome?.page, app.outcome?.text, app.outcome?.act?.label, app.outcome?.next], ['overview', 'The ‘Add found items automatically’ setting is off.', 'Turn on', undefined]);
  setNoFound.mock.restore();

  // With personal Found facts: Choose items to add comes FIRST (`act`), Turn on SECOND (`next`); Choose items to add opens Library All at Found with zero writes.
  app.home = foundView({ notes: false, standup: false });
  app.page = 'overview';
  const left = structuredClone(app.home), on = structuredClone(app.home);
  left.sync.syncEverything = false;
  on.sync.syncEverything = true;
  const set = t.mock.method(api, 'setSyncEverything', async (switchOn: boolean) => (switchOn ? { view: on, reloads: [], event: switchedOn.id } : { view: left, reloads: [] }));
  const applySkillsSpy = t.mock.method(api, 'applySkills', async () => ({ results: [], writes: 0, reloads: [] }));
  t.mock.method(api, 'history', async () => ({ events: [switchedOn, ruleAdded], days: 30 }));

  findById(setupLead(app.home!)!, 'setup-no').onclick();
  await settled();
  assert.deepEqual([app.outcome?.page, app.outcome?.text, app.outcome?.act?.id, app.outcome?.act?.label, app.outcome?.next?.id, app.outcome?.next?.label],
    ['overview', 'The ‘Add found items automatically’ setting is off.', 'setup-choose-items', 'Choose items to add', 'setup-turn-on', 'Turn on']);
  const turnOnAct = app.outcome!.next!;
  app.outcome!.act!.run();
  assert.deepEqual([app.page, app.libraryKind, applySkillsSpy.mock.callCount()], ['library', 'all', 0], 'Choose items to add opens Library All with zero writes');

  // Turn on (`next`) is still the same switch as Yes, with the same result.
  app.page = 'overview';
  turnOnAct.run();
  await settled();
  // The question was answered, so Turn on doesn't answer it (main refuses that once answered); its result is said where it was clicked.
  assert.deepEqual(set.mock.calls.map(call => call.arguments), [[false, '/home', true], [true, '/home', false]]);
  assert.deepEqual([app.page, app.outcome?.page, app.outcome?.text, app.outcome?.act?.label, app.outcome?.act?.title],
    ['overview', 'overview', 'The ‘Add found items automatically’ setting is on. Added 1 item.', 'Undo', undoSays]);
});

test('Unused band: skipped rows marked, unread managed tool cue, 3-line disclosure, all-plugin own-row wording, emptied kind and misses', async t => {
  const oldAt = '2026-09-01T00:00:00.000Z', newAt = '2026-11-23T00:00:00.000Z', readAt = '2026-11-25T00:00:00.000Z';
  const copy = (name: string) => ({ directory: `/home/.claude/skills/${name}`, hash: `h-${name}`, modified: oldAt });
  const oldItem = (key: string, on = true) => ({ ...newItem(key, key), on, versions: [{ hash: `h-${key}`, at: oldAt, from: { how: 'found' as const, in: 'claude-cli' as const } }] });
  const findAll = (node: any, match: (node: any) => boolean, out: any[] = []): any[] => {
    if (!node || typeof node === 'string') return out;
    if (match(node)) out.push(node);
    for (const child of node.children ?? []) findAll(child, match, out);
    return out;
  };
  const usedCells = (tree: any) => Object.fromEntries(findAll(tree, n => !!n.attrs?.['data-key']).map(row => {
    const cell = findAll(row, n => String(n.className ?? '').includes('ov-used'))[0];
    const skipText = findAll(cell, n => String(n.className ?? '').includes('ov-used-skip-text'))[0];
    const btn = findAll(cell, n => String(n.className ?? '').includes('ov-used-open'))[0];
    return [row.attrs['data-key'], {
      text: skipText ? textOf(skipText) : textOf(cell),
      skip: String(cell?.className ?? '').includes('ov-used-skip'),
      ...(btn ? { btn: textOf(btn), btnId: btn.attrs?.id, expanded: btn.attrs?.['aria-expanded'], title: cell?.attrs?.title } : {}),
    }];
  }));
  const makeHome = (opts: { skillsOn?: string[]; agentsOn?: string[]; mcpOn?: string[]; homePath?: string; managed?: HarnessId[]; extraAgents?: string[] } = {}) => {
    const tools: HarnessId[] = opts.managed ?? ['claude-cli', 'codex-cli'];
    const skillKeys = ['old-1', 'old-2', 'old-3', 'old-4', 'old-5', 'old-6'];
    const skillsOn = new Set(opts.skillsOn ?? skillKeys);
    const agentKeys = ['plug-1', 'plug-2', ...(opts.extraAgents ?? [])];
    const agentsOn = new Set(opts.agentsOn ?? agentKeys);
    const mcpOn = new Set(opts.mcpOn ?? []);
    const skillFacts = [
      ...skillKeys.map(key => ({ key, name: key, description: '', copies: { 'claude-cli': copy(key) }, on: skillsOn.has(key), except: [], cannot: {}, edited: [] })),
      { key: 'young', name: 'young', description: '', copies: { 'claude-cli': copy('young') }, on: true, except: [], cannot: {}, edited: [] },
      { key: 'found-one', name: 'found-one', description: '', copies: { 'claude-cli': copy('found-one') }, on: false, except: [], cannot: {}, edited: [] },
    ];
    const skillLib: Record<string, ReturnType<typeof oldItem>> = {
      ...Object.fromEntries(skillKeys.map(key => [key, oldItem(key, skillsOn.has(key))])),
      young: { ...newItem('young', 'young'), on: true, versions: [{ hash: 'h-young', at: newAt, from: { how: 'found' as const, in: 'claude-cli' as const } }] },
    };
    const agentFacts = agentKeys.map(key => ({
      key, name: key, description: '', copies: { 'codex-cli': copy(key) }, on: agentsOn.has(key), except: [], cannot: {}, edited: [],
      plugin: { 'claude-cli': { plugin: 'team-kit', marketplace: 'local-market', name: key } },
    }));
    const agentLib = Object.fromEntries(agentKeys.map(key => [key, oldItem(key, agentsOn.has(key))]));
    const mcpFacts = [{ key: 'quiet-srv', name: 'quiet-srv', description: '', copies: { 'claude-cli': copy('quiet-srv') }, on: mcpOn.has('quiet-srv'), except: [], cannot: {}, edited: [] }];
    const mcpLib = { 'quiet-srv': oldItem('quiet-srv', mcpOn.has('quiet-srv')) };
    const allItems = [...skillKeys.map(key => `skill:${key}`), 'skill:young', ...agentKeys.map(key => `agent:${key}`)];
    return {
      home: opts.homePath ?? '/unused-band-test-home',
      mode: 'actual',
      syncOn: true,
      sync: { managed: tools, present: ['claude-cli', 'codex-cli', 'copilot-cli'], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false },
      skills: { tools, items: skillFacts, library: skillLib, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
      mcp: { tools, items: mcpFacts, library: mcpLib, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
      agents: { tools, items: agentFacts, library: agentLib, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
      pluginItems: [{ tool: 'claude-cli', plugin: 'team-kit', source: '/market', marketName: 'local-market', off: false, items: agentKeys.map(name => ({ kind: 'agent', name })) }],
      profiles: { profiles: [
        { id: 'p-1', name: 'Everyday', items: allItems, switchesPluginItems: false },
        { id: 'p-2', name: 'Focus', items: allItems, switchesPluginItems: false },
      ], plugins: [] },
    } as unknown as HomeView;
  };
  const makeReading = (tools: any[] = [
    { tool: 'claude-cli' as const, sessions: 5, recent: 5, from: oldAt, tells: { skill: 'sure' as const, mcp: 'sure' as const, agent: 'sure' as const }, used: [] },
    { tool: 'codex-cli' as const, sessions: 2, recent: 2, from: '2026-11-12T00:00:00.000Z', tells: { skill: 'seen' as const, mcp: 'sure' as const, agent: 'seen' as const }, used: [] },
  ]) => ({ at: readAt, tools });
  const prevUsage = app.usage;
  t.after(() => { app.usage = prevUsage; app.libraryKind = 'all'; });
  const reset = (homeOpts?: Parameters<typeof makeHome>[0], readTools?: any[], kind: PageKind | 'all' = 'all', filter: 'all' | 'unused' = 'unused') => {
    app.home = makeHome(homeOpts);
    app.usage = { state: 'ready', data: makeReading(readTools), gen: 1 };
    app.outcome = undefined;
    main.sent.length = 0;
    openKind(kind as any, filter === 'unused' ? { filter: 'unused' } : {});
  };

  await t.test('one-line band for 8/2/6 and skipped plugin rows marked on the row while unused filter is on', () => {
    reset();
    const tree = libraryTable();
    const band = findById(tree, 'unused-band');
    assert.ok(band, 'unused-band should render');
    const bandText = textOf(band);
    assert.ok(bandText.includes('8 with no use seen in 30 days.') && !bandText.includes('skipped'), `${bandText}: the two plugin rows it skips say so on their rows`);
    assert.equal(bandText.includes('Undo'), false, 'Undo explanation must be gone');
    assert.equal(findById(band, 'unused-profile'), undefined, 'no visible #unused-profile span on unused band');
    assert.equal(bandText.includes('Everyday'), false, 'no profile name printed on the unused band');
    const turnUnused = findById(band, 'turn-unused-off');
    turnUnused.onfocus?.({ currentTarget: turnUnused });
    assert.equal(turnUnused.attrs['aria-description'], 'Everyday and Focus stay saved but stop being the profiles in use.', 'focus on Turn 6 off everywhere carries profile forecast');
    assert.equal(turnUnused.attrs.title, 'Everyday and Focus stay saved but stop being the profiles in use.');
    // Its click skips a kind whose own record stops its writes (app.ts applyByKind): what it would skip ends nothing.
    app.home!.skills.gate = { state: 'stopped', reason: 'The skills record is damaged.' };
    const damagedTurn = findById(libraryTable(), 'turn-unused-off');
    damagedTurn.onfocus?.({ currentTarget: damagedTurn });
    assert.equal(damagedTurn.attrs['aria-description'] ?? '', '', 'with the skills record damaged, Turn 6 off ends nothing: empty forecast');
    assert.equal(bandText.includes('another computer'), false, 'limits must start closed');
    assert.equal(bandText.includes('not counted'), false, 'no unread cue when every managed tool was read');
    const toggle = findById(band, 'unused-counted-toggle');
    assert.ok(toggle, 'disclosure button must exist');
    assert.equal(textOf(toggle), 'What’s counted');
    assert.equal(toggle.attrs['aria-expanded'], 'false');
    assert.equal(findById(band, 'unused-counted'), undefined);
    assert.equal(textOf(findById(band, 'turn-unused-off')), 'Turn 6 off everywhere');
  });

  await t.test('beside Turn N off everywhere, the rows it skips: one by name and its plugin (also in, or from), several by count with their names on hover; a set it takes whole says nothing more', () => {
    reset();
    const scopeOf = () => {
      const band = findById(libraryTable(), 'unused-band'), scope = findById(band, 'unused-scope');
      return [textOf(scope) || null, scope?.attrs.title ?? null, textOf(findById(band, 'turn-unused-off'))];
    };
    const act = findAll(findById(libraryTable(), 'unused-band'), n => String(n.className ?? '').split(/\s+/).includes('band-act'))[0];
    assert.ok(act && findById(act, 'unused-scope') && findById(act, 'turn-unused-off'), 'the scope sits with the button it describes');
    assert.deepEqual(scopeOf(), ['Skipped: 2 in plugins', 'plug-1 and plug-2 are skipped: each comes with a plugin; its own row says which.', 'Turn 6 off everywhere']);
    reset({ agentsOn: ['plug-1'] });
    assert.deepEqual(scopeOf(), ['Skipped: plug-1 (also in team-kit)', 'Skipped: plug-1 (also in team-kit)', 'Turn 6 off everywhere']);
    // An item that came from a plugin (a source's link) says from; with no single plugin known, also in plugins.
    const srcHome = makeHome({ agentsOn: ['plug-1'] });
    (srcHome.agents.items[0] as any).copies = { 'claude-cli': copy('plug-1') };
    (srcHome.agents.items[0] as any).plugin = undefined;
    (srcHome.agents.items[0] as any).fromSource = { link: 'plugin:doc-kit@local-market' };
    app.home = srcHome;
    assert.deepEqual(scopeOf().slice(0, 1), ['Skipped: plug-1 (from doc-kit)']);
    const twoKits = makeHome({ agentsOn: ['plug-1'] });
    (twoKits.agents.items[0] as any).plugin = { 'claude-cli': { plugin: 'team-kit', marketplace: 'local-market' }, 'codex-cli': { plugin: 'other-kit', marketplace: 'local-market' } };
    app.home = twoKits;
    assert.deepEqual(scopeOf().slice(0, 1), ['Skipped: plug-1 (also in plugins)']);
    const mixedHome = makeHome({ agentsOn: ['plug-1', 'plug-2'] });
    (mixedHome.agents.items[0] as any).copies = { 'claude-cli': copy('plug-1') };
    (mixedHome.agents.items[0] as any).plugin = undefined;
    (mixedHome.agents.items[0] as any).fromSource = { link: 'plugin:doc-kit@local-market' };
    app.home = mixedHome;
    assert.deepEqual(scopeOf(), ['Skipped: 2 in plugins', 'plug-1 and plug-2 are skipped: each comes with a plugin; its own row says which.', 'Turn 6 off everywhere']);
    reset({ agentsOn: [] });
    assert.deepEqual(scopeOf(), [null, null, 'Turn 6 off everywhere']);
  });

  await t.test('skipped plugin rows show Also in <plugin> (or Also in a plugin) / From a plugin + Open row while unused filter is on, flip to Close row when open, hide while selecting, and stay normal when filter is off', () => {
    reset();
    const cells = usedCells(libraryTable());
    for (const key of ['old-1', 'old-2', 'old-3', 'old-4', 'old-5', 'old-6']) {
      assert.deepEqual(cells[rowId('skills', key)], { text: 'no use seen', skip: false });
    }
    for (const key of ['plug-1', 'plug-2']) {
      assert.equal(cells[rowId('agents', key)].text, 'Also in team-kit');
      assert.equal(cells[rowId('agents', key)].skip, true);
      assert.equal(cells[rowId('agents', key)].btn, 'Open row');
      assert.equal(cells[rowId('agents', key)].btnId, `used-open-${rowId('agents', key)}`);
      assert.equal(cells[rowId('agents', key)].expanded, 'false');
      assert.match(cells[rowId('agents', key)].title ?? '', /Also in team-kit in Claude Code\. Review it on its own row\./);
    }
    // Clicking Open row opens that row's details and updates the button truthfully to Close row.
    const openBtn = findById(libraryTable(), `used-open-${rowId('agents', 'plug-1')}`);
    assert.ok(openBtn && openBtn.attrs.type === 'button' && String(openBtn.className ?? '').includes('inline-link'));
    let stopped = false;
    openBtn.onclick({ stopPropagation: () => { stopped = true; } });
    assert.equal(stopped, true, 'Open row click stops propagation');
    const openedCells = usedCells(libraryTable());
    assert.equal(openedCells[rowId('agents', 'plug-1')].btn, 'Close row');
    assert.equal(openedCells[rowId('agents', 'plug-1')].expanded, 'true');
    findById(libraryTable(), `used-open-${rowId('agents', 'plug-1')}`).onclick({ stopPropagation: () => {} });
    assert.equal(usedCells(libraryTable())[rowId('agents', 'plug-1')].btn, 'Open row');

    // Source-only provenance says From a plugin + Open row with source plugin named on hover.
    const srcHome = makeHome({ agentsOn: ['plug-1'] });
    srcHome.pluginItems = [];
    (srcHome.agents.items[0] as any).copies = { 'claude-cli': copy('plug-1') };
    (srcHome.agents.items[0] as any).plugin = undefined;
    (srcHome.agents.items[0] as any).fromSource = { link: 'plugin:doc-kit@local-market' };
    app.home = srcHome;
    const srcCell = usedCells(libraryTable())[rowId('agents', 'plug-1')];
    assert.equal(srcCell.text, 'From a plugin');
    assert.equal(srcCell.btn, 'Open row');
    assert.match(srcCell.title ?? '', /From doc-kit\. Review it on its own row\./);
    // Single plugin-sourced item on the unused band names the plugin with "is from" (no "Review it on its row.").
    const onlySrc = makeHome({ skillsOn: [], agentsOn: ['plug-1'] });
    onlySrc.pluginItems = [];
    (onlySrc.agents.items[0] as any).copies = { 'claude-cli': copy('plug-1') };
    (onlySrc.agents.items[0] as any).plugin = undefined;
    (onlySrc.agents.items[0] as any).fromSource = { link: 'plugin:doc-kit@local-market' };
    app.home = onlySrc;
    assert.equal(textOf(findById(libraryTable(), 'unused-band')?.children[1]?.children?.[0] ?? findById(libraryTable(), 'unused-band')).includes('1 with no use seen in 30 days: plug-1 is from doc-kit.'), true);
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('Review it on its row'), false);
    // Multiple matched plugins fall back to "Also in a plugin" on the row and truthful wording on the band.
    const multiPlug = makeHome({ skillsOn: [], agentsOn: ['plug-1'] });
    (multiPlug.agents.items[0] as any).plugin = { 'claude-cli': { plugin: 'kit-a', marketplace: 'm' }, 'copilot-cli': { plugin: 'kit-b', marketplace: 'm' } };
    app.home = multiPlug;
    assert.equal(usedCells(libraryTable())[rowId('agents', 'plug-1')].text, 'Also in a plugin');
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('1 with no use seen in 30 days: plug-1 also comes with plugins.'), true);
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('Review'), false);

    reset();
    findById(libraryTable(), 'library-select').onclick();
    const selectCells = usedCells(libraryTable());
    for (const key of ['plug-1', 'plug-2']) {
      assert.deepEqual(selectCells[rowId('agents', key)], { text: 'no use seen', skip: false });
    }
    findById(libraryTable(), 'library-select').onclick();
    openKind('all');
    const allCells = usedCells(libraryTable());
    for (const key of ['plug-1', 'plug-2']) {
      assert.deepEqual(allCells[rowId('agents', key)], { text: 'no use seen', skip: false });
    }
  });

  await t.test('What’s counted disclosure opens as a 3-line list with Codex caveats merged, writes nothing, and closes when chip turns off', () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(readAt) });
    try {
      reset();
      findById(libraryTable(), 'unused-counted-toggle').onclick();
      const openedBand = findById(libraryTable(), 'unused-band');
      assert.equal(findById(openedBand, 'unused-counted-toggle').attrs['aria-expanded'], 'true');
      const counted = findById(openedBand, 'unused-counted');
      const lines = (counted.children ?? []).map((child: any) => textOf(child).replace(/\u00a0/g, ' '));
      const codexDay = new Date('2026-11-12T00:00:00.000Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      assert.deepEqual(lines, [
        `History read: Claude Code, 30 days or more; Codex, only since ${codexDay}.`,
        'Not seen from here: uses on another computer or in tools not read; Codex doesn’t always record skills or agents.',
        'Not counted: 1 skill under 30 days old; 1 skill with no use seen, not yet in Central Knot.',
      ]);
      assert.deepEqual(main.sent, []);
      // Turning the unused chip off resets the disclosure so re-enabling the chip starts closed.
      findById(libraryTable(), 'library-filter').onclick();
      findById(libraryTable(), 'chip-unused').onclick();
      findById(libraryTable(), 'library-filter').onclick();
      findById(libraryTable(), 'chip-unused').onclick();
      assert.equal(findById(libraryTable(), 'unused-counted'), undefined);
    } finally { mock.timers.reset(); }
  });

  await t.test('What’s counted keeps each tool’s caveat truthful (Copilot CLI, OpenCode, Codex) and marks other-computer use as not seen from here', () => {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'copilot-cli', 'opencode-cli'];
    reset({ managed: tools }, [
      { tool: 'claude-cli', sessions: 5, recent: 5, from: oldAt, tells: { skill: 'sure', mcp: 'sure', agent: 'sure' }, used: [] },
      { tool: 'codex-cli', sessions: 2, recent: 2, from: '2026-11-12T00:00:00.000Z', tells: { skill: 'seen', mcp: 'sure', agent: 'seen' }, used: [] },
      { tool: 'copilot-cli', sessions: 2, recent: 2, from: oldAt, tells: { skill: 'sure', mcp: 'seen' }, used: [] },
      { tool: 'opencode-cli', sessions: 2, recent: 2, from: oldAt, tells: { skill: 'sure', agent: 'sure' }, used: [] },
    ]);
    findById(libraryTable(), 'unused-counted-toggle').onclick();
    const lines = (findById(libraryTable(), 'unused-counted').children ?? []).map((child: any) => textOf(child).replace(/\u00a0/g, ' '));
    assert.equal(lines[1],
      'Not seen from here: uses on another computer or in tools not read; Codex doesn’t always record skills or agents; Copilot CLI doesn’t always record MCP servers and doesn’t record agents; OpenCode doesn’t record MCP servers.');
  });

  await t.test('unread managed tool history is cued on the band line; no sessions, partial, late start and unread unmanaged tools add nothing', () => {
    const claude = { tool: 'claude-cli' as const, sessions: 5, recent: 5, from: oldAt, tells: { skill: 'sure' as const, mcp: 'sure' as const, agent: 'sure' as const }, used: [] };
    const codexBase = { tool: 'codex-cli' as const, tells: { skill: 'seen' as const, mcp: 'sure' as const, agent: 'seen' as const }, used: [] };

    reset({}, [claude, { ...codexBase, sessions: 0, recent: 0, unread: true }]);
    const unreadBand = findById(libraryTable(), 'unused-band');
    assert.ok(textOf(unreadBand).includes('Use in Codex not counted.'), textOf(unreadBand));
    findById(unreadBand, 'unused-counted-toggle').onclick();
    const unreadLine1 = textOf(findById(libraryTable(), 'unused-counted').children[0]).replace(/\u00a0/g, ' ');
    assert.ok(unreadLine1.includes('Codex, not read'), unreadLine1);

    reset({ managed: ['claude-cli', 'copilot-cli', 'codex-cli'] }, [
      claude,
      { tool: 'copilot-cli' as const, sessions: 0, recent: 0, tells: { skill: 'sure' as const, mcp: 'seen' as const }, used: [], unread: true },
      { ...codexBase, sessions: 0, recent: 0, unread: true },
    ]);
    assert.ok(textOf(findById(libraryTable(), 'unused-band')).includes('Use in Copilot CLI and Codex not counted.'));

    reset({}, [claude, { ...codexBase, sessions: 0, recent: 0 }]);
    const noneBand = findById(libraryTable(), 'unused-band');
    assert.equal(textOf(noneBand).includes('not counted'), false, textOf(noneBand));
    findById(noneBand, 'unused-counted-toggle').onclick();
    const noneLine1 = textOf(findById(libraryTable(), 'unused-counted').children[0]).replace(/\u00a0/g, ' ');
    assert.ok(noneLine1.includes('Codex, no sessions found'), noneLine1);

    reset({}, [claude, { ...codexBase, sessions: 2, recent: 2, from: '2026-11-12T00:00:00.000Z', skipped: 1 }]);
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('not counted'), false);

    reset({ managed: ['claude-cli', 'codex-cli'] }, [
      claude,
      { ...codexBase, sessions: 2, recent: 2, from: '2026-11-12T00:00:00.000Z' },
      { tool: 'copilot-cli' as const, sessions: 0, recent: 0, tells: { skill: 'sure' as const, mcp: 'seen' as const }, used: [], unread: true },
    ]);
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('not counted'), false);
  });

  await t.test('Turn 6 off everywhere result names both ended profiles; refused click names none', async sub => {
    reset();
    let nextView = makeHome({});
    sub.mock.method(api, 'refresh', async () => nextView);
    findById(libraryTable(), 'turn-unused-off').onclick();
    await settled();
    await main.pass({ stopped: 'The skills record is damaged.', results: [], writes: 0, reloads: [] });
    assert.doesNotMatch(app.outcome?.text ?? '', /stopped being the profile/);

    nextView = makeHome({ skillsOn: [] });
    findById(libraryTable(), 'turn-unused-off').onclick();
    await settled();
    await main.pass({
      results: ['old-1', 'old-2', 'old-3', 'old-4', 'old-5', 'old-6'].map(item => ({ item, harness: 'claude-cli' as const, outcome: 'removed' as const, message: '' })),
      writes: 6, reloads: [], made: ['off-skills-all'],
    });
    assert.match(app.outcome?.text ?? '', /Everyday and Focus stopped being the profiles in use\.$/);
  });

  await t.test('emptied kind offers Show Agents and lands on all-plugin band without skipping words (1, 2, 3+); singular and two-kind forms work', () => {
    reset({ skillsOn: [], agentsOn: ['plug-1', 'plug-2'] }, undefined, 'skills', 'unused');
    const emptyOne = findById(libraryTable(), 'unused-band');
    assert.ok(emptyOne, 'emptied kind band should render');
    assert.equal(textOf(emptyOne), 'No unused skills left. 2 agents have no use seen in 30 days.Show allShow Agents');
    assert.equal(findById(emptyOne, 'unused-counted-toggle'), undefined);
    assert.equal(findById(emptyOne, 'turn-unused-off'), undefined);
    const showOther = findById(emptyOne, 'unused-show-other');
    assert.equal(textOf(showOther), 'Show Agents');
    showOther.onclick();
    assert.equal(app.libraryKind, 'agents');
    const agentsTree = libraryTable();
    assert.equal(findById(agentsTree, 'library-filter').className.split(/\s+/).includes('filter-on'), true);
    findById(agentsTree, 'library-filter').onclick();
    assert.equal(findById(libraryTable(), 'chip-unused').attrs['aria-pressed'], 'true');
    const allPluginBand = findById(agentsTree, 'unused-band');
    assert.equal(findById(allPluginBand, 'turn-unused-off'), undefined);
    assert.equal(textOf(allPluginBand).includes('2 with no use seen in 30 days.'), true, textOf(allPluginBand));
    assert.equal(textOf(allPluginBand).includes('Review'), false, textOf(allPluginBand));
    const agentCells = usedCells(agentsTree);
    assert.deepEqual([agentCells[rowId('agents', 'plug-1')].text, agentCells[rowId('agents', 'plug-1')].btn, agentCells[rowId('agents', 'plug-1')].skip], ['Also in team-kit', 'Open row', true]);
    assert.deepEqual([agentCells[rowId('agents', 'plug-2')].text, agentCells[rowId('agents', 'plug-2')].btn, agentCells[rowId('agents', 'plug-2')].skip], ['Also in team-kit', 'Open row', true]);
    assert.deepEqual(main.sent, []);

    reset({ skillsOn: [], agentsOn: ['plug-1'] }, undefined, 'agents', 'unused');
    const onePluginTree = libraryTable();
    assert.equal(textOf(findById(onePluginTree, 'unused-band')).includes('1 with no use seen in 30 days: plug-1 also comes with team-kit.'), true);
    assert.equal(textOf(findById(onePluginTree, 'unused-band')).includes('so it was left'), false, 'before bulk turn-off, omits "so it was left"');
    assert.equal(textOf(findById(onePluginTree, 'unused-band')).includes('Review'), false);
    // Right after bulk Turn off, the single left-behind plugin item says "<name> also comes with <plugin>, so it was left." without "Review it on its row."; an unrelated unusedLeft leaves it plain.
    app.outcome = { page: 'library', text: 'Turned off 6 skills.', band: true, unusedLeft: [{ kind: 'skills', key: 'other' }] } as any;
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('so it was left'), false, 'unrelated unusedLeft does not claim this item was left');
    app.outcome = { page: 'library', text: 'Turned off 6 skills with no use seen in the last 30 days: old-1, old-2, old-3 and 3 more.', band: true, unusedLeft: [{ kind: 'agents', key: 'plug-1' }] } as any;
    const afterBulkBand = textOf(findById(libraryTable(), 'unused-band'));
    assert.equal(afterBulkBand.includes('1 with no use seen in 30 days: plug-1 also comes with team-kit, so it was left.'), true, afterBulkBand);
    assert.equal(afterBulkBand.includes('Review'), false, afterBulkBand);
    app.outcome = undefined;
    const oneCell = usedCells(onePluginTree)[rowId('agents', 'plug-1')];
    assert.deepEqual([oneCell.text, oneCell.btn, oneCell.skip], ['Also in team-kit', 'Open row', true]);

    reset({ skillsOn: [], extraAgents: ['plug-3'], agentsOn: ['plug-1', 'plug-2', 'plug-3'] }, undefined, 'agents', 'unused');
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('3 with no use seen in 30 days.'), true);
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('Review'), false);
    app.outcome = { page: 'library', text: 'Turned off 6 skills.', band: true, unusedLeft: [{ kind: 'agents', key: 'plug-1' }] } as any;
    assert.equal(textOf(findById(libraryTable(), 'unused-band')).includes('3 with no use seen in 30 days: plugin-related items were left.'), true);
    app.outcome = undefined;

    reset({ skillsOn: [], agentsOn: ['plug-1'] }, undefined, 'skills', 'unused');
    assert.equal(textOf(findById(libraryTable(), 'unused-band')), 'No unused skills left. 1 agent has no use seen in 30 days.Show allShow Agents');

    reset({ skillsOn: [], agentsOn: ['plug-1', 'plug-2'], mcpOn: ['quiet-srv'] }, undefined, 'skills', 'unused');
    const emptyTwo = findById(libraryTable(), 'unused-band');
    assert.equal(textOf(emptyTwo), 'No unused skills left. 1 MCP server and 2 agents have no use seen in 30 days.Show allSee 3 in All kinds');
    findById(emptyTwo, 'unused-show-other').onclick();
    assert.equal(app.libraryKind, 'all');
    findById(libraryTable(), 'library-filter').onclick();
    assert.equal(findById(libraryTable(), 'chip-unused').attrs['aria-pressed'], 'true');
  });

  await t.test('Find miss omits the unused band; From miss keeps both clears without Show other', async sub => {
    reset({ skillsOn: [], agentsOn: ['plug-1', 'plug-2'], mcpOn: ['quiet-srv'] }, undefined, 'skills', 'unused');
    findById(libraryTable(), 'library-filter').onclick();
    findById(libraryTable(), 'item-from').onchange({ target: { value: 'yours' } });
    const fromMiss = libraryTable();
    assert.equal(findById(fromMiss, 'from-band'), undefined);
    const emptyCombined = findById(fromMiss, 'unused-band');
    assert.ok(emptyCombined && findById(emptyCombined, 'from-clear') && findById(emptyCombined, 'unused-clear'), 'empty combined band keeps both From anywhere and Include used');
    assert.equal(findById(emptyCombined, 'unused-show-other'), undefined, 'From miss does not offer Show other');
    assert.equal(findById(emptyCombined, 'turn-unused-off'), undefined, 'From miss does not offer Turn off');
    reset({ skillsOn: [], agentsOn: ['plug-1', 'plug-2'], mcpOn: ['quiet-srv'] }, undefined, 'skills', 'unused');
    const prevSearch = (api as Record<string, unknown>).search;
    sub.after(() => {
      if (prevSearch === undefined) delete (api as Record<string, unknown>).search;
      else (api as Record<string, unknown>).search = prevSearch;
    });
    (api as Record<string, unknown>).search = async () => ({ ready: true, home: '/unused-band-test-home', rows: [] });
    findById(libraryTable(), 'find').oninput({ target: { value: 'zzz' } });
    await settled();
    assert.equal(findById(libraryTable(), 'unused-band'), undefined);
  });
});

// ---------- Step UX-6D: plugin acts say when a profile stops being in use ----------

test('profileUseLine gives the line when all profiles before stop being in use, and falls back to busy’s actBefore when before is omitted', async t => {
  const { viewWith } = pluginProfileWorld(t);
  const work = app.home!.profiles.profiles[0]!;
  const before = profilesBefore();
  assert.deepEqual([before?.profiles.map(profile => profile.name), before?.named], [['Work'], true]);
  assert.equal(profileUseLine(before, viewWith(false)), 'Work stopped being the profile in use.');
  assert.equal(profileUseLine(before, viewWith(true)), undefined);
  assert.equal(profileUseLine(before, viewWith(false, '/other-home')), undefined);
  assert.equal(profileUseLine({ home: '/home', profiles: [], named: false, known: ['p-work'] }, viewWith(false)), undefined);
  // Outside busy (actBefore unset), omitted/undefined before gives undefined; inside busy, it defaults to busy's actBefore.
  assert.equal(profileUseLine(undefined, viewWith(false)), undefined);
  let insideBusy: string | undefined;
  await busy('Working…', async () => { insideBusy = profileUseLine(undefined, viewWith(false)); });
  assert.equal(insideBusy, 'Work stopped being the profile in use.');
  assert.equal(profileUseLine(before, undefined), undefined);
  const focus = { id: 'p-focus', name: 'Focus', items: ['skill:notes'], switchesPluginItems: true };
  assert.equal(profileUseLine({ home: '/home', profiles: [work, focus], named: true, known: ['p-work', 'p-focus'] }, viewWith(false)), 'Work and Focus stopped being the profiles in use.');
  const bothHome = viewWith(true);
  bothHome.profiles.profiles = [work, focus];
  assert.equal(profileUseLine({ home: '/home', profiles: [work, focus], named: true, known: ['p-work', 'p-focus'] }, bothHome), undefined);
});

test('profileUseLine says when an act brings profiles into use where the status bar said No profile, and nothing where it named one before', async t => {
  const { viewWith } = pluginProfileWorld(t, { inUseBefore: false });
  const before = profilesBefore();
  assert.deepEqual([before?.profiles, before?.named], [[], false], 'No profile before the act: none in use, none named changed');
  assert.equal(profileUseLine(before, viewWith(true)), 'Your tools now match Work.');
  assert.equal(profileUseLine(before, viewWith(false)), undefined, 'still none in use: nothing to say');
  assert.equal(profileUseLine(before, viewWith(true, '/other-home')), undefined, 'another home');
  assert.equal(profileUseLine({ ...before!, named: true }, viewWith(true)), undefined, 'Work · changed before and Work after: the status bar named it already');
  // Work and Focus, both known to the page and out of use before, both in use after.
  const focus = { id: 'p-focus', name: 'Focus', items: ['skill:notes'], switchesPluginItems: true };
  const withFocus = (on: boolean) => { const home = viewWith(on); home.profiles.profiles = [...home.profiles.profiles, focus]; return home; };
  app.home = withFocus(false);
  assert.equal(profileUseLine(profilesBefore(), withFocus(true)), 'Your tools now match Work and Focus.');
});

test('profileUseLine credits an act only with profiles the page knew when it started: one made outside the page (read in after the act) is not said to have come into use', async t => {
  const { viewWith } = pluginProfileWorld(t, { inUseBefore: false });
  // Work saved outside the page (by hand, another window): the page knew no profile when the act started, and reads Work, in use, after it.
  const unknown = viewWith(false);
  unknown.profiles = { profiles: [], plugins: [] };
  app.home = unknown;
  assert.equal(profileUseLine(profilesBefore(), viewWith(true)), undefined, 'the act did not bring Work into use; the read after it only found it');
  // Work known and out of use before; Work and Focus (new to the page) in use after: only Work is said.
  app.home = viewWith(false);
  const both = viewWith(true);
  both.profiles.profiles = [...both.profiles.profiles, { id: 'p-focus', name: 'Focus', items: ['skill:notes'], switchesPluginItems: true }];
  assert.equal(profileUseLine(profilesBefore(), both), 'Your tools now match Work.');
});

test('A result’s second line (matrix.ts profileSpan) splits each sentence words.ts builds: the names give way, the other words stay whole', () => {
  const parts = (line: string) => { const span = profileSpan(line); return ['band-profile-lead', 'band-profile-name', 'band-profile-rest'].map(look => textOf(byClass(span, look))); };
  assert.deepEqual(parts(profileCameIntoUse(['Work', 'Focus'])), ['Your tools now match ', 'Work and Focus', '.']);
  assert.deepEqual(parts(profileLeftUse(['Work'])), ['', 'Work', ' stopped being the profile in use.']);
  assert.equal(profileSpan(changedName('Work')), null, '`Work · changed` is the status bar’s to say: no second line for it');
});

test('Library plugin line (sayResult): a click that brings Work into use from No profile says so on its line and aloud', async t => {
  const { viewWith } = pluginProfileWorld(t, { inUseBefore: false });
  app.page = 'library';
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => {
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  });
  t.mock.method(api, 'refresh', async () => viewWith(true));
  const turnedOff: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
  };
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, act: 'keep-out' as const, item: { kind: 'skill' as const, name: 'lint' }, page: 'library' as const };
  t.mock.method(document, 'querySelector', () => lineDrawn());
  turnFromLine(aim);
  await settled();
  await main.answer(turnedOff);
  await settled();
  assert.equal((resultOn('claude-cli', { kind: 'skill', name: 'lint' }, aim) as { profileLine?: string } | undefined)?.profileLine, 'Your tools now match Work.');
  assert.match(app.said.text, /Your tools now match Work\.$/);
});

function pluginProfileWorld(t: TestContext, { profileName = 'Work', inUseBefore = true }: { profileName?: string; inUseBefore?: boolean } = {}) {
  start();
  const base = homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  void base;
  const viewWith = (on: boolean, homePath = '/home'): HomeView => {
    const home = structuredClone(app.home!);
    home.home = homePath;
    home.skills.library.notes!.on = on;
    home.profiles = { profiles: [{ id: 'p-work', name: profileName, items: ['skill:notes'], switchesPluginItems: true }], plugins: [] };
    return home;
  };
  app.home = viewWith(inUseBefore);
  app.page = 'plugins';
  return { viewWith };
}

test('Plugin switch / box (runEnded): 1-click ending Work shows profileLine on #plugins-result and speaks it; 2-click restoring Work says nothing; failed click says nothing', async t => {
  const { viewWith } = pluginProfileWorld(t);
  let nextHome = viewWith(false);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return nextHome; });

  // Single click ending Work.
  const turnedOff: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
  };
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff);
  await settled();
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);
  const shown = pluginsResult();
  assert.ok(shown.some(node => findById(node, 'plugins-result')), 'pluginsResult draws #plugins-result');
  assert.ok(shown.some(node => textOf(node).includes('Work stopped being the profile in use.')), `pluginsResult draws profileLine: ${shown.map(textOf).join(' | ')}`);

  // Second click in the same run brings Work back into use: run's end says no profile sentence.
  nextHome = viewWith(true);
  const turnedOn: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on', report: { tool: 'claude-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['claude-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off' }],
  };
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  await settled();
  await main.answer(turnedOn);
  await settled();
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, undefined);
  assert.doesNotMatch(app.said.text, /stopped being the profile/);

  // New run: failed single click says no profile sentence even if refreshed home matches no profile.
  closeRun();
  app.home = viewWith(true);
  nextHome = viewWith(false);
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(refused('alpha'));
  await settled();
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, undefined);
  assert.doesNotMatch(app.said.text, /stopped being the profile/);
});

test('Plugin act (applyPluginOps, usePlugins, undoTurn): plain Undo and Update draw #plugins-result with profileLine and speak it; whole refusal says nothing', async t => {
  const { viewWith } = pluginProfileWorld(t);
  let nextHome = viewWith(false);
  t.mock.method(api, 'refresh', async () => nextHome);

  // Skill switch ending Work (applyPluginOps).
  await applyPluginOps([{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', skill: 'triage', action: 'skill-off' }]);
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);

  // Plain Undo (undoTurn, no Undo button left) ending Work still draws #plugins-result with profileLine.
  app.home = viewWith(true);
  nextHome = viewWith(false);
  market.lastRun = {
    done: [], undo: false, home: '/home',
    turn: { source: '/market', plugin: 'alpha', before: null, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off' }] },
  };
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Off again.', runs: [] } }],
  }));
  undoLast();
  await settled();
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);
  const undoShown = pluginsResult();
  assert.ok(undoShown.some(node => findById(node, 'plugins-result')), 'plain Undo with profileLine draws #plugins-result');
  assert.equal(undoShown.some(node => !!byClass(node, 'band-profile')), false, 'no .band-profile on Row 2');
  assert.ok(textOf(findById(undoShown[0], 'plugins-result')).includes('Work stopped being the profile in use.'), `departure wording stays in result: ${undoShown.map(textOf).join(' | ')}`);
  // `Work · changed` is drawn neither on the folded header nor under Show all: the status bar names it (the run keeps it, spoken).
  (market.lastRun as { profileLine?: string }).profileLine = 'Work · changed';
  const changedFolded = pluginsResult();
  assert.equal(changedFolded.some(node => !!byClass(node, 'band-profile')), false);
  assert.equal(textOf(findById(changedFolded[0], 'plugins-result')).includes('Work · changed'), false);
  app.shownWhole = market.lastRun;
  const wholeShown = pluginsResult();
  assert.equal(wholeShown.length, 1);
  assert.equal(textOf(findById(wholeShown[0], 'plugins-result')).includes('Work · changed'), false);
  app.shownWhole = undefined;
  // On Instruction hooks a run is said in a band (runBand): its profile sentence is drawn there, `Work · changed` is not.
  app.page = 'hooks';
  const turnedOff = [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, action: 'plugin-off' as const, report: { tool: 'claude-cli' as HarnessId, outcome: 'plugin-off' as const, changed: true, message: 'Turned off.', runs: [] } }];
  market.lastRun = { done: turnedOff, undo: false, home: '/home', profileLine: 'Work · changed' } as never;
  const hooksBand = () => textOf(byClass(runBand(), 'band-text'));
  assert.deepEqual([hooksBand().startsWith('alpha'), hooksBand().includes('· changed')], [true, false], `a run’s band on Instruction hooks: ${hooksBand()}`);
  (market.lastRun as { profileLine?: string }).profileLine = 'Work stopped being the profile in use.';
  assert.ok(hooksBand().endsWith('Work stopped being the profile in use.'), hooksBand());
  market.lastRun = undefined;
  app.page = 'plugins';

  // Update (no Undo) ending Work draws #plugins-result with profileLine.
  app.home = viewWith(true);
  nextHome = viewWith(false);
  (api as Record<string, unknown>).updatePlugin = async () => ({ reports: [{ tool: 'claude-cli', outcome: 'updated', changed: true, version: '2.0.0', message: 'Updated.', runs: [] }] });
  t.after(() => { delete (api as Record<string, unknown>).updatePlugin; });
  await applyPluginOps([{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'update' }]);
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);
  assert.ok(pluginsResult().some(node => findById(node, 'plugins-result')), 'Update ending profile draws #plugins-result');

  // Use the plugin's ending Work sets profileLine; stopped whole sets none.
  app.home = viewWith(true);
  nextHome = viewWith(false);
  (api as Record<string, unknown>).takePluginItem = async () => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: 'Put in Pi.', runs: [] } }],
    before: null, back: [],
  });
  t.after(() => { delete (api as Record<string, unknown>).takePluginItem; });
  await usePlugins(entry, 'alpha', 'pi-cli', { kind: 'skill', key: 'notes' });
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);

  app.home = viewWith(true);
  nextHome = viewWith(false);
  (api as Record<string, unknown>).takePluginItem = async () => ({ stopped: 'Stopped.', done: [] });
  await usePlugins(entry, 'alpha', 'pi-cli', { kind: 'skill', key: 'notes' });
  assert.equal((market.lastRun as { profileLine?: string } | undefined)?.profileLine, undefined);
  assert.doesNotMatch(app.said.text, /stopped being the profile/);
});

test('Library plugin line (sayResult): carries profileLine on LineResult when line is on screen and passes before to tell when in header', async t => {
  const { viewWith } = pluginProfileWorld(t);
  app.page = 'library';
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => {
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  });
  let nextHome = viewWith(false);
  t.mock.method(api, 'refresh', async () => nextHome);
  const installedAlpha: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'install', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['copilot-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'remove' }],
  };
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'agent' as const, name: 'lead' }, page: 'library' as const };

  // Line on screen: LineResult carries profileLine; the result and its profile line are spoken, and the status bar shows nothing new: the line shows it.
  t.mock.method(document, 'querySelector', () => lineDrawn());
  turnFromLine(aim);
  await settled();
  await main.answer(installedAlpha);
  await settled();
  const onLine = resultOn('copilot-cli', { kind: 'agent', name: 'lead' }, aim) as { profileLine?: string } | undefined;
  assert.equal(onLine?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /^alpha: installed in Copilot CLI\..* Work stopped being the profile in use\.$/);
  assert.deepEqual([app.said.quiet, visibleInBar()], [true, ''], 'drawn on its line, it is heard, and not shown again in the status bar');

  // Line off screen (header path): tell receives before, sets app.outcome.profileLine, and resultOn stays hidden while header shows it.
  app.home = viewWith(true);
  nextHome = viewWith(false);
  t.mock.method(document, 'querySelector', () => null);
  turnFromLine(aim);
  await settled();
  await main.answer(installedAlpha);
  await settled();
  assert.equal(app.outcome?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.outcome?.text ?? '', /Work stopped being the profile in use\.$/);
  assert.equal(resultOn('copilot-cli', { kind: 'agent', name: 'lead' }, aim), undefined);

  // Turn the plugin on (let-in) and line Undo ending Work also carry profileLine; failed line act carries none.
  app.home = viewWith(true);
  nextHome = viewWith(false);
  t.mock.method(document, 'querySelector', () => lineDrawn());
  const letInAim = { ...aim, act: 'let-in' as const, tool: 'codex-cli' as HarnessId, item: { kind: 'skill' as const, name: 'triage' } };
  const turnedOn: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on', report: { tool: 'codex-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['codex-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off' }],
  };
  turnFromLine(letInAim);
  await settled();
  await main.answer(turnedOn);
  await settled();
  const letInRes = resultOn('codex-cli', { kind: 'skill', name: 'triage' }, letInAim);
  assert.equal(letInRes?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);

  app.home = viewWith(true);
  nextHome = viewWith(false);
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'plugin-off', changed: true, message: 'Off again.', runs: [] } }],
  }));
  letInRes!.undo!();
  await settled();
  assert.equal(resultOn('codex-cli', { kind: 'skill', name: 'triage' }, letInAim)?.profileLine, 'Work stopped being the profile in use.');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);

  app.home = viewWith(true);
  nextHome = viewWith(false);
  turnFromLine(letInAim);
  await settled();
  await main.answer({ stopped: 'Refused.', done: [] });
  await settled();
  assert.equal(resultOn('codex-cli', { kind: 'skill', name: 'triage' }, letInAim)?.profileLine, undefined);
  assert.doesNotMatch(app.said.text, /stopped being the profile/);
});

test('Library plugin line (sayResult): a line scrolled out of sight while its act ran gets its result in the header with its Undo; a line in sight keeps it, heard but not shown again in the status bar', async t => {
  const { viewWith } = pluginProfileWorld(t);
  app.page = 'library';
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => {
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  });
  t.mock.method(api, 'refresh', async () => viewWith(true));
  const installed: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'install', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['copilot-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'remove' }],
  };
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'agent' as const, name: 'lead' }, page: 'library' as const };
  let drawnAt = 100;
  t.mock.method(document, 'querySelector', () => lineDrawn(drawnAt));
  /** Presses the line with its result drawn `top` px down a list from 0 to 500 px as the act ends: where the result is then. */
  const landsAt = async (top: number) => {
    app.outcome = undefined;
    drawnAt = top;
    turnFromLine(aim);
    await settled();
    await main.answer(installed);
    await settled();
    const told = app.outcome as { text: string; act?: { label: string } } | undefined;
    return { header: !!told?.text.startsWith('alpha: installed in Copilot CLI') && told.act?.label === 'Undo', line: !!resultOn('copilot-cli', { kind: 'agent', name: 'lead' }, aim), quiet: app.said.quiet };
  };
  assert.deepEqual(await landsAt(-80), { header: true, line: false, quiet: true }, 'scrolled above the list’s top: told in the header, with its Undo');
  assert.deepEqual(await landsAt(600), { header: true, line: false, quiet: true }, 'below its bottom');
  assert.deepEqual(await landsAt(490), { header: true, line: false, quiet: true }, 'cut by its bottom edge');
  assert.deepEqual(await landsAt(480), { header: false, line: true, quiet: true }, 'wholly in sight, at the edge: on its line, and not shown again in the status bar');
  assert.deepEqual(await landsAt(100), { header: false, line: true, quiet: true });
});

/** A plugin line's world for sayResult (the Library, or Claude Code's Skills tab): CSS.escape, the page, and an install of `plugin` into Copilot CLI that main answers. */
function pluginLineWorld(t: TestContext, page: 'library' | 'harnesses' = 'library') {
  const world = pluginProfileWorld(t);
  Object.assign(app, { page, harness: 'claude-cli', harnessTab: 'skills' });
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => {
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  });
  const installed = (plugin: string): PluginTurnResult => ({
    done: [{ source: '/market', marketName: 'team', plugin, tool: 'copilot-cli', action: 'install', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    before: { id: `e-${plugin}`, source: '/market', marketName: 'team', plugin, on: true, except: ['copilot-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin, tool: 'copilot-cli', action: 'remove' }],
  });
  const aim = (plugin: string) => ({ home: '/home', source: '/market', marketName: 'team', plugin, tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'agent' as const, name: `${plugin}-lead` }, page });
  const onLine = (plugin: string) => !!resultOn('copilot-cli', { kind: 'agent', name: `${plugin}-lead` }, aim(plugin));
  const told = () => app.outcome as { text: string; act?: { label: string } } | undefined;
  return { ...world, installed, aim, onLine, told };
}

test('Library plugin line (sayResult): the result is measured with the profile sentence drawn under it, so a sentence cut by the list’s bottom edge sends both to the header', async t => {
  const { viewWith, installed, aim, onLine, told } = pluginLineWorld(t);
  let drawnAt = 100;
  t.mock.method(document, 'querySelector', () => lineDrawn(drawnAt, 20));
  t.mock.method(api, 'refresh', async () => viewWith(false));
  const landsAt = async (top: number) => {
    app.home = viewWith(true);
    app.outcome = undefined;
    drawnAt = top;
    turnFromLine(aim('alpha'));
    await settled();
    await main.answer(installed('alpha'));
    await settled();
    return { header: !!told()?.text.endsWith('Work stopped being the profile in use.'), line: onLine('alpha') };
  };
  assert.deepEqual(await landsAt(470), { header: true, line: false }, 'its line in sight, the sentence under it past the bottom edge (470 to 510 of 500)');
  assert.deepEqual(await landsAt(460), { header: false, line: true }, 'both in sight (460 to 500)');
});

test('Library plugin line (sayResult): a Put only whose follow-up moved the row is placed by what the page’s scroll to it found (matrix.ts revealHandoff); one that gave up, or never ran because the read after it failed, is measured as any result is', async t => {
  const { viewWith, installed, aim, onLine, told } = pluginLineWorld(t);
  // Drawn below the list as the act ends: only the page's own scroll to the moved row can bring it into view.
  t.mock.method(document, 'querySelector', () => lineDrawn(600));
  let unreadable = false;
  t.mock.method(api, 'refresh', async () => { if (unreadable) throw new Error('unreadable'); return viewWith(true); });
  /** `scrolled`: what the page's scroll to the moved row found (wholly in view, or still cut); undefined: the follow-up didn't move it. */
  const landsWith = async (scrolled: boolean | undefined, readFails = false) => {
    app.outcome = undefined;
    let ran = false;
    unreadable = readFails;
    turnFromLine(aim('alpha'), { handoff: () => { ran = true; return scrolled === undefined ? undefined : { reveal: () => Promise.resolve(scrolled) }; } });
    await settled();
    await main.answer(installed('alpha'));
    await settled();
    return { ran, header: !!told()?.text.startsWith('alpha: installed in Copilot CLI'), line: onLine('alpha') };
  };
  assert.deepEqual(await landsWith(true), { ran: true, header: false, line: true }, 'moved, and wholly in view after the page’s scroll: on its line');
  assert.deepEqual(await landsWith(false), { ran: true, header: true, line: false }, 'moved, but still cut after the scroll (taller than the list): in the header');
  assert.deepEqual(await landsWith(undefined), { ran: true, header: true, line: false }, 'the follow-up gave up (the view changed): measured, below the list, so in the header');
  assert.deepEqual(await landsWith(true, true), { ran: false, header: true, line: false }, 'the read after it failed, so nothing moved the row: measured');
});

test('Library plugin line (sayResult): a result drawn on its line retires an older result in that page’s header; one that was another line’s result goes back to its own line with its Undo, and another page’s stays', async t => {
  const { viewWith, installed, aim, onLine, told } = pluginLineWorld(t);
  t.mock.method(api, 'refresh', async () => viewWith(true));
  let drawnAt = 600;
  t.mock.method(document, 'querySelector', () => lineDrawn(drawnAt));
  // alpha lands with its line out of sight: the header holds it.
  turnFromLine(aim('alpha'));
  await settled();
  await main.answer(installed('alpha'));
  await settled();
  assert.deepEqual([!!told()?.text.startsWith('alpha: installed'), onLine('alpha')], [true, false]);
  // beta lands on its line, in sight: alpha's goes from the header back to its own line, its Undo with it.
  drawnAt = 100;
  turnFromLine(aim('beta'));
  await settled();
  await main.answer(installed('beta'));
  await settled();
  assert.deepEqual([told(), onLine('alpha'), onLine('beta'), !!resultOn('copilot-cli', { kind: 'agent', name: 'alpha-lead' }, aim('alpha'))?.undo], [undefined, true, true, true]);
  // An Undo's confirmation in this page's header goes too; a result on another page stays where it is.
  app.outcome = { page: 'library', text: 'Undone: lint-kit’s items are out of Antigravity again.', band: true };
  turnFromLine(aim('gamma'));
  await settled();
  await main.answer(installed('gamma'));
  await settled();
  assert.equal(told(), undefined);
  const elsewhere = { page: 'history' as const, text: 'notes: turned on.', band: true };
  app.outcome = elsewhere;
  turnFromLine(aim('delta'));
  await settled();
  await main.answer(installed('delta'));
  await settled();
  assert.equal(app.outcome, elsewhere);
  // A catalog install's result from Find, whose Undo lives on it alone, stays with its Undo.
  const catalog = { page: 'library' as const, text: 'audit-kit: installed in Claude Code.', band: true, plugins: ['audit-kit@/market'], act: { label: 'Undo', id: 'outcome-undo', run: () => {} } };
  app.outcome = catalog;
  turnFromLine(aim('epsilon'));
  await settled();
  await main.answer(installed('epsilon'));
  await settled();
  assert.deepEqual([app.outcome === catalog, onLine('epsilon')], [true, true], 'the catalog result and its Undo stay; the newer result is on its line');
});

test('Claude Code’s tab (sayResult): an older confirmation the header draws there, though it names no tool or tab, is retired by a newer result on its line, by the header’s own rule (app.ts outcomeOnPage)', async t => {
  const { viewWith, installed, aim, onLine, told } = pluginLineWorld(t, 'harnesses');
  t.mock.method(api, 'refresh', async () => viewWith(true));
  t.mock.method(document, 'querySelector', () => lineDrawn(100));
  app.outcome = { page: 'harnesses', text: 'Undone: notes is as before.', band: true };
  turnFromLine(aim('alpha'));
  await settled();
  await main.answer(installed('alpha'));
  await settled();
  assert.deepEqual([told(), onLine('alpha')], [undefined, true]);
});

test('Turn the plugin on pressed on Profiles (profilespage.ts turnOnControl), where no line is drawn: its result and Undo are told on Profiles, and so is that Undo’s', async t => {
  const { viewWith } = pluginProfileWorld(t);
  app.page = 'profiles';
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => { (globalThis as Record<string, unknown>).CSS = prevCss; });
  app.home = viewWith(true);
  t.mock.method(api, 'refresh', async () => viewWith(true));
  t.mock.method(document, 'querySelector', () => null);
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'plugin-off', changed: true, message: 'Off again.', runs: [] } }],
  }));
  turnFromLine({ home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', act: 'let-in', item: { kind: 'skill', name: 'triage' } });
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on', report: { tool: 'codex-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['codex-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off' }],
  });
  await settled();
  assert.deepEqual([app.outcome?.page, app.outcome?.act?.label, app.outcome?.plugins], ['profiles', 'Undo', ['alpha@/market']]);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.page, app.outcome?.text], ['profiles', 'Undone: alpha off again in Codex.']);
});

test('Turn the plugin on pressed from the status-bar menu on Overview, Plugins, Library Files, History, Settings, MCP sign-in, or Sessions reports result with visible Undo on that page and feeds stillOnFromProfiles via explicit flag', async t => {
  const { viewWith } = pluginProfileWorld(t);
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { overviewPage } = await import('../src/overview.ts');
  const { listResult } = await import('../src/matrix.ts');
  const { historyPage } = await import('../src/historypage.ts');
  const { settingsPage } = await import('../src/settingspage.ts');
  const { mcpSigninPage } = await import('../src/mcpsigninpage.ts');
  const { sessionsPage } = await import('../src/sessionspage.ts');
  const { stillOnFromProfiles } = await import('../src/pluginstate.ts');
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  const prevView = app.libraryView, prevItem = app.item, prevHistory = { ...app.history };
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => { (globalThis as Record<string, unknown>).CSS = prevCss; app.libraryView = prevView; app.item = prevItem; Object.assign(app.history, prevHistory); });
  t.mock.method(document, 'querySelector', () => null);
  const homeWithPlugin = (): HomeView => {
    const base = viewWith(true);
    return {
      ...base,
      syncOn: true,
      snapshots: [],
      sync: { ...base.sync, present: ['claude-cli', 'codex-cli'], leftOut: [], arrived: [], writes: {}, takenIn: [] },
      pluginItems: [{ tool: 'codex-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'triage', description: '' }] }],
    } as unknown as HomeView;
  };
  t.mock.method(api, 'refresh', async () => homeWithPlugin());
  for (const page of ['overview', 'plugins', 'library', 'history', 'settings', 'mcpsignin', 'sessions'] as const) {
    app.page = page;
    app.libraryView = page === 'library' ? 'files' : 'list';
    app.item = page === 'library' ? 'notes' : undefined;
    app.home = homeWithPlugin();
    if (page === 'history') { app.history.state = 'ready'; app.history.data = [{ id: 'ev1', at: '2026-11-27T10:00:00.000Z', key: 'notes', item: 'notes', kind: 'on', losers: [], orderProved: true }]; }
    turnFromLine({ home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', act: 'let-in', item: { kind: 'skill', name: 'triage' }, fromProfile: true });
    await settled();
    await main.answer({
      done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on', report: { tool: 'codex-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
      before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['codex-cli'] },
      back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off' }],
    });
    await settled();
    assert.equal(app.outcome?.page, page, `${page}: outcome targets current page`);
    assert.match(stillOnFromProfiles(), /alpha stays on in Codex\./, `${page}: stillOnFromProfiles honors explicit fromProfile flag`);
    if (page === 'overview') assert.ok(findById(overviewPage(), 'outcome-undo'), 'Overview draws visible Undo button');
    else if (page === 'plugins') assert.ok(pluginsResult().some(node => !!findById(node, 'outcome-undo')), 'Plugins header draws visible Undo button for menu recovery');
    else if (page === 'library') assert.ok(listResult().some(node => !!findById(node, 'outcome-undo')), 'Library Files header draws visible Undo button for menu recovery');
    else if (page === 'history') assert.ok(findById(historyPage(), 'outcome-undo'), 'History draws visible Undo button');
    else if (page === 'settings') assert.ok(findById(settingsPage(), 'outcome-undo'), 'Settings draws visible Undo button');
    else if (page === 'mcpsignin') assert.ok(findById(mcpSigninPage(), 'outcome-undo'), 'MCP sign-in draws visible Undo button');
    else if (page === 'sessions') assert.ok(findById(sessionsPage(app.home), 'outcome-undo'), 'Sessions draws visible Undo button');
  }
  // A press without fromProfile (e.g., Library line) is NOT reported by stillOnFromProfiles even if page were 'profiles'.
  turnFromLine({ home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', act: 'let-in', item: { kind: 'skill', name: 'triage' } });
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on', report: { tool: 'codex-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['codex-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off' }],
  });
  await settled();
  assert.equal(stillOnFromProfiles(), '', 'stillOnFromProfiles ignores aims without explicit fromProfile flag');
});

test('One plugin click announces once, with its result and profile sentence together; a successful click leaving Work in use says nothing', async t => {
  const { viewWith } = pluginProfileWorld(t);
  let nextHome = viewWith(false);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return nextHome; });
  const turnedOff: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
  };
  const seqBefore = app.said.seq;
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(turnedOff);
  await settled();
  assert.equal(app.said.seq - seqBefore, 1, 'one click announces once, not before and after reading home');
  assert.match(app.said.text, /Work stopped being the profile in use\.$/);

  // One successful click leaving Work in use says nothing about any profile and announces once.
  closeRun();
  app.home = viewWith(true);
  nextHome = viewWith(true);
  const seqStay = app.said.seq;
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  await settled();
  await main.answer(installed('alpha'));
  await settled();
  assert.equal(app.said.seq - seqStay, 1);
  assert.equal(market.lastRun?.profileLine, undefined);
  assert.doesNotMatch(app.said.text, /stopped being the profile/);
});

test('Overlapping plugin click and Library line act: the act that ended Work says so, and one bringing it back from No profile says that (both orders)', async t => {
  const { viewWith } = pluginProfileWorld(t);
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => {
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
  });
  t.mock.method(document, 'querySelector', () => lineDrawn());
  let diskHome = viewWith(true);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return diskHome; });
  const turnedOff: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on' }],
  };
  const installedBeta: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'copilot-cli', action: 'install', report: { tool: 'copilot-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    before: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: ['copilot-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'copilot-cli', action: 'remove' }],
  };
  const betaAim = { home: '/home', source: '/market', marketName: 'team', plugin: 'beta', tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'agent' as const, name: 'lead' }, page: 'library' as const };

  // (a) Forward: alpha untick ends Work; while it runs, Install on beta's line queues behind it. Only alpha's run credits Work ending.
  turnPlugin(entry, 'alpha', 'keep-out', 'codex-cli');
  await settled();
  turnFromLine(betaAim);
  await settled();
  diskHome = viewWith(false);
  await main.answer(turnedOff);
  await main.answer(installedBeta);
  await settled();
  assert.equal(market.lastRun?.profileLine, 'Work stopped being the profile in use.');
  assert.equal(resultOn('copilot-cli', { kind: 'agent', name: 'lead' }, betaAim)?.profileLine, undefined);

  // (a) Reverse: alpha untick ends Work; while it runs, let-in on beta's line restores Work. Alpha's run still credits Work ending, and
  // beta's, which starts once alpha's is done (No profile then), says Work came back into use.
  closeRun();
  app.home = viewWith(true);
  diskHome = viewWith(true);
  const letInBeta = { ...betaAim, act: 'let-in' as const, tool: 'codex-cli' as HarnessId, item: { kind: 'skill' as const, name: 'other' } };
  const onBeta: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'codex-cli', action: 'plugin-on', report: { tool: 'codex-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
    before: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: ['codex-cli'] },
    back: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'codex-cli', action: 'plugin-off' }],
  };
  turnPlugin(entry, 'alpha', 'keep-out', 'codex-cli');
  await settled();
  turnFromLine(letInBeta);
  await settled();
  diskHome = viewWith(false);
  await main.answer(turnedOff);
  // Before beta's turnPlugin finishes, alpha's run has already read diskHome=false and ended.
  diskHome = viewWith(true);
  await main.answer(onBeta);
  await settled();
  assert.equal(market.lastRun?.profileLine, 'Work stopped being the profile in use.');
  assert.equal(resultOn('codex-cli', { kind: 'skill', name: 'other' }, letInBeta)?.profileLine, 'Your tools now match Work.');
});

test('Overlapping slow plugin install and Library skill switch: only the Library switch says Work ended', async t => {
  const { viewWith } = pluginProfileWorld(t);
  let diskHome = viewWith(true);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return diskHome; });
  // Start a slow plugin install that leaves Work in use; while it runs, open Library and switch off skill "notes" (which ends Work).
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  showPage('library');
  flip('notes', false);
  await settled();
  // Alpha finishes first with diskHome still having Work in use.
  await main.answer(installed('alpha'));
  // Now the Library switch runs and turns notes off, ending Work.
  diskHome = viewWith(false);
  await main.pass(offMade('skills', 'notes'));
  await settled();
  assert.equal(app.outcome?.profileLine, 'Work stopped being the profile in use.');
  assert.equal(market.lastRun?.profileLine, undefined);
});

test('Single plugin click that fails or partly fails speaks the failure (never Nothing changed) and stays quiet on Plugins', async t => {
  const { viewWith } = pluginProfileWorld(t);
  let diskHome = viewWith(true);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return diskHome; });

  // Complete refusal on Plugins: spoken text names the failure, never "Nothing changed", and is quiet on Plugins.
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(refused('alpha'));
  await settled();
  assert.doesNotMatch(app.said.text, /Nothing changed/);
  assert.match(app.said.text, /alpha: Claude Code: /);
  assert.equal(app.said.quiet, true);

  // Partial failure with Undo on Plugins: spoken text includes "not in Codex", and stays quiet on Plugins.
  closeRun();
  const codexRefused = { ...report('failed', 'Not installed. Codex refused it.'), tool: 'codex-cli' as const };
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  await main.answer({ ...installed('alpha'), done: [...installed('alpha').done, { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'install', report: codexRefused }] });
  await settled();
  assert.equal(app.said.text, 'alpha: installed in Claude Code, not in Codex.');
  assert.equal(app.said.quiet, true);

  // Off Plugins: a failed single click is shown in the status bar (not quiet).
  closeRun();
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  showPage('library');
  await main.answer(refused('alpha'));
  await settled();
  assert.doesNotMatch(app.said.text, /Nothing changed/);
  assert.match(app.said.text, /alpha: Claude Code: /);
  assert.equal(app.said.quiet, false);

  // announce's shown prefix guard: when shown is not a prefix of text, paintStatusMessage emits no sliced hidden tail.
  announce('Completely different full sentence.', false, undefined, undefined, 'Prefix.');
  assert.equal(announcement.children.some((kid: any) => String(kid?.className ?? '').includes('visually-hidden')), false);
});

test('status bar message mark is keyboard-readable and fitStatusMessage toggles .message-cut / .message-more from measured overflow', async () => {
  const statusBox = element(), mark = element(), link = element();
  link.hidden = true;
  const origById = document.getElementById;
  document.getElementById = ((id: string) => (
    id === 'announcement' ? announcement
      : id === 'status-message' ? statusBox
      : id === 'message-mark' ? mark
      : id === 'said-link' ? link
      : origById(id)
  )) as typeof document.getElementById;
  try {
    const full = 'Took over this home. Central Knot managed it before. Its settings folder wasn’t found, so History is kept for 30 days.';
    announce(full, false);
    const btn = findById(mark, 'message-mark-btn');
    const card = findById(mark, 'message-mark-btn-card');
    assert.ok(btn && btn.attrs?.['aria-label'] === 'About status message', 'keyboard-readable mark button rendered');
    assert.deepEqual([byClass(btn, 'message-mark-label'), textOf(btn)], [undefined, ''], 'the mark is the (i) alone: no Message label, so a cut message keeps its own first words beside it');
    assert.equal(textOf(card), full, 'mark card holds full message including History retention');
    assert.equal(card.attrs?.role, 'tooltip', 'text-only card keeps role="tooltip"');
    const first = byClass(announcement, 'said-first');
    const appMod = await import('../src/app.ts') as { fitStatusMessage?: () => void };
    // 1. Everything fits -> neither .message-cut nor .message-more.
    Object.assign(first, { scrollWidth: 100, clientWidth: 120 });
    Object.assign(announcement, { scrollHeight: 16, clientHeight: 16 });
    appMod.fitStatusMessage!();
    assert.deepEqual([statusBox.classList.contains('message-cut'), statusBox.classList.contains('message-more')], [false, false]);
    // 2. First sentence overflows -> .message-cut.
    Object.assign(first, { scrollWidth: 200, clientWidth: 120 });
    appMod.fitStatusMessage!();
    assert.deepEqual([statusBox.classList.contains('message-cut'), statusBox.classList.contains('message-more')], [true, false]);
    // 3. First sentence fits, second sentence wraps -> .message-more.
    Object.assign(first, { scrollWidth: 100, clientWidth: 120 });
    Object.assign(announcement, { scrollHeight: 32, clientHeight: 16 });
    appMod.fitStatusMessage!();
    assert.deepEqual([statusBox.classList.contains('message-cut'), statusBox.classList.contains('message-more')], [false, true]);
    // 4. Release-notes link overflows box -> .message-cut, and link stays reachable inside #message-mark-btn-card as a labelled region.
    let ranLink = 0;
    announce('Updated.', false, { label: 'Release notes', run: () => { ranLink++; } });
    link.hidden = false;
    Object.assign(statusBox, { scrollWidth: 210, clientWidth: 180 });
    appMod.fitStatusMessage!();
    assert.deepEqual([statusBox.classList.contains('message-cut'), statusBox.classList.contains('message-more')], [true, false]);
    const linkCard = findById(mark, 'message-mark-btn-card');
    assert.deepEqual([linkCard?.attrs?.role, linkCard?.attrs?.['aria-label']], ['region', 'Status message']);
    const cardLink = findById(mark, 'message-mark-link');
    assert.equal(textOf(cardLink), 'Release notes');
    cardLink?.onclick?.();
    assert.equal(ranLink, 1);
  } finally {
    document.getElementById = origById;
  }
});

test('Undo hover after a fresh live Copilot CLI install says turns it off, kept installed; Claude Code and cached copies still say uninstalls', async t => {
  pluginProfileWorld(t);
  const titleFor = (done: PluginTurnResult['done']) => {
    market.lastRun = { done, undo: false, home: '/home', turn: { source: '/market', plugin: 'alpha', before: null, back: reverse(done) } };
    const shown = pluginsResult();
    return findById(shown[0], 'plugins-undo')?.title;
  };
  const install = (tool: HarnessId, live?: true): PluginTurnResult['done'][number] => ({
    source: '/market', marketName: 'team', plugin: 'alpha', tool, action: 'install',
    report: { tool, outcome: 'installed', changed: true, message: 'Installed.', runs: [], ...(live ? { live } : {}) },
  });
  assert.equal(titleFor([install('copilot-cli', true)]),
    'Reverses what changed for alpha, through each tool’s own command or switch: turns it off in Copilot CLI, kept installed.');
  assert.equal(titleFor([install('claude-cli'), install('copilot-cli', true)]),
    'Reverses what changed for alpha, through each tool’s own command or switch: uninstalls it from Claude Code and turns it off in Copilot CLI, kept installed.');
  assert.equal(titleFor([install('copilot-cli')]),
    'Reverses what changed for alpha, through each tool’s own command or switch: uninstalls it from Copilot CLI.');
  assert.equal(titleFor([install('claude-cli', true)]),
    'Reverses what changed for alpha, through each tool’s own command or switch: uninstalls it from Claude Code.');
});

test('Whole-plugin Off from a row switch routes through turnPlugin keep-out and its Undo routes through undoPluginTurn newest-first', async t => {
  pluginProfileWorld(t);
  const calls: string[] = [];
  let record: { id: string; source: string; marketName: string; plugin: string; on: boolean; except: HarnessId[] } =
    { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] };
  t.mock.method(api, 'turnPlugin', async (source: string, plugin: string, what: PluginTurn, tool?: HarnessId) => {
    calls.push(`turn:${source}:${plugin}:${what}:${tool}`);
    const before = { ...record, except: [...record.except] };
    record = { ...record, except: [...record.except, tool!] };
    return {
      done: [{ source, marketName: 'team', plugin, tool: tool!, action: 'plugin-off', report: { tool: tool!, outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
      before,
      back: [{ source, marketName: 'team', plugin, tool: tool!, action: 'plugin-on' }],
    };
  });
  t.mock.method(api, 'undoPluginTurn', async (source: string, plugin: string, before: unknown, back: PluginOp[]) => {
    const prev = before as typeof record;
    calls.push(`undo:${source}:${plugin}:${back.map(op => `${op.tool}:${op.action}`).join(',')}:except=${prev.except.join(',')}`);
    record = { ...prev, except: [...prev.except] };
    return { done: back.map(op => ({ ...op, report: { tool: op.tool, outcome: 'plugin-on', changed: true, message: 'Back on.', runs: [] } })) };
  });
  const setWholeMock = t.mock.method(api, 'setPluginOn', async () => { calls.push('setPluginOn'); return { reports: [report('plugin-off', 'Turned off.')] }; });
  await applyClick({
    kind: 'agents', items: ['lead'], rows: [{ kind: 'agents', key: 'alpha@team/lead' }], changes: [],
    said: 'lead is off in Claude Code and Copilot CLI.', pluginsOnly: true,
    plugins: { ops: [
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off' },
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'plugin-off' },
    ] },
    undone: 'Undone: lead is back on in Claude Code and Copilot CLI.',
  });
  assert.equal(setWholeMock.mock.callCount(), 0, 'listed plugin whole-off never bypasses turnPlugin');
  assert.deepEqual(calls, ['turn:/market:alpha:keep-out:claude-cli', 'turn:/market:alpha:keep-out:copilot-cli']);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(calls, [
    'turn:/market:alpha:keep-out:claude-cli',
    'turn:/market:alpha:keep-out:copilot-cli',
    'undo:/market:alpha:copilot-cli:plugin-on:except=claude-cli',
    'undo:/market:alpha:claude-cli:plugin-on:except=',
  ]);
  assert.deepEqual(record.except, [], 'Undo restores the original record before the first turn');
});

test('A run of two row-switch clicks on the same plugin undoes whole-plugin turns newest-first once', async t => {
  pluginProfileWorld(t);
  const calls: string[] = [];
  let record: { id: string; source: string; marketName: string; plugin: string; on: boolean; except: HarnessId[] } =
    { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] };
  const pending: (() => void)[] = [];
  t.mock.method(api, 'turnPlugin', (source: string, plugin: string, what: PluginTurn, tool?: HarnessId) => new Promise<PluginTurnResult>(resolve => {
    calls.push(`turn:${source}:${plugin}:${what}:${tool}`);
    pending.push(() => {
      const before = { ...record, except: [...record.except] };
      record = { ...record, except: [...record.except, tool!] };
      resolve({
        done: [{ source, marketName: 'team', plugin, tool: tool!, action: 'plugin-off', report: { tool: tool!, outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
        before,
        back: [{ source, marketName: 'team', plugin, tool: tool!, action: 'plugin-on' }],
      });
    });
  }));
  t.mock.method(api, 'undoPluginTurn', async (source: string, plugin: string, before: unknown, back: PluginOp[]) => {
    const prev = before as typeof record;
    calls.push(`undo:${source}:${plugin}:${back.map(op => `${op.tool}:${op.action}`).join(',')}:except=${prev.except.join(',')}`);
    record = { ...prev, except: [...prev.except] };
    return { done: back.map(op => ({ ...op, report: { tool: op.tool, outcome: 'plugin-on', changed: true, message: 'Back on.', runs: [] } })) };
  });
  queueClick({ kind: 'skills', key: 'alpha@team/triage', on: false }, 'triage', () => ({
    kind: 'skills', items: ['triage'], rows: [{ kind: 'skills', key: 'alpha@team/triage' }], changes: [],
    said: 'triage is off in Claude Code.', pluginsOnly: true,
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off' }] },
  }), () => false);
  queueClick({ kind: 'agents', key: 'alpha@team/lead', on: false }, 'lead', () => ({
    kind: 'agents', items: ['lead'], rows: [{ kind: 'agents', key: 'alpha@team/lead' }], changes: [],
    said: 'lead is off in Copilot CLI.', pluginsOnly: true,
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'plugin-off' }] },
  }), () => false);
  await settled();
  pending.shift()!();
  await settled();
  pending.shift()!();
  await settled();
  assert.deepEqual(calls, ['turn:/market:alpha:keep-out:claude-cli', 'turn:/market:alpha:keep-out:copilot-cli']);
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual(calls, [
    'turn:/market:alpha:keep-out:claude-cli',
    'turn:/market:alpha:keep-out:copilot-cli',
    'undo:/market:alpha:copilot-cli:plugin-on:except=claude-cli',
    'undo:/market:alpha:claude-cli:plugin-on:except=',
  ]);
  assert.deepEqual(record.except, [], 'Undo of a two-click run leaves no tool stuck in except');
});

test('Undo of a one-tool switch on a plugin-linked skill checks only that tool, does not blame Claude Code, and names Pi only', async t => {
  start();
  showPage('plugins');
  const events: any[] = [];
  const item = { ...newItem('tdd', 'tdd'), on: true, except: ['pi-cli' as HarnessId], source: 'plugin-kit-id', hash: 'plugin-h' };
  const fact: any = {
    key: 'tdd', name: 'tdd', copies: {}, on: true, except: ['pi-cli'],
    fromSource: { link: 'plugin:kit-own@team' },
    cannot: { 'claude-cli': 'Claude Code gets it only with the plugin kit-own, and the plugin is kept out of Claude Code.' },
    plan: { orderProved: true, keep: [], write: ['opencode-cli'], remove: [], forget: [], current: [], ownCopy: [] },
  };
  app.home = {
    home: '/home', label: 'Practice',
    sync: { present: ['claude-cli', 'pi-cli', 'opencode-cli'], managed: ['claude-cli', 'pi-cli', 'opencode-cli'], caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [fact], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: { tdd: item } },
    mcp: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
    agents: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
  } as unknown as HomeView;
  t.mock.method(api, 'history', async () => ({ events, days: 30 }));
  t.mock.method(api, 'refresh', async () => app.home);
  t.mock.method(api, 'restore', async (id: string) => {
    main.restored.push(id);
    const past = events.find(e => e.id === id);
    const made = { id: 'off-pi-tdd', at: '2026-11-18T09:01:00.000Z', key: 'tdd', of: 'skill', item: 'tdd', kind: 'off', cause: 'switch', only: 'pi-cli', gaveBack: ['pi-cli'], losers: [], orderProved: true };
    if (past) past.undoneBy = made.id;
    events.push(made);
    item.except = ['pi-cli'];
    fact.except = ['pi-cli'];
    return { results: [{ item: 'tdd', harness: 'pi-cli' as const, outcome: 'written' as const, message: 'Pi has its own copy back, as before.' }], writes: 1, made: [made.id], reloads: [] };
  });
  void applyClick({ kind: 'skills', items: ['tdd'], rows: [{ kind: 'skills', key: 'tdd' }], undoSentence: true, changes: [{ key: 'tdd', on: true, except: [], seenOn: true }], said: 'tdd: turned on in Pi.' });
  await settled();
  item.except = [];
  fact.except = [];
  events.push({ id: 'on-pi-tdd', at: '2026-11-18T09:00:00.000Z', key: 'tdd', of: 'skill', item: 'tdd', kind: 'on', cause: 'switch', only: 'pi-cli', version: 'plugin-h', tookFrom: [{ tool: 'pi-cli', hash: 'mine-h' }], losers: [{ tool: 'pi-cli', hash: 'mine-h' }], orderProved: true });
  await main.pass({ results: [{ item: 'tdd', harness: 'pi-cli', outcome: 'written', message: 'Added.' }], writes: 1, made: ['on-pi-tdd'], reloads: [] });
  assert.ok(app.outcome?.act, 'click offers Undo');
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.warn, app.skillsResult?.results.filter(keptBack)], [false, []]);
  assert.equal(app.outcome?.text, 'tdd: kept out of Pi, which has its own copy back, as before. Central Knot keeps it.');
});

test('listResult on History does not add extra kept-back problem bands from outcome rows', async t => {
  homeWith(t, [{ kind: 'skills', key: 'notes' }], { on: true });
  showPage('history');
  app.skillsResult = { results: [{ item: 'notes', harness: 'claude-cli', outcome: 'held', message: 'Could not write Claude Code’s copy yet.' }], notices: [], writes: 0, reloads: [] };
  app.outcome = { page: 'history', item: 'notes', rows: [{ kind: 'skills', key: 'notes' }], warn: true, text: 'notes: restored.' };
  const bands = listResult();
  assert.equal(bands.some(band => textOf(band).includes('Could not write Claude Code’s copy yet.')), false, 'History gains no kept-back listResult header line');
});

test('Library row one-tool Undo keeps next wording (“Undone: notes is as before.”)', async t => {
  start();
  showPage('library');
  const events: any[] = [];
  const item = { ...newItem('notes', 'notes'), on: true, except: [] as HarnessId[], hash: 'h1' };
  const fact: any = { key: 'notes', name: 'notes', copies: {}, on: true, except: [] as HarnessId[] };
  app.home = {
    home: '/home', label: 'Practice',
    sync: { present: ['claude-cli', 'pi-cli'], managed: ['claude-cli', 'pi-cli'], caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: { tools: ['claude-cli', 'pi-cli'], items: [fact], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: { notes: item } },
    mcp: { tools: ['claude-cli', 'pi-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
    agents: { tools: ['claude-cli', 'pi-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
  } as unknown as HomeView;
  t.mock.method(api, 'history', async () => ({ events, days: 30 }));
  t.mock.method(api, 'refresh', async () => app.home);
  t.mock.method(api, 'restore', async (id: string) => {
    const past = events.find(e => e.id === id);
    const made = { id: 'on-pi-notes', at: '2026-11-18T09:01:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'on', cause: 'switch', only: 'pi-cli', losers: [{ tool: 'pi-cli', hash: 'h1' }], orderProved: true };
    if (past) past.undoneBy = made.id;
    events.push(made);
    item.except = [];
    fact.except = [];
    return { results: [{ item: 'notes', harness: 'pi-cli' as const, outcome: 'written' as const, message: 'Added.' }], writes: 1, made: [made.id], reloads: [] };
  });
  void applyClick({ kind: 'skills', items: ['notes'], rows: [{ kind: 'skills', key: 'notes' }], changes: [{ key: 'notes', on: true, except: ['pi-cli'], seenOn: true }], said: 'notes is off in Pi.' });
  await settled();
  item.except = ['pi-cli'];
  fact.except = ['pi-cli'];
  events.push({ id: 'off-pi-notes', at: '2026-11-18T09:00:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'off', cause: 'switch', only: 'pi-cli', losers: [{ tool: 'pi-cli', hash: 'h1' }], orderProved: true });
  await main.pass({ results: [{ item: 'notes', harness: 'pi-cli', outcome: 'removed', message: 'Removed.' }], writes: 1, made: ['off-pi-notes'], reloads: [] });
  assert.ok(app.outcome?.act, 'Library row one-tool click offers Undo');
  app.outcome!.act!.run();
  await settled();
  assert.equal(app.outcome?.warn, false);
  assert.equal(app.outcome?.text, 'Undone: notes is as before.');
});

/**
 * A tool's line's Off of notes in Pi (Change writeIn), Automatic sync off, then its Undo from the band, whose History entry has `shape`
 * besides `writeIn`. The library still owes Claude Code a write, and Pi the current version: the Undo gave Pi's copy back as it was.
 * What the band says after it: [warn, text, problems kept back].
 */
async function lineUndo(t: TestContext, shape: object) {
  start();
  showPage('library');
  const events: any[] = [];
  const item = { ...newItem('notes', 'notes'), on: true, except: [] as HarnessId[], hash: 'h2' };
  const fact: any = { key: 'notes', name: 'notes', copies: {}, on: true, except: [] as HarnessId[], plan: { orderProved: true, keep: [], write: ['claude-cli', 'pi-cli'], remove: [], forget: [], current: [], ownCopy: [] } };
  app.home = {
    home: '/home', label: 'Practice',
    sync: { present: ['claude-cli', 'pi-cli'], managed: ['claude-cli', 'pi-cli'], caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: { tools: ['claude-cli', 'pi-cli'], items: [fact], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: { notes: item } },
    mcp: { tools: ['claude-cli', 'pi-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
    agents: { tools: ['claude-cli', 'pi-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
  } as unknown as HomeView;
  t.mock.method(api, 'history', async () => ({ events, days: 30 }));
  t.mock.method(api, 'refresh', async () => app.home);
  t.mock.method(api, 'restore', async (id: string) => {
    const past = events.find(e => e.id === id);
    const made = { id: 'on-pi-notes', at: '2026-11-18T09:01:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'on', cause: 'switch', only: 'pi-cli', writeIn: 'pi-cli', losers: [], orderProved: true };
    if (past) past.undoneBy = made.id;
    events.push(made);
    item.except = [];
    fact.except = [];
    return { results: [{ item: 'notes', harness: 'pi-cli' as const, outcome: 'written' as const, message: 'Pi has its own copy back, as before.' }], writes: 1, made: [made.id], reloads: [] };
  });
  void applyClick({ kind: 'skills', items: ['notes'], rows: [{ kind: 'skills', key: 'notes' }], changes: [{ key: 'notes', on: true, except: ['pi-cli'], seenOn: true, writeIn: 'pi-cli' }], said: 'notes is off in Pi.' });
  await settled();
  item.except = ['pi-cli'];
  fact.except = ['pi-cli'];
  events.push({ id: 'off-pi-notes', at: '2026-11-18T09:00:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'off', cause: 'switch', ...shape, writeIn: 'pi-cli', losers: [{ tool: 'pi-cli', hash: 'h1' }], orderProved: true });
  await main.pass({ results: [{ item: 'notes', harness: 'pi-cli', outcome: 'removed', message: 'Removed.' }], writes: 1, made: ['off-pi-notes'], reloads: [] });
  app.outcome!.act!.run();
  await settled();
  return [app.outcome?.warn, app.outcome?.text, app.skillsResult?.results.filter(keptBack)];
}

test('Undo of a tool’s line’s switch checks only the tool it wrote in, where a write the sync owes is the next pass’s: it says it is as before', async t => {
  assert.deepEqual(await lineUndo(t, { only: 'pi-cli' }), [false, 'Undone: notes is as before.', []]);
});

test('Undo of a tool’s line’s switch recorded as keep-outs moved together (exceptOnly) checks only the tool it wrote in too', async t => {
  assert.deepEqual(await lineUndo(t, { exceptOnly: true, wasExcept: [], nowExcept: ['pi-cli'] }), [false, 'Undone: notes is as before.', []]);
});

test('Whole-item Undo still checks every managed tool while settling a plugin-held cannot in Claude Code', async t => {
  start();
  showPage('library');
  const events: any[] = [];
  const item = { ...newItem('tdd', 'tdd'), on: true, except: [] as HarnessId[], source: 'plugin-kit-id', hash: 'plugin-h' };
  const fact: any = {
    key: 'tdd', name: 'tdd', copies: {}, on: true, except: [] as HarnessId[],
    fromSource: { link: 'plugin:kit-own@team' },
    cannot: { 'claude-cli': 'Claude Code gets it only with the plugin kit-own, and the plugin is kept out of Claude Code.' },
    plan: { orderProved: true, keep: [], write: ['opencode-cli'], remove: [], forget: [], current: [], ownCopy: [] },
  };
  app.home = {
    home: '/home', label: 'Practice',
    sync: { present: ['claude-cli', 'pi-cli', 'opencode-cli'], managed: ['claude-cli', 'pi-cli', 'opencode-cli'], caughtUp: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [fact], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: { tdd: item } },
    mcp: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
    agents: { tools: ['claude-cli', 'pi-cli', 'opencode-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} },
  } as unknown as HomeView;
  t.mock.method(api, 'history', async () => ({ events, days: 30 }));
  t.mock.method(api, 'refresh', async () => app.home);
  t.mock.method(api, 'restore', async (id: string) => {
    const past = events.find(e => e.id === id);
    const made = { id: `on-all-${id}`, at: '2026-11-18T09:01:00.000Z', key: 'tdd', of: 'skill', item: 'tdd', kind: 'on', cause: 'switch', losers: [{ tool: 'pi-cli', hash: 'plugin-h' }], orderProved: true };
    if (past) past.undoneBy = made.id;
    events.push(made);
    item.on = true;
    fact.on = true;
    return { results: [{ item: 'tdd', harness: 'pi-cli' as const, outcome: 'written' as const, message: 'Added.' }], writes: 1, made: [made.id], reloads: [] };
  });
  // Unsettled OpenCode on a whole-item Undo (no `only`) is still caught and reported.
  void applyClick({ kind: 'skills', items: ['tdd'], rows: [{ kind: 'skills', key: 'tdd' }], changes: [{ key: 'tdd', on: false, except: [], seenOn: true }], said: 'tdd is off.' });
  await settled();
  item.on = false;
  fact.on = false;
  events.push({ id: 'off-all-1', at: '2026-11-18T09:00:00.000Z', key: 'tdd', of: 'skill', item: 'tdd', kind: 'off', cause: 'switch', losers: [], orderProved: true });
  await main.pass({ results: [{ item: 'tdd', harness: 'pi-cli', outcome: 'removed', message: 'Removed.' }], writes: 1, made: ['off-all-1'], reloads: [] });
  app.outcome!.act!.run();
  await settled();
  assert.equal(app.outcome?.warn, true, 'whole-item Undo warns when OpenCode stays unsettled');
  assert.equal(app.outcome?.text, 'Not all of tdd could be put back.');
  assert.deepEqual(app.skillsResult?.results.filter(keptBack).map(entry => entry.harness), ['opencode-cli']);

  // Once OpenCode is settled, Claude Code's plugin-held cannot counts as settled: no false warning on a plugin's Library row.
  fact.plan = { orderProved: true, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] };
  void applyClick({ kind: 'skills', items: ['tdd'], rows: [{ kind: 'skills', key: 'tdd' }], changes: [{ key: 'tdd', on: false, except: [], seenOn: true }], said: 'tdd is off.' });
  await settled();
  item.on = false;
  fact.on = false;
  events.push({ id: 'off-all-2', at: '2026-11-18T09:02:00.000Z', key: 'tdd', of: 'skill', item: 'tdd', kind: 'off', cause: 'switch', losers: [], orderProved: true });
  await main.pass({ results: [{ item: 'tdd', harness: 'pi-cli', outcome: 'removed', message: 'Removed.' }], writes: 1, made: ['off-all-2'], reloads: [] });
  app.outcome!.act!.run();
  await settled();
  assert.deepEqual([app.outcome?.warn, app.skillsResult?.results.filter(keptBack), app.outcome?.text], [false, [], 'Undone: tdd is as before.']);
});

const claudeTurnedOff: PluginTurnResult = {
  done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
  before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
  back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
};

test('Harnesses Plugins tab avoids stale market.nav.plugin and scopes its result and Undo to that tool’s tab', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  market.nav.plugin = 'beta';
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(claudeTurnedOff);
  await settled();
  const shown = pluginsResult();
  assert.match(textOf(findById(shown[0], 'plugins-result')).trim(), /^alpha: turned off in Claude Code\./);
  assert.ok(findById(shown[0], 'plugins-undo'), 'Undo button shows on Claude Code Plugins tab');
  assert.equal(app.said.quiet, true, 'announcement stays quiet while Claude Code Plugins tab shows #plugins-result');

  app.page = 'plugins';
  assert.deepEqual(pluginsResult(), [], 'Claude Code tab result must not show on Plugin marketplaces');
  app.page = 'harnesses';
  app.harness = 'codex-cli';
  app.harnessTab = 'plugins';
  assert.deepEqual(pluginsResult(), [], 'Claude Code tab result must not show on Codex Plugins tab');
  app.harness = 'claude-cli';
  assert.ok(findById(pluginsResult()[0], 'plugins-undo'), 'Claude Code tab result returns when back on Claude Code Plugins tab');
});

test('Undo from a tool’s Plugins tab restores keyboard focus to that tab’s switch', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(claudeTurnedOff);
  await settled();
  let focusedId = '';
  const switchId = harnessSwitchId('/market', 'alpha');
  const fakeSwitch = { focus: () => { focusedId = switchId; } };
  const prevGet = document.getElementById;
  document.getElementById = ((id: string) => (id === switchId ? fakeSwitch : prevGet(id))) as typeof document.getElementById;
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on', report: { tool: 'claude-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [] } }],
  }));
  try {
    undoLast();
    await settled();
  } finally {
    document.getElementById = prevGet;
  }
  assert.equal(focusedId, switchId);
});

test('a plugin click whose work ends after moving to another tool’s Plugins tab draws nothing there and appears on return', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  app.harness = 'codex-cli';
  await main.answer(claudeTurnedOff);
  await settled();
  assert.deepEqual(pluginsResult(), []);
  assert.equal(app.said.quiet, false);
  app.harness = 'claude-cli';
  assert.ok(findById(pluginsResult()[0], 'plugins-undo'));
});

test('a problem recorded on Plugin marketplaces stays off a tool’s Plugins tab and shows on Plugin marketplaces', async t => {
  pluginProfileWorld(t);
  app.page = 'plugins';
  t.mock.method(api, 'addMarketplace', async () => ({ problem: 'Marketplace folder not found.', view: market.view }));
  await addMarketplace('/missing');
  assert.ok(pluginsResult().some(node => textOf(node).includes('Marketplace folder not found.')));
  app.page = 'harnesses';
  app.harness = 'codex-cli';
  app.harnessTab = 'plugins';
  assert.deepEqual(pluginsResult(), []);
  app.page = 'plugins';
  assert.ok(pluginsResult().some(node => textOf(node).includes('Marketplace folder not found.')));
});

test('a click on a tool’s Plugins tab keeps Plugin marketplaces’ result, Undo and problem lines for another plugin, while clicking the same plugin retires its older result', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  app.page = 'plugins';
  const alphaPartial: PluginTurnResult = {
    done: [
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } },
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'failed', changed: false, message: 'Not turned off. Codex refused it.', runs: [] } },
    ],
    before: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
  };
  const betaOff: PluginTurnResult = {
    done: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: [] },
    back: [{ source: '/market', marketName: 'team', plugin: 'beta', tool: 'claude-cli', action: 'plugin-on' }],
  };
  turnPlugin(entry, 'alpha', 'off');
  await settled();
  await main.answer(alphaPartial);
  await settled();
  const onPluginsBefore = pluginsResult();
  assert.ok(findById(onPluginsBefore[0], 'plugins-undo'));
  assert.ok(onPluginsBefore.some(node => textOf(node).includes('Codex refused it.')));

  // Turning beta off on Claude Code's Plugins tab keeps alpha's result, problem line and Undo on Plugin marketplaces.
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  turnPlugin(entry, 'beta', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(betaOff);
  await settled();
  assert.match(textOf(findById(pluginsResult()[0], 'plugins-result')).trim(), /^beta: turned off in Claude Code\./);
  assert.ok(findById(pluginsResult()[0], 'plugins-undo'));

  app.page = 'plugins';
  const onPluginsAfter = pluginsResult();
  assert.ok(findById(onPluginsAfter[0], 'plugins-undo'), 'alpha Undo must still stand on Plugin marketplaces');
  assert.ok(onPluginsAfter.some(node => textOf(node).includes('Codex refused it.')), 'alpha Codex problem line must still stand on Plugin marketplaces');

  // Returning to Claude Code's Plugins tab still shows beta's result and Undo.
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  assert.match(textOf(findById(pluginsResult()[0], 'plugins-result')).trim(), /^beta: turned off in Claude Code\./);
  assert.ok(findById(pluginsResult()[0], 'plugins-undo'));

  // Clicking the same plugin (alpha) on Claude Code's Plugins tab still retires alpha's older result on Plugin marketplaces.
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer(claudeTurnedOff);
  await settled();
  app.page = 'plugins';
  assert.deepEqual(pluginsResult(), [], 'a click on alpha elsewhere still retires alpha’s older result on Plugin marketplaces');

  // A problem recorded on Plugin marketplaces also survives a click on a tool's Plugins tab.
  t.mock.method(api, 'addMarketplace', async () => ({ problem: 'Marketplace folder not found.', view: market.view }));
  await addMarketplace('/missing');
  app.page = 'harnesses';
  app.harness = 'codex-cli';
  app.harnessTab = 'plugins';
  turnPlugin(entry, 'beta', 'keep-out', 'codex-cli');
  await settled();
  await main.answer(betaOff);
  await settled();
  app.page = 'plugins';
  assert.ok(pluginsResult().some(node => textOf(node).includes('Marketplace folder not found.')));
});

test('Consequential uninstall/Undo shows irreversible completion without Undo quietly, defers reload chips behind Show all, and keeps Uninstall Undo hover on Undo the rest', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';

  // 1. Irreversible uninstall (no Undo, no reload advice, no profileLine) still shows #plugins-result in the header quietly.
  turnPlugin(entry, 'alpha', 'uninstall', 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Uninstalled.', runs: [] } }],
    before: null,
    back: [],
  });
  await settled();
  const goneResult = pluginsResult();
  assert.ok(findById(goneResult[0], 'plugins-result'), 'irreversible uninstall without Undo draws #plugins-result');
  assert.match(textOf(findById(goneResult[0], 'plugins-result')), /alpha: uninstalled from Claude Code\. Can’t be undone\./);
  assert.equal(findById(goneResult[0], 'plugins-undo'), undefined, 'no Undo button when back is empty');
  assert.equal(app.said.quiet, true, 'status bar does not duplicate irreversible header result');
  assert.match(app.said.text, /Can’t be undone\./);

  // 2. Uninstall's Undo with reload advice keeps 1 reload step inline via reloadLines (and full reload rows in Show all) without forcing Show all, and stays quiet in the status bar.
  market.lastRun = {
    done: [], undo: false, home: '/home', place: 'claude-cli',
    turn: { source: '/market', plugin: 'alpha', before: null, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: true }] },
  };
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{
      source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: true,
      report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [], reloads: [{ tool: 'claude-cli', kind: 'plugin', on: true }] },
    }],
  }));
  undoLast();
  await settled();
  const foldedUndo = pluginsResult();
  assert.equal(foldedUndo.length, 2, 'consequential Undo renders 1 reload step inline via reloadLines');
  assert.match(textOf(findById(foldedUndo[0], 'plugins-result')), /without its saved options/);
  const undoToggle = findById(foldedUndo[0], 'problems-show-all');
  assert.equal(textOf(undoToggle), 'Show all');
  assert.equal(undoToggle.attrs['data-when-cut'], '');
  assert.equal(undoToggle.attrs['data-has-advice'], undefined, '1 reload step does not force Show all');
  assert.match(textOf(foldedUndo[1]), /\/reload-plugins/);
  assert.ok(String(foldedUndo[1].className ?? '').split(/\s+/).includes('reload-list'));
  assert.equal(app.said.quiet, true, 'status bar does not duplicate consequential Undo shown in header');
  app.shownWhole = market.lastRun;
  const wholeUndo = pluginsResult();
  assert.equal(wholeUndo.length, 2, 'opening Show all reveals full reload rows');
  assert.equal(textOf(findById(wholeUndo[0], 'problems-show-all')), 'Show less');
  assert.match(textOf(wholeUndo[1]), /\/reload-plugins/);
  app.shownWhole = undefined;

  // 3. Ordinary install and Update both render their single reload step inline via reloadLines.
  for (const action of ['install', 'update'] as const) {
    market.lastRun = {
      done: [{
        source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action,
        report: { tool: 'claude-cli', outcome: action === 'update' ? 'updated' : 'installed', changed: true, message: 'Done.', runs: [], reloads: [{ tool: 'claude-cli', kind: 'plugin', on: true }] },
      }],
      undo: false, home: '/home', place: 'claude-cli',
      ...(action === 'install' ? { turn: { source: '/market', plugin: 'alpha', before: null, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }] } } : {}),
    };
    const ordinary = pluginsResult();
    assert.equal(ordinary.length, 2, `${action} renders single reload step inline`);
    assert.match(textOf(ordinary[1]), /\/reload-plugins/);
  }

  // 3b. Plugin Update with reload advice (no Undo, no profileLine) keeps its "can't be undone" announcement visible in the status bar.
  app.page = 'plugins';
  market.nav = { ...market.nav, source: '/market', plugin: 'alpha' };
  (api as Record<string, unknown>).updatePlugin = async () => ({
    reports: [{ tool: 'claude-cli', outcome: 'updated', changed: true, version: '2.0.0', message: 'Updated.', runs: [], reloads: [{ tool: 'claude-cli', kind: 'plugin', on: true }] }],
  });
  t.after(() => { delete (api as Record<string, unknown>).updatePlugin; });
  await applyPluginOps([{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'update' }]);
  assert.equal(app.said.quiet, false, 'Update without Undo keeps its cannot-be-undone announcement visible in the status bar');
  assert.match(app.said.text, /updated to 2\.0\.0 in Claude Code, which can’t be undone\./);

  // 4. Pressing plugin A's Undo from plugin B's page on Plugin marketplaces: header drops A's reload advice on B, so the status bar announces it instead of going quiet.
  app.page = 'plugins';
  market.nav = { ...market.nav, source: '/market', plugin: 'beta' };
  market.lastRun = {
    done: [], undo: false, home: '/home', place: 'plugins',
    turn: { source: '/market', plugin: 'alpha', before: null, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }] },
  };
  t.mock.method(api, 'undoPluginTurn', async () => ({
    done: [{
      source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on',
      report: { tool: 'claude-cli', outcome: 'plugin-on', changed: true, message: 'Turned on.', runs: [], reloads: [{ tool: 'claude-cli', kind: 'plugin', on: true }] },
    }],
  }));
  undoLast();
  await settled();
  assert.deepEqual(pluginsResult(), [], 'header draws nothing on B’s page when only A’s dropped reload advice remains');
  assert.equal(app.said.quiet, false, 'status bar announces the result whenever the header does not draw it');

  // 4b. Irreversible uninstall started on A's page while the user moves to B's page: header shows only "Last change: alpha.", so the status bar shows the irreversible loss in sight.
  app.page = 'plugins';
  market.nav = { ...market.nav, source: '/market', plugin: 'alpha' };
  turnPlugin(entry, 'alpha', 'uninstall', 'claude-cli');
  await settled();
  market.nav = { ...market.nav, source: '/market', plugin: 'beta' };
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Uninstalled.', runs: [] } }],
    before: null,
    back: [],
  });
  await settled();
  assert.match(textOf(findById(pluginsResult()[0], 'plugins-result')), /Last change: alpha\./);
  assert.equal(app.said.quiet, false, 'irreversible uninstall while on another plugin’s page must be visible in the status bar');
  assert.equal(app.said.text, 'alpha: uninstalled from Claude Code. Can’t be undone.');
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';

  // 5. Failed reinstall on Uninstall's Undo keeps plugin name and deleted settings in Undo the rest's hover.
  market.lastRun = {
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', message: 'Failed.', runs: [] } }],
    undo: true, home: '/home', place: 'claude-cli',
    rest: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: true }],
    turn: { source: '/market', plugin: 'alpha', before: null, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: true }] },
  };
  const failedUndo = findById(pluginsResult()[0], 'plugins-undo')!;
  assert.equal(textOf(failedUndo), 'Undo the rest');
  assert.equal(failedUndo.attrs['aria-label'], undefined);
  assert.equal(failedUndo.title, 'Installs alpha again in Claude Code, from the marketplace, without its saved options.');
});

test('Shared plugin titles name their marketplace in the result, Undo label, Undo hover and Undo result', async t => {
  const { viewWith } = pluginProfileWorld(t);
  t.mock.method(api, 'refresh', async () => { main.reads.home++; return viewWith(true); });
  const alphaEntry: MarketplaceView = { ...entry, source: '/alpha', name: 'alpha-market', sourceLabel: 'alpha-market', plugins: [plugin('shared-kit')] };
  const betaEntry: MarketplaceView = { ...entry, source: '/beta', name: 'beta-market', sourceLabel: 'beta-market', plugins: [plugin('shared-kit')] };
  const twoView: PluginsView = { ...view, marketplaces: [alphaEntry, betaEntry] };
  t.mock.method(api, 'plugins', async () => { main.reads.plugins++; return twoView; });
  market.read.data = twoView;
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';

  turnPlugin(alphaEntry, 'shared-kit', 'uninstall', 'claude-cli');
  turnPlugin(betaEntry, 'shared-kit', 'uninstall', 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/alpha', marketName: 'alpha-market', plugin: 'shared-kit', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Uninstalled.', runs: [] } }],
    before: null,
    back: [{ source: '/alpha', marketName: 'alpha-market', plugin: 'shared-kit', tool: 'claude-cli', action: 'install' }],
  });
  await main.answer({
    done: [{ source: '/beta', marketName: 'beta-market', plugin: 'shared-kit', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Uninstalled.', runs: [] } }],
    before: null,
    back: [{ source: '/beta', marketName: 'beta-market', plugin: 'shared-kit', tool: 'claude-cli', action: 'install' }],
  });
  await settled();
  const both = pluginsResult();
  assert.match(textOf(findById(both[0], 'plugins-result')), /shared-kit \(alpha-market\) and shared-kit \(beta-market\): uninstalled from Claude Code\./);
  const undo = findById(both[0], 'plugins-undo')!;
  assert.equal(textOf(undo), 'Undo');
  assert.equal(undo.attrs['aria-label'], 'Undo shared-kit (beta-market)');
  assert.equal(undo.title, 'Installs shared-kit (beta-market) again in Claude Code, from the marketplace.');

  const undoneCalls: [string, string][] = [];
  t.mock.method(api, 'undoPluginTurn', async (source: string, name: string) => {
    undoneCalls.push([source, name]);
    return {
      done: [{ source, marketName: 'beta-market', plugin: name, tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    };
  });
  undoLast();
  await settled();
  assert.deepEqual(undoneCalls, [['/beta', 'shared-kit']]);
  assert.match(textOf(findById(pluginsResult()[0], 'plugins-result')), /Undone: shared-kit \(beta-market\) reinstalled in Claude Code\./);
});

test('Undo of an Add on Plugin marketplaces focuses padd even when the stale DOM before busy’s redraw still holds pswitch', async t => {
  start();
  onPage('plugins');
  const addedView = { ...view, marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed' } } },
    switches: { alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } } }] } as unknown as PluginsView;
  const foundAgainView = { ...view, marketplaces: [{ ...entry, states: { alpha: { 'claude-cli': { state: 'installed' } } },
    switches: { alpha: { tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } } } }] } as unknown as PluginsView;
  let nextView = addedView;
  let redrawnAfterUndo = false;
  t.mock.method(api, 'plugins', async () => nextView);
  t.mock.method(api, 'refresh', async () => ({ ...app.home!, readId: 2 } as HomeView));
  turnPlugin(entry, 'alpha', 'add');
  await settled();
  await main.answer({ done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: report('installed', 'Installed.') }], before: null, back: [] });
  nextView = foundAgainView;
  setRenderer(() => { if (market.view === foundAgainView && !app.busy) redrawnAfterUndo = true; });
  t.after(() => setRenderer(() => {}));
  let focusedId = '';
  // Before busy's final redraw, the DOM still holds pswitch; once busy redraws with foundAgainView, only padd is present.
  t.mock.method(document, 'getElementById', (id: string) => {
    if (id === 'announcement') return announcement;
    const expected = redrawnAfterUndo ? 'padd-0-alpha' : 'pswitch-0-alpha';
    return id === expected ? { ...element(), id, focus() { focusedId = id; } } : null;
  });
  undoLast();
  await settled();
  assert.equal(focusedId, 'padd-0-alpha');
});



/** A line's click world on the Library: CSS.escape for its result's key, and main's turn recorded with every argument. */
function lineWorld(t: TestContext) {
  start();
  app.page = 'library';
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  t.after(() => { (globalThis as Record<string, unknown>).CSS = prevCss; });
  const sent: unknown[][] = [], home = app.home;
  t.mock.method(api, 'turnPlugin', (...args: unknown[]) => { sent.push(args); return new Promise<PluginTurnResult>(done => main.answers.push(done)); });
  t.mock.method(api, 'refresh', async () => home);
  const onScreen = t.mock.method(document, 'querySelector', () => null);
  return { sent, onScreen };
}
const step = (tool: HarnessId, action: 'remove' | 'install-items', outcome: 'uninstalled' | 'installed' | 'held', message: string) =>
  ({ source: '/market', marketName: 'team', plugin: 'alpha', tool, action, report: { tool, outcome, changed: outcome !== 'held', message, runs: [] } });
const alphaEntry = { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] as HarnessId[] };

test('Uninstall… on a tool’s line: main gets that tool’s uninstall; the line says it waits and runs from that tool; the result names the tool, and its Undo reinstalls with the turn’s own steps', async t => {
  const { sent, onScreen } = lineWorld(t);
  onScreen.mock.mockImplementation(() => element());
  const undone: unknown[][] = [];
  t.mock.method(api, 'undoPluginTurn', async (...args: unknown[]) => { undone.push(args); return { done: [] }; });
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, act: 'uninstall' as const, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  turnFromLine(aim);
  await settled();
  assert.equal(lineBusy('alpha', 'team', 'claude-cli'), 'Uninstalling alpha from Claude Code…');
  assert.deepEqual(sent[0]!.slice(0, 4), ['/market', 'alpha', 'uninstall', 'claude-cli']);
  const back = [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, action: 'install' as const }];
  await main.answer({ done: [step('claude-cli', 'remove', 'uninstalled', 'Uninstalled.')], before: alphaEntry, back });
  const said = resultOn('claude-cli', { kind: 'skill', name: 'triage' }, aim);
  assert.equal(said?.words, 'alpha: uninstalled from Claude Code.');
  said!.undo!();
  await settled();
  assert.deepEqual(undone[0]!.slice(1, 4), ['alpha', alphaEntry, back]);
});

test('Uninstall… whose turn gives nothing to put back (the plugin can’t be installed again): no Undo, though the record changed; with the row gone, the result is the Library header’s, and with an Undo its header Undo', async t => {
  const { onScreen } = lineWorld(t);
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, act: 'uninstall' as const, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  onScreen.mock.mockImplementation(() => element());
  turnFromLine(aim);
  await settled();
  await main.answer({ done: [step('claude-cli', 'remove', 'uninstalled', 'Uninstalled.')], before: { ...alphaEntry, except: ['copilot-cli'] }, back: [] });
  assert.equal(resultOn('claude-cli', { kind: 'skill', name: 'triage' }, aim)?.undo, undefined, 'no record-only Undo for an uninstall');
  // Nothing ran, though the record reads changed since: still no Undo (a line's record-only Undo is a turn's, never an uninstall's).
  const switches = entry.switches;
  entry.switches = { alpha: { entry: { ...alphaEntry, except: ['claude-cli'] } } } as unknown as typeof entry.switches;
  t.after(() => { entry.switches = switches; });
  turnFromLine(aim);
  await settled();
  await main.answer({ done: [], before: alphaEntry, back: [] });
  assert.equal(resultOn('claude-cli', { kind: 'skill', name: 'triage' }, aim)?.undo, undefined, 'nothing ran: still no Undo');
  entry.switches = switches;
  // Claude Code’s copy was the only one: its row goes, so the result and its Undo are the Library header’s.
  onScreen.mock.mockImplementation(() => null);
  turnFromLine(aim);
  await settled();
  await main.answer({ done: [step('claude-cli', 'remove', 'uninstalled', 'Uninstalled.')], before: alphaEntry, back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install' }] });
  assert.deepEqual([app.outcome?.page, app.outcome?.text, app.outcome?.act?.id], ['library', 'alpha: uninstalled from Claude Code.', 'outcome-undo']);
});

test('Put only <item> here on Pi’s line: main gets Pi’s box ticked with that item alone, and the result names the item put there; the whole plugin’s placement keeps its own words', async t => {
  const { sent } = lineWorld(t);
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'pi-cli' as HarnessId, act: 'place' as const, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  turnFromLine({ ...aim, only: { kind: 'skill', key: 'triage' } });
  await settled();
  assert.equal(lineBusy('alpha', 'team', 'pi-cli'), 'Putting triage in Pi…');
  assert.deepEqual(sent[0]!.slice(2), ['let-in', 'pi-cli', '/home', { kind: 'skill', key: 'triage' }]);
  await main.answer({ done: [step('pi-cli', 'install-items', 'installed', '1 of its 3 skills is on in Pi.')], before: alphaEntry, back: [] });
  assert.equal(app.outcome?.text, 'triage: put in Pi.');
  turnFromLine(aim);
  await settled();
  assert.deepEqual(sent[1]!.slice(2), ['let-in', 'pi-cli', '/home', undefined]);
  await main.answer({ done: [step('pi-cli', 'install-items', 'installed', '3 skills are on in Pi.')], before: alphaEntry, back: [] });
  assert.equal(app.outcome?.text, 'alpha: 3 skills are on in Pi.');
  turnFromLine({ ...aim, only: { kind: 'skill', key: 'triage' } });
  await settled();
  await main.answer({ done: [step('pi-cli', 'install-items', 'held', 'triage: Pi has a skill of its own by that name.')], before: alphaEntry, back: [] });
  assert.equal(app.outcome?.text, 'Not put in Pi: triage: Pi has a skill of its own by that name.');
});

test('A line’s result says every note and failure of its tool: an install whose copy placed alone couldn’t go yet, and a Put only whose cleanup failed too', async t => {
  lineWorld(t);
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  turnFromLine(aim);
  await settled();
  const note = 'triage: Central Knot’s copy is still there. The next sync takes it out.';
  await main.answer({ done: [{ ...step('copilot-cli', 'remove', 'installed', 'Installed.'), action: 'install' as const, report: { ...step('copilot-cli', 'remove', 'installed', 'Installed.').report, notes: [note] } }], before: alphaEntry, back: [] });
  assert.match(app.outcome?.text ?? '', /^alpha: installed in Copilot CLI\..* triage: Central Knot’s copy is still there\. The next sync takes it out\.$/);
  turnFromLine({ ...aim, act: 'place', only: { kind: 'skill', key: 'triage' } });
  await settled();
  await main.answer({ done: [step('copilot-cli', 'install-items', 'held', 'triage: Copilot CLI reads yours from the shared skills folder.'),
    { ...step('copilot-cli', 'install-items', 'held', 'triage: it couldn’t be removed.'), action: 'items-back' as const, report: { ...step('copilot-cli', 'install-items', 'held', '').report, outcome: 'failed' as const, message: 'triage: it couldn’t be removed.' } }], before: alphaEntry, back: [] });
  assert.equal(app.outcome?.text, 'Not put in Copilot CLI: triage: Copilot CLI reads yours from the shared skills folder. triage: it couldn’t be removed.');
});

test('A line’s Undo that didn’t finish (an install’s Undo whose copy placed alone isn’t back) says what it did and offers Undo the rest, which sends what is left', async t => {
  const { onScreen } = lineWorld(t);
  onScreen.mock.mockImplementation(() => element());
  const undone: unknown[][] = [], back = [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli' as HarnessId, action: 'remove' as const }];
  const failedRemove = { ...step('copilot-cli', 'remove', 'uninstalled', ''), report: { ...step('copilot-cli', 'remove', 'uninstalled', '').report, outcome: 'failed' as const, message: 'Uninstalled from Copilot CLI, but what was put there alone isn’t back yet: triage: can’t write there.' } };
  t.mock.method(api, 'undoPluginTurn', async (...args: unknown[]) => { undone.push(args); return { done: undone.length === 1 ? [failedRemove] : [step('copilot-cli', 'remove', 'uninstalled', 'Uninstalled.')] }; });
  const aim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli' as HarnessId, act: 'install' as const, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  turnFromLine(aim);
  await settled();
  await main.answer({ done: [{ ...step('copilot-cli', 'remove', 'installed', 'Installed.'), action: 'install' as const }], before: alphaEntry, back });
  resultOn('copilot-cli', { kind: 'skill', name: 'triage' }, aim)!.undo!();
  await settled();
  const said = resultOn('copilot-cli', { kind: 'skill', name: 'triage' }, aim);
  assert.doesNotMatch(said?.words ?? '', /Nothing changed/);
  assert.match(said?.words ?? '', /isn’t back yet/);
  assert.deepEqual([said?.rest, typeof said?.undo], [true, 'function']);
  said!.undo!();
  await settled();
  assert.deepEqual(undone[1]!.slice(1, 4), ['alpha', alphaEntry, back]);
});

test('Plugin click words, single-item lines, and Library plugin lines share one "<plugin>: <verb> ..." / "<item>: put in <Tool>." form while keeping failure and no-op wording', async t => {
  const { resultSentence } = await import('../src/pluginplan.ts');
  const { onScreen } = lineWorld(t);
  onScreen.mock.mockImplementation(() => element());

  // 1. clickWords on list row: verb and tools without repeating plugin name, and "<item>: put in <Tool>.", failures/no-ops preserved.
  turnPlugin(entry, 'alpha', 'keep-out', 'claude-cli');
  await settled();
  await main.answer({ done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: report('plugin-off', 'Turned off.') }], before: null, back: [] });
  assert.equal(words('alpha'), 'Turned off in Claude Code.');

  // 2. onlyLines through turnPlugin + lastLines/resultSentence: "<item>: put in <Tool>."
  closeRun();
  turnPlugin(entry, 'alpha', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage' });
  await settled();
  await main.answer({ done: [step('pi-cli', 'install-items', 'installed', '1 of its 3 skills is on in Pi.')], before: null, back: [] });
  assert.equal(words('alpha'), 'triage: put in Pi.');
  assert.equal(resultSentence(lastLines(), false), 'triage: put in Pi.');

  // 3. runLine: uninstall, keep-out (with also), place, only, install, while preserving failure and already wording.
  const baseAim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };
  turnFromLine({ ...baseAim, act: 'uninstall' });
  await settled();
  await main.answer({ done: [step('claude-cli', 'remove', 'uninstalled', 'Uninstalled.')], before: alphaEntry, back: [] });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: uninstalled from Claude Code.');

  turnFromLine({ ...baseAim, act: 'keep-out' });
  await settled();
  await main.answer({ done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: report('plugin-off', 'Turned off.') }], before: alphaEntry, back: [] });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: turned off in Claude Code.');

  turnFromLine({ ...baseAim, tool: 'pi-cli', act: 'place', only: { kind: 'skill', key: 'triage' } });
  await settled();
  await main.answer({ done: [step('pi-cli', 'install-items', 'installed', '1 of its 3 skills is on in Pi.')], before: alphaEntry, back: [] });
  assert.equal(resultOn('pi-cli', baseAim.item, baseAim)?.words, 'triage: put in Pi.');

  turnFromLine({ ...baseAim, tool: 'pi-cli', act: 'place' });
  await settled();
  await main.answer({ done: [step('pi-cli', 'install-items', 'installed', '3 skills are on in Pi.')], before: alphaEntry, back: [] });
  assert.equal(resultOn('pi-cli', baseAim.item, baseAim)?.words, 'alpha: 3 skills are on in Pi.');

  turnFromLine({ ...baseAim, act: 'install' });
  await settled();
  await main.answer({ done: [{ ...step('claude-cli', 'remove', 'installed', 'Installed.'), action: 'install' as const }], before: alphaEntry, back: [] });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: installed in Claude Code.');

  // Failure & already wording preserved.
  turnFromLine({ ...baseAim, tool: 'pi-cli', act: 'place', only: { kind: 'skill', key: 'triage' } });
  await settled();
  await main.answer({ done: [step('pi-cli', 'install-items', 'held', 'Pi has its own triage.')], before: alphaEntry, back: [] });
  assert.equal(resultOn('pi-cli', baseAim.item, baseAim)?.words, 'Not put in Pi: Pi has its own triage.');
});

test('Marketplace row click notes match header verbs, tools, no-ops and partial results without plugin name, and stay silent when header already shows that one plugin with Undo', async () => {
  start();
  // 1. Single plugin click in Pi with Undo: clickWords uses item verb without plugin name, and clickNote suppresses duplicate on the row.
  turnPlugin(entry, 'alpha', 'let-in', 'pi-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', message: '1 skill is on in Pi.', runs: [], changed: true } }],
    before: null,
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }],
  });
  assert.deepEqual(clickWords(clickOn('/market', 'alpha')!), { text: 'Items were put in Pi.', failed: false });
  assert.equal(clickNote(entry, 'alpha', true), null, 'row repeats nothing while header already shows that single plugin with Undo');

  // 2. Paired clicks on two plugins: both rows show their own exact outcome and verb without plugin name.
  turnPlugin(entry, 'gamma', 'let-in', 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'gamma', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } }],
    before: null,
    back: [{ source: '/market', marketName: 'team', plugin: 'gamma', tool: 'claude-cli', action: 'remove' }],
  });
  assert.equal(textOf(clickNote(entry, 'alpha', true)!), 'Items were put in Pi.');
  assert.equal(textOf(clickNote(entry, 'gamma', true)!), 'Installed in Claude Code.');

  // 3. Partial whole-plugin On (Claude Code refuses, Pi & OpenCode succeed): names both tools (not "2 tools") and marks partial failure.
  closeRun();
  turnPlugin(entry, 'gamma', 'on');
  await settled();
  await main.answer({
    done: [
      { source: '/market', marketName: 'team', plugin: 'gamma', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', message: 'Refused.', runs: [] } },
      { source: '/market', marketName: 'team', plugin: 'gamma', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', message: 'Put in Pi.', runs: [], changed: true } },
      { source: '/market', marketName: 'team', plugin: 'gamma', tool: 'opencode-cli', action: 'install-items', report: { tool: 'opencode-cli', outcome: 'installed', message: 'Put in OpenCode.', runs: [], changed: true } },
    ],
    before: null,
    back: [],
  });
  assert.deepEqual(clickWords(clickOn('/market', 'gamma')!), { text: 'Items were put in Pi and OpenCode, not in Claude Code.', failed: true });

  // 4. Unchanged report is reported as already so, not as a change.
  closeRun();
  turnPlugin(entry, 'alpha', 'let-in', 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Already installed.', runs: [], changed: false } }],
    before: null,
    back: [],
  });
  assert.deepEqual(clickWords(clickOn('/market', 'alpha')!), { text: 'Already in Claude Code.', failed: false });

  // 5. Same-tool success plus another step failing in that tool keeps the success alongside the problem.
  closeRun();
  turnPlugin(entry, 'alpha', 'on');
  await settled();
  await main.answer({
    done: [
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
      { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'skill-off', skill: 'triage', report: { tool: 'claude-cli', outcome: 'failed', message: 'Blocked.', runs: [] } },
    ],
    before: null,
    back: [],
  });
  assert.deepEqual(clickWords(clickOn('/market', 'alpha')!), { text: 'Installed in Claude Code, with a problem in Claude Code.', failed: true });
});

test('Library row uninstall uses the header uninstall line for deleted saved options, unknown record state, and unchanged outcome', async t => {
  const { onScreen } = lineWorld(t);
  onScreen.mock.mockImplementation(() => element());
  const baseAim = { home: '/home', source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli' as HarnessId, item: { kind: 'skill' as const, name: 'triage' }, page: 'library' as const };

  turnFromLine({ ...baseAim, act: 'uninstall' });
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', deleted: true, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } }],
    before: alphaEntry,
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: true }],
  });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: uninstalled from Claude Code; its saved options were deleted.');

  turnFromLine({ ...baseAim, act: 'uninstall' });
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', deleted: 'unknown', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } }],
    before: alphaEntry,
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', deleted: 'unknown' }],
  });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: uninstalled from Claude Code; its record couldn’t be read, so it isn’t known whether its saved options are still there.');

  turnFromLine({ ...baseAim, act: 'uninstall' });
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Not installed.', runs: [], changed: false } }],
    before: alphaEntry,
    back: [],
  });
  assert.equal(resultOn('claude-cli', baseAim.item, baseAim)?.words, 'alpha: wasn’t installed in Claude Code.');
});

test('headerCovers checks only the header drawn on this page (never suppressing a marketplace row for a tool tab’s header) and hides single-plugin rows already shown without Undo', async () => {
  const { clickNote } = await import('../src/pluginparts.ts');
  const { closeRun } = await import('../src/pluginstate.ts');
  start();

  // 1. Act on Claude Code's Plugins tab (click.place === 'claude-cli'), then switch to Plugin marketplaces: the marketplace header has no result, so the row shows its result.
  app.home!.sync.managed = ['claude-cli', 'pi-cli'];
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  turnPlugin(entry, 'alpha', 'off', 'claude-cli');
  assert.equal(clickOn('/market', 'alpha')?.place, 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', message: 'Turned off.', runs: [], changed: true } }],
    before: alphaEntry,
    back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'plugin-on' }],
  });
  app.page = 'plugins';
  const crossPageNote = clickNote(entry, 'alpha', true);
  assert.ok(crossPageNote, 'marketplace row does not hide behind another page’s header');
  assert.equal(textOf(crossPageNote!), 'Turned off in Claude Code.');

  // 2. Single-plugin failure on Plugin marketplaces with NO Undo: header shows it on this page, so the row does not repeat it.
  closeRun();
  turnPlugin(entry, 'gamma', 'let-in', 'claude-cli');
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'gamma', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', message: 'Refused install.', runs: [] } }],
    before: null,
    back: [],
  });
  assert.equal(clickNote(entry, 'gamma', true), null, 'single-plugin header result without Undo is not repeated on the row');
});

test('Queued Library switches hitting the same stale marketplace deduplicate advice once and do not count it as a reason', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'alpha' }, { kind: 'skills', key: 'beta' }]);
  const prev = (api as Record<string, unknown>).installPlugin;
  (api as Record<string, unknown>).installPlugin = async (_src: string, _name: string, plugin: string) => ({
    reports: [{ tool: 'claude-cli' as const, outcome: 'failed' as const, staleMarketplace: true as const, message: `Not installed. Plugin "${plugin}" not found.`, runs: [] }],
  });
  t.after(() => { if (prev === undefined) delete (api as Record<string, unknown>).installPlugin; else (api as Record<string, unknown>).installPlugin = prev; });
  const advice = 'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.';
  for (const name of ['alpha', 'beta']) {
    queueClick({ kind: 'skills', key: name, on: true }, name, () => ({
      kind: 'skills', items: [name], rows: [{ kind: 'skills', key: name }], changes: [], said: `${name} is on.`, pluginsOnly: true,
      plugins: { ops: [{ source: '/market', marketName: 'team', plugin: name, tool: 'claude-cli', action: 'install' }] },
    }), () => false);
  }
  await settled();
  app.shownWhole = undefined;
  const folded = listResult();
  assert.equal(textOf(findById(folded[1], 'problems-show-all')), 'Show all 2 reasons', 'folded queued Library result counts only the 2 failures, not advice');
  assert.ok(textOf(folded[1]).startsWith(advice), 'folded queued Library result shows stale advice first');
  app.shownWhole = app.outcome;
  const whole = listResult();
  assert.equal(textOf(findById(whole[0], 'problems-show-all')), 'Show less', 'Show less sits in Row 1 on expanded Library result');
  assert.equal(textOf(whole[1]).split(advice).length - 1, 1, `queued Library clicks emit stale advice once, got: ${textOf(whole[1])}`);
  app.shownWhole = undefined;
});

test('Queued Library install that fails after leaving the Library announces stale-marketplace advice too', async t => {
  onLibrary();
  homeWith(t, [{ kind: 'skills', key: 'alpha' }]);
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const prev = (api as Record<string, unknown>).installPlugin;
  (api as Record<string, unknown>).installPlugin = async (_src: string, _name: string, plugin: string) => {
    await gate;
    return { reports: [{ tool: 'claude-cli' as const, outcome: 'failed' as const, staleMarketplace: true as const, message: `Not installed. Plugin "${plugin}" not found.`, runs: [] }] };
  };
  t.after(() => { if (prev === undefined) delete (api as Record<string, unknown>).installPlugin; else (api as Record<string, unknown>).installPlugin = prev; });
  queueClick({ kind: 'skills', key: 'alpha', on: true }, 'alpha', () => ({
    kind: 'skills', items: ['alpha'], rows: [{ kind: 'skills', key: 'alpha' }], changes: [], said: 'alpha is on.', pluginsOnly: true,
    plugins: { ops: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install' }] },
  }), () => false);
  app.page = 'settings';
  finish();
  await settled();
  assert.ok(app.said.text.includes('Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.'),
    `off-page announcement includes stale-marketplace advice, got: ${app.said.text}`);
});

test('undoLine preserves Undo the rest and remaining ops alongside the reread warning when refresh rejects after a partial Undo', async t => {
  const { viewWith, aim, told } = pluginLineWorld(t);
  t.mock.method(document, 'querySelector', () => lineDrawn(600));
  let failRefresh = false;
  t.mock.method(api, 'refresh', async () => { if (failRefresh) throw new Error('disk read failed'); return viewWith(true); });
  const opItems: PluginOp = { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'items-back', alone: true, tools: ['claude-cli'], writeIn: 'claude-cli', items: [] };
  const opInstall: PluginOp = { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install' };
  const opClean: PluginOp = { source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'cleanup-items', cleanup: 'tok-1' };
  const back: PluginOp[] = [opItems, opInstall, opClean];
  const undoSent: PluginOp[][] = [];
  t.mock.method(api, 'undoPluginTurn', async (_s: string, _p: string, _b: unknown, ops: PluginOp[]) => {
    undoSent.push(ops);
    if (undoSent.length === 1) {
      return {
        done: [
          { ...opItems, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Removed.', runs: [], changed: true } },
          { ...opInstall, report: { tool: 'claude-cli', outcome: 'failed', message: 'Install timed out.', runs: [], changed: false } },
        ],
      };
    }
    return {
      done: [
        { ...opInstall, report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
        { ...opClean, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Removed.', runs: [], changed: true } },
      ],
    };
  });

  const taAim = { ...aim('alpha'), tool: 'claude-cli' as HarnessId, act: 'take-apart' as const };
  turnFromLine(taAim);
  await settled();
  await main.answer({
    done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } }],
    before: { id: 'e-alpha', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] },
    back,
  });
  await settled();
  assert.equal(told()?.act?.label, 'Undo');

  failRefresh = true;
  app.outcome!.act!.run();
  await settled();
  const afterPartial = app.outcome;
  assert.ok(afterPartial, 'partial Undo with failed refresh still publishes outcome instead of dropping it');
  assert.equal(afterPartial!.act?.label, 'Undo the rest', 'Undo the rest is preserved despite failed refresh');
  assert.match(afterPartial!.text, /The page couldn’t be read again after it: Refresh shows where things stand\./);

  failRefresh = false;
  afterPartial!.act!.run();
  await settled();
  assert.equal(undoSent.length, 2);
  assert.deepEqual(undoSent[1]!.map(op => op.action), ['install', 'cleanup-items'], 'Undo the rest retries only remaining unsettled ops');
  assert.equal(told()?.act, undefined, 'retry settles remaining ops and clears Undo the rest');
});

test('Synchronous header fallback draws the new header outcome before placing focus', async t => {
  const { viewWith, installed, aim } = pluginLineWorld(t);
  t.mock.method(api, 'refresh', async () => viewWith(true));
  // Line is scrolled out of sight so sayResult falls back synchronously to the header.
  t.mock.method(document, 'querySelector', () => lineDrawn(600));
  let headerRenderedWithUndo = false;
  setRenderer(() => { headerRenderedWithUndo = app.outcome?.act?.id === 'outcome-undo'; });
  t.after(() => setRenderer(() => {}));
  let undoRenderedWhenFocusPlaced: boolean | undefined;
  turnFromLine(aim('alpha'), {
    focusTarget: {
      allowBody: true,
      to: where => {
        if (where === 'header') undoRenderedWhenFocusPlaced = headerRenderedWithUndo;
        return ['outcome-undo', 'outcome-dismiss'];
      },
    },
  });
  await settled();
  await main.answer(installed('alpha'));
  await settled();
  assert.equal(undoRenderedWhenFocusPlaced, true, 'header with new #outcome-undo must be rendered BEFORE focus placement runs');
});
