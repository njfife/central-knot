// Plugins: the page's state and actions. Marketplaces, what the last run did, and where the person is browsing all live
// here, apart from the other features; app.ts only routes to it and resets it when the home changes.
// Clicks go by one of two routes: a single switch or tool box joins the page's click list through turnPlugin (main records first,
// marketplaces.ts turn); Update, Update all, an installed item's switch, Use the plugin's (usePlugins, whose Undo is a turn's), bulk
// Select turns (turnPluginsBulk) and their Undo (undoTurns / applyPluginOps) run sequentially under app.ts busy. Both set
// market.lastRun, for the place they were made in (pluginsResultPlace), which the window's header says with one Undo
// (pluginspage.ts pluginsResult), or on the hooks page and Instructions a band (pluginspage.ts runBand); a newer result said there in its place lets it go (overRun).
// Which clicks wait their turn and which lock, in one place:
// - A switch or a tool's box joins the page's one list of clicks (clicklist.ts, which the item lists' switches join too) as a
//   PluginClick, sent to main one click at a time, in the order clicked (runClick); its run is decided there as an item's is
//   (clicklist.ts runAt), the run's clicks are the list's (market.clicks), and each row says its own click's state (pluginparts.ts
//   clickNote). That plugin's switch and boxes stay off from its click until
//   the view is read back after it (pluginBusy); every other plugin's switch, and the rest of the app, stay usable meanwhile. The
//   home is read once, when its run ends (app.ts oweHomeRead). Its one Undo is its last click's.
// - Every other action here runs under app.ts busy, and is off while the page acts (app.ts acting: busy, or a run of clicks,
//   which also says why), so a click on one lands on a disabled control and is dropped, never run twice. A switch is off under
//   busy too.
// - A tool's line on a plugin's item in the Library or on a tool's tab (pluginline.ts) makes a tool's box's own turn (Install the plugin, Put its
//   items here or Put only <item> here, Turn the plugin on or off, or its Uninstall…): turnFromLine joins the page's one list as a run of its own; its line says it waits and runs
//   (lineBusy), and its result, with the turn's Undo (undoLine), is a LineResult (its one lifetime is there), on its line or, when
//   that isn't on screen, where it was pressed (LineClick at): the Library's header, a tool's tab's, or Profiles' band, whose Turn on
//   <plugin> in <Tool> is the line's Turn the plugin on (profilespage.ts turnOnControl). It sets no market.lastRun: the Plugins
//   page's own result is its own clicks'. An act on a plugin from any page retires that plugin's earlier results and Undo (retire).
// - Library Find's uninstalled catalog hit (matrix.ts catalogRow) evaluates whole-plugin Install/Add via catalogInstallState
//   (pluginstatus.ts catalogInstallPlan) and runs installCatalogPlugin / undoCatalogInstall sequentially under app.ts busy,
//   reusing readAgain and publishing a Library header Outcome with Undo (setting no market.lastRun).
// Steps that run by themselves (pluginupdates.ts) take their turn with the page's in main's one queue.
// The marketplaces list's single open inline parts fold lives on `market.fold` (`PluginFold`), checked and cleared in one place
// (`activeFold`) across visit/page/marketplace/tab/row changes, toggled by `togglePluginFold`, and read through `readPluginDetail`
// and `hasCurrentDetail`.
import { acting, actionPlace, firstEnabled, focusEnabled, hasOrWaitsFocus, harnessTabShown, noteMove, outcomeAt, outcomeOnPage, passFocus, showPage, announce, busy, focusWhenDone, oweHomeRead, pinnedRows, profileUseLine, profilesBefore, readHomeOnce, rerender, saidInStatusBar, setHome, state as app, tell, tellAt, toolWays, whyKindReadOnly, withReloads, type Outcome, type Page, type ProfilesBefore } from './app.ts';
import { atPlace, type ActionPlace } from './app.ts';
import { scrollIntoBox, stickyTopClear } from './dom.ts';
import { pluginReloads, reloadAdvice, settleReloads, type ReloadAdvice, type ReloadChange, type ReloadItem } from './reload.ts';
import { clickList, drop, endRun, join, runAt, type Turn } from './clicklist.ts';
import { pin, placeIn } from './itemrow.ts';
import { wantedIn, type ItemKind } from './library.ts';
import { failPageData, pageData, putPageData, readPageData, resetPageData } from './pagedata.ts';
import { plural } from './model.ts';
import { consequentialRun, noUndoNote, notUndone, restoredVersion, resultLines, forSource, pluginKey, resultSentence, reverse, runPlan, shortOf, staleMarketplaceNotes, stoppedTool, succeeded, undoTitle, unreachedOps, type LastRun, type PlanApi, type OnlyRun, type PluginDone, type PluginOp, type PluginTurnUndo, type ResultLine, type RunPlace } from './pluginplan.ts';
import { FIND_FROM, ONLY_INSTRUCTIONS, bulkPluginCheck, catalogInstallPlan, categoriesOf, copiesToCompare, foundIn, installedFrom, letInTargets, marketTitle, matches, pageOfPart, pluginOnlyInstructions, pluginPlace, recordUnread, reviewOf, samePart, type CatalogInstallPlan } from './pluginstatus.ts';
import { lineBoxIn, listingIn, pluginLineFacts, pluginTargetKey, type PluginLineFact, type PluginTarget } from './pluginresolve.ts';
import { turnTail, whyLines, type Listed, type TickState } from './selection.ts';
import { counted, wholeAlso, type PluginItemAt } from './pluginswitch.ts';
import { yoursStay } from './pluginline.ts';
import { takesPlugins } from './presence.ts';
import type { PluginEntry } from './pluginrecord.ts';
import { pendingRead, readInTurn, readInto, type Read } from './reads.ts';
import type { HarnessId, InstalledPlugin, MarketplaceView, PartKind, PartRef, PluginDetail, PluginScope, PluginTurn, PluginTurnResult, PluginView, PluginsView, TakeApartConfirm, YourName } from './types.ts';
import { sameSource } from './values.ts';
import { andList, byToolOrder, isGitSetupProblem, toolList, toolNames } from './words.ts';

const api = () => window.centralKnot;

export type MarketTab = 'plugins' | 'about';
/**
 * The action the page is running, so it can say so; set by each action, cleared when it ends. Reading the marketplaces
 * is not an action: it is the page's data (market.read), and a read never clears an action's activity.
 */
export type MarketActivity = 'adding' | 'removing' | 'restoring' | 'applying' | 'undoing' | 'listing' | 'checking';
/** Each activity's short label (the app's busy line) and what the page's band says while it runs. */
export const ACTIVITIES: Record<MarketActivity, { label: string; band: string }> = {
  adding: { label: 'Reading the marketplace…', band: 'Reading the marketplace… Nothing is installed by this.' },
  removing: { label: 'Removing from the list…', band: 'Removing from the list…' },
  restoring: { label: 'Restoring suggestion…', band: 'Restoring suggestion…' },
  applying: { label: 'Applying…', band: 'Applying… Each change runs that tool’s own command. An update can take a minute or more.' },
  undoing: { label: 'Undoing…', band: 'Undoing… Each change runs that tool’s own command and can take a few seconds.' },
  checking: { label: 'Checking for newer plugins…', band: 'Checking for newer plugins… Nothing is installed by this.' },
  listing: { label: 'Listing the marketplace…', band: 'Listing the marketplace in the tool’s own plugin list… Nothing is installed by this.' },
};

/** `marketName`: the marketplace to open when `source` is spelled as a tool recorded it, not as the page lists it (a plugin item's link); `hookTool`: tool selected for running hooks on the plugin's page. */
const startNav = (): { source?: string; tab: MarketTab; plugin?: string; find: string; category?: string; marketName?: string; hookTool?: HarnessId } => ({ source: undefined, tab: 'plugins', plugin: undefined, find: '', category: undefined });

const runs = new Map<RunPlace, LastRun>();
const problems = new Map<RunPlace, string>();
const retryAdds = new Map<RunPlace, string>();

/** The single open inline parts fold on the marketplaces list (pluginspage.ts), with button ids to restore focus on Escape. */
export interface PluginFold {
  visit: number;
  pluginKey: string;
  toggleId: string;
  partKey?: string;
  partToggleId?: string;
}

/** Marketplaces list bulk selection mode, scoped to `(home, visit, marketplace)`; hidden ticks survive filtering until cleared or exited. */
export interface PluginSelect extends TickState {
  home: string;
  visit: number;
  source: string;
}

export const market = {
  /** Marketplaces and what each tool has installed: read when the page opens or the home changes (pagedata.ts). */
  read: pageData<PluginsView>(),
  get view(): PluginsView | undefined { return this.read.data; },
  /** Why a marketplace could not be added, or why a run stopped, for the place open now. */
  get problem(): string | undefined { return problems.get(placeNow()); },
  set problem(text: string | undefined) { setProblem(text); },
  activity: undefined as MarketActivity | undefined,
  /** The last run (a click or its Undo) for the place open now, so the header can say what happened and offer the way back, in that home only. */
  get lastRun(): LastRun | undefined { return runs.get(placeNow()); },
  set lastRun(run: LastRun | undefined) { setRun(run); },
  /** The plugin and tools a command is running for, so their marks show it is working. */
  working: undefined as { source: string; plugin: string; tools: HarnessId[] } | undefined,
  /** The switch clicks of the latest run, in the order clicked: the list's (clicklist.ts), until a new run starts or the plugins change. */
  get clicks(): PluginClick[] { return clickList.turns.filter(isPluginClick); },
  /** Where the person is: the marketplace shown, its tab, an open plugin page, and the filter. */
  nav: startNav(),
  installed: false,
  installedFind: '',
  skillResult: undefined as { key: string; visit: number; text: string; readId?: number } | undefined,
  scope: undefined as { key: string; id: string; visit: number; tools: Set<HarnessId> } | undefined,
  review: undefined as { id: string; visit: number; signature: string } | undefined,
  /** Each marketplace's README, by source. */
  readmes: new Map<string, Read<string | undefined>>(),
  /** Each plugin's contents and README, by plugin key; null when its files couldn't be found. */
  details: new Map<string, Read<PluginDetail | null>>(),
  /** The last contents read of each plugin, shown while it is read again after a new view (see markDetailsStale, shownDetail, forgetDetails). */
  previous: new Map<string, PluginDetail>(),
  /** Part descriptions opened with "Show more" and part files opened, by plugin key and part, so a redraw keeps them open (see toggleOpened). */
  opened: new Set<string>(),
  /** What is typed in the add box, kept through loading and errors. */
  draftSource: '',
  /** The add box is open: always with no marketplaces yet, otherwise after "Add marketplace" is clicked. */
  addOpen: false,
  /** The one Uninstall… question open, by plugin key and tool (pluginparts.ts uninstallControl), until its Cancel, Escape or confirm. */
  asking: undefined as string | undefined,
  /** The one inline parts fold open on the marketplaces list, cleared on home/page/marketplace/tab/row changes. */
  fold: undefined as PluginFold | undefined,
  /** Active bulk selection mode on the marketplaces list, cleared on home/visit/marketplace/tab/detail/action changes. */
  select: undefined as PluginSelect | undefined,
};

/** Opens or closes one remembered part ("Show more", or a part's file) and redraws. */
export function toggleOpened(key: string): void {
  if (market.opened.has(key)) market.opened.delete(key); else market.opened.add(key);
  rerender();
}

/** A different home has other tools and other installs: nothing done or read in the last one carries over. */
export function resetMarket(): void {
  // Its clicks leave the list: those not yet sent never run, and the result of one running is passed over (runClick).
  drop(turn => isPluginClick(turn) || isLineClick(turn));
  viewFor = undefined;
  viewLocal = false;
  clickedLast = undefined;
  results = [];
  resetPageData(market.read); runs.clear(); problems.clear(); retryAdds.clear(); market.working = undefined; market.addOpen = false; market.asking = undefined; market.fold = undefined; market.select = undefined;
  market.readmes.clear(); forgetDetails(); market.opened.clear(); market.nav = startNav();
  market.installed = false; market.installedFind = ''; market.skillResult = undefined; market.scope = undefined; market.review = undefined;
}

/** The requested listing, including a tool's alternate spelling resolved by marketplace name. */
export function listedMarket({ source, marketName }: Pick<typeof market.nav, 'source' | 'marketName'>) {
  const list = market.view?.marketplaces;
  return list?.find(entry => entry.source === source) ?? list?.find(entry => !!marketName && entry.name === marketName);
}

/** Whether `nav` explicitly names a marketplace for an open plugin page (blocks falling back to `list[0]`). */
export const hasExplicitMarketTarget = (nav: Pick<typeof market.nav, 'source' | 'marketName' | 'plugin'> = market.nav) =>
  !!nav.plugin && !!(nav.source || nav.marketName);

/** The marketplace on screen: the one chosen, or the first listed (never falling back when an explicit plugin target is missing). */
export function current(): { entry: MarketplaceView; index: number } | undefined {
  const list = market.view?.marketplaces ?? [];
  const entry = listedMarket(market.nav) ?? (hasExplicitMarketTarget() ? undefined : list[0]);
  return entry && { entry, index: list.indexOf(entry) };
}

/**
 * Which plugin-result place is open now (pluginplan.ts RunPlace: Plugins, the hooks page, Instructions, or a tool's
 * Plugins or Instructions tab under Harnesses), if any. The one place every caller asks; a tool's two tabs are two places.
 */
export function pluginsResultPlace(): RunPlace | undefined {
  const tab = harnessTabShown();
  if (app.page === 'plugins' || app.page === 'instructions' || app.page === 'hooks') return app.page;
  return tab === 'plugins' ? app.harness : tab === 'instructions' ? `instructions:${app.harness!}` : undefined;
}
const placeNow = (): RunPlace => pluginsResultPlace() ?? 'plugins';
/** The places whose plugin run is shown in a band (pluginspage.ts runBand) rather than the window header. */
const onBand = (place: RunPlace) => place === 'hooks' || place === 'instructions' || place.startsWith('instructions:');
let reopenFold: ((place: RunPlace, tool: HarnessId) => void) | undefined;
/** Registers hookspage.ts' fold-reopen callback so a successful Undo from a closed fold reopens it before refocusing. */
export const onReopenFold = (fn: (place: RunPlace, tool: HarnessId) => void): void => { reopenFold = fn; };
let openAvailable: ((tool: HarnessId) => void) | undefined;
/** Registers harnesspage.ts' callback so adding a marketplace on a tool's Plugins tab opens Available plugins with Find cleared. */
export const onOpenAvailable = (fn: (tool: HarnessId) => void): void => { openAvailable = fn; };
const pluginDomKey = (source: string, plugin: string) =>
  [source, plugin].map(part => part.replace(/[^a-zA-Z0-9]/g, ch => `_${ch.codePointAt(0)!.toString(16)}_`)).join('-');
/** Stable id of a listed plugin group’s Turn off button on the hooks page and Instructions folds, surviving redraws for focus after Undo. */
export const sessionOffId = (tool: HarnessId, source: string, plugin: string) => `session-off-${tool}-${pluginDomKey(source, plugin)}`;
/** Stable id of an Available row’s Install / Put button on a tool’s Plugins tab, surviving redraws and catalog order changes. */
export const harnessInstallId = (source: string, plugin: string) => `harness-plugin-install-${pluginDomKey(source, plugin)}`;
/** Stable id of an Active row’s switch, Its page link, or Uninstall… button on a tool’s Plugins tab, keeping same-named marketplaces and hyphenated names distinct. */
export const harnessSwitchId = (source: string, plugin: string) => `harness-plugin-switch-${pluginDomKey(source, plugin)}`;
export const harnessPageId = (source: string, plugin: string) => `harness-plugin-${pluginDomKey(source, plugin)}`;
export const harnessUninstallId = (source: string, plugin: string) => `harness-plugin-uninstall-${pluginDomKey(source, plugin)}`;
const isHarnessPlugins = (place: RunPlace): place is HarnessId => place !== 'plugins' && !onBand(place);
const harnessFocusIds = (source: string, plugin: string): string[] =>
  [harnessSwitchId(source, plugin), harnessInstallId(source, plugin), 'harness-plugins-available-toggle', 'harness-tab-plugins'];
const showsPluginsResult = (place?: RunPlace) => {
  const here = pluginsResultPlace();
  return place !== undefined ? here === place : !!here;
};
const setProblem = (text: string | undefined, place: RunPlace = placeNow()) => {
  retryAdds.delete(place);
  if (text) problems.set(place, text);
  else problems.delete(place);
};
const setRun = (run: LastRun | undefined, place: RunPlace = run?.place ?? placeNow()) => {
  if (run) runs.set(place, { ...run, place });
  else runs.delete(place);
};
/** The marketplace source whose failed Add can be retried in place (e.g. after accepting the Xcode license). */
export const retryAddSource = (place: RunPlace = placeNow()): string | undefined => retryAdds.get(place);

const outcomeAtPlace = (outcome: Outcome | undefined): boolean => !!outcome && !!pluginsResultPlace() && outcomeOnPage(outcome);

/** The toolbar's notice ("… added", "… refreshed") has done its job once the person moves on. */
export function clearNotice(): void {
  if (outcomeAtPlace(app.outcome)) app.outcome = undefined;
}

/** How many of a marketplace's plugins kept elsewhere are read ahead (each is a small Git copy), so a large catalog stays cheap. */
const REMOTE_READ_AHEAD = 8;

/**
 * The plugins the marketplace on screen lists under the current find text and category: those every tool that can take
 * them has first, then those some tool has, then those no tool has, by name within each (pluginstatus.ts pluginPlace); a
 * plugin whose switch was clicked on this list keeps the place it had (itemrow.ts Pinned).
 */
export function shownPlugins(entry: MarketplaceView) {
  const view = market.view;
  const listed = entry.plugins.filter(plugin => matches(plugin, market.nav.find) && (!market.nav.category || plugin.category === market.nav.category));
  if (!view) return listed;
  const pins = pinnedPlugins(entry), place = new Map(listed.map(plugin => [plugin.name, placeIn(pins, plugin.name, pluginPlace(view, entry, plugin.name))]));
  return listed.sort((first, second) => place.get(first.name)! - place.get(second.name)!);
}

/** The plugins pinned on a marketplace's list, named by the marketplace and its category, never Find (app.ts pinnedRows). */
export const pinnedPlugins = (entry: MarketplaceView) => pinnedRows<number>(`plugins ${entry.source} ${market.nav.category ?? ''}`);

/** How many installed plugins' files the list reads at once in the background (see readShown). */
const COMPARE_AT_ONCE = 3;
// A background read landing redraws; the find box keeps its caret there as everywhere (dom.ts keepSelection). Called through an
// arrow: app.ts, which owns rerender, imports this module, so rerender is not there yet while this one loads.
const comparing = readInTurn(market.details, COMPARE_AT_ONCE, () => rerender());

/** Reads a plugin's contents into `market.details`, superseding quiet in-flight reads and (when `retryFailed`) retrying prior failures. */
export function readPluginDetail(source: string, name: string, retryFailed = true): void {
  const key = pluginKey(source, name);
  const last = market.details.get(key);
  if (last && (last.reading ? last.quiet : retryFailed && (!last.value || last.value.problem))) {
    market.details.delete(key);
  }
  readInto(market.details, key, () => api().pluginDetail(source, name).catch(() => null), rerender);
}

/** Returns the open list fold when still valid for this visit, tab and rendered list; clears it otherwise. */
export function activeFold(entry?: MarketplaceView | null): PluginFold | undefined {
  const fold = market.fold;
  if (!fold) return undefined;
  if (
    fold.visit === app.visit &&
    app.page === 'plugins' &&
    !market.nav.plugin &&
    market.nav.tab === 'plugins' &&
    (entry === undefined || (entry !== null && shownPlugins(entry).some(candidate => pluginKey(entry.source, candidate.name) === fold.pluginKey)))
  ) {
    return fold;
  }
  market.fold = undefined;
  return undefined;
}

/** Opens or closes one plugin's inline parts fold on the marketplaces list; explicit opens retry failures and supersede quiet reads. */
export function togglePluginFold(source: string, name: string, toggleId: string): void {
  const key = pluginKey(source, name);
  if (market.fold?.visit === app.visit && market.fold.pluginKey === key) {
    market.fold = undefined;
  } else {
    market.fold = { visit: app.visit, pluginKey: key, toggleId };
    readPluginDetail(source, name, true);
  }
  rerender();
}

/** Shared instructions-only classification across detail, list, and bulk (completed offered detail takes precedence). */
export function onlyInstructionsNow(entry: MarketplaceView, plugin: PluginView): boolean {
  const key = pluginKey(entry.source, plugin.name);
  const read = market.details.get(key);
  const currentDetail = read && !read.reading ? read.value : undefined;
  return pluginOnlyInstructions(plugin, currentDetail, market.previous.get(key));
}

/** Returns active bulk Select mode when still valid for `(home, visit, marketplace)` on the Plugins tab; clears it otherwise. */
export function activeSelect(entry?: MarketplaceView | null): PluginSelect | undefined {
  const sel = market.select;
  if (!sel) return undefined;
  const here = entry === undefined ? current()?.entry : entry;
  if (
    sel.home === (app.home?.home ?? '') &&
    sel.visit === app.visit &&
    app.page === 'plugins' &&
    !market.nav.plugin &&
    market.nav.tab === 'plugins' &&
    here?.source === sel.source
  ) {
    return sel;
  }
  market.select = undefined;
  return undefined;
}

/** Starts bulk Select mode on the given marketplace. */
export function startPluginSelect(source: string): void {
  market.select = { home: app.home?.home ?? '', visit: app.visit, source, ticked: new Set() };
}

/** Ends bulk Select mode and discards its ticks. */
export function stopPluginSelect(): void {
  market.select = undefined;
}

export function showInstalled(installed: boolean) {
  if (market.installed !== installed) noteMove();
  market.installed = installed;
  market.scope = undefined; market.review = undefined;
  market.fold = undefined; stopPluginSelect();
  readShown();
  rerender();
  document.getElementById('plugins-scroll')?.scrollTo(0, 0);
}

/** Reads, in the background, what the place on screen shows and hasn't been read yet: a README or a plugin's contents. */
function readShown(): void {
  const entry = current()?.entry;
  const fold = activeFold(entry ?? null);
  if (!entry) return;
  const source = entry.source;
  const readPlugin = (name: string) => readInto(market.details, pluginKey(source, name), () => api().pluginDetail(source, name).catch(() => null), rerender);
  if (market.nav.plugin) readPluginDetail(source, market.nav.plugin, true);
  else if (market.nav.tab === 'about') readInto(market.readmes, source, () => api().marketplaceReadme(source).catch(() => null).then(text => text ?? undefined), rerender);
  else {
    // Reload a still-visible open fold after cache invalidation.
    const openRow = fold && shownPlugins(entry).find(candidate => pluginKey(source, candidate.name) === fold.pluginKey);
    if (openRow) readPluginDetail(source, openRow.name, false);
    // Plugins kept in other repositories say what they hold once read; the first few rows on screen are read ahead while Plugins is open.
    if (app.page === 'plugins') {
      for (const plugin of shownPlugins(entry).filter(candidate => !candidate.components && candidate.from).slice(0, REMOTE_READ_AHEAD)) {
        // Not read by a quiet read (below), whose copy wasn't on disk: this read may fetch it.
        const last = market.details.get(pluginKey(source, plugin.name));
        if (last && !last.reading && last.value === null) market.details.delete(pluginKey(source, plugin.name));
        readPlugin(plugin.name);
      }
    }
  }
  // Then, while Plugins is open, the files of the plugins some tool has installed, a few at a time and only from disk, so
  // a copy that differs from the marketplace's shows on the list without its page being opened (pluginstatus.copyStale).
  const view = market.view;
  const lists = view && market.installed && !market.nav.plugin ? view.marketplaces : [entry];
  comparing.set(app.page === 'plugins' && view ? lists.flatMap(list => copiesToCompare(view, list).map(name =>
    [pluginKey(list.source, name), () => api().pluginDetail(list.source, name, true).catch(() => null)] as [string, () => Promise<PluginDetail | null>])) : []);
}

/**
 * Every new view of the marketplaces ends here. An action's view replaces the page's data (and a read still on its way
 * is dropped as older); a missing view keeps what was there. Then where the person is is checked against it, and what the
 * place on screen shows is read. `local`: the view was read for a read-only page (wantView), as an action's read after one is.
 */
function showView(view?: PluginsView | null, local = false): void {
  if (view) { viewLocal = local; putPageData(market.read, view); }
  settleView();
}

/** A manual comparison invalidates even failed reads. Show the same snapshot on every plugin surface. */
export function showComparison(view: PluginsView) {
  forgetDetails();
  viewFor = app.home?.readId;
  showView(view);
}

/** A supplying skill compares the installed files even when the Plugins page has never opened. */
export function compareSkillFiles(source: string, plugin: string) {
  const key = pluginKey(source, plugin);
  if (market.details.has(key) || !api().pluginDetail) return;
  readInto(market.details, key, () => api().pluginDetail(source, plugin, true).catch(() => null), rerender, true);
}

/** After a new view: the place on screen is checked against it, and what it shows is read. */
function settleView(): void {
  markDetailsStale();
  settleNav();
  readShown();
}

/**
 * A new view carries new install states, and a plugin's contents include each tool's installed copy, so each plugin's
 * contents are read again when shown. Until then the last read stays on screen (`previous`). A read still on its way is
 * dropped when it lands (its placeholder is gone). A read that failed and holds no tool's copy is kept: it is tried again
 * only when its plugin is opened or on Refresh, so an offline Git source isn't cloned again on every view.
 */
function markDetailsStale(): void {
  for (const [key, read] of [...market.details]) {
    const value = read.reading ? undefined : read.value;
    if (value?.problem && !Object.keys(value.installed ?? {}).length) continue;
    if (value) market.previous.set(key, value);
    market.details.delete(key);
  }
}

/** Forgets every plugin's contents, the ones shown while re-reading too: after a Refresh they may all have changed. */
function forgetDetails(): void {
  comparing.set([]);
  market.details.clear();
  market.previous.clear();
}

/**
 * A plugin's contents read again now, as its page reads them (the marketplace's copy and each tool's), for Uninstall…'s question to
 * compare the tool's copy with (pluginparts.ts uninstallControl); meanwhile its page shows the last read.
 */
export function readAgainNow(source: string, plugin: string, local = false): void {
  const key = pluginKey(source, plugin), last = market.details.get(key);
  if (last && !last.reading && last.value) market.previous.set(key, last.value);
  market.details.delete(key);
  readInto(market.details, key, () => (local ? api().pluginDetail(source, plugin, true) : api().pluginDetail(source, plugin)).catch(() => null), rerender);
}

/** A plugin's contents to show: the latest read, or while it is read again, the one before (undefined when never read). */
export function shownDetail(key: string): PluginDetail | null | undefined {
  const read = market.details.get(key);
  return read && !read.reading ? read.value : market.previous.get(key);
}

/** Whether a plugin's contents came from a completed read for the current view (not a stale `previous` read). */
export function hasCurrentDetail(key: string): boolean {
  const read = market.details.get(key);
  return !!read && !read.reading;
}

/** A listing refresh redraws first without Take apart and then starts a fresh comparison. Await only those existing reads. */
let listingRead: ReturnType<typeof readPageData> | undefined;
export async function finishPluginComparison(key: string): Promise<boolean> {
  if (market.read.state === 'reading' && await listingRead !== 'ready') return false;
  await pendingRead(market.details.get(key));
  return viewCurrent() && hasCurrentDetail(key);
}

/**
 * Lets go of a place that no longer exists after a refresh: a plugin no longer listed, a category no longer there, or
 * a find text once the list is short enough to have no find box (its filter would hide plugins with no way to clear it).
 */
function settleNav(): void {
  const selected = listedMarket(market.nav);
  if ((market.nav.source || market.nav.marketName) && !selected) {
    const keep = hasExplicitMarketTarget();
    if (!keep) market.nav = startNav();
    const first = keep ? null : market.view?.marketplaces[0] ?? null;
    activeFold(first);
    activeSelect(first);
    return;
  }
  const entry = selected ?? market.view?.marketplaces[0];
  if (!entry) {
    activeFold(null);
    activeSelect(null);
    return;
  }
  const { plugin, category, find } = market.nav;
  const categories = categoriesOf(entry);
  market.nav = {
    ...market.nav, source: entry.source, marketName: undefined,
    plugin: plugin && entry.plugins.some(candidate => candidate.name === plugin) ? plugin : undefined,
    category: category && categories.length > 1 && categories.includes(category) ? category : undefined,
    find: entry.plugins.length > FIND_FROM ? find : '',
  };
  activeFold(entry);
  activeSelect(entry);
}

/** Moves within the page and reads what the new place shows. */
export function browse(patch: Partial<typeof market.nav>): void {
  if ('source' in patch || 'tab' in patch || 'plugin' in patch) {
    noteMove();
    market.scope = undefined; market.review = undefined;
    if (!patch.plugin && ('source' in patch || 'tab' in patch)) market.installed = false;
  }
  const changedSource = 'source' in patch
    && (patch.source !== (current()?.entry.source ?? market.nav.source) || ('marketName' in patch && patch.marketName !== market.nav.marketName));
  const base = changedSource ? startNav() : market.nav;
  const resetTool = 'plugin' in patch && patch.plugin !== market.nav.plugin && !('hookTool' in patch);
  market.nav = { ...base, ...patch, ...(resetTool ? { hookTool: undefined } : {}) };
  if (changedSource || ('tab' in patch && patch.tab !== 'plugins') || ('plugin' in patch && !!patch.plugin)) stopPluginSelect();
  if (app.page !== 'plugins') { showPage('plugins'); return; }
  clearNotice();
  readShown();
  rerender();
  document.getElementById('plugins-scroll')?.scrollTo(0, 0);
}

/**
 * Reads every marketplace and install into the page's slot; `fresh` (Refresh all) fetches each Git marketplace again,
 * and `readId` (the home's view, just read) lets the main process use that read rather than reading the home again.
 * The page says it is reading meanwhile, and anything else can go on: an action keeps its own activity and result.
 */
export async function readPlugins(fresh = false, readId?: number, local = false): Promise<'ready' | 'failed' | 'dropped'> {
  const forRead = readId ?? app.home?.readId;
  if (forRead !== undefined) { viewFor = forRead; viewLocal = local; }
  const reading = readPageData(market.read, () => (local ? api().plugins(fresh, readId, true) : api().plugins(fresh, readId)));
  listingRead = reading;
  rerender();
  const result = await reading;
  if (listingRead === reading) listingRead = undefined;
  if (result === 'dropped') return result;
  if (result === 'ready') {
    viewFor = forRead;
    viewLocal = local;
    // Refresh all reads every README and every plugin's files again, and tries again those that couldn't be read (see
    // markDetailsStale); a folder marketplace is read from disk every time, so its README may have changed.
    if (fresh) {
      market.readmes.clear(); forgetDetails();
      if (market.view?.marketplaces.some(entry => entry.kind === 'git' && !entry.problem)) {
        for (const [place, text] of [...problems]) if (isGitSetupProblem(text)) setProblem(undefined, place);
      }
    }
    else for (const entry of market.view?.marketplaces ?? []) if (entry.kind === 'folder') market.readmes.delete(entry.source);
    if (!local) settleView();
  }
  rerender();
  return result;
}
export async function loadPlugins(fresh = false, readId?: number, local = false): Promise<void> { await readPlugins(fresh, readId, local); }

/**
 * The person had the tools read again (Refresh: app.ts readAgain, once its read succeeded, on any page), which is acting again: a
 * clean run's result in the header goes, its Undo with it (cleanInHeader); every other place's last run is only named from now on
 * (its Undo stays), never restated over a page that may differ. The app's own reads (the home read again after a change, a
 * background pass) leave every result standing.
 */
export const markReread = () => { market.skillResult = undefined; for (const [place, run] of runs) if (cleanInHeader(place)) clearRun(place); else runs.set(place, { ...run, reread: true, profileLine: undefined }); };

/** Runs an action with the page saying what it is doing; a returned string is a lastRun's announcement, with any ended-profile line attached. */
function act(activity: MarketActivity, work: () => Promise<string | void>) {
  const started = placeNow();
  endListNews(started);
  return busy(ACTIVITIES[activity].label, async () => {
    market.activity = activity;
    rerender();
    try {
      const said = await work();
      if (said === undefined) return;
      const last = runs.get(started);
      const profileLine = last?.done.some(step => succeeded(step.report)) ? profileUseLine() : undefined;
      if (last && profileLine) last.profileLine = profileLine;
      const display = runDisplay(started);
      announce([said, profileLine].filter(Boolean).join(' '), showsPluginsResult(started) && !problems.get(started) && !last?.notes?.length && !last?.stops?.length && (canUndo(started) || !!profileLine || (consequentialRun(last) && !display.elsewhere && display.shown)));
    } finally { market.activity = undefined; }
  });
}

export const addMarketplace = (source: string) => {
  const place = placeNow(), at = actionPlace(), startedFocus = document.activeElement, startedId = startedFocus?.id;
  return act('adding', async () => {
    const result = await api().addMarketplace(source);
    setProblem(result.problem, place);
    if (result.problem && result.retryable) retryAdds.set(place, source);
    else retryAdds.delete(place);
    if (result.problem) { showView(result.view); announce(result.problem); return; }
    const added = result.view?.marketplaces.find(entry => entry.source === result.source);
    market.draftSource = '';
    market.addOpen = false;
    if (place === 'plugins' && app.page === 'plugins') {
      if (added) noteMove();
      market.nav = { ...startNav(), source: added?.source };
    }
    showView(result.view);
    if (isHarnessPlugins(place) && app.home?.home === at.home) openAvailable?.(place);
    // The outcome first, the name last, so a narrow status bar that shortens the message cuts the name, not the news. What is
    // installed is counted as its row counts it: one a tool has already, the add didn't install.
    const what = result.already ? (place === 'plugins' ? 'Marketplace already on this page' : 'Marketplace already listed') : 'Marketplace added';
    const some = added && result.view ? installedFrom(result.view, added) : 0;
    const text = added ? `${what}: ${plural(added.plugins.length, 'plugin')}, ${some ? `${some} installed` : 'nothing installed'} (${marketTitle(added)}).` : `${what}. Nothing was installed.`;
    tellAt(at, outcomeAt(at, { item: added?.name || undefined, text }));
    if (isHarnessPlugins(place) && showsPluginsResult(place) && app.home?.home === at.home) {
      focusWhenDone(['harness-plugins-available-toggle', 'open-add-marketplace', 'harness-tab-plugins']);
    }
    // Once added on the plugins page, focus leaves the add box (now gone) unless the person moved focus elsewhere while it ran.
  }).then(() => {
    const active = document.activeElement;
    const moved = !!active && active !== document.body && active !== document.documentElement && active !== startedFocus && (!startedId || active.id !== startedId);
    if (place === 'plugins' && showsPluginsResult('plugins') && app.home?.home === at.home && !problems.get('plugins') && !moved) (active as HTMLElement | null)?.blur();
  });
};

/** Forgets what was read for one marketplace (its README, its plugins' contents), so it is read again when shown. */
function dropReads(source: string): void {
  market.readmes.delete(source);
  for (const key of [...market.details.keys()]) if (forSource(key, source)) market.details.delete(key);
}

export const forgetMarketplace = (source: string) => act('removing', async () => {
  const gone = market.view?.marketplaces.find(entry => entry.source === source);
  const name = gone ? marketTitle(gone) : undefined;
  const view = await api().forgetMarketplace(source);
  market.readmes.delete(source);
  if (market.nav.source === source) market.nav = startNav();
  showView(view);
  const text = `${name || 'It'} was removed from this list. Tools that added it keep it, and nothing was uninstalled.`;
  tell({ page: 'plugins', item: name || undefined, text, act: { label: 'Add back', id: 'outcome-add-back', run: () => void addMarketplace(source) } });
});

/**
 * Stops offering a suggested marketplace: it leaves the page and is not offered again, unless its Undo is pressed. Both run
 * as the page's other marketplace actions do, so the page is drawn again and a failure is said.
 */
export const declineMarketplace = (source: string, name: string) => {
  const place = placeNow(), at = actionPlace();
  return act('removing', async () => {
    showView(await api().declineMarketplace(source));
    tellAt(at, outcomeAt(at, { item: name, text: `${name} won’t be suggested again.`, act: { label: 'Undo', id: 'outcome-suggest-again', run: () => {
      const undoPlace = placeNow(), undoAt = actionPlace();
      void act('restoring', async () => {
        showView(await api().declineMarketplace(source, true));
        tellAt(undoAt, outcomeAt(undoAt, { item: name, text: `${name} is suggested again.` }));
        if (showsPluginsResult(undoPlace) && app.home?.home === undoAt.home) {
          focusWhenDone([`suggested-add-${source.replace(/[^A-Za-z0-9]+/g, '-')}`, 'marketplace-source', 'open-add-marketplace']);
        }
      });
    } } }));
    if (showsPluginsResult(place) && app.home?.home === at.home) focusWhenDone(['outcome-suggest-again', 'marketplace-source', 'open-add-marketplace']);
  });
};

/** Looks now at a bundled build's feed for newer plugins (its About tab's "Check now"), then reads the marketplace again and says what that came to. */
export const checkCarriedFeed = (entry: MarketplaceView) => act('checking', async () => {
  await api().checkCarriedFeed();
  await loadPlugins();
  const now = market.view?.marketplaces.find(candidate => candidate.source === entry.source)?.bundled?.feed;
  // Short enough for the status bar to say whole; About has the rest.
  const name = marketTitle(entry);
  tell({ page: 'plugins', item: name, warn: now?.outcome === 'failed' || now?.outcome === 'held',
    text: now?.outcome === 'updated' ? `${name} ${now.message!.charAt(0).toLowerCase()}${now.message!.slice(1)}` : now?.outcome === 'failed' ? `Newer ${name} couldn’t be used. The ones here stay in use.`
      : now?.outcome === 'held' ? `Newer ${name} wait for a newer app.` : `No newer ${name} are published.` });
});

/** Adds the marketplace this build carries to one tool's own plugin list (its About tab's "List in …"). */
export const addCarriedTo = (entry: MarketplaceView, tool: HarnessId) => act('listing', async () => {
  const result = await api().addCarriedTo(tool, market.view?.home ?? '');
  showView(result.view);
  const name = marketTitle(entry), added = result.report?.outcome === 'added' || result.report?.outcome === 'there';
  tell({ page: 'plugins', item: name, warn: !added,
    text: added ? `Nothing was installed: ${name} is now listed in ${toolNames[tool]}.` : `${name} was not listed in ${toolNames[tool]}. ${result.stopped ?? result.report?.message ?? ''}`.trim() });
});

export const pickMarketplaceFolder = () => api().pickMarketplaceFolder();

/** Opens an https link in the browser. */
export const openLink = (url: string) => void api().openExternal(url);

/** Use the source snapshot shown on the row, never a different read that lands during a batch. */
function manualApi(ops: PluginOp[], reviewed = false): PlanApi {
  // Native updates and their linked item writes share one timeline entry for each plugin in this click.
  const run = crypto.randomUUID();
  const view = market.view;
  // Freeze the read for every step before the batch starts, even if another detail arrives mid-run.
  const reviews = new Map<string, string>();
  if (reviewed && view) for (const op of ops) {
    const key = pluginKey(op.source, op.plugin);
    if (op.action !== 'update' || reviews.has(key)) continue;
    const entry = view.marketplaces.find(each => each.source === op.source);
    if (entry) reviews.set(key, reviewOf(view, entry, op.plugin, shownDetail(key)));
  }
  return {
    install: api().installPlugin, uninstall: api().uninstallPlugin, setSkill: api().setPluginSkill, setPart: api().setPluginPart,
    update: (source, name, plugin, tools, home) => {
      const revision = reviews.get(pluginKey(source, plugin));
      return api().updatePlugin(source, name, plugin, tools, home, revision, run);
    },
    items: (source, name, plugin, tools, home) => {
      const revision = view?.marketplaces.find(entry => entry.source === source)?.items?.[plugin]?.revision;
      return api().pluginItems(source, name, plugin, tools, home, revision, run);
    },
  };
}

/** A skill has a single supplier, its own result and reload advice. It never takes over the Plugins page's Undo. */
export function updateSupplier(ops: PluginOp[]) {
  const first = ops[0], home = app.home?.home, visit = app.visit;
  if (!first || !home) return;
  const key = pluginKey(first.source, first.plugin);
  return busy('Updating plugin', async () => {
    market.skillResult = undefined;
    const { done, stopped } = await runPlan(ops, manualApi(ops, true), home);
    if (app.home?.home !== home) return;
    if (done.some(each => each.report.changed)) retire(first.plugin, { source: first.source });
    const verified = await readAgain();
    const lines = resultLines(done);
    const errors = lines.filter(line => !line.ok).map(line => line.text);
    const reload = reloadAdvice(settleReloads(pluginReloads(done)), toolWays());
    const text = [resultSentence(lines, false), ...errors, stopped,
      !verified && 'Couldn’t verify the result. Refresh to read the tools again.', reload.text].filter(Boolean).join(' ');
    market.skillResult = { key, visit, text, readId: app.home?.readId };
    announce(text, false);
    rerender();
  });
}

/**
 * One click's plugin steps (Update, Update all, or an installed skill’s, MCP server’s, or agent’s switch), or the Undo of one, run at once
 * through each tool's own command. The run replaces market.lastRun. A run that stops leaves the rest unrun; the page, read
 * again, still offers their buttons.
 */
export const applyPluginOps = (ops: PluginOp[], undo = false, from?: RunPlace, reviewed = false) => act(undo ? 'undoing' : 'applying', async () => {
  const home = app.home!.home, place = from ?? placeNow();
  for (const op of ops) retire(op.plugin, { source: op.source, marketName: op.marketName });
  setProblem(undefined, place);
  const planApi = manualApi(ops, reviewed);
  let result: Awaited<ReturnType<typeof runPlan>> = { done: [] };
  try {
    result = await runPlan(ops, planApi, home, step => { market.working = { source: step.source, plugin: step.plugin, tools: step.tools }; rerender(); });
  } finally {
    market.working = undefined;
    // Preserve attributable tool-specific guard stops as failed ResultLines so single-plugin stops name the tool, while home-wide stops stay generic.
    const stopTool = result.stoppedStep ? stoppedTool(result.stopped, result.stoppedStep.tools) : undefined;
    const stop: ResultLine | undefined = result.stopped && result.stoppedStep && stopTool
      ? { source: result.stoppedStep.source, plugin: result.stoppedStep.plugin, tool: stopTool, ok: false, text: result.stopped, short: result.stopped }
      : undefined;
    // A run that stopped after some steps names the plugins it didn't reach; the header says what did run, and counts them first.
    const unreached = result.stopped
      ? unreachedOps(ops, result.done).filter(op => !stop || op.source !== stop.source || op.plugin !== stop.plugin || op.tool !== stop.tool)
      : [];
    setRun({ done: result.done, undo, home, place, unreached, ...(stop ? { stop } : {}), ...(undo ? { rest: notUndone(ops, result.done) } : {}) }, place);
    const unrun = [...new Map(unreached.map(op => [pluginKey(op.source, op.plugin), pluginLabel(op.source, op.plugin, unreached)])).values()];
    const otherUnrun = stop ? unrun.filter(name => name !== pluginLabel(stop.source, stop.plugin, unreached)) : unrun;
    setProblem(stop ? (otherUnrun.length ? `Stopped before ${andList(otherUnrun)}: ${result.stopped}` : undefined)
      : result.stopped && result.done.length && unrun.length ? `Stopped before ${andList(unrun)}: ${result.stopped}` : result.stopped, place);
    if (!await readAgain()) setProblem('The tools couldn’t be read again. Refresh to verify the result.', place);
  }
  return problems.get(place) ?? (resultSentence(resultLines(result.done, undo), undo, pluginLabeler(result.done)) || result.stopped || 'Nothing changed.');
});

/**
 * Use the plugin's under a name of his under a tool's box (pluginpage.ts yourLines): main takes the plugin's over his there
 * (marketplaces.ts take; library.ts TAKE). Its one Undo is a turn's (undoTurn), which main runs as that take's own Undo in
 * History (pluginlibrary.ts itemsBack), so his comes back his own, never Off and still linked.
 */
export const usePlugins = (entry: MarketplaceView, plugin: string, tool: HarnessId, item: Pick<YourName, 'kind' | 'key'>) => act('applying', async () => {
  const home = app.home!.home, place = placeNow();
  const result = await api().takePluginItem(entry.source, plugin, { kind: item.kind, key: item.key }, tool, home)
    .catch((): PluginTurnResult => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
  setRun({ done: result.done, undo: false, home, place, ...(result.back ? { turn: { source: entry.source, plugin, before: result.before ?? null, back: result.back } } : {}) }, place);
  setProblem(result.stopped, place);
  await readAgain();
  return problems.get(place) ?? (resultSentence(resultLines(result.done, false), false, pluginLabeler(result.done)) || `Nothing changed for ${pluginLabel(entry.source, plugin)}.`);
});

/** Per-plugin stale-view refusals that apply only to one plugin (unlike home-wide guard or record stops). */
const isPerPluginRefusal = (text: string) => /^That doesn’t apply|^It is no longer listed|^It can’t be uninstalled/.test(text);

/**
 * Turns a bulk selection of plugins on or off sequentially under one result and one Undo (pluginspage.ts Select mode):
 * skips true no-ops and explains skipped rows, accumulates tool reports and each returned reversal (including partial
 * plugin failures and record-only restores), counts attempted refusals as failures, keeps earlier reversals and marks
 * unattempted plugins `unreached` on a home-wide stop or exception, and refreshes once.
 */
export async function turnPluginsBulk(entry: MarketplaceView, plugins: PluginView[], on: boolean): Promise<void> {
  const view = market.view;
  if (acting() || !view || !app.home) return;
  const takes: PluginView[] = [];
  const already: PluginView[] = [];
  const leaves: Listed[] = [];
  for (const plugin of plugins) {
    const verdict = bulkPluginCheck(view, entry, plugin, on, onlyInstructionsNow(entry, plugin));
    if (verdict.takes) takes.push(plugin);
    else if (verdict.already) already.push(plugin);
    else if (verdict.cant) leaves.push({ id: plugin.name, name: plugin.displayName ?? plugin.name, cant: verdict.cant });
  }
  if (!takes.length) return;
  stopPluginSelect();
  await act('applying', async () => {
    const home = app.home!.home, place = placeNow();
    setProblem(undefined, place);
    const done: PluginDone[] = [];
    const turns: PluginTurnUndo[] = [];
    const recordLines: ResultLine[] = [];
    const stops: ResultLine[] = [];
    const unreached: { source: string; plugin: string }[] = [];
    let homeStop: string | undefined;
    try {
      for (let i = 0; i < takes.length; i++) {
        const plugin = takes[i]!;
        if (on && onlyInstructionsNow(entry, plugin)) {
          leaves.push({ id: plugin.name, name: plugin.displayName ?? plugin.name, cant: ONLY_INSTRUCTIONS });
          continue;
        }
        retire(plugin.name, { source: entry.source, marketName: entry.name });
        // An On plugin off in some tools (striped) is let into each by that tool's box (letInTargets), one turn each, in order.
        const into = on && entry.switches?.[plugin.name]?.entry?.on ? letInTargets(view, entry, plugin.name, false) : [undefined];
        const what: PluginTurn = !on ? 'off' : into[0] ? 'let-in' : foundIn(view, entry, plugin.name).length ? 'add' : 'on';
        market.working = { source: entry.source, plugin: plugin.name, tools: view.tools };
        rerender();
        for (const tool of into) {
          let result: PluginTurnResult;
          try {
            result = await api().turnPlugin(entry.source, plugin.name, what, tool, home);
          } catch {
            const msg = 'That could not finish. Click Refresh to see where things stand.';
            stops.push({ source: entry.source, plugin: plugin.name, ...(tool ? { tool } : {}), ok: false, text: msg, short: msg });
            unreached.push(...takes.slice(i + 1).map(each => ({ source: entry.source, plugin: each.name })));
            homeStop = msg;
            break;
          }
          done.push(...result.done);
          if (result.back !== undefined) {
            const before = result.before ?? null;
            // A turn that wrote the entry changed (main's `recorded`) is undone even with no step to reverse: its except alone, say.
            if (result.back.length > 0 || result.recorded) {
              turns.push({ source: entry.source, plugin: plugin.name, before, back: result.back });
              if (result.back.length === 0 && !result.stopped && result.done.length === 0) {
                const verb = what === 'off' ? 'turned off' : what === 'add' ? 'added' : 'turned on';
                recordLines.push({ source: entry.source, plugin: plugin.name, ok: true, text: verb, short: verb });
              }
            }
          }
          if (result.stopped) {
            stops.push({ source: entry.source, plugin: plugin.name, ...(tool ? { tool } : {}), ok: false, text: result.stopped, short: result.stopped });
            if (!isPerPluginRefusal(result.stopped) || result.back !== undefined) {
              unreached.push(...takes.slice(i + 1).map(each => ({ source: entry.source, plugin: each.name })));
              homeStop = result.stopped;
            }
            break;
          }
        }
        if (homeStop) break;
      }
    } finally {
      market.working = undefined;
      const tail = turnTail(on, already.length, leaves.length) || undefined;
      const notes = leaves.length ? whyLines(leaves) : undefined;
      setRun({
        done, undo: false, home, place, turns,
        ...(recordLines.length ? { recordLines } : {}),
        ...(stops.length ? { stops } : {}),
        ...(unreached.length ? { unreached } : {}),
        ...(tail ? { tail } : {}),
        ...(notes ? { notes } : {}),
      }, place);
      const unrun = [...new Map(unreached.map(each => [pluginKey(each.source, each.plugin), pluginLabel(each.source, each.plugin, done)])).values()];
      setProblem(homeStop && unrun.length ? `Stopped before ${andList(unrun)}: ${homeStop}` : undefined, place);
      if (showsPluginsResult(place)) focusWhenDone(canUndo(place) ? 'plugins-undo' : 'plugins-select');
      await readAgain();
    }
    const lines = lastLines(place), label = pluginLabeler([...lines, ...done]);
    const said = resultSentence(lines, false, label);
    const tail = turnTail(on, already.length, leaves.length);
    return [problems.get(place) ?? '', said, tail].filter(Boolean).join(' ') || 'Nothing changed.';
  });
}

/**
 * What each tool now has changed: the home first (app.ts readHomeOnce), then the marketplaces for the returned home's readId, read
 * as the page's view was (`viewLocal`). Returns true when both reads succeeded.
 */
async function readAgain(): Promise<boolean> {
  // The item lists show what plugins bring, each with its switch in each tool, and a plugin's items in Pi, OpenCode and Antigravity: every
  // plugin change is seen there (and where it came from) at once.
  const homeOk = await readHomeOnce();
  const readId = app.home?.readId, local = viewLocal;
  const view = await api().plugins(false, readId, local).catch(() => null);
  viewFor = readId;
  if (view) showView(view, local);
  else failPageData(market.read);
  return homeOk && !!view;
}

/**
 * A plugin's click in the page's list (a clicklist.ts Turn): the plugin, what was clicked (in one tool, for a tool's box), what its
 * row says while it waits and while it runs (`said`: aimWords), and once main has answered, what it returned (`ran`; the view is
 * then read back before the click ends). `also`: parts turned off with it on the hooks page or Instructions, taken at the press.
 */
export interface PluginClick extends Turn { place: RunPlace; source: string; plugin: string; what: PluginTurn; scope?: PluginScope; tool?: HarnessId; also?: string; only?: OnlyRun; said: { waiting: string; running: string }; ran?: PluginTurnResult }
const isPluginClick = (turn: Turn): turn is PluginClick => 'plugin' in turn;
/** Appends the parts turned off with a plugin on the hooks page or Instructions to a successful turn-off line. */
const withAlso = (lines: ResultLine[], also?: string): ResultLine[] =>
  !also ? lines : lines.map(line => (line.ok && /^turned off in /.test(line.text) ? { ...line, text: `${line.text}, with its ${also}`, short: `${line.short}, with its ${also}` } : line));

/** Formats item-specific ResultLines for a single-item placement (Put only) or its Undo, scoped to its one tool. */
export function onlyLines(done: PluginDone[], only: OnlyRun, undo: boolean): ResultLine[] {
  const mine = done.filter(step => step.tool === only.tool);
  if (!mine.length) return [];
  const { source, plugin } = mine[0]!, where = toolNames[only.tool];
  const okSteps = mine.filter(step => succeeded(step.report)), changed = okSteps.some(step => step.report.changed);
  const out: ResultLine[] = [];
  if (okSteps.length) {
    const notes = okSteps.filter(step => step.report.changed).flatMap(step => step.report.notes ?? []).map(note => `; ${note.replace(/\.$/, '')}`).join('');
    const text = undo
      ? (changed ? `${only.name} back as it was in ${where}` : `${only.name} already as it was in ${where}`)
      : (changed ? `${only.name}: put in ${where}${notes}` : `${only.name} already in ${where}`);
    out.push({ source, plugin, only, ...(undo || !changed ? { part: { kind: only.kind, name: only.name } } : {}), ok: true, text, short: text });
  }
  for (const step of mine.filter(step => !succeeded(step.report))) {
    const msg = step.report.message, text = msg.startsWith(`${only.name}:`) ? `${where}: ${msg}` : `${where}, ${only.name}: ${msg}`;
    out.push({ source, plugin, only, tool: only.tool, part: { kind: only.kind, name: only.name }, ok: false, text, short: text });
  }
  return out;
}

/** Dedup scope for one click or result line: isolated Put only clicks stay scoped to their exact (kind, key). */
const scopeKey = (item: { source: string; plugin: string; only?: OnlyRun }) =>
  item.only ? `${pluginKey(item.source, item.plugin)}\u0000${item.only.kind}:${item.only.key}` : pluginKey(item.source, item.plugin);
/** Whether a later click supersedes an earlier one in the same tool: whole-tool clicks supersede all, isolated Put only clicks only the same (kind, key). */
const supersedes = (earlier: PluginClick, later: PluginClick) =>
  !later.only || (!!earlier.only && later.only.kind === earlier.only.kind && later.only.key === earlier.only.key);
/** Each click's surviving steps and stop after later superseding clicks in the same tool (shared by lastLines and runEnded). */
function survivingClicks(ran: PluginClick[]) {
  return ran.map((click, at) => {
    const after = ran.slice(at + 1);
    const there = (step: PluginDone) => (each: PluginDone) => each.source === step.source && each.plugin === step.plugin && each.tool === step.tool;
    const later = (step: PluginDone) => after.some(next => supersedes(click, next) && next.ran!.done.some(there(step)));
    const sameStop = (next: PluginClick) =>
      next.source === click.source && next.plugin === click.plugin && supersedes(click, next)
      && (!next.tool || next.tool === click.tool || (!!click.tool && next.ran!.done.some(each => each.source === click.source && each.plugin === click.plugin && each.tool === click.tool)));
    return { click, kept: (click.ran?.done ?? []).filter(step => !later(step)), stopped: click.ran?.stopped && !after.some(sameStop) ? click.ran.stopped : undefined };
  });
}

/** The latest click on this plugin in the page's list, if one is there. */
export const clickOn = (source: string, plugin: string) => market.clicks.findLast(click => click.source === source && click.plugin === plugin);
/** A plugin's switch and boxes are off: under busy, and from a click on it until the view is read back after it. */
export const pluginBusy = (source: string, plugin: string) => !!app.busy || (clickOn(source, plugin)?.state ?? 'ended') !== 'ended';

/**
 * The latest list's rows are its news, true until the plugins change or are read again: they go at a new run, at any other
 * plugin action (act), when its page is left (leaveRun), at an item list's switch for a plugin's item (app.ts runSwitches), at the person's Refresh (app.ts
 * readAgain) and with another home (resetMarket). A running list keeps them.
 */
export function endListNews(place?: RunPlace): void {
  if (!clickList.running) drop(turn => isPluginClick(turn) && (!place || turn.place === place));
}

/**
 * A plugin's one switch (pluginrecord.ts), clicked: On or Off, Add for one found in a tool, one tool's box on its page
 * unticked or ticked (`tool`), or a single part's Off switch (`only`). The click joins the page's list and waits its turn
 * there, in the run on its place (clicklist.ts runAt); a new run clears what the last one's stop and notice said.
 */
export function turnPlugin(entry: MarketplaceView, plugin: string, what: PluginTurn, tool?: HarnessId, also?: string, only?: Omit<OnlyRun, 'tool'>, scope?: PluginScope): void {
  const place = placeNow();
  const run = runAt(place === 'plugins' ? 'plugins' : `plugins:${place}`), home = app.home!.home;
  if (!clickList.turns.some(turn => turn.run === run)) { setProblem(undefined, place); clearNotice(); }
  const onlyRun: OnlyRun | undefined = only && tool ? { ...only, tool } : undefined;
  const click: PluginClick = { state: 'waiting', run, place, work: () => runClick(click, home), ended: runEnded, source: entry.source, plugin, what, tool, ...(scope ? { scope } : {}), ...(also ? { also } : {}), ...(onlyRun ? { only: onlyRun } : {}), said: aimWords(what, tool, onlyRun, scope) };
  // Its row is pinned where it is on the list (itemrow.ts Pinned), until another list or none is drawn, or Refresh (app.ts pinnedRows).
  if (market.view) pin(pinnedPlugins(entry), plugin, pluginPlace(market.view, entry, plugin));
  // The control clicked waits until it is read back; Add gives way to the switch then. The focus goes back to it at the
  // list's end if nothing else took it; after Uninstall…, whose control goes with the copy, to the result's Undo (pluginspage.ts undoButton).
  const activeId = document.activeElement?.id;
  const batchTurn = what === 'place-items' || what === 'remove-items';
  clickedLast = what === 'uninstall' || onBand(place)
    ? { place, id: 'plugins-undo' }
    : isHarnessPlugins(place)
      ? { place, harness: { source: entry.source, plugin } }
      : {
        place,
        id: onlyRun?.switchId ?? activeId?.replace(/^padd/, 'pswitch'),
        fallbackId: onlyRun?.fallbackId ?? (batchTurn ? 'plugins-undo' : undefined),
        plugin: onlyRun || (batchTurn && market.nav.plugin === plugin) ? { source: entry.source, plugin } : undefined,
      };
  join(click);
  rerender();
}
let clickedLast: { place: RunPlace; id?: string; fallbackId?: string; plugin?: { source: string; plugin: string }; harness?: { source: string; plugin: string } } | undefined;

/** What a row says of its click while it waits and while it runs: a tool's box names its tool ("Waiting to install in Codex"). */
function aimWords(what: PluginTurn, tool?: HarnessId, only?: OnlyRun, scope?: PluginScope): PluginClick['said'] {
  if (only) return { waiting: `Waiting to put ${only.name} in ${toolNames[only.tool]}`, running: `Putting ${only.name} in ${toolNames[only.tool]}…` };
  const targetNames = tool ? toolNames[tool] : Array.isArray(scope) && (what === 'place-items' || what === 'remove-items') ? andList(scope.map(each => toolNames[each])) : '';
  const name = targetNames ? ` ${targetNames}` : '';
  const [to, doing] = {
    on: ['turn on', 'Turning on'], off: ['turn off', 'Turning off'], add: ['add', 'Adding'],
    'keep-out': ['turn off in', 'Turning off in'], 'let-in': ['turn on in', 'Turning on in'],
    uninstall: ['uninstall from', 'Uninstalling from'], 'tool-off': ['turn off in', 'Turning off in'],
    'take-apart': ['take apart in', 'Taking apart in'],
    'place-items': ['put compatible items in', 'Putting compatible items in'],
    'remove-items': ['remove individual items from', 'Removing individual items from'],
  }[what];
  return { waiting: `Waiting to ${to}${name}`, running: `${doing}${name}…` };
}

/**
 * The run's end (clicklist.ts): after the home read, a run of plugin clicks has its ended-profile line worked out and its
 * result said once (whether one click or several), and focus returns to the control clicked last.
 */
function runEnded(): void {
  const list = market.clicks, lastRan = list.findLast(click => click.ran);
  const ran = lastRan ? list.filter(click => click.ran && click.run === lastRan.run) : [];
  if (!ran.length) return;
  // A click of this page's own already re-read the marketplaces view; keep it current across its home read so other buttons do not blink Reading….
  if (market.read.state === 'ready') viewFor = app.home?.readId;
  const place = lastRan!.place, last = runs.get(place);
  // A plugin that partly failed is said once, where it went and where not ("beta: installed in Claude Code, not in Codex");
  // one that went nowhere is named as failed. Isolated Put only clicks stay scoped to their own (kind, key), using surviving steps so a retry clears its earlier failure.
  const lines = lastLines(place), went = new Set(lines.filter(line => line.ok).map(scopeKey));
  const label = pluginLabeler([...lines, ...ran, ...(last?.done ?? [])]);
  const surviving = survivingClicks(ran);
  const notIn = (line: ResultLine) => [...new Set(surviving.filter(({ click }) => scopeKey(click) === scopeKey(line)).flatMap(({ kept }) => kept).filter(step => !succeeded(step.report)).map(step => toolNames[step.tool]))];
  const withNotIn = (list: ResultLine[]) => list.map(line => (line.ok && notIn(line).length ? { ...line, text: `${line.text}, not in ${andList(notIn(line))}` } : line));
  const failed = [...new Map(lines.filter(line => !line.ok && !went.has(scopeKey(line))).map(line => [scopeKey(line), line.only ? `${label(line)} (${line.only.name})` : label(line)])).values()];
  const did = ran.some(click => click.ran?.done.some(step => succeeded(step.report)));
  const profileLine = last && did ? profileUseLine(lastRan!.run.before) : undefined;
  if (last) last.profileLine = profileLine;
  const clickName = (click: PluginClick) => {
    if (click.only) return `${click.only.name} in ${toolNames[click.only.tool]}`;
    const name = label(click);
    if (click.tool) return `${name} in ${toolNames[click.tool]}`;
    const changedSame = ran.some(other => other !== click && other.source === click.source && other.plugin === click.plugin && (other.ran!.stopped || other.ran!.done.length > 0));
    return changedSame ? `${name}’s other tools` : name;
  };
  const unchanged = [...new Set(ran.filter((click, at) => !click.ran!.stopped && !click.ran!.done.length && !(click.scope && click.ran!.recorded)
    && !ran.slice(at + 1).some(later => later.source === click.source && later.plugin === click.plugin && (!click.tool || later.tool === click.tool)
      && supersedes(click, later) && (later.ran!.stopped || later.ran!.done.length > 0))).map(clickName))];
  const unchangedText = unchanged.length ? `Nothing changed for ${andList(unchanged)}.` : '';
  const oneClick = ran.length === 1 ? ran[0]! : undefined, one = oneClick?.ran;
  const oneLines = oneClick?.scope && one?.recorded && !one.done.length ? lines : one ? (oneClick?.only ? onlyLines(one.done, oneClick.only, false) : withAlso(resultLines(one.done, false), oneClick!.also)) : [];
  const oneFailed = oneLines.filter(line => !line.ok).map(line => `${label(line)}: ${line.text}`).join(' ');
  const note = noUndoNote(last, canUndo(place));
  const changedText = [resultSentence(withNotIn(lines), false, label), failed.length ? `${andList(failed)} failed.` : ''].filter(Boolean).join(' ');
  // Lead with any unchanged click so a narrow status bar keeps the news the header does not hold, and never repeat what the header already shows.
  const multi = [unchangedText, changedText ? `${changedText}${note}` : ''].filter(Boolean).join(' ') || 'Nothing changed.';
  const oneSaid = one ? resultSentence(withNotIn(oneLines), false, label) : '';
  const base = one ? (one.stopped ?? (oneSaid ? `${oneSaid}${note}` : oneFailed || `Nothing changed for ${clickName(oneClick!)}.`)) : multi;
  const full = [base, profileLine].filter(Boolean).join(' ');
  const here = showsPluginsResult(place);
  const { shown, elsewhere } = runDisplay(place);
  const headerShows = here && shown;
  // An irreversible uninstall whose page was left (header shows only "Last change: …") stays visible in the status bar;
  // a multi-click run with an unchanged click stays visible too, showing only the unchanged sentence when the header already holds the rest.
  const quiet = here && !(note && elsewhere) && (one ? !!one.stopped || !!oneFailed || shown : !lines.some(line => !line.ok) && !unchanged.length && shown);
  announce(full, quiet, undefined, undefined, !quiet && headerShows && unchangedText && !(note && elsewhere) ? unchangedText : undefined);
  const target = clickedLast?.place === place ? clickedLast : undefined;
  if (target) clickedLast = undefined;
  const samePlugin = !target?.plugin || (current()?.entry.source === target.plugin.source && market.nav.plugin === target.plugin.plugin);
  const focusLost = !document.activeElement || document.activeElement === document.body;
  if (here && target && samePlugin && focusLost && (target.id || target.harness)) {
    // Undo, a newly placed item switch, or a Harnesses Plugins tab row was off while the list ran; draw unlocked first so focus lands cleanly.
    if (target.id === 'plugins-undo' || target.plugin || target.harness) rerender();
    const usable = (id?: string) => { const el = id ? document.getElementById(id) : null; return el && !el.hasAttribute?.('disabled') && !(el as { disabled?: boolean }).disabled ? el : null; };
    const ids = target.harness ? harnessFocusIds(target.harness.source, target.harness.plugin) : [target.id, target.fallbackId];
    const focusEl = ids.map(usable).find(Boolean) ?? (target.id === 'plugins-undo' ? document.getElementById('plugins-result') : null);
    focusEl?.focus({ preventScroll: true });
    if (target.harness && focusEl && typeof focusEl.closest === 'function') scrollIntoBox(focusEl.closest('.harness-plugin') ?? focusEl, 'nearest');
  }
}

/**
 * One click, in its turn, through main (marketplaces.ts turn: recorded first, then what its table owes): its row says it runs,
 * then what main returned; then the view is read back, so its switch and marks are true and it is free again, and the home owes
 * a read at the run's end. The last reversible click to end holds the one Undo (a refused click with no change and no reversal
 * preserves an earlier surviving Undo across places). A click another home dropped (resetMarket) is passed over.
 */
async function runClick(click: PluginClick, home: string): Promise<void> {
  if (!clickList.turns.includes(click)) return;
  const before = profilesBefore();
  click.run.before ??= before;
  const view = market.view;
  const workingTools = click.tool ? [click.tool] : Array.isArray(click.scope) && (click.what === 'place-items' || click.what === 'remove-items') ? click.scope : view?.tools ?? [];
  market.working = { source: click.source, plugin: click.plugin, tools: workingTools };
  rerender();
  const onlyArg = click.only ? { kind: click.only.kind, key: click.only.key } : undefined;
  const pendingTurn = click.scope ? api().turnPlugin(click.source, click.plugin, click.what, click.tool, home, onlyArg, undefined, click.scope)
    : api().turnPlugin(click.source, click.plugin, click.what, click.tool, home, onlyArg);
  const result = await pendingTurn.catch((): PluginTurnResult => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
  if (!clickList.turns.includes(click)) return;
  // If × ended the run while this click was running, the new run it moved to still compares with before this click ran.
  click.run.before ??= before;
  oweHomeRead();
  click.ran = result;
  market.working = undefined;
  const only = click.only, stopTool = only?.tool ?? click.tool;
  const stop = result.stopped ? { stop: { source: click.source, plugin: click.plugin, ...(only ? { only } : {}), ...(stopTool ? { tool: stopTool } : {}), ok: false, text: result.stopped, short: result.stopped } } : {};
  const changed = result.done.some(step => succeeded(step.report) && step.report.changed);
  const refused = !!result.stopped || result.done.some(step => !succeeded(step.report));
  const hasBack = !!result.back?.length, recorded = !!result.recorded;
  const hasTurn = only ? hasBack : hasBack || recorded || (!!result.back && changed);
  const prev = runs.get(click.place);
  // Retire earlier results for this plugin only once this act actually changed something; a refusal leaves other places' Undo intact.
  if (changed || hasBack || recorded) retire(click.plugin, { source: click.source });
  const isBatchNoOp = click.what === 'place-items' || click.what === 'remove-items';
  const keptTurn = !changed && !hasBack && !recorded && (refused || !!only || isBatchNoOp) && prev && !prev.undo && prev.home === home && prev.turn?.back.length ? prev.turn : undefined;
  const madeTurn = !keptTurn && hasTurn ? { source: click.source, plugin: click.plugin, before: result.before ?? null, back: result.back!, ...(only ? { only } : {}) } : undefined;
  if (madeTurn) turnMeta.set(madeTurn, { click, tool: click.tool, libPrep: !only && hasLibPrepOnly(result.done, result.back!), madeDone: result.done });
  // Save a destinations-only change through the existing record-only Undo path (only for Sync to all / Only in `on`).
  const onlyRecord = click.what === 'on' && click.scope && recorded && !hasBack && !changed && madeTurn;
  const turn = onlyRecord ? { turns: [onlyRecord], recordLines: [{ source: click.source, plugin: click.plugin,
    ok: true, text: 'destinations saved', short: 'destinations saved' }] }
    : keptTurn ? { turn: keptTurn } : madeTurn ? { turn: madeTurn } : {};
  const onlyStops = !hasTurn && only ? onlyLines(result.done, only, false) : [];
  const done = !hasTurn && only ? (keptTurn ? prev!.done : []) : result.done;
  setRun({ done, undo: false, home, place: click.place, ...(click.also ? { also: click.also } : {}), ...stop, ...(onlyStops.length ? { stops: onlyStops } : {}), ...turn }, click.place);
  if (clickList.turns.some(turn => turn.run === click.run && turn.state === 'waiting')) {
    const label = pluginLabeler(result.done), display = runDisplay(click.place), note = noUndoNote(display.last, canUndo(click.place));
    const said = resultSentence(only ? onlyLines(result.done, only, false) : withAlso(resultLines(result.done, false), click.also), false, label);
    const nothing = only ? `${only.name} in ${toolNames[only.tool]}` : click.tool ? `${label(click)} in ${toolNames[click.tool]}` : label(click);
    announce(result.stopped ?? (said ? `${said}${note}` : `Nothing changed for ${nothing}.`), showsPluginsResult(click.place) && !result.stopped && !(note && display.elsewhere) && display.shown);
  }
  rerender();
  // Read again as the page's view was: one read for a read-only page (the hooks page's) writes nothing, a first plugins record included.
  const local = viewLocal, next = await api().plugins(false, undefined, local).catch(() => null);
  viewFor = app.home?.readId;
  if (next) showView(next, local);
  else failPageData(market.read);
}

const ranFor = (last: LastRun) => market.clicks.filter(click => click.ran && click.place === (last.place ?? 'plugins'));

/**
 * What the toolbar and the problems band say of the last run: while the latest list's rows are there, every click of it together
 * (a click main stopped is its plugin's line); else the last run's own, with its click's stop (LastRun stop). The one Undo stays
 * the last run's (undoOps).
 */
export function lastLines(place: RunPlace = placeNow()): ResultLine[] {
  const last = runs.get(place), ran = last ? ranFor(last) : [];
  if (!last || !ran.length) {
    return last ? [
      ...(last.turn?.only ? onlyLines(last.done, last.turn.only, last.undo) : withAlso(resultLines(last.done, last.undo), last.undo ? undefined : last.also)),
      ...(last.recordLines ?? []),
      ...(last.stop ? [last.stop] : []),
      ...(last.stops ?? []),
    ] : [];
  }
  // One clause a tool: a later whole-tool click supersedes earlier clicks in that tool, while isolated Put only clicks supersede only the same (kind, key).
  return [...last.recordLines ?? [], ...survivingClicks(ran).flatMap(({ click: { source, plugin, also, only, tool }, kept, stopped }) => [
    ...(only ? onlyLines(kept, only, false) : withAlso(resultLines(kept), also)),
    ...(stopped ? [{ source, plugin, ...(only ? { only } : {}), ...(only?.tool ?? tool ? { tool: only?.tool ?? tool } : {}), ok: false, text: stopped, short: stopped }] : []),
  ])];
}

/** Reload advice for the Plugins page's current run, settled chronologically so a later removal cancels an earlier write. */
export const runReloads = (place: RunPlace = placeNow()): ReloadAdvice => {
  const last = runs.get(place), ran = last ? ranFor(last) : [];
  return reloadAdvice(settleReloads(pluginReloads(last && ran.length ? ran.flatMap(click => click.ran!.done) : last?.done ?? [])), toolWays());
};

/** Whether a result's `(source, plugin)` belongs to the open plugin page `(entry, openName)`, including Anthropic Directory bound aliases (`st.directory`). */
export function matchesOpenPlugin(entry: MarketplaceView | undefined, openName: string, target: { source: string; plugin: string }): boolean {
  if (target.plugin === openName && (!entry || target.source === entry.source)) return true;
  const states = entry?.states[openName];
  if (!states) return false;
  return Object.entries(states).some(([tool, st]) => {
    if (st?.state !== 'installed' || !st.directory) return false;
    const at = st.directory.lastIndexOf('@');
    if (at <= 0 || st.directory.slice(0, at) !== target.plugin) return false;
    const boundMarket = st.directory.slice(at + 1);
    const install = app.home?.pluginItems?.find(each => each.tool === tool && each.plugin === target.plugin && each.marketName === boundMarket);
    return target.source === '' || (!!install?.source && sameSource(install.source, target.source));
  });
}

/**
 * One rule for where a run's result shows (header on Plugins and a tool's Plugins tab, band on the hooks page and Instructions),
 * shared by pluginspage.ts and the status-bar quiet check so a result is never dropped from both.
 */
export function runDisplay(place: RunPlace = placeNow()) {
  const last = runs.get(place), lines = last ? lastLines(place) : [];
  const openName = place === 'plugins' ? market.nav.plugin : undefined;
  const openEntry = openName ? current()?.entry : undefined;
  const elsewhere = !!last && (last.reread || (!!openName && !lines.some(line => matchesOpenPlugin(openEntry, openName, line))));
  const advice = !last || elsewhere ? { text: '', items: [] } : runReloads(place);
  const hasUndo = canUndo(place), failed = last ? shortOf(lines, last.unreached).items.length > 0 : false, hasOk = lines.some(line => line.ok), hasNotes = !!last?.notes?.length;
  const shown = !!last && (onBand(place)
    ? hasOk || failed || !!last.profileLine || !!problems.get(place) || hasNotes
    : ((hasOk || failed) && (hasUndo || failed || hasNotes || advice.items.length > 0 || !!last.profileLine || consequentialRun(last))) || hasUndo);
  return { last, lines, elsewhere, advice, shown };
}

/**
 * Each click of the place's run, then each step it did, by plugin and tool (a whole switch's click has none), in the order made:
 * the hooks page and Instructions say the run under that tool's rows while they are drawn there (hookspage.ts runUnder).
 */
export function runTouches(place: RunPlace = placeNow()): { source: string; plugin: string; tool?: HarnessId }[] {
  const last = runs.get(place);
  return last ? [...ranFor(last), ...last.done] : [];
}

/**
 * The Undo of a plugin's switch or bulk selection (or "Undo the rest" after it):
 * reverses plugins in reverse execution order using each plugin's own `before` and `back`, keeping only unfinished
 * entries/operations (including a stopped record-only restore) for "Undo the rest". Where a plugin's later turn is left
 * unfinished, its earlier turns wait with it, in order, so an earlier `before` is never put back ahead of a later one.
 */
const undoTurns = (last: LastRun, sourceEntries: PluginTurnUndo[], single = false) => {
  const startedFocus = document.activeElement, startedId = startedFocus?.id;
  return act('undoing', async () => {
  stopPluginSelect();
  const home = app.home!.home, place = last.place ?? 'plugins';
  const entries = !last.undo && !single ? [...sourceEntries].reverse() : sourceEntries;
  setProblem(undefined, place);
  const done: PluginDone[] = [];
  const recordLines: ResultLine[] = [];
  const stops: ResultLine[] = [];
  const remaining: PluginTurnUndo[] = [];
  const unreached: { source: string; plugin: string }[] = [];
  const waiting = new Set<string>();
  let homeStop: string | undefined;
  let singleStop: ResultLine | undefined;
  try {
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i]!;
      if (waiting.has(pluginKey(item.source, item.plugin))) { remaining.push(item); continue; }
      market.working = { source: item.source, plugin: item.plugin, tools: [...new Set(item.back.map(op => op.tool))] };
      rerender();
      let result: { stopped?: string; done: PluginDone[] };
      try {
        result = await api().undoPluginTurn(item.source, item.plugin, item.before, item.back, home);
      } catch {
        const msg = 'That could not finish. Click Refresh to see where things stand.';
        if (!single) stops.push({ source: item.source, plugin: item.plugin, ok: false, text: msg, short: msg });
        remaining.push(...entries.slice(i));
        unreached.push(...entries.slice(i + 1).map(each => ({ source: each.source, plugin: each.plugin })));
        homeStop = msg;
        break;
      }
      done.push(...result.done);
      if (item.back.length === 0) {
        if (result.stopped) {
          remaining.push(...entries.slice(i));
          if (!single) stops.push({ source: item.source, plugin: item.plugin, ok: false, text: result.stopped, short: result.stopped });
          unreached.push(...entries.slice(i + 1).map(each => ({ source: each.source, plugin: each.plugin })));
          homeStop = result.stopped;
          break;
        }
        recordLines.push({ source: item.source, plugin: item.plugin, ok: true, text: 'back as it was', short: 'back as it was' });
      } else {
        const left = notUndone(item.back, result.done);
        if (left.length) { remaining.push({ ...item, back: left }); waiting.add(pluginKey(item.source, item.plugin)); }
        if (result.stopped) {
          remaining.push(...entries.slice(i + 1));
          const stopTool = stoppedTool(result.stopped, [...new Set(item.back.flatMap(op => op.tools ?? [op.tool]))]);
          if (single) {
            if (stopTool && !result.done.some(step => !succeeded(step.report))) {
              singleStop = { source: item.source, plugin: item.plugin, tool: stopTool, ok: false, text: result.stopped, short: result.stopped };
            }
          } else if (!result.done.some(step => !succeeded(step.report))) {
            stops.push({ source: item.source, plugin: item.plugin, ...(stopTool ? { tool: stopTool } : {}), ok: false, text: result.stopped, short: result.stopped });
          }
          unreached.push(...entries.slice(i + 1).map(each => ({ source: each.source, plugin: each.plugin })));
          homeStop = result.stopped;
          break;
        }
      }
    }
  } finally {
    market.working = undefined;
    if (single && last.turn) {
      const rest = remaining[0]?.back ?? [];
      const otherLeft = singleStop && rest.some(op => op.tool !== singleStop!.tool) ? [{ source: singleStop.source, plugin: singleStop.plugin }] : [];
      setRun({ done, undo: true, home, place, rest, turn: last.turn, ...(singleStop ? { stop: singleStop } : {}), ...(otherLeft.length ? { unreached: otherLeft } : {}) }, place);
      setProblem(singleStop ? undefined : homeStop, place);
    } else {
      setRun({
        done, undo: true, home, place,
        turns: remaining,
        ...(recordLines.length ? { recordLines } : {}),
        ...(stops.length ? { stops } : {}),
        ...(unreached.length ? { unreached } : {}),
      }, place);
      const unrun = [...new Map(unreached.map(each => [pluginKey(each.source, each.plugin), pluginLabel(each.source, each.plugin, done)])).values()];
      setProblem(homeStop && unrun.length ? `Stopped before ${andList(unrun)}: ${homeStop}` : undefined, place);
    }
    await readAgain();
  }
  // Focus returns to the single plugin or item switch undone (or Undo the rest / Select after a bulk Undo on Plugins),
  // unless the person deliberately moved focus elsewhere while Undo was pending.
  if (single && last.turn && showsPluginsResult(place)) {
    const entry = market.view?.marketplaces.find(each => each.source === last.turn!.source);
    const at = entry ? market.view!.marketplaces.indexOf(entry) : -1, only = last.turn.only;
    if (only && place === 'plugins') {
      const active = document.activeElement;
      const restore = !active || active === document.body || active.id === 'plugins-undo';
      if (restore && entry && current()?.entry.source === entry.source && market.nav.plugin === last.turn.plugin) {
        rerender();
        const itemId = `pitem-${at}-${last.turn.plugin}-${only.tool}-${only.kind}-${only.key}`;
        const nextId = document.getElementById(itemId) && market.view?.canWrite && !(app.home && whyKindReadOnly(app.home, pageOfPart[only.kind])) ? itemId : only.fallbackId;
        if (nextId) focusWhenDone(nextId);
      }
    } else {
      const tool = entries[0]?.back?.[0]?.tool ?? (place.startsWith('instructions:') ? place.slice(13) as HarnessId : undefined);
      if (onBand(place) && tool) {
        const active = document.activeElement;
        const moved = !!active && active !== document.body && active !== document.documentElement && active !== startedFocus && (!startedId || active.id !== startedId);
        if (!moved && !homeStop && !remaining.length && done.every(step => succeeded(step.report)) && place !== 'hooks') reopenFold?.(place, tool);
        focusWhenDone([sessionOffId(tool, last.turn.source, last.turn.plugin), 'plugins-undo', 'plugins-result']);
      } else if (isHarnessPlugins(place)) {
        focusWhenDone(harnessFocusIds(last.turn.source, last.turn.plugin));
      } else {
        focusWhenDone(`${entry && foundIn(market.view!, entry, last.turn.plugin).length ? 'padd' : 'pswitch'}-${market.nav.plugin ? 'page-' : ''}${at}-${last.turn.plugin}`);
      }
    }
  } else if (showsPluginsResult(place) && place === 'plugins') {
    focusWhenDone(canUndo(place) ? 'plugins-undo' : 'plugins-select');
  }
  const lines = lastLines(place);
  return problems.get(place) ?? (resultSentence(lines, true, pluginLabeler([...lines, ...done])) || homeStop || 'Nothing changed.');
  });
};

/** Whether another listed marketplace (or another entry in `extra`) shares this plugin's title or name. */
export function titleShared(source: string, plugin: string, extra: { source: string; plugin: string }[] = []): boolean {
  const markets = market.view?.marketplaces ?? [];
  const entry = markets.find(each => each.source === source);
  const title = (entry?.plugins.find(each => each.name === plugin)?.displayName ?? plugin).toLowerCase();
  return markets.some(each => each.source !== source && each.plugins.some(other => other.name === plugin || (other.displayName ?? other.name).toLowerCase() === title))
    || extra.some(other => other.source !== source && other.plugin === plugin);
}

/** A marketplace’s label: its title, with its short source (or full source) when another listed marketplace shares that title. */
export function marketWhere(entry: MarketplaceView): string {
  const title = marketTitle(entry), same = (market.view?.marketplaces ?? []).filter(other => other.source !== entry.source && marketTitle(other).toLowerCase() === title.toLowerCase());
  if (!same.length) return title;
  const tag = entry.sourceLabel && entry.sourceLabel !== title && !same.some(other => other.sourceLabel === entry.sourceLabel) ? entry.sourceLabel : entry.source;
  return tag && tag !== title ? `${title} · ${tag}` : title;
}

/** A plugin's name in a result or Undo, with its marketplace in parentheses when another marketplace shares its title or name. */
export function pluginLabel(source: string, plugin: string, extra: { source: string; plugin: string; marketName?: string }[] = []): string {
  if (!titleShared(source, plugin, extra)) return plugin;
  const entry = market.view?.marketplaces.find(each => each.source === source);
  const where = entry ? marketWhere(entry) : extra.find(each => each.source === source && each.marketName)?.marketName;
  return where ? `${plugin} (${where})` : plugin;
}

/** Label callback for resultSentence and header/band rendering over a run's entries. */
export const pluginLabeler = (extra: { source: string; plugin: string; marketName?: string }[] = []) =>
  (part: { source: string; plugin: string }) => pluginLabel(part.source, part.plugin, extra);

/** Attributes each single-turn reversal to the click and done-list that supplied it (and whether it only staged Library preparation). */
const turnMeta = new WeakMap<PluginTurnUndo, { click?: PluginClick; tool?: HarnessId; libPrep: boolean; madeDone?: PluginDone[] }>();
const hasLibPrepOnly = (done: PluginDone[], back: PluginOp[]) =>
  back.some(op => op.action === 'items-back' && (op.items?.length ?? 0) > 0)
  && back.every(op => (op.action === 'items-back' && (op.items?.length ?? 0) > 0) || op.action === 'cleanup-items')
  && done.length > 0 && done.every(step => step.action === 'install-items' && step.report.outcome === 'held' && !step.report.changed);

/** Whether `last`'s Undo reverses Library preparation alone (with `currentOnly`, only when `last` itself performed it). */
export function isLibraryPrepTurn(last: LastRun | undefined, currentOnly = false): boolean {
  if (!last || last.undo || !last.turn || last.turn.only) return false;
  const meta = turnMeta.get(last.turn);
  if (meta) {
    if (!meta.libPrep) return false;
    if (!currentOnly) return true;
    const ran = ranFor(last);
    return meta.madeDone === last.done && (!ran.length || ran.at(-1) === meta.click);
  }
  return hasLibPrepOnly(last.done, last.turn.back);
}

/**
 * Undo's label: "Undo the rest" after an Undo that didn't finish; "Undo Library changes" when a blocked item placement
 * only staged Library state; with the click it reverses ("Undo gamma", "Undo gamma in Codex" for a box on the Plugins page;
 * on a tool's own Plugins tab the tool is not repeated) when the sentence beside it names more than that one click (or names
 * a different click's refusal); else "Undo".
 */
export function undoLabel(place: RunPlace = placeNow(), alwaysName = false): string {
  const last = runs.get(place), ran = last ? ranFor(last) : [];
  if (last?.undo) return 'Undo the rest';
  if (!last?.turn) return 'Undo';
  const meta = turnMeta.get(last.turn);
  const sameOnly = (a?: OnlyRun, b?: OnlyRun) => !!a === !!b && (!a || (a.kind === b!.kind && a.key === b!.key && a.tool === b!.tool));
  const click = meta?.click ?? ran.findLast(each => each.source === last.turn!.source && each.plugin === last.turn!.plugin && sameOnly(each.only, last.turn!.only));
  const tool = last.turn.only?.tool ?? meta?.tool ?? click?.tool;
  const inTool = tool && place === 'plugins' ? ` in ${toolNames[tool]}` : '';
  const what = last.turn.only ? last.turn.only.name : pluginLabel(last.turn.source, last.turn.plugin, [...ran, ...(last.done ?? [])]);
  const more = alwaysName || ran.length > 1 || (ran.length === 1 && click !== ran[0]) || (!!meta && meta.madeDone !== last.done);
  if (isLibraryPrepTurn(last)) return more ? `Undo Library changes for ${what}` : 'Undo Library changes';
  return more ? `Undo ${what}${inTool}` : 'Undo';
}

/** Undo, or "Undo the rest": the last run's way back, by the route that made it (turnPlugin, turnPluginsBulk, or applyPluginOps). */
export function undoLast(): void {
  const last = market.lastRun;
  stopPluginSelect();
  if (last?.turns?.length) void undoTurns(last, last.turns);
  else if (last?.turn) void undoTurns(last, [{ ...last.turn, back: last.undo ? last.rest ?? [] : last.turn.back }], true);
  else void applyPluginOps(undoOps(), true, last?.place);
}

/** × on the run's result in the header: it goes, and its problem lines with it, and the run of clicks ends (clicklist.ts endRun). */
export function closeRun(): void { endRun(); clearRun(); }
/**
 * Whether the app's result `outcome`, said on the page of the run's place and not in the status bar, is the newer result there: any
 * such result, with an action of its own (Add back) or none, in the header or in a band, so the run's goes (app.ts tell) and one
 * result stands in a place at a time. How the header draws it is pluginspage.ts pluginsResult's.
 */
export const overRun = (outcome: Outcome | undefined): boolean => outcomeAtPlace(outcome) && !saidInStatusBar(outcome!);
/** Whether `outcome` renders in the header in place of `market.lastRun` (shared by pluginspage.ts and pluginparts.ts). */
export const outcomeReplacesRun = (outcome: Outcome | undefined): boolean =>
  overRun(outcome) && (!outcome!.act || !!outcome!.rows?.length || !!outcome!.band);
const clearRun = (place: RunPlace = placeNow()) => { runs.delete(place); problems.delete(place); retryAdds.delete(place); };
/** Whether `place`'s run is said in the header with no problem line and no notes: the one that goes when he leaves it or reads again. */
const cleanInHeader = (place: RunPlace): boolean => {
  const last = runs.get(place);
  return !onBand(place) && !!last && !problems.get(place) && !last.notes?.length && lastLines(place).every(line => line.ok);
};
/**
 * The run's clean result in the header (cleanInHeader) goes with its Undo when he leaves its place: asked by app.ts leaveResults
 * before the place changes, a page or a tool or tab on Harnesses (a tool's Plugins tab is left by a tab change too). Leaving
 * Harnesses (`everyTool`) takes every tool's Plugins tab's, not only the one on screen. One with a problem line, or said in a band,
 * stays with its place.
 */
export function leaveRun(everyTool = false): void {
  const here = pluginsResultPlace();
  for (const place of everyTool ? [...runs.keys()].filter(isHarnessPlugins) : here ? [here] : []) {
    if (cleanInHeader(place)) { endListNews(place); clearRun(place); }
  }
}

/** Whether the last run has anything to undo in the open home (including a record-only turn in `turns` with empty `back`). */
export function canUndo(place: RunPlace = placeNow()): boolean {
  const last = runs.get(place);
  if (!last || last.home !== app.home?.home) return false;
  return last.turns ? last.turns.length > 0 : undoOps(place).length > 0;
}

/** The way back from the last run, while it is for the home on screen: its reversal (a switch's or bulk run's, as main gave it), or what an Undo didn't get to. */
export function undoOps(place: RunPlace = placeNow()): PluginOp[] {
  const last = runs.get(place);
  if (!last || last.home !== app.home?.home) return [];
  if (last.turns) return last.turns.flatMap(each => each.back);
  return last.undo ? last.rest ?? [] : last.turn?.back ?? reverse(last.done);
}

// ---------- A plugin's turn from a tool's line in the Library (pluginline.ts) ----------

/** Thin state wrappers over pluginresolve.ts snapshot lookups (wantView stays here). */
export const listingOf = (plugin: string, marketName: string | undefined, source?: string): MarketplaceView | undefined =>
  listingIn(market.view, plugin, marketName, source);
export const lineBox = (plugin: string, marketName: string, source: string | undefined, tool: HarnessId) =>
  lineBoxIn(market.view, plugin, marketName, source, tool);
export function lineFacts(kind: PartKind, plugin: string, marketName: string, tool: HarnessId, through?: PluginItemAt, installed?: InstalledPlugin, withYours = true, knownSource?: string | null): PluginLineFact {
  wantView(app.home?.readId);
  return pluginLineFacts(app.home, market.view, kind, plugin, marketName, tool, through, installed, withYours, knownSource);
}

/** The home readId this page's view matches; set by wantView, loadPlugins (when given a readId), readAgain (for the returned home), runClick, and runEnded (when ready after a click), and cleared on home switch (resetMarket). */
let viewFor: number | undefined;
let viewLocal = false;
/** Whether this page's view is the one read for the home on screen (wantView), so a press may act on what it says: not while read again, or after a read failed. */
export const viewCurrent = () => market.read.state === 'ready' && viewFor === app.home?.readId;
/** While a plugin's item is open in the Library, the status bar menu, or a hooks strip needs it, its lines need this page's view: read once for each read of the home (`local`: disk-only read for read-only hooks views). */
export function wantView(readId: number | undefined, local = false): void {
  if (viewFor === readId && (!viewLocal || local)) return;
  viewFor = readId;
  viewLocal = local;
  market.read.state = 'reading';
  // Asked while the page is drawn: the read starts after the drawing.
  queueMicrotask(() => void loadPlugins(false, readId, local));
}

/**
 * A line's click: the home it is made in, the plugin as listed (`source`, the listing's own spelling), the tool, and the item whose line
 * it is (`item`), with the names his own there it said stay his (`yours`). Install, Put its items here and Turn the plugin on are
 * its box ticked (`let-in`); Put only <item> here is that tick with the one item to put (`only`: pluginline.ts LineControl); Turn
 * the plugin off is its box unticked (`keep-out`); Uninstall… is the tool's own uninstall (`uninstall`, pluginparts.ts uninstallControl's
 * confirm). `fromProfile`: pressed for a held profile (on Profiles or from the status-bar menu), so stillOnFromProfiles notes it after
 * Undo switch. Where it was pressed is the click's (LineClick `at`).
 */
export interface LineAim {
  home: string; source: string; marketName: string; plugin: string; tool: HarnessId; act: 'install' | 'place' | 'place-items' | 'keep-out' | 'let-in' | 'uninstall' | 'take-apart'; item: PartRef; yours?: PartRef[];
  only?: Pick<YourName, 'kind' | 'key'>;
  /** PluginDetail.reviewRevision shown before confirming a broader placement or install. */
  reviewed?: string;
  /** Installed non-placeable parts that stop on take-apart ("2 hooks and 1 command"), captured before uninstall removes the copy. */
  stoppedParts?: string;
  /** Confirmed take-apart material consequences verified by main immediately before uninstall. */
  confirm?: TakeApartConfirm;
  fromProfile?: boolean;
}
/** Focus ownership and destination for an outcome applied through `applyOutcome`. */
export interface FocusTarget {
  openers?: readonly string[]; allowBody?: boolean;
  to: readonly string[] | ((where: 'line' | 'header', drawn: Element | null, rest: boolean) => readonly string[]);
  guard?: () => boolean; after?: (where: 'line' | 'header', targets: readonly string[]) => void;
}
/** Pre-draw row migration returned when a line act or Undo moves its open row (matrix.ts keepOpenAcross / keepOpenBack). */
export interface LineHandoff { reveal: () => Promise<boolean>; focusTarget?: FocusTarget }
/** Named options for `turnFromLine` and `LineResult.undo`. */
export interface UndoLineOptions { shown?: RowOpening; handoff?: (stored: LineResult) => LineHandoff | undefined; reveal?: (drawn: Element) => void; focusTarget?: FocusTarget }
export interface LineOptions extends Omit<UndoLineOptions, 'shown'> { placement?: 'line' | 'header'; headerUndoTarget?: FocusTarget; onChanged?: () => OutcomeCompletion | undefined }
/** What `applyOutcome` publishes, draws, reveals, and focuses through one seam. */
export type CompletionOutcome =
  | { kind: 'line' | 'header'; result: LineResult; at: ActionPlace; done: PluginDone[]; check?: { checkProfile?: boolean; before?: ProfilesBefore }; headerNote?: string; handoff?: (stored: LineResult) => LineHandoff | undefined; reveal?: (drawn: Element) => void; headerUndoTarget?: FocusTarget }
  | { kind: 'deferred-line'; stored: LineResult; prepare: () => void; reveal: () => Promise<boolean> }
  | { kind: 'reopen'; reopen: () => void; reveal?: () => void };
export interface OutcomeCompletion { outcome: CompletionOutcome; focusTarget?: FocusTarget }
interface LineClick extends Turn { aim: LineAim; tools?: HarnessId[]; opts?: LineOptions; at: ActionPlace }
const isLineClick = (turn: Turn): turn is LineClick => 'aim' in turn;
const LINE_WORDS: Record<LineAim['act'], { waiting: string; running: string; done: string; not: string }> = {
  install: { waiting: 'Waiting to install', running: 'Installing', done: 'Installed', not: 'Not installed in' },
  place: { waiting: 'Waiting to put its items', running: 'Putting its items', done: 'Put', not: 'Not put in' },
  'place-items': { waiting: 'Waiting to put compatible items', running: 'Putting compatible items', done: 'Put', not: 'Not put in' },
  'keep-out': { waiting: 'Waiting to turn off', running: 'Turning off', done: 'Turned off', not: 'Not turned off in' },
  'let-in': { waiting: 'Waiting to turn on', running: 'Turning on', done: 'Turned on', not: 'Not turned on in' },
  uninstall: { waiting: 'Waiting to uninstall', running: 'Uninstalling', done: 'Uninstalled', not: 'Not uninstalled from' },
  'take-apart': { waiting: 'Waiting to take apart', running: 'Taking apart', done: 'Taken apart', not: 'Not taken apart in' },
};
/** What a line's click acts on, and where: "alpha in Copilot CLI", "alpha from Claude Code" (Uninstall…), "triage in Pi" (Put only), "of alpha in Pi" (a placement running). */
const lineWhat = (aim: LineAim, running: boolean) => {
  const what = aim.only && aim.act !== 'take-apart' ? aim.item.name : aim.act !== 'place' && aim.act !== 'place-items' ? aim.plugin : running ? `of ${aim.plugin}` : '';
  return [what, aim.act === 'uninstall' ? 'from' : 'in', toolNames[aim.tool]].filter(Boolean).join(' ');
};

/**
 * A line's result: what its act did, with the one next step the tool needs (reload.ts reloadAdvice, as the header's chips say it),
 * and its Undo. ONE LIFETIME: one per plugin per marketplace, for the home its act ran in, on its item's line in its tool whatever row shows that
 * item, until he closes it, an act on that plugin starts from any page (retire), he presses Refresh (forgetResults) or the home
 * changes (resetMarket); only at the place it was pressed (`at`: a page, and on Harnesses a tool and tab; its Undo's, where that was
 * pressed) where it landed while he was elsewhere or its run reached beyond its line's tool (`bound`). Told in that place's header or
 * band (the Library's header, Profiles' band, a tool's tab's header) when that line isn't on screen there as the act ends, or held for
 * his return to it (app.ts tellAt) when he has left it (`told`); its line shows it once that place no longer does, never both at once.
 */
export { pluginTargetKey, type PluginLineFact, type PluginTarget };
export const samePluginTarget = (aim: Pick<LineAim, 'plugin' | 'marketName' | 'source'>, from?: PluginTarget) =>
  !!from && (!!from.source || !!from.marketName)
  && (!from.plugin || aim.plugin === from.plugin)
  && (from.source && aim.source ? sameSource(aim.source, from.source) : !!from.marketName && aim.marketName === from.marketName);
const sameEntry = (entry: { plugin: string; source?: string }, plugin: string, source?: string) =>
  entry.plugin === plugin && (!source || !entry.source || sameSource(entry.source, source));
/** One drawn opening of a row (matrix.ts): its id and monotonic opening number, used to keep an unlinked Undo Put only result on that opening alone. */
export type RowOpening = { row: string; opening: number };
/**
 * A line's result (one per plugin per marketplace); `rest`: its Undo is what an Undo didn't finish (notUndone), Undo the rest; `at`:
 * where it was pressed; `bound`: drawn on a line only there, as it landed while he was elsewhere, or its run reached tools beside its
 * line's (a Library Off that took items placed alone elsewhere out), whose Undo stays where it was made. `lineWords`: what its line
 * says where that differs from `words`, the header's, the status bar's and the announcement's (Put only's and its Undo's leave out the
 * item, which its row names: "Put in Copilot CLI."). `undo`: given the drawn row opening whose line it was pressed on (matrix.ts
 * resultLine), the Undo captures that opening and visit at the click (`shownOn`), matching only while the row stays open on that same
 * opening and visit with no plugin target supplied (a Put only's Undo leaves its item unlinked: resultOn).
 */
export interface LineResult { aim: LineAim; at?: ActionPlace; bound?: true; words: string; lineWords?: string; next: string; reloads?: ReloadItem[]; failed: boolean; profileLine?: string;
  undo?: (opts?: UndoLineOptions) => void; shownOn?: { row: string; opening: number; visit: number }; rest?: true; told?: Outcome }
let results: LineResult[] = [];
/**
 * The result a tool's line on an item shows now, if any (matrix.ts pluginLine, detailToolLine): qualified by marketplace (an absent
 * target matches nothing unless this exact drawn opening on the same visit is where an Undo was pressed: `shown`, LineResult `shownOn`).
 */
export const resultOn = (tool: HarnessId, item: PartRef, from?: PluginTarget, shown?: RowOpening) => results.find(each => each.aim.tool === tool && samePart(each.aim.item, item)
  && (from ? samePluginTarget(each.aim, from) : !!shown && shown.opening > 0 && each.shownOn?.row === shown.row && each.shownOn.opening === shown.opening && each.shownOn.visit === app.visit)
  && !(each.bound && !(each.at && atPlace(each.at))) && !(each.told && app.outcome === each.told));
/** Whether `stored` is still a live line result (not retired or closed, and if held in the header, still the active header outcome). */
export const isLiveResult = (stored: LineResult): boolean =>
  results.includes(stored) && (!stored.told || app.outcome === stored.told);
/** × on a line's result, or the header's copy of it. */
export function closeLineResult(result: LineResult): void {
  results = results.filter(each => each !== result);
  if (app.outcome === result.told) app.outcome = undefined;
  rerender();
}
/** He pressed Refresh (app.ts readAgain): every line's result goes. */
export const forgetResults = () => { results = []; };
/**
 * Clears a plugin's earlier results and their Undo on its line, in the header (an Outcome naming it in `plugins`), and in the
 * Plugins page's last run where it was that plugin's — only that plugin's (and only that marketplace's when `from` names one).
 * A box's or switch's click (`runClick`) retires once it has changed something; a Library line's click (`runLine`), Update
 * (`applyPluginOps`), the bulk switch (`turnPluginsBulk`), a catalog install (`installCatalogPlugin`), and the item lists'
 * plugin switches (`app.ts runSwitches`) retire as they start.
 */
export function retire(plugin: string, from?: { source?: string; marketName?: string }): void {
  const qualified = !!(from?.source || from?.marketName);
  results = results.filter(each => !(qualified ? samePluginTarget(each.aim, { plugin, ...from }) : each.aim.plugin === plugin));
  const tag = qualified ? pluginTargetKey({ plugin, source: from?.source ?? '', marketName: from?.marketName ?? '' }) : undefined;
  if (app.outcome?.plugins?.some(each => (tag ? each === tag || each === plugin : each === plugin || each.startsWith(`${plugin}@`)))) app.outcome = undefined;
  for (const [place, run] of runs) {
    if (run.turns) {
      if (run.turns.some(each => sameEntry(each, plugin, from?.source)) || run.done.some(step => sameEntry(step, plugin, from?.source)) || run.recordLines?.some(line => sameEntry(line, plugin, from?.source))) {
        const turns = run.turns.filter(each => !sameEntry(each, plugin, from?.source));
        if (turns.length) runs.set(place, { ...run, turns });
        else runs.delete(place);
      }
    } else if ((run.turn && sameEntry(run.turn, plugin, from?.source)) || run.done.some(step => sameEntry(step, plugin, from?.source))) {
      runs.delete(place);
    }
  }
}

/** What a tool's line says while a click on its plugin in its tool waits or runs, on every row of the plugin's items. */
export function lineBusy(plugin: string, marketName: string, tool: HarnessId): string | undefined {
  const click = clickList.turns.filter(isLineClick).findLast(turn => turn.state !== 'ended' && turn.aim.plugin === plugin && turn.aim.marketName === marketName && (turn.tools?.includes(tool) ?? turn.aim.tool === tool));
  if (!click) return undefined;
  const aim = { ...click.aim, tool }, words = LINE_WORDS[aim.act];
  // Put only <item> here waits and runs as "Waiting to put triage in Pi…": its own words, not a placement's.
  const [waiting, running] = aim.only && aim.act !== 'take-apart' ? ['Waiting to put', 'Putting'] : [words.waiting, words.running];
  if (click.state === 'waiting') return `${waiting} ${lineWhat(aim, false)}…`;
  return `${running} ${lineWhat(aim, true)}…${aim.act === 'install' ? ' This can take a few minutes.' : ''}`;
}

/**
 * A line's click (pluginline.ts: Install the plugin, Put its items here, Turn the plugin on or off; from Profiles, its Turn the plugin on):
 * it joins the page's list as a run of its own, run in its turn by main as the plugin's box on its page is (marketplaces.ts turn).
 */
export function turnFromLine(aim: LineAim, opts?: LineOptions): void {
  if (aim.act === 'place-items' && (aim.only || !takesPlugins(aim.tool) || app.home?.home !== aim.home || pluginBusy(aim.source, aim.plugin) || lineBusy(aim.plugin, aim.marketName, aim.tool))) return;
  queueLine(aim, opts);
}

/** All lines for one skill share a click, a before-image and one Undo. Never infer other destinations from a stale click. */
export function addPluginSkillToAll(aims: readonly LineAim[], opts?: LineOptions): void {
  const aim = aims[0], home = app.home, view = market.view;
  if (!aim || acting() || !home || home.home !== aim.home || whyKindReadOnly(home, 'skills')
    || !viewCurrent() || !view?.canWrite || view.home !== aim.home || view.switchProblem
    || !view.marketplaces.some(entry => entry.source === aim.source && entry.name === aim.marketName && entry.plugins.some(p => p.name === aim.plugin))) return;
  const tools = aims.map(each => each.tool);
  if (new Set(tools).size !== tools.length || !aims.every(each =>
    each.home === aim.home && each.source === aim.source && each.marketName === aim.marketName && each.plugin === aim.plugin
    && each.act === 'place' && each.only?.kind === 'skill' && each.only.key === aim.only?.key && each.item.kind === 'skill' && each.item.name === aim.item.name
    && home.sync.managed.includes(each.tool) && home.skills.tools.includes(each.tool) && view.tools.includes(each.tool))) return;
  queueLine(aim, { placement: 'header', ...opts }, tools);
}

function queueLine(aim: LineAim, opts?: LineOptions, tools?: HarnessId[]): void {
  const click: LineClick = { state: 'waiting', run: { place: 'line', lastAt: 0 }, aim, opts, tools, at: actionPlace(), work: () => runLine(click) };
  join(click);
  rerender();
}

/**
 * One line's click in its turn: that plugin's earlier results retired, main's turn, the home and this page's view read again, then
 * its result (`applyOutcome`) with its one Undo (`undoLine`), as the Plugins page says them.
 */
async function runLine(click: LineClick): Promise<void> {
  const { aim, opts, tools } = click, atStart = profilesBefore();
  // An earlier act's result on this plugin in another tool goes with its Undo (one result a plugin per marketplace: retire), and this one says so.
  const earlier = !tools && results.find(each => samePluginTarget(each.aim, aim) && each.aim.tool !== aim.tool && each.undo);
  const before = aim.act === 'keep-out' ? app.home?.pluginItems?.find(each => each.tool === aim.tool && each.plugin === aim.plugin && each.marketName === aim.marketName) : undefined;
  const also = before ? wholeAlso({ ...aim.item, tool: aim.tool, install: before }).words : '';
  retire(aim.plugin, aim);
  rerender();
  const turnWhat: PluginTurn = aim.act === 'install' || aim.act === 'place' ? 'let-in' : aim.act;
  const req = tools ? api().turnPlugin(aim.source, aim.plugin, turnWhat, undefined, aim.home, aim.only, undefined, tools)
    : aim.reviewed !== undefined ? api().turnPlugin(aim.source, aim.plugin, turnWhat, aim.tool, aim.home, aim.only, undefined, undefined, aim.reviewed)
    : aim.confirm ? api().turnPlugin(aim.source, aim.plugin, turnWhat, aim.tool, aim.home, aim.only, aim.confirm)
    : api().turnPlugin(aim.source, aim.plugin, turnWhat, aim.tool, aim.home, aim.only);
  const result = await req
    .catch((): PluginTurnResult => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
  if (!clickList.turns.includes(click)) return;
  // Every failure in its tool is said, once each (a Put only whose cleanup failed too has two).
  const mine = tools ? result.done : result.done.filter(step => step.tool === aim.tool);
  const failures = [...new Set(mine.filter(step => !succeeded(step.report)).map(({ tool, report }) =>
    tools && !report.message.includes(toolNames[tool]) ? `${toolNames[tool]}: ${report.message}` : report.message))];
  const problem = result.stopped ?? (failures.length ? failures.join(' ') : undefined);
  const tookApart = aim.act === 'take-apart' && mine.some(step => step.action === 'remove' && succeeded(step.report));
  const batch = !!tools || aim.act === 'place-items' || (aim.act === 'place' && !!aim.reviewed);
  const committed = tookApart || (batch ? mine.some(step => step.report.changed) : !result.stopped && mine.some(step => succeeded(step.report)));
  // The home and this page's view read again. On a drift refusal (`result.changed`), stay strictly read-only so refusing
  // never triggers a sync pass or write. A read that fails is said beside the result, so the line never stays "running".
  let read = true;
  if (result.changed || (batch && !committed && !!problem)) {
    try {
      const home = await api().look();
      if (home) setHome(home, { reload: false });
      const view = await api().plugins(false, home?.readId, true);
      if (view) {
        viewFor = app.home?.readId;
        putPageData(market.read, view);
        markDetailsStale();
        settleNav();
      }
    } catch { read = false; }
    const reopened = result.changed && opts?.onChanged?.();
    if (reopened) { applyOutcome(reopened); return; }
  } else {
    try {
      const [home, view] = await Promise.all([api().refresh(), api().plugins()]);
      setHome(home);
      if (view) viewFor = app.home?.readId;
      showView(view);
    } catch { read = false; }
  }
  const where = toolNames[aim.tool], words = LINE_WORDS[aim.act], ran = mine.length > 0 || !!result.stopped;
  const already = !batch && aim.act !== 'uninstall' && aim.act !== 'take-apart' && (!ran || (!problem && aim.act === 'keep-out' && !mine.some(step => step.report.changed)));
  // The record as the plugin's page reads it now: a click that ran nothing (the tool was already as it asked, since the line was
  // drawn) may still have changed which tools the plugin is kept out of.
  const now = market.view?.marketplaces.find(each => each.source === aim.source)?.switches?.[aim.plugin]?.entry;
  const recordChanged = !!now && (!result.before || now.on !== result.before.on || now.except.join() !== result.before.except.join());
  // The tool's own words, without the "Not installed." its report leads with (plugins.ts install).
  const theirs = problem?.replace(/^Not (installed|uninstalled|put in|turned on|turned off)\.\s*/, '').replace(/\.$/, '');
  // A placement says what it put there and what it left, as its own report counts and names them (pluginlibrary.ts reportIn).
  const placedOnly = !already && !problem && !!aim.only && aim.act !== 'take-apart';
  let lineLead: string | undefined;
  let said: string;
  if (tools) {
    const on = mine.filter(step => succeeded(step.report)).map(step => step.tool);
    said = [on.length ? `${aim.item.name} is on in ${toolList(on)}.` : `${aim.item.name} wasn’t added.`,
      ...failures, result.stopped].filter(Boolean).join(' ');
  } else if (batch) {
    said = [`${aim.plugin}: ${mine[0]?.report.message ?? result.stopped ?? 'Nothing changed.'}`, mine.length ? result.stopped : ''].filter(Boolean).join(' ');
  } else if (tookApart) {
    const placedSteps = mine.filter(step => step.action === 'install-items' && succeeded(step.report));
    const failedSteps = mine.filter(step => step.action === 'install-items' && !succeeded(step.report));
    const placedNames = placedSteps.map(step => step.part?.name).filter((n): n is string => !!n);
    const body = placedNames.length ? `${andList(placedNames)} placed; ${aim.item.name} is off.` : `${aim.item.name} is off.`;
    const reasonOf = (s: PluginDone) => { const msg = s.report.message.replace(/\.$/, ''); return s.part && !msg.includes(s.part.name) ? `${s.part.name}: ${msg}` : msg; };
    const removedDel = mine.find(step => step.action === 'remove' && step.deleted && step.report.changed)?.deleted;
    const stopMsg = result.stopped?.replace(/\.$/, '');
    const stopCarried = !!stopMsg && failedSteps.some(step => step.report.message.replace(/\.$/, '') === stopMsg);
    const stoppedNames = aim.confirm?.stoppedParts ?? [];
    const hadStop = !!aim.stoppedParts, hadUnread = !!aim.confirm?.hooksUnread;
    const tails = [
      failedSteps.length ? `${failedSteps.length} couldn’t be put back: ${failedSteps.map(reasonOf).join('; ')}.` : '',
      stopMsg && !stopCarried ? `${stopMsg}.` : '',
      result.yours?.length ? yoursStay(result.yours) : '',
      hadStop ? `${aim.plugin}’s ${aim.stoppedParts} stopped.` : '',
      hadUnread ? `${aim.plugin}’s hooks couldn’t be read, so any hooks it had stopped${hadStop ? ' too' : ''}.` : '',
      stoppedNames.length ? `${andList(stoppedNames)} stopped${hadStop || hadUnread ? ' too' : ''}.` : '',
      removedDel === true ? `${aim.plugin}’s saved options were deleted.` : removedDel === 'unknown' ? `Claude Code’s record of its plugins couldn’t be read, so it isn’t known whether ${aim.plugin}’s saved options are still there.` : '',
    ].filter(Boolean);
    said = [`${aim.plugin} taken apart in ${where}: ${body}`, ...tails].join(' ');
    lineLead = [`Taken apart: ${body}`, ...tails].join(' ');
  } else {
    said = already
      ? (aim.act === 'keep-out'
        ? `${aim.plugin} was already off in ${where}${recordChanged ? '; Central Knot now keeps it out' : ''}.`
        : `${aim.plugin} was already in ${where}${recordChanged ? '; Central Knot now keeps it there' : ''}.`)
      : problem ? `${words.not} ${where}: ${theirs}.`
      : placedOnly ? `${aim.item.name}: put in ${where}.`
      : aim.act === 'place' ? `${aim.plugin}: ${mine[0]!.report.message}`
      : aim.act === 'uninstall' ? (resultSentence(resultLines(mine, false), false) || `${aim.plugin}: wasn’t installed in ${where}.`)
      : `${aim.plugin}: ${words.done.toLowerCase()} in ${where}${aim.act === 'install' ? installedNow(aim) : also ? `, with its ${also}` : ''}.${aim.yours?.length ? ` ${yoursStay(aim.yours)}` : ''}`;
  }
  // An Undo only where the turn gives steps to put back (an uninstall that can't be installed again gives none: its question says so),
  // or where a click that ran nothing changed the record.
  const back = result.back ?? [], undoes = back.length > 0 || (already && recordChanged);
  const did = mine.some(step => succeeded(step.report)) || (already && recordChanged);
  // The earlier result's tool as this run left it: what the run did there (a Library Off from the last tool takes a copy placed alone
  // there out too, and this Undo puts it back), else how it stands now, and whose this Undo is.
  const there = earlier ? result.done.filter(step => step.tool === earlier.aim.tool && step.report.changed && succeeded(step.report)) : [];
  const stood = earlier && !there.length ? standsNow(earlier.aim, read) : undefined;
  const kept = !earlier ? '' : there.length ? resultSentence(resultLines(there), false)
    : stood ? `${toolNames[earlier.aim.tool]} stays ${stood}${undoes ? `; Undo is for ${where}` : ''}.`
    : undoes ? `Undo is for ${where}.` : '';
  const headerNote = problem && !batch ? lineBox(aim.plugin, aim.marketName, aim.source, aim.tool).words : undefined;
  // An install's or turn-on's notes: what it couldn't do beside it (marketplaces.ts promote: a copy placed alone there still in place).
  const notes = tools || aim.act === 'install' || aim.act === 'let-in' ? mine.flatMap(step => (succeeded(step.report) ? step.report.notes ?? [] : [])) : [];
  const advice = reloadAdvice(settleReloads(pluginReloads(mine)), toolWays());
  const bound = reachedOthers(result.done, aim);
  const rest = [kept, ...notes, read ? '' : 'The page couldn’t be read again after it: Refresh shows where things stand.'];
  const shortLine = lineLead ?? (placedOnly && !tools ? `Put in ${where}.` : undefined);
  applyOutcome({
    outcome: {
      kind: opts?.placement ?? 'line',
      result: {
        aim, ...(bound ? { bound } : {}), words: [said, ...rest].filter(Boolean).join(' '),
        ...(shortLine ? { lineWords: [shortLine, ...rest].filter(Boolean).join(' ') } : {}),
        next: advice.text, ...(advice.items.length ? { reloads: advice.items } : {}), failed: !!problem || !read,
        ...(undoes ? { undo: undoOpts => void undoLine(aim, result.before ?? null, back, bound, undoOpts, opts?.placement, opts?.headerUndoTarget) } : {}),
      },
      at: click.at, done: mine, check: { checkProfile: did, before: atStart }, headerNote,
      handoff: read && committed ? opts?.handoff : undefined,
      reveal: opts?.reveal,
      headerUndoTarget: opts?.headerUndoTarget,
    },
    focusTarget: opts?.focusTarget,
  });
}

/**
 * How an earlier result's tool stands now, the home read again after a later act left it as it was (`read`): for a Put only, its
 * item there on or off (library.ts wantedIn), or undefined when the reread failed or the item isn't in the home; in a tool that
 * takes plugins, the plugin there on, off or uninstalled; else as that result left it.
 */
function standsNow(aim: LineAim, read: boolean): string | undefined {
  if (!read) return undefined;
  if (aim.only && aim.act !== 'take-apart') {
    const item = app.home?.[pageOfPart[aim.only.kind]]?.library[aim.only.key];
    return item ? (wantedIn(item, aim.tool) ? 'on' : 'off') : undefined;
  }
  if (!takesPlugins(aim.tool)) return { 'keep-out': 'off', uninstall: 'uninstalled' }[aim.act as string] ?? 'on';
  const install = app.home?.pluginItems?.find(each => each.tool === aim.tool && each.plugin === aim.plugin && (each.source && aim.source ? sameSource(each.source, aim.source) : each.marketName === aim.marketName));
  return !install ? 'uninstalled' : install.off ? 'off' : 'on';
}

/**
 * A line's result kept (one per plugin), and said where it was pressed (`at`): on its line if that line is in sight there now (inSight),
 * or, where the page moved its row and scrolls to it on the next frame (`revealed`: a Put only that gave its item a row of its own,
 * matrix.ts keepOpenAcross), if that scroll shows it whole; else in that place's header or band, or, once he has left it, in the
 * status bar and held for his return (app.ts tellAt), with its Undo and next step (withReloads: one next step either way), naming its
 * plugin for retire. Drawn on its line, it is heard, not shown again in the status bar (app.ts tell's rule: a result shows once, where
 * it is drawn); the status bar shows it only once he has left its place. Being the newest, it retires an older result in that page's
 * header (app.ts outcomeOnPage), as a newer told one does (app.ts tell), unless that one holds an act or next step of its own and
 * nowhere else (a catalog install's Undo); a line's result told there goes back to its own line, with its Undo.
 */
const defaultHeaderUndoTarget = (): FocusTarget => ({
  openers: ['outcome-undo'],
  allowBody: true,
  to: (where, drawn) => {
    if (where === 'header') return ['outcome-undo', 'outcome-dismiss', 'find', 'library-select'];
    const buttons = drawn ? [...drawn.querySelectorAll<HTMLElement>('button')] : [];
    const undoId = buttons.find(el => el.id.startsWith('line-undo-'))?.id;
    const closeId = buttons.find(el => el.id.startsWith('line-close-'))?.id;
    return [undoId ?? '', closeId ?? '', 'find', 'library-select'];
  },
});

function ownsFocus(target: FocusTarget | undefined): boolean {
  if (!target) return false;
  if (target.guard && !target.guard()) return false;
  const active = document.activeElement;
  const onBody = !active || active === document.body;
  if (target.allowBody && onBody) return true;
  return !!target.openers?.some(id => hasOrWaitsFocus(id));
}

function applyFocus(target: FocusTarget | undefined, where: 'line' | 'header', drawn: Element | null, rest: boolean, move: boolean): void {
  if (!target) return;
  const targets = (typeof target.to === 'function' ? target.to(where, drawn, rest) : target.to).filter(Boolean);
  if (!targets.length) return;
  const openers = target.openers ?? [];
  if (move && (!target.guard || target.guard())) {
    if (app.busy) focusEnabled(targets);
    else if (acting()) passFocus(openers, targets, true);
    else {
      const active = document.activeElement;
      const owned = !active || active === document.body
        || openers.includes(active.id)
        || targets.includes(active.id)
        || !!active.closest?.('.details-tool-result, .details-tool-results');
      if (owned) firstEnabled(...targets)?.focus({ preventScroll: true });
    }
  }
  target.after?.(where, targets);
}

/**
 * Single renderer completion seam for line results, Undo, deferred Find continuation, and drifted Take apart reopens:
 * applies a known header or off-place outcome before drawing; for a candidate inline line, draws and reveals once, chooses
 * inline via `inSight`, or applies header fallback and draws once more BEFORE querying focus. Announces only the chosen placement.
 */
export function applyOutcome({ outcome, focusTarget }: OutcomeCompletion): void {
  if (outcome.kind === 'reopen') {
    const moveFocus = ownsFocus(focusTarget);
    outcome.reopen();
    rerender();
    outcome.reveal?.();
    applyFocus(focusTarget, 'line', null, false, moveFocus);
    return;
  }
  if (outcome.kind === 'deferred-line') {
    const { stored } = outcome;
    if (!isLiveResult(stored)) { rerender(); return; }
    const moveFocus = ownsFocus(focusTarget);
    const prevTold = stored.told;
    if (prevTold && app.outcome === prevTold) app.outcome = undefined;
    stored.told = undefined;
    outcome.prepare();
    rerender();
    const findDrawn = () => (stored.at && atPlace(stored.at)
      ? document.querySelector(`[data-result="${CSS.escape(resultKey(stored.aim))}"][data-result-plugin="${CSS.escape(pluginTargetKey(stored.aim))}"]`) : null);
    void outcome.reveal().then(whole => {
      if (!results.includes(stored)) return;
      if (whole) applyFocus(focusTarget, 'line', findDrawn(), !!stored.rest, moveFocus);
      else if (prevTold && stored.at) {
        stored.told = prevTold;
        tellAt(stored.at, stored.told);
        rerender();
        if (atPlace(stored.at)) applyFocus(focusTarget, 'header', null, !!stored.rest, moveFocus);
      }
    });
    return;
  }

  const { result, at, done, check = {}, headerNote, handoff, reveal, headerUndoTarget } = outcome;
  const stale = resultLines(done).filter(line => line.staleMarketplace), notes = staleMarketplaceNotes(stale), words = [result.words, ...notes].filter(Boolean).join(' ');
  const profileLine = check.checkProfile === false ? undefined : profileUseLine(check.before);
  const here = atPlace(at);
  const stored: LineResult = {
    ...result, at, ...(here ? {} : { bound: true as const }), words,
    ...(result.lineWords ? { lineWords: [result.lineWords, ...notes].filter(Boolean).join(' ') } : {}),
    ...(profileLine ? { profileLine } : {}),
  };
  const moveFocus = ownsFocus(focusTarget);
  results = [...results.filter(each => !samePluginTarget(each.aim, result.aim)), stored];
  const migrated = here ? handoff?.(stored) : undefined;
  const effectiveFocus = migrated?.focusTarget ?? focusTarget;
  const findDrawn = () => (atPlace(at)
    ? document.querySelector(`[data-result="${CSS.escape(resultKey(result.aim))}"][data-result-plugin="${CSS.escape(pluginTargetKey(result.aim))}"]`) : null);

  const onLine = () => {
    const older = app.outcome;
    if (older && outcomeOnPage(older) && (!(older.act || older.next) || results.some(each => each.told === older))) { app.outcome = undefined; rerender(); }
    announce([words, result.next, profileLine].filter(Boolean).join(' '), true);
    applyFocus(effectiveFocus, 'line', findDrawn(), !!stored.rest, moveFocus);
  };

  // Its profile line in its words already, so the one told is the one kept (tellAt adds none). Always draws the header BEFORE focus.
  const toHeader = () => {
    const text = [result.words, headerNote, profileLine].filter(Boolean).join(' ');
    stored.told = withReloads(outcomeAt(at, {
      text, ...(profileLine ? { profileLine } : {}), ...(stale.length ? { stale } : {}), band: true, warn: result.failed, plugins: [pluginTargetKey(result.aim)],
      ...(result.undo ? {
        act: {
          label: result.rest ? 'Undo the rest' : 'Undo', id: 'outcome-undo', title: 'Put back what this did',
          run: () => {
            const fromKey = document.activeElement?.id === 'outcome-undo';
            result.undo!({ focusTarget: fromKey ? (headerUndoTarget ?? defaultHeaderUndoTarget()) : undefined });
          },
        },
      } : {}),
    }), pluginReloads(done));
    tellAt(at, stored.told);
    rerender();
    if (atPlace(at)) applyFocus(effectiveFocus, 'header', null, !!stored.rest, moveFocus);
  };

  if (outcome.kind === 'header' || !here) { toHeader(); return; }
  rerender();
  const drawn = findDrawn();
  // Placed once the page's scroll to its moved row has shown where it is, unless a newer act retired it meanwhile.
  if (drawn && migrated?.reveal) void migrated.reveal().then(whole => { if (results.includes(stored)) (whole ? onLine : toHeader)(); });
  else if (drawn) {
    reveal?.(drawn);
    if (inSight(drawn)) onLine();
    else toHeader();
  } else toHeader();
}
/**
 * Whether a line's result, as just drawn, is in sight: the whole of it, with the profile sentence under it where there is one
 * (matrix.ts resultLine's .details-tool-results), inside the scrolling area it is drawn in (the window where it has none). Asked of
 * its bounds as its act ends, not of its being drawn: a line he scrolled away from while it ran is still drawn.
 */
function inSight(drawn: Element): boolean {
  const whole = drawn.closest('.details-tool-results') ?? drawn;
  const at = whole.getBoundingClientRect(), box = whole.closest('.scroll')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  return at.top >= box.top + stickyTopClear(whole) - 1 && at.bottom <= box.bottom + 1;
}
/** After Undo switch (app.ts restoreEvent): each plugin a held-profile press (on Profiles or in the status bar's menu) turned on and its Undo still stands for, on there now. */
export const stillOnFromProfiles = () => results.filter(each => each.aim.fromProfile && each.undo && app.home?.pluginItems?.some(install => install.tool === each.aim.tool
  && install.plugin === each.aim.plugin && install.marketName === each.aim.marketName && !install.off)).map(each => ` ${each.aim.plugin} stays on in ${toolNames[each.aim.tool]}.`).join('');
/**
 * Whether a line's run changed tools beside its own (a Library Off from the last tool takes items placed alone elsewhere out): its
 * result, and each of its Undo's after, stays where it was pressed (LineResult bound).
 */
const reachedOthers = (done: PluginDone[], aim: LineAim): true | undefined => (done.some(step => step.tool !== aim.tool && succeeded(step.report)) ? true : undefined);
/** The one key of the line a result is on: its tool and item (matrix.ts draws it as the result's data-result). */
export const resultKey = (aim: Pick<LineAim, 'tool' | 'item'>) => `${aim.tool}:${aim.item.kind}:${aim.item.name.toLowerCase()}`;

/** What the tool has of the plugin installed now, as read again after the click: ": 3 skills and 1 MCP server", or ''. */
function installedNow(aim: LineAim): string {
  const install = app.home?.pluginItems?.find(each => each.tool === aim.tool && each.plugin === aim.plugin && each.marketName === aim.marketName);
  return install?.items.length ? `: ${counted(install.items)}` : '';
}
/**
 * A line's Undo: the Plugins page's own (marketplaces.ts undoTurn), its record put back, then its steps, in the home its act ran in;
 * the home and this page's view read again; said where it was pressed as its act's result was (it retires that result: an act on its
 * plugin), with Undo the rest for the steps it didn't finish (notUndone), as the Plugins page offers it. An install's Undo uninstalls
 * there and leaves the marketplace added (plugins.ts uninstall), which it says. `bound`: its act's run reached other tools, so this
 * and every Undo the rest after it stay where it was pressed, even one that stopped before any step. `shown`: the drawn row opening
 * whose line it was pressed on, captured with the click's visit so an unlinked result stays on that opening alone (LineResult shownOn).
 */
const undoLine = (aim: LineAim, before: PluginEntry | null, back: PluginOp[], wasBound?: true, opts?: UndoLineOptions, placement?: 'line' | 'header', headerUndoTarget?: FocusTarget) => busy('Undoing…', async () => {
  const at = actionPlace(), shownOn = opts?.shown && opts.shown.opening > 0 ? { ...opts.shown, visit: app.visit } : undefined;
  retire(aim.plugin, aim);
  const result = await api().undoPluginTurn(aim.source, aim.plugin, before, back, aim.home)
    .catch((): { stopped?: string; done: PluginDone[] } => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
  // Derive remaining ops from the mutation response BEFORE refresh so a failed reread never drops Undo the rest.
  const left = back.length ? notUndone(back, result.done) : [];
  let read = true;
  try {
    const [home, view] = await Promise.all([api().refresh(), api().plugins().catch(() => null)]);
    setHome(home);
    if (view) viewFor = app.home?.readId;
    showView(view);
  } catch { read = false; }
  const worked = !result.stopped && result.done.every(step => succeeded(step.report));
  const restored = result.done.filter(step => step.action === 'items-back' && succeeded(step.report));
  const where = aim.only && restored.length ? toolList(restored.map(step => step.tool).sort(byToolOrder)) : toolNames[aim.tool];
  // An Undo with no step to run put only the record back (a click that ran nothing); one of Put only names its item, as its act did.
  const failures = resultLines(result.done, true).filter(line => !line.ok).map(line => line.text);
  const outOnly = !!aim.only && aim.act !== 'take-apart' && worked && restored.length > 0;
  const reinstalled = aim.act === 'take-apart' && !result.stopped ? result.done.find(step => step.action === 'install' && step.tool === aim.tool && succeeded(step.report)) : undefined;
  const asVersion = reinstalled ? restoredVersion(reinstalled) : undefined;
  const restoredWhole = reinstalled ? `Undone: ${aim.plugin} is installed in ${where} again, whole${asVersion ? ` as ${asVersion}` : ''}.${reinstalled.deleted === true ? ' Without its saved options.' : reinstalled.deleted === 'unknown' ? ` Claude Code’s record of its plugins couldn’t be read, so it isn’t known whether ${aim.plugin}’s saved options are still there.` : ''}` : undefined;
  const cleanedOnly = worked && result.done.length > 0 && result.done.every(step => step.action === 'cleanup-items');
  const words = result.stopped ?? (restoredWhole ?? (outOnly ? `Undone: ${aim.item.name} is out of ${where} again.`
    : cleanedOnly ? 'Undone: back as it was.'
    : back.length ? resultSentence(resultLines(result.done, true), true) || (failures.length ? '' : 'Nothing changed.')
    : `Undone: Central Knot keeps ${aim.plugin} ${aim.act === 'keep-out' ? 'in' : 'out of'} ${where} again.`));
  const did = result.done.some(step => succeeded(step.report)) || (!result.stopped && !back.length);
  const stays = aim.act === 'install' && result.done.some(step => step.tool === aim.tool && step.report.outcome === 'uninstalled') ? 'The marketplace stays added there.' : '';
  const advice = reloadAdvice(settleReloads(pluginReloads(result.done)), toolWays());
  const bound = wasBound ?? reachedOthers(result.done, aim);
  const rereadWarn = read ? '' : 'The page couldn’t be read again after it: Refresh shows where things stand.';
  applyOutcome({
    outcome: {
      kind: placement ?? 'line',
      result: {
        aim, ...(bound ? { bound } : {}), words: [words, stays, ...failures, rereadWarn].filter(Boolean).join(' '),
        ...(outOnly ? { lineWords: [`Undone: out of ${where} again.`, stays, ...failures, rereadWarn].filter(Boolean).join(' ') } : {}),
        next: advice.text, ...(advice.items.length ? { reloads: advice.items } : {}), failed: !worked || !read, ...(shownOn ? { shownOn } : {}),
        ...(left.length ? { undo: againOpts => void undoLine(aim, before, left, bound, againOpts, placement, headerUndoTarget), rest: true as const } : {}),
      },
      at, done: result.done, check: { checkProfile: did },
      handoff: read ? opts?.handoff : undefined,
      reveal: opts?.reveal,
      headerUndoTarget,
    },
    focusTarget: opts?.focusTarget,
  });
});

// ---------- Whole-plugin Install from Library Find's "In plugins you don't have" (matrix.ts catalogRow) ----------

/**
 * Enabled state and tooltip for an uninstalled catalog hit's inline Install button: gated on a current view matching
 * the exact marketplace source and plugin, then evaluated under the proposed On/Add rules (pluginstatus.ts catalogInstallPlan).
 */
export function catalogInstallState(source: string, plugin: string): CatalogInstallPlan {
  if (!viewCurrent()) {
    return { canRun: false, reason: market.read.state === 'failed' ? 'Marketplaces couldn’t be read now.' : 'Reading marketplaces…' };
  }
  const entry = market.view?.marketplaces.find(each => each.source === source);
  const listed = entry?.plugins.find(each => each.name === plugin);
  if (!entry || !listed) return { canRun: false, reason: 'It is no longer listed here.' };
  return catalogInstallPlan(market.view!, entry, listed, onlyInstructionsNow(entry, listed));
}

/** Shared Library header Outcome builder for whole-plugin catalog Install and Undo. */
function publishCatalogOutcome(args: {
  page: Page; source: string; plugin: string; marketName: string; undo: boolean;
  result: { stopped?: string; done: PluginDone[] }; readOk: boolean; did: boolean;
  textOf: (named: string, lines: ResultLine[], label: (item: { source: string; plugin: string }) => string, stopReason?: string) => { text: string; okSaid: string };
  act?: (named: string) => Outcome['act'];
}) {
  const { page, source, plugin, marketName, undo, result, readOk, did, textOf } = args;
  const lines = resultLines(result.done, undo);
  const label = pluginLabeler([...lines, ...result.done, { source, plugin, marketName }]);
  const named = label({ source, plugin });
  const failReasons = lines.filter(line => !line.ok).map(line => line.text);
  const stopReason = result.stopped && !failReasons.includes(result.stopped) ? result.stopped : undefined;
  const { text, okSaid } = textOf(named, lines, label, stopReason);
  const stale = lines.filter(line => line.staleMarketplace);
  const reasons = [
    ...failReasons,
    ...(stopReason && (okSaid || failReasons.length) ? [stopReason] : []),
    ...(readOk ? [] : ['The page couldn’t be read again after it: Refresh shows where things stand.']),
  ];
  const warn = !!result.stopped || failReasons.length > 0 || !readOk;
  const act = args.act?.(named);
  tell(withReloads({ page, text, band: true, warn, plugins: [pluginTargetKey({ plugin, source, marketName })], ...(reasons.length ? { reasons } : {}), ...(stale.length ? { stale } : {}), ...(act ? { act } : {}) }, pluginReloads(result.done)), '', { checkProfile: did });
  return act;
}

/** Whether a failed/held step came from an unreadable or unknown tool record rather than a confirmed non-install. */
const isUnknownToolStep = (step: PluginDone, sw?: MarketplaceView['switches']) =>
  step.report.outcome === 'not-known' || step.report.message === recordUnread(step.tool) || sw?.[step.plugin]?.tools[step.tool]?.has === 'unknown';

/**
 * Installs (or adds when found externally) a whole plugin directly from a Library Find catalog hit under `busy`:
 * retires earlier results for that plugin, calls `turnPlugin`, refreshes home + marketplaces via `readAgain` (so
 * `onSearchPublished` reissues Find), publishes a Library header `Outcome` with Undo whenever reverse ops exist or the
 * plugin record changed (preserving Undo if refresh fails; no Undo on preflight refusal or confirmed no-op), and moves
 * focus to a surviving control when the catalog row disappears.
 */
export async function installCatalogPlugin(source: string, plugin: string): Promise<void> {
  if (acting() || !app.home || !viewCurrent()) return;
  const entry = market.view?.marketplaces.find(each => each.source === source);
  const listed = entry?.plugins.find(each => each.name === plugin);
  if (!entry || !listed) return;
  const plan = catalogInstallPlan(market.view!, entry, listed, onlyInstructionsNow(entry, listed));
  if (!plan.canRun) return;
  const home = app.home.home, marketName = entry.name, what = plan.what;
  await busy(`Installing ${plugin}…`, async page => {
    retire(plugin, { source, marketName });
    const result = await api().turnPlugin(source, plugin, what, undefined, home)
      .catch((): PluginTurnResult => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
    const readOk = await readAgain();
    const before = result.before ?? null;
    const recordChanged = result.back !== undefined && before?.on !== true;
    const canUndoTurn = result.back !== undefined && (result.back.length > 0 || recordChanged);
    const did = result.done.some(step => succeeded(step.report)) || recordChanged;
    const back = result.back ?? [];
    const createdOp = what === 'on' && before === null ? back.find(op => op.action === 'items-back' && op.created) : undefined;
    const undoBack: PluginOp[] = createdOp?.created
      ? [...back, { source, marketName, plugin, tool: createdOp.tool, action: 'cleanup-items', cleanup: createdOp.created }]
      : back;
    const listedEntry = market.view?.marketplaces.find(each => each.source === source);
    const failedSteps = result.done.filter(step => !succeeded(step.report));
    const unknown = [...new Set(failedSteps.filter(step => isUnknownToolStep(step, listedEntry?.switches)).map(step => toolNames[step.tool]))];
    const notIn = [...new Set(failedSteps.filter(step => !isUnknownToolStep(step, listedEntry?.switches)).map(step => toolNames[step.tool]))];
    const failTail = [notIn.length ? `not in ${andList(notIn)}` : '', unknown.length ? `couldn’t check ${andList(unknown)}` : ''].filter(Boolean).join('; ');
    const act = publishCatalogOutcome({
      page, source, plugin, marketName, undo: false, result, readOk, did,
      textOf: (named, lines, label, stopReason) => {
        const okLines = lines.filter(line => line.ok).map(line => (failTail ? { ...line, text: `${line.text}, ${failTail}` } : line));
        const okSaid = resultSentence(okLines, false, label);
        const failOnly = notIn.length ? `${named}: not installed in ${andList(notIn)}${unknown.length ? `; couldn’t check ${andList(unknown)}` : ''}.`
          : unknown.length ? `${named}: couldn’t check ${andList(unknown)}.` : '';
        const text = okSaid
          || (stopReason && !lines.some(line => !line.ok) ? stopReason : '')
          || failOnly
          || (recordChanged ? `${named}: ${what === 'add' ? 'added' : 'turned on'}.` : `Nothing changed for ${named}.`);
        return { text, okSaid };
      },
      act: canUndoTurn ? named => ({
        label: 'Undo',
        id: 'outcome-undo',
        title: undoBack.length ? undoTitle(undoBack, { plugin: named }) : `Put ${named} back as it was.`,
        run: () => void undoCatalogInstall(source, plugin, marketName, before, undoBack, home),
      }) : undefined,
    });
    const stillListed = !!listedEntry?.plugins.some(p => p.name === plugin);
    const stillUninstalled = stillListed && !!app.home && !app.home.pluginRecordsUnread?.length
      && !(app.home.pluginItems ?? []).some(item => item.plugin === plugin && (!item.source || item.source === source))
      && !Object.values(listedEntry!.switches?.[plugin]?.tools ?? {}).some(owed => owed && owed.has !== 'none');
    if (act) focusWhenDone('outcome-undo');
    else if (did || !stillUninstalled || !readOk) focusWhenDone('find');
  });
  const active = document.activeElement;
  const lost = !active || active === document.body || (!!active.id && document.getElementById(active.id) !== active);
  if (app.page === 'library' && lost) document.getElementById('find')?.focus({ preventScroll: true });
}

/** Reverses a Library Find catalog Install (including record-only restores when `back` is empty), refreshing home and moving focus to a surviving control. */
function undoCatalogInstall(source: string, plugin: string, marketName: string, before: PluginEntry | null, back: PluginOp[], home: string): Promise<void> {
  return busy('Undoing…', async page => {
    retire(plugin, { source, marketName });
    const result = await api().undoPluginTurn(source, plugin, before, back, home)
      .catch((): { stopped?: string; done: PluginDone[] } => ({ stopped: 'That could not finish. Click Refresh to see where things stand.', done: [] }));
    const readOk = await readAgain();
    const remaining = back.length ? notUndone(back, result.done) : [];
    const hasRetry = remaining.length > 0 || (back.length === 0 && !!result.stopped);
    const did = result.done.some(step => succeeded(step.report)) || (!result.stopped && back.length === 0);
    const act = publishCatalogOutcome({
      page, source, plugin, marketName, undo: true, result, readOk, did,
      textOf: (named, lines, label, stopReason) => {
        const okSaid = resultSentence(lines, true, label);
        const text = okSaid
          || (stopReason && !lines.some(line => !line.ok) ? stopReason : '')
          || (lines.some(line => !line.ok) ? `Could not undo ${named}.` : `Undone: ${named} is back as it was.`);
        return { text, okSaid };
      },
      act: hasRetry ? named => ({
        label: remaining.length < back.length && remaining.length > 0 ? 'Undo the rest' : 'Undo',
        id: 'outcome-undo',
        title: remaining.length ? undoTitle(remaining, { plugin: named }) : `Put ${named} back as it was.`,
        run: () => void undoCatalogInstall(source, plugin, marketName, before, remaining, home),
      }) : undefined,
    });
    focusWhenDone(act ? 'outcome-undo' : 'find');
  });
}
