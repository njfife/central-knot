// Plugin page pure-rule unit tests (pluginpage.ts): catalog componentsOf precedence, shut fold summary,
// formatted MCP JSON entry, In each tool limits-first order + severity-led limit note, and box hover + (?) reason rules.
// Interactive presses, scrolling, grid track widths, Uninstall… sizing and popover opening are covered in scripts/e2e.mjs pluginPageSaysLessFlow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';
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

const dom = installDom(new Proxy(api, { get: (target, name) => target[name as string] }), {
  userAgent: 'Linux',
  byId: id => (renderedRoot ? findById(renderedRoot, id) : undefined),
});

const { setRenderer, state } = await import('../src/app.ts');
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

test('Plugin page reads catalog componentsOf over detail, starts In each tool shut naming limited tools, and formats an MCP server JSON entry', () => {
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
  assert.equal(textOf(findById(page, 'plugin-outcomes-toggle')), 'In each tool · limits in Copilot CLI and Codex');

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

test('In each tool lists tools with limits first in tool order using data-outcome-tools, and a box’s limit note leads with the worst limit', () => {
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
  assert.equal(textOf(findById(page, 'plimit-0-helper-codex-cli')), 'MCP servers won’t start, and 2 more limits');
});

test('A box’s hover carries the box’s reason and a (?) only when the line is the reason’s own; other lines keep their own words', () => {
  setup(['claude-cli', 'codex-cli']);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'both', version: '1.0.0', description: 'Both', folder: 'plugins/both' }],
    states: {
      both: {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c', directory: 'both@anthropic-plugin-directory' },
        'codex-cli': { state: 'installed', version: '1.0.0', path: '/tmp/x' },
      },
    },
  };
  const base = baseView(['claude-cli', 'codex-cli'], entry);
  const switched = withSwitches(base, entry, { on: true, except: [] });
  const page = renderPage({ ...base, marketplaces: [switched] }, switched);

  // Anthropic Directory copy (box.line set): hover holds FROM_DIRECTORY and a (?) sits beside the line with the same reason.
  const claudeBox = findNode(page, el => el.className.split(/\s+/).includes('plugin-tool') && el.attrs['data-tool'] === 'claude-cli')!;
  const stateLine = findNode(claudeBox, el => el.className.split(/\s+/).includes('plugin-tool-state'))!;
  assert.equal(textOf(stateLine), 'Can’t be turned off here');
  assert.equal(stateLine.attrs.title, FROM_DIRECTORY);
  const whyBtn = findById(claudeBox, 'pwhy-0-both-claude-cli')!;
  assert.ok(whyBtn, '(?) mark sits beside Can’t be turned off here');
  assert.equal(textOf(findById(claudeBox, 'pwhy-0-both-claude-cli-card')), FROM_DIRECTORY);

  // Preview-only home (canWrite: false, box.line undefined): a box's state line keeps its own words on hover, not PREVIEW_ONLY, with no (?).
  setup(['claude-cli', 'codex-cli']);
  const previewEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kept', version: '1.0.0', description: 'Kept', folder: 'plugins/kept' }],
    states: { kept: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const previewBase = { ...baseView(['claude-cli', 'codex-cli'], previewEntry), canWrite: false };
  const previewSwitched = withSwitches(previewBase, previewEntry, { on: true, except: ['codex-cli'] });
  const previewPage = renderPage({ ...previewBase, marketplaces: [previewSwitched] }, previewSwitched);
  const codexBox = findNode(previewPage, el => el.className.split(/\s+/).includes('plugin-tool') && el.attrs['data-tool'] === 'codex-cli')!;
  const codexState = findNode(codexBox, el => el.className.split(/\s+/).includes('plugin-tool-state'))!;
  assert.equal(textOf(codexState), 'Not installed');
  assert.equal(codexState.attrs.title, 'Not installed in Codex, and kept out of it: nothing puts it there by itself.');
  assert.notEqual(codexState.attrs.title, PREVIEW_ONLY);
  assert.equal(findById(codexBox, 'pwhy-0-kept-codex-cli'), undefined);
});

test('Its items file marks open/close inline panels, box wording drops repeated tool name and uses None of its items, another-way names the short reason, and itemSwitch forecasts profile-ending clicks', async () => {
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
        lines: [
          { kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: [] },
          { kind: 'skill', key: 'shared-skill', name: 'shared-skill', state: 'linked', on: true, except: ['pi-cli'] },
          { kind: 'skill', key: 'gone-skill', name: 'gone-skill', state: 'deleted' },
          { kind: 'skill', key: 'brand-new', name: 'brand-new', state: 'new' },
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

    // Box wording: drops repeated tool name in Pi, uses None of its items for absent item tools, keeps Not installed for Claude Code.
    const boxState = (tool: HarnessId) => textOf(findNode(findNode(page, el => el.className.split(/\s+/).includes('plugin-tool') && el.attrs['data-tool'] === tool)!, el => el.className.split(/\s+/).includes('plugin-tool-state'))!);
    assert.equal(boxState('pi-cli'), '1 of its 2 items is on. A click takes all 2 out.');
    assert.equal(boxState('antigravity-cli'), 'None of its items');
    assert.equal(boxState('claude-cli'), 'Not installed');

    // File marks: linked & deleted rows get marks; new & not-brought do not.
    const draftMark = findById(page, 'file-skills-draft');
    const deletedMark = findById(page, 'file-kept-skills-gone-skill-h-gone');
    assert.ok(draftMark, 'linked row has file mark');
    assert.ok(deletedMark, 'deleted row has kept-file mark');
    const rowOf = (key: string) => findNode(page, el => el.attrs['data-key'] === key)!;
    assert.equal(findNode(rowOf('skill:brand-new'), el => el.className.includes('row-file-btn')), undefined);
    assert.equal(findNode(rowOf('skill:mine'), el => el.className.includes('row-file-btn')), undefined);

    // Another-way cells show plain short reasons with full text on hover.
    const draftWhy = findAll(rowOf('skill:draft'), el => el.attrs['data-cell'] === 'another-way')[0]!;
    const sharedWhy = findAll(rowOf('skill:shared-skill'), el => el.attrs['data-cell'] === 'another-way')[0]!;
    assert.deepEqual([textOf(draftWhy), draftWhy.attrs.title], ['Via Claude Code', claudeWay]);
    assert.deepEqual([textOf(sharedWhy), sharedWhy.attrs.title], ['Shared copy', sharedWay]);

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

test('Its items heading has a (?) saying its lines are Central Knot’s copies, and an agent’s place in a tool that takes no agents reads “No agents”, why on hover', () => {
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
    items: { pair: { lines: [{ kind: 'agent', key: 'checker', name: 'checker', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['claude-cli', 'antigravity-cli'] });
  const section = findNode(renderPage({ ...base, marketplaces: [switched] }, switched), el => el.className.includes('plugin-items-section'))!;

  // The (?) sits on the heading, whose block its card opens clear of, as Your tools' does.
  const head = findNode(section, el => el.className.includes('plugin-section-head'))!;
  assert.ok('data-info-block' in head.attrs);
  assert.equal(findById(head, 'plugin-items-info')?.attrs['aria-label'], 'About Its items');
  assert.equal(textOf(findById(head, 'plugin-items-info-card')),
    'Central Knot’s copies of the plugin’s skills, agents and MCP servers, turned on one by one in tools that take no plugins. The plugin’s own files are listed below.');

  // Antigravity takes no agents: its place on checker's line says so in two words, the sentence on hover and to a screen reader.
  const noKind = findAll(section, el => el.attrs['data-cell'] === 'kind');
  assert.deepEqual(noKind.map(cell => [textOf(cell), cell.attrs.title, cell.attrs['aria-label']]), [['No agents', 'Antigravity takes no agents.', 'Antigravity takes no agents.']]);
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
    items: { trio: { lines: [{ kind: 'skill', key: 'draft', name: 'draft', state: 'linked', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 } } },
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

test('Uninstall confirmation sits as a full-width sibling after .plugin-tool-rows inside section.plugin-panel, keeping exact IDs and intact tool grid', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  setup(tools);
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'deploy-kit', version: '1.0.0', description: 'Deploy.', folder: 'plugins/deploy-kit' }],
    states: { 'deploy-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const base = baseView(tools, entry);
  const switched = withSwitches(base, entry, { on: true, except: ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  const fullView = { ...base, marketplaces: [switched] };
  const detail: PluginDetail = {
    skills: [{ name: 'rel', description: 'Rel.', text: '# Rel', path: 'skills/rel' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  };
  market.details.set('/markets/team\u0000deploy-kit', { reading: false, value: detail });
  setRenderer(() => { renderPage(fullView, switched); });
  api.pluginDetail = async () => detail;
  try {
    let page = renderPage(fullView, switched);
    const uninstallBtn = findById(page, 'puninstall-0-deploy-kit-claude-cli')!;
    assert.ok(uninstallBtn, 'Uninstall… button present');
    uninstallBtn.click();
    page = renderedRoot!;

    const panel = findNode(page, el => el.tag === 'section' && el.className.split(/\s+/).includes('plugin-panel'))!;
    const rows = findNode(panel, el => el.className.split(/\s+/).includes('plugin-tool-rows'))!;
    const ask = findNode(panel, el => el.className.split(/\s+/).includes('uninstall-ask'))!;
    assert.ok(ask, '.uninstall-ask rendered inside section.plugin-panel');
    assert.equal(findNode(rows, el => el.className.split(/\s+/).includes('uninstall-ask')), undefined, '.uninstall-ask is NOT inside .plugin-tool-rows');
    const rowsIdx = panel.children.indexOf(rows);
    const askIdx = panel.children.indexOf(ask);
    assert.equal(askIdx, rowsIdx + 1, '.uninstall-ask sits immediately after .plugin-tool-rows');
    assert.equal(rows.children.filter(ch => (ch as FakeNode)?.className?.split(/\s+/).includes('plugin-tool')).length, 6, 'all 6 tool cells stay intact in .plugin-tool-rows');
    const claudeTool = findNode(rows, el => el.attrs['data-tool'] === 'claude-cli')!;
    const slot = findNode(claudeTool, el => el.className.split(/\s+/).includes('plugin-uninstall-slot'))!;
    assert.ok(slot, 'visually hidden .plugin-uninstall-slot reserves Uninstall… height so row 2 does not shift');
    assert.equal(slot.attrs['aria-hidden'], 'true');
    assert.ok(findById(ask, 'puninstall-0-deploy-kit-claude-cli-cancel'), 'Cancel keeps exact ID');
    assert.ok(findById(ask, 'puninstall-0-deploy-kit-claude-cli-confirm'), 'Confirm keeps exact ID');
    assert.ok(findById(ask, 'puninstall-0-deploy-kit-claude-cli-cancel')!.focused > 0, 'Cancel gets focus after opening');

    // Escape closes the confirmation, and only it (it goes no further up the page), and restores focus to Uninstall….
    let stopped = false;
    (ask as FakeNode & { onkeydown?: (event: { key: string; stopPropagation(): void }) => void }).onkeydown!({ key: 'Escape', stopPropagation: () => { stopped = true; } });
    assert.ok(stopped, 'Escape stops at the question');
    page = renderedRoot!;
    assert.equal(findNode(page, el => el.className.split(/\s+/).includes('uninstall-ask')), undefined);
    assert.ok(findById(page, 'puninstall-0-deploy-kit-claude-cli')!.focused > 0, 'Uninstall… regains focus on Escape');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Instructions-only plugin hides live checkboxes when uninstalled, keeps off/uninstall when installed externally or kept-off, and lets completed offered detail take precedence', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const onlyDetail: PluginDetail = {
    skills: [], commands: [], agents: [],
    instructions: [{ name: 'CLAUDE.md', description: '', text: 'Rules.', path: 'CLAUDE.md' }],
    onlyInstructions: true, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  };

  // 1. Uninstalled instructions-only (from plugin.onlyInstructions, before detail even loads): heading + hint only, no master switch and no tool boxes.
  setup(tools);
  const uninstalledEntry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true }],
    states: { 'only-notes': {} },
  };
  const base1 = baseView(tools, uninstalledEntry);
  const sw1 = withSwitches(base1, uninstalledEntry);
  const page1 = renderPage({ ...base1, marketplaces: [sw1] }, sw1);
  assert.equal(textOf(findById(page1, 'plugin-only-instructions')), 'No tool reads these files by itself: copy the text into your own instructions.');
  assert.equal(findById(page1, 'pswitch-page-0-only-notes'), undefined, 'master switch omitted when uninstalled');
  assert.equal(findNode(page1, el => el.className.split(/\s+/).includes('plugin-tool-rows')), undefined, '.plugin-tool-rows omitted when uninstalled');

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

  // 5. On record with no active copies: keeps master On switch enabled so user can turn off the record.
  setup(tools);
  const sw5 = withSwitches(base1, uninstalledEntry, { on: true, except: [] });
  const page5 = renderPage({ ...base1, marketplaces: [sw5] }, sw5);
  assert.equal(findById(page5, 'pswitch-page-0-only-notes')?.hasAttribute('disabled'), false, 'On record can still be turned off');
  assert.equal(findById(page5, 'pswitch-page-0-only-notes')?.attrs['aria-checked'], 'true');
});

test('CSS hides .market-list on plugin detail at all widths while keeping narrow grid-template-rows and splits .uninstall-ask panel margin', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const narrowAt = css.indexOf('/* Narrow content: the marketplaces become a strip');
  assert.ok(narrowAt > 0, 'plugins narrow @container section exists');
  const basePart = css.slice(0, narrowAt);
  const narrowPart = css.slice(narrowAt);
  assert.match(basePart, /\.market-layout\.market-plugin-open\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/, 'base 1-column detail layout');
  assert.match(basePart, /\.market-layout\.market-plugin-open\s*>\s*\.market-list\s*\{\s*display:\s*none;/, 'base hide of .market-list on detail');
  assert.match(narrowPart, /\.market-layout\.market-plugin-open\s*\{\s*grid-template-rows:\s*minmax\(0,\s*1fr\);/, 'narrow grid-template-rows preserved');
  assert.match(css, /\.harness-plugin\s*>\s*\.uninstall-ask\s*\{\s*flex-basis:\s*100%;/, 'harness uninstall rule preserved');
  assert.match(css, /\.plugin-panel\s*>\s*\.uninstall-ask\s*\{\s*margin-top:\s*10px;/, 'plugin panel uninstall margin added');
  assert.match(css, /\.plugin-uninstall-slot\s*\{\s*visibility:\s*hidden;\s*pointer-events:\s*none;/, 'uninstall trigger height slot styled');
  assert.doesNotMatch(css, /:is\(\.harness-plugin,\s*\.plugin-tool-rows\)\s*>\s*\.uninstall-ask/, 'old .plugin-tool-rows uninstall rule removed');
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
