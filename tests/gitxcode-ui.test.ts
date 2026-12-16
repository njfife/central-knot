// Retest item 4 UI & docs: Mac-only Git setup hints behind (?), inline retry controls on Library sources,
// Plugins marketplace/add/detail/fold/items, Harnesses Git-setup-only reason deduplication, repo invalid-field guard, and README guidance.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { MarketplaceView, PluginDetail, PluginsView, RepoResult, SourcePreview } from '../src/types.ts';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';

const findAll = (node: unknown, match: (el: FakeNode) => boolean, found: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return found;
  const el = node as FakeNode;
  if (typeof el.tag === 'string' && match(el)) found.push(el);
  if (Array.isArray(el.children)) for (const child of el.children) findAll(child, match, found);
  return found;
};

let rendered: FakeNode | undefined;
let previewCalls: string[] = [];
let pluginsCalls: unknown[][] = [];
let nextPluginsView: PluginsView | null = null;
let addCalls: string[] = [];
let detailCalls: string[][] = [];
let nextPreview: SourcePreview = { refused: 'Blocked', link: 'https://github.com/acme/tools', retryable: true };
let nextAdd: { problem?: string; retryable?: true; view?: PluginsView; source?: string } = { problem: 'Blocked', retryable: true };
let nextDetail: PluginDetail | null = null;
let nextConnect: RepoResult = { stopped: 'Blocked', results: [], view: { connected: false, access: { allowed: true, reason: '' } } };
let nextPull: RepoResult = { stopped: 'Blocked', results: [], view: { connected: false, access: { allowed: true, reason: '' } } };
let nextRepoView: RepoResult['view'] | null = null;
let repoCalls: boolean[] = [];

const api = {
  sources: async () => ({ access: { allowed: true, reason: '' }, kinds: ['skill', 'agent', 'mcp'], sources: [] }),
  previewSource: async (link: string) => { previewCalls.push(link); return nextPreview; },
  plugins: async (...args: unknown[]) => { pluginsCalls.push(args); return nextPluginsView; },
  addMarketplace: async (source: string) => { addCalls.push(source); return nextAdd; },
  pluginDetail: async (source: string, plugin: string) => { detailCalls.push([source, plugin]); return nextDetail; },
  pluginReadme: async () => null,
  repo: async (check = false) => { repoCalls.push(check); return nextRepoView; },
  connectRepo: async () => nextConnect,
  pullRepo: async () => nextPull,
  refresh: async () => app.home ?? null,
  repoItemFile: async () => null,
  instructionBase: async () => null,
  showFile: async () => undefined,
};

installDom(api as unknown as Record<string, unknown>, { byId: id => findById(rendered, id) ?? null });

const { state: app } = await import('../src/app.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { sources, sourcesPage, forgetSourcePrompts } = await import('../src/sourcespage.ts');
const { market, addMarketplace, canUndo, readPlugins, resetMarket } = await import('../src/pluginstate.ts');
const { pluginsPage, pluginsResult } = await import('../src/pluginspage.ts');
const { pluginPage } = await import('../src/pluginpage.ts');
const { addBox } = await import('../src/pluginparts.ts');
const { harnessesPage } = await import('../src/harnesspage.ts');
const { repo, repoPage, forgetRepoPrompts } = await import('../src/repopage.ts');
const { MAC_GIT_SETUP_HINT, XCODE_LICENSE_PROBLEM } = await import('../src/words.ts');

const settled = async () => { for (let i = 0; i < 12; i++) await new Promise(done => setImmediate(done)); };
const withUserAgent = <T>(ua: string, fn: () => T): T => {
  const prev = navigator.userAgent;
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true });
  try { return fn(); } finally {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: prev }, configurable: true });
  }
};

const sampleHome = () => ({
  home: '/tmp/home', mode: 'actual', label: 'Home', readId: 7, syncOn: true, practice: false,
  snapshots: [{ harness: 'claude-cli', root: '/tmp/home/.claude', skillsDir: '/tmp/home/.claude/skills', discovery: 'ok', skills: [], issues: [], probe: { present: true, binary: '/usr/bin/claude', version: '2.1.0' } }],
  sync: { managed: ['claude-cli'], present: ['claude-cli'], writes: {}, access: { allowed: true, reason: '' }, gate: { state: 'ok' }, caughtUp: [], arrived: [] },
  skills: { tools: ['claude-cli'], items: [], library: {}, notices: [] },
  mcp: { tools: ['claude-cli'], items: [], library: {}, notices: [] },
  agents: { tools: ['claude-cli'], items: [], library: {}, notices: [] },
  profiles: { active: null, profiles: [] },
}) as unknown as typeof app.home;

test('Library sources: retryable failed preview retries preview.link without overwriting a newly edited draft; non-retryable omits Try again', async () => {
  forgetSourcePrompts(true);
  app.home = sampleHome();
  app.page = 'sources';
  app.busy = undefined;
  sources.view = { access: { allowed: true, reason: '' }, kinds: ['skill', 'agent', 'mcp'], sources: [] };

  sources.preview = { refused: 'That doesn’t look like a link.', link: 'bad' };
  rendered = sourcesPage() as unknown as FakeNode;
  assert.equal(findById(rendered, 'source-preview-retry'), undefined);
  assert.ok(findById(rendered, 'source-cancel'));

  previewCalls = [];
  sources.draft = 'https://github.com/acme/other';
  sources.preview = { refused: XCODE_LICENSE_PROBLEM, link: 'https://github.com/acme/tools', retryable: true };
  rendered = sourcesPage() as unknown as FakeNode;
  const retry = findById(rendered, 'source-preview-retry');
  assert.ok(retry, 'retryable failed preview must render #source-preview-retry');
  retry!.click();
  await settled();
  assert.deepEqual(previewCalls, ['https://github.com/acme/tools']);
  assert.equal(sources.draft, 'https://github.com/acme/other', 'retrying the previewed link must not clobber a newly edited draft');
});

test('Plugins: Read again, named Try adding again (even after prior run + cleared on recovery), detail/items/fold retries, and non-Git external guard', async () => {
  resetMarket();
  app.home = sampleHome();
  app.page = 'plugins';
  app.busy = undefined;
  nextPluginsView = null;

  const entry: MarketplaceView = {
    source: 'https://github.com/acme/market.git',
    name: 'acme',
    kind: 'git',
    sourceLabel: 'github.com/acme/market',
    origins: ['central-knot'],
    problem: XCODE_LICENSE_PROBLEM,
    plugins: [
      { name: 'kit', description: 'Kit.', from: { label: 'github.com/acme/kit', url: 'https://github.com/acme/kit' } },
      { name: 'npm-pkg', description: 'External package with real npm from.', from: { label: 'npm: acme-kit', url: 'https://www.npmjs.com/package/acme-kit' } },
    ],
    states: { kit: { 'claude-cli': { state: 'not-installed' } }, 'npm-pkg': { 'claude-cli': { state: 'not-installed' } } },
    items: { kit: { problem: `Its files couldn’t be read from github.com/acme/kit: ${XCODE_LICENSE_PROBLEM}`, on: {}, of: {}, onNames: {}, lines: [] } },
  };
  const view: PluginsView = {
    home: '/tmp/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true }, marketplaces: [entry],
  };
  putPageData(market.read, view);

  // 1. Marketplace problem band offers #market-retry-0 ("Read again") -> loadPlugins(true, readId).
  pluginsCalls = [];
  rendered = pluginsPage() as unknown as FakeNode;
  const marketRetry = findById(rendered, 'market-retry-0');
  assert.ok(marketRetry, 'marketplace problem band must offer #market-retry-0');
  assert.equal(textOf(marketRetry).trim(), 'Read again');
  marketRetry!.click();
  await settled();
  assert.equal(pluginsCalls[0]?.[0], true, '#market-retry-0 calls plugins(true, ...)');

  // 2. Failed retryable addMarketplace preserves an earlier undoable LastRun (Undo stays available!) AND shows #plugins-problem-retry ("Try adding again").
  market.lastRun = {
    home: '/tmp/home',
    place: 'plugins',
    undo: false,
    done: [{ action: 'install', source: entry.source, marketName: 'acme', plugin: 'kit', tool: 'claude-cli', report: { tool: 'claude-cli', outcome: 'installed', changed: true, message: 'Installed.', runs: [] } }],
    turn: {
      source: entry.source,
      plugin: 'kit',
      before: null,
      back: [{ action: 'remove', source: entry.source, marketName: 'acme', plugin: 'kit', tool: 'claude-cli' }],
    },
  };
  addCalls = [];
  nextAdd = { problem: XCODE_LICENSE_PROBLEM, retryable: true };
  await addMarketplace('acme/extra');
  assert.equal(canUndo('plugins'), true, 'failed Add must preserve the previous plugin run and its Undo');
  const retryNodes = pluginsResult() as unknown as FakeNode[];
  const undoBtn = retryNodes.map(n => findById(n, 'plugins-undo')).find(Boolean);
  const retryBtn = retryNodes.map(n => findById(n, 'plugins-problem-retry')).find(Boolean);
  assert.ok(undoBtn, 'previous run Undo button stays rendered alongside failed Add problem');
  assert.ok(retryBtn, 'retryable failed addMarketplace must render #plugins-problem-retry alongside a prior run');
  assert.equal(textOf(retryBtn).trim(), 'Try adding again');
  assert.match(retryBtn!.attrs.title ?? '', /acme\/extra/);
  const dedupedPage = pluginsPage() as unknown as FakeNode;
  const dedupedMarketText = textOf(dedupedPage);
  assert.ok(!dedupedMarketText.includes(XCODE_LICENSE_PROBLEM), 'marketplace band deduplicates identical Xcode license block already shown in header');
  assert.match(dedupedMarketText, /same Mac Git setup block as above/);
  assert.ok(findById(dedupedPage, 'market-retry-0'), '#market-retry-0 stays visible beside the short deduplicated note');
  retryBtn!.click();
  await settled();
  assert.deepEqual(addCalls, ['acme/extra', 'acme/extra']);

  // 3. Successful fresh read of a Git marketplace clears obsolete Git setup add-problem band automatically.
  nextPluginsView = { ...view, marketplaces: [{ ...entry, problem: undefined }] };
  await readPlugins(true, 7);
  assert.equal(market.problem, undefined, 'obsolete Git setup add problem clears once a Git marketplace recovers');

  // Non-retryable add failure omits #plugins-problem-retry.
  nextAdd = { problem: 'That isn’t a marketplace.' };
  await addMarketplace('-bad');
  const noRetryNodes = pluginsResult() as unknown as FakeNode[];
  assert.equal(noRetryNodes.map(n => findById(n, 'plugins-problem-retry')).find(Boolean), undefined);

  // 4. Plugin page: detail.problem deduplicates identical items.problem; distinct detail.problem renders sibling #plugin-detail-retry;
  // when items.problem exists, clicking #plugin-detail-retry refreshes both via loadPlugins(true).
  detailCalls = [];
  pluginsCalls = [];
  const identicalProblem = entry.items!.kit!.problem!;
  market.details.set(`${entry.source}\u0000kit`, {
    reading: false,
    value: {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
      hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
      offered: false, problem: identicalProblem,
    },
  });
  const piView: PluginsView = { ...view, tools: ['claude-cli', 'pi-cli'], clis: { 'claude-cli': true, 'pi-cli': true } };
  const dedupPage = pluginPage(piView, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
  assert.ok(findById(dedupPage, 'plugin-items-retry'), 'items.problem keeps #plugin-items-retry');
  assert.equal(findById(dedupPage, 'plugin-detail-retry'), undefined, 'identical detail.problem is not duplicated under items.problem');
  const mutedTexts = findAll(dedupPage, el => el.className.split(/\s+/).includes('plugin-muted')).map(textOf);
  assert.equal(mutedTexts.some(t => t.includes('Try again')), false, 'Try again must be a sibling, never inside .plugin-muted');

  // Even when items.problem and detail.problem have different prefixes ("from <repo>" vs bare), the same Xcode setup block is deduplicated.
  market.details.set(`${entry.source}\u0000kit`, {
    reading: false,
    value: {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
      hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
      offered: false, problem: `Its files couldn’t be read: ${XCODE_LICENSE_PROBLEM}`,
    },
  });
  const dedupPrefixPage = pluginPage(piView, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
  assert.equal(findById(dedupPrefixPage, 'plugin-detail-retry'), undefined, 'same Xcode setup block with different prefix is also deduplicated under items.problem');

  // When items.problem is absent, detail.problem shows #plugin-detail-retry and retries pluginDetail.
  const noItemsEntry: MarketplaceView = { ...entry, items: undefined };
  const detailOnlyPage = pluginPage(view, noItemsEntry, 0, entry.plugins[0]!) as unknown as FakeNode;
  const detailRetry = findById(detailOnlyPage, 'plugin-detail-retry');
  assert.ok(detailRetry, 'detail.problem offers #plugin-detail-retry');
  detailRetry!.click();
  await settled();
  assert.deepEqual(detailCalls, [[entry.source, 'kit']]);

  // Non-Git external package (detail === null, real npm `from` with url, no folder) must NOT render a dead #plugin-detail-retry or #pfold-retry.
  market.details.set(`${entry.source}\u0000npm-pkg`, { reading: false, value: null });
  const extPage = pluginPage(view, noItemsEntry, 0, entry.plugins[1]!) as unknown as FakeNode;
  assert.equal(findById(extPage, 'plugin-detail-retry'), undefined, 'npm external package with from.url omits #plugin-detail-retry');
  market.fold = { visit: app.visit, pluginKey: `${entry.source}\u0000npm-pkg`, toggleId: 'pparts-0-npm-pkg' };
  rendered = pluginsPage() as unknown as FakeNode;
  assert.equal(findById(rendered, 'pfold-retry-0-npm-pkg'), undefined, 'npm external package omits #pfold-retry');

  // 5. Inline parts fold offers #pfold-retry-0-kit when detail.problem is set.
  market.details.set(`${entry.source}\u0000kit`, {
    reading: false,
    value: {
      skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
      hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
      offered: false, problem: `Its files couldn’t be read: ${XCODE_LICENSE_PROBLEM}`,
    },
  });
  market.fold = { visit: app.visit, pluginKey: `${entry.source}\u0000kit`, toggleId: 'pparts-0-kit' };
  rendered = pluginsPage() as unknown as FakeNode;
  assert.ok(findById(rendered, 'pfold-retry-0-kit'), 'partsRow with detail.problem must render #pfold-retry-0-kit');
});

test('Harnesses Plugins tab surfaces Git setup problem once without touching generic failure lines (#5 scope)', () => {
  resetMarket();
  app.home = sampleHome();
  app.page = 'harnesses';
  app.harness = 'claude-cli';
  app.harnessTab = 'plugins';
  app.busy = undefined;
  putPageData(market.read, {
    home: '/tmp/home', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true },
    marketplaces: [
      { source: 'https://github.com/acme/a.git', name: '', kind: 'git', sourceLabel: 'github.com/acme/a', origins: ['central-knot'], problem: XCODE_LICENSE_PROBLEM, plugins: [], states: {} },
      { source: 'https://github.com/acme/b.git', name: '', kind: 'git', sourceLabel: 'github.com/acme/b', origins: ['central-knot'], problem: XCODE_LICENSE_PROBLEM, plugins: [], states: {} },
      { source: '/tmp/offline', name: '', kind: 'folder', sourceLabel: 'Folder: offline', origins: ['central-knot'], problem: 'Generic offline message.', plugins: [], states: {} },
    ],
  });
  rendered = harnessesPage() as unknown as FakeNode;
  const body = textOf(findById(rendered, 'harness-body'));
  assert.equal(body.split(XCODE_LICENSE_PROBLEM).length - 1, 1, 'identical Xcode license explanation appears once across multiple unread marketplaces');
  assert.ok(body.includes('Folder: offline could not be read.'), 'generic unreadable line kept');
  assert.equal(body.includes('Generic offline message.'), false, 'generic non-setup failure text stays untouched for #5');
  assert.ok(findById(rendered, 'harness-plugins-unsure-retry'));
});

test('Git repo connect failure from Xcode license does not mark URL or Branch field aria-invalid', async () => {
  forgetRepoPrompts(true);
  app.home = sampleHome();
  app.page = 'repo';
  app.busy = undefined;
  repo.view = { connected: false, access: { allowed: true, reason: '' } };
  repo.draftUrl = 'https://github.com/acme/config.git';
  repo.draftBranch = 'main';
  nextConnect = { stopped: XCODE_LICENSE_PROBLEM, results: [], view: repo.view };

  rendered = repoPage() as unknown as FakeNode;
  findById(rendered, 'repo-connect')!.click();
  await settled();
  rendered = repoPage() as unknown as FakeNode;
  assert.equal(findById(rendered, 'repo-url')?.attrs['aria-invalid'], undefined, 'valid URL must not be marked aria-invalid on Git setup block');
  assert.equal(findById(rendered, 'repo-branch')?.attrs['aria-invalid'], undefined, 'valid branch must not be marked aria-invalid on Git setup block');
});

test('Library sources UI retry recovers from blocked Xcode preview to an addable preview without restart', async () => {
  forgetSourcePrompts(true);
  app.home = sampleHome();
  app.page = 'sources';
  app.busy = undefined;
  sources.view = { access: { allowed: true, reason: '' }, kinds: ['skill', 'agent', 'mcp'], sources: [] };
  sources.draft = 'https://github.com/acme/tools';
  sources.preview = { refused: XCODE_LICENSE_PROBLEM, link: 'https://github.com/acme/tools', retryable: true };
  nextPreview = {
    token: 'tok-1', link: 'https://github.com/acme/tools', repository: 'https://github.com/acme/tools.git',
    ref: 'main', folder: '', commit: '1111111111111111111111111111111111111111', commitAt: new Date().toISOString(), holds: 'items',
    names: [{ kind: 'skill', key: 'hello', name: 'hello', state: 'make', preview: true }],
  };

  rendered = sourcesPage() as unknown as FakeNode;
  assert.match(textOf(findById(rendered, 'source-preview')), /sudo xcodebuild -license/);
  findById(rendered, 'source-preview-retry')!.click();
  await settled();
  rendered = sourcesPage() as unknown as FakeNode;
  assert.equal(findById(rendered, 'source-preview-retry'), undefined, 'error retry button clears once preview succeeds');
  assert.ok(findById(rendered, 'source-add'), 'recovered preview renders Add button without restart');
  assert.match(textOf(findById(rendered, 'source-preview')), /hello/);
});

test('Connected Git repo Pull blocked by Xcode license keeps comparison unknown (no false empty/same), shows #repo-try-again directly and recovers without restart', async () => {
  forgetRepoPrompts(true);
  app.home = sampleHome();
  app.page = 'repo';
  app.busy = undefined;
  const commit = { id: '1111111111111111111111111111111111111111', subject: 'init', at: new Date().toISOString() };
  const incoming = [{ key: 'hello', kind: 'skill' as const, name: 'hello', change: 'added' as const, pull: 'moves' as const }];
  const readyBeforeBase = {
    connected: true as const, access: { allowed: true, reason: '' }, url: 'https://github.com/acme/config.git',
    branch: 'main', localPath: '/tmp/repo', base: undefined, latest: commit,
    checkedAt: new Date().toISOString(), incoming, outgoing: [],
  };
  const blockedBeforeBase = { ...readyBeforeBase, latest: undefined, problem: XCODE_LICENSE_PROBLEM, comparisonUnavailable: true as const, incoming: [] };
  // Local comparison can work again before a fresh fetch clears the last check’s setup error.
  repo.view = { ...readyBeforeBase, problem: XCODE_LICENSE_PROBLEM };
  const cached = textOf(repoPage() as unknown as FakeNode);
  assert.match(cached, /Git isn’t ready/);
  assert.doesNotMatch(cached, /couldn’t reach (the repo|it)/i);
  repo.view = readyBeforeBase;
  nextPull = { stopped: XCODE_LICENSE_PROBLEM, results: [], view: blockedBeforeBase };

  rendered = repoPage() as unknown as FakeNode;
  findById(rendered, 'repo-pull')!.click();
  await settled();
  rendered = repoPage() as unknown as FakeNode;
  const beforeText = textOf(rendered);
  assert.match(beforeText, /sudo xcodebuild -license/);
  assert.match(beforeText, /Couldn’t read/);
  assert.match(beforeText, /Can’t compare with the repo until Git works/);
  assert.doesNotMatch(beforeText, /The repo is empty|The repo hasn’t been reached yet|The same commit/);
  assert.ok(findById(rendered, 'repo-try-again'), 'blocked connected repo shows #repo-try-again directly instead of hiding it behind dismiss');
  assert.equal(findById(rendered, 'repo-problem-dismiss'), undefined);

  // Also with an existing base: never falsely claim "The same commit" or "The repo is empty".
  repo.view = { ...blockedBeforeBase, base: commit };
  const withBaseText = textOf(repoPage() as unknown as FakeNode);
  assert.match(withBaseText, /Couldn’t read/);
  assert.doesNotMatch(withBaseText, /The repo is empty|The repo hasn’t been reached yet|The same commit/);

  // Partway Pull refusal carrying partial-change guidance alongside comparisonUnavailable still exposes #repo-try-again and recovers cleanly.
  repo.view = readyBeforeBase;
  const wrappedPull = `Pull couldn’t finish: ${XCODE_LICENSE_PROBLEM} Anything it changed in your tools is in History.`;
  nextPull = { stopped: wrappedPull, results: [], view: blockedBeforeBase };
  rendered = repoPage() as unknown as FakeNode;
  findById(rendered, 'repo-pull')!.click();
  await settled();
  rendered = repoPage() as unknown as FakeNode;
  assert.match(textOf(rendered), /Anything it changed in your tools is in History\./);
  assert.ok(findById(rendered, 'repo-try-again'), 'wrapped partial-change refusal with comparisonUnavailable still offers #repo-try-again');

  repoCalls = [];
  nextRepoView = readyBeforeBase;
  findById(rendered, 'repo-try-again')!.click();
  await settled();
  rendered = repoPage() as unknown as FakeNode;
  assert.deepEqual(repoCalls, [false, true], '#repo-try-again triggers fresh repo check');
  assert.equal(findById(rendered, 'repo-try-again'), undefined, 'problem band clears after recovery');
  assert.equal(repo.problem, undefined, 'wrapped refusal clears after #repo-try-again succeeds');
  assert.ok(findById(rendered, 'repo-pull'), 'Pull button returns after recovery without restart');
});

test('Mac-only Git setup guidance shows inside (?) cards on macOS and stays absent on Linux and Windows', () => {
  forgetSourcePrompts(true);
  forgetRepoPrompts(true);
  sources.view = { access: { allowed: true, reason: '' }, kinds: ['skill', 'agent', 'mcp'], sources: [] };
  repo.view = { connected: false, access: { allowed: true, reason: '' } };

  for (const [ua, expectMac] of [
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', true],
    ['Mozilla/5.0 (X11; Linux x86_64)', false],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false],
  ] as const) {
    withUserAgent(ua, () => {
      const srcCard = textOf(findById(sourcesPage() as unknown as FakeNode, 'source-link-info-card'));
      const mktBox = addBox(true) as unknown as FakeNode;
      const mktCard = textOf(findById(mktBox, 'market-add-sources-info-card'));
      const repoCard = textOf(findById(repoPage() as unknown as FakeNode, 'repo-url-info-card'));
      for (const [label, card] of [['sources', srcCard], ['plugins', mktCard], ['repo', repoCard]] as const) {
        assert.equal(card.includes(MAC_GIT_SETUP_HINT), expectMac, `${label} (?) card on ${ua} should ${expectMac ? '' : 'not '}include MAC_GIT_SETUP_HINT`);
      }
      assert.equal(findById(mktBox, 'market-add-sources-info')?.attrs['aria-label'], expectMac ? 'About Links and Git setup' : 'About Other links');
    });
  }
});

test('README Getting it includes actionable, Mac-accurate Git setup guidance before starting', async () => {
  const readme = await readFile(join(import.meta.dirname, '..', 'README.md'), 'utf8');
  const gettingIt = readme.slice(readme.indexOf('## Getting it'), readme.indexOf('## The pages'));
  assert.match(gettingIt, /Git on Mac/i);
  assert.match(gettingIt, /Full Xcode is not required/i);
  assert.match(gettingIt, /App Store/i);
  assert.match(gettingIt, /xcode-select --install/);
  assert.match(gettingIt, /sudo xcodebuild -license/);
  assert.doesNotMatch(gettingIt, /xcode-select --switch/);
});
