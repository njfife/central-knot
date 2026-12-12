// Plugin marketplaces list unit tests (pluginspage.ts): inline <N> parts fold, provisional Parts -> exact count,
// confirmed-empty suppression, uninstalled instruction-only plugin, Escape closing file then fold with focus restore,
// stale async reply not reopening a closed fold, retry/supersede & cache-invalidation reload, quieter words & tooltips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cssBlock } from './cssblock.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';
import type { HarnessId, MarketplaceView, PluginDetail, PluginItemsView, PluginsView } from '../src/types.ts';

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
const { browse, loadPlugins, market, resetMarket } = await import('../src/pluginstate.ts');
const { pluginsPage } = await import('../src/pluginspage.ts');
const { toolNow } = await import('../src/pluginstatus.ts');
const { owedTo } = await import('../src/pluginrecord.ts');
const { putPageData } = await import('../src/pagedata.ts');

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

const withSwitches = (view: PluginsView, entry: MarketplaceView): MarketplaceView => ({
  ...entry,
  switches: Object.fromEntries(entry.plugins.map(plugin => [
    plugin.name,
    {
      tools: Object.fromEntries(view.tools.map(tool => [tool, owedTo(undefined, tool, toolNow(view, entry, plugin.name, tool, plugin.components, false), view.tools)])),
    },
  ])),
});

const makeView = (marketplaces: MarketplaceView[], tools: HarnessId[] = ['claude-cli', 'copilot-cli'], suggested: PluginsView['suggested'] = []): PluginsView => {
  const base = {
    home: '/tmp/h', tools, clis: Object.fromEntries(tools.map(tool => [tool, true])),
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested, marketplaces,
  } as unknown as PluginsView;
  return { ...base, marketplaces: marketplaces.map(entry => withSwitches(base, entry)) };
};

const emptyDetail = (patch: Partial<PluginDetail> = {}): PluginDetail => ({
  skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
  hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
  ...patch,
});

function setup(view: PluginsView) {
  resetMarket();
  renderedRoot = undefined;
  state.page = 'plugins';
  state.visit = 1;
  state.home = baseHome(view.tools) as unknown as typeof state.home;
  putPageData(market.read, view);
  setRenderer(() => { renderedRoot = pluginsPage() as unknown as FakeNode; });
  renderedRoot = pluginsPage() as unknown as FakeNode;
  return () => renderedRoot!;
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

test('Disclosure button sits outside name button, stops propagation, opens sibling full-width row without navigating, and Escape closes file then fold restoring focus', async () => {
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'plain-kit', version: '1.0.0', description: 'Everyday helper skills.', folder: 'plugins/plain-kit',
      components: { skills: 2, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
    }],
    states: { 'plain-kit': {} },
  };
  const detail = emptyDetail({
    skills: [
      { name: 'alpha', description: 'First skill.', text: '# Alpha\nBody.', path: 'skills/alpha' },
      { name: 'beta', description: 'Second skill.', text: '# Beta\nBody.', path: 'skills/beta' },
    ],
    mcpServers: [{ name: 'tracker', runs: 'npx tracker', entry: '{"command":"npx","args":["tracker"]}' }],
    hooks: [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } }],
  });
  let resolveDetail!: (value: PluginDetail) => void;
  api.pluginDetail = () => new Promise(resolve => { resolveDetail = resolve; });
  try {
    const page = setup(makeView([entry]));
    const row = findNode(page(), el => el.className.split(/\s+/).includes('plugin-row') && el.attrs['data-plugin'] === 'plain-kit')!;
    const openBtn = findById(row, 'popen-0-plain-kit')!;
    const partsBtn = findById(row, 'pparts-0-plain-kit')!;
    assert.ok(partsBtn, 'disclosure button exists with stable id');
    assert.equal(partsBtn.tag, 'button');
    assert.equal(findById(openBtn, 'pparts-0-plain-kit'), undefined, 'disclosure button is outside name button');
    assert.equal(partsBtn.attrs['aria-expanded'], 'false');
    assert.equal(partsBtn.attrs['aria-controls'], 'pparts-panel-0-plain-kit');
    assert.equal(textOf(partsBtn), '2 parts');

    let stopped = false;
    partsBtn.onclick!({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true, 'disclosure click stops propagation so row navigation never runs');
    assert.equal(market.nav.plugin, undefined, 'does not navigate to plugin page');

    // Sibling full-width panel row renders Loading… directly underneath the plugin row.
    const table = findNode(page(), el => el.className.split(/\s+/).includes('plugin-table'))!;
    const rowIdx = table.children.indexOf(row.attrs ? findNode(table, el => el.attrs['data-plugin'] === 'plain-kit') : row);
    const panelRow = table.children[rowIdx + 1] as FakeNode;
    assert.equal(panelRow.attrs.id, 'pparts-panel-0-plain-kit');
    assert.equal(panelRow.attrs.role, 'row');
    assert.equal(findById(page(), 'pparts-0-plain-kit')!.attrs['aria-expanded'], 'true');
    assert.ok(textOf(panelRow).includes('Loading…'));

    // Detail lands: exact count updates (2 skills + 1 MCP + 1 hook = 4 parts), parts render inline.
    resolveDetail(detail);
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-plain-kit')), '4 parts');
    const loadedPanel = findById(page(), 'pparts-panel-0-plain-kit')!;
    assert.ok(textOf(loadedPanel).includes('Hooks (1)'), 'hooks render as concise read-only count/line');

    // Open a part's file inline in one click (namespaced id distinct from pluginpage's pfile-*).
    const skillToggle = findById(loadedPanel, 'pfold-0-plain-kit-skills-alpha')!;
    assert.equal(skillToggle.attrs['aria-expanded'], 'false');
    skillToggle.click();
    assert.equal(findById(page(), 'pfold-0-plain-kit-skills-alpha')!.attrs['aria-expanded'], 'true');
    assert.ok(textOf(findById(page(), 'pfold-0-plain-kit-skills-alpha-text-0')).includes('# Alpha'));

    // Escape ignored when already handled (defaultPrevented) or inside a text input / non-empty search box.
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: true, preventDefault() {} });
    assert.ok(findById(page(), 'pfold-0-plain-kit-skills-alpha-text-0'), 'defaultPrevented Escape leaves file open');
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, target: { tag: 'input', type: 'text', value: '' }, preventDefault() {} });
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, target: { tag: 'input', type: 'search', value: 'plain' }, preventDefault() {} });
    assert.ok(findById(page(), 'pfold-0-plain-kit-skills-alpha-text-0'), 'handled input Escape leaves file open');

    // First Escape closes only the open file and restores focus to its toggle button.
    let prevented = false;
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(findById(page(), 'pfold-0-plain-kit-skills-alpha')!.attrs['aria-expanded'], 'false');
    assert.equal(findById(page(), 'pfold-0-plain-kit-skills-alpha-text-0'), undefined);
    assert.ok(findById(page(), 'pfold-0-plain-kit-skills-alpha')!.focused > 0, 'focus restored to part toggle');
    assert.ok(findById(page(), 'pparts-panel-0-plain-kit'), 'fold stays open after first Escape');

    // Second Escape closes the fold and restores focus to its disclosure button.
    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(findById(page(), 'pparts-panel-0-plain-kit'), undefined);
    assert.equal(findById(page(), 'pparts-0-plain-kit')!.attrs['aria-expanded'], 'false');
    assert.ok(findById(page(), 'pparts-0-plain-kit')!.focused > 0, 'focus restored to disclosure button');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Provisional Parts updates to exact count, confirmed-empty suppresses disclosure, unreadable hooks stays visible with error, and uninstalled instruction-only plugin opens its instruction file', async () => {
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      {
        name: 'only-notes', version: '1.0.0', description: 'Reference notes only.', folder: 'plugins/only-notes',
        components: { skills: 0, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
      {
        name: 'hook-kit', version: '1.0.0', description: 'Runs hooks.', folder: 'plugins/hook-kit',
        components: { skills: 1, commands: 0, agents: 0, hooks: true, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: ['claude-cli'], startHooksIn: ['claude-cli'], promptHooksIn: [], sessionTextHooks: ['claude-cli'] },
      },
      {
        name: 'broken-hooks', version: '1.0.0', description: 'Unreadable hooks file.', folder: 'plugins/broken-hooks',
        components: { skills: 0, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
      {
        name: 'truly-empty', version: '1.0.0', description: 'Nothing inside.', folder: 'plugins/truly-empty',
        components: { skills: 0, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
    ],
    states: { 'only-notes': {}, 'hook-kit': {}, 'broken-hooks': {}, 'truly-empty': {} },
  };
  const details: Record<string, PluginDetail> = {
    'only-notes': emptyDetail({ instructions: [{ name: 'CLAUDE.md', description: '', text: 'Copy these conventions.', path: 'CLAUDE.md' }], onlyInstructions: true }),
    'hook-kit': emptyDetail({
      skills: [{ name: 'check', description: 'Checks.', text: '# Check', path: 'skills/check' }],
      hooks: [
        { declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'echo 1' } },
        { declaredIn: 'hooks/hooks.json', event: 'PreToolUse', at: 1, launch: { shell: 'echo 2' } },
      ],
    }),
    'broken-hooks': emptyDetail({ hooksUnread: ['hooks/hooks.json'] }),
    'truly-empty': emptyDetail(),
  };
  api.pluginDetail = async (_source: unknown, name: unknown) => details[name as string] ?? null;
  try {
    const page = setup(makeView([entry]));
    // All four start indeterminate: instruction-only (0 counted), hasHooks (boolean), broken-hooks, truly-empty.
    assert.equal(textOf(findById(page(), 'pparts-0-only-notes')), 'Parts');
    assert.equal(textOf(findById(page(), 'pparts-0-hook-kit')), 'Parts');
    assert.equal(textOf(findById(page(), 'pparts-0-broken-hooks')), 'Parts');
    assert.equal(textOf(findById(page(), 'pparts-0-truly-empty')), 'Parts');

    // Uninstalled instruction-only plugin opens fold, updates to "1 part", and opens CLAUDE.md inline.
    findById(page(), 'pparts-0-only-notes')!.click();
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-only-notes')), '1 part');
    const noteToggle = findById(page(), 'pfold-0-only-notes-CLAUDE-md')!;
    assert.ok(noteToggle, 'instruction file toggle is reachable via the fold');
    // Instructions info card is namespaced away from pluginpage's plugin-instructions-info.
    assert.equal(findById(page(), 'plugin-instructions-info'), undefined);
    assert.ok(findById(page(), 'pfold-0-only-notes-instructions-info'));
    noteToggle.click();
    assert.ok(textOf(findById(page(), 'pfold-0-only-notes-CLAUDE-md-text-0')).includes('Copy these conventions.'));

    // Hook plugin resolves to exact count including read-only hooks (1 skill + 2 hooks = 3 parts).
    findById(page(), 'pparts-0-hook-kit')!.click();
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-hook-kit')), '3 parts');

    // Unreadable hooks file with 0 parsed hooks is NOT confirmed empty: disclosure stays visible and shows the failure inline.
    findById(page(), 'pparts-0-broken-hooks')!.click();
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-broken-hooks')), 'Parts');
    const brokenPanel = findById(page(), 'pparts-panel-0-broken-hooks')!;
    assert.ok(brokenPanel, 'unreadable hooks panel stays open');
    assert.ok(textOf(brokenPanel).includes('Couldn’t read hooks/hooks.json.'), `expected inline hooks failure, got: ${textOf(brokenPanel)}`);

    // Confirmed-empty suppresses disclosure completely once detail confirms 0 parts and no unread hooks.
    findById(page(), 'pparts-0-truly-empty')!.click();
    await flush();
    assert.equal(findById(page(), 'pparts-0-truly-empty'), undefined, 'confirmed 0 parts suppresses disclosure');
    assert.equal(findById(page(), 'pparts-panel-0-truly-empty'), undefined, 'no orphan panel row remains');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Stale async reply updates cache without reopening a closed fold, explicit open retries failures and supersedes quiet reads, and readShown reloads visible fold after invalidation', async () => {
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'alpha-kit', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha-kit',
      components: { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
    }],
    states: { 'alpha-kit': {} },
  };
  const view = makeView([entry]);
  const goodDetail = emptyDetail({ skills: [{ name: 's1', description: 'One.', text: '# S1', path: 'skills/s1' }] });
  let resolveFirst!: (value: PluginDetail | null) => void;
  let calls = 0;
  api.pluginDetail = () => {
    calls++;
    if (calls === 1) return new Promise(resolve => { resolveFirst = resolve; });
    if (calls === 2) return Promise.resolve(null);
    return Promise.resolve(goodDetail);
  };
  api.plugins = async () => view;
  try {
    const page = setup(view);
    // Open then close before async reply lands.
    findById(page(), 'pparts-0-alpha-kit')!.click();
    assert.ok(findById(page(), 'pparts-panel-0-alpha-kit'));
    findById(page(), 'pparts-0-alpha-kit')!.click();
    assert.equal(findById(page(), 'pparts-panel-0-alpha-kit'), undefined);

    resolveFirst(goodDetail);
    await flush();
    assert.equal(findById(page(), 'pparts-panel-0-alpha-kit'), undefined, 'stale reply must not reopen closed fold');
    assert.equal(market.details.get('/markets/team\u0000alpha-kit')?.reading, false, 'cache still updated');

    // Simulate a quiet in-flight read: explicit open supersedes it (call #2 returns null -> inline error).
    market.details.set('/markets/team\u0000alpha-kit', { reading: true, quiet: true });
    findById(page(), 'pparts-0-alpha-kit')!.click();
    await flush();
    assert.equal(calls, 2, 'explicit open superseded quiet in-flight read');
    assert.ok(textOf(findById(page(), 'pparts-panel-0-alpha-kit')).includes('couldn’t be read'), 'renders inline error');

    // Close and explicitly re-open: retries previous failure (call #3 succeeds).
    findById(page(), 'pparts-0-alpha-kit')!.click();
    findById(page(), 'pparts-0-alpha-kit')!.click();
    await flush();
    assert.equal(calls, 3, 'explicit open retried previous failure');
    assert.ok(findById(page(), 'pfold-0-alpha-kit-skills-s1'));

    // Cache invalidation via fresh loadPlugins reloads the still-visible fold through readShown.
    await loadPlugins(true);
    await flush();
    assert.equal(calls, 4, 'readShown reloaded still-visible fold after cache invalidation');
    assert.ok(findById(page(), 'pparts-panel-0-alpha-kit'), 'fold stays open on reload');

    // Switching tab clears the fold.
    browse({ tab: 'about' });
    browse({ tab: 'plugins' });
    assert.equal(findById(page(), 'pparts-panel-0-alpha-kit'), undefined, 'tab switch cleared fold');

    // Leaving page (visit change), Find hiding the open row, and home reset each clear the fold.
    findById(page(), 'pparts-0-alpha-kit')!.click();
    assert.ok(findById(page(), 'pparts-panel-0-alpha-kit'));
    state.visit += 1;
    renderedRoot = pluginsPage() as unknown as FakeNode;
    assert.equal(findById(page(), 'pparts-panel-0-alpha-kit'), undefined, 'visit change cleared fold');

    findById(page(), 'pparts-0-alpha-kit')!.click();
    assert.ok(findById(page(), 'pparts-panel-0-alpha-kit'));
    browse({ find: 'does-not-match' });
    browse({ find: '' });
    assert.equal(findById(page(), 'pparts-panel-0-alpha-kit'), undefined, 'hiding open row cleared fold');

    findById(page(), 'pparts-0-alpha-kit')!.click();
    assert.ok(findById(page(), 'pparts-panel-0-alpha-kit'));
    resetMarket();
    assert.equal(market.fold, undefined, 'home reset cleared fold');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
    delete api.plugins;
  }
});

test('Quieter words & accurate tooltips: add-box infoMark sits outside narrow-hidden header, empty page moves aside behind infoMark, and Suggested tooltip names tools', () => {
  const emptyView = makeView([], ['claude-cli', 'copilot-cli'], [
    { source: 'github/copilot-plugins', name: 'copilot-plugins', tools: ['claude-cli', 'copilot-cli'] },
  ]);
  try {
    const page = setup(emptyView);
    // No standing cross-page note or standing empty-aside paragraph.
    assert.equal(findAll(page(), el => el.className.split(/\s+/).includes('market-add-note')).length, 0);
    assert.equal(findAll(page(), el => el.className.split(/\s+/).includes('empty-aside')).length, 0);
    // Add-box infoMark exists outside .market-add-head and describes Library sources.
    const addHead = findNode(page(), el => el.className.split(/\s+/).includes('market-add-head'))!;
    const sourcesMark = findById(page(), 'market-add-sources-info')!;
    assert.ok(sourcesMark, 'add-box infoMark exists');
    assert.equal(findById(addHead, 'market-add-sources-info'), undefined, 'add-box infoMark is outside narrow-hidden .market-add-head');
    assert.ok(textOf(findById(page(), 'market-add-sources-info-card')).includes('Library sources'));
    // Empty-page infoMark holds "show up here by themselves."
    assert.ok(findById(page(), 'market-empty-info'), 'empty-page infoMark exists');
    assert.ok(textOf(findById(page(), 'market-empty-info-card')).includes('Marketplaces you added in Claude Code or Copilot CLI show up here by themselves.'));
    // Suggested tooltip names the tools.
    const suggestion = findNode(page(), el => el.className.split(/\s+/).includes('market-suggestion'))!;
    assert.ok(suggestion.attrs.title?.startsWith('For Claude Code and Copilot CLI'), `expected tool names in tooltip, got: ${suggestion.attrs.title}`);
  } finally {
    setRenderer(() => {});
  }
});

test('An empty folder plugin invalidated by an ordinary non-fresh view can be opened again when it gains a skill or instruction file', async () => {
  const zero = { skills: 0, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const view1 = makeView([{
    source: '/markets/folder', origins: ['central-knot'], name: 'folder', kind: 'folder', sourceLabel: 'Folder: folder',
    plugins: [
      { name: 'growing-skill', version: '1.0.0', description: 'Starts empty then gains a skill.', folder: 'plugins/growing-skill', components: zero },
      { name: 'growing-notes', version: '1.0.0', description: 'Starts empty then gains CLAUDE.md.', folder: 'plugins/growing-notes', components: zero },
    ],
    states: { 'growing-skill': {}, 'growing-notes': {} },
  }]);
  const view2 = makeView([{
    source: '/markets/folder', origins: ['central-knot'], name: 'folder', kind: 'folder', sourceLabel: 'Folder: folder',
    plugins: [
      { name: 'growing-skill', version: '1.0.0', description: 'Starts empty then gains a skill.', folder: 'plugins/growing-skill', components: { ...zero, skills: 1 } },
      { name: 'growing-notes', version: '1.0.0', description: 'Starts empty then gains CLAUDE.md.', folder: 'plugins/growing-notes', components: zero },
    ],
    states: { 'growing-skill': {}, 'growing-notes': {} },
  }]);
  let phase = 1;
  let resolveNotes!: (detail: PluginDetail) => void;
  api.plugins = async () => (phase === 1 ? view1 : view2);
  api.pluginDetail = (_source: unknown, name: unknown) => {
    if (phase === 1) return Promise.resolve(emptyDetail());
    if (name === 'growing-notes') return new Promise(resolve => { resolveNotes = resolve; });
    return Promise.resolve(emptyDetail({ skills: [{ name: 'fresh', description: 'Newly added.', text: '# Fresh', path: 'skills/fresh' }] }));
  };
  try {
    const page = setup(view1);
    // View 1: both are confirmed empty by current completed reads -> disclosure suppressed.
    findById(page(), 'pparts-0-growing-skill')!.click();
    await flush();
    findById(page(), 'pparts-0-growing-notes')!.click();
    await flush();
    assert.equal(findById(page(), 'pparts-0-growing-skill'), undefined);
    assert.equal(findById(page(), 'pparts-0-growing-notes'), undefined);

    // View 2 via ordinary non-fresh reload: stale empty details move to market.previous and must NOT suppress disclosure.
    phase = 2;
    await loadPlugins(false);
    await flush();
    assert.ok(market.previous.has('/markets/folder\u0000growing-skill'), 'stale detail kept in market.previous');
    assert.equal(textOf(findById(page(), 'pparts-0-growing-skill')), '1 part', 'skill row shows disclosure again from new view');
    assert.equal(textOf(findById(page(), 'pparts-0-growing-notes')), 'Parts', 'instruction-only row shows provisional disclosure again');

    // Opening growing-skill reads the newly added skill.
    findById(page(), 'pparts-0-growing-skill')!.click();
    await flush();
    assert.ok(findById(page(), 'pfold-0-growing-skill-skills-fresh'));

    // Opening growing-notes shows Loading… while re-reading over stale empty previous, then shows CLAUDE.md.
    findById(page(), 'pparts-0-growing-notes')!.click();
    assert.ok(textOf(findById(page(), 'pparts-panel-0-growing-notes')).includes('Loading…'));
    resolveNotes(emptyDetail({ instructions: [{ name: 'CLAUDE.md', description: '', text: 'New notes.', path: 'CLAUDE.md' }], onlyInstructions: true }));
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-growing-notes')), '1 part');
    findById(page(), 'pfold-0-growing-notes-CLAUDE-md')!.click();
    assert.ok(textOf(findById(page(), 'pfold-0-growing-notes-CLAUDE-md-text-0')).includes('New notes.'));
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
    delete api.plugins;
  }
});

test('Unpackaged bundled plugin hides disclosure when uninstalled, but keeps explanation and exposes fold when a tool has an installed copy', async () => {
  const entry: MarketplaceView = {
    source: '/markets/bundled', origins: ['bundle'], name: 'bundled', kind: 'folder', sourceLabel: 'Bundled',
    bundled: {
      app: 'Central Knot',
      release: 'today',
      unpackaged: [
        { name: 'npm-uninstalled', reason: 'It comes from npm.' },
        { name: 'npm-installed', reason: 'It comes from npm.' },
      ],
    },
    plugins: [
      { name: 'npm-uninstalled', version: '1.0.0', description: 'Not included and not installed.' },
      { name: 'npm-installed', version: '1.0.0', description: 'Not included, but installed in Claude Code.' },
    ],
    states: {
      'npm-uninstalled': {},
      'npm-installed': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/h/.claude/cache/npm-installed' } },
    },
  };
  api.pluginDetail = async (_source: unknown, name: unknown) => name === 'npm-installed'
    ? emptyDetail({
      offered: false,
      installed: {
        'claude-cli': {
          version: '1.0.0',
          skills: [{ name: 'local-tool', description: 'From installed copy.', text: '# Installed SKILL.md', path: 'skills/local-tool' }],
          commands: [],
          agents: [],
          instructions: [],
        },
      },
    })
    : null;
  try {
    const page = setup(makeView([entry]));
    // Uninstalled unpackaged plugin: keeps explanation, no disclosure button, and no duplicate cant-select line outside or inside Select.
    const uninstalledRow = findNode(page(), el => el.attrs['data-plugin'] === 'npm-uninstalled')!;
    assert.ok(textOf(uninstalledRow).includes('Can’t be installed from Central Knot'));
    assert.equal(findNode(uninstalledRow, el => el.className.split(/\s+/).includes('plugin-row-cant-select')), undefined, 'unpackaged row does not repeat reason outside Select');
    assert.equal(findById(page(), 'pparts-0-npm-uninstalled'), undefined);
    findById(page(), 'plugins-select')!.click();
    const selUninstalled = findNode(page(), el => el.attrs['data-plugin'] === 'npm-uninstalled')!;
    assert.ok(textOf(selUninstalled).includes('Can’t be installed from Central Knot'));
    assert.equal(findNode(selUninstalled, el => el.className.split(/\s+/).includes('plugin-row-cant-select')), undefined, 'unpackaged row does not repeat reason in Select');
    findById(page(), 'plugins-select-done')!.click();

    // Installed unpackaged plugin: keeps explanation AND exposes fold to inspect the installed copy.
    const installedRow = findNode(page(), el => el.attrs['data-plugin'] === 'npm-installed')!;
    assert.ok(textOf(installedRow).includes('Can’t be installed from Central Knot'));
    const partsBtn = findById(page(), 'pparts-0-npm-installed')!;
    assert.equal(textOf(partsBtn), 'Parts');
    partsBtn.click();
    await flush();
    assert.equal(textOf(findById(page(), 'pparts-0-npm-installed')), '1 part');
    findById(page(), 'pfold-0-npm-installed-skills-local-tool')!.click();
    assert.ok(textOf(findById(page(), 'pfold-0-npm-installed-skills-local-tool-text-0')).includes('# Installed SKILL.md'));
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Marketplaces #pcell-* cells are directly toggleable buttons preserving list glyphs, mixed minus, stopPropagation, and quiet non-actionable cells; the key is in the Plugin (?) card and asks no read-only view to click', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      {
        name: 'kit', version: '1.0.0', description: 'Main kit.', folder: 'plugins/kit',
        components: { skills: 2, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
      {
        name: 'second-kit', version: '1.0.0', description: 'Second kit.', folder: 'plugins/second-kit',
        components: { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
      {
        name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true,
        components: { skills: 0, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      },
    ],
    states: {
      kit: {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/g', off: true },
        'codex-cli': { state: 'not-installed' },
      },
      'second-kit': {},
      'only-notes': {},
    },
    items: {
      kit: {
        onNames: {},
        lines: [
          { kind: 'skill', key: 's1', name: 's1', state: 'linked', on: true, except: ['opencode-cli'] },
          { kind: 'skill', key: 's2', name: 's2', state: 'linked', on: true, except: ['pi-cli', 'opencode-cli'] },
        ],
        on: { 'pi-cli': 1 },
        of: { 'pi-cli': 2, 'opencode-cli': 2 },
      },
    },
  };
  const base = {
    home: '/tmp/h', tools, clis: Object.fromEntries(tools.map(t => [t, true])),
    canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces: [entry],
  } as unknown as PluginsView;
  const seen: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'];
  const swEntry = { on: true, except: ['copilot-cli'] as HarnessId[] };
  const switched: MarketplaceView = {
    ...entry,
    switches: {
      kit: {
        entry: swEntry,
        tools: Object.fromEntries(tools.map(tool => [tool, owedTo(swEntry, tool, toolNow(base, entry, 'kit', tool, entry.plugins[0]!.components, false), seen)])),
      },
      'second-kit': {
        tools: Object.fromEntries(tools.map(tool => [tool, owedTo(undefined, tool, toolNow(base, entry, 'second-kit', tool, entry.plugins[1]!.components, false), seen)])),
      },
      'only-notes': {
        tools: Object.fromEntries(tools.map(tool => [tool, owedTo(undefined, tool, toolNow(base, entry, 'only-notes', tool, entry.plugins[2]!.components, false), seen)])),
      },
    },
  };
  const turns: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => {
    turns.push(args);
    return { done: [], before: null, back: [] };
  };
  api.plugins = async () => ({ ...base, marketplaces: [switched] });
  api.refresh = async () => state.home;
  try {
    const page = setup({ ...base, marketplaces: [switched] });

    // Actionable installed cell -> native checkbox button, checked, keeps exact id and data-state.
    const claudeCell = findById(page(), 'pcell-0-kit-claude-cli')!;
    assert.equal(claudeCell.tag, 'button');
    assert.equal(claudeCell.attrs.role, 'checkbox');
    assert.equal(claudeCell.attrs['aria-checked'], 'true');
    assert.equal(claudeCell.attrs['data-state'], 'installed');

    // Unchecked list glyphs MUST be preserved on interactive buttons: kept-off (unplug), missing (circle-alert), waits (clock).
    const copilotCell = findById(page(), 'pcell-0-kit-copilot-cli')!;
    const codexCell = findById(page(), 'pcell-0-kit-codex-cli')!;
    const openCodeCell = findById(page(), 'pcell-0-kit-opencode-cli')!;
    assert.equal(copilotCell.tag, 'button');
    assert.equal(copilotCell.attrs['data-state'], 'kept-off');
    assert.equal(copilotCell.attrs['aria-checked'], 'false');
    assert.ok(copilotCell.children.length > 0 && findNode(copilotCell, n => n.className.includes('icon')), 'kept-off preserves its icon glyph');
    assert.equal(codexCell.tag, 'button');
    assert.equal(codexCell.attrs['data-state'], 'missing');
    assert.ok(findNode(codexCell, n => n.className.includes('icon')), 'missing preserves its icon glyph');
    assert.equal(openCodeCell.tag, 'button');
    assert.equal(openCodeCell.attrs['data-state'], 'waits');
    assert.ok(findNode(openCodeCell, n => n.className.includes('icon')), 'waits preserves its icon glyph');

    // Mixed items cell (1 of 2 items on in Pi): aria-checked="mixed", clicking sends keep-out and stops propagation!
    const piCell = findById(page(), 'pcell-0-kit-pi-cli')!;
    assert.equal(piCell.tag, 'button');
    assert.equal(piCell.attrs['aria-checked'], 'mixed');
    assert.equal(piCell.attrs['data-state'], 'items');
    let stopped = false;
    piCell.onclick!({ stopPropagation() { stopped = true; } });
    await flush();
    assert.equal(stopped, true, 'clicking #pcell-* stops propagation');
    assert.equal(market.nav.plugin, undefined, 'clicking #pcell-* does not open plugin detail page');
    assert.deepEqual(turns[0]?.slice(0, 4), ['/markets/team', 'kit', 'keep-out', 'pi-cli'], 'mixed cell sends keep-out');

    // Uninstalled instructions-only row: switch disabled and tool cells quiet non-interactive marks with reason.
    const notesSwitch = findById(page(), 'pswitch-0-only-notes')!;
    assert.equal(notesSwitch.hasAttribute('disabled'), true);
    assert.match(notesSwitch.attrs.title ?? '', /No tool reads these files by itself/);
    const notesClaude = findById(page(), 'pcell-0-only-notes-claude-cli')!;
    assert.equal(notesClaude.tag, 'span', 'uninstalled instructions-only cell stays non-interactive quiet span');
    assert.equal(notesClaude.attrs['data-state'], 'cannot');
    assert.equal(textOf(notesClaude), '–');
    assert.match(notesClaude.attrs.title ?? '', /No tool reads these files by itself/);
    const notesPi = findById(page(), 'pcell-0-only-notes-pi-cli')!;
    assert.equal(notesPi.tag, 'span', 'cannot cell stays quiet non-interactive span');
    assert.equal(notesPi.attrs['data-state'], 'cannot');

    // The Plugin (?) card: the switch, the boxes, then the key; nothing of the key is left under the list.
    const switchCard = findById(page(), 'plugin-switch-info-card')!;
    assert.ok(textOf(switchCard).startsWith(['On: on in each tool it can go in, except tools you’ve kept it out of. Tools that take no plugins get its items.', 'Off: off where Central Knot can switch it; it stays installed where a tool allows.', 'Whole plugin (plugin tools): tick to install or turn on; untick to turn off.', 'Plugin items (item-only tools): tick to put items in; untick to take them out.'].join('\n')), textOf(switchCard));
    assert.doesNotMatch(textOf(switchCard), /Click a tool’s box for one tool|Open a row for one tool|striped:|dotted unplug|eligible tools/);
    const isKey = (el: FakeNode) => el.className.split(/\s+/).includes('plugin-legend'), keys = findAll(page(), isKey);
    assert.deepEqual([keys.length, findAll(switchCard, isKey).length], [1, 1], 'the key is drawn in the card alone');
    assert.match(textOf(keys[0]!), /click its box to add it/);
    // Where writes are stopped (a home that can't be written) no box can be clicked: the key says what the mark is, never to click.
    const roPage = setup({ ...base, canWrite: false, reason: 'Preview only', marketplaces: [switched] })(), roKey = findNode(roPage, isKey)!;
    assert.match(textOf(roKey), /Not in that tool, though on/);
    assert.doesNotMatch(textOf(roKey), /click its box/);
    // Its (?) is named for what it holds: the key of the plugin marks, not the tool columns alone.
    assert.equal(findById(roPage, 'plugin-columns-info')?.attrs['aria-label'], 'About plugin marks');
    setup({ ...base, marketplaces: [switched] });

    // Fast double-click on a working or waiting cell stops propagation and never opens the plugin detail page.
    let workingStopped = false;
    market.working = { source: '/markets/team', plugin: 'kit', tools: ['claude-cli'] };
    renderedRoot = pluginsPage() as unknown as FakeNode;
    const workingSpan = findById(page(), 'pcell-0-kit-claude-cli')!;
    assert.ok(workingSpan.className.includes('cell-working'), 'working cell rendered');
    workingSpan.onclick!({ stopPropagation() { workingStopped = true; } });
    assert.equal(workingStopped, true, 'working cell stops click propagation');
    assert.equal(market.nav.plugin, undefined, 'clicking working cell does not open detail');
    market.working = undefined;
    renderedRoot = pluginsPage() as unknown as FakeNode;

    // Waiting cell: queue a second plugin's cell click behind an unresolved first click so it renders as waiting.
    let resolveFirst!: (val: unknown) => void;
    let calls = 0;
    api.turnPlugin = () => (++calls === 1 ? new Promise(resolve => { resolveFirst = resolve; }) : Promise.resolve({ done: [], before: null, back: [] }));
    findById(page(), 'pcell-0-kit-claude-cli')!.onclick!({ stopPropagation() {} });
    findById(page(), 'pcell-0-second-kit-claude-cli')!.onclick!({ stopPropagation() {} });
    const waitingSpan = findById(page(), 'pcell-0-second-kit-claude-cli')!;
    assert.equal(waitingSpan.attrs['data-click'], 'waiting', 'waiting cell rendered');
    let waitingStopped = false;
    waitingSpan.onclick!({ stopPropagation() { waitingStopped = true; } });
    assert.equal(waitingStopped, true, 'waiting cell stops click propagation');
    assert.equal(market.nav.plugin, undefined, 'clicking waiting cell does not open detail');
    resolveFirst({ done: [], before: null, back: [] });
    await flush();
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin;
    delete api.plugins;
    delete api.refresh;
  }
});

test('Marketplaces Select mode places #plugins-select in tab controls, supports Shift-range, select-all, hidden ticks, Escape precedence, and scoping', async () => {
  const zero = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entryA: MarketplaceView = {
    source: '/markets/a', origins: ['central-knot'], name: 'a', kind: 'folder', sourceLabel: 'Folder: a',
    plugins: [
      { name: 'alpha', version: '1.0.0', description: 'Alpha.', category: 'dev', folder: 'plugins/alpha', components: zero },
      { name: 'beta', version: '1.0.0', description: 'Beta.', category: 'ops', folder: 'plugins/beta', components: zero },
      { name: 'gamma', version: '1.0.0', description: 'Gamma.', category: 'ops', folder: 'plugins/gamma', components: zero },
      { name: 'only-notes', version: '1.0.0', description: 'Notes.', category: 'ops', folder: 'plugins/only-notes', onlyInstructions: true, components: { ...zero, skills: 0 } },
    ],
    states: { alpha: { 'claude-cli': { state: 'installed', path: '/tmp/a' } }, beta: {}, gamma: {}, 'only-notes': {} },
  };
  const entryB: MarketplaceView = {
    source: '/markets/b', origins: ['central-knot'], name: 'b', kind: 'folder', sourceLabel: 'Folder: b',
    plugins: [{ name: 'other', version: '1.0.0', description: 'Other.', folder: 'plugins/other', components: zero }],
    states: { other: {} },
  };
  const view = makeView([entryA, entryB], ['claude-cli', 'copilot-cli']);
  // Mark alpha On in record so alpha can turn Off while beta & gamma can turn On.
  const aSw = view.marketplaces[0]!.switches!;
  aSw.alpha = {
    entry: { on: true, except: [] },
    tools: Object.fromEntries(view.tools.map(t => [t, owedTo({ on: true, except: [] }, t, toolNow(view, view.marketplaces[0]!, 'alpha', t, zero, false), view.tools)])),
  };
  api.pluginDetail = async () => emptyDetail({ skills: [{ name: 's1', description: 'One.', text: '# S1', path: 'skills/s1' }] });
  try {
    const page = setup(view);

    // #plugins-select is inside .market-tabs (wrapping tab controls), NOT inside .toolbar-title-only.
    const tabs = findNode(page(), el => el.className.split(/\s+/).includes('market-tabs'))!;
    const toolbar = findNode(page(), el => el.className.split(/\s+/).includes('plugins-toolbar'))!;
    assert.ok(findById(tabs, 'plugins-select'), '#plugins-select lives in .market-tabs');
    assert.equal(findById(toolbar, 'plugins-select'), undefined, '#plugins-select is NOT inside .toolbar-title-only');
    assert.equal(findById(page(), 'plugins-select-bar'), undefined);

    // Toggle Select on.
    findById(page(), 'plugins-select')!.click();
    const marketSection = findNode(page(), el => el.className.split(/\s+/).includes('market-page'))!;
    const selectBarNode = findById(marketSection, 'plugins-select-bar')!;
    assert.ok(selectBarNode, '#plugins-select-bar appears inside .market-page');
    const tabsIdx = marketSection.children.indexOf(findNode(marketSection, el => el.className.split(/\s+/).includes('market-tabs'))!);
    const barIdx = marketSection.children.indexOf(selectBarNode);
    assert.equal(barIdx, tabsIdx + 1, '#plugins-select-bar sits immediately below .market-tabs');
    assert.equal(textOf(findNode(selectBarNode, el => el.className.includes('select-count'))), '', 'selectedWords leaves 0 selected blank');
    const head = findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!;
    assert.ok(findById(head, 'plugins-tick-all'), '#plugins-tick-all sits in sticky header');
    const selNameHead = findNode(head, el => el.className.split(/\s+/).includes('ov-name'))!;
    assert.equal(selNameHead.attrs['data-info-block'], '', 'Select Plugin header marks its info block');
    // With a key to show (Not in that tool, though on), Select's (?) beside Plugin shows at every width, not only icons-only ones;
    // its card is the key, with Columns for icons-only widths, and no ticking words: Select's marks are read-only.
    assert.ok(findById(selNameHead, 'plugin-columns-info'), 'Select mode keeps (?) beside Plugin');
    assert.equal(findNode(selNameHead, el => el.className.split(/\s+/).includes('plugin-columns-only-icons')), undefined, 'not hidden while tool names show');
    const selCard = findById(selNameHead, 'plugin-columns-info-card')!;
    assert.match(textOf(findNode(selCard, el => el.className.includes('plugin-icons-only-note'))!), /Columns: Claude Code, Copilot CLI\./);
    assert.ok(findNode(selCard, el => el.className.includes('plugin-legend')), 'the key is in Select’s card');
    assert.doesNotMatch(textOf(selCard), /tick to/);
    assert.equal(findById(page(), 'plugins-select-on')!.hasAttribute('disabled'), true, 'Turn on disabled with 0 selected');
    assert.equal(findById(page(), 'plugins-select-off')!.hasAttribute('disabled'), true, 'Turn off disabled with 0 selected');
    const betaCell = findById(page(), 'pcell-0-beta-claude-cli')!;
    assert.equal(betaCell.tag, 'span', 'per-tool #pcell-* renders as quiet read-only span while selecting');
    assert.equal(betaCell.attrs.role, 'img');
    assert.ok(betaCell.className.split(/\s+/).includes('cell-plain'));
    assert.equal(findById(page(), 'ptick-0-only-notes'), undefined, 'ineligible instructions-only row omits Select checkbox');
    // Legend omits "click its box to add it" while Select mode disables tool boxes.
    const selectLegend = textOf(findNode(page(), el => el.className.includes('plugin-legend')));
    assert.match(selectLegend, /Not in that tool, though on/);
    assert.doesNotMatch(selectLegend, /click its box to add it/);

    // Click alpha, then Shift-click gamma -> selects alpha, beta, gamma (skipping ineligible only-notes).
    findById(page(), 'ptick-0-alpha')!.onclick!({ stopPropagation() {}, shiftKey: false });
    findById(page(), 'ptick-0-gamma')!.onclick!({ stopPropagation() {}, shiftKey: true });
    assert.equal(findById(page(), 'ptick-0-alpha')!.attrs['aria-checked'], 'true');
    assert.equal(findById(page(), 'ptick-0-beta')!.attrs['aria-checked'], 'true');
    assert.equal(findById(page(), 'ptick-0-gamma')!.attrs['aria-checked'], 'true');
    assert.equal(findById(page(), 'plugins-tick-all')!.attrs['aria-checked'], 'true');
    assert.match(textOf(findById(page(), 'plugins-select-bar')), /3 selected/);
    // alpha is already On, beta+gamma are Off -> Turn on takes 2 ("Turn on 2"), Turn off takes 1 ("Turn off 1").
    assert.equal(textOf(findById(page(), 'plugins-select-on')), 'Turn on 2');
    assert.equal(textOf(findById(page(), 'plugins-select-off')), 'Turn off 1');

    // Filter to category 'ops' (hides alpha, leaves beta & gamma visible): counts reflect visible rows, hidden tick returns when cleared!
    browse({ category: 'ops' });
    assert.match(textOf(findById(page(), 'plugins-select-bar')), /2 selected/);
    assert.equal(textOf(findById(page(), 'plugins-select-on')), 'Turn on');
    assert.equal(findById(page(), 'plugins-select-off')!.hasAttribute('disabled'), true, 'Turn off disabled when only Off rows are visible');
    browse({ category: undefined });
    assert.match(textOf(findById(page(), 'plugins-select-bar')), /3 selected/, 'hidden tick returned when filter cleared');

    // Select-all toggles all visible eligible off, then on.
    findById(page(), 'plugins-tick-all')!.click();
    assert.equal(findById(page(), 'plugins-tick-all')!.attrs['aria-checked'], 'false');
    assert.equal(findById(page(), 'plugins-select-on')!.hasAttribute('disabled'), true);
    findById(page(), 'plugins-tick-all')!.click();
    assert.equal(findById(page(), 'plugins-tick-all')!.attrs['aria-checked'], 'true');

    // Escape precedence: nonempty search field -> open part file -> open fold -> exit Select (focus back to #plugins-select).
    findById(page(), 'pparts-0-alpha')!.click();
    await flush();
    findById(page(), 'pfold-0-alpha-skills-s1')!.click();
    assert.ok(findById(page(), 'pfold-0-alpha-skills-s1-text-0'));

    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, target: { tag: 'input', type: 'search', value: 'al' }, preventDefault() {} });
    assert.ok(findById(page(), 'pfold-0-alpha-skills-s1-text-0'), 'nonempty search keeps Escape');
    assert.ok(findById(page(), 'plugins-select-bar'), 'Select stays open on nonempty search Escape');

    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(findById(page(), 'pfold-0-alpha-skills-s1-text-0'), undefined, 'first Escape closes part file');
    assert.ok(findById(page(), 'pparts-panel-0-alpha'), 'fold stays open');
    assert.ok(findById(page(), 'plugins-select-bar'), 'Select stays open while closing part file');

    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(findById(page(), 'pparts-panel-0-alpha'), undefined, 'second Escape closes fold');
    assert.ok(findById(page(), 'plugins-select-bar'), 'Select stays open while closing fold');

    dom.dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'third Escape exits Select mode');
    assert.ok(findById(page(), 'plugins-select')!.focused > 0, 'focus restored to #plugins-select');

    // Scoping: clears on About tab, marketplace switch, plugin detail navigation, visit change, and resetMarket.
    findById(page(), 'plugins-select')!.click();
    assert.ok(findById(page(), 'plugins-select-bar'));
    browse({ tab: 'about' });
    browse({ tab: 'plugins' });
    assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'About tab clears Select mode');

    findById(page(), 'plugins-select')!.click();
    browse({ source: '/markets/b' });
    assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'marketplace switch clears Select mode');

    findById(page(), 'plugins-select')!.click();
    browse({ plugin: 'other' });
    browse({ plugin: undefined });
    assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'opening plugin detail clears Select mode');

    findById(page(), 'plugins-select')!.click();
    state.visit += 1;
    renderedRoot = pluginsPage() as unknown as FakeNode;
    assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'visit change clears Select mode');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('A tool’s box clicked on the list: its result sits after the row’s parts in the strip under the description, which stays readable and clickable', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Main kit.', folder: 'plugins/kit',
      components: { skills: 2, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] } }],
    states: { kit: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } } },
  };
  const view = makeView([entry], tools);
  api.turnPlugin = async () => ({ done: [{ source: '/markets/team', marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', message: '2 skills are on in Pi.', runs: [], changed: true } }], before: null, back: [] });
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  try {
    const page = setup(view);
    findById(page(), 'pcell-0-kit-pi-cli')!.onclick!({ stopPropagation() {} });
    for (let tries = 0; tries < 50 && !/Items were put in Pi\./.test(textOf(findNode(page(), el => el.className.includes('plugin-click')))); tries++) await flush();
    const row = findNode(page(), el => el.attrs['data-plugin'] === 'kit')!;
    const meta = findNode(row, el => el.className.includes('plugin-row-meta'))!;
    const line = findNode(row, el => el.className.includes('plugin-row-line'))!;
    assert.match(textOf(findNode(meta, el => el.className.includes('plugin-click'))), /Items were put in Pi\./, 'the result, in the strip');
    assert.ok(findById(meta, 'pparts-0-kit'), 'beside the parts button');
    assert.deepEqual([textOf(findNode(line, el => el.className.includes('plugin-row-about'))), line.attrs.inert, line.attrs['aria-hidden'], findAll(row, el => el.className.includes('plugin-row-slot')).length],
      ['Main kit.', undefined, undefined, 0], 'the description stays, nothing hidden or inert');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin;
    delete api.plugins;
    delete api.refresh;
  }
});

test('Marketplace outdated cell renders check glyph while inline Update button carries warning refresh-cw icon and runs Update without opening row', async () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'issue-tracker', version: '2.0.0', description: 'Issues.', folder: 'plugins/issue-tracker' }],
    states: { 'issue-tracker': { 'claude-cli': { state: 'installed', version: '1.9.0', path: '/tmp/c' } } },
  };
  const view = makeView([entry], tools);
  const updated: unknown[][] = [];
  api.updatePlugin = async (...args: unknown[]) => {
    updated.push(args);
    return { reports: [{ tool: 'claude-cli', outcome: 'updated', version: '2.0.0', message: 'Updated.', runs: [], changed: true }] };
  };
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  try {
    const page = setup(view);
    const cell = findById(page(), 'pcell-0-issue-tracker-claude-cli')!;
    assert.equal(cell.attrs['data-state'], 'outdated');
    assert.equal(cell.attrs['aria-checked'], 'true');
    assert.ok(cell.className.split(/\s+/).includes('cell-synced'), 'outdated grid cell uses normal checked cell-synced look');
    assert.equal(cell.className.split(/\s+/).includes('cell-differs'), false, 'outdated grid cell does not use orange cell-differs');
    const cellSvg = findNode(cell, n => n.className.includes('icon')) as (FakeNode & { innerHTML?: string }) | undefined;
    assert.ok(cellSvg && !String(cellSvg.innerHTML ?? '').includes('M21 12a9'), 'outdated grid cell renders check glyph, not refresh-cw');

    const updateBtn = findById(page(), 'pupdate-0-issue-tracker')!;
    assert.ok(updateBtn.className.split(/\s+/).includes('plugin-row-update-btn'), 'marketplace row Update button carries warning icon class');
    const behind = findNode(page(), n => n.className.split(/\s+/).includes('plugin-row-update'))!;
    assert.equal(textOf(behind), 'Claude Code has\u00a01.9.0Update in Claude Code', 'the row’s update line: what is behind, then Update');
    assert.match(textOf(page()), /Whole-plugin updates can’t be undone/);
    const updSvg = findNode(updateBtn, n => n.className.includes('icon')) as (FakeNode & { innerHTML?: string }) | undefined;
    assert.ok(updSvg && String(updSvg.innerHTML ?? '').includes('refresh-cw') || String(updSvg?.innerHTML ?? '').includes('M3 12a9'), 'marketplace row Update button contains refresh-cw icon');
    let stopped = false;
    updateBtn.onclick!({ stopPropagation() { stopped = true; } });
    await flush();
    assert.equal(stopped, true, 'clicking Update button stops row navigation');
    assert.equal(market.nav.plugin, undefined, 'clicking Update does not open plugin page');
    assert.equal(updated.length, 1, 'clicking Update runs updatePlugin');

    // Detail item updateButton({ row: true }) without icon opt-in stays iconless.
    const { updateButton } = await import('../src/pluginparts.ts');
    const detailBtn = updateButton([{ source: '/markets/team', marketName: 'team', plugin: 'issue-tracker', tool: 'claude-cli', action: 'update' }], 'test-detail-upd', { row: true }) as unknown as FakeNode;
    assert.equal(findNode(detailBtn, n => n.className.includes('icon')), undefined, 'detail item row Update button keeps no icon');
  } finally {
    setRenderer(() => {});
    delete api.updatePlugin; delete api.plugins; delete api.refresh;
  }
});

test('Instructions-only rows render uniform cannot dashes across all 6 available tools, feed the isolated legend, and keep installed On / kept-off copies actionable on the grid', async () => {
  const allSix: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const notesOnly: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true },
      { name: 'installed-notes', version: '1.0.0', description: 'Installed notes.', folder: 'plugins/installed-notes', onlyInstructions: true },
    ],
    states: {
      'style-notes': {},
      'installed-notes': {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c1' },
        'copilot-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c2', off: true },
      },
    },
  };
  const turns: unknown[][] = [];
  api.turnPlugin = async (...args: unknown[]) => { turns.push(args); return { done: [], before: null, back: [] }; };
  api.plugins = async () => makeView([notesOnly], allSix);
  api.refresh = async () => state.home;
  try {
    // 1. All 6 tools with all native CLIs available -> uniform cannot dash across ALL 6 tools!
    const page6 = setup(makeView([notesOnly], allSix));
    for (const tool of allSix) {
      const cell = findById(page6(), `pcell-0-style-notes-${tool}`)!;
      assert.equal(cell.tag, 'span', `${tool} cell is quiet span`);
      assert.equal(cell.attrs['data-state'], 'cannot', `${tool} cell renders as cannot`);
      assert.equal(textOf(cell), '–', `${tool} cell renders cannot dash`);
      if (['claude-cli', 'copilot-cli', 'codex-cli'].includes(tool)) {
        assert.match(cell.attrs.title ?? '', /No tool reads these files by itself/, `${tool} tooltip carries instructions reason`);
      }
    }

    // 2. Installed On and kept-off copies on instructions-only plugin stay actionable on the grid, while uninstalled Codex is a cannot dash.
    const claudeOn = findById(page6(), 'pcell-0-installed-notes-claude-cli')!;
    const copilotKeptOff = findById(page6(), 'pcell-0-installed-notes-copilot-cli')!;
    const codexDash = findById(page6(), 'pcell-0-installed-notes-codex-cli')!;
    assert.equal(claudeOn.tag, 'button');
    assert.equal(claudeOn.attrs['aria-checked'], 'true');
    assert.equal(copilotKeptOff.tag, 'button', 'kept-off copy on instructions-only plugin stays actionable on marketplace grid');
    assert.equal(copilotKeptOff.attrs['data-state'], 'kept-off');
    assert.equal(copilotKeptOff.attrs['aria-checked'], 'false');
    assert.equal(codexDash.attrs['data-state'], 'cannot');
    copilotKeptOff.onclick!({ stopPropagation() {} });
    await flush();
    assert.deepEqual(turns.at(-1)?.slice(0, 4), ['/markets/team', 'installed-notes', 'let-in', 'copilot-cli']);

    // 3. Isolated legend check: native-only tools with ONLY one uninstalled instructions-only plugin still shows "Can’t go there" legend item!
    const isolated: MarketplaceView = {
      source: '/markets/iso', origins: ['central-knot'], name: 'iso', kind: 'folder', sourceLabel: 'Folder: iso',
      plugins: [{ name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true }],
      states: { 'style-notes': {} },
    };
    const pageIso = setup(makeView([isolated], ['claude-cli', 'copilot-cli', 'codex-cli']));
    const legendNode = findNode(pageIso(), el => el.className.includes('plugin-legend'));
    assert.ok(legendNode && textOf(legendNode).includes('Can’t go there'), 'isolated instructions-only marketplace still shows Can’t go there in legend');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Pre-open Parts count derives exact total from local parseCatalog (instructions, hooks, LSP, bin), stays bare when hooksUnread/empty/remote, and aligns tooltip', async () => {
  const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises');
  const { dirname, join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { parseCatalog } = await import('../src/plugins.ts');
  const { pluginDetail } = await import('../src/catalogdetail.ts');
  const root = await mkdtemp(join(tmpdir(), 'ck-parts-count-'));
  const put = async (rel: string, content: string) => { const full = join(root, rel); await mkdir(dirname(full), { recursive: true }); await writeFile(full, content); };
  try {
    await put('.claude-plugin/marketplace.json', JSON.stringify({
      name: 'local-team',
      plugins: [
        { name: 'audit-kit', source: './plugins/audit-kit', version: '1.0.0', description: 'Audit.' },
        { name: 'style-notes', source: './plugins/style-notes', version: '1.0.0', description: 'Style.' },
        { name: 'broken-hooks', source: './plugins/broken-hooks', version: '1.0.0', description: 'Broken.' },
        { name: 'partial-unread', source: './plugins/partial-unread', version: '1.0.0', description: 'Skill plus broken hooks.' },
        { name: 'truly-empty', source: './plugins/truly-empty', version: '1.0.0', description: 'Empty.' },
        { name: 'remote-kit', source: { source: 'github', repo: 'example/remote-kit' }, description: 'Remote.' },
      ],
    }));
    await put('plugins/audit-kit/skills/lint/SKILL.md', '---\nname: lint\ndescription: Lint.\n---\nLint\n');
    await put('plugins/audit-kit/hooks/hooks.json', JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo 1' }] }], PreToolUse: [{ hooks: [{ type: 'command', command: 'echo 2' }] }] } }));
    await put('plugins/audit-kit/.lsp.json', JSON.stringify({ lspServers: { ts: { command: 'ts-ls' } } }));
    await put('plugins/style-notes/CLAUDE.md', '# Style\n');
    await put('plugins/broken-hooks/hooks/hooks.json', '{not valid json');
    await put('plugins/partial-unread/skills/lint/SKILL.md', '---\nname: lint\ndescription: Lint.\n---\nLint\n');
    await put('plugins/partial-unread/hooks/hooks.json', '{not valid json');
    await mkdir(join(root, 'plugins/truly-empty'), { recursive: true });

    const catalog = await parseCatalog(root, root, 'folder');
    const byName = (name: string) => catalog.plugins.find(p => p.name === name)!;
    assert.equal(byName('audit-kit').partCount, 4, 'audit-kit counts 1 skill + 2 hooks + 1 LSP = 4');
    assert.equal(byName('audit-kit').partsIncomplete, undefined);
    assert.equal(byName('style-notes').partCount, 1, 'style-notes counts 1 instruction file');
    assert.equal(byName('broken-hooks').partCount, undefined, 'broken-hooks omits count when hooksUnread');
    assert.equal(byName('broken-hooks').partsIncomplete, true);
    assert.equal(byName('partial-unread').partCount, undefined, 'readable skill + unreadable hooks omits count');
    assert.equal(byName('partial-unread').partsIncomplete, true, 'readable skill + unreadable hooks marks partsIncomplete');
    assert.equal(byName('truly-empty').partCount, undefined, 'truly-empty omits zero count pre-open');
    assert.equal(byName('remote-kit').partCount, undefined, 'remote-kit omits count pre-open');

    const entry: MarketplaceView = {
      source: root, origins: ['central-knot'], name: catalog.name, kind: 'folder', sourceLabel: 'Folder: local-team',
      plugins: catalog.plugins.map(({ entry: _e, remote: _r, ...p }) => p),
      states: {},
    };
    const page = setup(makeView([entry], ['claude-cli']));
    assert.equal(textOf(findById(page(), 'pparts-0-audit-kit')), '4 parts');
    assert.equal(findById(page(), 'pparts-0-audit-kit')?.attrs.title, 'Show 4 parts');
    assert.equal(textOf(findById(page(), 'pparts-0-style-notes')), '1 part');
    assert.equal(findById(page(), 'pparts-0-style-notes')?.attrs.title, 'Show 1 part');
    assert.equal(textOf(findById(page(), 'pparts-0-broken-hooks')), 'Parts');
    assert.equal(textOf(findById(page(), 'pparts-0-partial-unread')), 'Parts', 'readable skill + unreadable hooks stays unnumbered Parts pre-open, never 1 part');
    assert.equal(textOf(findById(page(), 'pparts-0-remote-kit')), 'Parts');

    // Opening and closing the mixed partial-unread disclosure loads real detail (1 readable skill + hooksUnread) and keeps the label unnumbered "Parts".
    api.pluginDetail = async (_source: unknown, name: unknown) => pluginDetail(join(root, 'plugins', name as string), byName(name as string).entry ?? {}, root);
    findById(page(), 'pparts-0-partial-unread')!.click();
    for (let i = 0; i < 40 && market.details.get(`${root}\u0000partial-unread`)?.reading !== false; i++) await flush();
    const openBtn = findById(page(), 'pparts-0-partial-unread')!;
    assert.equal(openBtn.attrs['aria-expanded'], 'true');
    assert.equal(textOf(openBtn), 'Parts', 'readable skill + unreadable hooks stays unnumbered Parts while open after detail loads');
    assert.match(openBtn.attrs.title ?? '', /couldn’t be read/, 'partial-unread button tooltip notes unreadable hooks');
    assert.match(textOf(findById(page(), 'pparts-panel-0-partial-unread')), /lint/, 'expanded partial-unread row still shows its readable skill');
    assert.match(textOf(findById(page(), 'pparts-panel-0-partial-unread')), /Couldn’t read .*hooks\/hooks\.json/);
    openBtn.click();
    await flush();
    const closedBtn = findById(page(), 'pparts-0-partial-unread')!;
    assert.equal(closedBtn.attrs['aria-expanded'], 'false');
    assert.equal(findById(page(), 'pparts-panel-0-partial-unread'), undefined);
    assert.equal(textOf(closedBtn), 'Parts', 'readable skill + unreadable hooks stays unnumbered Parts after closing with detail cached');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
    await rm(root, { recursive: true, force: true });
  }
});

test('Plugins header refusal lead names exact failed tool(s) for a single plugin (report, pre-report stop, mixed success+failure) while keeping batch/unresolved/same-name fallbacks', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { turnPlugin } = await import('../src/pluginstate.ts');
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const entryA: MarketplaceView = {
    source: '/markets/a', origins: ['central-knot'], name: 'alpha', kind: 'folder', sourceLabel: 'Folder: alpha',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }, { name: 'other-kit', version: '1.0.0', description: 'Other.', folder: 'plugins/other-kit' }],
    states: { 'audit-kit': {}, 'other-kit': {} },
  };
  const entryB: MarketplaceView = {
    source: '/markets/b', origins: ['central-knot'], name: 'beta', kind: 'folder', sourceLabel: 'Folder: beta',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit B.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  const resultText = () => {
    const nodes = pluginsResult() as unknown as FakeNode[];
    const span = findNode({ tag: 'div', className: '', attrs: {}, children: nodes } as FakeNode, el => el.className.split(/\s+/).includes('toolbar-result-text'));
    return { text: span ? textOf(span) : '', title: span?.attrs.title ?? '' };
  };
  try {
    // 1. Single plugin failed report in Pi alongside success in Claude Code -> names Pi cleanly.
    setup(makeView([entryA], tools));
    market.lastRun = {
      done: [
        { source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
        { source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'failed', message: 'Clash in Pi.', runs: [] } },
      ],
      undo: false, home: '/tmp/h', place: 'plugins',
    };
    const r1 = resultText();
    assert.match(r1.text, /^audit-kit didn’t go through in Pi\. /);
    assert.match(r1.title, /^audit-kit didn’t go through in Pi\. /);

    // 2. Single plugin pre-report Pi refusal via queued turnPlugin -> names Pi cleanly both live and persisted!
    const viewA = makeView([entryA], tools);
    setup(viewA);
    api.turnPlugin = async () => ({ stopped: 'audit-kit already exists in Pi.', done: [] });
    api.plugins = async () => viewA;
    api.refresh = async () => state.home;
    turnPlugin(entryA, 'audit-kit', 'let-in', 'pi-cli', undefined, { kind: 'skill', key: 'lint', name: 'lint' });
    for (let i = 0; i < 40 && !market.lastRun?.stop; i++) await flush();
    const r2 = resultText();
    assert.equal(r2.text, 'audit-kit didn’t go through in Pi. ');
    assert.equal(r2.title, 'audit-kit didn’t go through in Pi. ');

    // 3. Unresolved stop with no tool provenance -> falls back to "1 of 1 didn’t go through in every tool: audit-kit."
    setup(viewA);
    market.lastRun = { done: [], undo: false, home: '/tmp/h', place: 'plugins', stop: { source: '/markets/a', plugin: 'audit-kit', ok: false, text: 'Home changed.', short: 'Home changed.' } };
    assert.equal(resultText().text, '1 of 1 didn’t go through in every tool: audit-kit. ');

    // 4. Unrelated same-name listings from two marketplaces in one run -> keeps batch "1 of 2" wording!
    setup(makeView([entryA, entryB], tools));
    market.lastRun = {
      done: [
        { source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
        { source: '/markets/b', marketName: 'beta', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'failed', message: 'Failed.', runs: [] } },
      ],
      undo: false, home: '/tmp/h', place: 'plugins',
    };
    assert.match(resultText().text, /^1 of 2 didn’t go through in every tool: audit-kit \(beta\)\. /);

    // 5. Inline Update & Undo stopped by guard(home, tools) for an unmanaged tool name that tool; home-wide stops stay generic and multi-plugin batches stay counted.
    const { applyPluginOps, undoLast } = await import('../src/pluginstate.ts');
    const { leftOutSentence } = await import('../src/words.ts');
    setup(viewA);
    api.plugins = async () => viewA;
    api.refresh = async () => state.home;
    api.updatePlugin = async () => ({ stopped: leftOutSentence('claude-cli'), reports: [] });
    await applyPluginOps([{ source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'update' }]);
    assert.equal(resultText().text, 'audit-kit didn’t go through in Claude Code. ');

    // Home-wide stop on single-plugin inline Update keeps generic wording.
    api.updatePlugin = async () => ({ stopped: 'Writing isn’t allowed in this home, so nothing was changed.', reports: [] });
    await applyPluginOps([{ source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'update' }]);
    assert.equal(resultText().text, '1 of 1 didn’t go through in every tool: audit-kit. ');

    // Multi-plugin batch Update stopped by unmanaged tool keeps counted batch wording.
    api.updatePlugin = async () => ({ stopped: leftOutSentence('claude-cli'), reports: [] });
    await applyPluginOps([
      { source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'update' },
      { source: '/markets/a', marketName: 'alpha', plugin: 'other-kit', tool: 'claude-cli', action: 'update' },
    ]);
    assert.equal(resultText().text, '2 of 2 didn’t go through in every tool: audit-kit and other-kit. ');

    // Single-turn Undo stopped by guard(home, ['claude-cli']) names Claude Code cleanly.
    setup(viewA);
    api.undoPluginTurn = async () => ({ stopped: leftOutSentence('claude-cli'), done: [] });
    market.lastRun = {
      done: [{ source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } }],
      undo: false, home: '/tmp/h', place: 'plugins',
      turn: { source: '/markets/a', plugin: 'audit-kit', before: null, back: [{ source: '/markets/a', marketName: 'alpha', plugin: 'audit-kit', tool: 'claude-cli', action: 'remove' }] },
    };
    undoLast();
    for (let i = 0; i < 40 && !market.lastRun?.undo; i++) await flush();
    assert.equal(resultText().text, 'Nothing was undone.');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh; delete api.updatePlugin; delete api.undoPluginTurn;
  }
});

test('Marketplace tool headers show Whole plugin / Plugin items group row with dynamic spans across mixed subsets and Select, omit groups in single-group views, and use uniform CSS tracks with full-height divider', () => {
  const allSix: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: { kit: {} },
  };
  const view = makeView([entry], allSix);
  const origCreate = document.createElement.bind(document);
  const propsByNode = new WeakMap<object, Record<string, string>>();
  (document as unknown as { createElement: (tag: string) => unknown }).createElement = (tag: string) => {
    const node = origCreate(tag) as unknown as FakeNode & { style: { setProperty: (k: string, v: string) => void } };
    const bag: Record<string, string> = {};
    propsByNode.set(node, bag);
    node.style = { setProperty(k: string, v: string) { bag[k] = v; } };
    return node;
  };
  const groupSummary = (root: FakeNode) => {
    const head = findNode(root, el => el.className.split(/\s+/).includes('ov-head'))!;
    const grpRow = findNode(head, el => el.className.split(/\s+/).includes('plugin-head-groups'));
    const groups = grpRow ? findAll(grpRow, el => el.className.split(/\s+/).includes('plugin-head-group')).map(el => ({
      text: textOf(el),
      colindex: el.attrs['aria-colindex'],
      colspan: el.attrs['aria-colspan'],
      gridColumn: propsByNode.get(el)?.['grid-column'],
      noInlineStyle: el.attrs.style === undefined,
      divider: el.className.split(/\s+/).includes('plugin-col-items-start'),
    })) : [];
    return { isWrap: head.className.split(/\s+/).includes('plugin-head-wrap'), hasGroupRow: !!grpRow, groups };
  };
  try {
    const page = setup(view);
    assert.deepEqual(groupSummary(page()), {
      isWrap: true,
      hasGroupRow: true,
      groups: [
        { text: 'Whole plugin', colindex: '3', colspan: '3', gridColumn: '3 / span 3', noInlineStyle: true, divider: false },
        { text: 'Plugin items', colindex: '6', colspan: '3', gridColumn: '6 / span 3', noInlineStyle: true, divider: true },
      ],
    }, '6-tool mixed marketplace wraps Whole plugin (3) + Plugin items (3) inside one .ov-head');
    const heads = findAll(page(), el => el.className.split(/\s+/).includes('ov-tool-head'));
    assert.equal(heads.length, 6);
    const summary = heads.map(head => {
      const spans = findAll(head, el => el.className.split(/\s+/).includes('plugin-tool-short'));
      return {
        title: head.attrs.title,
        label: head.attrs['aria-label'],
        desc: head.attrs['aria-description'],
        dataToolName: head.attrs['data-tool-name'],
        divider: head.className.split(/\s+/).includes('plugin-col-items-start'),
        tabindex: head.attrs.tabindex,
        spans: spans.map(s => ({ text: textOf(s), ariaHidden: s.attrs['aria-hidden'] })),
      };
    });
    assert.deepEqual(summary, [
      { title: 'Claude Code · Installs plugin', label: 'Claude Code', desc: 'Installs plugin', dataToolName: 'Claude Code · Installs plugin', divider: false, tabindex: '0', spans: [{ text: 'Claude', ariaHidden: 'true' }] },
      { title: 'Copilot CLI · Installs plugin', label: 'Copilot CLI', desc: 'Installs plugin', dataToolName: 'Copilot CLI · Installs plugin', divider: false, tabindex: '0', spans: [{ text: 'Copilot', ariaHidden: 'true' }] },
      { title: 'Codex · Installs plugin', label: 'Codex', desc: 'Installs plugin', dataToolName: 'Codex · Installs plugin', divider: false, tabindex: '0', spans: [{ text: 'Codex', ariaHidden: 'true' }] },
      { title: 'Pi · Puts items in', label: 'Pi', desc: 'Puts items in', dataToolName: 'Pi · Puts items in', divider: true, tabindex: '0', spans: [{ text: 'Pi', ariaHidden: 'true' }] },
      { title: 'OpenCode · Puts items in', label: 'OpenCode', desc: 'Puts items in', dataToolName: 'OpenCode · Puts items in', divider: false, tabindex: '0', spans: [{ text: 'OpenCode', ariaHidden: 'true' }] },
      { title: 'Antigravity · Puts items in', label: 'Antigravity', desc: 'Puts items in', dataToolName: 'Antigravity · Puts items in', divider: false, tabindex: '0', spans: [{ text: 'Antigravity', ariaHidden: 'true' }] },
    ]);
    // Only native tools or only item-only tools -> no group header row and no divider.
    const nativeOnly = setup(makeView([entry], ['claude-cli', 'codex-cli']));
    assert.deepEqual(groupSummary(nativeOnly()), { isWrap: false, hasGroupRow: false, groups: [] });
    assert.equal(findAll(nativeOnly(), el => el.className.split(/\s+/).includes('plugin-col-items-start')).length, 0, 'no divider when only native tools exist');
    const itemsOnly = setup(makeView([entry], ['pi-cli', 'opencode-cli']));
    assert.deepEqual(groupSummary(itemsOnly()), { isWrap: false, hasGroupRow: false, groups: [] });
    assert.equal(findAll(itemsOnly(), el => el.className.split(/\s+/).includes('plugin-col-items-start')).length, 0, 'no divider when only item-only tools exist');

    // Select mode preserves the exact same grouped two-row .ov-head with #plugins-tick-all.
    const page2 = setup(view);
    findById(page2(), 'plugins-select')!.click();
    assert.deepEqual(groupSummary(page2()), {
      isWrap: true,
      hasGroupRow: true,
      groups: [
        { text: 'Whole plugin', colindex: '3', colspan: '3', gridColumn: '3 / span 3', noInlineStyle: true, divider: false },
        { text: 'Plugin items', colindex: '6', colspan: '3', gridColumn: '6 / span 3', noInlineStyle: true, divider: true },
      ],
    });
    assert.ok(findById(findNode(page2(), el => el.className.split(/\s+/).includes('ov-head'))!, 'plugins-tick-all'));

    // Mixed subsets with a 1-column group (1 native + 2 item; 3 native + 1 item) span dynamically with exact aria-colindex.
    const subset1Native = setup(makeView([entry], ['claude-cli', 'pi-cli', 'antigravity-cli']));
    assert.deepEqual(groupSummary(subset1Native()), {
      isWrap: true,
      hasGroupRow: true,
      groups: [
        { text: 'Whole plugin', colindex: '3', colspan: '1', gridColumn: '3 / span 1', noInlineStyle: true, divider: false },
        { text: 'Plugin items', colindex: '4', colspan: '2', gridColumn: '4 / span 2', noInlineStyle: true, divider: true },
      ],
    });
    const subset1Item = setup(makeView([entry], ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli']));
    assert.deepEqual(groupSummary(subset1Item()), {
      isWrap: true,
      hasGroupRow: true,
      groups: [
        { text: 'Whole plugin', colindex: '3', colspan: '3', gridColumn: '3 / span 3', noInlineStyle: true, divider: false },
        { text: 'Plugin items', colindex: '6', colspan: '1', gridColumn: '6 / span 1', noInlineStyle: true, divider: true },
      ],
    });

    // Read-only (no switch can act): the Tool columns card names the columns, and no ticking words (no box can be ticked).
    const roPage = setup({ ...view, canWrite: false });
    assert.equal(textOf(findById(roPage(), 'plugin-columns-info-card')), 'Columns: Claude Code, Copilot CLI, Codex, Pi, OpenCode, Antigravity.');

    // Parts fold disclosure uses chevron-down (180deg when open) so it differs from the far-right > navigation glyph.
    const partsBtn = findById(roPage(), 'pparts-0-kit')!;
    const partsSvg = findNode(partsBtn, el => el.className.includes('plugin-parts-chevron')) as (FakeNode & { innerHTML?: string }) | undefined;
    assert.ok(partsSvg && String(partsSvg.innerHTML ?? '').includes('m6 9 6 6 6-6'), 'parts disclosure pill draws down chevron');

    // Compact CSS uses uniform equal --tool-width tracks (no --compact-tool-tracks), keeps short names unbroken until --icons-only hides them cleanly, stretches first-item divider with --control-line, and keeps height-auto .ov-head.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const compactBlock = css.match(/@container\s+style\(--compact-cols:\s*1\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    const iconsBlock = css.match(/@container\s+style\(--icons-only:\s*1\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.doesNotMatch(compactBlock, /--compact-tool-tracks/, 'obsolete heterogeneous --compact-tool-tracks removed');
    assert.match(compactBlock, /--tool-width:\s*clamp\(42px,/, 'compact mode uses uniform equal --tool-width tracks');
    assert.doesNotMatch(compactBlock, /white-space:\s*normal|overflow-wrap:\s*anywhere/, 'compact short labels never break inside a word');
    assert.match(iconsBlock, /\.plugin-table\s+\.plugin-tool-short\s*\{\s*display:\s*none;/, 'icons-only mode hides short labels when tracks are too narrow');
    assert.match(css, /\.plugin-table\s+\.ov-head\s*\{[^}]*height:\s*auto/, 'marketplace header wrapper uses height: auto');
    assert.match(css, /\.plugin-row-parts\[aria-expanded="true"\]\s*>\s*\.plugin-parts-chevron\s*\{\s*transform:\s*rotate\(180deg\);/, 'parts chevron flips 180deg');
    assert.match(css, /\.plugin-table\s+\.plugin-col-items-start\s*\{[^}]*align-self:\s*stretch/, 'first item cell stretches to full row height');
    assert.match(css, /\.plugin-table\s+\.plugin-col-items-start::before\s*\{[^}]*top:\s*0;[^}]*bottom:\s*0;[^}]*background:\s*var\(--control-line\);[^}]*pointer-events:\s*none/, 'full-height pointer-transparent --control-line divider');
  } finally {
    (document as unknown as { createElement: (tag: string) => unknown }).createElement = origCreate;
    setRenderer(() => {});
  }
});

test('Populated Suggested marketplaces fold inside open + Add marketplace (with Escape from panel/offer returning focus to + Add marketplace), empty page keeps offers visible, and short-height CSS keeps table head sticky', () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
    items: { 'audit-kit': { onNames: {}, lines: [], on: { 'pi-cli': 0 }, of: { 'pi-cli': 1 } } },
  };
  const view = makeView([entry], tools, [{ source: 'anthropics/claude-plugins-official', name: 'claude-plugins-official', tools: ['claude-cli'] }]);
  // Give audit-kit an On record with zero placements (Pi clash).
  const swEntry = { on: true, except: ['claude-cli'] as HarnessId[] };
  view.marketplaces[0]!.switches!['audit-kit'] = {
    entry: swEntry,
    tools: Object.fromEntries(tools.map(t => [t, owedTo(swEntry, t, toolNow(view, view.marketplaces[0]!, 'audit-kit', t, undefined, false), tools)])),
  };
  try {
    const page = setup(view);
    // Closed + Add marketplace: NO populated Suggested slot renders anywhere.
    assert.equal(findAll(page(), el => el.className.split(/\s+/).includes('market-suggested')).length, 0, 'populated Suggested hidden when + Add marketplace is closed');
    assert.equal(findAll(page(), el => el.className.split(/\s+/).includes('market-suggested-narrow')).length, 0, 'obsolete narrow slot removed');

    // Open + Add marketplace: single populated Suggested slot renders inside .market-add-open with standard IDs.
    findById(page(), 'open-add-marketplace')!.click();
    const addPanel = findNode(page(), el => el.className.split(/\s+/).includes('market-add-open'))!;
    assert.ok(addPanel, 'add panel opens');
    const slot = findNode(addPanel, el => el.className.split(/\s+/).includes('market-suggested-add'))!;
    assert.ok(slot, 'single populated Suggested slot renders inside open add panel');
    assert.equal(findAll(page(), el => el.className.split(/\s+/).includes('market-suggested')).length, 1, 'exactly one populated Suggested slot');
    const addOffer = findById(slot, 'suggested-add-anthropics-claude-plugins-official');
    const noOffer = findById(slot, 'suggested-no-anthropics-claude-plugins-official');
    assert.ok(addOffer && noOffer, 'offer keeps Add and decline IDs inside open add panel');
    assert.ok(findById(addPanel, 'close-add-marketplace'), 'Close button present in add panel');

    // Pressing Escape on the panel (e.g. from an offer button) closes the panel and restores focus to #open-add-marketplace.
    let prevented = false;
    (addPanel as unknown as { onkeydown?: (ev: Record<string, unknown>) => void }).onkeydown?.({
      key: 'Escape', defaultPrevented: false, target: noOffer,
      preventDefault() { prevented = true; }, stopPropagation() {},
    });
    assert.equal(prevented, true, 'Escape handled on add panel');
    assert.equal(market.addOpen, false, 'Escape closes add panel');
    assert.equal(findById(page(), 'open-add-marketplace')!.focused > 0, true, 'Escape returns focus to + Add marketplace');

    // Empty page keeps suggestions visible directly without clicking + Add marketplace.
    const emptyPage = setup(makeView([], tools, view.suggested));
    assert.ok(findNode(emptyPage(), el => el.className.split(/\s+/).includes('market-suggested-first')), 'empty page keeps offers visible');

    // On plugin detail, NEITHER suggestion slot renders even if addOpen was toggled.
    const detailPage = setup(view);
    market.addOpen = true;
    browse({ plugin: 'audit-kit' });
    assert.equal(findAll(detailPage(), el => el.className.split(/\s+/).includes('market-suggested')).length, 0, 'no suggestion slot on plugin detail');
    browse({ plugin: undefined });
    market.addOpen = false;

    // Row master switch on zero-placement Pi clash stays Off/unstriped.
    const rowSwitch = findById(detailPage(), 'pswitch-0-audit-kit')!;
    assert.equal(rowSwitch.attrs['aria-checked'], 'false');
    assert.equal(rowSwitch.className.includes('switch-partial'), false);

    // Off plugin unticked item-tool cell tooltip uses honest placement wording.
    const offView = makeView([{ ...entry, items: undefined }], tools);
    const offPage = setup(offView);
    const piCell = findById(offPage(), 'pcell-0-audit-kit-pi-cli')!;
    assert.match(piCell.attrs.title ?? '', /Click to put audit-kit’s items in Pi alone\. Undo takes them out again\./);

    // CSS drops obsolete slot-specific narrow/sidebar rules, keeps Close visible <880px, and keeps .ov-head sticky at max-height: 600px (measured .plugin-head-unstick lets it go only when room is short).
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /\.market-suggested-narrow/, 'obsolete .market-suggested-narrow CSS deleted');
    assert.doesNotMatch(css, /\.market-suggested-sidebar/, 'obsolete .market-suggested-sidebar CSS deleted');
    const narrowMedia = css.slice(css.indexOf('@container content (width < 880px)'));
    assert.doesNotMatch(narrowMedia.slice(0, 1500), /\.market-add-head\s*\{\s*display:\s*none;/, 'Close button no longer hidden below 880px');
    assert.doesNotMatch(css, /\.plugins-page\s+#add-marketplace:disabled/, 'disabled Add button styling is shared across pages via .market-add');
    assert.match(css, /\.market-add\s+#add-marketplace:disabled/, 'shared .market-add #add-marketplace:disabled rule exists');
    const marketNarrow = css.slice(css.indexOf('.market-layout { grid-template-columns'), css.indexOf('.market-layout { grid-template-columns') + 1500);
    assert.match(marketNarrow, /\.market-list\s*>\s*\.market-add\s*\{/, 'narrow horizontal .market-add rule is scoped to marketplace strip');
    assert.match(marketNarrow, /\.market-list\s*>\s*\.market-add\s+\.market-add-label\s*\{/, 'narrow hidden .market-add-label rule is scoped to marketplace strip');
    assert.doesNotMatch(css, /@media\s*\(max-height:\s*600px\)\s*\{[\s\S]*?\.plugins-page\s+\.plugin-table\s+\.ov-head\s*\{\s*position:\s*static;/, 'short-height media query keeps marketplace table head sticky');
  } finally {
    setRenderer(() => {});
  }
});

test('Honest blocked Pi clash Undo: genuine no-op offers no Undo, surviving prior Undo attributes to its own tool even on same plugin, and Library-prep clash labels Undo honestly while takeover/partial keep ordinary Undo', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { canUndo, closeRun, turnPlugin, undoLabel } = await import('../src/pluginstate.ts');
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  const view = makeView([entry], tools);
  let nextTurn!: () => Promise<Record<string, unknown>>;
  api.turnPlugin = async () => nextTurn();
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  try {
    setup(view);
    browse({ plugin: 'audit-kit' });

    // 1. Genuine no-op from clean result (held with back: [], no recorded) offers NO Undo.
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi.', runs: [] } }],
      before: null, back: [],
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 30 && !market.lastRun; i++) await flush();
    await flush();
    assert.equal(canUndo(), false, 'genuine no-op offers no Undo');
    assert.equal(findById(pluginsResult()[0] as unknown as FakeNode, 'plugins-undo'), undefined, 'no #plugins-undo button on genuine no-op');

    // 2. Reversible Claude Code click followed by genuine no-op on SAME plugin in Pi attributes surviving Undo to Claude Code, NOT Pi!
    closeRun();
    let call = 0;
    nextTurn = async () => (++call === 1
      ? {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
        before: null,
        back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'remove' }],
      }
      : {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi.', runs: [] } }],
        before: { on: true, except: ['pi-cli'] },
        back: [],
      });
    turnPlugin(entry, 'audit-kit', 'let-in', 'claude-cli');
    for (let i = 0; i < 30 && !canUndo(); i++) await flush();
    await flush();
    assert.equal(undoLabel(), 'Undo', 'first single click has plain Undo');
    // Now click Pi (same plugin, different tool) -> genuine no-op!
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && call < 2; i++) await flush();
    await flush(); await flush();
    assert.equal(canUndo(), true, 'earlier Claude Code Undo survives Pi no-op');
    assert.equal(undoLabel(), 'Undo audit-kit in Claude Code', 'surviving Undo attributes to Claude Code, not the newer Pi no-op on same plugin');

    // 3. Record-only change (back: [], recorded: true) after reversible click does NOT falsely keep earlier Undo.
    closeRun();
    call = 0;
    nextTurn = async () => (++call === 1
      ? {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
        before: null,
        back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'remove' }],
      }
      : {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi.', runs: [] } }],
        before: null,
        back: [],
        recorded: true,
      });
    turnPlugin(entry, 'audit-kit', 'let-in', 'claude-cli');
    for (let i = 0; i < 30 && !canUndo(); i++) await flush();
    await flush();
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && call < 2; i++) await flush();
    await flush(); await flush();
    assert.equal(canUndo(), false, 'record-only turn with empty back does not falsely carry over earlier Undo');

    // 4a. Blocked Pi clash with genuine reversible Library preparation (non-empty items-back.items, held Pi, zero tool writes).
    closeRun();
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi. audit-check: Pi has a skill of its own by that name.', runs: [] } }],
      before: null,
      back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli'], unplaced: true }], tools: ['pi-cli'] }],
      recorded: true,
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !canUndo(); i++) await flush();
    await flush();
    assert.equal(undoLabel(), 'Undo Library changes', 'Library-prep blocked Pi clash uses plain-English Undo label');
    const prepNodes = pluginsResult();
    const prepText = textOf(prepNodes[0] as unknown as FakeNode);
    assert.equal(prepNodes.length, 1, 'single-item-tool clash inlines the reason once with no duplicate problem band');
    assert.match(prepText, /audit-kit didn’t go into Pi:/, 'single-item-tool clash states the reason once on line 1');
    const prepUndo = findById(prepNodes[0] as unknown as FakeNode, 'plugins-undo')!;
    assert.equal(textOf(prepUndo), 'Undo');
    assert.equal(prepUndo.attrs['aria-label'], 'Undo Library changes');
    // Repeating a blocked Pi no-op click after Library save does NOT falsely repeat "Saved its items in the Library.", while Undo keeps reversing Click 1's Library changes.
    const firstDone = market.lastRun!.done;
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi.', runs: [] } }],
      before: { on: true, except: ['claude-cli'] }, back: [],
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && market.lastRun?.done === firstDone; i++) await flush();
    await flush();
    const undoTip = (node: FakeNode) => {
      const btn = findById(node, 'plugins-undo') as (FakeNode & { title?: string }) | undefined;
      return btn?.title ?? btn?.attrs.title ?? '';
    };
    const afterRepeatPi = pluginsResult()[0] as unknown as FakeNode;
    assert.doesNotMatch(textOf(afterRepeatPi), /is in the Library|are in the Library|Updated the plugin’s Library|Saved its items in the Library\./, 'repeated blocked Pi no-op does not falsely repeat Library update');
    assert.equal(undoLabel(), 'Undo Library changes for audit-kit', 'surviving Undo still labels Click 1 Library changes');
    assert.equal(undoTip(afterRepeatPi), 'Undo Library changes from this click.', 'surviving Library-save Undo names what it takes back');
    // A subsequent refused no-op in another tool also keeps the Library-save Undo label without claiming Library save.
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', changed: false, message: 'Failed in Claude.', runs: [] } }],
      before: null, back: [],
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'claude-cli');
    for (let i = 0; i < 40 && market.lastRun?.done[0]?.tool !== 'claude-cli'; i++) await flush();
    await flush();
    const afterOtherRefusal = textOf(pluginsResult()[0] as unknown as FakeNode);
    assert.doesNotMatch(afterOtherRefusal, /is in the Library|are in the Library|Updated the plugin’s Library|Saved its items in the Library\./, 'subsequent refusal in another tool does not claim Library update');
    assert.equal(undoLabel(), 'Undo Library changes for audit-kit', 'surviving Undo still names Undo Library changes for audit-kit');

    // 4b. OpenCode item placement (items-back, changed: true) followed by a blocked no-op Pi click on the SAME plugin keeps OpenCode attribution and NEVER claims Library save!
    closeRun();
    const ocView = makeView([entry], ['opencode-cli', 'pi-cli']);
    setup(ocView);
    browse({ plugin: 'audit-kit' });
    api.plugins = async () => ocView;
    call = 0;
    nextTurn = async () => (++call === 1
      ? {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'opencode-cli', action: 'install-items', report: { tool: 'opencode-cli', outcome: 'installed', changed: true, message: '1 skill is on in OpenCode.', runs: [] } }],
        before: null,
        back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'opencode-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['opencode-cli'], unplaced: true }], tools: ['opencode-cli'] }],
        recorded: true,
      }
      : {
        done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Nothing of audit-kit is on in Pi.', runs: [] } }],
        before: { on: true, except: ['pi-cli'] },
        back: [],
      });
    turnPlugin(entry, 'audit-kit', 'let-in', 'opencode-cli');
    for (let i = 0; i < 40 && !canUndo(); i++) await flush();
    await flush();
    assert.equal(undoLabel(), 'Undo', 'OpenCode item placement has ordinary Undo');
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && call < 2; i++) await flush();
    await flush(); await flush();
    const afterOcThenPi = pluginsResult()[0] as unknown as FakeNode;
    assert.doesNotMatch(textOf(afterOcThenPi), /is in the Library|are in the Library|Updated the plugin’s Library|Saved its items in the Library\./, 'OpenCode placement followed by blocked Pi no-op never says Library update');
    assert.equal(undoLabel(), 'Undo audit-kit in OpenCode', 'surviving Undo stays attributed to OpenCode, not Library changes');
    assert.ok(undoTip(afterOcThenPi).length > 0, 'surviving OpenCode Undo has non-empty tooltip');
    assert.doesNotMatch(undoTip(afterOcThenPi), /Tool files stay untouched/i, 'surviving OpenCode Undo tooltip never promises tool files stay untouched');
    api.plugins = async () => view;
    setup(view);
    browse({ plugin: 'audit-kit' });

    // 5. Partial placement (changed: true) keeps ordinary Undo, not Undo Library preparation.
    closeRun();
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: '1 of its 2 skills is on in Pi.', runs: [] } }],
      before: null,
      back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'other', on: false, except: ['pi-cli'], unplaced: true }], tools: ['pi-cli'] }],
      recorded: true,
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !canUndo(); i++) await flush();
    await flush();
    assert.equal(undoLabel(), 'Undo', 'partial placement with tool writes keeps ordinary Undo');
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Missing explicit target marketplace never falls back to list[0] across pending, failed, ready-absent and A-returned states, triggers zero pluginDetail reads for B, and preserves fullPlace', async () => {
  const { current } = await import('../src/pluginstate.ts');
  const { fullPlace } = await import('../src/places.ts');
  const { failPageData } = await import('../src/pagedata.ts');
  const tools: HarnessId[] = ['claude-cli'];
  const entryA: MarketplaceView = {
    source: '/markets/a', origins: ['central-knot'], name: 'team-tools', kind: 'folder', sourceLabel: 'Folder: a',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'From A.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  const entryB: MarketplaceView = {
    source: '/markets/b', origins: ['central-knot'], name: 'team-tools', kind: 'folder', sourceLabel: 'Folder: b',
    plugins: [{ name: 'audit-kit', version: '2.0.0', description: 'From B.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  const viewOnlyB = makeView([entryB], tools);
  const viewWithA = makeView([entryB, entryA], tools);
  const detailCalls: [string, string][] = [];
  api.pluginDetail = async (source: unknown, plugin: unknown) => {
    detailCalls.push([String(source), String(plugin)]);
    return emptyDetail();
  };
  let finishPlugins!: (v: PluginsView | null) => void;
  api.plugins = () => new Promise(resolve => { finishPlugins = resolve; });
  try {
    // 0. Uncached catalog (`market.view === undefined`) with an explicit target: pending keeps Reading marketplaces…, failed initial read shows named recovery + Back to marketplaces.
    const { resetPageData } = await import('../src/pagedata.ts');
    setup(viewOnlyB);
    resetPageData(market.read);
    assert.equal(market.view, undefined);
    browse({ source: '/markets/a', marketName: undefined, plugin: 'audit-kit', tab: 'plugins' });
    assert.match(textOf(pluginsPage() as unknown as FakeNode), /Reading marketplaces…/, 'uncached pending read keeps Reading marketplaces…');
    failPageData(market.read);
    const uncachedFailed = pluginsPage() as unknown as FakeNode;
    assert.match(textOf(uncachedFailed), /Marketplace couldn’t be found in the listings on hand/, 'uncached failed read shows named explicit-target recovery');
    assert.match(textOf(uncachedFailed), /\/markets\/a/, 'uncached failed read names explicit target');
    assert.ok(findById(uncachedFailed, 'market-missing-back'), 'uncached failed read offers Back to marketplaces');
    assert.equal(detailCalls.length, 0, 'zero pluginDetail calls on uncached failed read');

    // 1. Stale catalog with only B while targeting explicit source A: pending read shows Reading marketplaces…, zero pluginDetail(B) calls.
    const page = setup(viewOnlyB);
    browse({ source: '/markets/a', marketName: undefined, plugin: 'audit-kit', tab: 'plugins' });
    assert.equal(current(), undefined, 'current() blocks fallback to B when explicit target A is missing');
    assert.deepEqual(fullPlace(), { page: 'plugins', source: '/markets/a', marketName: undefined, marketTab: 'plugins', plugin: 'audit-kit' }, 'fullPlace preserves explicit source-only target');
    assert.equal(detailCalls.length, 0, 'zero pluginDetail calls for B on initial browse to missing A');

    const pendingRead = loadPlugins();
    assert.equal(market.read.state, 'reading');
    const pendingText = textOf(page());
    assert.match(pendingText, /Reading marketplaces…/, 'pending read keeps existing reading state');
    assert.doesNotMatch(pendingText, /From B\.|Marketplace no longer listed/);
    assert.equal(detailCalls.length, 0, 'zero pluginDetail calls for B during pending read');

    // 2. Ready read with A still absent: shows named "Marketplace no longer listed" with "Back to marketplaces", preserves target, zero reads for B.
    finishPlugins(viewOnlyB);
    await pendingRead;
    assert.equal(market.nav.source, '/markets/a', 'settleNav preserves explicit missing target source A');
    assert.equal(market.nav.plugin, 'audit-kit', 'settleNav preserves explicit missing target plugin');
    const missingText = textOf(page());
    assert.match(missingText, /Marketplace no longer listed/, 'ready-absent renders named missing marketplace state');
    assert.match(missingText, /\/markets\/a/, 'names missing marketplace target');
    assert.doesNotMatch(missingText, /From B\./, 'never renders B detail');
    const backBtn = findById(page(), 'market-missing-back');
    assert.ok(backBtn && textOf(backBtn).includes('Back to marketplaces'), 'renders Back to marketplaces action');
    assert.equal(detailCalls.length, 0, 'zero pluginDetail calls for B when ready with A absent');

    // 3. Failed read while A is absent: says couldn't be found in the listings on hand, still zero reads for B.
    failPageData(market.read);
    const failedText = textOf(pluginsPage() as unknown as FakeNode);
    assert.match(failedText, /couldn’t be found in the listings on hand/i, 'failed read explains listings on hand');
    assert.doesNotMatch(failedText, /From B\./);
    assert.equal(detailCalls.length, 0, 'zero pluginDetail calls for B on failed read');

    // 4. A returns on subsequent ready read -> resolves A (not B!) and reads A's detail.
    const returnRead = loadPlugins();
    finishPlugins(viewWithA);
    await returnRead;
    assert.equal(current()?.entry.source, '/markets/a', 'A returning resolves A with exact-source precedence over B');
    assert.match(textOf(page()), /From A\./, 'renders A plugin detail once A returns');
    assert.equal(detailCalls.some(([src]) => src === '/markets/b'), false, 'never issued pluginDetail for B');
    assert.equal(detailCalls.some(([src, name]) => src === '/markets/a' && name === 'audit-kit'), true, 'issued pluginDetail for A once returned');

    // 5. Back/Forward history (`places.ts` available()) preserves an explicit missing target A instead of rewriting to B.
    const { listenForTravel, recordDraw } = await import('../src/places.ts');
    const { showPage } = await import('../src/app.ts');
    let onNav: ((cmd: string) => void) | undefined;
    api.onNavigate = (fn: unknown) => { onNav = fn as (cmd: string) => void; };
    listenForTravel();
    browse({ source: '/markets/a', marketName: undefined, plugin: 'audit-kit', tab: 'plugins' });
    putPageData(market.read, viewOnlyB);
    recordDraw(new Map());
    await flush();
    showPage('history');
    recordDraw(new Map());
    await flush();
    assert.equal(state.page, 'history');
    onNav?.('browser-backward');
    await flush();
    assert.deepEqual([state.page, market.nav.source, market.nav.plugin], ['plugins', '/markets/a', 'audit-kit'], 'Back restores missing target A without falling back to B');
    assert.equal(current(), undefined);

    // 6. Clicking Back to marketplaces clears source, marketName, plugin, AND stale find/category filters so B's plugins show cleanly.
    browse({ source: '/markets/a', marketName: 'old-alias', plugin: 'audit-kit', tab: 'plugins', find: 'no-match-filter', category: 'security' });
    putPageData(market.read, viewOnlyB);
    const backBtn2 = findById(pluginsPage() as unknown as FakeNode, 'market-missing-back')!;
    backBtn2.click();
    assert.deepEqual(
      [market.nav.source, market.nav.marketName, market.nav.plugin, market.nav.find, market.nav.category],
      [undefined, undefined, undefined, '', undefined],
      'Back to marketplaces clears source, alias, plugin, find, and category filters',
    );
    assert.equal(current()?.entry.source, '/markets/b', 'ordinary list default returns to list[0]');
    assert.match(textOf(pluginsPage() as unknown as FakeNode), /From B\./, 'clearing stale filters lets marketplace B’s plugins render');
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail; delete api.plugins; delete api.onNavigate;
  }
});

test('Plugin marketplaces list: Plugin header with (?) omits Add prose, group headers carry hovers, legend keys striped switch, and Select hides checkboxes on ineligible rows only', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'kit', version: '1.0.0', description: 'Kit.', category: 'dev', folder: 'plugins/kit', components: skillComp },
      { name: 'plain', version: '1.0.0', description: 'Plain.', category: 'ops', folder: 'plugins/plain', components: skillComp },
      { name: 'add-only', version: '1.0.0', description: 'Add only.', category: 'ops', folder: 'plugins/add-only', components: skillComp },
      { name: 'only-notes', version: '1.0.0', description: 'Notes.', category: 'ops', folder: 'plugins/only-notes', onlyInstructions: true, components: { ...skillComp, skills: 0 } },
      { name: 'rec-notes', version: '1.0.0', description: 'Recorded notes.', category: 'ops', folder: 'plugins/rec-notes', onlyInstructions: true, components: { ...skillComp, skills: 0 } },
    ],
    states: {
      kit: { 'claude-cli': { state: 'installed', path: '/tmp/k' } },
      plain: {},
      'add-only': { 'claude-cli': { state: 'installed', path: '/tmp/a' } },
      'only-notes': {},
      'rec-notes': {},
    },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  const sw = view.marketplaces[0]!.switches!;
  // kit: on in Claude Code, kept out of Pi -> striped switch.
  sw.kit = {
    entry: { on: true, except: ['pi-cli'] },
    tools: {
      'claude-cli': owedTo({ on: true, except: ['pi-cli'] }, 'claude-cli', toolNow(view, view.marketplaces[0]!, 'kit', 'claude-cli', skillComp, false), view.tools),
      'pi-cli': owedTo({ on: true, except: ['pi-cli'] }, 'pi-cli', toolNow(view, view.marketplaces[0]!, 'kit', 'pi-cli', skillComp, false), view.tools),
    },
  };
  // rec-notes: instructions-only, yet on: true in record so record-only Off is still selectable in Select mode.
  sw['rec-notes'] = {
    entry: { on: true, except: [] },
    tools: {
      'claude-cli': owedTo({ on: true, except: [] }, 'claude-cli', toolNow(view, view.marketplaces[0]!, 'rec-notes', 'claude-cli', { ...skillComp, skills: 0 }, true), view.tools),
      'pi-cli': owedTo({ on: true, except: [] }, 'pi-cli', toolNow(view, view.marketplaces[0]!, 'rec-notes', 'pi-cli', { ...skillComp, skills: 0 }, true), view.tools),
    },
  };
  try {
    const page = setup(view);

    // Help card omits Add prose even when an Add row exists.
    const infoCard = textOf(findById(page(), 'plugin-switch-info-card'));
    assert.doesNotMatch(infoCard, /Add brings an installed plugin under this switch/);

    // First column is headed "Plugin" (not "Every tool"), keeping #plugin-switch-info.
    const head = findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!;
    assert.equal(findNode(head, el => el.className.includes('plugin-head-every')), undefined, 'no .plugin-head-every spanning header');
    const nameHead = findNode(head, el => el.className.split(/\s+/).includes('ov-name'))!;
    assert.match(textOf(nameHead), /^Plugin/);
    assert.ok(findById(nameHead, 'plugin-switch-info'), '#plugin-switch-info lives inside the Plugin header');

    // Whole plugin and Plugin items group headers carry hovers naming eligible items.
    const groups = findAll(head, el => el.className.split(/\s+/).includes('plugin-head-group'));
    const wholeGroup = groups.find(el => textOf(el) === 'Whole plugin')!;
    const itemsGroup = groups.find(el => textOf(el) === 'Plugin items')!;
    assert.equal(wholeGroup.attrs.title, 'Installs or turns the whole plugin on or off.');
    assert.equal(itemsGroup.attrs.title, 'Puts its skills, agents and MCP servers in or takes them out.');

    // The key, in the Plugin (?) card, draws the striped switch outside Select; it goes when filtered out or in Select.
    const legend1 = findNode(findById(page(), 'plugin-switch-info-card')!, el => el.className.includes('plugin-legend'))!;
    const swatch1 = findNode(legend1, el => el.className.includes('plugin-legend-switch'));
    assert.ok(swatch1, 'legend draws decorative striped switch swatch when a visible row has a striped switch');
    assert.equal(swatch1!.attrs['aria-hidden'], 'true');
    assert.equal(swatch1!.attrs['aria-checked'], undefined, 'decorative span carries no aria-checked');
    assert.match(textOf(legend1), /On in some tools/);

    // Filtering to category 'ops' hides kit (the only striped switch; add-only renders Add button, not striped switch).
    browse({ category: 'ops' });
    const legendOps = findNode(page(), el => el.className.includes('plugin-legend'));
    assert.equal(findNode(legendOps, el => el.className.includes('plugin-legend-switch')), undefined, 'striped switch omitted from legend when filtered out or only Add rows are partial');
    // The key names the marks of the rows on screen: filtered to 'dev', only-notes' Can’t go there is not among them.
    assert.match(textOf(findNode(page(), el => el.className.includes('plugin-legend'))!), /Can’t go there/);
    browse({ category: 'dev' });
    assert.doesNotMatch(textOf(findNode(page(), el => el.className.includes('plugin-legend')) ?? findById(page(), 'plugin-switch-info-card')!), /Can’t go there/);
    browse({ category: undefined });

    // Select hides checkbox on ineligible instructions-only row, preserves record-only Off checkbox, and hides striped switch legend item.
    findById(page(), 'plugins-select')!.click();
    assert.equal(findById(page(), 'ptick-0-only-notes'), undefined, 'ineligible instructions-only row renders no Select checkbox');
    const notesRow = findNode(page(), el => el.attrs['data-plugin'] === 'only-notes')!;
    const notesCell = findNode(notesRow, el => el.className.includes('plugin-row-switch'))!;
    assert.equal(notesCell.attrs.title, undefined, 'switch cell drops duplicate hover title now reason is visible on the row');
    assert.equal(textOf(findNode(notesRow, el => el.className.split(/\s+/).includes('plugin-row-cant-select'))), 'No tool reads these files by itself.');
    assert.ok(findById(page(), 'ptick-0-rec-notes'), 'record-only Off instructions-only row keeps its Select checkbox');
    assert.equal(findById(page(), 'ptick-0-rec-notes')!.hasAttribute('disabled'), false);
    const legendSel = findNode(findById(page(), 'plugin-columns-info-card')!, el => el.className.includes('plugin-legend'));
    assert.match(textOf(legendSel!), /Can’t go there/, 'Select’s (?) card carries the key');
    assert.equal(findNode(legendSel, el => el.className.includes('plugin-legend-switch')), undefined, 'striped switch omitted from legend in Select mode');
  } finally {
    setRenderer(() => {});
  }
});

test('Plugin Undo buttons visibly read "Undo" with accessible detail and visible partial-Undo context; plugin page results name the plugin without self-link', async () => {
  const { pluginsResult, runBand } = await import('../src/pluginspage.ts');
  const { closeRun, endListNews, turnPlugin } = await import('../src/pluginstate.ts');
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'kit', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit', components: skillComp },
      { name: 'other', version: '1.0.0', description: 'Other.', folder: 'plugins/other', components: skillComp },
    ],
    states: { kit: { 'claude-cli': { state: 'installed', path: '/tmp/k' } }, other: { 'claude-cli': { state: 'installed', path: '/tmp/o' } } },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  api.turnPlugin = async (_src: unknown, name: unknown, _what: unknown, tool: unknown) => ({
    done: [{ source: '/markets/team', marketName: 'team', plugin: String(name), tool: (tool ?? 'claude-cli') as HarnessId, action: 'remove', report: { tool: (tool ?? 'claude-cli') as HarnessId, outcome: 'plugin-off', changed: true, message: 'Turned off.', runs: [] } }],
    before: null,
    back: [{ source: '/markets/team', marketName: 'team', plugin: String(name), tool: (tool ?? 'claude-cli') as HarnessId, action: 'install' }],
  });
  try {
    setup(view);
    browse({ plugin: 'kit' });
    // 1. Plugin page result: names kit ("kit: turned off in Claude Code.") and renders no self-link button.
    turnPlugin(entry, 'kit', 'keep-out', 'claude-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const res1 = pluginsResult()[0] as unknown as FakeNode;
    assert.match(textOf(findNode(res1, el => el.className.includes('toolbar-result-text'))), /^kit: turned off in Claude Code\.$/);
    assert.equal(findById(res1, 'result-plugin-0'), undefined, 'no self-link button on kit’s own page');
    // Multi-click run (second click joins the run): visible text still "Undo", aria-label names kit in Claude Code.
    const firstDone = market.lastRun!.done;
    turnPlugin(entry, 'other', 'keep-out', 'claude-cli');
    turnPlugin(entry, 'kit', 'keep-out', 'claude-cli');
    for (let i = 0; i < 60 && (market.lastRun?.done === firstDone || market.clicks.some(c => c.state !== 'ended')); i++) await flush();
    const res1b = pluginsResult()[0] as unknown as FakeNode;
    const undo1 = findById(res1b, 'plugins-undo')!;
    assert.equal(textOf(undo1), 'Undo', 'visible button label stays Undo even for multi-click named turn');
    assert.equal(undo1.attrs['aria-label'], 'Undo kit in Claude Code', 'accessible name preserves specific reversal');
    assert.ok((undo1.attrs['aria-description'] ?? '').length > 0, 'aria-description mirrors tooltip');

    // 2. Partial Undo with both a succeeded step and a surviving step: visible text says "Not everything was undone.", button says "Undo the rest".
    market.lastRun = {
      home: '/tmp/h',
      place: 'plugins',
      undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'kit', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', report: { tool: 'pi-cli', outcome: 'failed', changed: false, message: 'Blocked.', runs: [] } },
      ],
      rest: [{ source: '/markets/team', marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }],
    };
    const res2 = pluginsResult()[0] as unknown as FakeNode;
    assert.match(textOf(findNode(res2, el => el.className.includes('toolbar-result-text'))), /Not everything was undone\./, 'visible partial-Undo context stays in toolbar result');
    const undo2 = findById(res2, 'plugins-undo')!;
    assert.equal(textOf(undo2), 'Undo the rest', 'partial Undo button visibly reads Undo the rest');
    assert.equal(undo2.attrs['aria-label'], undefined, 'no redundant aria-label when visible text is already Undo the rest');

    // 3. runBand() also keeps visible "Not everything was undone." and "Undo the rest" button label.
    const band = runBand() as unknown as FakeNode;
    assert.match(textOf(findNode(band, el => el.className.includes('band-text'))), /Not everything was undone\./, 'runBand keeps visible partial-Undo context');
    const bandUndo = findById(band, 'plugins-undo')!;
    assert.equal(textOf(bandUndo), 'Undo the rest');
    assert.equal(bandUndo.attrs['aria-label'], undefined);

    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Partial Undo visibly reads "Undo the rest", held reversals still state "Not everything was undone.", and empty/all-failed Undos say "Nothing was undone."', async () => {
  const { pluginsResult, runBand } = await import('../src/pluginspage.ts');
  const { closeRun } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'incident-response-and-release-triage', version: '1.0.0', description: 'Kit.', folder: 'plugins/kit' }],
    states: {},
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  try {
    setup(view);
    // 1. Retryable partial Undo: button visibly reads "Undo the rest" and text includes "Not everything was undone."
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'pi-cli', action: 'items-back', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: 'Back.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'plugin-on', report: { tool: 'claude-cli', outcome: 'failed', changed: false, message: 'Refused.', runs: [] } },
      ],
      rest: [{ source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'plugin-on' }],
    };
    const res1 = pluginsResult()[0] as unknown as FakeNode;
    assert.equal(textOf(findById(res1, 'plugins-undo')), 'Undo the rest');
    assert.match(textOf(findNode(res1, el => el.className.includes('toolbar-result-text'))), /Not everything was undone\./);
    const band1 = runBand() as unknown as FakeNode;
    assert.equal(textOf(findById(band1, 'plugins-undo')), 'Undo the rest');
    assert.match(textOf(findNode(band1, el => el.className.includes('band-text'))), /Not everything was undone\./);

    // 2. Partial Undo where the leftover reversal was held (settled by notUndone, so no retry button): still says "Not everything was undone."
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'remove', report: { tool: 'claude-cli', outcome: 'uninstalled', changed: true, message: 'Removed.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'pi-cli', action: 'items-back', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'notes: changed in Pi since it was put there, so it stays there, yours now.', runs: [] } },
      ],
      rest: [],
    };
    const res2 = pluginsResult()[0] as unknown as FakeNode;
    assert.equal(findById(res2, 'plugins-undo'), undefined, 'held reversal offers no retry button');
    assert.match(textOf(findNode(res2, el => el.className.includes('toolbar-result-text'))), /Not everything was undone\./);
    const band2 = runBand() as unknown as FakeNode;
    assert.equal(findById(band2, 'plugins-undo'), undefined);
    assert.match(textOf(findNode(band2, el => el.className.includes('band-text'))), /Not everything was undone\./);

    // 3. Total-failure Undo (nothing succeeded): says "Nothing was undone." both with retry button and when held.
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'failed', changed: false, message: 'Refused.', runs: [] } },
      ],
      rest: [{ source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'install' }],
    };
    const res3 = pluginsResult()[0] as unknown as FakeNode;
    assert.match(textOf(findNode(res3, el => el.className.includes('toolbar-result-text'))), /Nothing was undone\./);
    assert.doesNotMatch(textOf(findNode(res3, el => el.className.includes('toolbar-result-text'))), /Not everything was undone\./);
    assert.equal(textOf(findById(res3, 'plugins-undo')), 'Undo the rest');
    const band3 = runBand() as unknown as FakeNode;
    assert.match(textOf(findNode(band3, el => el.className.includes('band-text'))), /Nothing was undone\./);

    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'pi-cli', action: 'items-back', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'notes: changed in Pi since it was put there, so it stays there, yours now.', runs: [] } },
      ],
      rest: [],
    };
    const res4 = pluginsResult()[0] as unknown as FakeNode;
    assert.match(textOf(findNode(res4, el => el.className.includes('toolbar-result-text'))), /Nothing was undone\./);
    assert.equal(findById(res4, 'plugins-undo'), undefined);

    // 4. Empty-done retryable Undo fallback also says "Nothing was undone."
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true, done: [],
      rest: [{ source: '/markets/team', marketName: 'team', plugin: 'incident-response-and-release-triage', tool: 'claude-cli', action: 'install' }],
    };
    const res5 = pluginsResult()[0] as unknown as FakeNode;
    assert.equal(textOf(findNode(res5, el => el.className.includes('toolbar-result-text'))), 'Nothing was undone.');
    closeRun();
  } finally {
    setRenderer(() => {});
  }
});

test('Single-item-tool clash says the reason once in the header band without duplicating a problem line, Select unselectable rows are non-action focusable targets with reason, and Plugin items hover names skills, agents and MCP servers', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { closeRun, endListNews, turnPlugin } = await import('../src/pluginstate.ts');
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit', components: skillComp },
      { name: 'style-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/style-notes', onlyInstructions: true },
    ],
    states: { 'audit-kit': {}, 'style-notes': {} },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  api.turnPlugin = async () => ({
    done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own audit-check.', runs: [] } }],
    before: null,
    back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli'], unplaced: true }], tools: ['pi-cli'] }],
    recorded: true,
  });
  try {
    const page = setup(view);
    // Plugin items hover names skills, agents and MCP servers.
    const groups = findAll(page(), el => el.className.split(/\s+/).includes('plugin-head-group'));
    assert.equal(groups.find(el => textOf(el) === 'Plugin items')?.attrs.title, 'Puts its skills, agents and MCP servers in or takes them out.');

    // Select mode: unselectable style-notes row name is not a button, has no click action, is keyboard-focusable, and carries reason as accessible description without repeating a hover title.
    findById(page(), 'plugins-select')!.click();
    const notesRow = findNode(page(), el => el.attrs['data-plugin'] === 'style-notes')!;
    const notesName = findById(notesRow, 'popen-0-style-notes')!;
    assert.notEqual(notesName.tag, 'button', 'unselectable row name is not an action button');
    assert.equal(notesName.onclick, undefined, 'unselectable row name has no click handler');
    assert.equal(notesRow.onclick, undefined, 'unselectable row has no row click handler');
    assert.equal(notesName.attrs.tabindex, '0', 'keyboard focus can land on the unselectable row name');
    assert.equal(notesName.attrs['aria-description'], 'No tool reads these files by itself.');
    assert.equal(notesName.attrs.title, undefined, 'name span drops duplicate hover title now reason is visible');
    findById(page(), 'plugins-select-done')!.click();

    // Single-item-tool clash band: said once on line 1, no duplicate .plugin-problems band below.
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const bands = pluginsResult();
    assert.equal(bands.length, 1, 'no duplicate .plugin-problems band below line 1');
    assert.equal(textOf(findNode(bands[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))), 'audit-kit didn’t go into Pi: Pi has its own audit-check. audit-kit’s audit-check is in the Library.');
    assert.equal(textOf(findById(bands[0] as unknown as FakeNode, 'plugins-undo')), 'Undo');
    assert.equal(findById(bands[0] as unknown as FakeNode, 'plugins-undo')?.attrs['aria-label'], 'Undo Library changes');
    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Last-list item 1: single-tool Undo with held + changed: true says Not everything was undone, while unchanged held says Nothing was undone', async () => {
  const { pluginsResult, runBand } = await import('../src/pluginspage.ts');
  const { closeRun } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  try {
    setup(makeView([entry], ['claude-cli', 'pi-cli']));
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [{
        source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back',
        report: { tool: 'pi-cli', outcome: 'held', changed: true, message: 'review: changed in Pi since it was put there, so it stays there, yours now.', runs: [] },
      }],
      rest: [],
    };
    const heldPartial = pluginsResult();
    assert.equal(textOf(findNode(heldPartial[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))), 'Not everything was undone.');
    assert.equal(findById(heldPartial[0] as unknown as FakeNode, 'plugins-undo'), undefined);
    assert.match(textOf(heldPartial[1] as unknown as FakeNode), /review: changed in Pi since it was put there/);
    assert.match(textOf(runBand() as unknown as FakeNode), /^Not everything was undone\./);

    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [{
        source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back',
        report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'notes: changed in Pi since it was put there, so it stays there, yours now.', runs: [] },
      }],
      rest: [],
    };
    const heldNone = pluginsResult();
    assert.equal(textOf(findNode(heldNone[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))), 'Nothing was undone.');
    closeRun();
  } finally { setRenderer(() => {}); }
});

test('Last-list item 2: clash band says the Library was updated for the item beside Undo, and failed removal uses the removal verb', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { closeRun, endListNews, turnPlugin } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  api.turnPlugin = async () => ({
    done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own audit-check.', runs: [] } }],
    before: null,
    back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli'], unplaced: true }], tools: ['pi-cli'] }],
    recorded: true,
  });
  try {
    setup(view);
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const clashBands = pluginsResult();
    assert.equal(clashBands.length, 1);
    assert.equal(textOf(findNode(clashBands[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))),
      'audit-kit didn’t go into Pi: Pi has its own audit-check. audit-kit’s audit-check is in the Library.');
    assert.equal(textOf(findById(clashBands[0] as unknown as FakeNode, 'plugins-undo')), 'Undo');

    closeRun();
    endListNews();
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: false,
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'remove-items', report: { tool: 'pi-cli', outcome: 'failed', changed: false, message: 'Couldn’t remove audit-check.', runs: [] } }],
    };
    const remBands = pluginsResult();
    assert.equal(remBands.length, 1);
    const remText = textOf(findNode(remBands[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text')));
    assert.doesNotMatch(remText, /didn’t go into/);
    assert.equal(remText, 'Couldn’t take audit-kit’s items out of Pi: Couldn’t remove audit-check.');
    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Last-list items 5, 6 and 7: partial Undo drops repeated lead sentence, tool head hover says Puts items in, and CSS separates compact columns from icons-only', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { closeRun } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
  };
  try {
    const page = setup(makeView([entry], ['claude-cli', 'pi-cli', 'opencode-cli']));
    market.lastRun = {
      home: '/tmp/h', place: 'plugins', undo: true,
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: 'Back.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'plugin-on', report: { tool: 'claude-cli', outcome: 'failed', changed: false, message: 'Still off in Claude Code. Refused.', runs: [] } },
      ],
      rest: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'claude-cli', action: 'plugin-on' }],
    };
    const partBands = pluginsResult();
    assert.equal(partBands.length, 2);
    const partText = textOf(findNode(partBands[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text')));
    assert.doesNotMatch(partText, /didn’t go through/);
    assert.equal(partText, 'Undone: audit-kit’s items are back in Pi. Not everything was undone.');
    assert.equal(textOf(findById(partBands[0] as unknown as FakeNode, 'plugins-undo')), 'Undo the rest');
    assert.match(textOf(partBands[1] as unknown as FakeNode), /Claude Code: Still off in Claude Code\./);

    const heads = findAll(page(), el => el.className.split(/\s+/).includes('ov-tool-head'));
    const piHead = heads.find(el => el.attrs['aria-label'] === 'Pi')!;
    assert.equal(piHead.attrs.title, 'Pi · Puts items in');
    assert.equal(piHead.attrs['aria-description'], 'Puts items in');

    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const compactCols = css.match(/@container\s+style\(--compact-cols:\s*1\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    const iconsOnly = css.match(/@container\s+style\(--icons-only:\s*1\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.ok(compactCols.length > 0, 'separate --compact-cols: 1 block narrows tracks without breaking words');
    assert.doesNotMatch(compactCols, /white-space:\s*normal|overflow-wrap:\s*anywhere|plugin-icons-only-note/);
    assert.match(iconsOnly, /\.plugin-table\s+\.plugin-tool-short\s*\{\s*display:\s*none;/, '--icons-only hides short labels cleanly');
    assert.match(iconsOnly, /\.plugin-icons-only-note\s*\{\s*display:\s*inline;/, 'Columns: … shows only when heads are icons-only');
    closeRun();
  } finally { setRenderer(() => {}); }
});

test('Plugin marketplaces left switch column shows All / All tools without a duplicate hover in writable and read-only headers', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp }],
    states: { alpha: {} },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  try {
    const page = setup(view);
    const head = findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!;
    const allCell = findNode(head, el => el.className.split(/\s+/).includes('ov-managed'))!;
    assert.ok(allCell.className.split(/\s+/).includes('plugin-head-all'), 'column 1 carries .plugin-head-all');
    assert.equal(textOf(allCell), 'All', 'column 1 renders plain All at every width');
    assert.equal(findNode(allCell, el => el.className.split(/\s+/).includes('plugin-head-all-rest')), undefined, 'no hidden tools suffix span');
    assert.equal(allCell.attrs['aria-label'], 'All tools', 'writable column 1 accessible name is All tools');
    assert.equal(allCell.attrs['aria-describedby'], 'plugin-switch-info-card', 'points to existing Plugin help card');
    assert.equal(allCell.attrs.title, undefined, 'no duplicate hover on column 1');
    const cardText = textOf(findById(page(), 'plugin-switch-info-card'));
    assert.ok(cardText.startsWith('On: on in each tool it can go in, except tools you’ve kept it out of. Tools that take no plugins get its items.\nOff: off where Central Knot can switch it; it stays installed where a tool allows.'), 'card says where On reaches (a tool kept out stays out) and how Off leaves it');
    assert.doesNotMatch(cardText, /every tool/i, 'card no longer mixes Every tool with All tools');

    const roPage = setup({ ...view, canWrite: false });
    const roHead = findNode(roPage(), el => el.className.split(/\s+/).includes('ov-head'))!;
    const roAll = findNode(roHead, el => el.className.split(/\s+/).includes('ov-managed'))!;
    assert.ok(roAll.className.split(/\s+/).includes('plugin-head-all'), 'read-only column 1 carries .plugin-head-all');
    assert.equal(textOf(roAll), 'All');
    assert.equal(roAll.attrs['aria-label'], 'On or off');
    assert.equal(roAll.attrs.title, undefined);
    assert.equal(findNode(roPage(), el => el.className.split(/\s+/).includes('plugin-row-cant-select')), undefined, 'read-only home does not stamp preview reason onto every row');
  } finally { setRenderer(() => {}); }
});

test('Plugin marketplaces shows unselectable reasons outside and inside Select, drops navigation chevrons only while selecting, and keeps meta when reason is alone', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'alpha', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp },
      { name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true },
      { name: 'empty-notes', version: '1.0.0', description: 'Confirmed empty.', folder: 'plugins/empty-notes', onlyInstructions: true },
    ],
    states: { alpha: {}, 'only-notes': {}, 'empty-notes': {} },
  };
  try {
    const page = setup(makeView([entry], ['claude-cli', 'pi-cli']));
    market.details.set(`${entry.source}\0empty-notes`, { reading: false, value: emptyDetail({ onlyInstructions: true }) });
    const rowsBefore = findAll(page(), el => el.className.split(/\s+/).includes('plugin-row'));
    assert.ok(rowsBefore.every(row => findAll(findNode(row, el => el.className.split(/\s+/).includes('plugin-row-go'))!, el => el.tag === 'svg').length === 1),
      'outside Select, every row shows its navigation chevron');
    // Outside Select: design/style notes show their reason visibly too, while normal selectable rows show none.
    const alphaBefore = findNode(page(), el => el.attrs['data-plugin'] === 'alpha')!;
    assert.equal(findNode(alphaBefore, el => el.className.split(/\s+/).includes('plugin-row-cant-select')), undefined, 'selectable row shows no cant-select reason');
    const notesBefore = findNode(page(), el => el.attrs['data-plugin'] === 'only-notes')!;
    assert.equal(textOf(findNode(notesBefore, el => el.className.split(/\s+/).includes('plugin-row-cant-select'))), 'No tool reads these files by itself.');
    const emptyBefore = findNode(page(), el => el.attrs['data-plugin'] === 'empty-notes')!;
    assert.equal(textOf(findNode(emptyBefore, el => el.className.split(/\s+/).includes('plugin-row-cant-select'))), 'No tool reads these files by itself.');

    findById(page(), 'plugins-select')!.click();
    const rowsSel = findAll(page(), el => el.className.split(/\s+/).includes('plugin-row'));
    assert.ok(rowsSel.every(row => {
      const go = findNode(row, el => el.className.split(/\s+/).includes('plugin-row-go'));
      return !!go && findAll(go, el => el.tag === 'svg').length === 0;
    }), 'row navigation chevron omitted on every row while selecting, keeping empty .plugin-row-go cell');

    const notesRow = findNode(page(), el => el.attrs['data-plugin'] === 'only-notes')!;
    const notesMeta = findNode(notesRow, el => el.className.split(/\s+/).includes('plugin-row-meta'))!;
    assert.ok(findById(notesMeta, 'pparts-0-only-notes'), 'enabled parts button stays beside unselectable reason');
    assert.equal(textOf(findNode(notesMeta, el => el.className.split(/\s+/).includes('plugin-row-cant-select'))), 'No tool reads these files by itself.');

    const emptyRow = findNode(page(), el => el.attrs['data-plugin'] === 'empty-notes')!;
    assert.equal(findById(emptyRow, 'pparts-0-empty-notes'), undefined, 'confirmed-empty plugin has no parts button');
    const emptyMeta = findNode(emptyRow, el => el.className.split(/\s+/).includes('plugin-row-meta'))!;
    assert.ok(emptyMeta, '.plugin-row-meta is drawn even when cant-select is its only content');
    assert.equal(textOf(findNode(emptyMeta, el => el.className.split(/\s+/).includes('plugin-row-cant-select'))), 'No tool reads these files by itself.');
  } finally { setRenderer(() => {}); }
});

test('Plugin marketplaces Select mode keeps one visible Done in the sticky bar and scrolls Select into view with focus on Done and Escape exit', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp }],
    states: { alpha: {} },
  };
  try {
    const page = setup(makeView([entry], ['claude-cli', 'pi-cli']));
    findById(page(), 'plugins-select')!.click();
    assert.equal(findById(page(), 'plugins-select'), undefined, 'toolbar Select/Done omitted while Select bar carries Done');
    const bar = findById(page(), 'plugins-select-bar')!;
    const doneBtn = findById(bar, 'plugins-select-done')!;
    assert.ok(doneBtn, '#plugins-select-done sits inside #plugins-select-bar');
    assert.equal(textOf(doneBtn), 'Done');
    assert.equal(findAll(page(), el => el.tag === 'button' && textOf(el) === 'Done').length, 1, 'exactly one Done button on screen');

    const checkScrollOnExit = (trigger: () => void) => {
      setRenderer(() => {
        renderedRoot = pluginsPage() as unknown as FakeNode;
        const nextBox = findById(renderedRoot, 'plugins-scroll')!;
        nextBox.scrollTop = 420;
        nextBox.rect = { top: 100, bottom: 500, height: 400 };
        const btn = findById(renderedRoot, 'plugins-select');
        if (btn) btn.rect = { top: -280, bottom: -252, height: 28 };
      });
      trigger();
      const afterBox = findById(page(), 'plugins-scroll')!;
      const afterBtn = findById(page(), 'plugins-select')!;
      assert.equal(findById(page(), 'plugins-select-bar'), undefined, 'Select mode ended');
      assert.ok(afterBox.scrollTop < 420, 'leaving Select from deep in the list scrolled #plugins-select into view');
      assert.ok(afterBtn.focused > 0, 'focus restored to #plugins-select');
    };
    checkScrollOnExit(() => findById(page(), 'plugins-select-done')!.click());

    setRenderer(() => { renderedRoot = pluginsPage() as unknown as FakeNode; });
    findById(page(), 'plugins-select')!.click();
    checkScrollOnExit(() => {
      const ev = { key: 'Escape', defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; } };
      dom.dispatch('keydown', ev);
    });
  } finally { setRenderer(() => {}); }
});

test('Plugin marketplaces afterLayout measures #plugins-select-bar into --plugin-select-bar and lets the tool head unpin first when room is short', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp }],
    states: { alpha: {} },
  };
  const origCreate = document.createElement;
  const propsByNode = new WeakMap<FakeNode, Record<string, string>>();
  (document as unknown as { createElement: (tag: string) => unknown }).createElement = (tag: string) => {
    const node = origCreate(tag) as unknown as FakeNode;
    const props: Record<string, string> = {};
    propsByNode.set(node, props);
    node.style = { setProperty(k: string, v: string) { props[k] = v; } };
    node.classList = {
      toggle(name: string, on?: boolean) {
        const set = new Set(node.className.split(/\s+/).filter(Boolean));
        const next = on === undefined ? !set.has(name) : on;
        if (next) set.add(name); else set.delete(name);
        node.className = [...set].join(' ');
      },
      add() {}, remove() {},
      contains(name: string) { return node.className.split(/\s+/).includes(name); },
    };
    return node;
  };
  try {
    const page = setup(makeView([entry], ['claude-cli', 'pi-cli']));
    findById(page(), 'plugins-select')!.click();
    const scroller = findById(page(), 'plugins-scroll')!;
    const marketSec = findNode(page(), el => el.className.split(/\s+/).includes('market-page'))!;
    const selBar = findById(page(), 'plugins-select-bar')!;
    const ovHead = findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!;
    const firstRow = findNode(page(), el => el.className.split(/\s+/).includes('plugin-row'))!;
    selBar.rect = { top: 0, bottom: 41, height: 41 };
    ovHead.rect = { top: 41, bottom: 97, height: 56 };
    firstRow.rect = { top: 97, bottom: 167, height: 70 };

    (scroller as unknown as { clientHeight: number }).clientHeight = 167;
    runAfterLayout();
    assert.equal(propsByNode.get(marketSec)?.['--plugin-select-bar'], '41px', '--plugin-select-bar holds measured bar height');
    assert.equal(marketSec.classList.contains('plugin-head-unstick'), false, 'tool head stays pinned with exact room for one whole row');

    (scroller as unknown as { clientHeight: number }).clientHeight = 166;
    runAfterLayout();
    assert.equal(marketSec.classList.contains('plugin-head-unstick'), true, 'tool head lets go first when 1px short of one whole row');

    // Room returning on the SAME node pins the tool head again without a redraw.
    (scroller as unknown as { clientHeight: number }).clientHeight = 167;
    runAfterLayout();
    assert.equal(marketSec.classList.contains('plugin-head-unstick'), false, 'tool head pins again on the same node once one whole row fits');

    // Opening and closing the How to reload fold (matrix.ts reloadLines) re-measures the sticky head without a redraw.
    const { reloadLines } = await import('../src/matrix.ts');
    const reloadFold = reloadLines({
      text: 'Reload in Claude Code and Pi.',
      items: [
        { tool: 'claude-cli', text: 'In Claude Code, type /reload-plugins.' },
        { tool: 'pi-cli', text: 'In Pi, type /reload.' },
      ],
    }, {}) as unknown as FakeNode & { ontoggle?: (ev: { currentTarget: { open: boolean } }) => void };
    assert.ok(reloadFold && typeof reloadFold.ontoggle === 'function', 'reloadLines renders a collapsible fold for 2+ tools');
    (scroller as unknown as { clientHeight: number }).clientHeight = 150;
    reloadFold.ontoggle!({ currentTarget: { open: true } });
    assert.equal(marketSec.classList.contains('plugin-head-unstick'), true, 'opening the How to reload fold unpins the tool head when less than one row remains');
    (scroller as unknown as { clientHeight: number }).clientHeight = 180;
    reloadFold.ontoggle!({ currentTarget: { open: false } });
    assert.equal(marketSec.classList.contains('plugin-head-unstick'), false, 'closing the How to reload fold pins the tool head again on the same node');

    // scrollFoldTarget sums both sticky bars (#plugins-select-bar + .ov-head) when bringing a fold below them.
    const origRaf = globalThis.requestAnimationFrame;
    let rafCb: (() => void) | undefined;
    (globalThis as unknown as { requestAnimationFrame: (cb: () => void) => number }).requestAnimationFrame = cb => { rafCb = cb; return 1; };
    try {
      findById(page(), 'pparts-0-alpha')!.click();
      const foldScroller = findById(page(), 'plugins-scroll')!;
      const foldBar = findById(page(), 'plugins-select-bar')!;
      const foldHead = findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!;
      const panel = findById(page(), 'pparts-panel-0-alpha')!;
      foldScroller.scrollTop = 200;
      foldScroller.rect = { top: 0, bottom: 350, height: 350 };
      foldBar.rect = { top: 0, bottom: 41, height: 41 };
      foldHead.rect = { top: 41, bottom: 97, height: 56 };
      // Panel sits at y=70: below .ov-head's own 56px height alone, but under selBar+ovHead (97px).
      panel.rect = { top: 70, bottom: 130, height: 60 };
      rafCb?.();
      assert.equal(foldScroller.scrollTop, 200 + (70 - 0 - (97 + 12)), 'scrollFoldTarget clears both sticky bars together');
    } finally {
      (globalThis as unknown as { requestAnimationFrame: typeof origRaf }).requestAnimationFrame = origRaf;
    }

    // Leaving Select resets --plugin-select-bar to 0px and restores sticky head when one row fits below it.
    findById(page(), 'plugins-select-done')!.click();
    const afterScroller = findById(page(), 'plugins-scroll')!;
    const afterSec = findNode(page(), el => el.className.split(/\s+/).includes('market-page'))!;
    findNode(page(), el => el.className.split(/\s+/).includes('ov-head'))!.rect = { top: 0, bottom: 56, height: 56 };
    findNode(page(), el => el.className.split(/\s+/).includes('plugin-row'))!.rect = { top: 56, bottom: 126, height: 70 };
    (afterScroller as unknown as { clientHeight: number }).clientHeight = 126;
    runAfterLayout();
    assert.equal(propsByNode.get(afterSec)?.['--plugin-select-bar'], '0px', 'leaving Select resets --plugin-select-bar to 0px');
    assert.equal(afterSec.classList.contains('plugin-head-unstick'), false, 'tool head stays pinned once Select bar is gone and one whole row fits');
  } finally {
    (document as unknown as { createElement: (tag: string) => unknown }).createElement = origCreate;
    setRenderer(() => {});
  }
});

test('Plugin marketplaces CSS pins Select bar above .ov-head, keeps column 1 at 48px without dimming unselectable rows, and shares cant-select typography with holds', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.plugins-select-bar\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/, 'Select bar pins at top: 0');
  assert.match(css, /\.plugin-table\s+\.ov-head\s*\{[^}]*top:\s*var\(--plugin-select-bar,\s*0px\)/, 'tool head pins beneath --plugin-select-bar');
  assert.match(css, /\.market-page\.plugin-head-unstick\s+\.plugin-table\s+\.ov-head\s*\{\s*position:\s*static;/, 'measured unstick class lets tool head scroll away first');
  assert.doesNotMatch(css, /@container\s+table\s*\(width\s*>=\s*820px\)/, 'no wide-table rule widening --switch-width or .plugin-fold-cell');
  assert.doesNotMatch(css, /\.plugin-head-all-rest/, 'no responsive tools suffix rule');
  assert.doesNotMatch(css, /\.plugin-row-unselectable[^{]*\{[^}]*opacity:\s*0\.65/, 'unselectable rows keep full description contrast');
  assert.match(css, /\.plugin-row-holds,\s*\.plugin-row-cant-select\s*\{/, 'holds and cant-select share one base typography rule');
});

test('Plugin marketplaces list folds a uniquely matched moved installed skill into its listing row for count and inline rows', async () => {
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'doc-kit', version: '1.2.0', description: 'Read PDFs and clean tables.', folder: 'plugins/doc-kit',
      components: { skills: 2, commands: 0, agents: 1, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
    }],
    states: {
      'doc-kit': {
        'copilot-cli': { state: 'installed', version: '1.2.0', path: '/tmp/g', skills: ['pdf-reader', 'table-clean'] },
        'codex-cli': { state: 'installed', version: '1.2.0', path: '/tmp/x', skills: ['pdf-reader', 'table-clean'] },
      },
    },
  };
  const movedDetail = emptyDetail({
    skills: [
      { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf-reader', file: '/markets/team/plugins/doc-kit/skills/pdf-reader/SKILL.md' },
      { name: 'table-clean', description: 'Cleans tables.', text: '# Tables', path: 'skills/table-clean' },
    ],
    agents: [{ name: 'sql-reviewer', description: 'Checks SQL.', text: '# SQL', path: 'agents/sql-reviewer.md' }],
    installed: {
      'copilot-cli': {
        skills: [
          { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/old-pdf-location', file: '/tmp/g/skills/old-pdf-location/SKILL.md' },
          { name: 'table-clean', description: 'Cleans tables.', text: '# Tables', path: 'skills/table-clean' },
        ],
        commands: [], agents: [{ name: 'sql-reviewer', description: 'Checks SQL.', text: '# SQL', path: 'agents/sql-reviewer.md' }], instructions: [], version: '1.2.0',
      },
      'codex-cli': {
        skills: [
          { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/old-pdf-location', file: '/tmp/x/skills/old-pdf-location/SKILL.md' },
          { name: 'table-clean', description: 'Cleans tables.', text: '# Tables', path: 'skills/table-clean' },
        ],
        commands: [], agents: [], instructions: [], version: '1.2.0',
      },
    },
  });
  const view = makeView([entry], ['claude-cli', 'copilot-cli', 'codex-cli']);
  api.pluginDetail = async () => movedDetail;
  try {
    const page = setup(view);
    const btn = findById(page(), 'pparts-0-doc-kit')!;
    btn.click();
    await flush();
    const loadedBtn = findById(page(), 'pparts-0-doc-kit')!;
    assert.equal(textOf(loadedBtn), '3 parts', 'list count agrees with plugin page (2 skills + 1 agent, not 4 parts)');
    assert.equal(loadedBtn.attrs.title, '2 skills · 1 agent');
    const panel = findById(page(), 'pparts-panel-0-doc-kit')!;
    const headings = findAll(panel, el => el.tag === 'h4').map(textOf);
    assert.deepEqual(headings, ['Skills (2)', 'Agents (1)']);
    const pdfRows = findAll(panel, el => el.tag === 'li' && textOf(el).includes('pdf-reader'));
    assert.equal(pdfRows.length, 1, 'inline fold lists moved pdf-reader once');
    assert.match(textOf(pdfRows[0]!), /In Copilot CLI \(1\.2\.0\) and Codex \(1\.2\.0\) this skill sits in another folder\./);
    assert.doesNotMatch(textOf(panel), /Only in Copilot CLI/);
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Plugin marketplaces list folds a uniquely matched moved installed agent into its listing row for count and inline rows', async () => {
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{
      name: 'doc-kit', version: '2.0.0', description: 'Read PDFs and review SQL.', folder: 'plugins/doc-kit',
      components: { skills: 2, commands: 0, agents: 1, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
    }],
    states: {
      'doc-kit': {
        'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' },
      },
    },
  };
  const movedDetail = emptyDetail({
    skills: [
      { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf-reader' },
      { name: 'table-clean', description: 'Cleans tables.', text: '# Tables', path: 'skills/table-clean' },
    ],
    agents: [{ name: 'sql-reviewer', description: 'Checks SQL.', text: '# SQL', path: 'agents/new.md' }],
    installed: {
      'claude-cli': {
        skills: [
          { name: 'pdf-reader', description: 'Reads PDFs.', text: '# PDF', path: 'skills/pdf-reader' },
          { name: 'table-clean', description: 'Cleans tables.', text: '# Tables', path: 'skills/table-clean' },
        ],
        commands: [],
        agents: [{ name: 'sql-reviewer', description: 'Checks SQL.', text: '# SQL', path: 'agents/old.md' }],
        instructions: [], version: '1.0.0',
      },
    },
  });
  const view = makeView([entry], ['claude-cli', 'copilot-cli', 'codex-cli']);
  api.pluginDetail = async () => movedDetail;
  try {
    const page = setup(view);
    const btn = findById(page(), 'pparts-0-doc-kit')!;
    btn.click();
    await flush();
    const loadedBtn = findById(page(), 'pparts-0-doc-kit')!;
    assert.equal(textOf(loadedBtn), '3 parts', 'list count agrees with plugin page (2 skills + 1 agent, not 4 parts)');
    assert.equal(loadedBtn.attrs.title, '2 skills · 1 agent');
    const panel = findById(page(), 'pparts-panel-0-doc-kit')!;
    const headings = findAll(panel, el => el.tag === 'h4').map(textOf);
    assert.deepEqual(headings, ['Skills (2)', 'Agents (1)']);
    const agentRows = findAll(panel, el => el.tag === 'li' && textOf(el).includes('sql-reviewer'));
    assert.equal(agentRows.length, 1, 'inline fold lists moved sql-reviewer once');
    assert.match(textOf(agentRows[0]!), /In Claude Code \(1\.0\.0\) this agent sits at another path\./);
    assert.doesNotMatch(textOf(panel), /Only in Claude Code/);
  } finally {
    setRenderer(() => {});
    delete api.pluginDetail;
  }
});

test('Partial failure lead keeps clickable plugin links, hover says names once, stopped/abbreviated runs keep subjects, and short-window height cap leaves tall windows uncapped', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { closeRun } = await import('../src/pluginstate.ts');
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const plugins = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map(name => ({ name, version: '2.0.0', description: `${name}.`, folder: `plugins/${name}` }));
  const entry: MarketplaceView = { source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team', plugins, states: {} };
  try {
    setup(makeView([entry], tools));

    // Item 3: names in the failure lead are clickable #result-plugin-N links and Row 1 hover says names once with "Their items".
    market.lastRun = {
      done: ['alpha', 'beta'].flatMap(plugin => [
        { source: '/markets/team', marketName: 'team', plugin, tool: 'claude-cli' as HarnessId, action: 'install' as const, report: { tool: 'claude-cli' as HarnessId, outcome: 'failed' as const, message: 'Timed out.', runs: [] } },
        ...(['pi-cli', 'opencode-cli', 'antigravity-cli'] as HarnessId[]).map(tool => ({ source: '/markets/team', marketName: 'team', plugin, tool, action: 'install-items' as const, report: { tool, outcome: 'installed' as const, changed: true, message: 'Put in.', runs: [] } })),
      ]),
      turns: [{ source: '/markets/team', plugin: 'alpha', before: null, back: [] }],
      undo: false, home: '/tmp/h', place: 'plugins',
    };
    const batch = pluginsResult() as unknown as FakeNode[];
    const span = findNode(batch[0], el => el.className.split(/\s+/).includes('toolbar-result-text'))!;
    assert.equal(textOf(span), '2 of 2 didn’t go through in every tool: alpha and beta. Their items were put in 3 tools.');
    assert.equal(textOf(findById(span, 'result-plugin-0')), 'alpha', 'first lead name is a clickable link');
    assert.equal(textOf(findById(span, 'result-plugin-1')), 'beta', 'second lead name is a clickable link');
    assert.equal(span.attrs.title, '2 of 2 didn’t go through in every tool: alpha and beta. Their items were put in Pi, OpenCode and Antigravity.');

    // Item 2a: stopped batch with unreached plugin keeps explicit subject in summary.
    market.lastRun = {
      done: [
        { source: '/markets/team', marketName: 'team', plugin: 'alpha', tool: 'claude-cli', action: 'update', report: { tool: 'claude-cli', outcome: 'updated', version: '2.0.0', changed: true, message: 'Updated.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin: 'alpha', tool: 'copilot-cli', action: 'update', report: { tool: 'copilot-cli', outcome: 'failed', message: 'Failed.', runs: [] } },
      ],
      unreached: [{ source: '/markets/team', plugin: 'gamma' }],
      undo: false, home: '/tmp/h', place: 'plugins',
    };
    const stopped = pluginsResult() as unknown as FakeNode[];
    const stoppedSpan = findNode(stopped[0], el => el.className.split(/\s+/).includes('toolbar-result-text'))!;
    assert.equal(textOf(stoppedSpan), '2 of 2 didn’t go through in every tool: alpha and gamma. alpha: updated to 2.0.0 in Claude Code, which can’t be undone.');
    assert.equal(textOf(findById(stoppedSpan, 'result-plugin-0')), 'alpha');
    assert.equal(textOf(findById(stoppedSpan, 'result-plugin-1')), 'gamma');
    assert.equal(textOf(findById(stoppedSpan, 'result-plugin-2')), 'alpha');

    // Item 2b: 5-plugin batch abbreviated by fewNames keeps explicit subjects in summary.
    market.lastRun = {
      done: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].flatMap(plugin => [
        { source: '/markets/team', marketName: 'team', plugin, tool: 'claude-cli' as HarnessId, action: 'install' as const, report: { tool: 'claude-cli' as HarnessId, outcome: 'failed' as const, message: 'Failed.', runs: [] } },
        { source: '/markets/team', marketName: 'team', plugin, tool: 'pi-cli' as HarnessId, action: 'install-items' as const, report: { tool: 'pi-cli' as HarnessId, outcome: 'installed' as const, changed: true, message: 'Put in.', runs: [] } },
      ]),
      turns: [{ source: '/markets/team', plugin: 'alpha', before: null, back: [] }],
      undo: false, home: '/tmp/h', place: 'plugins',
    };
    const five = pluginsResult() as unknown as FakeNode[];
    const fiveText = textOf(findNode(five[0], el => el.className.split(/\s+/).includes('toolbar-result-text'))!);
    assert.equal(fiveText, '5 of 5 didn’t go through in every tool: alpha, beta, gamma and 2 more. alpha, beta, gamma, delta and epsilon: their items were put in Pi.');

    // Item 4 & 5: CSS caps .header-result.result-whole only in a short-window @media query, sets .problem-advice apart, and gives .result-link a quiet resting underline.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.header-result\.result-whole\s*\{[^}]*max-height:\s*calc\(100vh - 180px\);/, 'normal/tall windows keep full calc(100vh - 180px) room');
    assert.match(css, /@media\s*\(max-height:\s*640px\)\s*\{\s*\.header-result\.result-whole\s*\{\s*max-height:\s*32vh;/, '32vh cap applies only on short windows');
    assert.match(css, /\.header-result\.result-whole\[data-more\]::after\s*\{/, 'overflow cue renders when content continues below the fold');
    assert.match(css, /\.problem-advice\s*\{[^}]*color:\s*var\(--ink\);[^}]*border-left:/, 'stale-marketplace advice is visually set apart from muted failure reasons');
    assert.match(css, /\.result-link\s*\{[^}]*text-decoration-color:\s*color-mix\(/, 'result links carry a quiet resting underline');

    closeRun();
  } finally {
    setRenderer(() => {});
  }
});

test('Automatic plugin updates note draws stale-marketplace advice straight after the lead, before failure lines and Show all', async () => {
  const { pluginUpdateNotes, pluginUpdates } = await import('../src/pluginupdateview.ts');
  const advice = 'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.';
  const fail = (plugin: string, at: number) => ({ at, source: '/markets/team', plugin, text: `Claude Code: Not installed. Plugin "${plugin}" not found.` });
  try {
    // 5 failures folded behind Show all 5: lead -> advice -> 4 failure lines -> Show all 5.
    pluginUpdates.all = { updated: false, failed: false };
    pluginUpdates.view = {
      on: true, paused: false, checking: false, updated: [], first: false,
      failed: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((name, i) => fail(name, 100 - i)),
      failedAdvice: [advice],
    };
    const [, folded] = pluginUpdateNotes() as unknown as (FakeNode | null)[];
    const lines = findNode(folded!, el => el.className.split(/\s+/).includes('band-lines'))!;
    const children = lines.children.filter((c): c is FakeNode => !!c && typeof c === 'object' && 'tag' in c);
    assert.ok(children[0]!.className.includes('plugin-auto-lead'), 'lead is first in automatic-updates note');
    assert.ok(children[1]!.className.includes('problem-advice'), 'advice sits straight after the lead, before failure lines and Show all');
    assert.equal(textOf(children[1]!), advice);
    assert.equal(children.at(-1)!.attrs.id, 'plugin-updates-failed-all', 'Show all 5 sits after the 4 shown failure lines');

    // 1 failure with advice: lead still sits above advice, before the single failure line.
    pluginUpdates.view = { on: true, paused: false, checking: false, updated: [], first: false, failed: [fail('alpha', 100)], failedAdvice: [advice] };
    const [, single] = pluginUpdateNotes() as unknown as (FakeNode | null)[];
    const singleLines = findNode(single!, el => el.className.split(/\s+/).includes('band-lines'))!;
    const singleChildren = singleLines.children.filter((c): c is FakeNode => !!c && typeof c === 'object' && 'tag' in c);
    assert.ok(singleChildren[0]!.className.includes('plugin-auto-lead'), 'single failure with advice puts lead first');
    assert.ok(singleChildren[1]!.className.includes('problem-advice'), 'single failure with advice puts advice straight after lead');
    assert.equal(textOf(singleChildren[1]!), advice);
  } finally {
    pluginUpdates.view = undefined;
    pluginUpdates.all = { updated: false, failed: false };
  }
});

test('Plugin marketplaces words Update all’s hover as each Update is, says ticking words in Plugin (?) and none in Select’s Tool columns (?), and suppresses update controls and interactive tool boxes during Select', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'alpha', version: '2.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp },
      { name: 'beta', version: '2.0.0', description: 'Beta.', folder: 'plugins/beta', components: skillComp },
      { name: 'only-notes', version: '1.0.0', description: 'Notes.', folder: 'plugins/only-notes', onlyInstructions: true, components: { ...skillComp, skills: 0 } },
    ],
    states: {
      alpha: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/a' } },
      beta: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/b' } },
      'only-notes': {},
    },
    // beta's item in Pi differs from the marketplace's: its Update reads its Library items again too.
    items: { beta: { onNames: {}, lines: [{ kind: 'skill', key: 'beta-skill', name: 'beta-skill', state: 'update', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, ready: true } },
  };
  const view = makeView([entry], ['claude-cli', 'copilot-cli', 'pi-cli']);
  const page = setup(view);

  // Update all's hover words each plugin's update as its Update does: the tools it is updated in whole, and its Library items
  // without the tool their read runs in (pluginparts.ts updateReach).
  assert.equal(findById(page(), 'market-update-all-0')!.attrs.title,
    'Updates alpha in Claude Code and beta in Claude Code (and its Library items). Review before applying. An update in a tool can’t be undone; History can undo each Library item’s update.');

  // Plugin (?) says what ticking a box does; the key draws the kept-off mark where one is on screen.
  assert.match(textOf(findById(page(), 'plugin-switch-info-card')!), /untick to turn off\./);

  // Outside Select: Update all, per-row Update links, and interactive #pcell-* buttons are present.
  assert.ok(findById(page(), 'market-update-all-0'), 'Update all shown outside Select');
  assert.ok(findById(page(), 'pupdate-0-alpha'), 'per-row Update shown outside Select');
  assert.ok(findById(page(), 'pupdate-0-beta'));
  assert.equal(findById(page(), 'pcell-0-alpha-claude-cli')!.tag, 'button');

  // Enter Select: Update all & per-row Update omitted, version warnings kept, Tool columns (?) has no ticking words (its marks are read-only), tool cells become read-only spans, clicking row ticks eligible only.
  findById(page(), 'plugins-select')!.click();
  assert.doesNotMatch(textOf(findById(page(), 'plugin-columns-info-card')!), /tick/);
  assert.equal(findById(page(), 'market-update-all-0'), undefined, 'Update all omitted during Select');
  assert.equal(findById(page(), 'pupdate-0-alpha'), undefined, 'per-row Update omitted during Select');
  assert.equal(findById(page(), 'pupdate-0-beta'), undefined);
  assert.match(textOf(findNode(page(), el => el.attrs['data-plugin'] === 'alpha')!), /Claude Code has\u00a01\.0\.0/, 'version warning kept during Select');
  for (const id of ['pcell-0-alpha-claude-cli', 'pcell-0-alpha-copilot-cli', 'pcell-0-beta-pi-cli']) {
    const cell = findById(page(), id)!;
    assert.equal(cell.tag, 'span', `${id} renders as read-only span during Select`);
    assert.equal(cell.attrs.role, 'img');
    assert.ok(cell.className.split(/\s+/).includes('cell-plain'));
    assert.doesNotMatch(cell.attrs.title ?? '', /Done ends selecting/);
  }
  // Clicking an eligible row ticks it; ineligible row has no onclick and stays unticked.
  const alphaRow = findNode(page(), el => el.attrs['data-plugin'] === 'alpha')!;
  alphaRow.onclick!({ shiftKey: false });
  assert.equal(findById(page(), 'ptick-0-alpha')!.attrs['aria-checked'], 'true');
  const notesRow = findNode(page(), el => el.attrs['data-plugin'] === 'only-notes')!;
  assert.equal(notesRow.onclick, undefined, 'ineligible row stays non-clickable in Select');

  // Exit Select via Done: Update all, per-row Update, and interactive tool buttons return.
  findById(page(), 'plugins-select-done')!.click();
  assert.ok(findById(page(), 'market-update-all-0'), 'Done restores Update all');
  assert.ok(findById(page(), 'pupdate-0-alpha'), 'Done restores per-row Update');
  assert.equal(findById(page(), 'pcell-0-alpha-claude-cli')!.tag, 'button', 'Done restores interactive tool button');
});

test('Update all past five plugins counts the whole-plugin updates and the Library item updates apart, and says only the tools’ updates can’t be undone', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const names = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
  const ready = (key: string): PluginItemsView => ({ onNames: {}, lines: [{ kind: 'skill', key, name: key, state: 'update', on: true, except: [] }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, ready: true });
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: names.map(name => ({ name, version: '2.0.0', description: `${name}.`, folder: `plugins/${name}`, components: skillComp })),
    // alpha is behind in Claude Code; the other five are in Pi by their items alone, whose Library items differ from the marketplace's.
    states: Object.fromEntries(names.map(name => [name, name === 'alpha' ? { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/a' } } : {}])),
    items: Object.fromEntries(names.slice(1).map(name => [name, ready(`${name}-skill`)])),
  };
  const page = setup(makeView([entry], ['claude-cli', 'pi-cli']));
  assert.equal(findById(page(), 'market-update-all-0')!.attrs.title,
    'Updates 1 plugin in Claude Code and the Library items of 5 plugins. Review before applying. An update in a tool can’t be undone; History can undo each Library item’s update.');
  // Library items alone: nothing in a tool, so nothing it can't undo.
  const itemsOnly: MarketplaceView = { ...entry, states: Object.fromEntries(names.map(name => [name, {}])), items: Object.fromEntries(names.map(name => [name, ready(`${name}-skill`)])) };
  assert.equal(findById(setup(makeView([itemsOnly], ['claude-cli', 'pi-cli']))(), 'market-update-all-0')!.attrs.title,
    'Updates the Library items of 6 plugins. Review before applying. History can undo each Library item’s update.');
});

test('Library-prep clash banner names deduplicated single item or counted items truthfully and omits prep text on repeated no-op refusals', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { closeRun, endListNews, turnPlugin } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'audit-kit', version: '1.0.0', description: 'Audit.', folder: 'plugins/audit-kit' }],
    states: { 'audit-kit': {} },
    items: {
      'audit-kit': {
        onNames: {},
        on: { 'pi-cli': 0 }, of: { 'pi-cli': 2 },
        lines: [{ kind: 'skill', key: 'audit-check', name: 'Audit Check', state: 'linked', on: true, except: ['pi-cli'] }],
      },
    },
  };
  const view = makeView([entry], ['claude-cli', 'pi-cli']);
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  let nextTurn: () => Promise<unknown> = async () => ({ done: [], before: null, back: [] });
  api.turnPlugin = () => nextTurn();
  try {
    setup(view);
    // Single-item prep uses current line display name (and deduplicates duplicate back entries).
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own Audit Check.', runs: [] } }],
      before: null,
      back: [
        { source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli'], unplaced: true }, { kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli'] }], tools: ['pi-cli'] },
      ],
      recorded: true,
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const undoTipNow = () => { const undo = findById(pluginsResult()[0] as unknown as FakeNode, 'plugins-undo') as (FakeNode & { title?: string }) | undefined; return undo?.title ?? undo?.attrs.title; };
    const singleText = textOf(findNode(pluginsResult()[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text')));
    assert.equal(singleText, 'audit-kit didn’t go into Pi: Pi has its own Audit Check. audit-kit’s Audit Check is in the Library.');
    // The copy came into the Library with this click (`unplaced` before). Its Undo leaves the Library row, Off and placed in no tool
    // (pluginlibrary.ts itemsBack; pluginSwitchFlow checks it on a real home), so the hover names the changes, not an outcome.
    assert.equal(undoTipNow(), 'Undo Library changes from this click.');

    // Repeated refusal with no prep (back: []) does not claim Updated the plugin’s Library.
    const firstDone = market.lastRun!.done;
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own Audit Check.', runs: [] } }],
      before: { on: true, except: ['claude-cli'] }, back: [],
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && market.lastRun?.done === firstDone; i++) await flush();
    await flush();
    const repeatText = textOf(findNode(pluginsResult()[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text')));
    assert.doesNotMatch(repeatText, /in the Library|Updated the plugin’s Library/);

    // The copy was in the Library already, and this click changed it (its On and the tools it is kept out of): the same words.
    closeRun();
    endListNews();
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own Audit Check.', runs: [] } }],
      before: null,
      back: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back', items: [{ kind: 'skill', key: 'audit-check', on: false, except: ['pi-cli', 'claude-cli'] }], tools: ['pi-cli'] }],
      recorded: true,
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    assert.deepEqual([textOf(findNode(pluginsResult()[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))), undoTipNow()],
      ['audit-kit didn’t go into Pi: Pi has its own Audit Check. audit-kit’s Audit Check is in the Library.', 'Undo Library changes from this click.']);

    // Multi-item prep (including an existing Library entry whose flags changed) counts items cleanly.
    closeRun();
    endListNews();
    nextTurn = async () => ({
      done: [{ source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'held', changed: false, message: 'Pi has its own copies.', runs: [] } }],
      before: null,
      back: [{
        source: '/markets/team', marketName: 'team', plugin: 'audit-kit', tool: 'pi-cli', action: 'items-back',
        items: [
          { kind: 'skill', key: 'audit-check', on: true, except: ['pi-cli'] },
          { kind: 'skill', key: 'sec-lint', on: false, except: ['pi-cli'], unplaced: true },
        ],
        tools: ['pi-cli'],
      }],
      recorded: true,
    });
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const multiText = textOf(findNode(pluginsResult()[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text')));
    assert.equal(multiText, 'audit-kit didn’t go into Pi: Pi has its own copies. audit-kit’s 2 skills are in the Library.');
    closeRun();

    // Another marketplace lists an audit-kit too: the sentence and Undo's hover name it as the band does, with its marketplace.
    const other: MarketplaceView = { ...entry, source: '/markets/other', name: 'other', sourceLabel: 'Folder: other', items: undefined };
    const both = makeView([entry, other], ['claude-cli', 'pi-cli']);
    api.plugins = async () => both;
    setup(both);
    turnPlugin(entry, 'audit-kit', 'let-in', 'pi-cli');
    for (let i = 0; i < 40 && !market.lastRun; i++) await flush();
    const band = pluginsResult()[0] as unknown as FakeNode, undo = findById(band, 'plugins-undo') as (FakeNode & { title?: string }) | undefined;
    assert.deepEqual([textOf(findNode(band, el => el.className.includes('toolbar-result-text'))), undo?.title ?? undo?.attrs.title],
      ['audit-kit (team) didn’t go into Pi: Pi has its own copies. audit-kit (team)’s 2 skills are in the Library.',
        'Undo Library changes from this click.']);
    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.plugins; delete api.refresh;
  }
});

test('Plugin (?) and Tool columns (?) cards render concise scannable info-line blocks with qualified kept-installed copy; with no key, Tool columns (?) shows only where tool names are hidden', () => {
  const skillComp = { skills: 1, commands: 0, agents: 0, hooks: false, mcp: 0, mcpRootVariable: false, bin: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [{ name: 'alpha', version: '1.0.0', description: 'Alpha.', folder: 'plugins/alpha', components: skillComp }],
    states: { alpha: {} },
  };
  try {
    const page = setup(makeView([entry], ['claude-cli', 'pi-cli']));
    const switchCard = findById(page(), 'plugin-switch-info-card')!;
    const lines = findAll(switchCard, el => el.className.split(/\s+/).includes('info-line')).map(textOf);
    assert.deepEqual(lines, [
      'On: on in each tool it can go in, except tools you’ve kept it out of. Tools that take no plugins get its items.',
      'Off: off where Central Knot can switch it; it stays installed where a tool allows.',
      'Whole plugin (plugin tools): tick to install or turn on; untick to turn off.',
      'Plugin items (item-only tools): tick to put items in; untick to take them out.',
      'Columns: Claude Code, Pi.',
    ]);
    const roPage = setup({ ...makeView([entry], ['claude-cli', 'pi-cli']), canWrite: false });
    const colsCard = findById(roPage(), 'plugin-columns-info-card')!;
    const colLines = findAll(colsCard, el => el.className.split(/\s+/).includes('info-line')).map(textOf);
    assert.deepEqual(colLines, ['Columns: Claude Code, Pi.']);
    // No mark here needs words, so there is no key, and the (?) keeps to icons-only widths (style.css .plugin-columns-only-icons),
    // named for the columns it lists.
    assert.equal(findNode(roPage(), el => el.className.includes('plugin-legend')), undefined);
    assert.equal(findById(roPage(), 'plugin-columns-info')?.attrs['aria-label'], 'About Tool columns');
    assert.ok(findNode(roPage(), el => el.className.split(/\s+/).includes('plugin-columns-only-icons') && !!findById(el, 'plugin-columns-info')));
  } finally {
    setRenderer(() => {});
  }
});

test('aliased Anthropic Directory plugin page shows full part-switch summary and Undo in header instead of generic Last change', async () => {
  const { pluginsResult } = await import('../src/pluginspage.ts');
  const { applyPluginOps, closeRun, runDisplay, undoLast } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [
      { name: 'alias-kit', version: '1.0.0', description: 'Aliased.', folder: 'plugins/alias-kit' },
      { name: 'other-kit', version: '1.0.0', description: 'Other.', folder: 'plugins/other-kit' },
    ],
    states: {
      'alias-kit': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/dir', directory: 'bound-alias@anthropic-plugin-directory' } },
      'other-kit': {},
    },
  };
  const view = makeView([entry], ['claude-cli']);
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  api.setPluginPart = async (_source, _market, _plugin, part, tool, on) => ({
    reports: [{
      tool, outcome: on ? 'part-on' : 'part-off', changed: true, message: on ? 'Turned on.' : 'Turned off.', runs: [],
      reloads: [{ tool, kind: (part as { kind: 'agent' | 'mcp' }).kind, key: (part as { name: string }).name, on, plugin: 'bound-alias@anthropic-plugin-directory' }],
    }],
  });
  try {
    setup(view);
    state.home = {
      ...baseHome(['claude-cli']),
      snapshots: [{ harness: 'claude-cli', detection: 'Installed', probe: { version: '2.1.332' }, root: '/tmp/h/.claude', skills: [], issues: [] }],
      pluginItems: [{
        tool: 'claude-cli', plugin: 'bound-alias', marketName: 'anthropic-plugin-directory', source: 'https://github.com/anthropics/claude-plugins-official',
        version: '1.0.0', listed: false, items: [{ kind: 'agent', name: 'rev', keyName: 'rev', description: '' }],
      }],
    } as unknown as typeof state.home;
    market.nav.source = '/markets/team';
    market.nav.plugin = 'alias-kit';

    // 1. Unlisted bound install (source: '') shows full part-switch summary on alias-kit's page, with Undo and no dead result-link.
    await applyPluginOps([{
      source: '', marketName: 'anthropic-plugin-directory', plugin: 'bound-alias', tool: 'claude-cli',
      part: { kind: 'agent', name: 'rev' }, action: 'part-off',
    }]);
    assert.equal(runDisplay('plugins').elsewhere, false, 'aliased Directory part switch belongs to the open alias-kit page');
    const bandOff = pluginsResult()[0] as unknown as FakeNode;
    assert.equal(textOf(findNode(bandOff, el => el.className.includes('toolbar-result-text'))), 'bound-alias: agent rev turned off in Claude Code.');
    assert.ok(findById(bandOff, 'plugins-undo'));
    assert.equal(findNode(bandOff, el => el.className.split(/\s+/).includes('result-link')), undefined, 'bound alias on its own page is plain text, not a broken link');

    // Undo also belongs to the aliased page (elsewhere === false, full line and reload advice preserved).
    undoLast();
    for (let i = 0; i < 40 && !market.lastRun?.undo; i++) await flush();
    const undoView = runDisplay('plugins');
    assert.equal(undoView.elsewhere, false);
    assert.equal(undoView.lines[0]?.text, 'agent rev back on in Claude Code');
    const bandUndo = pluginsResult()[0] as unknown as FakeNode;
    assert.equal(textOf(findNode(bandUndo, el => el.className.includes('toolbar-result-text'))), 'Undone: bound-alias: agent rev back on in Claude Code.');

    // 2. Bound install with explicit directory URL (equivalent spelling) also matches the open aliased page.
    await applyPluginOps([{
      source: 'anthropics/claude-plugins-official', marketName: 'anthropic-plugin-directory', plugin: 'bound-alias', tool: 'claude-cli',
      part: { kind: 'agent', name: 'rev' }, action: 'part-off',
    }]);
    assert.equal(runDisplay('plugins').elsewhere, false, 'equivalent Directory source spelling also matches the open aliased page');

    // 3. Unrelated plugin still counts as elsewhere ("Last change: ...").
    await applyPluginOps([{
      source: '/markets/unrelated', marketName: 'other', plugin: 'other-kit', tool: 'claude-cli',
      part: { kind: 'agent', name: 'rev' }, action: 'part-off',
    }]);
    assert.equal(runDisplay('plugins').elsewhere, true, 'unrelated plugin still renders as elsewhere on alias-kit’s page');
    assert.equal(textOf(findNode(pluginsResult()[0] as unknown as FakeNode, el => el.className.includes('toolbar-result-text'))), 'Last change: other-kit (other).');
    closeRun();
  } finally {
    setRenderer(() => {});
    delete api.setPluginPart; delete api.plugins; delete api.refresh;
  }
});

// Four whole rows at 860×560 is measured in the running app (pluginRowsFitFlow); these are the rules it can't see there.
test('Marketplaces CSS: narrow rows draw non-warning category tags without a border, and only a short narrow window tightens the marketplaces strip (a short wide window keeps the side list’s padding)', () => {
  assert.match(cssBlock('@container content (width < 880px)', '.plugin-row-tags'),
    /\.plugin-row-tags\s*>\s*\.plugin-chip:not\(\.plugin-chip-gone\)\s*\{[^}]*border-color:\s*transparent/);
  assert.doesNotMatch(cssBlock('@media (max-height: 600px)', '.plugins-page .plugin-row-name'), /\.market-list\s*\{/);
  assert.match(cssBlock('@media (max-height: 600px) and (max-width: 880px)', '.market-list'), /\.plugins-page\s+\.market-list\s*\{[^}]*padding:\s*5px\s+16px/);
});

test('Installed keeps same-named sources separate and explains held, unavailable and restored copies', async () => {
  const { installedList, installedPage } = await import('../src/pluginjourney.ts');
  const make = (source: string): MarketplaceView => ({
    source, name: 'team', sourceLabel: source, kind: 'folder', origins: ['central-knot'],
    plugins: [{ name: 'notes', description: 'Notes', folder: 'notes', version: '2.0' }, { name: 'other', description: 'Not installed' }],
    states: { notes: { 'claude-cli': { state: 'installed', path: '/tool/notes', version: '1.0' } } },
  });
  const first = make('/team/a'), second = make('/team/b');
  first.items = { notes: { lines: [{ kind: 'skill', key: 'list', name: 'list', state: 'update', restored: true }],
    ready: true, onNames: { 'pi-cli': [{ name: 'list' }] }, of: { 'pi-cli': 1 }, on: { 'pi-cli': 1 } } };
  second.problem = 'Offline';
  const view = makeView([first, second], ['claude-cli', 'pi-cli']);
  setup(view);
  const all = installedList(view);
  assert.deepEqual(all.map(pair => [pair.plugin.name, pair.entry.source]), [['notes', '/team/a'], ['notes', '/team/b']]);
  const page = installedPage(view, all) as unknown as FakeNode;
  const shown = textOf(page);
  assert.match(shown, /notes@team · \/team\/a/);
  assert.match(shown, /Claude Code 1.0.*Linked items · Pi.*Available 2.0/);
  assert.match(shown, /Earlier version restored · list/);
  assert.match(shown, /notes@team · \/team\/b.*Source unavailable/);
  assert.ok(findById(page, 'installed-update-0-notes'));
  assert.equal(findById(page, 'installed-update-1-notes'), undefined);
});

test('Only in with no tool work still reports the saved choice and offers Undo', async () => {
  const { turnPlugin, canUndo, lastLines, undoLast } = await import('../src/pluginstate.ts');
  const entry: MarketplaceView = { source: '/team', name: 'team', kind: 'folder', origins: ['central-knot'], sourceLabel: 'Team',
    plugins: [{ name: 'notes', description: '', folder: 'notes' }], states: { notes: { 'claude-cli': { state: 'installed', path: '/notes' } } } };
  const view = makeView([entry], ['claude-cli']);
  let undone = 0;
  api.turnPlugin = async () => ({ done: [], recorded: true, before: null, back: [] });
  api.undoPluginTurn = async () => { undone++; return { done: [] }; };
  api.plugins = async () => view;
  api.refresh = async () => state.home;
  try {
    setup(view);
    turnPlugin(entry, 'notes', 'on', undefined, undefined, undefined, ['claude-cli']);
    await flush(); await flush();
    assert.equal(canUndo(), true);
    assert.match(lastLines().map(line => line.text).join(' '), /destinations|Only in/i);
    undoLast();
    await flush(); await flush();
    assert.equal(undone, 1);
  } finally {
    setRenderer(() => {});
    delete api.turnPlugin; delete api.undoPluginTurn; delete api.plugins; delete api.refresh;
  }
});
