// What a marketplace says about itself and about each plugin, read from its own files: READMEs, where each plugin comes
// from, and what each plugin holds. Read only; nothing here runs a plugin, a hook or a server.
// Every file read must resolve, links followed, to a path inside the marketplace (or the plugin's own repository).
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { nameAndDescription } from './discovery.ts';
import { displayPath } from './machine.ts';
import { harnessIds } from './harnesses.ts';
import { holds, pluginTools } from './presence.ts';
import type { NeutralServer } from './mcp.ts';
import type { DeclaredHook, HarnessId, NamedPart, OfferedPart, PluginContents, PluginDetail } from './types.ts';
import { githubRepo, isFolder, isHttps, nameOfFile, record, strings, text } from './values.ts';
import { commandLine } from './words.ts';

const README_LIMIT = 60_000;
/** No file from a repository or hook script is read past this; front matter and READMEs need far less. */
export const READ_LIMIT = 256 * 1024;
/** A marketplace.json lists every plugin, so it may be far larger than any other file read here. */
const MANIFEST_LIMIT = 8 * 1024 * 1024;
/** Values only Claude Code fills in (the plugin's own folder, its data folder, install-time settings): such a server can't run on its own. */
export const PLUGIN_ONLY = /\$\{(CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|user_config\.)/;
/** Host- or plugin-specific runtime placeholders that other tools never expand outside their host runtime (including shell defaults like `${PLUGIN_ROOT:-...}`, excluding escaped `$$...`). */
export const HOST_TEMPLATE = /(?<!\$)\$\{(?:PLUGIN_ROOT|PLUGIN_DATA|CODEX_PLUGIN_ROOT|CODEX_PLUGIN_DATA|COPILOT_PLUGIN_ROOT|COPILOT_PLUGIN_DATA|CLAUDE_PLUGIN_OPTION_[A-Za-z0-9_]*)(?:\}|:[-=?+])|(?<!\$)\$(?:CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CLAUDE_PLUGIN_OPTION_[A-Za-z0-9_]*|PLUGIN_ROOT|PLUGIN_DATA|CODEX_PLUGIN_ROOT|CODEX_PLUGIN_DATA|COPILOT_PLUGIN_ROOT|COPILOT_PLUGIN_DATA)(?![A-Za-z0-9_])/;
/** Where a marketplace describes itself, relative to its root. */
export const MANIFEST = '.claude-plugin/marketplace.json';
/** Where Codex's own marketplaces (such as the ones ChatGPT desktop adds) describe themselves; only Codex reads this one. */
export const CODEX_MANIFEST = '.agents/plugins/marketplace.json';

/** True when `path` lies inside `root` by path segments (no filesystem check). */
export const pathIn = (root: string, target: string) => {
  const way = relative(root, target);
  return way === '' || (!isAbsolute(way) && way !== '..' && !way.startsWith(`..${sep}`));
};

/** True when `path` names something inside `root`, after both are resolved through links. A missing path is not inside. */
export async function inside(root: string, path: string): Promise<boolean> {
  try {
    const [base, target] = await Promise.all([realpath(root), realpath(path)]);
    return pathIn(base, target);
  } catch { return false; }
}

/** Reads a regular file up to `limit` bytes (never folders, pipes or devices); undefined when missing or unreadable. */
export async function readCapped(path: string, limit = READ_LIMIT): Promise<{ bytes: Buffer; whole: boolean } | undefined> {
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile()) return undefined;
  let file;
  try {
    file = await open(path, 'r');
    // Sized to the file, so a small file under a large limit doesn't cost the whole limit.
    const buffer = Buffer.alloc(Math.min(info.size, limit) + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    return { bytes: buffer.subarray(0, Math.min(bytesRead, limit)), whole: bytesRead <= limit };
  } catch { return undefined; } finally { await file?.close(); }
}

/**
 * A file's text, only if it resolves inside `root`: at most `limit` bytes, with `whole` false when the file goes on past
 * that. Undefined when it is missing, unreadable or outside.
 */
async function readInside(root: string, path: string, limit = READ_LIMIT): Promise<{ text: string; whole: boolean } | undefined> {
  if (!(await inside(root, path))) return undefined;
  const read = await readCapped(path, limit);
  return read && { text: read.bytes.toString('utf8'), whole: read.whole };
}
const textInside = async (root: string, path: string) => (await readInside(root, path))?.text;
/** A skill, command or agent file is shown whole up to this size; past it, what is shown says so. */
const PART_FILE_LIMIT = 4 * 1024 * 1024;
/** A part's file as written, or with a last line saying it was cut when it is larger than PART_FILE_LIMIT. */
async function partFile(root: string, path: string): Promise<string | undefined> {
  const read = await readInside(root, path, PART_FILE_LIMIT);
  return read && (read.whole ? read.text : `${read.text}\n\n[Central Knot shows the first ${PART_FILE_LIMIT / 1024 / 1024} MB of this file.]`);
}
/** A JSON object from text, or undefined when it isn't JSON or isn't an object. */
export const parseObject = (raw: string) => { try { return record(JSON.parse(raw)); } catch { return undefined; } };
/** A JSON object from a file inside `root`, or undefined when it is missing, outside, too large to be whole, or not an object. */
const jsonInside = async (root: string, path: string) => { const read = await readInside(root, path); return read?.whole ? parseObject(read.text) : undefined; };

/**
 * The marketplace.json in `root` as an object, or the problem that kept it from being read. Without Claude Code's
 * .claude-plugin one, Codex's .agents/plugins one is read, and `codexOnly` says so.
 */
export async function readManifest(root: string): Promise<{ manifest: Record<string, unknown>; codexOnly: boolean } | { problem: string }> {
  const claude = await readInside(root, join(root, MANIFEST), MANIFEST_LIMIT);
  const read = claude ?? await readInside(root, join(root, CODEX_MANIFEST), MANIFEST_LIMIT);
  if (!read) return { problem: `There is no marketplace here: no ${MANIFEST} or ${CODEX_MANIFEST}.` };
  if (!read.whole) return { problem: `Its marketplace.json is larger than ${MANIFEST_LIMIT / 1024 / 1024} MB, so it isn’t read.` };
  const manifest = parseObject(read.text);
  return manifest ? { manifest, codexOnly: !claude } : { problem: 'Its marketplace.json could not be read as JSON.' };
}
const listInside = async (root: string, folder: string) => ((await inside(root, folder)) ? readdir(folder).catch(() => [] as string[]) : [] as string[]);
/** Whether something is at this path, readable or not: a file that is there but can't be read is not absent. */
const present = (path: string) => lstat(path).then(() => true, error => error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR');
/** The same listing, noting in `unread` ('*', when given) a folder that is there but can't be listed or is outside. */
const listOrNote = async (root: string, folder: string, unread?: string[]) => {
  if (!(await inside(root, folder))) { if (unread && await present(folder)) unread.push('*'); return [] as string[]; }
  return readdir(folder).catch(error => { if (unread && !['ENOENT', 'ENOTDIR'].includes(String(error?.code))) unread.push('*'); return [] as string[]; });
};

/** The README in this folder, cut to a readable size. */
export async function readmeIn(folder: string, root = folder): Promise<string | undefined> {
  const name = (await listInside(root, folder)).find(entry => /^readme(\.md|\.markdown|\.txt)?$/i.test(entry));
  const body = name ? await textInside(root, join(folder, name)) : undefined;
  return body === undefined ? undefined : body.length > README_LIMIT ? `${body.slice(0, README_LIMIT)}\n\n…` : body;
}

/** A skill as the tools read it, from its SKILL.md `body` in folder `dir`: its `name` (else the folder's) and description. */
const skillPart = (body: string, dir: string): Pick<NamedPart, 'name' | 'description'> => { const meta = nameAndDescription(body); return { name: meta.name || basename(dir), description: meta.description ?? '' }; };
/** A skill's name as the tools read it: its SKILL.md's `name`, else its folder's. */
export const skillName = (body: string, dir: string) => skillPart(body, dir).name;


/** How many folder levels down Codex looks for a plugin's skills (MAX_SCAN_DEPTH: SKILL.md at most six below the root), and agents and commands are read. */
const NESTED_LEVELS = 6;

/**
 * Skills from the given paths: each one a skill folder (with SKILL.md) or, with `subfolders`, a folder of skill folders.
 * Read `asCodex`, every SKILL.md up to NESTED_LEVELS down counts, in skills nested inside skills too, and hidden folders
 * are skipped, as Codex walks a plugin's skills.
 * Each part's `path` is its folder relative to the plugin's `folder` ("." for the folder itself), the same in every copy.
 * A skill whose SKILL.md is there but can't be read, or a folder that can't be listed ('*'), is named in `unread`, when given.
 */
async function skillsIn(root: string, folder: string, paths: string[], subfolders = true, unread?: string[], asCodex = false): Promise<NamedPart[]> {
  const found: NamedPart[] = [];
  const add = async (dir: string) => {
    const path = displayPath(relative(folder, dir)) || '.';
    // A folder listed twice (skills/ and skills/pdf) is one skill.
    if (found.some(part => part.path === path)) return true;
    const file = join(dir, 'SKILL.md');
    const body = await partFile(root, file);
    if (body === undefined) { if (unread && await present(file)) unread.push(basename(dir)); return false; }
    found.push({ ...skillPart(body, dir), text: body, path, file });
    return true;
  };
  const walk = async (dir: string, level: number): Promise<void> => {
    await add(dir);
    if (level < NESTED_LEVELS - 1) for (const name of await listOrNote(root, dir, unread)) if (!name.startsWith('.')) await walk(join(dir, name), level + 1);
  };
  for (const path of paths) {
    if (asCodex) await walk(path, 0);
    else if (!(await add(path)) && subfolders) for (const name of await listOrNote(root, path, unread)) await add(join(path, name));
  }
  return found.sort((first, second) => first.name.localeCompare(second.name));
}

/** A command's or agent's name from its file (values.nameOfFile). */
const agentName = (file: string) => nameOfFile(basename(file));

/**
 * Markdown files (commands, agents) in the given files and folders, and in those folders' subfolders, NESTED_LEVELS down.
 * Each part's `path` is its file relative to the plugin's `folder`. A file listed there that can't be read, or a folder
 * that can't be listed ('*'), is named in `unread`, when given.
 */
async function markdownIn(root: string, folder: string, paths: string[], unread?: string[]): Promise<NamedPart[]> {
  const found: NamedPart[] = [];
  const filesIn = async (dir: string, level: number): Promise<string[]> => {
    const names = await listOrNote(root, dir, unread);
    const deeper = level < NESTED_LEVELS - 1 ? await Promise.all(names.filter(name => !name.endsWith('.md')).map(name => filesIn(join(dir, name), level + 1))) : [];
    return [...names.filter(name => name.endsWith('.md')).map(name => join(dir, name)), ...deeper.flat()];
  };
  for (const path of paths) {
    const files = path.endsWith('.md') ? [path] : await filesIn(path, 0);
    for (const file of files) {
      const rel = displayPath(relative(folder, file));
      if (found.some(part => part.path === rel)) continue;
      const body = await partFile(root, file);
      if (body === undefined) { if (unread && await present(file)) unread.push(agentName(file)); continue; }
      const meta = nameAndDescription(body);
      found.push({ name: meta.name || agentName(file), description: meta.description ?? '', text: body, path: rel, file });
    }
  }
  return found.sort((first, second) => first.name.localeCompare(second.name));
}

/**
 * Where a plugin may keep an instruction file, from its own folder; a path ending in / is a folder whose .md files directly
 * in it count (Copilot CLI's rules). No tool reads one into a session (docs/capability-data.md, section 6): the page lists
 * them because the plugin carries them. No deeper search, and no manifest field.
 */
const INSTRUCTION_FILES = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.claude/CLAUDE.md', '.github/copilot-instructions.md', 'com.github.copilot/rules/'];

/** A plugin's instruction files (INSTRUCTION_FILES) in `folder`, each named by its path there, read as its skills' files are. */
async function instructionsIn(root: string, folder: string): Promise<NamedPart[]> {
  const inFolder = async (path: string) => (await listInside(root, join(folder, path))).filter(name => name.endsWith('.md')).sort().map(name => displayPath(join(path, name)));
  const found: NamedPart[] = [];
  for (const path of (await Promise.all(INSTRUCTION_FILES.map(path => (path.endsWith('/') ? inFolder(path) : [path])))).flat()) {
    const file = join(folder, path);
    const body = await partFile(root, file);
    if (body !== undefined) found.push({ name: path, description: '', text: body, path, file });
  }
  return found;
}

/**
 * A hooks section as a file declares it (`hooks`: each event with its entries, from `declaredIn`), one DeclaredHook per hook in
 * each event's order. Claude Code's and Codex's form groups hooks under a matcher (`{ matcher, hooks: [{ command, args }] }`);
 * Copilot CLI's lists each with its own (`{ matcher, bash, powershell, command, exec, args, cwd, env, timeoutSec }`). How each
 * starts, on macOS and Linux, is the rule of the tool (`tool`) that runs it, or for a copy read for every tool (none given), of
 * the tool whose form it is written in (`bash` or `exec`: Copilot CLI's). Claude Code's https://code.claude.com/docs/en/hooks
 * (`args`, even empty, starts `command` directly; else a shell runs it), Codex's https://learn.chatgpt.com/docs/hooks (a command
 * line), Copilot CLI's https://docs.github.com/en/copilot/reference/hooks-reference (`exec` with `args` directly; else `bash`,
 * or `command` where it has none; `powershell` is Windows').
 */
export function readHooks(tool: HarnessId | undefined, declaredIn: string, hooks: Record<string, unknown>): DeclaredHook[] {
  return Object.keys(hooks).sort().flatMap(event => (Array.isArray(hooks[event]) ? hooks[event] : []).map(record)
    .flatMap(entry => (Array.isArray(entry?.hooks) ? entry.hooks.map(hook => ({ hook: record(hook), matcher: entry.matcher })) : [{ hook: entry, matcher: entry?.matcher }]))
    .map(({ hook, matcher }, at): DeclaredHook => {
      const target = tool ?? (hook?.bash !== undefined || hook?.exec !== undefined ? 'copilot-cli' : 'claude-cli');
      const launch = launchOf(target, hook ?? {});
      const type = launch && hook?.type !== undefined && hook.type !== 'command' ? String(hook.type) : '';
      const shell = target === 'claude-cli' ? text(hook?.shell) : '';
      const timeout = hook?.timeoutSec ?? hook?.timeout, env = record(hook?.env);
      return { declaredIn, event, at, ...(text(matcher) ? { matcher: text(matcher) } : {}), ...(launch ? { launch } : {}), ...(type ? { type } : {}), ...(shell ? { shell } : {}), ...(typeof timeout === 'number' ? { timeout } : {}),
        ...(text(hook?.cwd) ? { cwd: text(hook?.cwd) } : {}), ...(env ? { env: Object.fromEntries(Object.entries(env).map(([name, value]) => [name, text(value)])) } : {}) };
    }));
}
function launchOf(tool: HarnessId, hook: Record<string, unknown>): DeclaredHook['launch'] {
  if (tool === 'copilot-cli' && text(hook.exec)) return { program: text(hook.exec), args: strings(hook.args) ?? [] };
  if (tool === 'claude-cli' && text(hook.command) && Array.isArray(hook.args)) return { program: text(hook.command), args: strings(hook.args)! };
  const shell = (tool === 'copilot-cli' && text(hook.bash)) || text(hook.command);
  return shell ? { shell } : undefined;
}

/** The hooks files read for one plugin copy, by path: each one's JSON (none where it isn't), and whether it is there all the same. */
type HooksFiles = Map<string, Promise<{ value?: Record<string, unknown>; unread: boolean }>>;

/**
 * A plugin's hooks, each with where it is declared, as `tool` reads them: from its default files and each file its manifest or
 * entry names, and inline there (`named`: a path, an object, or a list of either). Codex and Copilot CLI read what a manifest
 * names in place of their default files (https://learn.chatgpt.com/docs/hooks; Copilot CLI's from its own manifest,
 * copilotManifest); Claude Code reads it beside hooks/hooks.json. For Codex an empty object names none and still stands in
 * place of hooks/hooks.json, so `"hooks": {}` is how a plugin keeps Claude Code's hooks out of Codex (superpowers does); no
 * field, or an empty list, leaves that file read (Codex's plugin loader, read at 0.142.3 and on main, measured with 0.169.1).
 * `unread`: each file that is there but couldn't be read as JSON, so what it declares isn't known. Each file is read through
 * `files`, so the tools reading one copy open and parse it once (hooksOf).
 */
async function pluginHooks(tool: HarnessId | undefined, root: string, folder: string, named: unknown, files: HooksFiles) {
  const sectionOf = (value: Record<string, unknown> | undefined) => record(value?.hooks) ?? value ?? {};
  const listed = Array.isArray(named) ? named : named === undefined ? [] : [named];
  const defaults = listed.length && tool !== 'claude-cli' && tool ? [] : tool === 'copilot-cli' ? COPILOT_HOOK_FILES : ['hooks/hooks.json'];
  const paths = [...new Set([...defaults, ...listed.filter(item => typeof item === 'string')].map(path => resolve(folder, path)))];
  const readOnce = (file: string) => {
    if (!files.has(file)) files.set(file, jsonInside(root, file).then(async value => ({ value, unread: !value && await present(file) })));
    return files.get(file)!;
  };
  const read = await Promise.all(paths.map(async file => ({ file, ...(await readOnce(file)) })));
  // Keep the full parsed declarations for observation, including prompt hooks which have no command.
  const declarations = [...read.map(({ file, value }) => ({ file, entries: sectionOf(value) })),
    ...listed.map(item => ({ file: folder, entries: sectionOf(record(item)) }))].filter(({ entries }) => Object.keys(entries).length);
  return { hooks: declarations.flatMap(({ file, entries }) => readHooks(tool, file, entries)), declarations,
    unread: read.filter(each => each.unread).map(each => each.file) };
}

/**
 * A plugin copy's hooks as `readAs.tool` reads them (`hooks`, `unread`), and the hooks each tool would run of it (`byTool`): for a
 * copy read for every tool (no `readAs.tool`), every tool with plugins, each by its own manifest and rule; for one tool's copy,
 * that tool alone. `declared`: this copy's manifest with its entry; `own`: its manifest alone. Every file is read once (HooksFiles).
 */
async function hooksOf(folder: string, root: string, readAs: ReadAs, declared: Record<string, unknown>, own: Record<string, unknown>) {
  const files: HooksFiles = new Map();
  const named = async (tool: HarnessId | undefined) => {
    // Copilot CLI: what its own manifest names, else what this copy's does.
    if (tool === 'copilot-cli') return (await copilotManifest(folder))?.hooks ?? declared.hooks;
    // Codex: what the one manifest it picks names, without the entry.
    if (tool === 'codex-cli') return (readAs.codex ?? await codexManifest(folder, own, root)).hooks;
    // Claude Code, and a copy read for every tool: this copy's manifest and entry.
    return declared.hooks;
  };
  const readBy = async (tool: HarnessId | undefined) => pluginHooks(tool, root, folder, await named(tool), files);
  const read = await readBy(readAs.tool);
  const byTool = readAs.tool ? { [readAs.tool]: read.hooks } : Object.fromEntries(await Promise.all(pluginTools.map(async tool => [tool, (await readBy(tool)).hooks])));
  return { ...read, byTool };
}

/** What an MCP server runs: its command and arguments, or the URL it connects to. */
function serverRuns(server: unknown): string {
  const entry = record(server);
  if (!entry) return '';
  return text(entry.url) || (text(entry.command) ? commandLine(text(entry.command), strings(entry.args)) : '');
}
/** How an MCP server entry in Claude Code's shape runs: its `type`, else http where it has a URL, else stdio (mcp.ts fromJson reads the tools' own entries by it too). */
export function entryTransport(entry: Record<string, unknown>): NeutralServer['transport'] {
  const type = String(entry.type ?? (entry.url ? 'http' : 'stdio'));
  return type === 'sse' ? 'sse' : type === 'http' || type === 'streamable-http' ? 'http' : 'stdio';
}

/** A plugin's own .claude-plugin/plugin.json as an object, or undefined when it has none. */
export const pluginManifest = (folder: string, root = folder) => jsonInside(root, join(folder, '.claude-plugin/plugin.json'));
/**
 * The one manifest Codex reads for a plugin copy: its .codex-plugin/plugin.json, else Claude Code's; {} when it has
 * neither. (Codex also looks first for a root plugin.json naming the agent-plugins schema; that rare layout isn't read.)
 * `claude`: Claude Code's, where already read ({} for none), so it isn't read again.
 */
export const codexManifest = async (folder: string, claude?: Record<string, unknown>, root = folder) =>
  (await jsonInside(root, join(folder, '.codex-plugin/plugin.json'))) ?? claude ?? (await pluginManifest(folder, root)) ?? {};

/** The files a manifest or entry names for a section: a non-empty path, or a list of non-empty paths (an inline section names none). */
const namedFiles = (named: unknown) => (typeof named === 'string' ? (named.trim() ? [named] : [])
  : Array.isArray(named) ? named.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []);

/**
 * One plugin section (hooks, MCP servers, LSP servers): its default file in the plugin folder, merged with what the
 * plugin's entry names, which may be inline, a path to a JSON file, or a list of paths or inline objects. A file or inline
 * value may hold the section under its own key (`{"mcpServers": {…}}`) or be the section itself (`{"github": {…}}`); plugins
 * in the wild use both, so both are read. Null or blank strings count as absent. When `replaceDefault` is true (Codex
 * manifest rules), any non-empty declared `named` value replaces `defaultFile` instead of merging fallback entries beside it.
 * When `requireNamedFiles` is true, an explicitly declared file path that is missing also marks `unread`.
 */
async function section(
  root: string,
  folder: string,
  named: unknown,
  key: string,
  defaultFile: string,
  { replaceDefault = false, requireNamedFiles = false, mcp = false }: { replaceDefault?: boolean; requireNamedFiles?: boolean; mcp?: boolean } = {},
): Promise<{ values: Record<string, unknown>; unread: boolean; replacedDefault: boolean; fromNamed: Set<string> }> {
  const unwrap = (value: Record<string, unknown> | undefined) => record(value?.[key]) ?? value ?? {};
  let unread = false;
  const fromFile = async (path: string, explicit = false) => {
    const resolved = resolve(folder, path);
    const value = await jsonInside(root, resolved);
    // There, but not readable as a whole JSON object, or missing when explicitly declared, or holding the section as
    // something other than an object (`"mcpServers": null`): some entries may be missing from what is returned.
    if (!value && (explicit && requireNamedFiles || await present(resolved))) unread = true;
    if (value && key in value && !record(value[key])) { unread = true; return {}; }
    return unwrap(value);
  };
  const fromInline = (value: Record<string, unknown>) => {
    if (key in value && !record(value[key])) { unread = true; return {}; }
    return unwrap(value);
  };
  if (!mcp) {
    // Non-MCP sections (LSP servers) keep the original file-list / inline merge semantics untouched.
    const namedValues = Array.isArray(named)
      ? await Promise.all(namedFiles(named).map(path => fromFile(path)))
      : typeof named === 'string' ? (named.trim() ? [await fromFile(named)] : [])
      : record(named) ? [fromInline(record(named)!)] : [];
    const parts = [await fromFile(defaultFile), ...namedValues];
    return { values: Object.assign({}, ...parts), unread, replacedDefault: false, fromNamed: new Set() };
  }
  const absent = named === undefined || named === null || (typeof named === 'string' && !named.trim()) || (Array.isArray(named) && named.length === 0);
  const replacedDefault = replaceDefault && !absent;
  const namedParts: Record<string, unknown>[] = [];
  if (typeof named === 'string') {
    if (named.trim()) namedParts.push(await fromFile(named, true));
  } else if (Array.isArray(named)) {
    for (const item of named) {
      if (typeof item === 'string') {
        if (item.trim()) namedParts.push(await fromFile(item, true));
        else unread = true;
      } else {
        const inline = record(item);
        if (inline) namedParts.push(fromInline(inline));
        else unread = true;
      }
    }
  } else if (named !== undefined && named !== null) {
    const inline = record(named);
    if (inline) namedParts.push(fromInline(inline));
    else unread = true;
  }
  const fromNamed = new Set(namedParts.flatMap(part => Object.keys(part)));
  const parts = [...(replacedDefault ? [] : [await fromFile(defaultFile)]), ...namedParts];
  // Merge MCP parts in order: a manifest override replaces an earlier part's case/NFC-variant key instead of creating a
  // false twin, while two keys differing only by case within the same file stay intact for collision detection.
  const values: Record<string, unknown> = {};
  const fold = (name: string) => name.normalize('NFC').toLowerCase();
  for (const part of parts) {
    const prevKeys = Object.keys(values);
    for (const k of Object.keys(part)) {
      const norm = fold(k);
      for (const existing of prevKeys) if (existing !== k && fold(existing) === norm) delete values[existing];
    }
    Object.assign(values, part);
  }
  return { values, unread, replacedDefault, fromNamed };
}

/**
 * How to read a plugin's parts: as Codex does, by the one manifest it picks (`codex`); with Codex MCP manifest precedence
 * alone (`mcpCodexOnly`, leaving skills/agents/hooks/LSP untouched); as Copilot CLI does, where a listed skills folder
 * replaces skills/ (`skillsListReplaces`); and whether the plugin is its marketplace's own root.
 */
export interface ReadAs { codex?: Record<string, unknown>; mcpCodexOnly?: boolean; skillsListReplaces?: boolean; atMarketplaceRoot?: boolean; /** Whose rules its hooks are read by (pluginHooks); unset for a copy read for every tool. */ tool?: HarnessId }

/** Which plugin manifest file is present on disk inside `folder` yet unreadable as a JSON object (Codex picks `.codex-plugin/plugin.json` first; Claude/generic reads check `.claude-plugin/plugin.json`). */
async function manifestUnreadFile(folder: string, root: string, { codex }: Pick<ReadAs, 'codex'> = {}): Promise<string | undefined> {
  const claude = '.claude-plugin/plugin.json', codexFile = '.codex-plugin/plugin.json';
  const order = codex ? [codexFile, claude] : [claude];
  for (const file of order) {
    const full = join(folder, file);
    if (await present(full)) return (await jsonInside(root, full)) ? undefined : file;
  }
  return undefined;
}

/** A plugin's manifest as `readAs` says it is read, and the entry that adds to it (none for Codex). */
const manifestOf = async (folder: string, entry: Record<string, unknown>, root: string, { codex }: ReadAs) =>
  (codex ? { own: codex, added: {} as Record<string, unknown> } : { own: (await pluginManifest(folder, root)) ?? {}, added: entry });

/**
 * Resolves declared `mcpServers` for a plugin copy without altering non-MCP kinds:
 * - When reading as Codex (`readAs.codex`) or for a Codex-only marketplace's MCP read (`readAs.mcpCodexOnly`),
 *   `.codex-plugin/plugin.json` takes precedence (falling back to `.claude-plugin/plugin.json`) and its `mcpServers` replaces `.mcp.json`.
 * - For generic source/marketplace reads (`!readAs.tool`) where `.claude-plugin/plugin.json` is absent and `.codex-plugin/plugin.json` is present,
 *   MCP servers are read from `.codex-plugin/plugin.json` (replacing `.mcp.json` when declared).
 * - When the selected manifest file exists yet fails to parse as JSON, `unreadFile` is returned so callers suppress stale `.mcp.json` fallback servers.
 * - For Claude Code / Copilot CLI installed-copy reads (`readAs.tool` set), `.codex-plugin/plugin.json` is never read.
 */
async function mcpDeclaredOf(
  folder: string,
  entry: Record<string, unknown>,
  root: string,
  readAs: ReadAs,
  declared: Record<string, unknown>,
): Promise<{ named: unknown; replaceDefault: boolean; unreadFile?: string }> {
  const codexFile = '.codex-plugin/plugin.json', claudeFile = '.claude-plugin/plugin.json';
  if (readAs.codex || readAs.mcpCodexOnly) {
    const unreadFile = await manifestUnreadFile(folder, root, { codex: {} });
    if (unreadFile) return { named: undefined, replaceDefault: false, unreadFile };
    if (readAs.codex) return { named: declared.mcpServers, replaceDefault: true };
    const codexPath = join(folder, codexFile);
    if (await present(codexPath)) {
      const codexObj = await jsonInside(root, codexPath);
      return { named: codexObj?.mcpServers, replaceDefault: true };
    }
    return { named: declared.mcpServers, replaceDefault: true };
  }
  if (!readAs.tool && !(await present(join(folder, claudeFile)))) {
    const codexPath = join(folder, codexFile);
    if (await present(codexPath)) {
      const codexObj = await jsonInside(root, codexPath);
      if (!codexObj) return { named: undefined, replaceDefault: false, unreadFile: codexFile };
      const hasCodexMcp = codexObj.mcpServers !== undefined;
      return { named: hasCodexMcp ? codexObj.mcpServers : entry.mcpServers, replaceDefault: hasCodexMcp };
    }
  }
  return { named: declared.mcpServers, replaceDefault: false };
}
/** The files and folders lists name, each once, resolved in `folder`: paths, lists of paths, or (commands) a map of name to { source }. */
const listedPaths = (folder: string, ...lists: unknown[]) =>
  [...new Set(lists.flatMap(list => strings(list) ?? Object.values(record(list) ?? {}).map(item => text(record(item)?.source)).filter(Boolean)).map(path => resolve(folder, path)))];
/** What the manifest and entry list for `key` (commands, agents), or with no list in either, the kind's own folder. */
const listedOr = (folder: string, { own, added }: { own: Record<string, unknown>; added: Record<string, unknown> }, key: string) =>
  (own[key] === undefined && added[key] === undefined ? [join(folder, key)] : listedPaths(folder, own[key], added[key]));
/** Each MCP server with what it runs or connects to, how (none where its entry isn't an object), and its entry as JSON, by name. */
const serverList = (servers: Record<string, unknown>) => Object.entries(servers).map(([name, server]) => {
  const entry = record(server);
  return { name, runs: serverRuns(server), entry: JSON.stringify(server), ...(entry ? { transport: entryTransport(entry) } : {}) };
}).sort((first, second) => first.name.localeCompare(second.name));

/** A plugin's skills, read by each tool's rule (see pluginContents). */
async function skillsOf(folder: string, entry: Record<string, unknown>, root: string, readAs: ReadAs, unread?: string[]): Promise<NamedPart[]> {
  const { own, added } = await manifestOf(folder, entry, root, readAs);
  const skillsFolder = join(folder, 'skills');
  const isListed = own.skills !== undefined || added.skills !== undefined;
  const skillPaths = () => {
    // Codex: its list, keeping only ./ paths as Codex does, replaces skills/; an empty one falls back to it.
    if (readAs.codex) { const listed = listedPaths(folder, (strings(own.skills) ?? []).filter(path => path.startsWith('./'))); return listed.length ? listed : [skillsFolder]; }
    // Copilot CLI: what is listed replaces skills/.
    if (readAs.skillsListReplaces && isListed) return listedPaths(folder, own.skills, added.skills);
    // A marketplace's root plugin whose entry lists skills: only those.
    if (readAs.atMarketplaceRoot && added.skills !== undefined) return listedPaths(folder, added.skills);
    // Otherwise skills/ is always read, with every listed folder added.
    return listedPaths(folder, skillsFolder, own.skills, added.skills);
  };
  const listed = await skillsIn(root, folder, skillPaths(), true, unread, !!readAs.codex);
  // Claude Code: a plugin with no skills/ (an empty one counts as none) and no list may be one skill, SKILL.md at its root.
  return listed.length || readAs.codex || isListed ? listed : skillsIn(root, folder, [folder], false, unread);
}

/**
 * The skills an installed copy of a plugin holds, by name, read as its page reads it (see pluginContents): with its
 * marketplace `entry`, or as Codex reads it when `codex` gives the manifest Codex picks.
 */
export async function skillNamesIn(folder: string, entry: Record<string, unknown> = {}, readAs: ReadAs = {}): Promise<string[]> {
  return (await skillsOf(folder, entry, folder, readAs)).map(part => part.name);
}

/**
 * What one plugin holds, by name, read as Claude Code reads it (or, with `codex`, as Codex does). `root` bounds every
 * read: the marketplace, or the plugin's own repository.
 * - Claude Code: plugin.json is the manifest, and its marketplace `entry` adds to it: the entry's skills, commands and
 *   agents are appended to plugin.json's lists (its default, "strict" mode); plugin.json's version wins. With no
 *   plugin.json the entry is the manifest. skills/ is always read, with listed skill folders added, except for a
 *   marketplace's root plugin whose entry lists skills: only those load. Commands and agents lists replace their folders.
 * - Codex (`codex`): only the manifest Codex picks, without the entry; a skills list replaces skills/ unless it is empty.
 * - A plugin that is one skill (SKILL.md at its root, no skills/, no list) is that skill.
 * Lists are paths, lists of paths, or (commands) a map of name to { source }: such a command is named by its file, not
 * its key, and an inline { content } one isn't listed. Agents folders are read too, though Claude Code takes only files.
 * An entry with "strict": false that also lists parts beside a plugin.json is one Claude Code refuses; it is read merged.
 * Hooks and servers are read from their default files plus whatever plugin.json or the entry names (each tool's own rule for
 * hooks: pluginHooks); a copy read for every tool also has each tool's own reading of its hooks (`hooksByTool`), which is what
 * "In each tool" says of them. Instruction files are read at their fixed places (INSTRUCTION_FILES), in every copy alike.
 */
export async function pluginContents(folder: string, entry: Record<string, unknown>, root: string, readAs: ReadAs = {}): Promise<PluginContents> {
  const manifests = await manifestOf(folder, entry, root, readAs), { own, added } = manifests;
  const declared: Record<string, unknown> = { ...own, ...added, version: text(own.version) || added.version };
  const hooks = await hooksOf(folder, root, readAs, declared, own);
  const mcpDecl = await mcpDeclaredOf(folder, entry, root, readAs, declared);
  const badManifest = !!(await manifestUnreadFile(folder, root, readAs));
  // When the active manifest file failed to parse, do not leak fallback .mcp.json servers as if the manifest were empty.
  const servers = (badManifest || mcpDecl.unreadFile)
    ? { values: {} as Record<string, unknown>, unread: true, replacedDefault: false, fromNamed: new Set<string>() }
    : await section(root, folder, mcpDecl.named, 'mcpServers', '.mcp.json', { replaceDefault: mcpDecl.replaceDefault, requireNamedFiles: !readAs.tool, mcp: true });
  const lsp = (await section(root, folder, declared.lspServers, 'lspServers', '.lsp.json')).values;
  const skillsUnread: string[] = [], agentsUnread: string[] = [];
  const outputStyles = await markdownIn(root, folder, listedPaths(folder, join(folder, 'output-styles'), own.outputStyles, added.outputStyles));
  const read: Omit<PluginContents, 'onlyInstructions'> = {
    skills: await skillsOf(folder, entry, root, readAs, skillsUnread),
    commands: await markdownIn(root, folder, listedOr(folder, manifests, 'commands')),
    agents: await markdownIn(root, folder, listedOr(folder, manifests, 'agents'), agentsUnread),
    instructions: await instructionsIn(root, folder),
    ...(readAs.tool && hooks.declarations.length ? { hookDeclarations: hooks.declarations } : {}),
    hooks: hooks.hooks, hooksByTool: hooks.byTool, ...(hooks.unread.length ? { hooksUnread: hooks.unread } : {}),
    mcpServers: serverList(servers.values),
    mcpUsesPluginRoot: JSON.stringify(servers.values).includes('${CLAUDE_PLUGIN_ROOT}'),
    lspServers: Object.keys(lsp).sort(),
    ...(outputStyles.length ? { outputStyles } : {}),
    bin: (await listInside(root, folder)).includes('bin'),
    version: text(declared.version) || undefined,
  };
  const unread = ([['skill', skillsUnread.length], ['agent', agentsUnread.length], ['mcp', servers.unread || !!mcpDecl.unreadFile]] as const)
    .filter(([, hit]) => badManifest || hit).map(([kind]) => kind);
  if (unread.length) read.unread = unread;
  return { ...read, onlyInstructions: await holdsOnlyInstructions(root, folder, declared, read) };
}

/**
 * What the plugin text keeps of a plugin (plugintext.ts): its skills, agents and MCP servers, read as pluginContents reads them,
 * and the files its servers come from (.mcp.json unless replaced by a Codex manifest, plus any its manifest or entry names).
 * A copy holding only some of the plugin's files is read twice: first with an empty stand-in for each file `searchedFile`
 * accepts, to learn which files to fetch (the skills' and agents' files, and these server files), then with those files in place.
 */
export async function searchedParts(folder: string, entry: Record<string, unknown>, root: string, readAs: ReadAs = {}): Promise<Pick<PluginContents, 'skills' | 'agents' | 'mcpServers'> & { serverFiles: string[] }> {
  const manifests = await manifestOf(folder, entry, root, readAs), declared: Record<string, unknown> = { ...manifests.own, ...manifests.added };
  const mcpDecl = await mcpDeclaredOf(folder, entry, root, readAs, declared);
  const badManifest = !!(await manifestUnreadFile(folder, root, readAs));
  const servers = (badManifest || mcpDecl.unreadFile)
    ? { values: {} as Record<string, unknown>, unread: true, replacedDefault: true, fromNamed: new Set<string>() }
    : await section(root, folder, mcpDecl.named, 'mcpServers', '.mcp.json', { replaceDefault: mcpDecl.replaceDefault, mcp: true });
  return {
    skills: await skillsOf(folder, entry, root, readAs),
    agents: await markdownIn(root, folder, listedOr(folder, manifests, 'agents')),
    mcpServers: serverList(servers.values),
    serverFiles: [...(servers.replacedDefault ? [] : [join(folder, '.mcp.json')]), ...namedFiles(mcpDecl.named).map(path => resolve(folder, path))],
  };
}
/** The only files searchedParts reads: a skill's SKILL.md, an agent's .md, a manifest's or server file's .json. */
export const searchedFile = (path: string) => /\.(md|json)$/.test(path);

/** What may sit at a plugin's root beside its instruction files without being a part: a manifest's folder, a README, a licence. */
const BESIDE_INSTRUCTIONS = /^(\.claude-plugin|\.codex-plugin|readme(\.\w+)?|licen[cs]e(\.\w+)?)$/i;
/** The manifest's and marketplace entry's fields that name no part beyond those read here: what describes it, and the kinds read. */
const KNOWN_FIELDS = new Set(['$schema', 'name', 'displayName', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'tags',
  'category', 'source', 'strict', 'skills', 'commands', 'agents', 'hooks', 'mcpServers', 'lspServers']);

/**
 * Whether a plugin holds instruction files and nothing else that could be a part, so installing it makes no tool read anything
 * of it. It looks at three things: every kind read here (all must be empty: skills, commands, agents, hooks, MCP and LSP servers,
 * bin/); every file in the plugin's folder, as far down as parts are read (each must be one of its instruction files, or at its
 * root a manifest's folder, a README or a licence); and every field of its manifest and marketplace entry (each in KNOWN_FIELDS).
 * So an output style, a theme, a monitor, Codex's apps, Copilot's own hooks folder, or a part of any kind not read here makes it
 * false, as does a folder that can't be listed or a link.
 */
async function holdsOnlyInstructions(root: string, folder: string, declared: Record<string, unknown>, read: Omit<PluginContents, 'onlyInstructions'>): Promise<boolean> {
  const partsRead = read.skills.length + read.commands.length + read.agents.length + read.hooks.length + read.mcpServers.length + read.lspServers.length + (read.outputStyles?.length ?? 0);
  if (!read.instructions.length || partsRead || read.bin || Object.keys(declared).some(field => !KNOWN_FIELDS.has(field))) return false;
  const instructionFiles = new Set(read.instructions.map(file => join(folder, file.path)));
  const holdsNothingElse = async (dir: string, level: number): Promise<boolean> => {
    const names = (await inside(root, dir)) ? await readdir(dir).catch(() => undefined) : undefined;
    if (!names) return false;
    for (const name of names) {
      const path = join(dir, name);
      if (instructionFiles.has(path) || (dir === folder && BESIDE_INSTRUCTIONS.test(name))) continue;
      const isFolder = (await lstat(path).catch(() => undefined))?.isDirectory();
      if (!isFolder || level >= NESTED_LEVELS - 1 || !(await holdsNothingElse(path, level + 1))) return false;
    }
    return true;
  };
  return holdsNothingElse(folder, 0);
}

/** How one tool's installed copy (or a marketplace copy, when `tool` is undefined) reads its parts. */
const readAsFor = async (path: string, tool?: HarnessId, atMarketplaceRoot = false, codexOnly = false, root = path): Promise<ReadAs> =>
  ({ codex: tool === 'codex-cli' || codexOnly ? await codexManifest(path, undefined, root) : undefined, skillsListReplaces: tool === 'copilot-cli', atMarketplaceRoot, ...(tool ? { tool } : {}) });
/**
 * What a tool's installed copy of a plugin holds (in `path`), as that tool reads it: Codex by its own manifest, Copilot CLI
 * with a skills list replacing the skills folder and its own hooks files. `entry`: its marketplace entry, where known.
 */
export async function installedContents(tool: HarnessId, path: string, entry: Record<string, unknown> = {}, atMarketplaceRoot = false): Promise<PluginContents> {
  return pluginContents(path, entry, path, await readAsFor(path, tool, atMarketplaceRoot));
}
/** A plugin copy's skills, read by the same rule as installedContents (or a marketplace copy when `tool` is undefined), bounded to `folder`. */
export const pluginSkills = async (folder: string, entry: Record<string, unknown>, tool?: HarnessId, atMarketplaceRoot = false, codexOnly = false) =>
  skillsOf(folder, entry, folder, await readAsFor(folder, tool, atMarketplaceRoot, codexOnly));
/**
 * Where Copilot CLI finds a plugin's hooks: a plugin's own hooks.json or hooks/hooks.json, an Agent Plugin's
 * com.github.copilot/hooks/hooks.json (https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference).
 * A plugin is one kind or the other, so all three are read.
 */
const COPILOT_HOOK_FILES = ['hooks.json', 'hooks/hooks.json', 'com.github.copilot/hooks/hooks.json'];
/** Copilot CLI's own manifest in a plugin copy: the first of its places that holds one, before Claude Code's (same reference). */
async function copilotManifest(folder: string) {
  for (const place of ['.plugin/plugin.json', 'plugin.json', '.github/plugin/plugin.json']) { const found = await jsonInside(folder, join(folder, place)); if (found) return found; }
  return undefined;
}

/** The files behind a plugin's skills, agents and MCP servers, read as its items in Pi, OpenCode and Antigravity (pluginlibrary.ts readPlugin). */
export interface PluginFiles {
  /** The plugin's folder: a server's relative paths are checked against it. */
  folder: string;
  /** Each skill's folder (the plugin's own folder for a plugin that is one skill at its root). */
  skills: string[];
  /** Each agent's file: its name, its path from `folder`, its text, and whether that text is all of it. */
  agents: { name: string; path: string; text: string; whole: boolean }[];
  servers: Record<string, unknown>;
  /** True when the manifest's declared `mcpServers` replaced `.mcp.json` (Codex rules). */
  replacesDefaultServers?: boolean;
  /** Server names declared directly by the manifest/entry (used when merging plugin MCP servers with `.mcp.json`). */
  manifestServerKeys?: string[];
  /** Which manifest file failed to read when `unread.manifest` is true (kept outside `unread` to preserve its shape). */
  unreadManifestFile?: string;
  /**
   * What is there but couldn't be read: skills and agents by name, or '*' when a folder of them (or plugin.json, which may
   * name other folders) couldn't be read; `servers` when a servers file isn't readable JSON; `manifest` when that was its
   * plugin.json (then every kind has '*' or `servers`). An update keeps those parts as installed rather than reading their
   * absence as the plugin dropping them.
   */
  unread: { skills: string[]; agents: string[]; servers: boolean; manifest: boolean };
}
/** A plugin's parts read by the same rules as pluginContents (including `.codex-plugin/plugin.json` when Codex or sole manifest), with the files to copy. */
export async function pluginFiles(folder: string, entry: Record<string, unknown>, root: string, readAs: ReadAs = {}): Promise<PluginFiles> {
  const manifests = await manifestOf(folder, entry, root, readAs);
  const declared: Record<string, unknown> = { ...manifests.own, ...manifests.added };
  // An unreadable plugin.json may declare other folders for any kind: every kind's contents count as unknown then.
  const badManifestFile = await manifestUnreadFile(folder, root, readAs);
  const badManifest = !!badManifestFile;
  const mcpDecl = await mcpDeclaredOf(folder, entry, root, readAs, declared);
  // Suppress fallback .mcp.json servers when the active manifest failed to parse so stale fallback entries are never offered.
  const servers = (badManifest || mcpDecl.unreadFile)
    ? { values: {} as Record<string, unknown>, unread: true, replacedDefault: false, fromNamed: new Set<string>() }
    : await section(root, folder, mcpDecl.named, 'mcpServers', '.mcp.json', { replaceDefault: mcpDecl.replaceDefault, requireNamedFiles: true, mcp: true });
  const unread = { skills: badManifest ? ['*'] : [] as string[], agents: badManifest ? ['*'] : [] as string[], servers: servers.unread || badManifest || !!mcpDecl.unreadFile, manifest: badManifest };
  const skills = (await skillsOf(folder, entry, root, readAs, unread.skills)).map(part => join(folder, part.path));
  const agents: PluginFiles['agents'] = [];
  for (const part of await markdownIn(root, folder, listedOr(folder, manifests, 'agents'), unread.agents)) {
    // Read again with its size known: a part copied as an item is never a cut copy.
    const file = join(folder, part.path);
    const read = await readInside(root, file, PART_FILE_LIMIT);
    if (read) agents.push({ name: agentName(file), path: part.path, text: read.text, whole: read.whole });
    else unread.agents.push(agentName(file));
  }
  const unreadManifestFile = badManifestFile ?? mcpDecl.unreadFile;
  return {
    folder, skills, agents, servers: servers.values, unread,
    ...(unreadManifestFile ? { unreadManifestFile } : {}),
    ...(servers.replacedDefault ? { replacesDefaultServers: true } : {}),
    ...(servers.fromNamed.size ? { manifestServerKeys: [...servers.fromNamed] } : {}),
  };
}

/**
 * Projects the placement reader's (atlink.ts pluginItems) per-part identity, readability and per-tool skill/MCP load limits
 * onto read-only offered-detail metadata, matching real files explicitly (never by array order) and using the exact source
 * paths `filePartsOf` and `mcpPartsOf` key by.
 */
export async function projectOfferedItems(
  files: PluginFiles,
  read: Record<'skill' | 'agent' | 'mcp', { items: readonly { folder: string; folderName: string; key: string; name?: string; files: string[]; unreadable?: string; leftOut?: true; content?: unknown }[] }>,
  cannot: {
    mcp?: (tool: HarnessId, server: NeutralServer) => string | undefined;
    skill?: (name: string, directory: string, tools: readonly HarnessId[]) => Promise<Partial<Record<HarnessId, string>>>;
  } = {},
): Promise<OfferedPart[]> {
  const out: OfferedPart[] = [];
  const reason = (item: { unreadable?: string; leftOut?: true }) => (item.unreadable ? { unreadable: item.unreadable, ...(item.leftOut ? { leftOut: true as const } : {}) } : {});
  const skillFolders = new Set(files.skills.map(dir => displayPath(relative(files.folder, dir))));
  const skillItemTools = harnessIds.filter(tool => holds(tool, 'skill'));
  for (const item of read.skill.items) {
    if (!item.files.length || !skillFolders.has(item.folder)) continue;
    const name = item.name ?? item.folderName;
    const dir = (item.content as { directory?: string } | undefined)?.directory ?? join(files.folder, item.folder);
    const cant = !item.unreadable && cannot.skill ? await cannot.skill(name, dir, skillItemTools) : {};
    out.push({ kind: 'skill', path: item.folder || '.', key: item.key, name, ...reason(item), ...(Object.keys(cant).length ? { cannot: cant } : {}) });
  }
  const agentPaths = new Set(files.agents.map(agent => agent.path));
  for (const item of read.agent.items) {
    if (!item.files.length) continue;
    const path = item.folder ? `${item.folder}/${item.files[0]}` : item.files[0]!;
    if (!agentPaths.has(path)) continue;
    out.push({ kind: 'agent', path, key: item.key, name: item.name ?? item.key, ...reason(item) });
  }
  const mcpItemTools = harnessIds.filter(tool => holds(tool, 'mcp'));
  for (const item of read.mcp.items) {
    const serverName = item.name ?? item.key;
    const cant: Partial<Record<HarnessId, string>> = {};
    if (!item.unreadable && cannot.mcp && item.content) {
      for (const tool of mcpItemTools) { const why = cannot.mcp(tool, item.content as NeutralServer); if (why) cant[tool] = why; }
    }
    out.push({ kind: 'mcp', path: `mcp/${serverName}`, key: item.key, name: serverName, ...reason(item), ...(Object.keys(cant).length ? { cannot: cant } : {}) });
  }
  return out;
}

/**
 * A plugin's contents plus its README. A plugin that is the marketplace's own root (`atMarketplaceRoot`) has no README of
 * its own: it shares the marketplace's, which the marketplace's page already shows.
 */
export async function pluginDetail(folder: string, entry: Record<string, unknown>, root: string, atMarketplaceRoot = false, readAs: ReadAs = {}): Promise<PluginDetail> {
  return { ...(await pluginContents(folder, entry, root, { ...readAs, atMarketplaceRoot })), readme: atMarketplaceRoot ? undefined : await readmeIn(folder, root), offered: true };
}

/** Where a plugin outside the marketplace lives: a Git URL to read it from (https only), a folder in it and a branch. */
export function remoteOf(where: unknown): { url: string; path: string; ref?: string; sha?: string } | undefined {
  const entry = record(where);
  if (!entry) return undefined;
  const path = text(entry.path).replace(/^\.?\//, '');
  // A branch or tag must look like one (never an option); a pinned commit is 7 to 40 hex digits.
  const ref = /^[\w./-]{1,200}$/.test(text(entry.ref)) && !text(entry.ref).startsWith('-') ? text(entry.ref) : undefined;
  const sha = /^[0-9a-f]{7,40}$/i.test(text(entry.sha)) ? text(entry.sha) : undefined;
  const repo = entry.source === 'github' ? githubRepo(text(entry.repo)) : undefined;
  if (repo) return { url: `https://github.com/${repo}.git`, path, ref, sha };
  if (['url', 'git-subdir', 'git'].includes(text(entry.source)) && isHttps(entry.url)) return { url: text(entry.url), path, ref, sha };
  return undefined;
}

/** Where a plugin outside the marketplace comes from, in words, with an https web link when there is one. */
export function sourceOf(where: unknown): { label: string; url?: string } | undefined {
  const entry = record(where);
  if (!entry) return undefined;
  const kind = text(entry.source);
  const remote = remoteOf(where);
  if (remote) {
    const web = remote.url.replace(/\.git$/, '');
    const repo = githubRepo(web);
    const label = `${repo ? `GitHub: ${repo}` : web.slice('https://'.length)}${remote.path ? `/${remote.path}` : ''}`;
    return { label, url: remote.path && repo ? `${web}/tree/${remote.ref ?? 'HEAD'}/${remote.path}` : web };
  }
  if (kind === 'npm' && /^(@[\w.-]+\/)?[\w.-]+$/.test(text(entry.package))) return { label: `npm: ${text(entry.package)}`, url: `https://www.npmjs.com/package/${text(entry.package)}` };
  if (kind === 'pip' && text(entry.package)) return { label: `pip: ${text(entry.package)}` };
  if (kind === 'command' && text(entry.command)) return { label: `Found by running: ${text(entry.command)}` };
  if (text(entry.url)) return { label: text(entry.url) };
  return kind ? { label: kind } : undefined;
}

/** Where a marketplace comes from, short: "GitHub: owner/repo", "Folder: name" (a local folder), or the source as given. */
export function sourceLabel(source: string): string {
  const repo = githubRepo(source);
  if (repo) return `GitHub: ${repo}`;
  return isFolder(source) ? `Folder: ${basename(resolve(source))}` : source;
}

/** A web page for the marketplace itself, for GitHub sources. */
export function marketplacePage(source: string): string | undefined {
  const repo = githubRepo(source);
  return repo ? `https://github.com/${repo}` : undefined;
}
