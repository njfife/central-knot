// Copilot CLI headless JSON-RPC 2.0 client, effective disabled-set isolation and main-side Check (src/copilotmcp.ts).
// Uses in-memory streams and fake Node scripts under /tmp with made-up HOME and COPILOT_HOME; never runs real copilot or touches real tool folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { PassThrough } from 'node:stream';
import { checkCopilotMcp, copilotScope, createRpcClient, isSupportedCopilotVersion } from '../src/copilotmcp.ts';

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
const until = async (ready: () => Promise<boolean>) => { for (let i = 0; i < 200 && !(await ready()); i++) await new Promise(r => setTimeout(r, 20)); };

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
  protocolVersion?: number;
  eofBeforeConnect?: boolean;
  sessionId?: string;
  hangCreate?: boolean;
  spawnStubbornChild?: boolean;
  listServers?: { name: string; status: string; error?: string }[];
  probeByName?: Record<string, { status: string; reason?: string; error?: string }>;
  eventsAfterList?: { delayMs: number; nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  coalescedWithCreate?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  coalescedWithList?: { nested?: boolean; sessionId: string; serverName: string; status: string; error?: string }[];
  eventsOnProbe?: Record<string, { sessionId: string; serverName: string; status: string; nested?: boolean }[]>;
  signalListSent?: boolean;
  sendServerRequestOnList?: boolean;
  fragmentResponses?: boolean;
  deleteMode?: 'ok' | 'error' | 'hang';
}

const FAKE_SERVER_JS = String.raw`
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const stateDir = process.env.FAKE_STATE_DIR;
const scenario = JSON.parse(fs.readFileSync(path.join(stateDir, 'scenario.json'), 'utf8'));
const logPath = path.join(stateDir, 'calls.jsonl');
const startedPath = path.join(stateDir, 'started.jsonl');
const pidsPath = path.join(stateDir, 'pids.txt');
const readyPath = path.join(stateDir, 'create-ready.txt');
const listReadyPath = path.join(stateDir, 'list-ready.txt');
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
      send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: scenario.protocolVersion ?? 4 } });
    } else if (msg.method === 'session.create') {
      if (scenario.spawnStubbornChild) spawnStubborn();
      const mcpPath = path.join(process.env.COPILOT_HOME || path.join(process.env.HOME, '.copilot'), 'mcp-config.json');
      if (fs.existsSync(mcpPath)) {
        const cfg = JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers || {};
        const disabled = new Set(msg.params?.disabledMcpServers || []);
        for (const name of Object.keys(cfg)) {
          if (!disabled.has(name)) fs.appendFileSync(startedPath, name + '\n');
        }
      }
      if (scenario.hangCreate) {
        process.on('SIGTERM', () => {});
        fs.writeFileSync(readyPath, 'waiting');
        return;
      }
      const reply = { jsonrpc: '2.0', id: msg.id, result: { sessionId: scenario.sessionId ?? 'sid-owned-1' } };
      if (scenario.coalescedWithCreate?.length) {
        process.stdout.write(Buffer.concat([encode(reply), ...scenario.coalescedWithCreate.map(ev => encode(eventMsg(ev)))]));
      } else {
        send(reply);
      }
    } else if (msg.method === 'session.mcp.list') {
      if (scenario.sendServerRequestOnList) send({ jsonrpc: '2.0', id: 505, method: 'runtime/unsupported', params: {} });
      const reply = { jsonrpc: '2.0', id: msg.id, result: { servers: scenario.listServers ?? [] } };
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
    } else if (msg.method === 'session.delete') {
      if (scenario.deleteMode === 'hang') {
        if (scenario.spawnStubbornChild) spawnStubborn();
        process.on('SIGTERM', () => {});
        return;
      }
      if (scenario.deleteMode === 'error') {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'delete refused' } });
      } else {
        send({ jsonrpc: '2.0', id: msg.id, result: { deleted: true } });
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

test('Version below 1.0.113, missing, or non-semver returns manual fallback without spawning copilot', async () => {
  assert.equal(isSupportedCopilotVersion('1.0.113'), true);
  assert.equal(isSupportedCopilotVersion('1.0.116'), true);
  const sb = await makeSandbox({}, { mcp: oneRemote });
  try {
    for (const version of [undefined, '', 'unknown', 'v1.0.116', '1.0.112', '1.0.113-rc.1']) {
      const res = await checkCopilotMcp({ home: sb.home, version, binary: sb.binary, env: sb.env });
      assert.deepEqual(res, { fallback: true, reason: 'unsupported-version' }, String(version));
    }
    assert.deepEqual(await sb.calls(), [], 'copilot was never spawned');
  } finally { await sb.cleanup(); }
});

test('Protocol 3, protocol 5, and premature EOF return manual fallback without calling session.create, cleaning up process and temp dir', { timeout: 15_000 }, async () => {
  for (const [label, scenario] of [['protocol 3', { protocolVersion: 3 }], ['protocol 5', { protocolVersion: 5 }], ['EOF before connect', { eofBeforeConnect: true }]] as [string, FakeScenario][]) {
    const sb = await makeSandbox(scenario, { mcp: oneRemote });
    try {
      const res = await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, stopGraceMs: 200 });
      assert.equal('fallback' in res && res.fallback, true, label);
      const logged = await sb.calls();
      assert.equal(logged.some(e => e.method === 'session.create'), false, `${label}: no session.create`);
      const spawn = logged.find(e => e.kind === 'spawn');
      assert.ok(spawn, label);
      await assert.rejects(readdir(spawn.cwd as string), { code: 'ENOENT' });
      for (const pid of await sb.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false, `${label}: pid ${pid} stopped`); }
    } finally { await sb.cleanup(); }
  }
});

test('Installed Copilot plugin with MCP servers (native or Claude layouts) or unreadable manifest/MCP/config falls back without spawning; skill-only plugin is allowed', { timeout: 15_000 }, async () => {
  const sb = await makeSandbox({ listServers: [{ name: 'docs', status: 'connected' }] }, { mcp: oneRemote });
  try {
    const serverJson = JSON.stringify({ mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } });
    const cases: [string, string, string][] = [
      ['dot-mcp', '.mcp.json', serverJson],
      ['root-mcp', 'mcp.json', serverJson],
      ['github-mcp', '.github/mcp.json', serverJson],
      ['plugin-inline', '.plugin/plugin.json', JSON.stringify({ name: 'p', mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } })],
      ['root-plugin-inline', 'plugin.json', JSON.stringify({ name: 'p', mcpServers: { tracker: { type: 'http', url: 'http://127.0.0.1:47209/mcp' } } })],
      ['bad-mcp-json', 'mcp.json', '{corrupt'],
      ['bad-manifest', '.plugin/plugin.json', '{corrupt'],
    ];
    for (const [label, relPath, body] of cases) {
      const pluginDir = join(sb.base, `plugin-${label}`);
      await mkdir(dirname(join(pluginDir, relPath)), { recursive: true });
      await writeFile(join(pluginDir, relPath), body);
      await writeFile(join(sb.copilotHome, 'config.json'), JSON.stringify({ installedPlugins: [{ name: label, marketplace: 'team', cache_path: pluginDir }] }));
      assert.deepEqual(await checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env }), { fallback: true, reason: 'plugin-mcp' }, label);
    }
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
    const createCall = logged.find(e => e.method === 'session.create')!;
    const createParams = createCall.params as Record<string, unknown>;
    assert.equal(createParams.requestPermission, false);
    assert.equal(createParams.envValueMode, 'direct');
    const disabledPassed = createParams.disabledMcpServers as string[];
    for (const mustDisable of ['stdioSentinel', 'stdioEnabled', 'invalidBroken', 'unknownTransport', 'offRemote', 'hiddenRemote', 'settingsOnlyOff', 'github-mcp-server']) {
      assert.ok(disabledPassed.includes(mustDisable), `session.create disabledMcpServers includes ${mustDisable}`);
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

test('session.delete failure and hang are bounded, surface unconfirmed deletion, and leave no orphan process or temp dir', { timeout: 15_000 }, async () => {
  for (const deleteMode of ['error', 'hang'] as const) {
    const logs: string[] = [];
    const sb = await makeSandbox({
      sessionId: `sid-del-${deleteMode}`,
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
    } finally { await sb.cleanup(); }
  }
});

test('Abort during session.create (Quit simulation) kills process group, cleans temp dir, leaves Copilot files untouched, and surfaces unconfirmed deletion', { timeout: 15_000 }, async () => {
  const logs: string[] = [];
  const sb = await makeSandbox({ hangCreate: true, spawnStubbornChild: true }, { mcp: oneRemote });
  try {
    const beforeMcp = await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8');
    const abort = new AbortController();
    const run = checkCopilotMcp({ home: sb.home, version: '1.0.116', binary: sb.binary, env: sb.env, signal: abort.signal, stopGraceMs: 150, log: line => logs.push(line) });
    await until(async () => !!(await readFile(join(sb.state, 'create-ready.txt'), 'utf8').catch(() => '')));
    abort.abort();
    const res = await run;
    assert.deepEqual(res, { failed: 'stopped', deleteUnconfirmed: true });
    assert.ok(logs.some(line => /deletion could not be confirmed/i.test(line)));
    const logged = await sb.calls();
    assert.deepEqual(logged.filter(e => e.method === 'session.delete'), [], 'never deletes an unknown session');
    await assert.rejects(readdir(logged.find(e => e.kind === 'spawn')!.cwd as string), { code: 'ENOENT' });
    const spawnedPids = await sb.pids();
    assert.ok(spawnedPids.length >= 2, 'recorded both fake runtime and TERM-ignoring child');
    for (const pid of spawnedPids) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false, `pid ${pid} gone`); }
    assert.equal(await readFile(join(sb.copilotHome, 'mcp-config.json'), 'utf8'), beforeMcp);
  } finally { await sb.cleanup(); }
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

test('Abort and overall run deadline during settling return stopped/timeout while still running session.delete, distinct from settle window expiry', { timeout: 15_000 }, async () => {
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
  }, { mcp: oneRemote });
  try {
    const res = await checkCopilotMcp({ home: sbTimeout.home, version: '1.0.116', binary: sbTimeout.binary, env: sbTimeout.env, settleMs: 5000, limitMs: 250 });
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
