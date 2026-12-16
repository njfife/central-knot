// The plugin text (MAP.md, "Plugins"): the names, descriptions and first lines of the skills, agents and MCP servers in the
// plugins of the marketplaces listed here, kept for Find to search plugins that are not installed. A job of its own in the main
// process, outside the queue, that reads text and nothing more: nothing fetched is installed or run, and nothing is written to
// a home or a tool, only this build's plugin-text.json (writeDurably).
// - A plugin kept in its marketplace: its catalog's own read (plugins.ts parseCatalog `keepContents`), at every run.
// - A plugin kept in another repository (catalogdetail.ts remoteOf): at its pinned commit (unpinned: its ref's tip, once a day),
//   probed for filtering (`git ls-remote --heads`, capability trace bounded at PROBE_READ), then the tree with no contents and only the files the
//   app's reader names (catalogdetail.ts searchedParts, capped at MOST_READ), in a bare repository made for that one fetch and
//   deleted after (fetchRepository). One fetch per repository and commit serves all its plugins.
// - Failures are diagnosed structurally first (`RunResult.reason`: overflow, timeout, missing, spawn error) before delegating
//   non-overflow Git errors to `plugins.ts gitFailure`, so truncated output never misclassifies leaked refs and never infers
//   repository size, while preserving server ambiguity and upstream Git classifications. Current failures and their actual
//   scheduled retry times (`dueAt`, shared with `plan`) are exposed on `PluginTextView.failures` (read by
//   `settingspage.ts pluginTextFailuresFold` and `matrix.ts coverageTitle`) and logged with trailing `[ck op=plugin-text ...]`
//   tags for correlation and recovery tracking.
// A run (pluginTextJob run): the listed marketplaces' catalogs as their copies on disk say; what is gone dropped (settle); what is
// outstanding fetched eight at a time while the switch is on (off, a run only matches the file to the listing), each fetch begun
// only while still wanted and its result checked against the listing again before it is kept and saved (keep). `retry()` clears
// waiting timers so failed reads can be tried again at once. The text is one home's at a time: a home switch drops what the new
// home doesn't list (kept text, failures and backoff waits together), read again on return.
// Not here: which marketplaces are listed (marketplaces.ts listings, and its look, which reports each new listing), how Git runs
// and classifies Git/Xcode errors (plugins.ts runGit, gitFailure), the switch (main.ts AppSettings pluginText) and its row on
// Settings (settingspage.ts pluginTextRow), or the Settings log viewer (settingspage.ts logBlock).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, posix, relative } from 'node:path';
import { searchedFile, searchedParts } from './catalogdetail.ts';
import { plural } from './model.ts';
import { catalogFolder, eachLimited, gitFailure, gitSetupFailure, parseCatalog, runGit, sameSource, sourceKey, type RunOptions, type RunResult } from './plugins.ts';
import { errorCode, writeDurably } from './share.ts';
import type { SourceIssues } from './sourceissues.ts';
import { githubRepo, isFolder, record } from './values.ts';
import type { CatalogPlugin, PluginContents, PluginTextFailure, PluginTextView } from './types.ts';

/** One item of a plugin, as kept. */
export interface PluginTextItem {
  kind: 'skill' | 'agent' | 'mcp';
  name: string;
  description: string;
  /** The first 1,000 characters of its file; a server's, of its entry as JSON. */
  start: string;
  /** A server's command or address. */
  runs?: string;
  /** A skill's folder or an agent's file, inside the plugin. */
  path?: string;
}
/** One plugin's text, kept by its marketplace's canonical source and its name (textKey). */
export interface PluginText {
  /** Its marketplace, as listed. */
  source: string;
  marketName: string;
  plugin: string;
  /** Kept elsewhere: what chose its files (fromOf). One that is not its plugin's now (its pin moved, the new read not landed) is still given, not counted as read. */
  from?: string;
  /** The commit its text was read at, for a plugin kept in another repository. */
  commit?: string;
  /** Kept elsewhere: when its text was fetched (an unpinned plugin is fetched again a day after). Kept in its marketplace: when its text last changed in the catalog's read. */
  readAt: string;
  items: PluginTextItem[];
}

const FORMAT = 1;
const START_CHARS = 1000;
const AT_ONCE = 8;
const DAY_MS = 24 * 60 * 60_000;
/** A repository that could not be read waits this long before it is tried again, doubling each time, up to a day. */
const RETRY_MS = 10 * 60_000;
/**
 * What bounds a read, so that it can neither slow nor fill the app: only a server that has said it filters is fetched from, and
 * then only one commit's tree and the chosen files; the capability probe and temporary repo setup are capped at PROBE_READ
 * (4 MB), distinct from the larger MOST_READ (32 MB) cap for tree/file-listing/blob reads; per plugin at most MOST_ENTRIES
 * entries are looked at and MOST_FILES files chosen; each git command stops at GIT_MS.
 */
const MOST_ENTRIES = 20_000, MOST_FILES = 2_000, PROBE_READ = 4 * 1024 * 1024, MOST_READ = 32 * 1024 * 1024, GIT_MS = 60_000;
/** Full-success remote repos are batched at most this many per compact log line. */
const BATCH_LOG_REPOS = 20;
/** One packet-trace line emitted by Git's `GIT_TRACE_PACKET=1` (`GIT_TRACE_BARE=1`, or timestamp + optional `file:line`), never matching `remote:` or `fatal:` lines. */
const PACKET_LINE = /^(?:\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:\s+\S+:\d+)?\s+)?packet:\s+\S+[<>](?: |$)/;
/** What a server says it can do, in a packet Git received (its trace names the program that received it): v2's `fetch=` values, or v0's list after the first ref's NUL. */
const CAPABILITIES = /^(?:\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:\s+\S+:\d+)?\s+)?packet:\s+\S+< (?:fetch(?:=(.*))?|[0-9a-f]{40,64} \S+\\0(.*))$/m;
/** The files a plugin's own lists are in: fetched first, with the links, since they name the rest. */
const MANIFESTS = ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json', '.mcp.json'];

type GitStep = 'probe' | 'setup' | 'tree' | 'commit' | 'list-folder' | 'fetch-files' | 'read-files';
type Step = GitStep | 'choose-files';
const OPERATIONS: Record<Step, string> = {
  probe: 'Checking server capabilities',
  setup: 'Preparing temporary Git workspace',
  tree: 'Fetching commit tree',
  commit: 'Resolving fetched commit',
  'list-folder': 'Listing plugin files',
  'fetch-files': 'Fetching plugin files',
  'read-files': 'Reading plugin files',
  'choose-files': 'Choosing plugin files',
};
const GIT_OUTPUT_KIND: Record<GitStep, string> = {
  probe: 'Git capability-check output',
  setup: 'Git workspace setup output',
  tree: 'Git commit-tree fetch output',
  commit: 'Git commit-resolution output',
  'list-folder': 'Git file-listing output',
  'fetch-files': 'Git plugin-file fetch output',
  'read-files': 'Git plugin-file content output',
};
const outputKind = (step: GitStep, stream: 'stdout' | 'stderr' | 'output') => (step === 'probe' && stream === 'stderr' ? 'Git capability-check diagnostic output'
  : step === 'probe' && stream === 'stdout' ? 'Git capability-check ref list'
  : step === 'read-files' && stream === 'stderr' ? 'Git plugin-file read diagnostic output'
  : step === 'list-folder' && stream === 'stderr' ? 'Git file-listing diagnostic output'
  : step === 'commit' && stream === 'stderr' ? 'Git commit-resolution diagnostic output'
  : GIT_OUTPUT_KIND[step]);

/** One diagnosed step failure: operation slug, cause slug, UI sentence, log fragment, and exact truncation details when cut. */
export interface StepProblem {
  step: Step;
  cause: string;
  reason: string;
  logText: string;
  truncated?: { what: string; limitBytes: number; stream: 'stdout' | 'stderr' | 'output' };
}
class StepError extends Error {
  readonly problem: StepProblem;
  constructor(problem: StepProblem) { super(problem.reason); this.problem = problem; }
}
interface ReadLimits { probeBytes: number; readBytes: number }

const textKey = (source: string, plugin: string) => `${sourceKey(source)}\u0000${plugin}`;
type Remote = NonNullable<CatalogPlugin['remote']>;
/** One fetch per repository and pin (unpinned: per ref), shared by the plugins in it. */
const fetchKey = ({ url, sha, ref }: Remote) => `${url}\u0000${sha ?? `@${ref ?? ''}`}`;
/** What chooses a plugin's files in its repository: the repository, folder, ref and pin, and the lists its marketplace entry gives. */
const fromOf = (remote: Remote, entry: Record<string, unknown>, codexOnly = false) =>
  JSON.stringify([remote.url, remote.path, remote.ref ?? '', remote.sha ?? '', entry.skills ?? null, entry.agents ?? null, entry.mcpServers ?? null, codexOnly]);

/** Short readable label for a repository URL: "owner/repo" on GitHub, else host/path without scheme or ".git". */
export function repoLabel(url: string): string {
  return githubRepo(url) ?? url.trim().replace(/^[a-z]+:\/\/(?:[^@/]+@)?/, '').replace(/^[^@/]+@([^:]+):/, '$1/').replace(/\.git\/?$/, '').replace(/\/+$/, '');
}
/** Human-readable byte limit: exact MB or KB when divisible, else exact byte count. */
export function formatByteLimit(bytes: number): string {
  if (bytes > 0 && bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)} MB`;
  if (bytes > 0 && bytes % 1024 === 0) return `${bytes / 1024} KB`;
  return `${bytes} bytes`;
}
/** Percent-encodes characters that would break `[ck key=value ...]` log trailers while keeping URLs readable. */
const encodeTag = (value: string) => value.replace(/[%[\]=\s]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
/** Same encoding, plus `,` and `|` for list/tuple values in `[ck ...]`. */
const encodePart = (value: string) => value.replace(/[%[\]=\s,|]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);

/**
 * Diagnoses a failed `runGit` step. Inspects structured `RunResult.reason` FIRST before any text matching on `output`, so
 * output overflow never misclassifies leaked ref or file names (e.g. `fix-404`) as missing/access errors and never infers
 * repository size; non-overflow Git exits delegate to `plugins.ts gitFailure` so upstream classifications flow through verbatim.
 * Only claims `stdout` or `stderr` when the other stream stayed strictly below `limitBytes`; when both reached `limitBytes`,
 * reports `stdout or stderr` rather than assuming both were cut (a stream of exact length `limitBytes` need not have overflowed).
 * Post-probe timeouts report the step timeout honestly instead of claiming the server could not be reached.
 */
export function stepFailure(
  ran: Pick<RunResult, 'code' | 'output' | 'stdout' | 'stderr' | 'reason' | 'spawnError'>,
  step: GitStep,
  limitBytes: number,
  options: boolean | { stripPackets?: boolean; stripRef?: string } = false,
): StepProblem {
  const { stripPackets = false, stripRef } = typeof options === 'boolean' ? { stripPackets: options } : options;
  if (ran.reason === 'overflow') {
    const outAtCap = ran.stdout.length >= limitBytes, errAtCap = ran.stderr.length >= limitBytes;
    const stream: 'stdout' | 'stderr' | 'output' = errAtCap && !outAtCap ? 'stderr' : outAtCap && !errAtCap ? 'stdout' : 'output';
    const streamLabel = stream === 'output' ? 'stdout or stderr' : stream;
    const what = `${outputKind(step, stream)} (${streamLabel})`;
    const message = `${what} exceeded the ${formatByteLimit(limitBytes)} output limit and was cut. Automatic retries will keep hitting this limit unless the command outputs less.`;
    return { step, cause: 'output-limit', reason: message, logText: message, truncated: { what, limitBytes, stream } };
  }
  let cleaned = stripPackets ? ran.output.split('\n').filter(line => !PACKET_LINE.test(line.replace(/\r$/, ''))).join('\n') : ran.output;
  if (stripRef && stripRef !== 'HEAD') cleaned = cleaned.split(stripRef).join('<ref>');
  if (ran.reason === 'missing' || ran.code === 'missing') {
    const fail = gitSetupFailure('missing', '', 'repository')!;
    return { step, cause: fail.state, reason: fail.message, logText: fail.message };
  }
  if (ran.reason === 'timeout' || ran.code === 'timeout') {
    // A macOS developer-tools dialog can hang until timeout while printing xcrun/xcode-select output; preserve that setup diagnosis.
    const setup = gitSetupFailure('timeout', cleaned, 'repository');
    if (setup) return { step, cause: setup.state, reason: setup.message, logText: setup.message };
    if (step === 'probe') {
      const fail = gitFailure('timeout', '', 'repository');
      return { step, cause: fail.state, reason: fail.message, logText: fail.message };
    }
    const message = `Git timed out after ${Math.round(GIT_MS / 1000)} seconds during this step.`;
    return { step, cause: 'timeout', reason: message, logText: message };
  }
  if (ran.reason === 'error') {
    const message = ran.spawnError || 'Git could not be started.';
    return { step, cause: 'spawn-error', reason: message, logText: message };
  }
  // Local Git/Xcode setup blockers take precedence over post-probe ref/folder fallbacks.
  const setup = gitSetupFailure(ran.code, cleaned, 'repository');
  if (setup) return { step, cause: setup.state, reason: setup.message, logText: setup.message };
  // After the probe already proved repository access, a missing branch/tag or unadvertised commit must not fall through to "No access, or no repository there".
  if (step === 'tree') {
    if (/couldn't find remote ref\b/i.test(ran.output)) {
      const message = 'The requested branch or tag was not found in the repository.';
      return { step, cause: 'missing-ref', reason: message, logText: message };
    }
    if (/unadvertised object|not our ref/i.test(ran.output)) {
      const message = 'The pinned commit is not available from this repository.';
      return { step, cause: 'missing-commit', reason: message, logText: message };
    }
  }
  const fail = gitFailure(ran.code, cleaned, 'repository');
  return { step, cause: fail.state, reason: fail.message, logText: fail.message };
}

/** A plugin's items as kept, from what the reader found. */
const itemsOf = (parts: Pick<PluginContents, 'skills' | 'agents' | 'mcpServers'>): PluginTextItem[] => [
  ...parts.skills.map(part => ({ kind: 'skill' as const, name: part.name, description: part.description, start: part.text.slice(0, START_CHARS), path: part.path })),
  ...parts.agents.map(part => ({ kind: 'agent' as const, name: part.name, description: part.description, start: part.text.slice(0, START_CHARS), path: part.path })),
  ...parts.mcpServers.map(server => ({ kind: 'mcp' as const, name: server.name, description: '', start: server.entry.slice(0, START_CHARS), runs: server.runs })),
];

// ---------- What the listed marketplaces hold ----------

/** A plugin of a listed marketplace that can be read: kept in its marketplace (`items`, read with its catalog) or in another repository (`remote`). */
interface Wanted { key: string; source: string; marketName: string; plugin: string; items?: PluginTextItem[]; remote?: Remote; entry?: Record<string, unknown>; from?: string; codexOnly?: boolean }
/** The marketplaces listed in the open home (marketplaces.ts listings), and whether every list they come from could be read. */
export interface Listed { sources: string[]; complete: boolean }
/**
 * The listed marketplaces (`markets`) and those whose catalog was read (by sourceKey), the Git ones with no copy here yet (`absent`),
 * each plugin of those read that can be read (by textKey), and whether the listing was read whole.
 */
interface Listing { markets: Set<string>; read: Set<string>; absent: string[]; wanted: Map<string, Wanted>; complete: boolean }

/** The listed marketplaces' catalogs, as their copies on disk say: a Git marketplace not fetched yet is not read. */
async function readListing(dataDir: string, { sources, complete }: Listed): Promise<Listing> {
  const listing: Listing = { markets: new Set(sources.map(sourceKey)), read: new Set(), absent: [], wanted: new Map(), complete };
  for (const source of sources) {
    const folder = isFolder(source), root = folder ? source : catalogFolder({ dataDir }, source);
    if (!existsSync(root)) listing.absent.push(source);
    const catalog = await parseCatalog(root, source, folder ? 'folder' : 'git', { keepContents: true }).catch(() => undefined);
    if (!catalog || catalog.problem) continue;
    listing.read.add(sourceKey(source));
    for (const plugin of catalog.plugins) {
      const key = textKey(source, plugin.name), named = { key, source, marketName: catalog.name, plugin: plugin.name };
      // Its `source` names the repository, not a path in it (as marketplaces.ts locate reads it).
      const { source: _where, ...entry } = plugin.entry ?? {};
      if (plugin.folder && plugin.contents) listing.wanted.set(key, { ...named, items: itemsOf(plugin.contents) });
      else if (!plugin.folder && plugin.remote) listing.wanted.set(key, { ...named, remote: plugin.remote, entry, from: fromOf(plugin.remote, entry, !!catalog.codexOnly), ...(catalog.codexOnly ? { codexOnly: true } : {}) });
    }
  }
  return listing;
}

// ---------- One repository, as text ----------

/** One fetch: a repository at a pinned commit, or at its ref's tip (`at`), and its plugins. */
interface Fetch { key: string; url: string; at: string; plugins: Wanted[] }
/** What a fetch gave: the commit, each plugin's items by textKey, and per-plugin failures; or a repo-level failure. */
type Fetched = { commit: string; items: Map<string, PluginTextItem[]>; failures: Map<string, StepProblem> } | { failure: StepProblem };
/** A plugin's folder at that commit: each blob by its path in the folder, which of them are links, and where it is laid out on disk. */
interface Laid { want: Wanted; folder: string; blobs: Map<string, string>; links: Set<string> }
/** Git run in the repository being read, stopped by the fetch's signal, its output kept up to `readBytes`. */
type InRepo = (args: string[], options?: RunOptions) => ReturnType<typeof runGit>;

/** `git cat-file --batch` output (`<id> blob <size>`, the bytes, a newline; `<id> missing`) as each blob's bytes by id. */
function blobsFrom(out: Buffer): Map<string, Buffer> {
  const blobs = new Map<string, Buffer>();
  for (let at = 0; at < out.length;) {
    const end = out.indexOf(10, at);
    if (end < 0) break;
    const [id, , size] = out.subarray(at, end).toString('latin1').split(' ');
    if (size === undefined) { at = end + 1; continue; }
    blobs.set(id!, out.subarray(end + 1, end + 1 + Number(size)));
    at = end + 2 + Number(size);
  }
  return blobs;
}

/**
 * Whether a repository's server filters what it sends, asked before anything is fetched from it (one that declines a filtered
 * fetch sends the whole commit instead): its capabilities, through `ls-remote --heads` (sending `ref-prefix refs/heads/` on
 * protocol v2 so tags and pull refs are not advertised) with Git's packet trace on. Once the capability line has been captured
 * within `probeBytes` (4 MB by default), subsequent packet-trace lines are discarded so large branch lists or protocol v0
 * advertisements do not overflow stderr, while stdout, non-packet stderr, pre-capability trace and unended lines still fail
 * closed at `probeBytes`. True only when the probe ended well and received the capability `filter` itself; else a structured
 * StepProblem, and nothing is fetched.
 */
async function filters(url: string, signal: AbortSignal, probeBytes: number): Promise<true | StepProblem> {
  let sawCapabilities = false;
  const keepStderrLine = (line: string) => {
    if (sawCapabilities && PACKET_LINE.test(line)) return false;
    if (!sawCapabilities && CAPABILITIES.test(line)) sawCapabilities = true;
    return true;
  };
  const asked = await runGit(['ls-remote', '--heads', '--', url, 'HEAD'], GIT_MS, {
    signal, maxBytes: probeBytes, env: { GIT_TRACE_PACKET: '1', GIT_TRACE_BARE: '1' }, keepStderrLine,
  });
  if (asked.code !== 0) return stepFailure(asked, 'probe', probeBytes, true);
  const said = CAPABILITIES.exec(asked.stderr.toString('utf8').replace(/\r/g, ''));
  if (!said) return { step: 'probe', cause: 'no-capabilities', reason: 'Its server did not say what it can send.', logText: 'its server did not say what it can send.' };
  return (said[1] ?? said[2] ?? '').trim().split(/\s+/).includes('filter')
    || { step: 'probe', cause: 'no-filter', reason: 'Its server declines a filtered fetch, and a whole copy is never taken.', logText: 'its server declines a filtered fetch, and a whole copy is never taken.' };
}

/** A plugin's folder at `commit`, listed (no contents yet), to be laid out in `folder`; or why it can't be. Submodules are skipped. */
async function listFolder(git: InRepo, commit: string, want: Wanted, folder: string, readBytes: number, stripRef?: string): Promise<Laid | StepProblem> {
  const path = want.remote!.path.replace(/\/+$/, ''), prefix = path ? `${path}/` : '';
  const listed = await git(['ls-tree', '-r', '-z', commit, ...(path ? ['--', path] : [])]);
  if (listed.code !== 0) return stepFailure(listed, 'list-folder', readBytes, { stripRef });
  const entries = listed.stdout.toString('utf8').split('\0').filter(Boolean);
  if (entries.length > MOST_ENTRIES) {
    return { step: 'list-folder', cause: 'too-many-entries', reason: `Its folder lists more than ${MOST_ENTRIES.toLocaleString('en-US')} entries.`, logText: `more than ${MOST_ENTRIES} files.` };
  }
  const laid: Laid = { want, folder, blobs: new Map(), links: new Set() };
  for (const line of entries) {
    const tab = line.indexOf('\t'), [mode, type, id] = line.slice(0, tab).split(' '), name = line.slice(tab + 1);
    if (type !== 'blob' || !name.startsWith(prefix)) continue;
    laid.blobs.set(name.slice(prefix.length), id!);
    if (mode === '120000') laid.links.add(name.slice(prefix.length));
  }
  // Nothing under it (absent, or a file of that name): no folder there.
  return laid.blobs.size ? laid
    : { step: 'list-folder', cause: 'missing-folder', reason: 'Its folder is not in the repository at that commit.', logText: 'its folder is not in the repository at that commit.' };
}

/**
 * The folder laid out for the reader's first pass: an empty stand-in for each file it may name (searchedFile), every file fetched
 * already with its text (`first`: the manifests, and what a linked manifest leads to), and its links, made last, so that no
 * file is written through one.
 */
async function layOut(laid: Laid, first: Map<string, Buffer>) {
  for (const [name, id] of laid.blobs) if (!laid.links.has(name) && (searchedFile(name) || first.has(id))) await put(join(laid.folder, name), first.get(id) ?? '');
  for (const name of laid.links) await mkdir(dirname(join(laid.folder, name)), { recursive: true }).then(() => symlink(first.get(laid.blobs.get(name)!)?.toString('utf8') ?? '', join(laid.folder, name))).catch(() => undefined);
  await mkdir(laid.folder, { recursive: true });
}

/** A path in the plugin's folder as the tree lists it, through the folder's own links (their targets from `first`); undefined where it leaves the folder or names no file. */
function inTree(laid: Laid, first: Map<string, Buffer>, path: string, hops = 0): string | undefined {
  const parts = posix.normalize(path).split('/');
  for (let at = 1; at <= parts.length; at++) {
    const head = parts.slice(0, at).join('/');
    if (!laid.links.has(head)) continue;
    const target = first.get(laid.blobs.get(head)!)?.toString('utf8');
    return target && !target.startsWith('/') && hops < 8 ? inTree(laid, first, posix.join(posix.dirname(head), target, ...parts.slice(at)), hops + 1) : undefined;
  }
  return laid.blobs.has(parts.join('/')) ? parts.join('/') : undefined;
}

/** The files the reader names in the laid-out folder (skills', agents', and each server file its manifest names, whatever the suffix), by tree path and blob (inTree). */
async function chooseFiles(laid: Laid, first: Map<string, Buffer>): Promise<Map<string, string> | StepProblem> {
  const readAs = laid.want.codexOnly ? { mcpCodexOnly: true } : {};
  const named = await searchedParts(laid.folder, laid.want.entry ?? {}, laid.folder, readAs);
  const files = [...named.skills.map(part => join(part.path, 'SKILL.md')), ...named.agents.map(part => part.path), ...named.serverFiles.map(file => relative(laid.folder, file))];
  if (files.length > MOST_FILES) {
    return { step: 'choose-files', cause: 'too-many-files', reason: `It names more than ${MOST_FILES.toLocaleString('en-US')} files to read.`, logText: `more than ${MOST_FILES} files to read.` };
  }
  const chosen = new Map<string, string>();
  for (const file of files) {
    const name = inTree(laid, first, file), id = name && laid.blobs.get(name);
    if (id && !first.has(id)) chosen.set(name, id);
  }
  return chosen;
}

/** A fetched file written at its path in the tree, only through real folders: never through a link, whatever the case of its name. */
async function putInside(folder: string, name: string, bytes: Buffer) {
  const parts = name.split('/'), file = parts.pop()!;
  let at = folder;
  for (const part of parts) {
    const seen = await lstat(at = join(at, part)).catch(() => undefined);
    if (seen && !seen.isDirectory()) return;
    if (!seen) await mkdir(at);
  }
  const seen = await lstat(join(at, file)).catch(() => undefined);
  if (!seen || seen.isFile()) await writeFile(join(at, file), bytes);
}

/**
 * One repository read as text, in a bare repository made for it in `stage` and deleted after: if its server says it filters, the
 * tree at `at` with no contents; each plugin's folder listed (listFolder); its manifests and links fetched and laid out (layOut);
 * the files the reader names fetched (chooseFiles) and written in (putInside); the reader's items. Stopped by `signal`.
 */
async function fetchRepository(fetch: Fetch, stage: string, signal: AbortSignal, limits: ReadLimits): Promise<Fetched> {
  const dir = join(stage, randomUUID()), repo = join(dir, 'git');
  const git: InRepo = (args, options = {}) => runGit(['--literal-pathspecs', '-C', repo, ...args], GIT_MS, { signal, maxBytes: limits.readBytes, ...options });
  const fail = (ran: RunResult, step: GitStep, limitBytes = limits.readBytes) => new StepError(stepFailure(ran, step, limitBytes, { stripRef: fetch.at }));
  const get = ['fetch', '--quiet', '--no-tags', '--recurse-submodules=no', '--filter=blob:none'];
  /** These blobs' bytes: fetched in one request, then read in one go. */
  const blobs = async (ids: string[]) => {
    if (!ids.length) return new Map<string, Buffer>();
    const input = `${[...new Set(ids)].join('\n')}\n`, fetched = await git([...get, '--stdin', 'origin'], { input });
    if (fetched.code !== 0) throw fail(fetched, 'fetch-files');
    const read = await git(['cat-file', '--batch'], { input });
    if (read.code !== 0) throw fail(read, 'read-files');
    return blobsFrom(read.stdout);
  };
  // Track per-plugin diagnoses and the active step outside `try` so a later shared error never erases earlier per-plugin diagnoses or blames the wrong step.
  const failures = new Map<string, StepProblem>();
  let currentStep: Step = 'probe';
  try {
    const filtering = await filters(fetch.url, signal, limits.probeBytes);
    if (filtering !== true) return { failure: filtering };
    currentStep = 'setup';
    await mkdir(dir, { recursive: true });
    for (const args of [['init', '-q', '--bare', repo], ['-C', repo, 'remote', 'add', 'origin', fetch.url]]) {
      const made = await runGit(args, GIT_MS, { signal, maxBytes: limits.probeBytes });
      if (made.code !== 0) throw fail(made, 'setup', limits.probeBytes);
    }
    currentStep = 'tree';
    const tree = await git([...get, '--depth', '1', 'origin', fetch.at]);
    if (tree.code !== 0) throw fail(tree, 'tree');
    currentStep = 'commit';
    const head = await git(['rev-parse', 'FETCH_HEAD']), commit = head.stdout.toString('utf8').trim();
    if (head.code !== 0 || !commit) throw fail(head, 'commit');
    currentStep = 'list-folder';
    const laid: Laid[] = [];
    for (const want of fetch.plugins) {
      const listed = await listFolder(git, commit, want, join(dir, 'plugins', String(laid.length)), limits.readBytes, fetch.at);
      if ('step' in listed) {
        if (listed.cause === 'git-missing' || listed.cause === 'xcode-license' || listed.cause === 'xcode-tools') throw new StepError(listed);
        failures.set(want.key, listed);
      } else laid.push(listed);
    }
    // The manifests and the links first: they name the rest.
    currentStep = 'fetch-files';
    const first = await blobs(laid.flatMap(one => [...one.blobs].filter(([name]) => one.links.has(name) || MANIFESTS.includes(name)).map(([, id]) => id)));
    // A manifest that is a link: what it leads to as well, so that the files it names are chosen.
    const led = laid.flatMap(one => MANIFESTS.filter(name => one.links.has(name)).map(name => one.blobs.get(inTree(one, first, name) ?? '')).filter(id => id && !first.has(id)) as string[]);
    for (const [id, bytes] of await blobs(led)) first.set(id, bytes);
    currentStep = 'choose-files';
    const chosen = new Map<Laid, Map<string, string>>();
    for (const one of laid) {
      await layOut(one, first);
      const files = await chooseFiles(one, first);
      if ('step' in files) failures.set(one.want.key, files); else chosen.set(one, files);
    }
    currentStep = 'fetch-files';
    const second = await blobs([...chosen.values()].flatMap(files => [...files.values()]));
    currentStep = 'read-files';
    const items = new Map<string, PluginTextItem[]>();
    for (const [one, files] of chosen) {
      for (const [name, id] of files) await putInside(one.folder, name, second.get(id) ?? Buffer.alloc(0));
      const readAs = one.want.codexOnly ? { mcpCodexOnly: true } : {};
      items.set(one.want.key, itemsOf(await searchedParts(one.folder, one.want.entry ?? {}, one.folder, readAs)));
    }
    return { commit, items, failures };
  } catch (error) {
    const problem: StepProblem = error instanceof StepError
      ? error.problem
      : { step: currentStep, cause: 'unclassified', reason: error instanceof Error ? error.message : String(error), logText: error instanceof Error ? error.message : String(error) };
    if (!failures.size) return { failure: problem };
    for (const want of fetch.plugins) if (!failures.has(want.key)) failures.set(want.key, problem);
    return { commit: '', items: new Map(), failures };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** A stand-in or a manifest, written before any link is made, its folder made first. */
const put = async (path: string, bytes: Buffer | string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, bytes); };

// ---------- The kept file ----------

const isItem = (value: unknown) => { const item = record(value); return !!item && ['skill', 'agent', 'mcp'].includes(item.kind as string) && [item.name, item.description, item.start].every(field => typeof field === 'string'); };
const isPluginText = (value: unknown) => {
  const entry = record(value);
  return !!entry && [entry.source, entry.marketName, entry.plugin, entry.readAt].every(field => typeof field === 'string') && !Number.isNaN(Date.parse(entry.readAt as string))
    && Array.isArray(entry.items) && entry.items.every(isItem);
};
/** The kept file, by textKey. One damaged or of another format is thrown away (said in the log); an entry not of the kept shape is dropped. Either is read again. */
async function load(file: string, log: (line: string) => void): Promise<Map<string, PluginText>> {
  let saved: Record<string, unknown> | undefined;
  try { saved = record(JSON.parse(await readFile(file, 'utf8'))); } catch (error) { if (errorCode(error) === 'ENOENT') return new Map(); }
  const plugins = saved?.format === FORMAT && Array.isArray(saved.plugins) ? saved.plugins : undefined;
  if (!plugins) { log('plugin text: plugin-text.json was damaged or of another format; it is read again'); return new Map(); }
  const whole = plugins.filter(isPluginText) as PluginText[];
  if (whole.length < plugins.length) log(`plugin text: ${plugins.length - whole.length} damaged entries of plugin-text.json are read again`);
  return new Map(whole.map(entry => [textKey(entry.source, entry.plugin), entry]));
}

// ---------- Structured log formatting ----------

function failureTag(fetch: Fetch, problem: StepProblem, retry?: { waitMs: number; at: number }, plugin?: string): string {
  const parts = [
    'op=plugin-text',
    'status=failed',
    'severity=error',
    `cause=${encodeTag(problem.cause)}`,
    `repo=${encodeTag(fetch.url)}`,
    `ref=${encodeTag(fetch.at)}`,
    `step=${encodeTag(problem.step)}`,
  ];
  if (problem.truncated) parts.push('truncated=1', `limit_bytes=${problem.truncated.limitBytes}`, `stream=${problem.truncated.stream}`);
  if (plugin) parts.push(`plugin=${encodeTag(plugin)}`);
  else parts.push(`plugins=${fetch.plugins.map(want => encodePart(want.plugin)).sort().join(',')}`);
  if (retry) parts.push(`retry_min=${Math.round(retry.waitMs / 60_000)}`, `retry_at=${new Date(retry.at).toISOString()}`);
  return `[ck ${parts.join(' ')}]`;
}

export interface SuccessEntry { status: 'ok' | 'recovered'; url: string; at: string; read: number; of: number; plugins: string[] }

export function logSuccessBatch(entries: SuccessEntry[], log: (line: string) => void) {
  for (const status of ['ok', 'recovered'] as const) {
    const group = entries.filter(entry => entry.status === status);
    if (!group.length) continue;
    if (group.length === 1) {
      const one = group[0]!;
      const lead = status === 'recovered' ? `recovered ${one.url}` : one.url;
      log(`plugin text: ${lead} at ${one.at}: read ${one.read} of ${plural(one.of, 'plugin')}. [ck op=plugin-text status=${status} repo=${encodeTag(one.url)} ref=${encodeTag(one.at)} read=${one.read} of=${one.of} plugins=${one.plugins.map(encodePart).join(',')}]`);
      continue;
    }
    for (let i = 0; i < group.length; i += BATCH_LOG_REPOS) {
      const chunk = group.slice(i, i + BATCH_LOG_REPOS);
      const totalPlugins = chunk.reduce((sum, entry) => sum + entry.read, 0);
      const repos = chunk.map(entry => `${encodePart(entry.url)}|${encodePart(entry.at)}`).join(',');
      const verb = status === 'recovered' ? 'recovered' : 'read';
      log(`plugin text: ${verb} ${plural(chunk.length, 'repository', 'repositories')} (${plural(totalPlugins, 'plugin')}). [ck op=plugin-text status=${status} repos=${repos}]`);
    }
  }
}

// ---------- The job ----------

export interface PluginTextJob {
  /** A home was opened (at launch, or switched to) or the switch turned on: what is under way stops, the listing is asked for again, and a run begins. With `fresh`, waiting repositories are tried at once. */
  restart(fresh?: boolean): void;
  /**
   * The marketplaces were listed again (marketplaces.ts look): what is outstanding follows, even in a run under way. `fresh` (a
   * Refresh, the four-hour read): each Git catalog was fetched just before, and a repository that failed is tried again at once.
   */
  listed(listing: Listed, fresh: boolean): void;
  /** Clears backoff waits (keeping each repository’s failure count) and runs immediately while enabled; with `onlyWaiting`, does nothing unless a repository is waiting or a run is active. */
  retry(onlyWaiting?: boolean): void;
  /** Quit, or the switch turned off: git is stopped, with every process it started; what had finished is saved, the count pushed, and then the promise ends. */
  stop(): Promise<void>;
  /** The count and current failure details: of the plugins listed that can be read (`of`), those whose kept text was read at the pin now listed (`read`). */
  view(): PluginTextView;
  /**
   * The last text read for every plugin still listed (matched at each run, the switch on or off), also one whose new pin's read
   * has not landed: for finding a skill, yesterday's text is better than none. Empty until a run has loaded the file.
   */
  texts(): PluginText[];
}
export interface PluginTextHost {
  /** Where the file is kept and fetches are made: this build's plugins folder (beside plugins/catalogs). */
  dataDir: string;
  /** The switch: off, nothing is fetched. */
  on(): boolean;
  /** The marketplaces listed in the open home (marketplaces.ts listings), or undefined with none open. */
  listings(): Promise<Listed | undefined>;
  /** Local dismissal ledger for the home being opened, captured on restart. */
  issues?(): SourceIssues | undefined;
  /** What Settings shows changed. */
  changed(view: PluginTextView): void;
  log(line: string): void;
  now?: () => number;
  /** Optional output-limit overrides for deterministic boundary tests; defaults to PROBE_READ (4 MB) and MOST_READ (32 MB). */
  limits?: Partial<ReadLimits>;
}

interface WaitEntry { tries: number; until: number; url: string; at: string; markets: Set<string>; problem?: StepProblem }
interface RecordedFailure { source: string; from: string; fetchKey: string; url: string; at: string; problem: StepProblem }

export function pluginTextJob(host: PluginTextHost): PluginTextJob {
  const file = join(host.dataDir, 'plugin-text.json'), stage = join(host.dataDir, 'text-fetch'), clock = host.now ?? Date.now;
  const limits: ReadLimits = { probeBytes: host.limits?.probeBytes ?? PROBE_READ, readBytes: host.limits?.readBytes ?? MOST_READ };
  let kept = new Map<string, PluginText>(), loaded = false;
  let issues = host.issues?.();
  /** The listing as last told (`said`), or asked for when a home opened: its catalogs as read (`read`), and once they are (`done`). A newer telling replaces it. */
  let told: { said: Listed; read: Promise<Listing>; done?: Listing } | undefined;
  /** The last completed listing read for the current home (cleared on restart), so `show()` never flashes 0/0 while a newer listing re-parses. */
  let lastDone: Listing | undefined;
  let running: Promise<void> | undefined, again = false, retryGen = 0, cancel = new AbortController();
  let shown: PluginTextView = { read: 0, of: 0, elsewhere: 0, reading: false, on: host.on() };
  /** Repositories that failed, by fetch key: backoff state and optional repo-level diagnosis (kept in sync with `failed` and pruned once removed from a complete listing). */
  const waits = new Map<string, WaitEntry>();
  /** Current failed reads by `want.key`, pruned by the same `complete`/`read` rule as `kept`. */
  const failed = new Map<string, RecordedFailure>();
  /** Fetch keys queued or actively running in the current run, so `show()` omits stale scheduled retry times while retrying. */
  const trying = new Set<string>();
  /** Buffered full-success repo logs flushed in compact batches at run/batch boundaries. */
  const successBuffer: SuccessEntry[] = [];
  const flushSuccesses = () => {
    if (!successBuffer.length) return;
    logSuccessBatch(successBuffer.splice(0), host.log);
  };
  /** The time, as kept in `readAt`. */
  const stamp = () => new Date(clock()).toISOString();
  const telling = (said: Listed) => {
    const next: NonNullable<typeof told> = { said, read: readListing(host.dataDir, said) };
    next.read.then(done => { next.done = done; if (told === next) lastDone = done; }, () => undefined);
    return next;
  };
  /** The listing as told most recently, its catalogs read: one told while they were being read takes its place. */
  async function listing(): Promise<Listing | undefined> {
    for (let asked = told; asked; asked = told) { const read = await asked.read; if (asked === told) { lastDone = read; return read; } }
    return undefined;
  }
  /** A listed Git marketplace with no copy here at the last read now has one (the Plugins page fetched it first). */
  const catalogArrived = () => !!told?.done?.absent.some(source => existsSync(catalogFolder({ dataDir: host.dataDir }, source)));
  /**
   * Writes the file whole when something was kept or dropped since it was last written (`dirty`): after each batch of AT_ONCE
   * finished fetches, and at the end of each run. Writes take turns; each writes what is kept at its turn, or nothing; one that
   * fails leaves it `dirty` for the next.
   */
  let saving = Promise.resolve(), dirty = false;
  const save = () => (saving = saving.then(async () => {
    if (!dirty) return;
    dirty = false;
    try { await writeDurably(file, JSON.stringify({ format: FORMAT, plugins: [...kept.values()] })); }
    catch (error) { dirty = true; host.log(`plugin text: not saved: ${error instanceof Error ? error.message : String(error)}`); }
  }));

  /**
   * Single rule for when a remote plugin is next due to be fetched (shared by `plan()` and `show()` so UI retry times
   * match the actual scheduler): the later of its staleness time and its failure backoff wait, bounded to [1 s, 1 day].
   */
  const dueAt = (want: Wanted, nowMs: number) => {
    const have = kept.get(want.key);
    const stale = !have || have.from !== want.from ? 0 : want.remote!.sha ? Infinity : Date.parse(have.readAt) + DAY_MS;
    const wait = waits.get(fetchKey(want.remote!))?.until ?? 0;
    const at = Math.max(stale, wait);
    return at < Infinity ? Math.min(nowMs + DAY_MS, Math.max(nowMs + 1000, at)) : Infinity;
  };

  const isKeptAtFrom = (want: Wanted) => {
    const have = kept.get(want.key);
    return !!have && (!want.remote || have.from === want.from);
  };
  /** Whether a repository backoff wait applies to `want`: either `want` itself recorded a failure at this `from`, or the wait is repo-level and `want` is unread at this `from`. */
  const waitApplies = (want: Wanted, wait: WaitEntry | undefined) => !!wait
    && (failed.get(want.key)?.from === want.from || (!!wait.problem && !isKeptAtFrom(want)));
  /** Active diagnosed problem for a listed remote plugin, shared by `currentFailures` and the run summary log so counts never diverge. */
  const problemFor = (want: Wanted): { problem: StepProblem; url: string; at: string; kept: boolean } | undefined => {
    if (!want.remote) return undefined;
    const rec = failed.get(want.key);
    if (rec && rec.from === want.from) return { problem: rec.problem, url: rec.url, at: rec.at, kept: isKeptAtFrom(want) };
    const wait = waits.get(fetchKey(want.remote));
    if (wait?.problem && !isKeptAtFrom(want)) return { problem: wait.problem, url: wait.url, at: wait.at, kept: false };
    return undefined;
  };

  /** Groups current failures for `wanted` into compact UI entries sorted stably by source and plugin. */
  function currentFailures(wanted: Wanted[], on: boolean): PluginTextFailure[] {
    const nowMs = clock();
    const groups = new Map<string, { failure: PluginTextFailure; plugins: Set<string>; marketplaces: Set<string> }>();
    for (const want of wanted) {
      const found = problemFor(want);
      if (!found) continue;
      const key = fetchKey(want.remote!), { problem, url, at, kept: hasKept } = found;
      const next = on && !trying.has(key) ? dueAt(want, nowMs) : Infinity;
      const retryAt = next < Infinity ? next : undefined;
      const groupKey = [key, problem.step, problem.cause, problem.reason, problem.truncated?.what ?? '', problem.truncated?.limitBytes ?? '', hasKept ? 'kept' : 'unread'].join('\u0000');
      let entry = groups.get(groupKey);
      if (!entry) {
        entry = {
          plugins: new Set(),
          marketplaces: new Set(),
          failure: {
            ...issues?.issue(key, groupKey),
            operation: OPERATIONS[problem.step],
            sourceLabel: repoLabel(url),
            source: url,
            at,
            plugins: [],
            marketplaces: [],
            reason: problem.reason,
            ...(problem.truncated ? { truncated: { what: problem.truncated.what, limitBytes: problem.truncated.limitBytes } } : {}),
            ...(hasKept ? { kept: true as const } : {}),
            ...(retryAt !== undefined ? { retryAt } : {}),
          },
        };
        groups.set(groupKey, entry);
      } else if (retryAt !== undefined && (entry.failure.retryAt === undefined || retryAt < entry.failure.retryAt)) {
        entry.failure.retryAt = retryAt;
      }
      entry.plugins.add(want.plugin);
      entry.marketplaces.add(want.marketName);
    }
    return [...groups.values()]
      .map(({ failure, plugins, marketplaces }) => ({ ...failure, plugins: [...plugins].sort(), marketplaces: [...marketplaces].sort() }))
      .sort((a, b) => a.sourceLabel.localeCompare(b.sourceLabel) || (a.plugins[0] ?? '').localeCompare(b.plugins[0] ?? '') || a.operation.localeCompare(b.operation));
  }

  /** Pushes the count and failures (view) to Settings and to Find (main.ts textChanged). */
  const show = (busy: boolean, finished?: string) => {
    const on = host.on();
    const listing = told?.done ?? lastDone;
    const wanted = [...(listing?.wanted.values() ?? [])];
    const read = wanted.filter(isKeptAtFrom);
    const failures = currentFailures(wanted, on);
    if (issues) {
      const whole = !busy && listing?.complete && listing.read.size === listing.markets.size;
      issues.plugins(failures.map(failure => failure.issueId!), finished, whole ? () => wanted.flatMap(want => want.remote ? [fetchKey(want.remote)] : []) : undefined);
    }
    const readingOther = busy && failures.length && wanted.some(want => want.remote && trying.has(fetchKey(want.remote)) && !problemFor(want));
    shown = { read: read.length, of: wanted.length, elsewhere: wanted.filter(want => want.remote).length, reading: busy, on,
      ...(failures.length ? { failures } : {}), ...(readingOther ? { readingOther: true } : {}) };
    host.changed(shown);
  };

  /**
   * Drops what is gone (matching `kept`, `failed` and `waits` by the same `complete`/`read` rule so a transient incomplete
   * listing never drops diagnoses while a home switch or plugin removal clears all three cleanly), puts in each plugin kept
   * in its marketplace, and returns the fetches outstanding.
   */
  function settle(now: Listing): Fetch[] {
    for (const [key, entry] of kept) {
      // A marketplace not in a listing read whole loses its plugins; one whose catalog was read loses those it no longer has. A failed read proves nothing.
      const market = sourceKey(entry.source);
      if ((now.complete && !now.markets.has(market)) || (now.read.has(market) && !now.wanted.has(key))) { kept.delete(key); dirty = true; }
    }
    for (const [key, rec] of failed) {
      const market = sourceKey(rec.source), want = now.wanted.get(key);
      if ((now.complete && !now.markets.has(market)) || (now.read.has(market) && (!want || !want.remote || want.from !== rec.from))) failed.delete(key);
    }
    const activeWaitMarkets = new Map<string, Set<string>>();
    for (const want of now.wanted.values()) {
      if (!want.remote) continue;
      const key = fetchKey(want.remote);
      if (!waitApplies(want, waits.get(key))) continue;
      let markets = activeWaitMarkets.get(key);
      if (!markets) activeWaitMarkets.set(key, markets = new Set());
      markets.add(sourceKey(want.source));
    }
    for (const [key, wait] of waits) {
      const active = activeWaitMarkets.get(key);
      for (const market of wait.markets) {
        if ((now.complete && !now.markets.has(market)) || (now.read.has(market) && !active?.has(market))) wait.markets.delete(market);
      }
      if (active) for (const market of active) wait.markets.add(market);
      if (!wait.markets.size) waits.delete(key);
    }
    const fetches = new Map<string, Fetch>();
    for (const want of now.wanted.values()) {
      const have = kept.get(want.key);
      if (want.items) {
        failed.delete(want.key);
        if (have?.from !== undefined || JSON.stringify(have?.items) !== JSON.stringify(want.items)) { kept.set(want.key, { source: want.source, marketName: want.marketName, plugin: want.plugin, readAt: stamp(), items: want.items }); dirty = true; }
        continue;
      }
      const key = fetchKey(want.remote!), wait = waits.get(key);
      const upToDate = isKeptAtFrom(want) && (!!want.remote!.sha || clock() - Date.parse(have!.readAt) < DAY_MS);
      const waiting = (wait?.until ?? 0) > clock() && waitApplies(want, wait);
      if (upToDate || waiting) continue;
      const fetch = fetches.get(key) ?? { key, url: want.remote!.url, at: want.remote!.sha ?? want.remote!.ref ?? 'HEAD', plugins: [] };
      fetch.plugins.push(want);
      fetches.set(key, fetch);
    }
    return [...fetches.values()];
  }

  /** A fetch's result, kept for each plugin still listed with the same `from` as when it was fetched; a failure waits, doubling (or retries immediately when superseded by a newer retry/refresh generation). */
  async function keep(fetch: Fetch, got: Fetched, signal: AbortSignal, startedGen: number) {
    if (signal.aborted) return;
    const now = await listing();
    if (signal.aborted || !now) return;
    const stillWanted = fetch.plugins.filter(want => now.wanted.get(want.key)?.from === want.from);
    if (!stillWanted.length) return;
    // Only treat this fetch as recovering if the repo itself had failed or one of these specific plugins had failed at this `from`.
    const hadFailed = !!waits.get(fetch.key)?.problem || stillWanted.some(want => failed.get(want.key)?.from === want.from);
    // Check retryGen AFTER awaiting listing() so a retry()/refresh arriving during listing() is never blocked by a stale wait.
    const supersededRetry = () => startedGen < retryGen;
    const waitMarkets = (plugins: Wanted[]) => new Set([...(waits.get(fetch.key)?.markets ?? []), ...plugins.map(want => sourceKey(want.source))]);
    if ('failure' in got) {
      let retry: { waitMs: number; at: number } | undefined;
      if (!supersededRetry()) {
        const tries = (waits.get(fetch.key)?.tries ?? 0) + 1, wait = Math.min(DAY_MS, RETRY_MS * 2 ** (tries - 1)), until = clock() + wait;
        waits.set(fetch.key, { tries, until, url: fetch.url, at: fetch.at, markets: waitMarkets(stillWanted), problem: got.failure });
        retry = { waitMs: wait, at: until };
      }
      const tail = retry ? ` Tried again in ${Math.round(retry.waitMs / 60_000)} minutes.` : ' Retrying now.';
      host.log(`plugin text: ${fetch.url} at ${fetch.at}: ${got.failure.logText}${tail} ${failureTag({ ...fetch, plugins: stillWanted }, got.failure, retry)}`);
      for (const want of stillWanted) {
        failed.set(want.key, { source: want.source, from: want.from!, fetchKey: fetch.key, url: fetch.url, at: fetch.at, problem: got.failure });
      }
      show(true, fetch.key);
      return;
    }

    const succeededPlugins: string[] = [];
    const failedPlugins: { want: Wanted; problem: StepProblem }[] = [];
    for (const want of stillWanted) {
      const items = got.items.get(want.key);
      if (items) {
        kept.set(want.key, { source: want.source, marketName: want.marketName, plugin: want.plugin, from: want.from, commit: got.commit, readAt: stamp(), items });
        failed.delete(want.key);
        dirty = true;
        succeededPlugins.push(want.plugin);
      } else {
        const problem = got.failures.get(want.key);
        if (problem) {
          failed.set(want.key, { source: want.source, from: want.from!, fetchKey: fetch.key, url: fetch.url, at: fetch.at, problem });
          failedPlugins.push({ want, problem });
        }
      }
    }
    const status: 'ok' | 'recovered' = hadFailed ? 'recovered' : 'ok';
    const totalHere = succeededPlugins.length + failedPlugins.length;
    if (failedPlugins.length) {
      let retry: { waitMs: number; at: number } | undefined;
      if (!supersededRetry()) {
        const tries = (waits.get(fetch.key)?.tries ?? 0) + 1, wait = Math.min(DAY_MS, RETRY_MS * 2 ** (tries - 1)), until = clock() + wait;
        waits.set(fetch.key, { tries, until, url: fetch.url, at: fetch.at, markets: waitMarkets(failedPlugins.map(item => item.want)) });
        retry = { waitMs: wait, at: until };
      }
      if (succeededPlugins.length) {
        const lead = status === 'recovered' ? `recovered ${fetch.url}` : fetch.url;
        host.log(`plugin text: ${lead} at ${fetch.at}: read ${succeededPlugins.length} of ${plural(totalHere, 'plugin')}. [ck op=plugin-text status=${status} partial=1 repo=${encodeTag(fetch.url)} ref=${encodeTag(fetch.at)} read=${succeededPlugins.length} of=${totalHere} plugins=${succeededPlugins.map(encodePart).sort().join(',')}]`);
      }
      const tail = retry ? ` Tried again in ${Math.round(retry.waitMs / 60_000)} minutes.` : ' Retrying now.';
      for (const { want, problem } of failedPlugins) {
        host.log(`plugin text: ${fetch.url} at ${fetch.at}: ${want.plugin}: ${problem.logText}${tail} ${failureTag(fetch, problem, retry, want.plugin)}`);
      }
    } else {
      // Preserve an existing per-plugin wait for any sibling plugin in this repository that is still failing.
      const remaining = [...failed.values()].filter(rec => rec.fetchKey === fetch.key);
      if (!remaining.length) {
        waits.delete(fetch.key);
      } else {
        const existing = waits.get(fetch.key);
        if (existing) {
          existing.problem = undefined;
          existing.markets = new Set(remaining.map(rec => sourceKey(rec.source)));
        }
      }
      if (succeededPlugins.length) {
        successBuffer.push({ status, url: fetch.url, at: fetch.at, read: succeededPlugins.length, of: totalHere, plugins: succeededPlugins.sort() });
        if (successBuffer.length >= BATCH_LOG_REPOS) flushSuccesses();
      }
    }
    show(true, fetch.key);
  }

  /** The outstanding fetches, AT_ONCE at a time, each begun only while one of its plugins is still wanted at the same `from`; saved after each AT_ONCE. */
  async function fetchEach(fetches: Fetch[], signal: AbortSignal) {
    let finished = 0;
    await eachLimited(fetches, AT_ONCE, async fetch => {
      const now = await listing();
      if (signal.aborted || !fetch.plugins.some(want => now?.wanted.get(want.key)?.from === want.from)) return;
      trying.add(fetch.key);
      const startedGen = retryGen;
      try {
        const got = await fetchRepository(fetch, stage, signal, limits);
        trying.delete(fetch.key);
        await keep(fetch, got, signal, startedGen);
      } finally {
        trying.delete(fetch.key);
      }
      if (++finished % AT_ONCE === 0) await save();
    });
  }

  async function run(signal: AbortSignal) {
    if (!loaded) { kept = await load(file, host.log); loaded = true; }
    if (signal.aborted) return;
    let summaryNeeded = false;
    try {
      do {
        again = false;
        if (!told) { const asked = await host.listings(); if (signal.aborted || !asked) return; told ??= telling(asked); }
        const now = await listing();
        if (!now || signal.aborted) return;
        const readBefore = shown.read, ofBefore = shown.of;
        const fetches = settle(now);
        if (host.on()) for (const fetch of fetches) trying.add(fetch.key);
        show(true);
        if (fetches.length || shown.read !== readBefore || shown.of !== ofBefore || shown.failures?.length) summaryNeeded = true;
        if (host.on()) await fetchEach(fetches, signal);
        trying.clear();
        flushSuccesses();
        await save();
      } while (again && !signal.aborted);
      if (!signal.aborted && summaryNeeded && host.on()) {
        const activeListing = told?.done ?? lastDone;
        const wanted = [...(activeListing?.wanted.values() ?? [])];
        if (wanted.length) {
          const read = wanted.filter(isKeptAtFrom).length;
          const unread = wanted.length - read;
          const refreshFailed = wanted.filter(want => isKeptAtFrom(want) && !!problemFor(want)).length;
          const parts = [unread ? `${unread} couldn’t be read` : '', refreshFailed ? `${refreshFailed} couldn’t be refreshed` : ''].filter(Boolean);
          const tail = parts.length ? ` (${parts.join(', ')})` : '';
          host.log(`plugin text: read ${read} of ${plural(wanted.length, 'plugin')}${tail}. [ck op=plugin-text status=summary read=${read} of=${wanted.length} failed=${unread + refreshFailed}]`);
        }
      }
    } finally {
      trying.clear();
      flushSuccesses();
      await rm(stage, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  /**
   * The next run by itself, the switch on: when the first listed plugin kept elsewhere is due, using `dueAt` so the
   * scheduled wake-up matches `PluginTextFailure.retryAt`.
   */
  let later: ReturnType<typeof setTimeout> | undefined;
  function plan() {
    clearTimeout(later);
    const nowMs = clock();
    const due = [...((told?.done ?? lastDone)?.wanted.values() ?? [])].filter(want => want.remote).map(want => dueAt(want, nowMs));
    const next = Math.min(...due);
    if (host.on() && next < Infinity) later = setTimeout(start, Math.min(DAY_MS, Math.max(1000, next - nowMs))).unref();
  }
  function wakeWaits() {
    retryGen += 1;
    for (const wait of waits.values()) wait.until = 0;
    clearTimeout(later);
  }
  function start() {
    clearTimeout(later);
    if (running) { again = true; return; }
    const signal = (cancel = new AbortController()).signal;
    running = run(signal).catch(error => host.log(`plugin text: stopped: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => { running = undefined; show(false); if (again) start(); else if (!signal.aborted) plan(); });
  }

  return {
    restart(fresh = false) {
      if (fresh) wakeWaits(); else clearTimeout(later);
      told = undefined;
      lastDone = undefined;
      const next = host.issues?.();
      if (next !== issues) { issues = next; show(true); }
      if (running) { again = true; cancel.abort(); } else start();
    },
    listed(next, fresh) {
      // Refresh: every existing wait is due now; how often each repository failed is kept, so the next wait still doubles.
      if (fresh) wakeWaits();
      const was = told?.said, same = was?.complete === next.complete && was.sources.length === next.sources.length && next.sources.every(source => was.sources.some(other => sameSource(source, other)));
      // The same listing, already read, with no catalog arrived since: nothing new. Told while it is still being read, it is read again.
      if (!fresh && same && told?.done && !catalogArrived()) return;
      told = telling(next);
      start();
    },
    retry(onlyWaiting = false) {
      if (!host.on() || (onlyWaiting && !waits.size && !running)) return;
      wakeWaits();
      start();
    },
    stop() { again = false; cancel.abort(); clearTimeout(later); return (running ?? Promise.resolve()).then(() => save()).then(() => show(false)); },
    view: () => ({ ...shown, on: host.on(), ...(shown.failures ? { failures: shown.failures.map(({ dismissed, ...item }) => ({
      ...item, ...(item.issueId && issues?.status(item.issueId)), plugins: [...item.plugins], marketplaces: [...item.marketplaces],
      ...(item.truncated ? { truncated: { ...item.truncated } } : {}),
    })) } : {}) }),
    texts: () => [...kept.values()],
  };
}
