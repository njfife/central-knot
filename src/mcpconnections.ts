// Per-tool MCP results and actions shared by Connections, its comparison grid and the Library/tool detail.
// mcpsignin.ts owns eligibility, interpretation, copy identity and saved outcomes. Only a click here asks
// main to check a tool or start a sign-in. The Library retains ownership of placement and its switches.
import { rerender, state, toolWays } from './app.ts';
import { brandMark } from './brand.ts';
import { button, h, infoMark } from './dom.ts';
import { pagePlatform } from './machine.ts';
import { applyCopilotFallback, askedNow, canCheckSignin, cellCheckable, cellNow, cellTools, checkedNames, checkLine,
  columnUnconfirmed, IN_SESSION, inSessionWhy, offersSignin, reportedAt, SAID, signinColumns, signinKey, signinRows, signinsNeeded,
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

/**
 * Checks each of `tools` in turn. One check runs at a time: while one does, every Check is off (waitsFor). Each answer is kept in
 * the checks of the home it was asked in, for the cells it was asked about that are unchanged when it comes (mcpsignin.ts
 * followView), so one that comes back after another home was opened is shown nowhere, and the rest of a Check all is not run.
 * While a sign-in is active, Copilot CLI's turn is skipped without error so other tools still run and the partial batch is not
 * stamped whole. A check that couldn't be run says why in an alert band above the table (`#signin-failed-<tool>`). `whole`:
 * Check all, whose end, every column answered or said why it couldn't run, is the time beside it (SigninChecks all).
 */
export async function checkColumns(tools: HarnessId[], whole = false) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent);
  if (checks.checking) return;
  let ran = false, allComplete = true;
  for (const tool of tools) {
    if (state.mcpSignin !== checks || !state.home) return;
    if (!canCheck(tool, state.home, platform)) continue;
    if (tool === 'copilot-cli' && signingIn()) { allComplete = false; continue; }
    ran = true;
    const names = checkedNames(state.home, tool);
    const version = tool === 'copilot-cli' ? snapshotVersion(state.home, 'copilot-cli') : undefined;
    const checking: NonNullable<SigninChecks['checking']> = checks.checking = { tool, asked: askedNow(state.home, tool), ...(version ? { version } : {}) }, began = new Date().toISOString();
    rerender();
    let caught: string | undefined;
    const answer = await window.centralKnot.checkSignin(tool, checks.home, names).catch((error: unknown) => {
      caught = String(error instanceof Error ? error.message : error);
      return null;
    });
    if (state.mcpSignin !== checks) return;
    if (checking.stale) allComplete = false;
    else if (caught !== undefined) {
      (checks.failed ??= {})[tool] = caught;
      if (tool === 'copilot-cli') checks.copilotVersion = checking.version;
    } else if (answer) {
      const at = new Date().toISOString();
      if (tool === 'copilot-cli' && 'fallback' in answer) {
        applyCopilotFallback(checks, answer, at, began, checking.version);
        persistSignin(checks);
      } else {
        checks.columns[tool] = { at, began, answer, asked: checking.asked, ...(checking.version ? { version: checking.version } : {}) };
        delete checks.failed?.[tool];
        if (state.home && 'servers' in answer && syncSaved(checks, state.home, tool)) persistSignin(checks);
      }
    } else allComplete = false;
    if (checks.checking === checking) checks.checking = undefined;
    rerender();
  }
  if (whole && ran && allComplete && state.mcpSignin === checks) { checks.all = new Date().toISOString(); rerender(); }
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
export function actButton(tool: HarnessId, row: SigninRow, act: NonNullable<CellSays['act']>, id: string, prominent = false) {
  const stop = act.label === 'Stop', server = row.cells[tool]?.name ?? row.name;
  const busy = signingIn() || (state.mcpSignin.checking?.tool === 'copilot-cli' ? 'Waiting for Copilot CLI check to finish' : false);
  return button({ size: prominent ? 'small' : 'micro', variant: prominent && !stop ? 'primary' : 'outline', label: act.label,
    name: stop ? 'Stop the sign-in' : act.runs ? `${act.label}: ${act.runs}` : `${act.label}: ${toolNames[tool]} sign-in for ${server}`,
    id, disabled: stop ? false : busy,
    attrs: { title: stop ? 'Ends the sign-in. If its page in your browser closed before you finished, Stop, then Try again.'
      : act.runs ? `Runs ${act.runs}; the sign-in opens in your browser` : `Starts ${toolNames[tool]} in the background and opens the sign-in page in your browser` },
    onclick: () => void (stop ? window.centralKnot.stopSignin(state.mcpSignin.home) : signIn(tool, row)) });
}

export function checkScope(home: HomeView) {
  const codex = home.mcp.tools.includes('codex-cli') ? ' Codex only reports sign-in.' : '';
  return `Each check covers a tool’s enabled servers and may contact them or start local processes.${codex}`;
}

/** One set of tool-wide commands per render, even when the visible list is filtered down to one server. */
export function connectionLines(home: HomeView, rows: SigninRow[]) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent), ways = toolWays();
  const { checked, runs } = signinColumns(home, rows, checks, platform);
  const tools = new Map(home.mcp.tools.map(tool => {
    const checkable = checked.includes(tool);
    const offer = offersSignin(tool, home.mode === 'actual' && home.sync.access.allowed, platform, { version: snapshotVersion(home, tool), checks });
    const scope = tool === 'codex-cli' ? 'Codex reports sign-in only. The connection is untested.'
      : tool === 'copilot-cli' ? 'Check all eligible remote servers in Copilot CLI.' : `Check all enabled MCP servers in ${toolNames[tool]}.`;
    const effect = runs.includes(tool) && checkLine(rows, [tool], snapshotVersion(home, 'opencode-cli'));
    const why = inSessionWhy(tool, { home, platform, checks });
    return [tool, { checkable, offer, title: effect ? `${scope} ${effect}` : scope, why, reload: reloadStep(tool, 'mcp', ways[tool]) }];
  }));

  function result(row: SigninRow, tool: HarnessId) {
    const { checkable, offer, title, why, reload } = tools.get(tool)!;
    const cell = row.cells[tool], id = `${tool}-${row.id}`;
    const says = cellNow(checks, tool, row, offer, checkable, undefined, platform);
    const stopping = says.act?.label === 'Stop';
    const eligible = !!cell && !cell.off && !cell.ambiguous && !stopping;
    const session = eligible && (!checkable || !cellCheckable(tool, row));
    const canAsk = eligible && !session && cell.name !== undefined;
    const at = eligible && checkable ? reportedAt(checks, tool, row) : undefined;
    const words = session ? 'Check in a session' : eligible && !cell.name && !says.heed ? 'Not reported' : says.words;
    const command = says.command ?? says.act?.runs;
    const manual = !says.act && (session || says.need) && tool === 'copilot-cli' && (cell?.transport ?? row.transport) !== 'stdio'
      ? IN_SESSION[tool]?.retry?.(cell?.name ?? row.name) : undefined;
    const unconfirmed = checkable && columnUnconfirmed(checks, tool) && says.why !== UNCONFIRMED;
    const note = says.note ?? (session ? why
      : !eligible ? undefined
      : !cell.name ? `${toolNames[tool]} doesn’t list plugin servers separately.`
      : words === SAID.connected ? 'Server answered'
      : words === SAID['signed-in'] || (tool === 'codex-cli' && words === SAID['no-sign-in']) ? 'Connection untested'
      : words === 'Not checked' && checks.columns[tool] ? 'Entry new or changed since last check'
      : says.title);
    const tone = says.heed ? '.tone-warning' : Object.values(SAID).includes(words) ? '.tone-success' : '';
    const waiting = checks.checking?.tool === tool;
    const label = `${at ? 'Recheck' : 'Check'} ${toolNames[tool]}`;
    return [
      h('div.connection-result', { id: `connection-result-${id}`, role: 'status' },
        h(`strong${tone}`, {}, words),
        at ? h('time', { datetime: at, title: dayAndTime(at) }, timeOrDay(at)) : null,
        says.why ? infoMark(`connection-why-${id}`, `What ${toolNames[tool]} said`, says.why) : null,
        unconfirmed ? infoMark(`connection-unconfirmed-${id}`, 'Copilot CLI’s last check', UNCONFIRMED) : null,
        note ? h('span.connection-note', {}, note) : null,
        says.line || manual ? h('code.connection-note', {}, says.line ?? manual) : null,
        command && !says.act ? h('code.connection-note', {}, command) : null),
      h('div.connection-actions', {},
        command ? copyButton(command, command, `connection-copy-${id}`, says.act ? undefined : 'Copy', 'Copied: run it in a terminal') : null,
        says.act ? actButton(tool, row, says.act, `connection-act-${id}`, true) : null,
        canAsk ? button({ label: waiting ? 'Checking…' : label, size: 'small', name: `${label} for ${row.name}. ${title}`,
          id: `connection-check-${id}`, attrs: { title }, disabled: waitsFor() || (tool === 'copilot-cli' && signingIn()),
          onclick: () => void checkColumns([tool]) }) : null,
        eligible && reload.text ? infoMark(`connection-reload-${id}`, `How to reload ${toolNames[tool]}`, reload.text, { face: 'How to reload', look: 'connection-help' }) : null),
    ];
  }

  return (row: SigninRow, placement?: (tool: HarnessId) => HTMLElement | null) => {
    const present = cellTools(checks, row);
    const first = state.page === 'harnesses' && state.harness;
    const order = first && home.mcp.tools.includes(first) ? [first, ...home.mcp.tools.filter(tool => tool !== first)] : home.mcp.tools;
    const fact = !row.plugin && home.mcp.items.find(item => item.key === row.id);
    return h('div.connection-list', {}, order.map(tool => {
      const controls = placement?.(tool);
      if (!present.includes(tool) && !controls) return null;
      const absent = fact && fact.unseen?.[tool] ? 'Unreadable' : fact && fact.except.includes(tool) ? 'Excluded' : 'No entry';
      const cell = row.cells[tool];
      const through = fact && !fact.copies[tool] && fact.plugin?.[tool];
      const configured = !cell ? undefined : through ? `Via ${through.plugin} · ${through.marketplace}`
        : row.plugin ? 'Via plugin' : fact && fact.except.includes(tool) ? 'Excluded · Own copy' : cell.off ? 'Configured' : undefined;
      return h('div.connection-line', { 'data-tool': tool },
        h('div.connection-tool', {}, brandMark(tool, 15), toolNames[tool],
          configured ? h('span.connection-note', {}, configured) : null),
        ...(present.includes(tool) ? result(row, tool) : [h('span.connection-absent', {}, absent)]),
        controls);
    }));
  };
}

/** Library and tool tabs share the same results, check scope and actions without leaving their opened row. */
let expanded: { checks: SigninChecks; visit: number; key: string } | undefined;
export function inlineConnections(key: string) {
  const home = state.home;
  if (!home) return null;
  const rows = signinRows(home), row = rows.find(each => each.id === key);
  if (!row) return null;
  const checks = state.mcpSignin, visit = state.visit;
  const open = expanded?.checks === checks && expanded.visit === visit && expanded.key === key;
  const { runs, checked } = signinColumns(home, rows, checks, pagePlatform(navigator.userAgent));
  const pending = signinsNeeded([row], checks, runs, checked);
  const label = pending ? `Connections · ${pending.words}` : 'Connections';
  return h('div.connection-inline', {},
    button({ id: `connections-${key}`, variant: 'link', size: 'small', label, icon: 'plug',
      name: `${label} for ${row.name}`, attrs: { 'aria-expanded': String(open) },
      onclick: () => { expanded = open ? undefined : { checks, visit, key }; rerender(); } }),
    open ? h('div', {}, h('p.connection-scope', {}, checkScope(home)),
      cellTools(checks, row).map(tool => checks.failed?.[tool]
        ? h('p.tone-warning', { role: 'alert' }, `${toolNames[tool]} check failed. ${checks.failed[tool]}`) : null),
      connectionLines(home, rows)(row)) : null);
}
