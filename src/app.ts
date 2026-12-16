// The page's state and most pages' actions (MAP.md, "The app's shell and Settings"): the open home's view and each page's own
// state (`state`), the page shown (showPage), what is said after a click (tell, tellAt, claimWaitingOutcome and clearWaitingOutcome for base,
// instruction save/undo and marketplace results waiting at their place, announce; profileUseLine, via profilesBefore and profileplan.ts endedProfiles, gives `Everyday · changed`
// (profileplan.ts profileNow: spoken with the result, and what is drawn of it is words.ts drawnProfileLine's) or words.ts profileLeftUse when an act ended every profile in use, and words.ts profileCameIntoUse when one brought
// profiles into use where the status bar said No profile before it, called by withProfileUse and pluginstate.ts) and what ends a result,
// never a timer (its ×: closeResult; a newer one: tell; leaving its page: leaveResults), the busy line (busy) and whether the page is
// acting (acting: busy, or a run of clicks: clicklist.ts); a click on an
// item list sent to its kind's engine (carryOut, through kindPages), at once under busy (applyClick), one per kind as one
// (applyByKind) or in its turn in the page's list (queueClick), its result kept for the page (lastResult), a run's said once
// (sayRun), an Undo's kind by kind (undoClick); History's actions (restoreEvent), and Settings' added line's Undo, bulk copy-choice
// Undo and taken-out list's Add (undoAdded, choiceUndoAct, addTakenOut); the reads of
// the home (loadHome, readAgain, readHomeOnce), usage collected when a home opens and on Update (collectUsage), and the Sync
// switch, Sync once and Add found items automatically's row; the rows a click pins where they were (pinnedRows, drawPage); and the
// Instructions, base instructions and Profiles pages' actions.
// A background view set aside while acting joins the next taken view (setHome). A sync notice lives across reads here, until its page shows it (keepUnshown); on its page, matrix.ts toldNotices keeps or folds it. Not here: drawing (renderer.ts and each
// page's module), the Plugins page's state (pluginstate.ts), the Sources and Git repo pages' (sourcespage.ts, repopage.ts), and
// every rule a page shows (the engines' answers in the view: libraryrow.ts, historyactions.ts, profileplan.ts). Two calls go
// into matrix.ts, which imports this module: resultInHeader, and holdOrder, which holds the list on screen as a reading lands.
import { forgetRepoPrompts, loadRepo, loadRepoSoon } from './repopage.ts';
import { closeCompare, forgetSourcePrompts, loadSources } from './sourcespage.ts';
import { forgetHistoryFolds, keepHistoryPlace } from './historypage.ts';
import { forgetManageQuestion } from './managecard.ts';
import { loadSettings, openHistoryWindow, openSettings } from './settingspage.ts';
import { checkNow } from './updateview.ts';
import { loadPluginUpdates } from './pluginupdateview.ts';
import type { SkillResolveOutcome, SkillResolvePlanItem, SkillResolveResult, SkillResolveSteps, TakeOverExpected, Reason, ApplyResult, Profile, ProfileEdit, ProfileSwitchResult, BaseApply, BaseResult, BaseUndo, BaseView, Change, DesktopApi, DestinationResult, HarnessId, InstructionFile, HistoryEvent, HistoryDays, HomeMode, HomeView, PassResult, SessionCostsView, SyncNotice, TakenInNotice, UsageReading } from './types.ts';
import { anyOn, kindSource, noPins, partId, pinsOn, rowId, sameRow, type NamedRow, type Pinned, type RowKey } from './itemrow.ts';
import { itemKey, wantedIn } from './library.ts';
import { caughtUpNames, groupBy, noticeNames, plural, withSetAside } from './model.ts';
import { button, closeInfoCard, h, icon, infoMark, scrollIntoBox, syncInfoCard } from './dom.ts';
import { readFlag, writeFlag } from './flags.ts';
import { pluginItemCount } from './pluginrows.ts';
import { pageOfPart } from './pluginstatus.ts';
import { clickResults, heldWhole, keptBack } from './clickplan.ts';
import { canUndoBatch, choiceUndoWords, entriesNow, everythingAction, everythingDone, everythingPlan, foundIn, libraryAction, libraryEntry, librarySentence, restorePlan, undoneAddedWords, whoseVersion, type BatchUndo } from './historyactions.ts';
import { asksWhichCopy, copiesDiffer, libraryWords, placeOf, stillReadWords } from './libraryrow.ts';
import { andList, autoAddName, changedName, countedAs, fewNames, fileName, kindNames, kindNouns, noToolsSentence, notAllThrough, orList, profileCameIntoUse, profileLeftUse, rowNames, rowNouns, saidByKind, toolList, toolName, toolNames as namedTools, toolsPhrase } from './words.ts';
import { adoptSourceProblem, instructionScope, readersOfFile, withOwn, withoutBase } from './basetext.ts';
import { machineNames, pagePlatform, shownFromHome } from './machine.ts';
import { closeRun, endListNews, forgetResults, leaveRun, loadPlugins, market, markReread, overRun, pluginTargetKey, resetMarket, retire, stillOnFromProfiles } from './pluginstate.ts';
import { loadHookResults, pruneHookSources, resetHookSources } from './hooksourceview.ts';
import { resultLines, resultSentence, reverse, runPlan, staleMarketplaceNotes, strayHolds, succeeded, type LastRun, type PluginDone, type PluginOp, type ResultLine } from './pluginplan.ts';
import type { PluginEntry } from './pluginrecord.ts';
import { nextDraft, typedDraft, unsaved, type InstructionDraft } from './drafts.ts';
import { absentKindsIn, heldKinds, type HomeKind } from './presence.ts';
import { pageData, putPageData, readPageData, resetPageData } from './pagedata.ts';
import { changeWords, endedProfiles, leftLoadingAfter, profileNowIn, saveProfileWords, switchDid, switchOfferedIn, undoOffered, wholeCounts, wholeSaid } from './profileplan.ts';
import { hasReloadAdvice, pluginReloads, reloadAdvice, reloadsFor, settleReloads, waysFrom, type ReloadChange } from './reload.ts';
import { clickList, drop, endRun, join, runAt, type Run, type Turn } from './clicklist.ts';
import { followView, readSavedSignin, type SigninChecks } from './mcpsignin.ts';
import { keeperNews, loadSessions, windowBack, type SessionsDay } from './sessionspage.ts';
import type { DayRows, PeriodRows } from './sessionrow.ts';
import { DIFFERS_REASON, selecting, stopSelecting } from './selection.ts';
import { takesPlugins } from './presence.ts';
import { pluginOf } from './sourcelink.ts';
import { beginWalk, focusWalk } from './firstsetup.ts';
import { findInHome, holdOrder, keptNoticeList, noticeArrived, noticesKept, noticeUnseen, resetTablesForHarness, resultInHeader, rowByKey, standingBackgroundProblems, supersedes, turnOnRow, usageNotCollected } from './matrix.ts';

declare global { interface Window { centralKnot: DesktopApi } }
const api = () => window.centralKnot;

/** Every route the window and its native menus can open. The Library lists every kind of item (matrix.ts libraryTable), its segment `state.libraryKind`. */
export const pages = ['overview', 'harnesses', 'library', 'mcpsignin', 'instructions', 'hooks', 'plugins', 'profiles', 'history', 'sessions', 'sources', 'repo', 'settings'] as const;
export type Page = typeof pages[number];

const platform = pagePlatform(navigator.userAgent);
/** This computer's names, and what its platform offers (machine.ts). */
export const machine = machineNames(platform);
export const { home: realHomeName, machine: thisMachine, tray: trayPlace } = machine;

/** The kinds of item the tables manage: the Library's segments, and a tool's tabs of them under Harnesses. */
export type PageKind = 'skills' | 'mcp' | 'agents';
export const KINDS: PageKind[] = ['skills', 'mcp', 'agents'];
export const isKind = (tab: string | undefined): tab is PageKind => (KINDS as (string | undefined)[]).includes(tab);
/** What a harness's page shows: one kind of item, its instruction file, its plugins, or where its files are. */
export type HarnessTab = PageKind | 'instructions' | 'plugins' | 'about';
/** Installed: this harness is present in this home (presence.ts presentTools), so it appears in Harnesses' strip. */
export const harnessPresent = (home: HomeView, tool: HarnessId) => home.sync.present.includes(tool);
/** Managed: Central Knot reads and writes this harness in this home (presence.ts managedTools), so it has tabs. */
export const harnessManaged = (home: HomeView, tool: HarnessId) => home.sync.managed.includes(tool);
/** A selected tool no longer installed in this home is forgotten, along with its Harnesses result and any Manage question for an absent tool. */
function forgetLostHarness() {
  if (!state.home) return;
  forgetManageQuestion(state.home);
  if (state.harness && !harnessPresent(state.home, state.harness)) {
    const lost = state.harness;
    state.harness = undefined;
    if (state.outcome?.page === 'harnesses' && state.outcome.tool === lost) state.outcome = undefined;
  }
}
/** Harnesses Instructions tab UI: open inline edited-copy choice and inline review (base or another tool's blocking draft). */
export const harnessInsUi: { choose?: HarnessId; review?: 'base' | 'draft' } = {};
/** Drops Harnesses tab UI, untyped inline base proposals, and untyped restoring tool reviews (including on Instructions); typed drafts stay with confirmDiscard cleared. */
export function forgetHarnessInsUi() {
  const baseInline = harnessInsUi.review === 'base';
  harnessInsUi.choose = undefined;
  harnessInsUi.review = undefined;
  if (baseInline && state.baseEdit && !baseDraftTyped()) state.baseEdit = undefined;
  // Also closes an untyped restoring review left open on Instructions: only typed drafts survive leaving a Harnesses tab.
  if (state.instructionEdit?.restoring) state.instructionEdit = undefined;
  if (state.instructionEdit) state.instructionEdit.confirmDiscard = false;
  if (state.baseEdit) state.baseEdit.confirmDiscard = false;
}
/** Place captured when a base, instruction, or marketplace act starts (home, page, Harnesses tool and tab), so a late result lands where its click was made. */
export interface ActionPlace { home?: string; page: Page; tool?: HarnessId; tab?: HarnessTab }
export const actionPlace = (): ActionPlace => ({ home: state.home?.home, page: state.page, tool: state.page === 'harnesses' ? state.harness : undefined, tab: harnessTabShown() });
export const atPlace = (at: ActionPlace) => state.home?.home === at.home && state.page === at.page && (at.page !== 'harnesses' || (state.harness === at.tool && harnessTabShown() === at.tab));
export const outcomeAt = (at: ActionPlace, fields: Omit<Outcome, 'page' | 'tab'>): Outcome =>
  ({ page: at.page, ...(at.page === 'harnesses' ? { tool: at.tool, tab: at.tab } : {}), ...fields });
/** Result waiting at its place after landing while another place was open; claimed on return. */
let waitingOutcome: { at: ActionPlace; outcome: Outcome } | undefined;
/** Drops any waiting result (called when a queued click starts writing in clicklist.ts). */
export function clearWaitingOutcome() { waitingOutcome = undefined; }
/** Moves a waiting result onto `state.outcome` once back at its place, or drops it if another home opened. */
export function claimWaitingOutcome() {
  if (!waitingOutcome) return;
  if (waitingOutcome.at.home !== state.home?.home) { waitingOutcome = undefined; return; }
  if (!atPlace(waitingOutcome.at)) return;
  const { outcome } = waitingOutcome;
  waitingOutcome = undefined;
  tell(outcome, '', { checkProfile: false });
}
/** Publishes a result at `at`: immediately when still there, else announced in the status bar and held for return if it carries a band or Undo. */
export function tellAt(at: ActionPlace, outcome: Outcome | undefined, otherwise = '') {
  if (atPlace(at)) { tell(outcome, otherwise); return; }
  const told = outcome && withProfileUse(outcome);
  if (told && !saidInStatusBar(told)) waitingOutcome = { at, outcome: told };
  announce(told ? spoken(told) : otherwise);
}
/** The tab of the harness page on screen, if one is: Harnesses with a harness open that this home still manages. */
export const harnessTabShown = (): HarnessTab | undefined => (state.page === 'harnesses' && state.harness && state.home && harnessManaged(state.home, state.harness) ? state.harnessTab : undefined);
/**
 * Whether a result belongs to the page on screen, the one rule for it: its page, and on Harnesses its tool and its tab where it names
 * them (the header draws only such a result, matrix.ts outcomeShown; pluginstate.ts applyOutcome retires one there).
 */
export const outcomeOnPage = (outcome: Outcome) => outcome.page === state.page
  && (outcome.page !== 'harnesses' || ((!outcome.tool || outcome.tool === state.harness) && (!outcome.tab || outcome.tab === harnessTabShown())));
/** The kind whose table is on screen on a harness's page, if one is. */
export const harnessKindShown = (): PageKind | undefined => { const tab = harnessTabShown(); return isKind(tab) ? tab : undefined; };
export interface BaseEdit {
  quick?: boolean;
  allBeforeStop?: boolean;
  all?: boolean;
  revision?: string;
  text: string; hash: string; tools: HarnessId[]; stage: 'edit' | 'review';
  /** Where the draft came from: a tool's own instructions (they move into the base), a tool's edited copy (to use as the base),
   *  the base going back into one tool whose copy was edited, the base written again where it is missing or older, an earlier
   *  version, or a draft one of the person's tools wrote from every tool's instructions. */
  source?: { kind: 'own' | 'copy' | 'putBack' | 'update' | 'version' | 'draft'; tool?: HarnessId };
  /** Exact local text loaded when a file-adoption draft opened; editedness is derived from `text !== loadedText`. */
  loadedText?: string;
  /** A draft a tool wrote (`source.kind` 'draft', `source.tool` wrote it): each sorted tool's own text as the draft left it, which
   *  replaces that tool's own text on saving, and the hash of each file the draft was written from. */
  own?: Partial<Record<HarnessId, string>>;
  read?: Partial<Record<HarnessId, string>>;
  /** The hash of the base that draft was written from. */
  readBase?: string;
  confirmDiscard?: boolean; fullDiff?: boolean;
  /** Why the review is shown again: the base or a file changed since it was last shown. */
  conflict?: string;
  /** The ticks before "Stop sharing with every tool…" emptied them, put back if the person goes back to editing. */
  ticksBeforeStop?: HarnessId[];
}

/**
 * The panel that sets up a draft of the base, while it is open under the base's text (basecard.ts draftPanel): the tool that
 * will write it, the model typed for that tool ('' for its own default; choosing another tool clears it), the prompt it will be
 * sent as main last read it (when the panel opened, or when a Start or a dropped draft found the files changed), and why the
 * last try gave no draft. Nothing of it is stored.
 */
export interface DraftPick { tool: HarnessId; model: string; prompt: string; problem?: string }

/** The text a tool's editor works on: its own instructions, without the base block when it gets the base. */
export const ownText = (file: InstructionFile) => (file.base ? file.base.own : file.text);

export const state = {
  home: undefined as HomeView | undefined,
  page: 'overview' as Page,
  /** The home last asked for, so Try again retries that one. */
  lastMode: undefined as HomeMode | undefined,
  find: '',
  /** The skill shown in the Library's Files view. */
  item: undefined as string | undefined,
  busy: undefined as string | undefined,
  /** What the last click on MCP servers did. */
  mcpResult: undefined as PassResult | undefined,
  agentsResult: undefined as PassResult | undefined,
  /** What sync and actions did, newest last: read when the History page opens or the home changes (pagedata.ts). */
  history: pageData<HistoryEvent[]>(),
  /** How long History keeps things, as Settings saves it: History and the Deletes say it; read with History's events, at launch and at each settings change (readHistoryDays). */
  historyDays: undefined as HistoryDays | undefined,
  /** What the last click on skills did, shown until the next action or read. */
  skillsResult: undefined as PassResult | undefined,
  /** The Library: its list, or one skill's files and contents beside a list of the skills (its Files view). */
  libraryView: 'list' as 'list' | 'files',
  /**
   * The Library's segment: every kind, or one (its kind switch, matrix.ts kindSwitch). Skills in the sidebar selects skills.
   * Otherwise kept across pages and homes, never stored; one with no segment in the open home is shown as All (matrix.ts segmentKinds).
   */
  libraryKind: 'all' as PageKind | 'all',
  /** Counts moves to another page, so what belongs to one visit (an armed Delete) can tell it has ended. */
  visit: 0,
  /**
   * What the status bar says (announce): the newest message, whether it is for screen readers only, and its place in
   * the order messages were said, so the newest always wins.
   */
  said: { text: '', quiet: false, seq: 0 } as { text: string; quiet: boolean; seq: number; link?: { label: string; run: () => void }; notices?: string[]; shown?: string },
  /** What the last action did, said on the page it happened on until the next action or page (Outcome). */
  outcome: undefined as Outcome | undefined,
  /**
   * The card hanging from the header, one at a time (renderer.ts resultHere): a result shown whole (Show all: matrix.ts
   * wholeToggle), an item list's outcome, kept result or first background problem, Plugins' run or problem; or the sync notices
   * (matrix.ts noticesCard), named by the list and place they are of (`noticesOf`) with how many had arrived when it opened
   * (`upTo`). Folded by renderer.ts foldResult, and let go when what it shows is no longer drawn (renderer.ts resultHere); a newer
   * result is another object, so it shows folded.
   */
  shownWhole: undefined as Outcome | PassResult | DestinationResult | LastRun | string | { noticesOf: string; upTo: number } | undefined,
  /** What the tools' session history shows was used (usage.ts), for this home: collected when it opens and on Update usage statistics (collectUsage). */
  usage: pageData<UsageReading>(),
  /** Whether the usage band shows above the Library's list (matrix.ts usageBand): opened by Update usage statistics, closed by its close button and when a home opens. */
  usageBand: false,
  /** Each tool's instruction file: read when the Instructions page opens or the home changes (pagedata.ts). */
  instructions: pageData<InstructionFile[]>(),
  /** The one instruction file being edited (InstructionDraft). */
  instructionEdit: undefined as InstructionDraft | undefined,
  /** Only in… drafts survive switching tools and returning to shared text. Keyed by home and tool. */
  additions: new Map<string, InstructionDraft>(),
  /** The base instructions and which tools get them, read with the instruction files. */
  base: undefined as BaseView | undefined,
  /** The base being edited: its text and tools so far, the hash it was opened at, and where the draft came from. */
  baseEdit: undefined as BaseEdit | undefined,
  /** The panel that sets up a draft of the base, while it is open (DraftPick). */
  draftPick: undefined as DraftPick | undefined,
  /** The tool writing a draft of the base right now. */
  drafting: undefined as HarnessId | undefined,
  /** Sync notices the person has dismissed, by History event or item, and a background pass's problems (matrix.ts listResult). */
  dismissed: new Set<string>(),
  /** Sync notices seen, and when: drawn in the header's lines or its open card while the window had the focus (matrix.ts markSeen). */
  seenNotices: new Map<string, number>(),
  /** Whether the content is wide enough to dock an open row's details beside its table; set by the renderer's layout. */
  wide: false,
  /** The tool selected on Harnesses (places.ts resolveHarness picks a default when unset). */
  harness: undefined as HarnessId | undefined,
  harnessTab: 'skills' as HarnessTab,
  /** The window chooses the sidebar shape until the person uses the toggle, which holds until the window crosses the rail breakpoint. */
  sidebar: undefined as 'open' | 'rail' | undefined,
  /** The rows a click pins where they were, on the list on screen (pinnedRows). */
  pinned: noPins(),
  /** MCP sign-in: what each column's last Check said in the open home (mcpsigninpage.ts), hydrated from app-settings.json on home open. */
  mcpSignin: { home: '', columns: {} } as SigninChecks,
  /** The Sessions page's period (sessionspage.ts): read when the page opens, on Refresh and on a choice of period (loadSessions); never stored. */
  sessions: pageData<DayRows | PeriodRows>(),
  /** Which period the Sessions page reads: Today at launch, kept while the window is open, across pages and homes (7 days only where kept). */
  sessionsDay: 'today' as SessionsDay,
  /** Inline refusal or save failure from the Sessions page's keeping control; cleared when keeping changes cleanly or home changes. */
  keepProblem: undefined as string | undefined,
};

/**
 * The rows pinned on the list on screen (itemrow.ts Pinned): the list asks for them each time it is drawn, by its own name; a
 * click on a row's own switch pins that row in place (matrix.ts pinRow), a usage reading as it lands pins the rows it could move
 * (matrix.ts holdOrder), and MCP sign-in pins each row as it is first drawn (mcpsigninpage.ts inPlace). A draw lets them go that
 * asks for another list or for none (another page, tab, view or plugin's page, another Sort or chip: drawPage); so do Refresh
 * (readAgain), Put in order (unpin, from matrix.ts rowsHeld), Select's batch (applyByKind) and a new text in the Library's Find
 * (matrix.ts newFind). A tool's tab's Find keeps them. Asked for outside a draw (a click, a reading landing), they are the ones
 * kept when the name is the list on screen's, else a set kept nowhere, so a pin there is lost. In memory only. `Group`: what the
 * list groups its rows by (matrix.ts its headings, pluginstate.ts a plugin's place).
 */
let drawing = false, asked = false;
export const pinnedRows = <Group extends string | number>(list: string): Pinned<Group> => {
  if (drawing) { asked = true; state.pinned = pinsOn(state.pinned, list); }
  return (state.pinned.list === list ? state.pinned : noPins()) as Pinned<Group>;
};
/** Draws the page (renderer.ts render): a draw that asked for no pinned rows lets them go. */
export function drawPage(draw: () => void) { drawing = true; asked = false; try { draw(); } finally { drawing = false; } pruneHookSources(); if (!asked) unpin(); }
/** Every pinned row is let go: each takes its own place in the order again. */
export const unpin = () => { state.pinned = noPins(); };

let render = () => {};
export const setRenderer = (next: () => void) => { render = next; };
/** The place drawn, home included (places.ts placeDrawn, handed in by renderer.ts): where a waiting focus belongs. */
let placeDrawn = () => '';
export const setPlaceDrawn = (place: () => string) => { placeDrawn = place; };
/**
 * A control that was to have the focus but is drawn disabled for now (a strip's Turn off on Instructions while the marketplaces
 * are read again after its Undo): the next draw that enables it gives it the focus, in the same place (placeDrawn), while the
 * focus is still on the body before and after that draw. A disabled control takes no focus, so without this the focus would
 * stay on the body.
 */
let waitingFocus: { ids: readonly string[]; place: string } | undefined;
/** Whether nothing has the focus. */
const focusOnBody = () => !document.activeElement || document.activeElement === document.body;
/** First present, enabled control in `ids`. */
export const firstEnabled = (...ids: (string | undefined)[]): HTMLElement | null =>
  ids.map(id => (id ? document.getElementById(id) : null)).find(el => el && !(el as HTMLButtonElement).disabled) ?? null;
/** Focuses the first present, enabled control in `ids`. */
export const focusFirst = (...ids: (string | undefined)[]) => firstEnabled(...ids)?.focus();
/** Focuses the control; one drawn disabled is kept as waitingFocus (with its fallback ids, if any). */
const giveFocus = (control: HTMLElement | null, preventScroll: boolean, ids?: readonly string[]) => {
  control?.focus({ preventScroll });
  const disabled = control && document.activeElement !== control && (control as HTMLButtonElement).disabled;
  waitingFocus = disabled ? { ids: ids ?? [control.id], place: placeDrawn() } : undefined;
};
/** Whether `id` currently has focus, or is waiting to regain it on the next draw while focus rests on the body. */
export const hasOrWaitsFocus = (id: string) => document.activeElement?.id === id || (focusOnBody() && !!waitingFocus?.ids.includes(id));
/**
 * A control replaced, while its click ran, by another under a new id (matrix.ts keepOpenAcross: a plugin's row's Put only, whose line
 * is now the Library row's): the focus it had, or was waiting to get back (waitingFocus), goes to the first drawn enabled id in `to`.
 * With `allowBody` (deferred Find handoff after the old button unmounted), also transfers while focus is still on the body.
 * A focus the person moved elsewhere meanwhile stays where it is.
 */
export function passFocus(from: string | readonly string[], to: string | readonly string[], allowBody = false) {
  const fromIds = typeof from === 'string' ? [from] : from;
  const activeId = document.activeElement?.id;
  const had = !!activeId && fromIds.includes(activeId);
  const waited = focusOnBody() && (allowBody || !!waitingFocus?.ids.some(id => fromIds.includes(id)));
  if (had) (document.activeElement as HTMLElement).blur();
  if (had || waited) waitingFocus = { ids: typeof to === 'string' ? [to] : to, place: placeDrawn() };
}
/** Draws, then puts focus back on the control that had it (or waitingFocus), found by id and without scrolling to it: a control drawn again is a new element. */
export const keepingFocus = (draw: () => void) => {
  const active = document.activeElement;
  const wait = waitingFocus;
  const samePlace = wait?.place === placeDrawn();
  const waited = focusOnBody() && samePlace ? wait!.ids : undefined;
  const focused = active?.id ? [active.id] : waited;
  waitingFocus = undefined;
  draw();
  if (!focused?.length || (document.activeElement?.id && focused.includes(document.activeElement.id))) return;
  // A waiting focus never takes over from a control the draw itself focused.
  if (focused === waited && !focusOnBody()) return;
  const target = (acting() ? null : firstEnabled(...focused)) ?? focused.map(id => document.getElementById(id)).find(Boolean) ?? null;
  giveFocus(target, true, focused);
};
/** Re-renders (renderer.ts render, which keeps the focus where it was). */
export const rerender = () => { reportInstructionDraft(); render(); };

/** The practice copy's note on the Overview, shown until the person hides it (kept per viewer, in this window's storage). */
const PRACTICE_NOTE = 'ck-practice-banner-dismissed';
export const practiceNoteOpen = (): boolean => !readFlag(PRACTICE_NOTE);
export const setPracticeNote = (open: boolean): void => writeFlag(PRACTICE_NOTE, !open);

/**
 * Says something in the status bar, kept in state (state.said) so a redraw paints the same thing. The newest message is
 * the one shown. A quiet announcement is for screen readers only: the page already shows the same thing (a band), or, for
 * one about sync notices (`notices`), will once each is seen (paintStatusMessage). When `shown` is given (pluginstate.ts
 * runEnded: a run's unchanged clicks, where the header already holds the rest), it must be a prefix of `text`: the bar
 * shows and tooltips `shown`, while the rest of `text` stays visually hidden so screen readers still hear the whole string.
 */
export function announce(text: string, quiet = false, link?: { label: string; run: () => void }, notices?: string[], shown?: string) {
  state.said = { text, quiet, seq: state.said.seq + 1, link, notices, shown };
  paintStatusMessage();
}

/**
 * Profiles in use before an act began, with its home, whether the status bar named a profile then (`named`: one in use, or
 * `Everyday · changed`; else No profile), and the ids of the profiles the page knew then (`known`: one read in only after the act,
 * made outside the page, did not come into use through it), so tell and pluginstate can say when the act ended all of them or
 * brought one into use.
 */
export interface ProfilesBefore { home: string; profiles: Profile[]; named: boolean; known: string[] }
let actBefore: ProfilesBefore | undefined;
/** Snapshots the open home, the profiles in use in it and whether one was named, before an act starts (busy, queueClick, pluginstate.ts). */
export function profilesBefore(): ProfilesBefore | undefined {
  if (!state.home) return undefined;
  const now = profileNowIn(state.home);
  return { home: state.home.home, profiles: now.inUse, named: now.inUse.length > 0 || !!now.changed, known: (state.home.profiles?.profiles ?? []).map(profile => profile.id) };
}
/**
 * What an act did to the profile the status bar names, `before` (defaults to busy's `actBefore` when omitted/undefined) against
 * `after` (same home): where every profile in use before stopped being in use, `Everyday · changed` where `after` names the one
 * last switched to or in use earlier, else profileLeftUse; where none was named before and some it knew are in use after,
 * profileCameIntoUse for those; else undefined (a return from `Everyday · changed` to Everyday says nothing: the status bar named it before).
 * A result keeps `Everyday · changed` spoken and as its reason for a band; what is drawn of it is words.ts drawnProfileLine's (nothing:
 * the status bar's profile item says it, and the control's hover said it before the click, words.ts profileStops).
 */
export function profileUseLine(before: ProfilesBefore | undefined = actBefore, after: HomeView | undefined = state.home): string | undefined {
  if (!before || !after || after.home !== before.home) return undefined;
  const now = profileNowIn(after), ended = endedProfiles(before.profiles, now.inUse);
  if (ended.length) return now.changed ? changedName(now.changed.name) : profileLeftUse(ended.map(profile => profile.name));
  const came = before.named ? [] : now.inUse.filter(profile => before.known.includes(profile.id));
  return came.length ? profileCameIntoUse(came.map(profile => profile.name)) : undefined;
}
/** Appends profileUseLine's words when an act in the same home ended every profile that was in use before it, or brought one into use from No profile. */
function withProfileUse(outcome: Outcome, { checkProfile = true, before = actBefore }: { checkProfile?: boolean; before?: ProfilesBefore } = {}): Outcome {
  if (!checkProfile || outcome.refused || outcome.profileLine) return outcome;
  const line = profileUseLine(before);
  return line ? { ...outcome, text: [outcome.text, line].filter(Boolean).join(' '), profileLine: line } : outcome;
}

/**
 * Sets what the last action did (or clears it, saying `otherwise`), and says it. A result with nothing to offer (no
 * button, Undo or History link) is said in the status bar; one with a band is heard by screen readers, since the band
 * already shows it.
 */
export function tell(outcome: Outcome | undefined, otherwise = '', options?: { checkProfile?: boolean; before?: ProfilesBefore }): void {
  const told = outcome && withProfileUse(outcome, options);
  if (told) waitingOutcome = undefined;
  state.outcome = told;
  // Said in a plugin run's place (Plugins, Instructions, or a tool's tab of either), the newer result: the run's goes, so this one's ×
  // uncovers nothing older (pluginstate.ts overRun). A refused click (nothing changed) keeps any surviving plugin run Undo intact.
  if (overRun(told) && !told?.refused) closeRun();
  if (!told) announce(otherwise);
  else { announce(spoken(told), !saidInStatusBar(told)); told.said = state.said.seq; }
}

/** How each tool in the open home was found (CLI, desktop app, or both), for reload advice (reload.ts). */
export const toolWays = () => waysFrom(state.home?.snapshots);
/** A result as the status bar and screen readers say it: its sentence, marketplace advice, reload advice, then its reasons. */
const spoken = (outcome: Outcome) => [outcome.text, ...staleMarketplaceNotes(outcome.stale ?? []), outcome.reloads ? reloadAdvice(outcome.reloads, toolWays()).text : '', ...(outcome.reasons ?? []).map(reason => (typeof reason === 'string' ? reason : reason.join('')))].filter(Boolean).join(' ');
/** One click's own result: where it left something undone it says so first, unless its sentence already names the shortfall (`namesShortfall`). */
export const notDoneFirst = (outcome: Outcome): Outcome => (outcome.warn && !outcome.namesShortfall ? { ...outcome, text: `Didn’t go through in every tool: ${outcome.text}` } : outcome);

/** Whether the window shows: it has shown once (windowShown) and is not hidden (the Sessions page asks: sessionspage.ts). */
export const windowVisible = () => windowShown && !document.hidden;

/** Paints the status bar's message from state.said (`shown` when given, else `text`, with that visible string as its tooltip and any spoken suffix visually hidden). */
export function paintStatusMessage() {
  const region = document.getElementById('announcement')!;
  const told = state.said;
  // The first sentence, then the rest, so a narrow bar can drop the rest whole rather than cut a word (style.css).
  const shown = told.shown ?? told.text;
  if (region.dataset.text !== told.text || region.title !== shown) {
    region.dataset.text = told.text;
    const [, first, rest] = /^(.+?[.!?])(\s.+)?$/s.exec(shown) ?? [shown, shown, ''];
    const tail = told.shown !== undefined && told.text.startsWith(shown) ? told.text.slice(shown.length) : '';
    const parts = [shown ? h('span.said-first', {}, first) : null, rest ? h('span.said-rest', {}, ` ${rest.trim()}`) : null, tail ? h('span.visually-hidden', {}, tail) : null];
    region.replaceChildren(...parts.filter((part): part is HTMLElement => !!part));
  }
  region.title = shown;
  // A link that belongs to the message (the release notes after an update) goes with it.
  const link = document.getElementById('said-link');
  if (link) { link.hidden = !told.link || told.quiet; link.textContent = told.link?.label ?? ''; link.onclick = told.link?.run ?? null; }
  // Only a message that repeats what the page shows (announced quiet) is for screen readers alone. A result the page didn't
  // draw (no band on this page, or held back) is shown here after all: the drawn result is marked data-outcome. So is news of a
  // sync notice not seen yet (matrix.ts noticeUnseen): one the header only counts, or of a kind not on show.
  const quiet = told.quiet && !(state.outcome && told.text === spoken(state.outcome) && !document.querySelector('[data-outcome]')) && !told.notices?.some(noticeUnseen);
  region.classList.toggle('visually-hidden', quiet);
  // A narrow status bar keeps sentence 1 whole beside a keyboard-readable mark when sentence 2 wraps, or, if sentence 1 or its link
  // would clip, shows sentence 1 as far as it fits (cut with "…") beside the mark, whose card holds the whole message and its link.
  const mark = document.getElementById('message-mark'), reopened = markOpen();
  if (mark) {
    mark.hidden = !shown || quiet;
    const cardKey = `${shown}\0${told.link?.label ?? ''}`;
    if (shown && mark.dataset.shown !== cardKey) {
      mark.dataset.shown = cardKey;
      const card = told.link ? [shown, ' ', h('button.inline-link', { type: 'button', id: 'message-mark-link', onclick: () => { closeInfoCard(); state.said.link?.run(); } }, told.link.label)] : shown;
      mark.replaceChildren(infoMark('message-mark-btn', 'status message', card, { face: icon('info', 14) }));
    }
  }
  fitStatusMessage(reopened);
}

const markOpen = () => !!document.getElementById('message-mark-btn-card')?.matches?.(':popover-open');
/**
 * Refits #status-message after announcements, renders, resize or fonts: keeps whole sentence 1 with the mark when sentence 2 wraps
 * (.message-more), or, if sentence 1 or #said-link would clip, drops the link and shows sentence 1 as far as it fits beside the
 * mark (.message-cut): whole where only the link did not fit (style.css).
 */
export function fitStatusMessage(reopened = false): void {
  const box = document.getElementById('status-message'), region = document.getElementById('announcement');
  if (!box || !region) return;
  box.classList.remove('message-cut', 'message-more');
  if (!region.classList.contains('visually-hidden')) {
    const first = region.querySelector<HTMLElement>('.said-first'), link = document.getElementById('said-link');
    const clipped = () => (!!first && first.scrollWidth > first.clientWidth + 1) || (!!link && !link.hidden && box.scrollWidth > box.clientWidth + 1);
    if (clipped()) box.classList.add('message-cut');
    else if (region.scrollHeight > region.clientHeight + 1) {
      box.classList.add('message-more');
      if (clipped()) { box.classList.remove('message-more'); box.classList.add('message-cut'); }
    }
  }
  if (reopened || markOpen()) syncInfoCard(true);
}

/**
 * Takes a new view, including the view set aside for this home. `say` gets the view as taken, before it replaces the one on screen.
 * Fresh notices in a background view are “Sync changed” news. A held notice is said when the action ends.
 * When its tools changed (one appeared or went away), or there was no home before, the
 * page follows: a page whose kind is no longer here gives way to the Overview, saying why, and a page with its own data
 * reads it again (unless `reload` is false: the caller reads it itself).
 */
export function setHome(view: HomeView | null | undefined, { reload = true, say, background = false, sayNews = true, refresh = false }: {
  reload?: boolean; say?: (view: HomeView) => void; background?: boolean; sayNews?: boolean; refresh?: boolean;
} = {}): void {
  if (!view) return;
  const held = setAside?.home === view.home ? setAside : undefined;
  view = withSetAside(held, view);
  setAside = undefined;
  say?.(view);
  const news = background ? view : held;
  if (news) takeBackgroundNews(news);
  const before = state.home ? homeTools().join() : undefined;
  // Each notice's place in the order of arrival is given as its view is taken: the newest is the last to arrive, of any kind.
  for (const [, notices] of noticesByKind(view)) for (const notice of notices) noticeArrived(notice.history);
  const newInstructions = view.instructionSeen && view.instructionSeen !== state.home?.instructionSeen;
  state.home = keepUnshown(state.home, view);
  // A cell an MCP sign-in check was asked about that this view shows gone, switched off or as another copy is held for no more.
  if (followView(state.mcpSignin, view, { refresh }) && view.mode !== 'fixture') {
    void api()?.keepSignin?.(state.mcpSignin.home, state.mcpSignin.saved ?? []).catch(() => undefined);
  }
  if (news && !acting() && sayNews) sayBackgroundNews();
  // A closed background problem stays closed while it still stands, and is forgotten once it doesn't (matrix.ts standingBackgroundProblems).
  const standing = new Set(standingBackgroundProblems().map(({ problem }) => problemKey(problem)));
  for (const key of state.dismissed) {
    if (key.startsWith('problem:') && !standing.has(key)) state.dismissed.delete(key);
  }
  // A record taken over at this view's look (types.ts HomeView tookOver), after whatever the read itself said.
  if (view.tookOver) announce(view.tookOver);
  forgetLostHarness();
  if (before !== undefined && homeTools().join() === before) {
    // A pass can add events without changing the set of managed tools.
    if (background && reload && state.page === 'history') void loadHistory();
    if (reload && newInstructions && (state.page === 'instructions' || harnessTabShown() === 'instructions')) void loadInstructions(view.readId);
    return;
  }
  leaveAbsentPage();
  if (reload) void loadPageData(state.page, { readId: view.readId });
}

/** Where focus goes when the running work ends, when its result replaced the control that started it (a review opening, Add's switch, the row an Undo undid). */
let focusAfterBusy: string | readonly string[] | undefined;
let skipDisabledAfterBusy = false;
/** Sets focusAfterBusy from another page's action (the Plugins page's Undo, or a line's Undo returning focus to its row). */
export const focusWhenDone = (id: string | readonly string[]) => { focusAfterBusy = id; skipDisabledAfterBusy = false; };
/** Sets focusAfterBusy for controls that fall back past locked/disabled ids via firstEnabled rather than waiting in waitingFocus. */
export const focusEnabled = (ids: readonly string[]) => { focusAfterBusy = ids; skipDisabledAfterBusy = true; };

/**
 * Why the page is acting, while it is: work under busy (its line), or clicks in the page's list (clicklist.ts). Meanwhile no
 * route opens another home, a background refresh waits, and the writes to the home are off, each saying why (dom.ts button and
 * toggle take the reason as `disabled`): Refresh, Automatic sync, Turn these off, Resume, an opened row's controls, History's
 * actions, Profiles, the sources page (words.ts pageNames), Instructions, the Git repo, a tool's Manage switch, first setup's
 * choices, Settings' Add found items automatically, the Plugins page's other actions and the other-build screen. A row's switch or Add
 * (the item lists and Plugins) joins the list instead; Settings' own switches, which write the app's settings, stay on.
 * showActing marks body[data-busy] for the end-to-end checks and says held news when acting ends, before the finished draw.
 */
export const acting = (): string | undefined => state.busy || (clickList.running ? 'Waits until the switches clicked are done.' : undefined);
/** Marks whether the page is acting and, at its end, says any news held for this draw. */
export const showActing = () => {
  document.body.dataset.busy = String(!!acting());
  if (!acting()) sayBackgroundNews();
};
/** What follows any acting once it ends: a background refresh asked for meanwhile runs, and the Git repo's count is read again (no fetch). */
export function afterActing() {
  if (!acting() && menuSyncHome) void syncNow(menuSyncHome);
  drainOwedRefresh();
  if (state.home) loadRepoSoon();
}

/** What the page says when work stopped half way: the page may no longer show what is true. */
const couldNotFinish = () => (state.home ? `That could not finish. Still on ${state.home.label}. Click Refresh to see where things stand.` : 'Could not read this home. Nothing changed. Try again.');

/**
 * One piece of work at a time: every mutating control is disabled while it runs. Its "Reading…" message gives way, when
 * the work said nothing of its own, to what the status bar said before. A background refresh that arrived meanwhile runs
 * once it is done. `work` is given the page it was started on: ordinary results (`tell`) show only on that page and go on
 * leaving, item clicks (`sayRun`) announce in the status bar while elsewhere and never wait, and base, instruction save/undo,
 * and marketplace acts (`applyBaseChange`, `undoBaseChange`, `saveInstructionText`, `undoInstruction`, `pluginstate.ts addMarketplace`,
 * `pluginstate.ts declineMarketplace`) go through `tellAt`, which announces in the status bar while elsewhere and holds a band or
 * Undo result (`waitingOutcome`) to show on return (`claimWaitingOutcome`).
 * Acts that only read pass `{ readsOnly: true }` to keep a waiting result; writing acts (including queued writes via `clearWaitingOutcome`), `closeResult`, and `accept` drop it.
 */
export async function busy(message: string, work: (page: Page) => Promise<void>, { readsOnly = false }: { readsOnly?: boolean } = {}) {
  const focused = document.activeElement?.id, started = document.activeElement, page = state.page;
  const before = state.said;
  // Any other action, an Undo too, ends the run of clicks (clicklist.ts).
  endRun();
  state.outcome = undefined;
  if (!readsOnly) waitingOutcome = undefined;
  state.busy = message;
  showActing();
  announce(message);
  const working = state.said.seq;
  rerender();
  const previousBefore = actBefore;
  actBefore = profilesBefore();
  try { await work(page); }
  catch { announce(couldNotFinish()); }
  finally { actBefore = previousBefore; }
  // When the work said nothing since its "Reading…", what was said before comes back.
  if (state.said.seq === working) announce(before.text, before.quiet, before.link, before.notices, before.shown);
  // If the person moved focus elsewhere while the work ran, preserve that focus across the final redraw instead of stealing it back.
  const active = document.activeElement;
  const moved = !focusOnBody() && active !== started && (!focused || active?.id !== focused) ? active : undefined;
  state.busy = undefined;
  showActing();
  rerender();
  // Back on the control that had it without scrolling to it; a control the work put in its place is scrolled to.
  const movedEl = moved ? (moved.id ? document.getElementById(moved.id) : (moved as HTMLElement).isConnected ? moved as HTMLElement : null) : null;
  const afterIds = typeof focusAfterBusy === 'string' ? [focusAfterBusy] : focusAfterBusy ?? [];
  const candidates = [...afterIds, ...(skipDisabledAfterBusy && !afterIds.length ? [] : [focused])];
  const next = movedEl ?? (skipDisabledAfterBusy ? firstEnabled(...candidates) : candidates.map(id => (id ? document.getElementById(id) : null)).find(Boolean));
  if (next) giveFocus(next, next === movedEl || next.id === focused);
  focusAfterBusy = undefined;
  skipDisabledAfterBusy = false;
  // Any change may change what differs from the git repo.
  afterActing();
}

/**
 * Opens a home (a switch, or the first at launch), where setHome only takes a newer view of the same one. Everything
 * read or chosen for the home before is let go: its pages' data (each starts over at reading; the open page's is read for
 * this home at once, the others as they open), the marketplace choices and the open skill. An unsaved Instructions draft is kept: the Instructions page
 * offers to copy or discard it.
 */
function accept(view: HomeView): HomeView {
  actBefore = undefined;
  state.home = undefined;
  // The last results, the rows pinned where they were, and Select's mode with its ticks, are the last home's.
  Object.assign(state, { skillsResult: undefined, mcpResult: undefined, agentsResult: undefined, item: undefined });
  unpin();
  stopSelecting();
  profileState.changes = undefined;
  profileState.fromMenu = undefined;
  // A harness page belongs to the home it was opened in.
  state.harness = undefined;
  if (!toolDraftTyped()) state.instructionEdit = undefined;
  // The base and its editor belong to the home they were read in.
  state.base = undefined;
  state.baseEdit = undefined;
  waitingOutcome = undefined;
  forgetHarnessInsUi();
  state.draftPick = undefined;
  resetPageData(state.instructions);
  resetPageData(state.history);
  forgetHistoryReads();
  forgetHistoryFolds();
  forgetManageQuestion();
  if (state.page === 'history') openHistoryWindow();
  resetPageData(state.usage);
  resetPageData(state.sessions);
  state.keepProblem = undefined;
  state.usageBand = false;
  // Hydrate compact saved MCP sign-in outcomes for this home (never Practice); setHome's followView prunes stale entries immediately.
  const saved = view.mode === 'fixture' ? [] : readSavedSignin(view.signinKept);
  state.mcpSignin = { home: view.home, columns: {}, ...(saved.length ? { saved } : {}) };
  drop(turn => turn.state === 'waiting');
  endRun();
  resetMarket();
  resetHookSources();
  // The note of what plugin updates did by themselves is about one home.
  void loadPluginUpdates();
  setHome(view, { reload: false });
  // The Library's Find: the last home's answer let go (matrix.ts findInHome).
  findInHome(view.home);
  void loadPageData(state.page, { readId: view.readId });
  // Usage is collected for every home it opens, in the background (collectUsage).
  void collectUsage();
  // The sidebar counts what waits each way for the repo, so it is read with the home (no fetch: that waits for the page).
  if (state.page !== 'repo') void loadRepo(false);
  // The sidebar counts the sources too (their last reads: no network).
  if (state.page !== 'sources') void loadSources();
  return state.home!;
}

/** Whether the window has shown: false only after a start at sign-in with no window (main.ts startedHidden, the page's `start`), until it first shows. */
let windowShown = new URLSearchParams(globalThis.location?.search).get('start') !== 'hidden';
api().onWindowShown(() => { const first = !windowShown; windowShown = true; if (first) void collectUsage(); });
document.addEventListener('visibilitychange', () => { if (windowVisible()) windowBack(); });

/**
 * Collects usage: main's usage:read reads the tools' own session history on this computer, and nothing leaves it. By itself
 * when a home opens (accept; after a start with no window, once the window first shows), and on Update usage statistics
 * (`asked`), whose click opens the band (state.usageBand); one by itself that fails is said in the status bar, and opens no band
 * that would move the list. Not `busy`: it changes nothing, so the
 * page stays usable meanwhile. An answer for a home switched meanwhile is dropped (accept resets the slot). A reading that lands
 * moves no row: once its answer is known to be kept, the list on screen is held where it is (matrix.ts holdOrder), then the slot takes it.
 */
export async function collectUsage({ asked = false } = {}) {
  const home = state.home?.home;
  if (!home) return;
  if (!asked && !windowShown) return;
  if (asked) state.usageBand = true;
  const reading = readPageData(state.usage, () => api().readUsage(home), holdOrder);
  rerender();
  const landed = await reading;
  if (landed === 'failed' && !state.usageBand) announce(usageNotCollected);
  if (landed !== 'dropped') rerender();
}

/**
 * The rows to flash on their next draw, by row id (itemrow.ts rowId), each with the time its ask lapses: a click's, an Undo's or
 * a Restore's waits for the row's next draw whenever it comes (flashRow); a notice's lapses after 3 s (askFlash, from matrix.ts
 * syncNotice). matrix.ts takeFlash reads it.
 */
export const flashRequests = new Map<string, number>();
/** The row flashes on its next draw. */
const flashRow = (row: RowKey) => { if (row.key) flashRequests.set(rowId(row.kind, row.key), Infinity); };
/** Asks for row `id` to flash on a draw before `until`: an ask already there that has not lapsed stays; a lapsed one gives way. */
export const askFlash = (id: string, until: number) => { if (!((flashRequests.get(id) ?? 0) > Date.now())) flashRequests.set(id, until); };

// ---------- One switch per item ----------

/**
 * One click on an item list: the changes it makes, the item names it concerns, and what the result says it did. A click is one
 * kind's: `kind` is the engine its changes are sent to, and each of `rows` is of it, both made from the same row(s) where it
 * names any (Turn these off makes one click per kind: matrix.ts turnTheseOff); `items` names its `rows`, in their order.
 */
export interface Click {
  kind: PageKind;
  changes: Change[];
  items: string[];
  /**
   * What was done, as the result's sentence ("notes is on in all 3 tools"); as a function, given the tools where the click's
   * write failed or was held, so it never claims those, the tools it wrote, and the History events the click recorded.
   */
  said: string | ((notIn: HarnessId[], wrote: HarnessId[], recorded?: HistoryEvent[]) => string);
  /** Said as its reasons, a problem line each: what the click left as it is in each tool, and why ("Still on in Codex: its settings file can’t be read."). */
  also?: string[];
  /**
   * The rows it is about, by kind and key, which flash once it or its Undo is done: its row (a plugin's row by its own key,
   * `plugin@marketplace/name`), every row Turn these off takes; none for Resume.
   */
  rows: RowKey[];
  /** An Undo: its result is said for a few seconds, with no Undo of its own. */
  undoing?: boolean;
  /** Its row's own control as the page draws it now (its switch, or Add while the item is found): the focus goes there once the click, or its Undo, is done. */
  focus?: () => string;
  /** A click on many rows at once (Turn these off): once it, or its Undo, is done, every pinned row is let go, so each takes its own group. */
  regroups?: boolean;
  /**
   * Its part in the tools that have the item through a plugin (pluginswitch.ts turnEvery): run once the copies' part went
   * through, never beside a click refused as a whole; or, with no `changes`, all of it (a plugin's own row, a tool's switch for a
   * plugin's item: carryOut). `said`: what that part brought with it, said when it all worked. `note`: appended from completed
   * steps in switchesOnly even when another tool's step failed (not on Undo). `byTool`: its whole-plugin turns go by each tool's own
   * setting (runSwitches), never the plugins record's turn: a tool's tab's Turn the plugin off / on (matrix.ts switchPluginItem).
   */
  plugins?: { ops: PluginOp[]; turns?: TurnUndo[]; said?: string; note?: (done: PluginDone[]) => string; byTool?: true };
  /** A click of its `plugins` part alone, with no change of the person's own (a plugin's own row, a tool's switch for a plugin's
   * item): carryOut runs only those switches (switchesOnly); `undone` is what its Undo says once done ("Undone: triage is back on in Codex."). */
  pluginsOnly?: boolean;
  undone?: string;
  /** On Undo of this single-tool click, say History's own sentence rather than "Undone: X is as before." (matrix.ts flipInHarness, for a plugin page's Use the plugin's). */
  undoSentence?: boolean;
  /** Single-item Off click: carryOut decides once whether its shortfall is already named on line 1 (`namesShortfall`). */
  offClick?: boolean;
  /**
   * What it did beside its own row's state, worked out from the home as it left it (what the tools reading the copy a tool's switch
   * changed have now: matrix.ts tabSwitch): said after its sentence, and after its row's name in a run's one result.
   */
  beside?: () => string;
}

/** Each kind's own: how its changes are sent, and where its last result is kept. Its items are itemrow.ts kindSource's. */
const kindPages: Record<PageKind, { send: (changes: Change[], resume: boolean, home: string) => Promise<PassResult>; keep: (results: DestinationResult[], notices?: SyncNotice[]) => void }> = {
  skills: { send: (...args) => api().applySkills(...args), keep: (results, notices) => { state.skillsResult = { results, writes: 0, reloads: [], notices }; } },
  mcp: { send: (...args) => api().applyServers(...args), keep: (results, notices) => { state.mcpResult = { results, writes: 0, reloads: [], notices }; } },
  agents: { send: (...args) => api().applyAgents(...args), keep: (results, notices) => { state.agentsResult = { results, writes: 0, reloads: [], notices }; } },
};
/** Each kind's last click's result, as kindPages keeps it: what its problem lines and notices read (matrix.ts listResult, toldNotices). */
export const lastResult = (kind: PageKind): PassResult | undefined => ({ skills: state.skillsResult, mcp: state.mcpResult, agents: state.agentsResult })[kind];
/**
 * What a new result (a click's, a run's, an Undo's, a Library action's, Sync once's) keeps for the kinds' problem lines: `own`, its own
 * results by kind, and nothing older of any kind, so the header says this result's alone. A kind keeps its notices (matrix.ts
 * toldNotices) unless `own` brings that kind's anew.
 */
function keepOwn(own: Done['kept'][]) {
  for (const kind of KINDS) {
    const mine = own.filter(each => each?.kind === kind);
    kindPages[kind].keep(mine.flatMap(each => each!.results), mine.length ? mine.at(-1)!.notices : lastResult(kind)?.notices);
  }
}

/**
 * Whether a click in this home is a Resume: the page shows it waiting for one (share.ts libraryGate `resume`). Sent with the
 * clicks that resume such a home, as Resume itself does: an item list's clicks (first setup's walkthrough's too), a tool's
 * Manage switch, Take over and Clear the switch. History's actions, a profile switch and Synchronize
 * everything's switch send nothing, and are refused there until Resume.
 */
export const clickResumes = (home: HomeView) => home.sync.gate.state === 'needs-resume';
/** Re-reads Plugins when it is on screen; `clearNews` drops stale click-list lines after a library click on Plugins. */
async function refreshPlugins(clearNews = false): Promise<void> {
  if (state.page !== 'plugins') return;
  if (clearNews) endListNews();
  await loadPlugins(false, state.home?.readId);
}
/** Sends one kind's changes for the open home. */
const send = (kind: PageKind, changes: Change[]) => kindPages[kind].send(changes, clickResumes(state.home!), state.home!.home).then(received);
/** A pass's answer, its notices given their place in the order of arrival as it comes (matrix.ts noticeArrived), before the read after it. */
const received = <Result extends { notices?: SyncNotice[] }>(result: Result) => { for (const notice of result.notices ?? []) noticeArrived(notice.history); return result; };

/**
 * What one click did, once carried out (carryOut): its result as the page it was made on says it (`outcome`), whether it changed
 * anything, its own results for its kind's problem lines (lastResult; none for a click of `plugins` alone), where the focus goes
 * (its control as now drawn), and what a run's one Undo takes back of it (`undo`: none when it has no Undo).
 */
export interface Done {
  outcome: Outcome;
  did: boolean;
  /** Confirmed changes in execution order, so multi-click runs settle final state across clicks (reload.ts settleReloads). */
  reloads: ReloadChange[];
  /** Why it did nothing, where it was refused whole or stopped: its outcome's text then (applyByKind names its kind by it). */
  refused?: string;
  /** The rows it changed (carryOut): all of its rows but those refused whole (clickplan.ts heldWhole) or held because their copies differ (`differs`). */
  changed?: NamedRow[];
  kept?: { kind: PageKind; results: DestinationResult[]; notices?: SyncNotice[] };
  focus?: string;
  undo?: Undoable;
  /** What its plugins' part brought with it (pluginswitch.ts alongWords), said in a run's result too. */
  along?: string;
  /** What it did beside its own row's state (Click beside), said in a run's result too. */
  beside?: string;
}

/**
 * One click carried out, for the page it was made on: an item's switch, or one tool's control in its details, sent to its
 * kind's engine, the home read again, then its part in the tools that have it through a plugin; or a click of that part alone
 * (switchesOnly). Its result says what was done, or why nothing was. Its one Undo reverses exactly what the click did: the
 * History entries the click itself made (never what sync did alongside), each by its own action (historyactions.ts).
 */
async function carryOut(click: Click, page: Page): Promise<Done> {
  if (click.pluginsOnly) return switchesOnly(click, click.plugins?.ops ?? [], page);
  const names = [...click.items, ...click.changes.map(change => change.key)];
  // Any click is a pass, even with no change (Resume).
  const result = await send(click.kind, click.changes);
  setHome(await api().refresh());
  const { ours, did, refusal, failed, differs, notIn } = clickResults(result.results, names);
  // A refusal is the click's result, or else one of its reasons: said once, not again among the failures.
  const kept = { kind: click.kind, results: ours.filter(entry => entry !== refusal), notices: result.notices };
  if (result.stopped) return { kept, did: false, reloads: [], refused: result.stopped, changed: [], outcome: { page, items: click.items, rows: click.rows, warn: true, band: true, text: result.stopped } };
  const made = result.made ?? [];
  // An Add held because its copies differ on disk: nothing was added, so say the question alone and leave its plugins' part unrun.
  if (differs && !did && !made.length) return { kept, did: false, reloads: [], changed: [], focus: click.focus?.(),
    outcome: { page, items: click.items, rows: click.rows, warn: failed, band: true, text: copiesDiffer(click.items) } };
  // The plugins' part, once the copies' part went through (a whole-click refusal leaves it unrun).
  const plugged = click.plugins?.ops.length && (did || made.length || !refusal) ? await runSwitches(click.plugins.ops) : undefined;
  if (plugged) setHome(await api().refresh());
  await refreshPlugins(true);
  const done = did || made.length > 0 || !!plugged?.done.some(entry => succeeded(entry.report));
  // Said from what happened: a tool whose write failed, copy or plugin switch, is not called on (or off).
  const wrote = [...new Set(ours.filter(entry => entry.outcome === 'written' && entry.harness).map(entry => entry.harness!))];
  const notClaimed = [...notIn, ...(plugged?.failedIn ?? [])];
  const held = new Set(ours.filter(entry => heldWhole(entry) || (entry.outcome === 'held' && entry.differs)).map(entry => entry.item.toLowerCase()));
  const changed = click.rows.map((row, at) => ({ ...row, name: click.items[at] ?? row.key })).filter(row => !held.has(row.name.toLowerCase()));
  // What the click also changed in a tool's own settings with its copies (Pi's skills list: librarypass.ts Kind.follow) follows.
  const settings = [...new Set(ours.flatMap(entry => (entry.settingsChanged ? [entry.settingsChanged] : [])))];
  const recorded = made.length && (!click.undoing || typeof click.said === 'function')
    ? (await api().history()).events.filter(event => made.includes(event.id)) : [];
  const namesShortfall = !!click.offClick && !refusal && (notClaimed.length > 0 || !!click.also?.length);
  const said = [typeof click.said === 'string' ? click.said : click.said(notClaimed, wrote, recorded), ...settings].join(' ');
  const choose = differs ? ` ${copiesDiffer(click.items)}` : '';
  const along = plugged && !switchProblems(plugged).length ? click.plugins?.said : undefined, beside = done ? click.beside?.() || undefined : undefined;
  const text = done || !refusal ? [said, beside, along].filter(Boolean).join(' ') + choose : refusal.message;
  const back = plugged?.back ?? [], turns = plugged?.turns ?? [];
  const undo = !click.undoing && done && ((made.length && allUndoable(recorded)) || back.length || turns.length) ? { kind: click.kind, made, back, ...(turns.length ? { turns } : {}) } : undefined;
  const warned = failed || !!plugged?.failed.length || !!plugged?.stopped;
  const own = click.changes.length ? reloadsFor(result.reloads, new Set(click.changes.map(change => change.key))) : result.reloads;
  const reloads = [...own, ...(plugged ? pluginReloads(plugged.done) : [])];
  return { kept, did: done, reloads, refused: done || !refusal ? undefined : refusal.message, changed, undo, along, beside, focus: click.focus?.(),
    outcome: withReloads({ page, items: click.items, rows: click.rows, warn: warned || !!click.also?.length || !!refusal, ...(namesShortfall ? { namesShortfall: true } : {}), band: true,
      text, reasons: [...(done && refusal ? [refusal.message] : []), ...switchReasons(plugged, click.also)], ...(plugged?.stale.length ? { stale: plugged.stale } : {}), plugins: [...new Set([...back.map(pluginTag), ...turns.map(pluginTag)])], act: undo && { label: 'Undo', id: 'outcome-undo', title: 'Put back everything this did', run: () => void undoClick({ rows: changed, focus: click.focus, regroups: click.regroups, sentence: click.undoSentence }, [undo]) } }, reloads) };
}

const pluginTag = (entry: { plugin: string; source?: string; marketName?: string }) => (entry.source || entry.marketName ? pluginTargetKey({ plugin: entry.plugin, source: entry.source ?? '', marketName: entry.marketName ?? '' }) : entry.plugin);

/**
 * A click of `plugins` alone (a plugin's own row, a tool's switch for a plugin's item in an opened row): each tool's own switch,
 * then the home read again. It did something only where a step went through; its Undo runs what it changed, reversed, and says
 * `undone`.
 */
async function switchesOnly(click: Click, ops: PluginOp[], page: Page): Promise<Done> {
  const ran = await runSwitches(ops, click.undoing, click.plugins?.turns, click.plugins?.byTool);
  setHome(await api().refresh());
  const worked = !ran.failed.length && !ran.stopped, said = typeof click.said === 'string' ? click.said : click.said([], []);
  const base = worked && said ? [said, click.plugins?.said].filter(Boolean).join(' ') : resultSentence(ran.lines, !!click.undoing);
  const text = [base, !click.undoing && base ? click.plugins?.note?.(ran.done) : ''].filter(Boolean).join(' ') || `${click.items.length ? `${fewNames(click.items)}: n` : 'N'}othing changed.`;
  const undo = ran.back.length || ran.turns.length ? { kind: click.kind, made: [], back: ran.back, ...(ran.turns.length ? { turns: ran.turns } : {}) } : undefined;
  const back = { kind: click.kind, items: click.items, rows: click.rows, changes: [], said: click.undone ?? '', undoing: true, pluginsOnly: true, plugins: { ops: ran.back, ...(ran.turns.length ? { turns: ran.turns } : {}) } };
  const reloads = pluginReloads(ran.done);
  return { did: ran.done.some(entry => succeeded(entry.report)), reloads, along: worked ? click.plugins?.said : undefined, undo,
    outcome: withReloads({ page, items: click.items, rows: click.rows, text, reasons: switchReasons(ran, click.also), ...(ran.stale.length ? { stale: ran.stale } : {}), warn: !worked || !!click.also?.length, band: true,
      plugins: [...new Set([...ran.back.map(pluginTag), ...ran.turns.map(pluginTag)])], act: undo && { label: 'Undo', id: 'outcome-undo-plugin', title: 'Turn them back as they were', run: () => void applyClick(back) } }, reloads) };
}

/** A click applied at once, under busy: one tool's control in an opened row, Delete, Make current, Resume, a copy chosen (Turn these off: applyByKind). */
export const applyClick = (click: Click | (() => Promise<Click | Outcome>)) => busy(typeof click === 'function' || !click.undoing ? 'Applying…' : 'Undoing…', async page => {
  const resolved = typeof click === 'function' ? await click() : click;
  if ('changes' in resolved) {
    const done = await carryOut(resolved, page);
    // Turning an item on/off from the Sources page updates its In Central Knot, Off/On lines.
    if (state.page === 'sources') await loadSources();
    sayDone(done, resolved);
  } else tell({ ...resolved, page });
});
/** What a click applied at once did, said in the header (renderer.ts resultHere) or its band, its rows flashed, the focus on its control. */
function sayDone(done: Done, click: Click) {
  keepOwn([done.kept]);
  tell(click.undoing ? done.outcome : notDoneFirst(done.outcome), '', { checkProfile: done.did });
  focusAfterBusy = done.focus;
  for (const row of click.rows) flashRow(row);
}

/**
 * Tools still reading `rows` left Off in the view via an outside copy (libraryrow.ts stillReadWords), kind by kind, named among
 * `among`. Callers: applyByKind passes `through` (only rows that went through), runOutcome every row left Off (partial Offs too).
 */
const stillRead = (rows: NamedRow[], among: NamedRow[]) => [...groupBy(rows, row => row.kind)].flatMap(([kind, list]) => {
  const { library, tools } = kindSource(state.home!, kind);
  return stillReadWords(list.flatMap(each => {
    const row = rowByKey(kind, each.key);
    return row && placeOf(library[each.key]) === 'off' ? [{ name: rowNames([each], among)[0]!, row }] : [];
  }), tools);
});

/**
 * One click over rows of several kinds (Turn these off: matrix.ts turnTheseOff): `clicks`, one per kind, carried out kind by
 * kind in turn under one busy, each through its kind's engine (carryOut). A kind's click refused whole (its own record stops its
 * writes, say) is skipped, and said as a problem line (words.ts saidByKind); the others go on. Its result belongs to the page it was clicked
 * on (busy). `said`: what was done, given the rows that went through in every tool (a row whose own change was refused, a stale
 * one, is no row changed: Done changed) and what tools still read another way of them (stillRead). Its result names the rows
 * that changed, and only they flash; one Undo, only when every click that changed something has one, puts them back (undoClick).
 * `now`: what the rows changed are, where the result counts them instead of naming them ("All 10 are off"); `withoutUndo`: what
 * it adds where it offers no Undo, given how many changed; `reasons`:
 * extra problem lines after any failures (rows a bulk Turn skipped, with why); `tail`: counts appended on every path (rows already
 * in the asked state or skipped); `failedRow`: per-row reason line for each row kept back in one or more tools (when given, failed
 * rows are named there instead of counted as `now`).
 */
type ByKindBatch = { clicks: Click[]; reasons?: string[]; tail?: string };
export const applyByKind = (clicks: Click[] | (() => Promise<ByKindBatch | Outcome>), said: (changed: NamedRow[], stayed: string[]) => string,
  { now = 'off', withoutUndo, reasons: extra = [], tail, failedRow, exactUndo, unusedLeft }: {
    now?: 'on' | 'off' | 'deleted'; withoutUndo?: (count: number) => string; reasons?: string[];
    tail?: string; failedRow?: (name: string, failedTools: HarnessId[]) => string; exactUndo?: boolean; unusedLeft?: RowKey[];
  } = {}) => busy('Applying…', async page => {
  const batch = typeof clicks === 'function' ? await clicks() : { clicks, reasons: extra, tail };
  if (!('clicks' in batch)) { tell({ ...batch, page }); return; }
  const { clicks: list, reasons: extraReasons = extra, tail: endTail = tail } = batch;
  const several = new Set(list.map(click => click.kind)).size > 1, parts: { click: Click; done: Done }[] = [];
  for (const click of list) parts.push({ click, done: await carryOut(click, page) });
  // Turning several items on from the Sources page updates their In Central Knot, Off/On lines.
  if (state.page === 'sources') await loadSources();
  const went = parts.filter(part => !part.done.refused), did = parts.filter(part => part.done.did), changed = parts.flatMap(part => part.done.changed ?? []);
  const stops = saidByKind(parts.flatMap(part => (part.done.refused ? [[part.click.kind, part.done.refused] as [PageKind, string]] : [])), several);
  const undos = did.flatMap(part => (part.done.undo ? [part.done.undo] : [])).reverse(), regroups = list.some(click => click.regroups);
  const undo = did.length && undos.length === did.length ? () => void undoClick({ rows: changed, regroups, exact: exactUndo }, undos) : undefined;
  keepOwn(parts.map(({ done }) => done.kept));
  // Each row that didn't go through in every tool (its kind refused, its own change held, or a tool kept it back) is said first
  // (words.ts notAllThrough), by its kind where another row asked has its name; `said` then names the rows that went through, or
  // `failedRow` names each row's failed tools in `reasons` (else the lead's count covers them), or nothing changed; `tail` follows on every path.
  const asked = parts.flatMap(({ click, done }) => click.rows.map((row, at) => ({ row: { ...row, name: click.items[at] ?? row.key }, done })));
  const isRow = (entry: DestinationResult, row: NamedRow) => entry.item.toLowerCase() === row.name.toLowerCase();
  const differed = asked.filter(({ row, done }) => done.kept?.results.some(entry => entry.outcome === 'held' && entry.differs && isRow(entry, row))).map(({ row }) => row);
  const left = asked.filter(({ row, done }) => done.refused || !done.changed?.some(each => sameRow(each, row))
    || done.kept?.results.some(entry => keptBack(entry) && isRow(entry, row))).map(({ row }) => row);
  const through = changed.filter(row => !left.some(each => sameRow(each, row))), all = asked.map(({ row }) => row);
  const failedReasons = failedRow ? asked.flatMap(({ row, done }) => {
    const failedTools = [...new Set((done.kept?.results ?? []).filter(entry => keptBack(entry) && entry.harness && isRow(entry, row)).map(entry => entry.harness!))];
    return failedTools.length ? [failedRow(rowNames([row], all)[0]!, failedTools)] : [];
  }) : [];
  const lead = left.length ? notAllThrough(rowNames(left, all), asked.length) : '';
  const after = !changed.length ? 'Nothing changed.' : through.length ? said(through, stillRead(through, all)) : failedRow ? '' : `${countedAs(changed.length, asked.length, now)}.`;
  const back = changed.length && !undo ? withoutUndo?.(changed.length) : undefined;
  const diffReasons = differed.map(row => `${rowNames([row], all)[0]}: ${DIFFERS_REASON}`);
  tellWritten({ page, items: rowNames(changed), rows: changed, kinds: [...new Set(list.map(click => click.kind))], band: true, warn: parts.some(part => part.done.outcome.warn) || differed.length > 0,
    ...(unusedLeft?.length && through.length > 0 ? { unusedLeft } : {}),
    text: [lead, after, endTail, back].filter(Boolean).join(' '), reasons: [...stops, ...went.flatMap(part => part.done.outcome.reasons ?? []), ...failedReasons, ...diffReasons, ...extraReasons],
    act: undo && { label: 'Undo', id: 'outcome-undo', title: 'Put back everything this did', run: undo } }, parts.flatMap(part => part.done.reloads), did.length > 0);
  for (const row of changed) flashRow(row);
  if (regroups) unpin();
});

/**
 * An item list's click in the page's list (clicklist.ts): its row's name, the page it was made on (its run's place says which
 * table there: placeNow), whether its row is On now (`isOn`, read from the view), and once carried out, what it did.
 */
interface ItemTurn extends Turn { row: NonNullable<Turn['row']>; name: string; page: Page; isOn: () => boolean | undefined; done?: Done }
const isItemTurn = (turn: Turn): turn is ItemTurn => 'isOn' in turn;
/**
 * Where the page is now, as a run names its place: the page, and on Harnesses the tool whose page is open and the kind its tab
 * shows (each tab has a header of its own). The Library is one place for every kind, whatever its kind switch shows: clicks on a
 * skill, a server and an agent there are one run with one result and one Undo, and the segment changed mid-run changes nothing. A row's click is made on the table on screen, so its place is this when it is made.
 */
export const placeNow = () => (state.page === 'harnesses' ? `harnesses ${state.harness ?? ''} ${harnessKindShown() ?? ''}` : state.page);
const itemTurns = (run: Run) => clickList.turns.filter((turn): turn is ItemTurn => isItemTurn(turn) && turn.run === run);
/**
 * The ended clicks of a run that still say each row: its last click that went through, and any after it refused whole, which
 * changed nothing, so what the click before left undone still stands.
 */
const stillSaid = (turns: ItemTurn[]) => turns.filter((turn, at) => turn.done && !turns.slice(at + 1).some(later => later.done && !later.done.refused && sameRow(later.row, turn.row)));
/** One click of each row, so a row two of its clicks still say is counted and named once. */
const once = (turns: ItemTurn[]) => turns.filter((turn, at) => turns.findIndex(other => sameRow(other.row, turn.row)) === at);

/**
 * A row's switch or Add on an item list (matrix.ts flip, tabSwitch, pluginRowSwitch): its click joins the page's list and is carried
 * out in its turn, worked out then from the view as it is (`make`; none when nothing is left to change, or why it is refused, its
 * row no longer as it was drawn), so the page stays live meanwhile. Its row is drawn in the state it asks for at once (clicklist.ts
 * wantedOn). It joins the run on its table's place, or starts one (clicklist.ts runAt); the run's clicks are said as one result (sayRun).
 */
export function queueClick(row: ItemTurn['row'], name: string, make: () => Click | string | undefined, isOn: ItemTurn['isOn']): void {
  const turn: ItemTurn = { state: 'waiting', row, name, page: state.page, isOn, run: runAt(placeNow()), work: async () => {
    const before = profilesBefore();
    turn.run.before ??= before;
    const click = make();
    // Refused in its turn: said as a problem. Nothing left to change (the click before it took its whole plugin with it, say): as asked already.
    if (typeof click === 'string') turn.done = { did: false, reloads: [], refused: click, outcome: { page: turn.page, items: [name], rows: [row], warn: true, band: true, text: click } };
    else if (!click) turn.done = { did: false, reloads: [], outcome: { page: turn.page, items: [name], rows: [row], text: `${name}: nothing left to change.` } };
    else turn.done = await carryOut(click, turn.page).catch((): Done => ({ did: false, reloads: [], refused: `${name}: ${couldNotFinish()}`, outcome: { page: turn.page, items: [name], rows: [row], warn: true, band: true, text: `${name}: ${couldNotFinish()}` } }));
    // If × ended the run while this click was running, the new run it moved to still compares with before this click ran.
    turn.run.before ??= before;
    sayRun(turn);
  } };
  join(turn);
  rerender();
}

/**
 * After each click of a run, the run said as one result where it was made (one click alone: its own result), its row flashed,
 * and its control as now drawn (Add gives way to the switch) given back the focus a redraw lost; while another place is open,
 * only the status bar says it.
 */
function sayRun(turn: ItemTurn) {
  const done = turn.done!, turns = itemTurns(turn.run);
  const check = { checkProfile: turns.some(each => each.done?.did), before: turn.run.before };
  const outcome = turns.length === 1 ? notDoneFirst(done.outcome) : runOutcome(turns);
  if (placeNow() !== turn.run.place) { announce(spoken(withProfileUse(outcome, check))); return; }
  // Its problem lines are its own: the last click of each of the run's rows.
  keepOwn(stillSaid(turns).map(each => each.done!.kept));
  tell(outcome, '', check);
  flashRow(turn.row);
  if (done.focus && document.activeElement === document.body) document.getElementById(done.focus)?.focus({ preventScroll: true });
}

/**
 * A run's clicks, said once: its rows by how they are now ("3 skills are off: a, b and c"; of several kinds, "3 items are off:
 * review (skill), review (agent) and github", words.ts rowNouns and rowNames; on a tool's tab, its switches' rows by how they are in
 * that tool, "2 skills are off in Claude Code: a and b"; a row clicked twice once, by its kind and key, and
 * one with nothing left to change counted as asked), how many clicks are still to go, and what came with each; what each could
 * not do as problem lines (one refused or failed whole: its own sentence and reasons); one Undo for the clicks that did
 * something, when each has one (undoClick: every History entry and plugin switch they made, newest first).
 */
function runOutcome(turns: ItemTurn[]): Outcome {
  const ended = turns.filter(turn => turn.done), did = ended.filter(turn => turn.done!.did), toGo = turns.length - ended.length;
  const asked = ended.filter(turn => turn.done!.did || !turn.done!.outcome.warn), nouns = rowNouns(turns.map(turn => turn.row.kind));
  // Each row as its clicks left it (stillSaid): a row they left something undone in is said first (words.ts notAllThrough); the
  // rows that went through are named after it, or, where none did, the lead's rows are counted (words.ts countedAs). A found row
  // that waits for a choice of copy, as the view after it has it, is neither On nor Off: it is said after them.
  const each = stillSaid(turns), left = each.filter(turn => turn.done!.outcome.warn), answered = once(each.filter(turn => asked.includes(turn)));
  const waits = (turn: ItemTurn) => { const now = rowByKey(turn.row.kind, turn.row.key); return !!now && asksWhichCopy(now) && !left.some(other => sameRow(other.row, turn.row)); };
  const rows = answered.filter(turn => !waits(turn)), waiting = answered.filter(waits);
  // A kind is named where a row of another kind in the run has the same name.
  const named = (turn: ItemTurn): NamedRow => ({ kind: turn.row.kind, key: turn.row.key, name: turn.name }), among = turns.map(named);
  const through = rows.filter(turn => !left.some(other => sameRow(other.row, turn.row)));
  // The rows Off, then On, as each now is: a tool's switch's in that tool (`where`), apart from the others.
  const byState = (list: ItemTurn[]) => [false, true].flatMap(on => [...groupBy(list.filter(turn => (turn.isOn() ?? turn.row.on) === on), turn => turn.row.tool ?? '')]
    .map(([tool, group]) => ({ on, group, where: tool ? ` in ${toolName(tool)}` : '' })));
  // What stayed of every row the run left Off (gone through or not; a row waiting for a choice is neither), as the view after it
  // has it: the tools still reading them another way.
  const stayed = stillRead(byState(once(each).filter(turn => !waits(turn))).filter(({ on }) => !on).flatMap(({ group }) => group).map(named), among);
  const namedAs = (group: ItemTurn[], on: boolean, where: string) => `${plural(group.length, nouns.one, nouns.many)} ${group.length === 1 ? 'is' : 'are'} ${on ? 'on' : 'off'}${where}: ${fewNames(rowNames(group.map(named), among))}`;
  const said = byState(through.length ? through : rows).map(({ on, group, where }) => (through.length ? namedAs(group, on, where) : `${countedAs(group.length, once(each).length, on ? 'on' : 'off')}${where}`)).join('; ');
  const along = did.flatMap(turn => (turn.done!.along ? [`${rowNames([named(turn)], among)[0]}: ${turn.done!.along.replace(/^./, first => first.toLowerCase())}`] : []));
  // Each row's latest note beside its state: an earlier click's, turned back by a later one, is no longer so (the run walked from its end).
  const beside = once([...did].reverse()).reverse().flatMap(turn => (turn.done!.beside ? [`${rowNames([named(turn)], among)[0]}: ${turn.done!.beside}`] : []));
  const undos = did.flatMap(turn => (turn.done!.undo ? [turn.done!.undo] : [])).reverse();
  const undo = did.length && undos.length === did.length ? () => void undoClick({ rows: did.map(named) }, undos) : undefined;
  const lead = left.length ? notAllThrough(rowNames(once(left).map(named), among), once(each).length) : '';
  // A click refused whole gives its refusal as a reason; a click that failed is said by its problem lines, never "Nothing changed".
  return withReloads({ page: turns[0]!.page, items: rowNames(among), rows: turns.map(turn => turn.row), band: true, warn: left.length > 0,
    reasons: each.flatMap((turn): Reason[] => [...(turn.done!.refused ? [turn.done!.refused] : []), ...turn.done!.outcome.reasons ?? []]), stale: each.flatMap(turn => turn.done!.outcome.stale ?? []),
    text: [lead, `${said || 'Nothing changed'}${toGo ? `; ${toGo} to go` : ''}.`, ...beside, ...along, ...stayed, waiting.length ? copiesDiffer(rowNames(waiting.map(named), among)) : ''].filter(Boolean).join(' '),
    act: undo && { label: 'Undo', id: 'outcome-undo', title: 'Put back everything these clicks did', run: undo } }, ended.flatMap(turn => turn.done!.reloads));
}

/** Whether each History entry a click made still offers its own action, so the click's Undo can run them all. */
function allUndoable(events: HistoryEvent[]) {
  const about = entriesNow(state.home!);
  return events.every(event => !libraryEntry(event) || !!libraryAction(event, about(event).item, about(event).now));
}

/** What an Undo puts back: the rows its clicks changed (named in its result and flashed once it is done), where the focus goes, whether every pinned row is let go, and whether a single-tool Undo says History's own sentence. */
interface UndoOf { rows: NamedRow[]; focus?: () => string; regroups?: boolean; sentence?: boolean; exact?: boolean }
/** What a whole-plugin turn inside runSwitches needs for Undo (marketplaces.ts undoTurn). */
interface TurnUndo { source: string; plugin: string; before: PluginEntry | null; back: PluginOp[] }
/** What one click can take back (Done undo): its kind, the History entries it made, and the plugin switches and whole-plugin turns that turn its plugins' part back. */
interface Undoable { kind: PageKind; made: string[]; back: PluginOp[]; turns?: TurnUndo[] }

/**
 * Undo of one click, or of several as one (a run, Turn these off): their plugin items' switches first, then every History entry
 * they made, newest first, each by its own action (historyactions.ts). An entry History no longer holds, or one whose Undo is
 * stopped (its kind's record, say), is said once as a problem line (words.ts saidByKind: led by its kind where the Undo spans several), and
 * the later entries of a stopped kind are left; the other kinds' still go back, and the result names them. A tool problem from an
 * earlier restore that a later restore of the same item put right, confirmed against the refreshed view, is dropped. Each kind's
 * last result becomes what its own entries' Undo did.
 */
const undoClick = (about: UndoOf, parts: Undoable[]) => busy('Undoing…', async page => {
  const home = state.home!, several = new Set(parts.map(part => part.kind)).size > 1;
  const kindOfEntry = new Map(parts.flatMap(part => part.made.map(id => [id, part.kind] as const)));
  // History is stored newest-last (history.ts); reversing first keeps entries written in the same millisecond newest-first.
  const allEvents = (await api().history()).events;
  const events = allEvents.filter(event => kindOfEntry.has(event.id)).reverse()
    .sort((first, second) => Date.parse(second.at) - Date.parse(first.at));
  const gone = [...kindOfEntry].filter(([id]) => !events.some(event => event.id === id));
  const exact = !!about.exact;
  const changedSince = (event: HistoryEvent, entry: NonNullable<ReturnType<typeof libraryEntry>>) =>
    !!event.undoneBy || allEvents.slice(allEvents.indexOf(event) + 1).some(later => !kindOfEntry.has(later.id)
      && later.cause !== 'in-line' && libraryEntry(later)?.kind === entry.kind && libraryEntry(later)?.key === entry.key);
  const left: NamedRow[] = [], leftReasons: string[] = [], leftKeys = new Set<string>(), toRestore: HistoryEvent[] = [];
  const leave = (row: NamedRow, why: string) => {
    left.push(row);
    leftKeys.add(`${row.kind}:${row.key}`);
    leftReasons.push(`${rowNames([row], about.rows)[0]}: ${why}`);
  };
  for (const event of events) {
    const entry = exact ? libraryEntry(event) : undefined;
    if (entry && changedSince(event, entry)) leave({ ...entry, name: event.item }, 'changed since, so it was left as it is.');
    else if (entry && event.kind === 'on' && !event.only && home[entry.kind].library[entry.key]?.on === false) leave({ ...entry, name: event.item }, 'already as before.');
    else toRestore.push(event);
  }
  // The plugin items' switches go back first: other tools than the copies', so the rest is undone whatever they do (`parts` arrives newest first);
  // in exact batch Undo, items decided as left above are skipped here too so they are left whole.
  const opKey = (op: PluginOp) => (op.skill ? `skills:${itemKey(op.skill)}` : op.part ? `${pageOfPart[op.part.kind]}:${itemKey(op.part.name)}` : undefined);
  const pluginLeft = (part: Undoable, plugin: string) =>
    left.some(row => row.kind === part.kind && Object.values(home[part.kind].items.find(fact => fact.key === row.key)?.plugin ?? {}).some(each => each?.plugin === plugin));
  const switchedBack = parts.flatMap(part => part.back.filter(op => { const key = opKey(op); return key ? !leftKeys.has(key) : !pluginLeft(part, op.plugin); }));
  const turnsBack = parts.flatMap(part => (part.turns ?? []).filter(turn => !pluginLeft(part, turn.plugin)));
  const unswitched = switchedBack.length || turnsBack.length ? await runSwitches(switchedBack, true, turnsBack) : undefined;
  type UndoEntry = { key?: string; entry: DestinationResult; answeredLater?: boolean };
  const raw = new Map(parts.map(part => [part.kind, [] as UndoEntry[]])), restored = new Map(parts.map(part => [part.kind, new Map<string, Set<HarnessId> | null>()])), stops = new Map<PageKind, string>();
  // Items whose every entry here is a tool's line's (writeIn): written in that tool alone, its copy given back as it was there, so a
  // write or removal the library still owes (Automatic sync off) is the next pass's, not a part this Undo couldn't put back.
  const lineOnly = new Map(parts.map(part => [part.kind, new Map<string, boolean>()]));
  const reloads: ReloadChange[] = unswitched ? pluginReloads(unswitched.done) : [];
  let anyDid = !!unswitched?.done.some(entry => succeeded(entry.report));
  for (const event of toRestore) {
    const kind = kindOfEntry.get(event.id)!;
    if (stops.has(kind)) continue;
    const entry = libraryEntry(event);
    const result = await api().restore(event.id, home.home);
    if (result.stopped) {
      if (exact && entry && result.stopped.startsWith('That change has nothing left to undo')) leave({ ...entry, name: event.item }, 'already as before.');
      else stops.set(kind, result.stopped);
      continue;
    }
    const held = result.results.some(entry => heldWhole(entry) || keptBack(entry));
    if (result.made?.length || result.harnessWrites > 0 || !held) anyDid = true;
    reloads.push(...result.reloads);
    const key = entry?.key, list = raw.get(kind)!;
    // A later restore of the same item in this Undo answers an earlier tool problem: replaced if that tool failed again,
    // or dropped below once settled. restore runs with `only`, so every result in result.results belongs to this item.
    if (key) {
      const scope = restored.get(kind)!, prev = scope.get(key), tool = event.writeIn ?? event.only, lines = lineOnly.get(kind)!;
      scope.set(key, !tool || prev === null ? null : new Set([...(prev ?? []), tool]));
      lines.set(key, !!event.writeIn && lines.get(key) !== false);
      const failedNow = new Set(result.results.filter(entry => entry.harness && keptBack(entry)).map(entry => entry.harness!));
      for (let at = list.length - 1; at >= 0; at--) {
        const earlier = list[at]!;
        if (earlier.key !== key || !earlier.entry.harness || !keptBack(earlier.entry)) continue;
        if (failedNow.has(earlier.entry.harness)) list.splice(at, 1); else earlier.answeredLater = true;
      }
    }
    list.push(...result.results.map(entry => ({ key, entry })));
  }
  setHome(await api().refresh());
  await refreshPlugins(true);
  // Undoing a Turn on from the Sources page restores its In Central Knot, Off lines.
  if (state.page === 'sources') await loadSources();
  // Settled: managed, readable, and matching what the library now wants (not held, or owed a write/removal unless `owedToo` is false;
  // nothing applied if deleted).
  const settledIn = (kind: PageKind, key: string, tool: HarnessId, owedToo = true) => {
    const view = state.home?.[kind], row = view?.items.find(fact => fact.key === key), item = view?.library[key];
    const live = item && !item.deleted;
    const heldByPlugin = !!row?.fromSource && !!pluginOf(row.fromSource.link) && takesPlugins(tool);
    const owed = owedToo && (!!row?.plan?.write.includes(tool) || !!row?.plan?.remove.includes(tool));
    return !!view?.tools.includes(tool) && !row?.unseen?.[tool]
      && (live ? !(row?.cannot?.[tool] && !row?.plugin?.[tool] && !heldByPlugin) && !owed : item?.applied[tool] === undefined);
  };
  // One look at the refreshed view, both ways: drop answered problems now settled, and add any wanted or owed tool still unsettled.
  const kept = new Map([...raw].map(([kind, list]) => {
    const entries = list.filter(each => !(each.answeredLater && each.key && each.entry.harness && settledIn(kind, each.key, each.entry.harness)));
    if (!stops.has(kind)) for (const [key, onlyTools] of restored.get(kind)!) {
      const view = state.home?.[kind], row = view?.items.find(fact => fact.key === key), item = view?.library[key];
      const checkTools = view && (onlyTools ? view.tools.filter(each => onlyTools.has(each)) : view.tools);
      if (checkTools && item) for (const tool of checkTools) {
        if (!((!item.deleted && wantedIn(item, tool)) || item.applied[tool] !== undefined) || settledIn(kind, key, tool, !lineOnly.get(kind)!.get(key))) continue;
        if (entries.some(each => each.key === key && each.entry.harness === tool && keptBack(each.entry))) continue;
        entries.push({ key, entry: { item: item.name, harness: tool, outcome: 'held', message: row?.cannot?.[tool] ?? row?.unseen?.[tool] ?? `Could not put ${toolName(tool)}’s copy back yet.` } });
      }
    }
    return [kind, entries] as const;
  }));
  const results = new Map([...kept].map(([kind, list]) => [kind, list.map(each => each.entry)]));
  focusAfterBusy = about.focus?.();
  await putHistory();
  keepOwn([...results].map(([kind, list]) => ({ kind, results: list, notices: [] })));
  const missing = [...groupBy(gone, ([, kind]) => kind)].map(([kind, of]): [PageKind, string] =>
    [kind, `${plural(of.length, 'History entry', 'History entries')} it was to put back ${of.length === 1 ? 'is' : 'are'} no longer in History.`]);
  const reasons = [...saidByKind([...stops, ...missing], several), ...leftReasons, ...switchReasons(unswitched)], undone = !reasons.length && ![...results.values()].flat().some(keptBack);
  // What did go back, where some of it didn't: the rows of the kinds whose entries all went back as they were, and whose plugin
  // switches, if they had any to turn back, all went back too.
  const short = new Set([...stops.keys(), ...gone.map(([, kind]) => kind)]), names = (rows: NamedRow[]) => [...new Set(rowNames(rows, about.rows))];
  const switchesShort = new Set(unswitched && switchProblems(unswitched).length ? parts.filter(part => part.back.length || part.turns?.length).map(part => part.kind) : []);
  const all = names(about.rows), asBefore = names(about.rows.filter(row => !short.has(row.kind) && !switchesShort.has(row.kind) && !left.some(each => sameRow(each, row)) && !results.get(row.kind)?.some(keptBack)));
  const failed = names(about.rows.filter(row => switchesShort.has(row.kind) || kept.get(row.kind)?.some(each => keptBack(each.entry) && (each.key ? each.key === row.key : each.entry.item.toLowerCase() === row.name.toLowerCase()))));
  const are = (list: string[]) => `${fewNames(list)} ${list.length === 1 ? 'is' : 'are'} as before`;
  const leftText = left.length ? `${asBefore.length ? `Undone: ${are(asBefore)}. Left as ${left.length === 1 ? 'it is' : 'they are'}: ${fewNames(names(left))}.` : `Nothing was undone: ${fewNames(names(left))} ${left.length === 1 ? 'was' : 'were'} left as ${left.length === 1 ? 'it is' : 'they are'}.`}` : '';
  const single = about.sentence && undone && !unswitched && events.length === 1 && events[0]!.only ? events[0]! : undefined;
  const singleKind = single && kindOfEntry.get(single.id);
  const singleMade = single && state.history.data?.find(each => each.id === state.history.data?.find(past => past.id === single.id)?.undoneBy);
  const singleView = singleKind ? state.home?.[singleKind] : undefined;
  const singleSaid = singleMade && singleKind && librarySentence(singleMade, libraryWords[singleKind], singleView?.tools ?? [], singleView?.library[libraryEntry(single!)!.key], true)?.text;
  tellWritten({ page, items: all, rows: about.rows, warn: !undone, band: true, reasons, ...(unswitched?.stale.length ? { stale: unswitched.stale } : {}),
    text: singleSaid ? `${single!.item}: ${singleSaid.replace(/^./, first => first.toLowerCase())}` : undone ? `Undone: ${are(all)}.` : left.length && !short.size ? leftText : short.size ? `Not all of it could be undone${several && asBefore.length ? `; ${are(asBefore)}` : ''}.` : `Not all of ${fewNames(failed.length ? failed : all)} could be put back.` }, reloads, anyDid);
  for (const row of about.rows) flashRow(row);
  if (about.regroups) unpin();
});

/** What a run of plugin switches couldn't do, each in its own words ("issue-tracker: couldn’t turn it on in Codex."). */
const switchProblems = (ran: Awaited<ReturnType<typeof runSwitches>>) => [...(ran.stopped ? [ran.stopped] : []), ...ran.failed.map(line => `${line.plugin}: ${line.text.replace(/\.$/, '')}.`)];
/** A click's reasons (Outcome) from its plugin switches' run, one for each failure: what it couldn't do, then `also`, what the click left as it is. */
export const switchReasons = (ran: Awaited<ReturnType<typeof runSwitches>> | undefined, also: string[] = []) => [...(ran ? switchProblems(ran) : []), ...also];
/** The key under which a background pass's problem the person closed is remembered (state.dismissed). */
export const problemKey = (entry: DestinationResult) => `problem:${entry.of ?? ''}:${entry.item}:${entry.harness ?? ''}:${entry.message}`;

/**
 * Runs plugin switch choices (pluginswitch.ts): whole-plugin turns for listed plugins go through `turn` (`plugins:turn`, writing
 * the plugins record and undoing through `undoTurn`), while per-item switches, unlisted plugins, every Undo and a click `byTool`
 * (a tool's tab's turn: that tool's setting alone, by the copy's source and installed id) use each tool's own switch. A
 * plugin that failed to come on leaves no item switched off for it: those written before it are put back. Returns what ran, in
 * lines, the tools where something didn't, and the choices and turns that turn it all back.
 */
export async function runSwitches(ops: PluginOp[], undo = false, turnsIn: TurnUndo[] = [], byTool = false) {
  // A plugin changes here as it does on its own page: the Plugins list's rows from before are no longer true (pluginstate.ts), and
  // each plugin's earlier results and their Undo go (pluginstate.ts retire).
  endListNews();
  for (const op of ops) retire(op.plugin, { source: op.source, marketName: op.marketName });
  for (const turn of turnsIn) retire(turn.plugin, { source: turn.source });
  const home = state.home!.home;
  const turns: TurnUndo[] = [], turned = new Set<string>();
  const setWhole = async (source: string, marketName: string, plugin: string, tool: HarnessId, on: boolean, at: string) => {
    if (undo || !source || byTool) return api().setPluginOn(source, marketName, plugin, tool, on, at);
    const res = await api().turnPlugin(source, plugin, on ? 'let-in' : 'keep-out', tool, at);
    if (res.stopped) return { reports: [], stopped: res.stopped };
    const mine = res.done.filter(step => step.tool === tool), back = res.back ?? [];
    if (back.length) {
      turns.push({ source: back[0]!.source || mine[0]?.source || source, plugin, before: res.before ?? null, back });
      turned.add(`${source}\0${plugin}\0${tool}\0${on ? 'plugin-on' : 'plugin-off'}`);
    }
    const reports = mine.length ? mine.map(step => step.report) : [{ tool, outcome: on ? 'plugin-on' as const : 'plugin-off' as const, message: `Already ${on ? 'on' : 'off'} in ${toolName(tool)}.`, runs: [] }];
    return { reports };
  };
  const plan = { install: api().installPlugin, uninstall: api().uninstallPlugin, setSkill: api().setPluginSkill, setPart: api().setPluginPart, setWhole };
  const undone: PluginDone[] = [];
  let stopped: string | undefined;
  if (undo) {
    for (const turn of turnsIn) {
      const res = await api().undoPluginTurn(turn.source, turn.plugin, turn.before, turn.back, home)
        .catch(() => ({ stopped: 'It stopped unexpectedly. Refresh to see where it stands.', done: [] as PluginDone[] }));
      undone.push(...res.done);
      if (res.stopped) {
        stopped = res.stopped;
        break;
      }
    }
  }
  const result = !stopped && ops.length ? await runPlan(ops, plan, home) : { done: [] as PluginDone[] };
  stopped ??= result.stopped;
  const strays = strayHolds(result.done);
  const putBack = strays.length ? (await runPlan(reverse(strays), plan, home)).done : [];
  const restored = strays.filter(stray => putBack.some(back => back.tool === stray.tool && back.plugin === stray.plugin && back.skill === stray.skill && back.part?.kind === stray.part?.kind && back.part?.name === stray.part?.name && succeeded(back.report)));
  const done = [...undone, ...result.done.filter(entry => !restored.includes(entry))];
  const lines = resultLines(done, undo);
  const ran = (op: PluginOp) => done.some(entry => entry.tool === op.tool && entry.plugin === op.plugin && succeeded(entry.report));
  const failedIn = [...new Set([...done.filter(entry => !succeeded(entry.report)).map(entry => entry.tool), ...ops.filter(op => !ran(op)).map(op => op.tool)])];
  const ownBack = undo ? [] : reverse(done.filter(entry => !turned.has(`${entry.source}\0${entry.plugin}\0${entry.tool}\0${entry.action}`)));
  return { done, lines, failed: lines.filter(line => !line.ok), stale: lines.filter(line => line.staleMarketplace), failedIn, back: ownBack, turns: undo ? [] : [...turns].reverse(), stopped };
}

const readNothingChanged = (view: HomeView) => !view.instructionStatus && view.sync.managed.length > 0 && !caughtUpNames(view).items.length && ![view.skills.notices, view.mcp.notices, view.agents.notices].some(notices => notices.length > 0) && !noticesKept();
const emptyHome = (view: HomeView) => !view.skills.items.length && !view.mcp.items.length && !view.agents.items.length;
const routineRead = (view: HomeView) => emptyHome(view) || readNothingChanged(view);
/**
 * What a read found, naming only the kinds a tool in that home can hold ("Read 1 skill and 0 MCP servers."),
 * or that it found no tools at all. "Nothing changed" means nothing was written.
 */
function readFound(view: HomeView): string {
  if (!view.sync.managed.length) return noToolManagedSentence(view);
  // A plugin's items count as the pages list them.
  const found = { skills: view.skills.items.length + pluginItemCount(view, 'skills'), mcp: view.mcp.items.length + pluginItemCount(view, 'mcp'), agents: view.agents.items.length + pluginItemCount(view, 'agents') };
  const counts = heldKinds(view).map(kind => plural(found[kind], kindNouns[kind].one, kindNouns[kind].many));
  // A catch-up that copied something has its own Caught up band, and what sync did on its own (an edit spread, a deletion)
  // its notice: either is a change, so neither read says "Nothing changed". Nor does a read while a list still keeps an
  // earlier read's notice (matrix.ts noticesKept): side by side, the two would read as a contradiction.
  return `Read ${andList(counts)}.${readNothingChanged(view) ? ' Nothing changed.' : ''}`;
}

/**
 * A home just opened, as its band says it: first a record taken over at its look (HomeView tookOver), alone where the read
 * would otherwise be routine; an empty home (no tools, or nothing in them) says only that it opened; the page says the rest.
 */
const openedText = (view: HomeView) => (view.tookOver && routineRead(view) ? view.tookOver
  : [view.tookOver, emptyHome(view) ? `Opened ${view.label}.` : `Opened ${view.label}. ${readFound(view)}`].filter(Boolean).join(' '));

/**
 * The kinds the open home's tools can hold, as a sentence names them: "skills, MCP servers and agents", or, for `one` of
 * them, "skill, MCP server or agent". Empty in a home with no tool managed (noToolManaged).
 */
export function heldKindNames(count: 'all' | 'one' = 'all'): string {
  const held = state.home ? heldKinds(state.home) : [];
  return count === 'one' ? orList(held.map(kind => kindNouns[kind].one)) : andList(held.map(kind => kindNouns[kind].many));
}

/**
 * Opens another home: every switch (the home menu, Choose another home…, Go back to …) comes through here. A typed
 * base instructions draft belongs to the open home, so it is asked about first on the Instructions page, and nothing
 * switches. (A tool's draft is kept across the switch: the Instructions page offers to copy or discard it.)
 */
export const loadHome = (mode: HomeMode) => (baseDraftTyped() ? askBeforeLeaving() : openHome(mode));
function askBeforeLeaving(): Promise<void> {
  if (state.page !== 'instructions') showPage('instructions');
  if (state.instructionEdit?.addition) switchAddition();
  askAboutBaseDraft();
  announce('Save or discard your base instructions draft before opening another home.');
  return Promise.resolve();
}
const openHome = (mode: HomeMode) => (state.lastMode = mode, busy(`Reading ${mode === 'fixture' ? 'the practice copy' : mode === 'actual' ? 'your real tools' : 'that folder'}…`, async () => {
  const previous = state.home;
  const view = await api().selectHome(mode);
  if (view && view.home !== previous?.home) { forgetRepoPrompts(true); forgetSourcePrompts(true); }
  // Sync follows the open home: leaving one with items On stops its syncing, so the band says so and offers the way back.
  const left = previous && view && previous.home !== view.home && anyOn(previous) ? previous : undefined;
  const leftText = left ? ` ${left.label} is not syncing while another home is open.` : '';
  if (!view) { announce(''); return; }
  const taken = accept(view), opened = openedText(taken);
  if (!taken.tookOver && !left && routineRead(taken)) announce(opened, true);
  else tell({ page: state.page, carry: true, text: opened + leftText,
    act: left && left.mode !== 'custom' ? { label: `Go back to ${left.label}`, id: 'outcome-go-back', run: () => void loadHome(left.mode), whyOff: acting } : undefined });
}, { readsOnly: true }));

/** At launch: the home last opened (so sync resumes where it was), else this computer's home (dev builds: the practice copy). */
export const startHome = () => busy('Reading skills, MCP servers and agents…', async () => {
  const visit = state.visit;
  const view = await api().startHome();
  // The first read is said the same way as a home switch: a band, not a passing status line.
  const practiceNote = view?.mode === 'fixture' && practiceNoteOpen();
  if (!view) { announce(''); return; }
  // Pick the initial route before accept loads its data and records the first visit. A menu or sidebar choice
  // made during the read wins. A later home switch keeps the page, including any draft protected by loadHome.
  const { sync } = view;
  if (state.page === 'overview' && state.visit === visit && sync.managed.length && sync.access.allowed
    && sync.gate.state === 'ready' && sync.syncEverything !== undefined && !view.settingsUnread) state.page = 'history';
  const taken = accept(view), opened = openedText(taken);
  if (practiceNote && state.page === 'overview') announce(readFound(taken), true);
  else if (!taken.tookOver && routineRead(taken)) announce(opened, true);
  else tell({ page: state.page, carry: true, text: opened });
}, { readsOnly: true });

/** Refresh: reads the home again, then the open page's own data (marketplaces anew), so all it shows is from this read. */
export async function readAgain() {
  let read = false;
  unpin();
  // What a list of plugin clicks said is not restated over a home read again, nor a line's result (pluginstate.ts LineResult).
  endListNews();
  forgetResults();
  resetHookSources(true);
  // A Compare open on the sources' page shows what was read before: it closes, and its answer still to come is dropped.
  closeCompare();
  await busy(noToolManaged() ? 'Reading…' : `Reading ${heldKindNames()}…`, async () => {
    const view = await api().refresh(true);
    if (!view) return;
    resetHookSources(true);
    state.skillsResult = undefined;
    // Said first, so a page that leaves (setHome) adds its reason after what was read.
    setHome(view, { reload: false, say: taken => announce(readFound(taken), !taken.tookOver && readNothingChanged(taken)), refresh: true });
    // Refresh is acting again: a plugin run's clean result in the header goes, wherever it was said (pluginstate.ts markReread).
    markReread();
    read = true;
  }, { readsOnly: true });
  // Only a new read goes on to the page's own data: after a failure its message stays, and the page keeps what it showed.
  if (read) await loadPageData(state.page, { fresh: true, readId: state.home?.readId });
}

/** Why the open home can't be written now, if so: preview only (or held by another build), or its record stops every write. */
export const whyReadOnly = (home: HomeView) => (!home.sync.access.allowed ? home.sync.access.reason : home.sync.gate.state === 'stopped' ? home.sync.gate.reason : undefined);
/**
 * Why one kind's items can't be written now, if so, as every control of a row of that kind asks it: the home's reason, or that
 * kind's own record stopping its writes alone (its view's gate is the home's, or its record's stop: types.ts LibraryView gate).
 */
export const whyKindReadOnly = (home: HomeView, kind: PageKind) => whyReadOnly(home) ?? (home[kind].gate.state === 'stopped' ? home[kind].gate.reason : undefined);
/** Why writing controls on the Library's list are off while Select's mode is active (selection.ts): none on any other view or page. */
export const selectOff = (): string | undefined => (state.page === 'library' && state.libraryView === 'list' && selecting() ? 'Done ends selecting' : undefined);
/** Why a write other than a row's own switch or Add is off now, if it is: the page acts (acting), Select's mode is on (selectOff), or `stops`. */
export const writeOff = (stops: boolean): string | boolean => acting() ?? selectOff() ?? stops;

/**
 * Reads what a page shows beyond the home itself: History, Settings, Instructions, the hooks page, Sessions or Plugins, into its slot
 * (pagedata.ts), never as an action: the page says it is reading, and anything else can go on meanwhile. `fresh` reads
 * each marketplace anew.
 */
function loadPageData(page: Page, { fresh = false, readId }: { fresh?: boolean; readId?: number } = {}): Promise<void> {
  if (page === 'history') return Promise.all([loadHistory(), loadSettings()]).then(() => undefined);
  if (page === 'settings') return loadSettings().then(() => undefined);
  if (page === 'instructions') return loadInstructions(readId ?? state.home?.readId);
  if (page === 'hooks') return loadInstructions(readId ?? state.home?.readId, true);
  if (page === 'sessions') return loadSessions(readId);
  // Harnesses shows the selected tool's instruction file and plugins, as Instructions and Plugins read them; its Refresh reads
  // the tools again without fetching every marketplace anew (Plugins' Refresh does that), including item-only homes.
  if (page === 'harnesses') return Promise.all([loadInstructions(readId), noToolManaged() ? undefined : loadPlugins(false, readId)]).then(() => undefined);
  if (page === 'plugins') return loadPlugins(fresh, readId);
  if (page === 'repo') return loadRepo(true);
  if (page === 'sources') return loadSources();
  return Promise.resolve();
}

/** When the open page's kind is no longer in this home (its last tool went; the Library's, every kind it lists), the Overview opens instead. */
function leaveAbsentPage() {
  // MCP sign-in is about MCP servers, as the Library's MCP segment is.
  const gone = state.page === 'library' ? (state.home && !heldKinds(state.home).length ? KINDS : []) : absentKinds().filter(kind => kind === (state.page === 'mcpsignin' ? 'mcp' : state.page));
  if (!gone.length) return;
  // What the status bar said (a Refresh's summary, say) stays, with the reason the page moved.
  const said = state.said.text;
  showPage('overview', { repair: true });
  announce(`${said ? `${said} ` : ''}No tool here holds ${andList(gone.map(kind => kindNames[kind]))} now.`);
}

/** The tools Central Knot manages in the open home, as the main process decided them from the same read (presence.ts): every page but Harnesses names only these. */
export const homeTools = (): HarnessId[] => state.home?.sync.managed ?? [];

/** The kinds no tool in the open home can hold (presence.ts absentKindsIn); none before a home is read. */
export const absentKinds = (): HomeKind[] => (state.home ? absentKindsIn(state.home) : []);

/**
 * The open home has no tool Central Knot manages: none is installed, or every one is left out. Every page but Harnesses (and
 * Overview when tools are installed, which uses its own short lead above the tools table) says which (noToolManagedSentence)
 * and offers the way on (pages.ts noToolsState). False before a home is read.
 */
export const noToolManaged = (): boolean => !!state.home && !homeTools().length;

/** Why a home has no tool managed, in one sentence: none installed, or the ones installed all left out (Harnesses' Manage switch). */
export const noToolManagedSentence = (view: HomeView): string => (view.sync.present.length
  ? `Central Knot manages none of the tools here: ${toolList(view.sync.present)} ${view.sync.present.length === 1 ? 'is' : 'are'} left out.` : noToolsSentence);

/** The tools installed in the open home whose Manage switch is off: pages that say where an item is say "no tool Central Knot manages" while there are any. */
export const leftOutTools = (): HarnessId[] => (state.home ? state.home.sync.present.filter(tool => !state.home!.sync.managed.includes(tool)) : []);

/** The open home's tools by name, for sentences: "Claude Code and Codex". */
export const homeToolNames = (): string[] => homeTools().map(toolName);

/** The tools an action touched (ids), as a sentence names them in the open home: "all 3 tools" or their names. */
export const touchedToolsPhrase = (touched: string[]): string => toolsPhrase(touched, homeTools());

/** × on a result: it goes, and with it what its click could not do (the item lists' last click's problems). */
export function closeResult() { endRun(); state.outcome = undefined; waitingOutcome = undefined; state.skillsResult = state.mcpResult = state.agentsResult = undefined; rerender(); }

/**
 * Lets go of what the last action showed (its result, Apply results, the spoken line): for moving to another place.
 * A home switch's result survives one move, since switching is often followed by a click elsewhere; `page` is where it lands.
 */
export function leaveResults(page = state.page) {
  // Another page, or another tool's page, ends the run of clicks (clicklist.ts) once they are carried out. A run still being
  // carried out goes on, whatever page is open meanwhile, and is said whole where its result belongs (sayRun).
  if (!clickList.running) endRun();
  // Leaving a place takes a plugin run's clean result in its header there, with its Undo, once the clicks are carried out
  // (pluginstate.ts leaveRun): a page (showPage) or a tool or tab on Harnesses (harnesspage.ts goHarness), each calling this before
  // the place changes. Leaving Harnesses takes every tool's Plugins tab's, not only the one on screen.
  const leavingHarnesses = state.page === 'harnesses' && page !== 'harnesses';
  if (!clickList.running && (leavingHarnesses || resultInHeader())) leaveRun(leavingHarnesses);
  const carried = state.outcome?.carry ? { ...state.outcome, page, carry: false } : undefined;
  state.skillsResult = undefined; state.mcpResult = undefined; state.agentsResult = undefined;
  tell(carried);
}

let moveRequested: 'visit' | 'back' | undefined;
// Functions that move the person mark a visit for the next draw. A read that changes the place leaves it a repair. A page's own
// Back control (matrix.ts backFromFiles, pluginspage.ts's breadcrumb) marks its move `back`, which the moves it makes keep:
// where it lands on the visit before, places.ts goes Back to that visit instead. The controls mark it here rather than call
// places.ts: a page importing places.ts would load the modules places.ts imports before app.ts has finished loading
// (editparts.ts then reads `machine` too early; tests/clicklist.test.ts fails).
export const noteMove = (move: 'visit' | 'back' = 'visit') => { if (moveRequested !== 'back') moveRequested = move; };
export const takeMove = () => { const moved = moveRequested; moveRequested = undefined; return moved; };

export function showPage(page: Page, { repair = false, keepTable = false } = {}) {
  if (!repair) noteMove();
  // Plugins keep what they read while the person stays on them; every other page reads its data each time it opens.
  const stays = page === 'plugins' && state.page === 'plugins';
  // A new page drops the last page’s result, and a plugin run's clean one in its header (pluginstate.ts leaveRun); a plugin run
  // with a problem line, or in a band, stays tied to its own place (pluginstate.ts pluginsResultPlace).
  if (page !== state.page) leaveResults(page);
  if (state.page === 'profiles' && page !== 'profiles' && profileState.fromMenu) { profileState.changes = undefined; profileState.fromMenu = undefined; }
  if (page !== state.page) { state.libraryView = 'list'; state.visit += 1; forgetRepoPrompts(); forgetSourcePrompts(); forgetHistoryFolds(); forgetManageQuestion(); market.addOpen = false; if (page === 'harnesses' && !keepTable) resetTablesForHarness(); }
  if (state.page === 'harnesses' && page !== 'harnesses') forgetHarnessInsUi();
  // Settings opens fresh (what its rows said last visit belongs to that visit); every other page reads its own data.
  state.page = page;
  claimWaitingOutcome();
  if (page === 'settings') openSettings();
  else if (!stays) {
    if (page === 'history') openHistoryWindow();
    void loadPageData(page);
  }
  state.find = '';
  state.item = undefined;
  rerender();
}

export const filesSkillAvailable = (home: HomeView, key?: string) => home.skills.items.some(skill => key === undefined || skill.key === key);

/** Leaves the Library's Files view for its list (its Back button, or Escape: matrix.ts backFromFiles). */
export function leaveFiles() {
  noteMove();
  state.libraryView = 'list';
  state.item = undefined;
  rerender();
}

export function selectItem(key: string | undefined) {
  noteMove();
  state.item = key;
  rerender();
  document.getElementById('detail-scroll')?.scrollTo(0, 0);
}

/** Reveals a file in the system file manager; nothing is opened or changed. */
export const showFile = (path: string) => void api().showFile?.(path);

/**
 * A path as the page shows it, shorter on screen only: inside the real home it starts at ~, inside the practice copy or a
 * chosen folder at "…", with `/` separators on every platform. Copying and tooltips give the full path.
 */
export const shownPath = (path: string) => shownFromHome(path, state.home, platform);

// ---------- History ----------

/** Reads History (its events, and the window they cover, read together) into its slot; the page redraws once the answer is the newest. */
export const loadHistory = async (): Promise<void> => {
  let days: HistoryDays | undefined;
  let restorePlace: (() => void) | undefined;
  const reading = readPageData(state.history, async () => { const list = await api().history(); days = list.days; return list.events; },
    events => { if (state.page === 'history') restorePlace = keepHistoryPlace(events); });
  if (!state.history.data) rerender();
  const result = await reading;
  if (result === 'dropped') return;
  if (result === 'ready') state.historyDays = days;
  rerender();
  restorePlace?.();
  // After that draw, so a taken-in line asks again at the next one, not in a loop while reads keep failing.
  if (result === 'failed') forgetHistoryReads();
};
/** The take-ins History was read for (Settings' added lines, the notices card's taken-in notices): one naming another reads it once. */
const readFor = new Set<string>();
let readAsked: Promise<void> | undefined;
/** What was read for no longer stands: History's slot was reset (another home), its read failed, or Settings opened afresh. */
export const forgetHistoryReads = () => readFor.clear();
/** Whether History is read for each of these take-ins' entries (`ids`), asking once a draw for those not asked for yet: a pass may come with any view. */
export function historyReadFor(ids: readonly string[]) {
  const unread = ids.filter(id => !readFor.has(id));
  if (unread.length) { for (const id of unread) readFor.add(id); readAsked ??= Promise.resolve().then(() => { readAsked = undefined; return loadHistory(); }); }
  return state.history.state === 'ready' && !unread.length;
}

/** History as an action read it, after what it changed: its events and window, the newest. */
export async function putHistory() {
  const { events, days } = await api().history();
  putPageData(state.history, events);
  state.historyDays = days;
}

/** A History entry's action: Undo, Restore, or one of its choices; what it did is said in the band, with its own way back. */
export const restoreEvent = (eventId: string, choice?: string, choiceTools?: readonly HarnessId[]) => busy('Restoring…', async page => {
  const home = state.home!;
  // A Restore of Add found items automatically's Undo: whether it switches the rule on again, as its plan says before the click (the
  // one place that decides it: historyactions.ts restorePlan), for the words after it.
  const clicked = state.history.data?.find(event => event.id === eventId);
  const switchesOn = !!clicked?.everything?.undo && !!state.history.data && restorePlan(clicked, state.history.data, entriesNow(home)).switchOn;
  const result = received(await api().restore(eventId, home.home, choice));
  const view = await api().refresh();
  await putHistory();
  if (!result.stopped) {
    const events = state.history.data ?? [];
    const undos = new Set(events.find(event => event.id === result.made?.[0])?.everything?.undo?.itemUndos ?? []);
    dismissTakenBack(new Set([eventId, ...(undos.size ? events.filter(event => event.undoneBy && undos.has(event.undoneBy)).map(event => event.id) : [])]));
  }
  setHome(view);
  // A source's band offers its click's Undo (sourcespage.ts whatItDid): its rows say what waits there now.
  if (state.page === 'sources') await loadSources();
  await refreshPlugins();
  const restored = result.results.filter(entry => entry.outcome === 'written');
  const where = [...new Set(restored.map(entry => entry.harness ?? ''))].filter(Boolean);
  const past = state.history.data?.find(event => event.id === eventId);
  // An Undo of a profile switch lists what it couldn't change in its own band, so the page's problems band gets only a stop.
  // Add found items automatically's covers every kind: its band says what it couldn't do (sayEverything), no page's problems band.
  if ((past?.kind !== 'profile' && past?.kind !== 'everything') || result.stopped) keepOwn([{ kind: (past && libraryEntry(past)?.kind) || 'agents', results: result.results, notices: result.notices }]);
  if (past?.kind === 'profile') {
    // Each item it turned back has its own History entry, with its own action: the band offers no Undo of the Undo.
    if (result.stopped) {
      const name = past.profile?.toName ?? past.item;
      const lead = past.profile?.applied ? `Undo Apply of ${name}` : `Undo switch to ${name}`;
      const why = result.stopped.replace(/ Nothing was undone\.$/, '');
      const text = /^That (?:Apply|switch) has nothing to undo\.$/i.test(why) ? `${lead}: nothing to undo.`
        : /^Nothing to undo:\s*/i.test(why) ? `${lead}: nothing was undone; ${why.replace(/^Nothing to undo:\s*/i, '')}`
        : `${lead}: nothing was undone. ${why}`;
      tell({ page, text, warn: true, band: true, history: page !== 'history', refused: true });
    }
    // A plugin a press on Profiles turned on stays on: its Undo is the press's own (pluginstate.ts stillOnFromProfiles).
    // An item it turned off that a tool still loads (his own copy there) is named among what it left.
    else if (result.switched) turnedOutcome(page, 'Undone', { ...result.switched, since: [...result.switched.since ?? [], ...(state.home && past.profile ? leftLoadingAfter(past.profile, state.home) : [])] },
      result.results, result.reloads, { kept: stillOnFromProfiles() });
    return;
  }
  const everywhere = touchedToolsPhrase(where);
  // A Pull's edit or deletion of the base instructions: its Undo has no event of its own to offer again.
  if (past?.base) {
    tell(result.stopped ? undefined : { page, item: past.item, text: result.results.map(entry => entry.message).join(' ') }, result.stopped);
    return;
  }
  const did = !result.stopped && (!!result.made?.length || result.harnessWrites > 0);
  if (past && libraryEntry(past)) { sayLibraryAction(page, past, result, did, choice, choiceTools); return; }
  if (past?.kind === 'everything') { sayEverything(page, past, result, switchesOn, did); return; }
  // A Pull's change to an agent's Claude Code settings alone (gitrepo.ts undoSettingsChange): the one entry with an Undo of its own,
  // an agent's (its row flashes in the Library).
  const item = restored[0]?.item ?? past?.item ?? '', row = { kind: 'agents' as const, key: itemKey(item) };
  const done = !result.stopped && restored.length > 0;
  tell(done ? { page, item, rows: [row], history: true, text: `Undid the change to ${item}. The earlier version is back in ${everywhere}.` } : undefined, result.stopped ?? `Restored in ${plural(0, 'tool')}.`);
  if (done) flashRow(row);
});

/**
 * Dismisses the notices of take-ins an Undo took back (`taken`: their History entries) before setHome carries unseen ones on; a
 * multi-item taken-in notice goes only once every item it names is undone, by History as just put (putHistory).
 */
function dismissTakenBack(taken: Set<string>) {
  const events = state.history.data ?? [];
  const allUndone = new Set([...taken, ...events.filter(event => event.undoneBy).map(event => event.id)]);
  const takenIn = [...(state.home ? KINDS.flatMap(kind => state.home![kind].notices) : []), ...keptNoticeList(), ...backgroundNews.map(entry => entry.notice)]
    .filter((notice): notice is TakenInNotice => notice.kind === 'taken-in' && !!notice.histories?.length);
  const stillKept = new Set(takenIn.filter(notice => notice.histories!.some(id => !allUndone.has(id))).map(notice => notice.history));
  for (const id of taken) if (!stillKept.has(id)) state.dismissed.add(id);
  for (const notice of takenIn) if (notice.histories!.some(id => taken.has(id)) && !stillKept.has(notice.history)) state.dismissed.add(notice.history);
}

/** Live Undo button for one press of Use the latest (`choices`), derived from current History and home view through the shared batch test. */
export function choiceUndoAct(choices: BulkChoices): Outcome['act'] | undefined {
  const { home, history } = state;
  if (!home || !history.data) return undefined;
  const about = entriesNow(home);
  const allRows = choices.groups.flatMap(({ kind, names }) => [...names.values()].map(name => ({ kind, name })));
  const takes = choices.groups.flatMap(({ kind, names }) => [...names].flatMap(([id, name]) => {
    const past = history.data!.find(event => event.id === id);
    return past && canUndoBatch(past, about, 'chosen') ? [rowNames([{ kind, name }], allRows)[0]!] : [];
  }));
  if (!takes.length) return undefined;
  const title = choiceUndoWords(takes, true, false, !!choices.pluginSwitched);
  return {
    label: takes.length === 1 ? 'Undo' : `Undo all ${takes.length}`,
    id: 'outcome-undo',
    title,
    run: () => void undoBatch(choices.groups, false, 'chosen', !!choices.pluginSwitched),
  };
}

/**
 * A taken-in notice's own Undo of these take-ins of one kind (`names`: as it said them), on Settings' added line or in the
 * notices card, or (`putBack`) its result's Restore of the deletions it made; said in Settings' band, or in the card in its
 * notice's place (matrix.ts noticeLines). A notice goes once every item it names is undone; a press that ends once he has left
 * the page says nothing.
 */
export const undoAdded = (kind: PageKind, names: Map<string, string>, putBack = false) => undoBatch([{ kind, names }], putBack, 'added');

const undoBatch = (groups: BulkChoices['groups'], putBack: boolean, mode: BatchUndo, pluginSwitched = false) => busy(putBack ? 'Restoring…' : 'Undoing…', async page => {
  const visit = state.visit;
  const home = state.home!.home;
  const chosen = mode === 'chosen';
  const ran = [];
  for (const { kind, names } of groups) {
    const result = received(await api().undoAdded(kind, [...names.keys()], home, putBack, mode));
    ran.push({ kind, names, result });
  }
  const view = await api().refresh();
  await putHistory();
  if (!putBack) dismissTakenBack(new Set(ran.flatMap(({ result }) => result.undid.map(done => done.id))));
  setHome(view);
  keepOwn(chosen ? [] : ran.map(({ kind, result }) => ({ kind, results: result.results, notices: result.notices })));
  if (state.visit !== visit) return;
  const allRows = ran.flatMap(({ kind, names }) => [...names.values()].map(name => ({ kind, name })));
  const rows = ran.flatMap(({ names }) => [...names.keys()].map(id => state.history.data?.find(event => event.id === id))
    .flatMap(past => (past && libraryEntry(past) ? [libraryEntry(past)!] : [])));
  const label = (kind: PageKind, name: string) => rowNames([{ kind, name }], allRows)[0]!;
  const undidRows = ran.flatMap(({ kind, names, result }) => {
    const failed = new Set(result.results.filter(keptBack).map(entry => entry.item.toLowerCase()));
    return result.undid.map(({ id }) => ({ name: label(kind, names.get(id) ?? id), clean: !failed.has((names.get(id) ?? id).toLowerCase()) }));
  });
  const done = undidRows.map(row => row.name);
  const clean = chosen ? undidRows.filter(row => row.clean).map(row => row.name) : done;
  const passed = ran.flatMap(({ kind, names, result }) => result.passed.map(each => ({ item: label(kind, names.get(each.id) ?? each.id), why: each.why })));
  const stops = ran.flatMap(({ kind, result }): [PageKind, string][] => (result.stopped ? [[kind, result.stopped]] : []));
  const notDone = ran.flatMap(({ kind, result }): [PageKind, string][] => result.results.filter(keptBack)
    .map(entry => [kind, chosen && entry.harness ? `${entry.item} (${toolName(entry.harness)}): ${entry.message}` : entry.message]));
  const back = ran.filter(({ result }) => result.undid.length)
    .map(({ kind, names, result }) => ({ kind, names: new Map(result.undid.map(each => [each.by, names.get(each.id) ?? each.id] as const)) }));
  const reasons = chosen ? [...saidByKind(stops, ran.length > 1), ...saidByKind(notDone, ran.length > 1)] : [];
  const undidEvents = !chosen && !putBack ? ran.flatMap(({ result }) => result.undid.map(({ id }) => state.history.data?.find(event => event.id === id))) : [];
  const foundTools = undidEvents.length > 0 && undidEvents.every(past => !!past && foundIn(past).length > 0)
    ? new Set(undidEvents.flatMap(past => foundIn(past!))).size : undefined;
  const text = !chosen && stops.length ? `${undoneAddedWords([], [], putBack)} ${stops[0]![1]}`
    : !chosen ? [undoneAddedWords(done, passed, putBack, 'added', false, false, false, foundTools), ...notDone.map(([, message]) => message)].join(' ')
    : undoneAddedWords(clean, passed, putBack, mode, page === 'settings', done.length > clean.length, pluginSwitched);
  const act = !putBack && back.length ? {
    label: chosen && done.length > 1 ? `Restore all ${done.length}` : 'Restore',
    id: 'outcome-undo',
    run: () => void undoBatch(back, true, mode),
    ...(chosen ? { title: `Put ${andList(done)} back in Central Knot as ${done.length === 1 ? 'it was' : 'they were'}` } : {}),
  } : undefined;
  if (chosen && act) focusAfterBusy = 'outcome-undo';
  tellWritten({
    page,
    items: rowNames(allRows),
    ...(rows.length === allRows.length ? { rows } : {}),
    band: true,
    ...(page === 'settings' || !chosen ? { settingsBand: true } : {}),
    warn: stops.length + passed.length + notDone.length > 0,
    text,
    ...(reasons.length ? { reasons } : {}),
    act,
  }, ran.flatMap(({ result }) => result.reloads), done.length > 0);
});

/** The taken-out list's Add on Settings (settingspage.ts): the Library row's own Add (matrix.ts turnOnRow). */
export const addTakenOut = (kind: PageKind, key: string) => busy('Applying…', async page => {
  const visit = state.visit, click = turnOnRow(kind, key, false), done = click && await carryOut(click, page);
  if (state.visit !== visit) return;
  if (click && done) sayDone(done, click);
  else tell({ page, band: true, settingsBand: true, warn: true, text: 'It is no longer found in your tools. Nothing changed.' });
});

/**
 * After a History action on a library item, a skill, an MCP server or an agent (historyactions.ts): what it did, in the words of the entry
 * it made (or, for a version choice, whoseVersion of what was pressed), with that entry's own action as the way back. A refusal is said on the page, where the action was clicked.
 */
function sayLibraryAction(page: Page, past: HistoryEvent, result: ApplyResult, did = true, choice?: string, choiceTools?: readonly HarnessId[]) {
  const entry = libraryEntry(past)!, rows = [entry];
  // Refused whole (it waits for the shared skills folder, say: librarypass.ts click), it is said as a stop: nothing was done.
  const refused = result.stopped ?? (result.made?.length ? undefined : result.results.find(heldWhole)?.message);
  if (refused) { tell({ page, item: past.item, rows, text: `${past.item}: ${refused}`, warn: true, history: true, refused: true }); return; }
  const view = state.home?.[entry.kind];
  const made = choice
    ? state.history.data?.find(event => result.made?.includes(event.id) && event.kind === 'current' && event.version === choice
      && libraryEntry(event)?.kind === entry.kind && libraryEntry(event)?.key === entry.key)
    : state.history.data?.find(event => event.id === past.undoneBy);
  const item = view?.library[entry.key];
  const picked = choice && made && choiceTools?.length ? choiceTools : undefined;
  // A take-over's entry names its copy's path as the page shows paths (from ~), as History's row does.
  const shownMade = made?.kind === 'took-over' ? { ...made, losers: made.losers.map(copy => (copy.path ? { ...copy, path: shownPath(copy.path) } : copy)) } : made;
  const said = shownMade && !picked ? librarySentence(shownMade, libraryWords[entry.kind], view?.tools ?? [], item, !choice)?.text : undefined;
  const body = picked ? `${whoseVersion(picked)} is now current.` : said ? said.replace(/^./, first => first.toLowerCase()) : 'done.';
  const back = made && libraryAction(made, item, entriesNow(state.home!)(made).now);
  const notDone = result.results.filter(keptBack).map(entry => entry.message);
  const mcpNotes = entry.kind === 'mcp' && past.kind === 'switched' ? result.results.flatMap(each => (each.settingsChanged ? [each.settingsChanged] : [])) : [];
  const text = [`${past.item}: ${body}`, ...mcpNotes, ...notDone].filter(Boolean).join(' ');
  if (state.page === page && page !== 'history' && entry.kind === 'mcp' && past.kind === 'switched') {
    focusAfterBusy = [partId('clear-switch', rowId('mcp', entry.key), past.only ?? 'copilot-cli'), partId('open', rowId('mcp', entry.key))];
  }
  tellWritten({ page, item: past.item, rows, warn: notDone.length > 0, ...(notDone.length > 0 || mcpNotes.length > 0 ? { band: true } : {}), historyBand: (!!choice || mcpNotes.length > 0) && !!made, text,
    undo: back && made ? { id: made.id, label: back.label } : undefined }, result.reloads, did);
  flashRow(entry);
}

/**
 * After Add found items automatically's one Undo, or that Undo's Restore (everything.ts everythingEntryAction): what it did, in the Undo's
 * entry's words, or what the Restore put back; what it could not do after it, each sentence once. Which it was is the entry clicked:
 * an Undo's entry (`undo`) offers the Restore, a switch-on the Undo. `switchedOn`: the Restore switched the rule on again
 * (restoreEvent, from restorePlan before the click); a switch made in Settings since is not its doing.
 */
function sayEverything(page: Page, past: HistoryEvent, result: ApplyResult, switchedOn: boolean, did = true) {
  const onSettings = page === 'settings';
  if (result.stopped) { tell({ page, item: autoAddName, text: result.stopped, warn: true, history: true, refused: true, ...(onSettings ? { settingsBand: true } : {}) }); return; }
  const made = (result.made ?? []).map(id => state.history.data?.find(event => event.id === id));
  const text = everythingDone(past, made, made.filter(event => event?.kind === 'restored').length, switchedOn);
  const notDone = [...new Set(result.results.filter(keptBack).map(entry => entry.message))];
  tellWritten({ page, item: autoAddName, warn: notDone.length > 0, ...(onSettings ? { band: true, settingsBand: true } : { history: true }), text: [text, ...notDone.slice(0, 3)].filter(Boolean).join(' ') }, result.reloads, did);
}

// ---------- A skill's own two actions ----------

/**
 * A skill's two actions a click on its row can't carry (skills.ts clearSwitch, skilltakeover.ts takeOver): a tool's own switch
 * cleared, or a copy outside Central Knot's taken over (`expected`: that copy as the row showed it). What it did is said in the
 * band, with its Undo there: its History entry's action (skills.ts switchBack, skilltakeover.ts undoTakeOver).
 */
export const skillAction = (action: 'clear-switch' | 'take-over', key: string, tool: HarnessId, name: string, kind: PageKind = 'skills', expectedName?: string, expected?: TakeOverExpected) =>
  busy(action === 'take-over' ? 'Managing skill…' : 'Clearing the switch…', async page => {
    const home = state.home!, of = kind === 'mcp' ? { kind: 'mcp' as const, expectedName } : kind === 'agents' ? 'agent' : 'skill';
    const result = received(await (action === 'take-over' ? api().takeOverSkill(key, tool, clickResumes(home), home.home, expected) : api().clearSkillSwitch(key, tool, clickResumes(home), home.home, of)));
    setHome(await api().refresh());
    keepOwn([{ kind, results: result.results, notices: result.notices }]);
    const row = { kind, key };
    const entry = result.made?.[0], title = action === 'take-over' ? `Restore the original ${name} and remove the managed copies added to your tools`
      : `Turn ${expectedName ?? name} off again in ${toolName(tool)}’s own settings`;
    const act = entry ? { label: 'Undo', id: 'outcome-undo', title, run: () => void restoreEvent(entry) } : undefined;
    // A take-over that stopped part way keeps its entry: its Undo is offered with why it stopped.
    if (result.stopped) { tell({ page, item: name, rows: [row], text: result.stopped, warn: true, band: true, refused: !entry, ...(act ? { act } : {}) }); return; }
    if (state.page === page && entry && (kind === 'mcp' || action === 'take-over')) focusAfterBusy = 'outcome-undo';
    // A tool held or failed after it (a switch that couldn't be carried, a copy that couldn't be written) is said, warned.
    const problems = [...new Set(result.results.slice(1).filter(each => each.outcome === 'failed' || each.outcome === 'held').map(each => (each.harness ? `${toolName(each.harness)}: ${each.message}` : each.message)))];
    tellWritten({ page, item: name, rows: [row], band: true, text: `${name}: ${result.results[0]?.message ?? 'done.'}`, act, ...(problems.length ? { warn: true, reasons: problems.map((why): Reason => [name, `: ${why}`]) } : {}) }, result.reloads);
    flashRow(row);
  });

// ---------- Resolve skills ----------

/**
 * Resolve skills' Apply (skillresolveui.ts): the plan as previewed (skilltakeover.ts resolveSkills), then one band: the skills done,
 * those left alone because they changed since the preview, those that stopped (each with why), and one Undo for all of it.
 */
export const resolveSkillsAction = (plan: SkillResolvePlanItem[], onDone?: (result: SkillResolveResult) => void, onUndone?: () => void) =>
  busy(`Resolving ${plan.length === 1 ? '1 skill' : `${plan.length} skills`}…`, async page => {
    const home = state.home!, result = await api().resolveSkills(plan, clickResumes(home), home.home);
    onDone?.(result);
    setHome(await api().refresh());
    keepOwn([{ kind: 'skills', results: result.results }]);
    if (result.stopped && !result.made.length) { tell({ page, text: result.stopped, warn: true, band: true, refused: true }); return; }
    const by = (status: SkillResolveOutcome['status']) => result.items.filter(item => item.status === status);
    const done = by('done'), changed = by('changed'), failed = by('failed'), partial = by('partial');
    const names = (items: SkillResolveOutcome[]) => (items.length === 1 ? items[0]!.name : `${items.length} skills`), was = (items: SkillResolveOutcome[]) => (items.length === 1 ? 'it was' : 'they were');
    const text = [done.length ? `Resolved ${names(done)}.` : '', changed.length ? `${names(changed)} changed since the preview, so ${was(changed)} left as ${was(changed)}.` : '',
      failed.length ? `${names(failed)} stopped before anything changed.` : '', partial.length ? `${names(partial)} stopped part way.` : ''].filter(Boolean).join(' ') || 'Nothing changed.';
    // Why each stopped (a change since the preview is said in the line itself).
    const reasons = [...failed, ...partial].map((item): Reason => [item.name, `: ${item.message}`]);
    const rows = done.map(item => ({ kind: 'skills' as const, key: item.key }));
    const steps = result.items.filter(item => item.made.length).map(({ key, name, made }) => ({ key, name, made: [...made] }));
    if (state.page === page && steps.length) focusAfterBusy = 'outcome-undo';
    tellWritten({ page, items: done.map(item => item.name), rows, kinds: ['skills'], band: true, warn: changed.length + failed.length + partial.length > 0, ...(reasons.length ? { reasons } : {}), text,
      act: steps.length ? { label: 'Undo', id: 'outcome-undo', title: 'Undo these skill changes together and restore the original copies and links', run: () => void undoResolveAction(steps, onUndone) } : undefined }, result.reloads);
    for (const row of rows) flashRow(row);
  });

/** Resolve skills' Undo: each skill's steps undone newest first (skilltakeover.ts undoResolution); a step that can't be is said, with why. */
const undoResolveAction = (steps: SkillResolveSteps[], onUndone?: () => void) =>
  busy('Undoing…', async page => {
    const home = state.home!, result = await api().undoSkillResolution(steps, home.home);
    onUndone?.();
    setHome(await api().refresh());
    keepOwn([{ kind: 'skills', results: result.results }]);
    if (result.stopped && !result.undone.length) { tell({ page, text: result.stopped, warn: true, band: true, refused: true }); return; }
    const reasons = result.skipped.map((entry): Reason => [entry.item, `: ${entry.reason}`]);
    const text = result.undone.length ? `Undid ${result.undone.length === 1 ? '1 step' : `${result.undone.length} steps`}.${result.skipped.length ? ` ${result.skipped.length === 1 ? '1 was' : `${result.skipped.length} were`} not undone.` : ''}` : 'Nothing was undone.';
    tellWritten({ page, kinds: ['skills'], band: true, warn: result.skipped.length > 0, ...(reasons.length ? { reasons } : {}), text }, result.reloads);
  });

// ---------- Results ----------

/** Exact `made` History entries grouped by kind from one press of Use the latest (firstsetup.ts useLatest): live History decides the band's Undo label and hover. */
export interface BulkChoices { groups: { kind: PageKind; names: Map<string, string> }[]; pluginSwitched?: boolean }

/** What an action did: its sentence, the items it names, and what it offers next (its own button, Undo, or History). */
export interface Outcome {
  page: Page;
  /** What happened and where, with no reason in it. */
  text: string;
  /** Why some of it wasn't done: each said once, as a problem line under `text` (matrix.ts listResult). */
  reasons?: Reason[];
  /** Failed plugin installs whose tool's readable marketplace copy lacked the plugin (pluginplan.ts staleMarketplaceNotes). */ stale?: ResultLine[];
  /** Something was left undone: a warning icon, not a tick. */
  warn?: boolean;
  /** The sentence already names where a single Off click fell short (`<item> is off, but still in <Tool>.`): notDoneFirst adds no generic prefix, and matrix.ts listResult omits the repeated item/tool prefix on a lone refused problem. */
  namesShortfall?: boolean;
  note?: string;
  /** The names it says, for its words alone (bold in its band), each with its kind where another kind's has its name (words.ts rowNames): `rows` is whose it is. */
  item?: string;
  items?: string[];
  /** The rows it is about: an open copy question of one of them, or the Files view of another skill, hides it (matrix.ts outcomeShown). */
  rows?: RowKey[];
  /** A run over several kinds (Turn these off: applyByKind): its kinds, so each problem line under it is led by its kind (matrix.ts listResult). */
  kinds?: PageKind[];
  /** Said again on the next page opened (a home just opened). */
  carry?: boolean;
  /** A saved instruction goes on its card (instructionspage.ts). */
  kind?: 'saved';
  tool?: HarnessId;
  /** Harnesses tab this result belongs to, so moving off it drops it (places.ts syncHarnessPlace). */
  tab?: HarnessTab;
  /** Offers a History link in the band ("History" when `refused`, else "Undo in History") and keeps the result out of the status bar (matrix.ts outcomeBand). */
  history?: boolean;
  /** Nothing was done, its reason the text: History is offered as itself, not as where its Undo is (matrix.ts outcomeBand). */
  refused?: boolean;
  /** Shown as a band even with nothing to offer: a click's result, which belongs where the click's Undo would be; Settings draws a band only for reload advice or `settingsBand` (settingspage.ts). */
  band?: boolean;
  /** Shown as a band on Settings even without reload advice: Add found items automatically's switch-on and its band's Undo (settingspage.ts). */
  settingsBand?: boolean;
  /** Switch-on History entry id whose Undo this Settings band holds, so only covered take-in lines drop History (settingspage.ts). */
  everythingUndo?: string;
  /** Bulk copy choices made by Use the latest (firstsetup.ts useLatest): outcomeBand derives live Undo count and hover from History. */
  choices?: BulkChoices;
  /** Shown as a band on History even without warn, reloads or profileLine: a tool's Manage click or a version choice (managecard.ts, app.ts, historypage.ts). */
  historyBand?: boolean;
  /** Appended profileUseLine words (`Everyday · changed`, or profileLeftUse's or profileCameIntoUse's sentence) when an act ended every profile in use or brought one into use from No profile; keeps the result in a band (saidInStatusBar), spoken whole, drawn without `Everyday · changed` (words.ts drawnProfileLine). */
  profileLine?: string;
  unusedLeft?: RowKey[];
  /** The plugins whose acts its Undo turns back (`plugin@source` or `plugin@marketName` via pluginTargetKey, or bare plugin name when unlisted): an act on one of them, from any page, retires it (pluginstate.ts retire). */
  plugins?: string[];
  undo?: { id: string; label: string };
  act?: {
    label: string; id: string; run: () => void; title?: string;
    /** Why it is off now, asked at each drawing (a home's Go back while the page acts). */
    whyOff?: () => string | undefined;
    /** Clicks this button sends, for forecasting an ended profile on hover and focus (matrix.ts endsOnHover). */
    ends?: { clicks: () => Pick<Click, 'kind' | 'changes'>[] };
  };
  /** A second button after `act`: the next step the result offers (the whole plugin's switch, "Turn its plugins off in Codex"). */
  next?: { label: string; id: string; run: () => void; title?: string };
  /** Confirmed writes for reload advice (Copy buttons and the opened row's join: reload.ts). */
  reloads?: ReloadChange[];
  /** When it was said (state.said.seq): a result newer than a table's pending changes still shows there. */
  said?: number;
}

/** Settles chronological reload changes and attaches them only when at least one tool needs a reload action (reload.ts). */
export function withReloads(outcome: Omit<Outcome, 'reloads'>, changes: readonly ReloadChange[]): Outcome {
  const reloads = settleReloads(changes);
  return hasReloadAdvice(reloads, toolWays()) ? { ...outcome, reloads } : outcome;
}
/** The one door for every writing route's result: settles its required reload changes and tells the page. */
export const tellWritten = (outcome: Omit<Outcome, 'reloads'>, changes: readonly ReloadChange[], checkProfile = true): void => tell(withReloads(outcome, changes), '', { checkProfile });

/**
 * Whether a result is said in the status bar rather than as a band: it offers nothing to do (no button, Undo, Copy or History
 * link, and no ended profile), so it needs no room of its own.
 */
export const saidInStatusBar = (outcome: Outcome): boolean => !(outcome.act || outcome.undo || outcome.history || outcome.note || outcome.band || outcome.profileLine || outcome.reloads?.length);

// ---------- Instructions ----------

/** The open draft holds changes not saved anywhere. */
export const draftUnsaved = (): boolean => unsaved(state.instructionEdit);

/** The file the open draft belongs to, while it is on the page: the same home and the same tool. */
export const draftFile = (): InstructionFile | undefined => {
  const edit = state.instructionEdit;
  return edit && edit.from.home === state.home?.home ? state.instructions.data?.find(file => file.tool === edit.tool) : undefined;
};

/**
 * Every draft that replaces the open one comes through here: one with unsaved changes stays and the page says why; accepting one
 * drops `state.baseEdit` and Harnesses' inline base choice or review (`forgetHarnessInsUi`).
 */
function openDraft(file: InstructionFile, text: string, stage: InstructionDraft['stage'], restoring = false, takeOut = false): boolean {
  // A whole-file draft (an earlier version, a block taken out) starts from the whole file; an edit, from the tool's own text.
  const from = restoring ? file.text : ownText(file);
  const next = nextDraft(state.instructionEdit, { tool: file.tool, from: { home: state.home!.home, path: file.path, location: file.location, text: from }, text, hash: file.hash, stage, restoring, takeOut });
  if (next.refused) announce('Your unsaved instructions draft is still open. Save, copy or discard it first.');
  else { forgetHarnessInsUi(); state.baseEdit = undefined; }
  state.instructionEdit = next.draft;
  return !next.refused;
}

/**
 * Once the files are read, drops a stale Harnesses edited-copy choice (`harnessInsUi.choose`) whose file is no longer edited,
 * clears an inline draft review whose file is gone, drops untyped or restoring drafts whose file left the home, and moves a
 * clean non-restoring editor on to the file as it is now when it changed outside (without overwriting a live restoring draft).
 */
const settleDraft = () => {
  if (harnessInsUi.choose && state.instructions.data?.find(file => file.tool === harnessInsUi.choose)?.base?.state !== 'edited') harnessInsUi.choose = undefined;
  const edit = state.instructionEdit, file = draftFile();
  if (harnessInsUi.review === 'draft' && (!file || !toolDraftTyped())) harnessInsUi.review = undefined;
  if (!edit || toolDraftTyped()) return;
  if (!file) { state.instructionEdit = undefined; return; }
  if (edit.restoring || (file.hash === edit.hash && file.location === edit.from.location && file.path === edit.from.path)) return;
  const text = ownText(file);
  Object.assign(edit, { from: { ...edit.from, path: file.path, location: file.location, text }, text, hash: file.hash });
};

const additionKey = (home: string, tool: HarnessId) => home + '/' + tool;
export const parkedAdditions = () => [...state.additions.values()].filter(draft => draft.from.home === state.home?.home);

export const parkedFor = (file: InstructionFile) => parkedAdditions().find(draft => [file.tool, ...file.sameFile].includes(draft.tool));

/** Switch the primary editor. A background read never supplies the starting hash of a parked draft. */
export function switchAddition(file?: InstructionFile) {
  const home = state.home!.home;
  const old = state.instructionEdit;
  if (old && typedDraft(old)) {
    if (old.from.home !== home) return;
    state.additions.set(additionKey(home, old.tool), { ...old, addition: true });
  }
  state.instructionEdit = undefined;
  if (file) {
    const parked = parkedFor(file), text = ownText(file);
    state.instructionEdit = parked ?? {
      tool: file.tool, from: { home, path: file.path, location: file.location, text }, hash: file.hash, text, stage: 'edit', addition: true,
    };
    if (parked) state.additions.delete(additionKey(home, parked.tool));
  }
  rerender();
  focusEditor(file ? `ins-text-${state.instructionEdit!.tool}` : ['shared-text', 'base-text', 'base-save'], 'base-head');
}

/** Reads each tool's instruction file into its slot; `readOnly` (the hooks page) skips base recovery and the base read. */
export const loadInstructions = async (readId?: number, readOnly = false): Promise<void> => {
  const reading = readPageData(state.instructions, () => readInstructionsAndBase(readId, true, readOnly));
  rerender();
  const result = await reading;
  if (result === 'dropped') return;
  if (result === 'ready') settleDraft();
  rerender();
};

/** The files again after a save, as an action read them. */
const rereadInstructions = async () => { const files = await readInstructionsAndBase(); if (files) { putPageData(state.instructions, files); settleDraft(); } };

/** Each tool's instruction file, with the base read beside it (state.base, omitted when `readOnly`) and kept hook results staged before strips draw. */
async function readInstructionsAndBase(readId?: number, hooks = false, readOnly = false) {
  const home = state.home?.home, gen = state.instructions.gen;
  const [files, base] = await Promise.all([readOnly ? api().instructions(readId, true) : api().instructions(readId), readOnly ? Promise.resolve(undefined) : api().instructionBase()]);
  if (hooks && files) await loadHookResults(files);
  if (home !== state.home?.home || gen !== state.instructions.gen) return null;
  if (!readOnly) {
    if (base?.problem) {
      if (state.outcome?.act?.id === 'outcome-undo-base' || state.outcome?.act?.id === 'outcome-undo-instruction') state.outcome = undefined;
    }
    // A newer automatic write invalidates the previous save's Undo, even when the window stayed open.
    if (state.base?.revision !== base?.revision && base?.last) {
      if (state.outcome?.act?.id === 'outcome-undo-base' || (state.outcome?.act?.id === 'outcome-undo-instruction' &&
          state.outcome.tool && base.last.recipients.includes(state.outcome.tool))) state.outcome = undefined;
      if (waitingOutcome?.outcome.act?.id === 'outcome-undo-base') waitingOutcome = undefined;
    }
    if (state.home && files && base) {
      state.home.instructionScope = instructionScope(base, files);
      // An explicit save can resolve a conflict before the next file-watch pass.
      if (!hooks && !base.problem && !files.some(f => f.base?.chosen && (f.blocked || f.base.issue || f.base.state === 'edited'))) {
        state.home.instructionStatus = undefined;
      }
    }
    state.base = base ?? undefined;
  }
  return files;
}

/** A checked save of one file: it must still hold what was opened; the replaced text is kept as an earlier version. */
export const saveInstructionText = (file: InstructionFile, own: string) => busy('Saving…', async () => {
  const at = actionPlace(), otherTab = at.page === 'harnesses' && at.tool !== file.tool;
  // A tool that gets the base is edited for its own text; its base block stays as it is in the file. Restoring an earlier version
  // puts the whole file back as it was, base block included; a version put back has its base copy judged again (main process).
  const edit = state.instructionEdit;
  const text = file.base && !edit?.restoring ? withOwn(file.text, own) : own;
  const result = await api().saveInstruction(file.tool, text, edit?.hash ?? file.hash, at.home!, !!edit?.restoring && !edit.takeOut, edit?.from.path ?? file.path, edit?.from.location ?? file.location);
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  await rereadInstructions();
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  const here = atPlace(at), name = fileName(file.path);
  if (result.stopped) {
    const now = state.instructions.data?.find(entry => entry.tool === file.tool);
    const conflict = !!state.instructionEdit && !!now && (now.hash !== state.instructionEdit.hash || now.path !== state.instructionEdit.from.path || now.location !== state.instructionEdit.from.location);
    const stayInReview = conflict || otherTab || !!state.instructionEdit?.restoring;
    // Changed outside: the draft stays, now checked against the file as it is, and the review compares with that.
    if (conflict) {
      Object.assign(state.instructionEdit!, { hash: now.hash, from: { ...state.instructionEdit!.from, path: now.path, location: now.location }, stage: 'review', conflict: true });
      // Taking the block out applies to the file as it is now, so its own text changed outside is kept.
      if (state.instructionEdit!.takeOut) state.instructionEdit!.text = withoutBase(now.text);
    } else if (state.instructionEdit && !stayInReview) state.instructionEdit.stage = 'edit';
    focusEnabled(here ? (stayInReview ? [`ins-save-${file.tool}`, `ins-back-${file.tool}`] : [`ins-text-${file.tool}`, `ins-edit-${file.tool}`]) : []);
    tellAt(at, undefined, conflict ? `${name} changed outside Central Knot. Your draft is kept; review it against the current file.` : result.stopped);
    return;
  }
  state.instructionEdit = undefined;
  if (otherTab || harnessInsUi.review === 'draft') harnessInsUi.review = undefined;
  if (here && otherTab) focusEnabled(['outcome-undo-instruction', `ins-edit-${at.tool}`, 'outcome-dismiss', 'harness-tab-instructions']);
  else if (!here) focusEnabled([]);
  // Undo is one click: the replaced text goes back through the same checked save, which keeps this version in turn.
  const saved = state.instructions.data?.find(entry => entry.tool === file.tool);
  const before = file.exists && result.saved ? file.text : undefined;
  const createdNote = file.exists ? '' : `Central Knot doesn’t delete instruction files you keep; edit it ${otherTab ? `on ${namedTools[file.tool]}’s tab` : 'here'} to change it. `;
  const doneText = result.saved
    ? `${file.exists ? 'Saved' : 'Created'} ${name}. ${createdNote}Start a new ${toolName(file.tool)} session to use the change.${result.problem ? ` ${result.problem}` : ''}`
    : `${name} already said that; nothing was written.`;
  tellAt(at, outcomeAt(at, { item: name, kind: file.exists && result.saved && !otherTab ? 'saved' : undefined, ...(at.page !== 'harnesses' ? { tool: file.tool } : {}),
    text: doneText,
    act: before !== undefined && saved ? { label: 'Undo', id: 'outcome-undo-instruction', run: () => void undoInstruction(saved, before) } : undefined }));
});

/** Puts back the text a save replaced: a checked save against what was just written. */
const undoInstruction = (file: InstructionFile, before: string) => busy('Undoing the save…', async () => {
  const at = actionPlace(), otherTab = at.page === 'harnesses' && at.tool !== file.tool;
  // Like putting back a version: the base copy it held is judged again against the base texts Central Knot kept.
  const result = await api().saveInstruction(file.tool, before, file.hash, at.home!, true, file.path, file.location);
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  await rereadInstructions();
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  focusEnabled(atPlace(at) ? (at.page === 'harnesses' && at.tool ? [`ins-edit-${at.tool}`, `ins-base-go-${at.tool}`, 'harness-tab-instructions'] : [`ins-edit-${file.tool}`]) : []);
  const name = fileName(file.path), shelf = otherTab ? `${namedTools[file.tool]}’s Earlier versions` : 'Earlier versions';
  tellAt(at, result.stopped ? undefined : outcomeAt(at, { item: name, text: `${name} is back as it was before your save. The text you saved is under ${shelf}.` }), result.stopped);
});

/**
 * Focus in an editor once it is drawn (`ids`: a single id or fallback list, such as a text box or a review's Save/Cancel,
 * picking the first enabled match), with its card's head (`headId`, where its actions are) and the box in view: when either is
 * out of sight, the page scrolls the head to its top, and the box, sized to the room under the head (editparts.ts), shows whole.
 * With `caret` (where a click on the text landed) the caret goes there, and the box scrolls within itself to show that line.
 */
export function focusEditor(ids: string | readonly string[], headId: string, caret?: number) {
  const list = typeof ids === 'string' ? [ids] : ids;
  const target = firstEnabled(...list) ?? list.map(id => document.getElementById(id)).find(Boolean) ?? null;
  const head = document.getElementById(headId), page = target?.closest('.scroll')?.getBoundingClientRect();
  if (!target || !head || !page) return;
  target.focus({ preventScroll: true });
  const box = target instanceof HTMLTextAreaElement && caret !== undefined ? target : undefined;
  // How far down the caret's line ends: the height of the text up to it in a one-row box, wrapped lines counted. Measured
  // before the page scrolls, since the box is briefly one row tall.
  let lineEnd = 0;
  if (box) {
    const [text, rows] = [box.value, box.rows];
    Object.assign(box, { value: text.slice(0, caret), rows: 1 });
    lineEnd = box.scrollHeight;
    Object.assign(box, { value: text, rows });
    box.setSelectionRange(caret!, caret!);
  }
  const shows = (element: Element) => { const edges = element.getBoundingClientRect(); return edges.top >= page.top - 1 && edges.bottom <= page.bottom + 1; };
  const review = head.closest('.base-review-card');
  if (!shows(head) || !shows(target) || (review && !shows(review))) scrollIntoBox(review ?? head);
  if (box) box.scrollTop = lineEnd > box.clientHeight ? lineEnd - box.clientHeight / 2 : 0;
}

/** Opens one file in the editor, the caret at `caret` when a click on its text opened it; any earlier result band belongs to
 *  the last task, not this one. */
export function startInstructionEdit(file: InstructionFile, caret?: number) {
  if (parkedFor(file)) { switchAddition(file); return; }
  if (askAboutOpenDraft()) return;
  // A save on another card keeps its Undo there; any other result belongs to the last task.
  if (!(state.outcome?.kind === 'saved' && state.outcome.tool !== file.tool)) state.outcome = undefined;
  if (!openDraft(file, ownText(file), 'edit')) { rerender(); return; }
  rerender();
  focusEditor(`ins-text-${file.tool}`, `ins-head-${file.tool}`, caret);
}

/** Loads an earlier version into the editor; putting it back is an ordinary save, with its diff first. */
export const loadInstructionVersion = (file: InstructionFile, id: string) => askAboutOpenDraft() ? undefined : busy('Reading the earlier version…', async () => {
  focusAfterBusy = `ins-save-${file.tool}`;
  const text = await api().instructionVersion(file.tool, id);
  if (text === undefined) { announce('That version is no longer kept.'); return; }
  if (!openDraft(file, text, 'review', true)) return;
  state.outcome = undefined;
  announce('Review going back to the earlier version, then save to put it back.', true);
}, { readsOnly: true });

/** Saving this base draft would change the base: other text or tools than saved. Blank text with no saved base is nothing yet. */
const differsFromBase = (edit: BaseEdit) => {
  const saved = state.base?.text ?? '';
  if (!edit.text.trim() && !saved.trim()) return false;
  const tools = new Set(state.base?.tools ?? []);
  if (edit.all && state.base?.all) return edit.text !== saved;
  return (edit.all !== undefined && edit.all !== !!state.base?.all) || edit.text !== saved || edit.tools.length !== tools.size || edit.tools.some(tool => !tools.has(tool));
};
/** Whether a file-adoption draft's text differs from what was loaded from its source file (recipient toggles alone stay unedited). */
export const ownEdited = (edit: BaseEdit) => edit.source?.kind === 'own' && (edit.loadedText === undefined || edit.text !== edit.loadedText);
/** Saving this base draft does something: it differs from the base, or it starts somewhere (a tool's text, a copy, a version). */
export const baseSaveDoesSomething = (edit: BaseEdit) => differsFromBase(edit) || !!edit.source;
/** The open base editor holds work someone typed or chose. A review that only shows something stored (an edited copy, an
 *  earlier version, putting the base back, an update, or an unedited file-adoption draft) holds none; a draft a tool wrote
 *  took minutes to get, so it always counts. */
export const baseDraftTyped = () => {
  const edit = state.baseEdit;
  if (!edit) return false;
  if (edit.source?.kind === 'draft') return true;
  if (edit.source?.kind === 'own') return ownEdited(edit);
  return !edit.source && differsFromBase(edit);
};
/** The open tool editor holds typed changes to that tool's own text (a stored version under review holds none). */
export const toolDraftTyped = () => typedDraft(state.instructionEdit);

/** Tell the queued pass on transitions only. Typing itself does not redraw the page. */
let lastDraft = '';
export function reportInstructionDraft() {
  const home = state.home?.home;
  if (!home) return;
  const active = baseDraftTyped() || (toolDraftTyped() && state.instructionEdit?.from.home === home) || parkedAdditions().length > 0;
  const next = home + '/' + active;
  if (next === lastDraft) return;
  lastDraft = next;
  void api()?.instructionDraft?.(home, active);
}
/** Another tool's managed file currently holding a typed draft that blocks `tool`'s Harnesses Instructions tab. */
export function blockingOtherDraft(tool = harnessTabShown() === 'instructions' ? state.harness : undefined): InstructionFile | undefined {
  const file = tool && toolDraftTyped() ? draftFile() : undefined;
  return file && file.tool !== tool ? file : undefined;
}

/**
 * Whether the open editor (a tool's or the base's) holds typed changes. If so, it is asked about (Discard / Keep editing) and the
 * caller starts nothing: drafts are read live, since typing doesn't redraw the page.
 */
function askAboutOpenDraft(): boolean {
  const tool = state.instructionEdit;
  if (tool && draftFile() && toolDraftTyped()) {
    Object.assign(tool, { confirmDiscard: true, stage: 'edit' });
    rerender(); document.getElementById(`ins-keep-${tool.tool}`)?.focus(); return true;
  }
  return askAboutBaseDraft();
}
/** The same question for the base editor alone. */
function askAboutBaseDraft(): boolean {
  const base = state.baseEdit;
  if (!base || !baseDraftTyped()) return false;
  base.confirmDiscard = true;
  rerender();
  scrollIntoBox(document.getElementById('base-head'), 'nearest');
  document.getElementById(base.stage === 'review' ? 'base-review-keep' : 'base-keep')?.focus({ preventScroll: true });
  return true;
}

/** This home only shows its files: saving is off (writeAccess refuses it: preview only, or held by another build). */
export const savingOff = () => (!!state.home && !state.home.sync.access.allowed) || state.instructions.state === 'failed' || !!state.base?.problem;

/** Reviews taking a base block out of a tool's file (a tool no longer on the list); saving it is an ordinary checked save. */
export function startTakeOut(file: InstructionFile) {
  if (askAboutOpenDraft()) return;
  if (!openDraft(file, withoutBase(file.text), 'review', true, true)) { rerender(); return; }
  state.outcome = undefined;
  rerender();
  document.getElementById(`ins-save-${file.tool}`)?.focus();
}

// ---------- Base instructions ----------

const fileOf = (tool: HarnessId) => state.instructions.data?.find(file => file.tool === tool);
/** The files of these tools by name; a name two tools share (Codex's and Pi's AGENTS.md) says whose it is. */
const fileNames = (tools: HarnessId[]) => {
  const name = (tool: HarnessId) => { const file = fileOf(tool); return file ? fileName(file.path) : namedTools[tool]; };
  const shared = (tool: HarnessId) => (state.instructions.data ?? []).some(file => file.tool !== tool && fileName(file.path) === name(tool));
  return andList(tools.map(tool => (shared(tool) ? `${namedTools[tool]}’s ${name(tool)}` : name(tool))));
};

/** What an apply or undo left alone, said after what it did: for an apply, a copy of the base edited there; for an undo, a file
 *  changed since the save. */
function leftText(result: BaseResult, undoing = false) {
  const edited = result.left.filter(entry => entry.why === 'edited').map(entry => entry.tool);
  const failed = result.left.filter(entry => entry.why === 'failed').map(entry => entry.tool);
  const out = result.left.filter(entry => entry.why === 'left-out').map(entry => entry.tool);
  const one = edited.length === 1;
  return [edited.length ? ` ${fileNames(edited)} ${one ? 'was' : 'were'} left as ${one ? 'it is' : 'they are'}: ${undoing ? 'changed there since the save' : `${one ? 'its' : 'their'} copy of the base was edited there`}.` : '',
    failed.length ? ` ${fileNames(failed)} could not be written; nothing in ${failed.length === 1 ? 'it' : 'them'} changed.` : '',
    out.length ? ` ${fileNames(out)} ${out.length === 1 ? 'was' : 'were'} left as ${out.length === 1 ? 'it is' : 'they are'}: a tool left out of Central Knot here reads ${out.length === 1 ? 'it' : 'them'}.` : '',
    result.problem ? ` ${result.problem}` : ''].join('');
}

/** Opens the base in its editor (the caret at `caret` when a click on its text opened it); a clean or restoring tool draft closes, since
 *  only one thing is edited at a time. */
export function startBaseEdit(draft: Omit<BaseEdit, 'hash' | 'stage'> & { stage?: BaseEdit['stage'] }, caret?: number) {
  if (state.baseEdit?.quick && !draft.source) {
    state.baseEdit.quick = false;
    rerender(); focusEditor('base-text', 'base-head'); return;
  }
  if (askAboutOpenDraft()) return;
  if (state.outcome?.kind !== 'saved') state.outcome = undefined;
  if (!toolDraftTyped()) state.instructionEdit = undefined;
  state.draftPick = undefined;
  if (state.page === 'harnesses') harnessInsUi.review = 'base';
  state.baseEdit = { stage: 'edit', all: state.base?.all, revision: state.base?.revision, ...draft, hash: state.base?.hash ?? '' };
  rerender();
  const focus = state.baseEdit.stage === 'edit' ? 'base-text'
    : state.baseEdit.source?.kind === 'own' ? ['base-back', 'base-review-discard']
    : ['base-save', 'base-back'];
  focusEditor(focus, 'base-head', caret);
}

/** Plain reason why a tool's file cannot supply local text to start or replace Shared instructions (shared by refusals and stale notes). */
export function adoptProblemReason(file: InstructionFile | undefined, tool: HarnessId | undefined, problem: NonNullable<ReturnType<typeof adoptSourceProblem>>): string {
  if (!file && tool) return `${namedTools[tool]} is no longer in this home`;
  const name = file ? fileName(file.path) : tool ? namedTools[tool] : 'That file';
  if (problem === 'missing') return `${name} is missing now`;
  if (problem === 'blocked') return `${name} could not be read now`;
  if (problem === 'empty') return `${name} has no local instructions left`;
  return `${name}’s shared section changed outside Central Knot`;
}

/** Starts or replaces Shared instructions from one tool's local instructions via the existing base editor/review flow.
 *  Refuses if the file is unavailable or has a parked local draft; routes open unsaved drafts through `askAboutOpenDraft`,
 *  and preserves restricted tool scope. */
export function startBaseFromFile(file: InstructionFile, tools: HarnessId[]) {
  const problem = adoptSourceProblem(file);
  if (problem) { announce(`${adoptProblemReason(file, file.tool, problem)}. Nothing opened.`); return; }
  if (parkedFor(file)) { announce(`Save or discard your parked ${toolList(readersOfFile(file.tool, file.sameFile))} draft first.`); return; }
  const hasBase = !!state.base?.text.trim();
  const loaded = ownText(file);
  startBaseEdit({
    text: loaded,
    loadedText: loaded,
    tools,
    all: !hasBase && !state.base?.tools.length ? true : !!state.base?.all,
    stage: hasBase ? 'review' : 'edit',
    read: { [file.tool]: file.hash },
    source: { kind: 'own', tool: file.tool },
  });
}

/**
 * After a save stopped because the base or a file changed since the review: the draft is shown again as a review against things
 * as they are now. A draft that only carries something stored follows it: putting the base back or updating writes the base as it
 * is now, using an edited copy uses that copy as it is now (no longer edited there: nothing left to choose, so it closes), and a
 * draft started from a tool's text and not edited since follows that text (or closes without blanking if the file disappeared or
 * became unusable).
 */
function resyncDraft(edit: BaseEdit, why: string): string | undefined {
  Object.assign(edit, { hash: state.base?.hash ?? '', revision: state.base?.revision, stage: 'review', conflict: why });
  const { kind, tool } = edit.source ?? {};
  const file = tool && fileOf(tool);
  if (kind === 'own') {
    const unedited = !ownEdited(edit);
    const problem = adoptSourceProblem(file);
    if (unedited && problem) {
      state.baseEdit = undefined;
      forgetHarnessInsUi();
      return `${adoptProblemReason(file, tool, problem)}, so nothing was saved.`;
    }
    if (unedited && file) {
      edit.text = edit.loadedText = ownText(file);
      if (edit.read) edit.read = { [file.tool]: file.hash };
    } else if (edit.read && file) {
      edit.read = { [file.tool]: file.hash };
    }
  }
  if (state.base && (kind === 'putBack' || kind === 'update')) Object.assign(edit, { text: state.base.text, tools: state.base.tools, all: state.base.all });
  if (kind === 'copy') {
    const held = tool && fileOf(tool)?.base;
    if (held?.state === 'edited' && held.copy?.trim()) edit.text = held.copy;
    else { state.baseEdit = undefined; forgetHarnessInsUi(); }
  }
  return undefined;
}

/** Resting focus fallback ids after a base act finishes without an open review or Undo band. */
const baseRestIds = (at: ActionPlace) => (at.page === 'harnesses' && at.tool ? [`ins-base-go-${at.tool}`, `ins-edit-${at.tool}`, 'harness-tab-instructions']
  : [state.base?.text.trim() ? 'base-edit' : 'base-write']);

/**
 * Saves the base and its tools, then updates every chosen file (INS-03, INS-04). `done` says what was asked for, in the result.
 * Undo puts the base, its tools and every file it wrote back as they were.
 */
export const applyBaseChange = (request: Omit<BaseApply, 'expected'>, done: (written: string) => string, comparison?: BaseView) => busy('Saving shared instructions…', async () => {
  const at = actionPlace();
  const all = state.baseEdit?.all ?? state.base?.all;
  // A comparison explicitly shows the new base alongside the draft. Other saves still check the opening version.
  const opened = comparison ?? state.baseEdit ?? state.base;
  const revision = opened?.revision ?? state.base?.revision;
  const result = await api().applyBase({ ...(revision !== undefined ? { revision, all } : {}), ...request, expected: opened?.hash ?? '' }, at.home!);
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  await rereadInstructions();
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  const here = atPlace(at);
  if (result.stopped) {
    // Changed since the review: the draft stays, now against the base and files as they are, and the review is shown again.
    const note = state.baseEdit && result.changed ? resyncDraft(state.baseEdit, result.stopped) : undefined;
    focusEnabled(here ? (state.baseEdit ? ['base-save', 'base-back'] : baseRestIds(at)) : []);
    tellAt(at, undefined, note ?? result.stopped);
    return;
  }
  state.baseEdit = undefined;
  forgetHarnessInsUi();
  // On Instructions, back to the base card's rows, which now show each file's state; focus goes to the result's Undo.
  if (here && at.page !== 'harnesses') scrollIntoBox(document.getElementById('base-card'));
  focusEnabled(here ? (at.page === 'harnesses' && at.tool ? ['outcome-undo-base', `ins-edit-${at.tool}`, 'outcome-dismiss', 'harness-tab-instructions'] : ['outcome-undo-base']) : []);
  const written = result.written.map(entry => entry.tool);
  const sessions = written.length ? ` Start a new ${written.length === 1 ? `${toolList(written)} session` : 'session in each'} for this to take effect.` : '';
  const created = result.written.filter(entry => entry.before === null).map(entry => entry.tool);
  const undoTitle = `Put the base instructions back as they were${written.length ? `, and ${fileNames(written)} as ${written.length === 1 ? 'it was' : 'they were'}` : ''}${created.length ? ` (${fileNames(created)}, which this save created, goes again)` : ''}`;
  tellAt(at, outcomeAt(at, { text: `${done(written.length ? fileNames(written) : '')}${leftText(result)}${sessions}`,
    act: result.undo ? { label: 'Undo', id: 'outcome-undo-base', title: undoTitle, run: () => void undoBaseChange(result.undo!) } : undefined }));
});

export const recoverShared = (id: string, action: 'undo' | 'keep') => busy('Updating shared instructions…', async () => {
  const at = actionPlace();
  const result = await api().recoverInstruction(at.home!, id, action);
  if (state.home?.home !== at.home) return;
  if (at.page === 'history') {
    setHome(await api().refresh());
    await loadHistory();
  } else await rereadInstructions();
  if (state.home?.home !== at.home) return;
  const what = result.left.length ? 'Some files could not be restored.' : action === 'keep' ? 'Moved the added line to its original file.' : 'Restored the earlier shared instructions.';
  tellAt(at, result.stopped ? undefined : outcomeAt(at, { text: `${what}${leftText(result)} Start a new session to use the change.` }), result.stopped);
  focusEnabled(at.page === 'history' ? ['history-find'] : ['shared-text', 'base-text', 'base-card']);
});

const undoBaseChange = (undo: BaseUndo) => busy('Undoing…', async () => {
  const at = actionPlace();
  // Said for what this undo puts back: the base only if the save changed it (Put back and Update change files alone).
  const baseMoves = undo.text !== state.base?.text || !!undo.list.all !== !!state.base?.all || undo.list.tools.join() !== state.base?.tools.join();
  const result = await api().undoBase(undo, at.home!);
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  await rereadInstructions();
  if (state.home?.home !== at.home) { focusEnabled([]); return; }
  // Focus rests on the originating control on Harnesses, or the base card's own button on Instructions.
  focusEnabled(atPlace(at) ? baseRestIds(at) : []);
  if (result.stopped) { tellAt(at, undefined, result.stopped); return; }
  const back = result.written.map(entry => entry.tool);
  if (!baseMoves && !back.length) { tellAt(at, outcomeAt(at, { text: `Nothing was undone.${leftText(result, true)}` })); return; }
  const what = baseMoves ? `The base instructions are back as they were${back.length ? `, and so ${back.length === 1 ? 'is' : 'are'} ${fileNames(back)}` : ''}`
    : `${fileNames(back)} ${back.length === 1 ? 'is' : 'are'} back as ${back.length === 1 ? 'it was' : 'they were'}`;
  const shelves = [...(baseMoves ? ['the Base instructions card'] : []), ...back.map(tool => `${namedTools[tool]}’s card`)];
  const kept = at.page === 'harnesses' ? (at.tool && back.includes(at.tool) ? ' The replaced text is under Earlier versions.' : '')
    : ` What the undo replaced is under Earlier versions on ${andList(shelves)}.`;
  tellAt(at, outcomeAt(at, { text: `${what}.${leftText(result, true)}${kept}` }));
});

/** Loads an earlier base into the editor, at the review: going back is an ordinary save. */
export const loadBaseVersion = (id: string) => askAboutOpenDraft() ? undefined : busy('Reading the earlier version…', async () => {
  focusAfterBusy = 'base-save';
  const text = await api().instructionVersion('base', id);
  if (text === undefined) { announce('That version is no longer kept.'); return; }
  state.outcome = undefined;
  if (!toolDraftTyped()) state.instructionEdit = undefined;
  state.baseEdit = { text, all: state.base?.all, revision: state.base?.revision, hash: state.base?.hash ?? '', tools: state.base?.tools ?? [], stage: 'review', source: { kind: 'version' } };
  announce('Review going back to the earlier base instructions, then save to put them back.', true);
}, { readsOnly: true });

// ---------- A draft of the base, written by one of the person's tools (INS-06) ----------

/** The files a tool's draft sorts: those with instructions of their own whose copy of the base wasn't edited there (the same
 *  ones draftbase.ts gives the tool). */
export const draftable = () => (state.instructions.data ?? []).filter(file => ownText(file).trim() && file.base?.state !== 'edited');

/** What a draft was written or loaded from that holds something else now (files by tool, gone file-adoption source, and the base itself). */
export const draftStale = (edit: BaseEdit) => {
  const files = state.instructions.data ?? [];
  return {
    files: files.filter(file => edit.read?.[file.tool] !== undefined && (edit.read[file.tool] !== file.hash || (edit.source?.kind === 'own' && !!adoptSourceProblem(file)))),
    gone: edit.source?.kind === 'own' ? Object.keys(edit.read ?? {}).filter((tool): tool is HarnessId => !files.some(file => file.tool === tool)) : [],
    base: edit.readBase !== undefined && edit.readBase !== (state.base?.hash ?? ''),
  };
};
/** Whether a tool-written or unedited file-adopted base draft is stale because its source file or base changed since. */
export const baseDraftStale = (edit = state.baseEdit) => {
  if (!edit) return false;
  if (ownEdited(edit)) return false;
  const stale = draftStale(edit);
  return stale.files.length > 0 || stale.gone.length > 0 || stale.base;
};

/** Opens the panel that sets up a draft, with the prompt main would send now; nothing runs yet. An editor holding typed work is
 *  asked about first. */
export function openDraftPick() {
  if (askAboutOpenDraft()) return;
  if (!toolDraftTyped()) state.instructionEdit = undefined;
  state.baseEdit = undefined;
  void busy('Reading the instruction files…', async () => {
    const now = await api().draftPrompt(state.home!.home);
    if ('stopped' in now) { announce(now.stopped); return; }
    state.draftPick = { tool: state.base!.drafters[0], model: '', prompt: now.prompt };
  }, { readsOnly: true }).then(() => {
    // Focus on Start, placed at the window's foot every time: above it the panel, and over the panel the base's text, still there.
    const start = document.getElementById('base-draft-start');
    start?.focus({ preventScroll: true });
    start?.scrollIntoView({ block: 'end' });
  });
}
export function closeDraftPick() {
  state.draftPick = undefined;
  rerender();
  document.getElementById('base-draft')?.focus();
}

/**
 * Has the panel's tool write a draft of the base from every tool's instructions, on the model typed, sent the prompt the panel
 * shows; then opens the draft as a review: saving it there sets the base and updates each file in one step. Nothing is written
 * before that. Anything short of a draft leaves the panel as it was, saying why: a failure in the tool's own words, so another
 * tool or model can be tried, or (the files changed since the prompt was shown) the prompt as it would be sent now.
 */
export const startDraft = () => {
  // One thing is edited at a time: typed work in a tool's editor is asked about first, and a clean or restoring one closes.
  if (askAboutOpenDraft()) return;
  if (!toolDraftTyped()) state.instructionEdit = undefined;
  const pick = state.draftPick!;
  const tool = pick.tool;
  state.drafting = tool;
  pick.problem = undefined;
  return busy(`${namedTools[tool]} is writing a draft of the base instructions…`, async () => {
    try {
      const result = await api().draftBase(tool, state.home!.home, pick.model, pick.prompt);
      await rereadInstructions();
      // A failure is read where it is said; after Stop, focus is back on Start.
      const none = (why: string, problem = true) => { if (problem) pick.problem = why; focusAfterBusy = problem ? 'base-draft-problem' : 'base-draft-start'; announce(why); };
      if (result.promptNow !== undefined) {
        pick.prompt = result.promptNow;
        none('The instruction files changed after this prompt was shown, so nothing was sent. The prompt below is as it would be sent now: Start sends it.');
        return;
      }
      const draft = result.draft;
      if (!draft) { none(result.cancelled ? 'Stopped. No draft was written, and nothing was changed.' : result.stopped ?? 'No draft was written.', !result.cancelled); return; }
      // Written from the files as they were when it started: saving it over one that changed since would lose what is new there.
      const files = state.instructions.data ?? [];
      const changed = files.filter(file => draft.read[file.tool] !== undefined && draft.read[file.tool] !== file.hash).map(file => file.tool);
      const base = state.base;
      if (changed.length || draft.baseHash !== (base?.hash ?? '')) {
        // The prompt below is read again, so the next Start sends the files as they are now.
        const now = await api().draftPrompt(state.home!.home);
        if ('prompt' in now) pick.prompt = now.prompt;
        none(`${changed.length ? `${fileNames(changed)} changed` : 'The base instructions changed'} while the draft was being written, so the draft was dropped. Nothing was changed. ${'prompt' in now ? 'The prompt below is as it would be sent now: Start sends it.' : now.stopped}`);
        return;
      }
      // Every tool gets a first base, as when one is written by hand; a later draft respects the standing scope.
      const absent = (base?.tools ?? []).filter(listed => !files.some(file => file.tool === listed));
      const tools = base?.text.trim() ? [...absent, ...files.map(file => file.tool).filter(each => base.all || base.tools.includes(each))] : files.map(file => file.tool);
      state.draftPick = undefined;
      state.baseEdit = { text: draft.base, all: base?.all, revision: base?.revision, hash: base?.hash ?? '', tools, stage: 'review', source: { kind: 'draft', tool }, own: draft.own, read: draft.read, readBase: draft.baseHash };
      focusAfterBusy = 'base-save';
      announce(`${namedTools[tool]} wrote a draft. Review it, then save to update the files.`, true);
    } finally { state.drafting = undefined; }
    // Focus is on Save, at the foot of the review; the page shows the draft from its top, where reading it starts.
  }, { readsOnly: true }).then(() => { if (state.baseEdit?.source?.kind === 'draft') scrollIntoBox(document.getElementById('base-card')); });
};

/** Stops the draft being written; its request then answers that it was cancelled. */
export const stopDraft = () => void api().cancelDraft();

// ---------- Sync switch and background changes ----------

export const setSync = (on: boolean) => busy(on ? 'Turning Sync on…' : 'Turning Sync off…', async () => {
  const view = await api().setSync(on);
  setHome(view);
  if (state.page === 'history') await loadHistory();
  announce(on ? 'Automatic sync on.' : 'Automatic sync off.', true);
});

/** The Undo's hover on a band after a switch-on: what it does, with no count (a later pass adds more, and the Undo takes those back too). */
const undoEverything = `Turns off the ‘${autoAddName}’ setting. Also takes back the items the setting added, except any changed since.`;

/**
 * What Add found items automatically did once switched on, from History: how many items the switch-on entry `event` (everything.ts
 * setSyncEverything's id) added so far (historyactions.ts everythingPlan), and History's own Undo of it (everythingAction). None
 * where the open home is no longer `home`, or History has no such entry.
 */
export async function everythingSwitchedOn(event: string | undefined, home: string): Promise<{ added: number; undo?: Outcome['act'] }> {
  if (!event || state.home?.home !== home) return { added: 0 };
  await putHistory().catch(() => undefined);
  const events = state.history.data, entry = events?.find(each => each.id === event);
  if (!entry || !events || !state.home) return { added: 0 };
  const about = entriesNow(state.home), offer = everythingAction(entry, events, about);
  const undo = offer && { label: offer.label, id: 'outcome-undo', title: undoEverything, run: () => { if (state.home?.home === home) void restoreEvent(event); } };
  return { added: everythingPlan(entry, events, about).added, undo };
}

/**
 * Add found items automatically, the open home's standing rule, on or off: Settings' switch, first setup's Yes (`answering`: refused once
 * the home has an answer, everything.ts setSyncEverything) and the band after its No. Turned on, main's next pass adds what is
 * found now: at once with Automatic sync on, at Sync once (or once it is turned on) with it off. One band says it, on the page
 * clicked on: what it added, or when it will add (with Sync once, the Overview's own then unsaid: overview.ts needsYou), and the
 * switch-on's Undo (everythingSwitchedOn). Answers why not, if it couldn't be set. Turned on from the Overview with Automatic
 * sync on, where found items wait for a choice of copy, the walkthrough opens under that band, at its first, in the same draw
 * (firstsetup.ts beginWalk), and the focus goes to it unless the person left the page meanwhile (firstsetup.ts focusWalk).
 */
export async function switchSyncEverything(on: boolean, answering = false) {
  const visit = state.visit;
  let opened = false;
  await busy(on ? `Turning on ‘${autoAddName}’…` : `Turning off ‘${autoAddName}’…`, async page => {
    const home = state.home!.home;
    const set = await api().setSyncEverything(on, home, answering);
    if (set.view) setHome(set.view);
    if (set.stopped) {
      announce(`The ‘${autoAddName}’ setting stayed as it was. ${set.stopped}`);
      return;
    }
    if (!on) {
      announce(`The ‘${autoAddName}’ setting is off. New items found in tools wait for Add.`, true);
      return;
    }
    const { added, undo } = await everythingSwitchedOn(set.event, home), syncOn = !!state.home?.syncOn;
    const text = !syncOn ? `The ‘${autoAddName}’ setting is on. Nothing is added until you press Sync once or turn on Automatic sync.`
      : `The ‘${autoAddName}’ setting is on.${added ? ` Added ${plural(added, 'item')}.` : ''}`;
    const once = { label: 'Sync once', id: 'outcome-sync-once', title: 'Add what is found now; Automatic sync stays off', run: () => void syncNow() };
    tellWritten({ page, band: true, settingsBand: true, ...(undo && set.event ? { everythingUndo: set.event } : {}), text, ...(syncOn ? { act: undo } : { act: once, next: undo }) }, syncOn ? set.reloads : [], !!set.event);
    if (syncOn && page === 'overview' && state.page === 'overview' && state.home?.home === home) opened = beginWalk(state.home);
  });
  if (opened && state.page === 'overview' && state.visit === visit) focusWalk();
}

let menuSyncHome: string | undefined;
export async function syncNow(home = state.home?.home) {
  if (acting() || !home) return;
  menuSyncHome = undefined;
  if (home !== state.home?.home) { announce('The open home changed before Sync once could run.'); return; }
  await busy('Syncing…', async page => {
    const result = await api().syncNow(home).finally(() => { menuSyncHome = undefined; });
    if (!result) return;
    setHome(result.view);
    if (state.page === 'history') await loadHistory();
    // A new result: no click's reasons from before stay under it.
    keepOwn([]);
    tellWritten({ page, band: true, history: result.history, text: result.text, reasons: result.reasons, warn: result.warn }, result.reloads, result.did !== false);
  });
}
api().onSyncRequest(() => { if (acting()) menuSyncHome = state.home?.home; else void syncNow(); });

/** A background read is running, or one arrived while the page was acting and runs when it is done (afterActing). */
let refreshing = false;
let refreshOwed = false;
/** A background reply that landed while the page acted. The next view of its home takes it in (setHome). */
let setAside: HomeView | undefined;
/** A menu-bar profile switch that arrived while the page acted or refreshed, applied once that ends (drainOwedRefresh). */
let pendingSwitch: ProfileSwitchResult | undefined;
/** An in-flight readHomeOnce call, shared by callers that await the same read (clicklist.ts, matrix.ts showRow); resolves whether a view returned. */
let homeRead: Promise<boolean> | undefined;
/** Whether the home waits to be read (or is being read) for a run of clicks or a plugin's click (oweHomeRead, readHomeOnce). */
export const homeReadOwed = () => refreshOwed || !!homeRead;
/** A plugin's click changed what the item lists show: the home is read once at the run's end (clicklist.ts), not after each click. */
export const oweHomeRead = () => { refreshOwed = true; };
/**
 * The home read again by a Plugins action before it ends (pluginstate.ts readAgain), at a run of clicks' end (clicklist.ts),
 * or by a link to a row not in this read yet (matrix.ts showRow): stands for a background refresh owed meanwhile, and shares
 * an in-flight read so two callers run one IPC. Resolves true when a fresh view returned.
 */
export function readHomeOnce(): Promise<boolean> {
  if (homeRead) return homeRead;
  refreshOwed = false;
  const reading = api().refresh().catch(() => null).then(view => {
    if (homeRead === reading) homeRead = undefined;
    setHome(view);
    return !!view;
  });
  return (homeRead = reading);
}
// The Settings… menu item (and any later page the main process asks for) opens that page.
const isPage = (page: string): page is Page => (pages as readonly string[]).includes(page);
api().onNavigate(page => {
  // "Check for Updates…" opens Settings on its Updates row and checks from there, so the result is announced and Check now has the focus.
  if (page === 'settings/updates') { showPage('settings'); document.getElementById('setting-updates')?.scrollIntoView({ block: 'nearest' }); void checkNow(true); }
  else if (isPage(page)) showPage(page);
});
// Settings changed by a menu, a dialog or the system: main says so after every save and whenever the window comes back, and an
// open Settings or History page reads them again, so it never shows (or writes back) a value that is no longer the saved one.
api().onSettingsChanged(() => { readHistoryDays(); if (state.page === 'settings' || state.page === 'history') void loadSettings(); });
/** History's days as Settings saved them, read at launch and at each settings change, before any Delete says them; drawn again when they change. */
function readHistoryDays() {
  void api().getSettings().then(settings => {
    if (!settings?.historyDays || state.historyDays === settings.historyDays) return;
    state.historyDays = settings.historyDays;
    rerender();
  }, () => undefined);
}
readHistoryDays();
/** Applies a keeper state to the open home unless a newer `seq` has already landed; forgets stale refusals on clean change. */
function applySessionCosts(next: SessionCostsView): void {
  if (!state.home || next.home !== state.home.home) return;
  if ((state.home.sessionCosts?.seq ?? -1) > (next.seq ?? 0)) return;
  const changed = state.home.sessionCosts?.on !== next.on;
  state.home.sessionCosts = next;
  if (next.on || (changed && !next.refused)) state.keepProblem = undefined;
}
/** Whether a session-cost keeping change (Start, Stop or Settings toggle) is currently being carried out. */
let keepBusy = false;
export const keepingBusy = (): boolean => keepBusy;
/** Turns session-cost keeping on or off for the open home, updating its view and announcing once when it changed. */
export async function switchSessionCosts(on: boolean): Promise<string | undefined> {
  const home = state.home?.home;
  if (!home || keepBusy) return undefined;
  const wasOn = !!state.home?.sessionCosts?.on;
  keepBusy = true;
  rerender();
  try {
    const view = await api().setKeepSessionCosts(home, on);
    if (state.home?.home !== home) return undefined;
    applySessionCosts(view);
    if (view.refused) return view.refused;
    if (view.on !== wasOn) announce(on ? 'Keeping session costs for this home.' : 'Stopped keeping session costs for this home.');
    return undefined;
  } finally {
    keepBusy = false;
    rerender();
  }
}
api().onSessionCostsChanged(next => {
  applySessionCosts(next);
  if (state.home?.sessionCosts === next) keeperNews(next);
  if (state.page === 'sessions' || state.page === 'settings') rerender();
});

// A background pass may change what differs from the git repo too: its page and sidebar count read again soon (no fetch).
// The Sources page reads its view again too: a read by itself (the daily check) changes what each name there is to the library.
function syncFollowUps() { loadRepoSoon(); if (state.page === 'sources') void loadSources(); }
// A completed sign-in or plugin action can arrive after opening the activity feed. Read just the log.
api().onActivity?.(home => { if (state.home?.home === home && state.page === 'history') void loadHistory(); });
api().onSyncChanged(() => { syncFollowUps(); void backgroundRefresh(); });
api().onSaid(text => announce(text));

/** Each kind's sync notices in a view: what changed on its own, with its History event. */
const noticesByKind = (view: HomeView): [PageKind, SyncNotice[]][] => [['skills', view.skills.notices], ['mcp', view.mcp.notices], ['agents', view.agents.notices]];

/**
 * A sync notice not seen yet (matrix.ts noticeUnseen) stays in the next read of the same home until it is seen, dismissed or
 * folded into History by a newer one: main says each notice once, and a pass's own writes (a settings file it wrote) bring a read
 * with none right after the one that had them, so a page opened a moment later still tells what Add found items automatically, or an
 * edit, did. One the read brings a later save's notice of the same item for is superseded (matrix.ts supersedes): its save is in History.
 * Also keeps the open home's newer `sessionCosts` when an older home read carries a lower `types.ts SessionCostsView.seq` (same rule as `applySessionCosts`).
 */
function keepUnshown(was: HomeView | undefined, view: HomeView): HomeView {
  if (!was || was.home !== view.home) return view;
  const kept = (kind: PageKind) => {
    const now = view[kind].notices, known = new Set(now.map(notice => notice.history));
    const unshown = was[kind].notices.filter(notice => !known.has(notice.history) && noticeUnseen(notice.history) && !now.some(newer => supersedes(newer, notice)));
    return unshown.length ? { ...view[kind], notices: [...unshown, ...now] } : view[kind];
  };
  const sessionCosts = was.sessionCosts && (!view.sessionCosts || (view.sessionCosts.seq ?? 0) < (was.sessionCosts.seq ?? 0)) ? was.sessionCosts : view.sessionCosts;
  // A look-only response has no instruction pass, even if the last pass found a conflict.
  const instructions = view.instructionSeen === undefined ? {
    instructionSeen: was.instructionSeen, instructionStatus: was.instructionStatus, instructionScope: was.instructionScope,
  } : {};
  return { ...view, ...instructions, skills: kept('skills'), mcp: kept('mcp'), agents: kept('agents'), sessionCosts };
}

/**
 * A background pass changed something: read again quietly, keeping drafts. While the page acts (acting) it waits, and runs
 * when that ends, so a change (a tool appearing, say) is never lost; an action that starts while the read is on its way goes
 * first, and the read runs again after it. What the status bar says stays, unless the view brings a notice
 * the page didn't have: then that is the news.
 */
async function backgroundRefresh() {
  if (!state.home) return;
  if (acting() || refreshing) { refreshOwed = true; return; }
  refreshing = true;
  try {
    const view = await api().refresh();
    if (acting()) {
      refreshOwed = true;
      if (view) setAside = withSetAside(setAside, view);
      return;
    }
    if (!view) return;
    // A tool appeared or went away: the page leaves a kind no longer here and reads its own data again (setHome).
    setHome(view, { background: true });
    // While Settings holds a switch-on Undo band, keep History current so take-in lines know what Undo still takes back.
    if (state.page === 'settings' && state.outcome?.page === 'settings' && state.outcome.everythingUndo) await putHistory().catch(() => undefined);
    rerender();
  } finally {
    refreshing = false;
    drainOwedRefresh();
  }
}

/** Fresh background notices already taken. An action finishes saying its own result before the status bar announces these. */
const backgroundNews: { kind: PageKind; notice: SyncNotice }[] = [];
function takeBackgroundNews(view: HomeView) {
  const known = new Set(state.home ? noticesByKind(state.home).flatMap(([, notices]) => notices.map(notice => notice.history)) : []);
  for (const [kind, notices] of noticesByKind(view)) {
    for (const notice of notices) if (!known.has(notice.history)) backgroundNews.push({ kind, notice });
  }
}

/** Says fresh background news in the status bar. A result on show keeps the header's lines: the news is counted beside it (matrix.ts headerNotices). */
function sayBackgroundNews() {
  const news = backgroundNews.splice(0).filter(({ notice }) => !state.dismissed.has(notice.history));
  if (!news.length) return;
  // Each item once, its kind named where another kind's news has its name (words.ts rowNames).
  const items = [...new Set(rowNames(news.flatMap(({ kind, notice }) => noticeNames(notice).map(name => ({ kind, name })))))];
  // Heard alone once the header has drawn each notice (seen), shown in the status bar until then (paintStatusMessage).
  announce(`Sync changed ${andList(items)}.`, true, undefined, news.map(({ notice }) => notice.history));
}

/** A background refresh or menu-bar switch asked for while the page acted or while another ran: run it now, once, if nothing is running. */
function drainOwedRefresh() {
  if (acting() || refreshing) return;
  if (pendingSwitch) { const next = pendingSwitch; pendingSwitch = undefined; void applyMenuSwitch(next); return; }
  if (!refreshOwed) return;
  refreshOwed = false;
  void backgroundRefresh();
}

// ---------- Profiles ----------

/** The Profiles page's state: which profile is open, and what it is doing with it. */
export const profileState = {
  /** The profile open, by id; unset shows the first one in use, else the first. */
  open: undefined as string | undefined,
  /** The profile whose Delete is asking to be confirmed. */
  confirmDelete: undefined as string | undefined,
  /** The profile whose name is being edited. */
  renaming: undefined as string | undefined,
  /** The name as typed while renaming, kept across redraws. */
  draft: undefined as string | undefined,
  /** Pinned row ids while the Profiles page's Changes view is open, so the list holds still while it is open (`live`, a changed profile's, follows the live plan: profilespage.ts syncPin). */
  changes: undefined as { home: string; profileId: string; on: string[]; still: string[]; off: string[]; retooled: string[]; live?: boolean } | undefined,
  /** Profile id opened via the status bar menu's `See changes…`, clearing its Changes pin when leaving Profiles. */
  fromMenu: undefined as string | undefined,
};

/**
 * What a switch or its Undo did, as its band says it: what it turned On and Off (a switch's in its own words, `did`: profileplan.ts
 * switchDid, those that still load counted apart; and each plugin it turned on or off whole in Claude Code: `whole`, profileplan.ts
 * wholeSaid), and what could not change.
 */
function turnedOutcome(page: Page, lead: string, turned: NonNullable<ApplyResult['switched']> & Pick<ProfileSwitchResult, 'settingsChanged'>, results: DestinationResult[], reloads: readonly ReloadChange[],
  { act, did, whole = '', kept = '' }: { act?: Outcome['act']; did?: string; whole?: string; kept?: string } = {}) {
  const leftSaid = `${turned.left.length ? ` ${andList(turned.left)} ${turned.left.length === 1 ? 'is' : 'are'} not as it asked: History says why.` : ''}${(turned.settingsChanged ?? []).map(said => ` ${said}`).join('')}`;
  // An Undo's plugin copies changed since the switch (profiles.ts undoSwitch), left as they are.
  const sinceSaid = turned.since?.length ? ` Left as ${turned.since.length === 1 ? 'it is' : 'they are'}: ${turned.since.join('; ')}.` : '';
  const notDone = results.length ? ` ${results.slice(0, 2).map(entry => entry.message).join(' ')}${results.length > 2 ? ' …' : ''}` : '';
  const warn = results.length > 0 || turned.left.length > 0 || !!turned.since?.length;
  tellWritten({ page, band: true, text: `${lead}: ${(did ?? changeWords(turned, turned.plugins ?? { on: 0, off: 0 }, 'did')) || 'nothing changed'}.${whole}${kept}${leftSaid}${sinceSaid}${notDone}`, warn, act }, reloads, false);
}

/**
 * What a switch did, from its settled entry and the view after it already in state.home: its counts, those it turned off that still
 * load counted apart and named (profileplan.ts switchDid), each plugin it turned on or off whole in Claude Code (profileplan.ts
 * wholeSaid), and Undo switch only where History would offer it (profileplan.ts undoOffered).
 */
const switchOutcome = (result: ProfileSwitchResult, page: Page, apply = !!result.profile?.applied) => {
  const applied = apply || !!result.profile?.applied;
  turnedOutcome(page, applied ? `Applied profile ${result.name}` : `Switched to ${result.name}`, { ...result, plugins: wholeCounts({ steps: result.profile?.wholeSteps }) }, result.results, result.reloads, {
    did: result.profile && state.home ? switchDid(result.profile, state.home) : undefined, whole: result.profile && state.home ? wholeSaid(result.profile, state.home) : '',
    act: result.event && state.home && undoOffered(result, state.home)
      ? { label: applied ? 'Undo' : 'Undo switch', id: 'outcome-undo',
        title: applied ? 'Turns back each item this Apply changed, unless something changed it since.' : 'Turn back each item this switch changed, where it is still as the switch left it',
        run: () => void restoreEvent(result.event!) } : undefined });
};

/** Switches to or applies a profile. The band says what changed, with Undo where History offers it; the menu bar follows. */
export const switchToProfile = (id: string, apply = false) => busy(apply ? 'Applying profile…' : 'Switching profile…', async page => {
  const result = await api().switchProfile(id, state.home!.home, apply);
  if (result.view) setHome(result.view);
  if (result.stopped) { announce(result.stopped); return; }
  profileState.changes = undefined;
  profileState.fromMenu = undefined;
  switchOutcome(result, page, apply);
  if (state.page === 'history') await putHistory();
});
// A switch from the menu bar: its fresh view and result land together so switchOutcome asks undoOffered against the post-switch home, waiting while busy like backgroundRefresh.
async function applyMenuSwitch(result: ProfileSwitchResult) {
  if (!state.home || (result.view && result.view.home !== state.home.home)) return;
  if (acting() || refreshing) { pendingSwitch = pendingSwitch ? { ...result, ...(pendingSwitch.view && result.view ? { view: withSetAside(pendingSwitch.view, result.view) } : {}), reloads: [...pendingSwitch.reloads, ...result.reloads] } : result; return; }
  refreshing = true;
  try {
    if (result.view) setHome(result.view, { background: true, sayNews: false });
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    switchOutcome(result, state.page);
    sayBackgroundNews();
    // History lists the new switch at once when it is the page open (it reads History only when opened).
    if (state.page === 'history') await putHistory();
    syncFollowUps();
    rerender();
  } finally { refreshing = false; drainOwedRefresh(); }
}
api().onProfileSwitched(result => void applyMenuSwitch(result));

/**
 * Saves a profile: only the fields given change. A new or restored profile opens (a new one with its name field ready to type); an
 * edit leaves the page where it is. `band` shows `said` on the page it was started on; a save that ends the profile's use or fills in
 * older profiles' tools says how it takes effect in the status bar (no band: the box shows the change); any other is quiet.
 */
export const saveProfileDef = (profile: ProfileEdit, said?: string, band = false) => busy('Saving profile…', async page => {
  const wasInUse = !!profile.id && profileNowIn(state.home!).inUse.some(each => each.id === profile.id);
  const result = await api().saveProfile(profile, state.home!.home);
  if (result.profiles) state.home = { ...state.home!, profiles: result.profiles };
  if (result.problem) { announce(result.problem); return; }
  if (result.id && (!profile.id || profile.restore || !profileState.open || !state.home!.profiles.profiles.some(each => each.id === profileState.open))) profileState.open = result.id;
  if (result.id && !profile.id) profileState.renaming = result.id;
  const saved = state.home!.profiles.profiles.find(each => each.id === (result.id ?? profile.id));
  const after = profileNowIn(state.home!), afterInUse = !!saved && after.inUse.some(each => each.id === saved.id);
  const afterChanged = !!saved && after.changed?.id === saved.id;
  const mode = !saved ? 'other' : afterInUse ? 'in-use' : afterChanged ? (switchOfferedIn(state.home!, saved) ? 'apply' : 'in-use') : wasInUse && !switchOfferedIn(state.home!, saved) ? 'in-use' : 'other';
  if (band && said) tell({ page, band: true, text: said }, '', { checkProfile: false });
  else if (result.filled || (wasInUse && !afterInUse && !said)) announce(saved ? saveProfileWords(saved.name, mode, !!result.filled) : 'Profile saved.');
  else announce(said ?? (saved ? saveProfileWords(saved.name, mode) : 'Profile saved.'), true);
});

/** Deletes a profile's definition; one click on Undo saves it again. */
export const deleteProfileDef = (id: string) => busy('Deleting profile…', async () => {
  const gone = state.home!.profiles.profiles.find(profile => profile.id === id);
  const result = await api().deleteProfile(id, state.home!.home);
  if (result.profiles) state.home = { ...state.home!, profiles: result.profiles };
  profileState.confirmDelete = undefined;
  if (result.problem || !gone) { announce(result.problem ?? 'That profile is gone.'); return; }
  profileState.open = undefined;
  profileState.fromMenu = undefined;
  tell({ page: 'profiles', item: gone.name, text: `Deleted the profile ${gone.name}. No item changed.`,
    act: { label: 'Undo', id: 'outcome-undo-delete-profile', title: `Make ${gone.name} again, with the same items`, run: () => void saveProfileDef({ ...gone, restore: true }, `${gone.name} is back.`) } }, '', { checkProfile: false });
});
