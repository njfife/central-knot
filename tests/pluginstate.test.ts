// Bulk plugin turn & Undo unit tests (pluginstate.ts turnPluginsBulk / undoLast / retire, pluginstatus.ts bulkPluginCheck):
// per-direction eligibility, skipped rows, sequential turn accumulation, record-only restores, partial failures,
// home-wide stops & exceptions with unreached rows, reverse-order Undo with "Undo the rest", and stale Undo retirement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';
import type { ActionReport, HarnessId, MarketplaceView, PluginTurn, PluginTurnResult, PluginsView } from '../src/types.ts';
import type { PluginEntry } from '../src/pluginrecord.ts';
import type { PluginOp } from '../src/pluginplan.ts';

let renderedRoot: FakeNode | null = null;
const api: Record<string, (...args: unknown[]) => unknown> = {};
installDom(new Proxy(api, { get: (target, name) => target[name as string] }), {
  userAgent: 'Linux',
  byId: id => (renderedRoot ? findById(renderedRoot, id) : undefined),
});

const { busy, leaveResults, readAgain, setRenderer, showPage, state, tell } = await import('../src/app.ts');
const { clickList } = await import('../src/clicklist.ts');
const { ACTIVITIES, activeSelect, addMarketplace, browse, catalogInstallState, clearNotice, closeRun, declineMarketplace, endListNews, forgetMarketplace, harnessInstallId, harnessSwitchId, installCatalogPlugin, loadPlugins, market, marketWhere, onOpenAvailable, overRun, pluginLabel, resetMarket, retire, startPluginSelect, turnPlugin, turnPluginsBulk, undoLabel, undoLast, undoOps, canUndo, lastLines } = await import('../src/pluginstate.ts');
const { pluginsPage, pluginsResult } = await import('../src/pluginspage.ts');
const { goHarness } = await import('../src/harnesspage.ts');
const { bulkPluginCheck, catalogInstallPlan, ONLY_INSTRUCTIONS, recordUnread, toolNow } = await import('../src/pluginstatus.ts');
const { catalogDocs } = await import('../src/searchdocs.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { makeElement } = await import('./domstub.ts');

const baseHome = (tools: HarnessId[]) => ({
  home: '/tmp/h',
  label: 'h',
  readId: 1,
  mode: 'custom' as const,
  sync: { managed: tools, present: tools, access: { allowed: true }, gate: { state: 'open' } },
  snapshots: tools.map(harness => ({ harness, detection: 'Installed', probe: { version: '1.0.0' }, root: `/tmp/h/.${harness}`, skills: [], issues: [] })),
  skills: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  mcp: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  agents: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  pluginItems: [],
  profiles: { profiles: [], plugins: [] },
});

const okReport = (tool: HarnessId, outcome: ActionReport['outcome'], changed = true): ActionReport => ({ tool, outcome, message: `${outcome}.`, runs: [], changed });
const failReport = (tool: HarnessId, message: string): ActionReport => ({ tool, outcome: 'failed', message, runs: [] });
const makeEntry = (plugin: string, on: boolean, except: HarnessId[] = []): PluginEntry => ({ id: `id-${plugin}`, source: '/markets/team', marketName: 'team', plugin, on, except });

function setupWorld(entry: MarketplaceView, tools: HarnessId[] = ['claude-cli', 'codex-cli']) {
  resetMarket();
  setRenderer(() => {});
  state.page = 'plugins';
  state.visit = 1;
  state.busy = undefined;
  state.outcome = undefined;
  state.home = baseHome(tools) as unknown as typeof state.home;
  const view = {
    home: '/tmp/h', tools, clis: Object.fromEntries(tools.map(t => [t, true])),
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces: [entry],
  } as unknown as PluginsView;
  putPageData(market.read, view);
  return view;
}

function attachSwitches(view: PluginsView, entry: MarketplaceView, entries: Record<string, { on: boolean; except: HarnessId[] } | undefined>): MarketplaceView {
  return {
    ...entry,
    switches: Object.fromEntries(entry.plugins.map(plugin => {
      const rec = entries[plugin.name];
      return [plugin.name, {
        ...(rec ? { entry: rec } : {}),
        tools: Object.fromEntries(view.tools.map(tool => [tool, owedTo(rec, tool, toolNow(view, entry, plugin.name, tool, plugin.components, false), view.tools)])),
      }];
    })),
  };
}

test('bulkPluginCheck computes per-direction eligibility, skips true no-ops, allows Off on On-record with no active copies, and guards instructions-only by direction', () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'off-plugin', description: 'Off.' },
      { name: 'on-empty', description: 'On record, no active copies.' },
      { name: 'found-plugin', description: 'Installed externally.' },
      { name: 'notes-uninstalled', description: 'Only instructions.', onlyInstructions: true },
      { name: 'notes-active', description: 'Only instructions, externally installed.', onlyInstructions: true },
      { name: 'notes-on-record', description: 'Only instructions, On record.', onlyInstructions: true },
    ],
    states: {
      'off-plugin': {},
      'on-empty': {},
      'found-plugin': { 'claude-cli': { state: 'installed', path: '/tmp/f' } },
      'notes-uninstalled': {},
      'notes-active': { 'claude-cli': { state: 'installed', path: '/tmp/na' } },
      'notes-on-record': {},
    },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {
    'on-empty': { on: true, except: [] },
    'notes-on-record': { on: true, except: [] },
  });
  const byName = (name: string) => entry.plugins.find(p => p.name === name)!;

  assert.deepEqual(bulkPluginCheck(view, entry, byName('off-plugin'), true, false), { takes: true });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('off-plugin'), false, false), { takes: false, already: true });

  // On record with NO active copies: On is already-on, Off STILL takes it!
  assert.deepEqual(bulkPluginCheck(view, entry, byName('on-empty'), true, false), { takes: false, already: true });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('on-empty'), false, false), { takes: true });

  // Externally installed (found): both On (add) and Off can act.
  assert.deepEqual(bulkPluginCheck(view, entry, byName('found-plugin'), true, false), { takes: true });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('found-plugin'), false, false), { takes: true });

  // Instructions-only uninstalled: On blocked, Off already off.
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-uninstalled'), true, true), { takes: false, cant: ONLY_INSTRUCTIONS });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-uninstalled'), false, true), { takes: false, already: true });

  // Instructions-only externally active: On (Add) blocked, Off allowed!
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-active'), true, true), { takes: false, cant: ONLY_INSTRUCTIONS });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-active'), false, true), { takes: true });

  // Instructions-only On record: On already-on, Off allowed!
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-on-record'), true, true), { takes: false, already: true });
  assert.deepEqual(bulkPluginCheck(view, entry, byName('notes-on-record'), false, true), { takes: true });
});

test('turnPluginsBulk runs sequentially (choosing add for found), combines one result with skipped explanations, and Undo reverses in reverse plugin order', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'alpha', description: 'Alpha.' },
      { name: 'beta', description: 'Beta (found in Claude).' },
      { name: 'gamma', description: 'Gamma (already On).' },
      { name: 'notes-active', description: 'Instructions-only active.', onlyInstructions: true },
    ],
    states: {
      alpha: {},
      beta: { 'claude-cli': { state: 'installed', path: '/tmp/b' } },
      gamma: { 'claude-cli': { state: 'installed', path: '/tmp/g' } },
      'notes-active': { 'claude-cli': { state: 'installed', path: '/tmp/n' } },
    },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, { gamma: { on: true, except: [] } });
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const turnCalls: [string, string, PluginTurn][] = [];
  const undoCalls: [string, string, PluginEntry | null, PluginOp[]][] = [];
  let refreshes = 0;

  api.turnPlugin = async (source: unknown, plugin: unknown, what: unknown): Promise<PluginTurnResult> => {
    turnCalls.push([source as string, plugin as string, what as PluginTurn]);
    const tool: HarnessId = plugin === 'beta' ? 'codex-cli' : 'claude-cli';
    return {
      done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool, action: 'install', report: okReport(tool, 'installed', true) }],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool, action: 'remove' }],
    };
  };
  api.undoPluginTurn = async (source: unknown, plugin: unknown, before: unknown, back: unknown) => {
    undoCalls.push([source as string, plugin as string, before as PluginEntry | null, back as PluginOp[]]);
    const op = (back as PluginOp[])[0]!;
    return { done: [{ ...op, report: okReport(op.tool, 'uninstalled', true) }] };
  };
  api.refresh = async () => { refreshes++; return state.home; };
  api.plugins = async () => market.view;

  try {
    await turnPluginsBulk(entry, entry.plugins, true);

    // alpha uses 'on', beta (found in Claude) uses 'add'; gamma (already on) and notes-active (instructions-only) skipped!
    assert.deepEqual(turnCalls, [
      ['/markets/team', 'alpha', 'on'],
      ['/markets/team', 'beta', 'add'],
    ]);
    assert.equal(refreshes, 1, 'refreshes home once after bulk run');
    assert.equal(canUndo(), true);
    assert.equal(undoLabel(), 'Undo');

    // Combined header result names both changed plugins, skipped tail, and ineligible note in problem band.
    const header = pluginsResult() as unknown as FakeNode[];
    const row1 = textOf(findById(header[0], 'plugins-result'));
    assert.match(row1, /alpha: installed in Claude Code; beta: installed in Codex\./);
    assert.match(row1, /1 was already on\. 1 not turned on\./);
    assert.ok(findById(header[0], 'plugins-undo'), 'single Undo button offered');
    assert.match(textOf(header[1]), /notes-active: No tool reads these files by itself/);

    // One Undo reverses beta FIRST, then alpha (reverse plugin order)!
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(undoCalls.map(([s, p, b, ops]) => [s, p, b, ops.map(o => `${o.tool}:${o.action}`)]), [
      ['/markets/team', 'beta', null, ['codex-cli:remove']],
      ['/markets/team', 'alpha', null, ['claude-cli:remove']],
    ]);
    assert.equal(canUndo(), false, 'Undo cleared once all reversed');
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Bulk Off handles record-only restores (back: []), partial Undo keeps unfinished ops AND stopped record-only restores for "Undo the rest", and retire() clears stale batch Undo', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'rec-only', description: 'On record with no active copies.' },
      { name: 'both-tools', description: 'Installed in Claude and Codex.' },
    ],
    states: {
      'rec-only': {},
      'both-tools': { 'claude-cli': { state: 'installed', path: '/tmp/c' }, 'codex-cli': { state: 'installed', path: '/tmp/x' } },
    },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {
    'rec-only': { on: true, except: [] },
    'both-tools': { on: true, except: [] },
  });
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const recBefore = makeEntry('rec-only', true);
  const bothBefore = makeEntry('both-tools', true);
  const undoCalls: [string, PluginOp[]][] = [];
  let undoRound = 0;

  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
    if (plugin === 'rec-only') return { done: [], before: recBefore, back: [], recorded: true };
    return {
      done: [
        { source: source as string, marketName: 'team', plugin: 'both-tools', tool: 'claude-cli', action: 'plugin-off', report: okReport('claude-cli', 'plugin-off', true) },
        { source: source as string, marketName: 'team', plugin: 'both-tools', tool: 'codex-cli', action: 'plugin-off', report: okReport('codex-cli', 'plugin-off', true) },
      ],
      before: bothBefore,
      back: [
        { source: source as string, marketName: 'team', plugin: 'both-tools', tool: 'codex-cli', action: 'plugin-on' },
        { source: source as string, marketName: 'team', plugin: 'both-tools', tool: 'claude-cli', action: 'plugin-on' },
      ],
    };
  };
  api.undoPluginTurn = async (_source: unknown, plugin: unknown, _before: unknown, back: unknown) => {
    const ops = back as PluginOp[];
    undoCalls.push([plugin as string, ops]);
    undoRound++;
    if (undoRound === 1) {
      // Reverse order: both-tools runs first; codex succeeds, claude fails!
      return {
        done: [
          { ...ops[0]!, report: okReport('codex-cli', 'plugin-on', true) },
          { ...ops[1]!, report: failReport('claude-cli', 'Claude CLI failed.') },
        ],
      };
    }
    if (undoRound === 2) {
      // rec-only runs second and stops with a home-wide refusal!
      return { stopped: 'Writing isn’t allowed here.', done: [] };
    }
    // Second Undo ("Undo the rest"): runs ONLY both-tools's failed claude-cli op, then rec-only!
    return { done: ops.map(op => ({ ...op, report: okReport(op.tool, 'plugin-on', true) })) };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    await turnPluginsBulk(entry, entry.plugins, false);
    assert.equal(canUndo(), true);
    assert.ok(lastLines().some(line => line.plugin === 'rec-only' && line.ok), 'record-only Off appears in result lines');

    // First Undo: both-tools partly fails (codex ok, claude fails), rec-only stops.
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(canUndo(), true, 'remaining unfinished op + stopped record-only restore keep Undo available');
    assert.equal(undoLabel(), 'Undo the rest');

    // Second Undo ("Undo the rest"): retries ONLY both-tools claude-cli AND rec-only (never re-runs codex-cli!).
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(undoCalls.slice(2).map(([p, ops]) => [p, ops.map(o => o.tool)]), [
      ['both-tools', ['claude-cli']],
      ['rec-only', []],
    ]);
    assert.equal(canUndo(), false, 'all remaining items undone');

    // Record-only batch alone: retiring that batch member retires its stale Undo!
    await turnPluginsBulk(entry, [entry.plugins[0]!], false);
    assert.equal(canUndo(), true, 'record-only turn alone still offers Undo');
    retire('rec-only');
    assert.equal(canUndo(), false, 'retire() clears stale batch Undo even for record-only member');
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Bulk run handles home-wide stop and thrown exception: keeps earlier reversals, counts attempted refusals as failures, marks unattempted unreached, refreshes once', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'first', description: 'First.' },
      { name: 'second', description: 'Second.' },
      { name: 'third', description: 'Third.' },
    ],
    states: { first: {}, second: {}, third: {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  let refreshes = 0;
  let mode: 'stop' | 'throw' = 'stop';
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
    if (plugin === 'first') {
      return {
        done: [{ source: source as string, marketName: 'team', plugin: 'first', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
        before: null,
        back: [{ source: source as string, marketName: 'team', plugin: 'first', tool: 'claude-cli', action: 'remove' }],
      };
    }
    if (plugin === 'second') {
      if (mode === 'throw') throw new Error('IPC closed');
      return { stopped: 'Writing isn’t allowed here.', done: [] };
    }
    throw new Error('third must not run after stop/exception');
  };
  api.refresh = async () => { refreshes++; return state.home; };
  api.plugins = async () => market.view;

  try {
    // 1. Home-wide stop on second -> keeps first's reversal, second is failure, third is unreached, refreshes once.
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(refreshes, 1);
    assert.equal(canUndo(), true, 'earlier reversal for first kept');
    assert.deepEqual(market.lastRun?.unreached, [{ source: '/markets/team', plugin: 'third' }]);
    assert.ok(lastLines().some(line => line.plugin === 'first' && line.ok), 'first success shown');
    assert.ok(lastLines().some(line => line.plugin === 'second' && !line.ok), 'second refusal counted as failure');
    const stopHeader = pluginsResult() as unknown as FakeNode[];
    assert.match(textOf(findById(stopHeader[0], 'plugins-result')), /2 of 3 didn’t go through in every tool: second and third\. first: installed in Claude Code\./);

    // 2. Thrown exception on second -> same guarantees!
    mode = 'throw';
    refreshes = 0;
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(refreshes, 1);
    assert.equal(canUndo(), true, 'earlier reversal kept on exception');
    assert.deepEqual(market.lastRun?.unreached, [{ source: '/markets/team', plugin: 'third' }]);
    assert.ok(lastLines().some(line => line.plugin === 'second' && !line.ok), 'exception on second counted as failure');
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Bulk Off retains record reversal when externally installed plugin (before: null) fails tool disable and writes a new Off record', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'ext-kit', description: 'Externally installed, no prior record.' }],
    states: { 'ext-kit': { 'claude-cli': { state: 'installed', path: '/tmp/ext' } } },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const undoCalls: unknown[][] = [];
  api.turnPlugin = async (source: unknown): Promise<PluginTurnResult> => ({
    done: [{ source: source as string, marketName: 'team', plugin: 'ext-kit', tool: 'claude-cli', action: 'plugin-off', report: failReport('claude-cli', 'CLI refused.') }],
    before: null,
    back: [],
    recorded: true,
  });
  api.undoPluginTurn = async (...args: unknown[]) => {
    undoCalls.push(args);
    return { done: [] };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    await turnPluginsBulk(entry, entry.plugins, false);
    assert.equal(canUndo(), true, 'new Off record (before: null, back: []) still keeps Undo available');
    assert.equal(lastLines().some(line => line.plugin === 'ext-kit' && line.ok), false, 'failed disable is not reported as a record-only success');

    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(undoCalls, [['/markets/team', 'ext-kit', null, [], '/tmp/h']]);
    assert.equal(canUndo(), false);
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Bulk Turn on rechecks onlyInstructionsNow before each member so a detail read finishing mid-batch skips the newly classified plugin', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'first', description: 'Normal plugin.' },
      { name: 'late-notes', description: 'Remote plugin read during first.' },
    ],
    states: { first: {}, 'late-notes': {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const dispatched: string[] = [];
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
    dispatched.push(plugin as string);
    // Simulate a background pluginDetail completing for late-notes while first runs.
    market.details.set('/markets/team\u0000late-notes', {
      reading: false,
      value: {
        skills: [], commands: [], agents: [],
        instructions: [{ name: 'CLAUDE.md', description: '', text: 'Notes.', path: 'CLAUDE.md' }],
        onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      },
    });
    return {
      done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'remove' }],
    };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.deepEqual(dispatched, ['first'], 'late-notes was skipped before IPC dispatch');
    const header = pluginsResult() as unknown as FakeNode[];
    assert.match(textOf(findById(header[0], 'plugins-result')), /first: installed in Claude Code\. 1 not turned on\./);
    assert.match(textOf(header[1]), /late-notes: No tool reads these files by itself/);
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Per-member retire preserves unreached Harnesses Undo on home-wide stop, and retire() prunes only the retired member from a batch Undo', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'alpha', description: 'Alpha.' },
      { name: 'beta', description: 'Beta.' },
    ],
    states: { alpha: {}, beta: {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const undoCalls: string[] = [];
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
    if (plugin === 'alpha' && state.page === 'plugins' && canUndo('claude-cli')) {
      return { stopped: 'Writing isn’t allowed here.', done: [] };
    }
    return {
      done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'remove' }],
    };
  };
  api.undoPluginTurn = async (_source: unknown, plugin: unknown, _before: unknown, back: unknown) => {
    undoCalls.push(plugin as string);
    return { done: (back as PluginOp[]).map(op => ({ ...op, report: okReport(op.tool, 'uninstalled', true) })) };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    // 1. Seed a Harnesses tab Undo for beta, then run bulk Turn on [alpha, beta] that hits a home-wide stop on alpha.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    turnPlugin(entry, 'beta', 'let-in', 'claude-cli');
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(canUndo('claude-cli'), true, 'Harnesses tab holds beta Undo');

    state.page = 'plugins';
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(canUndo('claude-cli'), true, 'unreached beta kept its Harnesses tab Undo after home-wide stop on alpha');

    // 2. Run a clean 2-member batch [alpha, beta], then retire('alpha'): beta stays undoable and Undo runs ONLY for beta!
    retire('beta'); // clear Harnesses seed
    assert.equal(canUndo('claude-cli'), false);
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(canUndo('plugins'), true);
    assert.deepEqual(undoOps('plugins').map(op => op.plugin), ['alpha', 'beta']);

    retire('alpha');
    assert.equal(canUndo('plugins'), true, 'untouched beta keeps batch Undo after alpha is retired');
    assert.deepEqual(undoOps('plugins').map(op => op.plugin), ['beta']);

    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(undoCalls, ['beta'], 'Undo runs only for untouched batch member beta');
    assert.equal(canUndo('plugins'), false);
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Bulk Turn restores keyboard focus to #plugins-undo (or #plugins-select when no Undo renders), and Undo clears active Select mode', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', description: 'Alpha.' }],
    states: { alpha: {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const draw = () => {
    const host = makeElement('div');
    host.append(...pluginsResult(), pluginsPage());
    renderedRoot = host;
  };
  setRenderer(draw);
  draw();

  let failTurn = false;
  api.turnPlugin = async (source: unknown): Promise<PluginTurnResult> => {
    if (failTurn) return { stopped: 'Writing isn’t allowed here.', done: [] };
    return {
      done: [{ source: source as string, marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }],
    };
  };
  api.undoPluginTurn = async (_s: unknown, _p: unknown, _b: unknown, back: unknown) => ({
    done: (back as PluginOp[]).map(op => ({ ...op, report: okReport(op.tool, 'uninstalled', true) })),
  });
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    // 1. Successful bulk Turn on: focus lands on #plugins-undo.
    startPluginSelect(entry.source);
    draw();
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.ok(findById(renderedRoot!, 'plugins-undo')!.focused > 0, 'focus restored to #plugins-undo after bulk Turn');

    // 2. Re-enter Select mode, then click Undo of the previous result: Select mode exits cleanly!
    startPluginSelect(entry.source);
    assert.ok(activeSelect(entry), 'Select mode open before Undo');
    undoLast();
    assert.equal(activeSelect(entry), undefined, 'starting Undo clears Select mode immediately');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(findById(renderedRoot!, 'plugins-select')!.focused > 0, 'focus restored to #plugins-select after bulk Undo');

    // 3. Failed bulk Turn on (no Undo button rendered): focus falls back to #plugins-select!
    failTurn = true;
    startPluginSelect(entry.source);
    draw();
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(findById(renderedRoot!, 'plugins-undo'), undefined, 'no Undo button rendered on failed turn');
    assert.ok(findById(renderedRoot!, 'plugins-select')!.focused > 0, 'focus falls back to #plugins-select when no Undo button exists');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('catalogInstallPlan evaluates proposed On/Add rules (keep-outs, unread tools, Add leaving off copies alone, onlyInstructions, viewStopped)', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'fresh', description: 'Fresh.' },
      { name: 'kept-out-one', description: 'Kept out of Codex.' },
      { name: 'kept-out-all', description: 'Kept out everywhere.' },
      { name: 'found-with-off', description: 'In Claude, off in Codex.' },
      { name: 'off-copy-only', description: 'Recorded Off, installed off in Claude.' },
      { name: 'notes-only', description: 'Instructions only.', onlyInstructions: true },
    ],
    states: {
      fresh: {},
      'kept-out-one': {},
      'kept-out-all': {},
      'found-with-off': {
        'claude-cli': { state: 'installed', path: '/tmp/c' },
        'codex-cli': { state: 'installed', path: '/tmp/x', off: true },
      },
      'off-copy-only': {
        'claude-cli': { state: 'installed', path: '/tmp/o', off: true },
      },
      'notes-only': {},
    },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {
    'kept-out-one': { on: false, except: ['codex-cli'] },
    'kept-out-all': { on: false, except: ['claude-cli', 'copilot-cli', 'codex-cli'] },
    'off-copy-only': { on: false, except: ['copilot-cli', 'codex-cli'] },
  });
  const byName = (name: string) => entry.plugins.find(p => p.name === name)!;

  // Fresh plugin -> On across all 3 tools.
  const fresh = catalogInstallPlan(view, entry, byName('fresh'), false);
  assert.deepEqual(fresh, { canRun: true, what: 'on', targets: ['claude-cli', 'copilot-cli', 'codex-cli'], tip: 'Installs fresh in Claude Code, Copilot CLI and Codex. Undo reverses it.' });

  // Keep-out excludes Codex from tooltip targets.
  const keptOne = catalogInstallPlan(view, entry, byName('kept-out-one'), false);
  assert.deepEqual(keptOne, { canRun: true, what: 'on', targets: ['claude-cli', 'copilot-cli'], tip: 'Installs kept-out-one in Claude Code and Copilot CLI. Undo reverses it.' });

  // Kept out of every tool -> disabled with reason.
  assert.deepEqual(catalogInstallPlan(view, entry, byName('kept-out-all'), false), { canRun: false, reason: 'Kept out of every tool here.' });

  // Unread tool (has: 'unknown') is excluded from targets; if all wanted are unread, disabled with reason.
  const unreadEntry: MarketplaceView = {
    ...entry,
    switches: {
      ...entry.switches,
      fresh: {
        tools: {
          'claude-cli': { wanted: false, has: 'unknown', takes: true },
          'copilot-cli': { wanted: false, has: 'none', takes: true },
          'codex-cli': { wanted: false, has: 'unknown', takes: true },
        },
      },
    },
  };
  assert.deepEqual(catalogInstallPlan(view, unreadEntry, byName('fresh'), false),
    { canRun: true, what: 'on', targets: ['copilot-cli'], tip: 'Installs fresh in Copilot CLI. Undo reverses it.' });
  const allUnreadEntry: MarketplaceView = {
    ...entry,
    switches: {
      ...entry.switches,
      fresh: {
        tools: {
          'claude-cli': { wanted: false, has: 'unknown', takes: true },
          'copilot-cli': { wanted: false, has: 'unknown', takes: true },
          'codex-cli': { wanted: false, has: 'unknown', takes: true },
        },
      },
    },
  };
  const allUnread = catalogInstallPlan(view, allUnreadEntry, byName('fresh'), false);
  assert.equal(allUnread.canRun, false);
  assert.match((allUnread as { reason: string }).reason, /record of its plugins can’t be read now/);

  // foundIn nonempty -> uses 'add' and leaves Codex's off copy alone (only targets Copilot CLI!).
  const foundAdd = catalogInstallPlan(view, entry, byName('found-with-off'), false);
  assert.deepEqual(foundAdd, { canRun: true, what: 'add', targets: ['copilot-cli'], tip: 'Installs found-with-off in Copilot CLI. Undo reverses it.' });

  // On with an off copy (not Add) -> turns on Claude Code's off copy.
  const offCopyOn = catalogInstallPlan(view, entry, byName('off-copy-only'), false);
  assert.deepEqual(offCopyOn, { canRun: true, what: 'on', targets: ['claude-cli'], tip: 'Turns off-copy-only on in Claude Code. Undo reverses it.' });

  // Split tooltip: native installs + eligible item placements + enabling off copies, with known components vs unknown parts.
  const allSix: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const parts = (overrides: Partial<NonNullable<MarketplaceView['plugins'][number]['components']>>) => ({
    skills: 0, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [], ...overrides,
  });
  const splitBase: MarketplaceView = {
    source: '/markets/split', origins: ['central-knot'], name: 'split', kind: 'folder', sourceLabel: 'Folder: split',
    plugins: [
      { name: 'audit-kit', description: 'Audit.', components: parts({ skills: 1, hooks: true }) },
      { name: 'items-kit', description: 'Items.', components: parts({ skills: 2, agents: 1 }) },
      { name: 'mixed-kit', description: 'Mixed.', components: parts({ skills: 1, commands: 1 }) },
      { name: 'remote-kit', description: 'Remote.' },
    ],
    states: {
      'audit-kit': {},
      'items-kit': {},
      'mixed-kit': { 'claude-cli': { state: 'installed', path: '/p/mixed-kit', version: '1.0.0', off: true } },
      'remote-kit': {},
    },
  };
  const sixView = setupWorld(splitBase, allSix);
  const sixEntry = attachSwitches(sixView, splitBase, {
    'items-kit': { on: false, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'] },
    'mixed-kit': { on: false, except: ['codex-cli', 'opencode-cli', 'antigravity-cli'] },
    'remote-kit': { on: false, except: ['copilot-cli', 'opencode-cli'] },
  });
  const splitBy = (name: string) => sixEntry.plugins.find(p => p.name === name)!;
  assert.equal(
    (catalogInstallPlan(sixView, sixEntry, splitBy('audit-kit'), false) as { tip: string }).tip,
    'Installs audit-kit (1 skill and hooks) in Claude Code, Copilot CLI and Codex; puts its eligible items in Pi, OpenCode and Antigravity. Undo reverses it.',
  );
  assert.equal(
    (catalogInstallPlan(sixView, sixEntry, splitBy('items-kit'), false) as { tip: string }).tip,
    'Puts eligible items of items-kit (2 skills and 1 agent) in Pi and OpenCode. Undo reverses it.',
  );
  assert.equal(
    (catalogInstallPlan(sixView, sixEntry, splitBy('mixed-kit'), false) as { tip: string }).tip,
    'Installs mixed-kit (1 skill and 1 command) in Copilot CLI; turns it on in Claude Code; puts its eligible items in Pi. Undo reverses it.',
  );
  assert.equal(
    (catalogInstallPlan(sixView, sixEntry, splitBy('remote-kit'), false) as { tip: string }).tip,
    'Installs remote-kit in Claude Code and Codex; puts its eligible items in Pi and Antigravity. Undo reverses it.',
  );

  // Instructions-only blocked with ONLY_INSTRUCTIONS.
  assert.deepEqual(catalogInstallPlan(view, entry, byName('notes-only'), true), { canRun: false, reason: ONLY_INSTRUCTIONS });

  // Read-only view stopped.
  const ro = catalogInstallPlan({ ...view, canWrite: false, reason: 'Preview only.' }, entry, byName('fresh'), false);
  assert.deepEqual(ro, { canRun: false, reason: 'Preview only.' });
});

test('installCatalogPlugin gates on viewCurrent and exact source, reports partial failures, keeps Undo on record-only changes and failed refresh, and omits Undo on refusal/no-op', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'devkit', description: 'Dev kit.' }],
    states: { devkit: {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  const readyView = { ...view, marketplaces: [entry] };
  state.page = 'library';

  // Before viewCurrent() matches home.readId, catalogInstallState reports Reading and click is ignored.
  const turnCalls: unknown[][] = [];
  const undoCalls: unknown[][] = [];
  api.plugins = async () => readyView;
  api.refresh = async () => state.home;
  api.turnPlugin = async (...args: unknown[]) => { turnCalls.push(args); return { done: [] }; };
  api.undoPluginTurn = async (...args: unknown[]) => { undoCalls.push(args); return { done: [] }; };

  try {
    assert.deepEqual(catalogInstallState('/markets/team', 'devkit'), { canRun: false, reason: 'Reading marketplaces…' });
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(turnCalls.length, 0, 'blocked before viewCurrent()');

    // Warm view via loadPlugins for home.readId.
    await loadPlugins(false, state.home!.readId);
    assert.equal(catalogInstallState('/markets/team', 'devkit').canRun, true);
    // Different source with same marketplace name must NOT match!
    assert.deepEqual(catalogInstallState('/markets/other', 'devkit'), { canRun: false, reason: 'It is no longer listed here.' });
    await installCatalogPlugin('/markets/other', 'devkit');
    assert.equal(turnCalls.length, 0, 'wrong marketplace source is ignored');

    // 1. Partial failure: Claude succeeded, Codex failed -> reports BOTH success and failure, offers Undo.
    api.turnPlugin = async (...args: unknown[]): Promise<PluginTurnResult> => {
      turnCalls.push(args);
      return {
        done: [
          { source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) },
          { source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'install', report: failReport('codex-cli', 'CLI failed.') },
        ],
        before: null,
        back: [{ source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'remove' }],
      };
    };
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(state.outcome?.warn, true);
    assert.match(state.outcome?.text ?? '', /devkit: installed in Claude Code, not in Codex\./);
    assert.deepEqual(state.outcome?.reasons, ['Codex: CLI failed.']);
    assert.equal(state.outcome?.act?.label, 'Undo');

    // 2. Record-only change (back: [], before: null) AND refresh failure -> Undo is STILL offered and calls undoPluginTurn with back: []!
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({ done: [], before: null, back: [] });
    api.refresh = async () => { throw new Error('refresh boom'); };
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(state.outcome?.warn, true);
    assert.ok(state.outcome?.reasons?.some(r => String(r).includes('couldn’t be read again')), 'reports refresh failure');
    assert.equal(state.outcome?.act?.label, 'Undo', 'preserves Undo even when refresh fails and back is empty');
    api.refresh = async () => state.home;
    api.undoPluginTurn = async (...args: unknown[]) => { undoCalls.push(args); return { done: [] }; };
    state.outcome!.act!.run();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(undoCalls.length, 1);
    assert.deepEqual(undoCalls[0], ['/markets/team', 'devkit', null, [], '/tmp/h']);
    assert.match(state.outcome?.text ?? '', /Undone: devkit is back as it was\./);

    // 3. Preflight refusal (back: undefined) -> NO Undo!
    await loadPlugins(false, state.home!.readId);
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({ stopped: 'That doesn’t apply to this plugin now.', done: [] });
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(state.outcome?.warn, true);
    assert.equal(state.outcome?.act, undefined, 'no Undo on preflight refusal');

    // 4. Confirmed no-op (back: [], before.on === true) -> NO Undo, and when refreshed state/search drops the catalog row focus moves to #find!
    const findEl = makeElement('input');
    findEl.attrs.id = 'find';
    const staleBtn = makeElement('button');
    staleBtn.attrs.id = 'catalog-install-stale';
    let showStale = true;
    const drawCatalog = () => {
      const host = makeElement('div');
      host.children.push(findEl);
      if (showStale) host.children.push(staleBtn);
      renderedRoot = host;
    };
    setRenderer(drawCatalog);
    drawCatalog();
    staleBtn.focus();
    api.turnPlugin = async (): Promise<PluginTurnResult> => {
      showStale = false;
      return { done: [], before: makeEntry('devkit', true), back: [] };
    };
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(state.outcome?.warn, false);
    assert.equal(state.outcome?.act, undefined, 'no Undo on confirmed no-op');
    assert.match(state.outcome?.text ?? '', /Nothing changed for devkit\./);
    assert.ok(findEl.focused > 0, 'no-op that drops the stale catalog row returns focus to #find');
    setRenderer(() => {});
    renderedRoot = null;

    // 5. Partial install with an unknown/unreadable tool record must NOT claim "not in <Tool>" in the headline.
    await loadPlugins(false, state.home!.readId);
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) },
        { source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'install', report: { tool: 'codex-cli', outcome: 'held', message: recordUnread('codex-cli'), runs: [] } },
      ],
      before: null,
      back: [{ source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'claude-cli', action: 'remove' }],
    });
    await installCatalogPlugin('/markets/team', 'devkit');
    const partialUnknown = state.outcome;
    assert.equal(partialUnknown?.warn, true);
    assert.equal(partialUnknown?.text.includes('not in Codex'), false, 'never claims "not in Codex" when Codex’s record is unread/unknown');
    assert.match(partialUnknown?.text ?? '', /devkit: installed in Claude Code, couldn’t check Codex\./);
    assert.deepEqual(partialUnknown?.reasons, [recordUnread('codex-cli')]);
    assert.equal(partialUnknown?.act?.label, 'Undo');

    // 6. All-unknown (outcome: 'not-known') also avoids "not installed in <Tool>".
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'devkit', tool: 'codex-cli', action: 'install', report: { tool: 'codex-cli', outcome: 'not-known', message: 'Codex status unknown.', runs: [] } },
      ],
      before: makeEntry('devkit', true),
      back: [],
    });
    await installCatalogPlugin('/markets/team', 'devkit');
    assert.equal(state.outcome?.text.includes('not installed in Codex'), false);
    assert.match(state.outcome?.text ?? '', /devkit: couldn’t check Codex\./);

    // 7. Equivalent marketplace URL spelling (cached https://github.com/Acme/Tools.git vs listed acme/tools) enables Install,
    // while a different source offering the same plugin name is refused.
    const aliasBase: MarketplaceView = {
      source: 'acme/tools', origins: ['central-knot'], name: 'tools', kind: 'git', sourceLabel: 'acme/tools',
      plugins: [{ name: 'devkit', description: 'Dev kit.' }],
      states: { devkit: {} },
    };
    const aliasView = setupWorld(aliasBase, tools);
    const aliasEntry = attachSwitches(aliasView, aliasBase, {});
    api.plugins = async () => ({ ...aliasView, marketplaces: [aliasEntry] });
    await loadPlugins(false, state.home!.readId);
    const homeStub = {
      skills: { items: [], library: {}, tools: [] },
      agents: { items: [], library: {}, tools: [] },
      mcp: { items: [], library: {}, tools: [] },
      pluginItems: [],
      pluginRecordsUnread: [],
    } as unknown as Parameters<typeof catalogDocs>[0];
    const [doc] = catalogDocs(homeStub, [{
      source: 'https://github.com/Acme/Tools.git',
      marketName: 'tools',
      plugin: 'devkit',
      from: '["https://github.com/Acme/Tools.git","","","abc"]',
      commit: 'abc',
      readAt: '2026-11-30T00:00:00Z',
      items: [{ kind: 'skill', name: 'changelog-writer', path: 'skills/changelog-writer', description: 'Writes changelogs.', start: 'Body.' }],
    }], ['acme/tools']);
    assert.equal(doc?.catalog?.source, 'acme/tools', 'catalogDocs normalizes equivalent URL spelling to the active listing source');
    assert.equal(catalogInstallState(doc!.catalog!.source, doc!.catalog!.plugin).canRun, true, 'equivalent URL hit enables inline Install');
    assert.deepEqual(catalogInstallState('other/tools', 'devkit'), { canRun: false, reason: 'It is no longer listed here.' }, 'different source with same plugin name is refused');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('Add to all holds each line, issues one selected-skill turn and groups results and Undo. Compatible items stays a separate one-tool click', async () => {
  const { addPluginSkillToAll, lineBusy, turnFromLine } = await import('../src/pluginstate.ts');
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const source = '/markets/team', plugin = 'kit', marketName = 'team', home = '/tmp/h';
  const view = setupWorld({ source, origins: ['central-knot'], name: marketName, kind: 'folder', sourceLabel: 'team',
    plugins: [{ name: plugin, description: '' }], states: { kit: {} } }, tools);
  state.page = 'library';
  const only = { kind: 'skill', key: 'triage' } as const;
  const aims = tools.map(tool => ({ source, marketName, plugin, tool, home, act: 'place', only, item: { kind: 'skill', name: 'Triage Helper' } } as const));
  const calls: unknown[][] = [], undone: unknown[][] = [];
  const back = tools.slice(1).reverse().map(tool => ({ source, marketName, plugin, tool, action: 'items-back' as const, writeIn: tool, tools: [tool] }));
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  api.turnPlugin = async (...args) => {
    calls.push(args);
    return { done: tools.map(tool => ({ source, marketName, plugin, tool, action: 'install-items', report: tool === 'claude-cli'
      ? { ...failReport(tool, 'Claude Code kept your copy.'), outcome: 'held' }
      : { ...okReport(tool, 'installed'), reloads: [{ tool, kind: 'skill', key: only.key, on: true }] } })), before: null, back };
  };
  api.undoPluginTurn = async (...args) => {
    undone.push(args);
    return { done: back.map(op => ({ ...op, report: okReport(op.tool, 'uninstalled') })) };
  };
  try {
    await loadPlugins(false, state.home!.readId);
    addPluginSkillToAll([{ ...aims[0]!, home: '/stale' }]);
    addPluginSkillToAll([aims[0]!, { ...aims[1]!, plugin: 'another' }]);
    addPluginSkillToAll([aims[0]!, aims[0]!]);
    assert.equal(calls.length, 0);
    addPluginSkillToAll(aims);
    for (const tool of tools) assert.match(lineBusy(plugin, marketName, tool) ?? '', /Triage Helper/);
    addPluginSkillToAll(aims);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [source, plugin, 'let-in', undefined, home, only, undefined, tools]);
    assert.match(state.outcome?.text ?? '', /Triage Helper.*Codex.*Pi/);
    assert.match(state.outcome?.text ?? '', /kept your copy/);
    assert.deepEqual(state.outcome?.reloads?.map(change => change.tool), ['codex-cli', 'pi-cli']);
    assert.equal(state.outcome?.act?.label, 'Undo');
    state.outcome!.act!.run();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(undone, [[source, plugin, null, back, home]]);
    assert.match(state.outcome?.text ?? '', /Undone.*Triage Helper.*(Pi.*Codex|Codex.*Pi)/);
    assert.doesNotMatch(state.outcome?.text ?? '', /Claude Code/);
    api.turnPlugin = async (...args) => {
      calls.push(args);
      return { done: [{ ...back[0], tool: 'claude-cli', action: 'install-items', report: { ...okReport('claude-cli', 'installed'), message: '2 skills are on in Claude Code.' } }] };
    };
    const reviewed = 'a'.repeat(64);
    turnFromLine({ ...aims[0]!, act: 'place-items', only: undefined, reviewed }, { placement: 'header' });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls[1], [source, plugin, 'place-items', 'claude-cli', home, undefined, undefined, undefined, reviewed]);
    assert.match(state.outcome?.text ?? '', /2 skills are on in Claude Code/);
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
    resetMarket();
  }
});

test('Single-item turnPlugin sends exact 6th IPC arg, shows item-specific waiting/result/Undo copy, isolates sibling dedup/failures, and restores focus on placement and Undo', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'release-kit', description: 'Release kit.' },
      { name: 'other-kit', description: 'Other kit.' },
    ],
    states: { 'release-kit': {}, 'other-kit': {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  const fullView = { ...view, marketplaces: [entry] };
  putPageData(market.read, fullView);
  market.nav.source = '/markets/team';
  market.nav.plugin = 'release-kit';

  const turnCalls: unknown[][] = [];
  const undoCalls: unknown[][] = [];
  let showSwitch = true;
  const btn = (id: string) => { const el = makeElement('button'); el.attrs.id = id; return el; };
  const swEl = btn('pitem-0-release-kit-pi-cli-skill-triage'), toggleEl = btn('pfile-0-skills-triage'), otherEl = btn('other-control');
  const draw = () => {
    const host = makeElement('div');
    if (showSwitch) host.children.push(swEl);
    host.children.push(toggleEl, otherEl);
    renderedRoot = host;
  };
  setRenderer(draw);
  draw();

  const backOp: PluginOp = { source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'triage', on: false, except: ['opencode-cli'] }], alone: true };
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });

  api.turnPlugin = async (...args: unknown[]): Promise<PluginTurnResult> => {
    turnCalls.push(args);
    const only = args[5] as { kind: string; key: string } | undefined;
    if (only?.key === 'triage') {
      await firstGate;
      return {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
        before: null,
        back: [backOp],
      };
    }
    if (only?.key === 'changelog') {
      return {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', message: 'changelog: Pi has a skill of its own by that name.', runs: [], changed: false } }],
        before: makeEntry('release-kit', true, ['claude-cli', 'opencode-cli']),
        back: [],
      };
    }
    return { done: [], before: null, back: [] };
  };
  api.undoPluginTurn = async (...args: unknown[]) => {
    undoCalls.push(args);
    return { done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'items-back', report: okReport('pi-cli', 'uninstalled', true) }] };
  };
  api.plugins = async () => fullView;
  api.look = async () => state.home;
  api.refresh = async () => state.home;

  try {
    (document.activeElement as { blur?: () => void } | null)?.blur?.();
    // 1. Single-item click: item-specific waiting/running copy, exact 6th IPC arg, Put triage in Pi., Undo, focus restored to pitem.
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    assert.equal(market.clicks.at(-1)?.said.waiting, 'Waiting to put triage in Pi');
    assert.equal(market.clicks.at(-1)?.said.running, 'Putting triage in Pi…');
    releaseFirst();
    await new Promise(resolve => setTimeout(resolve, 30));

    assert.deepEqual(turnCalls[0], ['/markets/team', 'release-kit', 'let-in', 'pi-cli', '/tmp/h', { kind: 'skill', key: 'triage' }]);
    const res1 = pluginsResult();
    assert.match(textOf(res1[0] as unknown as FakeNode), /triage: put in Pi\./);
    assert.equal(undoLabel(), 'Undo');
    assert.equal(canUndo(), true);
    assert.ok(findById(renderedRoot!, 'pitem-0-release-kit-pi-cli-skill-triage')!.focused > 0, 'focus restored to pitem switch after placement');

    // 2. Sibling click fails in same run: triage success is NOT overwritten or tainted with ", not in Pi"; multi-click Undo label names last item when reversible.
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'changelog', name: 'changelog', switchId: 'pitem-0-release-kit-pi-cli-skill-changelog', fallbackId: 'pfile-0-skills-changelog' });
    await new Promise(resolve => setTimeout(resolve, 30));
    const lines = lastLines();
    assert.equal(lines.some(l => l.ok && l.text === 'triage: put in Pi'), true, 'triage success preserved beside sibling failure');
    assert.equal(lines.some(l => !l.ok && /changelog/.test(l.text)), true, 'changelog failure kept separately');
    assert.equal(lines.some(l => /not in Pi/.test(l.text)), false, 'sibling failure does not taint triage line');

    // Multi-click Undo label & tooltip when last click is a reversible single-item placement.
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(undoLabel(), 'Undo triage in Pi');
    const undoBtn = findById(pluginsResult()[0] as unknown as FakeNode, 'plugins-undo') as (FakeNode & { title?: string }) | undefined;
    assert.equal(undoBtn?.title ?? undoBtn?.attrs.title, 'Puts triage back as it was in Pi.');

    // Focus guard: when user moved focus elsewhere or switched to another plugin's page, completion must NOT steal focus.
    const movedFocus = findById(renderedRoot!, 'other-control')!;
    movedFocus.focus();
    const beforeSwFocus = findById(renderedRoot!, 'pitem-0-release-kit-pi-cli-skill-triage')!.focused;
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(document.activeElement, movedFocus as unknown as Element, 'focus not stolen when user moved focus to another control');
    assert.equal(findById(renderedRoot!, 'pitem-0-release-kit-pi-cli-skill-triage')!.focused, beforeSwFocus);

    movedFocus.blur();
    market.nav.plugin = 'other-kit';
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(document.activeElement, null, 'focus not stolen when user navigated to another plugin page');
    market.nav.plugin = 'release-kit';

    // 3. Undo on single-item placement calls undoPluginTurn with exact before/back and restores focus to fallbackId when switch disappears.
    const singleRun = market.lastRun!;
    market.lastRun = { ...singleRun, done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }], turn: { source: '/markets/team', plugin: 'release-kit', before: null, back: [backOp], only: { kind: 'skill', key: 'triage', name: 'triage', tool: 'pi-cli', fallbackId: 'pfile-0-skills-triage' } } };
    showSwitch = false;
    draw();
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.deepEqual(undoCalls[0], ['/markets/team', 'release-kit', null, [backOp], '/tmp/h']);
    assert.ok(findById(renderedRoot!, 'pfile-0-skills-triage')!.focused > 0, 'Undo falls back to file toggle when switch is absent');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.plugins;
    delete api.look;
    delete api.refresh;
  }
});

test('Single-item Undo preserves deliberate user focus movement, refused 2nd click (isolated or stale linked-row) preserves 1st click’s Undo, and retrying a failed sibling drops stale failure from announcement', async () => {
  const { tell } = await import('../src/app.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'release-kit', description: 'Release kit.' }],
    states: { 'release-kit': {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  const fullView = { ...view, marketplaces: [entry] };
  putPageData(market.read, fullView);
  market.nav.source = '/markets/team';
  market.nav.plugin = 'release-kit';

  const btn = (id: string) => { const el = makeElement('button'); el.attrs.id = id; return el; };
  const triageSw = btn('pitem-0-release-kit-pi-cli-skill-triage');
  const triageToggle = btn('pfile-0-skills-triage');
  const siblingToggle = btn('pfile-0-skills-changelog');
  const undoEl = btn('plugins-undo');
  const draw = () => {
    const host = makeElement('div');
    host.children.push(triageSw, triageToggle, siblingToggle, undoEl);
    renderedRoot = host;
  };
  setRenderer(draw);
  draw();

  const triageBack: PluginOp = { source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'triage', on: false, except: ['opencode-cli'] }], alone: true };
  const changelogBack: PluginOp = { source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'changelog', on: false, except: ['opencode-cli'] }], alone: true };
  let failChangelog = true;
  let changelogStop = false;
  let releaseUndo!: () => void;
  let undoGate: Promise<void> | undefined;
  const undoCalls: unknown[][] = [];

  api.turnPlugin = async (...args: unknown[]): Promise<PluginTurnResult> => {
    const tool = args[3] as HarnessId | undefined;
    const only = args[5] as { kind: string; key: string } | undefined;
    if (only?.key === 'triage') {
      return {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
        before: null,
        back: [triageBack],
      };
    }
    if (only?.key === 'changelog') {
      if (tool === 'opencode-cli') {
        return {
          done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'opencode-cli', action: 'install-items', report: okReport('opencode-cli', 'installed', true) }],
          before: makeEntry('release-kit', true, ['claude-cli']),
          back: [{ ...changelogBack, tool: 'opencode-cli' }],
        };
      }
      if (changelogStop) return { stopped: 'changelog changed since the page was read.', done: [] };
      if (failChangelog) {
        return {
          done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', message: 'changelog: Pi has its own copy.', runs: [], changed: false } }],
          before: makeEntry('release-kit', true, ['claude-cli', 'opencode-cli']),
          back: [],
        };
      }
      return {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
        before: makeEntry('release-kit', true, ['claude-cli', 'opencode-cli']),
        back: [changelogBack],
      };
    }
    return { done: [], before: null, back: [] };
  };
  api.undoPluginTurn = async (...args: unknown[]) => {
    undoCalls.push(args);
    if (undoGate) await undoGate;
    return { done: [{ source: '/markets/team', marketName: 'team', plugin: 'release-kit', tool: 'pi-cli', action: 'items-back', report: okReport('pi-cli', 'uninstalled', true) }] };
  };
  api.plugins = async () => fullView;
  api.look = async () => state.home;
  api.refresh = async () => state.home;

  try {
    // 1. Refused 2nd isolated click (held with back: []) preserves 1st click's Undo.
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(canUndo(), true);

    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'changelog', name: 'changelog', switchId: 'pitem-0-release-kit-pi-cli-skill-changelog', fallbackId: 'pfile-0-skills-changelog' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(canUndo(), true, 'held 2nd click preserves 1st click’s Undo');
    assert.equal(undoLabel(), 'Undo triage in Pi', 'Undo label names surviving 1st item');
    assert.ok(findById(pluginsResult()[0] as unknown as FakeNode, 'plugins-undo'), '#plugins-undo stays rendered after held 2nd click');

    // Also when 2nd isolated click stops with no change and no reversal; a different tool succeeding on changelog leaves Pi's stop visible.
    changelogStop = true;
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'changelog', name: 'changelog', switchId: 'pitem-0-release-kit-pi-cli-skill-changelog', fallbackId: 'pfile-0-skills-changelog' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(canUndo(), true, 'stopped 2nd click preserves 1st click’s Undo');
    assert.equal(undoLabel(), 'Undo triage in Pi');
    changelogStop = false;
    turnPlugin(entry, 'release-kit', 'let-in', 'opencode-cli', undefined, { kind: 'skill', key: 'changelog', name: 'changelog', switchId: 'pitem-0-release-kit-opencode-cli-skill-changelog', fallbackId: 'pfile-0-skills-changelog' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(lastLines().some(line => !line.ok && line.text.includes('changelog changed since the page was read')), true, 'another tool succeeding on changelog does not clear Pi’s stopped click');

    // 2. Retrying failed changelog in Pi cleanly in the same run clears stale failure from both spoken announcement and visible banner (including superseded stopped click).
    failChangelog = false;
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'changelog', name: 'changelog', switchId: 'pitem-0-release-kit-pi-cli-skill-changelog', fallbackId: 'pfile-0-skills-changelog' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.doesNotMatch(state.said.text, /not in Pi/, 'retrying failed sibling clears stale failure from announcement');
    assert.match(state.said.text, /changelog: put in Pi/);
    assert.equal(lastLines().every(line => line.ok), true, 'retrying stopped sibling clears superseded stopped line from lastLines');
    const afterRetryBanner = textOf(pluginsResult()[0] as unknown as FakeNode);
    assert.doesNotMatch(afterRetryBanner, /didn’t go through|changed since the page was read/, 'visible banner clears superseded stopped error after clean retry');
    assert.equal(undoLabel(), 'Undo changelog in Pi', 'Undo names the newly succeeded retry');

    // 3. Fresh placement followed by a stale linked-row refusal preserves surviving #plugins-undo.
    closeRun();
    turnPlugin(entry, 'release-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'triage', name: 'triage', switchId: 'pitem-0-release-kit-pi-cli-skill-triage', fallbackId: 'pfile-0-skills-triage' });
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(canUndo(), true);
    tell({ page: 'plugins', item: 'polish', warn: true, band: true, refused: true, text: 'polish changed since the page was read. Nothing was changed.' });
    assert.equal(canUndo(), true, 'stale linked-row refusal does not wipe surviving placement Undo');
    const afterStale = pluginsResult();
    assert.match(textOf(afterStale[0] as unknown as FakeNode), /polish changed since the page was read/);
    const staleUndo = findById(afterStale[0] as unknown as FakeNode, 'plugins-undo');
    assert.ok(staleUndo, '#plugins-undo stays rendered on stale linked-row refusal');
    assert.equal(textOf(staleUndo), 'Undo');
    assert.equal(staleUndo.attrs['aria-label'], 'Undo triage in Pi');

    // 4. Moving focus to a sibling's file toggle while Undo is pending preserves that focus across final redraw.
    undoEl.focus();
    undoGate = new Promise<void>(resolve => { releaseUndo = resolve; });
    const triageSwBefore = triageSw.focused;
    const triageToggleBefore = triageToggle.focused;
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 5));
    siblingToggle.focus();
    releaseUndo();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(undoCalls.length, 1);
    assert.equal(document.activeElement, siblingToggle as unknown as Element, 'deliberate focus moved while Undo is pending is preserved');
    assert.equal(triageSw.focused, triageSwBefore, 'Undo did not steal focus back to Off switch');
    assert.equal(triageToggle.focused, triageToggleBefore, 'Undo did not steal focus back to fallback toggle');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.plugins;
    delete api.look;
    delete api.refresh;
  }
});

/** A marketplace with `striped`, On and kept out of Codex and Copilot CLI (installed in Claude Code), and `held-stripe`, On and kept out of Codex, whose record there can't be read. */
function stripedWorld() {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'copilot-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'striped', description: 'Striped.' }, { name: 'held-stripe', description: 'Kept out where it can’t be read.' }],
    states: { striped: { 'claude-cli': { state: 'installed', path: '/tmp/s' } }, 'held-stripe': { 'claude-cli': { state: 'installed', path: '/tmp/h' }, 'codex-cli': { state: 'not-known', reason: 'Codex’s plugin list couldn’t be read.' } } },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, { striped: { on: true, except: ['codex-cli', 'copilot-cli'] }, 'held-stripe': { on: true, except: ['codex-cli'] } });
  putPageData(market.read, { ...view, marketplaces: [entry] });
  return { view, entry, striped: entry.plugins[0]!, held: entry.plugins[1]! };
}
const turned = (plugin: string, tool: HarnessId, ops: boolean, except: HarnessId[]): PluginTurnResult => ({
  done: ops ? [{ source: '/markets/team', marketName: 'team', plugin, tool, action: 'install', report: okReport(tool, 'installed', true) }] : [],
  before: makeEntry(plugin, true, except), back: ops ? [{ source: '/markets/team', marketName: 'team', plugin, tool, action: 'remove' }] : [], recorded: true });

test('Select’s Turn on takes a striped plugin where a tool’s box would let it in, and lets it into each such tool by that box’s own click; a box that can’t act takes nothing', () => {
  const { view, entry, striped, held } = stripedWorld();
  assert.deepEqual(bulkPluginCheck(view, entry, striped, true, false), { takes: true });
  assert.deepEqual(bulkPluginCheck(view, entry, held, true, false), { takes: false, already: true }, 'its one off tool can’t be read: nothing to turn on');
  assert.deepEqual(bulkPluginCheck(view, entry, striped, true, true), { takes: false, already: true }, 'instructions alone: no tool’s box lets it in');
});

test('Bulk Turn on of a striped plugin: one let-in per tool it is off in, each kept for the Undo (one that changed only the record too), undone newest first', async () => {
  const { entry, striped, held } = stripedWorld();
  const turnCalls: unknown[][] = [], undoCalls: [string, PluginEntry | null, string[]][] = [];
  api.turnPlugin = async (_source: unknown, plugin: unknown, what: unknown, tool: unknown) => {
    turnCalls.push([plugin, what, tool]);
    return tool === 'codex-cli' ? turned('striped', 'codex-cli', true, ['codex-cli', 'copilot-cli']) : turned('striped', 'copilot-cli', false, ['copilot-cli']);
  };
  api.undoPluginTurn = async (_source: unknown, _plugin: unknown, before: unknown, back: unknown) => {
    undoCalls.push([(before as PluginEntry).except.join(','), before as PluginEntry, (back as PluginOp[]).map(op => `${op.tool}:${op.action}`)]);
    return { done: (back as PluginOp[]).map(op => ({ ...op, report: okReport(op.tool, 'uninstalled', true) })) };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;
  try {
    await turnPluginsBulk(entry, [striped, held], true);
    assert.deepEqual(turnCalls, [['striped', 'let-in', 'codex-cli'], ['striped', 'let-in', 'copilot-cli']]);
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(undoCalls.map(([except, , ops]) => [except, ops]), [['copilot-cli', []], ['codex-cli,copilot-cli', ['codex-cli:remove']]], 'the record-only turn too, then the first one’s entry last');
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('An Undo whose newer step on a plugin fails leaves that plugin’s older steps for Undo the rest, so they run after it, never before', async () => {
  const { entry, striped } = stripedWorld();
  const undoCalls: string[][] = [];
  let failCopilot = true;
  api.turnPlugin = async (_source: unknown, _plugin: unknown, _what: unknown, tool: unknown) =>
    turned('striped', tool as HarnessId, true, tool === 'codex-cli' ? ['codex-cli', 'copilot-cli'] : ['copilot-cli']);
  api.undoPluginTurn = async (_source: unknown, _plugin: unknown, _before: unknown, back: unknown) => {
    const ops = back as PluginOp[];
    undoCalls.push(ops.map(op => op.tool));
    return { done: ops.map(op => ({ ...op, report: op.tool === 'copilot-cli' && failCopilot ? failReport(op.tool, 'Copilot CLI failed.') : okReport(op.tool, 'uninstalled', true) })) };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;
  try {
    await turnPluginsBulk(entry, [striped], true);
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([undoCalls, undoLabel()], [[['copilot-cli']], 'Undo the rest'], 'the older step waits for the newer');
    failCopilot = false;
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([undoCalls.slice(1), canUndo()], [[['copilot-cli'], ['codex-cli']], false]);
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
  }
});

test('A held let-in of Select’s Turn on (the plugin turned off or gone before main read it) writes nothing, so offers no Undo', async () => {
  const { entry, striped } = stripedWorld();
  const undoCalls: unknown[] = [];
  for (const before of [makeEntry('striped', false, ['codex-cli', 'copilot-cli']), null]) {
    api.turnPlugin = async (_source: unknown, _plugin: unknown, _what: unknown, tool: unknown): Promise<PluginTurnResult> => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'striped', tool: tool as HarnessId, action: 'install', report: { tool: tool as HarnessId, outcome: 'held', message: 'It is no longer listed here.', runs: [] } }], before, back: [] });
    api.undoPluginTurn = async (...args: unknown[]) => { undoCalls.push(args); return { done: [] }; };
    api.refresh = async () => state.home;
    api.plugins = async () => market.view;
    try {
      await turnPluginsBulk(entry, [striped], true);
      assert.deepEqual([canUndo(), undoCalls], [false, []], `before: ${before ? 'Off' : 'none'}`);
    } finally {
      delete api.turnPlugin;
      delete api.undoPluginTurn;
      delete api.refresh;
      delete api.plugins;
    }
  }
});

test('installCatalogPlugin activates cleanup-items ONLY for fresh whole On Undo (with same-tool cleanup retry), never for Add fallback or ordinary master-switch Undo', async () => {
  const { notUndone } = await import('../src/pluginplan.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', description: 'Audit kit.' }, { name: 'found-kit', description: 'Found kit.' }],
    states: { 'audit-kit': {}, 'found-kit': { 'claude-cli': { state: 'installed', path: '/tmp/f' } } },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  const readyView = { ...view, marketplaces: [entry] };
  state.page = 'library';

  const undoCalls: PluginOp[][] = [];
  api.plugins = async () => readyView;
  api.refresh = async () => state.home;
  api.look = async () => state.home;
  try {
    await loadPlugins(false, state.home!.readId);

    // 1. Fresh whole On from Library Find: catalog Undo appends cleanup-items bound to items-back's created handle, and retries cleanup-only when items-back succeeds but cleanup fails.
    const itemsBackOp = { source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli' as HarnessId, action: 'items-back' as const, items: [], tools: ['pi-cli' as HarnessId], created: 'opaque-handle-1' };
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
      before: null,
      back: [itemsBackOp as unknown as PluginOp],
    });
    await installCatalogPlugin('/markets/team', 'audit-kit');
    assert.equal(state.outcome?.act?.label, 'Undo');

    // Attempt 1 of Undo: items-back settles on pi-cli, cleanup-items fails transiently -> notUndone keeps ONLY cleanup-items (no collision with same-tool pi-cli items-back!).
    let failCleanup = true;
    api.undoPluginTurn = async (_source: unknown, _plugin: unknown, _before: unknown, back: unknown) => {
      const ops = back as PluginOp[];
      undoCalls.push(ops);
      return {
        done: ops.map(op => ({
          ...op,
          report: (op.action as string) === 'cleanup-items' && failCleanup
            ? failReport(op.tool, 'Library save busy.')
            : okReport(op.tool, 'uninstalled', true),
        })),
      };
    };
    state.outcome!.act!.run();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(undoCalls.length, 1);
    assert.deepEqual(undoCalls[0]!.map(op => op.action), ['items-back', 'cleanup-items'], 'catalog Undo activates cleanup-items');
    assert.equal((undoCalls[0]![1] as unknown as { cleanup?: string }).cleanup, 'opaque-handle-1');
    assert.equal(state.outcome?.warn, true, 'cleanup failure prevents clean success');
    assert.equal(state.outcome?.act?.label, 'Undo the rest', 'offers cleanup-only retry');

    // Also assert directly that notUndone does not drop cleanup-items when same-tool items-back succeeded.
    const leftDirect = notUndone(undoCalls[0]!, [{ ...itemsBackOp, report: okReport('pi-cli', 'uninstalled', true) } as never]);
    assert.deepEqual(leftDirect.map(op => op.action), ['cleanup-items']);

    const runAct = () => {
      const act = state.outcome?.act;
      assert.ok(act, 'outcome has Undo action');
      act.run();
    };
    // Attempt 2: cleanup-only retry sends ONLY [cleanup-items] and finishes cleanly.
    failCleanup = false;
    runAct();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(undoCalls.length, 2);
    assert.deepEqual(undoCalls[1]!.map(op => op.action), ['cleanup-items'], 'retry sends cleanup-items alone');
    assert.equal(state.outcome?.warn, false);
    assert.equal(state.outcome?.act, undefined);

    // 2. Catalog Add fallback (what === 'add'): does NOT activate cleanup-items even if an op carried created.
    undoCalls.length = 0;
    await loadPlugins(false, state.home!.readId);
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'found-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
      before: null,
      back: [{ ...itemsBackOp, plugin: 'found-kit' } as unknown as PluginOp],
    });
    await installCatalogPlugin('/markets/team', 'found-kit');
    runAct();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.deepEqual(undoCalls[0]!.map(op => op.action), ['items-back'], 'catalog Add fallback never activates cleanup-items');

    // 3. Ordinary master-switch Turn + Undo: keeps created inert and does NOT append cleanup-items.
    undoCalls.length = 0;
    state.page = 'plugins';
    api.turnPlugin = async (): Promise<PluginTurnResult> => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
      before: null,
      back: [itemsBackOp as unknown as PluginOp],
    });
    turnPlugin(entry, 'audit-kit', 'on');
    await new Promise(resolve => setTimeout(resolve, 40));
    undoLast();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.deepEqual(undoCalls[0]!.map(op => op.action), ['items-back'], 'ordinary master-switch Undo never activates cleanup-items');
  } finally {
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
    delete api.look;
  }
});

test('Zero-placement Pi clash keeps Select bulk Turn off eligibility intact via stored record intent', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', description: 'Audit kit.' }],
    states: { 'audit-kit': {} },
    items: { 'audit-kit': { onNames: {}, lines: [{ kind: 'skill', key: 'audit-check', name: 'audit-check', state: 'not-brought', why: 'you keep your own' }], on: { 'pi-cli': 0 }, of: { 'pi-cli': 1 } } },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, { 'audit-kit': { on: true, except: ['claude-cli'] } });
  assert.deepEqual(bulkPluginCheck(view, entry, entry.plugins[0]!, false, false), { takes: true }, 'bulk Turn off still clears an On record with zero placements');
});

test('Bulk Turn on partial failure names two plugins once with “Their items”, omits stale-marketplace advice on timeouts, and says it once for a missing-plugin batch', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'fail-alpha', description: 'Alpha.' },
      { name: 'fail-beta', description: 'Beta.' },
    ],
    states: { 'fail-alpha': {}, 'fail-beta': {} },
  };
  const view = setupWorld(baseEntry, tools);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });

  const advice = 'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.';
  let claudeFailure: { message: string; staleMarketplace?: true } = {
    message: 'Not installed. Network error while fetching package metadata from upstream registry — TLS handshake timed out.',
  };
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
    const p = plugin as string;
    return {
      done: [
        { source: source as string, marketName: 'team', plugin: p, tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', runs: [], ...claudeFailure } },
        { source: source as string, marketName: 'team', plugin: p, tool: 'copilot-cli', action: 'install', report: failReport('copilot-cli', 'Could not add the marketplace. It gave no reason (exit code 1).') },
        { source: source as string, marketName: 'team', plugin: p, tool: 'codex-cli', action: 'install', report: failReport('codex-cli', 'Could not add the marketplace. It gave no reason (exit code 1).') },
        { source: source as string, marketName: 'team', plugin: p, tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) },
        { source: source as string, marketName: 'team', plugin: p, tool: 'opencode-cli', action: 'install-items', report: okReport('opencode-cli', 'installed', true) },
        { source: source as string, marketName: 'team', plugin: p, tool: 'antigravity-cli', action: 'install-items', report: okReport('antigravity-cli', 'installed', true) },
      ],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: p, tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli', 'opencode-cli', 'antigravity-cli'] }],
      recorded: true,
    };
  };
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;

  try {
    // 1. Timeout batch: names once, "Their items were put in 3 tools.", and zero marketplace-update advice.
    await turnPluginsBulk(entry, entry.plugins, true);
    state.shownWhole = market.lastRun;
    const timeoutNodes = pluginsResult() as unknown as FakeNode[];
    const timeoutRow1 = textOf(findById(timeoutNodes[0], 'plugins-result')).replace(/UndoShow less$|Show lessUndo$|Undo$/, '').trim();
    const timeoutProblems = textOf(timeoutNodes[1]);
    assert.equal(timeoutRow1, '2 of 2 didn’t go through in every tool: fail-alpha and fail-beta. Their items were put in 3 tools.');
    assert.equal(timeoutProblems.split(advice).length - 1, 0, 'timeout carries no marketplace-update advice');

    // 2. Missing-plugin batch: same concise Row 1, folded shows advice first & counts only the 6 failures (not 7), advice is NOT stored in
    // LastRun.notes, Show less sits in Row 1 when expanded, and advice appears once for both plugins.
    claudeFailure = {
      message: 'Not installed. Plugin not found in marketplace "team".',
      staleMarketplace: true,
    };
    await turnPluginsBulk(entry, entry.plugins, true);
    assert.equal(market.lastRun?.notes, undefined, 'stale-marketplace advice is derived from lines, never stored in LastRun.notes');
    state.shownWhole = undefined;
    const missingFolded = pluginsResult() as unknown as FakeNode[];
    assert.equal(textOf(findById(missingFolded[1], 'problems-show-all')), 'Show all 6 reasons', 'advice is not counted as a 7th reason');
    assert.ok(textOf(missingFolded[1]).startsWith(advice), 'folded result puts stale-marketplace advice first under the lead');
    state.shownWhole = market.lastRun;
    const missingNodes = pluginsResult() as unknown as FakeNode[];
    const missingRow1 = textOf(findById(missingNodes[0], 'plugins-result')).replace(/UndoShow less$|Show lessUndo$|Undo$/, '').trim();
    const missingProblems = textOf(missingNodes[1]);
    assert.equal(missingRow1, '2 of 2 didn’t go through in every tool: fail-alpha and fail-beta. Their items were put in 3 tools.');
    assert.equal(textOf(findById(missingNodes[0], 'problems-show-all')), 'Show less', 'Show less sits in Row 1 beside Undo and ×');
    assert.equal(findById(missingNodes[1], 'problems-show-all'), undefined, 'Show less is not duplicated at the bottom of problem lines');
    assert.equal(missingProblems.split(advice).length - 1, 1, `missing-plugin batch carries advice once, got: ${missingProblems}`);
    assert.ok(missingProblems.startsWith(advice), 'expanded result puts stale-marketplace advice first before failure lines');
    assert.equal(state.said.quiet, true, 'stale-marketplace advice alone does not raise a status-bar Message pill');

    // 3. Single failure + 1 stale advice is NOT hidden behind "Show all 2 reasons": folded shows both failure and advice.
    state.shownWhole = undefined;
    market.lastRun = {
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'fail-alpha', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', runs: [], ...claudeFailure } }],
      undo: false, home: '/home', place: 'plugins',
    };
    const singleFolded = pluginsResult() as unknown as FakeNode[];
    assert.equal(textOf(findById(singleFolded[1], 'problems-show-all')), 'Show all', 'single failure with advice never says Show all 2 reasons');
    assert.equal(textOf(singleFolded[1]).includes(advice), true, 'single failure advice stays visible folded');

    // 4. Stale advice disappears when its failing click is gone after Refresh (never holds the run when its page is left: leaveRun).
    const bulkTurn = api.turnPlugin;
    api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => {
      const p = plugin as string;
      if (p === 'fail-alpha') return { done: [{ source: source as string, marketName: 'team', plugin: p, tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', runs: [], ...claudeFailure } }], before: null, back: [] };
      return { done: [{ source: source as string, marketName: 'team', plugin: p, tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }], before: null, back: [{ source: source as string, marketName: 'team', plugin: p, tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }], recorded: true };
    };
    turnPlugin(entry, 'fail-alpha', 'let-in');
    turnPlugin(entry, 'fail-beta', 'let-in');
    for (let i = 0; i < 60 && market.clicks.some(click => click.state !== 'ended'); i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(pluginsResult().some(node => textOf(node as unknown as FakeNode).includes(advice)), true, 'while failing click is in the list, advice shows');
    endListNews('plugins');
    const afterRefresh = pluginsResult() as unknown as FakeNode[];
    assert.equal(afterRefresh.some(node => textOf(node).includes(advice)), false, 'advice vanishes when failing click leaves');
    leaveResults('library');
    assert.equal(market.lastRun, undefined, 'leaving the page takes the clean remaining run, not held there by stale advice');
    api.turnPlugin = bulkTurn;

    // 5. Library Find catalog install (publishCatalogOutcome) passes stale fact without counting advice as a reason.
    state.page = 'library';
    await installCatalogPlugin('/markets/team', 'fail-alpha');
    const { listResult } = await import('../src/matrix.ts');
    state.shownWhole = undefined;
    const libFolded = listResult() as unknown as FakeNode[];
    assert.equal(textOf(findById(libFolded[1], 'problems-show-all')), 'Show all 3 reasons', 'catalog install counts only the 3 failures, not advice');
    state.shownWhole = state.outcome;
    const libWhole = listResult() as unknown as FakeNode[];
    assert.equal(textOf(libWhole[1]).split(advice).length - 1, 1, 'catalog install shows stale-marketplace advice once when expanded');
    state.page = 'plugins';
  } finally {
    state.shownWhole = undefined;
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
  }
});

test('overRun ignores Harnesses outcomes belonging to another tab (instructions) or another tool, preserving the Plugins tab run', () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', description: 'Alpha.' }],
    states: { alpha: {} },
  };
  setupWorld(baseEntry, tools);
  state.page = 'harnesses';
  state.harness = 'claude-cli';
  state.harnessTab = 'plugins';
  market.lastRun = {
    done: [{ source: '/markets/team', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
    undo: false, home: '/tmp/h', place: 'claude-cli',
    turn: { source: '/markets/team', plugin: 'alpha', before: null, back: [{ source: '/markets/team', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }] },
  };
  try {
    const insOutcome = { page: 'harnesses' as const, tool: 'claude-cli' as HarnessId, tab: 'instructions' as const, band: true, text: 'Saved base instructions.' };
    const otherToolOutcome = { page: 'harnesses' as const, tool: 'codex-cli' as HarnessId, tab: 'plugins' as const, band: true, text: 'Codex change.' };
    const samePlaceOutcome = { page: 'harnesses' as const, tool: 'claude-cli' as HarnessId, tab: 'plugins' as const, band: true, text: 'Claude Plugins change.' };
    const homeWideOutcome = { page: 'harnesses' as const, band: true, text: 'Synced once.' };

    assert.equal(overRun(insOutcome), false, 'Instructions tab outcome must not replace Plugins tab run');
    assert.equal(overRun(otherToolOutcome), false, 'another tool’s outcome must not replace Claude Code Plugins tab run');
    assert.equal(overRun(samePlaceOutcome), true, 'same tool and tab outcome replaces Plugins tab run');
    assert.equal(overRun(homeWideOutcome), true, 'tool/tab-agnostic Harnesses outcome still replaces Plugins tab run');

    // Calling tell() with a waiting Instructions-tab outcome must NOT clear market.lastRun or hide pluginsResult().
    tell(insOutcome);
    assert.equal(canUndo('claude-cli'), true, 'Plugins tab Undo survives Instructions outcome');
    const nodes = pluginsResult() as unknown as FakeNode[];
    assert.ok(findById(nodes[0], 'plugins-undo'), 'pluginsResult() keeps showing the Plugins tab run');

    // Same for another tool's outcome.
    tell(otherToolOutcome);
    assert.equal(canUndo('claude-cli'), true);
    assert.ok(findById((pluginsResult() as unknown as FakeNode[])[0], 'plugins-undo'));

    // Home-wide outcome still clears the Plugins run as before.
    tell(homeWideOutcome);
    assert.equal(canUndo('claude-cli'), false);
  } finally {
    state.outcome = undefined;
    resetMarket();
  }
});

test('Harnesses Plugins tab turnPlugin/runEnded and undoTurns manage two-way focus by (source, plugin) identity without stealing focus', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const marketOne: MarketplaceView = {
    source: '/markets/one', origins: ['central-knot'], name: 'shared-name', kind: 'folder', sourceLabel: 'one',
    plugins: [{ name: 'alpha', description: 'Alpha one.' }],
    states: { alpha: {} },
  };
  const marketTwo: MarketplaceView = {
    source: '/markets/two', origins: ['central-knot'], name: 'shared-name', kind: 'folder', sourceLabel: 'two',
    plugins: [{ name: 'alpha', description: 'Alpha two.' }],
    states: { alpha: {} },
  };
  const view = setupWorld(marketOne, tools);
  const fullView: PluginsView = { ...view, marketplaces: [marketOne, marketTwo] };
  putPageData(market.read, fullView);
  state.page = 'harnesses';
  state.harness = 'claude-cli';
  state.harnessTab = 'plugins';

  assert.equal(typeof harnessInstallId, 'function', 'harnessInstallId is exported');
  const installIdOne = harnessInstallId('/markets/one', 'alpha');
  const installIdTwo = harnessInstallId('/markets/two', 'alpha');
  const switchIdOne = harnessSwitchId('/markets/one', 'alpha');
  const switchIdTwo = harnessSwitchId('/markets/two', 'alpha');
  assert.notEqual(installIdOne, installIdTwo, 'duplicate marketplace names produce distinct install ids from source');
  assert.notEqual(switchIdOne, switchIdTwo, 'duplicate marketplace names produce distinct switch ids from source');
  assert.equal(marketWhere(marketOne), 'shared-name · one');
  assert.equal(marketWhere(marketTwo), 'shared-name · two');
  assert.equal(pluginLabel('/markets/two', 'alpha'), 'alpha (shared-name · two)');

  let domIds: { id: string; tag?: string; disabled?: boolean }[] = [];
  const draw = () => {
    const host = makeElement('div');
    for (const item of domIds) {
      const el = makeElement(item.tag ?? 'button');
      el.attrs.id = item.id;
      if (item.disabled) el.attrs.disabled = '';
      host.append(el);
    }
    renderedRoot = host;
  };
  setRenderer(draw);
  const waitTurns = async () => {
    for (let i = 0; i < 60 && (market.clicks.some(c => c.state !== 'ended') || !!state.busy); i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  };

  let nextResult: PluginTurnResult = { done: [] };
  let releaseTurn: (() => void) | undefined;
  let nextView: PluginsView = fullView;
  api.turnPlugin = async () => {
    if (releaseTurn) await new Promise<void>(resolve => { const done = releaseTurn!; releaseTurn = undefined; done(); resolve(); });
    return nextResult;
  };
  api.undoPluginTurn = async (_s: unknown, _p: unknown, _b: unknown, back: unknown) => ({
    done: (back as PluginOp[]).map(op => ({ ...op, report: okReport(op.tool, 'uninstalled', true) })),
  });
  api.refresh = async () => state.home;
  api.plugins = async () => nextView;

  const setActive = (el: unknown) => { (document as unknown as { activeElement: unknown }).activeElement = el; };
  try {
    // 1. Success on Install: moves focus from lost body to #harness-plugin-switch-... once installed.
    domIds = [{ id: installIdOne }, { id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
    draw();
    setActive(document.body);
    nextResult = {
      done: [{ source: '/markets/one', marketName: 'shared-name', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: '/markets/one', marketName: 'shared-name', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }],
    };
    setRenderer(() => {
      // Simulate readback moving alpha from Available to Active.
      if (market.clicks.some(c => c.ran)) {
        domIds = [{ id: switchIdOne }, { id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
      }
      draw();
    });
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    assert.equal(document.activeElement?.id, switchIdOne, 'Install success focuses newly active switch');

    // 2. Undo removes plugin back to Available AND marketplaces reorder: focus lands on harnessInstallId('/markets/one', 'alpha') by (source, plugin) identity!
    nextView = { ...fullView, marketplaces: [marketTwo, marketOne] };
    setRenderer(() => {
      if (!state.busy) {
        domIds = [{ id: installIdTwo }, { id: installIdOne }, { id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
      }
      draw();
    });
    setActive(document.body);
    undoLast();
    await waitTurns();
    assert.equal(document.activeElement?.id, installIdOne, 'Undo restores focus to exact (source, plugin) Install button even after catalog reorder');

    // 3. Undo when Find or closed fold hides Install button: focus falls back to #harness-plugins-available-toggle, or #harness-tab-plugins if fold gone.
    nextView = fullView;
    setRenderer(draw);
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    setRenderer(() => {
      domIds = [{ id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
      draw();
    });
    setActive(document.body);
    undoLast();
    await waitTurns();
    assert.equal(document.activeElement?.id, 'harness-plugins-available-toggle', 'Undo falls back to fold toggle when Find or closed fold hides button');

    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    setRenderer(() => {
      domIds = [{ id: 'harness-tab-plugins' }];
      draw();
    });
    setActive(document.body);
    undoLast();
    await waitTurns();
    assert.equal(document.activeElement?.id, 'harness-tab-plugins', 'Undo falls back to Plugins tab when fold is absent');

    // 4. Refusal where still eligible focuses harnessInstallId; refusal where no longer eligible focuses fold toggle / tab.
    setRenderer(draw);
    nextResult = { done: [{ source: '/markets/one', marketName: 'shared-name', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: failReport('claude-cli', 'CLI failed.') }] };
    domIds = [{ id: installIdOne }, { id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
    draw();
    setActive(document.body);
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    assert.equal(document.activeElement?.id, installIdOne, 'Refusal while still eligible focuses Install button');

    domIds = [{ id: 'harness-plugins-available-toggle', tag: 'summary' }, { id: 'harness-tab-plugins' }];
    draw();
    setActive(document.body);
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    assert.equal(document.activeElement?.id, 'harness-plugins-available-toggle', 'Refusal when no longer eligible falls back to fold toggle');

    // 5. Never steals focus if user moved focus elsewhere (e.g. Find) or switched tool/tab before completion.
    domIds = [{ id: switchIdOne }, { id: 'harness-plugins-find', tag: 'input' }, { id: 'harness-tab-plugins' }];
    draw();
    const findBox = findById(renderedRoot!, 'harness-plugins-find')!;
    findBox.focus();
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    assert.equal(document.activeElement?.id, 'harness-plugins-find', 'must not steal focus when user focused another control');

    // Switched to another tool before completion: never steals focus from body on Codex.
    let finishSlow!: () => void;
    const slowGate = new Promise<void>(resolve => { finishSlow = resolve; });
    api.turnPlugin = async () => { await slowGate; return nextResult; };
    domIds = [{ id: switchIdOne }, { id: 'harness-tab-plugins' }];
    draw();
    setActive(document.body);
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    state.harness = 'codex-cli';
    finishSlow();
    await waitTurns();
    assert.equal(document.activeElement, document.body, 'must not steal focus after user switched to another tool');

    // 6. Click 1 on Claude Code while Click 2 is queued on Codex: Click 1 ending while back on Claude Code neither steals focus onto Codex’s plugin nor clears Click 2’s target.
    state.harness = 'claude-cli';
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const gateOne = new Promise<void>(resolve => { finishFirst = resolve; });
    const gateTwo = new Promise<void>(resolve => { finishSecond = resolve; });
    let callN = 0;
    api.turnPlugin = async (_s: unknown, _p: unknown, _w: unknown, tool: unknown) => {
      const t = tool as HarnessId;
      callN++;
      if (callN === 1) await gateOne; else await gateTwo;
      return { done: [{ source: '/markets/one', marketName: 'shared-name', plugin: 'alpha', tool: t, action: 'install', report: okReport(t, 'installed', true) }], before: null, back: [] };
    };
    domIds = [{ id: installIdOne }, { id: switchIdOne }, { id: 'harness-tab-plugins' }];
    draw();
    setActive(document.body);
    turnPlugin(marketOne, 'alpha', 'let-in', 'claude-cli');
    state.harness = 'codex-cli';
    turnPlugin(marketOne, 'alpha', 'let-in', 'codex-cli');
    state.harness = 'claude-cli';
    setActive(document.body);
    finishFirst();
    for (let i = 0; i < 30 && callN < 2; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(document.activeElement, document.body, 'Click 1 ending on Claude Code does not focus Codex’s queued target');
    state.harness = 'codex-cli';
    setActive(document.body);
    finishSecond();
    await waitTurns();
    assert.equal(document.activeElement?.id, switchIdOne, 'Click 2 keeps its own target and focuses it when finishing on Codex');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    setActive(null);
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    delete api.refresh;
    delete api.plugins;
    resetMarket();
  }
});

test('refused click on Pi Plugins tab keeps Claude Code’s install Undo intact', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const marketEast: MarketplaceView = {
    source: '/markets/east', origins: ['central-knot'], name: 'same-market', kind: 'folder', sourceLabel: 'Folder: east',
    plugins: [{ name: 'alpha', description: 'Alpha east.' }], states: { alpha: {} },
  };
  const view = setupWorld(marketEast, tools);
  putPageData(market.read, view);
  state.page = 'harnesses';
  state.harness = 'claude-cli';
  state.harnessTab = 'plugins';
  const waitTurns = async () => {
    for (let i = 0; i < 60 && (market.clicks.some(c => c.state !== 'ended') || !!state.busy); i++) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 20));
  };
  let nextResult: PluginTurnResult = { done: [] };
  api.turnPlugin = async () => nextResult;
  api.refresh = async () => state.home;
  api.plugins = async () => view;
  try {
    nextResult = {
      done: [{ source: '/markets/east', marketName: 'same-market', plugin: 'alpha', tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: '/markets/east', marketName: 'same-market', plugin: 'alpha', tool: 'claude-cli', action: 'remove' }],
    };
    turnPlugin(marketEast, 'alpha', 'let-in', 'claude-cli');
    await waitTurns();
    assert.equal(canUndo('claude-cli'), true, 'Claude Code install has Undo');

    state.harness = 'pi-cli';
    nextResult = { stopped: 'Its marketplace can’t be read now.', done: [] };
    turnPlugin(marketEast, 'alpha', 'let-in', 'pi-cli');
    await waitTurns();
    state.harness = 'claude-cli';
    assert.equal(canUndo('claude-cli'), true, 'refused click on Pi must not discard Claude Code’s only Undo');
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
    resetMarket();
  }
});

test('Harnesses Plugins tab runEnded focuses the acted same-name marketplace switch by source identity and scrolls an offscreen switch row into view', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const marketEast: MarketplaceView = {
    source: '/markets/east', origins: ['central-knot'], name: 'same-market', kind: 'folder', sourceLabel: 'Folder: east',
    plugins: [{ name: 'alpha', description: 'Alpha east.' }], states: { alpha: {} },
  };
  const marketWest: MarketplaceView = {
    source: '/markets/west', origins: ['central-knot'], name: 'same-market', kind: 'folder', sourceLabel: 'Folder: west',
    plugins: [{ name: 'alpha', description: 'Alpha west.' }], states: { alpha: {} },
  };
  const view: PluginsView = { ...setupWorld(marketEast, tools), marketplaces: [marketEast, marketWest] };
  putPageData(market.read, view);
  state.page = 'harnesses';
  state.harness = 'pi-cli';
  state.harnessTab = 'plugins';
  const waitTurns = async () => {
    for (let i = 0; i < 60 && (market.clicks.some(c => c.state !== 'ended') || !!state.busy); i++) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 20));
  };
  const setActive = (el: unknown) => { (document as unknown as { activeElement: unknown }).activeElement = el; };
  const scrollBox = makeElement('div');
  scrollBox.attrs.id = 'harness-body';
  scrollBox.className = 'scroll harness-scroll';
  scrollBox.scrollTop = 420;
  scrollBox.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300 });
  const eastRow = makeElement('div');
  eastRow.className = 'harness-plugin';
  const swEast = makeElement('button');
  const westRow = makeElement('div');
  westRow.className = 'harness-plugin';
  westRow.getBoundingClientRect = () => ({ top: -120, bottom: -68, height: 52 });
  const swWest = makeElement('button');
  swEast.attrs.id = harnessSwitchId('/markets/east', 'alpha');
  swWest.attrs.id = harnessSwitchId('/markets/west', 'alpha');
  swWest.getBoundingClientRect = () => ({ top: -110, bottom: -86, height: 24 });
  eastRow.append(swEast);
  westRow.append(swWest);
  scrollBox.append(eastRow, westRow);
  setRenderer(() => { renderedRoot = scrollBox; });
  renderedRoot = scrollBox;
  api.turnPlugin = async () => ({
    done: [{ source: '/markets/west', marketName: 'same-market', plugin: 'alpha', tool: 'pi-cli', action: 'install-items', report: okReport('pi-cli', 'installed', true) }],
    before: null,
    back: [{ source: '/markets/west', marketName: 'same-market', plugin: 'alpha', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }],
  });
  api.refresh = async () => state.home;
  api.plugins = async () => view;
  try {
    setActive(document.body);
    turnPlugin(marketWest, 'alpha', 'let-in', 'pi-cli');
    await waitTurns();
    assert.ok(scrollBox.scrollTop < 420, `offscreen focused switch row must scroll into view (scrollTop stayed ${scrollBox.scrollTop})`);
    assert.equal(document.activeElement?.id, swWest.attrs.id, 'focus must land on West’s switch by encoded source+plugin ID');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    setActive(null);
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
    resetMarket();
  }
});

test('addMarketplace routes errors, activity band, openAvailable, status-bar wording, nav guard, focus, and legacy blur by origin place', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const existing: MarketplaceView = {
    source: '/markets/existing', origins: ['central-knot'], name: 'existing', kind: 'folder', sourceLabel: 'Folder: existing',
    plugins: [{ name: 'old', description: 'Old.' }], states: { old: {} },
  };
  const addedMarket: MarketplaceView = {
    source: '/markets/fresh', origins: ['central-knot'], name: 'fresh', kind: 'folder', sourceLabel: 'Folder: fresh',
    plugins: [{ name: 'new-kit', description: 'New.' }], states: { 'new-kit': {} },
  };
  const baseView = setupWorld(existing, tools);
  const afterView: PluginsView = { ...baseView, marketplaces: [existing, addedMarket] };
  const setActive = (el: unknown) => { (document as unknown as { activeElement: unknown }).activeElement = el; };

  const openedFor: HarnessId[] = [];
  onOpenAvailable(tool => openedFor.push(tool));

  const root = makeElement('div');
  const inputEl = makeElement('input');
  inputEl.attrs.id = 'marketplace-source';
  const availToggle = makeElement('button');
  availToggle.attrs.id = 'harness-plugins-available-toggle';
  const openAddBtn = makeElement('button');
  openAddBtn.attrs.id = 'open-add-marketplace';
  const otherBtn = makeElement('button');
  otherBtn.attrs.id = 'nav-overview';
  root.append(inputEl, availToggle, openAddBtn, otherBtn);
  renderedRoot = root;

  const seenActivities: (string | undefined)[] = [];
  setRenderer(() => { seenActivities.push(market.activity); });

  let blurCount = 0;
  inputEl.blur = () => { blurCount += 1; setActive(document.body); };
  let otherBlurred = false;
  otherBtn.blur = () => { otherBlurred = true; setActive(document.body); };

  try {
    // 1. Failure on Harnesses Plugins tab: sets problem on that tool only, keeps draftSource & addOpen, never blurs input, draws adding activity immediately.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    market.draftSource = '/bad/path';
    market.addOpen = true;
    market.nav = { source: '/markets/existing', tab: 'plugins', plugin: 'old', find: 'keep', category: undefined };
    setActive(inputEl);
    let releaseFail!: () => void;
    api.addMarketplace = () => new Promise(resolve => {
      releaseFail = () => resolve({ problem: 'Folder not found.', view: baseView });
    });
    seenActivities.length = 0;
    const failRun = addMarketplace('/bad/path');
    assert.equal(seenActivities.includes('adding'), true, 'act() redraws immediately after market.activity starts');
    releaseFail();
    await failRun;
    assert.equal(market.problem, 'Folder not found.', 'problem stored on claude-cli');
    assert.equal(market.draftSource, '/bad/path', 'draftSource kept on error');
    assert.equal(market.addOpen, true, 'addOpen kept on error');
    assert.equal(blurCount, 0, 'error never blurs focused input');
    assert.ok(pluginsResult().some(n => textOf(n).includes('Folder not found.')), 'pluginsResult renders problem on claude-cli');
    state.page = 'plugins';
    assert.equal(market.problem, undefined, 'problem does not leak onto Plugin marketplaces');
    assert.deepEqual(pluginsResult(), [], 'no leaked alert band on Plugin marketplaces');

    // 2. Success on Harnesses Plugins tab: calls openAvailable(tool), preserves market.nav, uses "Marketplace already listed" on duplicate, focuses #harness-plugins-available-toggle.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    setActive(inputEl);
    api.addMarketplace = async () => ({ source: '/markets/fresh', view: afterView, already: false });
    await addMarketplace('/markets/fresh');
    assert.deepEqual(openedFor, ['claude-cli'], 'openAvailable called for claude-cli');
    assert.equal(market.nav.source, '/markets/existing', 'adding from Harnesses must not overwrite Plugin marketplaces nav');
    assert.equal(market.nav.plugin, 'old', 'adding from Harnesses preserves open plugin on Plugin marketplaces');
    assert.equal(market.draftSource, '');
    assert.equal(market.addOpen, false);
    assert.equal(state.outcome?.page, 'harnesses');
    assert.equal(state.outcome?.tool, 'claude-cli');
    assert.equal(state.outcome?.tab, 'plugins');
    assert.match(state.outcome?.text ?? '', /^Marketplace added: 1 plugin, nothing installed \(fresh\)\.$/);
    assert.equal(document.activeElement?.id, 'harness-plugins-available-toggle', 'focus moves to Available plugins toggle');

    // Duplicate add on Harnesses uses "Marketplace already listed" (and falls back to #open-add-marketplace when toggle absent).
    availToggle.attrs.id = 'removed-toggle';
    setActive(inputEl);
    api.addMarketplace = async () => ({ source: '/markets/fresh', view: afterView, already: true });
    await addMarketplace('/markets/fresh');
    assert.match(state.outcome?.text ?? '', /^Marketplace already listed:/);
    assert.equal(document.activeElement?.id, 'open-add-marketplace', 'falls back to #open-add-marketplace when toggle absent');
    availToggle.attrs.id = 'harness-plugins-available-toggle';

    // 3. Navigating away mid-add on Harnesses: announces in status bar without overwriting new page's outcome or stealing focus.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    let releaseLate!: () => void;
    api.addMarketplace = () => new Promise(resolve => {
      releaseLate = () => resolve({ source: '/markets/fresh', view: afterView, already: false });
    });
    const lateAdd = addMarketplace('/markets/fresh');
    state.page = 'overview';
    state.outcome = { page: 'overview', text: 'Overview kept.' };
    setActive(otherBtn);
    releaseLate();
    await lateAdd;
    assert.equal(state.outcome?.text, 'Overview kept.', 'late add does not overwrite new page outcome');
    assert.equal(document.activeElement?.id, 'nav-overview', 'late add does not steal focus');
    assert.match(state.said.text, /^Marketplace added:/, 'late add announces in status bar');

    // 4. Plugin marketplaces: uses "Marketplace already on this page", updates nav only when on plugins, preserves user-moved focus through legacy blur, and Add back lands on plugins.
    state.page = 'plugins';
    market.nav = { source: '/markets/existing', tab: 'plugins', plugin: undefined, find: '', category: undefined };
    setActive(inputEl);
    blurCount = 0;
    otherBlurred = false;
    let releasePlugins!: () => void;
    api.addMarketplace = () => new Promise(resolve => {
      releasePlugins = () => resolve({ source: '/markets/fresh', view: afterView, already: true });
    });
    const pluginsAdd = addMarketplace('/markets/fresh');
    // User moves focus to #nav-overview while add runs.
    setActive(otherBtn);
    releasePlugins();
    await pluginsAdd;
    assert.equal(market.nav.source, '/markets/fresh', 'Plugin marketplaces selects added source');
    assert.match(state.outcome?.text ?? '', /^Marketplace already on this page:/);
    assert.equal(otherBlurred, false, 'legacy blur preserves user-moved focus');
    assert.equal(document.activeElement?.id, 'nav-overview');

    // When focus did not move on Plugin marketplaces, legacy blur still runs (including via forgetMarketplace -> Add back).
    api.forgetMarketplace = async () => baseView;
    await forgetMarketplace('/markets/fresh');
    const addBackAct = state.outcome?.act;
    assert.equal(addBackAct?.id, 'outcome-add-back');
    setActive(inputEl);
    blurCount = 0;
    api.addMarketplace = async () => ({ source: '/markets/fresh', view: afterView, already: false });
    addBackAct!.run();
    for (let i = 0; i < 30 && !!state.busy; i++) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 10));
    assert.equal(state.outcome?.page, 'plugins');
    assert.equal(blurCount, 1, 'unmoved focus blurs on Plugin marketplaces Add back');
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    setActive(null);
    delete api.addMarketplace;
    delete api.forgetMarketplace;
    resetMarket();
  }
});

test('declineMarketplace routes Undo via tellAt/runLine on Harnesses, preserves generic actions, restores focus, survives read-only Look, drops on write or departure, and clearNotice matches place', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const offer = { source: 'anthropics/claude-plugins-official', name: 'claude-plugins-official', tools: ['claude-cli'] as HarnessId[] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', description: 'Kit.' }], states: { kit: {} },
  };
  const withOffer: PluginsView = { ...setupWorld(entry, tools), suggested: [offer] };
  const withoutOffer: PluginsView = { ...withOffer, suggested: [] };
  putPageData(market.read, withOffer);
  const setActive = (el: unknown) => { (document as unknown as { activeElement: unknown }).activeElement = el; };

  const root = makeElement('div');
  const declineBtn = makeElement('button');
  declineBtn.attrs.id = 'suggested-no-anthropics-claude-plugins-official';
  const undoBtn = makeElement('button');
  undoBtn.attrs.id = 'outcome-suggest-again';
  const addOfferBtn = makeElement('button');
  addOfferBtn.attrs.id = 'suggested-add-anthropics-claude-plugins-official';
  const inputEl = makeElement('input');
  inputEl.attrs.id = 'marketplace-source';
  root.append(declineBtn, undoBtn, addOfferBtn, inputEl);
  renderedRoot = root;
  setRenderer(() => {});

  api.plugins = async () => withOffer;
  api.instructions = async () => [];
  api.instructionBase = async () => ({ text: '', hash: 'h0', tools: [] });
  api.sources = async () => ({ sources: [] });

  try {
    // 1. Decline on Claude Code Plugins tab renders #outcome-suggest-again in pluginsResult() and moves focus to #outcome-suggest-again.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    setActive(declineBtn);
    api.declineMarketplace = async (_s, again) => (again ? withOffer : withoutOffer);
    await declineMarketplace(offer.source, offer.name);
    assert.equal(state.outcome?.page, 'harnesses');
    assert.equal(state.outcome?.tool, 'claude-cli');
    assert.equal(state.outcome?.tab, 'plugins');
    const shown = pluginsResult();
    assert.ok(shown.some(n => !!findById(n, 'outcome-suggest-again')), 'runLine renders suggestion Undo on Harnesses Plugins tab');
    assert.equal(document.activeElement?.id, 'outcome-suggest-again', 'focus moves cleanly to Undo after × button disappears');

    // Undo restores the suggestion and moves focus back cleanly (activity checked at step 7 below so queued-write failure surfaces first).
    const undo = state.outcome!.act!;
    let releaseUndo!: () => void;
    api.declineMarketplace = () => new Promise(resolve => { releaseUndo = () => resolve(withOffer); });
    setActive(undoBtn);
    undo.run();
    for (let i = 0; i < 30 && !releaseUndo; i++) await new Promise(r => setTimeout(r, 5));
    const undoActivity = String(market.activity);
    releaseUndo();
    for (let i = 0; i < 30 && !!state.busy; i++) await new Promise(r => setTimeout(r, 10));
    await new Promise(r => setTimeout(r, 10));
    assert.match(state.outcome?.text ?? '', /is suggested again\./);
    assert.equal(document.activeElement?.id, 'suggested-add-anthropics-claude-plugins-official', 'Undo restores focus to restored suggestion');
    api.declineMarketplace = async (_s, again) => (again ? withOffer : withoutOffer);

    // 2. Generic header action (e.g. carried home-switch outcome-go-back) on Harnesses Plugins tab is NOT hijacked by runLine.
    tell({ page: 'harnesses', text: 'Opened Practice copy.', act: { label: 'Go back', id: 'outcome-go-back', run: () => {} } });
    assert.deepEqual(pluginsResult(), [], 'generic non-suggestion action on Harnesses Plugins tab falls through to listResult()');
    state.outcome = undefined;

    // 3. Already-shown Undo clears on departure.
    const outcomeNow = () => state.outcome;
    await declineMarketplace(offer.source, offer.name);
    assert.ok(outcomeNow()?.act?.id === 'outcome-suggest-again');
    showPage('sources');
    assert.equal(outcomeNow(), undefined, 'already-shown Undo clears on departure');
    showPage('harnesses');
    assert.equal(outcomeNow(), undefined, 'departed Undo is not resurrected on return');

    // 4. Decline -> leave -> read-only Look (readsOnly: true) -> return claims header Undo!
    let releaseDecline!: () => void;
    api.declineMarketplace = () => new Promise(resolve => { releaseDecline = () => resolve(withoutOffer); });
    const pendingDecline = declineMarketplace(offer.source, offer.name);
    showPage('sources');
    releaseDecline();
    await pendingDecline;
    assert.equal(outcomeNow(), undefined, 'pending decline does not paint on Sources');
    await busy('Reading the link…', async () => {}, { readsOnly: true });
    showPage('harnesses');
    assert.equal(outcomeNow()?.act?.id, 'outcome-suggest-again', 'read-only Look preserves pending Undo and return claims it');
    assert.ok(pluginsResult().some(n => !!findById(n, 'outcome-suggest-again')));

    // 5. Decline -> leave for Plugin marketplaces -> queued write via turnPlugin -> return clears pending Undo!
    state.outcome = undefined;
    const queuedEntry = attachSwitches(withOffer, entry, {});
    const withQueuedOffer: PluginsView = { ...withOffer, marketplaces: [queuedEntry] };
    const withoutQueuedOffer: PluginsView = { ...withoutOffer, marketplaces: [queuedEntry] };
    putPageData(market.read, withQueuedOffer);
    api.plugins = async () => withoutQueuedOffer;
    api.refresh = async () => state.home;
    api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => ({
      done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'install', report: okReport('claude-cli', 'installed', true) }],
      before: null,
      back: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'claude-cli', action: 'remove' }],
    });
    let releaseDecline2!: () => void;
    api.declineMarketplace = () => new Promise(resolve => { releaseDecline2 = () => resolve(withoutQueuedOffer); });
    const pendingDecline2 = declineMarketplace(offer.source, offer.name);
    showPage('plugins');
    releaseDecline2();
    await pendingDecline2;
    turnPlugin(queuedEntry, 'kit', 'let-in', 'claude-cli');
    for (let i = 0; i < 60 && clickList.running; i++) await new Promise(r => setTimeout(r, 10));
    showPage('harnesses');
    assert.equal(outcomeNow(), undefined, 'a queued turnPlugin write clears the pending Undo slot');

    // 6. clearNotice matches active Harnesses tool/tab without dropping status-only clearing on active place.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'plugins';
    state.outcome = { page: 'harnesses', tool: 'codex-cli', tab: 'plugins', text: 'Codex status.' };
    clearNotice();
    assert.equal(state.outcome?.text, 'Codex status.', 'clearNotice on Claude does not drop Codex outcome');
    state.outcome = { page: 'harnesses', tool: 'claude-cli', tab: 'instructions', text: 'Instructions status.' };
    clearNotice();
    assert.equal(state.outcome?.text, 'Instructions status.', 'clearNotice on Plugins tab does not drop Instructions tab outcome');
    state.outcome = { page: 'harnesses', tool: 'claude-cli', tab: 'plugins', text: 'Marketplace added.' };
    clearNotice();
    assert.equal(state.outcome, undefined, 'clearNotice clears status-only outcome belonging to active tab');
    state.page = 'plugins';
    state.outcome = { page: 'plugins', text: 'Marketplace added.' };
    browse({ tab: 'about' });
    assert.equal(state.outcome, undefined, 'browse still clears status-only outcome on Plugin marketplaces');
    assert.equal(undoActivity, 'restoring', 'suggestion Undo runs under restoring activity, not adding');
    assert.equal(ACTIVITIES.restoring.band, 'Restoring suggestion…');
    leaveResults();
  } finally {
    setRenderer(() => {});
    renderedRoot = null;
    setActive(null);
    delete api.declineMarketplace;
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
    delete api.instructions;
    delete api.instructionBase;
    delete api.sources;
    resetMarket();
  }
});

test('Leaving a page takes a plugin run’s clean result in its header, with its Undo (pluginstate.ts leaveRun); one with a problem line, and one in a band, stay with their place', async () => {
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', description: 'Alpha.' }], states: { alpha: {} },
  };
  const view = setupWorld(baseEntry, ['claude-cli', 'pi-cli']);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });
  let fails = false;
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => ({
    done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'pi-cli', action: 'install-items',
      report: fails ? failReport('pi-cli', 'Its folder couldn’t be written.') : okReport('pi-cli', 'installed', true) }],
    before: null, back: fails ? [] : [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }], ...(fails ? {} : { recorded: true as const }),
  });
  api.refresh = async () => state.home;
  api.plugins = async () => market.view;
  /** alpha's switch clicked on the page open, and carried out. */
  const run = async () => {
    turnPlugin(entry, 'alpha', 'let-in');
    for (let i = 0; i < 60 && market.clicks.some(click => click.state !== 'ended'); i++) await new Promise(resolve => setTimeout(resolve, 5));
  };
  try {
    // Plugin marketplaces: a clean run's result and its Undo stay until the page is left.
    await run();
    assert.deepEqual([market.lastRun?.done[0]?.plugin, canUndo()], ['alpha', true]);
    leaveResults('library');
    assert.deepEqual([market.lastRun, canUndo()], [undefined, false], 'leaving Plugin marketplaces takes its clean result and its Undo');
    // One with a problem line stays.
    fails = true;
    await run();
    leaveResults('library');
    assert.equal(market.lastRun?.done[0]?.report.outcome, 'failed', 'a result with a problem line stays with its place');
    // Instructions says its run in a band: it stays too.
    fails = false;
    state.page = 'instructions';
    await run();
    leaveResults('library');
    assert.equal(market.lastRun?.done[0]?.report.outcome, 'installed', 'a run said in a band stays with its place');
    // A tool's Plugins tab is a place: another tool or tab is leaving it (harnesspage.ts goHarness).
    /** The run held for a tool's Plugins tab, looked at without moving there (no leaving). */
    const runOn = (tool: HarnessId) => { Object.assign(state, { page: 'harnesses', harness: tool, harnessTab: 'plugins' }); return market.lastRun; };
    runOn('claude-cli');
    await run();
    goHarness('pi-cli', 'plugins');
    assert.equal(runOn('claude-cli'), undefined, 'another tool’s tab takes Claude Code’s tab’s clean result');
    await run();
    goHarness('claude-cli', 'skills');
    assert.equal(runOn('claude-cli'), undefined, 'another tab of the same tool takes it too');
    // Leaving Harnesses takes every tool's clean result, not only the one on screen (one a move left there without leaving it).
    runOn('claude-cli');
    await run();
    state.harness = 'pi-cli';
    showPage('library');
    assert.equal(runOn('claude-cli'), undefined, 'leaving Harnesses takes Claude Code’s tab’s clean result, though Pi’s tab was on screen');
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
    state.page = 'plugins';
    resetMarket();
  }
});

test('An explicit Refresh takes a plugin run’s clean result in the header, with its Undo, on Plugin marketplaces and on a tool’s Plugins tab; one with a problem line stays, named; a background read keeps both', async () => {
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', description: 'Alpha.' }], states: { alpha: {} },
  };
  const view = setupWorld(baseEntry, ['claude-cli', 'pi-cli']);
  const entry = attachSwitches(view, baseEntry, {});
  putPageData(market.read, { ...view, marketplaces: [entry] });
  let fails = false;
  api.turnPlugin = async (source: unknown, plugin: unknown): Promise<PluginTurnResult> => ({
    done: [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'pi-cli', action: 'install-items',
      report: fails ? failReport('pi-cli', 'Its folder couldn’t be written.') : okReport('pi-cli', 'installed', true) }],
    before: null, back: fails ? [] : [{ source: source as string, marketName: 'team', plugin: plugin as string, tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }], ...(fails ? {} : { recorded: true as const }),
  });
  // Read again as main answers it: the home with what its passes caught up on (none here).
  api.refresh = async () => ({ ...state.home!, sync: { ...state.home!.sync, caughtUp: [] } });
  api.plugins = async () => market.view;
  // A tool's tab reads its instruction file with the plugins (app.ts loadPageData).
  api.instructions = async () => [];
  api.instructionBase = async () => null;
  const run = async () => {
    turnPlugin(entry, 'alpha', 'let-in');
    for (let i = 0; i < 60 && market.clicks.some(click => click.state !== 'ended'); i++) await new Promise(resolve => setTimeout(resolve, 5));
  };
  try {
    await run();
    await loadPlugins(false);
    assert.deepEqual([market.lastRun?.done[0]?.plugin, canUndo()], ['alpha', true], 'a background read keeps a clean result and its Undo');
    await readAgain();
    assert.deepEqual([market.lastRun, canUndo()], [undefined, false], 'Refresh on Plugin marketplaces takes a clean result and its Undo');
    fails = true;
    await run();
    await readAgain();
    assert.deepEqual([market.lastRun?.done[0]?.report.outcome, market.lastRun?.reread], ['failed', true], 'Refresh keeps a result with a problem line, only named from now on');
    // Claude Code's Plugins tab reads plugins without fetching each marketplace anew (app.ts loadPageData): its Refresh ends it too.
    fails = false;
    Object.assign(state, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins' });
    await run();
    assert.deepEqual([market.lastRun?.place, canUndo()], ['claude-cli', true]);
    await readAgain();
    assert.deepEqual([market.lastRun, canUndo()], [undefined, false], 'Refresh on Claude Code’s Plugins tab takes its clean result and its Undo');
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    delete api.plugins;
    delete api.instructions;
    delete api.instructionBase;
    state.page = 'plugins';
    resetMarket();
  }
});

test('readShown skips REMOTE_READ_AHEAD when off the Plugins page (e.g. harnesses) and runs it on the Plugins page', async () => {
  const remoteEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'remote-kit', description: 'Remote plugin.', from: { label: 'acme/remote-kit', url: 'https://github.com/acme/remote-kit' } }],
    states: { 'remote-kit': {} },
  };
  const view = setupWorld(remoteEntry, ['claude-cli', 'codex-cli']);
  const entry = attachSwitches(view, remoteEntry, {});
  const fullView = { ...view, marketplaces: [entry] };
  const detailCalls: unknown[][] = [];
  api.plugins = async () => fullView;
  api.pluginDetail = async (...args: unknown[]) => {
    detailCalls.push(args);
    return null;
  };
  try {
    state.page = 'harnesses';
    market.nav = { source: '/markets/team', tab: 'plugins', find: '' };
    market.details.set('/markets/team\u0000remote-kit', { reading: false, value: null });
    await loadPlugins(false, state.home?.readId);
    assert.equal(market.view?.marketplaces[0]?.plugins[0]?.name, 'remote-kit', 'marketplace view still loads on harnesses');
    assert.deepEqual(detailCalls, [], 'no REMOTE_READ_AHEAD pluginDetail fetch while state.page === harnesses');

    state.page = 'plugins';
    await loadPlugins(false, state.home?.readId);
    assert.deepEqual(detailCalls, [['/markets/team', 'remote-kit']], 'REMOTE_READ_AHEAD fetches remote plugin detail on plugins page');
  } finally {
    delete api.plugins;
    delete api.pluginDetail;
    state.page = 'plugins';
    resetMarket();
  }
});
