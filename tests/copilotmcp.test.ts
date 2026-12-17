// Copilot CLI headless JSON-RPC 2.0 client, effective disabled-set isolation and main-side Check (src/copilotmcp.ts).
// Uses in-memory streams and fake Node scripts under /tmp with made-up HOME and COPILOT_HOME; never runs real copilot or touches real tool folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { PassThrough } from 'node:stream';
import { checkCopilotMcp, copilotScope, createRpcClient, isSupportedCopilotVersion, signinCopilotMcp } from '../src/copilotmcp.ts';

const frame = (msg: unknown, extraHeader = '') => {
  const body = JSON.stringify(msg);
  return Buffer.from(`${extraHeader}Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`, 'utf8');
};

const parseFrames = (raw: Buffer): Record<string, unknown>[] => {
  const out: Record<string, unknown>[] = [];
  let buf = raw;
  for (let sep; (sep = buf.indexOf('\r\n\r\n')) >= 0; ) {
    const len = Number(/content-length:\s*(\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1]);
    if (!Number.isSafeInteger(len) || buf.length < sep + 4 + len) break;
    out.push(JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8')));
    buf = buf.subarray(sep + 4 + len);
  }
  return out;
};

const isRunning = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (ready: () => Promise<boolean>, tries = 200) => { for (let i = 0; i < tries && !(await ready()); i++) await new Promise(r => setTimeout(r, 20)); };

// ---------- Framing tests (in-memory streams) ----------

test('Content-Length framing handles mid-header splits, mid-body splits across multi-byte UTF-8, and outbound UTF-8 byte length', async () => {
  const input = new PassThrough(), output = new PassThrough();
  const sent: Buffer[] = [];
  output.on('data', (c: Buffer) => sent.push(c));
  const rpc = createRpcClient(input, output);
  const replyPromise = rpc.call('echo', { label: 'café — 日本語 🚀' });
  const [req] = parseFrames(Buffer.concat(sent));
  assert.equal(req.method, 'echo');
  assert.deepEqual(req.params, { label: 'café — 日本語 🚀' });
  const wire = frame({ jsonrpc: '2.0', id: req.id, result: { text: 'ok café 🚀' } }, 'Content-Type: application/vscode-jsonrpc; charset=utf-8\r\n');
  // Split mid-header, mid-CRLF, and right in the middle of the 4-byte UTF-8 emoji sequence.
  const emojiAt = wire.indexOf(Buffer.from('🚀', 'utf8'));
  for (const [start, end] of [[0, 12], [12, 40], [40, 65], [65, emojiAt + 2], [emojiAt + 2, wire.length]]) {
    input.write(wire.subarray(start, end));
  }
  assert.deepEqual(await replyPromise, { text: 'ok café 🚀' });
  rpc.close();
});

test('Coalesced frames in one chunk dispatch session.event (both shapes), answer server requests -32601, and resolve pending calls', async () => {
  const input = new PassThrough(), output = new PassThrough();
  const sent: Buffer[] = [];
  output.on('data', (c: Buffer) => sent.push(c));
  const rpc = createRpcClient(input, output);
  const events: Record<string, unknown>[] = [];
  rpc.onEvent(ev => events.push(ev));
  const pending = rpc.call('ping', {});
  const [req] = parseFrames(Buffer.concat(sent));
  sent.length = 0;
  input.write(Buffer.concat([
    frame({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: 's1', event: { type: 'session.mcp_server_status_changed', data: { serverName: 'a', status: 'connected' } } } }),
    frame({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: 's1', type: 'session.mcp_server_status_changed', data: { serverName: 'b', status: 'failed', error: 'down' } } }),
    frame({ jsonrpc: '2.0', id: 77, method: 'client/ask', params: {} }),
    frame({ jsonrpc: '2.0', id: 'srv-2', method: 'client/other' }),
    frame({ jsonrpc: '2.0', id: req.id, result: { pong: true } }),
  ]));
  assert.deepEqual(await pending, { pong: true });
  assert.equal(events.length, 2);
  assert.equal(events[0].sessionId, 's1');
  assert.equal((events[0].data as Record<string, unknown>).serverName, 'a');
  assert.equal(events[1].sessionId, 's1');
  assert.equal((events[1].data as Record<string, unknown>).serverName, 'b');
  const replies = parseFrames(Buffer.concat(sent));
  assert.deepEqual(replies.map(r => [r.id, (r.error as Record<string, unknown>).code]), [[77, -32601], ['srv-2', -32601]]);
  rpc.close();
});

test('Per-call timeout rejects one call while stream continues, EOF rejects all pending calls, and >64 KiB complete headers are rejected', async () => {
  const input = new PassThrough(), output = new PassThrough();
  const rpc = createRpcClient(input, output);
  await assert.rejects(() => rpc.call('slow', {}, 30), /timed out/i);
  const first = rpc.call('one', {}, 5000), second = rpc.call('two', {}, 5000);
  input.end();
  await assert.rejects(() => first, /closed/i);
  await assert.rejects(() => second, /closed/i);

  // Oversized complete header (with \r\n\r\n terminator in a single chunk) must still enforce the 64 KiB cap.
  const bigIn = new PassThrough(), bigOut = new PassThrough();
  const bigRpc = createRpcClient(bigIn, bigOut);
  const bigCall = bigRpc.call('ping', {}, 5000);
  bigIn.write(Buffer.from(`X-Pad: ${'a'.repeat(70_000)}\r\nContent-Length: 2\r\n\r\n{}`, 'utf8'));
  await assert.rejects(() => bigCall, /header too large/i);
  bigRpc.close();
});

// ---------- Fake Copilot CLI sandbox ----------

interface FakeScenario {
  /** What `connect` reports: a number, a number given as text, or `'none'` for a reply without one. */
  protocolVersion?: number | string;
  eofBeforeConnect?: boolean;
  sessionId?: string;
  hangCreate?: boolean;
  /** session.create's reply is held until create-release.txt holds `reply` (then sent) or `exit` (the runtime exits instead). */
  holdCreate?: boolean;
  /** After session.create's reply, create-replied.txt is written and session.mcp.list never answers. */
  hangAfterCreate?: boolean;
  spawnStubbornChild?: boolean;
  listServers?: { name: string; status: string; error?: string }[];
  /** session.mcp.list's whole result in place of `{ servers: listServers }`, or `'rpc-error'` for an error reply. */
  listReply?: unknown;
  probeByName?: Record<string, { status: string; reason?: string; error?: string }>;
  eventsAfterList?: { delayMs: number; nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  coalescedWithCreate?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  coalescedWithList?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  eventsOnProbe?: Record<string, { sessionId: string; serverName: string; status: string; nested?: boolean }[]>;
  signalListSent?: boolean;
  sendServerRequestOnList?: boolean;
  fragmentResponses?: boolean;
  /** `error`: protocol 4's refusal (an RPC error); `refused`: protocol 3's (`{ success: false, error }`, measured on 1.0.109). */
  deleteMode?: 'ok' | 'error' | 'refused' | 'hang';
  deleteErrorText?: string;
  loginMode?: 'ok' | 'rpc-error' | 'invalid-url' | 'hang';
  loginReplyDelayMs?: number;
  loginUrl?: string;
  loginErrorText?: string;
  listenLoopback?: boolean;
  stderrOnLogin?: string;
  eventsBeforeLoginReply?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  eventsOnLogin?: { delayMs: number; nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  eventsAfterOpener?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  eofAfterLoginMs?: number;
  /** Server request id sent after every `eventsOnLogin` event; its `-32601` client-reply confirms the client observed them all. */
  barrierAfterLoginEvents?: number;
  signalLoginSent?: boolean;
  signalDeleteCalled?: boolean;
}

const FAKE_SERVER_JS = String.raw`
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';

const stateDir = process.env.FAKE_STATE_DIR;
const scenario = JSON.parse(fs.readFileSync(path.join(stateDir, 'scenario.json'), 'utf8'));
const logPath = path.join(stateDir, 'calls.jsonl');
const startedPath = path.join(stateDir, 'started.jsonl');
const pidsPath = path.join(stateDir, 'pids.txt');
const readyPath = path.join(stateDir, 'create-ready.txt');
const listReadyPath = path.join(stateDir, 'list-ready.txt');
const loginReadyPath = path.join(stateDir, 'login-ready.txt');
const openerSeenPath = path.join(stateDir, 'opener-seen.txt');
const loopbackPortPath = path.join(stateDir, 'loopback-port.txt');
const deleteCalledPath = path.join(stateDir, 'delete-called.txt');
const createReleasePath = path.join(stateDir, 'create-release.txt');
const createRepliedPath = path.join(stateDir, 'create-replied.txt');
const record = (entry) => fs.appendFileSync(logPath, JSON.stringify(entry) + '\n');
fs.appendFileSync(pidsPath, String(process.pid) + '\n');
record({ kind: 'spawn', argv: process.argv.slice(2), cwd: fs.realpathSync(process.cwd()), cwdEntries: fs.readdirSync('.'), home: process.env.HOME, copilotHome: process.env.COPILOT_HOME });

const encode = (msg) => {
  const body = JSON.stringify(msg);
  return Buffer.from('Content-Length: ' + Buffer.byteLength(body, 'utf8') + '\r\n\r\n' + body, 'utf8');
};
const eventMsg = (ev) => {
  const payload = { type: 'session.mcp_server_status_changed', data: { serverName: ev.serverName, status: ev.status, ...(ev.error ? { error: ev.error } : {}) } };
  return { jsonrpc: '2.0', method: 'session.event', params: ev.nested ? { sessionId: ev.sessionId, event: payload } : { sessionId: ev.sessionId, ...payload } };
};
const send = (msg) => {
  const raw = encode(msg);
  if (!scenario.fragmentResponses) return process.stdout.write(raw);
  process.stdout.write(raw.subarray(0, 10));
  process.stdout.write(raw.subarray(10, 22));
  process.stdout.write(raw.subarray(22));
};

const spawnStubborn = () => {
  const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { stdio: 'ignore' });
  fs.appendFileSync(pidsPath, String(child.pid) + '\n');
};

if (scenario.eofBeforeConnect) process.exit(0);

let callbackServer;
let buf = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  for (let sep; (sep = buf.indexOf('\r\n\r\n')) >= 0; ) {
    const len = Number(/content-length:\s*(\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1]);
    if (!Number.isSafeInteger(len) || buf.length < sep + 4 + len) return;
    const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
    buf = buf.subarray(sep + 4 + len);
    if (!msg.method) { record({ kind: 'client-reply', id: msg.id, error: msg.error }); continue; }
    record({ kind: 'rpc', id: msg.id, method: msg.method, params: msg.params });
    if (msg.method === 'connect') {
      const protocol = scenario.protocolVersion ?? 4;
      send({ jsonrpc: '2.0', id: msg.id, result: protocol === 'none' ? { ok: true } : { ok: true, protocolVersion: protocol } });
    } else if (msg.method === 'session.create') {
      // As the real builds answered (2026-12-02): protocol 4 (1.0.113) refuses each flat option, naming where it moved, and honours
      // mcp.disabledServers; protocol 3 (1.0.105, 1.0.109) honours the flat disabledMcpServers and ignores mcp.*.
      const params = msg.params || {}, p4 = (scenario.protocolVersion ?? 4) === 4;
      const moved = p4 && [['disabledMcpServers', 'mcp.disabledServers'], ['mcpServers', 'mcp.servers'], ['requestPermission', 'permissions.request'], ['envValueMode', 'mcp.envValueMode']].find(([flat]) => flat in params);
      if (moved) {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: "Session option '" + moved[0] + "' has moved to '" + moved[1] + "' in protocol 4; update the SDK or request payload" } });
        continue;
      }
      if (scenario.spawnStubbornChild) spawnStubborn();
      const disabled = new Set((p4 ? params.mcp?.disabledServers : params.disabledMcpServers) || []);
      const startedNames = new Set();
      const mcpPath = path.join(process.env.COPILOT_HOME || path.join(process.env.HOME, '.copilot'), 'mcp-config.json');
      if (fs.existsSync(mcpPath)) {
        const cfg = JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers || {};
        for (const name of Object.keys(cfg)) if (!disabled.has(name)) startedNames.add(name);
      }
      const injected = (p4 ? params.mcp?.servers : params.mcpServers) || {};
      for (const name of Object.keys(injected)) if (!disabled.has(name)) startedNames.add(name);
      for (const name of startedNames) fs.appendFileSync(startedPath, name + '\n');
      if (scenario.hangCreate) {
        process.on('SIGTERM', () => {});
        fs.writeFileSync(readyPath, 'waiting');
        return;
      }
      const reply = { jsonrpc: '2.0', id: msg.id, result: { sessionId: scenario.sessionId ?? 'sid-owned-1' } };
      if (scenario.holdCreate) {
        fs.writeFileSync(readyPath, 'waiting');
        const poll = setInterval(() => {
          const release = fs.existsSync(createReleasePath) ? fs.readFileSync(createReleasePath, 'utf8') : '';
          if (!release) return;
          clearInterval(poll);
          if (release === 'exit') process.exit(1);
          send(reply);
        }, 15);
      } else if (scenario.coalescedWithCreate?.length) {
        process.stdout.write(Buffer.concat([encode(reply), ...scenario.coalescedWithCreate.map(ev => encode(eventMsg(ev)))]));
      } else {
        send(reply);
      }
      if (scenario.hangAfterCreate) fs.writeFileSync(createRepliedPath, 'replied');
    } else if (msg.method === 'session.mcp.list') {
      if (scenario.hangAfterCreate) continue;
      if (scenario.sendServerRequestOnList) send({ jsonrpc: '2.0', id: 505, method: 'runtime/unsupported', params: {} });
      if (scenario.listReply === 'rpc-error') { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'list failed' } }); continue; }
      const reply = { jsonrpc: '2.0', id: msg.id, result: scenario.listReply ?? { servers: scenario.listServers ?? [] } };
      if (scenario.coalescedWithList?.length) {
        process.stdout.write(Buffer.concat([encode(reply), ...scenario.coalescedWithList.map(ev => encode(eventMsg(ev)))]));
      } else {
        send(reply);
      }
      if (scenario.signalListSent) fs.writeFileSync(listReadyPath, 'sent');
      for (const ev of scenario.eventsAfterList || []) {
        setTimeout(() => send(eventMsg(ev)), ev.delayMs);
      }
    } else if (msg.method === 'session.mcp.oauth.probe') {
      const name = msg.params?.serverName;
      for (const ev of (scenario.eventsOnProbe && scenario.eventsOnProbe[name]) || []) send(eventMsg(ev));
      const res = (scenario.probeByName && scenario.probeByName[name]) || { status: 'needs-auth', reason: 'initial' };
      send({ jsonrpc: '2.0', id: msg.id, result: res });
    } else if (msg.method === 'session.mcp.oauth.login') {
      if (scenario.stderrOnLogin) process.stderr.write(scenario.stderrOnLogin + '\n');
      for (const ev of scenario.eventsBeforeLoginReply || []) send(eventMsg(ev));
      if (scenario.loginMode === 'hang') {
        if (scenario.signalLoginSent) fs.writeFileSync(loginReadyPath, 'waiting');
        return;
      }
      if (scenario.loginMode === 'rpc-error') {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32001, message: scenario.loginErrorText ?? 'oauth login failed' } });
        return;
      }
      const finishLogin = (url) => {
        send({ jsonrpc: '2.0', id: msg.id, result: { authorizationUrl: url } });
        if (scenario.signalLoginSent) fs.writeFileSync(loginReadyPath, url ?? '');
        const loginEvents = scenario.eventsOnLogin || [];
        let remainingEvents = loginEvents.length;
        const sendBarrier = () => {
          if (scenario.barrierAfterLoginEvents !== undefined) {
            send({ jsonrpc: '2.0', id: scenario.barrierAfterLoginEvents, method: 'runtime/sync', params: {} });
          }
        };
        if (!remainingEvents) sendBarrier();
        for (const ev of loginEvents) {
          setTimeout(() => {
            send(eventMsg(ev));
            record({ kind: 'event-sent', sessionId: ev.sessionId, serverName: ev.serverName, status: ev.status });
            if (--remainingEvents === 0) sendBarrier();
          }, ev.delayMs);
        }
        if (scenario.eventsAfterOpener?.length) {
          const poll = setInterval(() => {
            if (!fs.existsSync(openerSeenPath)) return;
            clearInterval(poll);
            for (const ev of scenario.eventsAfterOpener) send(eventMsg(ev));
          }, 15);
        }
        if (scenario.eofAfterLoginMs !== undefined) {
          setTimeout(() => process.exit(1), scenario.eofAfterLoginMs);
        }
      };
      const sendLoginReply = () => {
        if (scenario.listenLoopback) {
          callbackServer = net.createServer().listen(0, '127.0.0.1', () => {
            const port = callbackServer.address().port;
            fs.writeFileSync(loopbackPortPath, String(port));
            finishLogin((scenario.loginUrl ?? 'http://127.0.0.1:PORT/oauth?state=ok').replace('PORT', String(port)));
          });
        } else {
          finishLogin(scenario.loginMode === 'invalid-url' ? (scenario.loginUrl ?? 'file:///etc/passwd') : (scenario.loginUrl ?? 'http://127.0.0.1:44444/oauth?state=ok'));
        }
      };
      if (scenario.loginReplyDelayMs > 0) setTimeout(sendLoginReply, scenario.loginReplyDelayMs);
      else sendLoginReply();
    } else if (msg.method === 'session.delete') {
      if (scenario.signalDeleteCalled) fs.writeFileSync(deleteCalledPath, 'called');
      if (scenario.deleteMode === 'hang') {
        if (scenario.spawnStubbornChild) spawnStubborn();
        process.on('SIGTERM', () => {});
        return;
      }
      if (callbackServer) { try { callbackServer.close(); } catch {} }
      if (scenario.deleteMode === 'error') {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: scenario.deleteErrorText ?? 'delete refused' } });
      } else if (scenario.deleteMode === 'refused') {
        send({ jsonrpc: '2.0', id: msg.id, result: { success: false, error: scenario.deleteErrorText ?? 'Session file not found for ' + msg.params?.sessionId } });
      } else {
        send({ jsonrpc: '2.0', id: msg.id, result: { success: true } });
      }
    }
  }
});
`;

async function makeSandbox(scenario: FakeScenario, config: { mcp?: unknown; settings?: unknown; configJson?: unknown } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-copilotmcp-test-')));
  const home = join(base, 'home'), copilotHome = join(base, 'copilot'), bin = join(base, 'bin'), state = join(base, 'state');
  await Promise.all([home, copilotHome, bin, state].map(dir => mkdir(dir, { recursive: true })));
  await writeFile(join(state, 'scenario.json'), JSON.stringify(scenario));
  const script = join(state, 'fake-copilot.mjs');
  await writeFile(script, FAKE_SERVER_JS);
  const binary = join(bin, 'copilot');
  await writeFile(binary, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  await chmod(binary, 0o755);
  if (config.mcp !== undefined) await writeFile(join(copilotHome, 'mcp-config.json'), typeof config.mcp === 'string' ? config.mcp : JSON.stringify(config.mcp));
  if (config.settings !== undefined) await writeFile(join(copilotHome, 'settings.json'), typeof config.settings === 'string' ? config.settings : JSON.stringify(config.settings));
  if (config.configJson !== undefined) await writeFile(join(copilotHome, 'config.json'), typeof config.configJson === 'string' ? config.configJson : JSON.stringify(config.configJson));
  const env: NodeJS.ProcessEnv = { HOME: home, COPILOT_HOME: copilotHome, PATH: `${bin}${delimiter}${dirname(process.execPath)}`, FAKE_STATE_DIR: state };
  const calls = async () => (await readFile(join(state, 'calls.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => JSON.parse(line) as Record<string, unknown>);
  const started = async () => (await readFile(join(state, 'started.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const pids = async () => (await readFile(join(state, 'pids.txt'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(Number);
  const cleanup = () => rm(base, { recursive: true, force: true });
  return { base, home, copilotHome, bin, state, binary, env, calls, started, pids, cleanup };
}

const oneRemote = { mcpServers: { docs: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } };

test('Version below 1.0.105, missing, or non-semver returns manual fallback without spawning copilot', async () => {
  assert.equal(isSupportedCopilotVersion('1.0.105'), true);
  assert.equal(isSupportedCopilotVersion('1.0.109'), true);
  const sb = await makeSandbox({}, { mcp: oneRemote });
  try {
    for (const version of [undefined, '', 'unknown', 'v1.0.116', '1.0.104', '1.0.105-rc.1']) {
      const res = await checkCopilotMcp({ home: sb.home, version, binary: sb.binary, env: sb.env });
      assert.deepEqual(res, { fallback: true, reason: 'unsupported-version' }, String(version));
    }
    assert.deepEqual(await sb.calls(), [], 'copilot was never spawned');
  } finally { await sb.cleanup(); }
});

test('Protocol 2, protocol 5, protocol "3" as text, no protocol, and premature EOF return manual fallback without calling session.create, cleaning up process and temp dir', { timeout: 15_000 }, async () => {
  const runtimes: [string, FakeScenario][] = [
    ['protocol 2', { protocolVersion: 2 }], ['protocol 5', { protocolVersion: 5 }], ['protocol "3" as text', { protocolVersion: '3' }],
    ['no protocol', { protocolVersion: 'none' }], ['EOF before connect', { eofBeforeConnect: true }],
  ];
  for (const [label, scenario] of runtimes) {
    const sb = await makeSandbox(scenario, { mcp: oneRemote });
    try {
      const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 200 });
      assert.deepEqual(res, { fallback: true, reason: scenario.eofBeforeConnect ? 'runtime-error' : 'unsupported-protocol' }, label);
      const logged = await sb.calls();
      assert.equal(logged.some(e => e.method === 'session.create'), false, `${label}: no session.create`);
      const spawn = logged.find(e => e.kind === 'spawn');
      assert.ok(spawn, label);
      await assert.rejects(readdir(spawn.cwd as string), { code: 'ENOENT' });
      for (const pid of await sb.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false, `${label}: pid ${pid} stopped`); }
    } finally { await sb.cleanup(); }
  }
});

test('Installed Copilot plugin with unaccounted MCP layouts or unreadable manifest/MCP/config falls back without spawning; skill-only plugin is allowed', { timeout: 15_000 }, async () => {
  const sb = await makeSandbox({ listServers: [{ name: 'docs', status: 'connected' }] }, { mcp: oneRemote });
  try {
    const serverJson = JSON.stringify({ mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } });
    const cases: [string, string, string][] = [
      ['root-mcp', 'mcp.json', serverJson],
      ['github-mcp', '.github/mcp.json', serverJson],
      ['plugin-inline', '.plugin/plugin.json', JSON.stringify({ name: 'p', mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } })],
      ['root-plugin-inline', 'plugin.json', JSON.stringify({ name: 'p', mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } })],
      ['bad-dot-mcp', '.mcp.json', '{corrupt'],
      ['bad-mcp-json', 'mcp.json', '{corrupt'],
      ['bad-manifest', '.plugin/plugin.json', '{corrupt'],
      ['missing-named-mcp', '.claude-plugin/plugin.json', JSON.stringify({ name: 'p', mcpServers: './missing-mcp.json' })],
    ];
    for (const [label, relPath, body] of cases) {
      const pluginDir = join(sb.base, `plugin-${label}`);
      await mkdir(dirname(join(pluginDir, relPath)), { recursive: true });
      await writeFile(join(pluginDir, relPath), body);
      await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [{ name: label, marketplace: 'team', cache_path: pluginDir }] }));
      assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'plugin-mcp' }, label);
    }
    // Non-boolean enabled flags and unknown enabled plugins in settings.json fall back conservatively without spawning.
    const validDir = join(sb.base, 'plugin-valid-flag');
    await mkdir(validDir, { recursive: true });
    await writeFile(join(validDir, '.mcp.json'), serverJson);
    await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [{ name: 'valid', marketplace: 'team', cache_path: validDir, enabled: 'yes' }] }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'plugin-mcp' }, 'non-boolean config enabled');
    await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [] }));
    await writeFile(join(sb.copilotHome, 'settings.json'), JSON.stringify({ enabledPlugins: { 'ghost@team': true } }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'plugin-mcp' }, 'unknown enabled plugin');
    await writeFile(join(sb.copilotHome, 'settings.json'), JSON.stringify({ enabledPlugins: { 'ghost@team': 'yes' } }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'plugin-mcp' }, 'non-boolean enabledPlugins');
    await writeFile(join(sb.copilotHome, 'settings.json'), JSON.stringify({ disabledMcpServers: [] }));
    // Non-array installedPlugins in config.json and corrupt mcp-config.json both fall back without spawning.
    await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: { bad: true } }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'unreadable-config' });
    await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [] }));
    await writeFile(join(sb.copilotHome, 'mcp-config.json'), '{not-json');
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'unreadable-config' });
    await writeFile(join(sb.copilotHome, 'mcp-config.json'), JSON.stringify(oneRemote));
    await writeFile(join(sb.copilotHome, 'settings.json'), JSON.stringify({ disabledMcpServers: 'not-an-array' }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'unreadable-config' });
    await writeFile(join(sb.copilotHome, 'settings.json'), JSON.stringify({ disabledMcpServers: [] }));
    assert.deepEqual(await sb.calls(), [], 'never spawned across all preflight guards');
    // Skill-only plugin with valid .plugin/plugin.json and no MCP servers: check proceeds normally.
    const skillPlugin = join(sb.base, 'plugin-skill-only');
    await mkdir(join(skillPlugin, 'skills/hello'), { recursive: true });
    await mkdir(join(skillPlugin, '.plugin'), { recursive: true });
    await writeFile(join(skillPlugin, '.plugin/plugin.json'), JSON.stringify({ name: 'hello', version: '1.0.0' }));
    await writeFile(join(skillPlugin, 'skills/hello/SKILL.md'), '---\nname: hello\ndescription: hi\n---\n');
    await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [{ name: 'hello', marketplace: 'team', cache_path: skillPlugin }] }));
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { servers: { docs: { is: 'connected' } } });
  } finally { await sb.cleanup(); }
});

test('Effective disabled-server set includes stdio sentinel, hidden/invalid/off/unknown servers and github-mcp-server; none starts and no prompt/send RPC runs; unexpected server triggers delete & fallback', { timeout: 15_000 }, async () => {
  const mcp = {
    mcpServers: {
      plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' },
      sseSrv: { type: 'sse', url: 'http://127.0.0.1:47202/sse' },
      hiddenRemote: { type: 'http', url: 'http://127.0.0.1:47203/mcp' },
      offRemote: { type: 'http', url: 'http://127.0.0.1:47204/mcp' },
      stdioSentinel: { type: 'stdio', command: 'node', args: ['sentinel.js'] },
      stdioEnabled: { type: 'stdio', command: 'node', args: ['local.js'] },
      unknownTransport: { type: 'websocket', url: 'wss://example.com' },
      invalidBroken: null,
    },
  };
  const settings = { disabledMcpServers: ['offRemote', 'stdioSentinel', 'settingsOnlyOff'] };
  const sb = await makeSandbox({
    sessionId: 'sid-iso-1',
    listServers: [{ name: 'plain', status: 'connected' }, { name: 'sseSrv', status: 'connected' }],
  }, { mcp, settings });
  try {
    // Caller attempts to widen with stdioSentinel, offRemote and invented — scope must only narrow eligible targets.
    const scope = await copilotScope(sb.home, sb.copilotHome, ['plain', 'sseSrv', 'stdioSentinel', 'offRemote', 'invented']);
    assert.ok('targets' in scope);
    assert.deepEqual(scope.targets, ['plain', 'sseSrv']);
    for (const mustDisable of ['stdioSentinel', 'stdioEnabled', 'invalidBroken', 'unknownTransport', 'offRemote', 'hiddenRemote', 'settingsOnlyOff', 'github-mcp-server']) {
      assert.ok(scope.disabled.includes(mustDisable), `disabled includes ${mustDisable}`);
    }
    const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', names: ['plain', 'sseSrv', 'stdioSentinel', 'offRemote', 'invented'], binary: sb.binary, env: sb.env });
    assert.deepEqual(res, { servers: { plain: { is: 'connected' }, sseSrv: { is: 'connected' } } });
    const logged = await sb.calls();
    const spawn = logged.find(e => e.kind === 'spawn')!;
    assert.deepEqual(spawn.argv, ['--headless', '--no-auto-update', '--stdio', '--no-auto-login', '--log-level', 'error']);
    assert.deepEqual(spawn.cwdEntries, []);
    await assert.rejects(readdir(spawn.cwd as string), { code: 'ENOENT' });
    const createParams = logged.find(e => e.method === 'session.create')!.params as { mcp: { disabledServers: string[]; envValueMode: string }; permissions: { request: boolean } };
    assert.deepEqual([createParams.permissions.request, createParams.mcp.envValueMode], [false, 'direct']);
    for (const mustDisable of ['stdioSentinel', 'stdioEnabled', 'invalidBroken', 'unknownTransport', 'offRemote', 'hiddenRemote', 'settingsOnlyOff', 'github-mcp-server']) {
      assert.ok(createParams.mcp.disabledServers.includes(mustDisable), `session.create mcp.disabledServers includes ${mustDisable}`);
    }
    assert.deepEqual((await sb.started()).sort(), ['plain', 'sseSrv']);
    assert.equal(logged.some(e => typeof e.method === 'string' && /(prompt|send)/i.test(e.method)), false, 'no prompt or send RPC called');
    const deletes = logged.filter(e => e.method === 'session.delete');
    assert.deepEqual(deletes.map(d => d.params), [{ sessionId: 'sid-iso-1' }]);
  } finally { await sb.cleanup(); }

  // Safety check: runtime lists a server outside targets ∪ disabled → deletes our session and falls back.
  const rogue = await makeSandbox({
    sessionId: 'sid-rogue-1',
    listServers: [{ name: 'docs', status: 'connected' }, { name: 'unexpected-org-server', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    const res = await checkCopilotMcp({ home: rogue.home, version: '1.0.116', binary: rogue.binary, env: rogue.env });
    assert.deepEqual(res, { fallback: true, reason: 'unexpected-server' });
    const deletes = (await rogue.calls()).filter(e => e.method === 'session.delete');
    assert.deepEqual(deletes.map(d => d.params), [{ sessionId: 'sid-rogue-1' }]);
  } finally { await rogue.cleanup(); }
});

test('Maps connected, needs-auth + probe initial/refresh/authenticated, settled session.event (ignoring unrelated sessionId), failed, and unknown', { timeout: 15_000 }, async () => {
  const names = ['srvConnected', 'srvInitial', 'srvExpired', 'srvAuthed', 'srvPendingSettled', 'srvNeedsAuthSettled', 'srvFailed', 'srvUnknown'];
  const mcp = { mcpServers: Object.fromEntries(names.map((n, i) => [n, { type: 'http', url: `http://127.0.0.1:${47210 + i}/mcp` }])) };
  const sb = await makeSandbox({
    sessionId: 'sid-map-1',
    fragmentResponses: true,
    sendServerRequestOnList: true,
    listServers: [
      { name: 'srvConnected', status: 'connected' },
      { name: 'srvInitial', status: 'needs-auth' },
      { name: 'srvExpired', status: 'needs-auth' },
      { name: 'srvAuthed', status: 'needs-auth' },
      { name: 'srvPendingSettled', status: 'pending' },
      { name: 'srvNeedsAuthSettled', status: 'needs-auth' },
      { name: 'srvFailed', status: 'failed', error: 'ECONNREFUSED' },
      { name: 'srvUnknown', status: 'mystery-state' },
    ],
    eventsAfterList: [
      { delayMs: 10, nested: true, sessionId: 'other-session', serverName: 'srvInitial', status: 'connected' },
      { delayMs: 15, nested: false, sessionId: 'other-session', serverName: 'srvPendingSettled', status: 'failed', error: 'wrong-session' },
      { delayMs: 35, nested: true, sessionId: 'sid-map-1', serverName: 'srvPendingSettled', status: 'connected' },
    ],
    eventsOnProbe: {
      srvNeedsAuthSettled: [
        { sessionId: 'other-session', serverName: 'srvNeedsAuthSettled', status: 'failed' },
        { sessionId: 'sid-map-1', serverName: 'srvNeedsAuthSettled', status: 'connected', nested: true },
      ],
    },
    probeByName: {
      srvInitial: { status: 'needs-auth', reason: 'initial' },
      srvExpired: { status: 'needs-auth', reason: 'refresh' },
      srvAuthed: { status: 'authenticated' },
      srvNeedsAuthSettled: { status: 'needs-auth', reason: 'initial' },
    },
  }, { mcp });
  try {
    const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, settleMs: 1000 });
    assert.deepEqual(res, {
      servers: {
        srvConnected: { is: 'connected' },
        srvInitial: { is: 'needs-sign-in' },
        srvExpired: { is: 'expired' },
        srvAuthed: { is: 'connected' },
        srvPendingSettled: { is: 'connected' },
        srvNeedsAuthSettled: { is: 'connected' },
        srvFailed: { is: 'unreachable', note: 'ECONNREFUSED' },
        srvUnknown: { is: 'unread' },
      },
    });
    const logged = await sb.calls();
    assert.equal(logged.some(e => e.kind === 'client-reply' && e.id === 505 && (e.error as Record<string, unknown>).code === -32601), true, 'server request answered -32601');
    const probed = logged.filter(e => e.method === 'session.mcp.oauth.probe').map(e => (e.params as Record<string, unknown>).serverName);
    assert.equal(probed.includes('srvConnected'), false);
    assert.equal(probed.includes('srvFailed'), false);
    assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-map-1' }]);
  } finally { await sb.cleanup(); }
});

test('session.delete failure, protocol 3’s `success: false` and hang are bounded, surface unconfirmed deletion, and leave no orphan process or temp dir', { timeout: 15_000 }, async () => {
  for (const deleteMode of ['error', 'refused', 'hang'] as const) {
    const logs: string[] = [];
    const sb = await makeSandbox({
      sessionId: `sid-del-${deleteMode}`,
      protocolVersion: deleteMode === 'refused' ? 3 : 4,
      listServers: [{ name: 'docs', status: 'connected' }],
      deleteMode,
      spawnStubbornChild: deleteMode === 'hang',
    }, { mcp: oneRemote });
    try {
      const beforeMcp = await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8');
      const startAt = Date.now();
      const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, deleteTimeoutMs: 150, stopGraceMs: 150, log: line => logs.push(line) });
      assert.ok(Date.now() - startAt < 4000, `${deleteMode} bounded`);
      assert.deepEqual(res, { servers: { docs: { is: 'connected' } }, deleteUnconfirmed: true });
      assert.ok(logs.some(line => /deletion could not be confirmed/i.test(line)), `${deleteMode}: logged`);
      const logged = await sb.calls();
      assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: `sid-del-${deleteMode}` }]);
      await assert.rejects(readdir(logged.find(e => e.kind === 'spawn')!.cwd as string), { code: 'ENOENT' });
      for (const pid of await sb.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false, `${deleteMode}: pid ${pid} gone`); }
      assert.equal(await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8'), beforeMcp);

      // The next Check in this home, in this run of the app, sends that id's delete once more before it makes its own session.
      await writeFile(join(sb.state, 'scenario.json'), JSON.stringify({ sessionId: 'sid-next', listServers: [{ name: 'docs', status: 'connected' }] }));
      const again = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 150 });
      assert.deepEqual(again, { servers: { docs: { is: 'connected' } } }, `${deleteMode}: the next Check`);
      const sessionCalls = (await sb.calls()).slice(logged.length).filter(e => /^session\.(create|delete)$/.test(String(e.method)));
      assert.deepEqual(sessionCalls.map(e => [e.method, (e.params as { sessionId?: string } | undefined)?.sessionId]), [
        ['session.delete', `sid-del-${deleteMode}`], ['session.create', undefined], ['session.delete', 'sid-next'],
      ], `${deleteMode}: the old id first, then its own`);
    } finally { await sb.cleanup(); }
  }
});

test('A Check stopped or out of time while an old session’s delete is sent again makes no session', { timeout: 15_000 }, async () => {
  for (const ending of ['stopped', 'timeout'] as const) {
    const sb = await makeSandbox({ protocolVersion: 3, sessionId: 'sid-left', listServers: [{ name: 'docs', status: 'connected' }], deleteMode: 'refused' }, { mcp: oneRemote });
    try {
      const first = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 150 });
      assert.equal(first.deleteUnconfirmed, true, `${ending}: the first Check leaves one`);
      await writeFile(join(sb.state, 'scenario.json'), JSON.stringify({ sessionId: 'sid-new', listServers: [{ name: 'docs', status: 'connected' }], deleteMode: 'hang', signalDeleteCalled: true }));
      const from = (await sb.calls()).length, abort = new AbortController();
      const run = checkCopilotMcp({
        home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 150, deleteTimeoutMs: 5000, ...(ending === 'stopped' ? { signal: abort.signal } : { limitMs: 1500 }),
      });
      if (ending === 'stopped') { await until(async () => !!(await readFile(join(sb.state, 'delete-called.txt'), 'utf8').catch(() => ''))); abort.abort(); }
      assert.deepEqual(await run, { failed: ending });
      assert.deepEqual((await sb.calls()).slice(from).filter(e => /^session\./.test(String(e.method))).map(e => e.method), ['session.delete'], `${ending}: no session.create`);
    } finally { await sb.cleanup(); }
  }
});

test('An unconfirmed delete is sent again only in the Copilot CLI folder it was made in: a folder named as the home itself is not the home’s .copilot', { timeout: 15_000 }, async () => {
  const sb = await makeSandbox({ protocolVersion: 3, sessionId: 'sid-in-home', listServers: [{ name: 'docs', status: 'connected' }], deleteMode: 'refused' }, { mcp: oneRemote });
  try {
    await writeFile(join(sb.home, 'mcp-config.json'), JSON.stringify(oneRemote));
    await mkdir(join(sb.home, '.copilot'));
    await writeFile(join(sb.home, '.copilot', 'mcp-config.json'), JSON.stringify(oneRemote));
    const env = Object.fromEntries(Object.entries(sb.env).filter(([name]) => name !== 'COPILOT_HOME'));
    const inHome = await checkCopilotMcp({ home: sb.home, override: sb.home, version: '1.0.116', binary: sb.binary, env, stopGraceMs: 150 });
    assert.equal(inHome.deleteUnconfirmed, true);
    await writeFile(join(sb.state, 'scenario.json'), JSON.stringify({ sessionId: 'sid-default', listServers: [{ name: 'docs', status: 'connected' }] }));
    const from = (await sb.calls()).length;
    assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env, stopGraceMs: 150 }), { servers: { docs: { is: 'connected' } } });
    const sessionCalls = (await sb.calls()).slice(from).filter(e => /^session\.(create|delete)$/.test(String(e.method)));
    assert.deepEqual(sessionCalls.map(e => [e.method, (e.params as { sessionId?: string } | undefined)?.sessionId]), [['session.create', undefined], ['session.delete', 'sid-default']]);
  } finally { await sb.cleanup(); }
});

test('A reply Copilot CLI gives that can’t be used falls back as unusable-reply, not as an exit or an unexpected server', { timeout: 15_000 }, async () => {
  const cases: [string, FakeScenario, unknown][] = [
    ['session.create without an id', { sessionId: '' }, { fallback: true, reason: 'unusable-reply', deleteUnconfirmed: true }],
    ['session.mcp.list without a servers array', { listReply: { ok: true } }, { fallback: true, reason: 'unusable-reply' }],
    ['session.mcp.list answered with an error', { listReply: 'rpc-error' }, { fallback: true, reason: 'unusable-reply' }],
    ['a server it didn’t expect', { listServers: [{ name: 'stranger', status: 'connected' }] }, { fallback: true, reason: 'unexpected-server' }],
    ['the runtime exiting before connect', { eofBeforeConnect: true }, { fallback: true, reason: 'runtime-error' }],
  ];
  for (const [what, scenario, expected] of cases) {
    const sb = await makeSandbox(scenario, { mcp: oneRemote });
    try {
      assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 150 }), expected, what);
    } finally { await sb.cleanup(); }
  }
});

test('Abort during session.create (Quit simulation) kills process group, cleans temp dir, leaves Copilot files untouched, and surfaces unconfirmed deletion', { timeout: 15_000 }, async () => {
  const logs: string[] = [];
  const sb = await makeSandbox({ hangCreate: true, spawnStubbornChild: true }, { mcp: oneRemote });
  try {
    const beforeMcp = await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8');
    const abort = new AbortController();
    const run = checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, signal: abort.signal, deleteTimeoutMs: 150, stopGraceMs: 150, log: line => logs.push(line) });
    await until(async () => !!(await readFile(join(sb.state, 'create-ready.txt'), 'utf8').catch(() => '')));
    abort.abort();
    const res = await run;
    assert.deepEqual(res, { failed: 'stopped', deleteUnconfirmed: true });
    assert.ok(logs.some(line => /deletion could not be confirmed: session.create did not reply/i.test(line)), logs.join('\n'));
    const logged = await sb.calls();
    assert.deepEqual(logged.filter(e => e.method === 'session.delete'), [], 'never deletes an unknown session');
    await assert.rejects(readdir(logged.find(e => e.kind === 'spawn')!.cwd as string), { code: 'ENOENT' });
    const spawnedPids = await sb.pids();
    assert.ok(spawnedPids.length >= 2, 'recorded both fake runtime and TERM-ignoring child');
    for (const pid of spawnedPids) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false, `pid ${pid} gone`); }
    assert.equal(await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8'), beforeMcp);
  } finally { await sb.cleanup(); }
});

// The made-up home of the real-build measure (2026-12-02): a stdio server that must never start, one needing a sign-in, one that needs none.
const measuredHome = {
  mcpServers: {
    localstub: { type: 'stdio', command: 'node', args: ['stub.js'] },
    oauthy: { type: 'http', url: 'http://127.0.0.1:47202/mcp' },
    plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' },
  },
};
/** session.create's options in each protocol's form, as the app sent them, its working folder aside (the run's own). */
const createdWith = (logged: Record<string, unknown>[]) => {
  const { workingDirectory, ...rest } = logged.find(e => e.method === 'session.create')!.params as Record<string, unknown>;
  assert.equal(typeof workingDirectory, 'string');
  return rest;
};
/** The form each protocol takes, with the servers it is to leave off. */
const form = (protocol: 3 | 4, off: string[]) => (protocol === 3
  ? { disabledMcpServers: off, requestPermission: false, envValueMode: 'direct' }
  : { mcp: { disabledServers: off, envValueMode: 'direct' }, permissions: { request: false } });

test('Check sends each protocol its session form (3 flat, as 1.0.109; 4 nested, as 1.0.113): Needs sign-in and Connected, stdio never started, its session deleted', { timeout: 15_000 }, async () => {
  for (const protocolVersion of [3, 4] as const) {
    const sb = await makeSandbox({
      protocolVersion, sessionId: `sid-check-p${protocolVersion}`,
      listServers: [{ name: 'oauthy', status: 'needs-auth' }, { name: 'plain', status: 'connected' }],
    }, { mcp: measuredHome });
    try {
      const res = await checkCopilotMcp({ home: sb.home, version: '1.0.109', binary: sb.binary, env: sb.env });
      assert.deepEqual(res, { servers: { oauthy: { is: 'needs-sign-in' }, plain: { is: 'connected' } } }, `protocol ${protocolVersion}`);
      const logged = await sb.calls();
      assert.deepEqual(createdWith(logged), form(protocolVersion, ['localstub', 'github-mcp-server']), `protocol ${protocolVersion}`);
      assert.deepEqual((await sb.started()).sort(), ['oauthy', 'plain'], `protocol ${protocolVersion}: localstub never started`);
      assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: `sid-check-p${protocolVersion}` }]);
    } finally { await sb.cleanup(); }
  }
});

test('Sign in ends Signed in on protocol 3 and on protocol 4, each in its own session form, and deletes the session it made', { timeout: 15_000 }, async () => {
  for (const protocolVersion of [3, 4] as const) {
    const sessionId = `sid-sign-p${protocolVersion}`;
    const sb = await makeSandbox({
      protocolVersion, sessionId, listServers: [{ name: 'oauthy', status: 'needs-auth' }],
      eventsAfterOpener: [{ nested: true, sessionId, serverName: 'oauthy', status: 'connected' }],
    }, { mcp: measuredHome });
    try {
      const res = await signinCopilotMcp({
        home: sb.home, version: '1.0.109', serverName: 'oauthy', binary: sb.binary, env: sb.env,
        openUrl: async url => { await writeFile(join(sb.state, 'opener-seen.txt'), url); },
      });
      assert.deepEqual(res, { signedIn: true }, `protocol ${protocolVersion}`);
      const logged = await sb.calls();
      assert.deepEqual(createdWith(logged), form(protocolVersion, ['localstub', 'plain', 'github-mcp-server']));
      assert.deepEqual(await sb.started(), ['oauthy']);
      assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId }]);
    } finally { await sb.cleanup(); }
  }
});

test('Every session id Copilot CLI gives is deleted: one answered just after Stop, one just before; a runtime that exits ends the wait at once, said in the log', { timeout: 15_000 }, async () => {
  const deletesOf = async (sb: Awaited<ReturnType<typeof makeSandbox>>) => (await sb.calls()).filter(e => e.method === 'session.delete').map(e => e.params);
  const ready = (sb: Awaited<ReturnType<typeof makeSandbox>>, file: string) => until(async () => !!(await readFile(join(sb.state, file), 'utf8').catch(() => '')));

  // 1. Stop while session.create is unanswered, its reply coming after: that id is deleted, and the deletion counts.
  const late = await makeSandbox({ protocolVersion: 3, sessionId: 'sid-after-stop', holdCreate: true }, { mcp: oneRemote });
  try {
    const abort = new AbortController(), logs: string[] = [];
    const run = checkCopilotMcp({
      home: late.home, version: '1.0.109', binary: late.binary, env: late.env, signal: abort.signal, deleteTimeoutMs: 3000, stopGraceMs: 150, log: line => logs.push(line),
    });
    await ready(late, 'create-ready.txt');
    abort.abort();
    await writeFile(join(late.state, 'create-release.txt'), 'reply');
    assert.deepEqual(await run, { failed: 'stopped' });
    assert.deepEqual(await deletesOf(late), [{ sessionId: 'sid-after-stop' }]);
    assert.deepEqual(logs, []);
  } finally { await late.cleanup(); }

  // 2. Stop just after session.create answered: that id is deleted.
  const after = await makeSandbox({ protocolVersion: 4, sessionId: 'sid-before-stop', hangAfterCreate: true }, { mcp: oneRemote });
  try {
    const abort = new AbortController();
    const run = checkCopilotMcp({ home: after.home, version: '1.0.113', binary: after.binary, env: after.env, signal: abort.signal, stopGraceMs: 150 });
    await ready(after, 'create-replied.txt');
    abort.abort();
    assert.deepEqual(await run, { failed: 'stopped' });
    assert.deepEqual(await deletesOf(after), [{ sessionId: 'sid-before-stop' }]);
  } finally { await after.cleanup(); }

  // 3. Stop while session.create is unanswered, then the runtime exits: the wait ends at once, and the log says why.
  const gone = await makeSandbox({ protocolVersion: 4, holdCreate: true }, { mcp: oneRemote });
  try {
    const abort = new AbortController(), logs: string[] = [];
    const run = checkCopilotMcp({
      home: gone.home, version: '1.0.113', binary: gone.binary, env: gone.env, signal: abort.signal, deleteTimeoutMs: 8000, stopGraceMs: 150, log: line => logs.push(line),
    });
    await ready(gone, 'create-ready.txt');
    const startAt = Date.now();
    abort.abort();
    await writeFile(join(gone.state, 'create-release.txt'), 'exit');
    assert.deepEqual(await run, { failed: 'stopped', deleteUnconfirmed: true });
    assert.ok(Date.now() - startAt < 4000, 'the runtime’s exit ended the wait');
    assert.deepEqual(logs, ['Copilot CLI MCP session deletion could not be confirmed: runtime exited before session.create replied']);
    assert.deepEqual(await deletesOf(gone), []);
  } finally { await gone.cleanup(); }

  // 4. Stop while session.create is unanswered, its reply coming after with no id: said as it is when the reply comes before Stop.
  const blank = await makeSandbox({ protocolVersion: 3, sessionId: '', holdCreate: true }, { mcp: oneRemote });
  try {
    const abort = new AbortController(), logs: string[] = [];
    const run = checkCopilotMcp({
      home: blank.home, version: '1.0.109', binary: blank.binary, env: blank.env, signal: abort.signal, deleteTimeoutMs: 3000, stopGraceMs: 150, log: line => logs.push(line),
    });
    await ready(blank, 'create-ready.txt');
    abort.abort();
    await writeFile(join(blank.state, 'create-release.txt'), 'reply');
    assert.deepEqual(await run, { failed: 'stopped', deleteUnconfirmed: true });
    assert.deepEqual(logs, ['Copilot CLI MCP session deletion could not be confirmed: session.create returned no sessionId']);
    assert.deepEqual(await deletesOf(blank), []);
  } finally { await blank.cleanup(); }
});

test('Coalesced session.event frames with session.create and session.mcp.list preserve connected and needs-auth transitions', { timeout: 15_000 }, async () => {
  const mcp = {
    mcpServers: {
      earlyConnected: { type: 'http', url: 'http://127.0.0.1:47221/mcp' },
      listToNeedsAuth: { type: 'http', url: 'http://127.0.0.1:47222/mcp' },
      listToConnected: { type: 'http', url: 'http://127.0.0.1:47223/mcp' },
    },
  };
  const sb = await makeSandbox({
    sessionId: 'sid-coal-1',
    coalescedWithCreate: [
      { nested: true, sessionId: 'other-session', serverName: 'earlyConnected', status: 'failed', error: 'wrong-session' },
      { nested: true, sessionId: 'sid-coal-1', serverName: 'earlyConnected', status: 'connected' },
    ],
    listServers: [
      { name: 'earlyConnected', status: 'pending' },
      { name: 'listToNeedsAuth', status: 'pending' },
      { name: 'listToConnected', status: 'pending' },
    ],
    coalescedWithList: [
      { nested: false, sessionId: 'sid-coal-1', serverName: 'listToNeedsAuth', status: 'needs-auth' },
      { nested: true, sessionId: 'sid-coal-1', serverName: 'listToConnected', status: 'connected' },
    ],
    probeByName: {
      listToNeedsAuth: { status: 'needs-auth', reason: 'refresh' },
    },
  }, { mcp });
  try {
    const startAt = Date.now();
    const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, settleMs: 2500 });
    assert.ok(Date.now() - startAt < 2000, 'did not stall waiting on settleMs after coalesced events');
    assert.deepEqual(res, {
      servers: {
        earlyConnected: { is: 'connected' },
        listToNeedsAuth: { is: 'expired' },
        listToConnected: { is: 'connected' },
      },
    });
    const probed = (await sb.calls()).filter(e => e.method === 'session.mcp.oauth.probe').map(e => (e.params as Record<string, unknown>).serverName);
    assert.deepEqual(probed, ['listToNeedsAuth']);
  } finally { await sb.cleanup(); }
});

test('Abort and overall run deadline during settling return stopped/timeout while still running session.delete, distinct from settle window expiry', { timeout: 15_000 }, async t => {
  // 1. Caller abort during pending settle returns { failed: 'stopped' } and still deletes our session.
  const sbAbort = await makeSandbox({
    sessionId: 'sid-settle-abort',
    listServers: [{ name: 'docs', status: 'pending' }],
    signalListSent: true,
  }, { mcp: oneRemote });
  try {
    const abort = new AbortController();
    const run = checkCopilotMcp({ home: sbAbort.home, version: '1.0.116', binary: sbAbort.binary, env: sbAbort.env, signal: abort.signal, settleMs: 5000, limitMs: 10_000 });
    await until(async () => !!(await readFile(join(sbAbort.state, 'list-ready.txt'), 'utf8').catch(() => '')));
    abort.abort();
    assert.deepEqual(await run, { failed: 'stopped' });
    const logged = await sbAbort.calls();
    assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-settle-abort' }]);
    await assert.rejects(readdir(logged.find(e => e.kind === 'spawn')!.cwd as string), { code: 'ENOENT' });
  } finally { await sbAbort.cleanup(); }

  // 2. Overall limitMs expiring during settling returns { failed: 'timeout' } and still deletes our session.
  const sbTimeout = await makeSandbox({
    sessionId: 'sid-settle-timeout',
    listServers: [{ name: 'docs', status: 'pending' }],
    signalListSent: true,
  }, { mcp: oneRemote });
  try {
    const deadline = new AbortController();
    const listenSpy = t.mock.method(deadline.signal, 'addEventListener');
    const timeoutSpy = t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
    const settling = async () => !!(await readFile(join(sbTimeout.state, 'list-ready.txt'), 'utf8').catch(() => ''))
      && listenSpy.mock.calls.filter(c => c.arguments[0] === 'abort').length > (await sbTimeout.calls()).filter(e => e.kind === 'rpc').length;
    let res: Awaited<ReturnType<typeof checkCopilotMcp>>;
    let run: ReturnType<typeof checkCopilotMcp> | undefined;
    try {
      run = checkCopilotMcp({ home: sbTimeout.home, version: '1.0.116', binary: sbTimeout.binary, env: sbTimeout.env, settleMs: 30_000, limitMs: 10_000 });
      await until(settling);
      assert.equal(await settling(), true, 'entered settling before deadline expired');
      deadline.abort();
      res = await run;
    } finally {
      deadline.abort();
      await run?.catch(() => undefined);
      timeoutSpy.mock.restore();
    }
    assert.equal(timeoutSpy.mock.callCount(), 1);
    const passedLimit = timeoutSpy.mock.calls[0]!.arguments[0] as number;
    assert.ok(passedLimit > 0 && passedLimit <= 10_000, `expected bounded limitMs, got ${passedLimit}`);
    assert.deepEqual(res, { failed: 'timeout' });
    const deletes = (await sbTimeout.calls()).filter(e => e.method === 'session.delete');
    assert.deepEqual(deletes.map(d => d.params), [{ sessionId: 'sid-settle-timeout' }]);
  } finally { await sbTimeout.cleanup(); }

  // 3. Settle window expiring while overall run still has budget maps pending target to unread.
  const sbUnread = await makeSandbox({
    sessionId: 'sid-settle-unread',
    listServers: [{ name: 'docs', status: 'pending' }],
  }, { mcp: oneRemote });
  try {
    const res = await checkCopilotMcp({ home: sbUnread.home, version: '1.0.116', binary: sbUnread.binary, env: sbUnread.env, settleMs: 60, limitMs: 5000 });
    assert.deepEqual(res, { servers: { docs: { is: 'unread' } } });
  } finally { await sbUnread.cleanup(); }
});

// ---------- Copilot CLI OAuth Sign in (SIGNIN-6) ----------

const portFree = (port: number) => new Promise<boolean>(done => {
  const probe = createServer().once('error', () => done(false)).listen(port, '127.0.0.1', () => probe.close(() => done(true)));
});

test('createRpcClient.onClose wakes registered listeners on stream EOF and invokes immediately once closed', async () => {
  const input = new PassThrough(), output = new PassThrough();
  const rpc = createRpcClient(input, output);
  const reasons: string[] = [];
  const offRemoved = rpc.onClose(e => reasons.push(`removed:${e.message}`));
  const closed = new Promise<void>(done => { rpc.onClose(e => { reasons.push(e.message); done(); }); });
  offRemoved();
  input.end();
  await closed;
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /closed/i);
  let late = '';
  rpc.onClose(e => { late = e.message; });
  assert.match(late, /closed/i);
});

test('signinCopilotMcp isolates single target, ignores creation-time replay and wrong session/server/needs-auth events, invokes opener once, and frees loopback callback port', { timeout: 15_000 }, async () => {
  const mcp = {
    mcpServers: {
      docs: { type: 'http', url: 'http://127.0.0.1:47201/mcp' },
      otherRemote: { type: 'http', url: 'http://127.0.0.1:47202/mcp' },
      stdioLocal: { type: 'stdio', command: 'node', args: ['s.js'] },
      offRemote: { type: 'http', url: 'http://127.0.0.1:47203/mcp' },
    },
  };
  const sb = await makeSandbox({
    sessionId: 'sid-login-1',
    listenLoopback: true,
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    // Creation-time connected event must NOT be replayed into the live-only login subscription.
    coalescedWithCreate: [{ nested: true, sessionId: 'sid-login-1', serverName: 'docs', status: 'connected' }],
    // Wrong session, wrong server name, and needs-auth must all be ignored.
    eventsOnLogin: [
      { delayMs: 10, nested: true, sessionId: 'other-session', serverName: 'docs', status: 'connected' },
      { delayMs: 15, nested: false, sessionId: 'sid-login-1', serverName: 'otherRemote', status: 'connected' },
      { delayMs: 20, nested: true, sessionId: 'sid-login-1', serverName: 'docs', status: 'needs-auth' },
    ],
    // Real live connected arrives only after the opener has been observed.
    eventsAfterOpener: [{ nested: false, sessionId: 'sid-login-1', serverName: 'docs', status: 'connected' }],
  }, { mcp, settings: { disabledMcpServers: ['offRemote'] } });
  try {
    const opened: string[] = [], logs: string[] = [];
    const res = await signinCopilotMcp({
      home: sb.home,
      version: '1.0.116',
      serverName: 'docs',
      binary: sb.binary,
      env: sb.env,
      openUrl: async url => {
        opened.push(url);
        await writeFile(join(sb.state, 'opener-seen.txt'), url);
      },
      log: line => logs.push(line),
    });
    assert.deepEqual(res, { signedIn: true });
    assert.equal(opened.length, 1);
    const port = Number(await readFile(join(sb.state, 'loopback-port.txt'), 'utf8'));
    assert.equal(opened[0], `http://127.0.0.1:${port}/oauth?state=ok`);
    assert.equal(JSON.stringify(res).includes('127.0.0.1'), false);
    assert.equal(logs.join('\n').includes('127.0.0.1'), false);
    const logged = await sb.calls();
    const disabled = (logged.find(e => e.method === 'session.create')!.params as { mcp: { disabledServers: string[] } }).mcp.disabledServers;
    for (const mustDisable of ['otherRemote', 'stdioLocal', 'offRemote', 'github-mcp-server']) {
      assert.ok(disabled.includes(mustDisable), `disabled includes ${mustDisable}`);
    }
    assert.deepEqual(await sb.started(), ['docs']);
    const loginCall = logged.find(e => e.method === 'session.mcp.oauth.login')!.params as Record<string, unknown>;
    assert.equal(loginCall.sessionId, 'sid-login-1');
    assert.equal(loginCall.serverName, 'docs');
    assert.equal(typeof loginCall.clientName, 'string');
    assert.ok((loginCall.clientName as string).length > 0);
    assert.equal(typeof loginCall.callbackSuccessMessage, 'string');
    assert.ok((loginCall.callbackSuccessMessage as string).length > 0);
    assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-login-1' }]);
    await until(async () => await portFree(port));
    assert.equal(await portFree(port), true, 'loopback callback port can be rebound after cleanup');
    for (const pid of await sb.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
  } finally { await sb.cleanup(); }
});

test('signinCopilotMcp latches live connected arriving before login reply or while opener is pending (observing late opener rejection), while still requiring a valid login reply', { timeout: 15_000 }, async () => {
  // 1. Live connected arrives before oauth.login replies: still validates reply, invokes opener once, and succeeds.
  const sbBefore = await makeSandbox({
    sessionId: 'sid-early-1',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginUrl: 'https://auth.example.com/oauth?cb=http%3A%2F%2F127.0.0.1%3A9999',
    eventsBeforeLoginReply: [{ nested: true, sessionId: 'sid-early-1', serverName: 'docs', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbBefore.home, version: '1.0.116', serverName: 'docs', binary: sbBefore.binary, env: sbBefore.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.deepEqual(res, { signedIn: true });
    assert.deepEqual(opened, ['https://auth.example.com/oauth?cb=http%3A%2F%2F127.0.0.1%3A9999']);
  } finally { await sbBefore.cleanup(); }

  // 2. Live connected arrives before an invalid login reply: invalid reply still fails and opener is not called.
  const sbBadReply = await makeSandbox({
    sessionId: 'sid-early-bad',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginMode: 'invalid-url',
    loginUrl: 'javascript:alert(1)',
    eventsBeforeLoginReply: [{ nested: true, sessionId: 'sid-early-bad', serverName: 'docs', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbBadReply.home, version: '1.0.116', serverName: 'docs', binary: sbBadReply.binary, env: sbBadReply.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.ok('unfinished' in res);
    assert.deepEqual(opened, []);
  } finally { await sbBadReply.cleanup(); }

  // 3. Live connected arrives while openUrl is still pending; late rejection of openUrl is observed without unhandled rejection.
  const sbPendingOpen = await makeSandbox({
    sessionId: 'sid-pending-open',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    eventsAfterOpener: [{ nested: true, sessionId: 'sid-pending-open', serverName: 'docs', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    let rejectOpener!: (err: Error) => void;
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbPendingOpen.home, version: '1.0.116', serverName: 'docs', binary: sbPendingOpen.binary, env: sbPendingOpen.env,
      openUrl: url => {
        opened.push(url);
        void writeFile(join(sbPendingOpen.state, 'opener-seen.txt'), 'seen');
        return new Promise<void>((_, reject) => { rejectOpener = reject; });
      },
    });
    assert.deepEqual(res, { signedIn: true });
    assert.equal(opened.length, 1);
    rejectOpener(new Error(`late opener failure ${opened[0]}`));
    await new Promise(r => setTimeout(r, 30));
  } finally { await sbPendingOpen.cleanup(); }
});

test('signinCopilotMcp rejects invalid URLs, handles opener/RPC/failed-event/EOF errors promptly, and leaks zero URL into results or logs', { timeout: 15_000 }, async () => {
  const secretUrl = 'http://127.0.0.1:44444/oauth?token=LEAK_SENTINEL_999';
  const assertNoLeak = (label: string, res: unknown, logs: string[]) => {
    assert.equal(JSON.stringify(res).includes('LEAK_SENTINEL_999'), false, `${label}: result contains no URL`);
    assert.equal(JSON.stringify(res).includes('http://127.0.0.1:44444'), false, `${label}: result contains no URL host`);
    assert.equal(logs.join('\n').includes('LEAK_SENTINEL_999'), false, `${label}: logs contain no URL`);
    assert.equal(logs.join('\n').includes('http://127.0.0.1:44444'), false, `${label}: logs contain no URL host`);
  };

  // Invalid URLs (non-http/https, relative, empty) never call opener.
  for (const badUrl of ['file:///etc/passwd', 'javascript:alert(1)', '/relative/path', '']) {
    const sb = await makeSandbox({
      sessionId: 'sid-bad-url', listServers: [{ name: 'docs', status: 'needs-auth' }], loginMode: 'invalid-url', loginUrl: badUrl,
    }, { mcp: oneRemote });
    try {
      const opened: string[] = [], logs: string[] = [];
      const res = await signinCopilotMcp({
        home: sb.home, version: '1.0.116', serverName: 'docs', binary: sb.binary, env: sb.env,
        openUrl: async url => { opened.push(url); }, log: line => logs.push(line),
      });
      assert.ok('unfinished' in res, badUrl);
      assert.deepEqual(opened, [], badUrl);
      assert.equal(JSON.stringify(res).includes(badUrl || 'file://'), false);
    } finally { await sb.cleanup(); }
  }

  // Opener rejection + delete error echoing URL + stderr echoing URL.
  const sbOpener = await makeSandbox({
    sessionId: 'sid-opener-fail', listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginUrl: secretUrl, stderrOnLogin: `stderr echoed ${secretUrl}`, deleteMode: 'error', deleteErrorText: `delete echoed ${secretUrl}`,
  }, { mcp: oneRemote });
  try {
    const logs: string[] = [];
    const res = await signinCopilotMcp({
      home: sbOpener.home, version: '1.0.116', serverName: 'docs', binary: sbOpener.binary, env: sbOpener.env,
      openUrl: async url => { throw new Error(`xdg-open failed for ${url}`); }, log: line => logs.push(line),
    });
    assert.ok('unfinished' in res);
    assert.equal(res.deleteUnconfirmed, true);
    assert.ok(logs.some(line => /deletion could not be confirmed/i.test(line)));
    assertNoLeak('opener-reject', res, logs);
  } finally { await sbOpener.cleanup(); }

  // RPC error on oauth.login echoing URL + stderr echoing URL.
  const sbRpc = await makeSandbox({
    sessionId: 'sid-rpc-fail', listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginMode: 'rpc-error', loginErrorText: `rpc failed for ${secretUrl}`, stderrOnLogin: `stderr ${secretUrl}`,
  }, { mcp: oneRemote });
  try {
    const logs: string[] = [];
    const res = await signinCopilotMcp({
      home: sbRpc.home, version: '1.0.116', serverName: 'docs', binary: sbRpc.binary, env: sbRpc.env,
      openUrl: async () => undefined, log: line => logs.push(line),
    });
    assert.ok('unfinished' in res);
    assertNoLeak('rpc-error', res, logs);
  } finally { await sbRpc.cleanup(); }

  // Matched failed status event echoing URL.
  const sbFailedEv = await makeSandbox({
    sessionId: 'sid-failed-ev', listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginUrl: secretUrl, stderrOnLogin: `stderr ${secretUrl}`,
    eventsAfterOpener: [{ nested: true, sessionId: 'sid-failed-ev', serverName: 'docs', status: 'failed', error: `denied at ${secretUrl}` }],
  }, { mcp: oneRemote });
  try {
    const logs: string[] = [];
    const res = await signinCopilotMcp({
      home: sbFailedEv.home, version: '1.0.116', serverName: 'docs', binary: sbFailedEv.binary, env: sbFailedEv.env,
      openUrl: async () => { await writeFile(join(sbFailedEv.state, 'opener-seen.txt'), 'seen'); }, log: line => logs.push(line),
    });
    assert.ok('unfinished' in res);
    assertNoLeak('failed-event', res, logs);
  } finally { await sbFailedEv.cleanup(); }

  // EOF / exit while waiting wakes immediately via RPC onClose and leaks no URL.
  const sbEof = await makeSandbox({
    sessionId: 'sid-eof', listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginUrl: secretUrl, stderrOnLogin: `stderr ${secretUrl}`, eofAfterLoginMs: 60,
  }, { mcp: oneRemote });
  try {
    const logs: string[] = [], startAt = Date.now();
    const res = await signinCopilotMcp({
      home: sbEof.home, version: '1.0.116', serverName: 'docs', binary: sbEof.binary, env: sbEof.env,
      limitMs: 10_000, openUrl: async () => undefined, log: line => logs.push(line),
    });
    assert.ok(Date.now() - startAt < 4000, 'EOF woke event wait promptly');
    assert.ok('unfinished' in res);
    assert.equal(res.deleteUnconfirmed, true);
    assertNoLeak('eof-waiting', res, logs);
  } finally { await sbEof.cleanup(); }
});

test('signinCopilotMcp enforces version, scope, empty-target, protocol and runtime-list guards before oauth.login', { timeout: 15_000 }, async () => {
  // 1. Empty target set (stdio/missing server) refuses before spawning.
  const sbEmpty = await makeSandbox({}, { mcp: { mcpServers: { local: { type: 'stdio', command: 'node', args: ['a.js'] } } } });
  try {
    const res = await signinCopilotMcp({
      home: sbEmpty.home, version: '1.0.116', serverName: 'local', binary: sbEmpty.binary, env: sbEmpty.env, openUrl: async () => undefined,
    });
    assert.deepEqual(res, { failed: 'ineligible' });
    assert.deepEqual(await sbEmpty.calls(), []);
  } finally { await sbEmpty.cleanup(); }

  // 2. A protocol other than 3 and 4 falls back without calling session.create.
  for (const protocolVersion of [2, 5]) {
    const sbOther = await makeSandbox({ protocolVersion }, { mcp: oneRemote });
    try {
      const res = await signinCopilotMcp({
        home: sbOther.home, version: '1.0.116', serverName: 'docs', binary: sbOther.binary, env: sbOther.env, openUrl: async () => undefined,
      });
      assert.deepEqual(res, { fallback: true, reason: 'unsupported-protocol' }, `protocol ${protocolVersion}`);
      assert.equal((await sbOther.calls()).some(e => e.method === 'session.create'), false);
    } finally { await sbOther.cleanup(); }
  }

  // 3. Unexpected server in session.mcp.list falls back, deletes session, and never calls oauth.login or opener.
  const sbRogue = await makeSandbox({
    sessionId: 'sid-rogue-login',
    listServers: [{ name: 'docs', status: 'needs-auth' }, { name: 'org-surprise', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbRogue.home, version: '1.0.116', serverName: 'docs', binary: sbRogue.binary, env: sbRogue.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.deepEqual(res, { fallback: true, reason: 'unexpected-server' });
    assert.deepEqual(opened, []);
    const logged = await sbRogue.calls();
    assert.equal(logged.some(e => e.method === 'session.mcp.oauth.login'), false);
    assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-rogue-login' }]);
  } finally { await sbRogue.cleanup(); }
});

test('signinCopilotMcp handles browser denial timeout, Stop during create, Stop during waiting/opening, and Quit with delete hanging while freeing callback port', { timeout: 20_000 }, async t => {
  // 1. Browser denial (only needs-auth, no connected) resolves at limitMs with session.delete and freed callback port.
  const sbTimeout = await makeSandbox({
    sessionId: 'sid-login-timeout', listenLoopback: true, listServers: [{ name: 'docs', status: 'needs-auth' }],
    eventsOnLogin: [{ delayMs: 20, nested: true, sessionId: 'sid-login-timeout', serverName: 'docs', status: 'needs-auth' }],
    barrierAfterLoginEvents: 506,
  }, { mcp: oneRemote });
  try {
    const deadline = new AbortController();
    const listenSpy = t.mock.method(deadline.signal, 'addEventListener');
    const unlistenSpy = t.mock.method(deadline.signal, 'removeEventListener');
    const timeoutSpy = t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
    const opened: string[] = [];
    let settled = false;
    const waiting = async () => {
      if (settled || opened.length !== 1) return false;
      const portText = await readFile(join(sbTimeout.state, 'loopback-port.txt'), 'utf8').catch(() => '');
      if (!portText) return false;
      const logged = await sbTimeout.calls();
      if (!logged.some(e => e.kind === 'client-reply' && e.id === 506 && (e.error as Record<string, unknown> | undefined)?.code === -32601)) return false;
      const rpcCount = logged.filter(e => e.kind === 'rpc').length;
      const abortAdds = listenSpy.mock.calls.filter(c => c.arguments[0] === 'abort').length;
      const abortRemoves = unlistenSpy.mock.calls.filter(c => c.arguments[0] === 'abort').length;
      return abortAdds > rpcCount && abortAdds > abortRemoves;
    };
    let port = 0;
    let res: Awaited<ReturnType<typeof signinCopilotMcp>>;
    let run: ReturnType<typeof signinCopilotMcp> | undefined;
    try {
      run = signinCopilotMcp({
        home: sbTimeout.home, version: '1.0.116', serverName: 'docs', binary: sbTimeout.binary, env: sbTimeout.env,
        limitMs: 10_000, openUrl: async url => { opened.push(url); },
      });
      void run.then(() => { settled = true; }, () => { settled = true; });
      await until(async () => settled || await waiting(), 400);
      if (settled) assert.fail(`settled before deadline: ${JSON.stringify(await run)}`);
      assert.equal(await waiting(), true, 'observed needs-auth and waited on deadline after openUrl');
      port = Number(await readFile(join(sbTimeout.state, 'loopback-port.txt'), 'utf8'));
      assert.deepEqual(opened, [`http://127.0.0.1:${port}/oauth?state=ok`]);
      assert.equal(await portFree(port), false, 'loopback callback port held before timeout');
      const beforeAbort = await sbTimeout.calls();
      assert.deepEqual(
        beforeAbort.filter(e => e.kind === 'event-sent').map(({ sessionId, serverName, status }) => ({ sessionId, serverName, status })),
        [{ sessionId: 'sid-login-timeout', serverName: 'docs', status: 'needs-auth' }],
      );
      deadline.abort();
      res = await run;
    } finally {
      deadline.abort();
      await run?.catch(() => undefined);
      timeoutSpy.mock.restore();
    }
    assert.equal(timeoutSpy.mock.callCount(), 1);
    const passedLimit = timeoutSpy.mock.calls[0]!.arguments[0] as number;
    assert.ok(passedLimit > 0 && passedLimit <= 10_000, `expected bounded limitMs, got ${passedLimit}`);
    assert.deepEqual(res, { failed: 'timeout' });
    assert.deepEqual((await sbTimeout.calls()).filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-login-timeout' }]);
    await until(async () => await portFree(port));
    assert.equal(await portFree(port), true);
  } finally { await sbTimeout.cleanup(); }

  // 2. Stop during session.create logs unconfirmed deletion, sends no session.delete, kills stubborn child, leaves Copilot files untouched.
  const sbCreateStop = await makeSandbox({ hangCreate: true, spawnStubbornChild: true }, { mcp: oneRemote });
  try {
    const beforeMcp = await readFile(join(sbCreateStop.copilotHome, 'mcp-config.json'), 'utf8');
    const logs: string[] = [], abort = new AbortController();
    const run = signinCopilotMcp({
      home: sbCreateStop.home, version: '1.0.116', serverName: 'docs', binary: sbCreateStop.binary, env: sbCreateStop.env,
      signal: abort.signal, stopGraceMs: 150, openUrl: async () => undefined, log: line => logs.push(line),
    });
    await until(async () => !!(await readFile(join(sbCreateStop.state, 'create-ready.txt'), 'utf8').catch(() => '')));
    abort.abort();
    assert.deepEqual(await run, { failed: 'stopped', deleteUnconfirmed: true });
    assert.ok(logs.some(line => /deletion could not be confirmed/i.test(line)));
    assert.deepEqual((await sbCreateStop.calls()).filter(e => e.method === 'session.delete'), []);
    for (const pid of await sbCreateStop.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    assert.equal(await readFile(join(sbCreateStop.copilotHome, 'mcp-config.json'), 'utf8'), beforeMcp);
  } finally { await sbCreateStop.cleanup(); }

  // 3. Stop while opener is pending still attempts bounded session.delete, frees loopback port, and observes late opener rejection.
  const sbOpenStop = await makeSandbox({
    sessionId: 'sid-open-stop', listenLoopback: true, listServers: [{ name: 'docs', status: 'needs-auth' }], signalLoginSent: true,
  }, { mcp: oneRemote });
  try {
    const abort = new AbortController();
    let rejectOpener!: (err: Error) => void, openerCalled = false;
    const run = signinCopilotMcp({
      home: sbOpenStop.home, version: '1.0.116', serverName: 'docs', binary: sbOpenStop.binary, env: sbOpenStop.env,
      signal: abort.signal, stopGraceMs: 150,
      openUrl: () => { openerCalled = true; return new Promise<void>((_, reject) => { rejectOpener = reject; }); },
    });
    await until(async () => openerCalled);
    const port = Number(await readFile(join(sbOpenStop.state, 'loopback-port.txt'), 'utf8'));
    assert.equal(await portFree(port), false, 'loopback callback port held while waiting');
    abort.abort();
    assert.deepEqual(await run, { failed: 'stopped' });
    assert.deepEqual((await sbOpenStop.calls()).filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-open-stop' }]);
    await until(async () => await portFree(port));
    assert.equal(await portFree(port), true);
    rejectOpener(new Error('late opener reject after Stop'));
    await new Promise(r => setTimeout(r, 30));
  } finally { await sbOpenStop.cleanup(); }

  // 4. Quit / Stop with session.delete hanging: bounded delete timeout + group kill + temp dir gone + callback port freed + files untouched.
  const sbDelHang = await makeSandbox({
    sessionId: 'sid-del-hang', listenLoopback: true, listServers: [{ name: 'docs', status: 'needs-auth' }],
    deleteMode: 'hang', spawnStubbornChild: true, signalLoginSent: true,
  }, { mcp: oneRemote });
  try {
    const beforeMcp = await readFile(join(sbDelHang.copilotHome, 'mcp-config.json'), 'utf8');
    const logs: string[] = [], abort = new AbortController();
    const run = signinCopilotMcp({
      home: sbDelHang.home, version: '1.0.116', serverName: 'docs', binary: sbDelHang.binary, env: sbDelHang.env,
      signal: abort.signal, deleteTimeoutMs: 150, stopGraceMs: 150, openUrl: async () => undefined, log: line => logs.push(line),
    });
    await until(async () => !!(await readFile(join(sbDelHang.state, 'login-ready.txt'), 'utf8').catch(() => '')));
    const port = Number(await readFile(join(sbDelHang.state, 'loopback-port.txt'), 'utf8'));
    const startAt = Date.now();
    abort.abort();
    assert.deepEqual(await run, { failed: 'stopped', deleteUnconfirmed: true });
    assert.ok(Date.now() - startAt < 4000, 'bounded cleanup on hanging session.delete');
    assert.ok(logs.some(line => /deletion could not be confirmed/i.test(line)));
    const logged = await sbDelHang.calls();
    assert.deepEqual(logged.filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-del-hang' }]);
    await assert.rejects(readdir(logged.find(e => e.kind === 'spawn')!.cwd as string), { code: 'ENOENT' });
    for (const pid of await sbDelHang.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    await until(async () => await portFree(port));
    assert.equal(await portFree(port), true, 'callback port rebound after hanging delete cleanup');
    assert.equal(await readFile(join(sbDelHang.copilotHome, 'mcp-config.json'), 'utf8'), beforeMcp);
  } finally { await sbDelHang.cleanup(); }
});

test('signinCopilotMcp settles pending oauth.login promptly on matched early failed event and never invokes openUrl', { timeout: 15_000 }, async () => {
  // 1. Matched failed event before a withheld oauth.login reply settles promptly (not timeout) without calling openUrl.
  const sbHang = await makeSandbox({
    sessionId: 'sid-fail-hang',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginMode: 'hang',
    eventsBeforeLoginReply: [{ nested: true, sessionId: 'sid-fail-hang', serverName: 'docs', status: 'failed', error: 'oauth denied' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [], startAt = Date.now();
    const res = await signinCopilotMcp({
      home: sbHang.home, version: '1.0.116', serverName: 'docs', binary: sbHang.binary, env: sbHang.env,
      limitMs: 3000, openUrl: async url => { opened.push(url); },
    });
    assert.ok(Date.now() - startAt < 2000, 'settled promptly instead of waiting for limitMs');
    assert.ok('unfinished' in res, `expected unfinished, got ${JSON.stringify(res)}`);
    assert.deepEqual(opened, []);
    const deletes = (await sbHang.calls()).filter(e => e.method === 'session.delete');
    assert.deepEqual(deletes.map(d => d.params), [{ sessionId: 'sid-fail-hang' }]);
  } finally { await sbHang.cleanup(); }

  // 2. Matched failed event followed by a delayed valid oauth.login reply settles without ever calling openUrl.
  const sbDelayed = await makeSandbox({
    sessionId: 'sid-fail-delayed',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginReplyDelayMs: 60,
    loginUrl: 'https://auth.example.com/oauth?state=delayed',
    eventsBeforeLoginReply: [{ nested: true, sessionId: 'sid-fail-delayed', serverName: 'docs', status: 'failed', error: 'oauth denied' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbDelayed.home, version: '1.0.116', serverName: 'docs', binary: sbDelayed.binary, env: sbDelayed.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.ok('unfinished' in res);
    assert.deepEqual(opened, []);
  } finally { await sbDelayed.cleanup(); }

  // 3. Matched failed event immediately preceding a valid oauth.login reply in the same turn never invokes openUrl.
  const sbImmediate = await makeSandbox({
    sessionId: 'sid-fail-immediate',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    loginUrl: 'https://auth.example.com/oauth?state=immediate',
    eventsBeforeLoginReply: [{ nested: true, sessionId: 'sid-fail-immediate', serverName: 'docs', status: 'failed', error: 'oauth denied' }],
  }, { mcp: oneRemote });
  try {
    const opened: string[] = [];
    const res = await signinCopilotMcp({
      home: sbImmediate.home, version: '1.0.116', serverName: 'docs', binary: sbImmediate.binary, env: sbImmediate.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.ok('unfinished' in res);
    assert.deepEqual(opened, []);
  } finally { await sbImmediate.cleanup(); }
});

test('checkCopilotMcp subscribes before session.mcp.list so >1024 buffered pending events do not drop coalesced live connected', { timeout: 15_000 }, async () => {
  const sb = await makeSandbox({
    sessionId: 'sid-flood',
    coalescedWithCreate: Array.from({ length: 1024 }, () => ({ nested: true, sessionId: 'sid-flood', serverName: 'docs', status: 'pending' })),
    listServers: [{ name: 'docs', status: 'pending' }],
    coalescedWithList: [{ nested: true, sessionId: 'sid-flood', serverName: 'docs', status: 'connected' }],
  }, { mcp: oneRemote });
  try {
    const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, settleMs: 150 });
    assert.deepEqual(res, { servers: { docs: { is: 'connected' } } });
  } finally { await sb.cleanup(); }
});

test('signinCopilotMcp live-only subscription ignores creation-time replay, wrong-session and wrong-server connected events when no live connected arrives', { timeout: 15_000 }, async t => {
  const mcp = {
    mcpServers: {
      docs: { type: 'http', url: 'http://127.0.0.1:47201/mcp' },
      otherRemote: { type: 'http', url: 'http://127.0.0.1:47202/mcp' },
    },
  };
  const sb = await makeSandbox({
    sessionId: 'sid-live-only',
    listServers: [{ name: 'docs', status: 'needs-auth' }],
    coalescedWithCreate: [{ nested: true, sessionId: 'sid-live-only', serverName: 'docs', status: 'connected' }],
    eventsOnLogin: [
      { delayMs: 10, nested: true, sessionId: 'other-session', serverName: 'docs', status: 'connected' },
      { delayMs: 15, nested: false, sessionId: 'sid-live-only', serverName: 'otherRemote', status: 'connected' },
      { delayMs: 20, nested: true, sessionId: 'sid-live-only', serverName: 'docs', status: 'needs-auth' },
    ],
    barrierAfterLoginEvents: 507,
  }, { mcp });
  try {
    const deadline = new AbortController();
    const listenSpy = t.mock.method(deadline.signal, 'addEventListener');
    const unlistenSpy = t.mock.method(deadline.signal, 'removeEventListener');
    const timeoutSpy = t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
    const opened: string[] = [];
    let settled = false;
    const waiting = async () => {
      if (settled || opened.length !== 1) return false;
      const logged = await sb.calls();
      if (!logged.some(e => e.kind === 'client-reply' && e.id === 507 && (e.error as Record<string, unknown> | undefined)?.code === -32601)) return false;
      const rpcCount = logged.filter(e => e.kind === 'rpc').length;
      const abortAdds = listenSpy.mock.calls.filter(c => c.arguments[0] === 'abort').length;
      const abortRemoves = unlistenSpy.mock.calls.filter(c => c.arguments[0] === 'abort').length;
      return abortAdds > rpcCount && abortAdds > abortRemoves;
    };
    let res: Awaited<ReturnType<typeof signinCopilotMcp>>;
    let run: ReturnType<typeof signinCopilotMcp> | undefined;
    try {
      run = signinCopilotMcp({
        home: sb.home, version: '1.0.116', serverName: 'docs', binary: sb.binary, env: sb.env,
        limitMs: 10_000, openUrl: async url => { opened.push(url); },
      });
      void run.then(() => { settled = true; }, () => { settled = true; });
      await until(async () => settled || await waiting(), 400);
      if (settled) assert.fail(`settled before deadline: ${JSON.stringify(await run)}`);
      assert.equal(await waiting(), true, 'observed all eventsOnLogin and waited on deadline after openUrl');
      assert.equal(opened.length, 1);
      const sent = (await sb.calls())
        .filter(e => e.kind === 'event-sent')
        .map(({ sessionId, serverName, status }) => ({ sessionId, serverName, status }))
        .sort((a, b) => `${a.sessionId}:${a.serverName}:${a.status}`.localeCompare(`${b.sessionId}:${b.serverName}:${b.status}`));
      assert.deepEqual(sent, [
        { sessionId: 'other-session', serverName: 'docs', status: 'connected' },
        { sessionId: 'sid-live-only', serverName: 'docs', status: 'needs-auth' },
        { sessionId: 'sid-live-only', serverName: 'otherRemote', status: 'connected' },
      ]);
      deadline.abort();
      res = await run;
    } finally {
      deadline.abort();
      await run?.catch(() => undefined);
      timeoutSpy.mock.restore();
    }
    assert.equal(timeoutSpy.mock.callCount(), 1);
    const passedLimit = timeoutSpy.mock.calls[0]!.arguments[0] as number;
    assert.ok(passedLimit > 0 && passedLimit <= 10_000, `expected bounded limitMs, got ${passedLimit}`);
    assert.equal('signedIn' in res, false);
    assert.deepEqual(res, { failed: 'timeout' });
    assert.deepEqual((await sb.calls()).filter(e => e.method === 'session.delete').map(e => e.params), [{ sessionId: 'sid-live-only' }]);
  } finally { await sb.cleanup(); }
});

test('Enabled readable Copilot plugin HTTP/SSE atlassian checks in protocol 4 and 3 with complete raw definition sent in session.create, OAuth probe/login, and direct remote coexistence', { timeout: 15_000 }, async () => {
  // Omitted type + url, SSE, custom headers/tools/oauth preserved verbatim as raw JSON objects.
  const rawAtlassian = { url: 'https://mcp.atlassian.com/v1/mcp', headers: { Authorization: 'Bearer tok-raw', 'X-Tenant': 'acme' }, tools: ['*'], oauth: { scope: 'read' } };
  const rawEvents = { type: 'sse', url: 'https://mcp.atlassian.com/v1/sse', tools: ['read'] };
  const rawStdio = { command: 'node', args: ['local-plugin.js'] };
  const rawOff = { type: 'http', url: 'https://off.example.test/mcp' };

  for (const protocolVersion of [4, 3] as const) {
    const sb = await makeSandbox({
      protocolVersion,
      sessionId: `sid-plugin-p${protocolVersion}`,
      listServers: [
        { name: 'docs', status: 'connected' },
        { name: 'atlassian', status: 'needs-auth' },
        { name: 'events', status: 'connected' },
      ],
      probeByName: { atlassian: { status: 'needs-auth', reason: 'initial' } },
      listenLoopback: true,
      eventsAfterOpener: [{ nested: true, sessionId: `sid-plugin-p${protocolVersion}`, serverName: 'atlassian', status: 'connected' }],
    }, { mcp: oneRemote, settings: { disabledMcpServers: ['pluginOff'] } });
    try {
      const pluginDir = join(sb.base, 'plugin-demo');
      await mkdir(join(pluginDir, '.claude-plugin'), { recursive: true });
      await writeFile(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
      await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({
        mcpServers: {
          atlassian: rawAtlassian,
          events: rawEvents,
          pluginStdio: rawStdio,
          pluginOff: rawOff,
          pluginInvalid: null,
          'github-mcp-server': { type: 'http', url: 'https://builtin.example.test/mcp' },
        },
      }));
      await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({
        installedPlugins: [{ name: 'demo', marketplace: 'sample', version: '1.0.0', cache_path: pluginDir, enabled: true }],
      }));

      // 1. Check both direct (`docs`) and plugin (`atlassian`, `events`): only plugin targets are injected in session.create.
      const res = await checkCopilotMcp({ home: sb.home, version: protocolVersion === 4 ? '1.0.113' : '1.0.109', binary: sb.binary, env: sb.env });
      assert.deepEqual(res, { servers: { docs: { is: 'connected' }, atlassian: { is: 'needs-sign-in' }, events: { is: 'connected' } } }, `p${protocolVersion}`);
      const createParams = (await sb.calls()).find(e => e.method === 'session.create')?.params as Record<string, unknown>;
      const sentServers = protocolVersion === 4 ? (createParams.mcp as Record<string, unknown>)?.servers : createParams.mcpServers;
      const sentDisabled = (protocolVersion === 4 ? (createParams.mcp as Record<string, unknown>)?.disabledServers : createParams.disabledMcpServers) as string[];
      assert.deepEqual(sentServers, { atlassian: rawAtlassian, events: rawEvents }, `p${protocolVersion}: only plugin targets injected verbatim`);
      assert.equal('docs' in (sentServers as Record<string, unknown>), false, `p${protocolVersion}: direct remote not duplicated in session.create`);
      assert.equal(protocolVersion === 4 ? 'mcpServers' in createParams : 'mcp' in createParams, false, `p${protocolVersion}: right protocol form`);
      for (const mustDisable of ['pluginStdio', 'pluginOff', 'pluginInvalid', 'github-mcp-server']) {
        assert.ok(sentDisabled.includes(mustDisable), `p${protocolVersion}: disabled includes ${mustDisable}`);
      }
      assert.deepEqual((await sb.started()).sort(), ['atlassian', 'docs', 'events'], `p${protocolVersion}: only eligible targets started`);

      // 2. Single-target OAuth sign-in for plugin server `atlassian`: disables direct `docs` and non-target plugin `events`.
      const opened: string[] = [];
      const loginRes = await signinCopilotMcp({
        home: sb.home, version: protocolVersion === 4 ? '1.0.113' : '1.0.109', serverName: 'atlassian', binary: sb.binary, env: sb.env,
        openUrl: async url => { opened.push(url); await writeFile(join(sb.state, 'opener-seen.txt'), url); },
      });
      assert.deepEqual(loginRes, { signedIn: true }, `p${protocolVersion}: plugin sign-in`);
      assert.equal(opened.length, 1);
      const creates = (await sb.calls()).filter(e => e.method === 'session.create');
      const loginCreate = creates.at(-1)!.params as Record<string, unknown>;
      const loginServers = protocolVersion === 4 ? (loginCreate.mcp as Record<string, unknown>)?.servers : loginCreate.mcpServers;
      const loginDisabled = (protocolVersion === 4 ? (loginCreate.mcp as Record<string, unknown>)?.disabledServers : loginCreate.disabledMcpServers) as string[];
      assert.deepEqual(loginServers, { atlassian: rawAtlassian }, `p${protocolVersion}: single-target plugin sign-in sends only atlassian`);
      for (const mustDisable of ['docs', 'events', 'pluginStdio', 'pluginOff', 'pluginInvalid', 'github-mcp-server']) {
        assert.ok(loginDisabled.includes(mustDisable), `p${protocolVersion}: login disables ${mustDisable}`);
      }

      // 3. Direct-only check omits `mcp.servers` / `mcpServers` completely and disables plugin remotes.
      const directRes = await checkCopilotMcp({ home: sb.home, version: protocolVersion === 4 ? '1.0.113' : '1.0.109', names: ['docs'], binary: sb.binary, env: sb.env });
      assert.deepEqual(directRes, { servers: { docs: { is: 'connected' } } });
      const directCreate = (await sb.calls()).filter(e => e.method === 'session.create').at(-1)!.params as Record<string, unknown>;
      assert.equal(protocolVersion === 4 ? 'servers' in (directCreate.mcp as Record<string, unknown>) : 'mcpServers' in directCreate, false, `p${protocolVersion}: direct-only omits servers`);
      const directDisabled = (protocolVersion === 4 ? (directCreate.mcp as Record<string, unknown>)?.disabledServers : directCreate.disabledMcpServers) as string[];
      assert.ok(directDisabled.includes('atlassian') && directDisabled.includes('events'));
    } finally { await sb.cleanup(); }
  }
});

test('Copilot plugin scope handles live directory marketplaces, duplicated .mcp.json references, flag disagreement, collisions, and missing targets conservatively', { timeout: 15_000 }, async () => {
  const rawAtlassian = { url: 'https://mcp.atlassian.com/v1/mcp' };
  const rawOther = { type: 'http', url: 'https://other.example.test/mcp' };

  // 1. Live directory marketplace with duplicated `.mcp.json` references across manifests + marketplace entry works cleanly without fallback or collision.
  const sbLive = await makeSandbox({
    protocolVersion: 4,
    sessionId: 'sid-live-dup',
    listServers: [{ name: 'atlassian', status: 'connected' }],
  });
  try {
    const market = join(sbLive.base, 'local-market'), pluginDir = join(market, 'plugins/demo');
    await mkdir(join(pluginDir, '.claude-plugin'), { recursive: true });
    await mkdir(join(pluginDir, '.plugin'), { recursive: true });
    await mkdir(join(market, '.claude-plugin'), { recursive: true });
    await writeFile(join(market, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'local', plugins: [{ name: 'demo', source: './plugins/demo', mcpServers: './.mcp.json' }],
    }));
    await writeFile(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'demo', version: '1.0.0', mcpServers: './.mcp.json' }));
    await writeFile(join(pluginDir, '.plugin/plugin.json'), JSON.stringify({ name: 'demo', mcpServers: ['./.mcp.json'] }));
    await writeFile(join(pluginDir, 'plugin.json'), JSON.stringify({ name: 'demo', mcpServers: '.mcp.json' }));
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({ mcpServers: { atlassian: rawAtlassian } }));
    await writeFile(join(sbLive.copilotHome, 'settings.json'), JSON.stringify({
      enabledPlugins: { 'demo@local': true },
      extraKnownMarketplaces: { local: { source: { source: 'directory', path: market } } },
    }));
    assert.deepEqual(await checkCopilotMcp({ home: sbLive.home, version: '1.0.113', binary: sbLive.binary, env: sbLive.env }), {
      servers: { atlassian: { is: 'connected' } },
    });
    // Live directory plugin disabled via enabledPlugins: false is never injected and stays disabled.
    await writeFile(join(sbLive.copilotHome, 'settings.json'), JSON.stringify({
      enabledPlugins: { 'demo@local': false },
      extraKnownMarketplaces: { local: { source: { source: 'directory', path: market } } },
    }));
    const scopeOff = await copilotScope(sbLive.home, sbLive.copilotHome);
    assert.deepEqual(scopeOff, { targets: [], disabled: ['atlassian', 'github-mcp-server'], servers: {} });
  } finally { await sbLive.cleanup(); }

  // 2. Real Copilot 1.0.113 measurement: settings.json enabledPlugins["demo@sample"] = false overrides config.json enabled = true (and vice versa is conservative).
  const sbFlags = await makeSandbox({ protocolVersion: 4, sessionId: 'sid-flags', listServers: [{ name: 'docs', status: 'connected' }] }, { mcp: oneRemote });
  try {
    const pluginDir = join(sbFlags.base, 'plugin-flags');
    await mkdir(pluginDir, { recursive: true });
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({ mcpServers: { atlassian: rawAtlassian, docs: rawOther } }));
    // Disagreement direction A: config enabled=true, settings enabledPlugins=false -> plugin NOT sent; colliding `docs` conservatively excluded & disabled.
    await writeFile(join(sbFlags.copilotHome, 'config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', cache_path: pluginDir, enabled: true }],
    }));
    await writeFile(join(sbFlags.copilotHome, 'settings.json'), JSON.stringify({ enabledPlugins: { 'demo@sample': false } }));
    const disagreeA = await copilotScope(sbFlags.home, sbFlags.copilotHome);
    assert.deepEqual(disagreeA, { targets: [], disabled: ['docs', 'atlassian', 'github-mcp-server'], servers: {} });

    // Without name collision: unrelated direct remote `docs` still checks, disabled plugin `atlassian` is NOT passed into session.create and IS disabled.
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({ mcpServers: { atlassian: rawAtlassian } }));
    const resDisagreeNoCollision = await checkCopilotMcp({ home: sbFlags.home, version: '1.0.113', binary: sbFlags.binary, env: sbFlags.env });
    assert.deepEqual(resDisagreeNoCollision, { servers: { docs: { is: 'connected' } } });
    const createA = (await sbFlags.calls()).find(e => e.method === 'session.create')?.params as { mcp: { disabledServers: string[]; servers?: unknown } };
    assert.equal('servers' in createA.mcp, false, 'disabled plugin definition never sent to session.create');
    assert.ok(createA.mcp.disabledServers.includes('atlassian'));

    // Disagreement direction B: config enabled=false, settings enabledPlugins=true -> conservative: NOT sent, colliding name blocked.
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({ mcpServers: { atlassian: rawAtlassian, docs: rawOther } }));
    await writeFile(join(sbFlags.copilotHome, 'config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', cache_path: pluginDir, enabled: false }],
    }));
    await writeFile(join(sbFlags.copilotHome, 'settings.json'), JSON.stringify({ enabledPlugins: { 'demo@sample': true } }));
    assert.deepEqual(await copilotScope(sbFlags.home, sbFlags.copilotHome), { targets: [], disabled: ['docs', 'atlassian', 'github-mcp-server'], servers: {} });

    // Cleanly disabled plugin (config enabled=false, no settings conflict) does NOT collide with direct `docs`.
    await writeFile(join(sbFlags.copilotHome, 'settings.json'), JSON.stringify({}));
    assert.deepEqual(await copilotScope(sbFlags.home, sbFlags.copilotHome), { targets: ['docs'], disabled: ['atlassian', 'github-mcp-server'], servers: {} });
  } finally { await sbFlags.cleanup(); }

  // 3. Collisions (direct + enabled plugin, direct invalid + enabled plugin, two enabled plugins) never target or inject colliding names.
  const sbCol = await makeSandbox({}, {
    mcp: { mcpServers: { docs: { type: 'http', url: 'http://127.0.0.1:47201/mcp' }, brokenDirect: null, uniqueDirect: { type: 'http', url: 'http://127.0.0.1:47202/mcp' } } },
  });
  try {
    const dirA = join(sbCol.base, 'plug-a'), dirB = join(sbCol.base, 'plug-b');
    await mkdir(dirA, { recursive: true });
    await mkdir(dirB, { recursive: true });
    await writeFile(join(dirA, '.mcp.json'), JSON.stringify({
      mcpServers: { docs: rawOther, brokenDirect: rawOther, twin: rawOther, onlyA: rawAtlassian },
    }));
    await writeFile(join(dirB, '.mcp.json'), JSON.stringify({
      mcpServers: { twin: rawAtlassian },
    }));
    await writeFile(join(sbCol.copilotHome, 'config.json'), JSON.stringify({
      installedPlugins: [
        { name: 'alpha', marketplace: 'm', cache_path: dirA, enabled: true },
        { name: 'beta', marketplace: 'm', cache_path: dirB, enabled: true },
      ],
    }));
    const scope = await copilotScope(sbCol.home, sbCol.copilotHome);
    assert.equal('fallback' in scope, false);
    if (!('fallback' in scope)) {
      assert.deepEqual(scope.targets.sort(), ['onlyA', 'uniqueDirect']);
      assert.deepEqual(scope.servers, { onlyA: rawAtlassian });
      for (const blocked of ['docs', 'brokenDirect', 'twin', 'github-mcp-server']) {
        assert.ok(scope.disabled.includes(blocked), `colliding ${blocked} is disabled`);
      }
    }
  } finally { await sbCol.cleanup(); }

  // 4. Missing target omitted from session.mcp.list is omitted (Not reported, not unread) on Check and unfinished without oauth.login on Sign in.
  const sbMissing = await makeSandbox({ protocolVersion: 4, sessionId: 'sid-missing', listServers: [] });
  try {
    const pluginDir = join(sbMissing.base, 'plug-missing');
    await mkdir(pluginDir, { recursive: true });
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({ mcpServers: { atlassian: rawAtlassian } }));
    await writeFile(join(sbMissing.copilotHome, 'config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', cache_path: pluginDir, enabled: true }],
    }));
    assert.deepEqual(await checkCopilotMcp({ home: sbMissing.home, version: '1.0.113', binary: sbMissing.binary, env: sbMissing.env }), { servers: {} });
    const opened: string[] = [];
    const signRes = await signinCopilotMcp({
      home: sbMissing.home, version: '1.0.113', serverName: 'atlassian', binary: sbMissing.binary, env: sbMissing.env,
      openUrl: async url => { opened.push(url); },
    });
    assert.deepEqual(signRes, { unfinished: 'Copilot CLI did not report this server in the session.' });
    assert.deepEqual(opened, []);
    assert.equal((await sbMissing.calls()).some(e => e.method === 'session.mcp.oauth.login'), false);
  } finally { await sbMissing.cleanup(); }
});
