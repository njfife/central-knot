// A plugin's items in Pi and OpenCode as library items linked to it (library.ts A PLUGIN, pluginlibrary.ts), as worked examples
// on real files in a temp home, through the Plugins page's own calls (marketplaces.ts) with the tools' installers stood in for,
// as tests/marketplaces.test.ts stands them in. The table's rows alone, on single letters, are in tests/library.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { agentKind, agentsView, applyAgents, restoreAgent } from '../src/agents.ts';
import { pluginFiles } from '../src/catalogdetail.ts';
import { libraryAction, librarySentence } from '../src/historyactions.ts';
import { libraryWords, rowClicks } from '../src/libraryrow.ts';
import { isLibraryItem, type ItemKind } from '../src/library.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { readProfiles, saveProfile, switchProfile } from '../src/profiles.ts';
import { homeItems, inUse, pluginLive } from '../src/profileplan.ts';
import { createMarketplaces, registerMarketplaces, type MarketplaceEngine, type MarketplaceHost } from '../src/marketplaces.ts';
import { readPlugin, runItems } from '../src/pluginlibrary.ts';
import { notUndone, resultLines, resultParts } from '../src/pluginplan.ts';
import { entryOf as pluginEntryOf, readPluginRecord, type PluginEntry } from '../src/pluginrecord.ts';
import { itemsAllIn, itemsOnWords, notInWhy } from '../src/pluginstatus.ts';
import { readHistory, recordActivity } from '../src/history.ts';
import { homePass } from '../src/homepass.ts';
import * as engine from '../src/plugins.ts';
import { applyServers, restoreServer, serverKind, serversView } from '../src/servers.ts';
import type { ShareContext } from '../src/share.ts';
import { applySkills, restoreSkill, skillKind, skillsView } from '../src/skills.ts';
import { takeOver } from '../src/skilltakeover.ts';
import type { HarnessId, HomeView, PluginTurn } from '../src/types.ts';
import { execFileSync } from 'node:child_process';
import { connectRepo, pushRepo } from '../src/gitrepo.ts';
import { addSource, previewSource } from '../src/sources.ts';
import { repository, standInHosts } from './sourcerepo.ts';
import { lockSkip, withLock } from './fslock.ts';
import { slashPath } from './wincompat.ts';

const put = async (path: string, text: string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, text); };
const exists = (path: string) => stat(path).then(() => true, () => false);
const skill = (name: string, body = name) => `---\nname: ${name}\ndescription: ${name}\n---\n${body}\n`;

/**
 * The marketplace `team` with the plugin kit: the skills notes and review in skills/, the skill tools in extra/ (its plugin.json
 * lists that folder), the agent helper, and two MCP servers: relay (a command) and local (it runs from the plugin's folder, so
 * it stays with the plugin).
 */
async function market(root: string) {
  await put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'kit', source: './plugins/kit', version: '1.0.0' }] }));
  const kit = join(root, 'plugins/kit');
  await put(join(kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', skills: ['./extra/tools'] }));
  await put(join(kit, 'skills/notes/SKILL.md'), skill('notes'));
  await put(join(kit, 'skills/review/SKILL.md'), skill('review'));
  await put(join(kit, 'extra/tools/SKILL.md'), skill('tools'));
  await put(join(kit, 'agents/helper.md'), '---\nname: helper\ndescription: Helps.\n---\nHelp.\n');
  await put(join(kit, '.mcp.json'), JSON.stringify({ mcpServers: { relay: { command: 'npx', args: ['relay'] }, local: { command: '${CLAUDE_PLUGIN_ROOT}/bin/local' } } }));
  return kit;
}

/**
 * A home with Claude Code and Pi (or `tools`), whose Claude Code installs kit for real as far as its records go. `remote`: a
 * plugin kept in another repository is read from the copy Central Knot keeps of it, as the app reads it (nothing is fetched).
 */
async function kitHome(options: { tools?: HarnessId[]; remote?: true } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugin-items-')));
  const home = join(base, 'home'), root = join(base, 'market'), tools = options.tools ?? ['claude-cli', 'pi-cli'];
  await mkdir(join(home, '.pi/agent'), { recursive: true });
  const calls: string[] = [], notices: string[] = [];
  const listed = async () => (JSON.parse(await readFile(join(home, '.claude/plugins/installed_plugins.json'), 'utf8').catch(() => '{"plugins":{}}')) as { plugins: Record<string, unknown> }).plugins;
  const write = async (plugins: Record<string, unknown>) => put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  const share: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  const host: MarketplaceHost = {
    home: () => ({ home, actual: true }), read: async () => ({ tools: [...tools], snapshots: [] }), writeAccess: async () => ({ allowed: true }),
    dataDir: join(base, 'data'), pickFolder: async () => undefined, openExternal: async () => {}, leftOut: async () => [], share: () => share,
    notices: (kind, told) => { notices.push(...told.map(notice => `${kind} ${notice.kind} ${'item' in notice ? notice.item : ''}`)); },
  };
  const use: MarketplaceEngine = {
    findClis: async () => ({ binaries: { 'claude-cli': '/bin/true', 'copilot-cli': '/bin/true' }, apps: {} }),
    checkAccess: engine.checkAccess, addMarketplace: async () => ({ outcome: 'added', message: 'Added.', runs: [] }), readCatalog: engine.readCatalog,
    readRemotePlugin: options.remote ? engine.readRemotePlugin : async () => ({ problem: 'not in tests' }),
    install: async (_context, catalog, plugin, tool) => {
      calls.push(`install ${plugin} ${tool}`);
      if (await exists(join(home, `fail-${tool}`))) return { tool, outcome: 'failed', message: 'The network is unreachable.', runs: [], changed: false };
      // Copilot CLI's copy of a plugin it caches: its files, and its entry in config.json (plugins.ts installState).
      if (tool === 'copilot-cli') {
        const copy = join(home, '.copilot/installed-plugins', catalog.name, plugin);
        await put(join(copy, 'skills/notes/SKILL.md'), skill('notes'));
        await put(join(home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [{ name: plugin, marketplace: catalog.name, version: '1.0.0', cache_path: copy, enabled: true }] }));
        return { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true };
      }
      const copy = join(home, '.claude/plugins/cache', catalog.name, plugin, '1.0.0');
      await put(join(copy, 'skills/notes/SKILL.md'), skill('notes'));
      await write({ ...await listed(), [`${plugin}@${catalog.name}`]: [{ scope: 'user', installPath: copy, version: '1.0.0' }] });
      return { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true };
    },
    uninstall: async (_context, marketplace, plugin, tool) => {
      calls.push(`uninstall ${plugin} ${tool}`);
      if (tool === 'copilot-cli') {
        await rm(join(home, '.copilot/installed-plugins', marketplace, plugin), { recursive: true, force: true });
        await put(join(home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [] }));
        return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
      }
      const { [`${plugin}@${marketplace}`]: _gone, ...rest } = await listed();
      await write(rest);
      return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
    },
    update: async () => { throw new Error('not in these tests'); }, setSkill: async () => { throw new Error('not in these tests'); },
    setPart: async () => { throw new Error('not in these tests'); },
    // Claude Code's disable and enable write its settings, as its own do.
    setWhole: async (_context, marketplace, plugin, tool, on) => {
      calls.push(`whole ${plugin} ${tool} ${on}`);
      const path = join(home, '.claude/settings.json'), now = JSON.parse(await readFile(path, 'utf8').catch(() => '{}'));
      await put(path, JSON.stringify({ ...now, enabledPlugins: { ...now.enabledPlugins, [`${plugin}@${marketplace}`]: on } }));
      return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
    },
  };
  const markets = createMarketplaces(host, use, []);
  const kit = await market(root);
  await markets.add(root);
  await put(join(home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'git', url: root } } }));
  const turn = (what: PluginTurn, tool?: HarnessId) => markets.turn(root, 'kit', what, tool, home);
  const library = async () => ({ skill: (await skillKind.open(share)).library.items, agent: (await agentKind.open(share)).library.items, mcp: (await serverKind.open(share)).library.items });
  const view = async () => (await markets.view()).marketplaces.find(entry => entry.source === root)!;
  return {
    base, home, root, kit, calls, notices, share, markets, turn, library, view, tools, host, use,
    undo: (done: Awaited<ReturnType<typeof turn>>) => markets.undoTurn(root, 'kit', done.before!, done.back!, home),
    update: () => markets.items(root, 'team', 'kit', ['pi-cli'], home),
    /** Put only <key> here on a tool's line (ItemsAsk `only`): Pi's box ticked for that one item. */
    only: (key: string, kind: ItemKind = 'skill', tool: HarnessId = 'pi-cli', what: PluginTurn = 'let-in') => markets.turn(root, 'kit', what, tool, home, { kind, key }),
    pi: (path: string) => join(home, '.pi/agent', path),
    lines: async () => Object.fromEntries((await view()).items?.kit?.lines.map(line => [`${line.kind}:${line.key}`, line.state]) ?? []),
    cleanup: () => rm(base, { recursive: true, force: true }),
  };
}

/** Every file under a folder, by its path in it, with its bytes: what an Undo must leave as it was. */
async function files(folder: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const walk = async (dir: string) => { for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (entry.isDirectory()) await walk(join(dir, entry.name)); else found[slashPath(relative(folder, join(dir, entry.name)))] = await readFile(join(dir, entry.name), 'utf8');
  } };
  await walk(folder);
  return found;
}

// ---------- The read ----------

test('The read: each kind’s items as the tools’ own layout gives them, a skill keyed by its folder, a server that runs from the plugin left out, and whole', async () => {
  const box = await kitHome();
  try {
    const entry = { id: 'kit-id', source: box.root, marketName: 'team', plugin: 'kit', on: true, except: [] };
    const read = await readPlugin(await pluginFiles(box.kit, { name: 'kit', source: './plugins/kit' }, box.root), entry, '2026-11-15T00:00:00.000Z', new Set(['kit-id']), []);
    const names = (kind: string) => [...read.find(each => each.kind === kind)!.names].map(([key, there]) => ('unreadable' in there ? `${key}: ${there.unreadable}` : key));
    assert.deepEqual(names('skill'), ['notes', 'review', 'tools'], 'skills/ and the folder its plugin.json lists');
    assert.deepEqual(names('agent'), ['helper']);
    assert.deepEqual(names('mcp'), ['relay', 'local: it names a plugin’s own folder or settings, which only Claude Code fills in, for a plugin']);
    assert.deepEqual(read.map(each => [each.kind, each.whole, each.link, each.plugin]), [['skill', true, 'plugin:kit@team', { on: true, outOf: [], into: [] }], ['agent', true, 'plugin:kit@team', { on: true, outOf: [], into: [] }], ['mcp', true, 'plugin:kit@team', { on: true, outOf: [], into: [] }]], 'a left-out server holds back no drop');
    // A folder named apart from its SKILL.md's name is keyed by its folder, as every tool's copy is; two folders of one name are both left out.
    await put(join(box.kit, 'skills/pdf-tools/SKILL.md'), skill('pdf'));
    await put(join(box.kit, 'more/notes/SKILL.md'), skill('notes', 'another'));
    await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', skills: ['./extra/tools', './more'] }));
    const again = await readPlugin(await pluginFiles(box.kit, { name: 'kit', source: './plugins/kit' }, box.root), entry, '', new Set(), []);
    assert.deepEqual([...again[0].names.keys()].sort(), ['notes', 'pdf-tools', 'review', 'tools']);
    assert.deepEqual(again[0].names.get('notes'), { unreadable: 'two skills in the plugin are named notes' });
    assert.equal(again[0].whole, true, 'two of one name are read, and left out: no drop is held back');
    // Its folder gone from the marketplace's copy reads as nothing at all: no kind is whole, so nothing turns off.
    const gone = await readPlugin(await pluginFiles(join(box.base, 'nowhere'), {}, box.base), entry, '', new Set(), []);
    assert.deepEqual(gone.map(each => [each.kind, each.whole, each.names.size]), [['skill', false, 0], ['agent', false, 0], ['mcp', false, 0]]);
  } finally { await box.cleanup(); }
});

test('A read that isn’t whole turns nothing off: a plugin.json that can’t be read, one skill that can’t be read, the plugin’s folder gone, the plugin dropped from its catalog, the marketplace unreadable', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    const linkedOn = async () => Object.values((await box.library()).skill).filter(item => item.source && item.on).map(item => item.key).sort();
    assert.deepEqual(await linkedOn(), ['notes', 'review', 'tools']);
    // Each in turn, then Update: what is there may update, but nothing is gone.
    const breakAndRead = async (spoil: () => Promise<void>, mend: () => Promise<void>, why: string) => {
      await spoil();
      await box.update();
      assert.deepEqual(await linkedOn(), ['notes', 'review', 'tools'], why);
      assert.equal(await exists(box.pi('skills/notes/SKILL.md')), true, why);
      await mend();
    };
    const manifest = join(box.kit, '.claude-plugin/plugin.json'), text = await readFile(manifest, 'utf8');
    await breakAndRead(() => put(manifest, '{ not json'), () => put(manifest, text), 'plugin.json can’t be read: it may name other folders');
    await breakAndRead(() => put(join(box.kit, 'skills/review/SKILL.md'), '---\nname: [review\n---\n'), () => put(join(box.kit, 'skills/review/SKILL.md'), skill('review')), 'one skill unreadable');
    const moved = join(box.base, 'kit-away');
    await breakAndRead(async () => { await rm(moved, { recursive: true, force: true }); await writeFile(join(box.base, 'noop'), ''); await import('node:fs/promises').then(fs => fs.rename(box.kit, moved)); },
      () => import('node:fs/promises').then(fs => fs.rename(moved, box.kit)), 'its folder gone from the marketplace’s copy');
    const catalog = join(box.root, '.claude-plugin/marketplace.json'), listed = await readFile(catalog, 'utf8');
    await breakAndRead(() => put(catalog, JSON.stringify({ name: 'team', plugins: [] })), () => put(catalog, listed), 'dropped from its catalog: not read at all');
    await breakAndRead(() => put(catalog, '{'), () => put(catalog, listed), 'the marketplace unreadable');
  } finally { await box.cleanup(); }
});

// ---------- The switch on its items ----------

test('On makes its items and turns them On in Pi; Pi’s box unticked takes them out of Pi only; Off takes them out and keeps them; each Undo leaves every file as it was', async () => {
  const box = await kitHome();
  try {
    const before = await files(box.pi(''));
    const on = await box.turn('on');
    assert.deepEqual(on.done.map(step => [step.tool, step.action, step.report.outcome]), [['claude-cli', 'install', 'installed'], ['pi-cli', 'install-items', 'installed']]);
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes'), 'byte for byte from the plugin');
    assert.equal(await exists(box.pi('skills/helper.md')), true, 'its agent, as a skill in Pi');
    assert.deepEqual(Object.keys(JSON.parse(await readFile(box.pi('mcp.json'), 'utf8')).mcpServers), ['relay'], 'the server that runs from the plugin stays with it');
    const items = await box.library();
    assert.deepEqual(Object.values(items.skill).map(item => [item.key, item.on, item.except, item.source === items.agent.helper!.source]), [['notes', true, [], true], ['review', true, [], true], ['tools', true, [], true]]);
    assert.equal(await exists(join(box.home, '.claude/skills/notes')), false, 'Claude Code has it with the plugin: no copy of its own');
    const onBytes = await files(box.pi(''));
    // Pi's box unticked, and its Undo.
    const out = await box.turn('keep-out', 'pi-cli');
    assert.deepEqual(out.done.map(step => [step.tool, step.action, step.report.changed]), [['pi-cli', 'remove-items', true]]);
    assert.deepEqual([await exists(box.pi('skills/notes')), box.calls.filter(call => call.startsWith('uninstall'))], [false, []], 'Pi only');
    assert.deepEqual(Object.values((await box.library()).skill).map(item => [item.on, item.except]), [[true, ['pi-cli']], [true, ['pi-cli']], [true, ['pi-cli']]]);
    await box.undo(out);
    assert.deepEqual(await files(box.pi('')), onBytes, 'the untick undone: every file as it was');
    // Off, and its Undo.
    const off = await box.turn('off');
    assert.equal(await exists(box.pi('skills/notes')), false);
    assert.deepEqual(Object.values((await box.library()).skill).map(item => [item.on, item.versions.length > 0, !!item.source]), [[false, true, true], [false, true, true], [false, true, true]], 'kept in Central Knot, linked, with its versions');
    await box.undo(off);
    assert.deepEqual(await files(box.pi('')), onBytes, 'Off undone: back byte for byte');
    // On's own Undo: the items it made go Off, linked; Pi is as before the click.
    await box.undo(on);
    assert.deepEqual(Object.keys(await files(box.pi(''))).filter(path => path.startsWith('skills/')), Object.keys(before).filter(path => path.startsWith('skills/')));
    assert.deepEqual(Object.values((await box.library()).skill).map(item => [item.on, !!item.source]), [[false, true], [false, true], [false, true]]);
  } finally { await box.cleanup(); }
});

test('Antigravity takes a plugin’s items as Pi does: its skills and the server that runs on its own, and not its agent, which Antigravity isn’t given yet', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'antigravity-cli'] });
  try {
    const on = await box.turn('on');
    assert.deepEqual(on.done.map(step => [step.tool, step.action, step.report.outcome]), [['claude-cli', 'install', 'installed'], ['antigravity-cli', 'install-items', 'installed']]);
    const config = (path: string) => join(box.home, '.gemini/config', path);
    assert.equal(await readFile(config('skills/notes/SKILL.md'), 'utf8'), skill('notes'), 'byte for byte from the plugin');
    assert.deepEqual(JSON.parse(await readFile(config('mcp_config.json'), 'utf8')).mcpServers, { relay: { command: 'npx', args: ['relay'] } });
    assert.deepEqual([await exists(config('agents')), await exists(config('skills/helper.md'))], [false, false]);
    // Counted over what it takes: its three skills and its server are all of kit's items there, and its box is ticked in full.
    const view = await box.view();
    assert.deepEqual([itemsOnWords(view, 'kit', 'antigravity-cli'), itemsAllIn(view, 'kit', 'antigravity-cli')], ['4 of its 4 items are on', true]);
  } finally { await box.cleanup(); }
});

test('A plugin whose one item is an agent offers Antigravity, which takes no agents, nothing, and says why', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'antigravity-cli'] });
  try {
    for (const path of ['skills', 'extra', '.mcp.json']) await rm(join(box.kit, path), { recursive: true, force: true });
    const nothing = 'kit has no skill or MCP server, which is all Antigravity takes of a plugin: what it brings (1 agent) stays with the tools that take plugins.';
    const done = await box.turn('on'), owed = (await box.view()).switches!.kit!.tools['antigravity-cli']!;
    assert.deepEqual([done.done.filter(step => step.tool === 'antigravity-cli').map(step => `${step.report.outcome}: ${step.report.message}`), owed.act ?? `off: ${owed.held}`],
      [[`held: ${nothing}`], `off: ${nothing}`]);
  } finally { await box.cleanup(); }
});

/** kit holding one skill, notes, and one agent, helper, in a home with Claude Code and Antigravity, which holds no agents. */
async function skillAndAgent() {
  const box = await kitHome({ tools: ['claude-cli', 'antigravity-cli'] });
  for (const path of ['skills/review', 'extra', '.mcp.json']) await rm(join(box.kit, path), { recursive: true, force: true });
  await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
  return box;
}

test('kit of one skill and one agent ticked for Antigravity: the result counts what Antigravity holds, as its box does', async () => {
  const box = await skillAndAgent();
  try {
    const ticked = await box.turn('let-in', 'antigravity-cli');
    assert.deepEqual([ticked.done.filter(step => step.tool === 'antigravity-cli').map(step => step.report.message), itemsOnWords(await box.view(), 'kit', 'antigravity-cli')],
      [['1 skill is on in Antigravity.'], 'Its item is on']);
  } finally { await box.cleanup(); }
});

test('His agent helper beside the plugin’s of other content: under Antigravity, which holds no agents, Use the plugin’s is neither offered nor taken', async () => {
  const box = await skillAndAgent();
  try {
    await put(join(box.home, '.claude/agents/helper.md'), '---\nname: helper\ndescription: His.\n---\nHis own.\n');
    await applyAgents(box.share, box.tools, [{ key: 'helper', on: true, except: [] }]);
    await box.turn('let-in', 'antigravity-cli');
    const his = (await box.library()).agent.helper!;
    assert.equal((await box.view()).items!.kit!.yours, undefined);
    const took = await box.markets.take(box.root, 'kit', { kind: 'agent', key: 'helper' }, 'antigravity-cli', box.home);
    assert.deepEqual([took.stopped, took.done, (await box.library()).agent.helper], ['Antigravity holds no agents, so the plugin’s helper can’t go there. Nothing was changed.', [], his]);
  } finally { await box.cleanup(); }
});

test('Arriving On writes over nothing: Pi’s own skill review keeps Pi out of the plugin’s item; the person’s library item notes of the same content is never linked, and the plugin’s Off leaves it On', async () => {
  const box = await kitHome();
  try {
    await put(box.pi('skills/review/SKILL.md'), skill('review', 'mine'));
    await put(box.pi('skills/notes/SKILL.md'), skill('notes'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await box.turn('on');
    assert.equal(await readFile(box.pi('skills/review/SKILL.md'), 'utf8'), skill('review', 'mine'), 'his own copy, byte for byte');
    const items = (await box.library()).skill;
    assert.deepEqual([items.review!.except, items.review!.on, items.notes!.source], [['pi-cli'], true, undefined]);
    assert.deepEqual((await box.lines())['skill:notes'], 'alike', 'Its items says the name is his, the same as the plugin’s');
    const answer = await box.update();
    assert.ok(!answer.reports.some(report => report.linked?.some(link => link.name === 'notes')), 'the independent copy stays out of linked changes');
    await box.turn('off');
    assert.deepEqual([(await box.library()).skill.notes!.on, await exists(box.pi('skills/notes/SKILL.md'))], [true, true], 'his own notes stays On, in Pi');
    // A tick on one tool's box changes its except alone, and still not where Pi has a copy of its own.
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await box.turn('let-in', 'pi-cli');
    assert.deepEqual([(await box.library()).skill.review!.except, await readFile(box.pi('skills/review/SKILL.md'), 'utf8')], [['pi-cli'], skill('review', 'mine')]);
  } finally { await box.cleanup(); }
});

test('An item turned off by itself comes back On with the plugin’s On: nothing stored says it was off before the plugin’s Off (the cost of that rule)', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [] }]);
    const { itemsOnWords } = await import('../src/pluginstatus.ts');
    assert.equal(itemsOnWords(await box.view(), 'kit', 'pi-cli'), '4 of its 5 items are on', 'the page counts the one off');
    await box.turn('off');
    await box.turn('on');
    assert.equal((await box.library()).skill.review!.on, true);
  } finally { await box.cleanup(); }
});

// ---------- Held in the tools with an installer ----------

test('In Claude Code a linked item is held: with the plugin installed, on or kept off there, it has it another way, and his own copy there stays as it is whichever way Claude Code’s record reads', async () => {
  const box = await kitHome();
  try {
    await put(join(box.home, '.claude/skills/notes/SKILL.md'), skill('notes', 'his own'));
    await box.turn('on');
    const own = () => readFile(join(box.home, '.claude/skills/notes/SKILL.md'), 'utf8');
    assert.equal(await own(), skill('notes', 'his own'));
    // Claude Code's record of its plugins can't be read for one look (it then reads as nothing installed), then reads again.
    const record = join(box.home, '.claude/plugins/installed_plugins.json'), text = await readFile(record, 'utf8');
    await put(record, '{ half written');
    await applySkills(box.share, box.tools, []);
    assert.equal(await own(), skill('notes', 'his own'), 'the record unreadable: nothing written over his file');
    await put(record, text);
    await applySkills(box.share, box.tools, []);
    assert.equal(await own(), skill('notes', 'his own'), 'readable again: nothing removed');
    // Kept out of Claude Code, the plugin kept there, off: still nothing written there, and its line says why.
    await rm(join(box.home, '.claude/skills'), { recursive: true });
    await box.turn('keep-out', 'claude-cli');
    await applySkills(box.share, box.tools, []);
    assert.equal(await exists(join(box.home, '.claude/skills/review')), false);
    const { skillsView } = await import('../src/skills.ts');
    const line = (await skillsView(box.share, box.tools)).items.find(item => item.key === 'review')!;
    assert.equal(line.anotherWay?.['claude-cli'], 'Claude Code has it with the plugin kit, turned off there, so no separate copy is placed there.');
  } finally { await box.cleanup(); }
});

// ---------- An update, and a change made here ----------

test('An update follows: a changed skill updates in Pi, a new one arrives On, one gone turns Off with History’s entry and its notice; turning it on keeps it as his own', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2'));
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    await rm(join(box.kit, 'skills/review'), { recursive: true });
    assert.deepEqual(await box.lines(), { 'skill:notes': 'update', 'skill:fresh': 'new', 'skill:review': 'going', 'skill:tools': 'linked', 'agent:helper': 'linked', 'mcp:relay': 'linked', 'mcp:local': 'not-brought' });
    const ran = await box.update();
    assert.deepEqual(ran.reports.map(report => [report.tool, report.outcome, report.changed]), [['pi-cli', 'updated', true]]);
    const change = ran.reports[0].linked?.find(item => item.kind === 'skill' && item.name === 'notes');
    assert.ok(change?.history && (await readHistory(box.share)).some(e => e.id === change.history && e.key === 'notes'));
    assert.ok(change.destinations.some(destination => destination.harness === 'pi-cli' && destination.outcome === 'written'));
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'v2'));
    assert.equal(await exists(box.pi('skills/fresh/SKILL.md')), true, 'new in the plugin: arrives with its On, in Pi where the plugin is');
    assert.equal(await exists(box.pi('skills/review')), false);
    const review = (await box.library()).skill.review!;
    assert.deepEqual([review.on, review.source], [false, undefined]);
    const dropped = (await readHistory(box.share)).find(event => event.key === 'review' && event.cause === 'source-dropped')!;
    assert.deepEqual([dropped.link, box.notices], ['plugin:kit@team', ['skill dropped review']], 'History’s entry, and the notice its page shows once');
    assert.equal((await box.lines())['skill:review'], 'removed');
    // Turning it on is the revert: his own from then on; the next read leaves it alone.
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [] }]);
    await box.update();
    assert.deepEqual([(await box.library()).skill.review!.on, (await box.library()).skill.review!.source], [true, undefined]);
  } finally { await box.cleanup(); }
});

test('An item changed here is let go at the look that sees it: his own from then on; the plugin’s update and Off leave it; deleted, the plugin’s comes back at the next read', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'edited in Pi'));
    const looked = await applySkills(box.share, box.tools, []);
    assert.deepEqual(looked.notices?.flatMap(notice => ('link' in notice && notice.kind === 'let-go' ? [notice.item] : [])), ['notes'], 'said once, after the fact');
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([notes.source, notes.on], [undefined, true]);
    assert.equal((await readHistory(box.share)).find(event => event.key === 'notes' && event.cause === 'own-now')?.link, 'plugin:kit@team');
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2'));
    await box.update();
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'edited in Pi'), 'the update changes nothing of his');
    assert.equal((await box.lines())['skill:notes'], 'not-brought');
    await box.turn('off');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'edited in Pi'), 'the plugin’s Off leaves his own in Pi');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    await box.turn('on');
    const back = (await box.library()).skill.notes!;
    assert.deepEqual([back.deleted, !!back.source, back.on], [undefined, true, true], 'a deleted name never blocks the plugin’s item');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'v2'));
  } finally { await box.cleanup(); }
});

test('A copy that can’t be read just now lets nothing go', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(box.pi('skills/notes/SKILL.md'), '---\nname: [notes\n---\n');
    await applySkills(box.share, box.tools, []);
    assert.equal((await box.library()).skill.notes!.source !== undefined, true);
  } finally { await box.cleanup(); }
});

// ---------- New items and where they go ----------

test('A new item the check brings is kept out of each tool the plugin isn’t in: Pi kept out, Pi’s items each kept out on their own rows; one item switched off by itself keeps it in; the background never turns an item On', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    await box.update();
    assert.deepEqual([(await box.library()).skill.fresh!.except, await exists(box.pi('skills/fresh'))], [['pi-cli'], false], 'kept out of Pi');
    await box.turn('let-in', 'pi-cli');
    // Every item kept out of Pi on its own row, the entry still wanting Pi: the plugin is not in Pi.
    const { applyAgents } = await import('../src/agents.ts'), { applyServers } = await import('../src/servers.ts');
    await applySkills(box.share, box.tools, ['notes', 'review', 'tools', 'fresh'].map(key => ({ key, on: true, except: ['pi-cli'] })));
    await applyAgents(box.share, box.tools, [{ key: 'helper', on: true, except: ['pi-cli'] }]);
    await applyServers(box.share, box.tools, [{ key: 'relay', on: true, except: ['pi-cli'] }]);
    await put(join(box.kit, 'skills/third/SKILL.md'), skill('third'));
    await box.update();
    assert.deepEqual([(await box.library()).skill.third!.except, await exists(box.pi('skills/third'))], [['pi-cli'], false], 'out of Pi by each item’s own except: a new one stays out too');
    await applySkills(box.share, box.tools, ['notes', 'tools', 'fresh', 'third'].map(key => ({ key, on: true, except: [] })));
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [] }]);
    await put(join(box.kit, 'skills/second/SKILL.md'), skill('second'));
    await box.update();
    assert.deepEqual([(await box.library()).skill.second!.except, (await box.library()).skill.review!.on], [[], false], 'one item off by itself: the plugin is still in Pi, and that item stays off');
  } finally { await box.cleanup(); }
});

test('A home whose plugin has no parts, with Pi managed: the first view and two checks make no item and change no tool file', async () => {
  const box = await kitHome();
  try {
    await box.markets.install(box.root, 'team', 'kit', ['claude-cli'], box.home);
    await rm(join(box.home, '.central-knot/plugins.json'), { force: true });
    const before = await files(box.home);
    await box.view();
    for (let check = 0; check < 2; check++) {
      const due = await box.markets.pendingUpdates(box.home);
      assert.deepEqual(due.ops, []);
    }
    const after = await files(box.home);
    assert.deepEqual(Object.keys(after).filter(path => !path.startsWith('.central-knot/')), Object.keys(before).filter(path => !path.startsWith('.central-knot/')));
    assert.deepEqual(Object.values((await box.library()).skill), []);
  } finally { await box.cleanup(); }
});

test('An edit no pass has seen yet, then the plugin’s Off: the Off’s own pass lets it go first, and the Off’s click on it is not taken', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'edited just now'));
    await box.turn('off');
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([notes.on, notes.source, await readFile(box.pi('skills/notes/SKILL.md'), 'utf8')], [true, undefined, skill('notes', 'edited just now')]);
    assert.equal((await box.library()).skill.review!.on, false, 'the plugin’s other items are Off');
  } finally { await box.cleanup(); }
});

test('A Git source and a plugin with one name: neither takes the other’s item, and the source’s line names the plugin', async () => {
  const box = await kitHome(), hosts = await standInHosts();
  try {
    await box.turn('on');
    const repo = await repository(hosts, 'https://github.com/team/notes');
    await repo.commit({ 'SKILL.md': skill('notes') });
    const look = await previewSource(box.share, box.tools, 'https://github.com/team/notes');
    if (!('token' in look)) return assert.fail(look.refused);
    assert.deepEqual(look.names.map(name => [name.key, name.state, name.why]), [['notes', 'another', 'plugin:kit@team']], 'the same content, and still not linked: it is the plugin’s');
    await addSource(box.share, box.tools, look.token);
    const pluginId = JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')).plugins[0].id;
    assert.equal((await box.library()).skill.notes!.source, pluginId, 'still the plugin’s after Add');
  } finally { await box.cleanup(); await hosts.cleanup(); }
});

test('Push leaves out an item linked to a plugin: each machine gets it from the plugin there; the person’s own goes', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(box.pi('skills/mine/SKILL.md'), skill('mine'));
    await applySkills(box.share, box.tools, [{ key: 'mine', on: true, except: [] }]);
    const remote = join(box.base, 'config.git');
    execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
    await connectRepo(box.share, remote, '');
    await pushRepo(box.share);
    const clone = join(box.base, 'clone');
    execFileSync('git', ['clone', '--quiet', remote, clone]);
    assert.deepEqual([await readdir(join(clone, 'skills')), await exists(join(clone, 'agents/helper.md')), await exists(join(clone, 'mcp/relay.json'))], [['mine'], false, false]);
  } finally { await box.cleanup(); }
});

test('A tool new here is owed the plugin’s items by the automatic updates: they are made there, On; what the library has already reaches it by the library’s own rule', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await kitHome({ tools });
  try {
    await box.turn('on');
    assert.deepEqual(Object.keys((await box.library()).skill), [], 'no tool takes its items yet: none is made');
    tools.push('pi-cli');
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual(due.ops.map(op => [op.tool, op.action, op.newHere]), [['pi-cli', 'install-items', true]]);
    const ran = await box.markets.items(box.root, 'team', 'kit', ['pi-cli'], box.home, true);
    assert.deepEqual(ran.reports.map(report => [report.tool, report.outcome]), [['pi-cli', 'installed']]);
    assert.deepEqual([await exists(box.pi('skills/notes/SKILL.md')), (await box.library()).skill.notes!.except], [true, []]);
  } finally { await box.cleanup(); }
});

test('A plugin’s agent and server are held in Claude Code too: no agent file of Central Knot’s there, and no entry of its in Claude Code’s MCP file', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    const { applyAgents } = await import('../src/agents.ts'), { applyServers } = await import('../src/servers.ts');
    await applyAgents(box.share, box.tools, []);
    const servers = await applyServers(box.share, box.tools, []);
    assert.deepEqual([await exists(join(box.home, '.claude/agents/helper.md')), servers.results.filter(result => result.harness === 'claude-cli').map(result => result.item)], [false, []]);
    assert.equal((await readFile(join(box.home, '.claude.json'), 'utf8').catch(() => '')).includes('relay'), false);
    assert.equal(await exists(box.pi('skills/helper.md')), true, 'Pi has the agent, as a skill');
  } finally { await box.cleanup(); }
});

// ---------- Found by the break-it pass and the code read ----------

test('A plugin’s item he deleted stays deleted through the automatic check, and its page says he deleted it; a click that brings the plugin in brings it back', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [], deleted: true }]);
    const due = await box.markets.pendingUpdates(box.home);
    assert.deepEqual(due.ops.filter(op => op.action === 'update-items'), [], 'nothing for the check to read');
    await box.update();
    assert.deepEqual([(await box.library()).skill.review!.deleted !== undefined, await exists(box.pi('skills/review'))], [true, false], 'a read that is no click leaves it deleted');
    assert.equal((await box.lines())['skill:review'], 'deleted');
    await box.turn('off');
    await box.turn('on');
    assert.deepEqual([(await box.library()).skill.review!.deleted, await exists(box.pi('skills/review/SKILL.md'))], [undefined, true], 'the plugin’s On brings it back');
  } finally { await box.cleanup(); }
});

test('On, its Undo, then On again: every item is On in Pi again', async () => {
  const box = await kitHome();
  try {
    const on = await box.turn('on');
    await box.undo(on);
    assert.equal(await exists(box.pi('skills/notes')), false);
    const again = await box.turn('on');
    assert.deepEqual([again.done.find(step => step.tool === 'pi-cli')?.report.outcome, await exists(box.pi('skills/notes/SKILL.md')), Object.values((await box.library()).skill).every(item => item.on)], ['installed', true, true]);
  } finally { await box.cleanup(); }
});

/** The profiles in use as the status bar names them, from the home as the page reads it (profileplan.ts pluginLive, inUse). */
async function profilesInUse(box: Awaited<ReturnType<typeof kitHome>>) {
  const home = { pluginItems: await readPluginItems({ home: box.home, dataDir: box.host.dataDir, binaries: {} }, box.tools), profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView;
  const plugins = pluginLive(home);
  return { names: inUse((await readProfiles(box.home)).profiles, homeItems(home, plugins), plugins).map(profile => profile.name), notesIn: plugins.find(item => item.name === 'notes')?.copies.filter(copy => copy.tool !== 'claude-cli').map(copy => copy.tool) ?? [] };
}

test('A tool’s box ticked makes the plugin’s items, and its Undo leaves no copy of them anywhere: a profile ticking them is in use again, and the Undo names that tool alone, after a colon', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await kitHome({ tools });
  try {
    await box.turn('on');
    tools.push('pi-cli', 'opencode-cli');
    // Everyday ticks every item of kit that a tool with no installer takes.
    await saveProfile(box.share, { name: 'Everyday', items: [...['notes', 'review', 'tools'].map(name => `plugin:skill:kit@team/${name}`), 'plugin:agent:kit@team/helper', 'plugin:mcp:kit@team/relay'] });
    assert.deepEqual(await profilesInUse(box), { names: ['Everyday'], notesIn: [] }, 'before the click: nothing of it in Pi or OpenCode');
    const click = await box.turn('let-in', 'pi-cli');
    assert.deepEqual([await exists(box.pi('skills/notes/SKILL.md')), (await profilesInUse(box)).names], [true, ['Everyday']]);
    const undone = await box.markets.undoTurn(box.root, 'kit', click.before!, click.back!, box.home);
    assert.deepEqual([await exists(box.pi('skills/notes')), await profilesInUse(box)], [false, { names: ['Everyday'], notesIn: [] }], 'as before the click');
    assert.deepEqual([...new Set(undone.done.map(step => step.tool))], ['pi-cli'], 'only the tool the click put them in');
    assert.deepEqual(Object.keys((await box.library()).skill), [], 'transient rows cleaned up on Put all Undo');
    assert.deepEqual(resultParts(resultLines(undone.done, true), true), ['Undone: ', { plugin: 'kit', source: box.root }, '’s items are out of Pi again', '.']);
  } finally { await box.cleanup(); }
});

test('After a box’s Undo took back the items its click made, Pi’s box ticked again puts them in Pi alone, and the plugin’s Off then On places them where its On places a name it makes', async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await kitHome({ tools });
  try {
    await box.turn('on');
    tools.push('pi-cli', 'opencode-cli');
    const opencode = (path: string) => join(box.home, '.config/opencode', path);
    await box.undo(await box.turn('let-in', 'pi-cli'));
    assert.deepEqual(Object.keys((await box.library()).skill), [], 'first tick Undo cleans up transient rows');
    const again = await box.turn('let-in', 'pi-cli');
    assert.deepEqual([await exists(box.pi('skills/notes/SKILL.md')), await exists(opencode('skills/notes')), (await box.library()).skill.notes!.except], [true, false, ['opencode-cli']], 'the tick: Pi alone');
    await box.undo(again);
    await box.turn('off');
    await box.turn('on');
    assert.deepEqual([await exists(box.pi('skills/notes/SKILL.md')), await exists(opencode('skills/notes/SKILL.md')), (await box.library()).skill.notes!.except, (await box.library()).skill.notes!.on],
      [true, true, [], true], 'the plugin’s On: in Pi and OpenCode, as if no click had made them');
  } finally { await box.cleanup(); }
});

test('An item that was the plugin’s before a box’s click keeps its own exclusions through the click’s Undo and the plugin’s Off and On', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await box.turn('on');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: ['opencode-cli'] }]);
    await box.turn('keep-out', 'pi-cli');
    await box.undo(await box.turn('let-in', 'pi-cli'));
    assert.deepEqual((await box.library()).skill.notes!.except, ['opencode-cli', 'pi-cli'], 'its Undo: as before the click');
    await box.turn('off');
    await box.turn('on');
    assert.deepEqual([(await box.library()).skill.notes!.except, await exists(join(box.home, '.config/opencode/skills/notes'))], [['opencode-cli', 'pi-cli'], false]);
  } finally { await box.cleanup(); }
});

test('A box’s Undo that stops while its items are put back says so and leaves them for Undo the rest, which puts them back', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    const click = await box.turn('let-in', 'pi-cli');
    const record = join(box.home, '.central-knot/agents.json'), kept = await readFile(record, 'utf8');
    await writeFile(record, '{');
    const stopped = await box.markets.undoTurn(box.root, 'kit', click.before!, click.back!, box.home);
    assert.deepEqual([typeof stopped.stopped, notUndone(click.back!, stopped.done).map(op => op.action)], ['string', ['items-back']]);
    await writeFile(record, kept);
    const rest = await box.markets.undoTurn(box.root, 'kit', click.before!, notUndone(click.back!, stopped.done), box.home);
    assert.deepEqual([rest.stopped, notUndone(click.back!, rest.done), await exists(box.pi('skills/notes')), await exists(box.pi('skills/helper.md'))], [undefined, [], false, false]);
  } finally { await box.cleanup(); }
});

test('A first Pi tick’s Undo that stops while its items are put back keeps the plugin’s entry, so Undo the rest finds it and takes Pi’s file and the entry out', async () => {
  const box = await kitHome();
  try {
    const click = await box.turn('let-in', 'pi-cli');
    assert.equal(click.before, null, 'no entry before the click');
    const record = join(box.home, '.central-knot/agents.json'), kept = await readFile(record, 'utf8'), entries = async () => (await box.markets.view()).marketplaces.find(entry => entry.source === box.root)!.switches?.kit?.entry;
    await writeFile(record, '{');
    const stopped = await box.markets.undoTurn(box.root, 'kit', click.before!, click.back!, box.home);
    assert.deepEqual([typeof stopped.stopped, !!(await entries())], ['string', true], 'stopped, the entry kept for the retry');
    await writeFile(record, kept);
    const rest = await box.markets.undoTurn(box.root, 'kit', click.before!, notUndone(click.back!, stopped.done), box.home);
    assert.deepEqual([rest.stopped, notUndone(click.back!, rest.done), await exists(box.pi('skills/notes')), await entries()], [undefined, [], false, undefined]);
  } finally { await box.cleanup(); }
});

test('A box’s Undo whose removal fails in a tool says so for that tool and leaves its step for Undo the rest, which takes the copy out', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await box.turn('on');
    await box.turn('keep-out', 'opencode-cli');
    const click = await box.turn('let-in', 'opencode-cli'), skills = join(box.home, '.config/opencode/skills');
    assert.equal(await exists(join(skills, 'notes/SKILL.md')), true);
    const undone = await withLock(skills, 'dir-readonly', () => box.markets.undoTurn(box.root, 'kit', click.before!, click.back!, box.home));
    assert.deepEqual([undone.done.find(step => step.tool === 'opencode-cli')?.report.outcome, notUndone(click.back!, undone.done).map(op => op.action), await exists(join(skills, 'notes'))],
      ['failed', ['items-back'], true]);
    const rest = await box.markets.undoTurn(box.root, 'kit', click.before!, notUndone(click.back!, undone.done), box.home);
    assert.deepEqual([notUndone(click.back!, rest.done), await exists(join(skills, 'notes'))], [[], false]);
  } finally { await box.cleanup(); }
});

test('An item of the plugin’s he turned on by hand after Put only’s Undo, linked again by a fresh tick: that tick’s Undo leaves it on where it was', async () => {
  const box = await kitHome();
  try {
    const put1 = await box.only('notes');
    // User turns notes Off by hand before Undo, so Undo preserves it Off instead of deleting it.
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: ['opencode-cli', 'antigravity-cli'] }]);
    await box.undo(put1);
    const notes = (await box.library()).skill.notes!;
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: notes.except }]);
    const own = (await box.library()).skill.notes!;
    assert.deepEqual([own.on, await exists(box.pi('skills/notes/SKILL.md'))], [true, true], 'on in Pi by its own switch');
    const tick = await box.turn('let-in', 'pi-cli');
    assert.equal((await box.library()).skill.notes!.source !== undefined, true, 'linked again by the tick');
    await box.undo(tick);
    const after = (await box.library()).skill.notes!;
    assert.deepEqual([after.on, after.except, after.unplaced, await exists(box.pi('skills/notes/SKILL.md'))], [true, own.except, undefined, true]);
  } finally { await box.cleanup(); }
});

test('An item placed in no tool by a box’s Undo is kept out, at the plugin’s next On, of a tool whose copy can’t be seen for sure, as a name it makes would be, and stays out once it can be seen', { skip: lockSkip }, async () => {
  const tools: HarnessId[] = ['claude-cli'];
  const box = await kitHome({ tools });
  try {
    await box.turn('on');
    tools.push('pi-cli', 'opencode-cli');
    const skills = join(box.home, '.config/opencode/skills');
    await mkdir(skills, { recursive: true });
    await box.undo(await box.turn('let-in', 'pi-cli'));
    await box.turn('off');
    await withLock(skills, 'dir-unreadable', () => box.turn('on'));
    assert.deepEqual([(await box.library()).skill.notes!.except.includes('opencode-cli'), await exists(box.pi('skills/notes/SKILL.md'))], [true, true]);
    await applySkills(box.share, box.tools, []);
    assert.deepEqual([(await box.library()).skill.notes!.except.includes('opencode-cli'), await exists(join(skills, 'notes'))], [true, false]);
  } finally { await box.cleanup(); }
});

test('Kept out by Pi’s own settings counts only among the items on there: a skill Pi switches off whose copy can’t be seen for sure (the shared skills folder unreadable) is no item kept out, and the agent and server on in Pi are counted and named on', { skip: lockSkip }, async () => {
  const box = await kitHome();
  try {
    await box.turn('let-in', 'pi-cli');
    await put(box.pi('settings.json'), JSON.stringify({ skills: ['-skills/notes/SKILL.md'] }));
    const shared = join(box.home, '.agents/skills');
    await mkdir(shared, { recursive: true });
    const items = await withLock(shared, 'dir-unreadable', async () => (await box.view()).items!.kit!);
    const loaded = (items.onNames['pi-cli'] ?? []).filter(each => !each.keptOut).map(each => each.name);
    assert.deepEqual([items.keptOut?.['pi-cli'], (items.on['pi-cli'] ?? 0) - (items.keptOut?.['pi-cli'] ?? 0), loaded], [undefined, 2, ['helper', 'relay']],
      'the count less those kept out is the names on: the agent and the server Pi loads');
  } finally { await box.cleanup(); }
});

test('An Undo’s items step from the page names its tools as its turn did: each tool once, its own tool among them (one that takes plugins where the plugin’s Off reached an item placed alone there); anything else is malformed and nothing runs', async () => {
  const box = await kitHome();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { home: () => ({ home: box.home, actual: true }), read: async () => ({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }), dataDir: join(box.base, 'ipc-data'), pickFolder: async () => undefined, openExternal: async () => {} });
    const step = (tools: unknown) => ({ source: box.root, marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], ...(tools === undefined ? {} : { tools }) });
    const undo = (tools: unknown) => handlers.get('plugins:undo-turn')!(box.root, 'kit', null, [step(tools)], box.home) as Promise<{ stopped?: string }>;
    for (const tools of [undefined, ['pi-cli'], ['pi-cli', 'opencode-cli'], ['pi-cli', 'copilot-cli']]) assert.equal((await undo(tools)).stopped, 'Preview only here.', JSON.stringify(tools));
    for (const tools of [[], ['pi-cli', 'pi-cli'], ['opencode-cli'], ['pi-cli', 'nowhere-cli'], 'pi-cli']) {
      assert.equal((await undo(tools)).stopped, 'That request was malformed, so nothing ran.', JSON.stringify(tools));
    }
  } finally { await box.cleanup(); }
});

test('A first Pi tick’s Undo whose removal fails in Pi keeps the plugin’s entry, so Undo the rest, once Pi’s folder can be written, takes Pi’s file and the entry out', { skip: lockSkip }, async () => {
  const box = await kitHome();
  try {
    const click = await box.turn('let-in', 'pi-cli'), entryNow = async () => (await box.markets.view()).marketplaces.find(entry => entry.source === box.root)!.switches?.kit?.entry;
    assert.equal(click.before, null, 'no entry before the click');
    const undone = await withLock(box.pi('skills'), 'dir-readonly', () => box.markets.undoTurn(box.root, 'kit', click.before!, click.back!, box.home));
    assert.deepEqual([undone.done.find(step => step.tool === 'pi-cli')?.report.outcome, !!(await entryNow()), await exists(box.pi('skills/notes/SKILL.md'))], ['failed', true, true]);
    const rest = await box.markets.undoTurn(box.root, 'kit', click.before!, notUndone(click.back!, undone.done), box.home);
    assert.deepEqual([notUndone(click.back!, rest.done), await exists(box.pi('skills/notes')), await entryNow()], [[], false, undefined]);
  } finally { await box.cleanup(); }
});

test('A plugin’s On into Pi and OpenCode, undone while OpenCode’s folder can’t be written: Pi’s items go, OpenCode’s step stays for Undo the rest alone, which takes them out there', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    const on = await box.turn('on'), opencode = join(box.home, '.config/opencode/skills');
    assert.equal(on.before, null, 'no entry before the click');
    const undone = await withLock(opencode, 'dir-readonly', () => box.markets.undoTurn(box.root, 'kit', on.before!, on.back!, box.home));
    const left = notUndone(on.back!, undone.done).filter(op => op.action === 'items-back');
    assert.deepEqual([undone.done.filter(step => step.action === 'items-back').map(step => [step.tool, step.report.outcome]), left.map(op => [op.tool, op.tools]), await exists(box.pi('skills/notes')), await exists(join(opencode, 'notes'))],
      [[['pi-cli', 'uninstalled'], ['opencode-cli', 'failed']], [['opencode-cli', ['opencode-cli']]], false, true]);
    const rest = await box.markets.undoTurn(box.root, 'kit', on.before!, notUndone(on.back!, undone.done), box.home);
    assert.deepEqual([notUndone(notUndone(on.back!, undone.done), rest.done), await exists(join(opencode, 'notes')), await exists(box.pi('skills/notes'))], [[], false, false]);
  } finally { await box.cleanup(); }
});

test('An Undo’s items step whose tools have a hole is malformed, and nothing runs', async () => {
  const box = await kitHome();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { home: () => ({ home: box.home, actual: true }), read: async () => ({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }), dataDir: join(box.base, 'ipc-data'), pickFolder: async () => undefined, openExternal: async () => {} });
    // eslint-disable-next-line no-sparse-arrays
    const sparse = ['pi-cli', , 'opencode-cli'], step = { source: box.root, marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], tools: sparse };
    assert.equal(1 in sparse, false, 'a hole, as a structured clone keeps it');
    assert.equal(((await handlers.get('plugins:undo-turn')!(box.root, 'kit', null, [step], box.home)) as { stopped?: string }).stopped, 'That request was malformed, so nothing ran.');
  } finally { await box.cleanup(); }
});

test('Every item switched off on its own row: ticking Pi’s box turns them on there', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    const { applyAgents } = await import('../src/agents.ts'), { applyServers } = await import('../src/servers.ts');
    await applySkills(box.share, box.tools, ['notes', 'review', 'tools'].map(key => ({ key, on: false, except: [] })));
    await applyAgents(box.share, box.tools, [{ key: 'helper', on: false, except: [] }]);
    await applyServers(box.share, box.tools, [{ key: 'relay', on: false, except: [] }]);
    assert.equal((await box.view()).switches?.kit?.tools['pi-cli']?.act, 'install-items', 'its box is empty, though the plugin is on');
    const tick = await box.turn('let-in', 'pi-cli');
    assert.deepEqual([tick.done.map(step => step.report.outcome), await exists(box.pi('skills/notes/SKILL.md'))], [['installed'], true]);
  } finally { await box.cleanup(); }
});

test('An edit in Pi lets notes go, kept where it is: nothing of it reaches Claude Code by itself, and its row lets it in there', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'edited in Pi'));
    for (let look = 0; look < 3; look++) await applySkills(box.share, box.tools, []);
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([notes.source, notes.except, await exists(join(box.home, '.claude/skills/notes'))], [undefined, ['claude-cli'], false]);
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    assert.equal(await readFile(join(box.home, '.claude/skills/notes/SKILL.md'), 'utf8'), skill('notes', 'edited in Pi'));
  } finally { await box.cleanup(); }
});

// ---------- Found by the confirming read ----------

// What a box does today, recorded: a tick lets every item into its tool again, as nothing stored says which were switched off one by one.
test('Two items kept out of Pi one by one, as a plugin page’s item switch does: Update keeps them out; Pi’s box unticked and ticked again lets Pi into every item, so they come back on there, with Claude Code holding the plugin and without', async () => {
  for (const tools of [['claude-cli', 'pi-cli'], ['pi-cli']] as HarnessId[][]) {
    const box = await kitHome({ tools });
    try {
      await box.turn(tools.length > 1 ? 'on' : 'let-in', tools.length > 1 ? undefined : 'pi-cli');
      await applySkills(box.share, box.tools, ['notes', 'review'].map(key => ({ key, on: true, except: ['pi-cli' as HarnessId] })));
      const kept = async () => Object.values((await box.library()).skill).filter(item => item.except.includes('pi-cli')).map(item => item.key);
      assert.deepEqual([await kept(), itemsOnWords(await box.view(), 'kit', 'pi-cli'), itemsAllIn(await box.view(), 'kit', 'pi-cli')], [['notes', 'review'], '3 of its 5 items are on', false], tools.join());
      await box.update();
      assert.deepEqual([await kept(), await exists(box.pi('skills/notes'))], [['notes', 'review'], false], `Update leaves them out: ${tools.join()}`);
      await box.turn('keep-out', 'pi-cli');
      await box.turn('let-in', 'pi-cli');
      assert.deepEqual([await kept(), await exists(box.pi('skills/notes/SKILL.md')), itemsOnWords(await box.view(), 'kit', 'pi-cli')], [[], true, '5 of its 5 items are on'], `the tick lets Pi into each: ${tools.join()}`);
    } finally { await box.cleanup(); }
  }
});

test('Ticking Pi’s box turns its items On there as the plugin’s On does, so a name he deleted comes back; the automatic check never brings it back', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [], deleted: true }]);
    await box.update();
    assert.deepEqual([(await box.library()).skill.review!.deleted !== undefined, await exists(box.pi('skills/review'))], [true, false], 'the check leaves it deleted');
    await box.turn('let-in', 'pi-cli');
    assert.deepEqual([(await box.library()).skill.review!.deleted, await exists(box.pi('skills/review'))], [undefined, true]);
  } finally { await box.cleanup(); }
});

test('Every item of a plugin let go: its page still lists them, Pi says why none goes in, and its box is off, saying so; the check finds nothing', async () => {
  const box = await kitHome();
  try {
    // kit holding one skill, notes, alone.
    for (const path of ['skills/review', 'extra', 'agents', '.mcp.json']) await rm(join(box.kit, path), { recursive: true, force: true });
    await box.turn('on');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'edited in Pi'));
    await applySkills(box.share, box.tools, []);
    assert.deepEqual(await box.lines(), { 'skill:notes': 'not-brought' });
    const pi = (await box.view()).switches!.kit!.tools['pi-cli']!;
    assert.deepEqual([pi.act, pi.held], [undefined, KEEPS_NOTES], 'his own now: kept, said as a state, with Use the plugin’s beside it on the page');
    assert.deepEqual((await box.view()).items!.kit!.yours, { 'pi-cli': [{ kind: 'skill', key: 'notes', name: 'notes', hasCopy: true }] });
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops, []);
  } finally { await box.cleanup(); }
});

test('An item that is Off when it is let go keeps its except as it was: turned On, it goes where it is wanted', async () => {
  const box = await kitHome({ tools: ['pi-cli'] });
  try {
    // His own notes first, then the plugin's taken over it by Use the plugin's: his stays a version, the plugin never gave it.
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'his'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    const his = (await box.library()).skill.notes!.hash;
    await box.turn('on');
    await box.markets.take(box.root, 'kit', { kind: 'skill', key: 'notes' }, 'pi-cli', box.home);
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2'));
    await box.update();
    const except = (await box.library()).skill.notes!.except;
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except }]);
    // His version made current, Off: a change here (a version the plugin gave earlier would not be: library.ts TAKEN BACK).
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except, version: his }]);
    await applySkills(box.share, box.tools, []);
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([notes.source, notes.except], [undefined, except]);
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'his'));
  } finally { await box.cleanup(); }
});

// ---------- Why none of its items is on in a tool (pluginstatus.ts notInWhy), as the run's report and the page say it ----------

/** kit holding one skill, notes, alone; `piSays`: what Pi's report says after `click`, and what its line on the plugin's page says. */
async function notesOnly() {
  const box = await kitHome();
  for (const path of ['skills/review', 'extra', 'agents', '.mcp.json']) await rm(join(box.kit, path), { recursive: true, force: true });
  const piSays = async (done: Awaited<ReturnType<typeof box.turn>>) => {
    const owed = (await box.view()).switches!.kit!.tools['pi-cli']!;
    return { report: done.done.filter(step => step.tool === 'pi-cli').map(step => `${step.report.outcome}: ${step.report.message}`), box: owed.act ? 'empty, a tick acts' : `off: ${owed.held}` };
  };
  return { ...box, piSays };
}
const OWN = 'Pi has its own notes.';
const KEPT = 'notes is kept out of Pi: tick to let it in, unless Pi has its own by that name.';
/** His own notes in the Library, the plugin's of other content: kept, said as a state (pluginstatus.ts notInWhy `yours`, yourSaid). */
const KEEPS_NOTES = 'notes: you keep your own skill by that name, not the plugin’s.';

test('Pi has a skill of its own named as the plugin’s: never written over; the report and its box, off, name it and the way', async () => {
  const box = await notesOnly();
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    assert.deepEqual(await box.piSays(await box.turn('on')), { report: [`held: ${OWN}`], box: `off: ${OWN}` });
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'mine'));
  } finally { await box.cleanup(); }
});

test('Pi’s own copy gone since, the plugin Off and On again: kept out of Pi, said so, and a tick on Pi’s box lets it in', async () => {
  const box = await notesOnly();
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    await box.turn('on');
    await rm(box.pi('skills/notes'), { recursive: true });
    await box.turn('off');
    assert.deepEqual(await box.piSays(await box.turn('on')), { report: [`held: ${KEPT}`], box: 'empty, a tick acts' });
    assert.deepEqual((await box.view()).items!.kit!.notIn!['pi-cli']!.reasons, [KEPT], 'the page says it under Pi’s box');
    assert.deepEqual((await box.piSays(await box.turn('let-in', 'pi-cli'))).report, ['installed: 1 skill is on in Pi.']);
  } finally { await box.cleanup(); }
});

test('A skill made now beside Pi’s own of that name is said as Pi’s own; the plugin’s server of the same name, kept out of Pi since, is said as kept out', async () => {
  const box = await notesOnly();
  try {
    // First kit's server notes alone, while Pi has its own: made, kept out of Pi. Pi's own then goes, and the plugin is turned Off.
    await rm(join(box.kit, 'skills'), { recursive: true });
    await put(join(box.kit, '.mcp.json'), JSON.stringify({ mcpServers: { notes: { command: 'npx', args: ['notes'] } } }));
    await put(box.pi('mcp.json'), JSON.stringify({ mcpServers: { notes: { command: 'mine' } } }));
    await box.turn('on');
    await put(box.pi('mcp.json'), JSON.stringify({ mcpServers: {} }));
    await box.turn('off');
    // Then kit brings a skill notes too, and Pi has a skill of its own by that name: the On makes the skill now, the server it made before.
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes'));
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    assert.deepEqual((await box.piSays(await box.turn('on'))).report, [`held: ${OWN} notes is kept out of Pi: tick to let it in, unless Pi has its own by that name.`]);
  } finally { await box.cleanup(); }
});

test('His own skill of that name already in Central Knot: the plugin’s isn’t brought in; Its items lists it, and the report and its box, off, say he keeps his', async () => {
  const box = await notesOnly();
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    assert.deepEqual(await box.piSays(await box.turn('on')), { report: [`held: ${KEEPS_NOTES}`], box: `off: ${KEEPS_NOTES}` });
    assert.deepEqual(await box.lines(), { 'skill:notes': 'not-brought' });
  } finally { await box.cleanup(); }
});

test('Pi has a found copy of one of the plugin’s skills (not in Central Knot) while another item goes on: Pi’s copy stays untouched, clashes carries own, and no-item-on keeps notIn', async () => {
  const box = await kitHome();
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine in pi'));
    await box.turn('on');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'mine in pi'));
    assert.equal(await exists(box.pi('skills/review/SKILL.md')), true);
    const items = (await box.view()).items!.kit!;
    assert.deepEqual([items.on['pi-cli'], items.notIn?.['pi-cli'], items.clashes, items.yours?.['pi-cli']],
      [4, undefined, [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }], undefined]);
    // Also when copies differ across tools ("Copies differ" before the click): still held out cleanly with clash own.
    await put(join(box.home, '.claude/skills/notes/SKILL.md'), skill('notes', 'mine in claude'));
    assert.deepEqual((await box.view()).items!.kit!.clashes, [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }]);
    // With his own Library item (On, and Off): stays in yours, never duplicated in clashes.
    await put(box.pi('skills/review/SKILL.md'), skill('review', 'mine edited'));
    await applySkills(box.share, box.tools, []);
    const afterLibOn = (await box.view()).items!.kit!;
    assert.deepEqual([afterLibOn.clashes, afterLibOn.yours?.['pi-cli']], [[{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }], [{ kind: 'skill', key: 'review', name: 'review', hasCopy: true }]]);
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [] }]);
    const afterLibOff = (await box.view()).items!.kit!;
    assert.deepEqual([afterLibOff.clashes, afterLibOff.yours?.['pi-cli']], [[{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }], [{ kind: 'skill', key: 'review', name: 'review' }]]);
  } finally { await box.cleanup(); }
  // With no item on in Pi: notIn carries OUT.own with empty nonClash, and clashes carries own.
  const solo = await notesOnly();
  try {
    await put(solo.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    await solo.turn('on');
    const items = (await solo.view()).items!.kit!;
    assert.deepEqual([items.notIn?.['pi-cli']?.reasons, items.notIn?.['pi-cli']?.nonClash, items.clashes], [[OWN], [], [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }]]);
  } finally { await solo.cleanup(); }
});

test('itemsView carries hasCopy on each YourName from the same disk read: set for an applied copy, a copy switched off by the tool, or a fresh local copy on disk while Off; omitted when absent on disk', async () => {
  const box = await kitHome({ tools: ['pi-cli'] });
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await box.turn('let-in', 'pi-cli');
    assert.deepEqual((await box.view()).items!.kit!.yours!['pi-cli'], [{ kind: 'skill', key: 'notes', name: 'notes', hasCopy: true }]);
    await put(box.pi('settings.json'), `${JSON.stringify({ skills: ['!*'] }, null, 2)}\n`);
    assert.deepEqual((await box.view()).items!.kit!.yours!['pi-cli'], [{ kind: 'skill', key: 'notes', name: 'notes', hasCopy: true }]);
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [] }]);
    assert.deepEqual((await box.view()).items!.kit!.yours!['pi-cli'], [{ kind: 'skill', key: 'notes', name: 'notes' }]);
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'mine again'));
    assert.deepEqual((await box.view()).items!.kit!.yours!['pi-cli'], [{ kind: 'skill', key: 'notes', name: 'notes', hasCopy: true }]);
  } finally { await box.cleanup(); }
});

test('Pi reads his own found copy only from the shared skills folder: clashes and notIn/report carry shared, and Take over clears it', async () => {
  const SHARED = 'notes: Pi reads yours from the shared skills folder, which Central Knot never writes. Take it over on its Library row to use the plugin’s.';
  const box = await kitHome();
  try {
    await put(join(box.home, '.agents/skills/notes/SKILL.md'), skill('notes', 'mine in shared'));
    await box.turn('on');
    assert.equal(await exists(box.pi('skills/notes')), false);
    assert.equal(await readFile(join(box.home, '.agents/skills/notes/SKILL.md'), 'utf8'), skill('notes', 'mine in shared'));
    const items = (await box.view()).items!.kit!;
    assert.deepEqual([items.on['pi-cli'], items.notIn?.['pi-cli'], items.clashes], [4, undefined, [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'shared' }]]);
    // Take over puts the plugin's copy in Pi and clears the shared clash.
    await takeOver(box.share, box.tools, 'notes', 'pi-cli');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'notes'));
    assert.equal((await box.view()).items!.kit!.clashes, undefined);
  } finally { await box.cleanup(); }
  // Alone (0 on in Pi): notIn and the run's report both give OUT.shared, and clashes carries shared.
  const solo = await notesOnly();
  try {
    await put(join(solo.home, '.agents/skills/notes/SKILL.md'), skill('notes', 'mine in shared'));
    assert.deepEqual(await solo.piSays(await solo.turn('on')), { report: [`held: ${SHARED}`], box: `off: ${SHARED}` });
    const items = (await solo.view()).items!.kit!;
    assert.deepEqual([items.notIn?.['pi-cli']?.reasons, items.clashes], [[SHARED], [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'shared' }]]);
  } finally { await solo.cleanup(); }
});

test('itemsView clashes carries structured own and shared clashes for none placed and some placed, keeping actual keys and display names while preserving notIn.nonClash', async () => {
  // None placed: solo own clash preserves notIn.reasons and tickHelps, with notIn.nonClash empty (never claiming the plugin brings nothing).
  const solo = await notesOnly();
  try {
    await put(solo.pi('skills/notes/SKILL.md'), skill('notes', 'mine'));
    await solo.turn('on');
    const items = (await solo.view()).items!.kit!;
    assert.deepEqual(items.clashes, [{ tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' }]);
    assert.deepEqual([items.notIn?.['pi-cli']?.reasons, items.notIn?.['pi-cli']?.nonClash, items.notIn?.['pi-cli']?.tickHelps], [[OWN], [], false]);
  } finally { await solo.cleanup(); }

  // None placed with a mix of own (mixed-case folder), shared, and another plugin's item: clashes keeps own & shared with actual keys and display names, notIn.nonClash keeps another.
  const mixed = await notesOnly();
  try {
    await rm(join(mixed.kit, 'skills/notes'), { recursive: true });
    await put(join(mixed.root, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: [{ name: 'kit', source: './plugins/kit', version: '1.0.0' }, { name: 'rival', source: './plugins/rival', version: '1.0.0' }],
    }));
    await put(join(mixed.root, 'plugins/rival/skills/other-one/SKILL.md'), skill('other-one', 'from rival'));
    await put(join(mixed.kit, 'skills/MyNotes/SKILL.md'), skill('MyNotes', 'from kit'));
    await put(join(mixed.kit, 'skills/shared-one/SKILL.md'), skill('shared-one', 'from kit'));
    await put(join(mixed.kit, 'skills/other-one/SKILL.md'), skill('other-one', 'from kit'));
    await put(mixed.pi('skills/MyNotes/SKILL.md'), skill('MyNotes', 'mine in pi'));
    await put(join(mixed.home, '.agents/skills/shared-one/SKILL.md'), skill('shared-one', 'mine in shared'));
    await mixed.markets.turn(mixed.root, 'rival', 'on', undefined, mixed.home);
    await mixed.turn('on');
    const items = (await mixed.view()).items!.kit!;
    assert.deepEqual(items.clashes, [
      { tool: 'pi-cli', kind: 'skill', key: 'mynotes', name: 'MyNotes', clash: 'own' },
      { tool: 'pi-cli', kind: 'skill', key: 'shared-one', name: 'shared-one', clash: 'shared' },
    ]);
    assert.equal(items.notIn?.['pi-cli']?.reasons.length, 3);
    assert.deepEqual(items.notIn?.['pi-cli']?.nonClash, ['other-one: another source has a skill by that name here; delete it on its row to take the plugin’s.']);
    assert.equal(items.notIn?.['pi-cli']?.tickHelps, false);
  } finally { await mixed.cleanup(); }

  // Some placed across Pi and OpenCode: Pi has own notes + shared review; OpenCode has shared review (notes placed there).
  const some = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(some.home, '.config/opencode'), { recursive: true });
    await put(join(some.root, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: [{ name: 'kit', source: './plugins/kit', version: '1.0.0' }, { name: 'rival', source: './plugins/rival', version: '1.0.0' }],
    }));
    await put(join(some.root, 'plugins/rival/skills/tools/SKILL.md'), skill('tools', 'from rival'));
    await put(some.pi('skills/notes/SKILL.md'), skill('notes', 'mine in pi'));
    await put(join(some.home, '.agents/skills/review/SKILL.md'), skill('review', 'mine in shared'));
    await some.markets.turn(some.root, 'rival', 'on', undefined, some.home);
    await some.turn('on');
    const items = (await some.view()).items!.kit!;
    assert.equal(items.notIn, undefined);
    assert.deepEqual(items.clashes, [
      { tool: 'pi-cli', kind: 'skill', key: 'notes', name: 'notes', clash: 'own' },
      { tool: 'pi-cli', kind: 'skill', key: 'review', name: 'review', clash: 'shared' },
      { tool: 'opencode-cli', kind: 'skill', key: 'review', name: 'review', clash: 'shared' },
    ]);
  } finally { await some.cleanup(); }
});

test('Three skills into Pi, one on, Pi’s own copy of the second and another source’s name for the third: the result counts all three, each reason after', async () => {
  const box = await notesOnly();
  try {
    await put(join(box.root, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'team',
      plugins: [{ name: 'kit', source: './plugins/kit', version: '1.0.0' }, { name: 'rival', source: './plugins/rival', version: '1.0.0' }],
    }));
    await put(join(box.root, 'plugins/rival/skills/other-one/SKILL.md'), skill('other-one', 'from rival'));
    await put(join(box.kit, 'skills/MyNotes/SKILL.md'), skill('MyNotes', 'from kit'));
    await put(join(box.kit, 'skills/other-one/SKILL.md'), skill('other-one', 'from kit'));
    await put(box.pi('skills/MyNotes/SKILL.md'), skill('MyNotes', 'mine in pi'));
    await box.markets.turn(box.root, 'rival', 'on', undefined, box.home);
    const pi = (await box.turn('on')).done.find(step => step.tool === 'pi-cli')!.report.message;
    assert.match(pi, /^1 of its 3 skills is on in Pi\. /);
    assert.ok(pi.includes('Pi has its own MyNotes.') && pi.includes('other-one: another source has a skill by that name here'), pi);
  } finally { await box.cleanup(); }
});

test('On while the shared skills folder can’t be read: the skills wait in Pi, which reads that folder, so its report counts the items there now and says why, then why the server local isn’t there', async () => {
  const box = await kitHome();
  try {
    await put(join(box.home, '.agents/skills'), 'Not a folder.\n');
    const pi = (await box.turn('on')).done.find(step => step.tool === 'pi-cli')!.report;
    assert.equal(await exists(box.pi('skills/notes')), false);
    assert.match(pi.message, /^2 of its 5 skills, MCP servers and agents are on in Pi\. Pi waits for the shared skills folder \(.*\) to be back: nothing is written there until then\. local: it names a plugin’s own folder or settings, which only Claude Code fills in/);
  } finally { await box.cleanup(); }
});

/** kit holding two skills, notes and review, the agent helper, and hooks, which Pi doesn't take. */
async function skillsAgentHooks() {
  const box = await kitHome();
  for (const path of ['extra', '.mcp.json']) await rm(join(box.kit, path), { recursive: true, force: true });
  await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
  await put(join(box.kit, 'hooks/hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo start' }] }] } }));
  return box;
}
const piReport = async (done: Promise<{ done: { tool: HarnessId; report: { message: string } }[] }>) => (await done).done.find(step => step.tool === 'pi-cli')!.report.message;

test('Pi’s result counts what it holds of the plugin by kind, in the Library’s order, never its hooks: all on, then one kept out', async () => {
  const box = await skillsAgentHooks();
  try {
    assert.equal(await piReport(box.turn('on')), '2 skills and 1 agent are on in Pi.');
  } finally { await box.cleanup(); }
  const own = await skillsAgentHooks();
  try {
    await put(own.pi('skills/review/SKILL.md'), skill('review', 'mine'));
    assert.equal(await piReport(own.turn('on')), '2 of its 3 skills and agents are on in Pi. Pi has its own review.');
  } finally { await own.cleanup(); }
});

test('A one-skill plugin in Pi: its result names the one skill, on or, held, none on', async () => {
  const box = await notesOnly();
  try {
    assert.equal(await piReport(box.turn('on')), '1 skill is on in Pi.');
  } finally { await box.cleanup(); }
  const held = await notesOnly();
  try {
    await put(join(held.home, '.agents/skills'), 'Not a folder.\n');
    assert.match(await piReport(held.turn('on')), /^0 of its 1 skill is on in Pi\. Pi waits for the shared skills folder \(.*\) to be back: nothing is written there until then\.$/);
  } finally { await held.cleanup(); }
});

test('A plugin with no skill, agent or MCP server: nothing of it goes into Pi, and its page says what it brings stays with the tools that take plugins', async () => {
  const box = await notesOnly();
  try {
    await rm(join(box.kit, 'skills'), { recursive: true });
    await put(join(box.kit, 'commands/ship.md'), '---\ndescription: Ship it.\n---\nShip.\n');
    const nothing = 'kit has no skill, agent or MCP server, which is all Pi takes of a plugin: what it brings (1 command) stays with the tools that take plugins.';
    assert.deepEqual(await box.piSays(await box.turn('on')), { report: [`held: ${nothing}`], box: `off: ${nothing}` });
  } finally { await box.cleanup(); }
});

test('Each reason said once for the names it holds, a long list cut, the reasons of a mix in turn', () => {
  const names = (out: Parameters<typeof notInWhy>[2][number]['out'], kind: 'skill' | 'mcp', ...list: string[]) => list.map(name => ({ name, kind, out }));
  assert.deepEqual(notInWhy('opencode-cli', 'kit', [...names('another', 'skill', 'notes'), ...names({ cannot: 'OpenCode can’t hold an SSE server.' }, 'mcp', 'relay'), ...names('own', 'skill', 'a', 'b', 'c', 'd', 'e'), ...names('deleted', 'skill', 'charts', 'sheets')]), [
    'notes: another source has a skill by that name here; delete it on its row to take the plugin’s.',
    'relay: OpenCode can’t hold an SSE server.',
    'OpenCode has its own a, b, c and 2 more.',
    'charts and sheets were deleted here: tick to bring them back.']);
  assert.deepEqual(notInWhy('pi-cli', 'kit', names({ cannot: 'Its SKILL.md isn’t valid.' }, 'skill', 'broken')), ['broken: Its SKILL.md isn’t valid.']);
});

// ---------- A name he has: Use the plugin's (library.ts A PLUGIN, the take row; pluginlibrary.ts ItemsAsk `take`) ----------

/**
 * His case: kit holds the MCP server maps alone (`same`: of the same content as his, else other), and his own maps, found in
 * Claude Code and Added, is On in Claude Code, Pi and OpenCode. `take`: Use the plugin's for one name under one tool's box.
 * `toolFiles`: every file those tools keep his items in, as an Undo must leave them.
 */
async function mapsHome(same = false, kitMaps: object = { command: 'npx', args: [same ? 'maps' : 'maps-of-kit'] }) {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  await mkdir(join(box.home, '.config/opencode'), { recursive: true });
  for (const path of ['skills', 'extra', 'agents']) await rm(join(box.kit, path), { recursive: true, force: true });
  await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
  await put(join(box.kit, '.mcp.json'), JSON.stringify({ mcpServers: { maps: kitMaps } }));
  await put(join(box.home, '.claude.json'), `${JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['maps'] } } }, null, 2)}\n`);
  await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: [] }]);
  const take = (kind: ItemKind, key: string, tool: HarnessId = 'pi-cli') => box.markets.take(box.root, 'kit', { kind, key }, tool, box.home);
  const toolFiles = async (): Promise<Record<string, string>> => ({ claude: await readFile(join(box.home, '.claude.json'), 'utf8'),
    ...Object.fromEntries(Object.entries(await files(box.pi(''))).map(([path, text]) => [`pi/${path}`, text])),
    ...Object.fromEntries(Object.entries(await files(join(box.home, '.config/opencode'))).map(([path, text]) => [`opencode/${path}`, text])) });
  const taken = async () => (await readHistory(box.share)).filter(event => event.cause === 'plugin-taken' && event.kind === 'edit');
  return { ...box, take, toolFiles, taken, maps: async () => (await box.library()).mcp.maps! };
}
const piMaps = (files: Record<string, string>) => JSON.parse(files['pi/mcp.json']!).mcpServers.maps;

test('His case: his server maps meets the plugin’s maps of other content in Pi; doing nothing keeps his, said as a state; Use the plugin’s puts the plugin’s in Pi alone and lets his copies elsewhere go; the header’s Undo gives every file back, his own again', async () => {
  const box = await mapsHome();
  try {
    const before = await box.toolFiles(), his = (await box.maps()).hash;
    const ticked = await box.turn('let-in', 'pi-cli');
    // Doing nothing: the plugin on, his maps untouched in every tool, the reason a state beside its action.
    assert.deepEqual([await box.toolFiles(), (await box.maps()).source, (await box.view()).items!.kit!.yours], [before, undefined, { 'pi-cli': [{ kind: 'mcp', key: 'maps', name: 'maps', hasCopy: true }] }]);
    assert.deepEqual([(await box.view()).items!.kit!.on, (await box.view()).items!.kit!.of], [{ 'pi-cli': 0, 'opencode-cli': 0 }, { 'pi-cli': 1, 'opencode-cli': 1 }], 'its items for Pi: maps, not on there');
    assert.deepEqual([ticked.done.map(step => step.report.message), (await box.view()).switches!.kit!.tools['pi-cli']!.held],
      [['maps: you keep your own MCP server by that name, not the plugin’s.'], 'maps: you keep your own MCP server by that name, not the plugin’s.']);
    const took = await box.take('mcp', 'maps');
    assert.deepEqual(took.done.map(step => `${step.tool} ${step.report.outcome}: ${step.report.message}`), ['pi-cli installed: 1 MCP server is on in Pi.']);
    const after = await box.toolFiles();
    assert.deepEqual([piMaps(after).args, after.claude, after['opencode/opencode.json']], [['maps-of-kit'], before.claude, before['opencode/opencode.json']],
      'Pi has the plugin’s entry; Claude Code and OpenCode keep his, untouched');
    const maps = await box.maps();
    assert.deepEqual([!!maps.source, maps.on, maps.except, Object.keys(maps.applied), maps.versions.some(version => version.hash === his)], [true, true, ['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], ['pi-cli'], true],
      'the plugin’s, linked; his version kept; kept out of every tool but Pi, his copies there theirs now');
    assert.deepEqual((await box.taken()).map(event => [event.previous, event.version, event.took, event.losers.map(loser => loser.tool)]),
      [[his, maps.hash, { on: true, except: [], copies: { 'claude-cli': his, 'opencode-cli': his } }, ['pi-cli']]], 'one History entry, with the copy each let-go tool held');
    assert.deepEqual([(await box.view()).items!.kit!.yours, (await box.view()).items!.kit!.on['pi-cli'], (await box.view()).items!.kit!.onNames?.['pi-cli']], [undefined, 1, [{ name: 'maps' }]],
      'no clash left to say; the plugin’s maps is on in Pi, the one item counted there, by name');
    await box.undo(took);
    assert.deepEqual(await box.toolFiles(), before, 'every file as before the click');
    const back = await box.maps();
    assert.deepEqual([back.source, back.on, back.except, back.hash], [undefined, true, [], his], 'his own again, On everywhere: not Off and still linked');
    assert.deepEqual([(await box.view()).switches!.kit!.tools['pi-cli']!.has, (await box.view()).items!.kit!.yours], ['none', { 'pi-cli': [{ kind: 'mcp', key: 'maps', name: 'maps', hasCopy: true }] }], 'Pi’s box unticked, the clash said again');
  } finally { await box.cleanup(); }
});

test('Synchronize everything after Use the plugin’s: his copies in Claude Code and OpenCode are no found item (maps is in Central Knot), so nothing is taken in or written', async () => {
  const box = await mapsHome();
  try {
    const { setSyncEverything } = await import('../src/everything.ts');
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const before = [await box.toolFiles(), await box.maps()];
    assert.equal((await setSyncEverything(box.share, true)).stopped, undefined);
    await applyServers(box.share, box.tools, [], { background: true });
    assert.deepEqual([await box.toolFiles(), await box.maps()], before);
  } finally { await box.cleanup(); }
});

test('The plugin’s maps the same as his: nothing changes, no link, no write, no History; the box counts it on and says so with no action; Off and a later read leave it his; once the plugin’s differs, the clash and its action', async () => {
  const box = await mapsHome(true);
  try {
    const mine = async () => { const { source, hash, on, except, versions } = await box.maps(); return { source, hash, on, except, versions }; };
    const before = await box.toolFiles(), his = await mine();
    assert.deepEqual((await box.turn('let-in', 'pi-cli')).done.map(step => [step.report.outcome, step.report.message]), [['installed', '1 MCP server is on in Pi.']], 'the tick goes through: his counts on');
    await box.update();
    const items = (await box.view()).items!.kit!;
    assert.deepEqual([await box.toolFiles(), await mine(), await box.taken()], [before, his, []], 'his, as he had it, in every tool');
    assert.deepEqual([items.yours, items.on['pi-cli'], items.of['pi-cli'], (await box.view()).switches!.kit!.tools['pi-cli']!.has], [{ 'pi-cli': [{ kind: 'mcp', key: 'maps', name: 'maps', hasCopy: true, same: true }] }, 1, 1, 'items']);
    assert.deepEqual(items.onNames?.['pi-cli'], [{ name: 'maps', yours: true }], 'the one counted on in Pi is his, by name');
    const { yourSaid } = await import('../src/pluginstatus.ts');
    assert.equal(yourSaid(items.yours!['pi-cli']![0]!, 'pi-cli'), 'maps is the same as yours, so yours stays.');
    await box.turn('off');
    assert.deepEqual([await box.toolFiles(), await mine()], [before, his], 'the plugin’s Off removes nothing of his');
    await box.turn('on');
    await put(join(box.kit, '.mcp.json'), JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['maps', '--v2'] } } }));
    assert.deepEqual((await box.view()).items!.kit!.yours, { 'pi-cli': [{ kind: 'mcp', key: 'maps', name: 'maps', hasCopy: true }] }, 'the plugin’s now differs: Use the plugin’s is offered');
  } finally { await box.cleanup(); }
});

test('A skill and an agent of his meet the plugin’s in Pi: each has its action; the plugin’s goes over his at the same path, Pi’s list as he had it; History’s Undo of each gives Pi his back, byte for byte', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/mapper/SKILL.md'), skill('mapper', 'of kit'));
    await put(join(box.kit, 'agents/cartographer.md'), '---\nname: cartographer\ndescription: Draws.\n---\nOf kit.\n');
    await put(join(box.home, '.claude/skills/mapper/SKILL.md'), skill('mapper', 'mine'));
    await put(join(box.home, '.claude/agents/cartographer.md'), '---\nname: cartographer\ndescription: Draws.\n---\nMine.\n');
    // Pi's settings with a pattern that keeps every skill out: the pass lets his in by name.
    await put(box.pi('settings.json'), `${JSON.stringify({ skills: ['!*'] }, null, 2)}\n`);
    await applySkills(box.share, box.tools, [{ key: 'mapper', on: true, except: [] }]);
    await applyAgents(box.share, box.tools, [{ key: 'cartographer', on: true, except: [] }]);
    await box.turn('let-in', 'pi-cli');
    const before = await box.toolFiles();
    assert.deepEqual((await box.view()).items!.kit!.yours!['pi-cli']!.map(clash => `${clash.kind} ${clash.name}`).sort(), ['agent cartographer', 'mcp maps', 'skill mapper']);
    await box.take('skill', 'mapper');
    await box.take('agent', 'cartographer');
    const after = await box.toolFiles(), changed = Object.keys(after).filter(path => after[path] !== before[path]).sort();
    assert.deepEqual(changed, ['pi/skills/cartographer.md', 'pi/skills/mapper/SKILL.md'], 'Pi’s two copies alone: its list, Claude Code and OpenCode as they were');
    assert.deepEqual([after['pi/skills/mapper/SKILL.md'], /Of kit/.test(after['pi/skills/cartographer.md']!)], [skill('mapper', 'of kit'), true]);
    const [skillTook, agentTook] = (await box.taken()).map(event => event.id);
    await restoreSkill(box.share, box.tools, skillTook!);
    await restoreAgent(box.share, box.tools, agentTook!);
    assert.deepEqual(await box.toolFiles(), before);
    assert.deepEqual([(await box.library()).skill.mapper!.source, (await box.library()).agent.cartographer!.source], [undefined, undefined]);
  } finally { await box.cleanup(); }
});

test('His skill kept out of Pi under Pi’s pattern: Use the plugin’s places a fresh copy and lets it in by name; its Undo takes the copy and exactly that entry out again', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/mapper/SKILL.md'), skill('mapper', 'of kit'));
    await put(join(box.home, '.claude/skills/mapper/SKILL.md'), skill('mapper', 'mine'));
    await put(box.pi('settings.json'), `${JSON.stringify({ skills: ['!*', '+skills/other/SKILL.md'] }, null, 2)}\n`);
    await applySkills(box.share, box.tools, [{ key: 'mapper', on: true, except: ['pi-cli'] }]);
    await box.turn('let-in', 'pi-cli');
    const before = await box.toolFiles();
    await box.take('skill', 'mapper');
    const after = await box.toolFiles();
    assert.deepEqual([after['pi/skills/mapper/SKILL.md'], JSON.parse(after['pi/settings.json']!).skills], [skill('mapper', 'of kit'), ['!*', '+skills/other/SKILL.md', '+skills/mapper/SKILL.md']]);
    await restoreSkill(box.share, box.tools, (await box.taken())[0]!.id);
    assert.deepEqual(await box.toolFiles(), before);
  } finally { await box.cleanup(); }
});

test('Three names of his at once: each has its action and its own way back; taking one back leaves the other two the plugin’s', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/mapper/SKILL.md'), skill('mapper', 'of kit'));
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'of kit'));
    for (const name of ['mapper', 'globe']) await put(join(box.home, `.claude/skills/${name}/SKILL.md`), skill(name, 'mine'));
    await applySkills(box.share, box.tools, [{ key: 'mapper', on: true, except: [] }, { key: 'globe', on: true, except: [] }]);
    await box.turn('let-in', 'pi-cli');
    assert.equal((await box.view()).items!.kit!.yours!['pi-cli']!.length, 3);
    for (const [kind, key] of [['mcp', 'maps'], ['skill', 'mapper'], ['skill', 'globe']] as const) await box.take(kind, key);
    const entries = await box.taken();
    assert.deepEqual(entries.map(event => event.item), ['maps', 'mapper', 'globe']);
    await restoreSkill(box.share, box.tools, entries[1]!.id);
    const library = await box.library();
    assert.deepEqual([!!library.mcp.maps!.source, !!library.skill.mapper!.source, !!library.skill.globe!.source], [true, false, true]);
    assert.equal(await readFile(box.pi('skills/mapper/SKILL.md'), 'utf8'), skill('mapper', 'mine'));
    assert.deepEqual((await box.view()).items!.kit!.yours, { 'pi-cli': [{ kind: 'skill', key: 'mapper', name: 'mapper', hasCopy: true }] });
  } finally { await box.cleanup(); }
});

test('Edited in Pi after Use the plugin’s: his own again, by the let-go, with the plugin’s version and his first both kept; History’s Undo then makes his first current everywhere, Pi’s edit kept too', async () => {
  const box = await mapsHome();
  try {
    const his = (await box.maps()).hash, before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const plugins = (await box.maps()).hash;
    await put(box.pi('mcp.json'), `${JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['edited-in-pi'] } } }, null, 2)}\n`);
    await applyServers(box.share, box.tools, []);
    const edited = await box.maps();
    assert.deepEqual([edited.source, [his, plugins].every(hash => edited.versions.some(version => version.hash === hash)), edited.hash === plugins], [undefined, true, false]);
    const took = (await box.taken())[0]!;
    await restoreServer(box.share, box.tools, took.id);
    const back = await box.maps(), after = await box.toolFiles();
    assert.deepEqual([back.hash, back.except, back.versions.some(version => version.hash === edited.hash)], [his, [], true], 'his first current, in every tool again; Pi’s edit is a version');
    assert.deepEqual([piMaps(after), after.claude, after['opencode/opencode.json']], [piMaps(before), before.claude, before['opencode/opencode.json']]);
  } finally { await box.cleanup(); }
});

test('Undo after the plugin’s update: History offers Use the version before this, which makes his current again, his own, in every tool; both of the plugin’s versions are kept', async () => {
  const box = await mapsHome();
  try {
    const his = (await box.maps()).hash, before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const first = (await box.maps()).hash;
    await put(join(box.kit, '.mcp.json'), JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['maps-of-kit', '--v2'] } } }));
    await box.update();
    const updated = await box.maps();
    assert.deepEqual([!!updated.source, piMaps(await box.toolFiles()).args], [true, ['maps-of-kit', '--v2']]);
    const took = (await box.taken())[0]!, { libraryAction } = await import('../src/historyactions.ts');
    assert.equal(libraryAction(took, updated, { managed: box.tools, pending: [], linked: true })?.label, 'Use the version before this');
    await restoreServer(box.share, box.tools, took.id);
    const back = await box.maps();
    assert.deepEqual([back.hash, back.source, back.except, [first, updated.hash].every(hash => back.versions.some(version => version.hash === hash))], [his, undefined, [], true]);
    assert.deepEqual(await box.toolFiles(), before);
  } finally { await box.cleanup(); }
});

test('Use the plugin’s, then the plugin Off, or Pi unticked: the plugin’s copy leaves Pi; Claude Code and OpenCode keep his, untouched', async () => {
  for (const what of ['off', 'keep-out'] as const) {
    const box = await mapsHome();
    try {
      const before = await box.toolFiles();
      await box.turn('let-in', 'pi-cli');
      await box.take('mcp', 'maps');
      await box.turn(what, what === 'off' ? undefined : 'pi-cli');
      const after = await box.toolFiles();
      assert.deepEqual([piMaps(after), after.claude, after['opencode/opencode.json']], [undefined, before.claude, before['opencode/opencode.json']], what);
    } finally { await box.cleanup(); }
  }
});

test('A skill he has in Pi and OpenCode only through the shared folder: no Use the plugin’s under either box, each saying so', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/mapper/SKILL.md'), skill('mapper', 'of kit'));
    await put(join(box.home, '.agents/skills/mapper/SKILL.md'), skill('mapper', 'mine'));
    await applySkills(box.share, box.tools, [{ key: 'mapper', on: true, except: [] }]);
    assert.deepEqual(Object.keys((await box.library()).skill.mapper!.throughShared ?? {}), ['pi-cli', 'opencode-cli'], 'Pi and OpenCode read his from the shared folder');
    await box.turn('let-in', 'pi-cli');
    await box.turn('let-in', 'opencode-cli');
    const clashes = (await box.view()).items!.kit!.yours!;
    assert.deepEqual([clashes['pi-cli']!, clashes['opencode-cli']!].map(names => names.find(name => name.key === 'mapper')?.held?.shared), [true, true]);
    const { yourSaid } = await import('../src/pluginstatus.ts');
    assert.equal(yourSaid(clashes['pi-cli']!.find(name => name.key === 'mapper')!, 'pi-cli'), 'mapper: Pi reads yours from the shared skills folder, which Central Knot never writes. Take it over on its Library row to use the plugin’s.');
  } finally { await box.cleanup(); }
});

test('A profile that named his maps before Use the plugin’s: its id is dormant while maps is the plugin’s, so a switch to it turns the plugin’s out of Pi, Claude Code and OpenCode keeping his; one naming the plugin’s maps turns it on in Pi; after the Undo his id is live again', async () => {
  const box = await mapsHome();
  try {
    const mine = (await saveProfile(box.share, { name: 'Mine', items: ['mcp:maps'] })).id!, plugins = (await saveProfile(box.share, { name: 'Plugin’s', items: ['plugin:mcp:kit@team/maps'] })).id!;
    const before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    const took = await box.take('mcp', 'maps');
    const side = { live: async () => pluginLive({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView), run: async () => [] };
    await switchProfile(box.share, box.tools, mine, side);
    let now = await box.toolFiles();
    assert.deepEqual([piMaps(now), now.claude, now['opencode/opencode.json'], (await box.maps()).on], [undefined, before.claude, before['opencode/opencode.json'], false], 'Mine leaves the plugin’s maps out: Off, so out of Pi');
    await switchProfile(box.share, box.tools, plugins, side);
    assert.deepEqual(piMaps(await box.toolFiles()).args, ['maps-of-kit'], 'the plugin’s maps by its own id');
    await box.undo(took);
    now = await box.toolFiles();
    assert.deepEqual([(await box.maps()).source, (await box.maps()).except, now], [undefined, [], before], 'the Undo gives his back as before the click, in every tool');
    await switchProfile(box.share, box.tools, mine, side);
    assert.deepEqual([(await box.maps()).on, await box.toolFiles()], [true, before], 'his id is live again: Mine has it on');
  } finally { await box.cleanup(); }
});

// ---------- A take is one item, in one tool, by one click (library.ts TAKE): the cases the break-it pass reached ----------

test('A tool not managed at the click that holds his copy: managed again, its copy stays his, untouched', async () => {
  const box = await mapsHome();
  try {
    const { chooseTools } = await import('../src/toolchoice.ts');
    const before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    await chooseTools(box.share, 'opencode-cli', false);
    box.tools.splice(box.tools.indexOf('opencode-cli'), 1);
    await box.take('mcp', 'maps');
    await chooseTools(box.share, 'opencode-cli', true);
    box.tools.push('opencode-cli');
    await applyServers(box.share, box.tools, []);
    assert.equal((await box.toolFiles())['opencode/opencode.json'], before['opencode/opencode.json']);
  } finally { await box.cleanup(); }
});

test('His maps changed in Claude Code to a form Pi and OpenCode can’t hold, so they keep the older one: the take in Pi leaves OpenCode’s as it is, and its Undo gives Pi back what it held', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.home, '.claude.json'), `${JSON.stringify({ mcpServers: { maps: { type: 'sse', url: 'https://example.invalid/sse' } } }, null, 2)}\n`);
    await applyServers(box.share, box.tools, []);
    const before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const after = await box.toolFiles();
    assert.deepEqual([piMaps(after).args, after['opencode/opencode.json'], after.claude], [['maps-of-kit'], before['opencode/opencode.json'], before.claude]);
    await restoreServer(box.share, box.tools, (await box.taken())[0]!.id);
    assert.deepEqual(await box.toolFiles(), before);
  } finally { await box.cleanup(); }
});

test('A take that can’t land is not offered and changes nothing: the plugin’s server in a form Pi can’t hold, said in the action’s place; clicked anyway, refused with why', async () => {
  const box = await mapsHome(false, { type: 'sse', url: 'https://example.invalid/sse' });
  try {
    await box.turn('let-in', 'pi-cli');
    const before = await box.toolFiles(), his = await box.maps(), yours = (await box.view()).items!.kit!.yours!['pi-cli']!;
    const { yourSaid } = await import('../src/pluginstatus.ts');
    assert.deepEqual(yours.map(name => yourSaid(name, 'pi-cli')), ['maps: you keep your own MCP server by that name, not the plugin’s. Pi has no SSE transport.']);
    const took = await box.take('mcp', 'maps');
    assert.deepEqual(took.done.map(step => [step.report.outcome, step.report.message]), [['held', 'maps: Pi has no SSE transport.']]);
    assert.deepEqual([await box.toolFiles(), await box.maps(), await box.taken()], [before, his, []]);
  } finally { await box.cleanup(); }
});

test('An agent of his that a skill of Pi’s holds out of Pi: no Use the plugin’s, the hold said; clicked anyway, nothing changes', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'agents/cartographer.md'), '---\nname: cartographer\ndescription: Draws.\n---\nOf kit.\n');
    await put(join(box.home, '.claude/agents/cartographer.md'), '---\nname: cartographer\ndescription: Draws.\n---\nMine.\n');
    await put(box.pi('skills/cartographer/SKILL.md'), skill('cartographer', 'a skill of his in Pi'));
    await applyAgents(box.share, box.tools, [{ key: 'cartographer', on: true, except: [] }]);
    await box.turn('let-in', 'pi-cli');
    const before = await box.toolFiles(), name = (await box.view()).items!.kit!.yours!['pi-cli']!.find(each => each.key === 'cartographer')!;
    assert.ok(name.held && !name.held.shared, 'held, with the hold’s reason');
    const took = await box.take('agent', 'cartographer');
    assert.deepEqual([took.done[0]!.report.outcome, await box.toolFiles(), (await box.library()).agent.cartographer!.source], ['held', before, undefined]);
  } finally { await box.cleanup(); }
});

test('A skill he has only through the shared folder and keeps out of Pi: no Use the plugin’s for Pi; clicked anyway, nothing changes', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/mapper/SKILL.md'), skill('mapper', 'of kit'));
    await put(join(box.home, '.agents/skills/mapper/SKILL.md'), skill('mapper', 'mine'));
    await applySkills(box.share, box.tools, [{ key: 'mapper', on: true, except: ['pi-cli'] }]);
    await box.turn('let-in', 'pi-cli');
    const before = await box.toolFiles(), name = (await box.view()).items!.kit!.yours!['pi-cli']!.find(each => each.key === 'mapper')!;
    assert.equal(name.held?.shared, true);
    const took = await box.take('skill', 'mapper');
    assert.deepEqual([took.done[0]!.report.outcome, await box.toolFiles(), (await box.library()).skill.mapper!.source], ['held', before, undefined]);
  } finally { await box.cleanup(); }
});

test('Pi’s own copy written over by the take, then the plugin Off: History’s Undo gives Pi its own copy back', async () => {
  const box = await mapsHome();
  try {
    await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: ['pi-cli'] }]);
    await put(box.pi('mcp.json'), `${JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['pi-independent'] } } }, null, 2)}\n`);
    const before = await box.toolFiles();
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    await box.turn('off');
    await restoreServer(box.share, box.tools, (await box.taken())[0]!.id);
    // His entry back, written in Pi's form (a give-back writes the version, as Pi's own: librarypass.ts giveBackCopy).
    const after = await box.toolFiles();
    assert.deepEqual([{ ...after, 'pi/mcp.json': '' }, piMaps(after)], [{ ...before, 'pi/mcp.json': '' }, { type: 'stdio', ...piMaps(before) }]);
  } finally { await box.cleanup(); }
});

test('Plugin take’s Undo with Pi’s folder locked leaves Pi’s entry unchanged through later syncs, with no removal logged and no every-tool claim', { skip: lockSkip }, async () => {
  const box = await mapsHome();
  try {
    await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: ['pi-cli'] }]);
    await put(box.pi('mcp.json'), `${JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['pi-independent'] } } }, null, 2)}\n`);
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const [taken] = await box.taken();
    const piBeforeUndo = await readFile(box.pi('mcp.json'), 'utf8');
    const undone = await withLock(dirname(box.pi('mcp.json')), 'dir-readonly', () => restoreServer(box.share, box.tools, taken!.id));
    assert.deepEqual(undone.results.filter(entry => entry.harness === 'pi-cli'), [
      { item: 'maps', harness: 'pi-cli', outcome: 'held', message: 'Couldn’t put Pi’s own copy back: it keeps the copy it has.' },
    ]);
    const entry = (await readHistory(box.share)).find(event => event.id === undone.made?.[0])!;
    assert.equal(librarySentence(entry, libraryWords.mcp, box.tools)?.text, 'Your version is current again.');
    await applyServers(box.share, box.tools, [], { background: true });
    await applyServers(box.share, box.tools, [], { background: true });
    assert.equal(await readFile(box.pi('mcp.json'), 'utf8'), piBeforeUndo, 'Pi’s file stays unchanged');
    assert.equal((await readHistory(box.share)).some(event => event.key === 'mcp:maps' && event.cause === 'in-line'), false, 'no removal logged');
  } finally { await box.cleanup(); }
});

test('The click brings in its item alone: another item’s update waits for Update, and the header’s Undo leaves Pi as before the click; the box counts 1 of its 2 items on in Pi', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'v1'));
    await box.turn('let-in', 'pi-cli');
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'v2'));
    const before = await box.toolFiles(), took = await box.take('mcp', 'maps');
    assert.equal(await readFile(box.pi('skills/globe/SKILL.md'), 'utf8'), skill('globe', 'v1'));
    await box.undo(took);
    const { itemsAllIn, itemsOnWords } = await import('../src/pluginstatus.ts'), view = await box.view();
    assert.deepEqual([await box.toolFiles(), itemsOnWords(view, 'kit', 'pi-cli', ' in Pi'), itemsAllIn(view, 'kit', 'pi-cli')], [before, '1 of its 2 items is on in Pi', false], 'a part tick');
  } finally { await box.cleanup(); }
});

// ---------- After the confirming read: one count, the plugin there through his own, the click's one tool, a copy unseen ----------

test('His identical maps kept out of Pi: ticking Pi lands nothing there, and the report says so as the box does, his the same and his', async () => {
  const box = await mapsHome(true);
  try {
    await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: ['pi-cli'] }]);
    const ticked = await box.turn('let-in', 'pi-cli');
    assert.deepEqual(ticked.done.map(step => [step.report.outcome, step.report.message]), [['held', 'maps: the same as yours, so yours stays.']]);
    assert.equal((await box.view()).items!.kit!.on['pi-cli'], 0);
  } finally { await box.cleanup(); }
});

test('A plugin whose only item in Pi is his of the same content is in Pi: a name its Update brings goes into Pi', async () => {
  const box = await mapsHome(true);
  try {
    await box.turn('let-in', 'pi-cli');
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'new'));
    await box.update();
    assert.deepEqual([(await box.library()).skill.globe!.except.includes('pi-cli'), await exists(box.pi('skills/globe/SKILL.md'))], [false, true]);
  } finally { await box.cleanup(); }
});

test('His maps Off, the plugin on in OpenCode with another item: Use the plugin’s for Pi brings maps into Pi alone', async () => {
  const box = await mapsHome();
  try {
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'of kit'));
    await applyServers(box.share, box.tools, [{ key: 'maps', on: false, except: [] }]);
    await box.turn('let-in', 'pi-cli');
    await box.turn('let-in', 'opencode-cli');
    const before = (await box.toolFiles())['opencode/opencode.json'];
    await box.take('mcp', 'maps');
    assert.deepEqual([piMaps(await box.toolFiles()).args, (await box.toolFiles())['opencode/opencode.json']], [['maps-of-kit'], before]);
  } finally { await box.cleanup(); }
});

test('Use the plugin’s in Pi, then his OpenCode copy edited: the Undo leaves that copy as it is, kept out, and says so', async () => {
  const box = await mapsHome();
  try {
    await box.turn('let-in', 'pi-cli');
    await box.take('mcp', 'maps');
    const edited = `${JSON.stringify({ mcp: { maps: { type: 'local', command: ['npx', 'edited-in-opencode'] } } }, null, 2)}\n`;
    await put(join(box.home, '.config/opencode/opencode.json'), edited);
    const done = await restoreServer(box.share, box.tools, (await box.taken())[0]!.id);
    assert.deepEqual([(await box.toolFiles())['opencode/opencode.json'], (await box.maps()).except, (await box.maps()).source], [edited, ['opencode-cli'], undefined]);
    assert.ok(done.results.some(each => each.harness === 'opencode-cli' && each.message === 'OpenCode’s copy was changed since, so it stays as it is, kept out.'), JSON.stringify(done.results));
  } finally { await box.cleanup(); }
});

test('Pi’s settings file can’t be read: Use the plugin’s is held there, with Pi’s own reason; clicked anyway, nothing changes', async () => {
  const box = await mapsHome();
  try {
    await box.turn('let-in', 'pi-cli');
    await put(box.pi('mcp.json'), '{ not json');
    const name = (await box.view()).items!.kit!.yours!['pi-cli']![0]!;
    assert.ok(name.held && !name.held.shared, JSON.stringify(name));
    const took = await box.take('mcp', 'maps');
    assert.deepEqual([took.done[0]!.report.outcome, (await box.maps()).source, await box.taken()], ['held', undefined, []]);
  } finally { await box.cleanup(); }
});

test('The same through the header’s Undo: his OpenCode copy edited since stays as it is, and the Undo’s report says so', async () => {
  const box = await mapsHome();
  try {
    await box.turn('let-in', 'pi-cli');
    const took = await box.take('mcp', 'maps');
    const edited = `${JSON.stringify({ mcp: { maps: { type: 'local', command: ['npx', 'edited-in-opencode'] } } }, null, 2)}\n`;
    await put(join(box.home, '.config/opencode/opencode.json'), edited);
    const undone = await box.undo(took);
    const openCode = undone.done.find(step => step.tool === 'opencode-cli')?.report;
    assert.deepEqual([(await box.toolFiles())['opencode/opencode.json'], openCode?.outcome, openCode?.message],
      [edited, 'held', 'maps: OpenCode’s copy was changed since, so it stays as it is, kept out.']);
  } finally { await box.cleanup(); }
});

test('Header Undo of Use the plugin’s with Pi’s folder locked reports held without claiming Pi’s items are as they were, surfaces it in resultLines, and keeps Pi’s copy through later syncs', { skip: lockSkip }, async () => {
  const box = await mapsHome();
  try {
    await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: ['pi-cli'] }]);
    await put(box.pi('mcp.json'), `${JSON.stringify({ mcpServers: { maps: { command: 'npx', args: ['pi-independent'] } } }, null, 2)}\n`);
    await box.turn('let-in', 'pi-cli');
    const took = await box.take('mcp', 'maps');
    const piBeforeUndo = await readFile(box.pi('mcp.json'), 'utf8');
    const undone = await withLock(dirname(box.pi('mcp.json')), 'dir-readonly', () => box.undo(took));
    const pi = undone.done.find(step => step.tool === 'pi-cli')?.report;
    assert.deepEqual([pi?.outcome, pi?.message], ['held', 'maps: Couldn’t put Pi’s own copy back: it keeps the copy it has.']);
    const lines = resultLines(undone.done, true);
    assert.ok(lines.some(line => !line.ok && line.text === 'Pi: maps: Couldn’t put Pi’s own copy back: it keeps the copy it has.'), JSON.stringify(lines));
    assert.equal(lines.some(line => line.ok && /Pi/.test(line.text)), false, JSON.stringify(lines));
    assert.deepEqual(notUndone(took.back!, undone.done), [], 'held items-back is settled so Undo the rest is not offered');
    await applyServers(box.share, box.tools, [], { background: true });
    await applyServers(box.share, box.tools, [], { background: true });
    assert.equal(await readFile(box.pi('mcp.json'), 'utf8'), piBeforeUndo, 'Pi’s file stays unchanged');
    assert.equal((await readHistory(box.share)).some(event => event.key === 'mcp:maps' && event.cause === 'in-line'), false, 'no removal logged');
  } finally { await box.cleanup(); }
});

// ---------- A plugin that is one skill at its root: named for the plugin (library.ts A PLUGIN) ----------

/** A commit a plugin is pinned to, made of one letter. */
const pinOf = (letter: string) => letter.repeat(40);

/**
 * A home with Pi and OpenCode (or `tools`) whose marketplace team lists, besides kit, plugins each kept in a repository of its
 * own and pinned to a commit (`list`: each plugin's pin; another marketplace by its folder and name). `copy` puts a pin's
 * repository where Central Knot keeps its copy (plugins.ts remoteCopyFolder: a folder named for the URL and the pin, `copyName`),
 * so the app reads it there and nothing is fetched.
 */
async function rootHome(tools: HarnessId[] = ['pi-cli', 'opencode-cli']) {
  const box = await kitHome({ tools, remote: true });
  await mkdir(join(box.home, '.config/opencode'), { recursive: true });
  const context = { home: box.home, dataDir: join(box.base, 'data/plugins'), binaries: {} };
  const url = (plugin: string, market: string) => `https://example.test/${market}/${plugin}.git`;
  const list = (pins: Record<string, string>, root = box.root, market = 'team') => put(join(root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: market, plugins: [
    ...(root === box.root ? [{ name: 'kit', source: './plugins/kit', version: '1.0.0' }] : []),
    ...Object.entries(pins).map(([plugin, sha]) => ({ name: plugin, source: { source: 'url', url: url(plugin, market), sha } }))] }));
  const copyName = (plugin: string, sha: string, market = 'team') => basename(engine.remoteCopyFolder(context, { url: url(plugin, market), sha }));
  const copy = async (plugin: string, sha: string, files: Record<string, string>, market = 'team') => {
    const folder = engine.remoteCopyFolder(context, { url: url(plugin, market), sha });
    for (const [path, text] of Object.entries({ '.claude-plugin/plugin.json': JSON.stringify({ name: plugin }), ...files })) await put(join(folder, path), text);
  };
  const itemsIn = tools.filter(tool => tool === 'pi-cli' || tool === 'opencode-cli');
  const turnOf = (plugin: string, what: PluginTurn, tool?: HarnessId, root = box.root) => box.markets.turn(root, plugin, what, tool, box.home);
  /** The page's Update of one plugin. */
  const updateOf = (plugin: string) => box.markets.items(box.root, 'team', plugin, itemsIn, box.home, false, true);
  const folders = async () => ({ pi: (await readdir(box.pi('skills')).catch(() => [])).sort(), opencode: (await readdir(join(box.home, '.config/opencode/skills')).catch(() => [])).sort() });
  /** The home as the page reads it. */
  const view = async () => ({ pluginItems: await readPluginItems(context, tools), profiles: await readProfiles(box.home), skills: await skillsView(box.share, tools),
    mcp: await serversView(box.share, tools), agents: await agentsView(box.share, tools) }) as unknown as HomeView;
  const live = async () => pluginLive(await view());
  /** The profiles in use, as the status bar names them, from that read (profileplan.ts homeItems). */
  const inUseNow = async () => { const home = await view(), plugins = pluginLive(home); return inUse((await readProfiles(box.home)).profiles, homeItems(home, plugins), plugins).map(profile => profile.name); };
  const skills = async () => (await box.library()).skill;
  return { ...box, list, copy, copyName, turnOf, updateOf, folders, live, inUseNow, skills };
}
const rootId = (plugin: string, name = plugin) => `plugin:skill:${plugin}@team/${name}`;

test('A plugin that is one skill at its repository’s root is placed in Pi and OpenCode under the plugin’s name; an update to another pin writes the same folders: one item before and after, its earlier version kept, a profile that has it still in use', async () => {
  const box = await rootHome();
  try {
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture', 'First text.') });
    await box.turnOf('root-fixture', 'on');
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] });
    const first = (await box.skills())['root-fixture']!;
    await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture')] });
    assert.deepEqual(await box.inUseNow(), ['Roots']);
    await box.list({ 'root-fixture': pinOf('b') });
    await box.copy('root-fixture', pinOf('b'), { 'SKILL.md': skill('root-fixture', 'Second text.') });
    await box.updateOf('root-fixture');
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] }, 'the same folders');
    for (const folder of [box.pi('skills/root-fixture'), join(box.home, '.config/opencode/skills/root-fixture')]) assert.equal(await readFile(join(folder, 'SKILL.md'), 'utf8'), skill('root-fixture', 'Second text.'));
    const after = await box.skills(), item = after['root-fixture']!;
    assert.deepEqual([Object.keys(after), item.on, item.source, item.hash !== first.hash, item.versions.some(version => version.hash === first.hash)], [['root-fixture'], true, first.source, true, true]);
    assert.deepEqual(await box.inUseNow(), ['Roots'], 'the profile still has it, and is in use');
  } finally { await box.cleanup(); }
});

test('After two updates of a root skill, History’s Use the version before this on the first makes its first version current again under the same name', async () => {
  const box = await rootHome();
  try {
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture', 'First text.') });
    await box.turnOf('root-fixture', 'on');
    for (const [letter, text] of [['b', 'Second text.'], ['c', 'Third text.']]) {
      await box.list({ 'root-fixture': pinOf(letter!) });
      await box.copy('root-fixture', pinOf(letter!), { 'SKILL.md': skill('root-fixture', text) });
      await box.updateOf('root-fixture');
    }
    const now = (await box.skills())['root-fixture']!;
    // The first update's entry: from the first version to the second, which is no longer current.
    const updates = (await readHistory(box.share)).filter(event => event.key === 'root-fixture' && !!event.previous && event.previous !== event.version && event.version !== now.hash);
    assert.equal(updates.length, 1);
    const firstUpdate = updates[0]!;
    assert.equal(libraryAction(firstUpdate, now, { managed: box.tools, pending: [], linked: true })?.label, 'Use the version before this');
    await restoreSkill(box.share, box.tools, firstUpdate.id);
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] });
    assert.equal(await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), skill('root-fixture', 'First text.'));
    assert.deepEqual(Object.keys(await box.skills()), ['root-fixture']);
  } finally { await box.cleanup(); }
});

// ---------- A version the plugin gave earlier, made current again: still the plugin's (library.ts A PLUGIN) ----------

type RootBox = Awaited<ReturnType<typeof rootHome>>;
const rootText = (letter: string) => skill('root-fixture', `Text ${letter}.`);
/** root-fixture's marketplace moved to the pin of `letter`, whose one skill says so. */
const rootAt = async (box: RootBox, letter: string) => { await box.list({ 'root-fixture': pinOf(letter) }); await box.copy('root-fixture', pinOf(letter), { 'SKILL.md': rootText(letter) }); };
/** Sync once, and the background pass Automatic sync runs after a click: main.ts's pass of the whole home. */
const syncOnce = (box: RootBox) => homePass({ ...box.share, reads: new Map() }, box.tools, true);
/** History's entry of a change from one content of an item to another. */
const entryOf = async (box: RootBox, key: string, from: string, to: string) => (await readHistory(box.share)).find(event => event.key === key && event.previous === from && event.version === to)!;
/**
 * A plugin's page for one of its items: its line under Its items, whether Update is offered, whether the automatic check would run
 * it (`due`, which marketplaces.ts pendingUpdates reads: asked of the check itself on kit, below, since its fetch lets a pinned
 * plugin's copy go and nothing is fetched here), and whether Use the plugin's is offered.
 */
const pageOf = async (box: RootBox, plugin: string, key: string) => {
  const items = (await box.view()).items?.[plugin];
  return { line: items?.lines.find(line => line.key === key)?.state, update: !!items?.ready, due: !!items?.due, useThePlugins: !!items?.yours };
};
/** The automatic updates' run of a plugin's items (no click), as the check runs it. */
const checkRuns = (box: RootBox, plugin: string) => box.markets.items(box.root, 'team', plugin, box.tools.filter(tool => tool !== 'claude-cli'), box.home);

for (const [when, refresh] of [['Automatic sync off, then Sync once', false], ['Automatic sync on: the restore’s own refresh runs the pass', true]] as const) {
  test(`Pi alone, ${when}: a root skill updated, then History’s Undo: its earlier text stays current and the plugin’s (same key and link, the profile’s tick live, nothing says “your own now”), and the plugin’s page offers Update; the automatic check and a second Sync leave it; Update brings the plugin’s back, said as an update, with its Undo`, async () => {
    const box = await rootHome(['pi-cli']);
    try {
      await rootAt(box, 'a');
      await box.turnOf('root-fixture', 'on');
      await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture')] });
      const a = (await box.skills())['root-fixture']!;
      await rootAt(box, 'b');
      await box.updateOf('root-fixture');
      const b = (await box.skills())['root-fixture']!, update = await entryOf(box, 'root-fixture', a.hash, b.hash);
      assert.equal(libraryAction(update, b, { managed: box.tools, pending: [], linked: true })?.label, 'Undo');
      await restoreSkill(box.share, box.tools, update.id);
      if (refresh) await syncOnce(box);
      await syncOnce(box);
      const held = (await box.skills())['root-fixture']!;
      assert.equal(await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), rootText('a'));
      assert.deepEqual([held.key, held.source, held.hash, held.seen], ['root-fixture', a.source, a.hash, b.hash], 'its key and link; b is what the plugin last gave');
      assert.deepEqual([(await box.live()).map(item => item.id), await box.inUseNow()], [[rootId('root-fixture')], ['Roots']], 'the profile’s tick names a live item');
      assert.deepEqual([(await readHistory(box.share)).filter(event => event.cause === 'own-now'), box.notices.filter(notice => notice.includes('let-go'))], [[], []], 'nothing says it is his own now');
      assert.deepEqual(await pageOf(box, 'root-fixture', 'root-fixture'), { line: 'update', update: true, due: false, useThePlugins: false }, 'Update offered there, Use the plugin’s not; the automatic check has nothing to run');
      // The automatic check, and another Sync: the version he took back stays.
      await checkRuns(box, 'root-fixture');
      await syncOnce(box);
      assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), (await box.skills())['root-fixture']!.hash], [rootText('a'), a.hash]);
      const entries = (await readHistory(box.share)).length;
      // A click on Update: b again, as an update, with History's entry and its Undo.
      const clicked = await box.updateOf('root-fixture');
      const again = (await box.skills())['root-fixture']!, history = await readHistory(box.share);
      const said = history.find(event => event.key === 'root-fixture' && event.previous === a.hash && event.version === b.hash && event.id !== update.id);
      assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), again.hash, again.seen, again.source], [rootText('b'), b.hash, b.hash, a.source]);
      assert.deepEqual([clicked.reports.map(report => report.outcome), history.length, said?.cause, said && libraryAction(said, again, { managed: box.tools, pending: [], linked: true })?.label], [['updated'], entries + 1, 'source', 'Undo'], 'a new entry, from the plugin, with its Undo');
    } finally { await box.cleanup(); }
  });
}

test('kit, its notes put back to its earlier version: the automatic check has nothing to run; once review changes, the check runs and brings review’s update, leaving notes; a click on Update brings the plugin’s notes', async () => {
  const box = await kitHome({ tools: ['pi-cli'] });
  try {
    const inPi = async () => [await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), await readFile(box.pi('skills/review/SKILL.md'), 'utf8')];
    const due = async () => (await box.markets.pendingUpdates(box.home)).ops.map(op => `${op.plugin} ${op.action}`);
    await box.turn('on');
    const a = (await box.library()).skill.notes!;
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'notes v2'));
    await box.update();
    const updated = (await box.library()).skill.notes!;
    await restoreSkill(box.share, box.tools, (await readHistory(box.share)).find(event => event.key === 'notes' && event.previous === a.hash && event.version === updated.hash)!.id);
    assert.deepEqual(await due(), [], 'the version he took back from is no update to run');
    await put(join(box.kit, 'skills/review/SKILL.md'), skill('review', 'review v2'));
    assert.deepEqual(await due(), ['kit update-items'], 'review’s update is');
    await box.update();
    await applySkills(box.share, box.tools, [], { background: true });
    assert.deepEqual(await inPi(), [skill('notes', 'notes'), skill('review', 'review v2')], 'the check brought review’s update; notes stays as he put it back');
    const notes = (await box.library()).skill.notes!;
    const lines = await box.lines();
    assert.deepEqual([notes.source, notes.hash, notes.seen, lines['skill:notes'], lines['skill:review']], [a.source, a.hash, updated.hash, 'update', 'linked'], 'still the plugin’s; its line offers Update');
    assert.deepEqual(await due(), [], 'and still nothing to run');
    await box.markets.items(box.root, 'team', 'kit', ['pi-cli'], box.home, false, true);
    assert.deepEqual(await inPi(), [skill('notes', 'notes v2'), skill('review', 'review v2')], 'the click brings the plugin’s notes');
  } finally { await box.cleanup(); }
});

test('Three pins: at c, History’s Use the version before this on the update to b puts a back; the plugin still giving c leaves it; once it gives d, the automatic check brings d', async () => {
  const box = await rootHome(['pi-cli']);
  try {
    await rootAt(box, 'a');
    await box.turnOf('root-fixture', 'on');
    const hashes = [(await box.skills())['root-fixture']!.hash];
    for (const letter of ['b', 'c']) { await rootAt(box, letter); await box.updateOf('root-fixture'); hashes.push((await box.skills())['root-fixture']!.hash); }
    const toB = await entryOf(box, 'root-fixture', hashes[0]!, hashes[1]!), now = (await box.skills())['root-fixture']!;
    assert.equal(libraryAction(toB, now, { managed: box.tools, pending: [], linked: true })?.label, 'Use the version before this');
    await restoreSkill(box.share, box.tools, toB.id);
    await checkRuns(box, 'root-fixture');
    await syncOnce(box);
    assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), (await box.skills())['root-fixture']!.source, (await pageOf(box, 'root-fixture', 'root-fixture')).due], [rootText('a'), now.source, false]);
    await rootAt(box, 'd');
    assert.equal((await pageOf(box, 'root-fixture', 'root-fixture')).due, true, 'd is an update as any');
    await checkRuns(box, 'root-fixture');
    assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), (await box.skills())['root-fixture']!.source], [rootText('d'), now.source]);
  } finally { await box.cleanup(); }
});

test('Versions’ Make current holds only a version that is not what the plugin last gave: back to b, its latest, nothing waits and Update changes nothing; a again is held; at c, b is held and c is not', async () => {
  const box = await rootHome(['pi-cli']);
  try {
    const hashOf = async () => (await box.skills())['root-fixture']!.hash;
    const makeCurrent = async (hash: string) => { await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [], version: hash }]); await syncOnce(box); };
    const waits = async () => (({ update, due }) => ({ update, due }))(await pageOf(box, 'root-fixture', 'root-fixture'));
    await rootAt(box, 'a');
    await box.turnOf('root-fixture', 'on');
    const a = await hashOf();
    await rootAt(box, 'b');
    await box.updateOf('root-fixture');
    const b = await hashOf();
    await restoreSkill(box.share, box.tools, (await entryOf(box, 'root-fixture', a, b)).id);
    assert.deepEqual(await waits(), { update: true, due: false }, 'a taken back: Update offered');
    await makeCurrent(b);
    assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), await waits()], [rootText('b'), { update: false, due: false }], 'b, what the plugin last gave: nothing waits');
    const entries = (await readHistory(box.share)).length, versions = (await box.skills())['root-fixture']!.versions.length;
    const clicked = await box.updateOf('root-fixture');
    assert.deepEqual([clicked.reports.map(report => report.changed), (await readHistory(box.share)).length, (await box.skills())['root-fixture']!.versions.length], [[false], entries, versions], 'Update changes nothing, and says so');
    await makeCurrent(a);
    assert.deepEqual(await waits(), { update: true, due: false }, 'a made current again: held');
    await rootAt(box, 'c');
    await box.updateOf('root-fixture');
    const c = await hashOf();
    await makeCurrent(b);
    assert.deepEqual([await waits(), (await box.skills())['root-fixture']!.source !== undefined], [{ update: true, due: false }, true], 'at c, b made current: held');
    await makeCurrent(c);
    assert.deepEqual([await hashOf(), await waits()], [c, { update: false, due: false }], 'c, what the plugin last gave: not held');
  } finally { await box.cleanup(); }
});

test('Versions’ Make current on the plugin’s earlier version keeps it the plugin’s; on a version of his that Use the plugin’s kept, it is his own again', async () => {
  const box = await rootHome(['pi-cli']);
  try {
    // His own root-fixture first, in the library; the plugin's is taken over it by Use the plugin's.
    await put(box.pi('skills/root-fixture/SKILL.md'), skill('root-fixture', 'His text.'));
    await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [] }]);
    const his = (await box.skills())['root-fixture']!.hash;
    await rootAt(box, 'a');
    await box.turnOf('root-fixture', 'on');
    await box.markets.take(box.root, 'root-fixture', { kind: 'skill', key: 'root-fixture' }, 'pi-cli', box.home);
    const a = (await box.skills())['root-fixture']!;
    await rootAt(box, 'b');
    await box.updateOf('root-fixture');
    const linkedAs = (await box.skills())['root-fixture']!.source;
    assert.deepEqual([a.source, linkedAs !== undefined], [linkedAs, true]);
    await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [], version: a.hash }]);
    await syncOnce(box);
    assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), (await box.skills())['root-fixture']!.source], [rootText('a'), linkedAs], 'the plugin’s a: still the plugin’s');
    await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [], version: his }]);
    await syncOnce(box);
    const own = (await box.skills())['root-fixture']!;
    assert.deepEqual([await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), own.source, own.hash], [skill('root-fixture', 'His text.'), undefined, his], 'his: let go');
  } finally { await box.cleanup(); }
});

test('While an item is taken back to the plugin’s earlier version: OpenCode managed again gets that version, and a profile switch away and back keeps it, and so do the plugin’s Off and On', async () => {
  const box = await rootHome(['pi-cli', 'opencode-cli']);
  try {
    const both = async () => Promise.all([box.pi('skills/root-fixture'), join(box.home, '.config/opencode/skills/root-fixture')].map(folder => readFile(join(folder, 'SKILL.md'), 'utf8').catch(() => 'none')));
    await rootAt(box, 'a');
    await box.turnOf('root-fixture', 'on');
    const a = (await box.skills())['root-fixture']!;
    await rootAt(box, 'b');
    await box.updateOf('root-fixture');
    const b = (await box.skills())['root-fixture']!;
    // OpenCode's Manage switch off, the Undo, then OpenCode managed again (its install the automatic updates owe it, and a pass).
    box.tools.splice(box.tools.indexOf('opencode-cli'), 1);
    await restoreSkill(box.share, box.tools, (await entryOf(box, 'root-fixture', a.hash, b.hash)).id);
    box.tools.push('opencode-cli');
    await box.markets.toolManaged('opencode-cli', box.home);
    const owed = (await box.markets.pendingUpdates(box.home)).ops;
    // The check fetched the marketplace again, which lets the pin's copy go; nothing is fetched here, so it is put back as a fetch would.
    await rootAt(box, 'b');
    for (const op of owed) await box.markets.items(box.root, op.marketName, op.plugin, [op.tool], box.home, op.action === 'install-items');
    await syncOnce(box);
    const held = (await box.skills())['root-fixture']!;
    assert.deepEqual([await both(), held.source, held.seen], [[rootText('a'), rootText('a')], a.source, b.hash], 'OpenCode gets a; still the plugin’s');
    const roots = (await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture')] })).id!, none = (await saveProfile(box.share, { name: 'None', items: [] })).id!;
    await switchProfile(box.share, box.tools, none, { live: box.live, run: async () => [] });
    assert.deepEqual([await both(), (await box.skills())['root-fixture']!.source], [['none', 'none'], a.source], 'switched away: Off, still the plugin’s');
    await switchProfile(box.share, box.tools, roots, { live: box.live, run: async () => [] });
    await syncOnce(box);
    const back = (await box.skills())['root-fixture']!;
    assert.deepEqual([await both(), back.on, back.source, back.hash, back.seen], [[rootText('a'), rootText('a')], true, a.source, a.hash, b.hash], 'switched back: a, still the plugin’s');
    await box.turnOf('root-fixture', 'off');
    await box.turnOf('root-fixture', 'on');
    assert.deepEqual([await both(), (await box.skills())['root-fixture']!.hash], [[rootText('a'), rootText('a')], a.hash], 'its On brings its items back, at a: only Update brings b');
  } finally { await box.cleanup(); }
});

test('Installed whole in Claude Code and placed in Pi, all updated, then taken back in Pi alone: the Library row keeps Claude Code’s mark through the plugin, by the link it folds by, though the two texts differ', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    const a = (await box.library()).skill.notes!;
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2'));
    // Claude Code's own update moves its installed copy on too.
    await put(join(box.home, '.claude/plugins/cache/team/kit/1.0.0/skills/notes/SKILL.md'), skill('notes', 'v2'));
    await box.update();
    const b = (await box.library()).skill.notes!;
    await restoreSkill(box.share, box.tools, (await readHistory(box.share)).find(event => event.key === 'notes' && event.previous === a.hash && event.version === b.hash)!.id);
    const row = (await skillsView(box.share, box.tools)).items.find(each => each.key === 'notes')!;
    assert.deepEqual([await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), row.fromSource?.link, row.plugin?.['claude-cli']?.plugin], [skill('notes'), 'plugin:kit@team', 'kit']);
  } finally { await box.cleanup(); }
});

test('Taken back in Pi, then OpenCode’s box ticked: OpenCode gets the version taken back and the hold stays; the tick’s Undo leaves both as before it; Update then brings the plugin’s latest', async () => {
  const box = await rootHome(['pi-cli', 'opencode-cli']);
  try {
    const both = async () => Promise.all([box.pi('skills/root-fixture'), join(box.home, '.config/opencode/skills/root-fixture')].map(folder => readFile(join(folder, 'SKILL.md'), 'utf8').catch(() => 'none')));
    await rootAt(box, 'a');
    await box.turnOf('root-fixture', 'on');
    const a = (await box.skills())['root-fixture']!;
    await rootAt(box, 'b');
    await box.updateOf('root-fixture');
    const b = (await box.skills())['root-fixture']!;
    await box.turnOf('root-fixture', 'keep-out', 'opencode-cli');
    await restoreSkill(box.share, box.tools, (await entryOf(box, 'root-fixture', a.hash, b.hash)).id);
    assert.deepEqual(await both(), [rootText('a'), 'none']);
    const ticked = await box.turnOf('root-fixture', 'let-in', 'opencode-cli');
    const held = (await box.skills())['root-fixture']!;
    assert.deepEqual([await both(), held.hash, held.seen, held.source], [[rootText('a'), rootText('a')], a.hash, b.hash, a.source], 'OpenCode gets a; Pi keeps it');
    await box.markets.undoTurn(box.root, 'root-fixture', ticked.before!, ticked.back!, box.home);
    assert.deepEqual([await both(), (await box.skills())['root-fixture']!.hash], [[rootText('a'), 'none'], a.hash], 'the tick’s Undo: as before it');
    await box.updateOf('root-fixture');
    assert.deepEqual([await both(), (await box.skills())['root-fixture']!.hash], [[rootText('b'), 'none'], b.hash], 'Update brings b, where the plugin is');
  } finally { await box.cleanup(); }
});

for (const tools of [['pi-cli'], ['pi-cli', 'opencode-cli']] as HarnessId[][]) {
  test(`Put back to the plugin’s earlier version in ${tools.length === 1 ? 'Pi' : 'Pi and OpenCode'}, then edited by hand in Pi: his own now, as any edit, the plugin’s versions kept`, async () => {
    const box = await rootHome(tools);
    try {
      await rootAt(box, 'a');
      await box.turnOf('root-fixture', 'on');
      const a = (await box.skills())['root-fixture']!;
      await rootAt(box, 'b');
      await box.updateOf('root-fixture');
      const b = (await box.skills())['root-fixture']!;
      await restoreSkill(box.share, box.tools, (await entryOf(box, 'root-fixture', a.hash, b.hash)).id);
      await syncOnce(box);
      assert.equal((await box.skills())['root-fixture']!.source, a.source, 'still the plugin’s before the edit');
      await put(box.pi('skills/root-fixture/SKILL.md'), skill('root-fixture', 'Edited by hand.'));
      await syncOnce(box);
      const own = (await box.skills())['root-fixture']!;
      assert.deepEqual([own.source, own.seen, [a.hash, b.hash].every(hash => own.versions.some(version => version.hash === hash))], [undefined, undefined, true]);
      assert.equal((await readHistory(box.share)).filter(event => event.cause === 'own-now').length, 1);
      for (const folder of tools.map(tool => (tool === 'pi-cli' ? box.pi('skills/root-fixture') : join(box.home, '.config/opencode/skills/root-fixture')))) {
        assert.equal(await readFile(join(folder, 'SKILL.md'), 'utf8'), skill('root-fixture', 'Edited by hand.'));
      }
    } finally { await box.cleanup(); }
  });
}

test('Pi unticked and ticked again, the plugin Off and On: its root skill leaves and comes back under the plugin’s name each time, one item throughout', async () => {
  const box = await rootHome();
  try {
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture') });
    const steps: [PluginTurn, HarnessId | undefined][] = [['on', undefined], ['keep-out', 'pi-cli'], ['let-in', 'pi-cli'], ['off', undefined], ['on', undefined]];
    const seen: string[] = [];
    for (const [what, tool] of steps) {
      await box.turnOf('root-fixture', what, tool);
      const { pi, opencode } = await box.folders();
      seen.push(`${what}${tool ? ` ${tool}` : ''}: Pi ${pi.join(',') || '-'}, OpenCode ${opencode.join(',') || '-'}, items ${Object.keys(await box.skills()).join(',')}`);
    }
    assert.deepEqual(seen, [
      'on: Pi root-fixture, OpenCode root-fixture, items root-fixture',
      'keep-out pi-cli: Pi -, OpenCode root-fixture, items root-fixture',
      'let-in pi-cli: Pi root-fixture, OpenCode root-fixture, items root-fixture',
      'off: Pi -, OpenCode -, items root-fixture',
      'on: Pi root-fixture, OpenCode root-fixture, items root-fixture',
    ]);
  } finally { await box.cleanup(); }
});

test('Two root-skill plugins of one marketplace each have their own item; a root-skill plugin named as another plugin’s skill doesn’t take that item: another source has it', async () => {
  const box = await rootHome();
  try {
    await box.list({ alpha: pinOf('a'), beta: pinOf('b'), notes: pinOf('c') });
    for (const plugin of ['alpha', 'beta', 'notes']) await box.copy(plugin, pinOf(plugin === 'alpha' ? 'a' : plugin === 'beta' ? 'b' : 'c'), { 'SKILL.md': skill(plugin, `The ${plugin} plugin.`) });
    await box.turnOf('alpha', 'on');
    await box.turnOf('beta', 'on');
    const linked = async () => Object.fromEntries(Object.values(await box.skills()).map(item => [item.key, item.source]));
    const ids = await linked();
    assert.deepEqual([Object.keys(ids).sort(), ids.alpha !== ids.beta], [['alpha', 'beta'], true]);
    assert.deepEqual((await box.folders()).pi, ['alpha', 'beta']);
    // kit's skills/notes first, then the plugin notes, whose one skill is named notes too.
    await box.turn('on');
    const kitNotes = (await box.skills()).notes!;
    const ran = await box.turnOf('notes', 'on');
    assert.deepEqual(ran.done.map(step => `${step.tool}: ${step.report.message}`), [
      'pi-cli: notes: another source has a skill by that name here; delete it on its row to take the plugin’s.',
      'opencode-cli: notes: another source has a skill by that name here; delete it on its row to take the plugin’s.',
    ]);
    assert.deepEqual([(await box.skills()).notes!.source, (await box.skills()).notes!.hash], [kitNotes.source, kitNotes.hash], 'kit’s notes stays kit’s');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes'));
    assert.deepEqual((await box.view()).items!.notes!.lines.map(line => [line.key, line.state, line.why]), [['notes', 'not-brought', 'another source has it']]);
  } finally { await box.cleanup(); }
});

test('Two plugins of one name from two marketplaces, each one skill at its root: the second doesn’t take over the first’s item', async () => {
  const box = await rootHome();
  try {
    const other = join(box.base, 'other-market');
    await box.list({ 'root-fixture': pinOf('a') });
    await box.list({ 'root-fixture': pinOf('b') }, other, 'other');
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture', 'From team.') });
    await box.copy('root-fixture', pinOf('b'), { 'SKILL.md': skill('root-fixture', 'From other.') }, 'other');
    await box.markets.add(other);
    await box.turnOf('root-fixture', 'on');
    const first = (await box.skills())['root-fixture']!;
    const ran = await box.turnOf('root-fixture', 'on', undefined, other);
    assert.deepEqual(ran.done.map(step => `${step.tool}: ${step.report.message}`), [
      'pi-cli: root-fixture: another source has a skill by that name here; delete it on its row to take the plugin’s.',
      'opencode-cli: root-fixture: another source has a skill by that name here; delete it on its row to take the plugin’s.',
    ]);
    assert.deepEqual([Object.keys(await box.skills()), (await box.skills())['root-fixture']!.source, (await box.folders()).pi], [['root-fixture'], first.source, ['root-fixture']]);
    assert.equal(await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), skill('root-fixture', 'From team.'));
  } finally { await box.cleanup(); }
});

test('The plugin’s name is a skill of his own: the plugin’s root skill isn’t brought in, said as for any name he has, and Use the plugin’s puts the plugin’s in Pi', async () => {
  const box = await rootHome();
  try {
    await put(box.pi('skills/root-fixture/SKILL.md'), skill('root-fixture', 'His own.'));
    await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [] }]);
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture', 'The plugin’s.') });
    const ran = await box.turnOf('root-fixture', 'let-in', 'pi-cli');
    assert.deepEqual(ran.done.map(step => step.report.message), ['root-fixture: you keep your own skill by that name, not the plugin’s.']);
    assert.deepEqual((await box.view()).items!['root-fixture']!.yours, { 'pi-cli': [{ kind: 'skill', key: 'root-fixture', name: 'root-fixture', hasCopy: true }] });
    const took = await box.markets.take(box.root, 'root-fixture', { kind: 'skill', key: 'root-fixture' }, 'pi-cli', box.home);
    assert.deepEqual(took.done.map(step => `${step.tool} ${step.report.outcome}`), ['pi-cli installed']);
    assert.equal(await readFile(box.pi('skills/root-fixture/SKILL.md'), 'utf8'), skill('root-fixture', 'The plugin’s.'));
  } finally { await box.cleanup(); }
});

test('A plugin whose one skill moves from a subfolder to its repository’s root between two pins: the root skill is a new item named for the plugin, and the subfolder skill’s item is dropped as any skill the plugin no longer has', async () => {
  const box = await rootHome();
  try {
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'skills/notes/SKILL.md': skill('notes', 'In a subfolder.') });
    await box.turnOf('root-fixture', 'on');
    assert.deepEqual(await box.folders(), { pi: ['notes'], opencode: ['notes'] });
    await box.list({ 'root-fixture': pinOf('b') });
    await box.copy('root-fixture', pinOf('b'), { 'SKILL.md': skill('root-fixture', 'At the root.') });
    await box.updateOf('root-fixture');
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] });
    const { notes, 'root-fixture': root } = await box.skills();
    assert.deepEqual([notes!.on, notes!.source, root!.on, !!root!.source, root!.versions.some(version => version.hash === notes!.hash)], [false, undefined, true, true, false]);
  } finally { await box.cleanup(); }
});

/**
 * A home as an earlier build left it: the plugin's root skill placed under the name of the folder its copy is kept in
 * (plugins.ts remoteCopyFolder, named for the URL and the pin). It is made here by this build's own reads: at pin a the plugin
 * holds its one skill in a folder of that name, so the item (its key, name, link and one version) and its copies are as that
 * build left them. `whole`: Claude Code has the plugin installed whole, one skill at its root, as that build's profiles keyed it.
 */
async function earlierHome(box: Awaited<ReturnType<typeof rootHome>>, whole = false, files: Record<string, string> = {}) {
  const old = box.copyName('root-fixture', pinOf('a'));
  await box.list({ 'root-fixture': pinOf('a') });
  await box.copy('root-fixture', pinOf('a'), { [`skills/${old}/SKILL.md`]: skill('root-fixture', 'First text.'), ...files });
  if (whole) {
    const installed = join(box.home, '.claude/plugins/cache/team/root-fixture/1.0.0');
    await put(join(installed, 'SKILL.md'), skill('root-fixture', 'First text.'));
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'root-fixture@team': [{ scope: 'user', installPath: installed, version: '1.0.0' }] } }));
  }
  for (const tool of ['pi-cli', 'opencode-cli'] as const) await box.turnOf('root-fixture', 'let-in', tool);
  return old;
}
/** The plugin at pin b: one skill at its root, read by its Update (`files` beside it). */
async function rootAtPinB(box: Awaited<ReturnType<typeof rootHome>>, files: Record<string, string> = {}) {
  await box.list({ 'root-fixture': pinOf('b') });
  await box.copy('root-fixture', pinOf('b'), { 'SKILL.md': skill('root-fixture', 'Second text.'), ...files });
  return box.updateOf('root-fixture');
}
const profileIds = async (box: Awaited<ReturnType<typeof rootHome>>) => (await readProfiles(box.home)).profiles.map(profile => `${profile.name}: ${profile.items.join(', ')}`);

test('An earlier build’s copy under its copy’s folder name: the next read moves it to the plugin’s name once, its old item kept Off with its version, and a profile that named it names the new one; from then on an update renames nothing', async () => {
  const box = await rootHome();
  try {
    const old = await earlierHome(box);
    await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture', old)] });
    assert.deepEqual([await box.folders(), Object.keys(await box.skills()), await box.inUseNow()], [{ pi: [old], opencode: [old] }, [old], ['Roots']]);
    const before = new Set((await readHistory(box.share)).map(event => event.id));
    await rootAtPinB(box);
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] }, 'dropped and made, once');
    const items = await box.skills();
    assert.deepEqual([items[old]!.on, items[old]!.source, items[old]!.deleted, items[old]!.versions.length], [false, undefined, undefined, 1], 'the old item kept, Off and unlinked, with its version');
    assert.deepEqual([items['root-fixture']!.on, !!items['root-fixture']!.source], [true, true]);
    assert.deepEqual((await readHistory(box.share)).filter(event => !before.has(event.id)).map(event => `${event.key} ${event.kind} ${event.cause}`).sort(), [`${old} off source-dropped`, 'root-fixture on source']);
    assert.deepEqual([await profileIds(box), await box.inUseNow()], [[`Roots: ${rootId('root-fixture')}`], ['Roots']], 'the profile names the moved item');
    await switchProfile(box.share, box.tools, (await readProfiles(box.home)).profiles[0]!.id, { live: box.live, run: async () => [] });
    assert.deepEqual(await box.folders(), { pi: ['root-fixture'], opencode: ['root-fixture'] }, 'its switch keeps both copies');
    await box.list({ 'root-fixture': pinOf('c') });
    await box.copy('root-fixture', pinOf('c'), { 'SKILL.md': skill('root-fixture', 'Third text.') });
    await box.updateOf('root-fixture');
    assert.deepEqual([await box.folders(), Object.keys(await box.skills()).sort()], [{ pi: ['root-fixture'], opencode: ['root-fixture'] }, [old, 'root-fixture'].sort()], 'an update renames nothing');
  } finally { await box.cleanup(); }
});

test('Upgrading with the plugin installed whole in Claude Code: a switch to a profile that ticks its root skill before the plugin’s next read leaves the earlier build’s copies on and the profile in use; the read puts the root skill in their place', async () => {
  const box = await rootHome(['claude-cli', 'pi-cli', 'opencode-cli']);
  try {
    const old = await earlierHome(box, true);
    const saved = (await saveProfile(box.share, { name: 'Saved', items: [rootId('root-fixture')] })).id!;
    assert.deepEqual((await box.live()).map(item => [item.id, item.copies.map(copy => copy.tool)]), [[rootId('root-fixture'), ['claude-cli', 'pi-cli', 'opencode-cli']]], 'one item, as the earlier build keyed it');
    await switchProfile(box.share, box.tools, saved, { live: box.live, run: async () => [] });
    assert.deepEqual([await box.folders(), await box.inUseNow()], [{ pi: [old], opencode: [old] }, ['Saved']]);
    await rootAtPinB(box);
    await switchProfile(box.share, box.tools, saved, { live: box.live, run: async () => [] });
    assert.deepEqual([await box.folders(), (await box.skills())['root-fixture']!.except, await box.inUseNow()], [{ pi: ['root-fixture'], opencode: ['root-fixture'] }, ['antigravity-cli'], ['Saved']]);
  } finally { await box.cleanup(); }
});

test('The move puts the root skill where the earlier build’s copy was: Off where it was Off, kept out of OpenCode where it was, though the plugin’s server is in OpenCode', async () => {
  for (const [state, wanted] of [[{ on: false, except: [] }, { on: false, except: [], pi: [], opencode: [] }],
    [{ on: true, except: ['opencode-cli'] }, { on: true, except: ['opencode-cli'], pi: ['root-fixture'], opencode: [] }]] as const) {
    const box = await rootHome();
    try {
      const relay = { '.mcp.json': JSON.stringify({ mcpServers: { relay: { command: 'npx', args: ['relay'] } } }) };
      const old = await earlierHome(box, false, relay);
      await applySkills(box.share, box.tools, [{ key: old, on: state.on, except: [...state.except] }]);
      await rootAtPinB(box, relay);
      const root = (await box.skills())['root-fixture']!;
      assert.deepEqual({ on: root.on, except: root.except, ...await box.folders() }, wanted);
    } finally { await box.cleanup(); }
  }
});

test('A local plugin whose root skill an earlier build named for its folder (bundle, listed as solo): the move names it solo and a profile that named bundle names solo', async () => {
  const box = await rootHome();
  try {
    const list = (skillFolder: string) => put(join(box.root, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'solo', source: './plugins/bundle' }] }))
      .then(() => rm(join(box.root, 'plugins/bundle'), { recursive: true, force: true })).then(() => put(join(box.root, 'plugins/bundle', skillFolder, 'SKILL.md'), skill('solo', skillFolder || 'root')));
    await list('skills/bundle');
    await box.turnOf('solo', 'on');
    await saveProfile(box.share, { name: 'Solo', items: [rootId('solo', 'bundle')] });
    assert.deepEqual([await box.folders(), await box.inUseNow()], [{ pi: ['bundle'], opencode: ['bundle'] }, ['Solo']]);
    await list('');
    await box.markets.items(box.root, 'team', 'solo', ['pi-cli', 'opencode-cli'], box.home, false, true);
    assert.deepEqual([await box.folders(), await profileIds(box), await box.inUseNow()], [{ pi: ['solo'], opencode: ['solo'] }, [`Solo: ${rootId('solo')}`], ['Solo']]);
  } finally { await box.cleanup(); }
});

test('Where the move can’t be made (his own skill holds the plugin’s name), a profile that named the earlier build’s copy keeps that id, and the result says so', async () => {
  const box = await rootHome();
  try {
    const old = await earlierHome(box);
    await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture', old)] });
    await put(box.pi('skills/root-fixture/SKILL.md'), skill('root-fixture', 'His own.'));
    await applySkills(box.share, box.tools, [{ key: 'root-fixture', on: true, except: [] }]);
    const ran = await rootAtPinB(box);
    assert.deepEqual([await profileIds(box), ran.reports.map(report => report.message.endsWith(`Roots still names ${old}, the name an earlier version gave root-fixture’s skill: tick root-fixture there instead.`))],
      [[`Roots: ${rootId('root-fixture', old)}`], [true, true]]);
  } finally { await box.cleanup(); }
});

test('With the plugin installed whole in Claude Code and placed in Pi, its root skill is one item for a profile: one id, both copies, in use', async () => {
  const box = await rootHome(['claude-cli', 'pi-cli']);
  try {
    await box.list({ 'root-fixture': pinOf('a') });
    await box.copy('root-fixture', pinOf('a'), { 'SKILL.md': skill('root-fixture') });
    const installed = join(box.home, '.claude/plugins/cache/team/root-fixture/1.0.0');
    await put(join(installed, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'root-fixture' }));
    await put(join(installed, 'SKILL.md'), skill('root-fixture'));
    await put(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'root-fixture@team': [{ scope: 'user', installPath: installed, version: '1.0.0' }] } }));
    await box.turnOf('root-fixture', 'let-in', 'pi-cli');
    assert.deepEqual((await box.folders()).pi, ['root-fixture']);
    const items = (await box.live()).filter(item => item.plugin === 'root-fixture');
    assert.deepEqual(items.map(item => [item.id, item.copies.map(copy => copy.tool)]), [[rootId('root-fixture'), ['claude-cli', 'pi-cli']]]);
    await saveProfile(box.share, { name: 'Roots', items: [rootId('root-fixture')] });
    assert.deepEqual(await box.inUseNow(), ['Roots']);
    // The marketplace moves to a pin whose one skill is in a folder, notes, while Claude Code keeps the root skill it installed:
    // Pi's copy is another item, by the name its item records, never taken for the installed root skill.
    await box.list({ 'root-fixture': pinOf('b') });
    await box.copy('root-fixture', pinOf('b'), { 'skills/notes/SKILL.md': skill('notes') });
    await box.updateOf('root-fixture');
    assert.deepEqual((await box.live()).filter(item => item.plugin === 'root-fixture').map(item => [item.id, item.copies.map(copy => copy.tool)]),
      [[rootId('root-fixture'), ['claude-cli']], [rootId('root-fixture', 'notes'), ['pi-cli']]]);
  } finally { await box.cleanup(); }
});

test('Letting Pi into a plugin-linked skill writes History’s copy sentence, and Undo puts Pi’s own copy back byte for byte while leaving Claude Code and OpenCode untouched', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    const piOwn = skill('notes', 'mine in pi'), pluginNotes = skill('notes', 'notes');
    await put(box.pi('skills/notes/SKILL.md'), piOwn);
    await box.turn('let-in', 'opencode-cli');
    await box.turn('let-in', 'pi-cli');
    assert.equal(await exists(join(box.home, '.claude/skills/notes/SKILL.md')), false);
    assert.equal(await readFile(join(box.home, '.config/opencode/skills/notes/SKILL.md'), 'utf8'), pluginNotes);
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), piOwn);
    const letIn = await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [], seenOn: true }]);
    assert.equal(letIn.stopped, undefined);
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), pluginNotes);
    const onId = letIn.made?.[0];
    assert.ok(onId);
    const onEvent = (await readHistory(box.share)).find(event => event.id === onId);
    assert.ok(onEvent, 'History recorded the one-tool let-in event');
    assert.equal(librarySentence(onEvent!, libraryWords.skills, box.tools, (await skillsView(box.share, box.tools)).library.notes)?.text,
      'Turned on in Pi. Pi’s own copy was written over and kept as a version.');
    const undone = await restoreSkill(box.share, box.tools, onId!);
    assert.equal(undone.stopped, undefined);
    assert.equal(await exists(join(box.home, '.claude/skills/notes/SKILL.md')), false, 'Claude Code stays untouched');
    assert.equal(await readFile(join(box.home, '.config/opencode/skills/notes/SKILL.md'), 'utf8'), pluginNotes, 'OpenCode keeps the plugin’s copy byte for byte');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), piOwn, 'Pi gets its own copy back byte for byte');
  } finally { await box.cleanup(); }
});

// ---------- Put only one item (a tool's line: ItemsAsk `only`) ----------

/** Each skill's key, On, and the tools it is kept out of, as the library holds them now. */
const skillStates = async (box: Awaited<ReturnType<typeof kitHome>>) => Object.fromEntries(Object.values((await box.library()).skill).map(item => [item.key, [item.on, item.except, !!item.deleted]]));
const ALL_ITEM_TOOLS: HarnessId[] = ['pi-cli', 'opencode-cli', 'antigravity-cli'];

test('Put only notes in Pi: notes alone goes in; untouched siblings stay unmaterialized; the box reads 1 of 5; the Undo leaves Pi as it was and cleans up notes', async () => {
  const box = await kitHome();
  try {
    await box.turn('let-in', 'claude-cli');
    const before = await files(box.pi(''));
    const put = await box.only('notes');
    assert.deepEqual(put.done.filter(step => step.tool === 'pi-cli').map(step => [step.action, step.report.outcome]), [['install-items', 'installed']]);
    assert.deepEqual(Object.keys(await files(box.pi(''))).filter(path => !(path in before)), ['skills/notes/SKILL.md'], 'notes alone is written in Pi: no other skill, no agent file, no MCP entry');
    assert.equal(await exists(box.pi('mcp.json')), false);
    assert.deepEqual(await skillStates(box), { notes: [true, ['opencode-cli', 'antigravity-cli'], false] });
    assert.deepEqual([(await box.library()).agent.helper, (await box.library()).mcp.relay], [undefined, undefined]);
    const view = await box.view();
    assert.deepEqual([itemsOnWords(view, 'kit', 'pi-cli'), itemsAllIn(view, 'kit', 'pi-cli')], ['1 of its 5 items is on', false], 'its box ticked and partial, as after the plugin page’s item switches');
    await box.undo(put);
    assert.deepEqual(await files(box.pi('')), before, 'the Undo leaves Pi byte for byte as it was');
    assert.deepEqual(await skillStates(box), {}, 'transient notes row cleaned up cleanly on Undo');
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi with the plugin placed in OpenCode, review deleted and tools changed in the plugin: only Pi’s notes is written; OpenCode, review and tools stay as they were; the Undo keeps notes out of Pi again', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [], deleted: true }]);
    await put(join(box.kit, 'extra/tools/SKILL.md'), skill('tools', 'changed in the plugin'));
    const openCode = await files(join(box.home, '.config/opencode')), pi = await files(box.pi('')), toolsHash = (await box.library()).skill.tools!.hash;
    const put1 = await box.only('notes');
    assert.equal(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.deepEqual(Object.keys(await files(box.pi(''))).filter(path => !(path in pi)), ['skills/notes/SKILL.md']);
    assert.deepEqual(await files(join(box.home, '.config/opencode')), openCode, 'OpenCode byte for byte: no sibling updated, no file rewritten');
    const items = (await box.library()).skill;
    assert.deepEqual([items.review!.deleted !== undefined, items.tools!.hash, items.notes!.except, items.tools!.except], [true, toolsHash, [], ['pi-cli']],
      'review stays deleted, tools keeps its version and its keep-out; notes is let into Pi');
    await box.undo(put1);
    assert.deepEqual([await files(box.pi('')), await files(join(box.home, '.config/opencode')), (await box.library()).skill.notes!.except], [pi, openCode, ['pi-cli']]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi, where it has never been: History says it was turned on in Pi, not that a copy came back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('let-in', 'opencode-cli');
    assert.equal(await exists(box.pi('skills/notes')), false, 'never in Pi');
    const put1 = await box.only('notes');
    assert.equal(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    const placed = (await readHistory(box.share)).findLast(event => event.key === 'notes' && event.kind === 'on');
    assert.deepEqual([placed?.only, librarySentence(placed!, libraryWords.skills, box.tools)?.text], ['pi-cli', 'Turned on in Pi.']);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi while the plugin is Off, every item Off: notes turns On in Pi alone, the others stay Off; the Undo leaves notes as it was', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('off');
    const was = await skillStates(box), pi = await files(box.pi(''));
    const put1 = await box.only('notes');
    assert.equal(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.deepEqual(await skillStates(box), { ...was, notes: [true, ['opencode-cli', 'antigravity-cli'], false] });
    assert.deepEqual(Object.keys(await files(box.pi(''))).filter(path => !(path in pi)), ['skills/notes/SKILL.md']);
    await box.undo(put1);
    assert.deepEqual([await skillStates(box), await files(box.pi(''))], [was, pi]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi after On’s Undo dropped the plugin’s entry: notes is linked again and goes in alone; its Undo leaves it Off, as any item a click linked', async () => {
  const box = await kitHome();
  try {
    await box.undo(await box.turn('on'));
    const pi = await files(box.pi(''));
    const put1 = await box.only('notes');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, Object.keys(await files(box.pi(''))).filter(path => !(path in pi))], ['installed', ['skills/notes/SKILL.md']]);
    await box.undo(put1);
    assert.deepEqual([Object.values(await skillStates(box)).map(([on]) => on), await files(box.pi(''))], [[false, false, false], pi]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi where Pi has a notes of its own, review there by its own switch: never written over; held, naming his; the plugins record, the library and Pi as they were', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [] }]);
    await rm(box.pi('skills/notes'), { recursive: true, force: true });
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Pi’s own'));
    await applySkills(box.share, box.tools, []);
    // Another plugin's entry after kit's: the record's order is part of what stays.
    const path = join(box.home, '.central-knot/plugins.json'), now = JSON.parse(await readFile(path, 'utf8'));
    await writeFile(path, `${JSON.stringify({ ...now, plugins: [...now.plugins, { id: 'other-id', source: box.root, marketName: 'team', plugin: 'other', on: true, except: [] }] }, null, 2)}\n`);
    const record = () => readFile(path, 'utf8'), was = { record: await record(), skills: await skillStates(box) };
    const pi = await files(box.pi(''));
    const put1 = await box.only('notes');
    assert.deepEqual([put1.back, { record: await record(), skills: await skillStates(box) }], [[], was], 'nothing changed, so nothing to undo');
    const step = put1.done.find(each => each.tool === 'pi-cli');
    assert.equal(step?.report.outcome, 'held', 'the item asked for did not land, whatever else is there');
    assert.match(step?.report.message ?? '', /^Pi has its own notes\./, 'why that item isn’t there, and nothing about the others');
    assert.deepEqual(await files(box.pi('')), pi, 'Pi’s own notes byte for byte, and nothing else written');
    if (put1.back?.length) await box.undo(put1);
    assert.deepEqual(await files(box.pi('')), pi);
  } finally { await box.cleanup(); }
});

test('Put only globe in Pi where his identical maps already counts as the plugin in Pi: globe still lands, maps stays his', async () => {
  const box = await mapsHome(true);
  try {
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'of kit'));
    const maps = await box.maps();
    const put1 = await box.only('globe');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, await exists(box.pi('skills/globe/SKILL.md')), (await box.maps()).source, (await box.maps()).hash],
      ['installed', true, undefined, maps.hash]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi where review is in Pi already by its own switch, Pi’s box unticked: the click still puts notes there, and review stays as it was', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [] }]);
    const review = await readFile(box.pi('skills/review/SKILL.md'), 'utf8');
    const put1 = await box.only('notes');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, await exists(box.pi('skills/notes/SKILL.md')), await readFile(box.pi('skills/review/SKILL.md'), 'utf8'), await exists(box.pi('skills/tools'))],
      ['installed', true, review, false]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi after he deleted notes: the click brings it back and puts it in Pi alone; the Undo takes it out of Pi and leaves it Off', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    const put1 = await box.only('notes');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, (await box.library()).skill.notes!.deleted, await exists(box.pi('skills/notes/SKILL.md'))], ['installed', undefined, true]);
    await box.undo(put1);
    assert.deepEqual([await exists(box.pi('skills/notes')), (await box.library()).skill.notes!.on], [false, false]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi with the plugin in OpenCode, notes updated in the plugin, review deleted by hand in OpenCode and tools edited there (a look seeing it first): OpenCode, the library and the plugins record’s other tools as they were; Pi gets notes at the version Central Knot has; the Undo puts Pi back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    const openCode = (path: string) => join(box.home, '.config/opencode/skills', path);
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2 in the plugin'));
    await rm(openCode('review'), { recursive: true, force: true });
    await put(openCode('tools/SKILL.md'), skill('tools', 'edited in OpenCode'));
    // The page's look sees the edit before any click (an item changed here is let go at the look that sees it: library.ts A PLUGIN).
    await applySkills(box.share, box.tools, []);
    const before = { openCode: await files(join(box.home, '.config/opencode')), pi: await files(box.pi('')), library: await box.library() };
    const put1 = await box.only('notes');
    assert.equal(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    const library = await box.library();
    assert.deepEqual(await files(join(box.home, '.config/opencode')), before.openCode, 'OpenCode byte for byte: notes not updated, review not made again, tools as edited');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes'), 'Pi gets the version Central Knot has, not the plugin’s newer one');
    // notes is let into Pi (its keep-out and where it is applied); every other part of every record is as it was.
    const besidePi = (skills: typeof library.skill) => Object.fromEntries(Object.entries(skills).map(([key, item]) => [key, key === 'notes' ? { ...item, except: [], applied: {} } : item]));
    assert.deepEqual([besidePi(library.skill), library.skill.notes!.except, library.skill.notes!.applied['pi-cli'] === library.skill.notes!.hash], [besidePi(before.library.skill), [], true]);
    assert.deepEqual([library.agent, library.mcp], [before.library.agent, before.library.mcp]);
    await box.undo(put1);
    assert.deepEqual([await files(join(box.home, '.config/opencode')), await files(box.pi('')), await box.library()], [before.openCode, before.pi, before.library], 'the Undo leaves everything as it was');
  } finally { await box.cleanup(); }
});

test('Put only a skill new in the plugin, its siblings placed in OpenCode, review’s copy there deleted by hand since the last look: only the new skill is written, in Pi; review’s record and OpenCode as they were', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    await rm(join(box.home, '.config/opencode/skills/review'), { recursive: true, force: true });
    const before = { openCode: await files(join(box.home, '.config/opencode')), pi: await files(box.pi('')), review: (await box.library()).skill.review };
    const put1 = await box.only('fresh');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, Object.keys(await files(box.pi(''))).filter(path => !(path in before.pi))], ['installed', ['skills/fresh/SKILL.md']]);
    assert.deepEqual([await files(join(box.home, '.config/opencode')), (await box.library()).skill.review], [before.openCode, before.review], 'no other item of the plugin is brought into line by its pass');
  } finally { await box.cleanup(); }
});

test('Put only maps in Pi where his identical maps is kept out of Pi: it doesn’t land, so nothing changes: no record of globe, the plugin’s other skill, is made, and the plugins record is as it was', async () => {
  const box = await mapsHome(true);
  try {
    await put(join(box.kit, 'skills/globe/SKILL.md'), skill('globe', 'of kit'));
    await applyServers(box.share, box.tools, [{ key: 'maps', on: true, except: ['pi-cli'] }]);
    const record = () => readFile(join(box.home, '.central-knot/plugins.json'), 'utf8').catch(() => '');
    const was = { record: await record(), library: await box.library(), files: await box.toolFiles() };
    const put1 = await box.only('maps', 'mcp');
    assert.deepEqual([put1.done.map(step => [step.report.outcome, step.report.message]), put1.back], [[['held', 'maps: the same as yours, so yours stays.']], []]);
    assert.deepEqual({ record: await record(), library: await box.library(), files: await box.toolFiles() }, was);
  } finally { await box.cleanup(); }
});

test('Put only notes in Pi while OpenCode still holds the version before Central Knot’s (its write was held): Pi gets Central Knot’s, OpenCode keeps its copy byte for byte, through the Undo too', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    await box.turn('keep-out', 'pi-cli');
    const openCodeSkills = join(box.home, '.config/opencode/skills');
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2'));
    await withLock(openCodeSkills, 'dir-readonly', () => box.update());
    const openCode = await files(join(box.home, '.config/opencode')), notes = (await box.library()).skill.notes!;
    assert.deepEqual([openCode['skills/notes/SKILL.md'], notes.applied['opencode-cli'] === notes.hash], [skill('notes'), false], 'OpenCode holds the version before; Central Knot has v2');
    const put1 = await box.only('notes');
    assert.deepEqual([put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), await files(join(box.home, '.config/opencode'))],
      ['installed', skill('notes', 'v2'), openCode]);
    await box.undo(put1);
    assert.deepEqual([await exists(box.pi('skills/notes')), await files(join(box.home, '.config/opencode'))], [false, openCode]);
  } finally { await box.cleanup(); }
});

test('Put only in a home with no plugins record yet: where Pi has its own notes, refused with nothing written, no plugins record made; once Pi’s own is gone, notes goes in and the record is made, ticked for Pi', async () => {
  const box = await kitHome();
  try {
    const record = join(box.home, '.central-knot/plugins.json');
    await rm(record, { force: true });
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Pi’s own'));
    const held = await box.only('notes');
    assert.deepEqual([held.done.map(step => step.report.outcome), await exists(record), await readFile(box.pi('skills/notes/SKILL.md'), 'utf8')], [['held'], false, skill('notes', 'Pi’s own')]);
    await rm(box.pi('skills/notes'), { recursive: true, force: true });
    const put1 = await box.only('notes');
    const kit = JSON.parse(await readFile(record, 'utf8')).plugins.find((entry: { plugin: string }) => entry.plugin === 'kit');
    assert.deepEqual([put1.done.map(step => step.report.outcome), await exists(box.pi('skills/notes/SKILL.md')), kit?.on, kit?.except.includes('pi-cli')], [['installed'], true, true, false]);
  } finally { await box.cleanup(); }
});

test('Put only notes where notes leaves the plugin between the check and the run: the run reads what the check read, can’t keep it, and changes nothing', async () => {
  const box = await kitHome();
  try {
    await box.turn('let-in', 'claude-cli');
    const record = () => readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const was = { record: await record(), library: await box.library(), pi: await files(box.pi('')) };
    const access = box.host.writeAccess;
    box.host.writeAccess = async () => { await rm(join(box.kit, 'skills/notes'), { recursive: true, force: true }); return access(); };
    const put1 = await box.only('notes');
    box.host.writeAccess = access;
    assert.notEqual(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.match(put1.stopped ?? '', /^That could not finish\./, 'the run had notes to keep, as the check read it, and found it gone');
    assert.deepEqual({ record: await record(), library: await box.library(), pi: await files(box.pi('')) }, was, 'the plugins record, the library and Pi as they were');
  } finally { await box.cleanup(); }
});

test('Put only from a marketplace no tool and no list here has, in a home with no plugins record yet: refused, and no plugins record is made', async () => {
  const box = await kitHome();
  try {
    const other = join(box.base, 'elsewhere');
    await market(other);
    await rm(join(box.home, '.central-knot/plugins.json'), { force: true });
    const said = await box.markets.turn(other, 'kit', 'let-in', 'pi-cli', box.home, { kind: 'skill', key: 'notes' });
    assert.deepEqual([said.done, said.stopped, await exists(join(box.home, '.central-knot/plugins.json'))], [[], 'It is no longer listed here, so nothing was changed. Read the page again.', false]);
  } finally { await box.cleanup(); }
});

test('Put only is refused before anything is written: another act, a tool that takes plugins, a kind the tool holds no item of, a name the plugin’s files don’t hold readable', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'antigravity-cli'] });
  try {
    await box.turn('let-in', 'claude-cli');
    const record = () => readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const was = { record: await record(), library: await box.library(), pi: await files(box.pi('')) };
    for (const [why, ask] of [
      ['On, not one tool’s box', () => box.only('notes', 'skill', 'pi-cli', 'on')],
      ['Claude Code takes plugins whole', () => box.only('notes', 'skill', 'claude-cli')],
      ['Antigravity holds no agents', () => box.only('helper', 'agent', 'antigravity-cli')],
      ['no such name in the plugin', () => box.only('nowhere')],
      ['a server that runs from the plugin’s folder is left out', () => box.only('local', 'mcp')],
    ] as const) {
      const said = await ask();
      assert.deepEqual([said.done, typeof said.stopped], [[], 'string'], why);
      assert.deepEqual({ record: await record(), library: await box.library(), pi: await files(box.pi('')) }, was, `${why}: nothing written`);
    }
  } finally { await box.cleanup(); }
});

test('The page’s turn with an item to put alone: one of a skill, an agent or an MCP server by its key (the Library’s key, so an MCP server’s too), on one tool’s let-in; anything else is malformed and nothing runs', async () => {
  const box = await kitHome();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { home: () => ({ home: box.home, actual: true }), read: async () => ({ tools: ['claude-cli', 'pi-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }), dataDir: join(box.base, 'ipc-data'), pickFolder: async () => undefined, openExternal: async () => {} });
    const turn = (what: string, tool: string | null, only: unknown) => handlers.get('plugins:turn')!(box.root, 'kit', what, tool, box.home, only) as Promise<{ stopped?: string }>;
    // Well formed, it reaches the turn: an item the plugin holds goes on to the home's own check (here, a home that can't change);
    // a well-formed key the plugin doesn't hold is the turn's own refusal, not a malformed request.
    for (const only of [undefined, null, { kind: 'skill', key: 'notes' }, { kind: 'mcp', key: 'relay' }, { kind: 'agent', key: 'helper' }]) {
      assert.equal((await turn('let-in', 'pi-cli', only)).stopped, 'Preview only here.', JSON.stringify(only));
    }
    assert.equal((await turn('let-in', 'pi-cli', { kind: 'mcp', key: 'my.server_v2' })).stopped, 'kit has no my.server_v2 that can be read now, so nothing was changed. Read the page again.');
    for (const [what, tool, only] of [['let-in', 'pi-cli', { kind: 'hook', key: 'notes' }], ['let-in', 'pi-cli', { kind: 'skill', key: 'Notes' }], ['let-in', 'pi-cli', { kind: 'skill', key: '' }],
      ['let-in', 'pi-cli', { kind: 'skill', key: 'x'.repeat(301) }], ['let-in', 'pi-cli', { kind: 'skill' }], ['let-in', 'pi-cli', 'notes'], ['on', 'pi-cli', { kind: 'skill', key: 'notes' }],
      ['let-in', null, { kind: 'skill', key: 'notes' }]] as const) {
      assert.equal((await turn(what, tool, only)).stopped, 'That request was malformed, so nothing ran.', JSON.stringify([what, tool, only]));
    }
  } finally { await box.cleanup(); }
});

test('Put only a single skill in OpenCode with Claude Code managed and no plugins.json entry yet: lands in OpenCode, Undo removes it cleanly, and a held collision leaves plugins.json untouched', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    const record = join(box.home, '.central-knot/plugins.json');
    const openSkill = join(box.home, '.config/opencode/skills/notes/SKILL.md');
    await rm(record, { force: true });

    // Held collision (OpenCode already has its own notes): refused, user's copy untouched, plugins.json stays absent.
    await put(openSkill, skill('notes', 'OpenCode’s own'));
    const held = await box.only('notes', 'skill', 'opencode-cli');
    assert.deepEqual([held.done.map(step => step.report.outcome), await exists(record), await readFile(openSkill, 'utf8')],
      [['held'], false, skill('notes', 'OpenCode’s own')]);
    await rm(join(box.home, '.config/opencode/skills/notes'), { recursive: true, force: true });

    // Clean pre-install single-skill placement into OpenCode alongside managed Claude Code: lands in OpenCode, records entry, and Undo removes it cleanly.
    const put1 = await box.only('notes', 'skill', 'opencode-cli');
    assert.deepEqual([put1.done.map(step => `${step.tool}:${step.report.outcome}`), await exists(openSkill), await exists(join(box.home, '.config/opencode/skills/review')), await exists(record)],
      [['opencode-cli:installed'], true, false, true]);
    assert.equal(await readFile(openSkill, 'utf8'), skill('notes', 'notes'));
    const entry = JSON.parse(await readFile(record, 'utf8')).plugins.find((each: { plugin: string }) => each.plugin === 'kit');
    assert.deepEqual([entry?.on, entry?.except.includes('opencode-cli'), entry?.except.includes('claude-cli')], [true, false, true]);

    await box.undo(put1);
    assert.equal(await exists(join(box.home, '.config/opencode/skills/notes')), false, 'Undo removes the skill from OpenCode');
    assert.equal(JSON.parse(await readFile(record, 'utf8')).plugins.some((each: { plugin: string }) => each.plugin === 'kit'), false, 'Undo removes the newly created plugin entry');
  } finally { await box.cleanup(); }
});

// ---------- Put only in a tool that takes plugins, where the plugin isn't installed (pluginrecord.ts PluginEntry `alone`) ----------

/** The plugins record's entry for kit, as on disk (none: undefined). */
const kitEntry = async (box: Awaited<ReturnType<typeof kitHome>>) =>
  (JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8').catch(() => '{"plugins":[]}')) as { plugins: { plugin: string; on: boolean; except: HarnessId[]; alone?: Record<string, string[]> }[] }).plugins.find(each => each.plugin === 'kit');
const ALL_TOOLS: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];

test('Put only notes in Copilot CLI, where kit isn’t installed: notes alone lands in Copilot CLI’s own skills folder and kit isn’t installed; its entry marks notes placed alone there, Off and kept out of every tool whole, so the switch stays Off; a pass keeps it; the Undo takes it out and the entry as it was', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    const copilot = join(box.home, '.copilot'), claude = await files(join(box.home, '.claude'));
    await mkdir(copilot, { recursive: true });
    const before = await files(copilot);
    const put1 = await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual(put1.done.map(step => [step.tool, step.action, step.report.outcome]), [['copilot-cli', 'install-items', 'installed']]);
    assert.deepEqual(box.calls, [], 'no installer ran');
    assert.deepEqual(Object.keys(await files(copilot)).filter(path => !(path in before)), ['skills/notes/SKILL.md'], 'notes alone: no agent, no MCP entry, no sibling');
    assert.deepEqual(await files(join(box.home, '.claude')), claude, 'Claude Code untouched');
    const entry = await kitEntry(box);
    assert.deepEqual([entry?.on, entry?.except, entry?.alone], [false, ALL_TOOLS, { 'copilot-cli': ['skill:notes'] }]);
    await applySkills(box.share, box.tools, []);
    assert.equal(await exists(join(copilot, 'skills/notes/SKILL.md')), true, 'a pass keeps it there');
    const sw = (await box.view()).switches!.kit!;
    assert.deepEqual([sw.entry?.on, sw.tools['copilot-cli']?.has, sw.tools['copilot-cli']?.act], [false, 'none', undefined], 'the whole plugin’s switch stays Off, and Copilot CLI is owed no install');
    await box.undo(put1);
    assert.deepEqual([await files(copilot), await kitEntry(box)], [before, undefined], 'Copilot CLI as it was, and no entry, as before');
  } finally { await box.cleanup(); }
});

test('Put only notes in Copilot CLI where it has a notes of its own: held, naming his; nothing written, no entry', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await put(join(box.home, '.copilot/skills/notes/SKILL.md'), skill('notes', 'Copilot’s own'));
    const before = await files(join(box.home, '.copilot'));
    const put1 = await box.only('notes', 'skill', 'copilot-cli');
    const step = put1.done.find(each => each.tool === 'copilot-cli');
    assert.equal(step?.report.outcome, 'held');
    assert.match(step?.report.message ?? '', /^Copilot CLI has its own notes\./);
    assert.deepEqual([await files(join(box.home, '.copilot')), await kitEntry(box), put1.back], [before, undefined, []]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Copilot CLI where his notes is in the shared skills folder it reads: held, saying so; the shared copy untouched, no entry', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await put(join(box.home, '.agents/skills/notes/SKILL.md'), skill('notes', 'shared'));
    const shared = await files(join(box.home, '.agents'));
    const put1 = await box.only('notes', 'skill', 'copilot-cli');
    const step = put1.done.find(each => each.tool === 'copilot-cli');
    assert.equal(step?.report.outcome, 'held');
    assert.match(step?.report.message ?? '', /shared skills folder/);
    assert.deepEqual([await files(join(box.home, '.agents')), await exists(join(box.home, '.copilot/skills/notes')), await kitEntry(box)], [shared, false, undefined]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Copilot CLI on a home with no Pi, OpenCode or Antigravity: the automatic check and the page’s Update both reach its copy; a copy he kept out stays out', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'changed in the plugin'));
    const due = (await box.markets.pendingUpdates(box.home)).ops.filter(op => op.plugin === 'kit');
    assert.deepEqual(due.map(op => [op.tool, op.action]), [['copilot-cli', 'update-items']], 'the check names Copilot CLI, where notes is placed alone');
    const ran = await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, true);
    assert.deepEqual(ran.reports.map(report => [report.tool, report.outcome]), [['copilot-cli', 'updated']]);
    assert.equal(await readFile(join(box.home, '.copilot/skills/notes/SKILL.md'), 'utf8'), skill('notes', 'changed in the plugin'));
    // Kept out of Copilot CLI by its own switch there: an update leaves it out.
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [...(await box.library()).skill.notes!.except, 'copilot-cli'] }]);
    await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'changed again'));
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, true);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes')), false);
  } finally { await box.cleanup(); }
});

test('Put only notes in Copilot CLI, then kit installed whole there: the mark goes once the install is in, Central Knot’s copy is taken out at once (no pass runs), so only the plugin’s loads; the install’s Undo puts the copy back; an install that fails keeps the mark and the copy', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    await writeFile(join(box.home, 'fail-copilot-cli'), '');
    const failed = await box.turn('let-in', 'copilot-cli');
    assert.equal(failed.done.find(step => step.tool === 'copilot-cli')?.report.outcome, 'failed');
    assert.deepEqual([(await kitEntry(box))?.alone, await exists(standalone)], [{ 'copilot-cli': ['skill:notes'] }, true], 'a failed install: the mark and the copy stay');
    await rm(join(box.home, 'fail-copilot-cli'));
    const whole = await box.turn('let-in', 'copilot-cli');
    assert.equal(whole.done.find(step => step.tool === 'copilot-cli')?.report.outcome, 'installed');
    assert.deepEqual([(await kitEntry(box))?.alone, await exists(standalone), await exists(join(box.home, '.copilot/installed-plugins/team/kit/skills/notes/SKILL.md'))], [undefined, false, true],
      'the plugin’s copy alone: no second notes');
    await box.undo(whole);
    assert.deepEqual([(await kitEntry(box))?.alone, await exists(standalone), await exists(join(box.home, '.copilot/installed-plugins/team/kit'))], [{ 'copilot-cli': ['skill:notes'] }, true, false],
      'its Undo: the plugin out, the mark and Central Knot’s copy back');
  } finally { await box.cleanup(); }
});

test('kit On in Claude Code, notes put alone in Copilot CLI: the plugin’s Off takes notes out of Copilot CLI too, keeping its mark; Off’s Undo puts it back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual([await exists(standalone), (await kitEntry(box))?.on, (await kitEntry(box))?.except.includes('copilot-cli')], [true, true, true]);
    const off = await box.turn('off');
    assert.deepEqual([await exists(standalone), (await kitEntry(box))?.alone], [false, { 'copilot-cli': ['skill:notes'] }]);
    await box.undo(off);
    assert.equal(await exists(standalone), true);
  } finally { await box.cleanup(); }
});

// Off from a tool's own page (PluginTurn `tool-off`: its Plugins tab switch, Instruction hooks' Turn off plugin) turns that tool alone.
/** kit's switch in Claude Code's own settings (enabledPlugins), as kitHome's stand-in writes it: undefined while it was never turned. */
const claudeOn = async (box: Awaited<ReturnType<typeof kitHome>>) =>
  (JSON.parse(await readFile(join(box.home, '.claude/settings.json'), 'utf8').catch(() => '{}')) as { enabledPlugins?: Record<string, boolean> }).enabledPlugins?.['kit@team'];
/** kit installed in Claude Code, the last tool it is in use in, and notes put alone in Codex. */
async function claudeAndCodex() {
  const box = await kitHome({ tools: ['claude-cli', 'codex-cli'] });
  await mkdir(join(box.home, '.codex'), { recursive: true });
  await box.turn('let-in', 'claude-cli');
  await box.only('notes', 'skill', 'codex-cli');
  box.calls.length = 0;
  return box;
}

test('Off from Claude Code’s own page turns its copy off there by its own setting, and nothing else: notes put alone in Codex and the plugins record as they were; its Undo turns it on there alone, writing no record', async () => {
  const box = await claudeAndCodex();
  try {
    // plugins.json is written by a rename (share.ts writeDurably): a write, even of the same bytes, gives it a new inode.
    const written = async () => (await stat(join(box.home, '.central-knot/plugins.json'))).ino;
    const codex = await files(join(box.home, '.codex')), record = await files(join(box.home, '.central-knot')), ino = await written();
    assert.equal(codex['skills/notes/SKILL.md'], skill('notes'), 'notes is in Codex alone');
    const off = await box.turn('tool-off', 'claude-cli');
    assert.deepEqual([box.calls, await claudeOn(box), await files(join(box.home, '.codex')), await files(join(box.home, '.central-knot')), await written()], [['whole kit claude-cli false'], false, codex, record, ino]);
    assert.deepEqual([off.done.map(step => [step.tool, step.action, step.report.outcome]), off.back, off.recorded],
      [[['claude-cli', 'plugin-off', 'plugin-off']], [{ source: box.root, marketName: 'team', plugin: 'kit', tool: 'claude-cli', action: 'plugin-on', toolOff: true }], undefined]);
    await box.undo(off);
    assert.deepEqual([box.calls, await claudeOn(box), await files(join(box.home, '.codex')), await files(join(box.home, '.central-knot')), await written()],
      [['whole kit claude-cli false', 'whole kit claude-cli true'], true, codex, record, ino]);
  } finally { await box.cleanup(); }
});

test('The plugin page’s untick of Claude Code, the last tool kit is in, still turns kit Off and takes notes, put alone in Codex, out with it; its Undo puts it back', async () => {
  const box = await claudeAndCodex();
  try {
    const codex = await files(join(box.home, '.codex'));
    const out = await box.turn('keep-out', 'claude-cli');
    assert.deepEqual([await claudeOn(box), await exists(join(box.home, '.codex/skills/notes')), (await kitEntry(box))?.on], [false, false, false]);
    await box.undo(out);
    assert.deepEqual([await claudeOn(box), await files(join(box.home, '.codex')), (await kitEntry(box))?.on], [true, codex, true]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page, Pi the last tool kit is in: its items leave Pi and turn Off, but notes, put alone in Copilot CLI, stays On there, kept out of Pi; nothing is written outside Pi and Central Knot; its Undo puts Pi back alone', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    box.calls.length = 0;
    const pi = await files(box.pi('')), copilot = await files(join(box.home, '.copilot')), claude = await files(join(box.home, '.claude'));
    assert.deepEqual([pi['skills/notes/SKILL.md'], copilot['skills/notes/SKILL.md']], [skill('notes'), skill('notes')]);
    /** Each skill's On and whether it is kept out of Pi, then of Copilot CLI. */
    const states = async () => Object.fromEntries(Object.values((await box.library()).skill).map(item => [item.key, [item.on, item.except.includes('pi-cli'), item.except.includes('copilot-cli')]]));
    const off = await box.turn('tool-off', 'pi-cli');
    assert.deepEqual(Object.keys(await files(box.pi(''))).filter(path => path.startsWith('skills/')), [], 'none of its items left in Pi');
    assert.deepEqual([await files(join(box.home, '.copilot')), await files(join(box.home, '.claude')), box.calls], [copilot, claude, []]);
    assert.deepEqual([(await kitEntry(box))?.on, await states()], [false, { notes: [true, true, false], review: [false, false, false], tools: [false, false, false] }]);
    await box.undo(off);
    assert.deepEqual([await files(box.pi('')), await files(join(box.home, '.copilot')), await files(join(box.home, '.claude')), box.calls], [pi, copilot, claude, []]);
    assert.deepEqual([(await kitEntry(box))?.on, await states()], [true, { notes: [true, false, false], review: [true, false, false], tools: [true, false, false] }]);
  } finally { await box.cleanup(); }
});

test('After Off from Pi’s own page, the plugin’s On, or Pi’s box ticked, puts every item back in Pi, notes too; its copy alone in Copilot CLI stays', async () => {
  for (const back of ['on', 'let-in'] as const) {
    const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
    try {
      await mkdir(join(box.home, '.copilot'), { recursive: true });
      await box.turn('let-in', 'pi-cli');
      await box.only('notes', 'skill', 'copilot-cli');
      const inPi = async () => Object.keys(await files(box.pi(''))).filter(path => path.startsWith('skills/')).sort();
      const pi = await inPi(), copilot = await files(join(box.home, '.copilot'));
      await box.turn('tool-off', 'pi-cli');
      assert.deepEqual(await inPi(), [], back);
      await box.turn(back, back === 'on' ? undefined : 'pi-cli');
      assert.deepEqual([await inPi(), await files(join(box.home, '.copilot')), box.calls], [pi, copilot, []], back);
    } finally { await box.cleanup(); }
  }
});

test('The plugin’s On after Off from Pi’s own page lets back into Pi only what that Off kept out of it: review, which he turned off in Pi on its own row, stays out; the Off’s Undo leaves no such mark', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await box.only('review', 'skill', 'copilot-cli');
    const review = (await box.library()).skill.review!;
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [...review.except, 'pi-cli'] }]);
    assert.equal(await exists(box.pi('skills/review')), false, 'review off in Pi by its own row');
    const record = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    const undone = await box.turn('tool-off', 'pi-cli');
    await box.undo(undone);
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), record, 'the Undo puts the entry back as it was, with no mark');
    await box.turn('tool-off', 'pi-cli');
    const marks = async () => (JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')) as { plugins: { plugin: string; keptOut?: unknown }[] }).plugins.find(each => each.plugin === 'kit')?.keptOut;
    assert.deepEqual(await marks(), { 'pi-cli': ['skill:notes'] }, 'the Off marks notes alone: review was out of Pi already, tools went Off');
    await box.turn('on');
    assert.equal(await marks(), undefined, 'the On, having let it back, clears the mark');
    const inPi = Object.keys(await files(box.pi(''))).filter(path => path.startsWith('skills/')).sort();
    assert.deepEqual([inPi.includes('skills/notes/SKILL.md'), inPi.includes('skills/tools/SKILL.md'), inPi.includes('skills/review/SKILL.md')], [true, true, false]);
    assert.deepEqual([(await box.library()).skill.review!.except.includes('pi-cli'), await exists(join(box.home, '.copilot/skills/review/SKILL.md'))], [true, true]);
  } finally { await box.cleanup(); }
});

test('After Off from Pi’s own page, Pi given a notes of its own by hand: the plugin’s On leaves that copy his, untouched, and notes kept out of Pi', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await box.turn('tool-off', 'pi-cli');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Mine, written by hand in Pi.'));
    await box.turn('on');
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), notes.on, notes.except.includes('pi-cli'), await exists(box.pi('skills/review/SKILL.md'))],
      [skill('notes', 'Mine, written by hand in Pi.'), true, true, true]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page while Copilot CLI, where notes is put alone, is not managed: notes stays On there, kept out of Pi; once Copilot CLI is managed again, a sync keeps its copy', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    const copilot = await files(join(box.home, '.copilot'));
    box.tools.splice(box.tools.indexOf('copilot-cli'), 1);
    await box.turn('tool-off', 'pi-cli');
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([(await kitEntry(box))?.on, notes.on, notes.except.includes('pi-cli'), notes.except.includes('copilot-cli')], [false, true, true, false]);
    box.tools.push('copilot-cli');
    await applySkills(box.share, box.tools, []);
    assert.deepEqual(await files(join(box.home, '.copilot')), copilot);
  } finally { await box.cleanup(); }
});

test('Off from Claude Code’s own page, and its Undo, in a home with no plugins record yet: neither the Off, its Undo nor the page’s read-only view after each makes one', async () => {
  const box = await kitHome();
  try {
    await box.turn('let-in', 'claude-cli');
    const record = join(box.home, '.central-knot/plugins.json');
    await rm(record);
    box.calls.length = 0;
    const off = await box.turn('tool-off', 'claude-cli');
    await box.markets.view(false, undefined, true);
    assert.deepEqual([off.stopped, box.calls, await claudeOn(box), await exists(record)], [undefined, ['whole kit claude-cli false'], false, false]);
    const undone = await box.markets.undoTurn(box.root, 'kit', off.before ?? null, off.back!, box.home);
    await box.markets.view(false, undefined, true);
    assert.deepEqual([undone.stopped, box.calls, await claudeOn(box), await exists(record)], [undefined, ['whole kit claude-cli false', 'whole kit claude-cli true'], true, false]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page while Claude Code still has kit: Pi kept out and kit On, as the box’s untick does; Claude Code untouched', async () => {
  const box = await kitHome();
  try {
    await box.turn('on');
    box.calls.length = 0;
    const claude = await files(join(box.home, '.claude'));
    await box.turn('tool-off', 'pi-cli');
    assert.deepEqual([await exists(box.pi('skills/notes')), box.calls, await files(join(box.home, '.claude'))], [false, [], claude]);
    assert.deepEqual([(await kitEntry(box))?.on, (await kitEntry(box))?.except], [true, ['pi-cli']]);
    assert.deepEqual(Object.values((await box.library()).skill).map(item => [item.on, item.except]), [[true, ['pi-cli']], [true, ['pi-cli']], [true, ['pi-cli']]]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page where kit is kept out of OpenCode but notes was turned on there by its own row: notes stays On in OpenCode, and the next sync keeps its copy there', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    const notes = (await box.library()).skill.notes!, there = join(box.home, '.config/opencode/skills/notes/SKILL.md');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: notes.except.filter(tool => tool !== 'opencode-cli') }]);
    assert.deepEqual([(await kitEntry(box))?.except.includes('opencode-cli'), await exists(there)], [true, true]);
    await box.turn('tool-off', 'pi-cli');
    const after = (await box.library()).skill.notes!;
    assert.deepEqual([(await kitEntry(box))?.on, after.on, after.except.includes('pi-cli'), after.except.includes('opencode-cli'), await exists(box.pi('skills/notes'))], [false, true, true, false, false]);
    await applySkills(box.share, box.tools, []);
    assert.equal(await readFile(there, 'utf8'), skill('notes'), 'OpenCode’s copy stays through the next sync');
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page, and its Undo, write in Pi alone: review’s copy deleted by hand in OpenCode waits there for the next pass, untouched by either', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('on');
    const opencode = join(box.home, '.config/opencode');
    await rm(join(opencode, 'skills/review'), { recursive: true });
    const there = await files(opencode), states = async () => Object.values((await box.library()).skill).map(item => [item.key, item.on, item.except]);
    const off = await box.turn('tool-off', 'pi-cli');
    assert.deepEqual([await exists(box.pi('skills/notes')), await files(opencode), await states()],
      [false, there, [['notes', true, ['pi-cli']], ['review', true, ['pi-cli']], ['tools', true, ['pi-cli']]]]);
    await box.undo(off);
    assert.deepEqual([await exists(box.pi('skills/notes')), await files(opencode), await states()], [true, there, [['notes', true, []], ['review', true, []], ['tools', true, []]]]);
  } finally { await box.cleanup(); }
});

test('The page’s Off from a tool’s own page names its tool, and its Undo is one step marked as that Off’s, in its one tool; anything else is malformed and nothing runs', async () => {
  const box = await kitHome();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { home: () => ({ home: box.home, actual: true }), read: async () => ({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }), dataDir: join(box.base, 'ipc-data'), pickFolder: async () => undefined, openExternal: async () => {} });
    const turn = (tool: string | null) => handlers.get('plugins:turn')!(box.root, 'kit', 'tool-off', tool, box.home, undefined) as Promise<{ stopped?: string }>;
    assert.deepEqual([(await turn('claude-cli')).stopped, (await turn('pi-cli')).stopped, (await turn(null)).stopped], ['Preview only here.', 'Preview only here.', 'That request was malformed, so nothing ran.']);
    const on = { source: box.root, marketName: 'team', plugin: 'kit', tool: 'claude-cli', action: 'plugin-on', toolOff: true };
    const items = { source: box.root, marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'], toolOff: true };
    const undo = (back: unknown[], before: unknown = null) => handlers.get('plugins:undo-turn')!(box.root, 'kit', before, back, box.home) as Promise<{ stopped?: string }>;
    const state = { kind: 'skill', key: 'notes', on: true, except: ['opencode-cli'] };
    // The entry an Undo puts back may carry what an Off from a tool's own page kept out of a tool that takes no plugins, and nothing else.
    const entry = (keptOut: unknown) => ({ id: 'e1', source: box.root, marketName: 'team', plugin: 'kit', on: false, except: [], keptOut });
    assert.equal((await undo([items], entry({ 'pi-cli': ['skill:notes'] }))).stopped, 'Preview only here.');
    for (const keptOut of [{ 'claude-cli': ['skill:notes'] }, { 'pi-cli': ['notes'] }, { 'pi-cli': 'skill:notes' }]) {
      assert.equal((await undo([items], entry(keptOut))).stopped, 'That request was malformed, so nothing ran.', JSON.stringify(keptOut));
    }
    for (const back of [[on], [items], [{ ...items, items: [state, { ...state, key: 'review', unplaced: true }] }]]) assert.equal((await undo(back)).stopped, 'Preview only here.', JSON.stringify(back));
    // Only what that Off gives back: a plugin-on in a tool that takes plugins, or its items back in one that takes none, each as it was.
    for (const back of [[on, on], [on, { ...on, toolOff: undefined }], [{ ...on, action: 'plugin-off' }], [{ ...on, action: 'install' }], [{ ...on, toolOff: 'yes' }],
      [{ ...items, tools: ['pi-cli', 'opencode-cli'] }], [{ ...items, alone: true }], [{ ...on, tool: 'pi-cli' }], [{ ...items, tool: 'claude-cli', tools: ['claude-cli'] }],
      [{ ...on, keptOff: true }], [{ ...on, deleted: true }], [{ ...items, created: 'made' }], [{ ...items, items: [{ ...state, entry: 'h1' }] }], [{ ...items, items: [{ ...state, placedIn: 'copilot-cli' }] }]]) {
      assert.equal((await undo(back)).stopped, 'That request was malformed, so nothing ran.', JSON.stringify(back));
    }
  } finally { await box.cleanup(); }
});

test('A profile that leaves out notes, put alone in Copilot CLI, takes it out of Copilot CLI; the switch’s Undo puts it back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const side = { live: async () => pluginLive({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView), run: async () => [] };
    const live = await side.live();
    assert.deepEqual(live.find(item => item.name === 'notes')?.copies.map(copy => [copy.tool, copy.on, 'libraryKey' in copy.target && copy.target.libraryKey, copy.way]), [['copilot-cli', true, 'notes', 'switch']]);
    const none = (await saveProfile(box.share, { name: 'None of it', items: [], switchesPluginItems: true })).id!;
    const switched = await switchProfile(box.share, box.tools, none, side);
    assert.equal(await exists(standalone), false, 'out of Copilot CLI');
    const { undoSwitch } = await import('../src/profiles.ts');
    await undoSwitch(box.share, box.tools, switched.event!, side);
    assert.equal(await exists(standalone), true, 'back');
  } finally { await box.cleanup(); }
});

test('Put only the agent helper in Codex, whose plugins can’t give it agents: it lands in Codex’s own agents folder alone', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'codex-cli'] });
  try {
    await mkdir(join(box.home, '.codex'), { recursive: true });
    const put1 = await box.only('helper', 'agent', 'codex-cli');
    assert.deepEqual(put1.done.map(step => [step.tool, step.report.outcome]), [['codex-cli', 'installed']]);
    assert.deepEqual(Object.keys(await files(join(box.home, '.codex'))).filter(path => !path.startsWith('.')).sort(), ['agents/helper.toml']);
    assert.deepEqual((await kitEntry(box))?.alone, { 'codex-cli': ['agent:helper'] });
  } finally { await box.cleanup(); }
});

test('Put only notes in Claude Code where kit isn’t installed: it lands in Claude Code’s own skills folder; with kit installed there it is refused, nothing written', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    const put1 = await box.only('notes', 'skill', 'claude-cli');
    assert.deepEqual([put1.done.map(step => [step.tool, step.report.outcome]), await exists(join(box.home, '.claude/skills/notes/SKILL.md')), box.calls], [[['claude-cli', 'installed']], true, []]);
    await box.undo(put1);
    await box.turn('let-in', 'claude-cli');
    const record = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), skills = await files(join(box.home, '.claude/skills'));
    const refused = await box.only('notes', 'skill', 'claude-cli');
    assert.deepEqual([refused.done, typeof refused.stopped, await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), await files(join(box.home, '.claude/skills'))], [[], 'string', record, skills]);
  } finally { await box.cleanup(); }
});

test('notes put alone in Copilot CLI, then Off, then put alone in Claude Code: it turns On in Claude Code alone, never back in Copilot CLI; History’s Undo of that On turns it Off with its earlier keep-outs', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [] }]);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes')), false);
    await box.only('notes', 'skill', 'claude-cli');
    await applySkills(box.share, box.tools, []);
    const notes = (await box.library()).skill.notes!;
    assert.deepEqual([await exists(join(box.home, '.claude/skills/notes/SKILL.md')), await exists(join(box.home, '.copilot/skills/notes')), notes.except.includes('copilot-cli')], [true, false, true]);
    const on = (await readHistory(box.share)).filter(event => event.key === 'notes' && event.kind === 'on').at(-1)!;
    assert.deepEqual(libraryAction(on, notes, { managed: box.tools, pending: [], linked: true })?.change, { key: 'notes', on: false, except: [] });
  } finally { await box.cleanup(); }
});

test('The page’s Undo of Put only in Copilot CLI: its items-back step names Copilot CLI alone; one naming a tool twice, or a Put only’s naming two, is malformed', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, box.host);
    const put1 = await handlers.get('plugins:turn')!(box.root, 'kit', 'let-in', 'copilot-cli', box.home, { kind: 'skill', key: 'notes' }) as Awaited<ReturnType<typeof box.only>>;
    const undo = (back: unknown) => handlers.get('plugins:undo-turn')!(box.root, 'kit', put1.before, back, box.home) as Promise<{ stopped?: string }>;
    const step = put1.back![0]!;
    assert.deepEqual([step.tool, step.tools, step.alone], ['copilot-cli', ['copilot-cli'], true]);
    assert.equal((await undo([{ ...step, alone: undefined, tools: ['copilot-cli', 'copilot-cli'] }])).stopped, 'That request was malformed, so nothing ran.');
    assert.equal((await undo([{ ...step, tools: ['copilot-cli', 'claude-cli'] }])).stopped, 'That request was malformed, so nothing ran.');
    assert.equal((await undo(put1.back)).stopped, undefined);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes')), false);
  } finally { await box.cleanup(); }
});

test('kit On everywhere, its Copilot CLI install failed: Put only notes there keeps kit out of Copilot CLI whole, so nothing installs it there afterwards, and notes is there alone', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await writeFile(join(box.home, 'fail-copilot-cli'), '');
    await box.turn('on');
    await rm(join(box.home, 'fail-copilot-cli'));
    assert.deepEqual([(await kitEntry(box))?.on, (await kitEntry(box))?.except], [true, []], 'On, wanted in Copilot CLI, not there');
    const calls = box.calls.length;
    await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual([box.calls.length, (await kitEntry(box))?.except, (await box.view()).switches!.kit!.tools['copilot-cli']?.act], [calls, ['copilot-cli'], undefined]);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), true);
  } finally { await box.cleanup(); }
});

test('notes put alone in Pi and in Copilot CLI, a profile for Copilot CLI alone that leaves it out: out of Copilot CLI, kept in Pi; the switch’s Undo lets it into Copilot CLI again', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual([await exists(standalone), await exists(box.pi('skills/notes/SKILL.md'))], [true, true]);
    const side = { live: async () => pluginLive({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView), run: async () => [] };
    const copilotOnly = (await saveProfile(box.share, { name: 'Copilot CLI', items: [], switchesPluginItems: true, tools: ['copilot-cli'] })).id!;
    const switched = await switchProfile(box.share, box.tools, copilotOnly, side);
    assert.deepEqual([await exists(standalone), await exists(box.pi('skills/notes/SKILL.md')), (await box.library()).skill.notes!.except.includes('copilot-cli')], [false, true, true]);
    const { undoSwitch } = await import('../src/profiles.ts');
    await undoSwitch(box.share, box.tools, switched.event!, side);
    assert.deepEqual([await exists(standalone), (await box.library()).skill.notes!.except.includes('copilot-cli')], [true, false]);
  } finally { await box.cleanup(); }
});

// ---------- Placed alone: Undo, a changed copy, an install that isn't whole, promotion's checks, profiles (the review's list) ----------

/** The plugins record's file, read as written. */
const recordText = (box: Awaited<ReturnType<typeof kitHome>>) => readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');

test('notes put alone in Pi, then in Copilot CLI, where it is On and wanted but was held: the click has an Undo, which takes out Copilot CLI’s copy alone; Pi’s copy and notes as Pi’s Put only left them', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes');
    const notes = (await box.library()).skill.notes!, pi = await files(box.pi(''));
    const put1 = await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual([await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), put1.back?.length], [true, 1], 'there, with a step for its Undo');
    await box.undo(put1);
    const now = (await box.library()).skill.notes!;
    assert.deepEqual([await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), await files(box.pi('')), [now.on, now.except], (await kitEntry(box))?.alone],
      [false, pi, [notes.on, notes.except], undefined]);
  } finally { await box.cleanup(); }
});

test('notes put alone in Copilot CLI, then in Codex: the Undo takes out Codex’s copy alone, Copilot CLI’s staying, its mark too', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'codex-cli'] });
  try {
    for (const folder of ['.copilot', '.codex']) await mkdir(join(box.home, folder), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const notes = (await box.library()).skill.notes!, copilot = await files(join(box.home, '.copilot'));
    const put1 = await box.only('notes', 'skill', 'codex-cli');
    assert.equal(await exists(join(box.home, '.codex/skills/notes/SKILL.md')), true);
    await box.undo(put1);
    const now = (await box.library()).skill.notes!;
    assert.deepEqual([await exists(join(box.home, '.codex/skills/notes/SKILL.md')), await files(join(box.home, '.copilot')), [now.on, now.except], (await kitEntry(box))?.alone],
      [false, copilot, [notes.on, notes.except], { 'copilot-cli': ['skill:notes'] }]);
  } finally { await box.cleanup(); }
});

for (const [how, before] of [['no entry before it', async () => {}], ['an entry before it (kit installed in Claude Code)', (box: Awaited<ReturnType<typeof kitHome>>) => box.turn('let-in', 'claude-cli')]] as const) {
  test(`Put only notes in Copilot CLI with ${how}, then his edit to its copy there: the Undo keeps his copy, says so, and lets notes go`, async () => {
    const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
    try {
      await mkdir(join(box.home, '.copilot'), { recursive: true });
      await before(box);
      const put1 = await box.only('notes', 'skill', 'copilot-cli'), copy = join(box.home, '.copilot/skills/notes/SKILL.md');
      await writeFile(copy, skill('notes', 'his edit'));
      const undone = await box.undo(put1), step = undone.done.find(each => each.tool === 'copilot-cli');
      assert.deepEqual([await readFile(copy, 'utf8'), step?.report.outcome, (await box.library()).skill.notes?.source], [skill('notes', 'his edit'), 'held', undefined]);
      assert.match(step?.report.message ?? '', /notes: .*changed .*Copilot CLI/);
    } finally { await box.cleanup(); }
  });
}

test('notes put alone in Copilot CLI, then an install of kit there that half happened (listed, its files not there): a pass keeps Central Knot’s copy; a new Put only there is refused, saying it can’t be confirmed', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    await put(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [{ name: 'kit', marketplace: 'team', version: '1.0.0', cache_path: join(box.home, '.copilot/installed-plugins/team/kit'), enabled: true }] }));
    await applySkills(box.share, box.tools, []);
    assert.equal(await readFile(join(box.home, '.copilot/skills/notes/SKILL.md'), 'utf8'), skill('notes'), 'the only working copy stays');
    const refused = await box.only('review', 'skill', 'copilot-cli');
    assert.equal(refused.done.length, 0);
    assert.doesNotMatch(refused.stopped ?? '', /has kit installed/);
    assert.match(refused.stopped ?? '', /Copilot CLI/);
  } finally { await box.cleanup(); }
});

test('kit installed in Copilot CLI while the skills record can’t be read: notes’ mark stays, both copies said; the next pass takes Central Knot’s out once the record is back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const record = join(box.home, '.central-knot/skills.json'), text = await readFile(record, 'utf8');
    await writeFile(record, '{ not json');
    const whole = await box.turn('let-in', 'copilot-cli');
    const step = whole.done.find(each => each.tool === 'copilot-cli' && each.action === 'install');
    assert.deepEqual([step?.report.outcome, (await kitEntry(box))?.alone, await exists(join(box.home, '.copilot/skills/notes/SKILL.md'))], ['installed', { 'copilot-cli': ['skill:notes'] }, true]);
    assert.match(step?.report.notes?.join(' ') ?? '', /notes/);
    await writeFile(record, text);
    await applySkills(box.share, box.tools, []);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), false);
  } finally { await box.cleanup(); }
});

test('An install of kit in Copilot CLI by the plugins’ own install (the automatic updates, the page): notes’ mark goes, and Central Knot’s copy with it', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const ran = await box.markets.install(box.root, 'team', 'kit', ['copilot-cli'], box.home);
    assert.deepEqual([ran.reports.map(report => report.outcome), (await kitEntry(box))?.alone, await exists(join(box.home, '.copilot/skills/notes/SKILL.md'))], [['installed'], undefined, false]);
  } finally { await box.cleanup(); }
});

test('The install’s Undo while Copilot CLI’s skills folder can’t be written: uninstalled, but notes not back is said, and its step stays; Undo the rest puts it back', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const whole = await box.turn('let-in', 'copilot-cli');
    const undone = await withLock(join(box.home, '.copilot/skills'), 'dir-readonly', () => box.undo(whole));
    const step = undone.done.find(each => each.tool === 'copilot-cli' && each.action === 'remove');
    assert.deepEqual([step?.report.outcome, await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), notUndone(whole.back!, undone.done).length], ['failed', false, 1]);
    await box.markets.undoTurn(box.root, 'kit', whole.before!, notUndone(whole.back!, undone.done), box.home);
    assert.equal(await exists(join(box.home, '.copilot/skills/notes/SKILL.md')), true);
  } finally { await box.cleanup(); }
});

test('kit placed in Pi alone, notes put alone in Copilot CLI: unticking Pi, its last tool, turns kit Off, notes out of Copilot CLI too, named in the result; its Undo puts both back', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    const out = await box.turn('keep-out', 'pi-cli');
    assert.deepEqual([(await kitEntry(box))?.on, await exists(standalone), await exists(box.pi('skills/notes/SKILL.md')), out.done.map(step => step.tool).sort()], [false, false, false, ['copilot-cli', 'pi-cli']]);
    await box.undo(out);
    assert.deepEqual([await exists(standalone), await exists(box.pi('skills/notes/SKILL.md'))], [true, true]);
  } finally { await box.cleanup(); }
});

test('notes put alone in Pi and in Copilot CLI, then Off: a profile for Copilot CLI alone that ticks it turns it on in Copilot CLI alone, never Pi; its Undo leaves it in neither', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    const standalone = join(box.home, '.copilot/skills/notes/SKILL.md');
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes');
    await box.only('notes', 'skill', 'copilot-cli');
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [] }]);
    const side = { live: async () => pluginLive({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView), run: async () => [] };
    const copilotOnly = (await saveProfile(box.share, { name: 'Copilot CLI', items: ['plugin:skill:kit@team/notes'], switchesPluginItems: true, tools: ['copilot-cli'] })).id!;
    const switched = await switchProfile(box.share, box.tools, copilotOnly, side);
    assert.deepEqual([await exists(standalone), await exists(box.pi('skills/notes/SKILL.md'))], [true, false]);
    const { undoSwitch } = await import('../src/profiles.ts');
    await undoSwitch(box.share, box.tools, switched.event!, side);
    assert.deepEqual([await exists(standalone), await exists(box.pi('skills/notes/SKILL.md'))], [false, false]);
  } finally { await box.cleanup(); }
});

test('notes put alone in Copilot CLI, then kit installed there by hand: a profile sees one copy of notes in Copilot CLI, the plugin’s, never Central Knot’s beside it', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const installed = { tool: 'copilot-cli', plugin: 'kit', marketName: 'team', source: box.root, version: '1.0.0', listed: true, items: [{ kind: 'skill', name: 'notes', description: '' }] };
    const live = pluginLive({ pluginItems: [installed], profiles: await readProfiles(box.home), skills: await skillsView(box.share, box.tools), mcp: await serversView(box.share, box.tools), agents: await agentsView(box.share, box.tools) } as unknown as HomeView);
    assert.deepEqual(live.find(item => item.name === 'notes')?.copies.map(copy => [copy.tool, 'libraryKey' in copy.target]), [['copilot-cli', false]]);
  } finally { await box.cleanup(); }
});

test('Put only in Copilot CLI with kit On and Copilot CLI kept out already: the entry’s keep-outs stay as written, in their order', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    const path = join(box.home, '.central-knot/plugins.json'), now = JSON.parse(await recordText(box));
    const except: HarnessId[] = ['opencode-cli', 'copilot-cli', 'pi-cli', 'codex-cli', 'antigravity-cli'];
    await writeFile(path, `${JSON.stringify({ ...now, plugins: now.plugins.map((entry: { plugin: string }) => ({ ...entry, except })) }, null, 2)}\n`);
    await box.only('notes', 'skill', 'copilot-cli');
    assert.deepEqual((await kitEntry(box))?.except, except);
  } finally { await box.cleanup(); }
});

test('The page’s Undo of a turn, checked slot by slot: a hole in its steps, items or keep-outs, a Put only’s step naming no tools, an entry whose marks aren’t a plain record or hold a hole or a blank key: malformed, nothing runs', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, box.host);
    const put1 = await box.only('notes', 'skill', 'copilot-cli'), step = put1.back![0]!, entry = { ...(await kitEntry(box))!, id: 'kit-id', source: box.root, marketName: 'team' };
    const undo = (before: unknown, back: unknown) => handlers.get('plugins:undo-turn')!(box.root, 'kit', before, back, box.home) as Promise<{ stopped?: string }>;
    // eslint-disable-next-line no-sparse-arrays
    const holed = <T>(first: T): T[] => [first, , ] as T[];
    for (const [why, before, back] of [
      ['a hole in its steps', null, holed(step)],
      ['a hole in its items', null, [{ ...step, items: holed(step.items![0]!) }]],
      ['a hole in an item’s keep-outs', null, [{ ...step, items: [{ ...step.items![0]!, except: holed('pi-cli') }] }]],
      ['a Put only’s step naming no tools', null, [{ ...step, tools: undefined }]],
      ['marks that aren’t a plain record', { ...entry, alone: new Date() }, [step]],
      ['a hole in a tool’s marks', { ...entry, alone: { 'copilot-cli': holed('skill:notes') } }, [step]],
      ['a blank key', { ...entry, alone: { 'copilot-cli': ['skill:  '] } }, [step]],
      ['a hole in the entry’s keep-outs', { ...entry, except: holed('pi-cli') }, [step]],
    ] as const) assert.equal((await undo(before, back)).stopped, 'That request was malformed, so nothing ran.', why);
  } finally { await box.cleanup(); }
});

test('notes put alone in Pi, then Put only notes in Copilot CLI while its skills folder can’t be written: nothing lands, nothing to undo, and notes keeps its keep-outs exactly as before', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot/skills'), { recursive: true });
    await box.only('notes');
    const notes = (await box.library()).skill.notes!;
    const put1 = await withLock(join(box.home, '.copilot/skills'), 'dir-readonly', () => box.only('notes', 'skill', 'copilot-cli'));
    const now = (await box.library()).skill.notes!;
    assert.deepEqual([put1.back, await exists(join(box.home, '.copilot/skills/notes')), [now.on, now.except], (await kitEntry(box))?.alone], [[], false, [notes.on, notes.except], undefined]);
  } finally { await box.cleanup(); }
});

test('Put only notes in Copilot CLI twice: the second, where it is already, gives no Undo that would take out the first’s copy', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.only('notes', 'skill', 'copilot-cli');
    const again = await box.only('notes', 'skill', 'copilot-cli');
    if (again.back?.length) await box.undo(again);
    assert.deepEqual([again.back ?? [], await exists(join(box.home, '.copilot/skills/notes/SKILL.md'))], [[], true]);
  } finally { await box.cleanup(); }
});

test('The page’s Undo with an entry whose marks for a tool aren’t a list (null): malformed, nothing runs, nothing thrown', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, box.host);
    const put1 = await box.only('notes', 'skill', 'copilot-cli'), entry = { ...(await kitEntry(box))!, id: 'kit-id', source: box.root, marketName: 'team' };
    const said = await (handlers.get('plugins:undo-turn')!(box.root, 'kit', { ...entry, alone: { 'copilot-cli': null } }, put1.back, box.home) as Promise<{ stopped?: string }>);
    assert.equal(said.stopped, 'That request was malformed, so nothing ran.');
  } finally { await box.cleanup(); }
});

test('Owned standalone native item On elsewhere, kept out of Copilot CLI with a direct local copy there projects clash: own (and omits it when Off or unowned)', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    // Put notes alone in Copilot CLI and in Pi, then keep it out of Copilot CLI and place a personal local copy in Copilot CLI.
    await box.only('notes', 'skill', 'copilot-cli');
    await box.only('notes', 'skill', 'pi-cli');
    const before = (await box.library()).skill.notes!;
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [...new Set([...before.except, 'copilot-cli' as const])] }]);
    await put(join(box.home, '.copilot/skills/notes/SKILL.md'), skill('notes', 'his personal copy in copilot'));
    const clashes = (await box.view()).items?.kit?.clashes ?? [];
    assert.ok(clashes.some(c => c.tool === 'copilot-cli' && c.kind === 'skill' && c.key === 'notes' && c.clash === 'own'), 'owned standalone native clash projects clash: own');
    assert.equal(clashes.some(c => c.tool === 'claude-cli'), false, 'unowned native tool never projects clash: own');
    // Globally Off omits the native own-copy clash so no implicit takeover is offered.
    await applySkills(box.share, box.tools, [{ key: 'notes', on: false, except: [] }]);
    const offClashes = (await box.view()).items?.kit?.clashes ?? [];
    assert.equal(offClashes.some(c => c.tool === 'copilot-cli' && c.key === 'notes'), false, 'globally Off omits native own-copy clash');
  } finally { await box.cleanup(); }
});

/** Seeds legacy pre-W23 `stagedByPutOnly: true` sibling rows for backward-compatibility tests. */
async function seedLegacyStaged(box: Awaited<ReturnType<typeof kitHome>>) {
  const entry = (JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')) as { plugins: PluginEntry[] }).plugins.find(e => e.plugin === 'kit')!;
  const reads = await readPlugin(await pluginFiles(box.kit, { name: 'kit', source: './plugins/kit' }, box.root), entry, new Date().toISOString(), new Set([entry.id]), ALL_ITEM_TOOLS, []);
  for (const [read, apply] of [
    [reads.find(r => r.kind === 'skill')!, applySkills],
    [reads.find(r => r.kind === 'agent')!, applyAgents],
    [reads.find(r => r.kind === 'mcp')!, applyServers],
  ] as const) {
    const names = new Map([...read.names].filter(([key]) => key !== 'notes'));
    await apply(box.share, box.tools, [], { source: { ...read, whole: false, names, stagedByPutOnly: true } as never, only: new Set() });
  }
}

test('Legacy stagedByPutOnly rows project onto itemsView; background refresh and refused placement keep it; confirmed placement or deliberate Library action clears it permanently', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    // Install kit whole in Claude Code first so kit is On (exact Walk 11 collision: fresh siblings arrive On with except covering all item-only tools).
    await box.turn('let-in', 'claude-cli');
    const putNotes = await box.only('notes', 'skill', 'copilot-cli');
    assert.equal(putNotes.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'installed');
    assert.equal((await box.library()).skill.review, undefined, 'W23 Put only no longer stages fresh siblings');
    await seedLegacyStaged(box);

    // Fresh siblings (review, tools, helper, relay) carry stagedByPutOnly: true on disk and in itemsView; target notes does NOT.
    const lib0 = await box.library();
    assert.equal(lib0.skill.notes?.stagedByPutOnly, undefined, 'target item placed by Put only is never stagedByPutOnly');
    assert.equal(lib0.skill.review?.stagedByPutOnly, true, 'fresh sibling skill review gets stagedByPutOnly: true');
    assert.equal(lib0.skill.tools?.stagedByPutOnly, true, 'fresh sibling skill tools gets stagedByPutOnly: true');
    assert.equal(lib0.agent.helper?.stagedByPutOnly, true, 'fresh sibling agent helper gets stagedByPutOnly: true');
    assert.equal(lib0.mcp.relay?.stagedByPutOnly, true, 'fresh sibling mcp relay gets stagedByPutOnly: true');
    assert.equal(isLibraryItem(lib0.skill.review), true, 'isLibraryItem accepts stagedByPutOnly: true');
    assert.equal(isLibraryItem({ ...lib0.skill.review!, stagedByPutOnly: false }), false, 'isLibraryItem rejects non-true stagedByPutOnly');

    const lineOf = async (kind: ItemKind, key: string) => (await box.view()).items?.kit?.lines.find(l => l.kind === kind && l.key === key);
    assert.equal((await lineOf('skill', 'notes'))?.stagedByPutOnly, undefined);
    assert.equal((await lineOf('skill', 'review'))?.stagedByPutOnly, true);
    assert.equal((await lineOf('skill', 'tools'))?.stagedByPutOnly, true);
    assert.equal((await lineOf('agent', 'helper'))?.stagedByPutOnly, true);

    // 1. Background source refresh / plugin update of an untouched sibling does NOT clear stagedByPutOnly.
    await put(join(box.kit, 'extra/tools/SKILL.md'), skill('tools', 'updated upstream while staged'));
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, false);
    assert.equal((await box.library()).skill.tools?.stagedByPutOnly, true, 'background source update does not clear stagedByPutOnly');
    assert.equal((await lineOf('skill', 'tools'))?.stagedByPutOnly, true);

    // 2. Refused placement (Pi own copy; and read-only Copilot skills dir) does NOT clear stagedByPutOnly.
    await put(box.pi('skills/review/SKILL.md'), skill('review', 'Pi own copy'));
    const refusedPi = await box.only('review', 'skill', 'pi-cli');
    assert.equal(refusedPi.done.find(s => s.tool === 'pi-cli')?.report.outcome, 'held');
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'refused item-only Put only does not clear stagedByPutOnly');
    await rm(box.pi('skills/review'), { recursive: true, force: true });
    if (!lockSkip) {
      const refusedCop = await withLock(join(box.home, '.copilot/skills'), 'dir-readonly', () => box.only('review', 'skill', 'copilot-cli'));
      assert.equal(refusedCop.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'held');
      assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'refused standalone write does not clear stagedByPutOnly');
    }

    // 3. Confirmed item-only placement of review in Pi clears stagedByPutOnly; subsequent keep-out in Pi (restoring original except) does NOT re-set it.
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: ['opencode-cli', 'antigravity-cli'] }]);
    assert.equal(await exists(box.pi('skills/review/SKILL.md')), true);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, undefined, 'confirmed item-only placement clears stagedByPutOnly');
    assert.equal((await lineOf('skill', 'review'))?.stagedByPutOnly, undefined);
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [...ALL_ITEM_TOOLS] }]);
    assert.equal(await exists(box.pi('skills/review')), false);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, undefined, 'subsequent keep-out does not re-hide previously placed item');

    // 4. Confirmed standalone placement of tools in Copilot CLI clears stagedByPutOnly; Undo of that placement does NOT re-set it.
    const putTools = await box.only('tools', 'skill', 'copilot-cli');
    assert.equal(putTools.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'installed');
    assert.equal((await box.library()).skill.tools?.stagedByPutOnly, undefined, 'confirmed standalone placement clears stagedByPutOnly');
    await box.undo(putTools);
    assert.equal(await exists(join(box.home, '.copilot/skills/tools')), false);
    assert.equal((await box.library()).skill.tools?.stagedByPutOnly, undefined, 'Undo of confirmed standalone placement does not re-hide item');

    // 5. Deliberate Library actions (turning helper Off in Library; deleting + explicitly restoring relay) clear stagedByPutOnly.
    await applyAgents(box.share, box.tools, [{ key: 'helper', on: false, except: [...ALL_ITEM_TOOLS] }]);
    assert.equal((await box.library()).agent.helper?.stagedByPutOnly, undefined, 'deliberate Library Off clears stagedByPutOnly');
    await applyServers(box.share, box.tools, [{ key: 'relay', on: true, except: [...ALL_ITEM_TOOLS], deleted: true }]);
    await applyServers(box.share, box.tools, [{ key: 'relay', on: true, except: [...ALL_ITEM_TOOLS], deleted: false }]);
    assert.equal((await box.library()).mcp.relay?.stagedByPutOnly, undefined, 'explicit Restore clears stagedByPutOnly');
  } finally { await box.cleanup(); }
});

test('stagedByPutOnly stays set across automatic upstream drop and return (same or updated content) and on synthesized removed lines', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await seedLegacyStaged(box);
    const lineOf = async (key: string) => (await box.view()).items?.kit?.lines.find(l => l.kind === 'skill' && l.key === key);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true);

    // 1. Upstream removes review; background refresh drops it while preserving stagedByPutOnly and projecting it onto the removed row.
    await rm(join(box.kit, 'skills/review'), { recursive: true, force: true });
    assert.equal((await lineOf('review'))?.state, 'going');
    assert.equal((await lineOf('review'))?.stagedByPutOnly, true);
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, false);
    const dropped = (await box.library()).skill.review!;
    assert.equal(dropped.on, false);
    assert.equal(dropped.source, undefined);
    assert.equal(dropped.stagedByPutOnly, true, 'automatic source drop preserves stagedByPutOnly');
    assert.deepEqual(
      { state: (await lineOf('review'))?.state, staged: (await lineOf('review'))?.stagedByPutOnly },
      { state: 'removed', staged: true },
      'synthesized removed line carries stagedByPutOnly: true',
    );

    // 2. Upstream restores review with the same content; relink refresh preserves stagedByPutOnly on disk and in itemsView.
    await put(join(box.kit, 'skills/review/SKILL.md'), skill('review'));
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, false);
    assert.ok((await box.library()).skill.review?.source, 'review relinked to plugin');
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'automatic relink (same hash) preserves stagedByPutOnly');
    assert.deepEqual(
      { state: (await lineOf('review'))?.state, staged: (await lineOf('review'))?.stagedByPutOnly },
      { state: 'linked', staged: true },
    );

    // 3. Upstream removes review again, then restores it with updated content; drop + relink update both preserve stagedByPutOnly.
    await rm(join(box.kit, 'skills/review'), { recursive: true, force: true });
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, false);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true);
    await put(join(box.kit, 'skills/review/SKILL.md'), skill('review', 'v2 after return'));
    assert.equal((await lineOf('review'))?.state, 'update');
    assert.equal((await lineOf('review'))?.stagedByPutOnly, true);
    await box.markets.items(box.root, 'team', 'kit', ['copilot-cli'], box.home, false, false);
    assert.ok((await box.library()).skill.review?.source, 'review relinked with updated content');
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'automatic relink update preserves stagedByPutOnly');
    assert.equal((await lineOf('review'))?.stagedByPutOnly, true);
  } finally { await box.cleanup(); }
});

test('Accepted deliberate Library On clears stagedByPutOnly even with 0 file writes, while plugin-wide Off/Undo and refused clicks preserve it', async () => {
  // Case A: plugin-wide Off leaves staged sibling Off with stagedByPutOnly; stale click keeps it; deliberate Library On with 0 writes clears it.
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await seedLegacyStaged(box);
    await box.turn('off');
    assert.equal((await box.library()).agent.helper?.on, false);
    assert.equal((await box.library()).agent.helper?.stagedByPutOnly, true, 'plugin-wide Off preserves stagedByPutOnly');
    // Stale Library click is refused and preserves stagedByPutOnly.
    const refused = await applyAgents(box.share, box.tools, [{ key: 'helper', on: true, except: [...ALL_ITEM_TOOLS], seenOn: true }]);
    assert.equal(refused.results.find(r => r.item === 'helper')?.outcome, 'held');
    assert.equal((await box.library()).agent.helper?.stagedByPutOnly, true, 'refused stale Library On preserves stagedByPutOnly');
    // Accepted deliberate Library On with all item-only tools excluded writes 0 files, logs History, and clears stagedByPutOnly.
    const accepted = await applyAgents(box.share, box.tools, [{ key: 'helper', on: true, except: [...ALL_ITEM_TOOLS] }]);
    assert.equal(accepted.writes, 0);
    assert.equal(accepted.made?.length, 1);
    assert.equal((await box.library()).agent.helper?.on, true);
    assert.equal((await box.library()).agent.helper?.stagedByPutOnly, undefined, 'deliberate Library On with 0 writes clears stagedByPutOnly');
    assert.equal((await box.view()).items?.kit?.lines.find(l => l.kind === 'agent' && l.key === 'helper')?.stagedByPutOnly, undefined);
  } finally { await box.cleanup(); }

  // Case B: Legacy staged sibling turned Off by plugin-wide Off preserves stagedByPutOnly; deliberate Library On with 0 writes clears it.
  const box2 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box2.home, '.copilot'), { recursive: true });
    await box2.turn('let-in', 'claude-cli');
    await box2.only('notes', 'skill', 'copilot-cli');
    await seedLegacyStaged(box2);
    await box2.turn('off');
    assert.equal((await box2.library()).skill.tools?.on, false);
    assert.equal((await box2.library()).skill.tools?.stagedByPutOnly, true, 'legacy staged sibling preserves stagedByPutOnly when turned Off');
    const onAgain = await applySkills(box2.share, box2.tools, [{ key: 'tools', on: true, except: [...ALL_ITEM_TOOLS] }]);
    assert.equal(onAgain.writes, 0);
    assert.equal(onAgain.made?.length, 1);
    assert.equal((await box2.library()).skill.tools?.stagedByPutOnly, undefined, 'deliberate Library On with 0 writes clears stagedByPutOnly');
  } finally { await box2.cleanup(); }
});

test('Library Take over clears stagedByPutOnly on success even with 0 tool writes and preserves it on refusal', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await seedLegacyStaged(box);
    const sharedDir = join(box.home, '.agents/skills/review');
    await put(join(sharedDir, 'SKILL.md'), skill('review', 'shared copy kept out of Pi'));
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true);
    assert.equal((await box.library()).skill.tools?.stagedByPutOnly, true);

    // Refused Take over (no takeable copy; unmanaged tool; and read-only shared dir failing removal) all preserve stagedByPutOnly.
    assert.ok((await takeOver(box.share, box.tools, 'tools', 'pi-cli')).stopped);
    assert.equal((await box.library()).skill.tools?.stagedByPutOnly, true, 'refused Take over (no copy) preserves stagedByPutOnly');
    assert.ok((await takeOver(box.share, ['claude-cli'], 'review', 'pi-cli')).stopped);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'refused Take over (unmanaged tool) preserves stagedByPutOnly');
    if (!lockSkip) {
      const locked = await withLock(join(box.home, '.agents/skills'), 'dir-readonly', () => takeOver(box.share, box.tools, 'review', 'pi-cli'));
      assert.ok(locked.stopped, 'read-only shared folder refuses Take over');
      assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'refused Take over (removeFolder error) preserves stagedByPutOnly');
    }

    // Successful Take over of shared copy while Pi stays in except writes 0 tool copies and clears stagedByPutOnly permanently.
    const took = await takeOver(box.share, box.tools, 'review', 'pi-cli');
    assert.equal(took.stopped, undefined);
    assert.equal(took.writes, 0);
    assert.equal(await exists(sharedDir), false);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, undefined, 'successful Take over with 0 tool writes clears stagedByPutOnly');
    assert.equal((await box.view()).items?.kit?.lines.find(l => l.kind === 'skill' && l.key === 'review')?.stagedByPutOnly, undefined);
  } finally { await box.cleanup(); }
});

test('Accepted per-tool Library inHarness switch clears stagedByPutOnly even with 0 writes (shared copy in Pi), while no-op clicks preserve it', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.copilot'), { recursive: true });
    await box.turn('let-in', 'claude-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    await seedLegacyStaged(box);
    await put(join(box.home, '.agents/skills/review/SKILL.md'), skill('review', 'shared copy read by Pi'));
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true);

    // No-op Library change (same on + same except) preserves stagedByPutOnly.
    await applySkills(box.share, box.tools, [{ key: 'review', on: true, except: [...ALL_ITEM_TOOLS] }]);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, true, 'no-op Library change preserves stagedByPutOnly');

    // Enabling Pi via the Library row's rowClicks.inHarness removes Pi from except, logs History, writes 0 files (shared copy), and clears stagedByPutOnly.
    const view = await skillsView(box.share, box.tools);
    const row = view.items.find(each => each.key === 'review')!;
    const item = view.library.review!;
    const done = await applySkills(box.share, box.tools, [rowClicks.inHarness(row, item, 'pi-cli', false)]);
    assert.equal(done.stopped, undefined);
    assert.equal(done.writes, 0);
    assert.equal(done.results.filter(r => r.outcome === 'held').length, 0);
    assert.equal(done.made?.length, 1);
    assert.equal((await box.library()).skill.review?.except.includes('pi-cli'), false);
    assert.equal((await box.library()).skill.review?.stagedByPutOnly, undefined, 'accepted 0-write per-tool Library switch clears stagedByPutOnly');
    assert.equal((await box.view()).items?.kit?.lines.find(l => l.kind === 'skill' && l.key === 'review')?.stagedByPutOnly, undefined, 'projected itemsView row clears stagedByPutOnly');
  } finally { await box.cleanup(); }
});

// ---------- Guarded Undo cleanup for fresh inline catalog Install (W13-PLUGINS-UNDO-HONESTY) ----------

const cleanupOpOf = (root: string, back: { action: string; tool: HarnessId; marketName: string; plugin: string; created?: string }[]) => {
  const itemsOp = back.find(op => op.action === 'items-back');
  assert.ok(itemsOp?.created, 'fresh whole On issues inert created handle on items-back');
  return { source: root, marketName: itemsOp.marketName, plugin: itemsOp.plugin, tool: itemsOp.tool, action: 'cleanup-items' as const, cleanup: itemsOp.created };
};

test('Catalog Install Undo removes genuinely fresh Library items (leaving version store and History intact), while ordinary master-switch Undo and Put only keep them Off', async () => {
  // 1. Fresh inline catalog Install Undo: removes created skills, agent, MCP records, leaves version store + History intact.
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await recordActivity(box.share, [{ kind: 'plugin-check', unread: [] }]);
    const on = await box.turn('on');
    const libAfterOn = await box.library();
    assert.deepEqual(Object.keys(libAfterOn.skill).sort(), ['notes', 'review', 'tools']);
    assert.deepEqual(Object.keys(libAfterOn.agent).sort(), ['helper']);
    assert.deepEqual(Object.keys(libAfterOn.mcp).sort(), ['relay']);
    await recordActivity(box.share, [{ kind: 'signin', tool: 'claude-cli', name: 'calendar', end: { failed: 'stopped' } }]);
    const historyBeforeUndo = (await readHistory(box.share)).length;
    const notesHash = libAfterOn.skill.notes!.hash;

    const cleanupOp = cleanupOpOf(box.root, on.back! as never);
    const catalogBack = [...on.back!, cleanupOp as never];
    const undone = await box.markets.undoTurn(box.root, 'kit', on.before!, catalogBack, box.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(notUndone(catalogBack, undone.done), [], 'all ops including cleanup-items settle');
    assert.equal(await exists(box.pi('skills/notes/SKILL.md')), false, 'Pi copy removed');
    assert.equal(await exists(join(box.home, '.config/opencode/skills/notes/SKILL.md')), false, 'OpenCode copy removed');
    const libAfterUndo = await box.library();
    assert.deepEqual([Object.keys(libAfterUndo.skill), Object.keys(libAfterUndo.agent), Object.keys(libAfterUndo.mcp)], [[], [], []], 'genuinely created Library records removed');
    assert.equal(await exists(join(box.home, '.central-knot/items/skills/notes/versions', notesHash)), true, 'version storage left intact');
    assert.ok((await readHistory(box.share)).length >= historyBeforeUndo, 'History left intact');
    assert.equal(await kitEntry(box), undefined, 'plugin record removed');

    // Repeated completed handle has zero write authority (even when replaying the full original back list after a new item with the same key is created).
    await put(box.pi('skills/notes/SKILL.md'), skill('notes'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }]);
    assert.ok((await box.library()).skill.notes, 'new notes exists before repeated completed cleanup');
    const callsBeforeRepeat = box.calls.length;
    const repeat = await box.markets.undoTurn(box.root, 'kit', null, catalogBack, box.home);
    assert.equal(repeat.stopped, undefined);
    assert.equal(repeat.done.some(step => step.report.changed), false, 'repeated completed handle changes nothing');
    assert.deepEqual(notUndone(catalogBack, repeat.done), [], 'repeated completed handle settles all replayed ops as no-ops');
    assert.equal(box.calls.length, callsBeforeRepeat, 'repeated completed handle runs zero native commands');
    assert.ok((await box.library()).skill.notes, 'repeated completed handle never deletes later item');
    assert.equal(await exists(box.pi('skills/notes/SKILL.md')), true, 'repeated completed handle never removes later Pi file');
  } finally { await box.cleanup(); }

  // 2. Ordinary master-switch Undo (no cleanup-items op) keeps created items Off/unplaced, and Put only issues no created handle.
  const box2 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const on = await box2.turn('on');
    assert.ok((on.back!.find(op => op.action === 'items-back') as { created?: string } | undefined)?.created, 'inert handle issued on fresh whole On');
    await box2.undo(on);
    const lib = await box2.library();
    assert.deepEqual(Object.keys(lib.skill).sort(), ['notes', 'review', 'tools'], 'ordinary master-switch Undo keeps Off rows');
    assert.equal(lib.skill.notes!.on, false);
    assert.equal(lib.skill.notes!.unplaced, true);

    const box3 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
    try {
      const put1 = await box3.only('notes');
      assert.ok((put1.back!.find(op => op.action === 'items-back') as { created?: string } | undefined)?.created, 'Put only issues authenticated cleanup handle for its fresh row');
      assert.ok(put1.back!.some(op => op.action === 'cleanup-items'), 'Put only includes cleanup-items in its Undo back plan');
      await box3.undo(put1);
      assert.deepEqual(Object.keys((await box3.library()).skill), [], 'Put only Undo cleans up its fresh row cleanly');
    } finally { await box3.cleanup(); }
  } finally { await box2.cleanup(); }
});

test('Catalog Install Undo preserves preexisting rows, revived tombstones, takes with History, user-edited rows, and externally edited copies', async () => {
  // 1. Preexisting item (notes) + deleted tombstone revived by make (review) + genuinely fresh item (tools).
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes'));
    await put(box.pi('skills/review/SKILL.md'), skill('review'));
    await applySkills(box.share, box.tools, [{ key: 'notes', on: true, except: [] }, { key: 'review', on: true, except: [] }]);
    await applySkills(box.share, box.tools, [{ key: 'review', on: false, except: [], deleted: true }]);
    assert.ok((await box.library()).skill.review?.deleted, 'review is a deleted tombstone before install');

    const on = await box.turn('on');
    const cleanupOp = cleanupOpOf(box.root, on.back! as never);
    const undone = await box.markets.undoTurn(box.root, 'kit', on.before!, [...on.back!, cleanupOp as never], box.home);
    assert.equal(undone.stopped, undefined);
    const skills = (await box.library()).skill;
    assert.ok(skills.notes && !skills.notes.deleted, 'preexisting notes preserved');
    assert.ok(skills.review && !skills.review.deleted && skills.review.on === false, 'revived tombstone review keeps ordinary Off restoration semantics');
    assert.equal(skills.tools, undefined, 'genuinely created tools is removed');
    assert.equal((await box.library()).agent.helper, undefined, 'genuinely created helper agent is removed');
  } finally { await box.cleanup(); }

  // 2. Externally edited copy in Pi before Undo (letGo during items-back) + user-edited Library row before Undo (tools except changed) -> both preserved while untouched helper is removed.
  const box2 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const on = await box2.turn('on');
    await put(box2.pi('skills/notes/SKILL.md'), skill('notes', 'externally edited in Pi'));
    await applySkills(box2.share, box2.tools, [{ key: 'tools', on: true, except: ['pi-cli'] }]);
    const cleanupOp = cleanupOpOf(box2.root, on.back! as never);
    const undone = await box2.markets.undoTurn(box2.root, 'kit', on.before!, [...on.back!, cleanupOp as never], box2.home);
    assert.equal(undone.stopped, undefined);
    const lib = await box2.library();
    assert.ok(lib.skill.notes && lib.skill.notes.source === undefined, 'externally edited notes was let go and NOT deleted');
    assert.match(await readFile(box2.pi('skills/notes/SKILL.md'), 'utf8'), /externally edited in Pi/, 'edited Pi copy preserved');
    assert.ok(lib.skill.tools, 'user-modified tools row NOT deleted');
    assert.equal(lib.skill.review, undefined, 'untouched fresh review IS removed');
    assert.equal(lib.agent.helper, undefined, 'untouched fresh helper IS removed');
  } finally { await box2.cleanup(); }

  // 3. Take with History is never cleaned up.
  const box3 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    await put(box3.pi('skills/notes/SKILL.md'), skill('notes', 'my own notes'));
    await applySkills(box3.share, box3.tools, [{ key: 'notes', on: true, except: [] }]);
    await box3.turn('on');
    const took = await box3.markets.take(box3.root, 'kit', { kind: 'skill', key: 'notes' }, 'pi-cli', box3.home);
    assert.equal((took.back!.find(op => op.action === 'items-back') as { created?: string } | undefined)?.created, undefined, 'take never issues a fresh cleanup handle');
    await box3.undo(took);
    assert.ok((await box3.library()).skill.notes && (await box3.library()).skill.notes!.source === undefined, 'take Undo restores user item intact');
  } finally { await box3.cleanup(); }

  // 4a. Library delete + Library restore produces a deep-equal row -> preserved by History continuity while untouched sibling cleans up!
  const box4a = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const on = await box4a.turn('on');
    const cleanupOp = cleanupOpOf(box4a.root, on.back! as never);
    const notesAfterInstall = structuredClone((await box4a.library()).skill.notes);
    await applySkills(box4a.share, box4a.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    await applySkills(box4a.share, box4a.tools, [{ key: 'notes', on: true, except: [], deleted: false }]);
    assert.deepEqual((await box4a.library()).skill.notes, notesAfterInstall, 'restored row deep-equals original post-install fingerprint');
    const undone = await box4a.markets.undoTurn(box4a.root, 'kit', on.before!, [...on.back!, cleanupOp as never], box4a.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(notUndone([...on.back!, cleanupOp as never], undone.done), []);
    assert.ok((await box4a.library()).skill.notes, 'deleted+restored notes row is preserved');
    assert.equal((await box4a.library()).skill.review, undefined, 'untouched sibling review is still cleaned up');
    assert.equal((await box4a.library()).agent.helper, undefined, 'untouched sibling helper agent is still cleaned up');
  } finally { await box4a.cleanup(); }

  // 4b. Identical-content source remake under the original plugin ID and same cached catalog timestamp -> preserved while untouched sibling cleans up!
  const box4b = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const on = await box4b.turn('on');
    const cleanupOp = cleanupOpOf(box4b.root, on.back! as never);
    const entry = JSON.parse(await readFile(join(box4b.home, '.central-knot/plugins.json'), 'utf8')).plugins.find((each: { plugin: string }) => each.plugin === 'kit');
    const notesAfterInstall = structuredClone((await box4b.library()).skill.notes!);
    const originalCommitAt = notesAfterInstall.versions[0]!.at;
    await applySkills(box4b.share, box4b.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    // Re-create notes under the original plugin ID & same cached catalog timestamp via source pass.
    const kitFiles = await pluginFiles(box4b.kit, { name: 'kit', source: './plugins/kit' }, box4b.root);
    const [skillRead] = await readPlugin(kitFiles, entry, originalCommitAt, new Set([entry.id]), [], ['pi-cli']);
    await applySkills(box4b.share, box4b.tools, [], { source: { ...skillRead!, bringBack: new Set(['notes']) } as never });
    assert.deepEqual((await box4b.library()).skill.notes, notesAfterInstall, 'remade row has identical compared fields under original plugin ID');
    const undone = await box4b.markets.undoTurn(box4b.root, 'kit', on.before!, [...on.back!, cleanupOp as never], box4b.home);
    assert.equal(undone.stopped, undefined);
    assert.ok((await box4b.library()).skill.notes, 'identical-content source replacement under same plugin ID is preserved');
    assert.equal((await box4b.library()).skill.tools, undefined, 'untouched sibling tools is still cleaned up');
  } finally { await box4b.cleanup(); }

  // 5. Unreadable destination during cleanup keeps cleanup pending (NOT permanently disqualified), and restoring access lets cleanup-only retry finish without repeating native/item reversals.
  if (!lockSkip) {
    const box5 = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
    try {
      await mkdir(join(box5.home, '.config/opencode/skills'), { recursive: true });
      const on = await box5.turn('on');
      const cleanupOp = cleanupOpOf(box5.root, on.back! as never);
      const back = [...on.back!, cleanupOp as never];
      // Make OpenCode skills unreadable right after items-back settles (when cleanup runs).
      let lockNext = true;
      const realShare = box5.host.share!;
      const ocSkills = join(box5.home, '.config/opencode/skills');
      const { chmod } = await import('node:fs/promises');
      box5.host.share = () => {
        if (lockNext && box5.calls.some(call => call.startsWith('uninstall '))) {
          lockNext = false;
          execFileSync('chmod', ['000', ocSkills]);
        }
        return realShare();
      };
      let first: Awaited<ReturnType<typeof box5.markets.undoTurn>>;
      try {
        first = await box5.markets.undoTurn(box5.root, 'kit', on.before!, back, box5.home);
        assert.equal(first.stopped, undefined);
      } finally {
        await chmod(ocSkills, 0o755);
      }
      const pending = notUndone(back, first.done);
      assert.deepEqual(pending.map(op => op.action), ['cleanup-items'], 'unreadable destination keeps cleanup-items pending for retry');
      assert.ok((await box5.library()).skill.notes, 'unreadable destination blocks Library record deletion on attempt 1');

      const callsAfterFirst = box5.calls.length;
      const retry = await box5.markets.undoTurn(box5.root, 'kit', null, pending, box5.home);
      assert.equal(retry.stopped, undefined);
      assert.deepEqual(notUndone(pending, retry.done), [], 'cleanup-only retry settles once destination is readable again');
      assert.equal(box5.calls.length, callsAfterFirst, 'retry does not repeat settled native uninstall');
      assert.deepEqual([Object.keys((await box5.library()).skill), Object.keys((await box5.library()).agent), Object.keys((await box5.library()).mcp)], [[], [], []], 'untouched fresh rows removed once access returns');
    } finally { await box5.cleanup(); }
  }

  // 6. Destination already unreadable BEFORE Undo starts: items-back stays pending with `applied` intact, and retry removes both Pi files and Library rows (or preserves externally edited Pi copy).
  if (!lockSkip) {
    const { chmod } = await import('node:fs/promises');
    const box6a = await kitHome({ tools: ['pi-cli'] });
    try {
      const on = await box6a.turn('on');
      const cleanupOp = cleanupOpOf(box6a.root, on.back! as never);
      const back = [...on.back!, cleanupOp as never];
      const piSkills = box6a.pi('skills');
      let first: Awaited<ReturnType<typeof box6a.markets.undoTurn>>;
      await chmod(piSkills, 0o000);
      try {
        first = await box6a.markets.undoTurn(box6a.root, 'kit', on.before!, back, box6a.home);
      } finally {
        await chmod(piSkills, 0o755);
      }
      const left = notUndone(back, first.done);
      assert.deepEqual(left.map(op => op.action), ['items-back', 'cleanup-items'], 'unreadable Pi dir before Undo leaves items-back and cleanup-items pending');
      assert.ok((await box6a.library()).skill.notes?.applied['pi-cli'], 'applied placement preserved for unreadable Pi');
      assert.equal(await exists(box6a.pi('skills/notes/SKILL.md')), true, 'Pi file still exists before retry');

      const retry = await box6a.markets.undoTurn(box6a.root, 'kit', on.before!, left, box6a.home);
      assert.equal(retry.stopped, undefined);
      assert.deepEqual(notUndone(left, retry.done), [], 'retry settles both items-back and cleanup-items');
      assert.equal(await exists(box6a.pi('skills/notes/SKILL.md')), false, 'retry removes Pi skill file');
      assert.equal(await exists(box6a.pi('skills/helper.md')), false, 'retry removes Pi agent file');
      assert.deepEqual([Object.keys((await box6a.library()).skill), Object.keys((await box6a.library()).agent), Object.keys((await box6a.library()).mcp)], [[], [], []], 'retry cleans up all fresh Library rows');
    } finally { await box6a.cleanup(); }

    // Same early lock, then user edits notes in Pi after permissions return: retry preserves edited Pi copy and Library row while cleaning up untouched siblings.
    const box6b = await kitHome({ tools: ['pi-cli'] });
    try {
      const on = await box6b.turn('on');
      const cleanupOp = cleanupOpOf(box6b.root, on.back! as never);
      const back = [...on.back!, cleanupOp as never];
      const piSkills = box6b.pi('skills');
      let first: Awaited<ReturnType<typeof box6b.markets.undoTurn>>;
      await chmod(piSkills, 0o000);
      try {
        first = await box6b.markets.undoTurn(box6b.root, 'kit', on.before!, back, box6b.home);
      } finally {
        await chmod(piSkills, 0o755);
      }
      const initialHash = (await box6b.library()).skill.notes!.hash;
      const left = notUndone(back, first.done);
      await put(box6b.pi('skills/notes/SKILL.md'), skill('notes', 'edited after unlock'));
      const retry = await box6b.markets.undoTurn(box6b.root, 'kit', on.before!, left, box6b.home);
      assert.equal(retry.stopped, undefined);
      assert.deepEqual(notUndone(left, retry.done), []);
      const notesAfter = (await box6b.library()).skill.notes;
      assert.ok(notesAfter && notesAfter.hash !== initialHash, 'edited notes row is preserved in Library with updated hash');
      const storedEdited = await readFile(join(box6b.home, '.central-knot/items/skills/notes/versions', notesAfter.hash, 'SKILL.md'), 'utf8');
      assert.match(storedEdited, /edited after unlock/, 'edited content was taken in as current Library version and not lost');
      assert.equal((await box6b.library()).skill.review, undefined, 'untouched sibling review cleaned up on retry');
      assert.equal(await exists(box6b.pi('skills/review/SKILL.md')), false, 'untouched sibling Pi file removed on retry');
    } finally { await box6b.cleanup(); }
  }

  // 7. Malformed {} events or invalid JSON in history.json fail closed (decline cleanup) so delete + restore is never deleted.
  for (const mode of ['empty-objects', 'invalid-json'] as const) {
    const box7 = await kitHome({ tools: ['pi-cli'] });
    try {
      const on = await box7.turn('on');
      const cleanupOp = cleanupOpOf(box7.root, on.back! as never);
      const historyFile = join(box7.home, '.central-knot/history.json');
      const installHistory = JSON.parse(await readFile(historyFile, 'utf8')) as { events: unknown[] };
      await applySkills(box7.share, box7.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
      await applySkills(box7.share, box7.tools, [{ key: 'notes', on: true, except: [], deleted: false }]);
      if (mode === 'empty-objects') {
        await writeFile(historyFile, JSON.stringify({ events: [...installHistory.events, {}, {}] }, null, 2));
      } else {
        await writeFile(historyFile, '{not-json');
      }
      const undone = await box7.markets.undoTurn(box7.root, 'kit', on.before!, [...on.back!, cleanupOp as never], box7.home);
      assert.equal(undone.stopped, undefined, `${mode}: normal Undo reversal still completes cleanly`);
      assert.deepEqual(notUndone([...on.back!, cleanupOp as never], undone.done), [], `${mode}: Undo settles without getting stuck`);
      assert.ok((await box7.library()).skill.notes, `${mode}: restored notes row preserved when History events cannot be validated`);
    } finally { await box7.cleanup(); }
  }
});

test('Failed pre-source read stops before mutating that kind while keeping reversal for already-completed kinds', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    // Seed an already-On preexisting agent named helper, then simulate a one-time pre-source read failure that recovers immediately after.
    await put(join(box.home, '.claude/agents/helper.md'), '---\nname: helper\ndescription: My own agent.\n---\nMy prompt.\n');
    await applyAgents(box.share, box.tools, [{ key: 'helper', on: true, except: [] }]);
    assert.equal((await box.library()).agent.helper?.on, true);
    const origOpen = agentKind.open;
    let failOnce = true;
    agentKind.open = async (...args) => {
      if (failOnce) {
        failOnce = false;
        return { library: { formatVersion: 1, items: {}, folders: {} }, problem: 'Agents record temporarily unreadable.' };
      }
      return origOpen(...args);
    };
    let ran: Awaited<ReturnType<typeof runItems>>;
    try {
      const entry = { id: 'p-preread', source: box.root, marketName: 'team', plugin: 'kit', on: true, except: [] as HarnessId[] };
      const kitFiles = { files: await pluginFiles(box.kit, { name: 'kit', source: './plugins/kit' }, box.root), commitAt: new Date().toISOString() };
      ran = await runItems(box.share, box.tools, entry, { into: ['pi-cli'], on: true, fresh: true }, kitFiles, { source: box.root, marketName: 'team', plugin: 'kit', action: 'install-items' });
    } finally {
      agentKind.open = origOpen;
    }
    assert.equal(ran.stopped, 'Agents record temporarily unreadable.', 'failed pre-source read returns a stopped result');
    assert.ok((ran.back ?? []).some(st => st.kind === 'skill' && st.key === 'notes'), 'reversal retained for already-completed skills kind');
    assert.equal((ran.back ?? []).some(st => st.kind === 'agent' && st.key === 'helper'), false, 'recovered agents kind never produces bogus Off/unplaced reversal');
    assert.equal((await box.library()).agent.helper?.on, true, 'preexisting On agent remains untouched');
    assert.equal((await box.library()).agent.helper?.source, undefined, 'preexisting On agent was not linked by skipped source pass');
  } finally { await box.cleanup(); }
});

test('Catalog Install Undo supports partial item reversal retry and cleanup-only retry after all other ops settle', { skip: lockSkip }, async () => {
  // 1. Partial item reversal: Pi removal fails on attempt 1 (read-only Pi skills dir) while OpenCode succeeds -> record kept until retry settles Pi, then removed.
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    const on = await box.turn('on');
    const cleanupOp = cleanupOpOf(box.root, on.back! as never);
    const catalogBack = [...on.back!, cleanupOp as never];
    const first = await withLock(box.pi('skills'), 'dir-readonly', () => box.markets.undoTurn(box.root, 'kit', on.before!, catalogBack, box.home));
    const remaining1 = notUndone(catalogBack, first.done);
    assert.ok(remaining1.some(op => op.action === 'items-back' && op.tools?.includes('pi-cli')), 'failed Pi items-back stays pending');
    assert.ok(remaining1.some(op => op.action === 'cleanup-items'), 'cleanup-items stays pending after partial items-back failure');
    assert.ok((await box.library()).skill.notes, 'Library row NOT deleted while Pi placement remains');

    const second = await box.markets.undoTurn(box.root, 'kit', on.before!, remaining1, box.home);
    assert.equal(second.stopped, undefined);
    assert.deepEqual(notUndone(remaining1, second.done), [], 'retry settles both Pi items-back and cleanup-items');
    assert.equal((await box.library()).skill.notes, undefined, 'Library row removed once reversal settles');
  } finally { await box.cleanup(); }
});

test('Catalog Install Undo cleanup-only retry survives after plugin record is gone and items-back settled without replaying settled work', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const on = await box.turn('on');
    const cleanupOp = cleanupOpOf(box.root, on.back! as never);
    const back = [...on.back!, cleanupOp as never];
    const storeDir = join(box.home, '.central-knot');
    let failNextCleanup = true;
    const realShare = box.host.share!;
    const { chmod } = await import('node:fs/promises');
    box.host.share = () => {
      if (failNextCleanup && box.calls.some(call => call.startsWith('uninstall '))) {
        failNextCleanup = false;
        // Make .central-knot read-only right as cleanup-items runs (after items-back and native uninstall settled).
        execFileSync('chmod', ['555', storeDir]);
      }
      return realShare();
    };
    let attempt1: Awaited<ReturnType<typeof box.markets.undoTurn>>;
    try {
      attempt1 = await box.markets.undoTurn(box.root, 'kit', on.before!, back, box.home);
    } finally {
      await chmod(storeDir, 0o755);
    }
    const left = notUndone(back, attempt1.done);
    assert.deepEqual(left.map(op => op.action), ['cleanup-items'], 'only cleanup-items remains after transient save failure');
    assert.equal(await kitEntry(box), undefined, 'plugin record is already gone');
    assert.ok((await box.library()).skill.notes, 'Library row still present before cleanup retry');

    const callsAfterAttempt1 = box.calls.length;
    const attempt2 = await box.markets.undoTurn(box.root, 'kit', null, left, box.home);
    assert.equal(attempt2.stopped, undefined);
    assert.deepEqual(notUndone(left, attempt2.done), [], 'cleanup-only retry settles');
    assert.equal(box.calls.length, callsAfterAttempt1, 'cleanup-only retry never replays settled native ops');
    assert.deepEqual([Object.keys((await box.library()).skill), Object.keys((await box.library()).agent), Object.keys((await box.library()).mcp)], [[], [], []], 'all fresh Library items removed on cleanup-only retry');
  } finally { await box.cleanup(); }
});

test('IPC boundary rejects malformed or mismatched cleanup-items requests BEFORE running any reversal', async () => {
  const box = await kitHome({ tools: ['pi-cli'] });
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, box.host);
    const turnIpc = handlers.get('plugins:turn')!;
    const undoIpc = handlers.get('plugins:undo-turn')!;
    const on = await turnIpc(box.root, 'kit', 'on', null, box.home, null) as Awaited<ReturnType<typeof box.turn>>;
    const cleanupOp = cleanupOpOf(box.root, on.back! as never);
    const itemsOp = on.back!.find(op => op.action === 'items-back')!;
    const entryBefore = await kitEntry(box);
    const piBefore = await files(box.pi(''));

    const malformedCases: [string, unknown, unknown][] = [
      ['premature cleanup-only before reversal settled', null, [cleanupOp]],
      ['unknown handle', null, [...on.back!, { ...cleanupOp, cleanup: 'forged-handle-123' }]],
      ['before non-null', entryBefore, [...on.back!, cleanupOp]],
      ['duplicate cleanup-items', null, [...on.back!, cleanupOp, cleanupOp]],
      ['duplicate items-back', null, [itemsOp, itemsOp, cleanupOp]],
      ['mismatched created on items-back', null, [{ ...itemsOp, created: 'other-handle' }, cleanupOp]],
      ['missing created on items-back', null, [{ ...itemsOp, created: undefined }, cleanupOp]],
      ['altered items-back ItemState except', null, [{ ...itemsOp, items: (itemsOp.items ?? []).map(st => ({ ...st, except: ['opencode-cli'] })) }, cleanupOp]],
      ['mismatched companion marketName', null, [{ ...itemsOp, marketName: 'other-market' }, cleanupOp]],
      ['forbidden fields on cleanup-items', null, [...on.back!, { ...cleanupOp, tools: ['pi-cli'] }]],
      ['mismatched marketName on cleanup-items', null, [...on.back!, { ...cleanupOp, marketName: 'other-market' }]],
    ];
    const pluginsJsonBefore = await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8');
    for (const [label, before, back] of malformedCases) {
      const res = await undoIpc(box.root, 'kit', before, back, box.home) as { stopped?: string; done: unknown[] };
      assert.equal(res.stopped, 'That request was malformed, so nothing ran.', label);
      assert.deepEqual(res.done, [], `${label}: zero ops ran`);
      assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), pluginsJsonBefore, `${label}: plugins.json unchanged byte-for-byte`);
      assert.deepEqual(await files(box.pi('')), piBefore, `${label}: Pi files untouched`);
    }

    // Source alias (symlink pointing to same folder, different source string) is also refused before running any reversal.
    const aliasSource = join(box.base, 'alias-market');
    await symlink(box.root, aliasSource);
    const aliasBack = [...on.back!, cleanupOp].map(op => ({ ...op, source: aliasSource }));
    const aliasRes = await undoIpc(aliasSource, 'kit', null, aliasBack, box.home) as { stopped?: string; done: unknown[] };
    assert.equal(aliasRes.stopped, 'That request was malformed, so nothing ran.', 'source alias refused');
    assert.deepEqual(aliasRes.done, []);
    assert.equal(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8'), pluginsJsonBefore);

    // Mismatched home also rejected before running any reversal.
    const wrongHome = await undoIpc(box.root, 'kit', null, [...on.back!, cleanupOp], join(box.base, 'other-home')) as { stopped?: string; done: unknown[] };
    assert.ok(wrongHome.stopped, 'mismatched home rejected');
    assert.deepEqual(await files(box.pi('')), piBefore, 'wrong home leaves Pi untouched');

    // Subsequent genuine full Undo STILL succeeds and cleans up fresh Library items after all refused probes!
    const ok = await undoIpc(box.root, 'kit', null, [...on.back!, cleanupOp], box.home) as { stopped?: string; done: { report: { outcome: string } }[] };
    assert.equal(ok.stopped, undefined);
    assert.deepEqual(Object.keys((await box.library()).skill), [], 'valid IPC cleanup-items removes fresh skills');
    assert.equal(await kitEntry(box), undefined, 'plugin record removed on genuine full Undo');
  } finally { await box.cleanup(); }
});

test('Own-copy clash wording drops the "never written over" contradiction and redundant "Nothing of …" prefix while preserving other reasons', async () => {
  assert.deepEqual(
    notInWhy('pi-cli', 'audit-kit', [{ name: 'audit-check', kind: 'skill', out: 'own' }]),
    ['Pi has its own audit-check.'],
  );
  assert.deepEqual(
    notInWhy('pi-cli', 'kit', [
      { name: 'alpha', kind: 'skill', out: 'own' },
      { name: 'beta', kind: 'skill', out: 'own' },
      { name: 'gamma', kind: 'skill', out: 'yours' },
    ]),
    ['Pi has its own alpha and beta.', 'gamma: you keep your own skill by that name, not the plugin’s.'],
  );
  const box = await notesOnly();
  try {
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Pi’s own'));
    const ran = await box.turn('let-in', 'pi-cli');
    const piStep = ran.done.find(step => step.tool === 'pi-cli');
    assert.equal(piStep?.report.outcome, 'held');
    assert.doesNotMatch(piStep?.report.message ?? '', /Nothing of kit is on in Pi\./, 'redundant lead omitted');
    assert.doesNotMatch(piStep?.report.message ?? '', /never written over/, 'contradictory phrase removed');
    assert.equal(piStep?.report.message, 'Pi has its own notes.');
  } finally { await box.cleanup(); }
});

test('Undoing a Put only skill whose copy in Pi was edited since holds that reversal and leaves nothing retryable for notUndone', async () => {
  const { notUndone } = await import('../src/pluginplan.ts');
  const box = await notesOnly();
  try {
    const put1 = await box.only('notes');
    assert.equal(put1.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    // User edits Pi's copy on disk so it becomes his own copy.
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Edited by hand in Pi'));
    const undone = await box.undo(put1);
    const piStep = undone.done.find(step => step.tool === 'pi-cli');
    assert.equal(piStep?.report.outcome, 'held', 'edited copy is held on Undo');
    assert.match(piStep?.report.message ?? '', /changed in Pi since it was put there/);
    assert.deepEqual(notUndone(put1.back!, undone.done), [], 'held items-back reversal is settled with nothing to retry');
    assert.equal(await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), skill('notes', 'Edited by hand in Pi'));
  } finally { await box.cleanup(); }
});

test('Undoing two skills placed in Pi when one was edited since removes the untouched skill and reports held with changed: true', async () => {
  const { itemsBack } = await import('../src/pluginlibrary.ts');
  const box = await kitHome({ tools: ['pi-cli'] });
  try {
    await rm(join(box.kit, 'extra'), { recursive: true, force: true });
    await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
    const placed = await box.turn('let-in', 'pi-cli');
    assert.equal(placed.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.equal(await exists(box.pi('skills/notes/SKILL.md')), true);
    assert.equal(await exists(box.pi('skills/review/SKILL.md')), true);
    const id = (JSON.parse(await readFile(join(box.home, '.central-knot/plugins.json'), 'utf8')) as { plugins: { id: string }[] }).plugins[0]!.id;
    const itemsOp = placed.back!.find(op => op.action === 'items-back')!;
    const states = itemsOp.items!;
    // User edits review on disk before Undo: notes is untouched and removed, review stays edited as his own copy.
    await put(box.pi('skills/review/SKILL.md'), skill('review', 'Edited in Pi before Undo'));
    const undone = await itemsBack(box.share, box.tools, id, states, itemsOp, ['pi-cli'], 'pi-cli');
    const piStep = undone.done.find(step => step.tool === 'pi-cli');
    assert.equal(await exists(box.pi('skills/notes/SKILL.md')), false, 'untouched skill is removed on Undo');
    assert.equal(await readFile(box.pi('skills/review/SKILL.md'), 'utf8'), skill('review', 'Edited in Pi before Undo'), 'edited skill stays as his own copy');
    assert.equal(piStep?.report.outcome, 'held', 'single-tool report is held when one skill stayed');
    assert.equal(piStep?.report.changed, true, 'single-tool report records changed: true because the other skill was removed');
    assert.deepEqual(notUndone([itemsOp], undone.done), [], 'held items-back leaves nothing retryable');
  } finally { await box.cleanup(); }
});

// ---------- A box ticked for one tool writes that tool alone (marketplaces.ts turn: a line's Put all, the plugin's page's box, Select's per-tool On, Profiles' Turn on, a tool's Plugins tab) ----------

/** kit installed in Claude Code, notes put alone in Codex, then the marketplace's notes changed: a pass bringing copies up to date would rewrite Codex's. */
async function codexOlder(tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli']) {
  const box = await kitHome({ tools });
  for (const folder of ['.codex', '.config/opencode']) await mkdir(join(box.home, folder), { recursive: true });
  await box.turn('let-in', 'claude-cli');
  await box.only('notes', 'skill', 'codex-cli');
  await put(join(box.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2 in the plugin'));
  const folders = { codex: join(box.home, '.codex'), openCode: join(box.home, '.config/opencode'), claude: join(box.home, '.claude'), pi: box.pi('') };
  // An MCP settings file a click made and its Undo emptied stays, empty (as after any Undo of servers put in a tool): not counted.
  const emptied = (found: Record<string, string>) => Object.fromEntries(Object.entries(found).filter(([path, text]) =>
    !['mcp.json', 'opencode.json'].includes(path) || Object.keys(JSON.parse(text).mcpServers ?? JSON.parse(text).mcp ?? {}).length > 0));
  const now = async () => ({ codex: await files(folders.codex), openCode: emptied(await files(folders.openCode)), claude: await files(folders.claude), pi: emptied(await files(folders.pi)), market: await files(box.root) });
  return { box, now };
}

test('A box ticked for Pi alone, the marketplace’s notes newer than Codex’s copy put alone there: Pi gets the newer notes, every other tool and the marketplace byte for byte as before; its Undo puts Pi back alone; the Library keeps the newer version, which Codex owes', async () => {
  const { box, now } = await codexOlder();
  try {
    const before = await now();
    const placed = await box.turn('let-in', 'pi-cli');
    const after = await now();
    assert.deepEqual([placed.done.find(step => step.tool === 'pi-cli')?.report.outcome, after.pi['skills/notes/SKILL.md']], ['installed', skill('notes', 'v2 in the plugin')]);
    assert.deepEqual([after.codex, after.openCode, after.claude, after.market], [before.codex, before.openCode, before.claude, before.market], 'nothing outside Pi is written');
    assert.deepEqual(placed.back!.filter(op => op.action === 'items-back').map(op => [op.tool, op.tools, op.writeIn]), [['pi-cli', ['pi-cli'], 'pi-cli']], 'its Undo’s step is held to Pi');
    const newer = (await box.library()).skill.notes!;
    assert.notEqual(newer.applied['codex-cli'], newer.hash, 'Codex owes the newer version, as Sync will bring it');
    await box.undo(placed);
    const undone = await now();
    assert.deepEqual([undone.pi, undone.codex, undone.openCode, undone.claude, undone.market], [before.pi, before.codex, before.openCode, before.claude, before.market], 'its Undo writes Pi alone');
    assert.equal((await box.library()).skill.notes!.hash, newer.hash, 'the Library keeps the newer version');
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone: its History entries are held to Pi too, so History’s Turn it off in Pi writes Pi alone and flushes no write Codex is owed', async () => {
  const { box, now } = await codexOlder();
  try {
    const before = await now();
    await box.turn('let-in', 'pi-cli');
    const entries = (await readHistory(box.share)).filter(event => event.key === 'notes' && event.only === 'pi-cli' && event.kind === 'on');
    assert.deepEqual(entries.map(event => event.writeIn), ['pi-cli'], 'notes let into Pi, said held to Pi');
    await restoreSkill(box.share, box.tools, entries[0]!.id);
    const after = await now();
    assert.deepEqual([await exists(box.pi('skills/notes')), after.codex, after.openCode, after.claude], [false, before.codex, before.openCode, before.claude]);
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone, then its Undo: the Undo’s History entries are held to Pi too, so History’s Turn it on in Pi again writes Pi alone and flushes no write Codex is owed', async () => {
  const { box, now } = await codexOlder();
  try {
    const before = await now();
    await box.undo(await box.turn('let-in', 'pi-cli'));
    const undone = (await readHistory(box.share)).filter(event => event.key === 'notes' && event.only === 'pi-cli' && event.kind === 'off');
    assert.deepEqual(undone.map(event => event.writeIn), ['pi-cli'], 'notes out of Pi again, said held to Pi');
    await restoreSkill(box.share, box.tools, undone[0]!.id);
    const after = await now();
    assert.deepEqual([after.pi['skills/notes/SKILL.md'], after.codex, after.openCode, after.claude], [skill('notes', 'v2 in the plugin'), before.codex, before.openCode, before.claude]);
  } finally { await box.cleanup(); }
});

test('Two boxes ticked one after the other (Select’s per-tool On), Pi then OpenCode and OpenCode then Pi, undone last first as its Undo runs them: each click and each Undo writes its own tool alone', async () => {
  for (const [first, second] of [['pi-cli', 'opencode-cli'], ['opencode-cli', 'pi-cli']] as const) {
    const { box, now } = await codexOlder();
    const order = `${first} then ${second}`, of = (state: Awaited<ReturnType<typeof now>>, tool: HarnessId) => (tool === 'pi-cli' ? state.pi : state.openCode);
    try {
      const start = await now();
      const one = await box.turn('let-in', first), afterOne = await now();
      const two = await box.turn('let-in', second), afterTwo = await now();
      assert.deepEqual([of(afterOne, second), afterOne.codex, of(afterTwo, first), afterTwo.codex], [of(start, second), start.codex, of(afterOne, first), start.codex], `${order}: each click writes its tool alone`);
      assert.deepEqual([of(afterOne, first)['skills/notes/SKILL.md'], of(afterTwo, second)['skills/notes/SKILL.md']], [skill('notes', 'v2 in the plugin'), skill('notes', 'v2 in the plugin')], order);
      await box.undo(two);
      const undoneTwo = await now();
      assert.deepEqual([of(undoneTwo, second), of(undoneTwo, first), undoneTwo.codex], [of(start, second), of(afterOne, first), start.codex], `${order}: the last click’s Undo writes its tool alone`);
      await box.undo(one);
      const end = await now();
      assert.deepEqual([end.pi, end.openCode, end.codex, end.claude], [start.pi, start.openCode, start.codex, start.claude], `${order}: both undone, every tool as it was`);
    } finally { await box.cleanup(); }
  }
});

test('A box ticked for Pi alone, then Pi’s notes edited by hand: its Undo takes out the others and leaves notes there, his now, said so', async () => {
  const { box } = await codexOlder();
  try {
    const placed = await box.turn('let-in', 'pi-cli');
    await put(box.pi('skills/notes/SKILL.md'), skill('notes', 'Edited by hand in Pi'));
    const undone = await box.undo(placed);
    const piStep = undone.done.find(step => step.tool === 'pi-cli');
    assert.deepEqual([piStep?.report.outcome, /notes: changed in Pi since it was put there, so it stays there, yours now\./.test(piStep?.report.message ?? '')], ['held', true]);
    assert.deepEqual([await readFile(box.pi('skills/notes/SKILL.md'), 'utf8'), await exists(box.pi('skills/review')), await exists(box.pi('skills/tools'))], [skill('notes', 'Edited by hand in Pi'), false, false]);
  } finally { await box.cleanup(); }
});

test('Off from Pi’s own page and Put only keep their Undo held to their tool, now said by the step’s writeIn', async () => {
  const { box } = await codexOlder();
  try {
    await box.turn('let-in', 'pi-cli');
    const off = await box.turn('tool-off', 'pi-cli'), only = await box.only('review', 'skill', 'opencode-cli');
    assert.deepEqual([off, only].map(done => done.back!.filter(op => op.action === 'items-back').map(op => [op.tool, op.writeIn, op.toolOff ?? op.alone])),
      [[['pi-cli', 'pi-cli', true]], [['opencode-cli', 'opencode-cli', true]]]);
  } finally { await box.cleanup(); }
});

test('An Undo’s step held to one tool (PluginOp writeIn) as its turn gives it: its own tool, named alone, with no History entry to restore; anything else is malformed and nothing runs', async () => {
  const box = await kitHome();
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
    const reg = (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { handlers.set(channel, fn); };
    registerMarketplaces({ handle: reg, handleNow: reg }, { home: () => ({ home: box.home, actual: true }), read: async () => ({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: false, reason: 'Preview only here.' }), dataDir: join(box.base, 'ipc-data'), pickFolder: async () => undefined, openExternal: async () => {} });
    const step = (more: Record<string, unknown>) => ({ source: box.root, marketName: 'team', plugin: 'kit', tool: 'pi-cli', action: 'items-back', items: [], tools: ['pi-cli'], writeIn: 'pi-cli', ...more });
    const undo = (more: Record<string, unknown>) => (handlers.get('plugins:undo-turn')!(box.root, 'kit', null, [step(more)], box.home) as Promise<{ stopped?: string }>).then(done => done.stopped);
    const state = { kind: 'skill', key: 'notes', on: true, except: [] };
    assert.equal(await undo({ items: [state] }), 'Preview only here.', 'well formed: it runs as far as the home allows');
    for (const more of [{ writeIn: 'opencode-cli' }, { tools: ['pi-cli', 'opencode-cli'] }, { writeIn: 'nowhere-cli' }, { action: 'plugin-off', items: undefined, tools: undefined },
      { items: [{ ...state, entry: 'took-it' }] }]) assert.equal(await undo(more), 'That request was malformed, so nothing ran.', JSON.stringify(more));
  } finally { await box.cleanup(); }
});

test('The source’s one skill replaced while OpenCode holds the old one: Pi’s box ticked puts the new one in Pi alone; Pi’s box unticked then is the last holder by the copies the tools hold, so the plugin turns Off (as before this change)', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    for (const gone of ['skills/review', 'extra', 'agents', '.mcp.json']) await rm(join(box.kit, gone), { recursive: true, force: true });
    await put(join(box.kit, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
    await box.turn('let-in', 'opencode-cli');
    const openCode = await files(join(box.home, '.config/opencode'));
    assert.deepEqual(Object.keys(openCode).filter(path => path.startsWith('skills/')), ['skills/notes/SKILL.md']);
    await rm(join(box.kit, 'skills/notes'), { recursive: true });
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    await box.turn('let-in', 'pi-cli');
    assert.deepEqual([Object.keys(await files(box.pi(''))).filter(path => path.startsWith('skills/')), await files(join(box.home, '.config/opencode'))], [['skills/fresh/SKILL.md'], openCode]);
    await box.turn('keep-out', 'pi-cli');
    assert.equal((await kitEntry(box))?.on, false, 'unticking Pi turns the plugin Off: OpenCode holds no copy it is let into');
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone while kit is on in OpenCode and the marketplace has a new skill: it goes into Pi alone, owed in OpenCode; the Undo takes it out of Pi alone, so OpenCode still gets it at the next sync', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('let-in', 'opencode-cli');
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    const openCode = await files(join(box.home, '.config/opencode'));
    const placed = await box.turn('let-in', 'pi-cli');
    assert.deepEqual([await exists(box.pi('skills/fresh/SKILL.md')), await files(join(box.home, '.config/opencode'))], [true, openCode], 'fresh in Pi alone');
    await box.undo(placed);
    const fresh = (await box.library()).skill.fresh!;
    assert.deepEqual([await exists(box.pi('skills/fresh')), await files(join(box.home, '.config/opencode')), fresh.on, fresh.except.includes('pi-cli'), fresh.except.includes('opencode-cli')],
      [false, openCode, true, true, false], 'out of Pi again, still owed in OpenCode');
    await applySkills(box.share, box.tools, []);
    assert.equal(await exists(join(box.home, '.config/opencode/skills/fresh/SKILL.md')), true, 'OpenCode gets it at the next sync');
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone brings a skill new in the marketplace: its History entry says it went into Pi, so History’s Turn it off in Pi, and then Turn it on in Pi, write Pi alone and OpenCode’s write stays owed', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box.home, '.config/opencode'), { recursive: true });
    await box.turn('let-in', 'opencode-cli');
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    const openCode = await files(join(box.home, '.config/opencode'));
    await box.turn('let-in', 'pi-cli');
    const made = (await readHistory(box.share)).find(event => event.key === 'fresh' && event.kind === 'on');
    assert.deepEqual([made?.cause, made?.only, made?.writeIn, librarySentence(made!, libraryWords.skills, box.tools)?.text], ['source', 'pi-cli', 'pi-cli', 'Brought in from the plugin kit and put in Pi.'],
      'History says where it came from and the one tool it went into');
    await restoreSkill(box.share, box.tools, made!.id);
    const out = (await box.library()).skill.fresh!;
    assert.deepEqual([await exists(box.pi('skills/fresh')), await files(join(box.home, '.config/opencode')), out.on, out.except.includes('opencode-cli')], [false, openCode, true, false]);
    const off = (await readHistory(box.share)).findLast(event => event.key === 'fresh' && event.kind === 'off');
    await restoreSkill(box.share, box.tools, off!.id);
    assert.deepEqual([await exists(box.pi('skills/fresh/SKILL.md')), await files(join(box.home, '.config/opencode'))], [true, openCode]);
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone updates notes from the marketplace: its update’s History entry is held to Pi, so its Undo, once Sync gave Codex the newer copy, puts the version before back in Pi alone', async () => {
  const { box, now } = await codexOlder();
  try {
    await box.turn('let-in', 'pi-cli');
    const update = (await readHistory(box.share)).find(event => event.key === 'notes' && event.kind === 'edit' && event.cause === 'source');
    assert.deepEqual([update?.writeIn, libraryAction(update!, (await box.library()).skill.notes!, { managed: box.tools, pending: [], linked: true })?.help],
      ['pi-cli', 'Make the version from before this change current again, in Pi'], 'its Undo says the one tool it writes in');
    await applySkills(box.share, box.tools, []);
    const synced = await now();
    assert.equal(synced.codex['skills/notes/SKILL.md'], skill('notes', 'v2 in the plugin'), 'Sync gave Codex the newer copy');
    await restoreSkill(box.share, box.tools, update!.id);
    const after = await now();
    assert.deepEqual([after.pi['skills/notes/SKILL.md'], after.codex, after.openCode], [skill('notes'), synced.codex, synced.openCode]);
    const back = (await readHistory(box.share)).findLast(event => event.key === 'notes' && event.kind === 'current');
    assert.equal(back?.writeIn, 'pi-cli', 'the Undo’s own entry is held to Pi too');
  } finally { await box.cleanup(); }
});

test('Pi’s skills folder a link to ~/.agents/skills: a box ticked for Pi writes none of kit’s skills or agents through it, finishes no interrupted write there, and its Undo removes nothing there', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const shared = join(box.home, '.agents/skills');
    await mkdir(shared, { recursive: true });
    await symlink(shared, box.pi('skills'));
    await writeFile(join(shared, '.mine.md.ck-00000000-0000-4000-8000-000000000000.old'), 'A file an interrupted write left, as a crash would.\n');
    const before = await files(join(box.home, '.agents'));
    const placed = await box.turn('let-in', 'pi-cli');
    assert.deepEqual(await files(join(box.home, '.agents')), before, 'nothing written or recovered through Pi’s link');
    const notes = (await readHistory(box.share)).find(event => event.key === 'notes' && event.kind === 'on');
    assert.equal(librarySentence(notes!, libraryWords.skills, box.tools)?.text, 'Brought in from the plugin kit.', 'History says no tool it wasn’t written in');
    if (placed.back?.length) await box.undo(placed);
    assert.deepEqual(await files(join(box.home, '.agents')), before);
  } finally { await box.cleanup(); }
});

test('A box ticked for Pi alone while kit is in Antigravity, which takes no agents, and the marketplace has a new agent: its Undo turns the agent back Off and places it nowhere, since no other tool that can hold an agent wants it', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'pi-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.gemini/config'), { recursive: true });
    await box.turn('let-in', 'antigravity-cli');
    await put(join(box.kit, 'agents/scout.md'), '---\nname: scout\ndescription: Scouts.\n---\nScout.\n');
    const placed = await box.turn('let-in', 'pi-cli');
    assert.equal(await exists(box.pi('skills/scout.md')), true, 'the new agent goes into Pi, as a skill');
    await box.undo(placed);
    assert.deepEqual([await exists(box.pi('skills/scout.md')), (await box.library()).agent.scout], [false, undefined], 'fresh agent cleaned up cleanly when no other tool holds it');
  } finally { await box.cleanup(); }
});

// ---------- W23 Step 2: Put only without sibling staging, selective Update/Refresh scope, and authenticated Undo cleanup ----------

test('W23: Put only in Copilot CLI and Pi never stages untouched siblings, preserves 1 of 5 partial denominator, keeps Refresh/Update scoped across restart, and explicit Put all clears selective scope with clean Undo', async () => {
  // 1. Native Put only in Copilot CLI: zero sibling Library rows created, Refresh/Update never creates siblings, Undo removes transient notes.
  const box1 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box1.home, '.copilot'), { recursive: true });
    await box1.turn('let-in', 'claude-cli');
    const putCopilot = await box1.only('notes', 'skill', 'copilot-cli');
    assert.equal(putCopilot.done.find(step => step.tool === 'copilot-cli')?.report.outcome, 'installed');
    const lib1 = await box1.library();
    assert.deepEqual([Object.keys(lib1.skill), Object.keys(lib1.agent), Object.keys(lib1.mcp)], [['notes'], [], []], 'Put only in Copilot CLI creates only notes (zero sibling staging)');
    assert.equal((await box1.view()).items?.kit?.ready, undefined, 'unmaterialized siblings do not make Update ready for native-only Put only');
    assert.equal((await box1.view()).items?.kit?.due, undefined, 'unmaterialized siblings do not make automatic check due');
    // Fresh Put only Undo removes transient notes shelf record while preserving version bytes and History.
    const notesHash = lib1.skill.notes!.hash;
    const histBefore = (await readHistory(box1.share)).length;
    await box1.undo(putCopilot);
    const lib1Undone = await box1.library();
    assert.deepEqual([Object.keys(lib1Undone.skill), Object.keys(lib1Undone.agent), Object.keys(lib1Undone.mcp)], [[], [], []], 'Put only Copilot CLI Undo removes transient notes row');
    assert.equal(await exists(join(box1.home, '.copilot/skills/notes/SKILL.md')), false);
    assert.equal(await exists(join(box1.home, '.central-knot/items/skills/notes/versions', notesHash)), true, 'version storage preserved');
    assert.ok((await readHistory(box1.share)).length >= histBefore, 'History preserved');
    // Put only again, then Update notes upstream: Update updates notes ONLY (still zero siblings), and Undo preserves the updated row.
    const putCopilot2 = await box1.only('notes', 'skill', 'copilot-cli');
    await put(join(box1.kit, 'skills/notes/SKILL.md'), skill('notes', 'v2 in marketplace'));
    assert.equal((await box1.view()).items?.kit?.ready, true, 'existing linked notes update makes Update ready');
    await box1.markets.items(box1.root, 'team', 'kit', ['copilot-cli'], box1.home, false, true);
    const lib1Upd = await box1.library();
    assert.deepEqual([Object.keys(lib1Upd.skill), Object.keys(lib1Upd.agent), Object.keys(lib1Upd.mcp)], [['notes'], [], []], 'Update updates notes without creating untouched siblings');
    await box1.undo(putCopilot2);
    assert.ok((await box1.library()).skill.notes, 'row updated after Put only is preserved by safety check on Undo');
  } finally { await box1.cleanup(); }

  // 2. Item-only Put only in Pi: zero sibling staging, 1 of 5 denominator, durable selective marker across restart, Refresh/Update + Sync never leak siblings into Pi, explicit Put all widens & Undoes cleanly.
  const box2 = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box2.home, '.config/opencode'), { recursive: true });
    await box2.turn('let-in', 'claude-cli');
    const putPi = await box2.only('notes', 'skill', 'pi-cli');
    assert.equal(putPi.done.find(step => step.tool === 'pi-cli')?.report.outcome, 'installed');
    const lib2 = await box2.library();
    assert.deepEqual([Object.keys(lib2.skill), Object.keys(lib2.agent), Object.keys(lib2.mcp)], [['notes'], [], []], 'Put only in Pi creates only notes');
    const view2 = await box2.view();
    assert.deepEqual([itemsOnWords(view2, 'kit', 'pi-cli'), itemsAllIn(view2, 'kit', 'pi-cli')], ['1 of its 5 items is on', false], '1 of 5 partial denominator preserved without staging');
    assert.equal(view2.items?.kit?.ready, undefined, 'selective Pi does not mark unmaterialized siblings ready');
    assert.equal(view2.items?.kit?.due, undefined, 'selective Pi does not mark unmaterialized siblings due');
    const pending2 = await box2.markets.pendingUpdates(box2.home);
    assert.equal(pending2.ops.some(op => op.action === 'update-items'), false, 'pendingUpdates schedules no update-items for unmaterialized siblings');
    // Simulate restart (fresh createMarketplaces instance) + Sync + Update: siblings stay unmaterialized and never land in Pi!
    const restarted = createMarketplaces(box2.host, box2.use, []);
    await homePass({ ...box2.share, reads: new Map() }, box2.tools, true);
    await put(join(box2.kit, 'skills/notes/SKILL.md'), skill('notes', 'updated v2'));
    await restarted.items(box2.root, 'team', 'kit', ['pi-cli'], box2.home, false, true);
    await homePass({ ...box2.share, reads: new Map() }, box2.tools, true);
    const libAfterRestart = await box2.library();
    assert.deepEqual([Object.keys(libAfterRestart.skill), Object.keys(libAfterRestart.agent), Object.keys(libAfterRestart.mcp)], [['notes'], [], []], 'Update + Sync after restart creates zero siblings');
    assert.match(await readFile(box2.pi('skills/notes/SKILL.md'), 'utf8'), /updated v2/, 'existing notes still receives updates');
    assert.equal(await exists(box2.pi('skills/review/SKILL.md')), false, 'untouched sibling never leaks to Pi');
    // Put all into OpenCode creates siblings for OpenCode while keeping them OUT of selective Pi across Sync!
    const putOc = await restarted.turn(box2.root, 'kit', 'let-in', 'opencode-cli', box2.home);
    assert.equal(putOc.done.find(s => s.tool === 'opencode-cli')?.report.outcome, 'installed');
    await homePass({ ...box2.share, reads: new Map() }, box2.tools, true);
    assert.equal(await exists(join(box2.home, '.config/opencode/skills/review/SKILL.md')), true, 'OpenCode receives all items');
    assert.equal(await exists(box2.pi('skills/review/SKILL.md')), false, 'selective Pi still excluded from OpenCode siblings after Sync');
    // Undo OpenCode Put all: removes the 4 newly created siblings from Library while keeping pre-existing notes in Pi!
    await restarted.undoTurn(box2.root, 'kit', putOc.before ?? null, putOc.back ?? [], box2.home);
    const libAfterOcUndo = await box2.library();
    assert.deepEqual([Object.keys(libAfterOcUndo.skill), Object.keys(libAfterOcUndo.agent), Object.keys(libAfterOcUndo.mcp)], [['notes'], [], []], 'OpenCode Put all Undo removes its 4 fresh items while preserving pre-existing notes');
    assert.equal(await exists(box2.pi('skills/notes/SKILL.md')), true, 'Pi notes preserved');
    // Mixed-box keep-out in Pi and its Undo restores selective Pi with notes alone (never all 5)!
    const mixedOff = await restarted.turn(box2.root, 'kit', 'keep-out', 'pi-cli', box2.home);
    assert.equal(await exists(box2.pi('skills/notes/SKILL.md')), false);
    await restarted.undoTurn(box2.root, 'kit', mixedOff.before ?? null, mixedOff.back ?? [], box2.home);
    assert.equal(await exists(box2.pi('skills/notes/SKILL.md')), true, 'mixed-box Undo restores notes in Pi');
    assert.equal(await exists(box2.pi('skills/review/SKILL.md')), false, 'mixed-box Undo does not leak siblings into Pi');
    // Explicit Put all into selectively filled Pi clears selective scope, runs full items pass, places all 5 items; its Undo removes the 4 fresh items and restores selective Pi!
    const widen = await restarted.turn(box2.root, 'kit', 'let-in', 'pi-cli', box2.home);
    assert.equal(widen.done.find(s => s.tool === 'pi-cli')?.report.outcome, 'installed');
    assert.deepEqual([await exists(box2.pi('skills/review/SKILL.md')), await exists(box2.pi('skills/helper.md'))], [true, true], 'explicit Put all puts all siblings in Pi');
    const widenView = (await restarted.view()).marketplaces.find(m => m.source === box2.root)!;
    assert.deepEqual([itemsOnWords(widenView, 'kit', 'pi-cli'), itemsAllIn(widenView, 'kit', 'pi-cli')], ['5 of its 5 items are on', true]);
    // Full placement still picks up genuinely new items added to marketplace.
    await put(join(box2.kit, 'skills/extra-new/SKILL.md'), skill('extra-new'));
    assert.equal((await restarted.view()).marketplaces.find(m => m.source === box2.root)?.items?.kit?.due, true, 'non-selective full placement picks up genuinely new items');
    await rm(join(box2.kit, 'skills/extra-new'), { recursive: true, force: true });
    // Undo of explicit Put all removes the 4 newly created siblings, restores selective scope, and keeps pre-existing notes in Pi.
    await restarted.undoTurn(box2.root, 'kit', widen.before ?? null, widen.back ?? [], box2.home);
    const libAfterWidenUndo = await box2.library();
    assert.deepEqual([Object.keys(libAfterWidenUndo.skill), Object.keys(libAfterWidenUndo.agent), Object.keys(libAfterWidenUndo.mcp)], [['notes'], [], []], 'explicit Put all Undo removes only its 4 fresh siblings');
    assert.equal(await exists(box2.pi('skills/notes/SKILL.md')), true, 'pre-existing notes stays in Pi');
    assert.equal(await exists(box2.pi('skills/review/SKILL.md')), false);
  } finally { await box2.cleanup(); }

  // 3. Put only must not downgrade a tool that already follows the whole plugin.
  const box3 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    await box3.turn('let-in', 'pi-cli');
    await applySkills(box3.share, box3.tools, [{ key: 'review', on: true, except: ['pi-cli'] }]);
    await box3.only('review', 'skill', 'pi-cli');
    await put(join(box3.kit, 'skills/brand-new/SKILL.md'), skill('brand-new'));
    assert.equal((await box3.view()).items?.kit?.due, true, 'Put only on a tool already following whole plugin does not downgrade it to selective');
  } finally { await box3.cleanup(); }
});

test('W23: Put only & Put all Undo cleanup preserves rows turned on elsewhere (and never deletes them on next Sync), replaced rows, standalone/outside copies in excluded tools, and settles locally on immediate Put-only rollback', async () => {
  // 1. Put only notes in Copilot CLI, then user turns notes ON in Pi before clicking Undo -> Copilot CLI copy removed, Pi copy & Library row preserved even after Sync!
  const box1 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(box1.home, '.copilot'), { recursive: true });
    await box1.turn('let-in', 'claude-cli');
    const putCop = await box1.only('notes', 'skill', 'copilot-cli');
    await applySkills(box1.share, box1.tools, [{ key: 'notes', on: true, except: ['opencode-cli'] }]);
    assert.equal(await exists(box1.pi('skills/notes/SKILL.md')), true, 'notes enabled in Pi before Undo');
    const undone = await box1.undo(putCop);
    assert.equal(undone.stopped, undefined);
    assert.equal(await exists(join(box1.home, '.copilot/skills/notes/SKILL.md')), false, 'Copilot CLI copy removed');
    const afterNotes = (await box1.library()).skill.notes;
    assert.ok(afterNotes && afterNotes.on === true && !afterNotes.except.includes('pi-cli'), 'notes remains On and wanted in Pi');
    await homePass({ ...box1.share, reads: new Map() }, box1.tools, true);
    assert.equal(await exists(box1.pi('skills/notes/SKILL.md')), true, 'next Sync keeps Pi copy intact');
  } finally { await box1.cleanup(); }

  // 2. Replaced same-key row (delete + remake under same plugin ID) before Undo -> reported held without mutating or deleting replacement!
  const box2 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    const putPi = await box2.only('notes', 'skill', 'pi-cli');
    await applySkills(box2.share, box2.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    await put(join(box2.kit, 'skills/notes/SKILL.md'), skill('notes', 'replacement content'));
    const entry = JSON.parse(await readFile(join(box2.home, '.central-knot/plugins.json'), 'utf8')).plugins.find((e: { plugin: string }) => e.plugin === 'kit');
    const kitFiles = await pluginFiles(box2.kit, { name: 'kit', source: './plugins/kit' }, box2.root);
    const [skillRead] = await readPlugin(kitFiles, entry, new Date().toISOString(), new Set([entry.id]), [], ['pi-cli']);
    await applySkills(box2.share, box2.tools, [], { source: { ...skillRead!, bringBack: new Set(['notes']) } as never });
    const replacementHash = (await box2.library()).skill.notes!.hash;
    const undone = await box2.undo(putPi);
    assert.equal(undone.done.find(s => s.action === 'items-back')?.report.outcome, 'held', 'replaced row reported held');
    assert.deepEqual(notUndone(putPi.back!, undone.done), [], 'held reversal + cleanup settles');
    assert.equal((await box2.library()).skill.notes?.hash, replacementHash, 'replaced Library row preserved');
    assert.equal((await box2.library()).skill.notes?.on, true, 'replaced Library row stays On');
    assert.match(await readFile(box2.pi('skills/notes/SKILL.md'), 'utf8'), /replacement content/, 'replacement file preserved');
  } finally { await box2.cleanup(); }

  // 3. Standalone / outside shared copy in a previously excluded tool preserves the Library row on Undo cleanup.
  const box3 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
  try {
    await mkdir(join(box3.home, '.copilot'), { recursive: true });
    await box3.turn('let-in', 'claude-cli');
    const putCop = await box3.only('notes', 'skill', 'copilot-cli');
    // Drop a shared-folder outside copy read by Pi (a previously excluded tool).
    await put(join(box3.home, '.agents/skills/notes/SKILL.md'), skill('notes', 'shared copy'));
    const undone = await box3.undo(putCop);
    assert.equal(undone.stopped, undefined);
    assert.equal(await exists(join(box3.home, '.copilot/skills/notes/SKILL.md')), false, 'Copilot CLI copy removed');
    assert.ok((await box3.library()).skill.notes, 'row preserved when disk.outside copy exists in previously excluded tool');
  } finally { await box3.cleanup(); }

  // 4. Put only immediate rollback when placement fails without offering Undo settles proven transient row locally.
  if (!lockSkip) {
    const box4 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli'] });
    try {
      await mkdir(join(box4.home, '.copilot/skills'), { recursive: true });
      await box4.turn('let-in', 'claude-cli');
      const failed = await withLock(join(box4.home, '.copilot/skills'), 'dir-readonly', () => box4.only('notes', 'skill', 'copilot-cli'));
      assert.deepEqual(failed.back, [], 'failed Put only rolls back without offering Undo');
      assert.equal((await box4.library()).skill.notes, undefined, 'immediate rollback removes transient Library row locally');
    } finally { await box4.cleanup(); }
  }

  // 5. Put all Undo with cleaned kind followed by failing kind + cleanup-only retry (and changed row between retries).
  if (!lockSkip) {
    const box5 = await kitHome({ tools: ['claude-cli', 'pi-cli'] });
    try {
      await box5.turn('let-in', 'claude-cli');
      const placed = await box5.turn('let-in', 'pi-cli');
      const origSave = agentKind.save;
      let failOnce = true;
      agentKind.save = async (homeDir, library) => {
        if (failOnce && !library.items.helper) { failOnce = false; throw new Error('disk full'); }
        return origSave(homeDir, library);
      };
      let first: Awaited<ReturnType<typeof box5.undo>>;
      try {
        first = await box5.undo(placed);
      } finally {
        agentKind.save = origSave;
      }
      const left = notUndone(placed.back!, first.done);
      assert.deepEqual(left.map(op => op.action), ['cleanup-items'], 'cleaned skills + failing agents leaves cleanup-items retry');
      assert.deepEqual(Object.keys((await box5.library()).skill), [], 'already-cleaned skills kind stayed removed');
      assert.ok((await box5.library()).agent.helper, 'failed agents kind still present before retry');
      // Recreate a same-key skill between retries -> already-removed candidate must NOT touch it; turn helper On -> disqualified on retry!
      // Also turn kit Off in plugins.json before cleanup-only retry -> cleanup-only retry must NOT re-restore priorEntry over newer plugins.json state!
      await put(box5.pi('skills/notes/SKILL.md'), skill('notes', 'recreated by user'));
      await applySkills(box5.share, box5.tools, [{ key: 'notes', on: true, except: [] }]);
      await applyAgents(box5.share, box5.tools, [{ key: 'helper', on: true, except: [] }]);
      const pluginsPath = join(box5.home, '.central-knot/plugins.json');
      const recBeforeRetry = JSON.parse(await readFile(pluginsPath, 'utf8')) as { plugins: PluginEntry[] };
      recBeforeRetry.plugins.find(e => e.plugin === 'kit')!.on = false;
      await writeFile(pluginsPath, JSON.stringify(recBeforeRetry, null, 2));
      const retry = await box5.markets.undoTurn(box5.root, 'kit', placed.before ?? null, left, box5.home);
      assert.equal(retry.stopped, undefined);
      assert.deepEqual(notUndone(left, retry.done), [], 'cleanup-only retry settles');
      assert.equal((JSON.parse(await readFile(pluginsPath, 'utf8')) as { plugins: PluginEntry[] }).plugins.find(e => e.plugin === 'kit')?.on, false, 'cleanup-only retry skips re-restoring plugins.json');
      assert.ok((await box5.library()).skill.notes, 'recreated skill between retries untouched');
      assert.ok((await box5.library()).agent.helper, 'turned-on agent between retries preserved');
      assert.equal((await box5.library()).mcp.relay, undefined, 'untouched mcp cleaned up on retry');
    } finally { await box5.cleanup(); }
  }
});

test('W23-R1 #1: Same-tool Off-then-On holds old placement Undo while enabling a different tool alone still reverses original tool', async () => {
  const b1 = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(b1.home, '.config/opencode'), { recursive: true });
    await b1.turn('let-in', 'claude-cli');
    const putPi = await b1.only('notes', 'skill', 'pi-cli');
    assert.equal(await exists(b1.pi('skills/notes/SKILL.md')), true);
    const cur = (await b1.library()).skill.notes!;
    await applySkills(b1.share, b1.tools, [{ key: 'notes', on: false, except: [...cur.except] }]);
    await applySkills(b1.share, b1.tools, [{ key: 'notes', on: true, except: [...cur.except] }]);
    assert.equal(await exists(b1.pi('skills/notes/SKILL.md')), true, 'Pi copy is back on disk after Off-then-On');
    const undone = await b1.undo(putPi);
    assert.equal(undone.done.find(s => s.action === 'items-back')?.report.outcome, 'held', 'old placement Undo reports held after same-tool Off-then-On');
    assert.equal(await exists(b1.pi('skills/notes/SKILL.md')), true, 'Pi copy survives old placement Undo');
    assert.equal((await b1.library()).skill.notes?.on, true, 'Library row stays On');
  } finally { await b1.cleanup(); }

  // Counter-check: enabling ONLY OpenCode (a different tool) still reverses Pi while preserving OpenCode.
  const b1b = await kitHome({ tools: ['claude-cli', 'pi-cli', 'opencode-cli'] });
  try {
    await mkdir(join(b1b.home, '.config/opencode'), { recursive: true });
    await b1b.turn('let-in', 'claude-cli');
    const putPi = await b1b.only('notes', 'skill', 'pi-cli');
    const cur = (await b1b.library()).skill.notes!;
    await applySkills(b1b.share, b1b.tools, [{ key: 'notes', on: true, except: cur.except.filter(t => t !== 'opencode-cli'), writeIn: 'opencode-cli' }], { writeIn: 'opencode-cli' });
    const undone = await b1b.undo(putPi);
    assert.deepEqual(notUndone(putPi.back!, undone.done), []);
    assert.equal(await exists(b1b.pi('skills/notes/SKILL.md')), false, 'Pi copy removed when only OpenCode was turned On');
    assert.equal(await exists(join(b1b.home, '.config/opencode/skills/notes/SKILL.md')), true, 'OpenCode copy preserved');
  } finally { await b1b.cleanup(); }
});

test('W23-R1 #2: First-placement Pi Put all Undo preserves edited working file before Sync', async () => {
  const b2 = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'] });
  try {
    const putAll = await b2.turn('let-in', 'pi-cli');
    assert.equal(putAll.before, null, 'first-placement Put all starts with before === null');
    const piPath = b2.pi('skills/notes/SKILL.md');
    const edited = skill('notes', 'personal edit before sync');
    await writeFile(piPath, edited);
    const undone = await b2.undo(putAll);
    assert.deepEqual(notUndone(putAll.back!, undone.done), [], 'Undo settles without pending retry');
    assert.equal(undone.done.find(s => s.action === 'items-back')?.report.outcome, 'held', 'edited Pi copy reported held');
    assert.equal(await exists(piPath), true, 'edited working file survives first-placement Pi Put all Undo');
    assert.equal(await readFile(piPath, 'utf8'), edited, 'edited bytes preserved on disk');
    await homePass({ ...b2.share, reads: new Map() }, b2.tools, true);
    assert.equal(await readFile(piPath, 'utf8'), edited, 'edited bytes survive subsequent Sync');
    assert.ok((await b2.library()).skill.notes, 'edited item preserved in Library');
  } finally { await b2.cleanup(); }
});

test('W23-R1 #7: Kind-aware allowsNewItems skips unsupported Antigravity agent on itemsView and Update after Pi Undo', async () => {
  const b7 = await kitHome({ tools: ['claude-cli', 'pi-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(b7.home, '.gemini/config'), { recursive: true });
    await b7.turn('let-in', 'antigravity-cli');
    await put(join(b7.kit, 'agents/scout.md'), '---\nname: scout\ndescription: Scouts.\n---\nScout.\n');
    const placedPi = await b7.turn('let-in', 'pi-cli');
    await b7.undo(placedPi);
    assert.equal((await b7.library()).agent.scout, undefined, 'scout cleaned up on Pi Undo');
    const viewAfterUndo = (await b7.markets.view(true)).marketplaces.find(e => e.source === b7.root)!;
    assert.equal(viewAfterUndo.items?.kit?.ready, undefined, 'Antigravity-only whole follower does not mark unsupported agent scout ready');
    assert.equal(viewAfterUndo.items?.kit?.due, undefined, 'Antigravity-only whole follower does not mark unsupported agent scout due');
    assert.equal((await b7.markets.pendingUpdates(b7.home)).ops.some(op => op.action === 'update-items' || op.action === 'install-items'), false, 'pendingUpdates skips unsupported agent scout');
    await b7.markets.items(b7.root, 'team', 'kit', ['antigravity-cli'], b7.home, false, true);
    assert.equal((await b7.library()).agent.scout, undefined, 'Update after Pi Undo creates no ghost scout agent shelf row');
    await b7.only('notes', 'skill', 'pi-cli');
    const viewSel = (await b7.markets.view(true)).marketplaces.find(e => e.source === b7.root)!;
    assert.equal(viewSel.items?.kit?.ready, undefined, 'selective Pi + whole Antigravity still does not mark unsupported agent scout ready');
    await b7.markets.items(b7.root, 'team', 'kit', ['pi-cli', 'antigravity-cli'], b7.home, false, true);
    assert.equal((await b7.library()).agent.scout, undefined, 'Update with selective Pi + whole Antigravity creates no ghost scout agent row');
  } finally { await b7.cleanup(); }
});

test('W23-R1 #8: Older root-skill migration preserves recognized replacement key and retargets profiles when plugin entry.on === false', async () => {
  const b8 = await rootHome();
  try {
    const old = await earlierHome(b8);
    await saveProfile(b8.share, { name: 'OffRoot', items: [rootId('root-fixture', old)] });
    await b8.turnOf('root-fixture', 'off');
    assert.equal(pluginEntryOf((await readPluginRecord(b8.home)).record, b8.root, 'root-fixture')?.on, false, 'plugin entry is Off before move');
    const ran = await rootAtPinB(b8);
    const skills = await b8.skills();
    assert.ok(skills['root-fixture'], 'recognized replacement root key created while plugin entry.on === false');
    assert.equal(skills['root-fixture']!.on, false, 'migrated root skill preserves Off placement');
    assert.equal(skills[old]?.source, undefined, 'old folder-key skill dropped');
    assert.deepEqual(await profileIds(b8), [`OffRoot: ${rootId('root-fixture')}`], 'saved profile retargeted to new root key');
    assert.equal(ran.reports.some(r => r.message.includes('still names')), false, 'no stale-profile warning once migrated');
  } finally { await b8.cleanup(); }
});

test('itemsView marks unmaterialized offered lines create-eligible only when a non-selective items-only follower holds that kind', async () => {
  const box = await kitHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'antigravity-cli'] });
  try {
    await mkdir(join(box.home, '.gemini/config'), { recursive: true });
    // Put only in Pi (selective) and Copilot CLI (native): untouched siblings stay state: 'new' WITHOUT canCreate.
    await box.only('notes', 'skill', 'pi-cli');
    await box.only('notes', 'skill', 'copilot-cli');
    const afterPutOnly = (await box.view()).items?.kit?.lines ?? [];
    const selReview = afterPutOnly.find(line => line.kind === 'skill' && line.key === 'review')!;
    const selHelper = afterPutOnly.find(line => line.kind === 'agent' && line.key === 'helper')!;
    assert.deepEqual([selReview.state, selReview.canCreate, selHelper.state, selHelper.canCreate], ['new', undefined, 'new', undefined]);

    // Whole placement into Antigravity (holds skills & mcp, NOT agents): skill becomes create-eligible, agent stays not create-eligible.
    await box.turn('let-in', 'antigravity-cli');
    await put(join(box.kit, 'skills/fresh/SKILL.md'), skill('fresh'));
    const afterAntigravity = (await box.view()).items?.kit?.lines ?? [];
    const freshSkill = afterAntigravity.find(line => line.kind === 'skill' && line.key === 'fresh')!;
    const helperAgent = afterAntigravity.find(line => line.kind === 'agent' && line.key === 'helper')!;
    assert.deepEqual([freshSkill.state, freshSkill.canCreate], ['new', true]);
    assert.deepEqual([helperAgent.state, helperAgent.canCreate], ['new', undefined]);

    // Whole placement into Pi (holds agents too): newly added agent becomes create-eligible.
    await box.turn('let-in', 'pi-cli');
    await put(join(box.kit, 'agents/scout.md'), '---\nname: scout\ndescription: Scouts.\n---\nScout.\n');
    const afterPiWhole = (await box.view()).items?.kit?.lines ?? [];
    const scoutAgent = afterPiWhole.find(line => line.kind === 'agent' && line.key === 'scout')!;
    assert.deepEqual([scoutAgent.state, scoutAgent.canCreate], ['new', true]);
  } finally { await box.cleanup(); }
});

test('Only in names a failed linked removal and does not say it was uninstalled', { skip: lockSkip }, async () => {
  const box = await kitHome({ tools: ['pi-cli', 'opencode-cli'] });
  try {
    await box.turn('on');
    const skills = join(box.home, '.config/opencode/skills');
    const changed = await withLock(skills, 'dir-readonly', () => box.markets.turn(box.root, 'kit', 'on', undefined, box.home, undefined, undefined, ['pi-cli']));
    assert.equal(await exists(join(skills, 'notes/SKILL.md')), true);
    assert.equal(changed.done.find(step => step.tool === 'opencode-cli')?.report.outcome, 'failed');
  } finally { await box.cleanup(); }
});

test('A changed sibling reaches the full destination only, including after narrowing and widening a Put only placement', async () => {
  const box = await kitHome({ tools: ['pi-cli', 'opencode-cli'] });
  try {
    await box.turn('let-in', 'opencode-cli');
    await box.only('notes');
    const choose = (scope: HarnessId[] | 'all') => box.markets.turn(box.root, 'kit', 'on', undefined, box.home, undefined, undefined, scope);
    await choose(['opencode-cli']);
    await choose('all');
    assert.equal(await exists(box.pi('skills/notes/SKILL.md')), true);
    assert.equal(await exists(box.pi('skills/review/SKILL.md')), false);
    await put(join(box.kit, 'skills/review/SKILL.md'), skill('review', 'updated sibling'));
    const compared = await box.markets.pendingUpdates(box.home, true);
    assert.deepEqual(compared.ops.filter(op => op.action === 'update-items').map(op => op.tool), ['opencode-cli']);
    assert.equal(await exists(box.pi('skills/review/SKILL.md')), false);
  } finally { await box.cleanup(); }
});
