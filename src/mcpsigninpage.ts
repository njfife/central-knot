// The MCP sign-in page (MAP.md, "MCP sign-in"): a row per MCP server some managed tool has, a column per such tool, each cell what
// that tool's own command said of the server at its column's last Check. Nothing runs when the page opens: Check runs one tool's
// command (main.ts mcp-signin:check → mcpsigninrun.ts checkSignin), Check all runs the columns one after another, one check at a
// time, beside it a (?) holding what a check does on this computer and Connected's note (mcpsignin.ts checkLine, connectedCard) and how many cells need a sign-in now
// (signinsNeeded), which pressed shows only the rows with a sign-in in hand until Show all (toggleNeeded, rowGroups); a cell that
// needs a sign-in offers that tool's own command to copy, or, where its cell offers that tool's sign-in (mcpsignin.ts offersSignin),
// Sign in (signIn), with Stop while it waits; nothing else is started. The servers that run on this computer alone fold under Local
// servers (N), below the others in the same table (rowGroups, localFold). Each server (your own or a plugin's) gets the file mark
// after its name, opening its entry in a full-width row under it (signinFiles → filepanel.ts itemFile, filepanel.ts placePanel). What each check
// and sign-in said lives in app.ts state.mcpSignin for the home it was made in, with compact per-copy outcomes persisted in
// userData/app-settings.json (skipped for Practice; never under `.central-knot/`). The rows keep the places they had when he came to the page (inPlace). The rows, the
// columns, which cells a check holds for, the cells' words, which cells a row has (cellTools), which rows are local or have a
// sign-in in hand, the count, each column's tooltip time and unconfirmed-session state (columnCheckedAt, columnUnconfirmed,
// summaryCheckedAt), the line, the cards and the commands are mcpsignin.ts's; what the page shows of its rows (rowsShown), the
// controls', `MCP server`, a head's `In a session`, Local under an unfolded name, `Local servers`, `0 left to sign in` or `No known sign-ins needed` (neededDone), the marks'
// labels (including quiet `Local` buttons and pairing `okMark` with `whyMark` when a signed-in cell carries `why`), a check's refusal band and the empty state
// are this file's. The sidebar's count is the page's (mcpsignin.ts neededInHome).
import { pinnedRows, rerender, state } from './app.ts';
import { brandMark } from './brand.ts';
import { afterLayout, button, emptyState, fold, h, icon, infoMark } from './dom.ts';
import { itemFile, pagePlace, placePanel, type FileMark } from './filepanel.ts';
import { pin } from './itemrow.ts';
import { applyCopilotFallback, askedNow, canCheckSignin, cellNow, cellTools, checkedNames, checkLine, columnCheckedAt, columnUnconfirmed, connectedCard, grouped, IN_SESSION, inSessionWhy, isLocalRow, LOCAL_CARD, offersSignin,
  needsUnknown, rowNeedsSignin, SAID, signinColumns, signinKey, signinRows, signinsNeeded, signinStarted, snapshotVersion, summaryCheckedAt, syncSaved, UNCONFIRMED, type CellSays, type SigninChecks, type SigninRow } from './mcpsignin.ts';
import { pagePlatform } from './machine.ts';
import { outcomeBand, pluginTag } from './matrix.ts';
import { plural, timeOrDay } from './model.ts';
import { copyButton, noToolsState, notRead } from './pages.ts';
import { toolList, toolNames } from './words.ts';
import type { HarnessId, HomeView } from './types.ts';

/** Why every Check waits: the check under way, if one is. */
const waitsFor = () => (state.mcpSignin.checking ? `Checking ${toolNames[state.mcpSignin.checking.tool]}…` : false);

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
async function checkColumns(tools: HarnessId[], whole = false) {
  const checks = state.mcpSignin, platform = pagePlatform(navigator.userAgent);
  let ran = false, allComplete = true;
  for (const tool of tools) {
    if (state.mcpSignin !== checks || !state.home) return;
    if (!canCheck(tool, state.home, platform)) continue;
    if (tool === 'copilot-cli' && signingIn()) { allComplete = false; continue; }
    ran = true;
    const names = checkedNames(state.home, tool);
    // Some list commands need even disabled names for parsing. Preserve the request-time switch state.
    const off = signinRows(state.home).flatMap(row => {
      const cell = row.cells[tool];
      return cell?.off && cell.name ? [cell.name] : [];
    });
    const version = tool === 'copilot-cli' ? snapshotVersion(state.home, 'copilot-cli') : undefined;
    const checking: NonNullable<typeof checks.checking> = checks.checking = { tool, asked: askedNow(state.home, tool), ...(version ? { version } : {}) }, began = new Date().toISOString();
    rerender();
    let caught: string | undefined;
    const answer = await window.centralKnot.checkSignin(tool, checks.home, names, off).catch((error: unknown) => {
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
const signingIn = () => (Object.values(state.mcpSignin.signins ?? {}).some(run => !run.end) ? 'Another sign-in is waiting: finish or stop it first' : false);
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

/**
 * The rows where they were when he came to the page, those that need him first then (mcpsignin.ts grouped): a check moves none,
 * so the row under the pointer stays and each Copy stays its own row's. Held as the Library holds a clicked row (itemrow.ts
 * Pinned), let go on Refresh, on another page and when a home opens (app.ts accept); a row that arrives meanwhile goes after them.
 */
function inPlace(rows: SigninRow[], checkable: readonly HarnessId[]): SigninRow[] {
  const pins = pinnedRows<number>('mcpsignin');
  const shown = rowsShownNow();
  const now = shown.reseedAlpha ? (shown.reseedAlpha = false, pins.rows.clear(), [...rows]) : grouped(rows, state.mcpSignin, checkable);
  // A pin's `group` holds the row's place here (this list has no headings): the next free one, so a row new since goes last.
  for (const row of now) pin(pins, row.id, pins.rows.size);
  return now.sort((first, second) => pins.rows.get(first.id)!.group - pins.rows.get(second.id)!.group);
}

/**
 * What the page shows of its rows, for one home's checks (app.ts state.mcpSignin, by identity: made again when a home opens, so
 * a new home starts with every row and Local servers closed): `neededOnly` while the Needs sign-in chip is pressed, with the rows it
 * holds (`kept`: each that had a sign-in in hand while it was on, so one stays once its sign-in is made, until he lets go), and
 * whether Local servers is open. Never stored.
 */
let rowsShown = { of: undefined as SigninChecks | undefined, neededOnly: false, kept: new Set<string>(), localOpen: false, reseedAlpha: false };
const rowsShownNow = () => (rowsShown.of === state.mcpSignin ? rowsShown : (rowsShown = { of: state.mcpSignin, neededOnly: false, kept: new Set(), localOpen: false, reseedAlpha: false }));
/** Every row again (automatic fallback when held rows vanish). */
const showAll = () => Object.assign(rowsShownNow(), { neededOnly: false, kept: new Set<string>() });

/**
 * The rows drawn, in their places (inPlace). While needed-only is on: the rows it holds, each that comes to have a sign-in in hand
 * (mcpsignin.ts rowNeedsSignin) joining them, and no Local servers; once none it held is left in the tools, every row again. Else
 * every row that isn't local (mcpsignin.ts isLocalRow) or has a sign-in in hand, then the local ones under Local servers (`local`),
 * unless no other row is there.
 */
function rowGroups(rows: SigninRow[], checkable: readonly HarnessId[]): { main: SigninRow[]; local?: SigninRow[] } {
  const now = rowsShownNow(), inHand = (row: SigninRow) => rowNeedsSignin(state.mcpSignin, row, checkable);
  if (now.neededOnly) {
    for (const row of rows) if (inHand(row)) now.kept.add(row.id);
    const main = rows.filter(row => now.kept.has(row.id));
    if (main.length) return { main };
    showAll();
  }
  const local = rows.filter(row => isLocalRow(row) && !inHand(row));
  return local.length && local.length < rows.length ? { main: rows.filter(row => !local.includes(row)), local } : { main: rows };
}

/** Explicit exit from needed-only (Show all or toggling the count off): restore alphabetical order in pins on the next draw. */
const exitNeededOnly = () => Object.assign(showAll(), { reseedAlpha: true });
/** The Needs sign-in chip pressed: only the rows with a sign-in in hand (rowGroups), or every row again in alphabetical order. */
function toggleNeeded() {
  if (rowsShownNow().neededOnly) exitNeededOnly();
  else rowsShownNow().neededOnly = true;
  rerender();
}
/**
 * Show all: every row again in alphabetical order, the focus on the count where there is one, else on Check all while it can be pressed, else on
 * Refresh, else on the page's own row in the sidebar: never left on the page's body.
 */
function showAllRows() {
  exitNeededOnly();
  rerender();
  const enabled = (id: string) => { const control = document.getElementById(id); return control && !control.hasAttribute('disabled') ? control : null; };
  (enabled('signin-needed-filter') ?? enabled('signin-check-all') ?? enabled('header-refresh') ?? document.getElementById('nav-mcpsignin'))?.focus();
}
/**
 * The count (or its (?)) had the focus at the draw and the draw took it away while needed-only is on (its sign-ins made, or a
 * check answered): the focus goes to Show all, after the page is in place and only while nothing else has it.
 */
let focusShowAll = false;
afterLayout(() => {
  if (!focusShowAll) return;
  focusShowAll = false;
  if (!document.activeElement || document.activeElement === document.body) document.getElementById('signin-show-all')?.focus({ preventScroll: true });
});

/** Each "sign-in" in `words` kept whole on its line: a narrow cell breaks "Needs sign-in" between its words, never at its hyphen. */
const keepHyphen = (words: string) => words.split(/(sign-in)/i).filter(Boolean).map(part => (/^sign-in$/i.test(part) ? h('span.signin-keep', {}, part) : part));
/** A mark kept on one line with the last word before it, the words before still wrapping (keepHyphen): a (?) never stands alone on a line. */
const keep = (words = '', mark: HTMLElement | null) => (mark ? [...keepHyphen(words.replace(/\S+$/, '')), h('span.signin-keep', {}, words.match(/\S+$/)?.[0], '\u00a0', mark)] : keepHyphen(words));

/** Local's once-only (?) mark: on the Local servers fold when shown, else on the first Local sublabel. */
function localMark() {
  let placed = false;
  return () => (placed ? null : (placed = true, infoMark('signin-local-mark', 'Local', LOCAL_CARD)));
}
type LocalMark = ReturnType<typeof localMark>;

/**
 * A column's head: the tool's name at the top, then at the bottom its Check/Checking… button (hover: last checked time and what
 * that check does here, `does`), a (?) after the name where Copilot CLI didn't confirm removing its session (UNCONFIRMED); or "In a
 * session" with that tool's own (?) card (mcpsignin.ts IN_SESSION), "Can't check here" where Copilot CLI's card has a reason
 * (inSessionWhy: a fallback, or a version the scan found too old or couldn't read), its card first saying why.
 */
function columnHead(tool: HarnessId, checkable: boolean, does: string | undefined) {
  const pending = state.mcpSignin.checking?.tool === tool;
  const checked = columnCheckedAt(state.mcpSignin, tool);
  const title = [checked ? `Checked ${timeOrDay(checked)}` : '', does ?? ''].filter(Boolean).join('\n') || undefined;
  const home = state.home, why = home && inSessionWhy(tool, { home, platform: pagePlatform(navigator.userAgent), checks: state.mcpSignin });
  const session = IN_SESSION[tool] && [why, IN_SESSION[tool]!.card].filter(Boolean).join(' ');
  const unconfirmed = checkable && columnUnconfirmed(state.mcpSignin, tool);
  return h('th.signin-head', { scope: 'col', 'data-tool': tool },
    h('span.signin-head-box', {},
      h('span.signin-tool', {}, brandMark(tool, 14),
        unconfirmed ? h('span', {}, keep(toolNames[tool], infoMark(`signin-unconfirmed-${tool}`, `${toolNames[tool]}’s last check`, UNCONFIRMED))) : toolNames[tool]),
      checkable ? h('span.signin-check', {},
        button({ size: 'small', label: pending ? 'Checking…' : 'Check', name: `Check: run ${toolNames[tool]}’s own command for its MCP servers`, id: `signin-check-${tool}`, disabled: waitsFor() || (tool === 'copilot-cli' && signingIn()), attrs: { title }, onclick: () => void checkColumns([tool]) }))
        : h('span.signin-when', {}, keep(why ? 'Can’t check here' : 'In a session', session ? infoMark(`signin-session-${tool}`, `${toolNames[tool]} sign-in`, session) : null))));
}

/** MCP sign-in as a file panel's place (filepanel.ts pagePlace): each server (your own, found or a plugin's) opens its entry under its row. */
const signinFiles = pagePlace('mcpsignin', { foundAndPlugins: true });

/** A row's first cell: the server's name with its file mark bound to its last few letters (or short last segment) so wrapping never orphans it or widens the column, Local (omitted inside Local servers), and the plugin it comes in. */
const nameCell = (row: SigninRow, mark: LocalMark, file?: FileMark, inLocal = false) => {
  const seg = file ? /(?:^|[\s-])([^\s-]+-*)$/.exec(row.name)?.[1] ?? row.name : '';
  const tail = seg.length <= 5 ? seg : [...seg].slice(-3).join('');
  return h('th.signin-name', { scope: 'row' },
    h('span.signin-server', {}, ...(file ? [row.name.slice(0, row.name.length - tail.length), h('span.signin-keep', {}, tail, file.mark)] : [row.name])),
    !inLocal && row.transport === 'stdio' ? h('span.signin-local', {}, 'Local', mark()) : null,
    row.plugin ? pluginTag(row.plugin, `From the plugin ${row.plugin}`) : null);
};

/** Sign in or Try again, which starts the tool's own sign-in, or Stop: a cell's sign-in button (mcpsignin.ts CellSays act). */
function actButton(tool: HarnessId, row: SigninRow, act: NonNullable<CellSays['act']>, id: string) {
  const stop = act.label === 'Stop', server = row.cells[tool]?.name ?? row.name;
  const busy = signingIn() || (state.mcpSignin.checking?.tool === 'copilot-cli' ? 'Waiting for Copilot CLI check to finish' : false);
  return button({ size: 'micro', label: act.label,
    name: stop ? 'Stop the sign-in' : act.runs ? `${act.label}: ${act.runs}` : `${act.label}: ${toolNames[tool]} sign-in for ${server}`,
    id, disabled: stop ? false : busy,
    attrs: { title: stop ? 'Ends the sign-in. If its page in your browser closed before you finished, Stop, then Try again.'
      : act.runs ? `Runs ${act.runs}; the sign-in opens in your browser` : `Starts ${toolNames[tool]} in the background and opens the sign-in page in your browser` },
    onclick: () => void (stop ? window.centralKnot.stopSignin(state.mcpSignin.home) : signIn(tool, row)) });
}

/** A cell, its id and its buttons' by its row's id, so none follows a place in the list. */
function cellView(tool: HarnessId, row: SigninRow, offers: boolean, checkable: boolean, summaryAt?: string, onUnchecked?: () => void) {
  if (!cellTools(state.mcpSignin, row).includes(tool)) return h('td.signin-cell', { title: `Not in ${toolNames[tool]}`, 'aria-label': `Not in ${toolNames[tool]}` });
  const says = cellNow(state.mcpSignin, tool, row, offers, checkable, summaryAt, pagePlatform(navigator.userAgent));
  // Under the words, with the cell's whole width: an unread line, or the command to copy where no sign-in's button holds it.
  const shown = says.line ?? (says.act ? undefined : says.command);
  const id = `${tool}-${row.id}`;
  const copy = says.command ? copyButton(says.command, says.command, `signin-copy-${id}`, says.act ? 'Copy command' : 'Copy', 'Copied: run it in a terminal') : null;
  // A sign-in's button, with Copy where it has one, on a line of their own under the words; else Copy beside the words. A card
  // opens below the words (dom.ts infoMark data-info-block), a reason's below the whole cell, clear of its Try again.
  const block = { 'data-info-block': '' }, plain = !says.why && !says.act;
  const unchecked = plain && says.words === 'Not checked', session = plain && says.words === '—';
  const local = plain && says.words === 'Local';
  // Nothing to act on: one quiet focusable mark, a check for a sign-in's answer, the word Local (never a check) for a local server.
  const ok = !says.act && (Object.values(SAID).includes(says.words) || local);
  if (unchecked) onUnchecked?.();
  const okWord = local ? 'Local server' : says.words;
  const okMark = !ok ? null : local ? infoMark(`signin-local-${id}`, okWord, says.title ?? okWord, { face: 'Local', look: 'signin-local-cell' })
    : infoMark(`signin-ok-${id}`, okWord, okWord, { face: icon('check', 14), look: 'signin-ok' });
  if (okMark) { const btn = okMark.querySelector('.info-mark')!; btn.setAttribute('aria-label', okWord); btn.removeAttribute('aria-describedby'); btn.setAttribute('title', ''); }
  const whyMark = says.why ? infoMark(`signin-why-${id}`, ok ? `${toolNames[tool]}’s sign-in` : `what ${toolNames[tool]} said`, says.why) : null;
  if (ok && whyMark) whyMark.querySelector('.info-mark')!.setAttribute('title', '');
  const face = unchecked ? h('span.signin-unchecked', { role: 'img', 'aria-label': 'Not checked' }, '•')
    : session ? h('span.signin-session-mark', { role: 'img', 'aria-label': says.title ?? `In ${toolNames[tool]}` }, '—')
      : okMark ? (whyMark ? h('span.signin-keep', {}, okMark, whyMark) : okMark)
        : keep(says.words, whyMark);
  return h(`td.signin-cell${says.tone ? `.tone-${says.tone}` : ''}`, { id: `signin-cell-${id}`, title: says.title ?? (unchecked || ok ? okWord : undefined), ...(says.why ? block : {}) },
    h('span.signin-words', says.why ? {} : block, face,
      says.when ? [' ', h('span.signin-when', {}, says.when)] : null, says.act ? null : copy),
    says.act ? h('span.signin-acts', {}, says.note ? h('span.signin-when', {}, says.note) : null, actButton(tool, row, says.act, `signin-act-${id}`), copy) : null,
    shown ? h('code.signin-command', {}, shown) : null);
}

/**
 * The filter, a chip as the Library draws one (matrix.ts chipOf): pressed, only the rows with a sign-in in hand (toggleNeeded); its (?)
 * beside it, never inside it. Its count is the cells that need a sign-in (signinsNeeded), not rows as a Library chip's, so its hover
 * says on how many servers they are (`servers`: the rows with one in hand, mcpsignin.ts rowNeedsSignin).
 */
const neededFilter = (needed: NonNullable<ReturnType<typeof signinsNeeded>>, servers: number, pressed: boolean) => h('span', { id: 'signin-needed' },
  h(`button.chip.chip-warn${pressed ? '.chip-on' : ''}`, { type: 'button', id: 'signin-needed-filter', 'aria-pressed': String(pressed), 'aria-label': `Needs sign-in ${needed.count}`,
    onclick: toggleNeeded, title: `${plural(needed.count, 'sign-in')} on ${plural(servers, 'server')}` },
  h('span.chip-label', {}, 'Needs sign-in'), h('span.chip-count', {}, String(needed.count))),
  needed.stillToCheck ? infoMark('signin-needed-mark', 'the columns still to check', needed.stillToCheck) : null);

/** The head once none is needed: "0 left to sign in" only when every tool that has a server said whether it needs one (needsUnknown), else "No known sign-ins needed", the unknown on its hover. */
const neededDone = ({ toCheck, inSession, unsure }: ReturnType<typeof needsUnknown>) => {
  const unknown = [toCheck.length && `Still to check ${toolList(toCheck)}.`, inSession.length && `${toolList(inSession)}: sign in inside a session.`,
    unsure.length && `${toolList(unsure)} couldn’t say for every server.`].filter(Boolean);
  return h('span.signin-need.tone-muted', { id: 'signin-needed-done', title: [...unknown, 'The filtered servers stay in view until Show all.'].join(' ') },
    unknown.length ? 'No known sign-ins needed' : '0 left to sign in');
};

/** Local servers' bar, a body of its own in the table: its fold (its rows drawn in the next body while open) and Local's card. */
const localFold = (count: number, columns: number, card: HTMLElement | null) => h('tbody.signin-local-group', {},
  h('tr.signin-local-bar', {}, h('td', { colspan: columns },
    h('div.signin-local-head', {}, fold({ id: 'signin-local-fold', toggleId: 'signin-local-toggle', label: `Local servers (${count})`, open: rowsShownNow().localOpen,
      controls: 'signin-local-rows', onToggle: open => { rowsShownNow().localOpen = open; rerender(); } }), card))));

export function mcpSigninPage() {
  const home = state.home, band = outcomeBand(), bands = band ? h('div.bands', {}, band) : null;
  if (!home || !home.sync.managed.length) {
    placePanel(signinFiles, []);
    return home ? h('div.page', {}, bands, noToolsState('mcpsignin')) : notRead();
  }
  const rawRows = signinRows(home), platform = pagePlatform(navigator.userAgent);
  // The columns and the count are of every row, whichever the page shows.
  const { tools, checked, runs } = signinColumns(home, rawRows, state.mcpSignin, platform);
  const rows = inPlace(rawRows, checked), groups = rowGroups(rows, checked), now = rowsShownNow();
  const visible = [...groups.main, ...(groups.local && now.localOpen ? groups.local : [])];
  // A file panel opens only under a row drawn: a row folded away or filtered out lets its open entry go (filepanel.ts placePanel).
  const marks = visible.map(row => itemFile(signinFiles, 'mcp', row.id));
  const file = placePanel(signinFiles, marks);
  if (!rows.length) return h('div.page', {}, bands, emptyState('plug', 'No MCP servers in your tools.', undefined));
  const mark = localMark(), localCard = groups.local ? mark() : null;
  const openCode = home.snapshots.find(snapshot => snapshot.harness === 'opencode-cli')?.probe.version, line = checkLine(rows, runs, openCode);
  const lineCard = line && checked.some(tool => tool !== 'codex-cli' && tool !== 'antigravity-cli') ? [line, `Connected: ${connectedCard(checked)}`] : line;
  const needed = signinsNeeded(rows, state.mcpSignin, runs, checked), neededServers = rows.filter(row => rowNeedsSignin(state.mcpSignin, row, checked)).length;
  const summary = summaryCheckedAt(state.mcpSignin, checked, needed?.savedAt);
  const checkedLabel = summary ? `${summary.kind === 'all' ? 'Checked' : 'Last checked'} ${timeOrDay(summary.at)}` : undefined;
  const failedBands = tools.flatMap(tool => (state.mcpSignin.failed?.[tool]
    ? [h('div.band.band-danger', { id: `signin-failed-${tool}`, role: 'alert' }, icon('circle-alert', 14), h('span.band-text', {}, `Couldn’t run ${toolNames[tool]}’s check: ${state.mcpSignin.failed[tool]}`))] : []));
  const pageBands = band || failedBands.length ? h('div.bands', {}, band, ...failedBands) : null;
  const focused = document.activeElement?.id;
  focusShowAll = now.neededOnly && (focused === 'signin-needed-filter' ? !needed : focused === 'signin-needed-mark' && !needed?.stillToCheck);
  const offers = Object.fromEntries(tools.map(tool => [tool, offersSignin(tool, home.mode === 'actual' && home.sync.access.allowed, platform, { version: snapshotVersion(home, tool), checks: state.mcpSignin })]));
  let hasUnchecked = false;
  const noteUnchecked = () => { hasUnchecked = true; };
  const drawRows = (list: SigninRow[], inLocal = false) => list.flatMap(row => {
    const at = visible.indexOf(row), panel = file && file.mark === marks[at] ? file.panel : null;
    return [
      h(`tr${panel ? '.file-anchored' : ''}`, { 'data-row': row.id }, nameCell(row, mark, marks[at], inLocal), ...tools.map(tool => cellView(tool, row, offers[tool]!, checked.includes(tool), summary?.at, noteUnchecked))),
      panel ? h('tr.signin-file', {}, h('td', { colspan: tools.length + 1 }, panel)) : null,
    ];
  });
  const mainRows = drawRows(groups.main);
  const localRows = groups.local && now.localOpen ? drawRows(groups.local, true) : null;
  const anyChecked = !!summary || tools.some(tool => !!columnCheckedAt(state.mcpSignin, tool));
  const uncheckedNote = hasUnchecked
    ? h('span.signin-when', { id: 'signin-unchecked-note' }, ...(anyChecked
      ? [h('span.signin-unchecked', { 'aria-hidden': 'true' }, '•'), ' Not checked'] : ['Not checked yet']))
    : null;
  return h('div.page', {}, pageBands, h('div.scroll.signin-scroll', { id: 'mcpsignin-scroll' },
    // The count shows whenever a cell needs a sign-in, as the sidebar's does, though no column can be checked now (a sign-in under way in a column that just lost its Check).
    checked.length || now.neededOnly || needed ? h('div.signin-top', {},
      checked.length ? h('span.signin-check-all', {},
        button({ label: 'Check all', name: 'Check all: run each tool’s own command, one after another', id: 'signin-check-all', disabled: waitsFor(), onclick: () => void checkColumns(checked, true) }),
        lineCard ? infoMark('signin-line-mark', 'what Check does', lineCard) : null) : null,
      checkedLabel ? h('span.signin-when', { id: 'signin-checked' }, checkedLabel) : null,
      uncheckedNote,
      // While only the needed rows show and none is left to make: the rows stay, said so, until Show all.
      needed ? neededFilter(needed, neededServers, now.neededOnly) : now.neededOnly ? neededDone(needsUnknown(rows, state.mcpSignin, runs, checked)) : null,
      now.neededOnly ? button({ variant: 'link', size: 'micro', label: 'Show all', name: 'Show all servers', id: 'signin-show-all', onclick: showAllRows }) : null) : null,
    h('table.signin-table', {},
      h('thead', {}, h('tr', {}, h('th.signin-name', { scope: 'col' }, 'MCP server'), ...tools.map(tool => columnHead(tool, checked.includes(tool), runs.includes(tool) ? checkLine(rows, [tool], openCode) : undefined)))),
      h('tbody', {}, ...mainRows),
      groups.local ? localFold(groups.local.length, tools.length + 1, localCard) : null,
      localRows ? h('tbody', { id: 'signin-local-rows' }, ...localRows) : null)));
}
