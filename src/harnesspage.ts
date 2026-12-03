// Harnesses: opens straight onto the resolved installed tool's page (places.ts resolveHarness / syncHarnessPlace) under a
// segmented strip of installed tools (toolStrip; never lists uninstalled tools). A managed tool shows its tabs (unified with
// Overview via tally + partsOf), a bar read-problem control to About when needed, and its Manage switch (managecard.ts manageRow)
// in `.harness-bar`, with the same tables as the Library (matrix.ts tabSwitch), its instruction file, its plugins (carrying the
// Cowork note on Claude Code), About, and Caught up (matrix.ts caughtUpBand). A left-out tool shows its own page (leftOutPage):
// the left-out bar with Left out, its full-width Manage question and file panel, and This harness. Nothing here has its own
// engine: every change goes through the pages it mirrors, or the switch's toolchoice.ts.
import { baseDraftTyped, forgetHarnessInsUi, noteMove, harnessManaged as managed, harnessPresent, leaveResults, isKind, rerender, shownPath, showPage, state,
  type HarnessTab, type PageKind } from './app.ts';
import { baseReviewBox } from './basecard.ts';
import { HARNESS_MANAGE, forgetManageQuestion, manageHarnessFile, manageQuestion, manageRow } from './managecard.ts';
import { HARNESS_TABS, resolveHarness, restoring, syncHarnessPlace } from './places.ts';
import { MARK_WORDS, installId, installsIn, marketTitle, pluginsInstalled, takenItems, takesItemsOnly, versionDiffers, versionToCompare, viewStopped, type InstalledMarketPlugin } from './pluginstatus.ts';
import { pluginKey } from './pluginplan.ts';
import { inTool, pluginItemCount, rowCount, throughPluginHere } from './pluginrows.ts';
import { boxDoes, pluginTitle, uninstallControl, updateButton, updateOps } from './pluginparts.ts';
import { button, emptyState, h, icon, infoMark, pathText, section, toggle } from './dom.ts';
import { fullToolName, plural } from './model.ts';
import { andList, byToolOrder, coworkWords, kindNouns, pageNames, toolNames as names } from './words.ts';
import { agentsKeptIn, hasCowork, takesPlugins, type AgentTool } from './presence.ts';
import { brandMark } from './brand.ts';
import { shortBuild } from './values.ts';
import type { DesktopApp, HarnessId, HomeView, InstructionFile, Snapshot } from './types.ts';
import { caughtUpBand, resetTablesForHarness, itemsTable, emptyList } from './matrix.ts';
import { kindSource } from './itemrow.ts';
import { inLibrary } from './libraryrow.ts';
import { aboutInstructions, blockingDraft, instructionBands, instructionCard, instructionsNotRead } from './instructionspage.ts';
import { browse, clickOn, lineBox, loadPlugins, market, pluginBusy, shownDetail, titleShared, turnPlugin } from './pluginstate.ts';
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
 * Plugins in this tool: `reading` or `failed` while the marketplaces are not read (the last good read is kept and shown), `unsupported`
 * when this tool takes no marketplace plugins (Pi), else what installsIn found.
 */
type PluginsHere = { state: 'reading' } | { state: 'failed' } | { state: 'unsupported' } | ({ state: 'read' } & NonNullable<ReturnType<typeof installsIn>>);
function pluginsIn(tool: HarnessId): PluginsHere {
  const view = market.view;
  if (!view) return market.read.state === 'failed' ? { state: 'failed' } : { state: 'reading' };
  const installs = installsIn(view, tool);
  return installs ? { state: 'read', ...installs } : { state: 'unsupported' };
}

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
  if (from && next.tool !== from) forgetManageQuestion(from);
  forgetHarnessInsUi();
  if (state.page === 'harnesses' && next.tool !== from) resetTablesForHarness();
  state.harness = next.tool;
  if (next.tab) state.harnessTab = next.tab;
  if (state.page !== 'harnesses') showPage('harnesses');
  else { noteMove(); leaveResults(); rerender(); }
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
      if (plugins.state === 'unsupported') return { shown: '—', title: takesItemsOnly(names[tool]) };
      if (plugins.state === 'unknown') {
        const unread = pluginsUnreadText(tool);
        return { title: unread, unread };
      }
      return { shown: plugins.count, title: `${plugins.count} in ${names[tool]}` };
    }
    if (!isKind(tab)) return undefined;
    if (!supports(home, tab, tool)) return { shown: '—', title: kindNotUsed(tool, tab) };
    if (home[tab]?.unread?.includes(tool)) {
      const unread = kindUnreadText(home, tab, tool);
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
      }, tabLabel(tab), typeof info?.shown === 'number' && info.shown > 0 ? h('span.harness-tab-count', {}, String(info.shown)) : null);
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

/**
 * One installed plugin: its name (with marketplace whenever another listed catalog shares its title), recorded version, live click or
 * state line (with an accessible info mark when held/stuck), its Update where this tool's copy is behind (pluginparts.ts
 * updateOps, this tool's alone), Uninstall…, quiet Its page, and that tool's switch (pluginstate.ts lineBox).
 */
function pluginRow({ entry, plugin, version, installId }: InstalledMarketPlugin, tool: HarnessId) {
  const showMarket = titleShared(entry.source, plugin.name);
  const named = showMarket ? `${pluginTitle(plugin)} (${marketTitle(entry)})` : pluginTitle(plugin);
  const { box, mark, words } = lineBox(plugin.name, entry.name, entry.source, tool);
  const own = typeof box === 'object' ? box : undefined;
  const note = [marketTitle(entry), plugin.description, own?.line ? own.off : undefined].filter(Boolean).join(' · ');
  const live = clickOn(entry.source, plugin.name);
  const pending = live && live.state !== 'ended' ? live : undefined;
  const liveText = pending ? (pending.state === 'waiting' ? pending.said.waiting : pending.said.running) : undefined;
  const liveRow = pending && (!pending.tool || pending.tool === tool) ? h('span.plugin-click', { 'data-click': pending.state }, pending.state === 'waiting' ? icon('clock', 12) : icon('refresh-cw', 12, 'spin'), h('span', {}, liveText)) : null;
  const stateText = own ? own.line ?? (mark && (mark === 'kept-off' || mark === 'stays' || own.held) ? MARK_WORDS[mark] : undefined) : undefined;
  const stateTip = own?.line && own.off ? (mark === 'kept-off' ? `${words} ${own.off}` : own.off) : words;
  const stateWhy = stateText && own?.line && own.off ? infoMark(`harness-plugin-why-${entry.name}-${plugin.name}`, `${named}: ${stateText}`, own.off) : null;
  const stateRow = stateText ? (stateWhy ? h('span.harness-plugin-state-line', {}, h('span.harness-plugin-state', { title: stateTip }, stateText), stateWhy) : h('span.harness-plugin-state', { title: stateTip }, stateText)) : null;
  const does = own && mark && market.view ? boxDoes(market.view, entry, plugin.name, tool, mark, own.ticked, true, named) : undefined;
  const disabled = own?.off || liveText || state.busy || pluginBusy(entry.source, plugin.name);
  const pageLink = button({ variant: 'link', size: 'small', label: 'Its page', name: `Open ${named} in ${pageNames.plugins}`, id: `harness-plugin-${entry.name}-${plugin.name}`,
    onclick: () => { showPage('plugins'); browse({ source: entry.source, plugin: plugin.name, tab: 'plugins', find: '', category: undefined, hookTool: tool }); } });
  const control = own ? toggle({ on: own.ticked, label: `${named} in ${names[tool]}`, disabled, attrs: does ? { title: does, 'aria-description': does } : {},
    id: `harness-plugin-switch-${entry.name}-${plugin.name}`, onchange: () => turnPlugin(entry, plugin.name, own.ticked ? 'keep-out' : 'let-in', tool) }) : null;
  const [uninstall, question] = own ? uninstallControl(entry, plugin, tool, `harness-plugin-uninstall-${entry.name}-${plugin.name}`, own, showMarket) : [null, null];
  // Its id is the row's installed id: two plugins' names joined by a hyphen with their marketplaces' can be one string.
  const updates = market.view?.canWrite ? updateOps(market.view, entry, plugin).filter(op => op.tool === tool) : [];
  const update = updates.length ? updateButton(updates, `harness-plugin-update-${installId}`, { row: true }) : null;
  const target = updates.some(op => op.action === 'update') ? versionToCompare(plugin, shownDetail(pluginKey(entry.source, plugin.name))) : undefined;
  const updateLabel = update && versionDiffers(version, target) ? update.querySelector('.btn-label') : null;
  if (updateLabel) updateLabel.textContent = `Update to ${target} in ${names[tool]}`;
  const switchSlot = h('span.harness-plugin-switch', control ? {} : { 'aria-hidden': 'true' }, control);
  const actions = [update, uninstall, pageLink].filter(Boolean);
  return h('div.harness-plugin', { role: 'listitem', title: note || undefined },
    switchSlot,
    h('div.harness-plugin-text', {},
      h('strong', {}, pluginTitle(plugin), version ? h('span.harness-plugin-version', {}, ` ${version}`) : null, showMarket ? h('span.harness-plugin-market', {}, ` · ${marketTitle(entry)}`) : null),
      liveRow ?? stateRow),
    actions.length ? h('div.harness-plugin-actions', {}, actions) : null,
    question);
}

function pluginsTab(tool: HarnessId) {
  const plugins = pluginsIn(tool);
  const cowork = tool === 'claude-cli' && state.home && hasCowork(state.home.snapshots)
    ? h('p.tools-note', { id: 'harness-plugins-cowork' }, icon('info', 14, 'tone-muted'), `Cowork ${coworkWords.card}.`) : null;
  const page = (...body: (Node | null)[]) => h('div.page', {}, h('div.scroll.harness-scroll', { id: 'harness-body' }, ...body, cowork));
  if (plugins.state === 'reading') return page(h('p.empty', {}, 'Reading marketplaces…'));
  if (plugins.state === 'failed') return page(emptyState('circle-alert', 'Marketplaces could not be read', 'Nothing changed.', button({ label: 'Try again', id: 'harness-plugins-retry', onclick: () => void loadPlugins(false, state.home?.readId) })));
  if (plugins.state === 'unsupported') {
    // Only the tools that take a plugin whole are named as where plugins install; this one takes a plugin's items.
    const takers = (market.view?.tools ?? []).filter(takesPlugins);
    return page(emptyState('puzzle', takesItemsOnly(names[tool]), `${takers.length ? `Central Knot installs marketplace plugins into ${andList(takers.map(each => names[each]))}. A plugin’s page on ${pageNames.plugins} puts ${takenItems([tool])} in ${names[tool]} as items of Central Knot’s that follow the plugin. ` : ''}${names[tool]}’s own ${tool === 'antigravity-cli' ? 'plugins' : 'packages'} stay as they are.`));
  }
  // What could not be checked is said, so the list is never taken for everything installed.
  const unsure = [...plugins.unknown.map(({ plugin, reason }) => `${pluginTitle(plugin)}: ${reason}`), ...plugins.unreadable.map(name => `${name} could not be read.`)];
  const unsureNote = unsure.length ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), h('span', {}, `Not known for ${plural(unsure.length, 'plugin')}: ${unsure.join(' ')} `,
    button({ variant: 'link', size: 'micro', label: `Open ${pageNames.plugins}`, id: 'harness-plugins-unsure', onclick: () => showPage('plugins') }))) : null;
  // Counted too (pluginstatus.ts pluginsInstalled), with no page on the Plugins page: those the tool records from a marketplace no tool lists, excluding real installs already shown above (e.g. Anthropic Directory matches).
  const shownIds = new Set(plugins.installed.map(item => item.installId));
  const unlisted = (state.home?.pluginItems ?? []).filter(install => install.tool === tool && !install.listed && !shownIds.has(installId(install.plugin, install.marketName)));
  const unlistedNote = unlisted.length ? h('p.tools-note', { id: 'harness-plugins-unlisted' }, icon('info', 14, 'tone-muted'),
    `Installed from a marketplace not on ${pageNames.plugins}: ${andList(unlisted.map(install => `${install.plugin} (${install.marketName})`))}.`) : null;
  // Where the tool's own record can't be read, what it has isn't known: never "No plugins".
  const unread = pluginsInstalled(state.home, tool).state === 'unknown' ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), pluginsUnreadText(tool)) : null;
  if (unread && !plugins.installed.length && !unlisted.length) return page(unread, unsureNote);
  if (!plugins.installed.length && !unlisted.length) return page(unsureNote, emptyState('puzzle', `No plugins in ${names[tool]}`, `None of the plugins in your marketplaces is installed in ${names[tool]}.`,
    button({ variant: 'outline', label: 'Browse plugins', id: 'harness-browse-plugins', onclick: () => showPage('plugins') })));
  const stopped = plugins.installed.length && market.view ? viewStopped(market.view) : undefined;
  const stoppedNote = stopped ? h('p.tools-note', { id: 'harness-plugins-stopped' }, icon(market.view?.canWrite ? 'circle-alert' : 'eye', 14, market.view?.canWrite ? 'tone-warning' : 'tone-muted'), stopped) : null;
  return page(unread, unsureNote, unlistedNote, stoppedNote,
    plugins.installed.length ? h('div.harness-plugins', { role: 'list' }, plugins.installed.map(item => pluginRow(item, tool))) : null);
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
