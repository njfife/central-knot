// Shared plugin box verdict and per-tool plugin partition (pluginparts.ts boxVerdict / pluginsForTool):
// verifies parity with markCell and toolBox, instructions-only exclusion across all unticked states,
// kept-off staying active, preview-only staying available with off, item-only capabilities and all-clash,
// duplicate marketplace names, and incomplete-read signaling.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Components, HarnessId, MarketplaceView, PluginsView } from '../src/types.ts';
import { findNode, installDom, type FakeNode } from './domstub.ts';

installDom({}, { userAgent: 'Linux' });

const { state: app } = await import('../src/app.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');
const { ONLY_INSTRUCTIONS, toolNow } = await import('../src/pluginstatus.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { boxVerdict, markCell, pluginsForTool, toolBox } = await import('../src/pluginparts.ts');

const parts = (overrides: Partial<Components> = {}): Components => ({
  skills: 0, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false,
  hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [],
  ...overrides,
});

function buildView(
  tools: HarnessId[],
  markets: MarketplaceView[],
  opts: {
    clis?: Partial<Record<HarnessId, boolean>>;
    canWrite?: boolean;
    reason?: string;
    switchProblem?: string;
    entries?: Record<string, { on: boolean; except: HarnessId[] } | undefined>;
    unknownTools?: Partial<Record<HarnessId, boolean>>;
  } = {},
): PluginsView {
  const clis = Object.fromEntries(tools.map(t => [t, opts.clis?.[t] ?? true]));
  const view = {
    home: '/tmp/h',
    tools,
    clis,
    canWrite: opts.canWrite ?? true,
    ...(opts.reason ? { reason: opts.reason } : {}),
    ...(opts.switchProblem ? { switchProblem: opts.switchProblem } : {}),
    desktopOnly: {},
    via: {},
    versions: {},
    suggested: [],
    marketplaces: markets,
  } as unknown as PluginsView;
  view.marketplaces = markets.map(entry => ({
    ...entry,
    switches: Object.fromEntries(entry.plugins.map(plugin => {
      const rec = opts.entries?.[`${entry.source}:${plugin.name}`] ?? opts.entries?.[plugin.name];
      return [plugin.name, {
        ...(rec ? { entry: rec } : {}),
        tools: Object.fromEntries(tools.map(tool => [
          tool,
          owedTo(rec, tool, toolNow(view, entry, plugin.name, tool, plugin.components, !!opts.unknownTools?.[tool]), tools),
        ])),
      }];
    })),
  }));
  return view;
}

test('boxVerdict matches markCell and toolBox across native states and excludes instructions-only in every unticked state', () => {
  resetMarket();
  app.busy = undefined;
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const marketA: MarketplaceView = {
    source: '/m/a', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'team',
    plugins: [
      { name: 'installed-p', description: 'Installed.', components: parts({ skills: 1 }) },
      { name: 'kept-off-p', description: 'Kept off.', components: parts({ skills: 1 }) },
      { name: 'absent-p', description: 'Absent.', components: parts({ skills: 1 }) },
      { name: 'missing-p', description: 'Missing.', components: parts({ skills: 1 }) },
      { name: 'waits-p', description: 'Waits.', components: parts({ skills: 1 }) },
      { name: 'not-brought-p', description: 'Not brought.', components: parts({ skills: 1 }) },
      { name: 'ins-absent', description: 'Ins absent.', onlyInstructions: true },
      { name: 'ins-missing', description: 'Ins missing.', onlyInstructions: true },
      { name: 'ins-waits', description: 'Ins waits.', onlyInstructions: true },
      { name: 'ins-not-brought', description: 'Ins not brought.', onlyInstructions: true },
      { name: 'ins-kept-off', description: 'Ins kept off.', onlyInstructions: true },
      { name: 'not-known-p', description: 'Not known.', components: parts({ skills: 1 }) },
    ],
    states: {
      'installed-p': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p/i' } },
      'kept-off-p': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p/k', off: true } },
      'absent-p': {},
      'missing-p': {},
      'waits-p': {},
      'not-brought-p': { 'codex-cli': { state: 'installed', version: '1.0.0', path: '/p/nb', off: true } },
      'ins-absent': {},
      'ins-missing': {},
      'ins-waits': {},
      'ins-not-brought': { 'codex-cli': { state: 'installed', version: '1.0.0', path: '/p/inb', off: true } },
      'ins-kept-off': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p/iko', off: true } },
      'not-known-p': { 'claude-cli': { state: 'not-known', reason: 'Plugin folder unreadable.' } },
    },
  };
  const codexMarket: MarketplaceView = {
    source: '/m/codex', origins: ['central-knot'], name: 'codex-cat', kind: 'folder', sourceLabel: 'codex-cat',
    codexOnly: 'Only Codex reads this marketplace.',
    plugins: [{ name: 'codex-plug', description: 'Codex only.', components: parts({ skills: 1 }) }],
    states: { 'codex-plug': {} },
  };
  const unreadMarket: MarketplaceView = {
    source: '/m/broken', origins: ['central-knot'], name: 'broken-cat', kind: 'folder', sourceLabel: 'broken-cat',
    problem: 'Could not reach repository.',
    plugins: [],
    states: {},
  };
  const view = buildView(tools, [marketA, codexMarket, unreadMarket], {
    entries: {
      'installed-p': { on: true, except: [] },
      'kept-off-p': { on: false, except: [] },
      'missing-p': { on: true, except: [] },
      'waits-p': { on: true, except: [] },
      'not-brought-p': { on: true, except: [] },
      'ins-missing': { on: true, except: [] },
      'ins-waits': { on: true, except: [] },
      'ins-not-brought': { on: true, except: [] },
      'ins-kept-off': { on: false, except: [] },
    },
  });
  // Mark waits-p and ins-waits as background-waiting and not-brought-p / ins-not-brought as offElsewhere.
  const entryA = view.marketplaces[0]!;
  entryA.switches!['waits-p']!.tools['claude-cli'] = { wanted: true, has: 'none', takes: true, act: 'install', background: true };
  entryA.switches!['ins-waits']!.tools['claude-cli'] = { wanted: true, has: 'none', takes: true, act: 'install', background: true };
  entryA.switches!['not-brought-p']!.tools['claude-cli'] = { wanted: true, has: 'none', takes: true, act: 'install', offElsewhere: true };
  entryA.switches!['ins-not-brought']!.tools['claude-cli'] = { wanted: true, has: 'none', takes: true, act: 'install', offElsewhere: true };
  putPageData(market.read, view);

  // Verify boxVerdict matches markCell (grid=true) and toolBox (grid=false) for every plugin in marketA.
  for (const plugin of entryA.plugins) {
    const gridV = boxVerdict(view, entryA, plugin, 'claude-cli', undefined, true);
    const cell = markCell(view, entryA, plugin, 'claude-cli', 0, undefined) as unknown as FakeNode;
    const cellCtrl = findNode(cell, el => el.className.split(/\s+/).includes('cell-button'))!;
    assert.equal(cellCtrl.attrs['data-state'], gridV.mark, `markCell data-state for ${plugin.name}`);
    assert.equal(cellCtrl.tag === 'button', !gridV.box.held && !gridV.off, `markCell interactive parity for ${plugin.name}`);

    const boxV = boxVerdict(view, entryA, plugin, 'claude-cli', undefined, false);
    const boxEl = toolBox(view, entryA, plugin, 'claude-cli', 0, undefined) as unknown as FakeNode;
    const boxBtn = findNode(boxEl, el => el.tag === 'button')!;
    assert.equal(boxBtn.attrs['data-state'], boxV.mark, `toolBox data-state for ${plugin.name}`);
    assert.equal('disabled' in boxBtn.attrs, !!boxV.off, `toolBox disabled parity for ${plugin.name}`);
  }

  // Instructions-only kept-off preserves markCell (grid=true: off undefined) vs toolBox (grid=false: off set), while canLetIn is false in both.
  const insKeptOff = entryA.plugins.find(p => p.name === 'ins-kept-off')!;
  assert.equal(boxVerdict(view, entryA, insKeptOff, 'claude-cli', undefined, true).off, undefined);
  assert.equal(boxVerdict(view, entryA, insKeptOff, 'claude-cli', undefined, false).off, ONLY_INSTRUCTIONS);
  assert.equal(boxVerdict(view, entryA, insKeptOff, 'claude-cli', undefined, true).canLetIn, false);

  // Instructions-only in absent, missing, waits, not-brought all carry ONLY_INSTRUCTIONS and canLetIn = false.
  for (const name of ['ins-absent', 'ins-missing', 'ins-waits', 'ins-not-brought']) {
    const plugin = entryA.plugins.find(p => p.name === name)!;
    const v = boxVerdict(view, entryA, plugin, 'claude-cli', undefined, true);
    assert.equal(v.canLetIn, false, `${name} must not be available`);
    assert.ok(v.off?.includes(ONLY_INSTRUCTIONS), `${name} carries ONLY_INSTRUCTIONS (got ${v.off})`);
  }

  // pluginsForTool on claude-cli: active has installed + kept-off + ins-kept-off; available has absent, missing, waits, not-brought;
  // excludes codex-plug, not-known-p, and every unticked instructions-only plugin; reports unknown + unreadable.
  const claude = pluginsForTool(view, 'claude-cli')!;
  assert.deepEqual(claude.active.map(x => x.plugin.name), ['installed-p', 'kept-off-p', 'ins-kept-off']);
  assert.deepEqual(claude.available.map(x => x.plugin.name), ['absent-p', 'missing-p', 'not-brought-p', 'waits-p']);
  assert.deepEqual(claude.unknown.map(x => x.plugin.name), ['not-known-p']);
  assert.deepEqual(claude.unreadable, ['broken-cat']);
  assert.equal(claude.hasUnknown, false);

  // pluginsForTool on codex-cli includes codex-plug.
  const codex = pluginsForTool(view, 'codex-cli')!;
  assert.ok(codex.available.some(x => x.plugin.name === 'codex-plug'), 'codex-cli sees codex-only plugin');

  // Unmanaged tool returns null.
  assert.equal(pluginsForTool(view, 'pi-cli'), null);
  resetMarket();
});

test('pluginsForTool handles missing CLI, preview-only / switchProblem keeping available with off, duplicate marketplace names, and item-only capabilities / clashes / unknown', () => {
  resetMarket();
  app.busy = undefined;
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'antigravity-cli'];
  const dupOne: MarketplaceView = {
    source: '/m/z-first', origins: ['central-knot'], name: 'same-cat', kind: 'folder', sourceLabel: 'same-cat',
    plugins: [
      { name: 'zeta', displayName: 'Shared Tool', description: 'From z-first.', components: parts({ skills: 1 }) },
      { name: 'hooks-only', description: 'Hooks only.', components: parts({ hooks: true }) },
      { name: 'agents-only', description: 'Agents only.', components: parts({ agents: 1 }) },
      { name: 'clash-all', description: 'All clash in Pi.', components: parts({ skills: 1 }) },
      { name: 'active-items', description: 'Items active in Pi.', components: parts({ skills: 1, mcp: 1 }) },
    ],
    states: { zeta: {}, 'hooks-only': {}, 'agents-only': {}, 'clash-all': {}, 'active-items': {} },
    items: {
      'clash-all': {
        lines: [{ kind: 'skill', key: 'mine', name: 'mine', state: 'linked' }],
        on: { 'pi-cli': 0, 'antigravity-cli': 0 }, of: { 'pi-cli': 1, 'antigravity-cli': 1 },
        notIn: { 'pi-cli': { tickHelps: false, reasons: ['mine: you keep your own skill by that name, not the plugin’s.'] } },
      },
      'active-items': {
        lines: [
          { kind: 'skill', key: 's1', name: 's1', state: 'linked' },
          { kind: 'mcp', key: 'm1', name: 'm1', state: 'not-brought', why: 'clash' },
        ],
        on: { 'pi-cli': 1 }, of: { 'pi-cli': 2 },
        yours: { 'pi-cli': [{ kind: 'mcp', key: 'm1', name: 'm1' }] },
      },
    },
  };
  const dupTwo: MarketplaceView = {
    source: '/m/a-second', origins: ['central-knot'], name: 'same-cat', kind: 'folder', sourceLabel: 'same-cat',
    plugins: [
      { name: 'alpha', displayName: 'Shared Tool', description: 'From a-second.', components: parts({ skills: 1 }) },
    ],
    states: { alpha: {} },
  };

  // 1. Missing CLI on Claude Code excludes all uninstalled plugins from available.
  const noCliView = buildView(tools, [dupOne, dupTwo], { clis: { 'claude-cli': false } });
  putPageData(market.read, noCliView);
  assert.deepEqual(pluginsForTool(noCliView, 'claude-cli')!.available, []);

  // 2. Preview-only keeps eligible plugins in available with off set; duplicate marketplace names tie-break by source.
  const previewView = buildView(tools, [dupOne, dupTwo], { canWrite: false, reason: 'Preview only: read-only home.' });
  putPageData(market.read, previewView);
  const claudePreview = pluginsForTool(previewView, 'claude-cli')!;
  assert.ok(claudePreview.available.length > 0);
  assert.ok(claudePreview.available.every(x => x.off === 'Preview only: read-only home.'));
  const sharedRows = claudePreview.available.filter(x => (x.plugin.displayName ?? x.plugin.name) === 'Shared Tool');
  assert.deepEqual(sharedRows.map(x => x.entry.source), ['/m/a-second', '/m/z-first'], 'same title and market name tie-break by source');

  // 3. Item-only Pi: active-items in active; agents-only & both Shared Tool in available; hooks-only & all-clash excluded.
  const writableView = buildView(tools, [dupOne, dupTwo]);
  putPageData(market.read, writableView);
  const pi = pluginsForTool(writableView, 'pi-cli')!;
  assert.deepEqual(pi.active.map(x => x.plugin.name), ['active-items']);
  assert.deepEqual(pi.available.map(x => `${x.entry.source}:${x.plugin.name}`), [
    '/m/z-first:agents-only',
    '/m/a-second:alpha',
    '/m/z-first:zeta',
  ]);
  assert.equal(pi.hasUnknown, false);

  // 4. Item-only Antigravity: excludes agents-only and hooks-only, keeps skills plugins.
  const ag = pluginsForTool(writableView, 'antigravity-cli')!;
  assert.deepEqual(ag.active, []);
  assert.deepEqual(ag.available.map(x => x.plugin.name), ['active-items', 'clash-all', 'alpha', 'zeta']);

  // 5. Unreadable parts record (has: 'unknown') sets hasUnknown = true on Pi and omits available.
  const unknownPartsView = buildView(tools, [dupOne], { unknownTools: { 'pi-cli': true } });
  putPageData(market.read, unknownPartsView);
  const piUnknown = pluginsForTool(unknownPartsView, 'pi-cli')!;
  assert.equal(piUnknown.hasUnknown, true);
  assert.deepEqual(piUnknown.available, []);
  resetMarket();
});
