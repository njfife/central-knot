// Harnesses: opens straight onto the resolved installed tool's page (places.ts resolveHarness / syncHarnessPlace) under a
// segmented strip of installed tools (toolStrip; never lists uninstalled tools). A managed tool shows its tabs (unified with
// Overview via tally + partsOf), a bar read-problem control to About when needed, and its Manage switch (managecard.ts manageRow)
// in `.harness-bar`, with the same tables as the Library (matrix.ts tabSwitch), its instruction file, its plugins (carrying the
// Cowork note on Claude Code; each one's switch is its box in that tool, which reads Off where its copy is off there, and its Off is
// that tool's alone: pluginRow), About, and Caught up (matrix.ts caughtUpBand). A left-out tool shows its own page (leftOutPage):
// the left-out bar with Left out, its full-width Manage question and file panel, and This harness. Nothing here has its own
// engine: every change goes through the pages it mirrors, or the switch's toolchoice.ts.
import { absentKinds, baseDraftTyped, claimWaitingOutcome, forgetHarnessInsUi, noteMove, harnessManaged as managed, harnessPresent, leaveResults, isKind, rerender, shownPath, showPage, state,
  type HarnessTab, type PageKind } from './app.ts';
import { baseReviewBox } from './basecard.ts';
import { HARNESS_MANAGE, forgetManageQuestion, manageHarnessFile, manageQuestion, manageRow } from './managecard.ts';
import { HARNESS_TABS, resolveHarness, restoring, syncHarnessPlace } from './places.ts';
import { FIND_FROM, MARK_WORDS, blocked, installId, itemsAllIn, itemsOnWords, marketTitle, matches, notInWhy, pluginsInstalled, recordUnread, summaryOf, takenItems, takesItemsOnly, versionDiffers, versionToCompare, viewStopped, whyNoneIn, type InstalledMarketPlugin } from './pluginstatus.ts';
import { pluginKey } from './pluginplan.ts';
import { inTool, pluginItemCount, rowCount, throughPluginHere } from './pluginrows.ts';
import { addBox, boxDoes, itemsThere, pluginTitle, pluginsForTool, suggestions, uninstallControl, updateButton, updateOps, type AvailableMarketPlugin, type ToolPlugins } from './pluginparts.ts';
import { button, emptyState, findInput, fold, h, icon, infoMark, pathText, rereadBand, section, toggle } from './dom.ts';
import { fullToolName, plural } from './model.ts';
import { andList, byToolOrder, coworkWords, isGitSetupProblem, kindNouns, pageNames, toolNames as names } from './words.ts';
import { agentsKeptIn, hasCowork, holds, takesPlugins, type AgentTool } from './presence.ts';
import { brandMark } from './brand.ts';
import { shortBuild } from './values.ts';
import type { DesktopApp, HarnessId, HomeView, InstructionFile, PluginsView, Snapshot } from './types.ts';
import { caughtUpBand, resetTablesForHarness, itemsTable, emptyList, shortenPathIn } from './matrix.ts';
import { kindSource } from './itemrow.ts';
import { inLibrary } from './libraryrow.ts';
import { aboutInstructions, blockingDraft, instructionBands, instructionCard, instructionsNotRead } from './instructionspage.ts';
import { ACTIVITIES, browse, clickOn, harnessInstallId, harnessPageId, harnessSwitchId, harnessUninstallId, lineBox, loadPlugins, market, marketWhere, onOpenAvailable, pluginBusy, shownDetail, titleShared, turnPlugin } from './pluginstate.ts';
import { copyButton, fact, kindEmpty, noToolsState, notRead } from './pages.ts';

/** A tab's name: the page of the same name's title, but Plugins for the plugins installed in that tool (their page's is pageNames.plugins). */
const tabLabel = (tab: HarnessTab) => (tab === 'about' ? 'About' : tab === 'plugins' ? 'Plugins' : kindNouns[tab].title);

/** A backslash separates folders only on Windows; elsewhere it can be part of a skill's name. */
const dirname = (path: string) => path.replace(/^[A-Za-z]:\\/.test(path) ? /[/\\][^/\\]*$/ : /\/[^/]*$/, '');

/** What could not be read in this tool's folders (a missing skills folder is not a problem). */
export const readProblems = (snapshot: Snapshot) => (snapshot.discovery === 'missing' ? [] : snapshot.issues ?? []);

const supports = (home: HomeView, kind: PageKind, tool: HarnessId) => kindSource(home, kind).tools.includes(tool);
/** Said on the tab's tooltip, the empty tab and the Overview's dash when Central Knot doesn't handle a kind for a tool (Antigravity's agents). */
export const kindNotUsed = (tool: HarnessId, kind: PageKind) => `Central Knot doesn’t handle ${kindNouns[kind].many} for ${names[tool]}.`;
/** Unread kind/plugins sentences shared by Harnesses' tabs, Plugins tab and Overview's tools table. */
export const kindUnreadText = (home: HomeView, kind: PageKind, tool: HarnessId) => {
  const r = home[kind].unreadReasons?.[tool], head = `${names[tool]}’s ${kindNouns[kind].many} couldn’t be read`;
  return r ? (r.startsWith(`${names[tool]}’s `) ? r : `${head}: ${r}`) : `${head}.`;
};
export const pluginsUnreadText = (tool: HarnessId) => `What ${names[tool]} has installed isn’t known: its own record of its plugins couldn’t be read.`;

/**
 * What one tool has of one kind, shared by Overview's tools table and Harnesses' kind tabs: `total` (copies + plugin items + loads),
 * standalone plugin count (`plugins`), `supported`, and an exhaustive partition of `total` for `partsOf` hovers (never by subtraction):
 * - `onHere`: own copies/loads On in the Library, not kept out of `tool` and not switched off in `tool`'s own settings;
 * - `found`: own copies not in the Library and not switched off in `tool`'s own settings;
 * - `offHere`: copies/loads switched off in `tool`'s own settings, Off in the Library, or kept out of `tool` via `except`;
 * - `viaHere` / `viaHereFrom`: enabled skills read from another tool's skills folder (no own copy or plugin);
 * - `fromPlugins`: standalone plugin rows (`plugins`) plus Library rows folded onto a plugin in `tool`.
 */
export function tally(home: HomeView, kind: PageKind, tool: HarnessId) {
  const source = kindSource(home, kind);
  const here = source.facts.filter(item => inTool(item, tool));
  const plugins = pluginItemCount(home, kind, tool);
  const viaOwner = (item: typeof here[number]) => {
    const from = item.loads?.[tool]?.in;
    return !item.copies[tool] && !item.plugin?.[tool] && from && from !== tool ? from : undefined;
  };
  const switchedOffHere = (item: typeof here[number]) => !!item.switchedOff?.includes(tool);
  const folded = (item: typeof here[number]) => !!throughPluginHere(item, tool);
  const activeVia = (item: typeof here[number]) => (kind === 'skills' && !switchedOffHere(item) ? viaOwner(item) : undefined);
  const viaHereIn = here.map(activeVia).filter((from): from is HarnessId => !!from);
  const viaHere = viaHereIn.length;
  const viaHereFrom = viaHere > 0 && viaHereIn.every(from => from === viaHereIn[0]) ? viaHereIn[0] : undefined;
  const foldedPlugins = here.filter(folded).length;
  const ownHere = here.filter(item => !folded(item) && !activeVia(item));
  const onHere = ownHere.filter(item => item.on && !item.except.includes(tool) && !switchedOffHere(item)).length;
  const found = ownHere.filter(item => !item.on && !inLibrary(source.library[item.key]) && !switchedOffHere(item)).length;
  const offHere = ownHere.filter(item => switchedOffHere(item) || (item.on ? item.except.includes(tool) : inLibrary(source.library[item.key]))).length;
  return {
    kind, supported: source.tools.includes(tool), total: here.length + plugins, plugins,
    onHere, found, offHere, viaHere, viaHereFrom, fromPlugins: plugins + foldedPlugins,
  };
}

/** Hover breakdown for Overview's Your tools counts and Harnesses' kind tabs, derived directly from each row's facts. */
export function partsOf({ total, onHere, found, offHere, viaHere, viaHereFrom, fromPlugins }: ReturnType<typeof tally>): string {
  if (!total || onHere === total) return '';
  return [
    ...(onHere > 0 ? [`${onHere} on`] : []),
    ...(found > 0 ? [`${found} found, not added`] : []),
    ...(offHere > 0 ? [`${offHere} off or kept out`] : []),
    ...(viaHere > 0 ? [viaHereFrom ? `${viaHere} read from ${names[viaHereFrom]}’s skills folder` : `${viaHere} read from other tools’ skills folders`] : []),
    ...(fromPlugins > 0 ? [`${fromPlugins} from plugins`] : []),
  ].join(' · ');
}

const instructionOf = (tool: HarnessId): InstructionFile | undefined => state.instructions.data?.find(file => file.tool === tool);

/**
 * Plugins for this tool: `reading` or `failed` while marketplaces are not read or while the view lacks this tool
 * (the last good read is kept and shown), else active + available plugins from pluginparts.ts pluginsForTool.
 */
type PluginsHere = { state: 'reading' } | { state: 'failed' } | ({ state: 'read'; view: PluginsView } & ToolPlugins);
function pluginsIn(tool: HarnessId): PluginsHere {
  const view = market.view;
  if (!view) return market.read.state === 'failed' ? { state: 'failed' } : { state: 'reading' };
  const found = pluginsForTool(view, tool);
  return found ? { state: 'read', view, ...found } : market.read.state === 'failed' ? { state: 'failed' } : { state: 'reading' };
}
const itemOnlyNote = (tool: HarnessId) => ({
  put: `Put a plugin’s ${takenItems([tool]).replace(/^its /, '')} in ${names[tool]}.`,
  stay: `${names[tool]}’s own ${tool === 'antigravity-cli' ? 'plugins' : 'packages'} stay as they are.`,
});
/** Local fold/Find UI state for Harnesses' Plugins tab (never persisted; reset on home, visit, tool, or tab change). */
const availUi: { home?: string; visit?: number; tool?: HarnessId; open?: boolean; find: string } = { find: '' };
const resetAvailUi = () => { availUi.open = undefined; availUi.find = ''; market.addOpen = false; };
onOpenAvailable(tool => {
  if (state.page !== 'harnesses' || state.harness !== tool || state.harnessTab !== 'plugins') return;
  Object.assign(availUi, { home: state.home?.home, visit: state.visit, tool, open: true, find: '' });
});

/**
 * How the tool was found, short: a sample or chosen folder is only a folder; on this computer, its CLI (with its version),
 * its desktop app with no CLI, or neither. Both found: both named, since the app is never the CLI.
 */
export const detectionLine = (snapshot: Snapshot, home: HomeView) => {
  if (home.mode === 'fixture') return 'Sample folder';
  if (home.mode === 'custom') return 'Folder only';
  const app = snapshot.app ? appLine(snapshot.app) : '';
  if (snapshot.detection === 'Installed') return [snapshot.probe.version || 'Installed', app].filter(Boolean).join('; ');
  if (snapshot.detection === 'App only') return `${app} · no CLI found`;
  if (snapshot.detection === 'Version unknown') return ['Version unknown', app].filter(Boolean).join('; ');
  if (snapshot.detection === 'Config found but app not detected') return 'Not found · only its folder is here';
  return snapshot.detection;
};
/**
 * A desktop app with its version and the version of what it carries: "Claude desktop 4.16336.0 (Code tab 2.1.317)". A
 * pre-release keeps only its first word: "1.0.102-0.unstable.r41779900948.gf482387" reads "1.0.102-unstable".
 */
const appLine = (app: DesktopApp) => `${app.name}${app.version ? ` ${app.version}` : ''}${app.carriedVersion && app.carriedVersion !== app.version ? ` (${app.carries} ${shortBuild(app.carriedVersion)})` : ''}`;

// ---------- Navigation and tool strip ----------

/**
 * Explicit navigation to a tool/tab on Harnesses (strip, tabs, links, Back/Forward via places.ts resolveHarness; cross-page resets
 * live in app.ts showPage, live repairs in places.ts syncHarnessPlace, and Files Back in matrix.ts backFromFiles).
 */
export function goHarness(tool: HarnessId | undefined, tab?: HarnessTab) {
  const home = state.home;
  if (!home) { if (state.page !== 'harnesses') showPage('harnesses'); return; }
  const next = resolveHarness(home, tool, { last: state.harness, tab: tab ?? state.harnessTab });
  if (!next.tool) { if (state.harness) forgetManageQuestion(state.harness); state.harness = undefined; if (state.page !== 'harnesses') showPage('harnesses'); return; }
  if (state.page === 'harnesses' && next.tool === state.harness && (!next.tab || next.tab === state.harnessTab)) return;
  const from = state.harness;
  // Another tool or tab leaves this one: what was said here goes before the place changes (app.ts leaveResults).
  if (state.page === 'harnesses') leaveResults();
  if (from && next.tool !== from) forgetManageQuestion(from);
  forgetHarnessInsUi();
  resetAvailUi();
  if (state.page === 'harnesses' && next.tool !== from) resetTablesForHarness();
  state.harness = next.tool;
  if (next.tab) state.harnessTab = next.tab;
  if (state.page !== 'harnesses') showPage('harnesses');
  else { noteMove(); claimWaitingOutcome(); rerender(); }
  if (!restoring) document.querySelectorAll<HTMLElement>('.harness-page .scroll').forEach(el => el.scrollTo(0, 0));
}

/** Hover text for a strip segment: detection and folder for every installed tool (never "<Tool> Installed" when version is empty). */
function segmentTitle(snapshot: Snapshot, home: HomeView, selected: boolean, here: boolean, issues: readonly string[]): string {
  if (state.busy && !selected) return 'Wait for the running action to finish.';
  const tool = snapshot.harness, det = detectionLine(snapshot, home);
  const who = home.mode === 'actual' && snapshot.detection === 'App only' ? det
    : home.mode === 'actual' && snapshot.detection === 'Installed'
      ? (snapshot.probe.version ? `${names[tool]} ${det}` : [names[tool], snapshot.app ? appLine(snapshot.app) : ''].filter(Boolean).join(' · '))
      : `${names[tool]} · ${det}`;
  const tail = !here ? 'Left out' : issues.length ? `${plural(issues.length, 'read problem')}, on About` : '';
  return [who, shownPath(snapshot.root), tail].filter(Boolean).join(' · ');
}

/** Row of ordinary buttons switching between installed tools only; full names always show in ordinary ink and wrap cleanly when narrow. */
function toolStrip(home: HomeView, openTool: HarnessId) {
  const present = [...home.sync.present].sort(byToolOrder);
  return h('div.harness-strip-bar', {},
    h('div.harness-strip', { role: 'group', 'aria-label': 'Tools' },
      present.map(tool => {
        const snapshot = home.snapshots.find(entry => entry.harness === tool);
        const selected = tool === openTool, here = managed(home, tool);
        const issues = here && snapshot ? readProblems(snapshot) : [];
        return h(`button.harness-seg${selected ? '.harness-seg-on' : ''}${here ? '' : '.harness-seg-out'}`, {
          type: 'button', id: `harness-${tool}`, 'aria-current': selected ? 'true' : undefined,
          'aria-description': !here ? 'Left out' : undefined,
          disabled: !!state.busy && !selected,
          title: snapshot ? segmentTitle(snapshot, home, selected, here, issues) : names[tool],
          onclick: () => goHarness(tool),
        }, brandMark(tool, 14), h('span.harness-seg-name', {}, names[tool]),
          !here ? icon('circle-minus', 12, 'tone-muted harness-seg-out-mark') : issues.length ? icon('triangle-alert', 13, 'tone-warning harness-seg-warn') : null);
      })));
}

// ---------- Tabs and tab bodies ----------

/** The tabs, unified with Overview via `tally` + `partsOf`. Unread kinds/plugins omit counts and carry an accessible reason. */
function tabs(home: HomeView, tool: HarnessId) {
  const describe = (tab: HarnessTab): { shown?: number | '—'; title?: string; unread?: string } | undefined => {
    if (tab === 'plugins') {
      const plugins = pluginsInstalled(home, tool);
      if (plugins.state === 'unsupported') {
        const here = pluginsIn(tool), count = here.state === 'read' ? here.active.length : 0;
        return count > 0 ? { shown: count, title: `${count} in ${names[tool]}` } : { shown: '—', title: takesItemsOnly(names[tool]) };
      }
      if (plugins.state === 'unknown') {
        const unread = pluginsUnreadText(tool);
        return { title: unread, unread };
      }
      return { shown: plugins.count, title: `${plugins.count} in ${names[tool]}` };
    }
    if (!isKind(tab)) return undefined;
    if (!supports(home, tab, tool)) return { shown: '—', title: kindNotUsed(tool, tab) };
    if (home[tab]?.unread?.includes(tool)) {
      const unread = shortenPathIn(kindUnreadText(home, tab, tool), home[tab].unreadPaths?.[tool]);
      return { title: unread, unread };
    }
    const counted = tally(home, tab, tool), parts = partsOf(counted);
    return { shown: counted.total, title: [`${counted.total} in ${names[tool]}`, parts].filter(Boolean).join(' · ') };
  };
  return h('div.harness-tabs', { role: 'tablist', 'aria-label': `${names[tool]}` },
    HARNESS_TABS.map(tab => {
      const info = describe(tab);
      return h(`button.harness-tab${state.harnessTab === tab ? '.selected' : ''}${info?.shown === '—' ? '.harness-tab-none' : ''}`, {
        type: 'button', role: 'tab', id: `harness-tab-${tab}`, 'aria-selected': String(state.harnessTab === tab),
        disabled: !!state.busy && state.harnessTab !== tab, title: info?.title,
        ...(info?.unread ? { 'aria-description': info.unread } : {}),
        onclick: () => goHarness(tool, tab),
      }, tabLabel(tab), typeof info?.shown === 'number' && info.shown > 0 ? h('span.harness-tab-count', {}, String(info.shown))
        : info?.unread ? h('span.harness-tab-unread', { 'aria-hidden': 'true' }, '?') : null);
    }));
}

/** A kind the tool has no place for: said in place of its table. */
function unsupported(kind: PageKind, tool: HarnessId) {
  return h('div.page', {}, emptyState('plug', kindNotUsed(tool, kind), `Central Knot can’t read or write ${kindNouns[kind].many} for ${names[tool]}.`));
}

function kindTab(home: HomeView, kind: PageKind, tool: HarnessId) {
  if (!supports(home, kind, tool)) return unsupported(kind, tool);
  if (rowCount(home, kind)) return itemsTable(kind, tool);
  // Nothing of this kind anywhere: the kind's own empty state, under the table's bands, so a file that could not be read still says why.
  const empty = kindEmpty(kind);
  return emptyList(emptyState(empty.glyph, empty.title, empty.body), { kind, tool });
}

/** This tool's instruction file, with the same card, bands and editor as the Instructions page. */
function instructionsTab(tool: HarnessId) {
  const file = instructionOf(tool);
  const blockingBase = baseDraftTyped();
  const baseReview = file && state.instructions.data ? baseReviewBox(state.instructions.data, file) : null;
  const body = !state.instructions.data ? instructionsNotRead()
    : !file ? h('p.empty', {}, `${names[tool]} has no instruction file Central Knot reads.`)
      : [h('div.ins-about-line', {}, aboutInstructions([file], false),
        button({ variant: 'link', size: 'micro', label: 'Every tool’s file', id: 'harness-all-instructions', onclick: () => showPage('instructions') })),
        blockingDraft(file, other => goHarness(other, 'instructions')),
        blockingBase ? baseReview : null,
        instructionCard(file, { titled: false, blockingBar: true }),
        blockingBase ? null : baseReview];
  return h('div.page', {}, instructionBands(!(file && state.instructions.data)), h('div.scroll.harness-scroll', { id: 'harness-body' }, body));
}

/** Live waiting/running click text and inline indicator for one plugin in `tool`, shared by active and available rows. */
function liveClickRow(source: string, plugin: string, tool: HarnessId) {
  const live = clickOn(source, plugin), pending = live && live.state !== 'ended' ? live : undefined;
  const text = pending ? (pending.state === 'waiting' ? pending.said.waiting : pending.said.running) : undefined;
  const row = pending && (!pending.tool || pending.tool === tool)
    ? h('span.plugin-click', { 'data-click': pending.state }, pending.state === 'waiting' ? icon('clock', 12) : icon('refresh-cw', 12, 'spin'), h('span', {}, text)) : null;
  return { text, row };
}

/**
 * One active plugin (installed whole in a native tool, or items on in an item-only tool): its name (with marketplace whenever
 * another listed catalog shares its title), recorded version, live click or state line (with an accessible info mark when
 * held/stuck or partial-clash), its Update where this tool's copy is behind (pluginparts.ts updateOps, this tool's alone),
 * Uninstall…, optional quiet Its page, and that tool's switch (pluginstate.ts lineBox), whose Off is that tool's alone (PluginTurn
 * `tool-off`: in a tool that takes plugins, its copy by its own setting, nothing recorded) and whose On ticks its box (`let-in`).
 */
function pluginRow({ entry, plugin, version, installId }: InstalledMarketPlugin, tool: HarnessId, hasPluginsPage: boolean) {
  const showMarket = titleShared(entry.source, plugin.name), where = marketWhere(entry);
  const named = showMarket ? `${pluginTitle(plugin)} (${where})` : pluginTitle(plugin);
  const { box, mark, words } = lineBox(plugin.name, entry.name, entry.source, tool);
  const own = typeof box === 'object' ? box : undefined;
  const note = [where, plugin.description, own?.line ? own.off : undefined].filter(Boolean).join(' · ');
  const live = liveClickRow(entry.source, plugin.name, tool);
  const items = !!mark && itemsThere(mark, tool), partial = items && !itemsAllIn(entry, plugin.name, tool);
  const itemState = items && own && !own.line;
  // whyNoneIn's notIn reasons are empty once any item is on, so mixed clashes also format entry.items clashes via notInWhy.
  const clashes = itemState && partial ? (entry.items?.[plugin.name]?.clashes ?? []).filter(clash => clash.tool === tool) : [];
  const why = itemState && partial ? [...whyNoneIn(entry, plugin.name, tool), ...(clashes.length ? notInWhy(tool, plugin.name, clashes.map(clash => ({ name: clash.name, kind: clash.kind, out: clash.clash }))) : [])].join(' ') : '';
  const stateText = own ? own.line ?? (itemState ? (partial ? itemsOnWords(entry, plugin.name, tool) : undefined) : mark && (mark === 'kept-off' || mark === 'stays' || own.held) ? MARK_WORDS[mark] : undefined) : undefined;
  const stateTip = own?.line && own.off ? (mark === 'kept-off' ? `${words} ${own.off}` : own.off) : why || words;
  const cardText = own?.line && own.off ? own.off : why || undefined;
  const stateWhy = stateText && cardText ? infoMark(`harness-plugin-why-${entry.name}-${plugin.name}`, `${named}: ${stateText}`, cardText) : null;
  const stateRow = stateText ? (stateWhy ? h('span.harness-plugin-state-line', {}, h('span.harness-plugin-state', { title: stateTip }, stateText), stateWhy) : h('span.harness-plugin-state', { title: stateTip }, stateText)) : null;
  const does = own && mark && market.view ? boxDoes(market.view, entry, plugin.name, tool, mark, own.ticked, true, named) : undefined;
  const disabled = own?.off || live.text || state.busy || pluginBusy(entry.source, plugin.name);
  const pageLink = hasPluginsPage ? button({ variant: 'link', size: 'small', label: 'Its page', name: `Open ${named} in ${pageNames.plugins}`, id: harnessPageId(entry.source, plugin.name),
    onclick: () => { showPage('plugins'); browse({ source: entry.source, plugin: plugin.name, tab: 'plugins', find: '', category: undefined, hookTool: tool }); } }) : null;
  const control = own ? toggle({ on: own.ticked, partial, label: `${named} in ${names[tool]}`, disabled, attrs: does ? { title: does, 'aria-description': does } : {},
    id: harnessSwitchId(entry.source, plugin.name), onchange: () => turnPlugin(entry, plugin.name, own.ticked ? 'tool-off' : 'let-in', tool) }) : null;
  const [uninstall, question] = own ? uninstallControl(entry, plugin, tool, harnessUninstallId(entry.source, plugin.name), own, showMarket) : [null, null];
  // Its id is the row's installed id: two plugins' names joined by a hyphen with their marketplaces' can be one string.
  const updates = market.view?.canWrite ? updateOps(market.view, entry, plugin).filter(op => op.tool === tool) : [];
  const update = updates.length ? updateButton(updates, `harness-plugin-update-${installId}`, { row: true }) : null;
  // The version is named for a whole-only update: beside its items' (an item placed alone here), the label keeps the Library.
  const target = updates.every(op => op.action === 'update') ? versionToCompare(plugin, shownDetail(pluginKey(entry.source, plugin.name))) : undefined;
  const updateLabel = update && versionDiffers(version, target) ? update.querySelector('.btn-label') : null;
  if (updateLabel) updateLabel.textContent = `Update to ${target} in ${names[tool]}`;
  const switchSlot = h('span.harness-plugin-switch', control ? {} : { 'aria-hidden': 'true' }, control);
  const actions = [update, uninstall, pageLink].filter(Boolean);
  return h('div.harness-plugin', { role: 'listitem', title: note || undefined },
    switchSlot,
    h('div.harness-plugin-text', {},
      h('strong', {}, pluginTitle(plugin), version ? h('span.harness-plugin-version', {}, ` ${version}`) : null, showMarket ? h('span.harness-plugin-market', {}, ` · ${where}`) : null),
      live.row ?? stateRow),
    actions.length ? h('div.harness-plugin-actions', {}, actions) : null,
    question);
}

/** One available plugin row inside the opened Available fold: Install (native) or Put in <Tool> (item-only), via turnPlugin. */
function availablePluginRow(view: PluginsView, { entry, plugin, mark, words, off }: AvailableMarketPlugin, tool: HarnessId, hasPluginsPage: boolean, staleRead?: string) {
  const native = takesPlugins(tool), multiMarket = view.marketplaces.length > 1, where = marketWhere(entry);
  const named = titleShared(entry.source, plugin.name) ? `${pluginTitle(plugin)} (${where})` : pluginTitle(plugin);
  const live = liveClickRow(entry.source, plugin.name, tool);
  const busyReason = live.text || state.busy || pluginBusy(entry.source, plugin.name);
  const tip = typeof busyReason === 'string' ? busyReason : `${words} ${staleRead ?? off ?? boxDoes(view, entry, plugin.name, tool, mark, false, true, named)}`;
  const id = harnessInstallId(entry.source, plugin.name);
  const pageLink = hasPluginsPage ? button({ variant: 'link', size: 'small', label: 'Its page', name: `Open ${named} in ${pageNames.plugins}`, id: `${id}-page`,
    onclick: () => { showPage('plugins'); browse({ source: entry.source, plugin: plugin.name, tab: 'plugins', find: '', category: undefined, hookTool: tool }); } }) : null;
  const act = button({ variant: 'outline', size: 'small', label: native ? 'Install' : `Put in ${names[tool]}`,
    name: native ? `Install ${named} in ${names[tool]}` : `Put ${named}’s items in ${names[tool]}`, id, disabled: Boolean(off || staleRead || busyReason),
    attrs: { title: tip, 'aria-description': tip }, onclick: () => turnPlugin(entry, plugin.name, 'let-in', tool) });
  const puts = !hasPluginsPage && plugin.components
    ? summaryOf({ ...plugin.components, commands: 0, agents: holds(tool, 'agent') ? plugin.components.agents : 0, hooks: false, mcp: holds(tool, 'mcp') ? plugin.components.mcp : 0, bin: false }) : '';
  return h('div.harness-plugin.harness-plugin-avail', { role: 'listitem' },
    h('div.harness-plugin-text', {},
      h('strong', {}, pluginTitle(plugin), plugin.version ? h('span.harness-plugin-version', {}, ` ${plugin.version}`) : null, multiMarket ? h('span.harness-plugin-market', {}, ` · ${where}`) : null),
      live.row ?? [plugin.description ? h('span.harness-plugin-desc', { title: plugin.description }, plugin.description) : null, puts ? h('span.harness-plugin-state', {}, puts) : null]),
    h('div.harness-plugin-actions', {}, [pageLink, act].filter(Boolean)));
}

/** Collapsible Available plugins fold: builds zero row DOM nodes while closed; offers Find above FIND_FROM or while non-empty. */
function availableFold(view: PluginsView, tool: HarnessId, available: AvailableMarketPlugin[], openByDefault: boolean, hasPluginsPage: boolean, staleRead?: string) {
  availUi.open ??= openByDefault;
  const open = availUi.open, native = takesPlugins(tool), writable = !viewStopped(view) && !staleRead;
  const title = native
    ? (!open && writable ? `Open to install a plugin in ${names[tool]}.` : `Plugins from your marketplaces that ${names[tool]} can install.`)
    : (!open && writable ? `Open to put a plugin’s items in ${names[tool]}.` : `Plugins from your marketplaces whose items can go into ${names[tool]}.`);
  const body = () => {
    const find = availUi.find, showFind = available.length > FIND_FROM || !!find;
    const clear = () => { availUi.find = ''; rerender(); (document.getElementById('harness-plugins-find') ?? document.getElementById('harness-plugins-available-toggle'))?.focus(); };
    const shown = find ? available.filter(({ entry, plugin }) => matches(plugin, find) || (view.marketplaces.length > 1 && marketWhere(entry).toLowerCase().includes(find.toLowerCase()))) : available;
    const findRow = showFind ? h('label.find.harness-plugins-find', {}, icon('search', 16, 'find-glyph'),
      findInput({ id: 'harness-plugins-find', label: 'Find available plugins', placeholder: `Find in ${available.length} plugins`, value: find,
        onInput: text => { availUi.find = text; rerender(); },
        onKeydown: event => { if (event.key === 'Escape' && availUi.find) { event.preventDefault(); event.stopPropagation(); clear(); } } })) : null;
    const listOrEmpty = shown.length ? h('div.harness-plugins', { role: 'list' }, shown.map(item => availablePluginRow(view, item, tool, hasPluginsPage, staleRead)))
      : h('p.harness-plugins-none', { role: 'status' }, 'No plugin matches. ', button({ variant: 'link', size: 'micro', label: 'Clear', id: 'harness-plugins-find-clear', onclick: clear }));
    return [findRow, listOrEmpty];
  };
  const el = fold({ id: 'harness-plugins-available', toggleId: 'harness-plugins-available-toggle', label: `Available plugins (${available.length})`, open, title,
    onToggle: next => { availUi.open = next; rerender(); }, bodyClass: 'harness-plugins-avail-body' }, ...(open ? body() : []));
  el.className = `${el.className} harness-plugins-avail`;
  return el;
}

function pluginsTab(tool: HarnessId) {
  const homeKey = state.home?.home;
  if (availUi.home !== homeKey || availUi.visit !== state.visit || availUi.tool !== tool) {
    Object.assign(availUi, { home: homeKey, visit: state.visit, tool });
    resetAvailUi();
  }
  const plugins = pluginsIn(tool);
  const cowork = tool === 'claude-cli' && state.home && hasCowork(state.home.snapshots)
    ? h('p.tools-note', { id: 'harness-plugins-cowork' }, icon('info', 14, 'tone-muted'), `Cowork ${coworkWords.card}.`) : null;
  const retry = (id = 'harness-plugins-retry', variant: 'outline' | 'link' = 'outline', size: 'default' | 'small' | 'micro' = 'default', fresh = false) =>
    button({ variant, size, label: 'Try again', id, onclick: () => void loadPlugins(fresh, state.home?.readId) });
  const reread = plugins.state !== 'read' ? null
    : market.read.state === 'failed'
      ? h('div.band.band-quiet.reread-failed', { role: 'status' }, icon('circle-alert', 14, 'tone-muted'),
        h('span.band-text', {}, 'Could not read marketplaces again; showing the last read.'), retry('harness-plugins-retry', 'outline', 'small'))
      : rereadBand(market.read, 'Reading marketplaces…');
  const band = plugins.state === 'read' && market.activity === 'adding'
    ? h('div.band', { role: 'status' }, icon('refresh-cw', 14, 'spin tone-muted'), h('span.band-text', {}, ACTIVITIES.adding.band)) : reread;
  const page = (showBand: boolean, ...body: (Node | null)[]) => h('div.page', {}, showBand && band ? h('div.bands', {}, band) : null, h('div.scroll.harness-scroll', { id: 'harness-body' }, ...body, cowork));
  if (plugins.state === 'reading') return page(false, h('p.empty', {}, 'Reading marketplaces…'));
  if (plugins.state === 'failed') return page(false, emptyState('circle-alert', 'Marketplaces could not be read', 'Nothing changed.', retry()));
  const { view, active, available } = plugins;
  const native = takesPlugins(tool), hasPluginsPage = !absentKinds().includes('plugins'), ready = market.read.state === 'ready';
  const staleRead = ready ? undefined : market.read.state === 'reading' ? 'Reading marketplaces…' : 'Marketplaces could not be read again; click Try again first.';
  // What could not be checked is said, so the list is never taken for everything installed.
  const unknownLine = plugins.unknown.length ? `Not known for ${plural(plugins.unknown.length, 'plugin')}: ${plugins.unknown.map(({ plugin, reason }) => `${pluginTitle(plugin)}: ${reason}`).join(' ')}` : '';
  const setupProblems = new Map<string, string>();
  for (const entry of view.marketplaces) {
    if (entry.problem && !entry.plugins.length && isGitSetupProblem(entry.problem)) {
      setupProblems.set(marketTitle(entry) || entry.source, entry.problem);
    }
  }
  const seenSetup = new Set<string>();
  const unreadLines = plugins.unreadable.map((name, at) => {
    const reason = setupProblems.get(name);
    const showReason = !!reason && !seenSetup.has(reason) && !plugins.unreadable.slice(at + 1).some(other => setupProblems.get(other) === reason);
    if (showReason) seenSetup.add(reason);
    return showReason ? `${name} could not be read. ${reason}` : `${name} could not be read.`;
  });
  const unsureLines = [unknownLine, ...unreadLines].filter(Boolean);
  const unsureNotes = unsureLines.map((line, at) => h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'),
    h('span', {}, at === unsureLines.length - 1 ? [line, ' ', retry('harness-plugins-unsure-retry', 'link', 'micro', plugins.unreadable.length > 0)] : line)));
  const shownIds = new Set(active.map(item => item.installId));
  const unlisted = native ? (state.home?.pluginItems ?? []).filter(install => install.tool === tool && !install.listed && !shownIds.has(installId(install.plugin, install.marketName))) : [];
  const unlistedNote = unlisted.length ? h('p.tools-note', { id: 'harness-plugins-unlisted' }, icon('info', 14, 'tone-muted'),
    `Installed from an unlisted marketplace: ${andList(unlisted.map(install => `${install.plugin} (${install.marketName})`))}.`) : null;
  const unread = pluginsInstalled(state.home, tool).state === 'unknown' ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), pluginsUnreadText(tool)) : null;
  const complete = ready && !unread && !unsureLines.length && !plugins.hasUnknown && !view.listUnread;
  const availFold = available.length ? availableFold(view, tool, available, !active.length && !unlisted.length, hasPluginsPage, staleRead) : null;
  const footAdd = () => (ready && !view.listUnread ? h('div.harness-plugins-add', {}, addBox(false, suggestions(view, 'add'))) : null);
  if (!active.length && !unlisted.length && !availFold) {
    if (!ready) return page(false, market.read.state === 'reading' ? h('p.empty', {}, 'Reading marketplaces…') : emptyState('circle-alert', 'Marketplaces could not be read again', 'Nothing changed.', retry()));
    if (complete && !view.marketplaces.length) {
      return page(true, emptyState('puzzle', 'No marketplaces yet', 'A marketplace is a Git repository or folder that lists plugins. Adding one installs nothing.',
        h('div.market-empty-add', {}, addBox(true), suggestions(view, 'first'))));
    }
    if (complete) return page(true, emptyState('puzzle', native ? `No plugins in ${names[tool]}` : `No plugin items can be put in ${names[tool]}`,
      native ? (!view.clis[tool] ? blocked(view, view.marketplaces[0]!, tool) : `None of the plugins in your marketplaces can be installed in ${names[tool]}.`)
        : `None of your marketplaces’ plugins have items ${names[tool]} can take.`,
      ready && !view.listUnread ? h('div.market-empty-add', {}, addBox(false, suggestions(view, 'add'))) : undefined));
    if (plugins.hasUnknown && !unread && !unsureLines.length) return page(true, h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'),
      h('span', {}, viewStopped(view) ?? (native ? recordUnread(tool) : `What plugin items are in ${names[tool]} couldn’t be read now.`), ' ', retry('harness-plugins-retry', 'link', 'micro'))));
    if (view.listUnread && !unread && !unsureLines.length) return page(true, emptyState('circle-alert', 'A list of marketplaces could not be read', 'Nothing changed.', retry()));
    return page(true, unread, ...unsureNotes);
  }
  const listUnreadNote = view.listUnread && ready ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), h('span', {}, 'A list of marketplaces could not be read. ', retry('harness-plugins-retry', 'link', 'micro'))) : null;
  const unknownNote = plugins.hasUnknown && ready && !unread && !unsureLines.length && !view.switchProblem
    ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), h('span', {}, native ? recordUnread(tool) : `Some plugin items in ${names[tool]} could not be checked.`, ' ', retry('harness-plugins-unknown-retry', 'link', 'micro'))) : null;
  const stopped = (active.length || available.length) ? viewStopped(view) : undefined;
  const stoppedNote = stopped ? h('p.tools-note', { id: 'harness-plugins-stopped' }, icon(view.canWrite ? 'circle-alert' : 'eye', 14, view.canWrite ? 'tone-warning' : 'tone-muted'), stopped) : null;
  const note = !native ? itemOnlyNote(tool) : undefined;
  const intro = note && view.marketplaces.length && !active.length ? h('p.tools-note', { id: 'harness-plugins-intro' }, `${note.put} ${note.stay}`) : null;
  const activeHead = note && active.length ? h('div.harness-plugins-head', { 'data-info-block': true }, h('span', {}, `Plugin items in ${names[tool]}`), infoMark('harness-plugins-about', `Plugins in ${names[tool]}`, [note.put, note.stay])) : null;
  return page(true, unread, listUnreadNote, ...unsureNotes, unknownNote, unlistedNote, stoppedNote, intro, activeHead,
    active.length ? h('div.harness-plugins', { role: 'list' }, active.map(item => pluginRow(item, tool, hasPluginsPage))) : null,
    availFold, footAdd());
}

/** Shared "This harness" facts (Version where a CLI version was found, else Found as; conditional Version, optional Read by, Config folder with Copy only). */
function thisHarnessSection(snapshot: Snapshot, home: HomeView, path: (value: string) => HTMLElement, includeReadBy: boolean) {
  const disclosed = home.sync.writes[snapshot.harness];
  const label = home.mode === 'actual' && snapshot.detection === 'Installed' && !!snapshot.probe.version ? 'Version' : 'Found as';
  return section('This harness', h('dl.facts', {},
    ...fact(label, detectionLine(snapshot, home)),
    ...(home.mode === 'actual' && snapshot.detection !== 'Installed' && snapshot.detection !== 'App only' ? fact('Version', snapshot.probe.version ?? snapshot.probe.detail) : []),
    ...(includeReadBy ? fact('Read by', h('span', {}, [fullToolName(snapshot), ...(disclosed?.alsoReadBy ?? [])].join(', '))) : []),
    ...fact('Config folder', path(snapshot.root))));
}

/** Where the tool's files are, how it was found, and which other products read them. */
function aboutTab(snapshot: Snapshot, home: HomeView) {
  const tool = snapshot.harness;
  const disclosed = home.sync.writes[tool];
  const roots = new Map(snapshot.skills.map(skill => [dirname(skill.directory), skill.rootLabel]));
  const issues = readProblems(snapshot);
  // Every path can be copied.
  let copies = 0;
  const path = (value: string) => h('span.harness-path', {}, pathText(shownPath(value), value), copyButton(value, 'path', `copy-path-${tool}-${copies++}`));
  const fileFor = (kind: 'mcp' | 'agents') => kindSource(home, kind).facts.map(item => item.copies[tool]?.directory).find(Boolean);
  const mcpFile = fileFor('mcp'), agentFile = fileFor('agents');
  const ins = instructionOf(tool);
  return h('div.page', {}, h('div.scroll.harness-scroll', { id: 'harness-body' }, h('div.card.harness-about', {},
    h('div.harness-about-column', {},
      thisHarnessSection(snapshot, home, path, true),
      issues.length > 0 && section('Read problems', h('ul.plain-list', { role: 'status' }, issues.map(issue => h('li', {}, issue))))),
    h('div.harness-about-column', {},
      section('Files and folders', h('dl.facts', {},
        ...[...roots].flatMap(([root, label], index) => fact(index === 0 ? 'Skills folder' : label, path(root))),
        ...(!roots.size && disclosed?.to && !disclosed.blocked ? fact('Skills folder', h('span.harness-path', {}, path(disclosed.to), h('span.tone-faint', {}, '(empty; new skills go here)'))) : []),
        ...(disclosed && roots.size && !(disclosed.to && roots.has(disclosed.to)) ? fact('New skills go to', disclosed.blocked ? h('span', {}, h('span.tone-warning', {}, 'Nowhere. '), disclosed.blocked) : path(disclosed.to)) : []),
        ...(supports(home, 'mcp', tool) ? fact('MCP servers file', mcpFile ? path(mcpFile) : h('span.tone-faint', {}, '— (no MCP servers found)')) : []),
        // Where it keeps agents (presence.ts agentsKeptIn): its agents folder, or (Pi) its skills folder, shown above.
        ...(!supports(home, 'agents', tool) ? [] : agentsKeptIn[tool as AgentTool] === 'skills folder' ? fact('Agents', h('span.tone-faint', {}, 'In its skills folder, each as a skill'))
          : fact('Agents folder', agentFile ? path(dirname(agentFile)) : h('span.tone-faint', {}, '— (no agents found)'))),
        ...(ins ? fact('Instructions', h('span.harness-path', {}, path(ins.path), ins.exists ? null : h('span.tone-faint', {}, '(no file yet)'))) : [])))))));
}

function oneHarness(snapshot: Snapshot, home: HomeView) {
  const tool = snapshot.harness, tab = state.harnessTab, issues = readProblems(snapshot);
  const body = isKind(tab) ? kindTab(home, tab, tool) : tab === 'instructions' ? instructionsTab(tool) : tab === 'plugins' ? pluginsTab(tool) : aboutTab(snapshot, home);
  body.classList.add('harness-tab-body');
  const problems = issues.length && tab !== 'about' ? h('button.harness-bar-problems', {
    type: 'button', id: 'harness-problems', disabled: !!state.busy, title: `Open ${names[tool]}’s About tab`,
    'aria-label': `${plural(issues.length, 'read problem')}. Open ${names[tool]}’s About tab.`, onclick: () => goHarness(tool, 'about'),
  }, icon('triangle-alert', 13, 'tone-warning'), h('span', {}, plural(issues.length, 'read problem')), icon('arrow-right', 12)) : null;
  const caught = caughtUpBand(home);
  return h('div.page.harness-page', {},
    toolStrip(home, tool),
    h('div.harness-bar', {}, tabs(home, tool), h('div.harness-bar-end', {}, problems, manageRow(home, tool))),
    caught ? h('div.bands', {}, caught) : null,
    body);
}

/** A left-out tool's own page: strip, left-out bar with Left out switch, full-width Manage question + file panel, and This harness. */
function leftOutPage(snapshot: Snapshot, home: HomeView, file: ReturnType<typeof manageHarnessFile>) {
  const tool = snapshot.harness;
  const question = manageQuestion(home, tool, HARNESS_MANAGE, file.tool === tool ? file.marks : undefined);
  const caught = caughtUpBand(home);
  const path = (value: string) => h('span.harness-path', {}, pathText(shownPath(value), value), copyButton(value, 'path', `copy-path-${tool}-0`));
  return h('div.page.harness-page', {},
    toolStrip(home, tool),
    h('div.harness-bar.harness-bar-out', {},
      h('span.harness-out-text', { title: 'Its copies there stay as they are, and every item stays as it is.' }, `Central Knot writes nothing in ${names[tool]}.`),
      manageRow(home, tool)),
    caught ? h('div.bands', {}, caught) : null,
    h('div.scroll.harness-scroll', { id: 'harness-body' },
      question ? h(`div.harness-out-ask${file.tool === tool && file.panel ? '.file-anchored' : ''}`, {}, question, file.tool === tool ? file.panel ?? null : null) : null,
      h('div.card.harness-about.harness-out-about', {}, h('div.harness-about-column', {}, thisHarnessSection(snapshot, home, path, false)))));
}

export function harnessesPage() {
  const home = state.home;
  if (!home) { manageHarnessFile(undefined); return notRead(); }
  const { tool } = state.harness && harnessPresent(home, state.harness) ? { tool: state.harness } : syncHarnessPlace();
  const snapshot = tool ? home.snapshots.find(entry => entry.harness === tool) : undefined;
  if (!snapshot) { manageHarnessFile(undefined); return h('div.page', {}, noToolsState('harnesses')); }
  if (managed(home, snapshot.harness)) { manageHarnessFile(undefined); return oneHarness(snapshot, home); }
  return leftOutPage(snapshot, home, manageHarnessFile(home));
}
