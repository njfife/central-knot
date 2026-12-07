// Shared plugin box verdict and per-tool plugin partition (pluginparts.ts boxVerdict / pluginsForTool):
// verifies parity with markCell and toolBox, instructions-only exclusion across all unticked states,
// kept-off staying active, preview-only staying available with off, item-only capabilities and all-clash,
// duplicate marketplace names, and incomplete-read signaling.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Components, HarnessId, MarketplaceView, PluginsView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let renderedBox: FakeNode | null = null;
const pickedFolders: (string | undefined)[] = [];
const addedSources: string[] = [];
const declinedSources: [string, boolean | undefined][] = [];
installDom({
  pickMarketplaceFolder: async () => pickedFolders.shift(),
  addMarketplace: async (source: string) => { addedSources.push(source); return { source, view: market.view }; },
  declineMarketplace: async (source: string, again?: boolean) => { declinedSources.push([source, again]); return market.view; },
}, { userAgent: 'Linux', byId: id => (renderedBox ? findById(renderedBox, id) : undefined) });

const { setRenderer, state: app } = await import('../src/app.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');
const { ONLY_INSTRUCTIONS, toolNow } = await import('../src/pluginstatus.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { addBox, boxVerdict, markCell, pluginsForTool, suggestions, toolBox } = await import('../src/pluginparts.ts');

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
        onNames: {},
        lines: [{ kind: 'skill', key: 'mine', name: 'mine', state: 'linked' }],
        on: { 'pi-cli': 0, 'antigravity-cli': 0 }, of: { 'pi-cli': 1, 'antigravity-cli': 1 },
        notIn: { 'pi-cli': { tickHelps: false, reasons: ['mine: you keep your own skill by that name, not the plugin’s.'] } },
      },
      'active-items': {
        onNames: {},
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

test('shared addBox and suggestions render open/collapsed forms, restore focus on Escape and Close, stay enabled in preview-only homes, and hide empty suggestions', () => {
  resetMarket();
  app.busy = undefined;
  market.draftSource = '';
  market.addOpen = false;

  const previewEmptyView = {
    ...buildView(['claude-cli'], [], { canWrite: false, reason: 'Preview only: read-only home.' }),
    suggested: [{ source: 'anthropics/claude-plugins-official', name: 'claude-plugins-official', tools: ['claude-cli'] as HarnessId[] }],
  } as unknown as PluginsView;
  putPageData(market.read, previewEmptyView);

  // 1. Open first-marketplace form: input, Add, Folder…, Other links infoMark, no Close button; Folder… and Add enabled in preview-only once non-blank.
  const firstBox = addBox(true) as unknown as FakeNode;
  renderedBox = firstBox;
  assert.ok(findById(firstBox, 'marketplace-source'));
  assert.ok(findById(firstBox, 'add-marketplace'));
  assert.ok(findById(firstBox, 'pick-marketplace-folder'));
  assert.ok(findById(firstBox, 'market-add-sources-info'));
  assert.equal(findById(firstBox, 'close-add-marketplace'), undefined);
  assert.equal('disabled' in findById(firstBox, 'pick-marketplace-folder')!.attrs, false, 'Folder… stays enabled in preview-only home');
  assert.equal('disabled' in findById(firstBox, 'add-marketplace')!.attrs, true, 'Add stays disabled while blank');

  market.draftSource = '/tmp/market';
  const typedFirst = addBox(true) as unknown as FakeNode;
  renderedBox = typedFirst;
  assert.equal('disabled' in findById(typedFirst, 'add-marketplace')!.attrs, false, 'Add enables in preview-only home once text is entered');

  // 2. suggestions returns null when empty (item-only or bundled), and renders Add + Don’t suggest when populated.
  const noOffersView = buildView(['pi-cli'], []);
  assert.equal(suggestions(noOffersView, 'first'), null, 'empty suggested returns null');
  const offersNode = suggestions(previewEmptyView, 'first') as unknown as FakeNode;
  assert.ok(offersNode);
  assert.ok(findById(offersNode, 'suggested-add-anthropics-claude-plugins-official'));
  assert.ok(findById(offersNode, 'suggested-no-anthropics-claude-plugins-official'));
  assert.equal('disabled' in findById(offersNode, 'suggested-add-anthropics-claude-plugins-official')!.attrs, false, 'Suggested Add stays enabled in preview-only');
  assert.equal('disabled' in findById(offersNode, 'suggested-no-anthropics-claude-plugins-official')!.attrs, false, 'Suggested decline stays enabled in preview-only');

  // 3. Collapsed foot form: opens on click, Escape keeps draftSource & focuses #open-add-marketplace, Close clears draftSource & focuses #open-add-marketplace.
  market.draftSource = 'owner/repo';
  market.addOpen = false;
  const redraw = () => { renderedBox = addBox(false, suggestions(previewEmptyView, 'add')) as unknown as FakeNode; };
  setRenderer(redraw);
  try {
    redraw();
    assert.ok(findById(renderedBox!, 'open-add-marketplace'));
    assert.equal(findById(renderedBox!, 'marketplace-source'), undefined);

    findById(renderedBox!, 'open-add-marketplace')!.click();
    assert.equal(market.addOpen, true);
    assert.ok(findById(renderedBox!, 'marketplace-source'));
    assert.ok(findById(renderedBox!, 'close-add-marketplace'));
    assert.ok(findById(renderedBox!, 'suggested-add-anthropics-claude-plugins-official'));

    // Escape closes panel, keeps draftSource, and restores focus to #open-add-marketplace.
    let prevented = false, stopped = false;
    (renderedBox as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.({
      key: 'Escape', defaultPrevented: false,
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
    });
    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(market.addOpen, false);
    assert.equal(market.draftSource, 'owner/repo', 'Escape preserves draftSource');
    assert.ok(findById(renderedBox!, 'open-add-marketplace')!.focused > 0, 'Escape focuses #open-add-marketplace');

    // Re-open, then Close clears draftSource and restores focus to #open-add-marketplace.
    findById(renderedBox!, 'open-add-marketplace')!.click();
    assert.equal(market.addOpen, true);
    findById(renderedBox!, 'close-add-marketplace')!.click();
    assert.equal(market.addOpen, false);
    assert.equal(market.draftSource, '', 'Close clears draftSource');
    assert.ok(findById(renderedBox!, 'open-add-marketplace')!.focused > 0, 'Close focuses #open-add-marketplace');
  } finally {
    setRenderer(() => {});
    renderedBox = null;
    market.draftSource = '';
    market.addOpen = false;
    resetMarket();
  }
});

test('updateButton: the label names where the click writes, the tools the plugin is updated in whole and “the Library” where its items come too (a read of them reaches wherever each is placed), the same on the panel and a list row; and markCell renders read-only spans during Select', async () => {
  const { updateButton } = await import('../src/pluginparts.ts');
  const op = (tool: HarnessId, action: 'update' | 'update-items') => ({ source: '/m', marketName: 'team', plugin: 'kit', tool, action });
  const panel = (ops: ReturnType<typeof op>[]) => updateButton(ops, 'u0') as unknown as FakeNode;
  const row = (ops: ReturnType<typeof op>[]) => updateButton(ops, 'u1', { row: true }) as unknown as FakeNode;
  const said = (button: FakeNode) => [textOf(button), button.attrs['aria-label']];
  // One update: the whole plugin in Claude Code, its Library items read again (in Pi and OpenCode, which hold them). Both buttons
  // name Claude Code and the Library; the tools of the items' read are not named, here or in the hover.
  const plan = [op('claude-cli', 'update'), op('pi-cli', 'update-items'), op('opencode-cli', 'update-items')];
  assert.deepEqual([said(panel(plan)), said(row(plan))], [['Update in Claude Code and the Library', undefined], ['Update in Claude Code and the Library', undefined]]);
  assert.equal(row(plan).attrs.title, 'Updates it in Claude Code now. An update can’t be undone. Brings its Library items up to date from the plugin now; History can undo each.');
  // Each place is named while there are three at most (the Library one of them), with one "and"; past three the tools are
  // counted, each named in the accessible name.
  assert.deepEqual(said(panel([op('claude-cli', 'update'), op('codex-cli', 'update'), op('pi-cli', 'update-items')])),
    ['Update in Claude Code, Codex and the Library', undefined]);
  assert.deepEqual(said(panel([op('claude-cli', 'update'), op('copilot-cli', 'update'), op('codex-cli', 'update'), op('pi-cli', 'update-items')])),
    ['Update in 3 tools and the Library', 'Update in 3 tools and the Library: Claude Code, Copilot CLI and Codex']);
  // Library items alone: no tool named, on the panel as on the row.
  assert.deepEqual([said(panel([op('pi-cli', 'update-items')])), said(row([op('pi-cli', 'update-items'), op('opencode-cli', 'update-items')]))],
    [['Update Library items', undefined], ['Update Library items', undefined]]);
  assert.equal(panel([op('pi-cli', 'update-items')]).attrs.title, 'Brings its Library items up to date from the plugin now; History can undo each.');
  // The whole plugin alone: where, on the panel as on the row; the three tools that take a plugin whole are each named.
  assert.deepEqual([said(panel([op('claude-cli', 'update')])), said(row([op('claude-cli', 'update')]))],
    [['Update in Claude Code', undefined], ['Update in Claude Code', undefined]]);
  assert.deepEqual(said(panel([op('claude-cli', 'update'), op('copilot-cli', 'update')])), ['Update in Claude Code and Copilot CLI', undefined]);
  assert.deepEqual(said(panel([op('claude-cli', 'update'), op('copilot-cli', 'update'), op('codex-cli', 'update')])),
    ['Update in Claude Code, Copilot CLI and Codex', undefined]);
  assert.equal(panel([op('claude-cli', 'update'), op('copilot-cli', 'update')]).attrs.title, 'Updates it in Claude Code and Copilot CLI now. An update can’t be undone.');

  resetMarket();
  app.busy = undefined;
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const entry: MarketplaceView = {
    source: '/m/a', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'team',
    plugins: [{ name: 'kit', description: 'Kit.', components: parts({ skills: 1 }) }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p/i' } } },
  };
  const view = buildView(tools, [entry], { entries: { kit: { on: true, except: [] } } });
  const m = view.marketplaces[0]!;
  putPageData(market.read, view);

  // Settled cells render as quiet read-only spans during Select (never disabled buttons or "Done ends selecting").
  for (const tool of tools) {
    const cell = markCell(view, m, m.plugins[0]!, tool, 0, undefined, true) as unknown as FakeNode;
    const mark = findNode(cell, el => el.className.split(/\s+/).includes('cell-button'))!;
    assert.equal(mark.tag, 'span', `${tool} renders quiet span during Select`);
    assert.equal(mark.attrs.role, 'img');
    assert.ok(mark.className.split(/\s+/).includes('cell-plain'));
    assert.doesNotMatch(mark.attrs.title ?? '', /Done ends selecting/);
  }
  // Working cell still stays working and stops click propagation during Select.
  market.working = { source: '/m/a', plugin: 'kit', tools: ['claude-cli'] };
  const working = markCell(view, m, m.plugins[0]!, 'claude-cli', 0, undefined, true) as unknown as FakeNode;
  assert.ok(findNode(working, el => el.className.split(/\s+/).includes('cell-working')));
  resetMarket();
});

test('markCell renders quiet On and Some text spans in Select mode while keeping icon-only status marks and accessible labels', () => {
  resetMarket();
  app.busy = undefined;
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const entry: MarketplaceView = {
    source: '/m/a', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'team',
    plugins: [
      { name: 'kit', version: '2.0.0', description: 'Kit.', components: parts({ skills: 2 }) },
      { name: 'off-kit', version: '1.0.0', description: 'Off.', components: parts({ skills: 1 }) },
    ],
    states: {
      kit: {
        'claude-cli': { state: 'installed', version: '2.0.0', path: '/p/c' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/p/g' },
        'codex-cli': { state: 'installed', version: '2.0.0', path: '/p/x', off: true },
      },
      'off-kit': {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/p/c2' },
      },
    },
    items: {
      kit: { onNames: {}, on: { 'pi-cli': 2, 'opencode-cli': 1, 'antigravity-cli': 1 }, of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 }, lines: [] },
      'off-kit': { onNames: {}, on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, lines: [] },
    },
  };
  const view = buildView(tools, [entry], {
    entries: {
      kit: { on: true, except: ['antigravity-cli'] },
      'off-kit': { on: false, except: [] },
    },
  });
  const m = view.marketplaces[0]!;
  putPageData(market.read, view);

  const inspect = (pluginIndex: number, tool: HarnessId) => {
    const cell = markCell(view, m, m.plugins[pluginIndex]!, tool, 0, m.plugins[pluginIndex]!.version, true) as unknown as FakeNode;
    const mark = findNode(cell, el => el.className.split(/\s+/).includes('cell-button'))!;
    const stateSpan = findNode(mark, el => el.className.split(/\s+/).includes('cell-select-state'));
    const svg = findNode(mark, el => el.tag === 'svg');
    return { mark, stateText: stateSpan ? textOf(stateSpan) : null, hasSvg: !!svg, state: mark.attrs['data-state'], title: mark.attrs.title };
  };

  // Active installed / outdated / full items -> quiet On span with zero SVG.
  for (const [tool, expectedState] of [['claude-cli', 'installed'], ['copilot-cli', 'outdated'], ['pi-cli', 'items']] as const) {
    const res = inspect(0, tool);
    assert.equal(res.state, expectedState);
    assert.equal(res.stateText, 'On', `${tool} (${expectedState}) renders quiet On text in Select`);
    assert.equal(res.hasSvg, false, `${tool} (${expectedState}) renders zero SVG check in Select`);
    assert.equal(res.mark.attrs.role, 'img');
    assert.ok(res.mark.className.split(/\s+/).includes('cell-plain'));
    assert.ok((res.title ?? '').length > 0);
  }

  // Partial items AND partial item-only stays -> quiet Some span with zero minus SVG.
  for (const [tool, expectedState] of [['opencode-cli', 'items'], ['antigravity-cli', 'stays']] as const) {
    const res = inspect(0, tool);
    assert.equal(res.state, expectedState);
    assert.equal(res.stateText, 'Some', `${tool} (${expectedState}) renders quiet Some text in Select`);
    assert.equal(res.hasSvg, false, `${tool} (${expectedState}) renders zero SVG minus in Select`);
  }

  // Kept-off keeps unplug SVG and full stays keeps alert SVG (neither renders On/Some).
  const keptOff = inspect(0, 'codex-cli');
  assert.equal(keptOff.state, 'kept-off');
  assert.equal(keptOff.stateText, null);
  assert.equal(keptOff.hasSvg, true);
  const fullStays = inspect(1, 'claude-cli');
  assert.equal(fullStays.state, 'stays');
  assert.equal(fullStays.stateText, null);
  assert.equal(fullStays.hasSvg, true);
  resetMarket();
});

test('updateLine: the list’s words for what is behind, then Update as a link with its icon; Update alone where only Library items wait; nothing where nothing is behind', async () => {
  const { updateLine } = await import('../src/pluginparts.ts');
  resetMarket();
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const entry: MarketplaceView = {
    source: '/m/a', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'team',
    plugins: [{ name: 'kit', version: '2.0.0', description: 'Kit.', components: parts({ skills: 1 }) }],
    states: { kit: {
      'claude-cli': { state: 'installed', version: '1.9.0', path: '/p/c' },
      'copilot-cli': { state: 'installed', version: '2.0.0', path: '/p/p' },
      'codex-cli': { state: 'installed', version: '1.9.0', path: '/p/x' },
    } },
  };
  const view = buildView(tools, [entry], { entries: { kit: { on: true, except: [] } } });
  const m = view.marketplaces[0]!, plugin = m.plugins[0]!;
  const op = (tool: HarnessId, action: 'update' | 'update-items') => ({ source: '/m/a', marketName: 'team', plugin: 'kit', tool, action });
  const line = updateLine(view, m, plugin, '2.0.0', [op('claude-cli', 'update'), op('codex-cli', 'update')], 'pupdate-0-kit') as unknown as FakeNode;
  assert.ok(line.className.split(/\s+/).includes('plugin-row-update'));
  const note = findNode(line, el => el.className.split(/\s+/).includes('plugin-row-warning'))!;
  assert.equal(textOf(note), 'Claude Code and Codex have 1.9.0');
  const update = findById(line, 'pupdate-0-kit')!;
  assert.deepEqual([textOf(update), update.className.split(/\s+/).includes('plugin-row-update-btn')], ['Update in Claude Code and Codex', true]);
  // Behind, but no Update to offer (Select, a home that can't change): the words alone.
  const words = updateLine(view, m, plugin, '2.0.0', [], 'pupdate-0-kit') as unknown as FakeNode;
  assert.deepEqual([textOf(words), findById(words, 'pupdate-0-kit')], ['Claude Code and Codex have 1.9.0', undefined]);
  // Nothing behind: only its Library items wait, Update alone with no warning words; nothing to update either, no line.
  const current = { ...entry, states: { kit: { 'claude-cli': { state: 'installed' as const, version: '2.0.0', path: '/p/c' } } } };
  const currentView = buildView(tools, [current], { entries: { kit: { on: true, except: [] } } }), cm = currentView.marketplaces[0]!;
  const items = updateLine(currentView, cm, plugin, '2.0.0', [op('pi-cli', 'update-items')], 'pupdate-0-kit') as unknown as FakeNode;
  assert.deepEqual([findNode(items, el => el.className.split(/\s+/).includes('plugin-row-warning')), textOf(findById(items, 'pupdate-0-kit'))], [undefined, 'Update Library items']);
  assert.equal(updateLine(currentView, cm, plugin, '2.0.0', [], 'pupdate-0-kit'), null);
});

test('the column groups: the names the list and a plugin’s page put over their tools, and the list’s titles', async () => {
  const { COLUMN_GROUPS } = await import('../src/pluginparts.ts');
  assert.deepEqual(COLUMN_GROUPS, {
    whole: { name: 'Whole plugin', title: 'Installs or turns the whole plugin on or off.' },
    items: { name: 'Plugin items', title: 'Puts its skills, agents and MCP servers in or takes them out.' },
  });
});

test('W23-4: boxLook draws kept-off unplugged-plug glyph for unticked kept-off state, and focusAsk supports preventScroll', async () => {
  const { boxLook, focusAsk } = await import('../src/pluginparts.ts');
  const kept = boxLook('unticked', 'kept-off');
  assert.equal(kept.look, 'cell-not-brought');
  const svg = kept.glyph() as unknown as FakeNode;
  assert.ok(svg, 'kept-off unticked box renders unplug glyph');
  const plain = boxLook('unticked');
  assert.equal(plain.look, 'cell-absent');
  assert.equal(plain.glyph(), null);

  // focusAsk passes { preventScroll: true } when requested.
  const calls: unknown[] = [];
  const cancel = { tag: 'button', className: '', id: 'ask-x-cancel', attrs: { id: 'ask-x-cancel' }, children: [], hasAttribute: () => false, focus: (opts?: unknown) => calls.push(opts) } as unknown as FakeNode;
  const ret = { tag: 'button', className: '', id: 'ask-x', attrs: { id: 'ask-x' }, children: [], hasAttribute: () => false, focus: (opts?: unknown) => calls.push(opts) } as unknown as FakeNode;
  renderedBox = { tag: 'div', className: '', attrs: {}, children: [cancel, ret] } as unknown as FakeNode;
  focusAsk(true, 'ask-x-cancel', 'ask-x', true);
  assert.deepEqual(calls, [{ preventScroll: true }]);
  renderedBox = null;
});
