// Settings: Central Knot's own preferences, kept apart from the tools' settings. The main process stores them
// (app-settings.json) and applies them; this page shows them, one full-width row each, and changes one at a time. History's
// time control (historyWindowControl, openHistoryWindow) is shared with historypage.ts. Under "This
// home" sit two per-home switches: Add found items automatically, kept in the home's sync record (share.ts SyncRecord syncEverything)
// and switched through app.ts switchSyncEverything (its added lines, each with its own Undo, the items taken out earlier, and the
// found items waiting for a choice of copy: syncEverythingRow; each item's file mark opens its text under its line, and a
// result band naming one to four items opens in .bands under the band: settingsFiles → filepanel.ts), and Keep
// session costs, kept per canonical home in app-settings.json
// (sessionkeep.ts). Help's Log row also shows Central Knot's own log under it (Show log: its
// last lines, read by main.ts readLog, never stored); the log is written by main.ts log. A settings file that couldn't be read at
// launch is said in a note at the top (keptNote) until it is closed, and first on the Overview (overview.ts needsYou).
import { acting, addTakenOut, announce, forgetHistoryReads, historyReadFor, keepingBusy, loadHistory, machine, rerender, switchSessionCosts, switchSyncEverything, showPage, state, undoAdded, whyKindReadOnly, whyReadOnly } from './app.ts';
import { libraryCopyQuestion, onlyDismissed, outcomeBand } from './matrix.ts';
import { button, findInput, fold, h, icon, infoCardId, infoMark, toggle, type Child } from './dom.ts';
import { bandMark, itemFile, keptFile, namesMarked, pagePlace, placePanel, setFile, type FileMark } from './filepanel.ts';
import type { IconName } from './icons.ts';
import { clockTime, DAY_MS, dayAndTime, defaultHistoryDays, historyDayChoices, plural } from './model.ts';
import { useLatest } from './firstsetup.ts';
import { bulkUndoNote, takenOutEarlier, waitingForChoice, whatYesDoes, type TakenOut, type Waiting } from './setupcounts.ts';
import type { AppPreferences, Appearance, HistoryDays, HistoryPrune, HistoryWindowSaved, HomeView, LogTail, PluginTextFailure, PluginTextView, SignInPlace } from './types.ts';
import { addedUndo, entriesNow, everythingPlan } from './historyactions.ts';
import { libraryWords, sentences } from './libraryrow.ts';
import { buildWords, otherAppOffer, releasesPage, tagWords, updateStatus } from './updates.ts';
import { checkNow, settingUpdateButton, unsavedWork, updates } from './updateview.ts';
import { checkPluginsNow, checkedWords, pluginUpdates } from './pluginupdateview.ts';
import { autoAddName, kindNouns, pageNames } from './words.ts';
import { filterLog, formatUtc, groupBucket, groupEvidence, groupStatus, targetCountPhrase, targetEvidence, targetStatus, type LogAnalysis, type LogFilter, type LogSeverityFilter, type LogStatusFilter, type LogTarget, type MatchedLogGroup } from './logview.ts';

/** Settings as a file panel's place (filepanel.ts pagePlace): an added item's file opens under its line; a band's opens in .bands under the band. */
const settingsFiles = pagePlace('settings');

/** The settings as last read from the main process; undefined until the page has loaded them. */
let current: AppPreferences | undefined;

/**
 * A line beneath a row: a note on what its last action did (note: where it went; info: what is still to come), why it failed,
 * that the system ignored it (attention), or how the system has the setting now (system), with an `action` that takes the
 * person there; that the row's change is still under way (progress), or what it did that can't be seen in the row (done).
 * `detail` follows the text in the hint's colour. `about` is the row's value it describes, as `shownIn`.
 */
interface RowMessage { text: string; detail?: string; tone: 'note' | 'info' | 'failure' | 'attention' | 'system' | 'progress' | 'done'; action?: { label: string; run: () => void; title?: string; disabled?: boolean }; about?: string }
/** What each row's last action said, by row id. */
const messages = new Map<string, RowMessage>();
/** What each row shows of the settings, so a message can say which value it is about. */
const shownBy: Record<string, (settings: AppPreferences) => unknown> = { 'sign-in': settings => settings.signIn, appearance: settings => settings.appearance, history: settings => settings.historyDays, 'plugin-updates': settings => settings.pluginUpdates, 'plugin-text': settings => settings.pluginText, 'session-costs': () => `${state.home?.home ?? ''}:${!!state.home?.sessionCosts?.on}` };
const shownIn = (row: string, settings: AppPreferences | undefined) => settings && shownBy[row] ? JSON.stringify(shownBy[row](settings)) : undefined;
/** A message about a value its row no longer shows was settled by a newer read (put right in the system, changed from a menu). */
const settled = (row: string, message: RowMessage | undefined) => message?.about !== undefined && message.about !== shownIn(row, current);
/** Notes on something finished: one row acting clears the others', so the page says one thing at a time. A failure, or the system's answer, stays until put right. */
const finishedTones: RowMessage['tone'][] = ['note', 'info', 'done'];
function quietOtherRows(row: string) {
  let cleared = false;
  for (const [other, message] of messages) if (other !== row && finishedTones.includes(message.tone)) { messages.delete(other); cleared = true; }
  if (cleared) rerender();
}
/** Each row's newest action, so one that finishes late never sets or clears the message of a newer one. */
const attempts = new Map<string, number>();
let attempted = 0;
/** A shorter History window waiting for its confirming click; the select keeps showing the saved one until then. */
let shortening: HistoryDays | undefined;
/** A window change main is still carrying out (it may wait for a sync pass): until it's done the row can't start another. */
let updatingHistory = false;

/**
 * Answers from main can cross (a save, then the re-read main asks for after saving; a re-read when the window is focused while
 * a save waits in main's queue). Each answer gets a rank, and one ranked below the newest shown is never shown over it:
 * 1. A read's answer ranks by when it was asked.
 * 2. A save's answer ranks by when it arrived: main answers a save only after everything queued before it, so it is newer
 *    than any read answered while it waited.
 */
let ranked = 0;
let shownRank = 0;

/**
 * Shows settings from main unless a newer answer is already showing. A row's message is weighed against what the page shows,
 * so the page must not lag behind the save it reports on. Settings that match the page leave it alone: rebuilding it when the
 * window is focused would swallow the click that focused it. A row's message that the settings settle goes with it.
 */
function showNewest(settings: AppPreferences | null | undefined, rank: number) {
  if (!settings || rank < shownRank) return;
  shownRank = rank;
  const daysChanged = current !== undefined && current.historyDays !== settings.historyDays;
  if (state.historyDays !== settings.historyDays) state.historyDays = settings.historyDays;
  if (JSON.stringify(settings) === JSON.stringify(current)) return;
  current = settings;
  for (const [row, message] of messages) if (settled(row, message)) messages.delete(row);
  if (daysChanged && state.page === 'history') void loadHistory();
  rerender();
}

/** Shared label for the History retention selector on both History and Settings. */
const HISTORY_KEEP_LABEL = 'Keep history for';

/** Reads the settings for the page: when it opens, and when main says they changed or the window comes back. */
export async function loadSettings() {
  const rank = ++ranked;
  const settings = await window.centralKnot.getSettings();
  showNewest(settings, rank);
  return settings;
}

/** Opens History's own time control fresh: clears its last visit's outcome and open warning, keeping an in-flight save's attempt. */
export function openHistoryWindow() {
  messages.delete('history');
  shortening = undefined;
  if (!updatingHistory) attempts.delete('history');
}

/** Opens the page fresh: what the rows said last time (a failure since put right elsewhere, say) belongs to that visit. */
export function openSettings() {
  messages.clear();
  shortening = undefined;
  Object.assign(foldOpen, { 'taken-out': false, waiting: false });
  pluginTextFailuresOpen = dismissedTextOpen = false;
  retryingPluginText = false;
  choosingCopy = undefined;
  forgetHistoryReads();
  logAsked++;
  shownLog = undefined;
  resetLogUi();
  // An action still running from the last visit keeps its effect (a save still saves) but no longer speaks for its row, except
  // a History window change still under way: its outcome (removed, or couldn't be) is only ever said in that control.
  const updating = attempts.get('history');
  attempts.clear();
  if (updatingHistory && updating !== undefined) attempts.set('history', updating);
  void loadSettings();
}

/**
 * Runs one row's action (a save, a read of the log, Open log folder) and shows its outcome in that row: `work` returns a
 * message to show (or nothing), or throws, and `failure` puts why in plain words. A failure is about the value the row
 * showed when it began (still in effect). Only the row's newest attempt changes the row, and an outcome a newer read has
 * settled says nothing. It first clears the other rows' finished notes, so the page says one thing at a time. True when it
 * worked.
 */
async function act(row: string, work: () => Promise<RowMessage | undefined>, failure: (error: string) => string): Promise<boolean> {
  const mine = ++attempted;
  attempts.set(row, mine);
  quietOtherRows(row);
  const before = shownIn(row, current);
  let message: RowMessage | undefined;
  try { message = await work(); } catch (error) { message = { text: failure(String(error)), tone: 'failure', about: before }; }
  const worked = message?.tone !== 'failure';
  if (settled(row, message)) message = undefined;
  if (attempts.get(row) === mine && JSON.stringify(message) !== JSON.stringify(messages.get(row))) {
    if (message) messages.set(row, message); else messages.delete(row);
    rerender();
  }
  return worked;
}

/** The usual reasons a file can't be written, in plain words, with what to do about each. */
const writeProblems: [RegExp, string, string][] = [
  [/\b(EACCES|EPERM)\b/, 'Central Knot can’t write its settings file.', 'Check the file’s permissions, then try again.'],
  [/\bEROFS\b/, 'Central Knot’s settings are on a disk that can’t be written to.', 'Make it writable, then try again.'],
  [/\bENOSPC\b/, 'The disk is full.', 'Free up some space, then try again.'],
];

/**
 * A failed save in plain words: why (for the usual reasons), what is still in effect, and what to do. The error itself
 * stays out of the sentence; main has logged it, which the last resort points to.
 */
export function saveFailure(error: string, kept: string): string {
  const [, why, next] = writeProblems.find(([code]) => code.test(error)) ?? [, '', 'Try again. If it keeps failing, the log file says why.'];
  return [why ? `Couldn’t save: ${why}` : 'Couldn’t save this change.', kept, next].filter(Boolean).join(' ');
}

/** The settings in main's answer to a save: most saves answer with them alone, a History window change with what it pruned too. */
const savedIn = (answer: AppPreferences | HistoryWindowSaved) => 'settings' in answer ? answer.settings : answer;

/**
 * Saves one setting. Nothing changes on screen until main has saved it, so a failed save leaves the saved value showing.
 * `afterwards` says anything main's answer needs said in the row.
 */
const save = <Answer extends AppPreferences | HistoryWindowSaved>(row: string, change: () => Promise<Answer>, kept: string, afterwards = (_answer: Answer): RowMessage | undefined => undefined) =>
  act(row, async () => {
    const answer = await change();
    showNewest(savedIn(answer), ++ranked);
    return afterwards(answer);
  }, error => saveFailure(error, kept));

/** Opens the system's own place for it (main says which, in the system's words); where that fails, says the way there. */
const openSignInPlace = ({ open, unopened }: SignInPlace) => ({ label: open, run: () => void window.centralKnot.openSignInSettings().catch(() => announce(unopened)) });

/** Turns starting at sign-in on or off. The row then shows the system's answer, which has the last word. */
async function chooseSignIn(on: boolean): Promise<void> {
  const kept = current ? `Start at sign-in is still ${current.signIn.on ? 'on' : 'off'}.` : '';
  // A reason the system gives (off in Login Items, say) already shows in the row; a change it ignored without one is said here.
  await save('sign-in', () => window.centralKnot.setStartAtSignIn(on), kept, saved => {
    const { signIn } = saved;
    if (signIn.on === on || signIn.reason || !signIn.place) return undefined;
    return { text: signIn.place.unchanged, tone: 'attention', action: openSignInPlace(signIn.place), about: shownIn('sign-in', saved) };
  });
}

const appearances: { value: Appearance; label: string; glyph: IconName }[] = [
  { value: 'system', label: 'System', glyph: 'monitor' },
  { value: 'light', label: 'Light', glyph: 'sun' },
  { value: 'dark', label: 'Dark', glyph: 'moon' },
];
const appearanceLabel = (value: Appearance) => appearances.find(choice => choice.value === value)?.label;

/** Saves an appearance; the window follows it at once. */
async function chooseAppearance(appearance: Appearance): Promise<void> {
  const kept = current ? `${appearanceLabel(current.appearance)} is still in use.` : '';
  // Said for screen readers only: the chosen card already shows it.
  if (await save('appearance', () => window.centralKnot.setAppearance(appearance), kept)) announce(`Appearance: ${appearanceLabel(appearance)}.`, true);
}

/** The cards are one radio group: one Tab stop (the chosen card), arrow keys move to the next card and choose it. */
function moveAppearance(event: KeyboardEvent) {
  const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key];
  if (!step) return;
  event.preventDefault();
  const at = appearances.findIndex(choice => (event.target as HTMLElement).id === `appearance-${choice.value}`);
  const next = appearances[(at + step + appearances.length) % appearances.length].value;
  document.getElementById(`appearance-${next}`)?.focus();
  void chooseAppearance(next);
}

/** A longer window saves at once. A shorter one removes History for good, so the row asks first, and says so once. (The select works only once `current` is known.) */
function chooseHistoryDays(days: HistoryDays) {
  if (!current || updatingHistory) return;
  if (days >= current.historyDays) { void saveHistoryDays(days); return; }
  shortening = days;
  // What the row said last was about an earlier choice; the question replaces it, and is the one thing the page says now.
  messages.delete('history');
  quietOtherRows('history');
  rerender();
  document.getElementById('setting-history-question')?.scrollIntoView({ block: 'nearest' });
  announce(shortenQuestion(days), true);
}

/** Where a window of `days` starts, as of now, in the person's own date and time format (for post-save notes). */
const removedBefore = (days: HistoryDays) => new Date(Date.now() - days * DAY_MS).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shortenQuestion = (days: HistoryDays) =>
  `In every home, History entries older than ${days} days will be removed and can’t be restored.`;

/**
 * What a shorter window did to older History, as main reports it. Only 'done' says anything was removed (with a check); the
 * window is saved in every case, and History already shows only what it covers.
 */
const pruneNotes: Record<HistoryPrune, (before: string) => Pick<RowMessage, 'text' | 'detail' | 'tone'>> = {
  done: before => ({ text: `Saved. History before ${before} was removed.`, tone: 'done' }),
  // This build doesn't sync the home now (preview only, held, waiting for Resume, no record yet): History already shows only the
  // window, and nothing is removed until this build next records a change there, if it ever does.
  later: before => ({ text: `Saved. History before ${before} no longer shows, and Central Knot removes it the next time it records a change in this home.`, tone: 'info' }),
  'no-home': () => ({ text: 'Saved.', tone: 'info' }),
  failed: before => ({ text: `Saved, but History before ${before} couldn’t be removed.`, detail: 'Central Knot will try again the next time this home records a change. The log file says why.', tone: 'failure' }),
};

/**
 * Saves the window. Main may first wait for a sync pass, so meanwhile the row says it is updating and can't start another
 * change (the other rows still can). After a shorter window it says what became of the older History; main reports nothing
 * pruned for a longer window, or for a request a newer one overtook in its queue.
 */
async function saveHistoryDays(days: HistoryDays) {
  if (updatingHistory) return;
  const kept = current ? `History is still kept for ${current.historyDays} days.` : '';
  const before = removedBefore(days);
  shortening = undefined;
  updatingHistory = true;
  rerender();
  announce('Updating History…', true);
  try {
    await save('history', () => window.centralKnot.setHistoryDays(days), kept,
      ({ settings, pruned }) => pruned && { ...pruneNotes[pruned](before), about: shownIn('history', settings) });
  } finally {
    updatingHistory = false;
    rerender();
    // The select was disabled under the focus; it takes it back unless the person has moved on to another row.
    if (document.activeElement === document.body) document.getElementById('history-days')?.focus();
  }
}

/** Closes the row's question, writing nothing; the select, where it started, takes the focus back. */
function closeShortening() {
  shortening = undefined;
  rerender();
  document.getElementById('history-days')?.focus();
}
const cancelOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && shortening) { event.preventDefault(); closeShortening(); } };

/** The row's question before a shorter window removes anything: age limit, that it can't be undone, and effect in any other home. */
function shortenConfirmation(days: HistoryDays): HTMLElement {
  return h('div.setting-confirm', { id: 'setting-history-question', role: 'group', 'aria-labelledby': 'history-shorten-text', onkeydown: cancelOnEscape },
    h('div.setting-confirm-body', {},
      icon('circle-alert', 16, 'tone-danger'),
      h('p.setting-confirm-text', { id: 'history-shorten-text' }, shortenQuestion(days))),
    h('div.setting-confirm-actions', {},
      button({ variant: 'danger', size: 'small', label: `Shorten to ${days} days`, id: 'history-shorten', onclick: () => void saveHistoryDays(days) }),
      // Says what it keeps: the saved window, which the select still shows.
      button({ variant: 'outline', size: 'small', label: `Keep ${current!.historyDays} days`, id: 'history-shorten-cancel', onclick: closeShortening })));
}

/** The History retention select shared by Settings and History; disabled until settings load and while saving. */
const historySelect = (labelId: string): HTMLElement => h('span.select', {},
  h('select', { id: 'history-days', 'aria-labelledby': labelId, 'aria-describedby': updatingHistory ? 'setting-history-notice' : undefined, disabled: !current || updatingHistory,
    onchange: (event: Event) => chooseHistoryDays(Number((event.target as HTMLSelectElement).value) as HistoryDays), onkeydown: cancelOnEscape },
  historyDayChoices.map(days => h('option', { value: String(days), selected: days === (current?.historyDays ?? state.historyDays ?? defaultHistoryDays) }, `${days} days`))),
  icon('chevrons-up-down', 14));
const historyNotice = (): RowMessage | undefined => (updatingHistory ? { text: 'Updating History…', tone: 'progress' } : undefined);

/** History's own time control ("Keep history for [30 days ▾]"), sharing Settings' label, choices, warning, save and outcomes; with `lead`, forms History's top toolbar. */
export function historyWindowControl(...lead: Child[]): HTMLElement {
  const message = messages.get('history');
  const notice = historyNotice();
  const row = h('div.history-keep-row', {}, h('label.history-keep-label', { id: 'history-keep-label', for: 'history-days' }, HISTORY_KEEP_LABEL), historySelect('history-keep-label'));
  return h(`div.history-keep${lead.length ? '.toolbar.history-toolbar' : ''}`, { id: 'history-keep' },
    lead.length ? h('div.history-keep-bar', {}, ...lead, row) : row,
    message && messageLine(message, { id: 'setting-history-message' }),
    notice && messageLine(notice, { id: 'setting-history-notice', announce: true }),
    shortening && shortenConfirmation(shortening));
}

/** Opens the log's folder in the file manager. Where the log could not be selected there, the row names the file to look for. */
const openLogFolder = () => act('log', async () => {
  const opened = await window.centralKnot.openLogFolder();
  if (opened.selected) return undefined;
  return { text: opened.logged ? 'Opened the log’s folder. The file is central-knot.log.' : 'Opened the log’s folder. Nothing has been logged yet.', tone: 'note' };
}, () => 'Couldn’t open the log’s folder. Try again.');

/**
 * The log shown under its row, from Show log until Hide log or the page is opened afresh: how many of its last lines were
 * asked for, and main's answer. Never stored. Show log asks for LOG_LINES, and each "Show earlier lines" for LOG_LINES more.
 */
let shownLog: { count: number; tail: LogTail } | undefined;
const LOG_LINES = 200;
const LOG_REPO_PAGE = 25;
/** The newest read or Hide log, so a read that answers late never shows the log again or over a newer read. */
let logAsked = 0;
type LogViewMode = 'summary' | 'raw';
type LogGroupUi = { open?: boolean; allMatches?: boolean; allRepos?: boolean };
let logView: LogViewMode = 'summary';
let logFilter: LogFilter = { query: '', severity: 'all', status: 'all' };
const logGroupUi = new Map<string, LogGroupUi>();

function resetLogUi() {
  logView = 'summary';
  logFilter = { query: '', severity: 'all', status: 'all' };
  logGroupUi.clear();
}

function setLogFilter(next: LogFilter, queryChanged = false) {
  logFilter = next;
  if (queryChanged) logGroupUi.clear();
  rerender();
}

function setLogView(mode: LogViewMode) {
  if (logView === mode) return;
  logView = mode;
  rerender();
  document.getElementById(`log-view-${mode}`)?.focus({ preventScroll: true });
}

/**
 * Shows the log under its row, as main reads it (main.ts readLog). Opening in Summary brings the log block into view without
 * scrolling past its top groups; Refresh in Raw mode scrolls to the newest line (`log-end`); earlier lines keep the place.
 */
async function showLog(count: number, toNewest: boolean, opening = false) {
  const mine = ++logAsked;
  let focusInLog = false;
  const worked = await act('log', async () => {
    const tail = await window.centralKnot.readLog(count).catch(error => {
      if (mine === logAsked) {
        focusInLog = !!document.getElementById('setting-log-lines')?.contains(document.activeElement);
        shownLog = undefined;
        resetLogUi();
        rerender();
      }
      throw error;
    });
    if (mine !== logAsked) return undefined;
    const onEarlier = document.activeElement?.id === 'log-earlier';
    shownLog = { count, tail };
    rerender();
    if (onEarlier && !tail.earlier) document.getElementById('log-text')?.focus({ preventScroll: true });
    const page = document.getElementById('settings-scroll');
    const padBottom = page && typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(page).paddingBottom) || 0 : 0;
    if (logView === 'raw' && toNewest && page) {
      const end = document.getElementById('log-end');
      if (end) {
        const below = end.getBoundingClientRect().bottom + padBottom - page.getBoundingClientRect().bottom;
        if (below > 0) page.scrollTop += below;
      }
    } else if (opening && page) {
      const box = document.getElementById('setting-log-lines'), row = document.getElementById('setting-log');
      if (box && row) {
        const view = page.getBoundingClientRect(), boxRect = box.getBoundingClientRect(), rowRect = row.getBoundingClientRect();
        if (boxRect.bottom + padBottom > view.bottom) {
          const want = Math.min(boxRect.bottom + padBottom - view.bottom, Math.max(0, rowRect.top - view.top - 12));
          if (want > 0) page.scrollTop += want;
        }
      }
    }
    return undefined;
  }, () => 'Couldn’t read the log. Try again, or open its folder.');
  if (!worked && focusInLog && mine === logAsked) document.getElementById('show-log')?.focus({ preventScroll: true });
}
/** Hide log: the block goes, filters reset, and a read still under way no longer shows it. From the foot, focus returns to Show log. */
function hideLog() {
  const fromFoot = document.activeElement?.id === 'log-foot-show-log';
  logAsked++;
  shownLog = undefined;
  resetLogUi();
  rerender();
  if (fromFoot) document.getElementById('show-log')?.focus();
}

/**
 * The log's buttons, built here for both places they show: its row (Show log or Hide log, Open log folder), and, while the log
 * is shown, the foot of its lines (Refresh log first). The foot's ids start `log-foot-`.
 */
function logButtons(at: 'row' | 'foot'): HTMLElement {
  const shown = shownLog, id = (name: string) => (at === 'row' ? name : `log-foot-${name}`);
  return h('div.setting-actions', {},
    at === 'foot' && shown ? button({ variant: 'outline', icon: 'refresh-cw', label: 'Refresh log', id: 'log-refresh', onclick: () => void showLog(shown.count, logView === 'raw') }) : null,
    button({ variant: 'outline', label: shown ? 'Hide log' : 'Show log', id: id('show-log'), onclick: () => (shown ? hideLog() : void showLog(LOG_LINES, false, true)),
      attrs: { 'aria-expanded': String(!!shown), 'aria-controls': shown ? 'setting-log-lines' : undefined, 'aria-describedby': infoCardId('setting-log-info') } }),
    button({ variant: 'outline', label: 'Open log folder', id: id('open-log-folder'), onclick: () => void openLogFolder(), attrs: { 'aria-describedby': infoCardId('setting-log-info') } }));
}

function logRepoRow(groupId: string, index: number, target: LogTarget, groupMessage: string): HTMLElement {
  const badge = targetStatus(target);
  const extraPlugins = !target.plugin && target.plugins?.length
    ? (target.plugins.length <= 2 ? target.plugins.join(', ') : `${target.plugins.slice(0, 2).join(', ')} +${target.plugins.length - 2}`)
    : undefined;
  return h('li.log-repo-row', { id: `log-repo-${groupId}-${index}`, tabindex: '-1' },
    h('div.log-repo-head', {},
      h('span.log-repo-id', {},
        h('span.log-repo-name.mono', { title: target.repo }, target.repoLabel),
        target.ref ? h('span.log-repo-ref.mono', { title: `Ref: ${target.ref}` }, `@${target.ref}`) : null,
        target.plugin ? h('span.log-repo-plugin', {}, `plugin: ${target.plugin}`) : null,
        extraPlugins ? h('span.log-repo-plugin', { title: target.plugins!.join(', ') }, `plugins: ${extraPlugins}`) : null),
      h(`span.log-badge.log-status-${badge.tone}`, {}, badge.label)),
    h('p.log-repo-evidence', {}, targetEvidence(target)),
    target.message && target.message !== groupMessage ? h('p.log-repo-message', {}, target.message) : null);
}

function logGroupCard({ group, matchedTargets, narrowed }: MatchedLogGroup): HTMLElement {
  const ui = logGroupUi.get(group.id);
  const showingAllRepos = !!ui?.allRepos;
  const targetsToShow = !narrowed || showingAllRepos ? group.targets : matchedTargets;
  const unpaginated = showingAllRepos || (narrowed && !!ui?.allMatches);
  const hasExpandable = group.targets.length > 0 || !!group.detail;
  const isOpen = ui?.open ?? narrowed;
  const updateUi = (patch: Partial<LogGroupUi>) => { logGroupUi.set(group.id, { ...logGroupUi.get(group.id), ...patch }); rerender(); };
  const visibleTargets = unpaginated ? targetsToShow : targetsToShow.slice(0, LOG_REPO_PAGE);
  const remaining = targetsToShow.length - visibleTargets.length;
  const badge = groupStatus(group);
  const phrase = targetCountPhrase(group);
  const toggleLabel = group.targets.length
    ? (narrowed && !showingAllRepos
      ? `${isOpen ? 'Hide' : 'Show'} ${matchedTargets.length} of ${phrase} matching search`
      : `${isOpen ? 'Hide' : 'Show'} ${phrase}`)
    : `${isOpen ? 'Hide' : 'Show'} details`;
  const countsText = group.targets.length ? `${plural(group.occurrences, 'occurrence')} · ${phrase}` : plural(group.occurrences, 'occurrence');
  const showAllRepos = () => {
    updateUi({ open: true, allRepos: true });
    document.getElementById(`log-group-toggle-${group.id}`)?.focus({ preventScroll: true });
  };
  const showMoreTargets = () => {
    const firstNew = visibleTargets.length;
    updateUi(narrowed && !showingAllRepos ? { open: true, allMatches: true } : { open: true, allRepos: true });
    (document.getElementById(`log-repo-${group.id}-${firstNew}`) ?? document.getElementById(`log-group-toggle-${group.id}`))?.focus({ preventScroll: true });
  };

  return h(`article.log-group.log-group-${group.severity}${group.resolved ? '.log-group-resolved' : ''}`, { id: `log-group-${group.id}` },
    h('div.log-group-head', {},
      h('div.log-group-badges', {},
        h(`span.log-badge.log-sev-${group.severity}`, {},
          icon(group.severity === 'error' ? 'circle-alert' : 'triangle-alert', 12),
          group.severity === 'error' ? 'Error' : 'Warning'),
        h(`span.log-badge.log-status-${badge.tone}`, {}, badge.label),
        h('span.log-op', {}, group.op.replace(/-/g, ' '))),
      h('div.log-group-meta', {},
        h('span.log-group-counts', {}, countsText),
        group.lastAt ? h('span.log-time', { title: group.lastAt }, formatUtc(group.lastAt)) : null)),
    h('p.log-group-message', {}, group.message),
    h('p.log-group-evidence', {}, groupEvidence(group)),
    hasExpandable ? h('div.log-group-controls', {},
      h('button.log-group-toggle', {
        type: 'button', id: `log-group-toggle-${group.id}`, 'aria-expanded': String(isOpen), 'aria-controls': isOpen ? `log-group-body-${group.id}` : undefined,
        onclick: () => updateUi({ open: !isOpen }),
      }, icon(isOpen ? 'chevron-down' : 'chevron-right', 14), h('span', {}, toggleLabel)),
      narrowed && !showingAllRepos && group.targets.length > matchedTargets.length
        ? button({ variant: 'link', size: 'small', label: `Show all ${phrase}`, id: `log-group-all-${group.id}`, onclick: showAllRepos })
        : null) : null,
    hasExpandable && isOpen ? h('div.log-group-body', { id: `log-group-body-${group.id}` },
      group.targets.length
        ? [
          h('ul.log-repo-list', {}, visibleTargets.map((target, index) => logRepoRow(group.id, index, target, group.message))),
          remaining > 0 ? h('div.log-repo-more', {},
            button({ variant: 'link', size: 'small', label: narrowed && !showingAllRepos ? `Show all ${targetsToShow.length} matches` : `Show all ${phrase}`, id: `log-group-more-${group.id}`, onclick: showMoreTargets })) : null,
        ]
        : h('pre.log-group-detail', { id: `log-group-detail-${group.id}` }, group.detail!)) : null);
}

function logToolbar(analysis: LogAnalysis, shownCount: number, hasFilters: boolean): HTMLElement {
  let errorCount = 0, warnCount = 0;
  const buckets: Record<Exclude<LogStatusFilter, 'all'>, number> = { active: 0, resolved: 0, logged: 0, superseded: 0 };
  for (const g of analysis.groups) {
    if (g.severity === 'error') errorCount++; else warnCount++;
    buckets[groupBucket(g)]++;
  }
  const statusOptions: [LogStatusFilter, string][] = [
    ['all', `All statuses (${analysis.groups.length})`],
    ['active', `Active (${buckets.active})`],
    ['resolved', `Resolved (${buckets.resolved})`],
    ['logged', `Logged (${buckets.logged})`],
    ...(buckets.superseded > 0 || logFilter.status === 'superseded' ? [['superseded', `Superseded (${buckets.superseded})`] as [LogStatusFilter, string]] : []),
  ];
  return h('div.log-toolbar', {},
    h('div.find.log-find', {},
      icon('search', 14, 'find-glyph'),
      findInput({
        id: 'log-find', label: 'Search log', placeholder: 'Search errors, causes, repos…', value: logFilter.query,
        onInput: query => setLogFilter({ ...logFilter, query }, true),
        onKeydown: event => {
          if (event.key === 'Escape' && logFilter.query) {
            event.preventDefault();
            setLogFilter({ ...logFilter, query: '' }, true);
            document.getElementById('log-find')?.focus();
          }
        },
      }),
      logFilter.query
        ? button({ variant: 'ghost', size: 'micro', icon: 'x', name: 'Clear search', id: 'log-find-clear',
          onclick: () => { setLogFilter({ ...logFilter, query: '' }, true); document.getElementById('log-find')?.focus(); } })
        : null),
    h('span.result-count', { id: 'log-find-count', role: 'status' }, hasFilters ? `${shownCount} of ${analysis.groups.length}` : ''),
    h('span.select.select-bar.log-select', {},
      h('select', {
        id: 'log-filter-severity', 'aria-label': 'Filter by severity',
        onchange: (event: Event) => setLogFilter({ ...logFilter, severity: (event.target as HTMLSelectElement).value as LogSeverityFilter }),
      },
      ([
        ['all', `All severities (${analysis.groups.length})`],
        ['error', `Errors (${errorCount})`],
        ['warning', `Warnings (${warnCount})`],
      ] as [LogSeverityFilter, string][]).map(([value, label]) => h('option', { value, selected: logFilter.severity === value }, label))),
      icon('chevrons-up-down', 14)),
    h('span.select.select-bar.log-select', {},
      h('select', {
        id: 'log-filter-status', 'aria-label': 'Filter by status',
        onchange: (event: Event) => setLogFilter({ ...logFilter, status: (event.target as HTMLSelectElement).value as LogStatusFilter }),
      },
      statusOptions.map(([value, label]) => h('option', { value, selected: logFilter.status === value }, label))),
      icon('chevrons-up-down', 14)));
}

/**
 * The log under its row: Summary view (root-cause failure groups, severity, active vs resolved status with evidence,
 * expandable affected-repository lists, filtering and search) and Raw log view (exact chronological tail with earlier lines,
 * UTC timestamps and existing buttons in `log-end`).
 */
function logBlock({ count, tail: { lines, earlier, analysis } }: NonNullable<typeof shownLog>): HTMLElement {
  const foot = h('div.setting-log-foot', { id: 'log-end' }, lines.length ? h('p.setting-log-note', {}, 'Times are in UTC, as the file has them.') : null, logButtons('foot'));
  if (!lines.length) return h('div.setting-log', { id: 'setting-log-lines' }, h('p.setting-log-note', {}, 'Nothing has been logged yet.'), foot);

  const orphanNote = analysis.leadingOrphan ? ' · oldest entry is incomplete' : '';
  const modeBar = h('div.log-mode-bar', {},
    h('div.kind-switch', { role: 'group', 'aria-label': 'Log view' },
      h(`button.kind-seg${logView === 'summary' ? '.kind-seg-on' : ''}`, {
        type: 'button', id: 'log-view-summary', 'aria-pressed': String(logView === 'summary'), onclick: () => setLogView('summary'),
      }, 'Summary'),
      h(`button.kind-seg${logView === 'raw' ? '.kind-seg-on' : ''}`, {
        type: 'button', id: 'log-view-raw', 'aria-pressed': String(logView === 'raw'), onclick: () => setLogView('raw'),
      }, 'Raw log')),
    logView === 'summary'
      ? h('p.log-window-note', { id: 'log-window-note' },
        analysis.earlierUnanalyzed > 0
          ? `Analyzed newest ${analysis.analyzedLines.toLocaleString()} of ${analysis.totalLines.toLocaleString()} lines (${analysis.earlierUnanalyzed.toLocaleString()} earlier not included${analysis.firstAt ? `; from ${formatUtc(analysis.firstAt)}` : ''})${orphanNote}.`
          : `Analyzed all ${plural(analysis.analyzedLines, 'line')}${analysis.firstAt ? ` (from ${formatUtc(analysis.firstAt)})` : ''}${orphanNote}.`)
      : h('p.log-window-note', { id: 'log-raw-window-note' }, `Showing last ${plural(lines.length, 'line')} of ${analysis.totalLines.toLocaleString()}.`));

  if (logView === 'raw') {
    return h('div.setting-log', { id: 'setting-log-lines' },
      modeBar,
      earlier
        ? button({ variant: 'link', size: 'small', label: `Show ${plural(Math.min(earlier, LOG_LINES), 'earlier line')}`, id: 'log-earlier', onclick: () => void showLog(count + LOG_LINES, false) })
        : h('p.setting-log-note', {}, 'This is the start of the log.'),
      h('pre.setting-log-text', { id: 'log-text', tabindex: '0', 'aria-label': 'Central Knot’s log' }, lines.join('\n')),
      foot);
  }

  if (!analysis.groups.length) {
    return h('div.setting-log', { id: 'setting-log-lines' },
      modeBar,
      h('div.log-empty', { id: 'log-empty-state' },
        h('p.log-empty-text', {}, 'No errors or warnings in the analyzed log.'),
        button({ variant: 'link', size: 'small', label: 'View raw log', id: 'log-empty-raw', onclick: () => setLogView('raw') })),
      foot);
  }

  const filtered = filterLog(analysis, logFilter);
  const hasFilters = !!logFilter.query.trim() || logFilter.severity !== 'all' || logFilter.status !== 'all';
  const body = !filtered.length
    ? h('div.log-empty', { id: 'log-empty-state' },
      h('p.log-empty-text', {}, 'No log entries match the current filter.'),
      hasFilters ? button({ variant: 'link', size: 'small', label: 'Clear filters', id: 'log-clear-filters',
        onclick: () => { setLogFilter({ query: '', severity: 'all', status: 'all' }, true); document.getElementById('log-find')?.focus(); } }) : null)
    : h('div.log-groups', { id: 'log-groups' }, filtered.map(logGroupCard));

  return h('div.setting-log', { id: 'setting-log-lines' }, modeBar, logToolbar(analysis, filtered.length, hasFilters), body, foot);
}

const messageLook: Record<RowMessage['tone'], { glyph: IconName; role: 'status' | 'alert' }> = {
  note: { glyph: 'folder-open', role: 'status' }, info: { glyph: 'info', role: 'status' }, failure: { glyph: 'circle-alert', role: 'alert' },
  attention: { glyph: 'info', role: 'status' }, system: { glyph: 'info', role: 'status' }, progress: { glyph: 'clock', role: 'status' }, done: { glyph: 'check', role: 'status' },
};
/**
 * One line beneath a row, its action after the text. `id` (from the row) also names the action, so focus on it survives a
 * redraw. `announce` false for a line that describes the row's state rather than news to announce.
 */
function messageLine({ text, detail, tone, action }: Omit<RowMessage, 'text'> & { text: Child | Child[] }, { id, announce = true, anchored = false, outline = false }: { id: string; announce?: boolean; anchored?: boolean; outline?: boolean }): HTMLElement {
  const { glyph, role } = messageLook[tone];
  const act = action && (outline
    ? button({ variant: 'outline', size: 'micro', label: action.label, id: `${id}-action`, disabled: action.disabled, onclick: action.run, attrs: { title: action.title } })
    : h('button.text-action', { type: 'button', id: `${id}-action`, title: action.title, disabled: action.disabled, onclick: action.run }, action.label));
  return h(`p.setting-message.setting-${tone}${anchored ? '.file-anchored' : ''}`, { id, role: announce ? role : undefined }, icon(glyph, 14),
    h('span.setting-message-body', {}, h('span.setting-message-text', {}, text, detail && [' ', h('span.setting-message-detail', {}, detail)]), act));
}

/**
 * One setting: its name (with an optional info mark after it) and optional hint at the left, its control at the right (under
 * them on a narrow page), and beneath both, on lines of their own so the control never moves when they come or go: what its
 * last action said, `notice`, what needs the person about its current state, and `below`, what else the row shows under them:
 * a question it asks before it acts, or what its setting just did.
 */
function settingRow(id: string, title: string, hint: string | undefined, control: HTMLElement, notice?: RowMessage, below?: Child | Child[], info?: string): HTMLElement {
  const message = messages.get(id);
  return h('div.setting-row', { id: `setting-${id}` },
    h('div.setting-text', { 'data-info-block': true },
      h('div.setting-title', {}, h('span', { id: `setting-${id}-title` }, title), info ? infoMark(`setting-${id}-info`, title, info) : null),
      hint ? h('p.setting-hint', { id: `setting-${id}-hint` }, hint) : null),
    h('div.setting-control', {}, control),
    message && messageLine(message, { id: `setting-${id}-message` }),
    notice && messageLine(notice, { id: `setting-${id}-notice`, announce: notice.tone === 'progress' }),
    below);
}

/**
 * Updates: the build in use, Check now and the Update button, what the last check or update found, and why this copy can't
 * update itself, with the release page instead. Not shown where there are no releases (only Macs and Linux have them).
 */
function updatesRow(): HTMLElement | null {
  const view = updates.view;
  if (!view?.shown) return null;
  const checks = !!view.tag && view.reason?.key !== 'dev' && view.reason?.key !== 'untagged';
  const hint = `This is Central Knot ${buildWords(view)}.`;
  // A restart held for unsaved work says so here too, not only on the button.
  const held = view.step === 'ready' && view.available ? unsavedWork() : undefined;
  const shown = updates.checking && !view.step ? { ...view, checking: true, failed: undefined } : view;
  const { page: about, ...status } = (held ? { text: `${tagWords(view.available!.tag)} is ready. ${held}`, tone: 'info' as const, page: view.available!.page } : updateStatus(shown)) ?? {};
  const page = view.available?.page;
  const other = otherAppOffer(view);
  const otherNotice = !!other && 'tone' in status && status.tone === 'info';
  const openOffer = page ? { label: 'Open release page', run: () => void window.centralKnot.openExternal(page) } : undefined;
  const notice: RowMessage | undefined = 'text' in status ? { ...status, action: otherNotice
    ? openOffer
    : !other && about && !view.reason ? { label: status.tone === 'failure' ? 'Open the release page' : 'Release notes', run: () => void window.centralKnot.openExternal(about) } : undefined } : undefined;
  const below = other
    ? (!otherNotice ? messageLine({ text: other, tone: 'info', action: openOffer }, { id: 'setting-updates-offer', announce: false }) : undefined)
    : (view.reason ? messageLine({ text: view.reason.text, tone: 'attention', action: { label: page ? `Open ${tagWords(view.available!.tag)}’s page` : 'Open the releases page', run: () => void window.centralKnot.openExternal(page ?? releasesPage) } },
      { id: 'setting-updates-reason', announce: false }) : undefined);
  const described = ['setting-updates-hint', notice && 'setting-updates-notice', below?.id].filter(Boolean).join(' ');
  return settingRow('updates', 'Updates', hint,
    h('div.setting-actions', {},
      settingUpdateButton(),
      checks ? button({ variant: 'outline', label: 'Check now', name: 'Check now for updates', id: 'check-updates', disabled: updates.checking || view.checking || !!view.step, onclick: () => void checkNow(), attrs: { 'aria-describedby': described } }) : null),
    notice, below);
}

/** Turns automatic plugin updates on or off. Turned on, main checks at once if the last check is long enough ago. */
async function choosePluginUpdates(on: boolean): Promise<void> {
  const kept = current ? `Plugins are still ${current.pluginUpdates ? 'updated automatically' : 'updated only when you choose Update'}.` : '';
  if (await save('plugin-updates', () => window.centralKnot.setPluginUpdates(on), kept)) {
    announce(!on ? 'Manual plugin updates only.' : pluginUpdates.view?.paused
      ? 'Automatic plugin updates will resume with Automatic sync.' : 'Automatic plugin updates on.', true);
  }
}

/** What the plugin-updates card says: only claims the four-hour schedule while true, "window closed too" only with a tray, and while paused explains comparison without repeating the paused line. */
function pluginUpdatesCard(on: boolean, paused: boolean, hasTray: boolean): string {
  const staysOff = 'A plugin you turned off stays off.';
  if (on && paused) return `Check for updates compares versions and files. Apply updates separately. ${staysOff}`;
  const when = hasTray ? ', window closed too' : ' while this window stays open';
  const schedule = `every four hours (soon after opening when one is due)${when}.`;
  return `${on ? 'Checks' : 'When on, checks'} ${schedule}${paused ? ' It waits while Automatic sync is off.' : ''} ${staysOff}`;
}

/**
 * Plugins: automation, irreversible native updates, manual comparison and the last result
 * (the note on the Plugins page says which plugins).
 */
function pluginUpdatesRow(): HTMLElement {
  const on = !!current?.pluginUpdates;
  const view = pluginUpdates.view;
  const paused = view ? view.paused : state.home ? !state.home.syncOn : false;
  const checked = checkedWords(pluginUpdates.asked && view ? { ...view, checking: true } : view);
  const notice: RowMessage | undefined = checked && { text: checked.text, tone: checked.tone, action: checked.note ? { label: `See ${pageNames.plugins}`, run: () => showPage('plugins') } : undefined };
  const described = [infoCardId('setting-plugin-updates-info'), 'setting-plugin-updates-hint', notice && 'setting-plugin-updates-notice'].filter(Boolean).join(' ');
  return settingRow('plugin-updates', 'Update plugins automatically', 'Whole-plugin updates can’t be undone.',
    h('div.setting-actions', {},
      button({ variant: 'outline', label: 'Check for updates', name: 'Check for plugin updates', id: 'check-plugin-updates', disabled: !view || view.checking || pluginUpdates.asked, onclick: () => void checkPluginsNow(), attrs: { 'aria-describedby': described, title: 'Compare only. Apply updates separately.' } }),
      // Unchangeable until main has said, so a click never acts on a guess.
      toggle({ on, label: 'Update plugins automatically', onchange: chosen => void choosePluginUpdates(chosen), disabled: !current, id: 'plugin-updates-on',
        attrs: { 'aria-describedby': described, title: null } })),
    notice, undefined, pluginUpdatesCard(on, paused, current?.tray !== false));
}

/** How much of what plugins hold is read (plugintext.ts), as main last said; undefined until asked. */
let textRead: PluginTextView | undefined;
/** Whether the Read plugin items for Find failure details fold is open: closed on each fresh visit to Settings. */
let pluginTextFailuresOpen = false, dismissedTextOpen = false;
/** True while a Try again request is in flight before main pushes `reading: true`, preventing rapid double-clicks from queuing two retries. */
let retryingPluginText = false;
const isReadingText = (view: PluginTextView | undefined) => !!(view?.of && current?.pluginText && view.reading && !onlyDismissed(view) && (view.read < view.of || !!view.failures?.length));
const textHasAttention = (view: PluginTextView | undefined) => !!(view?.of && current?.pluginText && !isReadingText(view) && view.failures?.some(item => !item.dismissed));
const failuresKey = (view: PluginTextView | undefined) => (view?.failures?.length ? JSON.stringify(view.failures) : '');
/**
 * A new count from main: its words change in place, so a click on the page is never lost to a redraw; the page is drawn again
 * only when the download-estimate hint, the count line, its reading/attention state, or its failure list changes.
 */
function showTextRead(view: PluginTextView) {
  if (!view) return;
  const prevFailures = failuresKey(textRead), prevReading = textRead?.reading, wasRetrying = retryingPluginText;
  textRead = view;
  retryingPluginText = false;
  if (!view.failures?.some(item => !item.dismissed)) pluginTextFailuresOpen = false;
  if (!view.failures?.some(item => item.dismissed)) dismissedTextOpen = false;
  const nextHint = textHint(view);
  const nextFailures = failuresKey(view);
  const hint = document.getElementById('setting-plugin-text-hint');
  const notice = document.getElementById('setting-plugin-text-notice');
  const line = notice?.querySelector('.setting-message-text');
  if (!!hint === !!nextHint && !view.of && !notice && prevFailures === nextFailures && !wasRetrying) return;
  if (!!hint === !!nextHint && notice && line && view.of && prevFailures === nextFailures && !wasRetrying
    && (!nextFailures || prevReading === view.reading)
    && notice.classList.contains('setting-progress') === isReadingText(view)
    && notice.classList.contains('setting-attention') === textHasAttention(view)) {
    if (hint && nextHint) hint.textContent = nextHint;
    line.textContent = textCoverage(view, !!current?.pluginText);
  } else if (state.page === 'settings') rerender();
}
window.centralKnot.onPluginTextChanged(showTextRead);

/** Turns Read plugin items for Find on or off; turned off, what was read is kept. */
async function choosePluginText(on: boolean): Promise<void> {
  const kept = current ? `Plugin items for Find are still ${current.pluginText ? 'read' : 'not read'}.` : '';
  if (await save('plugin-text', () => window.centralKnot.setPluginText(on), kept)) announce(on ? 'Central Knot reads plugin items for Find from now on.' : 'Central Knot no longer reads plugin items for Find. What it read is kept.', true);
}
/** Retries waiting unread plugin-text sources immediately without leaving Settings. */
async function retryPluginText(): Promise<void> {
  if (!current?.pluginText || textRead?.reading || retryingPluginText) return;
  retryingPluginText = true;
  rerender();
  const ok = await act('plugin-text', async () => { await window.centralKnot.retryPluginText(); return undefined; },
    () => 'Couldn’t retry reading plugin items. Try again.');
  if (ok) {
    announce('Trying unread plugin sources again…', true);
  } else {
    retryingPluginText = false;
    rerender();
  }
}
/** The first download, estimated: about 0.1 MB a plugin kept outside its marketplace (measured 2026-11-19: 26 to 29 MB on the wire for 277). */
const firstSize = (plugins: number) => { const mb = plugins * 0.1; return mb < 1 ? 'under 1 MB' : `about ${mb < 10 ? Math.round(mb) : Math.round(mb / 5) * 5} MB`; };
const textHint = (view: PluginTextView | undefined) => (view?.elsewhere
  ? `${view.elsewhere === 1 ? 'The one plugin outside its marketplace is' : `The ${view.elsewhere} outside their marketplace are`} downloaded once (${firstSize(view.elsewhere)}).`
  : undefined);
/** Distinct failing repositories across failure entries (two per-plugin causes in one repo still count as 1 source). */
const failedSourceCount = (failures: PluginTextFailure[]) => new Set(failures.map(item => item.source)).size;
/** The count: while it reads, when it is done (and how many couldn't be read or refreshed), and while it is off. */
const textCoverage = (view: PluginTextView, on: boolean) => {
  const counted = `${view.read} of ${plural(view.of, 'plugin')}`, left = view.of - view.read;
  if (!on) return `Off. What was read from ${counted} is kept.`;
  if (view.reading && !onlyDismissed(view) && (left || view.failures?.length)) return `Reading: ${counted}.`;
  const refreshFailures = view.failures?.filter(item => item.kept) ?? [];
  if (view.failures?.some(item => item.dismissed)) {
    return `Read ${counted}.${refreshFailures.length ? ` Earlier text kept for ${plural(failedSourceCount(refreshFailures), 'source')}.` : ''}`;
  }
  if (!left && view.failures?.length) {
    return `Read ${counted}. ${plural(failedSourceCount(view.failures), 'source')} couldn’t be refreshed (earlier text kept).`;
  }
  if (left && refreshFailures.length) {
    return `Read ${counted}. ${left} couldn’t be read; ${plural(failedSourceCount(refreshFailures), 'source')} couldn’t be refreshed (earlier text kept).`;
  }
  return `Read ${counted}.${left ? ` ${left} couldn’t be read.` : ''}`;
};
/** Formats a scheduled retry timestamp as clock time today ("at 4:34 PM") or day + clock time ("Dec 16 at 4:34 PM"). */
export function formatRetryWhen(at: number, now = Date.now()): string {
  if (at <= now + 1500) return 'shortly';
  const iso = new Date(at).toISOString();
  return new Date(at).toDateString() === new Date(now).toDateString() ? `at ${clockTime(iso)}` : dayAndTime(iso);
}
const shortRef = (at: string) => (/^[0-9a-f]{12,64}$/i.test(at) ? at.slice(0, 10) : at);
const summarizePlugins = (plugins: string[]) => (plugins.length <= 3 ? plugins.join(', ') : `${plugins.slice(0, 3).join(', ')} +${plugins.length - 3} more`);

async function toggleTextIssue(item: PluginTextFailure) {
  const home = state.home?.home, visit = state.visit, id = item.issueId, dismiss = !item.dismissed;
  if (!home || !id) return;
  const ok = await act('plugin-text', async () => {
    await window.centralKnot.setReadDismissed('plugins', home, id, dismiss);
    return undefined;
  }, error => saveFailure(error, ''));
  if (!ok || state.home?.home !== home || state.visit !== visit) return;
  // The save can reply before the changed view arrives. Draw the confirmed move before handing focus to its new control.
  const current = textRead?.failures?.find(failure => failure.issueId === id);
  if (!current) return;
  if (dismiss) current.dismissed = true; else { delete current.dismissed; pluginTextFailuresOpen = true; }
  rerender();
  document.getElementById(dismiss ? 'setting-plugin-text-dismissed-toggle' : `plugin-text-dismiss-${id}`)?.focus();
  announce(`${dismiss ? 'Dismissed' : 'Restored'} the issue for ${item.sourceLabel}.`, true);
}

/** Both groups show the same diagnosis and schedule. Dismissal only moves an issue to the second group. */
function pluginTextFailuresFold(view: PluginTextView | undefined, on: boolean, dismissed = false): HTMLElement | null {
  const failures = view?.failures?.filter(item => !!item.dismissed === dismissed);
  if (!failures?.length) return null;
  const sources = failedSourceCount(failures);
  const hasRefresh = failures.some(item => item.kept);
  const hasUnread = failures.some(item => !item.kept);
  const verb = hasUnread && hasRefresh ? 'read or refreshed' : hasRefresh ? 'refreshed' : 'read';
  const scheduled = on ? failures.map(item => item.retryAt).filter((at): at is number => typeof at === 'number') : [];
  const earliest = scheduled.length ? Math.min(...scheduled) : undefined;
  const tail = !on ? ' · automatic retries paused while off'
    : (view?.reading || retryingPluginText) ? ' · reading…'
      : earliest !== undefined ? ` · next retry ${formatRetryWhen(earliest)}` : '';
  const label = dismissed ? `Dismissed issues · ${failures.length}`
    : view?.failures?.some(item => item.dismissed) ? `${plural(failures.length, 'active source issue')}${tail}`
    : `${plural(sources, 'source')} couldn’t be ${verb}${tail}`;
  const retryLine = (item: PluginTextFailure) => {
    const keptNote = item.kept ? 'Earlier text kept. ' : '';
    if (!on) return `${keptNote}Automatic retries are off while Read plugin items for Find is off.`;
    if (retryingPluginText) return `${keptNote}Retrying…`;
    if (item.retryAt !== undefined) return `${keptNote}Next automatic retry ${formatRetryWhen(item.retryAt)}${current?.tray === false ? ' while Central Knot stays open' : ''}.`;
    return view?.reading ? `${keptNote}Retrying…` : (item.kept ? 'Earlier text kept.' : undefined);
  };
  const id = dismissed ? 'setting-plugin-text-dismissed' : 'setting-plugin-text-failures';
  const action = dismissed ? 'Restore' : 'Dismiss';
  return fold({
    id, toggleId: `${id}-toggle`, label,
    open: dismissed ? dismissedTextOpen : pluginTextFailuresOpen,
    onToggle: open => { if (dismissed) dismissedTextOpen = open; else pluginTextFailuresOpen = open; },
    bodyClass: 'setting-plugin-text-failures',
  }, failures.map(item => {
    const retry = retryLine(item);
    return h('div.setting-failure-item', {},
      h('div.setting-failure-head', {},
        h('strong.setting-failure-source', { title: item.source }, item.sourceLabel),
        h('span.setting-failure-ref', { title: `${item.source} @ ${item.at}` }, `@${shortRef(item.at)}`),
        h('span.setting-failure-meta', { title: `Plugins: ${item.plugins.join(', ')} · Marketplaces: ${item.marketplaces.join(', ')}` },
          `${summarizePlugins(item.plugins)} · ${item.marketplaces.join(', ')}`),
        item.issueId ? button({ variant: 'link', size: 'micro', label: action, id: `plugin-text-${action.toLowerCase()}-${item.issueId}`,
          name: `${action} issue for ${item.sourceLabel} at ${item.at} (${item.operation})`,
          attrs: { title: dismissed ? 'Show this issue again' : 'Hide this issue without changing retries' },
          onclick: () => void toggleTextIssue(item) }) : null),
      h('p.setting-failure-detail', {}, h('span.setting-failure-op', {}, `${item.operation}: `), item.reason),
      retry ? h('p.setting-failure-retry', {}, retry) : null);
  }));
}

/** Plugins: whether what they hold is read, what that downloads when plugins sit elsewhere, how much is read, and failure details/retry. */
function pluginTextRow(): HTMLElement {
  if (!textRead) void window.centralKnot.pluginText().then(showTextRead);
  const on = !!current?.pluginText;
  const hint = textHint(textRead);
  const tone: RowMessage['tone'] = isReadingText(textRead) ? 'progress' : textHasAttention(textRead) ? 'attention' : 'info';
  const notice: RowMessage | undefined = textRead?.of ? { text: textCoverage(textRead, on), tone } : undefined;
  const described = [infoCardId('setting-plugin-text-info'), hint && 'setting-plugin-text-hint', notice && 'setting-plugin-text-notice'].filter(Boolean).join(' ');
  const switchEl = toggle({ on, label: 'Read plugin items for Find', onchange: chosen => void choosePluginText(chosen), disabled: !current, id: 'plugin-text-on',
    attrs: { 'aria-describedby': described, title: null } });
  const control = on && textRead?.failures?.length
    ? h('div.setting-actions', {},
      button({ variant: 'outline', label: 'Try again', name: 'Try reading failed plugin sources again', id: 'plugin-text-retry',
        disabled: textRead.reading || retryingPluginText, onclick: () => void retryPluginText(),
        attrs: { title: 'Try reading the failed plugin sources again now' } }),
      switchEl)
    : switchEl;
  return settingRow('plugin-text', 'Read plugin items for Find', hint, control, notice, [pluginTextFailuresFold(textRead, on), pluginTextFailuresFold(textRead, on, true)],
    'Keeps plugin items’ names, descriptions and first lines, so Find can search them. '
      + 'After the first download, only changes are fetched (daily on a branch). Any plugin that can’t be read is tried again later.');
}

/** A custom build's own lines about itself (what it is, and that it doesn't update itself), where the standard app has Updates. */
function buildRow(): HTMLElement | null {
  const lines = current?.build;
  return lines?.length ? settingRow('build', 'This build', lines.join(' '), h('span')) : null;
}

/** Each kind's taken-in notices not dismissed: Settings' added lines. */
const addedNotices = (home: HomeView) => (['skills', 'mcp', 'agents'] as const).flatMap(kind => home[kind].notices.flatMap(told => (told.kind === 'taken-in' && !state.dismissed.has(told.history) ? [{ kind, told }] : [])));
/** The switch-on whose Undo Settings' band holds now (app.ts everythingSwitchedOn), if it does: it covers the lines it takes back. */
const bandUndo = () => (state.outcome?.page === 'settings' ? state.outcome.everythingUndo : undefined);
/** Whether each fold is open, and the Choose copy button id whose copy question is open: shut each time the page opens. */
const foldOpen = { 'taken-out': false, waiting: false };
let choosingCopy: string | undefined;
function setCopyQuestion(next?: string, refocus?: string) {
  choosingCopy = next;
  rerender();
  if (refocus && state.page === 'settings') (document.getElementById(refocus) ?? document.getElementById('sync-everything-on'))?.focus();
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || state.page !== 'settings' || !choosingCopy || settingsFiles.view.openFile || !document.getElementById(choosingCopy)) return;
  event.preventDefault();
  setCopyQuestion(undefined, choosingCopy);
});

type FoldRow = { kind: 'skills' | 'mcp' | 'agents'; key: string; name: string; differs: boolean; tag?: boolean };
/**
 * One fold under Add found items automatically (removed items, or items waiting for a choice of copy): its count line, optional `head`,
 * and each item's name with its file mark (`marks`, panel under the row: `file`), kind, and `Choose copy` (in Add's column,
 * opening the Library's copy question under the row, focus back on the toggle after an answer) or `Add`.
 */
function syncFold(home: HomeView, kind: 'taken-out' | 'waiting', label: string, items: FoldRow[], marks: (FileMark | undefined)[], file: ReturnType<typeof placePanel>, openQuestion?: { chooseId: string; block: HTMLElement }, head?: Child): HTMLElement | null {
  if (!items.length) return null;
  const prefix = `setting-${kind}`;
  const toggleId = `${prefix}-toggle`;
  const onToggle = (open: boolean) => {
    foldOpen[kind] = open;
    if (!open && choosingCopy?.startsWith(`${prefix}-`)) setCopyQuestion();
    if (!open && settingsFiles.occurrenceId === kind && settingsFiles.view.openFile) setFile(settingsFiles, undefined);
  };
  return fold({ id: prefix, toggleId, label, open: foldOpen[kind], onToggle, bodyClass: `setting-fold-list.${prefix}-list` }, head ?? null,
    items.flatMap((item, at) => {
      const id = `${item.kind}-${item.key}`;
      const chooseId = `${prefix}-choose-${id}`;
      const choosing = choosingCopy === chooseId;
      const off = acting() ?? whyKindReadOnly(home, item.kind);
      const act = item.differs
        ? [button({ variant: 'outline', size: 'small', label: choosing ? 'Close' : 'Choose copy', id: chooseId, disabled: off, attrs: { 'aria-expanded': String(choosing) }, onclick: () => setCopyQuestion(choosing ? undefined : chooseId) }),
          item.tag ? h('span.row-tag.row-tag-differs', { title: 'Its tools’ copies differ, so adding it needs a choice of copy.' }, 'copies differ') : null]
        : button({ variant: 'outline', size: 'small', label: 'Add', id: `setting-taken-out-add-${id}`, disabled: off,
          attrs: { title: `Put ${item.name} back in Central Knot from the copy your tools have now, on in every tool` }, onclick: () => void addTakenOut(item.kind, item.key) });
      return [h(`div.setting-fold-row.${prefix}-row`, {}, h('span.setting-added-name', {}, h('strong.item-name', {}, item.name), marks[at]?.mark),
        h('span.tone-faint', {}, ` ${kindNouns[item.kind].one}`), h(`span.setting-fold-act.${prefix}-act`, {}, act)),
      file && file.mark === marks[at] ? file.panel : null,
      choosing && openQuestion?.chooseId === chooseId ? openQuestion.block : null];
    }));
}

const takenOutFold = (home: HomeView, out: TakenOut[], marks: (FileMark | undefined)[], file: ReturnType<typeof placePanel>, openQuestion?: { chooseId: string; block: HTMLElement }) =>
  syncFold(home, 'taken-out', `${plural(out.length, 'removed item')} ${out.length === 1 ? 'stays' : 'stay'} out of Central Knot.`, out.map(item => ({ ...item, tag: true })), marks, file, openQuestion);

function waitingFold(home: HomeView, waiting: Waiting[], marks: (FileMark | undefined)[], file: ReturnType<typeof placePanel>, openQuestion?: { chooseId: string; block: HTMLElement }): HTMLElement | null {
  const dated = waiting.filter(item => item.latest).length;
  const skipped = waiting.length - dated;
  const latestLabel = dated && skipped ? `Use the latest copy for ${dated} of ${waiting.length}` : `Use the latest copy for all ${waiting.length}`;
  const latestTitle = `Use the copy changed last for ${skipped ? `${dated} of the ${waiting.length} items (${skipped} with no dates to go by ${skipped === 1 ? 'is' : 'are'} skipped)` : `all ${waiting.length} items`}.${bulkUndoNote(dated)}`;
  const head = waiting.length >= 2 ? h('div.setting-fold-head', {}, button({ variant: 'outline', size: 'small', label: latestLabel, id: 'setting-waiting-latest',
    disabled: acting() ?? whyReadOnly(home) ?? (!dated ? 'No dates to go by: choose each copy.' : false), attrs: { title: latestTitle },
    onclick: () => {
      choosingCopy = undefined;
      void useLatest(waiting, false);
    } })) : null;
  return syncFold(home, 'waiting', waiting.length === 1 ? 'Choose a copy for 1 found item' : `Choose copies for ${waiting.length} found items`, waiting.map(item => ({ ...item, differs: true })), marks, file, openQuestion, head);
}

/**
 * Add found items automatically, for the open home: its card, and, while it is off, how many found items it would
 * add now (counted by setupcounts.ts whatYesDoes). Under the row: what it added (a line per notice with its own Undo), the found
 * items waiting for a choice of copy (waitingFold, with firstsetup.ts useLatest), and the items taken out earlier (takenOutFold).
 * Unchangeable where a pass may not write (the reason shows in the hint slot).
 */
function syncEverythingRow(band: FileMark[] = []): { row: HTMLElement; bandPanel: HTMLElement | null } | null {
  const home = state.home;
  if (!home) return null;
  const on = !!home.sync.syncEverything, cannot = whyReadOnly(home) ?? (home.sync.gate.state === 'needs-resume' ? home.sync.gate.reason : undefined);
  const { takes } = whatYesDoes(home);
  // What it leaves for good (the fold) stands in for "nothing would be added".
  const out = takenOutEarlier(home);
  const waiting = waitingForChoice(home);
  const adds = !on ? (takes ? `${plural(takes, 'item')} ready to add.` : out.length ? '' : 'No items ready to add.') : '';
  const later = on && !home.syncOn ? 'Paused: Automatic sync is off.' : '';
  const text = [adds, later].filter(Boolean).join(' ');
  const notice: RowMessage | undefined = text ? { text, tone: later ? 'attention' : 'info' } : undefined;
  const undoEvent = bandUndo(), about = entriesNow(home);
  const switchOn = undoEvent ? state.history.data?.find(entry => entry.id === undoEvent) : undefined;
  const takenBack = switchOn && state.history.data ? new Set(everythingPlan(switchOn, state.history.data, about).takeBack.map(entry => entry.id)) : undefined;
  // What it added comes first, each line naming what History hasn't seen undone. Once History is read, a line stays only while
  // it has its own Undo, the standing band's Undo takes back all it names, or the home is read-only / waiting for Resume.
  // Each held item's name gets its file mark (filepanel.ts itemFile), keyed by the notice's id so two lines naming one item keep their own.
  const entries = addedNotices(home).flatMap(({ kind, told }) => {
    const { named, words, takes, label, title } = addedUndo(told, state.history.data, about);
    if (!named.length) return [];
    const covered = !!takenBack && named.every(each => takenBack.has(each.id));
    const known = historyReadFor(named.map(each => each.id)) && !covered && !cannot;
    if (known && !takes.size) return [];
    const marks = named.map(each => itemFile(settingsFiles, kind, each.key, told.history));
    const text = namesMarked(sentences(libraryWords[kind]).takenInParts(words, { lead: false }), at => marks[at]?.mark, 'span.setting-added-name');
    const undo = known && takes.size ? { label, disabled: !!acting(), title, run: () => void undoAdded(kind, takes) } : undefined;
    return [{ kind, id: told.history, marks, text, undo }];
  });
  const outMarks = out.map(item => itemFile(settingsFiles, item.kind, item.key, 'taken-out') ?? keptFile(settingsFiles, item.kind, item.key, 'taken-out'));
  const waitMarks = waiting.map(item => itemFile(settingsFiles, item.kind, item.key, 'waiting', true));
  const questionOf = (foldKind: 'waiting' | 'taken-out', list: readonly { kind: 'skills' | 'mcp' | 'agents'; key: string }[]) => {
    const hit = list.find(item => choosingCopy === `setting-${foldKind}-choose-${item.kind}-${item.key}`);
    const built = hit && libraryCopyQuestion(hit.kind, hit.key, () => setCopyQuestion(undefined, `setting-${foldKind}-toggle`), settingsFiles, foldKind);
    return built ? { chooseId: choosingCopy!, ...built } : undefined;
  };
  const openQuestion = questionOf('waiting', waiting) ?? questionOf('taken-out', out);
  const file = placePanel(settingsFiles, [...band, ...entries.flatMap(entry => entry.marks), ...outMarks, ...waitMarks, ...(openQuestion?.marks ?? [])]);
  if (file && openQuestion?.marks.includes(file.mark)) openQuestion.block.append(file.panel);
  const added = entries.flatMap(({ kind, id, marks, text, undo }) => {
    const panel = file && marks.includes(file.mark) ? file.panel : null;
    const line = messageLine({ text, tone: 'done', action: undo }, { id: `setting-sync-everything-added-${kind}-${id}`, anchored: !!panel, outline: true });
    return panel ? [line, panel] : [line];
  });
  const described = [cannot && 'setting-sync-everything-hint', !cannot && infoCardId('setting-sync-everything-info'), notice && 'setting-sync-everything-notice'].filter(Boolean).join(' ');
  const row = settingRow('sync-everything', autoAddName, cannot,
    toggle({ on, label: autoAddName, onchange: chosen => void switchSyncEverything(chosen), disabled: cannot || acting(), id: 'sync-everything-on',
      attrs: { 'aria-describedby': described, title: null } }),
    undefined, [added.length ? h('div.setting-added', {}, added) : null, notice ? messageLine(notice, { id: 'setting-sync-everything-notice', announce: false }) : null, waitingFold(home, waiting, waitMarks, file, openQuestion), takenOutFold(home, out, outMarks, file, openQuestion)],
    'What turns up in a tool is turned on in every tool Central Knot manages that can take it; items whose copies differ wait for your choice. '
      + 'Automatic sync in the header keeps what’s already in Central Knot in step. When Automatic sync is off, Sync once takes new items in.');
  return { row, bandPanel: file && band.includes(file.mark) ? file.panel : null };
}

/** Shared end of the disclosure sentence that each keep-costs info card (Sessions and Settings) begins, taking its page's off-phrase. */
export const sessionCostsKept = (off: string) => `each session’s project, request times, models, token counts and costs in this home’s Central Knot folder. No message text is kept; ${off} saves nothing more, hides the 7-day view and leaves the saved costs in that folder.`;

/** Turns keeping session costs on or off for the open home (sessionkeep.ts). */
async function chooseSessionCosts(on: boolean): Promise<void> {
  if (keepingBusy()) return;
  const kept = `Session costs are still ${state.home?.sessionCosts?.on ? 'kept' : 'not kept'} in this home.`;
  await act('session-costs', async () => {
    const refused = await switchSessionCosts(on);
    return refused ? { text: refused, tone: 'failure', about: shownIn('session-costs', current) } : undefined;
  }, error => saveFailure(error, kept));
}

/** Keep session costs, under "This home": one switch, on or off for the open home. */
function sessionCostsRow(): HTMLElement {
  if (settled('session-costs', messages.get('session-costs'))) messages.delete('session-costs');
  const costs = state.home!.sessionCosts;
  const notice: RowMessage | undefined = !messages.has('session-costs') && costs?.refused ? { text: costs.refused, tone: 'failure' } : undefined;
  return settingRow('session-costs', 'Keep session costs', undefined,
    toggle({ on: !!costs?.on, label: 'Keep session costs', onchange: chosen => void chooseSessionCosts(chosen), disabled: keepingBusy(), id: 'keep-session-costs',
      attrs: { 'aria-describedby': notice ? `${infoCardId('setting-session-costs-info')} setting-session-costs-notice` : infoCardId('setting-session-costs-info'), title: null } }),
    notice, undefined, `Keeps ${sessionCostsKept('turning this off')}`);
}

/** What a settings file that couldn't be read at launch led to (types.ts HomeView settingsUnread), said first on the Overview (overview.ts needsYou) and here. */
export const settingsReset = 'Central Knot couldn’t read its settings file, so it started with the defaults.';
/** The note at the top of the page: what happened, where the old file is, and Close, which ends it here and on the Overview. */
function keptNote({ keptAs }: { keptAs?: string }): HTMLElement {
  const close = () => { state.home = { ...state.home!, settingsUnread: undefined }; rerender(); void window.centralKnot.closeSettingsKept(); };
  const where = keptAs ? `The old file is kept as ${keptAs.split(/[\\/]/).pop()}.` : 'The old file is still in place, and no change is saved until it can be moved aside.';
  return h('div.intro', { id: 'settings-kept', role: 'note' },
    h('div.intro-text', {}, `${settingsReset} ${where}`),
    keptAs ? button({ variant: 'outline', size: 'small', label: 'Show in folder', id: 'settings-kept-show', onclick: () => void window.centralKnot.showFile(keptAs) }) : null,
    button({ variant: 'ghost', size: 'small', icon: 'x', name: 'Close this note', id: 'settings-kept-close', onclick: close }));
}

const settingsSection = (id: string, title: string, ...rows: (HTMLElement | null)[]) =>
  h('section.settings-section', { 'aria-labelledby': `settings-${id}` }, h('h2.eyebrow', { id: `settings-${id}` }, title), ...rows);

export function settingsPage(): HTMLElement {
  const chosen = current?.appearance;
  const signIn = current?.signIn;
  // A reason it can't be changed here stays on the page as the row's hint; what starting at sign-in does lives in its info card.
  // Why the system has it off (it can be changed) shows beneath, with the way to fix it.
  const cannot = signIn?.available ? undefined : signIn?.reason?.text;
  const signInDescribed = cannot ? 'setting-sign-in-hint' : infoCardId('setting-sign-in-info');
  const systemSays: RowMessage | undefined = signIn?.reason && signIn.place ? { text: signIn.reason.text, tone: 'system', action: openSignInPlace(signIn.place) } : undefined;
  // A band for reload advice, an act of this page's own (`settingsBand`), an outcome carrying its own action/plugin result, or a click on an item from here (its `rows`).
  const showBand = state.outcome?.page === 'settings' && (!!state.outcome.reloads?.length || !!state.outcome.settingsBand || !!state.outcome.rows?.length || !!state.outcome.act || !!state.outcome.plugins?.length);
  const band = bandMark(settingsFiles, showBand);
  const every = state.home ? syncEverythingRow([...band.values()]) : undefined;
  if (!every) placePanel(settingsFiles, []);
  const done = showBand ? outcomeBand(undefined, band) : null;
  return h('div.page', {}, done ? h('div.bands', {}, done, every?.bandPanel ?? null) : null, h('div.scroll.settings-scroll', { id: 'settings-scroll' },
    state.home?.settingsUnread ? keptNote(state.home.settingsUnread) : null,
    settingsSection('general', 'General',
      settingRow('sign-in', 'Start at sign-in', cannot,
        // Off and unchangeable until main has said, so a click never acts on a guess. No tooltip: the row's title already says it.
        toggle({ on: !!signIn?.on, label: 'Start at sign-in', onchange: on => void chooseSignIn(on), disabled: !signIn?.available, id: 'start-at-sign-in',
          attrs: { 'aria-describedby': systemSays ? `${signInDescribed} setting-sign-in-notice` : signInDescribed, title: null } }),
        systemSays, undefined, `Opens hidden in ${machine.tray} at sign-in, so sync keeps running.`),
      settingRow('appearance', 'Appearance', undefined,
        // Until the settings arrive, no card is chosen; the cards look as usual (not dimmed) and System holds the Tab stop.
        h('div.appearance-choices', { role: 'radiogroup', 'aria-labelledby': 'setting-appearance-title', 'aria-busy': String(!current), onkeydown: moveAppearance },
          appearances.map(choice => h(`button.appearance-choice${chosen === choice.value ? '.selected' : ''}`, {
            type: 'button', role: 'radio', id: `appearance-${choice.value}`, 'aria-checked': String(chosen === choice.value),
            tabindex: (chosen ?? 'system') === choice.value ? '0' : '-1', onclick: () => void chooseAppearance(choice.value),
          }, icon(choice.glyph, 14), h('span', {}, choice.label))))),
      updatesRow(), buildRow()),
    every ? settingsSection('home', 'This home', every.row, sessionCostsRow()) : null,
    settingsSection('plugins', 'Plugins', pluginUpdatesRow(), pluginTextRow()),
    settingsSection('history', 'History',
      settingRow('history', HISTORY_KEEP_LABEL, undefined, historySelect('setting-history-title'), historyNotice(), shortening ? shortenConfirmation(shortening) : undefined)),
    // Help stays the last section, so the log's lines lengthen the page's own scroll.
    settingsSection('help', 'Help',
      settingRow('log', 'Log', undefined, logButtons('row'), undefined, undefined, 'Central Knot’s own log, for reporting a problem. Your tools’ files aren’t in it.'),
      shownLog ? logBlock(shownLog) : null)));
}
