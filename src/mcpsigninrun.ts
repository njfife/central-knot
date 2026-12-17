// One MCP sign-in check, in main (MAP.md, "MCP sign-in"): a tool's own list command (mcpsignin.ts listCommand) or, for Copilot CLI
// on this computer's home on macOS and Linux, an abortable `--version` check and isolated headless protocol 3 or 4 session (copilotmcp.ts checkCopilotMcp),
// run from Connections or an explicit Check for the home on screen, and its answer read of the servers asked about (mcpsignin.ts readAnswer); and one
// sign-in, the tool's own, started on a click (startSignin, which says its whole course). The binary is this computer's own command
// line, never a desktop app's copy (discovery.ts findCli). Each check runs from an empty folder made for the run and removed after
// it (one that can't be removed is left and said in the app's log: launch.ts clearRunFolder), in a process group of its own (on
// Windows, its tree: launch.ts stopTree), stopped whole at the limit, on a home switch for Copilot CLI (stopCopilotCheck), or when
// Central Knot quits (stopChecks, from main.ts's before-quit), and none starts once Quit has begun. Copilot CLI checks reserve
// synchronously before async PATH lookup and mutually exclude active sign-ins in both directions. This computer's own home is
// checked with the app's environment, its tools' overrides included (as main.ts overrideFor reads them); Copilot CLI and any other
// home run with an isolated environment made for them (ownEnv, plus Copilot's COPILOT_HOME), so none of the tools' other variables
// reaches them. Central Knot writes nothing and keeps nothing; the tools' own commands write their own logs, caches and, for a
// sign-in, what they keep of it, in their own folders or stores. Codex, Pi, OpenCode and Claude Code open the browser themselves
// (Central Knot never reads their sign-in address; Claude Code's runs in a terminal of util-linux `script`'s: runSignin). For
// Copilot CLI on this computer's writable home on macOS and Linux, `runCopilotSignin` runs an isolated headless protocol 3 or 4 OAuth session
// (copilotmcp.ts signinCopilotMcp) and hands the returned HTTP(S) authorization URL directly to main's browser opener
// (SigninNow openUrl) without logging or forwarding it to the renderer.
import { mkdtemp } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { findCli } from './discovery.ts';
import { envOverride, harnesses } from './harnesses.ts';
import { checkCopilotMcp, signinCopilotMcp, type CopilotCheckResult } from './copilotmcp.ts';
import { canCheckSignin, cellCheckable, cellKey, CHECK_LIMIT_MS, isSupportedCopilotVersion, listCommand, offersSignin, readAnswer, shellLine, signInArgs, signinEnd, SIGNIN_LIMIT_MS, type SigninRow } from './mcpsignin.ts';
import { pathBeside } from './platform.ts';
import { clearRunFolder, homeVariables, STOP_GRACE_MS } from './launch.ts';
import { run } from './plugins.ts';
import { toolNames } from './words.ts';
import type { HarnessId, SigninAnswer, SigninEnd, SigninSaid } from './types.ts';

/** Where a check runs: the home on screen, whether it is this computer's own, where this computer's tools are looked for (string or async lookup), and Copilot CLI's config override and discovered version. */
export interface CheckWhere { home: string; actual: boolean; toolsHome: string; searchPath: string | (() => Promise<string>); copilotOverride?: string; copilotVersion?: string; platform?: string }

/**
 * What a check of a home other than this computer's runs with: what a command line needs to start (its PATH, the home, the
 * temporary folder, the locale, the terminal type; on Windows the home's other variables too: launch.ts homeVariables) and
 * nothing else. The plugin runs (plugins.ts native) keep the app's whole environment for any home, as git and the network
 * need the person's own settings to fetch.
 */
const KEPT = ['TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM'];
const ownEnv = (home: string, path: string): NodeJS.ProcessEnv =>
  ({ ...Object.fromEntries(KEPT.flatMap(name => (process.env[name] === undefined ? [] : [[name, process.env[name]]]))), HOME: home, PATH: path,
    ...homeVariables(home) });

/** The checks under way, each with its stop and its end (the folder removed); and whether Quit has begun, after which none starts. */
const underWay = new Map<AbortController, Promise<unknown>>();
let quitting = false;
/** Quit: no check starts from now on, each under way is stopped, and this answers once each has ended and its folder is gone (a second Quit waits as the first does); undefined when none is under way. */
export const stopChecks = () => { quitting = true; return underWay.size ? Promise.all([...underWay].map(([stop, ended]) => (stop.abort(), ended))) : undefined; };
/** A limit: a shorter one asked for (an end-to-end run's), else `most`; never longer, and never none. */
const shortened = (asked: number, most: number) => (asked > 0 && asked < most ? asked : most);
/** A check's limit: a shorter one asked for, else CHECK_LIMIT_MS. */
export const checkLimit = (asked: number) => shortened(asked, CHECK_LIMIT_MS);

/** The Copilot CLI headless check under way (reserved synchronously before async lookup, held until cleanup completes). */
let copilotChecking: AbortController | undefined;
/** Stops the Copilot CLI headless check under way, if one is (called from main.ts selectHome alongside stopSignin). */
export const stopCopilotCheck = () => copilotChecking?.abort();

/** Maximum time for the resolved Copilot binary's `--version` check before falling back (capped by the check's limit). */
const VERSION_PROBE_MS = 5000;
/** Recognisable semantic version inside `--version` output (same form as discovery.ts). */
const VERSION = /\b\d+\.\d+\.\d+(?:[-+][\w.-]+)?\b/;

/** Resolves `where.searchPath` (string or async lookup), stopping immediately if `signal` aborts or `timeoutMs` expires. */
function resolvePath(where: CheckWhere, signal: AbortSignal, timeoutMs?: number): Promise<string | 'aborted' | 'timeout'> {
  if (signal.aborted) return Promise.resolve('aborted');
  if (timeoutMs !== undefined && timeoutMs <= 0) return Promise.resolve('timeout');
  const lookup = where.searchPath;
  if (typeof lookup !== 'function') return Promise.resolve(lookup);
  return new Promise((done, fail) => {
    let settled = false;
    const finish = (value: string | 'aborted' | 'timeout') => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      done(value);
    };
    const onAbort = () => finish('aborted');
    const timer = timeoutMs !== undefined ? setTimeout(() => finish('timeout'), timeoutMs) : undefined;
    signal.addEventListener('abort', onAbort, { once: true });
    lookup().then(
      path => finish(signal.aborted ? 'aborted' : path),
      error => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) done('aborted'); else fail(error);
      },
    );
  });
}

/**
 * Maps CopilotCheckResult to SigninAnswer, preserving own keys (`__proto__`), renaming `note` → `why` and `deleteUnconfirmed` →
 * `unconfirmed` (kept on a timed-out Check too), supplying `unread.line`, and discarding `stopped`: only a home switch or Quit
 * stops a Check, and main.ts then gives the page nothing.
 */
function adaptCopilotResult(result: CopilotCheckResult, version: string): SigninAnswer | undefined {
  const unconfirmed = result.deleteUnconfirmed ? { unconfirmed: true as const } : {};
  if ('fallback' in result) return { fallback: true, reason: result.reason, version, ...unconfirmed };
  if ('failed' in result) return result.failed === 'stopped' ? undefined : { failed: result.failed, ...unconfirmed };
  return {
    servers: Object.fromEntries(Object.entries(result.servers).map(([name, state]): [string, SigninSaid] => [
      name,
      state.is === 'unreachable'
        ? { is: 'unreachable', why: state.note }
        : state.is === 'unread'
          ? { is: 'unread', line: 'Copilot CLI returned an unrecognized MCP server state' }
          : { is: state.is },
    ])),
    ...unconfirmed,
  };
}

/** Probes the resolved Copilot CLI binary's `--version` under `signal` and the attempt deadline, distinguishing attempt timeout from the separate version-probe cap. */
async function probeCopilotVersion(binary: string, env: NodeJS.ProcessEnv, leftMs: () => number, signal: AbortSignal): Promise<
  { version: string } | { fallback: true; reason: string; version?: string } | { failed: 'missing' | 'timeout' } | 'aborted'
> {
  if (signal.aborted) return 'aborted';
  const remaining = leftMs();
  if (remaining <= 0) return { failed: 'timeout' };
  const cappedByAttempt = remaining <= VERSION_PROBE_MS;
  const probed = await run(binary, ['--version'], {
    cwd: tmpdir(), env, timeoutMs: Math.min(VERSION_PROBE_MS, remaining), signal, group: true, drainMs: DRAIN_MS, maxBytes: 16 * 1024, input: '', catchStart: true,
  });
  if (signal.aborted || probed.reason === 'aborted') return 'aborted';
  if (probed.code === 'missing') return { failed: 'missing' };
  if (probed.code === 'timeout' || probed.reason === 'timeout') {
    return cappedByAttempt || leftMs() <= 0 ? { failed: 'timeout' } : { fallback: true, reason: 'unsupported-version' };
  }
  const version = probed.code === 0 ? probed.stdout.toString('utf8').trim().match(VERSION)?.[0] : undefined;
  return isSupportedCopilotVersion(version) ? { version: version! } : { fallback: true, reason: 'unsupported-version', ...(version ? { version } : {}) };
}

async function runCopilotCheck(where: CheckWhere, names: string[], limitMs: number, signal: AbortSignal, log?: (line: string) => void): Promise<SigninAnswer | undefined> {
  const deadline = Date.now() + limitMs, leftMs = () => Math.max(0, deadline - Date.now());
  const path = await resolvePath(where, signal, leftMs());
  if (signal.aborted || path === 'aborted') return undefined;
  if (path === 'timeout') return { failed: 'timeout' };
  const binary = await findCli('copilot-cli', where.toolsHome, path);
  if (signal.aborted) return undefined;
  if (!binary) return { failed: 'missing' };
  if (leftMs() <= 0) return { failed: 'timeout' };
  const env = ownEnv(where.home, pathBeside(binary, path)), probed = await probeCopilotVersion(binary, env, leftMs, signal);
  if (probed === 'aborted') return undefined;
  if (!('version' in probed) || 'fallback' in probed) return probed;
  if (leftMs() <= 0) return { failed: 'timeout' };
  const override = 'copilotOverride' in where ? where.copilotOverride : envOverride(harnesses['copilot-cli'], process.env);
  const result = await checkCopilotMcp({ home: where.home, override, version: probed.version, names, binary, env, signal, limitMs: leftMs(), log });
  return signal.aborted ? undefined : adaptCopilotResult(result, probed.version);
}

/**
 * One tool's check of the servers named `names` (as that tool names them): its answer; undefined for a tool that cannot check
 * here and once Quit has begun, which run nothing. Copilot CLI checks reserve synchronously, mutually exclude active sign-ins,
 * and register in `underWay` through cleanup so Quit and home switches stop them cleanly.
 */
export async function checkSignin(where: CheckWhere, tool: HarnessId, names: string[], limitMs = CHECK_LIMIT_MS, log?: (line: string) => void): Promise<SigninAnswer | undefined> {
  const copilot = tool === 'copilot-cli';
  if (copilot && !canCheckSignin(tool, { mode: where.actual ? 'actual' : 'custom', platform: where.platform ?? process.platform, version: where.copilotVersion })) return undefined;
  const args = listCommand[tool];
  if ((!copilot && !args) || quitting) return undefined;
  if (copilot && signing) throw new Error('Another sign-in is running');
  if (copilot && copilotChecking) throw new Error('A Copilot CLI check is already running');
  const stop = new AbortController();
  if (copilot) copilotChecking = stop;
  const check = (copilot ? runCopilotCheck(where, names, checkLimit(limitMs), stop.signal, log) : runCheck(where, tool, args!, names, checkLimit(limitMs), stop.signal, log))
    .finally(() => { if (copilot && copilotChecking === stop) copilotChecking = undefined; });
  underWay.set(stop, check.catch(() => undefined));
  try { return await check; } finally { underWay.delete(stop); }
}

async function runCheck(where: CheckWhere, tool: HarnessId, args: string[], names: string[], limitMs: number, signal: AbortSignal, log?: (line: string) => void): Promise<SigninAnswer | undefined> {
  const path = await resolvePath(where, signal);
  if (signal.aborted || path === 'aborted') return undefined;
  if (path === 'timeout') return { failed: 'timeout' };
  const binary = await findCli(tool, where.toolsHome, path);
  if (signal.aborted) return undefined;
  if (!binary) return { failed: 'missing' };
  const result = await runIn(where, binary, pathBeside(binary, path), args, { timeoutMs: limitMs, signal }, `sign-in check in ${toolNames[tool]}`, log);
  if (!result) return undefined;
  return result.code === 'timeout' || result.code === 'missing' ? { failed: result.code } : readAnswer(tool, result.stdout.toString('utf8'), result.output, names);
}

/**
 * `binary` run with `args` for `where`'s home, from an empty folder made for it and removed after, in a process group of its own;
 * undefined where it was stopped while the folder was made, and so never started. `what` names it in the app's log.
 */
async function runIn(where: CheckWhere, binary: string, path: string, args: string[],
  options: { timeoutMs: number; signal: AbortSignal; graceMs?: number; drainMs?: number; input?: string; inOrder?: boolean; env?: NodeJS.ProcessEnv; terminal?: boolean },
  what: string, log?: (line: string) => void) {
  const folder = await mkdtemp(join(tmpdir(), 'ck-mcp-signin-'));
  const env = { ...(where.actual ? { ...process.env, HOME: where.home, PATH: path } : ownEnv(where.home, path)), ...options.env };
  let leftRunning: boolean | undefined;
  try {
    // Quit came while the folder was made: the tool is not started.
    if (options.signal.aborted) return undefined;
    const result = await run(binary, args, { ...options, cwd: folder, env, group: true });
    leftRunning = result.leftRunning;
    return result;
  } finally { await clearRunFolder(folder, what, leftRunning, log); }
}

// ---------- One sign-in ----------

/** How long a stopped sign-in's output may stay open after it ends (startSignin; its TERM→KILL grace is launch.ts STOP_GRACE_MS). */
const DRAIN_MS = 1000;
/** What the page asks a sign-in for: the home it was drawn for, the tool, the server's row and the copy the cell showed (mcpsignin.ts cellKey). */
export interface SigninAsk { home: string; tool: HarnessId; row: string; copy: string }
/**
 * What main has when it starts one: where it would run (the home open), whether Central Knot may write it (share.ts writeAccess),
 * the tools managed there, its rows as read now (mcpsignin.ts signinRows), the port a tool's sign-in for a server of its, by
 * its name there, listens on for the browser's answer, where it is one of its own (mcpsignin.ts hasOwnPort, callbackPort:
 * OpenCode's), read when asked, and main's browser opener (`openUrl`, used by Copilot CLI's headless OAuth sign-in).
 */
export interface SigninNow { where: CheckWhere; writable: boolean; managed: HarnessId[]; rows: SigninRow[]; listensOn: (tool: HarnessId, name: string) => Promise<number | undefined>; openUrl?: (url: string) => Promise<void> }
/**
 * Why main starts nothing for `ask`, in the cell's words; none where it may start: the home open is the one asked for; it is this
 * computer's own, one it may write, and a cell of that tool offers Sign in on `platform` (mcpsignin.ts offersSignin); the tool is managed; and
 * the row's cell there is the very copy the page showed, on, eligible, and named by the tool.
 */
export function signinRefusal(ask: SigninAsk, now: SigninNow, platform: string = now.where.platform ?? process.platform): string | undefined {
  if (ask.home !== now.where.home) return 'Another home is open';
  if (!offersSignin(ask.tool, now.where.actual && now.writable, platform, { version: now.where.copilotVersion })) return `Central Knot doesn’t start ${toolNames[ask.tool]}’s sign-in here`;
  if (!now.managed.includes(ask.tool)) return `${toolNames[ask.tool]} isn’t managed here`;
  const row = now.rows.find(each => each.id === ask.row), cell = row?.cells[ask.tool];
  return !row || !cell || cell.off || cell.name === undefined || !cellCheckable(ask.tool, row, cell) || cellKey(row, cell) !== ask.copy ? 'Changed since the page showed it' : undefined;
}

/** The sign-in under way (startSignin). */
let signing: AbortController | undefined;
/** Stop: the sign-in under way, if one is, is asked to end; its start answers Stopped. */
export const stopSignin = () => signing?.abort();

/**
 * One server's sign-in in its tool, started on a click: the whole course of a run, said here alone. One at a time (and mutually
 * excluded with a Copilot CLI check): a second is refused at once, before anything is looked up. Then `now()` is read and the ask
 * refused (signinRefusal), the command line found, and `now()` read and the ask refused again just before the tool starts. For
 * Codex, Pi, OpenCode and Claude Code, a tool that listens on a port of its own for the browser's answer (SigninNow listensOn) is
 * not started where something answers there already (portAnswers); it runs the tool's own command (mcpsignin.ts signInArgs) as
 * checkSignin runs a check, its input closed (Claude Code's in a terminal: runSignin), the tool opens the browser itself (Codex's
 * set apart: browserApart), and it ends as the tool says (mcpsignin.ts signinEnd). For Copilot CLI (`runCopilotSignin`), one
 * attempt deadline spans PATH lookup, the resolved binary's `--version` probe (after which `now()` and `signinRefusal` revalidate
 * the clicked copy and write permission), and an isolated headless protocol 3 or 4 session (`copilotmcp.ts signinCopilotMcp`), with
 * main's `openUrl` opening the returned HTTP(S) authorization URL directly and `session.delete` kept on its own cleanup budget.
 * Its limit, Stop (stopSignin), Quit (stopChecks: none starts after) and another home opening (main.ts selectHome) stop it alike:
 * its process group asked to end, then killed after STOP_GRACE_MS, what its leader left killed DRAIN_MS after it ends (plugins.ts
 * run graceMs, drainMs). `limitMs`: a shorter limit than SIGNIN_LIMIT_MS (an end-to-end run's).
 */
export async function startSignin(ask: SigninAsk, now: () => Promise<SigninNow>, limitMs = SIGNIN_LIMIT_MS, log?: (line: string) => void): Promise<SigninEnd> {
  if (signing) return { notStarted: 'Another sign-in is running' };
  if (copilotChecking) return { notStarted: 'A Copilot CLI check is running' };
  if (quitting) return { failed: 'stopped' };
  const stop = signing = new AbortController(), ended = runSignin(ask, now, shortened(limitMs, SIGNIN_LIMIT_MS), stop.signal, log);
  underWay.set(stop, ended.catch(() => undefined));
  try { return await ended; } finally { underWay.delete(stop); signing = undefined; }
}

/** The program `command` names (a path, or a name looked for in `path`'s absolute folders), where it is a file that can be run. */
const runnable = (command: string, path: string) => (command.includes('/') ? [command] : path.split(delimiter).filter(folder => isAbsolute(folder)).map(folder => join(folder, command)))
  .find(file => { try { accessSync(file, constants.X_OK); return statSync(file).isFile(); } catch { return false; } });
/**
 * Codex opens the browser itself (webbrowser 1.2.4: the first command of $BROWSER found on its path, else the default browser's
 * own command or xdg-open), spawned as its own child in the process group every ending signals: a browser it started so was
 * ended at every ending (measured with stand-ins). On Linux each command of his BROWSER, or else xdg-open, that is found on
 * Codex's `path` goes behind util-linux `setsid`, in his order, so the browser starts in a session of its own and outlives every
 * ending; one not found is left out, so the next is tried; with none found (or no setsid), BROWSER is left as it was and Codex
 * opens its own way. macOS hands the address to the system (`open`): left as it is, not measured here. Pi and OpenCode start
 * their opener detached themselves (Pi 1.7.0 utils/open-browser.js, OpenCode 1.19.6 McpBrowser.open, read in their code): their
 * run is given nothing for it.
 */
function browserApart(path: string): NodeJS.ProcessEnv {
  const found = (process.env.BROWSER || 'xdg-open').split(':').map(entry => entry.trim()).filter(entry => entry && runnable(entry.split(/\s+/)[0]!, path));
  return process.platform === 'linux' && found.length && runnable('setsid', path) ? { BROWSER: found.map(entry => `setsid ${entry}`).join(':') } : {};
}
/** How long main waits to know whether something answers on a sign-in's port: a connection on this computer is answered or refused at once. */
const PROBE_MS = 2000;
/**
 * Whether something answers on 127.0.0.1:`port`, asked at most PROBE_MS and no longer than the run (`signal`). OpenCode 1.19.6
 * asks the same before its sign-in and, answered, takes none of its own, its sign-in then waiting on a callback that goes to that
 * other program (read in its code): its sign-in isn't started then.
 */
const portAnswers = (port: number, signal: AbortSignal) => new Promise<boolean>(done => {
  const probe = connect(port, '127.0.0.1'), bound = setTimeout(() => answered(false), PROBE_MS);
  const answered = (yes: boolean) => { clearTimeout(bound); signal.removeEventListener('abort', gone); probe.destroy(); done(yes); };
  const gone = () => answered(false);
  signal.addEventListener('abort', gone, { once: true });
  probe.once('connect', () => answered(true)).once('error', () => answered(false));
});

/** Runs Copilot CLI's headless OAuth sign-in flow: probes the resolved binary's version, revalidates the clicked copy and write access, passes COPILOT_HOME, and opens the URL via main's `openUrl`. */
async function runCopilotSignin(
  ask: SigninAsk,
  now: () => Promise<SigninNow>,
  env: NodeJS.ProcessEnv,
  binary: string,
  leftMs: () => number,
  signal: AbortSignal,
  log?: (line: string) => void,
): Promise<SigninEnd> {
  const probed = await probeCopilotVersion(binary, env, leftMs, signal);
  if (probed === 'aborted') return { failed: 'stopped' };
  if (!('version' in probed) || 'fallback' in probed) return probed;
  if (leftMs() <= 0) return { failed: 'timeout' };
  const last = await now();
  if (signal.aborted) return { failed: 'stopped' };
  const changed = signinRefusal(ask, last);
  if (changed) return { notStarted: changed };
  if (leftMs() <= 0) return { failed: 'timeout' };
  if (!last.openUrl) return { unfinished: 'Could not open the sign-in page in your browser.' };
  const name = last.rows.find(row => row.id === ask.row)!.cells[ask.tool]!.name!;
  const override = 'copilotOverride' in last.where ? last.where.copilotOverride : envOverride(harnesses['copilot-cli'], process.env);
  const result = await signinCopilotMcp({ home: last.where.home, override, version: probed.version, serverName: name, binary, env, openUrl: last.openUrl, signal, limitMs: leftMs(), log });
  const unconfirmed = result.deleteUnconfirmed ? { unconfirmed: true as const } : {};
  if ('fallback' in result) return { fallback: true, reason: result.reason, version: probed.version, ...unconfirmed };
  if ('failed' in result) return result.failed === 'ineligible' ? { notStarted: 'Changed since the page showed it' } : { failed: result.failed, ...unconfirmed };
  return { ...('signedIn' in result ? { signedIn: true as const } : { unfinished: result.unfinished }), ...unconfirmed };
}

async function runSignin(ask: SigninAsk, now: () => Promise<SigninNow>, limitMs: number, signal: AbortSignal, log?: (line: string) => void): Promise<SigninEnd> {
  const deadline = Date.now() + limitMs, leftMs = () => Math.max(0, deadline - Date.now());
  const first = await now(), refused = signinRefusal(ask, first);
  if (refused) return { notStarted: refused };
  if (signal.aborted) return { failed: 'stopped' };
  const copilot = ask.tool === 'copilot-cli';
  if (copilot && leftMs() <= 0) return { failed: 'timeout' };
  const search = await resolvePath(first.where, signal, copilot ? leftMs() : undefined);
  if (signal.aborted || search === 'aborted') return { failed: 'stopped' };
  if (search === 'timeout') return { failed: 'timeout' };
  const binary = await findCli(ask.tool, first.where.toolsHome, search);
  if (signal.aborted) return { failed: 'stopped' };
  if (!binary) return { failed: 'missing' };
  const path = pathBeside(binary, search);
  if (copilot) return leftMs() <= 0 ? { failed: 'timeout' } : runCopilotSignin(ask, now, ownEnv(first.where.home, path), binary, leftMs, signal, log);
  const last = await now(), changed = signinRefusal(ask, last);
  if (changed) return { notStarted: changed };
  if (signal.aborted) return { failed: 'stopped' };
  const name = last.rows.find(row => row.id === ask.row)!.cells[ask.tool]!.name!;
  const port = await last.listensOn(ask.tool, name);
  // Stop wins: pressed before the port is asked, or while it is, nothing is started and the press ends Stopped.
  if (port !== undefined && !signal.aborted && await portAnswers(port, signal) && !signal.aborted) return { portInUse: port };
  // Claude Code signs in only in a terminal (2.1.332, measured): util-linux `script -qfec <line> /dev/null` gives it one, ends
  // with its exit code and ends it when asked to end; a stop ends what is left in that terminal's session too (plugins.ts
  // RunOptions terminal). `script -c` hands the line to $SHELL, so /bin/sh, whatever his own; the PATH stays Claude Code's.
  // Looked for where that PATH finds it; with none, nothing is started (Stop meanwhile: Stopped).
  const args = signInArgs(ask.tool, name)!, script = ask.tool === 'claude-cli' ? runnable('script', path) : undefined;
  if (ask.tool === 'claude-cli' && !script) return signal.aborted ? { failed: 'stopped' } : { notStarted: 'No script command here' };
  const [command, given, env] = script ? [script, ['-qfec', shellLine(binary, args), '/dev/null'], { SHELL: '/bin/sh' }]
    : [binary, args, ask.tool === 'codex-cli' ? browserApart(path) : undefined];
  const result = signal.aborted ? undefined : await runIn(last.where, command, path, given,
    { timeoutMs: limitMs, signal, graceMs: STOP_GRACE_MS, drainMs: DRAIN_MS, input: '', inOrder: true, env, terminal: !!script }, `sign-in in ${toolNames[ask.tool]}`, log);
  // A stopped run reads Stopped whatever its exit code (script's is 0 after it ends Claude Code), as a run with a drainMs is
  // stopped by its reason (plugins.ts run).
  if (!result || result.reason === 'aborted') return { failed: 'stopped' };
  if (result.reason === 'timeout' || result.code === 'missing') return { failed: result.reason === 'timeout' ? 'timeout' : 'missing' };
  return signinEnd(ask.tool, name, result.code, result.inOrder ?? result.output, port);
}
