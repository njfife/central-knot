// Bulk plugin turn & Undo unit tests (pluginstate.ts turnPluginsBulk / undoLast / retire, pluginstatus.ts bulkPluginCheck):
// per-direction eligibility, skipped rows, sequential turn accumulation, record-only restores, partial failures,
// home-wide stops & exceptions with unreached rows, reverse-order Undo with "Undo the rest", and stale Undo retirement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';
import type { ActionReport, HarnessId, MarketplaceView, PluginTurn, PluginTurnResult, PluginsView } from '../src/types.ts';
import type { PluginEntry } from '../src/pluginrecord.ts';
import type { PluginOp } from '../src/pluginplan.ts';

const api: Record<string, (...args: unknown[]) => unknown> = {};
installDom(new Proxy(api, { get: (target, name) => target[name as string] }), { userAgent: 'Linux' });

const { setRenderer, state } = await import('../src/app.ts');
const { market, resetMarket, retire, turnPluginsBulk, undoLabel, undoLast, canUndo, lastLines } = await import('../src/pluginstate.ts');
const { pluginsResult } = await import('../src/pluginspage.ts');
const { bulkPluginCheck, ONLY_INSTRUCTIONS, toolNow } = await import('../src/pluginstatus.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { putPageData } = await import('../src/pagedata.ts');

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
    if (plugin === 'rec-only') return { done: [], before: recBefore, back: [] };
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
