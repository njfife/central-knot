// Marketplaces and plugins for the CLIs: read a catalog without running anything from it, show what each tool would get,
// and install or uninstall through each tool's own commands, confirmed by reading the record that tool keeps (PLG-03).
import { createHash, randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { pathBeside } from './platform.ts';
import { NOT_ALL_STOPPED, dropVariable, homeVariables, start, stopGroup, stopRun } from './launch.ts';
import { probeVersion } from './discovery.ts';
import { configRoot, harnesses } from './harnesses.ts';
import { CODEX_MANIFEST, MANIFEST, codexManifest, inside, installedContents, parseObject, pluginContents, pluginManifest, readManifest, remoteOf, skillName, skillNamesIn, sourceOf, type ReadAs } from './catalogdetail.ts';
import { componentsFrom } from './pluginoutcomes.ts';
import { arrayBlocks, editTomlArray, readTomlTables, setTomlArrayKey, type TomlTable, type TomlValue } from './textedit.ts';
import { codexSkillSwitches, type CodexSkillSwitch } from './skillswitch.ts';
import { partOff, serverHeld, withPartSwitch } from './partswitch.ts';
import { DIRECTORY, INLINE_SKILLS_CONFIG, hasPartSwitch, heldReason, loadsKind, noCli, offByBareName, noSwitchReason } from './pluginstatus.ts';
import { takesPlugins, type PluginTool } from './presence.ts';
import { reloadAdvice, reloadStep, settleReloads, type ReloadChange, type ToolWays } from './reload.ts';
import type { ItemKind, LibraryItem } from './library.ts';
import { placedAlone, readPluginRecord, type PluginEntry } from './pluginrecord.ts';
import { errorCode, itemKey, plainError, writeFileChecked } from './share.ts';
import { SAFE_NAME, compareVersions, githubRepo, isCommitHash, isFolder, isHttps, record, sourceKey as pureSourceKey, strings, text, withoutBom } from './values.ts';

/** Names the tools accept (values.ts holds it, so the page can check a skill's name too). */
export { DIRECTORY, SAFE_NAME };
import { toolNames, XCODE_LICENSE_PROBLEM, XCODE_TOOLS_PROBLEM } from './words.ts';
import type { ActionReport, Catalog, CatalogPlugin, DesktopApp, Components, HarnessId, InstallState, NativeRun, PartKind, PluginContents, SkillOff, ThroughPlugin } from './types.ts';

// ---------- Shapes ----------

export interface PluginContext {
  home: string;
  /** Where this build keeps fetched catalogs and the prior bytes of native operations. */
  dataDir: string;
  /** The binary to run for each tool's plugin commands: its CLI, or with none, the copy its desktop app carries (`apps`). */
  binaries: Partial<Record<HarnessId, string>>;
  /** Tools whose binary is a desktop app's own copy, with that app. */
  apps?: Partial<Record<HarnessId, DesktopApp>>;
  /** How each tool was found here (CLI, desktop app, or both), for reload advice (reload.ts). */
  ways?: ToolWays;
  overrides?: Partial<Record<HarnessId, string>>;
  timeoutMs?: number;
  /** Whether `home` is this computer's own; a home that is not is named to the tools' commands, on Windows, by its own variables too (launch.ts homeVariables). */
  actual?: boolean;
  /** Reads shared within one read-only view (each tool's records and a live folder's catalog read once). Never set for an install or uninstall, which read again after their command. */
  reads?: Map<string, Promise<unknown>>;
  /** Access checks made in one request, by URL, so tools installing from one Git marketplace check it once (MKT-05). */
  checked?: Map<string, Promise<AccessResult>>;
  /** The app's log: a tool's plugin command whose stop was not whole is said there (native). */
  log?: (line: string) => void;
}

/** A read done once per context when the context carries a cache. */
function once<T>(context: PluginContext, key: string, read: () => Promise<T>): Promise<T> {
  if (!context.reads) return read();
  if (!context.reads.has(key)) context.reads.set(key, read());
  return context.reads.get(key) as Promise<T>;
}


// ---------- Sources and access ----------

// A folder may be named through a link (macOS: /var is /private/var), and tools record whichever spelling they saw.
const resolveFolder = (folder: string) => { try { return realpathSync(folder); } catch { return resolve(folder); } };
/** values.ts’s `sourceKey`, with folders resolved through links (`realpathSync`/`resolve`). */
export const sourceKey = (value: string): string => pureSourceKey(value, resolveFolder);
/** values.ts’s `sameSource`, with folders resolved through links (`sourceKey`). */
export function sameSource(first: string, second: string): boolean { return sourceKey(first) === sourceKey(second); }

/** The URL CK itself fetches; native commands get the text exactly as the person typed it. */
const fetchUrl = (source: string) => { const repo = githubRepo(source); return repo ? `https://github.com/${repo}.git` : source.trim(); };

export const gitEnv = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=15' });

/**
 * What a run may also be given: `signal` stops it, as its timeout does; `input` is written to its input and closed; `maxBytes`
 * is the most output kept per stream (4 MB unless said); `env`, variables added to its environment; `drainMs`, when positive,
 * caps how long to wait after exit for inherited pipes to close and kills any lingering process group when the run ends;
 * `catchStart`, when true (hookrun.ts), turns a synchronous start throw into `reason: 'error'` instead of rejecting; `graceMs`,
 * when positive (a run in a `group`, off Windows: mcpsigninrun.ts startSignin), a stop asks the group to end (TERM) and kills
 * it that long after if the run hasn't ended by then (what its leader left as it ended, `drainMs` kills); `inOrder`, when true,
 * also keeps both streams' lines in the order they ended (RunResult inOrder); `terminal`, when true (a run of util-linux script,
 * on Linux: mcpsigninrun.ts runSignin), a stop reaches the session of the terminal it opened too (launch.ts stopGroup);
 * `keepStderrLine`, when given (plugintext.ts capability probe), drops stderr lines for which it returns false so avoidable
 * diagnostic packet traces after capabilities are seen do not fill stderr, while kept lines and any single line over `maxBytes`
 * (ended or unended) still fail closed as overflow.
 */
export interface RunOptions { signal?: AbortSignal; input?: Buffer | string; maxBytes?: number; env?: NodeJS.ProcessEnv; drainMs?: number; catchStart?: boolean; graceMs?: number; inOrder?: boolean; terminal?: boolean; keepStderrLine?: (line: string) => boolean }
/**
 * A command's outcome: `output` is both streams as trimmed text (what failures are worded from); `stdout` and `stderr` each
 * stream byte for byte. A run stopped by its `signal` still reports `code: 'timeout'` for existing callers, while `reason`
 * distinguishes `'timeout'`, `'aborted'`, `'overflow'`, `'missing'` and `'error'` (with `spawnError`), and `signal` names a
 * signal that ended the process itself. `leftRunning`: set where a stop on Windows was not known to end everything the command
 * started (launch.ts stopTree).
 */
export type RunResult = {
  code: number | 'timeout' | 'missing'; output: string; stdout: Buffer; stderr: Buffer;
  reason?: 'timeout' | 'aborted' | 'overflow' | 'missing' | 'error'; spawnError?: string; signal?: NodeJS.Signals; leftRunning?: boolean;
  /** Both streams' lines in the order each ended (a line's parts kept together): only where RunOptions inOrder asked for it. */
  inOrder?: string;
};

/**
 * Runs a command (started as launch.ts start says: on Windows a .cmd through cmd.exe), stopped at its timeout or its `signal`.
 * `group` (git's, mcpsigninrun.ts's and hookrun.ts's runs, off Windows): it runs in a process group of its own, and stopping it
 * stops the whole group, the helpers it started (git's remote-http, a hook's children) with it. On Windows the stop and the end
 * are launch.ts stopRun's: the command and all it started are asked to stop; what could not be is said by `leftRunning`.
 */
export function run(file: string, args: string[], options: { env?: NodeJS.ProcessEnv; cwd?: string; timeoutMs: number; group?: boolean } & RunOptions): Promise<RunResult> {
  const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
  const group = !!options.group && process.platform !== 'win32';
  const drainMs = options.drainMs && options.drainMs > 0 ? options.drainMs : 0;
  const graceMs = group && options.graceMs && options.graceMs > 0 ? options.graceMs : 0;
  return new Promise(done => {
    const out: Buffer[] = [], err: Buffer[] = [], arrived: string[] = [];
    let stopped: 'timeout' | 'aborted' | undefined;
    let cut = false;
    let ended = false;
    let leftRunning = false;
    let errMsg: string | undefined;
    let termSignal: NodeJS.Signals | undefined;
    let drain: NodeJS.Timeout | undefined;
    let child;
    try {
      child = start(file, args, { env: options.env, cwd: options.cwd, windowsHide: true, detached: group });
    } catch (error) {
      if (!options.catchStart) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      done({ code: 1, output: msg, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), reason: 'error', spawnError: msg });
      return;
    }
    const windows = process.platform === 'win32' ? stopRun<RunResult['code']>(child, (code, whole) => { leftRunning = !whole; end(code); }) : undefined;
    const grouped = windows ? undefined : stopGroup(child, group, graceMs, !!options.terminal);
    const kill = windows?.stop ?? grouped!.kill;
    const stop = (why: 'timeout' | 'aborted') => { if (ended) return; stopped ??= why; (grouped?.stop ?? kill)(); };
    const onAbort = () => stop('aborted');
    // Past maxBytes on either stream it ran, it just said too much: it is stopped, and what it said up to maxBytes is kept.
    const take = (chunks: Buffer[]) => {
      let size = 0;
      return (chunk: Buffer) => {
        const room = maxBytes - size;
        size += chunk.length;
        if (chunk.length <= room) {
          chunks.push(chunk);
          return;
        }
        if (room > 0) chunks.push(chunk.subarray(0, room));
        if (cut) return;
        cut = true;
        if (!ended) kill();
      };
    };
    const errSink = (() => {
      const put = take(err), keepLine = options.keepStderrLine;
      if (!keepLine) return { onData: put, flush: () => undefined };
      let pending: Buffer[] = [], pendingSize = 0;
      const accept = (line: Buffer) => {
        if (cut) return;
        // A single line past maxBytes fails closed regardless of how chunks split it.
        if (line.length > maxBytes || keepLine(line.toString('utf8').replace(/\r?\n$/, ''))) {
          // A short diagnostic must not keep an entire discarded packet buffer alive.
          put(line.byteLength === line.buffer.byteLength ? line : Buffer.from(line));
        }
      };
      const onData = (chunk: Buffer) => {
        if (cut) return;
        let at = 0;
        for (let nl = chunk.indexOf(10, at); nl >= 0; nl = chunk.indexOf(10, at)) {
          const piece = chunk.subarray(at, nl + 1);
          const line = pending.length ? Buffer.concat([...pending, piece]) : piece;
          pending = [];
          pendingSize = 0;
          accept(line);
          if (cut) return;
          at = nl + 1;
        }
        if (at < chunk.length) {
          const rest = chunk.subarray(at);
          pending.push(rest);
          pendingSize += rest.length;
          if (pendingSize > maxBytes) {
            const spill = pending.length === 1 ? pending[0]! : Buffer.concat(pending);
            pending = [];
            pendingSize = 0;
            put(spill);
          }
        }
      };
      const flush = () => {
        if (!pending.length) return;
        const last = pending.length === 1 ? pending[0]! : Buffer.concat(pending);
        pending = [];
        pendingSize = 0;
        accept(last);
      };
      return { onData, flush };
    })();
    const end = (code: RunResult['code']) => {
      if (ended) return;
      ended = true;
      errSink.flush();
      clearTimeout(timer);
      clearTimeout(drain);
      grouped?.clear();
      options.signal?.removeEventListener('abort', onAbort);
      if (drainMs) {
        if (group && child.pid) kill();
        child.stdout.destroy();
        child.stderr.destroy();
      }
      const stdout = Buffer.concat(out);
      const stderr = Buffer.concat(err);
      const output = `${stdout.toString('utf8')}${stderr.toString('utf8')}`.replace(/\r/g, '').trim();
      const also = { ...(leftRunning ? { leftRunning } : {}), ...(options.inOrder ? { inOrder: [...arrived, ...unended.map(stream => stream.text + stream.decoder.end())].join('') } : {}) };
      const sig = termSignal && !stopped && !cut ? { signal: termSignal } : {};
      if (cut) done({ code: 1, output: `${output.slice(-2000)}\n(output cut: more than ${maxBytes / 1024 / 1024} MB)`, stdout, stderr, reason: 'overflow', ...also });
      else if (errMsg !== undefined && (options.catchStart || !stopped)) done({ code, output, stdout, stderr, reason: code === 'missing' ? 'missing' : 'error', spawnError: errMsg, ...also });
      else if (stopped && (code !== 0 || drainMs)) done({ code: 'timeout', output, stdout, stderr, reason: stopped, ...also });
      else done({ code, output, stdout, stderr, ...also, ...sig });
    };
    const settle = windows?.settle ?? end;
    // inOrder: each stream's text held until a line of it ends, its whole lines then taken in the order they ended.
    const unended = [0, 1].map(() => ({ decoder: new StringDecoder('utf8'), text: '' }));
    const keep = (at: number, stream: (chunk: Buffer) => void) => (chunk: Buffer) => {
      const held = unended[at]!, text = options.inOrder ? held.text + held.decoder.write(chunk) : '', end = text.lastIndexOf('\n') + 1;
      if (end) { arrived.push(text.slice(0, end)); held.text = text.slice(end); } else held.text = text;
      stream(chunk);
    };
    child.stdout.on('data', keep(0, take(out)));
    child.stderr.on('data', keep(1, errSink.onData));
    child.on('error', error => {
      errMsg = error.message;
      settle(errorCode(error) === 'ENOENT' ? 'missing' : 1);
    });
    child.on('close', (code, sig) => {
      if (code === null && sig) termSignal = sig;
      settle(code ?? 1);
    });
    if (drainMs) {
      child.on('exit', (code, sig) => {
        if (code === null && sig) termSignal = sig;
        if (!ended) drain = setTimeout(() => settle(code ?? 1), drainMs);
      });
    }
    // A timeout of zero (or less) is none, as it was for execFile.
    const timer = options.timeoutMs > 0 ? setTimeout(() => stop('timeout'), options.timeoutMs) : undefined;
    if (options.signal?.aborted) onAbort(); else options.signal?.addEventListener('abort', onAbort, { once: true });
    // A command that ends without reading all its input (stopped, say) is no error here.
    child.stdin.on('error', () => undefined);
    if (options.input !== undefined) child.stdin.end(options.input);
  });
}

/**
 * Leading arguments for Git commands run through `git` / `runGit`: macOS and Linux pass only `core.hooksPath=/dev/null`;
 * Windows also passes `core.autocrlf=false`, `core.eol=lf` and `core.longpaths=true`, so a checkout keeps LF where a
 * repository does not say otherwise (a repository’s explicit `eol` attribute is still honoured) and paths past 260 characters
 * are allowed. Passed as `-c` flags rather than `GIT_CONFIG_COUNT`, which tests use for stand-in hosts.
 */
export const gitPrefix = (platform: NodeJS.Platform = process.platform): string[] =>
  platform === 'win32'
    ? ['-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', '-c', 'core.eol=lf', '-c', 'core.longpaths=true']
    : ['-c', 'core.hooksPath=/dev/null'];

/** Git run with hooks and prompts off: an SSH host, key or credential that would ask fails at once instead (MKT-05). */
const git = (args: string[], timeoutMs: number, options: RunOptions = {}) =>
  run('git', [...gitPrefix(), ...args], { timeoutMs, ...options, group: true, env: { ...gitEnv(), ...options.env } });
/** The same Git, for other features (the git repo of the Managed set, the plugin text: plugintext.ts): hooks and prompts off, this computer's own sign-in. */
export const runGit = (args: string[], timeoutMs = 60_000, options: RunOptions = {}) => git(args, timeoutMs, options);

/** What a Git source said when asked for access: ok, or one MKT-05 class with words a person can act on. */
export type AccessResult = { state: 'ok' } | { state: 'sign-in' | 'no-access' | 'unknown-host' | 'passphrase' | 'network' | 'git-missing' | 'xcode-license' | 'xcode-tools' | 'unclassified'; message: string };
/** Local Git setup failures that block any Git operation before a remote is even reached (missing Git, Xcode license, missing/invalid Apple developer tools). */
export type GitSetupFailure = { state: 'git-missing' | 'xcode-license' | 'xcode-tools'; message: string };

/** Why a Git command failed, in classes a person can act on (MKT-05). Where the server's answer fits more than one cause, the message names each. */
/** Git's words, without what it quotes (an address, a path): a port or folder there such as 40123 is no HTTP status. */
const gitSaid = (output: string) => output.toLowerCase().replace(/'[^'\n]*'/g, "''");
/** Output lines without Git's `remote:` prefix, keeping local Git and macOS developer-tool shim output separate from remote-prefixed progress lines. */
const localGitLines = (output: string) => output.split('\n').filter(line => !/^\s*remote:/i.test(line)).join('\n');
const XCODE_LICENSE = /have not agreed to the xcode\b[^\n]*\blicense|agreeing to the xcode(?:\/ios)? license requires admin privileges/;
const XCODE_LICENSE_CMD = /(?:please\s+(?:re-)?run\s+['"“‘`]?sudo\s+xcodebuild\s+-license['"”’`]?|\bxcode(?:\/ios)?\b[^\n]*\blicense\b[^\n]*\bsudo\s+xcodebuild\s+-license\b)/;
const XCODE_TOOLS = /\bxcrun:\s*error:\s*(?:invalid active developer path|active developer path\b[^\n]*does not exist|unable to find utility\b)|\bxcode-select:\s*(?:note:\s*no developer tools were found|error:\s*tool\b[^\n]*requires xcode)/;

/**
 * Local Git setup failure (missing Git, macOS Xcode license block, or missing/invalid Apple developer tools), checked ahead of
 * command-specific fallbacks (merge conflict, invalid branch name, missing commit/folder) so a blocked shim is never misreported.
 */
export function gitSetupFailure(code: number | 'timeout' | 'missing', output: string, place = 'marketplace'): GitSetupFailure | undefined {
  if (code === 'missing') return { state: 'git-missing', message: `Git is not installed, so this ${place} cannot be read. Install Git, then try again.` };
  const local = localGitLines(output), said = gitSaid(local);
  if (XCODE_LICENSE.test(said) || XCODE_LICENSE_CMD.test(local.toLowerCase())) return { state: 'xcode-license', message: XCODE_LICENSE_PROBLEM };
  if (XCODE_TOOLS.test(said)) return { state: 'xcode-tools', message: XCODE_TOOLS_PROBLEM };
  return undefined;
}

export function gitFailure(code: number | 'timeout' | 'missing', output: string, place = 'marketplace'): Exclude<AccessResult, { state: 'ok' }> {
  const setup = gitSetupFailure(code, output, place);
  if (setup) return setup;
  const text = gitSaid(output);
  if (code === 'timeout' || /could not resolve host|timed out|connection refused|could not connect to server|network is unreachable|no route to host|failed to connect/.test(text)) return { state: 'network', message: `Can’t reach the ${place}. Check your connection; a company ${place} may need its network or VPN.` };
  if (/host key verification failed/.test(text)) return { state: 'unknown-host', message: 'This SSH host is not known on this computer yet. Connect to it once in a terminal (for example `ssh -T git@host`) and compare its fingerprint; Central Knot never changes known_hosts.' };
  if (/passphrase/.test(text)) return { state: 'passphrase', message: 'Your SSH key needs its passphrase. Add it to your SSH agent, then try again.' };
  if (/remote branch .* not found/.test(text)) return { state: 'no-access', message: `The ${place} has no branch or tag by that name now.` };
  if (/authentication failed|could not read username|terminal prompts disabled|\b40[13]\b|permission denied \(publickey/.test(text)) return { state: 'sign-in', message: 'Sign-in needed, or no repository there: the server doesn’t say which. Check the address, and use credentials that already work for Git on this computer, then try again.' };
  if (/repository not found|not found|\b404\b|does not appear to be a git repository|access denied/.test(text)) return { state: 'no-access', message: 'No access, or no repository there: the server doesn’t say which. Check the address and that your account can read it.' };
  return { state: 'unclassified', message: output.split('\n').slice(-3).join(' ').slice(0, 400) || 'Git failed without saying why.' };
}

/** Why a Git command failed, in words a person can act on (MKT-05). */
export const whyGitFailed = (code: number | 'timeout' | 'missing', output: string, place?: string): string => gitFailure(code, output, place).message;

/**
 * Whether this computer can read a Git source, asked with `git ls-remote` before Add reads it and before a tool is told
 * to fetch it, because a tool's own fetch fails silently (MKT-05). Ok proves access from Central Knot only; a tool's own
 * result still decides an install. Checks made with one context's `checked` are made once per source.
 */
export function checkAccess(context: PluginContext, source: string): Promise<AccessResult> {
  const url = fetchUrl(source);
  const ask = async (): Promise<AccessResult> => {
    const listed = await git(['ls-remote', '--quiet', '--', url, 'HEAD'], context.timeoutMs ?? 20_000);
    return listed.code === 0 ? { state: 'ok' } : gitFailure(listed.code, listed.output);
  };
  if (!context.checked) return ask();
  if (!context.checked.has(url)) context.checked.set(url, ask());
  return context.checked.get(url)!;
}

/** Why a push failed: the repo moved on, or this account can't write there; anything else as whyGitFailed says. */
export function whyPushFailed(code: number | 'timeout' | 'missing', output: string, place = 'repo'): string {
  const setup = gitSetupFailure(code, output, place);
  if (setup) return setup.message;
  const text = gitSaid(output);
  // Refusals first: a protected branch also says "rejected", and pulling again would not help.
  if (/read-only|\b403\b|denied|not allowed|protected branch|pre-receive hook declined/.test(text)) return `The ${place} did not accept the push: your account may only be able to read it, or the branch is protected. Nothing changed here.`;
  if (/non-fast-forward|fetch first|stale info/.test(text)) return `The ${place} changed just now. Pull, then push again.`;
  return whyGitFailed(code, output, place);
}

// ---------- Catalog ----------

/** Where Central Knot keeps its copy of a Git marketplace, by its URL. */
export const catalogFolder = (context: Pick<PluginContext, 'dataDir'>, source: string) => join(context.dataDir, 'catalogs', createHash('sha256').update(fetchUrl(source)).digest('hex').slice(0, 24));

/** Leftover stage folders of `target` (a clone stopped when the app quit), removed before a new clone of it. */
async function dropStages(target: string): Promise<void> {
  const stagePrefix = `${basename(target)}.`;
  const siblings = await readdir(dirname(target)).catch(() => [] as string[]);
  await Promise.all(siblings.filter(name => name.startsWith(stagePrefix)).map(name => rm(join(dirname(target), name), { recursive: true, force: true })));
}

/** Copies being made right now, by target folder: two reads of one repository at once share one clone instead of racing on its folder. */
const copying = new Map<string, Promise<string | undefined>>();

/**
 * A fresh shallow copy of a Git repository, with hooks, submodules and prompts off, swapped into `target` only once
 * complete. Returns a problem to show (why Git failed, in words a person can act on: MKT-05), or undefined when the copy
 * is in place. A copy of the same target already being made is shared, not started again.
 */
function shallowClone(context: PluginContext, url: string, target: string, want: CloneWant = {}): Promise<string | undefined> {
  const pending = copying.get(target) ?? cloneInto(context, url, target, want).finally(() => copying.delete(target));
  copying.set(target, pending);
  return pending;
}

/**
 * What a copy must be: on a branch or tag (`ref`), at a pinned commit (`sha`), and passing `check` (given the new copy's
 * folder, it returns a problem or undefined). A copy that fails any of them never replaces the one already there. `place`:
 * what a failure calls the repository ("marketplace", the default; "source").
 */
interface CloneWant { ref?: string; sha?: string; check?: (folder: string) => Promise<string | undefined>; place?: string }

/**
 * A source's copy (sources.ts): the same shallow copy a marketplace gets, hooks, submodules and prompts off, put at `target` only
 * once whole, on `ref` when one is given. Returns why Git failed, in words a person can act on, or undefined when it is there.
 */
export const copySource = (url: string, target: string, ref?: string, timeoutMs?: number) =>
  shallowClone({ home: '', dataDir: '', binaries: {}, timeoutMs }, url, target, { ref, place: 'source' });

async function cloneInto(context: PluginContext, url: string, target: string, { ref, sha, check, place }: CloneWant): Promise<string | undefined> {
  const stage = `${target}.${randomUUID()}`;
  await mkdir(dirname(target), { recursive: true });
  await dropStages(target);
  const timeoutMs = context.timeoutMs ?? 60_000;
  const cloned = await git(['clone', '--depth', '1', '--no-recurse-submodules', '--quiet', ...(ref ? ['--branch', ref] : []), '--', url, stage], timeoutMs);
  if (cloned.code !== 0) {
    await rm(stage, { recursive: true, force: true });
    return whyGitFailed(cloned.code, cloned.output, place);
  }
  // A pinned commit is checked out in the stage too: the copy takes its place only when it is exactly what was asked for.
  if (sha) {
    const fetched = await git(['-C', stage, 'fetch', '--depth', '1', '--quiet', 'origin', sha], timeoutMs);
    const checked = fetched.code === 0 ? await git(['-C', stage, 'checkout', '--quiet', '--detach', 'FETCH_HEAD'], timeoutMs) : fetched;
    if (checked.code !== 0) { await rm(stage, { recursive: true, force: true }); return gitSetupFailure(checked.code, checked.output, place)?.message ?? `The commit it names (${sha.slice(0, 12)}) could not be read.`; }
  }
  const refused = check ? await check(stage) : undefined;
  if (refused) { await rm(stage, { recursive: true, force: true }); return refused; }
  await rm(target, { recursive: true, force: true });
  await rename(stage, target);
  return undefined;
}

/** Where a plugin kept in another repository is copied to, by its URL, branch and commit. */
export const remoteCopyFolder = (context: PluginContext, remote: { url: string; ref?: string; sha?: string }) =>
  join(context.dataDir, 'remote', createHash('sha256').update(`${remote.url}\u0000${remote.ref ?? ''}\u0000${remote.sha ?? ''}`).digest('hex').slice(0, 24));

/**
 * A plugin kept in its own repository, read so its page can show what it holds: a shallow copy kept with Central Knot's
 * other copies, made once and made again after its marketplace is refreshed (the copy is dropped then). Only https Git
 * URLs reach here; a pinned commit (`sha`) is checked out before the copy is used. Nothing in it is run.
 */
export async function readRemotePlugin(context: PluginContext, remote: { url: string; path: string; ref?: string; sha?: string }): Promise<{ folder: string; root: string } | { problem: string }> {
  const root = remoteCopyFolder(context, remote);
  if (!(await stat(root).then(() => true, () => false))) {
    const problem = await shallowClone(context, remote.url, root, { ref: remote.ref, sha: remote.sha });
    if (problem) return { problem };
  }
  const folder = resolve(root, remote.path || '.');
  return (await inside(root, folder)) ? { folder, root } : { problem: 'Its folder is outside its repository.' };
}

/** Reads a marketplace: a folder directly, a Git source through a fresh shallow clone with hooks off. Nothing in it is run. */
export async function readCatalog(context: PluginContext, source: string): Promise<Catalog> {
  const kind = isFolder(source) ? 'folder' : 'git';
  let root = source;
  if (kind === 'git') {
    const target = catalogFolder(context, source);
    // A fetched copy that isn't a readable marketplace never replaces the last good one, which stays browsable.
    const problem = await shallowClone(context, fetchUrl(source), target, { check: async folder => (await parseCatalog(folder, source, kind, { counts: false })).problem });
    if (problem) return { name: '', source, kind, fetchedAt: new Date().toISOString(), plugins: [], problem };
    root = target;
  }
  return parseCatalog(root, source, kind);
}

/** The last fetched copy of a Git catalog, if any, so it stays browsable when the source can't be reached (MKT-04). */
export async function cachedCatalog(context: PluginContext, source: string, { counts = true } = {}): Promise<Catalog | undefined> {
  if (isFolder(source)) return undefined;
  const target = catalogFolder(context, source);
  const fetched = await stat(join(target, MANIFEST)).catch(() => stat(join(target, CODEX_MANIFEST))).catch(() => undefined);
  if (!fetched) return undefined;
  return { ...(await parseCatalog(target, source, 'git', { counts })), fetchedAt: fetched.mtime.toISOString() };
}

/** Why Copilot CLI would refuse a whole marketplace because of this one entry's source (MKT-06), if it would. */
function copilotRefusal(name: string, where: unknown): string | undefined {
  const source = record(where);
  if (!source) return undefined;
  if (['npm', 'pip', 'archive'].includes(text(source.source))) return `Copilot CLI refuses a marketplace with ${text(source.source) === 'pip' ? 'a' : 'an'} ${text(source.source)} plugin source (“${name}”).`;
  if (/^[\w.-]+@[\w.-]+:/.test(text(source.url))) return `Copilot CLI refuses a marketplace with an SCP-style plugin URL (“${name}”).`;
  return undefined;
}

/**
 * One marketplace.json entry as a plugin the page can show, or undefined when its name isn't one the tools accept. A
 * plugin stored in the marketplace (a string `source`) gets its folder and counts; one kept elsewhere gets where it lives.
 */
async function catalogEntry(item: Record<string, unknown>, root: string, pluginRoot: string, counts: boolean, codex: boolean, keepContents: boolean): Promise<CatalogPlugin | undefined> {
  if (typeof item.name !== 'string' || !SAFE_NAME.test(item.name)) return undefined;
  const author = text(item.author) || text(record(item.author)?.name);
  const words = [...(strings(item.keywords) ?? []), ...(strings(item.tags) ?? [])];
  const plugin: CatalogPlugin = {
    name: item.name, description: text(item.description), version: text(item.version) || undefined, displayName: text(item.displayName) || undefined,
    category: text(item.category) || undefined, author: author || undefined, homepage: isHttps(item.homepage) ? item.homepage : undefined,
    license: text(item.license) || undefined, keywords: words.length ? [...new Set(words)] : undefined, from: sourceOf(item.source), remote: remoteOf(item.source), entry: item,
  };
  // Codex's own marketplaces name a plugin kept in them as { "source": "local", "path": "./plugins/name" }.
  const local = codex && record(item.source)?.source === 'local' ? text(record(item.source)?.path) : '';
  if (local) plugin.from = undefined;
  if (typeof item.source === 'string' || local) {
    const where = local || String(item.source);
    // marketplace.json's metadata.pluginRoot is the folder a bare name ("formatter") is looked up in; a path that says
    // where it starts ("./plugins/formatter", "../shared") is taken from the marketplace's root as written.
    const folder = resolve(root, pluginRoot && !where.startsWith('./') && !where.startsWith('../') ? join(pluginRoot, where) : where);
    // A path outside the marketplace, through a link or not, is not read.
    if (await inside(root, folder)) {
      plugin.folder = folder;
      plugin.isMarketplaceRoot = resolve(folder) === resolve(root) || undefined;
      // A Codex marketplace's plugin is read as Codex reads it, by its .codex-plugin manifest.
      const codexOwn = codex ? await codexManifest(folder, undefined, root) : undefined;
      const contents = counts ? await pluginContents(folder, item, root, { atMarketplaceRoot: !!plugin.isMarketplaceRoot, codex: codexOwn }) : undefined;
      if (contents) {
        plugin.components = componentsFrom(contents);
        if (contents.onlyInstructions) plugin.onlyInstructions = true;
        const total = contents.skills.length + contents.commands.length + contents.agents.length + contents.instructions.length
          + contents.mcpServers.length + contents.hooks.length + contents.lspServers.length + (contents.bin ? 1 : 0);
        if (contents.hooksUnread?.length) plugin.partsIncomplete = true;
        else if (total > 0) plugin.partCount = total;
      }
      if (contents && keepContents) plugin.contents = contents;
      // Its plugin.json's version wins over the entry's, as Claude Code reads them (the counts' read already applied that).
      const fromFiles = contents ? contents.version : text((codexOwn ?? await pluginManifest(folder, root))?.version);
      if (fromFiles) plugin.version = fromFiles;
    }
  }
  return plugin;
}

/** At most this many plugins' files are read at once while a catalog is read. */
const READS_AT_ONCE = 8;
/** `work` for every item, at most `limit` at a time, results in the items' order. */
export async function eachLimited<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const at = next++; results[at] = await work(items[at]!); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Reads the marketplace.json in `root` (a folder, or Central Knot's copy of a Git marketplace) into a catalog: its name,
 * owner and description, and its plugins sorted by name. A file that is missing, outside `root`, unreadable or misnamed
 * gives a catalog with no plugins and a `problem` to show. Nothing is fetched or run. `counts: false` skips reading each
 * plugin's files for the counts its row shows; installing and reading one plugin's page don't need them. `keepContents`
 * keeps that read on each plugin kept in the marketplace (`contents`: the plugin text's, plugintext.ts).
 */
export async function parseCatalog(root: string, source: string, kind: Catalog['kind'], { counts = true, keepContents = false } = {}): Promise<Catalog> {
  const fetchedAt = new Date().toISOString();
  const failed = (problem: string): Catalog => ({ name: '', source, kind, fetchedAt, plugins: [], problem });
  const read = await readManifest(root);
  if ('problem' in read) return failed(read.problem);
  const { manifest } = read;
  const name = text(manifest.name);
  if (!name) return failed('Its marketplace.json has no name.');
  // Names reach each tool's command line as plugin@marketplace: anything that could read as an option is not offered.
  if (!SAFE_NAME.test(name)) return failed(`Its name (“${name.slice(0, 60)}”) isn’t one the tools accept.`);
  const metadata = record(manifest.metadata);
  const entries = (Array.isArray(manifest.plugins) ? manifest.plugins : []).map(record).filter((item): item is Record<string, unknown> => !!item);
  const plugins = (await eachLimited(entries, READS_AT_ONCE, item => catalogEntry(item, root, text(metadata?.pluginRoot), counts, read.codexOnly, keepContents))).filter((plugin): plugin is CatalogPlugin => !!plugin);
  const copilotRefuses = read.codexOnly ? undefined : entries.map(item => copilotRefusal(text(item.name), item.source)).find(Boolean);
  const codexOnly = read.codexOnly ? `Only Codex reads this marketplace: it has Codex’s ${CODEX_MANIFEST}, not ${MANIFEST}.` : undefined;
  return { name, source, kind, fetchedAt, root, owner: text(record(manifest.owner)?.name) || undefined, description: text(manifest.description) || text(metadata?.description) || undefined,
    copilotRefuses, codexOnly, plugins: plugins.sort((first, second) => first.name.localeCompare(second.name)) };
}

// ---------- What each tool has ----------

const configRootOf = (context: Pick<PluginContext, 'home' | 'overrides'>, tool: HarnessId) => configRoot(harnesses[tool], context.home, context.overrides?.[tool]);

/** A tool's JSON record as an object; Copilot's config.json starts with `//` comment lines, which are dropped first. */
async function readJson(path: string): Promise<Record<string, unknown> | undefined> {
  try { return parseObject(withoutBom(await readFile(path, 'utf8')).replace(/^\s*\/\/.*$/gm, '')); } catch { return undefined; }
}
/** A JSON file's object, read once per context; `unread` when the file is there and doesn't read as one (a missing file is read, and holds none). */
const jsonFile = (context: PluginContext, path: string) => once(context, `json:${path}`, async () => {
  try { const value = parseObject(withoutBom(await readFile(path, 'utf8')).replace(/^\s*\/\/.*$/gm, '')); return { value, unread: !value }; }
  catch (error) { return { value: undefined, unread: errorCode(error) !== 'ENOENT' }; }
});
const recordJson = async (context: PluginContext, path: string) => (await jsonFile(context, path)).value;
type CodexTables = Record<'marketplaces' | 'plugins', Record<string, Record<string, TomlValue>>> & { skills: CodexSkillSwitch[]; skillsInline: boolean; /** config.toml is there and couldn't be read. */ unread: boolean;
  /** The plugins with tables under their own (`[plugins."ID".mcp_servers.NAME]`, its `.env`). */ nested: Set<string> };
/** Codex's `[marketplaces.NAME]` and `[plugins."ID"]` tables from its config.toml, by name, and its skill switches. Empty when it can't be read. */
const codexTables = (context: PluginContext, root: string) => once(context, `codex:${root}`, async (): Promise<CodexTables> => {
  const found: CodexTables = { marketplaces: Object.create(null), plugins: Object.create(null), skills: [], skillsInline: false, unread: false, nested: new Set() };
  try {
    const tables = readTomlTables(await readFile(join(root, 'config.toml'), 'utf8'));
    for (const table of tables) {
      const [kind, name, ...deeper] = table.path;
      if ((kind === 'marketplaces' || kind === 'plugins') && name && !deeper.length && !table.array) found[kind][name] = Object.fromEntries(table.entries.map(entry => [entry.key, entry.value]));
      if (kind === 'plugins' && name && deeper.length) found.nested.add(name);
    }
    ({ switches: found.skills, inline: found.skillsInline } = codexSkillSwitches(tables));
  } catch (error) { found.unread = errorCode(error) !== 'ENOENT'; /* missing, or not TOML this reader can follow: nothing registered */ }
  return found;
});

/**
 * InstallState `ownSettings`: settings a tool keeps of its own for an installed plugin, which its uninstall deletes and an install
 * doesn't bring back (measured on Claude Code 2.1.332 and Codex 0.169.1): Claude Code's saved options, Codex's plugin table.
 * Copilot CLI's switches for a plugin outlive its uninstall.
 */
const ownSettings = (kept: boolean | 'unknown') => (kept ? { ownSettings: kept === true ? true as const : kept } : {});

/**
 * The marketplaces a tool already has, as added there: no setup needed to browse them. Claude Code records the ones its
 * own command added in plugins/known_marketplaces.json; Claude Code and Copilot CLI also read extraKnownMarketplaces in
 * settings.json; Codex keeps `[marketplaces.NAME]` tables in config.toml.
 */
export async function registeredMarketplaces(context: PluginContext, tool: PluginTool): Promise<{ name: string; source: string }[]> {
  return (await registrations(context, tool)).entries;
}
/** A tool's marketplaces as registeredMarketplaces reads them, and whether a file they are read from is there and couldn't be read: one read for both. */
export async function registrations(context: PluginContext, tool: PluginTool): Promise<{ entries: { name: string; source: string }[]; unread: boolean }> {
  const root = configRootOf(context, tool);
  if (tool === 'codex-cli') {
    const tables = await codexTables(context, root);
    return { entries: Object.entries(tables.marketplaces).map(([name, entry]) => ({ name, source: text(entry.source) })).filter(entry => entry.source), unread: tables.unread };
  }
  const known = tool === 'claude-cli' ? await jsonFile(context, join(root, 'plugins/known_marketplaces.json')) : undefined, settings = await jsonFile(context, join(root, 'settings.json'));
  const found = new Map<string, string>();
  for (const [name, entry] of [known?.value, record(settings.value?.extraKnownMarketplaces)].flatMap(list => Object.entries(list ?? {}))) {
    const source = record(record(entry)?.source);
    const where = text(source?.url) || text(source?.path) || text(source?.repo);
    if (where && !found.has(name)) found.set(name, where);
  }
  return { entries: [...found].map(([name, source]) => ({ name, source })), unread: settings.unread || !!known?.unread };
}

const folderState = (path: string) => readdir(path).then(list => (list.length > 0 ? 'has-files' as const : 'missing' as const),
  error => (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR' ? 'missing' as const : 'unreadable' as const));
const notKnown = (tool: PluginTool, state: 'has-files' | 'missing' | 'unreadable', missing: string): InstallState =>
  state === 'unreadable' ? { state: 'not-known', reason: `${toolNames[tool]} lists it, but its files couldn’t be read.`, unreadable: true } : { state: 'not-known', reason: missing };

/** Each file of a tool's own plugin record that exists on disk and couldn't be read or parsed (pluginrecord.ts row 1). */
export async function unreadableRecordFiles(context: PluginContext, tool: PluginTool): Promise<string[]> {
  const bad: string[] = [];
  for (const path of pluginRecordFiles(context, tool)) {
    let text: string;
    try { text = await readFile(path, 'utf8'); } catch (error) { if (errorCode(error) !== 'ENOENT') bad.push(path); continue; }
    if (tool !== 'codex-cli') { if (!parseObject(withoutBom(text).replace(/^\s*\/\/.*$/gm, ''))) bad.push(path); }
    else { try { readTomlTables(text); } catch { bad.push(path); } }
  }
  return bad;
}
/** Whether a tool's own records of its plugins can be read: each file it keeps them in is absent (nothing installed) or reads. */
export const recordReadable = async (context: PluginContext, tool: PluginTool): Promise<boolean> => !(await unreadableRecordFiles(context, tool)).length;

/** The marketplace a tool has under a name, as the source it was added from. */
async function registeredSource(context: PluginContext, tool: PluginTool, marketplace: string): Promise<string | undefined> {
  return (await registeredMarketplaces(context, tool)).find(entry => entry.name === marketplace)?.source;
}

/**
 * The source of a different marketplace the tool already has under this name, if it has one. Central Knot never installs
 * from, uninstalls from or replaces such a marketplace: it is "held".
 */
export async function heldBy(context: PluginContext, tool: PluginTool, marketplace: string, source: string): Promise<string | undefined> {
  const registered = await registeredSource(context, tool, marketplace);
  return registered && !sameSource(registered, source) ? registered : undefined;
}

/**
 * The version of a tool's installed copy: what the tool recorded, else what the copy's own manifest says (for a Codex
 * copy, `codex`, the one manifest Codex reads). Claude Code records "unknown" or a commit hash for a plugin without a
 * version, and Codex names such a copy's folder "local" or for a commit, so a commit hash is taken as no version (a real
 * version that looks like one, such as "deadbeef", is then read from the manifest instead). So are hashes joined by "-"
 * (a git-subdir plugin's commit and the hash of its path).
 */
async function copyVersion(recorded: unknown, path: string, codex = false): Promise<string | undefined> {
  const said = text(recorded);
  if (said && said !== 'unknown' && !said.split('-').every(isCommitHash)) return said;
  return text((codex ? await codexManifest(path) : await pluginManifest(path))?.version) || undefined;
}

const folderCatalog = (context: PluginContext, folderPath: string) => once(context, `catalog:${folderPath}`, () => parseCatalog(folderPath, folderPath, 'folder', { counts: false }));
/** A plugin as the folder marketplace at `folderPath` lists it, read once per request; `folder` is set when its files are kept there. */
const folderItem = async (context: PluginContext, folderPath: string, plugin: string): Promise<CatalogPlugin | undefined> =>
  (await folderCatalog(context, folderPath)).plugins.find(candidate => candidate.name === plugin);

/**
 * Installed only with files at the path the tool records; an enabled record with no files is Not known yet (PLG-03), while
 * Copilot CLI's live `false` record with no files (folder gone or empty) is not installed. Never scans.
 * `entry` (the plugin's marketplace.json entry) says where its skills are, for the skills an installed copy holds.
 */
export async function installState(context: PluginContext, tool: PluginTool, marketplace: string, plugin: string, entry?: Record<string, unknown>): Promise<InstallState> {
  const root = configRootOf(context, tool);
  const id = `${plugin}@${marketplace}`;
  switch (tool) {
    case 'claude-cli': {
      // Only the user scope counts: it is the one Central Knot installs to (--scope user) and the one `uninstall` removes.
      // A plugin installed for one project only is not installed for this person everywhere.
      const listed = record((await recordJson(context, join(root, 'plugins/installed_plugins.json')))?.plugins)?.[id];
      const user = (Array.isArray(listed) ? listed : []).map(record).find(entry => entry?.scope === 'user');
      const path = text(user?.installPath);
      if (!path) return { state: 'not-installed' };
      // A plugin kept in a local folder marketplace is loaded from that folder at each start, whatever its record says
      // (Claude Code 2.1.321 records a cache copy and its version then, but reads the folder): the catalog's version counts.
      const settingsRead = await jsonFile(context, join(root, 'settings.json'));
      const settings = settingsRead.value;
      const lists = [await recordJson(context, join(root, 'plugins/known_marketplaces.json')), record(settings?.extraKnownMarketplaces)];
      const source = lists.map(list => record(record(list?.[marketplace])?.source)).find(Boolean);
      const live = source?.source === 'directory' && text(source.path) ? await folderItem(context, text(source.path), plugin) : undefined;
      // Options saved for it (as hookrun.ts claudePluginOptions reads them), declared by this copy or an earlier one.
      const own = ownSettings(settingsRead.unread ? 'unknown' : Object.keys(record(record(record(settings?.pluginConfigs)?.[id])?.options) ?? {}).length > 0);
      const liveState = live?.folder ? await folderState(live.folder) : undefined;
      if (live?.folder && liveState === 'has-files') return { state: 'installed', path: live.folder, live: true, ...(live.version ? { version: live.version } : {}), ...own };
      const cacheState = liveState === 'unreadable' ? 'unreadable' : await folderState(path);
      return cacheState === 'has-files' ? { state: 'installed', path, version: await copyVersion(user?.version, path), ...own } : notKnown(tool, cacheState, 'Claude Code lists it, but its files are not where it records them.');
    }
    case 'copilot-cli': {
      const settingsOf = () => recordJson(context, join(root, 'settings.json'));
      const listed = (await recordJson(context, join(root, 'config.json')))?.installedPlugins;
      const listing = (Array.isArray(listed) ? listed : []).map(record).find(item => item?.name === plugin && item.marketplace === marketplace);
      const cache = text(listing?.cache_path);
      const cacheState = cache ? await folderState(cache) : undefined;
      if (cache) return cacheState === 'has-files' ? installedCopy(cache, entry, { live: false, version: await copyVersion(listing?.version, cache), readAs: { skillsListReplaces: true } }, async skills => copilotSkillsOff(await settingsOf(), plugin, skills)) : notKnown(tool, cacheState!, 'Copilot CLI lists it, but its files are not where it records them.');
      // A plugin from a local folder marketplace is loaded live from that folder: nothing is copied. Its only record is
      // enabledPlugins: true when on, false when off (uninstall sets it to false; its folder, data and switches stay).
      const settings = await settingsOf();
      const enabled = record(settings?.enabledPlugins)?.[id];
      const source = record(record(record(settings?.extraKnownMarketplaces)?.[marketplace])?.source);
      const folderPath = text(source?.path);
      if (typeof enabled === 'boolean' && source?.source === 'directory' && folderPath) {
        const item = await folderItem(context, folderPath, plugin);
        const folder = item?.folder;
        const liveState = folder ? await folderState(folder) : 'missing';
        if (folder && liveState === 'has-files') {
          const copy = await installedCopy(folder, item.entry ?? entry, { live: true, version: item.version, readAs: { skillsListReplaces: true } }, async skills => copilotSkillsOff(settings, plugin, skills));
          return enabled ? copy : { ...copy, off: true };
        }
        if (enabled) return notKnown(tool, liveState, 'Copilot CLI lists it, but the folder it loads from is gone.');
      }
      return { state: 'not-installed' };
    }
    case 'codex-cli': {
      const tables = await codexTables(context, root);
      if (!tables.plugins[id]) return { state: 'not-installed' };
      const cache = join(root, 'plugins/cache', marketplace, plugin);
      const entries = await readdir(cache).catch(error => (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR' ? [] as string[] : 'unreadable' as const));
      const version = Array.isArray(entries) ? activeCodexVersion(entries) : undefined;
      const folder = version && join(cache, version);
      const copyState = entries === 'unreadable' ? 'unreadable' : folder ? await folderState(folder) : 'missing';
      if (folder && copyState === 'has-files') {
        // Codex names each copy's folder for its version; "local" (no version) and a commit prefix (its curated plugins)
        // name none, so the copy's manifest gives it (see copyVersion).
        const copy = await installedCopy(folder, entry, { live: false, version: await copyVersion(version === 'local' ? undefined : version, folder, true), readAs: { codex: await codexManifest(folder) } }, skills => codexSkillsOff(tables.skills, plugin, folder, skills));
        // Its table holding more than the switch an install writes (`enabled`), or tables under it: a server's switch or own settings.
        const own = ownSettings(Object.keys(tables.plugins[id]!).some(key => key !== 'enabled') || tables.nested.has(id));
        return { ...copy, ...own, ...(tables.skillsInline ? { switchesHeld: INLINE_SKILLS_CONFIG } : {}) };
      }
      return notKnown(tool, copyState, 'Codex lists it, but its files are not in its plugin cache.');
    }
  }
}


// ---------- Claude Code's Anthropic Directory ----------

/**
 * A plugin's repository and folder as Claude Code keys the Anthropic Directory: "github.com/owner/repo#path", the
 * repository in lowercase, the folder as written (its catalog has "…#HubSpot-Sales"): keys are compared ignoring case.
 * Undefined for an address that names no host (a local folder).
 */
export function repositoryKey(url: string, path = ''): string | undefined {
  const address = url.trim();
  const scp = /^[\w.-]+@([\w.-]+):(?!\/\/)(.+)$/.exec(address);
  let where: string;
  if (scp) where = `${scp[1]}/${scp[2]}`;
  else {
    try { const parsed = new URL(address); if (!parsed.hostname) return undefined; where = `${parsed.hostname}${parsed.pathname}`; } catch { return undefined; }
  }
  const repo = where.replace(/\/+$/, '').replace(/\.git$/i, '');
  const folder = path.replace(/\\/g, '/').replace(/^(\.?\/)+/, '').replace(/\/+$/, '');
  return `${repo.toLowerCase()}#${folder}`;
}

/** A marketplace plugin's repository key: where its entry says it lives, or, kept in a Git marketplace, that repository and its folder there. */
function catalogKey(catalog: Catalog, item: CatalogPlugin): string | undefined {
  if (item.remote) return repositoryKey(item.remote.url, item.remote.path);
  if (catalog.kind !== 'git' || !catalog.root || !item.folder) return undefined;
  return repositoryKey(fetchUrl(catalog.source), relative(catalog.root, item.folder));
}

/**
 * Claude Code's copy of a marketplace plugin from the Anthropic Directory, if it has one: a user-scope install there
 * whose repository key is the plugin's. Claude Code counts the two as the same plugin and won't install it from the
 * marketplace too ("already installed from Anthropic Directory … Nothing to install", exit 0, 2.1.322), so it is
 * installed, from the directory. Its key is on the install record, or in plugin-directory-bindings.json.
 */
export async function fromDirectory(context: PluginContext, catalog: Catalog, item: CatalogPlugin): Promise<InstallState | undefined> {
  const key = catalogKey(catalog, item)?.toLowerCase();
  if (!key) return undefined;
  const root = configRootOf(context, 'claude-cli');
  const listed = record((await recordJson(context, join(root, 'plugins/installed_plugins.json')))?.plugins) ?? {};
  const bindings = record((await recordJson(context, join(root, 'plugins/plugin-directory-bindings.json')))?.bindings);
  for (const [id, entries] of Object.entries(listed)) {
    const names = idParts(id);
    if (names?.marketplace !== DIRECTORY) continue;
    const user = (Array.isArray(entries) ? entries : []).map(record).find(entry => entry?.scope === 'user');
    const bound = text(user?.directoryRepositoryKey) || text(record(bindings?.[id])?.repositoryKey);
    if (!user || bound.toLowerCase() !== key) continue;
    const state = await installState(context, 'claude-cli', DIRECTORY, names.plugin, item.entry);
    // Claude Code refuses the marketplace's copy while it lists the directory's, files or not: no Install to offer here.
    if (state.state !== 'installed') return { state: 'held', reason: `Claude Code lists it as ${id}, from the Anthropic Directory, but its files are not where it records them. Reinstall it in Claude Code (/plugin).` };
    // Claude Code records a directory copy's version as the release and the commit's first 12 digits: the release is the version.
    const sha = text(user.gitCommitSha);
    const version = state.version?.replace(/-([0-9a-f]{7,40})$/i, (whole, digits: string) => (sha && sha.toLowerCase().startsWith(digits.toLowerCase()) ? '' : whole));
    return { ...state, directory: id, ...(version ? { version } : {}) };
  }
  return undefined;
}

/** One plugin a tool has installed, as its own records say: its copy (installState), whether the whole plugin is off there, and its marketplace entry where the tool's copy of the marketplace is readable. */
export interface ToolPlugin { plugin: string; marketplace: string; state: InstallState; off: boolean; entry?: Record<string, unknown>; atMarketplaceRoot?: boolean }

/** plugin@marketplace as its two names, when both are names the tools accept (they become folder names below). */
function idParts(id: string): { plugin: string; marketplace: string } | undefined {
  const at = id.lastIndexOf('@');
  const plugin = id.slice(0, at), marketplace = id.slice(at + 1);
  return at > 0 && SAFE_NAME.test(plugin) && SAFE_NAME.test(marketplace) ? { plugin, marketplace } : undefined;
}

/**
 * Every plugin a tool has installed, whatever marketplace it came from (one added with the tool's own /plugin command counts
 * the same), read from files only. Claude Code: user-scope entries of installed_plugins.json, off when settings.json
 * enabledPlugins says false; its entry from the marketplace copy known_marketplaces.json names. Copilot CLI: config.json
 * installedPlugins (off: `enabled: false`), and plugins from a folder marketplace, which only settings.json enabledPlugins
 * records (off: false, while its folder exists). Codex: [plugins."ID"] tables, off with `enabled = false`.
 */
export async function installedPlugins(context: PluginContext, tool: PluginTool): Promise<ToolPlugin[]> {
  const root = configRootOf(context, tool);
  const settings = () => recordJson(context, join(root, 'settings.json'));
  const each = async (ids: string[], read: (names: { plugin: string; marketplace: string }, id: string) => Promise<ToolPlugin | undefined>) =>
    (await Promise.all([...new Set(ids)].map(id => { const names = idParts(id); return names ? read(names, id) : undefined; }))).filter((found): found is ToolPlugin => !!found);
  switch (tool) {
    case 'claude-cli': {
      const listed = record((await recordJson(context, join(root, 'plugins/installed_plugins.json')))?.plugins) ?? {};
      const known = await recordJson(context, join(root, 'plugins/known_marketplaces.json'));
      const enabled = record((await settings())?.enabledPlugins);
      const users = Object.keys(listed).filter(id => (Array.isArray(listed[id]) ? listed[id] as unknown[] : []).some(entry => record(entry)?.scope === 'user'));
      return each(users, async ({ plugin, marketplace }, id) => {
        const where = text(record(known?.[marketplace])?.installLocation) || text(record(record(known?.[marketplace])?.source)?.path);
        const item = where ? await folderItem(context, where, plugin) : undefined;
        return { plugin, marketplace, state: await installState(context, tool, marketplace, plugin, item?.entry), off: enabled?.[id] === false, entry: item?.entry, atMarketplaceRoot: item?.isMarketplaceRoot };
      });
    }
    case 'copilot-cli': {
      const listed = (await recordJson(context, join(root, 'config.json')))?.installedPlugins;
      const cached = (Array.isArray(listed) ? listed : []).map(record).filter((item): item is Record<string, unknown> => !!item && !!text(item.name) && !!text(item.marketplace));
      const found = await each(cached.map(item => `${text(item.name)}@${text(item.marketplace)}`), async ({ plugin, marketplace }) =>
        ({ plugin, marketplace, state: await installState(context, tool, marketplace, plugin), off: cached.some(item => item.name === plugin && item.marketplace === marketplace && item.enabled === false) }));
      // A folder marketplace's plugin is loaded live from that folder and recorded only in enabledPlugins (true on, false off).
      const own = await settings();
      const turned = record(own?.enabledPlugins) ?? {};
      const live = Object.keys(turned).filter(id => typeof turned[id] === 'boolean' && !found.some(entry => `${entry.plugin}@${entry.marketplace}` === id));
      return [...found, ...await each(live, async ({ plugin, marketplace }, id) => {
        const source = record(record(record(own?.extraKnownMarketplaces)?.[marketplace])?.source);
        if (source?.source !== 'directory' || !text(source.path)) return undefined;
        const item = await folderItem(context, text(source.path), plugin);
        const state = await installState(context, tool, marketplace, plugin, item?.entry);
        return turned[id] === false && state.state !== 'installed' ? undefined : { plugin, marketplace, state, off: turned[id] === false, entry: item?.entry, atMarketplaceRoot: item?.isMarketplaceRoot };
      })];
    }
    case 'codex-cli': {
      const tables = await codexTables(context, root);
      return each(Object.keys(tables.plugins), async ({ plugin, marketplace }, id) => ({ plugin, marketplace, state: await installState(context, tool, marketplace, plugin), off: tables.plugins[id]?.enabled === false }));
    }
  }
}

/** installedPlugins, read once per pass or view (`context.reads`). */
export const installedOnce = (context: PluginContext, tool: PluginTool): Promise<ToolPlugin[]> => once(context, `installed-plugins:${tool}`, () => installedPlugins(context, tool));

/** One installed plugin with what its copy holds, as that tool reads it; `contents` is missing where the copy isn't there or can't be read. */
export type InstalledCopyOf = ToolPlugin & { contents?: PluginContents; /** Copilot CLI: settings.json enabledPlugins disables this plugin's MCP servers while config.json has it enabled (scoped to MCP check/sign-in). */ mcpOff?: true; /** Copilot CLI: config.json and settings.json enabledPlugins disagree on whether this plugin is enabled (scoped to MCP collision conservatism). */ mcpFlagDisagrees?: true; /** Its MCP servers and agents the tool has turned off one by one (partswitch.ts). */ serversOff?: string[]; agentsOff?: string[]; /** Its MCP servers whose switch can't be written here, each with why (Codex's settings in a form not edited). */ serversHeld?: Record<string, string>; /** Why this tool's MCP server and agent switches couldn't be read from its settings file (`partswitch.ts`), if so. */ partSwitchesHeld?: string };

/** The file that holds a tool's switches for one item of a plugin: settings.json, or Codex's config.toml. */
const switchFileOf = (context: PluginContext, tool: PluginTool) => join(configRootOf(context, tool), tool === 'codex-cli' ? 'config.toml' : 'settings.json');

/** Of a plugin's MCP servers or agents (`names`), those the tool's switch file `text` turns off. A file that can't be read turns none off. */
function partsOffIn(tool: PluginTool, text: string, plugin: string, marketplace: string, kind: PartKind, names: string[]): string[] {
  try { return names.filter(name => partOff(tool, text, { plugin, marketplace, kind, name })); } catch { return []; }
}

/**
 * Each plugin a tool has installed with what its copy holds, read once per pass or view (`context.reads`): the
 * Library's "Through a plugin" boxes and their "Only through a plugin" rows both ask.
 */
export const installedCopies = (context: PluginContext, tool: PluginTool): Promise<InstalledCopyOf[]> => once(context, `installed-copies:${tool}`, async () => {
  const switchPath = switchFileOf(context, tool);
  let switches = '', partSwitchesHeld: string | undefined;
  try {
    switches = await readFile(switchPath, 'utf8');
    // Probe with the same strict part-switch parser (`partswitch.ts`) so commented JSONC or malformed files never read as all-On.
    partOff(tool, switches, { plugin: '', marketplace: '', kind: 'mcp', name: '' });
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') partSwitchesHeld = `${toolNames[tool]}’s ${basename(switchPath)} couldn’t be read, so its item switches can’t be read or changed here.`;
  }
  const copilotEnabled = tool === 'copilot-cli' && !partSwitchesHeld ? record(parseObject(withoutBom(switches))?.enabledPlugins) : undefined;
  const copilotListed = tool === 'copilot-cli' ? (await recordJson(context, join(configRootOf(context, tool), 'config.json')))?.installedPlugins : undefined;
  const copilotConfig = (Array.isArray(copilotListed) ? copilotListed : []).map(record).filter((item): item is Record<string, unknown> => !!item);
  return Promise.all((await installedOnce(context, tool)).map(async (found): Promise<InstalledCopyOf> => {
    const contents = found.state.state === 'installed' ? await installedContents(tool, found.state.path, found.entry, found.atMarketplaceRoot).catch(() => undefined) : undefined;
    const serversOff = partSwitchesHeld ? [] : partsOffIn(tool, switches, found.plugin, found.marketplace, 'mcp', (contents?.mcpServers ?? []).map(server => server.name));
    const agentsOff = partSwitchesHeld ? [] : partsOffIn(tool, switches, found.plugin, found.marketplace, 'agent', (contents?.agents ?? []).map(agent => agent.name));
    const serversHeld = partSwitchesHeld || tool !== 'codex-cli' ? {} : Object.fromEntries((contents?.mcpServers ?? []).flatMap(({ name }) => { const why = serverHeld(switches, { plugin: found.plugin, marketplace: found.marketplace, kind: 'mcp', name }); return why ? [[name, why]] : []; }));
    let mcpOff: true | undefined, mcpFlagDisagrees: true | undefined;
    if (tool === 'copilot-cli' && !partSwitchesHeld && found.state.state === 'installed' && !found.state.live) {
      const id = `${found.plugin}@${found.marketplace}`;
      const entries = copilotConfig.filter(item => item.name === found.plugin && item.marketplace === found.marketplace);
      const hasTrue = entries.some(item => item.enabled !== false), hasFalse = entries.some(item => item.enabled === false);
      const flag = copilotEnabled?.[id];
      if ((hasTrue && hasFalse) || (flag === false && hasTrue) || (flag === true && hasFalse)) mcpFlagDisagrees = true;
      if (!found.off && (flag === false || mcpFlagDisagrees)) mcpOff = true;
    }
    return { ...found, contents, ...(mcpOff ? { mcpOff } : {}), ...(mcpFlagDisagrees ? { mcpFlagDisagrees } : {}), ...(serversOff.length ? { serversOff } : {}), ...(agentsOff.length ? { agentsOff } : {}), ...(Object.keys(serversHeld).length ? { serversHeld } : {}), ...(partSwitchesHeld ? { partSwitchesHeld } : {}) };
  }));
});

/** One item a tool has through an installed plugin: a skill, an agent or an MCP server, with the plugin it comes through. */
export interface PluginPart extends ThroughPlugin { kind: PartKind; name: string; /** A skill's SKILL.md, an agent's file, an MCP server's entry as JSON: to tell it from another of the same name. */ text?: string }

/**
 * What each of a tool's installed plugins gives it, by name: its skills in every tool, and its agents and MCP servers
 * where the tool loads a plugin's (Claude Code and Copilot CLI; Codex ignores a plugin's agents and may not start its
 * servers). With each, the plugin, the marketplace as the tool added it and the copy's version. For Claude Code, which
 * adds a marketplace entry's parts to the plugin's own, the entry is read from the marketplace's manifest where Claude
 * Code keeps it. `off`: the plugin, or that one skill, MCP server or agent, is turned off there.
 */
export async function pluginParts(context: PluginContext, tool: PluginTool): Promise<PluginPart[]> {
  const given: PluginPart[] = [];
  for (const { plugin, marketplace, off, state, contents, serversOff, agentsOff } of await installedCopies(context, tool)) {
    if (state.state !== 'installed' || !contents) continue;
    const source = await registeredSource(context, tool, marketplace);
    const from = { plugin, marketplace, ...(source ? { source } : {}), ...(state.version ? { version: state.version } : {}) };
    const add = (kind: PartKind, name: string, more: { off?: boolean; text?: string } = {}) => given.push({ kind, name, ...from, ...(off || more.off ? { off: true as const } : {}), ...(more.text === undefined ? {} : { text: more.text }) });
    for (const skill of contents.skills) add('skill', skill.name, { off: state.skillsOff?.some(entry => entry.skill === skill.name), text: skill.text });
    if (tool === 'codex-cli') continue;
    for (const agent of contents.agents) add('agent', agent.name, { off: agentsOff?.includes(agent.name), text: agent.text });
    for (const server of contents.mcpServers) add('mcp', server.name, { off: serversOff?.includes(server.name), text: server.entry });
  }
  return given;
}

/** What a tool has through a plugin, as the pages ask: a skill comes with its SKILL.md. */
export type GivenByPlugin = ThroughPlugin & { text?: string };

/**
 * Whether the library's item of a key (`items`, one kind's) is linked to the plugin a tool has it through (library.ts A PLUGIN):
 * the plugin's own item, which servers.ts and agents.ts count as through the plugin whatever its content (partsHolding).
 */
export async function linkedToPlugin(home: string, items: Record<string, Pick<LibraryItem, 'source' | 'deleted'>>) {
  const entries = (await readPluginRecord(home)).record?.plugins ?? [];
  return (key: string, given: Pick<ThroughPlugin, 'plugin' | 'marketplace'>) => !items[key]?.deleted
    && entries.some(entry => entry.id === items[key]?.source && entry.plugin === given.plugin && entry.marketName === given.marketplace);
}

/**
 * What each of `tools` has through its installed plugins, of one kind: by tool, then by the item's key on its page
 * (share.ts itemKey of its name). A name alone doesn't make two items one: the caller counts an item as the plugin's when the
 * library's item is linked to that plugin (linkedToPlugin) or its content is the same (partsHolding; skills.ts pluginFor). A
 * name two plugins hold goes by the first listed. Read once where `home` carries `reads` (one pass or one view), since every
 * kind's rows in the Library ask.
 */
export async function throughPlugins(home: { home: string; overrides?: Partial<Record<HarnessId, string>>; reads?: Map<string, Promise<unknown>> }, tools: HarnessId[], kind: PartKind): Promise<Map<HarnessId, Map<string, GivenByPlugin>>> {
  const context: PluginContext = { home: home.home, dataDir: '', binaries: {}, overrides: home.overrides, reads: home.reads ?? new Map() };
  const found = new Map<HarnessId, Map<string, GivenByPlugin>>();
  for (const tool of tools.filter(takesPlugins)) {
    // Records that can't be read give nothing: the tool then shows what its own folders hold, as before.
    const parts = await once(context, `plugin-parts:${tool}`, () => pluginParts(context, tool).catch((): PluginPart[] => []));
    const byKey = new Map<string, GivenByPlugin>();
    for (const { kind: partKind, name, ...plugin } of parts) {
      if (partKind !== kind) continue;
      const key = itemKey(name);
      if (!byKey.has(key)) byKey.set(key, { ...plugin, name });
    }
    if (byKey.size) found.set(tool, byKey);
  }
  return found;
}

/** The question partsHolding answers: the plugin's part `tool` has the item through, if it has one. */
export type ThroughWhichPlugin = (item: { key: string; hash?: string }, tool: HarnessId) => ThroughPlugin | undefined;
/**
 * The part of an installed plugin a tool has an item through (librarypass.ts Disk.viaPlugin, of agents and servers), if it
 * has one: the part of the plugin the library's item is linked to (linkedToPlugin, as `items`, the pass's record, holds it when
 * asked), or a part of the same content as the item's current version (`hashOf`: the part hashed as the kind hashes a
 * version; for a found item whose copies agree on one hash, that hash). That version is the item's as the caller holds it when it asks, not as the record was
 * read: a pass asks with the version a click's or a found item's take-in has just made current, so a tool whose plugin brings
 * that same content gets no copy beside it. An edit the plan takes in from a tool is answered from the next pass: the plan
 * asks before it takes it in. For every kind (skills: skills.ts pluginFor), a part holds the item turned off or not: the
 * Through a plugin box is the item's switch in that tool, so an off part must keep holding it.
 */
export async function partsHolding(home: Parameters<typeof throughPlugins>[0], tools: HarnessId[], kind: 'agent' | 'mcp', items: Record<string, Pick<LibraryItem, 'source' | 'deleted'>>, hashOf: (key: string, part: GivenByPlugin) => string | undefined): Promise<ThroughWhichPlugin> {
  const linked = await linkedToPlugin(home.home, items), parts = await throughPlugins(home, tools, kind);
  return (item, tool) => {
    const given = parts.get(tool)?.get(item.key);
    if (!given) return undefined;
    const { text, ...part } = given;
    if (!(linked(item.key, part) || (item.hash !== undefined && hashOf(item.key, given) === item.hash))) return undefined;
    return kind === 'mcp' && text !== undefined ? { ...part, hash: createHash('sha256').update(text).digest('hex') } : part;
  };
}

/** An item a plugin's switch holds in a tool with the plugin's own installer, as Disk.held answers (library.ts THE RULE's held notes). */
export type PluginHold = { why: string; anotherWay?: true };
/**
 * The one answer for an item linked to a plugin (library.ts A PLUGIN) in Claude Code, Copilot CLI or Codex, which take the plugin
 * itself: the tool has the item another way where it has the plugin installed (on or turned off there), but one placed alone
 * there while its install's files are missing (`not-known`), held as it is; else none where the item is placed alone there
 * (pluginrecord.ts PluginEntry `alone`, of `kind`: library.ts A PLUGIN, PLACED ALONE), the library's there as in Pi; else it
 * can't be given it, with why: its record of its plugins can't be read now, the plugin is off or kept out of it, or it isn't
 * installed there.
 * Each kind asks it before its own reasons (skills.ts, agents.ts and servers.ts readDisk), the can't-take answer through
 * Disk.refuses too, so a copy of that name the tool has stays as it is. Read once per pass or view; undefined for an item
 * linked to no recorded plugin, and in Pi, OpenCode and Antigravity, where a plugin's item is the library's like any other.
 * When plugins.json itself has a problem, sourcestore.ts pluginsRecordHold holds every plugin item in every tool instead.
 */
export async function pluginHolds(home: { home: string; overrides?: Partial<Record<HarnessId, string>>; reads?: Map<string, Promise<unknown>>; extraPlugin?: PluginEntry }, tools: HarnessId[],
  kind: ItemKind): Promise<(item: { source?: string; key: string }, tool: HarnessId) => PluginHold | undefined> {
  const stored = (await readPluginRecord(home.home)).record?.plugins ?? [];
  const entries = home.extraPlugin ? [home.extraPlugin, ...stored.filter(each => each.id !== home.extraPlugin!.id)] : stored;
  if (!entries.length) return () => undefined;
  const context: PluginContext = { home: home.home, dataDir: '', binaries: {}, overrides: home.overrides, reads: home.reads ?? new Map() };
  const now = new Map<HarnessId, { readable: boolean; has: ToolPlugin[] }>();
  for (const tool of tools.filter(takesPlugins)) {
    const readable = await recordReadable(context, tool);
    now.set(tool, { readable, has: readable ? (await installedOnce(context, tool).catch(() => undefined)) ?? [] : [] });
  }
  return (item, tool) => {
    const entry = item.source ? entries.find(each => each.id === item.source) : undefined, there = now.get(tool);
    if (!entry || !there) return undefined;
    const name = toolNames[tool], plugin = entry.plugin;
    if (!there.readable) return { why: `${name}’s record of its plugins can’t be read now, so nothing of the plugin ${plugin} is written there.` };
    const installed = there.has.find(found => found.plugin === plugin && found.marketplace === entry.marketName && found.state.state !== 'not-installed');
    // Listed there with its files missing (an install that half happened): an item placed alone there keeps Central Knot's copy,
    // the only one that loads, held as it is until the plugin's own copy is there.
    const alone = placedAlone(entry, tool, kind, item.key);
    if (installed && alone && installed.state.state === 'not-known') return { why: `${name} lists the plugin ${plugin}, but its files aren’t there, so Central Knot’s copy stays as it is.` };
    if (installed) return { why: `${name} has it with the plugin ${plugin}${installed.off ? ', turned off there' : ''}, so no separate copy is placed there.`, anotherWay: true };
    if (alone) return undefined;
    const why = !entry.on ? `the plugin is off` : entry.except.includes(tool) ? `the plugin is kept out of ${name}` : `it isn’t installed there (its line on the plugin’s page says why)`;
    return { why: `${name} gets it only with the plugin ${plugin}, and ${why}.` };
  };
}

/**
 * The version folder Codex loads of a cached plugin (core-plugin-common `active_plugin_version`): `local` when there is
 * one, otherwise the highest version. Only that one counts: if it is empty, the plugin is Not known yet, never an older one.
 */
function activeCodexVersion(versions: string[]): string | undefined {
  const valid = versions.filter(version => /^[A-Za-z0-9._+-]+$/.test(version) && version !== '.' && version !== '..');
  return valid.includes('local') ? 'local' : valid.sort(compareVersions).at(-1);
}

// ---------- One skill of an installed plugin (ENB-06) ----------
// Codex and Copilot CLI each have a switch for one skill of a plugin, by the name they give it: `plugin:skill`, the skill
// by its SKILL.md name (its folder's when it gives none). Neither touches the plugin's files, and both outlive an update.

const qualified = (plugin: string, skill: string) => `${plugin}:${skill}`;
/** The skill a `plugin:skill` name picks, if it names one of this plugin's. */
const skillOf = (plugin: string, name: string) => (name.startsWith(`${plugin}:`) ? name.slice(plugin.length + 1) : undefined);

/** An installed copy in `folder` at `version`, with the skills it holds (read with its marketplace `entry`, as `readAs` says the tool reads it) and, of those, the ones `offs` says the tool has turned off. */
async function installedCopy(folder: string, entry: Record<string, unknown> | undefined, { live, version, readAs }: { live: boolean; version?: string; readAs: ReadAs }, offs: (skills: string[]) => Promise<SkillOff[]>): Promise<Extract<InstallState, { state: 'installed' }>> {
  const skills = await skillNamesIn(folder, entry, readAs);
  return { state: 'installed', path: folder, ...(live ? { live } : {}), ...(version ? { version } : {}), skills, skillsOff: await offs(skills) };
}

/** Of `skills`, those Copilot CLI's `disabledSkills` (settings.json) turns off. A bare name turns off every skill so named: held. */
function copilotSkillsOff(settings: Record<string, unknown> | undefined, plugin: string, skills: string[]): SkillOff[] {
  const off = new Map<string, SkillOff>();
  for (const name of strings(settings?.disabledSkills) ?? []) {
    const skill = skillOf(plugin, name);
    if (skill && skills.includes(skill) && !off.has(skill)) off.set(skill, { skill });
    else if (!name.includes(':') && skills.includes(name)) off.set(name, { skill: name, held: offByBareName(name) });
  }
  return [...off.values()];
}

/** The skill in `folder` a Codex switch picks: by `plugin:skill` alone, or a SKILL.md path alone inside it (both keys: ignored). */
async function skillPickedBy(entry: CodexSkillSwitch, plugin: string, folder: string): Promise<string | undefined> {
  if (entry.name !== undefined && entry.path !== undefined) return undefined;
  if (entry.name) return skillOf(plugin, entry.name);
  if (!entry.path) return undefined;
  // Codex's own /skills toggle writes the path, which names one version's copy: an update leaves it behind.
  const file = basename(entry.path) === 'SKILL.md' ? resolve(entry.path) : join(resolve(entry.path), 'SKILL.md');
  if (!(await inside(folder, file))) return undefined;
  const body = await readFile(file, 'utf8').catch(() => undefined);
  return body === undefined ? undefined : skillName(body, dirname(file));
}

/** Of `skills` (the copy in `folder`), those Codex has turned off: for each skill, the last switch that picks it decides. */
async function codexSkillsOff(switches: CodexSkillSwitch[], plugin: string, folder: string, skills: string[]): Promise<SkillOff[]> {
  const enabled = new Map<string, boolean>();
  for (const entry of switches) { const skill = await skillPickedBy(entry, plugin, folder); if (skill && skills.includes(skill)) enabled.set(skill, entry.enabled); }
  return [...enabled].filter(([, on]) => !on).map(([skill]) => ({ skill }));
}
/** Whether `text` keeps `plugin:skill` off by a `name`-only rule (surviving updates) and in `folder` now. */
async function keepsOffByName(text: string, plugin: string, skill: string, folder: string): Promise<boolean> {
  const { switches } = codexSkillSwitches(readTomlTables(text));
  const last = switches.findLast(entry => entry.name === qualified(plugin, skill) && entry.path === undefined);
  return last?.enabled === false && (await codexSkillsOff(switches, plugin, folder, [skill])).length > 0;
}

/**
 * Each Codex skill switch written this session, by config.toml and `plugin:skill`: before, after, and which way.
 * Switching back while untouched gives the earlier bytes whole, except Off uses it only if those bytes keep the skill off by `name` alone (keepsOffByName).
 */
const codexWrites = new Map<string, { before: string | null; after: string; on: boolean }>();

/**
 * Codex's switch for one skill of the plugin in `folder`, in config.toml: Off sets `enabled = false` in place in every
 * block that picks it (skillPickedBy; blocks carrying both `name` and `path` are ignored, as Codex ignores them, so they
 * stay untouched), and appends one `name`-only block at EOF whenever none picks by `name` (a `path` block stops matching
 * after an update). On drops a picking block only when nothing of his touches it (hasOwnContent: no comment on its header,
 * on/between entries, directly above its header, or directly below its last entry up to a blank line, header or EOF; no
 * key besides `name`/`path`/`enabled`; no sub-table). Any other picking block stays, changing an explicit `enabled = false`
 * to `true` in place (one already on is left alone). Same-session way back restores exact bytes (codexWrites), except Off
 * uses it only when those bytes pass `keepsOffByName`. Accepted limits: a bare block turned off then on in another session
 * or after another edit is dropped; a block with own content and no `enabled` line keeps `enabled = true`; a comment
 * directly under the app's block with no blank line keeps it as `enabled = true`; after Off, a plugin update and a restart,
 * On leaves an old-version path block of his saying `false` as the Off set it (it picks nothing in the installed version).
 * A file changed meanwhile, or one writing `skills.config` as a value, is left alone. Returns a problem, or undefined once
 * written.
 */
async function switchCodexSkill(context: PluginContext, plugin: string, skill: string, on: boolean, folder: string): Promise<string | undefined> {
  const path = join(configRootOf(context, 'codex-cli'), 'config.toml');
  const key = `${path}\u0000${qualified(plugin, skill)}`;
  const before = await readOrNull(path);
  const last = codexWrites.get(key);
  // Switching back what this session wrote, with the file untouched since: its earlier bytes, whole (for Off, only when they
  // already keep the skill off by `name` alone). A file this session created is edited instead so config.toml is never deleted.
  const switchesBack = !!(last && last.on !== on && last.before !== null && before === last.after
    && (on || await keepsOffByName(last.before, plugin, skill, folder)));
  const edit = switchesBack ? { text: last.before! } : await codexConfigSwitched(before ?? '', plugin, skill, on, folder);
  if ('problem' in edit) return edit.problem;
  const after = edit.text;
  if (after === before) return undefined;
  try { await writeFileChecked(path, after, before ?? undefined); }
  catch (error) { return errorCode(error) === 'CK_CHANGED' ? 'Codex’s config.toml changed just then, so it was left as it is. Try again.' : `Codex’s config.toml couldn’t be written. ${plainError(error)}`; }
  codexWrites.set(key, { before, after, on });
  await keepRecord(context, 'codex-cli', `config.toml [[skills.config]] ${qualified(plugin, skill)} turned ${on ? 'on' : 'off'}`, '', [{ path, before, after }]).catch(() => undefined);
  return undefined;
}

/** Whether anything of the person's own touches this `[[skills.config]]` block (see switchCodexSkill). */
function hasOwnContent(text: string, tables: TomlTable[], block: TomlTable): boolean {
  const keys = block.entries.map(entry => (entry.keys.length === 1 ? entry.keys[0]! : ''));
  if (keys.some(key => key !== 'name' && key !== 'path' && key !== 'enabled')) return true;
  const prevEnd = block.start > 0 && text[block.start - 1] === '\n' ? block.start - 1 : block.start;
  if (block.start > 0 && /^[ \t]*#/.test(text.slice(prevEnd > 0 ? text.lastIndexOf('\n', prevEnd - 1) + 1 : 0, prevEnd))) return true;
  let cursor = text.indexOf('\n', block.start) + 1 || text.length;
  const header = text.slice(block.start, cursor);
  if (header.slice(header.indexOf(block.header) + block.header.length).includes('#')) return true;
  for (const entry of block.entries) {
    if (text.slice(cursor, entry.start).includes('#') || text.slice(entry.valueEnd, entry.end).includes('#')) return true;
    cursor = entry.end;
  }
  for (const line of text.slice(cursor, block.end).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) break;
    if (trimmed.startsWith('#')) return true;
  }
  for (let index = tables.indexOf(block) + 1; index < tables.length; index++) {
    const next = tables[index]!;
    if (next.array && next.path.length === 2 && next.path[0] === 'skills' && next.path[1] === 'config') return false;
    if (next.path.length > 2 && next.path[0] === 'skills' && next.path[1] === 'config') return true;
  }
  return false;
}

/** Codex's config.toml `text` switched for this skill (see switchCodexSkill); or why it can't be edited. */
async function codexConfigSwitched(text: string, plugin: string, skill: string, on: boolean, folder: string): Promise<{ text: string } | { problem: string }> {
  let tables: TomlTable[];
  try { tables = readTomlTables(text); } catch { return { problem: 'Codex’s config.toml couldn’t be read, so it was left as it is.' }; }
  const { switches, inline } = codexSkillSwitches(tables);
  if (inline) return { problem: INLINE_SKILLS_CONFIG };
  const blocks = arrayBlocks(tables, ['skills', 'config']);
  const entryOf = (block: TomlTable) => switches.find(candidate => candidate.start === block.start);
  const picked: number[] = [];
  for (const [index, block] of blocks.entries()) {
    const entry = entryOf(block);
    if (entry && (await skillPickedBy(entry, plugin, folder)) === skill) picked.push(index);
  }
  if (!on) {
    const edited = picked.length ? setTomlArrayKey(text, ['skills', 'config'], (_b, index) => picked.includes(index), 'enabled', false) : text;
    const byName = picked.some(index => entryOf(blocks[index]!)?.name !== undefined);
    return { text: byName ? edited : editTomlArray(edited, ['skills', 'config'], () => false, { name: qualified(plugin, skill), enabled: false }) };
  }
  const keep = picked.filter(index => hasOwnContent(text, tables, blocks[index]!)), drop = picked.filter(index => !keep.includes(index));
  const toEnable = keep.filter(index => blocks[index]!.entries.findLast(entry => entry.keys.length === 1 && entry.keys[0] === 'enabled')?.value === false);
  const edited = toEnable.length ? setTomlArrayKey(text, ['skills', 'config'], (_b, index) => toEnable.includes(index), 'enabled', true) : text;
  return { text: drop.length ? editTomlArray(edited, ['skills', 'config'], (_b, index) => drop.includes(index)) : edited };
}

/**
 * Turns one skill of an installed plugin off (`on` false) or back on in one tool, with that tool's own switch, then reads
 * the switch again: only what the tool then records counts (Copilot CLI's commands exit 0 even on a name they don't know).
 * The plugin's files are never touched. A tool with no such switch, a skill the installed copy lacks, or one held off by a
 * switch that isn't this plugin's own fails with the reason, and nothing changes.
 */
export async function setSkill(context: PluginContext, marketplace: string, plugin: string, skill: string, tool: PluginTool, on: boolean, source: string, entry?: Record<string, unknown>): Promise<ActionReport> {
  const name = toolNames[tool];
  const outcome = on ? 'skill-on' : 'skill-off';
  const fail = (message: string, runs: NativeRun[] = []): ActionReport => ({ tool, outcome: 'failed', message, runs });
  // What can be known before reading the tool (no such switch, an unsafe name) fails at once; the copy is checked below.
  const blocked = noSwitchReason(tool, undefined, skill);
  if (blocked) return fail(blocked);
  const held = await heldBy(context, tool, marketplace, source);
  if (held) return { tool, outcome: 'held', message: heldReason(tool, marketplace, held), runs: [] };
  /** The skill in the installed copy as the tool's switch has it now: on or off, and why it is held off if it is. */
  const now = async () => {
    const state = await installState(context, tool, marketplace, plugin, entry);
    if (state.state !== 'installed') return undefined;
    const off = state.skillsOff?.find(candidate => candidate.skill === skill);
    return { path: state.path, skills: state.skills, on: !off, held: off?.held };
  };
  const before = await now();
  if (!before) return fail(`It isn’t installed in ${name} now.`);
  const missing = noSwitchReason(tool, before.skills, skill);
  if (missing) return fail(missing);
  if (before.on === on) return { tool, outcome, message: `Already ${on ? 'on' : 'off'} in ${name}.`, runs: [] };
  if (on && before.held) return fail(before.held);
  const runs: NativeRun[] = [];
  if (tool === 'codex-cli') { const problem = await switchCodexSkill(context, plugin, skill, on, before.path); if (problem) return fail(problem); }
  else runs.push(await native(context, tool, ['skill', on ? 'enable' : 'disable', qualified(plugin, skill)]));
  const after = await now();
  if (after?.on === on) return { tool, outcome, changed: true, ...withNext(context, tool, [{ tool, kind: 'skill', key: itemKey(skill), on, plugin: `${plugin}@${marketplace}` }], `Turned ${on ? 'on' : 'off'} in ${name}.`), runs };
  return fail(`Still ${on ? 'off' : 'on'} in ${name}. ${after?.held ?? lastLines(runs[0]?.output ?? '')}`.trim(), runs);
}

// ---------- One MCP server or agent of an installed plugin ----------

/**
 * Turns one MCP server or agent of an installed plugin off (`on` false) or back on in one tool, with that tool's own
 * switch (partswitch.ts), then reads the switch again: only what the tool's file then says counts. One checked write, only
 * over the text read. The plugin's files are never touched. A tool with no such switch, a plugin not installed there, a
 * part its copy lacks, or a switch file in a form not edited here fails with the reason, and nothing changes.
 */
export async function setPart(context: PluginContext, marketplace: string, plugin: string, part: { kind: PartKind; name: string }, tool: PluginTool, on: boolean, source: string): Promise<ActionReport> {
  const name = toolNames[tool];
  const outcome = on ? 'part-on' : 'part-off';
  const word = part.kind === 'mcp' ? 'MCP server' : part.kind;
  const fail = (message: string, runs: NativeRun[] = []): ActionReport => ({ tool, outcome: 'failed', message, runs });
  if (!hasPartSwitch(tool, part.kind)) return fail(`${name} has no switch for one ${word} of a plugin.`);
  const held = await heldBy(context, tool, marketplace, source);
  if (held) return { tool, outcome: 'held', message: heldReason(tool, marketplace, held), runs: [] };
  // Read now, never from a view's shared reads.
  const copy = (await installedCopies({ ...context, reads: new Map() }, tool)).find(candidate => candidate.plugin === plugin && candidate.marketplace === marketplace);
  if (copy?.state.state !== 'installed') return fail(`It isn’t installed in ${name} now.`);
  if (copy.contents && !(part.kind === 'mcp' ? copy.contents.mcpServers : copy.contents.agents).some(candidate => candidate.name === part.name)) return fail(`The copy ${name} has installed has no ${word} named “${part.name}”.`);
  const path = switchFileOf(context, tool);
  const file = basename(path);
  const at = { plugin, marketplace, ...part };
  const before = await readOrNull(path);
  let after: string;
  try {
    if (partOff(tool, before ?? '', at) === !on) return { tool, outcome, message: `Already ${on ? 'on' : 'off'} in ${name}.`, runs: [] };
    after = withPartSwitch(tool, before ?? '', at, !on);
  } catch (error) { return fail(errorCode(error) === 'CK_FORM' && error instanceof Error ? error.message : `${name}’s ${file} couldn’t be read, so it was left as it is.`); }
  try { await writeFileChecked(path, after, before ?? undefined); }
  catch (error) { return fail(errorCode(error) === 'CK_CHANGED' ? `${name}’s ${file} changed just then, so it was left as it is. Try again.` : `${name}’s ${file} couldn’t be written: ${error instanceof Error ? error.message : String(error)}`); }
  const changed = [{ path, before, after }];
  const command = `${file}: ${word} ${part.name} of ${plugin}@${marketplace} turned ${on ? 'on' : 'off'}`;
  await keepRecord(context, tool, command, '', changed).catch(() => undefined);
  const took = partsOffIn(tool, (await readOrNull(path)) ?? '', plugin, marketplace, part.kind, [part.name]).length === (on ? 0 : 1);
  const run: NativeRun = { tool, command, ok: took, output: '', changed };
  if (!took) return fail(`Still ${on ? 'off' : 'on'} in ${name}: its ${file} did not take the change.`, [run]);
  return { tool, outcome, changed: true, ...withNext(context, tool, [{ tool, kind: part.kind, key: itemKey(part.name), on, plugin: `${plugin}@${marketplace}` }], `Turned ${on ? 'on' : 'off'} in ${name}.`), runs: [run] };
}

// ---------- A whole plugin turned off ----------

/** Codex's `[plugins."ID"]` table in its config.toml text, if it has one. */
const codexPluginTable = (toml: string, id: string) => readTomlTables(toml).find(table => !table.array && table.path.length === 2 && table.path[0] === 'plugins' && table.path[1] === id);

/** Whether a tool has the whole plugin turned off, read now from the records installedPlugins reads (never from a view's shared reads). */
async function wholeOff(context: PluginContext, tool: PluginTool, id: string): Promise<boolean> {
  const root = configRootOf(context, tool);
  switch (tool) {
    case 'claude-cli': return record((await readJson(join(root, 'settings.json')))?.enabledPlugins)?.[id] === false;
    case 'copilot-cli': {
      const listed = (await readJson(join(root, 'config.json')))?.installedPlugins;
      const cached = (Array.isArray(listed) ? listed : []).map(record).find(item => `${text(item?.name)}@${text(item?.marketplace)}` === id);
      return cached ? cached.enabled === false : record((await readJson(join(root, 'settings.json')))?.enabledPlugins)?.[id] === false;
    }
    case 'codex-cli': {
      try { return codexPluginTable(await readFile(join(root, 'config.toml'), 'utf8'), id)?.entries.find(entry => entry.key === 'enabled')?.value === false; } catch { return false; }
    }
  }
}

/**
 * Turns a whole plugin off (or, `on`, back on) with the tool's own switch: Claude Code's and Copilot CLI's `plugin disable`
 * and `plugin enable` (for a live Copilot CLI copy, `plugin uninstall` and `plugin install`); Codex has no command for it,
 * so its `[plugins."ID"]` table takes `enabled = false` or `true` (capability-data section 8). Undefined where Codex has no such table to switch.
 */
async function switchWhole(context: PluginContext, tool: PluginTool, id: string, on = false, live = false): Promise<NativeRun | undefined> {
  if (tool === 'copilot-cli' && live) return native(context, tool, on ? installArgs(tool, id) : uninstallArgs(tool, id));
  if (tool !== 'codex-cli') return native(context, tool, ['plugin', on ? 'enable' : 'disable', id, ...(tool === 'claude-cli' ? ['--scope', 'user'] : [])]);
  const path = join(configRootOf(context, tool), 'config.toml');
  const command = `config.toml [plugins."${id}"] enabled = ${on}`;
  const before = await readOrNull(path);
  let table: ReturnType<typeof codexPluginTable>;
  try { table = codexPluginTable(before ?? '', id); } catch { table = undefined; }
  if (before === null || !table) return undefined;
  const line = table.entries.find(entry => entry.key === 'enabled');
  // An `enabled = …` line is replaced; otherwise one goes right after the table's last key (as an MCP server's switch does).
  const at = line ? line.start : table.entries.at(-1)?.end ?? (before.indexOf('\n', table.start) + 1 || before.length);
  const head = before.slice(0, at);
  const after = `${head}${head.endsWith('\n') || !head ? '' : '\n'}enabled = ${on}\n${before.slice(line ? line.end : at)}`;
  try { await writeFileChecked(path, after, before); } catch (error) { return { tool, command, ok: false, output: `Codex’s config.toml couldn’t be written: ${error instanceof Error ? error.message : String(error)}`, changed: [] }; }
  const changed = [{ path, before, after }];
  await keepRecord(context, tool, command, '', changed).catch(() => undefined);
  return { tool, command, ok: true, output: '', changed };
}

/** Enabled items (plus a plugin-level entry when anything enabled or commands/hooks are present), for whole-plugin reload advice. */
const wholeReloads = ({ plugin, marketplace, state, contents, serversOff, agentsOff }: InstalledCopyOf, tool: PluginTool, on: boolean): ReloadChange[] => {
  if (state.state !== 'installed' || !contents) return [];
  const id = `${plugin}@${marketplace}`, items: ReloadChange[] = [
    ...contents.skills.filter(skill => !state.skillsOff?.some(off => off.skill === skill.name)).map(skill => ({ tool, kind: 'skill' as const, key: itemKey(skill.name), on, plugin: id })),
    ...contents.mcpServers.filter(server => !serversOff?.includes(server.name)).map(server => ({ tool, kind: 'mcp' as const, key: itemKey(server.name), on, plugin: id })),
    ...(loadsKind(tool, 'agent') ? contents.agents.filter(agent => !agentsOff?.includes(agent.name)).map(agent => ({ tool, kind: 'agent' as const, key: itemKey(agent.name), on, plugin: id })) : []),
  ];
  const other = contents.commands.length || (contents.hooksByTool[tool]?.length ?? contents.hooks.length) || contents.hooksUnread?.length || contents.lspServers.length || contents.bin;
  return items.length || other ? [...items, { tool, kind: 'plugin', on, plugin: id }] : [];
};
const installedReloads = async (context: PluginContext, tool: PluginTool, marketplace: string, plugin: string, on: boolean): Promise<ReloadChange[]> => {
  const copy = (await installedCopies({ ...context, reads: new Map() }, tool)).find(each => each.plugin === plugin && each.marketplace === marketplace);
  return copy ? wholeReloads(copy, tool, on) : [];
};

/**
 * Turns a whole installed plugin off (`on` false) or back on in one tool, with that tool's own switch (switchWhole), then
 * reads it again: only what the tool then records counts. Everything the plugin brings there goes with it. The plugin's
 * files are never touched.
 */
export async function setWhole(context: PluginContext, marketplace: string, plugin: string, tool: PluginTool, on: boolean, source: string): Promise<ActionReport> {
  const name = toolNames[tool];
  const outcome = on ? 'plugin-on' : 'plugin-off';
  const held = await heldBy(context, tool, marketplace, source);
  if (held) return { tool, outcome: 'held', message: heldReason(tool, marketplace, held), runs: [] };
  const state = await installState(context, tool, marketplace, plugin);
  if (state.state !== 'installed') return { tool, outcome: 'failed', message: `It isn’t installed in ${name} now.`, runs: [] };
  const id = `${plugin}@${marketplace}`;
  if (!(await wholeOff(context, tool, id)) === on) return { tool, outcome, message: `Already ${on ? 'on' : 'off'} in ${name}.`, runs: [] };
  const run = await switchWhole(context, tool, id, on, !!state.live);
  if (!run) return { tool, outcome: 'failed', message: `Codex’s config.toml has no entry for ${id} to switch.`, runs: [] };
  if (!(await wholeOff(context, tool, id)) === on) {
    const reloads = await installedReloads(context, tool, marketplace, plugin, on);
    if (on) return { tool, outcome, changed: true, ...withNext(context, tool, reloads, `Turned on in ${name}.`), runs: [run] };
    return { tool, outcome, changed: true, message: `Turned off in ${name}. ${reloadStep(tool, 'plugin', context.ways?.[tool]).text}`.trim(), runs: [run], reloads };
  }
  return { tool, outcome: 'failed', message: `Still ${on ? 'off' : 'on'} in ${name}. ${lastLines(run.output)}`.trim(), runs: [run] };
}

// ---------- Install and uninstall ----------

/**
 * The files of a tool's own record of its plugins: what its plugin commands may change, whose bytes are kept before and after
 * each run (FIL-03); what recordReadable reads; and what main.ts startWatching watches.
 */
export const pluginRecordFiles = (context: Pick<PluginContext, 'home' | 'overrides'>, tool: PluginTool): string[] => {
  const root = configRootOf(context, tool);
  switch (tool) {
    case 'claude-cli': return [join(root, 'settings.json'), join(root, 'plugins/installed_plugins.json'), join(root, 'plugins/known_marketplaces.json')];
    case 'copilot-cli': return [join(root, 'settings.json'), join(root, 'config.json')];
    case 'codex-cli': return [join(root, 'config.toml')];
  }
};

const readOrNull = (path: string) => readFile(path, 'utf8').catch(() => null);

/** Keeps a native command's output and the bytes of each file it changed, before and after, in Central Knot's data folder (FIL-03). */
async function keepRecord(context: PluginContext, tool: HarnessId, command: string, output: string, changed: NativeRun['changed']): Promise<void> {
  const folder = join(context.dataDir, 'native', `${new Date().toISOString().replace(/[:.]/g, '-')}-${tool}-${randomUUID().slice(0, 8)}`);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'command.txt'), `${command}\n\n${output}\n`);
  for (const [index, entry] of changed.entries()) {
    if (entry.before !== null) await writeFile(join(folder, `${index}-before-${basename(entry.path)}`), entry.before);
    if (entry.after !== null) await writeFile(join(folder, `${index}-after-${basename(entry.path)}`), entry.after);
  }
}

/** Runs one native command for a tool against the chosen home, keeping the prior bytes of every file it may change. */
async function native(context: PluginContext, tool: PluginTool, args: string[]): Promise<NativeRun> {
  const binary = context.binaries[tool];
  const command = `${harnesses[tool].binary} ${args.join(' ')}`;
  if (!binary) return { tool, command, ok: false, output: noCli(tool), changed: [] };
  const files = pluginRecordFiles(context, tool);
  const before = await Promise.all(files.map(readOrNull));
  const env: NodeJS.ProcessEnv = { ...gitEnv(), HOME: context.home, USERPROFILE: context.home, PATH: pathBeside(binary),
    ...(context.actual ? {} : homeVariables(context.home)) };
  const override = context.overrides?.[tool];
  // Codex on Windows finds its home from the system, not HOME or USERPROFILE (seen with ChatGPT desktop's Codex 0.165), so
  // it is named outright. CODEX_HOME at the default root is what Codex reads anyway. CLAUDE_CONFIG_DIR is never set
  // this way, because it also moves .claude.json.
  const variable = harnesses[tool].configEnv;
  if (override && variable) env[variable] = override;
  else if (tool === 'codex-cli') env.CODEX_HOME = join(context.home, harnesses[tool].defaultConfig);
  else if (variable) dropVariable(env, variable);
  const result = await run(binary, args, { env, cwd: context.home, timeoutMs: context.timeoutMs ?? 180_000 });
  if (result.leftRunning) context.log?.(`\`${command}\`: ${NOT_ALL_STOPPED}`);
  const after = await Promise.all(files.map(readOrNull));
  const changed = files.map((path, index) => ({ path, before: before[index], after: after[index] })).filter(entry => entry.before !== entry.after);
  // The record of what changed is kept beside the result, not instead of it: if it can't be written (a full disk), what
  // the tool did is still reported, so a real install stays in the report and its Undo.
  if (changed.length) await keepRecord(context, tool, command, result.output, changed).catch(() => undefined);
  const output = result.code === 'timeout' ? `${command} did not finish in time and was stopped. ${result.output}`.trim() : result.code === 'missing' ? `${binary} could not be run.` : result.output || (result.code === 0 ? '' : `It gave no reason (exit code ${result.code}).`);
  return { tool, command, ok: result.code === 0, output, changed };
}

/** Each tool's own install and uninstall of plugin@marketplace (`id`). Claude Code's uninstall would delete the plugin's data folder without `--keep-data`. */
const installArgs = (tool: PluginTool, id: string) => ({ 'claude-cli': ['plugin', 'install', id, '--scope', 'user'], 'copilot-cli': ['plugin', 'install', id], 'codex-cli': ['plugin', 'add', id, '--json'] })[tool];
const uninstallArgs = (tool: PluginTool, id: string) => ({ 'claude-cli': ['plugin', 'uninstall', id, '--scope', 'user', '--keep-data'], 'copilot-cli': ['plugin', 'uninstall', id], 'codex-cli': ['plugin', 'remove', id, '--json'] })[tool];

/**
 * The marketplaces a tool's own add refused while the app runs, by tool and source, with the tool's version then and why in its
 * own words: not tried there again until the person's Refresh empties this (forgetRefusals, from main.ts, beside
 * discovery.ts forgetVersions) or that tool's version changes. Nothing is stored; the Plugins page says it where that tool's
 * state is said (refusedBy, read into MarketplaceView refusedBy).
 */
const refusals = new Map<string, { version?: string; said: string }>();
export const forgetRefusals = () => refusals.clear();
const refusalKey = (tool: HarnessId, source: string) => `${tool}\u0000${source}`;
/** Why a tool can't take this marketplace now, as its own add said, while that tool is the version that said it. */
export async function refusedBy(context: Pick<PluginContext, 'binaries'>, tool: HarnessId, source: string): Promise<string | undefined> {
  const known = refusals.get(refusalKey(tool, source)), binary = context.binaries[tool];
  return known && binary && known.version === (await probeVersion(binary)).version ? known.said : undefined;
}

/**
 * Adds a marketplace to one tool's own list, with the tool's own command, unless it is there already: `there` (nothing ran),
 * `added`, `held` (the tool can't take it, refused it already (refusedBy), or has a different marketplace under its name, which
 * is never replaced) or `failed`, each with words to show. Nothing is installed.
 */
export async function addMarketplace(context: PluginContext, catalog: Catalog, tool: PluginTool): Promise<{ outcome: 'there' | 'added' | 'held' | 'failed'; message: string; runs: NativeRun[] }> {
  const name = toolNames[tool];
  const refusal = tool === 'codex-cli' ? undefined : catalog.codexOnly ?? (tool === 'copilot-cli' ? catalog.copilotRefuses : undefined) ?? await refusedBy(context, tool, catalog.source);
  if (refusal) return { outcome: 'held', message: `${refusal} Nothing was added to ${name}.`, runs: [] };
  const held = await heldBy(context, tool, catalog.name, catalog.source);
  if (held) return { outcome: 'held', message: heldReason(tool, catalog.name, held), runs: [] };
  if (await registeredSource(context, tool, catalog.name)) return { outcome: 'there', message: `Already in ${name}’s own plugin list.`, runs: [] };
  // Codex's CLI won't add a marketplace to a home whose .codex folder doesn't exist yet (a fresh Practice copy).
  if (tool === 'codex-cli') await mkdir(configRootOf(context, tool), { recursive: true });
  // The tool's own add fetches a Git marketplace and fails silently, so this computer's access is checked first.
  const access = catalog.kind === 'git' && context.binaries[tool] ? await checkAccess(context, catalog.source) : undefined;
  if (access && access.state !== 'ok') return { outcome: 'failed', message: `${access.message} Nothing was added to ${name}.`, runs: [] };
  const add = await native(context, tool, ['plugin', 'marketplace', 'add', catalog.source]);
  // Only the tool's own record counts: a command that said it worked and listed nothing did not add it.
  if (add.ok && (await registeredSource(context, tool, catalog.name))) return { outcome: 'added', message: `Added to ${name}’s own plugin list.`, runs: [add] };
  // Check transient macOS Git/Xcode setup failures before caching a tool refusal, so a blocked shim never poisons refusals.
  const setup = !add.ok ? gitSetupFailure(1, add.output, 'marketplace') : undefined;
  if (setup) return { outcome: 'failed', message: `${setup.message} Nothing was added to ${name}.`, runs: [add] };
  // The tool itself refused the marketplace: its own words name the marketplace's file, so it read the marketplace and said no
  // ("Invalid marketplace.json"). Kept, so no later click runs it again (refusedBy). Any other failure (no network, a timeout) is
  // said as it was, and tried again at the next click.
  if (!add.ok && context.binaries[tool] && /marketplace\.json/i.test(add.output)) refusals.set(refusalKey(tool, catalog.source), { version: (await probeVersion(context.binaries[tool]!)).version, said: `${name} refused this marketplace: “${lastLines(add.output)}” It isn’t tried there again until Refresh, or a new version of ${name}.` });
  return { outcome: 'failed', message: `Could not add the marketplace${add.ok ? `: ${name} doesn’t list it` : ''}. ${lastLines(add.output)}`.trim(), runs: [add] };
}

/** Installs one plugin into one tool: adds the marketplace there if needed (never replacing a different one of the same name), installs, then reads the tool's record. */
export async function install(context: PluginContext, catalog: Catalog, plugin: string, tool: PluginTool): Promise<ActionReport> {
  const name = toolNames[tool];
  // Claude Code won't install a plugin it has from the Anthropic Directory again from a marketplace: it already has it.
  const item = tool === 'claude-cli' ? catalog.plugins.find(candidate => candidate.name === plugin) : undefined;
  const directory = item ? await fromDirectory(context, catalog, item) : undefined;
  if (directory?.state === 'installed') return { tool, outcome: 'installed', ...(directory.version ? { version: directory.version } : {}), message: `Already installed in ${name}, from the Anthropic Directory.`, runs: [] };
  if (directory?.state === 'held') return { tool, outcome: 'held', message: directory.reason, runs: [] };
  // Held first: a same-named plugin installed from the other marketplace is not this one "already installed".
  const listed = await addMarketplace(context, catalog, tool);
  const runs = listed.runs;
  if (listed.outcome === 'held' || listed.outcome === 'failed') return { tool, outcome: listed.outcome, message: listed.message, runs };
  const registered = listed.outcome === 'there';
  if (registered) {
    const already = await installState(context, tool, catalog.name, plugin);
    if (already.state === 'installed') return { tool, outcome: 'installed', ...(already.version ? { version: already.version } : {}), message: `Already installed in ${name}.`, runs };
  }
  const id = `${plugin}@${catalog.name}`;
  const installed = await native(context, tool, installArgs(tool, id));
  runs.push(installed);
  const state = await installState(context, tool, catalog.name, plugin);
  if (state.state === 'installed' && !state.off) return { tool, outcome: 'installed', changed: true, ...(state.version ? { version: state.version } : {}), ...(state.live ? { live: true as const } : {}), ...withNext(context, tool, await installedReloads(context, tool, catalog.name, plugin, true), `${installed.ok ? 'Installed' : 'The command reported a problem, but it is installed'}${state.live ? ', loaded live from the marketplace folder' : ''}.`), runs };
  if (state.state === 'not-known') return { tool, outcome: 'not-known', message: state.reason, runs };
  // A marketplace the tool already had is used as the tool last fetched it: flag only when its own separate copy (not the source folder itself) is readable and lacks this plugin.
  const known = registered && tool === 'claude-cli' ? record((await recordJson(context, join(configRootOf(context, tool), 'plugins/known_marketplaces.json')))?.[catalog.name]) : undefined;
  const where = text(known?.installLocation);
  const copy = where && !sameSource(where, catalog.source) ? await folderCatalog(context, where) : undefined;
  const setup = !installed.ok ? gitSetupFailure(1, installed.output, 'marketplace') : undefined;
  return { tool, outcome: 'failed', ...(copy && !copy.problem && copy.name === catalog.name && !copy.plugins.some(candidate => candidate.name === plugin) ? { staleMarketplace: true as const } : {}), message: `Not installed. ${setup ? setup.message : lastLines(installed.output)}`.trim(), runs };
}

/**
 * Updates an installed plugin through the tool's own commands, then reads its record: only the version it then records
 * counts. A Git marketplace's copy in the tool is refreshed first, since each tool installs from its own copy. Routes,
 * as run on Claude Code 2.1.311, Copilot CLI 1.0.105 and Codex 0.142.3: Claude Code `plugin marketplace update M`, then
 * `plugin update P@M --scope user` (without the refresh it says it is already at the latest); Copilot CLI `plugin
 * marketplace update M`, then `plugin update P@M`; Codex `plugin marketplace upgrade M` (which moves the installed copy
 * on its own), then `plugin add P@M` again, which for a folder marketplace is what takes the new files. An update is
 * never undone: the tools keep no way back to the earlier copy.
 *
 * `differs` says whether the tool's installed copy differs in content from the marketplace's (pluginstatus.copyDiffers).
 * A copy at the marketplace's version that differs is updated by the same route, and where the tool keeps its copy then
 * (it is at the latest version, as far as it knows), uninstalled and installed again; only a copy that no longer differs
 * counts, and the report says which route did it (`byContent`). With `reinstall` false (an update nobody is watching)
 * that second route is not taken: an uninstall whose install then failed would leave the tool without the plugin.
 *
 * A plugin its person turned off in the tool is still off afterwards: where the tool's own commands turned it on, it is
 * turned off again with the tool's own switch (switchWhole), and the report says so if that didn't hold.
 */
export async function update(context: PluginContext, catalog: Catalog, plugin: string, tool: PluginTool, differs?: () => Promise<boolean>, options: { reinstall?: boolean } = {}): Promise<ActionReport> {
  const held = await heldBy(context, tool, catalog.name, catalog.source);
  if (held) return { tool, outcome: 'held', message: heldReason(tool, catalog.name, held), runs: [] };
  // Codex keeps a plugin's server switches under the plugin's own table, which its uninstall takes out whole: an update
  // that reinstalls would turn those servers back on, so the ones that were off are turned off again.
  const copyNow = async () => (await installedCopies({ ...context, reads: new Map() }, tool)).find(copy => copy.plugin === plugin && copy.marketplace === catalog.name);
  const serversOff = tool === 'codex-cli' ? (await copyNow())?.serversOff ?? [] : [];
  const before = await installState(context, tool, catalog.name, plugin);
  const report = await updateKeptOff(context, catalog, plugin, tool, differs, options);
  const observed = await installState({ ...context, reads: new Map() }, tool, catalog.name, plugin);
  report.previousVersion = before.state === 'installed' ? before.version : undefined;
  report.offeredVersion = catalog.plugins.find(item => item.name === plugin)?.version;
  report.version = observed.state === 'installed' ? observed.version : undefined;
  if (report.outcome === 'updated' && observed.state !== 'installed') {
    return { ...report, outcome: 'not-known', message: 'Couldn’t verify the updated copy in ' + toolNames[tool] + '.' };
  }
  if (!serversOff.length || !report.runs.length) return report;
  const after = await copyNow();
  const lost = serversOff.filter(server => after?.contents?.mcpServers.some(candidate => candidate.name === server) && !after.serversOff?.includes(server));
  for (const server of lost) {
    const again = await setPart(context, catalog.name, plugin, { kind: 'mcp', name: server }, tool, false, catalog.source);
    report.runs.push(...again.runs);
    if (again.outcome !== 'part-off') report.notes = [...(report.notes ?? []), `Its MCP server ${server} was off in ${toolNames[tool]}, and the update turned it on. It couldn’t be turned off again: ${again.message}`];
  }
  return report;
}

/** update, with the whole plugin's own switch kept: one that was off is off after, turned off again where the tool's update turned it on. */
async function updateKeptOff(context: PluginContext, catalog: Catalog, plugin: string, tool: PluginTool, differs: (() => Promise<boolean>) | undefined, { reinstall = true }: { reinstall?: boolean }): Promise<ActionReport> {
  const name = toolNames[tool];
  const id = `${plugin}@${catalog.name}`;
  const wasOff = await wholeOff(context, tool, id);
  const before = await installState(context, tool, catalog.name, plugin);
  const report = await ownUpdate(context, catalog, plugin, tool, differs, { reinstall, stillOff: wasOff }, before);
  if (!wasOff || !report.runs.length || (await installState(context, tool, catalog.name, plugin)).state !== 'installed' || (await wholeOff(context, tool, id))) return report;
  const switched = await switchWhole(context, tool, id);
  if (switched) report.runs.push(switched);
  if (await wholeOff(context, tool, id)) return report;
  return { ...report, message: report.message.replace(`It is still off in ${name}.`, '').trim(), notes: [...(report.notes ?? []), `It was off in ${name}, and the update turned it on. It couldn’t be turned off again: turn it off in ${name}. ${lastLines(switched?.output ?? '')}`.trim()] };
}

/** The update itself (see update): when `stillOff`, says it stays off instead of how to reload. */
async function ownUpdate(context: PluginContext, catalog: Catalog, plugin: string, tool: PluginTool, differs: (() => Promise<boolean>) | undefined, { reinstall, stillOff }: { reinstall: boolean; stillOff: boolean }, before: InstallState): Promise<ActionReport> {
  const name = toolNames[tool];
  if (before.state !== 'installed') return { tool, outcome: 'failed', message: `It isn’t installed in ${name} now.`, runs: [] };
  const offered = catalog.plugins.find(item => item.name === plugin)?.version;
  const current = (version?: string) => !!version && !!offered && compareVersions(version, offered) >= 0;
  // The marketplace's version (or no version known on one side), so only the content can be behind.
  const contentOnly = !!differs && !before.live && !(before.version && offered && compareVersions(before.version, offered) !== 0) && (await differs());
  if (before.live || (current(before.version) && !contentOnly)) return { tool, outcome: 'updated', version: before.version, message: `Already up to date in ${name}.`, runs: [] };
  const runs: NativeRun[] = [];
  if (catalog.kind === 'git' && (await registeredSource(context, tool, catalog.name))) {
    const refresh = await native(context, tool, ['plugin', 'marketplace', tool === 'codex-cli' ? 'upgrade' : 'update', catalog.name]);
    runs.push(refresh);
    if (!refresh.ok) {
      const setup = gitSetupFailure(1, refresh.output, 'marketplace');
      return { tool, outcome: 'failed', message: `Could not refresh ${name}’s copy of the marketplace, so nothing was updated. ${setup ? setup.message : lastLines(refresh.output)}`.trim(), runs };
    }
  }
  const id = `${plugin}@${catalog.name}`;
  const args = { 'claude-cli': ['plugin', 'update', id, '--scope', 'user'], 'copilot-cli': ['plugin', 'update', id], 'codex-cli': ['plugin', 'add', id, '--json'] }[tool];
  const updated = await native(context, tool, args);
  runs.push(updated);
  const updatedSaid = (!updated.ok ? gitSetupFailure(1, updated.output, 'marketplace')?.message : undefined) ?? lastLines(updated.output);
  const after = await installState(context, tool, catalog.name, plugin);
  if (after.state !== 'installed') return { tool, outcome: 'failed', message: `It is no longer installed in ${name}. ${updatedSaid}`.trim(), runs };
  if (contentOnly) return contentUpdate(context, catalog, plugin, tool, differs!, runs, updatedSaid, { reinstall, stillOff });
  const moved = after.version !== before.version || after.path !== before.path;
  if (moved && (current(after.version) || !offered)) return { tool, outcome: 'updated', changed: true, version: after.version, ...withNext(context, tool, await installedReloads(context, tool, catalog.name, plugin, true), `Updated${after.version ? ` to ${after.version}` : ''}.`, stillOff), runs };
  return { tool, outcome: 'failed', message: `Still ${after.version ?? 'the earlier copy'} in ${name}${offered ? `; the marketplace has ${offered}` : ''}. ${updatedSaid}`.trim(), runs };
}

/**
 * The rest of an update for a copy whose content differs at the same version, after the tool's own update ran (`runs`,
 * whose last words were `said`): done if the copy now matches the marketplace's; otherwise the tool kept its copy, so it
 * is uninstalled and installed again, and checked once more.
 */
async function contentUpdate(context: PluginContext, catalog: Catalog, plugin: string, tool: PluginTool, differs: () => Promise<boolean>, runs: NativeRun[], said: string, { reinstall, stillOff }: { reinstall: boolean; stillOff: boolean }): Promise<ActionReport> {
  const name = toolNames[tool];
  const done = async (byContent: 'update' | 'reinstall'): Promise<ActionReport> => {
    const state = await installState(context, tool, catalog.name, plugin);
    const version = state.state === 'installed' ? state.version : undefined;
    const copy = `the marketplace’s copy${version ? ` of ${version}` : ''}`;
    const how = byContent === 'update' ? `Updated to ${copy}.` : `Reinstalled from ${copy}: ${name}’s own update kept the copy it had.`;
    return { tool, outcome: 'updated', changed: true, version, byContent, ...withNext(context, tool, await installedReloads(context, tool, catalog.name, plugin, true), how, stillOff), runs };
  };
  if (!(await differs())) return done('update');
  if (!reinstall) return { tool, outcome: 'failed', kept: true, message: `${name}’s own update kept the copy it had, which still differs from the marketplace’s. Update it on its page to reinstall it. ${said}`.trim(), runs };
  const id = `${plugin}@${catalog.name}`;
  const removed = await native(context, tool, uninstallArgs(tool, id));
  runs.push(removed);
  if ((await installState(context, tool, catalog.name, plugin)).state === 'installed') return { tool, outcome: 'failed', message: `Still differs from the marketplace’s copy in ${name}, and it couldn’t be reinstalled: ${lastLines(removed.output) || said}`.trim(), runs };
  const added = await native(context, tool, installArgs(tool, id));
  runs.push(added);
  const addedSaid = (!added.ok ? gitSetupFailure(1, added.output, 'marketplace')?.message : undefined) ?? lastLines(added.output);
  if ((await installState(context, tool, catalog.name, plugin)).state !== 'installed') return { tool, outcome: 'failed', message: `Uninstalled from ${name} to reinstall it, but it isn’t installed again. Install it again from this page. ${addedSaid}`.trim(), runs };
  if (!(await differs())) return done('reinstall');
  return { tool, outcome: 'failed', message: `Reinstalled, but ${name}’s copy still differs from the marketplace’s. ${addedSaid}`.trim(), runs };
}

/** Uninstalls through the tool's own command and reads its record again. The marketplace stays added there. */
export async function uninstall(context: PluginContext, marketplace: string, plugin: string, tool: PluginTool, source: string): Promise<ActionReport> {
  const name = toolNames[tool];
  const held = await heldBy(context, tool, marketplace, source);
  if (held) return { tool, outcome: 'held', message: heldReason(tool, marketplace, held), runs: [] };
  const before = await installState(context, tool, marketplace, plugin);
  // Copilot CLI's uninstall of a live folder copy only sets enabledPlugins to false (its folder stays), which installState reads
  // as installed, live and off; that counts as uninstalled here (marketplaces.ts undoTurn rewrites the report to plugin-off;
  // pluginplan.ts reverse marks the op keptOff for Undo's hover).
  const gone = (at: InstallState) => at.state === 'not-installed' || (tool === 'copilot-cli' && at.state === 'installed' && !!at.live && !!at.off);
  if (gone(before)) return { tool, outcome: 'uninstalled', message: `Not installed in ${name}.`, runs: [] };
  const id = `${plugin}@${marketplace}`, beforeReloads = await installedReloads(context, tool, marketplace, plugin, false);
  const removed = await native(context, tool, uninstallArgs(tool, id));
  const state = await installState(context, tool, marketplace, plugin);
  if (gone(state)) return { tool, outcome: 'uninstalled', changed: true, message: `Uninstalled from ${name}. The marketplace stays added there.${before.state === 'installed' && before.live ? ' Its folder is the marketplace’s own and stays.' : ''}`, runs: [removed], reloads: beforeReloads };
  return { tool, outcome: 'failed', message: `Still installed. ${lastLines(removed.output)}`.trim(), runs: [removed] };
}


/** The end of a tool's own message, shown as it is. */
const lastLines = (output: string) => output.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 400);

/** Reload sentence from the one reload table (reload.ts), keeping "still off" (and no reload chips) when an updated plugin stays off. */
const withNext = (context: PluginContext, tool: PluginTool, reloads: ReloadChange[], message: string, stillOff?: boolean) => {
  const tail = stillOff ? `It is still off in ${toolNames[tool]}.` : reloadAdvice(settleReloads(reloads), context.ways).text;
  return { message: `${message} ${tail}`.trim(), reloads: stillOff ? [] : reloads };
};

