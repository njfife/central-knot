// MCP servers in each tool's own format: one tool's entries read into one shape (NeutralServer, the part every tool holds the
// same way; the rest of an entry is that tool's own fields, `extras`), what a tool can't hold (cannotHold), what can't run
// once copied out of the folder it sits in (runsFrom: a plugin's, or a source's repository), and one entry written or removed
// with every other byte of the settings file kept (editEntry, rereading and checking the file first, so a save made meanwhile
// is never lost). Nothing here decides anything: servers.ts is MCP servers on Central Knot's library (the servers' Kind), which
// reads and writes through this module; mcpswitch.ts is each tool's own switch for a server.
// Claude Code's file is edited under Claude Code's own lock (takeClaudeLock) and replaced in place (share.ts writeFileChecked
// `inPlace`). Measured on Claude Code 2.1.325, 2026-11-16: its saves and `claude mcp add` take the folder `<file>.lock`
// (abandoned after 10 s) and read the file again first; it also writes unlocked (at exit, when the lock stays busy), its older
// copy if it finds the file missing. Rapid writes it undid under load: 80 of 2,646 unlocked; 2 of 8,789 locked but moved
// aside; none of 13,243 in place. Those unlocked writes are the gap left, both ways: one landing between Central Knot's check
// and its rename is written over, and Claude Code's own change in it is lost (not measured); one that read the file before the
// rename and lands after it puts the older file back, which the next pass reads as the server turned off by hand or an older
// version come back as an edit (each with its click back), or, where it undoes a removal, as the server back in Claude Code with
// nothing applied there, left alone as a copy Central Knot didn't put there, which its row says (the measures above: none of
// 13,243). The kit that measures it again: /home/picoder/work/ck-next/claude-write-kit (race-ck.sh).
import { record, withoutBom } from './values.ts';
import { lstat, mkdir, readFile, readlink, realpath, rmdir, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { entryTransport, HOST_TEMPLATE, inside, PLUGIN_ONLY } from './catalogdetail.ts';
import { configRoot, harnesses, openCodeSettings } from './harnesses.ts';
import { errorCode, exists, itemKey, plainError, recoverParked, sha256, shownText, writeFileChecked, type ShareContext } from './share.ts';
import { inlineMembers, memberAt, ownEnd, readJsonc, readTomlTables, setJsonMember, setTomlTable, tomlHeader, tomlValue, type TomlValue } from './textedit.ts';
import type { FileRead, HarnessId } from './types.ts';

// ---------- Shapes ----------

/** The fields every tool can hold the same way (CD §5, Representable). Anything else is a tool's own and stays where it is. */
export interface NeutralServer { transport: 'stdio' | 'http' | 'sse'; command?: string; args?: string[]; env?: Record<string, string>; cwd?: string; url?: string; headers?: Record<string, string> }

export interface McpEntry {
  name: string;
  tool: HarnessId;
  file: string;
  server: NeutralServer;
  /**
   * The tool's own fields for this server, kept when Central Knot rewrites it there. JSON values, or TOML lines: in Codex also
   * each own subtable (keyed `[sub]`) and each comment line among the table's own lines (keyed `#1`, `#2`…), in their order.
   */
  extras: Record<string, unknown>;
  /** Where OpenCode holds it (`mcp.<name>`, or `mcp.servers.<name>`): its own switch differs between the two. */
  place?: string[];
  /** Antigravity: its remote server's address is written under `url`, not `serverUrl` (the key Central Knot writes otherwise). */
  urlKey?: 'url';
  hash: string;
  /** Why this entry is never shared: it belongs to the app that wrote it, such as ChatGPT desktop. */
  hostBound?: string;
  /** Why this raw entry cannot be parsed cleanly without losing launch fields (malformed args, env, headers, command, cwd, url, or type). */
  rawProblem?: string;
}

/**
 * A tool's own part of one server's entry: its name there as written (it may differ by case from another tool's), where
 * OpenCode had it, the key Antigravity's had its address under, and its own fields and lines (`extras`), so Off then On gives
 * the tool back its entry. Kept as text (ownText) by serverstore.ts.
 */
export interface OwnPart { name: string; place?: string[]; urlKey?: 'url'; extras: Record<string, unknown> }
export const ownText = (own: OwnPart) => JSON.stringify(own);
/** One entry's own part as text (servers.ts serverKind ownOf, and a source's .mcp.json entry: atlink.ts serversAt). */
export const ownPartOf = (entry: OwnPart) => ownText({ name: entry.name, place: entry.place, urlKey: entry.urlKey, extras: entry.extras });

/**
 * A server's parts in the order a sentence lists them, with each one's words, and for a map, the words for one entry of it:
 * a version's note names the parts (servers.ts changesOf), and Merge takes each part whole, a map entry by entry (merge.ts
 * mergeServer), naming a conflict as "the command" or "the header Authorization".
 */
export const SERVER_PARTS: [keyof NeutralServer, string, string?][] = [['transport', 'transport'], ['command', 'command'], ['args', 'arguments'],
  ['env', 'environment', 'environment variable'], ['cwd', 'working folder'], ['url', 'URL'], ['headers', 'headers', 'header']];

// ---------- Files ----------

const rootOf = (context: Pick<ShareContext, 'home' | 'overrides'>, tool: HarnessId) => configRoot(harnesses[tool], context.home, context.overrides?.[tool]);

/** Where each tool keeps user-wide MCP servers. Claude Code's moves with CLAUDE_CONFIG_DIR. */
export function mcpFile(context: Pick<ShareContext, 'home' | 'overrides'>, tool: HarnessId): string {
  switch (tool) {
    case 'claude-cli': return context.overrides?.[tool] ? join(context.overrides[tool]!, '.claude.json') : join(context.home, '.claude.json');
    case 'copilot-cli': return join(rootOf(context, tool), 'mcp-config.json');
    // Pi 1.5.0 reads ~/.pi/agent/mcp.json, in the same mcpServers shape as Claude's (CD §5, Appendix A).
    case 'pi-cli': return join(rootOf(context, tool), 'mcp.json');
    case 'codex-cli': return join(rootOf(context, tool), 'config.toml');
    case 'opencode-cli': return openCodeSettings(rootOf(context, tool));
    case 'antigravity-cli': return join(rootOf(context, tool), 'mcp_config.json');
  }
}

/** A value with object keys sorted (and undefined left out), so the same settings hash the same however they were written. */
export const canonical = (value: unknown): unknown => (Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([first], [second]) => first.localeCompare(second)).map(([key, item]) => [key, canonical(item)])) : value);
export const serverHash = (server: NeutralServer) => sha256(JSON.stringify(canonical(server)));

const isScalar = (value: unknown) => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean';
const nonEmpty = <T extends object>(value: T | undefined) => (value && Object.keys(value).length ? value : undefined);
const strictString = (value: unknown, field: string): { value?: string; problem?: string } =>
  (value === undefined || value === null ? {} : typeof value === 'string' ? { value } : { problem: `Its ${field} must be text.` });
const strictList = (value: unknown, field: string): { value?: string[]; problem?: string } => {
  if (value === undefined || value === null) return {};
  if (!Array.isArray(value)) return { problem: `Its ${field} must be a list of arguments.` };
  if (value.some(item => !isScalar(item))) return { problem: `Its ${field} ${field.endsWith('s') ? 'contain' : 'contains'} an unsupported non-text value.` };
  return { value: nonEmpty(value.map(String)) };
};
const strictMap = (value: unknown, field: string): { value?: Record<string, string>; problem?: string } => {
  if (value === undefined || value === null) return {};
  const obj = record(value);
  if (!obj) return { problem: `Its ${field} must be a map of text values.` };
  if (Object.values(obj).some(item => !isScalar(item))) return { problem: `Its ${field} ${field.endsWith('s') ? 'contain' : 'contains'} an unsupported non-text value.` };
  return { value: nonEmpty(Object.fromEntries(Object.entries(obj).map(([key, item]) => [key, String(item)]))) };
};
const JSON_TRANSPORTS = new Set(['stdio', 'local', 'http', 'streamable-http', 'sse']);
/** A server kept in the neutral shape as the readers above read an entry: an empty list or map is none (partsmigrate.ts reads the servers alpha 1 kept so). */
export const asRead = (server: NeutralServer): NeutralServer => ({ ...server, args: nonEmpty(server.args), env: nonEmpty(server.env), headers: nonEmpty(server.headers) });

const APP_BUNDLE = /[\\/][^\\/]+\.app[\\/]/;
const NODE_REPL_PATH = /(?:^|[\\/])node_repl(?:\.(?:[cm]?js|[cm]?ts|exe|bin))?$/i;
const NODE_INTERPRETERS = new Set(['node', 'nodejs']);
const NODE_VALUE_FLAGS = new Set([
  '-r', '--require', '--import', '--loader', '--experimental-loader', '--env-file', '--env-file-if-exists',
  '--title', '-C', '--conditions', '--input-type', '--redirect-warnings', '--diagnostic-dir',
  '--heapsnapshot-signal', '--report-dir', '--report-directory', '--report-filename', '--report-signal',
  '--max-http-header-size', '--openssl-config', '--icu-data-dir',
  '--cpu-prof-dir', '--cpu-prof-name', '--heap-prof-dir', '--heap-prof-name',
]);
const NODE_INLINE_FLAGS = new Set(['-e', '--eval', '-p', '--print']);
const HOST_VAR_NAMES = /(?<!\$)\$\{(PLUGIN_ROOT|PLUGIN_DATA|CODEX_PLUGIN_ROOT|CODEX_PLUGIN_DATA|COPILOT_PLUGIN_ROOT|COPILOT_PLUGIN_DATA|CLAUDE_PLUGIN_OPTION_[A-Za-z0-9_]*)(?:\}|:[-=?+])|(?<!\$)\$(CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CLAUDE_PLUGIN_OPTION_[A-Za-z0-9_]*|PLUGIN_ROOT|PLUGIN_DATA|CODEX_PLUGIN_ROOT|CODEX_PLUGIN_DATA|COPILOT_PLUGIN_ROOT|COPILOT_PLUGIN_DATA)(?![A-Za-z0-9_])/g;
/** Tool-specific launch/environment keys in a `.mcp.json` / plugin server definition that Central Knot's shared MCP format does not carry. */
const UNPORTABLE_LAUNCH_KEYS = ['env_vars', 'env_http_headers', 'http_headers', 'bearer_token_env_var', 'environment'] as const;

const hasFieldValue = (value: unknown): boolean => {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
  return true;
};

/** Non-empty host-specific launch fields present on a `.mcp.json` entry that would be lost if copied to other tools. */
export const unportableFields = (raw: Record<string, unknown>): string[] =>
  UNPORTABLE_LAUNCH_KEYS.filter(key => key in raw && hasFieldValue(raw[key]));

const commandBase = (command: string) => command.trim().split(/[\\/]/).at(-1)!.replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase();

/** Unwraps a leading `/usr/bin/env` launcher into the effective executable and its remaining arguments. */
function unwrapCommand(server: NeutralServer): { exe: string; rest: string[] } {
  const rawExe = server.command?.trim() ?? '';
  const rawArgs = (server.args ?? []).map(arg => arg.trim());
  if (!rawExe || commandBase(rawExe) !== 'env') return { exe: rawExe, rest: rawArgs };
  let pastOptions = false;
  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i]!;
    if (!arg) continue;
    if (!pastOptions) {
      if (arg === '--') { pastOptions = true; continue; }
      if (arg === '-S' || arg === '--split-string' || arg.startsWith('--split-string=')) return { exe: '', rest: [] };
      if (arg === '-u' || arg === '--unset' || arg === '-C' || arg === '--chdir') { i++; continue; }
      if (arg.startsWith('-')) continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(arg)) continue;
    return { exe: arg, rest: rawArgs.slice(i + 1) };
  }
  return { exe: '', rest: [] };
}

/** Target script path when launched via `node`/`nodejs` (including through `/usr/bin/env`), skipping value-taking Node flags and inline `-e`/`-p` code. */
function nodeScriptTarget(exe: string, rest: string[]): string | undefined {
  if (!exe || !NODE_INTERPRETERS.has(commandBase(exe))) return undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (!arg) continue;
    if (arg === '--') return rest[i + 1] || undefined;
    if (NODE_INLINE_FLAGS.has(arg) || arg.startsWith('--eval=') || arg.startsWith('--print=')) return undefined;
    if (NODE_VALUE_FLAGS.has(arg)) { i++; continue; }
    if (arg.startsWith('-')) continue;
    return arg;
  }
  return undefined;
}

/** True when `serialized` references a host/plugin runtime placeholder that is not explicitly supplied in `env`. */
function hasUnresolvedHostTemplate(serialized: string, env: Record<string, unknown> | undefined): boolean {
  HOST_VAR_NAMES.lastIndex = 0;
  for (let match = HOST_VAR_NAMES.exec(serialized); match; match = HOST_VAR_NAMES.exec(serialized)) {
    const varName = match[1] ?? match[2]!;
    const own = env && typeof env[varName] === 'string' ? env[varName] as string : undefined;
    if (!own || PLUGIN_ONLY.test(own) || HOST_TEMPLATE.test(own)) return true;
  }
  return false;
}

/** Belongs to the app that wrote it (non-portable across tools): ChatGPT desktop's own servers, an internal node_repl executable/script, or a command/cwd/target inside an app bundle. */
export function hostBound(name: string, server: NeutralServer): string | undefined {
  if (name === 'node_repl') return 'ChatGPT desktop keeps this server for itself.';
  const { exe, rest } = unwrapCommand(server);
  const target = nodeScriptTarget(exe, rest);
  if ([server.command, exe, server.cwd, target].some(path => path && APP_BUNDLE.test(path))) return 'It runs from inside an app, so it belongs to that app.';
  if ([server.command, exe, target].some(path => path && NODE_REPL_PATH.test(path.trim()))) return 'It relies on an internal node_repl runtime that only its host app provides.';
  return undefined;
}

/**
 * Why a normalized MCP server is genuinely incomplete / unlaunchable on its own: missing command/URL, unresolved
 * host/plugin runtime placeholders, or definite bare `node`/`nodejs` (including via `env node`) with no script,
 * arguments, or preload. Host-owned `.app` servers that work on this computer stay in `hostBound`, not here.
 */
export function launchProblem(server: NeutralServer): string | undefined {
  const problem = missingLaunchTarget(server);
  if (problem) return problem;
  const serialized = JSON.stringify(server);
  if (PLUGIN_ONLY.test(serialized) || hasUnresolvedHostTemplate(serialized, server.env)) {
    return 'It uses host-specific template variables that only its host tool fills in.';
  }
  return undefined;
}

/** Whether a parsed MCP entry is a valid remote HTTP/SSE server (non-empty URL, no local command, no raw parsing problem). */
export const isRemoteEntry = (entry: Pick<McpEntry, 'server' | 'rawProblem'>): boolean =>
  !entry.rawProblem && (entry.server.transport === 'http' || entry.server.transport === 'sse')
  && !!entry.server.url?.trim() && !entry.server.command;

/** The host resolves its own plugin variables. Reads remote-URL eligibility and known launch problems for an installed plugin entry. */
export function pluginMcpFacts(tool: HarnessId, name: string, entry: string): { remoteUrl?: boolean; launchProblem?: string } {
  const raw = record(JSON.parse(entry));
  if (!raw) return { launchProblem: 'The server entry must be a JSON object.' };
  if (typeof raw.type === 'string' && !JSON_TRANSPORTS.has(raw.type)) return {};
  const parsed = fromJson(name, tool, '', raw);
  const problem = parsed.rawProblem ?? missingLaunchTarget(parsed.server);
  return {
    ...(parsed.server.transport !== 'stdio' ? { remoteUrl: isRemoteEntry(parsed) } : {}),
    ...(problem ? { launchProblem: problem } : {}),
  };
}

/** The host resolves its own plugin variables. Check only known launch shapes inside an installed plugin. */
export const pluginLaunchProblem = (tool: HarnessId, name: string, entry: string): string | undefined =>
  pluginMcpFacts(tool, name, entry).launchProblem;

function missingLaunchTarget(server: NeutralServer): string | undefined {
  if (server.transport === 'stdio') {
    if (!server.command?.trim()) return 'It has no command to run.';
  } else if (!server.url?.trim()) {
    return 'It has no URL.';
  }
  if (server.transport === 'stdio') {
    const { exe, rest } = unwrapCommand(server);
    if (exe && NODE_INTERPRETERS.has(commandBase(exe)) && !rest.some(arg => arg.length > 0)) {
      const nodeOpts = server.env?.NODE_OPTIONS ?? '';
      if (!/(?:^|\s)(?:-r|--require|--import|--loader|--experimental-loader)(?:=|\s|$)/.test(nodeOpts)) {
        return `It starts bare ${commandBase(exe)} with no script or arguments.`;
      }
    }
  }
  return undefined;
}

export function fromJson(name: string, tool: HarnessId, file: string, raw: Record<string, unknown>): McpEntry {
  const type = strictString(raw.type, 'type');
  const badType = type.value && !JSON_TRANSPORTS.has(type.value) ? `Its transport type “${type.value}” isn’t supported.` : undefined;
  const command = strictString(raw.command, 'command');
  const args = strictList(raw.args, 'args');
  const env = strictMap(raw.env, 'env');
  const cwd = strictString(raw.cwd, 'cwd');
  const url = strictString(raw.url, 'url');
  const headers = strictMap(raw.headers, 'headers');
  const rawProblem = type.problem ?? badType ?? command.problem ?? args.problem ?? env.problem ?? cwd.problem ?? url.problem ?? headers.problem;
  const server: NeutralServer = {
    transport: entryTransport(raw),
    command: command.value, args: args.value, env: env.value,
    cwd: cwd.value, url: url.value, headers: headers.value,
  };
  const extras = Object.fromEntries(Object.entries(raw).filter(([key]) => !['type', 'command', 'args', 'env', 'cwd', 'url', 'headers'].includes(key)));
  return { name, tool, file, server, extras, hash: serverHash(server), hostBound: hostBound(name, server), ...(rawProblem ? { rawProblem } : {}) };
}

// OpenCode keeps its servers under `mcp` in its settings file, in two places both of its lines read (measured on 1.19.5 and
// 2.2.5): `mcp.<name>`, and `mcp.servers.<name>`, which the newer line's own command writes. An entry is
// `{ type: "local", command: [program, ...arguments], environment, cwd }` or `{ type: "remote", url, headers }`.

/**
 * OpenCode's servers as its settings hold them: each name with its place there (a path of keys) and its entry as written.
 * `mcp.servers` is the newer line's holder of servers unless it is itself a server someone named "servers" (which has a
 * `type`). Throws when the text isn't a JSON object.
 */
function openCodeServers(text: string): { name: string; place: string[]; raw: unknown }[] {
  const settings = record(text.trim() ? readJsonc(text) : {});
  if (!settings || ('mcp' in settings && !record(settings.mcp))) throw new Error('mcp is not an object');
  const mcp = record(settings.mcp) ?? {};
  const held = record(mcp.servers);
  const holder = held && typeof held.type !== 'string' ? held : undefined;
  return [
    ...Object.entries(mcp).filter(([name]) => !(holder && name === 'servers')).map(([name, raw]) => ({ name, place: ['mcp', name], raw })),
    ...Object.entries(holder ?? {}).map(([name, raw]) => ({ name, place: ['mcp', 'servers', name], raw }))];
}

/** One server's place in OpenCode's settings and its entry as written; nothing when it has none. Throws when the text isn't a JSON object. */
export const openCodeServer = (text: string, name: string) => openCodeServers(text).findLast(server => server.name === name);

function fromOpenCode(name: string, file: string, raw: Record<string, unknown>, place: string[]): McpEntry {
  const type = strictString(raw.type, 'type');
  const remote = raw.type === 'remote' || (raw.type === undefined && typeof raw.url === 'string');
  const commandParts = raw.command === undefined ? { value: [] as string[] }
    : typeof raw.command === 'string' ? { value: [raw.command] }
    : Array.isArray(raw.command) ? (raw.command.some(item => !isScalar(item)) ? { value: [] as string[], problem: 'Its command contains an unsupported non-text value.' } : { value: raw.command.map(String) })
    : { value: [] as string[], problem: 'Its command must be text or a list of arguments.' };
  const url = strictString(raw.url, 'url');
  const headers = strictMap(raw.headers, 'headers');
  const env = strictMap(raw.environment, 'environment');
  const cwd = strictString(raw.cwd, 'cwd');
  const rawProblem = type.problem ?? (remote ? (url.problem ?? headers.problem) : (commandParts.problem ?? env.problem ?? cwd.problem));
  const command = commandParts.value;
  const server: NeutralServer = remote
    ? { transport: 'http', url: url.value, headers: headers.value }
    : { transport: 'stdio', command: command[0], args: command.length > 1 ? command.slice(1) : undefined, env: env.value, cwd: cwd.value };
  const extras = Object.fromEntries(Object.entries(raw).filter(([key]) => !['type', 'command', 'environment', 'cwd', 'url', 'headers'].includes(key)));
  return { name, tool: 'opencode-cli', file, server, extras, place, hash: serverHash(server), hostBound: hostBound(name, server), ...(rawProblem ? { rawProblem } : {}) };
}

/** A server as OpenCode's settings hold it, with its own fields there kept. */
function openCodeEntry(server: NeutralServer, extras: Record<string, unknown>): Record<string, unknown> {
  const entry: Record<string, unknown> = server.transport === 'stdio'
    ? { type: 'local', command: [server.command, ...(server.args ?? [])], environment: server.env, cwd: server.cwd, ...extras }
    : { type: 'remote', url: server.url, headers: server.headers, ...extras };
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined));
}

// Antigravity keeps its servers in mcp_config.json's `mcpServers` (measured on its CLI 1.5.14): `{ command, args, env, cwd }`, or
// a remote one at `serverUrl` (what its `mcp add` writes) or `url`, with `headers`, read as Streamable HTTP whatever a `type`
// says (it has no SSE). Every other field, its switch `disabled` too, is its own.

function fromAntigravity(name: string, file: string, raw: Record<string, unknown>): McpEntry {
  const serverUrl = strictString(raw.serverUrl, 'serverUrl');
  const rawUrl = strictString(raw.url, 'url');
  const url = serverUrl.value ?? rawUrl.value;
  const headers = strictMap(raw.headers, 'headers');
  const command = strictString(raw.command, 'command');
  const args = strictList(raw.args, 'args');
  const env = strictMap(raw.env, 'env');
  const cwd = strictString(raw.cwd, 'cwd');
  const rawProblem = serverUrl.problem ?? rawUrl.problem ?? (url !== undefined ? headers.problem : (command.problem ?? args.problem ?? env.problem ?? cwd.problem));
  const server: NeutralServer = url !== undefined ? { transport: 'http', url, headers: headers.value }
    : { transport: 'stdio', command: command.value, args: args.value, env: env.value, cwd: cwd.value };
  const extras = Object.fromEntries(Object.entries(raw).filter(([key]) => !['command', 'args', 'env', 'cwd', 'serverUrl', 'url', 'headers'].includes(key)));
  const urlKey = typeof raw.serverUrl !== 'string' && typeof raw.url === 'string' ? { urlKey: 'url' as const } : {};
  return { name, tool: 'antigravity-cli', file, server, extras, ...urlKey, hash: serverHash(server), hostBound: hostBound(name, server), ...(rawProblem ? { rawProblem } : {}) };
}

/** A server as Antigravity's file holds it, with its own fields there kept. */
function antigravityEntry(server: NeutralServer, extras: Record<string, unknown>, urlKey = 'serverUrl'): Record<string, unknown> {
  const entry: Record<string, unknown> = server.transport === 'stdio'
    ? { command: server.command, args: server.args, env: server.env, cwd: server.cwd, ...extras }
    : { [urlKey]: server.url, headers: server.headers, ...extras };
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined));
}

/**
 * A JSON tool's servers as its settings hold them, each with its place there (a path of keys) and its entry as written: OpenCode's
 * as openCodeServers finds them, every other tool's in `mcpServers`. Throws when the text isn't JSON (JSONC in OpenCode) or what
 * holds the servers isn't an object.
 */
function jsonServers(text: string, tool: HarnessId): { name: string; place: string[]; raw: unknown }[] {
  if (tool === 'opencode-cli') return openCodeServers(text);
  // An empty file is Antigravity's no servers (its CLI lists none, measured on 1.5.14); another tool's is unreadable.
  const parsed = JSON.parse(tool === 'antigravity-cli' && !text.trim() ? '{}' : withoutBom(text)) as { mcpServers?: unknown };
  // A servers member that is there but is not an object (null, a list) makes the file unreadable: never read as no servers.
  const servers = parsed && typeof parsed === 'object' && 'mcpServers' in parsed ? parsed.mcpServers : {};
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) throw new Error('mcpServers is not an object');
  return Object.entries(servers).map(([name, raw]) => ({ name, place: ['mcpServers', name], raw }));
}

interface ToolEntries {
  entries: McpEntry[];
  /** Held names, including valid forms Central Knot doesn't edit. Never treated as absent. */
  invalid?: string[];
  /** Held names whose entries aren't objects at all, such as JSON null. */
  malformed?: Set<string>;
}

/** Parses one tool's settings file text into MCP entries and held/invalid names without touching disk. */
function parseToolEntries(text: string, tool: HarnessId, file: string): ToolEntries {
  if (tool === 'codex-cli') {
    // `[[…]]` blocks (Codex's `[[skills.config]]`) are never servers.
    const tables = readTomlTables(text).filter(table => !table.array);
    const entries: McpEntry[] = [];
    // Servers written inline (`[mcp_servers]` then `docs = { … }`) or as dotted keys (`mcp_servers.docs.command = …`): Central Knot
    // only edits `[mcp_servers.<name>]` tables, so these are held, and never get a second definition that Codex would refuse.
    // The file panel finds the same forms (codexPieces): a new form of entry goes in both.
    const inline = new Set<string>();
    for (const table of tables) {
      for (const entry of table.entries) {
        const path = [...table.path, ...entry.keys];
        if (path[0] !== 'mcp_servers' || table.path.length >= 2) continue;
        // `mcp_servers = { docs = { … } }`: every server in it is inline.
        if (path.length === 1) { if (entry.value && typeof entry.value === 'object' && !Array.isArray(entry.value)) for (const name of Object.keys(entry.value)) inline.add(name); continue; }
        inline.add(path[1]);
      }
      // Other dotted keys inside a server's own table (beyond `env.X` and `http_headers.X`, which are read) are a form Central
      // Knot does not edit: the server is held.
      if (table.path.length === 2 && table.path[0] === 'mcp_servers' && table.entries.some(entry => entry.keys.length > 1 && !(entry.keys.length === 2 && ['env', 'http_headers'].includes(entry.keys[0])))) inline.add(table.path[1]);
    }
    for (const table of tables.filter(candidate => candidate.path.length === 2 && candidate.path[0] === 'mcp_servers')) {
      const name = table.path[1];
      const value = (key: string) => table.entries.find(entry => entry.key === key)?.value;
      const subtables = tables.filter(candidate => candidate.path.length >= 3 && candidate.path[0] === 'mcp_servers' && candidate.path[1] === name);
      const envTable = subtables.find(candidate => candidate.path.length === 3 && candidate.path[2] === 'env');
      const headersTable = subtables.find(candidate => candidate.path.length === 3 && candidate.path[2] === 'http_headers');
      // A map written as a table, inline, or as dotted keys in the server's own table (`env.REGION = "west"`) reads the same.
      const dotted = (key: string): { value?: Record<string, string>; problem?: string } => {
        const entries = table.entries.filter(entry => entry.keys.length === 2 && entry.keys[0] === key);
        if (!entries.length) return {};
        if (entries.some(entry => !isScalar(entry.value))) return { problem: `Its ${key} ${key.endsWith('s') ? 'contain' : 'contains'} an unsupported non-text value.` };
        return { value: Object.fromEntries(entries.map(entry => [entry.keys[1], String(entry.value)])) };
      };
      const tableMap = (sub: typeof envTable, field: string): { value?: Record<string, string>; problem?: string } => {
        if (!sub) return {};
        if (sub.entries.some(entry => !isScalar(entry.value))) return { problem: `Its ${field} ${field.endsWith('s') ? 'contain' : 'contains'} an unsupported non-text value.` };
        return { value: nonEmpty(Object.fromEntries(sub.entries.map(entry => [entry.key, String(entry.value)]))) };
      };
      const envRes = envTable ? tableMap(envTable, 'env') : value('env') !== undefined ? strictMap(value('env'), 'env') : dotted('env');
      const headersRes = headersTable ? tableMap(headersTable, 'http_headers') : value('http_headers') !== undefined ? strictMap(value('http_headers'), 'http_headers') : dotted('http_headers');
      const urlRes = strictString(value('url'), 'url');
      const cmdRes = strictString(value('command'), 'command');
      const argsRes = strictList(value('args'), 'args');
      const cwdRes = strictString(value('cwd'), 'cwd');
      const rawProblem = urlRes.problem ?? cmdRes.problem ?? argsRes.problem ?? envRes.problem ?? cwdRes.problem ?? headersRes.problem;
      const server: NeutralServer = {
        transport: urlRes.value ? 'http' : 'stdio', command: cmdRes.value, args: argsRes.value,
        env: nonEmpty(envRes.value), cwd: cwdRes.value, url: urlRes.value, headers: nonEmpty(headersRes.value),
      };
      const extras: Record<string, unknown> = {};
      // Its own lines in their order: each entry beyond the shared part, and each comment line among them (one after its last
      // entry sits above the next header, so it belongs to what follows). A comment at the end of a shared value's line is lost.
      let at = table.start, comments = 0;
      const last = table.entries.at(-1)?.end ?? table.start;
      for (const line of text.slice(table.start, last).split(/(?<=\n)/)) {
        const start = at, entry = table.entries.find(candidate => candidate.start === start);
        at += line.length;
        if (entry && !['command', 'args', 'env', 'cwd', 'url', 'http_headers'].includes(entry.keys[0])) extras[entry.key] = entry.raw;
        else if (/^\s*#/.test(line) && !table.entries.some(candidate => start > candidate.start && start < candidate.end)) extras[`#${++comments}`] = line;
      }
      // Codex's own subtables (env_http_headers, tool settings…) are this tool's: kept whole, as written, under their header.
      for (const sub of subtables.filter(candidate => candidate !== envTable && candidate !== headersTable)) extras[`[${sub.path.slice(2).join('.')}]`] = text.slice(sub.start, sub.end);
      if (!inline.has(name)) entries.push({ name, tool, file, server, extras, hash: serverHash(server), hostBound: hostBound(name, server), ...(rawProblem ? { rawProblem } : {}) });
    }
    return { entries, invalid: [...inline] };
  }
  const servers = jsonServers(text, tool), entries: McpEntry[] = [];
  const invalid = new Set<string>(), malformed = new Set<string>();
  for (const server of servers) {
    const { name, place } = server, raw = record(server.raw);
    if (!raw) malformed.add(name);
    // A name in both places is held: which one OpenCode uses was not measured.
    if (!raw || (tool === 'opencode-cli' && servers.some(other => other !== server && other.name === name))) {
      invalid.add(name);
      continue;
    }
    entries.push(tool === 'opencode-cli' ? fromOpenCode(name, file, raw, place)
      : tool === 'antigravity-cli' ? fromAntigravity(name, file, raw) : fromJson(name, tool, file, raw));
  }
  return { entries, invalid: [...invalid], ...(malformed.size ? { malformed } : {}) };
}

/**
 * Reads one tool's servers. A file that cannot be read gives a problem, never a guess. `text` is the file as read, so a write can
 * check nothing changed since.
 */
export async function readTool(context: Pick<ShareContext, 'home' | 'overrides'>, tool: HarnessId): Promise<ToolEntries & { problem?: string; exists: boolean; text?: string }> {
  const file = mcpFile(context, tool);
  let text: string;
  try { text = await readFile(file, 'utf8'); } catch (error) { return { entries: [], exists: false, problem: errorCode(error) === 'ENOENT' ? undefined : `${file} could not be read.` }; }
  try {
    return { ...parseToolEntries(text, tool, file), exists: true, text };
  } catch {
    return { entries: [], exists: true, problem: `${file} could not be read as ${tool === 'codex-cli' ? 'TOML' : 'JSON'}, so its servers are not offered and it is never written.` };
  }
}

/** Why a server's file panel shows no entry from a settings file it read (entryText, codexEntry). */
const notParsed = (format: 'JSON' | 'TOML') => `This settings file can’t be read as ${format}, so its entry isn’t shown.`;
const TWO_ENTRIES = 'Two entries here have its name, so neither is shown.', NOT_THERE = 'Its entry isn’t in this settings file now.';

/**
 * One server's entry as `tool`'s settings file has it now, for the file panel (servers.ts serverEntry), with the file read and the
 * keys holding it (`holder`): the file read once, at most 1 MB (share.ts shownText), parsed whole as the tool reads it (jsonServers;
 * Codex's TOML: codexEntry), the server found by its key, and its member cut from the file's bytes (from its line's start where only
 * its indent is before it). A note where the file doesn't parse, two entries have its name or none does; nothing where it can't be read,
 * or where `inFolder` (a left-out tool's: toolchoice.ts joiningFile) and the file is a link out of its folder.
 */
export async function entryText(context: ShareContext, tool: HarnessId, key: string, inFolder = false): Promise<FileRead | undefined> {
  const file = mcpFile(context, tool), out = inFolder && !await inside(dirname(file), file), info = out ? undefined : await stat(file).catch(() => undefined);
  const shown = info?.isFile() ? await shownText(file, info.size) : undefined;
  const read = { files: [basename(file)], directory: dirname(file) };
  if (!shown || 'note' in shown) return shown && { ...read, note: shown.note };
  if (tool === 'codex-cli') return { ...read, ...codexEntry(shown.text, key) };
  let places: string[][];
  try { places = jsonServers(shown.text, tool).filter(server => itemKey(server.name) === key).map(server => server.place); }
  catch { return { ...read, note: notParsed('JSON') }; }
  if (places.length > 1) return { ...read, note: TWO_ENTRIES };
  const member = places[0] && memberAt(shown.text, places[0]);
  if (!member) return { ...read, note: NOT_THERE };
  const { start, end } = member.whole, line = shown.text.lastIndexOf('\n', start - 1) + 1;
  const from = /^[ \t]*$/.test(shown.text.slice(line, start)) ? line : start;
  return { ...read, text: shown.text.slice(from, end), holder: places[0].slice(0, -1).join('.') };
}

/**
 * Codex's config.toml in pieces, in the file's order, each with the server it defines, where it defines one: a server's own table
 * or subtable (`[mcp_servers.docs]`, `[mcp_servers.docs.env]`: its own lines, textedit.ts ownEnd), an entry naming one in the root
 * or in `[mcp_servers]` (`docs = { … }`, `docs.command = …`, `mcp_servers.docs.url = …`), or one member of a root
 * `mcp_servers = { … }` (textedit.ts inlineMembers). A `[[mcp_servers.<name>.…]]` block counts too, as it is under the server's
 * name, though readTool and textedit.ts setTomlTable leave such blocks out. readTool's scan looks for the same inline and dotted
 * entries: a new form of entry goes in both. Every other header and entry is a piece of none: two pieces of a server with another
 * piece between them are apart in the file. Throws when the text isn't TOML.
 */
function codexPieces(text: string): { name?: string; start: number; end: number }[] {
  const pieces: { name?: string; start: number; end: number }[] = [];
  for (const table of readTomlTables(text)) {
    const [holder, name] = table.path;
    if (holder === 'mcp_servers' && name !== undefined) { pieces.push({ name, start: table.start, end: ownEnd(text, table) }); continue; }
    if (table.path.length) pieces.push({ start: table.start, end: table.start });
    for (const entry of table.entries) {
      const path = [...table.path, ...entry.keys];
      const inline = path.length === 1 && path[0] === 'mcp_servers' && !!entry.value && typeof entry.value === 'object' && !Array.isArray(entry.value);
      if (inline) pieces.push(...inlineMembers(text, entry.valueStart).members.map(member => ({ name: member.keys[0], start: member.start, end: member.end })));
      else pieces.push({ ...(path[0] === 'mcp_servers' && path.length > 1 ? { name: path[1] } : {}), start: entry.start, end: entry.end });
    }
  }
  return pieces;
}

/**
 * A server's entry in Codex's config.toml (`text`), for entryText: its pieces (codexPieces) as written, those next to each other
 * cut as one block of the file's bytes, comments inside it kept, its trailing white space dropped, in the file's order (the panel
 * shows each block apart). A note where the file isn't TOML, two servers have its name (a case apart) or none does.
 */
function codexEntry(text: string, key: string): { blocks: string[]; holder: string } | { note: string } {
  let pieces: ReturnType<typeof codexPieces>;
  try { pieces = codexPieces(text); } catch { return { note: notParsed('TOML') }; }
  const names = new Set(pieces.flatMap(piece => (piece.name !== undefined && itemKey(piece.name) === key ? [piece.name] : [])));
  if (names.size !== 1) return { note: names.size ? TWO_ENTRIES : NOT_THERE };
  const [name] = names, runs: { start: number; end: number }[] = [];
  pieces.forEach((piece, index) => {
    if (piece.name !== name) return;
    if (pieces[index - 1]?.name === name) runs.at(-1)!.end = piece.end;
    else runs.push({ start: piece.start, end: piece.end });
  });
  return { blocks: runs.map(run => text.slice(run.start, run.end).trimEnd()), holder: 'mcp_servers' };
}

/**
 * Whether an entry can run only from the folder it sits in (`folder`: a source's, at its link), which isn't copied: it names a
 * plugin's own settings, which only Claude Code fills in for a plugin (`settings`: ${CLAUDE_PLUGIN_ROOT}, ${CLAUDE_PLUGIN_DATA},
 * ${user_config.…}), names another host/plugin runtime placeholder (`host-template`: ${PLUGIN_ROOT}, ${PLUGIN_DATA},
 * ${CODEX_PLUGIN_ROOT}, ${CODEX_PLUGIN_DATA}, ${COPILOT_PLUGIN_ROOT}, ${COPILOT_PLUGIN_DATA}, ${CLAUDE_PLUGIN_OPTION_*},
 * and unbraced forms not supplied in its own env), or runs files from it (`files`: a path starting ./ or ../ in command/args,
 * a relative `cwd`, or a relative name that is there; a program on PATH, a package name or a URL is not). Its caller words it
 * (atlink.ts serversAt).
 * Known miss: a `cwd` of `~/…` counts as relative.
 */
export async function runsFrom(raw: Record<string, unknown>, folder: string): Promise<'settings' | 'host-template' | 'files' | undefined> {
  const serialized = JSON.stringify(raw);
  if (PLUGIN_ONLY.test(serialized)) return 'settings';
  if (hasUnresolvedHostTemplate(serialized, record(raw.env))) return 'host-template';
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  const inFolder = async (value: string) => !isAbsolute(value) && (/^\.\.?([\\/]|$)/.test(value) || await exists(join(folder, value)));
  const command = text(raw.command), cwd = text(raw.cwd);
  // An option's value counts too (`--config=./server.json`); a bare flag doesn't.
  const args = (Array.isArray(raw.args) ? raw.args.map(text) : []).map(arg => (arg?.startsWith('-') ? arg.split('=').slice(1).join('=') || undefined : arg))
    .filter((arg): arg is string => !!arg && !/^[a-z][\w+.-]*:/i.test(arg));
  const relativeCommand = !!command && !isAbsolute(command) && (/[\\/]/.test(command) || await inFolder(command));
  const fileArg = (await Promise.all(args.map(inFolder))).some(Boolean);
  return (cwd !== undefined && !isAbsolute(cwd)) || relativeCommand || fileArg ? 'files' : undefined;
}

/** Why a tool cannot hold this server, if it cannot (CD §5, Unsupported, plus host-bound and incomplete launch guards). */
export function cannotHold(tool: HarnessId, server: NeutralServer): string | undefined {
  if ((tool === 'codex-cli' || tool === 'pi-cli' || tool === 'opencode-cli' || tool === 'antigravity-cli') && server.transport === 'sse') return `${harnesses[tool].name} has no SSE transport.`;
  return hostBound('', server) ?? launchProblem(server);
}

/**
 * The entry text for a destination: the neutral fields, plus that tool's own fields for this server as they were. `place`:
 * where OpenCode had it, for an entry it has no longer.
 */
export function writeEntry(text: string, tool: HarnessId, name: string, server: NeutralServer | undefined, extras: Record<string, unknown> = {}, place?: string[], urlKey?: 'url'): string {
  if (tool === 'codex-cli') {
    // A table taken from the file's end takes the blank line put before it, so Off then On leaves the file as it was.
    if (!server) return setTomlTable(text, ['mcp_servers'], name, undefined, { endGap: true });
    const lines = [tomlHeader(['mcp_servers', name])];
    const put = (key: string, value: TomlValue | undefined) => { if (value !== undefined) lines.push(`${key} = ${tomlValue(value)}`); };
    put('command', server.command); put('args', server.args); put('cwd', server.cwd); put('url', server.url); put('http_headers', server.headers);
    for (const [key, raw] of Object.entries(extras)) if (typeof raw === 'string' && !key.startsWith('[')) lines.push(raw.replace(/\r?\n$/, ''));
    let body = `${lines.join('\n')}\n`;
    if (server.env) body += `\n${tomlHeader(['mcp_servers', name, 'env'])}\n${Object.entries(server.env).map(([key, value]) => `${/^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key)} = ${tomlValue(value)}`).join('\n')}\n`;
    for (const [key, raw] of Object.entries(extras)) if (typeof raw === 'string' && key.startsWith('[')) body += `\n${raw.replace(/\s*$/, '')}\n`;
    return setTomlTable(text, ['mcp_servers'], name, body);
  }
  if (tool === 'opencode-cli') {
    // An entry stays where it is, and one put back goes where it was; a new one goes under `mcp` itself, the place both lines
    // read and switch the same way.
    return setJsonMember(text, openCodeServer(text, name)?.place ?? place ?? ['mcp', name], server && openCodeEntry(server, extras));
  }
  if (!server) return setJsonMember(text, ['mcpServers', name], undefined);
  return setJsonMember(text, ['mcpServers', name], tool === 'antigravity-cli' ? antigravityEntry(server, extras, urlKey) : jsonEntry(tool, server, extras));
}

/** A server as a JSON tool writes it (Claude Code, Copilot CLI, Pi), with that tool's own fields kept. */
export function jsonEntry(tool: HarnessId, server: NeutralServer, extras: Record<string, unknown> = {}): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    type: tool === 'copilot-cli' && server.transport === 'stdio' ? 'local' : server.transport,
    command: server.command, args: server.args, env: server.env, cwd: server.cwd, url: server.url, headers: server.headers, ...extras,
  };
  // Copilot offers every tool of a server only when told to (CD §5): a new entry gets its documented default.
  if (tool === 'copilot-cli' && entry.tools === undefined) entry.tools = ['*'];
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined));
}

/**
 * Rereads the file, checks the entry is still what was decided on, then edits only that entry (FIL-02). The write itself refuses
 * if the file changed after this read, so a setting saved meanwhile (even an unrelated one) is never lost. Claude Code's file is
 * reread, checked and replaced in place holding Claude Code's lock (takeClaudeLock), so its saves wait for this one and its reads
 * never find the file gone; its writes made without the lock are the one gap, both ways (the header). Answers why nothing was written, if it wasn't: `changed`, the entry or the file changed since it was read;
 * `locked`, Claude Code's lock stayed held (Claude Code saving, or a lock one that stopped left). The next pass tries again.
 */
export async function editEntry(context: ShareContext, tool: HarnessId, name: string, expected: string | undefined, server: NeutralServer | undefined, extras?: Record<string, unknown>, place?: string[], urlKey?: 'url', onWritten?: (entry: McpEntry) => void): Promise<{ stopped: string; changed?: true; locked?: true } | undefined> {
  const file = mcpFile(context, tool), lock = tool === 'claude-cli' ? `${file}.lock` : undefined;
  // Any failure but a change (permissions, a full disk) stops this one write, never the rest of the pass.
  const failed = (error: unknown) => ({ stopped: `Could not write ${harnesses[tool].name}'s settings file. ${plainError(error)}` });
  try { if (lock && !await takeClaudeLock(lock)) return { stopped: 'Claude Code’s settings file is locked just now, so it was left as it is. Central Knot tries again when sync runs.', locked: true }; }
  catch (error) { return failed(error); }
  try {
    const now = await readTool(context, tool);
    if (now.problem) return { stopped: now.problem };
    const current = now.entries.find(entry => entry.name === name);
    // A removal must match the own part already kept by the pass. Malformed fields can disappear from the shared hash.
    const unsafeRemoval = !server && (!current || current.rawProblem || ownPartOf(current) !== ownPartOf({ name, place, urlKey, extras: extras ?? {} }));
    if (current?.hash !== expected || unsafeRemoval) return { stopped: `${harnesses[tool].name}'s entry for ${name} changed just now. Nothing was written; it is read again next time.`, changed: true };
    const written = writeEntry(now.text ?? '', tool, name, server, extras ?? current?.extras ?? {}, place, urlKey ?? current?.urlKey);
    await writeFileChecked(file, written, now.exists ? now.text : undefined, !!lock);
    if (server && onWritten) {
      // Parse the exact serialized text Central Knot itself wrote (never re-reading disk after write).
      const emitted = parseToolEntries(written, tool, file).entries.find(entry => entry.name === name);
      if (emitted) onWritten(emitted);
    }
    return undefined;
  } catch (error) {
    if (errorCode(error) === 'CK_CHANGED' || errorCode(error) === 'CK_OCCUPIED') return { stopped: `${harnesses[tool].name}'s settings file changed just now. Nothing was written; it is read again next time.`, changed: true };
    return failed(error);
  } finally { if (lock) await rmdir(lock).catch(() => undefined); }
}

/**
 * Takes Claude Code's lock on its settings file, the folder `lock` beside the file under its own name (a link's, not its
 * target's), made as Claude Code makes it. A held one is waited for, a few milliseconds at a time, up to 2 s: false if it stays
 * held. One older than 10 s is abandoned and taken, as Claude Code takes it. editEntry removes it after the write.
 */
async function takeClaudeLock(lock: string): Promise<boolean> {
  for (const until = Date.now() + 2000; ;) {
    try { await mkdir(lock); return true; }
    catch (error) {
      // A folder not there yet is made, as the write would make it (share.ts writeFileChecked).
      if (errorCode(error) === 'ENOENT') { await mkdir(dirname(lock), { recursive: true }); continue; }
      if (errorCode(error) !== 'EEXIST') throw error;
    }
    const age = await stat(lock).then(held => Date.now() - held.mtimeMs, () => 0);
    if (age > 10_000 && await rmdir(lock).then(() => true, () => false)) continue;
    if (Date.now() >= until) return false;
    await new Promise(done => setTimeout(done, 5));
  }
}

/** Crash recovery for a tool's settings file: its own folder, and the folder a linked file points into. */
export async function recoverSettings(context: ShareContext, tool: HarnessId) {
  const file = mcpFile(context, tool);
  await recoverParked(dirname(file));
  try { if ((await lstat(file)).isSymbolicLink()) await recoverParked(dirname(await realpath(file))); } catch { /* not there */ }
  // A link whose target was moved aside by a crash points at nothing: what it points at is still the right name to recover.
  try { const target = await readlink(file); await recoverParked(dirname(isAbsolute(target) ? target : join(dirname(file), target))); } catch { /* not a link */ }
}
