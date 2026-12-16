// One plugin's page: its row (wholeRow), which is the plugin: its lead (leadLines: its one switch, name, the version offered,
// category and links, its description, what is behind with Update, pluginparts.ts updateLine, and its items in the Library) and
// each tool's box, ticked while the plugin is in that tool (pluginrecord.ts; as the list's row has them, pluginspage.ts pluginRow);
// the first row of its first item grid where that grid has every tool's column, else of a grid of its own before it, under that
// grid's head (leadHead: Jump to, the key, the tools' column groups and names); a header in its place only where it has no row;
// its parts (each skill, command, agent and instruction file as written, each MCP
// server's parsed JSON entry, the hooks that can add text and its other hooks, each with what it runs, and its
// language servers and programs), and its What works where and Readme folds (both shut at open). The switch and each tool's box
// wait their turn in the page's list (pluginstate.ts turnPlugin), and the strip under the row says how its click stands while waiting or
// running (pluginparts.ts clickNote); once it ends, a result with something to act on is said once in the header and one with
// nothing to act on goes to the status bar (pluginspage.ts runLine, app.ts saidInStatusBar); Update and native item switches
// under Items act at once (pluginstate.ts applyPluginOps). Skills, Agents and MCP servers share one full-width sticky item
// grid (.plugin-grid; plugincell.ts cellLook decides every cell), with Its items (itemsSection) as the compact fallback when
// detail is unavailable or residual lines aren't matched below: a linked item's switch and a clash's Replace <Tool>'s copy on the
// row's line are the Library row's own act (matrix.ts flipInHarness → libraryrow.ts rowClicks.inHarness), checked again by stillLinked
// (itemCells → libraryrow.ts toolSwitch), while an unlinked/Off pre-install switch runs single-item placement (pluginstate.ts turnPlugin(..., only)).
// A cell that is a word or a dash is a mark whose card says why (renderCell); the row's (i) is only for its switches that can't be
// pressed. Each name of his is said once (yoursOnRows): on its row where the grid has one, else in the strip under the plugin's row.
// Page-local UI state lives here while that plugin's page is drawn (cleared by afterPluginPageDrawn / plugin change):
// fold state (shownFolds, drawnPlugin), open-preview resize tracking (lastOpenedFileId, lastPreviewBox, previewRaf),
// and unified copy-selector coordination on the single pluginFiles place (unifiedCopyToggle, mapping open unified
// Library panels back to their #pfile-copy-* selector for Escape and reveal).
import { acting, applyClick, firstEnabled, focusWhenDone, passFocus, rerender, setHome, state as app, whyKindReadOnly, type Click } from './app.ts';
import { afterLayout, button, h, icon, infoMark, scrollIntoBox, toggle as switchToggle } from './dom.ts';
import { brandMark } from './brand.ts';
import { itemFile, keptFile, pagePlace, placePanel, setFile, type FileMark } from './filepanel.ts';
import { libraryEntry } from './historyactions.ts';
import { kindSource, type ItemRow } from './itemrow.ts';
import { aloneIn, itemKey, type ItemKind, type LibraryItem } from './library.ts';
import { libraryPages } from './librarypages.ts';
import { harnessIs, loadsFrom, rowClicks, switchDrawn, toolSwitch, type ToolSwitch } from './libraryrow.ts';
import { groupBy } from './model.ts';
import { fileGroup, filePartsOf, mcpPartsOf, NAMED_FILE_KINDS, partIds, type FileCopy, type FileGroupState, type FileKind, type FilePart, type RowExtras, type UpdateEffect } from './pluginfiles.ts';
import { addsText, componentsFrom, hookEventLabel, limitsIn, outcomes, sessionHooksAbout } from './pluginoutcomes.ts';
import { COLUMN_GROUPS, boxVerdict, canTakeApartIn, claudeTakeApartIndex, clearPageTakeApart, clickNote, componentsOf, dotted, itemsThere, libraryLink, markOf, pluginSwitch, pluginTitle, readme, takeApartAskKey, takeApartControl, toolBox, uninstallControl, updateLine, updateOps, updateReach, updatesRun } from './pluginparts.ts';
import { inlineMarkdown } from './markdown.ts';
import { pluginKey, type PluginOp } from './pluginplan.ts';
import type { PluginItemAt } from './pluginswitch.ts';
import { DIRECTORY, LOADED_LIVE, MARK_WORDS, ONLY_INSTRUCTIONS, PREVIEW_ONLY, activeAloneLines, blocked, boxOf, itemsIn, itemsOnWords, noLongerOffered, copyStale, installed, limitNote, markWords, marketplaceVersionNote, notInWhy, offeredVersion, pageOfPart, partWords, pluginCoverage, recordUnread, stateOf, unavailable, untestedBuild, versionDiffers, versionToCompare, waitingWords, waitsToMove, viewStopped, whyNotCarried, toolSaid, yourSaid, type ToolMark } from './pluginstatus.ts';
import { hasCowork, holds, pluginTools, takesPlugins } from './presence.ts';
import { cellLook, gridHelpCard, rowReasons, type CellLook, type DrawnBox, type LinkedCellData } from './plugincell.ts';
import { applyPluginOps, clickOn, hasCurrentDetail, lineBusy, loadPlugins, market, onlyInstructionsNow, openLink, pluginBusy, readPluginDetail, readPlugins, shownDetail, toggleOpened, turnFromLine, turnPlugin, usePlugins, type LineAim } from './pluginstate.ts';
import { pluginLink } from './sourcelink.ts';
import type { Components, DeclaredHook, HarnessId, HookSourceRef, InstalledPlugin, MarketplaceView, OfferedPart, Outcome, PluginDetail, PluginItemClash, PluginItemLine, PluginView, PluginsView, YourName } from './types.ts';
import { nameOfFile } from './values.ts';
import { canRun, hookCantRunReason, hookRow, hookSourceControls } from './hooksourceview.ts';
import { hookFingerprint, hookLine, hookRunWarn, hookStripHelp, textHookRows, type TextHookRow } from './sessionhooks.ts';
import { plural } from './model.ts';
import { andList, coworkWords, sameGitSetupProblem, sentence, toolNames as names, toolShortNames as shortNames } from './words.ts';
import { endsOnHover, flipInHarness, openKind, rowByKey } from './matrix.ts';

/** Tools that can take the plugin itself here (or have it): what "What works where" describes. A tool that can't is left out. */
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
/** Opens the "What works where" fold, lands `tool`'s row at the top of the scroll view and marks it for a moment (moving focus there when activated from the keyboard). */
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
    list.scrollTop += anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - (gridHeadHeight(anchor.closest('.plugin-grid')) + 8);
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

/** "Installed · 1.2.0", then `more` ("differs from the marketplace’s copy", "1 skill off"); `lead` in place of "Installed" ("Still installed"). */
const installedLine = (version: string | undefined, more: string[] = [], lead = 'Installed') => [lead, version, ...more].filter(Boolean).join(' · ');

/** Words as sentences, each ending in a stop: ["Installed · 0.4.1", "Marketplace has 0.5.0"] → "Installed · 0.4.1. Marketplace has 0.5.0." */
const sentences = (parts: (string | undefined)[]) => parts.filter((part): part is string => !!part).map(part => (/[.!?…]$/.test(part) ? part : `${part}.`)).join(' ');
/** Whether two of a tool's sentences say the same, its name leading one or not, a stop at the end or not. */
const sameWords = (tool: HarnessId, one: string, other: string | undefined) => {
  const bare = (words: string) => words.replace(`${names[tool]}: `, '').replace(/\.$/, '');
  return other !== undefined && bare(one) === bare(other);
};

/**
 * What a tool has of the plugin, as its cell in the plugin's row says it: at most one short fact under its box (`fact`: Off for a
 * copy kept off; how many of its items are on, as itemsOnWords counts them, its hover naming them; or how many limits it has where
 * it lacks it, a link to What works where there), never its version: its box's words carry that, and the row's update line says
 * what is behind. `more`: what its box's words (pluginstatus.ts toolMark: installed or off, its version, loaded live from the
 * marketplace's folder, from the Anthropic Directory, differs) leave out, for the end of its box's hover (wholeCell): skills off,
 * Still installed, the marketplace's other version. `whole`: what it has in full, for the row's (i) where its box can't be pressed:
 * an installed copy's status, version, where it loads from (LOADED_LIVE) or came from (the Anthropic Directory, left to the box's
 * reason where the home can be written: boxOf, cantUninstall), a copy that differs and skills off; or the items its own settings
 * keep out.
 * A zero or an absence is no fact (no "0 of 1"), its reason, if any, in `more`.
 */
function toolFact({ view, entry, plugin, marketIndex, compareTo }: PageCtx, pageKey: string, tool: HarnessId, mark: ToolMark, words: string,
  components?: Components): { fact: HTMLElement | null; more?: string; whole?: string } {
  const state = stateOf(entry, plugin.name, tool);
  const fact = (text: string, title: string) => h('span.plugin-whole-fact', { title, 'aria-description': title }, text);
  if (state.state === 'installed') {
    const other = marketplaceVersionNote(state.version, compareTo), stays = mark === 'stays' ? MARK_WORDS.stays : '';
    const skillsOff = state.skillsOff?.length ? `${plural(state.skillsOff.length, 'skill')} off` : '';
    const stale = copyStale(entry, plugin.name, tool, compareTo, shownDetail(pluginKey(entry.source, plugin.name)));
    const extra = [state.live ? LOADED_LIVE : '', state.directory && !view.canWrite ? 'from the Anthropic Directory' : '', stale ? 'differs from the marketplace’s copy' : '', skillsOff];
    const whole = sentences([installedLine(state.version, extra, mark === 'kept-off' ? MARK_WORDS['kept-off'] : stays || 'Installed'), other]);
    return { fact: mark === 'kept-off' ? fact('Off', words) : null, more: sentences([stays, skillsOff, other]) || undefined, whole };
  }
  if (itemsThere(mark, tool)) {
    // As itemsOnWords counts them: those the tool's own settings keep out are not on.
    const items = entry.items?.[plugin.name], out = items?.keptOut?.[tool] ?? 0, on = (items?.on[tool] ?? 0) - out, all = itemsOnWords(entry, plugin.name, tool);
    // Its hover names them (types.ts PluginItemsView onNames): "1 of 3 on: sql-reviewer (yours)".
    const named = (items?.onNames[tool] ?? []).filter(each => !each.keptOut).map(each => (each.yours ? `${each.name} (yours)` : each.name));
    const title = `${on} of ${items?.of[tool] ?? 0} on: ${andList(named.length > 3 ? [...named.slice(0, 3), `${named.length - 3} more`] : named)}`;
    // What its own settings keep out its box's words already say (pluginstatus.ts toolMark): only the row's (i) needs it.
    return { fact: on > 0 ? fact(`${on} of ${items?.of[tool] ?? 0}`, title) : null, whole: out ? all : undefined };
  }
  const limits = (mark === 'absent' || mark === 'missing') && components ? limitsIn(tool, components) : [];
  const said = mark === 'waits' && !updatesRun() ? 'Waits for automatic updates' : mark === 'absent' ? undefined : markWords(mark, tool);
  if (!limits.length) return { fact: null, more: said };
  const title = `${limitNote(limits)}. Opens What works where at ${names[tool]}’s limits.`;
  return {
    fact: h('button.inline-link.plugin-limit-link', {
      type: 'button', id: `plimit-${marketIndex}-${plugin.name}-${tool}`, title, 'aria-description': title,
      onclick: (event: MouseEvent) => openOutcomesFor(pageKey, tool, event.detail === 0),
    }, plural(limits.length, 'limit')),
    more: said,
  };
}

/**
 * One tool's cell in the plugin's row: its box (pluginparts.ts toolBox, unchanged: a click joins the page's list as turnPlugin
 * `keep-out` or `let-in`), its fact (toolFact), and Uninstall… where offered (pluginparts.ts uninstallControl, whose question goes
 * to the strip under the row, `question`). What the cell doesn't say (why none of its items is on, why its box can't act, what it
 * has, shared-folder clashes, the desktop app its commands run through) ends its box's hover; where its box can't be pressed (its
 * effective verdict's `off`, pluginparts.ts boxVerdict), the row's (i) says it instead, led by the tool's name (`why`), its version
 * too, since a box that can't be pressed takes no keyboard focus.
 */
function wholeCell(ctx: PageCtx, pageKey: string, tool: HarnessId, components?: Components) {
  const { view, entry, plugin, marketIndex, compareTo } = ctx;
  const verdict = boxVerdict(view, entry, plugin, tool, compareTo), { mark, words, box, off } = verdict;
  const items = entry.items?.[plugin.name], notIn = items?.notIn?.[tool];
  const why = !takesPlugins(tool) && components?.hooksOnly && mark === 'cannot' && !items?.lines.length ? [] : (notIn?.nonClash ?? notIn?.reasons ?? []);
  const shared = (items?.clashes ?? []).filter(clash => clash.tool === tool && clash.clash === 'shared');
  const ownClash = (items?.clashes ?? []).some(clash => clash.tool === tool && clash.clash === 'own');
  const yours = items?.yours?.[tool] ?? [];
  const state = stateOf(entry, plugin.name, tool);
  const other = state.state === 'installed' ? marketplaceVersionNote(state.version, compareTo) : undefined;
  const lineText = box.line && ownClash && box.line.startsWith(`${names[tool]} has its own `) ? box.line.replace(`${names[tool]} has its own `, 'Has its own ').replace(/\.$/, '') : box.line;
  // What its box can't say: why none of its items is on; nothing more beside his names or clashes; a held box's line, then its own
  // reason (boxOf `off`, the mark's words) once, where it says more than the line. A box that can't change a copy here (boxOf: a
  // `line` with its reason `off`, not held), or can't be pressed for another reason, says what the copy is too, its version with it;
  // why no box can act in this view (viewStopped) and an instructions-only plugin's reason are said once for every tool (wholeRow).
  let fact: HTMLElement | null = null, said: (string | undefined)[];
  const standalone = standaloneOnCount(view, entry, plugin.name, tool);
  const compatTool = ctx.compat?.tools.find(t => t.tool === tool);
  if (why.length) said = why;
  else if (box.held && (yours.length || shared.length)) said = [];
  else if (box.held) {
    said = [lineText, box.off && !sameWords(tool, box.off, box.line) ? box.off : undefined, other];
    const placedCount = compatTool ? compatTool.placed.length : standalone || activeAloneLines(entry, plugin.name, tool).length;
    const compatTotal = compatTool ? compatTool.placed.length + compatTool.eligible.length : 0;
    if (placedCount > 0) {
      const tip = compatTotal > 0
        ? `${placedCount} of ${compatTotal} compatible individual items on in ${names[tool]}.`
        : `${plural(placedCount, 'individual item')} on in ${names[tool]}.`;
      fact = h('span.plugin-whole-fact', { title: tip, 'aria-description': tip }, compatTotal > 0 ? `${placedCount} of ${compatTotal}` : `${placedCount} on`);
    }
  } else {
    const found = toolFact(ctx, pageKey, tool, mark, words, components);
    fact = found.fact;
    said = box.line && box.off ? [box.line, box.off, found.whole ?? other]
      : off ? [off === viewStopped(view) || off === ONLY_INSTRUCTIONS ? undefined : off, found.whole ?? found.more] : [found.more];
  }
  const via = view.via?.[tool] ? `Through ${view.via[tool]}: ${names[tool]}’s command-line tool wasn’t found, so its plugin commands run through ${view.via[tool]}.` : undefined;
  const lines = [...said, ...clashLines(plugin, tool, shared), via].filter((line): line is string => !!line);
  const notes = lines.length ? sentences(lines) : undefined;
  const [uninstall, question] = uninstallControl(entry, plugin, tool, `puninstall-${marketIndex}-${plugin.name}-${tool}`, box);
  // At a wide window no cell shows its tool's name (the head does, hidden from screen readers): Uninstall… names it.
  uninstall?.setAttribute('aria-label', `Uninstall from ${names[tool]}…`);
  return {
    cell: h('div.skill-switch.plugin-whole-cell', { 'data-tool': tool, 'data-tool-label': names[tool] }, toolBox(view, entry, plugin, tool, marketIndex, compareTo, off ? undefined : notes, verdict, standalone), fact,
      // While its question is open, a hidden Uninstall… keeps the row's height.
      uninstall ?? (question ? h('span.plugin-uninstall.plugin-uninstall-slot', { 'aria-hidden': 'true' }, 'Uninstall…') : null)),
    why: off && notes ? toolSaid(tool, notes) : undefined,
    off,
    question,
  };
}

/** The id of the plugin's name (its h2), which names its row's group. */
const TITLE_ID = 'plugin-title';

/**
 * The plugin's first line and its description: `control` (its switch or Add, in its row), its name (the h2), its id where it has a
 * display name, the version the marketplace offers, bare, its author and licence on its hover and keyboard focus (on the face
 * where no version is known), its category, No longer offered, Its items in the Library (pluginparts.ts libraryLink), Website and
 * its source; what leads its row, or its header where it has none (pluginPage).
 */
function leadLines(entry: MarketplaceView, plugin: PluginView, offered: string | undefined, control: HTMLElement | null): (HTMLElement | null)[] {
  const by = [plugin.author && `By ${plugin.author}`, plugin.license && `Licence: ${plugin.license}`].filter((fact): fact is string => !!fact);
  const about = sentences(['The version the marketplace offers', ...by]);
  const version = offered ? h('span.plugin-row-version', { tabindex: '0', title: about, 'aria-description': about }, offered)
    : by.length ? h('span.plugin-meta-facts', {}, by.join(' · ')) : null;
  const source = !plugin.from ? null : plugin.from.url ? button({ variant: 'link', size: 'micro', label: plugin.from.label, id: 'plugin-source', onclick: () => openLink(plugin.from!.url!) })
    : h('span', {}, `From ${plugin.from.label}`);
  return [
    h('div.plugin-lead-line', {}, control, h('h2', { id: TITLE_ID }, pluginTitle(plugin)), plugin.displayName ? h('code.plugin-id', {}, plugin.name) : null, version,
      plugin.category ? h('span.plugin-chip', {}, plugin.category) : null, noLongerOffered(entry, plugin) ? h('span.plugin-chip.plugin-chip-gone', {}, 'No longer offered') : null,
      libraryLink(entry, plugin, 'plugin-library', 'page'), plugin.homepage ? button({ variant: 'link', size: 'micro', label: 'Website', id: 'plugin-homepage', onclick: () => openLink(plugin.homepage!) }) : null, source),
    plugin.description ? h('p.plugin-about', {}, plugin.description) : null,
  ];
}

/**
 * The plugin's row and the strip under it (`lead`: what pluginPage puts first under its grid's head), and the tool columns it
 * draws (`tools`). The row, a group named by the plugin's name: its lead (leadLines, with the plugin's switch: pluginparts.ts
 * pluginSwitch, or Add; then what is behind with Update, pluginparts.ts updateLine), a cell per tool in the head's slots
 * (wholeCell), and at its end an (i) only where a box can't be pressed or the home can't be changed.
 * The strip, only what is present: the click's note, the page's hints, each name of his with no row in the grid (yourLines), and
 * the one open Uninstall question. Null where an instructions-only plugin is installed nowhere with nothing to say; with nothing
 * installed but something to say, the row has no switch and no cells. `compareTo` and `updates`: PageCtx's.
 */
function wholeRow(ctx: PageCtx, pageKey: string, components?: Components): { lead: HTMLElement[]; tools: HarnessId[] } | null {
  const { view, entry, plugin, marketIndex, updates, compareTo, detail } = ctx;
  const notIncluded = whyNotCarried(entry, plugin.name);
  // Parts of it from before the library wait to be moved: why, and what ends it, said once on the page, not only on hover.
  const waiting = waitsToMove(entry, plugin.name) ? view.tools.filter(tool => !takesPlugins(tool)) : [];
  // Instructions-only plugin: no row when nothing is installed or pending; kept for turning off / uninstalling existing copies.
  const onlyIns = onlyInstructionsNow(entry, plugin);
  const anyInstalled = view.tools.some(tool => installed(entry, plugin.name, tool) || itemsIn(entry, plugin.name, tool)) || !!entry.switches?.[plugin.name]?.entry?.on;
  const suppressBoxes = onlyIns && !anyInstalled;
  const note = clickNote(entry, plugin.name, false, view.tools);
  if (suppressBoxes && !updates.length && !note && !notIncluded && !waiting.length) return null;
  const cells = suppressBoxes ? [] : view.tools.map(tool => wholeCell(ctx, pageKey, tool, components));
  const behind = updateLine(view, entry, plugin, compareTo, updates, `pupdate-${marketIndex}-${plugin.name}`);
  const row = h('div.plugin-whole-row', { role: 'group', 'aria-labelledby': TITLE_ID, 'data-info-block': true },
    h('div.plugin-lead', {},
      ...leadLines(entry, plugin, offeredVersion(plugin, detail), suppressBoxes ? null : pluginSwitch(view, entry, plugin, `pswitch-page-${marketIndex}-${plugin.name}`)), behind,
      updates.length ? h('span.plugin-recovery', {}, updateReach(updates).whole.length ? 'Whole-plugin updates can’t be undone.' : 'Saved versions can be restored.') : null),
    cells.length ? h('div.skill-switches', {}, cells.map(cell => cell.cell),
      // Why no box can act in this view (a preview home, the plugins record's problem), and an instructions-only plugin's reason, is
      // the same for every tool: said once, first.
      rowReasonsSlot(`pwhy-whole-${marketIndex}-${plugin.name}`, pluginTitle(plugin), [viewStopped(view), cells.some(cell => cell.off === ONLY_INSTRUCTIONS) ? ONLY_INSTRUCTIONS : undefined,
        ...cells.map(cell => cell.why)].filter((line): line is string => !!line))) : null);
  const strip = [
    note,
    // A plugin a bundled build doesn't include says why here, on the page, once for every tool.
    notIncluded ? h('p.plugin-whole-hint', { id: 'plugin-not-included' }, notIncluded) : null,
    waiting.length ? h('p.plugin-whole-hint', { id: 'plugin-parts-waiting' }, waitingWords(view, entry, plugin.name, waiting)) : null,
    // A plugin of instruction files alone: ticking a box would install files no tool reads.
    onlyIns ? h('p.plugin-whole-hint', { id: 'plugin-only-instructions' }, ONLY_INSTRUCTIONS) : null,
    compatBatchBar(ctx, pageKey),
    ...(cells.length ? view.tools.flatMap(tool => yourLines(ctx, tool)) : []),
    cells.find(cell => cell.question)?.question ?? null,
  ].filter((el): el is HTMLElement => !!el);
  return { lead: [row, ...(strip.length ? [h('div.plugin-whole-strip', {}, ...strip)] : [])], tools: cells.length ? view.tools : [] };
}

/**
 * The plugin's row in a grid of its own, named Plugin, under its head (`lead`, pluginPage): where the page draws no item grid with
 * every tool's column (a plugin of hooks only, its files being read or not read, or Its items for some tools only).
 */
const wholeGrid = (lead: HTMLElement[], tools: HarnessId[]) => watchGridFocus(h('section.plugin-grid.plugin-whole-grid', {
  'aria-label': 'Plugin', ...(tools.length ? { 'data-cols': String(tools.length) } : {}),
}, ...lead));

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

/** Actual drawn checkbox states under Whole plugin, computed once per tool per draw (never repeating plugin file comparisons per cell). */
function drawnBoxes(view: PluginsView, entry: MarketplaceView, plugin: PluginView, compareTo: string | undefined): Partial<Record<HarnessId, DrawnBox>> {
  const onlyIns = onlyInstructionsNow(entry, plugin);
  const suppressBoxes = onlyIns && !view.tools.some(each => installed(entry, plugin.name, each) || itemsIn(entry, plugin.name, each)) && !entry.switches?.[plugin.name]?.entry?.on;
  const click = clickOn(entry.source, plugin.name);
  return Object.fromEntries(view.tools.map(tool => {
    const marked = markOf(view, entry, plugin, tool, compareTo);
    const box = boxOf(view, entry, plugin.name, tool, marked);
    const blk = marked.mark === 'cannot' && takesPlugins(tool) ? blocked(view, entry, tool) : undefined;
    const installBlockedOnly = !view.switchProblem && !!blk && unavailable(view, entry, plugin.name, tool) === blk;
    const working = market.working?.source === entry.source && market.working.plugin === plugin.name && market.working.tools.includes(tool);
    const reason = suppressBoxes ? ONLY_INSTRUCTIONS : working ? 'Running that tool’s own command…'
      : click?.state === 'waiting' && (!click.tool || click.tool === tool) ? click.said.waiting
      : box.off ?? (onlyIns && !box.ticked ? ONLY_INSTRUCTIONS : pluginBusy(entry.source, plugin.name) ? 'Waiting for another plugin change…' : undefined);
    // Whole-install-only blocks still allow individual item classification even on preview/read-only homes (switches stay disabled via cantChange).
    return [tool, { canAct: !reason, reason, boxBlocked: !box.installOnly && !installBlockedOnly && (box.held || (!!box.off && view.canWrite)), boxOff: box.off }];
  }));
}

/** Real reason a plugin-scoped switch is busy (global app busy, waiting click, or active plugin click). */
function pluginBusyReason(source: string, plugin: string): string | undefined {
  const click = clickOn(source, plugin);
  return app.busy ?? (click && click.state !== 'ended' ? (click.state === 'waiting' ? click.said.waiting : 'Waiting for another plugin change…') : undefined);
}

/** Tier-2 native standalone block: unconfirmed/conflicting whole install, unread plugin record, or switchProblem. */
function nativeWholeBlock(view: PluginsView, entry: MarketplaceView, plugin: string, tool: HarnessId): string | undefined {
  const st = stateOf(entry, plugin, tool), owed = entry.switches?.[plugin]?.tools[tool];
  if (st.state === 'not-known' || st.state === 'held') return st.reason;
  if (view.switchProblem) return view.switchProblem;
  if (!owed || owed.has === 'unknown' || app.home?.pluginRecordsUnread?.includes(tool)) return recordUnread(tool);
  return owed.has === 'whole' ? `${names[tool]} already has ${plugin} installed.` : undefined;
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

/** Count of verified, observed owned standalone items currently On in an uninstalled native tool (presentation-only mixed state for its top box). */
function standaloneOnCount(view: PluginsView, entry: MarketplaceView, plugin: string, tool: HarnessId): number {
  const ids = entry.switches?.[plugin]?.entry?.alone?.[tool];
  if (!ids?.length || !takesPlugins(tool) || installed(entry, plugin, tool) || nativeWholeBlock(view, entry, plugin, tool)) return 0;
  let count = 0;
  for (const id of ids) {
    const at = id.indexOf(':'), kind = at > 0 ? id.slice(0, at) : '', key = at > 0 ? id.slice(at + 1) : '';
    if (kind !== 'skill' && kind !== 'agent' && kind !== 'mcp') continue;
    const owned = ownedStandalone(view, entry, plugin, { kind, key }, tool);
    if (owned && owned.item.on && owned.cell === 'switch' && !switchDrawn(owned.row, owned.item, tool).out
      && owned.row.hashes?.[tool] !== undefined && loadsFrom(owned.row, owned.item, tool) === 'central-knot') count++;
  }
  return count;
}

/** Verified structured direct local-copy clash for an owned standalone native item (On elsewhere, kept out here, direct copy in this tool). */
const hasNativeOwnClash = (entry: MarketplaceView, plugin: string, tool: HarnessId, ref: Pick<PluginItemLine, 'kind' | 'key'>, row: ItemRow, item: LibraryItem) =>
  hasOwnClash(entry, plugin, tool, ref) && harnessIs(row, item, tool) === 'own-copy' && !row.anotherWay?.[tool] && !row.unseen?.[tool]
  && row.hashes?.[tool] !== undefined && item.applied[tool] === undefined;

/**
 * What stands in each of `tools`' place for a linked item line: where the line is linked to the plugin and On, the
 * Library's rule (libraryrow.ts toolSwitch), or `kind` in a tool that holds none of its kind; none on any other line.
 * Read by pluginPage (for fallback Its items rows) and again by stillLinked before a click acts.
 */
function itemCells(entry: MarketplaceView, plugin: string, line: PluginItemLine, tools: HarnessId[]): (ToolSwitch | 'kind')[] | undefined {
  const now = (line.state === 'linked' || line.state === 'update') && line.on !== false ? linkedOn(entry, plugin, line) : undefined;
  return now && tools.map(tool => (holds(tool, line.kind) ? toolSwitch(now.row, now.item, tool) : 'kind'));
}

/** Falls back focus to `fallbackId` (or nearest surviving page control) when a refused switch disappears after reread. */
const restoreFallback = (switchId?: string, fallbackId?: string) => {
  if (!switchId || document.getElementById(switchId)) return;
  const next = [fallbackId, 'plugin-grid-info', 'plugin-items-info', 'plugin-back'].find((id): id is string => !!id && !!document.getElementById(id));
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

/** Shared-folder clashes in a tool (`PluginItemsView clashes`), in their Library sentence, for the Whole plugin row's (i). */
const clashLines = (plugin: PluginView, tool: HarnessId, shared: PluginItemClash[]) => (shared.length
  ? notInWhy(tool, plugin.name, shared.map(clash => ({ name: clash.name, kind: clash.kind, out: 'shared' as const }))) : []);

/** Whether Use the plugin's is offered for a name of his: not the same as the plugin's, and its take can land there. */
const usable = (name: YourName) => !name.same && !name.held;

/**
 * Each row of the item grid by its matched Library line (`kind:key`), with each name of his (PluginItemsView yours) of that kind and
 * key, by tool: said on that row (groupColumns, renderCell). A name with no such row, or whose only row is a fallback Its items row
 * (it has no cell for it), stays in the strip under the plugin's row (yourLines). Worked out once per draw (pluginPage).
 */
function yoursOnRows(entry: MarketplaceView, plugin: string, matched: Record<ItemKind, Map<FilePart, MatchedPart>>) {
  const rows = new Map((['skill', 'agent', 'mcp'] as const).flatMap(kind =>
    [...matched[kind].values()].flatMap(row => (row.line ? [[`${kind}:${row.line.key}`, {} as Partial<Record<HarnessId, YourName>>] as const] : []))));
  for (const [tool, yours] of Object.entries(entry.items?.[plugin]?.yours ?? {}) as [HarnessId, YourName[]][]) {
    for (const name of yours) { const onRow = rows.get(`${name.kind}:${name.key}`); if (onRow) onRow[tool] = name; }
  }
  return rows;
}

/** What taking the plugin's copy does, on its hover and to a screen reader, wherever it is drawn (its row or the strip). */
const takeSaid = (name: YourName, tool: HarnessId) => (name.hasCopy
  ? `Puts the plugin’s ${name.name} in ${names[tool]} in place of yours. Yours is kept as a version, your other tools keep theirs, and Undo gives yours back.`
  : `Puts the plugin’s ${name.name} in ${names[tool]}. Your Library copy is kept as a version, your other tools keep theirs, and Undo gives yours back.`);

/**
 * Take button for a name of his in `tool` (`#ptake-…`, pluginstate.ts usePlugins): `look` and `label` as its place draws it,
 * `named` its accessible name where the label leaves out the item's.
 */
function takeButton({ view, entry, plugin, marketIndex }: PageCtx, tool: HarnessId, name: YourName,
  look: Pick<Parameters<typeof button>[0], 'variant' | 'size'>, label: string, named?: string) {
  const tip = takeSaid(name, tool);
  return button({ ...look, label, name: named, id: `ptake-${marketIndex}-${plugin.name}-${tool}-${name.kind}-${name.key}`, disabled: acting() || !view.canWrite,
    attrs: { title: tip, 'aria-description': tip }, onclick: () => void usePlugins(entry, plugin.name, tool, name) });
}

/**
 * Each name of his in a tool with no row in the grid (PageCtx yours), for the strip under the plugin's row: one he keeps (naming
 * the tool where `hasCopy` confirms a local copy, else the Library), with its take button where it can land there; one the same as the
 * plugin's; else, its take held, yourSaid led by the tool.
 */
function yourLines(ctx: PageCtx, tool: HarnessId) {
  const where = names[tool], strip = (ctx.entry.items?.[ctx.plugin.name]?.yours?.[tool] ?? []).filter(name => !ctx.yours.has(`${name.kind}:${name.key}`));
  return strip.map(name => {
    const local = !!name.hasCopy;
    return h('p.plugin-whole-yours', { 'data-tool': tool },
      usable(name) ? [
        `${local ? `In ${where}` : 'In the Library'}, you keep your own ${name.name}.`,
        takeButton(ctx, tool, name, { size: 'small' }, local ? `Replace yours with the plugin’s ${name.name}` : `Use the plugin’s ${name.name} in ${where}`),
      ]
        : name.same ? `${local ? `In ${where}` : 'In the Library'}, ${yourSaid(name, tool)}` : toolSaid(tool, yourSaid(name, tool)));
  });
}

/** A plugin's page as one file panel place (filepanel.ts pagePlace): unified rows embed Library copy inside `.plugin-file`; fallback Its items rows open under their row. */
const pluginFiles = pagePlace('plugins');
const defaultMarkOf = pluginFiles.markOf!, defaultReveal = pluginFiles.reveal!;
/** Per-render map from open unified Library file-panel id to its row's `pfile-*` toggle id (one Escape owner via pluginFiles). */
const unifiedCopyToggle = new Map<string, string>();
pluginFiles.markOf = id => { const toggle = unifiedCopyToggle.get(id); return toggle ? toggle.replace(/^pfile-/, 'pfile-copy-') : defaultMarkOf(id); };
pluginFiles.reveal = (id, occ) => { const toggle = unifiedCopyToggle.get(id); if (toggle) schedulePreviewSettle(toggle, false); else defaultReveal(id, occ); };

const isLinkedLine = (line: PluginItemLine) => line.state !== 'new' && line.state !== 'not-brought' && line.state !== 'deleted';
/** Unified and fallback rows show live Library navigation and [file] controls only once the item is placed or acted on (never on fresh Put-only siblings). */
const showLibraryActions = (line: PluginItemLine) => isLinkedLine(line) && line.stagedByPutOnly !== true;
const hasOwnClash = (entry: MarketplaceView, plugin: string, tool: HarnessId, ref: Pick<PluginItemLine, 'kind' | 'key'>) =>
  !!entry.items?.[plugin]?.clashes?.some(clash => clash.clash === 'own' && clash.tool === tool && clash.kind === ref.kind && clash.key === ref.key);

/**
 * State sentence for one PluginItemLine (used in both unified rows and the compact fallback Its items section). A line the page's
 * Update would change says what that Update does to it where the Update reads its items (`itemsUpdate`: an update-items op among
 * the page's; a click on it also brings back one deleted here, library.ts A PLUGIN), else only what waits; one whose row's Update
 * waiting says its Library copy's update (`libraryWaits`) says nothing more of it.
 */
function itemLineState(line: PluginItemLine, hasCells: boolean, tools: HarnessId[], itemsUpdate = false, libraryWaits = false): string {
  const out = hasCells ? [] : tools.filter(tool => holds(tool, line.kind) && line.except?.includes(tool)).map(tool => names[tool]);
  // A plugin's item is kept out of each tool a placement never put it in too (library.ts LibraryItem except): not in it.
  // Omit the bare Library `Off` / `Not in …` label where tool-column cells already show each tool's state.
  const where = hasCells ? '' : line.on === false ? 'Off' : out.length ? `Not in ${andList(out)}` : '';
  const said = {
    linked: where, update: libraryWaits ? '' : 'An update is ready', going: 'No longer in the plugin',
    new: itemsUpdate && !libraryWaits && line.canCreate ? 'Update adds it to the Library' : '',
    removed: 'Removed by the plugin’s update, so it is off. Turning it on keeps it as yours',
    deleted: `Deleted here: ${itemsUpdate ? 'Update or a tick brings it back' : 'tick to bring it back'}`, 'not-brought': `Not brought in: ${line.why ?? ''}`,
    alike: 'Yours, the same as the plugin’s: its switch leaves yours as it is',
  }[line.state];
  const does = itemsUpdate && !libraryWaits ? (UPDATE_DOES as Partial<Record<PluginItemLine['state'], string>>)[line.state] : undefined;
  return [does ? `${said}: ${does}` : said, line.state === 'update' ? where : ''].filter(Boolean).join(' · ');
}
/** What the page's Update does to a line waiting for it (itemLineState), where that Update reads the plugin's items. */
const UPDATE_DOES = { update: 'Update brings it in', going: 'Update turns it off' };
/** Whether the page's Update reads the plugin's items (an update-items op): what it does to a waiting Library line. */
const readsItems = (updates: PluginOp[]) => updateReach(updates).items;

/** Library file mark for a linked or deleted item (used directly on residual Its items rows and as target/key for unified inline Library copy). */
function libraryMark(line: PluginItemLine): FileMark | undefined {
  return showLibraryActions(line) ? itemFile(pluginFiles, pageOfPart[line.kind], line.key)
    : line.state === 'deleted' ? keptFile(pluginFiles, pageOfPart[line.kind], line.key) : undefined;
}

/** Candidate Library key for one FilePart matching atlink.ts & pluginlibrary.ts when offeredItems is absent or for installed-only copies. */
function partCandidateKey(kind: ItemKind, part: FilePart, pluginName: string): string {
  if (kind === 'mcp') return itemKey(part.name);
  const leaf = part.key === '.' ? pluginName : part.key.split('/').at(-1)!;
  return itemKey(kind === 'agent' ? nameOfFile(leaf) : leaf);
}

interface CompatToolBatch {
  tool: HarnessId;
  why: string;
  shortWhy: string;
  eligible: { kind: ItemKind; name: string }[];
  eligibleWritable: number;
  placed: { kind: ItemKind; name: string }[];
  conflicts: { kind: ItemKind; name: string; why: string }[];
  incompatible: { kind: ItemKind; name: string; why: string }[];
  unseen: { kind: ItemKind; name: string; why: string }[];
}
interface CompatBatchSummary {
  tools: CompatToolBatch[];
  nonItemNote?: string;
  nonItemShort?: string;
  canWrite: boolean;
  currentDetail: boolean;
}

/**
 * Pure per-tool batch plan for whole-plugin-blocked native tools (`individual-only`), computed strictly from live
 * `decideCell` verdicts over actual offered/linked rows plus unmatched active standalone rows (never raw manifest counts).
 */
function compatBatchPlan(ctx: PageCtx, matched: Record<ItemKind, Map<FilePart, MatchedPart>>, unmatched: readonly PluginItemLine[]): CompatBatchSummary | undefined {
  const { view, entry, plugin, detail } = ctx;
  const onlyIns = onlyInstructionsNow(entry, plugin);
  if (!detail || !detail.offered || detail.offeredItems === undefined || detail.problem || plugin.gone || noLongerOffered(entry, plugin) || waitsToMove(entry, plugin.name) || onlyIns) return undefined;
  const targets = pluginCoverage(view, entry, plugin, onlyIns, detail).filter(c => c.mode === 'individual-only');
  if (!targets.length) return undefined;
  const currentDetail = hasCurrentDetail(pluginKey(entry.source, plugin.name));
  const tools: CompatToolBatch[] = targets.map(tc => {
    const eligible: CompatToolBatch['eligible'] = [];
    let eligibleWritable = 0;
    const placed: CompatToolBatch['placed'] = [];
    const conflicts: CompatToolBatch['conflicts'] = [];
    const incompatible: CompatToolBatch['incompatible'] = [];
    const unseen: CompatToolBatch['unseen'] = [];
    const isConflictLine = (line?: PluginItemLine) =>
      !!line && (line.state === 'alike' || (line.state === 'not-brought' && (line.why === 'you keep your own' || line.why === 'another source has it')));
    for (const kind of ['skill', 'agent', 'mcp'] as const) {
      const kindView = app.home?.[pageOfPart[kind]];
      const kindUnread = !!kindView?.unread?.includes(tc.tool);
      for (const match of matched[kind].values()) {
        // Skip non-item docs (e.g. README inside agents/) that have neither an authoritative offered entry nor a Library line.
        if (!match.offered && !match.line) continue;
        const cell = decideCell(ctx, 'unified', kind, tc.tool, { match, canOffer: true, currentDetail });
        const itemName = match.offered?.name ?? match.line?.name ?? match.part.name;
        const itemKeyVal = match.offered?.key ?? match.line?.key;
        const libItem = itemKeyVal && kindView?.library && Object.hasOwn(kindView.library, itemKeyVal) ? kindView.library[itemKeyVal] : undefined;
        const facts = itemKeyVal ? kindView?.items.find(each => each.key === itemKeyVal) : undefined;
        if (libItem?.deleted) {
          incompatible.push({ kind, name: itemName, why: 'Deleted in Library (use the item switch to bring it back)' });
          continue;
        }
        if (cell.look.look === 'switch') {
          if (cell.look.act === 'linked' && cell.look.state === 'on') placed.push({ kind, name: itemName });
          else {
            eligible.push({ kind, name: itemName });
            if (!cell.look.disabled) eligibleWritable++;
          }
        } else if (kindUnread || !!facts?.unseen?.[tc.tool] || cell.look.hover === 'Reading…' || cell.look.hover.includes('couldn’t be read')) {
          unseen.push({ kind, name: itemName, why: cell.look.hover });
        } else if (
          (cell.look.look === 'quiet' && (cell.look.dataCell === 'own-copy' || cell.look.dataCell === 'another-way'))
          || (cell.look.look === 'dash' && (cell.look.dataCell === 'own-copy' || isConflictLine(match.line) || cell.look.hover.startsWith('Another source has ')))
        ) {
          conflicts.push({ kind, name: itemName, why: cell.look.hover });
        } else {
          incompatible.push({ kind, name: itemName, why: cell.look.hover });
        }
      }
    }
    // Include any residual active standalone items dropped by a newer catalog so Remove N matches removeBatchAlone 100%.
    for (const line of unmatched) {
      const owned = ownedStandalone(view, entry, plugin.name, line, tc.tool);
      if (owned && owned.item.on && owned.cell === 'switch' && !switchDrawn(owned.row, owned.item, tc.tool).out) {
        placed.push({ kind: line.kind, name: line.name });
      }
    }
    return { tool: tc.tool, why: tc.why ?? '', shortWhy: tc.shortWhy ?? tc.why ?? '', eligible, eligibleWritable, placed, conflicts, incompatible, unseen };
  });
  if (!tools.some(t => t.eligible.length + t.placed.length + t.conflicts.length + t.incompatible.length + t.unseen.length > 0)) return undefined;
  const outputStylesCount = detail.outputStyles?.length ?? 0;
  const nonItems = [
    detail.hooks.length ? plural(detail.hooks.length, 'hook') : '',
    detail.commands.length ? plural(detail.commands.length, 'command') : '',
    detail.lspServers.length ? plural(detail.lspServers.length, 'language server') : '',
    outputStylesCount ? plural(outputStylesCount, 'output style') : '',
    detail.bin ? 'bin/ programs' : '',
  ].filter(Boolean);
  const singleNonItem = nonItems.length === 1 && !detail.bin
    && (detail.hooks.length === 1 || detail.commands.length === 1 || detail.lspServers.length === 1 || outputStylesCount === 1);
  const nonItemShort = nonItems.length ? `${andList(nonItems)} ${singleNonItem ? 'doesn’t' : 'don’t'} transfer with individual items` : undefined;
  const nonItemNote = nonItemShort ? `${nonItemShort} (only whole-plugin installs load them).` : undefined;
  return { tools, nonItemNote, nonItemShort, canWrite: view.canWrite && !viewStopped(view), currentDetail };
}

/** On-page batch coverage bar for whole-plugin-blocked native tools, with key effects visible and item breakdown behind Details. */
function compatBatchBar(ctx: PageCtx, pageKey: string): HTMLElement | null {
  const plan = ctx.compat;
  if (!plan?.tools.length) return null;
  const { view, entry, plugin } = ctx;
  const busy = pluginBusy(entry.source, plugin.name) || !!acting();
  const disabled = busy || !plan.canWrite || !plan.currentDetail;
  const disabledWhy = !plan.canWrite ? (viewStopped(view) ?? PREVIEW_ONLY) : !plan.currentDetail ? 'Reading plugin files…' : undefined;
  const groupedWhy = [...groupBy(plan.tools, t => t.shortWhy || t.why || 'unavailable').values()].map(group => {
    const why = group[0]!.shortWhy || group[0]!.why;
    return `Whole plugin unavailable in ${andList(group.map(t => names[t.tool]))}${why ? ` (${why})` : ''}.`;
  }).join(' ');
  const withEligible = plan.tools.filter(t => t.eligible.length > 0);
  const withPlaced = plan.tools.filter(t => t.placed.length > 0);
  const allEligibleBlocked = withEligible.length > 0 && withEligible.every(t => t.eligibleWritable === 0);
  const detailsOpen = shownFolds?.key === pageKey && !!shownFolds.folds.compat;
  const toggleDetails = () => {
    if (shownFolds?.key === pageKey) shownFolds.folds.compat = !detailsOpen;
    rerender();
  };
  const coverageLine = (t: CompatToolBatch) => {
    const totalCompat = t.placed.length + t.eligible.length;
    const parts = [
      totalCompat > 0 ? `${t.placed.length} of ${totalCompat} compatible ${totalCompat === 1 ? 'item' : 'items'} on` : '0 compatible items',
      t.conflicts.length ? `${plural(t.conflicts.length, 'conflict')} kept` : '',
      t.incompatible.length ? `${t.incompatible.length} incompatible` : '',
      t.unseen.length ? `${t.unseen.length} unreadable` : '',
    ].filter(Boolean).join(' · ');
    return h('div.plugin-compat-tool', { 'data-compat-tool': t.tool }, h('strong', {}, `${names[t.tool]}: `), parts);
  };
  const putAllTip = disabledWhy ?? `Places compatible individual items in ${andList(withEligible.map(t => names[t.tool]))}. Existing personal copies stay untouched; Undo reverses it.`;
  const removeAllTip = disabledWhy ?? `Removes individual items placed from ${plugin.name} in ${andList(withPlaced.map(t => names[t.tool]))}. Personal copies stay untouched; Undo puts them back.`;
  return h('div.plugin-compat-bar', { id: 'plugin-compat-bar', role: 'region', 'aria-label': 'Compatible individual items' },
    h('div.plugin-compat-head', {}, icon('layers', 14, 'tone-faint'), h('span.plugin-compat-why', {}, groupedWhy)),
    h('div.plugin-compat-coverage', {},
      ...plan.tools.map(coverageLine),
      plan.nonItemShort ? h('div.plugin-compat-tool', {}, `${plan.nonItemShort}.`) : null),
    h('div.plugin-compat-actions', {},
      withEligible.length > 1 ? button({
        variant: 'primary', size: 'small', id: 'plugin-compat-place-all',
        label: `Put compatible items in ${andList(withEligible.map(t => names[t.tool]))}`,
        disabled: disabled || allEligibleBlocked, attrs: { title: putAllTip, 'aria-description': putAllTip },
        onclick: () => turnPlugin(entry, plugin.name, 'place-items', undefined, undefined, undefined, withEligible.map(t => t.tool)),
      }) : null,
      ...withEligible.map(t => {
        const tip = disabledWhy ?? `Put ${t.eligible.map(i => i.name).join(', ')} in ${names[t.tool]}. Personal copies stay untouched; Undo reverses it.`;
        return button({
          variant: withEligible.length === 1 ? 'primary' : 'outline', size: 'small', id: `plugin-compat-place-${t.tool}`,
          label: `Put ${t.eligible.length} in ${names[t.tool]}`,
          disabled: disabled || t.eligibleWritable === 0, attrs: { title: tip, 'aria-description': tip },
          onclick: () => turnPlugin(entry, plugin.name, 'place-items', t.tool),
        });
      }),
      withPlaced.length > 1 ? button({
        variant: 'outline', size: 'small', id: 'plugin-compat-remove-all',
        label: `Remove from ${andList(withPlaced.map(t => names[t.tool]))}`,
        disabled, attrs: { title: removeAllTip, 'aria-description': removeAllTip },
        onclick: () => turnPlugin(entry, plugin.name, 'remove-items', undefined, undefined, undefined, withPlaced.map(t => t.tool)),
      }) : null,
      ...withPlaced.map(t => {
        const tip = disabledWhy ?? `Remove ${plural(t.placed.length, 'individual item')} from ${names[t.tool]}. Personal copies stay untouched; Undo puts them back.`;
        return button({
          variant: 'outline', size: 'small', id: `plugin-compat-remove-${t.tool}`,
          label: `Remove ${t.placed.length} from ${names[t.tool]}`,
          disabled, attrs: { title: tip, 'aria-description': tip },
          onclick: () => turnPlugin(entry, plugin.name, 'remove-items', t.tool),
        });
      }),
      button({
        variant: 'link', size: 'micro', id: 'plugin-compat-details-toggle',
        label: detailsOpen ? 'Hide details' : 'Details',
        attrs: { 'aria-expanded': String(detailsOpen) },
        onclick: toggleDetails,
      })),
    detailsOpen ? h('div.plugin-compat-details', { id: 'plugin-compat-details' },
      plan.tools.map(t => h('div.plugin-compat-detail-tool', {},
        h('strong', {}, names[t.tool]),
        t.placed.length ? h('div', {}, `Active: ${andList(t.placed.map(i => i.name))}`) : null,
        t.eligible.length ? h('div', {}, `Ready to place: ${andList(t.eligible.map(i => i.name))}`) : null,
        t.conflicts.length ? h('div.plugin-compat-detail-skip', {}, `Conflicts kept untouched: ${t.conflicts.map(c => `${c.name} (${c.why.replace(/\.$/, '')})`).join('; ')}`) : null,
        t.incompatible.length ? h('div.plugin-compat-detail-skip', {}, `Incompatible: ${t.incompatible.map(i => `${i.name} (${i.why.replace(/\.$/, '')})`).join('; ')}`) : null,
        t.unseen.length ? h('div.plugin-compat-detail-skip', {}, `Unreadable right now: ${t.unseen.map(u => `${u.name} (${u.why.replace(/\.$/, '')})`).join('; ')}`) : null)),
      plan.nonItemNote ? h('div.plugin-compat-detail-note', {}, plan.nonItemNote) : null,
      h('div.plugin-compat-detail-note', {}, 'Existing personal copies are never silently replaced. Undo reverses batch placement or removal.')) : null);
}

interface PageCtx {
  view: PluginsView;
  entry: MarketplaceView;
  plugin: PluginView;
  detail?: PluginDetail;
  marketIndex: number;
  compareTo?: string;
  /** What Update runs (pluginparts.ts updateOps; none where the home can't be written): the Whole plugin row's one Update, and what a row says it does there (Update waiting, a waiting Library line). */
  updates: PluginOp[];
  /** Whole plugin box state computed once per tool per draw (never repeating plugin file comparisons per cell). */
  boxes: Partial<Record<HarnessId, DrawnBox>>;
  /** Actual `boxOf` verdict for Claude Code without transient UI busy state, used for Take apart eligibility. */
  claudeBox?: ReturnType<typeof boxOf>;
  /** Precomputed O(N)-once-per-draw Claude Code Take apart evaluator shared across skill rows on this draw. */
  takeApart?: ReturnType<typeof claudeTakeApartIndex>;
  /** Each name of his on its row in the item grid, by the row's `kind:key`, then tool; the rest are in the strip (yoursOnRows, once per draw). */
  yours: ReturnType<typeof yoursOnRows>;
  /** Pure batch plan for whole-plugin-blocked native tools, derived from unified `decideCell` verdicts. */
  compat?: CompatBatchSummary;
}

interface MatchedPart { part: FilePart; offered?: OfferedPart; key?: string; isOffered: boolean; uniqueOffer: boolean; line?: PluginItemLine; file?: FileMark }

/** Matches one group's FileParts against authoritative offeredItems and PluginItemLines (each line consumed at most once; ambiguous duplicate keys stay unmatched for fallback). */
function matchGroup(kind: ItemKind, parts: FilePart[], detail: PluginDetail, pluginName: string, lines: PluginItemLine[], consumed: Set<PluginItemLine>): Map<FilePart, MatchedPart> {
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
    hit.file = libraryMark(line);
  }
  for (const row of rows) {
    // Only authoritative offeredItems grant keys for unlinked pre-install placement (no speculative guessed-key fallback).
    if (!row.line && row.offered && authCounts.get(row.offered.key) === 1) row.key = row.offered.key;
  }
  return new Map(rows.map(row => [row.part, row]));
}

type ResidualRow = { line: PluginItemLine; hasCells: boolean; hasItemCells: boolean; file?: FileMark };

/** Resolves linked-On or owned-standalone Library route facts for one `(line, tool)` cell. */
function resolveLinked({ view, entry, plugin }: PageCtx, line: PluginItemLine, tool: HarnessId): LinkedCellData | undefined {
  const native = takesPlugins(tool), pageKind = pageOfPart[line.kind];
  const owned = native ? ownedStandalone(view, entry, plugin.name, line, tool) : undefined;
  const found = owned ?? (!native && (line.state === 'linked' || line.state === 'update') && line.on !== false ? linkedOn(entry, plugin.name, line) : undefined);
  if (!found) return undefined;
  const cell = owned ? owned.cell : holds(tool, line.kind) ? toolSwitch(found.row, found.item, tool) : 'kind' as const;
  const drawn = found.item.on ? switchDrawn(found.row, found.item, tool) : undefined;
  const alert = drawn && !['current', 'kept-out', 'none'].includes(drawn.is)
    ? libraryPages[pageKind].say.harnessLine(found.row, found.item, tool, names[tool]) : undefined;
  return {
    row: found.row, item: found.item, cell, drawn, alert: alert || undefined,
    copyWord: libraryPages[pageKind].words.copy,
    clashEligible: found.item.on && cell === 'own-copy' && (native ? hasNativeOwnClash(entry, plugin.name, tool, line, found.row, found.item) : hasOwnClash(entry, plugin.name, tool, line)),
    aloneOff: native && !found.item.on && cell === 'switch' ? aloneOffBlock(found.row, found.item, tool, line.kind, line.name) : undefined,
  };
}

/** Runs `cellLook` once for one cell on a unified or fallback row; `cellLook` alone decides route precedence. */
function decideCell(ctx: PageCtx, mode: 'unified' | 'fallback', kind: ItemKind, tool: HarnessId, opts: { match?: MatchedPart; line?: PluginItemLine; canOffer?: boolean; currentDetail?: boolean }) {
  const { view, entry, plugin, detail, marketIndex, boxes } = ctx;
  const part = opts.match?.part, line = opts.line ?? opts.match?.line;
  const wholeReason = mode === 'unified' && takesPlugins(tool) ? nativeWholeBlock(view, entry, plugin.name, tool) : undefined;
  const owed = entry.switches?.[plugin.name]?.tools[tool];
  const wholeBlock = wholeReason ? { reason: wholeReason, unread: !owed || owed.has === 'unknown' || !!app.home?.pluginRecordsUnread?.includes(tool) } : undefined;
  const linked = line ? resolveLinked(ctx, line, tool) : undefined;
  const offer = mode === 'unified' && !linked && opts.match
    ? { ...opts.match, canOffer: !!opts.canOffer, currentDetail: !!opts.currentDetail, lineState: line ? itemLineState(line, false, [tool]) : undefined } : undefined;
  const detailKey = pluginKey(entry.source, plugin.name);
  const takeApart = mode === 'unified' && kind === 'skill' && tool === 'claude-cli' && opts.match?.offered && ctx.takeApart
    ? (through: PluginItemAt) => {
      const offered = opts.match!.offered!;
      const asks = takeApartAskKey('page', entry.source, plugin.name, offered.key, part!.key);
      // Keep the switch On while this row's own question is re-reading detail, without offering on stale detail otherwise.
      if (!opts.currentDetail && !(market.asking === asks && market.details.get(detailKey)?.reading)) return undefined;
      const plan = ctx.takeApart!(through, offered);
      return plan ? { key: offered.key, name: offered.name, plan } : undefined;
    }
    : undefined;
  const look = cellLook({
    mode, kind, tool, view, entry, plugin, marketIndex, part, line, detail, home: app.home, wholeBlock, linked, offer, takeApart,
    drawnBox: boxes[tool]!, cantChange: cantChange(view, pageOfPart[kind]), acting: acting(),
    busyReason: pluginBusyReason(entry.source, plugin.name) ?? lineBusy(plugin.name, entry.name, tool),
  });
  return { tool, look, linked, offer, line, part };
}
type ResolvedCell = ReturnType<typeof decideCell>;

/**
 * Renders one item cell in strictly one of three looks: live switch, quiet word, or inactive dash (`–`). A word or a dash is a mark
 * of its own (dom.ts infoMark, `#pcellwhy-<rowId>-<tool>`, reached by hover, focus and click; it acts on nothing): On or Off after
 * the plugin mark where a plugin has it in that tool, its card the cell's reason, ending with what is said of a name of his there (`yours`).
 */
function renderCell({ view, entry, plugin }: PageCtx, kind: ItemKind, { tool, look, linked, offer, line, part }: ResolvedCell, fallbackId: string, rowId: string, yours?: YourName, openTakeApart?: () => void): HTMLElement {
  const where = names[tool], pageKind = pageOfPart[kind];
  if (look.look !== 'switch') {
    const cls = look.look === 'quiet' ? (look.dataCell === 'plugin-off' ? '.item-cell-muted' : '.skill-switch-active') : '';
    const word = look.look === 'quiet' ? look.text : '–', withMark = look.dataCell === 'with-plugin' || look.dataCell === 'plugin-off';
    const card = !yours ? look.hover
      : look.hover.startsWith('Not brought in: you keep your own') ? sentences([yourSaid(yours, tool)])
      : sentences([look.hover, yourSaid(yours, tool)]);
    return h(`span.skill-switch.item-cell-why${cls}`, { 'data-cell': look.dataCell, 'data-tool': tool, 'data-tool-label': where },
      infoMark(`pcellwhy-${rowId}-${tool}`, `${line?.name ?? part?.name ?? ''} in ${where}${look.look === 'quiet' ? `: ${word}` : ''}`, card,
        { face: withMark ? [icon('puzzle', 12, 'tone-faint'), word] : word, look: 'item-cell-mark' }));
  }
  const drawnHome = app.home?.home === view.home ? view.home : '', disabled = !!look.disabled;
  let attrs: Record<string, unknown> | undefined;
  let onchange: () => void;
  if (look.act === 'skill') {
    onchange = () => void applyPluginOps([{ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, skill: part!.name, action: look.state === 'on' ? 'skill-off' : 'skill-on' }]);
  } else if (look.act === 'part') {
    onchange = () => void applyPluginOps([{ ...look.target, tool, action: look.state === 'on' ? 'part-off' : 'part-on' }]);
  } else if (look.act === 'take-apart') {
    onchange = () => { if (!disabled) openTakeApart?.(); };
  } else if (look.act === 'linked') {
    const drawn = linked!.drawn;
    attrs = drawn && !disabled ? endsOnHover(look.label, () => [{ kind: pageKind, changes: [rowClicks.inHarness(linked!.row, linked!.item, tool, !drawn.out)] }]) : undefined;
    onchange = () => drawn && flipInHarness(pageKind, line!.key, line!.name, tool, drawn, {
      still: () => stillLinked(drawnHome, entry, plugin.name, line!, tool, { switchId: look.id, fallbackId }),
      said: notIn => (notIn.includes(tool) ? libraryPages[pageKind].say.said.inHarness(line!.name, tool, !drawn.out, true, true)
        : `${line!.name}: ${drawn.out ? 'put in' : 'taken out of'} ${where}.`),
    });
  } else if (look.act === 'alone-off') {
    attrs = !disabled ? endsOnHover(look.label, () => [{ kind: pageKind, changes: [rowClicks.onOnly(linked!.row, linked!.item, tool)] }]) : undefined;
    onchange = () => { if (!disabled) turnAloneOn(drawnHome, entry, plugin.name, line!, tool, look.id, fallbackId); };
  } else {
    onchange = () => { if (!disabled) turnPlugin(entry, plugin.name, 'let-in', tool, undefined, { kind, key: offer!.offered!.key, name: offer!.offered?.name ?? line?.name ?? part!.name, switchId: look.id, fallbackId }); };
  }
  return h(`span.skill-switch${look.state === 'on' ? '.skill-switch-active' : ''}`, { 'data-state': look.state, 'data-tool': tool, 'data-tool-label': where, ...(look.alert ? { title: look.alert } : {}) },
    switchToggle({ on: look.state === 'on', label: look.label, disabled, id: look.id, attrs, onchange }),
    look.alert ? icon('circle-alert', 13, 'skill-switch-alert') : null);
}

/** Fixed-width trailing slot so tool columns stay aligned, holding the row's (i) where `reasons` has a line (an item row's: rowReasons, its switches that can't be pressed). */
const rowReasonsSlot = (id: string, itemName: string, reasons: string[]) => (reasons.length
  ? h('span.plugin-row-why-slot', {}, infoMark(id, `${itemName} in each tool`, reasons, { face: icon('info', 13), look: 'plugin-row-why' }))
  : h('span.plugin-row-why-slot', { 'aria-hidden': 'true' }));

/**
 * A clash's buttons on the row's line, one per clashing tool among the row's cells: Replace <Tool>’s copy with the plugin’s, saying
 * the replacement before the click; what is kept and Undo on its hover.
 */
function clashButtons({ view, entry, plugin, marketIndex }: PageCtx, cells: readonly ResolvedCell[], fallbackId: string): HTMLElement[] {
  const clashes = cells.filter((cell): cell is ResolvedCell & { look: Extract<CellLook, { look: 'quiet' }> & { clash: { disabled: boolean | string } } } =>
    cell.look.look === 'quiet' && !!cell.look.clash);
  const drawnHome = app.home?.home === view.home ? view.home : '';
  return clashes.map(({ tool, look, linked, line }) => {
    const ref = line!, pageKind = pageOfPart[ref.kind], where = names[tool], dis = look.clash.disabled;
    const id = `pclash-${marketIndex}-${plugin.name}-${tool}-${ref.kind}-${ref.key}`;
    const title = dis ? (typeof dis === 'string' ? dis : !view.canWrite ? view.reason ?? PREVIEW_ONLY : 'Reading…')
      : `Replaces ${where}’s ${ref.name}; ${where}’s copy is kept as a version, and Undo puts it back.`;
    return button({
      variant: 'link', size: 'micro', label: `Replace ${where}’s copy with the plugin’s`, id, disabled: !!dis,
      attrs: { title, 'aria-label': `Replace ${where}’s copy with the plugin’s ${ref.name}`, 'aria-description': title },
      onclick: () => linked?.drawn && !dis && flipInHarness(pageKind, ref.key, ref.name, tool, linked.drawn, {
        still: () => stillLinked(drawnHome, entry, plugin.name, ref, tool, { clash: true, switchId: id, fallbackId }),
        said: historySaid(pageKind, ref.key, ref.name, tool),
      }),
    });
  });
}

/** What a box does, first in the key (leadHead) where the row has boxes. */
const BOX_WORDS = 'In Claude Code, Copilot CLI, and Codex, boxes install or turn the whole plugin on or off. In Pi, OpenCode, and Antigravity, boxes put its items in or take them out.';
/** The Whole plugin group's title on this page (describes the boxes; Key describes item controls). */
const WHOLE_HERE = 'These tools take a whole plugin: its box installs it or turns it on or off.';

/**
 * A sticky `.plugin-grid-head`'s two halves: `left` at its start; at its end the tools' names (hidden from screen readers: each cell
 * names its tool) and a spacer for the row-end slot, with, where `grouped` and both kinds of tool are here, the list's column
 * groups over them (COLUMN_GROUPS), each as wide as its tools, its words read aloud.
 */
function headParts(left: (HTMLElement | null)[], tools: HarnessId[], grouped = false): (HTMLElement | null)[] {
  const whole = tools.filter(takesPlugins).length, firstItems = tools.find(tool => !takesPlugins(tool));
  const split = grouped && whole > 0 && !!firstItems;
  const toolNames = tools.length ? h('span.skill-switches', { 'aria-hidden': 'true' },
    tools.map(tool => h(`span.skill-switch-head${split && tool === firstItems ? '.plugin-col-items-start' : ''}`, { title: names[tool] },
      h('span.skill-switch-tool', {}, brandMark(tool, 14), h('span.skill-switch-full', {}, names[tool]), h('span.skill-switch-short', {}, shortNames[tool])))),
    h('span.plugin-row-why-slot', { 'aria-hidden': 'true' })) : null;
  const group = (name: string, title: string, span: number, extra = '') => {
    const el = h(`span.plugin-head-group${extra}`, { title, 'aria-description': title }, name);
    el.style.setProperty('flex-grow', String(span));
    return el;
  };
  return [h('span.plugin-head-label', {}, ...left), split ? h('span.plugin-head-cols', {},
    h('span.plugin-head-groups', {}, group(COLUMN_GROUPS.whole.name, WHOLE_HERE, whole), group(COLUMN_GROUPS.items.name, COLUMN_GROUPS.items.title, tools.length - whole, '.plugin-col-items-start'),
      h('span.plugin-row-why-slot', { 'aria-hidden': 'true' })), toolNames) : toolNames];
}

/** The sticky head of a grid that doesn't hold the plugin's row: its title, an optional (?), its tools' names. */
const gridHead = (title: string, tools: HarnessId[], info: HTMLElement | null = null) =>
  h('div.plugin-grid-head', { 'data-info-block': true }, ...headParts([h('h3', {}, title), info], tools));

/** The page's jump links, each a section's name (contentsBlock `jumps`), a quiet dot before each but a line's first (style.css). */
const jumpNav = (jumps: { id: string; label: string }[]) => h('nav.plugin-jumps', { 'aria-label': 'Jump to section' }, h('span.plugin-jumps-in', {}, jumps.map(jump =>
  h('button.plugin-jump-link', { type: 'button', id: `pjump-${jump.id}`, onclick: () => jumpToSection(jump.id) }, jump.label))));

/**
 * The head of the grid that holds the plugin's row, filled once every grid is drawn: at its start Jump to and the jumps where
 * there are two or more (the words Jump to: left out where the columns are compact, style.css), then the key (`keyLines`: what a
 * box does, what the Items grid drew, Cowork's way), separated from the jumps as `Key (?)` (or `What the marks mean (?)` where no
 * jumps stand beside it); no title, the grid's aria-label names it; at its end the column groups and the tools' names (headParts).
 */
function leadHead(head: HTMLElement, jumps: { id: string; label: string }[], keyLines: string[], tools: HarnessId[]) {
  const hasJumps = jumps.length > 1;
  const named = { face: [hasJumps ? 'Key' : 'What the marks mean', icon('circle-question-mark', 14)], look: 'plugin-key-named' };
  const key = keyLines.length ? infoMark('plugin-grid-info', 'what the marks mean', keyLines, named) : null;
  head.append(...headParts([h('span.plugin-head-lead', {}, hasJumps ? [h('span.section-jump-lead', {}, 'Jump to:'), jumpNav(jumps)] : null,
    key ? (hasJumps ? h('span.plugin-head-key', {}, key) : key) : null)], tools, true).filter((el): el is HTMLElement => !!el));
}

/**
 * Compact fallback Its items section: rendered ONLY when detail is loading/unavailable, items.problem exists,
 * or residual lines (removed, unmatched deleted, ambiguous keys, or offline owned native items) were not represented in unified rows.
 * `lead`: the head, the plugin's row and its strip, where its `tools` are every tool's column (pluginPage); its own title and (?)
 * then head its list under the strip, as Skills (2) heads its, and the head names the tools even where no residual line has cells.
 */
function itemsSection(ctx: PageCtx, residual: ResidualRow[], tools: HarnessId[], open: { mark: FileMark; panel: HTMLElement } | undefined, hasUnified: boolean, hasFilesBelow: boolean, lead: HTMLElement[] = []) {
  const { entry, plugin, marketIndex } = ctx;
  const items = entry.items?.[plugin.name], itemTools = tools.filter(tool => !takesPlugins(tool));
  if (!items || !tools.length || (!items.problem && !residual.length)) return null;
  const card = hasUnified
    ? 'Other items Central Knot keeps for this plugin that aren’t listed in its files below.'
    : `Central Knot’s copies of the plugin’s skills, agents and MCP servers, turned on one by one in tools that take no plugins.${hasFilesBelow ? ' The plugin’s own files are listed below.' : ''}`;
  // Its head names the tools' columns where some residual line has cells, or where the plugin's row is in it.
  const drawsColumns = residual.some(row => row.hasCells) || lead.length > 0;
  const info = infoMark('plugin-items-info', 'Its items', card);
  return watchGridFocus(h('section.plugin-grid.plugin-items-section', {
    'aria-label': 'Its items',
    ...(drawsColumns ? { 'data-cols': String(tools.length) } : {}),
  },
    ...(lead.length ? [...lead, h('div.plugin-group-head', { 'data-info-block': true }, h('h4', {}, 'Its items'), info)] : [gridHead('Its items', drawsColumns ? tools : [], info)]),
    items.problem ? h('div.plugin-problem-row', {},
      h('p.plugin-muted', {}, `${items.problem.replace(/^Its files /, 'The plugin’s files ')}${residual.length ? ' These are the copies saved in the Library.' : ''}`),
      button({ variant: 'link', size: 'micro', label: 'Try again', id: 'plugin-items-retry', disabled: acting() || market.read.state === 'reading', onclick: () => void loadPlugins(true, app.home?.readId) })) : null,
    residual.length ? h('ul.plugin-outcome-list.plugin-items-list', {}, residual.flatMap(({ line, hasCells, hasItemCells, file }) => {
      const panel = open && open.mark === file ? open.panel : null;
      const fallback = file?.mark.id ?? 'plugin-items-info';
      const resolved = hasCells ? tools.map(tool => decideCell(ctx, 'fallback', line.kind, tool, { line })) : [];
      const clashes = hasCells ? clashButtons(ctx, resolved, fallback) : [];
      const reasons = hasCells ? rowReasons(tools, resolved.map(cell => cell.look)) : [];
      const whatText = itemLineState(line, hasCells, itemTools, readsItems(ctx.updates)), rowId = `${marketIndex}-${plugin.name}-${line.kind}-${line.key}`;
      return [h(`li.plugin-outcome-row${hasCells ? '.with-end' : ''}${panel ? '.file-anchored' : ''}`, { 'data-key': `${line.kind}:${line.key}` },
        h('span.plugin-items-name', {}, `${partWords[line.kind][0]} `, showLibraryActions(line)
          ? h('button.inline-link.plugin-part-link', { type: 'button', title: `Open ${line.name} in the Library`, onclick: () => openKind(pageOfPart[line.kind], { key: line.key }) }, h('code.plugin-name', {}, line.name))
          : h('code.plugin-name', {}, line.name), file?.mark),
        h('span.plugin-outcome-what', {},
          whatText ? h('span.plugin-part-note', {}, whatText) : null,
          clashes.length ? h('span.plugin-part-actions', {}, dotted(clashes)) : null),
        hasCells ? h('span.skill-switches', {},
          ...resolved.map(cell => renderCell(ctx, line.kind, cell, fallback, rowId)),
          rowReasonsSlot(`pwhy-item-${rowId}`, line.name, reasons)) : null),
        panel ? h('li.plugin-item-file', {}, panel) : null];
    })) : null));
}

/** Reason a globally-Off owned standalone native row cannot silently re-enable (unseen/unread, another way, or local own copy). */
function aloneOffBlock(row: ItemRow, item: LibraryItem, tool: HarnessId, kind: ItemKind, name: string): { cell: 'cannot' | 'another-way' | 'own-copy'; why: string } | undefined {
  const where = names[tool], pageKind = pageOfPart[kind], is = harnessIs(row, item, tool);
  if (is === 'unseen' || app.home?.[pageKind]?.unread?.includes(tool)) {
    return { cell: 'cannot', why: row.unseen?.[tool] ?? `${where}’s ${partWords[kind][1]} couldn’t be read just now.` };
  }
  if (row.anotherWay?.[tool]) return { cell: 'another-way', why: row.anotherWay[tool]! };
  if (is === 'own-copy' || loadsFrom(row, item, tool) === 'elsewhere' || (row.hashes?.[tool] !== undefined && item.applied[tool] === undefined)) {
    return { cell: 'own-copy', why: `${where} has its own copy of ${name}, which stays as it is.` };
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

/**
 * What the page's Update does to a part's differing copy (pluginfiles.ts fileGroup's Update waiting), where it updates that copy's
 * tool whole; never an instruction file, which no tool reads. A copy that differs at the listing's own path is brought to the
 * marketplace's copy by any update there. Of a copy at another path (`moved`), or of a part the listing lacks (`listed`), only an
 * update to another version is known to change it: a same-version update is offered and checked by the parts both list at one path
 * (pluginstatus.ts copyStale, copyDiffers; plugins.ts contentUpdate), and what it does to the rest isn't known (a native reinstall
 * can replace the whole copy). That update brings it in line, or removes it where its new version is known to lack the part: only in
 * Claude Code, whose rules the listing is read by (catalogdetail.ts pluginContents); Copilot CLI and Codex read their own lists and
 * manifests (catalogdetail.ts readAsFor), so there such a copy keeps its differs line.
 */
function updateDoes(updates: PluginOp[], compareTo: string | undefined, kind: FileKind, copy: FileCopy, listed: boolean): UpdateEffect | undefined {
  if (kind === 'instructions' || !copy.tool || !updates.some(op => op.action === 'update' && op.tool === copy.tool)) return undefined;
  if (listed && !copy.moved) return 'brings';
  if (!versionDiffers(copy.version, compareTo)) return undefined;
  return listed ? 'brings' : copy.tool === 'claude-cli' ? 'removes' : undefined;
}

interface GridSeen { skill: boolean; part: boolean; takeApart: boolean; linked: boolean; placement: boolean; withPlugin: boolean; ownCopy: boolean; pluginOff: boolean; dash: boolean; skillTools: Set<HarnessId> }

/** Plugin page adapter over `pluginparts.ts takeApartControl` with grid-head clearance, visit-scoped header focus handoff, and Undo focus return. */
function pageTakeApart(ctx: PageCtx, skillKey: string, skillName: string, rowKey: string, switchId: string, toggleId: string): [() => void, HTMLElement | null] {
  const { entry, plugin, claudeBox } = ctx;
  const off = !!acting() || pluginBusy(entry.source, plugin.name) || !!lineBusy(plugin.name, entry.name, 'claude-cli');
  const onThisPage = () => app.page === 'plugins' && market.nav.source === entry.source && market.nav.plugin === plugin.name;
  return takeApartControl({
    scope: 'page', entry, listedPlugin: plugin, box: claudeBox, uninstallOffered: !!canTakeApartIn(entry, plugin.name, 'claude-cli', claudeBox, market.read.state === 'ready'),
    skill: { key: skillKey, name: skillName }, rowKey, id: switchId, switchId, off, stillHere: onThisPage,
    onFocus: (open, cancelId, returnId) => {
      const target = firstEnabled(...(open ? [cancelId] : [returnId, toggleId, 'plugin-grid-info', 'plugin-back']));
      if (!target) return;
      target.focus({ preventScroll: true });
      const grid = target.closest<HTMLElement>('.plugin-grid');
      if (grid) keepBelowGridHead(grid, target);
    },
    onReopenFocus: target => { const grid = target.closest<HTMLElement>('.plugin-grid'); if (grid) keepBelowGridHead(grid, target); },
    onReveal: askId => requestAnimationFrame(() => {
      const ask = document.getElementById(`${askId}-cancel`)?.closest<HTMLElement>('.uninstall-ask');
      if (ask) scrollIntoBox(ask, 'nearest', 12, gridHeadHeight(ask.closest('.plugin-grid')));
    }),
    confirm: (stoppedParts, confirmed, onChanged) => {
      const homeAt = app.home?.home, visitAt = app.visit, confirmId = `${switchId}-confirm`;
      const sameVisit = () => app.home?.home === homeAt && app.visit === visitAt && onThisPage();
      // Hold focus across Confirm unmount on the still-mounted disabled switch while the turn runs.
      passFocus(confirmId, switchId);
      const aim: LineAim = {
        home: app.home!.home, source: entry.source, marketName: entry.name, plugin: plugin.name, tool: 'claude-cli',
        act: 'take-apart', item: { kind: 'skill', name: skillName }, only: { kind: 'skill', key: skillKey },
        ...(stoppedParts ? { stoppedParts } : {}), confirm: confirmed,
      };
      turnFromLine(aim, {
        placement: 'header',
        focusTarget: { openers: [confirmId, switchId], guard: sameVisit, to: ['outcome-undo', 'outcome-dismiss', toggleId, 'plugin-back'] },
        headerUndoTarget: {
          openers: ['outcome-undo'], allowBody: true, guard: sameVisit,
          to: (_where, _drawn, rest) => (rest
            ? ['outcome-undo', 'outcome-dismiss', toggleId, 'plugin-back']
            : [switchId, toggleId, 'plugin-grid-info', 'plugin-back', 'outcome-dismiss']),
        },
        onChanged,
      });
    },
  });
}

/**
 * Unified RowExtras for Skills, Agents, and MCP servers inside `.plugin-grid`: decides each cell once per tool per row
 * via `decideCell` → `cellLook`, producing tool cells, the row's (i) where a switch can't be pressed, the row line's buttons
 * (a clash's, and Replace yours for a name of his on this row: PageCtx yours), and Open in the Library for its reader's head.
 */
function groupColumns(ctx: PageCtx, kind: ItemKind, matched: Map<FilePart, MatchedPart>, open: { mark: FileMark; panel: HTMLElement } | undefined, seen: GridSeen): RowExtras | undefined {
  const { view, entry, plugin, marketIndex } = ctx, detail = ctx.detail!;
  const allItemTools = view.tools.filter(tool => !takesPlugins(tool));
  const currentDetail = hasCurrentDetail(pluginKey(entry.source, plugin.name));
  const canOffer = detail.offered && detail.offeredItems !== undefined && !detail.problem && !plugin.gone && !noLongerOffered(entry, plugin) && !waitsToMove(entry, plugin.name) && !onlyInstructionsNow(entry, plugin);
  const cols = view.tools;
  if (!cols.length && ![...matched.values()].some(row => !!row.line)) return undefined;
  const itemsUpdate = readsItems(ctx.updates);
  return {
    cols: cols.length || undefined,
    head: [],
    rowKey: part => { const k = matched.get(part)?.key; return k ? `${kind}:${k}` : undefined; },
    libraryCopy: (part, toggleId) => {
      const match = matched.get(part);
      if (!match?.file || !match.line) return undefined;
      unifiedCopyToggle.set(match.file.mark.id.slice(5), toggleId);
      const active = !!open && open.mark === match.file;
      return {
        label: match.line.state === 'deleted' ? 'Last kept Library copy' : 'Library copy', active, panel: active ? open.panel : undefined,
        select: showLibrary => { lastOpenedFileId = toggleId; setFile(pluginFiles, showLibrary ? match.file!.target : undefined, undefined, false); settleFilePreview(toggleId, true, false, false); },
      };
    },
    row: (part, toggleId) => {
      const match = matched.get(part)!, line = match.line;
      const resolved = cols.map(tool => decideCell(ctx, 'unified', kind, tool, { match, canOffer, currentDetail }));
      const rowId = `${marketIndex}-${plugin.name}-${kind}-${toggleId.replace(/^pfile-/, '')}`, yours = line ? ctx.yours.get(`${kind}:${line.key}`) ?? {} : {};
      for (const { tool, look } of resolved) {
        if (look.look === 'switch') {
          if (look.act === 'skill') { seen.skill = true; if (!look.disabled) seen.skillTools.add(tool); }
          else if (look.act === 'part') seen.part = true;
          else if (look.act === 'take-apart') seen.takeApart = true;
          else if (look.act === 'put-only') seen.placement = true;
          else seen.linked = true;
        } else if (look.look === 'quiet') {
          if (look.dataCell === 'with-plugin') seen.withPlugin = true;
          if (look.dataCell === 'own-copy') seen.ownCopy = true;
          if (look.dataCell === 'plugin-off') seen.pluginOff = true;
        } else seen.dash = true;
      }
      const taCell = kind === 'skill' ? resolved.find(cell => cell.tool === 'claude-cli' && cell.look.look === 'switch' && cell.look.act === 'take-apart') : undefined;
      const taLook = taCell?.look.look === 'switch' && taCell.look.act === 'take-apart' ? taCell.look : undefined;
      const rowSkillKey = kind === 'skill' ? (taLook?.skillKey ?? match.offered?.key ?? match.key ?? partCandidateKey('skill', part, plugin.name)) : undefined;
      const taAsking = !!rowSkillKey && market.asking === takeApartAskKey('page', entry.source, plugin.name, rowSkillKey, part.key);
      const [openTakeApart, ask] = rowSkillKey && (taLook || taAsking)
        ? pageTakeApart(ctx, rowSkillKey, match.offered?.name ?? part.name, part.key, taLook?.id ?? `ptakeapart-${marketIndex}-${plugin.name}-${rowSkillKey}-claude-cli`, toggleId)
        : [undefined, null];
      const reasons = rowReasons(cols, resolved.map(cell => cell.look));
      const end = cols.length ? h('span.skill-switches', {},
        ...resolved.map(cell => renderCell(ctx, kind, cell, toggleId, rowId, yours[cell.tool], cell.tool === 'claude-cli' ? openTakeApart : undefined)),
        rowReasonsSlot(`pwhy-row-${rowId}`, part.name, reasons)) : null;
      const takes = cols.flatMap(tool => {
        const name = yours[tool];
        if (!name || !usable(name)) return [];
        const where = names[tool], local = !!name.hasCopy;
        const label = local ? `Replace yours in ${where} with the plugin’s` : `Use the plugin’s copy in ${where}`;
        const named = local ? `${label} ${name.name}` : `${label}: ${name.name}`;
        return [takeButton(ctx, tool, name, { variant: 'link', size: 'micro' }, label, named)];
      });
      // Its Library copy waits for the page's Update: the row's Update waiting says so (pluginfiles.ts fileGroup), its note no more.
      const libraryWaits = line?.state === 'update' && itemsUpdate;
      const note = (line ? itemLineState(line, cols.length > 0, allItemTools, itemsUpdate, libraryWaits) : '') || undefined;
      const actions = dotted([...clashButtons(ctx, resolved, toggleId), ...takes]);
      // Open in the Library is drawn in the head of the row's reader (pluginfiles.ts fileGroup) once its file is open: every row here has one.
      const library = line && showLibraryActions(line) ? { name: line.name, open: () => openKind(pageOfPart[line.kind], { key: line.key }) } : undefined;
      return { end, note, actions, ask, library, ...(libraryWaits ? { libraryWaits: true as const } : {}) };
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

/** An installed copy that can run the hooks, with its version where known: "Claude Code (0.4.1)" (the chooser's "As …", or "Runs as …" alone). */
const copyName = (install: InstalledPlugin) => `${names[install.tool]}${install.version ? ` (${install.version})` : ''}`;

/**
 * Hooks that can add text: runnable installed-copy rows (with the marketplace's text hooks the chosen copy doesn't run below,
 * each tagged: "Not in <its version>" where that copy's own declarations lack it and its version is another than the
 * marketplace's, "marketplace only" where they lack it otherwise, "Marketplace copy" where it declares it but takes no text from
 * it or a hooks file of it couldn't be read), else marketplace View-source rows. Two runnable copies offer a chooser naming each
 * with its version; one at another version than the marketplace's is named in the chooser's place ("Runs as …").
 */
function sessionHookStrip(view: PluginsView, entry: MarketplaceView, plugin: PluginView, detail: PluginDetail, owner: string, compareTo: string | undefined): HTMLElement | null {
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
    return hookGroup(`${owner}\u0000session`, 'hook-source-session', entry.name, plugin.name, 'Hooks that can add text',
      marketText, cantRun ?? sessionHooksAbout(componentsOf(entry, plugin) ?? componentsFrom(detail), nativeTools(view, entry, plugin.name), marketText), !!cantRun, 'plugin-sec-hooks');
  }
  const selected = eligible.find(each => each.install.tool === market.nav.hookTool) ?? eligible[0]!;
  const tool = selected.install.tool;
  const picker = eligible.length > 1 ? h('span.select.select-bar.plugin-hook-as', {},
    h('select', { id: 'plugin-hook-tool', 'aria-label': 'Run hooks as', onchange: (event: Event) => {
      market.nav.hookTool = (event.target as HTMLSelectElement).value as HarnessId;
      rerender();
    } }, eligible.map(each => h('option', { value: each.install.tool, selected: each.install.tool === tool }, `As ${copyName(each.install)}`))), icon('chevrons-up-down', 14))
    : versionDiffers(selected.install.version, compareTo) ? h('span.plugin-hook-as', { id: 'plugin-hook-copy' }, `Runs as ${copyName(selected.install)}`) : null;
  const seen = new Set(selected.rows.map(row => row.source.fingerprint)), declared = new Set((selected.install.hooks ?? []).map(hookFingerprint));
  const version = selected.install.version, lacks = version && compareTo && versionDiffers(version, compareTo) ? `Not in ${version}` : 'marketplace only';
  const marketRows = marketText.filter(hook => !seen.has(hookFingerprint(hook))).map((hook): TextHookRow => {
    // What the copy lacks is known only where each of its hooks files was read.
    const command = hookLine(hook), tag = declared.has(hookFingerprint(hook)) || selected.install.hooksUnread?.length ? 'Marketplace copy' : lacks;
    return { when: hookEventLabel(hook, addsText(tool, hook) ? tool : undefined), command, tag, source: marketRef(entry.name, plugin.name, hook, command) };
  });
  return h('section.plugin-group.session-strip', { id: 'plugin-session-hooks', 'aria-label': 'Hooks that can add text' },
    h('div.session-title-row', {}, h('h4.session-title', { id: 'plugin-sec-hooks', tabindex: '-1' }, `Hooks that can add text (${selected.rows.length + marketRows.length})`),
      infoMark('plugin-hooks-info', 'Hooks that can add text', hookStripHelp(tool, true)), picker),
    h('p.session-run-warn', {}, hookRunWarn(tool)),
    h('ul.session-hooks.plugin-session-hooks', {},
      selected.rows.map((hook, row) => hookRow(hook, `hook-source-plugin-${tool}-${row}`)),
      marketRows.map((hook, row) => hookRow(hook, `hook-source-session-${row}`))));
}

/** Measured height of `grid`'s sticky header (0 when absent, stacked, or not sticky). */
function gridHeadHeight(grid: Element | null | undefined): number {
  const head = grid?.querySelector<HTMLElement>(':scope > .plugin-grid-head');
  if (!head || typeof getComputedStyle !== 'function' || getComputedStyle(head).position !== 'sticky') return 0;
  return Math.ceil(head.getBoundingClientRect().height);
}

/** Scrolls a focused control inside `.plugin-grid` that its sticky `.plugin-grid-head` covers to 12px below the head, and one below the view up until its bottom is 12px inside the view. */
function keepBelowGridHead(grid: HTMLElement, target: HTMLElement | null): void {
  if (!target || target.closest('.plugin-grid-head')) return;
  const headH = gridHeadHeight(grid);
  if (headH > 0) scrollIntoBox(target, 'nearest', 12, headH);
}

/**
 * `grid` with keepBelowGridHead on a keyboard's move of the focus between controls (Tab, or a focus put on another control after a
 * key). A focus from no control (a redraw putting it back on its control, whose old element is gone) leaves the scroll where the
 * person had it, and a pointer's focus (not `:focus-visible`) stays under the pointer, so its press and release land on one
 * control. Listened for with addEventListener: `h` sets `on…` keys as properties, and no browser has an `onfocusin` one.
 */
function watchGridFocus(grid: HTMLElement): HTMLElement {
  grid.addEventListener('focusin', event => {
    const target = event.target as HTMLElement | null;
    if (event.relatedTarget && target?.matches(':focus-visible')) keepBelowGridHead(grid, target);
  });
  return grid;
}

type PreviewLayout = { btnOffset: number; headH: number; height: number };
let lastOpenedFileId: string | undefined;
let lastPreviewBox: ({ id: string; width: number } & PreviewLayout) | undefined;
let previewRaf: { handle: number; tighten: boolean; prev?: PreviewLayout } | undefined;
const hasOpenPreview = (btn: Element | null) => { const li = btn?.closest('li'); return !!li?.classList.contains('open') && !!li.querySelector('.plugin-file'); };
const cancelPreviewRaf = () => { if (previewRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(previewRaf.handle); previewRaf = undefined; };
const resetPreview = () => { lastOpenedFileId = lastPreviewBox = undefined; cancelPreviewRaf(); };

/** Schedules one coalesced post-scroll-restore preview reveal for the current plugin visit. */
function schedulePreviewSettle(id: string, tightenOnly: boolean, prev?: PreviewLayout): void {
  const visitKey = shownFolds?.key, tighten = previewRaf ? previewRaf.tighten && tightenOnly : tightenOnly;
  const keptPrev = previewRaf?.prev ?? prev;
  cancelPreviewRaf();
  if (typeof requestAnimationFrame !== 'function') { if (shownFolds?.key === visitKey) settleFilePreview(id, true, false, tighten, keptPrev); return; }
  previewRaf = { tighten, prev: keptPrev, handle: requestAnimationFrame(() => {
    previewRaf = undefined;
    if (shownFolds?.key === visitKey && hasOpenPreview(document.getElementById(id))) settleFilePreview(id, true, false, tighten, keptPrev);
  }) };
}

/** After layout: measures each `.plugin-grid-head` into `--plugin-grid-head`, unpins `.plugin-file-sticky` when pinned bars exceed half of `#plugins-scroll`, and re-settles an open preview when the scroller tightens. */
function measurePluginGrid(): void {
  const page = document.querySelector<HTMLElement>('.plugin-page');
  if (!page) return;
  const scroller = page.closest<HTMLElement>('.scroll');
  const half = scroller && scroller.clientHeight > 0 ? scroller.clientHeight / 2 : Infinity;
  for (const grid of page.querySelectorAll<HTMLElement>('.plugin-grid')) grid.style.setProperty('--plugin-grid-head', `${gridHeadHeight(grid)}px`);
  for (const bar of page.querySelectorAll<HTMLElement>('.plugin-file-sticky')) {
    bar.classList.toggle('plugin-file-unstick', gridHeadHeight(bar.closest('.plugin-grid')) + Math.ceil(bar.getBoundingClientRect().height) > half);
  }
  const keptBtn = lastOpenedFileId ? document.getElementById(lastOpenedFileId) : null;
  const activeId = keptBtn && page.contains(keptBtn) && hasOpenPreview(keptBtn) ? lastOpenedFileId
    : [...page.querySelectorAll<HTMLElement>('li')].find(li => li.classList.contains('open') && li.querySelector('.plugin-file'))?.querySelector<HTMLElement>('.plugin-file-toggle')?.id;
  const activeBtn = activeId ? document.getElementById(activeId) : null;
  if (!activeId || !activeBtn || !scroller || typeof scroller.getBoundingClientRect !== 'function' || typeof activeBtn.getBoundingClientRect !== 'function') { lastPreviewBox = undefined; cancelPreviewRaf(); return; }
  const rect = scroller.getBoundingClientRect(), width = rect.width ?? 0, height = rect.height ?? 0, prev = lastPreviewBox;
  const headH = gridHeadHeight(activeBtn.closest('.plugin-grid'));
  const btnOffset = activeBtn.getBoundingClientRect().top - (rect.top ?? 0) + (scroller.scrollTop ?? 0);
  lastPreviewBox = { id: activeId, width, height, btnOffset, headH };
  if (prev?.id === activeId && (height < prev.height - 1 || width < prev.width - 1 || btnOffset < prev.btnOffset - 1)) {
    schedulePreviewSettle(activeId, true, { btnOffset: prev.btnOffset, headH: prev.headH, height: prev.height });
  }
}

// What depends on width/height, once the page is drawn and whenever the content changes size: clamped lines and sticky heads.
afterLayout(() => { markClamped(); measurePluginGrid(); });

const JUMP_LABELS: Record<typeof NAMED_FILE_KINDS[number], string> = { skills: 'Skills', commands: 'Commands', agents: 'Agents', instructions: 'Instructions' };

/** Scrolls `#plugins-scroll` to a focusable section heading (clearing any sticky `.plugin-grid-head`) and focuses it without scrolling the outer window. */
function jumpToSection(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  scrollIntoBox(target, 'start', gridHeadHeight(target.closest('.plugin-grid')) + 12);
  target.focus({ preventScroll: true });
}

/** After redraw + scroll restoration: reveals the row trigger through `.plugin-file` on open or deliberate copy switch, scrolls down minimally on tighten only while the open reader is in view (preserving scrollTop when scrolled away or deep inside, while keeping a previously visible trigger below sticky head if layout above shrinks), or restores trigger visibility + focus below any sticky head on × close. */
function settleFilePreview(id: string, opening: boolean, fromClose?: boolean, tightenOnly = false, prevLayout?: PreviewLayout): void {
  const btn = document.getElementById(id);
  if (!btn) return;
  const headH = gridHeadHeight(btn.closest('.plugin-grid'));
  if (!opening) {
    if (fromClose) { scrollIntoBox(btn, 'nearest', 12, headH); btn.focus({ preventScroll: true }); }
    return;
  }
  const box = btn.closest<HTMLElement>('.scroll');
  if (!box || typeof btn.getBoundingClientRect !== 'function') return;
  const view = box.getBoundingClientRect(), topBound = view.top + headH + 8;
  const btnRect = btn.getBoundingClientRect();
  const btnOffset = btnRect.top - (view.top ?? 0) + (box.scrollTop ?? 0);
  lastPreviewBox = { id, width: view.width ?? 0, height: view.height ?? 0, btnOffset, headH };
  const fileRect = btn.closest('li')?.querySelector<HTMLElement>('.plugin-file')?.getBoundingClientRect();
  const top = btnRect.top;
  const readerTop = fileRect ? Math.min(top, fileRect.top) : top;
  const bottom = fileRect ? Math.max(btnRect.bottom, fileRect.bottom) : btnRect.bottom;
  const prevTop = prevLayout ? prevLayout.btnOffset - (box.scrollTop ?? 0) : -1;
  const keepTrigger = !!prevLayout && btnOffset < prevLayout.btnOffset - 1 && prevTop >= prevLayout.headH - 1 && prevTop < prevLayout.height;
  if (tightenOnly && !keepTrigger && (bottom <= topBound || readerTop >= view.bottom)) return;
  if ((!tightenOnly || keepTrigger) && top < topBound) box.scrollTop += top - topBound;
  else if (bottom > view.bottom - 8 && top > topBound) box.scrollTop += Math.min(bottom - (view.bottom - 8), top - topBound);
}

/**
 * The plugin's parts by name: switchable kinds (Skills, Agents, MCP servers) sit in one full-width `.plugin-grid`
 * above `.plugin-columns`, while Commands, Instruction files, Hooks, Language servers and Programs stay inside `.plugin-columns`.
 * Returns `grid` (full-width item grid, if any: under `lead`, the head and the plugin's row, where given, else its own titled head),
 * `el` (remaining parts section, if any), exact rendered jump targets in page order, and `gridLines`, what the grid's cells drew
 * (plugincell.ts gridHelpCard), for the key (leadHead).
 */
function contentsBlock(ctx: PageCtx, reading: boolean, files: { kind: typeof NAMED_FILE_KINDS[number]; parts: FilePart[] }[], mcpParts: FilePart[], matched: Record<ItemKind, Map<FilePart, MatchedPart>>, openFile: { mark: FileMark; panel: HTMLElement } | undefined, fallbackShowsProblem: boolean, lead: HTMLElement[] = [], shortInstructions = false) {
  const { view, entry, marketIndex, plugin, detail, compareTo } = ctx;
  const owner = pluginKey(entry.source, plugin.name);
  const section = (...children: (HTMLElement | null)[]) => h('section.plugin-section', {}, ...children);
  const retryDetail = () => {
    if (entry.items?.[plugin.name]?.problem) { void loadPlugins(true, app.home?.readId); return; }
    market.previous.delete(owner);
    readPluginDetail(entry.source, plugin.name, true);
    rerender();
  };
  if (reading) return { el: section(h('p.plugin-muted', {}, plugin.folder ? 'Reading…' : `Reading its files from ${plugin.from?.label ?? 'its repository'}…`)), jumps: [] as { id: string; label: string }[], gridLines: [] };
  if (!detail) {
    if (fallbackShowsProblem && !whyNotCarried(entry, plugin.name)) return { el: null, jumps: [] as { id: string; label: string }[], gridLines: [] };
    const reason = whyNotCarried(entry, plugin.name) ? `Its files aren’t in ${entry.bundled!.app}, so what it holds can’t be shown here.`
      : plugin.folder ? 'Its files couldn’t be read.' : plugin.gone ? 'The marketplace no longer has its files, and no tool’s copy could be read.' : 'Its files live outside this marketplace and couldn’t be read, so what it holds shows once a tool installs it.';
    const retry = !whyNotCarried(entry, plugin.name) && !plugin.gone && !!plugin.folder
      ? button({ variant: 'link', size: 'micro', label: 'Try again', id: 'plugin-detail-retry', disabled: acting() || market.read.state === 'reading', onclick: retryDetail }) : null;
    return {
      el: section(retry ? h('div.plugin-problem-row', {}, h('p.plugin-muted', {}, reason), retry) : h('p.plugin-muted', {}, reason)),
      jumps: [] as { id: string; label: string }[],
      gridLines: [],
    };
  }
  const sessionHooks = sessionHookStrip(view, entry, plugin, detail, owner, compareTo);
  const otherHooks = detail.hooks.filter(hook => !addsTextSomewhere(hook));
  const otherEl = hookGroup(`${owner}\u0000hooks`, 'hook-source-other', entry.name, plugin.name, 'Other hooks', otherHooks, undefined, false, 'plugin-sec-other-hooks');
  const empty = files.every(({ parts }) => !parts.length) && !sessionHooks && !detail.hooks.length && !mcpParts.length && !detail.lspServers.length && !detail.bin;
  const idFor = partIds(`pfile-${marketIndex}`);
  const fileState: FileGroupState = {
    detail: true,
    isOpen: (kind, key) => market.opened.has(`${owner}\u0000${kind}\u0000${key}`),
    toggle: (kind, key, id, fromClose) => {
      const openKey = `${owner}\u0000${kind}\u0000${key}`;
      const opening = !market.opened.has(openKey);
      if (opening) lastOpenedFileId = id;
      else {
        if (lastOpenedFileId === id) lastOpenedFileId = undefined;
        cancelPreviewRaf();
        if (pluginFiles.view.openFile && unifiedCopyToggle.get(pluginFiles.view.openFile.id) === id) setFile(pluginFiles, undefined, undefined, false, undefined, false);
      }
      toggleOpened(openKey);
      settleFilePreview(id, opening, fromClose);
    },
    updateDoes: (kind, copy, listed) => updateDoes(ctx.updates, compareTo, kind, copy, listed),
    updateTo: compareTo,
  };
  const partsOf = (kind: typeof NAMED_FILE_KINDS[number]) => files.find(each => each.kind === kind)!.parts;
  const skillsParts = partsOf('skills'), agentsParts = partsOf('agents'), commandsParts = partsOf('commands'), instructionsParts = partsOf('instructions');
  const seen: GridSeen = { skill: false, part: false, takeApart: false, linked: false, placement: false, withPlugin: false, ownCopy: false, pluginOff: false, dash: false, skillTools: new Set() };
  const gridGroups = [
    fileGroup(idFor, 'skills', skillsParts, detail.offered, fileState, groupColumns(ctx, 'skill', matched.skill, openFile, seen)),
    fileGroup(idFor, 'agents', agentsParts, detail.offered, fileState, groupColumns(ctx, 'agent', matched.agent, openFile, seen)),
    fileGroup(idFor, 'mcp', mcpParts, detail.offered, fileState, groupColumns(ctx, 'mcp', matched.mcp, openFile, seen)),
  ].filter((el): el is HTMLElement => !!el);
  const itemsProblem = entry.items?.[plugin.name]?.problem;
  const duplicateProblem = fallbackShowsProblem && !!detail.problem
    && (itemsProblem === detail.problem || sameGitSetupProblem(itemsProblem, detail.problem));
  const statusNote = duplicateProblem ? null
    : detail.problem
      ? h('div.plugin-problem-row', {}, h('p.plugin-muted', {}, detail.problem), button({ variant: 'link', size: 'micro', label: 'Try again', id: 'plugin-detail-retry', disabled: acting() || market.read.state === 'reading', onclick: retryDetail }))
      : !detail.offered ? h('p.plugin-muted', {}, plugin.gone ? 'The marketplace no longer has its files, so its skills, commands, agents, instruction files and MCP servers are read from the tools that still have it.'
        : 'Its files live outside this marketplace, so its skills, commands, agents, instruction files and MCP servers are read from the tools that installed it.') : null;
  const untested = [...seen.skillTools].flatMap(tool => untestedBuild(tool, view.versions?.[tool]) ?? []).map(note => h('p.plugin-group-note', {}, ...inlineMarkdown(note, openLink)));
  const grid = gridGroups.length ? watchGridFocus(h('section.plugin-grid', {
    'aria-label': 'Items',
    ...(view.tools.length ? { 'data-cols': String(view.tools.length) } : {}),
  },
    statusNote,
    ...(lead.length ? lead : [gridHead('Items', view.tools)]),
    ...untested,
    ...gridGroups)) : null;
  const restChildren = [
    !grid ? statusNote : null,
    empty && !detail.problem ? h('p.plugin-muted', {}, 'Nothing Central Knot recognizes: no skills, commands, agents, instruction files, hooks or servers.') : null,
    fileGroup(idFor, 'commands', commandsParts, detail.offered, fileState),
    fileGroup(idFor, 'instructions', instructionsParts, detail.offered, fileState, shortInstructions ? { head: [], suffix: '' } : undefined),
    sessionHooks,
    otherEl,
    detail.lspServers.length ? h('div.plugin-group', {}, h('h4', {}, `Language servers (${detail.lspServers.length})`), partList(`${owner}\u0000lsp`, detail.lspServers.map(name => ({ name, text: '' })))) : null,
    detail.bin ? h('div.plugin-group', {}, h('h4', {}, 'Programs'), partList(`${owner}\u0000bin`, [{ name: 'bin/', text: 'A folder of programs the plugin puts on the tool’s path.' }])) : null,
  ].filter((el): el is HTMLElement => !!el);
  // Each section's heading counts its rows; its jump names it alone.
  const jumps: { id: string; label: string }[] = [
    ...(skillsParts.length ? [{ id: 'plugin-sec-skills', label: JUMP_LABELS.skills }] : []),
    ...(agentsParts.length ? [{ id: 'plugin-sec-agents', label: JUMP_LABELS.agents }] : []),
    ...(mcpParts.length ? [{ id: 'plugin-sec-mcp', label: 'MCP servers' }] : []),
    ...(commandsParts.length ? [{ id: 'plugin-sec-commands', label: JUMP_LABELS.commands }] : []),
    ...(instructionsParts.length ? [{ id: 'plugin-sec-instructions', label: JUMP_LABELS.instructions }] : []),
    ...(sessionHooks ? [{ id: 'plugin-sec-hooks', label: 'Hooks' }] : otherEl ? [{ id: 'plugin-sec-other-hooks', label: 'Hooks' }] : []),
  ];
  // `seen` is filled while `gridGroups` are built above, so `gridHelpCard` is called after them.
  return { jumps, grid, el: restChildren.length ? section(...restChildren) : null, gridLines: grid ? gridHelpCard(plugin.name, seen) : [] };
}

/** Open/closed state the person gave `What works where`, `Readme`, or compatible-items `Details` while this plugin's page is shown; cleared on any draw that isn't this page (afterPluginPageDrawn). */
let shownFolds: { key: string; folds: Partial<Record<'outcomes' | 'readme' | 'compat', boolean>> } | undefined;
let drawnPlugin: string | undefined;

/** After each draw of the page (renderer.ts renderWindow): fold state, preview tracking, and open item file live only while that plugin's page is drawn. */
export function afterPluginPageDrawn(): void {
  if (drawnPlugin !== shownFolds?.key) {
    shownFolds = undefined;
    clearTimeout(outcomeFlashTimer);
    clearPageTakeApart();
    resetPreview();
    unifiedCopyToggle.clear();
    pluginFiles.embedded = false;
    pluginFiles.named = true;
    placePanel(pluginFiles, []);
  }
  drawnPlugin = undefined;
}

/** A fold (`What works where`, `Readme`): shut at open, keyboard-toggleable, keeping the state he gave it only while this plugin's page is shown. */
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
  if (shownFolds?.key !== pageKey) { shownFolds = { key: pageKey, folds: {} }; resetPreview(); setFile(pluginFiles, undefined, undefined, false, undefined, false); }
  const detail = shownDetail(pluginKey(entry.source, plugin.name));
  const reading = detail === undefined;
  // A plugin kept elsewhere has no counts from the catalog; once its files are read, its contents give them (componentsOf).
  const components = componentsOf(entry, plugin);
  const title = pluginTitle(plugin);
  const offered = offeredVersion(plugin, detail);
  // Names and descriptions only: the README is cached by what it is given, and whole files would make that key huge.
  const parts = detail ? [...detail.skills, ...detail.commands, ...detail.agents].map(({ name, description }) => ({ name, description })) : [];
  const descriptions = [plugin.description, ...parts.map(part => part.description)];
  // "What works where" only where some tool does something with some part: not for a plugin holding only an instruction file, say.
  const native = nativeTools(view, entry, plugin.name);
  const worksWhere = components && native.some(tool => outcomes(tool, components).length) ? components : undefined;
  const limited = worksWhere ? native.filter(tool => limitsIn(tool, worksWhere).length) : [];
  const compareTo = versionToCompare(plugin, detail);
  const owner = pluginKey(entry.source, plugin.name);
  const files = detail ? NAMED_FILE_KINDS.map(kind => ({ kind, parts: filePartsOf(kind, detail, offered) })) : [];
  const mcpParts = detail ? mcpPartsOf(detail, offered) : [];
  const items = entry.items?.[plugin.name], itemTools = view.tools.filter(tool => !takesPlugins(tool));
  const allLines = items ? (['skill', 'agent', 'mcp'] as const).flatMap(kind => items.lines.filter(line => line.kind === kind)) : [];
  const consumed = new Set<PluginItemLine>();
  unifiedCopyToggle.clear();
  const matched: Record<ItemKind, Map<FilePart, MatchedPart>> = detail && !reading
    ? {
      skill: matchGroup('skill', files.find(f => f.kind === 'skills')!.parts, detail, plugin.name, allLines, consumed),
      agent: matchGroup('agent', files.find(f => f.kind === 'agents')!.parts, detail, plugin.name, allLines, consumed),
      mcp: matchGroup('mcp', mcpParts, detail, plugin.name, allLines, consumed),
    }
    : { skill: new Map(), agent: new Map(), mcp: new Map() };
  const unmatched = items ? allLines.filter(line => !consumed.has(line)) : [];
  const residualNative = view.tools.filter(tool => takesPlugins(tool) && unmatched.some(line => !!ownedStandalone(view, entry, plugin.name, line, tool)));
  const residualTools = [...residualNative, ...itemTools];
  const residual: ResidualRow[] = items && residualTools.length ? unmatched.map(line => {
    const file = libraryMark(line);
    const native = residualNative.some(tool => !!ownedStandalone(view, entry, plugin.name, line, tool));
    const hasItemCells = itemTools.length > 0 && !!itemCells(entry, plugin.name, line, itemTools);
    return { line, hasCells: native || hasItemCells, hasItemCells, file };
  }) : [];
  const unifiedMarks = (['skill', 'agent', 'mcp'] as const).flatMap(kind =>
    [...matched[kind].values()].flatMap(row => (row.file && market.opened.has(`${owner}\u0000${kind === 'mcp' ? 'mcp' : `${kind}s`}\u0000${row.part.key}`) ? [row.file] : [])));
  // Reconcile the single Library file panel across open unified disclosures (embedded) and residual fallback rows (standalone).
  pluginFiles.embedded = !!pluginFiles.view.openFile && unifiedMarks.some(mark => mark.mark.id.slice(5) === pluginFiles.view.openFile!.id);
  // Embedded mode drops filepanel's own title header and enables its "Stored in Central Knot" footer instead.
  pluginFiles.named = !pluginFiles.embedded;
  const openFile = placePanel(pluginFiles, [...unifiedMarks, ...residual.map(row => row.file)]);
  const nested = pluginFiles.embedded && openFile ? openFile.panel.querySelector('.file-copy-select')?.querySelector('select') : null;
  const target = openFile?.mark.target;
  if (nested && target) nested.setAttribute('aria-label', target.kind === 'mcp' || (target.kind === 'kept' && target.of === 'mcp') ? 'Library entry to show' : 'Library copy to show');
  const claudeBox = view.tools.includes('claude-cli') ? boxOf(view, entry, plugin.name, 'claude-cli', markOf(view, entry, plugin, 'claude-cli', compareTo), components) : undefined;
  const ctx: PageCtx = { view, entry, plugin, detail: detail ?? undefined, marketIndex, compareTo, updates: view.canWrite ? updateOps(view, entry, plugin) : [],
    boxes: drawnBoxes(view, entry, plugin, compareTo), claudeBox,
    takeApart: claudeTakeApartIndex(app.home, entry, plugin, claudeBox, detail ?? undefined, !!canTakeApartIn(entry, plugin.name, 'claude-cli', claudeBox, market.read.state === 'ready')),
    yours: yoursOnRows(entry, plugin.name, matched) };
  ctx.compat = compatBatchPlan(ctx, matched, unmatched);
  // The plugin's row is the first row of the page's first item grid where that grid has every tool's column, else of a grid of its
  // own before it, so no tool loses its box: Its items has only the tools some residual line has cells in. Its grid's head leads
  // with it, filled once every grid is drawn (leadHead: the key names what the Items grid drew).
  const whole = wholeRow(ctx, pageKey, components);
  // A plugin of instruction files alone with no row (installed nowhere): why there is nothing to tick, under its description.
  const nothingToInstall = !whole && onlyInstructionsNow(entry, plugin) ? `Nothing to install: ${ONLY_INSTRUCTIONS.charAt(0).toLowerCase()}${ONLY_INSTRUCTIONS.slice(1)}` : '';
  const head = h('div.plugin-grid-head', { 'data-info-block': true }), lead = whole ? [head, ...whole.lead] : [];
  const fallbackHolds = !!whole && whole.tools.length > 0 && residualTools.length === view.tools.length && residualTools.every((tool, at) => tool === view.tools[at]);
  const fallback = itemsSection(ctx, residual, residualTools, openFile, consumed.size > 0, !!detail && (files.some(each => each.parts.length > 0) || mcpParts.length > 0), fallbackHolds ? lead : []);
  const contents = contentsBlock(ctx, reading, files, mcpParts, matched, openFile, !!fallback && !!items?.problem, !fallback && whole?.tools.length ? lead : [], !!nothingToInstall);
  const ownGrid = whole && !(fallback ? fallbackHolds : contents.grid && whole.tools.length) ? wholeGrid(lead, whole.tools) : null;
  // Cowork has no box: with Claude desktop here, the key carries its way after what a box does.
  const boxes = !!whole?.tools.length, cowork = boxes && hasCowork(app.home?.snapshots ?? []) ? coworkWords.plugin : undefined;
  if (whole) leadHead(head, contents.jumps, [boxes ? BOX_WORDS : undefined, ...contents.gridLines, cowork].filter((line): line is string => !!line), whole.tools);
  // Remaining parts and What works where, beside the README fold on a wide page (style.css), one above the other otherwise.
  // Nested as trailing child of the last rendered grid so its sticky head stays whole through Commands, Hooks, and the folds.
  const columns = contents.el || worksWhere || detail?.readme ? h('div.plugin-columns', {},
    h('div.plugin-column', {},
      contents.el,
      worksWhere ? fold(pageKey, 'outcomes', 'What works where', outcomesBlock(view, entry, plugin, worksWhere), '', limited.length ? `limits in ${andList(limited.map(tool => names[tool]))}` : undefined) : null),
    detail?.readme ? fold(pageKey, 'readme', 'Readme', h('div.plugin-readme-body', {}, readme(detail.readme, plugin.name, descriptions, parts)), '.plugin-readme') : null) : null;
  const lastGrid = contents.grid ?? fallback ?? ownGrid;
  if (columns && lastGrid) lastGrid.append(columns);
  return h('article.plugin-page', { 'aria-label': title },
    // Where the plugin has no row, its header says what the row's lead would.
    whole ? null : h('header.plugin-head', {}, ...leadLines(entry, plugin, offered, null),
      nothingToInstall ? h('p.plugin-whole-hint', { id: 'plugin-nothing-to-install' }, nothingToInstall) : null, contents.jumps.length > 1 ? jumpNav(contents.jumps) : null),
    ownGrid,
    fallback,
    contents.grid,
    lastGrid ? null : columns);
}
