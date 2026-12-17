// Copilot CLI headless JSON-RPC 2.0 client, effective disabled-set isolation, and main-side Check & OAuth Sign in.
// Wired into mcpsigninrun.ts, main.ts and mcpsigninpage.ts for this computer's home on macOS and Linux (mcpsignin.ts canCheckSignin,
// offersSignin). Contract: the session form each protocol takes (SESSION_FORMS; any other protocol falls back before session.create),
// and every session id session.create gives deleted, counted deleted only on a reply that says so (withCopilotSession).
import { lstat, mkdtemp, readdir, readFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inside, pathIn, readCapped } from './catalogdetail.ts';
import { configRoot, envOverride, harnesses } from './harnesses.ts';
import { clearRunFolder, start, STOP_GRACE_MS, stopGroup, stopTree } from './launch.ts';
import { fromJson, isRemoteEntry, readTool } from './mcp.ts';
import { CHECK_LIMIT_MS, COPILOT_MIN_VERSION, isSupportedCopilotVersion, SIGNIN_LIMIT_MS } from './mcpsignin.ts';
import { copilotDisabledServers, readMcpSwitches } from './mcpswitch.ts';
import { installedCopies, recordReadable } from './plugins.ts';
import { errorCode } from './share.ts';
import { jsonObject, PRODUCT, record, text, withoutBom } from './values.ts';

export { COPILOT_MIN_VERSION, isSupportedCopilotVersion };
/**
 * The protocols accepted, each with session.create's options in the form it takes (measured 2026-12-02 and 2026-12-17):
 * 1.0.105 and 1.0.109 (protocol 3) take the flat form (`disabledMcpServers`, `mcpServers`) and ignore `mcp`; 1.0.113
 * (protocol 4) takes only the nested one (`mcp.disabledServers`, `mcp.servers`), refusing the flat fields; 1.0.116 and
 * 1.0.119 take both. A protocol not here has no form, and the column falls back before session.create.
 */
const SESSION_FORMS: Partial<Record<number, (workingDirectory: string, disabled: string[], servers?: Record<string, Record<string, unknown>>) => Record<string, unknown>>> = {
  3: (workingDirectory, disabled, servers) => ({
    workingDirectory, disabledMcpServers: disabled, requestPermission: false, envValueMode: 'direct',
    ...(servers && Object.keys(servers).length ? { mcpServers: servers } : {}),
  }),
  4: (workingDirectory, disabled, servers) => ({
    workingDirectory,
    mcp: { disabledServers: disabled, envValueMode: 'direct', ...(servers && Object.keys(servers).length ? { servers } : {}) },
    permissions: { request: false },
  }),
};

/** Ids of sessions this run of the app made whose delete wasn't confirmed, by Copilot CLI's folder: deleted once more at the next session there. */
const UNDELETED = new Map<string, Set<string>>();

/** The fallback for a reply Copilot CLI gave that can't be used (no id, no servers, an error); `runtime-error` is for its exit. */
const UNUSABLE = { fallback: true as const, reason: 'unusable-reply' };

const COPILOT_ARGS = ['--headless', '--no-auto-update', '--stdio', '--no-auto-login', '--log-level', 'error'];
const BUILTIN_SERVER = 'github-mcp-server';
const STDERR_MAX = 8192, HEADER_MAX = 64 * 1024, FRAME_MAX = 16 * 1024 * 1024;
const DEFAULT_SETTLE_MS = 3000, DEFAULT_DELETE_MS = 2000, EARLY_EVENTS_MAX = 1024;
const PLUGIN_MANIFEST_FILES = ['plugin.json', '.plugin/plugin.json', '.claude-plugin/plugin.json', '.github/plugin/plugin.json'];
const EXTRA_MANIFEST_FILES = ['plugin.json', '.plugin/plugin.json', '.github/plugin/plugin.json'];
const PLUGIN_MCP_FILES = ['.mcp.json', 'mcp.json', '.github/mcp.json'];
const EXTRA_MCP_FILES = ['mcp.json', '.github/mcp.json'];

export type CopilotServerState = { is: 'connected' | 'needs-sign-in' | 'expired' | 'unread' } | { is: 'unreachable'; note: string };
export type CopilotCheckResult = (
  | { servers: Record<string, CopilotServerState> }
  | { fallback: true; reason: string }
  | { failed: 'missing' | 'timeout' | 'stopped' }
) & { deleteUnconfirmed?: true };
export type CopilotSigninResult = (
  | { signedIn: true }
  | { unfinished: string }
  | { fallback: true; reason: string }
  | { failed: 'missing' | 'timeout' | 'stopped' | 'ineligible' }
) & { deleteUnconfirmed?: true };

export interface RpcClient {
  call<T = Record<string, unknown>>(method: string, params?: unknown, timeoutMs?: number, signal?: AbortSignal): Promise<T>;
  onEvent(fn: (ev: Record<string, unknown>) => void): () => void;
  onClose(fn: (err: Error) => void): () => void;
  close(err?: Error): void;
}
export interface CopilotSession {
  sessionId: string;
  rpc: RpcClient;
  onStatus(fn: (name: string, status: string, note?: string) => void, replay?: boolean): () => void;
}
export interface CopilotSessionOptions {
  binary: string; home: string; override?: string; disabledMcpServers: string[]; mcpServers?: Record<string, Record<string, unknown>>; env: NodeJS.ProcessEnv;
  signal?: AbortSignal; limitMs?: number; deleteTimeoutMs?: number; stopGraceMs?: number; redactLogs?: boolean; log?: (line: string) => void;
}
export interface CopilotCheckOptions extends Omit<CopilotSessionOptions, 'binary' | 'disabledMcpServers'> {
  version?: string; names?: string[]; binary?: string; settleMs?: number;
}
export interface CopilotSigninOptions extends Omit<CopilotSessionOptions, 'binary' | 'disabledMcpServers'> {
  version?: string; serverName: string; binary?: string; openUrl: (url: string) => Promise<void>;
}

const errNote = (r?: Record<string, unknown>): string | undefined =>
  text(r?.error) || text(r?.message) || text(r?.reason) || undefined;

const mapStatus = (status?: string, note?: string): CopilotServerState | undefined =>
  status === 'connected' || status === 'authenticated'
    ? { is: 'connected' }
    : status === 'failed'
      ? { is: 'unreachable', note: note || 'failed' }
      : undefined;

const statusRank = (status?: string): number =>
  status === 'connected' || status === 'failed' ? 3 : status === 'needs-auth' ? 2 : status === 'pending' ? 1 : 0;

/** Content-Length framed JSON-RPC 2.0 client: split/coalesced frames, -32601 on server requests, EOF/abort rejects pending calls. */
export function createRpcClient(input: NodeJS.ReadableStream, output: NodeJS.WritableStream): RpcClient {
  let buf: Buffer = Buffer.alloc(0), nextId = 0, closed = false, closeErr: Error | undefined;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const listeners = new Set<(ev: Record<string, unknown>) => void>();
  const closeListeners = new Set<(err: Error) => void>();

  const close = (err = new Error('JSON-RPC stream closed')) => {
    if (closed) return;
    closed = true;
    closeErr = err;
    for (const p of [...pending.values()]) p.reject(err);
    pending.clear();
    listeners.clear();
    for (const fn of [...closeListeners]) fn(err);
    closeListeners.clear();
  };

  const send = (msg: unknown) => {
    if (closed) return;
    const body = JSON.stringify(msg);
    try { output.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`); }
    catch (e) { close(e instanceof Error ? e : new Error(String(e))); }
  };

  const dispatch = (msg: Record<string, unknown>) => {
    if (typeof msg.id === 'number' && typeof msg.method !== 'string') {
      const p = pending.get(msg.id);
      if (!p) return;
      const err = record(msg.error);
      if (err) p.reject(Object.assign(new Error(`${err.code ?? 'RPC'} ${text(err.message) || 'error'}`), { name: 'RpcError' }));
      else p.resolve(msg.result);
      return;
    }
    if (msg.id != null && typeof msg.method === 'string') {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
      return;
    }
    if (msg.method !== 'session.event') return;
    const params = record(msg.params), inner = record(params?.event) ?? params;
    if (!inner) return;
    const sid = text(inner.sessionId) || text(params?.sessionId) || text(record(inner.data)?.sessionId);
    const ev = sid && !inner.sessionId ? { ...inner, sessionId: sid } : inner;
    for (const fn of [...listeners]) fn(ev);
  };

  input.on('data', (chunk: Buffer | string) => {
    if (closed) return;
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    buf = buf.length ? Buffer.concat([buf, part]) : part;
    for (let sep; (sep = buf.indexOf('\r\n\r\n')) >= 0; ) {
      if (sep > HEADER_MAX) return close(new Error('JSON-RPC header too large'));
      const header = buf.subarray(0, sep).toString('ascii');
      const len = Number(/(?:^|\r\n)content-length\s*:\s*(\d+)\s*(?:\r\n|$)/i.exec(header)?.[1]);
      if (!Number.isSafeInteger(len) || len > FRAME_MAX) return close(new Error('Invalid Content-Length frame'));
      if (buf.length < sep + 4 + len) return;
      const body = buf.subarray(sep + 4, sep + 4 + len).toString('utf8');
      buf = buf.subarray(sep + 4 + len);
      const msg = jsonObject(body);
      if (!msg) return close(new Error('Invalid JSON-RPC frame'));
      dispatch(msg);
    }
    if (buf.length > HEADER_MAX) close(new Error('JSON-RPC header too large'));
  });

  for (const ev of ['end', 'close', 'error'] as const) {
    input.on(ev, (e?: Error) => close(e instanceof Error ? e : new Error('JSON-RPC stream closed')));
  }
  output.on('error', (e?: Error) => close(e instanceof Error ? e : new Error('JSON-RPC output error')));

  const call: RpcClient['call'] = (method, params, timeoutMs, signal) => new Promise((resolve, reject) => {
    if (closed || signal?.aborted) return reject(new Error(signal?.aborted ? 'aborted' : 'JSON-RPC stream closed'));
    if (timeoutMs !== undefined && timeoutMs <= 0) return reject(new Error(`RPC ${method} timed out`));
    const id = ++nextId;
    const done = (fn: () => void) => { pending.delete(id); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(); };
    const onAbort = () => done(() => reject(new Error('aborted')));
    const timer = timeoutMs !== undefined
      ? setTimeout(() => done(() => reject(new Error(`RPC ${method} timed out`))), timeoutMs)
      : undefined;
    signal?.addEventListener('abort', onAbort, { once: true });
    pending.set(id, { resolve: v => done(() => resolve(v as never)), reject: e => done(() => reject(e)) });
    send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
  });

  const onClose: RpcClient['onClose'] = fn => {
    if (closed) { fn(closeErr ?? new Error('JSON-RPC stream closed')); return () => {}; }
    closeListeners.add(fn);
    return () => { closeListeners.delete(fn); };
  };
  return { call, onEvent: fn => (listeners.add(fn), () => { listeners.delete(fn); }), onClose, close };
}

/** True when an inline `mcpServers` JSON object is malformed or declares at least one server. */
function inlineHasOrInvalidMcp(value: Record<string, unknown>): boolean {
  if ('mcpServers' in value) {
    const inner = record(value.mcpServers);
    return !inner || Object.keys(inner).length > 0;
  }
  return Object.keys(value).length > 0;
}

/** Inspects a manifest or marketplace entry's `mcpServers` field; returns true if MCP exists or is malformed, else records referenced files. */
function inspectMcpField(value: unknown, extraFiles: string[]): boolean {
  if (value === undefined) return false;
  for (const item of Array.isArray(value) ? value : [value]) {
    if (typeof item === 'string') {
      if (!item.trim()) return true;
      extraFiles.push(item);
    } else {
      const obj = record(item);
      if (!obj || inlineHasOrInvalidMcp(obj)) return true;
    }
  }
  return false;
}

/** Reads a JSON file inside `root`: `'missing'` when absent, `'bad'` when outside/unreadable/truncated/invalid JSON, else the object. */
async function readPluginJson(root: string, file: string): Promise<'missing' | 'bad' | Record<string, unknown>> {
  try { await lstat(file); } catch (err) {
    const code = errorCode(err);
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'bad';
  }
  if (!(await inside(root, file))) return 'bad';
  const read = await readCapped(file);
  if (!read?.whole) return 'bad';
  return jsonObject(withoutBom(read.bytes.toString('utf8'))) ?? 'bad';
}

/** True when an installed Copilot plugin folder declares MCP servers in any native or Claude layout, or has unreadable/malformed files. */
async function pluginHasOrUnknownMcp(folder: string, entry?: Record<string, unknown>): Promise<boolean> {
  try { await readdir(folder); } catch { return true; }
  const extraFiles: string[] = [];
  if (entry && inspectMcpField(entry.mcpServers, extraFiles)) return true;
  for (const rel of PLUGIN_MANIFEST_FILES) {
    const manifest = await readPluginJson(folder, join(folder, rel));
    if (manifest !== 'missing' && (manifest === 'bad' || inspectMcpField(manifest.mcpServers, extraFiles))) return true;
  }
  for (const rel of PLUGIN_MCP_FILES) {
    const mcp = await readPluginJson(folder, join(folder, rel));
    if (mcp !== 'missing' && (mcp === 'bad' || inlineHasOrInvalidMcp(mcp))) return true;
  }
  for (const rel of extraFiles) {
    const mcp = await readPluginJson(folder, resolve(folder, rel));
    if (mcp === 'missing' || mcp === 'bad' || inlineHasOrInvalidMcp(mcp)) return true;
  }
  return false;
}

/** Returns `file`'s resolved realpath when it lies inside `root`'s realpath, else undefined. */
async function realpathInside(root: string, file: string): Promise<string | undefined> {
  try {
    const [base, target] = await Promise.all([realpath(root), realpath(file)]);
    return pathIn(base, target) ? target : undefined;
  } catch { return undefined; }
}

/** True when an extra manifest or shadowed `mcpServers` field declares inline/malformed MCP or references a file not already accounted for. */
async function unaccountedMcpField(folder: string, value: unknown, accountedRealPaths: Set<string>): Promise<boolean> {
  if (value === undefined) return false;
  for (const item of Array.isArray(value) ? value : [value]) {
    if (typeof item === 'string') {
      if (!item.trim()) return true;
      const file = resolve(folder, item);
      const real = await realpathInside(folder, file);
      if (real && accountedRealPaths.has(real)) continue;
      const parsed = await readPluginJson(folder, file);
      if (parsed === 'missing' || parsed === 'bad' || inlineHasOrInvalidMcp(parsed)) return true;
    } else {
      const obj = record(item);
      if (!obj || inlineHasOrInvalidMcp(obj)) return true;
    }
  }
  return false;
}

/**
 * True when an installed Copilot plugin folder has unreadable/missing MCP files, shadowed `.claude-plugin/plugin.json`
 * declarations, or MCP definitions in layouts `installedCopies` does not read. Duplicated references to files already
 * read by `installedCopies` (e.g. `./.mcp.json`) are matched by resolved realpath and treated as accounted.
 */
async function hasUnaccountedPluginMcp(folder: string, entry?: Record<string, unknown>): Promise<boolean> {
  try { await readdir(folder); } catch { return true; }
  const accountedRealPaths = new Set<string>();
  const own = await readPluginJson(folder, join(folder, '.claude-plugin/plugin.json'));
  if (own === 'bad') return true;
  const dotMcp = await readPluginJson(folder, join(folder, '.mcp.json'));
  if (dotMcp === 'bad') return true;
  if (dotMcp !== 'missing') {
    if ('mcpServers' in dotMcp && !record(dotMcp.mcpServers)) return true;
    const real = await realpathInside(folder, join(folder, '.mcp.json'));
    if (!real) return true;
    accountedRealPaths.add(real);
  }
  const entryOverrides = !!entry && 'mcpServers' in entry;
  const declaredMcp = entryOverrides ? entry.mcpServers : (own !== 'missing' ? own.mcpServers : undefined);
  if (declaredMcp !== undefined) {
    for (const item of Array.isArray(declaredMcp) ? declaredMcp : [declaredMcp]) {
      if (typeof item === 'string') {
        if (!item.trim()) return true;
        const file = resolve(folder, item);
        const parsed = await readPluginJson(folder, file);
        if (parsed === 'missing' || parsed === 'bad') return true;
        if ('mcpServers' in parsed && !record(parsed.mcpServers)) return true;
        const real = await realpathInside(folder, file);
        if (!real) return true;
        accountedRealPaths.add(real);
      } else {
        const obj = record(item);
        if (!obj || ('mcpServers' in obj && !record(obj.mcpServers))) return true;
      }
    }
  }
  if (entryOverrides && own !== 'missing' && own.mcpServers !== undefined) {
    if (await unaccountedMcpField(folder, own.mcpServers, accountedRealPaths)) return true;
  }
  for (const rel of EXTRA_MANIFEST_FILES) {
    const manifest = await readPluginJson(folder, join(folder, rel));
    if (manifest === 'bad') return true;
    if (manifest !== 'missing' && await unaccountedMcpField(folder, manifest.mcpServers, accountedRealPaths)) return true;
  }
  for (const rel of EXTRA_MCP_FILES) {
    const file = join(folder, rel);
    const mcp = await readPluginJson(folder, file);
    if (mcp === 'missing') continue;
    if (mcp === 'bad') return true;
    const real = await realpathInside(folder, file);
    if (real && accountedRealPaths.has(real)) continue;
    if (inlineHasOrInvalidMcp(mcp)) return true;
  }
  return false;
}

interface PluginMcpScope {
  allNames: Set<string>;
  enabledNames: Set<string>;
  collidingNames: Set<string>;
  eligibleDefs: Map<string, Record<string, unknown>>;
}

/**
 * Reads Copilot's installed plugin MCP scope by reusing `installedCopies`: collects complete raw definitions for enabled,
 * readable remote plugin servers, disables all plugin names when off or non-targeted, treats colliding names and
 * `config.json`/`settings.json` flag disagreements conservatively, and falls back on unreadable or unaccounted layouts.
 */
async function readPluginMcpScope(
  home: string,
  override: string | undefined,
  settingsText: string,
  off: Set<string>,
): Promise<PluginMcpScope | { fallback: true; reason: string }> {
  const overrides = override ? { 'copilot-cli': override } : undefined;
  const root = configRoot(harnesses['copilot-cli'], home, override);
  const pctx = { home, dataDir: '', binaries: {}, overrides, reads: new Map() };
  if (!(await recordReadable(pctx, 'copilot-cli'))) return { fallback: true, reason: 'unreadable-config' };

  const configEntries: { id?: string; cachePath: string }[] = [];
  const configIds = new Set<string>();
  const configFlags = new Map<string, { hasTrue: boolean; hasFalse: boolean }>();
  const configRaw = await readFile(join(root, 'config.json'), 'utf8').catch(e => (errorCode(e) === 'ENOENT' ? null : undefined));
  if (configRaw === undefined) return { fallback: true, reason: 'unreadable-config' };
  if (configRaw !== null) {
    const config = jsonObject(withoutBom(configRaw).replace(/^\s*\/\/.*$/gm, ''));
    if (!config) return { fallback: true, reason: 'unreadable-config' };
    if (config.installedPlugins !== undefined) {
      if (!Array.isArray(config.installedPlugins)) return { fallback: true, reason: 'unreadable-config' };
      for (const item of config.installedPlugins) {
        const entry = record(item), cachePath = text(entry?.cache_path);
        if (!entry || !cachePath) return { fallback: true, reason: 'plugin-mcp' };
        if (entry.enabled !== undefined && typeof entry.enabled !== 'boolean') return { fallback: true, reason: 'plugin-mcp' };
        const name = text(entry.name), marketplace = text(entry.marketplace);
        const id = name && marketplace ? `${name}@${marketplace}` : undefined;
        if (id) {
          configIds.add(id);
          const flags = configFlags.get(id) ?? { hasTrue: false, hasFalse: false };
          if (entry.enabled === false) flags.hasFalse = true; else flags.hasTrue = true;
          configFlags.set(id, flags);
        }
        configEntries.push({ id, cachePath });
      }
    }
  }

  const settings = settingsText.trim() ? jsonObject(withoutBom(settingsText)) : {};
  let enabledPlugins: Record<string, unknown> = {};
  if (settings && settings.enabledPlugins !== undefined) {
    const enabled = record(settings.enabledPlugins);
    if (!enabled) return { fallback: true, reason: 'unreadable-config' };
    enabledPlugins = enabled;
  }

  const installedIds = new Set<string>();
  const accountedConfig = new Set<string>();
  const allNames = new Set<string>(), enabledNames = new Set<string>(), collidingNames = new Set<string>();
  const eligibleDefs = new Map<string, Record<string, unknown>>();

  for (const copy of await installedCopies(pctx, 'copilot-cli')) {
    if (copy.partSwitchesHeld) return { fallback: true, reason: 'unreadable-config' };
    if (copy.state.state === 'not-known') return { fallback: true, reason: 'plugin-mcp' };
    if (copy.state.state !== 'installed') continue;
    if (!copy.contents || copy.contents.unread?.includes('mcp')) return { fallback: true, reason: 'plugin-mcp' };
    if (await hasUnaccountedPluginMcp(copy.state.path, copy.entry)) return { fallback: true, reason: 'plugin-mcp' };

    const id = `${copy.plugin}@${copy.marketplace}`;
    installedIds.add(id);
    if (!copy.state.live) accountedConfig.add(`${id}\0${resolve(copy.state.path)}`);

    const cfg = copy.state.live ? undefined : configFlags.get(id);
    const hasSettingsFlag = Object.hasOwn(enabledPlugins, id);
    const settingsFlag = hasSettingsFlag ? enabledPlugins[id] : undefined;
    if (hasSettingsFlag && typeof settingsFlag !== 'boolean') return { fallback: true, reason: 'plugin-mcp' };
    const flagDisagrees = !!cfg && ((cfg.hasTrue && cfg.hasFalse)
      || (settingsFlag === false && cfg.hasTrue)
      || (settingsFlag === true && cfg.hasFalse));
    const pluginOff = copy.off || settingsFlag === false || flagDisagrees;

    for (const server of copy.contents.mcpServers) {
      allNames.add(server.name);
      if (flagDisagrees) {
        collidingNames.add(server.name);
        eligibleDefs.delete(server.name);
        continue;
      }
      if (pluginOff) continue;
      if (enabledNames.has(server.name)) {
        collidingNames.add(server.name);
        eligibleDefs.delete(server.name);
        continue;
      }
      enabledNames.add(server.name);
      if (collidingNames.has(server.name)) continue;
      const raw = jsonObject(server.entry);
      if (!raw) continue;
      if (server.name && server.name !== BUILTIN_SERVER && !off.has(server.name) && isRemoteEntry(fromJson(server.name, 'copilot-cli', '', raw))) {
        eligibleDefs.set(server.name, raw);
      }
    }
  }

  for (const [id, flag] of Object.entries(enabledPlugins)) {
    if (typeof flag !== 'boolean') return { fallback: true, reason: 'plugin-mcp' };
    if (flag !== false && !configIds.has(id) && !installedIds.has(id)) return { fallback: true, reason: 'plugin-mcp' };
  }

  for (const ce of configEntries) {
    if (ce.id && accountedConfig.has(`${ce.id}\0${resolve(ce.cachePath)}`)) continue;
    if (await pluginHasOrUnknownMcp(ce.cachePath)) return { fallback: true, reason: 'plugin-mcp' };
  }

  return { allNames, enabledNames, collidingNames, eligibleDefs };
}

/**
 * Derives eligible remote targets (direct and enabled readable plugin servers), the complete disabled set, and raw plugin
 * server definitions to pass into `session.create`; falls back on unreadable config or unreadable/unaccounted plugin MCP.
 */
export async function copilotScope(
  home: string,
  override?: string,
  names?: string[],
): Promise<{ targets: string[]; disabled: string[]; servers: Record<string, Record<string, unknown>> } | { fallback: true; reason: string }> {
  const overrides = override ? { 'copilot-cli': override } : undefined;
  const switchFile = (await readMcpSwitches({ home, overrides }, ['copilot-cli'])).get('copilot-cli')!;
  if (switchFile.problem) return { fallback: true, reason: 'unreadable-config' };
  const offList = copilotDisabledServers(switchFile.text);
  if (!offList) return { fallback: true, reason: 'unreadable-config' };
  const off = new Set(offList);

  const pluginScope = await readPluginMcpScope(home, override, switchFile.text, off);
  if ('fallback' in pluginScope) return pluginScope;

  const mcp = await readTool({ home, overrides }, 'copilot-cli');
  if (mcp.problem) return { fallback: true, reason: 'unreadable-config' };

  const colliding = new Set(pluginScope.collidingNames);
  for (const name of [...mcp.entries.map(e => e.name), ...(mcp.invalid ?? [])]) {
    if (pluginScope.enabledNames.has(name)) colliding.add(name);
  }

  const directEligible = mcp.entries
    .filter(e => e.name && e.name !== BUILTIN_SERVER && !off.has(e.name) && !colliding.has(e.name) && isRemoteEntry(e))
    .map(e => e.name);
  const pluginEligible = [...pluginScope.eligibleDefs.keys()].filter(name => !colliding.has(name));
  const eligible = [...new Set([...directEligible, ...pluginEligible])];
  const targets = names ? eligible.filter(n => names.includes(n)) : eligible;
  const targetSet = new Set(targets);

  const servers: Record<string, Record<string, unknown>> = {};
  for (const name of targets) {
    const def = colliding.has(name) ? undefined : pluginScope.eligibleDefs.get(name);
    if (def) Object.defineProperty(servers, name, { value: def, enumerable: true, writable: true, configurable: true });
  }

  const disabled = [...new Set([...mcp.entries.map(e => e.name), ...(mcp.invalid ?? []), ...offList, ...pluginScope.allNames, BUILTIN_SERVER])]
    .filter(n => !targetSet.has(n));
  return { targets, disabled, servers };
}

/**
 * Runs `use` in an owned headless Copilot session, created in the form its protocol takes; deletes every id session.create gives
 * (our ids only), one answered after Stop or the deadline included, within a bounded wait (`lateCreate`), counting it deleted only
 * on a reply that says so, else sending its delete once more at the next session in that home (UNDELETED); stops the group and
 * clears the temp dir.
 */
export async function withCopilotSession<T extends Record<string, unknown>>(
  options: CopilotSessionOptions,
  use: (session: CopilotSession, signal: AbortSignal, leftMs: () => number) => Promise<T>,
): Promise<(T | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' }) & { deleteUnconfirmed?: true }> {
  if (options.signal?.aborted) return { failed: 'stopped' };
  const limitMs = options.limitMs ?? CHECK_LIMIT_MS;
  if (limitMs <= 0) return { failed: 'timeout' };

  const folder = await mkdtemp(join(tmpdir(), 'ck-copilot-mcp-'));
  const deadline = Date.now() + limitMs;
  const leftMs = () => Math.max(0, deadline - Date.now());
  const graceMs = options.stopGraceMs ?? STOP_GRACE_MS, deleteMs = options.deleteTimeoutMs ?? DEFAULT_DELETE_MS;
  const timed = AbortSignal.timeout(limitMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timed]) : timed;

  let leftRunning: boolean | undefined, sessionId: string | undefined, creating: Promise<Record<string, unknown>> | undefined;
  let deleteUnconfirmed: true | undefined;
  const where = resolve(configRoot(harnesses['copilot-cli'], options.home, options.override));
  const failDelete = (why: string, id?: string) => {
    deleteUnconfirmed = true;
    if (id) UNDELETED.set(where, (UNDELETED.get(where) ?? new Set()).add(id));
    options.log?.(`Copilot CLI MCP session deletion could not be confirmed: ${why}`);
  };

  try {
    if (signal.aborted) return { failed: options.signal?.aborted ? 'stopped' : 'timeout' };
    const group = process.platform !== 'win32';
    const env: NodeJS.ProcessEnv = { ...options.env, HOME: options.home, ...(options.override ? { COPILOT_HOME: options.override } : {}) };
    let child: ReturnType<typeof start>;
    try { child = start(options.binary, COPILOT_ARGS, { cwd: folder, env, windowsHide: true, detached: group }); }
    catch { return { failed: 'missing' }; }

    let stderr = '', closedDone = false, spawnMissing = false;
    child.stderr.on('error', () => undefined);
    child.stderr.on('data', (c: Buffer) => { if (stderr.length < STDERR_MAX) stderr += c.toString('utf8').slice(0, STDERR_MAX - stderr.length); });

    const rpc = createRpcClient(child.stdout, child.stdin);
    const stopper = group ? stopGroup(child, true, graceMs) : undefined;
    const closed = new Promise<void>(done => {
      const finish = () => { closedDone = true; stopper?.clear(); rpc.close(new Error('Copilot runtime closed')); done(); };
      child.once('exit', () => rpc.close(new Error('Copilot runtime exited')));
      child.once('error', e => { if (errorCode(e) === 'ENOENT') spawnMissing = true; finish(); });
      child.once('close', finish);
    });

    // Buffer session.event notifications from before session.create so events coalesced with session.create are never dropped.
    const earlyEvents: { sessionId: string; name: string; status: string; note?: string }[] = [];
    const matchedEvents: { name: string; status: string; note?: string }[] = [];
    const statusListeners = new Set<(name: string, status: string, note?: string) => void>();
    const offEvents = rpc.onEvent(ev => {
      if (ev.type !== 'session.mcp_server_status_changed') return;
      const evSid = text(ev.sessionId), data = record(ev.data), name = text(data?.serverName), status = text(data?.status);
      if (!evSid || !name || !status) return;
      const note = errNote(data);
      if (!sessionId) {
        if (earlyEvents.length < EARLY_EVENTS_MAX) earlyEvents.push({ sessionId: evSid, name, status, note });
        return;
      }
      if (evSid !== sessionId) return;
      if (matchedEvents.length < EARLY_EVENTS_MAX) matchedEvents.push({ name, status, note });
      for (const listen of [...statusListeners]) listen(name, status, note);
    });

    let outcome: T | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' };
    try {
      const connected = await rpc.call('connect', { supportedTaskKinds: [] }, leftMs(), signal);
      const protocol = connected?.protocolVersion;
      const sessionForm = typeof protocol === 'number' ? SESSION_FORMS[protocol] : undefined;
      if (!sessionForm) {
        outcome = { fallback: true, reason: 'unsupported-protocol' };
      } else {
        const undeleted = [...UNDELETED.get(where) ?? []];
        UNDELETED.delete(where);
        for (const id of undeleted) await rpc.call('session.delete', { sessionId: id }, deleteMs, signal).catch(() => undefined);
        signal.throwIfAborted();
        // Not given `signal`: a reply after Stop or the deadline is still read, for its id to be deleted (finally, lateCreate).
        creating = rpc.call('session.create', sessionForm(folder, options.disabledMcpServers, options.mcpServers));
        creating.catch(() => undefined);
        const created = await orAbort(creating, signal);
        creating = undefined;
        sessionId = text(created?.sessionId) || undefined;
        if (!sessionId) {
          failDelete('session.create returned no sessionId');
          outcome = UNUSABLE;
        } else {
          for (const ev of earlyEvents) {
            if (ev.sessionId === sessionId && matchedEvents.length < EARLY_EVENTS_MAX) {
              matchedEvents.push({ name: ev.name, status: ev.status, note: ev.note });
            }
          }
          earlyEvents.length = 0;
          const session: CopilotSession = {
            sessionId,
            rpc,
            onStatus: (fn, replay = true) => {
              statusListeners.add(fn);
              if (replay) for (const ev of matchedEvents) fn(ev.name, ev.status, ev.note);
              return () => { statusListeners.delete(fn); };
            },
          };
          outcome = await use(session, signal, leftMs);
          if (options.signal?.aborted) outcome = { failed: 'stopped' };
          else if (timed.aborted || leftMs() <= 0) outcome = { failed: 'timeout' };
        }
      }
    } catch (e) {
      if (stderr.trim() && !options.redactLogs) options.log?.(`Copilot CLI MCP stderr: ${stderr.trim().slice(0, 400)}`);
      if (spawnMissing) outcome = { failed: 'missing' };
      else if (options.signal?.aborted) outcome = { failed: 'stopped' };
      else if (timed.aborted || leftMs() <= 0 || (e instanceof Error && e.message.includes('timed out'))) outcome = { failed: 'timeout' };
      else outcome = e instanceof Error && e.name === 'RpcError' ? UNUSABLE : { fallback: true, reason: 'runtime-error' };
    } finally {
      offEvents();
      statusListeners.clear();
      if (creating) {
        const late = await lateCreate(creating, deleteMs);
        sessionId = late.id;
        if (late.lost) failDelete(late.lost);
      }
      if (sessionId && child.exitCode === null && child.signalCode === null && !closedDone) {
        // Deleted only on a reply that says so: protocol 3 answers a failed delete `{ success: false, error }`, protocol 4 with an error.
        const deleted = await rpc.call('session.delete', { sessionId }, deleteMs).then(
          reply => reply?.success === true || text(reply?.error) || 'session.delete did not say it deleted',
          (e: unknown) => (e instanceof Error ? e.message : String(e)));
        if (deleted !== true) failDelete(options.redactLogs ? (deleted.includes('timed out') ? 'session.delete timed out' : 'session.delete failed') : deleted, sessionId);
      } else if (sessionId) {
        failDelete('runtime exited before session.delete', sessionId);
      }
      rpc.close(new Error('Copilot session ended'));
      try { child.stdin.end(); } catch { /* already closed */ }
      if (!closedDone) {
        if (process.platform === 'win32') leftRunning = !(await stopTree(child));
        else stopper!.stop();
      }
      await Promise.race([closed, new Promise<void>(done => { const t = setTimeout(done, graceMs + 500); closed.then(() => clearTimeout(t)); })]);
      stopper?.kill();
      child.stdout.destroy();
      child.stderr.destroy();
    }
    return deleteUnconfirmed ? { ...outcome, deleteUnconfirmed } : outcome;
  } finally {
    await clearRunFolder(folder, 'Copilot CLI MCP session', leftRunning, options.log);
  }
}

/** `call`, or a rejection the moment `signal` aborts, leaving `call` to settle on its own. */
const orAbort = <T>(call: Promise<T>, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
  const onAbort = () => reject(new Error('aborted'));
  if (signal.aborted) return onAbort();
  signal.addEventListener('abort', onAbort, { once: true });
  call.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
});

/**
 * What a session.create left unanswered at Stop, the deadline or an error says within `ms`: the id it gives, to delete; nothing
 * when it refused (an RPC error: no session made); else why no id came (`lost`), for the log, as a reply before Stop is.
 */
async function lateCreate(call: Promise<Record<string, unknown>>, ms: number): Promise<{ id?: string; lost?: string }> {
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<{ lost: string }>(done => { timer = setTimeout(() => done({ lost: 'session.create did not reply' }), ms); });
  const answered = call.then(reply => (text(reply?.sessionId) ? { id: text(reply.sessionId) } : { lost: 'session.create returned no sessionId' }),
    (e: unknown) => (e instanceof Error && e.name === 'RpcError' ? {} : { lost: 'runtime exited before session.create replied' }));
  try { return await Promise.race([answered, waited]); } finally { clearTimeout(timer); }
}

/** Parses an absolute HTTP(S) sign-in URL returned by `session.mcp.oauth.login`; rejects other schemes, relative URLs and whitespace/control characters. */
function httpUrl(value: unknown): string | undefined {
  const raw = text(value);
  if (!raw || /[\s\x00-\x1f\x7f]/.test(raw)) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch { return undefined; }
}

/** Waits up to `ms` for either `signal` abort or an external `wake` callback, unregistering both listeners on exit. */
const sleepUntil = (ms: number, signal: AbortSignal, setWake: (fn?: () => void) => void) => new Promise<void>(done => {
  const end = () => { clearTimeout(t); setWake(undefined); signal.removeEventListener('abort', end); done(); };
  const t = setTimeout(end, Math.max(1, ms));
  setWake(end);
  signal.addEventListener('abort', end, { once: true });
});

/** Preflights version + effective scope, opens an isolated protocol 3 or 4 session under one deadline, and passes a scoped `session.mcp.list` loader to `use`. */
async function withScopedCopilotSession<T extends Record<string, unknown>>(
  options: Omit<CopilotSessionOptions, 'binary' | 'disabledMcpServers'> & { version?: string; binary?: string },
  names: string[] | undefined,
  emptyResult: T,
  use: (
    session: CopilotSession,
    listServers: () => Promise<Record<string, unknown>[] | { fallback: true; reason: string }>,
    targets: string[],
    signal: AbortSignal,
    leftMs: () => number,
  ) => Promise<T | { fallback: true; reason: string }>,
): Promise<(T | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' }) & { deleteUnconfirmed?: true }> {
  if (options.signal?.aborted) return { failed: 'stopped' };
  const limitMs = options.limitMs ?? CHECK_LIMIT_MS, deadline = Date.now() + limitMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  if (remaining() <= 0) return { failed: 'timeout' };
  if (!isSupportedCopilotVersion(options.version)) return { fallback: true, reason: 'unsupported-version' };

  const override = options.override ?? envOverride(harnesses['copilot-cli'], options.env);
  const scope = await copilotScope(options.home, override, names);
  if (options.signal?.aborted) return { failed: 'stopped' };
  if ('fallback' in scope) return scope;
  if (!scope.targets.length) return emptyResult;
  if (!options.binary) return { failed: 'missing' };
  if (remaining() <= 0) return { failed: 'timeout' };

  const known = new Set([...scope.targets, ...scope.disabled]);
  return withCopilotSession<T | { fallback: true; reason: string }>(
    { ...options, binary: options.binary, override, disabledMcpServers: scope.disabled, mcpServers: scope.servers, limitMs: remaining() },
    async (session, signal, leftMs) => {
      const listServers = async () => {
        const list = await session.rpc.call('session.mcp.list', { sessionId: session.sessionId }, leftMs(), signal);
        const rows = Array.isArray(list?.servers) ? list.servers.map(record) : undefined;
        if (!rows || rows.some(r => !r || typeof r.name !== 'string')) return UNUSABLE;
        return rows.some(r => !known.has(r!.name as string)) ? { fallback: true as const, reason: 'unexpected-server' } : (rows as Record<string, unknown>[]);
      };
      return use(session, listServers, scope.targets, signal, leftMs);
    },
  );
}

/** Checks Copilot CLI's eligible remote MCP servers (direct and plugin) in an isolated headless protocol 3 or 4 session; falls back on unsupported builds, unreadable/unaccounted plugins or scope drift. */
export async function checkCopilotMcp(options: CopilotCheckOptions): Promise<CopilotCheckResult> {
  const settleMs = options.settleMs ?? DEFAULT_SETTLE_MS;
  return withScopedCopilotSession<{ servers: Record<string, CopilotServerState> }>(
    options,
    options.names,
    { servers: {} },
    async ({ sessionId, rpc, onStatus }, listServers, targets, signal, leftMs) => {
      const live = new Map<string, { status: string; note?: string }>();
      let wake: (() => void) | undefined, settleUntil = 0;
      // Subscribe before session.mcp.list so live events arriving during list are never dropped if the early replay buffer fills.
      const off = onStatus((name, status, note) => { live.set(name, { status, note }); wake?.(); });

      const waitWhile = async (cond: () => boolean) => {
        while (!signal.aborted && cond() && Date.now() < settleUntil && leftMs() > 0) {
          await sleepUntil(Math.min(settleUntil - Date.now(), leftMs()), signal, fn => { wake = fn; });
        }
        if (signal.aborted || leftMs() <= 0) throw new Error(signal.aborted ? 'aborted' : 'timed out');
      };

      try {
        const rows = await listServers();
        if (!Array.isArray(rows)) return rows;

        for (const row of rows) {
          const name = row.name as string, rowStatus = text(row.status), current = live.get(name);
          if (!current || statusRank(rowStatus) > statusRank(current.status)) {
            live.set(name, { status: rowStatus, note: errNote(row) });
          }
        }

        settleUntil = Date.now() + settleMs;
        await waitWhile(() => targets.some(n => live.get(n)?.status === 'pending'));

        const servers: Record<string, CopilotServerState> = {};
        for (const name of targets) {
          if (signal.aborted || leftMs() <= 0) throw new Error(signal.aborted ? 'aborted' : 'timed out');
          let cur = live.get(name), probe: Record<string, unknown> | undefined;
          if (!cur) continue;
          if (cur.status === 'needs-auth') {
            probe = await rpc.call('session.mcp.oauth.probe', { sessionId, serverName: name }, leftMs(), signal).catch(e => {
              if (e instanceof Error && e.name === 'RpcError') return undefined;
              throw e;
            });
            if (probe?.status === 'pending') await waitWhile(() => live.get(name)?.status === 'needs-auth');
            cur = live.get(name);
          }
          const state: CopilotServerState = mapStatus(cur?.status, cur?.note)
            ?? mapStatus(text(probe?.status), errNote(probe))
            ?? (probe?.status === 'needs-auth' && probe.reason === 'initial'
              ? { is: 'needs-sign-in' }
              : probe?.status === 'needs-auth' && probe.reason === 'refresh'
                ? { is: 'expired' }
                : { is: 'unread' });
          Object.defineProperty(servers, name, { value: state, enumerable: true, writable: true, configurable: true });
        }
        return { servers };
      } finally { off(); wake?.(); }
    },
  );
}

/** Runs OAuth sign-in for one eligible Copilot CLI remote MCP server in an isolated protocol 3 or 4 session and opens its loopback-backed URL via `openUrl`. */
export async function signinCopilotMcp(options: CopilotSigninOptions): Promise<CopilotSigninResult> {
  type LoginOutcome = { signedIn: true } | { unfinished: string } | { failed: 'ineligible' };
  return withScopedCopilotSession<LoginOutcome>(
    { ...options, limitMs: options.limitMs ?? SIGNIN_LIMIT_MS, redactLogs: true },
    [options.serverName],
    { failed: 'ineligible' },
    async ({ sessionId, rpc, onStatus }, listServers, _targets, signal, leftMs) => {
      const listed = await listServers();
      if (!Array.isArray(listed)) return listed;
      if (!listed.some(row => row.name === options.serverName)) {
        return { unfinished: 'Copilot CLI did not report this server in the session.' };
      }
      let settled: LoginOutcome | undefined, wake: (() => void) | undefined, rpcClosed = false;
      let failEarly!: (end: LoginOutcome) => void;
      const failedEarly = new Promise<LoginOutcome>(done => { failEarly = done; });
      const finish = (next: LoginOutcome) => {
        if (settled) return;
        settled = next;
        wake?.();
        if ('unfinished' in next) failEarly(next);
      };
      // Subscribe live-only before oauth.login so creation-time replays cannot verify this attempt while early live events latch.
      const offStatus = onStatus((name, status) => {
        if (name !== options.serverName) return;
        if (status === 'connected') finish({ signedIn: true });
        else if (status === 'failed') finish({ unfinished: 'Copilot CLI reported that sign-in failed.' });
      }, false);
      const offClose = rpc.onClose(() => { rpcClosed = true; finish({ unfinished: 'Copilot CLI ended before sign-in finished.' }); });

      try {
        let reply: Record<string, unknown>;
        try {
          const loginParams = {
            sessionId, serverName: options.serverName, clientName: PRODUCT,
            callbackSuccessMessage: `Signed in. You can close this tab and go back to ${PRODUCT}.`,
          };
          const loginCall = rpc.call('session.mcp.oauth.login', loginParams, leftMs(), signal);
          // Observe any later rejection if a matched early `failed` event settles before oauth.login replies.
          loginCall.catch(() => undefined);
          const got = await Promise.race([
            loginCall.then(res => ({ reply: res })),
            failedEarly.then(failed => ({ failed })),
          ]);
          if (signal.aborted || leftMs() <= 0) throw new Error(signal.aborted ? 'aborted' : 'timed out');
          if ('failed' in got) return got.failed;
          reply = got.reply;
        } catch (e) {
          if (signal.aborted || leftMs() <= 0) throw e;
          return { unfinished: rpcClosed ? 'Copilot CLI ended before sign-in finished.' : 'Copilot CLI could not start sign-in.' };
        }
        if (signal.aborted || leftMs() <= 0) throw new Error(signal.aborted ? 'aborted' : 'timed out');
        if (settled && 'unfinished' in settled) return settled;
        const url = httpUrl(reply?.authorizationUrl);
        if (!url) return { unfinished: 'Copilot CLI returned an invalid sign-in address.' };

        // Invoke opener once; observe any late rejection so abort, timeout or early connected never triggers an unhandled rejection.
        let opened: Promise<void>;
        try { opened = Promise.resolve(options.openUrl(url)); }
        catch { finish({ unfinished: 'Could not open the sign-in page in your browser.' }); opened = Promise.resolve(); }
        opened.then(() => undefined, () => { finish({ unfinished: 'Could not open the sign-in page in your browser.' }); });

        while (!settled && !signal.aborted && leftMs() > 0) {
          await sleepUntil(leftMs(), signal, fn => { wake = fn; });
        }
        if (signal.aborted || (!settled && leftMs() <= 0)) throw new Error(signal.aborted ? 'aborted' : 'timed out');
        return settled!;
      } finally { offStatus(); offClose(); wake?.(); }
    },
  );
}
