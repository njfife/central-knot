// Worked examples of the Instruction hooks page (hookspage.ts) and the closed fold on each instruction card
// (instructionspage.ts instructionCard): first, that opening the page cold reads and nothing else (no parked base file
// restored or removed, no plugins.json created, no uncached marketplace cloned, no process started, no hook run); then
// the fold shut until Show, identical to toolHooks when open, absent on prompt-only Copilot CLI, placed after the path
// on untitled harness tabs, and every page state (reading, failed, reread failed, empty, chosen folder, extensions-only,
// disabled hooks, and unreadable Pi/OpenCode settings).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { instructionsView } from '../src/instructions.ts';
import { createMarketplaces, type MarketplaceEngine } from '../src/marketplaces.ts';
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
const { resetMarket } = await import('../src/pluginstate.ts');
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
      findClis: async (local?: boolean) => { if (!local) started.push('findClis:full'); return { binaries: { 'claude-cli': '/bin/true' }, apps: {} }; },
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
    await settled();
    rendered = hooksMod.hooksPage();

    assert.deepEqual(await treeHash(home), homeBefore, 'opening Instruction hooks cold must not modify any file under home (parked base and absent plugins.json untouched)');
    assert.deepEqual(await treeHash(dataDir), dataBefore, 'opening Instruction hooks cold must not create or modify any file under dataDir');
    assert.deepEqual(started, [], 'opening Instruction hooks cold must start no process, fetch no catalog, and run no hook');
    assert.ok(findById(rendered, 'session-claude-cli'), 'Claude Code card is drawn');
    assert.equal(findAll(rendered, n => n.tag === 'button' && textOf(n) === 'Turn off plugin in Claude Code' && !n.hasAttribute('disabled')).length, 1,
      'Turn off plugin in Claude Code is enabled from the local read-only view');
  } finally {
    setRenderer(() => {});
    for (const key of Object.keys(apiHandlers)) delete apiHandlers[key];
    await rm(root, { recursive: true, force: true });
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
    assert.match(textOf(findById(extPage, 'session-pi-cli')), /a package listed in ~\/\.pi\/agent\/settings\.json/);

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
