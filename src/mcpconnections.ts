// Per-tool MCP results and actions shared by Connections, its comparison grid and the Library/tool detail.
// mcpsignin.ts owns eligibility, interpretation, copy identity and saved outcomes. Opening Connections or clicking Check asks
// main to check a tool. Only an explicit click starts a sign-in. The Library retains ownership of placement and its switches.
import { acting, rerender, state, toolWays } from './app.ts';
import { brandMark } from './brand.ts';
import { button, h, infoMark, wordToggle } from './dom.ts';
import { readFlag, writeFlag } from './flags.ts';
import { harnessIs, hashesOf } from './libraryrow.ts';
import { pagePlatform } from './machine.ts';
import { applyCopilotFallback, askedNow, canCheckSignin, cannotRun, cellCheckable, cellNow, cellTools, checkedNames, checkLine,
  columnUnconfirmed, IN_SESSION, inSessionWhy, launchBlockedTools, LOCAL_CARD, offersSignin, reportedAt, SAID, savedCellKey, signinColumns, signinKey, signinRows, signinsNeeded,
  signinStarted, snapshotVersion, syncSaved, UNCONFIRMED, type CellSays, type SigninChecks, type SigninRow } from './mcpsignin.ts';
import { dayAndTime, timeOrDay } from './model.ts';
import { copyButton } from './pages.ts';
import { reloadStep } from './reload.ts';
import type { HarnessId, HomeView } from './types.ts';
import { toolNames } from './words.ts';

/** Why every Check waits: the check under way, if one is. */
export const waitsFor = () => (state.mcpSignin.checking ? `Checking ${toolNames[state.mcpSignin.checking.tool]}…` : false);

/** Whether `tool`'s column can run Check in this home and platform right now (mcpsignin.ts canCheckSignin). */
const canCheck = (tool: HarnessId, home: HomeView, platform: string) =>
  canCheckSignin(tool, { mode: home.mode, platform, version: snapshotVersion(home, tool), checks: state.mcpSignin });
/** Saves compact per-home check outcomes to userData/app-settings.json (skipped for Practice). */
const persistSignin = (checks: SigninChecks) => {
  if (state.home?.mode !== 'fixture') void window.centralKnot.keepSignin?.(checks.home, checks.saved ?? []).catch(() => undefined);
};

// A window preference. Only a visit to Connections starts a batch, never a redraw or a timer.
const MANUAL_CHECKS = 'mcp-manual-checks';
let manual: boolean | undefined;
const automatic = () => !(manual ?? readFlag(MANUAL_CHECKS));
const canAutoCheck = (home: HomeView) => home.mode !== 'fixture' && home.sync.access.allowed;
let opened: { checks: SigninChecks; visit: number } | undefined;

export function checkOnOpenSwitch(home: HomeView) {
  if (!canAutoCheck(home)) return null;
  return wordToggle({ word: 'Check on open', id: 'signin-auto', on: automatic(),
    label: 'Check on open. Skip results from the last 15 minutes. Checks can contact servers or start local processes.',
    onchange: on => { manual = !on; writeFlag(MANUAL_CHECKS, manual); rerender(); } });
}

/** Called after layout so a visit can draw first. A quick move away cancels any remaining automatic checks. */
export function checkOnOpen() {
  const { mcpSignin: checks, home, visit } = state;
  if (state.page !== 'mcpsignin' || !home || !canAutoCheck(home) || !automatic() || checks.checking || acting()
    || (opened?.checks === checks && opened.visit === visit) || !document.getElementById('mcpsignin-scroll')) return;
  opened = { checks, visit };
  queueMicrotask(() => {
    if (state.mcpSignin === checks) void checkColumns(home.mcp.tools, false, visit);
  });
}

const recent = (at: number) => Date.now() >= at && Date.now() - at < 15 * 60_000;
// A rejected request has no column time. Only suppress a retry of that same set of copies.
const missed = new WeakMap<SigninChecks, Partial<Record<HarnessId, { asked: string; at: number }>>>();
function needsCheck(home: HomeView, checks: SigninChecks, tool: HarnessId, rows: SigninRow[]) {
  if (!home.mcp.tools.includes(tool) || home.mcp.unread?.includes(tool) || cannotRun(checks, home, tool)) return false;
  const failure = missed.get(checks)?.[tool];
  if (failure && recent(failure.at) && failure.asked === JSON.stringify([snapshotVersion(home, tool), askedNow(home, tool)])) return false;
  return rows.some(row => {
    const cell = row.cells[tool];
    if (!cell || cell.off || !cellCheckable(tool, row)) return false;
    const at = reportedAt(checks, tool, row);
    return !at || !recent(Date.parse(at));
  });
}

/**
 * Checks each of `tools` in turn. One check runs at a time: while one does, every Check is off (waitsFor). Each answer is kept in
 * the checks of the home it was asked in, for the cells it was asked about that are unchanged when it comes (mcpsignin.ts
 * followView), so one that comes back after another home was opened is shown nowhere, and the rest of a Check all is not run.
 * While a sign-in is active, Copilot CLI's turn is skipped without error so other tools still run and the partial batch is not
 * stamped whole. A check that couldn't be run says why in an alert band above the table (`#signin-failed-<tool>`). `whole`:
 * Check all, whose end, every column answered or said why it couldn't run, is the time beside it (SigninChecks all).
 */
export async function checkColumns(tools: HarnessId[], whole = false, visit?: number) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent);
  if (checks.checking) return;
  const ran = new Set<HarnessId>();
  let allComplete = true;
  for (const tool of tools) {
    if (state.mcpSignin !== checks || !state.home) return;
    if (visit !== undefined && (state.page !== 'mcpsignin' || state.visit !== visit || !automatic() || !canAutoCheck(state.home))) return;
    if (!canCheck(tool, state.home, platform)) continue;
    const rows = signinRows(state.home), blocked = launchBlockedTools(state.home, rows);
    if (blocked[tool]) { delete checks.all; allComplete = false; continue; }
    if (tool === 'copilot-cli' && signingIn()) { allComplete = false; continue; }
    if (visit !== undefined && !needsCheck(state.home, checks, tool, rows)) continue;
    ran.add(tool);
    const names = checkedNames(state.home, tool);
    // Some tools list disabled servers too. Remember which were off at check time, excluding names enabled on another row.
    const activeNames = new Set(rows.flatMap(row => {
      const cell = row.cells[tool];
      return cell && !cell.off && !cell.pluginDisagrees && cell.name ? [cell.name] : [];
    }));
    const off = rows.flatMap(row => {
      const cell = row.cells[tool];
      return cell?.off && !cell.pluginDisagrees && cell.name && !activeNames.has(cell.name) ? [cell.name] : [];
    });
    const version = tool === 'copilot-cli' ? snapshotVersion(state.home, 'copilot-cli') : undefined;
    const checking: NonNullable<SigninChecks['checking']> = checks.checking = { tool, asked: askedNow(state.home, tool), ...(version ? { version } : {}) }, began = new Date().toISOString();
    const asked = JSON.stringify([snapshotVersion(state.home, tool), checking.asked]);
    rerender();
    let caught: string | undefined;
    const answer = await window.centralKnot.checkSignin(tool, checks.home, names, off).catch((error: unknown) => {
      caught = String(error instanceof Error ? error.message : error);
      return null;
    });
    if (state.mcpSignin !== checks) return;
    if (!answer && !checking.stale) {
      const failures = missed.get(checks) ?? {};
      failures[tool] = { at: Date.now(), asked };
      missed.set(checks, failures);
    } else delete missed.get(checks)?.[tool];
    if (checking.stale) allComplete = false;
    else if (caught !== undefined) {
      allComplete = false;
      delete checks.all;
      delete checks.columns[tool];
      (checks.failed ??= {})[tool] = caught;
      if (tool === 'copilot-cli') checks.copilotVersion = checking.version;
      if (checks.saved?.length && checking.asked.length) {
        const before = checks.saved.length;
        const copilotVer = checks.copilotVersion ?? checking.version;
        const dropped = new Set(checking.asked.flatMap(copy => { const k = savedCellKey(tool, copy, copilotVer); return k ? [k] : []; }));
        checks.saved = checks.saved.filter(rec => rec.tool !== tool || !dropped.has(rec.serverKey));
        if (checks.saved.length !== before) persistSignin(checks);
      }
    } else if (answer) {
      const at = new Date().toISOString();
      if (tool === 'copilot-cli' && 'fallback' in answer) {
        applyCopilotFallback(checks, answer, at, began, checking.version);
        persistSignin(checks);
      } else {
        checks.columns[tool] = { at, began, answer, asked: checking.asked, ...(checking.version ? { version: checking.version } : {}) };
        delete checks.failed?.[tool];
        if ('failed' in answer || 'unreadable' in answer) delete checks.all;
        if (state.home && syncSaved(checks, state.home, tool)) persistSignin(checks);
      }
    } else allComplete = false;
    if (checks.checking === checking) checks.checking = undefined;
    rerender();
  }
  if (whole && ran.size && allComplete && state.mcpSignin === checks && state.home) {
    // A refresh may have introduced a new tool, edited an earlier copy, or exposed a launch problem.
    const home = state.home, { checked, launchBlocked } = signinColumns(home, signinRows(home, true), checks, platform);
    const covered = checked.every(tool => !launchBlocked[tool] && ran.has(tool)
      && askedNow(home, tool).every(key => checks.columns[tool]?.asked.includes(key)));
    if (covered) checks.all = new Date().toISOString();
    else delete checks.all;
    rerender();
  }
}

/** Why every Sign in waits: one is under way (one at a time: mcpsigninrun.ts startSignin). */
export const signingIn = () => (Object.values(state.mcpSignin.signins ?? {}).some(run => !run.end) ? 'Another sign-in is waiting: finish or stop it first' : false);
/**
 * Starts `tool`'s own sign-in for `row`'s server (main.ts mcp-signin:start → mcpsigninrun.ts startSignin, given the row and the
 * copy the cell shows, never a name, command or path) and keeps it, with how it ended and when, in the checks of the home it was
 * started in (mcpsignin.ts SigninRun). For Copilot CLI, any stale fallback (Refresh or version change) and any completion across a
 * version change are discarded once ended, while a non-fallback completion survives a same-version Refresh; a fresh Copilot
 * protocol/scope fallback replaces the column in one render.
 */
async function signIn(tool: HarnessId, row: SigninRow) {
  const checks = state.mcpSignin;
  if (signingIn() || state.mcpSignin.checking?.tool === 'copilot-cli') return;
  const version = tool === 'copilot-cli' && state.home ? snapshotVersion(state.home, 'copilot-cli') : undefined;
  const began = new Date().toISOString();
  const run = signinStarted(checks, tool, row, version);
  rerender();
  const end = await window.centralKnot.startSignin(tool, checks.home, row.id, run.copy)
    .catch((error: unknown) => ({ notStarted: String(error instanceof Error ? error.message : error) }));
  run.end = end;
  run.at = new Date().toISOString();
  if (state.mcpSignin !== checks) return;
  if (tool === 'copilot-cli' && ('fallback' in end ? run.stale : run.stale === 'version')) {
    if (checks.signins?.[signinKey(tool, row.id)] === run) delete checks.signins[signinKey(tool, row.id)];
  } else if (tool === 'copilot-cli' && 'fallback' in end) {
    applyCopilotFallback(checks, end, run.at, began, run.version);
    persistSignin(checks);
  } else if (state.home && 'signedIn' in end && syncSaved(checks, state.home, tool)) {
    persistSignin(checks);
  }
  rerender();
}

/** Sign in or Try again, which starts the tool's own sign-in, or Stop: a cell's sign-in button (mcpsignin.ts CellSays act). */
export function actButton(tool: HarnessId, row: SigninRow, act: NonNullable<CellSays['act']>, id: string, prominent = false, open?: () => void) {
  const stop = act.label === 'Stop', server = row.cells[tool]?.name ?? row.name;
  const busy = signingIn() || (state.mcpSignin.checking?.tool === 'copilot-cli' ? 'Waiting for Copilot CLI check to finish' : false);
  return button({ size: prominent ? 'small' : 'micro', variant: prominent && !stop ? 'primary' : 'outline', label: act.label,
    name: stop ? 'Stop the sign-in' : act.runs ? `${act.label}: ${act.runs}` : `${act.label}: ${toolNames[tool]} sign-in for ${server}`,
    id, disabled: stop ? false : busy,
    attrs: { title: stop ? 'Ends the sign-in. If its page in your browser closed before you finished, Stop, then Try again.'
      : act.runs ? `Runs ${act.runs}; the sign-in opens in your browser` : `Starts ${toolNames[tool]} in the background and opens the sign-in page in your browser` },
    onclick: () => {
      if (stop) void window.centralKnot.stopSignin(state.mcpSignin.home);
      else { open?.(); void signIn(tool, row); }
    } });
}

export function checkScope(checked: HarnessId[]) {
  if (!checked.length) return null;
  const codex = checked.includes('codex-cli') ? 'Codex only reports sign-in.' : '';
  if (codex && checked.length === 1) return 'Check asks Codex about sign-in for all its enabled servers. The connection is untested.';
  return ['Each check covers a tool’s enabled servers and may contact them or start local processes.', codex].filter(Boolean).join(' ');
}

/** Stop stays reachable if another server is opened, the tool is removed, or a filter hides the running row. */
export function hiddenSignin(home: HomeView, rows: SigninRow[], visible: SigninRow[]) {
  const waiting = Object.values(state.mcpSignin.signins ?? {}).find(run => !run.end);
  if (!waiting || (home.mcp.tools.includes(waiting.tool) && visible.some(row => row.id === waiting.row))) return null;
  const name = rows.find(row => row.id === waiting.row)?.name;
  return h('div.band', { role: 'status' },
    h('span.band-text', {}, `Signing in${name ? ` to ${name}` : ''} in ${toolNames[waiting.tool]}…`),
    button({ label: 'Stop', id: 'connection-stop', onclick: () => void window.centralKnot.stopSignin(state.mcpSignin.home) }));
}

/** One place to look up the running tools' reload commands. A successful change also shows its own advice in outcomeBand. */
export function reloadHelp(home: HomeView, rows: SigninRow[]) {
  const ways = toolWays();
  const steps = home.mcp.tools.filter(tool => rows.some(row => row.cells[tool] && !row.cells[tool]!.off))
    .map(tool => reloadStep(tool, 'mcp', ways[tool]).text).filter(Boolean);
  return steps.length ? infoMark('connections-reload', 'how to reload MCP servers', steps, { face: 'How to reload', look: 'connection-help' }) : null;
}

// Only an unambiguous single pending action is offered directly on the feed. Opening the
// Connections list is always possible, even on a platform where the user must act in a session.
export function pendingServer(home: HomeView, open: () => void) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent);
  const rows = signinRows(home), { checked } = signinColumns(home, rows, checks, platform);
  for (const row of rows) for (const tool of cellTools(checks, row)) {
    const offer = offersSignin(tool, home.mode === 'actual' && home.sync.access.allowed, platform, { version: snapshotVersion(home, tool), checks });
    const says = cellNow(checks, tool, row, offer, checked.includes(tool), undefined, platform);
    if (says.need) return { name: row.name, tool, act: says.act && actButton(tool, row, says.act, 'events-signin-action', true, open) };
  }
}

/** One set of tool-wide commands per render, even when the visible list is filtered down to one server. */
export function connectionLines(home: HomeView, rows: SigninRow[]) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent);
  const { checked, runs, launchBlocked } = signinColumns(home, rows, checks, platform);
  const tools = new Map(home.mcp.tools.map(tool => {
    const checkable = checked.includes(tool);
    const offer = offersSignin(tool, home.mode === 'actual' && home.sync.access.allowed, platform, { version: snapshotVersion(home, tool), checks });
    const scope = tool === 'codex-cli' ? 'Codex reports sign-in only. The connection is untested.'
      : tool === 'copilot-cli' ? 'Check all eligible remote servers in Copilot CLI.' : `Check all enabled MCP servers in ${toolNames[tool]}.`;
    const effect = runs.includes(tool) && checkLine(rows, [tool], snapshotVersion(home, 'opencode-cli'));
    const why = inSessionWhy(tool, { home, platform, checks });
    return [tool, { checkable, offer, title: launchBlocked[tool] ?? (effect ? `${scope} ${effect}` : scope), why, launchBlocked: launchBlocked[tool] }];
  }));

  function result(row: SigninRow, tool: HarnessId) {
    const { checkable, offer, title, why, launchBlocked: blockedTool } = tools.get(tool)!;
    const cell = row.cells[tool], id = `${tool}-${row.id}`;
    const says = cellNow(checks, tool, row, offer, checkable, undefined, platform);
    const stopping = says.act?.label === 'Stop';
    const eligible = !!cell && !cell.off && !cell.ambiguous && !cell.pluginDisagrees && !cell.launchProblem && !stopping;
    const session = eligible && (!checkable || !cellCheckable(tool, row));
    const local = session && (cell.transport ?? row.transport) === 'stdio';
    const canAsk = eligible && !session && cell.name !== undefined;
    const at = eligible && checkable ? reportedAt(checks, tool, row) : undefined;
    const unlisted = eligible && !session && !cell.name && (says.words === 'Not checked' || says.words === 'Not reported');
    const words = local ? 'Local' : session ? 'Check in a session' : unlisted ? 'Not listed separately' : says.words;
    // A retry may deliberately withhold Copy (OpenCode would hit the same occupied port).
    const command = says.command ?? (says.act?.label === 'Sign in' ? says.act.runs : undefined);
    const manual = !says.act && (session || says.need) && tool === 'copilot-cli' && !local
      ? IN_SESSION[tool]?.retry?.(cell?.name ?? row.name) : undefined;
    const unconfirmed = canAsk && columnUnconfirmed(checks, tool) && says.why !== UNCONFIRMED;
    const reason = says.heed ? says.why : undefined;
    const note = says.note ?? reason ?? (local ? `${LOCAL_CARD} Central Knot doesn’t check this server here.`
      : session ? why ?? (!manual && cell ? IN_SESSION[tool]?.hover(cell.name ?? row.name) : undefined)
      : !eligible ? undefined
      : unlisted ? undefined
      : words === SAID.connected ? 'Server answered'
      : words === SAID['signed-in'] || (tool === 'codex-cli' && words === SAID['no-sign-in']) ? 'Connection untested'
      : words === 'Not checked' && checks.columns[tool] ? 'Entry new or changed since last check'
      : says.title);
    const tone = unlisted ? '.tone-muted' : says.heed ? '.tone-warning' : Object.values(SAID).includes(words) ? '.tone-success'
      : says.tone === 'muted' || words === 'Can’t tell' ? '.tone-muted' : '';
    const waiting = checks.checking?.tool === tool;
    const label = `${at ? 'Recheck' : 'Check'} ${toolNames[tool]}`;
    return [
      h('div.connection-result', { id: `connection-result-${id}` },
        h(`strong${tone}`, {}, words),
        at ? h('time', { datetime: at, title: dayAndTime(at) }, timeOrDay(at)) : null,
        says.why && note !== says.why ? infoMark(`connection-why-${id}`, `What ${toolNames[tool]} said`, says.why) : null,
        unconfirmed ? infoMark(`connection-unconfirmed-${id}`, 'Copilot CLI’s last check', UNCONFIRMED) : null,
        note ? h('span.connection-note', {}, note) : null,
        says.line || manual ? h('code.connection-note', {}, says.line ?? manual) : null,
        says.command ? h('code.connection-note', {}, says.command) : null),
      h('div.connection-actions', {},
        command ? copyButton(command, command, `connection-copy-${id}`, says.act ? 'Copy command' : 'Copy', 'Copied: run it in a terminal') : null,
        says.act ? actButton(tool, row, says.act, `connection-act-${id}`, true) : null,
        canAsk ? button({ label: waiting ? 'Checking…' : label, size: 'small', name: `${label} for ${row.name}. ${title}`,
          id: `connection-check-${id}`, attrs: { title }, disabled: waitsFor() || (tool === 'copilot-cli' && signingIn()) || blockedTool || false,
          onclick: () => void checkColumns([tool]) }) : null),
    ];
  }

  return (row: SigninRow, placement?: (tool: HarnessId) => HTMLElement | null) => {
    const present = cellTools(checks, row);
    const first = state.page === 'harnesses' && state.harness;
    const priority = first && home.mcp.tools.includes(first) ? [first] : row.incomplete;
    const order = priority ? [...priority, ...home.mcp.tools.filter(tool => !priority.includes(tool))] : home.mcp.tools;
    const fact = !row.plugin && home.mcp.items.find(item => item.key === row.id);
    return h('div.connection-list', {}, order.map(tool => {
      const controls = placement?.(tool);
      const fileUnread = !!home.mcp.unread?.includes(tool);
      const entryUnseen = !fileUnread && fact && fact.namedIn?.includes(tool) ? fact.unseen?.[tool] : undefined;
      const otherUnseen = !entryUnseen && fact ? fact.unseen?.[tool] : undefined;
      if (!present.includes(tool) && !entryUnseen && !controls) return null;
      const absent = fileUnread || otherUnseen ? 'Unreadable' : fact && fact.except.includes(tool) ? 'Excluded' : 'No entry';
      const cell = row.cells[tool];
      const through = fact && !fact.copies[tool] && fact.plugin?.[tool];
      const stored = home.mcp.library[row.id], excluded = stored?.except.includes(tool);
      const copy = fact && stored && !stored.deleted && (excluded || !stored.on)
        ? harnessIs({ ...fact, hashes: hashesOf(fact.copies) }, stored, tool) : undefined;
      const configured = !cell ? undefined : through ? `Via ${through.plugin} · ${through.marketplace}`
        : row.plugin ? 'Via plugin' : copy === 'leaving' ? 'Removal pending' : copy === 'own-copy' ? (excluded ? 'Excluded · Own copy' : 'Own copy')
        : excluded ? 'Excluded · Entry present' : cell.off ? 'Configured' : undefined;
      const hint = !placement && entryUnseen && fact && fact.incomplete?.includes(tool) ? ` Fix or remove it in ${toolNames[tool]}’s settings file.` : '';
      return h('div.connection-line', { 'data-tool': tool },
        h('div.connection-tool', {}, brandMark(tool, 15), toolNames[tool],
          configured ? h('span.connection-note', {}, configured) : null),
        ...(present.includes(tool) ? result(row, tool)
          : entryUnseen ? [h('div.connection-result', { id: `connection-result-${tool}-${row.id}` }, h('strong.tone-warning', {}, 'Not taken in'), h('span.connection-note', {}, `${entryUnseen}${hint}`)), h('div.connection-actions', {})]
          : [h('span.connection-absent', {}, absent)]),
        controls);
    }));
  };
}

/** Library and tool tabs share the same results, check scope and actions without leaving their opened row. */
let expanded: { checks: SigninChecks; visit: number; key: string } | undefined;
export function inlineConnections(key: string) {
  const home = state.home;
  if (!home) return null;
  const rows = signinRows(home, true), row = rows.find(each => each.id === key);
  const checks = state.mcpSignin, visit = state.visit;
  if (!row || !cellTools(checks, row).length) return hiddenSignin(home, rows, []);
  const open = expanded?.checks === checks && expanded.visit === visit && expanded.key === key;
  const { runs, checked } = signinColumns(home, rows, checks, pagePlatform(navigator.userAgent));
  const pending = signinsNeeded([row], checks, runs, checked);
  const label = pending ? `Connections · ${pending.words}` : 'Connections';
  return h('div.connection-inline', {},
    button({ id: `connections-${key}`, variant: 'link', size: 'small', label, icon: 'plug',
      name: `${label} for ${row.name}`, attrs: { 'aria-expanded': String(open) },
      onclick: () => { expanded = open ? undefined : { checks, visit, key }; rerender(); } }),
    hiddenSignin(home, rows, open ? [row] : []),
    open ? h('div', {}, h('div.connection-scope', {}, checkScope(checked), reloadHelp(home, [row])),
      cellTools(checks, row).map(tool => checks.failed?.[tool]
        ? h('p.tone-warning', { role: 'alert' }, `${toolNames[tool]} check failed. ${checks.failed[tool]}`) : null),
      connectionLines(home, rows)(row)) : null);
}
