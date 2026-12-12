import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { realpathSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createMarketplaces, registerMarketplaces, type MarketplaceEngine, type MarketplaceHost } from '../src/marketplaces.ts';
import { notUndone, resultLines, resultSentence, undoTitle, type PluginOp } from '../src/pluginplan.ts';
import * as engine from '../src/plugins.ts';
import { reviewOf, FROM_DIRECTORY, WAITS_TO_MOVE, boxOf, foundIn, installsIn, recordUnread, toolMark } from '../src/pluginstatus.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { entryOf, readPluginRecord, savePluginRecord } from '../src/pluginrecord.ts';
import { readHistory } from '../src/history.ts';
import { homePass } from '../src/homepass.ts';
import { agentKind, applyAgents } from '../src/agents.ts';
import { applyServers, serverKind } from '../src/servers.ts';
import { readProfiles } from '../src/profiles.ts';
import { pluginLive, pluginPlan, wholeTurns, type PluginHome } from '../src/profileplan.ts';
import { lockSkip, withLock } from './fslock.ts';
import { slashPath } from './wincompat.ts';
import { componentsFrom, outcomes } from '../src/pluginoutcomes.ts';
import { applySkills, restoreSkill, skillKind, skillPluginFile } from '../src/skills.ts';
import type { ShareContext } from '../src/share.ts';
import type { ActionReport, DesktopApp, HarnessId, PluginTurn, PluginTurnResult } from '../src/types.ts';

const put = async (path: string, text: string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, text); };
const marketplace = (root: string, name: string, plugins: string[]) => Promise.all([
  put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name, plugins: plugins.map(plugin => ({ name: plugin, source: `./plugins/${plugin}` })) })),
  ...plugins.map(plugin => put(join(root, `plugins/${plugin}/skills/${plugin}/SKILL.md`), `---\nname: ${plugin}\ndescription: ${plugin}\n---\n`)),
]);

async function setup(options: { allowed?: boolean; throwFor?: HarnessId; codex?: boolean; app?: DesktopApp; pi?: boolean; /** The managed tools the home is read with, where not the three that take plugins (and Pi). Changed in place, it is the next read's. */ tools?: HarnessId[]; /** Engine calls in place of the stand-ins below. */ engine?: Partial<MarketplaceEngine>; /** Not this computer's own home. */ folderHome?: boolean; /** What adding the marketplace to a tool's own list comes to, where not `added`. */ listing?: Partial<Record<HarnessId, Awaited<ReturnType<typeof engine.addMarketplace>>>>; /** Tools whose Manage switch is off here (MarketplaceHost leftOut). */ leftOut?: HarnessId[]; /** A bundled build: the marketplace it carries is in this folder under the base, and these plugins are not packed. */ bundled?: { folder: string; unpackaged?: string[]; kept?: string[] } } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-markets-')));
  const home = join(base, 'home');
  await mkdir(home, { recursive: true });
  const calls: string[] = [];
  /** What the host was told worked (MarketplaceHost.changed). */
  const told: string[] = [];
  const ran: (string | undefined)[] = [];
  const host: MarketplaceHost = {
    home: () => ({ home, actual: !options.folderHome }),
    read: async () => ({ tools: [...(options.tools ?? ['claude-cli', 'copilot-cli', 'codex-cli', ...(options.pi ? ['pi-cli' as const] : [])])], snapshots: [] }),
    writeAccess: async () => (options.allowed === false ? { allowed: false, reason: 'Preview only.' } : { allowed: true }),
    dataDir: join(base, 'data'),
    pickFolder: async () => undefined,
    openExternal: async () => {},
    changed: (_source, plugin, tools) => { told.push(`${plugin} ${tools.join(',')}`); },
    leftOut: async () => [...(options.leftOut ?? [])],
    // With Pi in the home, the engines' context too, so a plugin's items can go into it.
    ...(options.pi ? { share: () => ({ home, mode: 'custom' as const, read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real') }) } : {}),
    ...(options.bundled ? { bundled: () => ({ source: join(base, options.bundled!.folder), view: { app: 'Acme Knot', displayName: 'Acme plugins', release: 'November 10, 2026 (GitHub: acme/plugins)', unpackaged: (options.bundled!.unpackaged ?? []).map(name => ({ name, reason: 'It is an npm package.' })), kept: options.bundled!.kept } }) } : {}),
  };
  const use: MarketplaceEngine = {
    findClis: async () => ({ binaries: { 'claude-cli': '/bin/true', ...(options.codex ? { 'codex-cli': join(base, 'bin/codex') } : {}), ...(options.app ? { 'copilot-cli': options.app.binary } : {}) }, apps: options.app ? { 'copilot-cli': options.app } : {} }),
    checkAccess: async (context, source) => { calls.push(`check ${source}`); return engine.checkAccess(context, source); },
    addMarketplace: async (_context, catalog, tool) => { calls.push(`list ${catalog.name} ${tool}`); return options.listing?.[tool] ?? { outcome: 'added', message: 'Added.', runs: [] }; },
    readCatalog: async (context, source) => { calls.push(`read ${source}`); return engine.readCatalog(context, source); },
    readRemotePlugin: async () => ({ problem: 'not in tests' }),
    install: async (context, _catalog, plugin, tool) => { calls.push(`install ${plugin} ${tool}`); ran.push(context.binaries[tool]); if (tool === options.throwFor) throw new Error('disk full'); return { tool, outcome: 'installed', message: 'Installed.', runs: [{ tool, command: 'x', ok: true, output: '', changed: [{ path: '/p', before: 'old', after: 'new' }] }], changed: true } satisfies ActionReport; },
    uninstall: async (_context, marketplace, plugin, tool, source) => { calls.push(`uninstall ${plugin}@${marketplace} ${tool} ${source}`); return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true }; },
    update: async (_context, _catalog, plugin, tool, _differs, options) => { calls.push(`update ${plugin} ${tool}${options?.reinstall === false ? ' (no reinstall)' : ''}`); return { tool, outcome: 'updated', message: 'Updated.', runs: [], changed: true }; },
    setPart: async (_context, marketplace, plugin, part, tool, on) => { calls.push(`${part.kind} ${part.name} of ${plugin}@${marketplace} ${tool} ${on}`); return { tool, outcome: on ? 'part-on' : 'part-off', message: '', runs: [], changed: true }; },
    setWhole: async (_context, marketplace, plugin, tool, on) => { calls.push(`whole ${plugin}@${marketplace} ${tool} ${on}`); return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true }; },
    setSkill: async (_context, marketplace, plugin, skill, tool, on, _source, entry) => { calls.push(`skill ${plugin}:${skill}@${marketplace} ${tool} ${on} entry=${entry?.name}`); return { tool, outcome: on ? 'skill-on' : 'skill-off', message: '', runs: [], changed: true }; },
    ...options.engine,
  };
  // The suggested marketplaces are folders here, so a test never reaches the network: one for Claude Code and Codex, one for a tool this home lacks.
  const offers = [{ source: join(base, 'offered'), name: 'Offered', tools: ['claude-cli', 'codex-cli'] as const }, { source: join(base, 'for-pi'), name: 'Not here', tools: [] }];
  return { base, home, calls, told, ran, host, markets: createMarketplaces(host, use, offers.map(offer => ({ ...offer, tools: [...offer.tools] }))), cleanup: () => rm(base, { recursive: true, force: true }) };
}

test('Adding a marketplace reads it once, stores how it was given, and the view lists it with its plugins', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf', 'xlsx']);
    const added = await box.markets.add(`${root}/`);
    assert.equal(added.problem, undefined);
    assert.deepEqual(box.calls, [`read ${root}/`]);
    assert.equal(added.source, `${root}/`);
    assert.deepEqual(added.view!.marketplaces.map(entry => [entry.name, entry.plugins.map(plugin => plugin.name), entry.origins]), [['team', ['pdf', 'xlsx'], ['central-knot']]]);
    // The same folder typed another way is the same marketplace: listed once.
    assert.equal((await box.markets.add(root)).view!.marketplaces.length, 1);
  } finally { await box.cleanup(); }
});

test('The marketplaces listed, for the plugin text: complete only when every list they come from could be read; the page’s view says the same', async () => {
  const { base, home, host, markets, cleanup } = await setup();
  try {
    const market = join(base, 'market');
    await marketplace(market, 'tools', ['kit']);
    const told: unknown[] = [];
    host.listed = (listing, fresh) => { told.push({ ...listing, fresh }); };
    await put(join(base, 'data/marketplaces.json'), JSON.stringify([market]));
    assert.deepEqual(await markets.listings(), { sources: [market], complete: true });
    await markets.view();
    assert.deepEqual(told.at(-1), { sources: [market], complete: true, fresh: false });
    // Central Knot's own list, half written: nothing in it can be told apart from nothing listed.
    await put(join(base, 'data/marketplaces.json'), '[ "half');
    assert.deepEqual(await markets.listings(), { sources: [], complete: false });
    assert.equal((await markets.view()).listUnread, true, 'PluginsView surfaces listUnread when marketplaces.json cannot be read');
    // Readable again, but a tool's own list of its marketplaces can't be read.
    await put(join(base, 'data/marketplaces.json'), JSON.stringify([market]));
    await put(join(home, '.claude/plugins/known_marketplaces.json'), '{ half');
    assert.deepEqual(await markets.listings(), { sources: [market], complete: false });
    const partialView = await markets.view();
    assert.equal(partialView.listUnread, true, 'PluginsView surfaces listUnread when a tool’s marketplace list cannot be read');
    assert.deepEqual(told.at(-1), { sources: [market], complete: false, fresh: false });
  } finally { await cleanup(); }
});

test('A Git marketplace that can’t be reached at Add is stopped by its access check: nothing is cloned or listed', async () => {
  const box = await setup();
  try {
    const added = await box.markets.add('http://127.0.0.1:1/team.git');
    assert.match(added.problem ?? '', /Can’t reach the marketplace/);
    assert.deepEqual(box.calls, ['check http://127.0.0.1:1/team.git'], 'no fetch after a failed check');
    assert.equal(await stat(join(box.base, 'data/marketplaces.json')).then(() => true, () => false), false, 'not added to the list');
    assert.equal(await stat(join(box.base, 'data/plugins/catalogs')).then(() => true, () => false), false, 'no copy made');
  } finally { await box.cleanup(); }
});

test('A broken marketplace.json is a problem on its own entry, never a broken page', async () => {
  const box = await setup();
  try {
    const good = join(box.base, 'good');
    const bad = join(box.base, 'bad');
    await marketplace(good, 'good', ['pdf']);
    await put(join(bad, '.claude-plugin/marketplace.json'), 'null');
    await box.markets.add(good);
    await mkdir(join(box.base, 'data'), { recursive: true });
    await writeFile(join(box.base, 'data/marketplaces.json'), JSON.stringify([good, bad]));
    const view = await box.markets.view();
    assert.deepEqual(view.marketplaces.map(entry => [entry.name, !!entry.problem]), [['good', false], ['', true]]);
  } finally { await box.cleanup(); }
});

test('Installs act only on the home on screen, and only where writing is allowed', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    assert.match((await box.markets.install(root, 'team', 'pdf', ['claude-cli'], '/elsewhere')).stopped ?? '', /not the one open/);
    const result = await box.markets.install(root, 'team', 'pdf', ['claude-cli'], box.home);
    assert.deepEqual(result.reports.map(report => [report.tool, report.outcome, report.changed]), [['claude-cli', 'installed', true]]);
    assert.deepEqual(result.reports[0]!.runs[0]!.changed, [{ path: '/p', before: null, after: null }], 'file bytes stay in the main process');
    const locked = await setup({ allowed: false });
    try { assert.equal((await locked.markets.install(root, 'team', 'pdf', ['claude-cli'], locked.home)).stopped, 'Preview only.'); } finally { await locked.cleanup(); }
  } finally { await box.cleanup(); }
});

test('One tool’s error fails that tool only: the others’ reports stay, and later tools still run', async () => {
  const box = await setup({ throwFor: 'copilot-cli' });
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    const result = await box.markets.install(root, 'team', 'pdf', ['claude-cli', 'copilot-cli', 'codex-cli'], box.home);
    assert.deepEqual(result.reports.map(report => [report.tool, report.outcome, !!report.changed]), [['claude-cli', 'installed', true], ['copilot-cli', 'failed', false], ['codex-cli', 'installed', true]]);
    assert.match(result.reports[1]!.message, /disk full/);
  } finally { await box.cleanup(); }
});

test('A plugin action that names a tool whose Manage switch is off is refused whole, whatever else it names: install, update, uninstall, a switch, its items', async () => {
  const box = await setup({ leftOut: ['codex-cli'] });
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    const words = 'Codex is left out of Central Knot here (its Manage switch on Harnesses is off), so nothing was changed there.';
    const install = await box.markets.install(root, 'team', 'pdf', ['claude-cli', 'codex-cli'], box.home);
    const update = await box.markets.update(root, 'team', 'pdf', ['codex-cli'], box.home);
    const uninstall = await box.markets.uninstall(root, 'team', 'pdf', 'codex-cli', box.home);
    const whole = await box.markets.setWhole(root, 'team', 'pdf', 'codex-cli', false, box.home);
    const skill = await box.markets.setSkill(root, 'team', 'pdf', 'pdf', 'codex-cli', false, box.home);
    const part = await box.markets.setPart(root, 'team', 'pdf', { kind: 'mcp', name: 'docs' }, 'codex-cli', false, box.home);
    for (const done of [install, update, uninstall, whole, skill, part]) assert.deepEqual([done.stopped, done.reports], [words, []]);
    assert.deepEqual(box.calls.filter(call => call.includes('codex-cli')), [], 'no command ran for Codex');
    assert.match((await box.markets.addCarriedTo('codex-cli', box.home)).stopped ?? '', /^Codex is left out/);
  } finally { await box.cleanup(); }
  const pi = await setup({ pi: true, leftOut: ['pi-cli'] });
  try {
    const root = join(pi.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await pi.markets.add(root);
    const items = await pi.markets.items(root, 'team', 'pdf', ['pi-cli'], pi.home, false, true);
    assert.deepEqual([items.stopped, items.reports], ['Pi is left out of Central Knot here (its Manage switch on Harnesses is off), so nothing was changed there.', []]);
    assert.equal(await stat(join(pi.home, '.pi')).then(() => true, () => false), false, 'nothing was written in Pi');
  } finally { await pi.cleanup(); }
});

test('A carried marketplace addition queued before a tool is left out asks again at its turn, and writes nothing there', async () => {
  const leftOut: HarnessId[] = [];
  const box = await setup({ bundled: { folder: 'carried' }, codex: true, leftOut });
  try {
    await marketplace(join(box.base, 'carried'), 'team', ['pdf']);
    // The person turns Codex's Manage switch off while the addition waits for its turn in the queue.
    const turn = <T>(work: () => Promise<T>) => { leftOut.splice(0, leftOut.length, 'codex-cli'); return work(); };
    const reports = await box.markets.addCarried(['codex-cli'], turn);
    assert.deepEqual([reports, box.calls.filter(call => call.startsWith('list'))], [[], []]);
  } finally { await box.cleanup(); }
});

test('With no CLI, a tool’s plugins go through the copy its desktop app carries, named on the page with the version it answers', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-app-route-')));
  const runtime = join(base, 'copilot-sdk-runtime-1.0.102-0.unstable.r41779900948.gf482387/copilot');
  await put(runtime, '#!/bin/sh\n[ "$1" = "--version" ] && echo "GitHub Copilot CLI 1.0.102-0.unstable.r41779900948.gf482387."\n');
  await chmod(runtime, 0o755);
  const box = await setup({ app: { name: 'GitHub Copilot app', version: '1.1.35', carries: 'Copilot runtime', carriedVersion: '1.0.102-0.unstable.r41779900948.gf482387', binary: runtime } });
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    const view = (await box.markets.add(root)).view!;
    assert.deepEqual([view.clis['copilot-cli'], view.via, view.desktopOnly], [true, { 'copilot-cli': 'GitHub Copilot app’s Copilot runtime 1.0.102-unstable' }, {}]);
    await box.markets.install(root, 'team', 'pdf', ['claude-cli', 'copilot-cli'], box.home);
    assert.deepEqual(box.ran, ['/bin/true', runtime], 'the same install, run with the app’s copy where there is no CLI');
  } finally { await box.cleanup(); await rm(base, { recursive: true, force: true }); }
});

test('A Git marketplace that can’t be reached is not fetched again on every view', async () => {
  const box = await setup();
  try {
    await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ gone: { source: { source: 'git', url: 'https://127.0.0.1:1/gone.git' } } }));
    const first = await box.markets.view();
    assert.match(first.marketplaces[0]!.problem ?? '', /reach|access|Git/);
    await box.markets.view();
    assert.equal(box.calls.filter(call => call.startsWith('read ')).length, 1, box.calls.join('\n'));
    await box.markets.view(true);
    assert.equal(box.calls.filter(call => call.startsWith('read ')).length, 2, 'Refresh tries again');
  } finally { await box.cleanup(); }
});

test('A choice made before the marketplace renamed itself fails, rather than installing under a name Undo won’t find', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    await marketplace(root, 'renamed', ['pdf']);
    const result = await box.markets.install(root, 'team', 'pdf', ['claude-cli'], box.home);
    assert.deepEqual(result.reports.map(report => report.outcome), ['failed']);
    assert.match(result.reports[0]!.message, /now named “renamed”/);
    assert.ok(!box.calls.some(call => call.startsWith('install ')), 'nothing ran');
  } finally { await box.cleanup(); }
});

test('A plugin’s page and the marketplace’s About read their files; Remove takes it off the list only', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await put(join(root, 'README.md'), '# team\n\nOur tools.\n');
    await put(join(root, 'plugins/pdf/README.md'), 'Reads PDFs.\n');
    assert.match((await box.markets.add('-x')).problem ?? '', /isn’t a marketplace/);
    assert.match((await box.markets.add('./market')).problem ?? '', /full path/);
    await box.markets.add(root);
    assert.match(await box.markets.readme(root) ?? '', /Our tools/);
    const detail = await box.markets.detail(root, 'pdf');
    assert.deepEqual([detail?.skills.map(skill => skill.name), detail?.readme?.trim()], [['pdf'], 'Reads PDFs.']);
    assert.equal(await box.markets.detail(root, 'missing'), null);
    const after = await box.markets.forget(root);
    assert.equal(after.marketplaces.length, 0);
    assert.ok(!box.calls.some(call => call.startsWith('uninstall')), 'nothing was uninstalled');
  } finally { await box.cleanup(); }
});

test('Each tool’s installed copy is read as that tool reads it, which may be another release than the marketplace’s', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    // Claude Code has an older release whose plugin.json kept its skill elsewhere: its copy is read as it lists its own
    // parts, not as the marketplace's current entry does (which now names another folder).
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'pdf', source: './plugins/pdf', skills: ['./skills/pdf'] }] }));
    const copy = join(box.home, '.claude/plugins/cache/team/pdf/0.9.0');
    await put(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'pdf', skills: ['./old'] }));
    await put(join(copy, 'old/SKILL.md'), '---\nname: pdf\ndescription: older\n---\n');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'pdf@team': [{ scope: 'user', installPath: copy, version: '0.9.0' }] } }));
    // Codex has it too. It reads only its own .codex-plugin/plugin.json, which lists no skills, so the default folder:
    // not the folder Claude Code's plugin.json in the same copy lists.
    const codexCopy = join(box.home, '.codex/plugins/cache/team/pdf/1.0.0');
    await put(join(codexCopy, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'pdf' }));
    await put(join(codexCopy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'pdf', skills: ['./claude-skills'] }));
    await put(join(codexCopy, 'skills/pdf/SKILL.md'), '---\nname: pdf\ndescription: for codex\n---\n');
    await put(join(codexCopy, 'claude-skills/pdf/SKILL.md'), '---\nname: pdf\ndescription: for claude\n---\n');
    await put(join(box.home, '.codex/config.toml'), '[plugins."pdf@team"]\nenabled = true\n');
    const installed = (await box.markets.detail(root, 'pdf'))?.installed;
    assert.deepEqual([installed?.['claude-cli']?.version, installed?.['claude-cli']?.skills.map(skill => skill.description), installed?.['codex-cli']?.skills.map(skill => skill.description)],
      ['0.9.0', ['older'], ['for codex']]);
  } finally { await box.cleanup(); }
});

test('Claude Code’s copy of a plugin from the Anthropic Directory shows as installed there, and is left to Claude Code: no update, no uninstall', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'official', plugins: [{ name: 'incident-io', version: '2.0.0', source: { source: 'git-subdir', url: 'https://github.com/incident-io/skills.git', path: 'plugins/incident-io' } }] }));
    await box.markets.add(root);
    const copy = join(box.home, '.claude/plugins/cache/anthropic-plugin-directory/incident-io/1.0.0-6af50e2e23e9');
    await put(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'incident-io', version: '1.0.0' }));
    await put(join(copy, 'skills/incidents/SKILL.md'), '---\nname: incidents\ndescription: Incidents.\n---\n');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'incident.io@anthropic-plugin-directory': [{ scope: 'user', installPath: copy, version: '1.0.0-6af50e2e23e9', gitCommitSha: '6af50e2e23e9c782b95a456aab5a053550fba3c9', directoryRepositoryKey: 'github.com/incident-io/skills#plugins/incident-io' }] } }));
    const view = await box.markets.view();
    const entry = view.marketplaces.find(candidate => candidate.name === 'official')!;
    assert.deepEqual(entry.states['incident-io']?.['claude-cli'], { state: 'installed', path: copy, version: '1.0.0', directory: 'incident.io@anthropic-plugin-directory' });
    assert.deepEqual(entry.states['incident-io']?.['copilot-cli'], { state: 'not-installed' }, 'only Claude Code reads the directory');
    // An older version than the marketplace's, yet nothing is due: Claude Code keeps its directory copy.
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops, []);
    assert.deepEqual(Object.keys((await box.markets.detail(root, 'incident-io'))?.installed ?? {}), ['claude-cli'], 'its copy’s contents are read');
    // A second catalog listing the same repository and folder still yields one row for that Directory install.
    const mirror = join(box.base, 'mirror');
    await put(join(mirror, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'mirror', plugins: [{ name: 'incident-io', version: '2.0.0', source: { source: 'git-subdir', url: 'https://github.com/incident-io/skills.git', path: 'plugins/incident-io' } }] }));
    await box.markets.add(mirror);
    // Turning the Directory install off in Claude Code's settings.json shows off (unchecked) after Refresh.
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'incident.io@anthropic-plugin-directory': false } }));
    const offView = await box.markets.view();
    const offEntry = offView.marketplaces.find(candidate => candidate.name === 'official')!;
    assert.equal(installsIn(offView, 'claude-cli')!.installed.length, 1, 'two catalogs bound to one Directory install give one row');
    assert.deepEqual(offEntry.states['incident-io']?.['claude-cli'], { state: 'installed', path: copy, version: '1.0.0', directory: 'incident.io@anthropic-plugin-directory', off: true });
    const boxState = boxOf(offView, offEntry, 'incident-io', 'claude-cli', toolMark(offView, offEntry, 'incident-io', 'claude-cli', offEntry.switches?.['incident-io']?.tools['claude-cli']));
    assert.equal(boxState.ticked, false, 'disabled Directory install shows unchecked');
    assert.equal(boxState.line, 'Off, kept installed · can’t be changed here');
  } finally { await box.cleanup(); }
});

test('A plugin the marketplace can’t give files for (an npm package) is read from the tool that installed it', async () => {
  const box = await setup();
  try {
    const external = join(box.base, 'external');
    await put(join(external, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'ext', plugins: [{ name: 'tool', source: { source: 'npm', package: 'some-tool' } }] }));
    const npmCopy = join(box.home, '.claude/plugins/cache/ext/tool/1.0.0');
    await put(join(npmCopy, 'skills/s/SKILL.md'), '---\nname: s\ndescription: from npm\n---\n');
    await put(join(npmCopy, 'AGENTS.md'), 'Notes for whoever works on the tool.\n');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'tool@ext': [{ scope: 'user', installPath: npmCopy, version: '1.0.0' }] } }));
    await box.markets.add(external);
    const fromTool = await box.markets.detail(external, 'tool');
    assert.deepEqual([fromTool?.skills, fromTool?.installed?.['claude-cli']?.skills.map(skill => skill.description)], [[], ['from npm']]);
    // Its instruction files too; its hooks can't be, as the marketplace's copy is what gives them.
    assert.deepEqual(fromTool?.installed?.['claude-cli']?.instructions.map(file => [file.name, file.text]), [['AGENTS.md', 'Notes for whoever works on the tool.\n']]);
    // Read only from a tool's copy, it never says it holds only instruction files: its hooks and servers aren't known.
    assert.equal(fromTool?.onlyInstructions, false);
    assert.deepEqual([fromTool?.offered, fromTool?.problem], [false, undefined]);
  } finally { await box.cleanup(); }
});

test('A plugin kept in another repository, not installed, shows its root CLAUDE.md once that repository is copied here', async () => {
  // The page's own read of a plugin kept elsewhere: it copies the repository unless a copy is here already, as it is below.
  const box = await setup({ engine: { readRemotePlugin: engine.readRemotePlugin } });
  try {
    const root = join(box.base, 'market');
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'official', plugins: [{ name: 'atlas', source: { source: 'github', repo: 'example/atlas', path: 'plugin' } }] }));
    await box.markets.add(root);
    const copy = engine.remoteCopyFolder({ home: box.home, dataDir: join(box.base, 'data', 'plugins'), binaries: {} }, { url: 'https://github.com/example/atlas.git' });
    await put(join(copy, 'plugin/CLAUDE.md'), 'You have access to Atlas’s context layer through MCP tools.\n');
    await put(join(copy, 'CLAUDE.md'), 'The repository’s own notes, outside the plugin’s folder.\n');
    const detail = await box.markets.detail(root, 'atlas');
    assert.deepEqual([detail?.offered, detail?.instructions.map(file => [file.path, file.text]), detail?.installed, detail?.onlyInstructions],
      [true, [['CLAUDE.md', 'You have access to Atlas’s context layer through MCP tools.\n']], {}, true]);
  } finally { await box.cleanup(); }
});

test('A start-of-session hook printing Claude Code’s JSON, installed in Claude Code and Copilot CLI: the page has its command and each copy’s AGENTS.md, and each tool’s line gives that tool’s rule for such hooks', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    const start = 'echo \'{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Explain each choice."}}\'';
    const plugin = { 'AGENTS.md': 'A plugin for explaining.\n', 'hooks/hooks.json': JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: start }] }] } }), 'skills/explain/SKILL.md': '---\nname: explain\ndescription: Explains\n---\n' };
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'explainer', source: './plugins/explainer', version: '1.0.0' }] }));
    for (const [path, text] of Object.entries(plugin)) await put(join(root, 'plugins/explainer', path), text);
    await box.markets.add(root);
    const claudeCopy = join(box.home, '.claude/plugins/cache/team/explainer/1.0.0'), copilotCopy = join(box.home, '.copilot/installed-plugins/team/explainer');
    for (const copy of [claudeCopy, copilotCopy]) for (const [path, text] of Object.entries(plugin)) await put(join(copy, path), text);
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'explainer@team': [{ scope: 'user', installPath: claudeCopy, version: '1.0.0' }] } }));
    await put(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [{ name: 'explainer', marketplace: 'team', version: '1.0.0', cache_path: copilotCopy, enabled: true }] }));
    const detail = (await box.markets.detail(root, 'explainer'))!;
    assert.deepEqual(detail.hooks, [{ declaredIn: join(root, 'plugins/explainer/hooks/hooks.json'), event: 'SessionStart', at: 0, launch: { shell: start } }]);
    assert.deepEqual(Object.entries(detail.installed ?? {}).map(([tool, copy]) => [tool, copy.instructions.map(file => file.name)]), [['claude-cli', ['AGENTS.md']], ['copilot-cli', ['AGENTS.md']]]);
    // Each tool's line is its fixed rule for start-of-session hooks (capability data, Appendix D), never a reading of what this
    // hook prints: Claude Code's works; Copilot CLI's says which form it takes and that Claude Code's is ignored.
    const line = (tool: HarnessId) => outcomes(tool, componentsFrom(detail)).find(outcome => outcome.component === 'Session text');
    assert.deepEqual([line('claude-cli')?.result, line('copilot-cli')?.result, line('copilot-cli')?.text], ['works', 'limited', 'is limited: Copilot CLI uses only what a start-of-session hook prints as top-level `additionalContext`, not Claude Code’s `hookSpecificOutput` form; it ignores what prompt hooks print']);
  } finally { await box.cleanup(); }
});

test('A plugin gone from the marketplace fails for its tools; uninstall names the marketplace source it is for', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    const gone = await box.markets.install(root, 'team', 'removed', ['claude-cli', 'codex-cli'], box.home);
    assert.equal(gone.stopped, undefined);
    assert.deepEqual(gone.reports.map(report => [report.tool, report.outcome]), [['claude-cli', 'failed'], ['codex-cli', 'failed']]);
    await box.markets.uninstall(root, 'team', 'pdf', 'claude-cli', box.home);
    assert.ok(box.calls.includes(`uninstall pdf@team claude-cli ${root}`), box.calls.join('\n'));
  } finally { await box.cleanup(); }
});

test('A tool holding a different marketplace under the same name is left alone', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ extraKnownMarketplaces: { team: { source: { source: 'git', url: 'https://example.com/other.git' } } } }));
    const view = (await box.markets.add(root)).view!;
    const ours = view.marketplaces.find(entry => entry.source === root)!;
    assert.equal(ours.states.pdf!['claude-cli']!.state, 'held');
    assert.equal(ours.states.pdf!['codex-cli']!.state, 'not-installed');
  } finally { await box.cleanup(); }
});

test('Refresh lets go of the copies a marketplace’s plugins keep from other repositories, so they are read again', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'notes', source: { source: 'github', repo: 'example/notes', path: 'plugin' } }] }));
    await box.markets.add(root);
    const copy = engine.remoteCopyFolder({ home: box.home, dataDir: join(box.base, 'data', 'plugins'), binaries: {} }, { url: 'https://github.com/example/notes.git' });
    await put(join(copy, 'plugin/README.md'), 'old');
    await box.markets.view();
    assert.equal(await import('node:fs/promises').then(fs => fs.stat(copy).then(() => true, () => false)), true, 'a plain view keeps the copy');
    await box.markets.view(true);
    assert.equal(await import('node:fs/promises').then(fs => fs.stat(copy).then(() => true, () => false)), false);
  } finally { await box.cleanup(); }
});

test('The list’s background read (local) reads only what is on disk: a plugin or marketplace that would need fetching is not read', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'notes', source: { source: 'github', repo: 'example/notes', path: 'plugin' } }] }));
    await box.markets.add(root);
    // Its repository isn't copied here yet: the page's read tries it (here a stand-in that fails), the background read doesn't.
    assert.equal(await box.markets.detail(root, 'notes', true), null);
    assert.match((await box.markets.detail(root, 'notes'))?.problem ?? '', /not in tests/);
    const copy = engine.remoteCopyFolder({ home: box.home, dataDir: join(box.base, 'data', 'plugins'), binaries: {} }, { url: 'https://github.com/example/notes.git' });
    await put(join(copy, 'plugin/README.md'), 'notes');
    assert.notEqual(await box.markets.detail(root, 'notes', true), null, 'once on disk, it is read');
    // A Git marketplace with no copy on disk is not fetched for it.
    assert.equal(await box.markets.detail('https://127.0.0.1:1/gone.git', 'notes', true), null);
    assert.equal(box.calls.filter(call => call.startsWith('read https')).length, 0, box.calls.join('\n'));
  } finally { await box.cleanup(); }
});

test('Turning a plugin skill off is offered on a build older than the one tested; Refresh reads the build again for the note', { skip: process.platform === 'win32' }, async () => {
  const box = await setup({ codex: true });
  try {
    await mkdir(join(box.base, 'bin'), { recursive: true });
    await writeFile(join(box.base, 'bin/codex'), '#!/bin/sh\necho "codex-cli 0.100.0"\n', { mode: 0o755 });
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    assert.equal((await box.markets.setSkill(root, 'team', 'pdf', 'one', 'codex-cli', false, box.home)).reports[0]!.outcome, 'skill-off');
    assert.deepEqual(box.calls.filter(call => call.startsWith('skill')), ['skill pdf:one@team codex-cli false entry=pdf'], 'the turn-off reached the tool, with the plugin’s catalog entry');
    assert.equal((await box.markets.view()).versions?.['codex-cli'], '0.100.0');
    // Codex updated while the app is open: Refresh all reads its build again.
    await writeFile(join(box.base, 'bin/codex'), '#!/bin/sh\necho "codex-cli 0.167.0"\n', { mode: 0o755 });
    assert.equal((await box.markets.view(true)).versions?.['codex-cli'], '0.167.0');
  } finally { await box.cleanup(); }
});

test('A bundled build’s own marketplace is listed first, stays listed, and offers no install of a plugin it doesn’t carry', async () => {
  const box = await setup({ bundled: { folder: 'carried', unpackaged: ['xlsx'] } });
  try {
    const carried = join(box.base, 'carried'), other = join(box.base, 'other');
    await marketplace(carried, 'team', ['pdf', 'xlsx']);
    await marketplace(other, 'other', ['notes']);
    // Nothing was added, and it is there; one added later comes after it.
    const first = await box.markets.view();
    assert.deepEqual(first.marketplaces.map(entry => [entry.name, entry.origins, entry.sourceLabel, entry.bundled?.displayName]), [['team', ['bundle'], 'Comes with Acme Knot', 'Acme plugins']]);
    const added = await box.markets.add(other);
    assert.deepEqual(added.view!.marketplaces.map(entry => [entry.name, !!entry.bundled]), [['team', true], ['other', false]]);
    // Removing it from the list does nothing: it is part of the build.
    assert.deepEqual((await box.markets.forget(carried)).marketplaces.map(entry => entry.name), ['team', 'other']);
    // A carried plugin installs by the usual route; the one the build has no files for fails with the reason, and nothing runs.
    const installed = await box.markets.install(carried, 'team', 'pdf', ['claude-cli'], box.home);
    assert.deepEqual(installed.reports.map(report => report.outcome), ['installed']);
    const refused = await box.markets.install(carried, 'team', 'xlsx', ['claude-cli', 'codex-cli'], box.home);
    assert.deepEqual(refused.reports.map(report => [report.tool, report.outcome]), [['claude-cli', 'failed'], ['codex-cli', 'failed']]);
    assert.match(refused.reports[0]!.message, /^Acme Knot doesn’t include this plugin’s files, so it can’t be installed from here\. It is an npm package\.$/);
    assert.deepEqual(box.calls.filter(call => call.startsWith('install')), ['install pdf claude-cli']);
  } finally { await box.cleanup(); }
});

test('A tool’s own marketplace is suggested where that tool is here, until it is listed or declined; a build that carries a marketplace suggests none', async () => {
  const box = await setup();
  try {
    await marketplace(join(box.base, 'offered'), 'offered', ['pdf']);
    // Offered for the tools here it belongs to; one for no tool here is not offered. Nothing was read to offer it.
    assert.deepEqual((await box.markets.view()).suggested, [{ source: join(box.base, 'offered'), name: 'Offered', tools: ['claude-cli', 'codex-cli'] }]);
    assert.deepEqual(box.calls, []);
    // Added: it is a marketplace on the list now, so it is no longer a suggestion. Removed from the list: offered again.
    await box.markets.add(join(box.base, 'offered'));
    assert.deepEqual((await box.markets.view()).suggested, []);
    assert.equal((await box.markets.forget(join(box.base, 'offered'))).suggested?.length, 1);
    // Declined: not offered again, also by a later read.
    assert.deepEqual((await box.markets.decline(join(box.base, 'offered'))).suggested, []);
    assert.deepEqual((await box.markets.view(true)).suggested, []);
    // Its Undo: offered again.
    assert.equal((await box.markets.decline(join(box.base, 'offered'), true)).suggested?.length, 1);
  } finally { await box.cleanup(); }
  const carried = await setup({ bundled: { folder: 'carried', unpackaged: [] } });
  try {
    await marketplace(join(carried.base, 'carried'), 'carried', ['pdf']);
    assert.deepEqual((await carried.markets.view()).suggested, []);
  } finally { await carried.cleanup(); }
});

/** A marketplace whose plugins each say their version, with one skill each holding `text`. */
const versioned = (root: string, name: string, plugins: Record<string, { version: string; text?: string }>) => Promise.all([
  put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name, plugins: Object.keys(plugins).map(plugin => ({ name: plugin, source: `./plugins/${plugin}` })) })),
  ...Object.entries(plugins).flatMap(([plugin, { version, text = plugin }]) => [
    put(join(root, `plugins/${plugin}/.claude-plugin/plugin.json`), JSON.stringify({ name: plugin, version })),
    put(join(root, `plugins/${plugin}/skills/${plugin}/SKILL.md`), `---\nname: ${plugin}\ndescription: ${plugin}\n---\n${text}\n`)]),
]);
/** Claude Code's record of plugins installed from `market`, each a cache copy at its version holding one skill with `text`. */
async function claudeHas(home: string, market: string, plugins: Record<string, { version: string; text?: string }>) {
  const listed: Record<string, unknown> = {};
  for (const [plugin, { version, text = plugin }] of Object.entries(plugins)) {
    const copy = join(home, '.claude/plugins/cache', market, plugin, version);
    await put(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({ name: plugin, version }));
    await put(join(copy, `skills/${plugin}/SKILL.md`), `---\nname: ${plugin}\ndescription: ${plugin}\n---\n${text}\n`);
    listed[`${plugin}@${market}`] = [{ scope: 'user', installPath: copy, version }];
  }
  await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: listed }));
}

test('What is due by itself is what Update all would choose: an older copy and one that differs at the same version, and nothing for a tool without the plugin', async () => {
  const box = await setup({ pi: true });
  try {
    const root = join(box.base, 'market');
    await versioned(root, 'team', { notes: { version: '2.0.0', text: 'new words' }, pdf: { version: '2.0.0' }, xlsx: { version: '2.0.0' }, extra: { version: '1.0.0' } });
    await box.markets.add(root);
    // Claude Code: pdf is older, notes has other words at the same version, xlsx is the marketplace's copy. It never had extra,
    // and Codex has none of them: nothing is installed anywhere by an update.
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' }, notes: { version: '2.0.0', text: 'old words' }, xlsx: { version: '2.0.0' } });
    // A second marketplace that can't be read now is named, and gives nothing.
    const broken = join(box.base, 'broken');
    await versioned(broken, 'other', { thing: { version: '1.0.0' } });
    await box.markets.add(broken);
    await put(join(broken, '.claude-plugin/marketplace.json'), '{ not json');
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual(due.ops.map(op => [op.plugin, op.tool, op.action, op.offered, op.marketName, op.source]), [
      ['notes', 'claude-cli', 'update', '2.0.0', 'team', root], ['pdf', 'claude-cli', 'update', '2.0.0', 'team', root]]);
    assert.deepEqual([due.stopped, due.unread, due.unreadSources], [undefined, ['Folder: broken'], [broken]], 'named as the Plugins page names it, and by where it was added from');
    // The plugins record was made by that read (its first): every tool here is on its `tools`, so nothing is owed by itself.
    assert.deepEqual([due.ops.filter(op => op.newHere), due.newTools], [[], []]);
    // The update itself is the button's, told not to uninstall in order to reinstall.
    box.calls.length = 0;
    await box.markets.update(root, 'team', 'pdf', ['claude-cli'], box.home, { reinstall: false });
    assert.deepEqual(box.calls, ['update pdf claude-cli (no reinstall)']);
    assert.equal(box.told.at(-1), 'pdf claude-cli', 'the host hears which tools a change worked in, so a failure noted there before is settled');
    assert.deepEqual((await box.markets.pendingUpdates('/another/home')).ops, [], 'only the home that is open');
  } finally { await box.cleanup(); }
});

test('Where nothing may be changed, nothing is due and the reason is given', async () => {
  const box = await setup({ allowed: false });
  try {
    const root = join(box.base, 'market');
    await versioned(root, 'team', { pdf: { version: '2.0.0' } });
    await box.markets.add(root);
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' } });
    assert.deepEqual(await box.markets.pendingUpdates(box.home), { stopped: 'Preview only.', ops: [], unread: [], unreadSources: [] });
  } finally { await box.cleanup(); }
});

test('A plugin its marketplace dropped stays listed where a tool still has it, marked as no longer offered, with its installed copy; it is never due', async () => {
  const box = await setup();
  try {
    const root = join(box.base, 'market');
    await versioned(root, 'team', { pdf: { version: '1.0.0' }, xlsx: { version: '1.0.0' } });
    await box.markets.add(root);
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' }, xlsx: { version: '1.0.0' } });
    await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: root } } }));
    // The marketplace drops pdf and moves xlsx on.
    await rm(join(root, 'plugins/pdf'), { recursive: true });
    await versioned(root, 'team', { xlsx: { version: '2.0.0' } });
    const entry = (await box.markets.view()).marketplaces[0]!;
    assert.deepEqual(entry.plugins.map(plugin => [plugin.name, plugin.gone, plugin.description]), [
      ['xlsx', undefined, ''], ['pdf', true, 'Stays installed as it is until you uninstall it.']]);
    assert.deepEqual([entry.states.pdf?.['claude-cli']?.state, entry.states.pdf?.['codex-cli']?.state], ['installed', 'not-installed']);
    assert.deepEqual((await box.markets.detail(root, 'pdf'))?.installed?.['claude-cli']?.skills.map(skill => skill.name), ['pdf'], 'its page shows what the tool still holds');
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.map(op => op.plugin), ['xlsx']);
    // Installing it again is refused (it isn't offered); uninstalling it is the tool's own uninstall.
    assert.match((await box.markets.install(root, 'team', 'pdf', ['claude-cli'], box.home)).reports[0]!.message, /no longer in the marketplace/);
    // A tool that has another marketplace under this name says nothing about this one's plugins.
    await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: 'https://example.test/other/team.git' } } }));
    assert.deepEqual((await box.markets.view()).marketplaces.find(market => market.source === root)!.plugins.map(plugin => plugin.name), ['xlsx']);
  } finally { await box.cleanup(); }
});

test('A bundled build adds its marketplace to each tool’s own list once, and never again after that', async () => {
  const box = await setup({ bundled: { folder: 'carried' }, codex: true, listing: { 'codex-cli': { outcome: 'held', message: 'Codex has a different marketplace named “team”.', runs: [] } } });
  try {
    await marketplace(join(box.base, 'carried'), 'team', ['pdf']);
    const turns: number[] = [];
    const turn = <T>(work: () => Promise<T>) => { turns.push(turns.length); return work(); };
    const lists = () => box.calls.filter(call => call.startsWith('list'));
    // Every tool found that takes plugins and whose commands can run: Claude Code and Codex here (Copilot CLI has no command-line
    // tool in this setup, and Pi takes no plugins). Each takes its own turn.
    const first = await box.markets.addCarried(['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'], turn);
    assert.deepEqual(first.map(report => [report.tool, report.outcome]), [['claude-cli', 'added'], ['codex-cli', 'held']]);
    assert.deepEqual(lists(), ['list team claude-cli', 'list team codex-cli']);
    assert.equal(turns.length, 2);
    assert.deepEqual(JSON.parse(await readFile(join(box.base, 'data/bundled/added-to-tools.json'), 'utf8')), { marketplace: 'team', homes: { [box.home]: ['claude-cli'] } });
    // The next read of the home adds nothing: Claude Code has been given it (taken out there since or not), and the one
    // that was left alone is not asked again this session.
    assert.deepEqual(await box.markets.addCarried(['claude-cli', 'copilot-cli', 'codex-cli'], turn), []);
    assert.deepEqual(lists().length, 2);
    // Asked for by hand on its About tab, a tool is added to again, and the page gets the new view.
    const byHand = await box.markets.addCarriedTo('claude-cli', box.home);
    assert.equal(byHand.report?.outcome, 'added');
    assert.equal(byHand.view?.marketplaces[0]?.name, 'team');
    assert.equal((await box.markets.addCarriedTo('claude-cli', '/another/home')).stopped, 'The home on screen is not the one open. Nothing was changed. Read it again.');
    // The page is told which tools the build added it to, so About can say it was the app's doing.
    assert.deepEqual(byHand.view?.marketplaces[0]?.bundled?.addedTo, ['claude-cli']);
  } finally { await box.cleanup(); }
});

test('The carried marketplace is added to no tool in a folder opened as a home, a home that is preview only, or a build that carries none', async () => {
  for (const options of [{ bundled: { folder: 'carried' }, folderHome: true }, { bundled: { folder: 'carried' }, allowed: false }, {}]) {
    const box = await setup(options);
    try {
      await marketplace(join(box.base, 'carried'), 'team', ['pdf']);
      assert.deepEqual(await box.markets.addCarried(['claude-cli'], work => work()), []);
      assert.deepEqual(box.calls.filter(call => call.startsWith('list')), []);
    } finally { await box.cleanup(); }
  }
});

test('Installing a carried plugin into a tool counts as adding the marketplace there: it is never added again by itself', async () => {
  const box = await setup({ bundled: { folder: 'carried' }, codex: true });
  try {
    const carried = join(box.base, 'carried');
    await marketplace(carried, 'team', ['pdf']);
    // The person installs into Codex before the build's own add reaches it (its command-line tool turned up between reads).
    assert.deepEqual((await box.markets.install(carried, 'team', 'pdf', ['codex-cli'], box.home)).reports.map(report => report.outcome), ['installed']);
    const reports = await box.markets.addCarried(['claude-cli', 'codex-cli'], work => work());
    assert.deepEqual(reports.map(report => report.tool), ['claude-cli']);
    assert.deepEqual(box.calls.filter(call => call.startsWith('list')), ['list team claude-cli']);
  } finally { await box.cleanup(); }
});

test('A home switched while a tool waits its turn adds nothing, and that tool is tried again when this computer’s home is read next', async () => {
  let actual = true;
  const box = await setup({ bundled: { folder: 'carried' } });
  try {
    await marketplace(join(box.base, 'carried'), 'team', ['pdf']);
    const host = box.host;
    const home = host.home;
    host.home = () => ({ ...home()!, actual });
    // The switch happens while Claude Code's add waits in the queue.
    assert.deepEqual(await box.markets.addCarried(['claude-cli'], work => { actual = false; return work(); }), []);
    assert.deepEqual(box.calls.filter(call => call.startsWith('list')), []);
    actual = true;
    assert.deepEqual((await box.markets.addCarried(['claude-cli'], work => work())).map(report => report.outcome), ['added']);
  } finally { await box.cleanup(); }
});

test('A plugin the build’s marketplace no longer offers goes into no other tool, and still updates where it is', async () => {
  // It is kept for the tools that have it; the release that dropped it also lists it as one it has no files for.
  const box = await setup({ bundled: { folder: 'carried', kept: ['pdf'], unpackaged: ['pdf'] } });
  try {
    const carried = join(box.base, 'carried');
    await marketplace(carried, 'team', ['pdf']);
    const refused = await box.markets.install(carried, 'team', 'pdf', ['codex-cli'], box.home);
    assert.deepEqual(refused.reports.map(report => [report.outcome, report.message]), [['failed', 'Acme plugins no longer offers this plugin. It stays in the tools that have it until you uninstall it.']]);
    assert.deepEqual((await box.markets.update(carried, 'team', 'pdf', ['claude-cli'], box.home)).reports.map(report => report.outcome), ['updated']);
    assert.deepEqual(box.calls.filter(call => /^(install|update)/.test(call)), ['update pdf claude-cli']);
  } finally { await box.cleanup(); }
});

// ---------- A whole plugin's one switch (pluginrecord.ts), through createMarketplaces with the engine replaced ----------

/**
 * A home with Claude Code and Pi (unless `tools` says otherwise; Codex with `codex`), whose stand-in commands do to the files what each
 * tool's own does (measured on Claude Code 2.1.332 and Codex 0.169.1), so each look after a click reads what the click did: an install
 * writes the tool's install record and copy; Claude Code's uninstall deletes the plugin's data folder and its saved options
 * (`pluginConfigs`) with its `enabledPlugins` entry, and Codex's remove deletes its [plugins."id"] tables (the switches on its MCP
 * servers with them) and its cached copy; Claude Code's disable and enable write `enabledPlugins`. Codex's switch for a whole plugin
 * is the app's own edit of config.toml (plugins.ts setWhole), run as is. Pi takes its items through the real pluginlibrary.ts. The
 * marketplace has pdf and notes (a skill each) and reviewer (an agent alone, which Pi can't take).
 */
async function switchHome(options: Parameters<typeof setup>[0] = {}) {
  let box!: Awaited<ReturnType<typeof setup>>;
  const at = (path: string) => join(box.home, path);
  const json = async (path: string) => JSON.parse(await readFile(at(path), 'utf8').catch(() => '{}'));
  const listed = async (): Promise<Record<string, unknown>> => (await json('.claude/plugins/installed_plugins.json')).plugins ?? {};
  const write = async (plugins: Record<string, unknown>) => put(at('.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  const settings = async (change: (now: Record<string, Record<string, unknown> | undefined>) => void) => { const now = await json('.claude/settings.json'); change(now); await put(at('.claude/settings.json'), JSON.stringify(now)); };
  /** Codex's config.toml without the [plugins."id"] table and those under it. */
  const codexWithout = async (id: string) => (await readFile(at('.codex/config.toml'), 'utf8')).split(/^(?=\[)/m).filter(table => !table.startsWith(`[plugins."${id}"`)).join('');
  box = await setup({ pi: true, tools: ['claude-cli', 'pi-cli'], ...options, engine: {
    install: async (_context, catalog, plugin, tool) => {
      box.calls.push(`install ${plugin} ${tool}`);
      const id = `${plugin}@${catalog.name}`, skill = `---\nname: ${plugin}\ndescription: ${plugin}\n---\n`;
      if (tool === 'codex-cli') {
        await put(at(`.codex/plugins/cache/${catalog.name}/${plugin}/1.0.0/skills/${plugin}/SKILL.md`), skill);
        await put(at('.codex/config.toml'), `${await codexWithout(id)}\n[plugins."${id}"]\nenabled = true\n`);
      } else {
        const copy = at(`.claude/plugins/cache/${catalog.name}/${plugin}/1.0.0`);
        await put(join(copy, `skills/${plugin}/SKILL.md`), skill);
        await write({ ...await listed(), [id]: [{ scope: 'user', installPath: copy, version: '1.0.0' }] });
      }
      return { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true };
    },
    uninstall: async (_context, marketplace, plugin, tool) => {
      box.calls.push(`uninstall ${plugin} ${tool}`);
      const id = `${plugin}@${marketplace}`;
      if (tool === 'codex-cli') {
        await put(at('.codex/config.toml'), await codexWithout(id));
        await rm(at(`.codex/plugins/cache/${marketplace}/${plugin}`), { recursive: true, force: true });
      } else {
        const { [id]: _gone, ...rest } = await listed();
        await write(rest);
        await rm(at(`.claude/plugins/data/${plugin}-${marketplace}`), { recursive: true, force: true });
        if (await exists(at('.claude/settings.json'))) await settings(now => { delete now.pluginConfigs?.[id]; delete now.enabledPlugins?.[id]; });
      }
      return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
    },
    setWhole: async (context, marketplace, plugin, tool, on, source) => {
      box.calls.push(`whole ${plugin}@${marketplace} ${tool} ${on}`);
      if (tool === 'codex-cli') return engine.setWhole(context, marketplace, plugin, tool, on, source);
      await settings(now => { now.enabledPlugins = { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: on }; });
      return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
    },
    ...options.engine,
  } });
  const root = join(box.base, 'market');
  await marketplace(root, 'team', ['pdf', 'notes']);
  await addAgentOnly(root);
  await box.markets.add(root);
  // Claude Code names the marketplace's source, as its own add records it; so does Codex.
  await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: root } } }));
  if (options.codex) await put(at('.codex/config.toml'), `[marketplaces.team]\nsource = "${root}"\n`);
  const record = async () => JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')) as { tools: HarnessId[]; plugins: { plugin: string; on: boolean; except: HarnessId[] }[] };
  const switchOf = async (plugin: string) => (await box.markets.view()).marketplaces.find(entry => entry.source === root)!.switches![plugin]!;
  const acts = async (plugin: string) => Object.fromEntries(Object.entries((await switchOf(plugin)).tools).map(([tool, owed]) => [tool, owed!.act ?? owed!.held ?? '']));
  return { ...box, root, record, switchOf, acts, json, settings, piSkill: (plugin: string) => join(box.home, `.pi/agent/skills/${plugin}/SKILL.md`) };
}
const exists = (path: string) => stat(path).then(() => true, () => false);
/** Adds reviewer, a plugin holding one agent alone, to the marketplace at `root`. */
async function addAgentOnly(root: string) {
  const manifest = join(root, '.claude-plugin/marketplace.json'), read = JSON.parse(await readFile(manifest, 'utf8'));
  await put(manifest, JSON.stringify({ ...read, plugins: [...read.plugins, { name: 'reviewer', source: './plugins/reviewer' }] }));
  await put(join(root, 'plugins/reviewer/agents/reviewer.md'), '---\nname: reviewer\ndescription: Reviews.\n---\nReview the diff.\n');
}

test('A plugin with a part still on the record of parts from before the library waits in Pi, whatever it holds there: no Its items (so Update has nothing for it), nothing owed, and On writes nothing there', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    // A move that stopped part-way (partsmigrate.ts): pdf's items are in the library, and a part of it is still on the record.
    await put(join(box.home, '.central-knot/plugin-parts.json'), JSON.stringify({ installs: [{ source: box.root, marketName: 'team', plugin: 'pdf', tool: 'pi-cli', at: '2026-11-01T00:00:00.000Z', digest: 'd', items: [{ kind: 'skill', name: 'pdf', hash: 'h' }] }] }));
    const entry = (await box.markets.view()).marketplaces.find(each => each.source === box.root)!;
    // The two places that hold it (pluginstatus.ts waitsToMove): withItems reads no Its items for it, and toolNow owes Pi nothing.
    assert.deepEqual([entry.waiting, entry.items?.pdf, entry.switches!.pdf!.tools['pi-cli']], [['pdf'], undefined, { wanted: false, has: 'none', takes: false }]);
    const on = await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual(on.done.map(step => [step.tool, step.report.outcome, step.report.message]), [['claude-cli', 'plugin-on', ''], ['pi-cli', 'held', WAITS_TO_MOVE]], 'Claude Code’s copy, kept by Off, turned on again');
    assert.equal(await exists(box.piSkill('pdf')), false);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.tool === 'pi-cli'), []);
  } finally { await box.cleanup(); }
});

test('On puts a plugin into every managed tool that takes it, by its route; a tool where it can’t go is said, and nothing runs there; Off turns it off in each: kept installed in Claude Code, its items out of Pi', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    const on = await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual(box.calls.filter(call => /^(install|uninstall)/.test(call)), ['install pdf claude-cli'], 'Claude Code by its own installer');
    assert.equal(await exists(box.piSkill('pdf')), true, 'Pi by its items, made from the plugin and turned On');
    assert.deepEqual(on.done.map(step => [step.tool, step.action, step.report.outcome]), [['claude-cli', 'install', 'installed'], ['pi-cli', 'install-items', 'installed']]);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.plugin, entry.on, entry.except]), [['pdf', true, []]]);
    assert.deepEqual(await box.acts('pdf'), { 'claude-cli': '', 'pi-cli': '' }, 'in line in both');
    // reviewer holds an agent alone, which Pi keeps as a skill of its name.
    const agent = await box.markets.turn(box.root, 'reviewer', 'on', undefined, box.home);
    assert.deepEqual(agent.done.map(step => [step.tool, step.report.outcome, step.report.message]), [['claude-cli', 'installed', 'Installed.'], ['pi-cli', 'installed', '1 agent is on in Pi.']]);
    const off = await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    assert.deepEqual(off.done.filter(step => step.report.changed).map(step => [step.tool, step.action]), [['claude-cli', 'plugin-off'], ['pi-cli', 'remove-items']]);
    assert.deepEqual([(await box.switchOf('pdf')).tools['claude-cli']!.has, await exists(box.piSkill('pdf'))], ['whole', false]);
    assert.deepEqual([(await box.record()).plugins.find(entry => entry.plugin === 'pdf')!.on, await box.acts('pdf')], [false, { 'claude-cli': '', 'pi-cli': '' }]);
  } finally { await box.cleanup(); }
});

// A tool's box on the plugin's page (pluginrecord.ts A TOOL'S BOX): a click unticks it (keep-out) or ticks it (let-in).
const fivePlaces = (box: Awaited<ReturnType<typeof switchHome>>) => ({
  claude: () => box.calls.filter(call => /^(install|uninstall|whole)/.test(call)),
  pi: () => exists(box.piSkill('pdf')), opencode: () => exists(join(box.home, '.config/opencode/skills/pdf/SKILL.md')),
  entry: async () => (await box.record()).plugins.find(entry => entry.plugin === 'pdf')!,
});

test('A box on an On plugin: unticked, it is turned off in that tool alone and kept out, the switch partial; ticked, put back; each Undo puts the record and the tool back', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    box.calls.length = 0;
    const at = fivePlaces(box);
    const out = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    assert.deepEqual([at.claude(), await at.pi(), (await at.entry()).except], [['whole pdf@team claude-cli false'], true, ['claude-cli']]);
    const sw = await box.switchOf('pdf');
    assert.deepEqual([sw.entry, sw.tools['claude-cli']!.wanted], [{ on: true, except: ['claude-cli'] }, false]);
    await box.markets.undoTurn(box.root, 'pdf', out.before!, out.back!, box.home);
    assert.deepEqual([at.claude().at(-1), (await at.entry()).except], ['whole pdf@team claude-cli true', []]);
    // In Pi: its items leave, and a tick brings them back On.
    const piOut = await box.markets.turn(box.root, 'pdf', 'keep-out', 'pi-cli', box.home);
    assert.deepEqual([piOut.done.map(step => [step.tool, step.action]), await at.pi(), (await at.entry()).except], [[['pi-cli', 'remove-items']], false, ['pi-cli']]);
    const piIn = await box.markets.turn(box.root, 'pdf', 'let-in', 'pi-cli', box.home);
    assert.deepEqual([await at.pi(), (await at.entry()).except], [true, []]);
    await box.markets.undoTurn(box.root, 'pdf', piIn.before!, piIn.back!, box.home);
    assert.deepEqual([await at.pi(), (await at.entry()).except], [false, ['pi-cli']]);
  } finally { await box.cleanup(); }
});

test('One tick on a plugin that is Off turns it On in that tool alone: Pi ticked, OpenCode stays out; its Undo puts it back Off', async () => {
  const box = await switchHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    box.calls.length = 0;
    const at = fivePlaces(box);
    const tick = await box.markets.turn(box.root, 'pdf', 'let-in', 'pi-cli', box.home);
    // Every tool but Pi in `except`, managed or not, so a tool managed later gets none of it by itself.
    assert.deepEqual([(await at.entry()).on, (await at.entry()).except], [true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli']]);
    assert.deepEqual([await at.pi(), await at.opencode(), at.claude()], [true, false, []]);
    await box.markets.undoTurn(box.root, 'pdf', tick.before!, tick.back!, box.home);
    assert.deepEqual([(await at.entry()).on, (await at.entry()).except, await at.pi()], [false, [], false]);
  } finally { await box.cleanup(); }
});

test('A tick on one tool reaches that tool alone: items turned off on their rows come back On in Pi, not in OpenCode', async () => {
  const box = await switchHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const at = fivePlaces(box);
    assert.deepEqual([await at.pi(), await at.opencode()], [true, true]);
    await applySkills(box.host.share!(), ['claude-cli', 'pi-cli', 'opencode-cli'], [{ key: 'pdf', on: false, except: [] }]);
    assert.deepEqual([await at.pi(), await at.opencode()], [false, false], 'turned off on its row: out of both');
    await box.markets.turn(box.root, 'pdf', 'let-in', 'pi-cli', box.home);
    assert.deepEqual([await at.pi(), await at.opencode()], [true, false]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page, Pi the last tool an agents-only plugin is in, with Antigravity managed since its On (Antigravity holds no agents): the plugin and its agent turn Off', async () => {
  const tools: HarnessId[] = ['pi-cli'], box = await switchHome({ tools });
  try {
    for (const folder of ['.pi/agent', '.gemini/config']) await mkdir(join(box.home, folder), { recursive: true });
    await box.markets.turn(box.root, 'reviewer', 'on', undefined, box.home);
    tools.push('antigravity-cli');
    const agent = async () => (JSON.parse(await readFile(join(box.home, '.central-knot/agents.json'), 'utf8')) as { items: Record<string, { on: boolean; except: HarnessId[] }> }).items.reviewer!;
    assert.deepEqual([(await agent()).on, (await agent()).except], [true, []], 'wanted in Antigravity by its record, which can’t hold it');
    await box.markets.turn(box.root, 'reviewer', 'tool-off', 'pi-cli', box.home);
    assert.deepEqual([(await box.record()).plugins.find(entry => entry.plugin === 'reviewer')!.on, (await agent()).on], [false, false]);
  } finally { await box.cleanup(); }
});

test('Unticking the only tool that has it turns the plugin Off, its except as it was, so On brings it back where it last was', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const at = fivePlaces(box);
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'pi-cli', box.home);
    assert.deepEqual([(await at.entry()).on, (await at.entry()).except, await at.pi()], [false, ['claude-cli'], false]);
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual([(await at.entry()).on, await at.pi(), at.claude()], [true, true, []], 'back in Pi, where it last was; Claude Code stays out');
  } finally { await box.cleanup(); }
});

test('A plugin found installed by hand, its only box unticked: turned off there, kept installed, and recorded Off, not On in no tool', async () => {
  const box = await switchHome();
  try {
    await box.markets.install(box.root, 'team', 'pdf', ['claude-cli'], box.home);
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    const entry = (await box.record()).plugins.find(each => each.plugin === 'pdf')!;
    assert.deepEqual([fivePlaces(box).claude(), entry.on], [['whole pdf@team claude-cli false'], false]);
  } finally { await box.cleanup(); }
});

test('The last untick is that of the last tool that has it and is let in: a copy left where it is kept out doesn’t count', async () => {
  let failing = true;
  const box = await switchHome({ engine: { setWhole: async (_context, _marketplace, _plugin, tool, on) => ({ tool, outcome: failing ? 'failed' : on ? 'plugin-on' : 'plugin-off', message: failing ? 'It failed.' : '', runs: [] }) } });
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    // Claude Code unticked, its own switch failing: kept out, its copy left there and on.
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    failing = false;
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'pi-cli', box.home);
    const entry = (await box.record()).plugins.find(each => each.plugin === 'pdf')!;
    assert.deepEqual([entry.on, entry.except], [false, ['claude-cli']], 'Off, not On in no tool it is let into');
  } finally { await box.cleanup(); }
});

test('An Off plugin’s box unticked where its own switch failed turns that copy off and records nothing: On restores the setup it had', async () => {
  let failing = true;
  const box = await switchHome({ engine: { setWhole: async (_context, marketplace, plugin, tool, on) => {
    if (failing) return { tool, outcome: 'failed', message: 'It failed.', runs: [] };
    box.calls.push(`whole ${plugin}@${marketplace} ${tool} ${on}`);
    await box.settings(now => { now.enabledPlugins = { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: on }; });
    return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
  } } });
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    failing = false;
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    const at = fivePlaces(box);
    assert.deepEqual([at.claude(), (await at.entry()).on, (await at.entry()).except], [['whole pdf@team claude-cli false'], false, []]);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual([at.claude().at(-1), await at.pi()], ['whole pdf@team claude-cli true', true]);
  } finally { await box.cleanup(); }
});

test('One tick on a plugin never turned on records it On in that tool alone, by the first read’s rule', async () => {
  const box = await switchHome();
  try {
    await box.markets.turn(box.root, 'notes', 'let-in', 'claude-cli', box.home);
    assert.deepEqual([box.calls.filter(call => /^install/.test(call)), (await box.record()).plugins.map(entry => [entry.plugin, entry.on, entry.except])],
      [['install notes claude-cli'], [['notes', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']]]]);
  } finally { await box.cleanup(); }
});

test('A tick on an Off plugin whose every managed tool then has it records it as the first read would: kept out of nothing', async () => {
  const box = await switchHome({ tools: ['claude-cli'] });
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'let-in', 'claude-cli', box.home);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.plugin, entry.on, entry.except]), [['pdf', true, []]]);
  } finally { await box.cleanup(); }
});

test('A tool holding a plugin that is Off, turned on there by hand, keeps a ticked box: unticked, it is turned off there, the record as it was; its Undo turns it on again', async () => {
  const box = await switchHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    // Turned on in Claude Code with its own command (`claude plugin enable`).
    await box.settings(now => { now.enabledPlugins = { 'pdf@team': true }; });
    assert.equal((await box.acts('pdf'))['claude-cli'], 'plugin-off', 'Claude Code has it on though it is Off: its box is ticked');
    box.calls.length = 0;
    const out = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    const entry = async () => (await box.record()).plugins.find(each => each.plugin === 'pdf')!;
    assert.deepEqual([box.calls, (await entry()).on, (await entry()).except], [['whole pdf@team claude-cli false'], false, []]);
    await box.markets.undoTurn(box.root, 'pdf', out.before!, out.back!, box.home);
    assert.deepEqual([box.calls.at(-1), (await entry()).except, (await box.acts('pdf'))['claude-cli']], ['whole pdf@team claude-cli true', [], 'plugin-off']);
  } finally { await box.cleanup(); }
});

test('A tool whose own add refused the marketplace: its line says so in its words, and later clicks neither run it there again nor list it as failed', { skip: process.platform === 'win32' }, async () => {
  let box!: Awaited<ReturnType<typeof setup>>;
  box = await setup({ tools: ['claude-cli', 'copilot-cli'], engine: {
    findClis: async () => ({ binaries: { 'claude-cli': '/bin/true', 'copilot-cli': join(box.base, 'bin/copilot') }, apps: {} }),
    install: async (context, catalog, plugin, tool) => (tool === 'copilot-cli' ? engine.install(context, catalog, plugin, tool) : { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true }),
  } });
  try {
    const log = join(box.base, 'copilot-calls.txt'), calls = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).length;
    await put(join(box.base, 'bin/copilot'), `#!/bin/sh\n[ "$1" = "--version" ] && echo "GitHub Copilot CLI 1.0.109." && exit 0\necho "$*" >> '${log}'\necho 'Invalid marketplace.json: plugins.302.source' >&2\nexit 1\n`);
    await chmod(join(box.base, 'bin/copilot'), 0o755);
    const root = join(box.base, 'market');
    await marketplace(root, 'team', ['pdf']);
    await box.markets.add(root);
    const first = await box.markets.turn(root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual([first.done.filter(step => step.tool === 'copilot-cli').map(step => step.report.outcome), await calls()], [['failed'], 1]);
    const said = 'Copilot CLI refused this marketplace: “Invalid marketplace.json: plugins.302.source” It isn’t tried there again until Refresh, or a new version of Copilot CLI.';
    const view = (await box.markets.view()).marketplaces.find(entry => entry.source === root)!;
    assert.deepEqual([view.refusedBy, view.switches!.pdf!.tools['copilot-cli']!.held], [{ 'copilot-cli': said }, said]);
    await box.markets.turn(root, 'pdf', 'off', undefined, box.home);
    const again = await box.markets.turn(root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual([again.done.map(step => step.tool), await calls()], [['claude-cli'], 1]);
  } finally { engine.forgetRefusals(); await box.cleanup(); }
});

test('Off, then Undo: a copy already off in a tool’s own settings is left as it is, off and installed, before and after the Undo; the record On again', async () => {
  const box = await switchHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.settings(now => { now.enabledPlugins = { 'pdf@team': false }; });
    box.calls.length = 0;
    const off = await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    assert.deepEqual([box.calls, off.back?.map(op => [op.tool, op.action])], [[], [['pi-cli', 'items-back']]], 'Claude Code was off already: nothing ran there');
    assert.deepEqual(resultLines(off.done.filter(step => step.tool === 'claude-cli')).map(line => line.text), ['already off in Claude Code'], 'and the result says so, with nothing to undo there');
    const undone = await box.markets.undoTurn(box.root, 'pdf', off.before!, off.back!, box.home);
    assert.deepEqual([box.calls, undone.stopped, (await box.record()).plugins.map(entry => [entry.on, entry.except])], [[], undefined, [[true, []]]]);
    assert.equal((await box.json('.claude/settings.json')).enabledPlugins['pdf@team'], false);
    // On again, still off there: its box unticked runs nothing there either, and says so, with no Undo.
    const out = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    assert.deepEqual([box.calls, out.back, resultLines(out.done).map(line => line.text)], [[], [], ['already off in Claude Code']]);
  } finally { await box.cleanup(); }
});

test('On over a plugin some tools still have on (Off, turned on again by hand), then Undo: only what the click put in comes out, and the record is as before', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    // Turned on in Claude Code with its own command: Off, but Claude Code has it on.
    await box.settings(now => { now.enabledPlugins = { 'pdf@team': true }; });
    assert.deepEqual((await box.acts('pdf'))['claude-cli'], 'plugin-off', 'shown so, with a way to turn it off there');
    const before = await box.record();
    box.calls.length = 0;
    const on = await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual(on.done.filter(step => step.report.changed).map(step => step.tool), ['pi-cli'], 'Claude Code has it on already: only Pi');
    await box.markets.undoTurn(box.root, 'pdf', on.before!, on.back!, box.home);
    assert.deepEqual([box.calls.filter(call => /^(install|uninstall|whole)/.test(call)), await exists(box.piSkill('pdf')), await box.record()], [[], false, before]);
    assert.equal((await box.switchOf('pdf')).tools['claude-cli']!.has, 'whole', 'Claude Code keeps the copy it had before the click');
  } finally { await box.cleanup(); }
});

test('A plugin installed in a tool with no entry here is found: nothing takes it in by itself, and Add turns it On and puts it where it is missing', async () => {
  const box = await switchHome();
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.view();
    // Installed by hand in Claude Code after the plugins record was made.
    await box.markets.install(box.root, 'team', 'notes', ['claude-cli'], box.home);
    const sw = await box.switchOf('notes');
    assert.deepEqual([sw.entry, sw.tools['claude-cli']!.has, sw.tools['pi-cli']!.act], [undefined, 'whole', undefined]);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.plugin === 'notes'), [], 'the automatic updates leave it alone');
    const added = await box.markets.turn(box.root, 'notes', 'add', undefined, box.home);
    assert.deepEqual([added.done.filter(step => step.report.changed).map(step => step.tool), added.before], [['pi-cli'], null]);
    await box.markets.undoTurn(box.root, 'notes', added.before!, added.back!, box.home);
    assert.deepEqual([(await box.record()).plugins.some(entry => entry.plugin === 'notes'), await exists(box.piSkill('notes'))], [false, false]);
  } finally { await box.cleanup(); }
});

test('A tool new here is owed each On plugin not kept out of it by the automatic updates, and joins the record’s tools; one already there is not owed what was taken out of it by hand', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await switchHome({ tools });
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'notes', 'on', undefined, box.home);
    // Taken out of Claude Code with its own /plugin: the check puts nothing back; its box is empty, and a tick puts it in (worked example 5a).
    await box.markets.uninstall(box.root, 'team', 'pdf', 'claude-cli', box.home);
    // Pi is installed later, and notes kept out of it before any check.
    tools.push('pi-cli');
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'notes', 'keep-out', 'pi-cli', box.home);
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual([due.ops.filter(op => op.newHere).map(op => [op.plugin, op.tool, op.action]), due.newTools], [[['pdf', 'pi-cli', 'install-items']], ['pi-cli']]);
    const pdf = (await box.switchOf('pdf')).tools['claude-cli']!;
    assert.deepEqual([pdf.act, pdf.background], ['install', undefined]);
    await box.markets.noteJoined(['pi-cli'], box.home);
    assert.deepEqual((await box.record()).tools, ['claude-cli', 'pi-cli']);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.newHere), [], 'once on the list, nothing is owed to Pi by itself');
    // Its Manage switch turned off and on: new again.
    await box.markets.toolManaged('pi-cli', box.home);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).newTools, ['pi-cli']);
  } finally { await box.cleanup(); }
});

test('A first read made while the marketplace couldn’t be read gives the answer a read online gives: the next check owes nothing (worked example 5b)', async () => {
  const box = await switchHome();
  try {
    await box.markets.install(box.root, 'team', 'pdf', ['claude-cli'], box.home);
    // A home with no plugins record yet (one the version before made), opened while its marketplace can't be read.
    await rm(join(box.home, '.central-knot/plugins.json'));
    await rm(box.root, { recursive: true });
    const offline = await box.markets.view();
    assert.match(offline.marketplaces.find(entry => entry.source === box.root)!.problem ?? '', /./);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.plugin, entry.on, entry.except]), [['pdf', true, ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']]]);
    const sw = offline.marketplaces.find(entry => entry.source === box.root)!.switches!.pdf!;
    assert.deepEqual([sw.tools['claude-cli']!.has, sw.tools['claude-cli']!.act], ['whole', undefined], 'still installed in Claude Code, read by its record');
    await marketplace(box.root, 'team', ['pdf', 'notes']);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops, []);
  } finally { await box.cleanup(); }
});

test('A tool record that can’t be read is unknown, not empty: the first read waits, nothing is written, and it runs once the record reads', async () => {
  const box = await switchHome({ tools: ['claude-cli', 'codex-cli', 'pi-cli'] });
  try {
    await box.markets.install(box.root, 'team', 'pdf', ['claude-cli'], box.home);
    await rm(join(box.home, '.central-knot/plugins.json'));
    await put(join(box.home, '.codex/config.toml'), '[plugins."pdf@team"\nenabled = true\n');
    const waiting = await box.markets.view();
    assert.match(waiting.switchProblem ?? '', /^Codex’s record of its plugins can’t be read now/);
    assert.equal(await exists(join(box.home, '.central-knot/plugins.json')), false);
    assert.match((await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home)).stopped ?? '', /can’t be read now/);
    await put(join(box.home, '.codex/config.toml'), 'model = "o4"\n');
    assert.equal((await box.markets.view()).switchProblem, undefined);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.plugin, entry.except]), [['pdf', ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']]]);
  } finally { await box.cleanup(); }
});

test('Off reaches nothing it must not: a tool left out, Claude Code’s copy from the Anthropic Directory and a same-named marketplace from elsewhere are said, and nothing runs there', async () => {
  const box = await setup({ leftOut: ['codex-cli'], tools: ['claude-cli', 'copilot-cli'] });
  try {
    const root = join(box.base, 'market');
    await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'official', plugins: [{ name: 'incident-io', version: '2.0.0', source: { source: 'git-subdir', url: 'https://github.com/incident-io/skills.git', path: 'plugins/incident-io' } }] }));
    await box.markets.add(root);
    const copy = join(box.home, '.claude/plugins/cache/anthropic-plugin-directory/incident-io/1.0.0-6af50e2e23e9');
    await put(join(copy, 'skills/incidents/SKILL.md'), '---\nname: incidents\ndescription: Incidents.\n---\n');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'incident.io@anthropic-plugin-directory': [{ scope: 'user', installPath: copy, version: '1.0.0', directoryRepositoryKey: 'github.com/incident-io/skills#plugins/incident-io' }] } }));
    await put(join(box.home, '.copilot/settings.json'), JSON.stringify({ extraKnownMarketplaces: { official: { source: { source: 'git', url: 'https://example.com/other.git' } } } }));
    // Not recorded by the first read (the Directory's copy is no marketplace's), so On records it; it has it in Claude Code already.
    await box.markets.turn(root, 'incident-io', 'on', undefined, box.home);
    const tools = Object.keys((await box.markets.view()).marketplaces.find(entry => entry.source === root)!.switches!['incident-io']!.tools);
    assert.deepEqual(tools, ['claude-cli', 'copilot-cli'], 'Codex is left out: no line, so no command');
    box.calls.length = 0;
    const off = await box.markets.turn(root, 'incident-io', 'off', undefined, box.home);
    assert.deepEqual(box.calls.filter(call => /^(install|uninstall)/.test(call)), [], 'nothing ran');
    assert.deepEqual(off.done.map(step => [step.tool, step.report.outcome, step.report.message]), [
      ['claude-cli', 'held', 'Claude Code has its copy from the Anthropic Directory: update or uninstall it in Claude Code (/plugin).'],
      ['copilot-cli', 'held', 'Copilot CLI has a different marketplace named “official” (https://example.com/other.git). Central Knot leaves it alone.']]);
    assert.equal(JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')).plugins[0].on, false, 'the record is Off');
  } finally { await box.cleanup(); }
});

test('A plugin turned off in a tool’s own settings is brought to no new tool by itself; the new tool’s line says why, and a tick on its box still puts it in, also once it is on again', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await switchHome({ tools });
  try {
    await box.markets.install(box.root, 'team', 'pdf', ['claude-cli'], box.home);
    // Turned off in Claude Code with its own /plugin, then the upgrade: no plugins record yet, so the first read records it On.
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'pdf@team': false } }));
    await rm(join(box.home, '.central-knot/plugins.json'));
    await box.markets.view();
    tools.push('pi-cli');
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual([due.ops.filter(op => op.newHere), due.newTools], [[], ['pi-cli']], 'nothing owed to Pi by itself');
    const pi = (await box.switchOf('pdf')).tools['pi-cli']!;
    assert.deepEqual([pi.act, pi.background, pi.offElsewhere], ['install-items', undefined, true]);
    // That check made Pi no longer new. Turned on again in Claude Code later, it is still not brought to Pi by itself (a tick on its box does it).
    await box.markets.noteJoined(due.newTools!, box.home);
    await put(join(box.home, '.claude/settings.json'), '{}');
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.newHere), []);
    assert.equal((await box.switchOf('pdf')).tools['pi-cli']!.act, 'install-items', 'its box is still empty, and a tick puts it in');
  } finally { await box.cleanup(); }
});

test('A tool new here is new for one check: a marketplace that can’t be read no longer keeps it new for good; a check that reached no marketplace doesn’t count', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await switchHome({ tools });
  try {
    const old = join(box.base, 'old');
    await marketplace(old, 'old', ['legacy']);
    await box.markets.add(old);
    await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: box.root } }, old: { source: { source: 'git', url: old } } }));
    await box.markets.install(box.root, 'team', 'pdf', ['claude-cli'], box.home);
    await box.markets.install(old, 'old', 'legacy', ['claude-cli'], box.home);
    await rm(join(box.home, '.central-knot/plugins.json'));
    await box.markets.view();
    // legacy's marketplace goes away; Pi is installed later.
    await rm(old, { recursive: true });
    tools.push('pi-cli');
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual([due.ops.filter(op => op.newHere).map(op => `${op.plugin}→${op.tool}`), due.newTools], [['pdf→pi-cli'], ['pi-cli']]);
    await box.markets.noteJoined(due.newTools!, box.home);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.newHere), [], 'taken out of Pi later, it is not put back');
    // Managed again while no marketplace can be read: that check doesn't count, and Pi stays new.
    await box.markets.toolManaged('pi-cli', box.home);
    await rm(box.root, { recursive: true });
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).newTools, []);
  } finally { await box.cleanup(); }
});

test('A click’s record write keeps what a check wrote while the click was reading: each write changes the record as it is then', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await switchHome({ tools });
  try {
    await box.markets.view();
    tools.push('pi-cli');
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    // The check notes Pi joined while the click is still reading the marketplaces: after the click has read the record (the
    // view asks why the move of parts from before the library waits once the record is read).
    let joined: Promise<void> | undefined;
    box.host.partsWait = () => { joined ??= box.markets.noteJoined(['pi-cli'], box.home); return undefined; };
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await joined;
    const record = await box.record();
    assert.deepEqual([record.tools, record.plugins.map(entry => [entry.plugin, entry.on])], [['claude-cli', 'pi-cli'], [['pdf', true]]]);
  } finally { await box.cleanup(); }
});

// ---------- Off, and a box unticked, keep the plugin installed: turned off by each tool's own switch ----------

/** Each file under `root`, by its path there, with the SHA-256 of its bytes. */
async function listing(root: string): Promise<Record<string, string>> {
  const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
  return Object.fromEntries(await Promise.all(files.map(async file => {
    const path = join(file.parentPath, file.name);
    return [slashPath(relative(root, path)), createHash('sha256').update(await readFile(path)).digest('hex')] as const;
  })));
}

/** switchHome with Claude Code and Codex (`tools`), with what pdf keeps in each, what an uninstall would lose of it, and its boxes. */
async function keptHome(tools: HarnessId[] = ['claude-cli', 'codex-cli']) {
  const id = 'pdf@team', box = await switchHome({ codex: true, tools }), config = () => readFile(join(box.home, '.codex/config.toml'), 'utf8');
  return { ...box,
    /** What pdf keeps in each tool while it is installed: its data, the options set for it, and a server of it turned off in Codex. */
    seed: async () => {
      await put(join(box.home, '.claude/plugins/data/pdf-team/state.log'), 'ran 3 times\n');
      await put(join(box.home, '.codex/plugins/data/pdf-team/state.log'), 'ran 2 times\n');
      await box.settings(now => { now.pluginConfigs = { [id]: { endpoint: 'https://issues.example.test' } }; });
      await put(join(box.home, '.codex/config.toml'), `${await config()}\n[plugins."${id}".mcp_servers.issues]\nenabled = false\n`);
    },
    /** What an uninstall would lose: Claude Code's data folder and install record, Codex's cached copy and data (each file by its SHA-256), the options saved for pdf, and Codex's switch on its server. */
    kept: async () => ({
      files: Object.fromEntries(Object.entries(await listing(box.home)).filter(([path]) => /^\.claude\/plugins\/(data\/|installed_plugins\.json$)|^\.codex\/plugins\//.test(path))),
      options: (await box.json('.claude/settings.json')).pluginConfigs?.[id],
      serverSwitch: /\[plugins\."pdf@team"\.mcp_servers\.issues\]\nenabled = false\n/.test(await config()),
    }),
    /** Each tool's box on pdf's page, ticked or not (pluginstatus.ts boxOf, from its mark). */
    boxes: async () => {
      const view = await box.markets.view(), entry = view.marketplaces.find(each => each.source === box.root)!;
      return Object.fromEntries(view.tools.map(tool => [tool, boxOf(view, entry, 'pdf', tool, toolMark(view, entry, 'pdf', tool, entry.switches!.pdf!.tools[tool])).ticked]));
    },
    /** The home as a profile switch reads it (profileplan.ts PluginHome): the plugins installed whole, and the plugins record. */
    pluginHome: async (): Promise<PluginHome> => {
      const page = { tools: [], library: {}, items: [] };
      return { pluginItems: await readPluginItems({ home: box.home, dataDir: '', binaries: {} }, tools), profiles: await readProfiles(box.home), skills: page, mcp: page, agents: page } as unknown as PluginHome;
    },
  };
}

test('Off, and a tool’s box unticked, turn the plugin off by each tool’s own switch and keep it installed: its data folder, saved options, install record, cached copy and Codex’s server switch keep their bytes after the click and after its Undo', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.seed();
    for (const [what, tool] of [['off', undefined], ['keep-out', 'claude-cli'], ['keep-out', 'codex-cli']] as const) {
      const before = await box.kept(), off = tool ? [tool] : ['claude-cli', 'codex-cli'], said = `${what}${tool ? ` ${tool}` : ''}`;
      box.calls.length = 0;
      const click = await box.markets.turn(box.root, 'pdf', what, tool, box.home);
      assert.deepEqual(box.calls, off.map(each => `whole pdf@team ${each} false`), `${said}: each tool’s own switch, and no uninstall`);
      assert.deepEqual(await box.kept(), before, `${said}: nothing it keeps is lost`);
      assert.deepEqual(await box.boxes(), { 'claude-cli': !off.includes('claude-cli'), 'codex-cli': !off.includes('codex-cli') }, `${said}: its box reads off where it was turned off`);
      box.calls.length = 0;
      await box.markets.undoTurn(box.root, 'pdf', click.before!, click.back!, box.home);
      assert.deepEqual(box.calls, off.map(each => `whole pdf@team ${each} true`).reverse(), `${said}, Undo: the same copy turned on again, last first`);
      assert.deepEqual([await box.kept(), await box.boxes()], [before, { 'claude-cli': true, 'codex-cli': true }], `${said}, Undo: as before the click`);
    }
  } finally { await box.cleanup(); }
});

// Uninstall… (a tool's own uninstall, recorded as its box unticked: pluginrecord.ts A TOOL'S BOX).
test('Uninstall from Codex, the plugin on in Claude Code too: Codex is kept out and only its own uninstall runs; Undo is the install; Off then On, the automatic updates and a profile leave Codex out', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    box.calls.length = 0;
    const out = await box.markets.turn(box.root, 'pdf', 'uninstall', 'codex-cli', box.home);
    assert.deepEqual([box.calls, (await box.record()).plugins.map(entry => [entry.on, entry.except]), out.back?.map(op => [op.tool, op.action])],
      [['uninstall pdf codex-cli'], [[true, ['codex-cli']]], [['codex-cli', 'install']]]);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const codex = (await box.switchOf('pdf')).tools['codex-cli']!;
    assert.deepEqual([box.calls.filter(call => call.includes('codex-cli')), codex.has, codex.act], [['uninstall pdf codex-cli'], 'none', undefined]);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.tool === 'codex-cli'), [], 'nothing waits for the automatic updates there');
    const skill = pluginLive(await box.pluginHome()).find(item => item.name === 'pdf')!;
    assert.deepEqual(pluginPlan({ items: [skill.id], switchesPluginItems: true }, [skill]).map(turn => [...turn.on, ...turn.held.map(held => held.tool)]), [], 'a profile ticking its skill reaches no Codex copy');
  } finally { await box.cleanup(); }
});

test('Uninstall from the last tool that has it turns the plugin Off, its except as it was, as the last untick does', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'uninstall', 'codex-cli', box.home);
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    assert.deepEqual([box.calls, (await box.record()).plugins.map(entry => [entry.on, entry.except])], [['uninstall pdf claude-cli'], [[false, ['codex-cli']]]]);
  } finally { await box.cleanup(); }
});

test('Uninstall of a plugin its marketplace no longer offers runs and gives no Undo: it can’t be installed again', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await put(join(box.root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'notes', source: './plugins/notes' }] }));
    box.calls.length = 0;
    const out = await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    assert.deepEqual([box.calls, out.back], [['uninstall pdf claude-cli'], []]);
  } finally { await box.cleanup(); }
});

test('Uninstall of a plugin the build’s marketplace keeps only for the tools that have it, or carries no files for, gives no Undo: it can’t be installed again', async () => {
  for (const bundled of [{ kept: ['pdf'] }, { unpackaged: ['pdf'] }]) {
    const box = await setup({ tools: ['claude-cli'], bundled: { folder: 'carried', ...bundled } });
    try {
      const carried = join(box.base, 'carried');
      await marketplace(carried, 'team', ['pdf']);
      await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' } });
      await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: carried } } }));
      const out = await box.markets.turn(carried, 'pdf', 'uninstall', 'claude-cli', box.home);
      assert.deepEqual([box.calls.filter(call => call.startsWith('uninstall')).length, out.back], [1, []], JSON.stringify(bundled));
    } finally { await box.cleanup(); }
  }
});

test('An uninstall’s Undo whose install fails leaves the record as the uninstall left it, and runs nothing more for a plugin that isn’t there', async () => {
  const box = await switchHome({ tools: ['claude-cli'], engine: { install: async (_context, _catalog, _plugin, tool) => ({ tool, outcome: 'failed', message: 'The marketplace is gone.', runs: [] }) } });
  try {
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' } });
    await box.settings(now => { now.enabledPlugins = { 'pdf@team': false }; });
    const out = await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    const left = await box.record();
    box.calls.length = 0;
    const undone = await box.markets.undoTurn(box.root, 'pdf', out.before!, out.back!, box.home);
    assert.deepEqual([out.back?.map(op => op.action), box.calls, await box.record(), undone.done.map(step => [step.action, step.report.outcome, step.report.message])],
      [['install', 'plugin-off'], [], left, [['install', 'failed', 'The marketplace is gone.']]]);
  } finally { await box.cleanup(); }
});

test('Codex keeps settings of its own for a plugin in its table, a server’s own environment among them, which its uninstall deletes; a table of the switch alone holds none', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const codex = async () => { const state = (await box.markets.view()).marketplaces.find(each => each.source === box.root)!.states.pdf!['codex-cli']!; return state.state === 'installed' && !!state.ownSettings; };
    const plain = await codex();
    await put(join(box.home, '.codex/config.toml'), `${await readFile(join(box.home, '.codex/config.toml'), 'utf8')}\n[plugins."pdf@team".mcp_servers.issues.env]\nREGION = "west"\n`);
    assert.deepEqual([plain, await codex()], [false, true]);
  } finally { await box.cleanup(); }
});

test('Claude Code’s saved options for a plugin are what its uninstall deletes: there where saved, declared now or not, and not where only declared', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const claude = async () => { const state = (await box.markets.view()).marketplaces.find(each => each.source === box.root)!.states.pdf!['claude-cli']!; return state.state === 'installed' && !!state.ownSettings; };
    const manifest = join(box.home, '.claude/plugins/cache/team/pdf/1.0.0/.claude-plugin/plugin.json');
    await put(manifest, JSON.stringify({ name: 'pdf', version: '1.0.0', userConfig: { region: { type: 'string' } } }));
    const declared = await claude();
    // An option an earlier version declared, still saved; this copy declares none.
    await put(manifest, JSON.stringify({ name: 'pdf', version: '1.0.0' }));
    await box.settings(now => { now.pluginConfigs = { 'pdf@team': { options: { region: 'west' } } }; });
    // The plugin's contents read when Uninstall…'s question opens carry it too, read then (pluginstate.ts readAgainNow).
    assert.deepEqual([declared, await claude(), (await box.markets.detail(box.root, 'pdf'))?.installed?.['claude-cli']?.ownSettings], [false, true, true]);
  } finally { await box.cleanup(); }
});

test('Uninstall of a copy off by Claude Code’s own switch: its Undo installs it and turns it off again, the record as it was', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.settings(now => { now.enabledPlugins = { 'pdf@team': false }; });
    const before = await box.record();
    box.calls.length = 0;
    const out = await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    assert.deepEqual([box.calls, out.back?.map(op => [op.tool, op.action])], [['uninstall pdf claude-cli'], [['claude-cli', 'install'], ['claude-cli', 'plugin-off']]]);
    box.calls.length = 0;
    await box.markets.undoTurn(box.root, 'pdf', out.before!, out.back!, box.home);
    assert.deepEqual([box.calls, await box.record()], [['install pdf claude-cli', 'whole pdf@team claude-cli false'], before]);
  } finally { await box.cleanup(); }
});

test('Uninstall is refused, the record as it was, for Claude Code’s copy from the Anthropic Directory, Copilot CLI’s live copy and a tool with no command-line tool', async () => {
  let clis: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const box = await setup({ tools: ['claude-cli', 'copilot-cli'], engine: { findClis: async () => ({ binaries: Object.fromEntries(clis.map(tool => [tool, '/bin/true'])), apps: {} }) } });
  try {
    const official = join(box.base, 'official'), team = join(box.base, 'team');
    await put(join(official, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'official', plugins: [{ name: 'incident-io', source: { source: 'git-subdir', url: 'https://github.com/incident-io/skills.git', path: 'plugins/incident-io' } }] }));
    await marketplace(team, 'team', ['pdf']);
    for (const root of [official, team]) await box.markets.add(root);
    const copy = join(box.home, '.claude/plugins/cache/anthropic-plugin-directory/incident-io/1.0.0');
    await put(join(copy, 'skills/incidents/SKILL.md'), '---\nname: incidents\ndescription: Incidents.\n---\n');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'incident.io@anthropic-plugin-directory': [{ scope: 'user', installPath: copy, version: '1.0.0', directoryRepositoryKey: 'github.com/incident-io/skills#plugins/incident-io' }] } }));
    await put(join(box.home, '.copilot/settings.json'), JSON.stringify({ extraKnownMarketplaces: { team: { source: { source: 'directory', path: team } } }, enabledPlugins: { 'pdf@team': true } }));
    const recorded = () => readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const refused = async (source: string, plugin: string, tool: HarnessId) => {
      const before = await recorded(), out = await box.markets.turn(source, plugin, 'uninstall', tool, box.home);
      return [out.stopped ?? out.done.map(step => step.report.message).join(' '), out.back ?? [], (await recorded()) === before];
    };
    assert.deepEqual(await refused(official, 'incident-io', 'claude-cli'), [FROM_DIRECTORY, [], true]);
    assert.deepEqual(await refused(team, 'pdf', 'copilot-cli'), ['It can’t be uninstalled there, so nothing was changed. Read the page again.', [], true]);
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' } });
    await put(join(box.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: team } } }));
    clis = ['copilot-cli'];
    assert.deepEqual(await refused(team, 'pdf', 'claude-cli'), ['Claude Code’s command-line tool wasn’t found.', [], true]);
    assert.deepEqual(box.calls.filter(call => call.startsWith('uninstall')), []);
  } finally { await box.cleanup(); }
});

test('Kept off, the plugin comes back as the same copy: a profile that ticks its skill and the automatic updates leave it off, and On turns it on where it was with nothing installed again', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.seed();
    const before = await box.kept();
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    // A profile ticking its skill: each tool's copy is held, its whole plugin off there; nothing turns the plugin on in Claude Code.
    const skill = pluginLive(await box.pluginHome()).find(item => item.name === 'pdf');
    assert.deepEqual(skill?.copies.map(copy => [copy.tool, copy.way]), [['claude-cli', 'plugin-off'], ['codex-cli', 'plugin-off']]);
    const profile = { items: [skill!.id], switchesPluginItems: true };
    assert.deepEqual([pluginPlan(profile, [skill!]).map(turn => [turn.on, turn.held.map(held => held.tool)]), wholeTurns(profile, [skill!])], [[[[], ['claude-cli', 'codex-cli']]], []]);
    // Its marketplace offers a newer version: nothing is due for a copy kept off.
    const manifest = join(box.root, '.claude-plugin/marketplace.json'), read = JSON.parse(await readFile(manifest, 'utf8'));
    await put(manifest, JSON.stringify({ ...read, plugins: read.plugins.map((plugin: { name: string }) => (plugin.name === 'pdf' ? { ...plugin, version: '2.0.0' } : plugin)) }));
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.plugin === 'pdf'), []);
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual([box.calls, await box.kept()], [['whole pdf@team claude-cli true', 'whole pdf@team codex-cli true'], before]);
  } finally { await box.cleanup(); }
});

test('A box unticked keeps the plugin in that tool, off; a tool new here still gets the plugin, which is On', async () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const box = await keptHome(tools);
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    tools.push('pi-cli');
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual([(await box.switchOf('pdf')).tools['claude-cli']!.has, due.ops.filter(op => op.newHere).map(op => [op.tool, op.action])], ['whole', [['pi-cli', 'install-items']]]);
  } finally { await box.cleanup(); }
});

test('Add turns on no copy he turned off himself: found off in Claude Code and Codex with no entry here, Add records it On and runs nothing there', async () => {
  const box = await keptHome();
  try {
    await box.markets.view();
    // Installed by hand in both, then turned off there with each tool's own switch.
    await box.markets.install(box.root, 'team', 'notes', ['claude-cli', 'codex-cli'], box.home);
    for (const tool of ['claude-cli', 'codex-cli'] as const) await box.markets.setWhole(box.root, 'team', 'notes', tool, false, box.home);
    box.calls.length = 0;
    const added = await box.markets.turn(box.root, 'notes', 'add', undefined, box.home);
    assert.deepEqual([box.calls, added.done.filter(step => step.report.changed), (await box.record()).plugins.map(entry => [entry.plugin, entry.on])], [[], [], [['notes', true]]]);
  } finally { await box.cleanup(); }
});

test('A copy whose files can’t be read is left as it is by Off, and the result says so: Codex’s cache gone, its entry and its server’s switch stay', async () => {
  const box = await keptHome();
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await box.seed();
    await rm(join(box.home, '.codex/plugins/cache/team/pdf'), { recursive: true });
    box.calls.length = 0;
    const off = await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    assert.deepEqual([box.calls, (await box.kept()).serverSwitch], [['whole pdf@team claude-cli false'], true]);
    assert.deepEqual(off.done.filter(step => step.tool === 'codex-cli').map(step => [step.report.outcome, step.report.message]), [['held', 'Codex lists it, but its files are not in its plugin cache: left as it is.']]);
    const view = await box.markets.view(), entry = view.marketplaces.find(each => each.source === box.root)!;
    assert.equal(toolMark(view, entry, 'pdf', 'codex-cli', entry.switches!.pdf!.tools['codex-cli']).words, 'Codex lists it, but its files are not in its plugin cache. The plugin is off.', 'its box says why once');
  } finally { await box.cleanup(); }
});

test('Copilot CLI’s live copy turned off with Copilot CLI’s own command reads Off, kept installed: box unticked, automatic updates and profiles leave it off, and a tick turns it on via setWhole', async () => {
  const box = await switchHome({
    tools: ['copilot-cli'],
    engine: {
      findClis: async () => ({ binaries: { 'copilot-cli': '/bin/true' }, apps: {} }),
      setWhole: async (_context, marketplace, plugin, tool, on) => {
        box.calls.push(`whole ${plugin}@${marketplace} ${tool} ${on}`);
        const now = await box.json('.copilot/settings.json');
        await put(join(box.home, '.copilot/settings.json'), JSON.stringify({ ...now, enabledPlugins: { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: on } }));
        return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
      },
    },
  });
  try {
    await put(join(box.home, '.copilot/settings.json'), JSON.stringify({
      extraKnownMarketplaces: { team: { source: { source: 'directory', path: box.root } } },
      enabledPlugins: { 'pdf@team': true },
    }));
    await box.markets.view();
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    assert.deepEqual(box.calls, ['whole pdf@team copilot-cli false'], 'Off runs setWhole, never uninstall');
    const view = await box.markets.view(), entry = view.marketplaces.find(each => each.source === box.root)!;
    const mark = toolMark(view, entry, 'pdf', 'copilot-cli', entry.switches!.pdf!.tools['copilot-cli']);
    const boxState = boxOf(view, entry, 'pdf', 'copilot-cli', mark);
    assert.deepEqual([mark.mark, boxState.ticked], ['kept-off', false]);
    const page = { tools: [], library: {}, items: [] };
    const home = { pluginItems: await readPluginItems({ home: box.home, dataDir: '', binaries: {} }, ['copilot-cli']), profiles: await readProfiles(box.home), skills: page, mcp: page, agents: page } as unknown as PluginHome;
    const skill = pluginLive(home).find(item => item.name === 'pdf');
    assert.deepEqual(skill?.copies.map(copy => [copy.tool, copy.way]), [['copilot-cli', 'plugin-off']]);
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.plugin === 'pdf'), []);
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'let-in', 'copilot-cli', box.home);
    assert.deepEqual(box.calls, ['whole pdf@team copilot-cli true'], 'a tick turns the kept copy on through setWhole');
  } finally { await box.cleanup(); }
});

test('Undo of a fresh install of Copilot CLI’s live copy restores the record without writing an entry, reads Off, kept installed, says turned off (never removed), and a tick turns it on', async () => {
  const box = await switchHome({
    tools: ['claude-cli', 'copilot-cli'],
    engine: {
      findClis: async () => ({ binaries: { 'claude-cli': '/bin/true', 'copilot-cli': '/bin/true' }, apps: {} }),
      install: async (_context, catalog, plugin, tool) => {
        box.calls.push(`install ${plugin}@${catalog.name} ${tool}`);
        if (tool === 'copilot-cli') {
          const now = await box.json('.copilot/settings.json');
          await put(join(box.home, '.copilot/settings.json'), JSON.stringify({
            ...now,
            extraKnownMarketplaces: { ...now.extraKnownMarketplaces, [catalog.name]: { source: { source: 'directory', path: catalog.source } } },
            enabledPlugins: { ...now.enabledPlugins, [`${plugin}@${catalog.name}`]: true },
          }));
        } else {
          await claudeHas(box.home, catalog.name, { [plugin]: { version: '1.0.0' } });
        }
        return { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true, ...(tool === 'copilot-cli' ? { live: true as const } : {}) };
      },
      uninstall: async (_context, marketplace, plugin, tool) => {
        box.calls.push(`uninstall ${plugin}@${marketplace} ${tool}`);
        if (tool === 'copilot-cli') {
          const now = await box.json('.copilot/settings.json');
          await put(join(box.home, '.copilot/settings.json'), JSON.stringify({
            ...now,
            enabledPlugins: { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: false },
          }));
        } else {
          const now = await box.json('.claude/plugins/installed_plugins.json');
          const plugins = { ...(now.plugins ?? {}) };
          delete plugins[`${plugin}@${marketplace}`];
          await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
        }
        return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
      },
      setWhole: async (_context, marketplace, plugin, tool, on) => {
        box.calls.push(`whole ${plugin}@${marketplace} ${tool} ${on}`);
        const now = await box.json('.copilot/settings.json');
        await put(join(box.home, '.copilot/settings.json'), JSON.stringify({ ...now, enabledPlugins: { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: on } }));
        return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
      },
    },
  });
  try {
    await box.markets.view();
    // Case 1: tick Copilot CLI's box on a never-installed live plugin (no record), then Undo.
    box.calls.length = 0;
    const ticked = await box.markets.turn(box.root, 'pdf', 'let-in', 'copilot-cli', box.home);
    assert.deepEqual([ticked.before, box.calls], [null, ['install pdf@team copilot-cli']]);
    assert.equal(undoTitle(ticked.back!, { plugin: 'pdf' }),
      'Reverses what changed for pdf, through each tool’s own command or switch: turns it off in Copilot CLI, kept installed.');
    box.calls.length = 0;
    const undone = await box.markets.undoTurn(box.root, 'pdf', ticked.before!, ticked.back!, box.home);
    assert.deepEqual(box.calls, ['uninstall pdf@team copilot-cli']);
    assert.equal(resultSentence(resultLines(undone.done, true), true), 'Undone: pdf turned off in Copilot CLI.');
    const saved = (await box.record()).plugins.find(each => each.plugin === 'pdf');
    assert.equal(saved, undefined, 'live Undo restores the missing record without writing an entry');
    const view = await box.markets.view(), entry = view.marketplaces.find(each => each.source === box.root)!;
    const mark = toolMark(view, entry, 'pdf', 'copilot-cli', entry.switches!.pdf!.tools['copilot-cli']);
    assert.deepEqual([foundIn(view, entry, 'pdf'), mark.mark, boxOf(view, entry, 'pdf', 'copilot-cli', mark)], [[], 'kept-off', { ticked: false }]);
    // A tick afterwards turns the live copy back on through setWhole (one install, never uninstall).
    box.calls.length = 0;
    await box.markets.turn(box.root, 'pdf', 'let-in', 'copilot-cli', box.home);
    assert.deepEqual(box.calls, ['whole pdf@team copilot-cli true']);

    // Case 2: turn On a never-installed live plugin (no record) across Claude Code and Copilot CLI, then Undo.
    box.calls.length = 0;
    const turnedOn = await box.markets.turn(box.root, 'notes', 'on', undefined, box.home);
    assert.equal(turnedOn.before, null);
    assert.equal(undoTitle(turnedOn.back!, { plugin: 'notes' }),
      'Reverses what changed for notes, through each tool’s own command or switch: uninstalls it from Claude Code and turns it off in Copilot CLI, kept installed.');
    box.calls.length = 0;
    const undoneOn = await box.markets.undoTurn(box.root, 'notes', turnedOn.before!, turnedOn.back!, box.home);
    assert.equal(resultSentence(resultLines(undoneOn.done, true), true), 'Undone: notes removed from Claude Code; turned off in Copilot CLI.');
    const notesSaved = (await box.record()).plugins.find(each => each.plugin === 'notes');
    assert.equal(notesSaved, undefined, 'live Undo restores the missing record without writing an entry');
    const view2 = await box.markets.view(), entry2 = view2.marketplaces.find(each => each.source === box.root)!;
    assert.deepEqual([foundIn(view2, entry2, 'notes'), toolMark(view2, entry2, 'notes', 'copilot-cli', entry2.switches!.notes!.tools['copilot-cli']).mark], [[], 'kept-off']);

    // Case 3: installed by hand in Claude Code (no record), tick Copilot CLI's box, then Undo keeps Claude Code On and Copilot CLI kept out.
    await put(join(box.root, 'plugins/extra/skills/extra/SKILL.md'), '---\nname: extra\ndescription: extra\n---\n');
    await put(join(box.root, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: ['pdf', 'notes', 'extra'].map(name => ({ name, source: `./plugins/${name}` })),
    }));
    await claudeHas(box.home, 'team', { extra: { version: '1.0.0' } });
    await box.markets.view(true);
    box.calls.length = 0;
    const tickedExtra = await box.markets.turn(box.root, 'extra', 'let-in', 'copilot-cli', box.home);
    assert.equal(tickedExtra.before, null);
    const undoneExtra = await box.markets.undoTurn(box.root, 'extra', tickedExtra.before!, tickedExtra.back!, box.home);
    assert.equal(resultSentence(resultLines(undoneExtra.done, true), true), 'Undone: extra turned off in Copilot CLI.');
    const extraSaved = (await box.record()).plugins.find(each => each.plugin === 'extra');
    assert.equal(extraSaved, undefined, 'live Undo restores the missing record without writing an entry');
    const view3 = await box.markets.view(), entry3 = view3.marketplaces.find(each => each.source === box.root)!;
    assert.deepEqual([
      foundIn(view3, entry3, 'extra'),
      toolMark(view3, entry3, 'extra', 'claude-cli', entry3.switches!.extra!.tools['claude-cli']).mark,
      toolMark(view3, entry3, 'extra', 'copilot-cli', entry3.switches!.extra!.tools['copilot-cli']).mark,
    ], [['claude-cli'], 'installed', 'kept-off']);
  } finally { await box.cleanup(); }
});

test('pluginCopy and skillPluginFile open the Find hit’s own marketplace source when two marketplaces share a name, start no fetch, and return undefined when no local copy exists', async () => {
  let remoteFetches = 0;
  const box = await setup({ engine: { readRemotePlugin: async () => { remoteFetches++; return { problem: 'should not fetch' }; } } });
  try {
    const orig = join(box.base, 'orig-market'), fork = join(box.base, 'fork-market'), unlisted = join(box.base, 'unlisted-market');
    for (const [root, body] of [[orig, 'Original copy.'], [fork, 'Fork-only guidance.'], [unlisted, 'Unlisted copy.']] as const) {
      await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'docs', source: './plugins/docs' }] }));
      await put(join(root, 'plugins/docs/skills/pdf-reader/SKILL.md'), `---\nname: pdf-reader\ndescription: Reads PDFs.\n---\n${body}\n`);
    }
    const uncloned = 'https://github.com/acme/uncloned.git';
    await box.markets.add(orig);
    await box.markets.add(fork);
    await put(join(box.host.dataDir, 'marketplaces.json'), JSON.stringify([orig, fork, uncloned], null, 2));
    box.calls.length = 0;

    const ctx = { home: box.home, dataDir: box.host.dataDir, binaries: {} };
    const lookup = (market: string, plugin: string, source?: string) => box.markets.pluginCopy(market, plugin, source);
    const fromFork = await skillPluginFile(ctx, { marketName: 'team', plugin: 'docs', part: 'skills/pdf-reader', from: 'marketplace', source: fork }, 'SKILL.md', lookup);
    assert.equal(fromFork?.directory, join(fork, 'plugins/docs/skills/pdf-reader'));
    assert.match(fromFork?.text ?? '', /Fork-only guidance\./);
    // Unlisted source and an added Git marketplace with no local clone return undefined and start zero fetches.
    const fromUnlisted = await skillPluginFile(ctx, { marketName: 'team', plugin: 'docs', part: 'skills/pdf-reader', from: 'marketplace', source: unlisted }, 'SKILL.md', lookup);
    const fromUncloned = await skillPluginFile(ctx, { marketName: 'team', plugin: 'docs', part: 'skills/pdf-reader', from: 'marketplace', source: uncloned }, 'SKILL.md', lookup);
    assert.deepEqual([fromUnlisted, fromUncloned, box.calls, remoteFetches], [undefined, undefined, [], 0]);
  } finally { await box.cleanup(); }
});

test('a cold-cache Find click on a cached Git marketplace opens no sibling plugin skills to count parts, and a later Plugins view still has counts', async () => {
  const box = await setup();
  try {
    const gitSource = 'https://github.com/acme/cached-team.git';
    const cached = engine.catalogFolder({ dataDir: join(box.host.dataDir, 'plugins') }, gitSource);
    await put(join(cached, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: [
        { name: 'docs', source: './plugins/docs' },
        { name: 'other', source: './plugins/other' },
      ],
    }));
    await put(join(cached, 'plugins/docs/.claude-plugin/plugin.json'), JSON.stringify({
      name: 'docs', version: '1.0.0', skills: ['../other/skills/sneaky'],
    }));
    await put(join(cached, 'plugins/docs/skills/pdf-reader/SKILL.md'), '---\nname: pdf-reader\ndescription: Reads PDFs.\n---\nFrom cached git copy.\n');
    await put(join(cached, 'plugins/other/skills/sneaky/SKILL.md'), '---\nname: sneaky\ndescription: Sibling skill.\n---\nSibling text.\n');
    await put(join(cached, 'plugins/other/skills/helper/SKILL.md'), '---\nname: helper\ndescription: Other plugin skill.\n---\nHelper text.\n');
    await put(join(box.host.dataDir, 'marketplaces.json'), JSON.stringify([gitSource], null, 2));

    const opened: string[] = [];
    const origPromiseOpen = fs.promises.open;
    fs.promises.open = ((path: fs.PathLike, ...rest: unknown[]) => {
      if (typeof path === 'string') {
        try {
          opened.push(realpathSync(path));
        } catch {
          opened.push(path);
        }
      }
      return (origPromiseOpen as (...args: unknown[]) => unknown).call(fs.promises, path, ...rest);
    }) as typeof fs.promises.open;
    syncBuiltinESMExports();
    const ctx = { home: box.home, dataDir: box.host.dataDir, binaries: {} };
    const lookup = (market: string, plugin: string, source?: string) => box.markets.pluginCopy(market, plugin, source);
    let read;
    try {
      read = await skillPluginFile(ctx, { marketName: 'team', plugin: 'docs', part: 'skills/pdf-reader', from: 'marketplace', source: gitSource }, 'SKILL.md', lookup);
    } finally {
      fs.promises.open = origPromiseOpen;
      syncBuiltinESMExports();
    }
    assert.equal(read?.directory, join(cached, 'plugins/docs/skills/pdf-reader'));
    assert.match(read?.text ?? '', /From cached git copy\./);
    const siblingSkillOpens = opened.map(slashPath).filter(path => path.includes('/plugins/other/skills/'));
    assert.deepEqual(siblingSkillOpens, [], 'cold-cache click opens no sibling plugin SKILL.md to count parts');

    // Visiting Plugin marketplaces afterwards still computes component counts for every plugin in the cached Git marketplace.
    const shown = await box.markets.view();
    const market = shown.marketplaces.find(entry => entry.source === gitSource);
    assert.equal(market?.plugins.find(plugin => plugin.name === 'other')?.components?.skills, 2);
  } finally { await box.cleanup(); }
});

test('Turning off the last copy that is on turns the plugin Off even when other copies were turned off in their tools’ own files', async () => {
  const box = await switchHome({ codex: true, tools: ['claude-cli', 'copilot-cli', 'codex-cli'] });
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.on, entry.except]), [[true, []]]);
    // Two copies turned off in their tools' own files (not in except): Claude Code is the last copy on.
    const copilotCopy = join(box.home, '.copilot/installed-plugins/team/pdf');
    await put(join(copilotCopy, 'skills/pdf/SKILL.md'), '---\nname: pdf\ndescription: pdf\n---\n');
    await put(join(box.home, '.copilot/settings.json'), JSON.stringify({ extraKnownMarketplaces: { team: { source: { source: 'git', url: box.root } } } }));
    await put(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [{ name: 'pdf', marketplace: 'team', version: '1.0.0', cache_path: copilotCopy, enabled: false }] }));
    await put(join(box.home, '.codex/config.toml'), `[marketplaces.team]\nsource = "${box.root}"\n\n[plugins."pdf@team"]\nenabled = false\n`);
    const before = (await box.markets.view()).marketplaces.find(entry => entry.source === box.root)!.states.pdf!;
    assert.deepEqual((['claude-cli', 'copilot-cli', 'codex-cli'] as HarnessId[]).map(t => { const st = before[t]; return st?.state === 'installed' && !!st.off; }), [false, true, true]);
    const off = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    assert.equal((await box.record()).plugins[0]!.on, false, 'no copy left on: record flips Off');
    // Undo turns Claude Code back on and restores the record to On with no tool in except.
    await box.markets.undoTurn(box.root, 'pdf', off.before!, off.back!, box.home);
    assert.deepEqual((await box.record()).plugins.map(entry => [entry.on, entry.except]), [[true, []]]);
  } finally { await box.cleanup(); }
});

test('A one-tool click writes nothing and returns the refusal when that tool is held or unread, while a record-only keep-out still writes', async () => {
  let claudeCli = true;
  const box = await switchHome({
    codex: true,
    pi: false,
    tools: ['claude-cli', 'codex-cli'],
    engine: { findClis: async () => ({ binaries: { ...(claudeCli ? { 'claude-cli': '/bin/true' } : {}), 'codex-cli': '/bin/true' }, apps: {} }) },
  });
  try {
    const recPath = join(box.home, '.central-knot/plugins.json');
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    // 1. Copy is on in Claude Code, Claude's CLI is unavailable: one-tool keep-out refuses without writing plugins.json.
    claudeCli = false;
    const viewOn = await box.markets.view();
    const entryOn = viewOn.marketplaces.find(entry => entry.source === box.root)!;
    const boxOn = boxOf(viewOn, entryOn, 'pdf', 'claude-cli', toolMark(viewOn, entryOn, 'pdf', 'claude-cli', entryOn.switches!.pdf!.tools['claude-cli']));
    const claudeWhy = boxOn.off!;
    assert.ok(claudeWhy, 'Claude Code’s box is held with its own words');
    box.calls.length = 0;
    const recBeforeKeepOut = await readFile(recPath, 'utf8');
    const heldOut = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    assert.equal(await readFile(recPath, 'utf8'), recBeforeKeepOut, 'held keep-out leaves plugins.json byte for byte');
    assert.deepEqual([box.calls, heldOut.back, heldOut.done.map(step => [step.tool, step.report.outcome, step.report.message])],
      [[], [], [['claude-cli', 'held', claudeWhy]]]);

    // 2. Copy is kept off in Claude Code, Claude's CLI is unavailable: one-tool let-in refuses without writing plugins.json.
    claudeCli = true;
    await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    claudeCli = false;
    const viewOff = await box.markets.view();
    const entryOff = viewOff.marketplaces.find(entry => entry.source === box.root)!;
    const boxOff = boxOf(viewOff, entryOff, 'pdf', 'claude-cli', toolMark(viewOff, entryOff, 'pdf', 'claude-cli', entryOff.switches!.pdf!.tools['claude-cli']));
    assert.equal(boxOff.off, claudeWhy);
    box.calls.length = 0;
    const recBeforeLetIn = await readFile(recPath, 'utf8');
    const heldIn = await box.markets.turn(box.root, 'pdf', 'let-in', 'claude-cli', box.home);
    assert.equal(await readFile(recPath, 'utf8'), recBeforeLetIn, 'held let-in leaves plugins.json byte for byte');
    assert.deepEqual([box.calls, heldIn.back, heldIn.done.map(step => [step.tool, step.report.outcome, step.report.message])],
      [[], [], [['claude-cli', 'held', claudeWhy]]]);

    // 3. Claude Code's own plugin record is unreadable: one-tool let-in refuses without writing plugins.json.
    claudeCli = true;
    const claudeInstalledPath = join(box.home, '.claude/plugins/installed_plugins.json');
    const savedInstalled = await readFile(claudeInstalledPath, 'utf8');
    await put(claudeInstalledPath, '{not json');
    box.calls.length = 0;
    const recBeforeUnread = await readFile(recPath, 'utf8');
    const unreadIn = await box.markets.turn(box.root, 'pdf', 'let-in', 'claude-cli', box.home);
    assert.equal(await readFile(recPath, 'utf8'), recBeforeUnread, 'unreadable record leaves plugins.json byte for byte');
    assert.deepEqual([box.calls, unreadIn.back, unreadIn.done.map(step => [step.tool, step.report.outcome, step.report.message])],
      [[], [], [['claude-cli', 'held', recordUnread('claude-cli')]]]);

    // 4. Record-only keep-out (nothing installed in Claude Code, record wants it in): still writes except without running anything.
    await put(claudeInstalledPath, savedInstalled);
    await box.markets.turn(box.root, 'pdf', 'let-in', 'claude-cli', box.home);
    await put(claudeInstalledPath, JSON.stringify({ version: 2, plugins: {} }));
    box.calls.length = 0;
    const recordOnly = await box.markets.turn(box.root, 'pdf', 'keep-out', 'claude-cli', box.home);
    assert.deepEqual([box.calls, (await box.record()).plugins[0]!.except, recordOnly.done], [[], ['claude-cli'], []]);
  } finally { await box.cleanup(); }
});

test('Unreadable Claude Code settings.json reports ownSettings unknown in detail, carries deleted unknown through turn, undoTurn and IPC validation', async () => {
  const box = await switchHome({
    codex: true,
    tools: ['claude-cli', 'codex-cli'],
    engine: {
      uninstall: async (context, marketplace, plugin, tool) => {
        const listedPath = join(context.home, '.claude/plugins/installed_plugins.json');
        const listed = JSON.parse(await readFile(listedPath, 'utf8')).plugins ?? {};
        delete listed[`${plugin}@${marketplace}`];
        await put(listedPath, JSON.stringify({ version: 2, plugins: listed }));
        return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
      },
    },
  });
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const settingsPath = join(box.home, '.claude/settings.json');
    const brokenSettings = '{"pluginConfigs":{"pdf@team":{"theme":"dark"}}, broken';
    await put(settingsPath, brokenSettings);
    const det = await box.markets.detail(box.root, 'pdf');
    assert.equal(det?.installed?.['claude-cli']?.ownSettings, 'unknown');

    const gone = await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    assert.equal(await readFile(settingsPath, 'utf8'), brokenSettings, 'broken settings.json stays untouched byte for byte');
    assert.equal(gone.done[0]?.deleted, 'unknown');
    assert.equal(gone.back?.[0]?.deleted, 'unknown');

    const undone = await box.markets.undoTurn(box.root, 'pdf', gone.before!, gone.back!, box.home);
    assert.equal(await readFile(settingsPath, 'utf8'), brokenSettings, 'broken settings.json stays untouched after Undo');
    assert.equal(undone.done[0]?.deleted, 'unknown');

    // Readable settings with saved options: uninstall marks deleted: true on both done (for the result) and back (for Undo).
    await put(settingsPath, JSON.stringify({ pluginConfigs: { 'pdf@team': { options: { theme: 'dark' } } } }));
    const goneKnown = await box.markets.turn(box.root, 'pdf', 'uninstall', 'claude-cli', box.home);
    assert.equal(goneKnown.done[0]?.deleted, true);
    assert.equal(goneKnown.back?.[0]?.deleted, true);

    // IPC sanitizer accepts deleted: 'unknown' on plugins:undo-turn (reaching writeAccess instead of malformed refusal) and rejects unknown strings.
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, {
      home: () => ({ home: box.home, actual: true }),
      read: async () => ({ tools: ['claude-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }),
      dataDir: join(box.base, 'ipc-data'),
      pickFolder: async () => undefined,
      openExternal: async () => {},
    });
    const accepted = await handlers.get('plugins:undo-turn')!(box.root, 'pdf', gone.before, [{ source: box.root, marketName: 'team', plugin: 'pdf', tool: 'claude-cli', action: 'install', deleted: 'unknown' }], box.home) as { stopped?: string };
    assert.equal(accepted.stopped, 'Preview only here.');
    const rejected = await handlers.get('plugins:undo-turn')!(box.root, 'pdf', gone.before, [{ source: box.root, marketName: 'team', plugin: 'pdf', tool: 'claude-cli', action: 'install', deleted: 'bogus' }], box.home) as { stopped?: string };
    assert.equal(rejected.stopped, 'That request was malformed, so nothing ran.');
  } finally { await box.cleanup(); }
});

test('detail projects authoritative offeredItems from pluginFiles -> pluginItems for skills (root, renamed, duplicate), agents (agent.md, doc, broken), and MCP (punctuation, relative, SSE)', async t => {
  const box = await setup({ pi: true });
  const mkt = join(box.base, 'market');
  try {
    await put(join(mkt, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: [
        { name: 'Root-Kit', source: './plugins/root-dir', version: '1.0.0' },
        { name: 'mixed-kit', source: './plugins/mixed-kit', version: '1.0.0', skills: ['./extra/dup'] },
      ],
    }));
    // Root skill at plugin root (.): frontmatter display name differs from catalog plugin name -> key must come from plugin.name ('root-kit').
    await put(join(mkt, 'plugins/root-dir/SKILL.md'), '---\nname: display-only\ndescription: Root skill.\n---\nBody.\n');
    // Folder skill with renamed frontmatter -> key comes from leaf folder ('folder-key'), not frontmatter ('Fancy Title').
    await put(join(mkt, 'plugins/mixed-kit/skills/folder-key/SKILL.md'), '---\nname: Fancy Title\ndescription: Folder skill.\n---\nBody.\n');
    // Duplicate skills in two folders sharing leaf name 'dup' -> both marked unreadable + leftOut.
    await put(join(mkt, 'plugins/mixed-kit/skills/dup/SKILL.md'), '---\nname: dup\ndescription: First dup.\n---\nA.\n');
    await put(join(mkt, 'plugins/mixed-kit/extra/dup/SKILL.md'), '---\nname: dup\ndescription: Second dup.\n---\nB.\n');
    // Agents: .agent.md stripped via nameOfFile -> 'lead'; plain markdown without frontmatter omitted; broken frontmatter marked unreadable.
    await put(join(mkt, 'plugins/mixed-kit/agents/lead.agent.md'), '---\nname: Lead Reviewer\ndescription: Reviews.\n---\nPrompt.\n');
    await put(join(mkt, 'plugins/mixed-kit/agents/index.md'), '# Just a doc with no frontmatter\n');
    await put(join(mkt, 'plugins/mixed-kit/agents/broken.md'), '---\nname: [unclosed\n---\nPrompt.\n');
    // MCP servers: punctuation kept ('org/tracker.v1'), relative command left out, SSE carries per-tool cannot for Pi/OpenCode/Antigravity.
    await put(join(mkt, 'plugins/mixed-kit/.mcp.json'), JSON.stringify({
      mcpServers: {
        'Org/Tracker.v1': { command: 'npx', args: ['-y', '@example/tracker'] },
        'local-script': { command: './run.sh' },
        'live-sse': { type: 'sse', url: 'https://sse.example.test/events' },
      },
    }));
    await box.markets.add(mkt);

    const rootDetail = await box.markets.detail(mkt, 'Root-Kit');
    assert.ok(rootDetail?.offeredItems, 'root detail carries offeredItems');
    assert.deepEqual(rootDetail.offeredItems, [{ kind: 'skill', path: '.', key: 'root-kit', name: 'Root-Kit' }]);

    const mixed = await box.markets.detail(mkt, 'mixed-kit');
    assert.ok(mixed?.offeredItems, 'mixed detail carries offeredItems');
    const byPath = (kind: string, path: string) => mixed.offeredItems!.find(item => item.kind === kind && item.path === path);

    assert.deepEqual(byPath('skill', 'skills/folder-key'), { kind: 'skill', path: 'skills/folder-key', key: 'folder-key', name: 'folder-key' });
    assert.equal(byPath('skill', 'skills/dup')?.leftOut, true);
    assert.match(byPath('skill', 'skills/dup')?.unreadable ?? '', /two skills/);
    assert.equal(byPath('skill', 'extra/dup')?.leftOut, true);

    assert.deepEqual(byPath('agent', 'agents/lead.agent.md'), { kind: 'agent', path: 'agents/lead.agent.md', key: 'lead', name: 'lead' });
    assert.equal(byPath('agent', 'agents/index.md'), undefined, 'plain markdown doc with no frontmatter is omitted from offeredItems');
    assert.ok(byPath('agent', 'agents/broken.md')?.unreadable, 'broken agent frontmatter is marked unreadable');

    assert.deepEqual(byPath('mcp', 'mcp/Org/Tracker.v1'), { kind: 'mcp', path: 'mcp/Org/Tracker.v1', key: 'org/tracker.v1', name: 'Org/Tracker.v1' });
    assert.equal(byPath('mcp', 'mcp/local-script')?.leftOut, true);
    assert.match(byPath('mcp', 'mcp/local-script')?.unreadable ?? '', /files from the repository/);
    assert.equal(byPath('mcp', 'mcp/live-sse')?.unreadable, undefined);
    assert.match(byPath('mcp', 'mcp/live-sse')?.cannot?.['pi-cli'] ?? '', /SSE/);
    assert.match(byPath('mcp', 'mcp/live-sse')?.cannot?.['opencode-cli'] ?? '', /SSE/);
    assert.match(byPath('mcp', 'mcp/live-sse')?.cannot?.['antigravity-cli'] ?? '', /SSE/);

    // Frontmatter-less SKILL.md projects per-tool cannot for Pi and OpenCode while Antigravity stays loadable.
    await put(join(mkt, 'plugins/mixed-kit/skills/no-fm/SKILL.md'), '# Plain markdown\nNo YAML frontmatter here.\n');
    const withNoFm = await box.markets.detail(mkt, 'mixed-kit');
    const noFm = withNoFm?.offeredItems?.find(item => item.kind === 'skill' && item.path === 'skills/no-fm');
    assert.ok(noFm, 'frontmatter-less skill is projected in offeredItems');
    assert.match(noFm.cannot?.['pi-cli'] ?? '', /YAML frontmatter/);
    assert.match(noFm.cannot?.['opencode-cli'] ?? '', /YAML frontmatter/);
    assert.equal(noFm.cannot?.['antigravity-cli'], undefined, 'Antigravity stays eligible for frontmatter-less skill');

    // Unreadable deeper file inside a skill folder isolates offeredItems projection failure without discarding readable preview or README.
    await put(join(mkt, 'plugins/mixed-kit/README.md'), '# Mixed kit README\n');
    const locked = join(mkt, 'plugins/mixed-kit/skills/folder-key/sub/locked.txt');
    await put(locked, 'cannot read\n');
    await chmod(locked, 0o000);
    try {
      const isolated = await box.markets.detail(mkt, 'mixed-kit');
      assert.ok(isolated, 'detail still returns readable preview when offeredItems projection fails');
      assert.equal(isolated.offered, true);
      assert.equal(isolated.offeredItems, undefined, 'failed projection omits offeredItems cleanly');
      assert.equal(isolated.skills.some(s => s.path === 'skills/folder-key'), true, 'readable skill preview survives');
      assert.match(isolated.readme ?? '', /Mixed kit README/, 'README survives');

      // pendingUpdates and native update copy comparison do not run offeredItems projection (and never hash deep skill files).
      await put(join(mkt, 'plugins/mixed-kit/skills/folder-key/sub/deep.txt'), 'deep payload\n');
      let hashedDeep = 0;
      const origStream = fs.createReadStream;
      t.mock.method(fs, 'createReadStream', ((...args: Parameters<typeof origStream>) => {
        if (String(args[0]).endsWith('deep.txt')) hashedDeep++;
        return origStream(...args);
      }) as typeof origStream);
      syncBuiltinESMExports();
      let differsSaw: boolean | undefined;
      const updBox = await setup({
        pi: true,
        engine: {
          update: async (_ctx, _cat, _plugin, tool, differs) => {
            differsSaw = await differs?.();
            return { tool, outcome: 'updated', message: 'Updated.', runs: [], changed: true };
          },
        },
      });
      try {
        await updBox.markets.add(mkt);
        const claudeCache = join(updBox.home, '.claude/plugins/cache/team/mixed-kit/1.0.0');
        await put(join(claudeCache, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'mixed-kit', version: '1.0.0' }));
        await put(join(claudeCache, 'skills/folder-key/SKILL.md'), '---\nname: Fancy Title\ndescription: Older copy.\n---\nOld.\n');
        await put(join(updBox.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({
          version: 2,
          plugins: { 'mixed-kit@team': [{ scope: 'user', installPath: claudeCache, version: '1.0.0' }] },
        }));
        const pending = await updBox.markets.pendingUpdates(updBox.home);
        assert.equal(pending.ops.some(op => op.plugin === 'mixed-kit' && op.tool === 'claude-cli' && op.action === 'update'), true, 'pendingUpdates detects copy diff without offeredItems projection');
        const updated = await updBox.markets.update(mkt, 'team', 'mixed-kit', ['claude-cli'], updBox.home);
        assert.deepEqual([updated.reports[0]?.outcome, differsSaw], ['updated', true], 'native update copy comparison runs without offeredItems projection');
        assert.equal(hashedDeep, 0, 'neither pendingUpdates nor native update hashes deep skill files');
        // Contrast: page detail() DOES read/hash the skill tree once readable again.
        await chmod(locked, 0o644);
        const fullDetail = await updBox.markets.detail(mkt, 'mixed-kit');
        assert.ok(fullDetail?.offeredItems?.some(item => item.path === 'skills/folder-key'), 'page detail() runs offeredItems projection');
        assert.equal(hashedDeep > 0, true, 'page detail() hashes deep skill files');
      } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
        await updBox.cleanup();
      }
    } finally {
      await chmod(locked, 0o644);
    }
  } finally { await box.cleanup(); }
});

// ---------- Wave 22: Take apart a plugin in Claude Code for one skill ----------

/** Every regular file under `dir` mapped by normalized relative path to UTF-8 bytes. */
async function treeBytes(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const walk = async (cur: string) => {
    for (const entry of await readdir(cur, { withFileTypes: true }).catch(() => [])) {
      const full = join(cur, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) out[slashPath(relative(dir, full))] = await readFile(full, 'utf8');
    }
  };
  await walk(dir);
  return out;
}

/**
 * Stand-in made-up home with a release-helper-like plugin installed and On in Claude Code:
 * - 2 skills (`release-notes`, `changelog-check`), 1 agent (`release-reviewer`),
 * - 1 plain stdio MCP server (`release-api`), 1 left-out MCP server (`local-tool`, uses `${CLAUDE_PLUGIN_ROOT}`),
 * - 2 hooks, 1 command (`cut-release`), 1 LSP server (`rel-lsp`), 1 output style (`terse`),
 * - saved options (`pluginConfigs` in `.claude/settings.json`) and plugin data folder (`.claude/plugins/data/`).
 * Uses real `engine.install` / `engine.uninstall` against a stand-in `claude` CLI script that logs every command
 * and snapshots `.central-knot/plugins.json` at the exact moment `plugin uninstall` runs.
 */
async function takeApartHome(options: {
  tools?: HarnessId[];
  leftOut?: HarnessId[];
  savedOptions?: boolean;
  extraSkills?: number;
  withRecord?: boolean;
} = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-take-apart-')));
  const home = join(base, 'home');
  const market = join(base, 'market');
  const pluginDir = join(market, 'plugins/release-helper');
  const tools: HarnessId[] = [...(options.tools ?? ['claude-cli', 'pi-cli'])];
  await mkdir(join(home, '.claude/plugins/data/release-helper@team'), { recursive: true });
  await put(join(home, '.claude/plugins/data/release-helper@team/state.txt'), 'kept-by-keep-data\n');
  await mkdir(join(home, '.pi/agent'), { recursive: true });

  await put(join(market, '.claude-plugin/marketplace.json'), JSON.stringify({
    name: 'team',
    plugins: [{ name: 'release-helper', source: './plugins/release-helper', version: '1.0.0', description: 'Helps ship releases.' }],
  }));
  await put(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'release-helper', version: '1.0.0' }));
  await put(join(pluginDir, 'skills/release-notes/SKILL.md'), '---\nname: release-notes\ndescription: Writes release notes.\n---\nWrite release notes.\n');
  await put(join(pluginDir, 'skills/changelog-check/SKILL.md'), '---\nname: changelog-check\ndescription: Checks changelog.\n---\nCheck changelog.\n');
  for (let i = 1; i <= (options.extraSkills ?? 0); i++) {
    const k = `extra-skill-${String(i).padStart(2, '0')}`;
    await put(join(pluginDir, `skills/${k}/SKILL.md`), `---\nname: ${k}\ndescription: Extra ${i}.\n---\nExtra ${i}.\n`);
  }
  await put(join(pluginDir, 'agents/release-reviewer.md'), '---\nname: release-reviewer\ndescription: Reviews releases.\n---\nReview the release.\n');
  await put(join(pluginDir, 'commands/cut-release.md'), '---\nname: cut-release\ndescription: Cuts a release.\n---\nCut release.\n');
  await put(join(pluginDir, 'output-styles/terse.md'), '---\nname: terse\ndescription: Terse output.\n---\nBe terse.\n');
  await put(join(pluginDir, 'hooks/hooks.json'), JSON.stringify({
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo check' }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'echo done' }] }],
    },
  }));
  await put(join(pluginDir, '.mcp.json'), JSON.stringify({
    mcpServers: {
      'release-api': { command: 'npx', args: ['-y', 'release-api-mcp'] },
      'local-tool': { command: '${CLAUDE_PLUGIN_ROOT}/bin/local-tool' },
    },
  }));
  await put(join(pluginDir, '.lsp.json'), JSON.stringify({
    'rel-lsp': { command: 'rel-lsp', args: ['--stdio'] },
  }));

  // Install copy in Claude Code cache matching the marketplace copy.
  const cacheCopy = join(home, '.claude/plugins/cache/team/release-helper/1.0.0');
  const copyTree = async (from: string, to: string) => {
    for (const [rel, body] of Object.entries(await treeBytes(from))) await put(join(to, rel), body);
  };
  await copyTree(pluginDir, cacheCopy);
  await put(join(home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({
    team: { source: { source: 'git', url: market }, installLocation: market },
  }));
  await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: { 'release-helper@team': [{ scope: 'user', installPath: cacheCopy, version: '1.0.0' }] },
  }));
  const settings: Record<string, unknown> = { enabledPlugins: { 'release-helper@team': true } };
  if (options.savedOptions !== false) settings.pluginConfigs = { 'release-helper@team': { options: { channel: 'stable' } } };
  await put(join(home, '.claude/settings.json'), JSON.stringify(settings, null, 2));
  await put(join(home, '.claude.json'), JSON.stringify({ mcpServers: { preexisting: { command: 'echo', args: ['hi'] } } }, null, 2));

  // Stand-in claude CLI script that runs via Node (cross-tool, exact JSON + record snapshot at uninstall).
  const binDir = join(base, 'bin');
  const claudeBin = join(binDir, 'claude');
  const logFile = join(base, 'claude-calls.log');
  const recordAtUninstall = join(base, 'record-at-uninstall.json');
  await mkdir(binDir, { recursive: true });
  await writeFile(claudeBin, `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const home = process.env.HOME;
fs.appendFileSync(${JSON.stringify(logFile)}, args.join(' ') + '\\n');
const recPath = path.join(home, '.claude/plugins/installed_plugins.json');
const setPath = path.join(home, '.claude/settings.json');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; } };
const writeJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };
if (args[0] === 'plugin' && args[1] === 'uninstall') {
  const ckRec = path.join(home, '.central-knot/plugins.json');
  if (fs.existsSync(ckRec)) fs.writeFileSync(${JSON.stringify(recordAtUninstall)}, fs.readFileSync(ckRec, 'utf8'));
  if (fs.existsSync(path.join(home, 'fail-uninstall'))) { console.error('Uninstall failed by test.'); process.exit(1); }
  const id = args[2];
  const inst = readJson(recPath);
  if (inst.plugins) delete inst.plugins[id];
  writeJson(recPath, inst);
  const set = readJson(setPath);
  if (set.enabledPlugins) delete set.enabledPlugins[id];
  if (set.pluginConfigs) delete set.pluginConfigs[id];
  writeJson(setPath, set);
  if (!args.includes('--keep-data')) fs.rmSync(path.join(home, '.claude/plugins/data', id), { recursive: true, force: true });
  console.log('Uninstalled ' + id);
  process.exit(0);
}
if (args[0] === 'plugin' && args[1] === 'install') {
  if (fs.existsSync(path.join(home, 'fail-install'))) { console.error('Install failed by test.'); process.exit(1); }
  const id = args[2];
  const [name, marketName] = id.split('@');
  const dest = path.join(home, '.claude/plugins/cache', marketName, name, '1.0.0');
  const src = path.join(${JSON.stringify(market)}, 'plugins', name);
  const copyDir = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
    }
  };
  copyDir(src, dest);
  const inst = readJson(recPath);
  inst.version = 2;
  inst.plugins = { ...(inst.plugins || {}), [id]: [{ scope: 'user', installPath: dest, version: '1.0.0' }] };
  writeJson(recPath, inst);
  const set = readJson(setPath);
  set.enabledPlugins = { ...(set.enabledPlugins || {}), [id]: true };
  writeJson(setPath, set);
  console.log('Installed ' + id);
  process.exit(0);
}
if (args[0] === 'plugin' && (args[1] === 'disable' || args[1] === 'enable')) {
  const id = args[2], on = args[1] === 'enable';
  const set = readJson(setPath);
  set.enabledPlugins = { ...(set.enabledPlugins || {}), [id]: on };
  writeJson(setPath, set);
  process.exit(0);
}
process.exit(0);
`, { mode: 0o755 });

  const share: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  const host: MarketplaceHost = {
    home: () => ({ home, actual: true }),
    read: async () => ({ tools: [...tools], snapshots: [] }),
    writeAccess: async () => ({ allowed: true }),
    dataDir: join(base, 'data'),
    pickFolder: async () => undefined,
    openExternal: async () => {},
    leftOut: async () => [...(options.leftOut ?? [])],
    share: () => share,
  };
  const use: MarketplaceEngine = {
    findClis: async () => ({ binaries: { 'claude-cli': claudeBin }, apps: {} }),
    checkAccess: engine.checkAccess,
    addMarketplace: async () => ({ outcome: 'added', message: 'Added.', runs: [] }),
    readCatalog: engine.readCatalog,
    readRemotePlugin: async () => ({ problem: 'not in tests' }),
    install: engine.install,
    uninstall: engine.uninstall,
    update: engine.update,
    setPart: engine.setPart,
    setWhole: engine.setWhole,
    setSkill: engine.setSkill,
  };
  const markets = createMarketplaces(host, use, []);
  await markets.add(market);
  if (options.withRecord) await markets.view();
  return {
    base, home, market, pluginDir, cacheCopy, share, host, use, markets, tools, logFile, recordAtUninstall,
    calls: async () => (await readFile(logFile, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean),
    cleanup: () => rm(base, { recursive: true, force: true }),
  };
}

test('Plugin detail preserves installed hooks, MCP servers, LSP servers and output styles on InstalledCopy', async () => {
  const box = await takeApartHome();
  try {
    const detail = await box.markets.detail(box.market, 'release-helper');
    const inst = detail?.installed?.['claude-cli'];
    assert.ok(inst, 'installed Claude Code copy present');
    assert.equal(inst.hooks?.length, 2, 'installed hooks preserved');
    assert.deepEqual(inst.mcpServers?.map(s => s.name), ['local-tool', 'release-api'], 'installed MCP servers preserved');
    assert.deepEqual(inst.lspServers, ['rel-lsp'], 'installed LSP servers preserved');
    assert.deepEqual(inst.outputStyles?.map(s => s.name), ['terse'], 'installed output styles preserved');
  } finally { await box.cleanup(); }
});

test('Taking a plugin apart in Claude Code records before uninstall with --keep-data, places each other eligible part, passes IPC undo-turn, and restores files byte-for-byte', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const beforeClaudeJson = await readFile(join(box.home, '.claude.json'), 'utf8');
    const beforeSkills = await treeBytes(join(box.home, '.claude/skills'));
    const beforeAgents = await treeBytes(join(box.home, '.claude/agents'));
    const beforeRecord = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const beforeHistory = (await readHistory(box.share)).length;

    const result = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(result.stopped, undefined, 'no stop');
    const calls = await box.calls();
    assert.ok(calls.some(c => c === 'plugin uninstall release-helper@team --scope user --keep-data'), `uninstall used --keep-data: ${calls.join('; ')}`);
    // Record was written BEFORE uninstall ran.
    const recDuringUninstall = JSON.parse(await readFile(box.recordAtUninstall, 'utf8'));
    const entryDuringUninstall = recDuringUninstall.plugins.find((e: { plugin: string }) => e.plugin === 'release-helper');
    assert.equal(entryDuringUninstall?.on, false, 'record was updated before uninstall CLI ran');
    assert.equal(await readFile(join(box.home, '.claude/plugins/data/release-helper@team/state.txt'), 'utf8'), 'kept-by-keep-data\n', 'plugin data preserved by --keep-data');

    // Placed parts match marketplace bytes; release-notes and left-out local-tool are absent.
    assert.equal(await readFile(join(box.home, '.claude/skills/changelog-check/SKILL.md'), 'utf8'), await readFile(join(box.pluginDir, 'skills/changelog-check/SKILL.md'), 'utf8'));
    assert.equal(await readFile(join(box.home, '.claude/agents/release-reviewer.md'), 'utf8'), await readFile(join(box.pluginDir, 'agents/release-reviewer.md'), 'utf8'));
    const claudeJsonAfter = JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8'));
    assert.deepEqual(claudeJsonAfter.mcpServers['release-api'], { type: 'stdio', command: 'npx', args: ['-y', 'release-api-mcp'] });
    assert.equal(claudeJsonAfter.mcpServers['local-tool'], undefined, 'left-out server absent');
    assert.deepEqual(claudeJsonAfter.mcpServers.preexisting, { command: 'echo', args: ['hi'] }, 'existing server preserved');
    assert.equal(await stat(join(box.home, '.claude/skills/release-notes')).then(() => true, () => false), false, 'target skill absent');

    // plugins.json `alone` marks exactly the 3 placed parts.
    const recAfter = (await readPluginRecord(box.home)).record;
    const entryAfter = entryOf(recAfter, box.market, 'release-helper');
    assert.deepEqual([...(entryAfter?.alone?.['claude-cli'] ?? [])].sort(), ['agent:release-reviewer', 'mcp:release-api', 'skill:changelog-check']);

    // One placement History entry per placed part (held to Claude Code), and none for release-notes or local-tool.
    const addedHistory = (await readHistory(box.share)).slice(beforeHistory);
    const placedHistory = addedHistory.filter(e => e.kind === 'on');
    assert.deepEqual(placedHistory.map(e => `${e.of}:${e.item}`).sort(), ['agent:release-reviewer', 'mcp:release-api', 'skill:changelog-check']);
    assert.equal(addedHistory.some(e => e.item === 'release-notes' || e.item === 'local-tool'), false, 'no History entry for target skill or left-out server');

    // back order is items-back (alone) first, then install, then cleanup-items; Undo round-trips through IPC `plugins:undo-turn` validation (passing isBack & 50-step cap) and restores byte-for-byte.
    assert.deepEqual(result.back?.map(op => op.action), ['items-back', 'install', 'cleanup-items'], 'back puts alone items-back before plugin install and cleanup-items');
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...box.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }) });
    const ipcUndo = await handlers.get('plugins:undo-turn')!(box.market, 'release-helper', result.before ?? null, result.back ?? [], box.home) as { stopped?: string };
    assert.equal(ipcUndo.stopped, 'Preview only here.', 'IPC undo-turn accepted take-apart back (reached writeAccess guard)');
    const undone = await box.markets.undoTurn(box.market, 'release-helper', result.before ?? null, result.back ?? [], box.home);
    assert.equal(undone.stopped, undefined, `undoTurn succeeded: ${undone.stopped}`);
    assert.equal(undone.done.every(s => s.report.outcome !== 'failed'), true);
    assert.deepEqual(await treeBytes(join(box.home, '.claude/skills')), beforeSkills, 'skills folder byte-for-byte restored');
    assert.deepEqual(await treeBytes(join(box.home, '.claude/agents')), beforeAgents, 'agents folder byte-for-byte restored');
    assert.deepEqual(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')), JSON.parse(beforeClaudeJson), '.claude.json restored');
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), beforeRecord, 'plugins.json byte-for-byte restored');
    const settingsAfterUndo = JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8'));
    assert.equal(settingsAfterUndo.enabledPlugins?.['release-helper@team'], true, 'plugin installed and on again');
    assert.equal(settingsAfterUndo.pluginConfigs?.['release-helper@team'], undefined, 'saved options stayed deleted as warned');
  } finally { await box.cleanup(); }
});

test('Take-apart Undo runs placedBack for every alone step, retries sibling removal and reinstall failures cleanly, preserves hand-edited copies, and stays under the 50-step IPC undo limit for 55 skills', { skip: lockSkip || process.platform === 'win32' }, async () => {
  // (a) Two separate alone items-back ops BOTH restore keep-outs on Undo.
  const boxA = await takeApartHome({ withRecord: true });
  try {
    await boxA.markets.turn(boxA.market, 'release-helper', 'uninstall', 'claude-cli', boxA.home);
    const p1 = await boxA.markets.turn(boxA.market, 'release-helper', 'let-in', 'claude-cli', boxA.home, { kind: 'skill', key: 'changelog-check' });
    const p2 = await boxA.markets.turn(boxA.market, 'release-helper', 'let-in', 'claude-cli', boxA.home, { kind: 'agent', key: 'release-reviewer' });
    // Give both pre-existing non-claude except states via explicit two-op undoTurn (simulating pre-existing items with except: ['pi-cli']).
    const { created: _c1, ...base1 } = p1.back![0]!;
    const { created: _c2, ...base2 } = p2.back![0]!;
    const op1: PluginOp = { ...base1, items: [{ kind: 'skill', key: 'changelog-check', on: true, except: ['pi-cli'], placedIn: 'claude-cli' }] };
    const op2: PluginOp = { ...base2, items: [{ kind: 'agent', key: 'release-reviewer', on: true, except: ['pi-cli'], placedIn: 'claude-cli' }] };
    const u = await boxA.markets.undoTurn(boxA.market, 'release-helper', p1.before ?? null, [op2, op1], boxA.home);
    assert.equal(u.stopped, undefined);
    const sk = (await skillKind.open(boxA.share)).library.items['changelog-check'];
    const ag = (await agentKind.open(boxA.share)).library.items['release-reviewer'];
    assert.equal(sk?.except.includes('claude-cli'), false, 'first alone op restored keep-out via placedBack');
    assert.equal(ag?.except.includes('claude-cli'), false, 'second alone op restored keep-out via placedBack');
  } finally { await boxA.cleanup(); }

  // (b) Sibling removal failure -> Undo the rest retry works with the actual merged back payload returned by takeApart, AND with separate alone ops.
  const boxBMerged = await takeApartHome({ withRecord: true });
  try {
    const beforeRec = await readFile(join(boxBMerged.home, '.central-knot/plugins.json'), 'utf8');
    const taken = await boxBMerged.markets.turn(boxBMerged.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxBMerged.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    assert.deepEqual(taken.back?.map(op => op.action), ['items-back', 'install', 'cleanup-items'], 'real merged back payload');
    // Lock ~/.claude/skills read-only so skill removal fails while agent and MCP removals inside the merged op succeed.
    const partial = await withLock(join(boxBMerged.home, '.claude/skills'), 'dir-readonly', () =>
      boxBMerged.markets.undoTurn(boxBMerged.market, 'release-helper', taken.before ?? null, taken.back ?? [], boxBMerged.home));
    const left = notUndone(taken.back ?? [], partial.done);
    assert.deepEqual(left.map(o => o.action), ['items-back', 'install', 'cleanup-items'], 'Undo the rest retains the merged items-back op, unrun install, and cleanup-items');
    assert.equal(await stat(join(boxBMerged.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'agent sibling already removed');
    assert.equal(JSON.parse(await readFile(join(boxBMerged.home, '.claude.json'), 'utf8')).mcpServers?.['release-api'], undefined, 'MCP sibling already removed');
    // A sync pass between failed Undo and retry never re-writes the already-removed siblings.
    await homePass(boxBMerged.share, boxBMerged.tools, true);
    assert.equal(await stat(join(boxBMerged.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'sync between merged Undo failure and retry never re-wrote agent');
    assert.equal(JSON.parse(await readFile(join(boxBMerged.home, '.claude.json'), 'utf8')).mcpServers?.['release-api'], undefined, 'sync between merged Undo failure and retry never re-wrote MCP');
    // Retry with `left` settles everything and restores plugin + plugins.json byte-for-byte.
    const retried = await boxBMerged.markets.undoTurn(boxBMerged.market, 'release-helper', taken.before ?? null, left, boxBMerged.home);
    assert.equal(retried.stopped, undefined);
    assert.deepEqual(notUndone(left, retried.done), [], 'merged payload retry settled everything');
    assert.equal(await stat(join(boxBMerged.home, '.claude/skills/changelog-check')).then(() => true, () => false), false);
    assert.equal(await readFile(join(boxBMerged.home, '.central-knot/plugins.json'), 'utf8'), beforeRec);
    assert.equal(JSON.parse(await readFile(join(boxBMerged.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true);
  } finally { await boxBMerged.cleanup(); }

  // (b2) Separate alone items-back ops: completed sibling restores keep-out and is stripped from alone across partial failure + retry.
  const boxB = await takeApartHome({ withRecord: true });
  try {
    const before = entryOf((await readPluginRecord(boxB.home)).record, boxB.market, 'release-helper')!;
    const rmRes = await boxB.markets.turn(boxB.market, 'release-helper', 'uninstall', 'claude-cli', boxB.home);
    const p1 = await boxB.markets.turn(boxB.market, 'release-helper', 'let-in', 'claude-cli', boxB.home, { kind: 'skill', key: 'changelog-check' });
    const p2 = await boxB.markets.turn(boxB.market, 'release-helper', 'let-in', 'claude-cli', boxB.home, { kind: 'agent', key: 'release-reviewer' });
    const { created: _c2b, ...base2b } = p2.back![0]!;
    const { created: _c1b, ...base1b } = p1.back![0]!;
    const op2: PluginOp = { ...base2b, items: [{ kind: 'agent', key: 'release-reviewer', on: true, except: ['pi-cli'], placedIn: 'claude-cli' }] };
    const op1: PluginOp = { ...base1b, items: [{ kind: 'skill', key: 'changelog-check', on: true, except: ['pi-cli'], placedIn: 'claude-cli' }] };
    const fullBack: PluginOp[] = [op2, op1, ...rmRes.back!];
    // Lock ~/.claude/skills read-only so op2 (agent) succeeds while op1 (skill) fails removal.
    const partial = await withLock(join(boxB.home, '.claude/skills'), 'dir-readonly', () => boxB.markets.undoTurn(boxB.market, 'release-helper', before, fullBack, boxB.home));
    const left = notUndone(fullBack, partial.done);
    assert.deepEqual(left.map(o => [o.action, o.items?.map(i => i.key)]), [['items-back', ['changelog-check']], ['install', undefined]], 'Undo the rest retains failed skill removal AND unrun install');
    // Completed sibling (agent) already has its keep-out restored AND is stripped from alone so a sync pass never re-writes it.
    assert.equal((await agentKind.open(boxB.share)).library.items['release-reviewer']?.except.includes('claude-cli'), false);
    await homePass(boxB.share, boxB.tools, true);
    assert.equal(await stat(join(boxB.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'sync between Undo and retry never re-wrote already-removed sibling');
    // Now retry Undo the rest.
    const retried = await boxB.markets.undoTurn(boxB.market, 'release-helper', before, left, boxB.home);
    assert.equal(retried.stopped, undefined);
    assert.deepEqual(notUndone(left, retried.done), [], 'retry settled everything');
    assert.equal((await skillKind.open(boxB.share)).library.items['changelog-check']?.except.includes('claude-cli'), false);
    assert.equal((await agentKind.open(boxB.share)).library.items['release-reviewer']?.except.includes('claude-cli'), false);
  } finally { await boxB.cleanup(); }

  // (c) Reinstall failure -> Undo the rest retry preserves keep-outs, clears alone so sync never re-writes, and retry finishes reinstall.
  const boxC = await takeApartHome({ withRecord: true });
  try {
    const taken = await boxC.markets.turn(boxC.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxC.home, { kind: 'skill', key: 'release-notes' });
    await put(join(boxC.home, 'fail-install'), '1');
    const partial = await boxC.markets.undoTurn(boxC.market, 'release-helper', taken.before ?? null, taken.back ?? [], boxC.home);
    const left = notUndone(taken.back ?? [], partial.done);
    assert.deepEqual(left.map(o => o.action), ['install', 'cleanup-items'], 'failed install and deferred cleanup-items remain for Undo the rest');
    const midRec = entryOf((await readPluginRecord(boxC.home)).record, boxC.market, 'release-helper');
    assert.equal(midRec?.alone?.['claude-cli'], undefined, 'alone marks cleared after items removed so sync will not re-write');
    await homePass(boxC.share, boxC.tools, true);
    assert.equal(await stat(join(boxC.home, '.claude/skills/changelog-check')).then(() => true, () => false), false, 'sync before retry did not re-write removed skill');
    await rm(join(boxC.home, 'fail-install'));
    const retried = await boxC.markets.undoTurn(boxC.market, 'release-helper', taken.before ?? null, left, boxC.home);
    assert.equal(retried.stopped, undefined);
    assert.deepEqual(notUndone(left, retried.done), []);
    assert.equal(JSON.parse(await readFile(join(boxC.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true);
  } finally { await boxC.cleanup(); }

  // (d) Hand-edited placed copy in Claude Code preserved untouched on Undo while plugin reinstalls whole.
  const boxD = await takeApartHome({ withRecord: true });
  try {
    const taken = await boxD.markets.turn(boxD.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxD.home, { kind: 'skill', key: 'release-notes' });
    const editedBody = '---\nname: changelog-check\ndescription: Checks changelog.\n---\nHand-edited by user!\n';
    await put(join(boxD.home, '.claude/skills/changelog-check/SKILL.md'), editedBody);
    const undone = await boxD.markets.undoTurn(boxD.market, 'release-helper', taken.before ?? null, taken.back ?? [], boxD.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await readFile(join(boxD.home, '.claude/skills/changelog-check/SKILL.md'), 'utf8'), editedBody, 'hand-edited copy preserved untouched');
    assert.equal(await stat(join(boxD.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'unedited sibling removed cleanly');
    assert.deepEqual(notUndone(taken.back ?? [], undone.done), [], 'held edited copy is settled (no infinite Undo the rest)');
    assert.equal(JSON.parse(await readFile(join(boxD.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true, 'plugin reinstalled');
  } finally { await boxD.cleanup(); }

  // (e) 55-skill plugin take-apart + IPC undo-turn stays under the 50-step IPC cap.
  const boxE = await takeApartHome({ withRecord: true, extraSkills: 55 });
  try {
    const taken = await boxE.markets.turn(boxE.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxE.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    assert.ok((taken.back?.length ?? 99) <= 50, `back length ${taken.back?.length} stays within IPC 50-step cap`);
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...boxE.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }) });
    const ipcUndo = await handlers.get('plugins:undo-turn')!(boxE.market, 'release-helper', taken.before ?? null, taken.back ?? [], boxE.home) as { stopped?: string };
    assert.equal(ipcUndo.stopped, 'Preview only here.', '55-skill take-apart Undo accepted by IPC');
    const undone = await boxE.markets.undoTurn(boxE.market, 'release-helper', taken.before ?? null, taken.back ?? [], boxE.home);
    assert.equal(undone.stopped, undefined, '55-skill take-apart Undo succeeded');
    assert.deepEqual(await treeBytes(join(boxE.home, '.claude/skills')), {}, 'all 56 placed skills removed on Undo');
  } finally { await boxE.cleanup(); }
});

test('Take-apart preflight refusals leave every file and record byte-for-byte untouched, and a failed uninstall restores plugins.json', { skip: process.platform === 'win32' }, async () => {
  // IPC & direct malformed requests: non-claude tool, missing only, non-skill only, non-canonical key -> refused without creating plugins.json.
  const box = await takeApartHome({ withRecord: false });
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...box.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }) });
    const before = await treeBytes(box.home);
    const validConfirm = {
      placed: ['agent:release-reviewer', 'mcp:release-api', 'skill:changelog-check'],
      ownSettings: true as const,
      installedVersion: '1.0.0',
      offeredVersion: '1.0.0',
      copy: 'same' as const,
      hooks: 2,
      hooksUnread: false,
      commands: 1,
      lspServers: ['rel-lsp'],
      outputStyles: ['terse'],
      stoppedParts: ['local-tool'],
    };
    const ipcValid = await handlers.get('plugins:turn')!(box.market, 'release-helper', 'take-apart', 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }, validConfirm) as PluginTurnResult;
    assert.equal(ipcValid.stopped, 'Preview only here.', 'IPC accepts well-formed take-apart');
    for (const [tool, only] of [
      ['copilot-cli', { kind: 'skill', key: 'release-notes' }],
      ['pi-cli', { kind: 'skill', key: 'release-notes' }],
      [null, { kind: 'skill', key: 'release-notes' }],
      ['claude-cli', undefined],
      ['claude-cli', { kind: 'agent', key: 'release-reviewer' }],
      ['claude-cli', { kind: 'mcp', key: 'release-api' }],
      ['claude-cli', { kind: 'skill', key: 'Release-Notes' }],
      ['claude-cli', { kind: 'skill', key: '' }],
    ] as const) {
      const ipc = await handlers.get('plugins:turn')!(box.market, 'release-helper', 'take-apart', tool, box.home, only, validConfirm) as PluginTurnResult;
      assert.equal(ipc.stopped, 'That request was malformed, so nothing ran.', `IPC refused ${JSON.stringify([tool, only])}`);
      const direct = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, (tool ?? undefined) as HarnessId | undefined, box.home, only as { kind: 'skill'; key: string } | undefined);
      assert.equal(direct.stopped, 'That request was malformed, so nothing ran.', `direct refused ${JSON.stringify([tool, only])}`);
    }
    assert.deepEqual(await treeBytes(box.home), before, 'zero files or plugins.json created on malformed calls');

    // Keep absent from offered files.
    const noKeep = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'missing-skill' });
    assert.ok(noKeep.stopped, 'missing target skill refused');
    assert.deepEqual(await treeBytes(box.home), before, 'no plugins.json created on missing target refusal');

    // Keep present in offered marketplace files, but absent from Claude Code's installed cache copy -> refused with nothing changed.
    const installedKeep = join(box.cacheCopy, 'skills/release-notes/SKILL.md');
    const origInstalledKeep = await readFile(installedKeep, 'utf8');
    await rm(join(box.cacheCopy, 'skills/release-notes'), { recursive: true });
    const beforeMissingInstalled = await treeBytes(box.home);
    const missingInstalled = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(missingInstalled.stopped, 'It can’t be taken apart now, so nothing was changed. Read the page again.', 'missing installed target skill refused');
    assert.deepEqual(await treeBytes(box.home), beforeMissingInstalled, 'missing installed target skill leaves everything untouched');
    await put(installedKeep, origInstalledKeep);

    // Target skill already loads standalone in Claude Code -> refused, byte-for-byte untouched.
    await put(join(box.home, '.claude/skills/release-notes/SKILL.md'), '---\nname: release-notes\ndescription: Mine.\n---\nMine.\n');
    const beforeStandalone = await treeBytes(box.home);
    const standaloneRefusal = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(standaloneRefusal.stopped ?? '', /already has its own copy|Nothing was changed/);
    assert.deepEqual(await treeBytes(box.home), beforeStandalone);
    await rm(join(box.home, '.claude/skills/release-notes'), { recursive: true });

    // Installed but Off in Claude Code -> refused.
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'release-helper@team': false } }));
    const beforeOff = await treeBytes(box.home);
    assert.ok((await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' })).stopped);
    assert.deepEqual(await treeBytes(box.home), beforeOff);
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'release-helper@team': true } }));

    // Unreadable Claude Code plugin record -> refused.
    const origInst = await readFile(join(box.home, '.claude/plugins/installed_plugins.json'), 'utf8');
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), '{ broken');
    const beforeBroken = await treeBytes(box.home);
    assert.ok((await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' })).stopped);
    assert.deepEqual(await treeBytes(box.home), beforeBroken);

    // Not installed in Claude Code -> refused.
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: {} }));
    const beforeNotInst = await treeBytes(box.home);
    assert.ok((await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' })).stopped);
    assert.deepEqual(await treeBytes(box.home), beforeNotInst);
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), origInst);

    // Zero eligible siblings (equal-content personal Library copy for changelog-check + personal copies for agent and MCP) -> refused!
    await put(join(box.home, '.claude/skills/changelog-check/SKILL.md'), await readFile(join(box.pluginDir, 'skills/changelog-check/SKILL.md'), 'utf8'));
    await applySkills(box.share, box.tools, [{ key: 'changelog-check', on: true, except: [] }]);
    await put(join(box.home, '.claude/agents/release-reviewer.md'), '---\nname: release-reviewer\ndescription: Mine.\n---\nMine.\n');
    await put(join(box.home, '.claude.json'), JSON.stringify({ mcpServers: { 'release-api': { command: 'mine' } } }));
    const beforeZero = await treeBytes(box.home);
    const zeroRefusal = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(zeroRefusal.stopped ?? '', /no other parts|Nothing was changed/);
    assert.deepEqual(await treeBytes(box.home), beforeZero, 'zero eligible siblings (incl. equal-content personal Library copy) leaves everything untouched');

    // cantInstallAgain (plugin dropped from marketplace) -> refused by cantInstallAgain before reading offered files.
    await rm(join(box.home, '.claude/agents/release-reviewer.md'));
    const origMkt = await readFile(join(box.market, '.claude-plugin/marketplace.json'), 'utf8');
    await put(join(box.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [] }));
    const beforeGone = await treeBytes(box.home);
    const goneRes = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(goneRes.stopped, 'It can’t be taken apart now, so nothing was changed. Read the page again.', 'cantInstallAgain refuses with CANNOT');
    assert.deepEqual(await treeBytes(box.home), beforeGone);
    await put(join(box.market, '.claude-plugin/marketplace.json'), origMkt);
  } finally { await box.cleanup(); }

  // Failed uninstall restores plugins.json and returns back: [].
  const boxFail = await takeApartHome({ withRecord: true });
  try {
    const beforeRec = await readFile(join(boxFail.home, '.central-knot/plugins.json'), 'utf8');
    await put(join(boxFail.home, 'fail-uninstall'), '1');
    const failed = await boxFail.markets.turn(boxFail.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxFail.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(failed.done.some(s => s.action === 'remove' && s.report.outcome === 'failed'), true, 'uninstall failure reported');
    assert.deepEqual(failed.back, [], 'no Undo steps on failed uninstall');
    assert.equal(await readFile(join(boxFail.home, '.central-knot/plugins.json'), 'utf8'), beforeRec, 'plugins.json restored after failed uninstall');
  } finally { await boxFail.cleanup(); }
});

test('Take-apart placement failure in an unwritable folder lets siblings land, reports failure, and accumulated Undo puts back everything done', { skip: lockSkip || process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    await mkdir(join(box.home, '.claude/agents'), { recursive: true });
    const beforeSkills = await treeBytes(join(box.home, '.claude/skills'));
    const beforeRecord = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const taken = await withLock(join(box.home, '.claude/agents'), 'dir-readonly', () =>
      box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }));
    // Skill and plain MCP server landed; agent failed.
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false), true, 'skill landed');
    assert.ok(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')).mcpServers['release-api'], 'MCP server landed');
    const agentStep = taken.done.find(s => s.part?.kind === 'agent' && s.part.name === 'release-reviewer');
    assert.ok(agentStep && agentStep.report.outcome !== 'installed', 'agent failure named in done');
    assert.ok((taken.back?.length ?? 0) >= 2, 'accumulated Undo holds both placed copies and plugin reinstall');
    // Undo puts back everything done.
    const undone = await box.markets.undoTurn(box.market, 'release-helper', taken.before ?? null, taken.back ?? [], box.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(await treeBytes(join(box.home, '.claude/skills')), beforeSkills);
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')).mcpServers['release-api'], undefined);
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), beforeRecord);
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true);
  } finally { await box.cleanup(); }
});

test('A later box Install (let-in) after take-apart reinstalls the plugin, removes Central Knot’s placed copies, clears alone marks, leaves no duplicates, and keeps Library items', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const taken = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    const installed = await box.markets.turn(box.market, 'release-helper', 'let-in', 'claude-cli', box.home);
    assert.equal(installed.stopped, undefined);
    assert.equal(installed.done.some(s => s.action === 'install' && s.report.outcome === 'installed'), true);
    // Placed copies removed from Claude Code folders & .claude.json; no duplicate loads.
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check')).then(() => true, () => false), false);
    assert.equal(await stat(join(box.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false);
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')).mcpServers['release-api'], undefined);
    // alone marks cleared; Library items stay.
    const entry = entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper');
    assert.equal(entry?.alone?.['claude-cli'], undefined, 'alone marks cleared');
    assert.ok((await skillKind.open(box.share)).library.items['changelog-check'], 'Library skill stays');
    assert.ok((await agentKind.open(box.share)).library.items['release-reviewer'], 'Library agent stays');
    assert.ok((await serverKind.open(box.share)).library.items['release-api'], 'Library MCP server stays');
  } finally { await box.cleanup(); }
});

test('History Undo of one placed part after take-apart removes only that copy, and a seeded 240-step random walk preserves content, byte-exact Undo and zero duplicate loads', { skip: process.platform === 'win32' }, async () => {
  // Part A: History Undo of one placed part after take-apart removes only that part in Claude Code.
  const boxH = await takeApartHome({ withRecord: true });
  try {
    const beforeH = (await readHistory(boxH.share)).length;
    const taken = await boxH.markets.turn(boxH.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxH.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    const skillEntry = (await readHistory(boxH.share)).slice(beforeH).find(e => e.kind === 'on' && e.of === 'skill' && e.item === 'changelog-check');
    assert.ok(skillEntry, 'History recorded changelog-check placement');
    await restoreSkill(boxH.share, boxH.tools, skillEntry.id);
    assert.equal(await stat(join(boxH.home, '.claude/skills/changelog-check')).then(() => true, () => false), false, 'History Undo took changelog-check out of Claude Code');
    assert.equal(await stat(join(boxH.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), true, 'sibling agent stayed in Claude Code');
    assert.ok(JSON.parse(await readFile(join(boxH.home, '.claude.json'), 'utf8')).mcpServers['release-api'], 'sibling MCP server stayed in Claude Code');
  } finally { await boxH.cleanup(); }

  // Part B: Seeded 240-step random walk (seeds 20261206 and 42424242, 120 steps each).
  const seeds = [20261206, 42424242];
  const counts: Record<string, number> = {};
  const count = (op: string) => { counts[op] = (counts[op] ?? 0) + 1; };

  for (const seed of seeds) {
    let rng = seed >>> 0;
    const next = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 0x100000000; };
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
    const box = await takeApartHome({ withRecord: true });
    try {
      let syncOn = false;
      let editSeq = 0;
      const observedMarkers = new Set<string>();
      const unsyncedEdits = new Map<string, string>();
      let pendingUndo: {
        result: PluginTurnResult;
        skills: Record<string, string>;
        agents: Record<string, string>;
        claudeJson: unknown;
        record: string;
        dirty: boolean;
      } | undefined;
      const allParts = [
        { kind: 'skill' as const, key: 'release-notes' },
        { kind: 'skill' as const, key: 'changelog-check' },
        { kind: 'agent' as const, key: 'release-reviewer' },
        { kind: 'mcp' as const, key: 'release-api' },
      ];
      const diskPathFor = (part: typeof allParts[number]) =>
        part.kind === 'skill' ? join(box.home, '.claude/skills', part.key, 'SKILL.md')
          : part.kind === 'agent' ? join(box.home, '.claude/agents', `${part.key}.md`) : undefined;

      for (let step = 0; step < 120; step++) {
        const roll = next();
        const op = pendingUndo && roll < 0.20 ? 'undo-take-apart'
          : roll < 0.36 ? 'take-apart'
          : roll < 0.48 ? 'box-install'
          : roll < 0.56 ? 'plugin-off'
          : roll < 0.64 ? 'plugin-on'
          : roll < 0.72 ? 'put-only'
          : roll < 0.78 ? 'part-switch-off'
          : roll < 0.84 ? 'part-switch-on'
          : roll < 0.90 ? 'refresh'
          : roll < 0.94 ? 'toggle-sync'
          : roll < 0.97 ? 'hand-edit'
          : 'hand-delete';
        count(op);

        if (op === 'take-apart') {
          const target = pick(['release-notes', 'changelog-check'] as const);
          const skills = await treeBytes(join(box.home, '.claude/skills'));
          const agents = await treeBytes(join(box.home, '.claude/agents'));
          const claudeJson = JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8'));
          const record = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
          const res = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: target });
          if (!res.stopped && res.back?.length) pendingUndo = { result: res, skills, agents, claudeJson, record, dirty: false };
        } else if (op === 'undo-take-apart' && pendingUndo) {
          const snap = pendingUndo;
          pendingUndo = undefined;
          const u = await box.markets.undoTurn(box.market, 'release-helper', snap.result.before ?? null, snap.result.back ?? [], box.home);
          assert.equal(u.stopped, undefined, `seed=${seed} step=${step} undo stopped: ${u.stopped}`);
          if (!snap.dirty) {
            assert.deepEqual(await treeBytes(join(box.home, '.claude/skills')), snap.skills, `seed=${seed} step=${step} skills restored byte-for-byte`);
            assert.deepEqual(await treeBytes(join(box.home, '.claude/agents')), snap.agents, `seed=${seed} step=${step} agents restored byte-for-byte`);
            assert.deepEqual(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')), snap.claudeJson, `seed=${seed} step=${step} .claude.json restored`);
            assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), snap.record, `seed=${seed} step=${step} plugins.json restored`);
          }
        } else if (op === 'box-install') {
          await box.markets.turn(box.market, 'release-helper', 'let-in', 'claude-cli', box.home);
          pendingUndo = undefined;
        } else if (op === 'plugin-off') {
          await box.markets.turn(box.market, 'release-helper', 'off', undefined, box.home);
          pendingUndo = undefined;
        } else if (op === 'plugin-on') {
          await box.markets.turn(box.market, 'release-helper', 'on', undefined, box.home);
          pendingUndo = undefined;
        } else if (op === 'put-only') {
          const part = pick(allParts);
          await box.markets.turn(box.market, 'release-helper', 'let-in', 'claude-cli', box.home, part);
          if (pendingUndo) pendingUndo.dirty = true;
        } else if (op === 'part-switch-off' || op === 'part-switch-on') {
          const part = pick(allParts);
          const kindDef = part.kind === 'skill' ? skillKind : part.kind === 'agent' ? agentKind : serverKind;
          const item = (await kindDef.open(box.share)).library.items[part.key];
          if (item && !item.deleted) {
            const wantOn = op === 'part-switch-on';
            const nextExcept = wantOn ? item.except.filter(t => t !== 'claude-cli') : [...new Set([...item.except, 'claude-cli' as const])];
            const change = { key: part.key, on: wantOn ? true : item.on, except: nextExcept };
            if (part.kind === 'skill') await applySkills(box.share, box.tools, [change]);
            else if (part.kind === 'agent') await applyAgents(box.share, box.tools, [change]);
            else await applyServers(box.share, box.tools, [change]);
            if (pendingUndo) pendingUndo.dirty = true;
          }
        } else if (op === 'refresh') {
          await box.markets.view();
          await homePass(box.share, box.tools, syncOn);
        } else if (op === 'toggle-sync') {
          syncOn = !syncOn;
          if (syncOn) await homePass(box.share, box.tools, true);
        } else if (op === 'hand-edit') {
          const candidates = allParts.filter(p => p.kind !== 'mcp');
          for (const part of candidates) {
            const p = diskPathFor(part)!;
            if (await stat(p).then(() => true, () => false)) {
              const marker = `hand-edit-${seed}-${++editSeq}`;
              const body = `---\nname: ${part.key}\ndescription: Edited.\n---\n${marker}\n`;
              await put(p, body);
              unsyncedEdits.set(p, marker);
              if (pendingUndo) pendingUndo.dirty = true;
              if (syncOn) await homePass(box.share, box.tools, true);
              break;
            }
          }
        } else if (op === 'hand-delete') {
          for (const part of allParts.filter(p => p.kind !== 'mcp')) {
            const p = diskPathFor(part)!;
            if (await stat(p).then(() => true, () => false)) {
              await rm(part.kind === 'skill' ? dirname(p) : p, { recursive: true, force: true });
              unsyncedEdits.delete(p);
              if (pendingUndo) pendingUndo.dirty = true;
              if (syncOn) await homePass(box.share, box.tools, true);
              break;
            }
          }
        }

        // Invariant 1: No Central Knot-owned copy sits beside an installed & enabled plugin in Claude Code once settled.
        if (syncOn) await homePass(box.share, box.tools, true);
        const instJson = JSON.parse(await readFile(join(box.home, '.claude/plugins/installed_plugins.json'), 'utf8'));
        const setJson = JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8'));
        const pluginActive = !!instJson.plugins?.['release-helper@team']?.length && setJson.enabledPlugins?.['release-helper@team'] !== false;
        const entry = entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper');
        if (pluginActive && entry) {
          for (const [kindDef, part] of [[skillKind, 'release-notes'], [skillKind, 'changelog-check'], [agentKind, 'release-reviewer'], [serverKind, 'release-api']] as const) {
            const libItem = (await kindDef.open(box.share)).library.items[part];
            if (libItem && !libItem.deleted && libItem.source === entry.id) {
              assert.equal(libItem.applied['claude-cli'], undefined, `seed=${seed} step=${step} (${op}): no CK-owned ${part} applied beside active plugin`);
            }
          }
        }

        // Invariant 2: Every hand-edited content string (both unsynced on disk and every version Central Knot has ever stored) is never lost without a click way back.
        if (observedMarkers.size || unsyncedEdits.size) {
          const allStored = Object.values(await treeBytes(join(box.home, '.central-knot/items'))).join('\n');
          for (const [path, marker] of [...unsyncedEdits]) {
            const onDisk = await readFile(path, 'utf8').catch(() => '');
            if (allStored.includes(marker)) { observedMarkers.add(marker); unsyncedEdits.delete(path); }
            else assert.ok(onDisk.includes(marker), `seed=${seed} step=${step} (${op}): unsynced hand-edit ${marker} must stay on disk or be kept as a version`);
          }
          for (const marker of observedMarkers) {
            assert.ok(allStored.includes(marker), `seed=${seed} step=${step} (${op}): observed hand-edit ${marker} stays in Central Knot versions`);
          }
        }
      }
    } finally { await box.cleanup(); }
  }
  assert.ok((counts['take-apart'] ?? 0) >= 15 && (counts['undo-take-apart'] ?? 0) >= 5 && (counts['box-install'] ?? 0) >= 10, `walk mix covered all ops: ${JSON.stringify(counts)}`);
});

test('Take-apart refuses stale confirmed consequences before uninstalling and IPC validates confirmed consequences', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true, savedOptions: false });
  try {
    const staleConfirm = {
      placed: ['agent:release-reviewer', 'mcp:release-api', 'skill:changelog-check'],
      ownSettings: false as boolean | 'unknown',
      installedVersion: '1.0.0',
      offeredVersion: '1.0.0',
      copy: 'same' as const,
      hooks: 2,
      hooksUnread: false,
      commands: 1,
      lspServers: ['rel-lsp'],
      outputStyles: ['terse'],
      stoppedParts: ['local-tool'],
    };

    // (a) Saved options added in Claude Code while the confirmation is open -> refused with changed: true, options intact, plugin still installed.
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({
      enabledPlugins: { 'release-helper@team': true },
      pluginConfigs: { 'release-helper@team': { options: { channel: 'canary' } } },
    }, null, 2));
    const beforeOpt = await treeBytes(box.home);
    const turnFn = box.markets.turn as (...args: unknown[]) => Promise<PluginTurnResult & { changed?: true }>;
    const resOpt = await turnFn(box.market, 'release-helper', 'take-apart', 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }, staleConfirm);
    assert.equal(resOpt.changed, true, 'saved-options addition triggers changed refusal');
    assert.ok(resOpt.stopped, 'saved-options addition returns refusal text');
    assert.deepEqual(await treeBytes(box.home), beforeOpt, 'saved options and installed plugin stay untouched');

    // (b) Marketplace adds a new skill and bumps version while confirmation is open -> refused with changed: true, extra skill not placed.
    await put(join(box.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'release-helper@team': true } }, null, 2));
    await put(join(box.pluginDir, 'skills/extra-skill/SKILL.md'), '---\nname: extra-skill\ndescription: Added.\n---\nAdded.\n');
    const listing = JSON.parse(await readFile(join(box.market, '.claude-plugin/marketplace.json'), 'utf8'));
    listing.plugins[0].version = '2.0.0';
    await put(join(box.market, '.claude-plugin/marketplace.json'), JSON.stringify(listing, null, 2));
    const beforeBump = await treeBytes(box.home);
    const resBump = await turnFn(box.market, 'release-helper', 'take-apart', 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }, staleConfirm);
    assert.equal(resBump.changed, true, 'marketplace advance triggers changed refusal');
    assert.deepEqual(await treeBytes(box.home), beforeBump, 'no uninstall or unlisted extra-skill placement on changed refusal');

    // (c) IPC plugins:turn rejects missing or malformed confirmed consequences for take-apart.
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...box.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }) });
    const ipcMissing = await handlers.get('plugins:turn')!(box.market, 'release-helper', 'take-apart', 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }) as PluginTurnResult;
    assert.equal(ipcMissing.stopped, 'That request was malformed, so nothing ran.', 'IPC refuses take-apart without confirmed consequences');
    const ipcBad = await handlers.get('plugins:turn')!(box.market, 'release-helper', 'take-apart', 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' }, { placed: 'bad' }) as PluginTurnResult;
    assert.equal(ipcBad.stopped, 'That request was malformed, so nothing ran.', 'IPC refuses malformed confirmed consequences');
  } finally { await box.cleanup(); }
});

test('Take-apart keeps an existing plugins.json entry intact when nested uninstall refuses early', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const beforeRec = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    assert.ok(entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper'), 'entry starts present');
    let checks = 0;
    const hostFlip: MarketplaceHost = {
      ...box.host,
      writeAccess: async () => (++checks >= 3 ? { allowed: false, reason: 'Preview switched on mid-flight.' } : { allowed: true }),
    };
    const marketsFlip = createMarketplaces(hostFlip, box.use, []);
    const res = await marketsFlip.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(res.stopped ?? '', /Preview switched on mid-flight/);
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), beforeRec, 'existing plugins.json entry must not be deleted on early uninstall refusal');
  } finally { await box.cleanup(); }
});

test('Take-apart preserves accumulated Undo steps when a placement throws or stops on a write guard', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const beforeSkills = await treeBytes(join(box.home, '.claude/skills'));
    const beforeAgents = await treeBytes(join(box.home, '.claude/agents'));
    const beforeRecord = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    let threw = false;
    const hostThrow: MarketplaceHost = {
      ...box.host,
      read: async () => {
        if (!threw && await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false)) {
          threw = true;
          throw new Error('Simulated placement read failure');
        }
        return box.host.read();
      },
    };
    const marketsThrow = createMarketplaces(hostThrow, box.use, []);
    const res = await marketsThrow.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(threw, true, 'placement exception was triggered');
    assert.match(res.stopped ?? '', /Simulated placement read failure/);
    assert.deepEqual(res.back?.map(op => op.action), ['items-back', 'install', 'cleanup-items'], 'accumulated items-back, plugin install, and cleanup-items Undo preserved after placement exception');
    const undone = await marketsThrow.undoTurn(box.market, 'release-helper', res.before ?? null, res.back ?? [], box.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(await treeBytes(join(box.home, '.claude/skills')), beforeSkills);
    assert.deepEqual(await treeBytes(join(box.home, '.claude/agents')), beforeAgents);
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), beforeRecord);
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true);
  } finally { await box.cleanup(); }

  // (b) Write guard tripping right after a placement returns a partial back op still collects that step's reversal before breaking.
  const boxGuard = await takeApartHome({ withRecord: true });
  try {
    let allow = true, tripped = false;
    const hostGuard: MarketplaceHost = {
      ...boxGuard.host,
      writeAccess: async () => (allow ? { allowed: true } : { allowed: false, reason: 'Locked mid-placement.' }),
      read: async () => {
        const res = await boxGuard.host.read();
        if (!tripped && await stat(join(boxGuard.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false)) { tripped = true; allow = false; }
        return res;
      },
    };
    const marketsGuard = createMarketplaces(hostGuard, boxGuard.use, []);
    const res = await marketsGuard.turn(boxGuard.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxGuard.home, { kind: 'skill', key: 'release-notes' });
    assert.match(res.stopped ?? '', /Locked mid-placement/);
    assert.deepEqual(res.back?.map(op => op.action), ['items-back', 'install', 'cleanup-items'], 'reversal collected before guard break');
    allow = true;
    const undone = await marketsGuard.undoTurn(boxGuard.market, 'release-helper', res.before ?? null, res.back ?? [], boxGuard.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(await stat(join(boxGuard.home, '.claude/skills/changelog-check')).then(() => true, () => false), false);
    assert.equal(JSON.parse(await readFile(join(boxGuard.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true);
  } finally { await boxGuard.cleanup(); }
});

test('Take-apart preflight stays strictly local-only and excludes siblings whose destination library or folder is unreadable', { skip: lockSkip || process.platform === 'win32' }, async () => {
  // (a) Missing Git cache must never be fetched during take-apart preflight.
  const boxGit = await setup({ pi: false });
  try {
    let fetchedCalls = 0;
    const remoteSource = 'https://example.com/team/uncached.git';
    await put(join(boxGit.home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: remoteSource } } }));
    await put(join(boxGit.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({
      version: 2, plugins: { 'release-helper@team': [{ scope: 'user', installPath: join(boxGit.home, '.claude/plugins/cache/team/release-helper/1.0.0'), version: '1.0.0' }] },
    }));
    await put(join(boxGit.home, '.claude/plugins/cache/team/release-helper/1.0.0/skills/release-notes/SKILL.md'), '---\nname: release-notes\n---\nBody\n');
    await put(join(boxGit.home, '.claude/skills/release-notes/SKILL.md'), '---\nname: release-notes\n---\nStandalone\n');
    await put(join(boxGit.home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'release-helper@team': true } }));
    const share: ShareContext = { home: boxGit.home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(boxGit.base, 'settings.json'), realHome: join(boxGit.base, 'real'), settleMs: 0 };
    const marketsLocal = createMarketplaces({ ...boxGit.host, share: () => share }, {
      findClis: async () => ({ binaries: { 'claude-cli': '/bin/true' }, apps: {} }),
      checkAccess: engine.checkAccess,
      addMarketplace: async () => ({ outcome: 'added', message: 'Added.', runs: [] }),
      readCatalog: async () => { fetchedCalls++; return { name: '', source: remoteSource, kind: 'git', fetchedAt: '', plugins: [], problem: 'should not fetch' }; },
      readRemotePlugin: async () => { fetchedCalls++; return { problem: 'should not fetch remote' }; },
      install: engine.install, uninstall: engine.uninstall, update: engine.update, setPart: engine.setPart, setWhole: engine.setWhole, setSkill: engine.setSkill,
    }, []);
    const res = await marketsLocal.turn(remoteSource, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxGit.home, { kind: 'skill', key: 'release-notes' });
    assert.ok(res.stopped, 'refused without cached catalog');
    assert.equal(fetchedCalls, 0, 'preflight must never fetch a missing Git catalog');
  } finally { await boxGit.cleanup(); }

  // (b) Single sibling agent with corrupt agents.json library -> refused BEFORE uninstalling plugin.
  const boxUnread = await takeApartHome({ withRecord: true });
  try {
    await rm(join(boxUnread.pluginDir, 'skills/changelog-check'), { recursive: true });
    await rm(join(boxUnread.cacheCopy, 'skills/changelog-check'), { recursive: true });
    await rm(join(boxUnread.pluginDir, '.mcp.json'));
    await rm(join(boxUnread.cacheCopy, '.mcp.json'));
    await put(join(boxUnread.home, '.central-knot/agents.json'), '{ broken json');
    const before = await treeBytes(boxUnread.home);
    const res = await boxUnread.markets.turn(boxUnread.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxUnread.home, { kind: 'skill', key: 'release-notes' });
    assert.ok(res.stopped, 'unreadable agent library refuses when agent is the only sibling');
    assert.deepEqual(await treeBytes(boxUnread.home), before, 'plugin stays installed and zero files changed');

    // (c) Also when agents.json is valid but ~/.claude/agents folder itself is unreadable -> refused BEFORE uninstalling.
    await rm(join(boxUnread.home, '.central-knot/agents.json'));
    await mkdir(join(boxUnread.home, '.claude/agents'), { recursive: true });
    const beforeDir = await treeBytes(boxUnread.home);
    const resDir = await withLock(join(boxUnread.home, '.claude/agents'), 'dir-unreadable', () =>
      boxUnread.markets.turn(boxUnread.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxUnread.home, { kind: 'skill', key: 'release-notes' }));
    assert.ok(resDir.stopped, 'unreadable ~/.claude/agents refuses before uninstall when agent is the only sibling');
    assert.deepEqual(await treeBytes(boxUnread.home), beforeDir, 'unreadable agent folder leaves plugin installed');
  } finally { await boxUnread.cleanup(); }
});

test('Take-apart skips siblings individually switched off in Claude Code and refuses when no enabled siblings remain', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const offMcp = await box.markets.setPart(box.market, 'team', 'release-helper', { kind: 'mcp', name: 'release-api' }, 'claude-cli', false, box.home);
    const offAgent = await box.markets.setPart(box.market, 'team', 'release-helper', { kind: 'agent', name: 'release-reviewer' }, 'claude-cli', false, box.home);
    assert.equal(offMcp.reports[0]?.outcome, 'part-off');
    assert.equal(offAgent.reports[0]?.outcome, 'part-off');

    const taken = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false), true, 'enabled skill sibling landed');
    assert.equal(await stat(join(box.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'individually Off agent stays off and is not placed');
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')).mcpServers?.['release-api'], undefined, 'individually Off MCP server stays off and is not placed');

    // Undo restores plugin AND preserves original per-part Off flags in Claude Code.
    const undone = await box.markets.undoTurn(box.market, 'release-helper', taken.before ?? null, taken.back ?? [], box.home);
    assert.equal(undone.stopped, undefined);
    const items = await readPluginItems({ home: box.home, actual: true, dataDir: join(box.base, 'data'), binaries: {}, apps: {} }, ['claude-cli']);
    const restored = items.find(p => p.plugin === 'release-helper' && p.tool === 'claude-cli');
    assert.deepEqual([restored?.serversOff, restored?.agentsOff], [['release-api'], ['release-reviewer']]);

    // When no enabled siblings remain (removing changelog-check leaves only Off siblings), take-apart refuses with nothing changed.
    await rm(join(box.pluginDir, 'skills/changelog-check'), { recursive: true });
    await rm(join(box.cacheCopy, 'skills/changelog-check'), { recursive: true });
    const beforeAllOff = await treeBytes(box.home);
    const refused = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(refused.stopped ?? '', /no other parts|Nothing was changed/);
    assert.deepEqual(await treeBytes(box.home), beforeAllOff, 'all-Off siblings refusal leaves everything untouched');
  } finally { await box.cleanup(); }
});

test('Turning an already-installed disabled plugin on in Claude Code clears standalone copies and alone marks', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const taken = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    // Simulate manual install + disable with sync off: plugin is installed & Off while standalone copies remain on disk.
    const { execFileSync } = await import('node:child_process');
    for (const verb of ['install', 'disable']) {
      execFileSync(join(box.base, 'bin/claude'), ['plugin', verb, 'release-helper@team', '--scope', 'user'], { env: { PATH: process.env.PATH!, HOME: box.home } });
    }
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false), true, 'standalone skill present before Turn on');
    const turnedOn = await box.markets.turn(box.market, 'release-helper', 'let-in', 'claude-cli', box.home);
    assert.equal(turnedOn.stopped, undefined);
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true, 'plugin enabled');
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check')).then(() => true, () => false), false, 'standalone skill cleared on Turn on');
    assert.equal(await stat(join(box.home, '.claude/agents/release-reviewer.md')).then(() => true, () => false), false, 'standalone agent cleared on Turn on');
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude.json'), 'utf8')).mcpServers?.['release-api'], undefined, 'standalone MCP server cleared on Turn on');
    assert.equal(entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper')?.alone?.['claude-cli'], undefined, 'alone marks cleared on Turn on');
  } finally { await box.cleanup(); }
});

test('Take-apart rechecks confirmed options and version on nested uninstall’s own reread before writing anything', { skip: process.platform === 'win32' }, async () => {
  const validConfirm = {
    placed: ['agent:release-reviewer', 'mcp:release-api', 'skill:changelog-check'],
    ownSettings: false as boolean | 'unknown',
    installedVersion: '1.0.0',
    offeredVersion: '1.0.0',
    copy: 'same' as const,
    hooks: 2,
    hooksUnread: false,
    commands: 1,
    lspServers: ['rel-lsp'],
    outputStyles: ['terse'],
    stoppedParts: ['local-tool'],
  };

  // (a) Saved options written during preflight (just before nested uninstall's own reread) -> refused with changed: true and zero writes.
  const boxOpt = await takeApartHome({ withRecord: true, savedOptions: false });
  try {
    const beforeRec = await readFile(join(boxOpt.home, '.central-knot/plugins.json'), 'utf8');
    let writesChecked = 0;
    let injected = false;
    const hostDrift: MarketplaceHost = {
      ...boxOpt.host,
      writeAccess: async () => {
        if (++writesChecked === 3 && !injected) {
          injected = true;
          await put(join(boxOpt.home, '.claude/settings.json'), JSON.stringify({
            enabledPlugins: { 'release-helper@team': true },
            pluginConfigs: { 'release-helper@team': { options: { channel: 'canary' } } },
          }, null, 2));
        }
        return { allowed: true };
      },
    };
    const marketsDrift = createMarketplaces(hostDrift, boxOpt.use, []);
    const res = await marketsDrift.turn(boxOpt.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxOpt.home, { kind: 'skill', key: 'release-notes' }, validConfirm);
    assert.equal(injected, true, 'options injected right before nested uninstall reread');
    assert.equal(res.changed, true, 'nested uninstall reread detects mid-preflight saved options and returns changed: true');
    assert.equal(await readFile(join(boxOpt.home, '.central-knot/plugins.json'), 'utf8'), beforeRec, 'plugins.json untouched on nested drift refusal');
    const settingsAfter = JSON.parse(await readFile(join(boxOpt.home, '.claude/settings.json'), 'utf8'));
    assert.deepEqual(settingsAfter.pluginConfigs?.['release-helper@team']?.options, { channel: 'canary' }, 'mid-preflight saved options stay intact');
    const instAfter = JSON.parse(await readFile(join(boxOpt.home, '.claude/plugins/installed_plugins.json'), 'utf8'));
    assert.ok(instAfter.plugins?.['release-helper@team']?.length, 'plugin remains installed');
  } finally { await boxOpt.cleanup(); }

  // (b) Installed version changed during preflight (just before nested uninstall's own reread) -> refused with changed: true and zero writes.
  const boxVer = await takeApartHome({ withRecord: true, savedOptions: false });
  try {
    const beforeRec = await readFile(join(boxVer.home, '.central-knot/plugins.json'), 'utf8');
    let writesChecked = 0;
    let bumped = false;
    const hostVer: MarketplaceHost = {
      ...boxVer.host,
      writeAccess: async () => {
        if (++writesChecked === 3 && !bumped) {
          bumped = true;
          const instPath = join(boxVer.home, '.claude/plugins/installed_plugins.json');
          const inst = JSON.parse(await readFile(instPath, 'utf8'));
          inst.plugins['release-helper@team'][0].version = '1.1.0';
          await put(instPath, JSON.stringify(inst, null, 2));
        }
        return { allowed: true };
      },
    };
    const marketsVer = createMarketplaces(hostVer, boxVer.use, []);
    const res = await marketsVer.turn(boxVer.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxVer.home, { kind: 'skill', key: 'release-notes' }, validConfirm);
    assert.equal(bumped, true, 'installed version bumped right before nested uninstall reread');
    assert.equal(res.changed, true, 'nested uninstall reread detects mid-preflight version change and returns changed: true');
    assert.equal(await readFile(join(boxVer.home, '.central-knot/plugins.json'), 'utf8'), beforeRec, 'plugins.json untouched on nested version drift');
    const instAfter = JSON.parse(await readFile(join(boxVer.home, '.claude/plugins/installed_plugins.json'), 'utf8'));
    assert.equal(instAfter.plugins?.['release-helper@team']?.[0]?.version, '1.1.0', 'updated plugin stays installed');
  } finally { await boxVer.cleanup(); }
});

test('Take-apart attaches items-back reversal when saving plugins.json throws after a standalone file lands, and Undo removes the stray copy', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  const origRename = fs.promises.rename;
  try {
    const beforeSkills = await treeBytes(join(box.home, '.claude/skills'));
    const beforeRecord = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const pluginsPath = join(box.home, '.central-knot/plugins.json');
    let threwOnSave = false;
    fs.promises.rename = (async (oldPath: fs.PathLike, newPath: fs.PathLike) => {
      if (!threwOnSave && String(newPath) === pluginsPath && await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false)) {
        threwOnSave = true;
        throw Object.assign(new Error('Simulated plugins.json save failure'), { code: 'EIO' });
      }
      return origRename.call(fs.promises, oldPath, newPath);
    }) as typeof fs.promises.rename;
    syncBuiltinESMExports();
    const res = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    fs.promises.rename = origRename;
    syncBuiltinESMExports();
    assert.equal(threwOnSave, true, 'plugins.json save threw right after standalone skill landed');
    assert.equal(await stat(join(box.home, '.claude/skills/changelog-check/SKILL.md')).then(() => true, () => false), true, 'standalone skill landed before plugins.json save failed');
    assert.match(res.stopped ?? '', /Simulated plugins\.json save failure/, 'savePluginRecord failure surfaced in stopped');
    assert.deepEqual(res.back?.map(op => op.action), ['items-back', 'install', 'cleanup-items'], 'already-built itemsOp reversal returned alongside plugin install and cleanup-items');
    const undone = await box.markets.undoTurn(box.market, 'release-helper', res.before ?? null, res.back ?? [], box.home);
    assert.equal(undone.stopped, undefined, 'Undo succeeds cleanly after save error');
    assert.deepEqual(await treeBytes(join(box.home, '.claude/skills')), beforeSkills, 'Undo removes stray standalone skill before reinstalling plugin');
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), beforeRecord, 'plugins.json restored byte-for-byte');
    assert.equal(JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8')).enabledPlugins?.['release-helper@team'], true, 'plugin reinstalled whole');
  } finally {
    fs.promises.rename = origRename;
    syncBuiltinESMExports();
    await box.cleanup();
  }
});

test('Take-apart preflight defers format-2 sync-record migration on refusal and reuses shown.tools without nonlocal host.read', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    const syncPath = join(box.home, '.central-knot/sync.json');
    const gen = 'gen-fmt2-test';
    await put(syncPath, `${JSON.stringify({ formatVersion: 2, generation: gen, owner: 'test', ownerName: 'Test', syncEverything: false }, null, 2)}\n`);
    await put(box.share.settingsPath, `${JSON.stringify({ homes: { [box.home]: { generation: gen } } }, null, 2)}\n`);
    // Standalone target copy triggers preflight refusal after lookAtKinds.
    await put(join(box.home, '.claude/skills/release-notes/SKILL.md'), '---\nname: release-notes\ndescription: Mine.\n---\nMine.\n');
    const beforeSync = await readFile(syncPath, 'utf8');
    const readLocals: (boolean | undefined)[] = [];
    const hostSpy: MarketplaceHost = {
      ...box.host,
      read: async (readId, local) => { readLocals.push(local); return box.host.read(readId, local); },
    };
    const marketsSpy = createMarketplaces(hostSpy, box.use, []);
    const refused = await marketsSpy.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(refused.stopped ?? '', /already has its own copy|Nothing was changed/);
    assert.equal(await readFile(syncPath, 'utf8'), beforeSync, 'format-2 sync.json must not be migrated on preflight refusal');
    assert.equal(JSON.parse(await readFile(syncPath, 'utf8')).formatVersion, 2, 'formatVersion remains 2');
    assert.ok(readLocals.length > 0 && readLocals.every(local => local === true), `preflight must reuse shown.tools without nonlocal host.read, got locals=${JSON.stringify(readLocals)}`);
  } finally { await box.cleanup(); }
});

test('Take-apart excludes non-skill siblings instead of assuming On when installed-copy switch state cannot be read', { skip: process.platform === 'win32' }, async () => {
  const box = await takeApartHome({ withRecord: true });
  try {
    // Turn release-api (MCP) and release-reviewer (agent) Off in Claude Code, then simulate installedCopies failing to find/read the copy.
    await box.markets.setPart(box.market, 'team', 'release-helper', { kind: 'mcp', name: 'release-api' }, 'claude-cli', false, box.home);
    await box.markets.setPart(box.market, 'team', 'release-helper', { kind: 'agent', name: 'release-reviewer' }, 'claude-cli', false, box.home);
    // Remove changelog-check so ONLY non-skill siblings remain.
    await rm(join(box.pluginDir, 'skills/changelog-check'), { recursive: true });
    await rm(join(box.cacheCopy, 'skills/changelog-check'), { recursive: true });
    const missingRoot = join(box.base, 'empty-claude-config');
    await mkdir(missingRoot, { recursive: true });
    let homeCalls = 0;
    const hostFailCopies: MarketplaceHost = {
      ...box.host,
      home: () => {
        // Call 1: guard/notOpen, Call 2: look context -> real home; Call 3: takeApart ctx for installedCopies -> missing config root so installedCopies returns [].
        if (++homeCalls === 3) return { home: box.home, actual: true, overrides: { 'claude-cli': missingRoot } };
        return { home: box.home, actual: true };
      },
    };
    const marketsFail = createMarketplaces(hostFailCopies, box.use, []);
    const before = await treeBytes(box.home);
    const res = await marketsFail.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.match(res.stopped ?? '', /no other parts|Nothing was changed/, 'non-skill siblings excluded when installed-copy switch state is unavailable');
    assert.deepEqual(await treeBytes(box.home), before, 'zero files written when only unavailable non-skill siblings exist');
  } finally { await box.cleanup(); }
});

test('Turning a plugin on after take-apart keeps alone marks cleared when keptOut has an entry for another tool', { skip: process.platform === 'win32' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const box = await takeApartHome({ withRecord: true });
  try {
    const taken = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    // Seed a Pi item in keptOut alongside Claude Code's alone marks.
    const rec = (await readPluginRecord(box.home)).record!;
    const entry = entryOf(rec, box.market, 'release-helper')!;
    await savePluginRecord(box.home, {
      ...rec,
      plugins: rec.plugins.map(p => (p.id === entry.id ? { ...p, keptOut: { 'pi-cli': ['skill:release-notes'] } } : p)),
    });
    for (const verb of ['install', 'disable']) {
      execFileSync(join(box.base, 'bin/claude'), ['plugin', verb, 'release-helper@team', '--scope', 'user'], { env: { PATH: process.env.PATH!, HOME: box.home } });
    }
    const turnedOn = await box.markets.turn(box.market, 'release-helper', 'let-in', 'claude-cli', box.home);
    assert.equal(turnedOn.stopped, undefined);
    const afterLetIn = entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper');
    assert.equal(afterLetIn?.alone?.['claude-cli'], undefined, 'alone marks stay cleared after let-in Turn on even with Pi keptOut');
    assert.deepEqual(afterLetIn?.keptOut, { 'pi-cli': ['skill:release-notes'] }, 'Pi keptOut stays preserved on Claude Code let-in');

    // Also verify whole-plugin On clears both keptOut and keeps promote's cleared alone marks gone.
    const rec2 = (await readPluginRecord(box.home)).record!;
    await savePluginRecord(box.home, {
      ...rec2,
      plugins: rec2.plugins.map(p => (p.id === entry.id ? { ...p, on: false, alone: { 'claude-cli': ['skill:changelog-check'] }, keptOut: { 'pi-cli': ['skill:release-notes'] } } : p)),
    });
    execFileSync(join(box.base, 'bin/claude'), ['plugin', 'disable', 'release-helper@team', '--scope', 'user'], { env: { PATH: process.env.PATH!, HOME: box.home } });
    const wholeOn = await box.markets.turn(box.market, 'release-helper', 'on', undefined, box.home);
    assert.equal(wholeOn.stopped, undefined);
    const afterWholeOn = entryOf((await readPluginRecord(box.home)).record, box.market, 'release-helper');
    assert.equal(afterWholeOn?.alone?.['claude-cli'], undefined, 'alone marks stay cleared after whole-plugin On with keptOut');
    assert.equal(afterWholeOn?.keptOut, undefined, 'keptOut cleared on whole-plugin On');
  } finally { await box.cleanup(); }
});

test('W23: Take apart creates zero Library row for omitted target, issues ONE cleanup-items op (including 55+ parts), removes transient siblings on Undo, handles early install failure retry + cleanup-only retry, and reports verified restored version', { skip: process.platform === 'win32' }, async () => {
  const { skillKind } = await import('../src/skills.ts');
  const { agentKind } = await import('../src/agents.ts');
  const { serverKind } = await import('../src/servers.ts');
  const { notUndone } = await import('../src/pluginplan.ts');

  // 1. Standard Take apart with changed version (0.4.1 installed -> 0.5.0 reinstalled): omitted target never materialized, single cleanup-items op, Undo removes transient siblings and reports verified version 0.5.0!
  const box = await takeApartHome({ withRecord: true });
  try {
    // Seed marketplace catalog with 0.5.0 while installed copy is 0.4.1 (and make stand-in install catalog version).
    const mktPath = join(box.market, '.claude-plugin/marketplace.json');
    const mkt = JSON.parse(await readFile(mktPath, 'utf8'));
    mkt.plugins[0].version = '0.5.0';
    await writeFile(mktPath, JSON.stringify(mkt, null, 2));
    // Update stand-in to install version from marketplace.json (or override file install-version) so we test both changed and mismatched-catalog versions.
    const binPath = join(box.base, 'bin/claude');
    const binText = await readFile(binPath, 'utf8');
    await writeFile(binPath, binText.replace(/const dest = path\.join\(home, '\.claude\/plugins\/cache', marketName, name, '1\.0\.0'\);/,
      `const verFile = path.join(home, 'install-version'); const ver = fs.existsSync(verFile) ? fs.readFileSync(verFile, 'utf8').trim() : (readJson(path.join(${JSON.stringify(box.market)}, '.claude-plugin/marketplace.json')).plugins.find(p => p.name === name)?.version || '1.0.0'); const dest = path.join(home, '.claude/plugins/cache', marketName, name, ver);`)
      .replace(/version: '1\.0\.0'/g, 'version: ver'), { mode: 0o755 });
    const instPath = join(box.home, '.claude/plugins/installed_plugins.json');
    const instJson = JSON.parse(await readFile(instPath, 'utf8'));
    instJson.plugins['release-helper@team'][0].version = '0.4.1';
    await writeFile(instPath, JSON.stringify(instJson, null, 2));

    const taken = await box.markets.turn(box.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken.stopped, undefined);
    const skillsAfter = (await skillKind.open(box.share)).library.items;
    const agentsAfter = (await agentKind.open(box.share)).library.items;
    const mcpAfter = (await serverKind.open(box.share)).library.items;
    assert.equal(skillsAfter['release-notes'], undefined, 'omitted target release-notes is NEVER materialized in Library');
    assert.ok(skillsAfter['changelog-check'], 'placed sibling changelog-check exists in Library');
    assert.ok(agentsAfter['release-reviewer'], 'placed sibling release-reviewer exists in Library');
    assert.ok(mcpAfter['release-api'], 'placed sibling release-api exists in Library');
    const cleanOps = (taken.back ?? []).filter(op => op.action === 'cleanup-items');
    assert.equal(cleanOps.length, 1, 'Take apart issues exactly ONE cleanup-items op');
    const installOp = (taken.back ?? []).find(op => op.action === 'install') as (PluginOp & { wasVersion?: string }) | undefined;
    assert.equal(installOp?.wasVersion, '0.4.1', 'inverse install op captures removed version 0.4.1');

    // Early install failure: items-back settles, install fails -> handle.remaining advances so retry succeeds and cleans up!
    await writeFile(join(box.home, 'fail-install'), '1');
    const attempt1 = await box.markets.undoTurn(box.market, 'release-helper', taken.before ?? null, taken.back ?? [], box.home);
    await rm(join(box.home, 'fail-install'), { force: true });
    const leftAfterInstallFail = notUndone(taken.back ?? [], attempt1.done);
    assert.deepEqual(leftAfterInstallFail.map(op => op.action), ['install', 'cleanup-items'], 'failed install keeps [install, cleanup-items] pending (items-back settled)');
    assert.ok((await skillKind.open(box.share)).library.items['changelog-check'], 'transient siblings NOT deleted while reinstall failed');

    // Incomplete [install]-only retry (omitting companion cleanup-items after items-back already settled) is rejected with zero mutations, leaving genuine retry intact!
    const pluginsBeforeBadRetry = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const instBeforeBadRetry = await readFile(instPath, 'utf8');
    const incompleteRetry = await box.markets.undoTurn(box.market, 'release-helper', taken.before ?? null, leftAfterInstallFail.filter(op => op.action !== 'cleanup-items'), box.home);
    assert.deepEqual(incompleteRetry, { stopped: 'That request was malformed, so nothing ran.', done: [] }, 'incomplete [install]-only retry without cleanup-items is rejected');
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), pluginsBeforeBadRetry, 'incomplete retry leaves plugins.json untouched');
    assert.equal(await readFile(instPath, 'utf8'), instBeforeBadRetry, 'incomplete retry leaves installed_plugins.json untouched');
    assert.ok((await skillKind.open(box.share)).library.items['changelog-check'], 'incomplete retry leaves transient siblings untouched');

    // Retry succeeds: reinstalls 0.5.0, then runs cleanup-items removing all transient siblings!
    const retry = await box.markets.undoTurn(box.market, 'release-helper', taken.before ?? null, leftAfterInstallFail, box.home);
    assert.equal(retry.stopped, undefined);
    assert.deepEqual(notUndone(leftAfterInstallFail, retry.done), [], 'retry settles install and cleanup-items');
    const reinstalled = retry.done.find(step => step.action === 'install') as (typeof retry.done[number] & { wasVersion?: string }) | undefined;
    assert.equal(reinstalled?.report.version, '0.5.0', 'reinstall ActionReport carries verified installed state.version');
    assert.equal(reinstalled?.wasVersion, '0.4.1', 'undoTurn decorates wasVersion onto install step');
    assert.deepEqual([
      Object.keys((await skillKind.open(box.share)).library.items),
      Object.keys((await agentKind.open(box.share)).library.items),
      Object.keys((await serverKind.open(box.share)).library.items),
    ], [[], [], []], 'all transient sibling shelf records deleted on Undo');

    // 2. Tool installs older version 0.4.5 from its own marketplace copy while Central Knot catalog advertises 0.5.0 -> ActionReport reports actual 0.4.5!
    const inst2 = JSON.parse(await readFile(instPath, 'utf8'));
    inst2.plugins['release-helper@team'][0].version = '0.4.1';
    await writeFile(instPath, JSON.stringify(inst2, null, 2));
    await writeFile(join(box.home, 'install-version'), '0.4.5');
    const un = await box.markets.turn(box.market, 'release-helper', 'uninstall', 'claude-cli', box.home);
    const unUndo = await box.markets.undoTurn(box.market, 'release-helper', un.before ?? null, un.back ?? [], box.home);
    const unStep = unUndo.done.find(step => step.action === 'install') as (typeof unUndo.done[number] & { wasVersion?: string }) | undefined;
    assert.deepEqual([unStep?.wasVersion, unStep?.report.version], ['0.4.1', '0.4.5'], 'reports verified tool version 0.4.5, never catalog 0.5.0');

    // 3. Already-installed branch in plugins.install also copies verified state.version.
    const already = await box.markets.install(box.market, 'team', 'release-helper', ['claude-cli'], box.home);
    assert.equal(already.reports[0]?.version, '0.4.5', 'already-installed branch returns verified state.version');
  } finally { await box.cleanup(); }

  // 4. 55+ parts Take apart issues ONE cleanup-items op and cleans up all 55+ transient rows on Undo.
  const box55 = await takeApartHome({ withRecord: true });
  try {
    for (let i = 1; i <= 55; i++) {
      const s = `extra-skill-${String(i).padStart(2, '0')}`;
      const body = `---\nname: ${s}\ndescription: Skill ${i}.\n---\nSkill ${i}.\n`;
      await put(join(box55.pluginDir, `skills/${s}/SKILL.md`), body);
      await put(join(box55.cacheCopy, `skills/${s}/SKILL.md`), body);
    }
    const taken55 = await box55.markets.turn(box55.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', box55.home, { kind: 'skill', key: 'release-notes' });
    assert.equal(taken55.stopped, undefined);
    assert.equal((taken55.back ?? []).filter(op => op.action === 'cleanup-items').length, 1, '55+ parts uses ONE cleanup-items op');
    assert.equal((taken55.back ?? []).filter(op => op.action === 'items-back').length, 1, '55+ parts uses ONE merged items-back op');
    assert.equal((await skillKind.open(box55.share)).library.items['release-notes'], undefined, 'target skill absent from Library');
    const undone55 = await box55.markets.undoTurn(box55.market, 'release-helper', taken55.before ?? null, taken55.back ?? [], box55.home);
    assert.equal(undone55.stopped, undefined);
    assert.deepEqual(notUndone(taken55.back ?? [], undone55.done), []);
    assert.deepEqual(Object.keys((await skillKind.open(box55.share)).library.items), [], 'all 56 transient skills removed on Undo');
  } finally { await box55.cleanup(); }

  // 5. Authenticated cleanup handle & IPC validation reject forged priorEntry, altered cleanOp, invalid wasVersion/selective, and skip plugin entry re-restore on cleanup-only retry.
  const boxAuth = await takeApartHome({ withRecord: true });
  try {
    const taken = await boxAuth.markets.turn(boxAuth.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', boxAuth.home, { kind: 'skill', key: 'release-notes' });
    const cleanOp = taken.back!.find(op => op.action === 'cleanup-items')!;
    const badPrior = await boxAuth.markets.undoTurn(boxAuth.market, 'release-helper', null, taken.back!, boxAuth.home);
    assert.equal(badPrior.stopped, 'That request was malformed, so nothing ran.', 'forged priorEntry rejected');
    const badCleanOp = await boxAuth.markets.undoTurn(boxAuth.market, 'release-helper', taken.before ?? null, taken.back!.map(op => (op === cleanOp ? { ...op, tool: 'pi-cli' as const } : op)), boxAuth.home);
    assert.equal(badCleanOp.stopped, 'That request was malformed, so nothing ran.', 'altered cleanOp rejected');
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...boxAuth.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only.' }) });
    const ipcUndo = (before: unknown, back: unknown) => handlers.get('plugins:undo-turn')!(boxAuth.market, 'release-helper', before, back, boxAuth.home) as Promise<{ stopped?: string }>;
    const installOp = taken.back!.find(op => op.action === 'install')!;
    assert.equal((await ipcUndo(taken.before, [{ ...installOp, action: 'remove', wasVersion: '0.4.1' }])).stopped, 'That request was malformed, so nothing ran.', 'wasVersion rejected on non-install op');
    assert.equal((await ipcUndo(taken.before, [{ ...cleanOp, wasVersion: '0.4.1' }])).stopped, 'That request was malformed, so nothing ran.', 'wasVersion rejected on cleanup-items op');
    assert.equal((await ipcUndo(taken.before, [{ ...installOp, toolOff: true, wasVersion: '0.4.1' }])).stopped, 'That request was malformed, so nothing ran.', 'wasVersion rejected on toolOff op');
    assert.equal((await ipcUndo({ ...taken.before!, selective: ['claude-cli'] }, [installOp])).stopped, 'That request was malformed, so nothing ran.', 'selective rejected for plugin-native tool');
    assert.equal((await ipcUndo({ ...taken.before!, selective: ['pi-cli', 'pi-cli'] }, [installOp])).stopped, 'That request was malformed, so nothing ran.', 'duplicate selective rejected');
  } finally { await boxAuth.cleanup(); }
});

test('W23-R1 #3: Mandatory cleanup plan rejects missing companion cleanup-items before mutation while keeping catalog On opt-in compatible', async () => {
  const b3 = await takeApartHome({ withRecord: true });
  try {
    const taken = await b3.markets.turn(b3.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', b3.home, { kind: 'skill', key: 'release-notes' });
    const withoutClean = taken.back!.filter(op => op.action !== 'cleanup-items');
    assert.ok(withoutClean.some(op => op.action === 'items-back' && !!op.created));
    const rejected = await b3.markets.undoTurn(b3.market, 'release-helper', taken.before ?? null, withoutClean, b3.home);
    assert.equal(rejected.stopped, 'That request was malformed, so nothing ran.', 'incomplete mandatory Undo plan rejected');
    assert.ok((await skillKind.open(b3.share)).library.items['changelog-check']?.on, 'items untouched by rejected incomplete plan');
    const genuine = await b3.markets.undoTurn(b3.market, 'release-helper', taken.before ?? null, taken.back!, b3.home);
    assert.equal(genuine.stopped, undefined);
    assert.deepEqual(notUndone(taken.back!, genuine.done), []);
    assert.deepEqual(Object.keys((await skillKind.open(b3.share)).library.items), [], 'genuine Undo after rejected incomplete call cleans up');
  } finally { await b3.cleanup(); }

  const bCat = await setup({ pi: true });
  try {
    const market = join(bCat.base, 'market');
    await marketplace(market, 'team', ['kit']);
    await bCat.markets.add(market);
    const on = await bCat.markets.turn(market, 'kit', 'on', undefined, bCat.home);
    assert.equal(on.back!.some(op => op.action === 'cleanup-items'), false, 'catalog On issues no mandatory cleanup-items op');
    assert.ok(on.back!.some(op => op.action === 'items-back' && !!op.created), 'catalog On still tags optional handle token');
    const plainUndo = await bCat.markets.undoTurn(market, 'kit', on.before ?? null, on.back!, bCat.home);
    assert.equal(plainUndo.stopped, undefined, 'ordinary catalog On Undo without cleanup-items remains accepted');
  } finally { await bCat.cleanup(); }
});

test('W23-R1 #4: Intervening Sync removal (off / in-line) on Take apart Undo retry settles transient cleanup cleanly', async () => {
  if (lockSkip) return;
  const b4 = await takeApartHome({ withRecord: true });
  try {
    const taken = await b4.markets.turn(b4.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', b4.home, { kind: 'skill', key: 'release-notes' });
    const agentDir = join(b4.home, '.claude/agents');
    const first = await withLock(agentDir, 'dir-readonly', () => b4.markets.undoTurn(b4.market, 'release-helper', taken.before ?? null, taken.back!, b4.home));
    const left = notUndone(taken.back!, first.done);
    assert.deepEqual(left.map(op => op.action), ['items-back', 'install', 'cleanup-items']);
    await homePass({ ...b4.share, reads: new Map() }, b4.tools, true);
    const retry = await b4.markets.undoTurn(b4.market, 'release-helper', taken.before ?? null, left, b4.home);
    assert.equal(retry.stopped, undefined);
    assert.deepEqual(notUndone(left, retry.done), []);
    assert.deepEqual([
      Object.keys((await skillKind.open(b4.share)).library.items),
      Object.keys((await agentKind.open(b4.share)).library.items),
      Object.keys((await serverKind.open(b4.share)).library.items),
    ], [[], [], []], 'intervening Sync in-line removal still lets retry clean up release-reviewer');
  } finally { await b4.cleanup(); }
});

test('W23-R1 #5: Failed sibling local-cleanup retry carried into Take apart plan and standalone Put only verification failure preserves retryable Undo', async () => {
  if (lockSkip) return;
  const b5a = await takeApartHome({ withRecord: true });
  try {
    const agentDir = join(b5a.home, '.claude/agents');
    await mkdir(agentDir, { recursive: true });
    const origAgentSave = agentKind.save;
    let failDropOnce = true;
    agentKind.save = async (homeDir, library) => {
      if (failDropOnce && homeDir === b5a.home && !library.items['release-reviewer']) { failDropOnce = false; throw new Error('Transient cleanup write failure'); }
      return origAgentSave(homeDir, library);
    };
    let taken: PluginTurnResult;
    try {
      taken = await withLock(agentDir, 'dir-readonly', () => b5a.markets.turn(b5a.market, 'release-helper', 'take-apart' as PluginTurn, 'claude-cli', b5a.home, { kind: 'skill', key: 'release-notes' }));
    } finally { agentKind.save = origAgentSave; }
    assert.ok((await agentKind.open(b5a.share)).library.items['release-reviewer'], 'failed sibling row left behind after local cleanup save failed');
    assert.equal((taken.back ?? []).filter(op => op.action === 'cleanup-items').length, 1, 'Take apart carries unsettled failed sibling in its single cleanup-items op');
    const undone = await b5a.markets.undoTurn(b5a.market, 'release-helper', taken.before ?? null, taken.back!, b5a.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(notUndone(taken.back!, undone.done), []);
    assert.deepEqual([
      Object.keys((await skillKind.open(b5a.share)).library.items),
      Object.keys((await agentKind.open(b5a.share)).library.items),
      Object.keys((await serverKind.open(b5a.share)).library.items),
    ], [[], [], []], 'Take apart Undo cleans up failed sibling whose local cleanup failed');
  } finally { await b5a.cleanup(); }

  const b5b = await takeApartHome({ withRecord: true, tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(b5b.home, '.copilot/skills'), { recursive: true });
    const histPath = join(b5b.home, '.central-knot/history.json');
    const skillsPath = join(b5b.home, '.central-knot/skills.json');
    const origShare = b5b.host.share!;
    let lockedHist = false;
    b5b.host.share = () => {
      if (!lockedHist && fs.existsSync(skillsPath)) { lockedHist = true; fs.chmodSync(histPath, 0o000); }
      return origShare();
    };
    let failed: PluginTurnResult;
    try {
      failed = await withLock(join(b5b.home, '.copilot/skills'), 'dir-readonly', () => b5b.markets.turn(b5b.market, 'release-helper', 'let-in', 'copilot-cli', b5b.home, { kind: 'skill', key: 'release-notes' }));
    } finally {
      b5b.host.share = origShare;
      await chmod(histPath, 0o644).catch(() => undefined);
    }
    assert.equal(failed.back?.map(op => op.action).join(','), 'items-back,cleanup-items', 'standalone Put only verification failure preserves retryable [items-back, cleanup-items]');
    const retry = await b5b.markets.undoTurn(b5b.market, 'release-helper', failed.before ?? null, failed.back!, b5b.home);
    assert.equal(retry.stopped, undefined);
    assert.deepEqual(notUndone(failed.back!, retry.done), []);
    assert.equal((await skillKind.open(b5b.share)).library.items['release-notes'], undefined, 'retry after History becomes readable cleans up transient row');
  } finally { await b5b.cleanup(); }
});

test('W23-R1 #6: Recorded version longer than 200 chars is omitted at issuance so Uninstall Undo stays valid over IPC', async () => {
  const b6 = await takeApartHome({ withRecord: true });
  try {
    const instPath = join(b6.home, '.claude/plugins/installed_plugins.json');
    const inst = JSON.parse(await readFile(instPath, 'utf8'));
    inst.plugins['release-helper@team'][0].version = `1.${'0'.repeat(250)}`;
    await writeFile(instPath, JSON.stringify(inst, null, 2));
    const un = await b6.markets.turn(b6.market, 'release-helper', 'uninstall', 'claude-cli', b6.home);
    assert.equal(un.stopped, undefined);
    const installOp = un.back!.find(op => op.action === 'install');
    assert.equal(installOp?.wasVersion, undefined, 'over-long recorded version omitted on inverse install op');
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { ...b6.host, writeAccess: async () => ({ allowed: false, reason: 'Preview only.' }) });
    const ipcCheck = await handlers.get('plugins:undo-turn')!(b6.market, 'release-helper', un.before ?? null, un.back!, b6.home) as { stopped?: string };
    assert.equal(ipcCheck.stopped, 'Preview only.', 'IPC schema accepts Uninstall Undo after over-long recorded version (reaches writeAccess guard)');
    const undone = await b6.markets.undoTurn(b6.market, 'release-helper', un.before ?? null, un.back!, b6.home);
    assert.equal(undone.stopped, undefined);
    assert.equal(undone.done[0]?.report.outcome, 'installed', 'plugin reinstalled cleanly on Undo');
  } finally { await b6.cleanup(); }
});

test('Only in sets one fixed subset before the first write, survives Off and updates, Sync to all includes later tools', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  const box = await switchHome({ tools });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    const at = fivePlaces(box), scope = (only: HarnessId[] | 'all') => box.markets.turn(box.root, 'pdf', 'on', undefined, box.home, undefined, undefined, only);
    await scope(['pi-cli']);
    assert.deepEqual([await at.pi(), await at.opencode(), at.claude()], [true, false, []]);
    assert.deepEqual((await box.record()).plugins.map(row => row.plugin), ['pdf']);
    await box.markets.turn(box.root, 'pdf', 'off', undefined, box.home);
    assert.equal(await at.pi(), false);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await put(join(box.root, 'plugins/pdf/skills/pdf/SKILL.md'), '---\nname: pdf\ndescription: revised\n---\nNew version');
    const update = await box.markets.items(box.root, 'team', 'pdf', ['pi-cli'], box.home);
    assert.equal(update.trigger, 'automatic');
    assert.ok(update.reports[0]?.itemChanges?.some(change => change.item === 'pdf' && change.outcome === 'written' && change.kind === 'skill'));
    assert.match(await readFile(box.piSkill('pdf'), 'utf8'), /New version/);
    assert.deepEqual([await at.opencode(), at.claude()], [false, []]);
    tools.push('codex-cli');
    assert.equal((await box.switchOf('pdf')).tools['codex-cli']!.wanted, false);
    await scope('all');
    assert.deepEqual([await at.pi(), await at.opencode(), at.claude(), (await at.entry()).except], [true, true, ['install pdf claude-cli'], []]);
    const narrow = await scope(['opencode-cli']);
    const late = await box.markets.installJoined(box.root, 'team', 'pdf', ['codex-cli'], box.home);
    assert.equal(late.reports[0]?.outcome, 'held');
    assert.match(late.reports[0]!.message, /destinations changed/);
    assert.equal((await box.markets.update(box.root, 'team', 'pdf', ['claude-cli'], box.home)).reports[0]!.outcome, 'held');
    assert.deepEqual([await at.pi(), await at.opencode(), at.claude().at(-1)], [false, true, 'whole pdf@team claude-cli false']);
    await box.markets.undoTurn(box.root, 'pdf', narrow.before!, narrow.back!, box.home);
    assert.deepEqual([await at.pi(), await at.opencode(), at.claude().at(-1), (await at.entry()).except], [true, true, 'whole pdf@team claude-cli true', []]);
  } finally { await box.cleanup(); }
});

test('Comparing before first use reads changed files at the same version without creating a plugins record or discovering new tools', async () => {
  const box = await setup({ pi: true });
  try {
    const root = join(box.base, 'market');
    await versioned(root, 'team', { pdf: { version: '1.0.0', text: 'new words' }, extra: { version: '2.0.0' } });
    await put(join(box.base, 'data/marketplaces.json'), JSON.stringify([root]));
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0', text: 'old words' } });
    const original = box.host.read;
    box.host.read = (id, local) => { assert.equal(local, true); return original(id, local); };
    const before = await treeBytes(box.home);
    const result = await box.markets.pendingUpdates(box.home, true);
    assert.deepEqual(result.ops.map(op => [op.plugin, op.tool, op.offered]), [['pdf', 'claude-cli', '1.0.0']]);
    assert.equal(result.compared?.marketplaces[0]?.source, root);
    assert.deepEqual(box.calls, []);
    assert.deepEqual(await treeBytes(box.home), before);
  } finally { await box.cleanup(); }
});

test('Widening back to all after Only in keeps an overlapping per-skill exclusion', async () => {
  const tools: HarnessId[] = ['pi-cli', 'opencode-cli'];
  const box = await switchHome({ tools });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    const at = fivePlaces(box);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    await applySkills(box.host.share!(), tools, [{ key: 'pdf', on: true, except: ['opencode-cli'] }]);
    assert.deepEqual([await at.pi(), await at.opencode()], [true, false]);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home, undefined, undefined, ['pi-cli']);
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home, undefined, undefined, 'all');
    assert.deepEqual([await at.pi(), await at.opencode(), (await at.entry()).except], [true, false, []]);
  } finally { await box.cleanup(); }
});

test('Only in changes placement without applying an available linked update and keeps excluded future tools out', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
  const box = await switchHome({ tools });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const original = await readFile(box.piSkill('pdf'), 'utf8');
    await put(join(box.root, 'plugins/pdf/skills/pdf/SKILL.md'), original + '\nUpdated upstream\n');
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home, undefined, undefined, ['pi-cli']);
    assert.equal(await readFile(box.piSkill('pdf'), 'utf8'), original);
    assert.ok((await box.markets.pendingUpdates(box.home, true)).ops.some(op => op.action === 'update-items'));
  } finally { await box.cleanup(); }
});

test('Fixed selection with no managed items tool keeps previous links out of a later tool and has Undo', async () => {
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const box = await switchHome({ tools });
  try {
    for (const folder of ['.pi/agent', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    tools.pop();
    const only = await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home, undefined, undefined, ['claude-cli']);
    tools.push('opencode-cli');
    await applySkills(box.host.share!(), tools, []);
    assert.equal(await fivePlaces(box).opencode(), false);
    await box.markets.undoTurn(box.root, 'pdf', only.before!, only.back!, box.home);
    await applySkills(box.host.share!(), tools, []);
    assert.equal(await fivePlaces(box).opencode(), true);
  } finally { await box.cleanup(); }
});

test('An unregistered native install with competing marketplace listings cannot be updated from either one', async () => {
  const box = await setup({ tools: ['claude-cli'] });
  try {
    for (const key of ['one', 'two']) {
      const root = join(box.base, key);
      await versioned(root, 'team', { pdf: { version: '2.0.0' } });
      await box.markets.add(root);
    }
    await claudeHas(box.home, 'team', { pdf: { version: '1.0.0' } });
    const pending = await box.markets.pendingUpdates(box.home, true);
    assert.deepEqual(pending.ops, []);
    for (const market of pending.compared!.marketplaces) assert.match(JSON.stringify(market.states.pdf), /ambiguous/i);
    assert.equal((await box.markets.update(join(box.base, 'one'), 'team', 'pdf', ['claude-cli'], box.home)).reports[0]!.outcome, 'held');
    assert.equal(box.calls.some(call => call.startsWith('update')), false);
  } finally { await box.cleanup(); }
});

test('A changed supplier invalidates Apply even when its version string stays the same', async () => {
  const box = await switchHome({ tools: ['pi-cli'] });
  try {
    await mkdir(join(box.home, '.pi/agent'), { recursive: true });
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const original = await readFile(box.piSkill('pdf'), 'utf8');
    const offered = join(box.root, 'plugins/pdf/skills/pdf/SKILL.md');
    await put(offered, original + '\nOffered in review\n');
    const preview = await box.markets.pendingUpdates(box.home, true);
    const revision = preview.compared!.marketplaces.find(entry => entry.source === box.root)!.items!.pdf!.revision;
    assert.ok(revision);
    await put(offered, original + '\nChanged since review\n');
    const run = await box.markets.items(box.root, 'team', 'pdf', ['pi-cli'], box.home, false, true, revision);
    assert.match(run.stopped!, /review the update again/i);
    assert.equal(await readFile(box.piSkill('pdf'), 'utf8'), original);
  } finally { await box.cleanup(); }
});

test('Combined native-only review refuses a subsequent change to the same-version marketplace files', async () => {
  let calls = 0;
  const box = await switchHome({ tools: ['claude-cli'], engine: { update: async (_ctx, _catalog, _name, tool) => {
    calls++;
    return { tool, outcome: 'updated', message: 'Updated.', runs: [] };
  } } });
  try {
    await box.markets.turn(box.root, 'pdf', 'on', undefined, box.home);
    const offered = join(box.root, 'plugins/pdf/skills/pdf/SKILL.md');
    const original = await readFile(offered, 'utf8');
    await put(offered, original + '\nFirst revision\n');
    const view = (await box.markets.pendingUpdates(box.home, true)).compared!;
    const entry = view.marketplaces.find(e => e.source === box.root)!;
    const files = await box.markets.detail(box.root, 'pdf');
    assert.ok(files?.offered);
    const reviewed = reviewOf(view, entry, 'pdf', files);
    await put(offered, original + '\nAnother revision\n');
    const result = await box.markets.update(box.root, 'team', 'pdf', ['claude-cli'], box.home, { reviewed });
    assert.match(result.stopped ?? '', /review the update again/i);
    assert.equal(calls, 0);
    await put(offered, original + '\nFirst revision\n');
    await box.markets.update(box.root, 'team', 'pdf', ['claude-cli'], box.home, { reviewed });
    assert.equal(calls, 1);
  } finally { await box.cleanup(); }
});
