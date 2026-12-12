// The activity feed on the history route. activityview.ts words observations and action results. Older records
// and library changes keep their recovery controls, newest first, with
// Undo or Restore where kept content allows (CON-02, DEL-03), a collapsible version list under the row when two or more kept
// versions can be made current (each with its file mark and Use), and a top toolbar with search, event kind and Keep (settingspage.ts historyWindowControl).
// Skills', MCP servers', agents' and Add found items automatically's entries are worded and decided by historyactions.ts; here are
// profiles', base instructions', Manage switches' and pre-library entries, plus in-place folds for 3+ recorded tool lists (including all tools),
// and the file mark after the name of an item Central Knot holds, its file opening under that row (historyFiles, fileMark: its
// current version; of one it deleted, the last version kept; of a kept choice, versionFile; of a result band naming one to four items, bandMark, opening in .bands under the band, with its row tinted .history-band-row while the band stands). The name of one it no longer holds is muted and says so on its
// hover (gone), a deleted one's mark beside it.
import { DAY_MS, plural, timesApart } from './model.ts';
import { recoveryButtons } from './sharededitor.ts';
import { absentKinds, baseDraftTyped, parkedAdditions, toolDraftTyped, acting, showPage, homeTools, noToolManaged, rerender, restoreEvent, shownPath, state, touchedToolsPhrase } from './app.ts';
import { noToolsState } from './pages.ts';
import { andList, autoAddName, pageNames, sameTools, toolName, touchedTools } from './words.ts';
import { changeWords, entryTurns, NO_PROFILE, undoOffered, undoWords, wholeCounts } from './profileplan.ts';
import { linkLabel } from './sourcelink.ts';
import { activityWords, changedText, eventDiff, linkedItems } from './activityview.ts';
import { browse } from './pluginstate.ts';
import { outcomeBand, showRow } from './matrix.ts';
import { doneWords, entriesNow, reversedWords, entryKind, everythingAction, everythingSentence, keptOver, libraryAction, libraryEntry, librarySentence, versionChoices, whoseVersion } from './historyactions.ts';
import { inLibrary, libraryWords } from './libraryrow.ts';
import { button, emptyState, findInput, fold, h, icon, rereadBand, type Child } from './dom.ts';
import { bandMark, itemFile, keptFile, pagePlace, placePanel, versionFile, type FileMark } from './filepanel.ts';
import type { IconName } from './icons.ts';
import { askManage, manageLocked, manageQuestion, manageTool, resumeWords } from './managecard.ts';
import { historyWindowControl } from './settingspage.ts';
import type { LibraryItem } from './library.ts';
import type { HarnessId, HistoryEvent } from './types.ts';

const who = (tool?: string) => (tool ? toolName(tool) : 'Central Knot');
/** Folded tool lists (`${event.id}-${index}`), open version-choice lists (`event.id`) and Find text kept for the visit. */
const openToolFolds = new Set<string>();
const openVersionFolds = new Set<string>();
const openWrites = new Set<string>();
let find = '';
let filter: Filter = 'All events';
let newer = false;
/** Clears open History tool folds, version-choice lists and Find text on page leave or home switch (app.ts). */
export function forgetHistoryFolds() {
  newer = false;
  expanded.clear();
  differences.clear();
  filter = 'All events';
  openToolFolds.clear();
  openVersionFolds.clear();
  openWrites.clear();
  find = '';
}
function setFind(text: string, focus = false) {
  newer = false;
  find = text;
  document.getElementById('history-scroll')?.scrollTo?.(0, 0);
  rerender();
  if (focus) document.getElementById('history-find')?.focus();
}
type ToolFormat = (touched: string[], inHome: string[]) => string;
interface RowChoice { choice: { tool: HarnessId; tools: HarnessId[]; hash: string }; mark?: FileMark }
/** Moves keyboard focus after a version choice vanishes: the row's next Use, its single link, or the row itself. */
function focusAfterUse(eventId: string, index: number) {
  const list = document.getElementById(`history-versions-list-${eventId}`);
  const uses = list ? [...list.querySelectorAll<HTMLElement>('.btn')] : [];
  const row = document.getElementById(`history-row-${eventId}`);
  const target = uses[Math.min(index, uses.length - 1)]
    ?? row?.querySelector<HTMLElement>('.history-choice-one')?.querySelector<HTMLElement>('.btn')
    ?? row;
  if (target === row && row && !row.hasAttribute('tabindex')) row.tabIndex = -1;
  target?.focus({ preventScroll: true });
}
const useChoice = (eventId: string, choice: RowChoice['choice'], index: number) => (clickEvent: MouseEvent) => {
  const byKey = clickEvent.detail === 0;
  void restoreEvent(eventId, choice.hash, choice.tools).then(() => {
    if (byKey && state.page === 'history' && !document.getElementById(`history-${eventId}-${choice.tool}`)) focusAfterUse(eventId, index);
  });
};

/** The skill, MCP server or agent an entry is about, as Central Knot's library holds it now (deleted or not). */
const itemOf = (event: HistoryEvent) => { const entry = libraryEntry(event); return entry && state.home?.[entry.kind].library?.[entry.key]; };
/** A take-over's entry names the copy's path as the page shows paths (from ~, or "…" inside another home). */
const pathsShown = (event: HistoryEvent): HistoryEvent => (event.kind === 'took-over' ? { ...event, losers: event.losers.map(copy => (copy.path ? { ...copy, path: shownPath(copy.path) } : copy)) } : event);
/** History as a file panel's place (filepanel.ts pagePlace): an item's file, opened at one of the rows naming it, under that row. */
const historyFiles = pagePlace('history');
/** The file mark after an entry's name: an item Central Knot holds, its current version (filepanel.ts itemFile); else one it deleted, the last version kept (keptFile). */
const fileMark = (event: HistoryEvent) => { const entry = libraryEntry(event);
  return entry && (itemFile(historyFiles, entry.kind, entry.key, event.id) ?? keptFile(historyFiles, entry.kind, entry.key, event.id)); };
/** Whether a row names an item Central Knot no longer holds (deleted, or no record at all): its name is muted and its hover says so; a deleted one's has its mark. */
const gone = (event: HistoryEvent) => !!libraryEntry(event) && !inLibrary(itemOf(event));
/** Whether the entry is another's Undo: that one's `undoneBy` names it. */
let undoIds = new Set<string>();
const undid = (event: HistoryEvent) => undoIds.has(event.id);

/**
 * What an entry says. A library item's entry says it in the library's words (historyactions.ts); one from before an item was
 * on the library that the library has no words for keeps a general sentence below. `action`: the button profiles' and the base
 * instructions' entries offer (a library item's are libraryButtons).
 */
function describe(event: HistoryEvent, formatTools: ToolFormat, hasChoices = false): { glyph: IconName; text: string; action?: string } {
  if (event.activity) return activityWords(event.activity);
  const entry = libraryEntry(event);
  const library = entry && librarySentence(pathsShown(event), libraryWords[entry.kind], state.home?.[entry.kind].tools ?? [], itemOf(event), undid(event), { row: true, tools: formatTools, choices: hasChoices });
  if (library) return library;
  const phrase = (touched: string[]) => formatTools(touched, homeTools());
  const order = event.orderProved ? '' : ' Order not proved; the fixed tool order decided.';
  // A Pull's edit or deletion of the base instructions: said as the pull, undone or not.
  if (event.base) return pulledBase(event, event.base.list.tools.length ? phrase(event.base.list.tools) : '');
  if (event.kind === 'profile') return profileSwitch(event);
  if (event.kind === 'managing' && event.managing) return managingWords(event.managing);
  if (event.kind === 'everything') return { ...everythingSentence(event), action: everythingOffer(event)?.label };
  // Pull from the git repo, before the library: said as a pull, whichever way sync carried it.
  if (event.via === 'repo' && !event.undoneBy) {
    if (event.kind === 'deleted') return { glyph: 'git-branch', text: 'Removed in the git repo, so Pull deleted it from the tools it synced to.' };
    if (event.kind === 'chosen') return { glyph: 'git-branch', text: `Pulled from the git repo; it replaced the copy in ${phrase(event.losers.map(loser => loser.tool))}.` };
    if (event.kind === 'edit') return { glyph: 'git-branch', text: `Pulled from the git repo into ${who(event.winner?.tool)}${event.losers.length ? `, then copied to ${phrase(event.losers.map(loser => loser.tool))}` : ''}.` };
    if (event.kind === 'added') return { glyph: 'git-branch', text: `Pulled from the git repo and added to ${phrase(event.losers.map(loser => loser.tool))}.` };
  }
  const tools = (list: { tool: string }[]) => phrase(list.map(entry => entry.tool));
  switch (event.kind) {
    case 'edit': return { glyph: 'pencil-line', text: `Edited in ${who(event.winner?.tool)}, then copied to ${tools(event.losers) || 'the others'}.` };
    case 'conflict': {
      const lost = [...new Set(event.losers.filter(loser => loser.hash !== event.previous).map(loser => loser.tool))];
      const over = lost.length > 2 ? `edits in ${phrase(lost)}` : `${lost.length ? phrase(lost) : 'another'}’s`;
      return { glyph: 'diff', text: `${who(event.winner?.tool)}’s edit won over ${over}.${order}` };
    }
    case 'deleted': return { glyph: 'trash-2', text: `Deleted${event.winner ? ` in ${who(event.winner.tool)}` : ''}, then removed from the other tools it synced to.` };
    case 'kept-edit': return { glyph: 'diff', text: `${who(event.winner?.tool)}’s edit was kept over a deletion in ${tools(event.losers)}.${order}` };
    case 'chosen': return { glyph: 'check', text: `You chose ${who(event.winner?.tool)}’s copy; it replaced ${andList(event.losers.map(loser => who(loser.tool)))}’s.` };
    case 'switched': {
      const turned = (disabled: boolean) => phrase((event.switched ?? []).filter(entry => entry.disabled === disabled).map(entry => entry.tool));
      const switched = event.switched ?? [];
      const text = [switched.some(entry => entry.disabled) && `turned off in ${turned(true)}`, switched.some(entry => !entry.disabled) && `turned on in ${turned(false)}`].filter(Boolean).join('; ');
      const one = switched.length === 1 ? who(switched[0].tool) : undefined;
      return { glyph: 'circle-off', text: `${text.charAt(0).toUpperCase()}${text.slice(1)}, using ${one ? `${one}’s` : 'each tool’s'} own switch.` };
    }
    case 'removed': return { glyph: 'circle-minus', text: `Removed from ${tools(event.losers)}; Central Knot kept the ${event.losers.length === 1 ? 'copy' : 'copies'}.` };
    // A skill's copies taken over before Central Knot kept versions (Replace with managed copies): past.
    case 'took-over': return { glyph: 'arrow-down-to-line', text: `Took over its copies outside Central Knot${event.undoneBy ? '; this was undone, and they were put back as they were' : ''}.` };
    case 'written': return { glyph: 'pencil-line', text: 'Central Knot replaced Claude Code’s own entry with the synced one, and kept it.' };
    case 'added': {
      const what = event.rejoined ? 'Syncing it there again' : 'Turning it on';
      return { glyph: 'plus', text: event.undoneBy ? `${what} added copies to ${tools(event.losers)}; they were removed again.` : `${what} added ${event.losers.length === 1 ? 'a copy' : 'copies'} to ${tools(event.losers)}.` };
    }
    case 'restored': return { glyph: 'undo-2', text: `Undid an earlier change; the version from before it was back${event.losers.length ? ` in ${tools(event.losers)}` : ''}.` };
    // Every library item's entry of these kinds has the library's words (historyactions.ts).
    default: return { glyph: 'circle-check', text: 'Changed.' };
  }
}

/** Describes a History row and builds its sentence element, folding 3+ recorded tool lists (including all tools) into in-place folds under the sentence. */
function rowAbout(event: HistoryEvent, hasChoices = false): { glyph: IconName; action?: string; node: HTMLElement } {
  const groups: { label: string; names: string }[] = [];
  // formatTools splices `\0<group index>\0` markers into the plain sentence so rowAbout can swap each slot for a fold below.
  const formatTools: ToolFormat = (touched, inHome) => {
    const { tools, all, names, fold: label } = touchedTools(touched, inHome);
    const shown = all ? `all ${tools.length} tools` : label;
    return shown ? `\0${groups.push({ label: shown, names }) - 1}\0` : names;
  };
  const described = describe(event, formatTools, hasChoices);
  // What it also changed in a tool's own settings (Pi's skills list: HistoryEvent settingsChanged) follows its words.
  const text = [described.text, ...(event.settingsChanged ?? []), ...(event.skipped?.length
    ? ['Skipped ' + andList(event.skipped.map(t => toolName(t.tool))) + '.'] : [])].join(' ');
  if (event.activity || !text.includes('\0')) return { glyph: described.glyph, action: described.action, node: h('div.history-about', {}, text) };
  const opened: HTMLElement[] = [];
  // Odd slots are `\0<group index>\0` markers from formatTools; even slots are literal text (drop a trailing "." and separate a following sentence with " — " so no fold chevron stands before a full stop).
  const inline: Child[] = text.split('\0').map((part, slot) => {
    if (slot % 2 === 0) return slot > 0 ? part.replace(/^\.$/, '').replace(/^\.\s+/, ' — ') : part;
    const group = groups[Number(part)]!;
    const key = `${event.id}-${(slot - 1) / 2}`;
    const open = openToolFolds.has(key);
    const namesId = `history-tools-names-${key}`;
    if (open) opened.push(h('div.fold-body.history-tools-names', { id: namesId }, group.names));
    return fold({
      id: `history-tools-${key}`, toggleId: `history-tools-toggle-${key}`, label: group.label, open,
      controls: open ? namesId : undefined,
      onToggle: now => {
        if (now) openToolFolds.add(key);
        else openToolFolds.delete(key);
        rerender();
      },
    });
  });
  return { glyph: described.glyph, action: described.action, node: h('div.history-about', {}, ...inline, ...opened) };
}

/** The base instructions as a Pull changed them: set for the first time, edited, or deleted; `tools` names the tools that get them. */
function pulledBase(event: HistoryEvent, tools: string): { glyph: IconName; text: string; action: string } {
  if (event.kind === 'deleted') return { glyph: 'git-branch', text: `Deleted in the git repo, so Pull emptied the base instructions${tools ? ` and took them out of ${tools}` : ''}.`, action: 'Undo' };
  const first = !event.base!.text.trim();
  return { glyph: 'git-branch', text: `${first ? 'Added in the git repo, so Pull set' : 'Changed in the git repo, so Pull updated'} the base instructions${tools ? ` in ${tools}` : ''}.`, action: 'Undo' };
}

/**
 * A profile entry (profiles.ts): a switch, or the profiles migration (profilemigrate.ts), with the items it turned On and Off, a
 * plugin's item once however many tools it was turned in. Its Undo is offered while an item, or a plugin item's copy, is still as
 * it left it (profileplan.ts undoOffered). One from before profiles were sets of items has neither list, and is past: it offers nothing.
 */
function profileSwitch(event: HistoryEvent): { glyph: IconName; text: string; action?: string } {
  const was = event.profile!, glyph: IconName = 'sliders-horizontal';
  // What it did, items and plugins alike, or "nothing changed" (profileplan.ts changeWords).
  const did = changeWords(entryTurns(was), wholeCounts({ steps: was.wholeSteps }), 'did') || 'nothing changed';
  if (was.undoOf) return { glyph, text: was.applied ? `Undid Apply of profile ${was.toName}: ${did}.` : `Undid the switch to ${was.toName}: ${did}.` };
  if (!was.on && !was.off) return { glyph, text: `Switched to ${was.toName ?? NO_PROFILE} with each tool’s own switches, before profiles were sets of items.` };
  const action = state.home && undoOffered(event, state.home) ? 'Undo' : undefined;
  if (was.migrated) {
    const off = was.off ?? [];
    return { glyph, text: `Profiles are sets of items now: ${plural(off.length, 'item')} ${was.toName ?? 'a profile'} held off in every tool ${off.length === 1 ? 'is' : 'are'} off now, and the switches profiles had set in tools are released.`, action };
  }
  return { glyph, text: was.applied ? `Applied profile ${was.toName}: ${did}.` : `Switched to ${was.toName}: ${did}.`, action };
}

/**
 * A tool's Manage switch turned (toolchoice.ts), said as what holds from then on. While the tool is still present in that state,
 * the row offers the reverse act (managingRow, through managecard.ts manageTool); each change sync made keeps its own entry.
 */
const managingWords = ({ tool, on }: NonNullable<HistoryEvent['managing']>): { glyph: IconName; text: string } => (on
  ? { glyph: 'boxes', text: `Central Knot manages ${toolName(tool)} from here on: sync brings it into line, each change with its own entry.` }
  : { glyph: 'boxes', text: `Left out from here on: Central Knot writes nothing in ${toolName(tool)}, and its copies there stay as they are.` });

/**
 * A Manage entry's reverse button and panel: Leave <tool> out again, acting at once; or Manage <tool>, which asks the card's own
 * question in the row first (managecard.ts askManage, manageQuestion), whose button is Manage <tool> too.
 */
function managingRow(event: HistoryEvent): [HTMLElement | null, HTMLElement | null] {
  const home = state.home, entry = event.managing;
  if (!home || !entry || !home.sync.present.includes(entry.tool) || home.sync.managed.includes(entry.tool) !== entry.on) return [null, null];
  const disabled = manageLocked(home) ?? acting(), name = toolName(entry.tool);
  if (entry.on) {
    const help = `Its copies stay. Central Knot stops writing there.${resumeWords(home)}`;
    return [button({ variant: 'link', size: 'small', label: `Leave ${name} out again`, name: `Leave ${name} out again: ${help}`,
      id: `history-${event.id}`, disabled, attrs: { title: help }, onclick: () => void manageTool(entry.tool, false, home.home) }), null];
  }
  const asking = manageQuestion(home, entry.tool, event.id);
  if (asking) return [null, asking];
  return [button({ variant: 'link', size: 'small', label: `Manage ${name}`, name: `Manage ${name}: asks what that does there first`,
    id: `history-${event.id}`, disabled, onclick: () => void askManage(entry.tool, event.id) }), null];
}

/** What an Add found items automatically entry offers now (historyactions.ts everythingAction), from History and the libraries as the page read them. */
const everythingOffer = (event: HistoryEvent) => (state.home && state.history.data ? everythingAction(event, state.history.data, entriesNow(state.home)) : undefined);

/** Skills, MCP servers, agents, profile switches, tools' Manage switches and Add found items automatically share History; each row says which it is. */
const kindOf = (event: HistoryEvent) => {
  if (event.activity) {
    const of = category(event);
    return of === 'Plugins' ? 'Plugin' : of === 'Hooks' ? 'Hook' : of === 'All events' ? 'Event' : of;
  }
  const of = entryKind(event);
  return of ? ({ skill: 'Skill', mcp: 'MCP server', agent: 'Agent' } as const)[of] : event.kind === 'profile' ? 'Profile' : event.kind === 'managing' ? 'Tool' : event.kind === 'everything' ? 'Setting' : 'Instructions';
};
/** Display name of an entry: older `kind: 'everything'` entries map from their stored label to `autoAddName`. */
const entryName = (event: HistoryEvent) => event.activity ? activityWords(event.activity).name : (event.kind === 'everything' ? autoAddName : event.item);
/** Rows are grouped by day (day headings); each row shows its time in minutes, every row in one form (model.ts timesApart). */
const day = (iso: string) => {
  const date = new Date(iso);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === new Date(Date.now() - DAY_MS).toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
};
/** What a profile's, the base instructions' or Add found items automatically's action will do, said before the click. */
const actionHelp = (event: HistoryEvent) => (event.kind === 'profile'
  ? `Undo: ${undoWords(event, state.home!)}, as each was before this; an item changed since stays as it is`
  : event.kind === 'everything' ? everythingOffer(event)?.help ?? ''
    : 'Put the base instructions back as they were before this Pull, and in the tools that got them (where their file is unchanged since)');

/** Whether an unmarked whole-item switch row has already been reversed by a later ordinary switch (never mutating history). */
function supersededSwitch(event: HistoryEvent, item: LibraryItem | undefined): boolean {
  if (!item || item.deleted || event.undoneBy || event.cause !== 'switch' || event.only || event.exceptOnly || event.tookFrom?.length) return false;
  if (event.kind !== 'off' && event.kind !== 'on') return false;
  if (item.on !== (event.kind === 'off')) return false;
  if (event.wasExcept !== undefined || event.nowExcept !== undefined) {
    return event.wasExcept !== undefined && event.nowExcept !== undefined && sameTools(item.except, event.wasExcept);
  }
  return true;
}

/** A library entry's buttons (historyactions.ts): its own action, then a link + file mark for one version choice or a fold for two or more. */
function libraryButtons(event: HistoryEvent, choices: RowChoice[]) {
  const entry = libraryEntry(event)!, item = itemOf(event);
  // A skill's own switches as the page last read them, so an action that would change nothing there is not offered.
  const loads = entry.kind === 'skills' ? state.home?.skills.items.find(row => row.key === entry.key)?.loads : undefined;
  const own = libraryAction(event, item, entriesNow(state.home!)(event).now, undefined, loads);
  const link = (label: string, help: string, id: string, onclick: (clickEvent: MouseEvent) => void) =>
    button({ variant: 'link', size: 'small', label, name: `${label} (${event.item}): ${help}`, id, disabled: acting(), attrs: { title: help }, onclick });
  // Restore over an item of that name made since (a found copy that isn't the restored version): it is kept as a version.
  const found = own?.label === 'Restore' ? state.home?.[entry.kind].items.find(row => row.key === entry.key) : undefined;
  const over = Object.entries(found?.copies ?? {}).filter(([, copy]) => copy && copy.hash !== item?.hash).map(([tool]) => tool);
  const help = own && over.length ? `${own.help}. ${keptOver(event.item, over)}` : own?.help;
  const one = choices.length === 1 ? choices[0]! : undefined;
  const open = openVersionFolds.has(event.id);
  const choiceHelp = (tools: readonly HarnessId[]) => `Make ${whoseVersion(tools)} of ${event.item} the current one`;
  const choiceControl = one
    ? h('span.history-choice-one', {},
      link(`Use ${whoseVersion(one.choice.tools)}`, choiceHelp(one.choice.tools), `history-${event.id}-${one.choice.tool}`, useChoice(event.id, one.choice, 0)),
      one.mark?.mark)
    : choices.length > 1 ? fold({
      id: `history-versions-fold-${event.id}`, toggleId: `history-versions-${event.id}`, label: 'Use another version…', open,
      controls: open ? `history-versions-list-${event.id}` : undefined,
      onToggle: now => { if (now) openVersionFolds.add(event.id); else openVersionFolds.delete(event.id); rerender(); },
    }) : null;
  if (!own && !choiceControl && supersededSwitch(event, item)) return [h('span.history-done', {}, reversedWords(event))];
  return [own ? link(own.label, help!, `history-${event.id}`, () => void restoreEvent(event.id)) : null, choiceControl];
}

/** Kept versions opened under a row by Use another version…: holder name(s), file mark, and Use. */
const versionList = (event: HistoryEvent, choices: RowChoice[]) => h('ul.history-versions', { id: `history-versions-list-${event.id}` },
  choices.map(({ choice, mark }, index) => {
    const text = whoseVersion(choice.tools), label = `Use ${text}`;
    return h('li.history-version', {},
      h('span.history-version-who', {}, text),
      mark?.mark,
      button({ variant: 'link', size: 'small', label: 'Use', name: label, id: `history-${event.id}-${choice.tool}`, disabled: acting(),
        attrs: { title: label }, onclick: useChoice(event.id, choice, index) }));
  }));

/** A profile's or the base instructions' Undo (or Redo), naming what it undoes: "Undo switch", or "Undo pull in Claude Code and Codex". */
function actions(event: HistoryEvent, action?: string) {
  if (!action) return h('span');
  // A base no tool gets is undone in Central Knot alone, so its Undo names no tools.
  const scope = event.base?.list.tools.length ? `in ${touchedToolsPhrase(event.base.list.tools)}` : '';
  // A Pull's Undo says that it undoes the pull.
  const verb = action === 'Undo' && event.via === 'repo' ? 'Undo pull' : action;
  const label = event.kind === 'profile' ? (event.profile?.applied ? action : `${action} switch`) : `${verb} ${scope}`.trim();
  const control = button({ variant: 'link', size: 'small', label, name: `${label} ${entryName(event)}: ${actionHelp(event)}`, id: `history-${event.id}`, disabled: acting(), onclick: () => void restoreEvent(event.id) });
  control.title = actionHelp(event);
  return control;
}

const filters = ['All events', 'Skills', 'Instructions', 'Hooks', 'Plugins', 'MCP', 'Agents', 'Profiles', 'Tools', 'Settings'] as const;
type Filter = typeof filters[number];
const partFilter = { skill: 'Skills', agent: 'Agents', mcp: 'MCP' } as const;

function category(event: HistoryEvent): Filter {
  const kind = entryKind(event), a = event.activity;
  if (kind) return partFilter[kind];
  if (a) return a.kind === 'hook' ? 'Hooks' : a.kind === 'plugin' || a.kind === 'plugin-check' ? 'Plugins'
    : a.kind === 'instructions' ? 'Instructions' : a.kind === 'check' || a.kind === 'signin' ? 'MCP' : 'All events';
  return event.kind === 'profile' ? 'Profiles' : event.kind === 'managing' ? 'Tools' : event.kind === 'everything' ? 'Settings' : 'Instructions';
}

function matches(event: HistoryEvent, needle: string) {
  if (filter !== 'All events' && category(event) !== filter && !linkedItems(event).some(item => partFilter[item.kind] === filter)) return false;
  if (!needle) return true;
  const a = event.activity, words = a && activityWords(a);
  const details = words ? [words.name, words.text, ...words.details, words.change && changedText(words.change),
    a && 'path' in a && a.path, a?.kind === 'instructions' && a.written?.map(file => file.path).join(' '), a?.kind === 'check' && a.names.join(' ')]
    : [describe(event, tools => tools.map(toolName).join(' ')).text, ...event.losers.map(t => toolName(t.tool)),
      ...(event.skipped ?? []).map(t => toolName(t.tool) + ' ' + t.reason), ...(event.nowExcept ?? []).map(toolName), event.link];
  return [entryName(event), category(event), ...details].filter(Boolean).join(' ').toLowerCase().includes(needle);
}

/** Only actual library events explicitly identified by the updating pass tuck under the plugin result.
 * Their controls, original ids and restore rules remain the same. Orphan entries stand alone as before. */
function feed(events: HistoryEvent[], needle: string) {
  const byId = new Map(events.map(e => [e.id, e]));
  const children = new Map<string, HistoryEvent[]>(), nested = new Set<string>();
  for (const event of events) for (const ref of linkedItems(event)) {
    const item = ref.history ? byId.get(ref.history) : undefined;
    if (!item || entryKind(item) !== ref.kind || nested.has(item.id)) continue;
    nested.add(item.id);
    children.set(event.id, [...children.get(event.id) ?? [], item]);
  }
  const top = events.filter(e => !nested.has(e.id));
  const results = top.filter(e => matches(e, needle) || children.get(e.id)?.some(child => matches(child, needle)));
  const listed = results.flatMap(e => {
    const items = children.get(e.id) ?? [];
    return expanded.has(e.id) ? [e, ...items.filter(child => filter === 'All events' || filter === 'Plugins' || category(child) === filter)] : [e];
  });
  return { listed, nested, count: results.length, total: top.length };
}

type Difference = { before: string; after: string; files?: string[] };
const expanded = new Set<string>();
const differences = new Map<string, Difference | null>();
const canCompare = (e: HistoryEvent) => !!(libraryEntry(e) && e.previous && (e.winner?.hash || e.version) && e.previous !== (e.winner?.hash || e.version));
async function compare(event: HistoryEvent): Promise<Difference | undefined> {
  const entry = libraryEntry(event)!;
  const api = window.centralKnot;
  if (entry.kind === 'skills') return api.eventChange(event.id);
  const read = async (hash: string) => {
    if (entry.kind === 'mcp') return (await api.serverStored(entry.key, hash))?.text;
    const agent = await api.agentVersion(entry.key, hash);
    return agent ? [agent.name, agent.description, '', agent.prompt].join('\n') : undefined;
  };
  const [before, after] = await Promise.all([read(event.previous!), read(event.winner?.hash || event.version!)]);
  if (before !== undefined && after !== undefined) return { before, after };
}

function readDifference(event: HistoryEvent) {
  if (!canCompare(event) || differences.has(event.id)) return;
  const visit = state.visit, home = state.home?.home;
  void compare(event).catch(() => undefined).then(change => {
    if (state.page !== 'history' || state.visit !== visit || state.home?.home !== home || !expanded.has(event.id)) return;
    differences.set(event.id, change ?? null);
    rerender();
  });
}

function expand(event: HistoryEvent) {
  if (!expanded.delete(event.id)) {
    expanded.add(event.id);
    readDifference(event);
  }
  rerender();
}

/** Back/Forward restores this visit, unlike a new navigation. Keep ids only and re-read versions on return. */
export function historyVisit() {
  const query = find, selected = filter, opened = [...expanded];
  return () => {
    find = query;
    filter = selected;
    for (const id of opened) {
      const event = state.history.data?.find(e => e.id === id);
      if (event) { expanded.add(id); readDifference(event); }
    }
  };
}

function disclosure(id: string, label: string, content: Child) {
  return h('details.event-write', { id, open: openWrites.has(id), ontoggle: (e: Event) => {
    const element = e.currentTarget as HTMLDetailsElement;
    if (!element.isConnected) return;
    if (element.open) openWrites.add(id); else openWrites.delete(id);
  } }, h('summary', {}, label), content);
}

function eventDetail(event: HistoryEvent) {
  const a = event.activity, entry = libraryEntry(event), words = a && activityWords(a);
  const link = (label: string, action: () => void) => button({ label, id: `history-open-${event.id}`, name: `${label} · ${entryName(event)}`,
    variant: 'link', size: 'small', icon: 'arrow-up-right', onclick: action });
  const absent = absentKinds();
  const open = (category(event) === 'Plugins' && absent.includes('plugins')) || (category(event) === 'Hooks' && absent.includes('hooks'))
    || (category(event) === 'MCP' && absent.includes('mcp')) || (category(event) === 'Instructions' && absent.includes('instructions'))
    || (entry && absent.includes(entry.kind)) || (event.kind === 'profile' && noToolManaged()) ? null
    : a?.kind === 'plugin' ? link('View plugin', () => browse({ source: a.source, plugin: a.plugin, tab: 'plugins' }))
    : a?.kind === 'plugin-check' ? link('View plugins', () => showPage('plugins'))
    : a?.kind === 'hook' ? link('View hooks', () => showPage('hooks'))
    : a?.kind === 'instructions' || event.base ? link('View instructions', () => showPage('instructions'))
    : a?.kind === 'check' || a?.kind === 'signin' ? link(pageNames.mcpsignin, () => showPage('mcpsignin'))
    : entry && !gone(event) ? link(entry.kind === 'mcp' ? 'View configuration' : 'View ' + kindOf(event).toLowerCase(), () => showRow(entry.kind, entry.key))
    : event.kind === 'profile' ? link('View profiles', () => showPage('profiles'))
    : event.kind === 'managing' ? link('View tools', () => showPage('harnesses'))
    : event.kind === 'everything' ? link('View settings', () => showPage('settings')) : null;
  const sources = event.via === 'repo' || event.cause === 'pulled' ? 'Git repo' : event.link ? linkLabel(event.link)
    : event.cause === 'deleted-by-hand' ? undefined : event.winner ? toolName(event.winner.tool) : event.foundIn && andList(event.foundIn.map(toolName));
  const tools = [...new Set([...event.losers.map(t => t.tool), ...(event.switched ?? []).map(t => t.tool),
    ...(event.base?.list.tools ?? []), ...(event.only ? [event.only] : [])])];
  const files = a?.kind === 'instructions' ? a.written ?? [] : [];
  const written = files.filter(file => file.before === undefined || file.after === undefined).map(w => w.path);
  const paths = [...new Set([...(a && 'path' in a && a.path ? [a.path] : []), ...written])];
  const fileList = paths.map(path => h('div.event-path', { title: path }, shownPath(path)));
  const compared = differences.get(event.id);
  const change = words?.change ?? compared;
  const recovery = state.home?.instructionScope?.recovery;
  const currentEdit = recovery && a?.kind === 'instructions' && recovery.id === a.recoveryId
    && state.home?.sync.access.allowed && state.home.sync.gate.state === 'ready'
    && !baseDraftTyped() && !toolDraftTyped() && !parkedAdditions().length;
  return h('div.event-detail', { id: `history-detail-${event.id}` },
    h('div.event-metadata', {}, new Date(event.at).toLocaleString()),
    sources && h('div', {}, 'From ' + sources),
    tools.length ? h('div', {}, 'Affected tools · ' + andList(tools.map(toolName))) : null,
    event.skipped?.map(t => h('div.tone-warning', {}, toolName(t.tool) + ' · ' + t.reason)) ?? [],
    event.nowExcept?.length ? h('div', {}, 'Kept out of ' + andList(event.nowExcept.map(toolName))) : null,
    words?.details.map(line => h('div', {}, line)) ?? [],
    compared?.files?.length ? h('div', {}, 'Changed files · ' + andList(compared.files)) : null,
    compared && compared.before === compared.after ? h('div', {}, 'The main document text stayed the same.') : null,
    change ? eventDiff(event.id, change) : canCompare(event) ? h('div', {}, change === null ? 'A version is unavailable.' : 'Reading versions…') : null,
    currentEdit ? recoveryButtons(recovery.id, recovery.keep, 'history-recover-' + event.id) : null,
    open,
    files.map(({ before, after, path, tool, readers }, i) => before === undefined || after === undefined ? null
      : disclosure(`history-write-${event.id}-${i}`, andList((readers ?? [tool]).map(toolName)) + ' · ' + shownPath(path),
        eventDiff(event.id + '-' + i, { before, after }))),
    a?.kind === 'hook' && (a.before.includes('"matcher"') || a.after.includes('"matcher"'))
      ? disclosure('history-declaration-' + event.id, 'Full declarations', h('div', {},
        a.before && h('pre.event-code', {}, a.before), a.after && h('pre.event-code', {}, a.after))) : null,
    paths.length > 1 ? disclosure('history-files-' + event.id, plural(paths.length, 'file'), h('div', {}, fileList)) : fileList,
    entry?.kind === 'mcp' && !absent.includes('mcp') ? button({ variant: 'link', size: 'small', icon: 'plug', id: `history-mcp-${event.id}`,
      label: pageNames.mcpsignin, onclick: () => showPage('mcpsignin') }) : null);
}

function detailControl(event: HistoryEvent) {
  const open = expanded.has(event.id);
  return h('button.event-toggle', { type: 'button', id: `history-expand-${event.id}`, 'aria-expanded': String(open),
    'aria-label': `${open ? 'Hide' : 'Show'} details for ${entryName(event)} · ${new Date(event.at).toLocaleString()}`,
    'aria-controls': open ? `history-detail-${event.id}` : undefined, onclick: () => expand(event),
    onkeydown: (key: KeyboardEvent) => {
      if (key.key !== 'ArrowDown' && key.key !== 'ArrowUp') return;
      key.preventDefault();
      const buttons = [...document.querySelectorAll<HTMLElement>('.event-toggle')];
      buttons[buttons.indexOf(key.currentTarget as HTMLElement) + (key.key === 'ArrowDown' ? 1 : -1)]?.focus();
    },
  }, icon(open ? 'chevron-down' : 'chevron-right'));
}

// The renderer normally restores pixel offsets. With new rows above the viewport that would lose the
// current paragraph. Anchor the first visible row instead, with a short route to the new events.
export function keepHistoryPlace(events: HistoryEvent[]) {
  const scroller = document.getElementById('history-scroll');
  if (!scroller || (!scroller.scrollTop && !expanded.size) || events.at(-1)?.id === state.history.data?.at(-1)?.id) return;
  const top = scroller.getBoundingClientRect().top;
  const row = [...scroller.querySelectorAll<HTMLElement>('.history-row')].find(r => r.getBoundingClientRect().bottom > top);
  if (!row) return;
  const offset = row.getBoundingClientRect().top;
  const needle = find.trim().toLowerCase();
  const old = new Set(state.history.data?.map(e => e.id));
  newer ||= feed([...events].reverse(), needle).listed.some(e => !old.has(e.id));
  return () => {
    const target = document.getElementById(row.id), list = document.getElementById('history-scroll');
    if (target && list) list.scrollTop += target.getBoundingClientRect().top - offset;
  };
}

export function historyPage() {
  // From History's own read (pagedata.ts): what it found, else that it is reading or could not read.
  const events = state.history.data;
  if (!events) {
    const shown = outcomeBand();
    return h('div.page', {}, h('div.toolbar'), shown ? h('div.bands', {}, shown) : null, h('div.scroll', {}, h('p.empty', {}, state.history.state === 'failed' ? 'History could not be read.' : 'Reading History…')));
  }
  // Each row's marks (its name's and any shown kept versions'), and the one file open at one of them, are worked out before the list is drawn, an empty one too (placePanel).
  undoIds = new Set(events.flatMap(e => e.undoneBy ? [e.undoneBy] : []));
  const ordered = [...events].reverse();
  const needle = find.trim().toLowerCase();
  const { listed, nested, count, total } = feed(ordered, needle);
  const rows = listed.map(event => {
    const entry = libraryEntry(event);
    const raw = entry ? versionChoices(event, itemOf(event)) : [];
    const showMarks = raw.length === 1 || (raw.length > 1 && openVersionFolds.has(event.id));
    const choices: RowChoice[] = raw.map(choice => ({
      choice,
      mark: showMarks && entry ? versionFile(historyFiles, entry.kind, entry.key, choice.hash, choice.tools, event.id) : undefined,
    }));
    const itemMark = fileMark(event);
    return { event, entry, choices, itemMark, marks: [itemMark, ...choices.map(choice => choice.mark)] };
  });
  // A refused Undo, a Manage click, a version choice, a Restore with reload advice, an Undo that ended the profile in use, or an outcome carrying its own action/plugin result shows in a band; other results here are in the status bar.
  const showBand = state.outcome?.page === 'history' && (!events.length || state.outcome.warn || state.outcome.historyBand || !!state.outcome.reloads?.length || !!state.outcome.profileLine || !!state.outcome.act || !!state.outcome.plugins?.length);
  const band = bandMark(historyFiles, showBand && (events.length > 0 || !noToolManaged())), bandMarks = [...band.values()];
  const file = placePanel(historyFiles, [...bandMarks, ...rows.flatMap(row => row.marks)]);
  const bandPanel = file && bandMarks.includes(file.mark) ? file.panel : null;
  const shown = showBand ? outcomeBand(undefined, band) : null;
  const reread = rereadBand(state.history);
  const bands = reread || shown ? h('div.bands', {}, reread, shown, bandPanel) : null;
  if (!events.length) {
    if (noToolManaged()) return h('div.page', {}, bands, historyWindowControl(), noToolsState('history'));
    return h('div.page', {}, bands, h('div.scroll.history-empty-scroll', { id: 'history-scroll' }, historyWindowControl(),
      emptyState('history', 'No changes yet', 'Edits, sync results and tool checks will appear here.')));
  }
  const bandRowId = showBand ? state.outcome?.undo?.id : undefined;
  const bar = historyWindowControl(
    h('label.find', {}, icon('search', 16, 'find-glyph'),
      findInput({ id: 'history-find', label: 'Search events', placeholder: 'Search events', value: find, onInput: text => setFind(text), onKeydown: event => {
        if (event.key !== 'Escape' || !find) return;
        event.preventDefault();
        setFind('', true);
      } }),
      find ? button({ variant: 'ghost', size: 'micro', icon: 'x', name: 'Clear', id: 'history-find-clear', onclick: () => setFind('', true) }) : null),
    newer ? button({ variant: 'link', size: 'small', id: 'history-new', label: 'New events', onclick: () => {
      setFind(find);
      document.querySelector<HTMLElement>('.event-toggle')?.focus({ preventScroll: true });
    } }) : null,
    needle || filter !== 'All events' ? h('span.result-count', { id: 'history-find-count', role: 'status' }, `${count} of ${total}`) : null,
    h('span.select', {}, h('select', { id: 'history-kind', 'aria-label': 'Filter events', onchange: (e: Event) => {
      filter = (e.target as HTMLSelectElement).value as Filter;
      setFind(find);
    } }, filters.map(value => h('option', { value, selected: value === filter }, value))), icon('chevrons-up-down', 14)));
  // Two rows in one minute read alike: the list's order says which came first, and each time's hover says it to the second.
  const times = timesApart(listed.map(event => event.at), Date.now(), false, false);
  const latestManage = (tool: HarnessId) => ordered.find(other => other.kind === 'managing' && other.managing?.tool === tool)?.id;
  let previousDay: string | undefined;
  const empty = listed.length ? null : emptyState('search-x', 'Nothing matches', needle ? `“${find.trim()}”${filter === 'All events' ? '' : ' in ' + filter}` : filter,
    button({ variant: 'outline', size: 'small', label: filter === 'All events' ? 'Clear Find' : 'Clear filters', id: 'history-find-clear-empty', onclick: () => { filter = 'All events'; setFind('', true); } }));
  return h('div.page', {}, bar, bands,
    h(`div.scroll${empty ? '.history-empty-scroll' : ''}`, { id: 'history-scroll', onscroll: (e: Event) => {
      const list = e.target as HTMLElement;
      if (newer && list.isConnected && list.scrollTop <= 1) { newer = false; rerender(); }
    } },
      empty ?? h('ul.history-list', {}, rows.flatMap(({ event, entry, choices, itemMark, marks }, index) => {
    const about = rowAbout(event, choices.length > 0);
    const date = day(event.at);
    const heading = !nested.has(event.id) && previousDay !== date ? h('li.history-day', { role: 'presentation' }, date) : null;
    if (!nested.has(event.id)) previousDay = date;
    // The row the standing band describes is tinted like an open-file row; another newest row gets the brief highlight the tables use.
    const bandRow = event.id === bandRowId;
    const fresh = !bandRow && event.id === ordered[0]?.id && Date.now() - Date.parse(event.at) < 8000;
    const managed = event.kind === 'managing' && event.managing && latestManage(event.managing.tool) === event.id ? managingRow(event) : undefined;
    // The row its file is open under holds its panel, after See change's, and is marked as a table's is (.file-anchored).
    const panel = file && marks.includes(file.mark) ? file.panel : null, away = gone(event);
    return [heading, h(`li.history-row${event.undoneBy ? '.history-undone' : ''}${fresh ? '.row-flash' : ''}${panel ? '.file-anchored' : ''}${bandRow ? '.history-band-row' : ''}`,
      { 'data-kind': event.kind, 'data-category': category(event), 'data-activity': event.activity?.kind, 'data-linked': nested.has(event.id),
        onclick: (click: MouseEvent) => {
          if ((click.target as Element).closest('button, summary, .history-tools-names, .event-detail, .history-versions, .manage-question, .details-file-only') || !window.getSelection()?.isCollapsed) return;
          expand(event);
        }, id: `history-row-${event.id}`, ...(event.kind === 'managing' ? { tabIndex: -1 } : {}) },
      h('span.event-emblem', {}, icon(about.glyph, 17)),
      h('span.history-what', {}, h(`strong${away ? '.history-gone' : ''}`, {
        title: away ? `${entryName(event)}: no longer in Central Knot` : entryName(event) }, entryName(event)), itemMark?.mark,
        h('span.history-kind', {}, kindOf(event))),
      h('span.event-time', {}, h('time.history-when', { datetime: event.at, title: new Date(event.at).toLocaleString() }, times[index]), detailControl(event)),
      about.node,
      event.undoneBy ? h('span.history-actions', {}, h('span.history-done', {}, entry ? doneWords(event) : event.kind === 'removed' || event.everything?.undo ? 'Restored' : 'Undone'))
        : h('span.history-actions', {},
          entry?.kind === 'skills' && canCompare(event) && (event.kind === 'edit' || event.kind === 'conflict') && differences.get(event.id) !== null
            ? button({ variant: 'link', size: 'small', label: expanded.has(event.id) ? 'Hide change' : 'See change',
              id: `see-change-${event.id}`, attrs: { class: 'btn link small see-change', 'aria-expanded': String(expanded.has(event.id)) }, onclick: () => expand(event) }) : null,
          entry ? libraryButtons(event, choices) : managed ? managed[0] : actions(event, about.action)),
      choices.length > 1 && openVersionFolds.has(event.id) ? versionList(event, choices) : null,
      expanded.has(event.id) ? eventDetail(event) : null,
      panel,
      managed?.[1] ?? null)];
  }))));
}
