// Plugins (titled on screen as words.ts pageNames says; `plugins` in the code): browse marketplaces, and turn each plugin on
// or off with its one switch (pluginrecord.ts).
// The list of marketplaces sits at the left; the chosen one shows its plugins or its README, and a plugin opens its own page
// (pluginpage.ts). Each row's `<N> parts ›` disclosure button (`partsDisclosure`, `detailPartsOf`) expands a full-width sibling
// panel row (`partsRow`) directly beneath it using shared part rendering (`pluginfiles.ts`) and a bubble-phase Escape listener
// that closes an open part file first, then the fold, restoring focus. A switch's click waits its turn in the page's list
// (pluginstate.ts turnPlugin), its row saying how it stands. Update and installed item switches act at once.
// Bulk updates open pluginjourney.ts reviewUpdates before pluginstate.ts applyPluginOps. Actionable tool boxes toggle that tool directly (held or disabled marks stay plain),
// and Select mode turns several plugins on or off in one batch with one Undo.
import { absentKinds, acting, harnessManaged, homeTools, noteMove, noToolManaged, rerender, showPage, state as app } from './app.ts';
import { goHarness } from './harnesspage.ts';
import { noToolsState } from './pages.ts';
import { afterLayout, button, closeButton, emptyState, h, icon, infoCardId, infoMark, rereadBand, scrollIntoBox, withToolCount } from './dom.ts';
import { brandMark } from './brand.ts';
import { plural, timeOrDay } from './model.ts';
import { fileGroup, filePartsOf, mcpPartsOf, NAMED_FILE_KINDS, partIds, type FileGroupState, type FilePart, type NamedFileKind } from './pluginfiles.ts';
import { checkControl, hasPlacement, installedList, installedPage, placement, pluginBar, pluginFacts, reviewUpdates } from './pluginjourney.ts';
import { pluginPage } from './pluginpage.ts';
import { COLUMN_GROUPS, addBox, clickNote, dotted, gridMarkOf, libraryLink, pluginSwitch, pluginTitle, readme, markCell, suggestions, updateLine, updateOps, updateReach } from './pluginparts.ts';
import { noUndoNote, pluginKey, resultParts, resultSentence, shortOf, staleMarketplaceNotes, undoTitle, type LastRun, type ResultLine, type RunPlace } from './pluginplan.ts';
import { FIND_FROM, NO_LONGER_OFFERED, blocked, bulkPluginCheck, categoriesOf, copyStale, foundIn, installed, installedFrom, marketTitle, noLongerOffered, offeredVersion, pluginCoverage, remainingCompatItems, summaryOf, switchPartial, versionToCompare, viewStopped, whyNotCarried, type ToolMark } from './pluginstatus.ts';
import { counted } from './pluginswitch.ts';
import { ACTIVITIES, activeFold, activeSelect, addCarriedTo, addMarketplace, checkCarriedFeed, browse, canUndo, clearNotice, closeRun, current, forgetMarketplace, hasCurrentDetail, hasExplicitMarketTarget, isLibraryPrepTurn, lastLines, loadPlugins, market, matchesOpenPlugin, onlyInstructionsNow, openLink, outcomeReplacesRun, overRun, pluginBusy, pluginLabel, pluginLabeler, pluginsResultPlace, readPluginDetail, retryAddSource, runDisplay, runReloads, shownDetail, shownPlugins, startPluginSelect, stopPluginSelect, togglePluginFold, turnPlugin, turnPluginsBulk, undoLabel, undoLast, undoOps, type PluginFold, type PluginSelect } from './pluginstate.ts';
import { headingState, selectedWords, tickHeading, tickRow, turnLabel } from './selection.ts';
import { takesPlugins } from './presence.ts';
import { listResult, problemLines, reloadLines, wholeToggle } from './matrix.ts';
import { hookEventLabel } from './pluginoutcomes.ts';
import { pluginUpdateNotes } from './pluginupdateview.ts';
import type { HarnessId, MarketplaceView, PluginDetail, PluginView, PluginsView } from './types.ts';
import { andList, andParts, byToolOrder, drawnProfileLine, orList, sameGitSetupProblem, sentence, toolName, toolNames as names, toolShortNames as shortNames } from './words.ts';

/** The picture a bundled build gave its marketplace, drawn small before its name; nothing for any other marketplace. */
const marketLogo = (entry: MarketplaceView) => (entry.bundled?.logo ? h('img.market-logo', { src: entry.bundled.logo, alt: '', 'aria-hidden': 'true' }) : null);

/** Every marketplace, with how many plugins it lists and how many are installed; the add box (holding Suggested offers when open on list view) below. */
function marketList(view: PluginsView, shown: MarketplaceView, showSuggested: boolean) {
  const item = (entry: MarketplaceView) => {
    const installedCount = installedFrom(view, entry);
    const meta = entry.problem && !entry.plugins.length ? 'Couldn’t be read' : [entry.bundled ? 'Built in' : '', plural(entry.plugins.length, 'plugin'), installedCount ? `${installedCount} installed` : ''].filter(Boolean).join(' · ');
    return h('li', {}, h(`button.market-item${entry === shown ? '.selected' : ''}`, { type: 'button', title: `${marketTitle(entry)} · ${meta}`, 'aria-current': entry === shown ? 'true' : undefined, onclick: () => browse({ source: entry.source, plugin: undefined, tab: 'plugins', find: '', category: undefined }) },
      h('span.market-item-name', {}, marketLogo(entry), marketTitle(entry)), h('span.market-item-meta', {}, meta)));
  };
  return h('nav.market-list', { id: 'market-list', 'aria-label': 'Marketplaces' },
    h('h2.market-list-title', {}, 'Marketplaces'), h('ul', {}, view.marketplaces.map(item)), addBox(false, showSuggested ? suggestions(view, 'add') : null));
}

interface DetailParts {
  files: { kind: NamedFileKind; parts: FilePart[] }[];
  mcp: FilePart[];
  count: number;
  summary: string;
}

/** Collects a plugin's loaded readable file groups, MCP entries, exact part count and hover summary. */
function detailPartsOf(detail: PluginDetail, offered: string | undefined): DetailParts {
  const files = NAMED_FILE_KINDS.map(kind => ({ kind, parts: filePartsOf(kind, detail, offered) }));
  const mcp = mcpPartsOf(detail, offered);
  const nouns: Record<NamedFileKind, string> = { skills: 'skill', commands: 'command', agents: 'agent', instructions: 'instruction file' };
  const count = files.reduce((sum, group) => sum + group.parts.length, 0) + mcp.length + detail.hooks.length + detail.lspServers.length + (detail.bin ? 1 : 0);
  const unreadHooks = detail.hooksUnread ?? [];
  const summary = [
    ...files.map(({ kind, parts }) => parts.length && plural(parts.length, nouns[kind])),
    detail.hooks.length && plural(detail.hooks.length, 'hook'),
    unreadHooks.length && `${andList(unreadHooks)} couldn’t be read`,
    mcp.length && plural(mcp.length, 'MCP server'),
    detail.lspServers.length && plural(detail.lspServers.length, 'language server'),
    detail.bin && 'a bin/ folder',
  ].filter(Boolean).join(' · ');
  return { files, mcp, count, summary };
}

/**
 * Label and tooltip for a plugin row's inline parts disclosure, or null when nothing can be inspected:
 * an unpackaged bundled plugin with no installed copy, or a current completed read with zero parts and no read failures.
 */
function partsDisclosure(
  plugin: PluginView,
  detail: PluginDetail | null | undefined,
  parsed: DetailParts | undefined,
  currentRead: boolean,
  left: string | undefined,
  hasInstalled: boolean,
): { label: string; title: string } | null {
  if (left && !hasInstalled) return null;
  if (detail && parsed) {
    const unreadHooks = detail.hooksUnread ?? [];
    if (detail.problem || unreadHooks.length || plugin.partsIncomplete) {
      return { label: 'Parts', title: detail.problem || parsed.summary || (unreadHooks.length ? `${andList(unreadHooks)} couldn’t be read` : 'Show parts') };
    }
    if (parsed.count) return { label: plural(parsed.count, 'part'), title: parsed.summary };
    // Only a current completed read may suppress disclosure as confirmed-empty; a stale previous read falls through.
    if (currentRead) return null;
  }
  const c = plugin.components;
  const known = c ? c.skills + c.commands + c.agents + c.mcp + (c.bin ? 1 : 0) : 0;
  if (plugin.partsIncomplete) return { label: 'Parts', title: (c && summaryOf(c)) || 'Show parts' };
  if (plugin.partCount && plugin.partCount > 0) {
    const completeSummary = c && !c.hooks && known === plugin.partCount ? summaryOf(c) : '';
    return { label: plural(plugin.partCount, 'part'), title: completeSummary || `Show ${plural(plugin.partCount, 'part')}` };
  }
  return c && !c.hooks && known > 0
    ? { label: plural(known, 'part'), title: summaryOf(c) }
    : { label: 'Parts', title: (c && summaryOf(c)) || 'Show parts' };
}

/** Height a sticky bar inside `#plugins-scroll` currently occupies (0 when missing or unpinned). */
const stickyHeight = (el: Element | null | undefined) =>
  (el && (typeof getComputedStyle !== 'function' || getComputedStyle(el).position === 'sticky') ? el.getBoundingClientRect().height : 0);

/** Measures the sticky Select bar into `--plugin-select-bar` and unpins `.ov-head` when both bars leave less than one whole row. */
function settleMarketSticky(): void {
  const scroller = document.getElementById('plugins-scroll');
  const page = scroller?.querySelector<HTMLElement>('.market-page');
  if (!scroller || !page) return;
  const barH = Math.floor(page.querySelector('#plugins-select-bar')?.getBoundingClientRect().height ?? 0);
  const headH = page.querySelector('.plugin-table .ov-head')?.getBoundingClientRect().height ?? 0;
  const rowH = page.querySelector('.plugin-table .plugin-row')?.getBoundingClientRect().height ?? 0;
  page.style.setProperty('--plugin-select-bar', `${barH}px`);
  page.classList.toggle('plugin-head-unstick', headH > 0 && rowH > 0 && scroller.clientHeight > 0 && barH + headH + rowH > scroller.clientHeight);
}
afterLayout(settleMarketSticky);

/** Keeps an opened part item or short fold row inside `#plugins-scroll` below any pinned headers, without jumping past its own top. */
function scrollFoldTarget(target: Element | null | undefined, foldRow = false): void {
  const box = target?.closest('.scroll');
  if (!target || !box) return;
  const head = stickyHeight(box.querySelector('#plugins-select-bar')) + stickyHeight(box.querySelector('.plugin-table .ov-head'));
  const view = box.getBoundingClientRect();
  const top = view.top + head;
  const rect = target.getBoundingClientRect();
  if (foldRow && rect.height + 24 > view.bottom - top) {
    if (rect.top < top || rect.top > view.bottom - 100) scrollIntoBox(target.previousElementSibling ?? target, 'start', head + 8);
    return;
  }
  if (rect.top < top || rect.height + 24 > view.bottom - top) scrollIntoBox(target, 'start', head + 12);
  else if (rect.bottom > view.bottom) scrollIntoBox(target, 'nearest');
}

/** Full-width sibling row directly below a plugin row when its parts fold is expanded. */
function partsRow(
  view: PluginsView,
  entry: MarketplaceView,
  marketIndex: number,
  plugin: PluginView,
  detail: PluginDetail | null | undefined,
  parsed: DetailParts | undefined,
  panelId: string,
  left: string | undefined,
) {
  const read = market.details.get(pluginKey(entry.source, plugin.name));
  const unreadHooks = detail?.hooksUnread ?? [];
  const loading = detail === undefined || (!!read?.reading && !read.quiet && (!detail || !!detail.problem || (!parsed?.count && !unreadHooks.length)));
  const noteGroup = (title: string, text: string) => h('div.plugin-group', {}, h('h4', {}, title), h('p.plugin-group-note', {}, text));
  const retryFold = () => { market.previous.delete(pluginKey(entry.source, plugin.name)); readPluginDetail(entry.source, plugin.name, true); rerender(); };
  let body: (HTMLElement | null)[];
  if (loading) {
    body = [h('p.plugin-muted', {}, 'Loading…')];
  } else if (!detail || !parsed) {
    const reason = left ? `Its files aren’t in ${entry.bundled!.app}, and no installed copy could be read.`
      : plugin.gone ? 'The marketplace no longer has its files, and no tool’s copy could be read.' : 'Its files couldn’t be read.';
    const retry = !left && !plugin.gone && !!plugin.folder
      ? button({ variant: 'link', size: 'micro', label: 'Try again', id: `pfold-retry-${marketIndex}-${plugin.name}`, disabled: acting() || market.read.state === 'reading', onclick: retryFold }) : null;
    body = [retry ? h('div.plugin-problem-row', {}, h('p.plugin-muted.plugin-fold-error', { role: 'status' }, reason), retry) : h('p.plugin-muted.plugin-fold-error', { role: 'status' }, reason)];
  } else {
    const fold = market.fold;
    const prefix = `pfold-${marketIndex}-${plugin.name}`;
    const idFor = partIds(prefix);
    if (fold?.partKey) {
      const stillThere = parsed.files.some(({ kind, parts }) => parts.some(part => `${kind}\u0000${part.key}` === fold.partKey))
        || parsed.mcp.some(part => `mcp\u0000${part.key}` === fold.partKey);
      if (!stillThere) {
        fold.partKey = undefined;
        fold.partToggleId = undefined;
      }
    }
    const fileState: FileGroupState = {
      infoPrefix: prefix,
      isOpen: (kind, rawKey) => fold?.partKey === `${kind}\u0000${rawKey}`,
      toggle: (kind, rawKey, id) => {
        if (!market.fold) return;
        const pk = `${kind}\u0000${rawKey}`;
        const opening = market.fold.partKey !== pk;
        market.fold.partKey = opening ? pk : undefined;
        market.fold.partToggleId = opening ? id : undefined;
        rerender();
        if (opening) requestAnimationFrame(() => scrollFoldTarget(document.getElementById(id)?.closest('li')));
      },
    };
    body = [
      detail.problem ? h('div.plugin-problem-row', {},
        h('p.plugin-muted.plugin-fold-error', { role: 'status' }, detail.problem),
        button({ variant: 'link', size: 'micro', label: 'Try again', id: `pfold-retry-${marketIndex}-${plugin.name}`, disabled: acting() || market.read.state === 'reading', onclick: retryFold })) : null,
      ...parsed.files.map(({ kind, parts }) => fileGroup(idFor, kind, parts, detail.offered, fileState)),
      fileGroup(idFor, 'mcp', parsed.mcp, detail.offered, fileState),
      detail.hooks.length || unreadHooks.length
        ? h('div.plugin-group', {},
          h('h4', {}, detail.hooks.length ? `Hooks (${detail.hooks.length})` : 'Hooks'),
          detail.hooks.length ? h('p.plugin-group-note', {}, sentence([...new Set(detail.hooks.map(hook => hookEventLabel(hook)))].join(', '))) : null,
          unreadHooks.length ? h('p.plugin-group-note.plugin-fold-error', { role: 'status' }, `Couldn’t read ${andList(unreadHooks)}.`) : null)
        : null,
      detail.lspServers.length ? noteGroup(`Language servers (${detail.lspServers.length})`, detail.lspServers.join(', ')) : null,
      detail.bin ? noteGroup('Programs', 'bin/') : null,
    ];
  }
  return h('div.plugin-fold-row', { role: 'row', id: panelId, 'data-plugin-fold': plugin.name },
    h('div.plugin-fold-cell', { role: 'cell', 'aria-colspan': String(view.tools.length + 3) }, body));
}

/** Per-plugin bulk Turn on / Turn off eligibility for Select mode (shared instructions-only classification). */
function bulkState(view: PluginsView, entry: MarketplaceView, plugin: PluginView) {
  const onlyIns = onlyInstructionsNow(entry, plugin);
  const on = bulkPluginCheck(view, entry, plugin, true, onlyIns);
  const off = bulkPluginCheck(view, entry, plugin, false, onlyIns);
  return { on, off, selectable: on.takes || off.takes, cant: on.cant ?? off.cant ?? 'Nothing to turn on or off.' };
}

/** One row per plugin: its switch (or tick in Select mode), what it is and holds, and each tool's toggleable box. The row opens the plugin's page (or ticks in Select mode); its parts button expands a sibling panel row below it. */
function pluginRow(
  view: PluginsView,
  entry: MarketplaceView,
  marketIndex: number,
  plugin: PluginView,
  fold?: PluginFold,
  cant?: string,
  select?: { sel: PluginSelect; eligible: string[] },
  firstItems?: HarnessId,
): (HTMLElement | null)[] {
  const key = pluginKey(entry.source, plugin.name);
  const detail = shownDetail(key);
  const reading = market.details.get(key);
  const offered = offeredVersion(plugin, detail);
  // A plugin a bundled build doesn't carry says so here, where its boxes can't be chosen; About has the reason.
  // (One it no longer offers, kept for the tools that have it, has the No longer offered mark beside its name instead.)
  const left = entry.bundled?.kept?.includes(plugin.name) ? undefined : whyNotCarried(entry, plugin.name);
  const hasInstalled = view.tools.some(tool => installed(entry, plugin.name, tool)) || Object.keys(detail?.installed ?? {}).length > 0;
  const parsed = detail ? detailPartsOf(detail, offered) : undefined;
  const disclosure = partsDisclosure(plugin, detail, parsed, hasCurrentDetail(key), left, hasInstalled);
  if (!disclosure && fold?.pluginKey === key) market.fold = undefined;
  const foldOpen = !!disclosure && market.fold?.pluginKey === key;
  const toggleId = `pparts-${marketIndex}-${plugin.name}`;
  const panelId = `pparts-panel-${marketIndex}-${plugin.name}`;
  const remoteFrom = left || plugin.components || detail?.offered ? '' : detail === undefined && reading?.reading && !reading.quiet ? 'Reading what it holds…' : plugin.from ? `From ${plugin.from.label}` : '';
  // A tool on another version than the marketplace offers is named on the row, so it shows without opening the plugin.
  const compareTo = versionToCompare(plugin, detail);
  const updates = view.canWrite ? updateOps(view, entry, plugin) : [];
  const open = () => browse({ plugin: plugin.name });
  const ticked = !!select && !cant && select.sel.ticked.has(plugin.name);
  const pick = (event: MouseEvent) => {
    if (!select || cant) return;
    tickRow(plugin.name, select.eligible, event.shiftKey, select.sel);
    rerender();
  };
  const library = libraryLink(entry, plugin, `plibrary-${marketIndex}-${plugin.name}`, 'row');
  const gone = noLongerOffered(entry, plugin);
  // The standing "No longer offered" sentence sits behind its mark's tooltip on the list rather than taking a row line.
  const about = gone && plugin.description === NO_LONGER_OFFERED ? undefined : plugin.description;
  const partsBtn = disclosure ? h('button.plugin-row-parts', {
    type: 'button',
    id: toggleId,
    'aria-expanded': String(foldOpen),
    'aria-controls': panelId,
    title: disclosure.title,
    onclick: (event: Event) => {
      event.stopPropagation();
      togglePluginFold(entry.source, plugin.name, toggleId);
      if (market.fold?.pluginKey === key) requestAnimationFrame(() => scrollFoldTarget(document.getElementById(panelId), true));
    },
  }, disclosure.label, icon('chevron-down', 12, 'plugin-parts-chevron')) : null;
  const leadControl = select
    ? (!cant ? h('button.row-tick', {
      type: 'button',
      id: `ptick-${marketIndex}-${plugin.name}`,
      role: 'checkbox',
      'aria-checked': String(ticked),
      'aria-label': pluginTitle(plugin),
      title: 'Shift-click selects a run',
      onclick: (event: MouseEvent) => { event.stopPropagation(); pick(event); },
    }, icon(ticked ? 'square-check' : 'square', 16)) : null)
    : pluginSwitch(view, entry, plugin, `pswitch-${marketIndex}-${plugin.name}`);
  const scope = select ? undefined : placement(view, entry, plugin, 'scope-' + marketIndex + '-' + plugin.name);
  const cantSelect = !!select && !!cant;
  const row = h(`div.ov-row.plugin-row${foldOpen ? '.plugin-row-expanded' : ''}${ticked ? '.row-ticked' : ''}${cantSelect ? '.plugin-row-unselectable' : ''}`, { role: 'row', 'data-plugin': plugin.name, ...(cantSelect ? {} : { onclick: select ? pick : open }) },
    h('div.ov-managed.plugin-row-switch', { role: 'cell' }, leadControl),
    h('div.ov-name.plugin-row-name', { role: 'cell' },
      h(cantSelect ? 'span.plugin-row-open.plugin-row-unselectable' : 'button.plugin-row-open',
        cantSelect
          ? { id: `popen-${marketIndex}-${plugin.name}`, tabindex: '0', 'aria-label': pluginTitle(plugin), 'aria-description': cant }
          : { type: 'button', id: `popen-${marketIndex}-${plugin.name}`, 'aria-label': select ? pluginTitle(plugin) : `Open ${pluginTitle(plugin)}`, onclick: (event: MouseEvent) => { event.stopPropagation(); if (select) pick(event); else open(); } },
        // The category pill is left out while that category is the filter: every row would say the same.
        // Version and chips stay in one group so a category chip moves with its version rather than sitting alone.
        h('span.plugin-row-title', {}, pluginTitle(plugin)),
        offered || gone || (plugin.category && !market.nav.category)
          ? h('span.plugin-row-tags', {},
            offered ? h('span.plugin-row-version', { title: `The version the marketplace offers: ${offered}` }, offered) : null,
            gone ? h('span.plugin-chip.plugin-chip-gone', { title: NO_LONGER_OFFERED }, 'No longer offered') : null,
            plugin.category && !market.nav.category ? h('span.plugin-chip', {}, plugin.category) : null)
          : null),
      // The description (clamped to 2 lines) above the row's left-aligned parts/Library action strip, which a click's note ends.
      (() => {
        const click = clickNote(entry, plugin.name, true);
        const rowCant = cant && cant !== left ? cant : undefined;
        const meta = partsBtn || remoteFrom || left || library || click || rowCant || scope?.control
          ? h('span.plugin-row-meta', {},
            partsBtn,
            remoteFrom ? h('span.plugin-row-holds', { title: remoteFrom }, remoteFrom) : null,
            // The link sits beside the words: a long app name wraps cleanly, never clipping the link.
            left ? h('span.plugin-row-left', {}, h('span.plugin-row-holds', { title: `Can’t be installed from ${entry.bundled!.app}` }, `Can’t be installed from ${entry.bundled!.app}`), h('span.plugin-row-sep', { 'aria-hidden': 'true' }, '·'),
              h('button.text-action', { type: 'button', id: `pleft-${marketIndex}-${plugin.name}`, onclick: (event: Event) => { event.stopPropagation(); browse({ tab: 'about' }); } }, 'see why')) : null,
            library, scope?.control,
            click,
            rowCant ? h('span.plugin-row-cant-select', {}, rowCant) : null)
          : null;
        return h('span.plugin-row-line', {}, about ? h('span.plugin-row-about', { title: about }, about) : null, meta);
      })(),
      // A tool on another version or with another copy, on its own line under that, with Update for every tool that is behind (omitted while selecting).
      updateLine(view, entry, plugin, compareTo, select ? [] : updates, `pupdate-${marketIndex}-${plugin.name}`)),
    view.tools.map(tool => {
      const cell = markCell(view, entry, plugin, tool, marketIndex, compareTo, !!select);
      if (tool === firstItems) cell.className = `${cell.className} plugin-col-items-start`.trim();
      return cell;
    }),
    h('div.ov-cell.plugin-row-go', { role: 'cell', 'aria-hidden': 'true' }, select ? null : icon('chevron-right', 14, 'tone-faint')));
  const picker = scope?.panel ? h('div', { role: 'row' },
    h('div', { role: 'cell', 'aria-colspan': String(view.tools.length + 3) }, scope.panel)) : null;
  return [row, picker, foldOpen ? partsRow(view, entry, marketIndex, plugin, detail, parsed, panelId, left) : null];
}

// Bubble-phase Escape (after renderer.ts capture-phase info/header cards and handled inputs): close part file first, then fold, then exit Select mode, restoring focus.
if (typeof document !== 'undefined') document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const t = event.target as (HTMLElement & { tag?: string; type?: string; value?: string }) | null;
  const tag = t?.tagName?.toLowerCase() ?? t?.tag;
  if (t && ((tag === 'input' && (t.type === 'text' || (t.type === 'search' && !!t.value))) || tag === 'textarea' || tag === 'select' || t.isContentEditable)) return;
  const fold = activeFold();
  if (fold) {
    const focusId = fold.partKey ? fold.partToggleId : fold.toggleId;
    event.preventDefault();
    if (fold.partKey) {
      fold.partKey = undefined;
      fold.partToggleId = undefined;
    } else {
      market.fold = undefined;
    }
    rerender();
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    return;
  }
  if (activeSelect()) {
    event.preventDefault();
    exitPluginSelect();
  }
});

/** Ends bulk Select mode, redraws, and brings `#plugins-select` into view with focus on it. */
function exitPluginSelect(): void {
  stopPluginSelect();
  rerender();
  const btn = document.getElementById('plugins-select');
  if (!btn) return;
  scrollIntoBox(btn, 'nearest');
  btn.focus({ preventScroll: true });
}

function findBox(entry: MarketplaceView) {
  return h('input.market-find', { id: 'plugin-find', type: 'search', placeholder: `Find in ${plural(entry.plugins.length, 'plugin')}`, 'aria-label': 'Find plugins', value: market.nav.find,
    // The redraw makes a new box, which keeps the caret where he was typing (dom.ts keepSelection).
    oninput: (event: Event) => browse({ find: (event.target as HTMLInputElement).value }) });
}

function categoryChips(entry: MarketplaceView, categories: string[]) {
  const count = (category?: string) => (category ? entry.plugins.filter(plugin => plugin.category === category).length : entry.plugins.length);
  return h('div.market-chips', { role: 'group', 'aria-label': 'Category' }, [undefined, ...categories].map(category =>
    h(`button.market-chip${market.nav.category === category ? '.selected' : ''}`, { type: 'button', 'aria-pressed': String(market.nav.category === category), onclick: () => browse({ category }) },
      category ?? 'All', h('span.market-chip-count', {}, String(count(category))))));
}

/** Select toggle in the wrapping Plugins tab controls (omitted while Select is active so Done sits once in the sticky Select bar). */
function selectControl(view: PluginsView, entry: MarketplaceView) {
  if (!entry.plugins.length || activeSelect(entry)) return null;
  const anySelectable = entry.plugins.some(plugin => bulkState(view, entry, plugin).selectable);
  return button({
    variant: 'outline', size: 'small', label: 'Select', id: 'plugins-select', disabled: viewStopped(view) ?? !anySelectable,
    onclick: () => {
      startPluginSelect(entry.source);
      rerender();
      document.getElementById('plugins-select-done')?.focus({ preventScroll: true });
    },
  });
}

/** Sticky selection bar while Select mode is active: visible count, Turn on, Turn off and Done. */
function selectBar(entry: MarketplaceView, shown: PluginView[], states: Map<string, ReturnType<typeof bulkState>>, sel: PluginSelect): HTMLElement {
  const selected = shown.filter(plugin => states.get(plugin.name)!.selectable && sel.ticked.has(plugin.name));
  const onTakes = selected.filter(plugin => states.get(plugin.name)!.on.takes).length;
  const offTakes = selected.filter(plugin => states.get(plugin.name)!.off.takes).length;
  const run = (on: boolean) => {
    if (acting() || !(on ? onTakes : offTakes)) return;
    void turnPluginsBulk(entry, selected, on);
  };
  return h('div.selection-bar.plugins-select-bar', { id: 'plugins-select-bar', role: 'group', 'aria-label': 'Selected plugins' },
    h('span.select-line', {},
      h('span.select-text.select-count', {}, selectedWords(selected.length)),
      button({ variant: 'outline', size: 'small', label: turnLabel(true, onTakes, selected.length), id: 'plugins-select-on', disabled: acting() ?? !onTakes, onclick: () => run(true) }),
      button({ variant: 'outline', size: 'small', label: turnLabel(false, offTakes, selected.length), id: 'plugins-select-off', disabled: acting() ?? !offTakes, onclick: () => run(false) }),
      button({ variant: 'outline', size: 'small', label: 'Done', id: 'plugins-select-done', onclick: exitPluginSelect })));
}

/** The find box (for more than 8 plugins), category chips (for more than one category), and Select toggle above the plugin table. */
function filters(view: PluginsView, entry: MarketplaceView): HTMLElement | null {
  const categories = categoriesOf(entry);
  const parts = [entry.plugins.length > FIND_FROM ? findBox(entry) : null, categories.length > 1 ? categoryChips(entry, categories) : null, selectControl(view, entry)].filter(Boolean) as HTMLElement[];
  return parts.length ? h('div.market-filter', {}, parts) : null;
}

/** The Plugin heading's card where a switch can act (in Select, or where none can, no box can be ticked, so none of this is said). */
const SWITCH_LINES = [
  'On: on in each tool it can go in, except tools you’ve kept it out of. Tools that take no plugins get its items.',
  'Off: off where Central Knot can switch it; it stays installed where a tool allows.',
  'Whole plugin (plugin tools): tick to install or turn on; untick to turn off.',
  'Plugin items (item-only tools): tick to put items in; untick to take them out.',
];
const columnsInfo = (tools: HarnessId[]) => `Columns: ${tools.map(tool => names[tool]).join(', ')}.`;

function pluginsTab(view: PluginsView, entry: MarketplaceView, marketIndex: number) {
  const shown = shownPlugins(entry);
  const fold = activeFold(entry);
  const sel = activeSelect(entry);
  const states = new Map(shown.map(plugin => [plugin.name, bulkState(view, entry, plugin)]));
  const eligible = sel ? shown.filter(plugin => states.get(plugin.name)!.selectable).map(plugin => plugin.name) : [];
  // One hint line per tool that can't take this marketplace, in the words its boxes use (pluginstatus.blocked).
  // A tool that takes no plugins at all (Pi) explains itself in its own boxes and the key: it is no hint here.
  const pluginColumns = view.tools.filter(tool => takesPlugins(tool));
  // Tools whose CLI is missing share one sentence; any other reason is said as it is.
  const noCli = pluginColumns.filter(tool => !view.clis[tool] && !view.desktopOnly?.[tool]);
  // A reason several tools share (a marketplace only Codex reads) is said once.
  const reasons = [...new Set([noCli.length > 1 ? `${andList(noCli.map(tool => names[tool]))}: command-line tools not found, so plugins can’t be installed there.` : '',
    ...pluginColumns.filter(tool => noCli.length < 2 || !noCli.includes(tool)).map(tool => blocked(view, entry, tool) ?? '')])].filter(Boolean);
  const someCan = view.canWrite && (pluginColumns.some(tool => !blocked(view, entry, tool)) || view.tools.length > pluginColumns.length);
  // Plugin (?) heads the name column when a switch can act; while selecting, the sticky header carries Select all (#plugins-tick-all).
  const nativeCount = pluginColumns.length, itemCount = view.tools.length - nativeCount;
  const firstItems = nativeCount && itemCount ? view.tools.find(tool => !takesPlugins(tool)) : undefined;
  // The Plugin heading's (?) card: its lines, the columns where the heads show icons alone, then the key (one, for either card).
  const key = shown.length ? legend(view, entry, shown, !!sel) : null;
  const card = (lines: string[]) => [...lines.flatMap((line, at) => (at ? ['\n', h('span.info-line', {}, line)] : [h('span.info-line', {}, line)])),
    h('span.plugin-icons-only-note', {}, lines.length ? '\n' : '', h('span.info-line', {}, columnsInfo(view.tools))), key];
  const behind = view.canWrite ? entry.plugins.filter(plugin => updateOps(view, entry, plugin).length) : [];
  const nativeUpdate = behind.some(plugin => updateOps(view, entry, plugin).some(op => op.action === 'update'));
  const allState = sel ? headingState(eligible, sel) : 'false';
  const allHead = (label: string, describedBy?: string) => h('div.ov-managed.plugin-head-all', { role: 'columnheader', 'aria-label': label, 'aria-describedby': describedBy }, 'All');
  // In Select, or where no switch can act: shown wherever there is a key, else only where the heads show icons alone.
  const columnsMark = () => infoMark('plugin-columns-info', key ? 'plugin marks' : 'Tool columns', card([]));
  const iconsHelp = () => h('div.ov-name', { role: 'columnheader', 'aria-label': 'Plugin', 'data-info-block': true },
    'Plugin', key ? columnsMark() : h('span.plugin-columns-only-icons', {}, columnsMark()));
  const toolRow = h(`div.ov-row${firstItems ? '.plugin-head-row' : '.ov-head'}`, { role: 'row' },
    sel
      ? [
        h('div.ov-managed.plugin-row-switch', { role: 'columnheader', 'aria-label': 'Select all' },
          h('button.row-tick', {
            type: 'button', id: 'plugins-tick-all', role: 'checkbox', 'aria-checked': allState,
            'aria-label': 'Select all visible plugins',
            title: allState === 'true' ? 'Clear visible selection' : 'Select all visible plugins',
            disabled: !eligible.length,
            onclick: () => { tickHeading(eligible, sel); rerender(); },
          }, icon(allState === 'true' ? 'square-check' : allState === 'mixed' ? 'square-minus' : 'square', 16))),
        iconsHelp(),
      ]
      : someCan
        ? [allHead('All tools', infoCardId('plugin-switch-info')),
          h('div.ov-name', { role: 'columnheader', 'aria-label': 'Plugin', 'data-info-block': true }, 'Plugin', infoMark('plugin-switch-info', 'Plugin', card(SWITCH_LINES)),
            nativeUpdate ? h('span.plugin-recovery', {}, 'Whole-plugin updates can’t be undone.') : null)]
        : [allHead('On or off'), iconsHelp()],
    view.tools.map(tool => {
      const role = takesPlugins(tool) ? 'Installs plugin' : 'Puts items in';
      const tip = `${names[tool]} · ${role}`;
      return h(`div.ov-cell.ov-tool-head${tool === firstItems ? '.plugin-col-items-start' : ''}`, { role: 'columnheader', tabindex: '0', title: tip, 'aria-label': names[tool], 'aria-description': role, 'data-tool-name': tip },
        brandMark(tool, 16), h('span.plugin-tool-short', { 'aria-hidden': 'true' }, shortNames[tool]));
    }),
    h('div.ov-cell.plugin-row-go', { role: 'columnheader' }));
  // When both native and item-only tools exist, wrap group labels and tool headers in one height-auto .ov-head for unified sticky/scroll measurement.
  const groupCell = (label: string, start: number, span: number, title: string, extra = '') => {
    const cell = h(`div.plugin-head-group${extra}`, { role: 'columnheader', 'aria-colindex': String(start), 'aria-colspan': String(span), title }, label);
    cell.style.setProperty('grid-column', `${start} / span ${span}`);
    return cell;
  };
  const head = firstItems
    ? h('div.ov-head.plugin-head-wrap', { role: 'rowgroup' },
      h('div.ov-row.plugin-head-row.plugin-head-groups', { role: 'row' },
        h('div.plugin-head-group-spacer', { role: 'columnheader', 'aria-hidden': 'true' }),
        groupCell(COLUMN_GROUPS.whole.name, 3, nativeCount, COLUMN_GROUPS.whole.title),
        groupCell(COLUMN_GROUPS.items.name, 3 + nativeCount, itemCount, COLUMN_GROUPS.items.title, '.plugin-col-items-start'),
        h('div.ov-cell.plugin-row-go', { role: 'columnheader', 'aria-hidden': 'true' })),
      toolRow)
    : toolRow;
  // Review all names the hidden rows too, before applying a single batch.
  const updateAll = !sel && behind.length > 1
    ? reviewUpdates(view, behind.map(plugin => ({ entry, plugin })), 'market-update-all-' + marketIndex, updateAllTitle(view, entry, behind, shown))
    : null;
  const cantOf = (p: PluginView) => { const st = states.get(p.name)!; return !st.selectable && (sel || (someCan && !viewStopped(view) && !!entry.switches?.[p.name])) ? st.cant : undefined; };
  const table = shown.length
    ? withToolCount(h('div.ov.plugin-table', { role: 'table', 'aria-label': `Plugins in ${entry.name}` }, head,
      shown.flatMap(plugin => pluginRow(view, entry, marketIndex, plugin, fold, cantOf(plugin), sel ? { sel, eligible } : undefined, firstItems))), view.tools.length)
    : null;
  const blockedNative = pluginColumns.filter(tool => !!blocked(view, entry, tool));
  const compatHint = blockedNative.length && view.canWrite && !viewStopped(view) ? ` Open a plugin with skills, agents, or MCP servers to place compatible individual items in ${andList(blockedNative.map(tool => names[tool]))}.` : '';
  return [
    sel ? selectBar(entry, shown, states, sel) : null,
    reasons.length && (someCan || (blockedNative.length && view.canWrite && !viewStopped(view))) ? h('p.market-hint', {}, icon('circle-alert', 13, 'tone-warning'), h('span', {}, `${reasons.join(' ')}${compatHint} `,
      button({ variant: 'link', size: 'micro', label: 'See Harnesses', id: `market-tools-${marketIndex}`, onclick: () => {
        const target = pluginColumns.find(tool => !!blocked(view, entry, tool) && !!app.home && harnessManaged(app.home, tool))
          ?? view.tools.find(tool => !!app.home && harnessManaged(app.home, tool))
          ?? [...homeTools()].sort(byToolOrder)[0];
        goHarness(target, 'about');
      } }))) : null,
    view.switchProblem ? h('p.market-hint', {}, icon('circle-alert', 13, 'tone-warning'), h('span', {}, view.switchProblem)) : null,
    updateAll,
    table ?? h('p.market-empty', {}, entry.plugins.length ? 'No plugin matches.' : entry.problem ? '' : 'This marketplace lists no plugins.'),
  ];
}

/**
 * Update all's tooltip, before the click: each plugin with what it updates, worded as its Update is (pluginparts.ts updateReach:
 * the tools it is updated in whole, and its Library items with no tool named; past five, the plugins updated in a tool and those
 * whose Library items are, each counted), the plugins the filter hides, those whose differing copy it replaces, and what can be
 * undone (an update in a tool can't; each Library item's can, in History).
 */
function updateAllTitle(view: PluginsView, entry: MarketplaceView, behind: PluginView[], shown: PluginView[]): string {
  const reaches = behind.map(plugin => ({ name: plugin.name, ...updateReach(updateOps(view, entry, plugin)) }));
  const inTools = reaches.filter(each => each.whole.length), withItems = reaches.filter(each => each.items);
  const one = ({ name, whole, items }: typeof reaches[number]) => (!whole.length ? `${name}’s Library items` : `${name} in ${andList(whole)}${items ? ' (and its Library items)' : ''}`);
  const runs = behind.length <= 5 ? andList(reaches.map(one)) : andList([
    inTools.length ? `${plural(inTools.length, 'plugin')} in ${andList([...new Set(inTools.flatMap(each => each.whole))])}` : '',
    withItems.length ? `the Library items of ${plural(withItems.length, 'plugin')}` : ''].filter(Boolean));
  const hidden = behind.filter(plugin => !shown.includes(plugin)).length;
  const differs = (plugin: PluginView) => {
    const detail = shownDetail(pluginKey(entry.source, plugin.name));
    return view.tools.some(tool => copyStale(entry, plugin.name, tool, versionToCompare(plugin, detail), detail));
  };
  const replaced = behind.filter(differs).map(plugin => plugin.name);
  const undoes = !withItems.length ? 'An update can’t be undone.'
    : `${inTools.length ? 'An update in a tool can’t be undone; History' : 'History'} can undo each Library item’s update.`;
  return [`Updates ${runs}.`, hidden ? `${plural(hidden, 'of them is', 'of them are')} hidden by the filter.` : '',
    replaced.length ? `It replaces the copies that differ from the marketplace’s: ${replaced.length > 5 ? plural(replaced.length, 'plugin') : andList(replaced)}.` : '',
    `Review before applying. ${undoes}`].filter(Boolean).join(' ');
}

/** About a marketplace: every fact about it (who, where it comes from, when it was read), Remove, then its README. */
function aboutTab(view: PluginsView, entry: MarketplaceView, marketIndex: number) {
  const read = market.readmes.get(entry.source);
  // The move of a waiting plugin's parts reads this marketplace's copy (partsmigrate.ts), which Remove would delete.
  const waits = !!entry.waiting?.length;
  const remove = entry.origins.includes('central-knot') && !entry.bundled ? button({ variant: 'outline', size: 'small', icon: 'circle-minus', label: 'Remove from this list', name: `Remove ${marketTitle(entry)} from this list. Installed plugins stay installed.`, id: `forget-${marketIndex}`, disabled: acting() || waits, onclick: () => void forgetMarketplace(entry.source) }) : null;
  if (remove) remove.title = waits ? 'Parts of its plugins from an earlier version wait to be moved to the library, which reads this marketplace’s copy. It can be removed once they are moved.' : 'Removes it from this list only. Installed plugins stay installed.';
  const source = entry.page ? button({ variant: 'link', size: 'micro', label: entry.sourceLabel, id: `market-page-${marketIndex}`, onclick: () => openLink(entry.page!) }) : h('span', { title: entry.source }, entry.sourceLabel);
  return [
    // In narrow content the description is said here only (style.css), so the plugins get the height on their tab.
    entry.description ? h('p.market-page-about.about-only-narrow', {}, entry.description) : null,
    // A build's own marketplace says which release of it this is; where it "comes from" is the build, already among its facts.
    h('div.market-about-head', {}, h('p.market-page-meta', {}, entry.bundled ? bundledFacts(entry) : dotted([...marketFacts(entry), source])), remove),
    feedNote(entry, marketIndex),
    inToolsNote(view, entry, marketIndex),
    notCarriedNote(entry),
    !read || read.reading ? h('p.plugin-muted', {}, 'Reading…')
      : read.value ? h('div.plugin-readme-body', {}, readme(read.value, entry.name, [entry.description ?? ''])) : h('p.plugin-muted', {}, 'This marketplace has no README.'),
  ];
}

/** Who made a marketplace, which tools added it (said only when Central Knot didn't), and when it was read; for the one a build carries, that it comes with the app. */
function marketFacts(entry: MarketplaceView): string[] {
  if (entry.bundled) return [entry.owner ? `By ${entry.owner}` : '', entry.sourceLabel].filter(Boolean);
  const addedBy = entry.origins.includes('central-knot') ? [] : entry.origins.filter(origin => origin !== 'bundle').map(toolName);
  return [entry.owner ? `By ${entry.owner}` : '', addedBy.length ? `Added in ${andList(addedBy)}` : '', entry.fetchedAt ? `Updated ${timeOrDay(entry.fetchedAt)}` : ''].filter(Boolean);
}

/**
 * A build's feed of newer plugins: that they arrive by themselves and when that was last looked at, or why the last look
 * came to nothing, with a button to look now.
 */
function feedNote(entry: MarketplaceView, marketIndex: number): HTMLElement | null {
  const feed = entry.bundled?.feed;
  if (!feed) return null;
  const trouble = feed.outcome === 'failed' || feed.outcome === 'held';
  const at = feed.checked ? timeOrDay(feed.checked) : '';
  // Trouble says when it was last tried and, when it didn't mend itself, who to tell; otherwise what "arrive" means for a plugin a tool already has.
  const said = trouble ? `${feed.message!}${at ? ` Last tried ${at}.` : ''}${feed.outcome === 'failed' && entry.owner ? ` If it keeps happening, tell ${entry.owner}.` : ''}`
    : `Newer plugins arrive by themselves. Tools that have one installed pick up the new version when they next start; if a tool can’t, Update shows here.${at ? ` Last checked ${at}.` : ''}`;
  return h('div.market-in-tools', { id: 'market-feed' },
    h('p', {}, trouble ? icon('circle-alert', 13, 'tone-warning') : null, said),
    button({ variant: 'outline', size: 'small', icon: 'refresh-cw', label: 'Check now', name: 'Check now for newer plugins', id: `check-feed-${marketIndex}`, disabled: acting(), onclick: () => void checkCarriedFeed(entry) }));
}

/**
 * A build's own marketplace in each tool's own plugin list: which tools list it (and that the app added it, where it
 * did), and for one that doesn't and could, a button that lists it there. The build adds it to every tool once by itself;
 * the button is for a tool it was since taken out of, or where that didn't work.
 */
function inToolsNote(view: PluginsView, entry: MarketplaceView, marketIndex: number): HTMLElement | null {
  if (!entry.bundled) return null;
  const tools = view.tools.filter(tool => takesPlugins(tool));
  const has = tools.filter(tool => entry.origins.includes(tool));
  // A tool that can't take it (another marketplace under its name, no command-line tool) says why on the Plugins tab.
  const could = view.canWrite ? tools.filter(tool => !has.includes(tool) && !blocked(view, entry, tool) && !Object.values(entry.states).some(states => states[tool]?.state === 'held')) : [];
  if (!has.length && !could.length) return null;
  const listOf = (list: typeof tools) => andList(list.map(tool => names[tool]));
  const where = () => (has.length > 1 ? 'those tools’ own plugin lists' : `${names[has[0]!]}’s own plugin list`);
  // Said as the app's own doing where it was (its own add, or an install from here), and that taking it out in a tool is respected.
  const byApp = has.length > 0 && has.every(tool => entry.bundled!.addedTo?.includes(tool));
  // Which tools don't, said right after which do. (That nothing was installed is said when it is true: in the status bar at the add.)
  const lacks = has.length && could.length ? ` ${listOf(could)} ${could.length > 1 ? 'don’t' : 'doesn’t'} list it.` : '';
  const said = !has.length ? 'None of your tools lists this marketplace yet.'
    : byApp ? `${entry.bundled.app} added this marketplace to ${listOf(has)}, so these plugins also show in ${where()}.${lacks} Remove it in a tool and it stays out.`
      : `${listOf(has)} ${has.length > 1 ? 'list' : 'lists'} this marketplace, so these plugins also show in ${where()}.${lacks}`;
  return h('div.market-in-tools', { id: 'market-listed' },
    h('p', {}, said),
    could.map(tool => button({ variant: 'outline', size: 'small', label: `List in ${names[tool]}`, name: `List ${marketTitle(entry)} in ${names[tool]}’s own plugin list. Nothing is installed.`, id: `add-carried-${marketIndex}-${tool}`, disabled: acting(), onclick: () => void addCarriedTo(entry, tool) })));
}

/**
 * About's line for a build's own marketplace: which release of it this is (what it was made from is its tooltip, for
 * whoever needs to tell releases apart). Who made it and that it comes with the app are on the title line just above, so
 * here they show only where that line is hidden (narrow).
 */
function bundledFacts(entry: MarketplaceView) {
  const release = entry.bundled?.release ? h('span', { title: entry.bundled.from ? `Made from ${entry.bundled.from}` : undefined }, `Plugins as of ${entry.bundled.release}`) : null;
  return [h('span.market-fact-narrow', {}, dotted(marketFacts(entry)), release ? h('span.meta-dot', { 'aria-hidden': 'true' }, '·') : null), release];
}

/** The plugins a build's marketplace lists but the build carries no files for, each with why, so "not available" has its reason in one place. */
function notCarriedNote(entry: MarketplaceView): HTMLElement | null {
  // One that is kept for the tools that have it is said on its own row, as no longer offered.
  const left = (entry.bundled?.unpackaged ?? []).filter(item => !entry.bundled?.kept?.includes(item.name));
  if (!left.length) return null;
  return h('div.market-not-carried', { role: 'note' },
    h('p', {}, icon('circle-alert', 13, 'tone-warning'), h('span', {}, `${left.length === 1 ? 'One plugin listed here isn’t' : `${left.length} plugins listed here aren’t`} included in ${entry.bundled!.app}, so ${left.length === 1 ? 'it' : 'they'} can’t be installed from here.${entry.owner ? ` Ask ${entry.owner} if you need ${left.length === 1 ? 'it' : 'one'}.` : ''}`)),
    h('ul', {}, left.map(item => h('li', {}, h('strong', {}, item.name), `: ${item.reason}`))));
}

function marketPage(view: PluginsView, entry: MarketplaceView, marketIndex: number) {
  const plugin = openPlugin(entry);
  if (plugin) return pluginPage(view, entry, marketIndex, plugin);
  // Compact, so the plugins themselves get the height: its name and facts are on the toolbar's row (titleLine), every fact
  // and Remove under About, the filters on the tab row. The header's Refresh fetches every marketplace again.
  const problemText = !outcomeReplacesRun(app.outcome) && sameGitSetupProblem(entry.problem, market.problem)
    ? 'Couldn’t read this marketplace — same Mac Git setup block as above.'
    : entry.problem;
  return h('section.market-page', { 'aria-label': marketTitle(entry) },
    entry.description ? h('p.market-page-about', { title: entry.description }, entry.description) : null,
    problemText ? h('div.band', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'),
      h('span.band-text', {}, problemText, entry.stale && entry.fetchedAt ? ` Showing the copy from ${timeOrDay(entry.fetchedAt)}.` : ''),
      button({ variant: 'outline', size: 'small', icon: 'refresh-cw', label: 'Read again', id: `market-retry-${marketIndex}`, disabled: acting() || market.read.state === 'reading', onclick: () => void loadPlugins(true, app.home?.readId) })) : null,
    h('div.market-tabs', {},
      h('div.market-tablist', { role: 'tablist' },
        (['plugins', 'about'] as const).map(tab => h(`button.market-tab${market.nav.tab === tab ? '.selected' : ''}`, { type: 'button', role: 'tab', id: `market-tab-${tab}`, 'aria-selected': String(market.nav.tab === tab), onclick: () => browse({ tab }) },
          tab === 'plugins' ? 'Plugins' : 'About'))),
      market.nav.tab === 'about' ? null : filters(view, entry)),
    market.nav.tab === 'about' ? aboutTab(view, entry, marketIndex) : pluginsTab(view, entry, marketIndex));
}

/**
 * The key, drawn in the Plugin heading's (?) card: what the marks mean, only for marks on the rows shown (`visible`) that need
 * saying: a check and nothing explain themselves with their tooltips, and an out-of-date row already carries its Update, so the
 * key names a striped switch (outside Select, where switches are drawn) and the rest; it asks for a click only where a box can
 * take one (not in Select, nor where writes are stopped: markCell draws a plain mark). Null where none needs words.
 */
function legend(view: PluginsView, entry: MarketplaceView, visible: PluginView[], selecting = false) {
  const marks = new Set<ToolMark>(visible.flatMap(plugin => view.tools.map(tool => gridMarkOf(view, entry, plugin, tool, versionToCompare(plugin, shownDetail(pluginKey(entry.source, plugin.name)))).mark)));
  const striped = !selecting && visible.some(plugin => !foundIn(view, entry, plugin.name).length && switchPartial(view, entry, plugin.name));
  const keyed: [ToolMark[], string, string, Parameters<typeof icon>[0]][] = [
    [['waits'], 'Goes in at the next automatic check', 'cell-waiting', 'clock'],
    [['parts-waiting'], 'Waits to be moved: parts from an earlier version', 'cell-waiting', 'clock'],
    [['not-brought'], 'Not brought by itself: off in a tool’s own settings', 'cell-not-brought', 'circle-off'],
    [['missing'], selecting || viewStopped(view) ? 'Not in that tool, though on' : 'Not in that tool, though on: click its box to add it', 'cell-differs', 'circle-alert'],
    [['kept-off'], 'Off there, kept installed', 'cell-not-brought', 'unplug'],
    [['stays'], 'Still there, though off or kept out', 'cell-differs.cell-on', 'circle-alert'],
    [['unknown', 'not-known'], 'Unknown: its record can’t be read', 'cell-differs', 'circle-question-mark'],
  ];
  const shown = keyed.filter(([which]) => which.some(mark => marks.has(mark)));
  if (!shown.length && !marks.has('cannot') && !striped) return null;
  const item = (label: string, node: HTMLElement) => h('span.legend-item', {}, node, label);
  return h('div.legend.plugin-legend', { 'aria-label': 'Key' },
    striped ? item('On in some tools', h('span.plugin-legend-switch', { 'aria-hidden': 'true' })) : null,
    shown.map(([, label, look, glyph]) => item(label, h(`span.legend-cell.${look}`, {}, icon(glyph, 10)))),
    marks.has('cannot') ? item('Can’t go there', h('span.legend-cell.cell-cannot', {}, h('span.cannot-dash', { 'aria-hidden': 'true' }, '–'))) : null);
}

/** The way back from the last run: visibly "Undo the rest" after an Undo that left something, otherwise "Undo" with undoLabel's detail as accessible name and tooltip/description. */
function undoButton(alwaysName = false): HTMLElement | null {
  if (!canUndo()) return null;
  const back = undoOps(), detail = undoLabel(undefined, alwaysName);
  const last = market.lastRun;
  const updated = !last?.undo && !!last?.done.some(entry => entry.action === 'update' && entry.report.changed);
  // A switch's Undo (and "Undo the rest" after a failed reinstall) names its plugin (and marketplace when shared) so its tooltip says what comes back.
  const single = last?.turn ?? (last?.turns?.length === 1 ? last.turns[0] : undefined);
  const plugin = single ? pluginLabel(single.source, single.plugin, [...lastLines(), ...last!.done]) : undefined;
  const tip = isLibraryPrepTurn(last)
    ? 'Undo Library changes from this click.'
    : single?.only ? `Puts ${single.only.name} back as it was in ${names[single.only.tool]}.` : undoTitle(back, { plugin, updated });
  const label = last?.undo ? 'Undo the rest' : 'Undo';
  const undo = button({ variant: 'outline', size: 'small', label, ...(detail !== label ? { name: detail } : {}), id: 'plugins-undo', disabled: acting(),
    attrs: tip ? { 'aria-description': tip } : undefined, onclick: undoLast });
  undo.title = acting() ?? tip;
  return undo;
}

/** Status sentence when an Undo left something undone (retryable or held) or undid nothing at all. */
function undoLeftNote(last: LastRun | undefined, lines: ResultLine[], hasUndo: boolean, problem?: string): string {
  if (!last?.undo || (!hasUndo && !lines.some(line => !line.ok) && !last.unreached?.length && !problem)) return '';
  return lines.some(line => line.ok) || last.done.some(step => step.report.changed) || !!last.recordLines?.length
    ? 'Not everything was undone.' : 'Nothing was undone.';
}

const dismiss = (onclick: () => void, id?: string) => closeButton(() => { onclick(); rerender(); }, { id });

/**
 * The page's last result, for the window's header (renderer.ts resultHere, on Plugins and a tool's Plugins tab
 * under Harnesses), where nothing on the page moves for it: what just happened, with Undo and its × (runLine), then what went
 * wrong (problemBand), with the one × when it stands alone.
 */
export function pluginsResult(): HTMLElement[] {
  const here = pluginsResultPlace();
  if (!here) return [];
  // A result of the app's said in the run's place (pluginstate.ts overRun; a new run clears it: turnPlugin), as a list page's
  // result is, with its own reasons (matrix.ts listResult): one with no action of the page's own, a library-item click's (`rows`),
  // or a band result (profile switches and held-plugin recovery from the status-bar menu). One with an action of the Plugins page's
  // own (Add back, Undo suggestion) is its own line here (runLine).
  const told = app.outcome;
  if (outcomeReplacesRun(told)) {
    const items = listResult();
    if (told!.refused && canUndo(here)) {
      const undo = undoButton(true);
      const actions = items[0]?.querySelector?.('.band-actions');
      if (undo && actions) actions.append(undo);
    }
    return items;
  }
  const problem = market.problem;
  const { last, lines, elsewhere, advice, shown } = runDisplay(here);
  const of = last ?? app.outcome, whole = of !== undefined && app.shownWhole === of;
  const showProfile = !!drawnProfileLine(last?.profileLine);
  const ran = runLine(last, here, lines, shown, elsewhere, showProfile, problem, whole ? wholeToggle(of, 0) : null), run = ran?.el ?? null;
  const problems = ran?.inlined ? null : problemBand(problem, lines, !run, last, !!ran?.warned, here);
  // Folded with no problem line, Show all follows the sentence when the header cuts it (expanded, Show less sits in Row 1).
  if (run && !problems && !whole) run.querySelector('.toolbar-result-text')!.after(wholeToggle(of, 0));
  const reloads = run && advice.items.length ? reloadLines(advice, whole ? 'whole' : of!) : null;
  return [run, problems, reloads].filter((part): part is HTMLElement => !!part);
}

/**
 * The last run on Instructions or a tool's Instructions tab, where no plugin result is in the header (pluginstate.ts
 * pluginsResultPlace): one band, under the tool's rows it was made in or above the cards (hookspage.ts runUnder). What it did and an
 * ended profile, each plugin it failed for and the stop, its Undo and ×, then its reload steps, as a band page's result has them.
 */
export function runBand(): HTMLElement | null {
  const last = market.lastRun, problem = market.problem, lines = last ? lastLines() : [];
  const label = pluginLabeler([...lines, ...(last?.done ?? [])]), advice = staleMarketplaceNotes(lines);
  const reasons = [...lines.filter(line => !line.ok).map(line => [h('strong.item-name', {}, label(line)), `: ${line.text}`]), ...(problem ? [problem] : [])];
  const undo = undoButton();
  const said = [last ? `${resultSentence(lines, last.undo, label)}${noUndoNote(last, !!undo)}` : '', undoLeftNote(last, lines, !!undo, problem), drawnProfileLine(last?.profileLine)].filter(Boolean).join(' ');
  if (!said && !advice.length && !reasons.length) return null;
  return h('div.band.band-done.plugin-run', { role: 'status', id: 'plugins-result', tabindex: '-1' }, advice.length || reasons.length ? icon('triangle-alert', 14, 'tone-warning') : icon('check', 14, 'tone-success'),
    h('span.band-text', {}, said, advice.map(note => h('span.band-reason.problem-advice', {}, note)), reasons.map(reason => h('span.band-reason', {}, reason))),
    h('span.band-actions', {}, undo), dismiss(closeRun, 'report-dismiss'), last ? reloadLines(runReloads(), last) : null);
}

/** Lead sentence for a plugin run with failures: names exact failed tool(s) for a single plugin when every failure has a known tool, returning linkable parts and the exact plugins it named in full (omitted when abbreviated or anything was left unreached). */
function failureLead(last: LastRun, lines: ResultLine[]): { parts: (string | { plugin: string; source: string })[]; named?: { plugin: string; source: string }[]; count: number } {
  const failed = lines.filter(line => !line.ok), { items, of } = shortOf(lines, last.unreached);
  if (!items.length) return { parts: [], count: 0 };
  if (of === 1 && items.length === 1 && !last.unreached?.length && failed.length && failed.every(line => !!line.tool)) {
    const tools = [...new Set(failed.map(line => line.tool!))].sort(byToolOrder).map(tool => names[tool]);
    return { parts: [items[0]!, ` didn’t go through in ${andList(tools)}.`], named: items, count: 1 };
  }
  const abbreviated = items.length > 4;
  const listed = abbreviated ? [...items.slice(0, 3).flatMap((item, index) => (index ? [', ', item] : [item])), ` and ${items.length - 3} more`] : andParts(items);
  return { parts: [`${items.length} of ${of} didn’t go through in every tool: `, ...listed, '.'], named: !abbreviated && !last.unreached?.length ? items : undefined, count: items.length };
}

/**
 * A click that only readied the plugin's items in the Library (pluginstate.ts isLibraryPrepTurn: each `items-back` holds one at
 * least): where they are now, true whether each came in or was there and changed, the plugin named as the band names it.
 */
function libraryPrepNote(last: LastRun): string {
  const items = [...new Map(
    last.turn!.back
      .filter(op => op.action === 'items-back')
      .flatMap(op => op.items ?? [])
      .map(item => [`${item.kind}\0${item.key}`, item] as const),
  ).values()];
  const plugin = pluginLabel(last.turn!.source, last.turn!.plugin, [...lastLines(), ...last.done]);
  if (items.length === 1) {
    const only = items[0]!;
    const lineName = market.view?.marketplaces.find(m => m.source === last.turn!.source)?.items?.[last.turn!.plugin]?.lines
      .find(line => line.kind === only.kind && line.key === only.key)?.name;
    return `${plugin}’s ${lineName ?? only.key} is in the Library.`;
  }
  return `${plugin}’s ${counted(items.map(each => ({ kind: each.kind, name: each.key })))} are in the Library.`;
}

/** What just happened (each plugin named a link to its page, with Undo), or else the last notice ("… added"), with whether it carries a warning icon or inlined its sole failure. */
function runLine(last: LastRun | undefined, place: RunPlace, lines: ResultLine[], shown: boolean, elsewhere: boolean, showProfile = false, problem?: string, toggle: HTMLElement | null = null): { el: HTMLElement; warned: boolean; inlined?: boolean } | null {
  // Visibility follows pluginstate.ts runDisplay so the header and status-bar quiet check always agree.
  const back = last ? undoButton() : null, open = current()?.entry;
  const here = place === 'plugins' && open && market.nav.plugin ? { plugin: market.nav.plugin, source: open.source } : undefined;
  const label = pluginLabeler([...lines, ...(last?.done ?? [])]), leadInfo = last ? failureLead(last, lines) : { parts: [], count: 0 };
  const group = place !== 'plugins' || last?.turns !== undefined, named = elsewhere || last?.undo ? undefined : leadInfo.named;
  const parts = last ? resultParts(lines, last.undo, { short: true, group, named }) : [];
  if (last && (parts.length || leadInfo.count) && shown) {
    let linkAt = 0;
    const noPluginsPage = absentKinds().includes('plugins');
    const link = (part: { plugin: string; source: string }) => {
      const text = label(part);
      return noPluginsPage || (here && matchesOpenPlugin(open, here.plugin, part)) ? text
        : h('button.result-link', { type: 'button', id: `result-plugin-${linkAt++}`, title: `Open ${text}`, onclick: () => browse({ source: part.source, plugin: part.plugin, tab: 'plugins' }) }, text);
    };
    const changed = [...new Map(lines.filter(line => line.ok).map(line => [pluginKey(line.source, line.plugin), { plugin: line.plugin, source: line.source }])).values()];
    const singleStep = last.done.length === 1 ? last.done[0] : undefined;
    const singleFail = !elsewhere && !last.undo && !parts.length && !problem && !last.notes?.length && !last.unreached?.length
      && lines.length === 1 && !lines[0]!.ok && !lines[0]!.only && !!lines[0]!.tool && !takesPlugins(lines[0]!.tool)
      && (singleStep?.action === 'install-items' || singleStep?.action === 'remove-items') ? lines[0]! : undefined;
    const prepNote = !elsewhere && isLibraryPrepTurn(last, true) && lines.every(line => line.source === last.turn!.source && line.plugin === last.turn!.plugin) ? libraryPrepNote(last) : '';
    const singleText = singleFail
      ? `${singleStep!.action === 'install-items' ? `${label(singleFail)} didn’t go into` : `Couldn’t take ${label(singleFail)}’s items out of`} ${names[singleFail.tool!]}: ${singleFail.text.startsWith(`${names[singleFail.tool!]}: `) ? singleFail.text.slice(names[singleFail.tool!].length + 2) : singleFail.text}${prepNote ? ` ${prepNote}` : ''}`
      : '';
    const leadParts = singleText ? [singleText] : leadInfo.parts.length && !last.undo ? [...leadInfo.parts, `${prepNote ? ` ${prepNote}` : ''}${parts.length || !prepNote ? ' ' : ''}`] : [];
    const lead = leadParts.map(part => (typeof part === 'string' ? part : link(part)));
    const sentence = elsewhere
      ? changed.length ? [last.undo ? 'Undone: ' : 'Last change: ', ...changed.flatMap((part, at) => [at ? ', ' : '', link(part)]), '.'] : []
      : parts.map(part => (typeof part === 'string' ? part : link(part)));
    const leftNote = undoLeftNote(last, lines, !!back, problem);
    const restNote = leftNote ? `${sentence.length ? ' ' : ''}${leftNote}` : '';
    const tail = `${elsewhere ? '' : noUndoNote(last, !!back)}${restNote}${!elsewhere && last.tail ? ` ${last.tail}` : ''}${showProfile && last.profileLine ? ` ${last.profileLine}` : ''}`;
    const leadText = leadParts.map(part => (typeof part === 'string' ? part : label(part))).join('');
    return { warned: leadInfo.count > 0, inlined: !!singleFail, el: h('div.toolbar-result', { role: 'status', id: 'plugins-result' }, leadInfo.count ? icon('triangle-alert', 14, 'tone-warning') : icon('check', 14, 'tone-success'),
      h('span.toolbar-result-text', { title: `${leadText}${resultSentence(lines, last.undo, label, { group, named })}${tail}` }, lead, sentence, tail || null), back, toggle, dismiss(closeRun, 'report-dismiss')) };
  }
  // An Undo that undid nothing still offers its way back here, whether or not its failures are still shown.
  if (last && back) return { warned: false, el: h('div.toolbar-result', { role: 'status', id: 'plugins-result' }, h('span.toolbar-result-text', {}, undoLeftNote(last, lines, true, problem) || 'Not everything was undone.'), back, toggle, dismiss(closeRun, 'report-dismiss')) };
  const outcome = overRun(app.outcome) && app.outcome!.act && (place === 'plugins' || app.outcome!.act.id === 'outcome-suggest-again') ? app.outcome : undefined;
  if (!outcome?.act) return null;
  const action = button({ variant: 'outline', size: 'small', label: outcome.act.label, id: outcome.act.id, disabled: acting(), onclick: () => outcome.act!.run() });
  return { warned: false, el: h('div.toolbar-result', { role: 'status', id: 'plugins-result', 'data-outcome': '' }, icon('check', 14, 'tone-success'), h('span.toolbar-result-text', { title: outcome.text }, outcome.text), action, toggle, dismiss(clearNotice, 'report-dismiss')) };
}

/** Groups identical marketplace-held compatibility blocks across tools of the same plugin so shared blocks read once while preserving distinct runtime failures per tool. */
function groupedFailureLines(failures: ResultLine[], last: LastRun | undefined, label: (item: { source: string; plugin: string }) => string): (string | HTMLElement)[] {
  const isHeldLine = (line: ResultLine) => !!line.tool && !line.skill && !line.part && !line.only
    && !!last?.done.some(step => step.source === line.source && step.plugin === line.plugin && step.tool === line.tool && step.report.outcome === 'held');
  const bareOf = (each: ResultLine) => {
    const prefix = each.tool ? `${names[each.tool]}: ` : '';
    return prefix && each.text.startsWith(prefix) ? each.text.slice(prefix.length) : each.text;
  };
  const out: (string | HTMLElement)[] = [];
  const consumed = new Set<ResultLine>();
  for (const line of failures) {
    if (consumed.has(line)) continue;
    if (isHeldLine(line)) {
      const bare = bareOf(line);
      const peers = failures.filter(each => !consumed.has(each) && isHeldLine(each) && each.source === line.source && each.plugin === line.plugin && bareOf(each) === bare);
      if (peers.length > 1) {
        for (const peer of peers) consumed.add(peer);
        const toolNamesList = [...new Set(peers.map(peer => peer.tool!))].sort(byToolOrder).map(tool => names[tool]);
        out.push(h('span', {}, h('strong.item-name', {}, label(line)), `: ${andList(toolNamesList)}: ${bare}`));
        continue;
      }
    }
    consumed.add(line);
    out.push(h('span', {}, h('strong.item-name', {}, label(line)), `: ${line.text}`));
  }
  return out;
}

/** Inline batch recovery action in the problem band ONLY when a single plugin's whole-plugin install was held in native tools that can still take compatible individual items. */
function problemCompatAction(last: LastRun | undefined, failures: ResultLine[]): HTMLElement | null {
  const view = market.view;
  if (!last || last.undo || !view || !view.canWrite || viewStopped(view) || !failures.length) return null;
  const heldWhole = last.done.filter(step => step.action === 'install' && step.report.outcome === 'held');
  if (!heldWhole.length) return null;
  const keys = [...new Set(heldWhole.map(step => pluginKey(step.source, step.plugin)))];
  if (keys.length !== 1) return null;
  const first = heldWhole[0]!;
  const entry = view.marketplaces.find(m => m.source === first.source);
  const plugin = entry?.plugins.find(p => p.name === first.plugin);
  if (!entry || !plugin || entry.stale || entry.problem || plugin.gone || onlyInstructionsNow(entry, plugin)) return null;
  const heldTools = new Set(heldWhole.map(step => step.tool));
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  const placeTools = pluginCoverage(view, entry, plugin, false, detail)
    .filter(c => {
      if (c.mode !== 'individual-only' || !c.canPlaceAlone || !heldTools.has(c.tool)) return false;
      const rem = remainingCompatItems(entry, plugin, c.tool, detail, app.home);
      return rem !== undefined ? rem > 0 : c.aloneCount === 0;
    })
    .map(c => c.tool);
  if (!placeTools.length) return null;
  const where = andList(placeTools.map(tool => names[tool]));
  const tip = `Place compatible individual items of ${plugin.name} in ${where} (existing personal copies stay untouched; Undo reverses it).`;
  return button({
    variant: 'outline', size: 'small', id: 'plugins-compat-place-result',
    label: 'Put compatible items',
    disabled: !!acting() || pluginBusy(entry.source, plugin.name),
    attrs: { title: tip, 'aria-label': `Put compatible items of ${plugin.name} in ${where}`, 'aria-description': tip },
    onclick: () => turnPlugin(entry, plugin.name, 'place-items', placeTools.length === 1 ? placeTools[0] : undefined, undefined, undefined, placeTools.length > 1 ? placeTools : undefined),
  });
}

/** What went wrong in the last run, or why a marketplace couldn't be added, with the result's × when it stands `alone`; omits a duplicate warning icon when line 1 already warns. */
function problemBand(problem: string | undefined, lines: ResultLine[], alone: boolean, last?: LastRun, warnedAbove = false, place?: RunPlace) {
  const failures = lines.filter(line => !line.ok), notes = last?.notes ?? [], advice = staleMarketplaceNotes(lines);
  if (!problem && !failures.length && !notes.length && !advice.length) return null;
  const of = last ?? problem, whole = of !== undefined && app.shownWhole === of, label = pluginLabeler([...lines, ...(last?.done ?? [])]);
  const compatAction = problemCompatAction(last, failures);
  const retrySource = problem ? retryAddSource(place) : undefined;
  const retry = retrySource ? button({
    variant: 'outline', size: 'small', icon: 'refresh-cw', label: 'Try adding again', name: `Try adding ${retrySource} again`,
    id: 'plugins-problem-retry', disabled: acting(), attrs: { title: `Try adding ${retrySource} again` }, onclick: () => void addMarketplace(retrySource),
  }) : null;
  return h('div.band.plugin-problems', { role: 'alert' }, warnedAbove ? null : icon('triangle-alert', 14, 'tone-warning'),
    problemLines([...groupedFailureLines(failures, last, label), ...notes, ...(problem ? [problem] : [])], of, advice, !whole),
    compatAction, retry,
    alone && whole ? wholeToggle(of, 0) : null, alone ? dismiss(closeRun, 'report-dismiss') : null);
}

/** The plugin whose page is open in this marketplace, if one is. */
const openPlugin = (entry: MarketplaceView) => (market.nav.plugin ? entry.plugins.find(candidate => candidate.name === market.nav.plugin) : undefined);

/**
 * The toolbar over the marketplace pane (beside the list of marketplaces, which runs the full height): where the person is,
 * the marketplace or inside a plugin (← team-tools › document-tools).
 */
function toolbar(view: PluginsView, shown: { entry: MarketplaceView; index: number }) {
  const plugin = openPlugin(shown.entry);
  const left = plugin
    ? h('nav.market-crumbs', { 'aria-label': 'You are here' },
      h('button.crumb-link', { type: 'button', id: 'plugin-back', onclick: () => { noteMove('back'); browse({ plugin: undefined }); } }, icon('arrow-left', 13), market.installed ? 'Installed' : marketTitle(shown.entry)),
      icon('chevron-right', 12, 'tone-faint'), h('span.crumb-here', {}, pluginTitle(plugin)))
    : titleLine(shown.entry);
  // In narrow content the marketplace strip already names it, so a toolbar with only the name isn't drawn (style.css).
  const entry = shown.entry;
  const scope = plugin && placement(view, entry, plugin, 'scope-page-' + shown.index + '-' + plugin.name);
  const actions = plugin ? h('div.plugin-actions.plugin-toolbar-actions', {},
    scope?.control,
    h('span.plugin-actions', {}, 'Source', infoMark('plugin-source-info', 'Source and versions',
      [h('span.plugin-origin', {}, plugin.name + '@' + entry.name + ' · ' + entry.source), pluginFacts(view, { entry, plugin })])),
    checkControl('plugin-page-check')) : null;
  return { bar: h(`div.toolbar.plugins-toolbar.fit-bar${!plugin ? '.toolbar-title-only' : ''}`, {}, left, actions), panel: scope?.panel };
}

/**
 * The marketplace's name, then who made it and when it was read: the left of the toolbar's row on its page, so a result
 * at the right shares the row instead of taking a band of its own. The facts drop whole, the last first, and only then
 * does the name shorten (style.css); About has them all, with where it comes from.
 */
function titleLine(entry: MarketplaceView) {
  const name = marketTitle(entry);
  return h('div.market-title-line', {}, h('h2', { title: name }, marketLogo(entry), name), marketFacts(entry).map(fact => h('span.market-fact', {}, fact)));
}

export function pluginsPage() {
  const view = market.view;
  const missingBody = () => {
    if (market.read.state === 'reading') return h('p.empty', {}, 'Reading marketplaces…');
    const targetName = market.nav.marketName ?? market.nav.source ?? 'That marketplace';
    const failedRead = market.read.state === 'failed';
    return emptyState('puzzle',
      failedRead ? 'Marketplace couldn’t be found in the listings on hand' : 'Marketplace no longer listed',
      failedRead
        ? `${market.nav.plugin} targets ${targetName}, which couldn’t be found in the listings on hand. Refresh to try reading marketplaces again, or return to your marketplaces.`
        : `${market.nav.plugin} targets ${targetName}, which is no longer listed here.`,
      button({ variant: 'outline', label: 'Back to marketplaces', id: 'market-missing-back',
        onclick: () => browse({ source: undefined, marketName: undefined, plugin: undefined, tab: 'plugins', find: '', category: undefined }) }));
  };
  // From the marketplaces' own read (pagedata.ts): what it found, else an explicit missing-target recovery on failure, reading, or generic read failure.
  if (!view) {
    if (market.read.state === 'failed' && hasExplicitMarketTarget()) return h('div.page.plugins-page', {}, h('div.scroll.market-main', { id: 'plugins-scroll' }, missingBody()));
    return h('div.page', {}, h('div.scroll', {}, h('p.empty', {}, market.read.state === 'failed' ? 'Marketplaces could not be read.' : 'Reading marketplaces…')));
  }
  // A home with no tools: another home is the way forward.
  if (noToolManaged()) return h('div.page', {}, noToolsState('plugins'));
  // Tools, but none that takes plugins (only Pi): the sidebar hides Plugins then, so this is a marketplace read that saw a plugin tool go before the home's read did.
  if (!view.tools.length) return h('div.page', {}, emptyState('puzzle', 'No tool in this home can install plugins', 'None of the tools found here takes plugins. Once one is installed, Central Knot finds it on its own, or at once with Refresh at the top.',
    button({ variant: 'outline', label: 'See Harnesses', id: 'plugins-no-tools', onclick: () => goHarness([...homeTools()].sort(byToolOrder)[0], 'about') })));
  const shown = current();
  // With no marketplaces, adding one is the only thing to do: its box sits in the middle of the page, with examples.
  const addedIn = view.tools.filter(takesPlugins);
  const emptyTitle = addedIn.length
    ? ['No marketplaces yet', infoMark('market-empty-info', 'No marketplaces yet', `Marketplaces you added in ${orList(addedIn.map(tool => names[tool]))} show up here by themselves.`)]
    : 'No marketplaces yet';
  const empty = emptyState('puzzle', emptyTitle, 'A marketplace is a Git repository or folder that lists plugins. Adding one installs nothing.',
    h('div.market-empty-add', {},
      addBox(true),
      suggestions(view, 'first')));
  const open = shown && openPlugin(shown.entry);
  const missingTarget = !shown && hasExplicitMarketTarget();
  const installedPlugins = installedList(view);
  const controls = shown && toolbar(view, shown);
  return h('div.page.plugins-page', {},
    h('div.bands', {},
      view.canWrite ? null : h('div.band', { role: 'status' }, icon('eye', 14), h('span.band-text', {}, view.reason ?? 'Preview only here.')),
      market.activity ? h('div.band', { role: 'status' }, icon('refresh-cw', 14, 'spin tone-muted'), h('span.band-text', {}, ACTIVITIES[market.activity].band))
        // Reading the marketplaces again (Git can take seconds) while the last read stays on screen, or that it failed.
        : rereadBand(market.read, 'Reading marketplaces… Nothing is installed by this.')),
    open || missingTarget ? null : pluginBar(installedPlugins.filter(pair => hasPlacement(view, pair)).length),
    // Automatic results scroll with the list across all marketplaces and in the comparison grid.
    market.installed && !open && !missingTarget
      ? h('div.scroll.market-main', { id: 'plugins-scroll' }, pluginUpdateNotes(), installedPage(view, installedPlugins))
      : shown
      ? h(`div.market-layout${open ? '.market-plugin-open' : ''}`, {}, marketList(view, shown.entry, !open),
        h('div.market-pane', {}, controls?.bar, h('div.scroll.market-main', { id: 'plugins-scroll' }, controls?.panel, open ? null : pluginUpdateNotes(), marketPage(view, shown.entry, shown.index))))
      : h('div.scroll.market-main', { id: 'plugins-scroll' }, ...(missingTarget ? [missingBody()] : [pluginUpdateNotes(), empty])));
}
