// Worked examples for src/pluginresolve.ts: pins pure snapshot lookups, canonical provenance proof states
// (`linked`, `update`, `going`, positive ID-only proof, duplicate-proof suppression), native install qualification
// (source-less concession, multiple installs, legacy borrowing), sole-listing compatibility rejection/acceptance,
// Library opened-row eligibility priority, and distinct box states.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemRow } from '../src/itemrow.ts';
import type { LibraryItem } from '../src/library.ts';
import { lineBoxIn, listingIn, pluginLineFacts, resolveLibraryPluginLine, resolvePluginTarget } from '../src/pluginresolve.ts';
import { pluginLink } from '../src/sourcelink.ts';
import type { Components, HarnessId, HomeView, InstalledPlugin, MarketplaceView, PluginItemLine, PluginsView } from '../src/types.ts';

const FIVE: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
const BASE_PARTS: Components = {
  skills: 1, skillNames: ['release-notes'], commands: 0, agents: 1, mcp: 0, mcpRootVariable: false,
  bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [],
};

function makeMarket(
  source: string,
  opts: {
    name?: string;
    listsPlugin?: boolean;
    lines?: PluginItemLine[];
    entry?: Record<string, unknown> | null;
    withSwitch?: boolean;
    piHas?: 'none' | 'items';
    piWanted?: boolean;
    codexHas?: 'none' | 'whole';
    codexWanted?: boolean;
    dropped?: boolean;
    unknownTool?: HarnessId;
  } = {},
): MarketplaceView {
  const name = opts.name ?? 'team', lists = opts.listsPlugin ?? true;
  const tools: Record<string, { wanted: boolean; has: 'none' | 'whole' | 'items' | 'unknown'; takes: boolean }> = {
    'claude-cli': { wanted: false, has: 'none', takes: true },
    'copilot-cli': { wanted: false, has: 'none', takes: true },
    'codex-cli': { wanted: opts.codexWanted ?? false, has: opts.codexHas ?? 'none', takes: true },
    'pi-cli': { wanted: opts.piWanted ?? false, has: opts.piHas ?? 'none', takes: true },
    'opencode-cli': { wanted: false, has: 'none', takes: true },
  };
  if (opts.unknownTool) tools[opts.unknownTool] = { wanted: false, has: 'unknown', takes: true };
  const sw = opts.withSwitch === false ? undefined : {
    ...(opts.entry === null ? {} : opts.entry ? { entry: opts.entry } : {
      entry: { on: true, except: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] },
    }),
    tools,
  };
  return {
    source, name, origins: ['central-knot'], sourceLabel: source, kind: 'folder',
    plugins: lists ? [{ name: 'kit', description: '', components: BASE_PARTS, ...(opts.dropped ? { gone: true } : {}) }] : [],
    states: lists ? { kit: {} } : {},
    ...(opts.dropped ? { fetchedAt: 1700000000000 } : {}),
    switches: lists && sw ? { kit: sw } : {},
    ...(lists && opts.lines ? { items: { kit: { lines: opts.lines, on: {}, of: { 'pi-cli': 2 } } } } : {}),
  } as unknown as MarketplaceView;
}

const makeView = (marketplaces: MarketplaceView[], tools: HarnessId[] = FIVE): PluginsView => ({
  home: '/resolve-unit', tools, clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
  canWrite: true, desktopOnly: {}, via: {}, versions: {}, suggested: [], marketplaces,
} as unknown as PluginsView);

const makeHome = (pluginItems: InstalledPlugin[] = []): HomeView => ({
  home: '/resolve-unit', readId: 1,
  skills: { tools: FIVE, items: [], library: {} },
  mcp: { tools: FIVE, items: [], library: {} },
  agents: { tools: FIVE, items: [], library: {} },
  pluginItems,
} as unknown as HomeView);

const makeInstall = (tool: HarnessId, source?: string, overrides: Partial<InstalledPlugin> = {}): InstalledPlugin => ({
  tool, plugin: 'kit', marketName: 'team', version: '1.0.0', off: false, listed: true,
  ...(source !== undefined ? { source } : {}),
  items: [{ kind: 'skill', name: 'release-notes', description: '', path: 'skills/release-notes', keyName: 'release-notes' }],
  ...overrides,
});

const makeRow = (overrides: Partial<ItemRow> = {}): ItemRow => ({
  kind: 'agents', key: 'reviewer', name: 'reviewer', description: '', on: true, except: [],
  copies: {}, fromSource: { link: pluginLink('kit', 'team') },
  ...overrides,
} as unknown as ItemRow);

const makeItem = (overrides: Partial<LibraryItem> = {}): LibraryItem => ({
  key: 'reviewer', name: 'reviewer', on: true, except: [], hash: 'h1', applied: {}, versions: [],
  ...overrides,
} as unknown as LibraryItem);

test('canonical provenance proves unique linked, update, and going lines, and skips ID proof on duplicate proofs', () => {
  const row = makeRow(), item = makeItem({ source: 'id-a' });
  const line = (state: PluginItemLine['state']): PluginItemLine =>
    ({ kind: 'agent', key: 'reviewer', name: 'reviewer', state, on: true, except: [] });

  for (const state of ['linked', 'update', 'going'] as const) {
    const view = makeView([
      makeMarket('/market-a', { lines: [line(state)], entry: { id: 'other-a', on: true, except: [] } }),
      makeMarket('/market-b', { lines: [line('not-brought')], entry: { id: 'id-b', on: true, except: [] } }),
    ]);
    assert.deepEqual(resolvePluginTarget(view, row, item), { plugin: 'kit', marketName: 'team', source: '/market-a' }, `proves ${state}`);
    const resolved = resolveLibraryPluginLine(makeHome(), view, row, item, 'codex-cli');
    assert.equal(resolved.kind, 'plugin-line');
    assert.equal(resolved.facts.source, '/market-a', `Codex no-copy selects /market-a for ${state}`);
  }

  // Two same-named listings both prove (kind, key): inconclusive AND skips ID proof even though item.source matches A uniquely.
  const dupView = makeView([
    makeMarket('/market-a', { lines: [line('update')], entry: { id: 'id-a', on: true, except: [] } }),
    makeMarket('/market-b', { lines: [line('going')], entry: { id: 'id-b', on: true, except: [] } }),
  ]);
  assert.equal(resolvePluginTarget(dupView, row, item), undefined, 'duplicate proofs suppress target without falling back to ID proof');
  const dupLine = resolveLibraryPluginLine(makeHome([makeInstall('codex-cli', '/market-a')]), dupView, row, item, 'codex-cli');
  assert.equal(dupLine.kind, 'plugin-line');
  assert.deepEqual([dupLine.facts.box, dupLine.facts.installed, dupLine.facts.source], ['ambiguous', undefined, undefined]);
});

test('positive ID-only proof resolves across same-named listings when zero lines link the row, while duplicate IDs stay inconclusive', () => {
  const row = makeRow(), item = makeItem({ source: 'id-a' });
  const uniqueIdView = makeView([
    makeMarket('/market-a', { entry: { id: 'id-a', on: true, except: [] } }),
    makeMarket('/market-b', { entry: { id: 'id-b', on: true, except: [] } }),
  ]);
  assert.deepEqual(resolvePluginTarget(uniqueIdView, row, item), { plugin: 'kit', marketName: 'team', source: '/market-a' });
  const resolved = resolveLibraryPluginLine(makeHome([makeInstall('codex-cli', '/market-a')]), uniqueIdView, row, item, 'codex-cli');
  assert.equal(resolved.kind, 'plugin-line');
  assert.equal(resolved.facts.source, '/market-a');
  assert.equal(resolved.facts.installed?.source, '/market-a');

  const dupIdView = makeView([
    makeMarket('/market-a', { entry: { id: 'id-a', on: true, except: [] } }),
    makeMarket('/market-b', { entry: { id: 'id-a', on: true, except: [] } }),
  ]);
  assert.equal(resolvePluginTarget(dupIdView, row, item), undefined);
});

test('installedFor source-less concession, multiple-install guard, and legacy cross-tool borrowing', () => {
  const row = makeRow(), item = makeItem({ source: 'id-a' });
  const linkLine: PluginItemLine = { kind: 'agent', key: 'reviewer', name: 'reviewer', state: 'linked', on: true, except: [] };

  // Proven source + source-less install: accepted when sameNamed <= 1, rejected when sameNamed > 1.
  const soleView = makeView([makeMarket('/market-a', { lines: [linkLine] })]);
  const twoView = makeView([makeMarket('/market-a', { lines: [linkLine] }), makeMarket('/market-b', { listsPlugin: false })]);
  const sourceless = makeInstall('codex-cli', undefined);
  const soleRes = resolveLibraryPluginLine(makeHome([sourceless]), soleView, row, item, 'codex-cli');
  const twoRes = resolveLibraryPluginLine(makeHome([sourceless]), twoView, row, item, 'codex-cli');
  assert.equal(soleRes.kind === 'plugin-line' && soleRes.facts.installed, sourceless, 'source-less install accepted when sole marketplace');
  assert.equal(twoRes.kind === 'plugin-line' && twoRes.facts.installed, undefined, 'source-less install rejected when two same-named marketplaces exist');

  // Proven source matches via normalized sameSource (e.g. trailing slash difference) and preserves listing spelling.
  const normRes = resolveLibraryPluginLine(makeHome([makeInstall('codex-cli', '/market-a/')]), twoView, row, item, 'codex-cli');
  assert.equal(normRes.kind, 'plugin-line');
  assert.equal(normRes.facts.installed?.source, '/market-a/');
  assert.equal(normRes.facts.source, '/market-a');

  // Unproven canonical (`null`): allows 1 local install only when sameNamed <= 1; rejects multiple installs in the same tool.
  const compatSole = makeView([makeMarket('/market-a')]);
  const oneUnproven = resolveLibraryPluginLine(makeHome([makeInstall('codex-cli', '/market-a')]), compatSole, row, makeItem(), 'codex-cli');
  const twoInTool = resolveLibraryPluginLine(
    makeHome([makeInstall('codex-cli', '/market-a'), makeInstall('codex-cli', '/market-b')]),
    compatSole, row, makeItem(), 'codex-cli',
  );
  assert.equal(oneUnproven.kind === 'plugin-line' && oneUnproven.facts.installed?.source, '/market-a');
  assert.equal(twoInTool.kind === 'plugin-line' && twoInTool.facts.installed, undefined, 'two installs in same tool rejected when unproven');

  // Legacy mode (`knownSource === undefined`): borrows across tools, flags normalized distinct sources as ambiguous, merges equivalent spellings.
  const twoMarkets = makeView([makeMarket('/market-a'), makeMarket('/market-b')]);
  const split = pluginLineFacts(makeHome([makeInstall('claude-cli', '/market-a'), makeInstall('codex-cli', '/market-b')]), twoMarkets, 'skill', 'kit', 'team', 'copilot-cli');
  const sameNorm = pluginLineFacts(makeHome([makeInstall('claude-cli', '/market-a'), makeInstall('codex-cli', '/market-a/')]), twoMarkets, 'skill', 'kit', 'team', 'copilot-cli');
  assert.equal(split.box, 'ambiguous');
  assert.equal(sameNorm.source, '/market-a');
  assert.equal(typeof sameNorm.box, 'object');
});

test('sole-listing compatibility rejects disagreeing ID, missing switch entry, non-linking items, or second same-named marketplace, and accepts live switchOf snapshot without id', () => {
  const codexRow = makeRow();
  const aloneRow = makeRow({ aloneIn: ['codex-cli'], copies: { 'codex-cli': 'h1' } });
  const piRow = makeRow({
    kind: 'skills', key: 'release-notes', name: 'release-notes',
    copies: { 'pi-cli': 'h1' },
    plan: { orderProved: true, keep: [], write: [], remove: [], forget: [], current: ['pi-cli'], ownCopy: [] },
  });
  const itemWithSource = makeItem({ key: 'release-notes', name: 'release-notes', source: 'id-a' });
  const agentItem = makeItem({ source: 'id-a' });

  const mismatchCases: [string, PluginsView][] = [
    ['sole B with disagreeing id', makeView([makeMarket('/market-b', { entry: { id: 'id-b', on: true, except: [] } })])],
    ['sole B with switch present but no entry', makeView([makeMarket('/market-b', { entry: null })])],
    ['sole B with items view not linking row', makeView([makeMarket('/market-b', { lines: [{ kind: 'agent', key: 'other', name: 'other', state: 'linked', on: true, except: [] }] })])],
    ['second same-named marketplace even when A dropped kit', makeView([makeMarket('/market-a', { listsPlugin: false }), makeMarket('/market-b')])],
  ];

  for (const [label, view] of mismatchCases) {
    assert.equal(resolvePluginTarget(view, codexRow, agentItem), undefined, `${label}: target suppressed`);
    const codex = resolveLibraryPluginLine(makeHome([makeInstall('codex-cli', '/market-b')]), view, codexRow, agentItem, 'codex-cli');
    assert.equal(codex.kind, 'plugin-line', label);
    assert.deepEqual([codex.facts.box, codex.facts.installed, codex.facts.source, codex.facts.entry, codex.facts.parts],
      ['unlisted', undefined, undefined, undefined, undefined], `${label}: Codex no-copy clears facts to unlisted`);

    // Native standalone keeps raw install fact for dash wording while marking rejected = true.
    const rawInstall = makeInstall('codex-cli', '/market-b');
    const nativeAlone = resolveLibraryPluginLine(makeHome([rawInstall]), view, aloneRow, agentItem, 'codex-cli');
    assert.equal(nativeAlone.kind, 'whole-native', label);
    assert.equal(nativeAlone.rejected, true, `${label}: native standalone rejected`);
    assert.equal(nativeAlone.installed, label.startsWith('second') ? undefined : rawInstall, `${label}: retains raw install fact when sameNamed <= 1`);

    // Items-only Whole plugin cell suppressed to ordinary line.
    const itemsWhole = resolveLibraryPluginLine(makeHome(), view, piRow, itemWithSource, 'pi-cli');
    assert.equal(itemsWhole.kind, 'ordinary', `${label}: items-only Whole cell suppressed`);
    assert.equal(itemsWhole.target, undefined, `${label}: ordinary target suppressed`);
    assert.equal(itemsWhole.needsRead, true);
  }

  // Compatible sole listing (live marketplaces.switchOf omits `id`, no negative items evidence): accepted everywhere.
  const liveSole = makeView([makeMarket('/market-a', { entry: { on: true, except: ['codex-cli', 'pi-cli'] } })]);
  assert.deepEqual(resolvePluginTarget(liveSole, codexRow, agentItem), { plugin: 'kit', marketName: 'team', source: '/market-a' });
  const codexOk = resolveLibraryPluginLine(makeHome(), liveSole, codexRow, agentItem, 'codex-cli');
  assert.equal(codexOk.kind === 'plugin-line' && codexOk.facts.source, '/market-a');
  const aloneOk = resolveLibraryPluginLine(makeHome(), liveSole, aloneRow, agentItem, 'codex-cli');
  assert.equal(aloneOk.kind === 'whole-native' && !aloneOk.rejected && aloneOk.facts.source === '/market-a', true);
  const piOk = resolveLibraryPluginLine(makeHome(), liveSole, piRow, itemWithSource, 'pi-cli');
  assert.equal(piOk.kind === 'whole-items' && piOk.facts.source === '/market-a', true);
});

test('priority order, Off items-only needsRead, name-only target without listing, and distinct box states', () => {
  // Never-read (view undefined) vs tool-absent vs unlisted vs dropped vs unknownHere vs withYours: false.
  const viewMissingTool = makeView([makeMarket('/market-a')], ['claude-cli']);
  const viewEmpty = makeView([]);
  const viewDropped = makeView([makeMarket('/market-a', { dropped: true })]);
  const viewUnknown = makeView([makeMarket('/market-a', { unknownTool: 'claude-cli' })]);
  assert.equal(lineBoxIn(undefined, 'kit', 'team', undefined, 'pi-cli').box, undefined, 'never-read');
  assert.equal(lineBoxIn(viewMissingTool, 'kit', 'team', undefined, 'pi-cli').box, undefined, 'tool-absent');
  assert.equal(lineBoxIn(viewEmpty, 'kit', 'team', undefined, 'pi-cli').box, 'unlisted', 'unlisted');
  assert.equal(listingIn(viewDropped, 'kit', 'team', '/market-a/')?.source, '/market-a', 'normalized source lookup');
  const homeWithOwn: HomeView = {
    ...makeHome(),
    skills: { tools: FIVE, items: [{ key: 'release-notes', name: 'release-notes', copies: { 'pi-cli': { hash: 'own-h' } } }], library: {} },
  } as unknown as HomeView;
  const withYoursFacts = pluginLineFacts(homeWithOwn, viewDropped, 'skill', 'kit', 'team', 'pi-cli', undefined, undefined, true);
  const withoutYoursFacts = pluginLineFacts(homeWithOwn, viewDropped, 'skill', 'kit', 'team', 'pi-cli', undefined, undefined, false);
  const unknownFacts = pluginLineFacts(homeWithOwn, viewUnknown, 'skill', 'kit', 'team', 'claude-cli', undefined, undefined, false);
  assert.deepEqual([withYoursFacts.dropped, withYoursFacts.yours?.length, withoutYoursFacts.yours], [true, 1, undefined]);
  assert.equal(unknownFacts.unknownHere, true);

  // Priority order: actual itemThrough wins over getsWithPlugin and pluginKindNotLoaded.
  const throughInstall = makeInstall('claude-cli', '/market-a');
  const throughRow = makeRow({
    kind: 'skills', key: 'release-notes', name: 'release-notes',
    getsWithPlugin: ['claude-cli'],
    plugin: { 'claude-cli': { plugin: 'kit', marketplace: 'team', name: 'release-notes' } },
  });
  const throughRes = resolveLibraryPluginLine(makeHome([throughInstall]), makeView([makeMarket('/market-a')]), throughRow, makeItem({ key: 'release-notes', name: 'release-notes' }), 'claude-cli');
  assert.equal(throughRes.kind, 'plugin-line');
  assert.equal(throughRes.facts.through?.install, throughInstall, 'itemThrough takes priority over getsWithPlugin');

  // Off items-only row requests a view read (`needsRead: true`) even when view is unread and draws an ordinary line.
  const offRow = makeRow({ kind: 'skills', key: 'release-notes', name: 'release-notes', on: false });
  const offItem = makeItem({ key: 'release-notes', name: 'release-notes', on: false });
  const unreadOff = resolveLibraryPluginLine(makeHome(), undefined, offRow, offItem, 'pi-cli');
  assert.deepEqual(unreadOff, { kind: 'ordinary', target: { plugin: 'kit', marketName: 'team' }, needsRead: true });

  // Once view is read and Pi box is unticked & unblocked, Off items-only resolves to a full plugin line.
  const readyOff = resolveLibraryPluginLine(makeHome(), makeView([makeMarket('/market-a')]), offRow, offItem, 'pi-cli');
  assert.equal(readyOff.kind, 'plugin-line');
  assert.equal(readyOff.facts.source, '/market-a');

  // Personal (non-plugin) row returns ordinary with needsRead: false and no target.
  const ownRow = makeRow({ fromSource: undefined });
  assert.deepEqual(resolveLibraryPluginLine(makeHome(), undefined, ownRow, makeItem(), 'pi-cli'), { kind: 'ordinary', needsRead: false });
});
