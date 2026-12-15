// Take over, its Undo, and Resolve skills' Apply and Undo (main process). Read skills.ts first (what the tools hold of a skill,
// and takeRefusal, the one answer to whether a copy may be taken over), then library.ts THE SHARED FOLDER.
//
// TAKE OVER (takeOver) makes a copy outside Central Knot's own that a tool has a skill through Central Knot's: a link in that
// tool's own skills folder, or an entry in the shared skills folder (~/.agents/skills), a folder or a link there. In order:
//   1. Checked, writing nothing: the skill is in Central Knot and On, no edit waits in a tool to be taken in, the copy is as the
//      page showed it (`expected`), takeRefusal has nothing against it, and the gate lets this build write.
//   2. Its content is kept as a version (library.ts keepVersion) and read back from the store; what tools had through that
//      entry of the shared folder is let go (LibraryItem throughShared).
//   3. Its History entry, with what its Undo puts back (types.ts TakenOver), is written before anything moves.
//   4. Each link goes, its folder checked to be the one read just before; a shared folder is moved whole, as it is, into
//      Central Knot's keeping (skillstore.ts takenFolder) by one rename on the same disk, never copied or deleted; a link there
//      goes as a link, what it leads to untouched. Where one of these fails, what moved is put back, and the entry goes once
//      all of it is back; else the entry stays, and its Undo puts back the rest.
//   5. A pass gives each tool that had the skill through it Central Knot's current version; a tool's own switch that had that
//      copy off has the new one off too (skills.ts's header), and what that and the pass changed in Pi's list and Codex's rules
//      is added to the entry, for its Undo.
//
// ITS UNDO (undoTakeOver) puts it all back: the folder moved back where it was, each link made again with its text, Central
// Knot's copies taken out of the tools that got them, and the switches as before. Checked first, writing nothing
// (undoRefusal): the skill is in Central Knot, On, at the version it was taken over at and kept out of none of those tools, no
// edit waits, each folder is the one recorded, each copy to go still holds that version, and each place to put something back
// is empty or holds it already. Then, in an order whose every step a crash can stop with nothing lost: `undoing` recorded; the
// shared entry back (a tool now has its copy and the shared one: the pass removes Central Knot's as one too many); `applied`
// let go in those tools (a copy gone is then no deletion by hand: the pass writes it again at worst); each copy out, then its
// link back; the switches; History told. Each step does only what is still to be done, so Undo again finishes one that stopped.
//
// RESOLVE SKILLS (resolveSkills, undoResolution): the page's plan for many skills (skillresolve.ts), each skill a few clicks
// one after another, each with its own History entry: Add from the chosen copy, Take over each copy picked, and one of those
// made current (an ordinary version click). A skill whose snapshot (skillresolve.ts snapshotOf) differs from a fresh read is
// left alone. Its Undo undoes each skill's entries newest first, and stops a skill at its first entry that can't be undone.
import { randomUUID } from 'node:crypto';
import { constants, lstat, mkdir, readlink, rename, rm, rmdir, symlink, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { appendHistory, readHistory, replaceHistory } from './history.ts';
import { takeOverHeld } from './historyactions.ts';
import { keepVersion, pendingChanges, plan, wantedIn, type LibraryItem, type Version } from './library.ts';
import { copiesOf, lookFor } from './librarypass.ts';
import { destinationReloads } from './reload.ts';
import { errorCode, folderAccess, itemKey, landingOf, libraryGate, plainError, readTree, writeDurably, type ShareContext } from './share.ts';
import { folderIdentity, folderMoved, folderTime, isFolder, removeFolder, rootOf, sharedFolder } from './skillfiles.ts';
import { sameSnapshot, snapshotOf } from './skillresolve.ts';
import { applySkills, linksThrough, loadTarget, loadedCopy, pathWords, restoreSkill, skillKind, skillsView, takeRefusal, type SkillLook } from './skills.ts';
import { readVersion, saveLibrary, takenFolder, takenNote } from './skillstore.ts';
import { codexEnabledRule, isDisabled, netEdit, piEntriesFor, piListWords, revertTakeOverSwitch, setDisabled } from './skillswitch.ts';
import { pluginsRecordHold } from './sourcestore.ts';
import type { ReloadChange } from './reload.ts';
import type {
  Change, DestinationResult, FolderIdentity, HarnessId, HistoryEvent, PassResult, SkillResolveOutcome, SkillResolvePlanItem,
  SkillResolveResult, SkillUndoResolveResult, SwitchTarget, TakenOver, TakeOverExpected, TakeOverSwitch,
} from './types.ts';
import { andList, toolName } from './words.ts';

const stop = (stopped: string): PassResult => ({ stopped, results: [], writes: 0, reloads: [] });
const now = () => new Date().toISOString();
const NOTHING = 'Nothing was changed.';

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
  const root = rootOf(context, tool), there = await folderIdentity(root);
  if (there) return there;
  if (await lstat(root).then(() => true, () => false)) return undefined;
  const landing = await landingOf(root);
  return landing ? { real: landing } : undefined;
}

/** The switch a tool would name Central Knot's copy by, once the pass puts it in its own folder. */
const ownTarget = (context: ShareContext, tool: HarnessId, name: string, like?: SwitchTarget): SwitchTarget =>
  ({ ...(like ?? { name }), folder: name, skillFile: join(rootOf(context, tool), name, 'SKILL.md') });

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
  const there = await entryAt(way.path);
  if (!there || (there.linkTo ?? undefined) !== way.linkTo) return stop(none);
  const links = way.take === 'shared' ? linksThrough(disk, way.path) : [];
  const seen: TakeOverExpected = { kind: way.take, path: way.path, hash: there.hash, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), ...(way.take === 'shared' ? { links } : {}) };
  if (expected && !sameExpected(expected, seen)) return stop(`${item.name}’s copy at ${pathWords(context, way.path)} changed since you looked at it. ${NOTHING} Look again before taking it over.`);
  const id = randomUUID(), record = await recordFor(context, look, item, tool, seen, id);
  if (typeof record === 'string') return stop(`${record} ${NOTHING}`);
  const gate = await libraryGate(context, { start: true, resume });
  if ('refused' in gate) return stop(gate.refused);
  const known = item.versions.some(version => version.hash === there.hash), kept = await keepIt(context, item, tool, seen, way.path);
  if (kept) return stop(`${kept} ${NOTHING}`);
  // Told before anything moves, with all its Undo needs: a crash from here on leaves an entry whose Undo puts back what moved.
  const event: HistoryEvent = { id, at: now(), key, of: 'skill', item: item.name, kind: 'took-over',
    losers: [{ tool, hash: there.hash, path: way.path, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}) }], orderProved: true, takenOver: record };
  const piBefore = record.tools.some(each => each.tool === 'pi-cli') ? await piEntriesFor(context, ownTarget(context, 'pi-cli', item.name)) : undefined;
  const heldOff = switchedOff(context, look, key, record);
  const codexBefore = heldOff.some(each => each.tool === 'codex-cli') ? await codexEnabledRule(context, ownTarget(context, 'codex-cli', item.name)) : false;
  await appendHistory(context, [event]);
  const moved = await moveAway(context, record, event.id);
  if (moved) {
    const { said, kept } = await rollBack(context, record, event.id, moved);
    return { ...stop(said), ...(kept ? { made: [event.id] } : {}) };
  }
  await letGoStaged(context, key);
  // The copies it puts in the tools that had it through the copy taken over are the take-over's: its entry tells them.
  const done = await applySkills(context, tools, [], { only: new Set([key]), told: true });
  const listSaid: string[] = [], switches: TakeOverSwitch[] = [];
  for (const { tool: each, target } of heldOff) {
    const carried = ownTarget(context, each, item.name, target);
    try {
      const { changed, edit } = await setDisabled(context, each, carried, true);
      if (edit) listSaid.push(piListWords(edit));
      if (changed && each !== 'pi-cli') switches.push({ tool: each, target: carried, ...(each === 'codex-cli' && codexBefore ? { priorEnabled: true as const } : {}) });
    } catch { /* A switch that can't be set is said on the line as it is: the copy loads there. */ }
  }
  if (piBefore) {
    const target = ownTarget(context, 'pi-cli', item.name), edit = netEdit(piBefore, await piEntriesFor(context, target) ?? piBefore);
    if (edit) switches.push({ tool: 'pi-cli', target, listEdit: edit });
  }
  if (switches.length || listSaid.length) {
    record.switches = switches;
    if (listSaid.length) event.settingsChanged = listSaid;
    const history = await readHistory(context);
    if (history.some(each => each.id === event.id)) await replaceHistory(context, history.map(each => (each.id === event.id ? event : each)));
  }
  const said = way.take === 'link' ? `Replaced the link in ${toolName(tool)}’s skills folder with Central Knot’s copy.`
    : `Moved the ${way.linkTo !== undefined ? 'link' : 'folder'} at ${pathWords(context, way.path)} into Central Knot’s keeping; other apps that read that folder won’t find it there until you undo this.`;
  const reloads = done.reloads.filter(entry => !heldOff.some(each => each.tool === entry.tool));
  return { ...done, results: [{ item: item.name, harness: tool, outcome: 'written', message: [said, ...(known ? [] : ['It is kept as a version.']), ...listSaid].join(' ') }, ...done.results], made: [event.id], reloads };
}

/**
 * What a take-over of `seen` will record for its Undo (types.ts TakenOver), worked out before anything is written; or why it
 * can't be. The tools it is for: each that has the skill through that copy (a reader of it, or a link to it that goes with it),
 * wants it, and has no copy of its own: the pass after puts Central Knot's copy there.
 */
async function recordFor(context: ShareContext, look: SkillLook, item: LibraryItem, tool: HarnessId, seen: TakeOverExpected, entry: string): Promise<TakenOver | string> {
  const disk = look.disk, linkTools = seen.kind === 'link' ? [tool] : (seen.links ?? []).map(link => link.tool);
  const readers = look.managed.filter(each => disk.ways.get(item.key)?.[each]?.path === seen.path);
  const tools: TakenOver['tools'] = [];
  for (const each of [...new Set([...readers, ...linkTools])]) {
    if (!wantedIn(item, each) || disk.byKey.get(item.key)?.[each]) continue;
    const root = await rootAt(context, each);
    if (!root) return `${toolName(each)}’s skills folder can’t be checked just now.`;
    tools.push({ tool: each, root });
  }
  const links: TakenOver['links'] = [];
  const linked = seen.kind === 'link' ? [{ tool, path: seen.path, linkTo: seen.linkTo! }] : seen.links ?? [];
  for (const link of linked) {
    const root = await folderIdentity(dirname(link.path));
    if (!root) return `${toolName(link.tool)}’s skills folder can’t be checked just now.`;
    links.push({ ...link, root });
  }
  if (seen.kind === 'link') return { placed: item.hash, tools, links };
  const root = await folderIdentity(sharedFolder(context));
  if (!root) return 'The shared skills folder can’t be checked just now.';
  const at = await lstat(seen.path).catch(() => undefined);
  if (!at) return 'That copy is no longer there.';
  const shared = seen.linkTo !== undefined ? { path: seen.path, root, linkTo: seen.linkTo } : { path: seen.path, root, kept: `${entry}/${basename(seen.path)}`, id: `${at.dev}:${at.ino}` };
  return { placed: item.hash, tools, links, shared };
}

/**
 * Keeps what the copy holds as a version (always through keepVersion, which stores missing bytes once, checked, and lists a hash
 * once), and lets go of what tools had through that entry of the shared folder. A version the store has already whose bytes
 * no longer read as it is refused first, with nothing written. Why not, if it couldn't.
 */
async function keepIt(context: ShareContext, item: LibraryItem, tool: HarnessId, seen: TakeOverExpected, path: string): Promise<string | undefined> {
  const stored = await readVersion(context, item.key, seen.hash), tree = stored && await readTree(stored.directory).catch(() => undefined);
  if (stored && tree?.hash !== seen.hash) return 'The version Central Knot keeps of it doesn’t read back as it should.';
  const { library, problem } = await skillKind.open(context, true);
  const held = library.items[item.key];
  if (problem || !held) return problem ?? 'It changed since the page was read.';
  const at = (await folderTime(path).catch(() => undefined))?.at ?? Date.now();
  const keep: Version = { hash: seen.hash, at: new Date(at).toISOString(), from: { how: 'was-in', harness: tool, replacedBy: held.hash } };
  const shelf = { store: (each: LibraryItem, hash: string, content: { directory: string; hash: string }) => skillKind.store(context, each, hash, content), save: () => saveLibrary(context.home, library) };
  const gone = seen.kind === 'shared' ? itemKey(basename(seen.path)) : undefined;
  for (const each of Object.values(library.items)) {
    if (each === held || Object.values(each.throughShared ?? {}).some(folder => itemKey(folder) === gone)) delete each.throughShared;
  }
  try { await keepVersion(shelf, held, keep, { directory: path, hash: seen.hash }); }
  catch (error) { if (!errorCode(error)) throw error; return `Could not keep what it holds: ${plainError(error)}`; }
  return undefined;
}

/** A take of a plugin's version staged by Put only (library.ts A PLUGIN) is let go once a take-over of the item is done. */
async function letGoStaged(context: ShareContext, key: string) {
  const { library } = await skillKind.open(context, true), held = library.items[key];
  if (held?.stagedByPutOnly) { delete held.stagedByPutOnly; await saveLibrary(context.home, library); }
}

/** The tools that read the copy taken over with their own switch keeping it off, and how that switch named it. */
function switchedOff(context: ShareContext, look: SkillLook, key: string, record: TakenOver) {
  return record.tools.flatMap(({ tool }) => {
    const target = loadTarget(loadedCopy(look, key, tool));
    return target && isDisabled(context, look.disk.switches.get(tool)!, target) ? [{ tool, target }] : [];
  });
}

/** Takes out each link and moves the shared entry into Central Knot's keeping; what moved so far, and why it stopped, if it did. */
async function moveAway(context: ShareContext, record: TakenOver, entry: string): Promise<{ why: string; done: number } | undefined> {
  let done = 0;
  try {
    for (const link of record.links) {
      if (!(await isFolder(dirname(link.path), link.root))) throw folderMoved(dirname(link.path));
      context.fault?.('take-over-link');
      await unlink(link.path);
      done++;
    }
    const shared = record.shared;
    if (shared) {
      if (!(await isFolder(dirname(shared.path), shared.root))) throw folderMoved(dirname(shared.path));
      if (shared.linkTo !== undefined) await unlink(shared.path);
      else {
        await mkdir(dirname(takenFolder(context, shared.kept!)), { recursive: true });
        await writeDurably(takenNote(context, entry), JSON.stringify({ at: now(), path: shared.path }));
        context.fault?.('take-over-move');
        await rename(shared.path, takenFolder(context, shared.kept!));
      }
      done++;
    }
    return undefined;
  } catch (error) {
    if (!errorCode(error)) throw error;
    const why = errorCode(error) === 'EXDEV' ? 'Central Knot’s folder is on another disk than the shared skills folder, so the folder can’t be moved there whole.' : plainError(error);
    return { why, done };
  }
}

/**
 * Puts back what moveAway moved before it stopped (`done` of the links, then the shared entry), and words the result. The entry
 * goes only once all of it is back and the copy is where it was, and only from a History that was read: else it stays (`kept`),
 * and its Undo puts back the rest.
 */
async function rollBack(context: ShareContext, record: TakenOver, entry: string, moved: { why: string; done: number }): Promise<{ said: string; kept: boolean }> {
  let back = true;
  for (const link of record.links.slice(0, moved.done)) await symlink(link.linkTo, link.path).catch(() => { back = false; });
  const shared = record.shared, still = shared && await lstat(shared.path).then(() => true, () => false);
  if (shared && !still) back = false;
  if (back) {
    const history = await readHistory(context);
    if (history.some(each => each.id === entry)) await replaceHistory(context, history.filter(each => each.id !== entry));
    await rm(takenNote(context, entry), { force: true }).catch(() => undefined);
    return { said: `Could not take it over: ${moved.why} ${NOTHING}`, kept: false };
  }
  return { said: `Could not take it over: ${moved.why} Part of it moved; its Undo puts it back.`, kept: true };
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
  const notes = (await Promise.all((record.switches ?? []).map(each => revertTakeOverSwitch(context, each.tool, each.target, each.listEdit, each.priorEnabled)))).filter((note): note is string => !!note);
  if (notes.length) return stop(`${notes.join(' ')} The rest was put back; click Undo again to finish.`);
  const event: HistoryEvent = { id: randomUUID(), at: now(), key: past.key, of: 'skill', item: past.item, kind: 'took-over', cause: 'take-over-undo', losers: past.losers, orderProved: true };
  const after = await readHistory(context);
  await replaceHistory(context, [...after.map(each => (each.id === past.id ? { ...each, undoneBy: event.id } : each)), event]);
  // What was kept for it is back where it was: its note goes, and its folder, now empty (one that isn't stays).
  await rm(takenNote(context, past.id), { force: true }).catch(() => undefined);
  await rmdir(dirname(takenFolder(context, `${past.id}/x`))).catch(() => undefined);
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
 * Why a take-over can't be undone now (each place checked, nothing written), or what its Undo still has to do. A place that
 * already holds what goes back there is done: an Undo that stopped part way.
 */
async function undoRefusal(context: ShareContext, look: SkillLook, event: HistoryEvent, item: LibraryItem | undefined): Promise<UndoPlan | string> {
  const pending = item && !item.deleted ? pendingChanges(plan(item, copiesOf(look, item))) : [];
  const held = takeOverHeld(event, item, { managed: look.managed, pending });
  if (held || !item) return held ?? 'It isn’t in Central Knot now.';
  const record = event.takenOver!, plan_: UndoPlan = { copies: [], links: [] };
  for (const { tool, root } of record.tools) {
    // Its skills folder, if it is there, must be the one recorded (a link or another folder in its place is refused), whatever it holds.
    const folder = rootOf(context, tool);
    if (await lstat(folder).then(() => true, () => false) && !(await isFolder(folder, root))) return `${toolName(tool)}’s skills folder isn’t the one it was.`;
    const copy = look.disk.byKey.get(item.key)?.[tool];
    if (!copy) continue;
    // Central Knot's copy as the take-over put it, `applied` there or let go by an Undo that stopped. One that differs is refused,
    // except after that Undo let go of it: then it is his own, and stays.
    const applied = item.applied[tool], ours = copy.hash === record.placed && (applied === record.placed || (record.undoing && applied === undefined));
    if (!ours && !record.undoing) return `${toolName(tool)}’s copy changed since it was taken over.`;
    if (ours) plan_.copies.push({ tool, directory: copy.directory, root });
  }
  for (const link of record.links) {
    const info = await lstat(link.path).catch(() => undefined);
    if (info?.isSymbolicLink() && await readlink(link.path).catch(() => undefined) === link.linkTo) continue;
    const ours = plan_.copies.find(copy => copy.tool === link.tool && itemKey(basename(copy.directory)) === itemKey(basename(link.path)));
    if (info && !ours) return `Something else is at ${pathWords(context, link.path)} now.`;
    if (!(await isFolder(dirname(link.path), link.root))) return `${toolName(link.tool)}’s skills folder isn’t the one it was.`;
    plan_.links.push(link);
  }
  const shared = record.shared;
  if (shared) {
    const info = await lstat(shared.path).catch(() => undefined);
    const back = shared.linkTo !== undefined ? info?.isSymbolicLink() && await readlink(shared.path).catch(() => undefined) === shared.linkTo
      : !!info && `${info.dev}:${info.ino}` === shared.id;
    if (!back) {
      if (info) return `Something else is at ${pathWords(context, shared.path)} now.`;
      if (shared.kept && !(await lstat(takenFolder(context, shared.kept)).then(() => true, () => false))) return 'The folder Central Knot kept for this Undo is gone.';
      if (!(await isFolder(dirname(shared.path), shared.root))) return 'The shared skills folder isn’t the one it was.';
      plan_.shared = shared.linkTo !== undefined ? 'link' : 'move';
    }
  }
  const folders = [...plan_.copies.map(copy => dirname(copy.directory)), ...plan_.links.map(link => dirname(link.path)), ...(plan_.shared ? [dirname(shared!.path)] : [])];
  for (const folder of new Set(folders)) {
    if (!(await folderAccess(context, folder, constants.W_OK).then(() => true, () => false))) return `${pathWords(context, folder)} can’t be written.`;
  }
  return plan_;
}

/** Undo's steps after its checks, each folder checked again just before it changes; why it stopped, if it did. */
async function putBack(context: ShareContext, item: LibraryItem, record: TakenOver, todo: UndoPlan): Promise<string | undefined> {
  const shared = record.shared;
  try {
    if (todo.shared) {
      if (!(await isFolder(dirname(shared!.path), shared!.root))) throw folderMoved(dirname(shared!.path));
      if (todo.shared === 'link') await symlink(shared!.linkTo!, shared!.path);
      else await rename(takenFolder(context, shared!.kept!), shared!.path);
      context.fault?.('undo-shared-back');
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
      await removeFolder(context, copy.directory, record.placed, copy.root);
      context.fault?.('undo-copy-out');
      const link = todo.links.find(each => each.tool === copy.tool && itemKey(basename(each.path)) === itemKey(basename(copy.directory)));
      if (link) await makeLink(link);
    }
    for (const link of todo.links) if (!(await lstat(link.path).then(() => true, () => false))) await makeLink(link);
    return undefined;
  } catch (error) {
    if (!errorCode(error)) throw error;
    return `Could not put it all back: ${errorCode(error) === 'CK_CHANGED' ? (error as Error).message : plainError(error)}`;
  }
}
const makeLink = async (link: TakenOver['links'][number]) => {
  if (!(await isFolder(dirname(link.path), link.root))) throw folderMoved(dirname(link.path));
  await symlink(link.linkTo, link.path);
};

// ---------- Resolve skills ----------

/**
 * Resolve skills' Apply (the module's header, RESOLVE SKILLS): each skill of the plan in turn, after checking it is as previewed,
 * by the clicks its steps are; a skill whose step stops keeps what its earlier steps did, said, with their entries for Undo.
 */
export async function resolveSkills(context: ShareContext, tools: HarnessId[], plan: SkillResolvePlanItem[], resume = false): Promise<SkillResolveResult> {
  const view = await skillsView(context, tools);
  const items: SkillResolveOutcome[] = [], results: DestinationResult[] = [], made: string[] = [], reloads: ReloadChange[] = [];
  let writes = 0;
  const tally = (done: PassResult, mine: string[]) => { results.push(...done.results); writes += done.writes; reloads.push(...done.reloads); mine.push(...done.made ?? []); };
  for (const asked of plan) {
    const fact = view.items.find(each => each.key === asked.key), mine: string[] = [];
    const outcome = (status: SkillResolveOutcome['status'], message: string) => { items.push({ key: asked.key, name: asked.name, status, message, made: mine }); made.push(...mine); };
    if (!fact || !sameSnapshot(snapshotOf(fact, view.tools, view.library[asked.key]), asked.expected)) { outcome('changed', 'It changed since you previewed it, so it was left as it is.'); continue; }
    const steps: (() => Promise<PassResult>)[] = [];
    if (asked.takeIn) {
      const { tool, hash } = asked.takeIn;
      steps.push(() => applySkills(context, tools, [{ key: asked.key, on: true, except: [], seenOn: false, use: tool, useHash: hash }], { only: new Set([asked.key]), resume }));
    }
    for (const step of asked.takeOver ?? []) {
      const { tool, ...expected } = step;
      steps.push(() => takeOver(context, tools, asked.key, tool, resume, expected));
    }
    const adopt = asked.takeOver?.find(step => step.tool === asked.adopt);
    if (adopt) steps.push(async () => adoptVersion(context, tools, asked.key, adopt.hash, resume));
    let stopped: string | undefined;
    for (const step of steps) {
      const done = await step();
      tally(done, mine);
      // A refusal (`unchanged`) or a failure stops the skill; a tool held as it stands (another way, a folder it can't write) doesn't.
      stopped = done.stopped ?? done.results.find(result => result.outcome === 'failed' || result.unchanged)?.message;
      if (stopped) break;
    }
    if (!stopped && asked.takeIn && !(await skillKind.open(context)).library.items[asked.key]?.on) stopped = 'It wasn’t taken in.';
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
 * Resolve skills' Undo: each skill's entries among `eventIds` undone newest first, each by its own History action (Take over's
 * by undoTakeOver, every other by restoreSkill), a skill's earlier entries passed over once one can't be undone: an Add's Undo
 * after a take-over still in place would take out the skill that take-over's Undo needs.
 */
export async function undoResolution(context: ShareContext, tools: HarnessId[], eventIds: string[]): Promise<SkillUndoResolveResult> {
  const history = await readHistory(context);
  const entries = eventIds.map(id => history.find(event => event.id === id)).filter((event): event is HistoryEvent => !!event);
  const byKey = new Map<string, HistoryEvent[]>();
  for (const event of entries) byKey.set(event.key, [...(byKey.get(event.key) ?? []), event]);
  const result: SkillUndoResolveResult = { undone: [], skipped: [], results: [], writes: 0, reloads: [] };
  for (const missing of eventIds.filter(id => !entries.some(event => event.id === id))) result.skipped.push({ id: missing, item: '', reason: 'It is no longer in History.' });
  for (const events of byKey.values()) {
    let blocked: string | undefined;
    for (const event of [...events].reverse()) {
      if (blocked) { result.skipped.push({ id: event.id, item: event.item, reason: blocked }); continue; }
      if (event.undoneBy) continue;
      const done = event.kind === 'took-over' ? await undoTakeOver(context, tools, event.id) : await restoreSkill(context, tools, event.id);
      result.results.push(...done.results); result.writes += done.writes; result.reloads.push(...done.reloads);
      const why = done.stopped ?? done.results.find(each => each.outcome === 'failed' || each.unchanged)?.message;
      if (why) { result.skipped.push({ id: event.id, item: event.item, reason: why }); blocked = `It waits for its later change to be undone first (${why})`; }
      else result.undone.push(event.id);
    }
  }
  return result;
}
