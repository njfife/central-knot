// A plugin's skills, agents and MCP servers as library items in Pi, OpenCode and Antigravity, which have no plugin installer, and in
// Claude Code, Copilot CLI and Codex one placed alone there (library.ts A PLUGIN, and its PLACED ALONE: the table's rows that differ
// for a plugin, decided by SourceSeen `plugin`). This module owns:
// - the plugin's read (readPlugin): its files as catalogdetail.ts pluginFiles reads them from the marketplace's copy
//   (marketplaces.ts locate, never a tool's installed copy), made into one SourceRead per kind by the one reader of a plugin's
//   items (atlink.ts pluginItems, its `marketplace` route), and whether each kind was read whole;
// - running it (runItems): each kind's pass (sources.ts sourceKinds) with that read and the clicks the plugin's switch makes on
//   its items, one pass per kind, as a profile switch makes them, or Use the plugin's (library.ts TAKE), or Put only one item (onlyRun);
//   and its Undo (itemsBack); and the items placed alone in a tool brought into line there once the plugin's install comes or goes
//   (settleAlone);
//   with the one-time move of a root skill an earlier build named otherwise (movedFrom, movedTicks: library.ts A PLUGIN, THE MOVE);
// - what the Plugins page shows of them (itemsView: "Its items", and "has it" in each tool), from one look at the home that every
//   plugin of a view shares (lookAtKinds), with why none of them is on in such a tool, which the run's report says too
//   (pluginstatus.ts notInWhy), structured clashes (`clashes`: own, shared), and each name he has under each tool's box (`yours`).
// When a plugin is read: at a click that brings it into Pi, OpenCode or Antigravity (On, Add, a tool's box ticked), at its Update and
// Update all, and at the automatic updates' check, for a plugin with items (withItemsOf) or a tool new here (marketplaces.ts);
// Off and a box unticked only click. A plugin whose parts from before the library wait to be moved takes this route
// only once they are (pluginstatus.ts waitsToMove). Kept elsewhere: the table (library.ts), the held answer in the tools with an
// installer (plugins.ts pluginHolds), the switch's table (pluginrecord.ts owedTo), and the let-go of an item changed here, in
// every pass (librarypass.ts letGo).
// Known miss: a skill keyed by its folder, or by its plugin's name at the plugin's root (library.ts A SOURCE, the two key rules),
// whose SKILL.md names it otherwise is loaded by Pi, OpenCode and Antigravity under that name, so it can meet a skill of that name there
// unmarked, and through a Git link is a second item.
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { createHash } from 'node:crypto';
import { pluginItems, wasRead, type PluginKindRead } from './atlink.ts';
import type { PluginFiles } from './catalogdetail.ts';
import { keptBack } from './clickplan.ts';
import { aloneId, aloneIn, earlierRootName, fromLinkSinceTakeIn, itemKey, linkedTo, sourceAnswers, takenBack, wantedIn, type ItemKind, type LibraryItem } from './library.ts';
import { copiesOf, dropFreshItems, firstPlacedOut, lookFor, restoreAll, takeHeld, unseenIn, type KindLibrary, type Look, type Seen, type SourceRead } from './librarypass.ts';
import type { PluginDone, PluginOp } from './pluginplan.ts';
import { withAlone, type PluginEntry } from './pluginrecord.ts';
import { pluginItemId, pluginItemKey } from './profileplan.ts';
import { profilesNaming } from './profiles.ts';
import { holds, takesPlugins } from './presence.ts';
import { errorCode, storeDirectory, type ShareContext } from './share.ts';
import { pluginLink } from './sourcelink.ts';
import { sourceKinds, type SourceKind } from './sources.ts';
import { recordedIds } from './sourcestore.ts';
import type { Change, HarnessId, HistoryEvent, OfferedPart, PassResult, PluginItemClash, PluginItemLine, PluginItemsView, SyncNotice, YourName } from './types.ts';
import { harnessIds } from './harnesses.ts';
import { notInWhy, pageOfPart, partWords, type ItemOut } from './pluginstatus.ts';
import { andList, kindNouns, toolNames } from './words.ts';
import { plural, groupBy } from './model.ts';

/** The managed tools a plugin's items go to as library items: those with no plugin installer (Pi, OpenCode, Antigravity). */
export const itemTools = (tools: readonly HarnessId[]) => tools.filter(tool => !takesPlugins(tool));

/**
 * One item a plugin's switch put back by its Undo: as before the click (one it made: Off, placed in no tool: `unplaced`, library.ts
 * LibraryItem); one it took (library.ts TAKE) by its History `entry`'s own Undo. `placedIn`: Put only's tool that takes plugins,
 * where the click placed it alone: its Undo takes that copy out whatever its flags were (itemsBack), then sets them back (placedBack).
 */
export interface ItemState { kind: ItemKind; key: string; on: boolean; except: HarnessId[]; unplaced?: true; entry?: string; placedIn?: HarnessId }

/** Full post-install fingerprint and History continuity anchor of a Library item genuinely created by a fresh whole On turn. */
export interface FreshItem {
  kind: ItemKind; key: string; name: string; pluginId: string;
  source?: string; seen?: string; hash: string; versions: LibraryItem['versions'];
  on: boolean; except: HarnessId[]; deleted?: LibraryItem['deleted'];
  unplaced?: true; stagedByPutOnly?: true;
  applied: LibraryItem['applied']; own: LibraryItem['own']; writtenOwn?: Partial<Record<HarnessId, string>>; throughShared?: LibraryItem['throughShared'];
  historyIds: string[];
}
/** Per-candidate two-phase verification state retained by main behind an opaque handle across Undo retries. */
export interface FreshCandidate {
  initial: FreshItem;
  phase: 'pending' | 'eligible' | 'disqualified' | 'removed';
  expectedExcept?: HarnessId[];
  intermediateExcept?: HarnessId[];
  /** Intermediate reversed states produced by earlier ops in a multi-tool batch Undo chain (accepted on "Undo the rest" retry). */
  intermediateStates?: { on: boolean; unplaced?: true; except: HarnessId[]; withPlaced: HarnessId[] }[];
  allowedHistoryIds?: string[];
}

const snapshotFresh = (kind: ItemKind, pluginId: string, item: LibraryItem, historyIds: string[], writtenOwn?: Partial<Record<HarnessId, string>>): FreshItem => structuredClone({
  kind, key: item.key, name: item.name, pluginId, source: item.source, seen: item.seen, hash: item.hash, versions: item.versions,
  on: item.on, except: item.except, deleted: item.deleted, unplaced: item.unplaced, stagedByPutOnly: item.stagedByPutOnly,
  applied: item.applied, own: item.own, ...(writtenOwn && Object.keys(writtenOwn).length ? { writtenOwn } : {}), throughShared: item.throughShared, historyIds,
});
const sameJson = (first: unknown, second: unknown) => JSON.stringify(first ?? null) === JSON.stringify(second ?? null);
/** Order-independent set equality for `except` tool lists so multi-tool Undo retries never depend on array append order. */
const sameTools = (first?: readonly HarnessId[], second?: readonly HarnessId[]) =>
  !!first && !!second && first.length === second.length && [...first].sort().join('\0') === [...second].sort().join('\0');
const ownAfterUndo = (now: LibraryItem['own'], initial: FreshItem) => {
  for (const [tool, hash] of Object.entries(initial.own)) if (now[tool as HarnessId] !== hash) return false;
  for (const [tool, hash] of Object.entries(now)) {
    const t = tool as HarnessId;
    if (initial.own[t] !== hash && initial.writtenOwn?.[t] !== hash) return false;
  }
  return true;
};
const sameIdentity = (item: LibraryItem | undefined, initial: FreshItem): item is LibraryItem =>
  !!item && !item.deleted && item.key === initial.key && item.name === initial.name && item.source === initial.pluginId && item.source === initial.source
  && item.seen === initial.seen && item.hash === initial.hash && sameJson(item.versions, initial.versions)
  && item.stagedByPutOnly === initial.stagedByPutOnly && ownAfterUndo(item.own, initial);
const exactFresh = (item: LibraryItem | undefined, initial: FreshItem) =>
  sameIdentity(item, initial) && item.on === initial.on && item.unplaced === initial.unplaced && sameJson(item.deleted, initial.deleted)
  && sameJson(item.except, initial.except) && sameJson(item.applied, initial.applied) && sameJson(item.throughShared, initial.throughShared);
const subsetMap = (now: Partial<Record<HarnessId, string>> | undefined, initial: Partial<Record<HarnessId, string>> | undefined) =>
  Object.entries(now ?? {}).every(([tool, value]) => initial?.[tool as HarnessId] === value);

type UndoHistory = { events: HistoryEvent[] } | { invalid: true } | { unreadable: string };
const validHistoryEvent = (value: unknown): value is HistoryEvent => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const ev = value as Record<string, unknown>;
  return typeof ev.id === 'string' && ev.id.length > 0
    && typeof ev.kind === 'string' && ev.kind.length > 0
    && typeof ev.key === 'string' && ev.key.length > 0
    && (ev.of === undefined || ev.of === 'skill' || ev.of === 'agent' || ev.of === 'mcp');
};
/** Raw History read (unfiltered by retention days); fails closed on invalid JSON or any event missing reliable identity fields. */
export async function readUndoHistory(context: ShareContext): Promise<UndoHistory> {
  let text: string;
  try { text = await readFile(join(storeDirectory(context.home), 'history.json'), 'utf8'); }
  catch (error) { return errorCode(error) === 'ENOENT' ? { events: [] } : { unreadable: 'Central Knot couldn’t read History cleanly.' }; }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { invalid: true }; }
  const events = parsed && typeof parsed === 'object' ? (parsed as { events?: unknown }).events : undefined;
  if (!Array.isArray(events)) return { invalid: true };
  for (let at = 0; at < events.length; at++) if (!(at in events) || !validHistoryEvent(events[at])) return { invalid: true };
  return { events: events as HistoryEvent[] };
}
const historyEventsFor = (events: HistoryEvent[], kind: SourceKind, key: string) =>
  events.filter(event => event.kind !== 'activity' && (event.of ?? 'skill') === kind.kind.kind && event.key === `${kind.kind.historyPrefix}${key}`);
const historyIdsFor = (events: HistoryEvent[], kind: SourceKind, key: string) =>
  historyEventsFor(events, kind, key).map(event => event.id);

// ---------- The read ----------

/**
 * A plugin's files read as one SourceRead per kind (library.ts A PLUGIN): each name with its content, or why it can't be read
 * or is left out; a skill at the plugin's own folder (a plugin that is one skill at its root) named for the plugin, never for
 * the folder its files are read from, which may be a copy Central Knot keeps under a name of its own (plugins.ts
 * remoteCopyFolder). A kind is read whole as a link's kind is (library.ts "Read whole"; atlink.ts wasRead): something in the plugin
 * was read (a plugin's folder missing from the marketplace's copy reads as empty, so it is not), its files left nothing of that
 * kind unread (PluginFiles `unread`), and every item of it was read. `outOf`: the tools a name it
 * makes is kept out of (pluginOutOf); `into`: those it brings its items into. `commitAt`: when its marketplace was read.
 * `parsed`: its items as read once already (ItemFiles `parsed`: Put only's, checked before the run), read again otherwise.
 */
export async function readPlugin(files: PluginFiles, entry: PluginEntry, commitAt: string, recorded: ReadonlySet<string>, outOf: HarnessId[], into: HarnessId[] = [],
  parsed?: ItemFiles['parsed']): Promise<SourceRead<unknown>[]> {
  const read = parsed ?? await pluginItems(files, files.folder, entry.plugin, 'marketplace');
  const any = Object.values(read).some(each => each.items.some(wasRead));
  return sourceKinds().map((kind): SourceRead<unknown> => {
    const { items, unread } = read[kind.kind.kind], names: SourceRead<unknown>['names'] = new Map();
    for (const item of items) names.set(item.key, 'unreadable' in item ? { unreadable: item.unreadable } : { name: item.name, hash: item.hash, content: item.content, own: item.own });
    const whole = any && !unread && items.every(wasRead), link = pluginLink(entry.plugin, entry.marketName);
    return { id: entry.id, link, commitAt, kind: kind.kind.kind, mergeWith: kind.kind.merge, whole, names, recorded, plugin: { on: entry.on, outOf, into } };
  });
}

/** Bind manual Apply to the files and placements actually reviewed. This is calculated from the
 * already-parsed item hashes, so a different file at the same published version also invalidates it. */
function revisionOf(reads: SourceRead<unknown>[], tools: readonly HarnessId[], entry: PluginEntry, links: Linked[]) {
  const source = reads.map(read => [read.kind, read.whole, [...read.names].map(([key, item]) =>
    [key, 'hash' in item ? item.hash : item.unreadable])]);
  const items = links.map(({ kind, item }) => [kind, item.key, item.hash, item.on, item.except]);
  return createHash('sha256').update(JSON.stringify([source, tools, entry.id, entry.on, entry.except, entry.alone, entry.selective, items])).digest('hex');
}

/** Each kind's items linked to the plugin, in each kind's library as given. */
type Linked = { kind: ItemKind; item: LibraryItem };
const linkedIn = (libraries: { kind: ItemKind; library: KindLibrary }[], id: string): Linked[] =>
  libraries.flatMap(({ kind, library }) => Object.values(library.items).filter(item => item.source === id && !item.deleted).map(item => ({ kind, item })));
/** Each kind's library and any open problem, as the record holds them now. */
const openLibraries = (context: ShareContext) => Promise.all(sourceKinds().map(async kind => ({ kind: kind.kind.kind, ...await kind.kind.open(context) })));
/** Each kind's items linked to the plugin, as the record holds them now. */
async function linkedItems(context: ShareContext, id: string): Promise<Linked[]> {
  return linkedIn(await openLibraries(context), id);
}

/**
 * The plugins worth reading for the page: each with an item linked to it, or one with a version from it since its last take-in
 * (library.ts fromLinkSinceTakeIn: his own after a let-go, one he deleted), so its page still says why those aren't brought in.
 */
export async function withItemsOf(context: ShareContext, entries: PluginEntry[]): Promise<PluginEntry[]> {
  const items = (await Promise.all(sourceKinds().map(async kind => Object.values((await kind.kind.open(context)).library.items)))).flat();
  return entries.filter(entry => items.some(item => (item.source === entry.id && !item.deleted) || fromLinkSinceTakeIn(item, pluginLink(entry.plugin, entry.marketName))));
}

/**
 * How many items linked to the plugin are wanted in a tool with no installer (in one with an installer, those placed alone there by
 * `alone`, its entry's marks), from the record alone: for a run (its report; where a name it makes goes: pluginOutOf). The page
 * counts what its look finds there (itemsView `on`).
 */
const onIn = (linked: Linked[], tool: HarnessId, alone?: PluginEntry['alone']) =>
  linked.filter(({ kind, item }) => (!takesPlugins(tool) || aloneIn(alone, kind, item.key).includes(tool)) && wantedIn(item, tool)).length;

/**
 * Whether a read or whole-items pass may materialize unmaterialized plugin items of `kind`:
 * true iff at least one managed items-only tool that holds `kind` follows the whole plugin (not marked `selective`).
 */
const allowsNewItems = (entry: Pick<PluginEntry, 'on' | 'except' | 'selective'>, tools: readonly HarnessId[], kind: ItemKind, bring: readonly HarnessId[] = []) =>
  itemTools(tools).some(tool => holds(tool, kind) && !entry.selective?.includes(tool) && (bring.includes(tool) || (entry.on && !entry.except.includes(tool))));

/**
 * The tools a name the plugin makes is kept out of (library.ts A PLUGIN): each managed tool with no installer where the plugin
 * is not now (no item linked to it, nor his of the same content, wanted there), but those a click brings it into (`into`); each
 * selectively filled tool (`selective`); and each the entry keeps it out of, managed or not, so a tool that appears later gets
 * none of it (partsmigrate.ts keeps a moved item out of them too). The step adds each tool with a copy of that name (librarypass.ts fromSourceStep).
 */
const pluginOutOf = (entry: PluginEntry, tools: readonly HarnessId[], linked: Linked[], into: readonly HarnessId[]) =>
  [...new Set([...itemTools(entry.except), ...itemTools(entry.selective ?? []), ...itemTools(tools).filter(tool => !into.includes(tool) && !onIn(linked, tool))])];

/** His items of the same content as the plugin's (library.ts `alike`), by the table for its read. */
async function alikeIn(context: ShareContext, reads: SourceRead<unknown>[]): Promise<Linked[]> {
  return (await Promise.all(reads.map(async read => {
    const items = (await sourceKinds().find(each => each.kind.kind === read.kind)!.kind.open(context)).library.items;
    return [...sourceAnswers(items, read, read.recorded)].flatMap(([key, answer]) => (answer === 'alike' ? [{ kind: read.kind, item: items[key]! }] : []));
  }))).flat();
}

/** A reader such as OpenCode can load a managed Claude Code copy without a second write. Verify that copy is really there. */
function readsManagedCopy(look: KindLooks[number]['look'], item: LibraryItem, tool: HarnessId): boolean {
  const readers = look.disk.readers;
  return !!readers && !takesPlugins(tool) && look.managed.some(source => wantedIn(item, source) && item.applied[source] === item.hash
    && look.disk.byKey.get(item.key)?.[source]?.hash === item.hash && readers(item, source).includes(tool));
}

/**
 * How many of a plugin's items are on in a tool with no installer, as a look finds them: each of `items` (those linked to it, and
 * where the plugin is wanted his of the same content) wanted there with its copy present. The one count the plugin's box
 * (itemsView `on`) and a run's report say.
 */
const onThere = (looks: KindLooks, items: Linked[], tool: HarnessId) => items.filter(({ kind, item }) => {
  const look = looks.find(each => each.kind.kind.kind === kind)!.look, now = look.library.items[item.key];
  return !!now && wantedIn(now, tool) && (copiesOf(look, now)[tool]?.is === 'present' || readsManagedCopy(look, now, tool));
}).length;

// ---------- Running it ----------

/**
 * What a plugin's switch asks of its items: every item On (`on`: its On and Add, which let each tool back into the items an Off from
 * that tool's own page kept out of it, PluginEntry `keptOut`: clickOn) or Off (`off`: its Off, and an untick that
 * leaves the plugin Off); a tool's box ticked lets that tool in, in each item's `except` alone, and turns each item On (`on` and
 * `letIn`; an item that comes On from Off is kept out of every other tool: clickOn); a box unticked keeps that tool out (`outOf`);
 * Off from that tool's own page (`outOf` its one tool and `toolOff`) touches that tool alone: an item another tool holds (any tool,
 * managed or not, that can hold its kind and has Central Knot's copy of it) stays On, kept out of that tool (clickOn; the run's
 * `kept`, where the plugin goes Off), and the pass writes there alone. Or a read alone: the page's Update
 * (`click`, which brings back a name of its own he deleted), the automatic check, and its install in a tool new here (`bring`, which counts as where the plugin is). Or Use the
 * plugin's (`take`, with `into` its one tool): a read of that one name, his taken in that tool (library.ts TAKE), and nothing else.
 * Or Put only one item (`only`, a box ticked with `into` its one tool: a tool's line, Put only <item> here): that item let into that
 * tool as a tick lets it (clickOn), with only the plugin's names Central Knot has no item of made beside it, kept out of every
 * tool (onlyRun); its result is whether that item is there. `into`, `outOf` and `read` name the tools its result reports on.
 * `writeIn`: the one tool the run writes in (PassOptions writeIn), its source pass and its clicks, each click's History entry held
 * there too; marketplaces.ts turn decides it.
 */
export type ItemsAsk = { into: HarnessId[]; scope?: { out: HarnessId[]; added: HarnessId[]; wasOn: boolean; itemExcept?: PluginEntry['itemExcept'] }; on?: true; letIn?: true; fresh?: true; take?: Pick<YourName, 'kind' | 'key'>; only?: Pick<YourName, 'kind' | 'key'>; writeIn?: HarnessId }
  | { outOf: HarnessId[]; off?: true; toolOff?: true; writeIn?: HarnessId } | { read: HarnessId[]; bring?: true; click?: true; revision?: string };

/**
 * A plugin's switch on its items (pluginrecord.ts rows 5 and 10, Update, a tool new here), one kind at a time: the plugin's
 * read first where the ask has one, then each item linked to it after that read clicked (clickOn), taken only while it is still
 * linked (types.ts Change forPlugin). Answers one report per tool named, and the items' states before, for the Undo (one it made: Off
 * and placed in no tool, or, made by a run held to one tool and wanted in another that can hold it, kept out of that tool alone),
 * and, for an Off from a tool's own page that turns the plugin Off, the items it kept out of that tool (`kept`).
 */
export async function runItems(context: ShareContext, tools: HarnessId[], entry: PluginEntry, ask: ItemsAsk, files: ItemFiles, op: Op): Promise<Ran & { back?: ItemState[]; created?: FreshItem[]; kept?: string[] }> {
  // Per-kind pre-source read preserving open problems and deleted tombstones (to prove genuine creation and avoid mutating an unreadable kind).
  const openedBefore = await openLibraries(context);
  const beforeItems = new Map(openedBefore.filter(({ problem }) => !problem).map(({ kind, library }) => [kind, library.items]));
  const preKeys = new Map([...beforeItems].map(([kind, items]) => [kind, new Set(Object.keys(items))]));
  const preProblems = new Map(openedBefore.filter(({ problem }) => !!problem).map(({ kind, problem }) => [kind, problem!]));
  const existed = openedBefore.filter(({ problem }) => !problem).flatMap(({ kind, library }) => Object.values(library.items).filter(item => !item.deleted).map(item => ({ kind, item })));
  const before = existed.filter(({ item }) => item.source === entry.id), named = 'into' in ask ? ask.into : 'outOf' in ask ? ask.outOf : ask.read;
  const heldTo = 'read' in ask ? undefined : ask.writeIn;
  const brought = 'into' in ask || ('read' in ask && ask.bring) ? named : [], only = 'into' in ask ? ask.only : undefined;
  const recorded = (await recordedIds(context.home)).ids, plain = files.files && !('outOf' in ask) ? await readPlugin(files.files, entry, files.commitAt, recorded, [], brought, files.parsed) : [];
  if ('read' in ask && ask.revision && revisionOf(plain, tools, entry, before) !== ask.revision) {
    return { stopped: 'The linked items changed. Review the update again.', done: [], notices: [] };
  }
  // His items of the same content put the plugin in each tool they are wanted in, as its own items do. What Put only makes beside
  // its item goes nowhere (onlyRun).
  const alike = await alikeIn(context, plain), outOf = only ? itemTools(harnessIds) : pluginOutOf(entry, tools, [...before, ...alike], brought);
  // THE MOVE (library.ts A PLUGIN): the root skill is made where the earlier build's copy was.
  const folder = files.files && basename(files.files.folder), moved = 'take' in ask || only ? undefined : movedFrom(before, plain, entry, folder);
  // Its Update's click alone brings back the version he took an item back from (library.ts TAKEN BACK).
  const update = 'read' in ask && ask.click ? { update: true as const } : {};
  const read = plain.map(each => ({ ...each, plugin: { ...each.plugin!, ...update, ...(moved && each.kind === 'skill' ? { on: moved.on, outOf: moved.except } : { outOf }) } }));
  // A click that turns its items On (its On, Add, a box ticked), or its Update, brings back a name of its own he deleted; the
  // background never does (library.ts A PLUGIN).
  // Use the plugin's reads its one name, as not read whole, so nothing else of the plugin changes.
  // When no managed items-only tool follows the whole plugin (native-only or selective Put only), Update/Refresh/On never
  // creates unmaterialized siblings, while updates, drops and supported returns of existing rows still run.
  const taken = 'take' in ask && ask.take, bringsBack = ('into' in ask && ask.on) || ('read' in ask && ask.click);
  const canCreate = (kind: ItemKind) => allowsNewItems(entry, tools, kind, 'read' in ask && ask.bring ? named : []);
  const movedKey = moved ? itemKey(entry.plugin) : undefined;
  const existingOnly = (each: SourceRead<unknown>): SourceRead<unknown> => {
    const have = beforeItems.get(each.kind);
    if (!have) return each;
    const names = new Map([...each.names].filter(([key]) => {
      if (movedKey && each.kind === 'skill' && key === movedKey) return true;
      const item = have[key];
      return !!item && (!item.deleted || (bringsBack && linkedTo(item, each, each.recorded) === 'this'));
    }));
    return { ...each, names };
  };
  const one = (each: SourceRead<unknown>, key: string) => ({ ...each, whole: false, names: new Map([...each.names].filter(([name]) => name === key)), take: new Set([key]) });
  const scope = 'into' in ask && ask.scope || undefined;
  const reads = taken ? read.filter(each => each.kind === taken.kind).map(each => one(each, taken.key))
    : read.map(each => {
      // A scope click moves existing versions. Only new names needed for a first placement
      // come from the source. Updates, removals and restoring deleted names require Update.
      if ('into' in ask && ask.scope) {
        const initial = !ask.scope.wasOn || ask.scope.added.some(tool => !takesPlugins(tool) && holds(tool, each.kind));
        const have = beforeItems.get(each.kind);
        const names = new Map([...each.names].filter(([key]) => initial && !have?.[key] && canCreate(each.kind)));
        return { ...each, names, whole: false };
      }
      const scoped = !only && !canCreate(each.kind) ? existingOnly(each) : each;
      return bringsBack ? { ...scoped, bringBack: new Set(scoped.names.keys()) } : scoped;
    });
  const results: Passed[] = [], passed = (kind: ItemKind, result: PassResult) => { results.push({ kind, result }); return !result.stopped; };
  // An Off from a tool's own page that turns the plugin Off: the items it kept On but out of that tool (`kind:key`), for PluginEntry keptOut.
  const kept: string[] = [];
  // Put only runs before plugins.json records `entry`, so pass it in-flight for pluginHolds to hold plugin-native tools identically.
  const ctx: ShareContext = only ? { ...context, extraPlugin: entry, kept: undefined } : context;
  /**
   * The clicks on one kind's items linked to the plugin (`keys`: those alone: Put only's), written in `writeIn` alone where it is
   * given (each click held there too, for History), after its read, so they reach what it made or linked again.
   */
  const clickIn = async (kind: SourceKind, keys?: ReadonlySet<string>, writeIn?: HarnessId) => {
    const linked = (await linkedItems(ctx, entry.id)).filter(each => each.kind === kind.kind.kind && (!keys || keys.has(each.item.key)));
    const keptOut = (item: LibraryItem) => harnessIds.filter(tool => entry.keptOut?.[tool]?.includes(aloneId(kind.kind.kind, item.key)));
    // A tool let in (a tick, or the plugin's On back into an item an Off kept out of it: clickOn) stays out of each item it has a
    // copy of its own of (Central Knot never applied it there): never written over. An item placed in no tool is placed as the read
    // places a name it makes: out of `outOf` and of each tool that has that name or can't be seen for sure (librarypass.ts firstPlacedOut).
    const placing = 'into' in ask && (ask.scope || ask.letIn || linked.some(({ item }) => item.unplaced || (ask.on && keptOut(item).length > 0)));
    const disk = placing ? (await lookFor(kind.kind, ctx, tools)).look.disk : undefined;
    const own = (item: LibraryItem) => (tool: HarnessId) => ownCopy(disk?.byKey, item.key, tool, item);
    const first = (item: LibraryItem) => [...outOf, ...(disk ? firstPlacedOut(disk, kind.kind.harnesses(tools), item.key) : [])];
    const marked = (item: LibraryItem) => aloneIn(entry.alone, kind.kind.kind, item.key);
    const individual = (item: LibraryItem) => harnessIds.filter(tool => scope?.itemExcept?.[tool]?.includes(aloneId(kind.kind.kind, item.key)));
    const clicks = linked.map(({ item }): Change => ({ ...clickOn(ask, item, own(item), entry.id, first(item), {
      marked: marked(item), holders: kind.kind.harnesses(harnessIds), keptOut: keptOut(item), individual: scope ? individual(item) : [] }),
      ...(writeIn ? { writeIn, ...(only ? { keepOwn: true as const } : {}) } : {}) }));
    // An Off from a tool's own page that turns the plugin Off notes each item it kept On but newly out of that tool (PluginEntry keptOut).
    if ('outOf' in ask && ask.toolOff && ask.off) kept.push(...linked.filter(({ item }, at) => clicks[at]!.on && !item.except.includes(ask.outOf[0]!)).map(({ item }) => aloneId(kind.kind.kind, item.key)));
    return !linked.length || passed(kind.kind.kind, await kind.apply(ctx, tools, clicks, { only: new Set(), writeIn }));
  };
  // Put only (onlyRun) stops before it changes anything where its tool has a copy of its own of the item: it never lands there.
  const found = only && 'into' in ask ? await onlyThere(ctx, tools, only, ask.into[0]!, entry.id) : undefined, blocked = found?.conflict;
  const stopKind = (kind: ItemKind, stopped: string) => passed(kind, { stopped, results: [], writes: 0, reloads: [], notices: [], settling: false });
  if (only && !blocked) {
    const preProblem = preProblems.get(only.kind);
    if (preProblem) stopKind(only.kind, preProblem);
    else await onlyRun(ctx, tools, read, only, 'into' in ask ? ask.into[0]! : undefined, passed, clickIn);
  } else if (!only) for (const kind of sourceKinds()) {
    const read = reads.find(each => each.kind === kind.kind.kind);
    const willTouch = !!read || (!('read' in ask) && !taken);
    const preProblem = willTouch ? preProblems.get(kind.kind.kind) : undefined;
    if (preProblem) { stopKind(kind.kind.kind, preProblem); break; }
    if (read && !passed(kind.kind.kind, await kind.apply(ctx, tools, [], { source: read, ...(heldTo ? { writeIn: heldTo } : {}) }))) break;
    if (!('read' in ask) && !taken && !(await clickIn(kind, undefined, heldTo))) break;
  }
  const openedAfter = await openLibraries(ctx);
  const after = linkedIn(openedAfter, entry.id);
  const sourced = results.flatMap(({ kind, result }) => (result.sourced ?? []).map(said => ({ kind, said }))), made = new Set(sourced.filter(({ said }) => said.answer === 'make').map(({ kind, said }) => `${kind}:${said.name}`));
  const madeByKey = new Map(sourced.filter(({ said }) => said.answer === 'make' && !!said.key).map(({ kind, said }) => [`${kind}:${said.key!}`, said.history] as const));
  const took = new Map(sourced.flatMap(({ kind, said }) => (said.answer === 'take' && said.history ? [[`${kind}:${itemKey(said.name)}`, said.history] as const] : [])));
  // Put only in a tool that takes plugins, where its item had no copy before: recorded even where its flags didn't change (On, and
  // wanted there but held), so its Undo takes out the copy it placed, and only that one.
  const into = only && 'into' in ask ? ask.into[0] : undefined, placedIn = into && takesPlugins(into) && !found?.there ? into : undefined;
  const undo = after.filter(({ kind }) => preKeys.has(kind)).flatMap(({ kind, item }): ItemState[] => {
    const history = took.get(`${kind}:${item.key}`);
    if (history) return [{ kind, key: item.key, on: item.on, except: item.except, entry: history }];
    const was = existed.find(each => each.kind === kind && each.item.key === item.key)?.item, placed = placedIn && isOnly(only!, { kind, item }) ? { placedIn } : {};
    if (was && was.on === item.on && was.except.join() === item.except.join() && was.unplaced === item.unplaced && !placed.placedIn) return [];
    // One a run held to one tool made, wanted in another tool that can hold its kind too: its Undo takes it out of that tool alone;
    // what the read owes elsewhere stays owed.
    const holders = sourceKinds().find(each => each.kind.kind === kind)!.kind.harnesses(itemTools(tools));
    const elsewhere = !was && heldTo && item.on && holders.some(tool => tool !== heldTo && wantedIn(item, tool));
    if (elsewhere) return [{ kind, key: item.key, on: true, except: [...new Set([...item.except, heldTo])] }];
    return [{ kind, key: item.key, on: !!was?.on, except: was?.except ?? item.except, ...(!was || was.unplaced ? { unplaced: true as const } : {}), ...placed }];
  });
  const looks = await lookAtKinds(ctx, tools);
  const trackFresh = 'into' in ask && !!ask.fresh && !taken;
  const postHistory = trackFresh ? await readUndoHistory(ctx) : undefined;
  const created = trackFresh && postHistory && 'events' in postHistory ? after.flatMap(({ kind, item }) => {
    const beforeKind = preKeys.get(kind), afterKind = openedAfter.find(each => each.kind === kind);
    const makeHistory = madeByKey.get(`${kind}:${item.key}`);
    const rev = undo.find(state => state.kind === kind && state.key === item.key);
    if (!beforeKind || beforeKind.has(item.key) || afterKind?.problem || !makeHistory || took.has(`${kind}:${item.key}`) || !rev || rev.entry || rev.on || !rev.unplaced) return [];
    const kindDef = sourceKinds().find(each => each.kind.kind === kind)!;
    const historyIds = historyIdsFor(postHistory.events, kindDef, item.key);
    if (!historyIds.includes(makeHistory)) return [];
    // Record only own-part hashes proven directly from what Central Knot emitted during this run (never post-write disk reads).
    // If a later pass in this run already recorded an own-part hash differing from what Central Knot emitted, exclude the row from cleanup.
    const writtenOwn: Partial<Record<HarnessId, string>> = {};
    for (const step of results) {
      if (step.kind !== kind) continue;
      const emitted = step.result.writtenOwn?.[item.key];
      if (!emitted) continue;
      for (const [tool, hash] of Object.entries(emitted)) {
        const harness = tool as HarnessId;
        if (item.own[harness] !== undefined && item.own[harness] !== hash) return [];
        if (item.applied[harness] !== undefined && item.own[harness] === undefined) writtenOwn[harness] = hash;
      }
    }
    return [snapshotFresh(kind, entry.id, item, historyIds, writtenOwn)];
  }) : [];
  // Why none is on in a tool, from what this run knows (no other look): its names not brought in (an unreadable one in the read,
  // his own or another source's by the pass's answer), and an item made now and kept out had a copy of its kind and name there.
  const lines: PluginItemLine[] = [...read.flatMap(each => [...each.names].flatMap(([key, name]) => ('unreadable' in name ? [{ kind: each.kind, key, name: key, state: 'not-brought' as const, why: name.unreadable }] : []))),
    ...sourced.flatMap(({ kind, said }) => (['differs', 'another', 'alike'].includes(said.answer) ? [{ kind, key: said.name, name: said.name, state: 'not-brought' as const, why: { another: ANOTHER, alike: SAME }[said.answer as string] ?? YOURS }] : []))];
  const madeOut = (tool: HarnessId) => (item: LibraryItem, kind: ItemKind) => item.except.includes(tool) && made.has(`${kind}:${item.name}`);
  const outs = (tool: HarnessId) => outsIn(tool, lines, after, madeOut(tool), heldByShared(looks, tool));
  const why = (tool: HarnessId) => files.problem ?? notInWhy(tool, entry.plugin, outs(tool)).join(' ');
  // Put only: whether its one item is on in the tool (his of the same content counts for items-only tools, never for plugin tools' `alone` marks), and if not, why that item isn't.
  const landed = (tool: HarnessId) => !!only && onThere(looks, (takesPlugins(tool) ? after : [...after, ...alike]).filter(each => isOnly(only, each)), tool) > 0;
  const onlyWhy = (tool: HarnessId) => {
    const refusal = results.flatMap(step => step.result.results).find(each => each.harness === tool && each.outcome === 'held');
    if (refusal) return refusal.message;
    const mine = blocked ? [{ key: only!.key, name: onlyName(read, only!), kind: only!.kind, out: blocked }] : outs(tool).filter(out => isOnly(only!, { kind: out.kind, item: out }));
    return mine.length ? notInWhy(tool, entry.plugin, mine).join(' ') : `${onlyName(read, only!)} isn’t on in ${toolNames[tool]}.`;
  };
  // Where some are on and not all, why the others aren't, each named: what the report says after its count.
  const left = (tool: HarnessId) => (on(tool) > 0 && on(tool) < of(tool) && outs(tool).length ? notInWhy(tool, entry.plugin, outs(tool)).join(' ') : '');
  // A take that can't land says why, and nothing changed. What is on in each tool is counted as the box counts it (onThere); of
  // how many, of the kinds the tool holds: the items linked to the plugin, his of the same content, and each name of the plugin's
  // that his own or another source's item has (the view's `of` leaves another source's out).
  const refused = sourced.find(({ said }) => said.held)?.said, notBrought = sourced.filter(({ said }) => said.answer === 'differs' || said.answer === 'another');
  const kinds = (tool: HarnessId) => [...after, ...alike, ...notBrought].filter(({ kind }) => holds(tool, kind)).map(({ kind }) => kind);
  const of = (tool: HarnessId) => kinds(tool).length;
  const on = (tool: HarnessId) => onThere(looks, [...after, ...(!('outOf' in ask) && entry.on && !entry.except.includes(tool) ? alike : [])], tool);
  const ticks = await movedTicks(context, entry, before, after, moved, folder);
  const removing = (tool: HarnessId) => 'into' in ask && ask.scope?.out.includes(tool);
  const done = named.map((tool): PluginDone => ({ ...op, tool, ...(removing(tool) ? { action: 'remove-items' as const } : {}), report: refused ? { tool, outcome: 'held', message: `${refused.name}: ${refused.held}`, runs: [], changed: false }
    : only && !landed(tool) ? { tool, outcome: 'held', message: onlyWhy(tool), runs: [], changed: wroteIn(results, tool) }
    : reportIn(tool, removing(tool) ? { outOf: [tool] } : ask, before, after, results, why(tool), !!files.problem, on(tool), kinds(tool), [left(tool), ticks].filter(Boolean).join(' ')) }));
  if ('read' in ask) for (const { tool, report } of done) {
    // Preserve individual file outcomes and their existing history ids for the activity feed.
    report.itemChanges = results.flatMap(({ kind, result }) => result.results.filter(each => each.harness === tool
      && (each.outcome === 'written' || each.outcome === 'removed' || keptBack(each)))
      .map(each => ({ ...each, kind, history: result.sourced?.find(change => change.name === each.item)?.history })));
    const errors = report.itemChanges.filter(each => each.outcome === 'failed');
    if (errors.length) {
      report.outcome = 'failed';
      report.message = errors.map(each => each.item + ' · ' + each.message).join(' ');
    }
  }
  // An items step can write several tools even when one tool requested the read. Attribute only the
  // source answers of this plugin and the corresponding destinations, retaining the library's recovery ids.
  const linkedChanges = sourced.filter(({ kind, said }) =>
    [...before, ...after].some(row => row.kind === kind && row.item.key === said.key));
  if (done.length && linkedChanges.length) {
    done[0].report.linked = linkedChanges.map(({ kind, said }) => ({
      kind, name: said.name, history: said.history, answer: said.answer,
      destinations: results.filter(step => step.kind === kind).flatMap(({ result }) => result.results
        .filter(each => each.item === said.name).map(({ harness, outcome, message }) => ({ harness, outcome, message }))),
    }));
  }
  return { ...ran(done, results), ...(undo.length ? { back: undo } : {}), ...(created.length ? { created } : {}), ...(kept.length ? { kept } : {}) };
}
/** Whether a linked item is Put only's one item (ItemsAsk `only`), by its kind and key. */
const isOnly = (only: Pick<YourName, 'kind' | 'key'>, { kind, item }: { kind: ItemKind; item: Pick<LibraryItem, 'key'> }) => kind === only.kind && item.key === only.key;
/** Put only's item by its name in the plugin's read, as its result names it. */
const onlyName = (reads: SourceRead<unknown>[], only: Pick<YourName, 'kind' | 'key'>) => {
  const there = reads.find(read => read.kind === only.kind)?.names.get(only.key);
  return there && 'name' in there ? there.name : only.key;
};

/** Whether `tool` has a copy of its own of an item (Central Knot never applied it there; `item`: its record, if it has one), as its look (`disk`) found it. */
const ownCopy = (disk: Map<string, Partial<Record<HarnessId, unknown>>> | undefined, key: string, tool: HarnessId, item?: Pick<LibraryItem, 'applied'>) =>
  !!disk?.get(key)?.[tool] && item?.applied[tool] === undefined;
/** Whether `tool` already has a standalone copy of `key` on disk (own folder or outside link/shared folder). */
export const hasStandaloneCopy = (look: Pick<Look<unknown, Seen>, 'disk'>, key: string, tool: HarnessId): boolean =>
  !!look.disk.byKey.get(key)?.[tool] || !!look.disk.outside?.get(key)?.[tool];
/** Whether `tool` already holds a personal or other-source copy of `key` on disk (including an equal-content `alike` Library item). */
export function hasPersonalCopy(look: Pick<Look<unknown, Seen>, 'disk' | 'library'>, key: string, tool: HarnessId, entryId?: string): boolean {
  const item = look.library.items[key], inLib = item && !item.deleted ? item : undefined;
  return ownCopy(look.disk.byKey, key, tool, inLib) || (!!look.disk.byKey.get(key)?.[tool] && !!inLib && (!inLib.source || inLib.source !== entryId));
}
/**
 * What `tool` has of Put only's item, asked before anything is changed: any copy (`there`), and whether it is a copy of its own,
 * which Put only never writes over, or an existing copy in the shared folder (`conflict`).
 */
async function onlyThere(context: ShareContext, tools: HarnessId[], only: Pick<YourName, 'kind' | 'key'>, tool: HarnessId, entryId?: string) {
  const { look } = await lookFor(sourceKinds().find(each => each.kind.kind === only.kind)!.kind, context, tools);
  const own = takesPlugins(tool) ? hasPersonalCopy(look, only.key, tool, entryId) : ownCopy(look.disk.byKey, only.key, tool, look.library.items[only.key]);
  const outside = look.disk.outside?.get(only.key)?.[tool];
  const shared = outside && look.disk.held({ key: only.key, name: outside.name, on: true, except: [], applied: {}, source: entryId }, tool)?.throughShared;
  return { there: hasStandaloneCopy(look, only.key, tool), conflict: shared ? 'shared' as const : own || outside ? 'own' as const : undefined };
}

/**
 * Put only (ItemsAsk `only`), so that it changes its one item in its one tool and nothing else: that item's pass first, concerning it
 * alone (PassOptions `only`), its read holding only it, and only where Central Knot has no item of it linked to the plugin now (one it
 * has stays at its version; one he deleted comes back); then its click into `tool` (`clickIn`); both passes write in `tool` alone
 * (PassOptions `writeIn`: another tool's copy stays as it is, a write owed there included). Untouched siblings are never staged.
 */
async function onlyRun(context: ShareContext, tools: HarnessId[], reads: SourceRead<unknown>[], only: Pick<YourName, 'kind' | 'key'>, tool: HarnessId | undefined,
  passed: (kind: ItemKind, result: PassResult) => boolean, clickIn: (kind: SourceKind, keys?: ReadonlySet<string>, writeIn?: HarnessId) => Promise<boolean>) {
  const kindOf = (kind: ItemKind) => sourceKinds().find(each => each.kind.kind === kind)!;
  const mine = reads.find(read => read.kind === only.kind)!, its = (await kindOf(only.kind).kind.open(context)).library.items[only.key];
  const linked = !!its && !its.deleted && linkedTo(its, mine, mine.recorded) === 'this';
  const alone = { ...mine, whole: false, names: new Map([...mine.names].filter(([key]) => key === only.key)), bringBack: new Set([only.key]) };
  if (!linked && !passed(only.kind, await kindOf(only.kind).apply(context, tools, [], { source: alone, only: new Set([only.key]), writeIn: tool }))) return;
  await clickIn(kindOf(only.kind), new Set([only.key]), tool);
}

/** A plugin's files with its items read once (`parsed`), so a check and the run after it read the same: Put only's (marketplaces.ts turn). */
export const parseItems = async (files: ItemFiles, plugin: string): Promise<ItemFiles> =>
  (files.files ? { ...files, parsed: await pluginItems(files.files, files.files.folder, plugin, 'marketplace') } : files);
/** Whether a plugin's items as read once (`parsed`: parseItems) hold one, readable: what Put only checks before anything is written (marketplaces.ts turn). */
export const holdsItem = (files: ItemFiles, item: Pick<YourName, 'kind' | 'key'>) =>
  !!files.parsed?.[item.kind].items.some(each => each.key === item.key && !('unreadable' in each));

/**
 * THE MOVE (library.ts A PLUGIN): the one skill linked to the plugin, under a name an earlier build gave its root skill (`folder`:
 * the folder the plugin is read from), where the whole read's one skill is that root skill under the plugin's name; else none.
 */
function movedFrom(before: Linked[], reads: SourceRead<unknown>[], entry: PluginEntry, folder?: string): LibraryItem | undefined {
  const skills = reads.find(read => read.kind === 'skill'), linked = before.filter(({ kind }) => kind === 'skill'), root = itemKey(entry.plugin);
  if (!skills?.whole || skills.names.size !== 1 || !skills.names.has(root) || linked.length !== 1) return undefined;
  return linked[0]!.item.key !== root && earlierRootName(linked[0]!.item.name, folder) ? linked[0]!.item : undefined;
}

/**
 * THE MOVE's profiles (library.ts A PLUGIN): where the root skill was made in `moved`'s place, each profile that named `moved`
 * names the root skill; where an earlier build's root skill was dropped otherwise, the sentence naming each profile that still
 * names it, for the result (else none).
 */
async function movedTicks(context: ShareContext, entry: PluginEntry, before: Linked[], after: Linked[], moved?: LibraryItem, folder?: string): Promise<string | undefined> {
  const id = (name: string) => pluginItemId('skill', pluginItemKey(entry, { kind: 'skill', name }));
  const linked = (key: string) => after.some(each => each.kind === 'skill' && each.item.key === key);
  const dropped = before.filter(({ kind, item }) => kind === 'skill' && !linked(item.key) && earlierRootName(item.name, folder)).map(({ item }) => item.name);
  const made = !!moved && dropped.includes(moved.name) && linked(itemKey(entry.plugin));
  const named = dropped.length ? await profilesNaming(context, dropped.map(id), made ? id(entry.plugin) : undefined) : [];
  if (made || !named.length) return undefined;
  return `${andList(named)} still ${named.length === 1 ? 'names' : 'name'} ${dropped.join(', ')}, the name an earlier version gave ${entry.plugin}’s skill: tick ${entry.plugin} there instead.`;
}
type Op = Pick<PluginOp, 'source' | 'marketName' | 'plugin' | 'action'>;
/**
 * A plugin's files as its marketplace's copy gives them now (none: not listed, or unreadable, `problem` says why), and when that copy
 * was read; `parsed`: its items read from them once (parseItems), which the run then reads instead of reading them again.
 */
export type ItemFiles = { files?: PluginFiles; commitAt: string; problem?: string; parsed?: Record<ItemKind, PluginKindRead> };
/** What a run on a plugin's items answers: each tool's report, why it stopped, and each kind's notices for its page. */
type Ran = { done: PluginDone[]; stopped?: string; notices: { kind: ItemKind; notices: SyncNotice[] }[] };
type Passed = { kind: ItemKind; result: PassResult };
const ran = (done: PluginDone[], results: Passed[]): Ran => {
  const stopped = results.find(({ result }) => result.stopped)?.result.stopped;
  return { done, notices: results.map(({ kind, result }) => ({ kind, notices: result.notices ?? [] })), ...(stopped ? { stopped } : {}) };
};

/**
 * Where an item stands for a plugin's click on it (clickIn): `marked`, the tools that take plugins where it is placed alone (PluginEntry
 * `alone`); `holders`, every tool that can hold its kind, managed or not; `keptOut`, the tools an Off from their own page kept it out
 * of (PluginEntry `keptOut`).
 */
type ItemAt = { individual: HarnessId[]; marked: HarnessId[]; holders: HarnessId[]; keptOut: HarnessId[] };
/**
 * The click a plugin's switch makes on one item linked to it (ItemsAsk); `own`: whether a tool has a copy of its own of it;
 * `placed`: the tools it is kept out of where it is placed for the first time (as a name the run makes would be: clickIn); `at`:
 * where it stands (ItemAt). Put only's click (`putOnly`) has History keep the keep-outs before and after, so its entry's Undo puts
 * back where the item was kept out (librarypass.ts turn).
 */
function clickOn(ask: ItemsAsk, item: LibraryItem, own: (tool: HarnessId) => boolean, id: string, placed: HarnessId[], at: ItemAt): Change {
  // Off from a tool's own page: an item another tool holds (one that can hold its kind, has Central Knot's copy and wants it, managed
  // now or not) stays On there, kept out of this tool alone.
  const elsewhere = 'outOf' in ask && !!ask.toolOff && at.holders.some(tool => !ask.outOf.includes(tool) && wantedIn(item, tool) && item.applied[tool] !== undefined);
  const on = 'on' in ask ? true : 'off' in ask ? elsewhere : item.on;
  // A tick turns On only what it brings into its tool (pluginrecord.ts A TOOL'S BOX): an item Off till now is in no tool, so it
  // is kept out of every other one it could go to (with no installer, or placed alone there).
  const reach = item.on ? item.except : [...new Set([...item.except, ...itemTools(harnessIds), ...at.marked])];
  // The plugin's On places an item placed in no tool (library.ts LibraryItem unplaced) as the read places a name it makes.
  const first = 'into' in ask && ask.on && !ask.letIn && item.unplaced ? [...new Set(placed)] : undefined;
  // The plugin's On lets each of its tools back into an item an Off from that tool's own page kept out of it, unless that tool has a
  // copy of his own of it by then; every keep-out he set himself stays.
  const back = 'into' in ask && ask.on && !ask.letIn ? at.keptOut.filter(tool => ask.into.includes(tool) && !own(tool)) : [];
  if ('into' in ask && ask.scope) {
    // Keep independent per-item exclusions and local files. Restore only tools the plugin itself
    // previously excluded, and carry the new exclusions into the Library for later managed tools.
    const { out, added, wasOn } = ask.scope;
    const keep = (first ?? item.except).filter(tool => (!added.includes(tool) && !at.keptOut.includes(tool)) || own(tool) || at.individual.includes(tool));
    const except = [...new Set([...keep, ...out.filter(tool => !takesPlugins(tool) || at.marked.includes(tool))])];
    return { key: item.key, on: wasOn && !item.unplaced ? item.on : on, except, forPlugin: id };
  }
  const except = first ?? ('into' in ask && ask.letIn ? reach.filter(tool => !ask.into.includes(tool) || own(tool))
    : 'outOf' in ask && (!ask.off || elsewhere) ? [...new Set([...item.except, ...ask.outOf])] : item.except.filter(tool => !back.includes(tool)));
  return { key: item.key, on, except, forPlugin: id, ...('into' in ask && ask.only ? { putOnly: true as const } : {}) };
}

/** The plugin's items a tool holds, by kind in the Library's order: counted, "2 skills and 1 agent", or listed, "skills and agents" ("skill" for one). */
const kindsSaid = (kinds: ItemKind[], counted: boolean) => andList((Object.keys(pageOfPart) as ItemKind[]).flatMap(kind => {
  const count = kinds.filter(each => each === kind).length, { one, many } = kindNouns[pageOfPart[kind]];
  return !count ? [] : [counted ? plural(count, one, many) : kinds.length === 1 ? one : many];
}));

/**
 * One tool's report of a run on a plugin's items: how many of `kinds` (one per item of the plugin's the tool holds: its skills,
 * MCP servers and agents, never its commands, instructions or hooks) are on there now (onThere), and whether the run changed what
 * it has. `why`: why none is on there, the plugin's files unreadable (`unread`) or each item's reason (notInWhy). `more`: what the
 * report says after every message: why the others aren't on where some are (notInWhy), and what the run says of profiles (movedTicks).
 */
function reportIn(tool: HarnessId, ask: ItemsAsk, before: Linked[], after: Linked[], results: Passed[], why: string, unread: boolean, on: number, kinds: ItemKind[], more?: string): PluginDone['report'] {
  const has = on > 0, name = toolNames[tool], of = kinds.length;
  const changed = onIn(after, tool) > 0 !== onIn(before, tool) > 0 || wroteIn(results, tool);
  // Why an item its pass held in the tool isn't there yet (it waits for the shared skills folder, say), each reason once.
  const held = new Set(results.flatMap(({ result }) => result.results.filter(each => each.harness === tool && keptBack(each) && [...before, ...after].some(({ item }) => item.name === each.item)).map(each => each.message)));
  const howMany = !of ? `Nothing of it goes in ${name}.` : on === of ? `${kindsSaid(kinds, true)} ${of === 1 ? 'is' : 'are'} on in ${name}.`
    : `${on} of its ${of} ${kindsSaid(kinds, false)} ${on === 1 || of === 1 ? 'is' : 'are'} on in ${name}.`;
  const said = [howMany, ...held].join(' ');
  // Its notes: what the run also changed in the tool's own settings with its items' copies (Pi's list: librarypass.ts Kind.follow).
  const notes = results.flatMap(({ result }) => result.results.flatMap(each => (each.harness === tool && each.settingsChanged ? [each.settingsChanged] : [])));
  const reloads = reloadsIn(results, tool);
  const report = (outcome: PluginDone['report']['outcome'], message = said) => ({ tool, outcome, message: more ? `${message} ${more}` : message, runs: [], changed, ...(notes.length ? { notes } : {}), ...(reloads.length ? { reloads } : {}) });
  if ('outOf' in ask) {
    const failed = results.flatMap(({ result }) => result.results.filter(each => each.harness === tool && each.outcome === 'failed'));
    if (failed.length) return report('failed', failed.map(each => each.message).join(' '));
    if (held.size) return report('held', said);
    return report(has ? 'failed' : 'uninstalled');
  }
  if (!has && 'into' in ask) return report('held', held.size ? said : why);
  if (unread && 'read' in ask) return report('failed', why);
  if ('read' in ask && held.size) {
    if (!wroteIn(results, tool)) return report('held');
    notes.push(...held);
  }
  return report('read' in ask && !ask.bring ? 'updated' : 'installed', unread ? `${said} ${why}` : said);
}

/**
 * Why each of a plugin's items is not on in a tool with no installer, the one place the run's report and the page ask (both say
 * it by pluginstatus.ts notInWhy): a name of its `lines` not brought in (his own, another source's, unreadable) or deleted,
 * each item `linked` to it not wanted there (off on its own row, or kept out: `own` when the tool has its own copy, never
 * written over), and each `linked` item wanted there held out by his copy in the shared skills folder (`shared`).
 */
type Out = { key: string; name: string; kind: ItemKind; out: ItemOut };
/** Whether a linked item wanted in `tool` is held out there by his copy in the shared skills folder (librarypass.ts copiesOf). */
const heldByShared = (looks: KindLooks, tool: HarnessId) => (item: LibraryItem, kind: ItemKind) => { const copy = copiesOf(looks.find(each => each.kind.kind.kind === kind)!.look, item)[tool]; return copy?.is === 'held' && !!copy.throughShared; };
function outsIn(tool: HarnessId, lines: PluginItemLine[], linked: Linked[], own: (item: LibraryItem, kind: ItemKind) => boolean, shared: (item: LibraryItem, kind: ItemKind) => boolean): Out[] {
  return [...lines.flatMap(({ key, name, kind, state, why }): Out[] => (state === 'deleted' ? [{ key, name, kind, out: 'deleted' }]
    : state === 'not-brought' ? [{ key, name, kind, out: why === YOURS ? 'yours' : why === ANOTHER ? 'another' : { cannot: why! } }] : [])),
  ...linked.filter(({ item }) => !wantedIn(item, tool)).map(({ kind, item }): Out => ({ key: item.key, name: item.name, kind, out: !item.on ? 'off' : own(item, kind) ? 'own' : 'kept' })),
  ...linked.filter(({ item, kind }) => wantedIn(item, tool) && shared(item, kind)).map(({ kind, item }): Out => ({ key: item.key, name: item.name, kind, out: 'shared' }))];
}
const wroteIn = (results: Passed[], tool: HarnessId) => results.some(({ result }) => result.results.some(each => each.harness === tool && (each.outcome === 'written' || each.outcome === 'removed')));
const reloadsIn = (results: Passed[], tool: HarnessId) => results.flatMap(({ result }) => result.reloads.filter(each => each.tool === tool));

/**
 * The Undo of a run on a plugin's items (runItems' `back`): each item as it was, by the same clicks, taken only while it is
 * still linked to the plugin; one the run made goes Off, linked, with its versions, placed in no tool (library.ts LibraryItem
 * unplaced: the plugin's next On places it), or, where its run was held to one tool and another tool that can hold it wants it,
 * stays On, kept out of that tool alone (runItems); one
 * it took over his (`entry`) by its take's own Undo, as History's (library.ts TAKE): his own again, never Off and still linked.
 * `writeIn`: the one tool it writes in (PassOptions writeIn), as its turn did (PluginOp writeIn), each click held there too, read
 * again after (leftIn); a Put only's takes each item's copy there out (its `placedIn` kept out until placedBack). A tool where a write or removal failed,
 * or a copy of Central Knot's stayed, reports `failed`, so the step is still there for Undo the rest; one held back, or changed there since and his now, `held`.
 */
export async function itemsBack(context: ShareContext, tools: HarnessId[], id: string, states: ItemState[], op: Op, named: HarnessId[], writeIn?: HarnessId,
  candidates?: readonly FreshCandidate[]): Promise<Ran & { skipped?: ReadonlySet<string> }> {
  const before = await linkedItems(context, id), results: Passed[] = [], skipped = new Set<string>(), heldNotes: string[] = [];
  const revTools = writeIn ? [writeIn] : named;
  const hasDisqualified = !!candidates?.some(each => each.phase === 'disqualified');
  const history = hasDisqualified ? await readUndoHistory(context) : undefined;
  const otherHold = (kind: SourceKind, item: LibraryItem) =>
    Object.keys(item.applied).some(t => !revTools.includes(t as HarnessId))
    || Object.keys(item.throughShared ?? {}).some(t => !revTools.includes(t as HarnessId))
    || kind.kind.harnesses(itemTools(tools)).some(t => !revTools.includes(t) && wantedIn(item, t))
    || aloneIn(context.extraPlugin?.alone, kind.kind.kind, item.key).some(t => !revTools.includes(t) && wantedIn(item, t));
  const restorePre = new Map<string, { on: boolean; except: HarnessId[] }>();
  for (const kind of sourceKinds()) {
    const mine = states.filter(state => state.kind === kind.kind.kind), taken = mine.flatMap(state => (state.entry ? [state.entry] : []));
    if (taken.length) results.push({ kind: kind.kind.kind, result: await restoreAll(kind.kind, context, tools, taken) });
    const except = (state: ItemState) => (state.placedIn ? [...new Set([...state.except, state.placedIn])] : state.except);
    const clicks: Change[] = [];
    const plainStates = mine.filter(each => !each.entry);
    // When restoring items back into a tool (e.g. Undo of remove-items), re-check live disk first so a newly created personal copy is never silently overwritten.
    const needsOwnCheck = plainStates.some(state => {
      if (state.placedIn || !state.on) return false;
      const live = before.find(each => each.kind === kind.kind.kind && each.item.key === state.key)?.item;
      return revTools.some(t => !state.except.includes(t) && (!live || live.applied[t] === undefined));
    });
    const restoreLook = needsOwnCheck ? (await lookFor(kind.kind, context, tools)).look : undefined;
    for (const state of plainStates) {
      const live = before.find(each => each.kind === kind.kind.kind && each.item.key === state.key)?.item;
      const cand = candidates?.find(each => each.initial.kind === kind.kind.kind && each.initial.key === state.key);
      if (live && cand?.phase === 'disqualified') {
        const events = history && 'events' in history ? historyEventsFor(history.events, kind, state.key) : undefined;
        const initIds = cand.initial.historyIds;
        const touchedOn = (ev: HistoryEvent) => {
          if (ev.only) return ev.kind === 'on' && revTools.includes(ev.only);
          if (ev.exceptOnly) return revTools.some(t => !!ev.wasExcept?.includes(t) && !ev.nowExcept?.includes(t));
          if (ev.kind !== 'on') return false;
          return !!ev.losers?.some(loser => revTools.includes(loser.tool))
            || (ev.cause === 'switch' && revTools.some(t => !ev.nowExcept?.includes(t)));
        };
        const switchOnly = !!events && events.length >= initIds.length && initIds.every((evId, idx) => events[idx]!.id === evId)
          && events.slice(initIds.length).every(ev => (ev.kind === 'on' || ev.kind === 'off') && (ev.cause === 'switch' || ev.cause === 'in-line') && !ev.undoneBy && !touchedOn(ev));
        const sameItem = !live.deleted && live.source === cand.initial.pluginId && live.hash === cand.initial.hash && live.seen === cand.initial.seen;
        if (!sameItem || !switchOnly) {
          skipped.add(aloneId(kind.kind.kind, state.key));
          heldNotes.push(`${live.name}: changed since it was put there, so it stays as it is.`);
          continue;
        }
      }
      if (restoreLook && !state.placedIn && state.on) {
        const blockedTools = revTools.filter(t => !state.except.includes(t) && (!live || live.applied[t] === undefined)
          && (hasPersonalCopy(restoreLook, state.key, t, id) || !!restoreLook.disk.outside?.get(state.key)?.[t]));
        if (blockedTools.length) {
          for (const t of blockedTools) {
            heldNotes.push(`${live?.name ?? state.key}: ${toolNames[t]} now has its own copy, so it stays as it is.`);
          }
          if (blockedTools.length === revTools.length) {
            skipped.add(aloneId(kind.kind.kind, state.key));
            continue;
          }
          clicks.push({ key: state.key, on: state.on, except: [...new Set([...except(state), ...blockedTools])], forPlugin: id, ...(state.unplaced ? { unplaced: true as const } : {}), ...(writeIn ? { writeIn, keepOwn: true as const } : {}) });
          continue;
        }
      }
      if (writeIn && !state.placedIn && state.on && live) {
        // Per-tool restoration (e.g. Undo of multi-tool remove-items): for native tools, only change `writeIn`'s own exclusion
        // so another tool skipped for a new personal copy (or still Off) is NEVER cleared from `except` and overwritten on later sync;
        // for items-only `tool-off` Undo turning On from Off, preserve `state.except` as before `tool-off`.
        restorePre.set(aloneId(kind.kind.kind, state.key), { on: live.on, except: [...live.except] });
        const baseExcept = live.on ? live.except : takesPlugins(writeIn) ? [...new Set([...live.except, ...harnessIds])] : state.except;
        const scopedExcept = state.except.includes(writeIn)
          ? [...new Set([...baseExcept, writeIn])]
          : baseExcept.filter(t => t !== writeIn);
        clicks.push({ key: state.key, on: true, except: scopedExcept, forPlugin: id, writeIn, keepOwn: true });
      } else if (live && !state.on && live.on && (writeIn || cand?.phase === 'disqualified') && otherHold(kind, live)) {
        clicks.push({ key: state.key, on: true, except: [...new Set([...live.except, ...revTools])], forPlugin: id, ...(writeIn ? { writeIn } : {}) });
      } else if (live && !state.on && !live.on && cand?.phase === 'disqualified') {
        if (revTools.some(t => live.applied[t] !== undefined || live.throughShared?.[t] !== undefined)) {
          clicks.push({ key: state.key, on: false, except: [...live.except], forPlugin: id, ...(writeIn ? { writeIn } : {}) });
        }
      } else {
        clicks.push({ key: state.key, on: state.on, except: except(state), forPlugin: id, ...(state.unplaced ? { unplaced: true as const } : {}), ...(writeIn ? { writeIn } : {}) });
      }
    }
    if (clicks.length) results.push({ kind: kind.kind.kind, result: await kind.apply(context, tools, clicks, { only: new Set(), writeIn }) });
  }
  const activeStates = states.filter(st => !skipped.has(aloneId(st.kind, st.key)));
  const after = await linkedItems(context, id), alone = context.extraPlugin?.alone, left = writeIn ? await leftIn(context, tools, id, activeStates, writeIn) : undefined;
  // When an owned destination was unreadable as Undo ran, syncItem preserved `applied` without writing a failed result: check those still-applied items so item reversal stays pending for retry.
  const owed = after.filter(({ kind, item }) => activeStates.some(st => !st.entry && st.kind === kind && st.key === item.key)
    && named.some(tool => tools.includes(tool) && !wantedIn(item, tool) && (item.applied[tool] !== undefined || item.throughShared?.[tool] !== undefined)));
  const unseenByTool = new Map<HarnessId, string[]>();
  if (owed.length) {
    for (const kind of sourceKinds()) {
      const mine = owed.filter(each => each.kind === kind.kind.kind);
      if (!mine.length) continue;
      const { look } = await lookFor(kind.kind, context, tools);
      for (const { item } of mine) {
        for (const tool of named) {
          if (!kind.kind.harnesses(tools).includes(tool) || wantedIn(item, tool) || (item.applied[tool] === undefined && item.throughShared?.[tool] === undefined)) continue;
          const copy = copiesOf(look, item)[tool];
          const why = unseenIn(look.disk, tool, item.key) ?? (copy?.is === 'unseen' ? copy.why : undefined);
          if (why) unseenByTool.set(tool, [...(unseenByTool.get(tool) ?? []), `${item.name}: ${why}`]);
        }
      }
    }
  }
  // Positive landing verification for per-tool restorations (Undo of remove-items): unreadable or unwritable destinations
  // must report `failed` (so "Undo the rest" retries) and revert Library intent rather than settling from intent alone.
  const restoreFailed: string[] = [];
  const restoreFailedItems = new Set<string>();
  const restoreHeldNotes: string[] = [];
  if (writeIn && tools.includes(writeIn)) {
    const restored = activeStates.filter(st => !st.entry && !st.placedIn && st.on && !st.except.includes(writeIn));
    for (const kind of sourceKinds()) {
      const mine = restored.filter(st => st.kind === kind.kind.kind);
      if (!mine.length || !kind.kind.harnesses(tools).includes(writeIn)) continue;
      const { look } = await lookFor(kind.kind, context, tools);
      const toRevert: { key: string; pre: { on: boolean; except: HarnessId[] } }[] = [];
      for (const st of mine) {
        const item = look.library.items[st.key];
        if (!item || item.deleted || item.source !== id) continue;
        const copy = copiesOf(look, item)[writeIn];
        const unseenWhy = unseenIn(look.disk, writeIn, st.key);
        if (item.applied[writeIn] === undefined || copy?.is !== 'present') {
          if (hasPersonalCopy(look, st.key, writeIn, id) || !!look.disk.outside?.get(st.key)?.[writeIn] || (copy?.is === 'held' && !!copy.anotherWay)) {
            restoreHeldNotes.push(`${item.name}: ${toolNames[writeIn]} now has its own copy, so it stays as it is.`);
          } else {
            const failMsg = unseenWhy ?? (copy?.is === 'unseen' || copy?.is === 'held' ? copy.why : undefined) ?? `couldn’t be restored in ${toolNames[writeIn]}.`;
            restoreFailed.push(`${item.name}: ${failMsg}`);
            restoreFailedItems.add(item.name);
            const pre = restorePre.get(aloneId(st.kind, st.key));
            if (pre) toRevert.push({ key: st.key, pre });
          }
        }
      }
      if (toRevert.length) {
        const { library, problem } = await kind.kind.open(context, true);
        if (!problem) {
          let touched = false;
          for (const { key, pre } of toRevert) {
            const item = library.items[key];
            if (!item || item.deleted || item.source !== id) continue;
            if (item.on !== pre.on || !sameTools(item.except, pre.except)) {
              item.on = pre.on;
              item.except = [...pre.except];
              touched = true;
            }
          }
          if (touched) await kind.kind.save(context.home, library);
        }
      }
    }
  }
  const done = named.map((tool): PluginDone => {
    const has = onIn(after, tool, alone) > 0, changed = has !== onIn(before, tool, alone) > 0 || wroteIn(results, tool), reloads = reloadsIn(results, tool);
    // A write or removal there that failed leaves its step for Undo the rest (`failed`); one held back is said as held.
    const said = (outcome: 'held' | 'failed') => results.flatMap(({ result }) => result.results)
      .filter(each => each.harness === tool && each.outcome === outcome && (outcome === 'failed' || tool !== writeIn || !restoreFailedItems.has(each.item)))
      .map(each => `${each.item}: ${each.message}`);
    const mine = tool === writeIn ? left : undefined, failedHere = said('failed');
    const failed = [...new Set(failedHere.length ? [...failedHere, ...(tool === writeIn ? restoreFailed : [])] : [...(mine?.stuck ?? []), ...(unseenByTool.get(tool) ?? []), ...(tool === writeIn ? restoreFailed : [])])];
    const kept = [...new Set([...said('held'), ...(mine?.kept ?? []), ...(revTools.includes(tool) ? heldNotes : []), ...(tool === writeIn ? restoreHeldNotes : [])])];
    const removingPlaced = states.some(st => st.placedIn === tool);
    const outcome = failed.length ? 'failed' : kept.length ? 'held' : removingPlaced ? 'uninstalled' : has ? 'installed' : 'uninstalled';
    const message = [...failed, ...kept].join(' ') || `Its items are as they were in ${toolNames[tool]}.`;
    return { ...op, ...(states.length ? { items: states } : {}), ...(writeIn ? { writeIn } : {}), tool, report: { tool, outcome, message, runs: [], changed, ...(reloads.length ? { reloads } : {}) } };
  });
  return { ...ran(done, results), ...(skipped.size ? { skipped } : {}) };
}

/**
 * Phase 1 of guarded catalog-Install / batch-place Undo cleanup, run BEFORE itemsBack mutates flags: verifies every pending
 * candidate still matches its exact post-install fingerprint and History continuity anchor (and main's issued items-back op(s)),
 * and on retry checks each already-eligible candidate is still in its initial, intermediate, or expected reversed state with no extra History.
 */
export async function verifyFreshBeforeUndo(
  context: ShareContext,
  candidates: FreshCandidate[],
  itemsOps?: Pick<PluginOp, 'items' | 'alone' | 'tool' | 'writeIn'> | readonly Pick<PluginOp, 'items' | 'alone' | 'tool' | 'writeIn'>[],
): Promise<{ problem?: string }> {
  const history = await readUndoHistory(context);
  if ('unreadable' in history) return { problem: history.unreadable };
  if ('invalid' in history) {
    for (const candidate of candidates) if (candidate.phase === 'pending' || candidate.phase === 'eligible') candidate.phase = 'disqualified';
    return {};
  }
  const ops: readonly Pick<PluginOp, 'items' | 'alone' | 'tool' | 'writeIn'>[] = !itemsOps ? [] : Array.isArray(itemsOps) ? itemsOps : [itemsOps];
  for (const kind of sourceKinds()) {
    const mine = candidates.filter(each => each.initial.kind === kind.kind.kind && (each.phase === 'pending' || each.phase === 'eligible'));
    if (!mine.length) continue;
    const { library, problem } = await kind.kind.open(context);
    if (problem) return { problem };
    for (const candidate of mine) {
      const now = library.items[candidate.initial.key];
      const nowHistoryIds = historyIdsFor(history.events, kind, candidate.initial.key);
      if (candidate.phase === 'pending') {
        const matching = ops.flatMap(op => {
          const st = op.items?.find(each => each.kind === candidate.initial.kind && each.key === candidate.initial.key);
          return st ? [{ op, state: st }] : [];
        });
        const chainOk = matching.length > 0 && matching.every(({ op, state }) =>
          !state.entry && (!state.placedIn || (!!op.alone && state.placedIn === op.tool && op.writeIn === op.tool)));
        const final = matching.at(-1)?.state;
        if (chainOk && final && !final.on && final.unplaced && exactFresh(now, candidate.initial) && sameJson(nowHistoryIds, candidate.initial.historyIds)) {
          candidate.phase = 'eligible';
          candidate.expectedExcept = [...final.except];
          candidate.intermediateExcept = final.placedIn ? [...new Set([...final.except, final.placedIn])] : [...final.except];
          if (matching.length > 1) {
            candidate.intermediateStates = matching.slice(0, -1).map(({ state }) => ({
              on: state.on,
              ...(state.unplaced ? { unplaced: true as const } : {}),
              except: [...state.except],
              withPlaced: state.placedIn ? [...new Set([...state.except, state.placedIn])] : [...state.except],
            }));
          }
          candidate.allowedHistoryIds = [...candidate.initial.historyIds];
        } else candidate.phase = 'disqualified';
      } else {
        const exceptOk = sameTools(now?.except, candidate.expectedExcept) || sameTools(now?.except, candidate.intermediateExcept);
        const reversed = sameIdentity(now, candidate.initial) && !now.on && now.unplaced === true
          && exceptOk && subsetMap(now.applied, candidate.initial.applied) && subsetMap(now.throughShared, candidate.initial.throughShared);
        const intermediate = !!candidate.intermediateStates?.some(mid =>
          sameIdentity(now, candidate.initial) && now.on === mid.on && now.unplaced === mid.unplaced
          && (sameTools(now.except, mid.except) || sameTools(now.except, mid.withPlaced))
          && subsetMap(now.applied, candidate.initial.applied) && subsetMap(now.throughShared, candidate.initial.throughShared));
        const allowed = candidate.allowedHistoryIds ?? [];
        const nowEvents = historyEventsFor(history.events, kind, candidate.initial.key);
        const added = nowEvents.length >= allowed.length && allowed.every((id, idx) => nowEvents[idx]!.id === id) ? nowEvents.slice(allowed.length) : undefined;
        const syncRemoval = (ev: HistoryEvent) => ev.kind === 'off' && ev.cause === 'in-line' && !ev.undoneBy && !ev.only
          && Array.isArray(ev.losers) && ev.losers.length > 0
          && ev.losers.every(loser => candidate.initial.applied[loser.tool] !== undefined || candidate.initial.throughShared?.[loser.tool] !== undefined);
        const historyOk = !!added && (added.length === 0 || ((reversed || intermediate) && added.every(syncRemoval)));
        if ((!exactFresh(now, candidate.initial) && !reversed && !intermediate) || !historyOk) candidate.phase = 'disqualified';
        else if (added!.length) candidate.allowedHistoryIds = [...allowed, ...added!.map(ev => ev.id)];
      }
    }
  }
  return {};
}

/**
 * Records History event IDs written by itemsBack itself (`off` with `switch`/`in-line` cause) on eligible candidates
 * so Phase 2 and retries accept only itemsBack's own reversal events and disqualify any intervening delete/restore/remake.
 */
export async function noteUndoHistory(context: ShareContext, candidates: FreshCandidate[], before: UndoHistory | undefined) {
  if (!before || !('events' in before)) return;
  const after = await readUndoHistory(context);
  if (!('events' in after)) return;
  for (const kind of sourceKinds()) {
    for (const candidate of candidates) {
      if (candidate.initial.kind !== kind.kind.kind || candidate.phase !== 'eligible' || !candidate.allowedHistoryIds) continue;
      const beforeIds = historyIdsFor(before.events, kind, candidate.initial.key);
      const afterEvents = historyEventsFor(after.events, kind, candidate.initial.key);
      const afterIds = afterEvents.map(event => event.id);
      if (!sameJson(beforeIds, candidate.allowedHistoryIds) || afterIds.length < beforeIds.length || !beforeIds.every((id, idx) => afterIds[idx] === id)) continue;
      const added = afterEvents.slice(beforeIds.length);
      if (added.every(event => event.kind === 'off' && (event.cause === 'switch' || event.cause === 'in-line') && !event.undoneBy)) {
        candidate.allowedHistoryIds = [...candidate.allowedHistoryIds, ...added.map(event => event.id)];
      }
    }
  }
}

/**
 * Phase 2 of guarded catalog-Install Undo cleanup, run AFTER reversal settles: re-verifies identity, History continuity,
 * reversed flags, zero remaining owned placements, and clean disk reads. Conclusively changed/replaced/restored rows are
 * preserved/disqualified; transient unreadable destinations stay pending for retry without marking cleanup complete.
 */
export async function cleanupFreshItems(context: ShareContext, tools: HarnessId[], candidates: FreshCandidate[]): Promise<{ stopped?: string; failed?: string; removed: number; settled: boolean }> {
  let removed = 0, pending = 0;
  const history = await readUndoHistory(context);
  if ('unreadable' in history) return { failed: history.unreadable, removed, settled: false };
  if ('invalid' in history) {
    for (const candidate of candidates) if (candidate.phase === 'eligible') candidate.phase = 'disqualified';
    return { removed, settled: true };
  }
  for (const kind of sourceKinds()) {
    const mine = candidates.filter(each => each.initial.kind === kind.kind.kind && each.phase === 'eligible');
    if (!mine.length) continue;
    const byKey = new Map(mine.map(each => [each.initial.key, each]));
    const res = await dropFreshItems(kind.kind, context, tools, [...byKey.keys()], (item, look, managed) => {
      const candidate = item ? byKey.get(item.key) : undefined;
      if (!candidate || !sameIdentity(item, candidate.initial)) return 'preserve';
      if (!sameJson(historyIdsFor(history.events, kind, item.key), candidate.allowedHistoryIds)) return 'preserve';
      if (item.on || item.unplaced !== true || !sameTools(item.except, candidate.expectedExcept)) return 'preserve';
      if (Object.keys(item.applied).length > 0 || Object.keys(item.throughShared ?? {}).length > 0) return 'preserve';
      const copies = copiesOf(look, item);
      if (managed.some(tool => unseenIn(look.disk, tool, item.key) || copies[tool]?.is === 'unseen' || (copies[tool]?.is === 'held' && !look.disk.byKey.get(item.key)?.[tool]))) return 'retry';
      if (managed.some(tool => hasStandaloneCopy(look, item.key, tool) || copies[tool]?.is !== 'absent')) return 'preserve';
      return 'remove';
    });
    if (res.stopped) return { stopped: res.stopped, removed, settled: false };
    if (res.failed) return { failed: res.failed, removed, settled: false };
    for (const key of res.removed) { byKey.get(key)!.phase = 'removed'; removed++; }
    for (const key of res.preserved) byKey.get(key)!.phase = 'disqualified';
    pending += res.pending.length;
  }
  const settled = candidates.every(each => each.phase === 'removed' || each.phase === 'disqualified');
  return pending > 0 || !settled
    ? { failed: 'Some tool folders couldn’t be read while cleaning up Library items. Try again once they are readable.', removed, settled: false }
    : { removed, settled: true };
}

/**
 * What a Put only's Undo left of its items in its one tool (`tool`), read again: one let go since, changed there (librarypass.ts
 * letGo), whose copy stays, his now (`kept`); one still the plugin's, out of that tool now, whose copy of Central Knot's is still
 * there (`stuck`).
 */
async function leftIn(context: ShareContext, tools: HarnessId[], id: string, states: ItemState[], tool: HarnessId) {
  const kept: string[] = [], stuck: string[] = [];
  for (const kind of sourceKinds()) {
    const mine = states.filter(state => state.kind === kind.kind.kind && !state.entry);
    if (!mine.length) continue;
    const { look } = await lookFor(kind.kind, context, tools);
    for (const state of mine) {
      const item = look.library.items[state.key];
      if (!item || item.deleted || !look.disk.byKey.get(state.key)?.[tool]) continue;
      if (item.source !== id) kept.push(`${item.name}: changed in ${toolNames[tool]} since it was put there, so it stays there, yours now.`);
      else if (!wantedIn(item, tool) && item.applied[tool] !== undefined) stuck.push(`${item.name}: Central Knot’s copy couldn’t be taken out of ${toolNames[tool]}.`);
    }
  }
  return { kept, stuck };
}

/**
 * Once a Put only's Undo has put its entry back (marketplaces.ts undoTurn): each item it had placed alone in `tool` (ItemState
 * `placedIn`) and kept out of it only for the Undo's removal, still linked, given back its keep-outs as they were, in its record
 * alone, as bringForward (pluginrecord.ts) changes one: the plugin holds it there again (plugins.ts pluginHolds), so no tool's
 * copy changes and nothing more is History's than the Undo's removal. Per-tool reversals append exclusions in reverse order.
 * Restore their original order only when the set still matches, so a later choice in another tool survives.
 */
export async function placedBack(context: ShareContext, id: string, states: ItemState[], tool: HarnessId, skip?: ReadonlySet<string>) {
  for (const kind of sourceKinds()) {
    const mine = states.filter(state => state.kind === kind.kind.kind && !state.entry && !skip?.has(aloneId(state.kind, state.key))
      && (state.except.includes(tool) ? state.on : state.placedIn === tool));
    if (!mine.length) continue;
    const { library, problem } = await kind.kind.open(context, true);
    if (problem) continue;
    let changed = false;
    for (const state of mine) {
      const item = library.items[state.key];
      if (!item || item.deleted || item.source !== id || item.applied[tool] !== undefined || !item.except.includes(tool)) continue;
      const kept = state.except.includes(tool) ? item.except : item.except.filter(each => each !== tool);
      const except = sameTools(kept, state.except) ? state.except : kept;
      if (!sameJson(item.except, except)) { item.except = except; changed = true; }
    }
    if (changed) await kind.kind.save(context.home, library);
  }
}

/**
 * The items of a plugin placed alone in `tool` (PluginEntry `alone`, by `entry`), brought into line there by one pass of those
 * items alone that writes in `tool` alone (PassOptions writeIn), whatever Automatic sync is: once the plugin's own install there
 * went in (`goes` out), Central Knot's copies go (plugins.ts pluginHolds: installed wins); once that install's Undo took it out
 * (`goes` in), they come back (marketplaces.ts promote, undoTurn). Each is read again after: why one isn't as asked (its pass
 * stopped, a write or removal there failed, or Central Knot's copy is still there, or still missing), if one isn't.
 */
export async function settleAlone(context: ShareContext, tools: HarnessId[], entry: PluginEntry, tool: HarnessId, goes: 'in' | 'out'): Promise<string | undefined> {
  const why: string[] = [];
  for (const kind of sourceKinds()) {
    const keys = (entry.alone?.[tool] ?? []).flatMap(id => (id.startsWith(`${kind.kind.kind}:`) ? [id.slice(kind.kind.kind.length + 1)] : []));
    if (!keys.length) continue;
    const result = await kind.apply(context, tools, [], { only: new Set(keys), writeIn: tool });
    if (result.stopped) return `${andList(keys)}: ${result.stopped}`;
    why.push(...result.results.filter(each => each.harness === tool && each.outcome === 'failed').map(each => `${each.item}: ${each.message}`));
    const { look } = await lookFor(kind.kind, context, tools);
    for (const item of keys.map(key => look.library.items[key]).filter(item => !!item && !item.deleted && item.source === entry.id)) {
      const left = goes === 'out' ? item!.applied[tool] !== undefined : wantedIn(item!, tool) && copiesOf(look, item!)[tool]?.is !== 'present';
      if (left && !why.some(line => line.startsWith(`${item!.name}:`))) why.push(`${item!.name}: ${goes === 'out' ? 'Central Knot’s copy is still there' : 'its copy isn’t back there yet'}.`);
    }
  }
  return why.length ? why.join(' ') : undefined;
}

// ---------- Batch standalone individual items in whole-plugin-blocked native tools ----------

/** One offered item skipped during batch standalone placement, with why it was left untouched. */
export interface BatchSkipped { part: OfferedPart; why: string; tag?: 'yours' | 'other-source' | 'another-way' }
/** Per-tool classification of offered plugin parts before batch standalone placement. */
export interface BatchToolPlan {
  tool: HarnessId;
  eligible: OfferedPart[];
  already: OfferedPart[];
  conflicts: BatchSkipped[];
  incompatible: BatchSkipped[];
  unseen: BatchSkipped[];
}

/**
 * Classifies every offered item from `offeredFrom(files, parsed)` per target native tool against the live Library/disk look:
 * never trusts raw manifest counts, rejects invalid record keys, checks `linkedTo` (so unplaced orphans from this plugin
 * remain re-adoptable rather than falsely blocking future placement), checks `disk.held` (catching other installed plugins,
 * symlinks, and shared-folder copies), never overwrites personal/other-source copies, and recognizes already-placed items.
 */
export function classifyBatchParts(
  offered: readonly OfferedPart[],
  targets: readonly HarnessId[],
  looks: KindLooks,
  entry?: PluginEntry,
  recorded: ReadonlySet<string> = new Set(),
): Map<HarnessId, BatchToolPlan> {
  const counts = new Map<string, number>();
  for (const part of offered) {
    const id = aloneId(part.kind, part.key);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const link = entry ? pluginLink(entry.plugin, entry.marketName) : '';
  const byTool = new Map<HarnessId, BatchToolPlan>();
  for (const tool of targets) {
    const plan: BatchToolPlan = { tool, eligible: [], already: [], conflicts: [], incompatible: [], unseen: [] };
    for (const part of offered) {
      const id = aloneId(part.kind, part.key);
      if (!part.key.trim() || part.key.length > 300 || itemKey(part.key) !== part.key) {
        plan.incompatible.push({ part, why: 'invalid item key' }); continue;
      }
      if ((counts.get(id) ?? 0) > 1) { plan.incompatible.push({ part, why: 'duplicate item name' }); continue; }
      if (!holds(tool, part.kind)) { plan.incompatible.push({ part, why: `${toolNames[tool]} takes no ${partWords[part.kind][1]}` }); continue; }
      if (part.unreadable || part.leftOut) { plan.incompatible.push({ part, why: part.unreadable ?? 'left out' }); continue; }
      if (part.cannot?.[tool]) { plan.incompatible.push({ part, why: part.cannot[tool]! }); continue; }
      const kindLook = looks.find(each => each.kind.kind.kind === part.kind);
      if (!kindLook) { plan.incompatible.push({ part, why: 'unsupported item kind' }); continue; }
      if (kindLook.problem) { plan.unseen.push({ part, why: kindLook.problem }); continue; }
      const look = kindLook.look;
      const unseenWhy = unseenIn(look.disk, tool, part.key);
      if (unseenWhy) { plan.unseen.push({ part, why: unseenWhy }); continue; }
      const item = look.library.items[part.key];
      if (item?.deleted) { plan.incompatible.push({ part, why: 'deleted in Library' }); continue; }
      const inLib = item && !item.deleted ? item : undefined;
      const ownership = inLib && entry ? linkedTo(inLib, { id: entry.id, link }, recorded) : inLib?.source ? 'another' : 'none';
      if (inLib && ownership === 'another') {
        plan.conflicts.push({ part, why: 'another source owns it', tag: 'other-source' }); continue;
      }
      if (inLib && ownership === 'none') {
        plan.conflicts.push({ part, why: 'your own copy stays untouched', tag: 'yours' }); continue;
      }
      if (hasPersonalCopy(look, part.key, tool, ownership === 'this' ? entry?.id : undefined)) {
        plan.conflicts.push({ part, why: `${toolNames[tool]} already has its own copy`, tag: 'yours' }); continue;
      }
      if (look.disk.outside?.get(part.key)?.[tool]) {
        plan.conflicts.push({ part, why: `${toolNames[tool]} already has it via another folder or link`, tag: 'another-way' }); continue;
      }
      if (look.disk.switchedOff?.get(part.key)?.includes(tool)) {
        plan.incompatible.push({ part, why: `${toolNames[tool]}’s own settings keep it off` }); continue;
      }
      const probe = {
        key: part.key, name: part.name, on: true,
        except: harnessIds.filter(each => each !== tool),
        applied: inLib?.applied ?? {},
        ...(entry ? { source: entry.id } : {}),
      };
      const heldNow = look.disk.held(probe, tool);
      if (heldNow) {
        if (heldNow.anotherWay) {
          plan.conflicts.push({ part, why: heldNow.why, tag: heldNow.throughShared ? 'yours' : 'another-way' });
        } else {
          plan.incompatible.push({ part, why: heldNow.why });
        }
        continue;
      }
      if (inLib && ownership === 'this' && entry?.id) {
        const copy = copiesOf(look, inLib)[tool];
        if (copy?.is === 'held' && copy.throughShared) {
          plan.conflicts.push({ part, why: 'your copy in the shared skills folder stays untouched', tag: 'yours' }); continue;
        }
        const isAlone = !takesPlugins(tool) || aloneIn(entry.alone, part.kind, part.key).includes(tool);
        if (isAlone && wantedIn(inLib, tool) && ((copy?.is === 'present' && inLib.applied[tool] !== undefined) || readsManagedCopy(look, inLib, tool))) {
          plan.already.push(part); continue;
        }
      }
      plan.eligible.push(part);
    }
    byTool.set(tool, plan);
  }
  return byTool;
}

const shortSkipList = (items: readonly BatchSkipped[], label: string): string | undefined => {
  if (!items.length) return undefined;
  const namesList = items.map(each => each.part.name);
  const shown = namesList.length > 3 ? [...namesList.slice(0, 2), `${namesList.length - 2} more`] : namesList;
  return `${andList(shown)} (${label})`;
};

const CONFLICT_TAG_LABELS: Record<NonNullable<BatchSkipped['tag']>, string> = {
  yours: 'your copy kept',
  'other-source': 'owned by another source',
  'another-way': 'already provided another way',
};

/** Concise skip summary note for one tool's batch placement report (conflicts labeled accurately by cause). */
function batchSkipNote(tool: HarnessId, plan: BatchToolPlan, onlySkill: boolean): string | undefined {
  if (onlySkill && plan.incompatible.length) {
    const { part, why } = plan.incompatible[0]!;
    return `${toolNames[tool]} skipped ${part.name}: ${why.replace(/\.$/, '')}`;
  }
  const conflictParts = [...groupBy(plan.conflicts, c => c.tag ?? 'yours').entries()].map(([tag, group]) =>
    shortSkipList(group, CONFLICT_TAG_LABELS[tag]));
  const parts = [
    ...conflictParts,
    shortSkipList(plan.incompatible, 'incompatible'),
    shortSkipList(plan.unseen, 'folder unreadable'),
  ].filter(Boolean);
  return parts.length ? `${toolNames[tool]} skipped ${parts.join(', ')}` : undefined;
}

/**
 * Batch standalone placement, either compatible items in native tools or one skill in a mix of tools:
 * stages unlinked/orphan eligible items once per kind per tool (`on: false, except: all`), runs one click pass per kind per tool,
 * verifies per-item landing on disk before marking `alone`, rolls back unlanded freshly-created items immediately, and emits
 * reverse-ordered per-tool `items-back` ops plus post-run `FreshItem[]` snapshots for byte-for-byte Undo & fresh cleanup.
 */
export async function runBatchAlone(
  context: ShareContext,
  tools: HarnessId[],
  baseEntry: PluginEntry,
  targets: HarnessId[],
  offered: readonly OfferedPart[],
  files: ItemFiles,
  op: Op,
  onlySkill = false,
): Promise<Ran & { entry?: PluginEntry; backOps: PluginOp[]; created: FreshItem[]; anyLanded: boolean }> {
  const openedBefore = await openLibraries(context);
  const preItemsByKind = new Map(openedBefore.filter(({ problem }) => !problem).map(({ kind, library }) => [kind, structuredClone(library.items)]));
  const preKeys = new Map([...preItemsByKind].map(([kind, items]) => [kind, new Set(Object.keys(items))]));
  const recorded = (await recordedIds(context.home)).ids;
  // Probe disk holds with an in-flight entry allowing our own offered keys so `pluginHolds` permits our plugin while still detecting other installed plugins/links/shared copies.
  let probeEntry = structuredClone(baseEntry);
  for (const tool of targets) {
    if (!takesPlugins(tool)) continue;
    for (const part of offered) {
      if (part.key.trim() && part.key.length <= 300 && itemKey(part.key) === part.key) {
        probeEntry = withAlone(probeEntry, tool, { kind: part.kind, key: part.key });
      }
    }
  }
  const looksBefore = await lookAtKinds({ ...context, extraPlugin: probeEntry, kept: undefined }, tools);
  const plans = classifyBatchParts(offered, targets, looksBefore, baseEntry, recorded);

  // Fast idempotent no-op when zero eligible items exist across every requested tool: write nothing.
  if (targets.every(t => (plans.get(t)?.eligible.length ?? 0) === 0)) {
    const done = targets.map((tool): PluginDone => {
      const plan = plans.get(tool)!, where = toolNames[tool], note = batchSkipNote(tool, plan, onlySkill);
      if (plan.already.length) {
        const kinds = plan.already.map(p => p.kind);
        const msg = `${kindsSaid(kinds, true)} ${plan.already.length === 1 ? 'is' : 'are'} already in ${where}.${note ? ` ${note}.` : ''}`;
        return { ...op, tool, report: { tool, outcome: 'installed', message: msg, runs: [], changed: false, ...(note ? { notes: [note] } : {}) } };
      }
      if (plan.unseen.length) {
        const msg = plan.unseen.map(u => `${u.part.name}: ${u.why}`).join(' ');
        return { ...op, tool, report: { tool, outcome: 'failed', message: msg, runs: [], changed: false } };
      }
      const msg = note ? `${note}.` : `No compatible individual items of ${baseEntry.plugin} can be placed in ${where}.`;
      return { ...op, tool, report: { tool, outcome: 'held', message: msg, runs: [], changed: false } };
    });
    return { done, notices: [], backOps: [], created: [], anyLanded: false };
  }

  const plain = files.files ? await readPlugin(files.files, baseEntry, files.commitAt, recorded, [...harnessIds], [], files.parsed) : [];
  const results: Passed[] = [];
  const passed = (kind: ItemKind, result: PassResult) => { results.push({ kind, result }); return !result.stopped; };

  let committedEntry = structuredClone(baseEntry);
  const landedByTool = new Map<HarnessId, OfferedPart[]>();
  const backOpsForward: PluginOp[] = [];
  const done: PluginDone[] = [];
  const madeByKey = new Map<string, string>();
  const allWrittenOwn = new Map<string, Partial<Record<HarnessId, string>>>();
  let anyLanded = false;
  let stoppedMsg: string | undefined;

  // Track items that have already landed in an earlier target tool during this turn so failure cleanup never harms them.
  const landedAnyTool = new Set<string>();
  const allTouchedFresh = new Set<string>();
  // Track (itemTool -> kind:key) newly excluded solely because `!item.on` during batch placement (fresh OR previously Off),
  // so a subsequent master On / Sync to all restores Pi, OpenCode, and Antigravity cleanly.
  const newlyKeptOut = new Map<HarnessId, Set<string>>();

  for (const tool of targets) {
    if (stoppedMsg) break;
    const plan = plans.get(tool)!, where = toolNames[tool];
    if (!plan.eligible.length) {
      const note = batchSkipNote(tool, plan, onlySkill);
      if (plan.already.length) {
        const kinds = plan.already.map(p => p.kind);
        done.push({ ...op, tool, report: { tool, outcome: 'installed', message: `${kindsSaid(kinds, true)} ${plan.already.length === 1 ? 'is' : 'are'} already in ${where}.${note ? ` ${note}.` : ''}`, runs: [], changed: false, ...(note ? { notes: [note] } : {}) } });
      } else if (plan.unseen.length) {
        done.push({ ...op, tool, report: { tool, outcome: 'failed', message: plan.unseen.map(u => `${u.part.name}: ${u.why}`).join(' '), runs: [], changed: false } });
      } else {
        done.push({ ...op, tool, report: { tool, outcome: 'held', message: note ? `${note}.` : `No compatible individual items of ${baseEntry.plugin} can be placed in ${where}.`, runs: [], changed: false } });
      }
      continue;
    }

    // Snapshot Library state immediately before this tool's writes so multi-tool Undo restores each step cleanly in reverse order.
    const openedToolBefore = await openLibraries(context);
    const toolBeforeByKind = new Map(openedToolBefore.filter(({ problem }) => !problem).map(({ kind, library }) => [kind, structuredClone(library.items)]));

    // Build an in-flight entry authorizing `alone` for this tool's eligible parts so `pluginHolds` permits writing them.
    let inFlight = structuredClone(committedEntry);
    if (takesPlugins(tool)) for (const part of plan.eligible) inFlight = withAlone(inFlight, tool, part);
    const ctx: ShareContext = { ...context, extraPlugin: inFlight, kept: undefined };

    const toolResults: Passed[] = [];
    const recordPass = (kind: ItemKind, result: PassResult) => {
      toolResults.push({ kind, result });
      for (const said of result.sourced ?? []) {
        if (said.answer === 'make' && said.key && said.history) {
          const id = aloneId(kind, said.key);
          if (!madeByKey.has(id)) madeByKey.set(id, said.history);
          allTouchedFresh.add(id);
        }
      }
      for (const [key, emitted] of Object.entries(result.writtenOwn ?? {})) {
        const id = aloneId(kind, key);
        allWrittenOwn.set(id, { ...(allWrittenOwn.get(id) ?? {}), ...emitted });
      }
      return passed(kind, result);
    };

    const lateSkipped = new Set<string>();
    let toolStopped: string | undefined;
    for (const kind of sourceKinds()) {
      const kindEligibleRaw = plan.eligible.filter(p => p.kind === kind.kind.kind);
      if (!kindEligibleRaw.length) continue;
      const beforeKindItems = toolBeforeByKind.get(kind.kind.kind);
      if (!beforeKindItems) {
        toolStopped = openedToolBefore.find(each => each.kind === kind.kind.kind)?.problem ?? 'The Library record couldn’t be read.';
        break;
      }
      try {
        // Per-tool live disk recheck immediately before writing so a copy created while an earlier tool ran is never overwritten.
        const { look: liveLook, problem: liveProb } = await lookFor(kind.kind, ctx, tools);
        if (liveProb) { toolStopped = liveProb; break; }
        const kindEligible: OfferedPart[] = [];
        for (const part of kindEligibleRaw) {
          const id = aloneId(part.kind, part.key);
          const unseenWhy = unseenIn(liveLook.disk, tool, part.key);
          if (unseenWhy) { plan.unseen.push({ part, why: unseenWhy }); lateSkipped.add(id); continue; }
          if (hasPersonalCopy(liveLook, part.key, tool, baseEntry.id)) {
            plan.conflicts.push({ part, why: `${where} already has its own copy`, tag: 'yours' }); lateSkipped.add(id); continue;
          }
          if (liveLook.disk.outside?.get(part.key)?.[tool]) {
            plan.conflicts.push({ part, why: `${where} already has it via another folder or link`, tag: 'another-way' }); lateSkipped.add(id); continue;
          }
          if (liveLook.disk.switchedOff?.get(part.key)?.includes(tool)) {
            plan.incompatible.push({ part, why: `${where}’s own settings keep it off` }); lateSkipped.add(id); continue;
          }
          const liveItem = liveLook.library.items[part.key];
          const probe = { key: part.key, name: part.name, on: true, except: harnessIds.filter(each => each !== tool), applied: liveItem?.applied ?? {}, source: baseEntry.id };
          const heldNow = liveLook.disk.held(probe, tool);
          if (heldNow) {
            if (heldNow.anotherWay) plan.conflicts.push({ part, why: heldNow.why, tag: heldNow.throughShared ? 'yours' : 'another-way' });
            else plan.incompatible.push({ part, why: heldNow.why });
            lateSkipped.add(id); continue;
          }
          kindEligible.push(part);
        }
        if (!kindEligible.length) continue;

        const keys = new Set(kindEligible.map(p => p.key));
        const read = plain.find(each => each.kind === kind.kind.kind);
        // Stage items not yet linked to this entry id (new items OR unplaced orphans from this plugin whose old entry was undone).
        const toStage = new Set(kindEligible.filter(p => {
          const cur = beforeKindItems[p.key];
          return !(cur && !cur.deleted && cur.source === baseEntry.id);
        }).map(p => p.key));
        if (toStage.size && read) {
          const stageRead: SourceRead<unknown> = {
            ...read,
            whole: false,
            names: new Map([...read.names].filter(([key]) => toStage.has(key))),
            plugin: { ...read.plugin!, on: false, outOf: [...harnessIds] },
          };
          const res = await kind.apply(ctx, tools, [], { source: stageRead, only: toStage, writeIn: tool });
          if (!recordPass(kind.kind.kind, res)) { toolStopped = res.stopped; break; }
        }
        // Re-open linked items for this kind and click every eligible key into `tool` alone with write-time personal-copy guard (`keepOwn`).
        const { library: afterStage, problem: stageProb } = await kind.kind.open(ctx);
        if (stageProb) { toolStopped = stageProb; break; }
        const clicks: Change[] = [];
        for (const part of kindEligible) {
          const item = afterStage.items[part.key];
          if (!item || item.deleted || item.source !== baseEntry.id) continue;
          if (!item.on && !onlySkill && takesPlugins(tool)) {
            const preItem = preItemsByKind.get(part.kind)?.[part.key];
            const id = aloneId(part.kind, part.key);
            for (const itemTool of itemTools(harnessIds)) {
              if (!baseEntry.except.includes(itemTool) && (!preItem || preItem.deleted || preItem.source !== baseEntry.id || !preItem.except.includes(itemTool))) {
                const set = newlyKeptOut.get(itemTool) ?? new Set<string>();
                set.add(id);
                newlyKeptOut.set(itemTool, set);
              }
            }
          }
          const reach = item.on ? item.except : [...new Set([...item.except, ...itemTools(harnessIds), ...aloneIn(inFlight.alone, kind.kind.kind, item.key)])];
          const except = reach.filter(each => each !== tool);
          clicks.push({ key: item.key, on: true, except, forPlugin: baseEntry.id, putOnly: true, writeIn: tool, keepOwn: true });
        }
        if (clicks.length) {
          const res = await kind.apply(ctx, tools, clicks, { only: keys, writeIn: tool });
          if (!recordPass(kind.kind.kind, res)) { toolStopped = res.stopped; break; }
        }
      } catch (error) {
        toolStopped = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`;
        break;
      }
    }

    // Verify per-item landing on disk before marking `alone` or claiming success (catching late conflicts & tool-disabled copies too).
    let verifyLooks: KindLooks = [];
    try { verifyLooks = await lookAtKinds(ctx, tools); }
    catch (error) { toolStopped ??= `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`; }
    const landed: OfferedPart[] = [];
    const activeLanded: OfferedPart[] = [];
    const disabledLanded: OfferedPart[] = [];
    const failedParts: { part: OfferedPart; why: string }[] = [];
    for (const part of plan.eligible) {
      const id = aloneId(part.kind, part.key);
      if (lateSkipped.has(id)) continue;
      const look = verifyLooks.find(each => each.kind.kind.kind === part.kind)?.look;
      const item = look?.library.items[part.key];
      const present = !!look && !!item && !item.deleted && item.source === baseEntry.id
        && wantedIn(item, tool) && ((copiesOf(look, item)[tool]?.is === 'present' && item.applied[tool] !== undefined)
          || (onlySkill && readsManagedCopy(look, item, tool)));
      if (present) {
        landed.push(part);
        landedAnyTool.add(id);
        if (takesPlugins(tool)) committedEntry = withAlone(committedEntry, tool, part);
        if (look.disk.switchedOff?.get(part.key)?.includes(tool)) disabledLanded.push(part);
        else activeLanded.push(part);
      } else {
        const ownHeld = toolResults.filter(r => r.kind === part.kind).flatMap(r => r.result.results)
          .find(r => r.harness === tool && r.item === part.name && r.outcome === 'held' && /own copy/i.test(r.message));
        if (ownHeld) {
          plan.conflicts.push({ part, why: ownHeld.message, tag: 'yours' });
          continue;
        }
        const failRes = toolResults.filter(r => r.kind === part.kind).flatMap(r => r.result.results)
          .find(r => r.harness === tool && r.item === part.name && (r.outcome === 'failed' || r.outcome === 'held'));
        failedParts.push({ part, why: failRes?.message ?? toolStopped ?? `${part.name} didn’t land in ${where}.` });
      }
    }

    // Restore prior Library flags for any item that failed to land in this tool without introducing extra `except` drift.
    if (failedParts.length) {
      for (const kind of sourceKinds()) {
        const mineFailed = failedParts.filter(f => f.part.kind === kind.kind.kind);
        if (!mineFailed.length) continue;
        try {
          const { library: curLib } = await kind.kind.open(ctx);
          const beforeKindItems = toolBeforeByKind.get(kind.kind.kind);
          const revertClicks: Change[] = [];
          for (const { part } of mineFailed) {
            const item = curLib.items[part.key];
            if (!item || item.deleted || item.source !== baseEntry.id) continue;
            const hadBefore = beforeKindItems?.[part.key];
            const existedEarlier = !!(hadBefore && !hadBefore.deleted && (preKeys.get(part.kind)?.has(part.key) || landedAnyTool.has(aloneId(part.kind, part.key))));
            if (existedEarlier && hadBefore) {
              revertClicks.push({ key: part.key, on: hadBefore.on, except: [...hadBefore.except], forPlugin: baseEntry.id, writeIn: tool });
            } else {
              revertClicks.push({ key: part.key, on: false, except: [...harnessIds], unplaced: true, forPlugin: baseEntry.id, writeIn: tool });
            }
          }
          if (revertClicks.length) {
            await kind.apply(ctx, tools, revertClicks, { only: new Set(revertClicks.map(c => c.key)), writeIn: tool });
          }
        } catch {
          // Preserve partial successes & Undo even if revert encounters an unexpected store error.
        }
      }
    }

    if (landed.length) {
      anyLanded = true;
      landedByTool.set(tool, landed);
      const states: ItemState[] = [];
      for (const part of landed) {
        const wasBefore = toolBeforeByKind.get(part.kind)?.[part.key];
        const preExisted = preKeys.get(part.kind)?.has(part.key) ?? false;
        const hadEarlier = !!wasBefore && !wasBefore.deleted && (preExisted || backOpsForward.some(prevOp => prevOp.items?.some(s => s.kind === part.kind && s.key === part.key)));
        const placed = takesPlugins(tool) ? { placedIn: tool } : {};
        if (hadEarlier && wasBefore) {
          states.push({ kind: part.kind, key: part.key, on: wasBefore.on, except: [...wasBefore.except], ...(wasBefore.unplaced ? { unplaced: true as const } : {}), ...placed });
        } else {
          states.push({ kind: part.kind, key: part.key, on: false, except: [...harnessIds], unplaced: true, ...placed });
        }
      }
      backOpsForward.push({
        source: op.source, marketName: op.marketName, plugin: op.plugin, tool,
        action: 'items-back', items: states, tools: [tool], alone: true, writeIn: tool,
      });
    }

    const note = batchSkipNote(tool, plan, onlySkill);
    const disabledNote = disabledLanded.length
      ? `${andList(disabledLanded.map(p => p.name))} ${disabledLanded.length === 1 ? 'was' : 'were'} placed, kept off by ${where}’s own settings`
      : undefined;
    const reloads = reloadsIn(toolResults, tool);
    // A tool newly reading another tool’s managed copy has no local write to supply its reload advice.
    if (onlySkill && activeLanded.length && !reloads.length) reloads.push({ tool, kind: 'skill', key: activeLanded[0]!.key, on: true });
    const settingsNotes = toolResults.flatMap(({ result }) => result.results.flatMap(each => (each.harness === tool && each.settingsChanged ? [each.settingsChanged] : [])));
    const allNotes = [...settingsNotes, ...(disabledNote ? [disabledNote] : []), ...(note ? [note] : [])];
    if (failedParts.length) {
      const failText = [...new Set(failedParts.map(f => `${f.part.name}: ${f.why}`))].join(' ');
      const lead = landed.length ? `Put ${kindsSaid(landed.map(p => p.kind), true)} in ${where}; ${failedParts.length} failed: ` : '';
      done.push({
        ...op, tool,
        report: { tool, outcome: 'failed', message: `${lead}${failText}`, runs: [], changed: landed.length > 0, ...(allNotes.length ? { notes: allNotes } : {}), ...(reloads.length ? { reloads } : {}) },
      });
    } else if (!landed.length && !plan.already.length) {
      const msg = note ? `${note}.` : `No compatible individual items of ${baseEntry.plugin} can be placed in ${where}.`;
      done.push({ ...op, tool, report: { tool, outcome: 'held', message: msg, runs: [], changed: false, ...(allNotes.length ? { notes: allNotes } : {}) } });
    } else {
      const totalActive = activeLanded.length + plan.already.length;
      const tail = [disabledNote, note].filter(Boolean).join('. ');
      let msg: string;
      if (totalActive > 0) {
        const kinds = [...activeLanded, ...plan.already].map(p => p.kind);
        msg = `${kindsSaid(kinds, true)} ${totalActive === 1 ? 'is' : 'are'} on in ${where}.${tail ? ` ${tail}.` : ''}`;
      } else {
        msg = `Placed ${kindsSaid(disabledLanded.map(p => p.kind), true)} in ${where} (kept off by ${where}’s own settings).${note ? ` ${note}.` : ''}`;
      }
      done.push({
        ...op, tool,
        report: { tool, outcome: onlySkill && disabledLanded.length ? 'held' : 'installed', message: msg, runs: [], changed: landed.length > 0, ...(allNotes.length ? { notes: allNotes } : {}), ...(reloads.length ? { reloads } : {}) },
      });
    }
    if (toolStopped && !stoppedMsg) stoppedMsg = toolStopped;
  }

  // Record every (itemTool, kind:key) newly excluded solely because `!item.on` during batch placement (fresh OR previously Off),
  // so turning the whole plugin On later (master switch / Sync to all / bulk Turn on) automatically lets Pi/OpenCode/Antigravity back in.
  if (anyLanded && newlyKeptOut.size) {
    const nextKept: Partial<Record<HarnessId, string[]>> = { ...committedEntry.keptOut };
    let addedAny = false;
    for (const [itemTool, ids] of newlyKeptOut) {
      const landedIds = [...ids].filter(id => landedAnyTool.has(id));
      if (!landedIds.length) continue;
      nextKept[itemTool] = [...new Set([...(nextKept[itemTool] ?? []), ...landedIds])];
      addedAny = true;
    }
    if (addedAny) committedEntry = { ...committedEntry, keptOut: nextKept };
  }

  // Immediately drop any freshly created Library item that landed in ZERO target tools so partial failures leave no orphans.
  const orphanFresh = [...allTouchedFresh].filter(id => !landedAnyTool.has(id));
  if (orphanFresh.length) {
    const cleanCtx: ShareContext = { ...context, extraPlugin: committedEntry, kept: undefined };
    for (const kind of sourceKinds()) {
      const keys = orphanFresh.filter(id => id.startsWith(`${kind.kind.kind}:`)).map(id => id.slice(kind.kind.kind.length + 1));
      if (!keys.length) continue;
      await dropFreshItems(kind.kind, cleanCtx, tools, keys, (item, look) => {
        if (!item || item.source !== baseEntry.id || item.on || !item.unplaced || preKeys.get(kind.kind.kind)?.has(item.key)) return 'preserve';
        if (Object.keys(item.applied).length > 0 || Object.keys(item.throughShared ?? {}).length > 0) return 'preserve';
        const attempted = targets.filter(t => plans.get(t)?.eligible.some(p => p.kind === kind.kind.kind && p.key === item.key));
        if (attempted.some(t => copiesOf(look, item)[t]?.is === 'present')) return 'preserve';
        return 'remove';
      });
    }
  }

  // Reverse per-tool Undo ops so Undo unwinds target tools in exact reverse execution order.
  const backOps = [...backOpsForward].reverse();

  // Snapshot FreshItem candidates AFTER all target tools finished so `applied` and `historyIds` capture every tool written.
  const openedAfter = await openLibraries(context);
  const afterLinked = linkedIn(openedAfter, baseEntry.id);
  const postHistory = anyLanded ? await readUndoHistory(context) : undefined;
  const created: FreshItem[] = postHistory && 'events' in postHistory ? afterLinked.flatMap(({ kind, item }) => {
    const id = aloneId(kind, item.key);
    const beforeKind = preKeys.get(kind), afterKind = openedAfter.find(each => each.kind === kind);
    const makeHistory = madeByKey.get(id);
    if (!beforeKind || beforeKind.has(item.key) || afterKind?.problem || !makeHistory || !landedAnyTool.has(id)) return [];
    const matchingOps = backOps.filter(b => b.items?.some(s => s.kind === kind && s.key === item.key));
    const finalState = matchingOps.at(-1)?.items?.find(s => s.kind === kind && s.key === item.key);
    if (!finalState || finalState.entry || finalState.on || !finalState.unplaced) return [];
    const kindDef = sourceKinds().find(each => each.kind.kind === kind)!;
    const historyIds = historyIdsFor(postHistory.events, kindDef, item.key);
    if (!historyIds.includes(makeHistory)) return [];
    const emitted = allWrittenOwn.get(id);
    const writtenOwn: Partial<Record<HarnessId, string>> = {};
    if (emitted) {
      for (const [t, hash] of Object.entries(emitted)) {
        const harness = t as HarnessId;
        if (item.own[harness] !== undefined && item.own[harness] !== hash) return [];
        if (item.applied[harness] !== undefined && item.own[harness] === undefined) writtenOwn[harness] = hash;
      }
    }
    return [snapshotFresh(kind, baseEntry.id, item, historyIds, writtenOwn)];
  }) : [];

  return {
    ...ran(done, results),
    ...(stoppedMsg ? { stopped: stoppedMsg } : {}),
    ...(anyLanded ? { entry: committedEntry } : {}),
    backOps,
    created,
    anyLanded,
  };
}

/**
 * Batch standalone removal (`remove-items`) for one or more native plugin tools in a single turn:
 * removes only active plugin-owned standalone (`alone`) items in the requested tools (matching UI parity on tool-disabled
 * `switchedOff` items), reverts Library `on`/`except` for any item whose removal failed so no pending removal survives
 * outside Undo, preserves personal copies and other tools, and returns reverse-ordered Undo ops.
 */
export async function removeBatchAlone(
  context: ShareContext,
  tools: HarnessId[],
  entry: PluginEntry,
  targets: HarnessId[],
  op: Op,
): Promise<Ran & { backOps: PluginOp[]; anyRemoved: boolean }> {
  const ctx: ShareContext = { ...context, extraPlugin: entry, kept: undefined };
  const looksBefore = await lookAtKinds(ctx, tools);
  const results: Passed[] = [];
  const passed = (kind: ItemKind, result: PassResult) => { results.push({ kind, result }); return !result.stopped; };
  const backOpsForward: PluginOp[] = [];
  const done: PluginDone[] = [];
  let anyRemoved = false;
  let stoppedMsg: string | undefined;

  for (const tool of targets) {
    if (stoppedMsg) break;
    const where = toolNames[tool];
    const marked = entry.alone?.[tool] ?? [];
    const activeByKind = new Map<ItemKind, LibraryItem[]>();
    const unseenErrors: string[] = [];

    for (const kind of sourceKinds()) {
      const kindLook = looksBefore.find(each => each.kind.kind.kind === kind.kind.kind);
      const keys = marked.flatMap(id => (id.startsWith(`${kind.kind.kind}:`) ? [id.slice(kind.kind.kind.length + 1)] : []));
      if (!keys.length) continue;
      if (!kindLook || kindLook.problem) {
        unseenErrors.push(kindLook?.problem ?? `${where}’s ${partWords[kind.kind.kind][1]} couldn’t be read.`);
        continue;
      }
      const { library } = await kind.kind.open(ctx);
      const active: LibraryItem[] = [];
      for (const key of keys) {
        const item = library.items[key];
        if (!item || item.deleted || item.source !== entry.id) continue;
        const unseenWhy = unseenIn(kindLook.look.disk, tool, key);
        if (unseenWhy) { unseenErrors.push(`${item.name}: ${unseenWhy}`); continue; }
        // Match plugin page active-item count: require an applied copy owned by Central Knot and skip items kept off by tool settings (`switchedOff`).
        if (kindLook.look.disk.switchedOff?.get(key)?.includes(tool)) continue;
        if (item.on && wantedIn(item, tool) && item.applied[tool] !== undefined) active.push(item);
      }
      if (active.length) activeByKind.set(kind.kind.kind, active);
    }

    const totalActive = [...activeByKind.values()].reduce((sum, list) => sum + list.length, 0);
    if (!totalActive) {
      if (unseenErrors.length) {
        done.push({ ...op, tool, report: { tool, outcome: 'failed', message: unseenErrors.join(' '), runs: [], changed: false } });
      } else {
        done.push({ ...op, tool, report: { tool, outcome: 'uninstalled', message: `No standalone items of ${entry.plugin} are in ${where}.`, runs: [], changed: false } });
      }
      continue;
    }

    const toolResults: Passed[] = [];
    const beforeStates: ItemState[] = [];
    const stoppedKinds = new Set<ItemKind>();
    let toolStopped: string | undefined;

    for (const kind of sourceKinds()) {
      const active = activeByKind.get(kind.kind.kind);
      if (!active?.length) continue;
      if (toolStopped) {
        stoppedKinds.add(kind.kind.kind);
        for (const item of active) beforeStates.push({ kind: kind.kind.kind, key: item.key, on: item.on, except: [...item.except] });
        continue;
      }
      const holders = kind.kind.harnesses(harnessIds);
      const clicks: Change[] = [];
      for (const item of active) {
        beforeStates.push({ kind: kind.kind.kind, key: item.key, on: item.on, except: [...item.except] });
        const elsewhere = holders.some(other => other !== tool && wantedIn(item, other)
          && (item.applied[other] !== undefined || !takesPlugins(other) || aloneIn(entry.alone, kind.kind.kind, item.key).includes(other)));
        clicks.push({
          key: item.key,
          on: elsewhere,
          except: [...new Set([...item.except, tool])],
          forPlugin: entry.id,
          putOnly: true,
          writeIn: tool,
        });
      }
      try {
        const res = await kind.apply(ctx, tools, clicks, { only: new Set(active.map(item => item.key)), writeIn: tool });
        toolResults.push({ kind: kind.kind.kind, result: res });
        if (!passed(kind.kind.kind, res)) {
          toolStopped = res.stopped;
          stoppedKinds.add(kind.kind.kind);
        }
      } catch (error) {
        toolStopped = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`;
        stoppedKinds.add(kind.kind.kind);
      }
    }

    // Verify per-item removal on disk and immediately restore Library flags for any failed/stopped item so no pending removal survives outside Undo.
    let verifyLooks: KindLooks = [];
    try { verifyLooks = await lookAtKinds(ctx, tools); }
    catch (error) { toolStopped ??= `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`; }
    const removedKinds: ItemKind[] = [];
    const confirmedStates: ItemState[] = [];
    const failedStates: ItemState[] = [];
    const failedMsgs: string[] = [...unseenErrors];

    for (const st of beforeStates) {
      const look = verifyLooks.find(each => each.kind.kind.kind === st.kind)?.look;
      const item = look?.library.items[st.key];
      const failRes = toolResults.filter(r => r.kind === st.kind).flatMap(r => r.result.results)
        .find(r => r.harness === tool && r.outcome === 'failed' && item && r.item === item.name);
      const stillThere = !!look && !!item && !item.deleted && (item.applied[tool] !== undefined || (wantedIn(item, tool) && copiesOf(look, item)[tool]?.is === 'present'));
      if (stoppedKinds.has(st.kind) || failRes || stillThere) {
        failedStates.push(st);
        failedMsgs.push(failRes ? `${failRes.item}: ${failRes.message}` : stoppedKinds.has(st.kind) && toolStopped ? toolStopped : `${item?.name ?? st.key}: couldn’t be taken out of ${where}.`);
      } else {
        removedKinds.push(st.kind);
        confirmedStates.push(st);
      }
    }

    // Revert mutated `on`/`except` on any item whose removal failed so a future sync never finishes an un-undone removal after folder unlock.
    if (failedStates.length) {
      for (const kind of sourceKinds()) {
        const mineFailed = failedStates.filter(st => st.kind === kind.kind.kind);
        if (!mineFailed.length) continue;
        const { library, problem } = await kind.kind.open(ctx, true);
        if (problem) continue;
        let touched = false;
        for (const st of mineFailed) {
          const item = library.items[st.key];
          if (!item || item.deleted || item.source !== entry.id) continue;
          if (item.on !== st.on || !sameTools(item.except, st.except)) {
            item.on = st.on;
            item.except = [...st.except];
            touched = true;
          }
        }
        if (touched) await kind.kind.save(ctx.home, library);
      }
    }

    if (confirmedStates.length) {
      anyRemoved = true;
      backOpsForward.push({
        source: op.source, marketName: op.marketName, plugin: op.plugin, tool,
        action: 'items-back', items: confirmedStates, tools: [tool], writeIn: tool,
      });
    }

    const reloads = reloadsIn(toolResults, tool);
    const settingsNotes = toolResults.flatMap(({ result }) => result.results.flatMap(each => (each.harness === tool && each.settingsChanged ? [each.settingsChanged] : [])));
    if (failedMsgs.length) {
      const uniqueFails = [...new Set(failedMsgs)];
      const lead = removedKinds.length ? `Took ${kindsSaid(removedKinds, true)} out of ${where}; ` : '';
      done.push({
        ...op, tool,
        report: { tool, outcome: 'failed', message: `${lead}${uniqueFails.join(' ')}`, runs: [], changed: removedKinds.length > 0, ...(settingsNotes.length ? { notes: settingsNotes } : {}), ...(reloads.length ? { reloads } : {}) },
      });
    } else {
      done.push({
        ...op, tool,
        report: { tool, outcome: 'uninstalled', message: `${kindsSaid(removedKinds, true)} ${removedKinds.length === 1 ? 'was' : 'were'} taken out of ${where}.`, runs: [], changed: removedKinds.length > 0, ...(settingsNotes.length ? { notes: settingsNotes } : {}), ...(reloads.length ? { reloads } : {}) },
      });
    }
    if (toolStopped && !stoppedMsg) stoppedMsg = toolStopped;
  }

  return {
    ...ran(done, results),
    ...(stoppedMsg ? { stopped: stoppedMsg } : {}),
    backOps: [...backOpsForward].reverse(),
    anyRemoved,
  };
}

// ---------- The page ----------

/** Each kind's look at the home (librarypass.ts lookFor), made once for a whole Plugins view and read by every plugin's itemsView, preserving any open `problem`. */
export const lookAtKinds = (context: ShareContext, tools: readonly HarnessId[]) =>
  Promise.all(sourceKinds().map(async kind => {
    const { look, problem } = await lookFor(kind.kind, context, tools);
    return { kind, look, ...(problem ? { problem } : {}) };
  }));
export type KindLooks = Awaited<ReturnType<typeof lookAtKinds>>;

/**
 * What the Plugins page shows of a plugin's items (types.ts PluginItemsView), from the same table the pass carries out: each
 * item linked to it, with its state where it isn't plain (Off; an update ready; removed by the plugin's update); each name it
 * has that is not brought in, with why, and each of his under each tool's box (`yours`); how many are there in each tool, as
 * its look reads them; whether Update has something to do (`ready`), and whether the automatic check has (`due`: Update's but
 * the version he took an item back from, which only a click brings: library.ts TAKEN BACK). `reads`: none where the plugin can't
 * be read now (`problem` says why); then only its linked items are listed. `looks`: the home as lookAtKinds read it.
 */
export async function itemsView(tools: readonly HarnessId[], looks: KindLooks, entry: PluginEntry, reads: SourceRead<unknown>[] | undefined, problem?: string): Promise<PluginItemsView> {
  const lines: PluginItemLine[] = [], linked = linkedIn(looks.map(({ kind, look }) => ({ kind: kind.kind.kind, library: look.library })), entry.id);
  // The tools whose own settings switch an item off (librarypass.ts Disk.switchedOff: Pi's list, say), which don't load it.
  const switchedOff = (kind: ItemKind, key: string) => looks.find(each => each.kind.kind.kind === kind)!.look.disk.switchedOff?.get(key) ?? [];
  let ready = false, due = false;
  for (const { kind, look } of looks) {
    const canCreate = allowsNewItems(entry, tools, kind.kind.kind);
    const items = look.library.items, read = reads?.find(each => each.kind === kind.kind.kind), copies = (item: LibraryItem) => copiesOf(look, item);
    const answers = read ? sourceAnswers(items, read, read.recorded, { copies }) : new Map();
    // Update's click, as runItems reads it (`update`), also brings back the version he took an item back from (library.ts TAKEN BACK).
    const clicked = read ? sourceAnswers(items, { ...read, plugin: { ...read.plugin!, update: true } }, read.recorded, { copies }) : new Map();
    for (const [key, background] of answers) {
      const item = items[key], there = read!.names.get(key), name = there && 'name' in there ? there.name : item?.name ?? key;
      const answer = background === 'nothing' && clicked.get(key) === 'update' ? 'update' : background;
      if (answer === 'update' || answer === 'drop' || (answer === 'make' && canCreate)) ready = true;
      if (background === 'update' || background === 'drop' || (background === 'make' && canCreate)) due = true;
      const line = lineOf(kind, key, name, item, answer, there && 'unreadable' in there ? there.unreadable : undefined, canCreate);
      if (item?.source === entry.id && takenBack(item, read!.link)) line.restored = true;
      if (background === 'let-go') line.localEdit = true;
      const offTools = item && (line.state === 'linked' || line.state === 'update') ? switchedOff(kind.kind.kind, key) : [];
      if (offTools.length) line.switchedOff = offTools;
      lines.push(line);
    }
    for (const item of Object.values(items)) {
      if (answers.has(item.key) || item.deleted) continue;
      if (item.source === entry.id) {
        const line = lineOf(kind, item.key, item.name, item, 'nothing');
        const offTools = switchedOff(kind.kind.kind, item.key);
        if (offTools.length) line.switchedOff = offTools;
        lines.push(line);
      } else if (read?.whole && !item.on && !item.source && fromLinkSinceTakeIn(item, read.link)) lines.push({ kind: kind.kind.kind, key: item.key, name: item.name, state: 'removed', ...(item.stagedByPutOnly ? { stagedByPutOnly: true as const } : {}) });
    }
  }
  // Where a plugin that is On is wanted and none of its items is on: why (outsIn; the page looked at each tool's own copies).
  // Not where a name new to it comes in at its install (a tick, or the automatic updates for a tool new here), nor for a plugin
  // not read now (its problem is said instead).
  // His names (a clash, or the same content: `alike`), each with his item. What is on in each tool: onThere, his of the same
  // content counted where the plugin is wanted.
  const look = (kind: ItemKind) => looks.find(each => each.kind.kind.kind === kind)!.look;
  const his = lines.filter(line => line.state === 'alike' || line.why === YOURS).map(line => ({ line, item: look(line.kind).library.items[line.key]! }));
  const alike = his.filter(({ line }) => line.state === 'alike').map(({ line, item }) => ({ kind: line.kind, item })), wanted = itemTools(tools).filter(tool => entry.on && !entry.except.includes(tool));
  // Each item by onThere's own rule, so the count and its names are one answer (onNames): his marked, and of the plugin's those the
  // tool's own settings switch off marked kept out; `keptOut` is how many are so marked, so it is counted among those on alone.
  const onNames = Object.fromEntries(itemTools(tools).map(tool => [tool, [...linked.map(each => ({ ...each, yours: false })), ...(wanted.includes(tool) ? alike.map(each => ({ ...each, yours: true })) : [])]
    .filter(each => onThere(looks, [each], tool) > 0)
    .map(({ kind, item, yours }): NonNullable<PluginItemsView['onNames'][HarnessId]>[number] => ({ name: item.name, ...(yours ? { yours: true as const } : switchedOff(kind, item.key).includes(tool) ? { keptOut: true as const } : {}) }))]));
  const on = Object.fromEntries(Object.entries(onNames).map(([tool, named]) => [tool, named.length]));
  const keptOut = Object.fromEntries(Object.entries(onNames).map(([tool, named]) => [tool, named.filter(each => each.keptOut).length]).filter(([, out]) => out));
  const ownIn = (tool: HarnessId) => (item: LibraryItem, kind: ItemKind) => !!look(kind).disk.byKey.get(item.key)?.[tool] && item.applied[tool] === undefined;
  const toolOuts = new Map(wanted.map(tool => [tool, outsIn(tool, lines, linked, ownIn(tool), heldByShared(looks, tool))]));
  // Structured own/shared clashes worked out before names are grouped by notInWhy (never stored); also project direct local-copy clashes for owned standalone native items.
  const nativeOwnClashes: PluginItemClash[] = linked.flatMap(({ kind, item }) => (!item.on ? [] : aloneIn(entry.alone, kind, item.key)
    .filter(tool => takesPlugins(tool) && tools.includes(tool) && item.except.includes(tool) && ownIn(tool)(item, kind) && !heldByShared(looks, tool)(item, kind))
    .map(tool => ({ tool, kind, key: item.key, name: item.name, clash: 'own' as const }))));
  const clashes: PluginItemClash[] = [...wanted.flatMap(tool => (toolOuts.get(tool) ?? [])
    .flatMap(({ key, name, kind, out }): PluginItemClash[] => (out === 'own' || out === 'shared' ? [{ tool, kind, key, name, clash: out }] : []))), ...nativeOwnClashes];
  // A name of his is said apart, under each tool's box (`yours`, below), so not among these.
  const away = reads && !lines.some(line => line.state === 'new' && line.canCreate) ? wanted.filter(tool => !on[tool]).flatMap(tool => {
    const why = (toolOuts.get(tool) ?? []).filter(({ out }) => out !== 'yours');
    const tickHelps = why.some(({ out }) => out === 'kept' || out === 'off' || out === 'deleted');
    const plain = why.filter(({ out }) => out !== 'own' && out !== 'shared');
    const nonClash = plain.length ? notInWhy(tool, entry.plugin, plain) : [];
    return !why.length && lines.length ? [] : [[tool, { reasons: notInWhy(tool, entry.plugin, why), tickHelps, ...(plain.length < why.length ? { nonClash } : {}) }] as const];
  }) : [];
  // Each name of his of a kind the tool holds (presence.ts holds) under each tool's box the plugin is wanted in, whatever else is
  // so: the same as his, or Use the plugin's but where its take can't land there (librarypass.ts takeHeld: his through the shared folder, say).
  // `hasCopy` records whether that tool holds a local copy of his item on disk in this same look.
  const yours: Partial<Record<HarnessId, YourName[]>> = {};
  for (const tool of wanted) {
    const there = his.filter(({ line }) => holds(tool, line.kind));
    if (there.length) yours[tool] = await Promise.all(there.map(async ({ line: { kind, key, name, state }, item }): Promise<YourName> => {
      const plugins = reads?.find(each => each.kind === kind)?.names.get(key), held = plugins && 'content' in plugins ? await takeHeld(look(kind), item, tool, plugins.content) : undefined;
      const hasCopy = !!look(kind).disk.byKey.get(key)?.[tool];
      return { kind, key, name, ...(hasCopy ? { hasCopy: true as const } : {}), ...(state === 'alike' ? { same: true as const } : held ? { held: { why: held.why, ...(held.throughShared ? { shared: true as const } : {}) } } : {}) };
    }));
  }
  const offered = lines.filter(line => line.state === 'new');
  const of = Object.fromEntries(itemTools(tools).map(tool => [tool, [...linked, ...his.map(({ line }) => line), ...offered].filter(({ kind }) => holds(tool, kind)).length]));
  const revision = ready && reads ? revisionOf(reads, tools, entry, linked) : undefined;
  return { ...(revision ? { revision } : {}), lines, on, onNames, of, ...(Object.keys(keptOut).length ? { keptOut } : {}), ...(ready ? { ready: true as const } : {}), ...(due ? { due: true as const } : {}), ...(problem ? { problem } : {}),
    ...(away.length ? { notIn: Object.fromEntries(away) } : {}), ...(clashes.length ? { clashes } : {}), ...(Object.keys(yours).length ? { yours } : {}) };
}

/** A name not brought in, as its line says why: his own item of that name, another source's, or his of the same content (a run's report). */
const YOURS = 'you keep your own', ANOTHER = 'another source has it', SAME = 'the same as yours, so yours stays.';
/** One name's line in "Its items", from the table's answer for it (library.ts SourceAnswer); `canCreate` records whether Update can add a `make` item to the Library. */
function lineOf(kind: SourceKind, key: string, name: string, item: LibraryItem | undefined, answer: string, unreadable?: string, canCreate = false): PluginItemLine {
  const base = { kind: kind.kind.kind, key, name };
  if (unreadable) return { ...base, state: 'not-brought', why: unreadable };
  if (answer === 'make') return { ...base, state: 'new', ...(canCreate ? { canCreate: true as const } : {}) };
  if (answer === 'deleted') return { ...base, state: 'deleted' };
  if (answer === 'differs' || answer === 'another') return { ...base, state: 'not-brought', why: answer === 'another' ? ANOTHER : YOURS };
  if (answer === 'alike') return { ...base, state: 'alike' };
  return { ...base, state: answer === 'update' ? 'update' : answer === 'drop' ? 'going' : 'linked', on: !!item?.on, except: item?.except ?? [], ...(item?.stagedByPutOnly ? { stagedByPutOnly: true as const } : {}) };
}
