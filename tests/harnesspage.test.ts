// Harnesses card heading button (harnesspage.ts summaryCard, goHarness): the card body is a div, the heading is the
// button with the tool's accessible label, keyboard Back focuses it, and mouse Back leaves focus alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, HomeView, PluginsView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** The tools main was asked to update a plugin in, one list per update. */
const updatedIn: string[][] = [];
let nextRefresh: (() => Promise<HomeView | null>) | undefined;
let nextApplySkills: ((changes: unknown[]) => Promise<unknown>) | undefined;
let nextJoining: ((tool: HarnessId, home: string) => Promise<unknown>) | undefined;
const { dispatch } = installDom({
  updatePlugin: async (_source: string, _marketName: string, _plugin: string, tools: string[]) => { updatedIn.push(tools); return { reports: [] }; },
  refresh: () => (nextRefresh ? nextRefresh() : Promise.resolve(app.home ?? null)),
  applySkills: (changes: unknown[]) => (nextApplySkills ? nextApplySkills(changes) : Promise.resolve({ results: [], writes: 0, reloads: [] })),
  history: async () => ({ events: [] }),
  skillFoundFile: async (key: string, tool?: string) => ({ files: ['SKILL.md'], text: `${key} in ${tool}` }),
  whatJoiningDoes: (tool: HarnessId, home: string) => (nextJoining ? nextJoining(tool, home) : Promise.resolve({ counts: { written: 0, kept: 0, removed: 0, found: {}, takenIn: 0, unread: [], changing: [] }, plugins: false })),
}, { userAgent: 'Macintosh', byId: id => findById(rendered, id) ?? null });

const { realHomeName, setRenderer, state: app } = await import('../src/app.ts');
const { detectionLine, goHarness, harnessesPage, harnessTitle, partsOf, readProblems, tally } = await import('../src/harnesspage.ts');
const { failPageData, putPageData } = await import('../src/pagedata.ts');
const { clickList, drop } = await import('../src/clicklist.ts');
const { pluginKey } = await import('../src/pluginplan.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');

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

test('managed card has a div body and heading button; keyboard Back focuses it and mouse Back leaves focus alone', () => {
  const empty = {
    tools: ['claude-cli'],
    items: [],
    notices: [],
    problems: [],
    unread: [],
    access: { allowed: true },
    gate: { state: 'ready' },
    library: {},
  };
  app.home = {
    home: '/home',
    mode: 'actual',
    label: 'This computer',
    syncOn: true,
    snapshots: [{
      harness: 'claude-cli',
      root: '/home/.claude',
      discovery: 'found',
      detection: 'Installed',
      probe: { version: '2.1.330', detail: '' },
      skills: [],
      issues: [],
    }],
    sync: {
      present: ['claude-cli'],
      managed: ['claude-cli'],
      leftOut: [],
      writes: {},
      caughtUp: [],
      arrived: [],
      access: { allowed: true },
      gate: { state: 'ready' },
    },
    skills: empty,
    mcp: empty,
    agents: empty,
    pluginItems: [],
    pluginRecordsUnread: [],
    profiles: { profiles: [] },
    otherApps: [],
  } as unknown as HomeView;
  Object.assign(app, {
    page: 'harnesses',
    harness: undefined,
    harnessTab: 'skills',
    busy: undefined,
    instructions: { state: 'ready', data: [], gen: 0 },
  });
  setRenderer(() => {
    rendered = harnessesPage() as unknown as FakeNode;
  });
  rendered = harnessesPage() as unknown as FakeNode;

  const main = findNode(rendered, el => el.className.split(/\s+/).includes('harness-card-main'))!;
  const head = findById(rendered, 'harness-claude-cli')!;
  assert.equal(main.tag, 'div');
  assert.equal(main.onclick, undefined);
  assert.equal(head.tag, 'button');
  assert.equal(head.attrs['aria-label'], 'Claude Code. Open its page.');

  head.onclick!({});
  assert.equal(app.harness, 'claude-cli');
  goHarness(undefined, undefined, { fromKeyboard: true });
  assert.equal(app.harness, undefined);
  assert.equal(findById(rendered, 'harness-claude-cli')!.focused, 1);

  findById(rendered, 'harness-claude-cli')!.onclick!({});
  goHarness(undefined, undefined, { fromKeyboard: false });
  assert.equal(app.harness, undefined);
  assert.equal(findById(rendered, 'harness-claude-cli')!.focused, 0);

  app.busy = 'Working…';
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal('disabled' in findById(rendered, 'harness-claude-cli')!.attrs, true);
  app.busy = undefined;
  setRenderer(() => {});
});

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

test('locked home keeps every Manage switch named for its tool with lock reason and no card, question or dangling description', () => {
  app.home = makeHome({ managed: ALL_SIX.slice(1), leftOut: ['claude-cli'], allowed: false });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  assert.equal(findById(rendered, 'manage-claude-cli-info'), undefined);
  for (const tool of ALL_SIX) {
    const sw: FakeNode = findById(rendered, `manage-${tool}`)!;
    assert.ok(sw.attrs['aria-label']?.includes(`Manage ${SIX_NAMES[tool]}`), `locked ${tool} switch keeps tool name`);
    assert.match(sw.attrs.title ?? '', /Preview only/);
    assert.match(sw.attrs['aria-description'] ?? '', /Preview only/);
    assert.equal(sw.attrs['aria-describedby'], undefined, `locked ${tool} switch has no dangling aria-describedby`);
    assert.equal(findById(rendered, `manage-${tool}-text`), undefined);
  }
  assert.match(textOf(findNode(rendered, el => el.className.split(/\s+/).includes('tools-note'))), /^Preview only:/);
});

test('an unread kind shows ? even when a plugin supplies an item of that kind (matches Overview)', () => {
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
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const codexCard = findNode(rendered, el => el.className.split(/\s+/).includes('harness-card') && !!findById(el, 'harness-codex-cli'))!;
  const mcpRow = findAll(codexCard, el => el.className.split(/\s+/).includes('harness-count')).find(row => textOf(row).startsWith('MCP servers'));
  assert.equal(textOf(mcpRow), 'MCP servers?couldn’t be read');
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
  const enabledSw = findById(rendered, 'harness-plugin-switch-team-alpha')!;
  assert.equal('disabled' in enabledSw.attrs, false, 'switch is enabled whenever boxOf leaves box.off undefined');
  assert.equal(findById(rendered, 'harness-plugins-stopped'), undefined);

  // Missing CLI: box.line shows on the row and full box.off stays on hover/aria-description.
  putPageData(market.read, makeView({ canWrite: true, clis: { 'claude-cli': false } }));
  rendered = harnessesPage() as unknown as FakeNode;
  const lockedSw = findById(rendered, 'harness-plugin-switch-team-alpha')!;
  const lockedState = findNode(rendered, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
  assert.equal('disabled' in lockedSw.attrs, true);
  assert.equal(textOf(lockedState), 'No Claude Code command-line tool here');
  assert.match(lockedSw.attrs['aria-description'] ?? '', /command-line tool/);

  // Preview-only home: reason appears once above the list, not repeated on each row, and switches stay disabled with that reason.
  const preview = 'Preview only: changes are off here.';
  putPageData(market.read, makeView({ canWrite: false, reason: preview }));
  rendered = harnessesPage() as unknown as FakeNode;
  const previewNote = findById(rendered, 'harness-plugins-stopped')!;
  const previewSw = findById(rendered, 'harness-plugin-switch-team-alpha')!;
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
  assert.deepEqual([!!findById(rendered, 'harness-plugin-switch-team-alpha'), !!findById(rendered, 'harness-plugin-uninstall-team-alpha')], [true, true]);
  failPageData(market.read);
  rendered = harnessesPage() as unknown as FakeNode;
  assert.deepEqual([!!findById(rendered, 'harness-plugin-switch-team-alpha'), !!findById(rendered, 'harness-plugin-uninstall-team-alpha')], [true, true]);
  resetMarket();
});

const mkMarket = (source: string, name: string, plugins: { name: string; description: string; displayName?: string }[], states: Record<string, unknown>, switches: Record<string, unknown>) => ({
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
    const onSw = findById(rendered, 'harness-plugin-switch-team-one-shared-tool')!;
    assert.equal(onSw.attrs['aria-label'], 'shared-tool (team-one) in Claude Code');
    assert.equal(onSw.attrs.title, 'Click to turn shared-tool (team-one) off in Claude Code, kept installed: it stays off until you turn it on again. Undo turns it on again.');
    assert.equal(onSw.attrs['aria-description'], onSw.attrs.title);
    const onPage = findById(rendered, 'harness-plugin-team-one-shared-tool')!;
    assert.equal(onPage.attrs['aria-label'], 'Open shared-tool (team-one) in Plugin marketplaces');
    const offSw = findById(rendered, 'harness-plugin-switch-team-one-kept-off-tool')!;
    assert.equal(offSw.attrs['aria-label'], 'kept-off-tool in Claude Code');
    assert.equal(offSw.attrs.title, 'Click to turn kept-off-tool on in Claude Code alone. Undo turns it off again.');
    assert.equal(offSw.attrs['aria-description'], offSw.attrs.title);
  } finally { resetMarket(); }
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
    const staysState = findNode(rowOf('harness-plugin-team-one-stays-tool'), el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(staysState), 'Still installed');
    assert.match(staysState.attrs.title ?? '', /The plugin is off/);

    const unreadState = findNode(rowOf('harness-plugin-team-one-unread-tool'), el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(unreadState), 'Can’t be read now');
    assert.match(unreadState.attrs.title ?? '', /record of its plugins can’t be read now/);

    const stuckOnRow = rowOf('harness-plugin-team-two-incident-io');
    const stuckOnState = findNode(stuckOnRow, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(stuckOnState), 'Can’t be turned off here');
    const stuckOnMark = findById(stuckOnRow, 'harness-plugin-why-team-two-incident-io')!;
    const stuckOnCard = findById(stuckOnRow, 'harness-plugin-why-team-two-incident-io-card')!;
    assert.equal(stuckOnMark.classList.contains('info-mark'), true);
    assert.match(textOf(stuckOnCard), /Anthropic Directory.*\/plugin/);

    const stuckOffRow = rowOf('harness-plugin-dir-off-dir-off-tool');
    const stuckOffState = findNode(stuckOffRow, el => el.className.split(/\s+/).includes('harness-plugin-state'))!;
    assert.equal(textOf(stuckOffState), 'Off, kept installed · can’t be changed here');
    const stuckOffMark = findById(stuckOffRow, 'harness-plugin-why-dir-off-dir-off-tool')!;
    const stuckOffCard = findById(stuckOffRow, 'harness-plugin-why-dir-off-dir-off-tool-card')!;
    assert.equal(stuckOffMark.classList.contains('info-mark'), true);
    assert.match(textOf(stuckOffCard), /Anthropic Directory.*\/plugin/);

    assert.equal(findNode(rowOf('harness-plugin-team-one-kept-off-tool'), el => el.classList.contains('info-mark')), undefined);
  } finally { resetMarket(); }
});

test('Plugins tab names the marketplace on row, question, switch and Its page whenever another listed catalog shares the title, even with only one installed', () => {
  const { draw } = pluginsTabFixture();
  try {
    // Uninstall team-two's copy so only team-one's shared-tool is installed while both catalogs still list shared-tool.
    market.view!.marketplaces[1]!.states['shared-tool']!['claude-cli'] = { state: 'not-installed' };
    const { rowOf } = draw();
    const row = rowOf('harness-plugin-team-one-shared-tool');
    assert.equal(textOf(findNode(row, el => el.className.split(/\s+/).includes('harness-plugin-market'))), ' · team-one');
    assert.equal(findById(row, 'harness-plugin-switch-team-one-shared-tool')!.attrs['aria-label'], 'shared-tool (team-one) in Claude Code');
    assert.equal(findById(row, 'harness-plugin-team-one-shared-tool')!.attrs['aria-label'], 'Open shared-tool (team-one) in Plugin marketplaces');
    assert.equal(findNode(rowOf('harness-plugin-team-one-kept-off-tool'), el => el.className.split(/\s+/).includes('harness-plugin-market')), undefined);

    const detail = { skills: [], commands: [], agents: [], instructions: [], offered: true, installed: { 'claude-cli': { skills: [], commands: [], agents: [], instructions: [], version: '1.0.0' } } };
    market.details.set('/m1\u0000shared-tool', { reading: false, value: detail as never });
    market.asking = '/m1\u0000shared-tool\u0000claude-cli';
    const { rowOf: rowAfterAsk } = draw();
    const sharedAsk = findNode(rowAfterAsk('harness-plugin-team-one-shared-tool'), el => el.className.split(/\s+/).includes('uninstall-ask'))!;
    assert.match(textOf(sharedAsk), /^Uninstall shared-tool \(team-one\) from Claude Code\?/);

    market.details.set('/m1\u0000kept-off-tool', { reading: false, value: detail as never });
    market.asking = '/m1\u0000kept-off-tool\u0000claude-cli';
    const { rowOf: rowUniqueAsk } = draw();
    const uniqueAsk = findNode(rowUniqueAsk('harness-plugin-team-one-kept-off-tool'), el => el.className.split(/\s+/).includes('uninstall-ask'))!;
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
    const sharedRow = rowOf('harness-plugin-team-one-shared-tool');
    const pageBtn = findById(sharedRow, 'harness-plugin-team-one-shared-tool')!;
    const uninstallBtn = findById(sharedRow, 'harness-plugin-uninstall-team-one-shared-tool')!;
    const onSw = findById(sharedRow, 'harness-plugin-switch-team-one-shared-tool')!;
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
    const runningClick = findNode(rowOf('harness-plugin-team-one-shared-tool'), el => el.attrs['data-click'] === 'running')!;
    const waitingClick = findNode(rowOf('harness-plugin-team-one-kept-off-tool'), el => el.attrs['data-click'] === 'waiting')!;
    assert.equal(textOf(runningClick), 'Turning off in Claude Code…');
    assert.equal(textOf(waitingClick), 'Waiting to turn on in Claude Code');
    assert.equal(findById(rendered, 'harness-plugin-switch-team-one-shared-tool')!.attrs.title, 'Turning off in Claude Code…');
    assert.equal(findById(rendered, 'harness-plugin-switch-team-one-kept-off-tool')!.attrs.title, 'Waiting to turn on in Claude Code');
  } finally {
    drop(() => true);
    resetMarket();
  }
});

test('tool page tabs keep full labels, and the breadcrumb picks another managed tool from one named picker beside the tool’s mark', () => {
  app.home = makeHome({ managed: ALL_SIX });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'skills', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;
  const tabLabels = findAll(rendered, el => el.className.split(/\s+/).includes('harness-tab')).map(el => textOf(el));
  assert.deepEqual(tabLabels, ['Skills', 'MCP servers', 'Agents', 'Instructions', 'Plugins', 'About']);
  assert.equal(findAll(rendered, el => el.className.split(/\s+/).includes('harness-switch')).length, 0, 'no row of tool buttons under the header');

  const title = { tag: 'h1', className: 'page-title', attrs: {}, children: harnessTitle()! } as unknown as FakeNode;
  const back = findById(title, 'harness-back')!;
  assert.deepEqual([back.attrs['aria-label'], back.attrs.title, textOf(findNode(back, el => el.className.split(/\s+/).includes('crumb-word')))], ['Back to every harness', 'Back to every harness', 'Harnesses']);
  const picker = findById(title, 'harness-picker')!;
  assert.equal(picker.tag, 'select');
  assert.equal(picker.attrs['aria-label'], 'Switch harness');
  const options = findAll(picker, el => el.tag === 'option');
  assert.deepEqual(options.map(option => [(option as FakeNode & { value?: string }).value, textOf(option)]), ALL_SIX.map(tool => [tool, SIX_NAMES[tool]]));
  assert.deepEqual(options.filter(option => 'selected' in option.attrs).map(option => textOf(option)), ['Claude Code'], 'the open tool is the one chosen');
  // The brand mark is beside the picker, never inside it (a select holds only its options).
  assert.equal(findAll(picker, el => el !== picker && el.tag !== 'option').length, 0);
  (picker as FakeNode & { onchange: (event: unknown) => void }).onchange({ target: { value: 'codex-cli' } });
  assert.equal(app.harness, 'codex-cli');
  app.harness = 'claude-cli';

  // One managed tool: its plain name, nothing to pick.
  app.home = makeHome({ managed: ['claude-cli'] });
  const alone = { tag: 'h1', className: 'page-title', attrs: {}, children: harnessTitle()! } as unknown as FakeNode;
  assert.deepEqual([findById(alone, 'harness-picker'), textOf(findNode(alone, el => el.className.split(/\s+/).includes('title-harness')))], [undefined, 'Claude Code']);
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
    const staleRow = rows.find(row => !!findById(row, 'harness-plugin-team-stale'))!;
    const update = findById(staleRow, 'harness-plugin-update-stale@team')!;
    assert.deepEqual([textOf(update), update.attrs.title], ['Update to 2.0.0 in Claude Code', 'Updates it in Claude Code now. An update can’t be undone.']);
    const actions = findNode(staleRow, el => el.classList.contains('harness-plugin-actions'))!.children as FakeNode[];
    assert.equal(actions.indexOf(update) + 1, actions.indexOf(findById(staleRow, 'harness-plugin-uninstall-team-stale')!), 'Update sits right before Uninstall…');
    assert.equal(findById(rows.find(row => !!findById(row, 'harness-plugin-team-fresh'))!, 'harness-plugin-update-fresh@team'), undefined, 'an up-to-date plugin offers none');
    update.onclick!({ stopPropagation() {} });
    for (let round = 0; round < 20; round++) await new Promise(done => setImmediate(done));
    assert.deepEqual(updatedIn, [['claude-cli']], 'Copilot CLI’s copy, behind too, is left for its own tab');
  } finally { resetMarket(); }
});

test('capability reasons live on a keyboard-accessible dash mark naming whose limit it is with no inline prose', () => {
  app.home = makeHome({ managed: ['pi-cli', 'antigravity-cli'] });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const antigravity = findById(rendered, 'harness-card-antigravity-cli')!;
  const agentsRow = findAll(antigravity, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === 'Agents')!;
  const agentsVal = findNode(agentsRow, el => el.classList.contains('harness-count-value'))!;
  const agentsDash = findById(agentsRow, 'harness-antigravity-cli-agents-reason')!;
  const agentsCard = findById(agentsRow, 'harness-antigravity-cli-agents-reason-card')!;
  assert.equal(agentsVal.classList.contains('harness-count-span'), true);
  assert.equal(agentsVal.classList.contains('tone-faint'), false);
  assert.equal(agentsDash.tag, 'button');
  assert.equal(agentsDash.classList.contains('info-mark'), true);
  assert.equal(agentsDash.classList.contains('harness-count-dash'), true);
  assert.equal(textOf(agentsDash), '—');
  assert.equal(agentsDash.attrs['aria-describedby'], 'harness-antigravity-cli-agents-reason-card');
  assert.match(agentsDash.attrs['aria-label'] ?? '', /Antigravity Agents/);
  assert.equal(agentsCard.attrs.role, 'tooltip');
  assert.equal(agentsCard.attrs.popover, 'manual');
  assert.equal(textOf(agentsCard), 'Central Knot doesn’t handle agents for Antigravity.');
  assert.equal(findNode(agentsRow, el => el.classList.contains('harness-count-note')), undefined);

  const pi = findById(rendered, 'harness-card-pi-cli')!;
  const pluginsRow = findAll(pi, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === 'Plugins')!;
  const pluginsVal = findNode(pluginsRow, el => el.classList.contains('harness-count-value'))!;
  const pluginsDash = findById(pluginsRow, 'harness-pi-cli-plugins-reason')!;
  const pluginsCard = findById(pluginsRow, 'harness-pi-cli-plugins-reason-card')!;
  assert.equal(pluginsVal.classList.contains('harness-count-span'), true);
  assert.equal(pluginsVal.classList.contains('tone-faint'), false);
  assert.equal(pluginsDash.tag, 'button');
  assert.equal(textOf(pluginsDash), 'Items only');
  assert.equal(pluginsDash.attrs['aria-label'], 'Items only, about Pi Plugins');
  assert.equal(pluginsDash.attrs['aria-describedby'], 'harness-pi-cli-plugins-reason-card');
  assert.equal(textOf(pluginsCard), 'Pi takes a plugin’s items, not the plugin');
  assert.equal(findNode(pluginsRow, el => el.classList.contains('harness-count-note')), undefined);
});

test('existing instruction files link to their Instructions tab, empty files keep (empty) plain, and no file yet stays plain', () => {
  app.home = makeHome({ managed: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'] });
  Object.assign(app, {
    page: 'harnesses', harness: undefined, harnessTab: 'skills', busy: undefined,
    instructions: {
      state: 'ready', gen: 0,
      data: [
        { tool: 'claude-cli', path: '/home/.claude/CLAUDE.md', exists: true, text: 'Be brief.\n' },
        { tool: 'copilot-cli', path: '/home/.copilot/copilot-instructions.md', exists: true, text: 'Rules.\n' },
        { tool: 'codex-cli', path: '/home/.codex/AGENTS.md', exists: true, text: '   \n' },
        { tool: 'pi-cli', path: '/home/.pi/agent/AGENTS.md', exists: false, text: '' },
      ],
    },
  });
  rendered = harnessesPage() as unknown as FakeNode;

  const rowIn = (card: FakeNode, label: string) => findAll(card, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === label)!;
  const claude = findById(rendered, 'harness-card-claude-cli')!;
  const claudeInsLink = findById(claude, 'harness-claude-cli-instructions')!;
  assert.equal(claudeInsLink.tag, 'button');
  assert.equal(claudeInsLink.classList.contains('harness-count-link'), true);
  assert.equal(textOf(claudeInsLink), 'CLAUDE.md');
  assert.equal(claudeInsLink.attrs.title, 'Open Claude Code’s Instructions tab');
  claudeInsLink.onclick!({});
  assert.equal(app.harness, 'claude-cli');
  assert.equal(app.harnessTab, 'instructions');
  app.harness = undefined;
  app.harnessTab = 'skills';

  app.busy = 'Working…';
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal('disabled' in findById(rendered, 'harness-claude-cli-instructions')!.attrs, true);
  app.busy = undefined;
  rendered = harnessesPage() as unknown as FakeNode;

  const copilotIns = rowIn(findById(rendered, 'harness-card-copilot-cli')!, 'Instructions');
  assert.equal(findNode(copilotIns, el => el.classList.contains('harness-count-value')), undefined);
  const copilotInsNote = findNode(copilotIns, el => el.classList.contains('harness-count-note'))!;
  assert.equal(copilotInsNote.classList.contains('harness-count-span'), true);
  assert.equal(textOf(copilotInsNote), 'copilot-instructions.md');
  assert.equal(findById(copilotIns, 'harness-copilot-cli-instructions')?.attrs.title, 'Open Copilot CLI’s Instructions tab');

  const codexIns = rowIn(findById(rendered, 'harness-card-codex-cli')!, 'Instructions');
  assert.equal(textOf(findNode(codexIns, el => el.classList.contains('harness-count-span'))), 'AGENTS.md (empty)');
  assert.equal(textOf(findById(codexIns, 'harness-codex-cli-instructions')), 'AGENTS.md');

  const piIns = rowIn(findById(rendered, 'harness-card-pi-cli')!, 'Instructions');
  assert.equal(findNode(piIns, el => el.classList.contains('harness-count-value')), undefined);
  assert.equal(findNode(piIns, el => el.classList.contains('harness-count-span'))?.textContent, 'no file yet');
  assert.equal(findById(piIns, 'harness-pi-cli-instructions'), undefined);
});

test('failed instructions read shows ? with couldn’t be read, matching every other unread row', () => {
  app.home = makeHome({ managed: ['claude-cli'] });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'failed', data: undefined, gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const claude = findById(rendered, 'harness-card-claude-cli')!;
  const insRow = findAll(claude, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === 'Instructions')!;
  assert.equal(textOf(findNode(insRow, el => el.classList.contains('harness-count-value'))), '?');
  assert.equal(textOf(findNode(insRow, el => el.classList.contains('harness-count-note'))), 'couldn’t be read');
  assert.equal(findById(insRow, 'harness-claude-cli-instructions'), undefined);
});

test('plugin count hides installed and bare counts describe what they count without claiming copies match', () => {
  const skillFact = (key: string, tool: HarnessId, on: boolean) => ({
    key, name: key, description: '', on, except: [], copies: { [tool]: { contentId: 'h1', directory: `/home/${key}` } },
  });
  const mcpFact = (key: string, tool: HarnessId) => ({
    key, name: key, description: '', on: true, except: [], copies: { [tool]: { contentId: 'h2', directory: `/home/${key}` } },
  });
  app.home = makeHome({
    managed: ['claude-cli', 'copilot-cli', 'pi-cli'],
    skills: [skillFact('alpha', 'pi-cli', true), skillFact('beta', 'pi-cli', true), skillFact('draft', 'claude-cli', false), skillFact('synced-one', 'claude-cli', true)],
    skillsLibrary: { alpha: { applied: { 'pi-cli': 'h1' } }, beta: { applied: { 'pi-cli': 'h1' } }, 'synced-one': { applied: { 'claude-cli': 'h1' } } },
    mcp: [mcpFact('docs', 'pi-cli')],
    pluginItems: [
      { tool: 'claude-cli', plugin: 'kit-a', marketName: 'team', source: 'team/m', items: [{ kind: 'skill', name: 'p1', description: '' }] },
      { tool: 'claude-cli', plugin: 'kit-b', marketName: 'team', source: 'team/m', items: [] },
      { tool: 'copilot-cli', plugin: 'kit-a', marketName: 'team', source: 'team/m', items: [] },
    ],
  });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const rowIn = (card: FakeNode, label: string) => findAll(card, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === label)!;
  const claude = findById(rendered, 'harness-card-claude-cli')!;
  const claudePlugins = rowIn(claude, 'Plugins');
  const claudePluginsVal = findNode(claudePlugins, el => el.classList.contains('harness-count-value'))!;
  assert.equal(textOf(claudePluginsVal), '2');
  assert.equal(claudePluginsVal.attrs['aria-description'], '2 installed plugins');
  assert.equal(textOf(findNode(claudePlugins, el => el.classList.contains('harness-count-note'))), '');

  const claudeSkills = rowIn(claude, 'Skills');
  const claudeSkillsVal = findNode(claudeSkills, el => el.classList.contains('harness-count-value'))!;
  assert.equal(textOf(claudeSkillsVal), '3');
  assert.equal(claudeSkillsVal.attrs['aria-description'], undefined);
  const claudeSkillParts = findAll(claudeSkills, el => el.classList.contains('harness-count-part')).map(textOf);
  assert.deepEqual(claudeSkillParts, ['1 synced', '1 not synced', '1 from plugins']);

  const copilotPluginsVal = findNode(rowIn(findById(rendered, 'harness-card-copilot-cli')!, 'Plugins'), el => el.classList.contains('harness-count-value'))!;
  assert.equal(copilotPluginsVal.attrs['aria-description'], '1 installed plugin');

  const pi = findById(rendered, 'harness-card-pi-cli')!;
  const piSkillsVal = findNode(rowIn(pi, 'Skills'), el => el.classList.contains('harness-count-value'))!;
  assert.equal(textOf(piSkillsVal), '2');
  assert.equal(piSkillsVal.attrs['aria-description'], '2 skills');
  const piMcpVal = findNode(rowIn(pi, 'MCP servers'), el => el.classList.contains('harness-count-value'))!;
  assert.equal(textOf(piMcpVal), '1');
  assert.equal(piMcpVal.attrs['aria-description'], '1 MCP server');
});

test('wrapper ids stay distinct from the managed heading id, Manage shares the footer with path, and Cowork, unread, desktop-only and folder-only meanings stay available', () => {
  app.home = makeHome({
    managed: ['claude-cli', 'pi-cli'],
    leftOut: ['copilot-cli'],
    missing: ['codex-cli'],
    pluginRecordsUnread: ['claude-cli'],
    snapshots: [
      { harness: 'claude-cli', root: '/home/.claude', discovery: 'found', detection: 'App only', probe: { detail: '' }, app: { name: 'Claude desktop', version: '4.16336.0', carries: 'Code tab', carriedVersion: '2.1.317' }, skills: [], issues: [] },
      { harness: 'pi-cli', root: '/home/.pi/agent', discovery: 'found', detection: 'App only', probe: { detail: '' }, app: { name: 'pi-gui (third-party)', version: '0.4.0' }, skills: [], issues: [] },
      { harness: 'copilot-cli', root: '/home/.copilot', discovery: 'found', detection: 'Installed', probe: { version: '1.0.114', detail: '' }, skills: [], issues: [] },
      { harness: 'codex-cli', root: '/home/.codex', discovery: 'found', detection: 'Config found but app not detected', probe: { detail: '' }, skills: [], issues: [] },
    ],
  });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const claudeCard = findById(rendered, 'harness-card-claude-cli')!;
  const claudeHead = findById(rendered, 'harness-claude-cli')!;
  assert.equal(claudeCard.tag, 'div');
  assert.equal(claudeHead.tag, 'button');
  assert.equal(textOf(claudeCard).includes('Cowork—uses the plugins in your Claude account'), true);
  assert.equal(textOf(claudeCard).includes('Plugins?its record couldn’t be read'), true);
  const claudeFoot = findNode(claudeCard, el => el.classList.contains('harness-card-foot'))!;
  assert.ok(findNode(claudeFoot, el => el.classList.contains('harness-manage')));
  // A managed card's switch says it all on its own hover: no (?) beside Managed, on the first managed card or any other.
  const manageAreas = ['claude-cli', 'pi-cli'].map(tool => findNode(findById(rendered, `harness-card-${tool}`), el => el.classList.contains('harness-manage')));
  assert.deepEqual(manageAreas.map(area => [!!area, findNode(area, el => el.classList.contains('info-mark'))?.attrs.id]), [[true, undefined], [true, undefined]]);
  const claudePath = findNode(claudeFoot, el => el.classList.contains('harness-card-path'))!;
  assert.equal(textOf(findNode(claudePath, el => el.classList.contains('middle-tail'))), '/.claude');

  const piCard = findById(rendered, 'harness-card-pi-cli')!;
  assert.equal(textOf(piCard).includes('pi-gui (third-party) 0.4.0 · no CLI found'), true);

  const copilotCard = findById(rendered, 'harness-card-copilot-cli')!;
  assert.equal(copilotCard.classList.contains('harness-card-out'), true);
  assert.equal(copilotCard.attrs['aria-label'], 'Copilot CLI: not managed');
  assert.equal(findById(rendered, 'harness-copilot-cli'), undefined);
  assert.equal(findById(rendered, 'harness-copilot-cli-instructions'), undefined);
  assert.equal(findNode(copilotCard, el => el.classList.contains('harness-card-next')), undefined);
  assert.equal(findNode(claudeCard, el => el.classList.contains('harness-manage-note')), undefined);
  assert.equal(textOf(findNode(copilotCard, el => el.classList.contains('harness-manage-label'))), 'Not managed');
  assert.equal(textOf(findNode(copilotCard, el => el.classList.contains('harness-manage-note'))), 'Central Knot writes nothing here.');
  assert.equal(textOf(copilotCard).includes('Left out of sync'), false);
  assert.match(findById(copilotCard, 'manage-copilot-cli')?.attrs['aria-label'] ?? '', /^Manage Copilot CLI: off\./);
  assert.equal(textOf(findById(copilotCard, 'manage-copilot-cli-info-card')),
    'Central Knot leaves Copilot CLI out of sync. Its switch asks before managing it again.');
  const copilotFoot = findNode(copilotCard, el => el.classList.contains('harness-card-foot'))!;
  assert.ok(findNode(copilotFoot, el => el.classList.contains('harness-manage')));
  assert.ok(findNode(copilotFoot, el => el.classList.contains('harness-card-path')));

  const codexCard = findById(rendered, 'harness-card-codex-cli')!;
  assert.equal(codexCard.classList.contains('harness-card-missing'), true);
  assert.equal(findById(rendered, 'harness-codex-cli'), undefined);
  assert.equal(findById(rendered, 'harness-codex-cli-instructions'), undefined);
  assert.equal(textOf(codexCard).includes('Not found · only its folder is here'), true);
  assert.equal(textOf(codexCard).includes('Install Codex, then Refresh.'), true);
});

test('practice and folder homes show compact mode label with infoMark instead of the standing sentence, alongside lock note, and omit the redundant profile banner', () => {
  const expectedCard = `Installed apps aren’t checked here. Switch to ${realHomeName} in the sidebar to see their versions.`;
  for (const [mode, label, about] of [['fixture', 'Practice copy', 'About Practice copy'], ['custom', 'A folder', 'About Folder home']] as const) {
    app.home = { ...makeHome({ managed: ['claude-cli'] }), mode };
    Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
    rendered = harnessesPage() as unknown as FakeNode;
    const note = findNode(rendered, el => el.classList.contains('tools-note'))!;
    const modeEl = findNode(note, el => el.classList.contains('tools-note-mode'))!;
    const mark = findById(modeEl, 'tools-mode-info')!;
    assert.equal(note.children.some(child => typeof child === 'object' && (child as FakeNode).tag === 'svg'), false, `${mode}: no duplicate leading info icon`);
    assert.equal(findById(rendered, 'tools-open-real'), undefined);
    assert.equal(modeEl.children[0], label);
    assert.equal(mark.attrs['aria-label'], about);
    assert.equal(textOf(findById(modeEl, 'tools-mode-info-card')), expectedCard);
  }
  app.home = {
    ...makeHome({ managed: ['claude-cli'], allowed: false }),
    mode: 'fixture',
    profiles: { profiles: [{ id: 'p1', name: 'Incident', items: [], switchesPluginItems: true }] },
  } as unknown as HomeView;
  rendered = harnessesPage() as unknown as FakeNode;
  const note = findNode(rendered, el => el.classList.contains('tools-note'))!;
  const span = note.children.find(child => typeof child === 'object' && (child as FakeNode).tag === 'span') as FakeNode;
  assert.equal(note.children.some(child => typeof child === 'object' && (child as FakeNode).tag === 'svg'), true, 'locked note keeps leading icon');
  assert.match(textOf(span), /^Preview only:/);
  assert.ok(findById(span, 'tools-mode-info'));
  assert.equal(findById(rendered, 'harnesses-profile'), undefined, 'redundant Profile in use banner is omitted from Harnesses');
  assert.equal(findNode(rendered, el => el.classList.contains('tools-note-profile')), undefined);
});

test('Harnesses shows Plugins 0 when known-zero (preserving ? when unread) and reports cross-tool loads via loads[tool].in separately from unsynced own copies', () => {
  const viaClaude = (key: string) => ({
    key, name: key, description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    loads: { 'opencode-cli': { folder: key, name: key, skillFile: `/home/.claude/skills/${key}/SKILL.md`, in: 'claude-cli', switchedOff: false } },
  });
  const viaCodex = (key: string) => ({
    key, name: key, description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    loads: { 'opencode-cli': { folder: key, name: key, skillFile: `/home/.codex/skills/${key}/SKILL.md`, in: 'codex-cli', switchedOff: false } },
  });
  const viaUnknown = (key: string) => ({
    key, name: key, description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    loads: { 'opencode-cli': { folder: key, name: key, skillFile: `/home/.agents/skills/${key}/SKILL.md`, switchedOff: false } },
  });
  const ownAndLoads = {
    key: 'own-copy', name: 'own-copy', description: '',
    copies: { 'opencode-cli': { hash: 'h1', directory: '/home/.config/opencode/skills/own-copy', rootLabel: '~/.config/opencode/skills', lines: 3, modified: '2026-10-01T00:00:00Z', summary: '', writable: true, folder: 'own-copy' } },
    loads: { 'opencode-cli': { folder: 'own-copy', name: 'own-copy', skillFile: '/home/.config/opencode/skills/own-copy/SKILL.md', in: 'claude-cli', switchedOff: false } },
    on: false, except: [], cannot: {}, edited: [],
  };
  const pluginAndLoads = {
    key: 'from-plug', name: 'from-plug', description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    plugin: { 'opencode-cli': { plugin: 'kit', marketplace: 'team' } },
    loads: { 'opencode-cli': { folder: 'from-plug', name: 'from-plug', skillFile: '/home/.claude/skills/from-plug/SKILL.md', in: 'claude-cli', switchedOff: false } },
  };
  app.home = makeHome({
    managed: ['claude-cli', 'codex-cli', 'opencode-cli'],
    pluginRecordsUnread: ['claude-cli'],
    skills: [viaClaude('s1'), viaClaude('s2'), ownAndLoads, pluginAndLoads],
    pluginItems: [],
  });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  const rowIn = (card: FakeNode, label: string) => findAll(card, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === label);
  // Codex has known 0 plugins -> renders Plugins 0 with aria-description "0 installed plugins".
  const codexPlugins = rowIn(findById(rendered, 'harness-card-codex-cli')!, 'Plugins');
  assert.ok(codexPlugins, 'Codex card renders Plugins row even at 0');
  const codexPluginsVal = findNode(codexPlugins, el => el.classList.contains('harness-count-value'))!;
  assert.equal(textOf(codexPluginsVal), '0');
  assert.equal(codexPluginsVal.attrs['aria-description'], '0 installed plugins');
  // Claude Code has unreadable plugin record -> still shows ?, NOT 0.
  const claudePlugins = rowIn(findById(rendered, 'harness-card-claude-cli')!, 'Plugins')!;
  assert.equal(textOf(findNode(claudePlugins, el => el.classList.contains('harness-count-value'))), '?');

  // OpenCode: 2 via Claude Code (loads.in === 'claude-cli', no own copy, no plugin), 2 unsynced (own-copy + from-plug).
  const ocSkills = rowIn(findById(rendered, 'harness-card-opencode-cli')!, 'Skills')!;
  assert.equal(textOf(findNode(ocSkills, el => el.classList.contains('harness-count-value'))), '4');
  const ocParts = findAll(ocSkills, el => el.classList.contains('harness-count-part')).map(textOf);
  assert.deepEqual(ocParts, ['2 not synced', '2 via Claude Code']);

  // Pure uniform cross-tool reads: no "not synced" at all.
  app.home = makeHome({ managed: ['claude-cli', 'opencode-cli'], skills: [viaClaude('s1'), viaClaude('s2')] });
  rendered = harnessesPage() as unknown as FakeNode;
  const ocUniform = rowIn(findById(rendered, 'harness-card-opencode-cli')!, 'Skills')!;
  assert.equal(textOf(findNode(ocUniform, el => el.classList.contains('harness-count-note'))), '2 via Claude Code');

  // Mixed distinct other tools -> generic "read from other tools".
  app.home = makeHome({ managed: ['claude-cli', 'codex-cli', 'opencode-cli'], skills: [viaClaude('s1'), viaCodex('s2')] });
  rendered = harnessesPage() as unknown as FakeNode;
  const ocMixed = rowIn(findById(rendered, 'harness-card-opencode-cli')!, 'Skills')!;
  assert.equal(textOf(findNode(ocMixed, el => el.classList.contains('harness-count-note'))), '2 read from other tools');

  // Symlink / ~/.agents/skills (no loads.in) or self-tool loads.in stay in "not synced", never "read from other tools".
  const viaSelf = {
    key: 'self-link', name: 'self-link', description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    loads: { 'opencode-cli': { folder: 'self-link', name: 'self-link', skillFile: '/home/.config/opencode/skills/self-link/SKILL.md', in: 'opencode-cli' as const, switchedOff: false } },
  };
  app.home = makeHome({ managed: ['claude-cli', 'opencode-cli'], skills: [viaUnknown('s1'), viaSelf] });
  rendered = harnessesPage() as unknown as FakeNode;
  const ocLocalLinks = rowIn(findById(rendered, 'harness-card-opencode-cli')!, 'Skills')!;
  assert.equal(textOf(findNode(ocLocalLinks, el => el.classList.contains('harness-count-note'))), '2 not synced');
});

test('Harnesses Plugins tab shows Update to <target> in <tool> when a known newer release exists (folder or cached external manifest), and keeps generic Update in <tool> for same-version content refreshes or unknown version', () => {
  resetMarket();
  drop(() => true);
  app.home = makeHome({ managed: ['claude-cli'] });
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins', busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  const whole = { 'claude-cli': { wanted: true, has: 'whole', takes: true } };
  putPageData(market.read, {
    home: '/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [mkMarket('/m1', 'team', [
      { name: 'ext-ver', description: 'External newer manifest.', version: '0.4.1' } as never,
      { name: 'same-ver', description: 'Same version, changed content.', version: '1.0.0', folder: '/m1/plugins/same-ver' } as never,
      { name: 'no-ver', description: 'Unknown installed version.', version: '2.0.0', folder: '/m1/plugins/no-ver' } as never,
    ], {
      'ext-ver': { 'claude-cli': { state: 'installed', version: '0.4.1', path: '/e1' } },
      'same-ver': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/s1' } },
      'no-ver': { 'claude-cli': { state: 'installed', path: '/n1' } },
    }, {
      'ext-ver': { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'ext-ver', on: true, except: [] }, tools: whole },
      'same-ver': { entry: { id: 'e2', source: '/m1', marketName: 'team', plugin: 'same-ver', on: true, except: [] }, tools: whole },
      'no-ver': { entry: { id: 'e3', source: '/m1', marketName: 'team', plugin: 'no-ver', on: true, except: [] }, tools: whole },
    })],
  } as unknown as PluginsView);
  const diffDetail = (version: string | undefined) => ({
    offered: true, version,
    skills: [{ name: 's', path: 'skills/s/SKILL.md', text: 'new body' }], commands: [], agents: [], mcp: [], hooks: [], instructions: [],
    installed: { 'claude-cli': { skills: [{ name: 's', path: 'skills/s/SKILL.md', text: 'old body' }], commands: [], agents: [], mcp: [], hooks: [], instructions: [] } },
  });
  market.details.set(pluginKey('/m1', 'ext-ver'), { reading: false, value: diffDetail('0.5.0') as never });
  market.details.set(pluginKey('/m1', 'same-ver'), { reading: false, value: diffDetail('1.0.0') as never });
  market.details.set(pluginKey('/m1', 'no-ver'), { reading: false, value: diffDetail('2.0.0') as never });
  try {
    rendered = harnessesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-ext-ver@team')), 'Update to 0.5.0 in Claude Code');
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-same-ver@team')), 'Update in Claude Code');
    assert.equal(textOf(findById(rendered, 'harness-plugin-update-no-ver@team')), 'Update in Claude Code');
  } finally { resetMarket(); }
});

test('Harnesses cards apply warning class to plain unread spans across kinds, failed instructions (no prior data) and unknown plugin records, leaving pending, unsupported and routine rows distinct', () => {
  app.home = makeHome({
    managed: ['claude-cli', 'pi-cli', 'antigravity-cli'],
    mcpUnread: ['claude-cli'],
    pluginRecordsUnread: ['claude-cli'],
    snapshots: [
      { harness: 'claude-cli', root: '/home/.claude', discovery: 'found', detection: 'App only', probe: { detail: '' }, app: { name: 'Claude desktop', version: '4.16336.0', carries: 'Code tab', carriedVersion: '2.1.317' }, skills: [], issues: [] },
      { harness: 'pi-cli', root: '/home/.pi/agent', discovery: 'found', detection: 'Installed', probe: { version: '1.6.0', detail: '' }, skills: [], issues: [] },
      { harness: 'antigravity-cli', root: '/home/.gemini/config', discovery: 'found', detection: 'Installed', probe: { version: '1.5.14', detail: '' }, skills: [], issues: [] },
    ],
  });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'failed', data: undefined, gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;
  const rowIn = (card: FakeNode, label: string) => findAll(card, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === label)!;
  const claude = findById(rendered, 'harness-card-claude-cli')!;
  for (const label of ['MCP servers', 'Instructions', 'Plugins']) {
    const row = rowIn(claude, label);
    const val = findNode(row, el => el.classList.contains('harness-count-value'))!;
    const note = findNode(row, el => el.classList.contains('harness-count-note'))!;
    assert.deepEqual([val.tag, val.classList.contains('harness-count-warn'), note.tag, note.classList.contains('harness-count-warn')], ['span', true, 'span', true], `${label} unread row uses warning spans`);
  }
  const cowork = rowIn(claude, 'Cowork');
  assert.equal(findNode(cowork, el => el.classList.contains('harness-count-warn')), undefined, 'Cowork dash stays non-warning');
  const agAgents = rowIn(findById(rendered, 'harness-card-antigravity-cli')!, 'Agents');
  assert.equal(findNode(agAgents, el => el.classList.contains('harness-count-warn')), undefined, 'unsupported capability dash stays non-warning');
  // Pending instructions: faint ellipsis, not warning.
  Object.assign(app, { instructions: { state: 'reading', data: undefined, gen: 1 } });
  rendered = harnessesPage() as unknown as FakeNode;
  const pendingIns = rowIn(findById(rendered, 'harness-card-claude-cli')!, 'Instructions');
  assert.equal(findNode(pendingIns, el => el.classList.contains('harness-count-warn')), undefined, 'pending ellipsis stays non-warning');
});

test('Harnesses differing-copies links name a singleton item (with via owner when loaded from another tool) inside a wrapping label span, keep plural copy for 2+, and render a separate unread-reason infoMark when unreadReasons is provided', () => {
  const differing = (key: string, name: string, extra: Record<string, unknown> = {}) => ({
    key, name, description: '', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': { hash: `h-c-${key}` }, 'copilot-cli': { hash: `h-p-${key}` } },
    takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } },
    ...extra,
  });
  const styleCheck = differing('style-check', 'style-check', {
    loads: { 'opencode-cli': { folder: 'style-check', name: 'style-check', skillFile: '/home/.claude/skills/style-check/SKILL.md', in: 'claude-cli', switchedOff: false } },
  });
  const reason = '/home/.copilot/mcp-config.json could not be read as JSON, so its servers are not offered and it is never written.';
  app.home = makeHome({
    managed: ['claude-cli', 'copilot-cli', 'opencode-cli'],
    skills: [styleCheck],
    mcpUnread: ['copilot-cli', 'claude-cli'],
    mcpUnreadReasons: { 'copilot-cli': reason },
  });
  Object.assign(app, { page: 'harnesses', harness: undefined, busy: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  rendered = harnessesPage() as unknown as FakeNode;

  // Singleton with own copy -> "<name> has different copies" inside a wrapping label span with trailing icon bound to its final word.
  const claudeDiffer = findById(rendered, 'harness-claude-cli-differ-skills')!;
  const claudeLabel = findNode(claudeDiffer, el => el.classList.contains('harness-card-attention-label'))!;
  const claudeTail = findNode(claudeLabel, el => el.classList.contains('harness-card-attention-tail'))!;
  assert.equal(textOf(claudeLabel), 'style-check has different copies');
  assert.equal(claudeDiffer.children.length, 2, 'leading glyph + label carrying inline trailing icon');
  assert.ok(claudeTail && findNode(claudeTail, el => el.tag === 'svg'), 'trailing glyph sits inside unbreakable inline tail span');

  // Singleton loaded via another tool (no own copy, no plugin placement) -> adds "(via Claude Code)" with trailing glyph bound to "Code)".
  const ocDiffer = findById(rendered, 'harness-opencode-cli-differ-skills')!;
  const ocLabel = findNode(ocDiffer, el => el.classList.contains('harness-card-attention-label'))!;
  const ocTail = findNode(ocLabel, el => el.classList.contains('harness-card-attention-tail'))!;
  assert.equal(textOf(ocLabel), 'style-check has different copies (via Claude Code)');
  assert.equal(textOf(ocTail), 'Code)');
  assert.ok(findNode(ocTail, el => el.tag === 'svg'));

  // When OpenCode also has its own copy or a plugin placement, omit "(via ...)".
  const ownAndLoaded = differing('own-clash', 'own-clash', {
    copies: { 'claude-cli': { hash: 'h1' }, 'copilot-cli': { hash: 'h2' }, 'opencode-cli': { hash: 'h1' } },
    loads: { 'opencode-cli': { folder: 'own-clash', name: 'own-clash', skillFile: '/home/.claude/skills/own-clash/SKILL.md', in: 'claude-cli', switchedOff: false } },
  });
  app.home = makeHome({ managed: ['claude-cli', 'copilot-cli', 'opencode-cli'], skills: [ownAndLoaded] });
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal(textOf(findById(rendered, 'harness-opencode-cli-differ-skills')), 'own-clash has different copies');

  // 2+ differing items -> keeps plural wording.
  const second = differing('lint-check', 'lint-check');
  app.home = makeHome({
    managed: ['claude-cli', 'copilot-cli', 'opencode-cli'],
    skills: [styleCheck, second],
    mcpUnread: ['copilot-cli', 'claude-cli'],
    mcpUnreadReasons: { 'copilot-cli': reason },
  });
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal(textOf(findById(rendered, 'harness-claude-cli-differ-skills')), '2 skills with different copies');

  // Unread MCP row with unreadReasons renders passive warning spans AND a separate keyboard-accessible infoMark beside the note.
  const rowIn = (card: FakeNode, label: string) => findAll(card, el => el.classList.contains('harness-count')).find(row => textOf(row.children[0]) === label)!;
  const copilotMcp = rowIn(findById(rendered, 'harness-card-copilot-cli')!, 'MCP servers');
  const copilotVal = findNode(copilotMcp, el => el.classList.contains('harness-count-value'))!;
  const copilotNote = findNode(copilotMcp, el => el.classList.contains('harness-count-note'))!;
  const unreadMark = findById(copilotMcp, 'harness-copilot-cli-mcp-unread-reason')!;
  const unreadCard = findById(copilotMcp, 'harness-copilot-cli-mcp-unread-reason-card')!;
  assert.deepEqual([copilotVal.tag, copilotVal.classList.contains('harness-count-warn'), copilotNote.tag, copilotNote.classList.contains('harness-count-warn'), textOf(copilotNote)],
    ['span', true, 'span', true, 'couldn’t be read']);
  assert.equal(unreadMark.tag, 'button');
  assert.equal(unreadMark.classList.contains('info-mark'), true);
  assert.equal(unreadMark.attrs['aria-describedby'], 'harness-copilot-cli-mcp-unread-reason-card');
  assert.equal(textOf(unreadCard), reason);
  // Tool unread without a keyed reason renders no unread-reason mark.
  const claudeMcp = rowIn(findById(rendered, 'harness-card-claude-cli')!, 'MCP servers');
  assert.equal(findById(claudeMcp, 'harness-claude-cli-mcp-unread-reason'), undefined);
});

test('W14: Harnesses inline singleton copy chooser owns one panel, clears file across cards & tool tabs, stays mutually exclusive with Manage, yields Escape to file first, retries on failure, and restores focus', async () => {
  const OLD = '2026-09-01T00:00:00.000Z';
  const copy = (tool: HarnessId, hash: string) => ({
    hash, directory: `/home/.${tool}/skills/style-check`, rootLabel: '', folder: 'style-check', lines: 5, modified: OLD, summary: `Copy in ${tool}`, writable: true,
  });
  const differing = (key: string, name: string, extra: Record<string, unknown> = {}) => ({
    key, name, description: 'Style check.', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p') },
    takeInAnswers: { click: { wait: 'choice' as const, latest: 'h-c' }, rule: { wait: 'choice' as const, latest: 'h-c' } },
    choiceWrites: { 'h-c': ['copilot-cli'], 'h-p': ['claude-cli'] },
    ...extra,
  });
  const styleCheck = differing('style-check', 'style-check', {
    loads: { 'opencode-cli': { folder: 'style-check', name: 'style-check', skillFile: '/home/.claude/skills/style-check/SKILL.md', in: 'claude-cli', switchedOff: false } },
  });
  const homeWith = (skills: Record<string, unknown>[], managed: HarnessId[] = ['claude-cli', 'copilot-cli', 'opencode-cli'], leftOut: HarnessId[] = ['codex-cli']) => {
    const present = [...managed, ...leftOut];
    const snapshots = present.map(harness => ({
      harness, root: `/home/.${harness}`, discovery: 'found', detection: 'Installed', probe: { version: '1.0.0', detail: '' },
      skills: skills.flatMap(entry => {
        const copies = entry.copies as Record<string, { folder: string; directory: string }> | undefined;
        const found = copies?.[harness];
        return found ? [{ folder: found.folder, name: entry.name as string, directory: found.directory, realDirectory: found.directory, rootLabel: '' }] : [];
      }),
      issues: [],
    }));
    return { ...makeHome({ managed, leftOut, skills, snapshots }), profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
  };

  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  const flush = () => new Promise(done => setImmediate(done));
  const esc = () => {
    const ev = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    dispatch('keydown', ev);
    return ev;
  };
  try {
    app.home = homeWith([styleCheck]);
    Object.assign(app, { page: 'harnesses', harness: undefined, visit: 200, busy: undefined, outcome: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
    rendered = harnessesPage() as unknown as FakeNode;

    // 1. Clicking OpenCode's singleton via-Claude link opens one full-span chooser in place (does NOT navigate) with canonical copy choices.
    findById(rendered, 'harness-opencode-cli-differ-skills')!.click();
    assert.equal(app.harness, undefined, 'singleton link stays on Harnesses list');
    assert.ok(findById(rendered, 'harness-chooser'), 'inline chooser panel renders');
    assert.equal(findAll(rendered, el => el.classList.contains('harness-chooser')).length, 1);
    assert.ok(findById(rendered, 'walk-use-skills-style-check-claude-cli'), 'canonical Claude Code choice shown from OpenCode via card');
    assert.ok(findById(rendered, 'walk-use-skills-style-check-copilot-cli'), 'canonical Copilot CLI choice shown from OpenCode via card');

    // 2. Open a card file inside chooser -> Escape yields to file first, then second Escape closes chooser and restores focus to opener.
    const claudeFileMark = findById(rendered, 'file-skills-style-check-harness-claude-cli')!;
    assert.ok(claudeFileMark, 'card file mark uses dedicated harness surface');
    claudeFileMark.click();
    await flush();
    assert.ok(findById(rendered, 'file-panel-harnesses'), 'card file opens inside chooser');
    esc();
    assert.equal(findById(rendered, 'file-panel-harnesses'), undefined, 'first Escape closes open file');
    assert.ok(findById(rendered, 'harness-chooser'), 'first Escape keeps chooser open');
    esc();
    assert.equal(findById(rendered, 'harness-chooser'), undefined, 'second Escape closes chooser');
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'harness-opencode-cli-differ-skills', 'second Escape restores focus to originating opener');

    // 3. Same-skill card switching (Claude Code card -> open file -> switch to OpenCode card) clears the open file.
    findById(rendered, 'harness-claude-cli-differ-skills')!.click();
    findById(rendered, 'file-skills-style-check-harness-claude-cli')!.click();
    await flush();
    assert.ok(findById(rendered, 'file-panel-harnesses'));
    findById(rendered, 'harness-opencode-cli-differ-skills')!.click();
    assert.ok(findById(rendered, 'harness-chooser'), 'chooser moved to OpenCode card');
    assert.equal(findById(rendered, 'file-panel-harnesses'), undefined, 'switching cards for the same fact clears open file');

    // 4. Entering a tool tab via goHarness (visit unchanged!) clears both chooser and open file.
    findById(rendered, 'file-skills-style-check-harness-claude-cli')!.click();
    await flush();
    assert.ok(findById(rendered, 'file-panel-harnesses'));
    goHarness('claude-cli', 'skills');
    goHarness(undefined);
    assert.equal(findById(rendered, 'harness-chooser'), undefined, 'returning from tool tab keeps chooser closed');
    assert.equal(findById(rendered, 'file-panel-harnesses'), undefined, 'returning from tool tab keeps file closed');

    // 5. Mutual exclusion with Manage (left-out codex-cli card) without touching managecard.ts.
    findById(rendered, 'harness-claude-cli-differ-skills')!.click();
    assert.ok(findById(rendered, 'harness-chooser'));
    findById(rendered, 'manage-codex-cli')!.click();
    await flush();
    assert.equal(findById(rendered, 'harness-chooser'), undefined, 'opening Manage closes copy chooser');
    assert.ok(findById(rendered, 'manage-codex-cli-cancel'), 'Manage question opened');
    findById(rendered, 'harness-claude-cli-differ-skills')!.click();
    assert.ok(findById(rendered, 'harness-chooser'), 'opening copy chooser works while Manage was open');
    assert.equal(findById(rendered, 'manage-codex-cli-cancel'), undefined, 'opening copy chooser closes Manage question');

    // 6. Failed/refused write keeps chooser open for retry; resolved write closes it and falls back focus to card heading when opener vanished.
    nextApplySkills = async () => ({ results: [{ item: 'style-check', harness: 'copilot-cli', outcome: 'failed', message: 'locked' }], writes: 0, reloads: [] });
    nextRefresh = async () => app.home!;
    findById(rendered, 'walk-use-skills-style-check-claude-cli')!.click();
    await new Promise(done => setTimeout(done, 20));
    assert.ok(findById(rendered, 'harness-chooser'), 'refused/failed write keeps chooser open for retry');

    const resolvedSkill = { ...styleCheck, on: true, takeInAnswers: undefined, copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-c') } };
    nextApplySkills = async () => ({ results: [{ item: 'style-check', harness: 'copilot-cli', outcome: 'written', message: '' }], writes: 1, reloads: [] });
    nextRefresh = async () => homeWith([resolvedSkill]);
    findById(rendered, 'walk-use-skills-style-check-claude-cli')!.focus();
    findById(rendered, 'walk-use-skills-style-check-claude-cli')!.click();
    await new Promise(done => setTimeout(done, 20));
    assert.equal(findById(rendered, 'harness-chooser'), undefined, 'resolved conflict closes chooser');
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'harness-claude-cli', 'focus falls back to card heading when opener vanished');

    // 7. If the user moved focus elsewhere while the choice ran, leave focus alone.
    app.home = homeWith([styleCheck]);
    rendered = harnessesPage() as unknown as FakeNode;
    findById(rendered, 'harness-opencode-cli-differ-skills')!.click();
    let releaseApply!: () => void;
    nextApplySkills = () => new Promise(done => { releaseApply = () => done({ results: [{ item: 'style-check', harness: 'copilot-cli', outcome: 'written', message: '' }], writes: 1, reloads: [] }); });
    nextRefresh = async () => homeWith([resolvedSkill]);
    findById(rendered, 'walk-use-skills-style-check-claude-cli')!.click();
    findById(rendered, 'harness-claude-cli')!.focus();
    releaseApply();
    await new Promise(done => setTimeout(done, 20));
    assert.equal((document.activeElement as unknown as FakeNode | null)?.id, 'harness-claude-cli', 'user focus moved elsewhere is preserved');

    // 8. Plural conflicts (2+) still navigate to the filtered tool tab.
    app.home = homeWith([styleCheck, differing('lint-check', 'lint-check')]);
    rendered = harnessesPage() as unknown as FakeNode;
    findById(rendered, 'harness-claude-cli-differ-skills')!.click();
    assert.equal(app.harness, 'claude-cli', 'plural conflict link still navigates to tool tab');
    goHarness(undefined);
  } finally {
    nextRefresh = undefined;
    nextApplySkills = undefined;
    nextJoining = undefined;
    setRenderer(() => {});
  }
});

test('W15 PR3B: Harnesses inline chooser builds header from actual copyGroups, verifies OpenCode shared-folder note with all route guards, and Plugins tab puts switches first with placeholder slot', () => {
  const OLD = '2026-09-01T00:00:00.000Z';
  const copy = (tool: HarnessId, hash: string) => ({
    hash, directory: `/home/.${tool}/skills/style-check`, rootLabel: '', folder: 'style-check', lines: 5, modified: OLD, summary: `Copy in ${tool}`, writable: true,
  });
  const baseLoad = { folder: 'style-check', name: 'style-check', skillFile: '/home/.claude/skills/style-check/SKILL.md', in: 'claude-cli' as HarnessId, switchedOff: false };
  const mkDiff = (extra: Record<string, unknown> = {}) => ({
    key: 'style-check', name: 'style-check', description: 'Style check.', on: false, except: [], cannot: {}, edited: [],
    copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p') },
    takeInAnswers: { click: { wait: 'choice' as const, latest: 'h-c' }, rule: { wait: 'choice' as const, latest: 'h-c' } },
    choiceWrites: { 'h-c': ['copilot-cli', 'pi-cli'], 'h-p': ['claude-cli', 'pi-cli'] },
    readsFrom: { 'opencode-cli': 'claude-cli' },
    loads: { 'opencode-cli': baseLoad },
    ...extra,
  });
  let nextVisit = 300;
  const openChooserWith = (skill: Record<string, unknown>, opts: { managed?: HarnessId[]; unread?: HarnessId[] } = {}) => {
    const managed = opts.managed ?? ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'];
    app.home = { ...makeHome({ managed, skills: [skill] }), skills: { ...makeHome({ managed, skills: [skill] }).skills, unread: opts.unread ?? [] } } as unknown as HomeView;
    Object.assign(app, { page: 'harnesses', harness: undefined, visit: ++nextVisit, busy: undefined, outcome: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
    rendered = harnessesPage() as unknown as FakeNode;
    findById(rendered, 'harness-claude-cli-differ-skills')!.click();
    return findById(harnessesPage() as unknown as FakeNode, 'harness-chooser')!;
  };
  setRenderer(() => { rendered = harnessesPage() as unknown as FakeNode; });
  try {
    // Verified OpenCode route: header uses copyGroups tools and note includes destination forecast + OpenCode shared-folder note.
    const verified = openChooserWith(mkDiff());
    assert.equal(textOf(findNode(verified, el => el.classList.contains('compare-title'))!), 'style-check · Claude Code & Copilot CLI');
    const verifiedNote = textOf(findNode(verified, el => el.classList.contains('compare-note'))!);
    assert.ok(verifiedNote.includes('Pi'), `keeps destination forecast: ${verifiedNote}`);
    assert.ok(verifiedNote.includes('OpenCode reads this skill from Claude Code’s skills folder.'), verifiedNote);

    // 3 tools in copyGroups lists all 3 in inline header.
    const three = openChooserWith(mkDiff({
      copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p'), 'codex-cli': copy('codex-cli', 'h-x') },
      choiceWrites: { 'h-c': ['copilot-cli', 'codex-cli'], 'h-p': ['claude-cli', 'codex-cli'], 'h-x': ['claude-cli', 'copilot-cli'] },
    }), { managed: ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli'] });
    assert.equal(textOf(findNode(three, el => el.classList.contains('compare-title'))!), 'style-check · Claude Code, Copilot CLI & Codex');

    // Negative route checks: own copy, left-out OpenCode, unread OpenCode, unseen Claude, cannot, switchedOff, switchProblem, missing readsFrom -> NO OpenCode note.
    const negatives: [string, Record<string, unknown>, { managed?: HarnessId[]; unread?: HarnessId[] }?][] = [
      ['own copy', mkDiff({ copies: { 'claude-cli': copy('claude-cli', 'h-c'), 'copilot-cli': copy('copilot-cli', 'h-p'), 'opencode-cli': copy('opencode-cli', 'h-o') } })],
      ['left-out OpenCode', mkDiff(), { managed: ['claude-cli', 'copilot-cli', 'pi-cli'] }],
      ['unread OpenCode', mkDiff(), { unread: ['opencode-cli'] }],
      ['unseen Claude', mkDiff({ unseen: { 'claude-cli': 'Unreadable' } })],
      ['cannot OpenCode', mkDiff({ cannot: { 'opencode-cli': 'Locked' } })],
      ['load switchedOff', mkDiff({ loads: { 'opencode-cli': { ...baseLoad, switchedOff: true } } })],
      ['fact switchedOff', mkDiff({ switchedOff: ['opencode-cli'] })],
      ['switchProblem', mkDiff({ switchProblem: { 'opencode-cli': 'Bad config' } })],
      ['missing readsFrom', mkDiff({ readsFrom: {} })],
    ];
    for (const [label, fact, opts] of negatives) {
      const panel = openChooserWith(fact, opts);
      const note = textOf(findNode(panel, el => el.classList.contains('compare-note'))!);
      assert.equal(note.includes('OpenCode reads this skill from Claude Code’s skills folder.'), false, `${label}: must omit OpenCode note, got: ${note}`);
    }

    // Claude Code Plugins tab: switch slot first in DOM order, then text, then right-grouped actions; row without switch keeps leading placeholder slot.
    const { draw } = pluginsTabFixture();
    try {
      const { rowOf } = draw();
      const sharedRow = rowOf('harness-plugin-team-one-shared-tool');
      const direct = sharedRow.children as FakeNode[];
      assert.equal(direct[0]?.classList.contains('harness-plugin-switch'), true, 'switch slot first in DOM order');
      assert.equal(findById(direct[0]!, 'harness-plugin-switch-team-one-shared-tool')?.attrs.role, 'switch');
      assert.equal(direct[1]?.classList.contains('harness-plugin-text'), true, 'plugin name adjacent to switch');
      assert.equal(direct[2]?.classList.contains('harness-plugin-actions'), true, 'actions grouped at the right end');
      const actionKids = direct[2]!.children as FakeNode[];
      assert.deepEqual(actionKids.map(el => el.attrs.id), ['harness-plugin-uninstall-team-one-shared-tool', 'harness-plugin-team-one-shared-tool']);
      // A row with no controllable switch (lineBox returns 'unlisted' -> own undefined) keeps a leading aria-hidden placeholder slot.
      const m1 = market.view!.marketplaces[0]!;
      let seq = 0;
      m1.name = '';
      Object.defineProperty(m1, 'source', { configurable: true, get: () => `/unlisted-${++seq}` });
      const noSwitchRow = draw().rowOf('harness-plugin--shared-tool');
      const noSwitchSlot = (noSwitchRow.children as FakeNode[])[0]!;
      assert.equal(noSwitchSlot.classList.contains('harness-plugin-switch'), true, 'row without switch keeps leading slot');
      assert.equal(noSwitchSlot.attrs['aria-hidden'], 'true', 'empty switch placeholder slot is aria-hidden');
      assert.equal(noSwitchSlot.children.length, 0, 'empty switch placeholder has no switch child');
    } finally { resetMarket(); }
  } finally {
    setRenderer(() => {});
  }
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

  // Where a breakdown cannot be complete, omit the breakdown rather than showing parts that do not sum to total.
  assert.equal(partsOf({ ...claudeTally, total: claudeTally.total + 1 }), '');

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
