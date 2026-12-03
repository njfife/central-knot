// One plugin's page: what it is, its one switch and each tool's line (its box, ticked while the plugin is in that tool, and
// what that tool has: pluginrecord.ts), its parts (each skill, command, agent and instruction file as written, each MCP
// server's parsed JSON entry, the hooks that can add text and its other hooks, each with what it runs, and its
// language servers and programs), and its In each tool and Readme folds (both shut at open). The switch and each tool's box
// wait their turn in the page's list (pluginstate.ts turnPlugin), and the panel says how its click stands while waiting or
// running (pluginparts.ts clickNote); once it ends, a result with something to act on is said once in the header and one with
// nothing to act on goes to the status bar (pluginspage.ts runLine, app.ts saidInStatusBar); Update and native skill switches
// under Skills act at once (pluginstate.ts applyPluginOps). Pi, OpenCode and Antigravity item switches live inline on Skills,
// Agents and MCP servers (groupColumns, unifiedItemCell), with Its items (itemsSection) as the compact fallback when detail is
// unavailable or residual lines aren't matched below: a linked item's switch and Use the plugin's over his own copy are the
// Library row's own act (matrix.ts flipInHarness → libraryrow.ts rowClicks.inHarness), checked again by stillLinked (itemCells →
// libraryrow.ts toolSwitch), while an unlinked/Off pre-install switch runs single-item placement (pluginstate.ts turnPlugin(..., only)).
// Fold state lives here while that plugin's page is drawn (shownFolds, drawnPlugin; cleared by afterPluginPageDrawn).
import { acting, applyClick, focusWhenDone, rerender, setHome, state as app, whyKindReadOnly, type Click } from './app.ts';
import { afterLayout, button, h, icon, infoMark, scrollIntoBox, toggle as switchToggle, withToolCount } from './dom.ts';
import { brandMark } from './brand.ts';
import { itemFile, keptFile, pagePlace, placePanel, setFile, type FileMark } from './filepanel.ts';
import { libraryEntry } from './historyactions.ts';
import { kindSource, type ItemRow } from './itemrow.ts';
import { aloneIn, currentIndex, itemKey, type ItemKind, type LibraryItem } from './library.ts';
import { libraryPages } from './librarypages.ts';
import { harnessIs, inHarnessDoes, loadsFrom, rowClicks, switchDrawn, TOOL_STATE_WORDS, toolSwitch, type ToolSwitch } from './libraryrow.ts';
import { groupBy } from './model.ts';
import { differCopies, fileGroup, filePartsOf, mcpPartsOf, NAMED_FILE_KINDS, partIds, type FileCopy, type FileGroupState, type FileKind, type FilePart, type RowExtras } from './pluginfiles.ts';
import { addsText, componentsFrom, hookEventLabel, limitsIn, outcomes, sessionHooksAbout } from './pluginoutcomes.ts';
import { clickNote, componentsOf, dotted, itemsThere, libraryLink, markOf, pluginSwitch, pluginTitle, readme, toolBox, uninstallControl, updateButton, updateOps, updatesRun, versionNote } from './pluginparts.ts';
import { inlineMarkdown } from './markdown.ts';
import { pluginKey, type PluginOp } from './pluginplan.ts';
import { DIRECTORY, ONLY_INSTRUCTIONS, boxOf, cantSwitchSkill, copyOff, itemsAllIn, itemsIn, itemsOnWords, noLongerOffered, copyStale, installed, limitNote, markWords, marketplaceVersionNote, NO_SKILL_SWITCH, notInWhy, offeredVersion, otherVersionsLine, pageOfPart, partWords, recordUnread, skillOff, stateOf, unavailable, untestedBuild, versionDiffers, versionToCompare, waitingWords, waitsToMove, whyNotCarried, yourSaid, type ToolMark } from './pluginstatus.ts';
import { hasCowork, holds, pluginTools, takesPlugins } from './presence.ts';
import { applyPluginOps, hasCurrentDetail, market, onlyInstructionsNow, openLink, pluginBusy, readPlugins, shownDetail, toggleOpened, turnPlugin, usePlugins } from './pluginstate.ts';
import { pluginLink } from './sourcelink.ts';
import type { Components, DeclaredHook, HarnessId, HookSourceRef, InstalledPlugin, LibraryFacts, MarketplaceView, OfferedPart, Outcome, PluginDetail, PluginItemClash, PluginItemLine, PluginView, PluginsView, YourName } from './types.ts';
import { nameOfFile } from './values.ts';
import { canRun, hookCantRunReason, hookRow, hookSourceControls } from './hooksourceview.ts';
import { hookFingerprint, hookLine, hookRunWarn, hookStripHelp, textHookRows, type TextHookRow } from './sessionhooks.ts';
import { plural } from './model.ts';
import { andList, coworkWords, sentence, toolNames as names, toolShortNames as shortNames } from './words.ts';
import { endsOnHover, flipInHarness, openKind, rowByKey } from './matrix.ts';

/** Tools that can take the plugin itself here (or have it): what "In each tool" describes. A tool that can't is left out. */
const nativeTools = (view: PluginsView, entry: MarketplaceView, plugin: string) =>
  view.tools.filter(tool => takesPlugins(tool) && !unavailable(view, entry, plugin, tool));

const tone: Record<Outcome['result'], string> = { works: 'tone-muted', limited: 'tone-warning', ignored: 'tone-faint', fails: 'tone-danger', unknown: 'tone-faint' };
const glyph: Record<Outcome['result'], Parameters<typeof icon>[0]> = { works: 'check', limited: 'circle-minus', ignored: 'circle-off', fails: 'circle-x', unknown: 'circle-question-mark' };

/**
 * What installing does in each tool. Tools with limits come first, in the tools' order; tools where everything works follow.
 * Tools that behave the same share one line, so a real difference stands out. When every part works everywhere (only names
 * differ), it is a few plain lines; a limit anywhere makes it a table.
 */
function outcomesBlock(view: PluginsView, entry: MarketplaceView, plugin: PluginView, components: Components) {
  // Pi, OpenCode and Antigravity, which take its items instead, have their columns inline on Skills, Agents and MCP servers (with Its items as fallback).
  const native = nativeTools(view, entry, plugin.name);
  const tools = [
    ...native.filter(tool => limitsIn(tool, components).length),
    ...native.filter(tool => !limitsIn(tool, components).length),
  ];
  const byTool = Object.fromEntries(tools.map(tool => [tool, outcomes(tool, components)])) as Record<HarnessId, Outcome[]>;
  const groups = groupBy(tools, tool => JSON.stringify(byTool[tool]));
  // A tool that prefixes names shows the real name a person types, e.g. document-tools:pdf-reader.
  const example = (kind: Outcome['names']) => `${plugin.name}:${kind === 'skill' ? components.skillNames?.[0] ?? 'skill' : 'agent'}`;
  // The kind, set apart by weight, then its sentence, whose code (in backticks) is drawn in monospace.
  const line = (outcome: Outcome) => h('span.plugin-outcome-item', {}, outcome.result === 'works' ? null : icon(glyph[outcome.result], 12, tone[outcome.result]),
    h('span.plugin-outcome-kind', {}, outcome.component), ' ', ...inlineMarkdown(outcome.text, openLink), outcome.names ? [' ', h('code.plugin-name', {}, example(outcome.names))] : null);
  const allWork = tools.every(tool => byTool[tool].every(outcome => outcome.result === 'works'));
  return h(`ul.plugin-outcome-list${allWork ? '.plugin-outcome-plain' : ''}`, {}, [...groups.values()].map(group => h('li.plugin-outcome-row', { 'data-outcome-tools': group.join(' '), tabindex: '-1' },
    h('span.plugin-outcome-tools', {}, group.map(tool => brandMark(tool, 14)), h('strong', {}, group.map(tool => names[tool]).join(', '))),
    h('span.plugin-outcome-what', {}, byTool[group[0]!].map(line)))));
}

let outcomeFlashTimer: ReturnType<typeof setTimeout> | undefined;
/** Opens the "In each tool" fold, lands `tool`'s row at the top of the scroll view and marks it for a moment (moving focus there when activated from the keyboard). */
function openOutcomesFor(pageKey: string, tool: HarnessId, fromKeyboard = false): void {
  if (shownFolds?.key === pageKey) shownFolds.folds.outcomes = true;
  const details = document.getElementById('plugin-outcomes') as HTMLDetailsElement | null;
  if (details && !details.open) details.open = true;
  const row = document.querySelector<HTMLElement>(`.plugin-outcome-row[data-outcome-tools~="${tool}"]`);
  if (!row) return;
  const list = row.closest<HTMLElement>('.scroll');
  // For the first row, align the fold heading above it; for any later row, bring that tool's row to the top of the view.
  const anchor = details && details.querySelector('.plugin-outcome-row') === row ? details : row;
  if (list && typeof anchor.getBoundingClientRect === 'function') {
    list.scrollTop += anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - 8;
  } else {
    anchor.scrollIntoView?.({ block: 'start' });
  }
  for (const prev of details?.querySelectorAll('.section-flash') ?? []) prev.classList.remove('section-flash');
  void row.offsetWidth;
  row.classList.add('section-flash');
  clearTimeout(outcomeFlashTimer);
  outcomeFlashTimer = setTimeout(() => row.classList.remove('section-flash'), 2500);
  if (fromKeyboard) row.focus({ preventScroll: true });
}

/** "Installed · 1.2.0", then `more` ("differs from the marketplace’s copy", "1 skill off"). */
const installedLine = (version: string | undefined, more: string[] = []) =>
  [version ? `Installed · ${version}` : 'Installed', ...more].filter(Boolean).join(' · ');

/**
 * Your tools: the plugin's switch at the heading, Update at its right where a copy or its items are behind, and a line per
 * tool: its box (pluginparts.ts toolBox: ticked while the plugin is there; a click turns it off, kept installed where the tool can, or puts it in) and what it
 * has (always there; a tool on another version than the marketplace offers adds "Marketplace has …"), then Uninstall… where
 * offered (pluginparts.ts uninstallControl), its question across the rows. `compareTo`: the
 * version an installed copy is compared with (see versionToCompare); `updates`: what its Update runs (PageCtx).
 */
function installPanel(view: PluginsView, entry: MarketplaceView, plugin: PluginView, marketIndex: number, compareTo: string | undefined, pageKey: string, updates: PluginOp[], components?: Components) {
  const status = (tool: HarnessId, mark: ToolMark) => {
    const stale = copyStale(entry, plugin.name, tool, compareTo, shownDetail(pluginKey(entry.source, plugin.name)));
    const state = stateOf(entry, plugin.name, tool);
    if (state.state === 'installed' && mark !== 'stays' && mark !== 'kept-off') {
      return installedLine(state.version, [state.directory ? 'from the Anthropic Directory' : '', stale ? 'differs from the marketplace’s copy' : '',
        state.skillsOff?.length ? `${plural(state.skillsOff.length, 'skill')} off` : '']);
    }
    if (mark === 'waits' && !updatesRun()) return 'Waits for automatic updates';
    // A dash (some of its items in) says what unticking does without promising a count of removals.
    if (itemsThere(mark, tool)) return itemsAllIn(entry, plugin.name, tool) ? itemsOnWords(entry, plugin.name, tool) : `${itemsOnWords(entry, plugin.name, tool)}. Untick to turn its items off here.`;
    const limit = mark === 'absent' || mark === 'missing' ? limitNote(components ? limitsIn(tool, components) : []) : '';
    if (limit) {
      const link = h('button.inline-link.plugin-limit-link', {
        type: 'button', id: `plimit-${marketIndex}-${plugin.name}-${tool}`,
        title: `Open In each tool at ${names[tool]}’s limits`,
        onclick: (event: MouseEvent) => openOutcomesFor(pageKey, tool, event.detail === 0),
      }, limit);
      return markWords(mark, tool)
        ? h('span.plugin-tool-parts', {}, h('span.plugin-tool-part', {}, markWords(mark, tool)), h('span.plugin-tool-part', {}, link))
        : link;
    }
    return markWords(mark, tool);
  };
  const notIncluded = whyNotCarried(entry, plugin.name);
  // Parts of it from before the library wait to be moved: why, and what ends it, said once on the page, not only on hover.
  const waiting = waitsToMove(entry, plugin.name) ? view.tools.filter(tool => !takesPlugins(tool)) : [];
  // Instructions-only plugin: omit the empty Whole plugin panel when nothing is installed or pending; keep it for turning off / uninstalling existing copies.
  const onlyIns = onlyInstructionsNow(entry, plugin);
  const anyInstalled = view.tools.some(tool => installed(entry, plugin.name, tool) || itemsIn(entry, plugin.name, tool)) || !!entry.switches?.[plugin.name]?.entry?.on;
  const suppressBoxes = onlyIns && !anyInstalled;
  const note = clickNote(entry, plugin.name);
  if (suppressBoxes && !updates.length && !note && !notIncluded && !waiting.length) return null;
  // Cowork has no box: with Claude desktop here, the Your tools card carries its route after the box help.
  const toolsCard = `In Claude Code, Copilot CLI, and Codex, boxes install or turn the whole plugin on or off. In Pi, OpenCode, and Antigravity, boxes put its items in or take them out.${hasCowork(app.home?.snapshots ?? []) ? ` ${coworkWords.plugin}` : ''}`;
  let ask: HTMLElement | null = null;
  const toolRows = suppressBoxes ? [] : view.tools.map(tool => {
    const { mark, words } = markOf(view, entry, plugin, tool, compareTo);
    const box = boxOf(view, entry, plugin.name, tool, { mark, words });
    // Under the box: what it has, or what the box says more (why it is off); in Pi, OpenCode and Antigravity, where none
    // of its items is on, each non-clash reason on its own line, then shared-folder clashes and each name of his (yourLines);
    // his own copy's Use the plugin's is on its item's row (useOverOwnCopy).
    const items = entry.items?.[plugin.name];
    const notIn = items?.notIn?.[tool];
    const why = notIn?.nonClash ?? notIn?.reasons ?? [];
    const clashes = (items?.clashes ?? []).filter(clash => clash.tool === tool && clash.clash === 'shared');
    const ownClashes = (items?.clashes ?? []).filter(clash => clash.tool === tool && clash.clash === 'own');
    const yours = items?.yours?.[tool] ?? [];
    const inst = stateOf(entry, plugin.name, tool);
    const other = inst.state === 'installed' ? marketplaceVersionNote(inst.version, compareTo) : undefined;
    const withInfo = !box.held && !!box.line && !!box.off;
    const boxText = box.line ? (ownClashes.length ? `${box.line} Using the plugin’s copy keeps ${names[tool]}’s as a version.` : box.line) : status(tool, mark);
    const stateSpan = h('span.plugin-tool-state', { title: box.line ? (ownClashes.length ? boxText : box.off) : words }, boxText, !withInfo && other ? versionNote(other) : null);
    const state = why.length ? why.map(reason => h('span.plugin-tool-state.plugin-tool-why', {}, reason))
      : box.held && (yours.length || clashes.length) ? null
        : withInfo ? [h('span.plugin-tool-state-row', {}, stateSpan, infoMark(`pwhy-${marketIndex}-${plugin.name}-${tool}`, `${names[tool]}: ${box.line}`, box.off)), other ? h('span.plugin-tool-state', {}, versionNote(other)) : null]
          : stateSpan;
    // Uninstall… under the box uses the original boxOf result; its single open confirmation renders below the full tool grid
    // while a visually hidden slot keeps the trigger's height reserved so row 2 never shifts upward.
    const [uninstall, question] = uninstallControl(entry, plugin, tool, `puninstall-${marketIndex}-${plugin.name}-${tool}`, box);
    if (question) ask = question;
    const uninstallSlot = uninstall ?? (question ? h('span.plugin-uninstall.plugin-uninstall-slot', { 'aria-hidden': 'true' }, 'Uninstall…') : null);
    return h('div.plugin-tool', { 'data-tool': tool }, toolBox(view, entry, plugin, tool, marketIndex, compareTo),
      h('span.plugin-tool-text', {}, h('span.plugin-tool-name', {}, brandMark(tool, 14), names[tool]),
        state, clashLines(plugin, tool, clashes), yourLines(view, entry, plugin, tool, yours, marketIndex),
        // With no CLI, its plugin commands run through the copy its desktop app carries: said so, never as the CLI.
        view.via?.[tool] ? h('span.plugin-tool-state.plugin-tool-via', { title: `${names[tool]}’s command-line tool wasn’t found, so its plugin commands run through ${view.via[tool]}.` }, `Through ${view.via[tool]}`) : null,
        uninstallSlot));
  });
  return h('section.plugin-panel', { 'aria-label': 'Whole plugin' },
    h('div.plugin-panel-head', { 'data-info-block': true },
      h('span.plugin-panel-switch', {},
        suppressBoxes ? null : pluginSwitch(view, entry, plugin, `pswitch-page-${marketIndex}-${plugin.name}`),
        h('span.plugin-head-label', {},
          h('h3', {}, 'Whole plugin'),
          suppressBoxes ? null : infoMark('plugin-tools-info', 'Whole plugin', toolsCard))),
      updates.length ? updateButton(updates, `pupdate-${marketIndex}-${plugin.name}`) : null),
    note,
    // A plugin a bundled build doesn't include says why here, on the page, once for every tool.
    notIncluded ? h('p.plugin-panel-hint', { id: 'plugin-not-included' }, notIncluded) : null,
    waiting.length ? h('p.plugin-panel-hint', { id: 'plugin-parts-waiting' }, waitingWords(view, entry, plugin.name, waiting)) : null,
    // A plugin of instruction files alone: ticking a box would install files no tool reads.
    onlyIns ? h('p.plugin-panel-hint', { id: 'plugin-only-instructions' }, ONLY_INSTRUCTIONS) : null,
    suppressBoxes ? null : withToolCount(h('div.plugin-tool-rows', {}, toolRows), Math.max(1, view.tools.length)),
    ask);
}

/** Own-property lookup on a Library record, so item keys like `constructor` never grab Object.prototype properties. */
const ownItem = <T>(map: Record<string, T> | undefined, key: string | undefined): T | undefined =>
  map && key && Object.hasOwn(map, key) ? map[key] : undefined;

const placedAlone = (entry: { alone?: Partial<Record<HarnessId, readonly string[]>> } | undefined, tool: HarnessId, kind: ItemKind, key: string) =>
  aloneIn(entry?.alone, kind, key).includes(tool);

/** A plugin's nondeleted Library row still linked to this plugin (On or Off); else none. */
function linkedRow(entry: MarketplaceView, plugin: string, ref: Pick<PluginItemLine, 'kind' | 'key'>) {
  const kind = pageOfPart[ref.kind], row = rowByKey(kind, ref.key), item = app.home ? ownItem(kindSource(app.home, kind).library, ref.key) : undefined;
  const linked = !!row && !!item && !item.deleted && !!item.source && row.fromSource?.link === pluginLink(plugin, entry.name) && !row.fromSource.removed;
  return linked ? { kind, row, item } : undefined;
}

/** A plugin's item as the Library has it, its row and item, while it is still linked to this plugin and On; else none. */
function linkedOn(entry: MarketplaceView, plugin: string, ref: Pick<PluginItemLine, 'kind' | 'key'>) {
  const now = linkedRow(entry, plugin, ref);
  return now?.item.on ? now : undefined;
}

/** Tier-2 native standalone block: unconfirmed/conflicting whole install, unread plugin record, or switchProblem. */
function nativeWholeBlock(view: PluginsView, entry: MarketplaceView, plugin: string, tool: HarnessId): string | undefined {
  const st = stateOf(entry, plugin, tool), owed = entry.switches?.[plugin]?.tools[tool];
  if (st.state === 'not-known' || st.state === 'held') return st.reason;
  if (view.switchProblem) return view.switchProblem;
  if (!owed || owed.has === 'unknown' || app.home?.pluginRecordsUnread?.includes(tool)) return recordUnread(tool);
  return owed.has === 'whole' ? `${names[tool]} already has ${plugin} installed.` : undefined;
}

/** Static cell for a native tool's whole-plugin state on Skills, Agents and MCP rows: preserves held/not-known/unread first, never claims Plugin off, With plugin or Not installed without a known per-tool read, and qualifies title as whole-plugin state unless the tool holds the item. */
function wholeStaticCell(ctx: PageCtx, kind: ItemKind, part: FilePart, tool: HarnessId): HTMLElement {
  const { entry, plugin } = ctx, where = names[tool];
  const cell = (kindCell: string, word: string, why: string) =>
    h('span.skill-switch.item-cell-why', { title: why, 'aria-label': why, 'data-cell': kindCell, 'data-tool': tool, 'data-tool-label': where }, word);
  const raw = entry.states[plugin.name]?.[tool], st = stateOf(entry, plugin.name, tool), owed = entry.switches?.[plugin.name]?.tools[tool];
  if (st.state === 'held') return cell('held', '–', st.reason);
  if (st.state === 'not-known') return cell('not-known', '–', st.reason);
  const unread = !owed || owed.has === 'unknown' || !!app.home?.pluginRecordsUnread?.includes(tool);
  const hasCopy = kind !== 'mcp' && part.copies.some(copy => !copy.marketplace && copy.who === where);
  if (st.state === 'installed') {
    if (unread || st.ownSettings === 'unknown') return cell('not-known', '–', recordUnread(tool));
    if (st.off) {
      return cell('plugin-off', 'Plugin off', hasCopy
        ? `${where}: ${part.name} comes with the plugin, currently off in Whole plugin.`
        : `${where}: ${plugin.name} is installed and off in Whole plugin.`);
    }
    return cell('with-plugin', 'With plugin', !hasCopy
      ? `${where}: ${plugin.name} is installed in Whole plugin.`
      : kind === 'skill' ? `${where}: ${part.name} comes with the installed plugin; turn it on or off in Whole plugin.`
        : `${where}: ${part.name} loads with the installed plugin.`);
  }
  if (raw?.state === 'not-installed' && !unread) {
    return cell('not-installed', 'Not installed', `${where}: ${plugin.name} isn’t installed in Whole plugin.`);
  }
  return cell('not-known', '–', recordUnread(tool));
}

/** Confirmed fresh Plugins view and marketplace entry for `drawnHome` (the home that drew the control) and the open home; undefined on failed, null, superseded, or cross-home reads. */
async function freshPluginsEntry(source: string, drawnHome: string) {
  const read = await readPlugins(false, app.home?.readId);
  const view = market.view, openHome = app.home?.home;
  if (read !== 'ready' || !view || !drawnHome || openHome !== drawnHome || view.home !== drawnHome) return undefined;
  const entry = view.marketplaces.find(each => each.source === source);
  return entry ? { view, entry } : undefined;
}

/** Verified owned standalone native row (whole absent, no Tier-2 block, exact `alone[tool]`, nondeleted linked Library row) with its `toolSwitch` cell. */
function ownedStandalone(view: PluginsView, entry: MarketplaceView, plugin: string, ref: Pick<PluginItemLine, 'kind' | 'key'>, tool: HarnessId) {
  if (!takesPlugins(tool) || installed(entry, plugin, tool) || nativeWholeBlock(view, entry, plugin, tool)) return undefined;
  if (!placedAlone(entry.switches?.[plugin]?.entry, tool, ref.kind, ref.key)) return undefined;
  const now = linkedRow(entry, plugin, ref);
  if (!now) return undefined;
  const row = now.row.aloneIn?.includes(tool) ? now.row : { ...now.row, aloneIn: [...(now.row.aloneIn ?? []), tool] };
  return { ...now, row, cell: holds(tool, ref.kind) ? toolSwitch(row, now.item, tool) : 'kind' as const };
}

/** Verified structured direct local-copy clash for an owned standalone native item (On elsewhere, kept out here, direct copy in this tool). */
const hasNativeOwnClash = (entry: MarketplaceView, plugin: string, tool: HarnessId, ref: Pick<PluginItemLine, 'kind' | 'key'>, row: ItemRow, item: LibraryItem) =>
  hasOwnClash(entry, plugin, tool, ref) && harnessIs(row, item, tool) === 'own-copy' && !row.anotherWay?.[tool] && !row.unseen?.[tool]
  && row.hashes?.[tool] !== undefined && item.applied[tool] === undefined;

/**
 * What stands in each of `tools`' place for a linked item line (on unified Skills/Agents/MCP rows or fallback Its items): where
 * the line is linked to the plugin and On, the Library's rule (libraryrow.ts toolSwitch), or `kind` in a tool that holds none of
 * its kind; none on any other line. Read by unifiedItemCell/itemsSection and again by stillLinked before a click acts.
 */
function itemCells(entry: MarketplaceView, plugin: string, line: PluginItemLine, tools: HarnessId[]): (ToolSwitch | 'kind')[] | undefined {
  const now = (line.state === 'linked' || line.state === 'update') && line.on !== false ? linkedOn(entry, plugin, line) : undefined;
  return now && tools.map(tool => (holds(tool, line.kind) ? toolSwitch(now.row, now.item, tool) : 'kind'));
}

/** Falls back focus to `fallbackId` (or nearest surviving page control) when a refused switch disappears after reread. */
const restoreFallback = (switchId?: string, fallbackId?: string) => {
  if (!switchId || document.getElementById(switchId)) return;
  const next = [fallbackId, 'plugin-items-info', 'plugin-back'].find((id): id is string => !!id && !!document.getElementById(id));
  if (next) focusWhenDone(next);
};

/**
 * What a click on an item's switch or Use the plugin's (both matrix.ts flipInHarness) must find still so once the plugins are read
 * again: confirmed successful Plugins read for the home that drew the control, plus the item linked and On with its switch (or verified
 * own-copy clash) in that tool. Restores focus to `fallbackId` if the switch disappeared on refusal.
 */
async function stillLinked(drawnHome: string, entry: MarketplaceView, plugin: string, ref: Pick<PluginItemLine, 'kind' | 'key'>, tool: HarnessId,
  { clash = false, switchId, fallbackId }: { clash?: boolean; switchId?: string; fallbackId?: string } = {}) {
  const fresh = await freshPluginsEntry(entry.source, drawnHome);
  let ok = false;
  if (fresh) {
    if (takesPlugins(tool)) {
      const owned = ownedStandalone(fresh.view, fresh.entry, plugin, ref, tool);
      ok = !!owned && owned.item.on && (clash ? owned.cell === 'own-copy' && hasNativeOwnClash(fresh.entry, plugin, tool, ref, owned.row, owned.item) : owned.cell === 'switch');
    } else {
      const items = fresh.entry.items?.[plugin];
      if (clash) ok = !!linkedOn(fresh.entry, plugin, ref) && hasOwnClash(fresh.entry, plugin, tool, ref);
      else {
        const line = items?.lines.find(each => each.kind === ref.kind && each.key === ref.key);
        ok = !!line && itemCells(fresh.entry, plugin, line, [tool])?.[0] === 'switch';
      }
    }
  }
  if (!ok) restoreFallback(switchId, fallbackId);
  return ok;
}

/** Use the plugin's over his own copy says the plugin-page "put in" sentence, noting his copy kept as a version when written over. */
const historySaid = (kind: 'skills' | 'agents' | 'mcp', key: string, name: string, tool: HarnessId): Click['said'] => (notIn, _wrote, recorded) => {
  const same = recorded?.filter(each => { const hit = libraryEntry(each); return hit?.kind === kind && hit.key === key; }) ?? [];
  const recordedEvent = same.find(each => each.kind === 'on') ?? same[0], failed = notIn.includes(tool);
  if (failed) return libraryPages[kind].say.said.inHarness(name, tool, false, true, true);
  const took = recordedEvent?.tookFrom?.some(copy => copy.tool === tool && recordedEvent.losers.some(loser => loser.tool === tool));
  return `${name}: put in ${names[tool]}.${took ? ` ${names[tool]}’s own copy is kept as a version.` : ''}`;
};

const cantChange = (view: PluginsView, kind: 'skills' | 'agents' | 'mcp') =>
  acting() || (!view.canWrite ? view.reason ?? true : app.home ? whyKindReadOnly(app.home, kind) ?? false : true);

/** Shared-folder clashes under a tool's box (`PluginItemsView clashes`), in their Library sentence. */
const clashLines = (plugin: PluginView, tool: HarnessId, shared: PluginItemClash[]) => (shared.length ? notInWhy(tool, plugin.name, shared.map(clash => ({ name: clash.name, kind: clash.kind, out: 'shared' as const })))
  .map(line => h('span.plugin-tool-state.plugin-tool-why', {}, line)) : []);

/**
 * Each name of his under a tool's box (pluginstatus.ts yourSaid), with Use the plugin's under it where its take can land there
 * (pluginstate.ts usePlugins), then once what that keeps.
 */
function yourLines(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, yours: YourName[], marketIndex: number) {
  const offered = (name: YourName) => !name.same && !name.held, title = (name: YourName) => `Put the plugin’s ${name.name} in ${names[tool]} in place of yours. Undo gives yours back.`;
  const use = (name: YourName) => button({ size: 'small', label: `Use the plugin’s ${name.name}`, id: `ptake-${marketIndex}-${plugin.name}-${tool}-${name.kind}-${name.key}`,
    disabled: acting() || !view.canWrite, attrs: { title: title(name) }, onclick: () => void usePlugins(entry, plugin.name, tool, name) });
  return [...yours.map(name => h('span.plugin-tool-state.plugin-tool-why.plugin-tool-yours', {}, yourSaid(name, tool), offered(name) ? use(name) : null)),
    yours.some(offered) ? h('span.plugin-tool-state.plugin-tool-why', {}, 'Using the plugin’s keeps yours as a version, and your other tools keep their copies.') : null];
}

/** A plugin's page as a file panel's place (filepanel.ts pagePlace): each linked or deleted row opens its Library copy under its row. */
const pluginFiles = pagePlace('plugins');
/** Maps a unified row's Library file-panel id to its offered-file toggle key, so opening one closes the other on the same row. */
const openedForFileId = new Map<string, string>();
pluginFiles.opening = id => { const openKey = openedForFileId.get(id); if (openKey) market.opened.delete(openKey); };

const isLinkedLine = (line: PluginItemLine) => line.state !== 'new' && line.state !== 'not-brought' && line.state !== 'deleted';
/** Unified and fallback rows show live Library navigation and [file] controls only once the item is placed or acted on (never on fresh Put-only siblings). */
const showLibraryActions = (line: PluginItemLine) => isLinkedLine(line) && line.stagedByPutOnly !== true;
const hasOwnClash = (entry: MarketplaceView, plugin: string, tool: HarnessId, ref: Pick<PluginItemLine, 'kind' | 'key'>) =>
  !!entry.items?.[plugin]?.clashes?.some(clash => clash.clash === 'own' && clash.tool === tool && clash.kind === ref.kind && clash.key === ref.key);

/**
 * State sentence for one PluginItemLine (used in both unified rows and the compact fallback Its items section). A line waiting
 * for the plugin's Update says what Update does, but where the page's own Update stands beside it (`updateBeside`: groupColumns).
 */
function itemLineState(line: PluginItemLine, cells: (ToolSwitch | 'kind')[] | undefined, tools: HarnessId[], updateBeside = false): string {
  const out = cells ? [] : tools.filter(tool => holds(tool, line.kind) && line.except?.includes(tool)).map(tool => names[tool]);
  // A plugin's item is kept out of each tool a placement never put it in too (library.ts LibraryItem except): not in it.
  const where = line.on === false ? 'Off' : out.length ? `Not in ${andList(out)}` : '';
  const said = {
    linked: where, update: 'An update is ready', going: 'No longer in the plugin',
    new: 'New in the plugin', removed: 'Removed by the plugin’s update, so it is off. Turning it on keeps it as yours',
    deleted: 'Deleted here: tick to bring it back', 'not-brought': `Not brought in: ${line.why ?? ''}`,
    alike: 'Yours, the same as the plugin’s: its switch leaves yours as it is',
  }[line.state];
  const does = updateBeside ? undefined : (UPDATE_DOES as Partial<Record<PluginItemLine['state'], string>>)[line.state];
  return [does ? `${said}: ${does}` : said, line.state === 'update' ? where : ''].filter(Boolean).join(' · ');
}
/** What the plugin's Update does to a line waiting for it (itemLineState), which the page's own Update beside it can carry out. */
const UPDATE_DOES = { update: 'Update brings it in', new: 'Update brings it in', going: 'Update turns it off' };

/** Library file mark for a linked or deleted item, labelled distinctly from the plugin's own file preview on unified rows. */
function libraryMark(line: PluginItemLine, unified: boolean): FileMark | undefined {
  const mark = showLibraryActions(line) ? itemFile(pluginFiles, pageOfPart[line.kind], line.key)
    : line.state === 'deleted' ? keptFile(pluginFiles, pageOfPart[line.kind], line.key) : undefined;
  if (mark && unified) {
    const kept = line.state === 'deleted';
    mark.mark.title = kept ? 'Open the last version kept in Central Knot' : 'Open Central Knot’s Library copy';
    mark.mark.setAttribute('aria-label', kept ? `Open last kept Library copy: ${line.name}` : `Open Library copy: ${line.name}`);
    mark.mark.append(h('span.plugin-file-btn-label', {}, 'Library copy'));
  }
  return mark;
}

/** Candidate Library key for one FilePart matching atlink.ts & pluginlibrary.ts when offeredItems is absent or for installed-only copies. */
function partCandidateKey(kind: ItemKind, part: FilePart, pluginName: string): string {
  if (kind === 'mcp') return itemKey(part.name);
  const leaf = part.key === '.' ? pluginName : part.key.split('/').at(-1)!;
  return itemKey(kind === 'agent' ? nameOfFile(leaf) : leaf);
}

interface PageCtx {
  view: PluginsView;
  entry: MarketplaceView;
  plugin: PluginView;
  detail?: PluginDetail;
  marketIndex: number;
  compareTo?: string;
  /** What Update runs (pluginparts.ts updateOps; none where the home can't be written): Your tools' head and each waiting item's row. */
  updates: PluginOp[];
}

interface MatchedPart { part: FilePart; offered?: OfferedPart; key?: string; isOffered: boolean; uniqueOffer: boolean; line?: PluginItemLine; file?: FileMark }

/** Matches one group's FileParts against authoritative offeredItems and PluginItemLines (each line consumed at most once; ambiguous duplicate keys stay unmatched for fallback). */
function matchGroup(kind: ItemKind, parts: FilePart[], detail: PluginDetail, pluginName: string, lines: PluginItemLine[], consumed: Set<PluginItemLine>, owner: string, fileKind: 'skills' | 'agents' | 'mcp'): Map<FilePart, MatchedPart> {
  const byPath = new Map((detail.offeredItems ?? []).filter(each => each.kind === kind).map(each => [each.path, each]));
  const hasAuth = detail.offered && detail.offeredItems !== undefined;
  const rows = parts.map(part => {
    const isOffered = detail.offered && part.copies.some(copy => copy.marketplace), offered = isOffered ? byPath.get(part.key) : undefined;
    const nonAgentDoc = isOffered && hasAuth && !offered;
    return { part, offered, isOffered, uniqueOffer: false, nonAgentDoc, rawKey: offered ? offered.key : partCandidateKey(kind, part, pluginName), line: undefined as PluginItemLine | undefined, key: undefined as string | undefined, file: undefined as FileMark | undefined };
  });
  const count = (keys: (string | undefined)[]) => keys.reduce((map, k) => (k ? map.set(k, (map.get(k) ?? 0) + 1) : map), new Map<string, number>());
  const valid = rows.filter(row => !row.nonAgentDoc);
  const authCounts = count(rows.map(row => row.offered?.key));
  for (const row of rows) row.uniqueOffer = !!row.offered && !row.offered.unreadable && authCounts.get(row.offered.key) === 1;
  for (const line of lines.filter(each => each.kind === kind)) {
    const authAll = rows.filter(row => row.offered?.key === line.key), authFree = authAll.filter(row => !row.line && !row.offered!.unreadable);
    const fallback = !authAll.length ? valid.filter(row => !row.line && row.rawKey === line.key && (!hasAuth || !row.isOffered)) : [];
    const hit = authFree.length === 1 ? authFree[0] : authAll.length === 1 && !authAll[0]!.line ? authAll[0] : fallback.length === 1 ? fallback[0] : undefined;
    if (!hit) continue;
    hit.line = line; hit.key = line.key; consumed.add(line);
    hit.file = libraryMark(line, true);
    if (hit.file) openedForFileId.set(hit.file.mark.id.slice(5), `${owner}\u0000${fileKind}\u0000${hit.part.key}`);
  }
  for (const row of rows) {
    // Only authoritative offeredItems grant keys for unlinked pre-install placement (no speculative guessed-key fallback).
    if (!row.line && row.offered && authCounts.get(row.offered.key) === 1) row.key = row.offered.key;
  }
  return new Map(rows.map(row => [row.part, row]));
}

/** Consequence sentence on an item's row wherever Use the plugin's copy is rendered, so it stays visible even when Whole plugin has no clash line. */
function ownClashNote(ctx: PageCtx, line: PluginItemLine, tools: HarnessId[], unified = false): string {
  const { view, entry, plugin } = ctx;
  const hit = tools.filter(tool => {
    if (!holds(tool, line.kind)) return false;
    if (takesPlugins(tool)) {
      if (unified && (line.kind === 'mcp' || (line.kind === 'agent' && tool !== 'codex-cli') || ['held', 'not-known'].includes(stateOf(entry, plugin.name, tool).state))) return false;
      const owned = ownedStandalone(view, entry, plugin.name, line, tool);
      return !!owned && owned.item.on && owned.cell === 'own-copy' && hasNativeOwnClash(entry, plugin.name, tool, line, owned.row, owned.item);
    }
    return itemCells(entry, plugin.name, line, [tool])?.[0] === 'own-copy' && hasOwnClash(entry, plugin.name, tool, line);
  });
  return hit.length ? `Using the plugin’s copy keeps ${andList(hit.map(tool => `${names[tool]}’s`))} as a version.` : '';
}

/** One linked item's switch, Use the plugin's clash action, or quiet reason cell (shared by unified rows and the compact fallback). */
function linkedCell(ctx: PageCtx, line: PluginItemLine, tool: HarnessId, cell: ToolSwitch | 'kind') {
  return cell === 'switch' ? itemSwitch(ctx.view, ctx.entry, ctx.plugin.name, line, tool, ctx.marketIndex)
    : cell === 'own-copy' && hasOwnClash(ctx.entry, ctx.plugin.name, tool, line) ? useOverOwnCopy(ctx.view, ctx.entry, ctx.plugin.name, line, tool, ctx.marketIndex)
    : cellWhy(line, tool, cell, cell === 'another-way' ? linkedOn(ctx.entry, ctx.plugin.name, line)?.row : undefined);
}

type ResidualRow = { line: PluginItemLine; hasCells: boolean; itemCells?: (ToolSwitch | 'kind')[]; file?: FileMark };

/**
 * Compact fallback Its items section: rendered ONLY when detail is loading/unavailable, items.problem exists,
 * or residual lines (removed, unmatched deleted, ambiguous keys, or offline owned native items) were not represented in unified rows.
 */
function itemsSection(ctx: PageCtx, residual: ResidualRow[], tools: HarnessId[], open: { mark: FileMark; panel: HTMLElement } | undefined, hasUnified: boolean) {
  const { entry, plugin } = ctx;
  const items = entry.items?.[plugin.name], itemTools = tools.filter(tool => !takesPlugins(tool));
  if (!items || !tools.length || (!items.problem && !residual.length)) return null;
  const card = hasUnified
    ? 'Other items Central Knot keeps for this plugin that aren’t listed in its files below.'
    : 'Central Knot’s copies of the plugin’s skills, agents and MCP servers, turned on one by one in tools that take no plugins. The plugin’s own files are listed below.';
  const quiet = (tool: HarnessId, why: string) =>
    h('span.skill-switch.item-cell-why', { title: why, 'aria-label': why, 'data-cell': 'none', 'data-tool': tool, 'data-tool-label': names[tool] }, '–');
  return h('section.plugin-section.plugin-items-section', { 'aria-label': 'Its items' },
    h('div.plugin-section-head', { 'data-info-block': true },
      h('span.plugin-head-label', {}, h('h3', {}, 'Its items'), infoMark('plugin-items-info', 'Its items', card))),
    items.problem ? h('p.plugin-muted', {}, `${items.problem} Its items stay as they are.`) : null,
    residual.some(row => row.hasCells) ? switchHeads(tools) : null,
    residual.length ? h('ul.plugin-outcome-list.plugin-items-list', {}, residual.flatMap(({ line, hasCells, itemCells: cells, file }) => {
      const panel = open && open.mark === file ? open.panel : null, fallback = file?.mark.id ?? 'plugin-items-info';
      return [h(`li.plugin-outcome-row${hasCells ? '.with-end' : ''}${panel ? '.file-anchored' : ''}`, { 'data-key': `${line.kind}:${line.key}` },
        h('span.plugin-items-name', {}, `${partWords[line.kind][0]} `, showLibraryActions(line)
          ? h('button.inline-link.plugin-part-link', { type: 'button', title: `Open ${line.name} in the Library`, onclick: () => openKind(pageOfPart[line.kind], { key: line.key }) }, h('code.plugin-name', {}, line.name))
          : h('code.plugin-name', {}, line.name), file?.mark),
        h('span.plugin-outcome-what', {}, [itemLineState(line, cells, itemTools), ownClashNote(ctx, line, tools)].filter(Boolean).join(' · ')),
        hasCells ? h('span.skill-switches', {}, tools.map(tool => (takesPlugins(tool)
          ? ownedNativeCell(ctx, line, tool, fallback) ?? quiet(tool, `${names[tool]} doesn’t hold ${line.name} alone.`)
          : cells ? linkedCell(ctx, line, tool, cells[itemTools.indexOf(tool)]!) : quiet(tool, `${names[tool]} can’t take ${line.name}.`)))) : null),
        panel ? h('li.plugin-item-file', {}, panel) : null];
    })) : null);
}

/** An item's switch in a tool that takes items one by one, on unless kept out as the home its click (matrix.ts flipInHarness) reads has it; where its copy isn't
 * as the switch says (waits for sync, deleted by hand, unseen), a mark beside it and its label give the Library row's line (libraryrow.ts harnessLine). */
function itemSwitch(view: PluginsView, entry: MarketplaceView, plugin: string, line: PluginItemLine, tool: HarnessId, marketIndex: number, fallbackId?: string) {
  const where = names[tool], kind = pageOfPart[line.kind], now = linkedOn(entry, plugin, line), drawn = now && switchDrawn(now.row, now.item, tool);
  const drawnHome = app.home?.home === view.home ? view.home : '';
  const on = drawn ? !drawn.out : !line.except?.includes(tool);
  const more = now && drawn && !['current', 'kept-out', 'none'].includes(drawn.is) ? libraryPages[kind].say.harnessLine(now.row, now.item, tool, where) : '';
  const label = `${line.name} in ${where}: ${on ? 'on' : 'off'}. ${more ? `${more} ` : ''}${inHarnessDoes(where, !on, libraryPages[kind].words.copy, true)}`;
  const id = `pitem-${marketIndex}-${plugin}-${tool}-${line.kind}-${line.key}`;
  const flipHere = now && drawn && !cantChange(view, kind) ? { kind, changes: [rowClicks.inHarness(now.row, now.item, tool, !drawn.out)] } : undefined;
  return h('span.skill-switch', { 'data-state': on ? 'on' : 'off', 'data-tool': tool, 'data-tool-label': where, title: more || undefined },
    switchToggle({ on, label, disabled: cantChange(view, kind) || !drawn, id, attrs: flipHere ? endsOnHover(label, () => [flipHere]) : undefined,
      onchange: () => drawn && flipInHarness(kind, line.key, line.name, tool, drawn, {
        still: () => stillLinked(drawnHome, entry, plugin, line, tool, { switchId: id, fallbackId }),
        // Passing said also sets undoSentence (matrix.ts flipInHarness), so this switch’s Undo announces History’s sentence.
        said: notIn => (notIn.includes(tool) ? libraryPages[kind].say.said.inHarness(line.name, tool, !drawn.out, true, true)
          : `${line.name}: ${drawn.out ? 'put in' : 'taken out of'} ${where}.`),
      }) }),
    more ? icon('circle-alert', 13, 'skill-switch-lock') : null);
}

/** Short reason for an item cell where the tool has it another way; full wording stays in the cell's title. */
function anotherWayWord(row: Pick<LibraryFacts, 'takeOver' | 'anotherWay' | 'readsFrom'> | undefined, tool: HarnessId): string {
  const take = row?.takeOver?.[tool]?.kind, way = row?.anotherWay?.[tool];
  const from = row?.readsFrom?.[tool] ?? (Object.keys(names) as HarnessId[]).find(each => each !== tool && way?.includes(`${names[each]}’s`));
  return from ? `Via ${names[from]}` : take === 'shared' || way?.includes('.agents/skills') ? 'Shared copy'
    : take === 'link' || way?.includes('through a link') ? 'Via link' : TOOL_STATE_WORDS['another-way'];
}

/** Where an item's line has no switch in a tool (itemCells): the tool's own state, "No <kind>" ("No agents") where it takes none of that kind, or a dash; why on hover. */
function cellWhy(line: PluginItemLine, tool: HarnessId, cell: Exclude<ToolSwitch, 'switch'> | 'kind', row?: ItemRow) {
  const where = names[tool], why = { 'own-copy': `${where} has its own copy of ${line.name}, which stays as it is.`, 'switched-off': `${where}’s own settings keep ${line.name} off.`,
    'another-way': row?.anotherWay?.[tool] ?? `${where} has ${line.name} another way.`, kind: `${where} takes no ${partWords[line.kind][1]}.`, cannot: `${where} can’t take ${line.name}.`, none: `${line.name} isn’t in Central Knot.` }[cell];
  const word = cell === 'switched-off' ? `Off in ${where}’s settings` : cell === 'another-way' ? anotherWayWord(row, tool)
    : cell === 'own-copy' ? TOOL_STATE_WORDS[cell] : cell === 'kind' ? `No ${partWords[line.kind][1]}` : '–';
  return h('span.skill-switch.item-cell-why', { title: why, 'aria-label': why, 'data-cell': cell, 'data-tool': tool, 'data-tool-label': where }, word);
}

/** His own copy in a tool, said once, on its item's row: Use the plugin's (matrix.ts flipInHarness while that clash stands: stillLinked), with History's sentence. */
function useOverOwnCopy(view: PluginsView, entry: MarketplaceView, plugin: string, line: PluginItemLine, tool: HarnessId, marketIndex: number, fallbackId?: string) {
  const kind = pageOfPart[line.kind], where = names[tool], now = linkedOn(entry, plugin, line), drawn = now && switchDrawn(now.row, now.item, tool);
  const drawnHome = app.home?.home === view.home ? view.home : '';
  const id = `pclash-${marketIndex}-${plugin}-${tool}-${line.kind}-${line.key}`;
  const title = `Replaces ${where}’s ${line.name}; ${where}’s copy is kept as a version, and Undo puts it back.`;
  return h('span.skill-switch', { 'data-tool': tool, 'data-tool-label': where }, button({ variant: 'link', size: 'micro', label: 'Use the plugin’s copy', id, disabled: cantChange(view, kind) || !drawn,
    attrs: { title, 'aria-label': `Use the plugin’s copy of ${line.name} in ${where}`, 'aria-description': title },
    onclick: () => drawn && flipInHarness(kind, line.key, line.name, tool, drawn, { still: () => stillLinked(drawnHome, entry, plugin, line, tool, { clash: true, switchId: id, fallbackId }), said: historySaid(kind, line.key, line.name, tool) }) }));
}

/** Reason a globally-Off owned standalone native row cannot silently re-enable (unseen/unread, another way, or local own copy). */
function aloneOffBlock(row: ItemRow, item: LibraryItem, tool: HarnessId, kind: ItemKind, name: string) {
  const where = names[tool], pageKind = pageOfPart[kind], is = harnessIs(row, item, tool);
  if (is === 'unseen' || app.home?.[pageKind]?.unread?.includes(tool)) {
    return { cell: 'cannot', word: '–', why: row.unseen?.[tool] ?? `${where}’s ${partWords[kind][1]} couldn’t be read just now.` };
  }
  if (row.anotherWay?.[tool]) return { cell: 'another-way', word: anotherWayWord(row, tool), why: row.anotherWay[tool]! };
  if (is === 'own-copy' || loadsFrom(row, item, tool) === 'elsewhere' || (row.hashes?.[tool] !== undefined && item.applied[tool] === undefined)) {
    return { cell: 'own-copy', word: TOOL_STATE_WORDS['own-copy'], why: `${where} has its own copy of ${name}, which stays as it is.` };
  }
  return undefined;
}

/** Globally-Off owned standalone native item: re-verifies drawn home, ownership, absent whole install, Off state and eligibility after a confirmed fresh read, then applies Library `rowClicks.onOnly`. */
function turnAloneOn(drawnHome: string, entry: MarketplaceView, plugin: string, line: PluginItemLine, tool: HarnessId, switchId: string, fallbackId: string) {
  const kind = pageOfPart[line.kind];
  void applyClick(async () => {
    setHome(await window.centralKnot.look());
    const fresh = await freshPluginsEntry(entry.source, drawnHome);
    const owned = fresh && ownedStandalone(fresh.view, fresh.entry, plugin, line, tool);
    const ok = !!owned && !owned.item.on && !!app.home?.[kind].tools.includes(tool)
      && owned.cell === 'switch' && !aloneOffBlock(owned.row, owned.item, tool, line.kind, line.name);
    if (!ok) {
      restoreFallback(switchId, fallbackId);
      return { page: app.page, item: line.name, warn: true, band: true, refused: true, text: `${line.name} changed since the page was read. Nothing was changed.` };
    }
    const said: Click['said'] = notIn => {
      if (!notIn.includes(tool)) return `${line.name}: put in ${names[tool]}.`;
      const after = rowByKey(kind, line.key), afterItem = after && app.home ? ownItem(kindSource(app.home, kind).library, line.key) : undefined;
      return libraryPages[kind].say.said.onOnly(line.name, tool, true, after, app.home?.[kind].tools ?? [], afterItem);
    };
    return { kind, items: [line.name], rows: [{ kind, key: line.key }], changes: [rowClicks.onOnly(owned.row, owned.item, tool)],
      focus: () => [switchId, fallbackId, 'plugin-items-info', 'plugin-back'].find(id => !!document.getElementById(id)) ?? fallbackId, said };
  });
}

/** Live Library control for a verified owned standalone native row (On switch, verified own-copy clash, or globally-Off onOnly switch); undefined when not owned. */
function ownedNativeCell(ctx: PageCtx, line: PluginItemLine, tool: HarnessId, fallbackId: string): HTMLElement | undefined {
  const { view, entry, plugin, marketIndex } = ctx, owned = ownedStandalone(view, entry, plugin.name, line, tool);
  if (!owned) return undefined;
  const where = names[tool], pageKind = pageOfPart[line.kind];
  if (owned.item.on) {
    if (owned.cell === 'switch') return itemSwitch(view, entry, plugin.name, line, tool, marketIndex, fallbackId);
    if (owned.cell === 'own-copy' && hasNativeOwnClash(entry, plugin.name, tool, line, owned.row, owned.item)) {
      return useOverOwnCopy(view, entry, plugin.name, line, tool, marketIndex, fallbackId);
    }
    return cellWhy(line, tool, owned.cell, owned.cell === 'another-way' ? owned.row : undefined);
  }
  if (owned.cell !== 'switch') return cellWhy(line, tool, owned.cell, owned.cell === 'another-way' ? owned.row : undefined);
  const blocked = aloneOffBlock(owned.row, owned.item, tool, line.kind, line.name);
  if (blocked) return h('span.skill-switch.item-cell-why', { title: blocked.why, 'aria-label': blocked.why, 'data-cell': blocked.cell, 'data-tool': tool, 'data-tool-label': where }, blocked.word);
  const drawnHome = app.home?.home === view.home ? view.home : '';
  const id = `pitem-${marketIndex}-${plugin.name}-${tool}-${line.kind}-${line.key}`;
  const offReason = cantChange(view, pageKind), disabled = !!offReason || pluginBusy(entry.source, plugin.name);
  const onHere = !disabled ? { kind: pageKind, changes: [rowClicks.onOnly(owned.row, owned.item, tool)] } : undefined;
  const label = `${line.name} in ${where}: off. ${typeof offReason === 'string' ? offReason : `Click to turn it on in ${where} only.`}`;
  return h('span.skill-switch', { 'data-state': 'off', 'data-tool': tool, 'data-tool-label': where },
    switchToggle({ on: false, label, disabled, id, attrs: onHere ? endsOnHover(label, () => [onHere]) : undefined,
      onchange: () => { if (!disabled) turnAloneOn(drawnHome, entry, plugin.name, line, tool, id, fallbackId); } }));
}

/** One standalone tool cell on a unified part row (item-only tools, plus uninstalled Claude/Copilot/Codex skills and Codex agents): live Library route first where owned, else 1-click placement or quiet refusal state. */
function unifiedItemCell(ctx: PageCtx, kind: ItemKind, match: MatchedPart, tool: HarnessId, toggleId: string, canOffer: boolean, currentDetail: boolean): HTMLElement {
  const { view, entry, plugin, marketIndex, compareTo } = ctx, { part, offered, isOffered, uniqueOffer, line } = match;
  const where = names[tool], pageKind = pageOfPart[kind];
  const quiet = (cell: string, word: string, why: string) =>
    h('span.skill-switch.item-cell-why', { title: why, 'aria-label': why, 'data-cell': cell, 'data-tool': tool, 'data-tool-label': where }, word);
  if (takesPlugins(tool)) {
    if (installed(entry, plugin.name, tool)) return quiet('cannot', '–', `${where} already has ${plugin.name} installed.`);
    const wholeBlock = nativeWholeBlock(view, entry, plugin.name, tool);
    if (wholeBlock) return quiet('cannot', '–', wholeBlock);
    const live = line && ownedNativeCell(ctx, line, tool, toggleId);
    if (live) return live;
  } else {
    const cells = line && itemCells(entry, plugin.name, line, [tool]);
    if (cells) return linkedCell(ctx, line!, tool, cells[0]!);
  }
  if (line && ['deleted', 'going', 'not-brought', 'alike'].includes(line.state)) {
    return quiet('none', '–', itemLineState(line, undefined, [tool]) || `${where} can’t take ${part.name}.`);
  }
  if (takesPlugins(tool) && (!isOffered || !canOffer || !offered)) return wholeStaticCell(ctx, kind, part, tool);
  const box = boxOf(view, entry, plugin.name, tool, markOf(view, entry, plugin, tool, compareTo));
  const offerKey = uniqueOffer ? offered!.key : undefined;
  const kindView = app.home?.[pageKind], facts = offerKey ? kindView?.items.find(each => each.key === offerKey) : undefined, libItem = ownItem(kindView?.library, offerKey);
  const link = pluginLink(plugin.name, entry.name), curVer = libItem ? libItem.versions[currentIndex(libItem)] : undefined;
  // Matches library.ts linkedTo: linked to this plugin now (`this`), or its current version came from this plugin and wasn't changed since (`once`, e.g. after pre-install Undo).
  const mine = !!libItem && !libItem.deleted && ((!!facts?.fromSource && !facts.fromSource.removed && facts.fromSource.link === link)
    || (!facts?.fromSource && curVer?.from?.how === 'source' && curVer.from.link === link));
  // Require positive authoritative eligibility (a unique readable OfferedPart) before offering pre-install placement.
  const cantOffer = !isOffered || !canOffer ? `${where} can’t take ${part.name} right now.`
    : !offered ? `${where} can’t take ${part.name}.`
    : offered.unreadable ? `${where} can’t take ${part.name}: ${offered.unreadable}.`
    : !uniqueOffer ? `${where} can’t take ${part.name}.`
    : offered.cannot?.[tool];
  const boxBlocked = !box.installOnly && (box.held || (box.off && view.canWrite));
  const pluginOnlyHold = takesPlugins(tool) && mine && !!facts?.cannot?.[tool]?.startsWith(`${where} gets it only with the plugin ${plugin.name}, `);
  const cantHere = cantOffer ?? (!holds(tool, kind) || !offerKey || !offerKey.trim() || offerKey.length > 300 ? `${where} can’t take ${part.name}.`
    : boxBlocked ? box.off ?? `${where} can’t take ${part.name}.`
    : !kindView || kindView.unread?.includes(tool) ? (kindView ? `${where}’s ${partWords[kind][1]} couldn’t be read just now.` : 'Reading…')
    : libItem && !libItem.deleted && !mine && !!facts?.fromSource && !facts.fromSource.removed ? `Another source has ${part.name} here.`
    : facts?.unseen?.[tool] ?? (pluginOnlyHold ? undefined : facts?.cannot?.[tool]));
  if (cantHere) return quiet('cannot', '–', cantHere);
  if ((libItem && !libItem.deleted && !mine) || (facts?.copies[tool] && libItem?.applied[tool] === undefined)) {
    return quiet('own-copy', TOOL_STATE_WORDS['own-copy'], libItem && !libItem.deleted && !mine
      ? `You keep your own ${partWords[kind][0]} named ${part.name}, not the plugin’s.` : `${where} has its own copy of ${part.name}, which stays as it is.`);
  }
  if (facts?.anotherWay?.[tool]) return quiet('another-way', anotherWayWord(facts, tool), facts.anotherWay[tool]!);
  if (facts?.switchedOff?.includes(tool)) return quiet('switched-off', `Off in ${where}’s settings`, `${where}’s own settings keep ${part.name} off.`);
  const id = `pitem-${marketIndex}-${plugin.name}-${tool}-${kind}-${offerKey}`, displayName = offered?.name ?? line?.name ?? part.name;
  // Gate fresh unowned placement on a completed current detail read so a stale `market.previous` offer can never fire while re-reading,
  // keeping the control disabled in place so focus restoration (`waitingFocus`) still lands once the fresh detail arrives.
  const offReason = cantChange(view, pageKind) || (!currentDetail ? 'Reading…' : false), disabled = !!offReason || pluginBusy(entry.source, plugin.name);
  const action = line?.state === 'linked' || line?.state === 'update'
    ? `Click to turn ${displayName} on in ${where}; Undo puts it back.` : `Click to put ${displayName} in ${where}; Undo takes it out again.`;
  return h('span.skill-switch', { 'data-state': 'off', 'data-tool': tool, 'data-tool-label': where },
    switchToggle({ on: false, label: `${displayName} in ${where}: off. ${typeof offReason === 'string' ? offReason : action}`, disabled, id,
      onchange: () => { if (!disabled) turnPlugin(entry, plugin.name, 'let-in', tool, undefined, { kind, key: offerKey!, name: displayName, switchId: id, fallbackId: toggleId }); } }));
}

/** The tools' marks over a list's columns of switches (full name in wide slots, stacked short name in compact detail slots). */
const switchHeads = (tools: HarnessId[]) => h('div.skill-switch-cols', { 'aria-hidden': 'true' }, h('span.skill-switches', {}, tools.map(tool =>
  h('span.skill-switch-head', { title: names[tool] },
    h('span.skill-switch-tool', {}, brandMark(tool, 14), h('span.skill-switch-full', {}, names[tool]), h('span.skill-switch-short', {}, shortNames[tool]))))));

/**
 * One group of named parts, each description held to two lines. Once laid out, a description that was cut gets a "Show
 * more" button (see markClamped); one that fits has none.
 */
const partList = (owner: string, parts: { name: string; text: string; mono?: boolean; key?: string; source?: HookSourceRef; sourceId?: string; title?: string; plain?: boolean }[]) => h('ul.plugin-parts', {}, parts.map(part => {
  // What is opened is kept by the part's name, or by its `key` where rows share a name (two commands of one hook event).
  const key = `${owner}\u0000${part.key ?? part.name}`;
  const open = market.opened.has(key);
  const more = h('button.part-more', { type: 'button', onclick: () => toggleOpened(key) }, open ? 'Show less' : 'Show more');
  const body = part.text ? h('span.plugin-part-body', {}, h(`span.plugin-part-what${part.mono ? '.mono' : ''}${open ? '.expanded' : ''}`, {}, part.text), more) : part.source ? h('span.plugin-part-body', {}) : null;
  const label = part.plain ? h('span.session-when.plugin-hook-event', part.title ? { title: part.title } : {}, part.name) : h('code.plugin-name', part.title ? { title: part.title } : {}, part.name);
  return h(`li${open ? '.clamped' : ''}${part.source ? '.with-source' : ''}`, {},
    label, body, part.source && part.sourceId ? hookSourceControls(part.source, part.sourceId) : null);
}));

/** Whether a part's differing-copy warning offers Update beside it (never on instruction files, and only when the existing plan updates one of those tools). */
const canUpdateCopies = (updates: PluginOp[], kind: FileKind, copies: FileCopy[]) =>
  kind !== 'instructions' && copies.some(copy => copy.tool && updates.some(op => op.action === 'update' && op.tool === copy.tool));

/**
 * One skill's switch in one tool where the plugin is installed (ENB-06): on or off there; a click turns it at once with that
 * tool's own switch. One that can't change here (`cantSwitchSkill`, such as held off by a switch that isn't the plugin's
 * own) shows where it stands with a lock, can't be clicked, and its row or column says why.
 */
function skillSwitch(view: PluginsView, entry: MarketplaceView, plugin: PluginView, tool: HarnessId, skill: string, marketIndex: number) {
  const on = !copyOff(entry, plugin.name, tool) && !skillOff(entry, plugin.name, tool, skill);
  const why = cantSwitchSkill(view, entry, plugin.name, tool, skill);
  const label = `${skill} in ${names[tool]}: ${on ? 'on' : 'off'}. ${why ?? `Click to turn it ${on ? 'off' : 'on'} now; Undo turns it back.`}`;
  const control = switchToggle({ on, label, disabled: acting() || !!why, id: `pskill-${marketIndex}-${plugin.name}-${skill}-${tool}`,
    onchange: () => void applyPluginOps([{ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, skill, action: on ? 'skill-off' : 'skill-on' }]) });
  return h(`span.skill-switch${why ? '.skill-switch-stuck' : ''}`, { 'data-state': on ? 'on' : 'off', 'data-tool': tool, 'data-tool-label': names[tool] }, control, why ? icon('lock', 13, 'skill-switch-lock') : null);
}

/**
 * Unified RowExtras for Individual skills, Individual agents, and MCP servers: all three render one column per managed
 * tool in Whole plugin order (live switches where eligible, truthful static cells elsewhere), with Library links/marks and row state notes.
 */
function groupColumns(ctx: PageCtx, kind: ItemKind, matched: Map<FilePart, MatchedPart>, open: { mark: FileMark; panel: HTMLElement } | undefined): RowExtras | undefined {
  const { view, entry, plugin, marketIndex } = ctx, detail = ctx.detail!;
  const parts = [...matched.keys()], nativeInstalled = kind === 'skill' ? view.tools.filter(tool => installed(entry, plugin.name, tool)) : [];
  const noSwitch = nativeInstalled.filter(tool => NO_SKILL_SWITCH[tool]), switchable = nativeInstalled.filter(tool => !NO_SKILL_SWITCH[tool]);
  const allItemTools = view.tools.filter(tool => !takesPlugins(tool)), kindItemTools = allItemTools.filter(tool => holds(tool, kind));
  const hasLinked = [...matched.values()].some(row => !!row.line);
  const currentDetail = hasCurrentDetail(pluginKey(entry.source, plugin.name));
  const canOffer = detail.offered && detail.offeredItems !== undefined && !detail.problem && !plugin.gone && !noLongerOffered(entry, plugin) && !waitsToMove(entry, plugin.name) && !onlyInstructionsNow(entry, plugin);
  const hasOwnedStandalone = (tool: HarnessId) => [...matched.values()].some(row => !!row.line && !!ownedStandalone(view, entry, plugin.name, row.line, tool));
  const nativeAllow = (tool: HarnessId) => (kind === 'skill' ? takesPlugins(tool) : kind === 'agent' && tool === 'codex-cli');
  const nativeCols = view.tools.filter(tool => (nativeAllow(tool)
    ? installed(entry, plugin.name, tool) ? kind === 'skill' && !NO_SKILL_SWITCH[tool] : canOffer || hasOwnedStandalone(tool)
    : false));
  const showItemCols = kindItemTools.length > 0 && (hasLinked || canOffer);
  const itemCols = showItemCols ? kindItemTools : [];
  const cols: HarnessId[] = view.tools;
  const title = kind === 'skill' ? 'Individual skills' : kind === 'agent' ? 'Individual agents' : undefined;
  const why = (tool: HarnessId, skill: string) => cantSwitchSkill(view, entry, plugin.name, tool, skill);
  const skillNames = parts.map(part => part.name);
  const sharedReason = (tool: HarnessId) => {
    const wholeOff = copyOff(entry, plugin.name, tool);
    const reasons = skillNames.filter(skill => wholeOff || !skillOff(entry, plugin.name, tool, skill)?.held).map(skill => why(tool, skill));
    return reasons[0] && reasons.every(reason => reason === reasons[0]) ? reasons[0] : undefined;
  };
  const columnWide = new Set(switchable.map(sharedReason).filter((reason): reason is string => !!reason));
  const updateBeside = (line: PluginItemLine) => line.state in UPDATE_DOES && ctx.updates.length > 0;
  const line = (text: string) => h('p.plugin-group-note', {}, ...inlineMarkdown(text, openLink));
  const skillInfo = () => {
    if (!noSwitch.length) return undefined;
    const states = noSwitch.map(tool => (stateOf(entry, plugin.name, tool).state === 'installed' && copyOff(entry, plugin.name, tool)
      ? `installed and off in ${names[tool]}` : `installed in ${names[tool]}`));
    return `${andList(noSwitch.map(tool => names[tool]))} ${noSwitch.length > 1 ? 'take' : 'takes'} a plugin whole: its skills are on or off together there. It is ${andList(states)}; use Whole plugin above to turn it on or off.`;
  };
  const agentInfo = () => {
    const bits: string[] = [];
    if (view.tools.includes('claude-cli')) {
      const off = copyOff(entry, plugin.name, 'claude-cli') ? ' (currently off in Whole plugin)' : '';
      bits.push(`Claude Code loads a plugin’s agents with the whole plugin${off}.`);
    }
    if (view.tools.includes('copilot-cli')) {
      const off = copyOff(entry, plugin.name, 'copilot-cli') ? ' (currently off in Whole plugin)' : '';
      bits.push(installed(entry, plugin.name, 'copilot-cli')
        ? `Copilot CLI loads plugin agents with the whole plugin${off} and has no per-agent switch.`
        : 'Copilot CLI loads plugin agents with the whole plugin (no per-agent switch).');
    }
    if (view.tools.includes('codex-cli')) {
      bits.push(nativeCols.includes('codex-cli')
        ? 'Codex ignores plugin agents, so its column places a standalone copy there.'
        : installed(entry, plugin.name, 'codex-cli')
          ? 'Codex ignores plugin agents while the plugin is installed there.'
          : 'Codex ignores plugin agents.');
    }
    return bits.length ? bits.join(' ') : undefined;
  };
  const info = kind === 'skill' ? skillInfo() : kind === 'agent' ? agentInfo() : undefined;
  if (!cols.length && !info && !hasLinked) return title ? { title, head: [], note: () => undefined } : undefined;
  const staticCell = (tool: HarnessId, cell: string, word: string, reason: string) =>
    h('span.skill-switch.item-cell-why', { title: reason, 'aria-label': reason, 'data-cell': cell, 'data-tool': tool, 'data-tool-label': names[tool] }, word);
  const cellFor = (part: FilePart, toggleId: string, tool: HarnessId): HTMLElement => {
    if (!takesPlugins(tool)) {
      if (!holds(tool, kind)) return staticCell(tool, 'not-supported', 'Not supported', `${names[tool]} doesn’t support ${partWords[kind][1]}.`);
      return unifiedItemCell(ctx, kind, matched.get(part)!, tool, toggleId, canOffer, currentDetail);
    }
    const st = stateOf(entry, plugin.name, tool);
    if (st.state === 'held' || st.state === 'not-known' || kind === 'mcp') return wholeStaticCell(ctx, kind, part, tool);
    const inst = st.state === 'installed';
    if (kind === 'skill') {
      if (!inst) return unifiedItemCell(ctx, kind, matched.get(part)!, tool, toggleId, canOffer, currentDetail);
      if (!NO_SKILL_SWITCH[tool]) return skillSwitch(view, entry, plugin, tool, part.name, marketIndex);
      return wholeStaticCell(ctx, kind, part, tool);
    }
    if (tool === 'codex-cli') {
      if (!inst) return unifiedItemCell(ctx, kind, matched.get(part)!, tool, toggleId, canOffer, currentDetail);
      return staticCell(tool, 'ignored', 'Ignored', st.off
        ? 'Codex: plugin agents are ignored while the plugin is installed (currently off in Whole plugin).'
        : 'Codex: plugin agents are ignored while the plugin is installed.');
    }
    return wholeStaticCell(ctx, kind, part, tool);
  };
  return {
    title,
    info,
    cols: cols.length || undefined,
    head: [
      ...[...columnWide].map(reason => line(reason)),
      ...switchable.filter(tool => skillNames.some(skill => !why(tool, skill))).flatMap(tool => untestedBuild(tool, view.versions?.[tool]) ?? []).map(note => line(note)),
      cols.length ? switchHeads(cols) : null,
    ],
    rowKey: part => { const k = matched.get(part)?.key; return k ? `${kind}:${k}` : undefined; },
    actions: part => {
      const row = matched.get(part);
      if (!row?.line) return null;
      // An item waiting for the plugin's Update has the page's own Update beside its words, unless its differing-copy warning already carries it.
      const update = updateBeside(row.line) && !canUpdateCopies(ctx.updates, kind === 'mcp' ? 'mcp' : `${kind}s`, differCopies(part, !!ctx.detail?.offered))
        ? updateButton(ctx.updates, `pupdate-item-${marketIndex}-${plugin.name}-${row.line.kind}-${row.line.key}`, { row: true }) : null;
      const library = showLibraryActions(row.line) ? h('button.inline-link.plugin-part-link', {
        type: 'button', title: `Open ${row.line.name} in the Library`, 'aria-label': `Open ${row.line.name} in the Library`,
        onclick: () => openKind(pageOfPart[row.line!.kind], { key: row.line!.key }),
      }, 'Open in the Library') : null;
      return [update, update && library ? h('span.plugin-part-sep', { 'aria-hidden': 'true' }, '·') : null, library, row.file?.mark];
    },
    panel: part => { const file = matched.get(part)?.file; return open && file && open.mark === file ? open.panel : null; },
    end: cols.length ? (part, toggleId) => h('span.skill-switches', {}, ...cols.map(tool => cellFor(part, toggleId, tool))) : undefined,
    note: part => {
      const row = matched.get(part);
      const nativeNote = switchable.length ? [...new Set(switchable.map(tool => why(tool, part.name)).filter((reason): reason is string => !!reason && !columnWide.has(reason)))].join(' ') : '';
      const lineNote = row?.line ? itemLineState(row.line, itemCols.length ? itemCells(entry, plugin.name, row.line, itemCols) : undefined, allItemTools, updateBeside(row.line)) : '';
      const clashNote = row?.line ? ownClashNote(ctx, row.line, cols, true) : '';
      return [lineNote, clashNote, nativeNote].filter(Boolean).join(' · ') || undefined;
    },
  };
}

/** After layout: marks each part whose description was cut at two lines, which shows its "Show more". */
function markClamped(): void {
  for (const what of document.querySelectorAll<HTMLElement>('.plugin-part-what:not(.expanded)')) {
    what.closest('li')?.classList.toggle('clamped', what.scrollHeight > what.clientHeight + 1);
  }
}

/** A hook of the marketplace's copy that can add text in one of the tools that take plugins (pluginoutcomes.ts addsText). */
const addsTextSomewhere = (hook: DeclaredHook) => pluginTools.some(tool => addsText(tool, hook));

const marketRef = (marketName: string, plugin: string, hook: DeclaredHook, command: string): HookSourceRef =>
  ({ from: 'marketplace', marketName, plugin, declaredIn: hook.declaredIn, event: hook.event, at: hook.at, command, fingerprint: hookFingerprint(hook) });

/**
 * One group of marketplace hooks (View source alone): its heading, an optional line under it, and a row per hook (its event,
 * then how it starts: sessionhooks.ts hookLine, blank for one that starts nothing here), so the count in the heading is the
 * rows under it. Draws Other hooks, and the text-adding group when no installed copy can run here.
 */
function hookGroup(owner: string, groupId: string, marketName: string, plugin: string, title: string, hooks: DeclaredHook[], about?: string, cantRun = false, headingId?: string) {
  const rows = hooks.map((hook, row) => {
    const command = hookLine(hook);
    const label = hookEventLabel(hook);
    const plain = label !== hook.event;
    return { name: plain ? sentence(label) : label, title: hook.event, plain, text: command, mono: true, key: `${hook.event}\u0000${row}`, sourceId: `${groupId}-${row}`, source: marketRef(marketName, plugin, hook, command) };
  });
  return rows.length ? h('div.plugin-group', {}, h('h4', headingId ? { id: headingId, tabindex: '-1' } : {}, `${title} (${rows.length})`), about ? h(`p.plugin-group-note${cantRun ? '.session-cant-run' : ''}`, {}, about) : null, partList(owner, rows)) : null;
}

/** Version note when the selected installed copy's version differs from the marketplace's or another eligible tool's. */
function hookCopyNote(selected: InstalledPlugin, eligible: InstalledPlugin[], offered: string | undefined): string | undefined {
  const others = eligible.filter(other => other !== selected && versionDiffers(other.version, selected.version)).map(other => ({ tool: other.tool, version: other.version! }));
  const parts = [versionDiffers(selected.version, offered) ? `The marketplace has ${offered}.` : '', others.length ? `${otherVersionsLine(others)}.` : ''].filter(Boolean);
  return parts.length ? `Runs ${names[selected.tool]}’s installed copy${selected.version ? ` (${selected.version})` : ''}. ${parts.join(' ')}` : undefined;
}

/** Hooks that can add text: runnable installed-copy rows (with any marketplace-only text hooks below), else marketplace View-source rows; returns its element and exact rendered row count. */
function sessionHookStrip(view: PluginsView, entry: MarketplaceView, plugin: PluginView, detail: PluginDetail, owner: string, compareTo: string | undefined): { el: HTMLElement | null; count: number } {
  const installs = view.tools.flatMap(tool => {
    const st = stateOf(entry, plugin.name, tool);
    const item = st.state === 'installed' ? app.home?.pluginItems?.find(each => each.tool === tool && each.plugin === plugin.name && each.marketName === (st.directory ? DIRECTORY : entry.name)) : undefined;
    return item ? [item] : [];
  });
  // canRun alone decides whether an installed copy (on/off, CLI, tool, home) can run here.
  const eligible = installs.flatMap(install => {
    const rows = textHookRows(install.tool, install.hooks, { from: 'installed', tool: install.tool, plugin: install.plugin, marketName: install.marketName }).filter(row => canRun(row.source));
    return rows.length ? [{ install, rows }] : [];
  });
  const marketText = detail.hooks.filter(addsTextSomewhere);
  const unknown = !!app.home?.pluginRecordsUnread?.length || view.tools.some(tool => stateOf(entry, plugin.name, tool).state === 'not-known'
    || entry.switches?.[plugin.name]?.tools[tool]?.has === 'unknown'
    || (installed(entry, plugin.name, tool) && !installs.some(item => item.tool === tool)));
  // Only an installed copy runs hooks: its items in Pi, OpenCode or Antigravity run none.
  const inAnyTool = installs.length > 0;
  const readAbsent = (tool: HarnessId) => view.tools.includes(tool)
    && entry.states[plugin.name]?.[tool]?.state === 'not-installed'
    && entry.switches?.[plugin.name]?.tools[tool]?.has !== 'unknown';
  const absentTools = (['claude-cli', 'codex-cli'] as const).filter(readAbsent);
  const copilotAddsText = marketText.some(hook => addsText('copilot-cli', hook));
  const cantRun = unknown ? undefined : hookCantRunReason({ inAnyTool, installs, fingerprints: marketText.map(hookFingerprint), absentTools, copilotAddsText, noRunnableFallback: true });
  if (!eligible.length) {
    const el = hookGroup(`${owner}\u0000session`, 'hook-source-session', entry.name, plugin.name, 'Hooks that can add text',
      marketText, cantRun ?? sessionHooksAbout(componentsOf(entry, plugin) ?? componentsFrom(detail), nativeTools(view, entry, plugin.name), marketText), !!cantRun, 'plugin-sec-hooks');
    return { el, count: el ? marketText.length : 0 };
  }
  const selected = eligible.find(each => each.install.tool === market.nav.hookTool) ?? eligible[0]!;
  const tool = selected.install.tool;
  const picker = eligible.length > 1 ? h('span.select.select-bar.plugin-hook-as', {},
    h('select', { id: 'plugin-hook-tool', 'aria-label': 'Run hooks as', onchange: (event: Event) => {
      market.nav.hookTool = (event.target as HTMLSelectElement).value as HarnessId;
      rerender();
    } }, eligible.map(each => h('option', { value: each.install.tool, selected: each.install.tool === tool }, `As ${names[each.install.tool]}`))), icon('chevrons-up-down', 14)) : null;
  const copy = hookCopyNote(selected.install, eligible.map(each => each.install), compareTo);
  const seen = new Set(selected.rows.map(row => row.source.fingerprint));
  const tag = compareTo && selected.install.version !== compareTo ? `${compareTo} only` : 'marketplace only';
  const marketRows = marketText.filter(hook => !seen.has(hookFingerprint(hook))).map((hook): TextHookRow => {
    const command = hookLine(hook);
    return { when: hookEventLabel(hook, addsText(tool, hook) ? tool : undefined), command, tag, source: marketRef(entry.name, plugin.name, hook, command) };
  });
  const count = selected.rows.length + marketRows.length;
  return {
    count,
    el: h('section.plugin-group.session-strip', { id: 'plugin-session-hooks', 'aria-label': 'Hooks that can add text' },
      h('div.session-title-row', {}, h('h4.session-title', { id: 'plugin-sec-hooks', tabindex: '-1' }, `Hooks that can add text (${count})`),
        infoMark('plugin-hooks-info', 'Hooks that can add text', hookStripHelp(tool, true)), picker),
      copy ? h('p.plugin-group-note', {}, versionNote(copy)) : null,
      h('p.session-run-warn', {}, hookRunWarn(tool)),
      h('ul.session-hooks.plugin-session-hooks', {},
        selected.rows.map((hook, row) => hookRow(hook, `hook-source-plugin-${tool}-${row}`)),
        marketRows.map((hook, row) => hookRow(hook, `hook-source-session-${row}`)))),
  };
}

// What depends on width, once the page is drawn and whenever the content changes width: which descriptions are cut.
afterLayout(markClamped);

const JUMP_LABELS: Record<typeof NAMED_FILE_KINDS[number], string> = { skills: 'Skills', commands: 'Commands', agents: 'Agents', instructions: 'Instructions' };

/** Scrolls `#plugins-scroll` to a focusable section heading and focuses it without scrolling the outer window. */
function jumpToSection(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  scrollIntoBox(target, 'start', 12);
  target.focus({ preventScroll: true });
}

/** After redraw + scroll restoration: reveals the row trigger through its sticky preview title on open, or restores trigger visibility + focus on × close. */
function settleFilePreview(id: string, opening: boolean, fromClose?: boolean): void {
  const btn = document.getElementById(id);
  if (!btn) return;
  if (!opening) {
    if (fromClose) { scrollIntoBox(btn, 'nearest', 12); btn.focus({ preventScroll: true }); }
    return;
  }
  const box = btn.closest<HTMLElement>('.scroll');
  if (!box || typeof btn.getBoundingClientRect !== 'function') return;
  const view = box.getBoundingClientRect(), top = btn.getBoundingClientRect().top;
  const sticky = btn.closest('li')?.querySelector('.plugin-file-sticky');
  const bottom = (sticky?.getBoundingClientRect() ?? btn.getBoundingClientRect()).bottom;
  if (top < view.top + 8) box.scrollTop += top - (view.top + 8);
  else if (bottom > view.bottom - 8) box.scrollTop += Math.min(bottom - (view.bottom - 8), Math.max(0, top - (view.top + 8)));
}

/**
 * The plugin's parts by name, with what each says it does; skills, commands, agents, instruction files and MCP servers open their files or entries.
 * Returns both the section element and exact rendered jump targets (derived strictly from rendered headings and counts).
 */
function contentsBlock(ctx: PageCtx, reading: boolean, files: { kind: typeof NAMED_FILE_KINDS[number]; parts: FilePart[] }[], mcpParts: FilePart[], matched: Record<ItemKind, Map<FilePart, MatchedPart>>, openFile: { mark: FileMark; panel: HTMLElement } | undefined) {
  const { view, entry, marketIndex, plugin, detail, compareTo } = ctx;
  const owner = pluginKey(entry.source, plugin.name);
  const section = (...children: (HTMLElement | null)[]) => h('section.plugin-section', {}, ...children);
  if (reading) return { el: section(h('p.plugin-muted', {}, plugin.folder ? 'Reading…' : `Reading its files from ${plugin.from?.label ?? 'its repository'}…`)), jumps: [] as { id: string; label: string; count: number }[] };
  if (!detail) {
    return {
      el: section(h('p.plugin-muted', {}, whyNotCarried(entry, plugin.name) ? `Its files aren’t in ${entry.bundled!.app}, so what it holds can’t be shown here.`
        : plugin.folder ? 'Its files couldn’t be read.' : plugin.gone ? 'The marketplace no longer has its files, and no tool’s copy could be read.' : 'Its files live outside this marketplace and couldn’t be read, so what it holds shows once a tool installs it.')),
      jumps: [] as { id: string; label: string; count: number }[],
    };
  }
  const sessionHooks = sessionHookStrip(view, entry, plugin, detail, owner, compareTo);
  const otherHooks = detail.hooks.filter(hook => !addsTextSomewhere(hook));
  const otherEl = hookGroup(`${owner}\u0000hooks`, 'hook-source-other', entry.name, plugin.name, 'Other hooks', otherHooks, undefined, false, 'plugin-sec-other-hooks');
  const empty = files.every(({ parts }) => !parts.length) && !sessionHooks.el && !detail.hooks.length && !detail.mcpServers.length && !detail.lspServers.length && !detail.bin;
  const idFor = partIds(`pfile-${marketIndex}`);
  const fileState: FileGroupState = {
    detail: true,
    isOpen: (kind, key) => market.opened.has(`${owner}\u0000${kind}\u0000${key}`),
    toggle: (kind, key, id, fromClose) => {
      const openKey = `${owner}\u0000${kind}\u0000${key}`;
      const opening = !market.opened.has(openKey);
      if (opening && pluginFiles.view.openFile && openedForFileId.get(pluginFiles.view.openFile.id) === openKey) {
        setFile(pluginFiles, undefined, undefined, false, undefined, false);
      }
      toggleOpened(openKey);
      if (kind === 'skills' || kind === 'agents') settleFilePreview(id, opening, fromClose);
    },
    update: (kind, _part, copies, id) => (canUpdateCopies(ctx.updates, kind, copies) ? updateButton(ctx.updates, `${id}-update`, { row: true, icon: true }) : null),
  };
  const extrasOf = (kind: ItemKind) => groupColumns(ctx, kind, matched[kind], openFile);
  const jumps: { id: string; label: string; count: number }[] = [
    ...files.filter(({ parts }) => parts.length > 0).map(({ kind, parts }) => ({ id: `plugin-sec-${kind}`, label: JUMP_LABELS[kind], count: parts.length })),
    ...(sessionHooks.el ? [{ id: 'plugin-sec-hooks', label: 'Hooks', count: sessionHooks.count }]
      : otherEl ? [{ id: 'plugin-sec-other-hooks', label: 'Hooks', count: otherHooks.length }] : []),
    ...(mcpParts.length ? [{ id: 'plugin-sec-mcp', label: 'MCP servers', count: mcpParts.length }] : []),
  ];
  return {
    jumps,
    el: section(
      detail.problem ? h('p.plugin-muted', {}, detail.problem)
        : !detail.offered ? h('p.plugin-muted', {}, plugin.gone ? 'The marketplace no longer has its files, so its skills, commands, agents and instruction files are read from the tools that still have it.'
          : 'Its files live outside this marketplace, so its skills, commands, agents and instruction files are read from the tools that installed it.') : null,
      empty && !detail.problem ? h('p.plugin-muted', {}, 'Nothing Central Knot recognizes: no skills, commands, agents, instruction files, hooks or servers.') : null,
      ...files.map(({ kind, parts }) => fileGroup(idFor, kind, parts, detail.offered, fileState, kind === 'skills' ? extrasOf('skill') : kind === 'agents' ? extrasOf('agent') : undefined)),
      sessionHooks.el,
      otherEl,
      fileGroup(idFor, 'mcp', mcpParts, detail.offered, fileState, extrasOf('mcp')),
      detail.lspServers.length ? h('div.plugin-group', {}, h('h4', {}, `Language servers (${detail.lspServers.length})`), partList(`${owner}\u0000lsp`, detail.lspServers.map(name => ({ name, text: '' })))) : null,
      detail.bin ? h('div.plugin-group', {}, h('h4', {}, 'Programs'), partList(`${owner}\u0000bin`, [{ name: 'bin/', text: 'A folder of programs the plugin puts on the tool’s path.' }])) : null),
  };
}

/** Open/closed state the person gave `In each tool` or `Readme` while this plugin's page is shown; cleared on any draw that isn't this page (afterPluginPageDrawn). */
let shownFolds: { key: string; folds: Partial<Record<'outcomes' | 'readme', boolean>> } | undefined;
let drawnPlugin: string | undefined;

/** After each draw of the page (renderer.ts renderWindow): fold state and open item file live only while that plugin's page is drawn. */
export function afterPluginPageDrawn(): void {
  if (drawnPlugin !== shownFolds?.key) {
    shownFolds = undefined;
    clearTimeout(outcomeFlashTimer);
    placePanel(pluginFiles, []);
  }
  drawnPlugin = undefined;
}

/** A fold (`In each tool`, `Readme`): shut at open, keyboard-toggleable, keeping the state he gave it only while this plugin's page is shown. */
function fold(key: string, kind: 'outcomes' | 'readme', title: string, body: HTMLElement, extraClass = '', note?: string) {
  let shown = shownFolds?.key === key ? shownFolds.folds[kind] ?? false : false;
  return h(`section.plugin-section${extraClass}`, {},
    h('details.plugin-fold', {
      id: `plugin-${kind}`, open: shown,
      ontoggle: (event: Event) => {
        const now = (event.currentTarget as HTMLDetailsElement).open;
        if (now === shown) return;
        shown = now;
        if (shownFolds?.key === key) shownFolds.folds[kind] = now;
      },
    },
    h('summary.plugin-fold-head', { id: `plugin-${kind}-toggle` }, icon('chevron-right', 14, 'tone-faint plugin-fold-chevron'),
      h('h3', {}, title, note ? h('span.plugin-fold-note', {}, ` · ${note}`) : null)),
    body));
}

export function pluginPage(view: PluginsView, entry: MarketplaceView, marketIndex: number, plugin: PluginView) {
  const pageKey = `${app.home?.home ?? ''}\u0000${pluginKey(entry.source, plugin.name)}`;
  drawnPlugin = pageKey;
  if (shownFolds?.key !== pageKey) shownFolds = { key: pageKey, folds: {} };
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  const reading = detail === undefined;
  // A plugin kept elsewhere has no counts from the catalog; once its files are read, its contents give them (componentsOf).
  const components = componentsOf(entry, plugin);
  const title = pluginTitle(plugin);
  const offered = offeredVersion(plugin, detail);
  const facts: (string | HTMLElement)[] = [plugin.author && `By ${plugin.author}`, plugin.category, plugin.license].filter((fact): fact is string => !!fact);
  if (offered) facts.unshift(h('span.plugin-meta-version', { title: 'The version the marketplace offers' }, `Version ${offered}`));
  if (plugin.homepage) facts.push(button({ variant: 'link', size: 'micro', label: 'Website', id: 'plugin-homepage', onclick: () => openLink(plugin.homepage!) }));
  if (plugin.from) facts.push(plugin.from.url ? button({ variant: 'link', size: 'micro', label: plugin.from.label, id: 'plugin-source', onclick: () => openLink(plugin.from!.url!) }) : `From ${plugin.from.label}`);
  // Names and descriptions only: the README is cached by what it is given, and whole files would make that key huge.
  const parts = detail ? [...detail.skills, ...detail.commands, ...detail.agents].map(({ name, description }) => ({ name, description })) : [];
  const descriptions = [plugin.description, ...parts.map(part => part.description)];
  // "In each tool" only where some tool does something with some part: not for a plugin holding only an instruction file, say.
  const native = nativeTools(view, entry, plugin.name);
  const inEachTool = components && native.some(tool => outcomes(tool, components).length) ? components : undefined;
  const limited = inEachTool ? native.filter(tool => limitsIn(tool, inEachTool).length) : [];
  const library = libraryLink(entry, plugin, 'plugin-library', 'page');
  const compareTo = versionToCompare(plugin, detail);
  const owner = pluginKey(entry.source, plugin.name);
  const files = detail ? NAMED_FILE_KINDS.map(kind => ({ kind, parts: filePartsOf(kind, detail, offered) })) : [];
  const mcpParts = detail ? mcpPartsOf(detail, offered) : [];
  const items = entry.items?.[plugin.name], itemTools = view.tools.filter(tool => !takesPlugins(tool));
  const allLines = items ? (['skill', 'agent', 'mcp'] as const).flatMap(kind => items.lines.filter(line => line.kind === kind)) : [];
  const consumed = new Set<PluginItemLine>();
  openedForFileId.clear();
  const matched: Record<ItemKind, Map<FilePart, MatchedPart>> = detail && !reading
    ? {
      skill: matchGroup('skill', files.find(f => f.kind === 'skills')!.parts, detail, plugin.name, allLines, consumed, owner, 'skills'),
      agent: matchGroup('agent', files.find(f => f.kind === 'agents')!.parts, detail, plugin.name, allLines, consumed, owner, 'agents'),
      mcp: matchGroup('mcp', mcpParts, detail, plugin.name, allLines, consumed, owner, 'mcp'),
    }
    : { skill: new Map(), agent: new Map(), mcp: new Map() };
  const unmatched = items ? allLines.filter(line => !consumed.has(line)) : [];
  const residualNative = view.tools.filter(tool => takesPlugins(tool) && unmatched.some(line => !!ownedStandalone(view, entry, plugin.name, line, tool)));
  const residualTools = [...residualNative, ...itemTools];
  const residual: ResidualRow[] = items && residualTools.length ? unmatched.map(line => {
    const file = libraryMark(line, false);
    const native = residualNative.some(tool => !!ownedStandalone(view, entry, plugin.name, line, tool));
    const cells = itemTools.length ? itemCells(entry, plugin.name, line, itemTools) : undefined;
    return { line, hasCells: native || !!cells, itemCells: cells, file };
  }) : [];
  const unifiedMarks = (['skill', 'agent', 'mcp'] as const).flatMap(kind => [...matched[kind].values()].map(row => row.file));
  // Reconcile the Library file panel once per render across both unified rows and residual fallback rows.
  const openFile = placePanel(pluginFiles, [...unifiedMarks, ...residual.map(row => row.file)]);
  const ctx: PageCtx = { view, entry, plugin, detail: detail ?? undefined, marketIndex, compareTo, updates: view.canWrite ? updateOps(view, entry, plugin) : [] };
  const contents = contentsBlock(ctx, reading, files, mcpParts, matched, openFile);
  return h('article.plugin-page', { 'aria-label': title },
    h('header.plugin-head', {},
      h('h2', {}, title, noLongerOffered(entry, plugin) ? h('span.plugin-chip.plugin-chip-gone', {}, 'No longer offered') : null),
      plugin.displayName ? h('code.plugin-id', {}, plugin.name) : null,
      plugin.description ? h('p.plugin-about', {}, plugin.description) : null,
      facts.length ? h('p.plugin-meta', {}, dotted(facts)) : null,
      contents.jumps.length > 1 ? h('nav.plugin-jumps', { 'aria-label': 'Jump to section' }, dotted(contents.jumps.map(jump =>
        h('button.plugin-jump-link', { type: 'button', id: `pjump-${jump.id}`, onclick: () => jumpToSection(jump.id) }, `${jump.label} (${jump.count})`)))) : null,
      library ? h('p.plugin-meta', {}, library) : null),
    installPanel(view, entry, plugin, marketIndex, compareTo, pageKey, ctx.updates, components),
    itemsSection(ctx, residual, residualTools, openFile, consumed.size > 0),
    // Parts and In each tool, beside the README fold on a wide page (style.css), one above the other otherwise.
    h('div.plugin-columns', {},
      h('div.plugin-column', {},
        contents.el,
        inEachTool ? fold(pageKey, 'outcomes', 'In each tool', outcomesBlock(view, entry, plugin, inEachTool), '', limited.length ? `limits in ${andList(limited.map(tool => names[tool]))}` : undefined) : null),
      detail?.readme ? fold(pageKey, 'readme', 'Readme', h('div.plugin-readme-body', {}, readme(detail.readme, plugin.name, descriptions, parts)), '.plugin-readme') : null));
}
