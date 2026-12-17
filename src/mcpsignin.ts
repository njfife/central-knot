// MCP sign-in (MAP.md, "MCP sign-in"): what each tool's own command says of its MCP servers, read and put in words. Here: the
// command each tool reports with (listCommand; Copilot CLI has none), one reader per tool turning what it printed into what it
// said of each server it was asked about (readAnswer), the page's rows and cells from the view the Library already has
// (signinRows), the tools a row has a cell in (cellTools), the page's columns (signinColumns), those that need him first (grouped),
// which rows have a sign-in in hand (rowNeedsSignin) and which run on this computer alone (isLocalRow), how many cells need a sign-in
// now (signinsNeeded, from each cell's need: cellNow; the sidebar's, for a whole home: neededInHome; the columns still to check: columnsToCheck;
// what keeps none needed from being none left: needsUnknown), which cells a check holds for as
// views come (askedNow, followView, answerFor), compact per-home persisted check outcomes (SavedSignin, readSavedSignin,
// readSavedSigninMap, mergeSavedSignin, syncSaved, createSigninKeeper, columnUnconfirmed), a cell's words (cellSays) and their exact timestamp (reportedAt), a column's or
// summary's timestamp (columnCheckedAt, summaryCheckedAt), the line saying what a check does on this computer (checkLine, for the tools whose check can run
// here: cannotRun), a session-only tool's card and hover (IN_SESSION), the marks' cards (connectedCard, LOCAL_CARD), each tool's
// own sign-in command, run and copied (signInArgs, signInCommand; as one line for a shell: shellLine),
// the tools whose sign-in Central Knot offers to start on a click (offersSignin), the port OpenCode's listens on (hasOwnPort, callbackPort),
// how a sign-in ended by what its tool said (signinEnd), and a cell as the page shows it, a sign-in started there included
// (cellNow; what the page keeps of a sign-in: SigninRun). Pure, for the page and main alike. Elsewhere: the runs, in main
// (mcpsigninrun.ts checkSignin, startSignin); the page, its clicks, the order it holds its rows in and which it shows (mcpsigninpage.ts);
// the sidebar's count (renderer.ts renderSidebar); its state (app.ts state.mcpSignin); the shapes (types.ts SigninAnswer, SigninSaid, SigninEnd).
// Only what a tool's command prints is read, and what can't be read is said so, never made a status: Central Knot reads, keeps and
// shows no token, credential file, cache or keychain entry; a sign-in it starts is the tool's own. The words each tool prints were measured on
// 2026-11-21 against stand-in servers in throwaway homes (tests/mcpsignin/: Claude Code 2.1.330, Codex 0.169.1 and 0.171.0, Pi
// 1.6.0, OpenCode 1.19.6).
import { claudeServerName } from './pluginstatus.ts';
import { offIn, pageRows, pluginTools } from './pluginrows.ts';
import { itemOffNow } from './pluginswitch.ts';
import { compareVersions, record } from './values.ts';
import { plural, timeOrDay } from './model.ts';
import { andList, harnessIds, toolNames } from './words.ts';
import type { HarnessId, HomeMode, HomeView, InstalledPlugin, LibraryFacts, SavedSigninOutcome, SavedSigninRecord, SigninAnswer, SigninEnd, SigninSaid } from './types.ts';

/** The command each tool reports its MCP servers' state with; Copilot CLI uses headless JSON-RPC (copilotmcp.ts), not a list argv. */
export const listCommand: Partial<Record<HarnessId, string[]>> = {
  'claude-cli': ['mcp', 'list'], 'codex-cli': ['mcp', 'list', '--json'], 'pi-cli': ['mcp', 'list', '--json'], 'opencode-cli': ['mcp', 'list'],
};
/** Minimum Copilot CLI semantic version whose headless MCP check was measured (1.0.105, protocol 3; pure, re-exported by copilotmcp.ts). */
export const COPILOT_MIN_VERSION = '1.0.105';
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const COPILOT_BUILTIN = 'github-mcp-server';
/** True when `version` is a recognizable semantic version at or above COPILOT_MIN_VERSION. */
export const isSupportedCopilotVersion = (version?: string): boolean =>
  !!version && SEMVER.test(version) && compareVersions(version, COPILOT_MIN_VERSION) >= 0;
/** Where Copilot CLI's headless Check and Sign in run: macOS and Linux (measured 2026-12-02), never Windows. Said here alone. */
const copilotRunsOn = (platform: string) => platform === 'darwin' || platform === 'linux';
/**
 * One capability decision for whether `tool` can run Check: ordinary list-command tools always can; Copilot CLI can only on this
 * computer's home where copilotRunsOn, with a supported CLI version and no remembered column fallback for this check session.
 */
export function canCheckSignin(
  tool: HarnessId,
  context: { mode: HomeMode; platform: string; version?: string; checks?: SigninChecks },
): boolean {
  if (listCommand[tool]) return true;
  return tool === 'copilot-cli' && context.mode === 'actual' && copilotRunsOn(context.platform) && !columnFellBack(context.checks, tool) && isSupportedCopilotVersion(context.version);
}
/** Whether `tool`'s column fell back from a live Check or Sign in (applyCopilotFallback): it can't check again until Refresh. */
export const columnFellBack = (checks: SigninChecks | undefined, tool: HarnessId) => { const answer = checks?.columns[tool]?.answer; return !!answer && 'fallback' in answer; };
/** Observed CLI version of `tool` from discovery snapshots (`undefined` unless probed ok). */
export const snapshotVersion = (home: Pick<HomeView, 'snapshots'>, tool: HarnessId): string | undefined => {
  const probe = home.snapshots?.find(snapshot => snapshot.harness === tool)?.probe;
  return probe?.state === 'ok' ? probe.version : undefined;
};
/** How long one check may take before it is stopped: Pi and OpenCode wait 60 s for a server that never answers. */
export const CHECK_LIMIT_MS = 70_000;

// ---------- Each tool's answer ----------

type Servers = Record<string, SigninSaid>;
const lines = (text: string) => text.replace(/\r/g, '').split('\n');
const json = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
/** A terminal's escapes: colours and the like (CSI), links and titles (OSC, ended by BEL or ESC \), and character sets. */
const ESCAPES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-Za-z]/g;
/** A terminal link (OSC 8), the spaces before it: where it goes, then its words up to the link's end, over more than one line where they wrap. */
const LINK = /([ \t]*)\x1b\]8;[^\x07\x1b]*(?:\x07|\x1b\\)([\s\S]*?)\x1b\]8;;(?:\x07|\x1b\\)/g;
/**
 * Text as a terminal shows it, its escapes left out; a link whose words are an address left out whole, wrapped or not, with the
 * spaces before it; a link's other words kept.
 */
const unescaped = (text: string) => text
  .replace(LINK, (_, spaces: string, words: string) => (/^\s*[a-z][a-z0-9+.-]*:\/\//i.test(words.replace(ESCAPES, '')) ? '' : spaces + words)).replace(ESCAPES, '');
/** A server's state kept as its own member whatever its name (`__proto__` too). */
const put = (servers: Servers, name: string, said: SigninSaid) => Object.defineProperty(servers, name, { value: said, enumerable: true, writable: true, configurable: true });
/** The server, of `names`, whose name a line gives before `after`: the longest first, so `foo: bar`'s line is never `foo`'s. */
const whose = (line: string, names: string[], after: string) => [...names].sort((first, second) => second.length - first.length).find(name => line.startsWith(`${name}${after}`));

// After a line saying it is checking: `<name>: <what it runs> - ✔ Connected`, `… - ! Needs authentication`, `… - ✘ Failed to
// connect — <why>`; with no servers, "No MCP servers configured". A line in another state is its server's unread line; an answer
// naming none of the servers asked about, and not saying none are configured, is no listing. A server its own switch turns off
// isn't listed.
const CLAUDE_STATE = / - (✔ Connected|! Needs authentication|✘ (?:Failed to connect(?: — )?)?(.*))$/;
function fromClaude(stdout: string, names: string[]): Servers | undefined {
  const servers: Servers = {};
  for (const line of lines(stdout)) {
    const name = whose(line, names, ': '), state = CLAUDE_STATE.exec(line);
    if (name !== undefined) put(servers, name, !state ? { is: 'unread', line } : state[1].startsWith('✔') ? { is: 'connected' } : state[1].startsWith('!') ? { is: 'needs-sign-in' } : { is: 'unreachable', why: state[2] || 'Failed to connect' });
  }
  return Object.keys(servers).length || stdout.includes('No MCP servers configured') ? servers : undefined;
}

// A list of `{ name, auth_status, … }`.
const CODEX = new Map<unknown, Exclude<SigninSaid['is'], 'unreachable' | 'unread'>>([['unsupported', 'no-sign-in'], ['o_auth', 'signed-in'], ['bearer_token', 'signed-in'], ['not_logged_in', 'needs-sign-in'], ['unknown', 'not-known']]);
function fromCodex(stdout: string): Servers | undefined {
  const list = json(stdout), servers: Servers = {};
  if (!Array.isArray(list)) return undefined;
  for (const entry of list.map(record)) {
    const is = CODEX.get(entry?.auth_status);
    if (typeof entry?.name !== 'string' || !is) return undefined;
    put(servers, entry.name, { is });
  }
  return servers;
}

// `{ servers: [{ name, enabled, state, error }] }`, exit code 1 when any failed. One its own switch turns off (`"enabled": false`) is
// left out whatever its state says: the page says Off for it from the Library's own mark.
function fromPi(stdout: string): Servers | undefined {
  const list = record(json(stdout))?.servers, servers: Servers = {};
  if (!Array.isArray(list)) return undefined;
  for (const entry of list.map(record)) {
    if (typeof entry?.name !== 'string') return undefined;
    if (entry.enabled === false) continue;
    if (entry.state === 'connected') put(servers, entry.name, { is: 'connected' });
    else if (entry.state === 'needs-auth') put(servers, entry.name, { is: 'needs-sign-in' });
    else if (entry.state === 'failed') put(servers, entry.name, { is: 'unreachable', why: typeof entry.error === 'string' && entry.error ? entry.error : 'failed' });
    else return undefined;
  }
  return servers;
}

// Under the heading "MCP Servers", in colour: `●  ✓ <name> connected`, `●  ⚠ <name> needs authentication`, `●  ✗ <name> failed` with
// its reason on the line under it, then what it runs; a whole list ends "└  <n> server(s)", or says "No MCP servers configured".
// A server's line in another state is its unread line.
const OPENCODE = new Map<string, (why: string) => SigninSaid>([['connected', () => ({ is: 'connected' })], ['needs authentication', () => ({ is: 'needs-sign-in' })], ['failed', why => ({ is: 'unreachable', why: why || 'failed' })]]);
function fromOpenCode(stdout: string, names: string[]): Servers | undefined {
  const text = lines(unescaped(stdout)).map(line => line.trim()), servers: Servers = {};
  if (!text.some(line => /^└\s+\d+ server\(s\)$/.test(line) || line.endsWith('No MCP servers configured'))) return undefined;
  text.forEach((line, at) => {
    const listed = /^●\s+\S+\s+(.*)$/.exec(line)?.[1] ?? '', name = whose(listed, names, ' ');
    const under = text[at + 1]?.startsWith('│') ? text[at + 1].slice(1).trim() : '';
    if (name !== undefined) put(servers, name, OPENCODE.get(listed.slice(name.length).trim())?.(under) ?? { is: 'unread', line });
  });
  return servers;
}

const readers: Partial<Record<HarnessId, (stdout: string, names: string[]) => Servers | undefined>> = { 'claude-cli': fromClaude, 'codex-cli': fromCodex, 'pi-cli': fromPi, 'opencode-cli': fromOpenCode };
/** A line a tool printed, cut at a word past 200 characters. */
function cut(line: string): string {
  if (line.length <= 200) return line;
  const at = line.lastIndexOf(' ', 200);
  return `${line.slice(0, at > 100 ? at : 200)}…`;
}
/** The first line a tool printed that says something (its colours, frame and heading left out), cut. */
function firstLine(text: string): string | undefined {
  const line = lines(unescaped(text)).map(each => each.replace(/^[┌│└●\s]+/, '').trim()).find(each => each && !/^(Checking MCP server health|MCP Servers$)/.test(each));
  return line && cut(line);
}
/** Every control character but a line's end. */
const CONTROL = /[\x00-\x09\x0b-\x1f\x7f-\x9f]/g;
/** The last line a tool printed (`output`: both streams) that says something, as text: its colours and every other control character left out, cut. */
export const lastSaid = (output: string) => cut(lines(unescaped(output).replace(CONTROL, '')).map(each => each.trim()).filter(Boolean).at(-1) ?? '');

/**
 * What a tool's command said of the servers asked about (`names`, as it names them), read from what it printed on its standard
 * output; one in a shape not known keeps the first line it printed (`output`: both streams).
 */
export function readAnswer(tool: HarnessId, stdout: string, output: string, names: string[] = []): SigninAnswer {
  const servers = readers[tool]?.(stdout, names);
  return servers ? { servers } : { unreadable: firstLine(stdout) ?? firstLine(output) ?? '' };
}

// ---------- The page's rows ----------

/** One tool's cell: the tool's own name for the server there (none: its list doesn't name it), what the copy is (the hashes of its shared content and of that tool's own part, or its plugin's version and entry digest), whether that tool has it switched off, that copy's own transport/remote metadata, `launchProblem` when the entry cannot launch as configured, `pluginDisagrees` when Copilot CLI's plugin enablement flags disagree, and `unhashed` when a plugin entry lacks a content digest (skipping durable persistence while keeping live checks). */
export interface SigninCell { name?: string; copy?: string; off: boolean; transport?: LibraryFacts['transport']; remoteUrl?: boolean; launchProblem?: string; unhashed?: true; ambiguous?: true; pluginDisagrees?: true }
/**
 * One server: a Library row of the person's own (its key) or of a plugin (the plugin's row key, and the plugin), how it runs where
 * that is known (stdio: on this computer; LibraryFacts and PluginItem transport), with a cell for each managed tool that has it.
 */
export interface SigninRow { id: string; name: string; plugin?: string; incomplete?: HarnessId[]; transport?: LibraryFacts['transport']; cells: Partial<Record<HarnessId, SigninCell>> }

/** Transport of `row`'s copy in `tool`, preferring that tool's own copy metadata over the row's shared transport. */
const cellTransport = (row: SigninRow, cell: SigninCell) => cell.transport ?? row.transport;
/**
 * Whether `row` runs on this computer in every tool (stdio, by each copy's own transport where it says, else the row's): one whose
 * transport isn't known, or that one tool runs remotely, isn't. By transport alone, so a check never moves a row in or out of
 * the page's Local servers (mcpsigninpage.ts rowGroups).
 */
export const isLocalRow = (row: SigninRow) => row.transport === 'stdio' && Object.values(row.cells).every(cell => !cell || cellTransport(row, cell) === 'stdio');

/**
 * Whether `row`'s cell in `tool` is eligible for `tool`'s Check (assuming the column is check-capable): ordinary list-command tools
 * check every unambiguous cell; Copilot CLI checks only named direct or plugin copies whose own metadata confirms HTTP/SSE transport
 * and a remote URL (excluding built-in `github-mcp-server`), leaving stdio, unknown and malformed copies manual.
 */
export function cellCheckable(tool: HarnessId, row: SigninRow, cell: SigninCell = row.cells[tool]!): boolean {
  if (cell.ambiguous || cell.pluginDisagrees || cell.launchProblem) return false;
  if (tool !== 'copilot-cli') return true;
  return !!cell.name && cell.name !== COPILOT_BUILTIN && (cell.transport === 'http' || cell.transport === 'sse') && cell.remoteUrl === true;
}

/** A plugin's server in a tool: Claude Code's list names it `plugin:<plugin>:<server>`; Copilot CLI uses the bare server name; Codex doesn't name a plugin's server. `copy` includes the entry digest when available; without one, `unhashed` keeps live checks working while skipping durable persistence. */
const pluginCell = (tool: HarnessId, plugin: string, server: string, off: boolean, version: string | undefined, hash: string | undefined): SigninCell => {
  const copy = hash ? `${version ?? ''} ${hash}` : version;
  const unhashed = hash ? {} : { unhashed: true as const };
  const name = tool === 'claude-cli' ? claudeServerName(plugin, server) : tool === 'copilot-cli' ? server : undefined;
  return name !== undefined ? { name, copy, off, ...unhashed } : { copy, off, ...unhashed };
};

/** A row of the person's own in one tool: its own copy there by the copy's name, or the plugin it has it through there. */
function ownCell(fact: LibraryFacts, tool: HarnessId, pluginItems?: InstalledPlugin[]): SigninCell | undefined {
  const copy = fact.copies[tool], given = fact.plugin?.[tool];
  if (copy) return {
    name: copy.folder, copy: `${copy.hash} ${copy.ownHash ?? ''}`, off: !!fact.switchedOff?.includes(tool),
    ...(copy.transport ? { transport: copy.transport } : {}),
    ...(copy.remoteUrl !== undefined ? { remoteUrl: copy.remoteUrl } : {}),
    ...(copy.launchProblem ? { launchProblem: copy.launchProblem } : {}),
  };
  if (!given) return undefined;
  const serverName = given.name ?? fact.name;
  const install = pluginItems?.find(entry => entry.tool === tool && entry.plugin === given.plugin && entry.marketName === given.marketplace);
  const pluginCopy = install?.items.find(item => item.kind === 'mcp' && item.name === serverName);
  const pluginDisagrees = tool === 'copilot-cli' && !!install?.mcpFlagDisagrees;
  const off = pluginDisagrees ? false : !!given.off || (tool === 'copilot-cli' && !!install?.mcpOff);
  const cell = pluginCell(tool, given.plugin, serverName, off, given.version, given.hash);
  if (pluginDisagrees) cell.pluginDisagrees = true;
  if (pluginCopy?.transport) cell.transport = pluginCopy.transport;
  if (pluginCopy?.remoteUrl !== undefined) cell.remoteUrl = pluginCopy.remoteUrl;
  if (pluginCopy?.launchProblem) cell.launchProblem = pluginCopy.launchProblem;
  return cell;
}

/** Configured servers, plus Library rows without a copy when requested by Connections. The grid and checks use only configured rows. */
export function signinRows(home: Pick<HomeView, 'pluginItems' | 'skills' | 'mcp' | 'agents'>, includeLibrary = false): SigninRow[] {
  const tools = home.mcp.tools, cells = (made: (tool: HarnessId) => SigninCell | undefined) => Object.fromEntries(tools.flatMap(tool => { const cell = made(tool); return cell ? [[tool, cell]] : []; }));
  const { rows: installed } = pageRows(home, 'mcp');
  const own = home.mcp.items.map(fact => ({ id: fact.key, name: fact.name, transport: fact.transport,
    ...(fact.incomplete?.length ? { incomplete: [...fact.incomplete] } : {}), cells: cells(tool => ownCell(fact, tool, home.pluginItems)) }));
  const plugins = installed.map(row => ({ id: row.key, name: row.name, plugin: row.plugin,
    transport: Object.values(row.copies).find(copy => copy?.transport)?.transport,
    cells: cells(tool => {
      if (!pluginTools(row).includes(tool)) return undefined;
      const copy = row.copies[tool]!, install = row.installs[tool];
      const pluginDisagrees = tool === 'copilot-cli' && !!install?.mcpFlagDisagrees;
      const off = pluginDisagrees ? false : !!offIn(row, tool) || (tool === 'copilot-cli' && !!install?.mcpOff);
      return {
        ...pluginCell(tool, row.plugin, copy.name, off, install?.version, copy.hash),
        ...(pluginDisagrees ? { pluginDisagrees: true as const } : {}),
        ...(copy.launchProblem ? { launchProblem: copy.launchProblem } : {}),
        ...(copy.transport ? { transport: copy.transport } : {}),
        ...(copy.remoteUrl !== undefined ? { remoteUrl: copy.remoteUrl } : {}),
      };
    }) }));
  // Copilot CLI keys direct and plugin MCP servers by exact bare name: count every direct entry (from servers.ts copilotNames,
  // including invalid and case-duplicate entries) and installed plugin copy (including hidden folded copies and flag-disagreeing plugins).
  const copilotSources = new Map<string, number>(), copilotDisagreed = new Set<string>();
  const bumpCopilot = (name: string) => copilotSources.set(name, (copilotSources.get(name) ?? 0) + 1);
  if (tools.includes('copilot-cli')) {
    for (const fact of home.mcp.items) {
      const copy = fact.copies['copilot-cli'];
      const directNames = fact.copilotNames ?? (copy ? [copy.folder] : []);
      for (const name of directNames) {
        if (copy?.folder === name && fact.switchedOff?.includes('copilot-cli')) continue;
        bumpCopilot(name);
      }
    }
    for (const install of home.pluginItems ?? []) {
      if (install.tool !== 'copilot-cli' || install.problem) continue;
      for (const item of install.items) {
        if (item.kind !== 'mcp' || install.serversOff?.includes(item.name)) continue;
        if (install.mcpFlagDisagrees) copilotDisagreed.add(item.name);
        else if (!install.off && !install.mcpOff) bumpCopilot(item.name);
      }
    }
  }
  // A qualified plugin name or Copilot bare name can collide across direct entries, folded copies or marketplaces.
  // A CLI reports by name alone. Neither that answer nor a login by that name belongs to one of the two.
  const rows: SigninRow[] = [...own, ...plugins];
  for (const tool of tools) {
    const byName = new Map<string, SigninCell>();
    for (const row of rows) {
      const cell = row.cells[tool];
      if (cell && !cell.off && !cell.pluginDisagrees && cell.launchProblem && !row.incomplete?.includes(tool)) (row.incomplete ??= []).push(tool);
      if (!cell?.name || cell.off || cell.pluginDisagrees) continue;
      const first = byName.get(cell.name);
      if (first) first.ambiguous = cell.ambiguous = true;
      else byName.set(cell.name, cell);
      if (tool === 'copilot-cli' && ((copilotSources.get(cell.name) ?? 0) > 1 || copilotDisagreed.has(cell.name))) {
        cell.ambiguous = true;
      }
    }
  }
  return rows.filter(row => includeLibrary || Object.keys(row.cells).length).sort((first, second) => first.name.localeCompare(second.name));
}

/** The tools in which `row` has a cell on the page: each that has the server, and one where a sign-in started there still waits (its Stop stays). */
export const cellTools = (checks: SigninChecks, row: SigninRow) => harnessIds.filter(tool => !!row.cells[tool] || signinWaits(checks, tool, row));
/**
 * Tools whose check starts local servers (`STARTS_LOCAL`) that currently hold an enabled incomplete MCP entry on disk
 * (a recorded copy with `launchProblem` or an unmanaged/hand-edited entry flagged in `fact.incomplete`). Running that
 * tool's list command would spawn the broken entry, so Check / Check all holds that tool back until the entry is off or fixed.
 */
export function launchBlockedTools(home: Pick<HomeView, 'mcp' | 'pluginItems'>, rows: SigninRow[]): Partial<Record<HarnessId, string>> {
  const out: Partial<Record<HarnessId, string>> = {};
  for (const tool of STARTS_LOCAL) {
    if (!home.mcp.tools.includes(tool)) continue;
    const names: string[] = [];
    // The command starts installed servers too, even if a related direct copy occupies their Library row.
    for (const install of home.pluginItems ?? []) {
      if (install.tool !== tool || install.off) continue;
      for (const item of install.items) {
        if (item.kind === 'mcp' && item.launchProblem && !itemOffNow(install, item) && !names.includes(item.name)) names.push(item.name);
      }
    }
    for (const row of rows) {
      const cell = row.cells[tool];
      if (cell && !cell.off && cell.launchProblem && !names.includes(row.name)) names.push(row.name);
    }
    for (const fact of home.mcp.items) {
      if (fact.incomplete?.includes(tool) && !names.includes(fact.name)) names.push(fact.name);
    }
    if (names.length) {
      out[tool] = `Turn off or fix ${names.length === 1 ? names[0] : `${names.length} incomplete entries`} in ${toolNames[tool]} before checking ${toolNames[tool]}.`;
    }
  }
  return out;
}

/**
 * The page's columns for `rows` (all of them, whatever the page shows): the managed tools with a cell in some row (cellTools), in
 * the tools' order; of those, the ones whose Check can run in this home on `platform` (`checked`: canCheckSignin), which say each
 * cell's status and count; and of those, the ones whose command line is here and not blocked by an incomplete local entry
 * (`runs`: cannotRun, launchBlocked), still to check while unanswered.
 */
export function signinColumns(home: HomeView, rows: SigninRow[], checks: SigninChecks, platform: string) {
  const hasEntryUnseenIn = (tool: HarnessId, row: SigninRow) =>
    !row.plugin && !home.mcp.unread?.includes(tool) && home.mcp.items.some(item => item.key === row.id && item.namedIn?.includes(tool) && !!item.unseen?.[tool]);
  const tools = home.mcp.tools.filter(tool => rows.some(row => cellTools(checks, row).includes(tool) || hasEntryUnseenIn(tool, row)));
  const checked = tools.filter(tool => canCheckSignin(tool, { mode: home.mode, platform, version: snapshotVersion(home, tool), checks }));
  const launchBlocked = launchBlockedTools(home, rows);
  return { tools, checked, runs: checked.filter(tool => !cannotRun(checks, home, tool) && !launchBlocked[tool]), launchBlocked };
}
/** The rows that need him first, each group in the order given: a cell with a sign-in to make (CellSays need), then one that says what went wrong (heed). */
export function grouped(rows: SigninRow[], checks: SigninChecks, checkable: readonly HarnessId[]): SigninRow[] {
  const ranked = rows.map(row => {
    const says = cellTools(checks, row).map(tool => cellNow(checks, tool, row, false, checkable.includes(tool)));
    return { row, at: says.some(each => each.need) ? 0 : says.some(each => each.heed) ? 1 : 2 };
  });
  return [0, 1, 2].flatMap(at => ranked.filter(each => each.at === at).map(each => each.row));
}
/**
 * Whether `row` has a sign-in in hand: a cell with one to make (CellSays need, as signinsNeeded counts it) or one under way
 * (signinWaits), a copy switched off since it started included, whose cell needs none. The rows the page never hides
 * (mcpsigninpage.ts rowGroups); the count is signinsNeeded's alone.
 */
export const rowNeedsSignin = (checks: SigninChecks, row: SigninRow, checkable: readonly HarnessId[]) =>
  cellTools(checks, row).some(tool => signinWaits(checks, tool, row) || cellNow(checks, tool, row, false, checkable.includes(tool)).need === true);
/**
 * The head's count (mcpsigninpage.ts): how many of the cells the page draws (cellTools) need a sign-in now (CellSays need), and in
 * words; while a column whose check can run here (`checkable`) has an eligible cell its check hasn't answered, not checked since
 * or its check failed, `stillToCheck` holds "At least N: still to check …" for its (?); a session-only tool's, an ineligible
 * Copilot copy, one that can't tell or a server it couldn't reach never makes it so. None while no cell needs one.
 */
export function signinsNeeded(rows: SigninRow[], checks: SigninChecks, checkable: HarnessId[], capable: readonly HarnessId[] = checkable)
  : { count: number; words: string; stillToCheck?: string; savedAt?: string } | undefined {
  const cells = rows.flatMap(row => cellTools(checks, row).map(tool => {
    const need = cellNow(checks, tool, row, false, capable.includes(tool)).need, cell = row.cells[tool];
    const fromSaved = need && !signinWaits(checks, tool, row) && !activeRun(checks, tool, row) && !(cell && checks.columns[tool]?.asked.includes(cellKey(row, cell)));
    return { tool, row, need, savedAt: fromSaved ? savedFor(checks, tool, row)?.checkedAt : undefined };
  }));
  const needing = cells.filter(cell => cell.need), count = needing.length;
  if (!count) return undefined;
  const toCheck = columnsToCheck(rows, checks, checkable, capable);
  const savedAt = needing.flatMap(cell => (cell.savedAt ? [cell.savedAt] : [])).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const words = `${plural(count, 'sign-in')} needed`;
  return { count, words, ...(toCheck.length ? { stillToCheck: `At least ${count}: still to check ${andList(toCheck.map(tool => toolNames[tool]))}` } : {}), ...(savedAt ? { savedAt } : {}) };
}
/**
 * The columns whose check can run here (`checkable`) with an eligible cell that check hasn't answered (not checked since, or its
 * check failed): what a count is still "at least" for (signinsNeeded), and the first of needsUnknown's reasons.
 */
export function columnsToCheck(rows: SigninRow[], checks: SigninChecks, checkable: readonly HarnessId[], capable: readonly HarnessId[] = checkable): HarnessId[] {
  const unanswered = (tool: HarnessId, row: SigninRow) => { const answer = answerFor(checks, tool, row); return !answer || 'failed' in answer || 'unreadable' in answer; };
  return checkable.filter(tool => rows.some(row => cellTools(checks, row).includes(tool) && cellNow(checks, tool, row, false, capable.includes(tool)).need === undefined
    && (!row.cells[tool] || cellCheckable(tool, row)) && unanswered(tool, row)));
}
/**
 * Why none needed isn't yet none left: the tools with a cell whose need isn't known (CellSays `need` absent), as `toCheck`
 * (columnsToCheck), `inSession` (a column that can't check here: its sign-ins show only in a session) and `unsure` (an answer that
 * can't tell, couldn't reach or didn't list a server). All empty: every tool that has a server said whether it needs a sign-in.
 * Read by the filter's head once no sign-in is needed (mcpsigninpage.ts neededDone).
 */
export function needsUnknown(rows: SigninRow[], checks: SigninChecks, checkable: readonly HarnessId[], capable: readonly HarnessId[] = checkable) {
  const toCheck = columnsToCheck(rows, checks, checkable, capable);
  const unknown = new Set(rows.flatMap(row => cellTools(checks, row).filter(tool => cellNow(checks, tool, row, false, capable.includes(tool)).need === undefined)));
  const inOrder = harnessIds.filter(tool => unknown.has(tool));
  return { toCheck, inSession: inOrder.filter(tool => !capable.includes(tool)), unsure: inOrder.filter(tool => capable.includes(tool) && !toCheck.includes(tool)) };
}
/**
 * The page's count for a whole home (signinsNeeded of all its rows, in its columns: signinColumns), for the sidebar
 * (renderer.ts), so the two never differ. None at once while no column was checked, no sign-in started and no saved answer exists.
 */
export function neededInHome(home: HomeView, checks: SigninChecks, platform: string) {
  if (!Object.keys(checks.columns).length && !Object.keys(checks.signins ?? {}).length && !checks.saved?.length) return undefined;
  const rows = signinRows(home), { checked, runs } = signinColumns(home, rows, checks, platform);
  return signinsNeeded(rows, checks, runs, checked);
}

// ---------- Which cells a check holds for ----------

/** A column's last check: when it was asked and when it ended, what its tool answered, the cells it holds for, and (for Copilot CLI) the observed CLI version checked. */
export interface ColumnCheck { at: string; answer: SigninAnswer; asked: string[]; began?: string; version?: string }
/**
 * What the page keeps of a sign-in started from a cell (signinStarted), said here alone: one a cell, by its tool and row
 * (SigninChecks signins, signinKey), so one started there takes the place of the one before; its cell's copy (cellKey), and once
 * it ended, when and how. One under way is its row's, whatever became of the copy or of that tool's cell, so its Stop stays
 * (signinWaits). One ended is shown only in a cell of that very copy, and only while no view since it started was without that
 * copy on (`gone`: another copy, Off or gone), no Check of its column was asked after it ended (ColumnCheck began), and its
 * Copilot version did not change while running (`stale !== 'version'`): cellNow. For Copilot CLI, `version` records the snapshot
 * version when started and `stale` marks an in-flight run fenced by explicit Refresh (`'refresh'`, discarding only a late
 * fallback while preserving a same-version completion) or by a version change (`'version'`, discarding every completion once
 * done) while keeping its live Stop until it ends. An ended one that is gone is forgotten at a view (followView); a new home's
 * checks start with none.
 */
export interface SigninRun { tool: HarnessId; row: string; copy: string; at?: string; end?: SigninEnd; gone?: true; version?: string; stale?: 'refresh' | 'version' }
/** A cell's place among the sign-ins kept: its tool and its row (SigninRun). */
export const signinKey = (tool: HarnessId, row: string) => `${tool} ${row}`;
/** A sign-in started from `row`'s cell in `tool`, kept in `checks` in the place of any before it there (SigninRun). */
export function signinStarted(checks: SigninChecks, tool: HarnessId, row: SigninRow, version?: string): SigninRun {
  const run: SigninRun = { tool, row: row.id, copy: cellKey(row, row.cells[tool]!), ...(version ? { version } : {}) };
  (checks.signins ??= {})[signinKey(tool, row.id)] = run;
  return run;
}
/**
 * Records a version-stamped Copilot CLI column fallback in one step, replacing stale Check results, column errors, and ended
 * Copilot sign-in overlays so no Try again or old count survives the switch to manual. The answer keeps the version the live
 * probe gave (inSessionWhy names it); the column is stamped with discovery's `version`, which followView compares to see it stale.
 */
export function applyCopilotFallback(
  checks: SigninChecks,
  fallback: { fallback: true; reason: string; version?: string; unconfirmed?: true },
  at: string,
  began?: string,
  version?: string,
) {
  const colVersion = version ?? fallback.version;
  checks.columns['copilot-cli'] = {
    at, ...(began ? { began } : {}),
    answer: { fallback: true, reason: fallback.reason, ...(fallback.version ? { version: fallback.version } : {}), ...(fallback.unconfirmed ? { unconfirmed: true } : {}) },
    asked: [], ...(colVersion ? { version: colVersion } : {}),
  };
  delete checks.failed?.['copilot-cli'];
  if (checks.saved) checks.saved = checks.saved.filter(rec => rec.tool !== 'copilot-cli');
  for (const [key, run] of Object.entries(checks.signins ?? {})) {
    if (run.tool === 'copilot-cli' && run.end) delete checks.signins![key];
  }
}
/** Whether a sign-in started from `row`'s cell in `tool` is under way (SigninRun). */
export const signinWaits = (checks: SigninChecks, tool: HarnessId, row: SigninRow) => { const run = checks.signins?.[signinKey(tool, row.id)]; return !!run && !run.end; };
/** Compact persisted MCP sign-in record (`types.ts SavedSigninRecord`), plus `unconfirmed: true` for Copilot CLI sessions whose deletion was not confirmed. */
export type SavedSignin = SavedSigninRecord & { unconfirmed?: true };
/**
 * The page's checks in one home (app.ts state.mcpSignin, hydrated from app-settings.json on home open): each column's last live
 * check, the one under way, why one couldn't be run, when the last whole Check all ended (`all`), the sign-ins started there
 * (SigninRun), and compact saved per-copy outcomes (`saved`, persisted in userData/app-settings.json, never under `.central-knot/`).
 */
export interface SigninChecks { home: string; columns: Partial<Record<HarnessId, ColumnCheck>>; checking?: { tool: HarnessId; asked: string[]; version?: string; stale?: true };
  failed?: Partial<Record<HarnessId, string>>; copilotVersion?: string; all?: string; signins?: Record<string, SigninRun>; saved?: SavedSignin[] }
/** A cell as one copy: its row, the tool's name for the server, and what the copy is. Main checks a sign-in's against it (mcpsigninrun.ts signinRefusal). */
export const cellKey = (row: SigninRow, cell: SigninCell) => JSON.stringify([row.id, cell.name ?? null, cell.copy ?? null]);
const SAVED_OUTCOMES = new Set<SavedSigninOutcome>(['no-sign-in', 'signed-in', 'connected', 'needs-sign-in', 'expired', 'not-known', 'unreachable', 'unread', 'not-reported']);
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const SAVED_HOME_BYTES = 65_536, SAVED_MAX_HOMES = 16, utf8 = new TextEncoder();
const defaultAbsolute = (value: string) => value.length > 0 && !value.includes('\0') && (/^\//.test(value) || /^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\]/.test(value));
const isValidHomeKey = (key: string, validHome: (home: string) => boolean) => !['__proto__', 'constructor', 'prototype'].includes(key) && validHome(key);
function validIsoTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = ISO_TIME.exec(value);
  if (!m) return false;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const oh = m[8] ? Number(m[8]) : 0, om = m[9] ? Number(m[9]) : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59 || oh > 23 || om > 59) return false;
  const cal = new Date(Date.UTC(y, mo - 1, d));
  return cal.getUTCFullYear() === y && cal.getUTCMonth() === mo - 1 && cal.getUTCDate() === d && Number.isFinite(Date.parse(value));
}
/** Whether `value` is a harness ID that supports Check (excludes session-only Antigravity and inherited Object keys). */
export const isCheckableTool = (value: unknown): value is HarnessId => typeof value === 'string' && (Object.hasOwn(listCommand, value) || value === 'copilot-cli');
/** Persisted key for a copy in `tool`: Copilot CLI qualifies `copyKey` with its observed CLI version so upgrades invalidate cleanly. */
export const savedCellKey = (tool: HarnessId, copyKey: string, copilotVersion?: string): string | undefined => {
  if (tool !== 'copilot-cli') return copyKey;
  if (!copilotVersion || !SEMVER.test(copilotVersion)) return undefined;
  const parts = json(copyKey);
  return Array.isArray(parts) && parts.length === 3 ? JSON.stringify([copilotVersion, ...parts]) : undefined;
};
function validSavedKey(tool: HarnessId, key: unknown): key is string {
  if (typeof key !== 'string' || !key || utf8.encode(key).length > SAVED_HOME_BYTES) return false;
  const parsed = json(key);
  if (!Array.isArray(parsed)) return false;
  const parts = tool === 'copilot-cli'
    ? (parsed.length === 4 && typeof parsed[0] === 'string' && SEMVER.test(parsed[0]) ? parsed.slice(1) : undefined)
    : parsed;
  return !!parts && parts.length === 3 && typeof parts[0] === 'string' && parts[0].length > 0
    && (parts[1] === null || typeof parts[1] === 'string') && (parts[2] === null || typeof parts[2] === 'string');
}
/** Validates, strips extra fields (preserving `unconfirmed: true` strictly on Copilot CLI), deduplicates (keeping newest) and caps saved records for one home to 64 KiB, sorted newest-first. */
export function readSavedSignin(raw: unknown): SavedSignin[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, SavedSignin>();
  for (const item of raw) {
    const entry = record(item);
    if (!entry || !isCheckableTool(entry.tool) || !validSavedKey(entry.tool, entry.serverKey)) continue;
    if (typeof entry.outcome !== 'string' || !SAVED_OUTCOMES.has(entry.outcome as SavedSigninOutcome) || !validIsoTime(entry.checkedAt)) continue;
    const rec: SavedSignin = {
      serverKey: entry.serverKey, tool: entry.tool, outcome: entry.outcome as SavedSigninOutcome, checkedAt: entry.checkedAt,
      ...(entry.tool === 'copilot-cli' && entry.unconfirmed === true ? { unconfirmed: true as const } : {}),
    };
    const id = `${rec.tool}\0${rec.serverKey}`, prev = byKey.get(id);
    if (!prev || Date.parse(rec.checkedAt) >= Date.parse(prev.checkedAt)) byKey.set(id, rec);
  }
  const out: SavedSignin[] = [];
  let bytes = 2;
  for (const rec of [...byKey.values()].sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))) {
    const add = utf8.encode(JSON.stringify(rec)).length + (out.length ? 1 : 0);
    if (bytes + add > SAVED_HOME_BYTES) break;
    bytes += add; out.push(rec);
  }
  return out;
}
/** Validates and normalizes the per-home saved MCP sign-in map on read: keeps only absolute home keys with valid records, capped at 16 newest homes. */
export function readSavedSigninMap(rawMap: unknown, validHome: (home: string) => boolean = defaultAbsolute): Record<string, SavedSignin[]> {
  const entries = Object.entries(record(rawMap) ?? {}).flatMap(([key, value]) => {
    const cleaned = isValidHomeKey(key, validHome) ? readSavedSignin(value) : [];
    return cleaned.length ? [[key, cleaned] as [string, SavedSignin[]]] : [];
  });
  const newest = (list: SavedSigninRecord[]) => Date.parse(list[0]?.checkedAt ?? '') || 0;
  return Object.fromEntries(entries.sort(([, a], [, b]) => newest(b) - newest(a)).slice(0, SAVED_MAX_HOMES));
}
/** Merges one canonical home's validated records into the per-home map, rejecting relative keys, dropping empty homes and capping at 16 newest homes. */
export function mergeSavedSignin(rawMap: unknown, home: string, records: SavedSignin[], validHome: (home: string) => boolean = defaultAbsolute): Record<string, SavedSignin[]> {
  const homes = new Map<string, SavedSignin[]>(Object.entries(readSavedSigninMap(rawMap, validHome)));
  if (isValidHomeKey(home, validHome)) {
    const next = readSavedSignin(records);
    if (next.length) homes.set(home, next); else homes.delete(home);
  }
  const newest = (list: SavedSigninRecord[]) => Date.parse(list[0]?.checkedAt ?? '') || 0;
  return Object.fromEntries([...homes.entries()].sort(([ka, a], [kb, b]) => newest(b) - newest(a) || (kb === home ? 1 : ka === home ? -1 : 0)).slice(0, SAVED_MAX_HOMES));
}
/** Serialized per-home MCP sign-in persistence coordinator: enqueues saves synchronously in arrival order and lets reopen/Quit await pending writes. */
export function createSigninKeeper(
  read: () => unknown,
  save: (change: (stored: unknown) => { signinKept: Record<string, SavedSignin[]> | undefined } | undefined) => Promise<void>,
  waitPending: () => Promise<unknown>,
  validHome: (home: string) => boolean = defaultAbsolute,
) {
  return {
    keep(home: string | undefined, records: unknown): Promise<void> {
      if (!home || !isValidHomeKey(home, validHome)) return Promise.resolve();
      const next = readSavedSignin(records);
      return save(stored => {
        const proposed = mergeSavedSignin(stored, home, next, validHome), empty = !Object.keys(proposed).length;
        const storedObj = record(stored);
        if (empty && (stored === undefined || (storedObj && !Object.keys(storedObj).length))) return undefined;
        if (!empty && JSON.stringify(proposed) === JSON.stringify(stored)) return undefined;
        return { signinKept: empty ? undefined : proposed };
      });
    },
    async load(home: string | undefined): Promise<SavedSignin[]> {
      await waitPending();
      return home && isValidHomeKey(home, validHome) ? readSavedSigninMap(read(), validHome)[home] ?? [] : [];
    },
  };
}
const savedFor = (checks: SigninChecks, tool: HarnessId, row: SigninRow): SavedSignin | undefined => {
  const cell = row.cells[tool];
  if (!cell || cell.unhashed) return undefined;
  const key = savedCellKey(tool, cellKey(row, cell), checks.copilotVersion ?? checks.columns['copilot-cli']?.version);
  return key ? checks.saved?.find(rec => rec.tool === tool && rec.serverKey === key) : undefined;
};
const savedAsAnswer = (cell: SigninCell, rec: SavedSigninRecord): SigninAnswer => {
  const servers: Servers = {};
  if (rec.outcome !== 'not-reported' && cell.name !== undefined) {
    put(servers, cell.name, rec.outcome === 'unreachable' ? { is: 'unreachable', why: '' } : rec.outcome === 'unread' ? { is: 'unread', line: '' } : { is: rec.outcome });
  }
  return { servers };
};
/** Surviving, non-superseded ended live SigninRun for `(tool, row)`, optionally checked against an explicit `began` cutoff. */
function activeRun(checks: SigninChecks, tool: HarnessId, row: SigninRow, began = checks.columns[tool]?.began): SigninRun | undefined {
  const cell = row.cells[tool], run = checks.signins?.[signinKey(tool, row.id)];
  return cell && run?.end && run.stale !== 'version' && !('fallback' in run.end) && !run.gone && run.copy === cellKey(row, cell) && !(began && began > run.at!) ? run : undefined;
}
/** Rebuilds `tool`'s durable saved records from its accepted live column answer, live `signed-in` runs (`activeRun`), and surviving saved entries (preserving other tools, `began` supersession, and Copilot `unconfirmed: true`, skipping plugin cells without a content digest). Returns true when saved records changed. */
export function syncSaved(checks: SigninChecks, home: HomeView, tool: HarnessId): boolean {
  const before = JSON.stringify(checks.saved ?? []), others = (checks.saved ?? []).filter(rec => rec.tool !== tool), added: SavedSignin[] = [];
  const col = checks.columns[tool], servers = col && 'servers' in col.answer ? col.answer.servers : undefined;
  for (const row of signinRows(home)) {
    const cell = row.cells[tool];
    if (!cell || cell.off || cell.unhashed || !cellCheckable(tool, row, cell)) continue;
    const copy = cellKey(row, cell), run = activeRun(checks, tool, row);
    const serverKey = savedCellKey(tool, copy, checks.copilotVersion ?? col?.version ?? run?.version);
    if (!serverKey) continue;
    const flag = (unconfirmed?: true) => (tool === 'copilot-cli' && unconfirmed ? { unconfirmed: true as const } : {});
    const outcome = servers && col!.asked.includes(copy)
      ? (cell.name !== undefined && Object.hasOwn(servers, cell.name) ? servers[cell.name]!.is : 'not-reported') : undefined;
    // A failed or unreadable live check that asked about this copy supersedes any older saved outcome so stale Connected never revives.
    const superseded = !!col && !servers && !('fallback' in col.answer) && col.asked.includes(copy);
    const rec: SavedSignin | undefined = run && 'signedIn' in run.end! && run.at
      ? { serverKey, tool, outcome: 'signed-in', checkedAt: run.at, ...flag(run.end!.unconfirmed) }
      : outcome ? { serverKey, tool, outcome, checkedAt: col!.at, ...flag(col!.answer.unconfirmed) }
      : superseded ? undefined : savedFor(checks, tool, row);
    if (rec) added.push(rec);
  }
  checks.saved = readSavedSignin([...others, ...added]);
  return JSON.stringify(checks.saved) !== before;
}
/**
 * Whether `tool`'s column head carries its unconfirmed-session (?) mark: live non-fallback Check answer first, else (before a
 * live Check this session) any surviving saved Copilot CLI Check record (`outcome !== 'signed-in'`, since a saved `signed-in`
 * cell carries its own `✓ (?)` and only Check answers with `servers` persist; fallback, Off/removal/edits/version changes and
 * a newer confirmed Check clear or replace saved records).
 */
export function columnUnconfirmed(checks: SigninChecks, tool: HarnessId): boolean {
  const col = checks.columns[tool];
  if (col) return !('fallback' in col.answer) && !!col.answer.unconfirmed;
  return tool === 'copilot-cli' && !!checks.saved?.some(rec => rec.tool === tool && rec.outcome !== 'signed-in' && rec.unconfirmed);
}
/** Latest check timestamp for `tool` (live non-fallback column check, else newest persisted record for `tool`), for the Check button's tooltip. */
export function columnCheckedAt(checks: SigninChecks, tool: HarnessId): string | undefined {
  const col = checks.columns[tool];
  if (col && !('fallback' in col.answer)) return col.at;
  return (checks.saved ?? []).filter(rec => rec.tool === tool).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0]?.checkedAt;
}
/** Summary timestamp for `#signin-checked`: Check all's live time, else the contributing saved sign-ins' age (`neededSavedAt`), else the newest surviving saved check without a live column. */
export function summaryCheckedAt(checks: SigninChecks, tools: readonly HarnessId[], neededSavedAt?: string): { at: string; kind: 'all' | 'saved' } | undefined {
  if (checks.all) return { at: checks.all, kind: 'all' };
  if (neededSavedAt) return { at: neededSavedAt, kind: 'saved' };
  const at = (checks.saved ?? [])
    .filter(rec => tools.includes(rec.tool) && !checks.columns[rec.tool])
    .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0]?.checkedAt;
  return at ? { at, kind: 'saved' } : undefined;
}
/** The server names a check of `tool` asks about: Copilot CLI asks only eligible, enabled remote copies (direct or plugin). */
export const checkedNames = (home: HomeView, tool: HarnessId) =>
  signinRows(home).flatMap(row => {
    const cell = row.cells[tool];
    if (!cell?.name) return [];
    return tool === 'copilot-cli' && (cell.off || !cellCheckable(tool, row, cell)) ? [] : [cell.name];
  });
/** The cells a check of `tool` asks about now: each one not switched off and eligible for `tool`'s check. */
export const askedNow = (home: HomeView, tool: HarnessId) =>
  signinRows(home).flatMap(row => (row.cells[tool] && !row.cells[tool]!.off && cellCheckable(tool, row) ? [cellKey(row, row.cells[tool]!)] : []));
/** At each view taken (app.ts setHome): a cell gone, switched off or another copy now is held for no more, by a check done, saved or under way; `checks.all` also clears whenever a checked column's askable cells change or another checkable tool gains askable entries. Returns true when compact `saved` records were pruned. Explicit Refresh clears a Copilot fallback even at the same version; any changed Copilot version invalidates Copilot's stored check, saved records and ended sign-ins, and Refresh or a version change fences an in-flight Copilot check or sign-in (`stale`). */
export function followView(checks: SigninChecks, home: HomeView, { refresh = false, platform }: { refresh?: boolean; platform?: string } = {}): boolean {
  const still = (tool: HarnessId, asked: string[]) => { const now = new Set(askedNow(home, tool)); return asked.filter(key => now.has(key)); };
  let columnsChanged = false;
  for (const [tool, column] of Object.entries(checks.columns) as [HarnessId, ColumnCheck][]) {
    const nowKeys = askedNow(home, tool), nowSet = new Set(nowKeys);
    const kept = column.asked.filter(key => nowSet.has(key));
    if (kept.length !== column.asked.length || nowKeys.some(key => !kept.includes(key))) columnsChanged = true;
    column.asked = kept;
  }
  if (!columnsChanged && checks.all) {
    const hostPlatform = platform ?? (typeof navigator !== 'undefined' ? (/Win/i.test(navigator.userAgent) ? 'win32' : /Mac/i.test(navigator.userAgent) ? 'darwin' : 'linux') : process.platform);
    for (const tool of home.mcp.tools) {
      if (canCheckSignin(tool, { mode: home.mode, platform: hostPlatform, version: snapshotVersion(home, tool), checks })
        && !cannotRun(checks, home, tool)
        && !checks.columns[tool]
        && askedNow(home, tool).length > 0) {
        columnsChanged = true;
        break;
      }
    }
  }
  if (columnsChanged || (checks.all && Object.keys(launchBlockedTools(home, signinRows(home))).length)) delete checks.all;
  if (checks.checking) checks.checking.asked = still(checks.checking.tool, checks.checking.asked);
  // Sign-ins too, as SigninRun says.
  for (const [key, run] of Object.entries(checks.signins ?? {})) {
    if (!still(run.tool, [run.copy]).length) run.gone = true;
    if (run.end && run.gone) delete checks.signins![key];
  }
  // A check that found no command line is older than this view's probe that finds one: the newer word decides, so that answer goes.
  const found = (tool: HarnessId) => home.snapshots.some(each => each.harness === tool && each.probe.state === 'ok');
  for (const tool of Object.keys(checks.columns) as HarnessId[]) if (cannotRun(checks, home, tool) && found(tool)) delete checks.columns[tool];
  const copilotNow = snapshotVersion(home, 'copilot-cli');
  const copilotCol = checks.columns['copilot-cli'];
  const versionChanged = 'copilotVersion' in checks && checks.copilotVersion !== copilotNow;
  if (copilotCol && ((copilotCol.version !== undefined && copilotNow !== copilotCol.version) || (refresh && 'fallback' in copilotCol.answer))) {
    delete checks.columns['copilot-cli'];
    delete checks.failed?.['copilot-cli'];
  }
  if (versionChanged) delete checks.failed?.['copilot-cli'];
  checks.copilotVersion = copilotNow;
  if (checks.checking?.tool === 'copilot-cli' && (refresh || checks.checking.version !== copilotNow)) checks.checking.stale = true;
  for (const [key, run] of Object.entries(checks.signins ?? {})) {
    if (run.tool !== 'copilot-cli') continue;
    if (!run.end) {
      if (run.version !== copilotNow) run.stale = 'version';
      else if (refresh && !run.stale) run.stale = 'refresh';
    } else if (versionChanged || (run.version !== undefined && run.version !== copilotNow)) delete checks.signins![key];
  }
  // Prune compact saved records in place against persistable cells so an observed Off/removal/edit or unhashed plugin entry never revives later.
  const beforeSaved = checks.saved?.length ?? 0;
  if (beforeSaved) {
    const valid = new Map<HarnessId, Set<string>>(), rows = signinRows(home);
    const allow = (tool: HarnessId) => valid.get(tool) ?? valid.set(tool, new Set(rows.flatMap(row => {
      const cell = row.cells[tool];
      if (!cell || cell.off || cell.unhashed || !cellCheckable(tool, row, cell)) return [];
      const key = savedCellKey(tool, cellKey(row, cell), copilotNow);
      return key ? [key] : [];
    }))).get(tool)!;
    checks.saved = checks.saved!.filter(rec => allow(rec.tool).has(rec.serverKey));
  }
  return (checks.saved?.length ?? 0) !== beforeSaved;
}
/** The time of this copy’s displayed result, using the same precedence as cellNow. A column time is never a new entry’s time. */
export function reportedAt(checks: SigninChecks, tool: HarnessId, row: SigninRow): string | undefined {
  const cell = row.cells[tool];
  if (!cell || cell.off || !cellCheckable(tool, row) || signinWaits(checks, tool, row)) return;
  const run = activeRun(checks, tool, row);
  if (run) return run.at;
  const column = checks.columns[tool];
  return column?.asked.includes(cellKey(row, cell)) ? column.at : savedFor(checks, tool, row)?.checkedAt;
}
/** The answer a row's cell in `tool` is shown from: its column's last live check, else a surviving persisted record for this copy. */
export function answerFor(checks: SigninChecks, tool: HarnessId, row: SigninRow): SigninAnswer | undefined {
  const column = checks.columns[tool], cell = row.cells[tool];
  if (!cell) return undefined;
  if (column?.asked.includes(cellKey(row, cell))) return column.answer;
  const saved = savedFor(checks, tool, row);
  return saved ? savedAsAnswer(cell, saved) : undefined;
}

// ---------- Words ----------

/**
 * What a cell says, its muted time (`when`, beside `Signed in`), its tone, the line under it (an answer that couldn't be read), the tool's own sign-in command to copy, a mark's
 * whole meaning (`title`, its hover), and its tool's own words behind a (?) after the words (`why`: why it couldn't reach the
 * server, or what it said last when a sign-in didn't finish).
 */
export interface CellSays { words: string; when?: string; tone?: 'muted' | 'warning'; line?: string; command?: string; title?: string; why?: string;
  /** It needs him: a sign-in to make or under way, or what went wrong. Read by grouped alone (with `need`: which rows come first). */
  heed?: true;
  /**
   * Whether it needs a sign-in now: true (one to make, under way or that didn't finish), false (none: it answered, needs none, is
   * signed in or is off there), absent where that isn't known. Read by signinsNeeded (the count) and grouped (those rows first).
   */
  need?: boolean;
  /** A sign-in's button (cellNow): Sign in or Try again, which runs `runs`, or Stop while one waits. */
  act?: { label: 'Sign in' | 'Try again' | 'Stop'; runs?: string };
  /** A muted line under the words while Copilot CLI's sign-in waits: what comes next (COPILOT_WAIT). */
  note?: string }
export const SAID = { 'no-sign-in': 'No sign-in needed', 'signed-in': 'Signed in', connected: 'Connected' };
const SESSION_MARKS = '— means the tool has the server; Local means a local server; blank means it doesn’t.';
/** Where each session-only tool's sign-in shows: its head's (?) card, and its mark's hover in a server's cell (Antigravity has no command known for it). */
export const IN_SESSION: Partial<Record<HarnessId, { card: string; hover: (server: string) => string; retry?: (server: string) => string }>> = {
  'copilot-cli': {
    card: `Sign in inside a session with /mcp auth <name>. ${SESSION_MARKS}`,
    hover: server => `In Copilot CLI. Sign in inside a session: /mcp auth ${server}`,
    retry: server => `In a session: /mcp auth ${server}`,
  },
  'antigravity-cli': { card: `Sign-in shows only inside a session. ${SESSION_MARKS}`, hover: () => 'In Antigravity. Sign-in shows only inside a session.' },
};
/**
 * Why Copilot CLI's column can't check, by the reason it fell back for (copilotmcp.ts, mcpsigninrun.ts); any other: its answer.
 * A way out only where one exists: none while the version isn't supported, as Check would fall back again.
 */
const FELL_BACK: Record<string, string> = {
  'plugin-mcp': 'A Copilot CLI plugin or its MCP definitions couldn’t be read or accounted for, so Central Knot can’t check or sign in here. After fixing or removing the plugin, Refresh, then Check again.',
  'unsupported-protocol': 'Central Knot doesn’t support this version of Copilot CLI yet.',
  'runtime-error': 'Copilot CLI stopped before finishing. Refresh, then Check again.',
  'unusable-reply': 'Copilot CLI couldn’t finish. Refresh, then Check again.',
  'unexpected-server': 'Copilot CLI listed an MCP server Central Knot didn’t expect. Refresh, then Check again.',
  'unreadable-config': 'Couldn’t read Copilot CLI’s settings. Refresh, then Check again.',
};
/** Said where Copilot CLI didn't confirm removing the session Central Knot made (SigninAnswer, SigninEnd `unconfirmed`). */
export const UNCONFIRMED = 'To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.';
/** A Copilot CLI version's reason: unread, or under COPILOT_MIN_VERSION, with what to do; none for a supported one. */
const versionWhy = (version?: string) => (!version || !SEMVER.test(version) ? 'Couldn’t read Copilot CLI’s version. Refresh to try again.'
  : isSupportedCopilotVersion(version) ? undefined : `Central Knot needs Copilot CLI ${COPILOT_MIN_VERSION} or later; this one is ${version}. Update Copilot CLI, then Refresh.`);
export const fallbackReason = (answer: { reason: string; version?: string }) => (answer.reason === 'unsupported-version'
  ? versionWhy(answer.version) : FELL_BACK[answer.reason]) ?? FELL_BACK['unusable-reply'];
/**
 * What Copilot CLI's head card says first, where it could otherwise check (this computer's home, copilotRunsOn): why it can't.
 * Its column's fallback (named with the version its own --version gave) and whether its session's removal was confirmed; else
 * the version the computer's scan found, under COPILOT_MIN_VERSION or unread. Nothing for any other tool or place, nor where the
 * scan found no Copilot CLI.
 */
export function inSessionWhy(tool: HarnessId, context: { home: Pick<HomeView, 'mode' | 'snapshots'>; platform: string; checks?: SigninChecks }): string | undefined {
  if (tool !== 'copilot-cli' || context.home.mode !== 'actual' || !copilotRunsOn(context.platform)) return undefined;
  const answer = context.checks?.columns[tool]?.answer;
  if (answer && 'fallback' in answer) {
    const said = fallbackReason(answer);
    return answer.unconfirmed ? `${said} ${UNCONFIRMED}` : said;
  }
  const probe = context.home.snapshots?.find(snapshot => snapshot.harness === tool)?.probe;
  return probe && probe.state !== 'missing' && probe.state !== 'not-run' ? versionWhy(probe.state === 'ok' ? probe.version : undefined) : undefined;
}

/**
 * What a row's cell in `tool` says: its tool's switch first (never matched against an answer); for a session-only column, Local
 * for a local server and a quiet dash (its head's card says what — means) whose hover says where its sign-in shows; in a column
 * that checks, a copy its check can't ask about (an ineligible Copilot copy: cellCheckable) says Not checked for a local server
 * before the column has a usable answer (`columnChecked`) and Local with its hover afterward, or — with its hover for
 * non-local copies; else its column's answer of this server.
 */
export function cellSays(tool: HarnessId, row: SigninRow, answer: SigninAnswer | undefined, checkable: boolean, columnChecked = false): CellSays {
  const name = toolNames[tool], cell = row.cells[tool]!;
  if (cell.pluginDisagrees) return {
    words: 'Plugin settings disagree',
    why: 'Copilot CLI’s plugin settings in config.json and settings.json disagree on whether this plugin is enabled, so Central Knot can’t check or sign in here.',
    tone: 'warning', heed: true,
  };
  if (cell.off) return { words: `Off in ${name}`, tone: 'muted', need: false };
  if (cell.ambiguous) return { words: 'Ambiguous name', why: `${name} uses the same name for multiple servers. Its answer can’t distinguish them.`, heed: true };
  if (cell.launchProblem) return { words: 'Incomplete entry', why: cell.launchProblem, tone: 'warning', heed: true };
  const local = cellTransport(row, cell) === 'stdio';
  const hover = local ? `In ${name}. ${LOCAL_CARD} Central Knot doesn’t check this server here.` : IN_SESSION[tool]?.hover(cell.name ?? row.name);
  if (!checkable || (answer && 'fallback' in answer)) return { words: local ? 'Local' : '—', tone: 'muted', title: hover };
  if (!cellCheckable(tool, row, cell)) {
    if (local && !columnChecked) return { words: 'Not checked', tone: 'muted' };
    return { words: local ? 'Local' : '—', tone: 'muted', title: hover };
  }
  if (!answer) return { words: 'Not checked', tone: 'muted' };
  if ('failed' in answer) return { words: answer.failed === 'missing' ? `No ${name} command line here` : `Didn’t answer in ${CHECK_LIMIT_MS / 1000} s`, heed: true };
  if ('unreadable' in answer) return { words: `Couldn’t read ${name}’s answer`, line: answer.unreadable, heed: true };
  const said = cell.name !== undefined && Object.hasOwn(answer.servers, cell.name) ? answer.servers[cell.name] : undefined;
  if (!said) return { words: 'Not reported', heed: true };
  if (said.is === 'unread') return { words: `Couldn’t read ${name}’s answer`, ...(said.line ? { line: said.line } : {}), heed: true };
  if (said.is === 'unreachable') return { words: 'Couldn’t reach', ...(said.why ? { why: said.why } : {}), heed: true };
  const command = signInCommand(tool, cell.name!);
  const hint = !command ? IN_SESSION[tool]?.hover(cell.name!) : undefined;
  if (said.is === 'needs-sign-in') return { words: 'Needs sign-in', tone: 'warning', ...(command ? { command } : hint ? { title: hint } : {}), heed: true, need: true };
  if (said.is === 'expired') return { words: 'Sign-in expired', tone: 'warning', ...(command ? { command } : hint ? { title: hint } : {}), heed: true, need: true };
  if (said.is === 'not-known') return { words: 'Can’t tell', title: `${name} can’t tell if it needs a sign-in` };
  // Nothing to do, said quietly, as Off and Not checked are; Signed in keeps the page's ink (and its check: mcpsigninpage.ts cellView).
  return { words: SAID[said.is], ...(said.is === 'no-sign-in' ? { tone: 'muted' as const } : {}), need: false };
}

/** The card on the first Local: where the server runs, and nothing of signing in, which its transport doesn't tell. */
export const LOCAL_CARD = 'Runs on this computer.';

/** The tools whose Connected doesn't tell a sign-in from none needed. */
const CONNECTED_ONLY: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli'];
/** Connected's note in Check all's (?), naming those of the check-capable columns whose Connected doesn't tell a sign-in from none needed. */
export function connectedCard(columns: HarnessId[]): string {
  const these = CONNECTED_ONLY.filter(tool => columns.includes(tool)).map(tool => toolNames[tool]);
  return `The server answered. ${andList(these)} ${these.length === 1 ? 'doesn’t' : 'don’t'} say whether it needed a sign-in.`;
}

/**
 * The tools whose check starts each local server it has: `claude mcp list` and `pi mcp list` launch them
 * (docs/capability-data.md, "Commands never run for discovery"), and OpenCode's did on 1.19.6 and 2.2.5 alike; Codex's and Copilot CLI's start none.
 */
const STARTS_LOCAL: HarnessId[] = ['claude-cli', 'pi-cli', 'opencode-cli'];
/** What OpenCode's check leaves besides, by its version (measured: 1.19.6 adds $schema to each config it loads, 2.2.5 leaves its service running); either, where that isn't known. */
function openCodeLeaves(version: string | undefined): string {
  const line = Number(version?.split('.')[0]);
  if (line === 1) return 'OpenCode adds $schema to its config files';
  return line >= 2 ? 'OpenCode leaves a service running' : 'OpenCode may leave a service running or add $schema to its config files (its version isn’t known)';
}
/**
 * What a Check or Check all does on this computer, said before it is pressed, each part only where it is true for these rows and
 * `checked`, the tools whose check can run here (cannotRun): those of STARTS_LOCAL with a server on there that isn't known to be
 * remote start their local servers, or else those with a remote one on contact it; wherever Copilot CLI checks an eligible remote
 * server, its brief start, remote contact (even alongside local starts) and small process log and lock; then, wherever OpenCode is
 * checked, what its command leaves as it runs (`openCode`: its probed version, Snapshot probe.version). A server switched off in a
 * tool is neither started nor contacted there. None where nothing is said: only session-only tools, or nothing a check would start or contact.
 */
export function checkLine(rows: SigninRow[], checked: HarnessId[], openCode: string | undefined): string | undefined {
  const knownRemote = (row: SigninRow, cell: SigninCell) => { const transport = cellTransport(row, cell); return transport === 'http' || transport === 'sse'; };
  /** Whether `tool` has a server on (not switched off there) that passes `test`. */
  const hasOn = (tool: HarnessId, test: (row: SigninRow, cell: SigninCell) => boolean) => rows.some(row => { const cell = row.cells[tool]; return !!cell && !cell.off && test(row, cell); });
  const named = (tools: HarnessId[]) => andList(tools.map(tool => toolNames[tool]));
  const copilotRemote = checked.includes('copilot-cli') && hasOn('copilot-cli', (row, cell) => cellCheckable('copilot-cli', row, cell));
  const starts = checked.filter(tool => STARTS_LOCAL.includes(tool) && hasOn(tool, (row, cell) => !knownRemote(row, cell)));
  const contacts = checked.filter(tool => (tool === 'copilot-cli' ? copilotRemote : hasOn(tool, knownRemote)));
  const first = starts.length ? `Check starts local servers in ${named(starts)}` : contacts.length ? `Check contacts remote servers in ${named(contacts)}` : undefined;
  const copilotNote = copilotRemote
    ? (starts.length ? 'Copilot CLI starts briefly to contact remote servers and keeps a small process log and lock' : 'Copilot CLI starts briefly and keeps a small process log and lock')
    : undefined;
  const parts = [first, copilotNote, checked.includes('opencode-cli') ? openCodeLeaves(openCode) : undefined].filter(Boolean);
  return parts.length ? `${parts.join('; ')}.` : undefined;
}
/** Whether `tool`'s check can't run on this computer: its column's last check found no command line (until a probe finds one: followView), or, before one, the tool's own probe found none. */
export function cannotRun(checks: SigninChecks, home: HomeView, tool: HarnessId): boolean {
  const answer = checks.columns[tool]?.answer;
  if (answer) return 'failed' in answer && answer.failed === 'missing';
  return home.snapshots.find(snapshot => snapshot.harness === tool)?.probe?.state === 'missing';
}

/** One literal argument a shell accepts: as it is with only letters, digits and `. _ : / @ -`, else in single quotes (one inside as '\''). */
const shellWord = (text: string) => (/^[A-Za-z0-9._:/@-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);
/**
 * Each tool's own command that signs in to one server (Copilot CLI's is typed inside a session: IN_SESSION). Codex's ends its
 * options with `--`, so a server's name that begins with a dash is never taken for one (its `--help` ends with exit 0). Pi's and
 * OpenCode's are run as their tools take them (Pi takes a `--help` or `-h` anywhere for its help, `--` or not, so its sign-in
 * is read from its own words: SAYS_IT); Claude Code's needs a terminal (mcpsigninrun.ts runSignin).
 */
const SIGN_IN: Partial<Record<HarnessId, string[]>> = { 'claude-cli': ['claude', 'mcp', 'login'], 'codex-cli': ['codex', 'mcp', 'login', '--'], 'pi-cli': ['pi', 'mcp', 'login'], 'opencode-cli': ['opencode', 'mcp', 'auth'] };
/** The command to copy or name, as a shell takes it, the server one shell word. */
export const signInCommand = (tool: HarnessId, server: string) => (SIGN_IN[tool] ? [...SIGN_IN[tool]!, shellWord(server)].join(' ') : undefined);
/** How long a sign-in started here waits for its tool to end, the browser's part in it included, before it is stopped. */
export const SIGNIN_LIMIT_MS = 180_000;
/** What a sign-in's run gives a tool after the server's name, and its Copy doesn't: Pi waits for the browser that long, as Central Knot does. */
const RUN_ALSO: Partial<Record<HarnessId, string[]>> = { 'pi-cli': ['--timeout', String(SIGNIN_LIMIT_MS / 1000)] };
/** The same command's arguments after its binary, as a sign-in runs them (mcpsigninrun.ts startSignin): the server one argument whatever it holds. */
export const signInArgs = (tool: HarnessId, server: string) => (SIGN_IN[tool] ? [...SIGN_IN[tool]!.slice(1), server, ...(RUN_ALSO[tool] ?? [])] : undefined);
/** `binary` run with `args` as one command line a POSIX shell takes, each a literal word: what util-linux `script -c` is given. */
export const shellLine = (binary: string, args: string[]) => [binary, ...args].map(shellWord).join(' ');

/**
 * Where Central Knot starts each tool's sign-in on a click, by platform (process.platform's names), said here alone; elsewhere,
 * and in every other tool, the cell keeps its Copy (or in-session help). Codex, Pi, OpenCode and Claude Code open the browser
 * themselves: Codex (measured on Linux, Codex 0.172.0; offered on macOS too, where it is owed a measure before a release); Pi
 * and OpenCode, on Linux alone (read in their code; who owns the browser they open on macOS isn't measured, and their sign-in
 * on Linux is owed a measure with a real opener before a release); Claude Code, on Linux alone, in a terminal (measured on
 * Linux, Claude Code 2.1.332; macOS's `script` isn't). Copilot CLI wherever its Check can run (canCheckSignin says where): it
 * opens no browser itself; it runs its headless OAuth flow and Central Knot opens the returned address in main with
 * `shell.openExternal` (measured on macOS 2026-12-02, Copilot CLI 1.0.105, 1.0.113 and 1.0.119 against stand-ins: the same
 * frames as on Linux). None on Windows.
 */
const STARTS_SIGNIN: Partial<Record<HarnessId, (platform: string) => boolean>> = {
  'claude-cli': platform => platform === 'linux', 'copilot-cli': () => true, 'codex-cli': platform => platform !== 'win32', 'pi-cli': platform => platform === 'linux', 'opencode-cli': platform => platform === 'linux',
};
/**
 * Whether a cell of `tool` offers Sign in, on `platform`, in a home that is this computer's own and one Central Knot may write
 * (`here`: not the Practice copy, another folder or a home it may only preview, as share.ts writeAccess says), as STARTS_SIGNIN
 * and (for Copilot CLI) canCheckSignin say. Main refuses a start by it too (mcpsigninrun.ts signinRefusal).
 */
export const offersSignin = (tool: HarnessId, here: boolean, platform: string, copilot?: { version?: string; checks?: SigninChecks }) =>
  here && !!STARTS_SIGNIN[tool]?.(platform) && (tool !== 'copilot-cli' || canCheckSignin(tool, { mode: 'actual', platform, ...copilot }));

const address = (text: string) => { try { return new URL(text); } catch { return undefined; } };
/** Whether `tool`'s sign-in listens on a port of its own for the browser's answer, the server's own (callbackPort): OpenCode's alone. */
export const hasOwnPort = (tool: HarnessId) => tool === 'opencode-cli';
/**
 * The port OpenCode's sign-in for a server listens on for the browser's answer, from what its entry holds besides the server
 * (`extras`, as mcp.ts reads it): as OpenCode 1.19.6 takes it (read in its code), the port of the entry's `oauth.redirectUri`
 * (its scheme's where it names none), else its `oauth.callbackPort`, else 19876.
 */
export function callbackPort(extras: Record<string, unknown> | undefined): number {
  const oauth = record(extras?.oauth), redirect = typeof oauth?.redirectUri === 'string' ? address(oauth.redirectUri) : undefined;
  if (redirect) return redirect.port ? Number(redirect.port) : redirect.protocol === 'https:' ? 443 : 80;
  return typeof oauth?.callbackPort === 'number' ? oauth.callbackPort : 19876;
}
/**
 * Where a tool's exit code alone doesn't say it signed in, the line that does, as its tool prints it (its colours left out),
 * whole: Pi 1.7.0 ends 0 after its help where a server's name is `--help` or `-h`; OpenCode 1.19.6 ends 0 and `└  Done` whether
 * it signed in or not, and says why not on its last line marked an error, its `Authentication failed` aside (`failed`; read
 * in their code); Claude Code 2.1.332 says `Authenticated with "<server>". Its tools are now available in Claude Code.` on a line
 * of its own, that server's alone, and why not from `Couldn't complete authentication` on, on the line of its paste prompt
 * (measured: tests/mcpsignin/claude-login-*.pty).
 */
const SAYS_IT: Partial<Record<HarnessId, { signedIn: (line: string, server: string) => boolean; failed?: RegExp }>> = {
  'claude-cli': { signedIn: (line, server) => line.startsWith(`Authenticated with "${server}".`), failed: /(Couldn['’]t complete authentication .+)$/ },
  'pi-cli': { signedIn: line => /^(?:Already s|S)igned in to MCP server "/.test(line) },
  'opencode-cli': { signedIn: line => /^◇\s+Authentication successful!$/.test(line), failed: /^[■▲]\s+(?!Authentication failed$)(.+)$/ },
};
/**
 * The words of a reason a tool gave, each address in them taken out with the space before it, up to the punctuation that ends
 * it (nothing left where it was all address): the page is never given an address a tool printed.
 */
const withoutAddress = (line: string) => line.replace(/\s*[a-z][a-z0-9+.-]*:\/\/\S+?(?=[,.;:)]*(?:\s|$))/gi, '').trim();
/**
 * How a sign-in to `server` (as its tool names it) ended, its tool having ended with `code` after printing `said` (both streams,
 * by arrival): Signed in on exit 0 and its own line where it has one (SAYS_IT), first; else, where its tool listens on a port of
 * its own (`port`) and said that port was in use (EADDRINUSE), that; else why: Codex's last line (lastSaid), Claude Code's, Pi's
 * and OpenCode's line that says why, or their last line, its address taken out (withoutAddress).
 */
export function signinEnd(tool: HarnessId, server: string, code: number | 'timeout' | 'missing', said: string, port?: number): SigninEnd {
  const own = SAYS_IT[tool], plain = lines(unescaped(said)).map(line => line.trim());
  if (code === 0 && (!own || plain.some(line => own.signedIn(line, server)))) return { signedIn: true };
  if (port !== undefined && plain.some(line => line.includes('EADDRINUSE'))) return { portInUse: port };
  if (!own) return { unfinished: lastSaid(said) };
  const why = (own.failed && plain.flatMap(line => own.failed!.exec(line)?.[1] ?? []).at(-1)) || lastSaid(said);
  return { unfinished: cut(withoutAddress(why)) };
}
type FailedSigninEnd = Exclude<SigninEnd, { signedIn: true } | { fallback: true; reason: string; version?: string }>;
/** What a sign-in's end says behind its (?): the line its tool said why, or whose its port in use is and what to do. */
const endWhy = (tool: HarnessId, end: FailedSigninEnd) => ('unfinished' in end ? end.unfinished
  : 'portInUse' in end ? `${toolNames[tool]}’s sign-in listens on this port. Close what holds it, then Try again.` : undefined) || undefined;
/** A sign-in's end in a cell's words, after its tool ended or was stopped, or main started nothing. */
function endWords(tool: HarnessId, end: FailedSigninEnd): string {
  if ('notStarted' in end) return end.notStarted;
  if ('unfinished' in end) return 'Sign-in didn’t finish';
  if ('portInUse' in end) return `Port ${end.portInUse} is in use`;
  return { timeout: `Not finished in ${SIGNIN_LIMIT_MS / 60_000} minutes`, stopped: 'Stopped', missing: `No ${toolNames[tool]} command line here` }[end.failed];
}
/** What comes next while Copilot CLI's sign-in waits, by platform: macOS may first ask about its keychain (the app does nothing there). */
const COPILOT_WAIT = (platform?: string) => (platform === 'darwin' ? 'Copilot CLI may ask to use your keychain. Finish in your browser when it opens.'
  : 'Finish in your browser when it opens.');
/**
 * A cell as the page shows it, and whether it needs him: a sign-in under way there (Stop); else the newest that ended and still
 * shows there (SigninRun says which: Signed in, with its time when not already shown in the visible page summary `summaryAt`;
 * else what happened, Try again where offered and either the terminal command to copy or Copilot's in-session help); else its
 * column's answer (cellSays), whose need of a sign-in offers Sign in where `offers`. `platform`: the page's (COPILOT_WAIT).
 */
export function cellNow(checks: SigninChecks, tool: HarnessId, row: SigninRow, offers: boolean, checkable: boolean, summaryAt?: string, platform?: string): CellSays {
  const colAnswer = checks.columns[tool]?.answer;
  const colChecked = (!!colAnswer && 'servers' in colAnswer) || (!colAnswer && !!checks.saved?.some(rec => rec.tool === tool));
  if (signinWaits(checks, tool, row)) {
    // Its Stop stays whatever became of the copy. It needs a sign-in while its copy has stayed on there since it started (SigninRun
    // gone); else the need is the copy's there now: what its column says of it (Off: none), or none where the tool no longer has it.
    const cell = row.cells[tool], run = checks.signins![signinKey(tool, row.id)]!;
    const same = !!cell && !cell.off && !run.gone && run.copy === cellKey(row, cell);
    const need = same || (cell ? cellSays(tool, row, answerFor(checks, tool, row), checkable, colChecked).need : false);
    // Copilot CLI's: the page can't tell when its address came, so what comes next is said under the words.
    const words = tool === 'copilot-cli' ? { words: 'Signing in…', note: COPILOT_WAIT(platform) } : { words: 'Finish in your browser…' };
    return { ...words, act: { label: 'Stop' }, heed: true, ...(need === undefined ? {} : { need }) };
  }
  const said = cellSays(tool, row, answerFor(checks, tool, row), checkable, colChecked), cell = row.cells[tool]!;
  if (cell.ambiguous || cell.pluginDisagrees || cell.launchProblem) return said;
  const run = checkable ? activeRun(checks, tool, row) : undefined;
  if (!run) {
    if ((said.command || (tool === 'copilot-cli' && said.need)) && offers) {
      return { words: said.words, tone: said.tone, act: { label: 'Sign in', ...(said.command ? { runs: said.command } : {}) }, heed: true, need: true };
    }
    const saved = checkable && tool === 'copilot-cli' && !checks.columns[tool]?.asked.includes(cellKey(row, cell)) ? savedFor(checks, tool, row) : undefined;
    return saved?.outcome === 'signed-in' && saved.unconfirmed && said.words === SAID['signed-in'] ? { ...said, why: UNCONFIRMED } : said;
  }
  if ('signedIn' in run.end!) {
    const when = timeOrDay(run.at!), hidden = checks.checking?.tool === tool || !!checks.failed?.[tool];
    const headAt = summaryAt ?? checks.all;
    const head = hidden || !headAt ? undefined : timeOrDay(headAt);
    return { words: SAID['signed-in'], ...(when === head ? {} : { when }), ...(run.end!.unconfirmed ? { why: UNCONFIRMED } : {}), need: false };
  }
  // The port's cell has nothing to copy: its command run in a terminal meets the same port; Copilot's shows its in-session command and gates Try again on `offers`.
  const failedEnd = run.end as FailedSigninEnd;
  const command = signInCommand(tool, cell.name!), why = [endWhy(tool, failedEnd), failedEnd.unconfirmed && UNCONFIRMED].filter(Boolean).join(' ') || undefined;
  const line = !command ? IN_SESSION[tool]?.retry?.(cell.name!) : undefined;
  return {
    words: endWords(tool, failedEnd), tone: 'warning', ...(why ? { why } : {}), ...(line ? { line } : {}),
    ...(command && !('portInUse' in failedEnd) ? { command } : {}),
    ...(command || offers ? { act: { label: 'Try again', ...(command ? { runs: command } : {}) } } : {}),
    heed: true, need: true,
  };
}
