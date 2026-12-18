// The item tables (the Library, which lists every kind, and a harness's tabs of one kind): one On/Off switch per item, applied at once
// in every tool Central Knot manages; on a tool's tab, that tool's own switch (tabSwitch: the one its line in an opened row has),
// applied in that tool alone. A row's marks only say what each tool has; each tool's own controls are in the item's
// details, and a click's result comes with an Undo of the whole click wherever History offers one (historyactions.ts says where
// it doesn't: Take over, a take-in from Claude Code's MCP settings). Every kind is on Central Knot's library: its row is a
// library row: librarypages.ts says what each kind supplies, libraryrow.ts what such a row says. The sync notices of the list on
// screen are said in the window's header, not above it: kept, seen and drawn here (the section that starts at toldNotices),
// placed by renderer.ts resultHere. First setup's walkthrough (firstsetup.ts) is a band among a table's bands, given copyQuestion
// to hold the question of the item it is at.
// Usage, collected when a home opens and on Update usage statistics (app.ts collectUsage): when it was collected and the button
// at the right end of the Library's foot line (usageControls), a band an Update opens (closed by its button), the Sort's usage figure on each row (recency in the unused chip; both on hover where shown) and a line per tool in
// an opened row, the Last used and Most used orders (which a reading that lands never redraws: holdOrder), and the "No use seen in 30 days"
// chip with its band and one Turn N off everywhere (built from each row's own Off: rowClicks.off); what the reading says of a row, and
// the chip's rule, are usagerow.ts's.
// A table is told the kinds it lists and its tool by its caller (useLibrary, useTab give a Table): the Library's, its segment's
// kinds (its kind switch: kindSwitch; the segment is app.ts state.libraryKind), a tab's, its one kind. Its view is kept here
// (views): the Library's own, and each kind's for its tabs, apart. This module keeps no current kind, view or tool: the header, a
// reading as it lands and Escape ask for the table on screen (useTableShown). A row carries its kind (itemrow.ts ItemRow kind; a
// plugin's row: kindOf), and only a row's own kind says which it is: its words, its tools and its clicks.
// A row's switch or Add joins the page's list of clicks (flip, tabFlip, tabPluginSwitch, pluginRowSwitch → app.ts queueClick) and is worked out in its turn,
// perhaps while another table is drawn: its closures hold the row and the table it was clicked on, so it is worked out there.
// Before a click that would end the profile in use, its control says so in its result's words (`Everyday · changed`, or that it
// stops being in use), from the changes the click sends, built once for both (endsOf).
// The Library's Find is answered by word search in main (search.ts, asked by askFind): while it has text the list is one list,
// best first, under one heading (foundRows), and after it the items of listed plugins installed in no managed tool, which are
// no rows of the Library's (catalogGroup). A tool's tabs match their Find here (holdsFindText); the Files view, itself.
// From (fromChoice: where a row came from, origins.ts) and the chip narrow what Find leaves (picked), and the counts of the kind
// switch, the chips and the headings, and Turn these off, go by that one list (listedRows). A choice of From, a chip or Find's text
// shows its list from the top (listFromTop).
// Select on the Library's list (selection.ts keeps its mode and ticks): a tick in each switch's place and on each heading, its bar
// under the toolbar, and Turn on, Turn off and Delete of many (selectControl, selectBar, turnTicked, deleteTicked), decided by
// cantTurn, alreadyAs and cantDelete; writing controls on an opened row (and Resume, Turn these off) dim via app.ts writeOff. It goes
// by the rows drawn, in their order on screen (drawTable: Table selectable), which holds a pinned row the chip dropped too.
// Every skill's, agent's and MCP server's row (library, found or plugin) also opens its file (filepanel.ts, a
// table its place: fileHooks; a header sync notice inside the Notices card: noticeFiles): alone under a closed row, or, the row open, in its details' place (openedPart) under "‹ Back to details".
import { brandMark } from './brand.ts';
import { caughtUpNames, clockTime, dayAndTime, dayWords, defaultHistoryDays, groupBy, holdingBuild, noticeNames, plural } from './model.ts';
import { cantUse, choiceSummary, keepsReading, nearestLine, shortQuote } from './copywords.ts';
import { andList, byToolOrder, drawnProfileLine, harnessIds, fewNames, kindNouns, NOTHING_CHANGED, orList, pageNames, profileStops, profileUseParts, readsIt, rowNames, rowNouns,
  saidByKind, sentence, toolList as toolsInWords, toolNames, toolsPhrase, turnIt, withKind, type Ending } from './words.ts';
import { allSay, figureFor, incompleteHistory, lastUse, leftToItsRow, onIn, pluginRowFacts, toolHistories, usageSummary, USAGE_DAYS, type KindUsage, type RowFigure, type ToolHistory, type ToolSays, type UsageFacts, type UsageSummary } from './usagerow.ts';
import { copilotSharesYours, endedByChanges } from './profileplan.ts';
import { destinationResult, scopeButton } from './destinations.ts';
import { inlineConnections } from './mcpconnections.ts';
import { walkingAt, walkthroughBand } from './firstsetup.ts';
import { hasOrWaitsFocus, noteMove, outcomeOnPage, passFocus, acting, applyByKind, historyReadFor, undoAdded, askFlash, choiceUndoAct, closeResult, homeReadOwed, KINDS, notDoneFirst, problemKey, leftOutTools, collectUsage, readHomeOnce, unpin, whyKindReadOnly, whyReadOnly, writeOff, saidInStatusBar, selectOff, tell, toolWays, type Click, type Outcome, type Page, type PageKind, harnessKindShown, harnessManaged, harnessPresent, harnessTabShown, noToolManaged, pinnedRows, lastResult, flashRequests, leaveFiles, applyClick, setHome, queueClick, rerender, announce, restoreEvent, setSync, shownPath, showFile, showPage, state, syncNow } from './app.ts';
import { takeBack, wantedOn } from './clicklist.ts';
import { afterLayout, button, cardPlace, closeButton, emptyState, findInput, fold, h, icon, infoCardId, infoMark, middle,
  pathText, runAfterLayout, scrollIntoBox, stickyTopClear, toggle, whyOff, withToolCount, wordToggle, type Child } from './dom.ts';
import type { IconName } from './icons.ts';
import { byName, byUsage, inOrder, kindSource, lastUpdated, noPins, partId, pin, placeIn, rankIn, rowId, sameRow, type ItemRow, type KindSource, type Pinned, type RowKey, type RowOrder, type RowUsage, type Tool } from './itemrow.ts';
import { readFlag, writeFlag } from './flags.ts';
import { addLabel, anotherWayWord, asksWhichCopy, canAdd, copiesDiffer, drawsLibrarySwitch, waitsForSync, fromSourceWords, harnessIs, hashesOf, inHarnessDoes, offTabNotes, readersNow, switchDrawn, tabToolSwitch, TOOL_STATE_WORDS, type QuietState, type SwitchDrawn, inLibrary, loadingIn, madeFrom, ownCopies, placeOf as libraryPlace, pluginToolsCard, rowClicks, showsPlaceTag, statusLine, stillIn, stillReadWords, switchedOffWords, switchLabel, versionClock, type DetailPart, type HarnessIs, isPartial, writtenEveryWay } from './libraryrow.ts';
import { copilotClearName, libraryPages, type LibraryPage } from './librarypages.ts';
import { forgetResolveUi, skillsResolveBand } from './skillresolveui.ts';
import { versionList, type VersionText } from './versionlist.ts';
import { aloneId, aloneTools, itemKey, listed, wantedIn, type ItemKind, type LibraryItem, type Version } from './library.ts';
import { skillSupplier } from './pluginskill.ts';
import { fileButton, filePanel, itemFile, keepOpenFile, namesMarked, setFile, settleFileBox, type CatalogTarget, type FileMark, type FilePlace, type OpenFile, type PagePlace } from './filepanel.ts';
import { keptBack } from './clickplan.ts';
import { addedUndo, entriesNow } from './historyactions.ts';
import type { Change, DestinationResult, HomeView, ItemNotice, LibraryFacts, MarketplaceView, PartRef, PluginDetail, PluginItemNotice, PluginTextView, SearchHit, SyncGate, SyncNotice, TakeApartConfirm } from './types.ts';
import type { HarnessId, InstalledPlugin, PartKind, TakenInNotice, UsageReading } from './types.ts';
import { linkLabel, pluginLink, pluginMarketOf, pluginOf } from './sourcelink.ts';
import { heldKinds, takesPlugins } from './presence.ts';
import { resolveLibraryPluginLine, resolvePluginTarget, type LibraryPluginLine, type PluginLineFact } from './pluginresolve.ts';
import { addPluginSkillToAll, applyOutcome, catalogInstallState, closeLineResult, hasCurrentDetail, installCatalogPlugin, isLiveResult, lineBusy, lineFacts, listingOf, market, pluginTargetKey, readPluginDetail, resultKey, resultOn, samePluginTarget, shownDetail, turnFromLine, viewCurrent, wantView, type FocusTarget, type LineAim, type LineHandoff, type LineResult, type OutcomeCompletion, type PluginTarget, type RowOpening } from './pluginstate.ts';
import { boxLook, canTakeApartIn, claudeTakeApartState, focusAsk, pluginTitle, takeApartControl, uninstallControl } from './pluginparts.ts';
import { reviewSkillScope, skillInventory } from './skillscope.ts';
import { lineControl, placesAloneAfterUninstall, placeWhole, skillScope, type SkillScope, type LineControl, type LineFacts } from './pluginline.ts';
import { pluginKey, staleMarketplaceNotes, succeeded, type PluginDone, type PluginDraft } from './pluginplan.ts';
import { alongWords, cantSwitch, click as clickPluginItem, clickWords, copilotByName, itemSaid, onNow as itemOn, ownSwitch, turnEvery, wholeTurn, wholeWords, type PluginItemAt } from './pluginswitch.ts';
import { compatibleItems, copyOff, inUseIn, itemsAllIn, itemsOnWords, loadsKind, noSingleSwitch, pageOfPart, partOfPage, partWords, samePart, uninstallFacts } from './pluginstatus.ts';
import { cellWords, handledWhere, inTool, insideTitle, itemThrough, offIn, pageRows, placedAloneIn, pluginKindNotLoaded, pluginOffIn, pluginOnIn, pluginUnreadIn, rowCount, pluginTools, throughPluginHere, withPluginOnly, type PluginRow } from './pluginrows.ts';
import { fromChoices, fromShows, originOf, type From, type FromEntry } from './origins.ts';
import { sources } from './sourcespage.ts';
import { folded, lineDiff } from './diff.ts';
import { reloadAdvice, rowReload, toItemKind, type ReloadAdvice, type ReloadItem } from './reload.ts';
import { pageData, readPageData, resetPageData } from './pagedata.ts';
import { ask, askedNow, cancelAsk, cantWords, deletedWords, DIFFERS_REASON, headingState, isTicked, ofListed, questionWords, selectedWords, selecting, listDrawn, startSelecting, stopSelecting, restoreWords, tickHeading, tickRow, toggleWhy, turnedWords, turnLabel, turnTail, whyLines, whyShown, type Listed } from './selection.ts';

const names = toolNames as Record<Tool, string>;

/**
 * Opens a plugin's page on Plugins, where the plugin itself is handled. `marketplace`: its
 * marketplace's name, to find it by when the page lists that marketplace under another spelling of its address.
 */
export function openPlugin({ source, plugin, marketplace, tool }: { source?: string; plugin: string; marketplace?: string; tool?: HarnessId }) {
  const listed = listingOf(plugin, marketplace, source);
  market.nav = { source: listed?.source ?? source, marketName: listed ? undefined : marketplace, plugin, tab: 'plugins', find: '', category: undefined, hookTool: tool };
  showPage('plugins');
}

/**
 * The one mark of a plugin's item on its row: the plugin's glyph and "from <plugin>"; its title says which. `opens`: while the row is
 * open and a listing here has the plugin, a button to its page (pagesOf), marked ›, whose click doesn't close the row.
 */
export const pluginTag = (plugin: string, title: string, opens?: { id: string; open: () => void }) =>
  tagOf('.row-tag.row-part', title, [icon('puzzle', 12, 'tone-faint'), h('span.row-tag-text', {}, 'from ', h('span.row-tag-name', {}, plugin), opens ? ' ›' : '')], opens);
/** A row's tag (`look`, its classes), or, where it `opens` a page, a button that looks as it does, whose click doesn't open or close its row. */
const tagOf = (look: string, title: string, face: Child[], opens?: { id: string; open: () => void }) => (opens
  ? h(`button${look}.row-tag-opens`, { type: 'button', id: opens.id, title, onclick: (event: Event) => { event.stopPropagation(); opens.open(); } }, ...face)
  : h(`span${look}`, { title }, ...face));
/**
 * A plugin's page, for its tag on an opened row (pluginTag, sourceTag): where a listing here has it (its installs say so, or the
 * Plugins page's view lists it from `source`, else by its marketplace's name), the source to open it at and the tag's hover; else none.
 */
function pagesOf(plugin: string, marketName: string, source?: string) {
  const installs = installsOf(plugin, marketName), from = source ?? installs.find(install => install.listed)?.source, version = sharedVersion(installs);
  if (!installs.some(install => install.listed) && !listingOf(plugin, marketName, from)) return undefined;
  return { title: `${plugin}${version ? ` ${version}` : ''}, from ${marketName}. Opens its page.`, open: () => openPlugin({ source: from, plugin, marketplace: marketName }) };
}
/** A plugin's installs in the home on screen, every tool's. */
const installsOf = (plugin: string, marketName: string) => (state.home?.pluginItems ?? []).filter(install => install.plugin === plugin && install.marketName === marketName);
/** The version every one of a plugin's installs has ('' where none says one), or undefined where they differ. */
const sharedVersion = (installs: InstalledPlugin[]) => { const versions = new Set(installs.map(install => install.version ?? '')); return versions.size > 1 ? undefined : [...versions][0] ?? ''; };

// ---------- What a plugin installed whole brings (pluginrows.ts) ----------
/** A table's plugin rows for the home on screen, every kind's together by name (itemrow.ts byName), and the installs whose copy couldn't be read, once each. */
const plugged = (t: Table) => {
  const each = state.home ? t.kinds.map(kind => pageRows(state.home!, kind)) : [], named = (row: PluginRow) => ({ key: row.name.toLowerCase(), kind: kindOf(row) });
  return { rows: each.flatMap(rows => rows.rows).sort((first, second) => byName(named(first), named(second))), unread: [...new Set(each.flatMap(rows => rows.unread))] };
};


/**
 * Turns a plugin's item on or off in its tool at once, with its own switch or the whole plugin's (pluginswitch.ts). `byTool`: on a
 * tool's tab, the whole plugin's turn and its Undo by that tool's own setting alone (app.ts runSwitches), never the plugins record's.
 */
function switchPluginItem(item: PluginItemAt, row: ItemRow | PluginRow, byTool = false) {
  const draft: PluginDraft = new Map();
  const on = !itemOn(item);
  clickPluginItem(draft, item);
  const ops = [...draft.values()];
  void applyClick({ kind: kindOf(row), items: [item.name], rows: [rowKey(row)], changes: [], said: itemSaid(item, on, ops), pluginsOnly: true,
    plugins: { ops, ...(byTool ? { byTool } : {}) }, undone: undoneWords(item.name, on, names[item.tool]) });
}

/** Why an item a tool has through a plugin can't be switched on this page now, if it can't: the switch itself (pluginswitch.cantSwitch), or a home that can't be written. */
const cantSwitchHere = (item: PluginItemAt) => cantSwitch(item) ?? (state.home ? whyReadOnly(state.home) : undefined);

/**
 * The item's switch in one tool, in an opened row, where a click changes only this item there (pluginline.ts): on or off, applied
 * at once, with the tool's own switch for one item or (a skill in Claude Code) the whole plugin's, which its line says first.
 * `row`: the row it is drawn in, whose kind, key and ids it takes; `byTool`: as switchPluginItem's; `also`: what its click does
 * besides, said after (pluginLine offReaches: a whole plugin's Off in the Library from the last tool it is in use in).
 */
function pluginItemSwitch(item: PluginItemAt, row: ItemRow | PluginRow, byTool = false, also = '') {
  const id = elId('enable', row, item.tool);
  const on = itemOn(item);
  const why = cantSwitchHere(item);
  // A plugin item's own switch writes no kind's record: the home's gate (cantSwitchHere asks it too).
  const turn = () => switchPluginItem(item, row, byTool);
  const whole = item.kind === 'skill' && !ownSwitch(item);
  return wordToggle({ word: on ? 'On' : 'Off', on, label: also ? `${pluginItemLabel(item)} ${sentence(also)}.` : pluginItemLabel(item),
    disabled: why ?? writeOff(homeStops()), id, attrs: whole ? { 'aria-haspopup': 'dialog' } : undefined,
    onchange: whole ? () => reviewSkillScope({ rowId: idOf(row), key: libraryKeyOf(row), id, name: item.name, act: on ? 'keep-out' : 'let-in', reach: also,
      facts: lineFacts(item.kind, item.install.plugin, item.install.marketName, item.tool, item), confirm: turn }) : turn });
}
/**
 * A plugin's item's switch in its tool, in words: its state there, then what a click does (pluginswitch.ts clickWords) or why it
 * can't be switched here; an opened row's line and a tool's tab (tabPluginSwitch) say the same.
 */
const pluginItemLabel = (item: PluginItemAt) => `${item.name} in ${names[item.tool]}: ${itemOn(item) ? 'on' : 'off'}. ${cantSwitchHere(item) ?? clickWords(item)}`;

/** The tools a plugin is installed in, each with its version where they differ: "Claude Code 0.4.1 and Copilot CLI 0.5.0". */
function installedIn(installs: InstalledPlugin[]) {
  const one = sharedVersion(installs) !== undefined;
  return andList([...installs].sort((first, second) => byToolOrder(first.tool, second.tool)).map(install => `${names[install.tool]}${!one && install.version ? ` ${install.version}` : ''}`));
}
/** For In each tool (?): each tool's version of a plugin, where they differ ("release-helper: Claude Code 0.4.1 and Copilot CLI 0.5.0."). */
const versionsNote = (plugin: string, installs: InstalledPlugin[]) => (sharedVersion(installs) === undefined ? `${plugin}: ${installedIn(installs)}.` : undefined);
/**
 * A plugin a library row's tag can't name, in one line (details: one a tool has the item through, other than the plugin its own link
 * names): "varo-risk 1.10.0 · in Claude Code and Copilot CLI · Its page" (a link, to look: each act is on its tool's line), each
 * tool's version where they differ.
 */
function pluginStrip(plugin: string, marketName: string, installs: InstalledPlugin[], id: string) {
  const one = sharedVersion(installs), page = pagesOf(plugin, marketName);
  const link = page ? [h('button.inline-link', { type: 'button', id, onclick: (event: Event) => { event.stopPropagation(); page.open(); } }, 'Its page')] : [];
  const parts: Child[] = [`${plugin}${one ? ` ${one}` : ''}`, installs.length ? `in ${installedIn(installs)}` : 'installed in no tool here', ...link];
  return h('p.details-limits.details-note.details-part.plugin-strip', {}, icon('puzzle', 12, 'tone-muted'),
    h('span', {}, ...parts.flatMap((part, at) => (at ? [h('span.meta-dot', { 'aria-hidden': 'true' }, '·'), part] : [part]))));
}

/** A plugin row's marketplace source from this tool's install or any other install on the row. */
const pluginRowSource = (row: PluginRow, tool: HarnessId) => row.installs[tool]?.source ?? Object.values(row.installs).find(each => each?.source)?.source;

/** Only a verified missing destination participates in Add to all. Keep existing copies, installs and conflicts intact. */
function skillAim(row: ItemRow | PluginRow, facts: PluginLineFact): LineAim | undefined {
  const { plugin, marketName, tool, source, entry, box } = facts, home = state.home;
  if (!home || facts.kind !== 'skill' || facts.through || facts.installed || !entry || !source || facts.dropped || facts.unknownHere
      || typeof box !== 'object' || box.off && !box.installOnly || home.pluginRecordsUnread?.includes(tool)
      || !home.sync.managed.includes(tool) || entry.stale || entry.problem || !isPluginRow(row) && row.fromSource?.removed) return;
  const key = libraryKeyOf(row), name = nameOf(row);
  const detail = skillInventory(facts);
  const matches = detail?.offered && !detail.problem && Array.isArray(detail.offeredItems)
    ? detail.offeredItems.filter(part => part.kind === 'skill' && part.key === key) : undefined;
  if (matches && matches.length !== 1) return;
  const part = matches?.[0] ?? { kind: 'skill' as const, name, key, path: key };
  if (!compatibleItems(entry, plugin, tool, [part], home).ready.length) return;
  return { home: home.home, source, plugin, marketName, tool, act: 'place', only: { kind: 'skill', key }, item: { kind: 'skill', name } };
}

/** Main compares the inventory from the dialog again just before acting. */
function reviewedAim(aim: LineAim, facts: PluginLineFact): LineAim {
  if (facts.kind !== 'skill' || aim.only || !['install', 'place', 'place-items'].includes(aim.act)) return aim;
  const reviewed = skillInventory(facts)?.reviewRevision;
  return reviewed ? { ...aim, reviewed } : aim;
}

/** Keep the wider action distinct from the switch in both the original plugin row and its linked Library row. */
function skillMore(row: ItemRow | PluginRow, facts: PluginLineFact, act: SkillScope, id: string, disabled: boolean | string,
  confirm: () => void, primary?: HTMLElement | null, reach?: string, title?: string) {
  const { tool, plugin } = facts, where = names[tool];
  const label = act === 'let-in' ? 'Turn on plugin…' : act === 'keep-out' ? 'Turn off plugin…' : 'Add more…';
  const single = primary?.querySelector<HTMLElement>('[role="switch"][aria-checked="false"]') ?? undefined;
  const already = !!primary?.querySelector('[role="switch"][aria-checked="true"]') || !isPluginRow(row) && !!row.readsFrom?.[tool];
  const tip = title ?? (act === 'install' ? `Review installing the whole ${plugin} plugin in ${where}.` : `Review all compatible items from ${plugin} for ${where}.`);
  const sub = act === 'place' && facts.selective ? itemsCount(facts) : undefined;
  return h('button.skill-more', { type: 'button', id, 'aria-haspopup': 'dialog', 'aria-label': `${label} ${plugin} in ${where}`, title: tip,
    disabled: !!disabled, ...whyOff(disabled), onclick: () => reviewSkillScope({ rowId: idOf(row), key: libraryKeyOf(row), id, name: nameOf(row), facts, act, reach, single, already, confirm }) },
    label, sub ? h('span.line-box-sub', {}, sub) : null);
}

/**
 * A tool's line on a plugin's item (pluginline.ts lineControl), in two cells: Whole plugin (wholeCell: the plugin's box there, as its
 * page draws it, whose click is the line's whole-plugin act, or read-only where no click there turns the plugin, and Uninstall… after
 * it where the tool has it installed whole: lineUninstall, its question drawn under the line) and This <kind> (itemCell: the item's
 * switch, Put only's Off switch, or a word with its card); between them only what its click is doing, Copilot CLI's same-name servers
 * and the reload step; then its result with its Undo (resultLine: pluginstate.ts LineResult). Every box waits its turn in the page's
 * list (turnFromLine), and the focus it had goes to its result (toResult). On a tool's tab (`t.tool`) every line acts on the tool it
 * names alone, as in the Library, but for one thing: a whole plugin's Off (a `turn`, or a whole-plugin switch) is applied at once by
 * that tool's own setting (switchPluginItem `byTool`). `t`: the table a plugin's row is drawn in, whose details a placement keeps open
 * (keepOpenAcross: Put only, Put all items here). For the row's In each tool (?) card (pluginToolsCard): its notes (`switchNote`,
 * `claudeNote`, `reachNote`), and what its This <kind> cell holds (`loadedWhole`, `switching`, `wholeSwitch`, `aloneSwitch`);
 * `turnsWhole`: a click on it turns the whole plugin there (pluginrows.ts handledWhere).
 */
function pluginLine(row: ItemRow | PluginRow, facts: PluginLineFact, reload: string, t?: Table, inFiles = false, hasItemsOnly = false) {
  // A skill placed there would be read by each tool that reads its skills folder (OpenCode, Claude Code's): Put only says so.
  const readsFrom = facts.kind === 'skill' ? state.home?.skills.readsFrom ?? {} : {}, readers = (Object.keys(readsFrom) as HarnessId[]).filter(each => readsFrom[each] === facts.tool);
  const name = nameOf(row), key = libraryKeyOf(row);
  const target: PluginTarget = { plugin: facts.plugin, marketName: facts.marketName, source: facts.source ?? (isPluginRow(row) ? pluginRowSource(row, facts.tool) : facts.through?.install.source) };
  const busy = lineBusy(facts.plugin, facts.marketName, facts.tool), result = resultLine(row, facts.tool, target, shownRow(t, row, inFiles), t, inFiles);
  const aim = (act: LineAim['act'], only?: LineAim['only'], extra?: { stoppedParts?: string; confirm?: TakeApartConfirm }): LineAim => ({
    home: state.home!.home, source: facts.source!, marketName: facts.marketName, plugin: facts.plugin, tool: facts.tool, act,
    item: { kind: facts.kind, name }, ...(facts.yours?.length ? { yours: facts.yours } : {}), ...(only ? { only } : {}),
    ...(extra?.stoppedParts ? { stoppedParts: extra.stoppedParts } : {}), ...(extra?.confirm ? { confirm: extra.confirm } : {}),
  });
  const off = !!busy || (selectOff() ?? queueOff(homeStops())) || (!facts.source && 'Not read yet.');
  const [uninstall, uninstallQuestion] = lineUninstall(row, facts, !!off, () => turnFromLine(aim('uninstall'), {
    focusTarget: toResult(row, facts.tool, [elId('uninstall', row, facts.tool), `${elId('uninstall', row, facts.tool)}-confirm`]),
    reveal: sameOpeningReveal(t, row, inFiles, elId('uninstall', row, facts.tool)),
  }), t);
  const entry = facts.entry, listedPlugin = entry?.plugins.find(each => each.name === facts.plugin);
  const canTakeApart = !!canTakeApartIn(entry, facts.plugin, facts.tool, facts.box);
  const uninstallOffered = canTakeApart && ((!!uninstall && !uninstall.hasAttribute('disabled')) || !!uninstallQuestion);
  const rowSurvivesUninstall = isPluginRow(row)
    ? Object.keys(row.copies).some(other => other !== facts.tool)
    : !!inLibrary(itemOf(row)) && pluginOf(row.fromSource?.link ?? '') === facts.plugin && pluginMarketOf(row.fromSource?.link ?? '') === facts.marketName;
  let offeredItems: LineFacts['offeredItems'];
  let detail: PluginDetail | undefined;
  if (uninstallOffered && facts.tool === 'claude-cli' && facts.kind === 'skill' && facts.through
    && !state.home?.[kindOf(row)].unread?.includes(facts.tool)) {
    const detailKey = pluginKey(entry!.source, facts.plugin), ready = hasCurrentDetail(detailKey);
    const reveal = handoffReveal?.to === idOf(row) ? handoffReveal : undefined;
    if (!ready && typeof window.centralKnot?.pluginDetail === 'function') {
      readPluginDetail(entry!.source, facts.plugin, false);
      if (reveal) reveal.waitingDetail = detailKey;
    } else if (ready && reveal?.waitingDetail === detailKey) {
      reveal.waitingDetail = undefined;
      requestAnimationFrame(() => revealHandoff(reveal));
    }
    const read = ready ? shownDetail(detailKey) : undefined;
    if (read && read.offered && !read.problem) { detail = read; offeredItems = read.offeredItems; }
  }
  const owned = detail && facts.tool === 'claude-cli' && facts.kind === 'skill' ? claudeTakeApartState(state.home, facts.plugin, facts.marketName, key) : undefined;
  const asked: LineFacts = {
    ...facts, item: { name, key }, ...(readers.length ? { readers } : {}), ...(uninstallOffered ? { uninstallOffered } : {}), ...(rowSurvivesUninstall ? { rowSurvivesUninstall } : {}),
    ...(offeredItems ? { offeredItems } : {}), ...(detail ? { detail } : {}), ...(detail && entry && listedPlugin ? { uninstall: uninstallFacts(entry, listedPlugin, facts.tool, detail) } : {}),
    ...(owned ? { standaloneTarget: owned.standaloneTarget, targetUnreadable: owned.targetUnreadable, inspectSibling: owned.inspectSibling } : {}), ...(t?.tool ? { tab: t.tool as HarnessId } : {}),
  };
  const control = lineControl(asked);
  const activeSwitch = control.control === 'switch' && facts.through && !cantSwitch(facts.through) ? facts.through : undefined;
  const whole = activeSwitch ? wholeTurn(activeSwitch) : undefined;
  const byNameNote = !whole && activeSwitch && facts.tool === 'copilot-cli' && facts.kind === 'mcp'
    ? copilotByName(activeSwitch.name, !itemOn(activeSwitch)) : undefined;
  // Between the cells: what its click is doing, Copilot CLI's same-name servers, and the reload step until its result says it.
  const parts: DetailPart[] = [...(busy ? [{ text: busy }] : byNameNote ? [{ text: 'Same-name servers', card: byNameNote }] : []), ...(!result && reload ? [{ text: reload }] : [])];
  // A placement or take-apart on a plugin's own row gives its items rows of their own: the details stay open on its item's (keepOpenAcross).
  const press = (act: LineAim['act'], pressed: 'line' | 'line-all', only?: LineAim['only'], extra?: { stoppedParts?: string; confirm?: TakeApartConfirm }, onChanged?: () => OutcomeCompletion | undefined) => () => turnFromLine(
    reviewedAim(aim(act, only, extra), facts), {
      handoff: (act === 'place' || act === 'place-items' || act === 'take-apart') && t && isPluginRow(row) ? keepOpenAcross(t, row, facts.tool, pressed, act === 'take-apart') : undefined,
      focusTarget: toResult(row, facts.tool, act === 'take-apart' ? [elId(pressed, row, facts.tool), `${elId('take-apart', row, facts.tool)}-confirm`] : [elId(pressed, row, facts.tool)]),
      onChanged,
      reveal: sameOpeningReveal(t, row, inFiles, elId(pressed, row, facts.tool)),
    },
  );
  const [openTakeApart, takeApartQuestion] = lineTakeApart(row, facts, asked, listedPlugin, !!off,
    (stoppedParts, confirm, onChanged) => press('take-apart', 'line', { kind: 'skill', key }, { stoppedParts, confirm }, onChanged)(), t, inFiles);
  const question = uninstallQuestion ?? takeApartQuestion;
  const claudeNote = control.uninstallTitle;
  // Uninstall… is short in its cell; its name and hover say which plugin, from which tool, and Claude Code's whole-plugin note.
  if (uninstall) {
    const full = `Uninstall ${pluginTitle(listedPlugin!)} from ${names[facts.tool]}…`;
    if (facts.kind === 'skill') uninstall.replaceChildren(h('span', {}, 'Uninstall…'), icon('trash-2', 14));
    uninstall.setAttribute('aria-label', full);
    uninstall.setAttribute('title', [full, claudeNote].filter(Boolean).join(' '));
    if (claudeNote) uninstall.setAttribute('aria-description', claudeNote);
  }
  // The Library's Off from the last tool the plugin is in use in, by its box or (a plugin that is this item alone) its switch, also
  // takes its items placed alone in other tools out: said before the click, and in the card.
  const reach = (control.control === 'button' && control.act === 'keep-out') || (!!whole && !t?.tool && itemOn(activeSwitch!)) ? offReaches(facts) : '';
  const cell: LineCell = { row, facts, asked, control, press, off, busy, uninstall, reach, openTakeApart };
  const there = names[facts.tool];
  const switchNote = whole
    ? `${there}’s switch turns ${whole.replace(` in ${there}`, '')}${facts.parts?.commands ? `, with its ${plural(facts.parts.commands, 'command')}` : ''}.`
    : byNameNote;
  const placing = control.control === 'button' && control.only && facts.kind === 'skill';
  const add = placing ? skillAim(row, facts) : undefined;
  const offered = placing && !add ? skillInventory(facts)?.offeredItems : undefined;
  const match = Array.isArray(offered) ? offered.find(part => part.kind === 'skill' && part.key === key) : undefined;
  const why = match?.cannot?.[facts.tool] ?? match?.unreadable ?? 'This skill can’t be placed on its own here.';
  const item = itemCell(placing && !add ? { ...cell, off: why } : cell, t, hasItemsOnly);
  return {
    parts, result: takeApartQuestion ? null : result, question, whole: wholeCell(cell, item), item, add, plugin: facts.plugin, switchNote, claudeNote,
    reachNote: reach && !whole && facts.kind === 'skill'
      ? `If you turn off ${facts.plugin} in ${there}, ${reach}.`
      : reach ? `${whole ? `Switching ${name} off in ${there}` : `Unticking ${there}’s box`} turns ${facts.plugin} off there; ${reach}.` : undefined,
    // A word under This <kind> that says the tool loads it only with the whole plugin (itemCell): the In each tool (?) card says what it means.
    loadedWhole: !!facts.through && control.control !== 'switch' && !control.takeApart && !ownSwitch(facts.through),
    switching: control.control === 'switch' && !!facts.through && ownSwitch(facts.through),
    wholeSwitch: control.control === 'switch' && !!facts.through && !ownSwitch(facts.through),
    aloneSwitch: control.control === 'button' && !!control.only,
    takeApartSwitch: !!control.takeApart,
    turnsWhole: control.control === 'turn' || !!whole,
  };
}
/**
 * What a tool's line's two cells are drawn from (pluginLine): its facts, as lineControl was asked them (`asked`), its control, its acts'
 * press, why they can't be pressed now, and what the Library's Off there also turns off (`reach`: offReaches).
 */
interface LineCell {
  row: ItemRow | PluginRow; facts: PluginLineFact; asked: LineFacts; control: LineControl; off: boolean | string; busy?: string; uninstall: HTMLElement | null; reach: string;
  press: (act: LineAim['act'], pressed: 'line' | 'line-all', only?: LineAim['only'], extra?: { stoppedParts?: string; confirm?: TakeApartConfirm }, onChanged?: () => OutcomeCompletion | undefined) => () => void;
  openTakeApart?: () => void;
}

/** The Whole plugin box's verb where it puts a plugin's items in a tool that takes no plugins. */
const PUT_ALL = 'Put all items here';
/**
 * A tool's Whole plugin cell (pluginLine): the plugin's box there (wholeBox), as its page draws it. Its click is the line's act on the
 * whole plugin (turnFromLine, or on a tab its turn by the tool's own setting), its hover what that does and, in the Library from the
 * last tool the plugin is in use in, what its untick also turns off (`reach`). Where the tool has the plugin and no click there turns
 * it (an item with a switch of its own, a copy that lacks the item, a listing that isn't here or can't be told), the same box drawn
 * read-only, ticked while it is on, its hover saying what does act there (actsThere); a tool that takes no plugins with its items
 * there, ticked or some (itemsThereBox). Uninstall… after it, set apart by a dot, where the tool has it installed whole. A dash, its
 * reason on its card, where the tool lacks the plugin and nothing can be done for it there, or loads no such item from a plugin
 * (notLoaded); nothing while the plugin's reading is still to come.
 */
function wholeCell(cell: LineCell, item: HTMLElement): HTMLElement {
  const { row, facts, control, press, off, busy, uninstall, reach } = cell;
  const where = names[facts.tool], plugin = facts.plugin, through = facts.through, has = through?.install ?? facts.installed;
  const lacks = `${plugin} isn’t installed in ${where}.`, takesNone = `${where} takes no plugins.`;
  // Where the tool has it, its box's hover says first its state there, with its version there.
  const standing = has ? `${plugin}${has.version ? ` ${has.version}` : ''} in ${where}: ${has.off ? 'installed, turned off' : 'on'}.` : '';
  const id = (pressed: 'line' | 'line-all') => elId(pressed, row, facts.tool), why = busy ?? off;
  const keptOff = has?.off ? 'kept-off' as const : undefined;
  const dash = (reason: string) => infoMark(elId('line-why', row, facts.tool), `${plugin} in ${where}`, reason, { face: lookOf('cannot'), look: 'line-word' });
  let box: HTMLElement | null = null;
  const scope = skillScope(facts, control);
  if (scope) {
    const slot = scope === 'keep-out' && !control.takeApart ? 'line' : 'line-all';
    const direct = control.control === 'turn' && through;
    const description = control.control === 'button' || control.control === 'turn' ? control.title : '';
    const title = through ? `${standing} ${description}${reach ? ` ${sentence(reach)}.` : ''}` : undefined;
    box = skillMore(row, facts, scope, id(slot), direct ? busy ?? cantSwitchHere(direct) ?? writeOff(homeStops()) : why,
      direct ? () => switchPluginItem(direct, row, true) : press(scope, slot), item, reach, title);
  } else if (control.control === 'turn' && through) {
    box = wholeBox(id(control.takeApart ? 'line-all' : 'line'), through.install.off ? 'unticked' : 'ticked', `${standing} ${control.title}`,
      () => switchPluginItem(through, row, true), busy ?? cantSwitchHere(through) ?? writeOff(homeStops()), undefined, keptOff);
  } else if (control.control === 'button' && control.only) {
    // Beside Put only <item> here, the whole plugin's act where there is one (pluginline.ts LineControl `alt`), else why there is none.
    const alt = control.alt, act = alt?.act ?? 'place';
    if (alt) {
      const mixed = act === 'place' && !!facts.selective;
      const [verb, sub] = act === 'install' ? installLabel(facts) : [PUT_ALL, mixed ? itemsCount(facts) : undefined];
      const lead = act === 'install' ? lacks : mixed ? itemsSomeLead(facts) : takesNone;
      box = wholeBox(id('line-all'), mixed ? 'some' : 'unticked', `${lead} ${alt.title}`, press(act, 'line-all'), why, verb, undefined, sub);
    } else if (typeof facts.box === 'object' && facts.box.off) box = dash(facts.box.off);
    else if (notLoaded(facts)) box = dash(notLoadedWhy(facts, nameOf(row)));
  } else if (control.control === 'button') {
    const { act, title } = control, slot = control.takeApart ? 'line-all' : 'line';
    const mixed = act === 'place' && !!facts.selective, [instVerb, instSub] = installLabel(facts);
    const [shown, lead, verb, sub] = act === 'keep-out' ? ['ticked', standing] as const : act === 'let-in' ? ['unticked', standing] as const
      : act === 'install' ? ['unticked', lacks, instVerb, instSub] as const
      : [mixed ? 'some' : 'unticked', mixed ? itemsSomeLead(facts) : takesNone, PUT_ALL, mixed ? itemsCount(facts) : undefined] as const;
    box = wholeBox(id(slot), shown, `${lead} ${title}${reach ? ` ${sentence(reach)}.` : ''}`, press(act, slot), why, verb, act === 'let-in' ? keptOff : undefined, sub);
  } else if (!takesPlugins(facts.tool) && typeof facts.box === 'object' && facts.box.ticked && !facts.box.off && !facts.dropped) {
    // Its items are there (on a plugin's own row, whose item isn't): ticked, or some of them; it unticks on the plugin's page.
    box = itemsThereBox(id('line'), facts);
  } else if (has) {
    box = wholeBox(id('line'), has.off ? 'unticked' : 'ticked', [standing, actsThere(cell)].filter(Boolean).join(' '), undefined, false, undefined, keptOff);
  } else if (control.control === 'none' && control.sentence) {
    box = dash(asSentences(control.sentence, control.title));
  } else if (notLoaded(facts)) box = dash(notLoadedWhy(facts, nameOf(row)));
  return h('span.line-cell.line-cell-whole', {}, box, box && uninstall && !scope ? h('span.meta-dot', { 'aria-hidden': 'true' }, '·') : null, uninstall);
}
/**
 * What acts on a plugin a tool has where no click on its line turns it (wholeCell's read-only box), in words: the item's own switch
 * or a whole-plugin switch, or why the plugin can't be turned there from here (the line's `none` sentence), and
 * Uninstall… where it is offered.
 */
function actsThere({ row, facts, control, uninstall }: LineCell): string {
  const through = facts.through, kind = thisKind(kindOf(row));
  const switched = control.control === 'switch' && through && !cantSwitchHere(through)
    ? (wholeTurn(through) ? `This ${kind}’s switch turns the whole plugin off there.` : `This ${kind}’s switch turns ${nameOf(row)} on or off there.`) : '';
  return asSentences(switched, through && control.control === 'none' ? asSentences(control.sentence, control.title) : '',
    uninstall && !uninstall.hasAttribute('disabled') ? `Uninstall… removes it from ${names[facts.tool]}.` : '');
}
/** Sentences joined, each ended with a stop where it has none, empty ones left out. */
const asSentences = (...texts: (string | undefined)[]) => texts.filter(Boolean).map(text => (/[.!?]$/.test(text!) ? text : `${text}.`)).join(' ');
/** Install button label + quiet sub-line where a native tool skips this kind of plugin item (Codex agents). */
const installLabel = (facts: LineFacts): [string, string | undefined] =>
  (!loadsKind(facts.tool, facts.kind) ? ['Install plugin', `skips ${partWords[facts.kind][1]}`] : ['Install', undefined]);
/** Short "M of N" count for an items-only tool's partial box, or undefined when the denominator is unknown/zero. */
function itemsCount(facts: PluginLineFact): string | undefined {
  const items = facts.entry?.items?.[facts.plugin], of = items?.of[facts.tool] ?? 0;
  if (!of) return undefined;
  return `${Math.max(0, (items!.on[facts.tool] ?? 0) - (items!.keptOut?.[facts.tool] ?? 0))} of ${of}`;
}
/** Hover lead for a selectively populated items-only tool's mixed box. */
const itemsSomeLead = (facts: PluginLineFact) => (facts.entry?.items?.[facts.plugin]?.of[facts.tool]
  ? `${itemsOnWords(facts.entry, facts.plugin, facts.tool, ` in ${names[facts.tool]}`)}.`
  : `Some of ${facts.plugin}’s items are in ${names[facts.tool]}.`);
/** A tool that takes no plugins with a plugin's items there (its box on the plugin's page ticked): its box ticked, or some with its count, read-only; it unticks on the plugin's page. */
function itemsThereBox(id: string, facts: PluginLineFact) {
  const some = !!facts.entry && !itemsAllIn(facts.entry, facts.plugin, facts.tool);
  return wholeBox(id, some ? 'some' : 'ticked', `${some ? 'Some of ' : ''}${facts.plugin}’s items are in ${names[facts.tool]}, following the plugin.`, undefined, false, some ? itemsCount(facts) : undefined);
}
/** Whether a tool that takes plugins loads no item of this kind from a plugin, and has none of it (pluginline.ts install: Codex and an agent). */
const notLoaded = (facts: LineFacts) => takesPlugins(facts.tool) && !loadsKind(facts.tool, facts.kind) && !facts.through && !facts.installed;
/** Why a Whole plugin cell has no box where the tool loads no such item from a plugin (notLoaded). */
const notLoadedWhy = (facts: LineFacts, item: string) =>
  `${facts.plugin} isn’t installed in ${names[facts.tool]}, and ${names[facts.tool]} doesn’t load a plugin’s ${partWords[facts.kind][1]}, so installing it there wouldn’t bring ${item}.`;
/** A box's face in the plugin page's look (pluginparts.ts boxLook). */
const lookOf = (shown: Parameters<typeof boxLook>[0], mark?: Parameters<typeof boxLook>[1]) => {
  const { look, glyph } = boxLook(shown, mark);
  return h(`span.cell-button.cell-box.${look}`, { 'aria-hidden': 'true' }, glyph());
};
/**
 * The Whole plugin box on a tool's line, in the plugin page's look: a checkbox named by its verb (Install, Put all items here), drawn
 * inside it so a click on either acts, its state there and what a click does (`words`, its hover); `act`: its click, none where the
 * line has none (drawn disabled: read-only); `off`: why it can't be clicked now, its hover then.
 */
function wholeBox(id: string, shown: 'ticked' | 'some' | 'unticked', words: string, act?: () => void, off: boolean | string = false, verb?: string, mark?: Parameters<typeof boxLook>[1], sub?: string) {
  return h('button.line-box', { type: 'button', id, role: 'checkbox', 'aria-checked': shown === 'some' ? 'mixed' : String(shown === 'ticked'), 'aria-label': verb ? `${verb}. ${words}` : words, title: words,
    disabled: !act || !!off, ...whyOff(off), onclick: (event: Event) => { event.stopPropagation(); if (act && !off) act(); } },
  lookOf(shown, mark), verb ? (sub ? h('span.line-box-stack', {}, h('span.line-box-verb', {}, verb), h('span.line-box-sub', {}, sub)) : h('span.line-box-verb', {}, verb)) : null);
}
/**
 * What the Library's Off of a plugin in the last tool it is in use in does besides, as a clause said before the click (its box's or
 * whole-plugin switch's hover, and the card): that Off turns the plugin Off (marketplaces.ts turn turnedEntry: the record On, and every
 * other tool that uses it kept out of it), which takes its items placed alone in other tools out too (`offAll`): those tools, and apart
 * those whose placed copy is off already (library.ts wantedIn). '' where it reaches no other tool.
 */
function offReaches(facts: PluginLineFact): string {
  const record = facts.entry?.switches?.[facts.plugin]?.entry, tools = market.view?.tools ?? [];
  if (!facts.entry || !record?.on || !tools.filter(each => inUseIn(facts.entry!, facts.plugin, each)).every(each => each === facts.tool || record.except.includes(each))) return '';
  const placed = aloneTools(record.alone).filter(each => each !== facts.tool && tools.includes(each));
  const onThere = (tool: HarnessId) => (['skill', 'agent', 'mcp'] as const).some(kind => Object.values(state.home?.[pageOfPart[kind]]?.library ?? {})
    .some(item => !!record.alone?.[tool]?.includes(aloneId(kind, item.key)) && wantedIn(item, tool)));
  const on = placed.filter(onThere), already = placed.filter(tool => !on.includes(tool));
  return [on.length ? `its items placed alone in ${toolsInWords(on)} go off too` : '',
    already.length ? `${on.length ? 'this' : 'it'} also affects its items placed alone in ${toolsInWords(already)}, off there already` : ''].filter(Boolean).join('; ');
}
/**
 * A tool's This <kind> cell (pluginLine): the item's own switch there (pluginItemSwitch), Put only's Off switch, or, where no click
 * there changes this item alone, a word with its card: With plugin (the tool loads it only with the whole plugin, on there: what turns
 * it, or why nothing here can), Plugin off (installed and turned off there), or a dash (that tool's copy lacks it, it loads no such item
 * of a plugin, or the plugin's other items are there and this one isn't).
 */
function itemCell({ row, facts, asked, control, press, off, reach, openTakeApart }: LineCell, t?: Table, hasItemsOnly = false): HTMLElement {
  const where = names[facts.tool], item = nameOf(row), through = facts.through;
  const word = (face: Child[], card: string) => infoMark(elId('line-scope', row, facts.tool), `${item} in ${where}`, card, { face, look: 'line-word' });
  const ticked = !takesPlugins(facts.tool) && typeof facts.box === 'object' && facts.box.ticked;
  const reason = control.control === 'none' ? asSentences(control.sentence, control.title) : '';
  const boxCol = hasItemsOnly ? 'Plugin or its items' : 'Whole plugin';
  let shown: HTMLElement | null = null;
  // On any tab, a switch that turns the whole plugin goes by that tool's own setting; an item's own switch keeps its route.
  if (control.control === 'switch' && through) shown = pluginItemSwitch(through, row, !!t?.tool && !ownSwitch(through), reach);
  else if (control.control === 'button' && control.only) {
    shown = wordToggle({ word: 'Off', on: false, label: control.label!, disabled: off, id: elId('line', row, facts.tool), attrs: { title: control.title, 'aria-description': control.title },
      onchange: press('place', 'line', control.only) });
  } else if (control.takeApart && openTakeApart) {
    shown = wordToggle({ word: 'On', on: true, label: control.takeApart.title, disabled: off, id: elId('line', row, facts.tool), attrs: { title: control.takeApart.title, 'aria-description': control.takeApart.title },
      onchange: openTakeApart });
  } else if (through?.install.off) {
    const acts = control.control === 'turn' || (control.control === 'button' && control.act === 'let-in');
    const action = facts.kind === 'skill' ? ' Choose Turn on plugin… to review everything that comes on.' : ` Tick its ${boxCol} box to turn it on.`;
    shown = word([icon('puzzle', 12), 'Plugin off'], `${through.install.plugin} is installed in ${where} and turned off, so ${item} is off there.${acts ? action : reason ? ` ${reason}` : ''}`);
  } else if (through) {
    // Its Whole plugin / Plugin or its items box turns it, where a click there acts; else (unlisted, ambiguous, held) why nothing here can.
    const alone = placesAloneAfterUninstall(through, asked) ? ' To have it here alone: Uninstall…, then this switch puts it in alone.' : '';
    const turns = control.control !== 'none' ? (facts.kind === 'skill' ? 'turns off with the whole plugin. Review the other items first.' : `turns on and off with the ${boxCol} box.`) : `is on there while ${through.install.plugin} is.${reason ? ` ${reason}` : ''}`;
    shown = word([icon('puzzle', 12), 'With plugin'], `On in ${where} with ${through.install.plugin}. ${noSingleSwitch(facts.tool, facts.kind)}, so ${item} ${turns}${alone}`);
  } else if (facts.kind === 'skill' && facts.yours?.some(part => samePart(part, { kind: 'skill', name: item })
    || samePart(part, { kind: 'skill', name: libraryKeyOf(row) }))) {
    shown = word(['Own copy'], `${where} has its own copy of ${item}. Adding other items leaves it unchanged.`);
  } else if (control.control === 'none' && (facts.installed || notLoaded(facts) || ticked)) shown = word([lookOf('cannot')], control.sentence);
  return h('span.line-cell.line-cell-item', {}, shown);
}
/**
 * Focus target for a line act, inline Undo, or row handoff (pluginstate.ts FocusTarget): resolves Undo or Close against
 * the final drawn destination before row fallbacks, preserving intentional focus moves.
 */
function resultFocusTarget(rowKeyId: string, tool: HarnessId, openers: readonly string[], undo = false, allowBody = false): FocusTarget {
  const fromIds = [...openers];
  return {
    openers: fromIds,
    ...(allowBody ? { allowBody: true } : {}),
    to: (where, drawn) => {
      const buttons = drawn ? [...drawn.querySelectorAll<HTMLElement>('button')] : [];
      const liveUndo = buttons.find(el => el.id.startsWith('line-undo-'))?.id;
      const liveClose = buttons.find(el => el.id.startsWith('line-close-'))?.id;
      const liveControl = [...(drawn?.closest('.details-tool')?.querySelector('.details-tool-head')?.querySelectorAll<HTMLElement>('button') ?? [])]
        .find(el => !(el as HTMLButtonElement).disabled)?.id;
      const fallbacks = [partId('enable', rowKeyId, tool), partId('line', rowKeyId, tool), partId('line-all', rowKeyId, tool), liveControl, partId('open', rowKeyId)];
      const lineHead = [liveUndo, partId('line-undo', rowKeyId, tool), liveClose, partId('line-close', rowKeyId, tool)];
      return (where === 'header' ? ['outcome-undo', 'outcome-dismiss', ...fromIds, ...fallbacks]
        : undo ? [...lineHead, ...fallbacks, ...fromIds] : [...lineHead, ...fromIds, ...fallbacks]).filter((id): id is string => !!id);
    },
    after: (where, targets) => {
      if (where === 'line') requestAnimationFrame(() => {
        const active = document.activeElement as HTMLElement | null;
        if (!active || !targets.includes(active.id)) return;
        const box = active.closest('.details-tool-results') ?? active.closest('.details-tool-result') ?? active;
        scrollIntoBox(box, 'nearest', 8, stickyTopClear(box));
      });
    },
  };
}
const toResult = (row: ItemRow | PluginRow, tool: HarnessId, openers: readonly string[], undo = false): FocusTarget =>
  resultFocusTarget(idOf(row), tool, openers, undo);
/**
 * Reveals a newly drawn line result before `inSight()` chooses inline vs header, when the exact initiating row opening is still
 * open and either its `.details-tool-head` is in sight or the click started in sight and the user hasn't scrolled (so a sibling row
 * added above the opened row by Put all doesn't force header fallback).
 */
function sameOpeningReveal(t: Table | undefined, row: ItemRow | PluginRow, inFiles = false, pressedId?: string): ((drawn: Element) => void) | undefined {
  const opened = shownRow(t, row, inFiles), visit = state.visit, home = state.home?.home;
  if (!opened) return undefined;
  const startEl = pressedId ? document.getElementById(pressedId) : null;
  const startScroller = startEl?.closest<HTMLElement>('.scroll');
  const startHead = startEl?.closest('.details-tool')?.querySelector<HTMLElement>('.details-tool-head');
  const startTop = startScroller?.scrollTop;
  const startedInSight = !!(startHead && startScroller && (() => {
    const box = startScroller.getBoundingClientRect(), hr = startHead.getBoundingClientRect(), clear = stickyTopClear(startHead);
    return hr.top >= box.top + clear - 1 && hr.bottom <= box.bottom + 1;
  })());
  return drawn => {
    const now = shownRow(t, row, inFiles);
    if (state.visit !== visit || state.home?.home !== home || !now || now.row !== opened.row || now.opening !== opened.opening) return;
    const whole = drawn.closest('.details-tool-results') ?? drawn, scroller = whole.closest<HTMLElement>('.scroll');
    const toolHead = whole.closest('.details-tool')?.querySelector<HTMLElement>('.details-tool-head');
    if (!toolHead || !scroller) return;
    const clear = stickyTopClear(whole), box = scroller.getBoundingClientRect(), topEdge = box.top + clear, headRect = toolHead.getBoundingClientRect();
    const headInSight = headRect.top >= topEdge - 1 && headRect.bottom <= box.bottom + 1;
    const unchangedScroll = startedInSight && startTop !== undefined && Math.abs(scroller.scrollTop - startTop) <= 1;
    if (!headInSight && !unchangedScroll) return;
    const resRect = whole.getBoundingClientRect();
    if (resRect.bottom > box.bottom) scroller.scrollTop += Math.min(Math.ceil(resRect.bottom - box.bottom + 4), Math.max(0, Math.floor(headRect.top - topEdge)));
    else if (resRect.top < topEdge) scroller.scrollTop = Math.max(0, scroller.scrollTop - Math.ceil(topEdge - resRect.top + 4));
  };
}
/** Marketplace-qualified plugin key when `target.source` is known. */
const targetKey = (target: PluginTarget) => (target.plugin && target.marketName && target.source
  ? pluginTargetKey({ plugin: target.plugin, marketName: target.marketName, source: target.source }) : undefined);

/** A Put only or inline Undo handoff waiting for the Library's refreshed Find answer before migrating View.comparing. */
interface PendingOpen {
  view: View; from: string; to: string; key: string; pluginRowKey: string; kind: PageKind; part: PartKind;
  name: string; tool: HarnessId; target: PluginTarget; fromBtnId: string; hadFocus: boolean; visit: number; home: string; readId: number; openedAt: number; find: string;
  stored: LineResult;
  qualifiedLink?: string;
  reverse?: true;
}
let pendingOpen: PendingOpen | undefined;
/** The table currently on screen matching `t`'s view (Library segment kinds may have changed while a click ran), or undefined if the view was left. */
function currentTableFor(t: Table): Table | undefined {
  if (!t.tool) return state.page === 'library' && state.libraryView === 'list' ? { ...t, kinds: segmentKinds() } : undefined;
  return state.page === 'harnesses' && state.harness === t.tool && harnessKindShown() === t.kinds[0] ? t : undefined;
}
/** One-shot placement scroll handoff: aligns row + result on frame 1, and re-aligns once if an async plugin detail expands above it without user scroll. */
let handoffReveal: { view: View; to: string; result: string; plugin?: string; visit: number; home: string; scrollTop?: [number, number]; waitingDetail?: string } | undefined;
/**
 * Brings the handoff's row and its line result into view, and answers whether the result, with any profile sentence under it, is
 * then wholly in view: where it was, moved by the scroll just made (pluginstate.ts applyOutcome places the result by it).
 */
function revealHandoff(pending: NonNullable<typeof handoffReveal>): boolean {
  if (handoffReveal !== pending) return false;
  const rowEl = pending.view.comparing === pending.to && state.visit === pending.visit && state.home?.home === pending.home
    ? document.querySelector<HTMLElement>(`.ov-row[data-key="${CSS.escape(pending.to)}"]`) : null;
  const list = rowEl?.closest<HTMLElement>('.scroll');
  if (!rowEl || !list) { handoffReveal = undefined; return false; }
  const resSel = `[data-result="${CSS.escape(pending.result)}"]${pending.plugin ? `[data-result-plugin="${CSS.escape(pending.plugin)}"]` : ''}`;
  const resEl = document.querySelector<HTMLElement>(resSel);
  const resBox = resEl?.closest<HTMLElement>('.details-tool-results') ?? resEl;
  const resScroller = resBox?.closest<HTMLElement>('.scroll'), track = resScroller ?? list;
  if (pending.scrollTop && (Math.abs(list.scrollTop - pending.scrollTop[0]) > 1 || Math.abs(track.scrollTop - pending.scrollTop[1]) > 1)) { handoffReveal = undefined; return false; }
  const before = resBox?.getBoundingClientRect(), trackTop = track.scrollTop;
  const clear = stickyTopClear(resBox);
  const margin = parseFloat(getComputedStyle(rowEl).scrollMarginTop) || 0, lr = list.getBoundingClientRect(), rr = rowAnchor(rowEl).getBoundingClientRect();
  const pullUp = rr.top - margin < lr.top ? lr.top - (rr.top - margin) : 0;
  if (resBox && resScroller === list) {
    const resRect = resBox.getBoundingClientRect(), topEdge = lr.top + clear;
    const rawHead = resBox.closest('.details-tool')?.querySelector<HTMLElement>('.details-tool-head')?.getBoundingClientRect();
    const headRect = rawHead && rawHead.height > 0 ? rawHead : undefined;
    if (resRect.bottom > lr.bottom) list.scrollTop += Math.ceil(Math.min(resRect.bottom - lr.bottom, Math.max(0, (headRect ? headRect.top : resRect.top) - topEdge)));
    else if (resRect.top < topEdge) list.scrollTop -= Math.ceil(topEdge - (headRect && resRect.bottom - headRect.top <= lr.bottom - topEdge ? headRect.top : resRect.top) + 4);
    else if (pullUp > 0) list.scrollTop -= Math.min(Math.ceil(pullUp), Math.floor(lr.bottom - resRect.bottom));
  } else {
    if (pullUp > 0) list.scrollTop -= Math.ceil(pullUp);
    scrollIntoBox(resBox, 'nearest', 12, clear);
  }
  pending.scrollTop = [list.scrollTop, track.scrollTop];
  if (!pending.waitingDetail) handoffReveal = undefined;
  const moved = track.scrollTop - trackTop, box = track.getBoundingClientRect();
  return !!before && before.top - moved >= box.top + clear - 1 && before.bottom - moved <= box.bottom + 1;
}
/**
 * Selects `to` before draw and arms `handoffReveal` so async plugin detail settlement and the next frame's
 * `revealHandoff` align the moved row and its line result; focus is applied after reveal through `applyOutcome`.
 */
function startHandoff(cur: Table, to: string, part: PartKind, name: string, tool: HarnessId, plugin?: string): () => Promise<boolean> {
  cur.view.comparing = to;
  const pending = handoffReveal = { view: cur.view, to, result: resultKey({ tool, item: { kind: part, name } }), ...(plugin ? { plugin } : {}), visit: state.visit, home: state.home?.home ?? '' };
  return () => new Promise(done => requestAnimationFrame(() => done(revealHandoff(pending))));
}
/** Whether a Find-deferred handoff still matches the current home read, visit, open source row and folded (or take-apart qualified) replacement. */
const holdsPending = (p: PendingOpen, view: View) =>
  p.view === view && view.comparing === p.from && view.openedAt === p.openedAt
  && state.visit === p.visit && !!state.home && state.home.home === p.home && state.home.readId === p.readId
  && view.find === p.find && (p.reverse
    ? !state.home[p.kind].items.some(each => each.key === p.key) && pageRows(state.home, p.kind).rows.some(each => each.key === p.pluginRowKey)
    : (!!pageRows(state.home, p.kind).folded.get(p.key)?.some(each => each.key === p.pluginRowKey)
      || (!!p.qualifiedLink && state.home[p.kind].items.some(each => each.key === p.key && each.fromSource?.link === p.qualifiedLink))));
/** Resolves a Find-deferred handoff once the refreshed search answer lands (askAgain), checking result liveness before mutating row/header/focus. */
function settlePendingOpen(): { status: 'moved'; completion: OutcomeCompletion } | { status: 'dropped' | 'none' } {
  const p = pendingOpen;
  if (!p) return { status: 'none' };
  const cur = currentTableFor({ kinds: segmentKinds(), view: p.view });
  if (!cur || !holdsPending(p, cur.view)) { pendingOpen = undefined; return { status: 'dropped' }; }
  const answer = answerFor(cur);
  // Keep waiting while search is still reading or its reply is for an older HomeView readId than the refresh that folded the row.
  if (findAnswer.state === 'reading' || !answer || (answer.readId !== undefined && answer.readId < p.readId)) return { status: 'none' };
  pendingOpen = undefined;
  const { shown, plugins } = drawnRows(cur, pinnedHere(cur));
  const dest = (p.reverse ? plugins : shown).find(each => idOf(each) === p.to);
  if (!dest || !isLiveResult(p.stored)) return { status: 'dropped' };
  let revealDeferred: (() => Promise<boolean>) | undefined;
  return {
    status: 'moved',
    completion: {
      outcome: {
        kind: 'deferred-line',
        stored: p.stored,
        prepare: () => { revealDeferred = startHandoff(cur, p.to, p.part, p.name, p.tool, targetKey(p.target)); },
        reveal: () => (revealDeferred ? revealDeferred() : Promise.resolve(false)),
      },
      focusTarget: p.hadFocus ? resultFocusTarget(p.to, p.tool, [p.fromBtnId, 'outcome-undo', 'outcome-dismiss'], true, true) : undefined,
    },
  };
}
/**
 * A placement or take-apart on a plugin's row's line gives its item a row of its own in the Library, into which the plugin's row
 * is folded (or, for take-apart once uninstalled everywhere, replaced by the canonical Library row linked to that plugin@marketplace).
 * Selects the destination row before draw and returns reveal geometry + destination focus candidates to `applyOutcome`.
 */
function keepOpenAcross(t: Table, row: PluginRow, tool: HarnessId, pressed: 'line' | 'line-all' | 'add-all' = 'line', takeApart = false): (stored: LineResult) => LineHandoff | undefined {
  const from = idOf(row), key = libraryKeyOf(row), kind = kindOf(row), to = rowId(kind, key), visit = state.visit, home = state.home?.home, opened = t.view.openedAt;
  const fromBtnId = pressed === 'add-all' ? elId(pressed, row) : elId(pressed, row, tool);
  const name = nameOf(row), qualifiedLink = takeApart ? pluginLink(row.plugin, row.marketName) : undefined;
  return stored => {
    const cur = currentTableFor(t), view = t.view;
    if (!cur || !home || view.comparing !== from || view.openedAt !== opened || state.visit !== visit || !state.home || state.home.home !== home) return undefined;
    const folded = !!pageRows(state.home, kind).folded.get(key)?.some(each => each.key === row.key);
    const qualified = !!qualifiedLink && state.home[kind].items.some(each => each.key === key && each.fromSource?.link === qualifiedLink);
    if (!folded && !qualified) return undefined;
    const target: PluginTarget = { plugin: row.plugin, marketName: row.marketName, source: pluginRowSource(row, tool) };
    if (drawnRows(cur, pinnedHere(cur)).shown.some(each => idOf(each) === to)) {
      pendingOpen = undefined;
      return {
        reveal: startHandoff(cur, to, row.kind, name, tool, targetKey(target)),
        focusTarget: resultFocusTarget(to, tool, [fromBtnId, 'outcome-undo', 'outcome-dismiss'], true),
      };
    }
    const dest = rowsIn(cur).find(each => idOf(each) === to);
    const ans = answerFor(cur);
    const stale = !ans || findAnswer.state === 'reading' || (ans.readId !== undefined ? ans.readId < state.home.readId : ans.hits.has(from));
    if (pressed !== 'add-all' && searching(cur) && dest && picked(cur, dest) && stale) {
      pendingOpen = { view, from, to, key, pluginRowKey: row.key, kind, part: row.kind, name, tool, target, fromBtnId, hadFocus: hasOrWaitsFocus(fromBtnId), visit, home, readId: state.home.readId, openedAt: opened, find: view.find, stored, ...(qualifiedLink ? { qualifiedLink } : {}) };
    }
    return undefined;
  };
}
/**
 * Guarded reverse handoff for inline Undo on a Library item: when Undo removes the transient Library row and the item
 * returns cleanly to its PluginRow under "Only through a plugin", selects the restored row before draw and returns
 * reveal geometry + destination focus candidates to `applyOutcome`.
 */
function keepOpenBack(t: Table, row: ItemRow, aim: LineAim, fromBtnId: string, wantFocus: boolean): (stored: LineResult) => LineHandoff | undefined {
  const from = idOf(row), key = row.key, kind = row.kind, visit = state.visit, home = state.home?.home, opened = t.view.openedAt;
  const target: PluginTarget = { plugin: aim.plugin, marketName: aim.marketName, source: aim.source };
  return stored => {
    const cur = currentTableFor(t), view = t.view;
    if (!cur || !home || view.comparing !== from || view.openedAt !== opened || state.visit !== visit || !state.home || state.home.home !== home) return undefined;
    if (state.home[kind].items.some(each => each.key === key)) return undefined;
    const dest = pageRows(state.home, kind).rows.find(each => libraryKeyOf(each) === key
      && samePluginTarget({ plugin: each.plugin, marketName: each.marketName, source: pluginRowSource(each, aim.tool) ?? '' }, target));
    if (!dest) return undefined;
    const to = idOf(dest);
    if (drawnRows(cur, pinnedHere(cur)).plugins.some(each => idOf(each) === to)) {
      pendingOpen = undefined;
      return {
        reveal: startHandoff(cur, to, aim.item.kind, aim.item.name, aim.tool, targetKey(target)),
        focusTarget: resultFocusTarget(to, aim.tool, [fromBtnId, 'outcome-undo', 'outcome-dismiss'], true),
      };
    }
    const ans = answerFor(cur);
    const stale = !ans || findAnswer.state === 'reading' || (ans.readId !== undefined ? ans.readId < state.home.readId : ans.hits.has(from));
    if (searching(cur) && picked(cur, dest) && (!cur.tool || !!dest.copies[cur.tool as HarnessId]) && stale) {
      pendingOpen = { view, from, to, key, pluginRowKey: dest.key, kind, part: aim.item.kind, name: aim.item.name, tool: aim.tool, target, fromBtnId, hadFocus: wantFocus && hasOrWaitsFocus(fromBtnId), visit, home, readId: state.home.readId, openedAt: opened, find: view.find, stored, reverse: true };
    }
    return undefined;
  };
}

/** Whether `row`'s details are currently open inline under the row, and the scroller's `scrollTop` for `el` when so. */
const isInlineOpen = (row: ItemRow | PluginRow, t: Table | undefined) => {
  const id = idOf(row);
  return !!t && t.view.comparing === id && underRow(t, id) && (!!t.tool || state.libraryView === 'list');
};
const inlineScrollTop = (row: ItemRow | PluginRow, el: Element | null | undefined, t: Table | undefined) =>
  (isInlineOpen(row, t) ? el?.closest?.('.scroll')?.scrollTop : undefined);

/** Tracks an open Harnesses inline ask so post-async expansion ("Comparing…") re-aligns once if opening and scroll are unchanged. */
let pendingAskReveal: { askId: string; rowId: string; asks: string | undefined; visit: number; home: string; opening: number; view: View; listTop: number; askHeight: number } | undefined;
/** Aligns an open Harnesses inline ask from `.details-head` (when it fits) or `.details-tool-head` through the ask's bottom. */
function alignHarnessAsk(rowEl: HTMLElement, list: HTMLElement, ask: HTMLElement, savedTop?: number): void {
  if (savedTop !== undefined) list.scrollTop = savedTop;
  const box = list.getBoundingClientRect(), topEdge = box.top + stickyTopClear(ask), avail = box.bottom - topEdge;
  const askRect = ask.getBoundingClientRect(), headRect = ask.closest('.details-tool')?.querySelector<HTMLElement>('.details-tool-head')?.getBoundingClientRect();
  const descRect = rowEl.nextElementSibling?.querySelector<HTMLElement>('.details-head')?.getBoundingClientRect();
  const wantTop = descRect && descRect.height > 0 && askRect.bottom - descRect.top <= avail - 8 ? descRect.top
    : headRect && askRect.bottom - headRect.top <= avail - 8 ? headRect.top : askRect.top;
  if (wantTop < topEdge - 1) list.scrollTop = Math.max(0, list.scrollTop - Math.ceil(topEdge - wantTop + 4));
  else if (askRect.bottom > box.bottom - 4) list.scrollTop += Math.min(Math.ceil(askRect.bottom - (box.bottom - 4)), Math.max(0, Math.floor(wantTop - topEdge)));
}
/** Re-aligns an open Harnesses ask after async prompt expansion unless the user scrolled or the opening/ask changed. */
function recheckAskReveal(): void {
  const pending = pendingAskReveal;
  if (!pending) return;
  if (state.visit !== pending.visit || state.home?.home !== pending.home || pending.view.comparing !== pending.rowId
    || pending.view.opening !== pending.opening || market.asking !== pending.asks) { pendingAskReveal = undefined; return; }
  const rowEl = document.querySelector<HTMLElement>(`.ov-row[data-key="${CSS.escape(pending.rowId)}"]`), list = rowEl?.closest<HTMLElement>('.scroll');
  const ask = document.getElementById(`${pending.askId}-cancel`)?.closest<HTMLElement>('.uninstall-ask');
  if (!rowEl || !list || !ask || Math.abs(list.scrollTop - pending.listTop) > 1) { pendingAskReveal = undefined; return; }
  const askRect = ask.getBoundingClientRect();
  if (Math.abs(askRect.height - pending.askHeight) > 1 || askRect.bottom > list.getBoundingClientRect().bottom - 2) {
    alignHarnessAsk(rowEl, list, ask);
    pending.listTop = list.scrollTop;
    pending.askHeight = ask.getBoundingClientRect().height;
  }
}
afterLayout(() => requestAnimationFrame(recheckAskReveal));
/** Shared sticky reveal for an inline confirmation band under a tool line (lineUninstall and lineTakeApart). */
function revealAsk(row: ItemRow | PluginRow, askId: string, t: Table | undefined, savedTop: number | undefined): void {
  const id = idOf(row), inline = isInlineOpen(row, t), asks = market.asking;
  pendingAskReveal = undefined;
  requestAnimationFrame(() => {
    const ask = document.getElementById(`${askId}-cancel`)?.closest<HTMLElement>('.uninstall-ask');
    if (!ask) return;
    if (!inline) { scrollIntoBox(ask, 'nearest', 4, stickyTopClear(ask)); return; }
    const rowEl = document.querySelector<HTMLElement>(`.ov-row[data-key="${CSS.escape(id)}"]`), list = rowEl?.closest<HTMLElement>('.scroll');
    const under = rowEl?.nextElementSibling, box = list?.getBoundingClientRect();
    if (!rowEl || !under || !list || !box) return;
    if (t?.tool) {
      alignHarnessAsk(rowEl, list, ask, savedTop);
      pendingAskReveal = { askId, rowId: id, asks, visit: state.visit, home: state.home?.home ?? '', opening: t.view.opening, view: t.view, listTop: list.scrollTop, askHeight: ask.getBoundingClientRect().height };
      return;
    }
    if (savedTop !== undefined) list.scrollTop = savedTop;
    const past = under.getBoundingClientRect().bottom - box.bottom, room = Math.max(0, rowAnchor(rowEl).getBoundingClientRect().top - box.top - (parseFloat(getComputedStyle(rowEl).scrollMarginTop) || 0));
    if (past > 0 && room > 0) list.scrollTop += Math.min(past, room);
    scrollIntoBox(ask, 'nearest', 4, stickyTopClear(ask));
  });
}

/**
 * Uninstall… on a tool's line, in its Whole plugin cell (pluginparts.ts uninstallControl), where the tool takes plugins and has this one
 * installed whole (it has the item through it, or its copy lacks the item) and its box offers it; its confirm is the line's own click
 * (`confirm`), so its result is said on the line, and the line's own state turns it off (`off`).
 */
function lineUninstall(row: ItemRow | PluginRow, facts: PluginLineFact, off: boolean, confirm: () => void, t?: Table): [HTMLElement | null, HTMLElement | null] {
  const plugin = facts.entry?.plugins.find(each => each.name === facts.plugin);
  if (!plugin || (!facts.through && !facts.installed) || !takesPlugins(facts.tool) || typeof facts.box !== 'object') return [null, null];
  const [arm, question] = uninstallControl(facts.entry!, plugin, facts.tool, elId('uninstall', row, facts.tool), facts.box, false, { confirm, off });
  if (arm) {
    const prior = arm.onclick;
    arm.onclick = event => {
      const savedTop = inlineScrollTop(row, arm, t);
      prior?.call(arm, event);
      revealAsk(row, arm.id, t, savedTop);
    };
  }
  return [arm, question];
}

/** Library/tab adapter over `pluginparts.ts takeApartControl` supplying row IDs, inline reveal, and visited-row/Files guard. */
function lineTakeApart(
  row: ItemRow | PluginRow, facts: PluginLineFact, asked: LineFacts, listedPlugin: MarketplaceView['plugins'][number] | undefined,
  off: boolean, confirm: (stoppedParts: string, confirmed: TakeApartConfirm, onChanged: () => OutcomeCompletion | undefined) => void, t?: Table, inFiles = false,
): [(() => void) | undefined, HTMLElement | null] {
  const entry = facts.entry;
  if (!entry || !listedPlugin || facts.tool !== 'claude-cli' || facts.kind !== 'skill' || !facts.through) return [undefined, null];
  const id = elId('take-apart', row, 'claude-cli'), switchId = elId('line', row, 'claude-cli');
  return takeApartControl({
    scope: 'line', entry, listedPlugin, box: asked.box, uninstallOffered: !!asked.uninstallOffered, skill: asked.item!, id, switchId, off,
    confirm: (stoppedParts, confirmed, onChanged) => {
      passFocus(`${id}-confirm`, [switchId, `${id}-confirm`]);
      confirm(stoppedParts, confirmed, onChanged);
    },
    beforeOpen: () => inlineScrollTop(row, document.getElementById(switchId), t),
    onFocus: (open, cancelId, returnId) => focusAsk(open, cancelId, returnId, open),
    onReveal: (askId, savedTop, expanded) => { if (!expanded || !t?.tool) revealAsk(row, askId, t, savedTop); },
    stillHere: () => (inFiles
      ? state.page === 'library' && state.libraryView === 'files' && state.item === row.key
      : !t || currentTableFor(t)?.view.comparing === idOf(row)),
  });
}

/**
 * A line's result (pluginstate.ts LineResult) on the tool's line of a row's item, whatever row shows it, or on this exact opening
 * of an unlinked row's line for an Undo pressed there (resultOn `shown`): a line of its own under the tool's (in the usage line's
 * place), its mark, its words with the one next step, its Undo, and × to close it.
 */
function resultLine(row: ItemRow | PluginRow, tool: Tool, target?: PluginTarget, shown?: RowOpening, t?: Table, inFiles = false) {
  const said = resultOn(tool as HarnessId, { kind: partOfPage[kindOf(row)], name: nameOf(row) }, target, shown);
  if (!said) return null;
  const undoId = elId('line-undo', row, tool);
  const runUndo = () => {
    const fromKey = document.activeElement?.id === undoId;
    said.undo!({
      shown,
      handoff: t && !isPluginRow(row) ? keepOpenBack(t, row, said.aim, undoId, fromKey) : undefined,
      focusTarget: fromKey ? toResult(row, tool as HarnessId, [undoId], true) : undefined,
      reveal: sameOpeningReveal(t, row, inFiles, undoId),
    });
  };
  const cmdItems = (said.reloads ?? []).filter(item => !!item.command);
  const plainNext = said.reloads?.length ? said.reloads.filter(item => !item.command).map(item => item.text).join(' ') : said.next;
  const copyControls = cmdItems.flatMap((item, i) => [
    reloadButton({ chip: item.chip!, command: item.command!, title: item.title! }, i ? `${elId('line-copy', row, tool)}-${i}` : elId('line-copy', row, tool)),
    ...(item.note ? [h('span.reload-row-note', {}, item.note)] : []),
    ...(item.more ?? []).flatMap((extra, at) => (extra.command
      ? [h('span.reload-cmd-part', {}, ...(extra.lead ? [h('span.reload-row-note', {}, extra.lead)] : []),
        reloadButton({ ...extra, command: extra.command }, `${elId('line-copy', row, tool)}-${i}-${at + 1}`),
        ...(extra.note ? [h('span.reload-row-note', {}, extra.note)] : []))]
      : [])),
  ]);
  const lead = h('span.details-tool-result-lead', {},
    icon(said.failed ? 'triangle-alert' : 'check', 12, said.failed ? 'tone-warning' : 'tone-success'),
    h('span.details-tool-result-text', {}, [said.lineWords ?? said.words, plainNext].filter(Boolean).join(' ')));
  const main = h('p.details-tool-result', { 'data-result': resultKey(said.aim), 'data-result-plugin': pluginTargetKey(said.aim), 'data-failed': String(said.failed) }, lead,
    ...copyControls,
    said.undo ? smallAction(said.rest ? 'Undo the rest' : 'Undo', undoId, runUndo, '', selectOff() ?? !!acting()) : null,
    closeButton(() => closeLineResult(said), { id: elId('line-close', row, tool), label: 'Close this result' }));
  const profile = profileSpan(said.profileLine);
  return profile ? h('div.details-tool-results', {}, main, profile) : main;
}

/**
 * A row's item by its key in the Library: a library row's own; a plugin's row's as the plugin's read keys it (pluginlibrary.ts
 * readPlugin): a skill by its folder (types.ts PluginItem keyName), an agent by its file, a server by its name.
 */
const libraryKeyOf = (row: ItemRow | PluginRow) => (isPluginRow(row) ? itemKey(Object.values(row.copies).find(Boolean)?.keyName ?? row.name) : row.key);
/** A plugin's row: an item of a plugin installed whole, not the person's own (pluginrows.ts PluginRow). */
export const isPluginRow = (row: ItemRow | PluginRow): row is PluginRow => 'marketName' in row;
/** The one way a drawn row's kind is learned: its own (ItemRow kind), or a plugin's row's page (pluginstatus.ts pageOfPart). */
const kindOf = (row: ItemRow | PluginRow): PageKind => (isPluginRow(row) ? pageOfPart[row.kind] : row.kind);
/** A drawn row's identity, from its kind and key (itemrow.ts rowId): its `data-key`. */
export const idOf = (row: ItemRow | PluginRow) => rowId(kindOf(row), row.key);
/** A drawn row by its kind and key, as a click and its result name the rows they are about (app.ts Click rows). */
const rowKey = (row: ItemRow | PluginRow): RowKey => ({ kind: kindOf(row), key: row.key });
/** The id of a drawn row's element (itemrow.ts partId): its part, the row's id, and what within it, a tool or a place. */
const elId = (part: string, row: ItemRow | PluginRow, ...within: string[]) => partId(part, idOf(row), ...within);

/**
 * The "In each tool" heading above the tool list. On skill rows the individual control precedes plugin actions in both
 * layout and keyboard order. Other kinds retain their established columns.
 */
const toolsHead = (id: string, card: string | readonly string[], kind?: string, hasItemsOnly = false, add?: HTMLElement | null) =>
  h(`p.details-tools-head${kind ? '.details-tools-head-cols' : ''}${kind === 'skill' ? '.skill-columns' : ''}`, { 'data-info-block': true },
    h('span.details-tools-lead', {}, h('span.tool-head-label', {}, 'In each tool'), infoMark(id, 'In each tool', card), add),
    ...(kind === 'skill' ? [h('span.details-tools-col', {}, 'This skill'), h('span.details-tools-col', {}, 'Plugin')]
      : kind ? [h('span.details-tools-col', {}, hasItemsOnly ? 'Plugin or its items' : 'Whole plugin'), h('span.details-tools-col', {}, `This ${kind}`)] : []));
/** A plugin item's column word: "skill", "agent", "server". */
const thisKind = (kind: PageKind) => kindNouns[kind].short[0];
/** A tool's line on a plugin's item, its four parts in their columns (style.css .details-tools-plugin): the tool, what it says, its two cells. */
const cellsLine = (label: HTMLElement, says: HTMLElement, whole: HTMLElement | null, item: HTMLElement | null, skill = false) => {
  const cell = (which: 'whole' | 'item', shown: HTMLElement | null) => (shown?.classList.contains('line-cell') ? shown : h(`span.line-cell.line-cell-${which}`, {}, shown));
  const actions = [cell('whole', whole), cell('item', item)];
  return h('div.details-tool-head', {}, label, says, skill ? actions.reverse() : actions);
};

/**
 * A tool's status line inside an opened row: short labels with optional clickable (?) infoMark cards (shared by details and
 * pluginDetails), each its own: the line's first card keeps the line's id, any after it on the line takes its number ("-2").
 * When `t` is given (table opened rows, not Files view), an `ownCopy` part also draws a pinned file mark for that tool's copy.
 */
function toolLineEl(row: ItemRow | PluginRow, tool: Tool, parts: DetailPart[], t?: Table) {
  let shown = '', cards = 0;
  const prefix = isPluginRow(row) ? 'line-info-plugin' : 'line-info';
  return h('span.details-tool-line', { 'data-info-block': true }, parts.flatMap(part => {
    const sep = shown ? (/[.!?]$/.test(shown) ? ' ' : ' · ') : null;
    shown = part.text;
    const id = part.card ? `${elId(prefix, row, tool)}${cards++ ? `-${cards}` : ''}` : '';
    const mark = part.ownCopy && t && !isPluginRow(row) ? fileButton(t, row, `own-${tool}`, tool as HarnessId) : null;
    const face = part.icon ? h('span.details-tool-waits', {}, icon(part.icon, 12, 'tone-warning'), part.text)
      : part.title ? h('span', { title: part.title }, part.text) : part.text;
    return [sep, face, mark, part.card ? infoMark(id, part.text, part.card) : null];
  }));
}

/** A plugin item's details: what it is, and each tool's line in its columns (pluginLine); where it comes from is its row's tag. */
function pluginDetails(t: Table, row: PluginRow, placement: 'row' | 'dock' = 'row') {
  const [type, ...rest] = row.description.split(' · '), tools = toolsFor(t, kindOf(row)), hasItemsOnly = tools.some(tool => !takesPlugins(tool as HarnessId));
  // Each tool's line, worked out before the head's card, which says once what its words mean.
  const lines = tools.map(tool => {
    const at = tool as HarnessId, install = row.installs[at], copy = row.copies[at] ? install : undefined;
    const item: PluginItemAt | undefined = copy && { kind: row.kind, name: row.name, tool: at, install: copy };
    const reload = state.outcome && outcomeShown(state.outcome, t) && !bandShowsReloads()
      ? rowReload(state.outcome.reloads, row.kind, itemKey(row.name), at, `${row.plugin}@${row.marketName}`, toolWays()) : '';
    return { tool, line: pluginLine(row, { ...lineFacts(row.kind, row.plugin, row.marketName, at, item, copy ? undefined : install), ...(row.folded?.[at] ? { shownOn: row.folded[at] } : {}) }, reload, t, false, hasItemsOnly) };
  });
  const offEverywhere = !rowItems(row).some(itemOn), kind = thisKind(kindOf(row));
  // The card says, too, where no listing here has the plugin, what handles it, with each tool's version where they differ; else those versions alone.
  const installs = Object.values(row.installs).filter((install): install is InstalledPlugin => !!install);
  const card = pluginToolsCard(row.plugin, { item: row.name, kind, noPlugins: tools.filter(tool => !takesPlugins(tool as HarnessId)).map(tool => names[tool]),
    withPlugin: lines.some(({ line }) => line.loadedWhole), switching: lines.some(({ line }) => line.switching),
    wholeSwitch: lines.some(({ line }) => line.wholeSwitch), alone: lines.some(({ line }) => line.aloneSwitch),
    takeApart: lines.some(({ line }) => line.takeApartSwitch),
    switchNotes: lines.flatMap(({ line }) => line.switchNote ?? []),
    notes: [...lines.flatMap(({ line }) => [line.claudeNote, line.reachNote]),
      handledWhere(row, installedIn(installs), lines.some(({ line }) => line.turnsWhole)) || versionsNote(row.plugin, installs)].filter((note): note is string => !!note) });
  return h(`div.compare.details.details-plugin.details-grid${placement === 'row' ? '' : '.details-bare'}`, { role: 'region', 'aria-label': `Details for ${row.name}` },
    h('div.details-head', {},
      row.kind === 'mcp' && row.description ? h('dl.details-definition', {}, h('dt', {}, 'Type'), h('dd', {}, type === 'Command' ? 'Command (stdio)' : type), h('dt', {}, type === 'Command' ? 'Command' : 'URL'), h('dd.mono', {}, rest.join(' · ')))
        : row.description ? h('p.details-description.details-description-whole', {}, row.description) : null,
      excerptLine(t, row), row.kind === 'mcp' ? inlineConnections(row.key) : null,
      skillSupplier(t, row, elId('supplier', row), undefined, lines.some(({ line }) => !!line.add))),
    h('div.details-tools-section', {},
      tools.length ? toolsHead(elId('shared', row), card, kind, hasItemsOnly, addSkillToAll(t, row, lines.map(({ line }) => line))) : null,
      h(`div.details-tools.details-tools-plugin${row.kind === 'skill' ? '.skill-columns' : ''}`, {}, lines.map(({ tool, line }) => {
        const use = usageState(t, row, tool, offEverywhere);
        return h('div.details-tool', {}, cellsLine(
          toolLabel(row, tool, use.unread),
          toolSays(toolLineEl(row, tool, line.parts), line.result ? null : use.el), line.whole, line.item, row.kind === 'skill'), line.result, line.question);
      }))));
}
/** Whether the header's band shows the result's reload steps itself (resultInHeader, reloadLines unfolded): a line repeats none of them. */
const bandShowsReloads = () => !!state.outcome?.reloads?.length
  && (state.shownWhole === state.outcome || reloadAdvice(state.outcome.reloads, toolWays()).items.length < RELOAD_FOLD_FROM);

/** A plugin item's row: its switch (each tool's switch for one item), its name with the plugin's mark, and a mark per tool. */
function pluginRowEl(t: Table, row: PluginRow, heading: Role = 'plugins') {
  const id = idOf(row), open = t.view.comparing === id, fileOpen = t.view.openFile?.id === id && !t.view.openFile.occurrenceId, tools = toolsFor(t, kindOf(row)), shown = markTools(t, tools);
  const mark = (tool: Tool) => {
    const key = pluginMarkKey(row, tool as HarnessId);
    if (!drawsMark(t, key)) return h('span.tool-mark.mark-blank', { 'aria-hidden': 'true' });
    const look: MarkLook = key === 'none' ? 'none' : key === 'plugin-off' ? 'off' : 'on';
    const drawn = toolMark(look, tool);
    drawn.id = elId('cell', row, tool);
    drawn.title = cellWords(row, tool as HarnessId);
    Object.assign(drawn.dataset, { tool, look, state: { none: 'plugin-none', off: 'plugin-off' }[look as string] ?? 'plugin' });
    return drawn;
  };
  return openBox(
    h(`div.ov-row.ov-switch-row.unmanaged.ov-plugin-row${takeFlash(id) ? '.row-flash' : ''}${open ? '.open' : ''}${fileOpen ? '.ov-file-anchored' : ''}${t.used ? '.ov-usage' : ''}${tickedLook(t, row)}`, { role: 'row', 'data-key': id, 'aria-expanded': String(open), onclick: rowClick(t, row) },
      h('div.ov-managed', { role: 'cell' }, t.selectable ? tickOf(t, row) : pluginRowSwitch(t, row)),
      h('div.ov-name.ov-name-fit.ov-name-bare', { role: 'cell', title: row.description ? `${row.name}: ${row.description}` : row.name },
        h('span.ov-name-main', {}, kindMark(t, kindOf(row)), h('span.ov-name-text', {}, row.name), fileButton(t, row), kindWord(t, kindOf(row), row.name)),
        rowPluginTag(row, open && !fileOpen),
        open && !fileOpen ? null : aboutLine(t, row)),
      t.used ? usedCell(t, row, heading) : null,
      h('div.ov-marks', { role: 'cell' }, open && !fileOpen ? null : h('span.tool-marks', { role: 'img', 'aria-label': shown.map(tool => cellWords(row, tool as HarnessId)).join('. ') }, inColumns(t, shown, mark))),
      h('div.ov-open', { role: 'cell' }, openButton(t, row))),
    open && underRow(t, id) ? openedPart(t, row, 'row') : null,
    fileOpen && !open ? filePanel(t, row, t.view.openFile!, false, undefined, true) : null,
  );
}

/**
 * A plugin's row's tag (pluginTag); while the row is open (`opened`), a button to the plugin's page where a listing here has it. Where
 * no listing here has it, what handles it is in the opened row's In each tool (?) card (pluginDetails: pluginrows.ts handledWhere).
 */
function rowPluginTag(row: PluginRow, opened: boolean) {
  const installs = Object.values(row.installs).filter((install): install is InstalledPlugin => !!install);
  const page = opened ? pagesOf(row.plugin, row.marketName, installs.find(install => install.listed)?.source ?? installs.find(install => install.source)?.source) : undefined;
  return page ? pluginTag(row.plugin, page.title, { id: elId('open-whole', row), open: page.open }) : pluginTag(row.plugin, insideTitle(row));
}

/**
 * The plugin items' own section, after the person's own items: counted apart, since they come and go with their plugin. On a tool's
 * tab, first the items of his Off in the Library that the tool still has through their plugin (sectionOf `plugins`: `items`).
 */
function pluginSection(t: Table, list: PluginRow[], items: ItemRow[] = []) {
  if (!list.length && !items.length) return null;
  const label = roleLabel(t, 'plugins');
  return h('div', { role: 'rowgroup' },
    h('div.ov-section.ov-section-plugins', { role: 'row', 'data-section': 'plugins', 'data-info-block': true },
      h('div.ov-section-label', { role: 'cell' },
        headingTick(t, 'plugins', label, [...items, ...list]),
        h('strong.ov-section-title', {}, label),
        h('span.ov-section-count', {}, String(items.length + list.length)),
        infoMark('section-plugins-info', label, label === 'From plugins' ? 'Open a skill to see where it can be added on its own.' : PLUGIN_HEADING_CARD))),
    items.flatMap(skill => row(t, skill, 'plugins')), list.flatMap(row => pluginRowEl(t, row)));
}

/** The Library's one heading while its Find has text, over its rows (foundRows); rows keep their routine place tags because Results / In your Library does not name Found or Off. Its count is listedRows'. */
function foundSection(t: Table, rows: (ItemRow | PluginRow)[]) {
  if (!rows.length) return null;
  const label = (catalogHits(t)?.length ?? 0) > 0 ? 'In your Library' : 'Results';
  return h('div', { role: 'rowgroup' },
    h('div.ov-section', { role: 'row', 'data-section': 'results' }, h('div.ov-section-label', { role: 'cell' }, headingTick(t, 'results', label, rows), h('strong', {}, label), h('span.ov-section-count', {}, String(listedRows(t).length)))),
    rows.flatMap(each => (isPluginRow(each) ? pluginRowEl(t, each, 'results') : row(t, each, 'results'))));
}

/** One unread plugin's reason in the warning card, naming the plugin once and avoiding pronoun ambiguity. */
function unreadReason(install: InstalledPlugin, withTool: boolean): string {
  const tool = names[install.tool];
  const problem = install.problem!;
  if (problem.startsWith(`${tool} lists it,`)) {
    return problem
      .replace(`${tool} lists it,`, `${tool} lists ${install.plugin},`)
      .replace('where it records them', `where ${tool} records them`)
      .replace('in its plugin cache', `in ${tool}’s plugin cache`);
  }
  return withTool ? `${install.plugin} (${tool}): ${problem}` : `${install.plugin}: ${problem}`;
}

/** Installed plugins whose copy couldn't be read in the tools this table is about: what they bring is missing, with the reason behind its mark. */
function unreadBand(t: Table) {
  const list = plugged(t).unread.filter(install => !t.tool || install.tool === t.tool);
  if (!list.length) return null;
  const plugins = [...new Set(list.map(install => install.plugin))];
  const tools = [...new Set(list.map(install => install.tool))];
  const shown = plugins.length === 1
    ? `What the plugin ${plugins[0]} brings in ${tools.length === 1 ? names[tools[0]!] : `${tools.length} tools`} isn’t listed`
    : plugins.length === 2 ? `What 2 plugins bring isn’t listed: ${plugins[0]} and ${plugins[1]}`
    : `What ${plugins.length} plugins bring isn’t listed: ${plugins[0]} and ${plugins.length - 1} more`;
  const why = list.map(install => unreadReason(install, list.length > 1)).join('\n');
  return h('div.band', { role: 'status', 'data-info-block': true }, icon('triangle-alert', 14, 'tone-warning'),
    h('span.band-text', {}, shown), infoMark('unread-plugins-info', 'Unlisted plugin items', why));
}
/** How long ago a time was ("2 min ago", "3 h ago", "yesterday", "5 days ago"), or '' when it isn't known. */
const sinceThen = (at: number) => {
  if (!Number.isFinite(at)) return '';
  const minutes = Math.floor((Date.now() - at) / 60_000), days = Math.floor(minutes / 1440);
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : days <= 0 ? `${Math.floor(minutes / 60)} h ago` : days === 1 ? 'yesterday'
    : days < 14 ? `${days} days ago` : days < 60 ? `${Math.floor(days / 7)} weeks ago` : `${Math.floor(days / 30)} months ago`;
};
const ago = (iso: string) => { const said = sinceThen(Date.parse(iso)); return said && `edited ${said}`; };

/** A kind's row in the shape the table works with (itemrow.ts ItemRow): the one place a row is given its kind. */
const fromFacts = (kind: PageKind, facts: LibraryFacts): ItemRow => ({
  kind, key: facts.key, name: facts.name, description: facts.description, fromSource: facts.fromSource, unseen: facts.unseen, plan: facts.plan, takeInAnswers: facts.takeInAnswers, choiceWrites: facts.choiceWrites, versionChanges: facts.versionChanges, on: facts.on, except: facts.except, cannot: facts.cannot, plugin: facts.plugin, edited: facts.edited,
  linkedCopies: facts.linkedCopies, blocks: facts.choiceBlocks, hashes: hashesOf(facts.copies), folderHashes: facts.folderHashes, copies: hashesOf(facts.copies),
  paths: Object.fromEntries(Object.entries(facts.copies).map(([tool, copy]) => [tool, copy!.directory])),
  // An MCP entry has no lines or edit time of its own: the copy question quotes its summary alone.
  versions: Object.fromEntries(Object.entries({ ...facts.linkedCopies, ...facts.copies }).map(([tool, copy]) => [tool, copy!.lines ? { lines: `${copy!.lines} lines`, changed: ago(copy!.modified), at: copy!.modified, text: copy!.summary || facts.description, ...(copy!.body !== undefined ? { body: copy!.body } : {}) } : { lines: '', changed: '', text: copy!.summary }])),
  ownPart: Object.fromEntries(Object.entries(facts.copies).flatMap(([tool, copy]) => (copy!.ownPart?.length ? [[tool, copy!.ownPart]] : []))),
  loads: facts.loads, alsoLoads: facts.alsoLoads, anotherWay: facts.anotherWay, way: facts.way, readsFrom: facts.readsFrom, readBy: facts.readBy, takeOver: facts.takeOver, switchedOff: facts.switchedOff,
  namedIn: facts.namedIn,
});

/** The kind's column header ("Server") and its title ("MCP servers"), from words.ts kindNouns. */
const nouns = Object.fromEntries((['skills', 'mcp', 'agents'] as const).map(each => [each, [kindNouns[each].short[0].replace(/^./, first => first.toUpperCase()), kindNouns[each].title]])) as Record<PageKind, [string, string]>;
const factsCache: Partial<Record<PageKind, { from: unknown; list: ItemRow[] }>> = {};

/** A kind's rows in the home on screen, made once per read of its view. */
function rowsOf(kind: PageKind): ItemRow[] {
  if (!state.home) return [];
  const { facts } = kindSource(state.home, kind);
  // Where a plugin has it on is read from the plugins the tools have, beside the facts (an Off item's words say it).
  if (factsCache[kind]?.from !== facts) {
    factsCache[kind] = { from: facts, list: facts.map(fact => fromFacts(kind, fact)).map(row => ({ ...row, aloneIn: placedAloneIn(state.home, kind, row) }))
      .map(row => ({ ...row, pluginOn: pluginOnIn(state.home, kind, row), pluginOff: pluginOffIn(state.home, kind, row), pluginUnread: pluginUnreadIn(state.home, kind, row), getsWithPlugin: withPluginOnly(state.home, kind, row) })) };
  }
  return factsCache[kind]!.list;
}
/** A kind's row by its key, as the home on screen has it now: what a result reads of each row it changed (app.ts runOutcome, stillRead). */
export const rowByKey = (kind: PageKind, key: string) => rowsOf(kind).find(row => row.key === key);
/** A kind's row drawn on the Library, own or standalone plugin row (showRow reveals only rows the Library draws, never folded plugin rows). */
const libraryRowOf = (kind: PageKind, key: string): ItemRow | PluginRow | undefined => rowByKey(kind, key) ?? (state.home ? pageRows(state.home, kind).rows.find(row => row.key === key) : undefined);
/** File target lookup for filepanel.ts alone: libraryRowOf plus plugin rows folded onto an own row (not drawn on the Library, so Library code uses libraryRowOf or rowByKey). */
export const rowOf = (kind: PageKind, key: string): ItemRow | PluginRow | undefined => libraryRowOf(kind, key)
  ?? (state.home ? [...pageRows(state.home, kind).folded.values()].flat().find(row => row.key === key) : undefined);
/**
 * A table (useLibrary, useTab): the kinds it lists (the Library's segment's; a tab's one) and the harness whose page it is on
 * (`tool`, none on the Library: its column comes first, and the rows it has before the others), as its caller names them; its
 * view (views); and, as drawTable draws it, whether it has the Used column (`used`: usedColumn), the names rows of two kinds
 * share in it (`shared`: sharedNames) and, while Select's mode is on (selection.ts), the rows it can tick, by selectId, in
 * their order on screen (`selectable`: each row and heading then draws its tick), each worked out once per draw. A
 * row's drawing and its clicks read the row and its table.
 */
interface Table extends FilePlace { kinds: PageKind[]; view: View; used?: boolean; shared?: Set<string>; selectable?: string[] }
/** Every row the table lists, of each of its kinds, as the kinds' views have them (rowsOf). */
const rowsIn = (t: Table) => t.kinds.flatMap(rowsOf);
/**
 * Each kind a table lists, with what it brings beside its rows: its own record's stop (the home's is said once, by listBands),
 * its problems beside that stop and its part of the usage reading (kindUsage). The bands (listBands), the Used column and
 * the chip's band (usedColumn, unusedBand) go over the kinds here. Kept for the last home, reading,
 * kinds and tool asked for, one entry: the asks for one table share it,
 * and on a segment of one kind the segment's asks and the chips' (overEveryKind) take turns, each working it out again. Not here:
 * a kind's notices, kept as they are first shown (toldNotices).
 */
function kindParts(t: Table) {
  const home = state.home, read = reading(t), of = `${t.kinds.join('+')} ${t.tool ?? ''}`;
  if (!home) return [];
  if (partsWorked?.of !== of || partsWorked.home !== home || partsWorked.read !== read) partsWorked = { of, home, read, parts: t.kinds.map(kind => {
    const gate = home[kind].gate;
    return { kind, stop: gate.state === 'stopped' ? gate.reason : undefined, problems: problemsBesideStop(home[kind].problems, gate),
      problemPaths: home[kind].problemPaths, usage: kindUsage(t, kind) };
  }) };
  return partsWorked.parts;
}
let partsWorked: { of: string; home: HomeView; read?: UsageReading; parts: { kind: PageKind; stop?: string; problems: string[]; problemPaths?: Record<string, string>; usage?: KindUsage }[] } | undefined;
/** The tools `kind` can be in (itemrow.ts kindSource), the table's tool first: a row's marks and lines are its kind's. */
export const toolsFor = (t: { tool?: Tool }, kind: PageKind): Tool[] => {
  const list: Tool[] = state.home ? kindSource(state.home, kind).tools : [];
  return t.tool && list.includes(t.tool) ? [t.tool, ...list.filter(tool => tool !== t.tool)] : list;
};
/** The table's columns: every tool one of its kinds can be in, in the home's order with its tool first. A row leaves blank a column its kind can't be in. */
const columns = (t: Table): Tool[] => {
  const any = new Set(t.kinds.flatMap(kind => toolsFor(t, kind)));
  return [...(t.tool && any.has(t.tool) ? [t.tool] : []), ...(state.home?.sync.managed ?? []).filter(tool => any.has(tool) && tool !== t.tool)];
};
/** Whether the table's tool has the item (pluginrows.ts inTool); on the Library, every item counts. */
const inTableTool = (t: Table, skill: ItemRow) => !t.tool || inTool(skill, t.tool as HarnessId);
/** An item as Central Knot's library holds it (library.ts), deleted or not; none for an item only found in a harness. */
export const itemOf = (skill: ItemRow) => (state.home ? kindSource(state.home, skill.kind).library[skill.key] : undefined);
/** Where a row stands: 0 on, 1 found (in a tool, not in Central Knot), 2 off: its item's place (libraryrow.ts). */
const standingOf = (skill: ItemRow): 0 | 1 | 2 => ({ on: 0, found: 1, off: 2 } as const)[libraryPlace(itemOf(skill))];
/** The headings, by place. */
const placeNames = ['On', 'Found', 'Off'] as const;
/**
 * A heading of a table: On, Found, Off, (on a harness's page) Couldn’t read, Not in it, or Only through a plugin (`plugins`: an item
 * Off in the Library that the tool still has through its plugin, beside the plugins' own rows: pluginSection), or (on the Library
 * while its Find has text) its one heading, Results (foundSection).
 */
type Role = 'on' | 'found' | 'plugins' | 'off' | 'away' | 'unread' | 'results';
/** Whether presence in `t.tool` can’t be confirmed (`unseen` covers any unreadable file/folder, shared-folder hold, waiting plugin part, away folder, or case clash, with no known personal copy, readable plugin part, or alternate skill load). */
const unseenHere = (t: Table, skill: ItemRow) => !!t.tool && !!skill.unseen?.[t.tool] && !inTableTool(t, skill);
/**
 * The heading a row's own state puts it under: on a harness's page, Couldn’t read when presence is unknown, and Only through a plugin
 * for an item Off that the tool has through its plugin (its line says so); else Off, Not in it, On, or Found.
 */
const sectionOf = (t: Table, skill: ItemRow): Role =>
  (unseenHere(t, skill) ? 'unread' : standingOf(skill) === 2 ? (t.tool && throughPluginHere(skill, t.tool) ? 'plugins' : 'off')
    : !inTableTool(t, skill) ? 'away' : standingOf(skill) === 0 ? 'on' : 'found');
/** Whether its copies differ so that its Add must ask which copy every tool uses: a found item's only (libraryrow.ts asksWhichCopy). */
const differs = (skill: ItemRow) => asksWhichCopy(skill);
/** Copies differ and need a choice, among the items this page is about: on a harness's page, the ones it has. */
const needsChoice = (t: Table, skill: ItemRow) => inTableTool(t, skill) && differs(skill);

/**
 * How many items one tool has whose copies differ and need a choice: what the "Copies differ" chip counts on that tool's
 * Harnesses page, read from the facts the same way the table reads them.
 */
export function differingIn({ facts }: KindSource, tool: Tool) {
  return facts.filter(fact => inTool(fact, tool as HarnessId) && asksWhichCopy(fact)).length;
}
type Filter = 'all' | 'attention' | 'unused';
/** How many rows of the Library's group "In plugins you don't have" are drawn at first, and added by each "Show 10 more" (catalogGroup). */
const MORE = 10;
const newView = () => ({
  filter: 'all' as Filter,
  /** Where the rows shown came from (fromChoice): Anywhere at launch, and for a view started afresh or in another home. */
  from: 'anywhere' as From,
  /** Find's text: on the Library, asked of word search (askFind); on a tool's tab, matched here (holdsFindText). Changed through newFind. */
  find: '',
  /** How many rows of the Library's group "In plugins you don't have" are drawn (catalogGroup): MORE, and MORE more at each "Show 10 more". */
  revealed: MORE,
  // A row's fields name it by its row id (itemrow.ts rowId).
  /** The row whose details are open. */
  comparing: undefined as string | undefined,
  /** The row whose file is open (filepanel.ts OpenFile): alone, in its details' place (fileInDetails), or pinned from a copy-question card. */
  openFile: undefined as OpenFile | undefined,
  /** The row whose versions list shows every version, not only its newest few. */
  versionsUnfolded: undefined as string | undefined,
  /** The opened row whose versions he folded or unfolded, and which (until then a list of one is folded and a longer one shown: libraryVersions). */
  versionsFold: undefined as { id: string; open: boolean } | undefined,
  /** The opened row whose Where each copy is (an MCP server's Settings files) he unfolded; the Files view's is whereOpen. */
  whereFold: undefined as string | undefined,
  /** The version being read in an opened row (its row, and its place in the list). */
  readingVersion: undefined as { id: string; index: number } | undefined,
  /** The harness whose page this view was last drawn on (undefined: the Library). */
  shownFor: undefined as Tool | undefined,
  /** What the Files view's list of skills is narrowed to (its own Find). */
  listFind: '',
  /** The row whose Delete from Central Knot is waiting for its confirming click. */
  confirmDelete: undefined as string | undefined,
  /** The visit on which a row was last opened or closed (state.visit): a copy question doesn't outlive it. */
  openedOn: 0,
  /** When a row was last opened (state.said.seq): its copy question hides only results said before it. */
  openedAt: 0,
  /** Monotonic identity of the current row opening (markOpen): closing and reopening gets a new number. */
  opening: 0,
  /** The Files view's "Where each copy is", once the person opens or closes it; until then it follows the pane's width. */
  whereOpen: undefined as boolean | undefined,
  /** Whether the narrow (< 880px) Files view shows its full-height skills list instead of the focused reader. */
  filesListOpen: false,
  /** Reader scroll position captured before narrow Files hides #detail-scroll under display: none, restored on return to that skill. */
  filesReaderScroll: undefined as { key: string; top: number; left: number } | undefined,
  /** Whether the unused band's "What’s counted" disclosure is open. */
  unusedCounted: false,
  /** Whether the "What the marks mean" disclosure is open. */
  legendOpen: false,
  /** Whether the Library's Filter disclosure panel is open. */
  filterOpen: false,
  /** Peak Copies differ count shown on the Library in this visit, so its place stays empty when narrowed to 0 or resolved. */
  differRoom: 0,
  /** The order a way in asked for (openKind `order`: Overview's Most used link and names), shown on the visit it is first drawn on (`visit`) for that `kind` and `home`; Sort's kept choice stays as it was. */
  askedOrder: undefined as { order: RowOrder; kind: PageKind | 'all'; home: string | undefined; visit?: number } | undefined,
});
/** What one table keeps between draws. */
type View = ReturnType<typeof newView>;
/** The views tables keep between draws: the Library's (its Files view's too), and each kind's for its tabs under Harnesses, apart from the Library's. */
const views: Record<PageKind | 'library', View> = { library: newView(), skills: newView(), mcp: newView(), agents: newView() };
/** Monotonic counter for row openings (markOpen) and Files selections (skillsBrowser), keeping unlinked Undo results on that opening alone. */
let openSeq = 0;
let filesOpening = { key: '', visit: -1, seq: 0 };
/** The drawn opening identity of `row` in `t` (or in the Files view when `inFiles`), if it is the open row/skill now. */
const shownRow = (t: Table | undefined, row: ItemRow | PluginRow, inFiles = false): RowOpening | undefined => {
  const id = idOf(row);
  if (inFiles) return filesOpening.key === row.key && filesOpening.visit === state.visit && filesOpening.seq > 0 ? { row: id, opening: filesOpening.seq } : undefined;
  return t && t.view.comparing === id && t.view.opening > 0 ? { row: id, opening: t.view.opening } : undefined;
};
/** A view drawn for another place (a tool's tab, or the Library) starts with no filter, From, Find text, open row or menu from the last one. */
function startFresh(table: View, harness: Tool | undefined) {
  Object.assign(table, { filter: 'all', from: 'anywhere', comparing: undefined, opening: 0, openFile: undefined, shownFor: harness, filesListOpen: false, filesReaderScroll: undefined, unusedCounted: false, legendOpen: false, filterOpen: false, differRoom: 0 });
  newFind(table, '');
}
/**
 * The one way into the Library from elsewhere (the Overview's cards and lines, a plugin's page and its row on Plugins, History,
 * the Git repo, Sources): the Library with `which` chosen (a kind, or All: app.ts state.libraryKind), optionally in `order` for
 * that visit, kind and home (View askedOrder, clearing Find so `order` applies with or without `key`). Without `key`, drawn
 * afresh (startFresh: no Find, no chip, From at Anywhere, no open row), narrowed by `filter` ("Copies differ", "No use seen in 30 days")
 * or, on All, by `from` (a plugin's or a source's items: origins.ts pluginFrom, sourceFrom); with `key` (needs a kind, not All),
 * opens and scrolls that row into view (a plugin's own row too), letting go of Find (unless already cleared for `order`), the
 * chip and From only where they hide it (showRow). The row is opened once the page is drawn, as its own click opens it
 * (markOpen): so the first draw in another home, which drops that home's open row, can't drop it, and a row whose copies differ
 * keeps its question.
 */
export function openKind(which: 'all', options?: { filter?: Filter; from?: From }): void;
export function openKind(which: PageKind, options?: { filter?: Filter; key?: string; order?: RowOrder }): void;
export function openKind(which: PageKind | 'all', { filter, key, from, order }: { filter?: Filter; key?: string; from?: From; order?: RowOrder } = {}) {
  state.libraryKind = which;
  views.library.askedOrder = order ? { order, kind: which, home: state.home?.home } : undefined;
  if (order) newFind(views.library, '');
  if (key && which !== 'all') { showRow(which, key); return; }
  startFresh(views.library, undefined);
  if (filter) views.library.filter = filter;
  if (from) views.library.from = from;
  showPage('library');
}
/**
 * A link to an item on the Library (first setup's walkthrough: firstsetup.ts goOn; a notice's name; openKind's): the Library's list, out of its
 * Files view, with that item's row open and in view. The segment stays where it lists the item's kind, else goes to All; Find,
 * the chip and From are let go only where they hide the row.
 */
export function showRow(which: PageKind, key: string) {
  if (segment() !== 'all' && segment() !== which) state.libraryKind = 'all';
  if (state.page !== 'library') showPage('library');
  if (state.libraryView === 'files') leaveFiles();
  const t = useLibrary(), row = libraryRowOf(which, key);
  if (row) { reveal(t, row); return; }
  // A link from a plugin's page may arrive before its owed home read lands (pluginstate.ts oweHomeRead): await it, then reveal.
  if (!homeReadOwed()) return;
  const visit = state.visit, home = state.home?.home, opened = t.view.comparing;
  void readHomeOnce().then(() => {
    if (state.page !== 'library' || state.libraryView === 'files' || state.visit !== visit || state.home?.home !== home || (segment() !== 'all' && segment() !== which) || (views.library.comparing && views.library.comparing !== opened)) return;
    const now = useLibrary(), found = libraryRowOf(which, key);
    if (found) reveal(now, found);
  });
}
/** A link to a row where the person is (a notice's name, the walkthrough): Find let go only if it hides the row, the chip only if it does, From too. */
function reveal(t: Table, row: ItemRow | PluginRow) {
  if (!matchesFind(t, row)) newFind(t.view, '');
  if (!chipShows(t, row)) t.view.filter = 'all';
  if (!fromHolds(t, row)) t.view.from = 'anywhere';
  openFromAway(t.view, idOf(row));
}
/** Opens a row once the page is drawn, as its own click opens it (markOpen), and brings it to the list's top: every link to a row ends here. */
function openFromAway(view: View, id: string) {
  markOpen(view, id);
  rerender();
  requestAnimationFrame(() => {
    const rowEl = document.querySelector(`.ov-row[data-key="${CSS.escape(id)}"]`);
    if (rowEl) rowAnchor(rowEl).scrollIntoView({ block: 'start' });
    settleAfterOwnScroll(id);
  });
}
/** The Library's segment as drawn: the kind chosen (app.ts state.libraryKind), or All where no tool here can hold it. */
export const segment = (): PageKind | 'all' => (state.home && state.libraryKind !== 'all' && heldKinds(state.home).includes(state.libraryKind) ? state.libraryKind : 'all');
/** The kinds the Library lists: its segment's; for All, each kind a managed tool here can hold (presence.ts heldKinds). */
const segmentKinds = (): PageKind[] => { const shown = segment(); return shown !== 'all' ? [shown] : state.home ? heldKinds(state.home) : [...KINDS]; };
/** The page the tables were last drawn on. */
let tablesVisit = -1;

// ---------- Visual vocabulary ----------

const smallAction = (label: string, id: string, onclick: () => void, extra = '', disabled: boolean | string = false) =>
  h(`button.text-action${extra}`, { type: 'button', id, disabled: !!disabled, ...whyOff(disabled), onclick: (event: Event) => { event.stopPropagation(); onclick(); } }, label);

// ---------- The toolbar ----------

/**
 * On the Library, the table over every kind it holds, whatever the segment (a tool's tab keeps its kind): what a chip is offered
 * over, so a segment it leaves at 0 doesn't drop it (each count is the segment's), and an empty Library's bands.
 */
const overEveryKind = (t: Table): Table => (t.tool || !state.home ? t : { ...t, kinds: heldKinds(state.home) });
const chipNames = { attention: 'Copies differ', unused: `No use seen in ${USAGE_DAYS} days` } as const;
/**
 * A filter toggle chip: a second click lets go (one at a time; none shows every row). On a tool's tab it carries its glyph for
 * bar-icons; on the Library its words never fold and the glyph is omitted.
 */
function chipOf(t: Table, id: Exclude<Filter, 'all'>, glyph: IconName, warn = false, reserve = 0) {
  const view = t.view, over = overEveryKind(t), label = chipNames[id];
  const count = listedRows({ ...t, view: { ...view, filter: id } }).length;
  const most = Math.max(listedRows({ ...over, view: { ...view, filter: id, from: 'anywhere', find: '' } }).length, reserve);
  const omitZero = !t.tool && id === 'attention' && !count;
  const press = () => afterFilterPick(t, () => relist(t, { filter: view.filter === id ? 'all' : id }));
  return h(`button.chip${view.filter === id ? '.chip-on' : ''}${warn && count ? '.chip-warn' : ''}`,
    { type: 'button', id: `chip-${id}`, 'aria-pressed': String(view.filter === id), 'aria-label': omitZero ? label : `${label} ${count}`, 'data-tip': label, onclick: press },
    t.tool ? icon(glyph, 13, 'chip-icon') : null, h('span.chip-label', {}, label), heldCount('span.chip-count', omitZero ? '' : String(count), most));
}
const unusedChip = (t: Table) => {
  const over = overEveryKind(t);
  return (!!reading(over) && !!unusedCount(over.kinds)) || t.view.filter === 'unused' ? chipOf(t, 'unused', 'history') : null;
};
function filterBar(t: Table) {
  const over = overEveryKind(t);
  if (t.tool) {
    const diff = copiesDifferChipShown(over) || t.view.filter === 'attention' ? chipOf(t, 'attention', 'diff', true) : null;
    const chips = [diff, unusedChip(t)].filter(Boolean);
    return chips.length ? h('div.chips', { role: 'group', 'aria-label': 'Show only' }, chips) : null;
  }
  const count = listedRows({ ...t, view: { ...t.view, filter: 'attention' } }).length;
  const most = listedRows({ ...over, view: { ...t.view, filter: 'attention', from: 'anywhere', find: '' } }).length;
  if (count > 0 || t.view.filter === 'attention') {
    t.view.differRoom = Math.max(t.view.differRoom, most, count || 1);
    return h('div.chips', { role: 'group', 'aria-label': 'Show only' }, chipOf(t, 'attention', 'diff', true, t.view.differRoom));
  }
  if (!t.view.differRoom) return null;
  return h('div.chips', { 'aria-hidden': 'true' },
    h('span.chip-room.band-unshown', {}, h('span.chip-label', {}, chipNames.attention), heldCount('span.chip-count', '0', t.view.differRoom)));
}

/** The From menu's entries for the home on screen: Anywhere, Your own, then its groups (origins.ts fromChoices; its sources: sourcespage.ts sources). */
const fromMenu = (): FromEntry[][] => {
  const { plugins, sources: links } = state.home ? fromChoices(state.home, sources.view?.sources.map(source => source.link) ?? []) : { plugins: [], sources: [] };
  return [[{ value: 'anywhere', label: 'Anywhere' }, { value: 'yours', label: 'Your own' }], plugins, links];
};
/** The From entry chosen now, resolved from fromMenu (shared by fromChoice, fromActive and the empty state). */
const chosenFrom = (t: Table, menu = fromMenu()): FromEntry => menu.flat().find(entry => entry.value === t.view.from) ?? menu[0]![0]!;
/** Whether a choice of From is in the menu now: a plugin's while it has rows here, a source's while the home records it. */
const fromOffered = (from: From) => fromMenu().flat().some(entry => entry.value === from);
/**
 * From or a chip chosen (`choice`): the new list shows from its top (listFromTop), and tableOf closes an opened row, armed
 * Delete or open file it no longer holds.
 */
function relist(t: Table, choice: Partial<Pick<View, 'from' | 'filter'>>) {
  Object.assign(t.view, choice);
  listFromTop(t);
  rerender();
}
/**
 * The one rule for a choice of which rows a table lists (From and a chip: relist; Find's text: findTyped): the new list shows from
 * its top, the place the old one was scrolled to meaning nothing in it. A draw keeps each list where it was (renderer.ts), and Back
 * lets go of a place it is putting back once its list moves (places.ts), so the list on screen is put at its top before the draw.
 * Not Sort, which lists the same rows under the same headings; nor the kind switch, whose list has an id of its own (tableId).
 */
const listFromTop = (t: Table) => { const list = document.getElementById(tableId(t)); if (list) list.scrollTop = 0; };
/** Whether the table's From shows a row, by where it came from (origins.ts originOf). */
const fromHolds = (t: Table, row: ItemRow | PluginRow) => fromShows(t.view.from, originOf(row));

/** Commits a choice made inside the Library's Filter disclosure, closes it, and restores focus to Filter after redraw. */
function afterFilterPick(t: Table, run: () => void) {
  const close = !t.tool && t.view.filterOpen;
  if (close) t.view.filterOpen = false;
  run();
  if (close) document.getElementById('library-filter')?.focus({ preventScroll: true });
}
function fromChoice(t: Table) {
  const menu = fromMenu(), chosen = chosenFrom(t, menu);
  const option = (entry: FromEntry) => h('option', { value: entry.value, selected: entry === chosen, title: entry.title }, entry.label);
  const [top, plugins, links] = menu, group = (label: string, entries: FromEntry[]) => (entries.length ? h('optgroup', { label }, entries.map(option)) : null);
  const choose = (event: Event) => afterFilterPick(t, () => relist(t, { from: (event.target as HTMLSelectElement).value as From }));
  return h('span.from', {}, h('label.from-word', { for: 'item-from' }, 'From'),
    h(`span.select.select-bar.from-select${chosen.value === 'anywhere' ? '' : '.from-on'}`, {}, h('select', { id: 'item-from', 'aria-label': 'From', title: chosen.title ?? chosen.label, onchange: choose },
      top!.map(option), group('Plugins', plugins!), group(pageNames.sources, links!)), icon('chevrons-up-down', 14)));
}
/**
 * The Library's Filter disclosure: a button with aria-expanded (active look derived from From and No use seen) opening a
 * nonmodal panel under itself with normal Tab order through From and No use seen in 30 days.
 */
function filterControl(t: Table) {
  if (t.tool) return null;
  const open = t.view.filterOpen, on = t.view.from !== 'anywhere' || t.view.filter === 'unused';
  const door = h(`button.btn.outline.small.filter-btn${on ? '.filter-on' : ''}`, {
    type: 'button', id: 'library-filter', 'aria-expanded': String(open), ...(open ? { 'aria-controls': 'library-filter-panel' } : {}),
    onclick: () => { t.view.filterOpen = !open; rerender(); },
  }, h('span.btn-label', {}, 'Filter'), icon('chevron-down', 12, 'filter-chevron'));
  const panel = open ? h('div.filter-panel', { id: 'library-filter-panel', role: 'region', 'aria-label': 'Filter' },
    fromChoice(t), unusedChip(t)) : null;
  return h('span.filter-wrap', {}, door, panel);
}
/** What From narrows the Library to, with From anywhere to clear through relist (leaving No use seen as it is) and focus Filter. */
function fromActive(t: Table) {
  if (t.tool || t.view.from === 'anywhere') return null;
  const chosen = chosenFrom(t);
  const clear = () => {
    relist(t, { from: 'anywhere' });
    document.getElementById('library-filter')?.focus({ preventScroll: true });
  };
  return h('span.from-active', {}, h('span.from-active-label', { title: `From: ${chosen.title ?? chosen.label}` }, `From: ${chosen.label}`),
    button({ variant: 'outline', size: 'micro', label: 'From anywhere', id: 'from-clear', onclick: clear }));
}
const fromBand = (t: Table) => { const active = fromActive(t); return active ? h('div.band.band-quiet.from-band', { role: 'status', id: 'from-band' }, active) : null; };
/** Places the open Filter disclosure panel through dom.ts cardPlace, clear of the status bar and clamped to the window. */
function placeFilterPanel(): void {
  const btn = document.getElementById('library-filter'), panel = document.getElementById('library-filter-panel');
  if (!btn || !panel) return;
  const box = btn.getBoundingClientRect();
  if (!box.width) return;
  panel.style.left = panel.style.top = '0px';
  const status = document.getElementById('status')?.getBoundingClientRect();
  const height = status && status.height > 0 && status.top > 0 ? Math.min(window.innerHeight, status.top) : window.innerHeight;
  const { left, top } = cardPlace(box, panel.getBoundingClientRect(), { width: window.innerWidth, height });
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px` });
}
afterLayout(placeFilterPanel);

/**
 * A count on the toolbar (the kind switch's, a chip's) holding the room of `most`, the most it says with no Find, From or chip:
 * what they leave never changes the bar's width, so a choice never changes its height (dom.ts fitBars).
 */
function heldCount(tag: string, counted: string, most: number) {
  const count = h(tag, {}, counted);
  count.style.minWidth = `${String(most).length}ch`;
  return count;
}

/** Each kind's mark: before a Library row's name, on the kind switch and on the Overview's cards. */
export const kindGlyph: Record<PageKind, IconName> = { skills: 'wand-sparkles', mcp: 'plug', agents: 'bot' };
/** A row's small, faint mark of its kind on the Library, named by its kind (a tab lists one kind, and has none). */
const kindMark = (t: Table, kind: PageKind) => (t.tool ? null : h('span.kind-mark', { role: 'img', 'aria-label': kindNouns[kind].one, title: kindNouns[kind].one }, icon(kindGlyph[kind], 13)));
/** A row's kind in words beside its name where a row of another kind in the list has that name ("review · agent"), as a run's words name it. */
const kindWord = (t: Table, kind: PageKind, name: string) => (t.shared?.has(name.toLowerCase()) ? h('span.row-kind', {}, kindNouns[kind].one) : null);
/** A row's name as its click's result says it: with its kind after it where kindWord writes the kind (words.ts withKind). */
const nameSaid = (t: Table, kind: PageKind, name: string) => (t.shared?.has(name.toLowerCase()) ? withKind({ kind, name }) : name);
/** The names rows of two kinds share in a table (a plugin's own rows too), lower-cased: where kindWord writes the kind. */
const sharedNames = (t: Table) => {
  const kindsOf = groupBy([...rowsIn(t), ...plugged(t).rows], row => nameOf(row).toLowerCase());
  return new Set([...kindsOf].filter(([, rows]) => new Set(rows.map(kindOf)).size > 1).map(([name]) => name));
};

/** How many rows of `kind` Find, From and the chip leave (shared by kindSwitch and unusedBand). */
const segmentCount = (t: Table, kind: PageKind, view = t.view) => listedRows({ ...t, kinds: [kind], view }).length;
/** Switches the Library's segment, keeping Find, From and the chip, and writing nothing (shared by kindSwitch and unusedBand). */
const pickSegment = (id: PageKind | 'all') => () => {
  state.libraryKind = id;
  rerender();
};

/**
 * The Library's kind switch, first in its toolbar: All and each kind a managed tool here can hold (presence.ts heldKinds), its
 * words always shown (dom.ts fitBars folds the chips' words first, then the captions of From and Sort, then wraps the bar, the
 * switch first). Each counts the rows of its kind that Find, From and the chip leave (listedRows: a row kept only by a pin is
 * none), with "?" after it where its own record or a
 * tool's file of it couldn't be read, as the Overview's tools table says. None with one kind.
 */
function kindSwitch(t: Table) {
  const home = state.home, kinds = home ? heldKinds(home) : [];
  if (!home || t.tool || kinds.length < 2) return null;
  const every: Table = { ...t, kinds };
  const count = (kind: PageKind, view = t.view) => segmentCount(every, kind, view);
  const whole = (kind: PageKind) => count(kind, { ...t.view, filter: 'all', from: 'anywhere', find: '' });
  const unread = (kind: PageKind) => notAllRead(home, kind);
  // A kind not on show whose automatic change wasn't painted is marked, as the sidebar's dot says (renderer.ts).
  const news = (id: PageKind | 'all') => id !== 'all' && !t.kinds.includes(id) && unseenNotices(id).length > 0;
  const choice = (id: PageKind | 'all', label: string, glyph: IconName, counted: number, most: number, unsure: boolean) => {
    const empty = id !== 'all' && !most && !unsure;
    return h(`button.kind-seg${segment() === id ? '.kind-seg-on' : ''}${empty ? '.kind-seg-empty' : ''}`, {
      type: 'button', id: `library-kind-${id}`, 'aria-pressed': String(segment() === id), title: unsure ? `${label}: ${counted} known; some couldn’t be read` : news(id) ? `${label}: an automatic change to see` : searching(t) ? `${label}: ${counted} in your Library` : undefined,
      onclick: pickSegment(id) }, icon(glyph, 13, 'tone-muted'), h('span.kind-seg-label', {}, label),
      empty ? null : heldCount('span.kind-seg-count', `${counted}${unsure ? '?' : ''}`, most), news(id) ? h('span.kind-seg-news') : null);
  };
  const sum = (each: (kind: PageKind) => number) => kinds.reduce((total, kind) => total + each(kind), 0);
  return h('div.kind-switch', { role: 'group', 'aria-label': 'Kind' }, choice('all', 'All', 'layers', sum(count), sum(whole), kinds.some(unread)),
    ...kinds.map(kind => choice(kind, kindNouns[kind].title, kindGlyph[kind], count(kind), whole(kind), unread(kind))));
}

/** Whether this kind's own record stops writes while the home's own record does not. */
export const kindOwnStopped = (home: HomeView, kind: PageKind) => home[kind].gate.state === 'stopped' && home.sync.gate.state !== 'stopped';
/** Whether what this home holds of a kind isn't all known: a tool's file of it, or its own record, couldn't be read (not the home's record, which stops every kind alike). */
export const notAllRead = (home: HomeView, kind: PageKind) => !!home[kind].unread.length || kindOwnStopped(home, kind);

/**
 * What stops a control's write, named at each control: a row's controls ask their kind's (kindStops: the home's, or that kind's
 * own record, which stops its writes alone: app.ts whyKindReadOnly); the few that write no kind's record ask the home's
 * (homeStops), each saying why where it does.
 */
const homeStops = () => !state.home || !!whyReadOnly(state.home);
const kindStops = (kind: PageKind) => !state.home || !!whyKindReadOnly(state.home, kind);
/** A row's own switch or Add takes a click while a run of clicks goes on (app.ts queueClick): off only under other work, or by `stops`. */
const queueOff = (stops: boolean) => stops || !!state.busy;
/**
 * Why Delete from Central Knot can't take a row now, in the row's own words, or none where it can: the one rule the Delete in an
 * opened row (libraryDelete) and Select's Delete of many (selection.ts ofListed) ask. Not a plugin's own row; not while its kind's
 * record, or the home's, stops writes (kindStops, said by stopFor); not a found item, which has nothing in Central Knot to delete.
 */
const cantDelete = (row: ItemRow | PluginRow): string | undefined => (isPluginRow(row) ? 'Only through a plugin'
  : stopFor(row.kind) ?? (inLibrary(itemOf(row)) ? undefined : 'not in Central Knot'));
/**
 * Why Turn on or Turn off of many can't take a row now, or none where it can: a plugin's row or a row whose turn would send a
 * plugin switch (pluginswitch.ts turnEvery); a kind stopped from writing (stopFor); a found row on Turn off; or, on Turn on, a
 * found row whose copies differ or that can't be added yet. The one function selectBar and headingTick ask.
 */
function cantTurn(t: Table, row: ItemRow | PluginRow, on: boolean): string | undefined {
  const pluginWhy = (plugin: string) => `comes with the plugin “${plugin}”: use its row’s own switch`;
  if (isPluginRow(row)) return pluginWhy(row.plugin);
  const through = throughItems(t, row);
  if (through.length) return pluginWhy(through[0]!.install.plugin);
  const stop = stopFor(row.kind);
  if (stop) return stop;
  if (libraryPlace(itemOf(row)) !== 'found') return undefined;
  if (!on) return 'not in Central Knot';
  if (isDiffering(row)) return DIFFERS_REASON;
  return canAdd(row) ? undefined : 'nothing can be added yet';
}
/** Whether a row is already in the state a bulk Turn asks for (a partly-on library row is already on; a plugin row follows its switch). */
const alreadyAs = (row: ItemRow | PluginRow, on: boolean) => (isPluginRow(row) ? rowItems(row).some(itemOn) === on : libraryPlace(itemOf(row)) === (on ? 'on' : 'off'));
/**
 * What stops a kind's writes (app.ts whyKindReadOnly) as a row's reason before anything is tried: the stop alone ("the agents
 * record is damaged"), without what its band adds of what was not done (words.ts NOTHING_CHANGED).
 */
function stopFor(kind: PageKind) {
  const why = state.home ? whyKindReadOnly(state.home, kind) : 'Not read yet.';
  return why?.replace(` ${NOTHING_CHANGED}`, '').replace(/\.$/, '').replace(/^./, first => first.toLowerCase());
}

/** What could not be done, item by item (the first four, then how many more), as a warning band. */
export const problemsBand = (problems: DestinationResult[]) => h('div.band', { role: 'status' }, icon('triangle-alert', 14, 'tone-warning'),
  h('span.band-text', {}, problems.slice(0, 4).map(result => `${result.item}${result.harness ? ` (${names[result.harness]})` : ''}: ${result.message}`).join(' · ') + (problems.length > 4 ? ` · and ${problems.length - 4} more` : '')));

/** Where an item's details are drawn: under its row, docked beside the table, or in the Library's Files view. */
type Placement = 'row' | 'dock' | 'files';

/** An item whose copies differ between tools, so the person chooses one (never one held as it is). */
const isDiffering = (skill: ItemRow) => differs(skill);

/**
 * The Files view's parts for one skill, in the order they read: its details (status, versions), then where each copy is and
 * Delete from Central Knot. Stacked, the file comes first and all of them below it; a wide pane (style.css data-columns)
 * puts them in its column beside the file, one under the other.
 */
function filesLayout(t: Table, skill: ItemRow, where: Node[]): { head: Node | null; tail: Node[] } {
  if (!isDiffering(skill)) return { head: details(t, skill, 'files', where), tail: [] };
  const remove = libraryDelete(t, libraryPages[skill.kind], skill);
  return { head: details(t, skill, 'files'), tail: [wherePaths(t, skill, where, true), remove ? h('div.details-actions', {}, remove) : null].filter((part): part is HTMLElement => !!part) };
}

/**
 * Where each copy lives (an MCP server's Settings files, each a line with Show in folder), folded away: paths matter less than what
 * each tool has. In an opened row, a fold that stays as he leaves it across redraws (View whereFold). The Files view's (`inFiles`) names
 * each copy once, with all it knows about it (`entries`: pages.ts copyEntry), and starts open in its wide pane, whose details column
 * has the room, until the person says otherwise; then it stays as he left it (View whereOpen; until then it follows the pane: settleFilesColumns).
 */
function wherePaths(t: Table, skill: ItemRow, entries: Node[] = [], inFiles = false) {
  const shown = inFiles ? [] : toolsFor(t, skill.kind).filter(tool => skill.paths?.[tool]);
  if (!shown.length && !entries.length) return null;
  const label = skill.kind === 'mcp' ? 'Settings files' : 'Where each copy is', id = idOf(skill);
  if (!inFiles) {
    return fold({ id: elId('where-fold', skill), toggleId: elId('where-toggle', skill), label, open: t.view.whereFold === id, bodyClass: 'details-paths-body',
      onToggle: open => { t.view.whereFold = open ? id : undefined; rerender(); } }, shown.map(tool => pathLine(tool, skill.paths![tool]!)));
  }
  // Hand-built <details class="fold"> instead of dom.ts fold: settleFilesColumns sets .open on resize, which fires ontoggle and would lock whereOpen.
  const paths = h('details.fold.details-paths', t.view.whereOpen === true ? { open: true } : {},
    h('summary.fold-head', { onclick: () => { t.view.whereOpen = !(paths as HTMLDetailsElement).open; } }, label, icon('chevron-right', 12, 'tone-faint fold-chevron')),
    entries);
  return paths;
}

/** A path shown whole, wrapping only after a "/", never inside a folder's name (unless one name is wider than its column). */
export const wrappingPath = (path: string) => {
  const parts = shownPath(path).split('/');
  // Each folder name with its "/" is one unit (style.css .wrap-part): a line breaks only between them.
  return h('span.wrap-path', { title: path }, ...parts.map((part, index) => h('span.wrap-part', {}, index < parts.length - 1 ? `${part}/` : part)));
};

/** One file: the tool's name, its path in full, and a way to find it in the file manager. */
function pathLine(tool: Tool, path: string) {
  return h('p.details-path-line', {}, brandMark(tool, 12), h('span.details-path-tool', {}, names[tool]), pathText(shownPath(path), path), showInFolder(path));
}

/** Show in folder: reveals a file in the file manager; nothing is opened or changed. */
export const showInFolder = (path: string) => h('button.inline-link.details-path-show', { type: 'button', title: 'Show this file in the file manager; nothing is opened or changed',
  onclick: (event: Event) => { event.stopPropagation(); showFile(path); } }, 'Show in folder');


/**
 * `to` with the words `from` lacks marked (`keep` 'added'), or `from` with the words `to` lacks ('removed'): what an MCP edit
 * changed in a command, and the words only one agent copy has.
 */
function markedWords(from: string, to: string, keep: 'removed' | 'added'): Child[] {
  const parts = lineDiff(from.split(/(\s+)/).join('\n'), to.split(/(\s+)/).join('\n')).filter(part => part.kind === 'same' || part.kind === keep);
  // Neighbouring marked words are one mark, the spaces between them inside it and those at either end left outside.
  const runs = parts.reduce<{ marked: boolean; text: string }[]>((all, part, index) => {
    const between = !part.text.trim() && parts[index - 1]?.kind === keep && parts[index + 1]?.kind === keep;
    const marked = part.kind === keep || between, last = all.at(-1);
    if (last?.marked === marked) last.text += part.text; else all.push({ marked, text: part.text });
    return all;
  }, []);
  return runs.flatMap(run => { if (!run.marked) return [run.text]; const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text)!; return [lead, core ? h(`span.change-${keep}`, {}, core) : '', tail].filter(Boolean); });
}

/**
 * The stretch of a marked line that starts at character `start` and is `length` long, each mark kept as it is around what is
 * left of its words. `parts` are markedWords' strings and marks: their text, joined, is the line character for character,
 * which is what the offsets rest on.
 */
function cutMarked(parts: Child[], start: number, length: number): Child[] {
  let at = 0;
  return parts.flatMap((part): Child[] => {
    const text = part instanceof Node ? part.textContent ?? '' : String(part);
    const kept = text.slice(Math.max(0, start - at), Math.max(0, start + length - at));
    at += text.length;
    if (!kept || !(part instanceof Node)) return kept ? [kept] : [];
    const mark = part.cloneNode(false);
    mark.textContent = kept;
    return [mark];
  });
}

/**
 * An MCP entry as a row of the copy question shows it: its kind in words ("Command", "HTTP"), then its command or address set
 * as one: whole, monospace, a line breaking only at a space or after a "/" (style.css .wrap-part), never inside "--flag". The
 * words only this entry has are marked against the other entry most like it.
 */
function entryWords(summary: string, others: string[]): Child[] {
  const split = (entry: string) => { const [label, ...rest] = entry.split(' · '); return { label, value: rest.join(' · ') }; };
  const { label, value } = split(summary);
  const nearest = nearestLine(value, others.map(other => split(other).value));
  // Each word is one unit, and so is each folder of a path with the "/" that ends it (a path's first "/" and an address's
  // "//" stay with what follows): a line breaks only between units. A run of marked words keeps one mark around its units.
  const units = (words: string) => words.split(/(\s+)/).filter(Boolean).flatMap((word): Child[] => (word.trim() ? word.split(/(?<=[^/:]\/)(?=[^/])/).map(part => h('span.wrap-part', {}, part)) : [' ']));
  const parts = nearest === undefined ? [value] : markedWords(nearest, value, 'added');
  return [h('span.version-entry-kind', {}, `${label} · `), h('code.version-command', {}, ...parts.flatMap(part => (part instanceof Node ? [h('span.change-added', {}, ...units(part.textContent ?? ''))] : units(String(part)))))];
}

/**
 * What a row of the copy question quotes from one copy, to tell it from the others. How much of it is copywords.ts shortQuote's
 * to decide; cutMarked only carries an agent line's marks across that cut.
 *  - an MCP server: its command or address (entryWords);
 *  - a library item: the first line of its body (an agent's prompt) only this copy has, the words only it has marked against
 *    the others' line most like it (or, with no such line, a line the others have that it lacks); with the same body, its
 *    summary (an agent's description);
 *  - a skill: the first line of its body.
 */
function copyQuote(skill: ItemRow, tool: Tool, others: Tool[]): Child[] | undefined {
  const versions = skill.versions ?? {};
  const text = versions[tool]?.text;
  // A command or address is quoted whole: its row is the only place the question shows it.
  if (skill.kind === 'mcp') return text ? entryWords(text, others.map(other => versions[other]?.text ?? '')) : undefined;
  const inMarks = (said: string) => { const { lead, words, tail } = shortQuote(skill.kind, said); return `“${lead}${words}${tail}”`; };
  const body = versions[tool]?.body;
  if (body !== undefined) {
    const lines = (from?: string) => (from ?? '').split('\n').map(line => line.trim()).filter(Boolean);
    const theirs = others.map(other => lines(versions[other]?.body));
    const [line, ...further] = lines(body).filter(mine => theirs.some(other => !other.includes(mine)));
    if (line !== undefined) {
      const nearest = nearestLine(line, theirs.flat());
      const marked = nearest === undefined ? [line] : markedWords(nearest, line, 'added');
      // Where this line parts from the one most like it, so a line too long to quote whole is quoted there: at the words only
      // this copy has or, having none, where that line's own words would go. Both rows then quote the same stretch of text.
      const partsAt = (parts: Child[]) => { const at = parts.findIndex(part => part instanceof Node); return at < 0 ? undefined : parts.slice(0, at).join('').length; };
      const differsAt = partsAt(marked) ?? (nearest === undefined ? undefined : partsAt(markedWords(line, nearest, 'added')));
      const { lead, words, tail, start } = shortQuote(skill.kind, line, differsAt);
      return [`“${lead}`, ...cutMarked(marked, start, words.length), `${tail}”${further.length ? ` and ${further.length} more ${further.length === 1 ? 'line' : 'lines'}` : ''}`];
    }
    const missing = theirs.flat().find(other => !lines(body).includes(other));
    if (missing) return [`Without ${inMarks(missing)}`];
  }
  return text ? [inMarks(text)] : undefined;
}

type CopySurface = 'connections' | 'card' | 'walk' | 'waiting' | 'taken-out' | 'profiles';
export const OPENCODE_SHARED_NOTE = 'OpenCode reads this skill from Claude Code’s skills folder.';
/** Whether OpenCode has a verified, enabled shared-folder read route from Claude Code for `key` (said on Overview and tool-tab copy choices). */
export function openCodeReadsFromClaude(home: HomeView | undefined, kind: PageKind, key: string): boolean {
  if (!home || kind !== 'skills' || !harnessManaged(home, 'opencode-cli') || !harnessManaged(home, 'claude-cli')) return false;
  if (!home.skills.tools.includes('opencode-cli') || !home.skills.tools.includes('claude-cli')) return false;
  if (home.skills.unread.includes('opencode-cli') || home.skills.unread.includes('claude-cli')) return false;
  const fact = home.skills.items.find(item => item.key === key), load = fact?.loads?.['opencode-cli'];
  if (!fact || !load || load.in !== 'claude-cli' || fact.readsFrom?.['opencode-cli'] !== 'claude-cli') return false;
  if (fact.copies['opencode-cli'] || fact.cannot['opencode-cli'] || fact.unseen?.['opencode-cli'] || fact.unseen?.['claude-cli']) return false;
  return !load.switchedOff && !fact.switchedOff?.includes('opencode-cli') && !fact.switchProblem?.['opencode-cli'];
}
/** Each card's tool group in column order (same-hash copies grouped into one card, its first tool the representative). */
const copyGroups = (t: Table, skill: ItemRow): Tool[][] => {
  const compared = toolsFor(t, skill.kind).filter(tool => skill.copies[tool] !== undefined && !skill.cannot?.[tool]);
  return [...groupBy(compared, tool => skill.hashes?.[tool] ?? tool).values()];
};

/**
 * The copy question, for an item whose copies differ: the question ("Which copy of <name> should every tool use?", or "both
 * tools") and its note, saying once what any choice does, then one row per choice, doing it at once (and saying which tool's
 * copy it leaves as it is, where one does); the latest copy's is the main one. Copies that are the same are one choice. Its
 * layout at each width is style.css "The copy question"; its words' rules are copywords.ts. `then`: run once a choice's click
 * is done (first setup's walkthrough goes on). `surface`: which surface draws the question (`'card'` in Library/tool tabs,
 * `'walk'` in the walkthrough band, `'waiting'` or `'taken-out'` on Settings, `'profiles'` on Profiles), deciding button IDs,
 * card-mark occurrences, title wording, and whether Read both copies is offered.
 */
function compareChoices(t: Table, skill: ItemRow, inFiles = false, then?: () => void, surface: CopySurface = 'card', page?: { place: PagePlace; marks: (FileMark | undefined)[] }, extra?: Pick<Click, 'focus'>) {
  // The picker and the normal copy comparison offer the same source versions. Include linked sources only
  // for the comparison, so the row never counts them as managed copies.
  if (skill.linkedCopies) {
    const hashes = { ...hashesOf(skill.linkedCopies), ...skill.hashes };
    skill = { ...skill, hashes, copies: hashes };
  }
  const versions = skill.versions ?? {}, tools = toolsFor(t, skill.kind);
  // The copies that count: each tool's own, but where a tool can't take the item (it keeps its own copy).
  const groups = copyGroups(t, skill), compared = groups.flat();
  // What stops a copy being chosen: a block counts only for a tool it syncs to that can load the skill.
  const blockOf = (tool: Tool) => skill.blocks?.[tool]?.find(entry => !skill.except.includes(entry.tool) && !skill.cannot?.[entry.tool]);
  // A choice turns it on everywhere: the tools with no copy it writes to are the engine's answer for each copy's content
  // (librarypass.ts choiceWrites). The note names those every choice that can be made writes to (libraryrow.ts writtenEveryWay);
  // the question counts those any one does.
  const hashOf = ([tool]: Tool[]) => skill.hashes?.[tool] ?? '', choosable = groups.filter(([tool]) => !blockOf(tool)).map(hashOf);
  const everyWay: Tool[] = writtenEveryWay(skill.choiceWrites, choosable), receiving = tools.filter(tool => everyWay.includes(tool));
  const reached = new Set(choosable.flatMap(hash => skill.choiceWrites?.[hash] ?? []));
  // The copy changed last is the engine's answer (library.ts latestCopy, in the take-in answer); none where no date tells.
  const asked = skill.takeInAnswers?.click, waiting = asked && 'wait' in asked ? asked : undefined;
  const latest = groups.find(([tool]) => skill.hashes?.[tool] === waiting?.latest);
  // When a group's content was made, for its line, as latestCopy compared it: its files' time where those told the latest (the
  // copies' times tied), else when its earliest copy was changed.
  const dateByFiles = ([tool]: Tool[]) => waiting?.datedByFiles?.[skill.hashes?.[tool] ?? ''];
  const editedAt = groups.map(group => dateByFiles(group) ?? Math.min(...group.map(tool => Date.parse(versions[tool]?.at ?? ''))));
  // The line under each name, in one form: the copy's size (where the sizes differ) and when it was edited ("7 lines · edited
  // 2 days ago"); none for an MCP entry, which has neither. The copy edited most recently has the line's one emphasis.
  const sizesDiffer = new Set(groups.map(([tool]) => versions[tool]?.lines)).size > 1;
  const factsOf = (tool: Tool, at: number) => [sizesDiffer ? versions[tool]!.lines : '', Number.isFinite(at) ? `edited ${sinceThen(at)}` : versions[tool]!.changed];
  const facts = groups.map(([tool], index) => (versions[tool] ? factsOf(tool, editedAt[index]).filter(Boolean).join(' · ') : ''));
  // The copies say when each was edited, and the latest one is marked.
  const lib = libraryPages[skill.kind], id = idOf(skill), prefix = surface === 'card' ? '' : 'walk-';
  const newest = groups.length > 2 ? 'Newest' : 'Newer';
  const about = (group: Tool[]) => {
    const said = facts[groups.indexOf(group)];
    if (!said) return null;
    return group === latest ? h('span.version-meta.version-latest', {}, `${said} · ${newest}`) : h('span.version-meta', {}, said);
  };
  // A card's mark, pinned to its tool's copy, says Open after its glyph, the first word of its hover and accessible name ("Open
  // Codex’s copy …"). It is a toggle: pressed (its copy open in the question) it keeps the word, its fill and edge saying so.
  const worded = (mark: HTMLElement | null | undefined) => {
    mark?.append(h('span.row-file-word', {}, 'Open'));
    return mark ?? null;
  };
  const cardMark = (tool: Tool) => {
    const occ = `${surface}-${tool}`;
    if (!page) return worded(fileButton(t, skill, occ, tool as HarnessId));
    const mark = itemFile(page.place, skill.kind, skill.key, occ, true, tool as HarnessId);
    page.marks.push(mark);
    return worded(mark?.mark);
  };
  const choice = (group: Tool[]) => {
    const [tool] = group;
    const tools = andList(group.map(entry => names[entry]));
    // A row's columns: whose copy (and what tells it apart), what it says (and what choosing it does), then Use this copy.
    const who = h('span.version-who', {}, h('span.version-head', {}, ...group.map(entry => brandMark(entry, 14)), h('strong', {}, group.length > 1 ? `${tools} (same copy)` : `${tools}’s copy`)), about(group));
    const block = blockOf(tool);
    // A copy that can't be chosen keeps its row: why, where its quote would be, and no Use this copy.
    const card = block
      ? h('button.version.version-blocked', { type: 'button', id: elId(`${prefix}use`, skill, tool), disabled: true, title: block.reason },
        who, h('span.version-says', {}, h('span.version-effect.version-why', {}, icon('circle-alert', 12, 'tone-warning'), cantUse(block.reason))))
      : (() => {
        const others = compared.filter(entry => !group.includes(entry));
        // A tool whose copy is one it has another way keeps it: Central Knot writes nothing there (library.ts, "held"). What every
        // choice does is the note's, above the copies (copywords.ts choiceSummary); a row says only what it leaves as it is.
        const keeping = others.filter(entry => skill.anotherWay?.[entry]);
        const said = copyQuote(skill, tool, others);
        return h('button.version', { type: 'button', id: elId(`${prefix}use`, skill, tool), 'aria-label': `Use ${tools}’s copy`, disabled: !!writeOff(kindStops(skill.kind)), ...whyOff(selectOff()), onclick: () => void applyClick(extra ? { ...turnOn(t, skill, tool), ...extra } : turnOn(t, skill, tool)).then(then) },
          who,
          h('span.version-says', {},
            said ? h('span.version-text', {}, ...said) : null,
            keeping.length ? h('span.version-effect', {}, keepsReading(keeping.map(entry => names[entry]))) : null),
          h(`span.version-cta${group === latest ? '.version-cta-main' : ''}`, { 'aria-hidden': 'true' }, 'Use this copy'));
      })();
    // Outside the Files view (which already stacks every copy), wrap each card with its sibling file mark in the left gutter.
    return inFiles ? card : h('div.compare-choice', {}, cardMark(tool), card);
  };
  // Each card's mark opens its copy in place; Read both copies stays on Library/tool-tab skills for the stacked Files view.
  const every = compared.length > 2 ? 'Read every copy' : 'Read both copies';
  const read = !inFiles && surface === 'card' && lib.files ? smallAction(every, elId('diff', skill), () => openFiles(skill.key), '.compare-read') : null;
  const open = page ? page.place.view.openFile : t.view.openFile;
  const openOcc = page ? page.place.occurrenceId : open?.occurrenceId;
  const showing = !inFiles && !!open && open.id === id && !!openOcc?.startsWith(`${surface}-`);
  const panel = !page && showing ? filePanel(t, skill, open!, true) : null;
  const titleSpan = h('span', {}, 'Which copy of ', surface === 'card' ? '' : `the ${lib.words.item} `, h('strong.item-name', {}, skill.name ?? skill.key), ` should ${compared.length + reached.size > 2 ? 'every tool' : 'both tools'} use?`);
  const sharedNote = t.tool && surface === 'card' && openCodeReadsFromClaude(state.home, skill.kind, skill.key) ? ` ${OPENCODE_SHARED_NOTE}` : '';
  return h('div.compare-block', {},
    h('p.compare-title', {}, icon('circle-question-mark', 14, 'tone-warning'), titleSpan),
    // The choice takes it into Central Knot: the copies it replaces become its versions, each of which can be made current later.
    h('p.compare-note', {}, choiceSummary(receiving.map(entry => names[entry])), sharedNote),
    h(`div.compare-choices${inFiles ? '' : '.compare-marked'}${showing ? '.file-anchored' : ''}`, {}, groups.map(choice)),
    read, panel);
}

/** The copy question of the found item of `kind` keyed `key`, for first setup's walkthrough (firstsetup.ts): `then` runs once a choice's click is done. */
export function copyQuestion(t: Table, kind: PageKind, key: string, then: () => void): HTMLElement | null {
  const skill = rowByKey(kind, key);
  return skill && isDiffering(skill) ? compareChoices(t, skill, false, then, 'walk') : null;
}
/** The same question on the Library's table, for a page with none of its own (Settings, Overview walkthrough, Harnesses, Profiles), returning its block and card marks for placePanel. */
export function libraryCopyQuestion(kind: PageKind, key: string, then: () => void, place: PagePlace, surface: Exclude<CopySurface, 'card'>, extra?: Pick<Click, 'focus'>): { block: HTMLElement; marks: (FileMark | undefined)[] } | null {
  const skill = rowByKey(kind, key);
  if (!skill || !isDiffering(skill)) return null;
  const marks: (FileMark | undefined)[] = [];
  const block = compareChoices(useLibrary(), skill, false, then, surface, { place, marks }, extra);
  return { block, marks };
}

/** Whether an open row's details dock beside the table: the content is wide enough (renderer.ts sets state.wide). */
const docked = () => state.wide;
/** Whether the item `id` asks which copy to use: its question opens under its row (underRow), and its file opens alone (setFile). */
const asksCopy = (t: Table, id: string) => rowsIn(t).some(skill => idOf(skill) === id && isDiffering(skill));
/**
 * Whether an open item's details (or its file in their place: openedPart) sit under its row: always in a narrow window, and at
 * every width for a copy question, so the question opens where the switch was clicked.
 */
const underRow = (t: Table, id: string) => !docked() || asksCopy(t, id);
/** Whether row `id` is open and its row file (or a line's pinned own-copy file) is open too: drawn in details' place (openedPart), and goes when they close (never a copy-chooser card's file). */
const fileInDetails = (view: View, id: string | undefined) => !!id && view.comparing === id && view.openFile?.id === id
  && (!view.openFile.occurrenceId || view.openFile.occurrenceId.startsWith('own-'));
/** The dock's ×: closes the open row's details, and its file where it is in their place (markOpen). */
function closeOpened(t: Table) {
  markOpen(t.view, undefined);
  rerender();
}

/** Natural (unclamped) box for an open row: its `.ov-opened` wrapper where wrapped, else the row itself. */
const rowAnchor = (rowEl: Element) => rowEl.closest?.('.ov-opened') ?? rowEl;
/** Wraps an inline opened row and its under-row panel in `div.ov-opened` so the head sticks only across its details. */
const openBox = (rowEl: HTMLElement, under: Child, soloFile: Child) =>
  (under ? [h('div.ov-opened', { role: 'none' }, rowEl, under)] : [rowEl, soloFile]);
/**
 * The open row's details in a panel beside the table: its name and a close button, then everything the inline details
 * show, so the item's actions sit with it and a wide window's width is used.
 */
function itemDock(t: Table, skill: ItemRow) {
  const name = skill.name ?? skill.key;
  return h('aside.dock', { 'aria-label': `Details for ${name}` },
    h('header.dock-head', {},
      h('div.dock-title', {}, h('h2', {}, middle(name)), h('p', {}, nouns[skill.kind][0])),
      closeButton(() => closeOpened(t), { id: 'dock-close', label: `Close details for ${name}`, title: 'Close' })),
    h('div.scroll.dock-scroll', { id: 'dock-scroll' }, openedPart(t, skill, 'dock')));
}

/** A plugin item's details docked beside the table, as an item's are. */
function pluginDock(t: Table, row: PluginRow) {
  return h('aside.dock', { 'aria-label': `Details for ${row.name}` },
    h('header.dock-head', {},
      h('div.dock-title', {}, h('h2', {}, middle(row.name)), h('p', {}, `${nouns[kindOf(row)][0]} · from ${row.plugin}`)),
      closeButton(() => closeOpened(t), { id: 'dock-close', label: `Close details for ${row.name}`, title: 'Close' })),
    h('div.scroll.dock-scroll', { id: 'dock-scroll' }, openedPart(t, row, 'dock')));
}

/**
 * A row opened (or, `id` none, closed) on this visit: a copy question it asks stays until the page is left (itemsTable). Every way
 * of opening or closing a row comes here (openRow, openFromAway, closeOpened): a file in the open row's details' place goes with
 * them, and so does `id`'s own file, which would otherwise be drawn in its details' place.
 */
function markOpen(view: View, id: string | undefined) {
  if (pendingOpen?.view === view) pendingOpen = undefined;
  if (view.openFile && (view.openFile.id === id || fileInDetails(view, view.comparing))) view.openFile = undefined;
  Object.assign(view, { comparing: id, openedOn: state.visit, openedAt: state.said.seq, opening: id ? ++openSeq : 0 });
}
/** Moves `list` the least needed to show `under`, never past `rowEl`'s natural top less its scroll margin; scrolls upward only when `allowUp` (explicit file open from a scrolled head). */
function revealInline(rowEl: Element, under: Element, list: Element, allowUp = false) {
  const box = list.getBoundingClientRect(), past = under.getBoundingClientRect().bottom - box.bottom;
  const room = rowAnchor(rowEl).getBoundingClientRect().top - box.top - (parseFloat(getComputedStyle(rowEl).scrollMarginTop) || 0);
  if (allowUp && room < 0) list.scrollTop = Math.max(0, list.scrollTop + room);
  else if (past > 0 && room > 0) list.scrollTop += Math.min(past, room);
}
/** On the next frame, shows the box under `id` (revealInline) if its row still has one there: not closed or docked meanwhile. */
function revealUnderRow(id: string, allowUp = false) {
  requestAnimationFrame(() => {
    const rowEl = document.querySelector(`.ov-row[data-key="${CSS.escape(id)}"]`), list = rowEl?.closest('.scroll'), under = rowEl?.nextElementSibling;
    if (rowEl && list && under?.classList.contains('details')) revealInline(rowEl, under, list, allowUp);
    settleAfterOwnScroll(id);
  });
}
/**
 * The Library's open row whose panel is a plugin's details or a file, as last settled (settleOpenRow): which opening it is (home,
 * visit, segment, row), the window's box, the list's and the inline panel's heights, the listing it was drawn from, the list's
 * offset, and whether the person moved it.
 */
let settledOpen: { key: string; box: string; height: number; underH: number; inline: boolean; view: typeof market.view; top: number; touched: boolean } | undefined;
/**
 * A frame after each layout pass, once a redraw has put its scroll places back: shows the whole panel of the Library's open plugin
 * row, or the file open in its details' place, again (revealInline), while some of its row is still in view, when the window
 * shrank, the row left the dock, or the panel grew with a new marketplace view (any: a Refresh, a read again, the one an action
 * returns). Never once the list's offset has moved since the row opened or the app last scrolled to it (the person scrolled), nor
 * during Put only's handoff.
 */
function settleOpenRow() {
  const id = views.library.comparing, key = `${state.home?.home}\0${state.visit}\0${segment()}\0${id}`, main = document.getElementById('main');
  const list = id && !handoffReveal && state.page === 'library' && state.libraryView === 'list' ? document.getElementById(`table-library-${segment()}`) : null;
  const rowEl = list?.querySelector(`.ov-row[data-key="${CSS.escape(id!)}"][aria-expanded="true"]`), under = rowEl?.nextElementSibling as HTMLElement | null | undefined;
  const panel = under && (under.classList.contains('details-plugin') || under.classList.contains('details-file-only')
    || under.querySelector('.details-tools-plugin')) ? under : undefined;
  if (!list || !rowEl || (!panel && !docked())) { settledOpen = undefined; return; }
  const prev = settledOpen?.key === key ? settledOpen : undefined, top = list.scrollTop;
  const now = { key, box: `${main?.clientWidth}x${main?.clientHeight}`, height: list.clientHeight, underH: panel?.offsetHeight ?? 0, inline: !!panel,
    view: market.view, top, touched: false };
  if (prev && (prev.touched || Math.abs(top - prev.top) > 1)) { settledOpen = { ...now, touched: true }; return; }
  const shrank = prev && now.box !== prev.box && now.height < prev.height - 1, grew = prev && now.view !== prev.view && now.underH > prev.underH + 1;
  const lr = list.getBoundingClientRect(), rr = rowAnchor(rowEl).getBoundingClientRect(), inView = rr.top + rowEl.getBoundingClientRect().height > lr.top && rr.top < lr.bottom;
  if (panel && prev && inView && (shrank || grew || !prev.inline)) revealInline(rowEl, panel, list);
  settledOpen = { ...now, top: list.scrollTop };
}
/** After the app itself scrolled to row `id` (its opening, a link to it): if it is the Library's open row, its record starts there. */
function settleAfterOwnScroll(id: string) {
  if (id === views.library.comparing) { settledOpen = undefined; settleOpenRow(); }
}
afterLayout(() => requestAnimationFrame(settleOpenRow));
/**
 * A table as a file panel's place (filepanel.ts FilePlace): opening a file here closes any open notice file (`clearNoticeFile`);
 * a row's own file mark closes an open copy question and opens the file alone (remembering it came from the open inline head so
 * `reveal` still scrolls upward); a card's mark (`occurrenceId`) keeps the question open and reveals the panel under its cards.
 */
const fileHooks = (t: Table): Pick<FilePlace, 'opening' | 'opened' | 'reveal'> => {
  let fromOpenHead: string | undefined;
  return {
    opening: (id, occurrenceId) => {
      clearNoticeFile();
      fromOpenHead = !occurrenceId && t.view.comparing === id && underRow(t, id) ? id : undefined;
      if (fromOpenHead && asksCopy(t, id)) markOpen(t.view, undefined);
    },
    opened: (id, occurrenceId) => {
      if (occurrenceId?.startsWith('own-') && fileInDetails(t.view, id)) focusCleared(document.getElementById(partId('file-details', id)));
    },
    reveal: (id, occurrenceId) => {
      const allowUp = fromOpenHead === id;
      fromOpenHead = undefined;
      if (occurrenceId && !occurrenceId.startsWith('own-')) requestAnimationFrame(() => document.querySelector(`.${occurrenceId.startsWith('walk-') ? 'band-walk' : 'details-differs'} .file-open-box`)?.scrollIntoView({ block: 'nearest' }));
      else if (t.view.comparing !== id || underRow(t, id)) revealUnderRow(id, allowUp || t.view.comparing === id);
    },
  };
};
/** Opening a row's details brings them into view, so a choice below the fold is not missed. */
function openRow(t: Table, row: ItemRow | PluginRow) {
  const id = idOf(row), view = t.view;
  markOpen(view, view.comparing === id ? undefined : id);
  rerender();
  if (view.comparing && underRow(t, id)) revealUnderRow(id);
}

const isClaudeSkills = (t: Table) => t.tool === 'claude-cli' && t.kinds[0] === 'skills';
/** Other tools that would read an Off row if turned on from a tool tab's switch (row-specific `readBy`, gated on a live switchable Off row). */
function tabOffReaders(t: Table, skill: ItemRow, heading: Role): HarnessId[] | undefined {
  if (!t.tool || heading !== 'off' || t.selectable) return undefined;
  const inLib = inLibrary(itemOf(skill));
  if (!inLib || inLib.on || drawnAsAdd(skill) || itemThrough(state.home, skill.kind, skill, t.tool) || throughPluginHere(skill, t.tool)
    || tabToolSwitch(skill, inLib, t.tool) !== 'switch' || (wantedOn(skill.kind, skill.key, t.tool) ?? wantedIn(inLib, t.tool as HarnessId))
    || queueOff(kindStops(skill.kind))) return undefined;
  const readers = skill.readBy?.[t.tool as HarnessId];
  return readers?.length ? readers : undefined;
}
/** A library item's tag after its name, when it isn't plainly on everywhere and its heading doesn't already say it (libraryrow.ts showsPlaceTag, placeTag). While open with tool lines (`dropPlace`), drops routine place counts and keeps unsaid warnings (“can’t be added”), Off-row plugin-on qualifications (“on in … only, through its plugin”), and tab Off reader forecasts absent from the tool's line. */
function libraryTag(t: Table, skill: ItemRow, heading: Role, open = false, dropPlace = false, compactPlace = false, closed = false) {
  const item = itemOf(skill), tools = toolsFor(t, skill.kind);
  // Under Only through a plugin its tag says where it is on, as under On.
  const raw = showsPlaceTag(heading === 'plugins' ? 'on' : heading, skill, item, tools) ? libraryPages[skill.kind].say.placeTag(skill, item, tools, leftOutTools(), heading === 'off', open, compactPlace) : undefined;
  const keepOffPlugin = heading === 'off' && libraryPlace(item) === 'off' && tools.some(tool => skill.pluginOn?.includes(tool));
  const tag = dropPlace && !raw?.warn && !keepOffPlugin ? undefined : raw;
  const lineSaysReader = !!t.tool && !pluginOf(skill.fromSource?.link ?? '') && harnessIs(skill, inLibrary(item), t.tool) === 'none';
  const headingSaysReader = closed && heading === 'off' && isClaudeSkills(t);
  const offReaders = headingSaysReader || (dropPlace && lineSaysReader) ? undefined : tabOffReaders(t, skill, heading);
  const readerHint = offReaders?.length ? `If on, ${readsIt(offReaders)} too` : '';
  const readerTitle = offReaders?.length ? `If on in ${names[t.tool!]}, ${readsIt(offReaders)} from ${names[t.tool!]}’s skills folder too.` : '';
  if (!tag && !readerHint) return null;
  const text = [tag?.text, readerHint].filter(Boolean).join(' · ');
  const title = [tag?.title, readerTitle].filter(Boolean).join(' ');
  return h(`span.row-tag${tag?.warn ? '.row-tag-warn' : ''}`, { title }, text);
}
/**
 * The tag after an item's name while a version waits at the source it is linked to, or once its source removed it (libraryrow.ts
 * fromSourceWords); a plugin's item's, while its row is open (`opened`), the plugin's tag, a button to its page where the item's own
 * listing is known (pluginresolve.ts resolvePluginTarget) and lists it.
 */
function sourceTag(skill: ItemRow, shortPlugin = false, opened = false) {
  const tag = skill.fromSource && fromSourceWords(skill.fromSource).tag, plugin = skill.fromSource && pluginOf(skill.fromSource.link);
  if (!tag) return null;
  const listing = opened && plugin ? resolvePluginTarget(market.view, skill, inLibrary(itemOf(skill))) : undefined;
  const page = listing?.source ? pagesOf(plugin!, listing.marketName!, listing.source) : undefined;
  const compact = shortPlugin && !!plugin && tag.text === `from the plugin ${plugin}`;
  return tagOf(`.row-tag.row-tag-source${plugin ? '.row-tag-plugin' : ''}${compact ? '.row-tag-short' : ''}`, page?.title ?? (compact ? `${tag.text}. ${tag.title}` : tag.title),
    [icon('link-2', 12, plugin ? 'tone-muted' : 'tone-warning'), h('span.row-tag-text', {}, ...(compact ? ['from ', h('span.row-tag-long', {}, 'the plugin '), plugin] : [tag.text]), page ? ' ›' : '')],
    page && { id: elId('strip', skill, plugin!), open: page.open });
}
/** The opened row's foot link naming which Git source an item is from, with today's whole sentence on hover and aria-description. */
function fromSourceLine(skill: ItemRow, from: NonNullable<ItemRow['fromSource']>) {
  const said = fromSourceWords(from), page = said.page;
  if (!said.before) return null;
  const tip = `${said.before}${page ? pageNames[page] : ''}${said.after}`, warn = !!(from.waits || from.removed);
  const glyph = icon('link-2', 12, warn ? 'tone-warning' : 'tone-muted'), label = `From ${linkLabel(from.link)} ›`;
  return page
    ? h('button.inline-link.details-source-link', { type: 'button', id: elId('from-source', skill), title: tip, 'aria-description': tip, onclick: () => showPage(page) }, glyph, label)
    : h('span.details-source-link', { title: tip }, glyph, label);
}

/**
 * The plugins a library row's item comes with that its tag doesn't name (sourceTag names the one it is from, library.ts A PLUGIN): those
 * a tool has it through, each once, with each tool's install of it; drawn as a strip each (pluginStrip).
 */
function rowPlugins(skill: ItemRow) {
  const link = skill.fromSource?.link ?? '', own = (each: { plugin: string; marketName: string }) => each.plugin === pluginOf(link) && each.marketName === pluginMarketOf(link);
  const named = Object.values(skill.plugin ?? {}).flatMap(given => (given ? [{ plugin: given.plugin, marketName: given.marketplace }] : [])).filter(each => !own(each));
  return named.filter((each, at) => named.findIndex(other => other.plugin === each.plugin && other.marketName === each.marketName) === at)
    .map(each => ({ ...each, installs: installsOf(each.plugin, each.marketName) }));
}

/**
 * An item's name cell. The name gives way last: as the column narrows, the description shortens (and in every row at
 * once steps aside, settleDescriptions: a name longer than half its cell is cut only while descriptions show), a tag after
 * the name wraps out of sight, and only then does the name shorten (style.css .ov-name-fit). Its full text is always in the tooltip. Nothing in it is a control: the row's switch and chevron
 * are its only ones, so Copies differ is said here, not clicked.
 */
/** A displaced pinned Library row (never tool tabs or Library Find's single Results heading): committed state only, never optimistic wantedOn. */
function movedTag(t: Table, skill: ItemRow, heading: Role) {
  if (t.tool || heading === 'results') return null;
  const live = sectionOf(t, skill);
  if (live === heading) return null;
  const text = live === 'on' ? 'Now on' : live === 'off' ? 'Now off' : '';
  const where = live === 'on' ? 'On' : 'Off';
  const tip = `Kept in place so the list doesn’t move under you. Put in order moves it under ${where}.`;
  return text ? h(`span.row-now${live === 'on' ? '.row-now-on' : '.row-now-off'}`, { title: tip, 'aria-description': tip }, text) : null;
}
function nameCell(t: Table, skill: ItemRow, attention: boolean, heading: Role) {
  const id = idOf(skill), name = skill.name ?? skill.key, open = t.view.comparing === id && !fileInDetails(t.view, id);
  const closed = !isOpenId(t.view, id);
  const compactPlace = !t.tool && closed && sectionOf(t, skill) === 'on' && markTools(t, toolsFor(t, skill.kind)).length > 0;
  const libTag = libraryTag(t, skill, heading, open, open && !attention, compactPlace, closed);
  const awayFound = (heading === 'away' || heading === 'unread') && drawnAsAdd(skill) && canAdd(skill);
  return h('div.ov-name.ov-name-fit.ov-name-bare', { role: 'cell', title: skill.description ? `${name}: ${skill.description}` : name },
    h('span.ov-name-main', {}, kindMark(t, skill.kind),
      h('span.ov-name-text', {}, name), fileButton(t, skill), kindWord(t, skill.kind, name), movedTag(t, skill, heading),
      attention ? h('span.row-tag.row-tag-differs', { id: elId('decide', skill) }, 'copies differ') : null),
    libTag,
    awayFound ? h('span.row-tag.row-tag-scope', { title: 'Add brings it into Central Knot and turns it on in eligible managed tools.' }, 'Not in Central Knot') : null,
    sourceTag(skill, (heading === 'results' || compactPlace) && closed && !!libTag, open),
    // While the row is open, its details show the description whole, except for differing copies (which show the chooser alone)
    // and while its file is in their place.
    open && !attention ? null : aboutLine(t, skill));
}
/**
 * The line after a row's name: its description; or where Find found the row only in its file's text, that text's excerpt,
 * marked "In its text:" (the description stays in the name's tooltip and the opened row). Cut to the row's one line as a
 * description is, and left out with every description where they have no room (settleDescriptions): the opened row has it then.
 */
const aboutLine = (t: Table, row: ItemRow | PluginRow) => about(excerptOf(t, row), row.description);
/** The line after a name, a catalog item's too (catalogRow): its text's excerpt, marked "In its text:", else its description. */
const about = (excerpt: string | undefined, description: string) => (excerpt ? h('span.ov-name-about.ov-excerpt', { title: `In its text: ${excerpt}` }, ...inItsText(excerpt))
  : description ? h('span.ov-name-about', { title: description }, description) : null);
/** An opened row's line of its file's text, where Find found the row only there (excerptOf). */
const excerptLine = (t: Table, row: ItemRow | PluginRow) => { const excerpt = excerptOf(t, row); return excerpt ? h('p.details-description.details-excerpt', {}, ...inItsText(excerpt)) : null; };
/** An excerpt as a row and its details show it: led by a faint "In its text:". */
const inItsText = (excerpt: string) => [h('span.excerpt-mark', {}, 'In its text:'), ` ${excerpt}`];

/** The chevron that opens or closes a row's details, at the row's end. */
function openButton(t: Table, row: ItemRow | PluginRow) {
  const open = t.view.comparing === idOf(row);
  // Match underRow without searching the entire table for each row. Copy questions stay inline even when wide.
  const side = docked() && (isPluginRow(row) || !isDiffering(row));
  const direction = side ? 'to the right' : 'below this row';
  return h('button.row-open', { type: 'button', id: elId('open', row), 'aria-label': `${open ? 'Hide' : 'Show'} details for ${nameOf(row)}`, 'aria-expanded': String(open),
    'data-placement': side ? 'dock' : 'inline', 'aria-description': `Details ${open ? 'are' : 'open'} ${direction}.`,
    'aria-controls': open ? (side ? 'dock-scroll' : 'opened-details') : undefined,
    onclick: (event: Event) => { event.stopPropagation(); openRow(t, row); },
    onkeydown: (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const list = [...document.querySelectorAll<HTMLElement>('.matrix .ov-row .ov-open .row-open')];
      const index = list.indexOf(event.currentTarget as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1);
      (index < 0 ? document.getElementById('find') : list[index])?.focus();
    } },
    icon(side ? open ? 'chevron-left' : 'chevron-right' : open ? 'chevron-up' : 'chevron-down', 14, 'tone-faint'));
}

/** Moving to another harness starts its tabs' tables fresh, whichever was drawn last (the Library's is apart). */
export function resetTablesForHarness() {
  for (const each of KINDS) startFresh(views[each], views[each].shownFor);
}

/** A note after a section heading, after one separating dot spaced the same on both sides; not `shown`, only its room (section). */
const sectionNote = (shown: boolean, ...children: (Node | string)[]) => h(`span.ov-section-after${shown ? '' : '.ov-section-room'}`, shown ? {} : { 'aria-hidden': 'true' }, h('span.ov-section-dot', { 'aria-hidden': 'true' }, '·'), ...children);

export { brandMark };

/**
 * Whether the open page still shows a result. It stands until the page changes, the next action, or it is dismissed; it
 * steps aside while a copy choice of a row it is about is open, and in the Files view for a skill it is not about (its rows).
 */
function outcomeShown(outcome: Outcome, t: Table | undefined): boolean {
  if (!outcomeOnPage(outcome)) return false;
  const about = (id: string) => (outcome.rows ?? []).some(row => rowId(row.kind, row.key) === id);
  // A newer result (an Undo that brings the question back) is still said.
  const choosing = t?.view.comparing && (outcome.said ?? 0) <= t.view.openedAt && about(t.view.comparing) && rowsIn(t).some(skill => idOf(skill) === t.view.comparing && differs(skill));
  if (choosing) return false;
  return !(state.libraryView === 'files' && state.item && !!outcome.rows?.length && !about(rowId('skills', state.item)));
}

/**
 * The pages whose last result is in the window's header (renderer.ts resultHere), never in a band above their list: the item
 * pages, Harnesses (but a tool's Instructions tab, whose result sits on its card) and Plugins (pluginspage.ts pluginsResult).
 */
export const resultInHeader = () => state.page === 'library' || state.page === 'plugins'
  || (state.page === 'harnesses' && harnessTabShown() !== 'instructions');

/** A Copy button (icon and title carry "Copy"; optional chip label); flashes check and announces on click. */
export function reloadButton(item: { chip?: string; command: string; title: string }, id: string): HTMLElement {
  const control = button({ variant: 'outline', size: 'micro', icon: 'copy', label: item.chip, name: item.chip ? `${item.chip}. ${item.title}` : item.title, id,
    attrs: { title: item.title, 'data-copy': item.command }, onclick: (event: Event) => {
      event.stopPropagation();
      void navigator.clipboard.writeText(item.command).then(() => {
        control.classList.add('is-copied'); control.firstElementChild?.replaceWith(icon('copy-check', 14)); announce(`Copied ${item.command}.`);
        setTimeout(() => { control.classList.remove('is-copied'); control.firstElementChild?.replaceWith(icon('copy', 14)); }, 1500);
      }, () => announce('Could not copy. Select the text instead.'));
    } });
  return control;
}

const RELOAD_FOLD_FROM = 2;
let reloadFoldOpen: object | undefined;
/** One reload step's row: each distinct command once paired with its own note (grouped so a wrap never parts a command from its purpose), or plain text when there is no command. */
function reloadRow(item: ReloadItem): HTMLElement {
  if (!item.command) return h('div.reload-row', {}, h('span.reload-row-text', {}, item.text));
  const parts: Child[] = [
    reloadButton({ chip: item.chip!, command: item.command, title: item.title! }, `outcome-copy-${item.tool}`),
    ...(item.note ? [h('span.reload-row-note', {}, item.note)] : []),
    ...(item.more ?? []).flatMap((extra, at) => (extra.command
      ? [h('span.reload-cmd-part', {},
        ...(extra.lead ? [h('span.reload-row-note', {}, extra.lead)] : []),
        reloadButton({ ...extra, command: extra.command }, `outcome-copy-${item.tool}-${at + 1}`),
        ...(extra.note ? [h('span.reload-row-note', {}, extra.note)] : []))]
      : [])),
  ];
  return h('div.reload-row.reload-row-cmd', {}, parts);
}

/**
 * Per-tool reload steps for headers and bands alike: each command said once on its Copy button, caveats and no-command steps in
 * plain text. One tool renders inline; 2+ fold behind "How to reload N tools" (keyed by its outcome/run); `'whole'` stays unfolded.
 */
export function reloadLines(advice: ReloadAdvice, owner: object | 'whole'): HTMLElement | null {
  if (!advice.items.length) return null;
  const list = h('div.reload-list.result-copies', {}, advice.items.map(reloadRow));
  if (owner === 'whole' || advice.items.length < RELOAD_FOLD_FROM) return list;
  const disclosure = fold({
    id: 'outcome-reloads-fold', toggleId: 'outcome-reloads-toggle',
    label: `How to reload ${advice.items.length} tools`, open: reloadFoldOpen === owner,
    onToggle: open => {
      reloadFoldOpen = open ? owner : undefined;
      runAfterLayout();
    },
    bodyClass: 'reload-fold-body',
  }, list);
  disclosure.className = 'fold reload-fold';
  return disclosure;
}

/** Unquoted whole-word hits of an outcome's item names in `text`, longest name first at each spot (outcomeBand, filepanel.ts bandMark). */
export function bandNames(outcome: Pick<Outcome, 'item' | 'items' | 'text'>, text = outcome.text): { name: string; at: number }[] {
  // Item names are tokens in result text too, so "files" does not read as a word; quoted text (a commit's subject, say) is shown as written.
  const names = [...new Set([...(outcome.item ? [outcome.item] : []), ...(outcome.items ?? [])])].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return [];
  const quoted = (at: number) => {
    const open = text.lastIndexOf('“', at);
    return open >= 0 && text.indexOf('”', open) > at;
  };
  const pattern = new RegExp(`(?<![\\w-])(?:${names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w-])`, 'g');
  return [...text.matchAll(pattern)].filter(match => !quoted(match.index!)).map(match => ({ name: match[0], at: match.index! }));
}

/**
 * The last action's result as a band, when it offers something to do; a result that only tells is in the status bar. While a
 * table is on screen (useTableShown), its open copy choice hides an older result. On a list page it is drawn in the header only
 * (listResult); the pages that draw it in a band are the others. `cardResult`: a result said in the notices' card where the notice
 * acted on was (noticeLines), whatever the page shows; unmarked so the status bar says it too (app.ts paintStatusMessage), with no
 * ×, its actions only while it is the last result. Its words end without `<Profile> · changed` (words.ts drawnProfileLine).
 */
export function outcomeBand(cardResult?: Outcome, mark?: Map<string, { mark: HTMLElement }>): HTMLElement | null {
  const outcome = cardResult ?? state.outcome;
  if (!outcome || (!cardResult && !outcomeShown(outcome, useTableShown())) || saidInStatusBar(outcome)) return null;
  const text: (string | Node)[] = [];
  const hidden = outcome.profileLine && !drawnProfileLine(outcome.profileLine) && outcome.text.endsWith(outcome.profileLine) ? outcome.profileLine : '';
  const raw = hidden ? outcome.text.slice(0, -hidden.length).trimEnd() : outcome.text;
  const marked = new Set<string>();
  let cursor = 0;
  for (const hit of bandNames(outcome, raw)) {
    if (hit.at < cursor) continue;
    const end = hit.at + hit.name.length;
    const bold = h('strong.item-name', {}, hit.name);
    const glyph = !marked.has(hit.name) ? mark?.get(hit.name)?.mark : undefined;
    const punct = glyph ? /^[,.;:]/.exec(raw.slice(end))?.[0] ?? '' : '';
    text.push(raw.slice(cursor, hit.at), glyph ? h(`span.band-name-mark${/^[,.;]/.test(punct) ? '.mark-with-punct' : ''}`, {}, bold, glyph, punct) : bold);
    if (glyph) marked.add(hit.name);
    cursor = end + punct.length;
  }
  if (cursor < raw.length) text.push(raw.slice(cursor));
  // In the header its reasons are its problem lines (listResult); in a band, advice sits first, set apart, then each reason.
  const reasons = resultInHeader() ? [] : [
    ...staleMarketplaceNotes(outcome.stale ?? []).flatMap(note => [' ', h('span.band-reason.problem-advice', {}, note)]),
    ...(outcome.reasons ?? []).flatMap(reason => [' ', h('span.band-reason', {}, typeof reason === 'string' ? reason : [h('strong.item-name', {}, reason[0]), reason[1]])]),
  ];
  // Two buttons take their own line under the words in a narrow window (style.css), so the sentence is never squeezed.
  const act = outcome.choices ? choiceUndoAct(outcome.choices) : outcome.act;
  const actBtn = act ? button({
    variant: 'outline', size: 'small', label: act.label, id: act.id,
    disabled: act.whyOff?.() ?? acting(),
    attrs: {
      ...(act.title ? { title: act.title } : {}),
      ...(act.ends ? endsOnHover(act.title ?? act.label, act.ends.clicks) : {}),
    },
    onclick: (event: Event) => { event.stopPropagation(); act.run(); },
  }) : null;
  const historyLink = outcome.note && h('button.inline-link', {
    type: 'button', id: 'outcome-note-history', onclick: (event: Event) => { event.stopPropagation(); showPage('history'); },
  }, pageNames.history);
  return h(`div.band.band-done${outcome.next || (act && outcome.undo) ? '.band-two' : ''}`, { role: 'status', 'data-outcome': cardResult ? undefined : outcome.kind ?? '' }, outcome.warn ? icon('triangle-alert', 14, 'tone-warning') : icon('check', 14, 'tone-success'), h('span.band-text', {}, ...text,
    // The space before the note sits outside it, so a note kept whole on its line never carries the last word with it.
    outcome.note ? [' ', outcome.note === 'History' ? historyLink
      : h('span.tone-faint', {}, outcome.note.replace(/ History\.$/, ' '), historyLink, '.')] : null, reasons),
    outcome === state.outcome && h('span.band-actions', {},
      outcome.undo ? button({ variant: 'outline', size: 'small', label: outcome.undo.label, id: 'outcome-undo', disabled: acting(), onclick: (event: Event) => { event.stopPropagation(); void restoreEvent(outcome.undo!.id); } }) : null,
      actBtn,
      !act && !outcome.undo && outcome.history ? smallAction(outcome.refused ? pageNames.history : `Undo in ${pageNames.history}`, 'outcome-history', () => showPage('history')) : null,
      outcome.next ? button({ variant: 'outline', size: 'small', label: outcome.next.label, id: outcome.next.id, attrs: outcome.next.title ? { title: outcome.next.title } : undefined, onclick: (event: Event) => { event.stopPropagation(); outcome.next!.run(); } }) : null),
    cardResult ? null : closeButton(closeResult, { id: 'outcome-dismiss' }),
    outcome === state.outcome && !resultInHeader() && outcome.reloads ? reloadLines(reloadAdvice(outcome.reloads, toolWays()), outcome) : null);
}

/**
 * Sync off: what waits, and the two ways on. Shown on every managed page, since the switch covers all of them. One height whatever
 * it says (style.css .band-sync-off): one line, the count, then every name as far as the line goes, cut with "…"; the whole
 * sentence, every name in it, is its tooltip.
 */
function syncOffBand(t: Table): HTMLElement | null {
  if (!state.home || state.home.syncOn) return null;
  const waiting = rowsIn(t).filter(waitsForSync);
  const editedIn = (skill: ItemRow) => (skill.edited?.length ? `, edited in ${andList(skill.edited.map(tool => names[tool]))}` : '');
  const what = waiting.flatMap((skill, index) => [index ? ', ' : '', h('strong.item-name', {}, skill.name ?? skill.key), editedIn(skill)]);
  const text = h('span.band-text', {}, ...(waiting.length
    ? [`Automatic sync is off. ${waiting.length} ${waiting.length === 1 ? 'change' : 'changes'} waiting: `, ...what, '.']
    : ['Automatic sync is off. Edits and deletions in your tools will wait here.']));
  text.title = text.textContent!;
  return h('div.band.band-sync-off', { role: 'status' }, icon('circle-minus', 14, waiting.length ? 'tone-warning' : 'tone-muted'), text,
    waiting.length ? button({ variant: 'outline', size: 'small', label: 'Sync once', id: 'sync-now', disabled: acting(), attrs: { title: 'Copy the waiting change once; automatic sync stays off' }, onclick: () => void syncNow() }) : null,
    (() => { const on = smallAction('Turn sync on', 'sync-turn-on', () => void setSync(true)); on.title = 'Copy waiting changes now and keep syncing from here on'; return on; })());
}

/**
 * What the background passes copied where it was missing, every kind's items, and where (model.ts caughtUpNames): shown on
 * Harnesses' selected tool page with the view that brought it (the next read brings only what passes did since), until dismissed;
 * once dismissed, it comes back only for a different catch-up (other items, or other tools). Null when there is none, or once dismissed.
 */
export function caughtUpBand(home: HomeView): HTMLElement | null {
  const { items, tools } = caughtUpNames(home);
  const key = `caught-up:${items.join(',')}:${tools.join(',')}`;
  if (!items.length || state.dismissed.has(key)) return null;
  return h('div.band', { role: 'status' }, icon('check', 14, 'tone-success'),
    h('span.band-text', {}, `Caught up: copied ${items.length > 4 ? `${items.slice(0, 4).join(', ')} and ${items.length - 4} more` : andList(items)} to ${tools.length ? andList(tools.map(tool => names[tool])) : 'the tools that were missing them'}, because ${items.length === 1 ? 'it is' : 'they are'} on.`),
    closeButton(() => { state.dismissed.add(key); rerender(); }, { id: 'caught-up-dismiss' }));
}

/**
 * A kind's problems (what couldn't be read) but the reason of the stop a page says on its own line (`gate`), so it is said once:
 * the bands above a table say the kind's own stop (a library file that can't be read is both), the Overview the home's.
 */
export const problemsBesideStop = (problems: string[], gate: SyncGate) => problems.filter(problem => gate.state !== 'stopped' || problem !== gate.reason);

/** Formats a problem or unread-reason string with its recorded native path shortened inline (full path on hover) plus Show in folder. */
export function problemNodes(text: string, raw: string, fullPath?: string): (Node | string)[] {
  const at = fullPath ? text.indexOf(fullPath, Math.max(0, text.length - raw.length)) : -1;
  return fullPath && at >= 0
    ? [text.slice(0, at), h('span.mono', { title: fullPath }, shownPath(fullPath)), text.slice(at + fullPath.length), ' ', showInFolder(fullPath)]
    : fullPath ? [text, ' ', showInFolder(fullPath)] : [text];
}
/** One unreadable-file/folder warning band: shortens its recorded native path inline with a full-path tooltip and Show in folder. */
function problemBand(text: string, raw: string, fullPath?: string): HTMLElement {
  return h('div.band', { role: 'status' }, icon('triangle-alert', 14, 'tone-warning'), h('span.band-text', {}, ...problemNodes(text, raw, fullPath)));
}

/** The bands above a table, from its kind's view (listView). Its sync notices are the header's (headerNotices). */
function listBands(t: Table) {
  const home = state.home!, parts = kindParts(t), several = parts.length > 1, bands: HTMLElement[] = [];
  const walk = walkthroughBand(t.kinds, (kind, key, then) => copyQuestion(t, kind, key, then));
  // Resolve skills waits while the walkthrough asks about copies one by one.
  const resolve = !walk ? skillsResolveBand(t) : null;
  for (const band of [syncOffBand(t), walk, resolve]) if (band) bands.push(band);
  // What is the home's is said once, whatever the kinds listed.
  if (!home.sync.access.allowed) bands.push(h('div.band', { role: 'status' }, icon('eye', 14), h('span.band-text', {}, home.sync.access.reason)));
  // A record that stops every write (damaged, newer, another generation): the home's, or a kind's own (that kind's alone, led
  // by its kind where several are listed); said once, here, and not again among the problems.
  const stops = home.sync.gate.state === 'stopped' ? [home.sync.gate.reason] : saidByKind(parts.flatMap(part => (part.stop ? [[part.kind, part.stop] as [PageKind, string]] : [])), several);
  for (const stop of stops) bands.push(h('div.band.band-danger', { role: 'status' }, icon('circle-alert', 14), h('span.band-text', {}, stop)));
  const resume = resumeBand(t);
  if (resume) bands.push(resume);
  const rawProblems = parts.flatMap(part => part.problems.map(problem => [part.kind, problem] as [PageKind, string]));
  const pathOf = new Map<string, string>();
  for (const part of parts) for (const problem of part.problems) {
    const at = part.problemPaths?.[problem];
    if (at && !pathOf.has(problem)) pathOf.set(problem, at);
  }
  const uniqueRaw = [...new Set(rawProblems.map(([, problem]) => problem))];
  saidByKind(rawProblems, several).forEach((text, index) => {
    const raw = uniqueRaw[index] ?? text;
    bands.push(problemBand(text, raw, pathOf.get(raw)));
  });
  const unread = unreadBand(t);
  if (unread) bands.push(unread);
  return bands.length ? h('div.bands', {}, bands) : null;
}

/**
 * A list page's last result, for the header (renderer.ts resultHere): its band, then its problem lines (what its click could not
 * do, then its reasons: app.ts Outcome), or else, with none of its own, what a background pass could not do (any kind's), until
 * its × closes them or a read no longer has them (app.ts setHome): under a result, in a band of their own with their own ×.
 */
export function listResult(): HTMLElement[] {
  // The last results, the page's: on the Library every kind's, whatever the segment, as a run there is one (app.ts placeNow);
  // on a tool's tab its kind's. A line is led by its kind where the result is of several kinds (its lines', and a run's: app.ts
  // Outcome kinds), so two alike are told apart.
  const table = useTableShown(), kinds = !table ? (state.page === 'plugins' ? [...new Set((state.outcome?.rows ?? []).map(row => row.kind))] : []) : table.tool || !state.home ? table.kinds : heldKinds(state.home);
  const kept = kinds.flatMap(kind => (lastResult(kind)?.results ?? []).filter(keptBack).map(problem => ({ kind, problem })));
  const done = outcomeBand(), several = new Set([...kept.map(each => each.kind), ...(done ? state.outcome?.kinds ?? [] : [])]).size > 1;
  // The background's lines wait while a click's problem line is on show, and come back with the next read after it.
  const background = !table || kept.length || (done && state.outcome?.reasons?.length) ? [] : backgroundProblems();
  // A tool's refusal is said in parts (problemLines): its kind where several, the item's name, then its tool and what failed—
  // except a lone partial Off refusal (`namesShortfall`), whose item and tool line 1 already names. A removal Automatic sync keeps
  // trying is said as its own, so it never reads as a click's result come back.
  const singleOff = !!done && !!state.outcome?.namesShortfall && !background.length && kept.length === 1 && !(state.outcome.reasons?.length) && state.outcome.items?.length === 1;
  const refusal = (problem: DestinationResult, kind?: PageKind): Child[] => [several && kind ? `${kindNouns[kind].title}: ` : '', h('strong.item-name', {}, problem.item), `${problem.harness ? ` (${names[problem.harness]})` : ''}: ${problem.message}`];
  const said = ({ problem, retried }: (typeof background)[number]): Child[] => (retried
    ? [`Automatic sync still couldn’t remove ${names[problem.harness!]}’s copy of `, h('strong.item-name', {}, problem.item), '. Central Knot will try again.'] : refusal(problem));
  // The click's own lines (what it could not do, then its reasons), and the background's, which show only where it has none.
  const own: (Child[] | string)[] = [...kept.map(({ kind, problem }) => (singleOff ? problem.message : refusal(problem, kind))),
    ...(done ? state.outcome?.reasons ?? [] : []).map(reason => (typeof reason === 'string' ? reason : [h('strong.item-name', {}, reason[0]), reason[1]]))];
  const theirs = background.map(said);
  // Their × closes them; with no result above them, the click's result they belong to too.
  const close = () => { for (const { problem } of background) state.dismissed.add(problemKey(problem)); if (done) rerender(); else closeResult(); };
  const advice = done ? staleMarketplaceNotes(state.outcome?.stale ?? []) : [];
  const of = done ? state.outcome : kept.length ? lastResult(kept[0]!.kind) : background[0]?.problem;
  const whole = of !== undefined && state.shownWhole === of;
  const reloadsAdvice = done && state.outcome?.reloads ? reloadAdvice(state.outcome.reloads, toolWays()) : undefined;
  // Expanded, Show less sits in the pinned first line beside Undo and ×; folded with no problem line, Show all follows the sentence when cut.
  if (done && (whole || (!own.length && !theirs.length && !advice.length))) done.querySelector(whole ? '.band-actions' : '.band-text')!.after(wholeToggle(of, 0));
  // The click's own lines and advice in one band under its result (whose mark says any warning); with no result, its lines and ×.
  const warned = !!(done && state.outcome?.warn);
  const ownBand = own.length || advice.length ? h('div.band', { role: 'status' }, warned ? null : icon('triangle-alert', 14, 'tone-warning'),
    problemLines(own, of, advice, !whole && !theirs.length), !done && whole ? wholeToggle(of, 0) : null,
    done ? null : closeButton(() => closeResult(), { id: 'problems-dismiss' })) : null;
  // The background's lines are set apart, so they never read as a click's own: their mark and × in a band of their own, last.
  const theirBand = theirs.length ? h('div.band', { role: 'status', 'data-background': '' }, icon('triangle-alert', 14, 'tone-warning'),
    problemLines(theirs, of, [], !whole), !done && whole ? wholeToggle(of, 0) : null, closeButton(close, { id: 'problems-dismiss' })) : null;
  const reloads = reloadsAdvice ? reloadLines(reloadsAdvice, whole ? 'whole' : of!) : null;
  return [done, ownBand, reloads, theirBand].filter((band): band is HTMLElement => !!band);
}

/**
 * The sentence of an act that ended the profile in use or brought one into use (app.ts profileUseLine), for a line result's second
 * line, split back into the parts words.ts built it from (profileUseParts): long names give way while the words around them stay
 * whole (style.css .band-profile), its title the whole sentence. None for `<Profile> · changed` (words.ts drawnProfileLine).
 */
export function profileSpan(line: string | undefined): HTMLElement | null {
  const shown = drawnProfileLine(line);
  if (!shown) return null;
  const { lead, names: name, rest } = profileUseParts(shown) ?? { lead: '', names: shown, rest: '' };
  return h('span.band-profile', { title: shown }, lead ? h('span.band-profile-lead', {}, lead) : null, h('span.band-profile-name', {}, name), h('span.band-profile-rest', {}, rest));
}

/**
 * What the background passes could not do that still stands (types.ts SyncView caughtUp), dismissed or not: each failure; a
 * removal that failed, where the read names its kind (`of`), only while the item's row still owes it (its plan removes it from
 * that tool: a later pass may have done it, or the item is On or deleted since). `retried`: such a removal Automatic sync keeps
 * trying, said in its own words (listResult). Both `backgroundProblems` and `app.ts setHome` ask this one rule.
 */
export const standingBackgroundProblems = () => (state.home?.sync.caughtUp ?? [])
  .filter(entry => entry.outcome !== 'written' && entry.outcome !== 'removed')
  .flatMap(problem => {
    const removal = problem.removal && problem.outcome === 'failed' && problem.harness;
    if (!removal || !problem.of) return [{ problem, retried: false }];
    const owed = !!rowByKey(problem.of, itemKey(problem.item))?.plan?.remove.includes(problem.harness!);
    return owed ? [{ problem, retried: !!state.home?.syncOn }] : [];
  });

/** What the background passes could not do, as the header shows it (listResult): `standingBackgroundProblems` minus what its × closed. */
export const backgroundProblems = () => standingBackgroundProblems().filter(({ problem }) => !state.dismissed.has(problemKey(problem)));

/**
 * What went wrong, under a result in the header (renderer.ts resultHere): any `advice` first (set apart, shown folded too, and
 * not counted under Show all), then the first line wrapping whole on the header's second line and Show all; shown whole (`of`,
 * their result: app.ts state.shownWhole), every line whole. A line given in parts is what leads it, its item's name
 * (`.item-name`), then what happened to it (the last part).
 */
export function problemLines(lines: (Child | Child[])[], of: typeof state.shownWhole, advice: string[] = [], showToggle = true): HTMLElement {
  const whole = of !== undefined && state.shownWhole === of, shown = whole ? lines : lines.slice(0, 1);
  const text = (line: Child | Child[]) => h('span.problem-text', {}, Array.isArray(line) ? [...line.slice(0, -1).map(part => (typeof part === 'string' ? h('span', {}, part) : part)), h('span.problem-rest', {}, line.at(-1))] : line);
  return h(`span.band-text.band-lines${whole ? '.lines-whole' : ''}`, {},
    advice.map((note, at) => h('span.problem-line.problem-advice', {}, h('span.problem-text', {}, note), !shown.length && showToggle && at === advice.length - 1 ? wholeToggle(of, 0) : null)),
    shown.map((line, at) => h('span.problem-line', {}, text(line), showToggle && at === shown.length - 1 ? wholeToggle(of, lines.length) : null)));
}

/**
 * The one Show all of a result in the header, after the last thing it shows (the sentence, or a problem line): "Show all 3 reasons"
 * where `count` lines wait, else drawn only when the header cuts the lead sentence (renderer.ts, data-when-cut); Show less on the card.
 */
export function wholeToggle(of: typeof state.shownWhole, count: number): HTMLElement {
  const whole = of !== undefined && state.shownWhole === of, more = count > 1;
  return h('button.inline-link', { type: 'button', id: 'problems-show-all', 'aria-expanded': String(whole), 'data-when-cut': whole || more ? undefined : '', onclick: () => { state.shownWhole = whole ? undefined : of; rerender(); } },
    whole ? 'Show less' : `Show all${more ? ` ${count} reasons` : ''}`);
}

/** The kind Resume's empty pass goes through, whatever is on show: a held one whose own record can run, so a kind's stop isn't read as Resume's answer. */
const resumeKind = (t: Pick<Table, 'kinds'>) => (state.home && heldKinds(state.home).find(kind => state.home![kind].gate.state !== 'stopped')) || t.kinds[0]!;
/** The record is intact but this app has no memory of it: Resume carries on from it (any switch does too). */
export function resumeBand(t: Pick<Table, 'kinds'>): HTMLElement | null {
  const gate = state.home?.sync.gate;
  if (gate?.state !== 'needs-resume') return null;
  return h('div.band', { role: 'status' }, icon('circle-alert', 14), h('span.band-text', {}, gate.reason),
    // Resume carries on from the home's record: the home's gate.
    button({ variant: 'outline', size: 'small', label: 'Resume', id: 'resume', disabled: writeOff(homeStops()), onclick: () => void applyClick({ kind: resumeKind(t), changes: [], items: [], rows: [], said: 'Resumed: sync carries on from the record as it is.' }) }));
}

/** The bands above a table: every item list reads its table's view (listView). */
const bands = (t: Table) => (state.home ? listBands(t) : null);

/** The home each view, and the kept notices, were last drawn for. */
const tableHomes: Partial<Record<keyof typeof views | 'notices', string>> = {};
/**
 * What a table keeps belongs to one home: opening another starts each view with no open row, no armed Delete and From at Anywhere, and every
 * kind's kept notices go at once, whatever kinds were on show (the pins and the last results go in app.ts accept).
 */
function forgetOtherHomes(t: Table, name: keyof typeof views) {
  const now = state.home?.home, was = tableHomes[name];
  if (tableHomes.notices !== now) {
    keptNotices.clear();
    foldedNotices.clear();
    clearNoticeFile();
    forgetResolveUi();
    tableHomes.notices = now;
  }
  if (now === was) return;
  tableHomes[name] = now;
  // A view's first table has no other home's to forget (a link may have opened its row before it was drawn).
  if (was !== undefined) Object.assign(t.view, { comparing: undefined, opening: 0, openFile: undefined, confirmDelete: undefined, from: 'anywhere', unusedCounted: false });
}

// ---------- See change: what an edit did, before Undo ----------
const changes = new Map<string, { before: string; after: string } | null>();
const openChanges = new Set<string>();

/** A quiet link that opens the edit's before and after under the notice or History row. A skill's only (`kind`): its store keeps SKILL.md. */
export function seeChangeLink(eventId: string, kind: PageKind | undefined, asLink = false) {
  if (!eventId || kind !== 'skills' || changes.get(eventId) === null) return null;
  const open = openChanges.has(eventId);
  return h(`button.${asLink ? 'btn.link.small' : 'text-action'}.see-change`, { type: 'button', id: `see-change-${eventId}`, 'aria-expanded': String(open), onclick: (event: Event) => {
    event.stopPropagation();
    if (open) { openChanges.delete(eventId); rerender(); return; }
    openChanges.add(eventId);
    if (changes.has(eventId)) { rerender(); return; }
    void window.centralKnot.eventChange(eventId).then(found => { changes.set(eventId, found ?? null); rerender(); });
  } }, open ? 'Hide change' : 'See change');
}

/** The edit as a small diff: added and removed lines, with unchanged runs folded. */
export function changePanel(eventId: string) {
  if (!openChanges.has(eventId)) return null;
  const found = changes.get(eventId);
  if (found === undefined) return h('p.change-panel.tone-faint', {}, 'Reading the change…');
  if (found === null) return h('p.change-panel.tone-faint', {}, 'The earlier version is no longer kept, so the change can’t be shown.');
  const diff = lineDiff(found.before, found.after);
  const added = diff.filter(line => line.kind === 'added').length, removed = diff.filter(line => line.kind === 'removed').length;
  const counts = [added ? `${added} ${added === 1 ? 'line' : 'lines'} added` : '', removed ? `${removed} ${removed === 1 ? 'line' : 'lines'} removed` : ''].filter(Boolean).join(', ') || 'no line changed';
  return h('div.change-panel', {}, h('p.change-caption', {}, `The edit: ${counts}. Undo puts the earlier version back in every tool it syncs to.`), h('pre.ins-diff', { id: `change-${eventId}`, tabindex: '0', 'aria-label': 'What the edit changed' }, folded(diff, false).map(line => line.kind === 'fold'
    ? h('span.ins-fold-static', {}, `… ${line.count} unchanged ${line.count === 1 ? 'line' : 'lines'}\n`)
    : h(`span.ins-line.ins-${line.kind}`, {}, h('span.ins-mark', { 'aria-hidden': 'true' }, line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''), h('span.ins-code', {}, `${line.text}\n`)))));
}

// ---------- Sync notices: kept by the list on screen, said in the window's header ----------
// What sync changed by itself (a pass's notice, types.ts SyncNotice) lives in the header, never above a list, so no notice arriving
// moves a row; renderer.ts resultHere places what headerNotices gives: the Notices control (noticesControl), filled while a notice
// is unseen, the newest notice in the header's two lines while no result has them, marked as it comes (noticeLine), and every
// notice in the card either opens (noticesCard), where an Undo or Turn it on says what it did in its notice's place (noticeLines).
// Newest is last to arrive (noticeArrived). A list keeps a notice until its ×, its Undo, a later save's of its item (supersedes) or,
// the card closed, any newer one folds it into History (toldNotices); it is seen once drawn in the lines or the card (noticeUnseen),
// and until then it lives across reads in app.ts keepUnshown.

/** A notice as a table shows it: the kind it is about (`of`), whether it was said while sync was off (`once`), and its place in the order of arrival (`arrived`: noticeArrived). */
type Told = SyncNotice & { of: PageKind; once?: boolean; arrived: number };
/** Notices stay until read: each read brings only what is new, so the page keeps earlier ones until × or Undo, a newer one folds them, or another home. */
const keptNotices = new Map<PageKind, Map<string, Told>>();
/** Notices folded into History by a newer one: never shown again, though the read still lists them. */
const foldedNotices = new Map<PageKind, Set<string>>();
const keptSync = new Map<PageKind, boolean>();
/**
 * Each notice's place in the order of arrival, given as the page receives it: the view that brings it taken (app.ts setHome), or
 * the answer of the pass a click ran (app.ts received). The newest is the last to arrive, whatever its kind or the page open then.
 */
const arrivals = new Map<string, number>();
export const noticeArrived = (id: string) => { if (!arrivals.has(id)) arrivals.set(id, arrivals.size); return arrivals.get(id)!; };
/**
 * Whether `newer` tells of a later save of the item `older` tells of a save of (an edit, competing edits or a deletion by hand,
 * types.ts ItemNotice), later by the order they arrived in, and takes its place: one active notice per item's saves, so an Undo
 * undoes its own, every save in History. A plugin's notice of an item (its own now, or dropped) stays beside it.
 */
export const supersedes = (newer: SyncNotice, older: SyncNotice) => 'winner' in newer && 'winner' in older && newer.key === older.key && noticeArrived(newer.history) > noticeArrived(older.history);
/** One kind's notices, kept or folded as the header shows them; `cardOpen`, the card is open on them. */
function toldNotices(kind: PageKind, cardOpen: boolean): Told[] {
  if (!state.home) return [];
  // What the kind's view says sync did, and what its last click's result does.
  const fresh = [...state.home[kind].notices, ...(lastResult(kind)?.notices ?? [])];
  let kept = keptNotices.get(kind);
  if (!kept) keptNotices.set(kind, kept = new Map());
  let folded = foldedNotices.get(kind);
  if (!folded) foldedNotices.set(kind, folded = new Set());
  const keyOf = (notice: SyncNotice) => notice.history, retire = (key: string) => { folded!.add(key); kept!.delete(key); };
  // A newer event folds what was said before into History, where it stays with its Undo: notices never pile up. While the card is
  // open, nothing is taken from what it shows but a notice a newer one supersedes. A click's result folds none (it is said in the
  // header's lines), so a notice never goes at a click. Turning sync on or off retires the ones it no longer lists.
  const news = fresh.filter(notice => !kept!.has(keyOf(notice)) && !folded!.has(keyOf(notice)));
  if (news.length && !cardOpen) for (const key of [...kept.keys()]) retire(key);
  if (keptSync.get(kind) !== state.home.syncOn) for (const key of [...kept.keys()]) if (!fresh.some(notice => keyOf(notice) === key)) kept.delete(key);
  keptSync.set(kind, state.home.syncOn);
  // The wording is fixed when the notice first shows: a Sync once stays "Synced once" after sync is turned on.
  for (const notice of news) {
    // Of two saves of one item, the later to arrive is the one kept, whichever the list meets first.
    if ([...kept.values()].some(told => supersedes(told, notice))) { folded.add(keyOf(notice)); continue; }
    for (const [key, told] of kept) if (supersedes(notice, told)) retire(key);
    kept.set(keyOf(notice), { ...notice, of: kind, once: !state.home.syncOn, arrived: noticeArrived(keyOf(notice)) });
  }
  for (const key of [...kept.keys()]) if (state.dismissed.has(key)) kept.delete(key);
  return [...kept.values()];
}

/**
 * Seen, the one rule: a notice is seen once its sentence is drawn in the header's lines, cut or not, or in the opened card, while the
 * window has the focus, so he can see it (markSeen; renderer.ts draws again when it gets the focus), and one dismissed, undone or
 * folded into History by a newer one is no longer unseen. Asked by the sidebar's dot and the kind switch's (unseenNotices), the
 * Notices control's mark, app.ts keepUnshown and the "Sync changed" message (app.ts paintStatusMessage).
 */
export const noticeUnseen = (id: string) => !state.dismissed.has(id) && !state.seenNotices.has(id) && ![...foldedNotices.values()].some(folded => folded.has(id));
/** A notice drawn: seen now, and when (the arrival's clock: noticeLine), if the window has the focus; a hidden window has none. */
const markSeen = (id: string) => { if (document.hasFocus() && !state.seenNotices.has(id)) state.seenNotices.set(id, Date.now()); };
/** A kind's automatic changes not yet seen (noticeUnseen). */
export const unseenNotices = (kind: PageKind) => (state.home?.[kind].notices ?? []).filter(notice => noticeUnseen(notice.history));
/** Whether the header keeps a notice for the open home, not dismissed or undone (app.ts readFound: no "Nothing changed" beside it). */
export const noticesKept = () => tableHomes.notices === state.home?.home && [...keptNotices.values()].some(kept => [...kept.keys()].some(key => !state.dismissed.has(key)));
/** Notices kept in the header cache across kinds, for restoreEvent to see multi-item taken-in notices already cached on Library. */
export const keptNoticeList = (): SyncNotice[] => (tableHomes.notices === state.home?.home ? [...keptNotices.values()].flatMap(kept => [...kept.values()]) : []);
/** The card open on a list (app.ts state.shownWhole): the list it was opened on (cardOf) and how many notices had arrived by then (`upTo`). */
type NoticesCard = { noticesOf: string; upTo: number };
/** The notices a table shows: each of its kinds', those dismissed aside, in the card's order (cardOrder). */
function visibleNotices(t: Table, card?: NoticesCard) {
  if (!state.home) return [];
  return t.kinds.flatMap(kind => toldNotices(kind, !!card)).filter(notice => !state.dismissed.has(notice.history)).sort(cardOrder(card));
}
/** Newest first; with the card open (`card`), what arrived since it opened goes after what it showed, in the order it came, so nothing in it moves. */
const cardOrder = (card?: NoticesCard) => {
  const later = (notice: Told) => !!card && notice.arrived >= card.upTo;
  return (first: Told, second: Told) => Number(later(first)) - Number(later(second)) || (later(first) ? first.arrived - second.arrived : second.arrived - first.arrived);
};

/**
 * The table whose notices the header shows, where a list or its empty state is: the table on screen (useTableShown), over every
 * kind on a Library with nothing listed (as its empty state's bands are: emptyList); none on a tool's tab of a kind that tool
 * can't hold, nor with no tool managed.
 */
function noticesTable(): Table | undefined {
  const t = useTableShown(), home = state.home;
  if (!t || !home || noToolManaged() || (t.tool && !home[t.kinds[0]!].tools.some(tool => tool === t.tool))) return undefined;
  const every = overEveryKind(t);
  return every.kinds.some(kind => rowCount(home, kind)) || pluginsListed() ? t : every;
}

/** The kinds whose notices the header shows: the sidebar's dot leaves them to the Notices control (renderer.ts). */
export const noticeKindsShown = (): PageKind[] => noticesTable()?.kinds ?? [];

/** The live row a single-item sync notice names, across all rows of its kind (never narrowed by Find, From or chips). */
const noticeRow = (notice: Pick<ItemNotice | PluginItemNotice, 'item'> & Pick<Told, 'of'>) =>
  rowsOf(notice.of).find(skill => skill.name === notice.item || skill.key === notice.item.toLowerCase());
/** Open file inside the Notices card (filepanel.ts FilePlace): bound to its open card (`noticeFileCard`), never touching a filtered table row. */
let noticeFileCard: NoticesCard | undefined;
function clearNoticeFile() {
  noticeFiles.view.openFile = undefined;
  noticeFileCard = undefined;
}
const noticeFiles: FilePlace = {
  view: {},
  named: true,
  opening: () => {
    const table = useTableShown();
    if (table?.view.openFile) table.view.openFile = undefined;
    const t = noticesTable();
    if (!t) return;
    const cur = (state.shownWhole as NoticesCard | undefined)?.noticesOf === cardOf(t) ? state.shownWhole as NoticesCard : undefined;
    noticeFileCard = cur ?? (state.shownWhole = { noticesOf: cardOf(t), upTo: arrivals.size });
  },
  reveal: () => requestAnimationFrame(() => document.querySelector('#notices-card .file-open-box')?.scrollIntoView({ block: 'nearest' })),
};

/**
 * The header's notices, for renderer.ts resultHere to place: the Notices control while the list keeps one, and in the header's two
 * lines either the card, while it is open, or the newest notice, while no result has them (`resultShown`). Drawn before the control,
 * whose mark asks what they left unseen. None where no list is drawn (noticesTable), or with no notice kept.
 */
export function headerNotices(resultShown: boolean): { lines?: HTMLElement; card: boolean; control: HTMLElement } | undefined {
  const t = noticesTable();
  const card = t && (state.shownWhole as NoticesCard | undefined)?.noticesOf === cardOf(t) ? state.shownWhole as NoticesCard : undefined;
  if (!card) actedOn = undefined;
  if (!card || noticeFileCard !== card) clearNoticeFile();
  const list = t ? visibleNotices(t, card) : [];
  if (!t || !list.length) {
    clearNoticeFile();
    return undefined;
  }
  noticeFiles.tool = t.tool;
  // The names two kinds share, which a notice's words name its kind beside (kindWord).
  t.shared = sharedNames(t);
  const open = () => { state.shownWhole = { noticesOf: cardOf(t), upTo: arrivals.size }; rerender(); };
  if (card && noticeFiles.view.openFile) {
    const occ = noticeFiles.view.openFile.occurrenceId;
    const shown = list.flatMap(notice => {
      if (occ !== `notice-${notice.history}`) return [];
      return (notice.kind === 'taken-in' ? notice.keys.map(key => rowByKey(notice.of, key)) : [noticeRow(notice)]).filter(row => !!row);
    });
    keepOpenFile(noticeFiles, shown);
  }
  const lines = card ? noticesCard(t, list, card) : resultShown ? undefined : noticeLine(t, list[0]!, open);
  return { lines, card: !!card, control: noticesControl(list, !!card, open) };
}
/**
 * The newest notice in the header's lines, a click on it opening the card (`open`). It comes on a stronger fill that settles into
 * the line's own (style.css .header-notice), its time counted from when it was seen (markSeen): a redraw carries it on, and one seen
 * 2.4 s before or more, here or in the card, is at rest.
 */
function noticeLine(t: Table, notice: Told, open: () => void) {
  const since = Date.now() - (state.seenNotices.get(notice.history) ?? Date.now());
  const line = h('div.header-notice', { title: 'Show every notice', onclick: open }, syncNotice(t, notice, false));
  line.style.animationDelay = `-${since}ms`;
  return line;
}
/**
 * Which view's notices the open card holds: its home, its table (a segment or a tool's tab) and, the Files view sharing the
 * Library's table, the skill shown there; so it opens on no other, and goes when that view is left, by Back too.
 */
const cardOf = (t: Table) => JSON.stringify([state.home?.home, tableId(t), state.libraryView === 'files' ? state.item : undefined]);

/** Notices: a button, as Refresh is, its count on a fill of its own, marked and filled (primary) while one is unseen; it opens the card (`open`) and closes it. */
function noticesControl(list: Told[], open: boolean, openCard: () => void) {
  const unseen = list.some(notice => noticeUnseen(notice.history));
  const control = button({ variant: unseen ? 'primary' : 'outline', label: 'Notices', id: 'notices', onclick: () => { if (!open) openCard(); else { state.shownWhole = undefined; rerender(); } },
    attrs: { 'aria-expanded': String(open), 'aria-label': `Notices: ${list.length}${unseen ? ', not all seen' : ''}`, title: `${plural(list.length, 'automatic change')}: ${list.flatMap(noticeNames).slice(0, 3).join(', ')}` } });
  control.classList.add('notices-control');
  control.append(h('span.notices-count', {}, String(list.length)));
  if (unseen) control.append(h('span.notices-unseen'));
  return control;
}

/**
 * Every notice whole, each with its actions (See change, Undo or Turn it on, History, Turn sync on), under a top line with their
 * count, Dismiss all and the card's ×: the card hanging from the header that Notices or the notice in the lines opens, as tall as
 * its notices up to the window's height less 120px, past which they scroll in it (style.css .notices-card); it grows with an arrival
 * rather than keep a height it opened at, which would hide the arrival in a small scrolling box. An action that stays
 * on this page leaves it open, its notice leaving the list once done, what it did said in its place (noticeLines); one that leaves
 * the page (History, a name's link) closes it, as do its ×, Escape and a press outside (renderer.ts foldResult). Empty, it goes.
 */
function noticesCard(t: Table, list: Told[], card: NoticesCard) {
  const close = closeButton(() => { state.shownWhole = undefined; document.getElementById('notices')?.focus({ preventScroll: true }); rerender(); }, { id: 'notices-close', label: 'Close the notices', title: 'Close' });
  return h('div.notices-card.result-whole', { id: 'notices-card', role: 'region', 'aria-label': 'Notices' },
    h('div.notices-head', {}, h('span.notices-title', {}, plural(list.length, 'notice')), dismissNotices(list), close), h('div.sync-notice-lines', {}, noticeLines(t, list, card)));
}

/**
 * A notice whose Undo or Turn it on was clicked in the open card: its place's height then, and, once another is acted on, the result
 * it was saying (`said`): its words alone from then on, the last result's actions being the last place's.
 */
type Acted = { notice: Told; height: number; said?: Outcome };
/** The notices acted on in the open card (`card`), in the order clicked: each keeps its place until the card closes (noticeLines). */
let actedOn: { card: NoticesCard; places: Acted[] } | undefined;
/** An Undo or Turn it on in the card: its notice's place is kept (actedOn), then its action runs (`run`: History's, app.ts restoreEvent). */
function actOn(event: Event, notice: Told, run = () => restoreEvent(notice.history)) {
  const card = state.shownWhole as NoticesCard;
  const height = (event.currentTarget as Element).closest('.sync-notice')?.getBoundingClientRect().height ?? 0;
  const places = (actedOn?.card === card ? actedOn.places : []).filter(place => place.notice.history !== notice.history);
  const last = places.at(-1);
  if (last) last.said ??= state.outcome;
  actedOn = { card, places: [...places, { notice, height }] };
  void run();
}
/**
 * The card's notices, each whole, each acted on (actedOn) keeping its place, at least as tall as it was: a done one's result there
 * (outcomeBand); a refused one, still listed, saying why in its own words with its actions for another try (syncNotice); one still
 * acting, its notice, or the place empty once its notice has gone. app.ts busy lets the result on show go as an action starts:
 * one on show is the last action's or a later one's.
 */
function noticeLines(t: Table, list: Told[], card: NoticesCard) {
  const places = actedOn?.card === card ? actedOn.places : [], last = places.at(-1);
  const listed = (notice: Told) => list.some(each => each.history === notice.history);
  const gone = places.map(place => place.notice).filter(notice => !listed(notice));
  const ordered = [...list, ...gone].sort(cardOrder(card));
  const dismissIds = ordered.filter(listed).map(notice => `notice-dismiss-${notice.history}`);
  const nextDismiss = (id: string) => { const at = dismissIds.indexOf(id); return at >= 0 ? dismissIds[at + 1] ?? dismissIds[at - 1] : undefined; };
  return ordered.map(notice => {
    const place = places.find(each => each.notice.history === notice.history), said = place && (place === last ? state.outcome : place.said);
    if (!place) return syncNotice(t, notice, true, undefined, nextDismiss);
    const drawn = listed(notice) ? syncNotice(t, notice, true, said, nextDismiss) : h('div.notice-done', {}, said && outcomeBand(said));
    drawn.style.minHeight = `${place.height}px`;
    return drawn;
  });
}

/** A notice's kind, by its mark, where the table lists several kinds (the Library on All). */
const noticeKind = (t: Table, notice: SyncNotice & Pick<Told, 'of'>) => (t.kinds.length > 1 ? [kindMark(t, notice.of), noticeNames(notice).map(name => kindWord(t, notice.of, name)).find(Boolean) ?? null] : null);

/** Notices stay until read; a quiet × clears them. */
// Each notice has its own ×; with three or more, one more control dismisses them all.
const dismissNotices = (list: SyncNotice[]) => list.length < 3 ? null : smallAction('Dismiss all', 'notices-dismiss', () => { for (const notice of list) state.dismissed.add(notice.history); rerender(); });

/** When Central Knot first showed each notice, so a notice left up says how old it is. */
const firstShown = new Map<string, number>();
/** A row flashes on its first draw after it was asked for (app.ts flashRequests), once, unless the ask lapsed; later redraws leave it calm. */
const takeFlash = (id: string) => {
  const until = flashRequests.get(id); if (until === undefined) return false; flashRequests.delete(id); return Date.now() < until;
};
const age = (key: string) => {
  if (!firstShown.has(key)) firstShown.set(key, Date.now());
  const minutes = Math.floor((Date.now() - firstShown.get(key)!) / 60_000);
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
};

type NoticeLook = [IconName, string, string, HTMLElement | null];

/** A library item's notice (libraryrow.ts noticeWords), with its button (`act`): Undo, or Turn it on after a copy deleted by hand turned it off. */
function libraryNotice(lib: LibraryPage, notice: ItemNotice | PluginItemNotice, undo: (title: string) => HTMLElement, act: (event: Event) => void): NoticeLook {
  const { text, action, help } = lib.say.noticeWords(notice);
  if (action === 'undo') return [notice.kind === 'conflict' ? 'diff' : 'check', notice.kind === 'conflict' ? 'tone-warning' : 'tone-success', text, undo(help)];
  if (!action) return ['link-2-off', 'tone-muted', text, null];
  const on = button({ variant: 'outline', size: 'small', label: turnIt(true), id: `notice-restore-${notice.history}`, onclick: act });
  on.title = help;
  return ['trash-2', 'tone-muted', text, on];
}

/** What leads a notice: in the card its own outcome mark; in the header's lines, the accent sync mark naming it as an automatic change. */
const noticeLead = (whole: boolean, glyph: IconName, tone: string) => (whole ? icon(glyph, 14, tone) : h('span.notice-source', { role: 'img', title: 'Automatic change', 'aria-label': 'Automatic change' }, icon('refresh-cw', 14)));
/** In the header's lines, where the card has a notice's actions: the chevron of the card the line opens. */
const opensCard = () => icon('chevron-down', 14, 'notice-opens');

/** Per-notice dismiss control: quiet Dismiss link inside `.notice-actions` in `#notices-card` (moving focus on dismiss), bare × on collapsed header lines. */
function noticeDismiss(notice: Told, whole: boolean, label: string, nextDismiss?: (id: string) => string | undefined) {
  const id = `notice-dismiss-${notice.history}`;
  if (!whole) {
    return closeButton(event => { event.stopPropagation(); state.dismissed.add(notice.history); rerender(); }, { id, label, title: 'Dismiss', look: '.notice-dismiss' });
  }
  const link = smallAction('Dismiss', id, () => {
    const next = nextDismiss?.(id);
    state.dismissed.add(notice.history);
    rerender();
    for (const candidate of [next, 'notices-close', 'header-refresh', 'find', 'nav-library']) {
      const target = candidate ? document.getElementById(candidate) : null;
      if (!target || target.hasAttribute('disabled') || (target as HTMLButtonElement).disabled) continue;
      target.focus({ preventScroll: true });
      if (document.activeElement === target) break;
    }
  });
  link.setAttribute('aria-label', label);
  link.title = 'Dismiss';
  return link;
}

/**
 * A notice's sentence with its Dismiss (or × in the collapsed header line), drawn and so seen; `whole` (the card) adds its actions, its name's link to its row and See change's
 * panel. `refused`: its action's refusal, said by its mark and words in its sentence's place, its actions there for another try.
 */
function syncNotice(t: Table, notice: Told, whole: boolean, refused?: Outcome, nextDismiss?: (id: string) => string | undefined) {
  if (notice.kind === 'taken-in') return takenInNotice(t, notice, whole, refused, nextDismiss);
  // Undo is the one action here that writes files: a small outlined button, apart from the quieter links. It says "Undo", as
  // every strip's result does; its tooltip says where.
  const act = (event: Event) => actOn(event, notice);
  const undo = (title: string) => { const action = button({ variant: 'outline', size: 'small', label: 'Undo', id: `notice-undo-${notice.history}`, onclick: act }); action.title = title; action.setAttribute('aria-label', `Undo: ${title}`); return action; };
  const offNow = notice.once ?? (!!state.home && !state.home.syncOn);
  const look = libraryNotice(libraryPages[notice.of], notice, undo, act), action = look[3];
  const [glyph, tone, text] = refused ? ['triangle-alert', 'tone-warning', refused.text] as const : look;
  // The item's name opens its row here, so "what changed" is one click from the change itself.
  const told = noticeRow(notice);
  const noticeKey = notice.history;
  const occ = `notice-${noticeKey}`;
  markSeen(notice.history);
  // The rows a notice just told about show a brief highlight: on a draw in the next 3 s.
  if (told && !firstShown.has(noticeKey)) askFlash(idOf(told), Date.now() + 3000);
  // In the card the item's name opens its row: one click from "what changed" to the item, with no separate Details link.
  const name = whole && told && t.view.comparing !== idOf(told)
    ? h('button.item-name.notice-name', { type: 'button', id: `notice-open-${notice.history}`, title: `Show ${notice.item}’s details`, onclick: (event: Event) => { event.stopPropagation(); if (t.tool) reveal(t, told); else showRow(told.kind, told.key); } }, notice.item)
    : h('strong.item-name', {}, notice.item);
  const fileMark = told && notice.item && text.startsWith(notice.item) ? fileButton(noticeFiles, told, occ) : null;
  const rest = text.slice(notice.item.length);
  const punct = fileMark && rest.startsWith(':') ? ':' : '';
  const named = fileMark ? h('span.band-name-mark', {}, name, fileMark, punct) : name;
  const said = notice.item && text.startsWith(notice.item) ? [named, rest.slice(punct.length)] : [text];
  const fileOpen = whole && !!fileMark && !!told && noticeFiles.view.openFile?.id === idOf(told) && noticeFiles.view.openFile.occurrenceId === occ;
  // With sync off, a notice can only come from Sync now: say sync stays off, and offer to turn it on.
  const off = !!state.home && !state.home.syncOn;
  const history = !off ? smallAction(pageNames.history, `notice-history-${notice.history}`, () => showPage('history')) : null;
  const dismiss = noticeDismiss(notice, whole, `Dismiss this notice about ${notice.item}`, nextDismiss);
  const body = h('span.notice-text', {}, !refused && offNow && notice.kind !== 'deleted-by-hand' ? 'Synced once: ' : '', ...said.map(part => typeof part === 'string' && !/\.\s/.test(part) ? part.replace(/\.$/, '') : part), '', h('span.notice-age', {}, ` · ${age(notice.history)}`));
  const actions = whole ? h('span.notice-actions', {},
    notice.kind === 'edit' || notice.kind === 'conflict' ? seeChangeLink(notice.history, notice.of) : null,
    action, history, off ? smallAction('Turn sync on', `notice-sync-on-${notice.history}`, () => void setSync(true)) : null, dismiss) : null;
  return h(`p.sync-notice${fileOpen ? '.file-anchored' : ''}`, { 'data-kind': notice.kind }, noticeLead(whole, glyph, tone), noticeKind(t, notice),
    whole ? h('span.notice-body', {}, body, actions) : body,
    whole ? null : opensCard(),
    whole ? null : dismiss,
    whole && notice.history ? changePanel(notice.history) : null,
    fileOpen ? filePanel(noticeFiles, told!, noticeFiles.view.openFile!, true) : null);
}

/**
 * Add found items automatically's notice for one pass (types.ts TakenInNotice): in the header, how many it took in and where it
 * found them; in the notices card (`whole`), the names it still holds (historyactions.ts addedUndo), each with its file mark
 * (its panel under the notice), and its own Undo of those a batch Undo takes back once History is read (app.ts historyReadFor).
 * `refused`: what that Undo did while the notice stays (it left some), said under its words with its Restore (outcomeBand).
 */
function takenInNotice(t: Table, notice: Told & TakenInNotice, whole: boolean, refused?: Outcome, nextDismiss?: (id: string) => string | undefined) {
  const home = state.home, once = notice.once ?? (!!home && !home.syncOn), say = libraryPages[notice.of].say, occ = `notice-${notice.history}`;
  markSeen(notice.history);
  const offer = whole && home ? addedUndo(notice, state.history.data, entriesNow(home)) : undefined;
  const rows = offer?.named.map(each => rowByKey(notice.of, each.key)) ?? [];
  const open = noticeFiles.view.openFile, opened = open?.occurrenceId === occ ? rows.find(row => row && idOf(row) === open.id) : undefined;
  const undo = offer && historyReadFor(offer.named.map(each => each.id)) && offer.takes.size && !whyReadOnly(home!) ? button({ variant: 'outline', size: 'small', label: offer.label,
    id: `notice-undo-${notice.history}`, disabled: !!acting(), attrs: { title: offer.title }, onclick: (event: Event) => actOn(event, notice, () => undoAdded(notice.of, offer.takes)) }) : null;
  const text = offer ? namesMarked(say.takenInParts(offer.words), at => rows[at] && fileButton(noticeFiles, rows[at], occ), 'span.band-name-mark') : say.takenInWords(notice, { lead: false, names: false });
  const dismiss = noticeDismiss(notice, whole, 'Dismiss this notice about items added automatically', nextDismiss);
  const body = h('span.notice-text', {}, once ? 'Synced once: ' : '', text, h('span.notice-age', {}, ` · ${age(notice.history)}`));
  const actions = whole ? h('span.notice-actions', {}, undo, smallAction(pageNames.history, `notice-history-${notice.history}`, () => showPage('history')), dismiss) : null;
  return h(`p.sync-notice${opened ? '.file-anchored' : ''}`, { 'data-kind': notice.kind }, noticeLead(whole, 'plus', 'tone-success'), noticeKind(t, notice),
    whole ? h('span.notice-body', {}, body, actions) : body,
    whole ? null : opensCard(),
    whole ? null : dismiss,
    refused ? h('div.notice-done', {}, outcomeBand(refused)) : null,
    opened ? filePanel(noticeFiles, opened, open!, true) : null);
}

/**
 * Every way into a table starts here, and gives the table: the kinds it lists, its view, and the harness whose page it is on (none
 * on the Library), having dropped what belonged to another home. A chip with nothing left to show (this harness has nothing that
 * differs, say) goes back to none, so the table is never empty under a pressed chip; not for the Files view (`files`), which
 * shows no chip and gives the Library's back as it was. Asking again for the table on screen changes nothing.
 */
function tableOf(name: keyof typeof views, kinds: PageKind[], harness?: Tool, files = false): Table {
  // An armed Delete belongs to the visit it was clicked on: another page disarms it.
  if (state.visit !== tablesVisit) { for (const each of Object.values(views)) each.confirmDelete = undefined; tablesVisit = state.visit; }
  const asked = views[name].askedOrder;
  if (asked && ((asked.visit ??= state.visit) !== state.visit
    || asked.kind !== state.libraryKind
    || asked.home !== state.home?.home)) views[name].askedOrder = undefined;
  const t: Table = { kinds, tool: harness, view: views[name] };
  Object.assign(t, fileHooks(t));
  forgetOtherHomes(t, name);
  if (t.view.shownFor !== harness) startFresh(t.view, harness);
  if (files) return t;
  // A plugin with no row left, or a source removed: From is let go, at once (a chip waits while rows are pinned, below).
  if (!fromOffered(t.view.from)) t.view.from = 'anywhere';
  const pins = pinnedHere(t);
  // Not while rows are pinned under it: they stay listed (drawTable).
  if (!pins.rows.size) {
    const over = overEveryKind(t);
    if (t.view.filter === 'attention' && !copiesDifferChipShown(over)) t.view.filter = 'all';
    if (t.view.filter === 'unused' && (!reading(over) || !unusedCount(over.kinds))) t.view.filter = 'all';
    if (t.view.filter !== 'unused') t.view.unusedCounted = false;
  }
  // While nothing is open, armed or viewing a file, skip the reconcile (and drawnRows). While no home is read yet, or the
  // Library's Find answer is still out (matchesFind would only check name and description), wait for the read or answer.
  // Otherwise: a copy question doesn't outlive the visit, and an open row, an armed Delete (open or closed), or an open file
  // (with catalog hits) closes once the list drawn no longer holds it (Find on the Library or a tool's tab, a chip, From,
  // the kind switch, or an item gone). Covers emptyList too, and runs before the header reads comparing.
  const { view } = t;
  if (!state.home || (!view.comparing && !view.confirmDelete && !view.openFile)) return t;
  const answer = answerFor(t);
  // Wait while no usable Find answer is in hand and Find is still reading or ahead of the renderer's HomeView.
  if (searching(t) && !answer && (findAnswer.state === 'reading' || aheadOfHome(findAnswer.data))) return t;
  const { shown, plugins } = drawnRows(t, pins), drawn = [...shown, ...plugins];
  const holds = (id: string) => drawn.some(row => idOf(row) === id);
  if (view.comparing && view.openedOn !== state.visit && rowsIn(t).some(skill => idOf(skill) === view.comparing && isDiffering(skill))) { view.comparing = undefined; view.opening = 0; }
  const deferOpen = !!pendingOpen && holdsPending(pendingOpen, view) && searching(t);
  if (!deferOpen && pendingOpen?.view === view) pendingOpen = undefined;
  if (view.comparing && !deferOpen && !holds(view.comparing)) { view.comparing = undefined; view.opening = 0; }
  if (view.confirmDelete && !holds(view.confirmDelete)) view.confirmDelete = undefined;
  const walkAt = walkingAt();
  const walkIdNow = walkAt && t.kinds.includes(walkAt.kind) ? rowId(walkAt.kind, walkAt.key) : undefined;
  const walkRow = walkAt && view.openFile?.occurrenceId?.startsWith('walk-') ? rowByKey(walkAt.kind, walkAt.key) : undefined;
  // Reconcile any pinned file (an own-copy line mark or a copy-question card mark) against the live row before keepOpenFile runs.
  if (view.openFile?.pinned) {
    const occ = view.openFile.occurrenceId;
    if (occ?.startsWith('own-')) {
      const ownTool = occ.slice(4), owner = view.comparing === view.openFile.id ? shown.find(row => idOf(row) === view.openFile!.id) : undefined;
      const item = owner && inLibrary(itemOf(owner));
      if (!owner || isDiffering(owner) || !item || !toolsFor(t, owner.kind).includes(ownTool as Tool) || harnessIs(owner, item, ownTool) !== 'own-copy') view.openFile = undefined;
    } else {
      const surface = occ?.startsWith('walk-') ? 'walk' : 'card';
      const owner = surface === 'walk'
        ? (walkIdNow === view.openFile.id ? walkRow : undefined)
        : occ?.startsWith('card-') && view.comparing === view.openFile.id && walkIdNow !== view.openFile.id
          ? shown.find(row => idOf(row) === view.openFile!.id) : undefined;
      if (!owner || !isDiffering(owner) || !copyGroups(t, owner).some(([tool]) => occ === `${surface}-${tool}`)) view.openFile = undefined;
    }
  }
  const inPlugins = searching(t) ? catalogHits(t) : undefined;
  if (view.openFile) keepOpenFile(t, [...drawn, ...shownCatalog(t, inPlugins), ...(walkRow ? [walkRow] : [])]);
  return t;
}
/** The segment, visit and home the Library was last drawn for (useLibrary), so another starts its list afresh. */
let drawnLibrary: { segment: PageKind | 'all'; visit: number; home?: string } | undefined;
/**
 * The Library's table: its segment's kinds. Another segment than the one drawn last starts its list afresh: at its top (its
 * table's id names the segment: tableId), its pins let go (its list's name names its kinds: listNow), and its armed Delete
 * disarmed (tableOf closes an opened row it no longer lists). Its open mark key (`legendOpen`) is forgotten on another visit,
 * another home or another segment (in addition to `startFresh` via `openKind`), without touching a tool tab's view. Its open
 * Filter panel (`filterOpen`) and held Copies differ slot (`differRoom`) are forgotten on another visit or another home (in
 * addition to `startFresh` via `openKind`; an outside press closes Filter directly). Find, the chip and From stay (a chip is
 * offered over every kind: overEveryKind).
 */
function useLibrary(): Table {
  const view = views.library, now = { segment: segment(), visit: state.visit, home: state.home?.home };
  if (drawnLibrary && drawnLibrary.segment !== now.segment) view.confirmDelete = undefined;
  if (drawnLibrary && (drawnLibrary.segment !== now.segment || drawnLibrary.visit !== now.visit || drawnLibrary.home !== now.home)) view.legendOpen = false;
  if (drawnLibrary && (drawnLibrary.visit !== now.visit || drawnLibrary.home !== now.home)) {
    view.filterOpen = false;
    view.differRoom = 0;
  }
  drawnLibrary = now;
  return tableOf('library', segmentKinds());
}
/** A tool's tab of one kind under Harnesses: that kind alone, with that tool first, in the kind's own view. */
const useTab = (kind: PageKind, tool: Tool) => tableOf(kind, [kind], tool);
/** The Library's Files view: a list of the skills beside one skill's files, in the Library's view, which it gives back as it was (backFromFiles). */
const useFiles = () => tableOf('library', ['skills'], undefined, true);
/**
 * The id of a table's list: the Library's names its segment, a tab's its kind and tool. A redraw keeps a list's scroll place by its
 * id (renderer.ts), so another segment or tab opens at its own top.
 */
const tableId = (t: Table) => (t.tool ? `table-${t.kinds[0]}-${t.tool}` : `table-library-${segment()}`);

/**
 * The table on screen, worked out from the page (the Library or its Files view, or a tool's tab of a kind under Harnesses), with
 * its resets (an armed Delete disarmed on another visit, a table started fresh for another page or home, a chip with nothing left
 * let go). Where the header shows the result (listResult, outcomeBand), it asks first, so the resets come before anything is
 * drawn; where it doesn't (a home another build holds: renderer.ts resultHere), a reading as it lands (holdOrder) can be the first
 * to ask, and the resets come then rather than at the table's next draw. Asked again for the table already drawn, nothing changes.
 */
const useTableShown = (): Table | undefined => {
  if (state.page === 'library') return state.libraryView === 'files' ? useFiles() : useLibrary();
  const kind = harnessKindShown();
  return kind && state.harness ? useTab(kind, state.harness) : undefined;
};

/** Whether a row's key (a plugin's own row: its name) or its description holds Find's text whole: a tool's tab's Find, and the Library's until main has answered it (matchesFind). */
const holdsFindText = (t: Table, row: ItemRow | PluginRow) => {
  const needle = t.view.find.trim().toLowerCase();
  return !needle || (isPluginRow(row) ? row.name.toLowerCase() : row.key).includes(needle) || row.description.toLowerCase().includes(needle);
};

// ---------- The Library's Find, answered by word search (search.ts, in main) ----------

/**
 * An answer to the Library's Find (askFind): the text asked, the home main answered for, the Library's own rows found by row id,
 * best first, and apart from them the catalog's (searchdocs.ts catalogDocs: the hits with a `kind`, which only theirs have), best first.
 */
interface FindAnswer { text: string; home: string; readId?: number; hits: Map<string, SearchHit>; catalog: SearchHit[] }
/**
 * The answer in hand: the latest ask's (an older ask's answer is dropped, pagedata.ts), kept across reads and through a reply
 * that main has no index yet, until another is kept or another home is taken (findInHome). Used only while its text and home
 * are those on screen and its read is no newer than the home's (answerFor).
 */
const findAnswer = pageData<FindAnswer>();
/**
 * Kept while `findAnswer.data` is ahead of `state.home.readId` (answerFor): set when an answer ahead of the home replaces one
 * that is not (askFind), kept through later answers that are also ahead, and let go when an answer that is not ahead is kept or another home is taken (findInHome).
 */
let priorAnswer: FindAnswer | undefined;
/** Whether a Find answer belongs to a newer HomeView readId than `state.home`. */
const aheadOfHome = (answer?: FindAnswer) => answer?.readId !== undefined && state.home?.readId !== undefined && answer.readId > state.home.readId;
/** Two answers alike: the same text and home, and the same rows in the same order, with the same excerpts. */
const sameAnswer = (one?: FindAnswer, other?: FindAnswer) => !!one && !!other && JSON.stringify([one.text, one.home, [...one.hits.values()], one.catalog]) === JSON.stringify([other.text, other.home, [...other.hits.values()], other.catalog]);
/**
 * Asks main for the Library's Find text (preload.ts search), answered at once from the index last published, with excerpts for
 * the group's rows revealed (search.ts drawnAtOnce); it never causes a read of the home. What came of it: 'dropped' (a newer ask is on its way); 'same' (the answer in hand again, or no index again);
 * or 'new': another answer kept, which a hold in force follows (followHold), or no index (an answer in hand for this text and
 * home is still used, else holdsFindText).
 */
async function askFind(text: string): Promise<'dropped' | 'same' | 'new'> {
  const before = { data: findAnswer.data, noIndex: findAnswer.state === 'failed' };
  const read = await readPageData(findAnswer, async () => {
    const answer = await window.centralKnot.search(text, views.library.revealed);
    return answer.ready ? { text, home: answer.home, readId: answer.readId, hits: new Map(answer.rows.filter(hit => !hit.kind).map(hit => [hit.id, hit])), catalog: answer.rows.filter(hit => hit.kind) } : null;
  }, next => { if (!aheadOfHome(next)) priorAnswer = undefined; else if (findAnswer.data && !aheadOfHome(findAnswer.data)) priorAnswer = findAnswer.data; });
  if (read === 'dropped') return 'dropped';
  if (read === 'ready' ? sameAnswer(before.data, findAnswer.data) : before.noIndex) return 'same';
  if (read === 'ready' && !aheadOfHome(findAnswer.data)) followHold();
  return 'new';
}
/** The Library's Find asked again while it has text, wherever the person is (or for more of the group's rows); the Library is drawn again only for another answer. */
function askAgain() {
  const text = views.library.find;
  if (!text.trim()) return;
  void askFind(text).then(came => {
    if (came === 'dropped') return;
    if (aheadOfHome(findAnswer.data)) return;
    const settled = settlePendingOpen();
    if (settled.status === 'moved') {
      if (state.page === 'library') applyOutcome(settled.completion);
      return;
    }
    if (settled.status === 'none' && (came !== 'new' || state.page !== 'library')) return;
    if (state.page !== 'library') return;
    const was = document.activeElement?.id;
    rerender();
    const active = document.activeElement;
    const lost = !active || active === document.body || (!!active.id && document.getElementById(active.id) !== active);
    if (was?.startsWith('catalog-install-') && lost) document.getElementById('find')?.focus({ preventScroll: true });
  });
}
// At each index main publishes (search.ts searchFollower, at every view), so the answer in hand is the newest on return.
window.centralKnot.onSearchPublished(askAgain);
/** Another home taken (app.ts accept): the answer in hand, prior answer, and an ask on its way, let go unless they are that home's already; asked again. */
export function findInHome(home: string) {
  if (findAnswer.data?.home !== home) resetPageData(findAnswer);
  if (priorAnswer?.home !== home) priorAnswer = undefined;
  askAgain();
}
/** Find given new text (typed, Escape, Clear Find, a link that lets it go, a view started afresh): an armed Delete disarms, the group's first rows only are drawn, and on the Library the rows held are let go. */
const newFind = (view: View, text: string) => { if (pendingOpen?.view === view) pendingOpen = undefined; Object.assign(view, { find: text, confirmDelete: undefined, revealed: MORE }); if (view === views.library) unpin(); };
/**
 * Find typed, or emptied (Escape in it, Clear Find under "Nothing matches"): the new list shows from its top (listFromTop) as it is
 * drawn. A tool's tab is drawn at once; the Library's list once main has answered (askFind), at once with Find empty. Until
 * the page is next drawn (a draw builds it anew), the list on screen is the text before's, where it was, and nothing below the
 * toolbar acts (inert): this ask draws it when it returns, from its top only while Find still holds its text, unless the text
 * has changed since, whose own ask then does (emptied, Find has drawn the whole list already, and he may have scrolled it).
 */
function findTyped(t: Table, text: string) {
  newFind(t.view, text);
  if (!searching(t)) { listFromTop(t); rerender(); return; }
  for (const before of document.querySelectorAll<HTMLElement>('.ov-page .toolbar ~ *, .ov-page .dock-main ~ *')) before.inert = true;
  void askFind(text).then(came => { const current = t.view.find === text; if (current) listFromTop(t); if (came !== 'dropped' || current) rerender(); });
}
/** The Library's list while its Find has text: one list of the rows Find finds (foundRows), under one heading, Sort at Best match. */
const searching = (t: Table) => !t.tool && !filesView(t) && !!t.view.find.trim();
/** The answer in hand for the Library's Find: matching text, home and readId <= state.home.readId, falling back to priorAnswer while findAnswer is ahead. */
const answerFor = (t: Table) => {
  if (!searching(t)) return undefined;
  const answer = aheadOfHome(findAnswer.data) ? priorAnswer : findAnswer.data;
  return answer?.text === t.view.find && answer.home === state.home?.home && !aheadOfHome(answer) ? answer : undefined;
};
/** The Library's own rows the answer in hand found (answerFor), by row id, best first. */
const hitsFor = (t: Table) => answerFor(t)?.hits;
/** Whether Find finds a row: in the answer in hand (hitsFor), else as holdsFindText says. */
const matchesFind = (t: Table, row: ItemRow | PluginRow) => { const hits = hitsFor(t); return hits ? hits.has(idOf(row)) : holdsFindText(t, row); };
/** Where Find found a row only in its file's text, that text around the match (search.ts around), else none. */
const excerptOf = (t: Table, row: ItemRow | PluginRow) => hitsFor(t)?.get(idOf(row))?.excerpt;
/** The order of the Library's list while its Find has text: the rows held first, as they were held (holdFound); then best first, or until there is an answer, by name. */
function foundOrder(t: Table, rows: (ItemRow | PluginRow)[], pins: Pinned<Role>) {
  const place = new Map<string, number>();
  for (const id of [...pins.rows.keys(), ...(hitsFor(t)?.keys() ?? [])]) if (!place.has(id)) place.set(id, place.size);
  const named = (row: ItemRow | PluginRow) => ({ key: nameOf(row).toLowerCase(), kind: kindOf(row) });
  return [...rows].sort((one, other) => (place.get(idOf(one)) ?? place.size) - (place.get(idOf(other)) ?? place.size) || byName(named(one), named(other)));
}
/** The Library's list while its Find has text, as drawTable draws it (drawnRows, in foundOrder): what holdFound holds and Put in order compares. */
const foundRows = (t: Table, pins: Pinned<Role>) => { const { shown, plugins } = drawnRows(t, pins); return foundOrder(t, [...shown, ...plugins], pins); };
/** One open-row predicate across usage cells and tags: open by its details or by its standalone file panel. */
const isOpenId = (view: View, id: string) => view.comparing === id || (view.openFile?.id === id && !view.openFile.occurrenceId);
/** While the Library's Find has text, a row switch click or a reading as it lands (holdOrder) holds every row drawn where it is (itemrow.ts pin). */
function holdFound(t: Table) {
  const pins = pinnedHere(t);
  for (const row of foundRows(t, pins)) pin(pins, idOf(row), 'results');
}
/** A hold in force follows each new answer (askFind): a row held that it no longer finds is let go for good, and a row it brings is held below, as drawn. */
function followHold() {
  const t = useTableShown(), hits = t && hitsFor(t), pins = t && pinnedHere(t);
  if (!t || !hits || !pins?.rows.size) return;
  for (const id of pins.rows.keys()) if (!hits.has(id)) pins.rows.delete(id);
  holdFound(t);
}

// ---------- Find's group "In plugins you don't have" (searchdocs.ts catalogDocs) ----------

/**
 * The group's hits for the Library's Find (the answer in hand: answerFor), best first, of the kinds the kind switch shows; none
 * under a chip, or under From but on Anywhere and Any plugin (a plugin not installed is no one's own, no named plugin's here and no
 * source's): then the group isn't drawn. None of them is a row of the Library's, so the kind switch, the chips, Results, pins and
 * Turn these off (listedRows) count and touch none.
 */
const catalogHits = (t: Table) => (t.view.filter === 'all' && ['anywhere', 'plugins'].includes(t.view.from) ? answerFor(t)?.catalog.filter(hit => t.kinds.includes(pageOfPart[hit.kind!])) ?? [] : undefined);
/** The catalog hits revealed and ready with item details (shared by catalogGroup and drawTable). */
const shownCatalog = (t: Table, hits?: SearchHit[], limit = t.view.revealed): CatalogTarget[] => (hits ? hits.slice(0, limit).filter(hit => hit.item).map(hit => ({ kind: 'catalog', hit })) : []);
/**
 * The group, after the Library's own results while Find has text: "Nothing in your Library matches" above it where nothing of
 * his does; its heading, with the count of its matches, how to get one, and how much is read (coverageLine), the heading shown
 * for that alone with no hit; its first `revealed` rows (catalogRow; after "Show 10 more", once main has sent their details);
 * "Show 10 more" while there are more.
 */
function catalogGroup(t: Table, hits: SearchHit[], { section = 'catalog', title = 'In plugins you don’t have', limit = t.view.revealed, left = Math.max(0, hits.length - limit), coverage = true, showNone = true } = {}) {
  const rows = shownCatalog(t, hits, limit), said = coverage ? coverageLine() : undefined;
  if (rows.length) wantView(state.home?.readId);
  const reading = said && said.map(part => sectionNote(true, part));
  const more = () => { t.view.revealed += MORE; rerender(); askAgain(); };
  return h('div', { role: 'rowgroup' },
    showNone && hits.length && answerFor(t)?.hits.size === 0 ? h('p.catalog-none', {}, 'Nothing in your Library matches') : null,
    hits.length || reading ? h('div.ov-section.catalog-head', { role: 'row', 'data-section': section }, h('div.ov-section-label', { role: 'cell' },
      h('strong', {}, title), h('span.ov-section-count', {}, plural(hits.length, 'match', 'matches')), reading)) : null,
    rows.flatMap(target => catalogRow(t, target)),
    left ? h('div.ov-more', { role: 'row' }, h('div', { role: 'cell' }, button({ variant: 'ghost', size: 'small', label: `Show ${Math.min(MORE, left)} more`, id: 'catalog-more', onclick: more }))) : null);
}
/**
 * What a Find hit's button says, from its plan (pluginstatus.ts catalogInstallPlan, whose hover says it tool by tool): its one
 * act, naming the plugin, and where, as the words before the plugin's name and after it ("Set up " and " in 6 tools"; catalogRow
 * puts the name between them and cuts a long name alone). In each tool the plan acts in, the click turns on a copy installed
 * there but off (`turnsOn`), installs the plugin where the tool takes plugins, or puts its items alone where it takes none: one
 * act for all says it, a mix says Set up. With no tool to act in, the plugin, already in a tool, is added to Central Knot.
 */
export function catalogInstallParts(plan: ReturnType<typeof catalogInstallState>, turnsOn: (tool: HarnessId) => boolean): [before: string, after: string] {
  if (!plan.canRun) return ['Install ', ''];
  if (!plan.targets.length) return ['Add ', ' to Central Knot'];
  const where = plan.targets.length > 1 ? `in ${plan.targets.length} tools` : `in ${toolNames[plan.targets[0]!]}`;
  const acts = new Set(plan.targets.map(tool => (turnsOn(tool) ? 'on' : takesPlugins(tool) ? 'install' : 'items')));
  return acts.size > 1 ? ['Set up ', ` ${where}`] : acts.has('on') ? ['Turn ', ` on ${where}`] : acts.has('install') ? ['Install ', ` ${where}`] : ['Put ', `’s items ${where}`];
}
/**
 * An item of the group: its kind's mark; its name, a link to its plugin's page in its marketplace (openPlugin; Back returns to
 * Find's text and the rows revealed, both kept in the view); its file mark; its plugin and marketplace; its text's excerpt or its
 * description; and, outside `.ov-name-fit`, one button naming the plugin that installs it directly with Undo
 * (pluginstate.ts installCatalogPlugin).
 */
function catalogRow(t: Table, target: CatalogTarget) {
  const { hit } = target, item = hit.item!, fileOpen = t.view.openFile?.id === hit.id && !t.view.openFile.occurrenceId;
  const goes = `Open the plugin ${item.plugin} from ${item.marketName} in ${pageNames.plugins}`;
  const link = h('button.inline-link.ov-name-text', { type: 'button', id: partId('name', hit.id), title: goes, 'aria-description': goes, onclick: () => openPlugin({ source: item.source, plugin: item.plugin }) }, item.name);
  const plan = catalogInstallState(item.source, item.plugin);
  const offWhy = acting() ?? (plan.canRun ? false : plan.reason);
  const disabled = typeof offWhy === 'string' ? (offWhy.includes(item.plugin) ? offWhy : `Install ${item.plugin}: ${offWhy}`) : offWhy;
  const entry = market.view?.marketplaces.find(each => each.source === item.source);
  const [before, after] = catalogInstallParts(plan, tool => !!entry && copyOff(entry, item.plugin, tool)), label = before + item.plugin + after;
  const install = button({
    variant: 'outline', size: 'micro', label, name: `${label}, from ${item.marketName}`,
    id: partId('catalog-install', hit.id), disabled,
    attrs: plan.canRun ? { title: plan.tip, 'aria-description': plan.tip } : {},
    onclick: (event: Event) => { event.stopPropagation(); void installCatalogPlugin(item.source, item.plugin); },
  });
  // A long plugin name gives way alone, with "…": the act and where stay whole (its whole is the button's name and hover).
  install.querySelector('.btn-label')?.replaceChildren(before, h('span.catalog-plugin', {}, item.plugin), after);
  return [
    h(`div.ov-row.ov-catalog-row${fileOpen ? '.ov-file-anchored' : ''}`, { role: 'row', 'data-key': hit.id },
      h('div.ov-name.ov-name-fit.ov-name-bare', { role: 'cell' },
        h('span.ov-name-main', {}, kindMark(t, pageOfPart[item.kind]), link, fileButton(t, target)),
        h('span.row-tag.row-part', { title: `In the plugin ${item.plugin}, in the marketplace ${item.marketName}` }, icon('puzzle', 12, 'tone-faint'), h('span.row-part-text', {}, `from ${item.plugin}`)),
        about(hit.excerpt, item.description)),
      h('div.ov-catalog-action', { role: 'cell' }, install),
      plan.canRun ? null : h('div.ov-catalog-scope', { role: 'cell' }, plan.reason)),
    fileOpen ? filePanel(t, target, t.view.openFile!, false, undefined, true) : null,
  ];
}
/** What main last said of the plugin text (plugintext.ts view): the reading's words on the group's heading (coverageWords), and whether an empty Library offers Find (pluginsListed). Asked once, then followed. */
let textNow: PluginTextView | undefined;
/** Settings and Find keep the true count but don't signal progress for a retry of dismissed issues alone. */
export const onlyDismissed = (text: PluginTextView) => !text.readingOther && !!text.failures?.length && text.failures.every(item => item.dismissed);
/**
 * How much is read while not every listed plugin is (more may show): "still reading" only while a run goes on (the view's
 * `reading`, as Settings says it: settingspage.ts textCoverage), else how many are read; or that reading is off; none once all are read.
 */
export const coverageWords = (text = textNow) => (!text?.of || (text.on && text.read >= text.of) ? undefined
  : !text.on ? `reading plugins is off, ${text.read} of ${text.of} read`
  : onlyDismissed(text) ? `${text.read} of ${plural(text.of, 'plugin')} read`
  : text.reading ? `still reading plugins, ${text.read} of ${text.of}: more may show` : `${text.read} of ${plural(text.of, 'plugin')} read: more may show`);
export const coverageTitle = (text = textNow) => {
  const active = text?.failures?.filter(item => !item.dismissed) ?? [];
  return active.slice(0, 3).map(item => `${item.sourceLabel} — ${item.operation}: ${item.reason}`).join('\n')
    + (active.length > 3 ? `\n+${active.length - 3} more in Settings` : '');
};
/** Those words (coverageWords) and the way to its switch on Settings: on the group's heading, or under "Nothing matches". */
function coverageLine() {
  const words = coverageWords(), tip = coverageTitle();
  const toSettings = () => { showPage('settings'); requestAnimationFrame(() => document.getElementById('setting-plugin-text')?.scrollIntoView({ block: 'center' })); };
  return words ? [h('span', { id: 'catalog-coverage', ...(tip ? { title: tip } : {}) }, words), h('button.inline-link', { type: 'button', id: 'catalog-settings', onclick: toSettings }, 'Settings')] as const : undefined;
}
/** Whether a listed marketplace has plugins to read: a Library with nothing yet then offers Find (pages.ts libraryPage). */
export const pluginsListed = () => !!textNow?.of;
/** A new count from main: the line's words change in place (no click is lost to a redraw); the page is drawn again where the line, or an empty Library's Find, comes or goes, and the list acts. */
function takeText(view: PluginTextView) {
  const before = { words: coverageWords(), listed: pluginsListed() };
  textNow = view;
  const line = document.getElementById('catalog-coverage'), words = coverageWords();
  if (line && words) { line.textContent = words; const tip = coverageTitle(view); if (tip) line.title = tip; else line.removeAttribute('title'); }
  // While a keystroke's answer is awaited, what is below the toolbar is inert (findTyped): that answer's draw brings the line.
  else if (state.page === 'library' && !document.querySelector('.ov-page [inert]') && (!!words !== !!before.words || pluginsListed() !== before.listed)) rerender();
}
window.centralKnot.onPluginTextChanged(takeText);
void window.centralKnot.pluginText().then(takeText, () => undefined);

/** Whether the chip that is on shows a row (none on shows every row; a plugin's own row only then). */
const chipShows = (t: Table, row: ItemRow | PluginRow) => { const { filter } = t.view; return filter === 'all' || (!isPluginRow(row) && (filter === 'unused' ? inUnusedChip(t, row) : needsChoice(t, row))); };
/** Whether From (fromHolds) and the chip show a row: with Find, what every list and count on a table goes by (listedRows). */
const picked = (t: Table, row: ItemRow | PluginRow) => chipShows(t, row) && fromHolds(t, row);
/** A plugin's own row is listed as From and the chip say, on a harness's page where that tool has it, and as Find says. */
const pluginListed = (t: Table, row: PluginRow) => picked(t, row) && (!t.tool || !!row.copies[t.tool as HarnessId]) && matchesFind(t, row);
/**
 * The rows Find, From and the chip leave on a table, a plugin's own among them: what the kind switch, the chips (filterBar), the
 * Library's one heading while its Find has text, and Turn these off count. drawTable draws them and the rows pinned there.
 */
const listedRows = (t: Table): (ItemRow | PluginRow)[] => [...rowsIn(t).filter(row => picked(t, row) && matchesFind(t, row)), ...plugged(t).rows.filter(row => pluginListed(t, row))];
/**
 * The rows a table draws: the person's that Find finds and From and the chip show, or that are pinned there (a row stays listed
 * under the chip after its own click took it out of what the chip shows), and a plugin's own as pluginListed says.
 */
const drawnRows = (t: Table, pins: Pinned<Role>) => ({
  shown: rowsIn(t).filter(skill => (picked(t, skill) || pins.rows.has(idOf(skill))) && matchesFind(t, skill)),
  plugins: plugged(t).rows.filter(row => pluginListed(t, row)),
});

/** Whether the Copies differ chip is drawn: something here differs. A Copies differ filter whose chip is gone falls back to none. */
const copiesDifferChipShown = (t: Table) => rowsIn(t).some(skill => needsChoice(t, skill));

/** The list a Files view was opened from: the Library's, or a tool's Skills tab (`tool`). */
let filesFrom: { tool?: HarnessId } = {};
/** Whether a Files skill row matches the Files view's Find query. */
const matchesListFind = (skill: ItemRow, query: string) => {
  const needle = query.trim().toLowerCase();
  return !needle || skill.key.includes(needle) || (skill.name ?? '').toLowerCase().includes(needle) || skill.description.toLowerCase().includes(needle);
};
/** Clears the Files Find filter when it hides the selected skill (Back from a filtered pick, or reopening the narrow list). */
function clearHiddenListFind(key: string | undefined) {
  if (!views.library.listFind || !key) return;
  const current = rowsIn(useFiles()).find(skill => skill.key === key);
  if (current && !matchesListFind(current, views.library.listFind)) views.library.listFind = '';
}
/** Saved reader scroll while narrow (< 880px) Files hides #detail-scroll under display: none, so places.ts offsetsNow keeps A's position across a visit to B. */
export const hiddenFilesReaderScroll = (): number | undefined =>
  (views.library.filesReaderScroll && document.getElementById('detail-scroll')?.offsetParent === null ? views.library.filesReaderScroll.top : undefined);
/**
 * A skill's files and contents: the Library's Files view, from wherever its details were opened. `placed`: by Back or Forward,
 * which put its list's scroll place back (places.ts), so the list is not moved to bring the skill into view (revealSelected), nor
 * by the first report of its size (listWatcher).
 */
export function openFiles(key: string, placed = false) {
  noteMove();
  filesOpening.key = '';
  filesFrom = { tool: state.page === 'harnesses' ? state.harness : undefined };
  clearHiddenListFind(key);
  if (placed) {
    revealed = key; listSize = '';
    if (views.library.filesReaderScroll?.key !== key) views.library.filesReaderScroll = undefined;
  } else {
    views.library.filesListOpen = false;
    views.library.filesReaderScroll = undefined;
  }
  if (state.page !== 'library') showPage('library');
  state.libraryView = 'files';
  state.item = key;
  rerender();
}
/** Opens the narrow (< 880px) Files skills list, preserves reader scroll, focuses Find synchronously, and reveals the selected row once laid out. */
export function openFilesList() {
  const detail = document.getElementById('detail-scroll');
  if (detail && detail.offsetParent !== null && state.item) {
    views.library.filesReaderScroll = { key: state.item, top: detail.scrollTop, left: detail.scrollLeft ?? 0 };
  }
  clearHiddenListFind(state.item);
  views.library.filesListOpen = true;
  rerender();
  document.getElementById('skills-find')?.focus({ preventScroll: true });
  requestAnimationFrame(() => { if (views.library.filesListOpen) revealSelected(); });
}
/** Closes the narrow (< 880px) Files skills list back to the reader, restores reader scroll, and returns focus to #files-list-toggle; false when not active. `force` skips the hidden-detail check (used by Show file). */
export function closeFilesList(force = false): boolean {
  if (!views.library.filesListOpen || (!force && document.getElementById('skill-detail')?.offsetParent !== null)) return false;
  const saved = views.library.filesReaderScroll;
  views.library.filesListOpen = false;
  views.library.filesReaderScroll = undefined;
  rerender();
  if (saved && saved.key === state.item) {
    const detail = document.getElementById('detail-scroll');
    if (detail) { detail.scrollTop = saved.top; detail.scrollLeft = saved.left; }
  }
  document.getElementById('files-list-toggle')?.focus({ preventScroll: true });
  return true;
}
/** The Files view's back button's words: where it leads, the Library or the tool whose Skills tab it was opened from. */
const backWords = () => (filesFrom.tool ? { label: names[filesFrom.tool], name: `Back to ${names[filesFrom.tool]}’s skills` } : { label: 'Library', name: 'Back to the Library' });
/**
 * Back from the Files view (its button, or Escape: renderer.ts): the list it was opened from as it was, its segment or tab, Find,
 * chip and open row; its scroll place too, where the person came from there, as a Back through the visits (app.ts noteMove).
 */
export function backFromFiles() {
  const { tool } = filesFrom;
  filesOpening.key = '';
  views.library.filesListOpen = false;
  noteMove('back');
  // Keep filesReaderScroll through the departure redraw's offsetsNow() snapshot so Forward restores reader scroll, then clear it.
  try {
    // Exception to harnesspage.ts goHarness (documented in places.ts): shares installed/managed validity, returning to a managed
    // tool's Skills tab without resetting its table so Find, filters and an open copy question survive Files Back.
    if (tool) {
      const home = state.home, present = !!home && harnessPresent(home, tool), isManaged = present && harnessManaged(home!, tool);
      state.harness = present ? tool : undefined;
      // Predict showPage's visit increment so tableOf's draw inside showPage keeps an opened differing row open.
      if (isManaged) { state.harnessTab = 'skills'; views.skills.openedOn = state.visit + (state.page === 'harnesses' ? 0 : 1); }
      showPage('harnesses', { keepTable: true });
    } else leaveFiles();
  } finally {
    views.library.filesReaderScroll = undefined;
  }
}

/**
 * A list with nothing to list (the Library, or a tool's tab of one kind): its empty state under the same bands as its table (stops,
 * problems, Resume, results), the Library's over every kind it holds, whatever the segment.
 */
export function emptyList(empty: HTMLElement, tab?: { kind: PageKind; tool: Tool }) {
  return h('div.page', {}, bands(tab ? useTab(tab.kind, tab.tool) : overEveryKind(useLibrary())), empty);
}

/**
 * The Library's list: every kind's rows, or its segment's, under one toolbar (the kind switch first) and one set of bands; under a
 * segment whose kind has none here, `none` of that kind (pages.ts kindEmpty).
 */
export const libraryTable = (none?: (kind: PageKind) => HTMLElement) => drawTable(useLibrary(), none);
/** A tool's tab of one kind under Harnesses: its own mark on each row (opened details keep every tool, this tool first), and the rows it doesn't have under their own heading. */
export const itemsTable = (which: PageKind, harness: Tool) => drawTable(useTab(which, harness));

/**
 * A table: its toolbar, bands and rows, under the headings On, Found, Only through a plugin, (on a tab) Not in it, and Off; on the
 * Library while its Find has text, under one (foundSection).
 */
function drawTable(t: Table, none?: (kind: PageKind) => HTMLElement) {
  const { view, tool } = t;
  Object.assign(t, { used: usedColumn(t), shared: sharedNames(t) });
  const all = rowsIn(t);
  const pins = pinnedHere(t);
  const { shown, plugins } = drawnRows(t, pins);
  const found = searching(t) ? foundOrder(t, [...shown, ...plugins], pins) : undefined;
  // After the Library's own, while Find has text: the items of plugins installed nowhere, unless the chip hides them (catalogHits).
  const inPlugins = found && catalogHits(t);
  const find = findInput({ id: 'find', label: 'Find', value: view.find, onInput: text => findTyped(t, text),
    onKeydown: event => {
      if (event.isComposing || !['Enter', 'ArrowDown'].includes(event.key)) return;
      const first = document.querySelector<HTMLButtonElement>('.matrix:not([inert]) .ov-row .ov-open .row-open');
      if (!first) return;
      event.preventDefault();
      if (event.key === 'Enter' && first.getAttribute('aria-expanded') !== 'true') first.click();
      document.getElementById(first.id)?.focus();
    } });
  const isOpen = (row: ItemRow | PluginRow) => idOf(row) === view.comparing;
  const open = docked() && view.comparing && !underRow(t, view.comparing) ? shown.find(isOpen) : undefined;
  const openRow = docked() && !open ? plugins.find(isOpen) : undefined;
  // Off goes last, under its own heading. Of the rest, the rows a harness's page is about (it has a copy) split into On and
  // Found; the others, only other tools have. A row pinned here (pinRow on a switch click, or holdOrder on a usage refresh)
  // stays under the heading it was under until Put in order, leaving the page, Refresh, a new Find, a filter or Sort change,
  // or Select's batch (app.ts pinnedRows). Under each, its rows in the chosen order (itemrow.ts inOrder), then the rows whose own heading it is.
  const under = (role: Role) => [inOrder(shown.filter(skill => placeIn(pins, idOf(skill), sectionOf(t, skill)) === role), chosenOrder(t), itemOf, usageIn(t), pins), shown.filter(skill => sectionOf(t, skill) === role)] as const;
  const on = under('on'), foundHere = under('found'), viaPlugin = under('plugins'), unread = under('unread'), away = under('away'), off = under('off');
  // Every row drawn, in its order on screen, but the catalog's (pinned rows the chip dropped too): what Select's mode lists (selection.ts).
  const rowsDrawn = found ?? [...on[0], ...foundHere[0], ...viaPlugin[0], ...plugins, ...unread[0], ...away[0], ...off[0]];
  if (!tool) listDrawn();
  t.selectable = !tool && selecting() ? rowsDrawn.map(selectId) : undefined;
  const unusedShown = view.filter === 'unused' ? listedRows(t).filter((row): row is ItemRow => !isPluginRow(row)) : [];
  const needle = found ? view.find.trim().normalize('NFC').toLowerCase() : '';
  const hasExactOwn = !!needle && !!found?.some(each => nameOf(each).normalize('NFC').toLowerCase() === needle || (!isPluginRow(each) && each.key.normalize('NFC').toLowerCase() === needle));
  const exactCatalog = inPlugins && found?.length && !hasExactOwn ? inPlugins.filter(hit => hit.item?.name.normalize('NFC').toLowerCase() === needle) : [];
  const restCatalog = exactCatalog.length ? inPlugins!.filter(hit => !exactCatalog.includes(hit)) : inPlugins;
  const sections = found
    ? exactCatalog.length
      ? [catalogGroup(t, exactCatalog, { coverage: restCatalog!.length === 0, showNone: false, left: restCatalog!.length === 0 ? Math.max(0, inPlugins!.length - view.revealed) : 0 }),
        foundSection(t, found),
        restCatalog!.length ? catalogGroup(t, restCatalog!, { section: 'catalog-more', title: 'More in plugins you don’t have', limit: Math.max(0, view.revealed - exactCatalog.length), left: Math.max(0, inPlugins!.length - view.revealed), showNone: false }) : null]
      : [foundSection(t, found), inPlugins && catalogGroup(t, inPlugins)]
    : [section(t, 'on', ...on), section(t, 'found', ...foundHere), pluginSection(t, plugins, viaPlugin[0]), tool ? section(t, 'unread', ...unread) : null, tool ? section(t, 'away', ...away) : null, section(t, 'off', ...off)];
  // Nothing listed: none of the segment's kind here (Find empty), or nothing Find, From and the chip leave, whatever the segment.
  const nothing = shown.length || plugins.length || inPlugins?.length ? null : !view.find.trim() && !all.length && !plugged(t).rows.length && none ? none(t.kinds[0]!)
    : emptyState('search-x', 'Nothing matches', [view.find.trim() ? `“${view.find.trim()}”` : '', view.filter !== 'all' ? `Only: ${chipNames[view.filter]}` : '',
      view.from !== 'anywhere' ? `From: ${chosenFrom(t).label}` : ''].filter(Boolean).join(' · '),
      view.find.trim() ? button({ variant: 'outline', size: 'small', label: 'Clear Find', id: 'find-clear', onclick: () => findTyped(t, '') }) : undefined);
  // With no hit at all, the group's line on the reading goes under those words, in view.
  const said = nothing && inPlugins && coverageLine();
  if (said) nothing!.append(h('p.catalog-coverage', {}, said[0], ' · ', said[1]));
  const legend = markLegend(t, tool ? shown : all, plugins);
  const findBox = h('div.find', {}, icon('search', 16, 'find-glyph'), find);
  const bar = tool
    ? h('div.toolbar.fit-bar', {}, findBox, filterBar(t), fromChoice(t), orderPutSlot(t), h('div.toolbar-end', {}, toolbarState(t), legend?.toggle ?? null))
    : h('div.toolbar.library-toolbar.fit-bar', {}, h('div.toolbar-lead', {}, kindSwitch(t), findBox),
      h('div.toolbar-group.toolbar-end', {}, toolbarState(t), orderPutSlot(t), filterBar(t), filterControl(t), orderChoice(t), selectControl(t)));
  const unused = view.filter === 'unused' ? unusedBand(t, unusedShown) : null;
  const foot = !tool ? h('div.legend-foot', {}, legend?.body ?? null, legend?.toggle ?? null, h('div.foot-usage', {}, usageControls(t))) : null;
  const table = [
    bar,
    tool ? legend?.body ?? null : null,
    t.selectable ? selectBar(t, rowsDrawn) : null,
    usageBand(t),
    unused ?? fromBand(t),
    bands(t),
    sectionJump(t, sections),
    // Its id keeps it where it was scrolled across a redraw (the dock's breakpoint crossed, say): tableId.
    h('div.scroll.matrix', { id: tableId(t) },
      // No column heads: each switch's name says the tool it acts in (on a tool's tab, that tool: tabSwitch).
      nothing ?? withToolCount(h('div.ov.ov-switched', { role: 'table', 'aria-label': `${tool ? nouns[t.kinds[0]!][1] : 'Items'} and where they are on` }, sections), columns(t).length)),
    foot];
  // An item's details hold its versions, and a file in a row's details' place is read at length: their dock takes a share of the
  // width that grows with the window (style.css .dock-wide).
  if (openRow) return h(`div.page.ov-page.docked${fileInDetails(view, view.comparing) ? '.dock-wide' : ''}`, {}, h('div.dock-main', {}, table), pluginDock(t, openRow));
  return open ? h('div.page.ov-page.docked.dock-wide', {}, h('div.dock-main', {}, table), itemDock(t, open))
    : h('div.page.ov-page', {}, table);
}

// ---------- Select: ticks, and a Delete of many (selection.ts) ----------

/**
 * Select, at the toolbar's end on the Library's list (not a tool's tab: a Delete of many takes items from every tool): it starts
 * Select's mode, and reads Done while the mode is on, which ends it. Its two words hold one width (style.css .band-stack) at
 * every window width, with no icon folding.
 */
function selectControl(t: Table) {
  if (t.tool || !state.home) return null;
  const on = !!t.selectable;
  const go = button({ variant: 'outline', size: 'small', label: on ? 'Done' : 'Select', id: 'library-select',
    onclick: () => { if (on) stopSelecting(); else startSelecting(); rerender(); } });
  go.querySelector('.btn-label')!.replaceChildren(h('span.band-stack', {}, h('span', {}, on ? 'Done' : 'Select'), h('span.band-unshown', {}, on ? 'Select' : 'Done')));
  return go;
}
/**
 * A drawn row as Select's mode knows it (selection.ts) and its tick's id: its row id, a plugin's own row's led by `plugin-`. A
 * plugin's row and one of his can share a kind and key (a server of his named `kit@local/search`, and the plugin kit@local's
 * server `search`), and are never one tick; no row id starts so (itemrow.ts rowId starts with a kind).
 */
const selectId = (row: ItemRow | PluginRow) => (isPluginRow(row) ? `plugin-${idOf(row)}` : idOf(row));
/** A tick, a row's or a heading's: a button with an id, so a click on it outlasts a redraw (dom.ts keepClicksAcrossRedraws), read as a checkbox. */
const tickButton = (id: string, checked: 'true' | 'mixed' | 'false', label: string, onclick: (event: MouseEvent) => void, title?: string) =>
  h('button.row-tick', { type: 'button', id, role: 'checkbox', 'aria-checked': checked, 'aria-label': label, title, onclick: (event: MouseEvent) => { event.stopPropagation(); onclick(event); } },
    icon(checked === 'true' ? 'square-check' : checked === 'mixed' ? 'square-minus' : 'square', 16));
/** A row's tick in Select's mode, in its switch's place and width: a click on it ticks the row, as a click on the row does (rowClick). */
const tickOf = (t: Table, row: ItemRow | PluginRow) => tickButton(partId('tick', selectId(row)), isTicked(selectId(row)) ? 'true' : 'false', nameOf(row), event => tick(t, row, event.shiftKey), 'Shift-click selects a run');
const tick = (t: Table, row: ItemRow | PluginRow, run: boolean) => { tickRow(selectId(row), t.selectable!, run); rerender(); };
/** A row's click: in Select's mode it ticks the row (with Shift, a run: selection.ts tickRow), else it opens or closes it. Its chevron always opens it (openButton). */
const rowClick = (t: Table, row: ItemRow | PluginRow) => (event: MouseEvent) => (t.selectable ? tick(t, row, event.shiftKey) : openRow(t, row));
/** A ticked row's look in Select's mode: its tick, and a tint stronger than a row's under the pointer (style.css .row-ticked). */
const tickedLook = (t: Table, row: ItemRow | PluginRow) => (t.selectable && isTicked(selectId(row)) ? '.row-ticked' : '');
/**
 * A heading's tick in Select's mode (`role` names it, `name` is its word), over the rows drawn under it (selection.ts
 * tickHeading); none out of the mode, nor over rows none of which passes cantDelete or cantTurn either way.
 */
function headingTick(t: Table, role: string, name: string, rows: (ItemRow | PluginRow)[]) {
  if (!t.selectable || !rows.some(row => !cantDelete(row) || !cantTurn(t, row, true) || !cantTurn(t, row, false))) return null;
  const ids = rows.map(selectId);
  return tickButton(`tick-heading-${role}`, headingState(ids), `Every row under ${name}`, () => { tickHeading(ids); rerender(); });
}

/**
 * Select's bar, after the toolbar and outside the list's scrolling box, while the mode is on: how many rows listed are ticked,
 * Turn on, Turn off, Delete… and how many of them can't be deleted; once Delete… is clicked, its question in the same place,
 * the focus on its Cancel. "N can't be deleted ›", beside Delete… and after the question, opens their names and reasons over the
 * rows (style.css .select-why). Turn on and Turn off act at once, showing their own count when they take fewer than are ticked.
 * From Select's click on, the bar holds the room of the question about every row listed, the longest it can ask here, drawn
 * unseen in the same place (style.css .band-stack): no tick and no question moves a row. `rows`: the rows listed, in their order on screen.
 */
function selectBar(t: Table, rows: (ItemRow | PluginRow)[]) {
  const base = rows.map(row => ({ row, id: selectId(row), name: nameSaid(t, kindOf(row), nameOf(row)) }));
  const listed: Listed[] = base.map(({ row, id, name }) => ({ id, name, cant: cantDelete(row) }));
  const turnOf = (on: boolean) => ofListed(base.map(({ row, id, name }) => ({ id, name, cant: cantTurn(t, row, on), already: alreadyAs(row, on) })));
  const { ticked, takes, leaves } = ofListed(listed);
  const toOn = turnOf(true);
  const toOff = turnOf(false);
  const days = state.historyDays ?? defaultHistoryDays;
  const takenOf = (list: Listed[]) => rows.filter((row): row is ItemRow => !isPluginRow(row) && list.some(each => each.id === selectId(row)));
  // Turn on's, Turn off's and Delete's clicks, built once: each button sends its own and forecasts an ended profile on hover/focus.
  const clicksOf = (list: Listed[], make: Parameters<typeof changeBy>[0]) => clicksByKind(takenOf(list), changeBy(make));
  const onClicks = clicksOf(toOn.takes, rowClicks.on), offClicks = clicksOf(toOff.takes, rowClicks.off), deleteClicks = clicksOf(takes, rowClicks.remove);
  const offDelete = acting() ?? !takes.length;
  const idIf = (shown: boolean, id: string) => (shown ? id : undefined);
  const why = (shown: boolean, count: number) => (count ? h('button.inline-link', { type: 'button', id: idIf(shown, 'select-why'), 'aria-expanded': String(whyShown()),
    onclick: () => { toggleWhy(); rerender(); } }, `${cantWords(count)} ›`) : null);
  // Delete…: the question in the bar's place, the focus on its Cancel.
  const askNow = () => {
    ask(listed);
    rerender();
    document.getElementById('select-cancel')?.focus();
  };
  const turnBtn = (on: boolean, group: ReturnType<typeof turnOf>, clicks: Click[]) => button({
    variant: 'outline', size: 'small', label: turnLabel(on, group.takes.length, ticked.length), id: on ? 'select-turn-on' : 'select-turn-off',
    disabled: acting() ?? !group.takes.length, attrs: endsOnHover('', () => clicks), onclick: () => turnTicked(on, clicks, group.already.length, group.leaves),
  });
  const counting = () => h('span.select-line', {}, h('span.select-text.select-count', {}, selectedWords(ticked.length)),
    turnBtn(true, toOn, onClicks), turnBtn(false, toOff, offClicks),
    button({ variant: 'outline', size: 'small', label: 'Delete…', id: 'select-delete', disabled: offDelete, onclick: askNow }), why(true, leaves.length));
  const question = (shown: boolean, deletes: number, cant: number) => {
    const forecast = shown ? h('span.visually-hidden', { id: 'select-delete-forecast' }) : null, base = infoCardId('select-delete-profiles-info');
    const now = button({
      variant: 'outline', size: 'small', label: `Delete ${deletes}`, id: idIf(shown, 'select-delete-now'), disabled: offDelete,
      attrs: shown ? { ...endsOnHover('', () => deleteClicks, { id: 'select-delete-forecast', node: forecast!, base }), 'aria-describedby': base } : undefined,
      onclick: () => deleteTicked(deleteClicks, leaves.length),
    });
    now.classList.add('delete-now');
    return h('span.select-line', shown ? { 'data-info-block': true } : {},
      h('span.select-text', {}, questionWords(deletes, days), cant ? [' ', why(shown, cant)] : null),
      shown ? infoMark('select-delete-profiles-info', 'deleted items in saved profiles', DELETED_PROFILES_NOTE) : h('span.info-wrap', { 'aria-hidden': 'true' }, h('span.info-mark', {})),
      forecast, button({ variant: 'ghost', size: 'small', label: 'Cancel', id: idIf(shown, 'select-cancel'), onclick: () => { cancelAsk(); rerender(); } }), now);
  };
  const room = question(false, listed.filter(row => !row.cant).length, listed.filter(row => row.cant).length);
  room.classList.add('band-unshown');
  return h('div.select-place', {}, h('div.selection-bar.band-stack', { id: 'select-bar', role: 'group', 'aria-label': 'Selected rows' }, askedNow(listed) ? question(true, takes.length, leaves.length) : counting(), room),
    whyShown() && leaves.length ? h('div.select-why', { id: 'select-why-list' }, whyLines(leaves).map(line => h('p', {}, line))) : null);
}
const DELETED_PROFILES_NOTE = 'Deleted items stay selected in saved profiles and are skipped until restored.';
/** Replaces the abbreviated success-name segment in Select bulk results with every successful name literally. */
const withAllNames = (names: string[], make: (names: string[]) => string) => make(names).replace(`: ${fewNames(names)}.`, () => `: ${andList(names)}.`);
/**
 * Delete N in the question: the clicks of the rows it counted (selectBar), each deleted as its own Delete would (rowClicks.remove), one click per kind with
 * one Undo (app.ts applyByKind), its result saying "deleted" and staying until closed. `left`: the ticked rows it leaves. The mode ends.
 */
function deleteTicked(clicks: Click[], left: number) {
  stopSelecting();
  void applyByKind(clicks, deleted => withAllNames(rowNames(deleted), names => deletedWords(names, rowNouns(deleted.map(row => row.kind)), left)),
    { now: 'deleted', withoutUndo: restoreWords });
}
/**
 * Turn on or Turn off in Select's bar: the clicks of the rows it takes (selectBar), each as its own switch would (rowClicks.on / rowClicks.off), one
 * click per kind with one Undo (app.ts applyByKind), its result naming rows not taken in `reasons` and staying until closed.
 * The mode ends.
 */
function turnTicked(on: boolean, clicks: Click[], already: number, leaves: Listed[]) {
  stopSelecting();
  const tools = state.home?.sync.managed ?? [];
  void applyByKind(clicks,
    (changed, stayed) => withAllNames(rowNames(changed), names => turnedWords(on, names, rowNouns(changed.map(row => row.kind)), on ? [] : stayed)),
    { now: on ? 'on' : 'off', reasons: whyLines(leaves), tail: turnTail(on, already, leaves.length),
      failedRow: (name, failed) => `${name}: ${on ? 'not' : 'still'} in ${toolsPhrase(failed, tools)}` });
}

// ---------- One switch per item ----------

const nameOf = (row: ItemRow | PluginRow) => row.name ?? row.key;

/**
 * A click on this page applied at once (an opened row's per-tool switch, Delete, Make current, a copy choice; Turn these off and
 * Select's batches are one per kind: applyByKind): `click` itself pins no row (row switches and an opened row's per-tool switches
 * call `pinRow` before acting), so Delete, Make current and copy choices let the row take its own heading at once.
 */
const click = (what: Click) => { void applyClick(what); };

/** A table's list, as the rows pinned on it are named (app.ts pinnedRows): the Skills Files view's list or the table, with its Sort, chip and From. */
const listNow = (t: Table) => [filesView(t) ? 'files' : 'table', t.kinds.join('+'), t.tool, chosenOrder(t), t.view.filter, t.view.from].join(' ');
/** The rows pinned on a table's list, each with the heading it is pinned under. */
const pinnedHere = (t: Table) => pinnedRows<Role>(listNow(t));
/** The table is the Library's Files view: its list of skills, and the chosen skill's switch in its pane (`detail-` ids). */
const filesView = (t: Table) => !t.tool && state.page === 'library' && state.libraryView === 'files';
/** Add is drawn for a found item, until a click on it asks for it On (clicklist.ts wantedOn); its switch then. */
const drawnAsAdd = (skill: ItemRow) => libraryPlace(itemOf(skill)) === 'found' && wantedOn(skill.kind, skill.key) === undefined;
/** An item's one control as drawn now (itemSwitch): its switch, or Add. */
const controlId = (skill: ItemRow, prefix: string) => elId(`${prefix}${drawnAsAdd(skill) ? 'add' : 'switch'}`, skill);
/** Where the focus goes once a click on this row, or its Undo, is done: its control as then drawn (app.ts Click focus). */
const focusOn = (t: Table, skill: ItemRow) => { const prefix = filesView(t) ? 'detail-' : ''; return () => controlId(skill, prefix); };

/**
 * Off: Central Knot removes its copies and keeps the item (library.ts), with its switches in the tools that have it through a
 * plugin. `seen`: whether its row was drawn On when clicked (libraryrow.ts rowClicks: a click made from an older state is refused).
 */
function turnOff(t: Table, skill: ItemRow, seen: boolean): Click {
  const name = nameOf(skill), lib = libraryPages[skill.kind], tools = () => toolsFor(t, skill.kind);
  const plugins = turnEvery(throughItems(t, skill), false);
  // Where its plugin's item turned off too, said from what happened.
  const pluginSaid = (notIn: HarnessId[]) => {
    const off = plugins.turned.map(item => item.tool).filter(tool => !notIn.includes(tool));
    return off.length ? ` Its plugin’s copy is off in ${toolsPhrase(off, tools())}.` : '';
  };
  // "No tool has it" only where none does: a tool whose plugin switch can't be written still has it.
  // A tool's own copy, which Off leaves alone (library.ts), is still there too: said as its mark says it.
  const own = ownCopies(skill, itemOf(skill), tools());
  const said: Click['said'] = notIn => {
    const now = rowByKey(skill.kind, skill.key);
    const ways = now ? [...stillReadWords([{ name, row: now }], tools()), ...switchedOffWords(now, tools())] : [];
    const still = stillIn(skill, itemOf(skill), [...notIn, ...plugins.leftIn], tools());
    return lib.say.said.off(name, still, tools(), leftOutTools(), own, ways) + pluginSaid(notIn);
  };
  return { ...mainClick(t, skill, false, [{ ...rowClicks.off(skill, itemOf(skill)), seenOn: seen }], plugins, said, plugins.left, focusOn(t, skill)), offClick: true };
}

/** Every tool that can have it: where it is on once it is on everywhere. */
const canHave = (t: Table, skill: ItemRow) => toolsFor(t, skill.kind).filter(tool =>
  (!skill.cannot?.[tool] && !skill.getsWithPlugin?.includes(tool) && !pluginKindNotLoaded(skill.kind, skill, tool)) || throughPluginHere(skill, tool));
/** Where it is on once it is on everywhere, but `left`: tools it stays off in (a plugin's with no switch for one item, a write that failed). */
const onPhrase = (t: Table, skill: ItemRow, left: readonly string[] = []) => toolsPhrase(canHave(t, skill).filter(tool => !left.includes(tool)), toolsFor(t, skill.kind));

/**
 * On: in every harness it isn't kept out of. A found item is taken in by this click (`use`: the copy every harness takes where
 * they differ). Said from what happened (`notIn`: the harnesses where the write didn't go through: app.ts carryOut). `seen`:
 * as turnOff's.
 */
function turnOn(t: Table, skill: ItemRow, use?: Tool, seen?: boolean): Click {
  const name = nameOf(skill), lib = libraryPages[skill.kind], found = !inLibrary(itemOf(skill)), tools = () => toolsFor(t, skill.kind);
  // Choosing a found skill’s source grants no permission to turn a matching plugin on.
  const standalone = found && (skill.kind === 'skills' || !use);
  const plugins = turnEvery(standalone ? [] : throughItems(t, skill), true);
  const said = (notIn: HarnessId[]) => {
    const now = rowByKey(skill.kind, skill.key) ?? skill;
    const inactive = tools().filter(tool => now.unseen?.[tool] || now.switchedOff?.includes(tool));
    const left = [...plugins.leftIn, ...notIn, ...now.except, ...inactive, ...(standalone ? pluginOffIn(state.home, skill.kind, now) : [])];
    const using = canHave(t, now).filter(tool => !left.includes(tool));
    // A tool that has it another way gets nothing of Central Knot's: said apart, never as on (a plugin's item is on through it).
    const another = using.filter(tool => now.anotherWay?.[tool] && now.copies[tool] === undefined && !throughPluginHere(now, tool));
    if (found) return lib.say.said.takenIn(name, using.filter(tool => !another.includes(tool)), tools(), use, another, now);
    const where = onPhrase(t, now, left);
    return where ? `${name} is on in ${where}${notIn.length ? `; not in ${toolsPhrase(notIn, tools())}` : ''}.` : `${name} is not on in any tool yet.`;
  };
  const change = rowClicks.on(skill, itemOf(skill), use);
  return mainClick(t, skill, true, [seen === undefined ? change : { ...change, seenOn: seen }], plugins, said, plugins.left, focusOn(t, skill));
}

/** One Library row's Turn on click (including any matching plugin item disabled in a managed tool), for another page (sourcespage.ts and profilespage.ts via applyClick, Settings' app.ts addTakenOut via carryOut; never queued in the Library's clickList). */
export function turnOnRow(kind: PageKind, key: string, seen?: boolean, focus?: () => string): Click | undefined {
  const row = rowByKey(kind, key);
  if (!row) return undefined;
  return { ...turnOn(useLibrary(), row, undefined, seen), focus };
}
/** One Library row's Turn off click (including any matching plugin item enabled in a managed tool), for another page (sourcespage.ts). */
export function turnOffRow(kind: PageKind, key: string, seen?: boolean, focus?: () => string): Click | undefined {
  const row = rowByKey(kind, key);
  if (!row) return undefined;
  return { ...turnOff(useLibrary(), row, seen ?? true), focus };
}

// ---------- Items tools have through a plugin ----------

/** The items a person's own row has through a plugin: in each tool with no copy of its own that has it through an installed plugin. */
const rowThroughItems = (skill: ItemRow, tools: readonly Tool[]): PluginItemAt[] => tools.flatMap(tool => { const item = itemThrough(state.home, skill.kind, skill, tool); return item ? [item] : []; });
// A matching plugin in an excluded tool must not be enabled by a standalone item's switch.
const throughItems = (t: Table, skill: ItemRow): PluginItemAt[] => {
  const items = rowThroughItems(skill, toolsFor(t, skill.kind));
  return skill.kind === 'agents' || pluginOf(skill.fromSource?.link ?? '') ? items : items.filter(item => !skill.except.includes(item.tool));
};
/** "Use the latest for the rest" follows the same rule as a single choice of a found skill. */
export const throughItemsFor = (kind: PageKind, key: string): PluginItemAt[] => {
  const row = kind !== 'skills' && rowByKey(kind, key);
  return row && state.home ? rowThroughItems(row, kindSource(state.home, kind).tools) : [];
};
/** The items a plugin's row stands for: one in each tool that has it through the plugin. */
const rowItems = (row: PluginRow): PluginItemAt[] => pluginTools(row).flatMap(tool => (row.installs[tool] ? [{ kind: row.kind, name: row.name, tool, install: row.installs[tool]! }] : []));

/**
 * One click of a main switch (app.ts Click): the item's own copies' `changes` with its switches in the tools that have it
 * through a plugin, one click with one Undo; or, with no copy to change, the plugins' part alone. `said`: what it did, given the
 * tools where it didn't, then what the plugins' part took with it (pluginswitch.ts alongWords: a whole plugin where a tool has
 * no switch for one item, named by the tool, as a run's result says it beside other clicks). `also`: what it left as it is,
 * said as a problem. Its words are worked out on the table it was clicked on (`t`), wherever the page is once it has run; its
 * kind, name and key are its row's.
 */
function mainClick(t: Table, row: ItemRow | PluginRow, on: boolean, changes: Change[], plugins: ReturnType<typeof turnEvery>, said: Click['said'], also?: string[], focus?: () => string, note?: (done: PluginDone[]) => string): Click {
  const along = plugins.turned.map(item => alongWords(item, plugins.ops)).filter(Boolean).join(' ') || undefined, kind = kindOf(row), name = nameOf(row);
  const pluginsOnly = !changes.length, undone = pluginsOnly ? undoneWords(name, on, toolsPhrase(plugins.turned.map(item => item.tool), toolsFor(t, kind))) : undefined;
  return { kind, items: [name], rows: [rowKey(row)], changes, said, also, focus, pluginsOnly, plugins: plugins.ops.length || pluginsOnly ? { ops: plugins.ops, said: along, ...(note ? { note } : {}) } : undefined, undone };
}


/** A plugin item's Undo, in one form on every page: what the click did, turned back ("Undone: triage is back on in Codex."). */
const undoneWords = (name: string, on: boolean, where: string) => (on ? `Undone: ${name} is off in ${where} again.` : `Undone: ${name} is back on in ${where}.`);

/**
 * Static state in a tool-tab row's switch column when that tool loads the plugin whole (no per-item switch: Claude Code skills,
 * Copilot CLI agents): On or Off, as its opened line says it, as wide as a switch (style.css .tab-state-whole). Its opened line turns
 * the plugin there (pluginline.ts hasIt, on any tab), which its hover sends to.
 */
function tabWholePluginState(item: PluginItemAt) {
  const on = itemOn(item), plugin = item.install.plugin;
  const title = on && item.tool === 'claude-cli' && item.kind === 'skill'
    ? `On in Claude Code with ${plugin}. Open this row for plugin controls and to see whether ${plugin} can be taken apart here.`
    : `${noSingleSwitch(item.tool, item.kind)} (${on ? `on with ${plugin}` : `${plugin} is off`}). Open this row for plugin controls.`;
  return h('span.tab-state.tab-state-whole', { title }, on ? 'On' : 'Off');
}

/**
 * A plugin's row's one switch: on while some tool has it on; a click turns it on or off in every tool, the whole plugin where a tool
 * has no switch for one item (its label says so first). On a tool's tab it turns that tool alone; where that tool loads it whole, the
 * row says On / Off instead (tabWholePluginState) and its opened line turns the plugin (pluginline.ts hasIt).
 * One that changes nothing (every tool's switch can't be written) is said as a problem.
 */
function pluginRowSwitch(t: Table, row: PluginRow) {
  const itemsOf = (plugin: PluginRow) => rowItems(plugin).filter(item => !t.tool || item.tool === t.tool);
  const items = itemsOf(row);
  if (t.tool && items.length === 1 && !ownSwitch(items[0]!)) return tabWholePluginState(items[0]!);
  const onTools = items.filter(itemOn).map(item => item.tool);
  const on = onTools.length > 0;
  const kind = kindOf(row), tools = () => toolsFor(t, kind);
  const where = t.tool ? names[t.tool] : 'every tool that can switch it';
  const label = [`${row.name}: ${on ? `on in ${toolsPhrase(onTools, tools())}` : 'off'}. Click to turn it ${on ? 'off' : 'on'} in ${where}.`, wholeWords(items, !on)].filter(Boolean).join(' ');
  const wanted = wantedOn(kind, row.key, t.tool);
  // Its clicks turn the plugin's switches in each tool, no kind's record: the home's gate.
  const pending = wanted !== undefined && (t.tool ? turningLabel(row.name, wanted, names[t.tool], wholeWords(items, wanted)) : turningLabel(row.name, wanted));
  const capable = tools(), covered = new Set(onTools.filter(tool => capable.includes(tool))).size;
  const partial = wanted === undefined && (t.tool ? on && onTools.length < items.length : covered > 0 && covered < capable.length);
  const review = wholeSkillControl(t, row, items, on, elId('switch', row), partial);
  if (review && wanted === undefined) return review;
  return toggle({ on: wanted ?? on, partial, label: pending || label, disabled: queueOff(homeStops()), id: elId('switch', row), onchange: next => {
    pinRow(t, row);
    if (takeBack(kind, row.key, t.tool)) { rerender(); return; }
    // Drawn as a click on it asks, it is clicked from that state, and worked out in its turn; else from what each tool has now.
    const plugins = turnEvery(items, next);
    // Nothing it can turn: every tool's switch held (said first, a reason for each tool), or it is that way already.
    const named = nameSaid(t, kind, row.name), already = { page: state.page, item: row.name, rows: [rowKey(row)], warn: true, band: true, text: `${named}: nothing changed.` };
    if (wanted === undefined && !plugins.ops.length) { tell(plugins.left ? notDoneFirst({ ...already, reasons: plugins.left }) : { ...already, text: `${already.text} It is ${next ? 'on' : 'off'} already.` }); rerender(); return; }
    // Its part in each tool is worked out in its turn, from the plugins as the clicks before it left them. Its row is found again
    // by its kind and key (idOf): a plugin's skill and MCP server of one name have one key, and the Library's All lists both.
    const rowNow = () => plugged(t).rows.find(each => idOf(each) === idOf(row));
    queueClick({ kind, key: row.key, on: next, tool: t.tool }, row.name, () => {
      const now = rowNow();
      if (now && wholeSkillTool(itemsOf(now), !next)) return `${row.name} now needs a whole plugin change. Review its details first.`;
      const turned = now && turnEvery(itemsOf(now), next);
      const copilot = turned?.turned.find(item => item.tool === 'copilot-cli');
      // Only when Copilot CLI's server switch moves (a whole-plugin Off leaves his own server on).
      const shared = copilot && state.home && turned!.ops.some(op => op.tool === 'copilot-cli' && op.part?.kind === 'mcp' && op.part.name === now!.name) && copilotSharesYours(state.home, copilot)
        ? (done: PluginDone[]) => (done.some(entry => entry.tool === 'copilot-cli' && entry.part?.kind === 'mcp' && entry.part.name === now!.name && entry.report.changed && succeeded(entry.report)) ? copilotByName(now!.name, next, true) : '') : undefined;
      return now && turned?.ops.length ? mainClick(t, now, next, [], turned, () => `${named} is ${next ? 'on' : 'off'} in ${toolsPhrase(turned.turned.map(item => item.tool), tools())}.`, turned.left, undefined, shared) : undefined;
    }, () => { const now = rowNow(); return now && itemsOf(now).some(itemOn); });
  } });
}

/**
 * A switch's label while a click on its row is unfinished: what it is being turned to, and on a tool's tab in which tool (`where`)
 * and what else the click turns or reaches there (`more`: the whole plugin, the tools reading its folder), as before the click.
 */
const turningLabel = (name: string, on: boolean, where?: string, more = '') =>
  [`${name}${where ? ` in ${where}` : ''}: being turned ${on ? 'on' : 'off'}.`, more].filter(Boolean).join(' ');

/** Holds a switched row in place under its old heading (or the Library's Find order; a plugin row outside Find is not pinned) until Put in order, Refresh, a filter/Sort change, a new Library Find (a tool tab's Find keeps pins), Select's batch, or leaving the page (app.ts pinnedRows). */
function pinRow(t: Table, row: ItemRow | PluginRow) {
  const pins = pinnedHere(t);
  if (searching(t)) holdFound(t);
  else if (!isPluginRow(row)) pin(pins, idOf(row), sectionOf(t, row), rankIn(row, chosenOrder(t), itemOf, usageIn(t)));
}

/**
 * The switch's click: off everywhere, or on everywhere (a found item taken in, after a copy choice where its copies differ). It
 * joins the page's list (app.ts queueClick), its row drawn in its new state at once and worked out in its turn, from the view as
 * the clicks before it left it; a second click while it waits takes it back (clicklist.ts takeBack). Its row holds its place
 * until Put in order, Refresh, a filter/Sort change, a new Library Find, Select's batch, or leaving the page (pinRow, app.ts pinnedRows).
 */
function flip(t: Table, skill: ItemRow, on: boolean) {
  const { kind, key } = skill;
  pinRow(t, skill);
  if (takeBack(kind, key)) { rerender(); return; }
  if (on && isDiffering(skill)) {
    // The question opens under its row; a second click on the switch closes it.
    if (t.view.comparing === idOf(skill)) { markOpen(t.view, undefined); rerender(); return; }
    openRow(t, skill);
    announce(copiesDiffer([nameOf(skill)]), true);
    return;
  }
  // Refused in its turn if its row is no longer as it was drawn when clicked.
  const seen = wantedOn(kind, key) ?? libraryPlace(itemOf(skill)) === 'on', refocus = focusOn(t, skill);
  const rowNow = () => rowByKey(kind, key);
  queueClick({ kind, key, on }, nameOf(skill), () => {
    const now = rowNow();
    if (now && inLibrary(itemOf(now)) && wholeSkillTool(throughItems(t, now), !on)) return `${nameOf(now)} now needs a whole plugin change. Review its details first.`;
    return now && (on ? turnOn(t, now, undefined, seen) : turnOff(t, now, seen));
  },
    () => { const now = rowNow(); return now && libraryPlace(itemOf(now)) === 'on'; });
  // Add gives way to the switch: the focus goes with it.
  if (document.activeElement === document.body) document.getElementById(refocus())?.focus({ preventScroll: true });
}

/**
 * An item's one control: its switch while it is in Central Knot (librarySwitch; on a tool's tab, that tool's: tabSwitch), or Add
 * while it is found (addButton, on a tab too: it takes the item in for every tool, its click drawn by the Library's switch until it
 * ends). `prefix` keeps a second one apart (the Files view's header): ids `<prefix>switch-<row id>`, `<prefix>add-<row id>` (controlId).
 */
function itemSwitch(t: Table, skill: ItemRow, prefix = '') {
  const id = controlId(skill, prefix);
  if (drawnAsAdd(skill)) return addButton(t, skill, id);
  return t.tool && inLibrary(itemOf(skill)) ? tabSwitch(t, t.tool, skill, id) : librarySwitch(t, skill, id);
}

/** Why a striped Library switch is partial: kept out of some tools, switched off in a tool's own settings, or off in a plugin. */
function partialWhy(skill: ItemRow, item: LibraryItem | undefined, tools: Tool[], through: PluginItemAt[]): string {
  const out = item?.on ? tools.filter(tool => item.except.includes(tool as HarnessId)) : [];
  const ext = item?.on ? tools.filter(tool => !out.includes(tool) && skill.switchedOff?.includes(tool as HarnessId)) : [];
  const plugOff = item?.on ? through.filter(entry => !itemOn(entry) && !out.includes(entry.tool) && !ext.includes(entry.tool)).map(entry => entry.tool) : [];
  return [
    out.length ? `Kept out of ${toolsInWords(out as HarnessId[])}.` : '',
    ext.length ? (ext.length === 1 ? `Switched off in ${names[ext[0]!]}’s own settings.` : `Switched off in their own settings in ${toolsInWords(ext as HarnessId[])}.`) : '',
    plugOff.length ? `Off in the plugin in ${toolsInWords(plugOff)}.` : '',
  ].filter(Boolean).join(' ');
}
/**
 * The switch says whether the item is On. A standalone skill or server names its scope beside the switch, with actual
 * coverage in the marks and tag. Plugin and agent rows retain their partial switch. While a
 * click on its row is unfinished, it is drawn as that click asks (clicklist.ts wantedOn); the tools' marks stay what is on disk.
 */
function librarySwitch(t: Table, skill: ItemRow, id: string) {
  const item = itemOf(skill), wanted = wantedOn(skill.kind, skill.key), on = wanted ?? libraryPlace(item) === 'on', tools = toolsFor(t, skill.kind);
  const through = throughItems(t, skill);
  const partial = wanted === undefined && (isPartial(item, tools, skill) || (on && through.some(entry => !itemOn(entry))));
  // Where a tool has it through a plugin with no switch for one item there, the click turns the whole plugin: said first.
  const label = wanted !== undefined ? turningLabel(nameOf(skill), wanted)
    : [switchLabel(skill, item, tools, leftOutTools()), partial ? partialWhy(skill, item, tools, through) : '', wholeWords(through, !on)].filter(Boolean).join(' ');
  const striped = partial && (skill.kind === 'agents' || !!pluginOf(skill.fromSource?.link ?? ''));
  const review = wholeSkillControl(t, skill, through, on, id, striped);
  if (review && wanted === undefined) return review;
  return toggle({ on, partial: striped, label, onchange: next => flip(t, skill, next), disabled: queueOff(kindStops(skill.kind)), id,
    attrs: wanted === undefined ? endsOnHover(label, () => switchClicks(skill)) : {} });
}

/** An installed plugin that is off may turn on siblings or rewrite their switches even on a tool with per-skill switches. */
const wholeSkillTool = (items: PluginItemAt[], on: boolean) =>
  items.find(item => item.kind === 'skill' && itemOn(item) === on && (item.install.off || !ownSwitch(item)));

/** Preserve the directory's state indicator. When changing it would touch a plugin, open its tool controls first. */
function wholeSkillControl(t: Table, row: ItemRow | PluginRow, items: PluginItemAt[], on: boolean, id: string, partial: boolean) {
  const item = wholeSkillTool(items, on);
  if (!item) return;
  const label = `Review ${nameOf(row)} · ${on ? 'On' : 'Off'}${partial ? ' in some tools' : ''}. Changing this skill affects the whole ${item.install.plugin} plugin in ${names[item.tool]}.`;
  const disabled = writeOff(homeStops());
  return h('button.skill-review-open', { id, type: 'button', title: label, 'aria-label': label, disabled: !!disabled, ...whyOff(disabled),
    'aria-expanded': String(t.view.comparing === idOf(row) || filesView(t)), 'data-state': on ? 'on' : 'off', 'data-partial': String(partial),
    onclick: (event: Event) => {
      event.stopPropagation();
      if (t.view.comparing !== idOf(row) && !filesView(t)) openRow(t, row);
      const target = ['line', 'line-all', 'enable', 'line-scope'].map(prefix => document.getElementById(elId(prefix, row, item.tool)))
        .find(el => el && !el.hasAttribute('disabled'));
      focusCleared(target ?? document.getElementById(elId('shared', row)));
    } }, h('span.skill-state', {}, on ? 'On' : 'Off'), h('span.skill-review-label', {}, 'Review…'));
}

/** Replaces a recorded native disk path inside plain tooltip/aria text with its shortened display path (~ / …). */
export const shortenPathIn = (text: string, fullPath?: string) =>
  (fullPath && text.includes(fullPath) ? text.replaceAll(fullPath, () => shownPath(fullPath)) : text);
const shortUnseen = (kind: PageKind, tool: Tool, text?: string, reason = text) => {
  const exact = reason ? state.home?.[kind].problemPaths?.[reason] : undefined;
  return text ? shortenPathIn(text, exact && text.includes(exact) ? exact : state.home?.[kind].unreadPaths?.[tool as HarnessId]) : undefined;
};

/**
 * A row's control on a tool's own tab (`tool`), for that tool alone (THE TOOL SWITCH, libraryrow.ts tabToolSwitch): where the tool
 * has the item through a plugin, tabPluginSwitch (its own switch, or On / Off when loaded whole); its own switch
 * there (tabFlip); where it has it its own way, can't take it or can't be read, that state's word with a hover (shortening recorded
 * disk paths on unseen reasons); nothing where it has no switch there (an Off item from a plugin, or one whose plugin copy wasn't read).
 */
function tabSwitch(t: Table, tool: Tool, skill: ItemRow, id: string) {
  const through = itemThrough(state.home, skill.kind, skill, tool);
  if (through) return tabPluginSwitch(t, skill, through, id);
  const item = inLibrary(itemOf(skill)), at = throughPluginHere(skill, tool) ? 'none' : tabToolSwitch(skill, item, tool);
  if (!item || at === 'none') return null;
  if (at !== 'switch') {
    const why = at === 'unseen' ? shortUnseen(skill.kind, tool, skill.unseen?.[tool]) : at === 'cannot' ? skill.cannot?.[tool] : at === 'another-way' ? skill.anotherWay?.[tool] : libraryPages[skill.kind].say.harnessLine(skill, item, tool, names[tool]);
    return h('span.tab-state', { title: why }, at === 'another-way' ? anotherWayWord(skill, tool) : TOOL_STATE_WORDS[at]);
  }
  const { kind, key } = skill, wanted = wantedOn(kind, key, tool), { label, readers } = toolSwitchWords(libraryPages[kind], skill, item, tool);
  return toggle({ on: wanted ?? wantedIn(item, tool as HarnessId), label: wanted === undefined ? label : turningLabel(nameOf(skill), wanted, names[tool], readers), disabled: queueOff(kindStops(kind)), id,
    attrs: wanted === undefined ? endsOnHover(label, () => tabClicks(skill, item, tool)) : {}, onchange: next => tabFlip(t, tool, skill, next) });
}

/** A tool's own switch's change toward `on`: kept out of it, or let in again (rowClicks.inHarness); an Off item, on in that tool only (rowClicks.onOnly). */
const toolChange = (skill: ItemRow, item: LibraryItem, tool: Tool, on: boolean): Change =>
  (!on ? rowClicks.inHarness(skill, item, tool, true) : item.on ? rowClicks.inHarness(skill, item, tool, false) : rowClicks.onOnly(skill, item, tool));
/** What a tool's switch on its tab sends now: none where tabSwitch draws none. A hover's forecast and an opened row's head read it (endsOf). */
const tabClicks = (skill: ItemRow, item: LibraryItem, tool: Tool): Pick<Click, 'kind' | 'changes'>[] =>
  (!throughPluginHere(skill, tool) && tabToolSwitch(skill, item, tool) === 'switch'
    ? [{ kind: skill.kind, changes: [toolChange(skill, item, tool, !wantedIn(item, tool as HarnessId))] }] : []);

/** Why a tool's switch on its tab is refused in its turn: its row no longer stands as the click found it (tabFlip, tabPluginSwitch). */
const changedSince = (name: string, tool: Tool) => `${name} changed in ${names[tool]} since the page was read. Nothing was changed.`;

/**
 * A tool's switch's click on its tab (tabSwitch), toward `on`: it joins the page's list as that tool's (app.ts queueClick, its row's
 * `tool`) and is worked out in its turn from the row as the clicks before it left it. Nothing left to change where the tool is
 * already as asked. Refused (changedSince) where its switch no longer stands (libraryrow.ts tabToolSwitch), or the row is not as the
 * click found it: a click on the switch as the view drew it, where the item's On or this tool's mark or keep-out (libraryrow.ts
 * switchDrawn) has changed since; one turning back this tool's click still running, unless the item is On and this tool's mark is
 * as that click leaves it clean (its copy current there, or kept out: never one edited there meanwhile).
 * Its change is built on the item as it is then, so another tool's keep-out stays. Its result says what the tools that read this
 * tool's folder have now (readersNow), which no other sentence of it says.
 */
function tabFlip(t: Table, tool: Tool, skill: ItemRow, on: boolean) {
  const { kind, key } = skill, name = nameOf(skill), lib = libraryPages[kind], where = tool as HarnessId;
  pinRow(t, skill);
  if (takeBack(kind, key, tool)) { rerender(); return; }
  // Still out after takeBack, this tool's click on the row is running: this one turns it back.
  const turnsBack = wantedOn(kind, key, tool) !== undefined, found = inLibrary(itemOf(skill)), seen = switchDrawn(skill, found, tool);
  const rowNow = () => rowByKey(kind, key), itemNow = (row = rowNow()) => (row ? inLibrary(itemOf(row)) : undefined);
  queueClick({ kind, key, on, tool }, name, () => {
    const row = rowNow(), item = itemNow(row);
    if (!row || !item || wantedIn(item, where) === on) return undefined;
    const now = switchDrawn(row, item, tool);
    const asFound = turnsBack ? item.on && now.is === (on ? 'kept-out' : 'current') : item.on === !!found?.on && now.is === seen.is && now.out === seen.out;
    if (!asFound || throughPluginHere(row, tool) || tabToolSwitch(row, item, tool) !== 'switch') return changedSince(name, tool);
    const readers = row.readBy?.[where] ?? [];
    const said = (notIn: HarnessId[]) => (item.on ? lib.say.said.inHarness(name, tool, !on, notIn.includes(where), !!pluginOf(row.fromSource?.link ?? ''))
      : lib.say.said.onOnly(name, tool, notIn.includes(where), rowNow(), toolsFor(t, kind), itemNow(), { leftOut: leftOutTools(), told: readers }));
    return { kind, items: [name], rows: [rowKey(row)], changes: [toolChange(row, item, tool, on)], said, focus: focusOn(t, row),
      ...(readers.length ? { beside: () => readersNow(rowNow(), tool, readers) } : {}) };
  }, () => { const item = itemNow(); return item && wantedIn(item, where); });
}

/**
 * On a tool's tab, the control for an item that tool has through a plugin (pluginrows.ts itemThrough): static On / Off
 * when that tool has no per-item switch (tabWholePluginState), otherwise its own switch in pluginItemLabel's words, queued as that
 * tool's click (app.ts queueClick): nothing left to change where it is as asked already; refused where the tool no longer has it
 * through the same plugin item (changedSince), or where its switch there can't be written now, saying why (pluginswitch.ts cantSwitch).
 */
function tabPluginSwitch(t: Table, skill: ItemRow, through: PluginItemAt, id: string) {
  if (!ownSwitch(through)) return tabWholePluginState(through);
  const review = wholeSkillControl(t, skill, [through], itemOn(through), id, false);
  if (review) return review;
  const { kind, key } = skill, tool = through.tool, name = nameOf(skill), wanted = wantedOn(kind, key, tool);
  const itemNow = () => { const row = rowByKey(kind, key); return row && itemThrough(state.home, kind, row, tool); };
  // Its clicks turn a plugin's switch, no kind's record: the home's gate, as a plugin's row's (pluginRowSwitch).
  const label = wanted === undefined ? pluginItemLabel(through) : turningLabel(name, wanted, names[tool]);
  return toggle({ on: wanted ?? itemOn(through), label, disabled: cantSwitch(through) ?? queueOff(homeStops()), id, onchange: next => {
    pinRow(t, skill);
    if (takeBack(kind, key, tool)) { rerender(); return; }
    queueClick({ kind, key, on: next, tool }, name, () => {
      const row = rowByKey(kind, key), item = itemNow();
      const same = item && item.name === through.name && item.install.plugin === through.install.plugin && item.install.marketName === through.install.marketName;
      if (!row || !same) return changedSince(name, tool);
      if (itemOn(item) === next) return undefined;
      if (wholeSkillTool([item], !next)) return changedSince(name, tool);
      const plugins = turnEvery([item], next);
      if (!plugins.ops.length) return [`${name}: nothing changed.`, ...plugins.left ?? []].join(' ');
      return mainClick(t, row, next, [], plugins, () => `${name} is ${next ? 'on' : 'off'} in ${names[tool]}.`, plugins.left);
    }, () => { const item = itemNow(); return item && itemOn(item); });
  } });
}

/** Shared Add / Choose… control for a found item (Library's `addButton` and Profiles' `#pf-found` rows), with `addLabel` and `endsOnHover` forecast. */
export function foundAddButton(
  skill: ItemRow,
  item: LibraryItem | undefined,
  tools: readonly Tool[],
  { id, question, disabled, whyDisabled, expanded, controls, onClick, all, automatic }: {
    id: string; question?: 'open' | 'closed'; disabled: boolean; whyDisabled?: string; expanded?: boolean; controls?: string; onClick: () => void;
    all?: boolean; automatic?: boolean;
  },
): HTMLElement {
  const label = addLabel(skill, item, tools, question, automatic);
  const name = question ? `Choose copy of ${nameOf(skill)}` : all ? `Add to all · ${label}` : label;
  return h(`button.btn.outline.small.add-item${question ? '.add-choose' : all ? '.add-all' : ''}`, {
    type: 'button', id, title: label, 'aria-label': name, ...(question ? { 'aria-description': label } : {}),
    ...(expanded !== undefined ? { 'aria-expanded': String(expanded) } : {}), ...(controls ? { 'aria-controls': controls } : {}),
    disabled, ...whyOff(whyDisabled), ...(question || !canAdd(skill) ? {} : endsOnHover(label, () => switchClicks(skill))),
    onclick: (event: Event) => { event.stopPropagation(); onClick(); },
  }, question ? 'Choose…' : all ? 'Add to all' : 'Add');
}

/**
 * Connections uses the Library's own switches, copy chooser and writes. Its table context is deliberately
 * independent of the Library's current segment, filters, pins and opened row. Add and scope belong here.
 */
export function serverPlacement(row: ItemRow | PluginRow, choosing: boolean, choose: () => void, place: PagePlace) {
  const t: Table = { kinds: ['mcp'], view: newView() }, lib = libraryPages.mcp;
  const item = isPluginRow(row) ? undefined : inLibrary(itemOf(row));
  const tools = toolsFor(t, 'mcp'), plugins = isPluginRow(row) ? rowItems(row) : throughItems(t, row);
  const marks: (FileMark | undefined)[] = [];
  const found = !isPluginRow(row) && !item;
  const question = found && isDiffering(row) && choosing
    ? compareChoices(t, row, false, choose, 'connections', { place, marks }) : null;
  const flagsDisagree = (part: PluginItemAt) => part.tool === 'copilot-cli' && !!part.install.mcpFlagDisagrees;
  const control = isPluginRow(row) ? (plugins.some(flagsDisagree) ? null : pluginRowSwitch(t, row))
    : !drawnAsAdd(row) ? itemSwitch(t, row)
    : button({ id: controlId(row, ''), label: isDiffering(row) ? 'Choose copy…' : 'Add to all', size: 'small',
      disabled: queueOff(kindStops('mcp')) || !canAdd(row), name: addLabel(row, item, tools),
      attrs: isDiffering(row) ? { 'aria-expanded': String(choosing) } : endsOnHover(addLabel(row, item, tools), () => switchClicks(row)),
      onclick: () => isDiffering(row) ? choose() : flip(t, row, true) });
  const turnOn = isPluginRow(row) ? !plugins.some(itemOn) : !item?.on;
  const effects = (found || (isPluginRow(row) && plugins.some(flagsDisagree)) ? [] : plugins).flatMap(part => {
    if (flagsDisagree(part) || turnOn === itemOn(part) || cantSwitch(part)) return [];
    if (wholeTurn(part)) return [clickWords(part)];
    return part.tool === 'copilot-cli' ? [copilotByName(part.name, turnOn)] : [];
  });
  function perTool(tool: HarnessId) {
    const through = plugins.find(part => part.tool === tool);
    if (through && flagsDisagree(through)) {
      const page = pagesOf(through.install.plugin, through.install.marketName, through.install.source);
      const root = state.home?.snapshots.find(each => each.harness === 'copilot-cli')?.root;
      return h('div.connection-placement', {},
        !page && !root ? h('span', {}, 'Plugin settings') : null,
        page ? button({ id: elId('open-plugin', row, tool), label: 'Open plugin', size: 'small', name: `Open ${through.install.plugin} in ${pageNames.plugins}`, onclick: page.open }) : null,
        root ? button({ id: elId('open-settings', row, tool), label: 'Show settings', size: 'small', name: 'Show Copilot CLI’s settings folder', attrs: { title: `Show ${shownPath(root)} in the file manager` }, onclick: () => showFile(root) }) : null);
    }
    if (through) return h('div.connection-placement', {},
      wholeTurn(through) || tool === 'copilot-cli' ? h('span', {}, clickWords(through)) : null, pluginItemSwitch(through, row));
    if (isPluginRow(row)) return null;
    if (row.getsWithPlugin?.includes(tool) || throughPluginHere(row, tool)) return h('span.connection-placement', {}, 'Managed by plugin');
    // Connections already draws the per-entry "Not taken in" status and reason on this tool's line; don't duplicate it as "Can’t read".
    if (row.unseen?.[tool] && row.namedIn?.includes(tool) && !state.home?.mcp.unread?.includes(tool)) return null;
    const canClear = tool === 'copilot-cli' && !!copilotClearName(row);
    const quiet = lib.say.quietState(row, item, tool, names[tool], row.ownPart?.[tool], canClear);
    const action = libraryHarnessSwitch(t, lib, row, tool, quiet);
    const parts = lib.say.detailLine(row, item, tool, names[tool], row.ownPart?.[tool], canClear);
    return action || parts.length ? h('div.connection-placement', {},
      parts.length ? toolLineEl(row, tool, parts) : null, action, lib.toolNote?.(row, tool)) : null;
  }
  const canManage = !found || !!plugins.length || !!copilotClearName(row);
  const chooseTools = isPluginRow(row) ? null : destinations(row, 'connections-', undefined, true);
  return { control, item, perTool, question, marks, effects, canManage, chooseTools };
}

/**
 * Shared entry for Connections and other standalone rows. Supply a distinct prefix when the same item appears twice.
 * The main switch and plugin-specific actions keep their own paths.
 */
function destinations(row: ItemRow, prefix = '', table?: Table, hasScopeLabel = false): HTMLElement | null {
  const { kind } = row, home = state.home, item = inLibrary(itemOf(row));
  if (!home || kind === 'agents' || pluginOf(row.fromSource?.link ?? '') || (!item && !canAdd(row))) return null;
  const id = elId(`${prefix}scope`, row), tools = kindSource(home, kind).tools;
  return scopeButton({ id, row, item, tools, readsFrom: home[kind].readsFrom, disabled: writeOff(kindStops(kind)),
    preview: change => {
      const ending = endsOf([{ kind, changes: [change] }]);
      return ending ? `${sentence(profileStops(ending))}.` : '';
    },
    apply: change => {
      if (acting()) return 'Central Knot is busy. Try again in a moment.';
      if (state.home?.home !== home.home || writeOff(kindStops(kind))) return 'The home or its access changed. Choose destinations again.';
      applyDestinations(row, change, id, table);
      return undefined;
    },
  }, hasScopeLabel);
}

function applyDestinations(row: ItemRow, change: Change, id: string, table?: Table) {
  const { kind, key } = row, name = nameOf(row);
  if (table) pinRow(table, row);
  click({ kind, items: [name], rows: [rowKey(row)], changes: [change], focus: () => id,
    said: (failed, wrote, recorded) => destinationResult(name, change, rowByKey(kind, key), state.home?.[kind].tools ?? [], failed, wrote, recorded?.[0]) });
}

/** This skill only, to eligible managed tools. Preserve existing destinations outside this list and leave conflicts alone. */
function addSkillToAll(t: Table, row: ItemRow | PluginRow, lines: { add?: LineAim }[]) {
  const home = state.home;
  if (kindOf(row) !== 'skills' || !home) return null;
  const name = nameOf(row), id = elId('add-all', row);
  const add = (tools: HarnessId[], run: () => void, change?: Change) => {
    if (!tools.length) return null;
    const title = `Add only ${name} to ${toolsInWords(tools)}.`;
    return button({ id, variant: 'outline', size: 'micro', label: 'Add to all', name: `Add to all · ${title}`,
      disabled: writeOff(kindStops('skills')) || !change && !viewCurrent(),
      attrs: { title, ...(change ? endsOnHover(title, () => [{ kind: 'skills', changes: [change] }]) : {}) },
      onclick: () => {
        if (state.home !== home || writeOff(kindStops('skills'))) return;
        run();
      } });
  };
  if (isPluginRow(row) || pluginOf(row.fromSource?.link ?? '')) {
    const aims = lines.flatMap(line => line.add ?? []), first = aims[0];
    if (!first || !aims.every(aim => aim.source === first.source && aim.plugin === first.plugin && aim.marketName === first.marketName)) return null;
    return add(aims.map(aim => aim.tool), () => addPluginSkillToAll(aims, {
      placement: 'header', focusTarget: toResult(row, first.tool, [id]),
      handoff: isPluginRow(row) ? keepOpenAcross(t, row, first.tool, 'add-all') : undefined,
    }));
  }
  const item = inLibrary(itemOf(row));
  if (!item && !canAdd(row) || isDiffering(row)) return null;
  const available = home.skills.tools.filter(tool => !home.skills.unread.includes(tool) && !row.cannot?.[tool] && !row.unseen?.[tool]
    && !row.switchedOff?.includes(tool) && !row.anotherWay?.[tool] && !throughPluginHere(row, tool)
    && (!item || !wantedIn(item, tool) && !row.copies[tool] && !item.applied[tool] && drawsLibrarySwitch(row, item, tool)));
  // Adding Claude's copy also covers a reader of that folder. Only an independent write can be guarded by addOnly.
  const eligible = available.filter(tool => {
    const provider = home.skills.readsFrom?.[tool];
    return row.copies[tool] || !provider || !available.includes(provider);
  });
  const only = item ? harnessIds.filter(tool => eligible.includes(tool) || !item.except.includes(tool)
    && (item.on || !home.skills.tools.includes(tool))) : eligible;
  const change = { ...rowClicks.scope(row, item, only), on: true,
    addOnly: eligible.filter(tool => !row.copies[tool] && !row.linkedCopies?.[tool]) };
  return add(eligible, () => applyDestinations(row, change, elId('open', row), t), change);
}

/** Add to all or choose a copy. Only in… uses the same pass, with the selection made before the first write. */
function addButton(t: Table, skill: ItemRow, id: string) {
  const item = itemOf(skill), tools = toolsFor(t, skill.kind);
  const question = isDiffering(skill) ? (t.view.comparing === idOf(skill) ? 'open' : 'closed') : undefined;
  return foundAddButton(skill, item, tools, {
    id, question, all: canAdd(skill) && skill.kind !== 'agents', automatic: !question && !!state.home?.sync.syncEverything,
    disabled: queueOff(kindStops(skill.kind)) || !canAdd(skill), onClick: () => flip(t, skill, true),
  });
}

/**
 * How a tool's mark looks: on there, off there, no copy, something waits or can't be read, or (`held`) a state of that tool's
 * own drawn with its glyph: kept out, switched off in its own settings, can't take it.
 */
type MarkLook = 'on' | 'off' | 'none' | 'differs' | 'waits' | 'held';

/** What a mark says in the key, by what it is (libraryrow.ts HarnessIs, and a plugin's item). */
const keyWords = {
  on: 'Has a copy', 'plugin-off': 'Off there', none: 'No copy',
  'will-sync': 'Gets a copy when sync runs next',
  taken: 'Edited, becomes the current version', 'deleted-by-hand': 'Deleted there; turns off when sync runs', leaving: 'Removed when sync runs',
  // 'off-in-ck' names an Off item's tool with no copy; drawsMark never draws it, so the key never shows these words.
  'kept-out': 'Kept out', 'off-in-ck': 'Off: Central Knot keeps it', unseen: 'Left as it is (its line says why)', 'cannot-take': TOOL_STATE_WORDS.cannot,
  'with-plugin': 'Gets it with its plugin (its line installs it)',
  'another-way': 'Has it another way, not from Central Knot', switched: 'Switched off in its own settings',
} as const;

/**
 * One tool's mark on a row: its look, what it says, and a glyph in place of the tool's own mark where something waits
 * or differs. `state`: what the tool has, as a word ("plugin", or libraryrow.ts HarnessIs), for the page's checks; `key`: its
 * entry in the key.
 */
function markOf(skill: ItemRow, tool: Tool, shortPaths = false): { look: MarkLook; words: string; glyph?: IconName; state: string; key: keyof typeof keyWords } {
  const given = throughPluginHere(skill, tool), on = !!given && pluginOnIn(state.home, skill.kind, skill).includes(tool);
  // A plugin's part turned off there loads nothing: where the tool loads a copy it has another way, its mark is that copy's.
  if (given && (on || !skill.loads?.[tool as HarnessId])) {
    return { look: on ? 'on' : 'off', state: on ? 'plugin' : 'plugin-off', key: on ? 'on' : 'plugin-off', words: `${skill.anotherWay?.[tool] ?? skill.cannot?.[tool] ?? `${names[tool]} has it through the plugin ${given.plugin}.`}${on ? '' : ' It is turned off there.'}` };
  }
  // A tool that gets it only with its plugin, which it lacks (pluginrows.ts withPluginOnly): not "can't take it".
  if (skill.getsWithPlugin?.includes(tool)) return { look: 'none', state: 'with-plugin', key: 'with-plugin', words: `${names[tool]}: not there; it gets it with the plugin ${pluginOf(skill.fromSource!.link)}, which its line installs.` };
  return libraryMark(libraryPages[skill.kind], skill, tool, shortPaths);
}

/** An item's mark for one harness: what the library's rule says of it (libraryrow.ts harnessIs), drawn with the page's looks. */
const libraryMarks: Record<HarnessIs, { look: MarkLook; key: keyof typeof keyWords; glyph?: IconName }> = {
  current: { look: 'on', key: 'on' },
  'own-copy': { look: 'on', key: 'on' },
  'kept-out': { look: 'held', key: 'kept-out', glyph: 'circle-minus' },
  none: { look: 'none', key: 'none' },
  cannot: { look: 'held', key: 'cannot-take', glyph: 'circle-slash-2' },
  'gets-it': { look: 'waits', key: 'will-sync', glyph: 'clock' },
  edited: { look: 'waits', key: 'taken', glyph: 'pencil-line' },
  'deleted-by-hand': { look: 'waits', key: 'deleted-by-hand', glyph: 'trash-2' },
  leaving: { look: 'waits', key: 'leaving', glyph: 'clock' },
  unseen: { look: 'differs', key: 'unseen', glyph: 'circle-alert' },
  'another-way': { look: 'on', key: 'another-way', glyph: 'link-2' },
};
const KEEP_CAP = /^(?:Claude Code|Copilot CLI|Codex|Pi|OpenCode|Antigravity|Central Knot)\b/;
const lowerLead = (text: string) => (KEEP_CAP.test(text) ? text : text.replace(/^./, first => first.toLowerCase()));
function libraryMark(lib: LibraryPage, skill: ItemRow, tool: Tool, shortPaths = false): ReturnType<typeof markOf> {
  const item = itemOf(skill), is = harnessIs(skill, item, tool);
  const raw = lib.say.harnessLine(skill, item, tool, names[tool]);
  const line = (shortPaths && is === 'unseen' ? shortUnseen(skill.kind, tool, raw, skill.unseen?.[tool]) : raw) || 'No copy while it is off.';
  const words = `${names[tool]}: ${lowerLead(line)}`;
  // Off: a harness with no copy while Central Knot keeps the item is off there (drawn blank: drawsMark; its words stay in the
  // row's label). A removal still owed there that it can't make just now is drawn as its row's tag says it: removed when sync runs.
  const drawn = is === 'none' && inLibrary(item) ? { look: 'off' as const, key: 'off-in-ck' as const }
    : is === 'cannot' && skill.plan?.remove.includes(tool as HarnessId) ? libraryMarks.leaving : libraryMarks[is];
  // Loaded there, but that tool's own switch turns it off: a mark of its own, whoever set the switch (libraryrow.ts `switchedOff`).
  const switched = skill.switchedOff?.includes(tool) && drawn.look === 'on' ? { look: 'held' as const, key: 'switched' as const, glyph: 'circle-off' as IconName } : undefined;
  return { ...(switched ?? drawn), state: is, words };
}

/**
 * A tool's mark drawn: the tool's own mark (or a glyph), plainly on, struck through and grey for off, faint for none. Never a
 * button. With no tool, a neutral sample for the key.
 */
function toolMark(look: MarkLook, tool: Tool | undefined, glyph?: IconName, size = 14) {
  return h(`span.tool-mark.mark-${look}`, { 'aria-hidden': 'true' }, glyph ? icon(glyph, size, look === 'differs' || look === 'waits' ? 'tone-warning' : look === 'held' ? 'tone-faint' : '') : tool ? brandMark(tool, size) : icon('blocks', size, 'sample-mark'));
}

/** Semantic keys that only repeat a tool tab's routine on/absent state (already said by its scope and switch). */
const TAB_ROUTINE_KEYS = new Set<keyof typeof keyWords>(['on', 'none', 'plugin-off']);
/**
 * Whether a mark with semantic `key` is drawn on table `t` (its row's label still says every tool's): never an Off item's own
 * (`off-in-ck`: its heading, switch and tag say Off), and on a tool's tab none of its routine states.
 */
const drawsMark = (t: Table, key: keyof typeof keyWords) => key !== 'off-in-ck' && (!t.tool || !TAB_ROUTINE_KEYS.has(key));
/** A plugin row's mark key for one tool, shared between pluginRowEl and markLegend. */
const pluginMarkKey = (row: PluginRow, tool: HarnessId): keyof typeof keyWords => (!row.copies[tool] ? 'none' : offIn(row, tool) ? 'plugin-off' : 'on');

/** Which tools' marks a row or key draws: on a tool's tab, only that tool; elsewhere, every tool the kind uses. */
const markTools = (t: Table, holds: Tool[]) => (t.tool ? holds.filter(tool => tool === t.tool) : holds);

/** A row's marks: one per tool (only this tool on a tool's tab), quiet and small, each naming its tool and what it has in its tooltip. `table`: the table's own (with ids). */
function rowMarks(t: Table, skill: ItemRow, size = 14, table = true) {
  const shown = markTools(t, toolsFor(t, skill.kind)), marks = shown.map(tool => ({ tool, ...markOf(skill, tool, !!t.tool) }));
  return h('span.tool-marks', table ? { role: 'img', 'aria-label': marks.map(mark => mark.words).join('. ') } : { 'aria-hidden': 'true' },
    inColumns(t, shown, tool => {
      const { look, words, glyph, state, key } = marks.find(each => each.tool === tool)!;
      if (!drawsMark(t, key)) return h('span.tool-mark.mark-blank', { 'aria-hidden': 'true' });
      const mark = toolMark(look, tool, glyph, size);
      if (table) mark.id = elId('cell', skill, tool);
      Object.assign(mark.dataset, { tool, state, look });
      mark.title = words;
      return mark;
    }));
}
/** A row's marks: on a tool's tab, only the marks in `holds`; elsewhere, in the table's columns with a blank where its kind cannot be in a tool. */
const inColumns = (t: Table, holds: Tool[], draw: (tool: Tool) => HTMLElement) =>
  t.tool ? holds.map(draw) : columns(t).map(tool => (holds.includes(tool) ? draw(tool) : h('span.tool-mark.mark-blank', { 'aria-hidden': 'true' })));

/** The key, behind "What the marks mean" (grouped by visual look): pinned at the Library's foot, or in a tool tab's toolbar. */
function markLegend(t: Table, list: ItemRow[], plugins: PluginRow[]) {
  if (!columns(t).length) return null;
  const seen = new Map<keyof typeof keyWords, { look: MarkLook; glyph?: IconName }>();
  for (const skill of list) for (const each of markTools(t, toolsFor(t, skill.kind))) {
    const { look, glyph, key } = markOf(skill, each);
    if (drawsMark(t, key)) seen.set(key, { look, glyph });
  }
  // A plugin's own rows: on there, or off there (no copy kept: a plugin's item has none of its own).
  for (const row of plugins) for (const each of markTools(t, toolsFor(t, kindOf(row)))) {
    const key = pluginMarkKey(row, each as HarnessId);
    if (row.copies[each as HarnessId] && drawsMark(t, key)) seen.set(key, { look: key === 'plugin-off' ? 'off' : 'on' });
  }
  const entries = (Object.keys(keyWords) as (keyof typeof keyWords)[]).filter(key => seen.has(key)).map(key => ({ key, ...seen.get(key)! }));
  const shown = [...groupBy(entries, item => `${item.look}:${item.glyph ?? ''}`).values()].map(group => ({ ...group[0]!, label: group.map(item => keyWords[item.key]).join(' / ') }));
  const keyed = h('div.legend', { 'aria-label': 'Key' }, shown.map(item => h('span.legend-item', {}, toolMark(item.look, t.tool, item.glyph), item.label)));
  if (!keyed.childElementCount) return null;
  const toggle = fold({ id: 'mark-legend', toggleId: 'mark-legend-toggle', label: 'What the marks mean', open: t.view.legendOpen, controls: 'mark-legend-body', onToggle: open => { t.view.legendOpen = open; rerender(); } });
  const body = t.view.legendOpen ? h('div.legend-band', { id: 'mark-legend-body' }, keyed) : undefined;
  return { toggle, body };
}

/** One row: its switch (in Select's mode, its tick), its name, a mark per tool, and the chevron that opens its details. */
function row(t: Table, skill: ItemRow, heading: Role) {
  const id = idOf(skill), open = t.view.comparing === id, fileOpen = t.view.openFile?.id === id && !t.view.openFile.occurrenceId, when = dated(t);
  const scope = t.selectable || t.tool && !drawnAsAdd(skill) ? null : destinations(skill, '', t);
  const live = t.tool && heading !== 'results' ? sectionOf(t, skill) : heading, moved = live !== heading, movedOn = moved && live === 'on';
  return openBox(
    h(`div.ov-row.ov-switch-row${takeFlash(id) ? '.row-flash' : ''}${skill.on ? '' : '.unmanaged'}${open ? '.open' : ''}${fileOpen ? '.ov-file-anchored' : ''}${moved ? `.ov-row-moved${movedOn ? '.ov-row-moved-on' : ''}` : ''}${when ? '.ov-dated' : ''}${t.used ? '.ov-usage' : ''}${tickedLook(t, skill)}`, { role: 'row', 'data-key': id, 'aria-expanded': String(open), onclick: rowClick(t, skill) },
      h('div.ov-managed', { role: 'cell' }, t.selectable ? tickOf(t, skill) : itemSwitch(t, skill)),
      nameCell(t, skill, differs(skill), heading),
      when ? whenCell(skill) : null,
      t.used ? usedCell(t, skill, heading) : null,
      scope ? h('div.ov-destination', { role: 'cell' }, scope) : null,
      h('div.ov-marks', { role: 'cell' }, open && !fileOpen && !differs(skill) ? null : rowMarks(t, skill)),
      h('div.ov-open', { role: 'cell' }, openButton(t, skill))),
    open && underRow(t, id) ? openedPart(t, skill, 'row') : null,
    fileOpen && !open ? rowFilePanel(t, skill, false, undefined, true) : null,
  );
}

// ---------- Usage, collected when a home opens and on Update (app.ts collectUsage; usagerow.ts says what it means for a row) ----------

/** The usage reading on show: the last one collected for this home, kept while another runs; none after a reading that failed. The item lists and the Overview read it. */
export const usageOnShow = () => (state.usage.state === 'failed' ? undefined : state.usage.data);
/** A home's first reading runs (none on show yet): what a reading fills holds its room meanwhile, here and on the Overview. */
export const firstReadingRuns = () => state.usage.state === 'reading' && !state.usage.data;
/** The reading on the Library (never on a harness's tab). */
const reading = (t: Table) => (t.tool ? undefined : usageOnShow());
/** A row's item as its kind's view has it (types.ts LibraryFacts), whose names in each tool usagerow.ts matches. */
const factsOf = (skill: ItemRow) => (state.home ? kindSource(state.home, skill.kind).facts.find(facts => facts.key === skill.key) : undefined);
/** What each tool the reading read says of a row's item (usagerow.ts allSay): a use in a tool not managed here counts too. */
function usageOf(t: Table, row: ItemRow | PluginRow): ToolSays[] {
  const read = reading(t), facts = usageFactsOf(row);
  return read && facts ? allSay(read, partOfPage[kindOf(row)], facts) : [];
}
/** A row's item as usagerow.ts reads it: its kind's view's facts, or a plugin's row's (usagerow.ts pluginRowFacts). */
const usageFactsOf = (row: ItemRow | PluginRow): UsageFacts | undefined => (isPluginRow(row) ? pluginRowFacts(row) : factsOf(row));

/** While a home's first reading runs, on the Library: its rows' cells and an opened row's lines hold their room, empty or saying so. */
const firstReading = (t: Table) => !t.tool && firstReadingRuns();

/**
 * At the right end of the Library's foot line (beside What the marks mean): when usage was collected ("Collected 8:44 AM",
 * "· no sessions yet" where no tool keeps any), or that it is being collected, and the one button that collects it: Collect
 * usage statistics until a reading is on show, Update usage statistics after. Its click opens the band under the toolbar (usageBand).
 */
function usageControls(t: Table) {
  if (t.tool) return null;
  const collecting = state.usage.state === 'reading', read = reading(t), today = read && new Date(read.at).toDateString() === new Date().toDateString();
  const when = collecting ? ['Collecting…'] : read ? [`Collected ${today ? clockTime(read.at) : dayWords(read.at)}`, read.tools.every(each => !each.sessions && !incompleteHistory(each)) ? ' · no sessions yet' : ''] : [];
  const verb = read ? 'Update' : 'Collect';
  const go = button({ variant: 'outline', size: 'micro', label: `${verb} usage statistics`, id: 'collect-usage',
    disabled: collecting && 'Usage statistics are being collected.', onclick: () => { void collectUsage({ asked: true }); } });
  return [when.length ? h('span.apply-state', { id: 'usage-when' }, when) : null, go];
}

/** What the band says of a reading that failed; one collected by itself that fails is said in the status bar (app.ts collectUsage). */
export const usageNotCollected = 'Usage statistics couldn’t be collected: the tools’ session history couldn’t be read.';
/**
 * The band under the toolbar, while it is open (app.ts state.usageBand: an Update's click opens it, its close button closes
 * it): what collecting does while it collects, that it was collected, or that it couldn't be. Its three
 * sentences share one place, the others kept but not shown, so the band is as high in each and no row moves when a reading
 * lands. Closed, nothing is lost: the time is beside the button, each tool's reach in the chip's band (unusedBand), and each
 * tool's figure, or why it can't say, in an opened row (usageLine).
 */
function usageBand(t: Table) {
  if (t.tool || !state.usageBand) return null;
  const now = state.usage.state === 'reading' ? 0 : state.usage.state === 'failed' || !state.usage.data ? 2 : 1;
  const sentences = ['Collecting usage statistics: reading the tools’ own session history on this computer. Nothing leaves it.',
    'Usage statistics collected from the tools’ own session history on this computer. Nothing left it.',
    usageNotCollected];
  return h('div.band.band-quiet.usage-line', { role: 'status', id: 'usage-line' }, icon('history', 14, 'tone-muted'),
    h('span.band-text.band-stack', {}, sentences.map((words, index) => h(`span${index === now ? '' : '.band-unshown'}`, {}, words))),
    closeButton(() => { state.usageBand = false; rerender(); }, { id: 'usage-line-close', label: 'Close this line about usage statistics', title: 'Close' }));
}

/** How far back each tool's history goes (usagerow.ts toolHistories). A tool's phrase never wraps inside. */
function reachWords(read: UsageReading) {
  const back = (each: ToolHistory) => (each.goes === 'unread' ? 'not read' : each.goes === 'partial' ? 'partly read'
    : each.goes === 'none' ? 'no sessions found' : each.goes === 'from' ? `only since ${dayWords(each.from)}` : `${USAGE_DAYS} days or more`);
  const tools = state.home ? toolHistories(read, state.home) : [];
  return tools.length ? `History read: ${tools.map(each => `${names[each.tool]}, ${back(each)}`.replace(/ /g, '\u00a0')).join('; ')}.` : '';
}

/** Whether Turn N off everywhere leaves a row to its own row (usagerow.ts leftToItsRow). */
const skippedByTurnOff = (row: ItemRow) => {
  const facts = factsOf(row);
  return !!facts && leftToItsRow(facts);
};

/** A row's usage figure (usagerow.ts figureFor) from the Library's reading on show. */
const figureOf = (t: Table, row: ItemRow | PluginRow) => {
  const read = reading(t), facts = usageFactsOf(row), kind = kindOf(row);
  return read && facts ? figureFor(read, partOfPage[kind], facts, toolsFor(t, kind) as HarnessId[]) : undefined;
};
/**
 * A row's Used cell words and hover sentence (empty when the cell has no words): under Most used, sessions alone; under Last
 * used — or with the "No use seen in 30 days" filter on (`inUnused`), under every Sort — recency alone; under Name (also
 * passed for Find's Best match) or Last updated, nothing for a used row. Unused rows keep "no use seen" (with the window or
 * date whole on hover) and unknown rows keep faint "use unknown" under every Sort.
 */
export function usedCellWords(figure: RowFigure, order: RowOrder, inUnused = false, hasOlder = false): { text: string; hover: string } {
  if (!figure) return { text: 'use unknown', hover: 'No tool that has it on can tell whether it was used.' };
  if ('noneSeen' in figure) {
    const hover = figure.since ? `No use seen · records from ${dayWords(figure.since)}.` : `No use seen in ${USAGE_DAYS} days.`;
    return { text: hasOlder ? 'no recent use seen' : 'no use seen', hover };
  }
  const when = sinceThen(Date.parse(figure.used));
  const sessions = plural(figure.sessions, 'session');
  const text = inUnused || order === 'used' ? when : order === 'most-used' ? sessions : '';
  return { text, hover: text ? `${sentence(`used ${when} · ${sessions}`)}.` : '' };
}
/** Short label, hover sentence and single matched plugin (if one) for an unused row skipped by bulk Turn off because a plugin provides or owns it. */
function unusedPluginSkip(row: ItemRow): { label: string; note: string; plugin?: string; from: boolean } {
  const fromPlugin = row.fromSource ? pluginOf(row.fromSource.link) : undefined;
  const byPlugin = new Map<string, HarnessId[]>();
  for (const [tool, given] of Object.entries(row.plugin ?? {}).sort(([first], [second]) => byToolOrder(first as HarnessId, second as HarnessId))) {
    if (given) (byPlugin.get(given.plugin) ?? byPlugin.set(given.plugin, []).get(given.plugin)!).push(tool as HarnessId);
  }
  const copies = [...byPlugin.entries()].map(([plugin, tools]) => `${plugin} in ${toolsInWords(tools)}`);
  if (!fromPlugin) {
    const sole = byPlugin.size === 1 ? [...byPlugin.keys()][0] : undefined;
    return { label: sole ? `Also in ${sole}` : 'Also in a plugin', note: `${copies.length ? `Also in ${andList(copies)}` : 'Also in a plugin'}. Review it on its own row.`, plugin: sole, from: false };
  }
  const ownTools = byPlugin.get(fromPlugin), extra = [...byPlugin.entries()].filter(([plugin]) => plugin !== fromPlugin).map(([plugin, tools]) => `${plugin} in ${toolsInWords(tools)}`);
  const from = `From ${ownTools ? `${fromPlugin} in ${toolsInWords(ownTools)}` : fromPlugin}.`;
  return { label: 'From a plugin', note: `${from}${extra.length ? ` Also in ${andList(extra)}.` : ''} Review it on its own row.`, plugin: fromPlugin, from: true };
}
function usedCell(t: Table, row: ItemRow | PluginRow, heading: Role) {
  if (!reading(t)) return h('div.ov-used.ov-used-pending', { role: 'cell' });
  const figure = figureOf(t, row);
  const facts = usageFactsOf(row);
  const on = facts ? onIn(facts, toolsFor(t, kindOf(row)) as HarnessId[]) : [];
  if (!figure && facts && !on.length) return h('div.ov-used', { role: 'cell' });
  const open = isOpenId(t.view, idOf(row));
  if (!open && !searching(t) && chosenOrder(t) === 'name' && t.view.filter !== 'unused'
    && (heading === 'found' || heading === 'plugins' || heading === 'off') && (!figure || 'noneSeen' in figure)) {
    return h('div.ov-used', { role: 'cell' });
  }
  const says = usageOf(t, row);
  const { text, hover } = usedCellWords(figure, searching(t) ? 'name' : chosenOrder(t), t.view.filter === 'unused', lastUse(says) !== undefined);
  if (t.view.filter === 'unused' && !t.selectable && !isPluginRow(row) && inUnusedChip(t, row) && skippedByTurnOff(row)) {
    const { label, note } = unusedPluginSkip(row), open = t.view.comparing === idOf(row);
    const toggleRow = h('button.inline-link.ov-used-open', {
      type: 'button', id: elId('used-open', row), 'aria-expanded': String(open),
      'aria-label': `${open ? 'Close' : 'Open'} details for ${nameOf(row)}`,
      onclick: (event: Event) => { event.stopPropagation(); openRow(t, row); },
    }, open ? 'Close row' : 'Open row');
    return h('div.ov-used.ov-used-skip', { role: 'cell', title: [hover, note].filter(Boolean).join(' ') },
      h('span.ov-used-skip-text', {}, label), toggleRow);
  }
  const whyOpen = !open && (figure ? 'each tool’s figure' : on.some(tool => !!usageLineWords(says.find(each => each.tool === tool))?.unread) ? 'why' : '');
  const title = text ? (whyOpen ? `${hover} Open the row for ${whyOpen}.` : hover) : undefined;
  return h(`div.ov-used${figure ? '' : '.ov-used-faint'}`, { role: 'cell', ...(title ? { title } : {}) }, text || null);
}

/**
 * Whether this page draws the Used column: while a home's first reading runs (its room held, the cells empty), and once a reading
 * is on show where some row here has a figure (usagerow.ts KindUsage figured). A page where every row would say "use unknown" (no
 * tool that has its items on keeps sessions here, say) shows none; each opened row still says why. Asked once per draw of the
 * table (itemsTable: the table's `used`).
 */
function usedColumn(t: Table) {
  if (firstReading(t)) return true;
  return kindParts(t).some(part => !!part.usage?.figured);
}

/** The reading on show in sum (usagerow.ts usageSummary), worked out again only when the reading or the home's view changes: the item lists and the Overview read this one. */
let summed: { read: UsageReading; home: HomeView; sum: UsageSummary } | undefined;
export function usageSums(): UsageSummary | undefined {
  const read = usageOnShow(), home = state.home;
  if (!read || !home) return undefined;
  if (summed?.read !== read || summed.home !== home) summed = { read, home, sum: usageSummary(read, home) };
  return summed.sum;
}
/** A kind's items in the reading's sum, in a table: whether it has a Used column, the "No use seen in 30 days" chip's lists and what its band leaves out. */
const kindUsage = (t: Table, kind: PageKind): KindUsage | undefined => (reading(t) ? usageSums()?.kinds[kind] : undefined);
/** Whether a row is in the "No use seen in 30 days" chip. */
const inUnusedChip = (t: Table, skill: ItemRow) => !!kindUsage(t, skill.kind)?.noUseSeen.includes(skill.key);
/** How many items the "No use seen in 30 days" chip holds across `kinds`, for the Library and the Overview alike. */
export function unusedCount(kinds: readonly PageKind[]): number {
  const sum = usageSums();
  return sum ? kinds.reduce((total, kind) => total + sum.kinds[kind].noUseSeen.length, 0) : 0;
}

/**
 * The chip's band: one line with the count (with own-row wording when every row is a plugin's; a plugin's row it skips says so on the row),
 * any managed tool whose history was not read at all, a keyboard-accessible "What’s counted" disclosure (three lines:
 * history read, what is not seen from here, and excluded new/found items) and "Turn N off everywhere". When the current
 * kind runs out while other kinds still have unused items, names the rest with a segment button ("Show Agents" or
 * "Show all N"). When From and No use seen together leave nothing, keeps both clears beside their words without Turn off or
 * Show other; otherwise no band on a tool's tab, on All with nothing shown, on a Find miss, or when pinned rows alone hold the
 * chip on with no other kinds left.
 */
function unusedBand(t: Table, shown: ItemRow[]) {
  const read = reading(t), home = state.home, sums = kindParts(t).flatMap(({ kind, usage }) => (usage ? [{ kind, sum: usage }] : []));
  if (!read || !home || !sums.length) return null;
  const from = fromActive(t);
  const clearUnused = () => {
    relist(t, { filter: 'all' });
    document.getElementById('library-filter')?.focus({ preventScroll: true });
  };
  const includeUsed = () => button({ variant: 'outline', size: 'micro', label: 'Show all', id: 'unused-clear', attrs: { 'aria-description': `Clear the no use seen in ${USAGE_DAYS} days filter` }, onclick: clearUnused });
  const shell = (lead: string, action: HTMLElement | null, extra?: HTMLElement, more?: HTMLElement | null) =>
    h('div.band.usage-band', { role: 'status', id: 'unused-band' },
      icon('history', 14, 'tone-muted'),
      h('span.band-text', {}, from, h('span.usage-part', {}, h('span.usage-lead', {}, lead), h('span.usage-tail', {}, extra ?? null, includeUsed()))),
      action, more ?? null);
  if (!shown.length) {
    if (from) return shell(`0 with no use seen in ${USAGE_DAYS} days.`, null);
    const current = segment();
    if (t.tool || current === 'all' || t.view.find.trim()) return null;
    const other = heldKinds(home).filter(kind => kind !== current)
      .map(kind => ({ kind, count: segmentCount(t, kind) })).filter(each => each.count > 0);
    if (!other.length) return null;
    const total = other.reduce((sum, each) => sum + each.count, 0);
    const rest = andList(other.map(({ kind, count }) => plural(count, kindNouns[kind].one, kindNouns[kind].many)));
    const lead = `No unused ${kindNouns[current].many} left. ${rest} ${total === 1 ? 'has' : 'have'} no use seen in ${USAGE_DAYS} days.`;
    const target = other.length === 1 ? other[0]!.kind : 'all';
    const label = other.length === 1 ? `Show ${kindNouns[other[0]!.kind].title}` : `See ${total} in All kinds`;
    return shell(lead, button({ variant: 'outline', size: 'micro', label, id: 'unused-show-other', onclick: pickSegment(target) }));
  }
  // How many, in the nouns of the kinds counted ("3 skills", or "3 items" of several kinds: words.ts rowNouns).
  const counted = (rows: { kind: PageKind }[]) => { const { one, many } = rowNouns(rows.map(row => row.kind)); return plural(rows.length, one, many); };
  const left = (pick: (sum: KindUsage) => unknown[]) => sums.flatMap(({ kind, sum }) => pick(sum).map(() => ({ kind })));
  const off = toTurnOff(shown);
  const fresh = left(sum => sum.tooNew), found = left(sum => sum.foundNoneSeen);
  const unread = toolHistories(read, home).filter(each => home.sync.managed.includes(each.tool) && each.goes === 'unread').map(each => each.tool);
  // The page's tools that record a kind only sometimes ('seen'), or never (no entry), merged per tool.
  const caveats = read.tools.filter(each => each.sessions && !each.unread).flatMap(each => {
    const of = (how: 'seen' | undefined) => sums
      .filter(({ kind }) => toolsFor(t, kind).includes(each.tool) && each.tells[partOfPage[kind]] === how)
      .map(({ kind }) => kindNouns[kind].many);
    const seen = of('seen');
    const none = of(undefined);
    const bits = [seen.length ? `always record ${orList(seen)}` : '', none.length ? `record ${orList(none)}` : ''].filter(Boolean);
    return bits.length ? [`${names[each.tool]} doesn’t ${bits.join(' and doesn’t ')}`] : [];
  });
  const excluded = [
    fresh.length ? `${counted(fresh)} under ${USAGE_DAYS} days old` : '',
    found.length ? `${counted(found)} with no use seen, not yet in Central Knot` : '',
  ].filter(Boolean);
  const skippedRows = shown.filter(skippedByTurnOff), afterBulk = !!state.outcome?.unusedLeft?.some(left => shown.some(row => sameRow(left, row)));
  const sole = !off.length && shown.length === 1 ? unusedPluginSkip(shown[0]!) : undefined;
  const lead = [
    off.length ? `${shown.length} with no use seen in ${USAGE_DAYS} days.`
      : sole ? `1 with no use seen in ${USAGE_DAYS} days: ${nameOf(shown[0]!)} ${sole.plugin ? `${sole.from ? 'is from' : 'also comes with'} ${sole.plugin}` : 'also comes with plugins'}${afterBulk ? ', so it was left' : ''}.`
        : `${shown.length} with no use seen in ${USAGE_DAYS} days${afterBulk ? ': plugin-related items were left' : ''}.`,
    unread.length ? `Use in ${toolsInWords(unread)} not counted.` : '',
  ].filter(Boolean).join(' ');
  const open = t.view.unusedCounted;
  const toggleCounted = h('button.inline-link.usage-counted-toggle', {
    type: 'button', id: 'unused-counted-toggle', 'aria-expanded': String(open), ...(open ? { 'aria-controls': 'unused-counted' } : {}),
    onclick: () => {
      t.view.unusedCounted = !open;
      rerender();
    },
  }, 'What’s counted', icon(open ? 'chevron-down' : 'chevron-right', 12));
  const more = [
    reachWords(read),
    `Not seen from here: ${['uses on another computer or in tools not read', ...caveats].join('; ')}.`,
    excluded.length ? `Not counted: ${excluded.join('; ')}.` : '',
  ].filter(Boolean);
  const clicks = theseOff(off), forecast = () => clicks.filter(click => !kindStops(click.kind));
  const turn = off.length ? button({ variant: 'outline', size: 'micro', label: `Turn ${off.length} off everywhere`, id: 'turn-unused-off',
    // The home's gate: a kind whose own record stops its writes is skipped and named by the click (app.ts applyByKind), and not forecast.
    disabled: writeOff(homeStops()) || state.usage.state === 'reading', attrs: endsOnHover('', forecast), onclick: () => turnTheseOff(clicks, skippedRows.map(rowKey)) }) : null;
  // What the button skips, as each row's Used cell says it (unusedPluginSkip): one by name and its plugin, several by count with
  // their names on hover. Its own label already says how many it turns off.
  const one = skippedRows.length === 1 ? unusedPluginSkip(skippedRows[0]!) : undefined;
  const skips = one ? `Skipped: ${nameOf(skippedRows[0]!)} (${one.from ? 'from' : 'also in'} ${one.plugin ?? 'plugins'})` : `Skipped: ${skippedRows.length} in plugins`;
  const skipsWhy = one ? skips : `${fewNames(skippedRows.map(nameOf))} are skipped: each comes with a plugin; its own row says which.`;
  const scope = turn && skippedRows.length ? h('span.usage-scope', { id: 'unused-scope', title: skipsWhy }, skips) : null;
  return shell(lead, scope ? h('span.band-act.usage-act', {}, scope, turn) : turn, toggleCounted, open ? h('div.usage-more', { id: 'unused-counted' }, more.map(line => h('p', {}, line))) : null);
}

/** The rows Turn these off takes of those the chip shows: all but a plugin's items and items linked to a plugin, each left to its own row (usagerow.ts leftToItsRow). */
export const toTurnOff = (shown: ItemRow[]) => shown.filter(row => !skippedByTurnOff(row));

/**
 * One click per kind over `rows`, each row's change made by `change`, for app.ts applyByKind, whose `said` words the whole (each
 * click's own is empty): Turn these off (turnTheseOff), and Select's Delete, Turn on and Turn off of many (deleteTicked, turnTicked).
 */
const clicksByKind = (rows: ItemRow[], change: (row: ItemRow) => Change): Click[] => KINDS.map(kind => rows.filter(row => row.kind === kind)).filter(list => list.length)
  .map(list => ({ kind: list[0]!.kind, items: list.map(nameOf), rows: list.map(rowKey), regroups: true, changes: list.map(change), said: '' }));
/** A row's change as one of its clicks makes it (libraryrow.ts rowClicks), from its item now. */
const changeBy = (make: (row: ItemRow, item: ReturnType<typeof itemOf>) => Change) => (row: ItemRow) => make(row, itemOf(row));
/** Turn these off's clicks over `rows`, each row's own Off: built once, for the click (turnTheseOff) and what it would end. */
export const theseOff = (rows: ItemRow[]) => clicksByKind(rows, changeBy(rowClicks.off));
/** A row's switch's click now, or its Add's: Off while it is On, else On (its own click is built in its turn, by the same maker: turnOn, turnOff). */
const switchClicks = (skill: ItemRow) => [{ kind: skill.kind, changes: [changeBy(libraryPlace(itemOf(skill)) === 'on' ? rowClicks.off : rowClicks.on)(skill)] }];
/**
 * The names of the profiles in use `clicks` would end, from the very changes they send (profileplan.ts endedByChanges; none projected
 * for no change), `may` while other clicks still wait or run, whose writes the view doesn't hold yet, and the profile then named
 * `<Profile> · changed` where one would be (words.ts Ending); undefined for none.
 */
function endsOf(clicks: Pick<Click, 'kind' | 'changes'>[]): Ending | undefined {
  const changes = clicks.flatMap(click => click.changes.map(change => ({ kind: partOfPage[click.kind], change })));
  const { ended, changed } = state.home && changes.length ? endedByChanges(state.home, changes) : { ended: [] };
  if (!ended.length) return undefined;
  return { names: ended.map(profile => profile.name), may: !!acting(), ...(changed ? { changed: changed.name } : {}) };
}
/** What `clicks` would end, as a control's hover (after `label`) and its description (via `described` when `aria-describedby` already carries another card), worked out as the pointer or the focus comes to it. */
export const endsOnHover = (label: string, clicks: () => Pick<Click, 'kind' | 'changes'>[], described?: { id: string; node: HTMLElement; base: string }) => {
  const say = ({ currentTarget: node }: Event) => {
    if ((node as HTMLButtonElement).disabled) return;
    // Its words start with the profile's name (as typed), or, where it would then be `<Profile> · changed`, with "the profile".
    const ending = endsOf(clicks()), stops = ending && profileStops(ending), more = stops ? `${ending.changed ? sentence(stops) : stops}.` : '';
    (node as HTMLElement).setAttribute('title', [label, more].filter(Boolean).join(' '));
    if (described) { described.node.replaceChildren(more); (node as HTMLElement).setAttribute('aria-describedby', more ? `${described.base} ${described.id}` : described.base); }
    else (node as HTMLElement).setAttribute('aria-description', more);
  };
  return { onmouseenter: say, onfocus: say };
};
/**
 * Turn these off, over rows of any kinds (its clicks: theseOff): each kind's rows one click with each row's own Off (libraryrow.ts rowClicks.off), the
 * kinds in turn (app.ts applyByKind: a kind that refuses is skipped and named), with one Undo that puts them all back. Its words
 * name the rows that went through (what didn't is said first: app.ts applyByKind; a row's kind named where another kind shares its
 * name: words.ts rowNames), then any tools still reading them another way (from applyByKind's stillRead).
 */
export function turnTheseOff(clicks: Click[], unusedLeft?: RowKey[]) {
  void applyByKind(clicks, (off, stayed) => {
    const { one, many } = rowNouns(off.map(row => row.kind));
    return [`Turned off ${plural(off.length, one, many)} with no use seen in the last ${USAGE_DAYS} days: ${fewNames(rowNames(off))}.`,
      ...stayed].join(' ');
  }, { unusedLeft });
}

/**
 * One tool's usage for an opened row (one rule for library and plugin lines): recent use (`used 2 days ago · 28 sessions`) and
 * older recorded dates (`last used 5 weeks ago`) stay inline with the decorative clock; unread faults drop `use unknown` from the
 * line (keeping `last used …` when dated) and report `unread` for the tool label's hover and focusable card.
 */
function usageLineWords(says: ToolSays | undefined, offEverywhere = false): { text?: string; dated: boolean; unread?: string } | undefined {
  const last = says?.last ? `last used ${sinceThen(Date.parse(says.last))}` : '';
  if (says?.sessions) {
    const skipped = says.skipped ? ` · ${plural(says.skipped, 'session file')} couldn’t be read` : '';
    return { text: `used ${sinceThen(Date.parse(says.last!))} · ${plural(says.sessions, 'session')}${skipped}`, dated: true };
  }
  if (says?.cantSay === 'unread') {
    const reason = says.skipped ? `${plural(says.skipped, 'session file')} couldn’t be read` : 'its sessions couldn’t be read';
    return { ...(last ? { text: last } : {}), dated: !!last, unread: reason };
  }
  if (offEverywhere) return undefined;
  if (last) return { text: last, dated: true };
  return undefined;
}
/**
 * One tool's figure for a row in its opened details (usageLineWords): inline text when present (decorative clock on dated lines
 * only, never a button) plus any unread-usage reason for `toolLabel`.
 */
function usageState(t: Table, row: ItemRow | PluginRow, tool: Tool, offEverywhere = false): { el: HTMLElement | null; unread?: string } {
  const id = elId('usage', row, tool);
  if (firstReading(t)) return { el: h('span.details-usage', { id }, 'Collecting usage statistics…') };
  const facts = reading(t) ? usageFactsOf(row) : undefined;
  if (!facts) return { el: null };
  const says = usageOf(t, row).find(each => each.tool === tool);
  const shown = usageLineWords(says, offEverywhere);
  return { el: shown?.text ? h('span.details-usage', { id }, shown.dated ? icon('history', 12, 'tone-muted') : null, shown.text) : null, unread: shown?.unread };
}
/** A tool's label on an opened-row line; when its usage couldn't be read, carries a dotted-underlined focusable infoMark card on the tool name. */
function toolLabel(row: ItemRow | PluginRow, tool: Tool, unread?: string) {
  const tip = unread ? `${names[tool]}’s use couldn’t be read: ${unread}.` : undefined;
  if (!tip) return h('span.details-tool-label', {}, brandMark(tool, 14), h('strong', {}, names[tool]));
  const mark = infoMark(elId('usage-unread', row, tool), `${names[tool]} usage`, tip, { face: h('strong', {}, names[tool]), look: 'line-word' });
  return h('span.details-tool-label', { 'data-info-block': true }, brandMark(tool, 14), mark);
}
/** A tool's words on its line (what it says, its usage), wrapping without clipping. */
const toolSays = (line: HTMLElement, usage: HTMLElement | null) => h('span.details-tool-says', {}, line, usage);
/** In an opened row, a use seen in a tool this page doesn't show (not managed here), which counts in the row's figure too. */
const usageElsewhere = (t: Table, skill: ItemRow) => usageOf(t, skill).filter(each => !toolsFor(t, skill.kind).includes(each.tool) && each.sessions).map(each =>
  h('p.details-usage', { id: elId('usage', skill, each.tool) }, icon('history', 12, 'tone-muted'),
    `${names[each.tool]}, not managed here: used ${sinceThen(Date.parse(each.last!))} · ${plural(each.sessions, 'session')}`));

// ---------- The order of the rows under each heading ----------

/** The flags (flags.ts) that remember a non-default Sort on the Library: one choice, kept.
 * Where more than one of the three flags is set, the first in `orderFlags` wins. */
const orderFlags: Record<Exclude<RowOrder, 'name'>, string> = { 'most-used': 'ck-items-by-most-used', used: 'ck-items-by-last-used', updated: 'ck-items-by-last-updated' };
const orderLabels: Record<RowOrder, string> = { name: 'Name', updated: 'Last updated', used: 'Last used', 'most-used': `Most used (${USAGE_DAYS} days)` };
/** The saved Sort choice on the Library (orderFlags), defaulting to Name when no flag is set. */
const savedOrder = (): RowOrder => (Object.entries(orderFlags) as [RowOrder, string][]).find(([, flag]) => readFlag(flag))?.[0] ?? 'name';
/** The order of the rows under each heading (itemrow.ts inOrder): on the Library, the one a way in asked for this visit (View askedOrder), else the one chosen; by name on a harness's tab. */
const chosenOrder = (t: Table): RowOrder => (t.tool ? 'name' : t.view.askedOrder?.order ?? savedOrder());
/** A row's usage on a table, for Last used and Most used (itemrow.ts inOrder): newest use at any time, and the sessions its Used cell shows. */
const usageIn = (t: Table) => (skill: ItemRow): RowUsage => {
  const figure = figureOf(t, skill);
  return figure && 'used' in figure ? { sessions: figure.sessions, at: Date.parse(figure.used) } : { at: lastUse(usageOf(t, skill)) };
};
/**
 * A reading about to land moves no row (app.ts collectUsage calls this once its answer is known to be kept, before the slot takes
 * it). A reading moves rows only through a usage order (Last used, Most used: itemrow.ts byUsage) or the "No use seen" chip, so
 * while the list on screen goes by one or that chip is on, each of its rows is pinned where it is now (itemrow.ts Pinned), as its
 * own switch would pin it (flip): its cell fills in place, and the new order is drawn when the pins are let go (app.ts pinnedRows:
 * another list or none drawn, Refresh, or Put in order: rowsHeld).
 */
export function holdOrder() {
  const t = useTableShown();
  if (!t) return;
  // While the Library's Find has text, its rows go by best match, which a reading doesn't change: only the chip can move them.
  if (searching(t)) { if (t.view.filter === 'unused') holdFound(t); return; }
  const order = chosenOrder(t);
  if (!byUsage(order) && t.view.filter !== 'unused') return;
  const pins = pinnedHere(t);
  for (const skill of filesView(t) ? rowsIn(t) : rowsIn(t).filter(each => picked(t, each))) {
    pin(pins, idOf(skill), sectionOf(t, skill), rankIn(skill, order, itemOf, usageIn(t)));
  }
}
/** Whether each row says when it was last updated: while the rows go by it (not while the Library's Find has text: they go by best match). */
const dated = (t: Table) => chosenOrder(t) === 'updated' && !searching(t);
const PUT_IN_ORDER_TIP = 'Moves the rows you just changed under their new headings.';
/** Held-width slot for "Put in order" in the Library's and tool tab's toolbar so its resting reserve blends into open whitespace with 0 px shift. */
function orderPutSlot(t: Table) {
  const put = rowsHeld(t)
    ? h('button.inline-link.order-put', {
      type: 'button', id: 'put-in-order', title: PUT_IN_ORDER_TIP, 'aria-description': PUT_IN_ORDER_TIP,
      onclick: () => {
        passFocus('put-in-order', t.tool ? ['item-from', 'find'] : searching(t) ? ['library-filter', 'find'] : ['item-order', 'library-filter', 'find']);
        unpin();
        rerender();
      },
    }, 'Put in order')
    : null;
  const room = h('span.order-put-room.band-unshown', { 'aria-hidden': 'true' }, 'Put in order');
  return h('span.order-slot.band-stack', {}, put, room);
}
/** The choice of order on the Library: Sort stays always visible immediately before the select; while a visiting order overrides the saved Sort, the select is tinted and its hover says so. */
function orderChoice(t: Table) {
  if (t.tool) return null;
  const choose = (event: Event) => {
    const value = (event.target as HTMLSelectElement).value;
    for (const [key, flag] of Object.entries(orderFlags)) writeFlag(flag, value === key);
    t.view.askedOrder = undefined;
    rerender();
  };
  const order = chosenOrder(t);
  const option = (value: RowOrder) => h('option', { value, selected: order === value }, orderLabels[value]);
  // While the Library's Find has text: Best match, greyed, its tooltip saying why.
  const best = searching(t);
  const options = best ? [h('option', { value: 'best', selected: true }, 'Best match')]
    : (['name', 'updated', 'used', 'most-used'] as RowOrder[]).map(option);
  const saved = savedOrder();
  const hasVisit = !!t.view.askedOrder && t.view.askedOrder.order !== saved;
  const visiting = !best && hasVisit;
  const visitNote = visiting ? `${orderLabels[order]} for this visit. Your saved Sort is ${orderLabels[saved]}.` : undefined;
  const barTitle = best
    ? (hasVisit ? `Best match while Find has text; ${orderLabels[order]} for this visit comes back when Find is cleared` : 'Best match while Find has text; the Sort you chose comes back when Find is cleared')
    : visitNote ?? 'The order of the rows under each heading';
  return h('span.order', { title: barTitle },
    h('label.order-word', { for: 'item-order' }, 'Sort'),
    h(`span.select.select-bar${visiting ? '.order-visiting' : ''}`, {},
      h('select', { id: 'item-order', 'aria-label': 'Sort by', title: best ? undefined : visitNote ?? 'Sort by', 'aria-description': visitNote, disabled: best, onchange: choose }, options),
      best ? null : icon('chevrons-up-down', 14)));
}
/**
 * The heading and id of each visible row as drawn, heading by heading, given the rows pinned on it (none: each row under its own
 * heading, in the order Sort names), as itemsTable draws them. On the Library while its Find has text, its one list (foundRows;
 * none pinned: best first).
 */
const listedIds = (t: Table, pins: Pinned<Role>) => (searching(t) ? foundRows(t, pins).map(idOf) : (['on', 'found', 'unread', 'away', 'off'] as Role[]).flatMap(role =>
  inOrder(rowsIn(t).filter(skill => (picked(t, skill) || pins.rows.has(idOf(skill))) && matchesFind(t, skill) && placeIn(pins, idOf(skill), sectionOf(t, skill)) === role), chosenOrder(t), itemOf, usageIn(t), pins).map(skill => `${role}:${idOf(skill)}`)));
/**
 * Whether rows on this list are held where they were (a row's switch pinned it, pinRow, or a usage reading as it landed,
 * holdOrder), so that putting them in order would move one: the one place that says so. Put in order lets them go (orderPutSlot in the Library's and tool tab's toolbar).
 */
const rowsHeld = (t: Table) => pinnedHere(t).rows.size > 0 && listedIds(t, pinnedHere(t)).join('\n') !== listedIds(t, noPins()).join('\n');
/** A row's time while the rows go by it: how long ago (itemrow.ts lastUpdated), the day and time in its tooltip; empty with none. */
function whenCell(skill: ItemRow) {
  const at = lastUpdated(skill, itemOf(skill));
  if (at === undefined) return h('div.ov-when', { role: 'cell' });
  return h('div.ov-when', { role: 'cell', title: `Last updated ${dayAndTime(new Date(at).toISOString())}` }, sinceThen(at));
}

const PLUGIN_HEADING_CARD = 'Installed with their plugin, not copied. Open a row for the controls each tool has.';
function offCard(readersNote = ''): string {
  const out = leftOutTools();
  const left = out.length ? `; ${andList(out.map(tool => names[tool]))}, left out, ${out.length === 1 ? 'keeps whatever it has' : 'keep whatever they have'}` : '';
  return [`Kept in Central Knot with its versions, switched off. Where a tool still has it, its row says so${left}.`, readersNote].filter(Boolean).join(' ');
}

const roleLabel = (t: Table, role: Role) => (role === 'away' ? `Not in ${names[t.tool!]}` : role === 'unread' ? 'Couldn’t read' : role === 'plugins' ? t.kinds.length === 1 && t.kinds[0] === 'skills' ? 'From plugins' : 'Only through a plugin'
  : placeNames[role === 'on' ? 0 : role === 'found' ? 1 : 2]);

/** Quiet inline heading cue on a tool tab for committed rows pinned under a prior heading or counted here while still pinned elsewhere (never Library, never pending clicks). */
function movedHeadingNote(t: Table, moved: ItemRow[], elsewhere: ItemRow[], role: Role) {
  const parts: Child[] = [], tips: string[] = [];
  if (moved.length) {
    const dests = [...new Set(moved.map(skill => sectionOf(t, skill)))];
    const single = dests.length === 1 ? dests[0]! : undefined;
    const word: Partial<Record<Role, string>> = { on: 'now on', off: 'now off', away: `not in ${names[t.tool!]}`, unread: 'couldn’t read', found: 'found' };
    const text = `${moved.length} ${(single && word[single]) || 'changed'}`;
    parts.push(single === 'on' ? h('span.ov-section-moved-on', {}, text) : text);
    tips.push(single
      ? `Put in order moves ${moved.length === 1 ? 'it' : 'them'} under ${roleLabel(t, single)}.`
      : 'Put in order moves them under their new headings.');
  }
  if (elsewhere.length) {
    const pins = pinnedHere(t);
    const srcs = [...new Set(elsewhere.map(skill => placeIn(pins, idOf(skill), role)))];
    const single = srcs.length === 1 ? srcs[0]! : undefined;
    const where = single ? `${single === 'away' || single === 'unread' ? 'still under' : 'still in'} ${roleLabel(t, single)}` : 'pinned elsewhere';
    parts.push(`${elsewhere.length} ${where}`);
    tips.push(single
      ? `Put in order moves ${elsewhere.length === 1 ? 'it' : 'them'} here from ${roleLabel(t, single)}.`
      : 'Put in order moves them here.');
  }
  const tip = `Kept in place so the list doesn’t move under you. ${tips.join(' ')}`;
  return h('span.ov-section-moved', { title: tip, 'aria-description': tip },
    ...parts.flatMap(text => [h('span.ov-section-dot', { 'aria-hidden': 'true' }, '·'), text]));
}

/**
 * Rows under one heading: On, Found, Off, or (on a harness's page) Couldn’t read / Not in <Tool>. `rows`: the rows drawn under it,
 * in their order (drawTable); `truly`: the rows whose own heading it is, whose picked rows its count counts. They differ while a
 * changed row is held in place (pinRow). Standing words sit behind `infoMark`; on a tool tab, displaced rows get a quiet inline
 * `movedHeadingNote`; the live Found note speaks only while every drawn row is truly a matching row of this heading.
 */
function section(t: Table, role: Role, rows: ItemRow[], truly: ItemRow[]) {
  if (!rows.length) return null;
  const claudeSkills = isClaudeSkills(t);
  const label = roleLabel(t, role);
  const matching = truly.filter(row => picked(t, row));
  const own = rows.every(skill => matching.includes(skill));
  const about = own ? matching : rows;
  const offRows = matching.length ? matching : rows;
  const offReaders = claudeSkills && role === 'off' ? [...new Set(offRows.flatMap(skill => tabOffReaders(t, skill, 'off') ?? []))].sort(byToolOrder) : [];
  const allRead = offReaders.length > 0 && offReaders.every(each => offRows.every(skill => tabOffReaders(t, skill, 'off')?.includes(each)));
  const offPronoun = offRows.length === 1 ? 'it' : allRead ? 'them' : 'some of them';
  const offReaderText = offReaders.length ? `If on, ${andList(offReaders.map(each => names[each]))} ${offReaders.length === 1 ? 'reads' : 'read'} ${offPronoun} too` : '';
  const offReaderNote = offReaderText ? `${offReaderText}.` : '';
  const card = role === 'found' ? foundCard() : role === 'off' ? offCard(offReaderNote) : role === 'away' ? awayCard(t) : role === 'unread' ? unreadCard(t) : '';
  const mark = card ? infoMark(`section-${role}-info`, label, card) : null;
  const note = role === 'found' ? foundNote(about) : '';
  const moved = t.tool ? rows.filter(skill => !truly.includes(skill)) : [];
  const elsewhere = t.tool ? matching.filter(skill => !rows.includes(skill)) : [];
  const movedNote = moved.length || elsewhere.length ? movedHeadingNote(t, moved, elsewhere, role) : null;
  const readerHeading = offReaderText
    ? h('span.ov-section-after.ov-section-reader-note', { title: `If on in Claude Code, ${andList(offReaders.map(each => names[each]))} ${offReaders.length === 1 ? 'reads' : 'read'} ${offPronoun} from Claude Code’s skills folder too.` },
      h('span.ov-section-dot', { 'aria-hidden': 'true' }, '·'), offReaderText)
    : null;
  return h('div', { role: 'rowgroup' },
    h(`div.ov-section${role === 'off' || role === 'away' || role === 'unread' ? '.ov-section-away' : ''}`,
      { role: 'row', 'data-section': role, ...(mark ? { 'data-info-block': true } : {}) },
      // Counts are of the rows that match (Find, From and the chip), as the kind switch's are: a pin keeps a row's place, not a count.
      h('div.ov-section-label', { role: 'cell' },
        headingTick(t, role, label, rows),
        h('strong.ov-section-title', {}, label),
        h('span.ov-section-count', {}, String(matching.length)),
        mark,
        readerHeading,
        movedNote ?? (note ? sectionNote(own, note) : null))),
    rows.flatMap(skill => row(t, skill, role)));
}

let jumpFlashTimer: ReturnType<typeof setTimeout> | undefined;
/** Small jump to every drawn section on a long list (Library or tool tab, never Library Find): plain links, names only, nothing stored. */
function sectionJump(t: Table, sections: (HTMLElement | null | false | undefined)[]) {
  if (searching(t)) return null;
  const heads = sections.map(group => group && group.querySelector<HTMLElement>('.ov-section')).filter((head): head is HTMLElement => !!head);
  if (heads.length < 2) return null;
  return h('nav.section-jump', { 'aria-label': 'Jump to section', hidden: true }, h('span.section-jump-lead', {}, 'Jump to:'),
    heads.map(head => h('button.section-jump-link', {
      type: 'button', id: `jump-${head.dataset.section}`,
      onclick: () => {
        const list = head.closest<HTMLElement>('.scroll');
        if (list) list.scrollTop += head.getBoundingClientRect().top - list.getBoundingClientRect().top;
        head.tabIndex = -1;
        head.focus({ preventScroll: true });
        for (const prev of list?.querySelectorAll('.section-flash') ?? []) prev.classList.remove('section-flash');
        void head.offsetWidth;
        head.classList.add('section-flash');
        clearTimeout(jumpFlashTimer);
        jumpFlashTimer = setTimeout(() => head.classList.remove('section-flash'), 2500);
      },
    }, head.querySelector('.ov-section-title')?.textContent ?? '')));
}

/** The card behind a tool tab's Couldn’t read heading mark: narrowly about these unreadable copies in this tool. */
const unreadCard = (t: Table) => `Central Knot couldn’t confirm these copies in ${names[t.tool!]}. Their files or entries are left alone while they can’t be read.`;

/** The card behind a tool tab's Not in <Tool> heading mark: switch scope (qualifying folder readers), Add, and Choose…. */
function awayCard(t: Table): string {
  const where = names[t.tool!];
  const readsFrom = t.kinds[0] === 'skills' ? state.home?.skills.readsFrom ?? {} : {};
  const readers = (Object.keys(readsFrom) as HarnessId[]).filter(each => readsFrom[each] === t.tool).sort(byToolOrder);
  const scope = readers.length
    ? `A switch turns an item on in ${where} (${andList(readers.map(each => names[each]))} also ${readers.length === 1 ? 'reads' : 'read'} ${where}’s skills folder).`
    : `A switch turns an item on in ${where} alone.`;
  return `${scope} Add brings a found item into Central Knot and turns it on in each tool that can take it; Choose… lets you pick which differing copy to use.`;
}

/** The card behind the Found heading's mark: what Add does, and (while Add found items automatically is on) what the rule skips. */
function foundCard(): string {
  const base = 'In a tool, not yet in Central Knot. Add keeps an item in Central Knot and turns it on in managed tools.';
  if (state.home?.sync.syncEverything) {
    return `${base} When adding automatically, Central Knot skips items whose copies differ, can’t be read, were removed earlier, or are switched off in every tool that has them.`;
  }
  return base;
}

/** The Found heading's live line while Add found items automatically is on: how many rows wait for a choice of copy, or empty. */
function foundNote(list: ItemRow[]): string {
  if (!state.home?.sync.syncEverything) return '';
  const choosing = list.filter(skill => skill.takeInAnswers && 'wait' in skill.takeInAnswers.rule).length;
  return choosing ? `${choosing} ${choosing === 1 ? 'waits' : 'wait'} for your choice of copy` : '';
}

/** A found or Off item's status line (libraryrow.ts statusLine; empty on On rows, whose tool lines show every On state, including in the Files view's pane). */
const switchStatus = (t: Table, skill: ItemRow) => statusLine(skill, itemOf(skill), toolsFor(t, skill.kind), !!state.home?.sync.syncEverything);

/**
 * The Whole plugin cell beside an On canonical plugin-linked row's own switch (detailToolLine), in the Library and on a tool's tab
 * alike, drawn from pluginresolve.ts resolveLibraryPluginLine's resolved decision and PluginLineFact.
 */
function libraryWhole(
  skill: ItemRow, item: LibraryItem, tool: Tool,
  decision: Extract<LibraryPluginLine, { kind: 'whole-native' | 'whole-items' }>,
  primary: HTMLElement | null, t?: Table, inFiles = false,
): { box: HTMLElement; busy?: string; target?: PluginTarget } | undefined {
  const { facts } = decision, { plugin, marketName } = facts;
  const dash = (reason: string) => ({ box: infoMark(elId('line-why', skill, tool), `${plugin} in ${names[tool]}`, reason, { face: lookOf('cannot'), look: 'line-word' }) });
  const pressed = elId('line-all', skill, tool);
  const actionBox = (act: 'install' | 'place' | 'place-items', shown: 'some' | 'unticked', title: string, verb: string, sub?: string) => {
    const busy = lineBusy(plugin, marketName, tool as HarnessId);
    const off = !!busy || (selectOff() ?? queueOff(homeStops())) || (!facts.source && 'Not read yet.');
    const aim: LineAim = { home: state.home!.home, source: facts.source!, marketName, plugin, tool: tool as HarnessId, act,
      item: { kind: facts.kind, name: nameOf(skill) }, ...(facts.yours?.length ? { yours: facts.yours } : {}) };
    const confirm = () => turnFromLine(reviewedAim(aim, facts), { focusTarget: toResult(skill, tool as HarnessId, [pressed]), reveal: sameOpeningReveal(t, skill, inFiles, pressed) });
    const box = skill.kind === 'skills' ? skillMore(skill, facts, act, pressed, busy ?? off, confirm, primary)
      : wholeBox(pressed, shown, title, confirm, busy ?? off, verb, undefined, sub);
    return { box, busy, target: { plugin, marketName, source: facts.source } };
  };
  if (decision.kind === 'whole-native') {
    const installed = decision.installed, placed = wantedIn(item, tool as HarnessId), lacks = installed ? '' : ', which isn’t installed there';
    const fallback = () => dash(placed
      ? `${nameOf(skill)} is placed in ${names[tool]} on its own, not through ${plugin}${lacks}.`
      : `${nameOf(skill)} is off in ${names[tool]}; its switch puts it there on its own, not through ${plugin}${lacks}.`);
    if (decision.rejected) return fallback();
    if (installed) {
      const standing = `${plugin}${installed.version ? ` ${installed.version}` : ''} in ${names[tool]}: ${installed.off ? 'installed, turned off' : 'on'}.`;
      return { box: wholeBox(pressed, installed.off ? 'unticked' : 'ticked', `${standing} ${placed ? `${nameOf(skill)} is placed in ${names[tool]} on its own.` : `${nameOf(skill)} is off in ${names[tool]}.`}`, undefined, false, undefined, installed.off ? 'kept-off' : undefined), target: { plugin, marketName, source: facts.source } };
    }
    if (!facts.box) return fallback();
    if (skill.kind === 'skills' && typeof facts.box === 'object' && facts.box.installOnly && !facts.dropped && !facts.unknownHere) {
      return actionBox('place-items', 'unticked', '', '');
    }
    const control = lineControl({ ...facts, item: { name: nameOf(skill), key: skill.key }, placedAlone: true });
    const installTitle = control.control === 'button' && control.act === 'install' ? control.title
      : control.control === 'button' && control.only && control.alt?.act === 'install' ? control.alt.title : undefined;
    if (!installTitle) {
      if (typeof facts.box === 'object' && facts.box.off) return dash(facts.box.off);
      return control.control === 'none' && control.sentence ? dash(asSentences(control.sentence, control.title)) : fallback();
    }
    const lead = placed ? `${nameOf(skill)} is placed in ${names[tool]} on its own; ${plugin} isn’t installed there.` : `${plugin} isn’t installed in ${names[tool]}.`;
    return actionBox('install', placed ? 'some' : 'unticked', `${lead} ${installTitle}`, ...installLabel(facts));
  }
  if (typeof facts.box === 'object' && facts.box.ticked && !facts.box.off && !facts.dropped) {
    if (facts.selective) {
      const whole = placeWhole(facts);
      if (whole) return actionBox('place', 'some', `${itemsSomeLead(facts)} ${whole}`, PUT_ALL, itemsCount(facts));
    }
    return { box: itemsThereBox(pressed, facts), target: { plugin, marketName, source: facts.source } };
  }
  const control = lineControl(facts);
  if (control.control === 'none') return dash(asSentences(control.sentence, control.title));
  return control.control === 'button' ? actionBox('place', 'unticked', `${names[tool]} takes no plugins. ${control.title}`, PUT_ALL) : undefined;
}

/**
 * One tool's line in an item's details: its short labels and optional `(?)` cards from `libraryrow.ts detailLine` (or a plugin's
 * line from `pluginLine`, plus any reload step from the active click result), and its own controls, each applied at once: the item's
 * switch for that harness and what its kind adds there (libraryHarnessSwitch), or nothing where the tool has it through a plugin
 * whose copy isn't read; on a row from a plugin, its Whole plugin cell too (`whole`: libraryWhole), the line drawn in two cells, and
 * what its card says of it (pluginLine's).
 */
function detailToolLine(t: Table, skill: ItemRow, tool: Tool, inFiles = false, hasItemsOnly = false): {
  parts: DetailPart[]; item: HTMLElement | null; whole?: HTMLElement | null; result: HTMLElement | null; question?: HTMLElement | null; add?: LineAim;
  plugin?: string; loadedWhole?: boolean; switching?: boolean; wholeSwitch?: boolean; aloneSwitch?: boolean; takeApartSwitch?: boolean; switchNote?: string; claudeNote?: string; reachNote?: string; ownNote?: string; viaFrom?: HarnessId;
} {
  const item = inLibrary(itemOf(skill)), resolved = resolveLibraryPluginLine(state.home, market.view, skill, item, tool);
  if (resolved.needsRead) wantView(state.home?.readId);
  const through = resolved.kind === 'plugin-line' ? resolved.facts.through : undefined;
  const reload = state.outcome && outcomeShown(state.outcome, useTableShown()) && !bandShowsReloads()
    ? rowReload(state.outcome.reloads, toItemKind(skill.kind), through ? itemKey(through.name) : skill.key, tool as HarnessId, through ? `${through.install.plugin}@${through.install.marketName}` : undefined, toolWays()) : '';
  if (resolved.kind === 'plugin-line') return pluginLine(skill, resolved.facts, reload, t, inFiles, hasItemsOnly);
  // An Off linked skill can join individually placed siblings. A shared-folder reader can still add the rest.
  let linked = resolved.kind === 'whole-native' || resolved.kind === 'whole-items' ? resolved : undefined;
  if (skill.kind === 'skills' && item && !takesPlugins(tool) && resolved.kind === 'ordinary' && !skill.fromSource?.removed
      && resolved.target?.source && resolved.target.plugin && resolved.target.marketName) {
    const { plugin, marketName, source } = resolved.target;
    const facts = lineFacts('skill', plugin, marketName, tool as HarnessId, undefined, undefined, true, source);
    if (!item.on && facts.selective) return pluginLine(skill, facts, reload, t, inFiles, hasItemsOnly);
    if (skill.readsFrom?.[tool as HarnessId] || skill.anotherWay?.[tool]) linked = { kind: 'whole-items', facts, target: resolved.target, needsRead: true };
  }
  const lib = libraryPages[skill.kind], own = skill.ownPart?.[tool], throughHere = throughPluginHere(skill, tool);
  const canClear = !throughHere && !!skill.switchedOff?.includes(tool) && (skill.kind !== 'mcp' || (tool === 'copilot-cli' && !!copilotClearName(skill)));
  const quiet = lib.say.quietState(skill, item, tool, names[tool], own, canClear, !throughHere);
  const parts = lib.say.detailLine(skill, item, tool, names[tool], own, canClear, !throughHere);
  const ownNote = own?.length && !parts.some(part => part.card) && quiet?.kind !== 'switched-off' ? lib.words.own(own, names[tool]) || undefined : undefined;
  // The plugin's box beside its switch (libraryWhole), in the Library and on a tool's tab alike.
  const primary = throughHere ? null : libraryHarnessSwitch(t, lib, skill, tool, quiet);
  const add = linked && !(linked.kind === 'whole-native' && linked.rejected) && !wantedIn(item!, tool as HarnessId)
    && !skill.copies[tool] && drawsLibrarySwitch(skill, item, tool, !throughHere) ? skillAim(skill, linked.facts) : undefined;
  const whole = linked ? libraryWhole(skill, item!, tool, linked, add || wantedIn(item!, tool as HarnessId) ? primary : null, t, inFiles) : undefined;
  if (whole?.busy) parts.push({ text: whole.busy });
  if (reload) parts.push({ text: reload });
  return {
    parts, item: primary, whole: whole?.box, add,
    result: resultLine(skill, tool, whole?.target ?? resolved.target, shownRow(t, skill, inFiles), t, inFiles), ownNote,
    aloneSwitch: drawsLibrarySwitch(skill, item, tool, !throughHere),
    viaFrom: quiet?.kind === 'via' ? quiet.from : undefined,
  };
}

/**
 * A tool's own switch for an On item, clicked (THE TOOL SWITCH, libraryrow.ts toolSwitch): kept out there, or let in. The home is
 * looked at again first with no pass run (the look), so a refused click changes nothing; the click is refused unless the tool is
 * still here and its switch stands as `drawn` (libraryrow.ts switchDrawn) and `still` holds; else the row's own click
 * (rowClicks.inHarness) and sentence, or `said`'s (and on its Undo, History's). Sent by an opened row's line (`line`: written in its
 * tool alone, types.ts Change writeIn), and by a plugin's page (pluginpage.ts renderCell, clashMeta), whose `still` reads its plugin again.
 */
export function flipInHarness(kind: PageKind, key: string, name: string, tool: string, drawn: SwitchDrawn,
  more: { still?: () => Promise<boolean>; said?: Click['said']; line?: true } = {}) {
  void applyClick(async () => {
    setHome(await window.centralKnot.look());
    // Always run `still` (a plugin's page reads its plugins again) so own-copy clashes and box counts refresh even on a refusal.
    const still = more.still ? await more.still() : true;
    const row = rowByKey(kind, key), item = row && inLibrary(itemOf(row)), now = row && switchDrawn(row, item, tool), out = !drawn.out;
    const stands = !!item?.on && !!state.home?.[kind].tools.includes(tool as HarnessId) && now?.at === drawn.at && now.is === drawn.is && now.out === drawn.out && still;
    if (!row || !item || !stands) return { page: state.page, item: name, warn: true, band: true, refused: true, text: `${name} changed since the page was read. Nothing was changed.` };
    return { kind, items: [name], rows: [{ kind, key }], changes: [{ ...rowClicks.inHarness(row, item, tool, out), ...(more.line ? { writeIn: tool as HarnessId } : {}) }], ...(more.said ? { undoSentence: true } : {}),
      said: more.said ?? ((notIn: HarnessId[]) => libraryPages[kind].say.said.inHarness(name, tool, out, notIn.includes(tool as HarnessId), !!pluginOf(row.fromSource?.link ?? ''))) };
  });
}

/**
 * One harness's own switch for a library item, on its line in an opened row: on an On row, off keeps it out and on lets it in again;
 * on an Off row (not plugin-sourced), on turns it on in that tool only; either written in that tool alone (types.ts Change writeIn),
 * its Undo too. Found items keep their row's Add.
 */
function libraryHarnessSwitch(t: Table, lib: LibraryPage, skill: ItemRow, tool: Tool, quiet?: QuietState) {
  const item = inLibrary(itemOf(skill)), own = lib.tool?.(skill, tool as HarnessId) ?? null;
  // A linked skill's ordinary switch must not take over a personal copy, even if there are other items to add.
  if (skill.kind === 'skills' && pluginOf(skill.fromSource?.link ?? '') && item && !wantedIn(item, tool as HarnessId)
      && skill.copies[tool] && item.applied[tool as HarnessId] === undefined) {
    const why = `${names[tool]} has its own copy of ${nameOf(skill)}. It stays unchanged.`;
    return h('span.details-tool-actions', {}, wordToggle({ word: 'Off', label: why, on: false, disabled: why, id: elId('enable', skill, tool), onchange: () => {} }));
  }
  // Where no switch acts, draw the kind's acts (Take over…, Let it load) and any quiet word (`Via <Tool>`, `Another way`, `Switched off`, `Can’t take it`, `Can’t read`, or Found `Has it`).
  if (!drawsLibrarySwitch(skill, item, tool)) {
    const card = quiet?.card ? (quiet.kind === 'unseen' ? shortUnseen(skill.kind, tool, quiet.card) ?? quiet.card : quiet.card) : '';
    const stateWord = quiet
      ? (card
        ? infoMark(elId('line-state', skill, tool), `${quiet.word} (${names[tool]})`, card, { face: quiet.word, look: 'line-word' })
        : h('span.details-tool-state', { id: elId('line-state', skill, tool) }, quiet.word))
      : null;
    return own || stateWord ? h('span.details-tool-actions', { 'data-info-block': true }, own, stateWord) : null;
  }
  const name = nameOf(skill), out = item!.except.includes(tool as HarnessId);
  const { word, label } = toolSwitchWords(lib, skill, item!, tool);
  if (!item!.on) {
    const said = (notIn: HarnessId[]) => {
      const now = rowByKey(skill.kind, skill.key);
      return lib.say.said.onOnly(name, tool, notIn.includes(tool as HarnessId), now, toolsFor(t, skill.kind), now && itemOf(now), { leftOut: leftOutTools() });
    };
    const onHere: Click = { kind: skill.kind, items: [name], rows: [rowKey(skill)], changes: [{ ...rowClicks.onOnly(skill, item!, tool), writeIn: tool as HarnessId }], said };
    const turnHere = () => {
      pinRow(t, skill);
      click(onHere);
    };
    return h('span.details-tool-actions', {}, own, wordToggle({
      word, on: false, disabled: writeOff(kindStops(skill.kind)), id: elId('enable', skill, tool),
      label, onchange: turnHere, attrs: endsOnHover(label, () => [onHere]),
    }));
  }
  // What its click sends once flipInHarness finds it as drawn: the hover's forecast of a profile it would end reads it (endsOnHover).
  const flipHere = { kind: skill.kind, changes: [rowClicks.inHarness(skill, item!, tool, !out)] };
  return h('span.details-tool-actions', {}, own, wordToggle({
    word, on: !out, disabled: writeOff(kindStops(skill.kind)), id: elId('enable', skill, tool), label, attrs: endsOnHover(label, () => [flipHere]),
    onchange: () => { pinRow(t, skill); flipInHarness(skill.kind, skill.key, name, tool, switchDrawn(skill, item!, tool), { line: true }); },
  }));
}

/**
 * A tool's own switch for a library item, in words (THE TOOL SWITCH's `switch`): the word beside it and its label, its state there and
 * what a click does, and the tools that read the copy it writes or removes there (`readBy`; `readers`, that sentence alone, which a
 * tab's switch keeps while its click is out), and on, that turning it off there gives each of them it is wanted in a copy of its own
 * (skills.ts anotherWay: a reader keeps what it reads); an opened row's line
 * (libraryHarnessSwitch) and a tool's tab (tabSwitch) say the same. When kept out with its own copy, the middle already says
 * `Own copy`, so the switch face stays `Off` (keeping `running its own copy` in its label); kept out loading another way keeps
 * `Another way` beside the switch. On an Off row, a tool with its own copy that turning it on will replace notes that its own copy is kept as a version first.
 */
function toolSwitchWords(lib: LibraryPage, skill: ItemRow, item: LibraryItem, tool: Tool) {
  const name = nameOf(skill), where = names[tool], reading = skill.readBy?.[tool as HarnessId] ?? [];
  const also = reading.length ? `${readsIt(reading)} from there too` : '', readers = also && `${also}.`;
  const out = item.except.includes(tool as HarnessId);
  if (!item.on) {
    // Only promise a saved version when turning this tool on will actually replace its own copy (library.ts wantedHere/decide leave another-way or same-content copies alone).
    const replacesOwn = harnessIs(skill, item, tool) === 'own-copy'
      && !skill.anotherWay?.[tool] && !skill.readsFrom?.[tool as HarnessId]
      && !(item.hash && skill.hashes?.[tool] === item.hash);
    const ownCopy = replacesOwn ? ` ${where}’s own copy is kept as a version first.` : '';
    return { word: 'Off', readers, label: `${name} in ${where}: off${out ? ', kept out' : ''}. Click to turn it on in ${also ? `${where}; ${also}` : `${where} only`}.${ownCopy}` };
  }
  const loads = loadingIn(skill, item, [tool]);
  const runs = loads.own.length ? 'its own copy' : loads.another.length ? anotherWayWord(skill, tool).replace(/^./, first => first.toLowerCase()) : undefined;
  const plugin = !!pluginOf(skill.fromSource?.link ?? ''), now = out ? (plugin ? (runs ? `running ${runs}` : 'off') : `kept out${runs ? `, running ${runs}` : ''}`) : 'on';
  const keeps = out ? [] : reading.filter(each => !item.except.includes(each)).map(each => names[each]);
  const given = keeps.length === 1 ? `Turning it off here gives ${keeps[0]} its own copy, so ${keeps[0]} keeps it.`
    : keeps.length ? `Turning it off here gives ${andList(keeps)} their own copies, so they keep it.` : '';
  const label = [`${name} in ${where}: ${now}.`, inHarnessDoes(where, out, lib.words.copy, plugin), readers, given].filter(Boolean).join(' ');
  return { word: loads.another.length ? anotherWayWord(skill, tool) : out ? 'Off' : 'On', readers, label };
}

/**
 * Delete from Central Knot, the one real delete of a library item: quiet until armed, then it runs at once. The item leaves
 * every harness and its page; the library keeps it, deleted, and History's Restore (or this click's Undo) puts it back. Drawn
 * for an item in the library; off where cantDelete says it can't be deleted now (Select's Delete of many asks the same).
 */
function libraryDelete(t: Table, lib: LibraryPage, skill: ItemRow) {
  const item = inLibrary(itemOf(skill)), cant = !!cantDelete(skill);
  if (!item) return null;
  const name = nameOf(skill), id = idOf(skill), view = t.view, tools = toolsFor(t, skill.kind), disarm = () => { view.confirmDelete = undefined; rerender(); };
  if (view.confirmDelete !== id) {
    const arm = button({ variant: 'outline', size: 'micro', label: 'Delete…', id: elId('delete', skill), disabled: writeOff(cant), onclick: () => { view.confirmDelete = id; rerender(); } });
    arm.classList.add('delete-quiet');
    return arm;
  }
  const said = (notIn: HarnessId[]) => lib.say.said.deleted(name, item.on, stillIn(skill, item, notIn, tools), tools);
  const removal: Click = { kind: skill.kind, items: [name], rows: [rowKey(skill)], changes: [rowClicks.remove(skill, item)], said };
  const run = () => { view.confirmDelete = undefined; click(removal); };
  // Armed, it is still a button (outlined in red); Cancel beside it is a link.
  const title = `Delete ${name} from Central Knot now. History can restore it.`;
  const now = button({ variant: 'outline', size: 'micro', label: 'Delete it now', id: elId('delete-confirm', skill), disabled: writeOff(cant),
    attrs: { title, ...endsOnHover(title, () => [removal]) }, onclick: run });
  now.classList.add('delete-now');
  return h('span.delete-armed', {}, smallAction('Cancel', elId('delete-cancel', skill), disarm), now,
    h('span.delete-armed-note', { id: elId('delete-note', skill) }, lib.say.said.deleteArmed(state.historyDays ?? defaultHistoryDays)));
}

/** Versions read in an opened row, by home, kind, item and version, so a version read once shows at once the next time. */
const versionTexts = new Map<string, VersionText>();

/** A library item's versions in its opened row (versionlist.ts): the list, Read (as its kind gives it), and Make current as the item's click. */
function libraryVersions(t: Table, lib: LibraryPage, skill: ItemRow) {
  const item = inLibrary(itemOf(skill));
  if (!item) return null;
  const name = nameOf(skill), id = idOf(skill), view = t.view, textKey = (hash: string) => `${state.home?.home}:${skill.kind}:${item.key}:${hash}`;
  const at = view.readingVersion?.id === id ? view.readingVersion.index : undefined;
  const fetch = (hash: string) => {
    if (versionTexts.has(textKey(hash))) return;
    versionTexts.set(textKey(hash), 'reading');
    void lib.version(item.key, hash).then(text => { versionTexts.set(textKey(hash), text); rerender(); });
  };
  // Reading a version reads the current one too, so what differs from it can be marked.
  const read = (index: number) => {
    view.readingVersion = at === index ? undefined : { id, index };
    if (view.readingVersion) { fetch(listed(item)[index].hash); fetch(item.hash); }
    rerender();
  };
  const textOf = (hash: string) => versionTexts.get(textKey(hash)) ?? 'reading';
  const on = (notIn: HarnessId[]) => (item.on ? canHave(t, skill).filter(tool => !notIn.includes(tool as HarnessId) && !skill.except.includes(tool)) : undefined);
  const makeCurrent = (version: Version) => click({ kind: skill.kind, items: [name], rows: [rowKey(skill)], changes: [rowClicks.makeCurrent(skill, item, version.hash)],
    // A version that was itself made current again is named by the one it came from.
    said: notIn => { const source = (version.from.how === 'made-current' && madeFrom(item, version)) || version;
      return lib.say.said.madeCurrent(name, source, versionClock(item, source), on(notIn), toolsFor(t, skill.kind)); } });
  const reading = at === undefined || !listed(item)[at] ? undefined : { index: at, text: textOf(listed(item)[at].hash), current: textOf(item.hash) };
  // Folded while it is the current version alone (nothing to compare, nothing to make current); shown from two on; as he leaves it.
  const open = view.versionsFold?.id === id ? view.versionsFold.open : listed(item).length > 1;
  return versionList({ item, rowId: id, canWrite: !writeOff(kindStops(skill.kind)), why: selectOff(), unfolded: view.versionsUnfolded === id, onUnfold: () => { view.versionsUnfolded = id; rerender(); },
    open, onToggle: now => { view.versionsFold = { id, open: now }; rerender(); },
    changes: skill.versionChanges, reading, now: Date.now(), onRead: read, onMakeCurrent: makeCurrent });
}

/**
 * An item's details: description and excerpt, each tool on one line with its own controls, and one foot line holding versions,
 * where each copy is, source link, and Delete… (replaced by armed Delete when confirmed). While a found item's copies differ,
 * only the question of which copy every tool uses, and the copies.
 */
function details(t: Table, skill: ItemRow, placement: Placement = 'row', filesWhere?: Node[]): HTMLElement {
  const inFiles = placement === 'files', lib = libraryPages[skill.kind], tools = toolsFor(t, skill.kind);
  const differs = isDiffering(skill);
  const item = inLibrary(itemOf(skill));
  const offEverywhere = libraryPlace(item) === 'off' && !loadingIn(skill, item, tools).loading.length;
  // A row from a plugin draws each line in the plugin's columns (cellsLine); his own items' rows, the tool, its words, its controls.
  const toolRow = (tool: Tool, line: ReturnType<typeof detailToolLine>, suppressOpenCodeMirror: boolean, inColumns: boolean) => {
    const parts = suppressOpenCodeMirror ? line.parts.filter(part => !(part.readers?.length === 1 && part.readers[0] === 'opencode-cli')) : line.parts;
    const use = usageState(t, skill, tool, offEverywhere);
    const label = toolLabel(skill, tool, use.unread);
    const says = toolSays(toolLineEl(skill, tool, parts, inFiles ? undefined : t), line.result ? null : use.el);
    return h('div.details-tool', {}, inColumns ? cellsLine(label, says, line.whole ?? null, line.item, skill.kind === 'skills') : h('div.details-tool-head', {}, label, says, line.item),
      lib.toolNote?.(skill, tool as HarnessId),
      line.result, line.question);
  };
  const close = placement === 'row' ? h('button.details-close', { type: 'button', id: elId('close', skill), 'aria-label': `Close details for ${skill.key}`, title: 'Close', onclick: () => { markOpen(t.view, undefined); rerender(); } }, icon('x', 14)) : null;
  const box = (...children: (Child | Child[])[]) => h(`div.compare.details.details-grid${placement === 'row' ? '' : '.details-bare'}${differs ? '.details-differs' : ''}${skill.kind === 'mcp' ? '.details-mcp' : ''}`, { role: 'region', 'aria-label': `Details for ${skill.key}` }, ...children);
  // The copy question is asked in one place: by first setup's walkthrough where it is at this row, else here.
  const asked = walkingAt();
  if (differs) return box(close, excerptLine(t, skill), skill.kind === 'mcp' ? inlineConnections(skill.key) : null, asked?.kind === skill.kind && asked.key === skill.key ? h('p.compare-note', {}, 'Choosing copies, above, asks which copy to use.') : compareChoices(t, skill, inFiles));
  const remove = libraryDelete(t, lib, skill);
  const status = inFiles ? '' : switchStatus(t, skill);
  const routineOff = libraryPlace(itemOf(skill)) === 'off' && status === 'On puts it in each tool below that can take it.';
  const folds = [libraryVersions(t, lib, skill), wherePaths(t, skill, filesWhere, inFiles)].filter(Boolean);
  const source = skill.fromSource ? fromSourceLine(skill, skill.fromSource) : null;
  const armed = !!remove && t.view.confirmDelete === idOf(skill);
  // Each tool's line, worked out before the head card, which says once what its lines offer or follow.
  const hasItemsOnly = tools.some(tool => !takesPlugins(tool as HarnessId));
  const lines = tools.map(tool => [tool, detailToolLine(t, skill, tool, inFiles, hasItemsOnly)] as const);
  const openCodeRendered = !t.tool && skill.kind === 'skills'
    && lines.some(([tool, line]) => tool === 'opencode-cli' && line.viaFrom === 'claude-cli');
  const linkedPlugin = pluginOf(skill.fromSource?.link ?? ''), shared = inLibrary(itemOf(skill)) || canAdd(skill) ? lib.words.shared : undefined;
  // A row from a plugin (its link, or a line that is a plugin's): its lines in the plugin's columns, and its card says what they mean.
  const plugin = linkedPlugin ?? lines.find(([, line]) => line.plugin)?.[1].plugin;
  const switchNotes = lines.map(([, line]) => line.switchNote).filter((note): note is string => !!note);
  // Its own plugin's versions where its tools' differ, as a plugin's row's card says them.
  const linkedMarket = pluginMarketOf(skill.fromSource?.link ?? ''), versions = linkedPlugin && linkedMarket ? versionsNote(linkedPlugin, installsOf(linkedPlugin, linkedMarket)) : undefined;
  const notes = [...lines.flatMap(([, line]) => [line.ownNote, line.claudeNote, line.reachNote]), versions].filter((note): note is string => !!note);
  const selectOpen = !inFiles && !t.tool && selecting();
  // In Select mode, disabled tool switches hide saved keep-outs on Off rows; carry their names in In each tool (?) and never point at disabled switches.
  const selectKeptOut = selectOpen && item && !item.on && !plugin ? tools.filter(tool => item.except.includes(tool as HarnessId)) : [];
  const allOut = selectOpen && !!item && !item.on && tools.length > 0 && tools.every(tool => item.except.includes(tool as HarnessId));
  const selectStatus = allOut ? status.replace('; turn on in a tool below.', '. Choose Done to change individual tools.') : status;
  if (selectStatus && ((routineOff && !plugin) || selectOpen)) notes.push(selectStatus);
  if (selectKeptOut.length && !allOut) notes.push(`Kept out of ${andList(selectKeptOut.map(tool => names[tool]))}.`);
  // On harness tabs, tabSwitch bypasses switchLabel: carry Off still-present and other-reader facts in In each tool (?).
  if (!inFiles && t.tool) notes.push(...offTabNotes(skill, itemOf(skill), tools));
  const headCard = plugin
    ? pluginToolsCard(plugin, { item: nameOf(skill), kind: thisKind(skill.kind), noPlugins: tools.filter(tool => !takesPlugins(tool as HarnessId)).map(tool => names[tool]),
      withPlugin: lines.some(([, line]) => line.loadedWhole), switching: lines.some(([, line]) => line.switching),
      wholeSwitch: lines.some(([, line]) => line.wholeSwitch), alone: lines.some(([, line]) => line.aloneSwitch),
      takeApart: lines.some(([, line]) => line.takeApartSwitch), shared, switchNotes, notes })
    : [shared, ...switchNotes, ...notes].filter(Boolean).join(' ');
  const foot = armed ? [h('div.details-actions.details-danger', {}, remove)]
    : (folds.length || source || remove) ? [h('div.details-folds', {}, ...folds, source, remove)] : [];
  const add = addSkillToAll(t, skill, lines.map(([, line]) => line));
  return box(
    h('div.details-head', {},
      // No bold details-status line on opened rows: Off/found facts live on the head's switch/Add hovers and (on harness tabs) In each tool (?).
      // Its description whole: the closed row cuts it.
      skill.description ? h('p.details-description.details-description-whole', {}, skill.description) : null,
      excerptLine(t, skill),
      skillSupplier(t, skill, elId('supplier', skill), item),
      skill.kind === 'mcp' ? inlineConnections(skill.key) : null,
      rowPlugins(skill).map(({ plugin: other, marketName, installs }) => pluginStrip(other, marketName, installs, elId('strip', skill, other)))),
    h('div.details-tools-section', {},
      // What every tool shares of it, any tool-own settings without a state card, and any plugin/Claude Code guidance.
      add || headCard.length && (tools.length > 1 || !!plugin || switchNotes.length > 0 || notes.length > 0)
        ? toolsHead(elId('shared', skill), headCard, plugin ? thisKind(skill.kind) : undefined, hasItemsOnly, add) : null,
      h(`div.details-tools${plugin ? '.details-tools-plugin' : ''}${plugin && skill.kind === 'skills' ? '.skill-columns' : ''}`, {}, lines.map(([tool, line]) => toolRow(tool, line, openCodeRendered && tool === 'claude-cli', !!plugin)), usageElsewhere(t, skill))),
    ...foot);
}

/** What waits, in the toolbar: the changes waiting for sync (libraryrow.ts waitsForSync); on a tool's tab also that sync is off. */
function toolbarState(t: Table) {
  const waiting = rowsIn(t).filter(waitsForSync).length;
  const said = (n: number) => (t.tool
    ? [`${n}`, h('span.apply-words', {}, ` ${n === 1 ? 'change' : 'changes'} waiting`)]
    : [`${n} to sync`]);
  // One slot, as wide as the widest it can say (two figures; on a tool tab with sync off, Nothing waiting · sync off), so a change a
  // click leaves waiting changes nothing of the bar's fit.
  const quiet = t.tool && state.home && !state.home.syncOn ? h(`span.apply-state.apply-quiet${waiting ? '.band-unshown' : ''}`, {}, icon('circle-minus', 14, 'tone-muted'), 'Nothing waiting · sync off') : null;
  return h('span.band-stack', {}, h('span.apply-state.band-unshown', {}, icon('clock', 14), ...said(99)), quiet,
    waiting ? h('span.apply-state.apply-waiting', { title: `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting` }, icon('clock', 14, 'tone-warning'), ...said(waiting)) : null);
}

// ---------- The Library's Files view ----------

/** The skill whose row was last scrolled into view, or whose list Back or Forward put back as it was (openFiles), so the list moves only when the selection changes. */
let revealed: string | undefined;

/**
 * Scrolls the skills list just enough to show the selected row below its sticky header, moving nothing else. Runs when the
 * selection changes, when the narrow list opens, and whenever the list resizes (no-op while hidden in narrow reader mode).
 */
function revealSelected() {
  const list = document.getElementById('skills-list'), row = list?.querySelector('.list-row.selected');
  if (!list || !row || !list.clientHeight) return;
  const area = list.getBoundingClientRect(), box = row.getBoundingClientRect();
  const top = area.top + (list.querySelector('.list-head')?.getBoundingClientRect().height ?? 0), bottom = area.top + list.clientHeight;
  if (box.top < top) list.scrollTop -= top - box.top;
  else if (box.bottom > bottom) list.scrollTop += box.bottom - bottom;
}

/**
 * Watches the skills list drawn last, so a resize keeps its selected row in view. A ResizeObserver also reports each new
 * list when it starts watching it, and every redraw makes a new list: that report counts only when the list's size
 * differs from the last one's (the layout changed with the redraw), so a plain redraw leaves the list where it was scrolled.
 * A list that leaves the page reports 0×0, so the next list drawn would always differ from it: after Back or Forward, whose
 * list's place is put back (openFiles `placed`), there is no last size (`listSize` ''), and the new list's first report is only
 * the size later ones are compared with.
 */
let listSize = '';
const listWatcher = new ResizeObserver(entries => {
  const size = entries.map(entry => `${Math.round(entry.contentRect.width)}×${Math.round(entry.contentRect.height)}`).join();
  if (listSize && size !== listSize) revealSelected();
  listSize = size;
});

/** The least room a description gets beside its name before every row leaves it out: about twelve characters. */
const ABOUT_MIN = 90;
/** A name isn't cut for descriptions below this floor (a 30-letter name with its marks: style.css .name-cut). */
const NAME_CUT_MIN = 280;

/**
 * Undocked tables keep untagged rows' descriptions on or off together (.no-about on the table), cutting a long name past half
 * its cell and NAME_CUT_MIN (.name-cut) first so one long name doesn't drop every description; a row cramped by its own direct
 * tag (.row-tag) hides only its own description so untagged neighbors and short-tagged rows keep theirs. Docked tables never cut a
 * name for its description; only a row whose own description lacks room hides it (.no-about on its .ov-name cell), while
 * other rows keep theirs (full text stays on the cell's tooltip). Run after layout (dom.ts afterLayout).
 */
function settleDescriptions(): void {
  const short = (about: HTMLElement) => about.offsetTop >= about.offsetHeight || about.clientWidth < ABOUT_MIN;
  const tagged = (about: HTMLElement) => !!about.parentElement!.querySelector(':scope > .row-tag');
  for (const table of document.querySelectorAll<HTMLElement>('.ov')) {
    table.classList.remove('no-about');
    for (const node of table.querySelectorAll('.name-cut, .no-about')) node.classList.remove('name-cut', 'no-about');
    const abouts = [...table.querySelectorAll<HTMLElement>('.ov-name-about')];
    if (table.closest('.docked')) {
      for (const about of abouts.filter(short)) about.parentElement!.classList.add('no-about');
      continue;
    }
    for (const cell of abouts.filter(about => short(about) && !tagged(about)).map(about => about.parentElement!)) {
      if (cell.querySelector<HTMLElement>('.ov-name-main')!.offsetWidth > Math.max(cell.clientWidth / 2, NAME_CUT_MIN)) cell.classList.add('name-cut');
    }
    const shortNow = abouts.filter(short), tableOff = shortNow.some(about => !tagged(about));
    table.classList.toggle('no-about', tableOff);
    if (tableOff) for (const cut of table.querySelectorAll('.name-cut')) cut.classList.remove('name-cut');
    else for (const about of shortNow) { about.parentElement!.classList.add('no-about'); about.parentElement!.classList.remove('name-cut'); }
  }
}
afterLayout(settleDescriptions);

/** Shows a table's section jump only when its collapsed rows overflow the quiet list height (excluding opened details, inline file panels, their margins, expanded-row wrapping height, and transient header results / legend disclosures). */
function settleSectionJump(): void {
  const jump = document.querySelector<HTMLElement>('.ov-page .section-jump');
  const scroller = jump?.parentElement?.querySelector<HTMLElement>(':scope > .scroll.matrix');
  const table = scroller?.querySelector<HTMLElement>('.ov');
  if (!jump || !scroller || !table || !scroller.clientHeight) return;
  jump.hidden = true;
  const closedRow = table.querySelector<HTMLElement>(':scope > [role="rowgroup"] > .ov-row:not(.open)')?.offsetHeight ?? 40;
  const open = [...table.querySelectorAll<HTMLElement>(':scope > [role="rowgroup"] > .details, :scope > [role="rowgroup"] > .ov-opened > .details')].reduce((sum, panel) => {
    const s = getComputedStyle(panel);
    return sum + panel.offsetHeight + (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
  }, 0);
  const grown = [...table.querySelectorAll<HTMLElement>(':scope > [role="rowgroup"] > .ov-row.open, :scope > [role="rowgroup"] > .ov-opened > .ov-row.open')].reduce((sum, r) => sum + Math.max(0, r.offsetHeight - closedRow), 0);
  const transient = (document.querySelector<HTMLElement>('#header .header-result')?.offsetHeight ?? 0)
    + (jump.parentElement?.querySelector<HTMLElement>(':scope > .legend-band, :scope > .legend-foot .legend-band')?.offsetHeight ?? 0);
  jump.hidden = table.offsetHeight - open - grown <= scroller.clientHeight + transient + 1;
  if (!jump.hidden) settleFileBox();
}
afterLayout(settleSectionJump);

/** The Files view's pane width from which the file and the skill's details sit in two columns. */
const DETAIL_COLUMNS_FROM = 1040;

/**
 * Decides the Files view's columns from its pane's width (data-columns, which style.css keys off). "Where each copy is"
 * starts open in two columns, where the column has room for it, and closed when stacked, until the person opens or closes
 * it. Run after layout (dom.ts afterLayout), before the page is painted, so a wide window never shows the stacked layout.
 */
function settleFilesColumns(): void {
  const pane = document.getElementById('skill-detail');
  if (!pane) return;
  const wide = pane.clientWidth >= DETAIL_COLUMNS_FROM;
  pane.dataset.columns = wide ? '2' : '1';
  const where = pane.querySelector<HTMLDetailsElement>('details.details-paths');
  if (where && views.library.whereOpen === undefined) where.open = wide;
  const saved = views.library.filesReaderScroll;
  if (saved && saved.key === state.item && pane.offsetParent !== null) {
    const detail = document.getElementById('detail-scroll');
    if (detail) { detail.scrollTop = saved.top; detail.scrollLeft = saved.left; }
    views.library.filesReaderScroll = undefined;
  }
}
afterLayout(settleFilesColumns);

/**
 * The Library's Files view: a list of every skill beside one skill's details (or, in narrow content < 880px, a focused
 * single-pane reader toggled with the full-height list via #files-list-toggle), with the same switch and controls as the table.
 */
export function skillsBrowser(more: (skill: ItemRow) => { where: Node[]; contents: (Node | null | false)[] }, select: (key: string | undefined) => void) {
  const t = useFiles(), view = t.view;
  const all = rowsIn(t);
  const matches = all.filter(skill => matchesListFind(skill, view.listFind));
  // The table's headings, on, then found, then off (a row whose switch was clicked here under the one it was under), and its
  // order under each (inOrder's, which the stable sort keeps).
  const pins = pinnedHere(t), place = new Map(all.map(skill => [idOf(skill), (['on', 'found', 'off'] as Role[]).indexOf(placeIn(pins, idOf(skill), sectionOf(t, skill)))]));
  const shown = inOrder(matches, chosenOrder(t), itemOf, usageIn(t), pins).sort((first, second) => place.get(idOf(first))! - place.get(idOf(second))!);
  const chosen = all.find(skill => skill.key === state.item);
  // The detail always shows a skill: the chosen one, else the first listed. In narrow content it alternates with the list.
  const shownDetail = chosen ?? shown[0] ?? all[0];
  // Record the implicit first selection too, so fullPlace names the skill actually drawn.
  state.item = shownDetail.key;
  if (filesOpening.key !== shownDetail.key || filesOpening.visit !== state.visit) filesOpening = { key: shownDetail.key, visit: state.visit, seq: ++openSeq };
  const listRow = (skill: ItemRow) => h(`button.list-row${skill === shownDetail ? '.selected' : ''}`, {
    type: 'button', id: elId('list', skill), 'data-key': idOf(skill), 'aria-pressed': String(skill === shownDetail),
    'aria-label': `${skill.name ?? skill.key}, ${placeNames[standingOf(skill)].toLowerCase()}`,
    onclick: () => {
      const wasList = view.filesListOpen;
      if (wasList && skill.key === state.item) { closeFilesList(true); return; }
      if (wasList) view.filesListOpen = false;
      select(skill.key);
      view.filesReaderScroll = undefined;
      if (wasList && document.getElementById('skills-list')?.offsetParent === null) document.getElementById('files-list-toggle')?.focus({ preventScroll: true });
    },
  },
    middle(skill.name ?? skill.key, 12, 'list-name'),
    // The same marks as the table's rows, smaller.
    h('span.list-cells', {}, rowMarks(t, skill, 12, false)));
  const find = findInput({ id: 'skills-find', label: 'Find a skill', value: view.listFind, onInput: text => { view.listFind = text; rerender(); } });
  const list = shown.length
    ? h('div', { role: 'group', 'aria-label': 'Skills' }, shown.flatMap((skill, index) => [
      index && place.get(idOf(shown[index - 1])) === place.get(idOf(skill)) ? null : h('div.list-group', {}, placeNames[place.get(idOf(skill))!]), listRow(skill)]))
    : emptyState('search-x', 'Nothing matches', `“${view.listFind}”`);
  const skill = shownDetail;
  // At the next frame, only if it is still the skill to reveal: Back or Forward may have opened another by then (openFiles `placed`).
  if (skill.key !== revealed) { const key = revealed = skill.key; requestAnimationFrame(() => { if (revealed === key) revealSelected(); }); }
  requestAnimationFrame(() => {
    listWatcher.disconnect();
    const list = document.getElementById('skills-list'); if (list) listWatcher.observe(list);
  });
  const { where, contents } = more(skill);
  const layout = filesLayout(t, skill, where);
  // Its whole text on hover too, for a pane too narrow to show it.
  const paneStatus = switchStatus(t, skill);
  // A plugin's item keeps its plugin's tag beside its name, as its opened row does (sourceTag), the plugin's page a click away.
  const heading = h('h2', {}, middle(skill.name ?? skill.key)), fromTag = pluginOf(skill.fromSource?.link ?? '') ? sourceTag(skill, false, true) : null;
  const pluginOnly = plugged(t).rows.length, listLabel = pluginOnly ? `Skills (${all.length} of ${all.length + pluginOnly})` : `Skills (${all.length})`;
  const listTitle = pluginOnly ? `${plural(pluginOnly, 'skill')} only through a plugin ${pluginOnly === 1 ? 'isn’t' : 'aren’t'} listed here: the Library lists ${pluginOnly === 1 ? 'it' : 'them'}.` : undefined;
  const listToggle = view.filesListOpen
    ? button({ variant: 'outline', size: 'small', icon: 'file-text', label: 'Show file', name: `Show file: ${skill.name ?? skill.key}`, id: 'files-list-toggle', attrs: { 'aria-expanded': 'true', 'aria-controls': 'skills-list' }, onclick: () => closeFilesList(true) })
    : button({ variant: 'outline', size: 'small', icon: 'list', label: listLabel, id: 'files-list-toggle', attrs: { 'aria-expanded': 'false', 'aria-controls': 'skills-list', ...(listTitle ? { title: listTitle, 'aria-description': listTitle } : {}) }, onclick: openFilesList });
  // The result and its Undo are in the window's header, as on the table; the list and the skill's pane below it.
  return h('div.page', {}, bands(t), h(`div.split.files-split${view.filesListOpen ? '.files-list-open' : ''}`, {},
    h('div.list-column', {},
      h('div.toolbar.list-toolbar.fit-bar', {}, button({ variant: 'ghost', size: 'small', icon: 'arrow-left', ...backWords(), id: 'files-back', collapse: true, onclick: backFromFiles }), h('div.find', {}, icon('search', 16, 'find-glyph'), find), listToggle),
      // The header rides inside the list's scroll area, so it has the rows' exact width, gutter and columns. It counts the list as
      // the toggle does, which shows only in narrow content.
      h('div.scroll.list-scroll', { id: 'skills-list' },
        h('div.list-head', listTitle ? { title: listTitle, 'aria-description': listTitle } : {}, h('span', {}, listLabel)),
        list)),
    h('section.detail-column', { id: 'skill-detail', 'aria-label': 'Skill details' },
      // The skill's own switch comes first, before its name, as on its row.
      h('div.pane-header.pane-header-switched', {},
        h('div.detail-switch', {}, itemSwitch(t, skill, 'detail-')),
        h('div.pane-title', {}, fromTag ? h('div.pane-title-line', {}, heading, fromTag) : heading, paneStatus ? h('p', { title: paneStatus }, paneStatus) : null),
        destinations(skill, 'detail-')),
      // A wide pane puts the skill's details beside its files, as a plugin's page puts its README beside what it holds.
      h('div.scroll.detail-scroll', { id: 'detail-scroll' },
        h('div.detail-files', {}, ...contents),
        layout.head ? h('div.files-details', {}, layout.head) : null,
        layout.tail.length ? h('div.files-tail', {}, layout.tail) : null))));
}
// ---------- An open row's file in its details' place (the file panel: filepanel.ts), and Escape ----------
/** Ordinary matrix row file panel (collapsed row or openedPart): adds the full Files view link for eligible skills. */
function rowFilePanel(t: Table, row: ItemRow | PluginRow, bare: boolean, back?: HTMLElement, showName = false) {
  const panel = filePanel(t, row, t.view.openFile!, bare, back, showName);
  if (!t.tool) panel.className = `${panel.className} details-row-file`.trim();
  if (!isPluginRow(row) && libraryPages[row.kind].files && (inLibrary(itemOf(row)) || canAdd(row))) {
    const controls = panel.querySelector('.file-open-controls');
    if (controls) controls.replaceChildren(smallAction('Open in Files', elId('files', row), () => openFiles(row.key), '.file-open-full'), ...controls.children);
  }
  return panel;
}
/** Reveals `target` clear below sticky opened-row heads and focuses it without browser-default scrolling. */
function focusCleared(target: HTMLElement | null | undefined) {
  if (!target) return;
  scrollIntoBox(target, 'nearest', 8, stickyTopClear(target));
  target.focus({ preventScroll: true });
}
/**
 * What an open row shows, under it or in the dock: its details; or, its file open too (fileInDetails), the file in their place
 * under "‹ Back to details", which closes the file and restores focus to the originating own-copy mark or the details' first control.
 */
function openedPart(t: Table, row: ItemRow | PluginRow, placement: 'row' | 'dock') {
  const id = idOf(row);
  const identify = (el: HTMLElement) => {
    if (placement === 'row') el.id = 'opened-details';
    return el;
  };
  if (!fileInDetails(t.view, id)) return identify(isPluginRow(row) ? pluginDetails(t, row, placement) : details(t, row, placement));
  const occ = t.view.openFile?.occurrenceId;
  const back = () => {
    setFile(t);
    const origin = occ ? document.getElementById(partId('file', id, occ)) : null;
    const shown = document.querySelector(`.ov-row[data-key="${CSS.escape(id)}"] + .details, #dock-scroll > .details`);
    focusCleared(origin ?? shown?.querySelector<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), summary, a[href]'));
  };
  return identify(rowFilePanel(t, row, placement === 'dock', h('button.inline-link.file-to-details', { type: 'button', id: partId('file-details', id),
    title: 'Closes the file', onclick: back }, icon('chevron-left', 12), 'Back to details'), placement === 'row'));
}
// Escape closes an open Library Filter panel (returning focus to Filter, without leaving Select or its Delete question); else in a
// find box with text clears it; on a disclosure button closes it; else closes an open file panel, or ends Select's question/mode.
// A card open (an info card, the header's) is closed first, and this doesn't hear it (renderer.ts).
document.addEventListener('keydown', event => {
  const id = (event.target as HTMLElement | null)?.id;
  if (event.key !== 'Escape') return;
  const t = useTableShown(), view = t?.view;
  if (t && !t.tool && view?.filterOpen) { event.preventDefault?.(); view.filterOpen = false; rerender(); document.getElementById('library-filter')?.focus({ preventScroll: true }); }
  else if (id === 'skills-find' && view?.listFind) { event.preventDefault?.(); view.listFind = ''; rerender(); }
  else if (id === 'find' && t && view?.find) findTyped(t, '');
  else if (id === 'unused-counted-toggle' && view?.unusedCounted) { view.unusedCounted = false; rerender(); }
  else if (id === 'mark-legend-toggle' && view?.legendOpen) { view.legendOpen = false; rerender(); }
  else if (t && view?.openFile && !(state.page === 'library' && state.libraryView === 'files')) {
    const prev = view.openFile;
    if (prev.occurrenceId?.startsWith('own-')) {
      setFile(t);
      focusCleared(document.getElementById(partId('file', prev.id, prev.occurrenceId)) ?? document.getElementById(partId('file', prev.id)));
    } else setFile(t, undefined, undefined, true);
  }
  else if (state.page === 'library' && state.libraryView === 'list' && selecting()) { if (!cancelAsk()) stopSelecting(); rerender(); }
});
// A press outside the Library's open Filter panel closes it without redrawing, so the target keeps its own click and focus.
let pressedInFilter = false;
document.addEventListener('pointerdown', event => { pressedInFilter = !!(event.target as Element | null)?.closest?.('.filter-wrap'); }, true);
document.addEventListener('click', event => {
  if (!views.library.filterOpen || (event.detail && pressedInFilter) || (event.target as Element | null)?.closest?.('.filter-wrap')) return;
  views.library.filterOpen = false;
  document.getElementById('library-filter-panel')?.remove();
  const door = document.getElementById('library-filter');
  door?.setAttribute('aria-expanded', 'false');
  door?.removeAttribute('aria-controls');
}, true);
