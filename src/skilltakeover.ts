// Take over, its Undo, and Resolve skills' Apply and Undo (main process). Read skills.ts first (what the tools hold of a skill,
// and takeRefusal, the one answer to whether a copy may be taken over), then library.ts THE SHARED FOLDER.
//
// One rule above the rest: Take over is done only where its Undo can put every file back exactly as it was; where that can't
// be made sure, it is declined, saying why, and nothing outside Central Knot is touched (takeRefusal). Nothing a person keeps in
// a folder that no version holds (.git, an editor's draft~ or swap file: share.ts Tree leftOut) is ever written over or removed:
// every write here asks it of the folder writes (ShareContext keepLeftOut), which refuse, naming it.
//
// TAKE OVER (takeOver) makes a copy outside Central Knot's own that a tool has a skill through Central Knot's: a link in that
// tool's own skills folder, or an entry in the shared skills folder (~/.agents/skills), a folder or a link there. In order:
//   1. Checked, writing nothing: the skill is in Central Knot and On, no edit waits in a tool to be taken in, the copy is as the
//      page showed it (`expected`), takeRefusal has nothing against it, each tool to get a copy can be written, the shared folder
//      and Central Knot's own are one disk, Pi's switch file (where Pi gets a copy) and that of each tool whose switch is carried
//      can be read and name nothing of the new copy's yet (all of it takeRefusal), Central Knot's current version reads back
//      from its store as it is, and the gate lets this build write.
//   2. Its content is kept as a version (library.ts keepVersion); what tools had through that entry of the shared folder is let
//      go (LibraryItem throughShared). The item as it was is held, to be put back if what follows stops.
//   3. Its History entry, with what its Undo puts back (types.ts TakenOver), is written before anything moves.
//   4. Each link goes, and a shared folder is moved whole, as it is, into Central Knot's keeping (skillstore.ts takenFolder) by
//      one rename on the same disk, never copied or deleted; a link there goes as a link, what it leads to untouched. Just before
//      each, its folder and the entry itself are checked to be the ones read. Where one fails, what moved is put back (each place
//      checked again first) and then, all of it back, the item, its version and the entry too: nothing changed. Else the entry
//      stays, and its Undo puts back the rest.
//   5. Each tool's skills folder is checked to be the one recorded and to hold nothing of the skill's name yet (metSince; else
//      what moved goes back as in 4). Then a pass gives each tool that had the skill through it Central Knot's current version;
//      a tool's own switch that had that copy off has the new one off too (skills.ts's header); what that and the pass added to
//      Pi's list is recorded, for Undo.
//
// ITS UNDO (undoTakeOver) puts it all back: the folder moved back where it was, each link made again with its text, Central
// Knot's copies taken out of the tools that got them, and the switches as before. Checked first, writing nothing
// (undoRefusal): the skill is as the take-over left it (historyactions.ts takeOverHeld), each folder is the one recorded, the
// folder kept is the one moved, each copy to go holds exactly the version put there and nothing else, what each link led to is
// still there, and each place to put something back is empty or holds it already. Then, in an order whose every step a crash can
// stop with nothing lost: `undoing` recorded; the shared entry back (a tool now has its copy and the shared one: the pass removes
// Central Knot's as one too many); `applied` let go in those tools (a copy gone is then no deletion by hand: the pass writes it
// again at worst); each copy out, then its link back; the switches; History told. Each step does only what is still to be
// done, checking its place again just before, so Undo again finishes one that stopped.
//
// RESOLVE SKILLS (resolveSkills, undoResolution): the page's plan for many skills (skillresolve.ts), each skill a few clicks
// one after another, each with its own History entry: Add from the chosen copy, Take over each copy picked, and one of those
// made current (an ordinary version click). Each skill is read again just before its steps, and left alone where its snapshot
// (skillresolve.ts snapshotOf) differs. Its Undo undoes each skill's entries newest first, each only by its exact Undo (never
// the other action History offers once a step can't be undone), and stops a skill at its first entry that can't be undone.
import { createHash, randomUUID } from 'node:crypto';
import { constants, lstat, readdir, readFile, readlink, realpath, rename, rm, stat, symlink, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { appendHistory, readHistory, replaceHistory } from './history.ts';
import { libraryAction, takeOverHeld } from './historyactions.ts';
import { keepVersion, pendingChanges, plan, wantedIn, type LibraryItem, type Version } from './library.ts';
import { copiesOf, lookFor } from './librarypass.ts';
import { destinationReloads } from './reload.ts';
import { errorCode, folderAccess, itemKey, landingOf, libraryGate, plainError, readTree, storeDirectory, type ShareContext } from './share.ts';
import { folderIdentity, folderMoved, folderTime, isFolder, readShape, removeFolder, rootOf, sharedFolder } from './skillfiles.ts';
import { sameSnapshot, snapshotOf } from './skillresolve.ts';
import { applySkills, linksThrough, loadTarget, loadedCopy, pathWords, restoreSkill, sharedKey, skillCannotLoad, skillKind, skillsView, takeRefusal, type SkillLook } from './skills.ts';
import { emptyTaken, readVersion, saveLibrary, takenFolder, versionPath } from './skillstore.ts';
import { codexNamesPath, isDisabled, netEdit, piEntriesFor, piListWords, readSwitchFile, revertTakeOverSwitch, setDisabled, switchFailure } from './skillswitch.ts';
import { pluginsRecordHold } from './sourcestore.ts';
import type { ReloadChange } from './reload.ts';
import type {
  Change, DestinationResult, FolderIdentity, HarnessId, HistoryEvent, LibraryFacts, PassResult, SkillResolveOutcome, SkillResolvePlanItem,
  SkillResolveResult, SkillResolveSteps, SkillUndoResolveResult, SwitchTarget, TakenOver, TakeOverExpected, TakeOverSwitch,
} from './types.ts';
import { andList, toolName } from './words.ts';

const stop = (stopped: string): PassResult => ({ stopped, results: [], writes: 0, reloads: [] });
const now = () => new Date().toISOString();
const NOTHING = 'Nothing was changed.';
const there = (path: string) => lstat(path).then(() => true, () => false);

// ---------- Take over ----------

/** What is at an outside copy's place now: a link and its text, or a folder and what it holds; none when neither can be read. */
async function entryAt(path: string): Promise<{ linkTo?: string; hash: string } | undefined> {
  const info = await lstat(path).catch(() => undefined);
  if (!info) return undefined;
  const linkTo = info.isSymbolicLink() ? await readlink(path).catch(() => undefined) : undefined;
  if (info.isSymbolicLink() && linkTo === undefined) return undefined;
  const tree = await readTree(path).catch(() => undefined);
  return tree && !tree.held ? { ...(linkTo !== undefined ? { linkTo } : {}), hash: tree.hash } : undefined;
}

/** Whether what the page showed is what is there: the same place, kind, content, link text, and links to it. */
const sameExpected = (shown: TakeOverExpected, seen: TakeOverExpected) => JSON.stringify(expectedKey(shown)) === JSON.stringify(expectedKey(seen));
const expectedKey = (each: TakeOverExpected) => [each.kind, each.path, each.hash, each.linkTo ?? null,
  (each.links ?? []).map(link => `${link.tool}\0${link.path}\0${link.linkTo}`).sort()];

/** A tool's skills folder as it is before a take-over: its identity, or where it will be (its landing) when the pass makes it. */
async function rootAt(context: ShareContext, tool: HarnessId): Promise<FolderIdentity | undefined> {
  const root = rootOf(context, tool), identity = await folderIdentity(root);
  if (identity) return identity;
  if (await there(root)) return undefined;
  const landing = await landingOf(root);
  return landing ? { real: landing } : undefined;
}
/** Whether a new copy can be put in a tool's skills folder: the folder can be written, or the nearest folder above it that is there. */
async function canWrite(context: ShareContext, root: string): Promise<boolean> {
  let folder = root;
  while (!(await there(folder))) { const parent = dirname(folder); if (parent === folder) return false; folder = parent; }
  return folderAccess(context, folder, constants.W_OK).then(() => true, () => false);
}

/** The switch a tool would name Central Knot's copy by, once the pass puts it in its own folder: by its folder, its path and the current version's name (`named`). */
const ownTarget = (context: ShareContext, tool: HarnessId, folder: string, named: string): SwitchTarget =>
  ({ folder, name: named, skillFile: join(rootOf(context, tool), folder, 'SKILL.md') });
/** The name the skill's current version gives it (its SKILL.md's), as a tool's switch names a copy. */
const currentName = (look: SkillLook, item: LibraryItem) => { const shape = look.disk.shapes.get(item.key); return shape && !shape.opencodeProblem ? shape.name : item.name; };

/**
 * Takes over the copy `tool` has a skill in the library through (the module's header, TAKE OVER). `expected`: the copy as the
 * page showed it; refused if it differs now. `resume`: the click is a Resume, which the gate remembers before anything moves,
 * so the closing pass is never refused after it.
 */
export async function takeOver(context: ShareContext, tools: HarnessId[], key: string, tool: HarnessId, resume = false, expected?: TakeOverExpected): Promise<PassResult> {
  if (!tools.includes(tool)) return stop(`${toolName(tool)} isn’t managed here now. ${NOTHING}`);
  const { look, live } = await lookFor(skillKind, context, tools);
  const item = live.find(entry => entry.key === key);
  if (!item?.on) return stop('Turn it on first: Central Knot takes over a copy only of a skill it has on.');
  const held = pluginsRecordHold(item, look.recorded);
  if (held) return stop(held);
  const disk = look.disk, way = disk.ways.get(key)?.[tool];
  const none = `${toolName(tool)} has no copy of ${item.name} for Central Knot to take over now. ${NOTHING}`;
  if (!way?.take || !way.copy) return stop(none);
  const pending = pendingChanges(plan(item, copiesOf(look, item)));
  if (pending.length) return stop(`${andList(pending.map(toolName))} ${pending.length === 1 ? 'holds' : 'hold'} a change to ${item.name} no pass has taken in yet: click Refresh first. ${NOTHING}`);
  const refused = takeRefusal(context, disk, look.managed, item, tool);
  if (refused) return stop(`${refused} ${NOTHING}`);
  const at = await entryAt(way.path);
  if (!at || (at.linkTo ?? undefined) !== way.linkTo) return stop(none);
  const links = way.take === 'shared' ? linksThrough(disk, way.path) : [];
  const seen: TakeOverExpected = { kind: way.take, path: way.path, hash: at.hash, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), ...(way.take === 'shared' ? { links } : {}) };
  if (expected && !sameExpected(expected, seen)) return stop(`${item.name}’s copy at ${pathWords(context, way.path)} changed since you looked at it. ${NOTHING} Look again before taking it over.`);
  const id = randomUUID(), record = await recordFor(context, look, item, tool, seen, id);
  if (typeof record === 'string') return stop(`${record} ${NOTHING}`);
  // The current version, which each tool is to be given, must read back from the store as it is before anything moves.
  const current = await readVersion(context, key, item.hash), currentTree = current && await readTree(current.directory).catch(() => undefined);
  if (currentTree?.hash !== item.hash) return stop(`Central Knot’s current version of ${item.name} doesn’t read back from its store as it should. ${NOTHING}`);
  const heldOff = switchedOff(context, look, key, record), named = currentName(look, item);
  const gate = await libraryGate(context, { start: true, resume });
  if ('refused' in gate) return stop(gate.refused);
  const known = item.versions.some(version => version.hash === at.hash), before = await keepIt(context, item, tool, seen, way.path);
  if (typeof before === 'string') return stop(`${before} ${NOTHING}`);
  // Told before anything moves, with all its Undo needs: a crash from here on leaves an entry whose Undo puts back what moved.
  const event: HistoryEvent = { id, at: now(), key, of: 'skill', item: item.name, kind: 'took-over',
    losers: [{ tool, hash: at.hash, path: way.path, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}) }], orderProved: true, takenOver: record };
  await appendHistory(context, [event]);
  const moved = await moveAway(context, record, event.id);
  if (moved) {
    const { said, kept } = await rollBack(context, record, event.id, moved, before);
    return { ...stop(said), ...(kept ? { made: [event.id] } : {}) };
  }
  // Before the pass puts a copy in: each tool's skills folder is still the one recorded, and holds nothing of that name yet.
  const met = await metSince(context, item, record);
  if (met) {
    const { said, kept } = await rollBack(context, record, event.id, { why: met, done: record.links.length + (record.shared ? 1 : 0), made: !!record.shared?.kept || undefined }, before);
    return { ...stop(said), ...(kept ? { made: [event.id] } : {}) };
  }
  await letGoStaged(context, key);
  // The copies it puts in the tools that had it through the copy taken over are the take-over's: its entry tells them.
  const done = await applySkills({ ...context, keepLeftOut: true }, tools, [], { only: new Set([key]), told: true });
  const carried = await carrySwitches(context, item, record, heldOff, named);
  if (carried.switches.length || carried.said.length) {
    record.switches = carried.switches;
    if (carried.said.length) event.settingsChanged = carried.said;
    const history = await readHistory(context);
    if (history.some(each => each.id === event.id)) await replaceHistory(context, history.map(each => (each.id === event.id ? event : each)));
  }
  const said = way.take === 'link' ? `Replaced the link in ${toolName(tool)}’s skills folder with Central Knot’s copy.`
    : way.linkTo !== undefined ? `Took out the link at ${pathWords(context, way.path)} (what it leads to stays as it is); other apps that read that folder won’t find it there until you undo this.`
      : `Moved the folder at ${pathWords(context, way.path)} into Central Knot’s keeping; other apps that read that folder won’t find it there until you undo this.`;
  const reloads = done.reloads.filter(entry => !heldOff.some(each => each.tool === entry.tool) && !carried.failed.some(each => each.harness === entry.tool));
  const main: DestinationResult = { item: item.name, harness: tool, outcome: 'written', message: [said, ...(known ? [] : ['It is kept as a version.']), ...carried.said].join(' ') };
  return { ...done, results: [main, ...carried.failed, ...done.results], made: [event.id], reloads };
}

/**
 * What a take-over of `seen` will record for its Undo (types.ts TakenOver), worked out before anything is written; or why it
 * can't be. The tools it is for: each that has the skill through that copy (a reader of it, or a link to it that goes with it),
 * wants it, and will hold Central Knot's copy itself (one that reads another tool's folder that will hold one gets none).
 */
async function recordFor(context: ShareContext, look: SkillLook, item: LibraryItem, tool: HarnessId, seen: TakeOverExpected, entry: string): Promise<TakenOver | string> {
  const disk = look.disk, linkTools = seen.kind === 'link' ? [tool] : (seen.links ?? []).map(link => link.tool);
  const readers = look.managed.filter(each => disk.ways.get(item.key)?.[each]?.path === seen.path);
  const losing = [...new Set([...readers, ...linkTools])].filter(each => wantedIn(item, each));
  const holds = (each: HarnessId) => !!disk.byKey.get(item.key)?.[each] || losing.includes(each);
  const tools: TakenOver['tools'] = [];
  for (const each of losing) {
    const source = disk.readsFrom[each];
    if (source && source !== each && holds(source)) continue;
    const root = await rootAt(context, each);
    if (!root) return `${toolName(each)}’s skills folder can’t be checked just now.`;
    if (!(await canWrite(context, rootOf(context, each)))) return `${toolName(each)}’s skills folder can’t be written, so it would be left with no copy.`;
    tools.push({ tool: each, root });
  }
  const links: TakenOver['links'] = [];
  const linked = seen.kind === 'link' ? [{ tool, path: seen.path, linkTo: seen.linkTo! }] : seen.links ?? [];
  for (const link of linked) {
    const root = await folderIdentity(dirname(link.path));
    if (!root || !(await folderAccess(context, root.real, constants.W_OK).then(() => true, () => false))) return `${toolName(link.tool)}’s skills folder can’t be checked or written just now.`;
    links.push({ ...link, root });
  }
  if (seen.kind === 'link') return { placed: item.hash, tools, links };
  const root = await folderIdentity(sharedFolder(context)), at = await lstat(seen.path).catch(() => undefined);
  if (!root || !at) return 'The shared skills folder can’t be checked just now.';
  const shared = seen.linkTo !== undefined ? { path: seen.path, root, linkTo: seen.linkTo } : { path: seen.path, root, kept: entry, id: `${at.dev}:${at.ino}` };
  return { placed: item.hash, tools, links, shared };
}

/**
 * Whether anything met a take-over's tools since it was checked, the moment before the pass puts Central Knot's copy in: a tool's
 * skills folder that isn't the one recorded, or holds something of the skill's name already. Why, if so: then nothing is written.
 */
async function metSince(context: ShareContext, item: LibraryItem, record: TakenOver): Promise<string | undefined> {
  for (const { tool, root } of record.tools) {
    const folder = rootOf(context, tool);
    if (!(await there(folder))) continue;
    if (!(await isFolder(folder, root))) return `${toolName(tool)}’s skills folder changed just now, so nothing is put in it.`;
    const name = (await readdir(folder).catch(() => [] as string[])).find(each => itemKey(each) === item.key);
    if (name) return `${toolName(tool)} has “${name}” in its skills folder now, so nothing is put in its place.`;
  }
  return undefined;
}

/**
 * Keeps what the copy holds as a version (always through keepVersion, which stores missing bytes once, checked, and lists a hash
 * once), and lets go of what tools had through that entry of the shared folder. Answers the item as it was before, and whether
 * the store had that version, for rollBack; or why not, with nothing written. A version the store has already whose bytes no
 * longer read as it is refused first.
 */
/** The item as it was before a take-over kept its version, and that version: whether this take-over stored it (`created`). */
interface Kept { item: LibraryItem; hash: string; created: boolean }
async function keepIt(context: ShareContext, item: LibraryItem, tool: HarnessId, seen: TakeOverExpected, path: string): Promise<Kept | string> {
  // Whatever is at the version's place in the store already must be that version, read back as it is; else nothing is written.
  const place = versionPath(context, item.key, seen.hash), was = await there(place);
  const stored = await readVersion(context, item.key, seen.hash), tree = stored && await readTree(stored.directory).catch(() => undefined);
  if (was && tree?.hash !== seen.hash) return 'The version Central Knot keeps of it doesn’t read back as it should.';
  const { library, problem } = await skillKind.open(context, true);
  const held = library.items[item.key];
  if (problem || !held) return problem ?? 'It changed since the page was read.';
  const before = structuredClone(held), at = (await folderTime(path).catch(() => undefined))?.at ?? Date.now();
  const keep: Version = { hash: seen.hash, at: new Date(at).toISOString(), from: { how: 'was-in', harness: tool, replacedBy: held.hash } };
  const shelf = { store: (each: LibraryItem, hash: string, content: { directory: string; hash: string }) => skillKind.store(context, each, hash, content), save: () => saveLibrary(context.home, library) };
  delete held.throughShared;
  try { await keepVersion(shelf, held, keep, { directory: path, hash: seen.hash }); }
  catch (error) { if (!errorCode(error)) throw error; return `Could not keep what it holds: ${plainError(error)}`; }
  return { item: before, hash: seen.hash, created: !was && await there(place) };
}

/** A take of a plugin's version staged by Put only (library.ts A PLUGIN) is let go once a take-over of the item is done. */
async function letGoStaged(context: ShareContext, key: string) {
  const { library } = await skillKind.open(context, true), held = library.items[key];
  if (held?.stagedByPutOnly) { delete held.stagedByPutOnly; await saveLibrary(context.home, library); }
}

/** The tools to get a copy whose own switch keeps the copy taken over off, and how that switch named it. */
function switchedOff(context: ShareContext, look: SkillLook, key: string, record: TakenOver) {
  return record.tools.flatMap(({ tool }) => {
    const target = loadTarget(loadedCopy(look, key, tool));
    return target && isDisabled(context, look.disk.switches.get(tool)!, target) ? [{ tool, target }] : [];
  });
}

/**
 * After the pass: each tool whose switch had the copy taken over off has Central Knot's copy off too (setDisabled); what Pi's
 * list gained for the copy, the pass's and this together, is recorded (`switches`) and said (`said`) as one net edit; a switch
 * that couldn't be set is a result of its own (`failed`), so a copy kept off is never let in without a word.
 */
async function carrySwitches(context: ShareContext, item: LibraryItem, record: TakenOver, heldOff: { tool: HarnessId }[], named: string) {
  const switches: TakeOverSwitch[] = [], failed: DestinationResult[] = [], said: string[] = [];
  for (const { tool } of heldOff) {
    const carried = ownTarget(context, tool, item.name, named);
    try {
      const { changed } = await setDisabled(context, tool, carried, true);
      if (changed && tool !== 'pi-cli') switches.push({ tool, target: carried });
    } catch (error) {
      failed.push({ item: item.name, harness: tool, outcome: 'failed', message: `Couldn’t switch Central Knot’s copy off in ${toolName(tool)}’s own settings as the copy it had was: ${switchFailure(error)} ${toolName(tool)} loads it.` });
    }
  }
  if (record.tools.some(each => each.tool === 'pi-cli')) {
    const target = ownTarget(context, 'pi-cli', item.name, named), edit = netEdit([], await piEntriesFor(context, target) ?? []);
    if (edit) { switches.push({ tool: 'pi-cli', target, listEdit: edit }); said.push(piListWords(edit)); }
  }
  return { switches, failed, said };
}

/** Where Take over keeps the shared folder it moves (skillstore.ts takenFolder), made new for this entry; or why not. */
const keptAt = (context: ShareContext, shared: NonNullable<TakenOver['shared']>, make = false) => takenFolder(context, shared.kept!, basename(shared.path), make);
/** Whether two names in one folder are one entry there: the same name where the disk tells case apart (Linux), else without case. */
const sameEntry = (one: string, other: string) => sharedKey(one) === sharedKey(other);
/** Whether `path` is a link whose text is `linkTo`. */
const isLink = async (path: string, linkTo: string) => (await lstat(path).catch(() => undefined))?.isSymbolicLink() && await readlink(path).catch(() => undefined) === linkTo;
/** Whether `path` is the real folder whose `dev:ino` is `id` (never a link to one). */
const isEntry = async (path: string, id: string | undefined) => {
  const info = await lstat(path).catch(() => undefined);
  return !!info && info.isDirectory() && !info.isSymbolicLink() && `${info.dev}:${info.ino}` === id;
};
const changedJustNow = (path: string) => Object.assign(new Error(`${path} changed just now, so it was left as it is.`), { code: 'CK_CHANGED' });

/**
 * Takes out each link and moves the shared entry into Central Knot's keeping: just before each, after any pause, its folder is
 * checked to be the one recorded and the entry itself to be the one read. What moved so far, and why it stopped, if it did.
 */
async function moveAway(context: ShareContext, record: TakenOver, entry: string): Promise<{ why: string; done: number; made?: true } | undefined> {
  let done = 0, made: true | undefined;
  try {
    for (const link of record.links) {
      context.fault?.('take-over-link');
      if (!(await isFolder(dirname(link.path), link.root))) throw folderMoved(dirname(link.path));
      if (!(await isLink(link.path, link.linkTo))) throw changedJustNow(link.path);
      await unlink(link.path);
      done++;
    }
    const shared = record.shared;
    if (shared) {
      const kept = shared.kept ? await keptAt(context, shared, true) : undefined;
      if (typeof kept === 'object') return { why: kept.refused, done };
      made = kept ? true : undefined;
      context.fault?.('take-over-move');
      if (!(await isFolder(dirname(shared.path), shared.root))) throw folderMoved(dirname(shared.path));
      if (shared.linkTo !== undefined) {
        if (!(await isLink(shared.path, shared.linkTo))) throw changedJustNow(shared.path);
        await unlink(shared.path);
      } else {
        if (!(await isEntry(shared.path, shared.id)) || await there(kept!)) throw changedJustNow(shared.path);
        await rename(shared.path, kept!);
      }
      done++;
    }
    return undefined;
  } catch (error) {
    if (!errorCode(error)) throw error;
    const why = errorCode(error) === 'EXDEV' ? 'Central Knot’s own folder is on another disk than the shared skills folder, so the folder can’t be moved there whole.'
      : ['CK_CHANGED', 'CK_KEPT'].includes(errorCode(error)) ? (error as Error).message : plainError(error);
    return { why, done, ...(made ? { made } : {}) };
  }
}

/**
 * Puts back what was moved before a take-over stopped (`done` of its steps: the links, then the shared entry), each in the place
 * recorded only where that is empty and, for the folder, only the one moved; and words the result. Once all of it is back and the
 * copy is where it was: the item as it was before (`before`; only into a record that opened sound, never one of a newer format
 * or one that can't be read), the version stored for it only where this take-over stored it, its folder in Central Knot's
 * keeping and, only from a History that was read, the entry, so nothing was changed. Else the entry stays (`kept`), and its Undo
 * puts back the rest.
 */
async function rollBack(context: ShareContext, record: TakenOver, entry: string, moved: { why: string; done: number; made?: true }, before: Kept): Promise<{ said: string; kept: boolean }> {
  let back = true;
  for (const link of record.links.slice(0, moved.done)) {
    if (await isFolder(dirname(link.path), link.root) && !(await there(link.path))) await symlink(link.linkTo, link.path).catch(() => { back = false; });
    else if (!(await isLink(link.path, link.linkTo))) back = false;
  }
  const shared = record.shared;
  if (shared && moved.done > record.links.length && !(await there(shared.path)) && await isFolder(dirname(shared.path), shared.root)) {
    if (shared.linkTo !== undefined) await symlink(shared.linkTo, shared.path).catch(() => undefined);
    else {
      const kept = await keptAt(context, shared);
      if (typeof kept === 'string' && await isEntry(kept, shared.id)) await rename(kept, shared.path).catch(() => undefined);
    }
  }
  // The entry, where this take-over moved it, must be back where it was (one it never moved is no part of what is put back).
  if (shared && moved.done > record.links.length && !(shared.linkTo !== undefined ? await isLink(shared.path, shared.linkTo) : await isEntry(shared.path, shared.id))) back = false;
  if (moved.made && back) await emptyTaken(context, entry);
  if (!back) return { said: `Could not take it over: ${moved.why} Part of it moved; its Undo puts it back.`, kept: true };
  const history = await readHistory(context);
  if (history.some(each => each.id === entry)) await replaceHistory(context, history.filter(each => each.id !== entry));
  const { library, problem } = await skillKind.open(context, true);
  if (problem) return { said: `Could not take it over: ${moved.why} What moved is back; Central Knot’s record of it couldn’t be put back (${problem})`, kept: false };
  library.items[before.item.key] = before.item;
  await saveLibrary(context.home, library);
  if (before.created) await rm(versionPath(context, before.item.key, before.hash), { recursive: true, force: true }).catch(() => undefined);
  return { said: `Could not take it over: ${moved.why} ${NOTHING}`, kept: false };
}

// ---------- Its Undo ----------

/** What an Undo of a take-over finds to do in each place: the tools' copies to take out, links to make, and the shared entry. */
interface UndoPlan { copies: { tool: HarnessId; directory: string; root: FolderIdentity }[]; links: TakenOver['links']; shared?: 'move' | 'link' }

/**
 * A take-over's History action (historyactions.ts libraryAction offers it while the skill is as the take-over left it): puts
 * back what it moved, as the module's header says, ITS UNDO. Refused with nothing changed when anything isn't as recorded.
 */
export async function undoTakeOver(context: ShareContext, tools: HarnessId[], eventId: string): Promise<PassResult> {
  const history = await readHistory(context), past = history.find(event => event.id === eventId), record = past?.takenOver;
  if (!past || past.kind !== 'took-over' || !record || past.cause === 'take-over-undo') return stop(`That take-over has no Undo. ${NOTHING}`);
  if (past.undoneBy) return stop(`That take-over was undone already. ${NOTHING}`);
  const { look, live } = await lookFor(skillKind, context, tools);
  const item = live.find(entry => entry.key === past.key);
  const todo = await undoRefusal(context, look, past, item);
  if (typeof todo === 'string') return stop(`${todo} ${NOTHING}`);
  const gate = await libraryGate(context, { start: true });
  if ('refused' in gate) return stop(gate.refused);
  // Recorded first: an Undo that stops part way is finished by the next, which then takes a copy with nothing applied as its own.
  if (!record.undoing) { record.undoing = true; await replaceHistory(context, history.map(event => (event.id === past.id ? past : event))); }
  const failed = await putBack(context, item!, record, todo);
  if (failed) return stop(`${failed} What was put back stays; click Undo again to finish.`);
  const notes = (await Promise.all((record.switches ?? []).map(each => revertTakeOverSwitch(context, each.tool, each.target, each.listEdit)))).filter((note): note is string => !!note);
  if (notes.length) return stop(`${notes.join(' ')} The rest was put back; click Undo again to finish.`);
  // Its entry keeps the record of what it put back, for its words (historyactions.ts librarySentence); it has no Undo of its own.
  const event: HistoryEvent = { id: randomUUID(), at: now(), key: past.key, of: 'skill', item: past.item, kind: 'took-over', cause: 'take-over-undo', losers: past.losers, orderProved: true, takenOver: record };
  const after = await readHistory(context);
  await replaceHistory(context, [...after.map(each => (each.id === past.id ? { ...each, undoneBy: event.id } : each)), event]);
  if (record.shared?.kept) await emptyTaken(context, record.shared.kept);
  const done = await applySkills(context, tools, [], { only: new Set([past.key]), told: true });
  const said = record.shared ? `${pathWords(context, record.shared.path)} is back as it was` : `the link in ${toolName(record.links[0]!.tool)}’s skills folder is back`;
  const results: DestinationResult[] = [
    { item: past.item, outcome: 'written', message: `Put back: ${said}.` },
    ...todo.copies.map(({ tool }): DestinationResult => ({ item: past.item, harness: tool, outcome: 'removed', message: `Central Knot’s copy in ${toolName(tool)} was taken out.` })),
    ...done.results,
  ];
  return { results, writes: done.writes + todo.copies.length + todo.links.length + (todo.shared ? 1 : 0), made: [event.id], reloads: [...destinationReloads(results, 'skill'), ...done.reloads] };
}

/**
 * Every entry under a folder exactly as it is (none left out: dot files, .git, editors' leftovers, links, special files), each by
 * its path inside: a folder, a file's bytes and whether it can be run, a link's text, or something else. Undefined where it
 * can't be read.
 */
async function everything(folder: string): Promise<Map<string, string> | undefined> {
  const found = new Map<string, string>();
  const visit = async (at: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name), name = `${prefix}${entry.name}`, info = await lstat(path);
      if (info.isSymbolicLink()) found.set(name, `link ${await readlink(path)}`);
      else if (info.isDirectory()) { found.set(name, 'folder'); await visit(path, `${name}/`); }
      else if (info.isFile()) found.set(name, `file ${info.mode & 0o111 ? 'x' : '-'} ${createHash('sha256').update(await readFile(path)).digest('hex')}`);
      else found.set(name, 'special');
    }
  };
  return visit(folder, '').then(() => found, () => undefined);
}
/** Whether a copy holds exactly the stored version and nothing else: what Undo may take out without taking a file of a person's. */
async function exactlyVersion(context: ShareContext, key: string, hash: string, directory: string): Promise<boolean> {
  const version = await readVersion(context, key, hash);
  const [mine, copy] = version ? await Promise.all([everything(version.directory), everything(directory)]) : [undefined, undefined];
  return !!mine && !!copy && mine.size === copy.size && [...mine].every(([name, what]) => copy.get(name) === what);
}
/** Whether what a link's text names, read from the real folder that holds the link, is there. */
const leadsSomewhere = async (path: string, linkTo: string) => there(resolve(await realpath(dirname(path)).catch(() => dirname(path)), linkTo));

/**
 * Why a take-over can't be undone now (each place checked, nothing written), or what its Undo still has to do. A place that
 * already holds what goes back there is done: an Undo that stopped part way.
 */
async function undoRefusal(context: ShareContext, look: SkillLook, event: HistoryEvent, item: LibraryItem | undefined): Promise<UndoPlan | string> {
  const pending = item && !item.deleted ? pendingChanges(plan(item, copiesOf(look, item))) : [];
  const held = takeOverHeld(event, item, { managed: look.managed, pending });
  if (held || !item) return held ?? 'It isn’t in Central Knot now.';
  const record = event.takenOver!, todo: UndoPlan = { copies: [], links: [] };
  for (const { tool, root } of record.tools) {
    // Its skills folder, if it is there, must be the one recorded (a link or another folder in its place is refused), whatever it holds.
    const folder = rootOf(context, tool);
    if (await there(folder) && !(await isFolder(folder, root))) return `${toolName(tool)}’s skills folder isn’t the one it was.`;
    const copy = look.disk.byKey.get(item.key)?.[tool];
    if (!copy) continue;
    // Central Knot's copy as the take-over put it, `applied` there or let go by an Undo that stopped. One that differs is refused,
    // except after that Undo let go of it: then it is his own, and stays.
    const applied = item.applied[tool], ours = copy.hash === record.placed && (applied === record.placed || (record.undoing && applied === undefined));
    if (!ours && !record.undoing) return `${toolName(tool)}’s copy changed since it was taken over.`;
    if (!ours) continue;
    if (!(await exactlyVersion(context, item.key, record.placed, copy.directory))) return `${toolName(tool)}’s copy holds something Central Knot didn’t put there, so it stays.`;
    todo.copies.push({ tool, directory: copy.directory, root });
  }
  for (const link of record.links) {
    if (await isLink(link.path, link.linkTo)) continue;
    const ours = todo.copies.find(copy => copy.tool === link.tool && sameEntry(basename(copy.directory), basename(link.path)));
    if (await there(link.path) && !ours) return `Something else is at ${pathWords(context, link.path)} now.`;
    if (!(await isFolder(dirname(link.path), link.root))) return `${toolName(link.tool)}’s skills folder isn’t the one it was.`;
    // A link to the shared folder's entry leads there again once that is back (below); any other must lead somewhere now.
    if (!record.shared && !(await leadsSomewhere(link.path, link.linkTo))) return `What ${toolName(link.tool)}’s link led to (${link.linkTo}) is gone.`;
    todo.links.push(link);
  }
  const shared = record.shared;
  if (shared) {
    const back = shared.linkTo !== undefined ? await isLink(shared.path, shared.linkTo) : await isEntry(shared.path, shared.id);
    if (!back) {
      if (await there(shared.path)) return `Something else is at ${pathWords(context, shared.path)} now.`;
      if (!(await isFolder(dirname(shared.path), shared.root))) return 'The shared skills folder isn’t the one it was.';
      if (shared.linkTo !== undefined) {
        if (!(await leadsSomewhere(shared.path, shared.linkTo))) return `What the link at ${pathWords(context, shared.path)} led to is gone.`;
        todo.shared = 'link';
      } else {
        const kept = await keptAt(context, shared);
        if (typeof kept === 'object' || !(await isEntry(kept, shared.id))) return 'The folder Central Knot kept for this Undo isn’t the one it moved.';
        todo.shared = 'move';
      }
    }
  }
  const folders = [...todo.copies.map(copy => dirname(copy.directory)), ...todo.links.map(link => dirname(link.path)), ...(todo.shared ? [dirname(shared!.path)] : [])];
  for (const folder of new Set(folders)) {
    if (!(await folderAccess(context, folder, constants.W_OK).then(() => true, () => false))) return `${pathWords(context, folder)} can’t be written.`;
  }
  return todo;
}

/** Undo's steps after its checks, each place checked again just before it changes (after any pause); why it stopped, if it did. */
async function putBack(context: ShareContext, item: LibraryItem, record: TakenOver, todo: UndoPlan): Promise<string | undefined> {
  const shared = record.shared;
  try {
    if (todo.shared) {
      context.fault?.('undo-shared-back');
      if (!(await isFolder(dirname(shared!.path), shared!.root))) throw folderMoved(dirname(shared!.path));
      if (await there(shared!.path)) throw changedJustNow(shared!.path);
      if (todo.shared === 'link') await symlink(shared!.linkTo!, shared!.path);
      else {
        const kept = await keptAt(context, shared!);
        if (typeof kept === 'object' || !(await isEntry(kept, shared!.id))) throw changedJustNow(typeof kept === 'object' ? shared!.path : kept);
        await rename(kept, shared!.path);
      }
    }
    // Let go before a copy goes: a tool with no copy and nothing applied is written again at worst, never read as a deletion.
    const { library, problem } = await skillKind.open(context, true);
    const held = library.items[item.key];
    if (problem || !held) return problem ?? 'It changed just now.';
    if (record.tools.some(({ tool }) => held.applied[tool] !== undefined)) {
      for (const { tool } of record.tools) delete held.applied[tool];
      await saveLibrary(context.home, library);
    }
    context.fault?.('undo-applied-let-go');
    for (const copy of todo.copies) {
      // Checked once more inside the removal, after anything that may come between: exactly the version, and nothing of his.
      await removeFolder({ ...context, keepLeftOut: true }, copy.directory, record.placed, copy.root, () => exactlyVersion(context, item.key, record.placed, copy.directory));
      context.fault?.('undo-copy-out');
      // Pi's list follows the copy as a pass's removal would have it (skillswitch.ts followCopy).
      if (copy.tool === 'pi-cli') await skillKind.follow?.(context, item, copy.tool, false);
      const link = todo.links.find(each => each.tool === copy.tool && sameEntry(basename(each.path), basename(copy.directory)));
      if (link) await makeLink(link);
    }
    for (const link of todo.links) if (!(await isLink(link.path, link.linkTo))) await makeLink(link);
    return undefined;
  } catch (error) {
    if (!errorCode(error)) throw error;
    return `Could not put it all back: ${['CK_CHANGED', 'CK_KEPT', 'CK_LINK'].includes(errorCode(error)) ? (error as Error).message : plainError(error)}`;
  }
}
/** Makes a link again, only in the folder recorded and only where its place is empty. */
const makeLink = async (link: TakenOver['links'][number]) => {
  if (!(await isFolder(dirname(link.path), link.root))) throw folderMoved(dirname(link.path));
  if (await there(link.path)) throw changedJustNow(link.path);
  await symlink(link.linkTo, link.path);
};

// ---------- Resolve skills ----------

/**
 * The tools whose `held` result in a skill's step is no stop: each held as the preview saw it (it has the skill another way, can't
 * take it, can't be read for sure, or its folder can't be written), less those its take-overs free (`freed`). When taking in a
 * found skill, `cannot` uses the chosen copy's own incompatibilities (`choiceAllBlocks`) rather than an arbitrary seen copy's.
 */
const standing = (seen: SkillResolvePlanItem['expected'], freed: readonly HarnessId[], cannot?: ReadonlySet<HarnessId>) => new Set((seen.managed).filter(tool =>
  (seen.way[tool] || (cannot ? cannot.has(tool) : seen.cannot[tool]) || seen.unseen[tool] || seen.folders.roots[tool]?.locked) && !freed.includes(tool)));

/**
 * Why a skill's Add or a copy made current would write over something of a person's, if it would, read fresh just before its
 * steps: a tool's copy it replaces holding what no version keeps (a .git, an editor's leftover), or a link of its name that
 * leads nowhere where a new copy would go. Nothing is written then: the skill is left as it is (ShareContext keepLeftOut also
 * refuses each such write, should one appear between).
 */
async function overwrites(context: ShareContext, fact: LibraryFacts, ends: string | undefined, tools: readonly HarnessId[]): Promise<string | undefined> {
  for (const tool of tools) {
    const copy = fact.copies[tool];
    if (copy && copy.hash !== ends && !fact.anotherWay?.[tool] && copy.leftOut) return `${toolName(tool)}’s copy holds ${copy.leftOut}, which Central Knot’s copy would leave out, so it is left as it is.`;
    if (copy) continue;
    const root = rootOf(context, tool);
    for (const name of (await readdir(root).catch(() => [] as string[])).filter(each => itemKey(each) === fact.key)) {
      const path = join(root, name);
      if ((await lstat(path).catch(() => undefined))?.isSymbolicLink() && !(await stat(path).then(() => true, () => false))) return `${toolName(tool)} has a link named “${name}” that leads nowhere, which a new copy would replace, so it is left as it is.`;
    }
  }
  return undefined;
}

/**
 * Resolve skills' Apply (the module's header, RESOLVE SKILLS): each skill of the plan in turn, read again just before its steps,
 * and left alone where it isn't as previewed (a tool's skills folder that an earlier skill of the same Apply made is no change),
 * or where its steps would write over something of a person's (overwrites) or leave a reader with a copy it can't load; then its
 * steps, the clicks it is made of, none writing over or removing a folder that holds what no version keeps. A step that is
 * refused, fails, or leaves a tool it was for held stops the skill: `failed` where nothing was done, `partial` where earlier steps
 * were (their entries are in `made`, for Undo); `done` only where every step did what it was for.
 */
export async function resolveSkills(context: ShareContext, tools: HarnessId[], asked: SkillResolvePlanItem[], resume = false): Promise<SkillResolveResult> {
  const items: SkillResolveOutcome[] = [], results: DestinationResult[] = [], made: string[] = [], reloads: ReloadChange[] = [];
  const careful: ShareContext = { ...context, keepLeftOut: true };
  let writes = 0, absent: Set<HarnessId> | undefined;
  for (const skill of asked) {
    const view = await skillsView(context, tools), fact = view.items.find(each => each.key === skill.key), mine: string[] = [];
    absent ??= new Set(view.tools.filter(tool => !view.folders?.roots[tool]?.id));
    const outcome = (status: SkillResolveOutcome['status'], message: string) => { items.push({ key: skill.key, name: skill.name, status, message, made: mine }); made.push(...mine); };
    const now = fact && snapshotOf(fact, view.tools, view.library[skill.key], view.folders);
    // A tool's skills folder not there when Apply began, and made since (by an earlier skill's step), is as the preview saw it.
    for (const tool of absent) if (now && !skill.expected.folders.roots[tool]?.id && now.folders.roots[tool]?.id && !now.folders.roots[tool]?.locked) now.folders.roots[tool] = skill.expected.folders.roots[tool] ?? {};
    if (!fact || !now || !sameSnapshot(now, skill.expected)) { outcome('changed', 'It changed since you previewed it, so it was left as it is.'); continue; }
    const adopt = skill.takeOver?.find(step => step.tool === skill.adopt);
    // A fresh Add starts with no exclusions, including when this skill was previously removed.
    const live = view.library[skill.key];
    const wanted = live && !live.deleted ? view.tools.filter(tool => !live.except.includes(tool)) : view.tools;
    const adoptWay = adopt && fact.way?.[adopt.tool];
    const unloadable = adoptWay && (adoptWay.kind === 'shared' || adoptWay.kind === 'link') ? adoptWay.cannot?.find(tool => wanted.includes(tool)) : undefined;
    if (unloadable) { outcome('failed', `${toolName(unloadable)} can’t load the copy to be made current, so it is left as it is.`); continue; }
    const takeInBlocked = new Set(skill.takeIn ? (fact.choiceAllBlocks?.[skill.takeIn.tool] ?? []).map(each => each.tool) : []);
    const blocked = await overwrites(context, fact, adopt?.hash ?? skill.takeIn?.hash, skill.takeIn || adopt ? wanted.filter(tool => !takeInBlocked.has(tool)) : []);
    if (blocked) { outcome('failed', blocked); continue; }
    const freed = (skill.takeOver ?? []).flatMap(step => [
      step.tool, ...(step.links ?? []).map(link => link.tool),
      ...(step.kind === 'shared' ? skill.expected.managed.filter(tool => { const way = skill.expected.way[tool]; return way?.kind === 'shared' && way.path === step.path; }) : []),
    ]);
    const blockedTakeOver = skill.takeIn && skill.takeOver?.length
      ? (fact.choiceAllBlocks?.[skill.takeIn.tool] ?? []).find(each => freed.includes(each.tool)) : undefined;
    if (blockedTakeOver) { outcome('failed', `${blockedTakeOver.reason} ${toolName(blockedTakeOver.tool)} would be left with no copy, so it is left as it is.`); continue; }
    const steady = standing(skill.expected, freed, skill.takeIn ? takeInBlocked : undefined);
    const steps: (() => Promise<PassResult>)[] = [];
    if (skill.takeIn) {
      const { tool, hash } = skill.takeIn;
      steps.push(() => applySkills(careful, tools, [{ key: skill.key, on: true, except: [], seenOn: false, use: tool, useHash: hash }], { only: new Set([skill.key]), resume }));
    }
    for (const step of skill.takeOver ?? []) {
      const { tool, ...expected } = step;
      steps.push(() => takeOver(careful, tools, skill.key, tool, resume, expected));
    }
    if (adopt) steps.push(async () => adoptVersion(careful, tools, skill.key, adopt.hash, resume));
    let stopped: string | undefined;
    for (const step of steps) {
      const done = await step();
      results.push(...done.results); writes += done.writes; reloads.push(...done.reloads); mine.push(...done.made ?? []);
      const problem = done.results.find(result => result.outcome === 'failed' || result.unchanged || (result.outcome === 'held' && result.harness && !steady.has(result.harness)));
      stopped = done.stopped ?? (problem && `${problem.harness ? `${toolName(problem.harness)}: ` : ''}${problem.message}`);
      if (stopped) break;
    }
    if (!stopped && skill.takeIn && !(await skillKind.open(context)).library.items[skill.key]?.on) stopped = 'It wasn’t taken in.';
    if (stopped) outcome(mine.length ? 'partial' : 'failed', stopped);
    else outcome('done', '');
  }
  return { items, results, writes, made, reloads };
}

/** Makes a version a take-over just kept the current one: an ordinary version click (its entry's Undo makes the earlier current). */
async function adoptVersion(context: ShareContext, tools: HarnessId[], key: string, hash: string, resume: boolean): Promise<PassResult> {
  const item = (await skillKind.open(context)).library.items[key];
  if (!item || item.deleted) return stop('It isn’t in Central Knot now.');
  if (item.hash === hash) return { results: [], writes: 0, reloads: [] };
  const change: Change = { key, on: item.on, except: [...item.except], version: hash };
  return applySkills(context, tools, [change], { only: new Set([key]), resume });
}

/**
 * Resolve skills' Undo: each skill's steps (the entries its Apply made, in order) undone newest first. A take-over's by its own
 * Undo (undoTakeOver); any other only by History's exact Undo of it (historyactions.ts libraryAction answering "Undo"), never by
 * what History offers instead once a step changed since (Turn it off, Use the version before this), and only where it can be
 * done whole (undoStep): such a step is passed over, said. A skill stops at its first step that can't be undone, its earlier steps
 * passed over with it (an Add's Undo before a take-over still in place would take out the skill that take-over's Undo needs);
 * and a skill one of whose steps is no longer in History is passed over whole.
 */
export async function undoResolution(context: ShareContext, tools: HarnessId[], skills: SkillResolveSteps[]): Promise<SkillUndoResolveResult> {
  const result: SkillUndoResolveResult = { undone: [], skipped: [], results: [], writes: 0, reloads: [] };
  const history = await readHistory(context);
  for (const skill of skills) {
    const entries = skill.made.map(id => history.find(event => event.id === id && event.key === skill.key));
    let blocked = entries.some(event => !event) ? 'A step of it is no longer in History, so none of its steps is undone here; History has the rest.' : undefined;
    for (const [at, event] of [...entries.entries()].reverse()) {
      const id = skill.made[at]!;
      if (blocked) { result.skipped.push({ id, item: skill.name, reason: blocked }); continue; }
      if (event!.undoneBy) continue;
      const why = await undoStep(context, tools, event!, result);
      if (why) { result.skipped.push({ id, item: skill.name, reason: why }); blocked = `It waits for its later step to be undone first: ${why}`; }
      else result.undone.push(id);
    }
  }
  return result;
}

/**
 * One step of a resolve undone, its results added to `result`; why not, if it wasn't. A step other than a take-over is undone only
 * when History offers exact Undo and no edit is waiting to be taken in. Check the destinations the pass would write or remove
 * before changing the version. A personal copy that the pass leaves alone does not block restoration elsewhere.
 */
async function undoStep(context: ShareContext, tools: HarnessId[], event: HistoryEvent, result: SkillUndoResolveResult): Promise<string | undefined> {
  let standingLocked = new Set<HarnessId>();
  if (event.kind !== 'took-over') {
    const view = await skillsView(context, tools), fact = view.items.find(each => each.key === event.key), item = view.library[event.key];
    const pending = fact?.plan ? pendingChanges(fact.plan) : [];
    if (pending.length) return `${andList(pending.map(toolName))} ${pending.length === 1 ? 'holds' : 'hold'} a change no pass has taken in yet, so it isn’t undone here.`;
    const action = libraryAction(event, item, { managed: view.tools, pending }, undefined, fact?.loads);
    if (action?.label !== 'Undo' || !item) return 'It changed since, so it isn’t undone here.';
    // Ask the pass's own planner what Undo will actually write or remove (including applied copies removed beside a new shared namesake),
    // leaving untouched copies kept by give-back, unapplied personal copies, or unrelated empty locked roots.
    const { look } = await lookFor(skillKind, context, tools);
    const next: LibraryItem = {
      ...item, on: action.change.on, except: [...action.change.except],
      ...(action.change.deleted ? { deleted: { at: '' } } : {}),
      ...(action.change.version ? { hash: action.change.version } : {}),
    };
    const copies = copiesOf(look, next), planned = plan(next, copies), slot = look.disk.byKey.get(event.key) ?? {};
    const touched = new Set<HarnessId>([
      ...planned.write,
      ...planned.remove.filter(tool => action.change.giveBack?.[tool] !== slot[tool]?.hash),
    ]);
    const held = [...touched].find(tool => slot[tool]?.leftOut);
    if (held) return `${toolName(held)}’s copy holds ${slot[held]!.leftOut}, which Undo would take with it, so it isn’t undone here.`;
    const lockedOwed = look.managed.filter(tool =>
      (copies[tool]?.is === 'held' && copies[tool]?.locked && item.applied[tool] !== undefined)
      || (look.disk.locked.has(tool) && !!action.change.giveBack?.[tool] && slot[tool]?.hash !== action.change.giveBack[tool]));
    standingLocked = new Set(look.managed.filter(tool => copies[tool]?.is === 'held' && copies[tool]?.locked && item.applied[tool] === undefined && !action.change.giveBack?.[tool]));
    const locked = [...touched, ...lockedOwed].find(tool => look.disk.locked.has(tool));
    if (locked) return `${toolName(locked)}’s skills folder can’t be written, so it isn’t undone here.`;
    const prior = action.change.version ? await readVersion(context, event.key, action.change.version) : undefined;
    const priorShape = prior && await readShape(prior.directory);
    const needsPrior = new Set<HarnessId>([
      ...planned.write,
      ...look.managed.filter(tool => {
        const copy = copies[tool];
        return wantedIn(next, tool) && item.applied[tool] !== undefined && !planned.remove.includes(tool) && !(copy && 'anotherWay' in copy && copy.anotherWay);
      }),
    ]);
    const unloadable = priorShape ? [...needsPrior].map(tool => [tool, skillCannotLoad(tool, item.name, priorShape)] as const).find(([, why]) => !!why) : undefined;
    if (unloadable) return `${unloadable[1]} ${toolName(unloadable[0])} keeps its current copy, so it isn’t undone here.`;
  }
  const careful: ShareContext = { ...context, keepLeftOut: true };
  const done = event.kind === 'took-over' ? await undoTakeOver(careful, tools, event.id) : await restoreSkill(careful, tools, event.id);
  result.results.push(...done.results); result.writes += done.writes; result.reloads.push(...done.reloads);
  const problem = done.results.find(each => each.outcome === 'failed' || each.unchanged || (event.kind !== 'took-over' && each.outcome === 'held' && !(each.harness && standingLocked.has(each.harness))));
  return done.stopped ?? (problem && `${problem.harness ? `${toolName(problem.harness)}: ` : ''}${problem.message}`);
}
