// Pieces the marketplace, plugin and Harnesses Plugins pages draw: the add box and suggested offers (`addBox`, `suggestions`), a plugin's switch and its click's line (clickNote), one box verdict
// (`boxVerdict`) and tool partition (`pluginsForTool`) shared by `markCell`, `toolBox` and Harnesses, Uninstall… beside a tool's copy
// (uninstallControl, a tool's Plugins tab and a tool's line in the Library too, matrix.ts pluginLine), Update and the line it ends
// (updateLine), the link to its items in the Library (libraryLink), the names over the two kinds of tool column (COLUMN_GROUPS),
// a README, and "a · b · c" lines. The switch's, a box's and Uninstall's click wait their
// turn (pluginstate.ts turnPlugin); Update acts at once (applyPluginOps). What they say comes from pluginstatus.ts.
import { acting, passFocus, rerender, state as app } from './app.ts';
import { button, closeButton, h, icon, infoCardId, infoMark, toggle, whyOff, type Child } from './dom.ts';
import { markdown } from './markdown.ts';
import { plural } from './model.ts';
import { componentsFrom } from './pluginoutcomes.ts';
import { findInstalledPlugin } from './plugincell.ts';
import { installedPartKey, prepareTakeApart, stoppedPartsWords, takeApartAskLines, takeApartConfirm, takeApartPlan, type LineFacts, type SiblingFacts, type TakeApartPlan } from './pluginline.ts';
import { pluginKey, resultLines, succeeded, type PluginOp } from './pluginplan.ts';
import { addMarketplace, applyPluginOps, clickOn, declineMarketplace, lineBusy, market, onlyInstructionsNow, onlyLines, openLink, outcomeReplacesRun, pickMarketplaceFolder, pluginBusy, pluginsResultPlace, readAgainNow, runDisplay, shownDetail, turnPlugin, viewCurrent, type OutcomeCompletion, type PluginClick } from './pluginstate.ts';
import { ONLY_INSTRUCTIONS, activeAloneLines, addWords, boxOf, cantInstallAgain, cantUninstall, copyStale, foundIn, hasCompatibleItemsForTool, inUseIn, installId, installsIn, itemsAllIn, itemsIn, marketTitle, offersUninstall, otherVersions, otherVersionsLine, outdated, pageOfPart, stateOf, switchOn, switchPartial, switchWords, toolMark, uninstallAsk, uninstallFacts, updateItemTools, updateTools, versionToCompare, viewStopped, waitsToMove, type InstalledMarketPlugin, type MarketPlugin, type ToolMark } from './pluginstatus.ts';
import type { PluginItemAt } from './pluginswitch.ts';
import { pluginUpdates } from './pluginupdateview.ts';
import { pluginLink } from './sourcelink.ts';
import type { Components, HarnessId, HomeView, MarketplaceView, NamedPart, OfferedPart, PluginDetail, PluginView, PluginsView, TakeApartConfirm } from './types.ts';
import { takesPlugins } from './presence.ts';
import { pagePlatform } from './machine.ts';
import { andList, byToolOrder, pageNames, toolNames as names, withMacGitSetup } from './words.ts';
import { pluginFrom, pluginsHere } from './origins.ts';
import { openKind } from './matrix.ts';

/** The add box: open with no marketplaces yet, otherwise one "Add marketplace" button that opens it (with any populated Suggested offers inside). */
export function addBox(first: boolean, offers: HTMLElement | null = null) {
  if (!first && !market.addOpen) {
    return h('div.market-add', {}, button({ variant: 'ghost', size: 'small', icon: 'plus', label: 'Add marketplace', id: 'open-add-marketplace', disabled: acting(),
      onclick: () => { market.addOpen = true; rerender(); requestAnimationFrame(() => document.getElementById('marketplace-source')?.focus()); } }));
  }
  // One add at a time: Enter while one is being read does nothing (the box is disabled then too).
  const add = () => { if (!acting() && market.draftSource.trim()) void addMarketplace(market.draftSource.trim()); };
  const closePanel = (clear: boolean) => {
    market.addOpen = false;
    if (clear) market.draftSource = '';
    rerender();
    document.getElementById('open-add-marketplace')?.focus({ preventScroll: true });
  };
  const onPanelKey = !first ? (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    closePanel(false);
  } : undefined;
  const input = h('input.market-add-input', { id: 'marketplace-source', type: 'text', disabled: !!acting(), ...whyOff(acting()), placeholder: 'owner/repo, Git URL or folder', 'aria-label': 'Marketplace to add', 'aria-describedby': infoCardId('market-add-sources-info'), spellcheck: 'false', value: market.draftSource,
    oninput: (event: Event) => { market.draftSource = (event.target as HTMLInputElement).value; const go = document.getElementById('add-marketplace') as HTMLButtonElement | null; if (go) go.disabled = !!acting() || !market.draftSource.trim(); },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter') add(); } });
  const close = first ? null : closeButton(() => closePanel(true), { id: 'close-add-marketplace', label: 'Close' });
  const isMac = pagePlatform(navigator.userAgent) === 'darwin';
  const sourcesInfo = infoMark('market-add-sources-info', isMac ? 'Links and Git setup' : 'Other links', withMacGitSetup(`Any other link, to a folder of skills, agents or MCP servers, or to one plugin, goes on ${pageNames.sources}.`, isMac));
  return h(`div.market-add.market-add-open${first ? '.market-add-first' : ''}`, onPanelKey ? { onkeydown: onPanelKey } : {},
    h('div.market-add-head', {}, h('label.market-add-label', { for: 'marketplace-source' }, 'Add a marketplace'), close),
    h('div.market-add-field', { 'data-info-block': true }, input, sourcesInfo),
    h('div.market-add-actions', {},
      button({ variant: 'primary', size: 'small', label: 'Add', id: 'add-marketplace', disabled: acting() || !market.draftSource.trim(), onclick: add }),
      button({ variant: 'outline', size: 'small', icon: 'folder-plus', label: 'Folder…', name: 'Choose a marketplace folder', id: 'pick-marketplace-folder', disabled: acting(), onclick: () => void pickMarketplaceFolder().then(folder => { if (folder) void addMarketplace(folder); }) })),
    offers);
}

/**
 * Marketplaces offered without being looked for (suggested.ts): each named with the tools here it is the default of, an
 * Add button and a way to say no for good. Nothing is fetched or listed until Add. `place`: `'add'` (folded inside the
 * open `+ Add marketplace` panel) or `'first'` (empty page).
 */
export function suggestions(view: PluginsView, place: 'add' | 'first' = 'add') {
  const offers = view.suggested ?? [];
  if (!offers.length) return null;
  const id = (source: string) => source.replace(/[^A-Za-z0-9]+/g, '-');
  // Off, like Add, while something else is being read or added: one piece of work on the page at a time.
  const no = (offer: { source: string; name: string }) => {
    const made = closeButton(() => void declineMarketplace(offer.source, offer.name), { id: `suggested-no-${id(offer.source)}`, label: `Don’t suggest ${offer.name}` });
    if (acting()) { made.setAttribute('disabled', ''); made.title = acting()!; }
    return made;
  };
  return h(`div.market-suggested.market-suggested-${place}`, { role: 'group', 'aria-label': 'Suggested marketplaces' },
    h('h3.market-suggested-title', {}, 'Suggested'),
    h('ul', {}, offers.map(offer => {
      const forTools = `For ${andList(offer.tools.map(tool => names[tool]))}`;
      return h('li.market-suggestion', { title: `${forTools}. ${offer.source}. Adding it lists its plugins here and installs nothing.` },
        h('span.market-suggestion-text', {}, h('span.market-suggestion-name', {}, offer.name), h('span.market-suggestion-meta', {}, forTools)),
        button({ variant: 'outline', size: 'small', label: 'Add', name: `Add ${offer.name}`, id: `suggested-add-${id(offer.source)}`, disabled: acting(), onclick: () => void addMarketplace(offer.source) }),
        no(offer));
    })));
}

/** The name a plugin is shown by: its display name when the catalog gives one. */
export const pluginTitle = (plugin: PluginView) => plugin.displayName ?? plugin.name;

/**
 * "Its items in the Library", on a plugin's page and its row on Plugins, where it has a row in the Library, an Off item linked
 * to it too (origins.ts pluginsHere; none for a plugin only listed): the Library on All, From set to it (matrix.ts openKind).
 */
export function libraryLink(entry: MarketplaceView, plugin: PluginView, id: string, look: 'page' | 'row') {
  const from = pluginFrom(plugin.name, entry.name);
  if (!app.home || !pluginsHere(app.home).has(from)) return null;
  const go = (event: Event) => { event.stopPropagation(); openKind('all', { from }); };
  return look === 'page' ? button({ variant: 'link', size: 'micro', label: 'Its items in the Library', id, onclick: go })
    : h('button.text-action.plugin-row-library', { type: 'button', id, title: 'Its items in the Library', onclick: go }, 'Its items in the Library');
}

/** What a plugin holds, as far as known: the catalog's counts, or its files once read (a plugin kept elsewhere). */
export function componentsOf(entry: MarketplaceView, plugin: PluginView): Components | undefined {
  if (plugin.components) return plugin.components;
  // A plugin kept elsewhere has no counts from the catalog; once the marketplace's copy of its files is read, they give them.
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  return detail?.offered ? componentsFrom(detail) : undefined;
}

/** How each mark looks (style.css's cell classes) and its glyph. */
const MARK_LOOKS: Record<ToolMark, { look: string; glyph: () => Element }> = {
  installed: { look: 'cell-synced.cell-on', glyph: () => icon('check', 16) },
  outdated: { look: 'cell-synced.cell-on', glyph: () => icon('check', 16) },
  items: { look: 'cell-synced.cell-on', glyph: () => icon('check', 16) },
  'kept-off': { look: 'cell-not-brought', glyph: () => icon('unplug', 14) },
  stays: { look: 'cell-differs.cell-on', glyph: () => icon('circle-alert', 14) },
  waits: { look: 'cell-waiting', glyph: () => icon('clock', 14) },
  'not-brought': { look: 'cell-not-brought', glyph: () => icon('circle-off', 14) },
  missing: { look: 'cell-differs', glyph: () => icon('circle-alert', 14) },
  'parts-waiting': { look: 'cell-waiting', glyph: () => icon('clock', 14) },
  cannot: { look: 'cell-cannot', glyph: () => h('span.cannot-dash', { 'aria-hidden': 'true' }, '–') },
  absent: { look: 'cell-absent', glyph: () => h('span', { 'aria-hidden': 'true' }) },
  unknown: { look: 'cell-differs', glyph: () => icon('circle-question-mark', 16) },
  'not-known': { look: 'cell-differs', glyph: () => icon('circle-question-mark', 16) },
};

/**
 * A box's look (style.css's cell classes) and its glyph, as the plugin's page draws it: `ticked` with its mark's (a check where none
 * is given), `some` of its items there (a minus), `unticked` (empty), or `cannot` (a dash). Shared by toolBox and a tool's Whole plugin
 * box on an opened row (matrix.ts pluginLine).
 */
export function boxLook(state: 'ticked' | 'some' | 'unticked' | 'cannot', mark: ToolMark = 'items'): { look: string; glyph: () => Element | null } {
  if (state === 'some') return { look: MARK_LOOKS.items.look, glyph: () => icon('minus', 16) };
  if (state === 'unticked' && mark === 'kept-off') return MARK_LOOKS['kept-off'];
  return state === 'ticked' ? MARK_LOOKS[mark] : state === 'cannot' ? MARK_LOOKS.cannot : { look: 'cell-absent', glyph: () => null };
}

/** Whether plugins change by themselves now: the automatic updates on, and Automatic sync on (pluginupdates.ts). */
export const updatesRun = () => !!pluginUpdates.view?.on && !pluginUpdates.view.paused;

/** One tool's mark for a plugin, with its sentence (pluginstatus.ts toolMark), as the list and the plugin page show it. */
export function markOf(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, offered: string | undefined) {
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  return toolMark(view, entry, plugin.name, tool, entry.switches?.[plugin.name]?.tools[tool],
    { outdated: outdated(entry, plugin.name, tool, offered, detail) && !cantUninstall(view, entry, plugin.name, tool), stale: copyStale(entry, plugin.name, tool, offered, detail), auto: updatesRun(), components: componentsOf(entry, plugin) });
}

/** One tool's effective mark on the marketplace list: converts confirmed instructions-only `absent` cells to `cannot` across all tools, shared by markCell and legend. */
export function gridMarkOf(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, offered: string | undefined): { mark: ToolMark; words: string } {
  const raw = markOf(view, entry, plugin, tool, offered);
  return raw.mark === 'absent' && onlyInstructionsNow(entry, plugin) ? { mark: 'cannot', words: `${raw.words} ${ONLY_INSTRUCTIONS}` } : raw;
}

/** One tool's box verdict for a plugin, shared by markCell (`grid = true`), toolBox (`grid = false`), and Harnesses' Plugins tab. */
export function boxVerdict(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, offered: string | undefined, grid = false) {
  const { mark, words } = (grid ? gridMarkOf : markOf)(view, entry, plugin, tool, offered);
  const box = boxOf(view, entry, plugin.name, tool, { mark, words }, componentsOf(entry, plugin));
  const onlyIns = onlyInstructionsNow(entry, plugin) && !box.ticked && (!grid || mark !== 'kept-off');
  const off = box.off ?? (onlyIns ? ONLY_INSTRUCTIONS : undefined);
  const canLetIn = !box.ticked && !box.held && mark !== 'kept-off' && !onlyIns;
  return { mark, words, box, off, canLetIn };
}

export interface AvailableMarketPlugin extends MarketPlugin { mark: ToolMark; words: string; off?: string }
export interface ToolPlugins { active: InstalledMarketPlugin[]; available: AvailableMarketPlugin[]; unknown: (MarketPlugin & { reason: string })[]; unreadable: string[]; hasUnknown: boolean }
const byPluginTitle = (a: MarketPlugin, b: MarketPlugin) =>
  pluginTitle(a.plugin).localeCompare(pluginTitle(b.plugin), undefined, { sensitivity: 'base' })
  || marketTitle(a.entry).localeCompare(marketTitle(b.entry), undefined, { sensitivity: 'base' })
  || a.entry.source.localeCompare(b.entry.source);

/** Active (installed or items-on) and available-to-let-in plugins for one tool, from one verdict (boxVerdict). */
export function pluginsForTool(view: PluginsView, tool: HarnessId): ToolPlugins | null {
  if (!view.tools.includes(tool)) return null;
  const base = takesPlugins(tool) ? installsIn(view, tool)! : {
    installed: view.marketplaces.flatMap(entry => entry.plugins.filter(plugin => itemsIn(entry, plugin.name, tool))
      .map(plugin => ({ entry, plugin, installId: installId(plugin.name, entry.name) }))).sort(byPluginTitle),
    unknown: [] as (MarketPlugin & { reason: string })[],
    unreadable: view.marketplaces.filter(entry => entry.problem && !entry.plugins.length).map(entry => marketTitle(entry) || entry.source),
  };
  const available: AvailableMarketPlugin[] = [];
  let hasUnknown = false;
  for (const entry of view.marketplaces) {
    for (const plugin of entry.plugins) {
      if (entry.switches?.[plugin.name]?.tools[tool]?.has === 'unknown') hasUnknown = true;
      const offered = versionToCompare(plugin, shownDetail(pluginKey(entry.source, plugin.name)));
      const verdict = boxVerdict(view, entry, plugin, tool, offered, true);
      if (verdict.canLetIn) available.push({ entry, plugin, mark: verdict.mark, words: verdict.words, ...(verdict.off ? { off: verdict.off } : {}) });
    }
  }
  available.sort(byPluginTitle);
  return { active: base.installed, available, unknown: base.unknown, unreadable: base.unreadable, hasUnknown };
}

const stopClick = (event: Event) => event.stopPropagation();

/** A tool's cell while a command runs there for the plugin, or undefined. */
function workingCell(entry: MarketplaceView, plugin: PluginView, tool: HarnessId, id: string) {
  const working = market.working;
  if (working?.source !== entry.source || working.plugin !== plugin.name || !working.tools.includes(tool)) return undefined;
  return h('div.ov-cell', { role: 'cell' },
    h('span.cell-button.cell-working', { id, 'aria-label': `${names[tool]}: working…`, title: 'Running that tool’s own command…', onclick: stopClick }, icon('refresh-cw', 14, 'spin')));
}
/** A tool's box while its click waits its turn in the page's list: the list's clock mark (pluginparts.ts clickNote), or undefined. */
function waitingCell(entry: MarketplaceView, plugin: PluginView, tool: HarnessId, id: string) {
  const click = clickOn(entry.source, plugin.name);
  if (click?.state !== 'waiting') return undefined;
  const scopedBatch = Array.isArray(click.scope) && (click.what === 'place-items' || click.what === 'remove-items');
  if ((click.tool && click.tool !== tool) || (scopedBatch && !click.scope!.includes(tool))) return undefined;
  return h('div.ov-cell', { role: 'cell' }, h('span.cell-button.cell-box.cell-waiting', { id, 'data-click': 'waiting', 'aria-label': `${names[tool]}: ${click.said.waiting}`, title: click.said.waiting, onclick: stopClick }, icon('clock', 14)));
}

/**
 * One tool's box for one plugin on the list: actionable cells render as native checkbox buttons that stop click propagation
 * and toggle that single tool, preserving list glyphs (`missing`, `waits`, `kept-off`, `not-brought`) and mixed `minus`;
 * held, disabled, or bulk-Select (`selecting`) settled cells stay quiet read-only marks (`span.cell-plain`; Select renders active cells as `On`/`Some`).
 */
export function markCell(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, marketIndex: number, offered: string | undefined, selecting = false) {
  const id = `pcell-${marketIndex}-${plugin.name}-${tool}`;
  const live = workingCell(entry, plugin, tool, id) ?? waitingCell(entry, plugin, tool, id);
  if (live) return live;
  const { mark, words, box, off } = boxVerdict(view, entry, plugin, tool, offered, true);
  const items = itemsThere(mark, tool), some = items && !itemsAllIn(entry, plugin.name, tool);
  const aloneCount = takesPlugins(tool) && mark === 'cannot' ? activeAloneLines(entry, plugin.name, tool).length : 0;
  const { look, glyph } = some || aloneCount > 0
    ? { ...(mark === 'stays' ? MARK_LOOKS.stays : MARK_LOOKS.items), glyph: () => icon('minus', 16) }
    : MARK_LOOKS[mark];
  if (box.held || off || selecting) {
    const label = aloneCount > 0
      ? `${names[tool]}: ${plural(aloneCount, 'individual item')} placed alone. ${words}`
      : box.held && box.installOnly && hasCompatibleItemsForTool(plugin, tool) ? `${words} Open ${plugin.name} to place compatible individual items.`
      : box.held ? words : off ? `${words} ${off}` : words;
    const selectWord = selecting ? (some || aloneCount > 0 ? 'Some' : mark === 'installed' || mark === 'outdated' || mark === 'items' ? 'On' : undefined) : undefined;
    return h('div.ov-cell', { role: 'cell' }, h(`span.cell-button.cell-mark.cell-plain.${look}`, {
      id, role: 'img', title: label, 'aria-label': label, 'data-state': mark,
      ...(aloneCount > 0 ? { 'data-alone': String(aloneCount) } : {}),
    }, selectWord ? h('span.cell-select-state', { 'aria-hidden': 'true' }, selectWord) : glyph()));
  }
  const label = `${words} ${boxDoes(view, entry, plugin.name, tool, mark, box.ticked)}`;
  const busy = pluginBusy(entry.source, plugin.name);
  return h('div.ov-cell', { role: 'cell' }, h(`button.cell-button.cell-box.${look}`, {
    type: 'button', id, role: 'checkbox', 'aria-checked': some ? 'mixed' : String(box.ticked),
    'aria-label': label, title: label, 'data-state': mark,
    disabled: busy,
    onclick: (event: Event) => { event.stopPropagation(); if (!busy) turnPlugin(entry, plugin.name, box.ticked ? 'keep-out' : 'let-in', tool); },
  }, glyph()));
}

/** A tool that takes items one by one with its items there, kept out by its box or not (`stays`): drawn and counted as its items. */
export const itemsThere = (mark: ToolMark, tool: HarnessId) => mark === 'items' || (mark === 'stays' && !takesPlugins(tool));

/**
 * One tool's box on the plugin's page (pluginstatus.ts boxOf: ticked, or off with why), whose click joins the page's list
 * (pluginstate.ts turnPlugin; what it records: pluginrecord.ts A TOOL'S BOX). Its name and tooltip say what a click will do, then
 * `notes`: what else the page has to say of that tool (pluginpage.ts wholeCell, which passes the `verdict` it read).
 */
export function toolBox(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, marketIndex: number, offered: string | undefined, notes?: string,
  verdict = boxVerdict(view, entry, plugin, tool, offered), standaloneOn = 0) {
  const id = `pbox-${marketIndex}-${plugin.name}-${tool}`;
  const { mark, words, box, off } = verdict;
  // Ticked with its items in full only where each is on there or the same as his (pluginstatus.ts itemsAllIn); else a dash, mixed.
  // An uninstalled native tool with verified On standalone items renders presentation-only mixed while keeping box.ticked false (clicking still sends let-in).
  const items = itemsThere(mark, tool), standaloneMixed = standaloneOn > 0 && !(box.ticked || box.held || mark === 'kept-off');
  const some = (items && !itemsAllIn(entry, plugin.name, tool)) || standaloneMixed;
  const aloneLead = standaloneOn > 0 && !box.ticked && mark !== 'kept-off'
    ? `${plural(standaloneOn, box.held ? 'individual item' : 'item')} ${standaloneOn === 1 ? 'is' : 'are'} placed alone here.` : '';
  const label = `${box.held ? [aloneLead, words].filter(Boolean).join(' ') : [words, aloneLead, off ?? boxDoes(view, entry, plugin.name, tool, mark, box.ticked)].filter(Boolean).join(' ')}${notes ? ` ${notes}` : ''}`;
  const { look, glyph } = boxLook(some ? 'some' : !(box.ticked || box.held || mark === 'kept-off') ? 'unticked' : 'ticked', items ? 'items' : mark);
  return workingCell(entry, plugin, tool, id) ?? waitingCell(entry, plugin, tool, id) ?? h('div.ov-cell', { role: 'cell' }, h(`button.cell-button.cell-box.${look}`, { type: 'button', id, role: 'checkbox', 'aria-checked': some ? 'mixed' : String(box.ticked),
    'aria-label': label, title: label, 'data-state': mark, disabled: !!off || pluginBusy(entry.source, plugin.name),
    onclick: () => { if (!off) turnPlugin(entry, plugin.name, box.ticked ? 'keep-out' : 'let-in', tool); } }, glyph()));
}

/** Moves focus to an opened confirmation's Cancel button, or back to its opener (falling back to Select / Find) on close. */
export function focusAsk(open: boolean, cancelId: string, returnId: string, preventScroll = false): void {
  const target = document.getElementById(open ? cancelId : returnId);
  (target && !target.hasAttribute('disabled') ? target : document.getElementById('library-select') ?? document.getElementById('find'))?.focus(preventScroll ? { preventScroll: true } : undefined);
}

/** Inline confirmation band with Escape-to-close (stopping propagation) and Cancel beside `confirm`. */
export function askBand(id: string, body: Child | readonly Child[], confirm: HTMLElement, close: () => void, extra = ''): HTMLElement {
  return h(`div.band.uninstall-ask${extra}`, { role: 'alert', onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } } },
    h('span.band-text', {}, ...(Array.isArray(body) ? body : [body])),
    h('span.uninstall-ask-actions', {}, button({ variant: 'outline', size: 'small', label: 'Cancel', id: `${id}-cancel`, onclick: close }), confirm));
}

/**
 * Uninstall… beside a tool's copy where its box offers it (pluginstatus.ts offersUninstall), outside the box's state line: the
 * button, and in its place while open the question (uninstallAsk), one open at a time (market.asking), on a line of its own with
 * its two buttons together under its words. Cancel has the focus; it and Escape close the question (Escape goes no further, so
 * nothing else on the page closes with it), the focus back on Uninstall…; its confirm is the tool's own uninstall (turnPlugin
 * `uninstall`). `line`: a tool's line in the Library (matrix.ts pluginLine), whose confirm is that line's own click (`confirm`,
 * pluginstate.ts turnFromLine) and whose own state turns both buttons off (`off`: its click waiting or running, Select, a home that can't change).
 */
export function uninstallControl(entry: MarketplaceView, plugin: PluginView, tool: HarnessId, id: string, box: { off?: string }, showMarket = false,
  line?: { confirm: () => void; off: boolean }): [HTMLElement | null, HTMLElement | null] {
  if (!offersUninstall(entry, plugin.name, tool, box)) return [null, null];
  const key = pluginKey(entry.source, plugin.name), asks = `${key}\u0000${tool}`, busy = pluginBusy(entry.source, plugin.name) || !!line?.off;
  // Opened, the question reads the plugin as it is now (pluginstate.ts readAgainNow): the copy compared, what the tool keeps for
  // it; its confirm (in the danger look, as Delete it now's) waits for that read.
  const ask = (open: boolean) => {
    if (open) readAgainNow(entry.source, plugin.name);
    market.asking = open ? asks : undefined; rerender();
    // Closed, the focus goes back to Uninstall…; where that is off now (Select's mode, on the Library), to Select's Done, else Find.
    focusAsk(open, `${id}-cancel`, id, open && !!line);
  };
  if (market.asking !== asks) return [h('button.text-action.text-danger-quiet.plugin-uninstall', { type: 'button', id, disabled: busy, onclick: () => ask(true) }, 'Uninstall…'), null];
  // A new view drops a read in flight (pluginstate.ts markDetailsStale): the open question asks again, and acts on its answer alone.
  if (!market.details.has(key)) readAgainNow(entry.source, plugin.name);
  const read = market.details.get(key), detail = read && !read.reading ? read.value : undefined, facts = uninstallFacts(entry, plugin, tool, detail);
  const confirm = button({ variant: 'outline', size: 'small', label: `Uninstall from ${names[tool]}`, id: `${id}-confirm`, disabled: busy || detail === undefined,
    onclick: () => { if (line) passFocus(`${id}-confirm`, [id, `${id}-confirm`]); market.asking = undefined; if (line) line.confirm(); else turnPlugin(entry, plugin.name, 'uninstall', tool); } });
  confirm.classList.add('delete-now');
  const title = showMarket ? `${pluginTitle(plugin)} (${marketTitle(entry)})` : pluginTitle(plugin);
  return [null, askBand(id, uninstallAsk(title, tool, facts), confirm, () => ask(false))];
}

/** Fresh home ownership snapshot fetched when take-apart's confirmation question opens, without triggering a full view reload. */
let takeApartFresh: { key: string; seq: number; reading: boolean; home?: HomeView; failed?: boolean; changed?: boolean; revealed?: boolean } | undefined;
let takeApartSeq = 0;

const PAGE_TAKE_APART = 'take-apart:page\u0000';

/** Scoped `market.asking` key for Take apart (kept distinct between Library/tab lines and initiating Plugin-page file rows). */
export const takeApartAskKey = (scope: 'line' | 'page', source: string, plugin: string, skillKey: string, rowKey = '') =>
  `take-apart:${scope}\u0000${pluginKey(source, plugin)}\u0000${skillKey}\u0000claude-cli${rowKey ? `\u0000${rowKey}` : ''}`;

/** Clears any Plugin-page Take apart prompt and its fresh ownership snapshot when leaving that plugin page. */
export function clearPageTakeApart(): void {
  if (market.asking?.startsWith(PAGE_TAKE_APART)) market.asking = undefined;
  if (takeApartFresh?.key.startsWith(PAGE_TAKE_APART)) takeApartFresh = undefined;
}

/** Shared listing/install gate for Claude Code Take apart (Library and Plugin page): current exact healthy listing, non-directory install, no reinstall hold or migration, and Uninstall… offered. */
export function canTakeApartIn(
  entry: MarketplaceView | undefined, plugin: string, tool: HarnessId, box: { off?: string } | 'unlisted' | 'ambiguous' | undefined, currentView = viewCurrent(),
): PluginView | undefined {
  if (!currentView || !entry || entry.stale || entry.problem || typeof box !== 'object') return undefined;
  const listed = entry.plugins.find(each => each.name === plugin);
  const toolState = stateOf(entry, plugin, tool);
  if (!listed || cantInstallAgain(entry, plugin) || waitsToMove(entry, plugin)) return undefined;
  if (toolState.state !== 'installed' || toolState.directory) return undefined;
  return offersUninstall(entry, plugin, tool, box) ? listed : undefined;
}

/** Builds O(1) sibling-ownership and target-skill lookups across `home` for one plugin in Claude Code. */
function claudeOwnership(home: HomeView | undefined, plugin: string, marketName: string) {
  const link = pluginLink(plugin, marketName);
  const byKind = {
    skills: new Map((home?.skills.items ?? []).map(each => [each.key, each])),
    agents: new Map((home?.agents.items ?? []).map(each => [each.key, each])),
    mcp: new Map((home?.mcp.items ?? []).map(each => [each.key, each])),
  };
  const inspectSibling = (part: OfferedPart): SiblingFacts => {
    const kind = pageOfPart[part.kind], page = home?.[kind], fact = byKind[kind].get(part.key);
    const lib = page?.library[part.key], inLib = lib && !lib.deleted ? lib : undefined;
    const samePlugin = fact?.fromSource?.link === link;
    const unseen = page?.gate?.state === 'stopped' || !!page?.unread?.includes('claude-cli') || !!fact?.unseen?.['claude-cli'];
    const hasOwnCopy = !!fact?.copies['claude-cli'] && (!samePlugin || inLib?.applied?.['claude-cli'] === undefined);
    const hasOutside = !!fact && !fact.copies['claude-cli'] && (!!fact.loads?.['claude-cli'] || !!fact.alsoLoads?.['claude-cli']);
    return { unseen, personal: hasOwnCopy || hasOutside || (!!inLib && !inLib.source), otherOwned: !!inLib && !!inLib.source && !samePlugin };
  };
  return { byKind, inspectSibling };
}

/** Projects Claude Code standalone target, target-skills readability, skill folder readers, and per-sibling ownership/unread state from `home`. */
export function claudeTakeApartState(
  home: HomeView | undefined, plugin: string, marketName: string, targetKey: string,
): { standaloneTarget: boolean; targetUnreadable: boolean; readers: HarnessId[]; inspectSibling: (part: OfferedPart) => SiblingFacts } {
  const { byKind, inspectSibling } = claudeOwnership(home, plugin, marketName);
  const skillsPage = home?.skills, skillFact = byKind.skills.get(targetKey);
  const readsFrom = skillsPage?.readsFrom ?? {};
  const readers = (Object.keys(readsFrom) as HarnessId[]).filter(each => readsFrom[each] === 'claude-cli');
  const targetUnreadable = !skillsPage || skillsPage.gate?.state === 'stopped' || !!skillsPage.unread?.includes('claude-cli') || !!skillFact?.unseen?.['claude-cli'];
  const standaloneTarget = !!skillFact && (!!skillFact.copies['claude-cli'] || !!skillFact.loads?.['claude-cli'] || !!skillFact.alsoLoads?.['claude-cli']);
  return { standaloneTarget, targetUnreadable, readers, inspectSibling };
}

/** Precomputed per-draw Claude Code take-apart index for the Plugin page (O(N) once per draw, O(1) per skill row). */
export function claudeTakeApartIndex(
  home: HomeView | undefined, entry: MarketplaceView, listedPlugin: PluginView, box: LineFacts['box'],
  detail: PluginDetail | undefined, uninstallOffered?: boolean,
): ((through: PluginItemAt, skill: { key: string; name: string }) => Pick<TakeApartPlan, 'placed' | 'newlyOffered'> | undefined) | undefined {
  const offered = uninstallOffered ?? !!canTakeApartIn(entry, listedPlugin.name, 'claude-cli', box);
  const st = stateOf(entry, listedPlugin.name, 'claude-cli');
  if (!offered || !detail || st.state !== 'installed' || st.directory) return undefined;
  const install = findInstalledPlugin(home?.pluginItems, 'claude-cli', listedPlugin.name, entry.name, undefined, entry.source);
  const skillsPage = home?.skills;
  if (!install || !skillsPage || skillsPage.gate?.state === 'stopped' || skillsPage.unread?.includes('claude-cli')) return undefined;
  const { byKind, inspectSibling } = claudeOwnership(home, listedPlugin.name, entry.name);
  const check = prepareTakeApart(install, {
    plugin: listedPlugin.name, uninstallOffered: offered, box, detail, targetUnreadable: false, inspectSibling,
  });
  if (!check) return undefined;
  return (through, skill) => {
    const fact = byKind.skills.get(skill.key);
    const standalone = !!fact && (!!fact.copies['claude-cli'] || !!fact.loads?.['claude-cli'] || !!fact.alsoLoads?.['claude-cli']);
    return check(through, skill, standalone, !!fact?.unseen?.['claude-cli']);
  };
}

/** Shared Claude Code take-apart plan evaluation from live home state, marketplace entry, box, installed skill, and detail. */
export function claudeTakeApartPlan(
  home: HomeView | undefined, entry: MarketplaceView, listedPlugin: PluginView, box: LineFacts['box'],
  through: PluginItemAt, skill: { key: string; name: string }, detail: PluginDetail | undefined, uninstallOffered?: boolean,
) {
  const offered = uninstallOffered ?? !!canTakeApartIn(entry, listedPlugin.name, 'claude-cli', box);
  if (!offered || !detail) return undefined;
  return takeApartPlan(through, {
    tool: 'claude-cli', kind: 'skill', plugin: listedPlugin.name, marketName: entry.name, box, item: skill, uninstallOffered: offered,
    ...claudeTakeApartState(home, listedPlugin.name, entry.name, skill.key), detail, offeredItems: detail.offeredItems,
    uninstall: uninstallFacts(entry, listedPlugin, 'claude-cli', detail),
  });
}

export interface TakeApartHost {
  scope: 'line' | 'page'; entry: MarketplaceView; listedPlugin: PluginView;
  box: LineFacts['box']; uninstallOffered: boolean; skill: { key: string; name: string };
  rowKey?: string; id: string; switchId: string; off: boolean;
  confirm: (stoppedParts: string, confirmed: TakeApartConfirm, onChanged: () => OutcomeCompletion | undefined) => void;
  beforeOpen?: () => number | undefined;
  onFocus?: (open: boolean, cancelId: string, switchId: string) => void;
  onReopenFocus?: (focused: HTMLElement) => void;
  onReveal: (askId: string, savedTop: number | undefined, expanded?: boolean) => void;
  stillHere: () => boolean;
}

/**
 * Shared confirmation controller for taking a plugin apart in Claude Code for one skill (Library/tab `matrix.ts lineTakeApart`
 * and Plugin page `pluginpage.ts`): shares `market.asking`, fresh detail (`readAgainNow`) and ownership (`centralKnot.look`)
 * preflight, local-only detail reads on drift reopen (including restarts), confirmed consequence payload, and `askBand`.
 */
export function takeApartControl(host: TakeApartHost): [() => void, HTMLElement | null] {
  const { scope, entry, listedPlugin, box, uninstallOffered, skill: { key: skillKey, name: skillName }, rowKey, id, switchId, off, confirm, beforeOpen, onFocus = focusAsk, onReopenFocus, onReveal, stillHere } = host;
  const plugin = listedPlugin.name, detailKey = pluginKey(entry.source, plugin), asks = takeApartAskKey(scope, entry.source, plugin, skillKey, rowKey);
  const captureVisit = () => {
    const homeAt = app.home?.home, visitAt = app.visit;
    return () => app.home?.home === homeAt && app.visit === visitAt && stillHere();
  };
  const prepareOpen = (changed: boolean, samePlace: () => boolean) => {
    readAgainNow(entry.source, plugin, changed);
    const seq = ++takeApartSeq;
    if (typeof window.centralKnot?.look === 'function') {
      takeApartFresh = { key: asks, seq, reading: true, ...(changed ? { changed: true } : {}) };
      void window.centralKnot.look().catch(() => undefined).then(fresh => {
        if (takeApartFresh?.key !== asks || takeApartFresh.seq !== seq) return;
        if (market.asking !== asks || !samePlace()) {
          takeApartFresh = undefined;
          if (market.asking === asks) { market.asking = undefined; rerender(); }
          return;
        }
        takeApartFresh = { key: asks, seq, reading: false, ...(fresh ? { home: fresh } : { failed: true }), ...(changed ? { changed: true } : {}) };
        rerender();
      });
    } else takeApartFresh = { key: asks, seq, reading: false, failed: true, ...(changed ? { changed: true } : {}) };
    market.asking = asks;
  };
  const setOpen = (want: boolean) => {
    const savedTop = want ? beforeOpen?.() : undefined;
    if (want) prepareOpen(false, captureVisit());
    else {
      if (takeApartFresh?.key === asks) takeApartFresh = undefined;
      market.asking = undefined;
    }
    rerender();
    onFocus(want, `${id}-cancel`, switchId);
    if (want) onReveal(id, savedTop);
  };
  if (market.asking !== asks) return [() => setOpen(true), null];
  const freshSnap = takeApartFresh?.key === asks ? takeApartFresh : undefined;
  if (!market.details.has(detailKey)) readAgainNow(entry.source, plugin, !!freshSnap?.changed);
  // The marketplace can refresh while this question is open. Its old install state cannot
  // authorize the change, and a pending read does not mean Take apart is unavailable.
  const read = market.details.get(detailKey);
  const reading = market.read.state === 'reading' || !read || read.reading || !!freshSnap?.reading;
  const freshHome = !reading && !freshSnap?.failed ? freshSnap?.home : undefined, freshDetail = reading ? undefined : read.value;
  const freshInstall = findInstalledPlugin(freshHome?.pluginItems, 'claude-cli', plugin, entry.name, undefined, entry.source);
  const freshName = freshInstall?.items.find(each => each.kind === 'skill' && !!each.path && installedPartKey('skill', each.path, plugin) === skillKey)?.name ?? skillName;
  const freshThrough: PluginItemAt | undefined = freshInstall ? { kind: 'skill', name: freshName, tool: 'claude-cli', install: freshInstall } : undefined;
  const freshPlan = !reading && freshDetail && freshHome && freshThrough && !freshInstall!.off
    ? claudeTakeApartPlan(freshHome, entry, listedPlugin, box, freshThrough, { key: skillKey, name: skillName }, freshDetail, uninstallOffered)
    : undefined;
  if (!reading && freshSnap && !freshSnap.revealed) { freshSnap.revealed = true; onReveal(id, undefined, true); }
  const lines = reading ? ['Comparing Claude Code’s copy…'] : freshPlan ? takeApartAskLines(pluginTitle(listedPlugin), skillName, freshPlan) : ['It can’t be taken apart now. Read the page again.'];
  const changedPrefix = freshSnap?.changed ? h('strong.manage-question-changed', {}, 'Changed since this was read; nothing was written. ') : null;
  const body = lines.map((line, index) => h('span.take-apart-line', {}, index === 0 ? changedPrefix : null, index < lines.length - 1 ? `${line} ` : line));
  const reopenPlace = captureVisit();
  const okBtn = button({ variant: 'outline', size: 'small', label: 'Take apart', id: `${id}-confirm`, disabled: off || reading || !freshPlan,
    onclick: () => {
      if (!freshPlan) return;
      market.asking = undefined;
      if (takeApartFresh?.key === asks) takeApartFresh = undefined;
      confirm(stoppedPartsWords(freshPlan), takeApartConfirm(freshPlan), () => {
        if (!reopenPlace()) return undefined;
        const savedTop = beforeOpen?.();
        return {
          outcome: { kind: 'reopen', reopen: () => prepareOpen(true, reopenPlace), reveal: () => onReveal(id, savedTop) },
          focusTarget: {
            openers: [`${id}-confirm`, switchId], allowBody: true, guard: reopenPlace, to: [`${id}-cancel`],
            ...(onReopenFocus ? {
              after: (_where, targets) => requestAnimationFrame(() => {
                const el = document.activeElement as HTMLElement | null;
                if (el && targets.includes(el.id)) onReopenFocus(el);
              }),
            } : {}),
          },
        };
      });
    } });
  okBtn.classList.add('delete-now');
  return [() => setOpen(true), askBand(id, body, okBtn, () => setOpen(false), '.take-apart-ask')];
}

/** What a click on a tool's box (or its switch on a tool's Plugins tab when `asSwitch`) does there, and its Undo, in the state it is drawn in (pluginrecord.ts A TOOL'S BOX and row 9). */
export function boxDoes(view: PluginsView, entry: MarketplaceView, plugin: string, tool: HarnessId, mark: ToolMark, ticked: boolean, asSwitch = false, named = plugin): string {
  // In a tool that takes items one by one a tick lets every item in, one kept out there by its own switch too (pluginlibrary.ts clickOn).
  const what = takesPlugins(tool) ? named : `all of ${named}’s items`;
  const where = names[tool];
  const sw = entry.switches?.[plugin];
  const on = !!sw?.entry?.on;
  // The switch on a tool's Plugins tab turns it off by the tool's own setting (marketplaces.ts turn `tool-off`), which a profile's apply
  // or the plugin's On can turn on again; Copilot CLI turns off a copy it loads live from the marketplace's folder by uninstalling it.
  const copy = entry.states[plugin]?.[tool], live = copy?.state === 'installed' && !!copy.live;
  if (ticked && takesPlugins(tool) && asSwitch) return `Turns it off in ${where}${live ? '; its marketplace folder stays in place' : ', kept installed'}. Undo turns it on.`;
  if (ticked && takesPlugins(tool)) return `Click to turn ${what} off in ${where}, kept installed: it stays off until you tick it again. Undo turns it on again.`;
  if (ticked) return `Click to turn ${named}’s items off in ${where}. Undo restores what was on.`;
  if (on && mark !== 'kept-off') return `Click to put ${what} in ${where}. Undo takes ${takesPlugins(tool) ? 'it' : 'them'} out again.`;
  // A tick on an Off plugin turns it On where another tool has it in use too (marketplaces.ts turnedEntry): "alone" only where none does.
  const alone = on || view.tools.some(other => other !== tool && inUseIn(entry, plugin, other)) ? '' : ' alone';
  if (!takesPlugins(tool)) return `Click to put ${named}’s items in ${where}${alone}. Undo takes them out again.`;
  return `Click to turn ${named} on in ${where}${alone}. Undo ${mark === 'kept-off' ? 'turns it off' : 'takes it out'} again.`;
}

/**
 * A plugin's one switch (pluginrecord.ts): On (striped where it is kept out of a tool that takes it or off in one) or Off; for a plugin
 * found in a tool with no entry here, Add in its place. A click joins the page's list (pluginstate.ts turnPlugin).
 */
export function pluginSwitch(view: PluginsView, entry: MarketplaceView, plugin: PluginView, id: string) {
  const found = foundIn(view, entry, plugin.name);
  const stopped = viewStopped(view);
  const onlyIns = onlyInstructionsNow(entry, plugin);
  // Off while its click waits or runs, yet it keeps the focus (aria-disabled), so the keyboard stays on its row; a click is dropped.
  const busy = pluginBusy(entry.source, plugin.name), waits = busy ? { 'aria-disabled': 'true' } : {};
  if (found.length) {
    if (onlyIns) return null;
    const label = stopped ?? addWords(plugin.name, found);
    return h('button.btn.outline.small.add-item', { type: 'button', id: id.replace(/^pswitch/, 'padd'), title: label, 'aria-label': label, disabled: !!stopped, ...waits,
      onclick: (event: Event) => { event.stopPropagation(); if (!busy) turnPlugin(entry, plugin.name, 'add'); } }, 'Add');
  }
  const on = switchOn(view, entry, plugin.name);
  const cant = stopped ?? (onlyIns && !on ? ONLY_INSTRUCTIONS : undefined);
  const words = switchWords(view, entry, plugin.name);
  return toggle({ on, partial: on && switchPartial(view, entry, plugin.name), label: cant ? `${words.slice(0, words.indexOf('.') + 1)} ${cant}` : words, disabled: !!cant, id, attrs: waits,
    onchange: next => { if (!busy && !cant) turnPlugin(entry, plugin.name, next ? 'on' : 'off'); } });
}

/**
 * What a plugin's click in the page's list says: its aim while it waits ("Waiting to turn on") and while main runs it
 * ("Turning on…"), then what fits a list row's one line from the same resultLines the header uses, without repeating the
 * plugin's name ("Items were put in Pi.", "Installed in Claude Code."). Once it ends, the header holds a result with something
 * to act on (and each tool's reason), while a result with nothing to act on goes to the status bar (pluginspage.ts runLine).
 */
export function clickWords(click: PluginClick): { text: string; failed: boolean } {
  if (!click.ran) return { text: click.state === 'waiting' ? click.said.waiting : click.said.running, failed: false };
  const lines = click.only ? onlyLines(click.ran.done, click.only, false) : resultLines(click.ran.done);
  const ok = lines.filter(line => line.ok).map(line => line.short), bad = lines.filter(line => !line.ok);
  const failed = !!click.ran.stopped || bad.length > 0;
  const tools = (list: HarnessId[]) => (list.length > 2 ? `${list.length} tools` : andList(list.map(tool => names[tool])));
  const missed = [...new Set(bad.flatMap(line => (line.tool ? [line.tool] : [])))].sort(byToolOrder);
  if (!ok.length) {
    if (!failed && click.what === 'on' && click.scope && click.ran.recorded) return { text: 'Destinations saved.', failed: false };
    return { text: click.only && click.tool ? (failed ? `Not put in ${names[click.tool]}` : 'Nothing changed')
      : missed.length ? `Didn’t go through in ${tools(missed)}.` : click.ran.stopped ? 'Not done' : 'Nothing changed', failed };
  }
  const head = ok.join('; ');
  const body = click.only ? head : head.startsWith('its items ') ? `Items ${head.slice(10)}` : head.charAt(0).toUpperCase() + head.slice(1);
  if (!failed) return { text: `${body}.`, failed: false };
  const okTools = new Set(click.ran.done.filter(step => succeeded(step.report)).map(step => step.tool));
  const onlyMissed = missed.filter(tool => !okTools.has(tool)), sameMissed = missed.filter(tool => okTools.has(tool));
  const tails = [onlyMissed.length ? `not in ${tools(onlyMissed)}` : '', sameMissed.length ? `with a problem in ${tools(sameMissed)}` : ''].filter(Boolean);
  return { text: `${body}${tails.length ? `, ${tails.join('; ')}` : '; not finished'}.`, failed: true };
}

/** True when the header drawn on this page already shows this single plugin's finished result, so its row repeats nothing. */
function headerCovers(click: PluginClick): boolean {
  const here = pluginsResultPlace();
  if (!here || here !== click.place || outcomeReplacesRun(app.outcome)) return false;
  const { last, lines, elsewhere, shown } = runDisplay(here);
  if (!last || last.undo || !shown || elsewhere) return false;
  const placeClicks = market.clicks.filter(each => each.place === here);
  return placeClicks.length > 0 && placeClicks.every(each => each.state === 'ended' && each.source === click.source && each.plugin === click.plugin)
    && lines.length > 0 && lines.every(line => line.source === click.source && line.plugin === click.plugin);
}

/** A plugin's latest click in the page's list: on its row (`onRow`), through its ended line unless the header drawn on this page already shows that one plugin; on its page, while waiting or running (including a `lineBusy` turn on any tool). */
export function clickNote(entry: MarketplaceView, plugin: string, onRow = false, tools?: readonly HarnessId[]): HTMLElement | null {
  const click = clickOn(entry.source, plugin);
  if (click && !((click.ran || click.state === 'ended') && (!onRow || headerCovers(click)))) {
    const { text, failed } = clickWords(click);
    const glyph = click.state === 'waiting' ? icon('clock', 12) : !click.ran ? icon('refresh-cw', 12, 'spin') : icon(failed ? 'triangle-alert' : 'check', 12);
    return h(`span.plugin-click${failed ? '.failed' : ''}`, { 'data-click': click.state }, glyph, h('span', {}, text));
  }
  const busyText = !onRow ? tools?.map(tool => lineBusy(plugin, entry.name, tool)).find(Boolean) : undefined;
  if (!busyText) return null;
  const waiting = busyText.startsWith('Waiting');
  return h('span.plugin-click', { 'data-click': waiting ? 'waiting' : 'running' }, icon(waiting ? 'clock' : 'refresh-cw', 12, waiting ? '' : 'spin'), h('span', {}, busyText));
}

/**
 * What Update runs for one plugin: an update in each tool whose installed copy is older than the marketplace's or
 * differs from it at the same version (pluginstatus.outdated), and its items read again where the plugin has something for
 * them. Empty when nothing is out of date.
 */
export function updateOps(view: PluginsView, entry: MarketplaceView, plugin: PluginView): PluginOp[] {
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  const tools = updateTools(view, entry, plugin.name, versionToCompare(plugin, detail), detail);
  const op = (tool: PluginOp['tool'], action: PluginOp['action']): PluginOp => ({ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, action });
  const items = updateItemTools(view, entry, plugin.name);
  return [...tools.map(tool => op(tool, 'update')), ...items.map(tool => op(tool, 'update-items'))];
}

/**
 * What an update's ops reach, as every word of it says (updateButton, pluginspage.ts updateAllTitle): the tools the plugin is
 * updated in whole, by name, and whether its Library items are read again; never the tools that read runs in: updateOps picks one
 * item tool even where none holds them, and they reach wherever each is placed.
 */
export function updateReach(ops: PluginOp[]): { whole: string[]; items: boolean } {
  return { whole: [...new Set(ops.filter(op => op.action === 'update').map(op => names[op.tool]))], items: ops.some(op => op.action === 'update-items') };
}

/**
 * Update for these ops (updateReach); a click runs them at once. Its label names where the click writes. The plugin updated
 * whole: "Update in Claude Code", "Update in Claude Code, Copilot CLI and Codex". With its Library items too: "Update in Claude
 * Code, Codex and the Library", since that click also changes the plugin's items in the Library and, through them, every tool they
 * are placed in, which the tools' names alone would leave unsaid. Past three places the tools are counted ("Update in 3 tools and
 * the Library"), each named in its accessible name. Its items alone: "Update Library items". `row`: on a list row; `icon`: the
 * refresh icon in the link.
 */
export function updateButton(ops: PluginOp[], id: string, { row = false, disabled = false, icon: showIcon = !row }: { row?: boolean; disabled?: boolean; icon?: boolean } = {}) {
  const { whole: wholeTools, items } = updateReach(ops), whole = andList(wholeTools);
  const title = [whole && `Updates it in ${whole} now. An update can’t be undone.`, items && 'Brings its Library items up to date from the plugin now; History can undo each.'];
  const places = [...wholeTools, ...(items ? ['the Library'] : [])], counted = places.length > 3;
  const label = !whole ? 'Update Library items' : `Update in ${counted ? `${wholeTools.length} tools${items ? ' and the Library' : ''}` : andList(places)}`;
  // On a list row it is a link, so the row keeps its height, and a click on it doesn't open the plugin.
  const control = button({ variant: row ? 'link' : 'outline', size: row ? 'micro' : 'small', icon: showIcon ? 'refresh-cw' : undefined, id, disabled: disabled || acting(),
    label, name: counted ? `${label}: ${whole}` : undefined, attrs: { title: title.filter(Boolean).join(' ') },
    onclick: (event: Event) => { if (row) event.stopPropagation(); void applyPluginOps(ops); } });
  if (row && showIcon) control.className = `${control.className} plugin-row-update-btn`;
  return control;
}

/** Rendered READMEs by text and context: a redraw (every click) reuses the built nodes instead of parsing again. */
const rendered = new Map<string, HTMLElement>();
/**
 * A README as page content. Its opening title, a first paragraph that mostly repeats a description already on the page,
 * and what only repeats the parts the page lists (`parts`, see markdown.trimRepeats) are left out.
 */
export function readme(body: string, name: string, descriptions: string[] = [], parts: Pick<NamedPart, 'name' | 'description'>[] = []): HTMLElement {
  const cacheKey = JSON.stringify([name, descriptions, parts, body]);
  const cached = rendered.get(cacheKey);
  if (cached) return cached;
  const node = markdown(body, openLink, { skipTitle: name, skipLead: descriptions.filter(Boolean), skipParts: parts });
  if (rendered.size > 40) rendered.clear();
  rendered.set(cacheKey, node);
  return node;
}

/** A note in the warning tone with its icon: a tool on another version, or a copy that differs. */
export const versionNote = (text: string | Node, extra = '') => h(`span.plugin-version-differs${extra}`, {}, icon('circle-alert', 12), text);

/**
 * What is behind, then Update, on a plugin's row on Plugins and in its row on its own page alike: the tools whose copy is
 * another version than `compareTo` ("Claude Code has 0.4.1": pluginstatus.ts otherVersionsLine) or differs from the
 * marketplace's at the same one (copyStale), in the warning tone, then Update for `updates` (updateButton, a link with its icon)
 * where there are any. None where nothing is behind and there is nothing to update.
 */
export function updateLine(view: PluginsView, entry: MarketplaceView, plugin: PluginView, compareTo: string | undefined, updates: PluginOp[], id: string) {
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  const others = otherVersions(view, entry, plugin.name, compareTo);
  const differing = view.tools.filter(tool => copyStale(entry, plugin.name, tool, compareTo, detail)).map(tool => names[tool]);
  const behind = [others.length ? otherVersionsLine(others) : '', differing.length ? `${andList(differing)} ${differing.length > 1 ? 'differ' : 'differs'} from the marketplace’s copy` : ''].filter(Boolean).join(', ');
  if (!behind && !updates.length) return null;
  const excluded = !updates.length && entry.switches?.[plugin.name]?.entry?.except.some(tool =>
    outdated(entry, plugin.name, tool, compareTo, detail));
  return h('span.plugin-row-update', {},
    behind ? versionNote(h('span', {}, behind.charAt(0).toUpperCase() + behind.slice(1)), '.plugin-row-warning') : null,
    excluded ? h('span.plugin-recovery', {}, 'Excluded from updates') : null,
    updates.length ? updateButton(updates, id, { row: true, icon: true }) : null);
}

/** The names over the two kinds of tool column, the list's head's and a plugin page's, with the list's titles. */
export const COLUMN_GROUPS = {
  whole: { name: 'Whole plugin', title: 'Installs or turns the whole plugin on or off.' },
  items: { name: 'Plugin items', title: 'Puts its skills, agents and MCP servers in or takes them out.' },
} as const;

/** Parts joined with a quiet middle dot between them: "Version 1.2 · by Docs crew · productivity". */
export const dotted = (parts: (string | Element)[]) => parts.flatMap((part, at) => (at ? [h('span.meta-dot', { 'aria-hidden': 'true' }, '·'), part] : [part]));
