// Harnesses page (harnesspage.ts): installed-tool strip, unified tabs, Managed switch in .harness-bar, Plugins tab, left-out page,
// tally/partsOf, readProblems and detectionLine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { HarnessId, HomeView, PluginsView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** The tools main was asked to update a plugin in, one list per update. */
const updatedIn: string[][] = [];
const pluginsCalls: [boolean, number | undefined][] = [];
let nextPluginsView: PluginsView | null = null;
/** What each plugin click asked main for (DesktopApi.turnPlugin): source, plugin, what and tool. */
const turnedPlugins: unknown[][] = [];
/** Waits (up to two seconds) until main has been asked for `count` plugin clicks (each waits its turn in the page's list), then a little longer, so one more would be seen. */
const turnsAsked = async (count: number) => { for (let i = 0; i < 200 && turnedPlugins.length < count; i++) await new Promise(done => setTimeout(done, 10)); await new Promise(done => setTimeout(done, 100)); };
installDom({
  turnPlugin: async (...args: unknown[]) => { turnedPlugins.push(args.slice(0, 4)); return { done: [] }; },
  updatePlugin: async (_source: string, _marketName: string, _plugin: string, tools: string[]) => { updatedIn.push(tools); return { reports: [] }; },
  plugins: async (fresh = false, readId?: number) => { pluginsCalls.push([fresh, readId]); return nextPluginsView; },
  instructions: async () => [],
  instructionBase: async () => ({ text: '', hash: 'h0', tools: [] }),
  refresh: async () => app.home ?? null,
  applySkills: async () => ({ results: [], writes: 0, reloads: [] }),
  history: async () => ({ events: [] }),
  skillFoundFile: async (key: string, tool?: string) => ({ files: ['SKILL.md'], text: `${key} in ${tool}` }),
  whatJoiningDoes: async () => ({ counts: { written: 0, kept: 0, removed: 0, found: {}, takenIn: 0, unread: [], changing: [] }, plugins: false }),
}, { userAgent: 'Macintosh', byId: id => findById(rendered, id) ?? null });

const { actionPlace, outcomeAt, setRenderer, showPage, state: app, tellAt } = await import('../src/app.ts');
const { detectionLine, goHarness, harnessesPage, kindUnreadText, partsOf, readProblems, tally } = await import('../src/harnesspage.ts');
const { failPageData, putPageData } = await import('../src/pagedata.ts');
const { clickList, drop } = await import('../src/clicklist.ts');
const { pluginKey } = await import('../src/pluginplan.ts');
const { harnessInstallId, harnessPageId, harnessSwitchId, harnessUninstallId, market, resetMarket } = await import('../src/pluginstate.ts');
const { pluginsResult } = await import('../src/pluginspage.ts');

const findAll = (node: unknown, match: (el: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && match(el)) out.push(el);
  for (const child of el.children ?? []) findAll(child, match, out);
  return out;
};

const ALL_SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
const SIX_NAMES: Record<HarnessId, string> = {
  'claude-cli': 'Claude Code',
  'copilot-cli': 'Copilot CLI',
  'codex-cli': 'Codex',
  'pi-cli': 'Pi',
  'opencode-cli': 'OpenCode',
  'antigravity-cli': 'Antigravity',
};

function makeHome({
  managed = ['claude-cli', 'codex-cli'] as HarnessId[],
  leftOut = [] as HarnessId[],
  missing = [] as HarnessId[],
  allowed = true,
  mcpUnread = [] as HarnessId[],
  mcpUnreadReasons = undefined as Partial<Record<HarnessId, string>> | undefined,
  pluginItems = [] as unknown[],
  pluginRecordsUnread = [] as HarnessId[],
  skills = [] as unknown[],
  skillsLibrary = {} as Record<string, unknown>,
  mcp = [] as unknown[],
  snapshots,
}: {
  managed?: HarnessId[];
  leftOut?: HarnessId[];
  missing?: HarnessId[];
  allowed?: boolean;
  mcpUnread?: HarnessId[];
  mcpUnreadReasons?: Partial<Record<HarnessId, string>>;
  pluginItems?: unknown[];
  pluginRecordsUnread?: HarnessId[];
  skills?: unknown[];
  skillsLibrary?: Record<string, unknown>;
  mcp?: unknown[];
  snapshots?: unknown[];
} = {}): HomeView {
  const present = [...managed, ...leftOut];
  const all = [...present, ...missing];
  const lib = (tools: HarnessId[], items: unknown[] = [], unread: HarnessId[] = [], library: Record<string, unknown> = {}, unreadReasons?: Partial<Record<HarnessId, string>>) => ({
    tools, items, notices: [], problems: [], unread, ...(unreadReasons ? { unreadReasons } : {}), access: { allowed }, gate: { state: 'ready' }, library,
  });
  return {
    home: '/home',
    mode: 'actual',
    label: 'This computer',
    syncOn: true,
    snapshots: snapshots ?? all.map(harness => ({
      harness, root: `/home/.${harness}`,
      discovery: missing.includes(harness) ? 'missing' : 'found',
      detection: missing.includes(harness) ? 'Not found' : 'Installed',
      probe: { version: missing.includes(harness) ? undefined : '1.0.0', detail: '' },
      skills: [], issues: [],
    })),
    sync: {
      present, managed, leftOut, writes: {}, caughtUp: [], arrived: [],
      access: allowed ? { allowed: true } : { allowed: false, reason: 'Preview only' },
      gate: { state: 'ready' },
    },
    skills: lib(present, skills, [], skillsLibrary),
    mcp: lib(present, mcp, mcpUnread, {}, mcpUnreadReasons),
    agents: lib(present.filter(tool => tool !== 'antigravity-cli')),
    pluginItems,
    pluginRecordsUnread,
    profiles: { profiles: [] },
    otherApps: [],
  } as unknown as HomeView;
}

test('locked home keeps every Manage switch named for its tool with lock reason and no info mark, question or dangling description', () => {
  app.home = makeHome({ managed: ALL_SIX.slice(1), leftOut: ['claude-cli'], allowed: false });
  Object.assign(app, { page: 'harnesses', harnessTab: 'skills', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });

  for (const tool of ALL_SIX) {
    app.harness = tool;
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, `manage-${tool}-info`), undefined);
    const sw: FakeNode = findById(rendered, `manage-${tool}`)!;
    assert.ok(sw.attrs['aria-label']?.includes(`Manage ${SIX_NAMES[tool]}`), `locked ${tool} switch keeps tool name`);
    assert.match(sw.attrs.title ?? '', /Preview only/);
    assert.match(sw.attrs['aria-description'] ?? '', /Preview only/);
    assert.equal(sw.attrs['aria-describedby'], undefined, `locked ${tool} switch has no dangling aria-describedby`);
    assert.equal(findById(rendered, `manage-${tool}-text`), undefined);
  }
});

test('an unread kind omits its tab count even when a plugin supplies an item of that kind, and describes the read problem', () => {
  app.home = makeHome({
    managed: ['codex-cli'],
    mcpUnread: ['codex-cli'],
    pluginItems: [{
      tool: 'codex-cli',
      plugin: 'doc-kit',
      marketName: 'team',
      source: 'team/plugins',
      items: [{ kind: 'mcp', name: 'tracker-api', description: '', runs: 'npx -y tracker' }],
    }],
  });
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'skills', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const mcpTab = findById(rendered, 'harness-tab-mcp')!;
  assert.equal(findNode(mcpTab, el => el.classList.contains('harness-tab-count')), undefined);
  const unreadMark = findNode(mcpTab, el => el.classList.contains('harness-tab-unread'))!;
  assert.ok(unreadMark, 'unread kind tab renders amber ? badge');
  assert.equal(textOf(unreadMark), '?');
  assert.equal(unreadMark.attrs['aria-hidden'], 'true');
  assert.equal(mcpTab.attrs.title, 'Codex’s MCP servers couldn’t be read.');
  assert.equal(mcpTab.attrs['aria-description'], 'Codex’s MCP servers couldn’t be read.');
});

test('unread Harnesses tab shortens recorded unreadPaths in actual/custom modes and preserves literal $ sequences while kindUnreadText keeps the raw path for Overview', () => {
  const baseHome = makeHome({ managed: ['copilot-cli'], mcpUnread: ['copilot-cli'] });
  const rawPath = '/tmp/h/.copilot/mcp-config.json';
  const rawReason = `${rawPath} could not be read as JSON.`;
  const withUnread = (mode: 'actual' | 'custom', homePath = '/tmp/h', path = rawPath, reason = rawReason): HomeView => ({
    ...baseHome,
    home: homePath,
    mode,
    mcp: { ...baseHome.mcp, unread: ['copilot-cli'], unreadReasons: { 'copilot-cli': reason }, unreadPaths: { 'copilot-cli': path } },
  } as unknown as HomeView);

  app.home = withUnread('actual');
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;
  const actualTab = findById(rendered, 'harness-tab-mcp')!;
  assert.equal(findNode(actualTab, el => el.classList.contains('harness-tab-count')), undefined);
  const actualBadge = findNode(actualTab, el => el.classList.contains('harness-tab-unread'))!;
  assert.equal(textOf(actualBadge), '?');
  assert.equal(actualBadge.attrs['aria-hidden'], 'true');
  assert.equal(actualTab.attrs.title, 'Copilot CLI’s MCP servers couldn’t be read: ~/.copilot/mcp-config.json could not be read as JSON.');
  assert.equal(actualTab.attrs['aria-description'], actualTab.attrs.title);
  assert.equal(actualTab.attrs.title?.includes('/tmp/h'), false);
  // Overview's problemNodes relies on kindUnreadText keeping the raw native path intact.
  assert.equal(kindUnreadText(app.home, 'mcp', 'copilot-cli'), `Copilot CLI’s MCP servers couldn’t be read: ${rawReason}`);

  app.home = withUnread('custom');
  rendered = harnessesPage() as unknown as FakeNode;
  const customTab = findById(rendered, 'harness-tab-mcp')!;
  assert.equal(customTab.attrs.title, 'Copilot CLI’s MCP servers couldn’t be read: …/.copilot/mcp-config.json could not be read as JSON.');
  assert.equal(customTab.attrs['aria-description'], customTab.attrs.title);
  assert.equal(customTab.attrs.title?.includes('/tmp/h'), false);

  // Literal dollar sequence in a display path stays literal (replaceAll uses a function replacement).
  const dollarPath = '/tmp/h/.copilot/$&/mcp-config.json';
  app.home = withUnread('actual', '/tmp/h', dollarPath, `${dollarPath} could not be read as JSON.`);
  rendered = harnessesPage() as unknown as FakeNode;
  const dollarTab = findById(rendered, 'harness-tab-mcp')!;
  assert.equal(dollarTab.attrs.title, 'Copilot CLI’s MCP servers couldn’t be read: ~/.copilot/$&/mcp-config.json could not be read as JSON.');
});

test('Plugins tab matches boxOf disabled rule, shows box.line on locked rows, and says whole-view stop reasons once above the list', () => {
  const makeView = (patch: Partial<PluginsView> = {}): PluginsView => ({
    home: '/home',
    canWrite: true,
    tools: ['claude-cli'],
    clis: { 'claude-cli': true },
    marketplaces: [{
      source: '/market',
      name: 'team',
      kind: 'folder',
      sourceLabel: '/market',
      origins: ['central-knot'],
      readAt: '2026-11-26T00:00:00.000Z',
      plugins: [{ name: 'alpha', description: 'Alpha plugin.' }],
      states: { alpha: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p' } } },
      switches: { alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } },
    }],
    ...patch,
  } as unknown as PluginsView);

  // Home whose record is stopped while plugin view can write: Plugins tab switch follows boxOf (enabled, no second rule).
  resetMarket();
  app.home = makeHome({ managed: ['claude-cli'] });
  app.home.sync.gate = { state: 'stopped', reason: 'Sync record stopped.' };
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  putPageData(market.read, makeView({ canWrite: true }));
  rendered = harnessesPage() as unknown as FakeNode;
  const alphaSw = harnessSwitchId('/market', 'alpha');
  const enabledSw = findById(rendered, alphaSw)!;
  assert.equal('disabled' in enabledSw.attrs, false, 'switch is enabled whenever boxOf leaves box.off undefined');
  assert.equal(findById(rendered, 'harness-plugins-stopped'), undefined);

  // Missing CLI: box.line shows on the row and full box.off stays on hover/aria-description.
  putPageData(market.read, makeView({ canWrite: true, clis: { 'claude-cli': false } }));
  rendered = harnessesPage() as unknown as FakeNode;
  const lockedSw = findById(rendered, alphaSw)!;
  const lockedState = findNode(rendered, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
  assert.equal('disabled' in lockedSw.attrs, true);
  assert.equal(textOf(lockedState), 'No Claude Code command-line tool here');
  assert.match(lockedSw.attrs['aria-description'] ?? '', /command-line tool/);

  // Preview-only home: reason appears once above the list, not repeated on each row, and switches stay disabled with that reason.
  const preview = 'Preview only: changes are off here.';
  putPageData(market.read, makeView({ canWrite: false, reason: preview }));
  rendered = harnessesPage() as unknown as FakeNode;
  const previewNote = findById(rendered, 'harness-plugins-stopped')!;
  const previewSw = findById(rendered, alphaSw)!;
  assert.equal(textOf(previewNote), preview);
  assert.equal(findNode(rendered, el => el.className.split(/\s+/).includes('harness-plugin-state')), undefined);
  assert.equal('disabled' in previewSw.attrs, true);
  assert.equal(previewSw.attrs.title, preview);

  // Whole-view switchProblem: said once above the list.
  const problem = 'Plugins record could not be read.';
  putPageData(market.read, makeView({ canWrite: true, switchProblem: problem }));
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal(textOf(findById(rendered, 'harness-plugins-stopped')), problem);

  // Re-read in flight and failed re-read: Plugins tab keeps its switch and Uninstall… from the last read view (lineBox uses cached view).
  putPageData(market.read, makeView({ canWrite: true }));
  market.read.state = 'reading';
  rendered = harnessesPage() as unknown as FakeNode;
  assert.deepEqual([!!findById(rendered, alphaSw), !!findById(rendered, harnessUninstallId('/market', 'alpha'))], [true, true]);
  failPageData(market.read);
  rendered = harnessesPage() as unknown as FakeNode;
  assert.deepEqual([!!findById(rendered, alphaSw), !!findById(rendered, harnessUninstallId('/market', 'alpha'))], [true, true]);
  resetMarket();
});

const mkMarket = (source: string, name: string, plugins: { name: string; description: string; displayName?: string; version?: string }[], states: Record<string, unknown>, switches: Record<string, unknown>) => ({
  source, name, kind: 'folder', sourceLabel: source, origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z', plugins, states, switches,
});

function pluginsTabFixture(extra: { versions?: Record<string, string>; markets?: unknown[] } = {}) {
  resetMarket();
  drop(() => true);
  app.home = makeHome({
    managed: ['claude-cli'],
    pluginItems: [
      { tool: 'claude-cli', plugin: 'incident.io', marketName: 'anthropic-plugin-directory', listed: false, items: [] },
      { tool: 'claude-cli', plugin: 'shared-tool', marketName: 'private-market', listed: false, items: [] },
      { tool: 'claude-cli', plugin: 'lone-dir', marketName: 'anthropic-plugin-directory', listed: false, items: [] },
    ],
  });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  putPageData(market.read, {
    home: '/home',
    canWrite: true,
    tools: ['claude-cli'],
    clis: { 'claude-cli': true },
    ...(extra.versions ? { versions: extra.versions } : {}),
    marketplaces: [
      mkMarket('/m1', 'team-one', [
        { name: 'shared-tool', description: 'One.' },
        { name: 'kept-off-tool', description: 'Off.' },
        { name: 'stays-tool', description: 'Stays.' },
        { name: 'unread-tool', description: 'Unread.' },
      ], {
        'shared-tool': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p1' } },
        'kept-off-tool': { 'claude-cli': { state: 'installed', version: '1.1.0', path: '/p2', off: true } },
        'stays-tool': { 'claude-cli': { state: 'installed', version: '1.2.0', path: '/p3' } },
        'unread-tool': { 'claude-cli': { state: 'installed', version: '1.3.0', path: '/p4' } },
      }, {
        'shared-tool': { entry: { id: 'e1', source: '/m1', marketName: 'team-one', plugin: 'shared-tool', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } },
        'kept-off-tool': { entry: { id: 'e2', source: '/m1', marketName: 'team-one', plugin: 'kept-off-tool', on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } },
        'stays-tool': { entry: { id: 'e3', source: '/m1', marketName: 'team-one', plugin: 'stays-tool', on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } },
        'unread-tool': { entry: { id: 'e4', source: '/m1', marketName: 'team-one', plugin: 'unread-tool', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'unknown', takes: true } } },
      }),
      mkMarket('/m2', 'team-two', [
        { name: 'shared-tool', description: 'Two.' },
        { name: 'incident-io', description: 'From dir.' },
      ], {
        'shared-tool': { 'claude-cli': { state: 'installed', version: '2.0.0', path: '/p5' } },
        'incident-io': { 'claude-cli': { state: 'installed', version: '3.0.0', path: '/p6', directory: 'incident.io@anthropic-plugin-directory' } },
      }, {
        'shared-tool': { entry: { id: 'e5', source: '/m2', marketName: 'team-two', plugin: 'shared-tool', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } },
        'incident-io': { entry: { id: 'e6', source: '/m2', marketName: 'team-two', plugin: 'incident-io', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } },
      }),
      ...(extra.markets ?? []),
    ],
  } as unknown as PluginsView);
  const draw = () => {
    rendered = harnessesPage() as unknown as FakeNode;
    const rows = findAll(rendered, el => el.className.split(/\s+/).includes('harness-plugin'));
    return { rows, rowOf: (id: string) => rows.find(row => !!findById(row, id))! };
  };
  return { draw };
}

test('Plugins tab switch carries its consequence on title and aria-description while aria-label stays concise', () => {
  const { draw } = pluginsTabFixture();
  try {
    draw();
    const onSw = findById(rendered, harnessSwitchId('/m1', 'shared-tool'))!;
    assert.equal(onSw.attrs['aria-label'], 'shared-tool (team-one) in Claude Code');
    assert.equal(onSw.attrs.title, 'Turns it off in Claude Code, kept installed. Undo turns it on.');
    assert.equal(onSw.attrs['aria-description'], onSw.attrs.title);
    const onPage = findById(rendered, harnessPageId('/m1', 'shared-tool'))!;
    assert.equal(onPage.attrs['aria-label'], 'Open shared-tool (team-one) in Plugin marketplaces');
    const offSw = findById(rendered, harnessSwitchId('/m1', 'kept-off-tool'))!;
    assert.equal(offSw.attrs['aria-label'], 'kept-off-tool in Claude Code');
    assert.equal(offSw.attrs.title, 'Click to turn kept-off-tool on in Claude Code alone. Undo turns it off again.');
    assert.equal(offSw.attrs['aria-description'], offSw.attrs.title);
  } finally { resetMarket(); }
});

test('A tool’s Plugins tab switch is its copy’s own state there, and its Off is that tool’s alone (tool-off): a copy turned off there reads Off, kept installed, and its click turns it on again (let-in)', async () => {
  const { draw } = pluginsTabFixture({
    markets: [mkMarket('/m4', 'team-four', [{ name: 'native-off', description: 'Off by Claude Code’s own switch.' }], {
      'native-off': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/p9', off: true } },
    }, {
      'native-off': { entry: { id: 'e9', source: '/m4', marketName: 'team-four', plugin: 'native-off', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } },
    })],
  });
  try {
    const { rowOf } = draw();
    const onSw = findById(rendered, harnessSwitchId('/m1', 'shared-tool'))!, offSw = findById(rendered, harnessSwitchId('/m4', 'native-off'))!;
    const offState = findNode(rowOf(harnessSwitchId('/m4', 'native-off')), el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.deepEqual([onSw.attrs['aria-checked'], offSw.attrs['aria-checked'], offSw.attrs.title, textOf(offState), offState.attrs.title],
      ['true', 'false', 'Click to turn native-off on in Claude Code. Undo turns it off again.', 'Off, kept installed', 'Off in Claude Code: still installed at 0.4.1, with its data and settings.']);
    turnedPlugins.length = 0;
    onSw.click();
    offSw.click();
    await turnsAsked(2);
    assert.deepEqual(turnedPlugins, [['/m1', 'shared-tool', 'tool-off', 'claude-cli'], ['/m4', 'native-off', 'let-in', 'claude-cli']]);
  } finally { drop(() => true); resetMarket(); }
});

test('Copilot CLI’s Plugins tab switch on a copy it loads live from the marketplace’s folder says that folder stays when it is turned off', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['copilot-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  putPageData(market.read, { home: '/home', canWrite: true, tools: ['copilot-cli'], clis: { 'copilot-cli': true }, marketplaces: [mkMarket('/m5', 'team-five', [{ name: 'live-kit', description: 'Live.' }], {
    'live-kit': { 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/m5/plugins/live-kit', live: true } },
  }, {
    'live-kit': { entry: { id: 'e5', source: '/m5', marketName: 'team-five', plugin: 'live-kit', on: true, except: [] }, tools: { 'copilot-cli': { wanted: true, has: 'whole', takes: true } } },
  })] } as unknown as PluginsView);
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, harnessSwitchId('/m5', 'live-kit'))!.attrs.title, 'Turns it off in Copilot CLI; its marketplace folder stays in place. Undo turns it on.');
  } finally { drop(() => true); resetMarket(); }
});

test('Pi’s Plugins tab switch is the plugin’s box in Pi, which takes no plugins: ticked, its Off is Pi’s alone (tool-off)', async () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['pi-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'pi-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
    marketplaces: [{
      ...mkMarket('/m1', 'team', [{ name: 'pi-kit', description: 'Two skills.', version: '1.0.0' }], { 'pi-kit': {} }, {
        'pi-kit': { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'pi-kit', on: true, except: [] }, tools: { 'pi-cli': { wanted: true, has: 'items', takes: true } } },
      }),
      items: { 'pi-kit': { lines: [{ kind: 'skill', key: 'kit-a', name: 'kit-a', state: 'on' }, { kind: 'skill', key: 'kit-b', name: 'kit-b', state: 'on' }], on: { 'pi-cli': 2 }, of: { 'pi-cli': 2 }, ready: false } },
    }],
  } as unknown as PluginsView);
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    const sw = findById(rendered, harnessSwitchId('/m1', 'pi-kit'))!;
    assert.deepEqual([sw.attrs['aria-checked'], sw.attrs.title], ['true', 'Click to turn pi-kit’s items off in Pi. Undo restores what was on.']);
    turnedPlugins.length = 0;
    sw.click();
    await turnsAsked(1);
    assert.deepEqual(turnedPlugins, [['/m1', 'pi-kit', 'tool-off', 'pi-cli']]);
  } finally { drop(() => true); resetMarket(); }
});

test('A closed skill row acts directly on a Copilot skill, opens details for a disabled plugin without changing siblings, and shows Claude Code’s whole-only state', async () => {
  const docKit = (off: boolean) => ({ tool: 'copilot-cli', plugin: 'doc-kit', source: '/m', marketName: 'team', version: '1.0.0', off, listed: true,
    items: [{ kind: 'skill', name: 'pdf-reader', description: 'Reads PDFs.' }, { kind: 'skill', name: 'pdf-writer', description: 'Writes PDFs.' }] });
  const helper = { tool: 'claude-cli', plugin: 'release-helper', source: '/m', marketName: 'team', version: '1.0.0', off: false, listed: true, items: [{ kind: 'skill', name: 'release-notes', description: 'Notes.' }] };
  const asked: unknown[][] = [];
  const api = (globalThis as unknown as { window: { centralKnot: Record<string, unknown> } }).window.centralKnot;
  const stubbed = { setPluginSkill: async (...args: unknown[]) => { asked.push(['skill', ...args.slice(2, 6)]); return { reports: [{ tool: args[4], outcome: args[5] ? 'skill-on' : 'skill-off', changed: true, message: '', runs: [] }] }; },
    setPluginOn: async (...args: unknown[]) => { asked.push(['whole', ...args.slice(2, 5)]); return { reports: [] }; } };
  Object.assign(api, stubbed);
  const switchOf = (key: string) => findNode(findNode(rendered, el => el.attrs['data-key'] === key)!, el => el.attrs.role === 'switch');
  // Until main was asked as often as expected, then a little longer, so a step asked after them would be seen too.
  const ran = async (count: number) => { for (let i = 0; i < 200 && asked.length + turnedPlugins.length < count; i++) await new Promise(done => setTimeout(done, 10)); await new Promise(done => setTimeout(done, 100)); };
  try {
    // A disabled plugin needs review. No sibling is switched off to force a one-skill result.
    for (const [off, expected] of [[false, [['skill', 'doc-kit', 'pdf-reader', 'copilot-cli', false]]],
      [true, []]] as const) {
      drop(() => true);
      asked.length = 0;
      turnedPlugins.length = 0;
      app.home = makeHome({ managed: ['claude-cli', 'copilot-cli'], pluginItems: [docKit(off), helper] });
      Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'skills', visit: off ? 902 : 901, busy: undefined, outcome: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
      rendered = harnessesPage() as unknown as FakeNode;
      const sw = off ? findById(rendered, 'switch-skills-doc-kit@team/pdf-reader')! : switchOf('skills-doc-kit@team/pdf-reader')!;
      if (off) assert.deepEqual([sw.dataset.state, textOf(sw)], ['off', 'OffReview…']);
      else assert.equal(sw.attrs['aria-checked'], 'true');
      sw.click();
      await ran(expected.length);
      if (off) assert.equal(findNode(harnessesPage(), el => el.attrs['data-key'] === 'skills-doc-kit@team/pdf-reader')?.attrs['aria-expanded'], 'true');
      assert.deepEqual([...asked, ...turnedPlugins.map(args => ['plugin', ...args])], expected, off ? 'On, with the plugin off there' : 'Off');
    }
    Object.assign(app, { harness: 'claude-cli', visit: 903 });
    rendered = harnessesPage() as unknown as FakeNode;
    const row = findNode(rendered, el => el.attrs['data-key'] === 'skills-release-helper@team/release-notes')!;
    assert.deepEqual([switchOf('skills-release-helper@team/release-notes'), textOf(findNode(row, el => el.classList.contains('tab-state'))!)], [undefined, 'On']);
  } finally { for (const name of Object.keys(stubbed)) delete api[name]; drop(() => true); }
});

test('Plugins tab shows stays, unknown and stuck/held state lines with an accessible info mark carrying the full reason', () => {
  // Anthropic Directory installs are stuck (cantUninstall -> FROM_DIRECTORY): on shows 'Can’t be turned off here', off shows 'Off, kept installed · can’t be changed here'.
  const { draw } = pluginsTabFixture({
    markets: [mkMarket('/m3', 'dir-off', [{ name: 'dir-off-tool', description: 'Off dir.' }], {
      'dir-off-tool': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p7', off: true, directory: 'dir.off@anthropic-plugin-directory' } },
    }, {
      'dir-off-tool': { entry: { id: 'e7', source: '/m3', marketName: 'dir-off', plugin: 'dir-off-tool', on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } },
    })],
  });
  try {
    const { rowOf } = draw();
    const staysState = findNode(rowOf(harnessPageId('/m1', 'stays-tool')), el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(staysState), 'Still installed');
    assert.match(staysState.attrs.title ?? '', /The plugin is off/);

    const unreadState = findNode(rowOf(harnessPageId('/m1', 'unread-tool')), el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(unreadState), 'Can’t be read now');
    assert.match(unreadState.attrs.title ?? '', /record of its plugins can’t be read now/);

    const stuckOnRow = rowOf(harnessPageId('/m2', 'incident-io'));
    const stuckOnState = findNode(stuckOnRow, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(stuckOnState), 'Can’t be turned off here');
    const stuckOnMark = findById(stuckOnRow, 'harness-plugin-why-team-two-incident-io')!;
    const stuckOnCard = findById(stuckOnRow, 'harness-plugin-why-team-two-incident-io-card')!;
    assert.equal(stuckOnMark.classList.contains('info-mark'), true);
    assert.match(textOf(stuckOnCard), /Anthropic Directory.*\/plugin/);

    const stuckOffRow = rowOf(harnessPageId('/m3', 'dir-off-tool'));
    const stuckOffState = findNode(stuckOffRow, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(stuckOffState), 'Off, kept installed · can’t be changed here');
    const stuckOffMark = findById(stuckOffRow, 'harness-plugin-why-dir-off-dir-off-tool')!;
    const stuckOffCard = findById(stuckOffRow, 'harness-plugin-why-dir-off-dir-off-tool-card')!;
    assert.equal(stuckOffMark.classList.contains('info-mark'), true);
    assert.match(textOf(stuckOffCard), /Anthropic Directory.*\/plugin/);

    assert.equal(findNode(rowOf(harnessPageId('/m1', 'kept-off-tool')), el => el.classList.contains('info-mark')), undefined);
  } finally { resetMarket(); }
});

test('Plugins tab names the marketplace on row, question, switch and Its page whenever another listed catalog shares the title, even with only one installed', () => {
  const { draw } = pluginsTabFixture();
  try {
    // Uninstall team-two's copy so only team-one's shared-tool is installed while both catalogs still list shared-tool.
    market.view!.marketplaces[1]!.states['shared-tool']!['claude-cli'] = { state: 'not-installed' };
    const { rowOf } = draw();
    const row = rowOf(harnessPageId('/m1', 'shared-tool'));
    assert.equal(textOf(findNode(row, el => el.className.split(/\s+/).includes('harness-plugin-market'))), ' · team-one');
    assert.equal(findById(row, harnessSwitchId('/m1', 'shared-tool'))!.attrs['aria-label'], 'shared-tool (team-one) in Claude Code');
    assert.equal(findById(row, harnessPageId('/m1', 'shared-tool'))!.attrs['aria-label'], 'Open shared-tool (team-one) in Plugin marketplaces');
    assert.equal(findNode(rowOf(harnessPageId('/m1', 'kept-off-tool')), el => el.className.split(/\s+/).includes('harness-plugin-market')), undefined);

    const detail = { skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true, installed: { 'claude-cli': { skills: [], commands: [], agents: [], instructions: [], version: '1.0.0' } } };
    market.details.set('/m1\u0000shared-tool', { reading: false, value: detail as never });
    market.asking = '/m1\u0000shared-tool\u0000claude-cli';
    const { rowOf: rowAfterAsk } = draw();
    const sharedAsk = findNode(rowAfterAsk(harnessPageId('/m1', 'shared-tool')), el => el.className.split(/\s+/).includes('uninstall-ask'))!;
    assert.match(textOf(sharedAsk), /^Uninstall shared-tool \(team-one\) from Claude Code\?/);

    market.details.set('/m1\u0000kept-off-tool', { reading: false, value: detail as never });
    market.asking = '/m1\u0000kept-off-tool\u0000claude-cli';
    const { rowOf: rowUniqueAsk } = draw();
    const uniqueAsk = findNode(rowUniqueAsk(harnessPageId('/m1', 'kept-off-tool')), el => el.className.split(/\s+/).includes('uninstall-ask'))!;
    assert.match(textOf(uniqueAsk), /^Uninstall kept-off-tool from Claude Code\?/);
  } finally { resetMarket(); }
});

test('Plugins tab deduplicates real installed identities and filters the unlisted notice by real installId', () => {
  const { draw } = pluginsTabFixture({
    markets: [{
      source: '/m3', name: 'team-mirror', kind: 'folder', sourceLabel: '/m3', origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z',
      plugins: [{ name: 'incident-io', description: 'Mirror of same directory install.' }],
      states: { 'incident-io': { 'claude-cli': { state: 'installed', version: '3.0.0', path: '/p6', directory: 'incident.io@anthropic-plugin-directory' } } },
      switches: { 'incident-io': { entry: { id: 'e7', source: '/m3', marketName: 'team-mirror', plugin: 'incident-io', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } },
    }],
  });
  try {
    const { rows } = draw();
    const incidentRows = rows.filter(row => textOf(row).includes('incident-io'));
    assert.equal(incidentRows.length, 1, 'two catalogs matching one Anthropic Directory install must produce one row');
    const unlistedText = textOf(findById(rendered, 'harness-plugins-unlisted'));
    assert.doesNotMatch(unlistedText, /incident\.io/);
    assert.match(unlistedText, /shared-tool \(private-market\)/);
    assert.match(unlistedText, /lone-dir \(anthropic-plugin-directory\)/);
  } finally { resetMarket(); }
});

test('Plugins tab places the switch first in DOM order and styles Its page as an accent link (.btn.link.small) grouped right after Uninstall…', () => {
  const { draw } = pluginsTabFixture();
  try {
    const { rowOf } = draw();
    const sharedRow = rowOf(harnessPageId('/m1', 'shared-tool'));
    const pageBtn = findById(sharedRow, harnessPageId('/m1', 'shared-tool'))!;
    const uninstallBtn = findById(sharedRow, harnessUninstallId('/m1', 'shared-tool'))!;
    const onSw = findById(sharedRow, harnessSwitchId('/m1', 'shared-tool'))!;
    assert.ok(pageBtn.className.split(/\s+/).includes('link'), `Its page should use link variant, got: ${pageBtn.className}`);
    assert.equal(pageBtn.className.split(/\s+/).includes('ghost'), false);
    const direct = sharedRow.children as FakeNode[];
    assert.equal(direct[0]?.classList.contains('harness-plugin-switch'), true, 'switch slot comes first');
    assert.ok(direct[0]?.contains(onSw), 'switch lives in leading switch slot');
    const actions = direct.find(el => el.classList.contains('harness-plugin-actions'))!;
    const actionKids = actions.children as FakeNode[];
    assert.ok(actionKids.indexOf(uninstallBtn) < actionKids.indexOf(pageBtn), 'order inside actions must be uninstall, Its page');
  } finally { resetMarket(); }
});

test('Plugins tab shows live waiting and running clicks on rows and describes their disabled switches', () => {
  const { draw } = pluginsTabFixture();
  try {
    clickList.turns.push(
      { state: 'running', run: { place: 'plugins:claude-cli', lastAt: 0 }, place: 'claude-cli', work: async () => {}, source: '/m1', plugin: 'shared-tool', what: 'keep-out', tool: 'claude-cli', said: { waiting: 'Waiting to turn off in Claude Code', running: 'Turning off in Claude Code…' } } as never,
      { state: 'waiting', run: { place: 'plugins:claude-cli', lastAt: 0 }, place: 'claude-cli', work: async () => {}, source: '/m1', plugin: 'kept-off-tool', what: 'let-in', tool: 'claude-cli', said: { waiting: 'Waiting to turn on in Claude Code', running: 'Turning on in Claude Code…' } } as never,
    );
    const { rowOf } = draw();
    const runningClick = findNode(rowOf(harnessPageId('/m1', 'shared-tool')), el => el.attrs['data-click'] === 'running')!;
    const waitingClick = findNode(rowOf(harnessPageId('/m1', 'kept-off-tool')), el => el.attrs['data-click'] === 'waiting')!;
    assert.equal(textOf(runningClick), 'Turning off in Claude Code…');
    assert.equal(textOf(waitingClick), 'Waiting to turn on in Claude Code');
    assert.equal(findById(rendered, harnessSwitchId('/m1', 'shared-tool'))!.attrs.title, 'Turning off in Claude Code…');
    assert.equal(findById(rendered, harnessSwitchId('/m1', 'kept-off-tool'))!.attrs.title, 'Waiting to turn on in Claude Code');
  } finally {
    drop(() => true);
    resetMarket();
  }
});

test('tool page tabs keep full labels and unsupported kinds carry their capability reason on hover', () => {
  app.home = makeHome({ managed: ALL_SIX });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;
  const tabLabels = findAll(rendered, el => el.className.split(/\s+/).includes('harness-tab')).map(el => textOf(el));
  assert.deepEqual(tabLabels, ['Skills', 'MCP servers', 'Agents', 'Instructions', 'Plugins', 'About']);
  assert.equal(findById(rendered, 'harness-back'), undefined, 'breadcrumb removed');
  assert.equal(findById(rendered, 'harness-picker'), undefined, 'header select picker removed');

  app.harness = 'antigravity-cli';
  rendered = harnessesPage() as unknown as FakeNode;
  const agAgents = findById(rendered, 'harness-tab-agents')!;
  assert.equal(agAgents.classList.contains('harness-tab-none'), true);
  assert.equal(agAgents.attrs.title, 'Central Knot doesn’t handle agents for Antigravity.');

  app.harness = 'pi-cli';
  rendered = harnessesPage() as unknown as FakeNode;
  const piPlugins = findById(rendered, 'harness-tab-plugins')!;
  assert.equal(piPlugins.classList.contains('harness-tab-none'), true);
  assert.equal(piPlugins.attrs.title, 'Pi takes a plugin’s items, not the plugin');
});

test('a tool’s Plugins tab offers a plugin’s pending Update in that tool alone, beside Uninstall…', async () => {
  resetMarket();
  drop(() => true);
  updatedIn.length = 0;
  app.home = makeHome({ managed: ['claude-cli', 'copilot-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const both = { 'claude-cli': { wanted: true, has: 'whole', takes: true }, 'copilot-cli': { wanted: true, has: 'whole', takes: true } };
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['claude-cli', 'copilot-cli'], clis: { 'claude-cli': true, 'copilot-cli': true },
    marketplaces: [mkMarket('/m1', 'team', [{ name: 'stale', description: 'Behind in both.', version: '2.0.0', folder: '/m1/plugins/stale' } as never, { name: 'fresh', description: 'Up to date.', version: '1.0.0', folder: '/m1/plugins/fresh' } as never], {
      stale: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/s1' }, 'copilot-cli': { state: 'installed', version: '1.0.0', path: '/s2' } },
      fresh: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/f1' } },
    }, {
      stale: { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'stale', on: true, except: [] }, tools: both },
      fresh: { entry: { id: 'e2', source: '/m1', marketName: 'team', plugin: 'fresh', on: true, except: [] }, tools: both },
    })],
  } as unknown as PluginsView);
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    const rows = findAll(rendered, el => el.className.split(/\s+/).includes('harness-plugin'));
    const staleRow = rows.find(row => !!findById(row, harnessPageId('/m1', 'stale')))!;
    const update = findById(staleRow, 'harness-plugin-update-stale@team')!;
    assert.deepEqual([textOf(update), update.attrs.title], ['Update to 2.0.0 in Claude Code', 'Updates it in Claude Code now. An update can’t be undone.']);
    const actions = findNode(staleRow, el => el.classList.contains('harness-plugin-actions'))!.children as FakeNode[];
    assert.equal(actions.indexOf(update) + 1, actions.indexOf(findById(staleRow, harnessUninstallId('/m1', 'stale'))!), 'Update sits right before Uninstall…');
    assert.equal(findById(rows.find(row => !!findById(row, harnessPageId('/m1', 'fresh')))!, 'harness-plugin-update-fresh@team'), undefined, 'an up-to-date plugin offers none');
    update.onclick!({ stopPropagation() {} });
    for (let round = 0; round < 20; round++) await new Promise(done => setImmediate(done));
    assert.deepEqual(updatedIn, [['claude-cli']], 'Copilot CLI’s copy, behind too, is left for its own tab');
  } finally { resetMarket(); }
});

test('Harnesses Plugins tab shows Update to <target> in <tool> when a known newer release exists (folder or cached external manifest), and keeps generic Update in <tool> for same-version content refreshes or unknown version, and the Library where its items come too', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const whole = { 'claude-cli': { wanted: true, has: 'whole', takes: true } };
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [{ ...mkMarket('/m1', 'team', [
      { name: 'ext-ver', description: 'External newer manifest.', version: '0.4.1' } as never,
      { name: 'same-ver', description: 'Same version, changed content.', version: '1.0.0', folder: '/m1/plugins/same-ver' } as never,
      { name: 'no-ver', description: 'Unknown installed version.', version: '2.0.0', folder: '/m1/plugins/no-ver' } as never,
      { name: 'mixed-ver', description: 'Behind, with an item placed alone here waiting too.', version: '0.5.0', folder: '/m1/plugins/mixed-ver' } as never,
    ], {
      'ext-ver': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/e1' } },
      'same-ver': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/s1' } },
      'no-ver': { 'claude-cli': { state: 'installed', path: '/n1' } },
      'mixed-ver': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/m1i' } },
    }, {
      'ext-ver': { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'ext-ver', on: true, except: [] }, tools: whole },
      'same-ver': { entry: { id: 'e2', source: '/m1', marketName: 'team', plugin: 'same-ver', on: true, except: [] }, tools: whole },
      'no-ver': { entry: { id: 'e3', source: '/m1', marketName: 'team', plugin: 'no-ver', on: true, except: [] }, tools: whole },
      // An item placed alone in Claude Code before the install, its mark kept (the promotion couldn't settle): Claude Code's own
      // ops are the whole plugin's update and its items' (pluginparts.ts updateOps), so its label keeps the Library.
      'mixed-ver': { entry: { id: 'e4', source: '/m1', marketName: 'team', plugin: 'mixed-ver', on: true, except: [], alone: { 'claude-cli': ['skill:s'] } }, tools: whole },
    }), items: { 'mixed-ver': { lines: [{ kind: 'skill', key: 's', name: 's', state: 'update', on: true, except: [] }], on: {}, of: {}, ready: true } } }],
  } as unknown as PluginsView);
  const diffDetail = (version: string | undefined) => ({
    offered: true, version, onlyInstructions: false,
    skills: [{ name: 's', path: 'skills/s/SKILL.md', text: 'new body' }], commands: [], agents: [], mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, hooks: [], hooksByTool: {}, instructions: [],
    installed: { 'claude-cli': { skills: [{ name: 's', path: 'skills/s/SKILL.md', text: 'old body' }], commands: [], agents: [], instructions: [] } },
  });
  market.details.set(pluginKey('/m1', 'ext-ver'), { reading: false, value: diffDetail('0.5.0') as never });
  market.details.set(pluginKey('/m1', 'same-ver'), { reading: false, value: diffDetail('1.0.0') as never });
  market.details.set(pluginKey('/m1', 'no-ver'), { reading: false, value: diffDetail('2.0.0') as never });
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-ext-ver@team')), 'Update to 0.5.0 in Claude Code');
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-same-ver@team')), 'Update in Claude Code');
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-no-ver@team')), 'Update in Claude Code');
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-mixed-ver@team')), 'Update in Claude Code and the Library', 'a mixed update keeps its scope: the version label is for a whole-only update');
  } finally { resetMarket(); }
});

test('Plugins tab puts switches first with placeholder slot when a row has no controllable switch', () => {
  const { draw } = pluginsTabFixture();
  try {
    const { rowOf } = draw();
    const sharedRow = rowOf(harnessPageId('/m1', 'shared-tool'));
    const direct = sharedRow.children as FakeNode[];
    assert.equal(direct[0]?.classList.contains('harness-plugin-switch'), true, 'switch slot first in DOM order');
    assert.equal(findById(direct[0]!, harnessSwitchId('/m1', 'shared-tool'))?.attrs.role, 'switch');
    assert.equal(direct[1]?.classList.contains('harness-plugin-text'), true, 'plugin name adjacent to switch');
    assert.equal(direct[2]?.classList.contains('harness-plugin-actions'), true, 'actions grouped at the right end');
    const actionKids = direct[2]!.children as FakeNode[];
    assert.deepEqual(actionKids.map(el => el.attrs.id), [harnessUninstallId('/m1', 'shared-tool'), harnessPageId('/m1', 'shared-tool')]);
    // A row with no controllable switch (lineBox returns 'unlisted' -> own undefined) keeps a leading aria-hidden placeholder slot.
    const m1 = market.view!.marketplaces[0]!;
    let seq = 0;
    m1.name = '';
    Object.defineProperty(m1, 'source', { configurable: true, get: () => `/unlisted-${++seq}` });
    const noSwitchRow = draw().rows.find(row => textOf(row).includes('shared-tool'))!;
    const noSwitchSlot = (noSwitchRow.children as FakeNode[])[0]!;
    assert.equal(noSwitchSlot.classList.contains('harness-plugin-switch'), true, 'row without switch keeps leading slot');
    assert.equal(noSwitchSlot.attrs['aria-hidden'], 'true', 'empty switch placeholder slot is aria-hidden');
    assert.equal(noSwitchSlot.children.length, 0, 'empty switch placeholder has no switch child');
  } finally { resetMarket(); }
});

test('partsOf derives count hover parts from tally row facts without subtraction, including folded plugin rows and Off kept copies', () => {
  const skill = (key: string, overrides: Record<string, unknown> = {}) => ({
    key, name: key, description: '', on: false, copies: {}, except: [], cannot: {}, edited: [],
    ...overrides,
  });
  const copy = { hash: 'h1', directory: '/home/s', rootLabel: '~/.claude/skills' };
  const viaLoad = (from: HarnessId) => ({ folder: 'v', name: 'v', skillFile: '/home/v/SKILL.md', switchedOff: false, in: from });

  // Zero and all-on return empty string.
  const emptyHome = makeHome({ managed: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] });
  assert.equal(partsOf(tally(emptyHome, 'skills', 'claude-cli')), '');

  const allOnHome = makeHome({
    managed: ['pi-cli'],
    mcp: [skill('docs', { on: true, copies: { 'pi-cli': copy } })],
  });
  assert.equal(partsOf(tally(allOnHome, 'mcp', 'pi-cli')), '');

  // Mix of on, found (not in library), standalone plugin row, folded plugin row (no own copy, item.plugin set),
  // AND an Off library item with a kept own copy + an On item kept out via except (neither may be called "found, not added").
  const mixedHome = makeHome({
    managed: ['claude-cli', 'codex-cli', 'opencode-cli'],
    skills: [
      skill('on-one', { on: true, copies: { 'claude-cli': copy } }),
      skill('found-one', { on: false, copies: { 'claude-cli': copy } }),
      skill('folded-plug', { on: true, copies: { 'codex-cli': copy }, plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team' } } }),
      skill('off-kept', { on: false, copies: { 'claude-cli': copy } }),
      skill('except-kept', { on: true, except: ['claude-cli'], copies: { 'claude-cli': copy } }),
      skill('on-unapplied', { on: true, copies: { 'claude-cli': copy } }),
      skill('codex-switched-off', { on: true, copies: { 'codex-cli': copy }, switchedOff: ['codex-cli'] }),
      skill('via-disabled', { on: true, copies: { 'claude-cli': copy }, loads: { 'opencode-cli': { ...viaLoad('claude-cli'), switchedOff: true } }, switchedOff: ['opencode-cli'] }),
      skill('via-claude', { on: true, copies: { 'claude-cli': copy }, loads: { 'opencode-cli': viaLoad('claude-cli') } }),
      skill('via-codex', { on: true, copies: { 'codex-cli': copy }, loads: { 'opencode-cli': viaLoad('codex-cli') } }),
      skill('oc-own', { on: true, copies: { 'opencode-cli': copy } }),
      skill('oc-found', { on: false, copies: { 'opencode-cli': copy } }),
    ],
    skillsLibrary: {
      'on-one': { key: 'on-one', name: 'on-one', on: true, except: [], applied: { 'claude-cli': 'h1' } },
      'on-unapplied': { key: 'on-unapplied', name: 'on-unapplied', on: true, except: [], applied: {} },
      'codex-switched-off': { key: 'codex-switched-off', name: 'codex-switched-off', on: true, except: [], applied: { 'codex-cli': 'h1' } },
      'via-disabled': { key: 'via-disabled', name: 'via-disabled', on: true, except: [], applied: { 'claude-cli': 'h1' } },
      'folded-plug': { key: 'folded-plug', name: 'folded-plug', on: true, except: [], applied: { 'codex-cli': 'h1' } },
      'off-kept': { key: 'off-kept', name: 'off-kept', on: false, except: [], applied: {} },
      'except-kept': { key: 'except-kept', name: 'except-kept', on: true, except: ['claude-cli'], applied: {} },
      'via-claude': { key: 'via-claude', name: 'via-claude', on: true, except: [], applied: { 'claude-cli': 'h1' } },
      'via-codex': { key: 'via-codex', name: 'via-codex', on: true, except: [], applied: { 'codex-cli': 'h1' } },
      'oc-own': { key: 'oc-own', name: 'oc-own', on: true, except: [], applied: { 'opencode-cli': 'h1' } },
    },
    pluginItems: [{
      tool: 'claude-cli', plugin: 'kit', marketName: 'team', source: 'team/kit',
      items: [{ kind: 'skill', name: 'standalone-plug', description: '' }],
    }],
  });
  const claudeTally = tally(mixedHome, 'skills', 'claude-cli');
  // 4 on (on-one, on-unapplied, via-disabled, via-claude) + 1 found + 2 off or kept out (off-kept, except-kept) + 2 from plugins = 9 (sums to total).
  assert.equal(claudeTally.total, 9);
  assert.equal(partsOf(claudeTally), '4 on · 1 found, not added · 2 off or kept out · 2 from plugins');
  assert.doesNotMatch(partsOf(claudeTally), /\bsynced\b/);

  // Tool's own switched-off state (Codex settings) is counted as off, never as on; sums to 3 (folded-plug + via-codex on, codex-switched-off off).
  const codexTally = tally(mixedHome, 'skills', 'codex-cli');
  assert.equal(codexTally.total, 3);
  assert.equal(partsOf(codexTally), '2 on · 1 off or kept out');

  // Disabled shared-folder load on OpenCode counts as off, not "read from"; sums to 5 (1 on, 1 found, 1 off, 2 via).
  const ocTally = tally(mixedHome, 'skills', 'opencode-cli');
  assert.equal(ocTally.total, 5);
  assert.equal(partsOf(ocTally), '1 on · 1 found, not added · 1 off or kept out · 2 read from other tools’ skills folders');

  // Single via owner alone (OpenCode reading Claude Code's skills folder).
  const viaOnlyHome = makeHome({
    managed: ['claude-cli', 'opencode-cli'],
    skills: [skill('shared-a', { on: true, copies: { 'claude-cli': copy }, loads: { 'opencode-cli': viaLoad('claude-cli') } })],
    skillsLibrary: { 'shared-a': { key: 'shared-a', name: 'shared-a', on: true, except: [], applied: { 'claude-cli': 'h1' } } },
  });
  assert.equal(partsOf(tally(viaOnlyHome, 'skills', 'opencode-cli')), '1 read from Claude Code’s skills folder');

  // Exported readProblems and detectionLine cover missing vs restricted skills and Version unknown.
  const missingSnap = { harness: 'claude-cli', detection: 'Installed', probe: { version: '2.1.0' }, discovery: 'missing', issues: ['No user-wide skills folder found.'] } as never;
  const restrictedSnap = { harness: 'claude-cli', detection: 'Version unknown', probe: { detail: 'Version probe failed.' }, app: { name: 'Claude desktop', version: '4.1.0', carries: 'Code tab', carriedVersion: '2.1.0' }, discovery: 'restricted', issues: ['~/.claude/skills: folder could not be read.'] } as never;
  assert.deepEqual(readProblems(missingSnap), []);
  assert.deepEqual(readProblems(restrictedSnap), ['~/.claude/skills: folder could not be read.']);
  assert.equal(detectionLine(restrictedSnap, mixedHome), 'Version unknown; Claude desktop 4.1.0 (Code tab 2.1.0)');
});

test('Harnesses opens the first installed tool with a strip of installed buttons, unified tabs, bar read-problem control, Caught up, left-out page, Cowork and clean zero-tools state', () => {
  const copy = { hash: 'h1', directory: '/home/.claude/skills/s1', rootLabel: '~/.claude/skills', folder: 's1', lines: 3, modified: '2026-10-01T00:00:00Z', summary: '', writable: true };
  const viaLoad = { folder: 's1', name: 's1', skillFile: '/home/.claude/skills/s1/SKILL.md', in: 'claude-cli' as HarnessId, switchedOff: false };
  app.home = {
    ...makeHome({
      managed: ['claude-cli', 'copilot-cli', 'opencode-cli'],
      leftOut: ['codex-cli'],
      missing: ['pi-cli', 'antigravity-cli'],
      mcpUnread: ['claude-cli'],
      mcpUnreadReasons: { 'claude-cli': 'Invalid JSON in .claude.json.' },
      pluginRecordsUnread: ['claude-cli'],
      skills: [
        { key: 's1', name: 's1', description: '', on: true, copies: { 'claude-cli': copy }, loads: { 'opencode-cli': viaLoad }, except: [], cannot: {}, edited: [] },
        { key: 's2', name: 's2', description: '', on: false, copies: { 'claude-cli': copy }, except: [], cannot: {}, edited: [] },
      ],
      skillsLibrary: { s1: { key: 's1', name: 's1', on: true, except: [], applied: { 'claude-cli': 'h1' } } },
      snapshots: [
        { harness: 'claude-cli', root: '/home/.claude', discovery: 'found', detection: 'Installed', probe: { version: '', detail: '' }, app: { name: 'Claude desktop', version: '4.16336.0', carries: 'Code tab', carriedVersion: '2.1.317' }, skills: [], issues: [] },
        { harness: 'copilot-cli', root: '/home/.copilot', discovery: 'restricted', detection: 'Installed', probe: { version: '1.0.114', detail: '' }, skills: [], issues: ['~/.copilot/skills: folder could not be read.'] },
        { harness: 'codex-cli', root: '/home/.codex', discovery: 'found', detection: 'Installed', probe: { version: '0.171.0', detail: '' }, skills: [], issues: [] },
        { harness: 'opencode-cli', root: '/home/.config/opencode', discovery: 'found', detection: 'Installed', probe: { version: '1.19.6', detail: '' }, skills: [], issues: [] },
        { harness: 'pi-cli', root: '/home/.pi/agent', discovery: 'missing', detection: 'Not found', probe: { detail: '' }, skills: [], issues: [] },
        { harness: 'antigravity-cli', root: '/home/.gemini/config', discovery: 'missing', detection: 'Not found', probe: { detail: '' }, skills: [], issues: [] },
      ],
    }),
    sync: {
      present: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'],
      managed: ['claude-cli', 'copilot-cli', 'opencode-cli'],
      leftOut: ['codex-cli'],
      writes: {},
      caughtUp: [{ of: 'skills', item: 's1', harness: 'copilot-cli', outcome: 'written', message: '' }],
      arrived: [],
      access: { allowed: true },
      gate: { state: 'needs-resume', reason: 'Sync was paused.' },
    },
  } as unknown as HomeView;
  Object.assign(app, { page: 'harnesses', harness: undefined, harnessTab: 'skills', busy: undefined, outcome: { page: 'harnesses', text: 'Kept.' }, instructions: { state: 'ready', data: [], gen: 0 } });
  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    // 1. Opens first installed tool directly with strip of ONLY installed tools (ordinary buttons, aria-current, no tablist/cards).
    assert.equal(app.harness, 'claude-cli');
    assert.equal(findNode(rendered, el => el.classList.contains('harness-cards')), undefined, 'six-card list removed');
    const strip = findNode(rendered, el => el.classList.contains('harness-strip'))!;
    assert.ok(strip, 'tool strip renders');
    assert.notEqual(strip.attrs.role, 'tablist', 'strip is ordinary buttons, not a tablist');
    const segs = findAll(strip, el => el.classList.contains('harness-seg'));
    assert.deepEqual(segs.map(el => el.attrs.id), ['harness-claude-cli', 'harness-copilot-cli', 'harness-codex-cli', 'harness-opencode-cli'], 'only installed tools in byToolOrder');
    assert.equal(segs[0]!.attrs['aria-current'], 'true');
    assert.equal(segs[0]!.attrs.role, undefined);
    assert.equal((segs[0] as FakeNode & { onkeydown?: unknown }).onkeydown, undefined, 'no custom arrow-key handler blocking Alt+Left/Right');
    // Busy disables unselected strip segments while keeping the selected one enabled.
    app.busy = 'Working…';
    const busyTree = harnessesPage() as unknown as FakeNode;
    assert.equal('disabled' in findById(busyTree, 'harness-claude-cli')!.attrs, false);
    assert.equal('disabled' in findById(busyTree, 'harness-copilot-cli')!.attrs, true);
    app.busy = undefined;
    rendered = harnessesPage() as unknown as FakeNode;
    // Never "<Tool> Installed" when version is empty; left-out keeps detection & folder hover.
    assert.equal(segs[0]!.attrs.title?.includes('Claude Code Installed'), false, `must never say Installed: ${segs[0]!.attrs.title}`);
    assert.ok(segs[2]!.classList.contains('harness-seg-out'), 'left-out segment carries left-out class');
    assert.ok(findNode(segs[2]!, el => el.classList.contains('harness-seg-out-mark')), 'left-out segment carries a quiet mark');
    assert.equal(segs[2]!.attrs['aria-description'], 'Left out');
    assert.match(segs[2]!.attrs.title ?? '', /Codex 0\.171\.0.*\.codex/, 'left-out segment keeps detection and folder hover');
    assert.match(segs[1]!.attrs.title ?? '', /1 read problem, on About/, 'read problem tool carries warning in strip hover');

    // 2. Tabs row has Managed switch (no (?)) with shorter hover + Resume clause, unified partsOf tabs, unread tab omits count + sets aria-description, Caught up stays on Harnesses.
    const bar = findNode(rendered, el => el.classList.contains('harness-bar'))!;
    const manageSw = findById(bar, 'manage-claude-cli')!;
    assert.ok(manageSw, 'Managed switch lives in .harness-bar');
    assert.equal(findNode(bar, el => el.classList.contains('info-mark')), undefined, 'no (?) beside Managed');
    assert.match(manageSw.attrs.title ?? '', /^Leave Claude Code out\. Its copies stay\. Sync was paused\. This click resumes sync\.$/);
    const skillsTab = findById(bar, 'harness-tab-skills')!;
    assert.equal(skillsTab.attrs.title, '2 in Claude Code · 1 on · 1 found, not added', 'no "only in other tools" figure');
    const mcpTab = findById(bar, 'harness-tab-mcp')!;
    assert.equal(findNode(mcpTab, el => el.classList.contains('harness-tab-count')), undefined, 'unread kind tab omits count badge');
    const mcpUnread = findNode(mcpTab, el => el.classList.contains('harness-tab-unread'))!;
    assert.equal(textOf(mcpUnread), '?', 'unread kind tab renders ? badge');
    assert.equal(mcpUnread.attrs['aria-hidden'], 'true');
    assert.match(mcpTab.attrs['aria-description'] ?? '', /Claude Code’s MCP servers couldn’t be read: Invalid JSON/);
    const pluginsTab = findById(bar, 'harness-tab-plugins')!;
    assert.equal(findNode(pluginsTab, el => el.classList.contains('harness-tab-count')), undefined, 'unread Plugins tab omits count badge');
    const pluginsUnread = findNode(pluginsTab, el => el.classList.contains('harness-tab-unread'))!;
    assert.equal(textOf(pluginsUnread), '?', 'unread Plugins tab renders ? badge');
    assert.equal(pluginsUnread.attrs['aria-hidden'], 'true');
    assert.match(pluginsTab.attrs['aria-description'] ?? '', /record of its plugins couldn’t be read/);
    assert.ok(findById(rendered, 'caught-up-dismiss'), 'Caught up band stays on selected tool page');

    // 3. Pressing already-selected segment or tab is a no-op (keeps state.outcome); switching tools clears it.
    findById(rendered, 'harness-claude-cli')!.click();
    assert.equal(app.outcome?.text, 'Kept.');

    // 4. Bar read-problem button on Copilot CLI carries an arrow cue, opens About in one click, and disappears on About.
    findById(rendered, 'harness-copilot-cli')!.click();
    assert.equal(app.outcome, undefined);
    const probBtn = findById(rendered, 'harness-problems')!;
    assert.ok(probBtn, 'selected tool with read problems has bar warning button');
    assert.match(probBtn.attrs['aria-label'] ?? '', /1 read problem.*About/);
    assert.equal(findAll(probBtn, el => el.tag === 'svg').length, 2, 'bar read-problem button carries warning and arrow-right icons');
    probBtn.click();
    assert.equal(app.harnessTab, 'about');
    assert.equal(findById(rendered, 'harness-problems'), undefined, 'bar warning button hides once on About');
    const copilotAbout = findNode(rendered, el => el.classList.contains('harness-about'))!;
    assert.match(textOf(copilotAbout), /This harness.*Version1\.0\.114/);
    assert.equal(textOf(copilotAbout).includes('Found as'), false, 'installed CLI version on About is labeled Version, not Found as');

    // 5. OpenCode Skills tab hover uses partsOf shared-read wording.
    findById(rendered, 'harness-opencode-cli')!.click();
    assert.equal(findById(rendered, 'harness-tab-skills')!.attrs.title, '1 in OpenCode · 1 read from Claude Code’s skills folder');

    // 6. Claude Code About keeps Found as when CLI version is empty; Plugins tab carries Cowork line LAST even while marketplace read is reading/empty.
    findById(rendered, 'harness-claude-cli')!.click();
    assert.match(textOf(findNode(rendered, el => el.classList.contains('harness-about'))!), /This harness.*Found asInstalled; Claude desktop/, 'non-version detection on About keeps Found as');
    findById(rendered, 'harness-tab-plugins')!.click();
    resetMarket();
    rendered = harnessesPage() as unknown as FakeNode;
    const cowork = findById(rendered, 'harness-plugins-cowork')!;
    assert.equal(textOf(cowork), 'Cowork uses the plugins in your Claude account.');
    const bodyChildren = findById(rendered, 'harness-body')!.children.filter((c): c is FakeNode => typeof c !== 'string');
    assert.equal(bodyChildren.at(-1)?.attrs.id, 'harness-plugins-cowork', 'Cowork note is last in reading/empty Plugins states');

    // 7. Left-out tool's own page: left-out bar with single Left out switch label (no bold title, no (?)), concise clause + hover, full-width THIS HARNESS card with Version label (no Show in folder).
    findById(rendered, 'harness-codex-cli')!.click();
    assert.equal(app.harness, 'codex-cli');
    assert.ok(findNode(rendered, el => el.classList.contains('harness-bar-out')), 'draws leftOutPage bar');
    assert.equal(findNode(rendered, el => el.classList.contains('harness-out-title')), undefined, 'no second Left out title beside the clause');
    assert.equal(textOf(findNode(rendered, el => el.classList.contains('harness-manage-label'))!), 'Left out');
    const outText = findNode(rendered, el => el.classList.contains('harness-out-text'))!;
    assert.equal(textOf(outText), 'Central Knot writes nothing in Codex.');
    assert.equal(outText.attrs.title, 'Its copies there stay as they are, and every item stays as it is.');
    assert.equal(findById(rendered, 'manage-codex-cli')!.attrs.title, 'Review what managing Codex would change.');
    assert.equal(findNode(rendered, el => el.classList.contains('info-mark')), undefined, 'no (?) beside Left out');
    const aboutCard = findNode(rendered, el => el.classList.contains('harness-about'))!;
    assert.ok(aboutCard.classList.contains('harness-out-about'), 'left-out THIS HARNESS card carries full-width class');
    assert.match(textOf(aboutCard), /This harness.*Version0\.171\.0.*\.codex/);
    assert.equal(textOf(aboutCard).includes('Found as'), false, 'installed CLI version on left-out card is labeled Version, not Found as');
    assert.equal(textOf(aboutCard).includes('Show in folder'), false);

    // 8. Zero tools installed: noToolsState('harnesses'), no strip, no uninstalled tool named anywhere.
    app.home = makeHome({ managed: [], leftOut: [], missing: ['claude-cli', 'codex-cli'] });
    app.harness = undefined;
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('harness-strip')), undefined);
    assert.ok(findById(rendered, 'harnesses-choose-home'));
    assert.equal(textOf(rendered).includes('Not found on'), false, 'zero-tools state must never name uninstalled tools');
    assert.equal(textOf(rendered).includes('Claude Code'), false, 'uninstalled tool name absent');
  } finally {
    setRenderer(() => {});
  }
});

test('Left-out page leaves remembered tab alone for other tools, and re-managing opens its first tab', async () => {
  const { manageTool } = await import('../src/managecard.ts');
  const { syncHarnessPlace } = await import('../src/places.ts');
  app.home = makeHome({ managed: ['claude-cli', 'copilot-cli'], leftOut: ['codex-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'mcp', busy: undefined, outcome: undefined });
  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    findById(rendered, 'harness-codex-cli')!.click();
    syncHarnessPlace();
    assert.equal(app.harness, 'codex-cli');
    assert.equal(app.harnessTab, 'mcp', 'syncHarnessPlace on a left-out tool preserves remembered tab');
    findById(rendered, 'harness-copilot-cli')!.click();
    assert.deepEqual([app.harness, app.harnessTab], ['copilot-cli', 'mcp'], 'visiting a left-out tool does not wipe remembered MCP tab');
    findById(rendered, 'harness-codex-cli')!.click();
    const joined = structuredClone(app.home!);
    joined.sync.managed = ['claude-cli', 'copilot-cli', 'codex-cli'];
    const ck = (globalThis as unknown as { window: { centralKnot: { manageTool?: (...args: unknown[]) => Promise<unknown> } } }).window.centralKnot;
    const orig = ck.manageTool;
    ck.manageTool = async () => ({ view: joined, did: [] });
    try {
      await manageTool('codex-cli', true, app.home!.home);
    } finally {
      ck.manageTool = orig;
    }
    assert.deepEqual([app.harness, app.harnessTab], ['codex-cli', 'skills'], 're-managing a left-out tool opens its first tab (Skills)');
  } finally {
    setRenderer(() => {});
  }
});

test('Left-out tools keep ordinary ink with a quiet mark in the strip and clickable ink on Overview instead of looking disabled', () => {
  app.home = makeHome({ managed: ['claude-cli'], leftOut: ['codex-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, outcome: undefined });
  rendered = harnessesPage() as unknown as FakeNode;
  const codexSeg = findById(rendered, 'harness-codex-cli')!;
  assert.ok(findNode(codexSeg, el => el.classList.contains('harness-seg-out-mark')), 'left-out segment carries a quiet left-out mark');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.harness-seg-out[^{]*\{[^}]*(color:\s*var\(--ink-faint\)|opacity:\s*0?\.[0-8])/, 'left-out strip segment does not look disabled');
  assert.doesNotMatch(css, /\.tools-row-out\s+\.tools-tool-out\s*\{[^}]*opacity:\s*0?\.[0-8]/, 'left-out Overview tool name does not look disabled');
  assert.match(css, /\.harness-out-about\s*\{\s*width:\s*100%;\s*\}/, 'left-out THIS HARNESS card spans full width');
  assert.match(css, /\.overview-tools\s*>\s*\.fold\s*>\s*summary\s*\{\s*color:\s*var\(--ink-soft\);\s*\}/, 'Overview Also on fold uses soft note ink');
  assert.match(css, /\.harness-plugin-avail:not\(:has\(button:not\(:disabled\)\)\)\s+\.harness-plugin-desc\s*\{[^}]*-webkit-line-clamp:\s*unset/, 'Available row with no enabled control leaves description whole');
  assert.doesNotMatch(css, /\.harness-tabs\s*>\s*\.info-wrap/, 'tab strip no longer holds an info mark');
});

const mkAvailPlugins = (count: number, prefix = 'plug') => Array.from({ length: count }, (_, i) => ({
  name: `${prefix}-${String(i + 1).padStart(2, '0')}`,
  description: `Description for ${prefix}-${i + 1}.`,
  version: '1.0.0',
}));

const mkAvailSwitches = (tools: HarnessId[], names: string[], active: Record<string, 'whole' | 'items'> = {}) =>
  Object.fromEntries(names.map(name => [name, {
    tools: Object.fromEntries(tools.map(tool => [tool, { wanted: !!active[name], has: active[name] ?? 'none', takes: true }])),
  }]));

test('native Plugins tab with 0 installed + 12 available opens fold by default with Find, no Browse plugins, shared-title market suffix only, boxDoes hover without tick it, and Cowork last', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({
    managed: ['claude-cli'],
    snapshots: [{
      harness: 'claude-cli', root: '/home/.claude', discovery: 'found', detection: 'Installed',
      probe: { version: '2.1.0', detail: '' },
      app: { name: 'Claude desktop', version: '4.1.0', carries: 'Code tab', carriedVersion: '2.1.0' },
      skills: [], issues: [],
    }],
  });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const m1Plugins = [{ name: 'shared-kit', description: 'Shared one.', version: '1.0.0' }, ...mkAvailPlugins(10)];
  const m2Plugins = [{ name: 'shared-kit', description: 'Shared two.', version: '2.0.0' }];
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [
      mkMarket('/m1', 'alpha-cat', m1Plugins, Object.fromEntries(m1Plugins.map(p => [p.name, {}])), mkAvailSwitches(['claude-cli'], m1Plugins.map(p => p.name))),
      mkMarket('/m2', 'beta-cat', m2Plugins, { 'shared-kit': {} }, mkAvailSwitches(['claude-cli'], ['shared-kit'])),
    ],
  } as unknown as PluginsView);
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'harness-browse-plugins'), undefined, 'Browse plugins detour removed');
    const fold = findById(rendered, 'harness-plugins-available')!;
    assert.ok(fold, 'Available fold renders');
    assert.equal('open' in fold.attrs, true, 'fold opens by default when 0 installed');
    assert.equal(textOf(findById(rendered, 'harness-plugins-available-toggle')), 'Available plugins (12)');
    const findEl = findById(rendered, 'harness-plugins-find')!;
    assert.ok(findEl, 'Find renders above 8 available plugins');
    assert.equal(findEl.attrs.placeholder, 'Find in 12 plugins');
    assert.equal(findEl.attrs['aria-label'], 'Find available plugins');
    assert.equal(textOf(findById(rendered, 'harness-body')).includes('No plugins installed in Claude Code yet.'), false, 'no redundant empty line above open Available fold');
    const availRows = findAll(rendered, el => el.classList.contains('harness-plugin-avail'));
    assert.equal(availRows.length, 12);
    const sharedRows = availRows.filter(row => textOf(row).includes('shared-kit'));
    assert.deepEqual(sharedRows.map(r => textOf(findNode(r, el => el.classList.contains('harness-plugin-market')))), [' · alpha-cat', ' · beta-cat']);
    const uniqueRow = availRows.find(row => textOf(row).includes('plug-01'))!;
    assert.equal(textOf(findNode(uniqueRow, el => el.classList.contains('harness-plugin-market'))), ' · alpha-cat', 'multi-marketplace shows marketplace suffix on every Available row');
    const installBtn = findById(uniqueRow, harnessInstallId('/m1', 'plug-01'))!;
    assert.equal(textOf(installBtn), 'Install');
    assert.equal(installBtn.attrs['aria-label'], 'Install plug-01 in Claude Code');
    assert.match(installBtn.attrs.title ?? '', /^Not installed in Claude Code\. Click to turn plug-01 on in Claude Code/);
    assert.equal((installBtn.attrs.title ?? '').includes('tick it'), false, 'hover must never say tick it');
    assert.equal(installBtn.attrs['aria-description'], installBtn.attrs.title);
    const bodyKids = findById(rendered, 'harness-body')!.children.filter((c): c is FakeNode => typeof c !== 'string');
    assert.equal(bodyKids.at(-1)?.attrs.id, 'harness-plugins-cowork', 'Cowork stays last');
  } finally { resetMarket(); }
});

test('native Plugins tab closes fold by default with installed plugins (0 avail nodes), latches open across first install, and keeps Find clearable from 9 to 8', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const twenty = mkAvailPlugins(20);
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [mkMarket(
      '/m1', 'team',
      [{ name: 'installed-one', description: 'Already here.', version: '1.0.0' }, ...twenty],
      { 'installed-one': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p' } }, ...Object.fromEntries(twenty.map(p => [p.name, {}])) },
      mkAvailSwitches(['claude-cli'], ['installed-one', ...twenty.map(p => p.name)], { 'installed-one': 'whole' }),
    )],
  } as unknown as PluginsView);
  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  try {
    // 1. Populated tab starts with fold closed and 0 .harness-plugin-avail DOM nodes.
    rendered = harnessesPage() as unknown as FakeNode;
    const closedFold = findById(rendered, 'harness-plugins-available')!;
    assert.equal('open' in closedFold.attrs, false, 'fold starts closed when active plugins exist');
    assert.equal(findAll(rendered, el => el.classList.contains('harness-plugin-avail')).length, 0, 'closed fold builds zero available rows');
    assert.equal(findById(rendered, 'harness-plugins-find'), undefined, 'closed fold builds no Find input');
    assert.equal(findById(rendered, 'harness-plugins-available-toggle')!.attrs.title, 'Open to install a plugin in Claude Code.');

    // Opening the fold builds all 20 rows.
    (closedFold as FakeNode & { ontoggle?: (e: unknown) => void }).ontoggle?.({ currentTarget: { open: true } });
    assert.equal(findAll(rendered, el => el.classList.contains('harness-plugin-avail')).length, 20);
    assert.equal(findById(rendered, 'harness-plugins-available-toggle')!.attrs.title, 'Plugins from your marketplaces that Claude Code can install.');

    // 2. Empty tab with 9 available starts open; typing in Find and installing 1 (dropping 9 -> 8) keeps fold open and Find visible + clearable.
    app.visit += 1;
    const nine = mkAvailPlugins(9);
    const makeNineView = (installedFirst: boolean) => ({
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [mkMarket(
        '/m1', 'team', nine,
        Object.fromEntries(nine.map((p, i) => [p.name, installedFirst && i === 0 ? { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p0' } } : {}])),
        mkAvailSwitches(['claude-cli'], nine.map(p => p.name), installedFirst ? { 'plug-01': 'whole' } : {}),
      )],
    } as unknown as PluginsView);
    putPageData(market.read, makeNineView(false));
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal('open' in findById(rendered, 'harness-plugins-available')!.attrs, true, 'empty tab opens fold');
    const findInputEl = findById(rendered, 'harness-plugins-find') as FakeNode & { oninput?: (e: unknown) => void };
    findInputEl.oninput?.({ target: { value: 'plug-09' } });
    assert.equal(findAll(rendered, el => el.classList.contains('harness-plugin-avail')).length, 1);
    assert.equal(textOf(findById(rendered, 'harness-plugins-available-toggle')), 'Available plugins (9)', 'summary keeps single total while searching');
    // First install lands: now 1 active + 8 available, fold stays open and Find stays visible because query is non-empty!
    putPageData(market.read, makeNineView(true));
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal('open' in findById(rendered, 'harness-plugins-available')!.attrs, true, 'first install keeps fold open');
    assert.ok(findById(rendered, 'harness-plugins-find'), 'Find stays visible while query is non-empty even at 8 available');
    assert.equal(textOf(findById(rendered, 'harness-plugins-available-toggle')), 'Available plugins (8)');
    // Non-matching query shows No plugin matches. + Clear; clicking Clear restores all 8 rows and hides Find (<= 8).
    (findById(rendered, 'harness-plugins-find') as FakeNode & { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'no-such-xyz' } });
    assert.ok(textOf(findById(rendered, 'harness-plugins-available')).includes('No plugin matches.'));
    findById(rendered, 'harness-plugins-find-clear')!.click();
    assert.equal(findById(rendered, 'harness-plugins-find'), undefined, 'clearing Find at 8 hides Find');
    assert.equal(findAll(rendered, el => el.classList.contains('harness-plugin-avail')).length, 8);
  } finally {
    setRenderer(() => {});
    resetMarket();
  }
});

test('item-only tool (Pi & Antigravity) renders active partial switch with itemsOnWords + whyNoneIn infoMark + Update (no Uninstall…), Put in <Tool>, tab count, info mark, parts summary, and item-only home without Its page or .result-link', async () => {
  resetMarket();
  drop(() => true);
  pluginsCalls.length = 0;
  // 1. Item-only home (Pi alone -> absentKinds().includes('plugins') is true): showPage('harnesses') loads plugins!
  app.home = makeHome({ managed: ['pi-cli'] });
  app.page = 'overview';
  app.harness = 'pi-cli';
  app.harnessTab = 'plugins';
  const piView: PluginsView = {
    home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
    marketplaces: [{
      ...mkMarket('/m1', 'team', [
        { name: 'mixed-kit', description: 'Mixed clash active.', version: '2.0.0' },
        { name: 'avail-kit', description: 'Ready to place.', version: '1.0.0', components: { skills: 2, commands: 1, agents: 1, hooks: true, mcp: 1, bin: true } } as never,
      ], { 'mixed-kit': {}, 'avail-kit': {} }, {
        'mixed-kit': { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'mixed-kit', on: true, except: [] }, tools: { 'pi-cli': { wanted: true, has: 'items', takes: true } } },
        'avail-kit': { tools: { 'pi-cli': { wanted: false, has: 'none', takes: true } } },
      }),
      items: {
        'mixed-kit': {
          lines: [{ kind: 'skill', key: 's1', name: 's1', state: 'on' }, { kind: 'skill', key: 'triage', name: 'triage', state: 'not-brought', why: 'yours' }],
          on: { 'pi-cli': 1 }, of: { 'pi-cli': 2 }, ready: true,
          yours: { 'pi-cli': [{ kind: 'skill', key: 'triage', name: 'triage', same: false }] },
          clashes: [{ tool: 'pi-cli', kind: 'skill', key: 'local-own', name: 'local-own', clash: 'own' }],
        },
      },
    }],
  } as unknown as PluginsView;
  nextPluginsView = piView;
  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  try {
    showPage('harnesses');
    for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r));
    assert.ok(pluginsCalls.length >= 1, 'loadPageData(harnesses) must read marketplaces in an item-only home');
    rendered = harnessesPage() as unknown as FakeNode;
    const bodyText = textOf(findById(rendered, 'harness-body'));
    assert.equal(bodyText.includes('Reading marketplaces'), false, 'never stuck on Reading marketplaces');
    assert.equal(bodyText.includes('Plugin marketplaces'), false, 'never sends user to Plugin marketplaces');
    // With 1 active plugin in Pi: tab count shows 1, tab strip holds only tabs (no info mark), standing intro prose is gone, and both sentences live in #harness-plugins-about at the list's head.
    assert.equal(textOf(findById(rendered, 'harness-tab-plugins')), 'Plugins1');
    const tablist = findNode(rendered, el => el.attrs.role === 'tablist')!;
    assert.equal(findById(tablist, 'harness-plugins-about'), undefined, 'info mark must not live inside role=tablist');
    assert.equal(findById(rendered, 'harness-plugins-intro'), undefined, 'no standing intro line once items are active');
    const activeHead = findNode(findById(rendered, 'harness-body'), el => el.classList.contains('harness-plugins-head'))!;
    assert.ok(activeHead && findById(activeHead, 'harness-plugins-about'), 'info mark sits at the active list head inside the tab body');
    const aboutCard = textOf(findById(rendered, 'harness-plugins-about-card'));
    assert.ok(aboutCard.includes('Put a plugin’s skills, agents and MCP servers in Pi.'));
    assert.ok(aboutCard.includes('Pi’s own packages stay as they are.'));

    // Active item-only row: striped switch, itemsOnWords, whyNoneIn + clashes infoMark, Update Library items, NO Uninstall…, NO Its page.
    const sw = findById(rendered, harnessSwitchId('/m1', 'mixed-kit'))!;
    assert.equal(sw.classList.contains('switch-partial'), true, 'mixed-clash row switch is partial/striped');
    const stateEl = findNode(rendered, el => el.classList.contains('harness-plugin-state'))!;
    assert.equal(textOf(stateEl), '1 of its 2 items is on');
    const whyCard = findById(rendered, 'harness-plugin-why-team-mixed-kit-card')!;
    assert.match(textOf(whyCard), /triage: you keep your own skill by that name/);
    assert.match(textOf(whyCard), /Pi has its own local-own\./);
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-mixed-kit@team')), 'Update Library items');
    assert.equal(findById(rendered, harnessUninstallId('/m1', 'mixed-kit')), undefined, 'item-only has no Uninstall…');
    assert.equal(findById(rendered, harnessPageId('/m1', 'mixed-kit')), undefined, 'item-only home omits Its page on active row');

    // Open Available fold -> Put in Pi button, honest item-only hover ("None of its items are in Pi."), parts summary without commands/hooks/bin, no Its page.
    const fold = findById(rendered, 'harness-plugins-available') as FakeNode & { ontoggle?: (e: unknown) => void };
    fold.ontoggle?.({ currentTarget: { open: true } });
    const putBtn = findById(rendered, harnessInstallId('/m1', 'avail-kit'))!;
    assert.equal(textOf(putBtn), 'Put in Pi');
    assert.equal(putBtn.attrs['aria-label'], 'Put avail-kit’s items in Pi');
    assert.match(putBtn.attrs.title ?? '', /^None of its items are in Pi\. Click to put avail-kit’s items in Pi/);
    assert.equal((putBtn.attrs.title ?? '').includes('Not installed in Pi'), false, 'item-only hover never says Not installed in Pi');
    assert.equal(findById(rendered, `${harnessInstallId('/m1', 'avail-kit')}-page`), undefined, 'item-only home omits Its page on available row');
    const availRow = findNode(rendered, el => el.classList.contains('harness-plugin-avail'))!;
    assert.ok(textOf(availRow).includes('2 skills · 1 agent · 1 MCP server'), 'item-only home shows parts summary on Available rows');
    assert.equal(textOf(availRow).includes('command'), false, 'parts summary omits kinds Pi does not take');

    // Fully-on item-only row omits redundant "N of its N items are on" count under full green switch.
    putPageData(market.read, {
      ...piView,
      marketplaces: [{
        ...mkMarket('/m1', 'team', [{ name: 'full-kit', description: 'All on.', version: '1.0.0' }], { 'full-kit': {} }, {
          'full-kit': { entry: { id: 'e2', source: '/m1', marketName: 'team', plugin: 'full-kit', on: true, except: [] }, tools: { 'pi-cli': { wanted: true, has: 'items', takes: true } } },
        }),
        items: { 'full-kit': { lines: [{ kind: 'skill', key: 's1', name: 's1', state: 'on' }, { kind: 'skill', key: 's2', name: 's2', state: 'on' }, { kind: 'mcp', key: 'm1', name: 'm1', state: 'on' }], on: { 'pi-cli': 3 }, of: { 'pi-cli': 3 }, ready: true } },
      }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('harness-plugin-state')), undefined, 'fully-on item-only row omits 3 of its 3 items are on');

    // Header result in item-only home renders plugin name as plain text (no .result-link to unreachable Plugin marketplaces).
    market.lastRun = {
      done: [{ source: '/m1', marketName: 'team', plugin: 'avail-kit', tool: 'pi-cli', action: 'install-items', report: { tool: 'pi-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
      undo: false, home: '/home', place: 'pi-cli',
      turn: { source: '/m1', plugin: 'avail-kit', before: null, back: [{ source: '/m1', marketName: 'team', plugin: 'avail-kit', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'] }] },
    };
    const res = pluginsResult() as unknown as FakeNode[];
    assert.equal(findNode(res[0], el => el.classList.contains('result-link')), undefined, 'item-only home renders no .result-link to Plugin marketplaces');
    assert.match(textOf(res[0]), /avail-kit/);

    // Item-only home with 0 marketplaces renders the open add box directly with no Suggested block, no dead link, and no (?) mark.
    putPageData(market.read, { ...piView, marketplaces: [] } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const noMktPi = textOf(findById(rendered, 'harness-body'));
    assert.ok(noMktPi.includes('No marketplaces yet'), `expected No marketplaces yet, got: ${noMktPi}`);
    assert.ok(noMktPi.includes('A marketplace is a Git repository or folder that lists plugins. Adding one installs nothing.'));
    assert.equal(noMktPi.includes('Plugin marketplaces, which shows'), false, 'no dead detour sentence');
    assert.equal(findById(rendered, 'harness-open-marketplaces'), undefined, 'no #harness-open-marketplaces button');
    assert.ok(findById(rendered, 'marketplace-source'), 'item-only empty tab renders #marketplace-source');
    assert.ok(findById(rendered, 'add-marketplace'), 'item-only empty tab renders #add-marketplace');
    assert.ok(findById(rendered, 'pick-marketplace-folder'), 'item-only empty tab renders #pick-marketplace-folder');
    assert.equal(findNode(rendered, el => el.classList.contains('market-suggested')), undefined, 'item-only home renders no Suggested block');
    assert.equal(findById(rendered, 'harness-plugins-about'), undefined, 'no info mark when 0 active');

    // Antigravity with 0 active shows its intro line (without agents), no (?) mark, and Put in Antigravity + Its page when native tool present.
    app.home = makeHome({ managed: ['claude-cli', 'antigravity-cli'] });
    app.harness = 'antigravity-cli';
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'antigravity-cli'], clis: { 'claude-cli': true, 'antigravity-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'ag-kit', description: 'Skills.', version: '1.0.0', components: { skills: 2, commands: 0, agents: 1, hooks: false, mcp: 1, bin: false } } as never], { 'ag-kit': {} }, mkAvailSwitches(['claude-cli', 'antigravity-cli'], ['ag-kit']))],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const agText = textOf(findById(rendered, 'harness-body'));
    assert.ok(agText.includes('Put a plugin’s skills and MCP servers in Antigravity. Antigravity’s own plugins stay as they are.'));
    assert.equal(findById(rendered, 'harness-plugins-about'), undefined, 'no info mark at 0 active');
    assert.equal(textOf(findById(rendered, harnessInstallId('/m1', 'ag-kit'))), 'Put in Antigravity');
    assert.ok(findById(rendered, `${harnessInstallId('/m1', 'ag-kit')}-page`), 'Its page shows when a native plugin tool makes Plugin marketplaces reachable');

    // Antigravity-only home omits agents from parts summary ("2 skills · 1 MCP server").
    app.home = makeHome({ managed: ['antigravity-cli'] });
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['antigravity-cli'], clis: { 'antigravity-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'ag-kit', description: 'Skills.', version: '1.0.0', components: { skills: 2, commands: 0, agents: 1, hooks: false, mcp: 1, bin: false } } as never], { 'ag-kit': {} }, mkAvailSwitches(['antigravity-cli'], ['ag-kit']))],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findNode(rendered, el => el.classList.contains('harness-plugin-avail'))!).includes('2 skills · 1 MCP server'));
    assert.equal(textOf(findNode(rendered, el => el.classList.contains('harness-plugin-avail'))!).includes('agent'), false);
  } finally {
    nextPluginsView = null;
    setRenderer(() => {});
    resetMarket();
  }
});

test('Plugins tab handles cached reread in flight/failed, inline unsure retry, unlisted wording, preview-only available, and honest complete-read empty states', async () => {
  resetMarket();
  drop(() => true);
  pluginsCalls.length = 0;
  app.home = makeHome({
    managed: ['claude-cli'],
    pluginItems: [{ tool: 'claude-cli', plugin: 'ghost', marketName: 'off-list', listed: false, items: [] }],
  });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const baseView = {
    home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [
      mkMarket('/m1', 'team', [
        { name: 'inst', description: 'Installed.' },
        { name: 'avail', description: 'Available.' },
      ], { inst: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p' } }, avail: {} },
      mkAvailSwitches(['claude-cli'], ['inst', 'avail'], { inst: 'whole' })),
    ],
  } as unknown as PluginsView;
  try {
    // 1. Cached reread in flight: shows rereading band above #harness-body, keeps active rows and last-read Available fold with disabled buttons.
    putPageData(market.read, baseView);
    market.read.state = 'reading';
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findNode(rendered, el => el.classList.contains('rereading'))).includes('Reading marketplaces…'));
    assert.ok(findById(rendered, harnessSwitchId('/m1', 'inst')), 'active row stays usable during reread');
    const foldReading = findById(rendered, 'harness-plugins-available') as FakeNode & { ontoggle?: (e: unknown) => void };
    assert.ok(foldReading, 'Available fold stays present from last read during reread');

    // 2. Cached reread failed: shows reread-failed band with #harness-plugins-retry, keeps active rows and last-read Available fold (buttons disabled); with nothing cached shows Try again in body (never blank or No marketplaces yet).
    failPageData(market.read);
    rendered = harnessesPage() as unknown as FakeNode;
    const failedBand = findNode(rendered, el => el.classList.contains('reread-failed'))!;
    assert.ok(textOf(failedBand).includes('Could not read marketplaces again; showing the last read.'));
    assert.ok(findById(failedBand, 'harness-plugins-retry'), 'reread-failed band offers inline Try again');
    assert.ok(findById(rendered, 'harness-plugins-available'));

    putPageData(market.read, { ...baseView, marketplaces: [] } as unknown as PluginsView);
    app.home = makeHome({ managed: ['claude-cli'] });
    failPageData(market.read);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'harness-body')).includes('No marketplaces yet'), false, 'failed reread never claims confirmed zero');
    assert.equal(textOf(findById(rendered, 'harness-body')).includes('No plugins'), false);
    assert.ok(findById(findById(rendered, 'harness-body'), 'harness-plugins-retry'), 'failed reread with empty cache offers Try again in body');
    assert.equal(findById(rendered, 'open-add-marketplace'), undefined, 'failed reread omits foot add box');

    // 3. Unsure note replaces Open Plugin marketplaces with inline Try again (#harness-plugins-unsure-retry) and fresh=true on unreadable marketplace.
    app.home = makeHome({
      managed: ['claude-cli'],
      pluginItems: [{ tool: 'claude-cli', plugin: 'ghost', marketName: 'off-list', listed: false, items: [] }],
    });
    putPageData(market.read, {
      ...baseView,
      marketplaces: [{ source: '/m-bad', name: 'bad-cat', kind: 'folder', sourceLabel: '/m-bad', origins: ['central-knot'], problem: 'Offline.', plugins: [], states: {} }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'harness-plugins-unsure'), undefined, 'Open Plugin marketplaces link removed');
    const retryUnsure = findById(rendered, 'harness-plugins-unsure-retry')!;
    assert.equal(textOf(retryUnsure), 'Try again');
    assert.equal(textOf(findById(rendered, 'harness-plugins-unlisted')), 'Installed from an unlisted marketplace: ghost (off-list).');
    pluginsCalls.length = 0;
    retryUnsure.click();
    assert.equal(pluginsCalls[0]?.[0], true, 'unreadable marketplace retry passes fresh=true');

    // 4. Preview-only with 0 installed + 1 available disables Install with full mark + preview reason and shows #harness-plugins-stopped once.
    app.home = makeHome({ managed: ['claude-cli'] });
    app.visit += 1;
    putPageData(market.read, {
      home: '/home', canWrite: false, reason: 'Preview only: read-only.', tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'avail', description: 'Avail.' }], { avail: {} }, mkAvailSwitches(['claude-cli'], ['avail']))],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findAll(rendered, el => el.attrs.id === 'harness-plugins-stopped').length, 1);
    const roBtn = findById(rendered, harnessInstallId('/m1', 'avail'))!;
    assert.equal('disabled' in roBtn.attrs, true);
    assert.equal(roBtn.attrs.title, 'Not installed in Claude Code. Preview only: read-only.');

    // 5. Complete read with 0 marketplaces: open add box + Suggested offers directly on the tab, with no #harness-open-marketplaces link.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      suggested: [{ source: 'anthropics/claude-plugins-official', name: 'claude-plugins-official', tools: ['claude-cli'] }],
      marketplaces: [],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const noMktText = textOf(findById(rendered, 'harness-body'));
    assert.ok(noMktText.includes('No marketplaces yet'));
    assert.ok(noMktText.includes('A marketplace is a Git repository or folder that lists plugins. Adding one installs nothing.'));
    assert.equal(findById(rendered, 'harness-open-marketplaces'), undefined, '#harness-open-marketplaces removed');
    assert.ok(findById(rendered, 'marketplace-source'));
    assert.ok(findById(rendered, 'add-marketplace'));
    assert.ok(findById(rendered, 'pick-marketplace-folder'));
    assert.ok(findById(rendered, 'suggested-add-anthropics-claude-plugins-official'));
    assert.ok(findById(rendered, 'suggested-no-anthropics-claude-plugins-official'));

    // 6. Complete read with marketplaces, 0 active, 0 available: missing CLI shows blocked() reason; otherwise honest empty sentence.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': false },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'avail', description: 'Avail.' }], { avail: {} }, { avail: { tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Claude Code’s command-line tool wasn’t found, so its plugin commands can’t run.' } } } })],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findById(rendered, 'harness-body')).includes('No plugins in Claude Code'));
    assert.ok(textOf(findById(rendered, 'harness-body')).includes('command-line tool wasn’t found'));

    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [{ ...mkMarket('/m1', 'team', [{ name: 'codex-only-p', description: 'Codex.' }], { 'codex-only-p': {} }, { 'codex-only-p': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Only Codex.' } } } }), codexOnly: 'Only Codex.' }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findById(rendered, 'harness-body')).includes('None of the plugins in your marketplaces can be installed in Claude Code.'));
  } finally { resetMarket(); }
});

test('Plugins tab gives distinct switch IDs across same-named and hyphen-colliding marketplaces', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['pi-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'pi-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  try {
    const mkActivePi = (source: string, name: string, plugin: string, label: string) => ({
      ...mkMarket(source, name, [{ name: plugin, description: `From ${label}.` }], { [plugin]: {} }, {
        [plugin]: { entry: { id: `${source}:${plugin}`, source, marketName: name, plugin, on: true, except: [] }, tools: { 'pi-cli': { wanted: true, has: 'items', takes: true } } },
      }),
      sourceLabel: label,
      items: { [plugin]: { lines: [{ kind: 'skill', key: 's1', name: 's1', state: 'on' }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, ready: true } },
    });
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
      marketplaces: [
        mkActivePi('/m/east', 'same', 'beta', 'Folder: east'),
        mkActivePi('/m/west', 'same', 'beta', 'Folder: west'),
        mkActivePi('/m/a-b', 'a-b', 'c', 'Folder: a-b'),
        mkActivePi('/m/a', 'a', 'b-c', 'Folder: a'),
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const switchIds = findAll(rendered, el => el.attrs.role === 'switch' && el.attrs.id?.startsWith('harness-plugin-switch-')).map(el => el.attrs.id);
    assert.equal(switchIds.length, 4);
    assert.equal(new Set(switchIds).size, 4, `all 4 active switches must have unique IDs, got ${JSON.stringify(switchIds)}`);
    // Same-named marketplaces also disambiguate via marketWhere on Available rows and their button accessible names.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
      marketplaces: [
        { ...mkMarket('/m/east', 'same', [{ name: 'beta', description: 'East.' }], { beta: {} }, mkAvailSwitches(['pi-cli'], ['beta'])), sourceLabel: 'Folder: east' },
        { ...mkMarket('/m/west', 'same', [{ name: 'beta', description: 'West.' }], { beta: {} }, mkAvailSwitches(['pi-cli'], ['beta'])), sourceLabel: 'Folder: west' },
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const dupAvailRows = findAll(rendered, el => el.classList.contains('harness-plugin-avail'));
    assert.deepEqual(dupAvailRows.map(r => textOf(findNode(r, el => el.classList.contains('harness-plugin-market')))), [' · same · Folder: east', ' · same · Folder: west']);
    assert.equal(findById(rendered, harnessInstallId('/m/east', 'beta'))!.attrs['aria-label'], 'Put beta (same · Folder: east)’s items in Pi');
    assert.equal(findById(rendered, harnessInstallId('/m/west', 'beta'))!.attrs['aria-label'], 'Put beta (same · Folder: west)’s items in Pi');
  } finally { resetMarket(); }
});

test('Plugins tab never reads an unread marketplace list as No marketplaces yet, names manifest-missing catalogs, uses neutral item-read fallback, and never draws a blank body after failed reread', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['pi-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'pi-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  try {
    // 4a: unreadable marketplace list (listUnread: true) never says "No marketplaces yet" / "No plugin marketplaces yet." and offers Try again.
    putPageData(market.read, { home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true }, marketplaces: [], listUnread: true } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const listUnreadBody = textOf(findById(rendered, 'harness-body'));
    assert.equal(/No (plugin )?marketplaces yet/i.test(listUnreadBody), false, `unread list must never claim No marketplaces yet, got: ${listUnreadBody}`);
    assert.match(listUnreadBody, /list of marketplaces could not be read/i);
    assert.ok(findById(rendered, 'harness-plugins-retry'), 'unread list offers Try again');

    // 4b: unreadable marketplace with missing manifest (name: '') names the marketplace by sourceLabel, never blank.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
      marketplaces: [{ source: '/tmp/team-marketplace', name: '', kind: 'folder', sourceLabel: 'Folder: team-marketplace', origins: ['central-knot'], problem: 'Missing manifest.', plugins: [], states: {} }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const missingNameBody = textOf(findById(rendered, 'harness-body'));
    assert.ok(missingNameBody.includes('Folder: team-marketplace could not be read.'), `must name marketplace from sourceLabel, got: ${missingNameBody}`);
    assert.equal(missingNameBody.includes(':  could not be read.'), false, 'must not leave empty marketplace name');

    // 4c: item-only tool with hasUnknown (unreadable legacy parts record) uses neutral item-read sentence, never blaming Pi's plugin record.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'kit', description: 'Kit.' }], { kit: {} }, { kit: { tools: { 'pi-cli': { wanted: false, has: 'unknown', takes: true } } } })],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const partsUnreadBody = textOf(findById(rendered, 'harness-body'));
    assert.equal(partsUnreadBody.includes('record of its plugins'), false, 'must not blame Pi’s plugin record for unread parts');
    assert.match(partsUnreadBody, /plugin items.*Pi.*couldn’t be read/i);

    // 4d: failed read-again with 0 active never leaves a blank #harness-body (shows last-read Available disabled, or Try again when empty).
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'avail', description: 'Avail.' }], { avail: {} }, mkAvailSwitches(['pi-cli'], ['avail']))],
    } as unknown as PluginsView);
    failPageData(market.read);
    rendered = harnessesPage() as unknown as FakeNode;
    const staleBtn = findById(rendered, harnessInstallId('/m1', 'avail'));
    assert.ok(staleBtn, 'failed read-again with cached available plugins keeps Available fold visible under the last-read band');
    assert.equal('disabled' in staleBtn!.attrs, true, 'cached Available button is disabled while read-again failed');

    putPageData(market.read, { home: '/home', canWrite: true, tools: ['pi-cli'], clis: { 'pi-cli': true }, marketplaces: [] } as unknown as PluginsView);
    failPageData(market.read);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findById(rendered, 'harness-body')).trim().length > 0, 'failed read-again with nothing cached must never render blank body');
    assert.ok(findById(findById(rendered, 'harness-body'), 'harness-plugins-retry'), 'failed read-again with nothing cached offers Try again in body');
  } finally { resetMarket(); }
});

test('Last list item 1: unreadable marketplace is never counted as "1 plugin" and prints on its own line before Try again', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  try {
    // 1a: unreadable marketplace beside a readable one never says "Not known for 1 plugin".
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [
        mkMarket('/m-ok', 'good-cat', [{ name: 'kit', description: 'Kit.' }], { kit: {} }, mkAvailSwitches(['claude-cli'], ['kit'])),
        { source: '/m-bad', name: '', kind: 'folder', sourceLabel: 'Folder: broken-cat', origins: ['central-knot'], problem: 'Offline.', plugins: [], states: {} },
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const onlyUnreadable = textOf(findById(rendered, 'harness-body'));
    assert.equal(/Not known for \d+ plugin/i.test(onlyUnreadable), false, `unreadable marketplace alone must never say "Not known for N plugin", got: ${onlyUnreadable}`);
    assert.ok(onlyUnreadable.includes('Folder: broken-cat could not be read.'), `must name unread marketplace, got: ${onlyUnreadable}`);
    assert.ok(findById(rendered, 'harness-plugins-unsure-retry'), 'must keep Try again button');

    // 1b: 1 unknown plugin + 1 unreadable marketplace says "Not known for 1 plugin:" AND "<marketplace> could not be read." separately (never "2 plugins").
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [
        mkMarket('/m-ok', 'good-cat', [{ name: 'kit', description: 'Kit.' }], { kit: { 'claude-cli': { state: 'not-known', reason: 'Record unreadable.' } } }, { kit: { tools: { 'claude-cli': { wanted: false, has: 'unknown', takes: true } } } }),
        { source: '/m-bad', name: '', kind: 'folder', sourceLabel: 'Folder: broken-cat', origins: ['central-knot'], problem: 'Offline.', plugins: [], states: {} },
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const bothBody = textOf(findById(rendered, 'harness-body'));
    assert.equal(bothBody.includes('Not known for 2 plugins'), false, `must not fold unread marketplace into plugin count, got: ${bothBody}`);
    assert.ok(bothBody.includes('Not known for 1 plugin: kit: Record unreadable.'), `must count only unknown plugin, got: ${bothBody}`);
    assert.ok(bothBody.includes('Folder: broken-cat could not be read.'), `must state unread marketplace on its own line, got: ${bothBody}`);
  } finally { resetMarket(); }
});

test('Last list item 2: Pi qualifies known rows when another plugin’s items are unknown, offers Try again on unknown fallback, and explains when no plugin has Pi items', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli', 'pi-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'pi-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  try {
    // 2a: known active row + another plugin with has: 'unknown' shows known row AND "Some plugin items in Pi could not be checked." + Try again.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'pi-cli'], clis: { 'claude-cli': true, 'pi-cli': true },
      marketplaces: [{
        ...mkMarket('/m1', 'team', [
          { name: 'known-kit', description: 'Known.' },
          { name: 'mystery-kit', description: 'Mystery.' },
        ], { 'known-kit': {}, 'mystery-kit': {} }, {
          'known-kit': { entry: { id: '/m1:known-kit', source: '/m1', marketName: 'team', plugin: 'known-kit', on: true, except: [] }, tools: { 'pi-cli': { wanted: true, has: 'items', takes: true } } },
          'mystery-kit': { tools: { 'pi-cli': { wanted: false, has: 'unknown', takes: true } } },
        }),
        items: { 'known-kit': { lines: [{ kind: 'skill', key: 's1', name: 's1', state: 'on' }], on: { 'pi-cli': 1 }, of: { 'pi-cli': 1 }, ready: true } },
      }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const partialBody = textOf(findById(rendered, 'harness-body'));
    assert.ok(partialBody.includes('known-kit'), 'known row stays visible');
    assert.ok(partialBody.includes('Some plugin items in Pi could not be checked.'), `must qualify known rows when another plugin is unknown, got: ${partialBody}`);
    assert.ok(findById(rendered, 'harness-plugins-unknown-retry'), 'must offer Try again beside partial-check notice');

    // 2b: fallback with 0 known rows and hasUnknown also offers Try again.
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'pi-cli'], clis: { 'claude-cli': true, 'pi-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'mystery-kit', description: 'Mystery.' }], { 'mystery-kit': {} }, { 'mystery-kit': { tools: { 'pi-cli': { wanted: false, has: 'unknown', takes: true } } } })],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(findById(rendered, 'harness-plugins-retry'), 'empty hasUnknown fallback must offer Try again');

    // 2c: complete read where no plugin has items Pi can take says so directly (not Pi's own packages).
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'pi-cli'], clis: { 'claude-cli': true, 'pi-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'hooks-only', description: 'Hooks.' }], { 'hooks-only': {} }, { 'hooks-only': { tools: { 'pi-cli': { wanted: false, has: 'none', takes: false, held: 'Only hooks.' } } } })],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const noneForPi = textOf(findById(rendered, 'harness-body'));
    assert.ok(noneForPi.includes('None of your marketplaces’ plugins have items Pi can take.'), `expected honest no-items body, got: ${noneForPi}`);
    assert.equal(noneForPi.includes('Pi’s own packages stay as they are.'), false, 'must not repeat own-packages note as reason');
  } finally { resetMarket(); }
});

test('Last list item 3: active rows across same-named and hyphen-colliding marketplaces get unique Uninstall… and Its page IDs', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  try {
    const mkInstalledClaude = (source: string, name: string, plugin: string, label: string, directory?: string) => ({
      ...mkMarket(source, name, [{ name: plugin, description: `From ${label}.`, version: '1.0.0' }],
        { [plugin]: { 'claude-cli': { state: 'installed', version: '1.0.0', ...(directory ? { directory } : {}) } } },
        { [plugin]: { entry: { id: `${source}:${plugin}`, source, marketName: name, plugin, on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } }),
      sourceLabel: label,
    });
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [
        mkInstalledClaude('/m/east', 'same', 'beta', 'Folder: east', 'beta@same-east'),
        mkInstalledClaude('/m/west', 'same', 'beta', 'Folder: west', 'beta@same-west'),
        mkInstalledClaude('/m/a-b', 'a-b', 'c', 'Folder: a-b'),
        mkInstalledClaude('/m/a', 'a', 'b-c', 'Folder: a'),
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    const pageIds = findAll(rendered, el => el.tag === 'button' && textOf(el) === 'Its page').map(el => el.attrs.id);
    const uninstallIds = findAll(rendered, el => el.tag === 'button' && textOf(el) === 'Uninstall…').map(el => el.attrs.id);
    assert.equal(pageIds.length, 4);
    assert.equal(new Set(pageIds).size, 4, `all 4 Its page buttons must have unique IDs, got ${JSON.stringify(pageIds)}`);
    assert.equal(uninstallIds.length, 2, 'both non-directory hyphen-colliding rows render Uninstall…');
    assert.equal(new Set(uninstallIds).size, 2, `both Uninstall… buttons must have unique IDs, got ${JSON.stringify(uninstallIds)}`);
    assert.notEqual(harnessUninstallId('/m/east', 'beta'), harnessUninstallId('/m/west', 'beta'), 'same-named marketplaces also encode distinct Uninstall… IDs');
  } finally { resetMarket(); }
});

test('Plugins tab renders foot + Add marketplace across populated, unlisted, 0-eligible, and partial-warning states, omits it when unread/reading/warning-only, resets addOpen on goHarness/showPage, shows adding band, and keeps preview-only add enabled', () => {
  resetMarket();
  drop(() => true);
  market.draftSource = '';
  market.addOpen = false;
  market.activity = undefined;
  app.home = makeHome({ managed: ['claude-cli', 'codex-cli'] });
  app.visit += 1;
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const suggested = [{ source: 'anthropics/claude-plugins-official', name: 'claude-plugins-official', tools: ['claude-cli'] as HarnessId[] }];
  const populatedView = {
    home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true }, suggested,
    marketplaces: [mkMarket('/m1', 'team', [
      { name: 'inst', description: 'Installed.' },
      { name: 'avail', description: 'Available.' },
    ], { inst: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p' } }, avail: {} },
    mkAvailSwitches(['claude-cli', 'codex-cli'], ['inst', 'avail'], { inst: 'whole' }))],
  } as unknown as PluginsView;
  setRenderer(() => { if (app.page === 'harnesses') rendered = harnessesPage() as unknown as FakeNode; });
  try {
    // 1. Populated tab renders collapsed #open-add-marketplace at foot; clicking opens inline form with Suggested offers.
    putPageData(market.read, populatedView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(findById(rendered, 'open-add-marketplace'), 'populated tab renders collapsed foot button');
    assert.equal(findById(rendered, 'marketplace-source'), undefined);
    findById(rendered, 'open-add-marketplace')!.click();
    assert.equal(market.addOpen, true);
    assert.ok(findById(rendered, 'marketplace-source'));
    assert.ok(findById(rendered, 'suggested-add-anthropics-claude-plugins-official'));

    // 2. Switching tools or tabs via goHarness resets market.addOpen = false; leaving Harnesses via showPage also resets it.
    goHarness('codex-cli', 'plugins');
    assert.equal(market.addOpen, false, 'switching tools via goHarness resets market.addOpen');
    market.addOpen = true;
    goHarness('codex-cli', 'about');
    assert.equal(market.addOpen, false, 'switching tabs via goHarness resets market.addOpen');
    goHarness('claude-cli', 'plugins');
    market.addOpen = true;
    showPage('overview');
    assert.equal(market.addOpen, false, 'leaving Harnesses via sidebar showPage resets market.addOpen');
    goHarness('claude-cli', 'plugins');

    // 3. Unlisted-only tab, 0-eligible-plugins tab, and known-row partial-warning tab all render #open-add-marketplace at foot.
    app.home = makeHome({ managed: ['claude-cli'], pluginItems: [{ tool: 'claude-cli', plugin: 'ghost', marketName: 'off-list', listed: false, items: [] }] });
    putPageData(market.read, { home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true }, suggested, marketplaces: [] } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(findById(rendered, 'harness-plugins-unlisted'));
    assert.ok(findById(rendered, 'open-add-marketplace'), 'unlisted-only tab renders foot #open-add-marketplace');

    app.home = makeHome({ managed: ['claude-cli'] });
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true }, suggested,
      marketplaces: [{ ...mkMarket('/m1', 'team', [{ name: 'codex-only-p', description: 'Codex.' }], { 'codex-only-p': {} }, { 'codex-only-p': { tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Only Codex.' } } } }), codexOnly: 'Only Codex.' }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(textOf(findById(rendered, 'harness-body')).includes('No plugins in Claude Code'));
    const zeroEmpty = findNode(rendered, el => el.classList.contains('empty'))!;
    assert.ok(zeroEmpty && findById(zeroEmpty, 'open-add-marketplace'), '0-eligible-plugins empty state renders #open-add-marketplace inside .empty');
    assert.equal(findNode(rendered, el => el.classList.contains('harness-plugins-add')), undefined, '0-eligible-plugins empty state does not push foot add box below .empty');
    findById(zeroEmpty, 'open-add-marketplace')!.click();
    assert.ok(findById(findNode(rendered, el => el.classList.contains('empty'))!, 'marketplace-source'), 'clicking #open-add-marketplace on 0-eligible empty state opens the form inside .empty');
    market.addOpen = false;

    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [
        mkMarket('/m-ok', 'good-cat', [{ name: 'kit', description: 'Kit.' }], { kit: {} }, mkAvailSwitches(['claude-cli'], ['kit'])),
        { source: '/m-bad', name: '', kind: 'folder', sourceLabel: 'Folder: broken-cat', origins: ['central-knot'], problem: 'Offline.', plugins: [], states: {} },
      ],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.ok(findById(rendered, 'open-add-marketplace'), 'known rows with catalog warning still render foot #open-add-marketplace');

    // 4. Unread/reading/warning-only retry branches omit the foot add box.
    putPageData(market.read, { ...populatedView, listUnread: true } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'open-add-marketplace'), undefined, 'listUnread omits foot add box');

    putPageData(market.read, populatedView);
    market.read.state = 'reading';
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'open-add-marketplace'), undefined, 'in-flight reread omits foot add box');

    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [{ source: '/m-bad', name: 'bad-cat', kind: 'folder', sourceLabel: '/m-bad', origins: ['central-knot'], problem: 'Offline.', plugins: [], states: {} }],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'open-add-marketplace'), undefined, 'warning-only unreadable branch stays retry-only');

    // 5. market.activity === 'adding' draws ACTIVITIES.adding.band in div.bands.
    putPageData(market.read, populatedView);
    market.activity = 'adding';
    rendered = harnessesPage() as unknown as FakeNode;
    const bands = findNode(rendered, el => el.classList.contains('bands'))!;
    assert.ok(bands, 'bands container renders while adding');
    assert.ok(textOf(bands).includes('Reading the marketplace… Nothing is installed by this.'));
    market.activity = undefined;

    // 6. Preview-only home keeps Folder… and Add enabled while #harness-plugins-stopped disables Install.
    app.visit += 1;
    market.draftSource = '/tmp/local-market';
    putPageData(market.read, {
      home: '/home', canWrite: false, reason: 'Preview only: read-only.', tools: ['claude-cli'], clis: { 'claude-cli': true },
      marketplaces: [mkMarket('/m1', 'team', [{ name: 'avail', description: 'Avail.' }], { avail: {} }, mkAvailSwitches(['claude-cli'], ['avail']))],
    } as unknown as PluginsView);
    rendered = harnessesPage() as unknown as FakeNode;
    findById(rendered, 'open-add-marketplace')!.click();
    assert.equal('disabled' in findById(rendered, 'pick-marketplace-folder')!.attrs, false, 'Folder… stays enabled in preview-only');
    assert.equal('disabled' in findById(rendered, 'add-marketplace')!.attrs, false, 'Add stays enabled in preview-only once typed');
    assert.ok(findById(rendered, 'harness-plugins-stopped'));
    assert.equal('disabled' in findById(rendered, harnessInstallId('/m1', 'avail'))!.attrs, true, 'Install stays disabled in preview-only');

    // 7. Switching back to a Harnesses tab via goHarness claims a pending Undo result waiting at that tab.
    app.home = makeHome({ managed: ['claude-cli', 'codex-cli'] });
    goHarness('claude-cli', 'plugins');
    const atClaudePlugins = actionPlace();
    goHarness('codex-cli', 'about');
    tellAt(atClaudePlugins, outcomeAt(atClaudePlugins, {
      item: 'claude-plugins-official', text: 'claude-plugins-official won’t be suggested again.',
      act: { label: 'Undo', id: 'outcome-suggest-again', run: () => {} },
    }));
    const outcomeNow = () => app.outcome;
    assert.equal(outcomeNow(), undefined, 'waiting result stays off Codex About');
    goHarness('claude-cli', 'plugins');
    assert.equal(outcomeNow()?.act?.id, 'outcome-suggest-again', 'goHarness claims waiting Undo on return to Claude Code Plugins tab');
  } finally {
    setRenderer(() => {});
    market.draftSource = '';
    market.addOpen = false;
    market.activity = undefined;
    resetMarket();
  }
});
