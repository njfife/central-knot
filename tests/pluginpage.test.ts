// Plugin page pure-rule unit tests (pluginpage.ts): catalog componentsOf precedence, shut fold summary,
// formatted MCP JSON entry, In each tool limits-first order + severity-led limit note, and box hover + (?) reason rules.
// Interactive presses, scrolling, grid track widths, Uninstall… sizing and popover opening are covered in scripts/e2e.mjs pluginPageSaysLessFlow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cssBlock } from './cssblock.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';
import type { HarnessId, MarketplaceView, PluginDetail, PluginsView } from '../src/types.ts';

let renderedRoot: FakeNode | undefined;
const api: Record<string, (...args: unknown[]) => unknown> = {};
const findAll = (node: unknown, match: (el: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && match(el)) out.push(el);
  for (const child of el.children ?? []) findAll(child, match, out);
  return out;
};

const SIX_TOOLS: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
/** The plugin row's parts on a drawn page: its row, a tool's cell, the fact under that tool's box, and a (i)'s lines. */
const hasClass = (el: FakeNode | undefined, name: string) => !!el && (el.className ?? '').split(/\s+/).includes(name);
const wholeRowOf = (page: FakeNode) => findNode(page, el => hasClass(el, 'plugin-whole-row'));
const wholeCellOf = (page: FakeNode, tool: HarnessId) => findNode(wholeRowOf(page)!, el => hasClass(el, 'plugin-whole-cell') && el.attrs['data-tool'] === tool);
const factOf = (page: FakeNode, tool: HarnessId) => findNode(wholeCellOf(page, tool)!, el => hasClass(el, 'plugin-whole-fact'));
const cardLines = (page: FakeNode, id: string) => findAll(findById(page, `${id}-card`), el => hasClass(el, 'info-line')).map(textOf);
/** An item cell's mark where it is a word or a dash (pluginpage.ts renderCell), its face (else the cell's text), and its card. */
const markOf = (cell: FakeNode | undefined) => findNode(cell, el => el.tag === 'button' && hasClass(el, 'info-mark'));
const faceOf = (cell: FakeNode | undefined) => textOf(markOf(cell) ?? cell);
const cellCard = (cell: FakeNode | undefined) => textOf(findNode(cell, el => hasClass(el, 'info-card')));

const dom = installDom(new Proxy(api, { get: (target, name) => target[name as string] }), {
  userAgent: 'Linux',
  byId: id => (renderedRoot ? findById(renderedRoot, id) : undefined),
});

const { keepingFocus, setRenderer, state } = await import('../src/app.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');
const { afterPluginPageDrawn, pluginPage } = await import('../src/pluginpage.ts');
const { FROM_DIRECTORY, PREVIEW_ONLY, toolNow } = await import('../src/pluginstatus.ts');
const { owedTo } = await import('../src/pluginrecord.ts');

const withSwitches = (view: PluginsView, entry: MarketplaceView, swEntry?: { on: boolean; except: HarnessId[] }): MarketplaceView => ({
  ...entry,
  switches: Object.fromEntries(entry.plugins.map(plugin => [
    plugin.name,
    {
      ...(swEntry ? { entry: swEntry } : {}),
      tools: Object.fromEntries(view.tools.map(tool => [tool, owedTo(swEntry, tool, toolNow(view, entry, plugin.name, tool, undefined, false), view.tools)])),
    },
  ])),
});

const baseHome = (tools: HarnessId[]) => ({
  home: '/tmp/h',
  mode: 'custom' as const,
  sync: { managed: tools, present: tools, access: { allowed: true }, gate: { state: 'open' } },
  snapshots: tools.map(harness => ({ harness, detection: 'Installed', probe: { version: '1.0.0' }, root: `/tmp/h/.${harness}`, skills: [], issues: [] })),
  skills: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  mcp: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  agents: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
  pluginItems: [],
  profiles: { profiles: [], plugins: [] },
});

const baseView = (tools: HarnessId[], entry: MarketplaceView): PluginsView => ({
  home: '/tmp/h',
  tools,
  clis: Object.fromEntries(tools.map(tool => [tool, true])),
  canWrite: true,
  desktopOnly: {},
  via: {},
  versions: {},
  suggested: [],
  marketplaces: [entry],
} as unknown as PluginsView);

const renderPage = (view: PluginsView, entry: MarketplaceView, index = 0) => {
  renderedRoot = pluginPage(view, entry, 0, entry.plugins[index]!) as unknown as FakeNode;
  return renderedRoot;
};

function setup(tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli']) {
  resetMarket();
  afterPluginPageDrawn();
  renderedRoot = undefined;
  state.home = baseHome(tools) as unknown as typeof state.home;
}

test('Plugin page reads catalog componentsOf over detail, starts What works where shut naming limited tools, and formats an MCP server JSON entry', () => {
  setup();
  const hook = { declaredIn: '/markets/team/plugins/catalog-sync/hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo start' } };
  const mcpEntry = JSON.stringify({ url: 'https://tracker.example.test/mcp', headers: { Authorization: 'Bearer keep-as-written-123' } });
  const detail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [hook],
    hooksByTool: { 'claude-cli': [hook], 'copilot-cli': [hook], 'codex-cli': [hook] },
    mcpServers: [{ name: 'tracker-api', runs: 'https://tracker.example.test/mcp', transport: 'http', entry: mcpEntry }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
  };
  market.details.set('/markets/team\u0000catalog-sync', { reading: false, value: detail });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'catalog-sync', version: '0.5.0', description: 'Catalog test', folder: 'plugins/catalog-sync',
      components: {
        skills: 0, commands: 0, agents: 0, hooks: true, mcp: 1, mcpRootVariable: false, bin: false,
        hooksIn: ['claude-cli', 'copilot-cli'], startHooksIn: ['claude-cli', 'copilot-cli'], promptHooksIn: [], sessionTextHooks: ['claude-cli', 'copilot-cli'],
      },
    }],
    states: { 'catalog-sync': { 'copilot-cli': { state: 'installed', version: '0.5.0', path: '/tmp/c' } } },
  };
  const view = baseView(['claude-cli', 'copilot-cli', 'codex-cli'], entry);
  const page = renderPage(view, entry);

  const hookNote = textOf(findAll(page, n => n.className === 'plugin-group-note')[0]);
  assert.equal(hookNote, 'These run when a session starts; what they add is known only when they run. In Codex, none of them adds text.');

  const outcomesFold = findById(page, 'plugin-outcomes')!;
  assert.equal(outcomesFold.attrs.open, undefined);
  assert.equal(textOf(findById(page, 'plugin-outcomes-toggle')), 'What works where · limits in Copilot CLI and Codex');

  const mcpToggle = findById(page, 'pfile-0-mcp-tracker-api')!;
  assert.equal(mcpToggle.attrs['aria-expanded'], 'false');
  mcpToggle.onclick!({});

  const opened = renderPage(view, entry);
  assert.equal(textOf(findAll(opened, n => n.className === 'content-owner')[0]), 'Entry · Marketplace (0.5.0)');
  assert.equal(textOf(findById(opened, 'pfile-0-mcp-tracker-api-text-0')), [
    '{',
    '  "url": "https://tracker.example.test/mcp",',
    '  "headers": {',
    '    "Authorization": "Bearer keep-as-written-123"',
    '  }',
    '}',
  ].join('\n'));
});

test('What works where lists tools with limits first in tool order using data-outcome-tools, and a box’s limits link counts them, its hover led by the worst limit', () => {
  setup(['claude-cli', 'copilot-cli', 'codex-cli']);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'helper', version: '1.0.0', description: 'Helper', folder: 'plugins/helper',
      components: {
        skills: 1, commands: 1, agents: 1, hooks: false, mcp: 1, mcpRootVariable: true, bin: false,
        hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [],
      },
    }],
    states: { helper: {} },
  };
  const base = baseView(['claude-cli', 'copilot-cli', 'codex-cli'], entry);
  const switched = withSwitches(base, entry);
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);

  const rows = findAll(page, n => n.className.split(/\s+/).includes('plugin-outcome-row'));
  assert.deepEqual(rows.map(row => [row.attrs['data-outcome-tools'], textOf(findNode(row, el => el.tag === 'strong'))]),
    [['copilot-cli', 'Copilot CLI'], ['codex-cli', 'Codex'], ['claude-cli', 'Claude Code']]);
  assert.equal(rows.every(row => row.attrs['data-tools'] === undefined), true, 'outcome rows use data-outcome-tools, never data-tools');
  const codexLimits = findById(page, 'plimit-0-helper-codex-cli')!;
  assert.deepEqual([textOf(codexLimits), codexLimits.attrs.title], ['3 limits', 'MCP servers won’t start, and 2 more limits. Opens What works where at Codex’s limits.']);
});

test('Its items file marks open/close inline panels, Pi’s box counts its items and an absent box says nothing, another-way names the short reason, and itemSwitch forecasts profile-ending clicks', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  state.page = 'plugins';
  const reads: unknown[][] = [];
  api.skillVersionFile = async (...args: unknown[]) => {
    reads.push(args);
    return { files: ['SKILL.md'], text: 'Plugin draft body.' };
  };
  const fromPlugin = { link: 'plugin:trio@team', label: 'plugin trio', removed: false };
  const draftItem = { key: 'draft', name: 'draft', hash: 'h-draft', on: true, except: [], applied: { 'pi-cli': 'h-draft' }, source: 'plugin-trio', versions: [{ hash: 'h-draft', at: '2026-11-28T00:00:00Z' }] };
  const sharedItem = { key: 'shared-skill', name: 'shared-skill', hash: 'h-shared', on: true, except: ['pi-cli'], applied: {}, source: 'plugin-trio', versions: [{ hash: 'h-shared', at: '2026-11-28T00:00:00Z' }] };
  const deletedItem = { key: 'gone-skill', name: 'gone-skill', hash: 'h-gone', on: false, except: [], deleted: true, applied: {}, versions: [{ hash: 'h-gone', at: '2026-11-28T00:00:00Z' }] };
  const claudeWay = 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.';
  const sharedWay = 'OpenCode also reads a copy at ~/.agents/skills, which is not Central Knot’s.';
  state.home = {
    ...baseHome(tools),
    readId: 7,
    skills: {
      tools,
      items: [
        { key: 'draft', name: 'draft', copies: { 'pi-cli': { hash: 'h-draft', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/draft' }, cannot: {}, fromSource: fromPlugin, readsFrom: { 'opencode-cli': 'claude-cli' }, anotherWay: { 'opencode-cli': claudeWay }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } },
        { key: 'shared-skill', name: 'shared-skill', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, takeOver: { 'opencode-cli': { kind: 'shared', path: '/tmp/h/.agents/skills/shared-skill' } }, anotherWay: { 'opencode-cli': sharedWay }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } },
      ],
      notices: [],
      library: { draft: draftItem, 'shared-skill': sharedItem, 'gone-skill': deletedItem },
      gate: { state: 'open' },
    },
    profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:draft', 'skill:shared-skill'], out: { 'skill:shared-skill': ['pi-cli'] }, switchesPluginItems: true }], plugins: [] },
  } as unknown as typeof state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio', folder: 'plugins/trio' }],
    states: { trio: {} },
    items: {
      trio: {
        onNames: { 'pi-cli': [{ name: 'draft' }] },
        lines: [
          { kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'shared-skill', name: 'shared-skill', state: 'linked', on: true, except: ['pi-cli'] },
          { kind: 'skill', key: 'gone-skill', name: 'gone-skill', state: 'deleted' },
          { kind: 'skill', key: 'brand-new', name: 'brand-new', state: 'new', canCreate: true },
          { kind: 'skill', key: 'mine', name: 'mine', state: 'not-brought', why: 'you keep your own' },
        ],
        on: { 'pi-cli': 1 },
        of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 },
      },
    },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['claude-cli', 'opencode-cli', 'antigravity-cli'] });
  const fullView = { ...base, marketplaces: [switched] };
  const redraw = () => renderPage(fullView, switched);
  setRenderer(redraw);
  try {
    let page = redraw();

    // Under the boxes: Pi counts its items (the whole words on hover, no Untick tail); an absent tool says nothing.
    assert.deepEqual([textOf(factOf(page, 'pi-cli')), factOf(page, 'pi-cli')!.attrs.title], ['1 of 2', '1 of 2 on: draft']);
    assert.equal(textOf(wholeCellOf(page, 'antigravity-cli')), '');
    assert.equal(textOf(wholeCellOf(page, 'claude-cli')), '');

    // File marks: linked & deleted rows get marks; new & not-brought do not.
    const draftMark = findById(page, 'file-skills-draft');
    const deletedMark = findById(page, 'file-kept-skills-gone-skill-h-gone');
    assert.ok(draftMark, 'linked row has file mark');
    assert.ok(deletedMark, 'deleted row has kept-file mark');
    const rowOf = (key: string) => findNode(page, el => el.attrs['data-key'] === key)!;
    assert.equal(findNode(rowOf('skill:brand-new'), el => el.className.includes('row-file-btn')), undefined);
    assert.equal(findNode(rowOf('skill:mine'), el => el.className.includes('row-file-btn')), undefined);

    // Another-way cells show compact short reasons with full text on hover.
    const draftWhy = findAll(rowOf('skill:draft'), el => el.attrs['data-cell'] === 'another-way')[0]!;
    const sharedWhy = findAll(rowOf('skill:shared-skill'), el => el.attrs['data-cell'] === 'another-way')[0]!;
    assert.deepEqual([faceOf(draftWhy), cellCard(draftWhy)], ['Via Claude', claudeWay]);
    assert.deepEqual([faceOf(sharedWhy), cellCard(sharedWhy)], ['Shared copy', sharedWay]);

    // itemSwitch forecasts profile-ending clicks on hover.
    const draftSwitch = findById(page, 'pitem-0-trio-pi-cli-skill-draft') as FakeNode & { onmouseenter?: (e: unknown) => void };
    assert.equal(typeof draftSwitch.onmouseenter, 'function');
    draftSwitch.onmouseenter!({ currentTarget: draftSwitch });
    assert.match(draftSwitch.attrs['aria-description'] ?? '', /Everyday/);
    assert.match(draftSwitch.attrs.title ?? '', /Everyday/);

    // Clicking the file mark opens the inline panel immediately under the anchored row; second click closes it.
    draftMark!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    const itemsList = findNode(page, el => el.className.includes('plugin-items-list'))!;
    const draftIdx = itemsList.children.findIndex(ch => (ch as FakeNode)?.attrs?.['data-key'] === 'skill:draft');
    assert.ok((itemsList.children[draftIdx] as FakeNode).className.includes('file-anchored'));
    const panelLi = itemsList.children[draftIdx + 1] as FakeNode;
    assert.ok(panelLi?.className.includes('plugin-item-file'));
    assert.ok(findById(panelLi, 'file-panel-plugins'));
    assert.match(textOf(panelLi), /Plugin draft body\./);
    assert.equal(reads.length, 1);

    // Second click closes.
    findById(page, 'file-skills-draft')!.click();
    page = renderedRoot!;
    assert.equal(findById(page, 'file-panel-plugins'), undefined);

    // Re-open, then Escape closes and returns focus to the mark button.
    findById(page, 'file-skills-draft')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    assert.ok(findById(page, 'file-panel-plugins'));
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false });
    page = renderedRoot!;
    assert.equal(findById(page, 'file-panel-plugins'), undefined);
    assert.ok(findById(page, 'file-skills-draft')!.focused > 0);

    // Re-open, then render without Its items: clears stale open panel cleanly.
    findById(page, 'file-skills-draft')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(findById(renderedRoot!, 'file-panel-plugins'));
    const noItems = { ...switched, items: undefined };
    renderPage({ ...fullView, marketplaces: [noItems] }, noItems);
    page = redraw();
    assert.equal(findById(page, 'file-panel-plugins'), undefined);
  } finally {
    setRenderer(() => {});
    delete api.skillVersionFile;
  }
});

test('Its items heading has a (?) saying its lines are Central Knot’s copies, and an agent’s place in a tool that takes no agents draws “–” with reason on hover', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'antigravity-cli'];
  setup(tools);
  const fromPlugin = { link: 'plugin:pair@team', label: 'plugin pair', removed: false };
  const checker = { key: 'checker', name: 'checker', hash: 'h-checker', on: true, except: [], applied: { 'pi-cli': 'h-checker' }, source: 'plugin-pair', versions: [{ hash: 'h-checker', at: '2026-11-28T00:00:00Z' }] };
  state.home = {
    ...baseHome(tools),
    agents: {
      tools,
      items: [{ key: 'checker', name: 'checker', copies: { 'pi-cli': { hash: 'h-checker', at: 1 } }, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } }],
      notices: [],
      library: { checker },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'pair', version: '1.0.0', description: 'Pair', folder: 'plugins/pair' }],
    states: { pair: {} },
    items: { pair: { onNames: {}, lines: [{ kind: 'agent', key: 'checker', name: 'checker', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['claude-cli', 'antigravity-cli'] });
  const section = findNode(renderPage({ ...base, marketplaces: [switched] }, switched), el => el.className.includes('plugin-items-section'))!;

  // The (?) sits on the sticky grid head, whose block its card opens clear of, as Whole plugin's does.
  assert.ok(section.className.split(/\s+/).includes('plugin-grid'), 'fallback Its items uses .plugin-grid');
  const head = findNode(section, el => el.className.includes('plugin-grid-head'))!;
  assert.ok('data-info-block' in head.attrs);
  assert.equal(findById(head, 'plugin-items-info')?.attrs['aria-label'], 'About Its items');
  assert.equal(textOf(findById(head, 'plugin-items-info-card')),
    'Central Knot’s copies of the plugin’s skills, agents and MCP servers, turned on one by one in tools that take no plugins.');

  // Antigravity takes no agents: its place on checker's line draws – as a mark whose card has the full sentence (hover, focus, click).
  const noKind = findAll(section, el => el.attrs['data-cell'] === 'not-supported');
  assert.deepEqual(noKind.map(cell => [faceOf(cell), cellCard(cell), markOf(cell)?.attrs['aria-label']]), [['–', 'Antigravity takes no agents.', 'About checker in Antigravity']]);
});

test('Refused flipInHarness on an item switch still refreshes plugins so clashes and counts update immediately', async () => {
  const tools: HarnessId[] = ['pi-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:trio@team', label: 'plugin trio', removed: false };
  const draftOn = { key: 'draft', name: 'draft', hash: 'h-draft', on: true, except: [], applied: { 'pi-cli': 'h-draft' }, source: 'plugin-trio', versions: [{ hash: 'h-draft', at: '2026-11-28T00:00:00Z' }] };
  const homeBefore = {
    ...baseHome(tools),
    readId: 10,
    skills: {
      tools,
      items: [{ key: 'draft', name: 'draft', copies: { 'pi-cli': { hash: 'h-draft', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/draft' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } }],
      notices: [],
      library: { draft: draftOn },
      gate: { state: 'open' },
    },
  };
  const homeAfter = {
    ...homeBefore,
    readId: 11,
    skills: {
      ...homeBefore.skills,
      library: { draft: { ...draftOn, on: false } },
    },
  };
  state.home = homeBefore as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio', folder: 'plugins/trio' }],
    states: { trio: {} },
    items: { trio: { onNames: {}, lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const fullView = { ...base, marketplaces: [switched] };
  const pluginReads: unknown[][] = [];
  api.look = async () => homeAfter;
  api.plugins = async (...args: unknown[]) => {
    pluginReads.push(args);
    return fullView;
  };
  try {
    const page = renderPage(fullView, switched);
    const sw = findById(page, 'pitem-0-trio-pi-cli-skill-draft')!;
    sw.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(pluginReads, [[false, 11]]);
    assert.equal(state.outcome?.refused, true);
  } finally {
    delete api.look;
    delete api.plugins;
  }
});

test('Instructions-only plugin hides live checkboxes when uninstalled, keeps off/uninstall when installed externally or kept-off, and lets completed offered detail take precedence', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const onlyDetail: PluginDetail = {
    skills: [], commands: [], agents: [],
    instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }],
    onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  };

  // 1. Uninstalled instructions-only (from plugin.onlyInstructions, before detail even loads): empty Whole plugin panel omitted.
  setup(tools);
  const uninstalledEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true }],
    states: { 'only-notes': {} },
  };
  const base1 = baseView(tools, uninstalledEntry);
  const sw1 = withSwitches(base1, uninstalledEntry);
  const page1 = renderPage({ ...base1, marketplaces: [sw1] }, sw1);
  assert.equal(wholeRowOf(page1), undefined, 'no plugin row when uninstalled');
  assert.equal(findById(page1, 'pswitch-page-0-only-notes'), undefined, 'master switch omitted when uninstalled');
  assert.equal(findNode(page1, el => hasClass(el, 'plugin-whole-grid')), undefined, 'and no grid of its own');

  // 2. Completed offered detail overrides plugin.onlyInstructions (both true->false and undefined->true).
  market.details.set('/markets/team\u0000only-notes', { reading: false, value: { ...onlyDetail, onlyInstructions: false, skills: [{ name: 's', description: '', text: '', path: 'skills/s' }] } });
  const overridden = renderPage({ ...base1, marketplaces: [sw1] }, sw1);
  assert.equal(findById(overridden, 'plugin-only-instructions'), undefined, 'completed offered detail false overrides plugin.onlyInstructions');
  assert.ok(findById(overridden, 'pbox-0-only-notes-claude-cli'), 'tool boxes render when completed offered detail says not instructions-only');

  // 3. Externally installed active copy (foundIn, no record): keeps Your tools, suppresses master Add, keeps active copy enabled (keep-out) + Uninstall…, disables uninstalled tools.
  setup(tools);
  const activeEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true }],
    states: { 'only-notes': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const base3 = baseView(tools, activeEntry);
  const sw3 = withSwitches(base3, activeEntry);
  const page3 = renderPage({ ...base3, marketplaces: [sw3] }, sw3);
  assert.equal(findById(page3, 'padd-page-0-only-notes'), undefined, 'master Add suppressed for externally installed instructions-only plugin');
  assert.equal(findById(page3, 'pswitch-page-0-only-notes'), undefined, 'no live master switch when externally installed without record');
  assert.equal(findById(page3, 'pbox-0-only-notes-claude-cli')?.hasAttribute('disabled'), false, 'active installed copy can still turn off');
  assert.ok(findById(page3, 'puninstall-0-only-notes-claude-cli'), 'active installed copy still offers Uninstall…');
  assert.equal(findById(page3, 'pbox-0-only-notes-copilot-cli')?.hasAttribute('disabled'), true, 'uninstalled tool checkbox disabled');
  assert.match(findById(page3, 'pbox-0-only-notes-copilot-cli')?.attrs.title ?? '', /No tool reads these files by itself/);

  // 4. Installed-but-off copy (kept-off, no On record): let-in disabled on Claude Code, Uninstall… STILL offered using original boxOf.
  setup(tools);
  const keptOffEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true }],
    states: { 'only-notes': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', off: true } } },
  };
  const base4 = baseView(tools, keptOffEntry);
  const sw4 = withSwitches(base4, keptOffEntry);
  const page4 = renderPage({ ...base4, marketplaces: [sw4] }, sw4);
  assert.equal(findById(page4, 'pbox-0-only-notes-claude-cli')?.hasAttribute('disabled'), true, 'kept-off instructions-only copy disables let-in');
  assert.match(findById(page4, 'pbox-0-only-notes-claude-cli')?.attrs.title ?? '', /No tool reads these files by itself/);
  assert.ok(findById(page4, 'puninstall-0-only-notes-claude-cli'), 'kept-off instructions-only copy STILL offers Uninstall…');
  assert.equal(findById(page4, 'pswitch-page-0-only-notes')?.hasAttribute('disabled'), true, 'master Off switch disabled for instructions-only plugin');

  // 5. On record with no active copies shows honest Off (disabled for instructions-only), while kept-off installed copy with On record stays On/partial and enabled so user can turn it off.
  setup(tools);
  const sw5 = withSwitches(base1, uninstalledEntry, { on: true, except: [] });
  const page5 = renderPage({ ...base1, marketplaces: [sw5] }, sw5);
  assert.equal(findById(page5, 'pswitch-page-0-only-notes')?.attrs['aria-checked'], 'false', 'zero-placement On record shows honest Off');
  assert.equal(findById(page5, 'pswitch-page-0-only-notes')?.hasAttribute('disabled'), true, 'Off switch stays disabled for instructions-only plugin');
  const sw5Installed = withSwitches(base4, keptOffEntry, { on: true, except: [] });
  const page5Installed = renderPage({ ...base4, marketplaces: [sw5Installed] }, sw5Installed);
  assert.equal(findById(page5Installed, 'pswitch-page-0-only-notes')?.hasAttribute('disabled'), false, 'On record with kept-off install can still be turned off');
  assert.equal(findById(page5Installed, 'pswitch-page-0-only-notes')?.attrs['aria-checked'], 'true');
  assert.equal(findById(page5Installed, 'pswitch-page-0-only-notes')?.className.includes('switch-partial'), true);
});

test('CSS hides .market-list on plugin detail at all widths while keeping narrow grid-template-rows, and Uninstall’s question spans the plugin row’s strip', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const narrowAt = css.indexOf('/* Narrow content: the marketplaces become a strip');
  assert.ok(narrowAt > 0, 'plugins narrow @container section exists');
  const basePart = css.slice(0, narrowAt);
  const narrowPart = css.slice(narrowAt);
  assert.match(basePart, /\.market-layout\.market-plugin-open\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/, 'base 1-column detail layout');
  assert.match(basePart, /\.market-layout\.market-plugin-open\s*>\s*\.market-list\s*\{\s*display:\s*none;/, 'base hide of .market-list on detail');
  assert.match(narrowPart, /\.market-layout\.market-plugin-open\s*\{\s*grid-template-rows:\s*minmax\(0,\s*1fr\);/, 'narrow grid-template-rows preserved');
  assert.match(css, /\.harness-plugin\s*>\s*\.uninstall-ask\s*\{\s*flex-basis:\s*100%;/, 'harness uninstall rule preserved');
  assert.match(css, /\.plugin-whole-strip\s*>\s*\.uninstall-ask\s*\{\s*align-self:\s*stretch;/, 'the question takes the plugin row’s width in its strip');
  assert.match(css, /\.plugin-uninstall-slot\s*\{\s*visibility:\s*hidden;\s*pointer-events:\s*none;/, 'uninstall trigger height slot styled');
});

test('Escape on Uninstall…’s question while Uninstall… itself is off (Select’s mode on the Library): the question closes alone and the focus goes to Select’s Done', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const { uninstallControl } = await import('../src/pluginparts.ts');
  const { button, h } = await import('../src/dom.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'deploy-kit', version: '1.0.0', description: 'Deploy.', folder: 'plugins/deploy-kit' }],
    states: { 'deploy-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const id = 'uninstall-skills-deploy-kit-claude-cli', line = { confirm: () => {}, off: true };
  const draw = () => {
    const [opener, question] = uninstallControl(entry, entry.plugins[0]!, 'claude-cli', id, {}, false, line);
    renderedRoot = h('div', {}, opener, question, button({ label: 'Done', id: 'library-select', onclick: () => {} })) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    market.asking = '/markets/team\u0000deploy-kit\u0000claude-cli';
    draw();
    const ask = findNode(renderedRoot!, el => el.className.split(/\s+/).includes('uninstall-ask'));
    assert.ok(ask, 'the question is open');
    let stopped = false;
    (ask as FakeNode & { onkeydown?: (event: { key: string; stopPropagation(): void }) => void }).onkeydown!({ key: 'Escape', stopPropagation: () => { stopped = true; } });
    assert.deepEqual([stopped, findNode(renderedRoot!, el => el.className.split(/\s+/).includes('uninstall-ask')), findById(renderedRoot!, id)?.focused ?? 0, findById(renderedRoot!, 'library-select')!.focused > 0],
      [true, undefined, 0, true]);
  } finally { setRenderer(() => {}); market.asking = undefined; }
});

test('Pre-install unified groups offer 1-click placement across skills (root & renamed folder), agents (omitting Antigravity with group note), and MCP (punctuation preserved) with exact 6th IPC arg', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  state.page = 'plugins';
  const calls: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => {
    calls.push(args);
    return { done: [], before: null, back: [] };
  };
  api.plugins = async () => null;
  api.look = async () => state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'Root-Kit', version: '1.0.0', description: 'Root skill plugin.', folder: 'plugins/root-kit' },
      { name: 'combo-kit', version: '1.0.0', description: 'Combo.', folder: 'plugins/combo-kit' },
    ],
    states: { 'Root-Kit': {}, 'combo-kit': { 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/cop', skills: ['Fancy Title'] } } },
  };
  const rootDetail = {
    skills: [{ name: 'Display Name', description: 'Root.', text: '# Root', path: '.' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [{ kind: 'skill', path: '.', key: 'root-kit', name: 'Root-Kit' }],
  } as unknown as PluginDetail;
  const comboDetail = {
    skills: [{ name: 'Fancy Title', description: 'Folder skill.', text: '# Skill', path: 'skills/triage-folder' }],
    commands: [],
    agents: [{ name: 'Lead Reviewer', description: 'Reviews.', text: '# Agent', path: 'agents/lead.agent.md' }],
    instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {},
    mcpServers: [{ name: 'Org/Tracker.v1', runs: 'npx tracker', transport: 'stdio', entry: '{"command":"npx"}' }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/triage-folder', key: 'triage-folder', name: 'triage-folder' },
      { kind: 'agent', path: 'agents/lead.agent.md', key: 'lead', name: 'lead' },
      { kind: 'mcp', path: 'mcp/Org/Tracker.v1', key: 'org/tracker.v1', name: 'Org/Tracker.v1' },
    ],
  } as unknown as PluginDetail;
  market.details.set('/markets/team\u0000Root-Kit', { reading: false, value: rootDetail });
  market.details.set('/markets/team\u0000combo-kit', { reading: false, value: comboDetail });
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry);
  const fullView = { ...base, marketplaces: [switched] };
  setRenderer(() => {});
  try {
    // 1. Root `.` skill uses plugin name key 'root-kit', not frontmatter display name.
    const rootPage = renderPage(fullView, switched, 0);
    const rootPi = findById(rootPage, 'pitem-0-Root-Kit-pi-cli-skill-root-kit');
    assert.ok(rootPi, 'root skill has pre-install Off switch keyed by plugin name');
    assert.equal(rootPi.attrs['aria-checked'], 'false');
    rootPi.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.at(-1), ['/markets/team', 'Root-Kit', 'let-in', 'pi-cli', '/tmp/h', { kind: 'skill', key: 'root-kit' }]);

    // 2. Combo plugin: Skills, Agents, and MCP servers share one sticky .plugin-grid-head carrying every managed tool column in Whole plugin order.
    const comboPage = renderPage(fullView, switched, 1);
    const grid = findNode(comboPage, n => n.className.split(/\s+/).includes('plugin-grid'))!;
    const gridHeads = findAll(findNode(grid, n => n.className.split(/\s+/).includes('plugin-grid-head'))!, n => n.className.split(/\s+/).includes('skill-switch-head')).map(n => n.attrs.title);
    assert.deepEqual(gridHeads, ['Claude Code', 'Copilot CLI', 'Pi', 'OpenCode', 'Antigravity']);
    assert.deepEqual(findAll(grid, n => n.tag === 'h4').map(textOf), ['Skills (1)', 'Agents (1)', 'MCP servers (1)']);
    assert.equal(findNode(grid, n => n.className.includes('plugin-group-note') && textOf(n).includes('Antigravity takes no agents.')), undefined, 'obsolete group note removed once cell carries dash with hover');

    const skillSw = findById(comboPage, 'pitem-0-combo-kit-pi-cli-skill-triage-folder');
    const agentSw = findById(comboPage, 'pitem-0-combo-kit-opencode-cli-agent-lead');
    const mcpSw = findById(comboPage, 'pitem-0-combo-kit-antigravity-cli-mcp-org/tracker.v1');
    assert.ok(skillSw && agentSw && mcpSw, 'all three kinds expose pre-install Off switches with exact keys');

    skillSw.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.at(-1), ['/markets/team', 'combo-kit', 'let-in', 'pi-cli', '/tmp/h', { kind: 'skill', key: 'triage-folder' }]);

    agentSw.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.at(-1), ['/markets/team', 'combo-kit', 'let-in', 'opencode-cli', '/tmp/h', { kind: 'agent', key: 'lead' }]);

    mcpSw.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.at(-1), ['/markets/team', 'combo-kit', 'let-in', 'antigravity-cli', '/tmp/h', { kind: 'mcp', key: 'org/tracker.v1' }]);
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin;
    delete api.plugins;
    delete api.look;
  }
});

test('Pre-install gates suppress placement for unreadable/left-out/duplicate/SSE/non-agent parts, direct own copies, anotherWay/switchedOff/unread/user-owned items, and non-offered/gone/waitsToMove plugins', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  state.home = {
    ...baseHome(tools),
    skills: {
      tools,
      unread: ['antigravity-cli'],
      items: [
        // Direct own copy in Claude Code & Pi (found-only, not in library), anotherWay in OpenCode
        { key: 'own-skill', name: 'own-skill', copies: { 'claude-cli': { hash: 'hc' }, 'pi-cli': { hash: 'h1' } }, paths: { 'claude-cli': '/tmp/h/.claude/skills/own-skill', 'pi-cli': '/tmp/h/.pi/agent/skills/own-skill' }, cannot: {}, anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy, in Claude Code’s skills folder.' }, readsFrom: { 'opencode-cli': 'claude-cli' } },
        // Switched off in Pi, user-owned Library item
        { key: 'user-lib', name: 'user-lib', copies: {}, paths: {}, cannot: {}, switchedOff: ['pi-cli'] },
      ],
      notices: [],
      library: {
        'user-lib': { key: 'user-lib', name: 'user-lib', hash: 'hu', on: true, except: ['opencode-cli'], applied: {}, versions: [{ hash: 'hu', at: '2026-11-28T00:00:00Z' }] },
      },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'edge-kit', version: '1.0.0', description: 'Edge cases.', folder: 'plugins/edge-kit' }],
    states: { 'edge-kit': {} },
  };
  const detail = {
    skills: [
      { name: 'own-skill', description: 'Own.', text: '# Own', path: 'skills/own-skill' },
      { name: 'user-lib', description: 'User lib.', text: '# User', path: 'skills/user-lib' },
      { name: 'dup', description: 'Dup A.', text: '# A', path: 'skills/a/dup' },
      { name: 'dup', description: 'Dup B.', text: '# B', path: 'skills/b/dup' },
    ],
    commands: [],
    agents: [
      { name: 'index', description: '', text: '# Doc', path: 'agents/index.md' },
      { name: 'broken', description: '', text: '---\nname: [', path: 'agents/broken.md' },
    ],
    instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {},
    mcpServers: [
      { name: 'local-cmd', runs: './run.sh', transport: 'stdio', entry: '{"command":"./run.sh"}' },
      { name: 'live-sse', runs: 'https://sse.example', transport: 'sse', entry: '{"type":"sse","url":"https://sse.example"}' },
    ],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/own-skill', key: 'own-skill', name: 'own-skill' },
      { kind: 'skill', path: 'skills/user-lib', key: 'user-lib', name: 'user-lib' },
      { kind: 'skill', path: 'skills/a/dup', key: 'dup', name: 'dup', unreadable: 'two skills in the plugin are named dup', leftOut: true },
      { kind: 'skill', path: 'skills/b/dup', key: 'dup', name: 'dup', unreadable: 'two skills in the plugin are named dup', leftOut: true },
      // agents/index.md omitted (not an agent)
      { kind: 'agent', path: 'agents/broken.md', key: 'broken', name: 'broken', unreadable: 'agents/broken.md can’t be read as an agent' },
      { kind: 'mcp', path: 'mcp/local-cmd', key: 'local-cmd', name: 'local-cmd', unreadable: 'it runs files from the repository, which aren’t copied', leftOut: true },
      { kind: 'mcp', path: 'mcp/live-sse', key: 'live-sse', name: 'live-sse', cannot: { 'pi-cli': 'Pi has no SSE transport.', 'opencode-cli': 'OpenCode has no SSE transport.', 'antigravity-cli': 'Antigravity has no SSE transport.' } },
    ],
  } as unknown as PluginDetail;
  market.details.set('/markets/team\u0000edge-kit', { reading: false, value: detail });
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry);
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);

  // Only live-sse in Claude Code (which supports SSE MCP) gets a placement switch; every blocked/unreadable/left-out/duplicate/own-copy/SSE-refused cell is suppressed, and zero pre-install Use the plugin's takeovers!
  assert.deepEqual(findAll(page, n => (n.attrs.id ?? '').startsWith('pitem-0-edge-kit-')).map(n => n.attrs.id), ['pitem-0-edge-kit-claude-cli-mcp-live-sse']);
  assert.deepEqual(findAll(page, n => (n.attrs.id ?? '').startsWith('pclash-0-edge-kit-')), []);

  const ownRow = findNode(page, n => n.attrs['data-key'] === 'skill:own-skill')!;
  assert.ok(ownRow, 'own-skill row has data-key');
  const ownCell = (tool: HarnessId) => findAll(ownRow, n => n.className.split(/\s+/).includes('skill-switch') && n.attrs['data-tool'] === tool)[0];
  assert.deepEqual([faceOf(ownCell('claude-cli')), ownCell('claude-cli').attrs['data-cell']], ['Yours', 'own-copy'], 'Claude Code direct own copy draws quiet Yours');
  assert.deepEqual([faceOf(ownCell('pi-cli')), ownCell('pi-cli').attrs['data-cell']], ['Yours', 'own-copy'], 'Pi direct own copy draws quiet Yours');
  assert.equal(faceOf(ownCell('opencode-cli')), 'Via Claude', 'OpenCode readsFrom shows compact Via Claude');
  assert.equal(faceOf(ownCell('antigravity-cli')), '–', 'Antigravity kind-level unread does not offer a switch');

  // Non-offered detail suppresses placement even for otherwise clean skills.
  market.details.set('/markets/team\u0000edge-kit', { reading: false, value: { ...detail, offered: false, skills: [{ name: 'ok', description: 'Ok.', text: '# Ok', path: 'skills/ok' }], offeredItems: undefined } });
  const notOffered = renderPage({ ...base, marketplaces: [switched] }, switched);
  assert.deepEqual(findAll(notOffered, n => (n.attrs.id ?? '').startsWith('pitem-0-edge-kit-')), []);
});

test('Unified post-install view omits duplicate .plugin-items-section when all lines match, keeps sibling controls & single file body, keeps partial-fill siblings actionable, and retains fallback only for residual lines/problems', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  state.page = 'plugins';
  api.skillVersionFile = async () => ({ files: ['SKILL.md'], text: 'Library draft body.' });
  const fromPlugin = { link: 'plugin:trio@team', label: 'plugin trio', removed: false };
  const draftItem = { key: 'draft', name: 'draft', hash: 'h-draft', on: true, except: ['opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h-draft' }, source: 'plugin-trio', versions: [{ hash: 'h-draft', at: '2026-11-28T00:00:00Z' }] };
  const offItem = { key: 'off-skill', name: 'off-skill', hash: 'h-off', on: false, except: [], applied: {}, source: 'plugin-trio', versions: [{ hash: 'h-off', at: '2026-11-28T00:00:00Z' }] };
  const delItem = { key: 'del-skill', name: 'del-skill', hash: 'h-del', on: false, except: [], deleted: true, applied: {}, versions: [{ hash: 'h-del', at: '2026-11-28T00:00:00Z' }] };
  state.home = {
    ...baseHome(tools),
    readId: 9,
    skills: {
      tools,
      items: [
        { key: 'draft', name: 'draft', copies: { 'pi-cli': { hash: 'h-draft', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/draft' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } },
        { key: 'off-skill', name: 'off-skill', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } },
      ],
      notices: [],
      library: { draft: draftItem, 'off-skill': offItem, 'del-skill': delItem },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio.', folder: 'plugins/trio' }],
    states: { trio: {} },
    items: {
      trio: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: ['opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'off-skill', name: 'off-skill', state: 'linked', on: false, except: [] },
          { kind: 'skill', key: 'fresh-new', name: 'fresh-new', state: 'new' },
          { kind: 'skill', key: 'del-skill', name: 'del-skill', state: 'deleted' },
        ],
        on: { 'pi-cli': 1 },
        of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 },
      },
    },
  };
  const detail = {
    skills: [
      { name: 'draft', description: 'Draft.', text: '# Offered draft', path: 'skills/draft' },
      { name: 'off-skill', description: 'Off.', text: '# Offered off', path: 'skills/off-skill' },
      { name: 'fresh-new', description: 'New.', text: '# Offered new', path: 'skills/fresh-new' },
      { name: 'del-skill', description: 'Deleted.', text: '# Offered del', path: 'skills/del-skill' },
    ],
    commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/draft', key: 'draft', name: 'draft' },
      { kind: 'skill', path: 'skills/off-skill', key: 'off-skill', name: 'off-skill' },
      { kind: 'skill', path: 'skills/fresh-new', key: 'fresh-new', name: 'fresh-new' },
      { kind: 'skill', path: 'skills/del-skill', key: 'del-skill', name: 'del-skill' },
    ],
  } as unknown as PluginDetail;
  market.details.set('/markets/team\u0000trio', { reading: false, value: detail });
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['claude-cli', 'opencode-cli', 'antigravity-cli'] });
  const fullView = { ...base, marketplaces: [switched] };
  const redraw = () => renderPage(fullView, switched);
  setRenderer(redraw);
  try {
    let page = redraw();
    assert.equal(findNode(page, el => el.className.includes('plugin-items-section')), undefined, 'no duplicate .plugin-items-section when every line matches');

    // Sibling controls (never nested button inside button) and single [📄] file trigger per unified row.
    const draftRow = findNode(page, el => el.attrs['data-key'] === 'skill:draft')!;
    const fileToggle = findNode(draftRow, el => el.className.includes('plugin-file-toggle'))!;
    assert.ok(fileToggle);
    assert.equal(findNode(draftRow, el => el.className.includes('plugin-part-link')), undefined, 'Open in the Library is in its reader’s head, not on the row');
    assert.equal(findById(draftRow, 'file-skills-draft'), undefined, 'unified row folds Library copy into the single [📄] reader');
    assert.equal(findNode(fileToggle, el => el.tag === 'button' && el !== fileToggle), undefined, 'no nested button inside file toggle');

    // Partial-fill: Off linked sibling, undone pre-install (`once`) sibling, and readable new sibling remain actionable via pitem switches, while deleted stays without a switch.
    assert.equal(findById(page, 'pitem-0-trio-pi-cli-skill-off-skill')?.attrs['aria-checked'], 'false');
    assert.equal(findById(page, 'pitem-0-trio-pi-cli-skill-fresh-new')?.attrs['aria-checked'], 'false');
    assert.equal(findById(page, 'pitem-0-trio-pi-cli-skill-del-skill'), undefined);
    assert.equal(findById(page, 'file-kept-skills-del-skill-h-del'), undefined, 'deleted unified row exposes kept copy inside single reader');
    findById(page, 'pfile-0-skills-del-skill')!.click();
    assert.deepEqual(findAll(findById(renderedRoot!, 'pfile-copy-0-skills-del-skill')!, el => el.tag === 'option').map(textOf),
      ['Plugin copy', 'Last kept Library copy'], 'deleted unified row offers Last kept Library copy inside reader');
    findById(renderedRoot!, 'pfile-close-0-skills-del-skill')!.click();

    // Undone pre-install placement (`once`): plugin entry removed (fromSource undefined) while Library retains Off item whose current version came from this plugin -> still actionable!
    const onceHome = {
      ...state.home,
      skills: {
        ...state.home!.skills,
        items: [{ key: 'draft', name: 'draft', copies: {}, paths: {}, cannot: {} }],
        library: { draft: { key: 'draft', name: 'draft', hash: 'h-draft', on: false, except: [], applied: {}, source: 'removed-plugin-id', versions: [{ hash: 'h-draft', at: '2026-11-28T00:00:00Z', from: { how: 'source', link: 'plugin:trio@team' } }] } },
      },
    };
    const savedHome = state.home;
    state.home = onceHome as unknown as typeof state.home;
    const unrecordedEntry = withSwitches(base, { ...entry, items: undefined });
    const afterUndoPage = renderPage({ ...base, marketplaces: [unrecordedEntry] }, unrecordedEntry);
    assert.equal(findById(afterUndoPage, 'pitem-0-trio-pi-cli-skill-draft')?.attrs['aria-checked'], 'false', 'undone pre-install item (`once`) remains an actionable Off switch');
    state.home = savedHome;
    page = redraw();

    // Single inline reader per unified row: open offered file, switch selector to Library copy inside .plugin-file; Escape returns to Plugin copy & focuses selector.
    const hasFileBody = (el: FakeNode) => el.className.split(/\s+/).includes('plugin-file');
    findById(page, 'pfile-0-skills-draft')!.click();
    page = renderedRoot!;
    assert.ok(findNode(findNode(page, el => el.attrs['data-key'] === 'skill:draft')!, hasFileBody));
    const draftCopySelect = findById(page, 'pfile-copy-0-skills-draft')! as FakeNode & { onchange?: (e: { target: { value: string } }) => void };
    draftCopySelect.onchange!({ target: { value: 'library' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    const draftNow = findNode(page, el => el.attrs['data-key'] === 'skill:draft')!;
    assert.ok(findNode(draftNow, hasFileBody), 'Library copy renders inside the single .plugin-file reader');
    assert.ok(findById(draftNow, 'file-panel-plugins'));
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false });
    page = renderedRoot!;
    assert.equal(findById(page, 'file-panel-plugins'), undefined);
    assert.ok(findById(page, 'pfile-copy-0-skills-draft')!.focused > 0);
    findById(page, 'pfile-close-0-skills-draft')!.click();

    // Unmatched removed line keeps compact fallback .plugin-items-section containing ONLY the residual line.
    const withRemoved = {
      ...switched,
      items: { trio: { ...switched.items!.trio!, lines: [...switched.items!.trio!.lines, { kind: 'skill' as const, key: 'old-gone', name: 'old-gone', state: 'removed' as const }] } },
    };
    page = renderPage({ ...fullView, marketplaces: [withRemoved] }, withRemoved);
    const fallback = findNode(page, el => el.className.includes('plugin-items-section'))!;
    assert.ok(fallback, 'residual removed line renders compact fallback section');
    assert.deepEqual(findAll(fallback, el => !!el.attrs['data-key']).map(el => el.attrs['data-key']), ['skill:old-gone']);
  } finally {
    setRenderer(() => {});
    delete api.skillVersionFile;
  }
});

test('CSS scopes .version:hover .version-cta color away from .version-cta-main and preserves white text contrast on hover', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.version:not\(:disabled\):hover\s+\.version-cta:not\(\.version-cta-main\)\s*\{\s*border-color:\s*var\(--accent\);\s*color:\s*var\(--accent\);/);
  assert.doesNotMatch(css, /\.version:not\(:disabled\):hover\s+\.version-cta\s*\{/);
  assert.match(css, /\.version:not\(:disabled\):hover\s+\.version-cta\.version-cta-main\s*\{[^}]*color:\s*#fff;/);
});

test('Plugin page handles constructor skill key in empty Library, surfaces frontmatter-less cannot, requires positive offeredItems eligibility, and handles gone without fetchedAt and unreadable offered detail with installed copies', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);

  // 1. Skill named "constructor" beside an ordinary sibling in an empty Library must not crash (Object.hasOwn guard), and frontmatter-less cannot suppresses Pi/OpenCode switches while keeping Antigravity actionable.
  const ctorEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team', fetchedAt: '2026-11-30T00:00:00Z',
    plugins: [{ name: 'ctor-kit', version: '1.0.0', description: 'Constructor edge.', folder: 'plugins/ctor-kit' }],
    states: { 'ctor-kit': {} },
  };
  const ctorDetail: PluginDetail = {
    skills: [
      { name: 'constructor', description: 'Prototype key.', text: '# Ctor', path: 'skills/constructor' },
      { name: 'plain-md', description: 'No frontmatter.', text: '# Plain', path: 'skills/plain-md' },
    ],
    commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/constructor', key: 'constructor', name: 'constructor' },
      { kind: 'skill', path: 'skills/plain-md', key: 'plain-md', name: 'plain-md', cannot: { 'pi-cli': 'Pi will not load a skill with no YAML frontmatter.', 'opencode-cli': 'OpenCode 1.x will not load a skill with no YAML frontmatter.' } },
    ],
  };
  market.details.set('/markets/team\u0000ctor-kit', { reading: false, value: ctorDetail });
  const base = baseView(tools, ctorEntry);
  const sw = withSwitches(base, ctorEntry);
  const ctorPage = renderPage({ ...base, marketplaces: [sw] }, sw);
  assert.equal(findById(ctorPage, 'pitem-0-ctor-kit-pi-cli-skill-constructor')?.attrs['aria-checked'], 'false', 'constructor skill renders Off switch in empty Library without crashing');
  assert.equal(findById(ctorPage, 'pitem-0-ctor-kit-pi-cli-skill-plain-md'), undefined, 'frontmatter-less skill has no Pi switch');
  assert.equal(findById(ctorPage, 'pitem-0-ctor-kit-opencode-cli-skill-plain-md'), undefined, 'frontmatter-less skill has no OpenCode switch');
  assert.equal(findById(ctorPage, 'pitem-0-ctor-kit-antigravity-cli-skill-plain-md')?.attrs['aria-checked'], 'false', 'frontmatter-less skill keeps Antigravity Off switch');
  const plainRow = findNode(ctorPage, el => el.attrs['data-key'] === 'skill:plain-md')!;
  const plainCell = (tool: HarnessId) => findAll(plainRow, el => el.className.split(/\s+/).includes('skill-switch') && el.attrs['data-tool'] === tool)[0];
  assert.match(cellCard(plainCell('pi-cli')), /YAML frontmatter/);
  assert.match(cellCard(plainCell('opencode-cli')), /YAML frontmatter/);

  // 2. Positive eligibility: offered: true with offeredItems: undefined suppresses speculative pre-install switches.
  market.details.set('/markets/team\u0000ctor-kit', { reading: false, value: { ...ctorDetail, offeredItems: undefined } });
  const noAuthPage = renderPage({ ...base, marketplaces: [sw] }, sw);
  assert.deepEqual(findAll(noAuthPage, el => (el.attrs.id ?? '').startsWith('pitem-0-ctor-kit-')), [], 'missing offeredItems suppresses speculative pre-install switches');

  // 3. Gone plugin without fetchedAt (unread marketplace) also suppresses pre-install switches.
  const goneUnreadEntry: MarketplaceView = {
    ...ctorEntry, fetchedAt: undefined,
    plugins: [{ name: 'ctor-kit', version: '1.0.0', description: 'Gone unread.', gone: true }],
  };
  market.details.set('/markets/team\u0000ctor-kit', { reading: false, value: ctorDetail });
  const goneSw = withSwitches(baseView(tools, goneUnreadEntry), goneUnreadEntry);
  const gonePage = renderPage({ ...baseView(tools, goneUnreadEntry), marketplaces: [goneSw] }, goneSw);
  assert.deepEqual(findAll(gonePage, el => (el.attrs.id ?? '').startsWith('pitem-0-ctor-kit-')), [], 'gone plugin without fetchedAt suppresses pre-install switches');

  // 4. Unreadable offered detail (detail.problem set, offered: false) with usable installed copies keeps detail.problem visible and matches linked lines once without duplicating or offering speculative pre-install switches.
  const fromPlugin = { link: 'plugin:ctor-kit@team', label: 'plugin ctor-kit', removed: false };
  const liveSkill = { key: 'live', name: 'live', hash: 'h-live', on: true, except: ['opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h-live' }, source: 'plugin-ctor', versions: [{ hash: 'h-live', at: '2026-11-30T00:00:00Z' }] };
  state.home = {
    ...baseHome(tools),
    skills: {
      tools,
      items: [{ key: 'live', name: 'live', copies: { 'pi-cli': { hash: 'h-live', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/live' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } }],
      notices: [],
      library: { live: liveSkill },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const problemEntry: MarketplaceView = {
    ...ctorEntry,
    items: {
      'ctor-kit': {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'live', name: 'live', state: 'linked', on: true, except: ['opencode-cli', 'antigravity-cli'] },
          { kind: 'mcp', key: 'orphan', name: 'orphan', state: 'linked', on: true, except: ['opencode-cli', 'antigravity-cli'] },
        ],
        on: { 'pi-cli': 2 }, of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 },
      },
    },
  };
  const problemDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
    offered: false, problem: 'Its repository couldn’t be read.',
    installed: {
      'claude-cli': {
        skills: [
          { name: 'live', description: 'Live.', text: '# Live', path: 'skills/live' },
          { name: 'unlinked', description: 'Unlinked.', text: '# Unlinked', path: 'skills/unlinked' },
        ],
        commands: [], agents: [], instructions: [], version: '1.0.0',
      },
    },
  };
  market.details.set('/markets/team\u0000ctor-kit', { reading: false, value: problemDetail });
  const probBase = baseView(tools, problemEntry);
  const probSw = withSwitches(probBase, problemEntry, { on: true, except: ['claude-cli', 'opencode-cli', 'antigravity-cli'] });
  const probPage = renderPage({ ...probBase, marketplaces: [probSw] }, probSw);
  assert.ok(textOf(probPage).includes('Its repository couldn’t be read.'), 'unreadable offered problem message stays visible');
  assert.equal(findAll(probPage, el => el.attrs['data-key'] === 'skill:live').length, 1, 'linked skill matched to installed copy appears once');
  assert.equal(findById(probPage, 'pitem-0-ctor-kit-pi-cli-skill-live')?.attrs['aria-checked'], 'true', 'linked skill keeps its Library switch');
  assert.equal(findById(probPage, 'pitem-0-ctor-kit-pi-cli-skill-unlinked'), undefined, 'unlinked installed skill gets no speculative pre-install switch');
  const fallback = findNode(probPage, el => el.className.includes('plugin-items-section'))!;
  assert.deepEqual(findAll(fallback, el => !!el.attrs['data-key']).map(el => el.attrs['data-key']), ['mcp:orphan'], 'only unmatched residual line falls back to Its items');
});

test('A waiting item’s row says Update waiting after its name, the page’s own Update the one to press, its words leaving the act to it; a row with nothing to bring in has none', async () => {
  const { updateOps } = await import('../src/pluginparts.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:trio@team', label: 'plugin trio', removed: false };
  const libraryItem = (key: string) => ({ key, name: key, hash: `h-${key}`, on: true, except: [], applied: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` }, source: 'plugin-trio', versions: [{ hash: `h-${key}`, at: '2026-11-28T00:00:00Z' }] });
  const homeItem = (key: string) => ({ key, name: key, copies: { 'pi-cli': { hash: `h-${key}`, at: 1 }, 'opencode-cli': { hash: `h-${key}`, at: 1 } }, paths: {}, cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli', 'opencode-cli'] } });
  state.home = { ...baseHome(tools), readId: 9, skills: { tools, items: [homeItem('draft'), homeItem('polish')], notices: [], library: { draft: libraryItem('draft'), polish: libraryItem('polish') }, gate: { state: 'open' } } } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio.', folder: 'plugins/trio' }],
    states: { trio: {} },
    items: { trio: { onNames: {}, lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'update', on: true, except: [] }, { kind: 'skill', key: 'polish', name: 'polish', state: 'linked', on: true, except: [] }],
      on: { 'pi-cli': 2, 'opencode-cli': 2 }, of: { 'pi-cli': 2, 'opencode-cli': 2 }, ready: true } },
  };
  market.details.set('/markets/team\u0000trio', { reading: false, value: {
    skills: [{ name: 'draft', description: 'Draft.', text: '# Draft', path: 'skills/draft' }, { name: 'polish', description: 'Polish.', text: '# Polish', path: 'skills/polish' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [{ kind: 'skill', path: 'skills/draft', key: 'draft', name: 'draft' }, { kind: 'skill', path: 'skills/polish', key: 'polish', name: 'polish' }],
  } as unknown as PluginDetail });
  const base = baseView(tools, entry), switched = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  try {
    const page = renderPage({ ...base, marketplaces: [switched] }, switched);
    const draft = findNode(page, el => el.attrs['data-key'] === 'skill:draft')!, polish = findNode(page, el => el.attrs['data-key'] === 'skill:polish')!;
    const waits = findNode(draft, el => hasClass(el, 'plugin-file-waits'));
    assert.deepEqual([textOf(waits), waits?.attrs.title, textOf(findById(page, 'pupdate-0-trio')), findNode(draft, el => el.className.includes('plugin-part-note')), findAll(page, el => (el.attrs.id ?? '').startsWith('pupdate-')).length],
      ['Update waiting', 'An update is ready for its Library copy. Update above brings it to 1.0.0 in the Library.', 'Update Library items', undefined, 1]);
    assert.equal(findNode(polish, el => hasClass(el, 'plugin-file-waits')), undefined);
    const readOnly = renderPage({ ...base, canWrite: false, marketplaces: [switched] }, switched);
    assert.deepEqual([findAll(readOnly, el => hasClass(el, 'plugin-file-waits')).length, textOf(findNode(findNode(readOnly, el => el.attrs['data-key'] === 'skill:draft')!, el => el.className.includes('plugin-part-note')))],
      [0, 'An update is ready'], 'a home that can’t be written offers no Update, and its words say only what waits');
    // No tool here holds its items: their read runs in the first item tool (Pi), which gets none of them, so no tool is named.
    const unheld: MarketplaceView = { ...switched, items: { trio: { ...switched.items!.trio!, on: {}, of: {} } } };
    const ops = updateOps({ ...base, marketplaces: [unheld] }, unheld, unheld.plugins[0]!);
    const panel = findById(renderPage({ ...base, marketplaces: [unheld] }, unheld), 'pupdate-0-trio')!;
    assert.deepEqual([ops.map(op => [op.tool, op.action]), textOf(panel), panel.attrs.title],
      [[['pi-cli', 'update-items']], 'Update Library items', 'Brings its Library items up to date from the plugin now; History can undo each.']);
  } finally { setRenderer(() => {}); }
});

test('Update on a home with no Pi, OpenCode or Antigravity: an item placed alone in Copilot CLI is read again there; none placed alone, nothing to read', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const { updateOps } = await import('../src/pluginparts.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio.', folder: 'plugins/trio' }], states: { trio: {} },
    items: { trio: { onNames: {}, lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'update', on: true, except: [] }], on: {}, of: {}, ready: true } },
  };
  const base = baseView(tools, entry);
  const placed = withSwitches(base, entry, { on: false, except: [...tools] });
  placed.switches!.trio!.entry!.alone = { 'copilot-cli': ['skill:draft'] };
  assert.deepEqual(updateOps(base, placed, placed.plugins[0]!).map(op => [op.tool, op.action]), [['copilot-cli', 'update-items']]);
  assert.deepEqual(updateOps(base, withSwitches(base, entry, { on: false, except: [...tools] }), entry.plugins[0]!), []);
});

test('Plugin page offers native standalone switches (Skills: Claude/Copilot/Codex; Agents: Codex only; MCP: none), obeys 4-tier precedence, bypasses installOnly, and routes globally-Off owned rows via checked onOnly', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  state.page = 'plugins';
  const turns: unknown[][] = [];
  const appliedSkills: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => { turns.push(args); return { done: [], before: null, back: [] }; };
  api.applySkills = async (...args: unknown[]) => { appliedSkills.push(args); return { results: [], notices: [], made: [], reloads: [] }; };
  api.plugins = async () => null;
  api.look = async () => state.home;
  api.refresh = async () => state.home;
  api.history = async () => ({ events: [] });

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team', fetchedAt: '2026-11-30T00:00:00Z',
    plugins: [{ name: 'release-helper', version: '0.4.1', description: 'Release.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': {} },
  };
  const detail: PluginDetail = {
    skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
    commands: [],
    agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review', path: 'agents/release-reviewer.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [{ name: 'tracker', runs: 'npx tracker', transport: 'stdio', entry: '{"command":"npx"}' }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
      { kind: 'mcp', path: 'mcp/tracker', key: 'tracker', name: 'tracker' },
    ],
  };
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: detail });
  setRenderer(() => {});
  try {
    // 1. All 6 uninstalled tools: Skills, Agents, and MCP servers share one .plugin-grid-head with all 6 in order.
    // Missing CLI binaries (installOnly) must NOT block standalone placement in Copilot CLI or Codex!
    const noCliBase = { ...baseView(tools, entry), clis: { 'claude-cli': true, 'copilot-cli': false, 'codex-cli': false, 'pi-cli': true, 'opencode-cli': true, 'antigravity-cli': true } };
    const noCliSw = withSwitches(noCliBase, entry);
    const page1 = renderPage({ ...noCliBase, marketplaces: [noCliSw] }, noCliSw);
    const grid1 = findNode(page1, n => n.className.split(/\s+/).includes('plugin-grid'))!;
    assert.deepEqual(findAll(findNode(grid1, n => n.className.split(/\s+/).includes('plugin-grid-head'))!, n => n.className.split(/\s+/).includes('skill-switch-head')).map(n => n.attrs.title),
      ['Claude Code', 'Copilot CLI', 'Codex', 'Pi', 'OpenCode', 'Antigravity']);
    assert.deepEqual(findAll(grid1, n => n.tag === 'h4').map(textOf), ['Skills (1)', 'Agents (1)', 'MCP servers (1)']);

    const copSkill = findById(page1, 'pitem-0-release-helper-copilot-cli-skill-release-notes');
    const codSkill = findById(page1, 'pitem-0-release-helper-codex-cli-skill-release-notes');
    const codAgent = findById(page1, 'pitem-0-release-helper-codex-cli-agent-release-reviewer');
    assert.ok(copSkill && codSkill && codAgent, 'Copilot CLI skill and Codex skill/agent offer standalone switches even when CLI is missing');
    copSkill.click();
    await new Promise(resolve => setTimeout(resolve, 15));
    assert.deepEqual(turns.at(-1), ['/markets/team', 'release-helper', 'let-in', 'copilot-cli', '/tmp/h', { kind: 'skill', key: 'release-notes' }]);
    codAgent.click();
    await new Promise(resolve => setTimeout(resolve, 15));
    assert.deepEqual(turns.at(-1), ['/markets/team', 'release-helper', 'let-in', 'codex-cli', '/tmp/h', { kind: 'agent', key: 'release-reviewer' }]);

    // 2. Tier 1 wins even with stale `alone` marks: installed Claude Code keeps group info (no column); installed Copilot/Codex skills keep pskill-*; installed Codex agents get NO switch.
    const installedEntry: MarketplaceView = {
      ...entry,
      states: {
        'release-helper': {
          'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cl' },
          'copilot-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cp', off: true, skills: ['release-notes'] },
          'codex-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cx', skills: ['release-notes'] },
        },
      },
    };
    const instBase = baseView(tools, installedEntry);
    const instSw = withSwitches(instBase, installedEntry, { on: true, except: [] });
    instSw.switches!['release-helper']!.entry!.alone = { 'claude-cli': ['skill:release-notes'], 'copilot-cli': ['skill:release-notes'], 'codex-cli': ['skill:release-notes', 'agent:release-reviewer'] };
    const page2 = renderPage({ ...instBase, marketplaces: [instSw] }, instSw);
    assert.equal(findById(page2, 'pitem-0-release-helper-claude-cli-skill-release-notes'), undefined, 'installed Claude Code never gets standalone switch');
    assert.equal(findById(page2, 'pitem-0-release-helper-copilot-cli-skill-release-notes'), undefined, 'kept-off Copilot CLI never gets standalone switch');
    assert.equal(findById(page2, 'pskill-0-release-helper-release-notes-copilot-cli'), undefined, 'kept-off Copilot CLI draws quiet Off, not locked pskill-*');
    const copRowCell = findNode(findNode(page2, n => n.attrs['data-key'] === 'skill:release-notes')!, n => n.attrs['data-tool'] === 'copilot-cli')!;
    assert.deepEqual([faceOf(copRowCell), copRowCell.attrs['data-cell']], ['Off', 'plugin-off']);
    assert.ok(findById(page2, 'pskill-0-release-helper-release-notes-codex-cli'), 'installed Codex retains pskill-*');
    assert.equal(findById(page2, 'pitem-0-release-helper-codex-cli-agent-release-reviewer'), undefined, 'installed Codex agent never gets standalone switch even with stale alone');

    // 3. Tier 2: unconfirmed whole install (not-known), conflicting marketplace (held), or unread plugin record blocks native item writes.
    const tier2Entry: MarketplaceView = {
      ...entry,
      states: {
        'release-helper': {
          'claude-cli': { state: 'not-known', reason: 'Claude Code lists it, but its files are missing.' },
          'copilot-cli': { state: 'held', reason: 'Copilot CLI has a different marketplace named “team”.' },
        },
      },
    };
    const t2Base = baseView(tools, tier2Entry);
    const t2Sw = withSwitches(t2Base, tier2Entry);
    t2Sw.switches!['release-helper']!.tools['codex-cli'] = { wanted: false, has: 'unknown', takes: true };
    const page3 = renderPage({ ...t2Base, marketplaces: [t2Sw] }, t2Sw);
    assert.equal(findById(page3, 'pitem-0-release-helper-claude-cli-skill-release-notes'), undefined, 'not-known blocks native standalone');
    assert.equal(findById(page3, 'pitem-0-release-helper-copilot-cli-skill-release-notes'), undefined, 'held blocks native standalone');
    assert.equal(findById(page3, 'pitem-0-release-helper-codex-cli-skill-release-notes'), undefined, 'unknown record blocks native standalone');
    assert.equal(findById(page3, 'pitem-0-release-helper-codex-cli-agent-release-reviewer'), undefined, 'unknown record blocks Codex agent');

    // 3b. Linked & On in Pi alone (no alone['copilot-cli']) carries pluginHolds in facts.cannot['copilot-cli']:
    // Tier 4 still offers fresh placement via turnPlugin (not flipInHarness), while a genuine non-pluginHolds cannot still blocks.
    const fromPlugin = { link: 'plugin:release-helper@team', label: 'plugin release-helper', removed: false };
    const onPiSkill = { key: 'release-notes', name: 'release-notes', hash: 'h1', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h1' }, source: 'plug-rh', versions: [{ hash: 'h1', at: '2026-11-30T00:00:00Z' }] };
    state.home = {
      ...baseHome(tools),
      readId: 4,
      skills: {
        tools,
        items: [{
          key: 'release-notes', name: 'release-notes', copies: { 'pi-cli': { hash: 'h1', text: '# Notes', mtime: 1 } }, paths: {},
          cannot: {
            'copilot-cli': 'Copilot CLI gets it only with the plugin release-helper, and the plugin is kept out of Copilot CLI.',
            'codex-cli': 'Codex’s copy is held.',
          },
          fromSource: fromPlugin,
          plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] },
        }],
        notices: [],
        library: { 'release-notes': onPiSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const piOnlyEntry: MarketplaceView = {
      ...entry,
      items: {
        'release-helper': {
          onNames: {},
          lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'] }],
          on: { 'pi-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
        },
      },
    };
    const piOnlyBase = baseView(tools, piOnlyEntry);
    const piOnlySw = withSwitches(piOnlyBase, piOnlyEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'] });
    const pagePiOnly = renderPage({ ...piOnlyBase, marketplaces: [piOnlySw] }, piOnlySw);
    const copPlace = findById(pagePiOnly, 'pitem-0-release-helper-copilot-cli-skill-release-notes');
    assert.ok(copPlace, 'pluginHolds cannot does not block Tier 4 fresh placement in uninstalled native tool');
    assert.equal(copPlace.attrs['aria-checked'], 'false');
    assert.equal(findById(pagePiOnly, 'pitem-0-release-helper-codex-cli-skill-release-notes'), undefined, 'non-pluginHolds cannot still blocks Tier 4 placement');
    const turnsPiBefore = turns.length;
    copPlace.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(turns.length, turnsPiBefore + 1, 'unowned native slot uses queued turnPlugin placement, not live Library route');
    assert.equal(appliedSkills.length, 0);

    // 4. Tier 3: owned globally-Off native row routes via checked rowClicks.onOnly (and survives detail.problem, refuses stale whole install, blocks local own copy).
    const offSkill = { key: 'release-notes', name: 'release-notes', hash: 'h1', on: false, except: [], applied: {}, source: 'plug-rh', versions: [{ hash: 'h1', at: '2026-11-30T00:00:00Z' }] };
    state.home = {
      ...baseHome(tools),
      readId: 5,
      skills: {
        tools,
        items: [{ key: 'release-notes', name: 'release-notes', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
        notices: [],
        library: { 'release-notes': offSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const ownedEntry: MarketplaceView = {
      ...entry,
      items: {
        'release-helper': {
          onNames: {},
          lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: false, except: [] }],
          on: {}, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
        },
      },
    };
    const ownedBase = baseView(tools, ownedEntry);
    const ownedSw = withSwitches(ownedBase, ownedEntry, { on: false, except: [...tools] });
    ownedSw.switches!['release-helper']!.entry!.alone = { 'copilot-cli': ['skill:release-notes'] };
    const ownedView = { ...ownedBase, marketplaces: [ownedSw] };
    // Survives offline/empty detail.problem with NO synthetic installed copy (renders in fallback Its items on both mixed and native-only homes)!
    const nativeOnly: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
    const offlineDetail = { ...detail, offered: false, problem: 'Repository offline.', skills: [], agents: [], mcpServers: [], installed: undefined };
    market.details.set('/markets/team\u0000release-helper', { reading: false, value: offlineDetail });
    state.home = {
      ...baseHome(nativeOnly),
      readId: 5,
      skills: {
        tools: nativeOnly,
        items: [{ key: 'release-notes', name: 'release-notes', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
        notices: [],
        library: { 'release-notes': offSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const nativeOwnedEntry: MarketplaceView = {
      ...entry,
      items: {
        'release-helper': {
          onNames: {},
          lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: false, except: [] }],
          on: {}, of: {},
        },
      },
    };
    const nativeOwnedBase = baseView(nativeOnly, nativeOwnedEntry);
    const nativeOwnedSw = withSwitches(nativeOwnedBase, nativeOwnedEntry, { on: false, except: [...nativeOnly] });
    nativeOwnedSw.switches!['release-helper']!.entry!.alone = { 'copilot-cli': ['skill:release-notes'] };
    const nativeOwnedView = { ...nativeOwnedBase, marketplaces: [nativeOwnedSw] };
    const pageOff = renderPage(nativeOwnedView, nativeOwnedSw);
    const copOff = findById(pageOff, 'pitem-0-release-helper-copilot-cli-skill-release-notes');
    assert.ok(findNode(pageOff, n => n.className.includes('plugin-items-section')), 'offline native-only home renders Its items fallback');
    assert.ok(copOff, 'owned globally-Off native row survives offline empty detail in Its items with literal pitem-* id');
    assert.equal(copOff.attrs['aria-checked'], 'false');
    // Click triggers confirmed fresh read and sends rowClicks.onOnly!
    api.plugins = async () => nativeOwnedView;
    const turnsBefore = turns.length;
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(turns.length, turnsBefore, 'owned globally-Off click does NOT call turnPlugin');
    assert.equal(appliedSkills.length, 1, 'owned globally-Off click applies Library change');
    const change = (appliedSkills[0]![0] as { key: string; on: boolean; except: HarnessId[] }[])[0]!;
    assert.equal(change.key, 'release-notes');
    assert.equal(change.on, true);
    assert.equal(change.except.includes('copilot-cli'), false, 'onOnly keeps copilot-cli allowed');
    assert.equal(change.except.includes('claude-cli'), true, 'onOnly keeps other tools out');

    // Stale click refused if whole install appeared behind the page!
    const wholeNowEntry = { ...nativeOwnedEntry, states: { 'release-helper': { 'copilot-cli': { state: 'installed' as const, version: '0.4.1', path: '/tmp/cp' } } } };
    api.plugins = async () => ({ ...nativeOwnedBase, marketplaces: [withSwitches(nativeOwnedBase, wholeNowEntry, { on: true, except: [] })] });
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, 1, 'stale click after whole install appeared is refused without applying');
    assert.match(state.outcome?.text ?? '', /changed since the page was read/);

    // His own copy appearing on globally-Off owned row blocks implicit takeover (quiet Its own copy).
    state.home = {
      ...state.home!,
      skills: {
        ...state.home!.skills,
        items: [{ key: 'release-notes', name: 'release-notes', copies: { 'copilot-cli': { hash: 'own-h' } }, paths: { 'copilot-cli': '/tmp/h/.copilot/skills/release-notes' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['copilot-cli'], current: [] } }],
      },
    } as unknown as typeof state.home;
    const pageClash = renderPage(nativeOwnedView, nativeOwnedSw);
    assert.equal(findById(pageClash, 'pitem-0-release-helper-copilot-cli-skill-release-notes'), undefined, 'own copy on globally-Off owned row suppresses switch');
    assert.equal(findById(pageClash, 'pclash-0-release-helper-copilot-cli-skill-release-notes'), undefined, 'no implicit Use the plugin’s takeover on Off row');

    // 5. Fix-round checks: confirmed Plugins reread gate (null/rejected/superseded -> 0 applies on BOTH live routes),
    // degraded `not-brought` + linked On click, stale `market.previous` detail gating, and explicit owned native Use the plugin’s + Undo!
    const { loadPlugins } = await import('../src/pluginstate.ts');
    const onCopSkill = { key: 'release-notes', name: 'release-notes', hash: 'h1', on: true, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'copilot-cli': 'h1', 'pi-cli': 'h1' }, source: 'plug-rh', versions: [{ hash: 'h1', at: '2026-11-30T00:00:00Z' }] };
    state.home = {
      ...baseHome(tools),
      readId: 6,
      skills: {
        tools,
        items: [{ key: 'release-notes', name: 'release-notes', copies: { 'copilot-cli': { hash: 'h1' }, 'pi-cli': { hash: 'h1' } }, paths: { 'copilot-cli': '/tmp/h/.copilot/skills/release-notes' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['copilot-cli', 'pi-cli'] } }],
        notices: [],
        library: { 'release-notes': onCopSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    // 5a. Degraded `not-brought` line with confirmed linked On Library row + alone['copilot-cli']: render & click share the same rule.
    const notBroughtEntry: MarketplaceView = {
      ...entry,
      items: { 'release-helper': { onNames: {}, lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'not-brought', why: 'SKILL.md unreadable' }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } },
    };
    const nbBase = baseView(tools, notBroughtEntry);
    const nbSw = withSwitches(nbBase, notBroughtEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli'] });
    nbSw.switches!['release-helper']!.entry!.alone = { 'copilot-cli': ['skill:release-notes'] };
    const nbView = { ...nbBase, marketplaces: [nbSw] };
    market.details.set('/markets/team\u0000release-helper', { reading: false, value: detail });
    const pageNb = renderPage(nbView, nbSw);
    const copNb = findById(pageNb, 'pitem-0-release-helper-copilot-cli-skill-release-notes')!;
    assert.ok(copNb, 'owned linked On row stays actionable even when offered line degraded to not-brought');
    assert.equal(copNb.attrs['aria-checked'], 'true');
    // Failed (rejected) and null rereads refuse with 0 Library applies!
    const appliesBefore = appliedSkills.length;
    api.plugins = async () => { throw new Error('ipc failed'); };
    copNb.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesBefore, 'rejected reread on live On/inHarness route performs 0 applies');
    api.plugins = async () => null;
    copNb.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesBefore, 'null reread on live On/inHarness route performs 0 applies');
    // Superseded reread (concurrent newer loadPlugins starts while click reread is pending) refuses with 0 applies!
    let resolveSlow!: (v: unknown) => void;
    let calls = 0;
    api.plugins = () => (++calls === 1 ? new Promise(r => { resolveSlow = r; }) : Promise.resolve(nbView));
    copNb.click();
    await new Promise(resolve => setTimeout(resolve, 10));
    const newer = loadPlugins(false, 6);
    resolveSlow(nbView);
    await newer;
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesBefore, 'superseded reread on live On/inHarness route performs 0 applies');
    // Cross-home reread (both look() and plugins() return home B with identical marketplace/item/ownership) refuses with 0 applies!
    const homeAOn = state.home;
    const prevLookOn = api.look;
    api.look = async () => ({ ...homeAOn!, home: '/tmp/home-b', readId: 91 });
    api.plugins = async () => ({ ...nbView, home: '/tmp/home-b' });
    copNb.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesBefore, 'cross-home reread on live On/inHarness route performs 0 applies');
    api.look = prevLookOn;
    state.home = homeAOn;
    // Confirmed successful reread allows the not-brought owned On click through!
    api.plugins = async () => nbView;
    copNb.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesBefore + 1, 'confirmed reread on not-brought owned On row succeeds');
    assert.equal((appliedSkills.at(-1)![0] as { except: HarnessId[] }[])[0]!.except.includes('copilot-cli'), true);

    // 5b. Confirmed reread gate on globally-Off onOnly route (rejected, null, superseded, and cross-home -> 0 applies).
    state.home = {
      ...baseHome(nativeOnly),
      readId: 7,
      skills: {
        tools: nativeOnly,
        items: [{ key: 'release-notes', name: 'release-notes', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
        notices: [],
        library: { 'release-notes': offSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const appliesOffBefore = appliedSkills.length;
    api.plugins = async () => { throw new Error('offline'); };
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesOffBefore, 'rejected reread on globally-Off onOnly route performs 0 applies');
    api.plugins = async () => null;
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesOffBefore, 'null reread on globally-Off onOnly route performs 0 applies');
    calls = 0;
    api.plugins = () => (++calls === 1 ? new Promise(r => { resolveSlow = r; }) : Promise.resolve(nativeOwnedView));
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 10));
    const newerOff = loadPlugins(false, 7);
    resolveSlow(nativeOwnedView);
    await newerOff;
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesOffBefore, 'superseded reread on globally-Off onOnly route performs 0 applies');
    const homeAOff = state.home;
    const prevLookOff = api.look;
    api.look = async () => ({ ...homeAOff!, home: '/tmp/home-b', readId: 92 });
    api.plugins = async () => ({ ...nativeOwnedView, home: '/tmp/home-b' });
    copOff.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, appliesOffBefore, 'cross-home reread on globally-Off onOnly route performs 0 applies');
    api.look = prevLookOff;
    state.home = homeAOff;

    // 5c. Pending replacement detail (`market.previous` holds stale offer while `market.details` is reading):
    // preview stays shown, no fresh unowned placement button is enabled (clicking runs 0 turns), verified owned switch stays enabled!
    state.home = {
      ...baseHome(tools),
      readId: 8,
      skills: {
        tools,
        items: [{ key: 'release-notes', name: 'release-notes', copies: { 'copilot-cli': { hash: 'h1' }, 'pi-cli': { hash: 'h1' } }, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['copilot-cli', 'pi-cli'] } }],
        notices: [],
        library: { 'release-notes': onCopSkill },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    market.previous.set('/markets/team\u0000release-helper', detail);
    market.details.set('/markets/team\u0000release-helper', { reading: true });
    const pagePrev = renderPage(nbView, nbSw);
    assert.ok(findById(pagePrev, 'pfile-0-skills-release-notes'), 'stale market.previous still renders preview');
    const staleClaude = findById(pagePrev, 'pitem-0-release-helper-claude-cli-skill-release-notes');
    const staleCodex = findById(pagePrev, 'pitem-0-release-helper-codex-cli-skill-release-notes');
    const staleAgent = findById(pagePrev, 'pitem-0-release-helper-codex-cli-agent-release-reviewer');
    assert.ok(!staleClaude || staleClaude.hasAttribute('disabled'), 'pending detail leaves fresh unowned Claude placement disabled');
    assert.ok(!staleCodex || staleCodex.hasAttribute('disabled'), 'pending detail leaves fresh unowned Codex placement disabled');
    assert.ok(!staleAgent || staleAgent.hasAttribute('disabled'), 'pending detail leaves fresh unowned Codex agent placement disabled');
    const turnsStale = turns.length;
    staleClaude?.click();
    staleCodex?.click();
    staleAgent?.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(turns.length, turnsStale, 'clicking disabled pending-detail placement switches invokes 0 turnPlugin calls');
    const ownedCopPrev = findById(pagePrev, 'pitem-0-release-helper-copilot-cli-skill-release-notes')!;
    assert.ok(ownedCopPrev && !ownedCopPrev.hasAttribute('disabled'), 'pending detail keeps independently verified owned native switch enabled');
    market.previous.delete('/markets/team\u0000release-helper');
    market.details.set('/markets/team\u0000release-helper', { reading: false, value: detail });

    // 5d. Explicit Use the plugin’s on owned native clash (On in Pi, kept out of Copilot CLI, personal copy in Copilot CLI) -> click recheck + Undo!
    const keptOutWithOwn = { key: 'release-notes', name: 'release-notes', hash: 'h1', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h1' }, source: 'plug-rh', versions: [{ hash: 'h1', at: '2026-11-30T00:00:00Z' }] };
    state.home = {
      ...baseHome(tools),
      readId: 9,
      skills: {
        tools,
        items: [{ key: 'release-notes', name: 'release-notes', copies: { 'pi-cli': { hash: 'h1' }, 'copilot-cli': { hash: 'own-h' } }, paths: { 'copilot-cli': '/tmp/h/.copilot/skills/release-notes' }, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['copilot-cli'], current: ['pi-cli'] } }],
        notices: [],
        library: { 'release-notes': keptOutWithOwn },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const nativeClashEntry: MarketplaceView = {
      ...entry,
      items: {
        'release-helper': {
          onNames: {},
          lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'] }],
          on: { 'pi-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
          clashes: [{ tool: 'copilot-cli', kind: 'skill', key: 'release-notes', name: 'release-notes', clash: 'own' }],
        },
      },
    };
    const clashBase = baseView(tools, nativeClashEntry);
    const clashSw = withSwitches(clashBase, nativeClashEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli'] });
    clashSw.switches!['release-helper']!.entry!.alone = { 'copilot-cli': ['skill:release-notes'] };
    const clashView = { ...clashBase, marketplaces: [clashSw] };
    const pageOwnedClash = renderPage(clashView, clashSw);
    const useBtn = findById(pageOwnedClash, 'pclash-0-release-helper-copilot-cli-skill-release-notes')!;
    assert.ok(useBtn, 'owned standalone native clash renders explicit Use the plugin’s button');
    // Unowned native tool (Claude Code) with personal copy stays quiet Its own copy (no pclash-* button)!
    assert.equal(findById(pageOwnedClash, 'pclash-0-release-helper-claude-cli-skill-release-notes'), undefined, 'unowned acquisition keeps personal copy quiet');
    const clashAppliesBefore = appliedSkills.length;
    const restored: unknown[][] = [];
    const prevApplySkills = api.applySkills;
    const afterClash = { ...keptOutWithOwn, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h1', 'copilot-cli': 'h1' }, versions: [...keptOutWithOwn.versions, { hash: 'own-h', at: '2026-11-30T00:00:01Z' }] };
    api.applySkills = async (...args: unknown[]) => {
      appliedSkills.push(args);
      state.home = { ...state.home!, skills: { ...state.home!.skills, library: { 'release-notes': afterClash } } } as unknown as typeof state.home;
      return { results: [{ harness: 'copilot-cli', item: 'release-notes', outcome: 'written', message: 'Written.' }], notices: [], made: ['evt-clash-1'], reloads: [] };
    };
    api.history = async () => ({ events: [{ id: 'evt-clash-1', at: '2026-11-30T00:00:00Z', kind: 'on', item: 'release-notes', key: 'release-notes', only: 'copilot-cli', losers: [{ tool: 'copilot-cli', hash: 'own-h' }], tookFrom: [{ tool: 'copilot-cli', hash: 'own-h' }] }] });
    api.restore = async (...args: unknown[]) => { restored.push(args); return { results: [{ harness: 'copilot-cli', item: 'release-notes', outcome: 'written', message: 'Restored.' }], notices: [], made: ['evt-undo-1'], harnessWrites: 1, reloads: [] }; };
    // Cross-home reread on Use the plugin’s clash button refuses with 0 applies!
    const homeAClash = state.home;
    const prevLookClash = api.look;
    api.look = async () => ({ ...homeAClash!, home: '/tmp/home-b', readId: 93 });
    api.plugins = async () => ({ ...clashView, home: '/tmp/home-b' });
    useBtn.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, clashAppliesBefore, 'cross-home reread on owned native Use the plugin’s clash performs 0 applies');
    api.look = prevLookClash;
    state.home = homeAClash;
    api.plugins = async () => clashView;
    useBtn.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(appliedSkills.length, clashAppliesBefore + 1, 'Use the plugin’s on owned native clash passes click recheck and applies Library inHarness');
    const clashChange = (appliedSkills.at(-1)![0] as { key: string; on: boolean; except: HarnessId[] }[])[0]!;
    assert.equal(clashChange.on, true);
    assert.equal(clashChange.except.includes('copilot-cli'), false, 'Use the plugin’s removes copilot-cli from except');
    assert.equal(state.outcome?.act?.label, 'Undo', 'Use the plugin’s offers Undo');
    state.outcome!.act!.run();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.deepEqual(restored, [['evt-clash-1', '/tmp/h']], 'clicking Undo restores the clash replacement event');
    api.applySkills = prevApplySkills;
    delete api.restore;
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.applySkills; delete api.plugins; delete api.look; delete api.refresh; delete api.history;
  }
});

test('Plugin page Off, kept installed card preserves unplug SVG (.cell-not-brought) for both actionable and disabled checkboxes', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'doc-tools', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-tools' },
      { name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true },
    ],
    states: {
      'doc-tools': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', off: true } },
      'only-notes': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c2', off: true } },
    },
  };
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry);
  const page = renderPage({ ...base, marketplaces: [sw] }, sw, 0);
  const box = findById(page, 'pbox-0-doc-tools-claude-cli')!;
  assert.equal(box.attrs['data-state'], 'kept-off');
  assert.equal(box.attrs['aria-checked'], 'false');
  assert.equal(box.hasAttribute('disabled'), false);
  assert.ok(box.className.split(/\s+/).includes('cell-not-brought'), 'actionable kept-off box keeps cell-not-brought');
  assert.ok(findNode(box, el => el.className.includes('icon')), 'actionable kept-off box renders unplug SVG');

  // Disabled kept-off box (instructions-only) ALSO keeps unplug SVG and stays disabled.
  const pageNotes = renderPage({ ...base, marketplaces: [sw] }, sw, 1);
  const disabledBox = findById(pageNotes, 'pbox-0-only-notes-claude-cli')!;
  assert.equal(disabledBox.hasAttribute('disabled'), true);
  assert.ok(disabledBox.className.split(/\s+/).includes('cell-not-brought'), 'disabled kept-off box keeps cell-not-brought');
  assert.ok(findNode(disabledBox, el => el.className.includes('icon')), 'disabled kept-off box renders unplug SVG');
});

test('Plugin inline file viewer renders per-holder path, Show in folder, and Copy path for real local files (equal bytes and distinct versions), omits them for MCP fragments, and CSS covers full-width preview, 6-slot container breakpoints, and high-contrast dark partial switch', () => {
  setup(['claude-cli']);
  const revealed: string[] = [];
  api.showFile = (path: unknown) => { revealed.push(String(path)); };
  const marketSkillPath = '/tmp/h/markets/team/plugins/doc-tools/skills/pdf/SKILL.md';
  const claudeSkillPath = '/tmp/h/.claude/plugins/cache/team/doc-tools/1.0.0/skills/pdf/SKILL.md';
  const claudeOldPath = '/tmp/h/.claude/plugins/cache/team/doc-tools/0.9.0/skills/other/SKILL.md';
  const marketOtherPath = '/tmp/h/markets/team/plugins/doc-tools/skills/other/SKILL.md';
  const detail = {
    skills: [
      { name: 'pdf', description: 'Reads PDFs.', text: '# Same PDF body', path: 'skills/pdf', file: marketSkillPath },
      { name: 'other', description: 'Other.', text: '# New body', path: 'skills/other', file: marketOtherPath },
    ],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [{ name: 'srv', runs: 'npx srv', transport: 'stdio', entry: '{"command":"npx"}' }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    installed: {
      'claude-cli': {
        version: '1.0.0',
        skills: [
          { name: 'pdf', description: 'Reads PDFs.', text: '# Same PDF body', path: 'skills/pdf', file: claudeSkillPath },
          { name: 'other', description: 'Other.', text: '# Old body', path: 'skills/other', file: claudeOldPath },
        ],
        commands: [], agents: [], instructions: [],
      },
    },
  } as unknown as PluginDetail;
  market.details.set('/markets/team\u0000doc-tools', { reading: false, value: detail });
  market.opened.add('/markets/team\u0000doc-tools\u0000skills\u0000skills/pdf');
  market.opened.add('/markets/team\u0000doc-tools\u0000skills\u0000skills/other');
  market.opened.add('/markets/team\u0000doc-tools\u0000mcp\u0000mcp/srv');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'doc-tools', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-tools' }],
    states: { 'doc-tools': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/h/.claude/plugins/cache/team/doc-tools/1.0.0' } } },
  };
  try {
    const view = baseView(['claude-cli'], entry);
    const page = renderPage(view, entry);

    // Equal bytes at two different paths -> ONE text block, TWO holder path footers with Show in folder & unique Copy path buttons.
    const pdfToggle = findById(page, 'pfile-0-skills-pdf')!;
    const pdfRow = findAll(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-pdf'))[0]!;
    assert.ok(pdfToggle);
    assert.equal(findAll(pdfRow, n => n.tag === 'pre').length, 1, 'equal bytes share one text block');
    const pdfFoots = findAll(pdfRow, n => n.className.split(/\s+/).includes('plugin-file-foot'));
    assert.equal(pdfFoots.length, 2, 'each holder gets its own path footer');
    const pdfShows = findAll(pdfRow, n => n.className.split(/\s+/).includes('details-path-show'));
    assert.equal(pdfShows.length, 2);
    pdfShows[0]!.onclick!({ stopPropagation() {} });
    pdfShows[1]!.onclick!({ stopPropagation() {} });
    assert.deepEqual(revealed, [marketSkillPath, claudeSkillPath]);
    const copy0 = findById(pdfRow, 'pfile-0-skills-pdf-copy-0-0')!;
    const copy1 = findById(pdfRow, 'pfile-0-skills-pdf-copy-0-1')!;
    assert.equal(copy0?.attrs['data-copy'], marketSkillPath);
    assert.equal(copy1?.attrs['data-copy'], claudeSkillPath);

    // Different version -> TWO blocks, each with its own holder path footer.
    const otherRow = findAll(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-other'))[0]!;
    assert.equal(findAll(otherRow, n => n.tag === 'pre').length, 2, 'differing texts keep two blocks');
    assert.equal(findById(otherRow, 'pfile-0-skills-other-copy-0-0')?.attrs['data-copy'], marketOtherPath);
    assert.equal(findById(otherRow, 'pfile-0-skills-other-copy-1-0')?.attrs['data-copy'], claudeOldPath);

    // MCP fragment -> NO path footer or file actions.
    const mcpRow = findAll(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-mcp-srv'))[0]!;
    assert.equal(findAll(mcpRow, n => n.className.split(/\s+/).includes('plugin-file-foot')).length, 0, 'MCP entry has no file path footer');

    // CSS rules for full-width detail preview, 6-slot plugin container breakpoints (920px / 760px), and opaque dark .switch-partial stripe.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.plugin-page\s+\.plugin-file\s+pre\.content\s*\{\s*max-width:\s*none;/, 'detail inline file viewer spans full parts column');
    assert.match(css, /\.plugin-fold-cell\s+\.content\s*\{[^}]*max-height:/, 'marketplace fold keeps scroll cap');
    assert.match(css, /@container\s+plugin\s*\(width\s*<\s*920px\)\s*\{[^}]*data-cols="6"[^}]*--compact:\s*1/, '6-slot compacts below 920px');
    assert.match(css, /@container\s+plugin\s*\(width\s*<\s*760px\)\s*\{[^}]*data-cols="6"[^}]*--stack:\s*1/, '6-slot stacks below 760px');
    assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[^}]*\.switch\.switch-partial\[aria-checked="true"\][^{]*\{[^}]*#[0-9a-f]{6}/i, 'dark partial switch uses opaque high-contrast stripe');
  } finally {
    delete api.showFile;
  }
});

test('Outdated detail toolBox uses normal green cell-synced check visual while heading Update carries warning refresh-cw icon and mixed item boxDoes says Untick/turn items off', async () => {
  const { boxDoes } = await import('../src/pluginparts.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'issue-tracker', version: '2.0.0', description: 'Issues.', folder: 'plugins/issue-tracker' }],
    states: { 'issue-tracker': { 'claude-cli': { state: 'installed', version: '1.9.0', path: '/tmp/c' } } },
    items: { 'issue-tracker': { onNames: {}, lines: [{ kind: 'skill', key: 'triage', name: 'triage', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 2 } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [switched] };
  const page = renderPage(view, switched);

  // Outdated #pbox-* keeps data-state="outdated" and aria-checked="true", but draws green cell-synced check (not refresh-cw).
  const box = findById(page, 'pbox-0-issue-tracker-claude-cli')!;
  assert.equal(box.attrs.role, 'checkbox');
  assert.equal(box.attrs['aria-checked'], 'true');
  assert.equal(box.attrs['data-state'], 'outdated');
  assert.ok(box.className.split(/\s+/).includes('cell-synced'), 'outdated detail box uses cell-synced');
  assert.ok(box.className.split(/\s+/).includes('cell-on'), 'outdated detail box uses cell-on');
  assert.equal(box.className.split(/\s+/).includes('cell-differs'), false, 'outdated detail box drops amber cell-differs');
  const boxSvg = findNode(box, n => n.className.includes('icon')) as (FakeNode & { innerHTML?: string }) | undefined;
  assert.ok(boxSvg && String(boxSvg.innerHTML ?? '').includes('M20 6 9 17l-5-5'), 'outdated detail box draws check glyph');
  assert.equal(String(boxSvg?.innerHTML ?? '').includes('M3 12a9'), false, 'outdated detail box does not draw refresh-cw');

  // The row's Update is drawn as the list's (a link with a decorative refresh-cw SVG, .plugin-row-update-btn), whose icon CSS colours --warning.
  const upd = findById(page, 'pupdate-0-issue-tracker')!;
  const updSvg = findNode(upd, n => n.className.includes('icon')) as (FakeNode & { innerHTML?: string }) | undefined;
  assert.ok(updSvg && String(updSvg.innerHTML ?? '').includes('aria-hidden="true"') && String(updSvg.innerHTML ?? '').includes('M3 12a9'), 'the row’s Update renders decorative refresh-cw icon');
  assert.ok(upd.className.split(/\s+/).includes('plugin-row-update-btn'), 'drawn as the list’s');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.plugin-row-update-btn\s*>\s*\.icon\s*\{[^}]*color:\s*var\(--warning\)/, 'the row’s Update icon gets --warning color');

  // boxDoes item-only Off branch says "turn <name>’s items off" without claiming an untrue count; tick-on and native Off stay intact.
  assert.equal(boxDoes(view, switched, 'issue-tracker', 'pi-cli', 'items', true), 'Click to turn issue-tracker’s items off in Pi. Undo restores what was on.');
  assert.equal(boxDoes(view, switched, 'issue-tracker', 'pi-cli', 'absent', false), 'Click to put all of issue-tracker’s items in Pi. Undo takes them out again.');
  assert.match(boxDoes(view, switched, 'issue-tracker', 'claude-cli', 'outdated', true), /kept installed/);
});

test('Unified plugin rows draw Open in the Library in their opened reader’s head, never on the row, and not for stagedByPutOnly siblings; they keep used/Off/deleted access and draw no Update of their own', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  const fromPlugin = { link: 'plugin:kit@team', label: 'plugin kit', removed: false };
  const makeLib = (key: string, extra: Record<string, unknown> = {}) => ({
    key, name: key, hash: `h-${key}`, on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: {}, source: 'plugin-kit',
    versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }], ...extra,
  });
  const makeRow = (key: string) => ({
    key, name: key, copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] },
  });
  state.home = {
    ...baseHome(tools),
    readId: 12,
    skills: {
      tools,
      items: ['staged-sib', 'staged-upd', 'used-kept', 'alone-off', 'live-upd'].map(makeRow),
      notices: [],
      library: {
        'staged-sib': makeLib('staged-sib', { stagedByPutOnly: true }),
        'staged-upd': makeLib('staged-upd', { stagedByPutOnly: true }),
        'used-kept': makeLib('used-kept'),
        'alone-off': makeLib('alone-off', { on: false }),
        'live-upd': makeLib('live-upd', { except: ['opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h-live-upd' } }),
        'del-sib': makeLib('del-sib', { on: false, deleted: { at: '2026-12-01T00:00:00Z' }, stagedByPutOnly: true }),
      },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;

  const names = ['staged-sib', 'staged-upd', 'used-kept', 'alone-off', 'live-upd', 'del-sib', 'brand-new'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: {
      kit: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'staged-sib', name: 'staged-sib', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], stagedByPutOnly: true },
          { kind: 'skill', key: 'staged-upd', name: 'staged-upd', state: 'update', on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], stagedByPutOnly: true },
          { kind: 'skill', key: 'used-kept', name: 'used-kept', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'alone-off', name: 'alone-off', state: 'linked', on: false, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'live-upd', name: 'live-upd', state: 'update', on: true, except: ['opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'del-sib', name: 'del-sib', state: 'deleted' },
          { kind: 'skill', key: 'brand-new', name: 'brand-new', state: 'new', canCreate: true },
        ],
        on: { 'pi-cli': 1 }, of: { 'pi-cli': 6, 'opencode-cli': 6, 'antigravity-cli': 6 }, ready: true,
      },
    },
  };
  market.details.set('/markets/team\u0000kit', {
    reading: false,
    value: {
      skills: names.map(name => ({ name, description: `${name}.`, text: `# ${name}`, path: `skills/${name}` })),
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: names.map(name => ({ kind: 'skill', path: `skills/${name}`, key: name, name })),
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['opencode-cli', 'antigravity-cli'] });
  switched.switches!.kit!.entry!.alone = { 'copilot-cli': ['skill:alone-off'] };
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);
  const rowOf = (key: string) => findNode(page, el => el.attrs['data-key'] === `skill:${key}`)!;
  const actionsOf = (key: string) => findNode(rowOf(key), el => el.className.split(/\s+/).includes('plugin-part-actions'));
  const actionSummary = (key: string) => {
    const acts = actionsOf(key);
    return {
      hasLink: !!findNode(rowOf(key), el => el.className.split(/\s+/).includes('plugin-part-link')),
      hasFileBtn: !!findNode(rowOf(key), el => el.className.split(/\s+/).includes('row-file-btn')),
      hasUpdate: !!findNode(rowOf(key), el => (el.attrs.id ?? '').startsWith('pupdate-item-')),
      innerSeps: acts ? findAll(acts, el => el.className.split(/\s+/).includes('plugin-part-sep')).map(el => [el.attrs['aria-hidden'], textOf(el)]) : [],
      order: acts ? acts.children.filter((c): c is FakeNode => !!c && typeof c === 'object' && 'tag' in c).map(c =>
        (c.attrs.id ?? '').startsWith('pupdate-item-') ? 'update'
          : c.className.includes('plugin-part-sep') ? 'sep'
          : c.className.includes('plugin-part-link') ? 'library'
          : c.className.includes('row-file-btn') ? 'file' : c.tag) : [],
    };
  };
  /** Whether its opened reader's head offers Open in the Library (its file opened for one draw). */
  const libraryInReader = (key: string) => {
    const opened = `/markets/team\u0000kit\u0000skills\u0000skills/${key}`;
    market.opened.add(opened);
    const link = findById(renderPage({ ...base, marketplaces: [switched] }, switched), `pfile-library-0-skills-${key}`);
    market.opened.delete(opened);
    return !!link && textOf(link) === 'Open in the Library';
  };

  // Fresh staged sibling: no Open in the Library, no Library file mark, keeps file disclosure & switch.
  assert.deepEqual(actionSummary('staged-sib'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('staged-sib'), false);
  assert.ok(findNode(rowOf('staged-sib'), el => el.className.includes('plugin-file-toggle')), 'staged sibling keeps plugin file disclosure');
  assert.ok(findById(rowOf('staged-sib'), 'pitem-0-kit-pi-cli-skill-staged-sib'), 'staged sibling keeps item switch');

  // Staged sibling with an update: no Library controls and no Update of its own; Update waiting after its name says the page's.
  assert.deepEqual(actionSummary('staged-upd'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('staged-upd'), false);
  assert.equal(textOf(findNode(rowOf('staged-upd'), el => hasClass(el, 'plugin-file-waits'))), 'Update waiting');

  // Identically kept-out previously used / legacy item: no actions on its row; Open in the Library in its reader's head (Library copy folded into single reader).
  assert.deepEqual(actionSummary('used-kept'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('used-kept'), true);

  // Genuine standalone item even when globally Off: Open in the Library in its reader's head only.
  assert.deepEqual(actionSummary('alone-off'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('alone-off'), true);

  // Waiting with a Library link: Open in the Library in its reader's head, Update waiting after its name.
  assert.deepEqual(actionSummary('live-upd'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('live-upd'), true);
  assert.equal(textOf(findNode(rowOf('live-upd'), el => hasClass(el, 'plugin-file-waits'))), 'Update waiting');

  // Deleted item: no separate row-file-btn on unified row; kept Library copy stays accessible inside the opened single reader.
  assert.deepEqual(actionSummary('del-sib'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('del-sib'), false, 'a deleted line has no Library row to open');
  market.opened.add('/markets/team\u0000kit\u0000skills\u0000skills/del-sib');
  const delOpenPage = renderPage({ ...base, marketplaces: [switched] }, switched);
  assert.deepEqual(findAll(findById(delOpenPage, 'pfile-copy-0-skills-del-sib')!, el => el.tag === 'option').map(textOf),
    ['Plugin copy', 'Last kept Library copy'], 'deleted unified row keeps kept-file access inside reader');
  market.opened.delete('/markets/team\u0000kit\u0000skills\u0000skills/del-sib');

  // New item: no actions; its words say what the page's Update does to it.
  assert.deepEqual(actionSummary('brand-new'), { hasLink: false, hasFileBtn: false, hasUpdate: false, innerSeps: [], order: [] });
  assert.equal(libraryInReader('brand-new'), false);
  assert.equal(textOf(findNode(rowOf('brand-new'), el => hasClass(el, 'plugin-part-note'))), 'Update adds it to the Library');
});

test('Its items loading fallback hides live Library name link and [file] mark for stagedByPutOnly rows while keeping plain names, switches, and deleted kept-file access', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  const fromPlugin = { link: 'plugin:kit@team', label: 'plugin kit', removed: false };
  const makeLib = (key: string, extra: Record<string, unknown> = {}) => ({
    key, name: key, hash: `h-${key}`, on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], applied: {}, source: 'plugin-kit',
    versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }], ...extra,
  });
  const makeRow = (key: string) => ({
    key, name: key, copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] },
  });
  state.home = {
    ...baseHome(tools),
    readId: 12,
    skills: {
      tools,
      items: ['staged-sib', 'staged-rem', 'used-kept'].map(makeRow),
      notices: [],
      library: {
        'staged-sib': makeLib('staged-sib', { stagedByPutOnly: true }),
        'staged-rem': makeLib('staged-rem', { on: false, source: undefined, stagedByPutOnly: true }),
        'used-kept': makeLib('used-kept'),
        'del-sib': makeLib('del-sib', { on: false, deleted: { at: '2026-12-01T00:00:00Z' }, stagedByPutOnly: true }),
      },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: {
      kit: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'staged-sib', name: 'staged-sib', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'], stagedByPutOnly: true },
          { kind: 'skill', key: 'staged-rem', name: 'staged-rem', state: 'removed', stagedByPutOnly: true },
          { kind: 'skill', key: 'used-kept', name: 'used-kept', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'del-sib', name: 'del-sib', state: 'deleted' },
        ],
        on: {}, of: { 'pi-cli': 3, 'opencode-cli': 3, 'antigravity-cli': 3 },
      },
    },
  };
  // Leave market.details unset so detail is still loading and pluginPage draws the Its items fallback section.
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['opencode-cli', 'antigravity-cli'] });
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);
  const fallback = findNode(page, el => el.className.split(/\s+/).includes('plugin-items-section'))!;
  assert.ok(fallback, 'Its items loading fallback renders while detail is still loading');
  const rowOf = (key: string) => findNode(fallback, el => el.attrs['data-key'] === `skill:${key}`)!;
  const hasLink = (key: string) => !!findNode(rowOf(key), el => el.className.split(/\s+/).includes('plugin-part-link'));
  const hasFileBtn = (key: string) => !!findNode(rowOf(key), el => el.className.split(/\s+/).includes('row-file-btn'));
  const codeText = (key: string) => textOf(findNode(rowOf(key), el => el.tag === 'code' && el.className.includes('plugin-name'))!);

  // Staged sibling: plain name text, no Open in the Library link, no live Library file mark, keeps its switch.
  assert.equal(codeText('staged-sib'), 'staged-sib');
  assert.equal(hasLink('staged-sib'), false, 'loading fallback hides Library link for staged sibling');
  assert.equal(hasFileBtn('staged-sib'), false, 'loading fallback hides live Library file mark for staged sibling');
  assert.ok(findById(rowOf('staged-sib'), 'pitem-0-kit-pi-cli-skill-staged-sib'), 'loading fallback keeps item switch for staged sibling');

  // Staged removed sibling: plain name text, no Library link, no live Library file mark.
  assert.equal(codeText('staged-rem'), 'staged-rem');
  assert.equal(hasLink('staged-rem'), false, 'loading fallback hides Library link for staged removed sibling');
  assert.equal(hasFileBtn('staged-rem'), false, 'loading fallback hides live Library file mark for staged removed sibling');

  // Previously used / legacy item: keeps Library link, live Library file mark, and switch.
  assert.equal(codeText('used-kept'), 'used-kept');
  assert.equal(hasLink('used-kept'), true, 'loading fallback keeps Library link for placed/used item');
  assert.equal(hasFileBtn('used-kept'), true, 'loading fallback keeps live Library file mark for placed/used item');
  assert.ok(findById(rowOf('used-kept'), 'pitem-0-kit-pi-cli-skill-used-kept'), 'loading fallback keeps item switch for placed/used item');

  // Deleted item: plain name text, no live Library link, keeps deleted kept-file mark.
  assert.equal(codeText('del-sib'), 'del-sib');
  assert.equal(hasLink('del-sib'), false);
  assert.equal(hasFileBtn('del-sib'), true, 'loading fallback keeps deleted kept-file button');
  assert.ok(findById(rowOf('del-sib'), 'file-kept-skills-del-sib-h-del-sib'), 'loading fallback renders kept-file mark for deleted item');
});

test('Honest master switch stays Off/unstriped on zero-placement Pi clash, unknown whole state, all-excluded items, unmanaged placement, and Put-only Off record; stays On/striped on kept-off whole copy and one real item beside exclusions', async () => {
  const { switchPartial, switchWords } = await import('../src/pluginstatus.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const turnCalls: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => { turnCalls.push(args); return { done: [] }; };
  api.plugins = async () => null;
  api.look = async () => state.home;
  setRenderer(() => {});
  try {
    // 1. Zero-placement Pi clash: master switch Off/unstriped, spoken Off, clicking asks for On, clash action still offered.
    setup(tools);
    const clashEntry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
      states: { 'audit-kit': {} },
      items: {
        'audit-kit': {
          onNames: {},
          lines: [{ kind: 'skill', key: 'audit-check', name: 'audit-check', state: 'not-brought', why: 'you keep your own' }],
          on: { 'pi-cli': 0 }, of: { 'pi-cli': 1 },
          yours: { 'pi-cli': [{ kind: 'skill', key: 'audit-check', name: 'audit-check' }] },
        },
      },
    };
    const b1 = baseView(tools, clashEntry);
    const sw1 = withSwitches(b1, clashEntry, { on: true, except: ['claude-cli'] });
    const v1 = { ...b1, marketplaces: [sw1] };
    const p1 = renderPage(v1, sw1);
    const m1 = findById(p1, 'pswitch-page-0-audit-kit')!;
    assert.equal(m1.attrs['aria-checked'], 'false', 'zero-placement Pi clash shows master switch Off');
    assert.equal(m1.className.includes('switch-partial'), false, 'zero-placement Pi clash is unstriped');
    assert.equal(switchPartial(v1, sw1, 'audit-kit'), false);
    assert.match(switchWords(v1, sw1, 'audit-kit'), /^audit-kit: off\. /);
    assert.ok(findById(p1, 'ptake-0-audit-kit-pi-cli-skill-audit-check'), 'clash resolution button stays available');
    m1.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(turnCalls.at(-1)?.[2], 'on', 'clicking Off master switch asks for On');

    // 2. Unknown whole state with On record -> Off/unstriped.
    setup(tools);
    const unknownEntry: MarketplaceView = {
      ...clashEntry,
      states: { 'audit-kit': { 'claude-cli': { state: 'not-known', reason: 'Files missing.' } } },
      items: undefined,
    };
    const b2 = baseView(tools, unknownEntry);
    const sw2 = withSwitches(b2, unknownEntry, { on: true, except: [] });
    const v2 = { ...b2, marketplaces: [sw2] };
    const m2 = findById(renderPage(v2, sw2), 'pswitch-page-0-audit-kit')!;
    assert.deepEqual([m2.attrs['aria-checked'], m2.className.includes('switch-partial'), switchPartial(v2, sw2, 'audit-kit')], ['false', false, false]);

    // 3. Items all excluded by Pi settings vs one real item beside exclusions.
    setup(tools);
    const allExcluded: MarketplaceView = { ...clashEntry, items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 2 }, keptOut: { 'pi-cli': 2 }, of: { 'pi-cli': 2 } } } };
    const b3 = baseView(tools, allExcluded);
    const sw3 = withSwitches(b3, allExcluded, { on: true, except: ['claude-cli'] });
    const v3 = { ...b3, marketplaces: [sw3] };
    assert.equal(findById(renderPage(v3, sw3), 'pswitch-page-0-audit-kit')!.attrs['aria-checked'], 'false', 'all items kept out by tool settings -> Off');

    const oneReal: MarketplaceView = { ...clashEntry, items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 2 }, keptOut: { 'pi-cli': 1 }, of: { 'pi-cli': 2 } } } };
    const b3b = baseView(tools, oneReal);
    const sw3b = withSwitches(b3b, oneReal, { on: true, except: ['claude-cli'] });
    const v3b = { ...b3b, marketplaces: [sw3b] };
    assert.equal(findById(renderPage(v3b, sw3b), 'pswitch-page-0-audit-kit')!.attrs['aria-checked'], 'true', 'one real item beside exclusion -> On');

    // 4. Unmanaged placement (Codex installed, Codex not in view.tools) -> Off.
    setup(tools);
    const unmanaged: MarketplaceView = { ...clashEntry, states: { 'audit-kit': { 'codex-cli': { state: 'installed', path: '/tmp/x' } } }, items: undefined };
    const b4 = baseView(tools, unmanaged);
    const sw4 = withSwitches(b4, unmanaged, { on: true, except: [] });
    const v4 = { ...b4, marketplaces: [sw4] };
    assert.equal(findById(renderPage(v4, sw4), 'pswitch-page-0-audit-kit')!.attrs['aria-checked'], 'false', 'unmanaged placement does not turn master switch On');

    // 5. On record with ONLY a kept-off whole install -> On + striped.
    setup(tools);
    const keptOffWhole: MarketplaceView = { ...clashEntry, states: { 'audit-kit': { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true } } }, items: undefined };
    const b5 = baseView(tools, keptOffWhole);
    const sw5 = withSwitches(b5, keptOffWhole, { on: true, except: ['pi-cli'] });
    const v5 = { ...b5, marketplaces: [sw5] };
    const m5 = findById(renderPage(v5, sw5), 'pswitch-page-0-audit-kit')!;
    assert.deepEqual([m5.attrs['aria-checked'], m5.className.includes('switch-partial'), switchPartial(v5, sw5, 'audit-kit')], ['true', true, true]);

    // 6. Put-only Off record with a placed item -> Off.
    setup(tools);
    const putOnlyOff: MarketplaceView = { ...clashEntry, items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } } };
    const b6 = baseView(tools, putOnlyOff);
    const sw6 = withSwitches(b6, putOnlyOff, { on: false, except: ['claude-cli', 'pi-cli'] });
    const v6 = { ...b6, marketplaces: [sw6] };
    assert.equal(findById(renderPage(v6, sw6), 'pswitch-page-0-audit-kit')!.attrs['aria-checked'], 'false', 'Put-only Off record stays Off');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin;
    delete api.plugins;
    delete api.look;
  }
});

test('Plugin page clarifies Your tools scope, Skills (?) installed/kept-off state, Agents (?) across zero columns and routes, singular Its item is on., labelled Library copy mark, and item-tool Off boxDoes', async () => {
  const { boxDoes } = await import('../src/pluginparts.ts');
  const { itemsOnWords } = await import('../src/pluginstatus.ts');
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(allTools);
  const fromPlugin = { link: 'plugin:audit-kit@team', label: 'plugin audit-kit', removed: false };
  state.home = {
    ...baseHome(allTools),
    readId: 7,
    skills: {
      tools: allTools,
      items: [{ key: 'audit-check', name: 'audit-check', copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
      notices: [],
      library: { 'audit-check': { key: 'audit-check', name: 'audit-check', hash: 'h1', on: true, except: ['opencode-cli', 'antigravity-cli'], applied: { 'pi-cli': 'h1' }, own: {}, source: 'p-1', versions: [{ hash: 'h1', at: '2026-12-01T00:00:00Z' }] } },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', off: true }, 'copilot-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } } },
    items: {
      'audit-kit': {
        onNames: { 'pi-cli': [{ name: 'audit-check' }] },
        lines: [{ kind: 'skill', key: 'audit-check', name: 'audit-check', state: 'linked', on: true, except: ['opencode-cli', 'antigravity-cli'] }],
        on: { 'pi-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
      },
    },
  };
  market.details.set('/markets/team\u0000audit-kit', {
    reading: false,
    value: {
      skills: [{ name: 'audit-check', description: 'Checks.', text: '# Check', path: 'skills/audit-check' }],
      commands: [],
      agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/reviewer.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [
        { kind: 'skill', path: 'skills/audit-check', key: 'audit-check', name: 'audit-check' },
        { kind: 'agent', path: 'agents/reviewer.md', key: 'reviewer', name: 'reviewer' },
      ],
    } as unknown as PluginDetail,
  });
  const base = baseView(allTools, entry);
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [switched] };
  const page = renderPage(view, switched);
  market.opened.add('/markets/team\u0000audit-kit\u0000skills\u0000skills/audit-check');
  const linkedOpen = renderPage(view, switched);
  assert.deepEqual(findAll(findById(linkedOpen, 'pfile-copy-0-skills-audit-check')!, el => el.tag === 'option').map(textOf),
    ['Plugin copy', 'Library copy'], 'opened linked skill exposes Plugin copy / Library copy selector in sticky header');
  market.opened.delete('/markets/team\u0000audit-kit\u0000skills\u0000skills/audit-check');

  // 1. The key (the head's (?)) first clarifies whole-plugin tools vs item tools.
  const toolsCard = cardLines(page, 'plugin-grid-info')[0] ?? '';
  assert.match(toolsCard, /Claude Code, Copilot CLI, and Codex.*whole plugin/i);
  assert.match(toolsCard, /Pi, OpenCode, and Antigravity.*items/i);

  // 2. Skills (1) and Agents (1) share one .plugin-grid with all 6 tool columns, drawing dash cells for off/absent/unsupported tools and dynamic Items (?).
  const grid = findNode(page, n => n.className.split(/\s+/).includes('plugin-grid'))!;
  assert.deepEqual(findAll(findNode(grid, n => n.className.split(/\s+/).includes('plugin-grid-head'))!, n => n.className.split(/\s+/).includes('skill-switch-head')).map(n => n.attrs.title),
    ['Claude Code', 'Copilot CLI', 'Codex', 'Pi', 'OpenCode', 'Antigravity']);
  const skillsGrp = findAll(grid, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Skills (1)')!;
  const claudeSkillCell = findNode(skillsGrp, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'claude-cli')!;
  assert.equal(faceOf(claudeSkillCell), 'Off');
  assert.equal(claudeSkillCell.attrs['data-cell'], 'plugin-off');
  assert.equal(claudeSkillCell.attrs['data-tool-label'], 'Claude Code');
  assert.match(cellCard(claudeSkillCell), /audit-kit is off in Claude Code/i);
  const gridCard = textOf(findById(page, 'plugin-grid-info-card'));
  assert.match(gridCard, /following audit-kit’s updates/);
  assert.match(gridCard, /On or Off beside the plugin mark: on or off with the plugin in that tool\./);
  assert.match(gridCard, /–: hover or focus a dash for details\./);
  assert.equal(findById(page, 'plugin-skills-info-card'), undefined);
  assert.equal(findById(page, 'plugin-agents-info-card'), undefined);

  // 3. Agents (1): quiet Off (Claude off), live standalone switches (Copilot/Codex uninstalled, Pi/OpenCode), dash not-supported (Antigravity).
  const agentsGrp = findAll(grid, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (1)')!;
  const agentCell = (tool: HarnessId) => findNode(agentsGrp, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  assert.equal(faceOf(agentCell('claude-cli')), 'Off');
  assert.equal(agentCell('claude-cli').attrs['data-cell'], 'plugin-off');
  assert.equal(agentCell('claude-cli').attrs['data-tool-label'], 'Claude Code');
  assert.match(cellCard(agentCell('claude-cli')), /audit-kit is off in Claude Code/i);
  assert.ok(findById(agentsGrp, 'pitem-0-audit-kit-copilot-cli-agent-reviewer'), 'uninstalled Copilot CLI offers standalone agent switch');
  assert.ok(findById(agentsGrp, 'pitem-0-audit-kit-codex-cli-agent-reviewer'), 'uninstalled Codex retains standalone agent switch');
  assert.equal(faceOf(agentCell('antigravity-cli')), '–');
  assert.equal(agentCell('antigravity-cli').attrs['data-cell'], 'not-supported');
  assert.equal(agentCell('antigravity-cli').attrs['data-tool-label'], 'Antigravity');
  assert.match(cellCard(agentCell('antigravity-cli')), /Antigravity takes no agents/i);

  // 4. Installed native-only home with positive installed-copy evidence shows On (Claude/Copilot) and Ignored (Codex) cells in Individual agents, keeping Agents (?).
  const nativeOnly: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  setup(nativeOnly);
  state.home = {
    ...baseHome(nativeOnly),
    pluginItems: [
      { tool: 'claude-cli', plugin: 'audit-kit', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'audit-check', path: 'skills/audit-check', description: '' }, { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' }] },
      { tool: 'copilot-cli', plugin: 'audit-kit', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'audit-check', path: 'skills/audit-check', description: '' }, { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' }] },
      { tool: 'codex-cli', plugin: 'audit-kit', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'audit-check', path: 'skills/audit-check', description: '' }] },
    ],
  } as unknown as typeof state.home;
  const nativeInstalledEntry: MarketplaceView = {
    ...entry,
    states: {
      'audit-kit': {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g' },
        'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x' },
      },
    },
    items: undefined,
  };
  market.details.set('/markets/team\u0000audit-kit', {
    reading: false,
    value: {
      skills: [{ name: 'audit-check', description: 'Checks.', text: '# Check', path: 'skills/audit-check' }],
      commands: [],
      agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/reviewer.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/audit-check', key: 'audit-check', name: 'audit-check' }, { kind: 'agent', path: 'agents/reviewer.md', key: 'reviewer', name: 'reviewer' }],
    } as unknown as PluginDetail,
  });
  const nb = baseView(nativeOnly, nativeInstalledEntry);
  const nsw = withSwitches(nb, nativeInstalledEntry, { on: true, except: [] });
  const npage = renderPage({ ...nb, marketplaces: [nsw] }, nsw);
  const nAgentsGrp = findAll(npage, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (1)')!;
  const nAgentCell = (tool: HarnessId) => findNode(nAgentsGrp, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  assert.equal(findById(nAgentsGrp, 'ppart-0-audit-kit-agent-reviewer-claude-cli')?.attrs['aria-checked'], 'true', 'installed Claude Code agent renders live part switch');
  assert.equal(faceOf(nAgentCell('copilot-cli')), 'On');
  assert.equal(nAgentCell('copilot-cli').attrs['data-cell'], 'with-plugin');
  const nCodexCell = nAgentCell('codex-cli');
  assert.equal(faceOf(nCodexCell), '–');
  assert.equal(nCodexCell.attrs['data-cell'], 'ignored');
  assert.equal(nCodexCell.attrs['data-tool-label'], 'Codex');
  assert.match(cellCard(nCodexCell), /Codex ignores a plugin’s agents/i);
  const nativeGridCard = textOf(findById(npage, 'plugin-grid-info-card'));
  assert.match(nativeGridCard, /On or Off beside the plugin mark: on or off with the plugin in that tool\./);
  assert.doesNotMatch(nativeGridCard, /unplaced item/, 'installed-only native view does not claim unplaced placement switches');

  // 4b. Open skill & agent previews include always-visible sticky title + × closeButton (with disjoint pfile-preview-/pfile-close- IDs) and [📄] document mark inside pfile-* trigger.
  market.opened.add('/markets/team\u0000audit-kit\u0000skills\u0000skills/audit-check');
  market.opened.add('/markets/team\u0000audit-kit\u0000agents\u0000agents/reviewer.md');
  const openSkillPage = renderPage({ ...nb, marketplaces: [nsw] }, nsw);
  const skillToggle = findById(openSkillPage, 'pfile-0-skills-audit-check')!;
  assert.equal(skillToggle.attrs['aria-controls'], 'pfile-preview-0-skills-audit-check');
  assert.ok(findNode(skillToggle, n => n.className.split(/\s+/).includes('plugin-file-mark')), 'skill disclosure carries presentation-only [📄] mark');
  assert.equal(findNode(skillToggle, n => n.className.split(/\s+/).includes('row-file-btn')), undefined, 'offered mark does not reuse Library .row-file-btn selector');
  const stickyTitles = findAll(openSkillPage, n => n.className.split(/\s+/).includes('plugin-file-sticky'));
  assert.equal(stickyTitles.length, 2, 'both skill and agent open previews render sticky title');
  assert.equal(textOf(findNode(stickyTitles[0]!, n => n.className.split(/\s+/).includes('plugin-file-sticky-title'))!), 'audit-check: SKILL.md');
  assert.equal(findById(stickyTitles[0]!, 'pfile-close-0-skills-audit-check')?.attrs['aria-label'], 'Close audit-check file');
  assert.equal(findById(stickyTitles[0]!, 'pfile-copy-0-skills-audit-check'), undefined, 'unlinked native skill omits copy selector');
  assert.equal(textOf(findNode(stickyTitles[1]!, n => n.className.split(/\s+/).includes('plugin-file-sticky-title'))!), 'reviewer: Agent file');
  assert.equal(findById(stickyTitles[1]!, 'pfile-close-0-agents-reviewer-md')?.attrs['aria-label'], 'Close reviewer file');
  market.opened.delete('/markets/team\u0000audit-kit\u0000skills\u0000skills/audit-check');
  market.opened.delete('/markets/team\u0000audit-kit\u0000agents\u0000agents/reviewer.md');
  const cssW14 = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(cssW14, /\.plugin-file-sticky-controls\s*>\s*\.plugin-part-link\s*\{[^}]*white-space:\s*nowrap/, 'Open in the Library stays on one line');
  assert.match(cssW14, /\.plugin-page\s+\.plugin-file-sticky\s*\{[^}]*display:\s*flex[^}]*position:\s*sticky/, 'sticky preview title with close is visible at all heights');
  assert.match(cssW14, /\.plugin-parts\s+li\.open:not\(\.plugin-file-doc\)\s+\.plugin-part-what/, 'detail skill/agent preview keeps row description clamped so sticky bar stays in view');
  const shortMedia = cssW14.slice(cssW14.indexOf('@media (max-height: 600px)'));
  assert.doesNotMatch(shortMedia.slice(0, 600), /\.plugin-file-sticky/, 'sticky preview title is no longer restricted to max-height: 600px');

  // 5. Singular 1-of-1 count ("Its item is on", no trailing period) while keeping 1-of-2 and tooltip location suffix + keep-out wording.
  const piFact = factOf(page, 'pi-cli')!;
  assert.deepEqual([textOf(piFact), piFact.attrs.title], ['1 of 1', '1 of 1 on: audit-check'], 'counted under Pi’s box, named on its hover');
  assert.equal(itemsOnWords(switched, 'audit-kit', 'pi-cli', ' there'), 'Its item is on there');
  const twoItemsEntry: MarketplaceView = { ...switched, items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 2 }, keptOut: { 'pi-cli': 1 }, of: { 'pi-cli': 2 } } } };
  assert.equal(itemsOnWords(twoItemsEntry, 'audit-kit', 'pi-cli'), '1 of its 2 items is on (Pi’s own settings keep 1 out)');

  // 6. Unified row has no separate .row-file-btn (Library copy lives inside the single [📄] reader).
  const skillRow = findNode(page, el => el.attrs['data-key'] === 'skill:audit-check')!;
  assert.equal(findNode(skillRow, el => el.className.split(/\s+/).includes('row-file-btn')), undefined);

  // 7. boxDoes on unticked item-tool cell of an Off plugin uses honest placement wording, retaining alone condition.
  const offEntry: MarketplaceView = { ...entry, states: { 'audit-kit': {} }, items: undefined };
  const ob = baseView(allTools, offEntry);
  const osw = withSwitches(ob, offEntry);
  assert.equal(boxDoes({ ...ob, marketplaces: [osw] }, osw, 'audit-kit', 'pi-cli', 'absent', false), 'Click to put audit-kit’s items in Pi alone. Undo takes them out again.');
  const offElsewhere: MarketplaceView = { ...entry, states: { 'audit-kit': { 'claude-cli': { state: 'installed', path: '/tmp/c' } } }, items: undefined };
  const ob2 = baseView(allTools, offElsewhere);
  const osw2 = withSwitches(ob2, offElsewhere, { on: false, except: [] });
  assert.equal(boxDoes({ ...ob2, marketplaces: [osw2] }, osw2, 'audit-kit', 'pi-cli', 'absent', false), 'Click to put audit-kit’s items in Pi. Undo takes them out again.');
});

test('W15 Plugin page truthful static states (MCP 6-column, unread/held/not-known guards, absent no-standalone-route, off Codex agent Ignored), section jumps, and preview × close focus return', () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(allTools);
  const textHook = { declaredIn: '/m/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo start' } };
  const extraTextHook = { declaredIn: '/m/hooks.json', event: 'UserPromptSubmit', at: 1, launch: { shell: 'echo prompt' } };
  const otherHook = { declaredIn: '/m/hooks.json', event: 'PreToolUse', at: 0, launch: { shell: 'echo pre' } };
  const detail: PluginDetail = {
    skills: [
      { name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' },
      { name: 'changelog-check', description: 'Checks.', text: '# Checks', path: 'skills/changelog-check' },
    ],
    commands: [{ name: 'cut-release', description: 'Cuts.', text: '# Cut', path: 'commands/cut-release.md' }],
    agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review', path: 'agents/release-reviewer.md' }],
    instructions: [{ name: 'AGENTS.md', description: 'Guide.', text: '# Guide', path: 'AGENTS.md' }],
    onlyInstructions: false,
    hooks: [textHook, extraTextHook, otherHook],
    hooksByTool: { 'claude-cli': [textHook, extraTextHook, otherHook], 'codex-cli': [textHook, extraTextHook, otherHook] },
    mcpServers: [{ name: 'tracker', runs: 'https://tracker.example/mcp', transport: 'http', entry: '{"url":"https://tracker.example/mcp"}' }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
      { kind: 'mcp', path: 'mcp/tracker', key: 'tracker', name: 'tracker' },
    ],
  };
  market.details.set('/markets/team\u0000rel', { reading: false, value: detail });

  // 1. Mixed whole-plugin states across Skills, Agents, and 6-column MCP (Claude On with positive installed-copy evidence, Copilot Off, Codex absent) + section jumps.
  state.home = {
    ...baseHome(allTools),
    pluginItems: [
      {
        tool: 'claude-cli', plugin: 'rel', marketName: 'team', listed: true,
        items: [
          { kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' },
          { kind: 'skill', name: 'changelog-check', path: 'skills/changelog-check', description: '' },
          { kind: 'agent', name: 'release-reviewer', keyName: 'release-reviewer', description: '' },
          { kind: 'mcp', name: 'tracker', description: '' },
        ],
      },
    ],
  } as unknown as typeof state.home;
  const entry1: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' }],
    states: {
      rel: {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', off: true, skills: ['release-notes', 'changelog-check'] },
        'codex-cli': { state: 'not-installed' },
      },
    },
  };
  const b1 = baseView(allTools, entry1);
  const sw1 = withSwitches(b1, entry1, { on: true, except: ['copilot-cli', 'codex-cli'] });
  const p1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
  const mcpGrp = findAll(p1, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')).startsWith('MCP servers'))!;
  const mcpCell = (tool: HarnessId) => findNode(mcpGrp, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  assert.equal(findById(mcpGrp, 'ppart-0-rel-mcp-tracker-claude-cli')?.attrs['aria-checked'], 'true', 'installed Claude Code MCP renders live part switch');
  assert.deepEqual([faceOf(mcpCell('copilot-cli')), mcpCell('copilot-cli').attrs['data-cell']], ['Off', 'plugin-off']);
  assert.equal(findById(mcpGrp, 'pitem-0-rel-codex-cli-mcp-tracker')?.attrs['aria-checked'], 'false', 'uninstalled offered Codex MCP renders live put-only switch');
  assert.equal(findById(mcpGrp, 'pitem-0-rel-claude-cli-mcp-tracker'), undefined, 'installed Claude Code uses ppart-*, never standalone pitem-*');
  assert.ok(findById(mcpGrp, 'pitem-0-rel-pi-cli-mcp-tracker'), 'Pi keeps MCP item switch');
  // Section jump strip matches rendered groups in page order (Skills · Agents · MCP servers · Commands · Instructions · Hooks) and focuses target h4.
  const jumpNav = findNode(p1, n => n.className.split(/\s+/).includes('plugin-jumps'))!;
  const jumpBtns = findAll(jumpNav, n => n.tag === 'button');
  assert.deepEqual(jumpBtns.map(b => [b.attrs.id, textOf(b)]), [
    ['pjump-plugin-sec-skills', 'Skills'],
    ['pjump-plugin-sec-agents', 'Agents'],
    ['pjump-plugin-sec-mcp', 'MCP servers'],
    ['pjump-plugin-sec-commands', 'Commands'],
    ['pjump-plugin-sec-instructions', 'Instructions'],
    ['pjump-plugin-sec-hooks', 'Hooks'],
  ]);
  const mcpHeading = findById(p1, 'plugin-sec-mcp')!;
  assert.equal(mcpHeading.attrs.tabindex, '-1');
  findById(p1, 'pjump-plugin-sec-mcp')!.click();
  assert.ok(mcpHeading.focused > 0, 'jump button moves focus to target section heading');

  // 2. Installed-but-off Codex agent stays ignored dash (never plugin-off); explicit held and not-known reasons are preserved first.
  const entry2: MarketplaceView = {
    ...entry1,
    states: {
      rel: {
        'claude-cli': { state: 'held', reason: 'Claude Code has a different marketplace named “team”.' },
        'copilot-cli': { state: 'not-known', reason: 'Copilot CLI lists it, but its files are not where it records them.' },
        'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x', off: true, skills: ['release-notes', 'changelog-check'] },
      },
    },
  };
  const b2 = baseView(allTools, entry2);
  const sw2 = withSwitches(b2, entry2, { on: true, except: [] });
  const p2 = renderPage({ ...b2, marketplaces: [sw2] }, sw2);
  const ag2 = findAll(p2, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (1)')!;
  const ag2Cell = (tool: HarnessId) => findNode(ag2, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  assert.deepEqual([faceOf(ag2Cell('claude-cli')), ag2Cell('claude-cli').attrs['data-cell'], cellCard(ag2Cell('claude-cli'))],
    ['–', 'held', 'Claude Code has a different marketplace named “team”.']);
  assert.deepEqual([faceOf(ag2Cell('copilot-cli')), ag2Cell('copilot-cli').attrs['data-cell'], cellCard(ag2Cell('copilot-cli'))],
    ['–', 'not-known', 'Copilot CLI lists it, but its files are not where it records them.']);
  assert.deepEqual([faceOf(ag2Cell('codex-cli')), ag2Cell('codex-cli').attrs['data-cell']], ['–', 'ignored']);

  // 3. Unread record guards: installed Claude with unreadable settings (pluginRecordsUnread / ownSettings: 'unknown', while owed.has === 'whole'), unread installed+off Copilot (e.g. unreadable config.json with live off folder), and unread/unrecorded Codex NEVER claim On, Off, or not-installed.
  state.home = { ...baseHome(allTools), pluginRecordsUnread: ['claude-cli', 'copilot-cli'] } as unknown as typeof state.home;
  const entry3: MarketplaceView = {
    ...entry1,
    states: {
      rel: {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', ownSettings: 'unknown' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', off: true, skills: ['release-notes', 'changelog-check'] },
        // codex-cli intentionally omitted so stateOf supplies default absence!
      },
    },
  };
  const b3 = baseView(allTools, entry3);
  const sw3 = withSwitches(b3, entry3, { on: true, except: [] });
  sw3.switches!.rel!.tools['codex-cli'] = { wanted: false, has: 'unknown', takes: true };
  assert.equal(sw3.switches!.rel!.tools['claude-cli']!.has, 'whole', 'reproduces owed.has === whole with unreadable Claude settings');
  const p3 = renderPage({ ...b3, marketplaces: [sw3] }, sw3);
  const mcp3 = findAll(p3, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')).startsWith('MCP servers'))!;
  const ag3 = findAll(p3, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (1)')!;
  const mcp3Cell = (tool: HarnessId) => findNode(mcp3, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  const ag3Cell = (tool: HarnessId) => findNode(ag3, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  assert.equal(faceOf(mcp3Cell('claude-cli')), '–', 'unreadable Claude settings never claims On');
  assert.deepEqual([faceOf(mcp3Cell('copilot-cli')), mcp3Cell('copilot-cli').attrs['data-cell']], ['–', 'not-known'], 'unread installed+off Copilot never claims plugin-off on MCP');
  assert.deepEqual([faceOf(ag3Cell('copilot-cli')), ag3Cell('copilot-cli').attrs['data-cell']], ['–', 'not-known'], 'unread installed+off Copilot never claims plugin-off on Agents');
  assert.deepEqual([faceOf(mcp3Cell('codex-cli')), mcp3Cell('codex-cli').attrs['data-cell']], ['–', 'not-known'], 'unread Codex switch record never offers placement or claims not-installed');
  // Unoffered static fallback with omitted unrecorded state also never claims not-installed.
  market.details.set('/markets/team\u0000rel', { reading: false, value: { ...detail, offered: false, offeredItems: undefined } });
  const sw3Static = withSwitches(b3, entry3, { on: true, except: [] });
  const p3Static = renderPage({ ...b3, marketplaces: [sw3Static] }, sw3Static);
  const mcp3Static = findAll(p3Static, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')).startsWith('MCP servers'))!;
  const codexStatic = findNode(mcp3Static, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'codex-cli')!;
  assert.deepEqual([faceOf(codexStatic), codexStatic.attrs['data-cell']], ['–', 'not-known'], 'omitted unrecorded state never claims not-installed on static fallback');
  market.details.set('/markets/team\u0000rel', { reading: false, value: detail });
  // Unread absent Copilot also never claims not-installed.
  const entry3b: MarketplaceView = { ...entry1, states: { rel: { 'copilot-cli': { state: 'not-installed' } } } };
  const b3b = baseView(allTools, entry3b);
  const sw3b = withSwitches(b3b, entry3b);
  const p3b = renderPage({ ...b3b, marketplaces: [sw3b] }, sw3b);
  const mcp3b = findAll(p3b, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')).startsWith('MCP servers'))!;
  assert.deepEqual([faceOf(findNode(mcp3b, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'copilot-cli')!),
    findNode(mcp3b, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'copilot-cli')!.attrs['data-cell']],
    ['–', 'not-known'], 'unreadable absent Copilot never claims not-installed');
  state.home = baseHome(allTools) as unknown as typeof state.home;

  // 3b. Positive installed-copy evidence: items present in installed v1 copy draw live switches or On, while v2-only items absent from installed v1 copy draw dash not-in-copy (never On); installed-but-off Copilot stays quiet Off.
  state.home = {
    ...baseHome(allTools),
    pluginItems: [
      {
        tool: 'claude-cli', plugin: 'rel', marketName: 'team', listed: true,
        items: [
          { kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' },
          { kind: 'agent', name: 'release-reviewer', keyName: 'release-reviewer', description: '' },
        ],
      },
    ],
  } as unknown as typeof state.home;
  const v2Detail: PluginDetail = {
    ...detail,
    agents: [
      { name: 'release-reviewer', description: 'Reviews.', text: '# Review', path: 'agents/release-reviewer.md' },
      { name: 'v2-agent', description: 'New in v2.', text: '# V2', path: 'agents/v2-agent.md' },
    ],
    offeredItems: [
      ...detail.offeredItems!,
      { kind: 'agent', path: 'agents/v2-agent.md', key: 'v2-agent', name: 'v2-agent' },
    ],
    installed: {
      'claude-cli': { version: '1.0.0', skills: [detail.skills[0]!], commands: [], agents: [detail.agents[0]!], instructions: [] },
      'copilot-cli': { version: '1.0.0', skills: [detail.skills[0]!], commands: [], agents: [detail.agents[0]!], instructions: [] },
    },
  };
  market.details.set('/markets/team\u0000rel', { reading: false, value: v2Detail });
  const pv2 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
  const skv2 = findAll(pv2, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Skills (2)')!;
  const agv2 = findAll(pv2, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (2)')!;
  const rowCell = (grp: FakeNode, key: string, tool: HarnessId) => {
    const li = findNode(grp, n => n.tag === 'li' && n.attrs['data-key'] === key)!;
    return findNode(li, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === tool)!;
  };
  // Held in installed v1 copy -> On on Claude skill, live part switch on Claude agent, quiet Off on Copilot off copy.
  assert.equal(faceOf(rowCell(skv2, 'skill:release-notes', 'claude-cli')), 'On');
  assert.match(cellCard(rowCell(skv2, 'skill:release-notes', 'claude-cli')), /On in Claude Code with rel\. No switch for a single skill here; its box above turns rel off\./);
  assert.equal(findById(agv2, 'ppart-0-rel-agent-release-reviewer-claude-cli')?.attrs['aria-checked'], 'true', 'installed Claude Code agent draws live part switch');
  assert.deepEqual([faceOf(rowCell(agv2, 'agent:release-reviewer', 'copilot-cli')), rowCell(agv2, 'agent:release-reviewer', 'copilot-cli').attrs['data-cell']], ['Off', 'plugin-off']);
  // Absent from installed v1 copy (v2-only skill/agent) -> truthful dash not-in-copy in Claude Code, while off Copilot stays quiet Off.
  assert.deepEqual([faceOf(rowCell(skv2, 'skill:changelog-check', 'claude-cli')), rowCell(skv2, 'skill:changelog-check', 'claude-cli').attrs['data-cell']], ['–', 'not-in-copy']);
  assert.equal(cellCard(rowCell(skv2, 'skill:changelog-check', 'claude-cli')), 'The copy Claude Code has installed has no skill named “changelog-check”.');
  assert.deepEqual([faceOf(rowCell(agv2, 'agent:v2-agent', 'claude-cli')), rowCell(agv2, 'agent:v2-agent', 'claude-cli').attrs['data-cell']], ['–', 'not-in-copy']);
  assert.equal(cellCard(rowCell(agv2, 'agent:v2-agent', 'claude-cli')), 'The copy Claude Code has installed has no agent named “v2-agent”.');
  assert.deepEqual([faceOf(rowCell(agv2, 'agent:v2-agent', 'copilot-cli')), rowCell(agv2, 'agent:v2-agent', 'copilot-cli').attrs['data-cell']], ['Off', 'plugin-off']);
  assert.match(cellCard(rowCell(agv2, 'agent:v2-agent', 'copilot-cli')), /rel is off in Copilot CLI\. Its box above turns the plugin on\./);
  state.home = baseHome(allTools) as unknown as typeof state.home;

  // 4. Absent native skill and Codex agent with NO standalone route (offered: false) show dash not-installed when recorded absent + known read; missing groups omitted and Hooks falls back to Other hooks when text hooks are absent.
  const otherOnlyDetail: PluginDetail = {
    ...detail,
    commands: [], instructions: [], mcpServers: [], offered: false, offeredItems: undefined,
    hooks: [otherHook], hooksByTool: {},
  };
  market.details.set('/markets/team\u0000rel', { reading: false, value: otherOnlyDetail });
  const entry4: MarketplaceView = {
    ...entry1,
    states: { rel: { 'claude-cli': { state: 'not-installed' }, 'copilot-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } } },
  };
  const b4 = baseView(allTools, entry4);
  const sw4 = withSwitches(b4, entry4);
  const p4 = renderPage({ ...b4, marketplaces: [sw4] }, sw4);
  const sk4 = findAll(p4, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Skills (2)')!;
  const ag4 = findAll(p4, n => n.className.split(/\s+/).includes('plugin-group')).find(g => textOf(findNode(g, n => n.tag === 'h4')) === 'Agents (1)')!;
  assert.deepEqual([faceOf(findNode(sk4, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'claude-cli')!),
    findNode(sk4, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'claude-cli')!.attrs['data-cell']], ['–', 'not-installed']);
  assert.deepEqual([faceOf(findNode(ag4, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'codex-cli')!),
    findNode(ag4, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'codex-cli')!.attrs['data-cell']], ['–', 'not-installed']);
  const jumps4 = findAll(findNode(p4, n => n.className.split(/\s+/).includes('plugin-jumps'))!, n => n.tag === 'button');
  assert.deepEqual(jumps4.map(b => [b.attrs.id, textOf(b)]), [
    ['pjump-plugin-sec-skills', 'Skills'],
    ['pjump-plugin-sec-agents', 'Agents'],
    ['pjump-plugin-sec-other-hooks', 'Hooks'],
  ], 'missing groups omitted and Hooks jumps to Other hooks when text hooks are absent');

  // 5. Unavailable detail renders no jump strip; sibling skills named notes / notes-preview / notes-close keep disjoint preview & close IDs with exact focus return.
  market.details.set('/markets/team\u0000rel', { reading: false, value: null });
  const pNull = renderPage({ ...b4, marketplaces: [sw4] }, sw4);
  assert.equal(findNode(pNull, n => n.className.split(/\s+/).includes('plugin-jumps')), undefined, 'unavailable detail renders no jump strip');

  const siblingDetail: PluginDetail = {
    ...detail,
    skills: [
      { name: 'notes', description: 'Base notes.', text: '# Notes', path: 'skills/notes' },
      { name: 'notes-preview', description: 'Preview notes.', text: '# Notes preview', path: 'skills/notes-preview' },
      { name: 'notes-close', description: 'Close notes.', text: '# Notes close', path: 'skills/notes-close' },
    ],
    offeredItems: [
      { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' },
      { kind: 'skill', path: 'skills/notes-preview', key: 'notes-preview', name: 'notes-preview' },
      { kind: 'skill', path: 'skills/notes-close', key: 'notes-close', name: 'notes-close' },
    ],
  };
  market.details.set('/markets/team\u0000rel', { reading: false, value: siblingDetail });
  const redraw = () => renderPage({ ...b1, marketplaces: [sw1] }, sw1);
  setRenderer(redraw);
  try {
    let p = redraw();
    for (const slug of ['notes', 'notes-preview', 'notes-close']) {
      findById(p, `pfile-0-skills-${slug}`)!.click();
      p = renderedRoot!;
    }
    const allIds = findAll(p, n => typeof n.attrs.id === 'string').map(n => n.attrs.id);
    assert.equal(allIds.length, new Set(allIds).size, 'no duplicate DOM ids across notes / notes-preview / notes-close previews');
    for (const slug of ['notes', 'notes-preview', 'notes-close']) {
      assert.equal(findById(p, `pfile-0-skills-${slug}`)?.attrs['aria-controls'], `pfile-preview-0-skills-${slug}`);
      assert.ok(findById(p, `pfile-preview-0-skills-${slug}`), `preview container uses disjoint prefix for ${slug}`);
      assert.ok(findById(p, `pfile-close-0-skills-${slug}`), `close button uses disjoint prefix for ${slug}`);
    }
    for (const slug of ['notes-preview', 'notes-close', 'notes']) {
      const closeBtn = findById(p, `pfile-close-0-skills-${slug}`)!;
      closeBtn.onclick!({ stopPropagation() {} });
      p = renderedRoot!;
      assert.equal(findById(p, `pfile-preview-0-skills-${slug}`), undefined, `× close shuts ${slug} preview`);
      assert.equal(findById(p, `pfile-close-0-skills-${slug}`), undefined, `× close removes ${slug} close button`);
      assert.ok(findById(p, `pfile-0-skills-${slug}`)!.focused > 0, `× close returns focus to ${slug} trigger`);
    }
  } finally {
    setRenderer(() => {});
  }
});

test('Plugin page: the plugin’s row anchors its cards, clash button says Replace <Tool>’s copy with the plugin’s, Marketplace version ends the box’s hover where it can be pressed and is in the row’s (i) where it can’t, and instruction/all-in words are shortened', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  const comp = { skills: 2, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'rel', version: '0.5.0', description: 'Release.', folder: 'plugins/rel', components: comp },
      { name: 'notes-only', version: '1.0.0', description: 'Notes.', folder: 'plugins/notes-only', onlyInstructions: true, components: { ...comp, skills: 0 } },
    ],
    states: {
      rel: {
        'claude-cli': { state: 'installed', version: '0.4.1', off: true, path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cp' },
        'codex-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cx' },
      },
      'notes-only': {},
    },
    items: {
      rel: {
        onNames: { 'pi-cli': [{ name: 'alpha' }, { name: 'beta' }], 'opencode-cli': [{ name: 'beta' }] },
        on: { 'pi-cli': 2, 'opencode-cli': 1 },
        of: { 'pi-cli': 2, 'opencode-cli': 2 },
        clashes: [{ tool: 'opencode-cli', kind: 'skill', key: 'alpha', name: 'alpha', clash: 'own' }],
        lines: [
          { kind: 'skill', key: 'alpha', name: 'alpha', state: 'linked', except: ['opencode-cli'] },
          { kind: 'skill', key: 'beta', name: 'beta', state: 'linked', except: [] },
        ],
      },
    },
  };
  const v0 = baseView(tools, entry);
  const sw = withSwitches(v0, entry, { on: true, except: ['claude-cli', 'copilot-cli'] });
  // Give codex-cli an explicit box.line override by making it desktopOnly without CLI while installed (still installed, with box.line).
  const v = { ...v0, desktopOnly: { 'codex-cli': 'Codex desktop' }, clis: { ...v0.clis, 'codex-cli': false }, marketplaces: [sw] } as PluginsView;
  // Seed home library so linkedOn() resolves for alpha clash in OpenCode.
  state.home = {
    ...baseHome(tools),
    skills: {
      tools,
      items: [{ key: 'alpha', name: 'alpha', copies: { 'opencode-cli': { hash: 'h-own', at: 1 } }, paths: {}, cannot: {}, fromSource: { link: 'plugin:rel@team', label: 'rel' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['opencode-cli'], current: [] } }],
      notices: [],
      library: { alpha: { key: 'alpha', name: 'alpha', hash: 'h-plugin', on: true, except: ['opencode-cli'], applied: {}, source: 'plugin-rel', versions: [{ hash: 'h-plugin', at: '2026-01-01T00:00:00Z' }] } },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const detail: PluginDetail = {
    skills: [{ name: 'alpha', description: 'A.', text: '# A', path: 'skills/alpha' }, { name: 'beta', description: 'B.', text: '# B', path: 'skills/beta' }],
    commands: [], agents: [],
    instructions: [{ name: 'GUIDE.md', description: 'Guide.', text: '# Guide', path: 'GUIDE.md' }],
    onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
  };
  market.details.set('/markets/team\u0000rel', { reading: false, value: detail });
  market.details.set('/markets/team\u0000notes-only', { reading: false, value: { ...detail, skills: [], onlyInstructions: true } });

  const page = renderPage(v, sw, 0);

  // The row's cards open clear of the row: it holds data-info-block.
  assert.notEqual(wholeRowOf(page)!.attrs['data-info-block'], undefined, 'the plugin row holds data-info-block');

  // Marketplace has 0.5.0 ends the box's hover for kept-off (Claude) and stays (Copilot), whose boxes can be pressed, and is in the
  // row's (i) for the box.line override (Codex), whose box can't; each once.
  const titleOf = (tool: HarnessId) => findById(page, `pbox-0-rel-${tool}`)!.attrs.title ?? '';
  const lineOf = (name: string) => cardLines(page, 'pwhy-whole-0-rel').find(line => line.startsWith(`${name}: `)) ?? '';
  assert.deepEqual([titleOf('claude-cli'), titleOf('copilot-cli'), lineOf('Codex')].map(words => words.match(/Marketplace has 0\.5\.0/g)?.length), [1, 1, 1]);
  assert.ok(titleOf('claude-cli').endsWith('. Marketplace has 0.5.0.') && !/Off, kept installed/.test(titleOf('claude-cli')), titleOf('claude-cli'));
  assert.ok(titleOf('copilot-cli').endsWith(' Still installed. Marketplace has 0.5.0.'), titleOf('copilot-cli'));
  assert.deepEqual(cardLines(page, 'pwhy-whole-0-rel').map(line => line.split(':')[0]), ['Codex'], 'the (i) holds only the box that can’t be pressed');
  assert.match(lineOf('Codex'), /^Codex: No Codex command-line tool here\. .+ Marketplace has 0\.5\.0\.$/);

  // Own-copy clash button says the replacement, its tool named, with version/Undo hover and the item named to a screen reader.
  const clashBtn = findById(page, 'pclash-0-rel-opencode-cli-skill-alpha')!;
  assert.equal(textOf(clashBtn), 'Replace OpenCode’s copy with the plugin’s');
  assert.equal(clashBtn.attrs.title, 'Replaces OpenCode’s alpha; OpenCode’s copy is kept as a version, and Undo puts it back.');
  assert.equal(clashBtn.attrs['aria-label'], 'Replace OpenCode’s copy with the plugin’s alpha');

  // Instruction files heading reads ", not read by themselves".
  assert.match(textOf(page), /Instruction files \(1\), not read by themselves/);
  assert.doesNotMatch(textOf(page), /read by no tool/);

  // All items on and partial counts: counted under the box, their names on its hover (no Untick tail anywhere in the row).
  assert.deepEqual([textOf(factOf(page, 'pi-cli')), factOf(page, 'pi-cli')!.attrs.title], ['2 of 2', '2 of 2 on: alpha and beta']);
  assert.deepEqual([textOf(factOf(page, 'opencode-cli')), factOf(page, 'opencode-cli')!.attrs.title], ['1 of 2', '1 of 2 on: beta']);
  assert.doesNotMatch(textOf(wholeRowOf(page)), /Untick to turn its items off here/);

  // Instructions-only panel hint shortened to "No tool reads these files by itself.".
  const notesPage = renderPage(v, sw, 1);
  assert.match(textOf(notesPage), /No tool reads these files by itself\./);
  assert.doesNotMatch(textOf(notesPage), /copy the text into your own instructions/);
});

test('Plugin page file rows: a copy the page’s Update brings in line says Update waiting after the name, naming where it writes; an instruction file and a read-only home keep the differs line, with no Update on any row', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli'];
  setup(tools);
  const comp = { skills: 2, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'tracker', version: '2.1.0', description: 'Tracker.', folder: 'plugins/tracker', components: comp }],
    states: {
      tracker: {
        'claude-cli': { state: 'installed', version: '2.0.0', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '2.0.0', path: '/tmp/cp' },
      },
    },
    items: {
      tracker: {
        onNames: {},
        on: { 'pi-cli': 1 },
        of: { 'pi-cli': 2 },
        ready: true,
        lines: [
          { kind: 'skill', key: 'triage', name: 'triage', state: 'linked', except: [] },
          { kind: 'skill', key: 'waiting', name: 'waiting', state: 'update', except: [] },
        ],
      },
    },
  };
  const v0 = baseView(tools, entry);
  const sw = withSwitches(v0, entry, { on: true, except: [] });
  const detail: PluginDetail = {
    skills: [
      { name: 'triage', description: 'Triage issues.', text: '# Mkt', path: 'skills/triage' },
      { name: 'waiting', description: 'Waiting item.', text: '# Mkt W', path: 'skills/waiting' },
    ],
    commands: [], agents: [],
    instructions: [{ name: 'README.md', description: 'Guide.', text: '# Mkt Guide', path: 'README.md' }],
    installed: {
      'copilot-cli': {
        version: '2.0.0',
        skills: [
          { name: 'triage', description: 'Triage issues.', text: '# Old Copilot', path: 'skills/triage' },
          { name: 'waiting', description: 'Waiting item.', text: '# Old W', path: 'skills/waiting' },
        ],
        commands: [], agents: [],
        instructions: [{ name: 'README.md', description: 'Guide.', text: '# Old Guide', path: 'README.md' }],
      },
    },
    onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '2.1.0', offered: true,
  };
  market.details.set('/markets/team\u0000tracker', { reading: false, value: detail });

  // 1. Writable multi-tool update (Claude Code + Copilot CLI + Pi items): Copilot CLI's differing copy is the page's Update's to bring in line, said after the name, not under it.
  const page = renderPage({ ...v0, marketplaces: [sw] }, sw, 0);
  const triageToggle = findById(page, 'pfile-0-skills-triage')!;
  const triageLi = findNode(page, el => el.tag === 'li' && !!findById(el, 'pfile-0-skills-triage'))!;
  const triageWaits = findNode(triageToggle, el => hasClass(el, 'plugin-file-waits'));
  assert.deepEqual([textOf(triageWaits), triageWaits?.attrs.title, triageToggle.attrs['aria-description'], findNode(triageLi, el => hasClass(el, 'plugin-part-differs'))],
    ['Update waiting', 'Copilot CLI (2.0.0) differs from the marketplace’s copy. Update above brings it to 2.1.0 in Copilot CLI.', 'Copilot CLI (2.0.0) differs from the marketplace’s copy. Update above brings it to 2.1.0 in Copilot CLI.', undefined]);
  assert.equal(textOf(findById(page, 'pupdate-0-tracker')), 'Update in Claude Code, Copilot CLI and the Library', 'the page’s one Update names the 2 whole installs and the Library');

  // 2. Row with both differs AND line.state === 'update': one Update waiting says both; no Update on the row.
  const waitingLi = findNode(page, el => el.tag === 'li' && !!findById(el, 'pfile-0-skills-waiting'))!;
  assert.equal(findNode(waitingLi, el => hasClass(el, 'plugin-file-waits'))?.attrs.title,
    'Copilot CLI (2.0.0) differs from the marketplace’s copy. An update is ready for its Library copy. Update above brings it to 2.1.0 in Copilot CLI and the Library.');
  assert.equal(findAll(page, el => el.tag === 'li' && !!findNode(el, child => (child.attrs.id ?? '').startsWith('pupdate-') || (child.attrs.id ?? '').endsWith('-update'))).length, 0, 'no Update on any row');

  // 3. Instructions row with differs keeps its warning: no tool reads it, so no Update brings it in line.
  const instrLi = findNode(page, el => el.tag === 'li' && !!findById(el, 'pfile-0-README-md'))!;
  const instrDiffers = findNode(instrLi, el => el.className.split(/\s+/).includes('plugin-part-differs'))!;
  assert.equal(textOf(instrDiffers), 'Copilot CLI (2.0.0) differs from the marketplace’s copy', 'instructions row still renders differs warning in .plugin-part-differs');
  assert.deepEqual([findNode(instrDiffers, el => el.tag === 'button'), findNode(instrLi, el => hasClass(el, 'plugin-file-waits'))], [undefined, undefined]);

  // 4. Read-only view (canWrite: false) renders differs warning, nothing waiting.
  const roPage = renderPage({ ...v0, canWrite: false, marketplaces: [sw] }, sw, 0);
  const roLi = findNode(roPage, el => el.tag === 'li' && !!findById(el, 'pfile-0-skills-triage'))!;
  const roDiffers = findNode(roLi, el => el.className.split(/\s+/).includes('plugin-part-differs'))!;
  assert.match(textOf(roDiffers), /Copilot CLI \(2\.0\.0\) differs from the marketplace’s copy/);
  assert.deepEqual([findNode(roDiffers, el => el.tag === 'button'), findNode(roLi, el => hasClass(el, 'plugin-file-waits'))], [undefined, undefined], 'read-only view offers nothing');
});

test('Plugin page item switch: toggling a linked item uses "<item>: taken out of / put in <Tool>."', async () => {
  const tools: HarnessId[] = ['pi-cli'];
  setup(tools);
  const comp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit', components: comp }],
    states: { kit: {} },
    items: {
      kit: {
        onNames: {},
        on: { 'pi-cli': 1 },
        of: { 'pi-cli': 1 },
        lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'linked', except: [] }],
      },
    },
  };
  const v0 = baseView(tools, entry);
  const sw = withSwitches(v0, entry, { on: true, except: [] });
  state.home = {
    ...baseHome(tools),
    readId: 1,
    skills: {
      tools,
      items: [{ key: 'draft', name: 'draft', copies: { 'pi-cli': { hash: 'h1', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/draft' }, cannot: {}, fromSource: { link: 'plugin:kit@team', label: 'kit' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] } }],
      notices: [],
      library: { draft: { key: 'draft', name: 'draft', hash: 'h1', on: true, except: [], applied: { 'pi-cli': 'h1' }, source: 'plugin-kit', versions: [{ hash: 'h1', at: '2026-01-01T00:00:00Z' }] } },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const detail: PluginDetail = {
    skills: [{ name: 'draft', description: 'Draft.', text: '# Draft', path: 'skills/draft' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
  };
  market.details.set('/markets/team\u0000kit', { reading: false, value: detail });
  const v = { ...v0, marketplaces: [sw] };
  state.page = 'plugins';
  state.outcome = undefined;
  api.look = async () => state.home;
  api.plugins = async () => v;
  api.applySkills = async () => ({
    results: [{ item: 'draft', harness: 'pi-cli', outcome: 'removed', message: 'Removed.' }],
    writes: 1,
    reloads: [],
    recorded: [{ id: 'ev1', at: '2026-01-01T00:00:00Z', of: 'skills', key: 'draft', name: 'draft', kind: 'on', tool: 'pi-cli', before: { on: true, except: [] }, after: { on: true, except: ['pi-cli'] } }],
  });
  api.refresh = async () => state.home;
  const readOutcome = () => state.outcome;
  try {
    const page = renderPage(v, sw, 0);
    const swBtn = findById(page, 'pitem-0-kit-pi-cli-skill-draft')!;
    swBtn.click();
    for (let i = 0; i < 40 && !readOutcome(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(readOutcome()?.text, 'draft: taken out of Pi.');
  } finally {
    delete api.look; delete api.plugins; delete api.applySkills; delete api.refresh;
  }
});

test('A clash says the replacement on its button and the kept version on its hover, Replace Pi’s copy says "put in" after a clash, and item switch Undo uses History’s sentence', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  const comp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit', components: comp }],
    states: { 'audit-kit': {} },
    items: {
      'audit-kit': {
        onNames: {},
        on: { 'pi-cli': 0, 'opencode-cli': 0 },
        of: { 'pi-cli': 1, 'opencode-cli': 1 },
        lines: [{ kind: 'skill', key: 'audit-check', name: 'audit-check', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli'] }],
        notIn: { 'pi-cli': { reasons: ['Pi has its own audit-check.'], tickHelps: false, nonClash: [] } },
        clashes: [{ tool: 'pi-cli', kind: 'skill', key: 'audit-check', name: 'audit-check', clash: 'own' }],
      },
    },
  };
  const v0 = baseView(tools, entry);
  const sw = withSwitches(v0, entry, { on: true, except: ['claude-cli', 'opencode-cli'] });
  state.home = {
    ...baseHome(tools),
    readId: 1,
    skills: {
      tools,
      items: [{ key: 'audit-check', name: 'audit-check', copies: { 'pi-cli': { hash: 'own-h', at: 1 } }, paths: { 'pi-cli': '/tmp/h/.pi/agent/skills/audit-check' }, cannot: {}, fromSource: { link: 'plugin:audit-kit@team', label: 'audit-kit' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: [] } }],
      notices: [],
      library: { 'audit-check': { key: 'audit-check', name: 'audit-check', hash: 'plug-h', on: true, except: ['pi-cli', 'opencode-cli'], applied: {}, source: 'plugin-audit-kit', versions: [{ hash: 'plug-h', at: '2026-01-01T00:00:00Z' }] } },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const detail: PluginDetail = {
    skills: [{ name: 'audit-check', description: 'Checks PRs.', text: '# Audit', path: 'skills/audit-check' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
  };
  market.details.set('/markets/team\u0000audit-kit', { reading: false, value: detail });
  const v = { ...v0, marketplaces: [sw] };
  const page = renderPage(v, sw, 0);
  assert.deepEqual(cardLines(page, 'pwhy-whole-0-audit-kit'), ['Pi: Has its own audit-check.'], 'the plugin row’s (i) keeps the clash line compact');
  assert.doesNotMatch(textOf(wholeRowOf(page)), /kept as a version/, 'kept-version consequence lives on the button’s hover instead of crowding the plugin row');
  const auditMeta = findNode(findNode(page, el => el.attrs['data-key'] === 'skill:audit-check')!, el => el.className.includes('plugin-part-meta'))!;
  assert.equal(textOf(auditMeta), 'Replace Pi’s copy with the plugin’s', 'the row’s line says the replacement on its button, no sentence beside it');
  const clashBtn = findById(page, 'pclash-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.equal(clashBtn.attrs['aria-description'], 'Replaces Pi’s audit-check; Pi’s copy is kept as a version, and Undo puts it back.');

  // Clicking Replace Pi’s copy with the plugin’s says "audit-check: put in Pi. Pi’s own copy is kept as a version."
  state.page = 'plugins';
  state.outcome = undefined;
  const readOutcome = () => state.outcome;
  let historyEvents: Record<string, unknown>[] = [];
  api.look = async () => state.home;
  api.plugins = async () => v;
  api.history = async () => ({ events: historyEvents, days: 30 });
  api.applySkills = async () => {
    historyEvents = [{
      id: 'ev-clash', at: '2026-01-01T00:00:00Z', of: 'skill', key: 'audit-check', item: 'audit-check', kind: 'on', only: 'pi-cli',
      losers: [{ tool: 'pi-cli', hash: 'own-h' }], tookFrom: [{ tool: 'pi-cli', hash: 'own-h' }],
    }];
    return { results: [{ item: 'audit-check', harness: 'pi-cli', outcome: 'written', message: 'Written.' }], writes: 1, reloads: [], made: ['ev-clash'] };
  };
  api.refresh = async () => state.home;
  try {
    clashBtn.click();
    for (let i = 0; i < 40 && !readOutcome(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(readOutcome()?.text, 'audit-check: put in Pi. Pi’s own copy is kept as a version.');

    // Item switch Undo says History's sentence (not "Undone: ... is as before.").
    state.outcome = undefined;
    const ocSwitch = findById(page, 'pitem-0-audit-kit-opencode-cli-skill-audit-check')!;
    api.applySkills = async () => {
      (state.home!.skills.library['audit-check'] as { except: HarnessId[] }).except = ['pi-cli'];
      historyEvents = [{ id: 'ev-oc', at: '2026-01-01T00:00:00Z', of: 'skill', key: 'audit-check', item: 'audit-check', kind: 'on', only: 'opencode-cli', losers: [{ tool: 'opencode-cli' }] }];
      return { results: [{ item: 'audit-check', harness: 'opencode-cli', outcome: 'written', message: 'Written.' }], writes: 1, reloads: [], made: ['ev-oc'] };
    };
    api.restore = async () => {
      (state.home!.skills.library['audit-check'] as { except: HarnessId[] }).except = ['pi-cli', 'opencode-cli'];
      historyEvents = [
        { id: 'ev-oc', at: '2026-01-01T00:00:00Z', of: 'skill', key: 'audit-check', item: 'audit-check', kind: 'on', only: 'opencode-cli', losers: [{ tool: 'opencode-cli' }], undoneBy: 'ev-oc-undo' },
        { id: 'ev-oc-undo', at: '2026-01-01T00:00:01Z', of: 'skill', key: 'audit-check', item: 'audit-check', kind: 'off', only: 'opencode-cli', losers: [{ tool: 'opencode-cli' }] },
      ];
      return { results: [{ item: 'audit-check', harness: 'opencode-cli', outcome: 'removed', message: 'Removed.' }], writes: 1, reloads: [], made: ['ev-oc-undo'] };
    };
    ocSwitch.click();
    for (let i = 0; i < 40 && !readOutcome(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(readOutcome()?.text, 'audit-check: put in OpenCode.');
    const undoAct = readOutcome()?.act;
    assert.ok(undoAct, 'item switch offers Undo');
    state.outcome = undefined;
    undoAct!.run();
    for (let i = 0; i < 40 && !readOutcome(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(readOutcome()?.text, 'audit-check: kept out of OpenCode; its copy there was removed. Central Knot keeps it.');
  } finally {
    delete api.look; delete api.plugins; delete api.history; delete api.applySkills; delete api.refresh; delete api.restore;
  }
});

test('Uninstalled instructions-only plugin has no plugin row, explains why under its description, and shortens its instruction files heading', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const uninstalledEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true }],
    states: { 'style-notes': {} },
  };
  const v0 = baseView(tools, uninstalledEntry);
  const sw = withSwitches(v0, uninstalledEntry);
  market.details.set('/markets/team\u0000style-notes', {
    reading: false,
    value: { skills: [], commands: [], agents: [], instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }], onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true },
  });
  const page = renderPage({ ...v0, marketplaces: [sw] }, sw, 0);
  assert.equal(wholeRowOf(page), undefined, 'no plugin row when uninstalled');
  assert.equal(textOf(findById(page, 'plugin-sec-instructions')), 'Instruction files (1)');
});

test('Shared differCopies helper and CSS column-wrapping and stripe-sharing rules hold', async () => {
  const filesMod = await import('../src/pluginfiles.ts') as Record<string, unknown>;
  assert.equal(typeof filesMod.differCopies, 'function', 'pluginfiles exports shared differCopies helper');
  const differCopies = filesMod.differCopies as (part: { key: string; name: string; description: string; copies: { who: string; text: string; marketplace: boolean }[] }, offeredRead: boolean) => unknown[];
  assert.equal(differCopies({ key: 'a', name: 'a', description: '', copies: [{ who: 'Marketplace', text: 'new', marketplace: true }, { who: 'Copilot CLI', text: 'old', marketplace: false }] }, true).length, 1);
  assert.equal(differCopies({ key: 'a', name: 'a', description: '', copies: [{ who: 'Claude Code', text: 'old', marketplace: false }] }, true).length, 1);
  assert.equal(differCopies({ key: 'a', name: 'a', description: '', copies: [{ who: 'Claude Code', text: 'old', marketplace: false }] }, false).length, 0);

  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.plugin-part-actions\s*>\s*\.btn\s*\{[^}]*white-space:\s*normal/, 'row-line clash and update links wrap cleanly inside .plugin-part-actions');
  assert.match(css, /\.plugin-grid-head\s*\{[^}]*position:\s*sticky/, 'grid head stays sticky');
  assert.match(css, /\.switch\.switch-partial\[aria-checked="true"\],\s*\.plugin-legend-switch\s*\{/, 'legend stripe shares .switch-partial rule');
  assert.equal((css.match(/repeating-linear-gradient\(135deg, var\(--switch-on\)/g) ?? []).length, 2, 'legend stripe shares light and dark gradients without duplication');
});

test('Last-list checks: a clash’s button sits on the clashing item row with consistent copy name, turnAloneOn uses put in, agents card stays local, and single-section pages omit jump bar', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  const comp = { skills: 2, commands: 0, agents: 1, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit-own', version: '1.0.0', description: 'Two skills.', folder: 'plugins/kit-own', components: comp }],
    states: { 'kit-own': {} },
    items: {
      'kit-own': {
        onNames: {},
        on: { 'pi-cli': 1, 'opencode-cli': 2 },
        of: { 'pi-cli': 2, 'opencode-cli': 2 },
        lines: [
          { kind: 'skill', key: 'alpha', name: 'alpha', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'tdd', name: 'tdd', state: 'linked', on: true, except: ['pi-cli'] },
        ],
        clashes: [{ tool: 'pi-cli', kind: 'skill', key: 'tdd', name: 'tdd', clash: 'own' }],
      },
    },
  };
  const v0 = baseView(tools, entry);
  const sw = withSwitches(v0, entry, { on: true, except: ['claude-cli', 'copilot-cli'] });
  state.home = {
    ...baseHome(tools),
    readId: 1,
    skills: {
      tools,
      items: [
        { key: 'alpha', name: 'alpha', copies: { 'pi-cli': { hash: 'h-a', at: 1 }, 'opencode-cli': { hash: 'h-a', at: 1 } }, paths: {}, cannot: {}, fromSource: { link: 'plugin:kit-own@team', label: 'kit-own' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli', 'opencode-cli'] } },
        { key: 'tdd', name: 'tdd', copies: { 'pi-cli': { hash: 'own-h', at: 1 }, 'opencode-cli': { hash: 'h-t', at: 1 } }, paths: {}, cannot: {}, fromSource: { link: 'plugin:kit-own@team', label: 'kit-own' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: ['opencode-cli'] } },
      ],
      notices: [],
      library: {
        alpha: { key: 'alpha', name: 'alpha', hash: 'h-a', on: true, except: [], applied: { 'pi-cli': 'h-a', 'opencode-cli': 'h-a' }, source: 'plugin-kit-own', versions: [{ hash: 'h-a', at: '2026-01-01T00:00:00Z' }] },
        tdd: { key: 'tdd', name: 'tdd', hash: 'h-t', on: true, except: ['pi-cli'], applied: { 'opencode-cli': 'h-t' }, source: 'plugin-kit-own', versions: [{ hash: 'h-t', at: '2026-01-01T00:00:00Z' }] },
      },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  market.details.set('/markets/team\u0000kit-own', {
    reading: false,
    value: {
      skills: [
        { name: 'alpha', description: 'Alpha.', text: 'Alpha.', path: 'skills/alpha' },
        { name: 'tdd', description: 'TDD.', text: 'TDD.', path: 'skills/tdd' },
      ],
      commands: [],
      agents: [{ name: 'reviewer', description: 'Reviews.', text: 'Review.', path: 'agents/reviewer.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
      offeredItems: [
        { kind: 'skill', key: 'alpha', name: 'alpha', path: 'skills/alpha' },
        { kind: 'skill', key: 'tdd', name: 'tdd', path: 'skills/tdd' },
        { kind: 'agent', key: 'reviewer', name: 'reviewer', path: 'agents/reviewer.md' },
      ],
    },
  });
  const page = renderPage({ ...v0, marketplaces: [sw] }, sw, 0);

  // Item 3: Pi's box shows "1 of its 2 items is on..." (no box.line), yet tdd's item row carries Replace Pi's copy with the plugin's, its hover the kept version, while alpha's row does not.
  const tddRow = findNode(page, el => el.attrs['data-key'] === 'skill:tdd')!;
  const alphaRow = findNode(page, el => el.attrs['data-key'] === 'skill:alpha')!;
  const tddClash = findById(tddRow, 'pclash-0-kit-own-pi-cli-skill-tdd')!;
  assert.deepEqual([textOf(tddClash), tddClash.attrs.title], ['Replace Pi’s copy with the plugin’s', 'Replaces Pi’s tdd; Pi’s copy is kept as a version, and Undo puts it back.']);
  assert.doesNotMatch(textOf(alphaRow), /Replace Pi’s copy/);

  // Item 3 consistent copy name on Whole plugin box when held (single-item clash).
  const singleEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit', components: { ...comp, skills: 1, agents: 0 } }],
    states: { 'audit-kit': {} },
    items: {
      'audit-kit': {
        onNames: {},
        on: { 'pi-cli': 0, 'opencode-cli': 0 },
        of: { 'pi-cli': 1, 'opencode-cli': 1 },
        lines: [{ kind: 'skill', key: 'tdd', name: 'tdd', state: 'linked', on: true, except: ['pi-cli'] }],
        clashes: [{ tool: 'pi-cli', kind: 'skill', key: 'tdd', name: 'tdd', clash: 'own' }],
        notIn: { 'pi-cli': { reasons: ['Pi has its own tdd.'], tickHelps: false, nonClash: [] } },
      },
    },
  };
  const sv0 = baseView(tools, singleEntry);
  const ssw = withSwitches(sv0, singleEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'opencode-cli'] });
  market.details.set('/markets/team\u0000audit-kit', {
    reading: false,
    value: { skills: [{ name: 'tdd', description: 'TDD.', text: 'TDD.', path: 'skills/tdd' }], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true, offeredItems: [{ kind: 'skill', key: 'tdd', name: 'tdd', path: 'skills/tdd' }] },
  });
  const singlePage = renderPage({ ...sv0, marketplaces: [ssw] }, ssw, 0);
  assert.deepEqual(cardLines(singlePage, 'pwhy-whole-0-audit-kit'), ['Pi: Has its own tdd.']);

  // Item 6: the key and an On cell’s card stay local without sending him to the Library.
  const installedEntry: MarketplaceView = {
    ...entry,
    states: { 'kit-own': { 'claude-cli': { state: 'installed', path: '/tmp/claude/kit-own', version: '1.0.0' } } },
  };
  state.home = {
    ...state.home,
    pluginItems: [{ tool: 'claude-cli', plugin: 'kit-own', marketName: 'team', listed: true, items: [{ kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' }] }],
  } as unknown as typeof state.home;
  const iv0 = baseView(tools, installedEntry);
  const isw = withSwitches(iv0, installedEntry, { on: true, except: ['copilot-cli'] });
  const installedPage = renderPage({ ...iv0, marketplaces: [isw] }, isw, 0);
  const gridCard = findById(installedPage, 'plugin-grid-info-card')!;
  assert.match(textOf(gridCard), /On an installed item with its own setting in that tool, a switch turns it on or off\./);
  assert.doesNotMatch(textOf(gridCard), /switch individual agents in the Library/);
  const claudeAgent = findById(installedPage, 'ppart-0-kit-own-agent-reviewer-claude-cli')!;
  assert.ok(claudeAgent, 'installed Claude Code agent renders live part switch');
  assert.doesNotMatch(claudeAgent.attrs['aria-label'] ?? '', /Library/);

  // Item 6: single-section page omits .plugin-jumps while multi-section page keeps it.
  assert.ok(findNode(page, el => el.className.split(/\s+/).includes('plugin-jumps')), 'multi-section page keeps jump bar');
  assert.equal(findNode(singlePage, el => el.className.split(/\s+/).includes('plugin-jumps')), undefined, 'single-section page omits jump bar');

  // Item 6: turnAloneOn says "<name>: put in <Tool>." like every other placement.
  const aloneEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit-alone', version: '1.0.0', description: 'Alone.', folder: 'plugins/kit-alone', components: { ...comp, skills: 1, agents: 0 } }],
    states: { 'kit-alone': {} },
    items: { 'kit-alone': { onNames: {}, on: { 'pi-cli': 0, 'opencode-cli': 0 }, of: { 'pi-cli': 1, 'opencode-cli': 1 }, lines: [{ kind: 'skill', key: 'solo', name: 'solo', state: 'linked', on: false, except: [] }] } },
  };
  const av0 = baseView(tools, aloneEntry);
  const asw0 = withSwitches(av0, aloneEntry, { on: false, except: [] });
  const asw: MarketplaceView = { ...asw0, switches: { 'kit-alone': { ...asw0.switches!['kit-alone']!, entry: { on: false, except: [], alone: { 'copilot-cli': ['skill:solo'] } } } } };
  state.home = {
    ...baseHome(tools),
    readId: 1,
    skills: {
      tools,
      items: [{ key: 'solo', name: 'solo', copies: {}, paths: {}, cannot: {}, aloneIn: ['copilot-cli'], fromSource: { link: 'plugin:kit-alone@team', label: 'kit-alone' }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
      notices: [],
      library: { solo: { key: 'solo', name: 'solo', hash: 'h-s', on: false, except: [], applied: {}, source: 'sw-1', versions: [{ hash: 'h-s', at: '2026-01-01T00:00:00Z' }] } },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  market.details.set('/markets/team\u0000kit-alone', {
    reading: false,
    value: { skills: [{ name: 'solo', description: 'Solo.', text: 'Solo.', path: 'skills/solo' }], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true, offeredItems: [{ kind: 'skill', key: 'solo', name: 'solo', path: 'skills/solo' }] },
  });
  const aloneView = { ...av0, marketplaces: [asw] };
  const alonePage = renderPage(aloneView, asw, 0);
  const copSwitch = findById(alonePage, 'pitem-0-kit-alone-copilot-cli-skill-solo')!;
  state.page = 'plugins';
  state.outcome = undefined;
  const readOutcome = () => state.outcome;
  api.look = async () => state.home;
  api.plugins = async () => aloneView;
  api.applySkills = async () => ({ results: [{ item: 'solo', harness: 'copilot-cli', outcome: 'written', message: 'Written.' }], writes: 1, reloads: [], made: [] });
  api.refresh = async () => state.home;
  try {
    copSwitch.click();
    for (let i = 0; i < 40 && !readOutcome(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(readOutcome()?.text, 'solo: put in Copilot CLI.');
  } finally {
    delete api.look; delete api.plugins; delete api.applySkills; delete api.refresh;
  }
});

test('installed plugin cells require positive evidence: absent, unreadable, missing, unobserved, conflicting, individually off, renamed, directory alias, and non-active anotherWay holds', async t => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(allTools);
  const detail: PluginDetail = {
    skills: [
      { name: 'old-skill', description: 'In v1 and v2.', text: '# Old', path: 'skills/old-skill' },
      { name: 'v2-skill', description: 'Only in v2.', text: '# V2', path: 'skills/v2-skill' },
      { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf' },
    ],
    commands: [],
    agents: [
      { name: 'kept-agent', description: 'In v1.', text: '# Kept', path: 'agents/kept-agent.md' },
      { name: 'v2-agent', description: 'Only in v2.', text: '# V2', path: 'agents/v2-agent.md' },
    ],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [
      { name: 'kept-mcp', runs: 'https://kept.example/mcp', transport: 'http', entry: '{"url":"https://kept.example/mcp"}' },
      { name: 'v2-mcp', runs: 'https://v2.example/mcp', transport: 'http', entry: '{"url":"https://v2.example/mcp"}' },
    ],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true, version: '2.0.0',
    offeredItems: [
      { kind: 'skill', path: 'skills/old-skill', key: 'old-skill', name: 'old-skill' },
      { kind: 'skill', path: 'skills/v2-skill', key: 'v2-skill', name: 'v2-skill' },
      { kind: 'skill', path: 'skills/pdf', key: 'pdf', name: 'pdf-reader' },
      { kind: 'agent', path: 'agents/kept-agent.md', key: 'kept-agent', name: 'kept-agent' },
      { kind: 'agent', path: 'agents/v2-agent.md', key: 'v2-agent', name: 'v2-agent' },
      { kind: 'mcp', path: 'mcp/kept-mcp', key: 'kept-mcp', name: 'kept-mcp' },
      { kind: 'mcp', path: 'mcp/v2-mcp', key: 'v2-mcp', name: 'v2-mcp' },
    ],
    installed: {
      'claude-cli': {
        version: '1.0.0',
        skills: [{ name: 'old-skill', description: 'In v1.', text: '# Old', path: 'skills/old-skill' }],
        commands: [],
        agents: [{ name: 'kept-agent', description: 'In v1.', text: '# Kept', path: 'agents/kept-agent.md' }],
        instructions: [],
      },
      'copilot-cli': {
        version: '1.0.0',
        skills: [{ name: 'old-skill', description: 'In v1.', text: '# Old', path: 'skills/old-skill' }],
        commands: [],
        agents: [{ name: 'kept-agent', description: 'In v1.', text: '# Kept', path: 'agents/kept-agent.md' }],
        instructions: [],
      },
      'codex-cli': {
        version: '1.0.0',
        skills: [
          { name: 'old-skill', description: 'In v1.', text: '# Old', path: 'skills/old-skill' },
          { name: 'pdf-tool', description: 'Renamed in Codex.', text: '# PDF', path: 'skills/pdf' },
        ],
        commands: [], agents: [], instructions: [],
      },
    },
  };
  market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
  const entry1: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'ev-kit', version: '2.0.0', description: 'Evidence kit.', folder: 'plugins/ev-kit' }],
    states: {
      'ev-kit': {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', skills: ['old-skill'] },
        'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x', skills: ['old-skill', 'pdf-tool'] },
      },
    },
  };
  const b1 = baseView(allTools, entry1);
  const sw1 = withSwitches(b1, entry1, { on: true, except: [] });
  const cellOf = (page: FakeNode, rowKey: string, tool: HarnessId) => {
    const li = findNode(page, n => n.tag === 'li' && n.attrs['data-key'] === rowKey)!;
    return findNode(li, n => n.className.split(/\s+/).includes('skill-switch') && n.attrs['data-tool'] === tool)!;
  };
  const home1 = {
    ...baseHome(allTools),
    pluginItems: [
      {
        tool: 'claude-cli', plugin: 'ev-kit', marketName: 'team', version: '1.0.0', listed: true,
        items: [
          { kind: 'skill', name: 'old-skill', description: '', path: 'skills/old-skill', keyName: 'old-skill' },
          { kind: 'agent', name: 'kept-agent', description: '', keyName: 'kept-agent' },
          { kind: 'mcp', name: 'kept-mcp', description: '' },
        ],
        agentsOff: ['kept-agent'],
      },
      {
        tool: 'copilot-cli', plugin: 'ev-kit', marketName: 'team', version: '1.0.0', listed: true,
        items: [
          { kind: 'skill', name: 'old-skill', description: '', path: 'skills/old-skill', keyName: 'old-skill' },
          { kind: 'agent', name: 'kept-agent', description: '', keyName: 'kept-agent' },
          { kind: 'mcp', name: 'kept-mcp', description: '' },
        ],
        serversOff: ['kept-mcp'],
      },
      {
        tool: 'codex-cli', plugin: 'ev-kit', marketName: 'team', version: '1.0.0', listed: true,
        items: [
          { kind: 'skill', name: 'old-skill', description: '', path: 'skills/old-skill', keyName: 'old-skill' },
          { kind: 'skill', name: 'pdf-tool', description: '', path: 'skills/pdf', keyName: 'pdf' },
          { kind: 'mcp', name: 'kept-mcp', description: '' },
        ],
      },
    ],
  } as unknown as typeof state.home;

  await t.test('older installed copy lacking skill/agent/MCP draws dash not-in-copy (never disabled On switch or On)', () => {
    state.home = home1;
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    const p1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.equal(!!findById(p1, 'pskill-0-ev-kit-v2-skill-copilot-cli'), false, 'absent skill in Copilot CLI never renders a pskill-* switch');
    assert.deepEqual([faceOf(cellOf(p1, 'skill:v2-skill', 'copilot-cli')), cellOf(p1, 'skill:v2-skill', 'copilot-cli').attrs['data-cell']], ['–', 'not-in-copy']);
    assert.deepEqual([faceOf(cellOf(p1, 'skill:v2-skill', 'claude-cli')), cellOf(p1, 'skill:v2-skill', 'claude-cli').attrs['data-cell']], ['–', 'not-in-copy']);
    assert.deepEqual([faceOf(cellOf(p1, 'agent:v2-agent', 'claude-cli')), cellOf(p1, 'agent:v2-agent', 'claude-cli').attrs['data-cell']], ['–', 'not-in-copy']);
    assert.deepEqual([faceOf(cellOf(p1, 'mcp:v2-mcp', 'claude-cli')), cellOf(p1, 'mcp:v2-mcp', 'claude-cli').attrs['data-cell']], ['–', 'not-in-copy']);
  });

  await t.test('individually switched-off Claude agent and Copilot MCP draw Off part switches while confirmed active items draw live switches or On', () => {
    state.home = home1;
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    const p1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.equal(findById(p1, 'ppart-0-ev-kit-agent-kept-agent-claude-cli')?.attrs['aria-checked'], 'false');
    assert.equal(findById(p1, 'ppart-0-ev-kit-mcp-kept-mcp-copilot-cli')?.attrs['aria-checked'], 'false');
    assert.equal(cellOf(p1, 'skill:old-skill', 'claude-cli').attrs['data-cell'], 'with-plugin');
    assert.equal(cellOf(p1, 'agent:kept-agent', 'copilot-cli').attrs['data-cell'], 'with-plugin');
    assert.equal(findById(p1, 'ppart-0-ev-kit-mcp-kept-mcp-claude-cli')?.attrs['aria-checked'], 'true');
  });

  await t.test('renamed Codex skill at matching path draws truthful static On instead of broken row-name switch', () => {
    state.home = home1;
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    const p1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.equal(!!findById(p1, 'pskill-0-ev-kit-pdf-reader-codex-cli'), false, 'renamed skill never draws broken row-name switch');
    assert.deepEqual([faceOf(cellOf(p1, 'skill:pdf', 'codex-cli')), cellOf(p1, 'skill:pdf', 'codex-cli').attrs['data-cell']], ['On', 'with-plugin']);
    assert.match(cellCard(cellOf(p1, 'skill:pdf', 'codex-cli')), /pdf-tool/);
  });

  await t.test('unreadable copy, missing files, conflicting install.off, and unobserved installs draw dash not-known (never On)', () => {
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'claude-cli', plugin: 'ev-kit', marketName: 'team', listed: true, items: [], problem: 'Its files couldn’t be read.', problemKind: 'unreadable' },
        { tool: 'copilot-cli', plugin: 'ev-kit', marketName: 'team', listed: true, items: [], problem: 'Missing files.', problemKind: 'missing' },
        { tool: 'codex-cli', plugin: 'ev-kit', marketName: 'team', listed: true, off: true, items: [{ kind: 'mcp', name: 'kept-mcp', description: '' }] },
      ],
    } as unknown as typeof state.home;
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    const p2 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.deepEqual([faceOf(cellOf(p2, 'mcp:kept-mcp', 'claude-cli')), cellOf(p2, 'mcp:kept-mcp', 'claude-cli').attrs['data-cell']], ['–', 'not-known']);
    assert.match(cellCard(cellOf(p2, 'mcp:kept-mcp', 'claude-cli')), /copy can’t be read/);
    assert.deepEqual([faceOf(cellOf(p2, 'mcp:kept-mcp', 'copilot-cli')), cellOf(p2, 'mcp:kept-mcp', 'copilot-cli').attrs['data-cell']], ['–', 'not-known']);
    assert.match(cellCard(cellOf(p2, 'mcp:kept-mcp', 'copilot-cli')), /installed files are missing/);
    assert.deepEqual([faceOf(cellOf(p2, 'mcp:kept-mcp', 'codex-cli')), cellOf(p2, 'mcp:kept-mcp', 'codex-cli').attrs['data-cell']], ['–', 'not-known']);

    state.home = { ...baseHome(allTools), pluginItems: [] } as unknown as typeof state.home;
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: { ...detail, installed: undefined } });
    const pUnobs = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.deepEqual([faceOf(cellOf(pUnobs, 'skill:old-skill', 'claude-cli')), cellOf(pUnobs, 'skill:old-skill', 'claude-cli').attrs['data-cell']], ['–', 'not-known']);
    assert.deepEqual([faceOf(cellOf(pUnobs, 'agent:kept-agent', 'claude-cli')), cellOf(pUnobs, 'agent:kept-agent', 'claude-cli').attrs['data-cell']], ['–', 'not-known']);
    assert.deepEqual([faceOf(cellOf(pUnobs, 'mcp:kept-mcp', 'claude-cli')), cellOf(pUnobs, 'mcp:kept-mcp', 'claude-cli').attrs['data-cell']], ['–', 'not-known']);
  });

  await t.test('Anthropic Directory alias install resolves via bound id in pluginItems', () => {
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        {
          tool: 'claude-cli', plugin: 'bound-alias', marketName: 'anthropic-plugin-directory', version: '1.0.0', listed: false,
          items: [
            { kind: 'skill', name: 'old-skill', description: '', path: 'skills/old-skill', keyName: 'old-skill' },
            { kind: 'agent', name: 'kept-agent', description: '', keyName: 'kept-agent' },
            { kind: 'mcp', name: 'kept-mcp', description: '' },
          ],
          agentsOff: ['kept-agent'],
        },
      ],
    } as unknown as typeof state.home;
    const dirEntry: MarketplaceView = {
      ...entry1,
      states: { 'ev-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/dir', directory: 'bound-alias@anthropic-plugin-directory' } } },
    };
    const bd = baseView(allTools, dirEntry);
    const swd = withSwitches(bd, dirEntry, { on: true, except: [] });
    const pd = renderPage({ ...bd, marketplaces: [swd] }, swd);
    assert.equal(findById(pd, 'ppart-0-ev-kit-mcp-kept-mcp-claude-cli')?.attrs['aria-checked'], 'true');
    assert.equal(findById(pd, 'ppart-0-ev-kit-agent-kept-agent-claude-cli')?.attrs['aria-checked'], 'false');
  });

  await t.test('anotherWay off-plugin hold with no observed load draws quiet Off instead of quiet Another way', () => {
    market.details.set('/markets/team\u0000ev-kit', { reading: false, value: detail });
    state.home = {
      ...baseHome(allTools),
      skills: {
        tools: allTools,
        items: [{
          key: 'old-skill', name: 'old-skill', copies: {}, paths: {}, cannot: {},
          anotherWay: { 'pi-cli': 'Pi has it with the plugin other-plug, turned off there, so no separate copy is placed there.' },
          plugin: { 'pi-cli': { plugin: 'other-plug', marketplace: 'team', off: true } },
        }],
        notices: [], library: {}, gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const holdEntry: MarketplaceView = { ...entry1, states: { 'ev-kit': {} } };
    const bh = baseView(allTools, holdEntry);
    const swh = withSwitches(bh, holdEntry);
    const ph = renderPage({ ...bh, marketplaces: [swh] }, swh);
    assert.deepEqual([faceOf(cellOf(ph, 'skill:old-skill', 'pi-cli')), cellOf(ph, 'skill:old-skill', 'pi-cli').attrs['data-cell']], ['Off', 'plugin-off']);
  });
});

test('Plugin page renders full-width sticky .plugin-grid, 3 looks, a clash’s buttons on the row’s line, the row’s (i) only beside a greyed switch, unified file marks, partial box trim, and item-row Update naming', async t => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const { updateButton } = await import('../src/pluginparts.ts');
  const { fileGroup, partIds } = await import('../src/pluginfiles.ts');

  await t.test('single .plugin-grid above .plugin-columns, sticky .plugin-grid-head, 3 looks, zero padlocks, no (i) where every switch can be pressed, and unified [file] marks on all 5 kinds', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
      commands: [{ name: 'cut-release', description: 'Cuts.', text: '# Cut', path: 'commands/cut-release.md' }],
      agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Rev', path: 'agents/release-reviewer.md' }],
      instructions: [{ name: 'AGENTS.md', description: 'Guide.', text: '# Guide', path: 'AGENTS.md' }],
      onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [{ name: 'tracker', runs: 'https://tracker.example/mcp', transport: 'http', entry: '{"url":"https://tracker.example/mcp"}' }],
      mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [
        { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
        { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
        { kind: 'mcp', path: 'mcp/tracker', key: 'tracker', name: 'tracker' },
      ],
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'claude-cli', plugin: 'rel', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' }, { kind: 'agent', name: 'release-reviewer', keyName: 'release-reviewer', description: '' }, { kind: 'mcp', name: 'tracker', description: '' }] },
        { tool: 'copilot-cli', plugin: 'rel', marketName: 'team', listed: true, off: true, items: [{ kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' }],
      states: {
        rel: {
          'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
          'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', off: true, skills: ['release-notes'] },
          'codex-cli': { state: 'not-installed' },
        },
      },
    };
    market.details.set('/markets/team\u0000rel', { reading: false, value: detail });
    market.opened.add('/markets/team\u0000rel\u0000commands\u0000commands/cut-release.md');
    market.opened.add('/markets/team\u0000rel\u0000instructions\u0000AGENTS.md');
    market.opened.add('/markets/team\u0000rel\u0000mcp\u0000mcp/tracker');
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: ['copilot-cli', 'codex-cli'] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const grid = findNode(page, n => n.className.split(/\s+/).includes('plugin-grid'));
    const cols = findNode(page, n => n.className.split(/\s+/).includes('plugin-columns'));
    assert.ok(grid, 'renders full-width .plugin-grid section');
    assert.ok(cols && !findNode(cols, n => n === grid), '.plugin-grid sits outside and above .plugin-columns');
    const head = findNode(grid!, n => n.className.split(/\s+/).includes('plugin-grid-head'));
    assert.ok(head, 'renders single sticky .plugin-grid-head');
    assert.ok(findById(head!, 'plugin-grid-info'), 'head carries Items (?) #plugin-grid-info');
    assert.equal(findById(page, 'plugin-skills-info'), undefined, 'no #plugin-skills-info');
    assert.equal(findById(page, 'plugin-agents-info'), undefined, 'no #plugin-agents-info');
    assert.deepEqual((grid!.children as FakeNode[]).filter(el => hasClass(el, 'plugin-group')).map(el => textOf(findNode(el, n => n.tag === 'h4'))), ['Skills (1)', 'Agents (1)', 'MCP servers (1)']);
    assert.equal(findNode(grid!, n => n.className.includes('skill-switch-stuck')), undefined, 'zero .skill-switch-stuck');
    assert.equal(findById(grid!, 'pskill-0-rel-release-notes-copilot-cli'), undefined, 'off plugin skill renders quiet Off, not locked switch');
    const copSkill = findNode(findNode(grid!, n => n.attrs['data-key'] === 'skill:release-notes')!, n => n.attrs['data-tool'] === 'copilot-cli')!;
    assert.deepEqual([faceOf(copSkill), copSkill.attrs['data-cell']], ['Off', 'plugin-off']);
    const agyAgent = findNode(findNode(grid!, n => n.attrs['data-key'] === 'agent:release-reviewer')!, n => n.attrs['data-tool'] === 'antigravity-cli')!;
    assert.deepEqual([faceOf(agyAgent), agyAgent.attrs['data-cell']], ['–', 'not-supported']);
    assert.equal(markOf(agyAgent)?.tag, 'button', 'a dash is a mark of its own, reached by Tab');
    const whyMark = findNode(findNode(grid!, n => n.attrs['data-key'] === 'skill:release-notes')!, n => n.className.split(/\s+/).includes('plugin-row-why'));
    assert.equal(whyMark, undefined, 'a row of words, dashes and switches that can be pressed has no (i)');
    assert.ok(findById(page, 'pfile-close-0-commands-cut-release-md'), 'Commands open with sticky close');
    assert.ok(findById(page, 'pfile-close-0-AGENTS-md'), 'Instructions open with sticky close');
    const mcpClose = findById(page, 'pfile-close-0-mcp-tracker');
    assert.ok(mcpClose, 'MCP opens with sticky close');
    assert.equal(mcpClose!.attrs['aria-label'], 'Close tracker entry');
    // Inline marketplace fold keeps chevrons when state.detail is omitted.
    const foldGroup = fileGroup(partIds('pfold-0'), 'commands', [{ key: 'commands/cut-release.md', name: 'cut-release', description: 'Cuts.', copies: [{ who: 'Marketplace', text: '# Cut', marketplace: true }] }], true, { isOpen: () => false, toggle: () => {} }) as unknown as FakeNode;
    assert.equal(findNode(foldGroup, n => n.className.includes('plugin-file-mark')), undefined, 'inline fold keeps chevron instead of file mark');
  });

  await t.test('a clash’s buttons on the row’s line handle 2+ tools and the disabled state; partial box drops Untick tail; Update names its plan', () => {
    const tools: HarnessId[] = ['pi-cli', 'opencode-cli', 'antigravity-cli'];
    setup(tools);
    const link = 'plugin:clash-kit@team';
    const item = { key: 'tdd', name: 'tdd', on: true, hash: 'h1', except: ['pi-cli', 'opencode-cli'], applied: { 'antigravity-cli': 'h1' }, own: {}, versions: [{ hash: 'h1', at: '2026-01-01T00:00:00Z', from: { how: 'source', link } }], source: link };
    state.home = {
      ...baseHome(tools),
      skills: {
        tools,
        items: [{ key: 'tdd', name: 'tdd', copies: { 'pi-cli': { hash: 'h-pi' }, 'opencode-cli': { hash: 'h-oc' }, 'antigravity-cli': { hash: 'h1' } }, paths: {}, cannot: {}, fromSource: { link }, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli', 'opencode-cli'], current: ['antigravity-cli'] } }],
        notices: [], library: { tdd: item }, gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'clash-kit', version: '1.0.0', description: 'Clash.', folder: 'plugins/clash-kit' }],
      states: { 'clash-kit': {} },
      items: {
        'clash-kit': {
          onNames: {},
          on: { 'pi-cli': 1, 'opencode-cli': 0, 'antigravity-cli': 1 },
          of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 },
          lines: [{ kind: 'skill', key: 'tdd', name: 'tdd', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli'] }],
          clashes: [
            { tool: 'pi-cli', kind: 'skill', key: 'tdd', name: 'tdd', clash: 'own' },
            { tool: 'opencode-cli', kind: 'skill', key: 'tdd', name: 'tdd', clash: 'own' },
          ],
        },
      },
    };
    market.details.set('/markets/team\u0000clash-kit', {
      reading: false,
      value: {
        skills: [{ name: 'tdd', description: 'TDD.', text: '# TDD', path: 'skills/tdd' }],
        commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
        offeredItems: [{ kind: 'skill', path: 'skills/tdd', key: 'tdd', name: 'tdd' }],
      } as unknown as PluginDetail,
    });
    const b = baseView(tools, entry);
    const sw = withSwitches(b, entry, { on: true, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const row = findNode(page, n => n.attrs['data-key'] === 'skill:tdd')!;
    const meta = findNode(row, n => n.className.split(/\s+/).includes('plugin-part-meta'))!;
    assert.doesNotMatch(textOf(meta), /kept as a version/, 'no sentence beside the buttons');
    assert.equal(textOf(findById(meta, 'pclash-0-clash-kit-pi-cli-skill-tdd')!), 'Replace Pi’s copy with the plugin’s');
    assert.equal(textOf(findById(meta, 'pclash-0-clash-kit-opencode-cli-skill-tdd')!), 'Replace OpenCode’s copy with the plugin’s');
    assert.equal(faceOf(findNode(row, n => n.className.split(/\s+/).includes('item-cell-why') && n.attrs['data-tool'] === 'pi-cli')!), 'Yours');
    // Partial box omits Untick tail.
    const piBoxState = textOf(wholeCellOf(page, 'pi-cli'));
    assert.doesNotMatch(piBoxState, /Untick to turn its items off here/);
    // Update naming by plan.
    const wholeOp = { source: '/m', marketName: 'team', plugin: 'clash-kit', tool: 'claude-cli' as const, action: 'update' as const };
    const itemOp = { source: '/m', marketName: 'team', plugin: 'clash-kit', tool: 'pi-cli' as const, action: 'update-items' as const };
    assert.equal(textOf(updateButton([itemOp], 'u2', { row: true }) as unknown as FakeNode), 'Update Library items');
    assert.equal(textOf(updateButton([wholeOp, itemOp], 'u3', { row: true }) as unknown as FakeNode), 'Update in Claude Code and the Library');
    assert.equal(textOf(updateButton([wholeOp], 'u4') as unknown as FakeNode), 'Update in Claude Code');
    // Disabled clash buttons remain in strip with real reason.
    const roPage = renderPage({ ...b, canWrite: false, reason: 'Preview only', marketplaces: [sw] }, sw);
    const roBtn = findById(roPage, 'pclash-0-clash-kit-pi-cli-skill-tdd')!;
    assert.ok('disabled' in roBtn.attrs, 'disabled clash button stays in strip');
    assert.equal(roBtn.attrs.title, 'Preview only');
  });

  await t.test('fallback Its items uses .plugin-grid with 3 looks, a clash’s button on the row’s line (enabled & disabled), and the row’s (i) only beside a greyed switch', () => {
    const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    setup(tools);
    const link = 'plugin:fb-kit@team';
    const item = { key: 'audit', name: 'audit', hash: 'h1', on: true, except: ['pi-cli'], applied: { 'opencode-cli': 'h1' }, source: 'plug-fb', versions: [{ hash: 'h1', at: '2026-12-01T00:00:00Z' }] };
    state.home = {
      ...baseHome(tools),
      readId: 3,
      agents: {
        tools,
        items: [{
          key: 'audit', name: 'audit',
          copies: { 'pi-cli': { hash: 'own-pi', at: 1 }, 'opencode-cli': { hash: 'h1', at: 1 } },
          paths: {}, cannot: {}, fromSource: { link, label: 'fb-kit' },
          plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: ['opencode-cli'] },
        }],
        notices: [], library: { audit: item }, gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'fb-kit', version: '1.0.0', description: 'Fallback.', folder: 'plugins/fb-kit' }],
      states: { 'fb-kit': {} },
      items: {
        'fb-kit': {
          onNames: {},
          on: { 'opencode-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1 },
          lines: [{ kind: 'agent', key: 'audit', name: 'audit', state: 'linked', on: true, except: ['pi-cli'] }],
          clashes: [{ tool: 'pi-cli', kind: 'agent', key: 'audit', name: 'audit', clash: 'own' }],
        },
      },
    };
    market.details.set('/markets/team\u0000fb-kit', { reading: false, value: null });
    const b = baseView(tools, entry);
    const sw = withSwitches(b, entry, { on: true, except: ['claude-cli', 'antigravity-cli'] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const fb = findNode(page, n => n.className.split(/\s+/).includes('plugin-items-section'))!;
    assert.ok(fb.className.split(/\s+/).includes('plugin-grid'), 'fallback uses .plugin-grid');
    assert.ok(findNode(fb, n => n.className.split(/\s+/).includes('plugin-grid-head')), 'fallback renders sticky .plugin-grid-head');
    const row = findNode(fb, n => n.attrs['data-key'] === 'agent:audit')!;
    const piCell = findNode(row, n => n.attrs['data-tool'] === 'pi-cli')!;
    const agyCell = findNode(row, n => n.attrs['data-tool'] === 'antigravity-cli')!;
    assert.deepEqual([faceOf(piCell), piCell.attrs['data-cell']], ['Yours', 'own-copy']);
    assert.deepEqual([faceOf(agyCell), agyCell.attrs['data-cell']], ['–', 'not-supported']);
    const what = findNode(row, n => n.className.split(/\s+/).includes('plugin-outcome-what'))!;
    assert.ok(findById(what, 'pclash-0-fb-kit-pi-cli-agent-audit'), 'fallback clash button sits on row line in .plugin-outcome-what');
    assert.equal(textOf(what), 'Replace Pi’s copy with the plugin’s');
    assert.equal(findById(row, 'pwhy-item-0-fb-kit-agent-audit'), undefined, 'no (i) where every switch can be pressed');
    const roPage = renderPage({ ...b, canWrite: false, reason: 'Preview only', marketplaces: [sw] }, sw);
    const roClash = findById(roPage, 'pclash-0-fb-kit-pi-cli-agent-audit')!;
    assert.ok('disabled' in roClash.attrs, 'disabled fallback clash button stays in strip');
    assert.equal(roClash.attrs.title, 'Preview only');
    assert.deepEqual(cardLines(roPage, 'pwhy-item-0-fb-kit-agent-audit'), ['OpenCode: Preview only'], 'the greyed switch gets the row’s (i)');
  });
});

test('Plugin page cell evidence, unreadable offers, own-copy display, and empty help card edge cases', async t => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { installedContents } = await import('../src/catalogdetail.ts');
  const { lockSkip, withLock } = await import('./fslock.ts');

  const cellOf = (page: FakeNode, rowKey: string, tool: HarnessId) => {
    const li = findNode(page, n => n.tag === 'li' && n.attrs['data-key'] === rowKey)!;
    return findNode(li, n => n.className.split(/\s+/).includes('skill-switch') && n.attrs['data-tool'] === tool)!;
  };

  await t.test('moved skill whose folder changed between versions folds into one row with one switch per tool and a moved-folder note', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [
        { name: 'moved', description: 'Moved skill.', text: '# Moved', path: 'skills/moved', file: '/markets/team/plugins/suite/skills/moved/SKILL.md' },
        { name: 'steady', description: 'Steady skill.', text: '# Steady', path: 'skills/steady' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [
        { kind: 'skill', path: 'skills/moved', key: 'moved', name: 'moved' },
        { kind: 'skill', path: 'skills/steady', key: 'steady', name: 'steady' },
      ],
      installed: {
        'copilot-cli': { skills: [{ name: 'moved', description: 'Moved skill.', text: '# Moved', path: 'skills/previous-location', file: '/tmp/g/skills/previous-location/SKILL.md' }, { name: 'steady', description: 'Steady skill.', text: '# Steady', path: 'skills/steady' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
        'codex-cli': { skills: [{ name: 'moved', description: 'Moved skill.', text: '# Moved', path: 'skills/previous-location', file: '/tmp/x/skills/previous-location/SKILL.md' }, { name: 'steady', description: 'Steady skill.', text: '# Steady', path: 'skills/steady' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'copilot-cli', plugin: 'suite', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'moved', path: 'skills/previous-location', keyName: 'previous-location', description: '' }, { kind: 'skill', name: 'steady', path: 'skills/steady', keyName: 'steady', description: '' }] },
        { tool: 'codex-cli', plugin: 'suite', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'moved', path: 'skills/previous-location', keyName: 'previous-location', description: '' }, { kind: 'skill', name: 'steady', path: 'skills/steady', keyName: 'steady', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'suite', version: '1.2.0', description: 'Suite.', folder: 'plugins/suite' }],
      states: {
        suite: {
          'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g', skills: ['moved', 'steady'] },
          'codex-cli': { state: 'installed', version: '1.2.0', path: '/tmp/x', skills: ['moved', 'steady'] },
        },
      },
    };
    market.details.set('/markets/team\u0000suite', { reading: false, value: detail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const skillsHeading = findById(page, 'plugin-sec-skills')!;
    assert.equal(textOf(skillsHeading), 'Skills (2)', 'moved skill does not double-count in Skills heading');
    const copilotSwitches = findAll(page, n => n.attrs.id === 'pskill-0-suite-moved-copilot-cli');
    const codexSwitches = findAll(page, n => n.attrs.id === 'pskill-0-suite-moved-codex-cli');
    assert.equal(copilotSwitches.length, 1, 'moved skill draws exactly one Copilot CLI switch');
    assert.equal(codexSwitches.length, 1, 'moved skill draws exactly one Codex switch');
    const row = findNode(page, n => n.tag === 'li' && n.attrs['data-key'] === 'skill:moved')!;
    assert.equal(textOf(findNode(row, n => n.className.split(/\s+/).includes('plugin-part-differs'))!),
      'In Copilot CLI (1.2.0) and Codex (1.2.0) this skill sits in another folder.');
  });

  await t.test('per-tool skill matching keeps Codex moved file and switch off Copilot unrelated skill at same old path', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [
        { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf-reader', file: '/markets/team/plugins/doc-kit/skills/pdf-reader/SKILL.md' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/pdf-reader', key: 'pdf-reader', name: 'pdf-reader' }],
      installed: {
        'copilot-cli': {
          skills: [{ name: 'legacy-helper', description: 'Legacy.', text: '# Legacy', path: 'skills/old-pdf', file: '/tmp/g/skills/old-pdf/SKILL.md' }],
          commands: [], agents: [], instructions: [], version: '1.2.0',
        },
        'codex-cli': {
          skills: [{ name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/old-pdf', file: '/tmp/x/skills/old-pdf/SKILL.md' }],
          commands: [], agents: [], instructions: [], version: '1.2.0',
        },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'legacy-helper', path: 'skills/old-pdf', keyName: 'old-pdf', description: '' }] },
        { tool: 'codex-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'pdf-reader', path: 'skills/old-pdf', keyName: 'old-pdf', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'doc-kit', version: '1.2.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
      states: {
        'doc-kit': {
          'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g', skills: ['legacy-helper'] },
          'codex-cli': { state: 'installed', version: '1.2.0', path: '/tmp/x', skills: ['pdf-reader'] },
        },
      },
    };
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: detail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    assert.equal(textOf(findById(page, 'plugin-sec-skills')!), 'Skills (2)');
    const pdfRow = findNode(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-pdf-reader'))!;
    const legacyRow = findNode(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-old-pdf'))!;
    assert.equal(textOf(findNode(pdfRow, n => n.className.split(/\s+/).includes('plugin-part-differs'))!),
      'In Codex (1.2.0) this skill sits in another folder.', 'Codex moved copy folds onto pdf-reader listing row');
    assert.equal(textOf(findNode(legacyRow, n => n.className.split(/\s+/).includes('plugin-part-differs'))!),
      'Only in Copilot CLI (1.2.0)', 'legacy-helper row keeps only Copilot CLI copy (not Codex moved copy)');
    assert.ok(findById(pdfRow, 'pskill-0-doc-kit-pdf-reader-codex-cli'), 'Codex switch lands on pdf-reader row');
    assert.equal(findNode(legacyRow, n => n.attrs['data-tool'] === 'codex-cli')!.attrs['data-cell'], 'not-in-copy',
      'Codex cell on Copilot legacy-helper row is not-in-copy, never phantom match');
    assert.ok(findById(legacyRow, 'pskill-0-doc-kit-legacy-helper-copilot-cli'), 'Copilot switch lands on legacy-helper row');
    assert.equal(findNode(pdfRow, n => n.attrs['data-tool'] === 'copilot-cli')!.attrs['data-cell'], 'not-in-copy',
      'Copilot cell on pdf-reader row is not-in-copy');
  });

  await t.test('two installed skills sharing one name at distinct non-listing paths never draw duplicate switch ids', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [
        { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf-reader' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/pdf-reader', key: 'pdf-reader', name: 'pdf-reader' }],
      installed: {
        'copilot-cli': {
          skills: [
            { name: 'pdf-reader', description: 'V1.', text: '# V1', path: 'skills/v1/pdf-reader' },
            { name: 'pdf-reader', description: 'V2.', text: '# V2', path: 'skills/v2/pdf-reader' },
          ],
          commands: [], agents: [], instructions: [], version: '1.2.0',
        },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        {
          tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true,
          items: [
            { kind: 'skill', name: 'pdf-reader', path: 'skills/v1/pdf-reader', keyName: 'pdf-reader', description: '' },
            { kind: 'skill', name: 'pdf-reader', path: 'skills/v2/pdf-reader', keyName: 'pdf-reader', description: '' },
          ],
        },
      ],
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'doc-kit', version: '1.2.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
      states: { 'doc-kit': { 'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g', skills: ['pdf-reader'] } } },
    };
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: detail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const copSwitches = findAll(page, n => n.attrs.id === 'pskill-0-doc-kit-pdf-reader-copilot-cli');
    assert.equal(copSwitches.length, 0, 'ambiguous duplicate-name installed skills in one tool never draw duplicate switches with one id');
    for (const toggleId of ['pfile-0-skills-pdf-reader', 'pfile-0-skills-v1-pdf-reader', 'pfile-0-skills-v2-pdf-reader']) {
      const row = findNode(page, n => n.tag === 'li' && !!findById(n, toggleId))!;
      const cell = findNode(row, n => n.attrs['data-tool'] === 'copilot-cli')!;
      assert.equal(cell.attrs['data-cell'], 'not-known', `${toggleId} reports not-known when copy has two same-name skills`);
      assert.equal(cellCard(cell), 'Copilot CLI’s installed copy has more than one skill named “pdf-reader”.');
      assert.doesNotMatch(cellCard(cell), /couldn’t be confirmed right now/);
    }

    // Two different tools holding the same installed-only name at distinct paths each get their switch once, on their own file's row.
    const twoToolsDetail: PluginDetail = {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      installed: {
        'copilot-cli': { skills: [{ name: 'pdf-reader', description: 'V1.', text: '# V1', path: 'skills/v1/pdf-reader' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
        'codex-cli': { skills: [{ name: 'pdf-reader', description: 'V2.', text: '# V2', path: 'skills/v2/pdf-reader' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'pdf-reader', path: 'skills/v1/pdf-reader', keyName: 'pdf-reader', description: '' }] },
        { tool: 'codex-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'skill', name: 'pdf-reader', path: 'skills/v2/pdf-reader', keyName: 'pdf-reader', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry2: MarketplaceView = {
      ...entry,
      states: {
        'doc-kit': {
          'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g', skills: ['pdf-reader'] },
          'codex-cli': { state: 'installed', version: '1.2.0', path: '/tmp/x', skills: ['pdf-reader'] },
        },
      },
    };
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: twoToolsDetail });
    const b2 = baseView(allTools, entry2);
    const sw2 = withSwitches(b2, entry2, { on: true, except: [] });
    const page2 = renderPage({ ...b2, marketplaces: [sw2] }, sw2);
    assert.equal(findAll(page2, n => n.attrs.id === 'pskill-0-doc-kit-pdf-reader-copilot-cli').length, 1, 'Copilot CLI gets its switch once');
    assert.equal(findAll(page2, n => n.attrs.id === 'pskill-0-doc-kit-pdf-reader-codex-cli').length, 1, 'Codex gets its switch once');
    const v1Row = findNode(page2, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-v1-pdf-reader'))!;
    const v2Row = findNode(page2, n => n.tag === 'li' && !!findById(n, 'pfile-0-skills-v2-pdf-reader'))!;
    assert.ok(findById(v1Row, 'pskill-0-doc-kit-pdf-reader-copilot-cli'), 'Copilot CLI switch lands on v1 row with its file');
    const codexV1 = findNode(v1Row, n => n.attrs['data-tool'] === 'codex-cli')!;
    assert.equal(codexV1.attrs['data-cell'], 'not-in-copy');
    assert.equal(cellCard(codexV1), 'In Codex it sits in another folder.');
    assert.doesNotMatch(cellCard(codexV1), /has no skill named|Codex: In Codex/);
    assert.ok(findById(v2Row, 'pskill-0-doc-kit-pdf-reader-codex-cli'), 'Codex switch lands on v2 row with its file');
    const copilotV2 = findNode(v2Row, n => n.attrs['data-tool'] === 'copilot-cli')!;
    assert.equal(copilotV2.attrs['data-cell'], 'not-in-copy');
    assert.equal(cellCard(copilotV2), 'In Copilot CLI it sits in another folder.');
    assert.doesNotMatch(cellCard(copilotV2), /has no skill named|Copilot CLI: In Copilot CLI/);
  });

  await t.test('installed copy with unparseable .mcp.json or unreadable skill/agent file names only the unread kind instead of absent or whole copy', async () => {
    setup(allTools);
    const dir = mkdtempSync(join(tmpdir(), 'ck-partial-read-'));
    try {
      mkdirSync(join(dir, 'skills/good'), { recursive: true });
      mkdirSync(join(dir, 'skills/locked'), { recursive: true });
      mkdirSync(join(dir, 'agents'), { recursive: true });
      writeFileSync(join(dir, 'skills/good/SKILL.md'), '---\nname: good\ndescription: Good.\n---\nBody.\n');
      writeFileSync(join(dir, 'skills/locked/SKILL.md'), '---\nname: locked\ndescription: Locked.\n---\nBody.\n');
      writeFileSync(join(dir, 'agents/locked-agent.md'), '---\nname: locked-agent\ndescription: Locked.\n---\nBody.\n');
      writeFileSync(join(dir, '.mcp.json'), '{ invalid json');

      const checkRead = async (withFsLock: boolean) => {
        const read = await installedContents('claude-cli', dir);
        const detail: PluginDetail = {
          skills: [
            { name: 'good', description: 'Good.', text: '# Good', path: 'skills/good' },
            { name: 'locked', description: 'Locked.', text: '# Locked', path: 'skills/locked' },
          ],
          commands: [],
          agents: [{ name: 'locked-agent', description: 'Locked.', text: '# Agent', path: 'agents/locked-agent.md' }],
          instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
          mcpServers: [{ name: 'relay', runs: 'echo relay', transport: 'stdio', entry: '{"command":"echo"}' }],
          mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
          offeredItems: [
            { kind: 'skill', path: 'skills/good', key: 'good', name: 'good' },
            { kind: 'skill', path: 'skills/locked', key: 'locked', name: 'locked' },
            { kind: 'agent', path: 'agents/locked-agent.md', key: 'locked-agent', name: 'locked-agent' },
            { kind: 'mcp', path: 'mcp/relay', key: 'relay', name: 'relay' },
          ],
          installed: {
            'claude-cli': { skills: read.skills, commands: read.commands, agents: read.agents, instructions: read.instructions, version: '1.0.0', ...(read.unread ? { unread: read.unread } : {}) },
          },
        };
        state.home = {
          ...baseHome(allTools),
          pluginItems: [{
            tool: 'claude-cli', plugin: 'partial-kit', marketName: 'team', version: '1.0.0', listed: true,
            items: [
              ...read.skills.map(s => ({ kind: 'skill' as const, name: s.name, path: s.path, description: s.description })),
              ...read.agents.map(a => ({ kind: 'agent' as const, name: a.name, description: a.description })),
              ...read.mcpServers.map(m => ({ kind: 'mcp' as const, name: m.name, description: '' })),
            ],
            ...(read.unread ? { unread: read.unread } : {}),
          }],
        } as unknown as typeof state.home;
        const entry: MarketplaceView = {
          source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
          plugins: [{ name: 'partial-kit', version: '1.0.0', description: 'Partial.', folder: 'plugins/partial-kit' }],
          states: { 'partial-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: dir } } },
        };
        market.details.set('/markets/team\u0000partial-kit', { reading: false, value: detail });
        const b = baseView(allTools, entry);
        const sw = withSwitches(b, entry, { on: true, except: [] });
        const page = renderPage({ ...b, marketplaces: [sw] }, sw);
        const mcpRow = findNode(page, n => n.tag === 'li' && n.attrs['data-key'] === 'mcp:relay')!;
        const mcpCell = cellOf(page, 'mcp:relay', 'claude-cli');
        assert.equal(mcpCell.attrs['data-cell'], 'not-known', 'unparseable .mcp.json reports not-known, never not-in-copy');
        assert.equal(cellCard(mcpCell), 'Claude Code’s installed copy of partial-kit: its MCP servers can’t be read.');
        assert.equal(findNode(mcpRow, n => hasClass(n, 'plugin-row-why')), undefined, 'its reason is its cell’s card, not a row’s (i)');
        assert.equal(cellOf(page, 'skill:good', 'claude-cli').attrs['data-cell'], 'with-plugin', 'readable skill stays On');
        if (withFsLock) {
          const lockedSkillRow = findNode(page, n => n.tag === 'li' && n.attrs['data-key'] === 'skill:locked')!;
          const lockedSkill = cellOf(page, 'skill:locked', 'claude-cli');
          const lockedAgent = cellOf(page, 'agent:locked-agent', 'claude-cli');
          assert.equal(lockedSkill.attrs['data-cell'], 'not-known', 'unreadable skill reports not-known, never not-in-copy');
          assert.equal(cellCard(lockedSkill), 'Claude Code’s installed copy of partial-kit: not all its skills could be read.');
          assert.equal(findNode(lockedSkillRow, n => hasClass(n, 'plugin-row-why')), undefined, 'its reason is its cell’s card, not a row’s (i)');
          assert.equal(lockedAgent.attrs['data-cell'], 'not-known', 'unreadable agent reports not-known, never not-in-copy');
          assert.equal(cellCard(lockedAgent), 'Claude Code’s installed copy of partial-kit: its agents can’t be read.');
        }
      };

      if (lockSkip) {
        await checkRead(false);
      } else {
        await withLock(join(dir, 'skills/locked/SKILL.md'), 'file-unreadable', () =>
          withLock(join(dir, 'agents/locked-agent.md'), 'file-unreadable', () => checkRead(true)));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('unreadable offered item preserves its specific failure reason in non-plugin tool hover', () => {
    setup(['pi-cli']);
    const detail: PluginDetail = {
      skills: [{ name: 'bad-skill', description: 'Bad.', text: '# Bad', path: 'skills/bad-skill' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/bad-skill', key: 'bad-skill', name: 'bad-skill', unreadable: 'SKILL.md is larger than Central Knot reads' }],
    };
    state.home = baseHome(['pi-cli']) as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'bad-kit', version: '1.0.0', description: 'Bad.', folder: 'plugins/bad-kit' }],
      states: { 'bad-kit': {} },
    };
    market.details.set('/markets/team\u0000bad-kit', { reading: false, value: detail });
    const b = baseView(['pi-cli'], entry);
    const sw = withSwitches(b, entry, { on: false, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const piCell = cellOf(page, 'skill:bad-skill', 'pi-cli');
    assert.equal(piCell.attrs['data-cell'], 'cannot');
    assert.equal(cellCard(piCell), 'Pi can’t take bad-skill: SKILL.md is larger than Central Knot reads.');
  });

  await t.test('own active copy draws quiet Yours, Items help describes dashes truthfully, and empty grid omits empty help card', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [], commands: [],
      agents: [{ name: 'sql-reviewer', description: 'Checks schema.', text: '# SQL', path: 'agents/sql-reviewer.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'agent', path: 'agents/sql-reviewer.md', key: 'sql-reviewer', name: 'sql-reviewer' }],
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [{ tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', version: '1.2.0', listed: true, items: [{ kind: 'agent', name: 'sql-reviewer', keyName: 'sql-reviewer', description: '' }] }],
      agents: {
        tools: allTools,
        items: [{ key: 'sql-reviewer', name: 'sql-reviewer', copies: { 'pi-cli': { hash: 'h-pi' }, 'opencode-cli': { hash: 'h-oc' } }, paths: {}, cannot: {} }],
        notices: [], library: {}, gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'doc-kit', version: '1.2.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
      states: { 'doc-kit': { 'claude-cli': { state: 'not-installed' }, 'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g' }, 'codex-cli': { state: 'not-installed' } } },
    };
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: detail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const piCell = cellOf(page, 'agent:sql-reviewer', 'pi-cli');
    assert.deepEqual([faceOf(piCell), piCell.attrs['data-cell']], ['Yours', 'own-copy']);
    const gridHelp = textOf(findById(page, 'plugin-grid-info-card')!);
    assert.doesNotMatch(gridHelp, /–:\s*not active here/);
    assert.match(gridHelp, /Yours: you keep your own item of that name in that tool\./);
    assert.match(gridHelp, /–: hover or focus a dash for details\./);

    // With zero tool columns, Items grid renders without an empty Items (?) help button or card.
    setup([]);
    state.home = baseHome([]) as unknown as typeof state.home;
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: detail });
    const bEmpty = baseView([], entry);
    const swEmpty = withSwitches(bEmpty, entry, { on: false, except: [] });
    const pageEmpty = renderPage({ ...bEmpty, marketplaces: [swEmpty] }, swEmpty);
    assert.ok(findNode(pageEmpty, n => n.className.split(/\s+/).includes('plugin-grid')), 'Items grid renders with zero tool columns');
    assert.equal(findById(pageEmpty, 'plugin-grid-info'), undefined, 'no empty Items (?) button when there are no tool columns');
  });

  await t.test('active cell marker, fallback single unreadable message and truthful help, and de-stuttered row reasons', () => {
    setup(allTools);
    const detail: PluginDetail = {
      skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }],
      installed: { 'claude-cli': { version: '1.0.0', skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }], commands: [], agents: [], instructions: [] } },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [{ tool: 'claude-cli', plugin: 'rel-kit', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' }] }],
      skills: {
        tools: allTools,
        items: [{
          key: 'release-notes', name: 'release-notes',
          copies: { 'pi-cli': { hash: 'h-own' }, 'opencode-cli': { hash: 'h-plug' } },
          paths: {}, cannot: {}, fromSource: { link: 'plugin:rel-kit@team', label: 'rel-kit' },
          plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: ['opencode-cli'] },
        }],
        notices: [],
        library: { 'release-notes': { key: 'release-notes', name: 'release-notes', hash: 'h-plug', on: true, except: ['pi-cli', 'antigravity-cli'], applied: { 'opencode-cli': 'h-plug' }, source: 'plugin-rel-kit', versions: [{ hash: 'h-plug', at: '2026-12-01T00:00:00Z' }] } },
        gate: { state: 'open' },
      },
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'rel-kit', version: '1.0.0', description: 'Rel.', folder: 'plugins/rel-kit' }],
      states: {
        'rel-kit': {
          'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
          'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', off: true },
          'codex-cli': { state: 'not-installed' },
        },
      },
      items: {
        'rel-kit': {
          onNames: {},
          on: { 'opencode-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
          lines: [
            { kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: ['pi-cli', 'antigravity-cli'] },
            { kind: 'skill', key: 'orphan-item', name: 'orphan-item', state: 'linked', on: true, except: [] },
          ],
        },
      },
    };
    market.details.set('/markets/team\u0000rel-kit', { reading: false, value: detail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: ['copilot-cli', 'codex-cli'] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const hasActive = (tool: HarnessId) => cellOf(page, 'skill:release-notes', tool).className.split(/\s+/).includes('skill-switch-active');
    assert.deepEqual(allTools.map(hasActive), [true, false, false, true, true, false],
      'only active cells (On, Yours, ON switch) carry .skill-switch-active; dashes and OFF switches stay muted');
    // Each word's reason is its own card, its tool named once; the row has no (i), every switch on it can be pressed.
    assert.equal(cellCard(cellOf(page, 'skill:release-notes', 'claude-cli')), 'On in Claude Code with rel-kit. No switch for a single skill here; its box above turns rel-kit off.');
    assert.equal(cellCard(cellOf(page, 'skill:release-notes', 'copilot-cli')), 'rel-kit is off in Copilot CLI. Its box above turns the plugin on.');
    assert.equal(cellCard(cellOf(page, 'skill:release-notes', 'pi-cli')), 'Pi has its own copy of release-notes, which stays as it is.');
    assert.equal(findAll(page, n => (n.attrs.id ?? '').startsWith('pwhy-row-')).length, 0);
    // Residual fallback Its items alongside matched unified items uses its residual help copy.
    assert.match(textOf(findById(page, 'plugin-items-info-card')!), /aren’t listed in its files below\.$/);

    // Fallback Its items when files ARE listed below (e.g. commands only) appends "The plugin's own files are listed below."
    market.details.set('/markets/team\u0000cmd-kit', {
      reading: false,
      value: { ...detail, skills: [], commands: [{ name: 'run', description: 'Run.', text: '# Run', path: 'commands/run.md' }], offeredItems: [] },
    });
    const cmdEntry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'cmd-kit', version: '1.0.0', description: 'Cmd.', folder: 'plugins/cmd-kit' }],
      states: { 'cmd-kit': {} },
      items: { 'cmd-kit': { onNames: {}, on: { 'opencode-cli': 1 }, of: { 'opencode-cli': 1 }, lines: [{ kind: 'skill', key: 'orphan-item', name: 'orphan-item', state: 'linked', on: true, except: [] }] } },
    };
    const cmdB = baseView(allTools, cmdEntry);
    const cmdSw = withSwitches(cmdB, cmdEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'] });
    const cmdPage = renderPage({ ...cmdB, marketplaces: [cmdSw] }, cmdSw);
    assert.match(textOf(findById(cmdPage, 'plugin-items-info-card')!), /The plugin’s own files are listed below\.$/);

    // Fallback Its items with !detail and items.problem omits duplicate unreadable text, uses Library-copies wording, keeps specific reasons, and omits "listed below".
    const fbEntry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'broken-kit', version: '1.0.0', description: 'Broken.', folder: 'plugins/broken-kit' }],
      states: { 'broken-kit': {} },
      items: {
        'broken-kit': {
          onNames: {},
          problem: 'Its files can’t be read.',
          on: { 'opencode-cli': 1 }, of: { 'opencode-cli': 1 },
          lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: [] }],
        },
      },
    };
    market.details.set('/markets/team\u0000broken-kit', { reading: false, value: null });
    const fbB = baseView(allTools, fbEntry);
    const fbSw = withSwitches(fbB, fbEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'] });
    const fbPage = renderPage({ ...fbB, marketplaces: [fbSw] }, fbSw);
    const mutedTexts = findAll(fbPage, el => el.className.split(/\s+/).includes('plugin-muted')).map(textOf);
    assert.deepEqual(mutedTexts.filter(t => t.includes('be read')), ['The plugin’s files can’t be read. These are the copies saved in the Library.'],
      'fallback with !detail and generic items.problem prints one truthful Library-copies message');
    assert.doesNotMatch(textOf(findById(fbPage, 'plugin-items-info-card')!), /listed below/,
      'fallback without files below does not promise files below');

    const fbReasonEntry: MarketplaceView = {
      ...fbEntry,
      items: { 'broken-kit': { ...fbEntry.items!['broken-kit']!, problem: 'Its files couldn’t be read from github.com/acme/repo: offline.' } },
    };
    const fbRB = baseView(allTools, fbReasonEntry);
    const fbRSw = withSwitches(fbRB, fbReasonEntry, { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'] });
    const fbRPage = renderPage({ ...fbRB, marketplaces: [fbRSw] }, fbRSw);
    assert.deepEqual(findAll(fbRPage, el => el.className.split(/\s+/).includes('plugin-muted')).map(textOf),
      ['The plugin’s files couldn’t be read from github.com/acme/repo: offline. These are the copies saved in the Library.'],
      'fallback keeps specific unreadable reason ahead of Library-copies sentence');
  });

  await t.test('moved installed agent folds onto its listing row on the plugin page with agent wording and agreeing cells', () => {
    setup(allTools);
    const claudeDetail: PluginDetail = {
      skills: [{ name: 'notes', description: 'Notes.', text: '# Notes', path: 'skills/notes' }],
      commands: [],
      agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/new.md', file: '/markets/team/plugins/review-kit/agents/new.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [
        { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' },
        { kind: 'agent', path: 'agents/new.md', key: 'reviewer', name: 'reviewer' },
      ],
      installed: {
        'claude-cli': {
          skills: [{ name: 'notes', description: 'Notes.', text: '# Notes', path: 'skills/notes' }],
          commands: [],
          agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/old.md', file: '/tmp/c/agents/old.md' }],
          instructions: [], version: '1.0.0',
        },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        {
          tool: 'claude-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true,
          items: [
            { kind: 'skill', name: 'notes', path: 'skills/notes', description: '' },
            { kind: 'agent', name: 'reviewer', keyName: 'old', description: '' },
          ],
        },
      ],
    } as unknown as typeof state.home;
    const entry1: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'review-kit', version: '2.0.0', description: 'Review.', folder: 'plugins/review-kit' }],
      states: { 'review-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    };
    market.details.set('/markets/team\u0000review-kit', { reading: false, value: claudeDetail });
    const b1 = baseView(allTools, entry1);
    const sw1 = withSwitches(b1, entry1, { on: true, except: [] });
    let page1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    assert.equal(textOf(findById(page1, 'plugin-sec-agents')!), 'Agents (1)');
    assert.equal(textOf(findById(page1, 'pjump-plugin-sec-agents')!), 'Agents');
    const agentRows1 = findAll(page1, n => n.tag === 'li' && !!findById(n, 'pfile-0-agents-new-md'));
    assert.equal(agentRows1.length, 1);
    // Claude Code is behind, so the page's Update brings its copy in line: said by Update waiting, in the agent's words.
    assert.deepEqual([findNode(agentRows1[0]!, n => hasClass(n, 'plugin-part-differs')), findNode(agentRows1[0]!, n => hasClass(n, 'plugin-file-waits'))?.attrs.title],
      [undefined, 'In Claude Code (1.0.0) this agent sits at another path. Update above brings it to 2.0.0 in Claude Code.']);
    const claudeCell = findById(agentRows1[0]!, 'ppart-0-review-kit-agent-reviewer-claude-cli')!;
    assert.ok(claudeCell, 'moved installed Claude Code agent renders live part switch');
    assert.equal(claudeCell.attrs['aria-checked'], 'true');
    assert.doesNotMatch(textOf(page1), /Only in Claude Code|couldn’t be confirmed right now/);
    // Opening the single folded row shows both Marketplace and Claude Code's same-folder renamed path.
    findById(page1, 'pfile-0-agents-new-md')!.click();
    page1 = renderPage({ ...b1, marketplaces: [sw1] }, sw1);
    const paths1 = findAll(page1, n => n.className.split(/\s+/).includes('path-text')).map(n => n.attrs.title);
    assert.deepEqual(paths1, ['/markets/team/plugins/review-kit/agents/new.md', '/tmp/c/agents/old.md']);

    // Second case: Copilot CLI and Codex both hold moved agents/old/reviewer.md.
    setup(allTools);
    const copCodexDetail: PluginDetail = {
      ...claudeDetail,
      installed: {
        'copilot-cli': {
          skills: [], commands: [],
          agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/old/reviewer.md', file: '/tmp/g/agents/old/reviewer.md' }],
          instructions: [], version: '1.0.0',
        },
        'codex-cli': {
          skills: [], commands: [],
          agents: [{ name: 'reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/old/reviewer.md', file: '/tmp/x/agents/old/reviewer.md' }],
          instructions: [], version: '1.0.0',
        },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'copilot-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' }] },
        { tool: 'codex-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry2: MarketplaceView = {
      ...entry1,
      states: {
        'review-kit': {
          'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g' },
          'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x' },
        },
      },
    };
    market.details.set('/markets/team\u0000review-kit', { reading: false, value: copCodexDetail });
    const b2 = baseView(allTools, entry2);
    const sw2 = withSwitches(b2, entry2, { on: true, except: [] });
    const page2 = renderPage({ ...b2, marketplaces: [sw2] }, sw2);
    assert.equal(textOf(findById(page2, 'plugin-sec-agents')!), 'Agents (1)');
    assert.equal(textOf(findById(page2, 'pjump-plugin-sec-agents')!), 'Agents');
    const row2 = findNode(page2, n => n.tag === 'li' && !!findById(n, 'pfile-0-agents-new-md'))!;
    // Both are behind, so the page's Update brings their copies in line: said by Update waiting, in the agent's words.
    assert.deepEqual([findNode(row2, n => hasClass(n, 'plugin-part-differs')), findNode(row2, n => hasClass(n, 'plugin-file-waits'))?.attrs.title],
      [undefined, 'In Copilot CLI (1.0.0) and Codex (1.0.0) this agent sits at another path. Update above brings it to 2.0.0 in Copilot CLI and Codex.']);
    const copCell = findNode(row2, n => n.attrs['data-tool'] === 'copilot-cli')!;
    assert.equal(copCell.attrs['data-cell'], 'with-plugin');
    assert.equal(faceOf(copCell), 'On');
    assert.match(cellCard(copCell), /No switch for a single agent here;/);
    const codexCell = findNode(row2, n => n.attrs['data-tool'] === 'codex-cli')!;
    assert.equal(codexCell.attrs['data-cell'], 'ignored');
    assert.equal(faceOf(codexCell), '–');
    assert.doesNotMatch(textOf(page2), /Only in Copilot CLI|Only in Codex|couldn’t be confirmed right now/);
  });

  await t.test('unoffered two-path agents report another path and duplicate installed agents report duplicate name on the plugin page', () => {
    setup(allTools);
    const twoPathDetail: PluginDetail = {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      installed: {
        'claude-cli': { skills: [], commands: [], agents: [{ name: 'reviewer', description: 'V1.', text: '# V1', path: 'agents/old.md' }], instructions: [], version: '1.0.0' },
        'copilot-cli': { skills: [], commands: [], agents: [{ name: 'reviewer', description: 'V2.', text: '# V2', path: 'agents/new.md' }], instructions: [], version: '1.0.0' },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [
        { tool: 'claude-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', keyName: 'old', description: '' }] },
        { tool: 'copilot-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true, items: [{ kind: 'agent', name: 'reviewer', keyName: 'new', description: '' }] },
      ],
    } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'review-kit', version: '1.0.0', description: 'Review.', folder: 'plugins/review-kit' }],
      states: {
        'review-kit': {
          'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
          'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g' },
        },
      },
    };
    market.details.set('/markets/team\u0000review-kit', { reading: false, value: twoPathDetail });
    const b = baseView(allTools, entry);
    const sw = withSwitches(b, entry, { on: true, except: [] });
    const page = renderPage({ ...b, marketplaces: [sw] }, sw);
    const oldRow = findNode(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-agents-old-md'))!;
    const newRow = findNode(page, n => n.tag === 'li' && !!findById(n, 'pfile-0-agents-new-md'))!;
    assert.equal(findById(oldRow, 'ppart-0-review-kit-agent-reviewer-claude-cli')?.attrs['aria-checked'], 'true');
    const copOnOld = findNode(oldRow, n => n.attrs['data-tool'] === 'copilot-cli')!;
    assert.equal(copOnOld.attrs['data-cell'], 'not-in-copy');
    assert.equal(cellCard(copOnOld), 'In Copilot CLI it sits at another path.');
    assert.equal(findNode(newRow, n => n.attrs['data-tool'] === 'copilot-cli')!.attrs['data-cell'], 'with-plugin');
    const claudeOnNew = findNode(newRow, n => n.attrs['data-tool'] === 'claude-cli')!;
    assert.equal(claudeOnNew.attrs['data-cell'], 'not-in-copy');
    assert.equal(cellCard(claudeOnNew), 'In Claude Code it sits at another path.');

    // Duplicate installed agents named reviewer in Claude Code beside listing agents/reviewer.md.
    const dupDetail: PluginDetail = {
      skills: [], commands: [],
      agents: [{ name: 'reviewer', description: 'Rev.', text: '# Rev', path: 'agents/reviewer.md' }],
      instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'agent', path: 'agents/reviewer.md', key: 'reviewer', name: 'reviewer' }],
      installed: {
        'claude-cli': {
          skills: [], commands: [],
          agents: [
            { name: 'reviewer', description: 'V1.', text: '# V1', path: 'agents/v1/reviewer.md' },
            { name: 'reviewer', description: 'V2.', text: '# V2', path: 'agents/v2/reviewer.md' },
          ],
          instructions: [], version: '1.0.0',
        },
      },
    };
    state.home = {
      ...baseHome(allTools),
      pluginItems: [{
        tool: 'claude-cli', plugin: 'review-kit', marketName: 'team', version: '1.0.0', listed: true,
        items: [
          { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' },
          { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' },
        ],
      }],
    } as unknown as typeof state.home;
    const dupEntry: MarketplaceView = { ...entry, states: { 'review-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } } };
    market.details.set('/markets/team\u0000review-kit', { reading: false, value: dupDetail });
    const bDup = baseView(allTools, dupEntry);
    const swDup = withSwitches(bDup, dupEntry, { on: true, except: [] });
    const pageDup = renderPage({ ...bDup, marketplaces: [swDup] }, swDup);
    const listingRow = findNode(pageDup, n => n.tag === 'li' && !!findById(n, 'pfile-0-agents-reviewer-md'))!;
    const dupCell = findNode(listingRow, n => n.attrs['data-tool'] === 'claude-cli')!;
    assert.equal(dupCell.attrs['data-cell'], 'not-known');
    assert.equal(cellCard(dupCell), 'Claude Code’s installed copy has more than one agent named “reviewer”.');
    assert.match(textOf(findNode(listingRow, n => n.className.split(/\s+/).includes('info-card'))!), /Claude Code’s installed copy has more than one agent named “reviewer”\./);
  });
});

test('Opening a plugin file preview settles on direct open and viewport tighten without yanking deep scroll', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const { makeElement } = await import('./domstub.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'release-helper', version: '1.0.0', description: 'Helper.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': {} },
  };
  market.details.set('/markets/team\u0000release-helper', {
    reading: false,
    value: {
      skills: [{ name: 'release-notes', description: 'Notes.', text: '# Release notes\nLine 2\nLine 3\nLine 4', path: 'skills/release-notes' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }],
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry);
  const view = { ...base, marketplaces: [sw] };
  const scroller = makeElement('div');
  scroller.id = 'plugins-scroll';
  scroller.className = 'scroll';
  let viewHeight = 700, viewWidth = 1000, headHeight = 36, btnDocTop = 360, fileDocBottom = 860;
  const bindRects = (root: FakeNode) => {
    scroller.replaceChildren(root);
    renderedRoot = scroller;
    (scroller as unknown as { clientHeight: number }).clientHeight = viewHeight;
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: viewHeight, height: viewHeight, width: viewWidth } as { top: number; bottom: number; height: number });
    const grid = findNode(root, el => el.className.split(/\s+/).includes('plugin-grid'));
    const head = findNode(root, el => el.className.split(/\s+/).includes('plugin-grid-head'));
    if (grid && head) {
      const origQ = grid.querySelector.bind(grid);
      grid.querySelector = sel => (sel === ':scope > .plugin-grid-head' ? head : origQ(sel));
      head.getBoundingClientRect = () => ({ top: 0, bottom: headHeight, height: headHeight });
    }
    const btn = findById(root, 'pfile-0-skills-release-notes');
    if (btn) btn.getBoundingClientRect = () => ({ top: btnDocTop - scroller.scrollTop, bottom: btnDocTop + 40 - scroller.scrollTop, height: 40 });
    const file = findNode(root, el => el.className.split(/\s+/).includes('plugin-file'));
    if (file) file.getBoundingClientRect = () => ({ top: btnDocTop + 44 - scroller.scrollTop, bottom: fileDocBottom - scroller.scrollTop, height: fileDocBottom - btnDocTop - 44 });
  };
  const redraw = () => { const p = pluginPage(view, sw, 0, sw.plugins[0]!) as unknown as FakeNode; bindRects(p); return p; };
  const origQuerySelector = document.querySelector;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancelRaf = globalThis.cancelAnimationFrame;
  const origComputed = (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
  let rafSeq = 0;
  const rafs = new Map<number, () => void>();
  (document as unknown as { querySelector: (sel: string) => unknown }).querySelector = (sel: string) =>
    (sel === '.plugin-page' ? findNode(scroller, el => el.className.split(/\s+/).includes('plugin-page')) ?? null : null);
  (globalThis as unknown as { requestAnimationFrame: (fn: () => void) => number }).requestAnimationFrame = fn => { const id = ++rafSeq; rafs.set(id, fn); return id; };
  (globalThis as unknown as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame = id => { rafs.delete(id); };
  (globalThis as unknown as { getComputedStyle: (el: FakeNode) => { position: string } }).getComputedStyle = el =>
    ({ position: el.className.split(/\s+/).includes('plugin-grid-head') ? 'sticky' : 'static' });
  const flushRafs = () => { for (const [id, fn] of [...rafs.entries()]) { rafs.delete(id); fn(); } };
  setRenderer(redraw);
  try {
    redraw();
    scroller.scrollTop = 100;
    // Open at tall viewport (height 700): file bottom 860 - 100 = 760 > 692, btn top = 260 > topBound 44 -> scrolls down by 68 to 168.
    findById(scroller, 'pfile-0-skills-release-notes')!.click();
    assert.equal(scroller.scrollTop, 168, 'initial open scrolls minimally to reveal full .plugin-file');
    runAfterLayout();
    flushRafs();
    assert.equal(scroller.scrollTop, 168, 'no redundant jump when viewport size has not tightened');

    // Tighten viewport from 700 to 440 (e.g. 1316×822 -> 860×560): deferred rAF settles scroll down to keep btn >= topBound and reveal preview.
    viewHeight = 440;
    runAfterLayout();
    assert.ok(rafs.size > 0, 'viewport tighten schedules deferred settle after scroll restoration');
    flushRafs();
    const topBound = headHeight + 8;
    const btnTopAfterTighten = btnDocTop - scroller.scrollTop;
    assert.equal(btnTopAfterTighten, topBound, 'tighten scrolls preview up cleanly to sticky head bound');
    assert.equal(scroller.scrollTop, btnDocTop - topBound);

    // User scrolls deep inside preview (btn top < topBound), then viewport tightens further: scrollTop must NOT jump upward.
    scroller.scrollTop = 520;
    viewHeight = 360;
    runAfterLayout();
    flushRafs();
    assert.equal(scroller.scrollTop, 520, 'deep-scrolled preview is never yanked back up on viewport tighten');

    // Visible trigger whose document offset drops during viewport shrink (e.g. @media max-height: 600px tightening blocks above .plugin-grid) stays cleanly below sticky head.
    scroller.scrollTop = 316; // btn top = 44 === topBound
    viewHeight = 740; viewWidth = 1100;
    runAfterLayout();
    flushRafs();
    btnDocTop = 314; fileDocBottom = 854; // 46px reclaimed above .plugin-grid
    viewHeight = 480; viewWidth = 804;
    runAfterLayout();
    flushRafs();
    assert.equal(btnDocTop - scroller.scrollTop, topBound, 'shrinking blocks above a visible open trigger keeps it below sticky head');
    btnDocTop = 360; fileDocBottom = 900;

    // Direct open while trigger is tucked under sticky head scrolls upward cleanly.
    findById(scroller, 'pfile-close-0-skills-release-notes')!.click();
    viewHeight = 440;
    scroller.scrollTop = 340; // btn top = 20 < topBound 44
    findById(scroller, 'pfile-0-skills-release-notes')!.click();
    assert.equal(btnDocTop - scroller.scrollTop, topBound, 'direct open recovers a trigger tucked under sticky head');

    // Open reader scrolled completely below the viewport (user scrolled back up to Whole plugin): tightening viewport preserves scrollTop.
    btnDocTop = 900; fileDocBottom = 1400;
    viewHeight = 700; viewWidth = 1000;
    scroller.scrollTop = 0;
    runAfterLayout();
    flushRafs();
    assert.equal(scroller.scrollTop, 0, 'baseline at Whole plugin before resize');
    viewHeight = 440; viewWidth = 860;
    runAfterLayout();
    flushRafs();
    assert.equal(scroller.scrollTop, 0, 'tightening viewport leaves scrollTop untouched when open reader is completely below viewport');

    // Open reader scrolled completely above the viewport: tightening viewport preserves scrollTop too.
    scroller.scrollTop = 1500;
    runAfterLayout();
    flushRafs();
    viewHeight = 360; viewWidth = 760;
    runAfterLayout();
    flushRafs();
    assert.equal(scroller.scrollTop, 1500, 'tightening viewport leaves scrollTop untouched when open reader is completely above viewport');
  } finally {
    setRenderer(() => {});
    (document as unknown as { querySelector: typeof origQuerySelector }).querySelector = origQuerySelector;
    (globalThis as unknown as { requestAnimationFrame: typeof origRaf }).requestAnimationFrame = origRaf;
    (globalThis as unknown as { cancelAnimationFrame: typeof origCancelRaf }).cancelAnimationFrame = origCancelRaf;
    if (origComputed === undefined) delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
    else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = origComputed;
    afterPluginPageDrawn();
  }
});

test('Switching copy selector on an earlier open preview updates which reader viewport tightening tracks', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const { makeElement } = await import('./domstub.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:rel@team', label: 'plugin rel', removed: false };
  const makeLib = (key: string) => ({
    key, name: key, hash: `h-${key}`, on: true, except: [], applied: { 'pi-cli': `h-${key}` }, source: 'plugin-rel',
    versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }],
  });
  const makeRow = (key: string) => ({
    key, name: key, copies: { 'pi-cli': { hash: `h-${key}`, at: 1 } },
    paths: { 'pi-cli': `/tmp/h/.pi/agent/skills/${key}` }, hashes: { 'pi-cli': `h-${key}` },
    cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli'] },
  });
  state.home = {
    ...baseHome(tools), readId: 31,
    skills: { tools, items: [makeRow('first-skill'), makeRow('second-skill')], notices: [], library: { 'first-skill': makeLib('first-skill'), 'second-skill': makeLib('second-skill') }, gate: { state: 'open' } },
  } as unknown as typeof state.home;
  api.skillVersionFile = async (key: unknown) => ({ files: ['SKILL.md'], text: `Library body for ${String(key)}` });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Rel.', folder: 'plugins/rel' }],
    states: { rel: {} },
    items: {
      rel: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'first-skill', name: 'first-skill', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'second-skill', name: 'second-skill', state: 'linked', on: true, except: [] },
        ],
        on: { 'pi-cli': 2 }, of: { 'pi-cli': 2 },
      },
    },
  };
  market.details.set('/markets/team\u0000rel', {
    reading: false,
    value: {
      skills: [
        { name: 'first-skill', description: 'First.', text: '# First', path: 'skills/first-skill' },
        { name: 'second-skill', description: 'Second.', text: '# Second', path: 'skills/second-skill' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: ['first-skill', 'second-skill'].map(k => ({ kind: 'skill', path: `skills/${k}`, key: k, name: k })),
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [sw] };
  const scroller = makeElement('div');
  scroller.id = 'plugins-scroll';
  scroller.className = 'scroll';
  let viewHeight = 700, viewWidth = 1000;
  const headHeight = 36;
  const geom: Record<string, { btn: number; bottom: number }> = {
    'pfile-0-skills-first-skill': { btn: 260, bottom: 700 },
    'pfile-0-skills-second-skill': { btn: 900, bottom: 1360 },
  };
  const bindRects = (root: FakeNode) => {
    scroller.replaceChildren(root);
    renderedRoot = scroller;
    (scroller as unknown as { clientHeight: number }).clientHeight = viewHeight;
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: viewHeight, height: viewHeight, width: viewWidth } as { top: number; bottom: number; height: number });
    const grid = findNode(root, el => el.className.split(/\s+/).includes('plugin-grid'));
    const head = findNode(root, el => el.className.split(/\s+/).includes('plugin-grid-head'));
    if (grid && head) {
      const origQ = grid.querySelector.bind(grid);
      grid.querySelector = sel => (sel === ':scope > .plugin-grid-head' ? head : origQ(sel));
      head.getBoundingClientRect = () => ({ top: 0, bottom: headHeight, height: headHeight });
    }
    for (const [id, box] of Object.entries(geom)) {
      const btn = findById(root, id);
      if (btn) {
        btn.getBoundingClientRect = () => ({ top: box.btn - scroller.scrollTop, bottom: box.btn + 40 - scroller.scrollTop, height: 40 });
        const file = findById(root, id.replace('pfile-', 'pfile-preview-'));
        if (file) file.getBoundingClientRect = () => ({ top: box.btn + 44 - scroller.scrollTop, bottom: box.bottom - scroller.scrollTop, height: box.bottom - box.btn - 44 });
      }
    }
  };
  const redraw = () => { const p = pluginPage(view, sw, 0, sw.plugins[0]!) as unknown as FakeNode; bindRects(p); return p; };
  const origQuerySelector = document.querySelector;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancelRaf = globalThis.cancelAnimationFrame;
  const origComputed = (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
  let rafSeq = 0;
  const rafs = new Map<number, () => void>();
  (document as unknown as { querySelector: (sel: string) => unknown }).querySelector = (sel: string) =>
    (sel === '.plugin-page' ? findNode(scroller, el => el.className.split(/\s+/).includes('plugin-page')) ?? null : null);
  (globalThis as unknown as { requestAnimationFrame: (fn: () => void) => number }).requestAnimationFrame = fn => { const id = ++rafSeq; rafs.set(id, fn); return id; };
  (globalThis as unknown as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame = id => { rafs.delete(id); };
  (globalThis as unknown as { getComputedStyle: (el: FakeNode) => { position: string } }).getComputedStyle = el =>
    ({ position: el.className.split(/\s+/).includes('plugin-grid-head') ? 'sticky' : 'static' });
  const flushRafs = () => { for (const [id, fn] of [...rafs.entries()]) { rafs.delete(id); fn(); } };
  setRenderer(redraw);
  try {
    redraw();
    // Open first-skill, then second-skill (second-skill becomes lastOpenedFileId).
    findById(scroller, 'pfile-0-skills-first-skill')!.click();
    findById(scroller, 'pfile-0-skills-second-skill')!.click();
    // Scroll back up so first-skill is visible (260..700 -> in view at scrollTop 100: 160..600) while second-skill is offscreen below.
    scroller.scrollTop = 100;
    runAfterLayout();
    flushRafs();
    // Switch copy selector on first-skill to Library copy -> resize must now track first-skill!
    const sel = findById(scroller, 'pfile-copy-0-skills-first-skill')!;
    (sel as unknown as { onchange?: (e: { target: { value: string } }) => void }).onchange!({ target: { value: 'library' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    scroller.scrollTop = 100;
    runAfterLayout();
    flushRafs();
    viewHeight = 440;
    runAfterLayout();
    flushRafs();
    const topBound = headHeight + 8;
    assert.equal(geom['pfile-0-skills-first-skill']!.btn - scroller.scrollTop, topBound, 'copy-selector interaction updates resize tracking to the interacted reader');
  } finally {
    setRenderer(() => {});
    delete api.skillVersionFile;
    (document as unknown as { querySelector: typeof origQuerySelector }).querySelector = origQuerySelector;
    (globalThis as unknown as { requestAnimationFrame: typeof origRaf }).requestAnimationFrame = origRaf;
    (globalThis as unknown as { cancelAnimationFrame: typeof origCancelRaf }).cancelAnimationFrame = origCancelRaf;
    if (origComputed === undefined) delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
    else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = origComputed;
    afterPluginPageDrawn();
  }
});

test('Update-waiting unified rows leave their waiting to Update waiting after the name, fold Library copy into the single file reader with one Escape owner, and keep fallback Its items independent', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:rel@team', label: 'plugin rel', removed: false };
  const makeLib = (key: string, extra: Record<string, unknown> = {}) => ({
    key, name: key, hash: `h-${key}`, on: true, except: [], applied: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` }, source: 'plugin-rel',
    versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }], ...extra,
  });
  const makeRow = (key: string, extra: Record<string, unknown> = {}) => ({
    key, name: key, copies: { 'pi-cli': { hash: `h-${key}`, at: 1 }, 'opencode-cli': { hash: `h-${key}`, at: 1 } },
    paths: { 'pi-cli': `/tmp/h/.pi/agent/skills/${key}`, 'opencode-cli': `/tmp/h/.config/opencode/skills/${key}` },
    hashes: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` },
    cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli', 'opencode-cli'] },
    ...extra,
  });
  state.home = {
    ...baseHome(tools),
    readId: 21,
    snapshots: [
      { harness: 'claude-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.claude', skills: [], issues: [] },
      { harness: 'pi-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.pi', skills: [{ folder: 'release-notes', directory: '/tmp/h/.pi/agent/skills/release-notes', realDirectory: '/tmp/h/.pi/agent/skills/release-notes' }], issues: [] },
      { harness: 'opencode-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.config/opencode', skills: [], issues: [] },
    ],
    skills: {
      tools,
      items: [
        makeRow('release-notes', { edited: ['pi-cli'], hashes: { 'pi-cli': 'h-edited-pi', 'opencode-cli': 'h-release-notes' } }),
        makeRow('single-copy'),
        makeRow('staged-only'),
        makeRow('off-waiting'),
        makeRow('residual-gone'),
      ],
      notices: [],
      library: {
        'release-notes': makeLib('release-notes'),
        'single-copy': makeLib('single-copy'),
        'staged-only': makeLib('staged-only', { stagedByPutOnly: true }),
        'off-waiting': makeLib('off-waiting', { on: false }),
        'del-skill': { ...makeLib('del-skill'), on: false, deleted: true },
        'residual-gone': { ...makeLib('residual-gone'), on: false, source: undefined },
      },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  api.skillVersionFile = async (key: unknown) => ({ files: ['SKILL.md', 'extra.md'], text: `Library body for ${String(key)}` });
  api.skillFoundFile = async (key: unknown) => ({ files: ['SKILL.md', 'extra.md'], text: `Edited Pi body for ${String(key)}`, directory: `/tmp/h/.pi/agent/skills/${String(key)}` });

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '2.0.0', description: 'Rel.', folder: 'plugins/rel' }],
    states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: {
      rel: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'update', on: true, except: [] },
          { kind: 'skill', key: 'single-copy', name: 'single-copy', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'staged-only', name: 'staged-only', state: 'linked', on: true, except: [], stagedByPutOnly: true },
          { kind: 'skill', key: 'off-waiting', name: 'off-waiting', state: 'update', on: false, except: [] },
          { kind: 'skill', key: 'del-skill', name: 'del-skill', state: 'deleted' },
          { kind: 'skill', key: 'residual-gone', name: 'residual-gone', state: 'removed' },
        ],
        on: { 'pi-cli': 2, 'opencode-cli': 2 }, of: { 'pi-cli': 2, 'opencode-cli': 2 }, ready: true,
      },
    },
  };
  market.details.set('/markets/team\u0000rel', {
    reading: false,
    value: {
      skills: [
        { name: 'release-notes', description: 'Notes.', text: '# Notes v2', path: 'skills/release-notes' },
        { name: 'single-copy', description: 'Single.', text: '# Single', path: 'skills/single-copy' },
        { name: 'staged-only', description: 'Staged.', text: '# Staged', path: 'skills/staged-only' },
        { name: 'off-waiting', description: 'Off.', text: '# Off v2', path: 'skills/off-waiting' },
        { name: 'del-skill', description: 'Del.', text: '# Del', path: 'skills/del-skill' },
        { name: 'unlinked-skill', description: 'Unlinked.', text: '# Unlinked', path: 'skills/unlinked-skill' },
      ],
      installed: {
        'claude-cli': {
          version: '1.0.0',
          skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes v1', path: 'skills/release-notes' }],
          commands: [], agents: [], instructions: [],
        },
      },
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '2.0.0', offered: true,
      offeredItems: ['release-notes', 'single-copy', 'staged-only', 'off-waiting', 'del-skill', 'unlinked-skill'].map(k => ({ kind: 'skill', path: `skills/${k}`, key: k, name: k })),
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [sw] };
  const redraw = () => renderPage(view, sw);
  setRenderer(redraw);
  try {
    let page = redraw();
    const rowOf = (k: string) => findNode(page, el => el.attrs['data-key'] === `skill:${k}`)!;

    // Mixed update on release-notes: no "An update is ready" note, Update waiting naming both places the page's Update writes for it, zero .row-file-btn on unified row.
    const rnRow = rowOf('release-notes');
    const waitsTitle = (row: FakeNode) => findNode(row, el => hasClass(el, 'plugin-file-waits'))?.attrs.title;
    assert.equal(findNode(rnRow, el => el.className.split(/\s+/).includes('plugin-part-note')), undefined, 'update-waiting row omits redundant An update is ready when Update waiting says it');
    assert.equal(findNode(rnRow, el => el.className.split(/\s+/).includes('row-file-btn')), undefined, 'unified row has zero .row-file-btn controls');
    assert.equal(waitsTitle(rnRow), 'Claude Code (1.0.0) differs from the marketplace’s copy. An update is ready for its Library copy. Update above brings it to 2.0.0 in Claude Code and the Library.');

    // Off update-waiting row omits both redundant "An update is ready" and bare "Off" (tool columns show state); its Update waiting names the Library alone.
    const offRow = rowOf('off-waiting');
    assert.equal(findNode(offRow, el => el.className.split(/\s+/).includes('plugin-part-note')), undefined);
    assert.equal(waitsTitle(offRow), 'An update is ready for its Library copy. Update above brings it to 2.0.0 in the Library.');

    // Whole-only plan (items.ready = false): the page's Update reads no items, so the line says only what waits, and Update waiting names Claude Code alone.
    const wholeOnlyEntry: MarketplaceView = { ...sw, items: { rel: { ...sw.items!.rel!, ready: undefined } } };
    const wholeOnlyPage = renderPage({ ...base, marketplaces: [wholeOnlyEntry] }, wholeOnlyEntry);
    const wholeOnlyRn = findNode(wholeOnlyPage, el => el.attrs['data-key'] === 'skill:release-notes')!;
    assert.equal(textOf(findNode(wholeOnlyRn, el => el.className.split(/\s+/).includes('plugin-part-note'))!), 'An update is ready');
    assert.equal(waitsTitle(wholeOnlyRn), 'Claude Code (1.0.0) differs from the marketplace’s copy. Update above brings it to 2.0.0 in Claude Code.');

    // Open single [📄] reader on release-notes (2 plugin copies -> "Plugin copies" + "Library copy", includes chevron icon).
    page = redraw();
    findById(page, 'pfile-0-skills-release-notes')!.click();
    page = renderedRoot!;
    const stickyTitleOf = (root: FakeNode, previewId: string) =>
      textOf(findNode(findById(root, previewId)!, el => el.className.split(/\s+/).includes('plugin-file-sticky-title'))!);
    assert.equal(stickyTitleOf(page, 'pfile-preview-0-skills-release-notes'), 'release-notes: SKILL.md', 'Plugin copy sticky header includes filename');
    const selectWrap = findNode(page, el => el.className.split(/\s+/).includes('plugin-file-copy-select'))!;
    assert.ok(selectWrap, 'opened linked unified reader shows copy selector');
    assert.ok(findNode(selectWrap, el => el.tag === 'svg' && el.className.includes('icon')), 'custom select includes chevron icon');
    const selectEl = findById(selectWrap, 'pfile-copy-0-skills-release-notes')!;
    assert.deepEqual(findAll(selectEl, el => el.tag === 'option').map(o => [(o as unknown as { value?: string }).value, textOf(o), 'selected' in o.attrs]),
      [['plugin', 'Plugin copies', true], ['library', 'Library copy', false]]);

    // Switch selector to Library copy: embedded filePanel renders inside #pfile-preview-*, no inner close button, distinct nested holder chooser aria-label, and outer sticky title drops SKILL.md so tab switches never contradict it.
    (selectEl as unknown as { onchange?: (e: { target: { value: string } }) => void }).onchange!({ target: { value: 'library' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    const preview = findById(page, 'pfile-preview-0-skills-release-notes')!;
    assert.equal(stickyTitleOf(page, 'pfile-preview-0-skills-release-notes'), 'release-notes', 'Library copy sticky title shows only skill name');
    const panel = findById(preview, 'file-panel-plugins')!;
    assert.ok(panel, 'Library copy renders inside #pfile-preview-*');
    assert.equal(findNode(panel, el => el.className.split(/\s+/).includes('file-open-head')), undefined, 'embedded Library panel removes duplicate .file-open-head');
    assert.equal(findNode(panel, el => (el.attrs.id ?? '').startsWith('file-close-')), undefined, 'embedded Library panel has no inner close button');
    const stickyControls = findNode(preview, el => el.className.split(/\s+/).includes('plugin-file-sticky-controls'))!;
    const nestedChooser = findAll(stickyControls, el => el.tag === 'select').find(el => el.attrs.id !== 'pfile-copy-0-skills-release-notes');
    assert.ok(nestedChooser, 'differing live copy lifts nested holder chooser into sticky controls');
    assert.notEqual(nestedChooser!.attrs['aria-label'], findById(preview, 'pfile-copy-0-skills-release-notes')!.attrs['aria-label'], 'nested chooser uses distinct accessible name');
    const tabs = findAll(preview, el => el.attrs.role === 'tab');
    assert.equal(tabs.length, 2, 'multi-file skill tabs preserved inside embedded panel');
    tabs[1]!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    assert.equal(stickyTitleOf(page, 'pfile-preview-0-skills-release-notes'), 'release-notes', 'selecting second file tab in Library copy never contradicts outer sticky title');

    // Escape returns from Library copy to Plugin copy and focuses the copy selector, restoring "<skill>: SKILL.md".
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false });
    page = renderedRoot!;
    assert.equal(findById(page, 'file-panel-plugins'), undefined, 'Escape exits Library copy back to Plugin copy');
    assert.ok(findById(page, 'pfile-preview-0-skills-release-notes'), 'Escape keeps the outer preview open on Plugin copy');
    assert.equal(stickyTitleOf(page, 'pfile-preview-0-skills-release-notes'), 'release-notes: SKILL.md', 'returning to Plugin copy restores filename in sticky title');
    assert.ok(findById(page, 'pfile-copy-0-skills-release-notes')!.focused > 0, 'Escape focuses the copy selector');

    // Switch back to Library copy, then close via outer × -> clears Library file state and returns focus to pfile-*, reopening starts on Plugin copy.
    (findById(page, 'pfile-copy-0-skills-release-notes') as unknown as { onchange?: (e: { target: { value: string } }) => void }).onchange!({ target: { value: 'library' } });
    await new Promise(resolve => setTimeout(resolve, 0));
    page = renderedRoot!;
    assert.ok(findById(page, 'file-panel-plugins'));
    findById(page, 'pfile-close-0-skills-release-notes')!.click();
    page = renderedRoot!;
    assert.equal(findById(page, 'pfile-preview-0-skills-release-notes'), undefined);
    assert.equal(findById(page, 'file-panel-plugins'), undefined);
    assert.ok(findById(page, 'pfile-0-skills-release-notes')!.focused > 0, 'outer × returns focus to row trigger');
    findById(page, 'pfile-0-skills-release-notes')!.click();
    page = renderedRoot!;
    assert.equal(findById(page, 'file-panel-plugins'), undefined, 'reopening starts cleanly on Plugin copy');
    findById(page, 'pfile-close-0-skills-release-notes')!.click();

    // 1 plugin copy -> "Plugin copy"; deleted -> "Last kept Library copy"; staged-only & unlinked -> no copy selector.
    for (const [key, expected] of [
      ['single-copy', ['Plugin copy', 'Library copy']],
      ['del-skill', ['Plugin copy', 'Last kept Library copy']],
      ['staged-only', null],
      ['unlinked-skill', null],
    ] as const) {
      findById(renderedRoot!, `pfile-0-skills-${key}`)!.click();
      const sel = findById(renderedRoot!, `pfile-copy-0-skills-${key}`);
      assert.deepEqual(sel ? findAll(sel, el => el.tag === 'option').map(textOf) : null, expected, `copy selector options for ${key}`);
      findById(renderedRoot!, `pfile-close-0-skills-${key}`)!.click();
    }

    // Residual fallback Its items row still keeps its own .row-file-btn and non-embedded close button.
    const fallback = findNode(renderedRoot!, el => el.className.includes('plugin-items-section'))!;
    const residualBtn = findById(fallback, 'file-skills-residual-gone')!;
    assert.ok(residualBtn, 'residual fallback row keeps its own .row-file-btn');
    residualBtn.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const residualPanel = findById(renderedRoot!, 'file-panel-plugins')!;
    assert.ok(findById(residualPanel, 'file-close-skills-residual-gone'), 'residual fallback panel keeps its own close button');
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false });

    // CSS assertions: Open in the Library (in an opened row's reader head) in the page's link colour (.inline-link's; no colour of its
    // own, none on hover or focus) + wrapping track-constrained row buttons (Replace <Tool>’s copy with the plugin’s).
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const linkRules = [...css.matchAll(/([^{}]*\.plugin-file-sticky-controls\s*>\s*\.plugin-part-link[^{}]*)\{([^}]*)\}/g)].map(([, selector, body]) => [selector!.trim(), body!.trim()]);
    assert.deepEqual(linkRules.filter(([, body]) => /(^|;|\s)color:/.test(body!)), [], 'Open in the Library takes .inline-link’s colour');
    assert.ok(linkRules.some(([selector, body]) => /:focus-visible/.test(selector!) && /text-decoration:\s*underline/.test(body!)), 'keyboard focus underlines it');
    assert.match(css, /\.plugin-part-actions\s*>\s*\.btn\s*\{[^}]*white-space:\s*normal/);
    assert.doesNotMatch(css, /\.plugin-part-differs\s*>\s*\.btn/, 'no rule is left for an Update in the differs line');
  } finally {
    setRenderer(() => {});
    delete api.skillVersionFile;
    delete api.skillFoundFile;
    afterPluginPageDrawn();
  }
});

test('Hooks-only plugin page shows Hooks only wording in item-only tools across Off, kept-out, unrecorded, projected notIn, and loaded remote detail, while non-exclusive plugins keep truthful wording', async () => {
  const { notInWhy } = await import('../src/pluginstatus.ts');
  const { componentsFrom } = await import('../src/pluginoutcomes.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const hooksComp = { skills: 0, commands: 0, agents: 0, hooks: true, hooksOnly: true, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: ['claude-cli' as HarnessId], startHooksIn: ['claude-cli' as HarnessId], promptHooksIn: [], sessionTextHooks: ['claude-cli' as HarnessId] };
  const hook = { declaredIn: '/m/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } };
  const renderState = (opts: { swEntry?: { on: boolean; except: HarnessId[] }; withCatalogComp?: boolean; catalogComp?: typeof hooksComp | ReturnType<typeof componentsFrom>; detail?: PluginDetail; notIn?: MarketplaceView['items'] }) => {
    setup(tools);
    const catalogComp = opts.withCatalogComp === false ? undefined : (opts.catalogComp ?? hooksComp);
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'sprint-brief', version: '1.0.0', description: 'Brief.', folder: opts.withCatalogComp === false ? undefined : 'plugins/sprint-brief', ...(catalogComp ? { components: catalogComp } : {}) }],
      states: { 'sprint-brief': {} },
      ...(opts.notIn ? { items: opts.notIn } : {}),
    };
    if (opts.detail) market.details.set('/markets/team\u0000sprint-brief', { reading: false, value: opts.detail });
    const base = baseView(tools, entry);
    const sw: MarketplaceView = {
      ...entry,
      switches: {
        'sprint-brief': {
          ...(opts.swEntry ? { entry: opts.swEntry } : {}),
          tools: Object.fromEntries(tools.map(tool => [tool, owedTo(opts.swEntry, tool, toolNow(base, entry, 'sprint-brief', tool, catalogComp, false), tools)])),
        },
      },
    };
    const page = renderPage({ ...base, marketplaces: [sw] }, sw);
    // Each tool's line in the plugin row's (i), without the tool's name that leads it.
    const named = { 'pi-cli': 'Pi', 'opencode-cli': 'OpenCode', 'antigravity-cli': 'Antigravity' } as const;
    return Object.fromEntries((['pi-cli', 'opencode-cli', 'antigravity-cli'] as const).map(tool => {
      const line = cardLines(page, 'pwhy-whole-0-sprint-brief').find(each => each.startsWith(named[tool])) ?? '';
      const boxBtn = findById(wholeCellOf(page, tool)!, `pbox-0-sprint-brief-${tool}`)!;
      return [tool, { text: line.replace(`${named[tool]}: `, ''), tip: boxBtn.attrs.title }];
    }));
  };
  const expected = {
    'pi-cli': { text: 'Hooks only; Pi takes no plugins.', tip: 'Hooks only; Pi takes no plugins.' },
    'opencode-cli': { text: 'Hooks only; OpenCode takes no plugins.', tip: 'Hooks only; OpenCode takes no plugins.' },
    'antigravity-cli': { text: 'Hooks only; Antigravity takes no plugins.', tip: 'Hooks only; Antigravity takes no plugins.' },
  };
  const pureDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [hook],
    hooksByTool: { 'claude-cli': [hook] }, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  };

  assert.deepEqual(renderState({ swEntry: { on: false, except: [] } }), expected, 'Off hooks-only plugin');
  assert.deepEqual(renderState({ swEntry: { on: true, except: ['pi-cli', 'opencode-cli', 'antigravity-cli'] } }), expected, 'kept-out hooks-only plugin');
  assert.deepEqual(renderState({}), expected, 'unrecorded hooks-only plugin');
  assert.deepEqual(renderState({
    swEntry: { on: true, except: [] },
    notIn: {
      'sprint-brief': {
        onNames: {},
        lines: [], on: { 'pi-cli': 0, 'opencode-cli': 0, 'antigravity-cli': 0 }, of: { 'pi-cli': 0, 'opencode-cli': 0, 'antigravity-cli': 0 },
        notIn: {
          'pi-cli': { reasons: notInWhy('pi-cli', 'sprint-brief', []), tickHelps: false },
          'opencode-cli': { reasons: notInWhy('opencode-cli', 'sprint-brief', []), tickHelps: false },
          'antigravity-cli': { reasons: notInWhy('antigravity-cli', 'sprint-brief', []), tickHelps: false },
        },
      },
    },
  }), expected, 'recorded wanted hooks-only plugin with projected generic notIn');
  assert.deepEqual(renderState({ withCatalogComp: false, detail: pureDetail }), expected, 'remote hooks-only plugin once detail loads');

  // Hooks + language server must NOT over-claim "Hooks only" either from remote detail or from catalog components pre-detail.
  const lspDetail: PluginDetail = { ...pureDetail, lspServers: ['pyright'] };
  for (const [label, res] of [
    ['remote detail', renderState({ withCatalogComp: false, detail: lspDetail })],
    ['catalog components pre-detail', renderState({ catalogComp: componentsFrom(lspDetail) })],
  ] as const) {
    assert.doesNotMatch(res['pi-cli'].text, /^Hooks only;/, `${label}: hooks + language server does not over-claim Hooks only`);
    assert.doesNotMatch(res['pi-cli'].text, /\(hooks\)/, `${label}: hooks + language server does not say (hooks) alone`);
    assert.match(res['pi-cli'].text, /sprint-brief has no skill, agent or MCP server/);
  }
});

test('Plugin page renders a not-known dash (no live switch) for an On plugin-linked item when a tool is unreadable (resolveLinked -> toolSwitch -> linkedLook)', () => {
  const tools: HarnessId[] = ['pi-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:trio@team', label: 'plugin trio', removed: false };
  const draftOn = { key: 'draft', name: 'draft', hash: 'h-draft', on: true, except: [], applied: { 'pi-cli': 'h-draft' }, source: 'plugin-trio', versions: [{ hash: 'h-draft', at: '2026-11-28T00:00:00Z' }] };
  const reason = 'Pi’s skills folder couldn’t be read just now.';
  state.home = {
    ...baseHome(tools),
    readId: 20,
    skills: {
      tools,
      items: [{ key: 'draft', name: 'draft', copies: {}, paths: {}, cannot: {}, unseen: { 'pi-cli': reason }, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }],
      notices: [],
      library: { draft: draftOn },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'trio', version: '1.0.0', description: 'Trio', folder: 'plugins/trio' }],
    states: { trio: {} },
    items: { trio: { onNames: {}, lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 0 }, of: { 'pi-cli': 1 } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);
  assert.equal(findById(page, 'pitem-0-trio-pi-cli-skill-draft'), undefined, 'unreadable linked tool renders no live switch');
  const cell = findNode(page, n => n.attrs['data-tool'] === 'pi-cli' && n.attrs['data-cell'] === 'not-known')!;
  assert.ok(cell, 'unreadable linked tool renders a not-known dash cell');
  assert.equal(faceOf(cell), '–');
  assert.equal(cellCard(cell), reason);
});

test('Plugin page live part switch clicks setPluginPart with bound Anthropic Directory target, keeps whole box on, and Undo restores it', async () => {
  const { closeRun, undoLast } = await import('../src/pluginstate.ts');
  const tools: HarnessId[] = ['claude-cli'];
  setup(tools);
  state.page = 'plugins';
  let agentOff = false;
  const partCalls: unknown[][] = [];
  const makeEntry = (): MarketplaceView => ({
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alias-kit', version: '1.0.0', description: 'Aliased.', folder: 'plugins/alias-kit' }],
    states: { 'alias-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/dir', directory: 'bound-alias@anthropic-plugin-directory' } } },
  });
  const syncHome = () => {
    state.home = {
      ...baseHome(tools),
      readId: 30 + partCalls.length,
      pluginItems: [{
        tool: 'claude-cli', plugin: 'bound-alias', marketName: 'anthropic-plugin-directory', version: '1.0.0', listed: false,
        items: [{ kind: 'agent', name: 'rev', keyName: 'rev', description: '' }],
        ...(agentOff ? { agentsOff: ['rev'] } : {}),
      }],
    } as unknown as typeof state.home;
  };
  const syncView = () => {
    const entry = makeEntry();
    const base = baseView(tools, entry);
    const sw = withSwitches(base, entry, { on: true, except: [] });
    return { view: { ...base, marketplaces: [sw] }, entry: sw };
  };
  const detail: PluginDetail = {
    skills: [], commands: [],
    agents: [{ name: 'rev', description: 'Reviews.', text: '# Rev', path: 'agents/rev.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [{ kind: 'agent', path: 'agents/rev.md', key: 'rev', name: 'rev' }],
  };
  syncHome();
  market.details.set('/markets/team\u0000alias-kit', { reading: false, value: detail });
  api.setPluginPart = async (source, marketName, plugin, part, tool, on, home) => {
    partCalls.push([source, marketName, plugin, part, tool, on, home]);
    agentOff = !on;
    syncHome();
    return { reports: [{ tool, outcome: on ? 'part-on' : 'part-off', changed: true, message: on ? 'Turned on.' : 'Turned off.', runs: [] }] };
  };
  api.plugins = async () => syncView().view;
  api.refresh = async () => state.home;
  const redraw = () => { const cur = syncView(); return renderPage(cur.view, cur.entry); };
  setRenderer(redraw);
  try {
    let page = redraw();
    const sw = findById(page, 'ppart-0-alias-kit-agent-rev-claude-cli')!;
    assert.ok(sw, 'installed Claude Code agent renders live #ppart-* switch');
    assert.equal(sw.attrs['aria-checked'], 'true');
    sw.click();
    for (let i = 0; i < 30 && !market.lastRun; i++) await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(partCalls[0], ['', 'anthropic-plugin-directory', 'bound-alias', { kind: 'agent', name: 'rev' }, 'claude-cli', false, '/tmp/h']);
    page = redraw();
    assert.equal(findById(page, 'ppart-0-alias-kit-agent-rev-claude-cli')?.attrs['aria-checked'], 'false', 'switch reflects off state after click');
    assert.equal(findById(page, 'pbox-0-alias-kit-claude-cli')?.attrs['aria-checked'], 'true', 'whole-plugin box stays On when the only active part turns off');
    undoLast();
    for (let i = 0; i < 30 && partCalls.length < 2; i++) await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(partCalls[1], ['', 'anthropic-plugin-directory', 'bound-alias', { kind: 'agent', name: 'rev' }, 'claude-cli', true, '/tmp/h']);
    page = redraw();
    assert.equal(findById(page, 'ppart-0-alias-kit-agent-rev-claude-cli')?.attrs['aria-checked'], 'true', 'Undo turns aliased part back on');
    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.setPluginPart; delete api.plugins; delete api.refresh;
  }
});

test('Plugin page renders muted Off cells without .skill-switch-active and updates Items (?) help without dash note', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  state.home = {
    ...baseHome(tools),
    pluginItems: [{ tool: 'claude-cli', plugin: 'quiet-kit', marketName: 'team', listed: true, off: true, items: [{ kind: 'skill', name: 'notes', path: 'skills/notes', description: '' }] }],
  } as unknown as typeof state.home;
  const detail: PluginDetail = {
    skills: [{ name: 'notes', description: 'Notes.', text: '# Notes', path: 'skills/notes' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [{ kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }],
  };
  market.details.set('/markets/team\u0000quiet-kit', { reading: false, value: detail });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'quiet-kit', version: '1.0.0', description: 'Quiet.', folder: 'plugins/quiet-kit' }],
    states: { 'quiet-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', off: true } } },
  };
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry, { on: false, except: [] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const cell = findNode(page, n => n.attrs['data-tool'] === 'claude-cli' && n.attrs['data-cell'] === 'plugin-off')!;
  assert.ok(cell, 'renders data-cell="plugin-off"');
  assert.equal(faceOf(cell), 'Off');
  assert.ok(cell.className.split(/\s+/).includes('item-cell-muted'), 'Off carries .item-cell-muted');
  assert.equal(cell.className.split(/\s+/).includes('skill-switch-active'), false, 'Off never carries .skill-switch-active');
  const card = textOf(findById(page, 'plugin-grid-info-card')!);
  assert.match(card, /On or Off beside the plugin mark: on or off with the plugin in that tool\./);
  assert.doesNotMatch(card, /–: hover a dash/);
});

test('Plugin page embedded Library copy deduplicates .file-open-head across single-file skill, multi-file skill with differing holder, and MCP with/without chooser', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:dedup-kit@team', label: 'plugin dedup-kit', removed: false };
  const makeLib = (key: string) => ({
    key, name: key, hash: `h-${key}`, on: true, except: [], applied: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` },
    source: 'plug-dedup', versions: [{ hash: `h-${key}`, at: '2026-11-28T00:00:00Z' }],
  });
  const makeRow = (key: string, extra: Record<string, unknown> = {}) => ({
    key, name: key, description: '', copies: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` },
    hashes: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` }, cannot: {}, fromSource: fromPlugin,
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli', 'opencode-cli'] },
    ...extra,
  });
  state.home = {
    ...baseHome(tools),
    readId: 40,
    snapshots: [
      { harness: 'claude-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.claude', skills: [], issues: [] },
      { harness: 'pi-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.pi', skills: [{ folder: 'multi-skill', directory: '/tmp/h/.pi/agent/skills/multi-skill', realDirectory: '/tmp/h/.pi/agent/skills/multi-skill' }], issues: [] },
      { harness: 'opencode-cli', detection: 'Installed', probe: { version: '1.0.0' }, root: '/tmp/h/.config/opencode', skills: [], issues: [] },
    ],
    skills: {
      tools,
      items: [
        makeRow('single-skill'),
        makeRow('multi-skill', { edited: ['pi-cli'], hashes: { 'pi-cli': 'h-edited-pi', 'opencode-cli': 'h-multi-skill' } }),
      ],
      notices: [],
      library: { 'single-skill': makeLib('single-skill'), 'multi-skill': makeLib('multi-skill') },
      gate: { state: 'open' },
    },
    mcp: {
      tools,
      items: [
        makeRow('plain-mcp'),
        makeRow('diff-mcp', { edited: ['pi-cli'], hashes: { 'pi-cli': 'h-edited-mcp', 'opencode-cli': 'h-diff-mcp' } }),
      ],
      notices: [],
      library: { 'plain-mcp': makeLib('plain-mcp'), 'diff-mcp': makeLib('diff-mcp') },
      gate: { state: 'open' },
    },
  } as unknown as typeof state.home;
  api.skillVersionFile = async (key: unknown, _hash: unknown, file?: unknown) => (key === 'single-skill'
    ? { files: ['SKILL.md'], text: 'Single stored body' }
    : { files: ['SKILL.md', 'extra.md'], text: `Stored ${String(file ?? 'SKILL.md')}` });
  api.skillFoundFile = async (_key: unknown, _tool: unknown, file?: unknown) => ({ files: ['SKILL.md', 'extra.md'], text: `Pi edited ${String(file ?? 'SKILL.md')}`, directory: '/tmp/h/.pi/agent/skills/multi-skill' });
  api.serverVersion = async (key: unknown) => ({ text: `{"url":"https://${String(key)}.example"}` });
  api.serverEntry = async (key: unknown) => ({ text: `{"url":"https://pi-${String(key)}.example"}`, holder: 'mcp.json', path: '/tmp/h/.pi/mcp.json' });

  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'dedup-kit', version: '1.0.0', description: 'Dedup.', folder: 'plugins/dedup-kit' }],
    states: { 'dedup-kit': {} },
    items: {
      'dedup-kit': {
        onNames: {},
        lines: [
          { kind: 'skill', key: 'single-skill', name: 'single-skill', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'multi-skill', name: 'multi-skill', state: 'linked', on: true, except: [] },
          { kind: 'mcp', key: 'plain-mcp', name: 'plain-mcp', state: 'linked', on: true, except: [] },
          { kind: 'mcp', key: 'diff-mcp', name: 'diff-mcp', state: 'linked', on: true, except: [] },
        ],
        on: { 'pi-cli': 4, 'opencode-cli': 4 }, of: { 'pi-cli': 4, 'opencode-cli': 4 },
      },
    },
  };
  market.details.set('/markets/team\u0000dedup-kit', {
    reading: false,
    value: {
      skills: [
        { name: 'single-skill', description: 'One.', text: '# One', path: 'skills/single-skill' },
        { name: 'multi-skill', description: 'Two.', text: '# Two', path: 'skills/multi-skill' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [
        { name: 'plain-mcp', runs: 'https://plain.example', transport: 'http', entry: '{"url":"https://plain.example"}' },
        { name: 'diff-mcp', runs: 'https://diff.example', transport: 'http', entry: '{"url":"https://diff.example"}' },
      ],
      mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [
        { kind: 'skill', path: 'skills/single-skill', key: 'single-skill', name: 'single-skill' },
        { kind: 'skill', path: 'skills/multi-skill', key: 'multi-skill', name: 'multi-skill' },
        { kind: 'mcp', path: 'mcp/plain-mcp', key: 'plain-mcp', name: 'plain-mcp' },
        { kind: 'mcp', path: 'mcp/diff-mcp', key: 'diff-mcp', name: 'diff-mcp' },
      ],
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [sw] };
  const redraw = () => renderPage(view, sw);
  setRenderer(redraw);
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const openLibrary = async (idSuffix: string) => {
    findById(renderedRoot!, `pfile-${idSuffix}`)!.click();
    const sel = findById(renderedRoot!, `pfile-copy-${idSuffix}`)! as unknown as { onchange: (e: { target: { value: string } }) => void };
    sel.onchange({ target: { value: 'library' } });
    await flush();
    await flush();
    return findById(renderedRoot!, `pfile-preview-${idSuffix}`)!;
  };
  try {
    redraw();
    // 1. Single-file skill: zero .file-open-head, sticky title shows "single-skill: SKILL.md", Stored in Central Knot footer preserved, Escape returns focus to selector.
    const pSingle = await openLibrary('0-skills-single-skill');
    const stickySingle = findNode(pSingle, el => el.className.split(/\s+/).includes('plugin-file-sticky'))!;
    const panelSingle = findById(pSingle, 'file-panel-plugins')!;
    assert.equal(findNode(panelSingle, el => el.className.split(/\s+/).includes('file-open-head')), undefined, 'single-file Library copy removes .file-open-head');
    assert.equal(textOf(findNode(stickySingle, el => el.className.split(/\s+/).includes('plugin-file-sticky-title'))!), 'single-skill: SKILL.md');
    assert.match(textOf(panelSingle), /Stored in Central Knot/);
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false });
    assert.equal(findById(renderedRoot!, 'file-panel-plugins'), undefined);
    assert.ok(findById(renderedRoot!, 'pfile-copy-0-skills-single-skill')!.focused > 0);
    findById(renderedRoot!, 'pfile-close-0-skills-single-skill')!.click();

    // 2. Multi-file skill with differing holder: tabs lifted into sticky bar, holder chooser lifted into sticky controls before copy selector, zero duplicates, interactive tab & chooser work.
    const pMulti = await openLibrary('0-skills-multi-skill');
    const stickyMulti = findNode(pMulti, el => el.className.split(/\s+/).includes('plugin-file-sticky'))!;
    const controlsMulti = findNode(stickyMulti, el => el.className.split(/\s+/).includes('plugin-file-sticky-controls'))!;
    const panelMulti = findById(pMulti, 'file-panel-plugins')!;
    assert.equal(findNode(panelMulti, el => el.className.split(/\s+/).includes('file-open-head')), undefined, 'multi-file Library copy removes .file-open-head');
    assert.equal(textOf(findNode(stickyMulti, el => el.className.split(/\s+/).includes('plugin-file-sticky-title'))!), 'multi-skill');
    const liftedTabs = findAll(stickyMulti, el => el.attrs.role === 'tab');
    assert.equal(liftedTabs.length, 2, 'multi-file tabs lifted into .plugin-file-sticky');
    assert.equal(findAll(panelMulti, el => el.attrs.role === 'tab').length, 0, 'no duplicate tabs remain inside panel');
    const stickySelects = findAll(controlsMulti, el => el.tag === 'select');
    assert.equal(stickySelects.length, 2, 'holder chooser and copy selector both sit in .plugin-file-sticky-controls');
    assert.equal(stickySelects[0]!.attrs['aria-label'], 'Library copy to show', 'holder chooser sits before copy selector');
    assert.equal(stickySelects[1]!.attrs.id, 'pfile-copy-0-skills-multi-skill');
    assert.equal(findAll(panelMulti, el => el.tag === 'select').length, 0, 'no duplicate select remains inside panel');
    liftedTabs[1]!.click();
    await flush();
    assert.match(textOf(findById(renderedRoot!, 'file-panel-plugins')!), /extra\.md/);
    const holderAfterTab = findAll(findNode(findById(renderedRoot!, 'pfile-preview-0-skills-multi-skill')!, el => el.className.split(/\s+/).includes('plugin-file-sticky-controls'))!, el => el.tag === 'select')[0]! as unknown as { onchange: (e: { target: { value: string } }) => void };
    holderAfterTab.onchange({ target: { value: '0' } });
    await flush();
    assert.match(textOf(findById(renderedRoot!, 'file-panel-plugins')!), /Pi edited/);
    findById(renderedRoot!, 'pfile-close-0-skills-multi-skill')!.click();

    // 3. MCP without chooser: lifts .file-open-lead without repeating its nested label in sticky title; zero .file-open-head.
    const pMcpPlain = await openLibrary('0-mcp-plain-mcp');
    const stickyPlainMcp = findNode(pMcpPlain, el => el.className.split(/\s+/).includes('plugin-file-sticky'))!;
    const panelPlainMcp = findById(pMcpPlain, 'file-panel-plugins')!;
    assert.equal(findNode(panelPlainMcp, el => el.className.split(/\s+/).includes('file-open-head')), undefined);
    assert.equal(textOf(findNode(stickyPlainMcp, el => el.className.split(/\s+/).includes('plugin-file-sticky-title'))!), 'plain-mcp', 'MCP with lifted lead never duplicates Definition/Entry in title');
    assert.ok(findNode(stickyPlainMcp, el => el.className.split(/\s+/).includes('file-open-lead')), 'MCP lead lifted into sticky bar');
    findById(renderedRoot!, 'pfile-close-0-mcp-plain-mcp')!.click();

    // 4. MCP with differing holder chooser: lifts holder chooser into sticky controls and removes .file-open-head.
    const pMcpDiff = await openLibrary('0-mcp-diff-mcp');
    const stickyDiffMcp = findNode(pMcpDiff, el => el.className.split(/\s+/).includes('plugin-file-sticky'))!;
    const panelDiffMcp = findById(pMcpDiff, 'file-panel-plugins')!;
    assert.equal(findNode(panelDiffMcp, el => el.className.split(/\s+/).includes('file-open-head')), undefined);
    const mcpSelects = findAll(findNode(stickyDiffMcp, el => el.className.split(/\s+/).includes('plugin-file-sticky-controls'))!, el => el.tag === 'select');
    assert.equal(mcpSelects.length, 2);
    assert.equal(mcpSelects[0]!.attrs['aria-label'], 'Library entry to show');
    findById(renderedRoot!, 'pfile-close-0-mcp-diff-mcp')!.click();
  } finally {
    setRenderer(() => {});
    delete api.skillVersionFile; delete api.skillFoundFile; delete api.serverVersion; delete api.serverEntry;
    afterPluginPageDrawn();
    resetMarket();
  }
});

// The rest of this step's CSS (full-width differing-copy line, 11.5px, the head's shadow, its 12px scroll margin) is measured in the
// running app by the end-to-end checks (pluginItemSwitchesFlow).
test('Plugin page CSS: the compact differing-copy line keeps a document row unindented, the stacked Items head drops its shadow, and short windows never unpin a file’s sticky bar', () => {
  assert.match(cssBlock('@container style(--compact: 1)', '.plugin-part-differs'),
    /\.plugin-skills\s+\.plugin-parts\s+li\.plugin-file-doc\.with-end\s*>\s*\.plugin-part-differs\s*\{[^}]*margin-left:\s*0/);
  assert.match(cssBlock('@container style(--stack: 1)', '.plugin-grid-head'),
    /\.plugin-grid\s*>\s*\.plugin-grid-head\s*\{[^}]*position:\s*static[^}]*box-shadow:\s*none/);
  assert.doesNotMatch(cssBlock('@media (max-height: 600px)', '.plugin-page .plugin-grid'), /\.plugin-file-sticky/);
});

test('Plugin page focus rescue: a keyboard’s move onto a control the sticky Items head covers scrolls it 12px below the head; a control already clear, a focus from no control (a redraw) and a pointer’s focus leave the scroll alone', async () => {
  // watchGridFocus → keepBelowGridHead, driven by calling the grid's own focusin listener with a covered button.
  const { makeElement } = await import('./domstub.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Rel.', folder: 'plugins/rel' }],
    states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: { rel: { onNames: {}, on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, lines: [{ kind: 'skill', key: 'notes', name: 'notes', state: 'linked', on: true, except: [] }] } },
  };
  market.details.set('/markets/team\u0000rel', {
    reading: false,
    value: {
      skills: [{ name: 'notes', description: 'Notes.', text: '# Notes', path: 'skills/notes' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }],
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry);
  const sw = withSwitches(base, entry, { on: true, except: [] });
  const scroller = makeElement('div');
  scroller.id = 'plugins-scroll';
  scroller.className = 'scroll';
  const headHeight = 36;
  const origCreate = document.createElement.bind(document);
  const focusInListeners = new Map<FakeNode, ((e: { target: FakeNode; relatedTarget?: FakeNode | null }) => void)[]>();
  (document as unknown as { createElement: (tag: string) => FakeNode }).createElement = tag => {
    const el = origCreate(tag) as unknown as FakeNode;
    if (tag === 'section') {
      (el as unknown as { addEventListener: (name: string, fn: (e: { target: FakeNode; relatedTarget?: FakeNode | null }) => void) => void }).addEventListener = (name, fn) => {
        if (name === 'focusin') (focusInListeners.get(el) ?? focusInListeners.set(el, []).get(el)!).push(fn);
      };
    }
    return el;
  };
  let page: FakeNode;
  try {
    page = pluginPage({ ...base, marketplaces: [sw] }, sw, 0, sw.plugins[0]!) as unknown as FakeNode;
  } finally {
    document.createElement = origCreate;
  }
  scroller.replaceChildren(page);
  renderedRoot = scroller;
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: 420, height: 420 });
  const grid = findNode(page, el => el.className.split(/\s+/).includes('plugin-grid'))!;
  const head = findNode(grid, el => el.className.split(/\s+/).includes('plugin-grid-head'))!;
  const origQ = grid.querySelector.bind(grid);
  grid.querySelector = sel => (sel === ':scope > .plugin-grid-head' ? head : origQ(sel));
  head.getBoundingClientRect = () => ({ top: 0, bottom: headHeight, height: headHeight });
  const btn = findById(grid, 'pfile-0-skills-notes')!;
  const btnDocTop = 220;
  btn.getBoundingClientRect = () => ({ top: btnDocTop - scroller.scrollTop, bottom: btnDocTop + 28 - scroller.scrollTop, height: 28 });
  const origComputed = (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
  (globalThis as unknown as { getComputedStyle: (el: FakeNode) => { position: string } }).getComputedStyle = el =>
    ({ position: el.className.split(/\s+/).includes('plugin-grid-head') ? 'sticky' : 'static' });
  try {
    const listeners = focusInListeners.get(grid) ?? [];
    assert.equal(listeners.length, 1, '.plugin-grid listens for focusin with addEventListener');
    assert.equal((grid as unknown as { onfocusin?: unknown }).onfocusin, undefined, '.plugin-grid sets no onfocusin property, which no browser has');
    const other = head; // the element the focus left: any control
    let keyboard = true;
    (btn as unknown as { matches: (sel: string) => boolean }).matches = sel => sel === ':focus-visible' && keyboard;
    const focusFrom = (from: FakeNode | null, at: number) => { scroller.scrollTop = at; listeners[0]!({ target: btn, relatedTarget: from }); return scroller.scrollTop; };
    // Covered by the head (top 220 - 200 = 20 < 36): Tab onto it scrolls it to 36 + 12 = 48 from the top (scrollTop 172).
    assert.equal(focusFrom(other, 200), btnDocTop - (headHeight + 12), 'a keyboard focus the head covers scrolls 12px below the head');
    // Already clear of the head (top 220 - 178 = 42 >= 36): stays.
    assert.equal(focusFrom(other, 178), 178, 'a keyboard focus already clear of the head stays where it is');
    // A redraw putting the focus back comes from no control (its old element is gone): the scroll stays as the person had it.
    assert.equal(focusFrom(null, 200), 200, 'a focus from no control (redraw) leaves the scroll alone');
    // A pointer's focus is not :focus-visible: the control stays under the pointer.
    keyboard = false;
    assert.equal(focusFrom(other, 200), 200, 'a pointer focus leaves the scroll alone');
  } finally {
    if (origComputed === undefined) delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle;
    else (globalThis as { getComputedStyle?: unknown }).getComputedStyle = origComputed;
    afterPluginPageDrawn();
    resetMarket();
  }
});

// ---------- The plugin row: the plugin's switch and each tool's box as the first row of the page's first item grid ----------

const gridChildren = (grid: FakeNode) => grid.children.filter((child): child is FakeNode => !!child && typeof child === 'object' && !!(child as FakeNode).tag);
/** The element right under a grid's head. */
const underHead = (grid: FakeNode) => { const kids = gridChildren(grid); return kids[kids.findIndex(el => hasClass(el, 'plugin-grid-head')) + 1]; };

/** release-helper: Claude Code has 0.4.1 while the marketplace offers 0.5.0; Copilot CLI and Codex lack it and have limits; Pi, OpenCode and Antigravity have none of its items. */
function releaseHelper(states: MarketplaceView['states'][string] = { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' } }, record: { on: boolean; except: HarnessId[] } | null = { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] }, tools = SIX_TOOLS) {
  setup(tools);
  const components = { skills: 1, commands: 1, agents: 1, hooks: true, mcp: 1, mcpRootVariable: false, bin: false, hooksIn: ['copilot-cli', 'codex-cli'] as HarnessId[], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'release-helper', version: '0.5.0', description: 'Releases.', author: 'Release crew', category: 'development', folder: 'plugins/release-helper', components }],
    states: { 'release-helper': states },
  };
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: {
    skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
    commands: [{ name: 'ship', description: 'Ship.', text: 'Ship.', path: 'commands/ship.md' }],
    agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Reviewer', path: 'agents/release-reviewer.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
  } });
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, record ?? undefined);
  return { view: { ...base, marketplaces: [switched] } as PluginsView, entry: switched };
}

/** sprint-brief: hooks only, Claude Code's copy kept off at the marketplace's version; Copilot CLI and Codex lack it, with a limit each. */
function sprintBrief() {
  setup(SIX_TOOLS);
  const components = { skills: 0, commands: 0, agents: 0, hooks: true, hooksOnly: true, mcp: 0, mcpRootVariable: false, bin: false,
    hooksIn: ['claude-cli', 'copilot-cli', 'codex-cli'] as HarnessId[], startHooksIn: ['claude-cli'] as HarnessId[], promptHooksIn: [], sessionTextHooks: ['claude-cli'] as HarnessId[] };
  const hook = { declaredIn: '/m/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'sprint-brief', version: '0.4.1', description: 'Brief.', folder: 'plugins/sprint-brief', components }],
    states: { 'sprint-brief': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c', off: true } } },
  };
  market.details.set('/markets/team\u0000sprint-brief', { reading: false, value: {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [hook], hooksByTool: { 'claude-cli': [hook] },
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.4.1', offered: true,
  } });
  const base = baseView(SIX_TOOLS, entry);
  const switched: MarketplaceView = {
    ...entry,
    switches: { 'sprint-brief': { entry: { on: false, except: [] }, tools: Object.fromEntries(SIX_TOOLS.map(tool => [tool, owedTo({ on: false, except: [] }, tool, toolNow(base, entry, 'sprint-brief', tool, components, false), SIX_TOOLS)])) } },
  };
  return { view: { ...base, marketplaces: [switched] } as PluginsView, entry: switched };
}

/** The row's first cell: the plugin's lead (its first line, its description, its update line). */
const leadOf = (page: FakeNode) => findNode(wholeRowOf(page)!, el => hasClass(el, 'plugin-lead'))!;
/** Every element under `root`, in document order: to compare where two of them stand. */
const inOrder = (root: FakeNode, els: (FakeNode | undefined)[]) => { const all = findAll(root, () => true); return els.map(el => (el ? all.indexOf(el) : -1)); };
const ascending = (at: number[]) => at.every((pos, i) => pos >= 0 && (i === 0 || pos > at[i - 1]!));
/** A Library row of release-helper's, so the page offers Its items in the Library (origins.ts pluginsHere). */
function linkLibrary(key = 'release-notes') {
  const skills = (state.home as unknown as { skills: { items: unknown[] } }).skills;
  skills.items = [{ key, name: key, copies: {}, paths: {}, cannot: {}, fromSource: { link: 'plugin:release-helper@team', label: 'plugin release-helper', removed: false },
    plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } }];
}
const BOX_LINE = 'In Claude Code, Copilot CLI, and Codex, boxes install or turn the whole plugin on or off. In Pi, OpenCode, and Antigravity, boxes put its items in or take them out.';
const WHOLE_HERE = 'These tools take a whole plugin: its box installs it or turns it on or off.';
const ITEMS_GROUP = 'Puts its skills, agents and MCP servers in or takes them out.';

test('the plugin row leads with the plugin: its switch, name, bare version (its author on hover), category and Its items in the Library on its first line, its description, then what is behind with Update; no header above it', () => {
  const { view, entry } = releaseHelper();
  linkLibrary();
  const page = renderPage(view, entry);
  assert.equal(findNode(page, el => el.tag === 'header'), undefined, 'no header where there is a row');
  const row = wholeRowOf(page)!, lead = leadOf(page);
  const title = findNode(lead, el => el.tag === 'h2')!, version = findNode(lead, el => hasClass(el, 'plugin-row-version'))!;
  const chip = findNode(lead, el => hasClass(el, 'plugin-chip'))!, about = findNode(lead, el => hasClass(el, 'plugin-about'))!;
  const behind = findNode(lead, el => hasClass(el, 'plugin-row-update'))!, library = findById(lead, 'plugin-library')!;
  const parts = [findById(lead, 'pswitch-page-0-release-helper'), title, version, chip, library, about, behind, findById(behind, 'pupdate-0-release-helper')];
  assert.ok(ascending(inOrder(lead, parts)), `in order: switch, name, version, category, Its items in the Library, description, update line (${inOrder(lead, parts)})`);
  assert.ok(hasClass(library.parent?.parent, 'plugin-lead-line') || hasClass(library.parent, 'plugin-lead-line'), 'Its items in the Library is on the first line');
  assert.deepEqual([textOf(title), textOf(version), version.attrs.title, version.attrs['aria-description'], version.attrs.tabindex, textOf(chip), textOf(about)],
    ['release-helper', '0.5.0', 'The version the marketplace offers. By Release crew.', 'The version the marketplace offers. By Release crew.', '0', 'development', 'Releases.']);
  assert.match(textOf(behind), /^Claude Code has 0\.4\.1/, 'the list’s own words for what is behind');
  assert.equal(textOf(findById(behind, 'pupdate-0-release-helper')), 'Update in Claude Code');
  assert.equal(textOf(library), 'Its items in the Library');
  assert.equal(row.attrs['aria-labelledby'], title.attrs.id, 'the row is a group named by its h2');
  assert.deepEqual([row.attrs.role, row.attrs['aria-label']], ['group', undefined]);
  assert.doesNotMatch(textOf(row), /Whole plugin/, 'no Whole plugin label beside the switch');
  assert.equal(findById(page, 'plugin-tools-info'), undefined, 'and no card of its own');
  // Nothing behind: no update line at all, Its items in the Library still on the first line.
  const current = releaseHelper({ 'claude-cli': { state: 'installed', version: '0.5.0', path: '/tmp/c' } });
  linkLibrary();
  const plain = leadOf(renderPage(current.view, current.entry));
  assert.equal(findNode(plain, el => hasClass(el, 'plugin-row-update')), undefined);
  assert.equal(gridChildren(plain).length, 2, 'its first line and its description, no third line');
  assert.equal(textOf(findById(plain, 'plugin-library')), 'Its items in the Library');
});

test('a plugin with no version keeps its author and licence on the face, and Website and its source stay on the first line', () => {
  const { view, entry } = releaseHelper();
  const plugin = { ...entry.plugins[0]!, version: undefined, license: 'MIT', homepage: 'https://example.test', from: { label: 'GitHub', url: 'https://github.test/r' } };
  const detail = (market.details.get('/markets/team\u0000release-helper') as { value: PluginDetail }).value;
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: { ...detail, version: undefined } });
  const changed = { ...entry, plugins: [plugin] } as MarketplaceView;
  const lead = leadOf(renderPage({ ...view, marketplaces: [changed] }, changed));
  assert.equal(findNode(lead, el => hasClass(el, 'plugin-row-version')), undefined, 'no version to show');
  assert.equal(textOf(findNode(lead, el => hasClass(el, 'plugin-meta-facts'))!), 'By Release crew · Licence: MIT');
  assert.ok(ascending(inOrder(lead, [findNode(lead, el => el.tag === 'h2'), findById(lead, 'plugin-homepage'), findById(lead, 'plugin-source'), findNode(lead, el => hasClass(el, 'plugin-about'))])),
    'Website and the source on the first line, before the description');
});

test('a plugin with no row keeps its header: the same first line without a switch, its description, and no grid of its own', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'style-notes', version: '1.0.0', description: 'Notes.', category: 'documentation', author: 'Docs crew', folder: 'plugins/style-notes', onlyInstructions: true }],
    states: { 'style-notes': {} },
  };
  market.details.set('/markets/team\u0000style-notes', { reading: false, value: { skills: [], commands: [], agents: [], instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }], onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true } });
  const base = baseView(tools, entry), sw = withSwitches(base, entry);
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const header = findNode(page, el => el.tag === 'header' && hasClass(el, 'plugin-head'))!;
  const version = findNode(header, el => hasClass(el, 'plugin-row-version'))!;
  assert.deepEqual([textOf(findNode(header, el => el.tag === 'h2')), textOf(version), version.attrs.title, textOf(findNode(header, el => hasClass(el, 'plugin-chip'))), textOf(findNode(header, el => hasClass(el, 'plugin-about')))],
    ['style-notes', '1.0.0', 'The version the marketplace offers. By Docs crew.', 'documentation', 'Notes.']);
  assert.equal(findNode(header, el => el.attrs.role === 'switch' || (el.attrs.id ?? '').startsWith('pswitch')), undefined, 'no switch');
  assert.deepEqual([wholeRowOf(page), findNode(page, el => hasClass(el, 'plugin-grid'))], [undefined, undefined], 'no row and no grid of its own');
});

test('the grid’s head that holds the row carries Jump to, the jumps and the key; over the tools, the list’s column groups', () => {
  const styles = new WeakMap<object, Record<string, string>>();
  const create = document.createElement.bind(document);
  (document as unknown as { createElement: (tag: string) => unknown }).createElement = (tag: string) => {
    const node = create(tag) as unknown as FakeNode, bag: Record<string, string> = {};
    styles.set(node, bag);
    node.style = { setProperty(k: string, v: string) { bag[k] = v; } };
    return node;
  };
  try {
    const { view, entry } = releaseHelper();
    const page = renderPage(view, entry);
    const grid = findNode(page, el => hasClass(el, 'plugin-grid'))!;
    assert.equal(grid.attrs['aria-label'], 'Items', 'the grid that holds the row is named by its aria-label');
    const head = gridChildren(grid).find(el => hasClass(el, 'plugin-grid-head'))!;
    assert.equal(findNode(head, el => el.tag === 'h3'), undefined, 'no title over it');
    const left = findNode(head, el => hasClass(el, 'plugin-head-lead'))!;
    const jumps = findNode(left, el => hasClass(el, 'plugin-jumps'))!, key = findById(left, 'plugin-grid-info')!;
    assert.match(textOf(left), /^Jump to:/);
    assert.deepEqual(findAll(jumps, el => el.tag === 'button').map(el => [el.attrs.id, textOf(el)]),
      [['pjump-plugin-sec-skills', 'Skills'], ['pjump-plugin-sec-agents', 'Agents'], ['pjump-plugin-sec-commands', 'Commands']]);
    assert.ok(ascending(inOrder(left, [findNode(left, el => hasClass(el, 'section-jump-lead')), jumps, key])), 'Jump to:, the jumps, then the key');
    assert.equal(key.attrs['aria-label'], 'About what the marks mean');
    const lines = cardLines(page, 'plugin-grid-info');
    assert.equal(lines[0], BOX_LINE, 'the key says first what a box does');
    assert.ok(lines.length > 1 && lines.slice(1).every(line => line !== BOX_LINE), `then what the Items grid drew: ${JSON.stringify(lines)}`);
    const groups = findAll(head, el => hasClass(el, 'plugin-head-group'));
    assert.deepEqual(groups.map(el => [textOf(el), el.attrs.title, el.attrs['aria-description'], styles.get(el)?.['flex-grow']]),
      [['Whole plugin', WHOLE_HERE, WHOLE_HERE, '3'], ['Plugin items', ITEMS_GROUP, ITEMS_GROUP, '3']]);
    for (const group of groups) {
      for (let at: FakeNode | undefined = group; at; at = at.parent) assert.notEqual(at.attrs?.['aria-hidden'], 'true', 'a group’s words are not hidden from a screen reader');
    }
    assert.ok(findNode(head, el => hasClass(el, 'skill-switches') && el.attrs['aria-hidden'] === 'true'), 'the tool names under them stay as they were');
    assert.ok(findNode(left, el => hasClass(el, 'plugin-head-key') && !!findById(el, 'plugin-grid-info')), 'with jumps beside it, the key sits inside .plugin-head-key separated from the last jump');
    assert.equal(textOf(key), 'Key', 'with jumps beside it, the key labels itself Key beside (?)');
    // A page with one section: no jumps, and the key says its words.
    const { view: sv, entry: se } = sprintBrief();
    const lonePage = renderPage(sv, se), lone = findById(lonePage, 'plugin-grid-info')!;
    assert.deepEqual([textOf(lone), lone.attrs['aria-label'], findNode(lonePage, el => hasClass(el, 'plugin-head-key'))], ['What the marks mean', 'About what the marks mean', undefined]);
    // A home whose tools all take plugins: no group line.
    const three = releaseHelper(undefined, undefined, ['claude-cli', 'copilot-cli', 'codex-cli']);
    assert.equal(findNode(renderPage(three.view, three.entry), el => hasClass(el, 'plugin-head-group')), undefined);
  } finally {
    (document as unknown as { createElement: typeof create }).createElement = create;
  }
});

test('where Its items holds the row, the Items grid under it keeps its title and no key, and Its items’ title and (?) head its list under the strip', () => {
  setup(['pi-cli', 'opencode-cli']);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
    states: { 'doc-kit': {} },
    items: { 'doc-kit': { onNames: {}, problem: 'Its files couldn’t be read.', lines: [{ kind: 'skill', key: 'orphan', name: 'orphan', state: 'removed' }], on: {}, of: {} } },
  };
  market.details.set('/markets/team\u0000doc-kit', { reading: false, value: {
    skills: [{ name: 'writer', description: 'Writes.', text: '# W', path: 'skills/writer' }], commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  } });
  const base = baseView(['pi-cli', 'opencode-cli'], entry), sw = withSwitches(base, entry, { on: true, except: [] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const [its, items] = findAll(page, el => hasClass(el, 'plugin-grid'));
  assert.deepEqual([its!.attrs['aria-label'], items!.attrs['aria-label']], ['Its items', 'Items']);
  assert.ok(findById(findNode(its!, el => hasClass(el, 'plugin-grid-head'))!, 'plugin-grid-info'), 'the key is in the head that holds the row');
  const itemsHead = findNode(items!, el => hasClass(el, 'plugin-grid-head'))!;
  assert.deepEqual([textOf(findNode(itemsHead, el => el.tag === 'h3')), findById(itemsHead, 'plugin-grid-info')], ['Items', undefined], 'the second grid keeps its title, no key');
  const kids = gridChildren(its!);
  const heading = kids.find(el => hasClass(el, 'plugin-group-head'))!;
  const strip = kids.findIndex(el => hasClass(el, 'plugin-whole-strip'));
  assert.equal(kids.indexOf(heading), (strip >= 0 ? strip : kids.indexOf(wholeRowOf(page)!)) + 1, 'Its items’ heading sits right under the row and its strip');
  assert.equal(textOf(findNode(heading, el => el.tag === 'h4')), 'Its items');
  assert.ok(findById(heading, 'plugin-items-info'), 'with its (?)');
});

test('under a box at most one short fact: Off for a copy kept off, how many items are on, or its limits, a link to What works where; never a version', () => {
  const { view, entry } = releaseHelper();
  const page = renderPage(view, entry);
  const claude = wholeCellOf(page, 'claude-cli')!;
  assert.deepEqual([!!findById(claude, 'pbox-0-release-helper-claude-cli'), textOf(claude), factOf(page, 'claude-cli')], [true, 'Uninstall…', undefined], 'its box and Uninstall…, no 0.4.1');
  const copilot = findById(wholeCellOf(page, 'copilot-cli')!, 'plimit-0-release-helper-copilot-cli')!;
  assert.deepEqual([textOf(copilot), copilot.attrs.title], ['2 limits', 'Commands limited, and 1 more limit. Opens What works where at Copilot CLI’s limits.']);
  copilot.onclick!({ detail: 0 });
  assert.equal((findById(renderedRoot!, 'plugin-outcomes') as FakeNode & { open?: boolean }).open, true, 'its click opens What works where');
  const { view: sv, entry: se } = sprintBrief();
  const sprint = renderPage(sv, se);
  assert.equal(textOf(wholeCellOf(sprint, 'claude-cli')), 'OffUninstall…', 'a copy kept off: Off, then Uninstall…');
});

test('the row’s (i) is drawn only where a box can’t be pressed or the home can’t be changed; every other line a tool had there ends its box’s hover', () => {
  // release-helper as it opens: every box can be pressed, no (i); Claude Code's box doesn't say its version again.
  const { view, entry } = releaseHelper();
  const page = renderPage(view, entry);
  assert.equal(findById(page, 'pwhy-whole-0-release-helper'), undefined);
  const claudeTitle = findById(page, 'pbox-0-release-helper-claude-cli')!.attrs.title ?? '';
  assert.doesNotMatch(claudeTitle, /Installed · 0\.4\.1/, 'its version is in its own words, not again');
  assert.ok(claudeTitle.endsWith(' Marketplace has 0.5.0.'), `the marketplace’s version, which its words don’t say, ends its hover: ${claudeTitle}`);
  // sprint-brief: three boxes can't be pressed: the three Hooks only lines, the (i) named for the plugin.
  const { view: sv, entry: se } = sprintBrief();
  const sprint = renderPage(sv, se);
  assert.deepEqual(cardLines(sprint, 'pwhy-whole-0-sprint-brief'),
    ['Pi: Hooks only; Pi takes no plugins.', 'OpenCode: Hooks only; OpenCode takes no plugins.', 'Antigravity: Hooks only; Antigravity takes no plugins.']);
  assert.equal(findById(sprint, 'pwhy-whole-0-sprint-brief')!.attrs['aria-label'], 'About sprint-brief in each tool');
  // A box that can't change a copy here (from the Anthropic Directory): the (i) holds its line, its reason and what it has.
  setup(['claude-cli', 'codex-cli']);
  const both: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'both', version: '1.0.0', description: 'Both', folder: 'plugins/both' }],
    states: { both: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', directory: 'both@anthropic-plugin-directory' }, 'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x' } } },
  };
  const bothBase = baseView(['claude-cli', 'codex-cli'], both), bothSw = withSwitches(bothBase, both, { on: true, except: [] });
  const bothPage = renderPage({ ...bothBase, marketplaces: [bothSw] }, bothSw);
  assert.deepEqual(cardLines(bothPage, 'pwhy-whole-0-both'), [`Claude Code: Can’t be turned off here. ${FROM_DIRECTORY} Installed · 1.0.0.`], 'the Anthropic Directory said once');
  assert.ok((findById(bothPage, 'pbox-0-both-claude-cli')!.attrs.title ?? '').endsWith(FROM_DIRECTORY), 'its box still says why');
  // A preview home: the view's reason first, then what each tool has.
  setup(['claude-cli', 'codex-cli']);
  const kept: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kept', version: '1.0.0', description: 'Kept', folder: 'plugins/kept' }],
    states: { kept: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const keptBase = { ...baseView(['claude-cli', 'codex-cli'], kept), canWrite: false }, keptSw = withSwitches(keptBase, kept, { on: true, except: ['codex-cli'] });
  assert.deepEqual(cardLines(renderPage({ ...keptBase, marketplaces: [keptSw] }, keptSw), 'pwhy-whole-0-kept'), [PREVIEW_ONLY, 'Claude Code: Installed · 1.0.0.']);
  // On a preview home, a copy kept off with no version known says no version; one still installed though kept out keeps its
  // version, where it loads from (Copilot CLI's copy loaded live from the marketplace's folder) and skills off beside that (the same
  // version as the marketplace's, so the update line says nothing of it), as its box's words say them.
  setup(['claude-cli', 'copilot-cli']);
  const odd: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'odd', version: '1.0.0', description: 'Odd', folder: 'plugins/odd' }],
    states: { odd: { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true }, 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/p', live: true, skillsOff: ['alpha'] } } },
  } as unknown as MarketplaceView;
  const oddBase = { ...baseView(['claude-cli', 'copilot-cli'], odd), canWrite: false }, oddSw = withSwitches(oddBase, odd, { on: true, except: ['claude-cli', 'copilot-cli'] });
  assert.deepEqual(cardLines(renderPage({ ...oddBase, marketplaces: [oddSw] }, oddSw), 'pwhy-whole-0-odd'),
    [PREVIEW_ONLY, 'Claude Code: Off, kept installed.', 'Copilot CLI: Still installed · 1.0.0 · loaded live from the marketplace folder · 1 skill off.']);
  assert.match(findById(renderPage({ ...oddBase, marketplaces: [oddSw] }, oddSw), 'pbox-0-odd-copilot-cli')!.attrs.title ?? '', /installed 1\.0\.0, loaded live from the marketplace folder\./, 'the words its box says');
  // A box that can be pressed: a copy kept off behind the marketplace ends its hover and its name with the marketplace's version
  // (its own words say it is off and its version), and no (i).
  const off = releaseHelper({ 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c', off: true } });
  const offPage = renderPage(off.view, off.entry), claudeBox = findById(offPage, 'pbox-0-release-helper-claude-cli')!;
  assert.equal(findById(offPage, 'pwhy-whole-0-release-helper'), undefined);
  assert.ok((claudeBox.attrs.title ?? '').endsWith('Undo turns it off again. Marketplace has 0.5.0.'), claudeBox.attrs.title);
  assert.doesNotMatch(claudeBox.attrs.title ?? '', /Off, kept installed/);
  assert.equal(claudeBox.attrs['aria-label'], claudeBox.attrs.title, 'its name says it too');
});

test('the fold is What works where, and each limits link names it', () => {
  setup(['claude-cli', 'copilot-cli', 'codex-cli']);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'helper', version: '1.0.0', description: 'Helper', folder: 'plugins/helper',
      components: { skills: 1, commands: 1, agents: 1, hooks: false, mcp: 1, mcpRootVariable: true, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
    states: { helper: {} },
  };
  const base = baseView(['claude-cli', 'copilot-cli', 'codex-cli'], entry), sw = withSwitches(base, entry);
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  assert.equal(textOf(findById(page, 'plugin-outcomes-toggle')), 'What works where · limits in Copilot CLI and Codex');
  assert.match(findById(page, 'plimit-0-helper-codex-cli')!.attrs.title ?? '', /Opens What works where at Codex’s limits\.$/);
});

test('the boxes and the switch act as before: a box asks keep-out or let-in in its tool, the switch off or on, Add add; none turns a plugin off by a tool’s own setting', async () => {
  const calls: unknown[][] = [];
  try {
    for (const [name, make] of [['release-helper', releaseHelper], ['sprint-brief', sprintBrief]] as const) {
      const { view, entry } = make();
      state.page = 'plugins';
      api.turnPlugin = async (...args: unknown[]) => { calls.push(args); return { done: [], before: null, back: [] }; };
      api.plugins = async () => null;
      api.look = async () => state.home;
      setRenderer(() => {});
      const before = calls.length;
      for (const tool of SIX_TOOLS) {
        const box = findById(renderPage(view, entry), `pbox-0-${name}-${tool}`)!;
        if (box.attrs.disabled !== undefined) continue;
        box.click();
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      findById(renderPage(view, entry), `pswitch-page-0-${name}`)!.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      const acts = calls.slice(before).map(call => [call[2], call[3] ?? null]);
      if (name === 'release-helper') {
        assert.deepEqual(acts, [['keep-out', 'claude-cli'], ['let-in', 'copilot-cli'], ['let-in', 'codex-cli'], ['let-in', 'pi-cli'], ['let-in', 'opencode-cli'], ['let-in', 'antigravity-cli'], ['off', null]]);
      } else {
        assert.deepEqual(acts, [['let-in', 'claude-cli'], ['let-in', 'copilot-cli'], ['let-in', 'codex-cli'], ['on', null]]);
      }
    }
    // Found in Claude Code with no entry here: Add in the switch's place.
    const found = releaseHelper(undefined, null);
    let before = calls.length;
    findById(renderPage(found.view, found.entry), 'padd-page-0-release-helper')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.slice(before).map(call => [call[2], call[3] ?? null]), [['add', null]]);
    // A tool that takes no plugins with its items there: its ticked box keeps them out.
    const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
    setup(tools);
    state.page = 'plugins';
    const doc: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
      states: { 'doc-kit': {} }, items: { 'doc-kit': { lines: [], on: { 'pi-cli': 2 }, of: { 'pi-cli': 2 }, onNames: {} } },
    };
    const docBase = baseView(tools, doc), docSw = withSwitches(docBase, doc, { on: true, except: ['claude-cli'] });
    before = calls.length;
    for (const tool of tools) {
      findById(renderPage({ ...docBase, marketplaces: [docSw] }, docSw), `pbox-0-doc-kit-${tool}`)!.click();
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.deepEqual(calls.slice(before).map(call => [call[2], call[3] ?? null]), [['let-in', 'claude-cli'], ['keep-out', 'pi-cli']]);
    assert.equal(calls.some(call => call[2] === 'tool-off'), false, 'no control in the row asks tool-off');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.look;
  }
});

test('a plugin with no item grid gets a grid of its own, named Plugin, with the row and its (i)', () => {
  const { view, entry } = sprintBrief();
  const page = renderPage(view, entry);
  const grids = findAll(page, el => hasClass(el, 'plugin-grid'));
  assert.equal(grids.length, 1);
  const grid = grids[0]!;
  assert.deepEqual([grid.attrs['aria-label'], grid.attrs['data-cols'], findNode(findNode(grid, el => hasClass(el, 'plugin-grid-head'))!, el => el.tag === 'h3')], ['Plugin', '6', undefined], 'named Plugin by its aria-label, no title');
  assert.ok(hasClass(underHead(grid), 'plugin-whole-row'), 'the row is under the head');
  const off = factOf(page, 'claude-cli')!;
  assert.deepEqual([textOf(off), off.attrs.title], ['Off', 'Off in Claude Code: still installed at 0.4.1, with its data and settings.']);
  assert.ok(findById(wholeCellOf(page, 'claude-cli')!, 'puninstall-0-sprint-brief-claude-cli'));
  assert.deepEqual([textOf(findById(page, 'plimit-0-sprint-brief-copilot-cli')), textOf(findById(page, 'plimit-0-sprint-brief-codex-cli'))], ['1 limit', '1 limit']);
  assert.equal(findById(page, 'pbox-0-sprint-brief-pi-cli')!.attrs.disabled !== undefined, true, 'Pi’s box can’t act');
  assert.equal(textOf(wholeCellOf(page, 'pi-cli')), '–', 'Pi: the dash box, no words');
  assert.deepEqual(cardLines(page, 'pwhy-whole-0-sprint-brief'),
    ['Pi: Hooks only; Pi takes no plugins.', 'OpenCode: Hooks only; OpenCode takes no plugins.', 'Antigravity: Hooks only; Antigravity takes no plugins.']);
  assert.equal(findNode(page, el => /^pwhy-0-sprint-brief-/.test(el.attrs.id ?? '')), undefined, 'no (i) per tool');
});

test('an instructions-only plugin installed nowhere has no plugin row; one installed somewhere keeps it, its (i) saying once why the other boxes can’t be pressed', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const draw = (states: MarketplaceView['states'][string]) => {
    setup(tools);
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true }],
      states: { 'style-notes': states },
    };
    market.details.set('/markets/team\u0000style-notes', { reading: false, value: { skills: [], commands: [], agents: [], instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }], onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true } });
    const base = baseView(tools, entry), sw = withSwitches(base, entry);
    return renderPage({ ...base, marketplaces: [sw] }, sw);
  };
  const nowhere = draw({});
  assert.deepEqual([wholeRowOf(nowhere), findNode(nowhere, el => hasClass(el, 'plugin-grid'))], [undefined, undefined], 'no row and no grid of its own');
  const installed = draw({ 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } });
  assert.ok(wholeRowOf(installed), 'installed in Claude Code: the row stays');
  assert.ok(findById(wholeCellOf(installed, 'claude-cli')!, 'puninstall-0-style-notes-claude-cli'), 'with Uninstall… under its box');
  assert.equal(textOf(findById(installed, 'plugin-only-instructions')), 'No tool reads these files by itself.');
  assert.deepEqual(cardLines(installed, 'pwhy-whole-0-style-notes'), ['No tool reads these files by itself.'], 'said once for Copilot CLI’s and Codex’s boxes');
});

test('the residual Its items grid takes the row when it is the first grid and has every tool’s column; a partial one gets a grid of the row’s own before it', () => {
  const draw = (tools: HarnessId[], states: MarketplaceView['states'][string]) => {
    setup(tools);
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
      states: { 'doc-kit': states },
      items: { 'doc-kit': { onNames: {}, problem: 'Its files couldn’t be read.', lines: [{ kind: 'skill', key: 'orphan', name: 'orphan', state: 'removed' }], on: {}, of: {} } },
    };
    market.details.set('/markets/team\u0000doc-kit', { reading: false, value: {
      skills: [{ name: 'writer', description: 'Writes.', text: '# W', path: 'skills/writer' }], commands: [], agents: [], instructions: [], onlyInstructions: false,
      hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    } });
    const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: [] });
    return renderPage({ ...base, marketplaces: [sw] }, sw);
  };
  const full = draw(['pi-cli', 'opencode-cli'], {});
  const fallback = findNode(full, el => hasClass(el, 'plugin-items-section'))!;
  assert.ok(hasClass(underHead(fallback), 'plugin-whole-row'), 'the row is under Its items’ head');
  assert.equal(fallback.attrs['data-cols'], '2');
  const items = findNode(full, el => hasClass(el, 'plugin-grid') && el.attrs['aria-label'] === 'Items')!;
  assert.equal(wholeRowOf(items), undefined, 'the Items grid has none');
  const partial = draw(['claude-cli', 'pi-cli'], { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } });
  const grids = findAll(partial, el => hasClass(el, 'plugin-grid'));
  assert.deepEqual(grids.map(grid => grid.attrs['aria-label']), ['Plugin', 'Its items', 'Items'], 'the row’s own grid comes first');
  assert.ok(findById(wholeCellOf(partial, 'claude-cli')!, 'pbox-0-doc-kit-claude-cli'), 'Claude Code keeps its box');
  assert.ok(findById(wholeCellOf(partial, 'claude-cli')!, 'puninstall-0-doc-kit-claude-cli'), 'and its Uninstall…');
});

test('his own name with no row in the grid gets its take in the strip under the row, naming the tool where a local copy is confirmed; what a take keeps is on its hover', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.home = { ...state.home!, skills: { ...state.home!.skills, items: [
    { key: 'audit-check', name: 'audit-check', description: '', copies: { 'pi-cli': { hash: 'h1' }, 'opencode-cli': { hash: 'h1' } }, on: true, except: [], cannot: {}, edited: [] },
    { key: 'lint-check', name: 'lint-check', description: '', copies: { 'pi-cli': { hash: 'h2' } }, on: true, except: [], cannot: {}, edited: [] },
  ] as unknown as NonNullable<typeof state.home>['skills']['items'] } };
  const own = (name: string) => ({ name, kind: 'skill' as const, key: name, hasCopy: true as const });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
    items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 0, 'opencode-cli': 0 }, of: { 'pi-cli': 2, 'opencode-cli': 1 }, yours: { 'pi-cli': [own('audit-check'), own('lint-check')], 'opencode-cli': [own('audit-check')] } } },
  };
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const strip = findNode(page, el => hasClass(el, 'plugin-whole-strip'))!;
  const kids = gridChildren(findNode(page, el => hasClass(el, 'plugin-grid'))!);
  assert.equal(kids.indexOf(strip), kids.indexOf(wholeRowOf(page)!) + 1, 'the strip sits right under the row');
  const lines = findAll(strip, el => hasClass(el, 'plugin-whole-yours'));
  assert.deepEqual(lines.map(line => [line.attrs['data-tool'], textOf(line).split(',')[0]]), [['pi-cli', 'In Pi'], ['pi-cli', 'In Pi'], ['opencode-cli', 'In OpenCode']]);
  assert.equal(textOf(findById(strip, 'ptake-0-audit-kit-pi-cli-skill-audit-check')), 'Replace yours with the plugin’s audit-check');
  assert.equal(textOf(findById(strip, 'ptake-0-audit-kit-opencode-cli-skill-audit-check')), 'Replace yours with the plugin’s audit-check');
  assert.doesNotMatch(textOf(strip), /Using the plugin’s keeps/, 'no sentence for what a take keeps: each button’s hover says it');
  assert.equal(findNode(wholeRowOf(page)!, el => hasClass(el, 'plugin-whole-yours')), undefined, 'not in a cell');
});

test('Uninstall… opens its question in the strip under the row, full width, Cancel focused, and Escape gives the focus back', () => {
  const { view, entry } = releaseHelper();
  const detail = (market.details.get('/markets/team\u0000release-helper') as { value: PluginDetail }).value;
  api.pluginDetail = async () => detail;
  setRenderer(() => { renderPage(view, entry); });
  try {
    renderPage(view, entry);
    findById(renderedRoot!, 'puninstall-0-release-helper-claude-cli')!.click();
    const page = renderedRoot!;
    const strip = findNode(page, el => hasClass(el, 'plugin-whole-strip'))!;
    const ask = findNode(strip, el => hasClass(el, 'uninstall-ask'))!;
    assert.ok(ask, 'the question is in the strip');
    assert.equal(findNode(wholeRowOf(page)!, el => hasClass(el, 'uninstall-ask')), undefined, 'not in a cell');
    assert.equal(gridChildren(strip).at(-1), ask, 'last in the strip');
    const slot = findNode(wholeCellOf(page, 'claude-cli')!, el => hasClass(el, 'plugin-uninstall-slot'))!;
    assert.equal(slot.attrs['aria-hidden'], 'true', 'a hidden Uninstall… keeps the cell’s room');
    assert.equal(findAll(wholeRowOf(page)!, el => hasClass(el, 'plugin-whole-cell')).length, 6, 'every tool keeps its cell');
    assert.ok(findById(ask, 'puninstall-0-release-helper-claude-cli-confirm'), 'its confirm keeps its id');
    assert.ok(findById(ask, 'puninstall-0-release-helper-claude-cli-cancel')!.focused > 0, 'Cancel has the focus');
    let stopped = false;
    (ask as FakeNode & { onkeydown?: (event: { key: string; stopPropagation(): void }) => void }).onkeydown!({ key: 'Escape', stopPropagation: () => { stopped = true; } });
    assert.ok(stopped, 'Escape stops at the question');
    assert.equal(findNode(renderedRoot!, el => hasClass(el, 'uninstall-ask')), undefined);
    assert.ok(findById(renderedRoot!, 'puninstall-0-release-helper-claude-cli')!.focused > 0, 'Uninstall… has the focus again');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
    market.asking = undefined;
  }
});

test('a tool that takes no plugins shows how many of its items are on, those its own settings keep out not counted or named, its box saying what they keep out', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
    states: { 'doc-kit': {} },
    items: { 'doc-kit': {
      lines: [], on: { 'pi-cli': 1, 'opencode-cli': 3 }, of: { 'pi-cli': 3, 'opencode-cli': 3 }, keptOut: { 'opencode-cli': 1 },
      onNames: { 'pi-cli': [{ name: 'sql-reviewer', yours: true }], 'opencode-cli': [{ name: 'pdf-reader' }, { name: 'table-clean' }, { name: 'charts', keptOut: true }] },
    } },
  };
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const pi = factOf(page, 'pi-cli')!, opencode = factOf(page, 'opencode-cli')!;
  assert.deepEqual([textOf(pi), pi.attrs.title], ['1 of 3', '1 of 3 on: sql-reviewer (yours)']);
  assert.deepEqual([textOf(opencode), opencode.attrs.title], ['2 of 3', '2 of 3 on: pdf-reader and table-clean']);
  assert.match(findById(page, 'pbox-0-doc-kit-opencode-cli')!.attrs.title ?? '', /^OpenCode: 2 of its 3 items are on there \(OpenCode’s own settings keep 1 out\)/);
  assert.equal(findById(page, 'pwhy-whole-0-doc-kit'), undefined, 'every box can be pressed: no (i)');
});

test('a box held by a tool that lists the plugin with its files gone says that tool’s own reason once in the row’s (i), never just Unknown', () => {
  const reason = 'Claude Code lists it, but its files couldn’t be read.';
  const { view, entry } = releaseHelper({ 'claude-cli': { state: 'not-known', reason } });
  const page = renderPage(view, entry);
  assert.equal(findById(page, 'pbox-0-release-helper-claude-cli')!.attrs.disabled !== undefined, true, 'its box can’t act (and Tab skips it)');
  const line = cardLines(page, 'pwhy-whole-0-release-helper').find(each => each.startsWith('Claude Code'));
  assert.equal(line, reason);
  assert.doesNotMatch(cardLines(page, 'pwhy-whole-0-release-helper').join('\n'), /Unknown/);
  assert.equal(textOf(wholeCellOf(page, 'claude-cli')), '', 'no fact under a held box');
});

test('a tool whose own settings keep out every item on there shows no count under its box; its box says why', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
    states: { 'doc-kit': {} },
    items: { 'doc-kit': { onNames: {}, lines: [], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, keptOut: { 'pi-cli': 1 } } },
  };
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  assert.equal(factOf(page, 'pi-cli'), undefined, 'no 0 of 1');
  assert.match(findById(page, 'pbox-0-doc-kit-pi-cli')!.attrs.title ?? '', /^Pi: 0 of its 1 items are on there \(Pi’s own settings keep 1 out\)/);
  assert.equal(findById(page, 'pwhy-whole-0-doc-kit'), undefined, 'its box can be pressed: no (i)');
});

test('each cell of the plugin row names its tool to a screen reader: its box, and Uninstall from <Tool>…', () => {
  const { view, entry } = releaseHelper();
  const page = renderPage(view, entry);
  const named = { 'claude-cli': 'Claude Code', 'copilot-cli': 'Copilot CLI', 'codex-cli': 'Codex', 'pi-cli': 'Pi', 'opencode-cli': 'OpenCode', 'antigravity-cli': 'Antigravity' } as const;
  for (const tool of SIX_TOOLS) assert.match(findById(page, `pbox-0-release-helper-${tool}`)!.attrs['aria-label'] ?? '', new RegExp(named[tool]), `${tool}’s box names its tool`);
  assert.equal(findById(page, 'puninstall-0-release-helper-claude-cli')!.attrs['aria-label'], 'Uninstall from Claude Code…');
  assert.equal(textOf(findById(page, 'puninstall-0-release-helper-claude-cli')), 'Uninstall…', 'the visible word stays');
});

test('a count under a box names what is on there, his own named (yours), past three names the first three and how many more', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'doc-kit', version: '1.0.0', description: 'Docs.', folder: 'plugins/doc-kit' }],
    states: { 'doc-kit': {} },
    items: { 'doc-kit': {
      lines: [], of: { 'pi-cli': 3, 'opencode-cli': 6 }, on: { 'pi-cli': 1, 'opencode-cli': 5 }, keptOut: { 'opencode-cli': 1 },
      onNames: {
        'pi-cli': [{ name: 'sql-reviewer', yours: true }],
        'opencode-cli': [{ name: 'pdf-reader' }, { name: 'sql-reviewer', yours: true }, { name: 'table-clean', keptOut: true }, { name: 'charts' }, { name: 'slides' }],
      },
    } },
  };
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const pi = factOf(page, 'pi-cli')!, opencode = factOf(page, 'opencode-cli')!;
  assert.deepEqual([textOf(pi), pi.attrs.title, pi.attrs['aria-description']], ['1 of 3', '1 of 3 on: sql-reviewer (yours)', '1 of 3 on: sql-reviewer (yours)']);
  assert.deepEqual([textOf(opencode), opencode.attrs.title], ['4 of 6', '4 of 6 on: pdf-reader, sql-reviewer (yours), charts and 1 more'], 'one kept out by its own settings is not named');
});

/**
 * release-helper in Walk 21's update-waiting state: the marketplace at 0.5.0, Claude Code's copy at 0.4.1 (behind, so the page's
 * Update updates it whole) and Copilot CLI's at 0.6.0 (newer: nothing updates it); release-notes linked in Pi and OpenCode with its
 * Library line waiting (`lines`), Claude Code's copy of it differing. drafts differs only in Copilot CLI's copy, mixed in both, and
 * release-reviewer, ship and GUIDE.md in Claude Code's. `lines` and `parts` add Library lines and the marketplace's skills.
 */
function waitingRelease({ lines = [], parts = [], canWrite = true, hooks = [] }: { lines?: Record<string, unknown>[]; parts?: string[]; canWrite?: boolean; hooks?: Record<string, unknown>[] } = {}) {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:release-helper@team', label: 'plugin release-helper', removed: false };
  const keys = ['release-notes', ...parts];
  state.home = {
    ...baseHome(tools),
    readId: 31,
    skills: {
      tools, notices: [], gate: { state: 'open' },
      items: keys.map(key => ({ key, name: key, copies: { 'pi-cli': { hash: `h-${key}`, at: 1 }, 'opencode-cli': { hash: `h-${key}`, at: 1 } }, paths: {}, cannot: {}, fromSource: fromPlugin,
        plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: ['pi-cli', 'opencode-cli'] } })),
      library: Object.fromEntries(keys.map(key => [key, { key, name: key, hash: `h-${key}`, on: true, except: [], applied: { 'pi-cli': `h-${key}`, 'opencode-cli': `h-${key}` }, source: 'plugin-release-helper',
        versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }] }])),
    },
  } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'release-helper', version: '0.5.0', description: 'Releases.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': {
      'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' },
      'copilot-cli': { state: 'installed', version: '0.6.0', path: '/tmp/cp' },
    } },
    items: { 'release-helper': {
      onNames: {}, on: { 'pi-cli': 1, 'opencode-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1 }, ready: true,
      lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'update', on: true, except: [] }, ...lines],
    } },
  } as unknown as MarketplaceView;
  const skill = (name: string, text: string) => ({ name, description: `${name}.`, text, path: `skills/${name}` });
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: {
    skills: [skill('release-notes', '# Notes v2'), skill('drafts', '# Drafts v2'), skill('mixed', '# Mixed v2'), ...parts.map(name => skill(name, `# ${name}`))],
    agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review v2', path: 'agents/release-reviewer.md' }],
    commands: [{ name: 'ship', description: 'Ship.', text: 'Ship v2', path: 'commands/ship.md' }],
    instructions: [{ name: 'GUIDE.md', description: 'Guide.', text: '# Guide v2', path: 'GUIDE.md' }],
    installed: {
      'claude-cli': { version: '0.4.1', skills: [skill('release-notes', '# Notes v1'), skill('drafts', '# Drafts v2'), skill('mixed', '# Mixed v1')],
        agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review v1', path: 'agents/release-reviewer.md' }],
        commands: [{ name: 'ship', description: 'Ship.', text: 'Ship v1', path: 'commands/ship.md' }],
        instructions: [{ name: 'GUIDE.md', description: 'Guide.', text: '# Guide v1', path: 'GUIDE.md' }] },
      'copilot-cli': { version: '0.6.0', skills: [skill('release-notes', '# Notes v2'), skill('drafts', '# Drafts v3'), skill('mixed', '# Mixed v3')], agents: [], commands: [], instructions: [] },
    },
    onlyInstructions: false, hooks, hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
    offeredItems: [...['release-notes', 'drafts', 'mixed', ...parts].map(key => ({ kind: 'skill', path: `skills/${key}`, key, name: key })),
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' }],
  } as unknown as PluginDetail });
  const base = { ...baseView(tools, entry), canWrite };
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const view = { ...base, marketplaces: [switched] } as PluginsView;
  return { view, entry: switched, page: () => renderPage(view, switched) };
}
const rowNamed = (page: FakeNode, id: string) => findNode(page, el => el.tag === 'li' && !!findById(el, id))!;
const waitsOf = (row: FakeNode) => findNode(row, el => hasClass(el, 'plugin-file-waits'));
const differsOf = (row: FakeNode) => findNode(row, el => hasClass(el, 'plugin-part-differs'));
const noteOf = (row: FakeNode) => { const note = findNode(row, el => hasClass(el, 'plugin-part-note')); return note ? textOf(note) : undefined; };

test('a plugin’s page draws Update once: the plugin row’s, naming where it writes; no item row draws one', () => {
  const page = waitingRelease().page();
  const updates = findAll(page, el => (el.attrs.id ?? '').startsWith('pupdate-'));
  assert.deepEqual(updates.map(el => [el.attrs.id, textOf(el)]), [['pupdate-0-release-helper', 'Update in Claude Code and the Library']]);
  assert.equal(findAll(page, el => el.tag === 'li' && !!findNode(el, child => (child.attrs.id ?? '').endsWith('-update'))).length, 0, 'no row holds an Update of its own');
});

test('an item the page’s Update would change says Update waiting after its name, its hover naming what that Update brings in line; a copy it doesn’t cover keeps its differs line', () => {
  const page = waitingRelease().page();
  const notes = rowNamed(page, 'pfile-0-skills-release-notes'), button = findById(page, 'pfile-0-skills-release-notes')!;
  const chip = waitsOf(notes);
  const both = 'Claude Code (0.4.1) differs from the marketplace’s copy. An update is ready for its Library copy. Update above brings it to 0.5.0 in Claude Code and the Library.';
  assert.deepEqual([textOf(chip), chip?.attrs.title, button.attrs['aria-description'], differsOf(notes), noteOf(notes)], ['Update waiting', both, both, undefined, undefined]);
  assert.equal(findNode(button, el => hasClass(el, 'plugin-file-name'))!.children.at(-1), chip, 'inside the row’s file button, after its name and file mark');
  const claudeOnly = 'Claude Code (0.4.1) differs from the marketplace’s copy. Update above brings it to 0.5.0 in Claude Code.';
  for (const id of ['pfile-0-agents-release-reviewer-md', 'pfile-0-commands-ship-md']) {
    const row = rowNamed(page, id);
    assert.deepEqual([textOf(waitsOf(row)), waitsOf(row)?.attrs.title, differsOf(row)], ['Update waiting', claudeOnly, undefined], id);
  }
  // Copilot CLI's newer copy is no update's: said apart, as before, beside Claude Code's that the Update covers.
  const mixed = rowNamed(page, 'pfile-0-skills-mixed');
  assert.deepEqual([waitsOf(mixed)?.attrs.title, textOf(differsOf(mixed))], [claudeOnly, 'Copilot CLI (0.6.0) differs from the marketplace’s copy']);
  const drafts = rowNamed(page, 'pfile-0-skills-drafts');
  assert.deepEqual([waitsOf(drafts), textOf(differsOf(drafts)), findById(page, 'pfile-0-skills-drafts')!.attrs['aria-description']],
    [undefined, 'Copilot CLI (0.6.0) differs from the marketplace’s copy', undefined]);
  // An instruction file no tool reads: its difference stays said, never Update waiting.
  const guide = rowNamed(page, 'pfile-0-GUIDE-md');
  assert.deepEqual([waitsOf(guide), textOf(differsOf(guide))], [undefined, 'Claude Code (0.4.1) differs from the marketplace’s copy']);
  // A home that can't be written has no Update: each difference is said as before, and nothing waits.
  const preview = waitingRelease({ canWrite: false }).page();
  const previewNotes = rowNamed(preview, 'pfile-0-skills-release-notes');
  assert.deepEqual([findAll(preview, el => hasClass(el, 'plugin-file-waits')).length, textOf(differsOf(previewNotes)), noteOf(previewNotes)],
    [0, 'Claude Code (0.4.1) differs from the marketplace’s copy', 'An update is ready']);
});

test('a waiting Library line says what the page’s Update does to it, only where that Update reads its items', () => {
  const lines = [
    { kind: 'skill', key: 'brand-new', name: 'brand-new', state: 'new', canCreate: true },
    { kind: 'skill', key: 'old-one', name: 'old-one', state: 'going', on: true, except: [] },
    { kind: 'skill', key: 'gone-here', name: 'gone-here', state: 'deleted' },
    { kind: 'skill', key: 'off-waiting', name: 'off-waiting', state: 'update', on: false, except: [] },
  ];
  const said = (page: FakeNode) => Object.fromEntries(['brand-new', 'old-one', 'gone-here', 'off-waiting', 'release-notes'].map(key => {
    const row = findNode(page, el => el.attrs['data-key'] === `skill:${key}`)!;
    const what = findNode(row, el => hasClass(el, 'plugin-part-note'));
    return [key, what ? textOf(what) : undefined];
  }));
  const fixture = () => waitingRelease({ lines, parts: ['brand-new', 'gone-here', 'off-waiting'] });
  assert.deepEqual(said(fixture().page()), {
    'brand-new': 'Update adds it to the Library',
    'old-one': 'No longer in the plugin: Update turns it off',
    'gone-here': 'Deleted here: Update or a tick brings it back',
    'off-waiting': undefined,
    'release-notes': undefined,
  });
  // Nothing reads its items (a home that can't be written): each says only what waits (create-eligible new line stays quiet).
  assert.deepEqual(said(waitingRelease({ lines, parts: ['brand-new', 'gone-here', 'off-waiting'], canWrite: false }).page()), {
    'brand-new': undefined,
    'old-one': 'No longer in the plugin',
    'gone-here': 'Deleted here: tick to bring it back',
    'off-waiting': 'An update is ready',
    'release-notes': 'An update is ready',
  });
});

test('the jump links name each section without counts; each heading keeps its count', () => {
  const start = { declaredIn: '/m/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } };
  const check = { declaredIn: '/m/hooks.json', event: 'PreToolUse', at: 1, launch: { shell: 'echo check' } };
  const page = waitingRelease({ hooks: [start, check] }).page();
  const jumps = findAll(findNode(page, el => hasClass(el, 'plugin-jumps'))!, el => el.tag === 'button');
  assert.deepEqual(jumps.map(el => [el.attrs.id, textOf(el)]), [
    ['pjump-plugin-sec-skills', 'Skills'], ['pjump-plugin-sec-agents', 'Agents'], ['pjump-plugin-sec-commands', 'Commands'],
    ['pjump-plugin-sec-instructions', 'Instructions'], ['pjump-plugin-sec-hooks', 'Hooks'],
  ]);
  assert.deepEqual(['plugin-sec-skills', 'plugin-sec-agents', 'plugin-sec-commands', 'plugin-sec-hooks', 'plugin-sec-other-hooks'].map(id => textOf(findById(page, id))),
    ['Skills (3)', 'Agents (1)', 'Commands (1)', 'Hooks that can add text (1)', 'Other hooks (1)']);
  const others = waitingRelease({ hooks: [check] }).page();
  assert.deepEqual(findAll(findNode(others, el => hasClass(el, 'plugin-jumps'))!, el => el.tag === 'button').map(el => [el.attrs.id, textOf(el)]).at(-1), ['pjump-plugin-sec-other-hooks', 'Hooks']);
});

test('the hooks name each copy’s version, not a sentence: As <Tool> (<version>), and a hook the chosen copy lacks says so where all its hooks files were read', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const start = { declaredIn: '/m/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo start' } };
  const prompt = { declaredIn: '/m/hooks.json', event: 'UserPromptSubmit', at: 1, launch: { shell: 'echo prompt' } };
  const draw = (copies: { tool: HarnessId; version: string; hooks: typeof start[]; hooksUnread?: string[] }[], hookTool?: HarnessId) => {
    setup(tools);
    state.home = { ...baseHome(tools), mode: 'actual', pluginItems: copies.map(({ tool, version, hooks, hooksUnread }) => ({ tool, plugin: 'release-helper', marketName: 'team', version, items: [], listed: true, source: '/markets/team', hooks, ...(hooksUnread ? { hooksUnread } : {}) })) } as unknown as typeof state.home;
    market.nav = { source: '/markets/team', tab: 'plugins', plugin: 'release-helper', find: '', category: undefined, hookTool } as typeof market.nav;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'release-helper', version: '0.5.0', description: 'Releases.', folder: 'plugins/release-helper' }],
      states: { 'release-helper': Object.fromEntries(copies.map(({ tool, version }) => [tool, { state: 'installed', version, path: `/tmp/${tool}` }])) },
    } as unknown as MarketplaceView;
    market.details.set('/markets/team\u0000release-helper', { reading: false, value: {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [start, prompt], hooksByTool: {},
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
    } as unknown as PluginDetail });
    const base = baseView(tools, entry), switched = withSwitches(base, entry, { on: true, except: [] });
    const strip = findById(renderPage({ ...base, marketplaces: [switched] }, switched), 'plugin-session-hooks')!;
    const tags = findAll(strip, el => el.className === 'session-hook').map(row => findAll(row, el => hasClass(el, 'session-when')).map(textOf).slice(1).join(''));
    return { strip, tags, options: findAll(strip, el => el.tag === 'option').map(textOf), copy: findById(strip, 'plugin-hook-copy') };
  };
  const two = draw([{ tool: 'claude-cli', version: '0.4.1', hooks: [start] }, { tool: 'codex-cli', version: '0.5.0', hooks: [start] }]);
  assert.deepEqual([two.options, two.tags, findAll(two.strip, el => hasClass(el, 'plugin-version-differs')).length, two.copy],
    [['As Claude Code (0.4.1)', 'As Codex (0.5.0)'], ['', 'Not in 0.4.1'], 0, undefined], 'Claude Code’s copy chosen first; its declarations lack the prompt hook');
  assert.deepEqual(draw([{ tool: 'claude-cli', version: '0.4.1', hooks: [start] }, { tool: 'codex-cli', version: '0.5.0', hooks: [start] }], 'codex-cli').tags, ['', 'marketplace only'], 'the chosen copy at the marketplace’s version');
  const one = draw([{ tool: 'claude-cli', version: '0.4.1', hooks: [start] }]);
  assert.deepEqual([textOf(one.copy), findAll(one.strip, el => el.tag === 'select').length, one.tags], ['Runs as Claude Code (0.4.1)', 0, ['', 'Not in 0.4.1']]);
  // A hooks file of that copy couldn't be read: what it lacks isn't known, so nothing says so.
  assert.deepEqual(draw([{ tool: 'claude-cli', version: '0.4.1', hooks: [start], hooksUnread: ['/tmp/claude-cli/hooks/more.json'] }]).tags, ['', 'Marketplace copy']);
  assert.equal(draw([{ tool: 'claude-cli', version: '0.5.0', hooks: [start] }]).copy, undefined, 'one copy at the marketplace’s version: nothing in the chooser’s place');
  // Copilot CLI's copy declares the prompt hook but takes no text from it: its absence from the rows is not established.
  assert.deepEqual(draw([{ tool: 'copilot-cli', version: '0.4.1', hooks: [start, prompt] }]).tags, ['', 'Marketplace copy']);
});

test('an opened row the page’s Update would change says why it waits inside its file, for a keyboard as for a pointer', () => {
  const { page } = waitingRelease();
  market.opened.add('/markets/team\u0000release-helper\u0000skills\u0000skills/release-notes');
  try {
    const row = rowNamed(page(), 'pfile-0-skills-release-notes');
    const why = findNode(findNode(row, el => hasClass(el, 'plugin-file'))!, el => hasClass(el, 'plugin-file-waits-why'));
    assert.equal(textOf(why), 'Claude Code (0.4.1) differs from the marketplace’s copy. An update is ready for its Library copy. Update above brings it to 0.5.0 in Claude Code and the Library.');
    assert.equal(findNode(rowNamed(page(), 'pfile-0-skills-drafts'), el => hasClass(el, 'plugin-file-waits-why')), undefined, 'a closed row, or one nothing waits on, says nothing more');
  } finally { afterPluginPageDrawn(); }
});

/**
 * Each copy as the page's Update treats it: Claude Code's at 0.4.1 (behind the marketplace's 0.5.0: its update brings what both
 * list to 0.5.0 and drops what 0.5.0 doesn't list), Codex's at 0.5.0 with edited (a same-version update rewrites the parts both
 * list, never one Codex lists by its own rules: codex-extra, or moved, at another path), Copilot CLI's at 0.6.0 (nothing updates it).
 */
test('Update waiting says what the page’s Update does to each copy: brings a behind or edited copy to its version, removes a part the new version lacks; a same-version copy’s own part keeps its differs line; Only in names every holder, Present in a subset', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  setup(tools);
  const skill = (name: string, text: string, path = `skills/${name}`) => ({ name, description: `${name}.`, text, path });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'release-helper', version: '0.5.0', description: 'Releases.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': {
      'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' },
      'copilot-cli': { state: 'installed', version: '0.6.0', path: '/tmp/cp' },
      'codex-cli': { state: 'installed', version: '0.5.0', path: '/tmp/cx' },
    } },
  } as unknown as MarketplaceView;
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: {
    skills: [skill('edited', '# E v2'), skill('moved', '# M')], agents: [], commands: [], instructions: [],
    installed: {
      'claude-cli': { version: '0.4.1', skills: [skill('edited', '# E v2'), skill('moved', '# M', 'skills/old-moved'), skill('old-one', '# Old'), skill('legacy', '# L')], agents: [], commands: [], instructions: [] },
      'copilot-cli': { version: '0.6.0', skills: [skill('legacy', '# L')], agents: [], commands: [], instructions: [] },
      'codex-cli': { version: '0.5.0', skills: [skill('edited', '# E v1'), skill('moved', '# M', 'skills/old-moved'), skill('codex-extra', '# X')], agents: [], commands: [], instructions: [] },
    },
    onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '0.5.0', offered: true,
    offeredItems: ['edited', 'moved'].map(key => ({ kind: 'skill', path: `skills/${key}`, key, name: key })),
  } as unknown as PluginDetail });
  const base = baseView(tools, entry), switched = withSwitches(base, entry, { on: true, except: [] });
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);
  assert.equal(textOf(findById(page, 'pupdate-0-release-helper')), 'Update in Claude Code and Codex');
  const said = (id: string) => { const row = rowNamed(page, id); return [waitsOf(row)?.attrs.title, differsOf(row) ? textOf(differsOf(row)) : undefined]; };
  assert.deepEqual(said('pfile-0-skills-edited'), ['Codex (0.5.0) differs from the marketplace’s copy. Update above brings it to the marketplace’s copy in Codex.', undefined]);
  assert.deepEqual(said('pfile-0-skills-moved'), ['In Claude Code (0.4.1) this skill sits in another folder. Update above brings it to 0.5.0 in Claude Code.', 'In Codex (0.5.0) this skill sits in another folder.']);
  assert.deepEqual(said('pfile-0-skills-old-one'), ['Only in Claude Code (0.4.1). Update above removes it from Claude Code.', undefined]);
  assert.deepEqual(said('pfile-0-skills-legacy'), ['Present in Claude Code (0.4.1). Update above removes it from Claude Code.', 'Present in Copilot CLI (0.6.0)']);
  assert.deepEqual(said('pfile-0-skills-codex-extra'), [undefined, 'Only in Codex (0.5.0)']);
  // Codex behind too (0.4.1): Codex reads its own manifest, not the listing this page reads by Claude Code's rules, so whether
  // 0.5.0 still has codex-extra for Codex isn't known: its differs line stays, never "removes it from Codex".
  const behind: MarketplaceView = { ...switched, states: { 'release-helper': { ...switched.states['release-helper'], 'codex-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cx' } } } };
  const detail = (market.details.get('/markets/team\u0000release-helper') as { value: PluginDetail }).value;
  market.details.set('/markets/team\u0000release-helper', { reading: false, value: { ...detail, installed: { ...detail.installed, 'codex-cli': { ...detail.installed!['codex-cli']!, version: '0.4.1' } } } as PluginDetail });
  const older = renderPage({ ...base, marketplaces: [behind] }, behind);
  const saidOlder = (id: string) => { const row = rowNamed(older, id); return [waitsOf(row)?.attrs.title, differsOf(row) ? textOf(differsOf(row)) : undefined]; };
  assert.deepEqual(saidOlder('pfile-0-skills-codex-extra'), [undefined, 'Only in Codex (0.4.1)']);
  assert.deepEqual(saidOlder('pfile-0-skills-old-one'), ['Only in Claude Code (0.4.1). Update above removes it from Claude Code.', undefined], 'Claude Code reads the listing’s way: its absence is known');
});

// ---------- The plugin page's cells and rows: a cell's word is its own mark, a name of his is said once ----------

const PUZZLE_PATH = 'M15.39 4.39';
const gridRowOf = (page: FakeNode, row: string) => findNode(page, el => el.tag === 'li' && (el.attrs['data-key'] === row || el.children.some(child => (child as FakeNode | undefined)?.attrs?.id === row)))!;
/** A grid row's cell in one tool, the row named by its `kind:key` or its file's toggle id. */
const rowCellOf = (page: FakeNode, row: string, tool: HarnessId) => findNode(gridRowOf(page, row), el => hasClass(el, 'skill-switch') && el.attrs['data-tool'] === tool)!;
/** release-helper with Claude Code's 0.4.1 read: its skill on there with the plugin, its agent's own switch there; its parts offered alone elsewhere. */
function releaseHelperRead(view = releaseHelper()) {
  (state.home as unknown as { pluginItems: unknown[] }).pluginItems = [{ tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', version: '0.4.1', listed: true,
    items: [{ kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' }, { kind: 'agent', name: 'release-reviewer', keyName: 'release-reviewer', description: '' }] }];
  const detail = (market.details.get('/markets/team\u0000release-helper') as { value: PluginDetail }).value;
  detail.offeredItems = [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }, { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' }];
  return view;
}

test('a cell’s word is a mark of its own: On beside the plugin mark, or a dash, reached by hover, focus and click, its card the cell’s reason', () => {
  const { view, entry } = releaseHelperRead();
  const page = renderPage(view, entry);
  const on = rowCellOf(page, 'pfile-0-skills-release-notes', 'claude-cli'), onMark = markOf(on)!;
  assert.deepEqual([on.attrs['data-cell'], on.attrs['data-tool-label'], on.attrs.title, on.attrs['aria-label']], ['with-plugin', 'Claude Code', undefined, undefined], 'the slot keeps its data, no title or name of its own');
  assert.equal(onMark.attrs.id, 'pcellwhy-0-release-helper-skill-0-skills-release-notes-claude-cli');
  assert.equal(textOf(onMark), 'On');
  assert.ok(String((findNode(onMark, el => el.tag === 'svg') as { innerHTML?: string } | undefined)?.innerHTML ?? '').includes(PUZZLE_PATH), 'the Library’s plugin mark before On');
  assert.equal(onMark.attrs['aria-label'], 'About release-notes in Claude Code: On');
  assert.equal(cellCard(on), 'On in Claude Code with release-helper. No switch for a single skill here; its box above turns release-helper off.');
  const dash = rowCellOf(page, 'pfile-0-agents-release-reviewer-md', 'antigravity-cli'), dashMark = markOf(dash)!;
  assert.deepEqual([textOf(dashMark), dashMark.attrs['aria-label'], cellCard(dash)], ['–', 'About release-reviewer in Antigravity', 'Antigravity takes no agents.']);
  assert.equal(findNode(dashMark, el => el.tag === 'svg'), undefined, 'a dash has no plugin mark');
  assert.deepEqual([dash.attrs.title, dash.attrs['aria-label']], [undefined, undefined]);
  // An unreadable-copy dash also avoids asserting absence in its accessible name while keeping its card specific.
  (state.home as unknown as { pluginItems: unknown[] }).pluginItems = [{ tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', version: '0.4.1', listed: true, problem: 'Unreadable', items: [] }];
  const unreadPage = renderPage(view, entry);
  const unreadDash = rowCellOf(unreadPage, 'pfile-0-skills-release-notes', 'claude-cli'), unreadMark = markOf(unreadDash)!;
  assert.deepEqual([textOf(unreadMark), unreadMark.attrs['aria-label']], ['–', 'About release-notes in Claude Code']);
  assert.match(cellCard(unreadDash), /can’t be read\./);
  // A switch stays a switch: its cell holds no mark.
  assert.equal(markOf(rowCellOf(page, 'pfile-0-agents-release-reviewer-md', 'claude-cli')), undefined);
});

test('a row’s (i) only beside a switch that can’t be pressed: none on release-helper as it opens; on a preview home, greyed switches sharing one reason group onto one line', () => {
  const { view, entry } = releaseHelperRead();
  const rowWhys = (page: FakeNode) => findAll(page, el => /^pwhy-(row|item)-/.test(el.attrs.id ?? ''));
  assert.deepEqual(rowWhys(renderPage(view, entry)), [], 'no (i) at any item row’s end');
  const preview = renderPage({ ...view, canWrite: false, reason: PREVIEW_ONLY }, entry);
  const notesWhy = rowWhys(preview).find(el => (el.attrs.id ?? '').includes('release-notes'))!;
  assert.ok(notesWhy, 'release-notes’ greyed switches get the row’s (i)');
  const lines = cardLines(preview, notesWhy.attrs.id!);
  assert.deepEqual(lines, [`Copilot CLI, Codex, Pi, OpenCode and Antigravity: ${PREVIEW_ONLY}`], 'tools sharing one disabled reason group onto one line; Claude Code’s On is its own card');
});

/** audit-kit after its Pi tick met his own audit-check: a part row for it, a name of his in Pi and OpenCode (OpenCode's take held); `localInPi` sets `YourName.hasCopy` and `homeHasInPi` (default `localInPi`) controls `state.home`'s copy snapshot. */
function auditKitYours(withFiles = true, localInPi = true, homeHasInPi = localInPi) {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  setup(tools);
  state.home = { ...state.home!, skills: { ...state.home!.skills, items: [
    { key: 'audit-check', name: 'audit-check', description: '', copies: homeHasInPi ? { 'pi-cli': { hash: 'h-own' } } : { 'claude-cli': { hash: 'h-own' } }, on: true, except: homeHasInPi ? [] : ['pi-cli'], cannot: {}, edited: [] },
    { key: 'lint-check', name: 'lint-check', description: '', copies: homeHasInPi ? { 'pi-cli': { hash: 'h-lint' } } : { 'claude-cli': { hash: 'h-lint' } }, on: true, except: homeHasInPi ? [] : ['pi-cli'], cannot: {}, edited: [] },
  ] as unknown as NonNullable<typeof state.home>['skills']['items'] } };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
    items: {
      'audit-kit': {
        onNames: {},
        lines: [{ kind: 'skill', key: 'audit-check', name: 'audit-check', state: 'not-brought', why: 'you keep your own' }],
        on: { 'pi-cli': 0, 'opencode-cli': 0 }, of: { 'pi-cli': 1, 'opencode-cli': 1 },
        yours: {
          'pi-cli': [{ kind: 'skill', key: 'audit-check', name: 'audit-check', ...(localInPi ? { hasCopy: true as const } : {}) }],
          'opencode-cli': [{ kind: 'skill', key: 'audit-check', name: 'audit-check', held: { why: 'OpenCode reads yours from another folder.' } }],
        },
      },
    },
  };
  if (withFiles) {
    market.details.set('/markets/team\u0000audit-kit', { reading: false, value: {
      skills: [{ name: 'audit-check', description: 'Checks PRs.', text: '# Audit', path: 'skills/audit-check' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/audit-check', key: 'audit-check', name: 'audit-check' }],
    } as unknown as PluginDetail });
  }
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['claude-cli'] });
  return { view: { ...base, marketplaces: [sw] } as PluginsView, entry: sw };
}
const TAKE_SAID = (tool: string) => `Puts the plugin’s audit-check in ${tool} in place of yours. Yours is kept as a version, your other tools keep theirs, and Undo gives yours back.`;
const TAKE_SAID_LIB = (tool: string) => `Puts the plugin’s audit-check in ${tool}. Your Library copy is kept as a version, your other tools keep theirs, and Undo gives yours back.`;

test('a name of his with a row is said on that row: Replace yours in Pi with the plugin’s when Pi holds a local copy, deduplicated reason in its cell’s card, nothing in the strip', async () => {
  const { view, entry } = auditKitYours(true, true);
  const page = renderPage(view, entry);
  const row = findNode(page, el => el.attrs['data-key'] === 'skill:audit-check')!;
  const take = findById(findNode(row, el => hasClass(el, 'plugin-part-meta'))!, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.ok(take, 'the take is on audit-check’s line');
  assert.deepEqual([textOf(take), take.attrs.title, take.attrs['aria-description'], take.attrs['aria-label']],
    ['Replace yours in Pi with the plugin’s', TAKE_SAID('Pi'), TAKE_SAID('Pi'), 'Replace yours in Pi with the plugin’s audit-check']);
  assert.equal(take.attrs['aria-label']?.includes(textOf(take)), true, 'accessible name contains visible button label verbatim');
  assert.equal(findById(page, 'ptake-0-audit-kit-opencode-cli-skill-audit-check'), undefined, 'OpenCode’s take can’t land there: no button');
  assert.equal(cellCard(rowCellOf(page, 'skill:audit-check', 'pi-cli')), 'audit-check: you keep your own skill by that name, not the plugin’s.', 'Pi’s cell card states it once without repeating Not brought in');
  assert.equal(cellCard(rowCellOf(page, 'skill:audit-check', 'opencode-cli')), 'audit-check: you keep your own skill by that name, not the plugin’s. OpenCode reads yours from another folder.', 'and OpenCode’s states it once with why the take is held');
  const strip = findNode(page, el => hasClass(el, 'plugin-whole-strip'));
  assert.equal(findNode(strip, el => hasClass(el, 'plugin-whole-yours')), undefined, 'no line for it in the strip');
  assert.doesNotMatch(textOf(page), /Using the plugin’s keeps yours/);
  const calls: unknown[][] = [];
  api.takePluginItem = async (...args: unknown[]) => { calls.push(args); return { done: [] }; };
  api.plugins = async () => null;
  api.look = async () => state.home;
  setRenderer(() => {});
  try {
    take.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(calls.map(args => [args[1], args[2], args[3]]), [['audit-kit', { kind: 'skill', key: 'audit-check' }, 'pi-cli']], 'usePlugins for Pi and that name');
  } finally {
    delete api.takePluginItem;
  }
});

test('a name of his with no row (or a fallback Its items row with no cells) stays in the strip: confirmed local copy uses Replace yours; the same content says so, with no button', () => {
  const { view, entry } = auditKitYours(false, true);
  const items = entry.items!['audit-kit']!;
  items.yours!['pi-cli'] = [...items.yours!['pi-cli']!, { kind: 'skill', key: 'lint-check', name: 'lint-check', hasCopy: true, same: true }];
  const page = renderPage(view, entry);
  const fallbackRow = findNode(findNode(page, el => hasClass(el, 'plugin-items-section'))!, el => el.attrs['data-key'] === 'skill:audit-check')!;
  assert.ok(fallbackRow, 'audit-check is a fallback Its items row');
  assert.equal(findNode(fallbackRow, el => hasClass(el, 'skill-switches')), undefined, 'the fallback row has no tool cells, so its take stays in the strip');
  const lines = findAll(findNode(page, el => hasClass(el, 'plugin-whole-strip'))!, el => hasClass(el, 'plugin-whole-yours'));
  assert.deepEqual(lines.map(textOf), [
    'In Pi, you keep your own audit-check.Replace yours with the plugin’s audit-check',
    'In Pi, lint-check is the same as yours, so yours stays.',
    'OpenCode: audit-check: you keep your own skill by that name, not the plugin’s. OpenCode reads yours from another folder.',
  ]);
  const take = findById(page, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.deepEqual([take.attrs.title, take.attrs['aria-description']], [TAKE_SAID('Pi'), TAKE_SAID('Pi')]);
  assert.doesNotMatch(textOf(page), /Using the plugin’s keeps yours/, 'each button’s hover says what a take keeps');
});

test('a name of his kept in the Library only (no local copy in Pi) avoids claiming replacement on both its row and the strip', () => {
  const rowCase = auditKitYours(true, false);
  const rowPage = renderPage(rowCase.view, rowCase.entry);
  const rowTake = findById(rowPage, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.deepEqual([textOf(rowTake), rowTake.attrs.title, rowTake.attrs['aria-description'], rowTake.attrs['aria-label']],
    ['Use the plugin’s copy in Pi', TAKE_SAID_LIB('Pi'), TAKE_SAID_LIB('Pi'), 'Use the plugin’s copy in Pi: audit-check']);
  assert.equal(rowTake.attrs['aria-label']?.includes(textOf(rowTake)), true, 'accessible name contains visible button label verbatim');
  assert.equal(cellCard(rowCellOf(rowPage, 'skill:audit-check', 'pi-cli')), 'audit-check: you keep your own skill by that name, not the plugin’s.');
  const stripCase = auditKitYours(false, false);
  stripCase.entry.items!['audit-kit']!.yours!['pi-cli'] = [...stripCase.entry.items!['audit-kit']!.yours!['pi-cli']!, { kind: 'skill', key: 'lint-check', name: 'lint-check', same: true }];
  const stripPage = renderPage(stripCase.view, stripCase.entry);
  const lines = findAll(findNode(stripPage, el => hasClass(el, 'plugin-whole-strip'))!, el => hasClass(el, 'plugin-whole-yours'));
  assert.deepEqual(lines.map(textOf), [
    'In the Library, you keep your own audit-check.Use the plugin’s audit-check in Pi',
    'In the Library, lint-check is the same as yours, so yours stays.',
    'OpenCode: audit-check: you keep your own skill by that name, not the plugin’s. OpenCode reads yours from another folder.',
  ]);
  const stripTake = findById(stripPage, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.deepEqual([stripTake.attrs.title, stripTake.attrs['aria-description']], [TAKE_SAID_LIB('Pi'), TAKE_SAID_LIB('Pi')]);
});

test('take wording and strip lines follow YourName.hasCopy when app.home disagrees', () => {
  // Fresh marketplace read sees a local copy in Pi (hasCopy: true) while app.home still has none.
  const localRow = auditKitYours(true, true, false);
  const localRowTake = findById(renderPage(localRow.view, localRow.entry), 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.deepEqual([textOf(localRowTake), localRowTake.attrs.title, localRowTake.attrs['aria-description'], localRowTake.attrs['aria-label']],
    ['Replace yours in Pi with the plugin’s', TAKE_SAID('Pi'), TAKE_SAID('Pi'), 'Replace yours in Pi with the plugin’s audit-check']);
  const localStrip = auditKitYours(false, true, false);
  localStrip.entry.items!['audit-kit']!.yours!['pi-cli'] = [...localStrip.entry.items!['audit-kit']!.yours!['pi-cli']!, { kind: 'skill', key: 'lint-check', name: 'lint-check', hasCopy: true, same: true }];
  const localStripPage = renderPage(localStrip.view, localStrip.entry);
  assert.deepEqual(findAll(findNode(localStripPage, el => hasClass(el, 'plugin-whole-strip'))!, el => hasClass(el, 'plugin-whole-yours')).map(textOf), [
    'In Pi, you keep your own audit-check.Replace yours with the plugin’s audit-check',
    'In Pi, lint-check is the same as yours, so yours stays.',
    'OpenCode: audit-check: you keep your own skill by that name, not the plugin’s. OpenCode reads yours from another folder.',
  ]);
  assert.equal(findById(localStripPage, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!.attrs.title, TAKE_SAID('Pi'));

  // Fresh marketplace read sees no local copy in Pi (hasCopy omitted) while app.home still carries a stale copy.
  const libRow = auditKitYours(true, false, true);
  const libRowTake = findById(renderPage(libRow.view, libRow.entry), 'ptake-0-audit-kit-pi-cli-skill-audit-check')!;
  assert.deepEqual([textOf(libRowTake), libRowTake.attrs.title, libRowTake.attrs['aria-description'], libRowTake.attrs['aria-label']],
    ['Use the plugin’s copy in Pi', TAKE_SAID_LIB('Pi'), TAKE_SAID_LIB('Pi'), 'Use the plugin’s copy in Pi: audit-check']);
  assert.equal(libRowTake.attrs['aria-label']?.includes(textOf(libRowTake)), true, 'accessible name contains visible button label verbatim');
  const libStrip = auditKitYours(false, false, true);
  libStrip.entry.items!['audit-kit']!.yours!['pi-cli'] = [...libStrip.entry.items!['audit-kit']!.yours!['pi-cli']!, { kind: 'skill', key: 'lint-check', name: 'lint-check', same: true }];
  const libStripPage = renderPage(libStrip.view, libStrip.entry);
  assert.deepEqual(findAll(findNode(libStripPage, el => hasClass(el, 'plugin-whole-strip'))!, el => hasClass(el, 'plugin-whole-yours')).map(textOf), [
    'In the Library, you keep your own audit-check.Use the plugin’s audit-check in Pi',
    'In the Library, lint-check is the same as yours, so yours stays.',
    'OpenCode: audit-check: you keep your own skill by that name, not the plugin’s. OpenCode reads yours from another folder.',
  ]);
  assert.equal(findById(libStripPage, 'ptake-0-audit-kit-pi-cli-skill-audit-check')!.attrs.title, TAKE_SAID_LIB('Pi'));
});

test('a clash row comes down to its buttons: Replace Pi’s copy with the plugin’s, one per tool, no sentence on its line; the same on a fallback row', () => {
  const tools: HarnessId[] = ['pi-cli', 'opencode-cli', 'antigravity-cli'];
  const draw = (clashTools: HarnessId[], canWrite = true) => {
    setup(tools);
    const link = 'plugin:clash-kit@team';
    const item = { key: 'tdd', name: 'tdd', on: true, hash: 'h1', except: ['pi-cli', 'opencode-cli'], applied: { 'antigravity-cli': 'h1' }, own: {}, versions: [{ hash: 'h1', at: '2026-01-01T00:00:00Z', from: { how: 'source', link } }], source: link };
    state.home = { ...baseHome(tools), skills: { tools, notices: [], library: { tdd: item }, gate: { state: 'open' },
      items: [{ key: 'tdd', name: 'tdd', copies: { 'pi-cli': { hash: 'h-pi' }, 'opencode-cli': { hash: 'h-oc' }, 'antigravity-cli': { hash: 'h1' } }, paths: {}, cannot: {}, fromSource: { link },
        plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli', 'opencode-cli'], current: ['antigravity-cli'] } }] } } as unknown as typeof state.home;
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'clash-kit', version: '1.0.0', description: 'Clash.', folder: 'plugins/clash-kit' }],
      states: { 'clash-kit': {} },
      items: { 'clash-kit': { onNames: {}, on: { 'antigravity-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
        lines: [{ kind: 'skill', key: 'tdd', name: 'tdd', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli'] }],
        clashes: clashTools.map(tool => ({ tool, kind: 'skill' as const, key: 'tdd', name: 'tdd', clash: 'own' as const })) } },
    };
    market.details.set('/markets/team\u0000clash-kit', { reading: false, value: {
      skills: [{ name: 'tdd', description: 'TDD.', text: '# TDD', path: 'skills/tdd' }],
      commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
      offeredItems: [{ kind: 'skill', path: 'skills/tdd', key: 'tdd', name: 'tdd' }],
    } as unknown as PluginDetail });
    const b = baseView(tools, entry), sw = withSwitches(b, entry, { on: true, except: [] });
    return renderPage({ ...b, canWrite, marketplaces: [sw] }, sw);
  };
  const lineOf = (page: FakeNode) => findNode(findNode(page, el => el.attrs['data-key'] === 'skill:tdd')!, el => hasClass(el, 'plugin-part-meta'))!;
  const two = draw(['pi-cli', 'opencode-cli']);
  assert.equal(textOf(lineOf(two)), 'Replace Pi’s copy with the plugin’s·Replace OpenCode’s copy with the plugin’s', 'its buttons alone');
  assert.equal(findAll(lineOf(two), el => hasClass(el, 'meta-dot')).length, 1, 'row actions reuse dotted (.meta-dot)');
  const pi = findById(two, 'pclash-0-clash-kit-pi-cli-skill-tdd')!;
  assert.deepEqual([pi.attrs.title, pi.attrs['aria-description'], pi.attrs['aria-label']],
    ['Replaces Pi’s tdd; Pi’s copy is kept as a version, and Undo puts it back.', 'Replaces Pi’s tdd; Pi’s copy is kept as a version, and Undo puts it back.', 'Replace Pi’s copy with the plugin’s tdd']);
  const one = draw(['pi-cli']);
  assert.equal(textOf(lineOf(one)), 'Replace Pi’s copy with the plugin’s', 'one clash names its tool too');
  assert.match(cellCard(rowCellOf(one, 'skill:tdd', 'pi-cli')), /^Pi has its own copy of tdd\. The button on this row replaces it with the plugin’s\.$/, 'its cell’s card points at the button by what it does');
  // A fallback Its items row: the same button, no sentence.
  const tools2: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools2);
  const link = 'plugin:fb-kit@team';
  state.home = { ...baseHome(tools2), readId: 3, agents: { tools: tools2, notices: [], gate: { state: 'open' },
    library: { audit: { key: 'audit', name: 'audit', hash: 'h1', on: true, except: ['pi-cli'], applied: { 'opencode-cli': 'h1' }, source: 'plug-fb', versions: [{ hash: 'h1', at: '2026-12-01T00:00:00Z' }] } },
    items: [{ key: 'audit', name: 'audit', copies: { 'pi-cli': { hash: 'own-pi', at: 1 }, 'opencode-cli': { hash: 'h1', at: 1 } }, paths: {}, cannot: {}, fromSource: { link, label: 'fb-kit' },
      plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: ['pi-cli'], current: ['opencode-cli'] } }] } } as unknown as typeof state.home;
  const fbEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'fb-kit', version: '1.0.0', description: 'Fallback.', folder: 'plugins/fb-kit' }],
    states: { 'fb-kit': {} },
    items: { 'fb-kit': { onNames: {}, on: { 'opencode-cli': 1 }, of: { 'pi-cli': 1, 'opencode-cli': 1 },
      lines: [{ kind: 'agent', key: 'audit', name: 'audit', state: 'linked', on: true, except: ['pi-cli'] }],
      clashes: [{ tool: 'pi-cli', kind: 'agent', key: 'audit', name: 'audit', clash: 'own' }] } },
  };
  market.details.set('/markets/team\u0000fb-kit', { reading: false, value: null });
  const fbBase = baseView(tools2, fbEntry), fbSw = withSwitches(fbBase, fbEntry, { on: true, except: ['claude-cli', 'antigravity-cli'] });
  const fb = renderPage({ ...fbBase, marketplaces: [fbSw] }, fbSw);
  const what = findNode(findNode(fb, el => el.attrs['data-key'] === 'agent:audit')!, el => hasClass(el, 'plugin-outcome-what'))!;
  assert.equal(textOf(what), 'Replace Pi’s copy with the plugin’s');
  assert.ok(findById(what, 'pclash-0-fb-kit-pi-cli-agent-audit'));
});

test('Open in the Library is in the reader’s head, not on the row: its click opens the Library at the item; a fallback row’s name still does', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const fromPlugin = { link: 'plugin:kit@team', label: 'plugin kit', removed: false };
  state.home = { ...baseHome(tools), readId: 4, skills: { tools, notices: [], gate: { state: 'open' },
    items: ['notes', 'gone'].map(key => ({ key, name: key, copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } })),
    library: Object.fromEntries(['notes', 'gone'].map(key => [key, { key, name: key, hash: `h-${key}`, on: true, except: ['pi-cli'], applied: {}, source: 'plugin-kit', versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }] }])) } } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: { kit: { onNames: {}, on: {}, of: { 'pi-cli': 2 }, ready: true, lines: [
      { kind: 'skill', key: 'notes', name: 'notes', state: 'linked', on: true, except: ['pi-cli'] },
      { kind: 'skill', key: 'gone', name: 'gone', state: 'removed' },
    ] } },
  };
  market.details.set('/markets/team\u0000kit', { reading: false, value: {
    skills: [{ name: 'notes', description: 'Notes.', text: '# Notes', path: 'skills/notes' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: [{ kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }],
  } as unknown as PluginDetail });
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['pi-cli'] });
  const shut = renderPage({ ...base, marketplaces: [sw] }, sw);
  const row = (page: FakeNode) => findNode(page, el => el.attrs['data-key'] === 'skill:notes')!;
  assert.equal(findNode(row(shut), el => hasClass(el, 'plugin-part-link')), undefined, 'no Open in the Library on the row');
  assert.equal(findById(shut, 'pfile-library-0-skills-notes'), undefined, 'nor anywhere while its file is shut');
  market.opened.add('/markets/team\u0000kit\u0000skills\u0000skills/notes');
  const open = renderPage({ ...base, marketplaces: [sw] }, sw);
  const head = findNode(row(open), el => hasClass(el, 'plugin-file-sticky'))!;
  const link = findById(head, 'pfile-library-0-skills-notes')!;
  assert.deepEqual([textOf(link), link.attrs.title, link.attrs['aria-label']], ['Open in the Library', 'Open notes in the Library', 'Open notes in the Library']);
  const controls = findNode(head, el => hasClass(el, 'plugin-file-sticky-controls'))!;
  const copy = findById(head, 'pfile-copy-0-skills-notes');
  assert.ok(ascending(inOrder(controls, [link, copy])), 'before the copy chooser');
  assert.equal(findNode(findNode(row(open), el => hasClass(el, 'plugin-part-meta')), el => hasClass(el, 'plugin-part-link')), undefined, 'still none on the row’s line');
  link.click();
  assert.deepEqual([state.page, state.libraryKind], ['library', 'skills'], 'the same click: the Library at notes');
  // Independent of the copy chooser: a placed line without a Library file mark still draws Open in the Library in its reader's head.
  state.home = { ...state.home!, skills: { ...state.home!.skills, items: [], library: {} } };
  const noChooser = renderPage({ ...base, marketplaces: [sw] }, sw);
  const noChooserHead = findNode(row(noChooser), el => hasClass(el, 'plugin-file-sticky'))!;
  assert.equal(findById(noChooserHead, 'pfile-copy-0-skills-notes'), undefined, 'no copy chooser when no Library file mark');
  assert.equal(textOf(findById(noChooserHead, 'pfile-library-0-skills-notes')!), 'Open in the Library', 'Open in the Library still drawn in the reader’s head');
  // A fallback Its items row keeps its name as the way to the Library.
  const fallbackName = findNode(findNode(open, el => el.attrs['data-key'] === 'skill:gone'), el => hasClass(el, 'plugin-part-link'));
  assert.ok(fallbackName, 'a fallback row’s name still opens the Library');
});

test('Open in the Library link id does not collide with a sibling skill named <name>-library, keeping close focus restoration on the second skill trigger', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  setup(tools);
  const fromPlugin = { link: 'plugin:kit@team', label: 'plugin kit', removed: false };
  const keys = ['notes', 'notes-library'];
  state.home = { ...baseHome(tools), readId: 5, skills: { tools, notices: [], gate: { state: 'open' },
    items: keys.map(key => ({ key, name: key, copies: {}, paths: {}, cannot: {}, fromSource: fromPlugin, plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: [] } })),
    library: Object.fromEntries(keys.map(key => [key, { key, name: key, hash: `h-${key}`, on: true, except: ['pi-cli'], applied: {}, source: 'plugin-kit', versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }] }])) } } as unknown as typeof state.home;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: { kit: { onNames: {}, on: {}, of: { 'pi-cli': 2 }, lines: keys.map(key => ({ kind: 'skill' as const, key, name: key, state: 'linked' as const, on: true, except: ['pi-cli'] })) } },
  };
  market.details.set('/markets/team\u0000kit', { reading: false, value: {
    skills: keys.map(key => ({ name: key, description: `${key} desc.`, text: `# ${key}`, path: `skills/${key}` })),
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    offeredItems: keys.map(key => ({ kind: 'skill', path: `skills/${key}`, key, name: key })),
  } as unknown as PluginDetail });
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: ['pi-cli'] });
  const view = { ...base, marketplaces: [sw] };
  market.opened.add('/markets/team\u0000kit\u0000skills\u0000skills/notes');
  market.opened.add('/markets/team\u0000kit\u0000skills\u0000skills/notes-library');
  setRenderer(() => { renderPage(view, sw); });
  try {
    const bothOpen = renderPage(view, sw);
    const ids = findAll(bothOpen, el => typeof el.attrs.id === 'string').map(el => el.attrs.id as string);
    assert.equal(new Set(ids).size, ids.length, `all element ids stay unique: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
    assert.ok(findById(bothOpen, 'pfile-library-0-skills-notes'), 'first skill Library link uses pfile-library- prefix');
    assert.ok(findById(bothOpen, 'pfile-library-0-skills-notes-library'), 'second skill Library link uses pfile-library- prefix');
    findById(bothOpen, 'pfile-close-0-skills-notes-library')!.click();
    const afterClose = renderedRoot!;
    const secondTrigger = findAll(afterClose, el => hasClass(el, 'plugin-file-toggle')).find(el => el.attrs.id === 'pfile-0-skills-notes-library')!;
    const firstLibLink = findById(afterClose, 'pfile-library-0-skills-notes');
    assert.equal(secondTrigger.focused, 1, 'closing notes-library restores focus to notes-library’s trigger, not notes’ Library link');
    assert.equal(firstLibLink?.focused ?? 0, 0, 'notes’ Library link does not steal focus');
  } finally {
    setRenderer(() => {});
  }
});

test('an instructions-only plugin installed nowhere says why there is nothing to install under its description and shortens its heading; one installed keeps its row, strip line and full heading', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const draw = (states: MarketplaceView['states'][string]) => {
    setup(tools);
    const entry: MarketplaceView = {
      source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
      plugins: [{ name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true }],
      states: { 'style-notes': states },
    };
    market.details.set('/markets/team\u0000style-notes', { reading: false, value: { skills: [], commands: [], agents: [], instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }], onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true } });
    const base = baseView(tools, entry), sw = withSwitches(base, entry);
    return renderPage({ ...base, marketplaces: [sw] }, sw);
  };
  const nowhere = draw({});
  const header = findNode(nowhere, el => el.tag === 'header')!;
  const about = findNode(header, el => hasClass(el, 'plugin-about'))!, why = findById(header, 'plugin-nothing-to-install')!;
  assert.equal(textOf(why), 'Nothing to install: no tool reads these files by itself.');
  assert.ok(ascending(inOrder(header, [about, why])), 'under its description');
  assert.equal(textOf(findById(nowhere, 'plugin-sec-instructions')), 'Instruction files (1)', 'drops the repeated clause beneath #plugin-nothing-to-install');
  const installed = draw({ 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } });
  assert.ok(wholeRowOf(installed), 'a row where it is installed');
  assert.equal(textOf(findById(installed, 'plugin-only-instructions')), 'No tool reads these files by itself.');
  assert.equal(findById(installed, 'plugin-nothing-to-install'), undefined, 'no second sentence');
  assert.equal(textOf(findById(installed, 'plugin-sec-instructions')), 'Instruction files (1), not read by themselves', 'keeps the clause when #plugin-nothing-to-install is not shown');
});

test('descriptions by width, focus rings, and key divider: compact 1-line clamp, bounded doc summary, unoverlapping file-toggle focus ring, and separated grid key', () => {
  const compact = cssBlock('@container style(--compact: 1)', '.plugin-grid .item-cell-why');
  assert.match(compact, /li\.with-end:not\(\.open\)\s*>\s*\.plugin-file-toggle\s*>\s*\.plugin-part-body\s*>\s*\.plugin-part-what\s*\{[^}]*-webkit-line-clamp:\s*1/, 'one line at the compact width, a closed row only');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.plugin-part-what\s*\{[^}]*-webkit-line-clamp:\s*2/, 'two lines elsewhere (and when a document row opens, keeping the sticky reader bar in view)');
  assert.match(css, /\.plugin-parts\s+li\.open:not\(\.plugin-file-doc\)\s+\.plugin-part-what\s*\{[^}]*-webkit-line-clamp:\s*unset/, 'non-document rows unclamp whole when opened');
  const markRule = css.match(/\.info-mark\.item-cell-mark\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.doesNotMatch(markRule, /cursor:\s*default/, 'interactive cell mark inherits pointer cursor from .info-mark');
  assert.match(css, /\.plugin-file-toggle:focus-visible\s*\{[^}]*outline-offset:\s*2px/, 'file-toggle focus ring stays clear of row text');
  assert.match(css, /\.plugin-head-key\s*\{[^}]*border-left:/, 'grid key beside jump links is separated by a subtle hairline');
});

test('W23 sticky header: .plugin-columns nests as trailing child of last grid (or article when no grid), openOutcomesFor clears sticky head, and narrow Jump bar tightens at 760-920px', () => {
  // 1. Plugin with item grid + following Commands/Hooks/What works where/Readme: .plugin-columns is the trailing child of contents.grid.
  const tools = SIX_TOOLS;
  setup(tools);
  const hook = { declaredIn: '/markets/team/plugins/rel/hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo start' } };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'rel', version: '1.0.0', description: 'Release helper.', folder: 'plugins/rel',
      components: { skills: 1, commands: 1, agents: 0, hooks: true, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: ['claude-cli'], startHooksIn: ['claude-cli'], promptHooksIn: [], sessionTextHooks: ['claude-cli'] },
    }],
    states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  market.details.set('/markets/team\u0000rel', {
    reading: false,
    value: {
      skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
      commands: [{ name: 'cut', description: 'Cut.', text: '# Cut', path: 'commands/cut.md' }],
      agents: [], instructions: [], onlyInstructions: false, hooks: [hook], hooksByTool: { 'claude-cli': [hook] },
      mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true, readme: '# Rel\n\nBody.',
    } as unknown as PluginDetail,
  });
  const base = baseView(tools, entry), sw = withSwitches(base, entry, { on: true, except: [] });
  const page = renderPage({ ...base, marketplaces: [sw] }, sw);
  const grids = findAll(page, el => hasClass(el, 'plugin-grid'));
  assert.equal(grids.length, 1);
  const lastGrid = grids.at(-1)!;
  const cols = findNode(page, el => hasClass(el, 'plugin-columns'))!;
  assert.equal(lastGrid.children.at(-1), cols, '.plugin-columns is trailing child of last rendered .plugin-grid');
  assert.equal(page.children.includes(cols), false, '.plugin-columns is not a sibling of lastGrid');

  // 2. Hooks-only plugin (ownGrid only, no item grid): .plugin-columns is trailing child of ownGrid.
  setup(tools);
  const hooksEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'hook-only', version: '1.0.0', description: 'Hooks only.', folder: 'plugins/hook-only' }],
    states: { 'hook-only': {} },
  };
  market.details.set('/markets/team\u0000hook-only', {
    reading: false,
    value: { skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [hook], hooksByTool: { 'claude-cli': [hook] }, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true } as unknown as PluginDetail,
  });
  const hb = baseView(tools, hooksEntry), hsw = withSwitches(hb, hooksEntry);
  const hookPage = renderPage({ ...hb, marketplaces: [hsw] }, hsw);
  const ownGrid = findNode(hookPage, el => hasClass(el, 'plugin-whole-grid'))!;
  const hookCols = findNode(hookPage, el => hasClass(el, 'plugin-columns'))!;
  assert.equal(ownGrid.children.at(-1), hookCols, '.plugin-columns nests inside ownGrid when there is no item grid');

  // 3. Instructions-only plugin installed nowhere (no grid): .plugin-columns stays at article level.
  setup(tools);
  const insEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/notes', onlyInstructions: true }],
    states: { notes: {} },
  };
  market.details.set('/markets/team\u0000notes', {
    reading: false,
    value: { skills: [], commands: [], agents: [], instructions: [{ name: 'CLAUDE.md', description: '', text: 'Hi.', path: 'CLAUDE.md' }], onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true } as unknown as PluginDetail,
  });
  const ib = baseView(tools, insEntry), isw = withSwitches(ib, insEntry);
  const insPage = renderPage({ ...ib, marketplaces: [isw] }, isw);
  assert.equal(findAll(insPage, el => hasClass(el, 'plugin-grid')).length, 0);
  assert.ok(insPage.children.includes(findNode(insPage, el => hasClass(el, 'plugin-columns'))!), '.plugin-columns remains article-level when there is no grid');

  // 4. openOutcomesFor subtracts sticky gridHeadHeight + 8 from scrollTop.
  const scroller = makeElement('div');
  scroller.className = 'scroll';
  scroller.rect = { top: 40, bottom: 560, height: 520 };
  scroller.scrollTop = 100;
  scroller.append(page);
  const head = findNode(lastGrid, el => hasClass(el, 'plugin-grid-head'))!;
  head.rect = { top: 40, bottom: 96, height: 56 };
  const origGridQ = lastGrid.querySelector.bind(lastGrid);
  lastGrid.querySelector = (sel: string) => (sel === ':scope > .plugin-grid-head' ? head : origGridQ(sel));
  const origDocQ = document.querySelector;
  const origGCS = globalThis.getComputedStyle;
  const details = findById(page, 'plugin-outcomes')!;
  const outcomeRow = findNode(details, el => hasClass(el, 'plugin-outcome-row') && (el.attrs['data-outcome-tools'] ?? '').includes('codex-cli'))!;
  details.rect = { top: 300, bottom: 420, height: 120 };
  outcomeRow.rect = { top: 340, bottom: 380, height: 40 };
  renderedRoot = page;
  try {
    (document as unknown as { querySelector: (s: string) => unknown }).querySelector = (sel: string) => (sel.includes('plugin-outcome-row') ? outcomeRow : origDocQ.call(document, sel));
    (globalThis as unknown as { getComputedStyle: (el: FakeNode) => { position: string } }).getComputedStyle = (el: FakeNode) => ({ position: hasClass(el, 'plugin-grid-head') ? 'sticky' : 'static' });
    findById(page, 'plimit-0-rel-codex-cli')!.onclick!({ detail: 0 });
    // Second outcome row (`codex-cli`) anchors on `outcomeRow` (top 340), scroller top 40, sticky head 56, pad 8 -> 100 + 340 - 40 - 64 = 336.
    assert.equal(scroller.scrollTop, 336, 'openOutcomesFor clears sticky .plugin-grid-head height + 8px on a later outcome row');
    // First outcome row (`copilot-cli`) anchors on `details` (top 300) -> 100 + 300 - 40 - 64 = 296.
    const firstRow = findNode(details, el => hasClass(el, 'plugin-outcome-row') && (el.attrs['data-outcome-tools'] ?? '').includes('copilot-cli'))!;
    const origDetailsQ = details.querySelector.bind(details);
    details.querySelector = (sel: string) => (sel === '.plugin-outcome-row' ? firstRow : origDetailsQ(sel));
    scroller.scrollTop = 100;
    (document as unknown as { querySelector: (s: string) => unknown }).querySelector = (sel: string) => (sel.includes('plugin-outcome-row') ? firstRow : origDocQ.call(document, sel));
    findById(page, 'plimit-0-rel-copilot-cli')!.onclick!({ detail: 0 });
    assert.equal(scroller.scrollTop, 296, 'openOutcomesFor clears sticky .plugin-grid-head height + 8px on the first outcome row');
  } finally {
    (document as unknown as { querySelector: typeof origDocQ }).querySelector = origDocQ;
    (globalThis as unknown as { getComputedStyle: typeof origGCS }).getComputedStyle = origGCS;
  }

  // 5. Narrow 6-column Jump bar CSS rules scoped to @container plugin (760px <= width < 920px), with centered dot and hidden first-child dot.
  const narrowJump = cssBlock('@container plugin (760px <= width < 920px)', '.plugin-jump-link');
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s*>\s*\.plugin-grid-head[\s\S]*column-gap:\s*4px/);
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s+\.plugin-head-lead[\s\S]*column-gap:\s*4px/);
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s+\.plugin-head-lead\s+\.plugin-jumps-in\s*\{[^}]*margin-left:\s*-8px/);
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s+\.plugin-head-lead\s+\.plugin-jump-link\s*\{[^}]*margin-left:\s*8px/);
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s+\.plugin-head-lead\s+\.plugin-jump-link::before\s*\{[^}]*left:\s*-5\.5px/);
  assert.match(narrowJump, /\.plugin-grid\[data-cols="6"\]\s+\.plugin-head-lead\s+\.plugin-jump-link:first-child::before\s*\{[^}]*(?:visibility:\s*hidden|content:\s*none)/);
});

test('W23 Take apart on the Plugin page: eligible switch, ineligible guards, async preflight, Escape/Cancel focus, commit header result + Undo, drift reopen, and focus preservation', async () => {
  const { loadPlugins, market: m } = await import('../src/pluginstate.ts');
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const tools = SIX_TOOLS;
  setup(tools);
  state.page = 'plugins';
  state.visit = 1;
  const hook = { declaredIn: '/markets/team/plugins/rel/hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } };
  const makeDetail = (extraHooks = 0): PluginDetail => ({
    skills: [
      { name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' },
      { name: 'changelog-check', description: 'Checks.', text: '# Checks', path: 'skills/changelog-check' },
    ],
    commands: [{ name: 'cut', description: 'Cut.', text: '# Cut', path: 'commands/cut.md' }],
    agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review', path: 'agents/release-reviewer.md' }],
    instructions: [], onlyInstructions: false,
    hooks: [hook, ...Array.from({ length: extraHooks }, (_, i) => ({ ...hook, at: i + 1 }))],
    hooksByTool: { 'claude-cli': [hook] },
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
    ],
    installed: {
      'claude-cli': {
        version: '1.0.0',
        skills: [
          { name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' },
          { name: 'changelog-check', description: 'Checks.', text: '# Checks', path: 'skills/changelog-check' },
        ],
        commands: [{ name: 'cut', description: 'Cut.', text: '# Cut', path: 'commands/cut.md' }],
        agents: [{ name: 'release-reviewer', description: 'Reviews.', text: '# Review', path: 'agents/release-reviewer.md' }],
        instructions: [],
        hooks: [hook, ...Array.from({ length: extraHooks }, (_, i) => ({ ...hook, at: i + 1 }))],
      },
    },
  } as unknown as PluginDetail);

  const makeEntry = (installedClaude = true): MarketplaceView => ({
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' }],
    states: { rel: installedClaude ? { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } : {} },
  });
  const makeHome = (installedClaude = true, readId = 1, standaloneNotes = false) => ({
    ...baseHome(tools),
    readId,
    skills: {
      tools, notices: [], library: {}, gate: { state: 'open' },
      items: standaloneNotes ? [{ key: 'release-notes', name: 'release-notes', copies: { 'claude-cli': { hash: 'h', at: 1 } }, paths: { 'claude-cli': '/tmp/h/.claude/skills/release-notes' }, cannot: {} }] : [],
    },
    pluginItems: installedClaude ? [{
      tool: 'claude-cli', plugin: 'rel', marketName: 'team', source: '/markets/team', version: '1.0.0', listed: true,
      items: [
        { kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' },
        { kind: 'skill', name: 'changelog-check', path: 'skills/changelog-check', description: '' },
        { kind: 'agent', name: 'release-reviewer', keyName: 'release-reviewer', description: '' },
      ],
      hooks: [hook],
    }] : [],
  });

  let curDetail = makeDetail();
  let curHome = makeHome(true, 1);
  let curEntry = makeEntry(true);
  let curView: PluginsView;
  const refreshView = () => {
    const b = baseView(tools, curEntry), sw = withSwitches(b, curEntry, { on: true, except: tools.slice(1) });
    curEntry = sw;
    curView = { ...b, marketplaces: [sw] };
  };
  refreshView();

  const detailCalls: unknown[][] = [];
  const turnCalls: unknown[][] = [];
  const undoCalls: unknown[][] = [];
  let resolveLook: ((h: unknown) => void) | undefined;
  let resolveDetail: ((d: unknown) => void) | undefined;
  let nextTurnChanged = false;

  api.plugins = async () => curView;
  api.pluginDetail = async (...args: unknown[]) => {
    detailCalls.push(args);
    if (resolveDetail) return new Promise(r => { const prev = resolveDetail!; resolveDetail = undefined; prev(r); });
    return curDetail;
  };
  api.look = async () => {
    if (resolveLook) return new Promise(r => { const prev = resolveLook!; resolveLook = undefined; prev(r); });
    return curHome;
  };
  api.refresh = async () => curHome;
  api.turnPlugin = async (...args: unknown[]) => {
    turnCalls.push(args);
    if (nextTurnChanged) {
      nextTurnChanged = false;
      curDetail = makeDetail(1);
      return { changed: true, done: [] };
    }
    curHome = makeHome(false, curHome.readId + 1);
    curEntry = makeEntry(false);
    refreshView();
    return {
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'rel', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } },
        { source: '/markets/team', marketName: 'team', plugin: 'rel', tool: 'claude-cli', action: 'install-items', part: { kind: 'skill', name: 'changelog-check' }, report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
      ],
      before: { id: 'id-rel', source: '/markets/team', marketName: 'team', plugin: 'rel', on: true, except: tools.slice(1) },
      back: [{ source: '/markets/team', marketName: 'team', plugin: 'rel', tool: 'claude-cli', action: 'install' }],
    };
  };
  api.undoPluginTurn = async (...args: unknown[]) => {
    undoCalls.push(args);
    curHome = makeHome(true, curHome.readId + 1);
    curEntry = makeEntry(true);
    refreshView();
    return { done: [{ source: '/markets/team', marketName: 'team', plugin: 'rel', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } }] };
  };

  const origCSS = globalThis.CSS;
  (globalThis as unknown as { CSS: { escape: (s: string) => string } }).CSS = { escape: (s: string) => s };
  const redraw = () => {
    const view = m.view ?? curView;
    const entry = view.marketplaces[0]!;
    const page = renderPage(view, entry);
    const header = makeElement('div');
    header.id = 'header';
    header.append(...(pluginsResult() as unknown as FakeNode[]));
    const wrap = makeElement('div');
    wrap.append(header, page);
    renderedRoot = wrap;
    return page;
  };
  setRenderer(() => { keepingFocus(() => { redraw(); }); });

  try {
    state.home = curHome as unknown as typeof state.home;
    m.nav = { source: '/markets/team', tab: 'plugins', plugin: 'rel', find: '' };
    await loadPlugins(false, curHome.readId);
    m.details.set('/markets/team\u0000rel', { reading: false, value: curDetail });
    const page = redraw();

    // 1. Eligible Claude Code skill renders live On switch (ptakeapart-...), WHOLE_HERE describes boxes, Key includes Take apart line.
    const swEl = findById(page, 'ptakeapart-0-rel-release-notes-claude-cli');
    assert.ok(swEl, 'eligible Claude Code skill renders Take apart switch');
    assert.equal(swEl!.attrs.role, 'switch');
    assert.equal(swEl!.attrs['aria-checked'], 'true');
    assert.match(swEl!.attrs['aria-label'] ?? '', /release-notes in Claude Code: on\..*Take apart/i);
    const wholeGroup = findAll(page, el => hasClass(el, 'plugin-head-group'))[0]!;
    assert.doesNotMatch(wholeGroup.attrs.title ?? '', /acts on that item alone/, 'WHOLE_HERE describes boxes, leaving item controls to Key');
    assert.ok(cardLines(page, 'plugin-grid-info').includes('On some Claude Code skills, switching off opens Take apart so you can review what will change.'));

    // 1b. Background home refresh incrementing readId while staying on the Plugin page keeps Take apart available when market.read.state === 'ready', while reading suppresses it.
    curHome = { ...curHome, readId: curHome.readId + 1 };
    state.home = curHome as unknown as typeof state.home;
    assert.ok(findById(redraw(), 'ptakeapart-0-rel-release-notes-claude-cli'), 'Take apart stays available across background readId bump while market.read.state === ready');
    m.read.state = 'reading';
    assert.equal(findById(redraw(), 'ptakeapart-0-rel-release-notes-claude-cli'), undefined, 'Take apart suppresses while marketplaces are re-reading');
    m.read.state = 'ready';

    // 2. Standalone target suppresses Take apart -> falls back to quiet On with "No switch for a single skill here".
    state.home = makeHome(true, curHome.readId, true) as unknown as typeof state.home;
    const standalonePage = redraw();
    assert.equal(findById(standalonePage, 'ptakeapart-0-rel-release-notes-claude-cli'), undefined);
    assert.match(cellCard(rowCellOf(standalonePage, 'skill:release-notes', 'claude-cli')), /No switch for a single skill here/);
    state.home = curHome as unknown as typeof state.home;

    // 3. Click switch -> opens stacked .uninstall-ask.take-apart-ask inside the skill row, switch stays On, comparing state disables Confirm.
    let finishLook!: (v: unknown) => void;
    let finishDetail!: (v: unknown) => void;
    resolveLook = r => { finishLook = r as (v: unknown) => void; };
    resolveDetail = r => { finishDetail = r as (v: unknown) => void; };
    const readyPage = redraw();
    findById(readyPage, 'ptakeapart-0-rel-release-notes-claude-cli')!.click();
    const comparingPage = renderedRoot!;
    const ask = findNode(comparingPage, el => hasClass(el, 'take-apart-ask'))!;
    assert.ok(ask, 'Take apart question renders inside skill row while comparing (even while hasCurrentDetail is false)');
    assert.equal(findById(comparingPage, 'ptakeapart-0-rel-release-notes-claude-cli')?.attrs['aria-checked'], 'true', 'switch stays On while question is open');
    assert.match(textOf(ask), /Comparing Claude Code’s copy…/);
    assert.equal(findById(comparingPage, 'ptakeapart-0-rel-release-notes-claude-cli-confirm')?.disabled, true, 'Confirm disabled while comparing');
    assert.equal(document.activeElement?.id, 'ptakeapart-0-rel-release-notes-claude-cli-cancel', 'Cancel focused on open');

    finishLook(curHome);
    finishDetail(curDetail);
    await new Promise(r => setTimeout(r, 15));
    const readyAskPage = renderedRoot!;
    assert.equal(findById(readyAskPage, 'ptakeapart-0-rel-release-notes-claude-cli-confirm')?.disabled, false, 'Confirm enabled once preflight finishes');
    assert.match(textOf(findNode(readyAskPage, el => hasClass(el, 'take-apart-ask'))!), /Claude Code loads rel whole/);

    // 4. Cancel and Escape return focus to switch (or file toggle when eligibility disappeared) without calling turnPlugin.
    findById(readyAskPage, 'ptakeapart-0-rel-release-notes-claude-cli-cancel')!.click();
    assert.equal(findNode(renderedRoot!, el => hasClass(el, 'take-apart-ask')), undefined);
    assert.equal(document.activeElement?.id, 'ptakeapart-0-rel-release-notes-claude-cli', 'Cancel returns focus to switch');
    assert.equal(turnCalls.length, 0);

    findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli')!.click();
    await new Promise(r => setTimeout(r, 15));
    const escAsk = findNode(renderedRoot!, el => hasClass(el, 'take-apart-ask')) as FakeNode & { onkeydown?: (event: unknown) => void };
    escAsk.onkeydown!({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
    assert.equal(findNode(renderedRoot!, el => hasClass(el, 'take-apart-ask')), undefined);
    assert.equal(document.activeElement?.id, 'ptakeapart-0-rel-release-notes-claude-cli', 'Escape returns focus to switch');

    // 5. Drift refusal -> strictly local detail read (local=true, including cache-slot restart), reopens question with "Changed since this was read; nothing was written."
    findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli')!.click();
    await new Promise(r => setTimeout(r, 15));
    nextTurnChanged = true;
    detailCalls.length = 0;
    const confirmBeforeDrift = findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli-confirm')!;
    confirmBeforeDrift.focus();
    confirmBeforeDrift.click();
    await new Promise(r => setTimeout(r, 25));
    const driftedAsk = findNode(renderedRoot!, el => hasClass(el, 'take-apart-ask'))!;
    assert.ok(driftedAsk, 'drift reopens question in place');
    assert.match(textOf(driftedAsk), /Changed since this was read; nothing was written\./);
    assert.match(textOf(driftedAsk), /2 hooks and 1 command stop\./);
    assert.ok(detailCalls.length > 0 && detailCalls.every(call => call[2] === true), 'drift reopen uses local-only detail reads');
    // Deleting the detail cache slot during a drift reopen still restarts with local = true.
    detailCalls.length = 0;
    m.details.delete('/markets/team\u0000rel');
    redraw();
    await new Promise(r => setTimeout(r, 15));
    assert.ok(detailCalls.length > 0 && detailCalls.every(call => call[2] === true), 'drift reopen cache-slot restart stays local-only');

    // 6. Confirming refreshed question commits, shows header result + Undo, moves focus to #outcome-undo, and Undo restores + returns focus.
    const confirmBtn = findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli-confirm')!;
    confirmBtn.focus();
    confirmBtn.click();
    await new Promise(r => setTimeout(r, 30));
    const afterCommit = renderedRoot!;
    assert.equal(turnCalls.length, 2);
    assert.match(textOf(findById(afterCommit, 'header')!), /rel taken apart in Claude Code: changelog-check placed; release-notes is off\./);
    const undoBtn = findById(afterCommit, 'outcome-undo')!;
    assert.ok(undoBtn, 'header result offers Undo button');
    assert.equal(document.activeElement?.id, 'outcome-undo', 'focus transfers across Confirm unmount to #outcome-undo');

    undoBtn.click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(undoCalls.length, 1);
    assert.match(textOf(findById(renderedRoot!, 'header')!), /Undone: rel is installed in Claude Code again, whole\./);
    assert.ok(['ptakeapart-0-rel-release-notes-claude-cli', 'pfile-0-skills-release-notes', 'plugin-grid-info', 'plugin-back'].includes(document.activeElement?.id ?? ''),
      `Undo returns focus to restored skill switch or grid control, got ${document.activeElement?.id}`);

    // 7. If user moves focus elsewhere while commit is running, commit does not steal focus back.
    const otherBtn = findById(renderedRoot!, 'pfile-0-skills-changelog-check')!;
    findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli')!.click();
    await new Promise(r => setTimeout(r, 15));
    const origTurn = api.turnPlugin!;
    let finishTurn!: (v: unknown) => void;
    api.turnPlugin = (...args: unknown[]) => new Promise(r => { finishTurn = async () => r(await origTurn(...args)); });
    const confirm2 = findById(renderedRoot!, 'ptakeapart-0-rel-release-notes-claude-cli-confirm')!;
    confirm2.focus();
    confirm2.click();
    otherBtn.focus();
    await finishTurn(undefined);
    await new Promise(r => setTimeout(r, 30));
    assert.equal(document.activeElement?.id, 'pfile-0-skills-changelog-check', 'moving focus elsewhere during commit is respected');

    // 8. Partial header Undo failure on Plugin page keeps focus on #outcome-undo ("Undo the rest"), and retrying returns focus to the restored skill switch or grid control.
    api.turnPlugin = origTurn;
    const origUndo = api.undoPluginTurn!;
    let failUndoOnce = true;
    api.undoPluginTurn = async (...args: unknown[]) => {
      if (failUndoOnce) {
        failUndoOnce = false;
        return { done: [{ source: '/markets/team', marketName: 'team', plugin: 'rel', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', message: 'Reinstall timed out.', runs: [], changed: false } }] };
      }
      return origUndo(...args);
    };
    const partialUndoBtn = findById(renderedRoot!, 'outcome-undo')!;
    partialUndoBtn.focus();
    partialUndoBtn.click();
    await new Promise(r => setTimeout(r, 30));
    const retryUndoBtn = findById(renderedRoot!, 'outcome-undo')!;
    assert.ok(retryUndoBtn, 'partial Plugin page Undo keeps #outcome-undo');
    assert.equal(textOf(retryUndoBtn), 'Undo the rest');
    assert.equal(document.activeElement?.id, 'outcome-undo', 'partial failure keeps focus on Undo the rest');
    retryUndoBtn.click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(findById(renderedRoot!, 'outcome-undo'), undefined, 'retry settles and clears Undo the rest');
    assert.ok(['ptakeapart-0-rel-release-notes-claude-cli', 'pfile-0-skills-release-notes', 'plugin-grid-info', 'plugin-back'].includes(document.activeElement?.id ?? ''),
      `retry success returns focus to skill switch or grid control, got ${document.activeElement?.id}`);
  } finally {
    (globalThis as unknown as { CSS: typeof origCSS }).CSS = origCSS;
    setRenderer(() => {});
    delete api.plugins;
    delete api.pluginDetail;
    delete api.look;
    delete api.refresh;
    delete api.turnPlugin;
    delete api.undoPluginTurn;
    resetMarket();
  }
});

test('W23 R1 item 1: Plugin-page Take apart binds strictly to the initiating file row when another installed copy shares its candidate key', async () => {
  const { loadPlugins, market: m } = await import('../src/pluginstate.ts');
  const tools = SIX_TOOLS;
  setup(tools);
  state.page = 'plugins';
  state.visit = 11;
  const detail: PluginDetail = {
    skills: [
      { name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' },
      { name: 'changelog-check', description: 'Checks.', text: '# Checks', path: 'skills/changelog-check' },
    ],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
    ],
    installed: {
      'claude-cli': {
        version: '1.0.0',
        skills: [
          { name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' },
          { name: 'changelog-check', description: 'Checks.', text: '# Checks', path: 'skills/changelog-check' },
        ],
        commands: [], agents: [], instructions: [],
      },
      'copilot-cli': {
        version: '0.9.0',
        // Different casing path -> same candidate key `release-notes`, unoffered row `old-release` beside `release-notes`.
        skills: [{ name: 'old-release', description: 'Old.', text: '# Old', path: 'skills/Release-Notes' }],
        commands: [], agents: [], instructions: [],
      },
    },
  } as unknown as PluginDetail;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' }],
    states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' }, 'copilot-cli': { state: 'installed', version: '0.9.0', path: '/tmp/g' } } },
  };
  const home = {
    ...baseHome(tools),
    readId: 1,
    pluginItems: [
      {
        tool: 'claude-cli', plugin: 'rel', marketName: 'team', source: '/markets/team', version: '1.0.0', listed: true,
        items: [
          { kind: 'skill', name: 'release-notes', path: 'skills/release-notes', description: '' },
          { kind: 'skill', name: 'changelog-check', path: 'skills/changelog-check', description: '' },
        ],
      },
      {
        tool: 'copilot-cli', plugin: 'rel', marketName: 'team', source: '/markets/team', version: '0.9.0', listed: true,
        items: [{ kind: 'skill', name: 'old-release', path: 'skills/Release-Notes', description: '' }],
      },
    ],
  };
  const b = baseView(tools, entry), sw = withSwitches(b, entry, { on: true, except: tools.slice(2) });
  const view: PluginsView = { ...b, marketplaces: [sw] };
  api.plugins = async () => view;
  api.pluginDetail = async () => detail;
  api.look = async () => home;
  const redraw = () => { const page = renderPage(m.view ?? view, (m.view ?? view).marketplaces[0]!); renderedRoot = page; return page; };
  setRenderer(() => { redraw(); });
  try {
    state.home = home as unknown as typeof state.home;
    m.nav = { source: '/markets/team', tab: 'plugins', plugin: 'rel', find: '' };
    await loadPlugins(false, 1);
    m.details.set('/markets/team\u0000rel', { reading: false, value: detail });
    const page = redraw();
    const skillRows = findAll(page, el => el.tag === 'li' && !!findNode(el, c => (c.id ?? '').startsWith('pfile-0-skills-')));
    assert.equal(skillRows.length, 3, 'renders release-notes, changelog-check, and unoffered Copilot old-release');
    findById(page, 'ptakeapart-0-rel-release-notes-claude-cli')!.click();
    await new Promise(r => setTimeout(r, 20));
    const after = renderedRoot!;
    const bands = findAll(after, el => hasClass(el, 'take-apart-ask'));
    const cancels = findAll(after, el => el.id === 'ptakeapart-0-rel-release-notes-claude-cli-cancel');
    const confirms = findAll(after, el => el.id === 'ptakeapart-0-rel-release-notes-claude-cli-confirm');
    assert.equal(bands.length, 1, 'exactly one Take apart band renders (never duplicated on old-release row)');
    assert.equal(cancels.length, 1, 'exactly one Cancel button renders');
    assert.equal(confirms.length, 1, 'exactly one Confirm button renders');
    assert.match(textOf(bands[0]!), /To turn release-notes off alone/);
    assert.doesNotMatch(textOf(bands[0]!), /old-release/);
  } finally {
    setRenderer(() => {});
    delete api.plugins; delete api.pluginDetail; delete api.look;
    resetMarket();
  }
});

test('W23 R1 item 3: Plugin-page Take apart scales linearly on a 200-skill plugin and matches 2-skill eligibility', async () => {
  const { loadPlugins, market: m } = await import('../src/pluginstate.ts');
  const { takeApartPlan } = await import('../src/pluginline.ts');
  const { claudeTakeApartState } = await import('../src/pluginparts.ts');
  const tools = SIX_TOOLS;
  setup(tools);
  state.page = 'plugins';
  state.visit = 12;
  const N = 200;
  const skills = Array.from({ length: N }, (_, i) => ({ name: `skill-${i}`, description: `Skill ${i}.`, text: `# S${i}`, path: `skills/skill-${i}` }));
  const detail: PluginDetail = {
    skills, commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    offeredItems: skills.map(s => ({ kind: 'skill' as const, path: s.path, key: s.name, name: s.name })),
    installed: { 'claude-cli': { version: '1.0.0', skills, commands: [], agents: [], instructions: [] } },
  } as unknown as PluginDetail;
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'big-kit', version: '1.0.0', description: 'Many skills.', folder: 'plugins/big-kit' }],
    states: { 'big-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const home = {
    ...baseHome(tools),
    readId: 1,
    skills: {
      tools, notices: [], library: {}, gate: { state: 'open' },
      // skill-0 has a standalone Claude copy -> must stay ineligible quiet On; skill-1..199 must be live Take apart switches.
      items: [{ key: 'skill-0', name: 'skill-0', copies: { 'claude-cli': { hash: 'h0', at: 1 } }, paths: { 'claude-cli': '/tmp/h/.claude/skills/skill-0' }, cannot: {} }],
    },
    pluginItems: [{
      tool: 'claude-cli' as const, plugin: 'big-kit', marketName: 'team', source: '/markets/team', version: '1.0.0', listed: true,
      items: skills.map(s => ({ kind: 'skill' as const, name: s.name, path: s.path, description: '' })),
    }],
  };
  const b = baseView(tools, entry), sw = withSwitches(b, entry, { on: true, except: tools.slice(1) });
  const view: PluginsView = { ...b, marketplaces: [sw] };
  api.plugins = async () => view;
  try {
    state.home = home as unknown as typeof state.home;
    m.nav = { source: '/markets/team', tab: 'plugins', plugin: 'big-kit', find: '' };
    await loadPlugins(false, 1);
    m.details.set('/markets/team\u0000big-kit', { reading: false, value: detail });
    const t0 = performance.now();
    const page = renderPage(m.view ?? view, (m.view ?? view).marketplaces[0]!);
    const elapsed = performance.now() - t0;
    assert.equal(findById(page, 'ptakeapart-0-big-kit-skill-0-claude-cli'), undefined, 'standalone skill-0 stays ineligible');
    assert.ok(findById(page, 'ptakeapart-0-big-kit-skill-1-claude-cli'), 'skill-1 renders Take apart switch');
    assert.match(findById(page, 'ptakeapart-0-big-kit-skill-1-claude-cli')!.attrs['aria-label'] ?? '', /Off takes big-kit apart there so skill-1 can be off alone; turning it off opens the Take apart question\./);
    assert.ok(findById(page, 'ptakeapart-0-big-kit-skill-199-claude-cli'), 'skill-199 renders Take apart switch');
    assert.ok(elapsed < 200, `200-skill plugin draw should avoid cubic Take apart planning (took ${elapsed.toFixed(1)}ms)`);

    // 2-skill fixture equivalence with takeApartPlan.
    const twoSkills = skills.slice(0, 2);
    const twoDetail: PluginDetail = {
      ...detail, skills: twoSkills,
      offeredItems: twoSkills.map(s => ({ kind: 'skill' as const, path: s.path, key: s.name, name: s.name })),
      installed: { 'claude-cli': { version: '1.0.0', skills: twoSkills, commands: [], agents: [], instructions: [] } },
    } as unknown as PluginDetail;
    const twoInstall = { ...home.pluginItems[0]!, items: twoSkills.map(s => ({ kind: 'skill' as const, name: s.name, path: s.path, description: '' })) };
    const twoHome = { ...home, skills: { tools, notices: [], library: {}, gate: { state: 'open' }, items: [] }, pluginItems: [twoInstall] };
    state.home = twoHome as unknown as typeof state.home;
    m.details.set('/markets/team\u0000big-kit', { reading: false, value: twoDetail });
    const twoPage = renderPage(m.view ?? view, (m.view ?? view).marketplaces[0]!);
    const sw0 = findById(twoPage, 'ptakeapart-0-big-kit-skill-0-claude-cli')!;
    const plan0 = takeApartPlan({ kind: 'skill', name: 'skill-0', tool: 'claude-cli', install: twoInstall }, {
      tool: 'claude-cli', kind: 'skill', plugin: 'big-kit', marketName: 'team', box: { ticked: true },
      item: { key: 'skill-0', name: 'skill-0' }, uninstallOffered: true, ...claudeTakeApartState(twoHome as unknown as Parameters<typeof claudeTakeApartState>[0], 'big-kit', 'team', 'skill-0'),
      detail: twoDetail, offeredItems: twoDetail.offeredItems,
    });
    assert.ok(plan0 && sw0, '2-skill fixture agrees with takeApartPlan');
    assert.match(sw0.attrs['aria-label'] ?? '', /puts back skill-1 alone, so skill-0 can be off alone/);
  } finally {
    delete api.plugins;
    resetMarket();
  }
});

test('W23 R1 item 4: suppresses bare Off subtitle on unified rows with tool columns while retaining Off on cell-less fallback Its items rows', () => {
  const tools = SIX_TOOLS;
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' }],
    states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
    items: {
      rel: {
        onNames: {}, on: {}, of: { 'pi-cli': 1, 'opencode-cli': 1, 'antigravity-cli': 1 },
        lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: false, except: [] }],
      },
    },
  };
  const detail: PluginDetail = {
    skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    offeredItems: [{ kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' }],
    installed: { 'claude-cli': { version: '1.0.0', skills: [{ name: 'release-notes', description: 'Notes.', text: '# Notes', path: 'skills/release-notes' }], commands: [], agents: [], instructions: [] } },
  } as unknown as PluginDetail;
  const b = baseView(tools, entry), sw = withSwitches(b, entry, { on: true, except: tools.slice(1) });
  // 1. Unified grid row with tool columns: bare Off note is omitted.
  market.details.set('/markets/team\u0000rel', { reading: false, value: detail });
  const unifiedPage = renderPage({ ...b, marketplaces: [sw] }, sw);
  const unifiedRow = findNode(unifiedPage, el => el.attrs['data-key'] === 'skill:release-notes')!;
  assert.equal(findNode(unifiedRow, el => hasClass(el, 'plugin-part-note')), undefined, 'unified row with tool columns omits contradictory bare Off subtitle');

  // 2. Cell-less fallback Its items row (detail still reading / unavailable, linked line on: false): keeps Off note.
  market.details.clear();
  market.previous.clear();
  const fallbackPage = renderPage({ ...b, marketplaces: [sw] }, sw);
  const fallbackRow = findNode(fallbackPage, el => el.attrs['data-key'] === 'skill:release-notes')!;
  assert.equal(textOf(findNode(fallbackRow, el => hasClass(el, 'plugin-part-note'))!), 'Off', 'cell-less fallback Its items row retains Off subtitle');
});

test('unmaterialized plugin rows never claim New in the plugin; create-eligible lines say Update adds it to the Library only when an item Update is ready', () => {
  // 1. Unplaced Put-only / Take-apart sibling (canCreate unset) stays silent even when an unrelated item Update waits on another sibling.
  const withoutCreate = waitingRelease({
    lines: [{ kind: 'skill', key: 'untouched-sib', name: 'untouched-sib', state: 'new' }],
    parts: ['untouched-sib'],
  }).page();
  const untouchedRow = findNode(withoutCreate, el => el.attrs['data-key'] === 'skill:untouched-sib')!;
  assert.equal(findNode(untouchedRow, el => hasClass(el, 'plugin-part-note')), undefined, 'Put-only or Take-apart unplaced sibling shows no false New in the plugin note');
  assert.equal(textOf(withoutCreate).includes('New in the plugin'), false, 'Plugin page never renders false New in the plugin text');

  // 2. Create-eligible whole-following item (canCreate: true) says Update adds it to the Library when an item Update is available, and stays silent when canWrite is false (no Update).
  const withCreate = waitingRelease({
    lines: [{ kind: 'skill', key: 'added-skill', name: 'added-skill', state: 'new', canCreate: true }],
    parts: ['added-skill'],
  }).page();
  const addedRow = findNode(withCreate, el => el.attrs['data-key'] === 'skill:added-skill')!;
  assert.equal(textOf(findNode(addedRow, el => hasClass(el, 'plugin-part-note'))!), 'Update adds it to the Library');

  const noUpdate = waitingRelease({
    lines: [{ kind: 'skill', key: 'added-skill', name: 'added-skill', state: 'new', canCreate: true }],
    parts: ['added-skill'],
    canWrite: false,
  }).page();
  const addedNoUpdate = findNode(noUpdate, el => el.attrs['data-key'] === 'skill:added-skill')!;
  assert.equal(findNode(addedNoUpdate, el => hasClass(el, 'plugin-part-note')), undefined, 'no note when no item Update can run');
});

test('Plugin page native tool box shows mixed dash for verified On standalone items while still clicking let-in, and preserves Off/clash/installed/kept-off/held/busy priority', async () => {
  const tools = SIX_TOOLS;
  setup(tools);
  state.page = 'plugins';
  const turns: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => { turns.push(args); return { done: [], before: null, back: [] }; };
  api.plugins = async () => null;
  api.refresh = async () => state.home;
  api.history = async () => ({ events: [] });
  setRenderer(() => {});
  const fromPlugin = { link: 'plugin:release-helper@team', label: 'plugin release-helper', removed: false };
  const makeLib = (key: string, on: boolean, except: HarnessId[], applied: Partial<Record<HarnessId, string>> = {}) => ({
    key, name: key, hash: `h-${key}`, on, except, applied, source: 'rh-id', versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }],
  });
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team', fetchedAt: '2026-11-30T00:00:00Z',
    plugins: [{ name: 'release-helper', version: '0.4.1', description: 'Release.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' } } },
    items: { 'release-helper': { onNames: {}, on: {}, of: {}, lines: [{ kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] }] } },
  };
  const homeWithCopilot = (on: boolean, except: HarnessId[], copies: Record<string, { hash: string }> = { 'copilot-cli': { hash: 'h-release-notes' } }, applied: Partial<Record<HarnessId, string>> = { 'copilot-cli': 'h-release-notes' }) => ({
    ...baseHome(tools),
    readId: 50,
    skills: {
      tools, notices: [], gate: { state: 'open' },
      items: [{ key: 'release-notes', name: 'release-notes', copies, paths: {}, cannot: {}, fromSource: fromPlugin,
        plan: { orderProved: true, write: [], remove: [], keep: [], forget: [], ownCopy: [], current: Object.keys(applied) } }],
      library: { 'release-notes': makeLib('release-notes', on, except, applied) },
    },
  });
  const renderWith = (entryMod: Partial<MarketplaceView>, swOpt: { on: boolean; except: HarnessId[]; alone?: Partial<Record<HarnessId, string[]>> }, clis?: Partial<Record<HarnessId, boolean>>) => {
    const entry = { ...baseEntry, ...entryMod };
    const b = { ...baseView(tools, entry), ...(clis ? { clis: { ...baseView(tools, entry).clis, ...clis } } : {}) };
    const sw = withSwitches(b, entry, { on: swOpt.on, except: swOpt.except });
    if (swOpt.alone) sw.switches!['release-helper']!.entry!.alone = swOpt.alone;
    return renderPage({ ...b, marketplaces: [sw] }, sw);
  };

  try {
    // 1. Verified On standalone item in Copilot CLI (plugin absent): mixed glyph, aria-checked="mixed", installing tooltip, and click sends let-in!
    state.home = homeWithCopilot(true, ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']) as unknown as typeof state.home;
    const mixedPage = renderWith({}, { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } });
    const copBox = findById(mixedPage, 'pbox-0-release-helper-copilot-cli')!;
    assert.equal(copBox.attrs['aria-checked'], 'mixed');
    assert.ok(hasClass(copBox, 'cell-synced') && hasClass(copBox, 'cell-on'), 'mixed standalone native box uses active mixed cell classes');
    assert.match(copBox.attrs.title ?? '', /1 item is placed alone here\. Click to put release-helper in Copilot CLI\./);
    copBox.click();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.deepEqual(turns[0]?.slice(0, 4), ['/markets/team', 'release-helper', 'let-in', 'copilot-cli'], 'clicking mixed standalone native box still sends let-in');

    // 2. Stale/Off standalone mark (item Off or kept out in Copilot CLI) does NOT light mixed!
    state.home = homeWithCopilot(false, ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], {}, {}) as unknown as typeof state.home;
    const offPage = renderWith({}, { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } });
    assert.equal(findById(offPage, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'Off standalone item does not light mixed');

    state.home = homeWithCopilot(true, ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], { 'copilot-cli': { hash: 'own-h' } }, {}) as unknown as typeof state.home;
    const clashPage = renderWith({}, { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } });
    assert.equal(findById(clashPage, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'own-copy clash does not light mixed');

    // 3. Installed, kept-off, and held (missing CLI) states retain priority over standalone marks.
    state.home = homeWithCopilot(true, ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']) as unknown as typeof state.home;
    const installedPage = renderWith(
      { states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' }, 'copilot-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cp' } } } },
      { on: true, except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } },
    );
    assert.equal(findById(installedPage, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'true', 'installed takes priority');

    const keptOffPage = renderWith(
      { states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' }, 'copilot-cli': { state: 'installed', version: '0.4.1', path: '/tmp/cp', off: true } } } },
      { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } },
    );
    assert.equal(findById(keptOffPage, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'kept-off takes priority');

    const heldPage = renderWith(
      {},
      { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], alone: { 'copilot-cli': ['skill:release-notes'] } },
      { 'copilot-cli': false },
    );
    assert.equal(findById(heldPage, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'held (missing CLI) takes priority');
  } finally {
    resetMarket();
  }
});

test('Plugin page native tool box ignores pending or failed standalone writes and counts only observed owned copies', () => {
  const tools = SIX_TOOLS;
  setup(tools);
  state.page = 'plugins';
  const fromPlugin = { link: 'plugin:release-helper@team', label: 'plugin release-helper', removed: false };
  const makeLib = (key: string, applied: Partial<Record<HarnessId, string>> = {}) => ({
    key, name: key, hash: `h-${key}`, on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] as HarnessId[],
    applied, source: 'rh-id', versions: [{ hash: `h-${key}`, at: '2026-12-01T00:00:00Z' }],
  });
  const baseEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team', fetchedAt: '2026-11-30T00:00:00Z',
    plugins: [{ name: 'release-helper', version: '0.4.1', description: 'Release.', folder: 'plugins/release-helper' }],
    states: { 'release-helper': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/tmp/c' } } },
    items: {
      'release-helper': {
        onNames: {}, on: {}, of: {},
        lines: [
          { kind: 'skill', key: 'release-notes', name: 'release-notes', state: 'linked', on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] },
          { kind: 'skill', key: 'changelog-check', name: 'changelog-check', state: 'linked', on: true, except: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] },
        ],
      },
    },
  };
  const renderWithItems = (
    items: { key: string; copies: Record<string, { hash: string }>; applied: Partial<Record<HarnessId, string>>; write?: HarnessId[]; turnedOffBy?: HarnessId; loads?: Record<string, { folder: string; name: string; skillFile: string; switchedOff: boolean; in?: HarnessId }> }[],
    alone: string[],
  ) => {
    state.home = {
      ...baseHome(tools),
      readId: 51,
      skills: {
        tools, notices: [], gate: { state: 'open' },
        items: items.map(it => ({
          key: it.key, name: it.key, copies: it.copies, paths: {}, cannot: {}, fromSource: fromPlugin,
          ...(it.loads ? { loads: it.loads } : {}),
          plan: { orderProved: true, write: it.write ?? [], remove: [], keep: [], forget: [], ownCopy: [], current: Object.keys(it.applied), ...(it.turnedOffBy ? { turnedOffBy: it.turnedOffBy } : {}) },
        })),
        library: Object.fromEntries(items.map(it => [it.key, makeLib(it.key, it.applied)])),
      },
    } as unknown as typeof state.home;
    const b = baseView(tools, baseEntry);
    const sw = withSwitches(b, baseEntry, { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    sw.switches!['release-helper']!.entry!.alone = { 'copilot-cli': alone };
    return renderPage({ ...b, marketplaces: [sw] }, sw);
  };

  try {
    // 1. Single pending/failed write (empty copies & applied, copilot-cli in plan.write): box stays empty (not mixed).
    const pendingOnly = renderWithItems(
      [{ key: 'release-notes', copies: {}, applied: {}, write: ['copilot-cli'] }],
      ['skill:release-notes'],
    );
    const pendingBox = findById(pendingOnly, 'pbox-0-release-helper-copilot-cli')!;
    assert.equal(pendingBox.attrs['aria-checked'], 'false', 'pending native write does not light mixed box');
    assert.equal((pendingBox.attrs.title ?? '').includes('placed alone here'), false, 'pending native write does not claim item is placed alone');

    // 2. One observed placed copy + one pending write: mixed box counts 1 (not 2).
    const onePlacedOnePending = renderWithItems(
      [
        { key: 'release-notes', copies: { 'copilot-cli': { hash: 'h-release-notes' } }, applied: { 'copilot-cli': 'h-release-notes' } },
        { key: 'changelog-check', copies: {}, applied: {}, write: ['copilot-cli'] },
      ],
      ['skill:release-notes', 'skill:changelog-check'],
    );
    const mixedBox = findById(onePlacedOnePending, 'pbox-0-release-helper-copilot-cli')!;
    assert.equal(mixedBox.attrs['aria-checked'], 'mixed', 'observed placed item still lights mixed box');
    assert.match(mixedBox.attrs.title ?? '', /1 item is placed alone here\./, 'counts only the 1 observed copy, not the pending write');

    // 3. Deleted-by-hand copy (applied set, copies empty) or cross-tool load without local copy does not light mixed.
    const deletedByHand = renderWithItems(
      [{ key: 'release-notes', copies: {}, applied: { 'copilot-cli': 'h-release-notes' }, turnedOffBy: 'copilot-cli' }],
      ['skill:release-notes'],
    );
    assert.equal(findById(deletedByHand, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'deleted-by-hand copy with no observed file does not light mixed');

    const indirectLoad = renderWithItems(
      [{ key: 'release-notes', copies: {}, applied: { 'claude-cli': 'h-release-notes' }, loads: { 'copilot-cli': { folder: 'release-notes', name: 'release-notes', skillFile: '~/.claude/skills/release-notes/SKILL.md', switchedOff: false, in: 'claude-cli' } } }],
      ['skill:release-notes'],
    );
    assert.equal(findById(indirectLoad, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'cross-tool load without local copy does not light mixed');

    const unownedLocal = renderWithItems(
      [{ key: 'release-notes', copies: { 'copilot-cli': { hash: 'foreign-hash' } }, applied: {}, write: ['copilot-cli'] }],
      ['skill:release-notes'],
    );
    assert.equal(findById(unownedLocal, 'pbox-0-release-helper-copilot-cli')?.attrs['aria-checked'], 'false', 'unowned local copy (applied empty) does not light mixed');
  } finally {
    resetMarket();
  }
});
