// Connection management (mcpsignin route). One set of pinned, filterable servers, shown with their Library controls
// and one result per tool, or as a compact comparison grid. Both use mcpconnections.ts for checks
// and sign-in, mcpsignin.ts for each copy’s answer and filepanel.ts for the entries. Sign-in is always explicit.
import { acting, applyClick, pinnedRows, readAgain, rerender, showPage, state, whyKindReadOnly, writeOff } from './app.ts';
import { brandMark } from './brand.ts';
import { afterLayout, button, emptyState, findInput, fold, h, icon, infoMark } from './dom.ts';
import { itemFile, pagePlace, placePanel, pluginEntryFile, type FileMark } from './filepanel.ts';
import { asksWhichCopy, canAdd, rowClicks, switchDrawn } from './libraryrow.ts';
import { destinationResult } from './destinations.ts';
import { pin, type ItemRow } from './itemrow.ts';
import { cellNow, cellTools, checkLine, columnCheckedAt, columnUnconfirmed, connectedCard, grouped, IN_SESSION, inSessionWhy, isLocalRow, LOCAL_CARD, offersSignin,
  needsUnknown, rowNeedsSignin, SAID, signinColumns, signinRows, signinsNeeded, snapshotVersion, summaryCheckedAt, UNCONFIRMED, type SigninChecks, type SigninRow } from './mcpsignin.ts';
import { pagePlatform } from './machine.ts';
import { endsOnHover, flipInHarness, isPluginRow, outcomeBand, pluginTag, rowByKey, rowOf, serverPlacement } from './matrix.ts';
import { plural, timeOrDay } from './model.ts';
import { copyButton, noToolsState, notRead } from './pages.ts';
import { toolList, toolNames } from './words.ts';
import { actButton, checkColumns, checkOnOpen, checkOnOpenSwitch, connectionLines, checkScope, hiddenSignin, reloadHelp, signingIn, waitsFor } from './mcpconnections.ts';
import { pageRows } from './pluginrows.ts';
import type { HarnessId, HomeView } from './types.ts';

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
const initialRows = (of: SigninChecks) => ({
  of, neededOnly: false, incompleteOnly: false, kept: new Set<string>(), localOpen: false, reseedAlpha: false, find: '',
  choosing: undefined as string | undefined,
});
let rowsShown: ReturnType<typeof initialRows> | undefined;
const rowsShownNow = () => rowsShown?.of === state.mcpSignin ? rowsShown : (rowsShown = initialRows(state.mcpSignin));

afterLayout(checkOnOpen);

// A window preference, like the sidebar rail. No check, sign-in, filter or entry is carried between homes.
let comparing = false;
function changeView() {
  comparing = !comparing;
  rerender();
  document.getElementById('signin-compare')?.focus();
}
// Opening a pending sign-in must not hide it behind a search left from a previous visit.
export function openPendingServers(starting = false) {
  if (starting) comparing = false;
  const shown = rowsShownNow();
  shown.find = '';
  shown.incompleteOnly = false;
  if (!comparing) {
    shown.neededOnly = true;
    shown.kept.clear();
  }
  showPage('mcpsignin');
}

/** Every row again (automatic fallback when held rows vanish). */
const showAll = () => Object.assign(rowsShownNow(), { neededOnly: false, incompleteOnly: false, kept: new Set<string>(), find: '' });

/**
 * The rows drawn, in their places (inPlace). While needed-only is on: the rows it holds, each that comes to have a sign-in in hand
 * (mcpsignin.ts rowNeedsSignin) joining them, and no Local servers; once none it held is left in the tools, every row again. Else
 * every row that isn't local (mcpsignin.ts isLocalRow), has a sign-in in hand, or holds an active incomplete/not-taken-in entry
 * in some tool, then the remaining local ones under Local servers (`local`), unless no other row is there.
 */
function rowGroups(home: HomeView, rows: SigninRow[], checkable: readonly HarnessId[]): { main: SigninRow[]; local?: SigninRow[] } {
  const now = rowsShownNow(), inHand = (row: SigninRow) => rowNeedsSignin(state.mcpSignin, row, checkable);
  if (now.incompleteOnly) {
    const main = rows.filter(row => row.incomplete?.length);
    if (main.length) return { main };
    showAll();
  }
  if (now.neededOnly) {
    for (const row of rows) if (inHand(row)) now.kept.add(row.id);
    const main = rows.filter(row => now.kept.has(row.id));
    if (main.length) return { main };
    showAll();
  }
  const hasEntryProblem = (row: SigninRow) => !!row.incomplete?.length || hasEntryUnseen(home, row);
  const local = rows.filter(row => isLocalRow(row) && !inHand(row) && !hasEntryProblem(row));
  return local.length && local.length < rows.length ? { main: rows.filter(row => !local.includes(row)), local } : { main: rows };
}

/** Explicit exit from needed-only (Show all or toggling the count off): restore alphabetical order in pins on the next draw. */
const exitNeededOnly = () => Object.assign(showAll(), { reseedAlpha: true });
/** The Needs sign-in chip pressed: only the rows with a sign-in in hand (rowGroups), or every row again in alphabetical order. */
function toggleNeeded() {
  if (rowsShownNow().neededOnly) exitNeededOnly();
  else Object.assign(showAll(), { neededOnly: true });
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
function columnHead(tool: HarnessId, checkable: boolean, does: string | undefined, blockedWhy?: string) {
  const pending = state.mcpSignin.checking?.tool === tool;
  const checked = columnCheckedAt(state.mcpSignin, tool);
  const title = [blockedWhy ?? '', checked ? `Checked ${timeOrDay(checked)}` : '', does ?? ''].filter(Boolean).join('\n') || undefined;
  const home = state.home, why = home && inSessionWhy(tool, { home, platform: pagePlatform(navigator.userAgent), checks: state.mcpSignin });
  const session = IN_SESSION[tool] && [why, IN_SESSION[tool]!.card].filter(Boolean).join(' ');
  const unconfirmed = checkable && columnUnconfirmed(state.mcpSignin, tool);
  return h('th.signin-head', { scope: 'col', 'data-tool': tool },
    h('span.signin-head-box', {},
      h('span.signin-tool', {}, brandMark(tool, 14),
        unconfirmed ? h('span', {}, keep(toolNames[tool], infoMark(`signin-unconfirmed-${tool}`, `${toolNames[tool]}’s last check`, UNCONFIRMED))) : toolNames[tool]),
      checkable ? h('span.signin-check', {},
        button({ size: 'small', label: pending ? 'Checking…' : 'Check', name: `Check: run ${toolNames[tool]}’s own command for its MCP servers`, id: `signin-check-${tool}`, disabled: waitsFor() || (tool === 'copilot-cli' && signingIn()) || blockedWhy || false, attrs: { title }, onclick: () => void checkColumns([tool]) }))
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

/** Per-entry unseen metadata for `row` in `tool` (excluding whole-file unread and non-entry holds like missing files or plugins.json). */
function entryUnseenIn(home: HomeView, row: SigninRow, tool: HarnessId): { why: string; incomplete: boolean } | undefined {
  if (row.plugin || home.mcp.unread?.includes(tool)) return undefined;
  const fact = home.mcp.items.find(item => item.key === row.id);
  if (!fact || !fact.namedIn?.includes(tool) || !fact.unseen?.[tool]) return undefined;
  return { why: fact.unseen[tool]!, incomplete: !!fact.incomplete?.includes(tool) };
}
const hasEntryUnseen = (home: HomeView, row: SigninRow) => home.mcp.tools.some(tool => !!entryUnseenIn(home, row, tool));

/** Go straight from a broken comparison cell to that tool’s entry and its controls. */
function fixEntry(row: SigninRow, tool: HarnessId) {
  return button({ id: `signin-fix-${tool}-${row.id}`, variant: 'link', size: 'micro', label: 'Fix entry',
    name: `Fix entry for ${row.name} in ${toolNames[tool]}`, onclick: () => {
      comparing = false;
      rowsShownNow().find = '';
      rerender();
      const view = document.getElementById(`connection-repair-${tool}-${row.id}`)?.querySelector<HTMLButtonElement>('.row-file-btn');
      view?.focus();
      view?.click();
    } });
}

/** A cell, its id and its buttons' by its row's id, so none follows a place in the list. */
function cellView(tool: HarnessId, row: SigninRow, offers: boolean, checkable: boolean, summaryAt?: string, onUnchecked?: () => void) {
  if (!cellTools(state.mcpSignin, row).includes(tool)) {
    const unseen = state.home ? entryUnseenIn(state.home, row, tool) : undefined;
    if (unseen) {
      const id = `${tool}-${row.id}`;
      const whyMark = infoMark(`signin-why-${id}`, `why ${toolNames[tool]}’s entry wasn’t taken in`, unseen.why);
      return h('td.signin-cell.tone-warning', { id: `signin-cell-${id}`, 'data-info-block': '' },
        h('span.signin-words', {}, keep('Not taken in', whyMark)), unseen.incomplete ? fixEntry(row, tool) : null);
    }
    return h('td.signin-cell', { title: `Not in ${toolNames[tool]}`, 'aria-label': `Not in ${toolNames[tool]}` });
  }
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
  const whyLabel = ok ? `${toolNames[tool]}’s sign-in` : row.cells[tool]?.pluginDisagrees ? `why ${toolNames[tool]}’s plugin settings disagree` : row.cells[tool]?.launchProblem ? `why ${toolNames[tool]}’s entry is incomplete` : `what ${toolNames[tool]} said`;
  const whyMark = says.why ? infoMark(`signin-why-${id}`, whyLabel, says.why) : null;
  if (ok && whyMark) whyMark.querySelector('.info-mark')!.setAttribute('title', '');
  const face = unchecked ? h('span.signin-unchecked', { role: 'img', 'aria-label': 'Not checked' }, '•')
    : session ? h('span.signin-session-mark', { role: 'img', 'aria-label': says.title ?? `In ${toolNames[tool]}` }, '—')
      : okMark ? (whyMark ? h('span.signin-keep', {}, okMark, whyMark) : okMark)
        : keep(says.words, whyMark);
  return h(`td.signin-cell${says.tone ? `.tone-${says.tone}` : ''}`, { id: `signin-cell-${id}`, title: says.title ?? (unchecked || ok ? okWord : undefined), ...(says.why ? block : {}) },
    h('span.signin-words', says.why ? {} : block, face,
      says.when ? [' ', h('span.signin-when', {}, says.when)] : null, says.act ? null : copy),
    says.act ? h('span.signin-acts', {}, says.note ? h('span.signin-when', {}, says.note) : null, actButton(tool, row, says.act, `signin-act-${id}`), copy) : null,
    row.cells[tool]?.launchProblem && !row.cells[tool]?.off && !row.cells[tool]?.pluginDisagrees ? fixEntry(row, tool) : null,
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

// Removal uses the Library’s single-tool change. A held definition cannot be
// written, but an exact copy we applied can still be withdrawn. Recheck ownership after the fresh look.
function removeBroken(home: HomeView, target: ItemRow, row: SigninRow, tool: HarnessId) {
  const item = home.mcp.library[row.id], copy = home.mcp.items.find(fact => fact.key === row.id)?.copies[tool];
  if (!item?.on || item.deleted || item.except.includes(tool) || !copy?.launchProblem || item.applied[tool] !== copy.hash) return null;
  const name = `Remove ${row.name} from ${toolNames[tool]} only. Central Knot can’t restore an incomplete definition.`;
  return button({ id: `connection-remove-${tool}-${row.id}`, label: 'Remove', size: 'small', name,
    disabled: writeOff(!!whyKindReadOnly(home, 'mcp')),
    attrs: endsOnHover(name, () => [{ kind: 'mcp', changes: [rowClicks.inHarness(target, item, tool, true)] }]),
    onclick: () => flipInHarness('mcp', row.id, row.name, tool, switchDrawn(target, item, tool), {
      line: true,
      said: failed => failed.includes(tool) ? `Couldn’t remove ${row.name} from ${toolNames[tool]}.`
        : `Removed ${row.name} from ${toolNames[tool]}.`,
      still: async () => {
        const now = state.home, entry = now?.mcp.items.find(fact => fact.key === row.id)?.copies[tool];
        return !!now && now.home === home.home && !whyKindReadOnly(now, 'mcp') && now.mcp.library[row.id]?.applied[tool] === copy.hash
          && !!entry?.launchProblem && entry.hash === copy.hash && entry.ownHash === copy.ownHash && entry.directory === copy.directory;
      },
    }) });
}

/** The same choice as Only in… with a single destination, for an unambiguous found server. */
function addHere(home: HomeView, target: ItemRow, row: SigninRow, tool: HarnessId) {
  const change = rowClicks.scope(target, undefined, [tool]);
  const name = `Sync ${row.name} to ${toolNames[tool]} only. Other copies stay outside sync.`;
  const click = { kind: 'mcp' as const, changes: [change] };
  return h('div.connection-placement', {}, button({ id: `connection-add-${tool}-${row.id}`, label: 'Add here', size: 'small', name,
    disabled: writeOff(!!whyKindReadOnly(home, 'mcp')), attrs: endsOnHover(name, () => [click]),
    onclick: () => void applyClick({ ...click, items: [row.name], rows: [{ kind: 'mcp', key: row.id }],
      said: (failed, wrote, recorded) => destinationResult(row.name, change, rowByKey('mcp', row.id), home.mcp.tools, failed, wrote, recorded?.[0]) }) }));
}

/** Each affected tool opens its own live entry, even when several tools hold identical copies. */
function serverList(home: HomeView, rows: SigninRow[], visible: SigninRow[]) {
  const now = rowsShownNow(), lines = connectionLines(home, rows), files: (FileMark | undefined)[] = [];
  const draw = visible.map(row => {
    const target = rowOf('mcp', row.id)!;
    const choose = () => { now.choosing = now.choosing === row.id ? undefined : row.id; rerender(); };
    const placement = serverPlacement(target, now.choosing === row.id, choose, signinFiles);
    const stored = placement.item, plugin = isPluginRow(target);
    const mark = itemFile(signinFiles, 'mcp', row.id);
    // Linked copies supplied by an installed plugin are separate file targets from direct entries.
    const folded = pageRows(home, 'mcp').folded.get(row.id) ?? [];
    const supplied = folded.map(part => pluginEntryFile(signinFiles, part, `via-${row.id}`));
    const marks = [mark, ...placement.marks, ...supplied];
    const affected = row.incomplete ?? [];
    let settings = false, installed = false, removable = false;
    const perTool = (tool: HarnessId) => {
      if (!affected.includes(tool)) {
        const control = placement.perTool(tool);
        if (!control && !stored && !plugin && !row.cells[tool] && !target.unseen?.[tool] && !target.cannot?.[tool]
          && canAdd(target) && !asksWhichCopy(target)) return addHere(home, target, row, tool);
        return control;
      }
      const via = !plugin && !target.copies[tool] && !target.namedIn?.includes(tool) && target.plugin?.[tool];
      const source = via && folded.find(each => each.plugin === via.plugin && each.marketName === via.marketplace && each.copies[tool]);
      const occurrence = `repair-${tool}`;
      const entry = source ? pluginEntryFile(signinFiles, { ...source, copies: { [tool]: source.copies[tool] } }, occurrence)
        : itemFile(signinFiles, 'mcp', row.id, occurrence, true, tool);
      if (entry) {
        marks.push(entry);
        entry.mark.append('View entry');
        const label = `View entry for ${row.name} in ${toolNames[tool]}`;
        entry.mark.setAttribute('aria-label', label);
        entry.mark.setAttribute('title', label);
      }
      if (plugin || via) installed = true;
      else settings = true;
      const action = plugin || via ? placement.perTool(tool) : removeBroken(home, target, row, tool);
      if (!plugin && !via && action) removable = true;
      return h('div.connection-placement.connection-repair', { id: `connection-repair-${tool}-${row.id}` }, entry?.mark, action);
    };
    const list = lines(row, perTool);
    files.push(...marks);
    const help = affected.length ? h('div.connection-fix', {},
      h('span', {}, [settings && (!stored ? 'Fix or remove the entry in the tool’s settings file.'
        : row.transport === 'stdio' ? 'Use the server provider’s full command and arguments in the settings file.'
        : 'Correct the entry in the tool’s settings file.'), installed && 'Update the plugin or switch its server off.',
        'Then refresh and check again.', removable && 'Remove affects one tool. Incomplete entries can’t be restored.'].filter(Boolean).join(' ')),
      button({ label: 'Refresh', id: `connection-refresh-${row.id}`, size: 'small', disabled: acting(), onclick: () => void readAgain() })) : null;
    const actual = Object.keys(row.cells).length;
    const notTaken = plugin ? [] : home.mcp.tools.filter(tool => target.unseen?.[tool] && !home.mcp.unread?.includes(tool) && target.namedIn?.includes(tool));
    const fileUnread = plugin ? [] : home.mcp.tools.filter(tool => target.unseen?.[tool] && !notTaken.includes(tool));
    const unread = [...fileUnread, ...notTaken];
    const blocked = plugin ? [] : home.mcp.tools.filter(tool => target.cannot?.[tool] && !row.cells[tool] && !unread.includes(tool));
    const excluded = home.mcp.tools.filter(tool => stored?.except.includes(tool));
    const exceptions = excluded.length ? `Except ${toolList(excluded)}` : stored?.except.length ? 'Selected tools' : '';
    const scope = plugin ? 'Installed plugin' : !stored ? asksWhichCopy(target) ? 'Copies differ' : 'Found'
      : !stored.on ? ['Off', exceptions].filter(Boolean).join(' · ') : exceptions || 'All tools';
    const coverage = actual ? `Configured in ${actual} of ${home.mcp.tools.length}` : unread.length ? '' : 'No configured copies';
    const summary = [coverage, isLocalRow(row) && 'Local', stored?.on && !home.syncOn && 'Automatic sync off',
      fileUnread.length && `Can’t read ${toolList(fileUnread)}`, notTaken.length && `Not taken in from ${toolList(notTaken)}`,
      blocked.length && `Unavailable in ${toolList(blocked)}`].filter(Boolean).join(' · ');
    const tip = stored?.on && !exceptions ? 'All compatible managed tools, including future tools' : undefined;
    const render = (panel?: HTMLElement) => h(`article.connection-server${panel ? '.file-anchored' : ''}`, { id: `server-${row.id}`, 'data-row': row.id, 'aria-label': row.name },
      h('div.connection-head', {},
        placement.control,
        h('h3.connection-name', {}, row.name, mark?.mark),
        plugin ? pluginTag(`${target.plugin} · ${target.marketName}`, target.description) : null,
        supplied.map((file, i) => h('span.connection-source', {}, `${folded[i].plugin} · ${folded[i].marketName}`, file?.mark)),
        h('span.connection-rule', { title: tip }, scope), placement.chooseTools),
      h('div.connection-summary', {}, summary),
      help,
      placement.effects.map(text => h('div.connection-effect', {}, text)),
      placement.question,
      panel ? h('div.connection-file', {}, panel) : null,
      list);
    return { marks, render };
  });
  const file = placePanel(signinFiles, files);
  return draw.map(({ marks, render }) => render(file && marks.includes(file.mark) ? file.panel : undefined));
}

export function mcpSigninPage() {
  const home = state.home, band = outcomeBand();
  if (!home) { placePanel(signinFiles, []); return notRead(); }
  const allRows = signinRows(home, true);
  const grid = comparing && allRows.some(row => Object.keys(row.cells).length || hasEntryUnseen(home, row));
  if (!grid && home.sync.managed.length && allRows.length) comparing = false;
  const rawRows = grid ? allRows.filter(row => Object.keys(row.cells).length || hasEntryUnseen(home, row)) : allRows, platform = pagePlatform(navigator.userAgent);
  // The columns and the count are of every row, whichever the page shows.
  const { tools, checked, runs, launchBlocked } = signinColumns(home, rawRows, state.mcpSignin, platform);
  const rows = inPlace(rawRows, checked), groups = rowGroups(home, rows, checked), now = rowsShownNow();
  const query = !grid && now.find.trim().toLowerCase();
  const visible = query ? [...groups.main, ...(groups.local ?? [])].filter(row => `${row.name} ${row.plugin ?? ''}`.toLowerCase().includes(query))
    : [...groups.main, ...(groups.local && now.localOpen ? groups.local : [])];
  const mark = localMark(), localCard = groups.local ? mark() : null;
  const openCode = snapshotVersion(home, 'opencode-cli'), line = checkLine(rows, runs, openCode);
  const lineCard = line && checked.some(tool => tool !== 'codex-cli' && tool !== 'antigravity-cli') ? [line, `Connected: ${connectedCard(checked)}`] : line;
  const needed = signinsNeeded(rows, state.mcpSignin, runs, checked), neededServers = rows.filter(row => rowNeedsSignin(state.mcpSignin, row, checked)).length;
  const summary = summaryCheckedAt(state.mcpSignin, checked, needed?.savedAt);
  const checkedLabel = summary ? `${summary.kind === 'all' ? 'Checked' : 'Last checked'} ${timeOrDay(summary.at)}` : undefined;
  const failedBands = tools.flatMap(tool => (state.mcpSignin.failed?.[tool]
    ? [h('div.band.band-danger', { id: `signin-failed-${tool}`, role: 'alert' }, icon('circle-alert', 14), h('span.band-text', {}, `Couldn’t run ${toolNames[tool]}’s check: ${state.mcpSignin.failed[tool]}`))] : []));
  const stop = hiddenSignin(home, rows, visible);
  const blocked = whyKindReadOnly(home, 'mcp');
  const reason = blocked ? h('div.band.band-quiet', {}, h('span.band-text', {}, blocked)) : null;
  const unread = home.mcp.unread ?? [];
  const unreadBand = unread.length ? h('div.band.band-danger', { role: 'alert' },
    h('span.band-text', {}, `Couldn’t read MCP settings for ${toolList(unread)}. Fix the settings and press Refresh.`,
      unread.map(tool => home.mcp.unreadReasons?.[tool] ? h('div', {}, home.mcp.unreadReasons[tool]) : null))) : null;
  const broken = rows.filter(row => row.incomplete?.length);
  const affected = home.mcp.tools.filter(tool => broken.some(row => row.incomplete!.includes(tool)));
  const issue = broken.length === 1 ? `${broken[0].name} is incomplete` : 'Incomplete entries';
  const paused = checked.filter(tool => launchBlocked[tool]);
  const showBroken = () => {
    comparing = false;
    showAll().incompleteOnly = true;
    rerender();
    document.querySelector<HTMLButtonElement>('.connection-repair .row-file-btn')?.focus();
  };
  const launchBlockedBand = affected.length
    ? h('div.band.band-quiet', { id: 'signin-launch-blocked', role: 'status' }, icon('triangle-alert', 14),
      h('span.band-text', {}, `${issue} in ${toolList(affected)}.`, paused.length ? ` Checks paused for ${toolList(paused)}.` : ''),
      now.incompleteOnly ? button({ variant: 'link', size: 'small', label: 'Show all', id: 'signin-show-all', onclick: showAllRows })
        : broken.length > 1 || !visible.includes(broken[0]) ? button({ variant: 'link', size: 'small', label: `Show incomplete (${broken.length})`, id: 'signin-show-incomplete', onclick: showBroken }) : null)
    : null;
  const notices = [band, stop, reason, unreadBand, launchBlockedBand, ...failedBands];
  const pageBands = notices.some(Boolean) ? h('div.bands', {}, notices) : null;
  if (!home.sync.managed.length || !rows.length) {
    placePanel(signinFiles, []);
    const empty = blocked || unread.length ? 'Server list incomplete' : 'No MCP servers in your tools.';
    return h('div.page', {}, pageBands, !home.sync.managed.length ? noToolsState('mcpsignin') : emptyState('plug', empty, undefined));
  }
  const focused = document.activeElement?.id;
  focusShowAll = now.neededOnly && (focused === 'signin-needed-filter' ? !needed : focused === 'signin-needed-mark' && !needed?.stillToCheck);
  const toolbar = (legend?: HTMLElement | null) => h('div.signin-top', {},
    !grid ? findInput({ id: 'signin-find', label: 'Find servers', placeholder: 'Find servers', value: now.find,
      onInput: text => {
        // A search starts a new task, including after a sign-in opened from the event feed.
        if (text.trim() && (now.neededOnly || now.incompleteOnly)) exitNeededOnly();
        now.find = text;
        rerender();
      } }) : null,
    checked.length ? h('span.signin-check-all', {},
      button({ label: 'Check all', name: 'Check all: run each tool’s own command, one after another', id: 'signin-check-all',
        disabled: waitsFor() || (checked.every(tool => !!launchBlocked[tool]) ? checked.map(tool => launchBlocked[tool]!).join(' ') : false),
        onclick: () => void checkColumns(checked, true) }),
      lineCard ? infoMark('signin-line-mark', 'what Check does', lineCard) : null) : null,
    checked.length ? checkOnOpenSwitch(home) : null,
    checkedLabel && grid ? h('span.signin-when', { id: 'signin-checked' }, checkedLabel) : null, legend,
    needed ? neededFilter(needed, neededServers, now.neededOnly) : now.neededOnly ? neededDone(needsUnknown(rows, state.mcpSignin, runs, checked)) : null,
    now.neededOnly ? button({ variant: 'link', size: 'micro', label: 'Show all', name: 'Show all servers', id: 'signin-show-all', onclick: showAllRows }) : null,
    tools.length ? button({ label: grid ? 'By server' : 'Compare tools', id: 'signin-compare', size: 'small', onclick: changeView }) : null);
  if (!grid) {
    const servers = serverList(home, rows, visible);
    return h('div.page', {}, pageBands, h('div.scroll.signin-scroll.connections', { id: 'mcpsignin-scroll' },
      toolbar(), h('div.connection-scope', {}, checkScope(checked), reloadHelp(home, rows)),
      servers.length ? servers.slice(0, groups.main.length) : h('p.tone-muted', {}, 'No matching servers.'),
      groups.local && !query ? h('div.signin-local-head', {},
        fold({ id: 'signin-local-fold', toggleId: 'signin-local-toggle', label: `Local servers (${groups.local.length})`, open: now.localOpen,
          onToggle: open => { now.localOpen = open; rerender(); } }), localCard) : null,
      servers.slice(groups.main.length)));
  }
  const marks = visible.map(row => itemFile(signinFiles, 'mcp', row.id));
  const file = placePanel(signinFiles, marks);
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
    toolbar(uncheckedNote),
    h('table.signin-table', {},
      h('thead', {}, h('tr', {}, h('th.signin-name', { scope: 'col' }, 'MCP server'), ...tools.map(tool => columnHead(tool, checked.includes(tool), runs.includes(tool) ? checkLine(rows, [tool], openCode) : undefined, launchBlocked[tool])))),
      h('tbody', {}, ...mainRows),
      groups.local ? localFold(groups.local.length, tools.length + 1, localCard) : null,
      localRows ? h('tbody', { id: 'signin-local-rows' }, ...localRows) : null)));
}
