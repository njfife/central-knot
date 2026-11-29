// Plugin marketplaces list unit tests (pluginspage.ts): inline <N> parts fold, provisional Parts -> exact count,
// confirmed-empty suppression, uninstalled instruction-only plugin, Escape closing file then fold with focus restore,
// stale async reply not reopening a closed fold, retry/supersede & cache-invalidation reload, quieter words & tooltips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
    // Uninstalled unpackaged plugin: keeps explanation, no disclosure button.
    const uninstalledRow = findNode(page(), el => el.attrs['data-plugin'] === 'npm-uninstalled')!;
    assert.ok(textOf(uninstalledRow).includes('Can’t be installed from Central Knot'));
    assert.equal(findById(page(), 'pparts-0-npm-uninstalled'), undefined);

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
