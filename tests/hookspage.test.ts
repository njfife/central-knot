// Worked examples of the Instruction hooks page (hookspage.ts) and the closed fold on each instruction card
// (instructionspage.ts instructionCard): first, that opening the page cold reads and nothing else (no parked base file
// restored or removed, no plugins.json created, no uncached marketplace cloned, no process started, no hook run); then
// the fold shut until Show, identical to toolHooks when open, absent on prompt-only Copilot CLI, placed after the path
// on untitled harness tabs, and every page state (reading, failed, reread failed, empty, chosen folder, extensions-only,
// disabled hooks, and unreadable Pi/OpenCode settings).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { instructionsView } from '../src/instructions.ts';
import { createMarketplaces, type MarketplaceEngine } from '../src/marketplaces.ts';
import { addMarketplace, parseCatalog } from '../src/plugins.ts';
import type { HarnessId, HomeView, InstalledPlugin, InstructionFile, Snapshot } from '../src/types.ts';
import { findById, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
const apiHandlers: Record<string, (...args: any[]) => Promise<any>> = {};
const statusBar = makeElement('span');
installDom(apiHandlers, { byId: id => findById(rendered, id) ?? (id === 'status-msg' ? statusBar : null) });

await import('../src/settingspage.ts');
const { state, setRenderer, showPage } = await import('../src/app.ts');
const { instructionCard } = await import('../src/instructionspage.ts');
const hooksMod = await import('../src/hookspage.ts') as any;
const { market, resetMarket } = await import('../src/pluginstate.ts');
const { resetHookSources } = await import('../src/hooksourceview.ts');

const findAll = (node: unknown, pred: (n: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && pred(el)) out.push(el);
  for (const child of el.children ?? []) findAll(child, pred, out);
  return out;
};
const settled = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setImmediate(done)); };

/** Recursive file map (relative path -> SHA-256 hex) for proving zero writes, restorations or deletions. */
async function treeHash(root: string, prefix = ''): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(root, entry.name);
    if (entry.isDirectory()) Object.assign(out, await treeHash(full, rel));
    else out[rel] = createHash('sha256').update(await readFile(full)).digest('hex');
  }
  return out;
}

const put = async (path: string, text: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, text); };

test('opening Instruction hooks cold reads and does nothing else: parked base stays parked, uncached marketplace is not cloned, plugins.json is not created, no process or hook starts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ck-hooks-cold-'));
  const home = join(root, 'home'), dataDir = join(root, 'data');
  try {
    await mkdir(dataDir, { recursive: true });
    // Parked base files from an interrupted write (would be restored/deleted by instructions.ts recoverParked).
    await put(join(home, '.central-knot/instructions/.base.md.ck-00000000-0000-4000-8000-000000000001.old'), '# Parked base\n');
    await put(join(home, '.central-knot/instructions/.base.md.ck-00000000-0000-4000-8000-000000000002.tmp'), '# Stray tmp\n');
    // Uncached Git marketplace registered in Claude Code, with an installed plugin carrying a text hook; no plugins.json yet.
    const remoteSource = 'https://example.invalid/team/hooks-market.git';
    const installPath = join(home, '.claude/plugins/cache/team/alpha/1.0.0');
    await put(join(home, '.claude/CLAUDE.md'), '# Rules\n');
    await put(join(home, '.claude/settings.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: '~/bin/mine.sh' }] }] } }));
    await put(join(home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: remoteSource } } }));
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'alpha@team': [{ scope: 'user', installPath, version: '1.0.0' }] } }));
    await put(join(installPath, 'hooks/hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo alpha' }] }] } }));

    const snapshots: Snapshot[] = [{
      harness: 'claude-cli', harnessName: 'Claude Code', surface: 'CLI', mode: 'actual', label: 'Home', root: join(home, '.claude'),
      detection: 'Installed', probe: { state: 'ok', version: '2.1.330', detail: '' }, discovery: 'ready', skills: [], issues: [],
    }];
    const shareCtx = { home, mode: 'actual' as const, allowActualWrites: true, build: 'dev', buildName: 'Central Knot', settingsPath: join(dataDir, 'app-settings.json'), read: async () => snapshots, realHome: home };
    const started: string[] = [];
    const engine: MarketplaceEngine = {
      findClis: async () => ({ binaries: { 'claude-cli': '/bin/true' }, apps: {} }),
      checkAccess: async () => { started.push('checkAccess'); return { state: 'ok' }; },
      addMarketplace: async () => { started.push('addMarketplace'); return { outcome: 'added', message: '', runs: [] }; },
      readCatalog: async () => { started.push('readCatalog'); return { name: 'team', source: remoteSource, kind: 'git', fetchedAt: '', plugins: [] }; },
      readRemotePlugin: async () => { started.push('readRemotePlugin'); return { problem: 'nope' }; },
      install: async () => { started.push('install'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
      uninstall: async () => { started.push('uninstall'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
      update: async () => { started.push('update'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
      setSkill: async () => { started.push('setSkill'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
      setPart: async () => { started.push('setPart'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
      setWhole: async () => { started.push('setWhole'); return { tool: 'claude-cli', outcome: 'failed', message: '', runs: [] }; },
    };
    const markets = createMarketplaces({
      home: () => ({ home, actual: true }),
      read: async () => ({ tools: ['claude-cli'], snapshots }),
      writeAccess: async () => ({ allowed: true }),
      dataDir,
      pickFolder: async () => undefined,
      openExternal: async () => {},
      share: () => shareCtx,
      listed: () => { started.push('listed'); },
    }, engine, []);

    const pluginItems: InstalledPlugin[] = [{
      tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: remoteSource, listed: true, version: '1.0.0', items: [],
      hooks: [{ declaredIn: join(installPath, 'hooks/hooks.json'), event: 'SessionStart', at: 0, launch: { shell: 'echo alpha' } }],
    }];

    const homeBefore = await treeHash(home);
    const dataBefore = await treeHash(dataDir);

    resetMarket();
    resetHookSources();
    state.home = {
      home, mode: 'actual', label: 'Home', readId: 1, snapshots, pluginItems,
      sync: { managed: ['claude-cli'], present: ['claude-cli'], access: { allowed: true }, gate: { state: 'ok' }, syncEverything: false },
      skills: { tools: ['claude-cli'], items: [], found: [], issues: [] },
      mcp: { tools: ['claude-cli'], items: [], found: [], issues: [] },
      agents: { tools: ['claude-cli'], items: [], found: [], issues: [] },
      profiles: { profiles: [] },
    } as unknown as HomeView;
    state.instructions.data = undefined;
    state.instructions.state = 'reading';

    apiHandlers.instructions = async (readId?: number, readOnly?: boolean) => {
      if (readId !== 1) started.push(`readFor:${String(readId)}`);
      return (instructionsView as any)(shareCtx, snapshots, true, readOnly !== true);
    };
    apiHandlers.instructionBase = async () => { started.push('instructionBase'); return null; };
    apiHandlers.plugins = async (fresh?: boolean, readId?: number, local?: boolean) => {
      if (readId !== 1) started.push(`pluginsReadId:${String(readId)}`);
      return (markets.view as any)(fresh === true, readId, local === true);
    };
    apiHandlers.hookLast = async (_home: string, refs: unknown[]) => refs.map(() => null);
    apiHandlers.hookRun = async () => { started.push('hookRun'); return null; };

    setRenderer(() => { if (typeof hooksMod.hooksPage === 'function') rendered = hooksMod.hooksPage(); });
    assert.equal(typeof hooksMod.hooksPage, 'function', 'hooksPage must be exported from src/hookspage.ts');

    showPage('hooks' as any);
    for (let i = 0; i < 100 && market.read.state === 'reading'; i++) await new Promise(done => setTimeout(done, 10));
    await settled();
    rendered = hooksMod.hooksPage();

    assert.deepEqual(await treeHash(home), homeBefore, 'opening Instruction hooks cold must not modify any file under home (parked base and absent plugins.json untouched)');
    assert.deepEqual(await treeHash(dataDir), dataBefore, 'opening Instruction hooks cold must not create or modify any file under dataDir');
    assert.deepEqual(started, [], 'opening Instruction hooks cold must start no process, fetch no catalog, and run no hook');
    assert.ok(findById(rendered, 'session-claude-cli'), 'Claude Code card is drawn');
    assert.equal(findAll(rendered, n => n.tag === 'button' && textOf(n) === 'Turn off plugin' && n.attrs['aria-label'] === 'Turn off plugin alpha in Claude Code' && !n.hasAttribute('disabled')).length, 1,
      'Turn off plugin (named for alpha in Claude Code) is enabled from the local read-only view');
  } finally {
    setRenderer(() => {});
    for (const key of Object.keys(apiHandlers)) delete apiHandlers[key];
    await rm(root, { recursive: true, force: true });
  }
});

test('Turn off plugin on a tool’s group asks for that plugin’s Off from that tool’s own page (tool-off), in that tool, and after it and its Undo reads the page’s view again as it was read, writing nothing', async () => {
  resetMarket();
  resetHookSources();
  const hook = { declaredIn: '/h/.claude/plugins/cache/team/tracker/1.0.0/hooks/hooks.json', event: 'UserPromptSubmit', at: 0, launch: { shell: 'node hint.mjs' } };
  const tracker: InstalledPlugin = { tool: 'claude-cli', plugin: 'tracker', marketName: 'team', source: '/m/team', listed: true, items: [], hooks: [hook] };
  const claudeFile = { tool: 'claude-cli', path: '/h/.claude/CLAUDE.md', exists: true, text: '', hash: 'h1', readers: 'Claude Code', notes: [], versions: [], ownHooks: [] } as unknown as InstructionFile;
  state.home = {
    home: '/h', mode: 'actual', label: 'Home', readId: 9, snapshots: [], pluginItems: [tracker],
    sync: { managed: ['claude-cli'], present: ['claude-cli'], access: { allowed: true }, gate: { state: 'ok' } },
    skills: { tools: ['claude-cli'], items: [], found: [], issues: [] }, mcp: { tools: [], items: [], found: [], issues: [] }, agents: { tools: [], items: [], found: [], issues: [] },
  } as unknown as HomeView;
  state.instructions.data = [claudeFile];
  state.instructions.state = 'ready';
  state.page = 'hooks' as any;
  const turned: unknown[][] = [], read: unknown[][] = [];
  apiHandlers.plugins = async (...args: unknown[]) => (read.push(args), {
    home: '/h', canWrite: true, tools: ['claude-cli'], clis: { 'claude-cli': true }, desktopOnly: {}, via: {}, versions: {}, suggested: [],
    marketplaces: [{ source: '/m/team', name: 'team', origins: ['central-knot'], sourceLabel: 'team', kind: 'folder', plugins: [{ name: 'tracker', description: '' }],
      states: { tracker: { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/p' } } },
      switches: { tracker: { entry: { id: 'e1', source: '/m/team', marketName: 'team', plugin: 'tracker', on: true, except: [] }, tools: { 'claude-cli': { wanted: true, has: 'whole', takes: true } } } } }],
  });
  // Main's answer as a native Off gives it (marketplaces.ts turn): the copy turned off there, and its one-step Undo.
  const step = { source: '/m/team', marketName: 'team', plugin: 'tracker', tool: 'claude-cli' };
  apiHandlers.turnPlugin = async (...args: unknown[]) => {
    turned.push(args.slice(0, 4));
    return { done: [{ ...step, action: 'plugin-off', report: { tool: 'claude-cli', outcome: 'plugin-off', message: 'Turned off in Claude Code.', runs: [], changed: true } }], before: null, back: [{ ...step, action: 'plugin-on', toolOff: true }] };
  };
  apiHandlers.undoPluginTurn = async (...args: unknown[]) => { turned.push(['undo', ...args.slice(0, 2)]); return { done: [{ ...step, action: 'plugin-on', report: { tool: 'claude-cli', outcome: 'plugin-on', message: '', runs: [], changed: true } }] }; };
  setRenderer(() => { rendered = hooksMod.hooksPage(); });
  try {
    rendered = hooksMod.hooksPage();
    for (let i = 0; i < 100 && market.read.state !== 'ready'; i++) await new Promise(done => setTimeout(done, 10));
    await settled();
    rendered = hooksMod.hooksPage();
    const off = findAll(rendered, n => n.tag === 'button' && n.attrs['aria-label'] === 'Turn off plugin tracker in Claude Code')[0];
    assert.ok(off && !off.hasAttribute('disabled'), 'Turn off plugin is offered');
    const readBefore = read.length;
    off!.click();
    await settled();
    assert.deepEqual(turned, [['/m/team', 'tracker', 'tool-off', 'claude-cli']]);
    // The page's view was read for it alone, so after the click it is read again the same way: writing nothing (no plugins record made).
    assert.deepEqual([read.slice(0, readBefore).every(args => args[2] === true), read.length > readBefore, read.slice(readBefore).map(args => args[2])],
      [true, true, read.slice(readBefore).map(() => true)]);
    // And after its Undo.
    const readUndo = read.length;
    for (let i = 0; i < 100 && !findById(rendered, 'plugins-undo'); i++) { await new Promise(done => setTimeout(done, 10)); rendered = hooksMod.hooksPage(); }
    findById(rendered, 'plugins-undo')!.click();
    for (let i = 0; i < 100 && read.length === readUndo; i++) await new Promise(done => setTimeout(done, 10));
    await settled();
    assert.deepEqual([turned.at(-1), read.length > readUndo, read.slice(readUndo).map(args => args[2])], [['undo', '/m/team', 'tracker'], true, read.slice(readUndo).map(() => true)]);
  } finally {
    delete apiHandlers.plugins;
    delete apiHandlers.turnPlugin;
    delete apiHandlers.undoPluginTurn;
    setRenderer(() => {});
    resetMarket();
  }
});

test('a card’s fold is shut until Show, and opened it is the page’s own drawing; Copilot prompt-only has no fold; untitled tab places fold after path', async () => {
  assert.equal(typeof hooksMod.toolHooks, 'function', 'toolHooks exported');
  assert.equal(typeof hooksMod.hooksPage, 'function', 'hooksPage exported');
  resetMarket();
  resetHookSources();

  const ownHook = { declaredIn: '/h/.claude/settings.json', event: 'SessionStart', at: 0, launch: { shell: '~/bin/brief.sh' } };
  const pluginHook = { declaredIn: '/h/.claude/plugins/cache/team/tracker/1.0.0/hooks/hooks.json', event: 'UserPromptSubmit', at: 0, launch: { shell: 'node hint.mjs' } };
  const tracker: InstalledPlugin = { tool: 'claude-cli', plugin: 'tracker', marketName: 'team', source: '/m/team', listed: true, items: [], hooks: [pluginHook] };
  const claudeFile = { tool: 'claude-cli', path: '/h/.claude/CLAUDE.md', exists: true, text: '# Hi', hash: 'h1', readers: 'Claude Code', notes: [], versions: [], ownHooks: [ownHook] } as unknown as InstructionFile;
  const copilotFile = { tool: 'copilot-cli', path: '/h/.copilot/copilot-instructions.md', exists: true, text: '# Hi', hash: 'h2', readers: 'Copilot CLI', notes: [], versions: [],
    ownHooks: [{ declaredIn: '/h/.copilot/hooks/p.json', event: 'userPromptSubmitted', at: 0, launch: { shell: './p.sh' } }] } as unknown as InstructionFile;
  const snap = (harness: HarnessId): Snapshot => ({
    harness, harnessName: harness, surface: 'CLI', mode: 'actual', label: 'Home', root: `/h/.${harness}`,
    detection: 'Installed', probe: { state: 'ok', version: '2.0.0', detail: '' }, discovery: 'ready', skills: [], issues: [],
  });
  state.home = {
    home: '/h', mode: 'actual', label: 'Home', readId: 2, snapshots: [snap('claude-cli'), snap('copilot-cli')], pluginItems: [tracker],
    sync: { managed: ['claude-cli', 'copilot-cli'], present: ['claude-cli', 'copilot-cli'], access: { allowed: true }, gate: { state: 'ok' } },
    skills: { tools: ['claude-cli', 'copilot-cli'], items: [], found: [], issues: [] },
    mcp: { tools: [], items: [], found: [], issues: [] },
    agents: { tools: [], items: [], found: [], issues: [] },
  } as unknown as HomeView;
  state.instructions.data = [claudeFile, copilotFile];
  state.instructions.state = 'ready';
  state.page = 'instructions';

  rendered = instructionCard(claudeFile) as unknown as FakeNode;
  setRenderer(() => { rendered = instructionCard(claudeFile) as unknown as FakeNode; });
  try {
    const foldBtn = findById(rendered, 'hooks-fold-claude-cli');
    assert.ok(foldBtn, 'Claude Code card has #hooks-fold-claude-cli');
    assert.deepEqual([textOf(foldBtn), foldBtn.attrs['aria-expanded'], foldBtn.attrs['aria-controls']], ['Show', 'false', 'session-claude-cli']);
    assert.equal(findAll(rendered, n => n.classList.contains('session-group')).length, 0, 'no hook rows drawn while fold is closed');
    assert.equal(findById(rendered, 'ins-hooks-claude-cli'), undefined, 'Hooks ↓ is removed');

    // Open fold: same groups and button ids (differing only in page segment) as toolHooks on 'hooks', and no All instruction hooks link.
    foldBtn.click();
    assert.equal(textOf(findById(rendered, 'hooks-fold-claude-cli')), 'Hide');
    assert.equal((document.activeElement as unknown as FakeNode)?.id, 'hooks-fold-claude-cli', 'focus stays on fold toggle');
    assert.equal(findById(rendered, 'hooks-all-claude-cli'), undefined, 'All instruction hooks link is cut');
    const foldStrip = findById(rendered, 'session-claude-cli');
    assert.ok(foldStrip, 'opened fold renders #session-claude-cli');
    const foldGroupNames = findAll(foldStrip, n => n.classList.contains('session-name')).map(textOf);
    const foldBtnIds = findAll(foldStrip, n => 'data-hook-run' in n.attrs || 'data-hook-source' in n.attrs).map(n => n.id.replace(/-[0-9a-z]+-(run|btn)$/, '-$1').replace('instructions', '<page>'));

    state.page = 'hooks' as any;
    const page = hooksMod.hooksPage() as FakeNode;
    const pageStrip = findById(page, 'session-claude-cli');
    assert.ok(pageStrip, 'hooksPage draws #session-claude-cli');
    const pageGroupNames = findAll(pageStrip, n => n.classList.contains('session-name')).map(textOf);
    const pageBtnIds = findAll(pageStrip, n => 'data-hook-run' in n.attrs || 'data-hook-source' in n.attrs).map(n => n.id.replace(/-[0-9a-z]+-(run|btn)$/, '-$1').replace('hooks', '<page>'));
    assert.deepEqual(foldGroupNames, pageGroupNames, 'opened fold and hooks page draw the exact same groups');
    assert.deepEqual(foldBtnIds, pageBtnIds, 'opened fold and hooks page draw the exact same hook controls');
    assert.equal(findById(page, 'session-copilot-cli'), undefined, 'Copilot CLI prompt-only has no card on the page');
    assert.match(textOf(findById(page, 'hooks-info-card')), /Copilot CLI ignores what prompt hooks print\.$/);

    // Copilot CLI prompt-only card has no fold on Instructions.
    state.page = 'instructions';
    const copCard = instructionCard(copilotFile) as unknown as FakeNode;
    assert.equal(findById(copCard, 'hooks-fold-copilot-cli'), undefined, 'Copilot prompt-only card has no fold');

    // Untitled card (Harnesses tab) places fold right after path.
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'instructions';
    const tabCard = instructionCard(claudeFile, { titled: false }) as unknown as FakeNode;
    const titleEl = findAll(tabCard, n => n.classList.contains('ins-title'))[0]!;
    const kids = titleEl.children.filter((c): c is FakeNode => typeof c !== 'string');
    const pathIdx = kids.findIndex(c => c.classList.contains('path-text'));
    const foldIdx = kids.findIndex(c => c.classList.contains('hooks-fold'));
    assert.ok(pathIdx >= 0 && foldIdx === pathIdx + 1, 'untitled harness card puts fold right after the file path');

    // Page states: reading, failed, reread failed, empty, chosen folder, extensions-only, disabled hooks, unreadable Pi/OpenCode.
    state.page = 'hooks' as any;
    state.instructions.data = undefined;
    state.instructions.state = 'reading';
    assert.match(textOf(hooksMod.hooksPage()), /Reading…/);
    state.instructions.state = 'failed';
    assert.match(textOf(hooksMod.hooksPage()), /Hooks couldn’t be read\./);

    state.instructions.data = [claudeFile];
    state.instructions.state = 'failed';
    const rereadFail = hooksMod.hooksPage() as FakeNode;
    assert.match(textOf(rereadFail), /Could not read again; showing the last read\./);
    assert.ok(findById(rereadFail, 'session-claude-cli'), 'failed reread keeps last read visible beneath reread band');

    state.instructions.state = 'ready';
    state.instructions.data = [{ ...claudeFile, ownHooks: [] }];
    state.home!.pluginItems = [];
    const emptyPage = hooksMod.hooksPage() as FakeNode;
    assert.match(textOf(emptyPage), /No hooks that can add text were found in this home\./);
    assert.ok(findById(emptyPage, 'hooks-info'), 'empty page keeps the (?) mark');

    state.instructions.data = [claudeFile];
    state.home!.mode = 'custom';
    const customPage = hooksMod.hooksPage() as FakeNode;
    assert.equal(textOf(findById(customPage, 'hooks-info')), 'Can’t be run here');
    assert.equal(findById(customPage, 'session-hooks-info-claude-cli'), undefined, 'chosen-folder reason is said once at the top, not repeated on Claude card');
    state.home!.mode = 'actual';

    const piOnly = { tool: 'pi-cli', path: '/h/.pi/agent/AGENTS.md', exists: true, text: '', hash: 'p', readers: 'Pi', notes: [], versions: [],
      extensions: ['npm:@example/pi-context@1.0.0'], extensionsSettings: '/h/.pi/agent/settings.json' } as unknown as InstructionFile;
    state.instructions.data = [piOnly];
    const extPage = hooksMod.hooksPage() as FakeNode;
    assert.equal(textOf(findById(extPage, 'hooks-info')), 'What is listed here');
    assert.match(textOf(findById(extPage, 'session-pi-cli')), /Packages listed in ~\/\.pi\/agent\/settings\.json/);

    const piUnread = { ...piOnly, extensions: [], extensionsSettings: undefined, ownHooksUnread: ['/h/.pi/agent/settings.json'] } as unknown as InstructionFile;
    const disabledClaude = { ...claudeFile, ownHooksDisabled: 'disableAllHooks' } as unknown as InstructionFile;
    state.instructions.data = [disabledClaude, piUnread];
    const edgePage = hooksMod.hooksPage() as FakeNode;
    assert.match(textOf(findById(edgePage, 'session-claude-cli')), /Hooks are turned off in Claude Code’s settings\./);
    assert.match(textOf(findById(edgePage, 'session-pi-cli')), /Its packages couldn’t be read\./);
    assert.doesNotMatch(textOf(edgePage), /No hooks that can add text were found/);
  } finally {
    setRenderer(() => {});
  }
});

const unixOnly = process.platform === 'win32' ? 'POSIX shell stub' : false;
const writeFixtureMarket = async (folder: string, name: string) => {
  await put(join(folder, '.claude-plugin/marketplace.json'), JSON.stringify({ name, owner: { name: 'Fixture' }, plugins: [{ name: 'release-helper', source: './plugins/release-helper', version: '0.4.1', description: 'Fixture' }] }));
  await put(join(folder, 'plugins/release-helper/.claude-plugin/plugin.json'), JSON.stringify({ name: 'release-helper', version: '0.4.1' }));
};
const writeFixtureInstall = async (home: string, market: string, plugin: string, version: string, hooksJson: string) => {
  const installPath = join(home, '.claude/plugins/cache', market, plugin, version);
  await put(join(installPath, '.claude-plugin/plugin.json'), JSON.stringify({ name: plugin, version }));
  await put(join(installPath, 'hooks/hooks.json'), hooksJson);
  await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [`${plugin}@${market}`]: [{ scope: 'user', installPath, version }] } }));
};

test('Item 1: local-only read after a cached refusal and CLI upgrade starts no subprocess', { skip: unixOnly }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'ck-hooks-r1-refusal-'));
  const home = join(root, 'home'), opened = join(root, 'backup'), dataDir = join(root, 'data'), folder = join(root, 'market');
  const cli = join(home, '.local/bin/claude'), calls = join(root, 'calls');
  const prevHome = process.env.HOME;
  process.env.HOME = home;
  try {
    await mkdir(join(home, '.local/bin'), { recursive: true });
    await mkdir(join(opened, '.claude'), { recursive: true });
    await mkdir(dataDir, { recursive: true });
    await writeFixtureMarket(folder, 'fixture');
    await writeFile(join(dataDir, 'marketplaces.json'), JSON.stringify([folder]));
    const writeStub = async (version: string, replacement = false) => {
      const target = replacement ? `${cli}.new` : cli;
      await writeFile(target, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${calls}'\nif [ "$1" = "--version" ]; then echo '${version}'; exit 0; fi\necho 'Invalid marketplace.json'\nexit 9\n`, { mode: 0o755 });
      return target;
    };
    await writeStub('2.1.327');
    const catalog = await parseCatalog(folder, folder, 'folder');
    const refusal = await addMarketplace({ home, dataDir, binaries: { 'claude-cli': cli } }, catalog, 'claude-cli');
    assert.equal(refusal.outcome, 'failed');
    await rename(await writeStub('2.1.328', true), cli);

    await writeFixtureInstall(opened, 'fixture', 'release-helper', '0.4.1',
      JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo fixture' }] }] } }));
    await writeFile(join(opened, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ fixture: { source: { source: 'git', url: folder } } }));
    const markets = createMarketplaces({
      home: () => ({ home: opened, actual: false }),
      read: async () => ({ tools: ['claude-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: true }),
      dataDir,
      pickFolder: async () => undefined,
      openExternal: async () => {},
    });
    const before = await readFile(calls, 'utf8');
    const view = await markets.view(false, 1, true);
    assert.ok(view.marketplaces.some(entry => entry.name === 'fixture'));
    const ran = (await readFile(calls, 'utf8')).slice(before.length);
    assert.equal(ran, '', 'local-only read after cached refusal and CLI upgrade must start no subprocess');
  } finally {
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
    await rm(root, { recursive: true, force: true });
  }
});

test('Item 3: local-only read finds a CLI installed only on the login shell’s PATH so Turn off is offered', { skip: unixOnly }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'ck-hooks-r1-loginpath-'));
  const home = join(root, 'home'), dataDir = join(root, 'data'), market = join(root, 'market'), pathBin = join(home, '.npm-global/bin'), shellBin = join(root, 'shell-bin');
  try {
    await mkdir(pathBin, { recursive: true });
    await mkdir(shellBin, { recursive: true });
    await mkdir(dataDir, { recursive: true });
    await writeFixtureMarket(market, 'fixture');
    await writeFixtureInstall(home, 'fixture', 'release-helper', '0.4.1',
      JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } }));
    await writeFile(join(home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ fixture: { source: { source: 'git', url: market } } }));
    await writeFile(join(dataDir, 'marketplaces.json'), JSON.stringify([market]));
    const loginShell = join(shellBin, 'login-shell');
    await writeFile(loginShell, `#!/bin/sh\nprintf '__central_knot_path__%s__central_knot_path__' '${pathBin}'\n`, { mode: 0o755 });
    await writeFile(join(pathBin, 'claude'), '#!/bin/sh\n[ "$1" = "--version" ] && echo "2.1.327" && exit 0\nexit 9\n', { mode: 0o755 });
    const probe = `
      import { createMarketplaces } from './src/marketplaces.ts';
      const markets = createMarketplaces({
        home: () => ({ home: ${JSON.stringify(home)}, actual: true }),
        read: async () => ({ tools: ['claude-cli'], snapshots: [{ harness: 'claude-cli', harnessName: 'Claude Code', surface: 'CLI', mode: 'actual', label: 'Home', root: ${JSON.stringify(join(home, '.claude'))}, detection: 'Installed', probe: { state: 'ok', version: '2.1.327', detail: '' }, discovery: 'ready', skills: [], issues: [] }] }),
        writeAccess: async () => ({ allowed: true }),
        dataDir: ${JSON.stringify(dataDir)},
        pickFolder: async () => undefined,
        openExternal: async () => {},
      });
      const view = await markets.view(false, 1, true);
      console.log(JSON.stringify({ clis: view.clis }));
    `;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: join(import.meta.dirname, '..'),
      env: { HOME: home, PATH: '/usr/bin:/bin', SHELL: loginShell, CK_TEST_HOME_ONLY: 'claude,copilot,codex,pi,opencode,agy' },
      encoding: 'utf8',
    });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.clis['claude-cli'], true, 'local view finds Claude Code on the login shell’s PATH');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Items 4, 5, 6, 7, 8, 9: Pi/OpenCode/unread View source, Codex hooks-off gating, page help, empty unread record, head order, and no lone (?) fold head', async t => {
  const { canRun } = await import('../src/hooksourceview.ts');
  const snap = (harness: HarnessId): Snapshot => ({
    harness, harnessName: harness, surface: 'CLI', mode: 'actual', label: 'Home', root: `/h/.${harness}`,
    detection: 'Installed', probe: { state: 'ok', version: '2.0.0', detail: '' }, discovery: 'ready', skills: [], issues: [],
  });
  const claudeOwn = { declaredIn: '/h/.claude/settings.json', event: 'SessionStart', at: 0, launch: { shell: '~/bin/brief.sh' } };
  const codexOwn = { declaredIn: '/h/.codex/hooks.json', event: 'SessionStart', at: 0, launch: { shell: '~/bin/codex.sh' } };
  const claudeFile = { tool: 'claude-cli', path: '/h/.claude/CLAUDE.md', exists: true, text: '# Hi', hash: 'h1', readers: 'Claude Code', notes: [], versions: [], ownHooks: [claudeOwn] } as unknown as InstructionFile;
  const claudeUnread = { ...claudeFile, ownHooks: [], ownHooksUnread: ['/h/.claude/settings.json'] } as unknown as InstructionFile;
  const codexOff = { tool: 'codex-cli', path: '/h/.codex/AGENTS.md', exists: true, text: '# Hi', hash: 'h2', readers: 'Codex', notes: [], versions: [], ownHooks: [codexOwn], ownHooksDisabled: '[features] hooks = false' } as unknown as InstructionFile;
  const piFile = { tool: 'pi-cli', path: '/h/.pi/agent/AGENTS.md', exists: true, text: '', hash: 'h3', readers: 'Pi', notes: [], versions: [], extensions: ['npm:@example/pi-context@1.0.0'], extensionsSettings: '/h/.pi/agent/settings.json' } as unknown as InstructionFile;
  const ocFile = { tool: 'opencode-cli', path: '/h/.config/opencode/AGENTS.md', exists: true, text: '', hash: 'h4', readers: 'OpenCode', notes: [], versions: [], extensions: ['opencode-context'], extensionsSettings: '/h/.config/opencode/opencode.json' } as unknown as InstructionFile;

  const sourceCalls: unknown[] = [];
  apiHandlers.hookSource = async (_home: string, ref: any) => {
    sourceCalls.push(ref);
    if (ref.from === 'extension') return { file: ref.tool === 'pi-cli' ? '/h/.pi/agent/settings.json' : '/h/.config/opencode/opencode.json', entry: JSON.stringify(ref.name) };
    if (ref.from === 'unread') return { file: ref.path, entry: '{ broken' };
    return { problem: 'nope' };
  };

  const resetHome = () => {
    resetMarket();
    resetHookSources();
    state.home = {
      home: '/h', mode: 'actual', label: 'Home', readId: 3,
      snapshots: [snap('claude-cli'), snap('codex-cli'), snap('pi-cli'), snap('opencode-cli')],
      pluginItems: [],
      sync: { managed: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], present: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], access: { allowed: true }, gate: { state: 'ok' } },
      skills: { tools: [], items: [], found: [], issues: [] },
      mcp: { tools: [], items: [], found: [], issues: [] },
      agents: { tools: [], items: [], found: [], issues: [] },
    } as unknown as HomeView;
  };

  try {
    await t.test('Item 5: Codex with hooks turned off suppresses See what it adds, page run warning, and trust (?)', () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.home!.hooksDisabled = ['codex-cli'];
      state.instructions.data = [claudeUnread, codexOff];
      const codexRef = { from: 'own' as const, tool: 'codex-cli' as const, declaredIn: '/h/.codex/hooks.json', event: 'SessionStart', at: 0, command: '~/bin/codex.sh', fingerprint: 'fp' };
      assert.equal(canRun(codexRef), false, 'canRun returns false when tool hooks are turned off in settings');
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.equal(findById(rendered, 'hooks-run-warn'), undefined, 'page standing run warning omitted when no row can run');
      assert.equal(findAll(rendered, n => 'data-hook-run' in n.attrs).length, 0, 'turned-off Codex rows offer no See what it adds');
      assert.equal(findById(rendered, 'session-hooks-info-codex-cli'), undefined, 'turned-off Codex card has no trust (?)');
      assert.equal(findAll(findById(rendered, 'session-codex-cli'), n => 'data-hook-source' in n.attrs).length, 1, 'View source remains on turned-off Codex hook');
    });

    await t.test('Item 4: unread settings, Pi package, and OpenCode plugin each get View source reading on click with Escape closing & refocusing', async () => {
      resetHome();
      sourceCalls.length = 0;
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.instructions.data = [claudeUnread, piFile, ocFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.equal(sourceCalls.length, 0, 'drawing unread, Pi, and OpenCode rows reads nothing');
      const unreadBtn = findAll(findById(rendered, 'session-claude-cli'), n => 'data-hook-source' in n.attrs)[0]!;
      assert.ok(unreadBtn, 'unread settings group renders View source');
      assert.equal(textOf(unreadBtn), 'View source');
      unreadBtn.click();
      await settled();
      const unreadPanel = findAll(findById(rendered, 'session-claude-cli'), n => n.classList.contains('hook-source'))[0]!;
      assert.ok(unreadPanel, 'unread View source opens shared hook-source panel');
      assert.match(textOf(unreadPanel), /settings\.json.*Show in folder.*\{ broken/);
      (unreadPanel as any).onkeydown?.({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
      assert.equal(findAll(findById(rendered, 'session-claude-cli'), n => n.classList.contains('hook-source')).length, 0, 'Escape closes unread source panel');
      assert.equal((document.activeElement as unknown as FakeNode)?.id, unreadBtn.id, 'Escape returns focus to View source button');

      for (const [stripId, settingsName, entryText] of [['session-pi-cli', 'settings.json', '"npm:@example/pi-context@1.0.0"'], ['session-opencode-cli', 'opencode.json', '"opencode-context"']] as const) {
        const extBtn: FakeNode | undefined = findAll(findById(rendered, stripId), n => 'data-hook-source' in n.attrs)[0];
        assert.ok(extBtn, `${stripId} renders View source`);
        extBtn.click();
        await settled();
        const extPanel: FakeNode | undefined = findAll(findById(rendered, stripId), n => n.classList.contains('hook-source'))[0];
        assert.ok(extPanel, `${stripId} opens shared hook-source panel`);
        assert.match(textOf(extPanel), new RegExp(`Listed in .*${settingsName.replace('.', '\\.')}.*Show in folder`));
        assert.ok(textOf(extPanel).includes(entryText), `${stripId} panel shows entry text`);
        (extPanel as any).onkeydown?.({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
        assert.equal(findAll(findById(rendered, stripId), n => n.classList.contains('hook-source')).length, 0, `Escape closes ${stripId} panel`);
        assert.equal((document.activeElement as unknown as FakeNode)?.id, extBtn.id, `Escape refocuses ${stripId} button`);
      }
    });

    await t.test('Item 6: What is listed here (?) mentions Pi packages and OpenCode plugins when present', () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.instructions.data = [piFile, ocFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.match(textOf(findById(rendered, 'hooks-info-card')), /Pi’s packages and OpenCode’s plugins are listed because they can add text too\./);
    });

    await t.test('Item 7: empty page with unreadable plugin record names the tool instead of saying nothing was found', () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.home!.pluginRecordsUnread = ['claude-cli'];
      state.instructions.data = [{ ...claudeFile, ownHooks: [] }];
      const unreadEmpty = hooksMod.hooksPage() as FakeNode;
      assert.match(textOf(unreadEmpty), /Claude Code’s installed plugins couldn’t be read, so its plugins’ hooks aren’t listed\./);
      assert.doesNotMatch(textOf(unreadEmpty), /No hooks that can add text were found/);
    });

    await t.test('Item 8: titled Instructions card orders name, path, then fold in .ins-title', () => {
      resetHome();
      state.page = 'instructions';
      state.instructions.state = 'ready';
      state.instructions.data = [claudeFile];
      const titledCard = instructionCard(claudeFile) as unknown as FakeNode;
      const titledRow = findAll(titledCard, n => n.classList.contains('ins-title'))[0]!;
      const kids = titledRow.children.filter((c): c is FakeNode => typeof c !== 'string');
      const nameIdx = kids.findIndex(c => c.classList.contains('tool-title'));
      const pathIdx = kids.findIndex(c => c.classList.contains('path-text'));
      const foldIdx = kids.findIndex(c => c.classList.contains('hooks-fold'));
      assert.ok(nameIdx >= 0 && pathIdx > nameIdx && foldIdx > pathIdx, `titled card orders name (${nameIdx}), path (${pathIdx}), then fold (${foldIdx})`);
    });

    await t.test('Item 9: unread-only fold and Codex hooks-off fold open with no lone (?) head line', () => {
      resetHome();
      state.home!.home = '/h-item9';
      state.home!.hooksDisabled = ['codex-cli'];
      state.page = 'instructions';
      state.instructions.state = 'ready';
      state.instructions.data = [claudeUnread, codexOff];
      setRenderer(() => { rendered = instructionCard(claudeUnread) as unknown as FakeNode; });
      rendered = instructionCard(claudeUnread) as unknown as FakeNode;
      findById(rendered, 'hooks-fold-claude-cli')!.click();
      assert.ok(findById(rendered, 'session-claude-cli'), 'unread-only fold actually opened');
      assert.equal(findAll(rendered, n => n.classList.contains('hooks-fold-head')).length, 0, 'unread-only fold has no lone (?) head line');
      assert.equal(findById(rendered, 'session-hooks-info-claude-cli'), undefined, 'unread-only fold draws no orphan (?)');

      setRenderer(() => { rendered = instructionCard(codexOff) as unknown as FakeNode; });
      rendered = instructionCard(codexOff) as unknown as FakeNode;
      findById(rendered, 'hooks-fold-codex-cli')!.click();
      assert.ok(findById(rendered, 'session-codex-cli'), 'Codex hooks-off fold actually opened');
      assert.equal(findAll(rendered, n => n.classList.contains('hooks-fold-head')).length, 0, 'Codex hooks-off fold has no lone (?) head line');
      assert.equal(findById(rendered, 'session-hooks-info-codex-cli'), undefined, 'Codex hooks-off fold draws no trust (?)');
    });

    await t.test('Last 1: unread plugin record warns above cards (cards or not) with path & Show in folder, and shows on tool’s fold', () => {
      resetHome();
      const recPath = '/h/.claude/plugins/installed_plugins.json';
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.home!.pluginRecordsUnread = ['claude-cli'];
      (state.home as any).pluginRecordUnreadPaths = { 'claude-cli': [recPath] };
      // With one own hook card present: warning line still shows above cards with warning tone, path, and Show in folder.
      state.instructions.data = [claudeFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      const warnWithCard = findById(rendered, 'hooks-unread-record-claude-cli');
      assert.ok(warnWithCard && warnWithCard.classList.contains('tone-warning'), 'warning line shows beside cards in tone-warning');
      assert.match(textOf(warnWithCard), /Claude Code’s installed plugins couldn’t be read, so its plugins’ hooks aren’t listed: .*installed_plugins\.json.*Show in folder/);
      // Empty page: same warning line, no "No hooks that can add text were found".
      state.instructions.data = [{ ...claudeFile, ownHooks: [] }];
      rendered = hooksMod.hooksPage() as FakeNode;
      const warnEmpty = findById(rendered, 'hooks-unread-record-claude-cli');
      assert.ok(warnEmpty && warnEmpty.classList.contains('tone-warning'), 'empty page uses warning tone');
      assert.match(textOf(warnEmpty), /installed_plugins\.json.*Show in folder/);
      assert.doesNotMatch(textOf(rendered), /No hooks.*were found/);
      // Instructions fold with 1 own hook + unread plugin record says "· some couldn’t be read" and opening shows warning + path.
      state.home!.home = '/h-last1-with';
      state.page = 'instructions';
      state.instructions.data = [claudeFile];
      setRenderer(() => { rendered = instructionCard(claudeFile) as unknown as FakeNode; });
      rendered = instructionCard(claudeFile) as unknown as FakeNode;
      assert.equal(textOf(findById(rendered, 'hooks-fold-label-claude-cli')), '1 hook can also add text · some couldn’t be read');
      findById(rendered, 'hooks-fold-claude-cli')!.click();
      assert.match(textOf(findById(rendered, 'hooks-unread-record-claude-cli')), /installed_plugins\.json.*Show in folder/);
      // Instructions fold with 0 own hooks + unread plugin record says "Hooks couldn’t be read" and opening shows warning with no lone (?).
      const claudeEmpty = { ...claudeFile, ownHooks: [] };
      state.home!.home = '/h-last1-empty';
      state.instructions.data = [claudeEmpty];
      setRenderer(() => { rendered = instructionCard(claudeEmpty) as unknown as FakeNode; });
      rendered = instructionCard(claudeEmpty) as unknown as FakeNode;
      assert.equal(textOf(findById(rendered, 'hooks-fold-label-claude-cli')), 'Hooks couldn’t be read');
      findById(rendered, 'hooks-fold-claude-cli')!.click();
      assert.match(textOf(findById(rendered, 'hooks-unread-record-claude-cli')), /installed_plugins\.json.*Show in folder/);
      assert.equal(findAll(rendered, n => n.classList.contains('hooks-fold-head')).length, 0);
    });

    await t.test('Last 2 & 3: named packages/plugins use View entry/Hide entry, local files keep View source, and settings path sits once under head', async () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      const piTwo = { ...piFile, extensions: ['npm:@example/pi-context@1.0.0', './local-context.ts'], extensionFiles: ['./local-context.ts'] } as unknown as InstructionFile;
      const ocTwo = { ...ocFile, extensions: ['opencode-context', 'file:///h/local-plugin.ts'], extensionFiles: ['file:///h/local-plugin.ts'] } as unknown as InstructionFile;
      state.instructions.data = [piTwo, ocTwo];
      rendered = hooksMod.hooksPage() as FakeNode;
      const piCard = findById(rendered, 'session-pi-cli')!;
      const ocCard = findById(rendered, 'session-opencode-cli')!;
      const piIns = findAll(piCard, n => n.classList.contains('session-in'));
      const ocIns = findAll(ocCard, n => n.classList.contains('session-in'));
      assert.equal(piIns.length, 1, 'Pi prints settings path once');
      assert.equal(textOf(piIns[0]), 'Packages listed in ~/.pi/agent/settings.json');
      assert.equal(ocIns.length, 1, 'OpenCode prints settings path once');
      assert.equal(textOf(ocIns[0]), 'Plugins listed in ~/.config/opencode/opencode.json');
      assert.doesNotMatch(textOf(piCard), /a package listed in/);
      assert.doesNotMatch(textOf(ocCard), /a plugin listed in/);
      const piBtns = findAll(piCard, n => 'data-hook-source' in n.attrs);
      const ocBtns = findAll(ocCard, n => 'data-hook-source' in n.attrs);
      assert.deepEqual(piBtns.map(b => textOf(b)), ['View entry', 'View source']);
      assert.deepEqual(ocBtns.map(b => textOf(b)), ['View entry', 'View source']);
      piBtns[0]!.click();
      await settled();
      assert.equal(textOf(findById(piCard, piBtns[0]!.id)), 'Hide entry');
    });

    await t.test('Last 4: disabled-hooks tool gets no Can’t be run here (?) in another folder or without its CLI', () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.home!.mode = 'custom';
      state.home!.hooksDisabled = ['codex-cli'];
      state.instructions.data = [codexOff];
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.equal(textOf(findById(rendered, 'hooks-info')), 'What is listed here');
      assert.equal(findById(rendered, 'session-hooks-info-codex-cli'), undefined);
      // Actual home with missing Codex CLI: still no Can't be run here (?) on card or opened fold.
      state.home!.mode = 'actual';
      state.home!.snapshots = [snap('claude-cli'), { ...snap('codex-cli'), probe: { state: 'missing', version: '', detail: '' } }];
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.equal(findById(rendered, 'session-hooks-info-codex-cli'), undefined);
      state.home!.home = '/h-last4-fold';
      state.page = 'instructions';
      setRenderer(() => { rendered = instructionCard(codexOff) as unknown as FakeNode; });
      rendered = instructionCard(codexOff) as unknown as FakeNode;
      findById(rendered, 'hooks-fold-codex-cli')!.click();
      assert.equal(findAll(rendered, n => n.classList.contains('hooks-fold-head')).length, 0);
      assert.equal(findById(rendered, 'session-hooks-info-codex-cli'), undefined);
    });

    await t.test('Last 5: empty page with Pi or OpenCode in home names packages and plugins in empty line and (?)', () => {
      resetHome();
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.instructions.data = [{ ...piFile, extensions: [], extensionsSettings: undefined }];
      rendered = hooksMod.hooksPage() as FakeNode;
      assert.match(textOf(rendered), /No hooks, packages or plugins that can add text were found in this home\./);
      assert.match(textOf(findById(rendered, 'hooks-info-card')), /Pi’s packages and OpenCode’s plugins are listed because they can add text too\./);
    });

    await t.test('Last 6: canRun reads home.hooksDisabled even when state.instructions.data holds a stale enabled copy', () => {
      resetHome();
      state.instructions.data = [{ ...codexOff, ownHooksDisabled: undefined } as unknown as InstructionFile];
      state.home!.hooksDisabled = ['codex-cli'];
      const codexRef = { from: 'own' as const, tool: 'codex-cli' as const, declaredIn: '/h/.codex/hooks.json', event: 'SessionStart', at: 0, command: '~/bin/codex.sh', fingerprint: 'fp' };
      assert.equal(canRun(codexRef), false, 'canRun reads home.hooksDisabled rather than stale instructions data');
    });

    await t.test('neutral source-type icons (settings, puzzle, boxes) replace rainbow dots and Turn off plugin carries .session-plugin-off on hooksPage and opened hooksFold', async () => {
      const { icons } = await import('../src/icons.ts');
      resetHome();
      const pluginHook = { declaredIn: '/h/.claude/plugins/cache/team/tracker/1.0.0/hooks/hooks.json', event: 'SessionStart', at: 0, launch: { shell: 'node hint.mjs' } };
      const tracker: InstalledPlugin = { tool: 'claude-cli', plugin: 'tracker', marketName: 'team', source: '/m/team', listed: true, items: [], hooks: [pluginHook] };
      state.home!.pluginItems = [tracker];
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.instructions.data = [claudeFile, piFile, ocFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      const markSummary = (root: FakeNode) => findAll(root, n => n.classList.contains('session-group')).map(group => {
        const mark = findAll(group, n => n.classList.contains('origin-mark'))[0]!;
        const svg = findAll(mark, n => n.tag === 'svg')[0] as (FakeNode & { innerHTML?: string }) | undefined;
        const offBtn = findAll(group, n => n.tag === 'button' && textOf(n) === 'Turn off plugin')[0];
        return {
          name: textOf(findAll(group, n => n.classList.contains('session-name'))[0]),
          markClass: mark?.className,
          ariaHidden: mark?.attrs['aria-hidden'],
          svgHtml: svg?.innerHTML ?? '',
          offClass: offBtn?.classList.contains('session-plugin-off') ?? null,
        };
      });
      const pageGroups = markSummary(rendered);
      assert.equal(pageGroups.some(g => /origin-[0-7]\b/.test(g.markClass ?? '')), false, 'zero rainbow origin-0..7 classes');
      const ownGroup = pageGroups.find(g => g.name === 'yours,')!;
      const plugGroup = pageGroups.find(g => g.name === 'tracker')!;
      const piGroup = pageGroups.find(g => g.name === 'npm:@example/pi-context@1.0.0')!;
      const ocGroup = pageGroups.find(g => g.name === 'opencode-context')!;
      assert.deepEqual([ownGroup.markClass, ownGroup.ariaHidden, ownGroup.svgHtml.includes(icons.settings), ownGroup.svgHtml.includes('width="12" height="12"')],
        ['origin-mark origin-yours', 'true', true, true], 'own hooks use neutral 12px settings icon');
      assert.deepEqual([plugGroup.markClass, plugGroup.ariaHidden, plugGroup.svgHtml.includes(icons.puzzle), plugGroup.svgHtml.includes('width="12" height="12"'), plugGroup.offClass],
        ['origin-mark origin-plugin', 'true', true, true, true], 'installed plugin uses neutral 12px puzzle icon and .session-plugin-off');
      assert.deepEqual([piGroup.markClass, piGroup.ariaHidden, piGroup.svgHtml.includes(icons.boxes), piGroup.svgHtml.includes('width="12" height="12"')],
        ['origin-mark origin-plugin', 'true', true, true], 'Pi packages use neutral 12px boxes icon');
      assert.deepEqual([ocGroup.markClass, ocGroup.ariaHidden, ocGroup.svgHtml.includes(icons.puzzle), ocGroup.svgHtml.includes('width="12" height="12"')],
        ['origin-mark origin-plugin', 'true', true, true], 'OpenCode plugins use neutral 12px puzzle icon');

      // Opened hooksFold on Instructions shares the exact same neutral icons and .session-plugin-off class.
      state.home!.home = '/h-neutral-fold';
      state.page = 'instructions';
      setRenderer(() => { rendered = instructionCard(claudeFile) as unknown as FakeNode; });
      rendered = instructionCard(claudeFile) as unknown as FakeNode;
      findById(rendered, 'hooks-fold-claude-cli')!.click();
      const foldGroups = markSummary(rendered);
      assert.equal(foldGroups.some(g => /origin-[0-7]\b/.test(g.markClass ?? '')), false, 'opened fold has zero rainbow classes');
      assert.deepEqual(foldGroups.map(g => [g.name, g.markClass, g.offClass]), [
        ['yours,', 'origin-mark origin-yours', null],
        ['tracker', 'origin-mark origin-plugin', true],
      ]);
      assert.equal(foldGroups[0]!.svgHtml.includes(icons.settings), true);
      assert.equal(foldGroups[1]!.svgHtml.includes(icons.puzzle), true);
    });

    await t.test('Instruction hooks shows visible on-page scope with no hover needed across runnable, custom-folder, empty, limited-tool and loading states while keeping secondary help and run warning', async () => {
      const { HOOKS_PAGE_SCOPE } = await import('../src/sessionhooks.ts');
      const assertVisibleScope = (page: FakeNode, label: string) => {
        const head = findById(page, 'hooks-head');
        const scope = findById(page, 'hooks-scope');
        assert.ok(head && scope, `${label}: renders visible #hooks-scope inside #hooks-head`);
        assert.equal(head.children[0], scope, `${label}: #hooks-scope comes first inside #hooks-head`);
        assert.equal(textOf(scope), HOOKS_PAGE_SCOPE, `${label}: shows exact scope wording`);
        assert.equal(findAll(scope, n => n.attrs.role === 'tooltip' || n.classList.contains('info-card')).length, 0, `${label}: #hooks-scope is plain visible text, not a tooltip`);
        assert.equal(findAll(page, n => n.attrs.role === 'tooltip' && !!findById(n, 'hooks-scope')).length, 0, `${label}: #hooks-scope is not nested inside any tooltip`);
      };

      // Runnable non-empty home: visible #hooks-scope + original #hooks-run-warn + secondary #hooks-info.
      resetHome();
      const copPrompt = { tool: 'copilot-cli', path: '/h/.copilot/copilot-instructions.md', exists: true, text: '', hash: 'c', readers: 'Copilot CLI', notes: [], versions: [],
        ownHooks: [{ declaredIn: '/h/.copilot/hooks/p.json', event: 'userPromptSubmitted', at: 0, launch: { shell: './p.sh' } }] } as unknown as InstructionFile;
      const agyFile = { tool: 'antigravity-cli', path: '/h/.gemini/antigravity/AGENTS.md', exists: true, text: '', hash: 'a', readers: 'Antigravity', notes: [], versions: [] } as unknown as InstructionFile;
      state.home!.snapshots = [snap('claude-cli'), snap('copilot-cli'), snap('antigravity-cli')];
      state.home!.sync.managed = ['claude-cli', 'copilot-cli', 'antigravity-cli'];
      state.page = 'hooks' as any;
      state.instructions.state = 'ready';
      state.instructions.data = [claudeFile, copPrompt, agyFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'runnable home');
      assert.ok(findById(rendered, 'hooks-run-warn'), 'runnable home keeps original #hooks-run-warn');
      assert.ok(findById(rendered, 'hooks-info'), 'runnable home keeps secondary #hooks-info (?)');
      assert.match(textOf(findById(rendered, 'hooks-info-card')), /Copilot CLI ignores what prompt hooks print\.$/);

      // Non-actual custom folder: visible #hooks-scope + Can't be run here (?).
      state.home!.mode = 'custom';
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'custom folder');
      assert.equal(textOf(findById(rendered, 'hooks-info')), 'Can’t be run here');

      // Empty (no-hooks) state: visible #hooks-scope + empty line + secondary (?).
      state.home!.mode = 'actual';
      state.instructions.data = [{ ...claudeFile, ownHooks: [] }];
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'empty state');
      assert.match(textOf(rendered), /No hooks that can add text were found in this home\./);
      assert.ok(findById(rendered, 'hooks-info'), 'empty state keeps secondary #hooks-info (?)');

      // Limited tools (Pi-only & disabled Codex): visible #hooks-scope + What is listed here (?).
      state.instructions.data = [piFile];
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'Pi-only');
      assert.equal(textOf(findById(rendered, 'hooks-info')), 'What is listed here');

      state.home!.hooksDisabled = ['codex-cli'];
      state.instructions.data = [codexOff];
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'disabled Codex');

      // Loading and failed states: visible #hooks-scope stays visible above Reading… / Hooks couldn’t be read.
      state.instructions.data = undefined;
      state.instructions.state = 'reading';
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'reading state');
      assert.match(textOf(rendered), /Reading…/);
      state.instructions.state = 'failed';
      rendered = hooksMod.hooksPage() as FakeNode;
      assertVisibleScope(rendered, 'failed state');
      assert.match(textOf(rendered), /Hooks couldn’t be read\./);
    });
  } finally {
    delete apiHandlers.hookSource;
    setRenderer(() => {});
  }
});
