// Shared disk-writing marketplace and whole-home snapshot fixture for plugin round-trip invariant tests.
// Exercises all six tools at their real discovery paths (including explicit Copilot CLI cached and live-folder paths)
// with local catalogs, real Library passes (`settleMs: 0`), and zero subprocesses.
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { agentKind } from '../src/agents.ts';
import { appendHistory } from '../src/history.ts';
import { homePass } from '../src/homepass.ts';
import { createMarketplaces, type MarketplaceEngine, type MarketplaceHost } from '../src/marketplaces.ts';
import { readPluginRecord, savePluginRecord, type PluginEntry, type PluginRecord } from '../src/pluginrecord.ts';
import * as engine from '../src/plugins.ts';
import { serverKind } from '../src/servers.ts';
import { libraryGate, readTree, type ShareContext } from '../src/share.ts';
import { skillKind } from '../src/skills.ts';
import type { HarnessId } from '../src/types.ts';
import { slashPath } from './wincompat.ts';

export const ALL_TOOLS: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
export const NATIVE_TOOLS: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
export const ITEM_TOOLS: HarnessId[] = ['pi-cli', 'opencode-cli', 'antigravity-cli'];

export const putFile = async (path: string, text: string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, text); };
const CONTROL_BODY = '---\nname: control-off\ndescription: Unrelated Off control skill.\n---\n\nControl body.\n';
let controlHashPromise: Promise<string> | undefined;
const controlSkillHash = () => (controlHashPromise ??= (async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-ctrl-hash-'));
  try { await writeFile(join(dir, 'SKILL.md'), CONTROL_BODY); return (await readTree(dir)).hash; }
  finally { await rm(dir, { recursive: true, force: true }); }
})());
const readJson = async <T = Record<string, unknown>>(path: string, fallback: T): Promise<T> =>
  readFile(path, 'utf8').then(text => JSON.parse(text) as T, () => fallback);
const writeJson = (path: string, value: unknown) => putFile(path, `${JSON.stringify(value, null, 2)}\n`);

export interface PluginPayload {
  plugin?: string;
  version?: string;
  skills?: Record<string, string>;
  agent?: { name: string; body: string };
  mcp?: { name: string; command: string; args: string[] };
}

/** Writes a local catalog plugin containing 2 skills, 1 agent, and 1 plain MCP server (overridable per case). */
export async function writeCatalog(root: string, marketName: string, plugins: PluginPayload[]) {
  await writeJson(join(root, '.claude-plugin/marketplace.json'), {
    name: marketName,
    plugins: plugins.map(p => ({ name: p.plugin ?? 'kit', source: `./plugins/${p.plugin ?? 'kit'}`, version: p.version ?? '1.0.0' })),
  });
  for (const p of plugins) {
    const name = p.plugin ?? 'kit', dir = join(root, `plugins/${name}`), ver = p.version ?? '1.0.0';
    await writeJson(join(dir, '.claude-plugin/plugin.json'), { name, version: ver });
    const skills = p.skills ?? {
      'alpha-skill': `---\nname: alpha-skill\ndescription: Alpha skill (${name}).\n---\nAlpha body for ${name}.\n`,
      'beta-skill': `---\nname: beta-skill\ndescription: Beta skill (${name}).\n---\nBeta body for ${name}.\n`,
    };
    for (const [skill, body] of Object.entries(skills)) await putFile(join(dir, `skills/${skill}/SKILL.md`), body);
    const agent = p.agent ?? { name: 'kit-agent', body: `---\nname: kit-agent\ndescription: Agent for ${name}.\n---\nReview with ${name}.\n` };
    await putFile(join(dir, `agents/${agent.name}.md`), agent.body);
    const mcp = p.mcp ?? { name: 'kit-mcp', command: 'npx', args: ['-y', `${name}-mcp`] };
    await writeJson(join(dir, '.mcp.json'), { mcpServers: { [mcp.name]: { command: mcp.command, args: mcp.args } } });
  }
}

/** Walks `dir` capturing every regular file (relative path -> UTF-8 bytes) and symlink (`link:<target>`), ignoring empty dirs. */
export async function walkTree(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const visit = async (cur: string) => {
    for (const entry of (await readdir(cur, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(cur, entry.name);
      const info = await lstat(full);
      if (info.isSymbolicLink()) out[slashPath(relative(dir, full))] = `link:${await readlink(full)}`;
      else if (info.isDirectory()) await visit(full);
      else if (info.isFile()) out[slashPath(relative(dir, full))] = await readFile(full, 'utf8');
    }
  };
  await visit(dir);
  return out;
}

export interface HomeSnapshot {
  toolDisk: Record<string, string>;
  records: { plugins: unknown; skills: unknown; agents: unknown; mcp: unknown };
  sync: string | undefined;
  historyEvents: unknown[];
  versions: Record<string, string>;
}

/** Captures tool disk files/links, all 4 JSON records (ordered), sync.json, append-only History events, and stored versions. */
export async function snapshotHome(home: string): Promise<HomeSnapshot> {
  const all = await walkTree(home);
  const toolDisk: Record<string, string> = {}, versions: Record<string, string> = {};
  for (const [rel, val] of Object.entries(all)) {
    if (!rel.startsWith('.central-knot/')) toolDisk[rel] = val;
    else if (rel.startsWith('.central-knot/items/')) versions[rel] = val;
  }
  const parse = (rel: string) => (all[rel] ? JSON.parse(all[rel]!) : undefined);
  const history = parse('.central-knot/history.json') as { events?: unknown[] } | undefined;
  return {
    toolDisk,
    records: {
      plugins: parse('.central-knot/plugins.json'),
      skills: parse('.central-knot/skills.json'),
      agents: parse('.central-knot/agents.json'),
      mcp: parse('.central-knot/mcp.json'),
    },
    sync: all['.central-knot/sync.json'],
    historyEvents: history?.events ?? [],
    versions,
  };
}

export interface InvariantHomeOptions {
  tools?: HarnessId[];
  /** Extra catalogs to register alongside primary `market` (e.g. same-named marketplace). */
  extraCatalogs?: { dir: string; name: string; plugins: PluginPayload[] }[];
  plugins?: PluginPayload[];
  /** Seed Copilot CLI marketplace registration as a live directory source instead of a cached git source. */
  copilotLive?: boolean;
  /** Override which source Claude Code claims for `team` (for same-name held refusal tests). */
  claudeClaimsSource?: string;
  /** Initial `plugins.json` entries (after `other-plugin` control entry if omitted). */
  initialEntries?: PluginEntry[];
  /** Hook before native install runs (e.g. to simulate a transient install failure). */
  onInstall?: (plugin: string, tool: HarnessId) => string | undefined;
}

/** Fresh isolated home with all 6 tools' config containers, all 4 Central Knot records, unrelated Off control row, and disk-writing native fakes. */
export async function createInvariantHome(options: InvariantHomeOptions = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-undo-inv-')));
  const home = join(base, 'home');
  const market = join(base, 'market');
  const tools = [...(options.tools ?? ALL_TOOLS)];
  const calls: string[] = [];
  const at = (rel: string) => join(home, rel);

  await writeCatalog(market, 'team', options.plugins ?? [{ plugin: 'kit' }, { plugin: 'other-plugin' }]);
  const extraRoots: Record<string, string> = {};
  for (const extra of options.extraCatalogs ?? []) {
    const root = join(base, extra.dir);
    extraRoots[extra.dir] = root;
    await writeCatalog(root, extra.name, extra.plugins);
  }

  // Seed valid config containers for all 6 tools in parallel.
  await Promise.all([
    mkdir(at('.claude/skills'), { recursive: true }),
    mkdir(at('.claude/agents'), { recursive: true }),
    writeJson(at('.claude.json'), { mcpServers: { keep: { command: 'echo', args: ['keep'] } } }),
    writeJson(at('.claude/settings.json'), {}),
    writeJson(at('.claude/plugins/installed_plugins.json'), { version: 2, plugins: {} }),
    writeJson(at('.claude/plugins/known_marketplaces.json'), {
      team: { source: { source: 'git', url: options.claudeClaimsSource ?? market } },
    }),
    mkdir(at('.copilot/skills'), { recursive: true }),
    mkdir(at('.copilot/agents'), { recursive: true }),
    writeJson(at('.copilot/mcp-config.json'), { mcpServers: { keep: { type: 'local', command: 'echo', args: ['keep'], tools: ['*'] } } }),
    writeJson(at('.copilot/config.json'), { installedPlugins: [] }),
    writeJson(at('.copilot/settings.json'), {
      extraKnownMarketplaces: {
        team: { source: options.copilotLive ? { source: 'directory', path: market } : { source: 'git', url: market } },
      },
    }),
    mkdir(at('.codex/skills'), { recursive: true }),
    mkdir(at('.codex/agents'), { recursive: true }),
    putFile(at('.codex/config.toml'), `[marketplaces.team]\nsource = "${market}"\n`),
    mkdir(at('.pi/agent/skills'), { recursive: true }),
    writeJson(at('.pi/agent/mcp.json'), { mcpServers: { keep: { command: 'echo', args: ['keep'] } } }),
    mkdir(at('.config/opencode/skills'), { recursive: true }),
    mkdir(at('.config/opencode/agents'), { recursive: true }),
    writeJson(at('.config/opencode/opencode.json'), { mcp: { keep: { type: 'local', command: ['echo', 'keep'] } } }),
    mkdir(at('.gemini/config/skills'), { recursive: true }),
    writeJson(at('.gemini/config/mcp_config.json'), { mcpServers: { keep: { command: 'echo', args: ['keep'] } } }),
  ]);

  const copyDir = async (from: string, to: string) => {
    for (const [rel, body] of Object.entries(await walkTree(from))) await putFile(join(to, rel), body);
  };
  const codexWithoutPlugin = async (id: string) => {
    const raw = await readFile(at('.codex/config.toml'), 'utf8').catch(() => '');
    const kept = raw.split(/^(?=\[)/m).filter(table => !table.startsWith(`[plugins."${id}"`)).join('').trimEnd();
    return kept ? `${kept}\n` : '';
  };
  const editJson = async (rel: string, mutate: (obj: Record<string, unknown>) => void) => {
    const cur = await readJson<Record<string, unknown>>(at(rel), {});
    mutate(cur);
    await writeJson(at(rel), cur);
  };

  /** Installs `plugin` from catalog folder `srcRoot` into `tool`'s real discovery paths. */
  const installOnDisk = async (srcRoot: string, marketName: string, plugin: string, tool: HarnessId, opts: { off?: boolean; version?: string; claudeOptions?: Record<string, unknown>; codexExtra?: string } = {}) => {
    const cat = await readJson<{ plugins: { name: string; version?: string }[] }>(join(srcRoot, '.claude-plugin/marketplace.json'), { plugins: [] });
    const ver = opts.version ?? cat.plugins.find(p => p.name === plugin)?.version ?? '1.0.0';
    const srcPlugin = join(srcRoot, `plugins/${plugin}`);
    const id = `${plugin}@${marketName}`;
    if (tool === 'claude-cli') {
      const dest = at(`.claude/plugins/cache/${marketName}/${plugin}/${ver}`);
      await copyDir(srcPlugin, dest);
      await editJson('.claude/plugins/installed_plugins.json', obj => {
        const plugins = (obj.plugins ?? {}) as Record<string, unknown>;
        plugins[id] = [{ scope: 'user', installPath: dest, version: ver }];
        obj.version = 2;
        obj.plugins = plugins;
      });
      if (opts.off || opts.claudeOptions) {
        await editJson('.claude/settings.json', obj => {
          if (opts.off) obj.enabledPlugins = { ...(obj.enabledPlugins as Record<string, unknown> | undefined), [id]: false };
          if (opts.claudeOptions) obj.pluginConfigs = { ...(obj.pluginConfigs as Record<string, unknown> | undefined), [id]: { options: opts.claudeOptions } };
        });
      }
      return ver;
    }
    if (tool === 'copilot-cli') {
      const settings = await readJson<Record<string, unknown>>(at('.copilot/settings.json'), {});
      const reg = ((settings.extraKnownMarketplaces as Record<string, { source?: { source?: string; path?: string } }> | undefined)?.[marketName])?.source;
      if (reg?.source === 'directory' && reg.path) {
        await editJson('.copilot/settings.json', obj => {
          obj.enabledPlugins = { ...(obj.enabledPlugins as Record<string, unknown> | undefined), [id]: !opts.off };
        });
        return ver;
      }
      const dest = at(`.copilot/plugins/cache/${marketName}/${plugin}/${ver}`);
      await copyDir(srcPlugin, dest);
      await editJson('.copilot/config.json', obj => {
        const list = ((obj.installedPlugins as { name: string; marketplace: string }[] | undefined) ?? [])
          .filter(each => !(each.name === plugin && each.marketplace === marketName));
        list.push({ name: plugin, marketplace: marketName, version: ver, cache_path: dest, enabled: !opts.off } as unknown as { name: string; marketplace: string });
        obj.installedPlugins = list;
      });
      return ver;
    }
    if (tool === 'codex-cli') {
      const dest = at(`.codex/plugins/cache/${marketName}/${plugin}/${ver}`);
      await copyDir(srcPlugin, dest);
      const baseToml = await codexWithoutPlugin(id);
      const extra = opts.codexExtra ? `${opts.codexExtra}\n` : '';
      await putFile(at('.codex/config.toml'), `${baseToml.trimEnd()}\n\n[plugins."${id}"]\nenabled = ${opts.off ? 'false' : 'true'}\n${extra}`);
      return ver;
    }
    throw new Error(`Not a native plugin tool: ${tool}`);
  };

  const share: ShareContext = {
    home, mode: 'custom', read: async () => [], build: 'test',
    settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0,
  };
  const host: MarketplaceHost = {
    home: () => ({ home, actual: false }),
    read: async () => ({ tools: [...tools], snapshots: [] }),
    writeAccess: async () => ({ allowed: true }),
    dataDir: join(base, 'data'),
    pickFolder: async () => undefined,
    openExternal: async () => {},
    changed: () => {},
    leftOut: async () => [],
    share: () => share,
  };

  const use: MarketplaceEngine = {
    findClis: async () => ({ binaries: { 'claude-cli': '/bin/true', 'copilot-cli': '/bin/true', 'codex-cli': '/bin/true' }, apps: {} }),
    checkAccess: (ctx, source) => engine.checkAccess(ctx, source),
    addMarketplace: async (_ctx, catalog, tool) => { calls.push(`list ${catalog.name} ${tool}`); return { outcome: 'added', message: 'Added.', runs: [] }; },
    readCatalog: (ctx, source) => engine.readCatalog(ctx, source),
    readRemotePlugin: async () => ({ problem: 'not in tests' }),
    install: async (_ctx, catalog, plugin, tool) => {
      calls.push(`install ${plugin} ${tool}`);
      const fail = options.onInstall?.(plugin, tool);
      if (fail) return { tool, outcome: 'failed', message: fail, runs: [], changed: false };
      const ver = await installOnDisk(catalog.root!, catalog.name, plugin, tool);
      return { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true, version: ver };
    },
    uninstall: async (_ctx, marketName, plugin, tool) => {
      calls.push(`uninstall ${plugin}@${marketName} ${tool}`);
      const id = `${plugin}@${marketName}`;
      if (tool === 'claude-cli') {
        await editJson('.claude/plugins/installed_plugins.json', obj => {
          const plugins = (obj.plugins ?? {}) as Record<string, unknown>;
          delete plugins[id];
          obj.plugins = plugins;
        });
        await rm(at(`.claude/plugins/cache/${marketName}/${plugin}`), { recursive: true, force: true });
        await editJson('.claude/settings.json', obj => {
          const enabled = obj.enabledPlugins as Record<string, unknown> | undefined;
          if (enabled) { delete enabled[id]; if (!Object.keys(enabled).length) delete obj.enabledPlugins; }
          const cfg = obj.pluginConfigs as Record<string, unknown> | undefined;
          if (cfg) { delete cfg[id]; if (!Object.keys(cfg).length) delete obj.pluginConfigs; }
        });
      } else if (tool === 'copilot-cli') {
        const settings = await readJson<Record<string, unknown>>(at('.copilot/settings.json'), {});
        const reg = ((settings.extraKnownMarketplaces as Record<string, { source?: { source?: string } }> | undefined)?.[marketName])?.source;
        if (reg?.source === 'directory') {
          await editJson('.copilot/settings.json', obj => {
            obj.enabledPlugins = { ...(obj.enabledPlugins as Record<string, unknown> | undefined), [id]: false };
          });
        } else {
          await editJson('.copilot/config.json', obj => {
            obj.installedPlugins = ((obj.installedPlugins as { name: string; marketplace: string }[] | undefined) ?? [])
              .filter(each => !(each.name === plugin && each.marketplace === marketName));
          });
          await rm(at(`.copilot/plugins/cache/${marketName}/${plugin}`), { recursive: true, force: true });
        }
      } else if (tool === 'codex-cli') {
        await putFile(at('.codex/config.toml'), await codexWithoutPlugin(id));
        await rm(at(`.codex/plugins/cache/${marketName}/${plugin}`), { recursive: true, force: true });
      }
      return { tool, outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true };
    },
    update: async (_ctx, _cat, plugin, tool) => { calls.push(`update ${plugin} ${tool}`); return { tool, outcome: 'updated', message: 'Updated.', runs: [], changed: true }; },
    setPart: async (_ctx, marketName, plugin, part, tool, on) => { calls.push(`part ${part.name}@${plugin}@${marketName} ${tool} ${on}`); return { tool, outcome: on ? 'part-on' : 'part-off', message: '', runs: [], changed: true }; },
    setSkill: async (_ctx, marketName, plugin, skill, tool, on) => { calls.push(`skill ${skill}@${plugin}@${marketName} ${tool} ${on}`); return { tool, outcome: on ? 'skill-on' : 'skill-off', message: '', runs: [], changed: true }; },
    setWhole: async (ctx, marketName, plugin, tool, on, source) => {
      calls.push(`whole ${plugin}@${marketName} ${tool} ${on}`);
      const id = `${plugin}@${marketName}`;
      if (tool === 'codex-cli') return engine.setWhole(ctx, marketName, plugin, tool, on, source);
      if (tool === 'claude-cli') {
        await editJson('.claude/settings.json', obj => {
          obj.enabledPlugins = { ...(obj.enabledPlugins as Record<string, unknown> | undefined), [id]: on };
        });
      } else if (tool === 'copilot-cli') {
        const cfg = await readJson<{ installedPlugins?: Record<string, unknown>[] }>(at('.copilot/config.json'), {});
        const hit = cfg.installedPlugins?.find(each => each.name === plugin && each.marketplace === marketName);
        if (hit) {
          hit.enabled = on;
          await writeJson(at('.copilot/config.json'), cfg);
        } else {
          await editJson('.copilot/settings.json', obj => {
            obj.enabledPlugins = { ...(obj.enabledPlugins as Record<string, unknown> | undefined), [id]: on };
          });
        }
      }
      return { tool, outcome: on ? 'plugin-on' : 'plugin-off', message: '', runs: [], changed: true };
    },
  };

  const markets = createMarketplaces(host, use, []);

  // Seed all 4 Central Knot records, a real stored version file on the Off control skill, and 1 prior History event.
  const controlHash = await controlSkillHash();
  const controlAt = new Date(Date.now() - 60_000).toISOString();
  const controlItem = {
    key: 'control-off', name: 'control-off', on: false, unplaced: true as const, hash: controlHash,
    versions: [{ hash: controlHash, at: controlAt, from: { how: 'found' as const } }],
    except: [] as HarnessId[], applied: {}, own: {},
  };
  const initialRecord: PluginRecord = {
    tools: [...tools],
    knows: [...ALL_TOOLS],
    plugins: options.initialEntries ?? [{ id: 'other-id', source: market, marketName: 'team', plugin: 'other-plugin', on: false, except: [...ALL_TOOLS] }],
  };
  await Promise.all([
    savePluginRecord(home, initialRecord),
    putFile(at(`.central-knot/items/skills/control-off/versions/${controlHash}/SKILL.md`), CONTROL_BODY),
    skillKind.save(home, { folders: {}, items: { 'control-off': controlItem } }),
    agentKind.save(home, { folders: {}, items: {} }),
    serverKind.save(home, { folders: {}, items: {} }),
    appendHistory(share, [{ id: 'baseline-control-1', at: controlAt, kind: 'off', item: 'control-off', key: 'control-off', of: 'skill', cause: 'switch', version: controlHash, losers: [], orderProved: true }]),
  ]);

  let added = false;
  const settle = async () => {
    const ctx = { ...share, reads: new Map() };
    await libraryGate(ctx, { start: true });
    await homePass({ ...share, reads: new Map() }, tools, true);
    if (!added) {
      added = true;
      await markets.add(market);
      for (const root of Object.values(extraRoots)) await markets.add(root);
    } else {
      await markets.view();
    }
  };
  const pluginRecord = async () => (await readPluginRecord(home)).record;

  return {
    base, home, market, extraRoots, tools, calls, share, host, markets, at,
    installOnDisk, settle, pluginRecord,
    cleanup: () => rm(base, { recursive: true, force: true }),
  };
}
