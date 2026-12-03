// A tool's Manage switch on Harnesses (in `.harness-bar`), in-place Manage on Overview's tools table, and what both share with
// History's Manage entries (historypage.ts managingRow): the switch; the question before a tool left out is managed again
// (askManage, manageQuestion, joiningWords; on a left-out tool's Harnesses page or Overview row, a single named item opens the
// tool's own copy and Central Knot's version, by its mark or the words before it (named), in one panel under the band or row via
// manageHarnessFile / manageOverviewFile and filepanel.ts); the click (manageTool); and the band after a click (doneWords). The engine
// is toolchoice.ts: chooseTools turns it, and what turning a left-out tool on would do there is its whatJoiningDoes, read for the
// question (main.ts `tools:joining`, a look and no pass) and again for the click, which turns nothing and asks again where that
// changed. The band says what the pass after the click did (main.ts `tools:manage`, `did`). The tool page is harnesspage.ts's.
import { acting, busy, clickResumes, focusWhenDone, KINDS, putHistory, rerender, setHome, state, tell, type PageKind } from './app.ts';
import { button, h, scrollIntoBox, toggle, type Child } from './dom.ts';
import { itemFile, leftOutFile, pagePlace, placePanel, type PagePlace } from './filepanel.ts';
import { itemKey, type ItemKind } from './library.ts';
import { kindOwnStopped } from './matrix.ts';
import { groupBy, plural } from './model.ts';
import { pageOfPart } from './pluginstatus.ts';
import type { DestinationResult, HarnessId, HomeView, JoinCounts, JoinItem, Reason } from './types.ts';
import { andList, autoAddName, fewNames, kindNames, kindNouns, NOTHING_CHANGED, rowNames, toolNames as names } from './words.ts';

/** Why no switch can be turned in this home, if so: preview only, or its record stops every write (each disabled switch's tooltip). */
export function manageLocked(home: HomeView): string | undefined {
  if (!home.sync.access.allowed) return 'Preview only: nothing is written here, so which tools are managed can’t change.';
  const gate = home.sync.gate;
  if (gate.state === 'stopped') return gate.reason;
  return undefined;
}

/**
 * The switch and its status in `.harness-bar`: Managed or Left out, with its concise hover (carrying the Resume clause when
 * leaving out also resumes sync). Every switch keeps its tool-named accessible label even when locked; the lock's reason comes
 * from toggle's whyOff (title and aria-description).
 */
export function manageRow(home: HomeView, tool: HarnessId): HTMLElement {
  const on = home.sync.managed.includes(tool), why = manageLocked(home), name = names[tool];
  const tip = on ? `Leave ${name} out. Its copies stay.${resumeWords(home)}` : `Review what managing ${name} would change.`;
  return h('div.harness-manage', {},
    h('span.harness-manage-head', {},
      toggle({ on, label: `Manage ${name}`, id: `manage-${tool}`, disabled: why ?? acting(), attrs: { title: tip, 'aria-description': tip }, onchange: next => void (next ? askManage(tool, HARNESS_MANAGE) : manageTool(tool, false, home.home)) }),
      h('span.harness-manage-label', {}, on ? 'Managed' : 'Left out')));
}

/** With Automatic sync off, what brings a tool turned on into line (a click's pass is about its own item: librarypass.ts PassOptions only). */
const SYNC_OFF = 'With Automatic sync off, Sync once brings it into line; a click on an item brings that item.';
/** In a home that waits for Resume, what a Manage click also does (its switch, question and History's Leave <tool> out again say it). */
export const resumeWords = (home: HomeView) => (home.sync.gate.state === 'needs-resume' ? ` ${home.sync.gate.reason} This click resumes sync.` : '');

/** Where a question is asked: a left-out tool's Harnesses page, an Overview tools-table row, or the id of a History entry. */
export const HARNESS_MANAGE = 'harnesses';
export const OVERVIEW_MANAGE = 'overview';
const onToolsRow = (at: string) => at === HARNESS_MANAGE || at === OVERVIEW_MANAGE;
/** What main read for a question (DesktopApi whatJoiningDoes): what managing the tool does there and whether plugins follow. */
type Forecast = { counts: JoinCounts; plugins: boolean };
/** `opener`: optional element id that opened the question (e.g. a result band's Manage <tool> again button); close returns focus there while enabled. */
type Question = { tool: HarnessId; home: string; at: string; opener?: string; read?: Forecast | { failed: string }; changed?: true };
/**
 * The one Manage question open: for `tool` in `home`, asked `at` Harnesses, Overview row, or a History entry, with what main
 * read (`read`, absent while it reads), `changed` once a click found that differed. Page-local and bound to the selected tool on
 * Harnesses: cleared on leaving the page, changing/losing the selected tool, changing home, and by any Manage click.
 */
let question: Question | undefined;
/** The open Manage question when it is showing for `tool` at `at` in `home` (selected on Harnesses, present, still left out, unlocked). */
const openQuestion = (home: HomeView, tool: HarnessId, at: string) =>
  question && question.tool === tool && question.at === at && question.home === home.home && !manageLocked(home)
  && !home.sync.managed.includes(tool) && (at !== HARNESS_MANAGE || state.harness === tool) && (!onToolsRow(at) || home.sync.present.includes(tool)) ? question : undefined;
/**
 * Harnesses and Overview as file panel places (filepanel.ts pagePlace): an item's mark opens Central Knot's stored version
 * alone; the left-out tool's copy has a mark of its own (filepanel.ts leftOutFile). Its open file goes with a new question and
 * a Manage click.
 */
const manageFiles = pagePlace('harnesses', { storedOnly: true });
// Keep the asking band in sight above its file panel.
manageFiles.reveal = () => requestAnimationFrame(() => {
  document.getElementById('file-panel-harnesses')?.scrollIntoView({ block: 'nearest' });
  scrollIntoBox(document.querySelector('.harness-out-ask.file-anchored'), 'nearest', 12);
});
const overviewManageFiles = pagePlace('overview', { storedOnly: true, panelId: 'file-panel-overview-manage' });
overviewManageFiles.reveal = () => requestAnimationFrame(() => {
  document.getElementById('file-panel-overview-manage')?.scrollIntoView({ block: 'nearest' });
  scrollIntoBox(document.querySelector('.tools-row-out.file-anchored'), 'nearest', 12);
});
let overviewOtherFile: PagePlace | undefined;
/** Pairs Overview's card/walkthrough file place with overviewManageFiles so opening one closes the other and Escape yields to either. */
export function pairOverviewFile(other: PagePlace) {
  overviewOtherFile = other;
  other.opening = () => { overviewManageFiles.view.openFile = undefined; overviewManageFiles.occurrenceId = undefined; };
  overviewManageFiles.opening = () => { other.view.openFile = undefined; other.occurrenceId = undefined; };
}
const letFileGo = (harnessOnly = false) => {
  manageFiles.view.openFile = manageFiles.occurrenceId = undefined;
  if (!harnessOnly) overviewManageFiles.view.openFile = overviewManageFiles.occurrenceId = undefined;
};
/** Drops the open Manage question and file panel: all with no argument, that tool's Harnesses question (`onlyTool`), or any question whose tool left `home`. */
export const forgetManageQuestion = (only?: HarnessId | HomeView) => {
  if (!only) { question = undefined; letFileGo(); }
  else if (typeof only === 'string') { if (question?.at === HARNESS_MANAGE && question.tool === only) { question = undefined; letFileGo(true); } }
  else if (question && onToolsRow(question.at) && question.home === only.home && !only.sync.present.includes(question.tool)) {
    letFileGo(question.at === HARNESS_MANAGE);
    question = undefined;
  }
};
/** A question's file marks, after the names they open: the tool's own copy (where it has one), Central Knot's version, and a single waiting item's version. */
type QuestionMarks = { copy?: HTMLElement; version?: HTMLElement; held?: HTMLElement };
function manageFileAt(place: PagePlace, at: string, home?: HomeView): { tool?: HarnessId; marks?: QuestionMarks; panel?: HTMLElement } {
  const open = home && question ? openQuestion(home, question.tool, at) : undefined;
  const counts = open?.read && 'counts' in open.read ? open.read.counts : undefined;
  const one = counts ? namedItem(counts) : undefined;
  const soleHeld = counts?.held?.length === 1 ? counts.held[0] : undefined;
  // Namespace Overview Manage marks apart from Overview's Most used marks so one stored item never collides on id or focus.
  const occ = at === OVERVIEW_MANAGE ? 'manage' : undefined;
  const copy = one?.present ? leftOutFile(place, one.kind, one.key, one.name, open!.tool, occ) : undefined;
  const version = one && one.does !== 'keep' ? itemFile(place, pageOfPart[one.kind], one.key, occ) : undefined;
  const held = soleHeld ? itemFile(place, pageOfPart[soleHeld.kind], soleHeld.key, occ) : undefined;
  const file = placePanel(place, [copy, version, held]);
  return copy || version || held ? { tool: open!.tool, marks: { copy: copy?.mark, version: version?.mark, held: held?.mark }, panel: file?.panel } : {};
}
/**
 * The open question's file marks and open panel for Harnesses (called on every Harnesses draw so placePanel forgets closed
 * marks; pass undefined when a left-out tool's page is not drawn, such as no home yet or a managed tool's page).
 */
export const manageHarnessFile = (home?: HomeView) => manageFileAt(manageFiles, HARNESS_MANAGE, home);
/** The open Overview row question's file marks and open panel (called on every Overview draw so placePanel forgets closed marks). */
export const manageOverviewFile = (home?: HomeView) => manageFileAt(overviewManageFiles, OVERVIEW_MANAGE, home);
/** A part of a question by id (`manage-<tool>-<part>`, `overview-manage-<tool>-<part>`, `history-manage-<part>-<entry>`), and what opened it. */
const partId = (open: Question, part: 'text' | 'cancel' | 'confirm' | 'close' | 'retry') =>
  (open.at === HARNESS_MANAGE ? `manage-${open.tool}-${part}` : open.at === OVERVIEW_MANAGE ? `overview-manage-${open.tool}-${part}` : `history-manage-${part}-${open.at}`);
const openerId = (open: Question) =>
  (open.at === HARNESS_MANAGE ? `manage-${open.tool}` : open.at === OVERVIEW_MANAGE ? `overview-manage-${open.tool}` : `history-${open.at}`);
const scrollQuestion = (open: Question) => {
  requestAnimationFrame(() => scrollIntoBox(document.getElementById(partId(open, 'text'))?.closest('.manage-question'), 'nearest', 12));
};
/** Draws `open` as the question, its Cancel focused (Close, where the read failed), and scrolls the question into view. */
const show = (open: Question) => {
  question = open;
  rerender();
  document.getElementById(partId(open, open.read && 'failed' in open.read ? 'close' : 'cancel'))?.focus();
  scrollQuestion(open);
};

/**
 * Asks before `tool` is managed again, `at` its Harnesses page, Overview row, or a History entry (`opener` names an alternate trigger
 * button, such as a result band's action, to return focus to on close): the question opens at once, saying it reads, then says
 * what managing it does there as main reads it now, nothing saved or fetched for it. No answer is no forecast: it says so, and offers no Manage.
 */
export async function askManage(tool: HarnessId, at: string, opener?: string) {
  const home = state.home;
  if (!home || manageLocked(home)) return;
  const visit = state.visit;
  const open: Question = { tool, home: home.home, at, ...(opener ? { opener } : {}) };
  letFileGo();
  show(open);
  const read = await window.centralKnot.whatJoiningDoes(tool, home.home).catch(() => null);
  if (question !== open || state.visit !== visit || state.home?.home !== home.home || (at === HARNESS_MANAGE && state.harness !== tool)) return;
  show({ ...open, read: read ?? { failed: `Couldn’t read what managing ${names[tool]} would do. Nothing was changed.` } });
}

/** Whether `question` is currently visible on the open page (so Escape never consumes a hidden question). */
const questionVisible = () => !!question && !!state.home && !!openQuestion(state.home, question.tool, question.at)
  && (question.at === HARNESS_MANAGE ? state.page === 'harnesses' : question.at === OVERVIEW_MANAGE ? state.page === 'overview' : state.page === 'history');

/**
 * Cancel, Close, a second press on Manage <tool>, or Escape while one is open: the question closes, and focus goes back to
 * `focusId` (when pressed on a toggle button) or what opened it (`opener` while still enabled on the page, else the row's or
 * tool page's Manage control). On Harnesses and Overview, an open file panel takes Escape first (filepanel.ts pagePlace); on History, the question takes Escape first.
 */
export function closeQuestion(focusId?: string) {
  const open = question;
  if (!open) return;
  question = undefined;
  letFileGo();
  rerender();
  const from = (focusId ?? open.opener) ? document.getElementById((focusId ?? open.opener)!) : null;
  (from && !(from as HTMLButtonElement).disabled ? from : document.getElementById(openerId(open)))?.focus();
}
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', event => {
    // Panel first on Harnesses and Overview (filepanel.ts window listener closes it); question first on History.
    const fileOpen = (state.page === 'harnesses' && !!manageFiles.view.openFile)
      || (state.page === 'overview' && !!(overviewManageFiles.view.openFile || overviewOtherFile?.view.openFile));
    if (event.key !== 'Escape' || event.defaultPrevented || !questionVisible() || fileOpen) return;
    event.preventDefault();
    closeQuestion();
  });
}

/**
 * The open question's band where it was asked (`at`), while `tool` is still left out in `home` and its switch can turn; else
 * nothing. On Overview and History it names the tool first (Harnesses already shows the tool's own page); a read that failed offers Close and Try again.
 */
export function manageQuestion(home: HomeView, tool: HarnessId, at: string, fileMarks?: QuestionMarks): HTMLElement | null {
  const open = openQuestion(home, tool, at), read = open?.read, name = names[tool];
  if (!open) return null;
  const failed = read && 'failed' in read ? read.failed : undefined;
  const text = !read ? `Reading ${name}…` : 'failed' in read ? read.failed : joiningWords(home, tool, read, !onToolsRow(at), fileMarks);
  const act = (part: 'cancel' | 'close' | 'retry' | 'confirm', label: string, onclick: () => void) =>
    button({ variant: part === 'confirm' ? 'primary' : 'outline', size: 'small', label, id: partId(open, part), disabled: part === 'confirm' && acting(), onclick });
  const line = h('span.band-text', { id: partId(open, 'text') }, open.changed ? h('strong.manage-question-changed', {}, 'Changed since this was read; nothing was written. ') : null,
    at === HARNESS_MANAGE || !read || failed ? null : h('strong', {}, `Managing ${name}: `), text);
  // With a file mark inside the text, name the group from the question's words alone so the mark's own label isn't read twice.
  const hasMark = !!(fileMarks?.copy || fileMarks?.version || fileMarks?.held);
  return h('div.band.manage-question', { role: 'group', ...(hasMark ? { 'aria-label': line.textContent ?? '' } : { 'aria-labelledby': partId(open, 'text') }) },
    line,
    h('span.manage-question-actions', {}, failed ? [act('close', 'Close', () => closeQuestion()), act('retry', 'Try again', () => void askManage(tool, at, open.opener))]
      : [act('cancel', 'Cancel', () => closeQuestion()), read && 'counts' in read ? act('confirm', `Manage ${name}`, () => void manageTool(tool, true, open.home, { read, at, opener: open.opener })) : null]));
}

function namedItem(counts: JoinCounts): JoinItem | undefined {
  const acts = counts.changing.filter(item => item.does !== 'take');
  return acts.length === 1 && acts[0]!.saves <= 1 ? acts[0] : undefined;
}
/** Scopes a kind's own stopped-record message to Central Knot's record for that kind (never denying writes other kinds make, or saying what hasn't run yet). */
function stoppedLine(kind: PageKind, reason: string, after: boolean): string {
  const cause = reason.replace(` ${NOTHING_CHANGED}`, '');
  const own = cause.replace(/^The /, 'Central Knot’s ');
  const many = kindNouns[kind].many;
  return cause === reason ? own : `${own} ${after ? `No ${many} were changed. Put the record back, then try again.` : `Central Knot won’t change ${many} until the record is put back.`}`;
}
/**
 * What managing `tool` again does there, as its question says (types.ts JoinCounts, read when asked), in the order it happens:
 * the one item it changes by name, or each kind of change counted (copies saved, then written, then removed); any items that
 * wait and why; what it takes in and leaves as the tool's own; a kind stopped on its own record or unread there; the plugins
 * it gets; Sync once with Automatic sync off; and the Resume the click makes. `onHistory`: asked on History, where a saved copy can be restored.
 */
function joiningWords(home: HomeView, tool: HarnessId, { counts, plugins }: Forecast, onHistory: boolean, marks?: QuestionMarks): Child[] {
  const n = names[tool], { written, kept, removed, found, takenIn, unread, held = [], stopped = [] } = counts;
  const restore = (them: boolean) => (onHistory ? ` (${them ? 'they' : 'it'} can be restored here)` : '');
  const one = namedItem(counts);
  const any = !!(one || kept || written || removed);
  // What it keeps, by kind: "other" only for a kind it named or counted an item of before.
  const before = new Set([...counts.changing, ...held].map(item => item.kind));
  const keeps = (Object.entries(found) as [ItemKind, number][]).map(([kind, count]) => {
    const nouns = kindNouns[pageOfPart[kind]];
    const other = before.has(kind) ? 'other ' : '';
    return plural(count, `${other}${nouns.one}`, `${other}${nouns.many}`);
  });
  const among = [...counts.changing, ...held].map(entry => ({ kind: pageOfPart[entry.kind], name: entry.name }));
  const oneNamed = one ? { ...one, name: rowNames([{ kind: pageOfPart[one.kind], name: one.name }], among)[0]! } : undefined;
  const sameSaved = one?.does === 'keep' && held.length === 1 && held[0]!.kind === one.kind && held[0]!.key === one.key;
  const waiting = [...groupBy(held, entry => entry.reason)].map(([reason, items]): Child[] => {
    const labels = rowNames(items.map(entry => ({ kind: pageOfPart[entry.kind], name: entry.name })), among);
    const subject = sameSaved ? 'Central Knot’s version' : fewNames(labels);
    return [held.length === 1 && marks?.held ? named(subject, marks.held) : subject, ` will wait: ${reason}`];
  });
  const unreadOther = unread.filter(kind => !held.some(entry => entry.kind === kind));
  const parts: (Child | Child[])[] = [
    ...(oneNamed ? [oneChange(n, oneNamed, restore(false), marks)] : []),
    !one && kept ? `Saves ${kept} of ${n}’s copies as ${kept === 1 ? 'a version' : 'versions'}${restore(kept > 1)}.` : '',
    !one && written ? `Writes Central Knot’s version of ${plural(written, 'item')} in ${n}.` : '',
    !one && removed ? `Removes ${n}’s ${removed === 1 ? 'copy of 1 item that is off' : `copies of ${removed} items that are off`}.` : '',
    ...waiting,
    any || unread.length || held.length || stopped.length ? '' : `Changes no item in ${n}.`,
    takenIn ? `Adds ${takenIn} of ${n}’s items to the Library because ‘${autoAddName}’ is on.` : '',
    keeps.length ? `${n} keeps ${andList(keeps)} as its own.` : '',
    ...stopped.map(({ kind, reason }) => stoppedLine(pageOfPart[kind], reason, false)),
    unreadOther.length ? `${n}’s ${andList(unreadOther.map(kind => kindNames[pageOfPart[kind]]))} couldn’t be read, so what it does to them isn’t known.` : '',
    plugins ? `${n} also gets each plugin that is on and not kept out of it.` : '', home.syncOn ? '' : SYNC_OFF,
  ].filter(Boolean);
  const out = parts.flatMap((part, at) => (at ? [' ', ...(Array.isArray(part) ? part : [part])] : Array.isArray(part) ? part : [part]));
  return resumeWords(home) ? [...out, resumeWords(home)] : out;
}
/**
 * What it does to the one item it changes in tool `n`, by the name its plan gave (JoinCounts changing), one copy saved at most;
 * each mark after the words naming what it opens (`copy`: the tool's, `version`: Central Knot's), which open it too (named). A
 * copy written over that Central Knot keeps already is said where its mark is (on History no mark is drawn: it says the write).
 */
function oneChange(n: string, { name, does, saves }: JoinItem, restore: string, { copy, version }: QuestionMarks = {}): Child[] {
  const saved = ['Saves ', named(`${n}’s copy of ${name}`, copy), ` as a version${restore}`];
  if (does === 'write') return saves ? [...saved, `, then replaces it in ${n} with `, named('Central Knot’s version', version, '.')]
    : ['Writes ', named(`Central Knot’s ${name}`, version), ...(copy ? [' over ', named(`${n}’s copy`, copy, '.')] : [` in ${n}.`])];
  if (does === 'remove') return saves ? [...saved, ', then removes it: ', named(name, version), ' is off.']
    : copy ? ['Removes ', named(`${n}’s copy of ${name}`, copy), ': ', named(name, version), ' is off.'] : ['Removes ', named(name, version), ` from ${n}: it is off.`];
  return [...saved, '.'];
}
/**
 * `words` and the file `mark` after them as one target: a click on the words presses the mark, which stays the one control (as
 * with a label, its keyboard use and the accessible text are unchanged). Before a full stop (`stop`), the words, the mark and
 * the stop keep to one line, the stop outside the target: only short words end a sentence here (Central Knot’s version,
 * <tool>’s copy), while an item's name, which can be long, never does. With no mark, the words alone.
 */
function named(words: string, mark?: HTMLElement, stop = ''): Child {
  if (!mark) return `${words}${stop}`;
  const target = h('span.manage-question-named', { onclick: (event: MouseEvent) => { if (!mark.contains(event.target as Node)) mark.click(); } }, words, mark);
  return stop ? h('span.manage-question-mark', {}, target, stop) : target;
}

/**
 * The Manage click, shared by Overview, Harnesses and History: chooseTools in main's queue, then the home (and History, when
 * open) read again, with the result shown on the page clicked. `asked`: for On, what its question showed and where. Where main
 * counts otherwise now (or no question was asked), nothing is turned and the question asks there (Overview's row on Overview,
 * its Harnesses page on Harnesses) with main's counts.
 */
export const manageTool = (tool: HarnessId, on: boolean, expectedHome: string, asked?: { read: Forecast; at: string; opener?: string }) => {
  // Before busy first draws, so a question asked again (`changed`) opens with no file.
  letFileGo();
  return busy(on ? `Managing ${names[tool]}…` : `Leaving ${names[tool]} out…`, async page => {
  const home = state.home!, visit = state.visit;
  question = undefined;
  const done = await window.centralKnot.manageTool(tool, on, clickResumes(home), expectedHome, asked?.read.counts);
  if (done.changed) {
    if (state.visit !== visit || state.page !== page || state.home?.home !== expectedHome || (page === 'harnesses' && state.harness !== tool)) return;
    question = { tool, home: expectedHome, at: asked?.at ?? (page === 'overview' ? OVERVIEW_MANAGE : HARNESS_MANAGE), ...(asked?.opener ? { opener: asked.opener } : {}), read: { counts: done.changed, plugins: asked?.read.plugins ?? false }, changed: true };
    focusWhenDone(partId(question, 'cancel'));
    scrollQuestion(question);
    return;
  }
  if (done.view) setHome(done.view, { reload: state.page !== 'history' });
  // Re-managing a tool opens its first tab (Skills) rather than a tab remembered before it was left out.
  if (on && done.view && state.harness === tool && done.view.sync.managed.includes(tool)) state.harnessTab = 'skills';
  if (done.view && state.page === 'history') {
    await putHistory();
    const latest = [...(state.history.data ?? [])].reverse().find(event => event.kind === 'managing' && event.managing?.tool === tool);
    if (latest) focusWhenDone(done.view.sync.present.includes(tool) && done.view.sync.managed.includes(tool) === latest.managing?.on ? `history-${latest.id}` : `history-row-${latest.id}`);
  }
  if (state.home?.home !== expectedHome || (page === 'harnesses' && (state.page !== 'harnesses' || state.harness !== tool))) return;
  const scoped = page === 'harnesses' ? { page, tool } : { page };
  if (done.stopped) return tell({ ...scoped, band: true, historyBand: true, warn: true, text: done.full ? done.stopped : `Nothing changed: ${done.stopped}` });
  const said = !on && page === 'harnesses' ? { text: `${names[tool]} is left out.` } : doneWords(tool, on, done.view?.syncOn ?? home.syncOn, done.did, on ? kindReasons(done.view, tool) : [], on ? done.added ?? 0 : 0);
  const act = !on && (page === 'harnesses' || page === 'overview') ? {
    label: `Manage ${names[tool]} again`, id: `manage-again-${tool}`,
    title: `Review what managing ${names[tool]} again would change before turning it back on.`,
    whyOff: () => {
      const now = state.home;
      return !now || now.home !== expectedHome || now.sync.managed.includes(tool) || !now.sync.present.includes(tool)
        ? `${names[tool]} is no longer left out in this home.` : manageLocked(now);
    },
    run: () => {
      const now = state.home;
      if (!now || now.home !== expectedHome || manageLocked(now) || now.sync.managed.includes(tool) || !now.sync.present.includes(tool)) return;
      void askManage(tool, page === 'overview' ? OVERVIEW_MANAGE : HARNESS_MANAGE, `manage-again-${tool}`);
    },
  } : undefined;
  const bandItems = on && (done.view?.syncOn ?? home.syncOn) ? manageBandItems(done.view, done.did, page === 'history') : undefined;
  tell({ ...scoped, band: true, historyBand: true, ...said, ...bandItems, ...(act ? { act } : {}), note: page === 'history' ? undefined : said.note });
});
};

/**
 * Reasons for kinds `tool` belongs to whose own record stopped writes (matrix.ts kindOwnStopped, scoped to that kind) or whose
 * folder/file in `tool` couldn't be read, kept apart so both reasons survive when both happen.
 */
function kindReasons(view: HomeView | null, tool: HarnessId): string[] {
  if (!view) return [];
  const reasons: string[] = [];
  for (const kind of KINDS) {
    const part = view[kind];
    if (!part.tools.includes(tool)) continue;
    if (kindOwnStopped(view, kind) && part.gate.state === 'stopped') reasons.push(stoppedLine(kind, part.gate.reason, true));
    if (part.unread.includes(tool)) reasons.push(part.unreadReasons?.[tool] ?? `${names[tool]}’s ${kindNames[kind]} couldn’t be read.`);
  }
  return reasons;
}

const listed = (clauses: string[]) => (clauses.length < 2 ? clauses.join('') : `${clauses.slice(0, -1).join(', ')} and ${clauses.at(-1)}`);
const heldOrFailed = (result: DestinationResult) => result.outcome === 'held' || result.outcome === 'failed';
/** Deduplicates `did` per kind and item (real write/removal superseding held/failed) and builds its kind-disambiguating label helper. */
function uniqueDid(did: readonly DestinationResult[]) {
  const byItem = new Map<string, DestinationResult>();
  for (const result of did) {
    const key = `${result.of ?? ''}\0${result.item}`, prev = byItem.get(key);
    if (!prev || (heldOrFailed(prev) && !heldOrFailed(result))) byItem.set(key, result);
  }
  const unique = [...byItem.values()];
  const among = unique.flatMap(result => (result.of ? [{ kind: result.of, name: result.item }] : []));
  const labelOf = (result: DestinationResult) => (result.of ? rowNames([{ kind: result.of, name: result.item }], among)[0]! : result.item);
  return { unique, labelOf };
}
/** Items named in a Manage result band (bold on every page, plus `rows` on History where bandMark draws its file mark). */
function manageBandItems(view: HomeView | null, did: readonly DestinationResult[], withRows: boolean) {
  const { unique, labelOf } = uniqueDid(did);
  const left = unique.filter(heldOrFailed);
  const changed = unique.filter(r => r.outcome === 'written' || r.outcome === 'removed');
  const picked = changed.length === 1 && !left.length ? changed : left;
  if (!picked.length) return undefined;
  const items = picked.map(labelOf);
  if (!withRows) return { items };
  const found = picked.filter((r): r is DestinationResult & { of: PageKind } => !!r.of);
  if (found.length !== picked.length) return { items };
  return { items, rows: found.map(r => ({ kind: r.of, key: view?.[r.of]?.items.find(fact => fact.name === r.item)?.key ?? itemKey(r.item) })) };
}
/**
 * The band after a click: for On, what the pass did in the tool, from its results (`did`), any whole-kind reasons
 * (`extraReasons`), and any items added to the Library (`added`), not what its question counted before.
 */
export function doneWords(tool: HarnessId, on: boolean, syncOn: boolean, did: readonly DestinationResult[],
  extraReasons: readonly string[] = [], added = 0): { text: string; reasons?: Reason[]; note?: string; warn?: boolean } {
  const name = names[tool];
  if (!on) return { text: `${name} is left out: Central Knot writes nothing there now. Its copies stay as they are, and every item stays as it is.` };
  if (!syncOn) return { text: `Central Knot manages ${name} now. ${SYNC_OFF}` };
  const { unique, labelOf } = uniqueDid(did);
  const written = unique.filter(r => r.outcome === 'written').length;
  const over = unique.filter(r => r.outcome === 'written' && r.replaced).length;
  const removed = unique.filter(r => r.outcome === 'removed').length;
  const left = unique.filter(heldOrFailed);
  const grouped = groupBy(left.filter(r => r.message), r => r.message);
  const extra = [...new Set(extraReasons)].filter(reason => reason && !grouped.has(reason));
  const reasons: Reason[] = [
    ...[...grouped].map(([message, items]): Reason => (grouped.size > 1 || extra.length > 0 ? [fewNames(items.map(labelOf)), `: ${message}`] : message)),
    ...extra,
  ];
  const addedText = added ? `Added ${added} of ${name}’s items to the Library because ‘${autoAddName}’ is on.` : '';
  const tail = {
    ...(written + removed + added > 0 ? { note: 'Each change there is in History.' } : {}),
    ...(reasons.length ? { reasons } : {}),
    ...(left.length || reasons.length ? { warn: true } : {}),
  };
  const leftWords = left.length ? `${fewNames(left.map(labelOf))} ${left.length === 1 ? 'wasn’t' : 'weren’t'} changed.` : '';
  const one = written + removed === 1 && !left.length ? unique.find(r => r.outcome === 'written' || r.outcome === 'removed') : undefined;
  const clauses = [
    written ? `Central Knot’s version written there for ${plural(written, 'item')}${over ? ` (${over} over ${name}’s ${over === 1 ? 'copy, saved as a version: History can restore it' : 'copies, saved as versions: History can restore them'})` : ''}` : '',
    removed ? (removed === 1 ? '1 copy of an item that is off removed' : `${removed} copies of items that are off removed`) : '',
  ].filter(Boolean);
  const body = one ? `: ${one.outcome === 'removed' ? `${one.item}, which is off, is removed there.`
    : one.replaced ? `${name}’s copy of ${one.item} is saved as a version (History can restore it), and Central Knot’s is written over it.`
    : `Central Knot’s ${one.item} is written there.`}`
    : clauses.length ? `: ${listed(clauses)}.${leftWords ? ` ${leftWords}` : ''}`
    : leftWords ? `. ${leftWords}` : added || extra.length ? '.' : '. No item there needed changing.';
  return { text: `Central Knot manages ${name} now${body}${addedText ? ` ${addedText}` : ''}`, ...tail };
}
