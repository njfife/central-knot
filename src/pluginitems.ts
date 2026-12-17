// What each plugin installed whole in a tool brings: its skills, MCP servers, agents and hooks, read with the home (main
// process) from the tool's own records and its own copy of the plugin, as that tool reads it. Files only: nothing is run, and a
// copy that can't be read is said, never a reason the personal items go missing. Also what a tool's own settings add to its
// sessions besides those plugins (sessionSettings), read with its instruction file. The page's lines from both: sessionhooks.ts.
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installedContents, readHooks } from './catalogdetail.ts';
import { pluginMcpFacts } from './mcp.ts';
import { openCodeSettings } from './harnesses.ts';
import { readJsonc, readTomlTables } from './textedit.ts';
import { nameOfFile, record, text } from './values.ts';
import { installedCopies, installedPlugins, registeredMarketplaces, type PluginContext } from './plugins.ts';
import { keptOff, loadsKind, prettyJson, samePart } from './pluginstatus.ts';
import { entryOf, readPluginRecord } from './pluginrecord.ts';
import { takesPlugins } from './presence.ts';
import { sha256 } from './share.ts';
import type { DeclaredHook, HarnessId, InstalledPlugin, InstructionFile, NamedPart, PartKind, PluginItem } from './types.ts';

/** Why a copy's items couldn't be listed, when its record says it is there. */
export const UNREADABLE = 'Its files couldn’t be read.';

/**
 * Every plugin installed whole in these tools, with what it brings. Codex leaves a plugin's agents out (it copies them but
 * never loads them, capability-data Appendix D), so its copies list none. Its hooks are kept as its copy declares them
 * (sessionhooks.ts draws those that can add text); commands and the rest stay on the plugin's page.
 * Names, descriptions, and for skills their listed path and real folder: no companion files are opened or hashed,
 * and only an opened item reads its files (readItemTexts, skills.ts skillPluginFile).
 */
export async function readPluginItems(context: PluginContext, tools: HarnessId[]): Promise<InstalledPlugin[]> {
  const read = { ...context, reads: context.reads ?? new Map() };
  const { record } = await readPluginRecord(context.home);
  const perTool = await Promise.all(tools.filter(takesPlugins).map(async tool => {
    const [plugins, markets] = await Promise.all([installedCopies(read, tool).catch(() => []), registeredMarketplaces(read, tool).catch(() => [])]);
    return Promise.all(plugins.map(async ({ plugin, marketplace, state, off, mcpOff, mcpFlagDisagrees, contents, serversOff, agentsOff, serversHeld, partSwitchesHeld }): Promise<InstalledPlugin> => {
      const source = markets.find(market => market.name === marketplace)?.source;
      const kept = keptOff(source ? entryOf(record, source, plugin) : undefined, tool, off);
      const base: InstalledPlugin = { tool, plugin, marketName: marketplace, ...(off ? { off } : {}), ...(mcpOff ? { mcpOff } : {}), ...(mcpFlagDisagrees ? { mcpFlagDisagrees } : {}), ...(kept ? { keptOff: true as const } : {}), items: [], listed: !!source, ...(source ? { source } : {}) };
      if (state.state !== 'installed' || !contents) return { ...base, problem: state.state === 'not-known' ? state.reason : UNREADABLE, problemKind: state.state === 'not-known' && !state.unreadable ? 'missing' : 'unreadable' };
      // `path`: the skill's folder ('.' for the plugin's root) or the agent's file, as each copy has it (catalogdetail.ts skillsIn).
      const file = (kind: 'skill' | 'agent') => (part: NamedPart): PluginItem => ({ kind, name: part.name, description: part.description,
        ...(part.path === '.' ? { keyName: plugin } : { keyName: kind === 'agent' ? nameOfFile(basename(part.path)) : basename(part.path) }) });
      const skills = await Promise.all(contents.skills.map(async (part): Promise<PluginItem> => {
        const realDirectory = await realpath(resolve(state.path, part.path)).catch(() => undefined);
        return { ...file('skill')(part), path: part.path, ...(realDirectory ? { realDirectory } : {}) };
      }));
      const items: PluginItem[] = [
        ...skills,
        ...contents.mcpServers.map(server => {
          const facts = server.entry !== undefined ? pluginMcpFacts(tool, server.name, server.entry) : undefined;
          return { kind: 'mcp' as const, name: server.name, description: '', runs: server.runs,
            ...(server.transport ? { transport: server.transport } : {}),
            ...(facts?.remoteUrl !== undefined ? { remoteUrl: facts.remoteUrl } : {}),
            ...(facts?.launchProblem ? { launchProblem: facts.launchProblem } : {}),
            ...(server.entry !== undefined ? { hash: sha256(server.entry) } : {}) };
        }),
        ...(loadsKind(tool, 'agent') ? contents.agents.map(file('agent')) : []),
      ];
      const skillsOff = (state.skillsOff ?? []).map(entry => entry.skill);
      const skillsHeld = Object.fromEntries((state.skillsOff ?? []).flatMap(entry => (entry.held ? [[entry.skill, entry.held]] : [])));
      return { ...base, version: state.version, items, ...(contents.hooks.length ? { hooks: contents.hooks } : {}), ...(contents.hooksUnread ? { hooksUnread: contents.hooksUnread } : {}), ...(contents.unread ? { unread: contents.unread } : {}), ...(skillsOff.length ? { skillsOff } : {}), ...(serversOff?.length ? { serversOff } : {}), ...(agentsOff?.length ? { agentsOff } : {}),
        ...(state.switchesHeld ? { switchesHeld: state.switchesHeld } : {}), ...(serversHeld ? { serversHeld } : {}), ...(partSwitchesHeld ? { partSwitchesHeld } : {}), ...(state.live ? { live: true } : {}), ...(Object.keys(skillsHeld).length ? { skillsHeld } : {}) };
    }));
  }));
  return perTool.flat();
}

/**
 * What a tool's own settings (in its folder, `root`) add to its sessions besides plugins installed whole: the person's own hooks
 * (`ownHooks`), as Claude Code keeps them (settings.json, https://code.claude.com/docs/en/hooks), Codex (hooks.json, or inline in
 * config.toml, https://learn.chatgpt.com/docs/hooks) and Copilot CLI (settings.json, and each hooks/*.json,
 * https://docs.github.com/en/copilot/reference/hooks-reference); Pi's packages (settings.json `packages`, but one told to load no
 * extensions) and OpenCode's plugins (its settings file's `plugin`), as each is listed (`extensions`). A file missing adds nothing;
 * a hooks file that is there but can't be read, or doesn't parse, is named (`ownHooksUnread`), so it never reads as no hooks.
 * Read with the tool's instruction file (instructions.ts instructionsView); its lines are sessionhooks.ts's.
 */
/** Resolves a Pi package or OpenCode plugin entry to a local path when it names one (`file://`, `~/`, absolute, or `./`/`../`). */
export function extensionFilePath(name: string, home: string | undefined, settings: string): string | undefined {
  if (!name || name.includes('\0')) return undefined;
  if (name.startsWith('file://')) { try { return fileURLToPath(name); } catch { return undefined; } }
  if (name.startsWith('~/') || name.startsWith('~\\')) return home ? join(home, name.slice(2)) : undefined;
  return isAbsolute(name) ? name : /^\.\.?(?:[\\/]|$)/.test(name) ? resolve(dirname(settings), name) : undefined;
}

export async function sessionSettings(tool: HarnessId, root: string, home?: string,
  declarations?: (path: string, hooks: Record<string, unknown>) => void): Promise<Pick<InstructionFile, 'ownHooks' | 'ownHooksUnread' | 'ownHooksDisabled' | 'extensions' | 'extensionsSettings' | 'extensionFiles'>> {
  const unread: string[] = [];
  /** A file's text: '' where there is none; undefined, and named in `unread`, where it is there but can't be read. */
  const textOf = (file: string) => readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? '' : void unread.push(file)));
  const parsedJson = async (file: string) => {
    const raw = await textOf(file);
    let settings: Record<string, unknown> | undefined;
    try { settings = raw ? record(readJsonc(raw)) : {}; } catch { /* named below */ }
    if (raw !== undefined && !settings) unread.push(file);
    return settings;
  };
  const hooksIn = async (file: string) => {
    const settings = await parsedJson(file);
    const hooks = record(settings?.hooks) ?? {};
    if (settings) declarations?.(file, hooks);
    return { hooks: readHooks(tool, file, hooks), disabled: settings?.disableAllHooks === true };
  };
  switch (tool) {
    case 'claude-cli': {
      const { hooks, disabled } = await hooksIn(join(root, 'settings.json'));
      return { ownHooks: hooks, ownHooksUnread: unread, ...(disabled ? { ownHooksDisabled: 'disableAllHooks' } : {}) };
    }
    case 'codex-cli': {
      const toml = join(root, 'config.toml');
      let tables: ReturnType<typeof readTomlTables> | undefined;
      try {
        tables = readTomlTables((await textOf(toml)) ?? '');
      } catch {
        unread.push(toml);
      }
      const featureEntries = tables?.filter(table => !table.array).flatMap(table => table.entries.flatMap(entry => {
        const path = [...table.path, ...entry.keys];
        const inline = path.length === 1 && path[0] === 'features' ? record(entry.value) : undefined;
        return inline ? Object.entries(inline).map(([key, value]) => ({ path: ['features', key], value })) : [{ path, value: entry.value }];
      }));
      const flag = (name: string) => featureEntries?.findLast(entry => entry.path.length === 2 && entry.path[0] === 'features' && entry.path[1] === name)?.value;
      const hooksFlag = flag('hooks');
      const disabledBy = typeof hooksFlag === 'boolean'
        ? (hooksFlag ? undefined : '[features] hooks = false')
        : (flag('codex_hooks') === false ? '[features] codex_hooks = false' : undefined);
      const hooks = tables ? tomlHooks(tables) : {};
      if (tables) declarations?.(toml, hooks);
      return {
        ownHooks: [...(await hooksIn(join(root, 'hooks.json'))).hooks, ...readHooks(tool, toml, hooks)],
        ownHooksUnread: unread,
        ...(disabledBy ? { ownHooksDisabled: disabledBy } : {}),
      };
    }
    case 'copilot-cli': {
      const dir = join(root, 'hooks');
      const files = (await readdir(dir).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') unread.push(dir);
        return [];
      })).filter(name => name.endsWith('.json')).sort().map(name => join(root, 'hooks', name));
      const ownHooks: DeclaredHook[] = [];
      for (const file of [join(root, 'settings.json'), ...files]) ownHooks.push(...(await hooksIn(file)).hooks);
      return { ownHooks, ownHooksUnread: unread };
    }
    case 'pi-cli':
    case 'opencode-cli': {
      const settings = tool === 'pi-cli' ? join(root, 'settings.json') : openCodeSettings(root);
      const raw = (await parsedJson(settings))?.[tool === 'pi-cli' ? 'packages' : 'plugin'];
      // A Pi package is listed by its source, or as an object with `source` and what of it to load (Pi 1.5.2's docs/packages.md).
      const loading = (entry: unknown) => {
        const listed = tool === 'pi-cli' ? record(entry) : undefined;
        return listed ? (Array.isArray(listed.extensions) && !listed.extensions.length ? '' : text(listed.source)) : text(entry);
      };
      const extensions = (Array.isArray(raw) ? raw : []).map(loading).filter(Boolean);
      const extensionFiles = (await Promise.all(extensions.map(async name => {
        const path = extensionFilePath(name, home, settings);
        return path && (await stat(path).catch(() => undefined))?.isFile() ? [name] : [];
      }))).flat();
      return { extensions, ...(extensions.length ? { extensionsSettings: settings } : {}), ...(extensionFiles.length ? { extensionFiles } : {}), ...(unread.length ? { ownHooksUnread: unread } : {}) };
    }
    // Antigravity's own hooks (its hooks.json) are not read yet (presence.ts hookTools).
    case 'antigravity-cli': return {};
  }
}

/**
 * Codex's hooks written inline in config.toml (`[[hooks.Event]]` groups, each with `[[hooks.Event.hooks]]` or an inline
 * `hooks = [{ … }]` list), as the JSON form reads them, from tables already parsed by `readTomlTables`.
 */
function tomlHooks(tables: ReturnType<typeof readTomlTables>): Record<string, unknown> {
  const hooks: Record<string, { hooks: unknown[] }[]> = {};
  for (const { path: [top, event, inner, ...more], array, entries } of tables) {
    const fields = Object.fromEntries(entries.map(entry => [entry.keys.join('.'), entry.value]));
    if (top !== 'hooks' || !event || !array || more.length) continue;
    if (inner === undefined) (hooks[event] ??= []).push({ ...fields, hooks: Array.isArray(fields.hooks) ? fields.hooks : [] });
    else if (inner === 'hooks') hooks[event]?.at(-1)?.hooks.push(fields);
  }
  return hooks;
}

/** One skill's or agent's file, or one MCP server's formatted JSON entry, as each tool's installed copy of its plugin has it: only that plugin's copies are read. */
export async function readItemTexts(context: PluginContext, tools: HarnessId[], item: { plugin: string; marketName: string; kind: PartKind; name: string }): Promise<{ tool: HarnessId; text: string }[]> {
  const found: { tool: HarnessId; text: string }[] = [];
  for (const tool of tools.filter(takesPlugins)) {
    // Codex copies a plugin's agents and never loads them, so it has none to show.
    if (tool === 'codex-cli' && item.kind === 'agent') continue;
    for (const install of (await installedPlugins(context, tool).catch(() => [])).filter(candidate => candidate.plugin === item.plugin && candidate.marketplace === item.marketName)) {
      if (install.state.state !== 'installed') continue;
      const contents = await installedContents(tool, install.state.path, install.entry, install.atMarketplaceRoot).catch(() => undefined);
      if (item.kind === 'mcp') {
        const server = contents?.mcpServers.find(candidate => samePart({ kind: 'mcp', name: candidate.name }, item));
        if (server) found.push({ tool, text: prettyJson(server.entry) });
        continue;
      }
      const part = (item.kind === 'skill' ? contents?.skills : contents?.agents)?.find(candidate => samePart({ kind: item.kind, name: candidate.name }, item));
      if (part) found.push({ tool, text: part.text });
    }
  }
  return found;
}
