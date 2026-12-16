// The pass: the library's model (library.ts) carried out on real files, the same for every kind of item. A kind (skills.ts,
// servers.ts, agents.ts) implements `Kind`, below, for the pass: where a harness keeps it, how a copy is read, written and
// removed in that harness's format, a harness's own part, and its record and store; its clicks, its page's view and any action
// of its own (skills' Clear the switch and Take over) are in its own module, whose header names
// them. Everything here is the same for every kind:
//
//   lookAt         each managed harness's copies, read once through the kind (Disk); a copy that can't be read for sure is
//                  unseen, never missing; and while plugin-parts.json is there, every copy of a part's name (partsmigrate.ts
//                  hideParts)
//   deletionsTold  a deleted item that History has no standing entry for gets one, so it has its Restore for History's days
//   letGo          each item linked to a plugin that was changed here is let go (library.ts A PLUGIN, through
//                  fromSourceStep), so a plugin's click on it below no longer takes it
//   pull, source   what Pull brings, and what a source holds (library.ts A SOURCE, through fromSourceStep), recorded on
//                  the items before any click
//   click          what the person asked (On, Off, a harness kept out, a version made current, Delete, Restore, a found item
//                  taken in by Add, a plugin's take undone: untake), recorded on the item
//   takeInByRule   in main.ts's pass of the whole home only (PassOptions background), with the home's Synchronize everything
//                  on: each found item the take-in table lets it take (library.ts takeInAnswer, through foundKey), taken in as
//                  Add takes it (takeIn); History's entry is an Add's, and the pass's one notice says what it took in
//   guardFolders   on the items as the clicks left them: a harness managed again (library.ts managedAgain, for every item at
//                  once), a folder moved, made again or gone
//   syncItem       the library's plan for the item (copiesOf, plan), carried out by carryOut: History first (logItem), then
//                  versions and the record, then each harness's copy (writeCopy, removeCopy, giveBackCopy, through the kind);
//                  on a refused give-back, the `remove` path releases `applied` and saves at once so the harness keeps the copy
//                  it has (the fallback give-back loop after carryOut does not release); a write or removal held is then taken
//                  out of what History was told (untell); a harness's own settings that follow its copy (Kind.follow: Pi's
//                  skills list) are kept in step, and what that changed is added to what was told
//   keepFolders    the folder identities the next pass compares with
//
// Also here: the page's look (lookFor: the same reading, guards applied in memory, nothing saved; or the read a pass just before
// left standing, KeptReads), so a mark says what a pass will do, and what a found row is told of taking it in (foundFacts: the take-in table's answers, and
// where its copies differ, what each choice writes); History entries' actions (restoreAll; restore for one),
// decided on the copies as this look reads them now (itemsNow), each always one of the clicks above; and for the tool choice (toolchoice.ts), folders let go (forgetFolders) and what managing
// a tool would do there, counted from the same look with it added (joinCounts). What the Library shows, and how the Git
// repo reads it, stay with the kind (agents.ts agentsView and agentsForRepo, skills.ts skillsView and skillsForRepo, servers.ts
// serversView and serversForRepo). History's sentences and actions for the library's entries are historyactions.ts's.
//
// One member exists for a kind whose copies are entries in one shared file (MCP servers), and a kind of folders (skills,
// agents) leaves it out: Kind.folderSeen answers the guard's look in place of its `stat` of a directory: a missing file is away
// (its entries are written afresh once the settle window has passed, never read as deletions), one that is there keeps one
// fixed identity (every save replaces the file, so an inode says nothing), one that can't be looked at is no answer (as a
// folder's: guardFolders), and a file the pass itself made is noted as there at its end.
//
// Words: a `Kind` is what one kind implements (below); its `Disk` is what it read of the managed harnesses now; a `Look` is
// one pass's or one page's reading (the Disk with the record, the folders and the settle clock); a `Shelf` (library.ts)
// stores a version's content and saves the record; `Hands` (library.ts) is what carryOut is given to act with, which
// syncItem builds from the Kind. A click (types.ts Change) is what a person asked of one item (On, kept out, a version, Delete). A copy
// that can't be seen for sure is `unseen` (Disk.unseen says why); a `held` copy is one nothing of Central Knot's goes to
// (Disk.held, and a folder that can't be written: Disk.locked). A pass answers with a types.ts PassResult; a result in it
// with `outcome: 'held'` (types.ts DestinationResult, the app's word for an action not done this time) is not a held copy.
//
// Where the library meets the app's types: a click comes as a types.ts Change (a row's, or a History entry's action); a kind's
// page view is a types.ts LibraryView, which the pages read through itemrow.ts kindSource.
//
// To put another kind on the library, every place it is wired in (this is the one list; librarypages.ts points here, and the
// compiler names a member `Kind` lacks):
// - the contract: its name in library.ts ItemKind, and one object implementing `Kind`, like agents.ts agentKind (a kind with
//   no part of its own per tool has `ownOf` answer undefined and `keepOwn` false; a plugin's parts from before the library
//   become its items by partsmigrate.ts, which reads every kind sources.ts sourceKinds names);
// - its callers: runPass for its passes (the app's clicks), restore for History's actions, lookFor for its
//   page's view, and forgetFolders and joinCounts from toolchoice.ts;
// - its view: a types.ts LibraryView (as agents.ts agentsView gives), kept in types.ts HomeView under the page's name for the
//   kind (app.ts PageKind), and read there by itemrow.ts kindSource and the page's bands and notices (matrix.ts listView),
//   with no edit of their own;
// - its page: its words in libraryrow.ts libraryWords (agents.ts takes its Kind's from there), and its entry in
//   librarypages.ts libraryPages (how Read gets a version, what its opened row shows of its own); matrix.ts then draws its
//   rows as library rows, with no edit;
// - the app's wiring: app.ts kindPages (how its clicks are sent; where its last result is kept, which lastResult reads),
//   main.ts (its passes, in the background and on a click through the `changes` sanitizer; its view; a History action
//   sent on by its key's prefix), preload.ts (the page's calls);
// - History's sentences and actions for its entries: historyactions.ts, in the kind's words (historypage.ts asks it);
// - to come from a source too: its entry in sources.ts's table (that module's header has the recipe), with `merge`.
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import {
  carryOut, fromLinkSinceTakeIn, itemKey, keepVersion, linkedSource, managedAgain, newItem, pendingChanges, plan, planAfter, setCurrent, sourceAnswers, takeInAnswer, versionAt, wantedIn,
} from './library.ts';
import { foundIn, type ItemNow } from './historyactions.ts';
import type { Copies, FoundCopy, FoundKey, HarnessCopy, ItemKind, LeftFound, LibraryItem, Plan, Origin, RuleUndoOrigin, Shelf, SourceSeen, TakenBy, Version } from './library.ts';
import { appendHistory, historyCutoff, readHistory, replaceHistory } from './history.ts';
import { errorCode, libraryGate } from './share.ts';
import { hideParts } from './partsmigrate.ts';
import type { ThroughWhichPlugin } from './plugins.ts';
import { pluginLink } from './sourcelink.ts';
import { destinationReloads, reloadStep } from './reload.ts';
import { pluginsRecordHold, recordedIds, type Recorded } from './sourcestore.ts';
import type { ShareContext } from './share.ts';
import type { Change, DestinationResult, HarnessId, HistoryEvent, ItemNotice, JoinCounts, JoinHeld, LibraryFacts, MergeDone, PassResult, SyncNotice, TakenInNotice } from './types.ts';
import { byToolOrder, notManagedHere, sameTools, toolName } from './words.ts';
import { harnessIds } from './harnesses.ts';

const now = () => new Date().toISOString();

// ---------- What a kind implements ----------

/** One harness's copy of an item as the kind read it: what the pass needs of it (a kind's own entry carries more). */
export interface Seen {
  tool: HarnessId;
  /** The item's name as this copy has it: a found item is taken in under it. */
  name: string;
  /** Its content's hash: the version it would be. */
  hash: string;
  /** When it was last changed (ms); absent where a copy has no time of its own (library.ts HarnessCopy). */
  at?: number;
  /** When its files alone were last changed (ms): every skill copy's (skillfiles.ts SkillCopy filesAt); absent for the other kinds. */
  filesAt?: number;
  /** Where this copy was read on disk (skills: `directory` and `skill.realDirectory`; agents and MCP servers: `file`). */
  directory?: string; file?: string; skill?: { realDirectory: string };
}

/** The managed harnesses' copies of one kind now, read once (Kind.read) for a pass, or for a look of the page. */
export interface Disk<Entry extends Seen> {
  /** Each item's copies, by key, then harness. */
  byKey: Map<string, Partial<Record<HarnessId, Entry>>>;
  /** Why a copy can't be seen for sure, by `harness:key` (`harness:*`: the whole folder): it is `unseen`, and nothing happens there. */
  unseen: Map<string, string>;
  /** Why a harness's folder can't be written now: no copy there can be written or removed (its copies are still read). */
  locked: Map<HarnessId, { why: string }>;
  /** What could not be read, in words for the page. */
  problems: string[];
  /** Native disk path for each path-bearing `problems` entry, keyed by the exact problem string. */
  problemPaths?: Map<string, string>;
  /** Native disk path for each whole-kind unread tool (`harness:*`), keyed by harness. */
  unreadPaths?: Map<HarnessId, string>;
  /**
   * Of the copies `unseen` names, those that hold a found key back (library.ts takeInAnswer: it waits, saying why), by
   * `harness:key`: a copy that may stand beside one that is away (skills: a reader's own while the shared folder is away).
   */
  holdsBack?: Map<string, string>;
  /**
   * Why a harness the item is wanted in is held (library.ts HarnessCopy), for the kind's own reasons: it can't be given a
   * copy (a name it can't store), or it has it another way (`anotherWay`: through a plugin, a tool that reads another's folder
   * while the item is in that one, a link or a folder Central Knot doesn't own). Undefined when it can be given it. Asked
   * also where the harness has a copy of its own: there only `anotherWay` counts (library.ts, the table's last row). `item` is
   * as this pass's clicks left it, so library.ts wantedIn says where else it is wanted and `applied` whether a copy elsewhere
   * is Central Knot's; what the other harnesses hold is this Disk's (byKey, unseen). A folder that can't be written is
   * `locked`, which the pass adds itself. Worked out at each look, never stored. `throughShared`: the other way is the shared
   * skills folder, at this folder there (library.ts THE SHARED FOLDER).
   */
  held(item: Wanted, harness: HarnessId): { why: string; anotherWay?: true; throughShared?: string } | undefined;
  /**
   * For a harness the item is wanted in, with no copy and no other way: whether it lost the item it had only
   * through the shared folder (LibraryItem throughShared): that folder's copy deleted (`copy`), or its link to it (`link`); or why
   * that can't be told now (unseen: library.ts THE SHARED FOLDER, while that folder can't be vouched for). A kind with no shared
   * folder leaves it out.
   */
  lostShared?(item: Wanted, harness: HarnessId): 'copy' | 'link' | { unseen: string } | undefined;
  /**
   * Why a harness won't load the item's current version, where that holds whether or not it has a copy (a skill's shape a tool
   * refuses): nothing of the item is written there, so a copy it has stays as it is and is `held`. A kind with no such reason
   * leaves it out.
   */
  refuses?(item: Wanted, harness: HarnessId): string | undefined;
  /**
   * Copies a harness has another way, read but never written or removed by Central Knot (a link in its folder, a copy in a
   * folder it doesn't own), by key, then harness: a found item can be taken in from one (foundCopies). A kind with none leaves
   * it out.
   */
  outside?: Map<string, Partial<Record<HarnessId, Entry>>>;
  /**
   * The harnesses whose own switch turns the item off there (skillswitch.ts, mcpswitch.ts), by key: where every found copy is
   * off, the rule leaves it found. A kind with no such switch (agents) leaves it out.
   */
  switchedOff?: Map<string, HarnessId[]>;
  /**
   * The plugin's part a harness has the item through (plugins.ts partsHolding), for a kind whose copy found beside it is one a
   * take-in takes over, to go at the next pass (takeIn): agents and MCP servers. Skills leave it out: a skill's copy beside its
   * plugin's stays the person's own, both ways.
   */
  viaPlugin?: ThroughWhichPlugin;
  /** Skills: a destination that would read a different, independently owned version instead. */
  differentCopy?(item: Wanted, harness: HarnessId): string | undefined;
  /** Skills: managed tools reading `harness`'s skills folder that would load `item` from there (skills.ts readers). */
  readers?(item: Wanted, harness: HarnessId): HarnessId[];
  /** Skills: every managed tool that reads `harness`'s skills folder, whatever it holds (skills.ts SkillDisk readsFrom). */
  folderReaders?(harness: HarnessId): HarnessId[];
}
/**
 * An item as Disk.held is told of it: its name, where it is wanted (library.ts wantedIn), what was applied where, and its
 * current version as this pass's clicks left it (none for a found item, which is asked about as taking it in would leave it),
 * each harness's own part where the record keeps one, and the source it is linked to (a plugin's item is held by plugins.ts
 * pluginHolds in the tools that take the plugin).
 */
export type Wanted = Pick<LibraryItem, 'key' | 'name' | 'on' | 'except' | 'deleted' | 'applied'>
  & Partial<Pick<LibraryItem, 'hash' | 'own' | 'source' | 'throughShared'>>;

/** One kind's part of the library as its record holds it: its items, and each harness's folder as a pass last saw it. */
export interface KindLibrary { items: Record<string, LibraryItem>; folders: Partial<Record<HarnessId, FolderSeen>> }
/** A harness's folder for a kind as a pass last saw it: where it is, and its identity on disk (`away`: it wasn't there). */
export type FolderSeen = { path: string } & ({ away: true } | { ino: number; birth: number });

/**
 * What a kind must implement to be carried by the library. `Content` is what a version holds (an agent's shared part);
 * `Entry` one harness's copy as read; `D` the reading of every harness, when the Library needs more of it than Disk.
 * Agents are the worked example (agents.ts agentKind).
 */
export interface Kind<Content, Entry extends Seen, D extends Disk<Entry> = Disk<Entry>> {
  kind: ItemKind;
  /** How a sentence names one item, one copy and a harness's folder of them: "agent", "file", "agents folder" (Pi's: "skills folder"). */
  words: { item: string; copy: string; folder(harness: HarnessId): string };
  /** History's entries about this kind are keyed `<historyPrefix><item key>` ("agent:reviewer"). */
  historyPrefix: string;
  /** Of the harnesses Central Knot manages, those that can hold this kind. */
  harnesses(tools: readonly HarnessId[]): HarnessId[];
  /** A harness's folder for this kind, which the pass guards (gone, moved, made again); with the kind and an item's key, it keys the settle clock. */
  folder(context: ShareContext, harness: HarnessId): string;
  /**
   * The guard's look at a harness's folder, in place of its `stat` of a directory (guardFolders): for a kind whose copies share
   * one file (MCP servers' settings file), the file away when it is missing, else one fixed identity, so a file rewritten by a
   * save is never a folder made again; undefined when it can't be looked at (sharedFileAt). Asked again at the end of a pass for
   * a file noted away (runPass), since the pass may have made it. A kind of folders leaves it out.
   */
  folderSeen?(context: ShareContext, harness: HarnessId): Promise<FolderSeen | undefined>;
  /**
   * Its record: opened (an older one migrated; `persist`: the caller may write it; nothing recorded yet: an empty one) and
   * saved. A `problem` stops every write.
   */
  open(context: ShareContext, persist?: boolean): Promise<{ library: KindLibrary; problem?: string }>;
  save(home: string, library: KindLibrary): Promise<void>;
  /** A version's content: stored under the item by its hash (storing it again changes nothing), read back, and hashed. */
  store(context: ShareContext, item: LibraryItem, hash: string, content: Content): Promise<void>;
  readVersion(context: ShareContext, key: string, hash: string): Promise<Content | undefined>;
  hashOf(content: Content): string;
  /** Finishes a write or removal a crash interrupted in a harness's folder, so a copy moved aside is never read as deleted. */
  recover(context: ShareContext, harness: HarnessId): Promise<void>;
  /**
   * Reads what each managed harness holds now. A copy that can't be read for sure is `unseen`, never left out. `library` is the
   * kind's record as opened, for a kind whose folder in a harness is another kind's too (agents in Pi's skills folder): there a
   * file is its copy only for a key the record holds (agentfiles.ts). The other kinds read without it.
   */
  read(context: ShareContext, managed: HarnessId[], library: KindLibrary): Promise<D>;
  /** A copy's content, as a version holds it. */
  contentOf(entry: Entry): Content;
  /**
   * A harness's own part (library.ts: the part of its copy a version doesn't hold): its text in a copy, and keeping that text
   * as the item's own part there (`own`), true when it differs from what was kept. The caller saves the record. A kind with
   * no own part answers undefined, and its keepOwn is never called (`async () => false`).
   */
  ownOf(entry: Entry): string | undefined;
  keepOwn(context: ShareContext, item: LibraryItem, harness: HarnessId, text: string): Promise<boolean>;
  /**
   * Writes a version into one harness in its format: over its copy (`here`, only while it is as read), every byte of its own
   * part kept; else as the copy the harness last had (its kept own part), or a new one. Answers why it could not be written,
   * if it couldn't (the next pass tries again), or what its result says besides (`said`: a skill in place of a link that led
   * nowhere). What it wrote is that harness's own part from then on: kept by the kind here (agents), or by the next pass's
   * keepOwn before anything there is removed (MCP servers).
   */
  write(context: ShareContext, item: LibraryItem, harness: HarnessId, here: Entry | undefined, content: Content)
    : Promise<{ stopped: string } | { said?: string; writtenOwn?: string } | undefined>;
  /**
   * Why a harness won't load this content, asked by writeCopy of the current version just before it writes it there (Disk.refuses
   * answered for the version the look read; an edit this same pass took in may be one the harness won't load). Not asked by
   * giveBackCopy, which puts back the harness's own copy as it was. A kind with no such reason leaves it out.
   */
  refusesToLoad?(context: ShareContext, item: LibraryItem, harness: HarnessId, content: Content): Promise<string | undefined>;
  /**
   * Removes one harness's copy, only while it is as read: `changed` when a save landed meanwhile; `held`, not now for the kind's
   * own reason, said as given (Claude Code's lock: servers.ts). Either way the next pass tries again.
   */
  remove(context: ShareContext, item: LibraryItem, here: Entry): Promise<'removed' | 'changed' | 'failed' | { held: string }>;
  /**
   * A harness's own settings kept in step with Central Knot's copy there (Pi's skills list: skillswitch.ts followCopy), after the
   * copy is put in where there was none (`placed`), or is gone (taken out, given way to another copy, or deleted by hand). Answers
   * what it changed, which the result, History and the notice say. A kind with no such settings leaves it out.
   */
  follow?(context: ShareContext, item: LibraryItem, harness: HarnessId, placed: boolean): Promise<Followed | undefined>;
  /**
   * After an Undo gives a harness's own copy back (giveBackCopy), dates it as that copy was when the click took it over (from its
   * stored version, `hash`, which keeps the times of the copy it was stored from), so which copy is the latest reads as it did
   * before the click (library.ts latestCopy). A kind whose copies have no time of their own leaves it out.
   */
  dated?(context: ShareContext, item: LibraryItem, harness: HarnessId, here: Seen | undefined, hash: string): Promise<void>;
  /**
   * A History entry's action as the click it is (as the page would send it), from the entry, the item now and what the
   * managed tools hold of it now (historyactions.ts ItemNow); undefined when it has nothing left to do.
   */
  historyAction(entry: HistoryEvent, item: LibraryItem | undefined, now: ItemNow, version?: string): { change: Change } | undefined;
  /**
   * Merge (library.ts MERGE), which a click on Merge on a source's line runs (merge.ts): the source's version (`theirs`)
   * merged into `yours` against `base`, part by part as library.ts mergeFiles says. Merged: the content, stored under the item
   * already (as `store` stores one), and nothing else of the merge's left behind; else the conflicting parts, or why it
   * couldn't run.
   */
  merge(context: ShareContext, item: LibraryItem, three: { base: Content; yours: Content; theirs: Content }): Promise<MergeResult<Content>>;
}
/** What Kind.merge answers. */
export type MergeResult<Content> = { merged: Content } | { conflicts: string[] } | { couldNot: string };

// ---------- What the harnesses hold ----------

/**
 * What one pass, or one look of the page, read once: the managed harnesses' copies, each folder as it is now (`foldersNow`,
 * filled by guardFolders) and (`settle`) the settle window's clock. Only a pass has that clock: the page's look reads the
 * window as passed and records nothing, so its marks say what the pass will do once the window has passed.
 */
export interface Look<Content, Entry extends Seen, D extends Disk<Entry> = Disk<Entry>> {
  kind: Kind<Content, Entry, D>; context: ShareContext; managed: HarnessId[]; library: KindLibrary; disk: D;
  foldersNow: KindLibrary['folders'];
  /** By item, the copies a harness managed again holds that give way to the library (cameBack): what the page says will be kept. */
  givingWay: Map<string, Plan['keep']>;
  /** How long a copy must stay missing before it counts as deleted by hand, the clock it is measured on, whether a copy is inside it now, and the absences already past it in this pass. */
  settle?: { clock: number; ms: number; settling: boolean; settled: Set<string> };
  /** Sources and plugins recorded now, with any plugins.json problem that holds plugin items (sourcestore.ts pluginsRecordHold). */
  recorded: Recorded;
}
type AnyLook = Look<unknown, Seen, Disk<Seen>>;

/**
 * Reads the managed harnesses once, with every copy of a plugin's part from before the library unseen while it waits to be moved
 * there (partsmigrate.ts hideParts), or takes a pass's read left standing (`kept`, which has those already). The guards come
 * after (guardFolders), once a pass's clicks are on its items.
 */
async function lookAt<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, managed: HarnessId[], library: KindLibrary, settle?: Look<C, E, D>['settle'], kept?: Disk<Seen>,
): Promise<Look<C, E, D>> {
  const [disk, recorded] = await Promise.all([kept ? Promise.resolve(kept as D) : kind.read(context, managed, library), recordedIds(context.home)]);
  if (!kept) await hideParts(context.home, kind.kind, managed, disk.unseen);
  return { kind, context, managed, library, disk, foldersNow: {}, givingWay: new Map(), settle, recorded };
}

/** Each kind's read that its pass left standing (runPass `untouched`), as read: what hideParts noted on it, not its guards (ShareContext kept). */
export type KeptReads = Map<ItemKind, { managed: readonly HarnessId[]; disk: Disk<Seen> }>;

/**
 * The page's look, and Push's (agents.ts agentsForRepo): the same reading a pass makes, with the guards applied to the items
 * in memory. Nothing is saved, and a harness managed again keeps no version yet: the pass does that.
 */
export async function lookFor<C, E extends Seen, D extends Disk<E>>(kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[]) {
  const { library, problem } = await kind.open(context);
  const live = Object.values(library.items).filter(item => !item.deleted);
  // A pass's read left for this look (KeptReads), taken once: no two looks share one Disk.
  const managed = kind.harnesses(tools), kept = context.kept?.get(kind.kind);
  context.kept?.delete(kind.kind);
  const look = await lookAt(kind, context, managed, library, undefined, kept?.managed.join() === managed.join() ? kept.disk : undefined);
  await guardFolders(look, live);
  return { look, live, problem };
}

/**
 * What managing one more harness (`joining`) would do there now, as its question says before its Manage switch is turned
 * on: the look a pass makes with `tools` (the managed harnesses with `joining` among them, in their order; the guards included,
 * so cameBack's copies that give way are counted; nothing is saved), and each item's plan there, deleted items' too. `rule`: the home's Synchronize
 * everything is on, so a found item it can take is counted as taken in. The one place this is counted; tests/managetool.test.ts
 * holds it equal to what the pass then does. A kind whose record can't be opened is `stopped` (its own reason, never blamed on
 * the tool); a whole unreadable location (unreadIn) is `unread`, and any owed item blocked there or by a locked folder is listed in `held`.
 */
export async function joinCounts<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[], joining: HarnessId, rule: boolean,
): Promise<JoinCounts> {
  const counts: JoinCounts = { written: 0, kept: 0, removed: 0, found: {}, takenIn: 0, changing: [], unread: [] };
  if (!kind.harnesses([joining]).length) return counts;
  const { library, problem } = await kind.open(context);
  if (problem) return { ...counts, stopped: [{ kind: kind.kind, reason: problem }] };
  const look = await lookAt(kind, context, kind.harnesses(tools), library);
  const items = Object.values(library.items);
  await guardFolders(look, items);
  const wholeUnread = unreadIn(look.disk, [joining]).length > 0;
  if (wholeUnread) counts.unread.push(kind.kind);
  const leaving = new Set<string>(), held: JoinHeld[] = [];
  for (const item of items) {
    const copies = copiesOf(look, item), made = plan(item, copies), copy = copies[joining];
    const kept = [...made.keep, ...(look.givingWay.get(item.key) ?? [])].filter(entry => entry.harness === joining).length;
    counts.kept += kept;
    const lockWhy = copy?.is === 'present' ? copy.locked : undefined;
    const planned = made.write.includes(joining) ? 'write' : made.remove.includes(joining) ? 'remove' : undefined;
    if (planned === 'remove') leaving.add(item.key);
    const does = planned && !lockWhy ? planned : kept ? 'keep' : undefined;
    if (does === 'write') counts.written++; else if (does === 'remove') counts.removed++;
    if (does) counts.changing.push({ kind: kind.kind, key: item.key, name: item.name, does, saves: kept, ...(kept || copy?.is === 'present' ? { present: true as const } : {}) });
    const reason = does === 'write' || does === 'remove' ? undefined : (planned && lockWhy) || blockedReason(item, joining, copy, planAfter(item, copies, made));
    if (reason) held.push({ kind: kind.kind, key: item.key, name: item.name, reason });
  }
  if (held.length) counts.held = held.sort((first, second) => first.key.localeCompare(second.key));
  // A whole unread folder or file cannot list unknown found copies; owed items above were already recorded as waiting.
  if (wholeUnread) return counts;
  // Found there: each key it has a copy of that can be taken in (its own, or one it has another way: foundCopies) with no live
  // item for it, but a deleted item's copy the pass removes there.
  for (const key of new Set([...look.disk.byKey.keys(), ...(look.disk.outside?.keys() ?? [])])) {
    if ((library.items[key] && !library.items[key].deleted) || leaving.has(key) || !foundCopies(look, key, []).some(copy => copy.tool === joining)) continue;
    const taken = rule && 'take' in takeInAnswer('rule', foundKey(look, key));
    if (!taken) counts.found[kind.kind] = (counts.found[kind.kind] ?? 0) + 1;
    else { counts.takenIn++; counts.changing.push({ kind: kind.kind, key, name: key, does: 'take', saves: 0 }); }
  }
  return counts;
}

/** The tools whose whole file or folder of this kind can't be seen for sure (`harness:*`): what they hold of it isn't known (LibraryView unread). */
export const unreadIn = (disk: Disk<Seen>, tools: readonly HarnessId[]) => tools.filter(tool => disk.unseen.has(`${tool}:*`));
/** Per-tool reasons for tools in `unreadIn(disk, tools)`, absent when empty (LibraryView unreadReasons). */
export function unreadReasons(disk: Disk<Seen>, tools: readonly HarnessId[]): Partial<Record<HarnessId, string>> | undefined {
  const entries = unreadIn(disk, tools).flatMap(tool => { const why = disk.unseen.get(`${tool}:*`); return why ? [[tool, why] as const] : []; });
  return entries.length ? Object.fromEntries(entries) : undefined;
}
/** Native disk paths for path-bearing `problems` entries, absent when empty (LibraryView problemPaths). */
export const problemPathsOf = (disk: Disk<Seen>): Record<string, string> | undefined =>
  (disk.problemPaths?.size ? Object.fromEntries(disk.problemPaths) : undefined);
/** Native disk paths for tools in `unreadIn(disk, tools)`, absent when empty (LibraryView unreadPaths). */
export const unreadPathsOf = (disk: Disk<Seen>, tools: readonly HarnessId[]): Partial<Record<HarnessId, string>> | undefined => {
  const entries = unreadIn(disk, tools).flatMap(tool => { const at = disk.unreadPaths?.get(tool); return at ? [[tool, at] as const] : []; });
  return entries.length ? Object.fromEntries(entries) : undefined;
};
export const unseenIn = (disk: Disk<Seen>, tool: HarnessId, key: string) => disk.unseen.get(`${tool}:${key}`) ?? disk.unseen.get(`${tool}:*`);
/**
 * The managed tools a plugin's name placed for the first time is kept out of for its own sake, so arriving On writes over nothing
 * (library.ts A PLUGIN): each with a copy of that name, or where a copy can't be seen for sure. fromSourceStep's for a name it
 * makes, and pluginlibrary.ts clickOn's for an item placed in no tool.
 */
export const firstPlacedOut = (disk: Disk<Seen>, managed: readonly HarnessId[], key: string) => managed.filter(tool => disk.byKey.get(key)?.[tool] || unseenIn(disk, tool, key));

/**
 * "H unseen is never H gone" for a whole folder, and a harness managed again, on `items` as a pass's clicks left them. A
 * harness's identity is let go when it stops being managed (keepFolders), so "no identity on record" is a harness managed
 * again, or one seen for the first time. One line per branch, in the order the code takes them:
 * - Can't be looked at, for any reason but its not being there: the tool is held for the pass (unseen, so nothing is decided
 *   there and no settle window starts or runs: stillSettling), and noted away as if it were not there, so the next pass that
 *   finds it takes it as back after being away (the last branch: `items` with no copy there are written again).
 * - Not there, and managed again with something applied there: nothing noted, so the folder's arrival runs cameBack.
 * - Not there (any other harness is noted as away), inside the settle window: unseen, so nothing happens there.
 * - Not there, past the window: items wanted there are written afresh; a removal owed there waits for the folder (unseen).
 * - There, no identity on record: cameBack settles every item in the record that had something applied there.
 * - There, but elsewhere than at the last full pass (its config root moved): what was applied is forgotten for `items`.
 * - There, but made again since (reset, reinstalled, or back after being away): the same, for `items` with no copy there.
 * A click's pass moves no known identity on, so the next full pass still sees the change for the others (keepFolders).
 * `shelf`: a pass tells History and keeps the copies a harness managed again gives way with; the page's look only notes them.
 */
export async function guardFolders(look: AnyLook, items: LibraryItem[], shelf?: Shelf<unknown>) {
  for (const tool of look.managed) {
    const path = look.kind.folder(look.context, tool), was = look.library.folders[tool];
    const here = look.kind.folderSeen ? await look.kind.folderSeen(look.context, tool) : await folderAt(path);
    // What was applied there, and what it had through the shared folder (library.ts THE SHARED FOLDER), is no longer known.
    const forget = (which: LibraryItem[]) => { for (const item of which) { delete item.applied[tool]; delete item.throughShared?.[tool]; } };
    const where = `${toolName(tool)}’s ${look.kind.words.folder(tool)}`;
    const backWithoutFolder = !was && Object.values(look.library.items).some(item => item.applied[tool] !== undefined);
    if (!here) {
      if (!backWithoutFolder) look.foldersNow[tool] = { path, away: true };
      if (!look.disk.unseen.has(`${tool}:*`)) look.disk.unseen.set(`${tool}:*`, `${where} could not be checked just now. Nothing changes there until it can.`);
      absenceEnds(look, path);
      continue;
    }
    if ('away' in here) {
      if (!backWithoutFolder) look.foldersNow[tool] = here;
      // What was applied there, or what it had there only by a link into the shared folder (library.ts THE SHARED FOLDER).
      const had = items.filter(item => item.applied[tool] !== undefined || item.throughShared?.[tool]);
      if (!had.length) continue;
      if (stillSettling(look, path)) { look.disk.unseen.set(`${tool}:*`, `${where} isn’t there just now. If it stays away, Central Knot writes it afresh.`); continue; }
      forget(had.filter(item => wantedIn(item, tool)));
      const owed = `${where} isn’t there. Its copy is removed once it is back.`;
      for (const item of had.filter(item => !wantedIn(item, tool) && item.applied[tool] !== undefined)) look.disk.unseen.set(`${tool}:${item.key}`, owed);
      continue;
    }
    if (look.disk.unseen.has(`${tool}:*`)) { absenceEnds(look, path); continue; }
    look.foldersNow[tool] = here;
    absenceEnds(look, path);
    if (!was) await cameBack(look, tool, shelf);
    else if (was.path !== path) forget(items);
    else if ('away' in was || was.ino !== here.ino || was.birth !== here.birth) forget(items.filter(item => !look.disk.byKey.get(item.key)?.[tool] && !unseenIn(look.disk, tool, item.key)));
  }
}

/** A folder's identity on disk; away when it is not a folder there; undefined when it can't be looked at (notThere). */
async function folderAt(path: string): Promise<FolderSeen | undefined> {
  try {
    const info = await stat(path);
    return info.isDirectory() ? { path, ino: info.ino, birth: Math.round(info.birthtimeMs) } : { path, away: true };
  } catch (error) { return notThere(error) ? { path, away: true } : undefined; }
}
/**
 * The guard's failed look that says a folder or file is away: it is not there (ENOTDIR: a folder on its path is a file). Any
 * other failure proves nothing (guardFolders holds the tool). Each kind's read decides the same for its own listing.
 */
const notThere = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes(errorCode(error));

/**
 * A file every copy of a kind shares, as the guard sees it (Kind.folderSeen: MCP servers' settings file): away when it is
 * missing, else one fixed identity, since every save (Central Knot's too) replaces the file and its own identity tells nothing.
 */
export const sharedFileSeen = (path: string, exists: boolean): FolderSeen => (exists ? { path, ino: 0, birth: 0 } : { path, away: true });
/** The guard's look at such a file now: sharedFileSeen, or undefined when it can't be looked at (notThere). */
export const sharedFileAt = (path: string) => stat(path).then(() => sharedFileSeen(path, true), error => (notThere(error) ? sharedFileSeen(path, false) : undefined));

/**
 * A harness managed again (library.ts managedAgain), for every item in the record, deleted ones too, not only the pass's: A
 * becomes what the harness holds now, and each content the item doesn't hold gives way to the library. Each such copy is
 * noted on the look (`givingWay`, which the page shows), and a pass tells History of it first (a `kept-edit` entry, cause
 * `tool-back`, whose "Use <harness>’s" makes it current) and then keeps it as a version. Both happen here, for every item,
 * because the item may be outside this pass and written over or removed only by a later one; and before any harness file
 * changes (keepVersion saves; carryOut saves before it writes), so a pass that runs later finds the harness settled, and
 * only edits and deletions made after it count as such. A missing copy went while the harness was away: no settle window.
 */
async function cameBack(look: AnyLook, tool: HarnessId, shelf?: Shelf<unknown>) {
  const givingWay: { item: LibraryItem; version: Version; content: unknown }[] = [];
  for (const item of Object.values(look.library.items)) {
    delete item.throughShared?.[tool];
    const here = look.disk.byKey.get(item.key)?.[tool], unseen = unseenIn(look.disk, tool, item.key);
    const copy: HarnessCopy = unseen ? { is: 'unseen', why: unseen } : here ? { is: 'present', hash: here.hash, at: here.at } : { is: 'absent' };
    const version = managedAgain(item, tool, copy);
    if (!version || !here) continue;
    givingWay.push({ item, version, content: look.kind.contentOf(here) });
    look.givingWay.set(item.key, [...(look.givingWay.get(item.key) ?? []), { harness: tool, from: version.from }]);
  }
  if (!shelf || !givingWay.length) return;
  const told = givingWay.map(({ item, version }): HistoryEvent => ({ id: randomUUID(), at: now(), key: `${look.kind.historyPrefix}${item.key}`, of: look.kind.kind,
    item: item.name, kind: 'kept-edit', cause: 'tool-back', losers: [{ tool, hash: version.hash }], orderProved: true }));
  await appendHistory(look.context, told);
  for (const { item, version, content } of givingWay) await keepVersion(shelf, item, version, content);
}

/**
 * H for each managed harness (library.ts HarnessCopy): the one place that says what a harness holds of an item, read by a
 * pass and by the page. `unseen`, so that nothing happens there: a plugin's item while plugins.json has a problem
 * (sourcestore.ts pluginsRecordHold), a copy that can't be read for sure, a folder away inside the settle window, and a copy
 * missing for less than the settle window (an editor's save moves the file away for a moment).
 * `held`: a harness the item should be in that can't be given a copy (Disk.held, or its folder is locked), or has it another
 * way (Disk.held). Absent where it had it only through the shared folder: lost there (Disk.lostShared), or unseen.
 */
export function copiesOf(look: AnyLook, item: LibraryItem): Copies {
  const slot = look.disk.byKey.get(item.key) ?? {};
  return Object.fromEntries(look.managed.map(tool => [tool, copyIn(look, item, tool, slot[tool])]));
}
/**
 * A harness's copy as read (copyRead), with the settle window: absent where it was applied and is wanted, it is unseen until its
 * window has passed. `inScope` false (seenOutside): an absent copy's date is neither started nor ended; `copiesOf` defaults
 * `inScope` to true, so `letGo` also dates and ends every recorded plugin's linked items in every pass.
 */
function copyIn(look: AnyLook, item: LibraryItem, tool: HarnessId, here: Seen | undefined, inScope = true): HarnessCopy {
  const copy = copyRead(look, item, tool, here), at = `${look.kind.folder(look.context, tool)}#${look.kind.kind}:${item.key}`;
  const owed = copy.is === 'absent' && wantedIn(item, tool) && (item.applied[tool] !== undefined || !!copy.sharedWay);
  if (owed && !inScope) return copy;
  if (owed && stillSettling(look, at)) {
    const { copy: noun, item: kindNoun } = look.kind.words;
    return { is: 'unseen', why: `${toolName(tool)}’s ${noun} for it is missing just now. If it stays missing, the ${kindNoun} turns off.` };
  }
  absenceEnds(look, at);
  return copy;
}
function copyRead(look: AnyLook, item: LibraryItem, tool: HarnessId, here: Seen | undefined): HarnessCopy {
  const recordHold = pluginsRecordHold(item, look.recorded);
  if (recordHold) return { is: 'unseen', why: recordHold };
  const unseen = unseenIn(look.disk, tool, item.key);
  if (unseen) return { is: 'unseen', why: unseen };
  const wanted = wantedIn(item, tool), kindHeld = wanted ? look.disk.held(item, tool) : undefined, locked = look.disk.locked.get(tool);
  if (here) {
    // A harness that won't load the current version keeps the copy it has: nothing is written over it (writeCopy asks the
    // same of what it writes, through Kind.refusesToLoad).
    const refused = wanted && !kindHeld?.anotherWay ? look.disk.refuses?.(item, tool) : undefined;
    if (refused) return { is: 'held', why: refused };
    // A copy of its own where the harness has the item another way too: the table's last row (library.ts wantedHere).
    const { why: anotherWay, throughShared } = kindHeld?.anotherWay ? kindHeld : {};
    return { is: 'present', hash: here.hash, at: here.at, ...(anotherWay ? { anotherWay } : {}), ...(throughShared ? { throughShared } : {}), ...(locked ? { locked: locked.why } : {}) };
  }
  const held = kindHeld ?? (wanted && locked ? { why: locked.why, locked: true as const } : undefined);
  if (held) return { is: 'held', ...held };
  const lost = wanted ? look.disk.lostShared?.(item, tool) : undefined;
  if (typeof lost === 'object') return { is: 'unseen', why: lost.unseen };
  return lost ? { is: 'absent', sharedWay: lost } : { is: 'absent' };
}
/** Why `harness` waits for a write or removal of `item`, from this pass's copy decision (copiesOf/copyRead): unseen or locked while still owed. */
function blockedReason(item: LibraryItem, harness: HarnessId, copy: HarnessCopy | undefined, after = item): string | undefined {
  if (!copy || !(copy.is === 'unseen' || (copy.is === 'held' && copy.locked))) return undefined;
  return item.applied[harness] !== (wantedIn(after, harness) ? after.hash : undefined) ? copy.why : undefined;
}
/** What a pass read of an item outside its scope (a click's or a source's) ends that item's absences, and starts or ages none. */
function seenOutside(look: AnyLook, item: LibraryItem) {
  for (const tool of look.managed) copyIn(look, item, tool, look.disk.byKey.get(item.key)?.[tool], false);
}

/** Default window shared by writing passes and the follow-up in main.ts. */
export const SETTLE_MS = 2000;

/** When each copy, or a harness's folder, was first found missing: the settle clock's dates (stillSettling says when one is set and ends). */
const firstSeenMissingAt = new Map<string, number>();
/**
 * The settle clock: whether what a pass finds missing at `at` may still be a save in progress, so nothing is done about it
 * yet. Only a pass keeps the clock (Look `settle`); the page's look reads every window as passed. `at` is a harness's folder
 * for the kind (guardFolders), or one copy's: that folder, the kind and the item's key (copyIn), the same in any case of its name.
 * - A date is set by a pass that finds no copy where one was applied and is wanted (copyIn: `absent`) for an item in its
 *   scope or linked to a recorded plugin (`letGo` reads those through `copiesOf` in every pass, even outside `only`), or no
 *   folder where something was applied (guardFolders), and by nothing else: never by the page's look, a look that failed, an
 *   item outside the pass's scope not linked to a recorded plugin (seenOutside), or a copy never applied there. It is inside
 *   the window until it is the window's length old; a clock that went back restarts it.
 * - A copy's date ends (absenceEnds) at any pass that reads anything else of it, in its scope or not: there whole, there in
 *   part or unreadable (unseen, its folder's listing too), held, or not owed there; and, in its scope (or in `letGo`), missing
 *   past its window. An absence past its window is noted on `settle.settled`, so a second read in the same pass (`letGo`'s or
 *   `fromSourceStep`'s, then `syncItem`'s) still sees it past its window instead of starting a new date.
 *   A tool whose folder can't be looked at is held for the pass (guardFolders): unseen, so its dates end and none starts. A
 *   folder's date ends at a pass that finds it there, or can't look at it. Every date ends when another home is taken
 *   (forgetMissing, from main.ts selectHome).
 * - The dates are kept while the app runs: a restart forgets them, which only delays an Off.
 */
function stillSettling(look: AnyLook, at: string): boolean {
  if (!look.settle || look.settle.settled.has(at)) return false;
  const first = Math.min(firstSeenMissingAt.get(at) ?? look.settle.clock, look.settle.clock);
  firstSeenMissingAt.set(at, first);
  if (look.settle.clock - first >= look.settle.ms) {
    look.settle.settled.add(at);
    return false;
  }
  look.settle.settling = true;
  return true;
}
const absenceEnds = (look: AnyLook, at: string) => { if (look.settle) firstSeenMissingAt.delete(at); };
/** Every date forgotten, when another home is taken (main.ts selectHome): a copy here may come and go unseen meanwhile. */
export const forgetMissing = () => firstSeenMissingAt.clear();

/**
 * The copies a found item is taken in from: one per managed harness that has it, can be read and isn't kept out (`except`): its
 * own copy, else one it has another way (Disk.outside). Where they differ, the person chooses which one every harness takes
 * (the copy question: library.ts takeInAnswer).
 */
export function foundCopies<E extends Seen>(look: Look<unknown, E, Disk<E>>, key: string, except: readonly HarnessId[]): E[] {
  const slot = look.disk.byKey.get(key) ?? {}, outside = look.disk.outside?.get(key) ?? {};
  return look.managed.flatMap(tool => {
    const copy = slot[tool] ?? outside[tool];
    return copy && !except.includes(tool) && !unseenIn(look.disk, tool, key) ? [copy] : [];
  });
}

/** The single content hash all present slots of a found item agree on, or undefined if any present slot is unseen or hashes differ. */
export function agreedFoundHash<E extends Seen>(disk: Disk<E>, managed: readonly HarnessId[], key: string): string | undefined {
  const slot = disk.byKey.get(key) ?? {}, entries = managed.flatMap(tool => (slot[tool] ? [slot[tool]!] : []));
  if (!entries.length || entries.some(entry => unseenIn(disk, entry.tool, key))) return undefined;
  return entries.every(entry => entry.hash === entries[0]!.hash) ? entries[0]!.hash : undefined;
}

/**
 * What the take-in table (library.ts takeInAnswer) is told of a found key, from this look: its copies (foundCopies, each switched
 * off by its tool's own switch or not: Disk.switchedOff), and whether the record holds it deleted. The one place both a click and
 * Synchronize everything, and each kind's view, learn it.
 */
/** Normalized on-disk location of a found copy (home-relative inside the home, plus resolved target for links), so provenance rejects route switches. */
function copyWhere(look: AnyLook, key: string, entry: Seen): string {
  const kind = look.disk.byKey.get(key)?.[entry.tool] ? 'own' : 'outside', at = entry.directory ?? entry.file;
  if (!at) return kind;
  const norm = (path: string) => {
    const abs = resolve(path), rel = relative(resolve(look.context.home), abs);
    return rel && !/^\.\.(?:[\\/]|$)/.test(rel) && !isAbsolute(rel) ? rel.replaceAll('\\', '/') : abs;
  };
  const shown = norm(at), real = entry.skill?.realDirectory ? norm(entry.skill.realDirectory) : shown;
  return real === shown ? `${kind}:${shown}` : `${kind}:${shown}->${real}`;
}
/** Provenance origins allowed to re-enter from a switch-off aggregate Undo tombstone once zero applied copies remain and every unresolved give-back matches a fresh read. */
function ruleUndoReady(look: AnyLook, key: string, item: LibraryItem | undefined): RuleUndoOrigin[] | undefined {
  const undo = item?.deleted?.ruleUndo;
  if (!undo || Object.keys(item!.applied).length > 0) return undefined;
  return (Object.entries(undo.giveBack ?? {}) as [HarnessId, string][]).every(([tool, hash]) =>
    look.managed.includes(tool) && !unseenIn(look.disk, tool, key) && look.disk.byKey.get(key)?.[tool]?.hash === hash) ? undo.from : undefined;
}

export function foundKey(look: AnyLook, key: string, except: readonly HarnessId[] = []): FoundKey {
  const switchedOff = look.disk.switchedOff?.get(key) ?? [];
  const copies = foundCopies(look, key, except).map((copy): FoundCopy => ({ harness: copy.tool, hash: copy.hash, where: copyWhere(look, key, copy), at: copy.at,
    ...(copy.filesAt === undefined ? {} : { filesAt: copy.filesAt }),
    ...(switchedOff.includes(copy.tool) ? { switchedOff: true } : {}) }));
  const heldBack = look.managed.map(tool => (except.includes(tool) ? undefined : look.disk.holdsBack?.get(`${tool}:${key}`))).find(Boolean);
  const item = look.library.items[key], reentryFrom = ruleUndoReady(look, key, item);
  return { copies, deleted: !!item?.deleted, ...(reentryFrom ? { reentryFrom } : {}), ...(heldBack ? { heldBack } : {}) };
}

/** A found key's answers, a click's and Synchronize everything's, as each kind's view gives its row (types.ts LibraryFacts takeInAnswers). */
const takeInAnswers = (look: AnyLook, key: string) => {
  const found = foundKey(look, key);
  return { click: takeInAnswer('click', found), rule: takeInAnswer('rule', found) };
};

/**
 * What a found key's row is told of taking it in (types.ts LibraryFacts): its answers (takeInAnswers) and, where a click's waits
 * for a choice of copy, what each choice writes (choiceWrites). Each kind's view gives its found rows these.
 */
export function foundFacts(look: AnyLook, key: string): Pick<LibraryFacts, 'takeInAnswers' | 'choiceWrites'> {
  const answers = takeInAnswers(look, key);
  return { takeInAnswers: answers, ...('wait' in answers.click ? { choiceWrites: choiceWrites(look, key) } : {}) };
}

/**
 * By each found copy's content, the managed tools with no copy of the key that taking it in from that copy writes to: asked as
 * takeHeld asks of a source's version (the kind's Disk.held with that content current and the item wanted everywhere; a copy
 * that can't be seen for sure; a folder that can't be written), so a plugin there bringing that content, or a transport the
 * tool can't hold, leaves it out for that copy alone.
 */
function choiceWrites(look: AnyLook, key: string): Record<string, HarnessId[]> {
  const slot = look.disk.byKey.get(key) ?? {}, copies = foundCopies(look, key, []);
  return Object.fromEntries([...new Set(copies.map(copy => copy.hash))].map(hash => {
    const taken: Wanted = { key, name: copies[0]!.name, on: true, except: [], applied: {}, hash };
    return [hash, look.managed.filter(tool => !slot[tool] && !unseenIn(look.disk, tool, key) && !look.disk.held(taken, tool) && !look.disk.locked.get(tool))];
  }));
}

// ---------- A pass ----------

/**
 * What was asked of a pass for one item (a click, what Pull brings, or what a source holds), as the History entry it becomes:
 * begun when it is recorded, finished with the harnesses its plan writes or removes (`fill`: which of them it names).
 */
type Asked = Pick<HistoryEvent, 'kind' | 'cause' | 'winner' | 'only' | 'wasExcept' | 'nowExcept' | 'exceptOnly' | 'scopeOn' | 'alsoRead' | 'writeIn'
  | 'version' | 'previous' | 'foundIn' | 'foundFrom' | 'tookFrom' | 'link' | 'seen' | 'took' | 'deletionId'>
  & { losers?: HistoryEvent['losers']; fill?: 'written' | 'removed'; addOnly?: HarnessId[] };
/**
 * What Pull brings for one item (gitrepo.ts): its name and content, and where the repo holds one harness's own part, that
 * part's text (Claude Code's file, for an agent); or its removal.
 */
export type Pulled<Content> = { name: string; content: Content; own?: { harness: HarnessId; text: string } } | { removed: true };
/**
 * One read of a source as the pass is given it (atlink.ts readOf): the table's reading of it (library.ts SourceSeen), of one
 * kind (`kind`), with each readable name's own name and content, and each tool's own part where a file of it is in that tool's
 * form (`own`: an agent's file, a server's other fields), and that kind's Merge (`mergeWith`: Kind.merge, which mergeIn runs). `recorded`: the sources the home records now. `bringBack`: keys held deleted that a
 * click on Add on the source's row brings back; `replace`: keys whose waiting version a click on Replace there makes current;
 * `merge`: keys whose waiting version a click on Merge there merges into the current one; `keep`: keys whose waiting version a
 * click on Keep mine there keeps as a version, the current one staying. `take`: a plugin's keys whose version Use the plugin's takes
 * over his item of that name (library.ts TAKE).
 */
export interface SourceRead<Content> extends SourceSeen {
  kind: ItemKind;
  mergeWith(context: ShareContext, item: LibraryItem, three: { base: Content; yours: Content; theirs: Content }): Promise<MergeResult<Content>>;
  names: Map<string, { name: string; hash: string; content: Content; own?: Partial<Record<HarnessId, string>> } | { unreadable: string }>;
  recorded: ReadonlySet<string>;
  bringBack?: ReadonlySet<string>;
  replace?: ReadonlySet<string>;
  merge?: ReadonlySet<string>;
  keep?: ReadonlySet<string>;
  take?: ReadonlySet<string>;
  stagedByPutOnly?: true;
}
interface Pass extends AnyLook {
  shelf: Shelf<unknown>;
  /** The harnesses this pass writes or removes copies in, where it is held to some (PassOptions writeIn, readersToo). */
  within?: HarnessId[];
  /** The one harness it is held to (PassOptions writeIn): every History entry it makes carries it (logItem), so its action is held there too. */
  writeIn?: HarnessId;
  /** The record as last saved, to save it again only when it changed. */
  saved: string;
  /** What was asked of this pass for each item (a click, or Pull), as the History entry it becomes. */
  asked: Map<string, Asked>;
  /** An Undo's copies to give back, by item (types.ts Change giveBack). */
  giveBack: Map<string, Partial<Record<HarnessId, string>>>;
  /** History has the clicks in an entry of the caller's own (PassOptions told). */
  told: boolean;
  /** What Synchronize everything took in, as History told it (logItem): its one notice, made when the pass ends. */
  takenIn: { key: string; name: string; foundIn: HarnessId[]; history: string; settingsChanged?: string[] }[];
  /** What a source's read did to each item, by key, but `nothing` and `same` (fromSourceStep; logItem names its entry): PassResult sourced. */
  sourced: Map<string, NonNullable<PassResult['sourced']>[number]>;
  results: DestinationResult[]; unread?: DestinationResult[]; notices: SyncNotice[]; writes: number; made: string[];
  /** True when any give-back copy write was refused or left unresolved in this pass. */
  giveBackFailed?: true;
  /** What a kind's `follow` changed with each item's copies, by key: added to the entries and notices of it (syncItem). */
  followed: Map<string, string[]>;
  /** Emitted per-tool own-part hashes captured directly from Kind.write in this pass, by item key. */
  writtenOwn: Map<string, Partial<Record<HarnessId, string>>>;
}
/** What a kind's `follow` did to a harness's own settings: what it changed there, in words; `off`: they keep the copy just put in out. */
export interface Followed { changed?: string; off?: true }
/** What may be asked of a pass besides its clicks. */
export interface PassOptions<Content> {
  /**
   * The items this pass concerns, besides its clicks'; nothing else spreads. Given by a click with Automatic sync off (main.ts),
   * and whatever Sync is set to by actions on named items, such as History's (restoreAll), a profile switch and Pull. With a
   * `source`, of the items its table answered for, those alone (a plugin's Put only: pluginlibrary.ts onlyRun).
   */
  only?: Set<string>;
  /** An explicit Resume, for a record this app has no memory of. */
  resume?: boolean;
  /**
   * The one harness this pass writes or removes copies in (syncItem plans on its copies alone: a plugin's items run for one tool
   * and its Undo, pluginlibrary.ts ItemsAsk writeIn, onlyRun, itemsBack; a tool's line's switch and its Undo, types.ts Change
   * writeIn): every other harness keeps what it holds, an owed write included, its shared-folder mark and a write a crash
   * interrupted there (Kind.recover) too, and an edit or a copy deleted by hand there decides nothing, for the next pass.
   */
  writeIn?: HarnessId;
  /**
   * With `writeIn`, the harnesses that read its folder too (Disk folderReaders: they load what it holds, so a copy leaving it gives
   * such a reader that wants the item one of its own): a tool's line's switch and its Undo.
   */
  readersToo?: true;
  /** What Pull brings, by item (gitrepo.ts): each becomes that item's current version before the pass (pull). */
  pulled?: Map<string, Pulled<Content>>;
  /**
   * What a source holds now of this kind, read on a click or by the daily check (sources.ts): its table is carried out before the pass
   * (fromSourceStep), and the pass then concerns the items the table answered for, and nothing else.
   */
  source?: SourceRead<Content>;
  /**
   * The clicks are told to History in one entry the caller wrote first (a profile switch: profiles.ts; Take over, whose pass has
   * no click: skilltakeover.ts takeOver), so their own On and Off entries are not written, nor one for a copy the pass puts where there
   * was none (logItem). What else the pass finds (an edit taken in, a copy deleted by hand) is told as ever.
   */
  told?: boolean;
  /**
   * The pass of the whole home that main.ts runs with no click (the background pass, and Sync once): the only pass in which the
   * home's standing rule, Synchronize everything, takes found items in (takeInByRule). Never a click's pass, Pull's, or an Undo's.
   */
  background?: true;
  /** The settle window and its clock; tests pass their own. */
  settleMs?: number; now?: number;
}

/**
 * One pass of a kind: the `clicks`, then (the background pass, with the home's rule on) every found item Synchronize everything
 * takes in, then every item in its library brought into line with its harnesses (library.ts plan).
 */
export async function runPass<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[], clicks: Change[], options: PassOptions<C> = {},
): Promise<PassResult> {
  // On Windows a folder's write check is made once a pass (share.ts folderAccess, kept in ShareContext reads): a pass given none has its own.
  if (process.platform === 'win32' && !context.reads) context = { ...context, reads: new Map() };
  const gate = await libraryGate(context, { start: clicks.length > 0 || !!options.pulled?.size || !!options.source, resume: options.resume });
  if ('refused' in gate) return { stopped: gate.refused, results: [], writes: 0, reloads: [] };
  // A home with no sync record gets one only when something is asked of the pass (a click, what Pull brings, or what a source holds).
  if (!gate.record) return { results: [], writes: 0, reloads: [] };
  const { library, problem } = await kind.open(context, true);
  if (problem) return { stopped: problem, results: [], writes: 0, reloads: [] };
  const managed = kind.harnesses(tools);
  // A write or removal a crash interrupted is finished first, so a copy moved aside is never read as deleted. A pass held to one
  // harness (PassOptions writeIn) finishes only its own: another's waits for the next pass that isn't held.
  for (const tool of options.writeIn ? managed.filter(each => each === options.writeIn) : managed) await kind.recover(context, tool);
  const saved = JSON.stringify(library);
  const settle = { clock: options.now ?? Date.now(), ms: options.settleMs ?? context.settleMs ?? SETTLE_MS, settling: false, settled: new Set<string>() };
  const look: AnyLook = await lookAt(kind, context, managed, library, settle);
  const asRead = context.kept && new Map(look.disk.unseen); // before this pass's guards note more on it (guardFolders)
  const store = (item: LibraryItem, hash: string, content: unknown) => kind.store(context, item, hash, content as C);
  const within = options.writeIn ? [options.writeIn, ...(options.readersToo ? look.disk.folderReaders?.(options.writeIn) ?? [] : [])] : undefined;
  const pass: Pass = { ...look, shelf: { store, save: () => saveIfChanged(pass) }, saved, within, writeIn: options.writeIn, asked: new Map(), giveBack: new Map(), told: !!options.told,
    takenIn: [], sourced: new Map(), results: [], unread: options.background ? [] : undefined, notices: [], writes: 0, made: [], followed: new Map(), writtenOwn: new Map() };
  await deletionsTold(pass);
  await letGo(pass, pass.recorded);
  for (const [key, brought] of options.pulled ?? []) await pull(pass, key, brought);
  const sourceScope = options.source ? await fromSourceStep(pass, options.source) : undefined;
  for (const asked of clicks) await click(pass, asked);
  if (options.background && gate.record.syncEverything === true) await takeInByRule(pass);
  // What this pass concerns: its clicks' items, and what a source's table answered for (of those, the ones in `only` where it is
  // given), else those in `only`, else every item.
  const inScope = (key: string) => (!options.only || options.only.has(key)) && (!sourceScope || sourceScope.has(key)) || clicks.some(asked => asked.key === key);
  const items = Object.values(library.items).filter(item => inScope(item.key));
  await guardFolders(pass, items, pass.shelf);
  for (const item of items) await syncItem(pass, item);
  for (const item of Object.values(library.items)) if (!inScope(item.key)) seenOutside(pass, item);
  if (pass.takenIn.length) pass.notices.push(takenInNotice(pass.takenIn));
  // A plugin's update that dropped an item says so on its page once (library.ts A PLUGIN): History holds its Turn it on.
  if (options.source?.plugin) for (const [key, said] of pass.sourced) if (said.answer === 'drop' && said.history) pass.notices.push({ kind: 'dropped', key, item: said.name, link: options.source.link, history: said.history });
  // A file noted away that this pass made (a kind of files: Kind.folderSeen) is noted as it is now, so the next pass doesn't
  // take Central Knot's own write for a file made again (keepFolders: a click's pass still moves no known identity on).
  if (kind.folderSeen) for (const tool of managed) {
    if (pass.foldersNow[tool] && 'away' in pass.foldersNow[tool]) pass.foldersNow[tool] = await kind.folderSeen(context, tool) ?? pass.foldersNow[tool];
  }
  keepFolders(library, pass.foldersNow, managed, !options.only && !sourceScope);
  await saveIfChanged(pass);
  // Nothing written, removed or tried in a harness after the read, no setting followed, the record as opened: the read still
  // stands (KeptReads), unless its kind writes after this pass (servers.ts releaseKeptDenies takes it back).
  const untouched = !pass.results.length && !pass.followed.size && pass.saved === saved;
  const done: PassResult = { results: pass.results, writes: pass.writes, reloads: destinationReloads(pass.results, kind.kind), notices: pass.notices, settling: settle.settling, made: pass.made,
    ...(pass.giveBackFailed ? { giveBackFailed: true as const } : {}),
    ...(pass.writtenOwn.size ? { writtenOwn: Object.fromEntries(pass.writtenOwn) } : {}),
    ...(options.background ? { found: foundNow(pass), unread: pass.unread } : {}),
    ...(options.source ? { sourced: [...pass.sourced.values()] } : {}), ...(untouched ? { untouched: true as const } : {}) };
  if (untouched && asRead) context.kept?.set(kind.kind, { managed, disk: Object.assign(look.disk, { unseen: asRead }) });
  return done;
}

/**
 * The folder identities a pass leaves on the record (guardFolders reads them): those of harnesses no longer managed are let
 * go, so one managed again is told apart; one the record doesn't hold yet is noted by any pass (guardFolders has settled
 * every item there: cameBack); and a full pass moves every identity on. A pass given `only` or a source moves no known one on:
 * the items it leaves alone must still see a reset at the next full pass.
 */
function keepFolders(library: KindLibrary, now: KindLibrary['folders'], managed: readonly HarnessId[], full: boolean) {
  const still = Object.fromEntries(Object.entries(library.folders).filter(([tool]) => managed.includes(tool as HarnessId)));
  library.folders = full ? { ...still, ...now } : { ...now, ...still };
}

/**
 * The tool choice (toolchoice.ts) lets go of the folders of the harnesses it leaves out at once (keepFolders), so a harness
 * managed again is told apart whether or not a pass runs before it is back (guardFolders).
 */
export async function forgetFolders<C, E extends Seen, D extends Disk<E>>(kind: Kind<C, E, D>, context: ShareContext, managed: readonly HarnessId[]) {
  const { library, problem } = await kind.open(context, true);
  if (problem) return;
  const before = JSON.stringify(library.folders);
  keepFolders(library, {}, managed, true);
  if (JSON.stringify(library.folders) !== before) await kind.save(context.home, library);
}

/**
 * Guarded Library record removal for fresh inline catalog Install Undo (pluginlibrary.ts cleanupFreshItems):
 * runs behind libraryGate, opens and recovers managed tools via lookAt, removes only keys whose live row and
 * disk state pass `allow`, and saves through `kind.save`, leaving version storage and History intact.
 */
export async function dropFreshItems<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[], keys: readonly string[],
  allow: (item: LibraryItem | undefined, look: Look<C, E, D>, managed: HarnessId[]) => 'remove' | 'preserve' | 'retry',
): Promise<{ stopped?: string; failed?: string; removed: string[]; preserved: string[]; pending: string[] }> {
  if (!keys.length) return { removed: [], preserved: [], pending: [] };
  if (process.platform === 'win32' && !context.reads) context = { ...context, reads: new Map() };
  const gate = await libraryGate(context, { start: false });
  if ('refused' in gate) return { stopped: gate.refused, removed: [], preserved: [], pending: [] };
  if (!gate.record) return { removed: [], preserved: [...keys], pending: [] };
  const { library, problem } = await kind.open(context, true);
  if (problem) return { failed: problem, removed: [], preserved: [], pending: [] };
  const managed = kind.harnesses(tools);
  for (const tool of managed) await kind.recover(context, tool);
  const settle = { clock: Date.now(), ms: context.settleMs ?? SETTLE_MS, settling: false, settled: new Set<string>() };
  const look = await lookAt(kind, context, managed, library, settle);
  const removed: string[] = [], preserved: string[] = [], pending: string[] = [];
  for (const key of keys) {
    const decision = allow(library.items[key], look, managed);
    if (decision === 'remove') {
      delete library.items[key];
      removed.push(key);
    } else if (decision === 'retry') pending.push(key);
    else preserved.push(key);
  }
  if (removed.length) {
    try { await kind.save(context.home, library); }
    catch { return { failed: `Central Knot couldn’t save the ${kind.words.item} record right now.`, removed: [], preserved: [], pending: [] }; }
  }
  return { removed, preserved, pending };
}

/** Saves the record when it is not as last saved: before any harness file changes (syncItem), and when the pass ends. */
async function saveIfChanged(pass: Pass) {
  const text = JSON.stringify(pass.library);
  if (text === pass.saved) return;
  await pass.kind.save(pass.context.home, pass.library);
  pass.saved = text;
}

/** Active-pass and durable switch-off Undo give-backs pending for `item`, never deleted as Central Knot copies. */
const pendingGiveBack = (pass: Pass, item: LibraryItem) => ({ ...item.deleted?.ruleUndo?.giveBack, ...pass.giveBack.get(item.key) });

/**
 * Brings one item into line with its harnesses: the library's plan, carried out in the library's order (carryOut), and History
 * told what was done (logItem, then untell for a write or removal held).
 */
async function syncItem(pass: Pass, item: LibraryItem) {
  const { kind, context } = pass, slot = pass.disk.byKey.get(item.key) ?? {}, resultStart = pass.results.length;
  // Plan Add to all with the requested destinations. The record keeps each new place out until its write succeeds:
  // a failed placement (or an interruption) must never give a later sync permission to replace a personal copy.
  const clicked = pass.asked.get(item.key), intended = clicked?.addOnly ? { ...item, except: clicked.nowExcept! } : item;
  const askedGiveBack = pass.giveBack.get(item.key) ?? {}, copies = copiesOf(pass, intended);
  const clearGiveBack = (harness: HarnessId) => {
    const pending = item.deleted?.ruleUndo?.giveBack;
    if (!pending) return;
    delete pending[harness];
    if (!Object.keys(pending).length) delete item.deleted!.ruleUndo!.giveBack;
  };
  // Durable give-backs left pending from an earlier switch-off Undo (unread file or mid-batch interruption): settle
  // readable copies before `plan` runs so a newer user edit is never taken into the tombstone or removed.
  for (const [harness, hash] of Object.entries(item.deleted?.ruleUndo?.giveBack ?? {}) as [HarnessId, string][]) {
    if (askedGiveBack[harness] || (pass.within && !pass.within.includes(harness)) || copies[harness]?.is !== 'present') continue;
    if (slot[harness]?.hash === hash) clearGiveBack(harness);
    delete item.applied[harness];
  }
  const giveBack = pendingGiveBack(pass, item);
  // Held to some harnesses (PassOptions writeIn), the plan is made on their copies alone: an edit or a copy deleted by hand in
  // another harness turns nothing Off and takes nothing in here, so what this pass owes its own is never dropped with it; and
  // every other harness keeps how it has the item through the shared folder, so a later pass still tells its copy there gone.
  const made = plan(intended, pass.within
    ? Object.fromEntries(Object.entries(copies).filter(([harness]) => pass.within!.includes(harness as HarnessId))) as Copies : copies);
  const outside = pass.within ? Object.entries(item.throughShared ?? {}).filter(([harness]) => !pass.within!.includes(harness as HarnessId)) : [];
  if (outside.length) made.throughShared = { ...Object.fromEntries(outside), ...made.throughShared };
  const hadThroughShared = Object.keys(item.throughShared ?? {}) as HarnessId[];
  const scoped = clicked?.scopeOn !== undefined || !!(clicked?.winner && clicked.nowExcept);
  // A copy a take-in took over beside a plugin (takeIn): this plan leaves it in place, as the tool's own, and it is on record as
  // Central Knot's before any file changes, so the next pass removes it (telling History) and an Undo meanwhile gives it back.
  for (const { tool, hash } of pass.asked.get(item.key)?.tookFrom ?? []) item.applied[tool] = hash;
  // Moving the last synced copy must wait for a successful placement. The unchanged applied marker makes the
  // same rule work on a retry after the click, without a second queue or a second destination record.
  let placed = made.current.length > 0;
  let told: Told = { events: [], named: new Map() };
  const held = await carryOut(item, made, {
    ...pass.shelf,
    copy: harness => { const here = slot[harness]!; return { hash: here.hash, at: here.at, content: kind.contentOf(here) }; },
    // Each harness's copy as seen now holds its own part (the click on the item is recorded already).
    keepOwn: async () => {
      for (const harness of pass.managed) {
        const here = slot[harness], text = here && copies[harness]?.is === 'present' ? kind.ownOf(here) : undefined;
        if (text !== undefined) await kind.keepOwn(context, item, harness, text);
      }
    },
    log: async () => { told = logItem(pass, intended, made, slot, copies); await appendHistory(context, told.events); },
    write: async harness => {
      const adding = clicked?.addOnly?.includes(harness);
      const written = await writeCopy(pass, item, harness, slot[harness], adding);
      if (written && adding) item.except = item.except.filter(tool => tool !== harness);
      if (written) placed = true;
      return written;
    },
    // An Undo gives a harness back the copy its click took over, as that harness's own, instead of removing what is there;
    // if that write is refused, `applied` is released and saved at once so later syncs leave the copy it has alone.
    remove: async harness => {
      if (!giveBack[harness]) {
        if (!placed && made.write.length && item.on && !item.deleted && item.except.includes(harness)
          && !pass.within && !pass.told && kind.kind !== 'agent' && !pass.recorded.plugins.some(plugin => plugin.id === item.source)) {
          pass.results.push({ item: item.name, harness, outcome: 'held', removal: true,
            message: 'Kept the existing copy until a selected tool can take it.' });
          return false;
        }
        return removeCopy(pass, item, slot[harness]!);
      }
      if (await giveBackCopy(pass, item, harness, slot[harness], giveBack[harness]!)) { clearGiveBack(harness); return true; }
      pass.giveBackFailed = true;
      delete item.applied[harness];
      await pass.shelf.save();
      return false;
    },
  });
  if (held.length || clicked?.addOnly) await untell(pass, told, held, clicked?.addOnly ? item.except : undefined);
  // Where the plan neither writes nor removes (the harness can't take the current version, has no copy now, or couldn't be read),
  // an Undo or durable give-back reports unreadable copies as held and restores missing originals safely when writable.
  for (const [harness, hash] of Object.entries(giveBack) as [HarnessId, string][]) {
    const copy = copies[harness], untouched = !made.write.includes(harness) && !made.remove.includes(harness);
    if (!untouched || (pass.within && !pass.within.includes(harness))) continue;
    if (copy?.is === 'unseen') {
      pass.results.push({ item: item.name, harness, outcome: 'held', message: copy.why });
      pass.giveBackFailed = true;
    } else if ((copy?.is === 'held' || copy?.is === 'absent' || (copy?.is === 'present' && slot[harness]?.hash === hash))
      && await giveBackCopy(pass, item, harness, slot[harness], hash)) {
      clearGiveBack(harness);
      delete item.applied[harness];
    } else pass.giveBackFailed = true;
  }
  // An item asked of this pass that waits in a tool for the shared folder (library.ts THE SHARED FOLDER) or whose wanted copy
  // was held by Disk.locked (copyRead `locked`, captured in `copies` before tookFrom and carryOut change item.applied) gets a
  // held result naming the tool and why; `wanted` is asked again here because carryOut can turn the item off (made.turnedOffBy).
  if (clicked) for (const harness of pass.managed) {
    const copy = copies[harness], wanted = wantedIn(item, harness);
    if (clicked.addOnly?.includes(harness) && (copy?.is === 'held' || copy?.is === 'unseen')) {
      pass.results.push({ item: item.name, harness, outcome: 'held', message: copy.why });
      continue;
    }
    const had = copy?.is === 'absent' && !wanted && hadThroughShared.includes(harness) && !pass.disk.held(item, harness);
    const waits = copy?.is === 'unseen' || had ? pass.disk.lostShared?.(item, harness) : undefined;
    if (typeof waits === 'object') pass.results.push({ item: item.name, harness, outcome: 'held', message: waits.unseen });
    else if (wanted && copy?.is === 'held' && (copy.locked || (scoped && !copy.anotherWay && item.except.length))) {
      pass.results.push({ item: item.name, harness, outcome: 'held', message: copy.why });
    } else if (scoped && copy?.is === 'unseen' && (wanted || item.applied[harness])) {
      pass.results.push({ item: item.name, harness, outcome: 'held', message: copy.why, removal: !wanted });
    }
  }
  // Whole-home passes record remaining owed holds (unseen copies and locked folders) in `unread` (never `results`, keeping
  // 20 s polls quiet), skipping any harness this item already reported a real result for.
  const unreadStart = pass.unread?.length;
  if (pass.unread) for (const harness of pass.managed) {
    if (pass.results.slice(resultStart).some(result => result.harness === harness)) continue;
    const message = blockedReason(item, harness, copies[harness]);
    if (message) pass.unread.push({ item: item.name, harness, outcome: 'held', removal: !wantedIn(item, harness), message });
  }
  // A copy found gone (deleted by hand: plan `forget`), or the shared folder's that a harness had it only through and has it no
  // more (library.ts THE SHARED FOLDER): its settings follow it out too.
  const outThere = hadThroughShared.filter(harness => !made.throughShared?.[harness] && copies[harness]?.is === 'absent');
  for (const harness of [...made.forget, ...outThere]) await follow(pass, item, harness, false);
  const changed = pass.followed.get(item.key);
  // Keep failed destinations on the change they belong to. A later pass with nothing new to tell
  // produces no event. As for settings below, preserve the ids and recovery data written before the change.
  const outcomes = [...pass.results.slice(resultStart), ...(pass.unread?.slice(unreadStart) ?? [])];
  const skipped = outcomes.flatMap(result => result.harness && (result.outcome === 'held' || result.outcome === 'failed')
    ? [{ tool: result.harness, reason: result.message }] : []);
  if (!changed && !skipped.length) return;
  if (skipped.length) for (const event of told.events) event.skipped = skipped;
  if (changed) for (const said of [...told.named.keys(), ...pass.takenIn.filter(taken => taken.key === item.key)]) said.settingsChanged = changed;
  const mine = new Map(told.events.map(event => [event.id, event]));
  if (mine.size) await replaceHistory(pass.context, (await readHistory(pass.context)).map(event => mine.get(event.id) ?? event));
}

/** A kind's `follow` for one harness (Kind.follow), what it changed kept for the item's entries and notices. */
async function follow(pass: Pass, item: LibraryItem, harness: HarnessId, placed: boolean): Promise<Followed> {
  const done = await pass.kind.follow?.(pass.context, item, harness, placed) ?? {};
  if (done.changed) pass.followed.set(item.key, [...(pass.followed.get(item.key) ?? []), done.changed]);
  return done;
}

/** Writes the current version into one harness (Kind.write). True when it is there (carryOut notes it as applied). */
async function writeCopy(pass: Pass, item: LibraryItem, tool: HarnessId, here: Seen | undefined, adding = false): Promise<boolean> {
  const stopped = (message: string) => { pass.results.push({ item: item.name, harness: tool, outcome: 'held', message }); return false; };
  const content = await pass.kind.readVersion(pass.context, item.key, item.hash);
  if (!content) return stopped('This version is no longer in Central Knot’s store, so it can’t be written.');
  // A version this harness won't load is never written there; the copy it has stays (copyIn asks the same of the version it read).
  const wont = await pass.kind.refusesToLoad?.(pass.context, item, tool, content);
  if (wont) return stopped(wont);
  const wrote = await pass.kind.write(adding ? { ...pass.context, keepLeftOut: true } : pass.context, item, tool, here, content);
  if (wrote && 'stopped' in wrote) return stopped(wrote.stopped);
  if (wrote?.writtenOwn) {
    const map = pass.writtenOwn.get(item.key) ?? {};
    map[tool] = wrote.writtenOwn;
    pass.writtenOwn.set(item.key, map);
  }
  pass.writes++;
  const done = here ? {} : await follow(pass, item, tool, true);
  const switchedOff = !!done.off || !!pass.disk.switchedOff?.get(item.key)?.includes(tool);
  const off = done.off ? ` ${toolName(tool)}’s own settings keep it out, so it doesn’t load it.` : '';
  const next = switchedOff ? '' : reloadStep(tool, pass.kind.kind, pass.context.ways?.[tool]).text;
  const message = `${here ? 'Now has the current version' : 'Added'}${wrote?.said ? `, ${wrote.said}` : ''}.${done.changed ? ` ${done.changed}` : ''}${off}${next ? ` ${next}` : ''}`;
  pass.results.push({ item: item.name, harness: tool, outcome: 'written', replaced: here ? true : undefined, message, ...(switchedOff ? { switchedOff: true as const } : {}), ...(done.changed ? { settingsChanged: done.changed } : {}) });
  return true;
}

/** Removes one harness's copy (Kind.remove; its content and own part are kept already). True when it is gone. */
async function removeCopy(pass: Pass, item: LibraryItem, here: Seen): Promise<boolean> {
  const done = await pass.kind.remove(pass.context, item, here), where = toolName(here.tool);
  if (done !== 'removed') {
    // A save that landed between the read and the removal stays; the next pass keeps it as a version and removes it then.
    const message = typeof done === 'object' ? done.held : done === 'changed' ? `${where}’s copy changed just now, so it stays until the next look.` : `Could not remove ${where}’s copy yet. Central Knot will try again.`;
    pass.results.push({ item: item.name, harness: here.tool, outcome: done === 'failed' ? 'failed' : 'held', removal: true, message });
    return false;
  }
  pass.writes++;
  const followed = await follow(pass, item, here.tool, false);
  pass.results.push({ item: item.name, harness: here.tool, outcome: 'removed', message: `Removed.${followed.changed ? ` ${followed.changed}` : ''} Central Knot keeps it.`, ...(followed.changed ? { settingsChanged: followed.changed } : {}) });
  return true;
}

/**
 * Gives a harness back its own copy (`hash`, a version) over the one Central Knot applied there, or where it has none now, which
 * carryOut then no longer counts as applied: the harness's copy is its own again, as before the click this undoes. True when it is there;
 * when refused, says the harness keeps the copy it has (when one is there), and `remove` above releases `applied` at once.
 */
async function giveBackCopy(pass: Pass, item: LibraryItem, tool: HarnessId, here: Seen | undefined, hash: string): Promise<boolean> {
  const where = toolName(tool), result = (outcome: 'written' | 'held', message: string) => pass.results.push({ item: item.name, harness: tool, outcome, message });
  if (here?.hash === hash) { pass.results.push({ item: item.name, harness: tool, outcome: 'kept', message: `${where} keeps its own copy, as before.` }); return true; }
  const content = await pass.kind.readVersion(pass.context, item.key, hash);
  if (!content) { result('held', `${where}’s own copy is no longer in Central Knot’s store, so it can’t be given back${here ? '; it keeps the copy it has' : ''}.`); return false; }
  const refused = await pass.kind.write(pass.context, item, tool, here, content);
  if (refused && 'stopped' in refused) { result('held', `Couldn’t put ${where}’s own copy back${here ? ': it keeps the copy it has' : ''}.`); return false; }
  pass.writes++;
  if (pass.kind.dated) await pass.kind.dated(pass.context, item, tool, here, hash);
  const switchedOff = !!pass.disk.switchedOff?.get(item.key)?.includes(tool);
  pass.results.push({ item: item.name, harness: tool, outcome: 'written', message: `${where} has its own copy back, as before.`, ...(switchedOff ? { switchedOff: true as const } : {}) });
  return true;
}

// ---------- History ----------

/**
 * A deleted item has its Restore for History's days. carryOut tells History first for its own item, but a pass saves the whole record,
 * so another item's save in the same pass can carry a Delete to disk before that Delete's entry is told; a crash then would
 * leave the item with no row and no Restore. So each pass, before any click, gives every item deleted within History's
 * days that has no standing `deleted` entry (one not undone) that entry, dated when it was deleted.
 */
async function deletionsTold(pass: Pass) {
  const cutoff = historyCutoff(pass.context), prefix = pass.kind.historyPrefix;
  const recent = Object.values(pass.library.items).filter(item => item.deleted && Date.parse(item.deleted.at) >= cutoff);
  if (!recent.length) return;
  // A copy a pass removed later (`in-line`) is no Delete's entry: it has no Restore. Nor is an entry that says another kind's or another deletion's.
  const history = await readHistory(pass.context);
  const untold = recent.filter(item => !history.some(event => event.kind === 'deleted' && event.cause !== 'in-line' && !event.undoneBy
    && (event.of ?? pass.kind.kind) === pass.kind.kind && event.key === `${prefix}${item.key}` && event.deletionId === item.deleted!.id));
  await appendHistory(pass.context, untold.map(item => ({
    id: randomUUID(), at: item.deleted!.at, key: `${prefix}${item.key}`, of: pass.kind.kind, item: item.name, kind: 'deleted',
    ...(item.deleted!.id ? { deletionId: item.deleted!.id } : {}), losers: [], orderProved: true })));
}

/**
 * History's entries for one item's pass, made before anything of it is saved (carryOut): what was asked (with the harnesses
 * its plan writes or removes; not for a profile switch's clicks, which its own entry tells: PassOptions told), an edit taken
 * in, and a copy deleted by hand that turned it Off (these two are also notices, since no one asked for them); edits not
 * taken in that gave way, and a harness's own copies that gave way (`own-copy`). Then one rule for the rest, by what the pass
 * does and never why: a write or a removal that nothing above told gets its entry (cause `in-line`), whichever pass makes it
 * (a tool that came under management or was managed again, Automatic sync turned back on, a write held in an earlier pass):
 * an `on` for the copies written over, an `on` in one harness (`only`) for each copy put where there was none (unless the
 * caller told History first: PassOptions told), and an `off` (a `deleted` for a deleted item) for the copies removed. Each names the harnesses the plan writes or removes; one whose
 * write or removal is then held is taken out after (untell), so an entry left naming none goes, said in the pass's results,
 * and finished by a later pass, which names it then. A copy a harness managed again gives way with has its entry from
 * cameBack, which may concern an item outside this pass.
 */
function logItem(pass: Pass, item: LibraryItem, made: Plan, slot: Partial<Record<HarnessId, Seen>>, copies: Copies): Told {
  // The item as it is before the plan is carried out: the edit taken in is current only after this is told.
  const taken = made.takeIn ? slot[made.takeIn]!.hash : item.hash;
  const key = `${pass.kind.historyPrefix}${item.key}`, events: HistoryEvent[] = [], named: Told['named'] = new Map();
  // An Undo gives a harness its own copy back instead of removing what is there (syncItem): not a removal.
  const giveBack = pendingGiveBack(pass, item), gaveBack = made.remove.filter(tool => giveBack[tool]);
  // A harness whose folder can't be written (Disk.locked) is held before anything is written, so no entry names it: told and
  // taken out again, it would rewrite History in every pass while it stays so. Any other write or removal the pass then holds is
  // taken out after (untell).
  const can = (tools: HarnessId[]) => tools.filter(tool => !pass.disk.locked.has(tool));
  const did = { written: can(made.write), removed: can(made.remove.filter(tool => !giveBack[tool])) };
  // The copies a click takes over: each one Central Knot had not put there, which it writes over or counts as the item's.
  const tookFrom = [...(pass.asked.get(item.key)?.tookFrom ?? []), ...[...made.current, ...made.write].filter(tool => slot[tool] && item.applied[tool] === undefined).map(tool => ({ tool, hash: slot[tool]!.hash }))];
  /**
   * An entry; `writes`: those of its losers it names as written or removed (Told). `orderProved` is true but where an entry
   * says otherwise: the edit taken in, the one entry that chooses between edits (Plan orderProved).
   */
  const log = (fields: Omit<HistoryEvent, 'id' | 'at' | 'key' | 'item' | 'orderProved'> & { orderProved?: boolean }, writes: HarnessId[] = []) => {
    const event: HistoryEvent = { id: randomUUID(), at: now(), key, of: pass.kind.kind, item: item.name, orderProved: true, ...fields };
    if (event.kind === 'edit' || event.kind === 'conflict') {
      const excluded = item.except.filter(tool => pass.managed.includes(tool));
      if (excluded.length) event.nowExcept = excluded;
    }
    events.push(event);
    named.set(event, writes);
    return event.id;
  };
  const notice = (kind: ItemNotice['kind'], winner: HarnessId, losers: HarnessId[], history: string, writes: HarnessId[], orderProved = true, more = {}) => {
    const told: ItemNotice = { key, item: item.name, kind, winner, losers, orderProved, history, ...more };
    pass.notices.push(told);
    named.set(told, writes);
  };
  /** Each of these harnesses with what it held before the pass. */
  const before = (tools: HarnessId[]) => tools.map(tool => ({ tool, hash: slot[tool]?.hash ?? '' }));
  const asked = pass.asked.get(item.key), clicked = !!asked;
  // A profile switch's clicks are told in its own entry (PassOptions told).
  if (asked && pass.told) pass.asked.delete(item.key);
  else if (asked) {
    const { fill, addOnly: _addOnly, ...entry } = asked;
    // A switch's entry says the version it left (`taken`, once this pass is carried out), so its Undo is offered only while it still is.
    const switched = (entry.kind === 'on' || entry.kind === 'off') && !entry.winner ? { version: taken } : {};
    const filled = entry.scopeOn !== undefined ? [...did.written, ...did.removed] : !entry.losers && fill ? did[fill] : [];
    const held = pass.writeIn ? { writeIn: pass.writeIn } : {};
    const id = log({ ...entry, ...switched, ...held, losers: entry.losers ?? before(filled), ...(tookFrom.length ? { tookFrom } : {}), ...(gaveBack.length ? { gaveBack } : {}) }, filled);
    // What Synchronize everything took in is no click's: its notice says it, and no click's Undo undoes it.
    if (entry.cause === 'sync-everything') pass.takenIn.push({ key: item.key, name: item.name, foundIn: entry.foundIn ?? [], history: id });
    else pass.made.push(id);
    // A source's read names the entry that tells what it did to the item (PassResult sourced).
    const answered = pass.sourced.get(item.key);
    if (answered) answered.history = id;
    pass.asked.delete(item.key);
  }
  if (made.takeIn) {
    // The copies edited as well, which gave way to the latest edit: each is a version, and History can make it current.
    const others = made.keep.filter(kept => kept.from.how === 'edited').map(kept => kept.harness);
    const kind = others.length ? 'conflict' : 'edit';
    const written = did.written.filter(tool => !others.includes(tool));
    const id = log({ kind, winner: { tool: made.takeIn, hash: taken }, previous: item.hash, losers: before([...others, ...written]), orderProved: made.orderProved }, written);
    notice(kind, made.takeIn, others.length ? others : written, id, others.length ? [] : written, made.orderProved);
  }
  if (made.turnedOffBy) {
    const how = made.sharedWay ? { sharedWay: made.sharedWay } : {};
    const entry = { kind: 'off' as const, cause: 'deleted-by-hand' as const, winner: { tool: made.turnedOffBy, hash: taken }, losers: before(did.removed) };
    const id = log({ ...entry, ...how }, did.removed);
    // The tools that still read the shared copy (once only a link to it was deleted), which the notice names.
    const stillRead = pass.managed.filter(tool => { const copy = copies[tool]; return copy?.is === 'held' && !!copy.throughShared; });
    notice('deleted-by-hand', made.turnedOffBy, did.removed, id, did.removed, true, { ...how, ...(stillRead.length ? { stillRead } : {}) });
  }
  // Edits no pass had taken in that give way to the current version (Pull, Make current): each is a version, offered back here.
  const gaveWay = made.takeIn ? [] : made.keep.filter(kept => kept.from.how === 'edited').map(kept => kept.harness);
  if (gaveWay.length) log({ kind: 'kept-edit', losers: before(gaveWay) });
  // A harness's own copies that Central Knot never put there, which no click took over (a tool managed for the first time, or
  // installed later): each gave way to the current version, is a version now, and is offered back here.
  const theirs = clicked ? [] : made.keep.filter(kept => kept.from.how === 'was-in').map(kept => kept.harness);
  if (theirs.length) log({ kind: 'kept-edit', cause: 'own-copy', losers: before(theirs) });
  // The rest of what this pass writes over or removes, which nothing above told: each copy written over or removed was a
  // version of the item (or was kept as one above), and the entry says where.
  if (clicked) return { events, named };
  const told = new Set([...gaveWay, ...theirs, ...(pass.givingWay.get(item.key) ?? []).map(kept => kept.harness)]);
  const over = made.takeIn ? [] : did.written.filter(tool => slot[tool] && !told.has(tool));
  if (over.length) log({ kind: 'on', cause: 'in-line', losers: before(over) }, over);
  // Each copy put where there was none, one entry each, so its action takes that one copy out again (historyactions.ts); in a
  // pass whose caller told History first (PassOptions told), that entry says it.
  const added = made.takeIn || pass.told ? [] : did.written.filter(tool => !slot[tool]);
  for (const tool of added) log({ kind: 'on', cause: 'in-line', only: tool, losers: before([tool]) }, [tool]);
  const gone = made.turnedOffBy ? [] : did.removed;
  if (gone.length) log({ kind: item.deleted ? 'deleted' : 'off', cause: 'in-line', losers: before(gone) }, gone);
  return { events, named };
}

/**
 * What logItem told for one item: its entries, and for each entry and notice, the harnesses it names as written or removed
 * (`named`): the plan's, before the writes.
 */
interface Told { events: HistoryEvent[]; named: Map<HistoryEvent | ItemNotice, HarnessId[]> }

/**
 * Takes each harness whose write or removal was held (carryOut's answer) out of what History was told first for this item:
 * out of each entry and notice that names it as written or removed, dropping `alsoRead` when the write into the tool that
 * was turned on was held, and out of an Undo's copies given back (`gaveBack`). An `in-line` entry left naming no harness
 * told nothing that happened, and goes. The rest stays as told: the edits kept, the copies that gave way, and the copies a
 * click took over (`tookFrom`: its Undo gives each back once the write has landed).
 */
async function untell(pass: Pass, told: Told, held: HarnessId[], addedExcept?: HarnessId[]) {
  const before = JSON.stringify(told.events);
  // Undo must see the scope that actually landed. A scope-only click that added nothing has nothing to undo.
  const added = addedExcept && told.events.find(event => pass.made.includes(event.id));
  if (added && addedExcept) added.nowExcept = [...addedExcept];
  for (const [said, writes] of told.named) {
    const out = writes.filter(tool => held.includes(tool));
    if ('id' in said) {
      said.losers = said.losers.filter(loser => !out.includes(loser.tool));
      if (out.length) delete said.alsoRead;
    } else said.losers = said.losers.filter(tool => !out.includes(tool));
  }
  for (const event of told.events) {
    const gaveBack = event.gaveBack?.filter(tool => !held.includes(tool));
    if (gaveBack?.length) event.gaveBack = gaveBack; else delete event.gaveBack;
  }
  if (JSON.stringify(told.events) === before) return;
  const gone = new Set(told.events.filter(event => event.cause === 'in-line' && !event.losers.length).map(event => event.id));
  if (added?.exceptOnly && added.wasExcept && added.nowExcept && sameTools(added.wasExcept, added.nowExcept) && !added.losers.length) {
    gone.add(added.id);
    pass.made = pass.made.filter(id => id !== added.id);
  }
  const mine = new Map(told.events.map(event => [event.id, event]));
  told.events = told.events.filter(event => !gone.has(event.id));
  const history = await readHistory(pass.context);
  await replaceHistory(pass.context, history.filter(event => !gone.has(event.id)).map(event => mine.get(event.id) ?? event));
}

/**
 * Each item of a kind as History's actions are decided on it (historyactions.ts EntryItem): its record, and what the managed tools
 * hold of it now, from the look a pass makes (lookFor): the tools whose copy holds an edit no pass has taken in (library.ts
 * pendingEdits). A History entry names its item by key (an MCP server's entries from before the library: its name as written).
 */
export async function itemsNow<C, E extends Seen, D extends Disk<E>>(kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[]) {
  const { look, problem } = await lookFor(kind, context, tools), recorded = look.recorded.ids;
  const of = (entry: HistoryEvent) => {
    const item = look.library.items[itemKey(entry.key.slice(kind.historyPrefix.length))];
    const linked = linkedSource(item, recorded) ? { linked: true as const } : {};
    return { item, now: { managed: tools, pending: item && !item.deleted ? pendingChanges(plan(item, copiesOf(look, item))) : [], ...linked } };
  };
  return { of, look, problem };
}

/**
 * History entries' own actions (Kind.historyAction says which click each is, from the entry and its item now: itemsNow), run as
 * those clicks in one pass of the kind; each entry is marked done by the entry its click made (`undid`: entry, then that one). An
 * entry with nothing left to do is passed over. `version`: one of an entry's version choices ("Use Codex’s") instead of its own
 * action, which leaves the entry open: its other choices still stand. A harness an entry wrote, removed or took a copy from that
 * isn't managed now is left as it is, and the results say so. `wanted`: run an entry's action only where this says so, worked
 * out on the action as it is now (Settings' added line: everything.ts undoAdded); each other entry found is `passed` over too.
 * History's one button runs restore; Synchronize everything's one Undo and its Restore run several (everything.ts).
 */
export async function restoreAll<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[], eventIds: string[], version?: string,
  wanted: (past: HistoryEvent, change: Change) => boolean = () => true, ruleUndo = false,
): Promise<PassResult & { undid: Map<string, string>; passed: string[] }> {
  const undid = new Map<string, string>(), about = await itemsNow(kind, context, tools);
  if (about.problem) return { stopped: about.problem, results: [], writes: 0, reloads: [], undid, passed: [] };
  const found = (await readHistory(context)).filter(event => eventIds.includes(event.id));
  const asked = found.flatMap(past => {
    const { item, now } = about.of(past), action = kind.historyAction(past, item, now, version);
    if (!action || !wanted(past, action.change)) return [];
    const from = past.foundFrom?.length ? past.foundFrom : foundCopies(about.look, action.change.key, []).filter(copy => foundIn(past).includes(copy.tool)).map(copy => ({ harness: copy.tool, where: copyWhere(about.look, action.change.key, copy) }));
    const change = ruleUndo && action.change.deleted === true
      ? { ...action.change, ruleUndo: { from, ...(action.change.giveBack ? { giveBack: { ...action.change.giveBack } } : {}) } }
      : action.change;
    return [{ past, change }];
  });
  const passed = found.filter(past => !asked.some(each => each.past === past)).map(past => past.id);
  if (!asked.length) return { results: [], writes: 0, reloads: [], undid, passed };
  // Entries a pass held to one tool made (HistoryEvent writeIn: a tool's line's switch, a plugin's items run held to one tool):
  // their Undo writes where they did, with the tools reading its folder, and is recorded so in turn.
  const writeIn = asked.every(({ past }) => past.writeIn && past.writeIn === asked[0]!.past.writeIn) ? asked[0]!.past.writeIn : undefined;
  const done = await runPass(kind, context, tools, asked.map(({ change }) => (writeIn ? { ...change, writeIn } : change)),
    { only: new Set(asked.map(({ change }) => change.key)), ...(writeIn ? { writeIn, readersToo: true as const } : {}) });
  const away = asked.flatMap(({ past }) => [...new Set([...past.losers, ...(past.tookFrom ?? [])].map(copy => copy.tool))]
    .filter(tool => !kind.harnesses(tools).includes(tool) && kind.harnesses([tool]).length).sort(byToolOrder)
    .map((tool): DestinationResult => ({ item: past.item, harness: tool, outcome: 'held', message: notManagedHere(tool) })));
  if (!done.stopped) done.results.push(...away);
  if (!done.made?.length || version) return { ...done, undid, passed };
  const history = await readHistory(context), made = history.filter(event => done.made!.includes(event.id));
  for (const { past, change } of asked) {
    const by = made.find(event => event.key === `${kind.historyPrefix}${change.key}`);
    if (by) { history.find(event => event.id === past.id)!.undoneBy = by.id; undid.set(past.id, by.id); }
  }
  await replaceHistory(context, history);
  return { ...done, undid, passed };
}

/** One History entry's action (restoreAll for one entry), or why it has nothing left to do. */
export async function restore<C, E extends Seen, D extends Disk<E>>(
  kind: Kind<C, E, D>, context: ShareContext, tools: readonly HarnessId[], eventId: string, version?: string,
): Promise<PassResult> {
  const { undid: _undid, passed: _passed, ...done } = await restoreAll(kind, context, tools, [eventId], version);
  if (done.stopped || done.made?.length || done.results.length) return done;
  return { stopped: `That change has nothing left to undo: the ${kind.words.item} is as that would leave it.`, results: [], writes: 0, reloads: [] };
}

// ---------- Clicks, and what Pull brings ----------

type Refuse = (message: string, more?: Partial<DestinationResult>) => void;

/**
 * One click on an item, recorded on it; the same pass then applies it. A click that can't be taken is said in the results
 * (`unchanged`) and changes nothing.
 */
async function click(pass: Pass, asked: Change) {
  const known = pass.library.items[asked.key];
  const item = known && !known.deleted ? known : undefined;
  const name = known?.name ?? asked.key;
  const refuse: Refuse = (message, more = {}) => { pass.results.push({ item: name, outcome: 'held', unchanged: true, message, ...more }); };
  // A plugin's click on its item is taken only while the item is linked to that plugin: one let go is the person's own.
  if (asked.forPlugin && known?.source !== asked.forPlugin) return;
  const heldTarget = item ?? (asked.deleted === false ? known : undefined);
  const recordHold = heldTarget && pluginsRecordHold(heldTarget, pass.recorded);
  if (recordHold) return refuse(recordHold);
  const before = asked.scopeFrom;
  const changedScope = before !== undefined && (before === null ? !!item : !item || !sameTools(before, item.except));
  const stale = changedScope || (asked.seenOn !== undefined && !!item?.on !== asked.seenOn);
  if (stale) return refuse(`${name} changed since the page was read. Nothing was changed; read again.`);
  const hasCopy = (tool: HarnessId) => pass.disk.byKey.get(asked.key)?.[tool] ?? pass.disk.outside?.get(asked.key)?.[tool];
  if (asked.addOnly) {
    const adding = pass.managed.filter(tool => !asked.except.includes(tool) && !(item ? wantedIn(item, tool) : hasCopy(tool)));
    if (pass.kind.kind !== 'skill' || before === undefined || !asked.on || !sameTools(adding, asked.addOnly)) {
      return refuse(`Destinations for ${name} changed. Read the skill again before adding it.`);
    }
    for (const tool of asked.addOnly) {
      const why = unseenIn(pass.disk, tool, asked.key);
      if (why) return refuse(why);
      if (known?.applied[tool] !== undefined || hasCopy(tool)) {
        return refuse(`${toolName(tool)}’s copy changed since the page was read. Nothing was changed. Read it again.`);
      }
    }
  }
  if (before !== undefined && (!item || item.on === asked.on || asked.addOnly)) {
    if (item?.source && pass.recorded.plugins.some(plugin => plugin.id === item.source)) return refuse('This item now follows a plugin. Read it again.');
    if (item && asked.seenOn !== undefined) {
      const why = selectionBlocked(pass, { ...item, on: asked.on, except: asked.except });
      if (why) return refuse(why);
    }
  }
  // An Undo that gives a harness its own copy back waits, as Add does, while that copy is held back (library.ts THE SHARED FOLDER).
  const waits = Object.keys(asked.giveBack ?? {}).map(harness => pass.disk.holdsBack?.get(`${harness}:${asked.key}`)).find(Boolean);
  if (waits) return refuse(`${waits} It can be undone once the folder is back.`);
  if (asked.giveBack && before !== undefined) {
    for (const tool of Object.keys(asked.giveBack) as HarnessId[]) {
      const reason = !pass.managed.includes(tool) ? notManagedHere(tool) : unseenIn(pass.disk, tool, asked.key) ?? pass.disk.locked.get(tool)?.why;
      if (reason) return refuse(`${reason} Undo can return ${toolName(tool)}’s own copy once it’s available.`);
    }
  }
  if (asked.giveBack) pass.giveBack.set(asked.key, asked.giveBack);
  if (asked.deleted === false) {
    if (!known?.deleted) return;
    delete known.deleted;
    delete known.stagedByPutOnly;
    pass.asked.set(known.key, { kind: 'restored', fill: 'written' });
  } else if (!item) {
    if (asked.on) await addClicked(pass, asked, refuse);
    // A Delete of an item no longer in Central Knot (deleted meanwhile: another click, a Pull) is said, never passed over.
    else if (asked.deleted) refuse(`${name} wasn’t deleted: it is no longer in Central Knot.`);
  } else if (asked.deleted) {
    const id = randomUUID();
    item.deleted = { at: now(), id, ...(asked.ruleUndo ? { ruleUndo: asked.ruleUndo } : {}) };
    pass.asked.set(item.key, { kind: 'deleted', fill: 'removed', deletionId: id });
  } else if (asked.untake) await untake(pass, item, asked, refuse);
  else if (asked.version) await makeCurrent(pass, item, asked.version, refuse, asked.seen);
  // A copy is chosen only when a found item is taken in: one in the library is at its current version in every harness.
  else if (asked.use) refuse(`${name} is in Central Knot already, so there is no copy to choose. Make one of its versions current instead.`);
  else if (asked.keepOwn && asked.on && asked.writeIn && !asked.except.includes(asked.writeIn) && item.applied[asked.writeIn] === undefined
    && hasCopy(asked.writeIn)) {
    pass.results.push({ harness: asked.writeIn, item: item.name, outcome: 'held', message: `${toolName(asked.writeIn)} has its own copy, so it stays as it is.` });
    if (item.on && !item.except.includes(asked.writeIn)) {
      turn(pass, item, { ...asked, except: [...new Set([...asked.except, asked.writeIn])] });
    }
  } else turn(pass, item, asked);
  const clicked = pass.asked.get(asked.key);
  if (asked.addOnly?.length && clicked) {
    clicked.addOnly = asked.addOnly;
    clicked.nowExcept = asked.except;
    if (item) item.except.push(...asked.addOnly);
  }
}

/**
 * The switches: the item On or Off (recording changed keep-outs for a person's switch and Put only's), or harnesses kept out or let in: one
 * (`only`), or several managed ones at once (`exceptOnly`, with the keep-outs before and after: a profile switch's Undo).
 * Records `alsoRead` when a person's switch turns the item on in one managed harness alone and `disk.readers` names readers for it.
 * A click held to one harness (Change writeIn) on an item that stays On moves that harness's keep-out alone: another's in the
 * click, read by the page before this pass, is not the click's.
 */
function turn(pass: Pass, item: LibraryItem, asked: Change) {
  const was = { on: item.on, except: item.except }, heldTo = asked.writeIn && was.on && asked.on ? asked.writeIn : undefined;
  const except = heldTo ? [...was.except.filter(tool => tool !== heldTo), ...(asked.except.includes(heldTo) ? [heldTo] : [])] : asked.except;
  Object.assign(item, { on: asked.on, except: [...except] } satisfies Partial<LibraryItem>);
  if (asked.unplaced) item.unplaced = true;
  else if (item.on) delete item.unplaced;
  const out = item.except.filter(tool => !was.except.includes(tool));
  const back = was.except.filter(tool => !item.except.includes(tool));
  if (!asked.forPlugin && !pass.told && (was.on !== item.on || out.length > 0 || back.length > 0)) delete item.stagedByPutOnly;
  const keptOuts = { wasExcept: [...was.except], nowExcept: [...item.except] };
  if (was.on !== item.on) {
    const entry: Asked = item.on ? { kind: 'on', cause: 'switch', fill: 'written' } : { kind: 'off', cause: 'switch', fill: 'removed' };
    if ((!asked.forPlugin || asked.putOnly) && (out.length || back.length)) Object.assign(entry, keptOuts);
    if (item.on && !asked.forPlugin) {
      const onlyIn = pass.managed.filter(tool => !item.except.includes(tool));
      const alsoRead = onlyIn.length === 1 ? pass.disk.readers?.(item, onlyIn[0]!) : undefined;
      if (alsoRead?.length) entry.alsoRead = alsoRead;
    }
    if (asked.writeIn) entry.writeIn = asked.writeIn;
    pass.asked.set(item.key, entry);
    return;
  }
  // Several managed harnesses at once: one entry with the keep-outs before and after; else the one changed, a managed one first.
  const moved = [...out, ...back].filter(tool => pass.managed.includes(tool)), only = moved[0] ?? out[0] ?? back[0];
  const line = asked.writeIn ? { writeIn: asked.writeIn } : {};
  // An explicit selection also covers tools not managed yet. Its Undo must restore those exclusions even if just one tool moved here.
  if (only && asked.scopeFrom !== undefined) pass.asked.set(item.key, { kind: out.length ? 'off' : 'on', cause: 'switch',
    exceptOnly: true, scopeOn: item.on, ...keptOuts });
  else if (moved.length > 1) pass.asked.set(item.key, { kind: out.length ? 'off' : 'on', cause: 'switch', exceptOnly: true, ...keptOuts, ...line, fill: out.length ? 'removed' : 'written' });
  else if (only && out.includes(only)) pass.asked.set(item.key, { kind: 'off', cause: 'switch', only, ...line, fill: 'removed' });
  else if (only) pass.asked.set(item.key, { kind: 'on', cause: 'switch', only, ...line, fill: 'written' });
}

// A restricted choice must have a possible destination. Don't remove existing copies in favour of an unreadable
// or incompatible tool. All tools is a standing rule, even if none of today's tools can take this version.
function selectionBlocked(pass: Pass, item: Wanted): string | undefined {
  if (!item.except.length) return undefined;
  const selected = pass.managed.filter(tool => !item.except.includes(tool));
  if (!selected.length) return 'Choose at least one managed tool.';
  for (const tool of selected) {
    const conflict = pass.disk.differentCopy?.(item, tool);
    if (conflict) return conflict;
  }
  const issues = selected.map(tool => unseenIn(pass.disk, tool, item.key)
    ?? pass.disk.refuses?.(item, tool) ?? pass.disk.locked.get(tool)?.why);
  return issues.every(Boolean) ? issues.join(' ') : undefined;
}

/** What a click's refusal says, by why the take-in table leaves the key found; a click meets only these (library.ts takeInAnswer). */
const refusedAdd: Partial<Record<LeftFound, string>> = {
  'no-copy': 'No tool has a copy of it to take in any more.',
  'choice-changed': 'The copy you chose changed since you chose it. Nothing was changed; choose again.',
};

/**
 * A click on a found item's Add, as the take-in table's click column answers it (library.ts takeInAnswer): taken in, from the
 * one content or the copy chosen (`use`, as seen: `useHash`); a wait for a choice of copy, said as such; or refused.
 */
async function addClicked(pass: Pass, asked: Change, refuse: Refuse) {
  // A destination picker chooses where a copy goes, independently of where it came from. Read every source, but only
  // take ownership inside the selection (takeIn). A tool outside it keeps its original, unmanaged copy.
  const excludedSources = asked.scopeFrom === null ? [] : asked.except;
  const found = foundKey(pass, asked.key, excludedSources), answer = takeInAnswer('click', found, asked.use && { harness: asked.use, hash: asked.useHash });
  if ('take' in answer) {
    if (asked.scopeFrom === null) {
      if (asked.useHash && answer.take.hash !== asked.useHash) return refuse(refusedAdd['choice-changed']!, { chooseAgain: true });
      const first = foundCopies(pass, asked.key, []).find(copy => copy.tool === answer.take.harness)!;
      const why = selectionBlocked(pass, { key: asked.key, name: first.name, on: true, except: asked.except, hash: first.hash, applied: {} });
      if (why) return refuse(why);
    }
    // takeIn saves the new item before syncItem can attempt any placement.
    return takeIn(pass, asked.key, answer, asked.addOnly ? [...asked.except, ...asked.addOnly] : asked.except, 'click');
  }
  if ('wait' in answer) {
    pass.results.push({ item: foundCopies(pass, asked.key, excludedSources)[0].name, outcome: 'held', differs: true, message: 'Copies differ. Choose which copy to use.' });
    return;
  }
  refuse(answer.leave === 'held-back' ? `${found.heldBack!} It can be added once the folder is back.` : refusedAdd[answer.leave] ?? '', answer.leave === 'choice-changed' ? { chooseAgain: true } : {});
}

/**
 * Synchronize everything (library.ts FOUND, the rule's column): each found key it may take is taken in as a click on Add would
 * take it, and this same pass then applies it. A key it leaves stays found, its row saying why; one left for the settle window
 * brings the next pass soon (`settling`, as a copy missing just now does). Nothing is recorded about what it leaves.
 */
async function takeInByRule(pass: Pass) {
  for (const key of foundKeys(pass)) {
    const answer = takeInAnswer('rule', foundKey(pass, key), undefined, pass.settle), was = pass.library.items[key];
    if ('leave' in answer && answer.leave === 'settling') pass.settle!.settling = true;
    if (!('take' in answer)) continue;
    // A copy saved again while it is kept (its store refuses it, CK_CHANGED) is put back as it was and waits for the next pass;
    // the keys taken in before it stay taken in, each with its entry. Any other failure ends the pass, which says so.
    const before = was && structuredClone(was);
    try { await takeIn(pass, key, answer, [], 'rule'); }
    catch (error) {
      if (errorCode(error) !== 'CK_CHANGED') throw error;
      if (before) pass.library.items[key] = before; else delete pass.library.items[key];
      pass.settle!.settling = true;
    }
  }
}

/** The keys a managed harness has a copy of (its own, or one it has another way) that the library has no live item for. */
const foundKeys = (pass: Pass) => [...new Set([...pass.disk.byKey.keys(), ...(pass.disk.outside?.keys() ?? [])])]
  .filter(key => !pass.library.items[key] || pass.library.items[key].deleted).sort();
/** Each found key the pass leaves found (foundKeys), with the hash of each copy it would be taken in from (foundCopies), by harness. */
const foundNow = (pass: Pass) => Object.fromEntries(foundKeys(pass)
  .map(key => [key, Object.fromEntries(foundCopies(pass, key, []).map(copy => [copy.tool, copy.hash]))]));

/**
 * Takes a found item into the library, On, from the copy the take-in table answered: the one content every harness holds, or
 * the copy the person chose. The other copies become versions as the pass writes over them. An item deleted from Central Knot
 * before is the same item again, its earlier versions with it but linked to no source (only a click comes here for one). `except`: harnesses a click
 * keeps it out of. History's entry is an Add's (the rule's says so), with the harnesses it was found in (`foundIn`: its Undo is
 * offered only while each still holds its copy, historyactions.ts takeInHeld; the rule's notice names them).
 */
async function takeIn(pass: Pass, key: string, answer: { take: FoundCopy; chosen: boolean }, except: HarnessId[], by: TakenBy) {
  const copies = foundCopies(pass, key, []), source = copies.find(entry => entry.tool === answer.take.harness)!;
  const found = copies.filter(entry => !except.includes(entry.tool));
  const item = pass.library.items[key] ?? newItem(key, source.name);
  Object.assign(item, { on: true, except: [...except], name: source.name } satisfies Partial<LibraryItem>);
  delete item.deleted; delete item.unplaced; delete item.stagedByPutOnly;
  // Taken in from a tool, it is no longer a source's: the next read links it again only as a name the library has (library.ts A SOURCE).
  delete item.source; delete item.seen;
  pass.library.items[key] = item;
  const from: Origin = { how: answer.chosen ? 'chosen' : 'found', harness: source.tool };
  await setCurrent(pass.shelf, item, { hash: source.hash, at: versionAt(source.at), from }, pass.kind.contentOf(source));
  const winner = { tool: source.tool, hash: source.hash };
  const gaveWay = found.filter(entry => entry.hash !== source.hash).map(entry => ({ tool: entry.tool, hash: entry.hash }));
  const foundIn = [...new Set([...found.map(entry => entry.tool), source.tool])], foundFrom: RuleUndoOrigin[] = found.map(entry => ({ harness: entry.tool, where: copyWhere(pass, key, entry) }));
  // A copy found in a tool that has the item through a plugin too (Disk.viaPlugin) is taken over, kept as a version where it differs
  // from the one taken in; syncItem puts it on record, and the next pass removes it, so that tool keeps the plugin's alone.
  const beside = found.filter(entry => pass.disk.viaPlugin?.(item, entry.tool));
  for (const entry of beside.filter(copy => copy.hash !== source.hash)) {
    await keepVersion(pass.shelf, item, { hash: entry.hash, at: versionAt(entry.at), from: { how: 'was-in', harness: entry.tool, replacedBy: source.hash } }, pass.kind.contentOf(entry));
  }
  const origins = { foundIn, ...(except.length ? { nowExcept: [...except] } : {}),
    ...(beside.length ? { tookFrom: beside.map(entry => ({ tool: entry.tool, hash: entry.hash })) } : {}) };
  if (answer.chosen) pass.asked.set(key, { kind: 'chosen', winner, losers: gaveWay, ...origins });
  else pass.asked.set(key, { kind: 'on', cause: by === 'click' ? 'found' : 'sync-everything', winner, fill: 'written', ...(by === 'rule' ? { foundFrom } : {}), ...origins });
}

/** Synchronize everything's one notice for a pass: how many it took in, by name and key, and the tools they were found in. */
function takenInNotice(taken: Pass['takenIn']): TakenInNotice {
  const from = [...new Set(taken.flatMap(entry => entry.foundIn))].sort(byToolOrder);
  const settingsChanged = taken.flatMap(entry => entry.settingsChanged ?? []);
  return { kind: 'taken-in', items: taken.map(entry => entry.name), keys: taken.map(entry => entry.key), from, history: taken[0].history, histories: taken.map(entry => entry.history), ...(settingsChanged.length ? { settingsChanged } : {}) };
}

/**
 * Makes an earlier version current: a new version (library.ts setCurrent), which the pass then applies like any other. `seen`:
 * History's Undo of a Replace or a Merge puts back the source's version the item had taken before it (types.ts Change seen);
 * its entry records the one it replaced, so the Undo of that Undo puts it back in turn. Any Undo that carries `seen` and asks
 * for the version already current (Keep mine's; a Replace's or a Merge's once that version is current again) moves only `seen`
 * back (library.ts KEEP MINE), and its entry says so (previous = version).
 */
async function makeCurrent(pass: Pass, item: LibraryItem, version: string, refuse: Refuse, seen?: string) {
  const previous = item.hash, before = item.seen, puts = seen !== undefined && !!item.source;
  if (version === item.hash && puts) {
    item.seen = seen;
    delete item.stagedByPutOnly;
    pass.asked.set(item.key, { kind: 'current', previous, version, seen: before });
    return;
  }
  const content = item.versions.some(known => known.hash === version) ? await pass.kind.readVersion(pass.context, item.key, version) : undefined;
  if (!content) return refuse('That version is no longer in Central Knot’s store, so it can’t be made current.');
  if (version === item.hash) return refuse(`${item.name} is at that version already.`);
  if (puts) item.seen = seen;
  delete item.stagedByPutOnly;
  await setCurrent(pass.shelf, item, { hash: version, at: now(), from: { how: 'made-current' } }, content);
  pass.asked.set(item.key, { kind: 'current', previous, version, fill: 'written', ...(puts && before !== undefined ? { seen: before } : {}) });
}

/**
 * The Undo of a take (library.ts TAKE; Change untake): his version made current again where it isn't (makeCurrent), then the item
 * his own, unlinked, On or Off and kept out as before the take. Each tool the take let go is put back as it was (what was applied
 * there) where its copy is still the one it held then (`untake`), or where it isn't managed; a managed tool whose copy changed
 * since keeps it as its own, kept out, said in the results. The plan gives each tool its copy as before. Its entry is a 'current'.
 */
async function untake(pass: Pass, item: LibraryItem, asked: Change, refuse: Refuse) {
  const previous = item.hash, now = pass.disk.byKey.get(item.key) ?? {}, kept: HarnessId[] = [];
  if (asked.version && asked.version !== item.hash) await makeCurrent(pass, item, asked.version, refuse);
  if (asked.version && asked.version !== item.hash) return;
  delete item.source; delete item.seen; delete item.stagedByPutOnly;
  for (const [tool, hash] of Object.entries(asked.untake ?? {}) as [HarnessId, string][]) {
    if (pass.managed.includes(tool) && now[tool]?.hash !== hash) kept.push(tool); else item.applied[tool] = hash;
  }
  for (const tool of kept) pass.results.push({ item: item.name, harness: tool, outcome: 'held', message: `${toolName(tool)}’s copy was changed since, so it stays as it is, kept out.` });
  Object.assign(item, { on: asked.on, except: [...new Set([...asked.except, ...kept])] } satisfies Partial<LibraryItem>);
  pass.asked.set(item.key, { kind: 'current', cause: 'plugin-taken', previous, version: item.hash, fill: 'written' });
}

/**
 * The let-go row (library.ts A PLUGIN) for every item of this kind linked to a recorded plugin, in every pass: each such plugin's
 * table, carried out by fromSourceStep, with a read that holds nothing, so only an item changed here is answered (`let-go`) and
 * the rest wait for the plugin's own reads. Nothing joins the pass's scope: letting go writes no tool.
 */
async function letGo(pass: Pass, { ids, plugins }: Recorded) {
  for (const entry of plugins) {
    if (!Object.values(pass.library.items).some(item => item.source === entry.id && !item.deleted)) continue;
    await fromSourceStep(pass, { id: entry.id, link: pluginLink(entry.plugin, entry.marketName), commitAt: '', whole: false, names: new Map(),
      plugin: { on: entry.on, outOf: [], into: [] }, kind: pass.kind.kind, mergeWith: pass.kind.merge, recorded: ids });
  }
}

/**
 * A source read on a click or by the daily check (library.ts A SOURCE: sourceAnswers, a fromSource answer for every name it holds
 * and every item linked to it, told what the managed tools hold of each item now: copiesOf), carried out: made Off (`make`),
 * linked (`link`, its content recorded as a version from the source where it has none; `same` only moves `seen` on), its
 * content made current (`update`, Replace's dated by its click), merged into the current version (`merge`: mergeIn), S kept
 * beside the current version (`keep`: keepMine), a plugin's taken over his of that name (`take`), or turned Off with its link let
 * go (`drop`); `wait` changes nothing. Where it is
 * made, linked or made current, a tool's own part the source's read holds is kept for each tool the item keeps none for
 * (library.ts A SOURCE, each tool's own fields). Each change a person sees is History's entry with the source's `link`: an `off`
 * (cause `source`) for one made, an `edit` for one made current (a Replace's with `seen` as it was; a Merge's with cause
 * `source-merged`), an `edit` for one kept (cause `source-kept`), an `off` (cause `source-dropped`) for one dropped. No
 * harness is written here: the plan after it applies the current version where the item is On, and takes in a tool's edit no
 * pass had taken in. What it did to each item is told with whether the item is On then (PassResult sourced `on`). Answers the
 * keys it answered for: the pass's scope.
 */
async function fromSourceStep(pass: Pass, read: SourceRead<unknown>): Promise<Set<string>> {
  const clicked = { bringBack: read.bringBack, replace: read.replace, merge: read.merge, keep: read.keep, take: read.take };
  // A name a plugin makes arrives with its On, kept out of each tool it is not in now and each with a copy of that name (A PLUGIN).
  const outOf = (key: string) => read.plugin && [...new Set([...read.plugin.outOf, ...firstPlacedOut(pass.disk, pass.managed, key)])].sort(byToolOrder);
  const answers = sourceAnswers(pass.library.items, read, read.recorded, { ...clicked, copies: item => copiesOf(pass, item) });
  const origin: Origin = { how: 'source', link: read.link }, link = read.link;
  for (const [key, answer] of answers) {
    const item = pass.library.items[key], entry = read.names.get(key);
    if (item && !item.deleted && pluginsRecordHold(item, pass.recorded)) continue;
    if (answer !== 'nothing' && answer !== 'same') pass.sourced.set(key, { key, name: entry && 'name' in entry ? entry.name : item?.name ?? key, answer });
    // Merge asked, and the table left it waiting: a tool's copy still holds a change (library.ts MERGE).
    if (answer === 'wait' && read.merge?.has(key)) pass.sourced.get(key)!.merge = 'unsettled';
    if (answer === 'drop' && item) {
      item.on = false;
      delete item.source; delete item.seen;
      pass.asked.set(key, { kind: 'off', cause: 'source-dropped', link, fill: 'removed' });
    }
    // Told here, not by the item's own pass: an item let go may be outside this pass's scope (letGo), and nothing is written.
    if (answer === 'let-go' && item) {
      delete item.source; delete item.seen; delete item.stagedByPutOnly;
      // On, it is kept where it is: out of each managed tool with no copy of it now (library.ts A PLUGIN); Off, its except stays.
      if (item.on) item.except = [...new Set([...item.except, ...pass.managed.filter(tool => !pass.disk.byKey.get(key)?.[tool] && !unseenIn(pass.disk, tool, key))])].sort(byToolOrder);
      const history = randomUUID();
      await appendHistory(pass.context, [{ id: history, at: now(), key: `${pass.kind.historyPrefix}${key}`, of: pass.kind.kind, item: item.name, kind: 'edit', cause: 'own-now', previous: item.hash, version: item.hash, link, losers: [], orderProved: true }]);
      pass.notices.push({ kind: 'let-go', key, item: item.name, link, history });
    }
    // Only a name with content is made, linked or made current.
    if (!entry || !('hash' in entry)) continue;
    if (answer === 'make') {
      const made = item ?? newItem(key, entry.name), except = outOf(key);
      Object.assign(made, { on: !!read.plugin?.on, name: entry.name, source: read.id, seen: entry.hash, ...(except ? { except } : {}) } satisfies Partial<LibraryItem>);
      delete made.deleted; delete made.unplaced;
      if (read.stagedByPutOnly && !item) made.stagedByPutOnly = true;
      else delete made.stagedByPutOnly;
      pass.library.items[key] = made;
      if (made.hash !== entry.hash) await setCurrent(pass.shelf, made, { hash: entry.hash, at: read.commitAt, from: origin }, entry.content);
      // Made On by a pass held to one tool, it is on in that tool alone so far: its entry says so (`only`), as a switch's would.
      pass.asked.set(key, made.on ? { kind: 'on', cause: 'source', link, fill: 'written', ...(pass.writeIn ? { only: pass.writeIn } : {}) } : { kind: 'off', cause: 'source', link });
      await keepSourceOwn(pass, made, entry);
    } else if (answer === 'link' || answer === 'same') {
      Object.assign(item!, { source: read.id, seen: entry.hash } satisfies Partial<LibraryItem>);
      // Linked as the same content: recorded as a version from the source, so its row can say when the source removes it (library.ts removedBy).
      if (answer === 'link' && !fromLinkSinceTakeIn(item!, read.link)) await setCurrent(pass.shelf, item!, { hash: entry.hash, at: read.commitAt, from: origin }, entry.content);
      await keepSourceOwn(pass, item!, entry);
    } else if (answer === 'update') {
      const previous = item!.hash, before = item!.seen, replace = !!read.replace?.has(key);
      Object.assign(item!, { source: read.id, seen: entry.hash } satisfies Partial<LibraryItem>);
      if (replace) delete item!.stagedByPutOnly;
      await setCurrent(pass.shelf, item!, { hash: entry.hash, at: replace ? now() : read.commitAt, from: origin }, entry.content);
      pass.asked.set(key, { kind: 'edit', cause: 'source', previous, version: entry.hash, link, fill: 'written', ...(replace ? { seen: before } : {}) });
      await keepSourceOwn(pass, item!, entry);
    } else if (answer === 'merge') pass.sourced.get(key)!.merge = await mergeIn(pass, item!, entry, read);
    else if (answer === 'keep') await keepMine(pass, item!, entry, read);
    else if (answer === 'take') await take(pass, item!, entry, read);
  }
  for (const [key, said] of pass.sourced) if (pass.library.items[key]?.on) said.on = true;
  await saveIfChanged(pass);
  return new Set(answers.keys());
}

/**
 * Take (library.ts TAKE), for an item of his the table answered `take`: in its click's tool only (`into`), and only where that tool
 * can hold the plugin's version (takeHeld: else nothing changes, and the sourced answer says why). The plugin's version current,
 * his kept among the versions, the item linked with the plugin's On and kept out of every other tool. Each other tool it was
 * applied in, managed or not, is let go, the copy it held recorded for the Undo (`took.copies`: what was applied, where it can't
 * be read). Where the click's tool holds other than his current version, that copy is let go too, so the plan keeps it and logItem
 * names it (`tookFrom`) for the Undo to give back. The entry (an `edit`, cause `plugin-taken`) records his On and `except`.
 */
async function take(pass: Pass, item: LibraryItem, there: { hash: string; content: unknown; own?: Partial<Record<HarnessId, string>> }, read: SourceRead<unknown>) {
  const into = read.plugin?.into ?? [], previous = item.hash, at = (tool: HarnessId) => pass.disk.byKey.get(item.key)?.[tool]?.hash;
  for (const tool of into) { const held = await takeHeld(pass, item, tool, there.content); if (held) { pass.sourced.get(item.key)!.held = held.why; return; } }
  const letGo = (Object.keys(item.applied) as HarnessId[]).filter(tool => !into.includes(tool));
  const took = { on: item.on, except: item.except, copies: Object.fromEntries(letGo.map(tool => [tool, at(tool) ?? item.applied[tool]!])) };
  for (const tool of [...letGo, ...into.filter(tool => (at(tool) ?? previous) !== previous)]) delete item.applied[tool];
  Object.assign(item, { on: !!read.plugin?.on, except: harnessIds.filter(tool => !into.includes(tool)), source: read.id, seen: there.hash } satisfies Partial<LibraryItem>);
  delete item.unplaced; delete item.stagedByPutOnly;
  await setCurrent(pass.shelf, item, { hash: there.hash, at: read.commitAt, from: { how: 'source', link: read.link } }, there.content);
  pass.asked.set(item.key, { kind: 'edit', cause: 'plugin-taken', previous, version: there.hash, link: read.link, fill: 'written', took });
  await keepSourceOwn(pass, item, there);
}

/**
 * Why the plugin's version of `item` can't land in `tool` by a take (library.ts TAKE), if it can't: the tool holds the item there
 * (a copy there that can't be seen for sure: Disk.unseen; Disk.held, asked as the take would leave it: wanted there, at the
 * plugin's version; his through the shared folder, `throughShared`; an agent's name a skill of Pi's has; a folder it can't write),
 * or won't load that version (Kind.refusesToLoad). The page asks it before offering Use the
 * plugin's (pluginlibrary.ts itemsView), the pass before it takes.
 */
export async function takeHeld(look: AnyLook, item: LibraryItem, tool: HarnessId, content: unknown): Promise<{ why: string; throughShared?: string } | undefined> {
  const taken = { ...item, hash: look.kind.hashOf(content), on: true, except: item.except.filter(each => each !== tool) }, unseen = unseenIn(look.disk, tool, item.key);
  const held = (unseen ? { why: unseen } : undefined) ?? look.disk.held(taken, tool) ?? look.disk.locked.get(tool);
  const wont = held ? undefined : await look.kind.refusesToLoad?.(look.context, item, tool, content);
  return held ?? (wont ? { why: wont } : undefined);
}

/**
 * A source's file kept as the own part of the tool whose form it is in, for each tool the item keeps none for (library.ts A
 * SOURCE, each tool's own fields): an own part kept already, a person's or a source's earlier one, is never replaced.
 */
async function keepSourceOwn(pass: Pass, item: LibraryItem, there: { own?: Partial<Record<HarnessId, string>> }) {
  for (const [tool, text] of Object.entries(there.own ?? {}) as [HarnessId, string][]) if (item.own[tool] === undefined) await pass.kind.keepOwn(pass.context, item, tool, text);
}

/**
 * Merge (library.ts MERGE), for an item the table answered `merge`: the kind merges S into the current version against `seen`
 * (the read's `mergeWith`, its kind's Merge). Merged: S is kept as a version (never current), the merged version becomes current dated by the click, and
 * `seen` moves on to S; its entry is an `edit` (cause `source-merged`) with `seen` as it was, which its Undo puts back. Merged
 * to exactly the current version, it is Keep mine (keepMine). A conflict, or a merge that couldn't run, changes nothing.
 */
async function mergeIn(pass: Pass, item: LibraryItem, there: { hash: string; content: unknown }, read: SourceRead<unknown>): Promise<MergeDone> {
  const version = (hash: string | undefined) => (hash ? pass.kind.readVersion(pass.context, item.key, hash) : undefined);
  const base = await version(item.seen), yours = await version(item.hash);
  if (!base || !yours) return { couldNot: 'The version it took from the source, or its current one, is no longer in Central Knot’s store.' };
  const done = await read.mergeWith(pass.context, item, { base, yours, theirs: there.content });
  if (!('merged' in done)) return done;
  const hash = pass.kind.hashOf(done.merged), previous = item.hash, before = item.seen;
  if (hash === previous) { await keepMine(pass, item, there, read); return 'had'; }
  if (hash !== there.hash) await keepVersion(pass.shelf, item, { hash: there.hash, at: read.commitAt, from: { how: 'source', link: read.link, replacedBy: hash } }, there.content);
  item.seen = there.hash;
  delete item.stagedByPutOnly;
  await setCurrent(pass.shelf, item, { hash, at: now(), from: { how: 'merged', link: read.link } }, done.merged);
  pass.asked.set(item.key, { kind: 'edit', cause: 'source-merged', previous, version: hash, link: read.link, fill: 'written', seen: before });
  return 'merged';
}

/**
 * Keep mine (library.ts KEEP MINE), for an item the table answered `keep`, and Merge's result when it is exactly the current
 * version: S is kept as a version that was never current, and `seen` moves on to S; nothing else changes and no tool is
 * written. Its entry is an `edit` (cause `source-kept`) at the current version (previous = version), with `seen` as it was,
 * which its Undo puts back (makeCurrent).
 */
async function keepMine(pass: Pass, item: LibraryItem, there: { hash: string; content: unknown }, read: SourceRead<unknown>) {
  const before = item.seen;
  await keepVersion(pass.shelf, item, { hash: there.hash, at: read.commitAt, from: { how: 'source', link: read.link, replacedBy: item.hash } }, there.content);
  item.seen = there.hash;
  delete item.stagedByPutOnly;
  await saveIfChanged(pass);
  pass.asked.set(item.key, { kind: 'edit', cause: 'source-kept', previous: item.hash, version: item.hash, link: read.link, seen: before });
}

/**
 * Pull (gitrepo.ts): the repo's content becomes the item's current version, "pulled from the Git repo", and the pass applies
 * it wherever the item is On. An item in the library keeps its On or Off. One new here (never in the library, deleted from
 * it, or only found in a harness) comes in On, each copy found here kept first as a copy that gave way to it. The repo's own
 * part for one harness (Claude Code's file, for an agent) is kept as that harness's own part, so a harness with no copy gets
 * it as the repo has it. Removed in the repo: deleted from Central Knot. Each is History's entry with `cause: 'pulled'`.
 */
async function pull(pass: Pass, key: string, brought: Pulled<unknown>) {
  const known = pass.library.items[key], live = known && !known.deleted ? known : undefined;
  if ('removed' in brought) {
    if (live) { const id = randomUUID(); live.deleted = { at: now(), id }; pass.asked.set(key, { kind: 'deleted', cause: 'pulled', fill: 'removed', deletionId: id }); }
    return;
  }
  const { name, content, own } = brought, hash = pass.kind.hashOf(content);
  const item = known ?? newItem(key, name);
  pass.library.items[key] = item;
  if (!live) {
    for (const copy of foundCopies(pass, key, [])) {
      await keepVersion(pass.shelf, item, { hash: copy.hash, at: versionAt(copy.at), from: { how: 'was-in', harness: copy.tool, replacedBy: hash } }, pass.kind.contentOf(copy));
    }
    Object.assign(item, { on: true, except: [] } satisfies Partial<LibraryItem>);
    delete item.deleted;
  }
  delete item.stagedByPutOnly;
  const ownChanged = own ? await pass.kind.keepOwn(pass.context, item, own.harness, own.text) : false;
  const previous = item.hash;
  if (hash !== item.hash) await setCurrent(pass.shelf, item, { hash, at: now(), from: { how: 'pulled' } }, content);
  // Only that harness's own part changed, where it doesn't have the item now: kept for when it does (where it has it, the
  // Git repo writes it there with an entry of its own: gitrepo.ts pullClaudeSettings, for agents).
  const hasIt = !!own && wantedIn(item, own.harness) && !!pass.disk.byKey.get(key)?.[own.harness];
  if (!live) pass.asked.set(key, { kind: 'on', cause: 'pulled', fill: 'written' });
  else if (hash !== previous) pass.asked.set(key, { kind: 'edit', cause: 'pulled', previous, version: hash, fill: 'written' });
  else if (ownChanged && !hasIt) pass.asked.set(key, { kind: 'edit', cause: 'pulled', version: hash });
  await saveIfChanged(pass);
}
