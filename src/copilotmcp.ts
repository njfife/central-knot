// Copilot CLI headless JSON-RPC 2.0 client, effective disabled-set isolation and main-side Check (SIGNIN-5a; session reused by SIGNIN-6).
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configRoot, envOverride, harnesses } from './harnesses.ts';
import { clearRunFolder, start, stopGroup, stopTree } from './launch.ts';
import { readTool } from './mcp.ts';
import { pathBeside } from './platform.ts';
import { installedCopies, recordReadable } from './plugins.ts';
import { errorCode } from './share.ts';
import { compareVersions, jsonObject, record, text, withoutBom } from './values.ts';

export const COPILOT_MIN_VERSION = '1.0.113', COPILOT_PROTOCOL = 4;
export type CopilotServerState = { is: 'connected' | 'needs-sign-in' | 'expired' | 'unread' } | { is: 'unreachable'; note: string };
export type CopilotCheckResult = ({ servers: Record<string, CopilotServerState> } | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' }) & { deleteUnconfirmed?: true };
export interface RpcClient { call<T = Record<string, unknown>>(method: string, params?: unknown, timeoutMs?: number, signal?: AbortSignal): Promise<T>; onEvent(fn: (ev: Record<string, unknown>) => void): () => void; close(err?: Error): void }
export interface CopilotSession { sessionId: string; rpc: RpcClient; onStatus(fn: (name: string, status: string, note?: string) => void): () => void }
export interface CopilotSessionOptions { binary: string; home: string; override?: string; disabledMcpServers: string[]; env?: NodeJS.ProcessEnv; signal?: AbortSignal; limitMs?: number; deleteTimeoutMs?: number; stopGraceMs?: number; log?: (line: string) => void }
export interface CopilotCheckOptions extends Omit<CopilotSessionOptions, 'binary' | 'disabledMcpServers'> { version?: string; names?: string[]; binary?: string; settleMs?: number }
export const isSupportedCopilotVersion = (version?: string) => !!version && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version) && compareVersions(version, COPILOT_MIN_VERSION) >= 0;
const errNote = (r?: Record<string, unknown>) => text(r?.error) || text(r?.message) || text(r?.reason) || 'failed';
const mapStatus = (status?: string, note?: string): CopilotServerState | undefined => (status === 'connected' || status === 'authenticated' ? { is: 'connected' } : status === 'failed' ? { is: 'unreachable', note: note || 'failed' } : undefined);

/** Content-Length framed JSON-RPC 2.0 client: split/coalesced frames, -32601 on server requests, EOF/abort rejects pending calls. */
export function createRpcClient(input: NodeJS.ReadableStream, output: NodeJS.WritableStream): RpcClient {
  let buf: Buffer = Buffer.alloc(0), nextId = 0, closed = false;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>(), listeners = new Set<(ev: Record<string, unknown>) => void>();
  const close = (err = new Error('JSON-RPC stream closed')) => { if (closed) return; closed = true; for (const p of [...pending.values()]) p.reject(err); pending.clear(); listeners.clear(); };
  const send = (msg: unknown) => { if (closed) return; const body = JSON.stringify(msg); try { output.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`); } catch (e) { close(e instanceof Error ? e : new Error(String(e))); } };
  input.on('data', (chunk: Buffer | string) => {
    if (closed) return; buf = Buffer.concat([buf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    for (let sep; (sep = buf.indexOf('\r\n\r\n')) >= 0; ) {
      const len = Number(/(?:^|\r\n)content-length\s*:\s*(\d+)\s*(?:\r\n|$)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1]);
      if (!Number.isSafeInteger(len) || len > 16 * 1024 * 1024) return close(new Error('Invalid Content-Length frame'));
      if (buf.length < sep + 4 + len) return;
      const msg = jsonObject(buf.subarray(sep + 4, sep + 4 + len).toString('utf8')); buf = buf.subarray(sep + 4 + len);
      if (!msg) return close(new Error('Invalid JSON-RPC frame'));
      if (typeof msg.id === 'number' && typeof msg.method !== 'string') {
        const p = pending.get(msg.id), err = record(msg.error);
        if (p) err ? p.reject(Object.assign(new Error(`${err.code ?? 'RPC'} ${text(err.message) || 'error'}`), { name: 'RpcError' })) : p.resolve(msg.result);
      } else if (msg.id != null && typeof msg.method === 'string') send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
      else if (msg.method === 'session.event') {
        const params = record(msg.params), inner = record(params?.event) ?? params, sid = text(inner?.sessionId) || text(params?.sessionId) || text(record(inner?.data)?.sessionId);
        if (inner) for (const fn of [...listeners]) fn(sid && !inner.sessionId ? { ...inner, sessionId: sid } : inner);
      }
    }
    if (buf.length > 65536) close(new Error('JSON-RPC header too large'));
  });
  for (const ev of ['end', 'close', 'error'] as const) input.on(ev, (e?: Error) => close(e instanceof Error ? e : new Error('JSON-RPC stream closed')));
  output.on('error', (e?: Error) => close(e instanceof Error ? e : new Error('JSON-RPC output error')));
  const call: RpcClient['call'] = (method, params, timeoutMs, signal) => new Promise((resolve, reject) => {
    if (closed || signal?.aborted) return reject(new Error(signal?.aborted ? 'aborted' : 'JSON-RPC stream closed'));
    const id = ++nextId, done = (fn: () => void) => { pending.delete(id); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(); };
    const onAbort = () => done(() => reject(new Error('aborted'))), timer = timeoutMs && timeoutMs > 0 ? setTimeout(() => done(() => reject(new Error(`RPC ${method} timed out`))), timeoutMs) : undefined;
    signal?.addEventListener('abort', onAbort, { once: true }); pending.set(id, { resolve: v => done(() => resolve(v as never)), reject: e => done(() => reject(e)) });
    send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
  });
  return { call, onEvent: fn => (listeners.add(fn), () => { listeners.delete(fn); }), close };
}

/** Derives eligible remote targets and the complete disabled set from Copilot's effective config; falls back on unreadable config or plugin MCP servers. */
export async function copilotScope(home: string, override?: string, names?: string[]): Promise<{ targets: string[]; disabled: string[] } | { fallback: true; reason: string }> {
  const overrides = override ? { 'copilot-cli': override } : undefined, pctx = { home, dataDir: '', binaries: {}, overrides, reads: new Map() };
  if (!(await recordReadable(pctx, 'copilot-cli'))) return { fallback: true, reason: 'unreadable-config' };
  if ((await installedCopies(pctx, 'copilot-cli')).some(c => c.state.state === 'not-known' || (c.state.state === 'installed' && (!c.contents || c.contents.mcpServers.length > 0)))) return { fallback: true, reason: 'plugin-mcp' };
  const mcp = await readTool({ home, overrides }, 'copilot-cli'), raw = await readFile(join(configRoot(harnesses['copilot-cli'], home, override), 'settings.json'), 'utf8').catch(e => (errorCode(e) === 'ENOENT' ? '' : undefined));
  const parsed = raw === undefined ? undefined : raw.trim() ? jsonObject(withoutBom(raw)) : {};
  if (mcp.problem || !parsed || (parsed.disabledMcpServers !== undefined && !Array.isArray(parsed.disabledMcpServers))) return { fallback: true, reason: 'unreadable-config' };
  const offList = (Array.isArray(parsed.disabledMcpServers) ? parsed.disabledMcpServers : []).filter((x): x is string => typeof x === 'string'), off = new Set(offList);
  const eligible = mcp.entries.filter(e => e.name && e.name !== 'github-mcp-server' && !off.has(e.name) && (e.server.transport === 'http' || e.server.transport === 'sse') && !!e.server.url?.trim() && !e.server.command).map(e => e.name);
  const targets = names ? eligible.filter(n => names.includes(n)) : eligible, targetSet = new Set(targets);
  return { targets, disabled: [...new Set([...mcp.entries.map(e => e.name), ...(mcp.invalid ?? []), ...offList, 'github-mcp-server'])].filter(n => !targetSet.has(n)) };
}

/** Runs `use` inside an owned protocol-4 headless Copilot session; attempts bounded session.delete (our id only), stops the group and clears the temp folder. */
export async function withCopilotSession<T extends Record<string, unknown>>(options: CopilotSessionOptions, use: (session: CopilotSession, signal: AbortSignal, leftMs: () => number) => Promise<T>): Promise<(T | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' }) & { deleteUnconfirmed?: true }> {
  if (options.signal?.aborted) return { failed: 'stopped' };
  const folder = await mkdtemp(join(tmpdir(), 'ck-copilot-mcp-')), limitMs = options.limitMs ?? 70_000, deadline = Date.now() + limitMs, leftMs = () => Math.max(1, deadline - Date.now());
  const graceMs = options.stopGraceMs ?? 3000, deleteMs = options.deleteTimeoutMs ?? 2000, timed = AbortSignal.timeout(limitMs), signal = options.signal ? AbortSignal.any([options.signal, timed]) : timed;
  let leftRunning: boolean | undefined, sessionId: string | undefined, creating = false, deleteUnconfirmed: true | undefined, lastErr: unknown;
  const failDelete = (why: string) => { deleteUnconfirmed = true; options.log?.(`Copilot CLI MCP session deletion could not be confirmed: ${why}`); };
  try {
    if (signal.aborted) return { failed: options.signal?.aborted ? 'stopped' : 'timeout' };
    const group = process.platform !== 'win32', env = { ...(options.env ?? { ...process.env, PATH: pathBeside(options.binary) }), HOME: options.home, ...(options.override ? { COPILOT_HOME: options.override } : {}) };
    let child: ReturnType<typeof start>; try { child = start(options.binary, ['--headless', '--no-auto-update', '--stdio', '--no-auto-login', '--log-level', 'error'], { cwd: folder, env, windowsHide: true, detached: group }); } catch { return { failed: 'missing' }; }
    let stderr = '', closedDone = false, spawnMissing = false;
    child.stderr.on('data', (c: Buffer) => { if (stderr.length < 8192) stderr += c.toString('utf8').slice(0, 8192 - stderr.length); });
    const rpc = createRpcClient(child.stdout, child.stdin), stopper = group ? stopGroup(child, true, graceMs) : undefined;
    const closed = new Promise<void>(done => { const finish = () => { closedDone = true; stopper?.clear(); rpc.close(new Error('Copilot runtime closed')); done(); }; child.once('exit', () => rpc.close(new Error('Copilot runtime exited'))).once('error', e => { if (errorCode(e) === 'ENOENT') spawnMissing = true; finish(); }).once('close', finish); });
    let outcome: T | { fallback: true; reason: string } | { failed: 'missing' | 'timeout' | 'stopped' };
    try {
      if ((await rpc.call('connect', { supportedTaskKinds: [] }, leftMs(), signal))?.protocolVersion !== COPILOT_PROTOCOL) outcome = { fallback: true, reason: 'unsupported-protocol' };
      else {
        creating = true;
        const created = await rpc.call('session.create', { workingDirectory: folder, disabledMcpServers: options.disabledMcpServers, requestPermission: false, envValueMode: 'direct' }, leftMs(), signal);
        sessionId = text(created?.sessionId) || undefined; creating = false;
        if (!sessionId) { failDelete('session.create returned no sessionId'); outcome = { fallback: true, reason: 'runtime-error' }; }
        else outcome = await use({ sessionId, rpc, onStatus: fn => rpc.onEvent(ev => { if (ev.sessionId === sessionId && ev.type === 'session.mcp_server_status_changed') { const d = record(ev.data), n = text(d?.serverName), s = text(d?.status); if (n && s) fn(n, s, errNote(d)); } }) }, signal, leftMs);
      }
    } catch (e) {
      lastErr = e; if (stderr.trim()) options.log?.(`Copilot CLI MCP stderr: ${stderr.trim().slice(0, 400)}`);
      outcome = spawnMissing ? { failed: 'missing' } : options.signal?.aborted ? { failed: 'stopped' } : (timed.aborted || Date.now() >= deadline || (e instanceof Error && e.message.includes('timed out'))) ? { failed: 'timeout' } : { fallback: true, reason: 'runtime-error' };
    } finally {
      if (sessionId && child.exitCode === null && child.signalCode === null && !closedDone) await rpc.call('session.delete', { sessionId }, deleteMs).catch(e => failDelete(e instanceof Error ? e.message : String(e)));
      else if (sessionId || (creating && (!(lastErr instanceof Error) || lastErr.name !== 'RpcError'))) failDelete(creating ? 'session.create did not reply' : 'runtime exited before session.delete');
      rpc.close(new Error('Copilot session ended')); try { child.stdin.end(); } catch { /* closed */ }
      if (!closedDone) { if (process.platform === 'win32') leftRunning = !(await stopTree(child)); else stopper!.stop(); }
      await Promise.race([closed, new Promise<void>(done => { const t = setTimeout(done, graceMs + 500); closed.then(() => clearTimeout(t)); })]);
      stopper?.kill(); child.stdout.destroy(); child.stderr.destroy();
    }
    return deleteUnconfirmed ? { ...outcome, deleteUnconfirmed } : outcome;
  } finally { await clearRunFolder(folder, 'Copilot CLI MCP session', leftRunning, options.log); }
}

/** Checks Copilot CLI's eligible remote MCP servers in an isolated headless protocol-4 session; falls back on unsupported builds, plugins or scope drift. */
export async function checkCopilotMcp(options: CopilotCheckOptions): Promise<CopilotCheckResult> {
  if (options.signal?.aborted) return { failed: 'stopped' };
  if (!isSupportedCopilotVersion(options.version)) return { fallback: true, reason: 'unsupported-version' };
  const override = options.override ?? envOverride(harnesses['copilot-cli'], options.env ?? process.env), scope = await copilotScope(options.home, override, options.names);
  if ('fallback' in scope) return scope;
  if (!scope.targets.length) return { servers: {} };
  if (!options.binary) return { failed: 'missing' };
  const known = new Set([...scope.targets, ...scope.disabled]), settleMs = options.settleMs ?? 3000;
  return withCopilotSession({ ...options, binary: options.binary, override, disabledMcpServers: scope.disabled }, async ({ sessionId, rpc, onStatus }, signal, leftMs) => {
    const live = new Map<string, { status: string; note?: string }>();
    let wake: (() => void) | undefined, settleUntil = 0;
    const off = onStatus((name, status, note) => { live.set(name, { status, note }); wake?.(); });
    const waitWhile = async (cond: () => boolean) => {
      while (!signal.aborted && cond() && Date.now() < settleUntil) await new Promise<void>(done => {
        const end = () => { clearTimeout(t); wake = undefined; signal.removeEventListener('abort', end); done(); };
        const t = setTimeout(end, Math.min(settleUntil - Date.now(), leftMs())); wake = end; signal.addEventListener('abort', end, { once: true });
      });
    };
    try {
      const list = await rpc.call('session.mcp.list', { sessionId }, leftMs(), signal), rows = Array.isArray(list?.servers) ? list.servers.map(record) : undefined;
      if (!rows || rows.some(r => !r || typeof r.name !== 'string' || !known.has(r.name))) return { fallback: true as const, reason: 'unexpected-server' };
      for (const r of rows) { const n = r!.name as string; if (!mapStatus(live.get(n)?.status)) live.set(n, { status: text(r!.status), note: errNote(r) }); }
      settleUntil = Date.now() + settleMs;
      await waitWhile(() => scope.targets.some(n => live.get(n)?.status === 'pending'));
      const servers: Record<string, CopilotServerState> = {};
      for (const name of scope.targets) {
        let cur = live.get(name), p: Record<string, unknown> | undefined;
        if (cur?.status === 'needs-auth') {
          p = await rpc.call('session.mcp.oauth.probe', { sessionId, serverName: name }, leftMs(), signal).catch(e => { if (e instanceof Error && e.name === 'RpcError') return undefined; throw e; });
          if (p?.status === 'pending') await waitWhile(() => live.get(name)?.status === 'needs-auth');
          cur = live.get(name);
        }
        const state = mapStatus(cur?.status, cur?.note) ?? mapStatus(text(p?.status), errNote(p))
          ?? (p?.status === 'needs-auth' && p.reason === 'initial' ? { is: 'needs-sign-in' } : p?.status === 'needs-auth' && p.reason === 'refresh' ? { is: 'expired' } : { is: 'unread' });
        Object.defineProperty(servers, name, { value: state, enumerable: true, writable: true, configurable: true });
      }
      return { servers };
    } finally { off(); wake?.(); }
  });
}
