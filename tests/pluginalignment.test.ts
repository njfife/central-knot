// Worked examples for native vs compatible individual item alignment and safe batch placement/removal on
// whole-plugin-blocked marketplaces (e.g. Codex-only manifest without a Claude plugin manifest), covering:
// coverage before & after, conflicts preserved, incompatible skills & blocked MCP parts skipped, repeated
// clicks, Only in preserving standalone items, partial write failure, byte-for-byte Undo & fresh cleanup,
// seeded random walks, and on-page batch UI rendering.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { createMarketplaces, registerMarketplaces, type MarketplaceEngine, type MarketplaceHost } from '../src/marketplaces.ts';
import { readPluginRecord } from '../src/pluginrecord.ts';
import { sourceKinds } from '../src/sources.ts';
import * as engine from '../src/plugins.ts';
import * as pluginstatus from '../src/pluginstatus.ts';
import type { ActionReport, HarnessId, HomeView, MarketplaceView, PluginDetail, PluginsView, PluginTurn, Snapshot } from '../src/types.ts';
import { ALL_TOOLS, putFile, snapshotHome } from './pluginfixture.ts';
import { lockSkip, withLock } from './fslock.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let renderedRoot: FakeNode | undefined;
const api: Record<string, (...args: unknown[]) => unknown> = {};
installDom(new Proxy(api, { get: (target, name) => target[name as string] }), {
  userAgent: 'Linux',
  byId: id => (renderedRoot ? findById(renderedRoot, id) : undefined),
});

const { setHome, setRenderer, state } = await import('../src/app.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { canUndo, market, resetMarket, turnPlugin } = await import('../src/pluginstate.ts');
const { placement, pluginFacts } = await import('../src/pluginjourney.ts');
const { afterPluginPageDrawn, pluginPage } = await import('../src/pluginpage.ts');
const { pluginsResult } = await import('../src/pluginspage.ts');
const { markCell } = await import('../src/pluginparts.ts');
const { notUndone, resultLines } = await import('../src/pluginplan.ts');

const skillMd = (name: string, desc = `Skill ${name}.`, body = `Body for ${name}.`) =>
  `---\nname: ${name}\ndescription: ${desc}\n---\n\n${body}\n`;

async function codexOnlyFixture(tools: HarnessId[] = [...ALL_TOOLS]) {
  const base = await mkdtemp(join(tmpdir(), 'ck-align-'));
  const home = join(base, 'home');
  const dataDir = join(base, 'data');
  const marketDir = join(base, 'market');
  for (const dir of [
    join(home, '.claude/skills'),
    join(home, '.copilot/skills'),
    join(home, '.codex/skills'),
    join(home, '.pi/agent/skills'),
    join(home, '.config/opencode/skills'),
    join(home, '.gemini/config/skills'),
    dataDir,
  ]) await mkdir(dir, { recursive: true });

  // Synthetic Codex-only marketplace: .agents/plugins/marketplace.json ONLY (no .claude-plugin/marketplace.json).
  await putFile(join(marketDir, '.agents/plugins/marketplace.json'), JSON.stringify({
    name: 'synth-codex-market',
    plugins: [
      {
        name: 'synth-skills',
        description: 'Synthetic skill bundle for Codex manifest alignment.',
        version: '1.0.0',
        source: { source: 'local', path: './plugins/synth-skills' },
      },
    ],
  }, null, 2));

  const plugDir = join(marketDir, 'plugins/synth-skills');
  await putFile(join(plugDir, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'synth-skills', version: '1.0.0' }, null, 2));
  await putFile(join(plugDir, 'skills/alpha/SKILL.md'), skillMd('alpha'));
  await putFile(join(plugDir, 'skills/beta/SKILL.md'), skillMd('beta'));
  await putFile(join(plugDir, 'skills/gamma/SKILL.md'), skillMd('gamma'));
  await putFile(join(plugDir, 'skills/mine/SKILL.md'), skillMd('mine', 'Plugin version of mine.', 'Plugin body for mine.'));
  // Copilot CLI refuses descriptions over 1024 chars (discovery.ts copilotProblem).
  await putFile(join(plugDir, 'skills/long-desc/SKILL.md'), skillMd('long-desc', 'x'.repeat(1050), 'Long desc body.'));
  // Blocked MCP part: references ${CLAUDE_PLUGIN_ROOT}, which cannot run standalone.
  await putFile(join(plugDir, '.mcp.json'), JSON.stringify({
    mcpServers: {
      'root-mcp': { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.js'] },
    },
  }, null, 2));
  // Non-item hook (cannot transfer with individual items).
  await putFile(join(plugDir, 'hooks/hooks.json'), JSON.stringify({
    hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo check' }] }] },
  }, null, 2));

  // Pre-existing personal copy of `mine` in Claude Code that MUST NEVER be overwritten silently.
  const personalMine = skillMd('mine', 'Personal mine skill.', 'User-authored personal body.');
  await putFile(join(home, '.claude/skills/mine/SKILL.md'), personalMine);
  await putFile(join(dataDir, 'marketplaces.json'), JSON.stringify([marketDir]));

  const calls: string[] = [];
  const codexInstalled = new Set<string>();
  const snapshots = (): Snapshot[] => tools.map(harness => ({
    harness, harnessName: harness, surface: 'cli', mode: 'custom', detection: 'Installed',
    root: home, skillsRoot: join(home, '.claude/skills'),
    probe: { version: '1.0.0' }, skills: [], issues: [],
  })) as unknown as Snapshot[];
  const share = () => ({
    home, mode: 'custom' as const, read: async () => [], build: 'test',
    settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0,
  });
  const host: MarketplaceHost = {
    home: () => ({ home, actual: false }),
    read: async () => ({ tools: [...tools], snapshots: snapshots() }),
    writeAccess: async () => ({ allowed: true }),
    dataDir,
    pickFolder: async () => undefined,
    openExternal: async () => {},
    share,
  };
  const fakeEngine: MarketplaceEngine = {
    findClis: async () => ({ binaries: { 'claude-cli': '/bin/claude', 'copilot-cli': '/bin/copilot', 'codex-cli': '/bin/codex' }, apps: {} }),
    checkAccess: async () => ({ state: 'ok' }),
    addMarketplace: async (_ctx, _cat, tool) => ({ outcome: 'added', message: `Added in ${tool}.`, runs: [] }),
    readCatalog: (ctx, source) => engine.readCatalog(ctx, source),
    readRemotePlugin: (ctx, remote) => engine.readRemotePlugin(ctx, remote),
    install: async (_ctx, catalog, plugin, tool): Promise<ActionReport> => {
      calls.push(`install ${plugin} ${tool}`);
      if (tool !== 'codex-cli' && catalog.codexOnly) return { tool, outcome: 'held', message: catalog.codexOnly, runs: [], changed: false };
      codexInstalled.add(`${plugin}@${catalog.name}`);
      await cp(plugDir, join(home, '.codex/plugins/cache', catalog.name, plugin, 'local'), { recursive: true });
      await putFile(join(home, '.codex/config.toml'), `[plugins."${plugin}@${catalog.name}"]\nenabled = true\n`);
      return { tool, outcome: 'installed', message: `Installed in ${tool}.`, runs: [], changed: true, version: '1.0.0' };
    },
    uninstall: async (_ctx, marketName, plugin, tool): Promise<ActionReport> => {
      calls.push(`uninstall ${plugin} ${tool}`);
      codexInstalled.delete(`${plugin}@${marketName}`);
      await rm(join(home, '.codex/plugins/cache', marketName, plugin), { recursive: true, force: true });
      await rm(join(home, '.codex/config.toml'), { force: true });
      return { tool, outcome: 'uninstalled', message: `Uninstalled from ${tool}.`, runs: [], changed: true };
    },
    update: async (_ctx, _cat, _plugin, tool) => ({ tool, outcome: 'updated', message: 'Updated.', runs: [], changed: false }),
    setSkill: async (_ctx, _m, _p, _s, tool) => ({ tool, outcome: 'skill-off', message: 'Off.', runs: [], changed: true }),
    setPart: async (_ctx, _m, _p, _part, tool) => ({ tool, outcome: 'part-off', message: 'Off.', runs: [], changed: true }),
    setWhole: async (_ctx, marketName, plugin, tool, on): Promise<ActionReport> => {
      calls.push(`whole ${plugin}@${marketName} ${tool} ${on}`);
      await putFile(join(home, '.codex/config.toml'), `[plugins."${plugin}@${marketName}"]\nenabled = ${on}\n`);
      return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: on ? 'On.' : 'Off.', runs: [], changed: true };
    },
  };
  const markets = createMarketplaces(host, fakeEngine, []);
  const cleanup = () => rm(base, { recursive: true, force: true });
  return { base, home, dataDir, marketDir, plugDir, personalMine, calls, host, markets, cleanup, tools };
}

test('Sync to all on a Codex-only marketplace never claims Claude Code or Copilot CLI installed; batch place-items safely places eligible skills, skips conflicts and blocked MCP, handles repeated clicks and Only in, and Undoes cleanly', async () => {
  const box = await codexOnlyFixture();
  try {
    // 1. Sync to all puts items in Pi, OpenCode, Antigravity and installs whole in Codex, holding Claude Code and Copilot CLI.
    const synced = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home, undefined, undefined, 'all');
    assert.equal(synced.stopped, undefined);
    assert.equal(synced.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'held');
    assert.equal(synced.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'held');
    assert.equal(synced.done.find(s => s.tool === 'codex-cli')?.report.outcome, 'installed');
    assert.equal(synced.done.find(s => s.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'personal copy untouched after Sync to all');
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Claude Code did not silently receive standalone items on Sync to all');

    // 2. Batch place-items across Claude Code and Copilot CLI in ONE turn.
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    // Claude Code gets alpha, beta, gamma, long-desc (4 skills), skips conflict `mine` and blocked MCP `root-mcp`.
    for (const name of ['alpha', 'beta', 'gamma', 'long-desc']) {
      assert.match(await readFile(join(box.home, `.claude/skills/${name}/SKILL.md`), 'utf8'), new RegExp(`Body for ${name}|Long desc body`));
    }
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'personal mine in Claude Code NEVER silently replaced');
    assert.equal(await readFile(join(box.home, '.claude.json'), 'utf8').catch(() => null), null, 'blocked ${CLAUDE_PLUGIN_ROOT} MCP never written to Claude Code');
    // Copilot CLI gets alpha, beta, gamma, mine (no local mine conflict in Copilot CLI), skips incompatible `long-desc` and blocked MCP `root-mcp`.
    for (const name of ['alpha', 'beta', 'gamma', 'mine']) {
      assert.ok(await readFile(join(box.home, `.copilot/skills/${name}/SKILL.md`), 'utf8'));
    }
    assert.equal(await readFile(join(box.home, '.copilot/skills/long-desc/SKILL.md'), 'utf8').catch(() => null), null, 'Copilot-incompatible skill skipped');
    assert.equal(await readFile(join(box.home, '.copilot/mcp-config.json'), 'utf8').catch(() => null), null, 'blocked MCP never written to Copilot CLI');
    // Reports are honest: neither claims whole plugin installed; notes explain skipped conflict/incompatible items.
    const claudeRep = placed.done.find(s => s.tool === 'claude-cli')?.report;
    const copilotRep = placed.done.find(s => s.tool === 'copilot-cli')?.report;
    assert.equal(claudeRep?.outcome, 'installed');
    assert.equal(claudeRep?.changed, true);
    assert.match(`${claudeRep?.message} ${(claudeRep?.notes ?? []).join(' ')}`, /mine/i);
    assert.equal(copilotRep?.outcome, 'installed');
    assert.equal(copilotRep?.changed, true);
    assert.match(`${copilotRep?.message} ${(copilotRep?.notes ?? []).join(' ')}`, /long-desc/i);

    // 3. Repeated click on place-items is idempotent: writes nothing, changed: false, back: [].
    const beforeRepeat = await snapshotHome(box.home);
    const repeat = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(repeat.stopped, undefined);
    assert.equal(repeat.recorded, undefined);
    assert.deepEqual(repeat.back, []);
    assert.equal(repeat.done.some(s => s.report.changed), false);
    assert.deepEqual(await snapshotHome(box.home), beforeRepeat, 'repeated place-items leaves disk and records byte-for-byte identical');

    // 4. Only in ['pi-cli'] does NOT silently wipe standalone items placed in whole-plugin-blocked Claude Code or Copilot CLI.
    const narrowed = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home, undefined, undefined, ['pi-cli']);
    assert.equal(narrowed.stopped, undefined);
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'Only in Pi preserves standalone items in blocked Claude Code');
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), 'Only in Pi preserves standalone items in blocked Copilot CLI');

    // 5. Batch remove-items removes standalone items from Claude Code & Copilot CLI while keeping personal `mine` and Pi untouched, and Undo restores them!
    const removed = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(removed.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'personal copy stays intact on remove-items');
    assert.ok(await readFile(join(box.home, '.pi/agent/skills/alpha/SKILL.md'), 'utf8'), 'Pi items untouched by native remove-items');
    assert.ok((removed.back ?? []).length > 0);
    // Repeated remove-items is a safe no-op.
    const repeatRemove = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.deepEqual(repeatRemove.back, []);
    assert.equal(repeatRemove.done.some(s => s.report.changed), false);
    // Undo of remove-items restores standalone items to Claude Code and Copilot CLI.
    const undoRemove = await box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, removed.back!, box.home);
    assert.equal(undoRemove.stopped, undefined);
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'));
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'));
  } finally { await box.cleanup(); }
});

test('Fresh multi-tool batch place-items followed by Undo leaves tool files, plugins.json, and Library records clean byte-for-byte', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    // Seed initial empty plugins record first (as first view does) so we compare exact before/after state.
    await box.markets.view();
    const before = await snapshotHome(box.home);

    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    assert.ok((placed.back ?? []).length >= 2);
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'));
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'));

    // Also test via IPC schema registration (`plugins:turn` and `plugins:undo-turn`) that back ops are accepted cleanly!
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, work: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, work); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...box.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only.' }) });
    const ipcUndo = await handlers.get('plugins:undo-turn')!(box.marketDir, 'synth-skills', placed.before ?? null, placed.back!, box.home) as { stopped?: string };
    assert.equal(ipcUndo.stopped, 'Preview only.', 'IPC schema accepts multi-tool batch place-items Undo ops');

    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, placed.back!, box.home);
    assert.equal(undone.stopped, undefined);
    const after = await snapshotHome(box.home);
    assert.deepEqual(after.toolDisk, before.toolDisk, 'every tool file byte-for-byte identical after batch Undo');
    assert.deepEqual(after.records.plugins, before.records.plugins, 'plugins.json restored identically');
    const skillsRec = after.records.skills as { items?: Record<string, { on?: boolean; unplaced?: boolean; applied?: Record<string, unknown> }> } | undefined;
    const remainingKeys = Object.keys(skillsRec?.items ?? {});
    // Every skill with no pre-existing standalone disk copy (alpha, beta, gamma, long-desc) is cleaned up completely;
    // `mine` (which has a pre-existing personal copy in Claude Code) is safely retained Off/unplaced per cleanupFreshItems contract.
    for (const key of ['alpha', 'beta', 'gamma', 'long-desc']) assert.equal(remainingKeys.includes(key), false, `${key} cleaned up completely on multi-tool Undo`);
    if (remainingKeys.includes('mine')) {
      assert.equal(skillsRec!.items!['mine']!.on, false, 'preserved mine record stays Off');
      assert.equal(skillsRec!.items!['mine']!.unplaced, true, 'preserved mine record stays unplaced');
      assert.deepEqual(skillsRec!.items!['mine']!.applied, {}, 'preserved mine record has no applied placements');
    }

    // Placing again after fresh Undo MUST re-adopt the preserved orphan `mine` for Copilot CLI while keeping Claude Code's personal `mine` untouched!
    const placedAgain = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placedAgain.stopped, undefined);
    assert.ok(await readFile(join(box.home, '.copilot/skills/mine/SKILL.md'), 'utf8'), 'second place-items after Undo re-adopts orphan mine into Copilot CLI');
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'Claude Code personal mine remains untouched on second place-items');
    assert.equal((placedAgain.done.find(s => s.tool === 'copilot-cli')?.report.notes ?? []).some(n => /\bmine\b/i.test(n)), false, 'Copilot CLI does not falsely skip mine as a conflict on second place-items');
  } finally { await box.cleanup(); }
});

test('Partial write failure during batch place-items keeps succeeded items, never marks failed item in alone, and Undo reverses only what landed', { skip: lockSkip }, async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    // Lock Copilot CLI's skills folder read-only so Claude Code succeeds while Copilot CLI fails to write.
    const copilotSkills = join(box.home, '.copilot/skills');
    const res = await withLock(copilotSkills, 'dir-readonly', () =>
      box.markets.turn(box.marketDir, 'synth-skills', 'place-items' as PluginTurn, undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']));
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'Claude Code skills landed despite Copilot CLI lock');
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'locked Copilot CLI wrote nothing');
    const rec = (await readPluginRecord(box.home)).record?.plugins.find(p => p.plugin === 'synth-skills');
    assert.ok((rec?.alone?.['claude-cli']?.length ?? 0) > 0, 'Claude Code landed items recorded in alone');
    assert.equal(rec?.alone?.['copilot-cli'], undefined, 'failed Copilot CLI has no items recorded in alone');
    assert.equal(res.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'installed');
    const copilotStep = res.done.find(s => s.tool === 'copilot-cli');
    assert.ok(copilotStep && (copilotStep.report.outcome === 'failed' || copilotStep.report.outcome === 'held'), 'locked Copilot CLI reported as failed/held, never installed');
    // Freshly staged `mine` that failed to land in Copilot CLI MUST NOT be left as an orphan in skills.json even though Claude Code has a personal copy on disk.
    const midSkills = ((await snapshotHome(box.home)).records.skills as { items?: Record<string, unknown> } | undefined)?.items ?? {};
    assert.equal(midSkills['mine'], undefined, 'unlanded fresh mine is removed from skills.json instead of left orphaned');
    // Undo cleanly reverses Claude Code's landed items.
    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', res.before ?? null, res.back!, box.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Undo removed Claude Code landed items');
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'personal copy preserved through partial failure and Undo');
  } finally { await box.cleanup(); }
});

test('Coverage model and UI: Only in, Sync to all, plugin page batch bar, and problem band make native vs individual item coverage and why clear before and after', async () => {
  try {
    resetMarket();
    setRenderer(() => {});
    const { pluginCoverage, syncAllCoverageSummary } = pluginstatus as unknown as {
      pluginCoverage?: (view: PluginsView, entry: MarketplaceView, plugin: MarketplaceView['plugins'][number], quiet?: boolean) => Array<{ tool: HarnessId; mode: string }>;
      syncAllCoverageSummary?: (view: PluginsView, entry: MarketplaceView, plugin: MarketplaceView['plugins'][number], quiet?: boolean) => string;
    };
    assert.equal(typeof pluginCoverage, 'function', 'pluginCoverage helper should exist');
    assert.equal(typeof syncAllCoverageSummary, 'function', 'syncAllCoverageSummary helper should exist');
    const entry: MarketplaceView = {
      source: '/m/codex', name: 'synth-codex-market', kind: 'folder', origins: ['central-knot'], sourceLabel: 'synth-codex-market',
      codexOnly: 'Only Codex reads this marketplace: it has Codex’s .agents/plugins/marketplace.json, not .claude-plugin/marketplace.json.',
      plugins: [{
        name: 'synth-skills', description: 'Synthetic skills.', folder: '/m/codex/plugins/synth-skills', version: '1.0.0',
        components: { skills: 4, commands: 0, agents: 0, mcp: 1, mcpRootVariable: true, bin: false, hooks: true, hooksIn: ['codex-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'synth-skills': {} },
      switches: {
        'synth-skills': {
          entry: { on: true, except: ['pi-cli'] },
          tools: {
            'claude-cli': { wanted: true, has: 'none', takes: false, held: 'Only Codex reads this marketplace: it has Codex’s .agents/plugins/marketplace.json, not .claude-plugin/marketplace.json.' },
            'copilot-cli': { wanted: true, has: 'none', takes: false, held: 'Only Codex reads this marketplace: it has Codex’s .agents/plugins/marketplace.json, not .claude-plugin/marketplace.json.' },
            'codex-cli': { wanted: true, has: 'none', takes: true, act: 'install' },
            'pi-cli': { wanted: false, has: 'none', takes: true },
            'opencode-cli': { wanted: true, has: 'items', takes: true },
            'antigravity-cli': { wanted: true, has: 'items', takes: true },
          },
        },
      },
      items: {
        'synth-skills': {
          lines: [
            { kind: 'skill', key: 'alpha', name: 'alpha', state: 'linked', on: true, except: ['pi-cli'] },
            { kind: 'skill', key: 'beta', name: 'beta', state: 'linked', on: true, except: ['pi-cli'] },
          ],
          on: { 'opencode-cli': 2, 'antigravity-cli': 2 },
          onNames: { 'opencode-cli': [{ name: 'alpha' }, { name: 'beta' }], 'antigravity-cli': [{ name: 'alpha' }, { name: 'beta' }] },
          of: { 'pi-cli': 2, 'opencode-cli': 2, 'antigravity-cli': 2 },
        },
      },
    };
    const view: PluginsView = {
      home: '/tmp/home', tools: [...ALL_TOOLS],
      clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
      canWrite: true, marketplaces: [entry],
    };
    const cov = pluginCoverage!(view, entry, entry.plugins[0]!, false);
    assert.equal(cov.find(c => c.tool === 'claude-cli')?.mode, 'individual-only');
    assert.equal(cov.find(c => c.tool === 'copilot-cli')?.mode, 'individual-only');
    assert.equal(cov.find(c => c.tool === 'codex-cli')?.mode, 'whole-eligible');
    assert.equal(cov.find(c => c.tool === 'pi-cli')?.mode, 'items-tool');
    const summary = syncAllCoverageSummary!(view, entry, entry.plugins[0]!, false);
    assert.match(summary, /Codex/);
    assert.match(summary, /Claude Code and Copilot CLI/);
    assert.match(summary, /individual/i);

    // Render Only in… panel and verify disabled Claude Code / Copilot CLI show clear reason (never empty title).
    putPageData(market.read, view);
    setHome({
      home: '/tmp/home', readId: 1, mode: 'custom',
      sync: { managed: [...ALL_TOOLS], present: [...ALL_TOOLS], access: { allowed: true }, gate: { state: 'open' }, caughtUp: [] },
      snapshots: ALL_TOOLS.map(h => ({ harness: h, harnessName: h, surface: 'cli', mode: 'custom', detection: 'Installed', root: '/tmp/home', skillsRoot: '/tmp/home', probe: { version: '1.0.0' }, skills: [], issues: [] })),
      skills: { tools: [...ALL_TOOLS], items: [{ key: 'mine', name: 'mine', copies: { 'claude-cli': { hash: 'h1', at: 1 } } } as never], notices: [], library: {}, gate: { state: 'open' } },
      agents: { tools: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], items: [], notices: [], library: {}, gate: { state: 'open' } },
      mcp: { tools: [...ALL_TOOLS], items: [], notices: [], library: {}, gate: { state: 'open' } },
      pluginItems: [],
      profiles: { profiles: [], plugins: [] },
    } as unknown as HomeView);
    market.scope = { visit: state.visit, key: `${entry.source}\u0000synth-skills`, id: 'scope-0-synth-skills', tools: new Set(['codex-cli', 'opencode-cli', 'antigravity-cli']) };
    const placedUi = placement(view, entry, entry.plugins[0]!, 'scope-0-synth-skills');
    const panel = placedUi.panel as unknown as FakeNode;
    assert.ok(panel);
    const panelText = textOf(panel);
    assert.match(panelText, /Individual items only/);
    assert.match(panelText, /Claude Code and Copilot CLI/);
    const claudeInput = findById(panel, 'scope-0-synth-skills-claude-cli')!;
    assert.equal('disabled' in claudeInput.attrs, true);

    // Render plugin detail page with real offeredItems (including conflict + blocked MCP) and verify batch bar.
    const detail: PluginDetail = {
      offered: true,
      skills: [
        { name: 'alpha', description: 'Alpha', text: skillMd('alpha'), path: 'skills/alpha' },
        { name: 'beta', description: 'Beta', text: skillMd('beta'), path: 'skills/beta' },
        { name: 'mine', description: 'Mine', text: skillMd('mine'), path: 'skills/mine' },
      ],
      commands: [], agents: [], instructions: [], onlyInstructions: false,
      hooks: [{ declaredIn: 'hooks/hooks.json', event: 'PreToolUse', at: 0, launch: { shell: 'echo check' } }],
      hooksByTool: {},
      mcpServers: [{ name: 'root-mcp', runs: 'node ${CLAUDE_PLUGIN_ROOT}/server.js', transport: 'stdio', entry: '{"command":"node"}' }],
      mcpUsesPluginRoot: true, lspServers: [], bin: false,
      offeredItems: [
        { kind: 'skill', path: 'skills/alpha', key: 'alpha', name: 'alpha' },
        { kind: 'skill', path: 'skills/beta', key: 'beta', name: 'beta' },
        { kind: 'skill', path: 'skills/mine', key: 'mine', name: 'mine' },
        { kind: 'mcp', path: 'mcp/root-mcp', key: 'root-mcp', name: 'root-mcp', unreadable: 'uses ${CLAUDE_PLUGIN_ROOT}' },
      ],
    };
    market.details.set(`${entry.source}\u0000synth-skills`, { reading: false, value: detail });
    const page = pluginPage(view, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
    const compatBar = findNode(page, el => el.className.includes('plugin-compat-bar'));
    assert.ok(compatBar, 'plugin page renders on-page compatible individual items batch bar');
    assert.match(textOf(compatBar!), /Claude Code and Copilot CLI/);
    assert.ok(findById(compatBar!, 'plugin-compat-place-all'), 'multi-tool batch Put button present');
    assert.ok(findById(compatBar!, 'plugin-compat-place-claude-cli'), 'Claude Code batch Put button present');
    assert.ok(findById(compatBar!, 'plugin-compat-place-copilot-cli'), 'Copilot CLI batch Put button present');
    assert.ok(findById(compatBar!, 'plugin-compat-details-toggle'), 'secondary Details toggle behind a click');

    // Toggle Details behind a click -> reveals conflict, incompatible MCP, and non-item hooks note.
    assert.equal(findById(page, 'plugin-compat-details'), undefined, 'Details hidden before click');
    findById(compatBar!, 'plugin-compat-details-toggle')!.onclick!({ stopPropagation() {} });
    const pageWithDetails = pluginPage(view, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
    const detailsEl = findById(pageWithDetails, 'plugin-compat-details');
    assert.ok(detailsEl, 'Details opens on click');
    const detailsText = textOf(detailsEl!);
    assert.match(detailsText, /mine/);
    assert.match(detailsText, /root-mcp/);
    assert.match(detailsText, /1 hook/);
    // Leaving plugin page clears Details state.
    afterPluginPageDrawn();
    afterPluginPageDrawn();

    // Read-only / preview home keeps coverage truthful while disabling batch buttons.
    const previewView: PluginsView = { ...view, canWrite: false, reason: 'Preview only.' };
    putPageData(market.read, previewView);
    const previewPage = pluginPage(previewView, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
    const previewBtn = findById(previewPage, 'plugin-compat-place-all');
    assert.ok(previewBtn && 'disabled' in previewBtn.attrs, 'preview home disables batch Put button while showing coverage');

    // markCell keeps data-state="cannot" and adds data-alone when standalone items are active in blocked Claude Code.
    const withAloneEntry: MarketplaceView = {
      ...entry,
      switches: {
        'synth-skills': {
          ...entry.switches!['synth-skills']!,
          entry: { on: true, except: ['pi-cli'], alone: { 'claude-cli': ['skill:alpha', 'skill:beta'] } },
        },
      },
    };
    const aloneCell = markCell(view, withAloneEntry, withAloneEntry.plugins[0]!, 'claude-cli', 0, undefined) as unknown as FakeNode;
    const aloneCtrl = findNode(aloneCell, el => el.className.includes('cell-button'))!;
    assert.equal(aloneCtrl.attrs['data-state'], 'cannot', 'markCell preserves data-state="cannot" parity');
    assert.equal(aloneCtrl.attrs['data-alone'], '2', 'markCell marks active standalone item count');

    // pluginFacts shows exact individual item count and groups shared held reasons once.
    const factsEl = pluginFacts(view, { entry: withAloneEntry, plugin: withAloneEntry.plugins[0]! }) as unknown as FakeNode;
    const factsText = textOf(factsEl);
    assert.match(factsText, /Claude Code \(2 individual\)/);
    assert.equal(factsText.split('Only Codex reads this marketplace').length - 1, 1, 'pluginFacts groups identical held reason once across Claude Code and Copilot CLI');

    // problemBand groups identical held reports for Claude Code + Copilot CLI and renders inline #plugins-compat-place-result button.
    putPageData(market.read, view);
    state.page = 'plugins';
    market.lastRun = {
      home: '/tmp/home', undo: false, place: 'plugins',
      done: [
        { source: entry.source, marketName: entry.name, plugin: 'synth-skills', tool: 'claude-cli', action: 'install', report: { tool: 'claude-cli', outcome: 'held', message: entry.codexOnly!, runs: [], changed: false } },
        { source: entry.source, marketName: entry.name, plugin: 'synth-skills', tool: 'copilot-cli', action: 'install', report: { tool: 'copilot-cli', outcome: 'held', message: entry.codexOnly!, runs: [], changed: false } },
        { source: entry.source, marketName: entry.name, plugin: 'synth-skills', tool: 'opencode-cli', action: 'install-items', report: { tool: 'opencode-cli', outcome: 'installed', message: '2 skills are on in OpenCode.', runs: [], changed: true } },
      ],
    };
    const resNodes = pluginsResult() as unknown as FakeNode[];
    const probBand = resNodes.find(el => el.className.includes('plugin-problems'));
    assert.ok(probBand, 'problemBand rendered for held native tools');
    const probText = textOf(probBand!);
    assert.equal(probText.split('Only Codex reads this marketplace').length - 1, 1, 'problemBand groups shared held reason once');
    assert.match(probText, /Claude Code and Copilot CLI/);
    assert.ok(findById(probBand!, 'plugins-compat-place-result'), 'problemBand offers inline Put compatible items action');
    // Verify problemLines receives [strong.item-name, rest] parts so .problem-text keeps .item-name followed directly by .problem-rest!
    const problemTextNode = findNode(probBand!, el => el.className.includes('problem-text'))!;
    const isFakeNode = (node: unknown): node is FakeNode => !!node && typeof node === 'object' && 'className' in node;
    const itemNameIdx = problemTextNode.children.findIndex(c => isFakeNode(c) && c.className.includes('item-name'));
    const restNode = itemNameIdx >= 0 ? problemTextNode.children[itemNameIdx + 1] : undefined;
    assert.ok(isFakeNode(restNode) && restNode.className.includes('problem-rest'), 'grouped failure line preserves .item-name + .problem-rest sibling structure');
  } finally {
    resetMarket();
  }
});

test('Multi-tool batch Undo partial failure ("Undo the rest") cleans up fresh Library items completely once unlocked', { skip: lockSkip }, async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    assert.ok((placed.back ?? []).length === 3, 'two per-tool items-back ops plus one cleanup-items op');

    // Lock Claude Code skills folder read-only during first Undo so Copilot CLI unwinds while Claude Code fails.
    const claudeSkills = join(box.home, '.claude/skills');
    const firstUndo = await withLock(claudeSkills, 'dir-readonly', () =>
      box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, placed.back!, box.home));
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Copilot CLI unwound cleanly');
    assert.ok(firstUndo.done.some(step => step.tool === 'claude-cli' && step.report.outcome === 'failed'), 'Claude Code Undo failed while locked');

    // Retry "Undo the rest" with remaining ops after unlock -> removes Claude Code copies and cleans up fresh Library items!
    const rest = notUndone(placed.back!, firstUndo.done);
    assert.ok(rest.some(op => op.action === 'items-back' && op.tool === 'claude-cli'), 'Claude Code op remains for retry');
    assert.ok(rest.some(op => op.action === 'cleanup-items'), 'cleanup-items op remains for retry');
    const retryUndo = await box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, rest, box.home);
    assert.equal(retryUndo.stopped, undefined);
    assert.equal(retryUndo.done.some(step => step.report.outcome === 'failed'), false, 'retry Undo finishes cleanly');
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Claude Code copies removed on retry');
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, 'personal mine stays untouched');
    const after = await snapshotHome(box.home);
    const remainingKeys = Object.keys((after.records.skills as { items?: Record<string, unknown> } | undefined)?.items ?? {});
    for (const key of ['alpha', 'beta', 'gamma', 'long-desc']) assert.equal(remainingKeys.includes(key), false, `${key} cleaned up after Undo-the-rest retry`);
  } finally { await box.cleanup(); }
});

test('Reviewed placement refuses newly offered items before a native install or placement in either kind of tool', async () => {
  const box = await codexOnlyFixture();
  try {
    await box.markets.view();
    const reviewed = (await box.markets.detail(box.marketDir, 'synth-skills'))!.reviewRevision!;
    assert.ok(reviewed);
    await putFile(join(box.plugDir, 'skills/extra/SKILL.md'), skillMd('extra'));
    const before = await snapshotHome(box.home);
    for (const [act, tool] of [['place-items', 'claude-cli'], ['let-in', 'pi-cli'], ['let-in', 'codex-cli']] as const) {
      const res = await box.markets.turn(box.marketDir, 'synth-skills', act, tool, box.home, undefined, undefined, undefined, reviewed);
      assert.ok(res.changed && res.stopped, tool);
      assert.deepEqual(res.done, []);
    }
    assert.deepEqual(box.calls, []);
    assert.deepEqual(await snapshotHome(box.home), before);
  } finally { await box.cleanup(); }
});

test('Single Put only keeps a personal copy arriving between preflight and the write pass', async t => {
  const box = await codexOnlyFixture();
  try {
    const only = { kind: 'skill', key: 'alpha' } as const;
    await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', 'pi-cli', box.home, only);
    const kind = sourceKinds()[0]!.kind, recover = kind.recover;
    const file = join(box.home, '.copilot/skills/alpha/SKILL.md'), own = skillMd('alpha', 'Personal copy');
    let added = false;
    t.mock.method(kind, 'recover', async (...args: Parameters<typeof recover>) => {
      if (!added && args[1] === 'copilot-cli') { added = true; await putFile(file, own); }
      return recover(...args);
    });
    const put = await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', 'copilot-cli', box.home, only);
    assert.ok(added);
    assert.equal(put.done[0]?.report.outcome, 'held');
    await sourceKinds()[0]!.apply(box.host.share!(), box.tools, [], {});
    assert.equal(await readFile(file, 'utf8'), own);
  } finally { await box.cleanup(); }
});

test('Add to all from a Codex-only marketplace skips a tool’s own copy, an incompatible skill and a disabled switch', async () => {
  const box = await codexOnlyFixture();
  try {
    await putFile(join(box.home, '.copilot/settings.json'), JSON.stringify({ disabledSkills: ['mine'] }));
    await box.markets.view();
    const put = (key: string, tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli']) =>
      box.markets.turn(box.marketDir, 'synth-skills', 'let-in', undefined, box.home, { kind: 'skill', key }, undefined, tools);
    const fresh = await put('alpha', ALL_TOOLS);
    assert.deepEqual(fresh.done.filter(step => step.report.changed).map(step => step.tool), ALL_TOOLS);
    assert.deepEqual(Object.keys(((await snapshotHome(box.home)).records.skills as { items: object }).items), ['alpha']);
    assert.equal((await box.markets.undoTurn(box.marketDir, 'synth-skills', fresh.before!, fresh.back!, box.home)).stopped, undefined);
    const mine = await put('mine');
    assert.equal(mine.stopped, undefined);
    assert.deepEqual(mine.done.filter(step => step.report.changed).map(step => step.tool), ['codex-cli', 'pi-cli']);
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine);
    assert.match(mine.done.find(step => step.tool === 'copilot-cli')!.report.message, /off|disabled/i);
    const before = await snapshotHome(box.home);
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, work: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, work); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...box.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only.' }) });
    const checked = await handlers.get('plugins:turn')!(box.marketDir, 'synth-skills', 'let-in', null, box.home,
      { kind: 'skill', key: 'mine' }, null, ['codex-cli', 'pi-cli']) as { stopped?: string };
    assert.equal(checked.stopped, 'Preview only.', 'IPC accepts one skill and an explicit list');
    const checkedUndo = await handlers.get('plugins:undo-turn')!(box.marketDir, 'synth-skills', mine.before, mine.back, box.home) as { stopped?: string };
    assert.equal(checkedUndo.stopped, 'Preview only.', 'IPC accepts the mixed Undo plan');
    const long = await put('long-desc');
    assert.equal(long.stopped, undefined);
    assert.equal(long.done.find(step => step.tool === 'copilot-cli')?.report.outcome, 'held');
    assert.match(await readFile(join(box.home, '.claude/skills/long-desc/SKILL.md'), 'utf8'), /Long desc body/);
    const after = await snapshotHome(box.home);
    assert.deepEqual(Object.keys((after.records.skills as { items: object }).items).sort(), ['long-desc', 'mine']);
    assert.ok(!Object.keys(after.toolDisk).some(path => path.startsWith('.copilot/skills/')));
    assert.equal((await box.markets.undoTurn(box.marketDir, 'synth-skills', long.before!, long.back!, box.home)).stopped, undefined);
    const undone = await snapshotHome(box.home);
    assert.deepEqual(undone.records, before.records);
    assert.deepEqual(undone.toolDisk, before.toolDisk);
    assert.deepEqual(box.calls, []);
  } finally { await box.cleanup(); }
});

test('IPC validation refuses malformed place-items, remove-items and scoped Put only requests without modifying files', async () => {
  const box = await codexOnlyFixture();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, work: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, work); };
    registerMarketplaces({ handle: reg, handleNow: reg }, box.host);
    const turnIpc = handlers.get('plugins:turn')!;
    const start = await snapshotHome(box.home);
    const badCases: unknown[][] = [
      [box.marketDir, 'synth-skills', 'let-in', null, box.home, { kind: 'skill', key: 'alpha' }, null, 'all'],
      [box.marketDir, 'synth-skills', 'let-in', null, box.home, { kind: 'skill', key: 'alpha' }, null, ['pi-cli', 'pi-cli']],
      [box.marketDir, 'synth-skills', 'let-in', null, box.home, { kind: 'mcp', key: 'root-mcp' }, null, ['pi-cli']],
      [box.marketDir, 'synth-skills', 'let-in', 'codex-cli', box.home, { kind: 'skill', key: 'alpha' }, null, ['pi-cli']],
      [box.marketDir, 'synth-skills', 'let-in', null, box.home, null, null, ['pi-cli']],
      [box.marketDir, 'synth-skills', 'place-items', 'pi-cli', box.home, null, null, null],
      [box.marketDir, 'synth-skills', 'place-items', null, box.home, null, null, []],
      [box.marketDir, 'synth-skills', 'place-items', null, box.home, null, null, ['claude-cli', 'claude-cli']],
      [box.marketDir, 'synth-skills', 'place-items', null, box.home, null, null, ['claude-cli', 'pi-cli']],
      [box.marketDir, 'synth-skills', 'place-items', 'claude-cli', box.home, { kind: 'skill', key: 'alpha' }, null, null],
      [box.marketDir, 'synth-skills', 'remove-items', 'opencode-cli', box.home, null, null, null],
      [box.marketDir, 'synth-skills', 'place-items', 'claude-cli', box.home, null, null, ['copilot-cli']],
    ];
    for (const args of badCases) {
      const res = await turnIpc(...args) as { stopped?: string };
      assert.match(res.stopped ?? '', /malformed/i, `expected malformed refusal for ${JSON.stringify(args.slice(2))}`);
    }
    const only = { kind: 'skill', key: 'alpha' } as const;
    assert.ok((await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', undefined, '/stale', only, undefined, ALL_TOOLS)).stopped);
    box.host.leftOut = async () => ['pi-cli'];
    assert.ok((await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', undefined, box.home, only, undefined, ALL_TOOLS)).stopped);
    assert.deepEqual(await snapshotHome(box.home), start);
  } finally { await box.cleanup(); }
});

test('Seeded random walk across Sync to all, Only in, batch place-items, remove-items, Put only, Off and Undo preserves personal copy, blocked MCP and Copilot incompatibilities at every step', async () => {
  const box = await codexOnlyFixture();
  // Deterministic mulberry32 PRNG.
  let seed = 0x51a7b00d;
  const nextInt = (max: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296 * max) | 0;
  };
  try {
    await box.markets.view();
    let lastUndo: { before: Awaited<ReturnType<typeof box.markets.turn>>['before']; back: NonNullable<Awaited<ReturnType<typeof box.markets.turn>>['back']> } | undefined;
    for (let step = 0; step < 18; step++) {
      const choice = nextInt(7);
      let res: Awaited<ReturnType<typeof box.markets.turn>> | undefined;
      if (choice === 0) res = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home, undefined, undefined, 'all');
      else if (choice === 1) res = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home, undefined, undefined, ['pi-cli', 'codex-cli']);
      else if (choice === 2) res = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
      else if (choice === 3) res = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
      else if (choice === 4) res = await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', 'claude-cli', box.home, { kind: 'skill', key: 'alpha' });
      else if (choice === 5) res = await box.markets.turn(box.marketDir, 'synth-skills', 'off', undefined, box.home);
      else if (lastUndo?.back.length) {
        await box.markets.undoTurn(box.marketDir, 'synth-skills', lastUndo.before ?? null, lastUndo.back, box.home);
        lastUndo = undefined;
      }
      if (res?.back?.length) lastUndo = { before: res.before ?? null, back: res.back };

      // Core safety invariants MUST hold after every single transition.
      assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine, `step ${step}: personal mine untouched`);
      assert.equal(await readFile(join(box.home, '.copilot/skills/long-desc/SKILL.md'), 'utf8').catch(() => null), null, `step ${step}: Copilot-incompatible skill never written`);
      assert.equal(await readFile(join(box.home, '.claude.json'), 'utf8').catch(() => null), null, `step ${step}: blocked MCP never written to Claude Code`);
      assert.equal(await readFile(join(box.home, '.copilot/mcp-config.json'), 'utf8').catch(() => null), null, `step ${step}: blocked MCP never written to Copilot CLI`);
    }
  } finally { await box.cleanup(); }
});

test('Regression: Undo of remove-items preserves a newly created personal copy without overwriting it', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(placed.stopped, undefined);
    const removed = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(removed.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);

    // User creates a brand-new personal copy of `alpha` in Claude Code before clicking Undo on remove-items.
    const brandNewPersonalAlpha = skillMd('alpha', 'Brand new personal alpha.', 'User wrote this after removal.');
    await putFile(join(box.home, '.claude/skills/alpha/SKILL.md'), brandNewPersonalAlpha);

    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, removed.back!, box.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), brandNewPersonalAlpha, 'newly created personal copy MUST NEVER be overwritten by Undo');
    assert.ok(await readFile(join(box.home, '.claude/skills/beta/SKILL.md'), 'utf8'), 'unconflicted beta still restores on Undo');
    const step = undone.done.find(s => s.tool === 'claude-cli');
    assert.equal(step?.report.outcome, 'held', 'conflicted restoration reports held rather than silent success');
    assert.match(step?.report.message ?? '', /alpha.*own copy/i);
  } finally { await box.cleanup(); }
});

test('Regression: invalid blank/overlong MCP keys are rejected without corrupting plugins.json, and whole-eligible native tool is refused on place-items', async () => {
  const box = await codexOnlyFixture();
  try {
    // Inject a blank MCP key `" "` and an overlong MCP key into the synthetic plugin alongside the blocked root-mcp.
    await putFile(join(box.plugDir, '.mcp.json'), JSON.stringify({
      mcpServers: {
        ' ': { command: 'node', args: ['blank.js'] },
        ['k'.repeat(305)]: { command: 'node', args: ['long.js'] },
        'root-mcp': { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.js'] },
      },
    }, null, 2));
    await box.markets.view();

    // Whole-eligible native tool (`codex-cli`) MUST be refused by place-items without creating or mutating entry.except.
    const badWhole = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['codex-cli']);
    assert.equal(badWhole.done.find(s => s.tool === 'codex-cli')?.report.outcome, 'held');
    assert.equal((await readPluginRecord(box.home)).record?.plugins.find(p => p.plugin === 'synth-skills'), undefined, 'refused whole-eligible place-items writes no entry');

    // Valid blocked native tools place eligible skills while skipping invalid MCP keys; plugins.json stays valid & readable!
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(placed.stopped, undefined);
    const readRec = await readPluginRecord(box.home);
    assert.equal(readRec.problem, undefined, 'plugins.json remains completely valid after invalid MCP keys');
    const aloneList = readRec.record?.plugins.find(p => p.plugin === 'synth-skills')?.alone?.['claude-cli'] ?? [];
    assert.equal(aloneList.some(id => id.startsWith('mcp:')), false, 'no invalid MCP key entered alone');
  } finally { await box.cleanup(); }
});

test('Regression: failed remove-items reverts Library flags so unlocking never finishes an un-undone removal', { skip: lockSkip }, async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);

    // Lock Copilot CLI skills folder read-only during batch remove-items across both tools.
    const copilotSkills = join(box.home, '.copilot/skills');
    const removed = await withLock(copilotSkills, 'dir-readonly', () =>
      box.markets.turn(box.marketDir, 'synth-skills', 'remove-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']));
    assert.equal(removed.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'uninstalled');
    assert.equal(removed.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'failed');
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), 'locked Copilot CLI copy still on disk');

    // Undo the succeeded Claude Code removal, then run a fresh view / sync after unlock -> Copilot CLI copy MUST remain untouched!
    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, removed.back!, box.home);
    assert.equal(undone.stopped, undefined);
    const skillsRec = ((await snapshotHome(box.home)).records.skills as { items: Record<string, { on: boolean; except: HarnessId[] }> }).items;
    assert.equal(skillsRec['alpha']?.on, true, 'alpha stays On in Library');
    assert.equal(skillsRec['alpha']?.except.includes('copilot-cli'), false, 'failed Copilot CLI removal did not leave copilot-cli in alpha.except');
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), 'Copilot CLI copy remains intact after unlock and Undo');
  } finally { await box.cleanup(); }
});

test('Regression: partial Undo retry locking Copilot CLI first (reverse tool order) still cleans up fresh Library items', { skip: lockSkip }, async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);

    // Lock Copilot CLI (the FIRST op in reverse Undo order!) so it fails and stops before Claude Code runs,
    // mutating alpha.except by appending copilot-cli (different array order from initial/intermediate state).
    const copilotSkills = join(box.home, '.copilot/skills');
    const firstUndo = await withLock(copilotSkills, 'dir-readonly', () =>
      box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, placed.back!, box.home));
    assert.ok(firstUndo.done.some(step => step.tool === 'copilot-cli' && step.report.outcome === 'failed'), 'Copilot CLI fails while locked');
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'subsequent Claude Code op waited for Undo the rest');

    // Retry "Undo the rest" after unlock -> removes BOTH Copilot CLI and Claude Code copies AND cleans up fresh Library rows despite reordered except!
    const rest = notUndone(placed.back!, firstUndo.done);
    assert.equal(rest.length, 3, 'both items-back ops and cleanup-items remain for Undo the rest');
    const retryUndo = await box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, rest, box.home);
    assert.equal(retryUndo.stopped, undefined);
    assert.equal(retryUndo.done.some(step => step.report.outcome === 'failed'), false);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Copilot CLI unwound on retry');
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null, 'Claude Code unwound on retry');
    const remainingKeys = Object.keys(((await snapshotHome(box.home)).records.skills as { items?: Record<string, unknown> } | undefined)?.items ?? {});
    for (const key of ['alpha', 'beta', 'gamma', 'long-desc']) {
      assert.equal(remainingKeys.includes(key), false, `${key} cleaned up regardless of tool lock order`);
    }
  } finally { await box.cleanup(); }
});

test('Regression: first-time place-items on unrecorded plugin followed by master switch On installs Codex and puts items in Pi, OpenCode and Antigravity', async () => {
  const box = await codexOnlyFixture();
  try {
    await box.markets.view();
    // Place individual items FIRST before ever turning the whole plugin On.
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    const afterPlace = (await readPluginRecord(box.home)).record?.plugins.find(p => p.plugin === 'synth-skills');
    assert.equal(afterPlace?.on, false);
    assert.deepEqual(afterPlace?.except, [], 'first-time place-items does not populate entry.except with all harnesses');

    // Now click the master switch On (`what = 'on'`, no scope) -> Codex installs whole AND Pi/OpenCode/Antigravity are all let in!
    // (OpenCode reads .claude/skills directly when Claude Code already holds alpha, so check its Library except is cleared while Pi & Antigravity write to disk.)
    const turnedOn = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home);
    assert.equal(turnedOn.stopped, undefined);
    assert.equal(turnedOn.done.find(s => s.tool === 'codex-cli')?.report.outcome, 'installed');
    assert.ok(await readFile(join(box.home, '.pi/agent/skills/alpha/SKILL.md'), 'utf8'), 'Pi receives alpha on subsequent master On');
    assert.ok(await readFile(join(box.home, '.gemini/config/skills/alpha/SKILL.md'), 'utf8'), 'Antigravity receives alpha on subsequent master On');
    const alphaRec = ((await snapshotHome(box.home)).records.skills as { items: Record<string, { on: boolean; except: HarnessId[] }> }).items['alpha']!;
    assert.equal(alphaRec.on, true);
    assert.equal(alphaRec.except.includes('opencode-cli'), false, 'OpenCode is let back into alpha on subsequent master On');
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'Claude Code standalone alpha stays placed');
  } finally { await box.cleanup(); }
});

test('Regression: subset place-items Undo reports items taken out (not back in), hooks-only is unavailable, problemCompatAction ignores place/remove errors, and repeated no-op preserves Undo', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    // 1. Place only `alpha` first, then run batch place-items for the remaining skills, then Undo -> wording MUST say taken out!
    const single = await box.markets.turn(box.marketDir, 'synth-skills', 'let-in', 'claude-cli', box.home, { kind: 'skill', key: 'alpha' });
    assert.equal(single.stopped, undefined);
    const subsetBatch = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(subsetBatch.stopped, undefined);
    const subsetUndo = await box.markets.undoTurn(box.marketDir, 'synth-skills', subsetBatch.before ?? null, subsetBatch.back!, box.home);
    assert.equal(subsetUndo.stopped, undefined);
    assert.equal(subsetUndo.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'uninstalled', 'subset place-items Undo reports uninstalled');
    const lines = resultLines(subsetUndo.done, true);
    assert.match(lines[0]?.text ?? '', /out of Claude Code again/i, 'subset place-items Undo copy says items are out again (not back in)');
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'previously placed alpha stays in Claude Code');
    assert.equal(await readFile(join(box.home, '.claude/skills/beta/SKILL.md'), 'utf8').catch(() => null), null, 'batch-added beta removed on Undo');

    // 2. Other-source conflict label in batchSkipNote is NOT mislabeled as "(your copy kept)".
    const otherMarket = join(box.base, 'other-market');
    await putFile(join(otherMarket, '.agents/plugins/marketplace.json'), JSON.stringify({
      name: 'other-market',
      plugins: [{ name: 'other-plug', description: 'Other plugin', version: '1.0.0', source: { source: 'local', path: './plugins/other-plug' } }],
    }, null, 2));
    await putFile(join(otherMarket, 'plugins/other-plug/.codex-plugin/plugin.json'), JSON.stringify({ name: 'other-plug', version: '1.0.0' }, null, 2));
    await putFile(join(otherMarket, 'plugins/other-plug/skills/beta/SKILL.md'), skillMd('beta', 'Other plugin beta.', 'Other beta body.'));
    await putFile(join(box.dataDir, 'marketplaces.json'), JSON.stringify([box.marketDir, otherMarket]));
    await box.markets.view();
    // Place `beta` from `other-plug` in Claude Code first so `other-plug` owns `beta` in Library!
    const otherPlaced = await box.markets.turn(otherMarket, 'other-plug', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(otherPlaced.stopped, undefined);
    const synthSecond = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    const skipNote = (synthSecond.done.find(s => s.tool === 'claude-cli')?.report.notes ?? []).join(' ');
    assert.match(skipNote, /beta \(owned by another source\)/i, 'other-source conflict labeled accurately');
    assert.match(skipNote, /mine \(your copy kept\)/i, 'personal copy conflict labeled accurately');

    // 3. hooksOnly plugin is classified unavailable (NOT individual-only), and problemCompatAction ignores place-items/remove-items errors.
    resetMarket();
    setRenderer(() => {});
    const hooksEntry: MarketplaceView = {
      source: '/m/hooks', name: 'hooks-market', kind: 'folder', origins: ['central-knot'], sourceLabel: 'hooks-market',
      codexOnly: 'Only Codex reads this marketplace.',
      plugins: [{
        name: 'only-hooks', description: 'Hooks only.', folder: '/m/hooks/plugins/only-hooks', version: '1.0.0',
        components: { skills: 0, commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: true, hooksOnly: true, hooksIn: ['codex-cli'], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'only-hooks': {} },
      switches: { 'only-hooks': { entry: { on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Only Codex reads this marketplace.' } } } },
    };
    const hooksView: PluginsView = { home: '/tmp/home', tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true }, canWrite: true, marketplaces: [hooksEntry] };
    assert.equal(pluginstatus.pluginCoverage(hooksView, hooksEntry, hooksEntry.plugins[0]!, false).find(c => c.tool === 'claude-cli')?.mode, 'unavailable', 'hooksOnly plugin is unavailable, not individual-only');

    putPageData(market.read, hooksView);
    state.page = 'plugins';
    market.lastRun = {
      home: '/tmp/home', undo: false, place: 'plugins',
      done: [{ source: hooksEntry.source, marketName: hooksEntry.name, plugin: 'only-hooks', tool: 'claude-cli', action: 'remove-items', report: { tool: 'claude-cli', outcome: 'failed', message: 'Permission denied.', runs: [], changed: false } }],
    };
    const removeFailNodes = pluginsResult() as unknown as FakeNode[];
    const removeProb = removeFailNodes.find(el => el.className.includes('plugin-problems'));
    assert.equal(removeProb ? findById(removeProb, 'plugins-compat-place-result') : undefined, undefined, 'problemCompatAction does not offer Put compatible items for remove-items failure');

    // 4. Repeated no-op place-items through turnPlugin preserves previous reversible batch Undo.
    resetMarket();
    const synthEntry: MarketplaceView = {
      ...hooksEntry, name: 'synth-codex-market',
      plugins: [{ ...hooksEntry.plugins[0]!, name: 'synth-skills', components: { ...hooksEntry.plugins[0]!.components!, skills: 2, hooksOnly: undefined } }],
      states: { 'synth-skills': {} },
      switches: { 'synth-skills': { entry: { on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Only Codex reads this marketplace.' } } } },
    };
    const synthView: PluginsView = {
      home: '/tmp/home', tools: ['claude-cli', 'copilot-cli'], clis: { 'claude-cli': true, 'copilot-cli': true }, canWrite: true,
      marketplaces: [synthEntry],
    };
    putPageData(market.read, synthView);
    setHome({
      home: '/tmp/home', readId: 1, mode: 'custom',
      sync: { managed: ['claude-cli', 'copilot-cli'], present: ['claude-cli', 'copilot-cli'], access: { allowed: true }, gate: { state: 'open' }, caughtUp: [] },
      snapshots: [], skills: { tools: ['claude-cli', 'copilot-cli'], items: [], notices: [], library: {}, gate: { state: 'open' } },
      agents: { tools: ['claude-cli', 'copilot-cli'], items: [], notices: [], library: {}, gate: { state: 'open' } },
      mcp: { tools: ['claude-cli', 'copilot-cli'], items: [], notices: [], library: {}, gate: { state: 'open' } },
      pluginItems: [], profiles: { profiles: [], plugins: [] },
    } as unknown as HomeView);
    let callNum = 0;
    api.turnPlugin = async () => {
      callNum++;
      return callNum === 1
        ? { before: null, back: [{ source: '/m/hooks', marketName: 'synth-codex-market', plugin: 'synth-skills', tool: 'claude-cli', action: 'items-back', items: [], tools: ['claude-cli'], alone: true, writeIn: 'claude-cli' }], done: [{ source: '/m/hooks', marketName: 'synth-codex-market', plugin: 'synth-skills', tool: 'claude-cli', action: 'place-items', report: { tool: 'claude-cli', outcome: 'installed', message: '2 skills are on in Claude Code.', runs: [], changed: true } }], view: synthView }
        : { done: [{ source: '/m/hooks', marketName: 'synth-codex-market', plugin: 'synth-skills', tool: 'claude-cli', action: 'place-items', report: { tool: 'claude-cli', outcome: 'installed', message: '2 skills are already in Claude Code.', runs: [], changed: false } }], back: [], view: synthView };
    };
    api.refresh = async () => {};
    turnPlugin(synthEntry, 'synth-skills', 'place-items', undefined, undefined, undefined, ['claude-cli']);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(canUndo(), true, 'first batch placement enables Undo');
    turnPlugin(synthEntry, 'synth-skills', 'place-items', undefined, undefined, undefined, ['claude-cli']);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(canUndo(), true, 'repeated unchanged no-op place-items preserves previous reversible Undo');
  } finally {
    delete api.turnPlugin;
    delete api.refresh;
    resetMarket();
    await box.cleanup();
  }
});

test('R2 Regression: multi-tool remove-items Undo never overwrites a new personal copy in Copilot CLI — even after a subsequent ordinary full sync pass', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    // 1. Place standalone items in BOTH Claude Code and Copilot CLI while plugin is Off, then batch-remove BOTH.
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    const removed = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(removed.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);

    // 2. Before Undo, user creates a brand-new personal copy of `alpha` in Copilot CLI (first op in reverse Undo order!).
    const newPersonalCopilotAlpha = skillMd('alpha', 'User new personal alpha in Copilot.', 'Personal Copilot alpha body.');
    await putFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), newPersonalCopilotAlpha);

    // 3. Undo runs [op_copilot, op_claude]: op_copilot skips alpha (personal copy kept), op_claude restores Claude Code ONLY without clearing copilot-cli from alpha.except!
    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, removed.back!, box.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), newPersonalCopilotAlpha, 'Copilot personal alpha untouched during multi-tool Undo');
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'Claude Code alpha restored during multi-tool Undo');
    const alphaAfterUndo = ((await snapshotHome(box.home)).records.skills as { items: Record<string, { on: boolean; except: HarnessId[] }> }).items['alpha']!;
    assert.equal(alphaAfterUndo.except.includes('copilot-cli'), true, 'copilot-cli stays in alpha.except after op_claude runs');

    // 4. Run a FULL ordinary skills sync pass right after Undo -> Copilot CLI's new personal alpha MUST STILL remain byte-for-byte untouched!
    const ordinarySync = await sourceKinds()[0]!.apply(box.host.share!(), box.tools, [], {});
    assert.equal(ordinarySync.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), newPersonalCopilotAlpha, 'subsequent ordinary full sync NEVER overwrites Copilot personal alpha');
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'Claude Code restored alpha survives ordinary sync');
  } finally { await box.cleanup(); }
});

test('R2 Regression: in-pass write-time keepOwn guard refuses overwriting a late-arriving personal copy inside the locked pass and leaves ordinary sync safe', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    // Place in Claude Code first so `alpha` exists in Library linked to synth-skills, excluded from Copilot CLI.
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(placed.stopped, undefined);
    const entry = (await readPluginRecord(box.home)).record!.plugins.find(p => p.plugin === 'synth-skills')!;

    // Simulate a late personal copy appearing in Copilot CLI right before a locked click pass runs with keepOwn: true.
    const latePersonalAlpha = skillMd('alpha', 'Late race personal alpha.', 'Created right before click pass.');
    await putFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), latePersonalAlpha);

    const skillKind = sourceKinds()[0]!;
    const racePass = await skillKind.apply(
      { ...box.host.share!(), extraPlugin: { ...entry, alone: { ...entry.alone, 'copilot-cli': ['skill:alpha'] } } },
      box.tools,
      [{ key: 'alpha', on: true, except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], forPlugin: entry.id, putOnly: true, writeIn: 'copilot-cli', keepOwn: true }],
      { only: new Set(['alpha']), writeIn: 'copilot-cli' },
    );
    assert.equal(racePass.results.some(r => r.harness === 'copilot-cli' && r.outcome === 'held' && /own copy/i.test(r.message)), true, 'locked pass reports held on late personal copy');
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), latePersonalAlpha, 'late personal copy NEVER overwritten by keepOwn click');

    // Follow-up ordinary full sync MUST ALSO keep the late personal copy untouched!
    await skillKind.apply(box.host.share!(), box.tools, [], {});
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), latePersonalAlpha, 'ordinary sync after keepOwn refusal still preserves personal copy');
  } finally { await box.cleanup(); }
});

test('R2 Regression: Undo of remove-items on locked/unwritable destination reports failed (not installed/held), reverts intent, and retries cleanly via Undo the rest', { skip: lockSkip }, async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    await box.markets.view();
    await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    const removed = await box.markets.turn(box.marketDir, 'synth-skills', 'remove-items', undefined, box.home, undefined, undefined, ['claude-cli']);
    assert.equal(removed.stopped, undefined);

    // Lock Claude Code's skills folder read-only during Undo of remove-items.
    const claudeSkills = join(box.home, '.claude/skills');
    const firstUndo = await withLock(claudeSkills, 'dir-readonly', () =>
      box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, removed.back!, box.home));
    assert.equal(firstUndo.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'failed', 'locked Undo restoration reports failed rather than installed or held');
    const rest = notUndone(removed.back!, firstUndo.done);
    assert.equal(rest.length, 1, 'failed restoration stays pending for Undo the rest');
    const alphaMid = ((await snapshotHome(box.home)).records.skills as { items: Record<string, { on: boolean; except: HarnessId[] }> }).items['alpha']!;
    assert.equal(alphaMid.on === false || alphaMid.except.includes('claude-cli'), true, 'failed restoration reverted Library intent so unlocking alone does not sneak copies back');

    // Retry "Undo the rest" after unlock -> restores cleanly!
    const retry = await box.markets.undoTurn(box.marketDir, 'synth-skills', removed.before ?? null, rest, box.home);
    assert.equal(retry.stopped, undefined);
    assert.equal(retry.done.find(s => s.tool === 'claude-cli')?.report.outcome, 'installed');
    assert.equal(notUndone(rest, retry.done).length, 0);
    assert.ok(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), 'retry Undo restores alpha on disk');
  } finally { await box.cleanup(); }
});

test('R2 Regression: Sync to all -> Off -> place-items -> master switch On restores Pi, OpenCode and Antigravity', async () => {
  const box = await codexOnlyFixture();
  try {
    // 1. Sync to all puts items in Pi, OpenCode and Antigravity and whole in Codex.
    const synced = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home, undefined, undefined, 'all');
    assert.equal(synced.stopped, undefined);
    assert.ok(await readFile(join(box.home, '.pi/agent/skills/alpha/SKILL.md'), 'utf8'));
    assert.ok(await readFile(join(box.home, '.config/opencode/skills/alpha/SKILL.md'), 'utf8'));
    assert.ok(await readFile(join(box.home, '.gemini/config/skills/alpha/SKILL.md'), 'utf8'));

    // 2. Turn master switch Off -> Pi, OpenCode and Antigravity copies are removed (items become on: false, except: []).
    const off = await box.markets.turn(box.marketDir, 'synth-skills', 'off', undefined, box.home);
    assert.equal(off.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.pi/agent/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.config/opencode/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.gemini/config/skills/alpha/SKILL.md'), 'utf8').catch(() => null), null);

    // 3. While plugin is Off, batch-place compatible items in Copilot CLI (`alone`, touching existing Off linked items!).
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['copilot-cli']);
    assert.equal(placed.stopped, undefined);
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'));

    // 4. Turn master switch back On -> Codex turns back on AND Pi, OpenCode, AND Antigravity ALL get alpha back!
    const backOn = await box.markets.turn(box.marketDir, 'synth-skills', 'on', undefined, box.home);
    assert.equal(backOn.stopped, undefined);
    assert.equal(backOn.done.find(s => s.tool === 'codex-cli')?.report.outcome, 'plugin-on');
    assert.ok(await readFile(join(box.home, '.pi/agent/skills/alpha/SKILL.md'), 'utf8'), 'Pi gets alpha back on master On');
    assert.ok(await readFile(join(box.home, '.config/opencode/skills/alpha/SKILL.md'), 'utf8'), 'OpenCode gets alpha back on master On');
    assert.ok(await readFile(join(box.home, '.gemini/config/skills/alpha/SKILL.md'), 'utf8'), 'Antigravity gets alpha back on master On');
    assert.ok(await readFile(join(box.home, '.copilot/skills/alpha/SKILL.md'), 'utf8'), 'Copilot CLI keeps its standalone alpha');
  } finally { await box.cleanup(); }
});

test('R2 Regression: preconfigured tool-disabled skill is not reported as on; commands-only / already-placed conflict plugins omit false Put buttons; Sync to all allows plugin-on', async () => {
  const box = await codexOnlyFixture(['claude-cli', 'copilot-cli']);
  try {
    // Preconfigure Copilot CLI's disabledSkills with `alpha` BEFORE .copilot/skills/alpha exists!
    await putFile(join(box.home, '.copilot/settings.json'), JSON.stringify({ disabledSkills: ['alpha'] }, null, 2));
    await box.markets.view();

    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['copilot-cli']);
    assert.equal(placed.stopped, undefined);
    const copilotRep = placed.done.find(s => s.tool === 'copilot-cli')?.report;
    // Copilot CLI has beta, gamma, mine active (3 skills on) and alpha placed-but-kept-off-by-Copilot-settings (NOT 4 on!).
    assert.match(copilotRep?.message ?? '', /^3 skills are on in Copilot CLI/i, 'tool-disabled alpha is NOT counted as on');
    assert.match(`${copilotRep?.message} ${(copilotRep?.notes ?? []).join(' ')}`, /alpha.*kept off by Copilot CLI’s own settings/i, 'disabled alpha reported honestly');
    // View's activeAloneLines excludes tool-disabled alpha!
    const viewAfter = await box.markets.view();
    const marketView = viewAfter.marketplaces.find(m => m.name === 'synth-codex-market')!;
    const activeCopilot = pluginstatus.activeAloneLines(marketView, 'synth-skills', 'copilot-cli');
    assert.equal(activeCopilot.some(l => l.key === 'alpha'), false, 'activeAloneLines excludes tool-disabled alpha');
    assert.equal(activeCopilot.length, 3, 'activeAloneLines counts only the 3 active skills');

    // UI parity checks: commands-only plugin is unavailable (not individual-only), and Only in omits Put button when only conflicts remain + enables Sync to all for plugin-on!
    resetMarket();
    setRenderer(() => {});
    const cmdEntry: MarketplaceView = {
      source: '/m/cmd', name: 'cmd-market', kind: 'folder', origins: ['central-knot'], sourceLabel: 'cmd-market',
      codexOnly: 'Only Codex reads this marketplace.',
      plugins: [{
        name: 'cmd-only', description: 'Commands only.', folder: '/m/cmd/plugins/cmd-only', version: '1.0.0',
        components: { skills: 0, commands: 2, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] },
      }],
      states: { 'cmd-only': {} },
      switches: { 'cmd-only': { entry: { on: false, except: [] }, tools: { 'claude-cli': { wanted: false, has: 'none', takes: false, held: 'Only Codex reads this marketplace.' }, 'codex-cli': { wanted: true, has: 'whole', takes: true, act: 'plugin-on' } } } },
    };
    const cmdView: PluginsView = { home: '/tmp/home', tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true }, canWrite: true, marketplaces: [cmdEntry] };
    assert.equal(pluginstatus.pluginCoverage(cmdView, cmdEntry, cmdEntry.plugins[0]!, false).find(c => c.tool === 'claude-cli')?.mode, 'unavailable', 'commands-only plugin is unavailable, not individual-only');
    // Only in panel enables Sync to all when Codex needs `plugin-on`!
    const cmdOnEntry: MarketplaceView = { ...cmdEntry, switches: { 'cmd-only': { ...cmdEntry.switches!['cmd-only']!, entry: { on: true, except: [] } } } };
    const cmdOnView: PluginsView = { ...cmdView, marketplaces: [cmdOnEntry] };
    putPageData(market.read, cmdOnView);
    market.scope = { visit: state.visit, key: `${cmdOnEntry.source}\u0000cmd-only`, id: 'scope-0-cmd-only', tools: new Set(['codex-cli']) };
    const panel = placement(cmdOnView, cmdOnEntry, cmdOnEntry.plugins[0]!, 'scope-0-cmd-only').panel as unknown as FakeNode;
    const syncBtn = findById(panel, 'scope-0-cmd-only-all')!;
    assert.equal('disabled' in syncBtn.attrs, false, 'Sync to all stays enabled when Codex copy needs plugin-on');
  } finally {
    resetMarket();
    await box.cleanup();
  }
});

test('Multi-kind Codex-only plugin places skills with supporting files, agents and portable MCP on disk without native install, and Undoes cleanly', async () => {
  const box = await codexOnlyFixture();
  try {
    // Enrich Codex-only plugin with a nested skill file, agent, Codex runtime.json (portable stdio + SSE + blocked host MCP),
    // and contradictory fallback .mcp.json holding bare node that must never leak.
    const checklist = 'Step 1: verify exact placed bytes.\nStep 2: confirm Undo removes supporting files.\n';
    await putFile(join(box.plugDir, 'skills/alpha/references/checklist.txt'), checklist);
    const agentSrc = '---\nname: Code Reviewer\ndescription: Reviews pull requests carefully.\nmodel: sonnet\n---\n\nInspect every diff for correctness.\n';
    await putFile(join(box.plugDir, 'agents/reviewer.md'), agentSrc);
    await putFile(join(box.plugDir, '.codex-plugin/plugin.json'), JSON.stringify({
      name: 'synth-skills', version: '1.2.0', mcpServers: './runtime.json',
    }, null, 2));
    await putFile(join(box.plugDir, 'runtime.json'), JSON.stringify({
      mcpServers: {
        portable_stdio: {
          command: 'node',
          args: ['/opt/synthetic/mcp-tool.mjs', '--stdio'],
          env: { MODE: 'placed', API_KEY: 'literal-value-kept' },
        },
        sse_feed: {
          type: 'sse',
          url: 'https://sse.example.test/events',
          headers: { Authorization: 'Bearer literal-token' },
        },
        host_only: {
          command: '/Applications/Example Host.app/Contents/Resources/node_repl',
          args: ['--stdio'],
          env: { RUNTIME_DIR: '${PLUGIN_ROOT}/runtime' },
        },
      },
    }, null, 2));
    await putFile(join(box.plugDir, '.mcp.json'), JSON.stringify({
      mcpServers: { stale_bare: { command: 'node', args: [] } },
    }, null, 2));

    // Pre-existing tool settings and unrelated MCP entries that placement & Undo must preserve.
    await putFile(join(box.home, '.claude.json'), JSON.stringify({
      theme: 'dark',
      mcpServers: { my_own: { type: 'stdio', command: 'my-own-mcp' } },
    }, null, 2));
    await putFile(join(box.home, '.copilot/mcp-config.json'), JSON.stringify({
      mcpServers: { copilot_own: { type: 'local', command: 'copilot-own-mcp', tools: ['*'] } },
    }, null, 2));

    const detail = await box.markets.detail(box.marketDir, 'synth-skills');
    const offered = (detail?.offeredItems ?? []).map(p => `${p.kind}:${p.key}`);
    for (const expected of ['skill:alpha', 'agent:reviewer', 'mcp:portable_stdio', 'mcp:sse_feed']) {
      assert.ok(offered.includes(expected), `offeredItems includes ${expected}`);
    }
    assert.equal(offered.includes('mcp:stale_bare'), false, 'fallback .mcp.json bare node never leaks into offeredItems');

    await box.markets.view();
    const beforeSnap = await snapshotHome(box.home);

    // 1. Place compatible items into whole-blocked native tools (Claude Code & Copilot CLI).
    const placed = await box.markets.turn(box.marketDir, 'synth-skills', 'place-items', undefined, box.home, undefined, undefined, ['claude-cli', 'copilot-cli']);
    assert.equal(placed.stopped, undefined);
    assert.deepEqual(box.calls, [], 'place-items never triggers native plugin install/uninstall');
    assert.equal(await readFile(join(box.home, '.claude/plugins/installed_plugins.json'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.copilot/installed-plugins'), 'utf8').catch(() => null), null);

    // Claude Code: supporting skill file, verbatim agent, portable stdio + SSE MCP, personal entries preserved, blocked/fallback/hooks absent.
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/references/checklist.txt'), 'utf8'), checklist);
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine);
    assert.equal(await readFile(join(box.home, '.claude/agents/reviewer.md'), 'utf8'), agentSrc);
    const claudeCfg = JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')) as { theme?: string; mcpServers: Record<string, unknown> };
    assert.equal(claudeCfg.theme, 'dark');
    assert.deepEqual(claudeCfg.mcpServers.my_own, { type: 'stdio', command: 'my-own-mcp' });
    assert.deepEqual(claudeCfg.mcpServers.portable_stdio, {
      type: 'stdio', command: 'node', args: ['/opt/synthetic/mcp-tool.mjs', '--stdio'],
      env: { MODE: 'placed', API_KEY: 'literal-value-kept' },
    });
    assert.deepEqual(claudeCfg.mcpServers.sse_feed, {
      type: 'sse', url: 'https://sse.example.test/events', headers: { Authorization: 'Bearer literal-token' },
    });
    assert.equal('host_only' in claudeCfg.mcpServers, false);
    assert.equal('stale_bare' in claudeCfg.mcpServers, false);
    assert.equal(await readFile(join(box.home, '.claude/hooks/hooks.json'), 'utf8').catch(() => null), null);

    // Copilot CLI: supporting skill file, translated .agent.md, translated local + SSE MCP, Copilot-incompatible skill skipped.
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/references/checklist.txt'), 'utf8'), checklist);
    assert.equal(await readFile(join(box.home, '.copilot/skills/long-desc/SKILL.md'), 'utf8').catch(() => null), null);
    const copilotAgent = await readFile(join(box.home, '.copilot/agents/reviewer.agent.md'), 'utf8');
    assert.match(copilotAgent, /description: Reviews pull requests carefully\./);
    assert.match(copilotAgent, /Inspect every diff for correctness\./);
    const copilotCfg = JSON.parse(await readFile(join(box.home, '.copilot/mcp-config.json'), 'utf8')) as { mcpServers: Record<string, unknown> };
    assert.deepEqual(copilotCfg.mcpServers.copilot_own, { type: 'local', command: 'copilot-own-mcp', tools: ['*'] });
    assert.deepEqual(copilotCfg.mcpServers.portable_stdio, {
      type: 'local', command: 'node', args: ['/opt/synthetic/mcp-tool.mjs', '--stdio'],
      env: { MODE: 'placed', API_KEY: 'literal-value-kept' }, tools: ['*'],
    });
    assert.deepEqual(copilotCfg.mcpServers.sse_feed, {
      type: 'sse', url: 'https://sse.example.test/events', headers: { Authorization: 'Bearer literal-token' }, tools: ['*'],
    });
    assert.equal('host_only' in copilotCfg.mcpServers, false);
    assert.equal('stale_bare' in copilotCfg.mcpServers, false);

    // Whole-plugin states stay not-installed in blocked native tools.
    const viewAfter = await box.markets.view();
    const entryAfter = viewAfter.marketplaces.find(m => m.name === 'synth-codex-market')!;
    assert.equal(entryAfter.states['synth-skills']?.['claude-cli']?.state, 'not-installed');
    assert.equal(entryAfter.states['synth-skills']?.['copilot-cli']?.state, 'not-installed');

    // 2. Undo removes placed skills/supporting files, agents and MCP entries while preserving personal settings and cleaning records.
    const undone = await box.markets.undoTurn(box.marketDir, 'synth-skills', placed.before ?? null, placed.back!, box.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/references/checklist.txt'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.copilot/skills/alpha/references/checklist.txt'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.claude/agents/reviewer.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.copilot/agents/reviewer.agent.md'), 'utf8').catch(() => null), null);
    assert.equal(await readFile(join(box.home, '.claude/skills/mine/SKILL.md'), 'utf8'), box.personalMine);
    assert.deepEqual(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')), {
      theme: 'dark', mcpServers: { my_own: { type: 'stdio', command: 'my-own-mcp' } },
    });
    assert.deepEqual(JSON.parse(await readFile(join(box.home, '.copilot/mcp-config.json'), 'utf8')), {
      mcpServers: { copilot_own: { type: 'local', command: 'copilot-own-mcp', tools: ['*'] } },
    });

    const afterUndoSnap = await snapshotHome(box.home);
    assert.deepEqual(afterUndoSnap.records.plugins, beforeSnap.records.plugins);
    const itemsIn = (rec: unknown) => Object.keys((rec as { items?: Record<string, unknown> } | undefined)?.items ?? {});
    for (const k of ['alpha', 'beta', 'gamma', 'long-desc']) assert.equal(itemsIn(afterUndoSnap.records.skills).includes(k), false);
    assert.equal(itemsIn(afterUndoSnap.records.agents).includes('reviewer'), false);
    assert.equal(itemsIn(afterUndoSnap.records.mcp).includes('portable_stdio'), false);
    assert.equal(itemsIn(afterUndoSnap.records.mcp).includes('sse_feed'), false);
  } finally {
    await box.cleanup();
  }
});
