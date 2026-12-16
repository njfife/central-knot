// Skills on Central Knot's library: the adapter for one kind. Read library.ts first (the model, and the one rule for an item
// in the library), then librarypass.ts (the pass, the same for every kind, and `Kind`, the contract a kind implements).
// This module is the skills' Kind (skillKind; its Merge of a source's version is merge.ts mergeSkill) and nothing the pass does itself:
// - what a tool holds of a skill (readDisk): its own copy, a folder in its own skills folder (skillfiles.ts), which is
//   Central Knot's to write and remove; and the ways it has a skill that are not Central Knot's (anotherWay): a link in its
//   folder, a copy in a folder it reads but Central Knot doesn't own (~/.agents/skills), another tool's folder it reads
//   (OpenCode reads Claude Code's) while the skill is really there, or a plugin; and for a tool that had it only through the
//   shared folder, whether that copy, or its link to it, went, or the folder can't be vouched for (lostShared, sharedListing:
//   library.ts THE SHARED FOLDER);
// - why a tool can't be given a skill (cannotTake): a name it reserves, or a shape it won't load (share.ts targetFor);
// - a tool's own switch for a skill (toolFacts, `loads`): read at each look (offIn: off where it keeps out every copy the tool
//   loads). A switch set in a tool, by a person or by Central Knot before the library, is left as it is and shown as a mark on
//   that tool's line. It is written by clearSwitch, its Undo switchBack, and skilltakeover.ts takeOver, which carries it to the
//   copy it makes; by the profiles migration, which releases one an earlier profile set, once (profilemigrate.ts); and by a
//   pass, which keeps Pi's inclusion of Central Knot's copy in step with the copy (skillKind.follow: skillswitch.ts followCopy);
// - where a tool has a skill another way, for its row (toolFacts `way`, types.ts SkillWay), and whether Take over may take that
//   copy (takeRefusal, the one answer, which skilltakeover.ts asks again before it acts; the links it reads: readDisk `links`).
// Around the pass: applySkills and restoreSkill run it for skills (the page's clicks);
// skillsView is the Library's reading of skills (types.ts LibraryView); skillsForRepo is what the Git repo's Push sends. Elsewhere:
// Take over, its Undo and Resolve skills' Apply, skilltakeover.ts; the folders, skillfiles.ts; where things are kept and the
// migration from the earlier record, skillstore.ts and skillmigrate.ts; the row and its words, libraryrow.ts with
// librarypages.ts; History's sentences and actions, historyactions.ts.
import { randomUUID } from 'node:crypto';
import { constants, lstat, readFile, readdir, readlink, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { inside, pathIn, pluginSkills } from './catalogdetail.ts';
import { appendHistory, readHistory, replaceHistory } from './history.ts';
import { isClearedSwitch, libraryAction, libraryEntry } from './historyactions.ts';
import { keepVersion, listed, noteAgainst, pendingEdits, plan, wantedIn } from './library.ts';
import type { LibraryItem, Version, VersionChange } from './library.ts';
import { copiesOf, foundCopies, foundFacts, lookFor, problemPathsOf, restore, runPass, unreadIn, unreadPathsOf, unreadReasons, unseenIn, type Disk, type Kind, type Look, type PassOptions, type Wanted } from './librarypass.ts';
import { libraryWords } from './libraryrow.ts';
import type { PluginCopy } from './marketplaces.ts';
import { comparableText } from './pluginstatus.ts';
import { installedPlugins, pluginHolds, SAFE_NAME, throughPlugins, type GivenByPlugin, type PluginContext, type PluginHold } from './plugins.ts';
import { takesPlugins } from './presence.ts';
import { destinationReloads } from './reload.ts';
import { errorCode, folderAccess, itemKey, landingOf, storeDirectory, libraryGate, notCopied, plainError, readTree, shownText, syncGate, targetFor, writeAccess, type ShareContext, type Tree } from './share.ts';
import { alsoReads, folderIdentity, folderTime, lockedRoot, placeFolder, readCopy, readShape, readSkillsFolder, recoverFolders, removeFolder,
  rootOf, rootProblem, sharedFolder, swapFolder, type FolderReads, type SkillCopy } from './skillfiles.ts';
import { copyTimes, openLibrary, readVersion, recordedSkills, saveLibrary, storeVersion, type SkillContent } from './skillstore.ts';
import { mergeSkill } from './merge.ts';
import { pluginLink } from './sourcelink.ts';
import { sourceFacts } from './sources.ts';
import { pluginsRecordHold } from './sourcestore.ts';
import { followCopy, isDisabled, namesCopy, piListWords, readKeptOverrides, readSwitchFile, setDisabled, switchFailure, type ListEdit, type SwitchFile } from './skillswitch.ts';
import { agentInPi, agentKind, applyAgents } from './agents.ts';
import { harnesses, isSkillEntry, toolConfigRoot } from './harnesses.ts';
import { displayPath } from './machine.ts';
import type {
  Change, DestinationResult, HarnessId, HistoryEvent, LibraryFacts, LibraryView, PassResult, PluginSkillRef, Skill, SkillWay, SkillWayLink, FileRead, SwitchTarget, SyncNotice, SyncView, ThroughPlugin, ToolCopy,
} from './types.ts';
import { andList, notManagedHere, problemText, throughPlugin, toolName } from './words.ts';

const iso = (ms: number) => new Date(ms).toISOString();
const nameOf = (tool: HarnessId) => toolName(tool);
/** A path as a sentence says it: under the real home from ~, under another home from "…", with `/` separators. */
export const pathWords = (context: Pick<ShareContext, 'home' | 'mode'>, path: string, platform = process.platform): string => {
  const slash = platform === 'win32' ? '\\' : '/';
  return path.startsWith(`${context.home}${slash}`)
    ? `${context.mode === 'actual' ? '~' : '…'}${displayPath(path.slice(context.home.length), platform)}`
    : displayPath(path, platform);
};
/** A skill's first line of body text, which the copy question quotes to tell copies apart. */
const bodyLine = (content: string) => content.replace(/^﻿?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '').split(/\r?\n/)
  .map(line => line.trim()).find(line => line && !line.startsWith('#')) ?? '';

// ---------- What the tools hold ----------

/**
 * A copy a tool has that is no copy of Central Knot's: how it has it (said on its line), where, and what kind of place that is
 * (`from`, types.ts SkillWay's kinds; `tool`, the tool whose folder it is, for `tool-folder`); `throughShared`, its folder's name
 * in the shared skills folder, where it is the copy there or a link to it (library.ts THE SHARED FOLDER). `take`: the kind of
 * copy Take over can make Central Knot's (a link in the tool's own folder, or an entry in the shared folder, itself a link there
 * where `linkTo` is set), with what it holds (`copy`) and why it won't be taken over whatever the skill (`refused`; the rest is
 * takeRefusal's).
 */
interface Way {
  why: string; path: string; from: 'shared' | 'link' | 'tool-folder' | 'pinned-root' | 'folder'; tool?: HarnessId;
  take?: 'link' | 'shared'; linkTo?: string; throughShared?: string; copy?: SkillCopy; refused?: string;
}
/**
 * A link in a managed tool's own skills folder (a pinned one too; SkillDisk sharedLinks, without `tool`: one in the shared folder
 * itself), where it leads: `landing`, the real path it ends at; `through`, its entry in the shared folder by key, where it names one there;
 * `fixed`, why Central Knot can't take it out.
 */
export interface LinkSeen { tool: HarnessId; key: string; path: string; linkTo: string; landing?: string; through?: string; fixed?: string }

/** What the managed tools hold of skills now (librarypass.ts Disk), and what the page and the held reasons read besides. */
export interface SkillDisk extends Disk<SkillCopy> {
  /** The copy each tool loads outside Central Knot's own folder; for Pi, its own link's copy even where a shared folder is the way (readAlsoRead). */
  outside: Map<string, Partial<Record<HarnessId, SkillCopy>>>;
  /** The ways each tool has a skill outside its own folder, by key: a link in its folder, a folder it reads that isn't Central Knot's. */
  ways: Map<string, Partial<Record<HarnessId, Way>>>;
  /** A tool that reads another managed tool's own skills folder (OpenCode reads Claude Code's), and whose. */
  readsFrom: Partial<Record<HarnessId, HarnessId>>;
  /** Skills whose folder in some tool can't be copied as it is (skillfiles.ts FolderRead uncopied), by key: each a row. */
  uncopied: Set<string>;
  /** What each tool's plugins bring, by key. */
  through: Map<HarnessId, Map<string, GivenByPlugin>>;
  /** Each skill's SKILL.md as a tool would load it: the current version's, else a copy's (whether a tool would load it). */
  shapes: Map<string, Skill>;
  /** Each tool's switch file, read once (skillswitch.ts). */
  switches: Map<HarnessId, SwitchFile>;
  /** The shared skills folder's folders by key, or why it can't be vouched for now (sharedListing). */
  sharedNow: Set<string> | string;
  /** Links in a tool's own folder that lead nowhere, by `tool:key`, each with its folder's name in the shared folder if it led there. */
  dangling: Map<string, string | undefined>;
  /**
   * Every link in the managed tools' own skills folders that leads to a folder, read once here, for Take over of a shared folder
   * (takeRefusal): which go with it, and which would be left leading nowhere. `fixed`: why Central Knot can't take that link out
   * (its folder is a link, another's, or can't be written).
   */
  links: LinkSeen[];
  /** The links in the shared skills folder itself (no `tool`), read once here: one leading to an entry there keeps that entry where it is. */
  sharedLinks: Omit<LinkSeen, 'tool'>[];
  /** Why nothing is taken out of the shared skills folder at all now, if so: it is a link or elsewhere, can't be written, or a managed tool's skills folder can't be read. */
  sharedProblem?: string;
  /** Why a folder there can't be moved into Central Knot's own keeping now, if so (keepingProblem): its folder a link, on another disk, or not writable. */
  keepingProblem?: string;
  /** Every name directly in each managed tool's own skills folder, by its key: files, folders that are no skill and links too. */
  names: Map<HarnessId, Map<string, string[]>>;
  switchedOff: Map<string, HarnessId[]>;
  /** How a tool has the skill another way, if it does (library.ts held `anotherWay`), On or Off. */
  anotherWay(item: Wanted, tool: HarnessId): string | undefined;
  /** For an item linked to a plugin, in a tool that takes the plugin: plugins.ts pluginHolds, asked before every other reason. */
  linked(item: Wanted, tool: HarnessId): PluginHold | undefined;
  /** Why a tool can't be given the skill, if it can't. */
  cannotTake(item: Wanted, tool: HarnessId): string | undefined;
}
export type SkillLook = Look<SkillContent, SkillCopy, SkillDisk>;

/** The label the page gives a tool's own skills folder ("Claude Code skills"). */
const ownLabel = (tool: HarnessId) => harnesses[tool].skillRoots('', '')[0].label;

/** Reads each managed tool's skills (one FolderReads map hashes each real folder once for this read): its own folder, the folders it also reads, its plugins and its switches. */
export async function readDisk(context: ShareContext, managed: HarnessId[]): Promise<SkillDisk> {
  const recorded = Object.values(await recordedSkills(context.home)), sharedAt = await landingOf(sharedFolder(context));
  const reads: FolderReads = new Map(); // local to this readDisk: never kept past its return
  const disk: SkillDisk = {
    byKey: new Map(), unseen: new Map(), uncopied: new Set(), locked: new Map(), problems: [], problemPaths: new Map(), unreadPaths: new Map(), outside: new Map(), ways: new Map(), readsFrom: {},
    through: await throughPlugins(context, managed, 'skill'), shapes: new Map(), switches: new Map(), switchedOff: new Map(),
    sharedNow: new Set(), dangling: new Map(), links: [], sharedLinks: [], names: new Map(), holdsBack: new Map(),
    linked: await pluginHolds(context, managed, 'skill'),
    anotherWay: (item, tool) => anotherWay(disk, managed, item, tool)?.why,
    cannotTake: (item, tool) => cannotTake(context, disk, item, tool),
    held: (item, tool) => {
      const other = anotherWay(disk, managed, item, tool);
      if (other) return { why: other.why, anotherWay: true, ...(other.throughShared ? { throughShared: other.throughShared } : {}) };
      const why = disk.cannotTake(item, tool);
      return why ? { why } : undefined;
    },
    // A tool that won't take the skill (its shape, a name it reserves) keeps any copy it has.
    refuses: (item, tool) => disk.cannotTake(item, tool),
    lostShared: (item, tool) => lostShared(context, disk, item, tool),
    differentCopy: (item, tool) => {
      const source = disk.readsFrom[tool];
      // A link or a reader of an excluded tool's own copy cannot be pointed at a different version by writing here.
      const local = source && item.except.includes(source) && !item.applied[source] ? copyInRead(disk, item.key, tool) : undefined;
      const held = disk.outside.get(item.key)?.[tool] ?? local;
      return held && held.hash !== item.hash ? `${toolName(tool)} reads a different copy from ${held.skill.realDirectory}. Choose another destination.` : undefined;
    },
    readers: (item, tool) => readers(context, disk, managed, item, tool),
    folderReaders: tool => managed.filter(each => disk.readsFrom[each] === tool),
  };
  const sound: HarnessId[] = [];
  for (const tool of managed) if (await readOwnFolder(context, disk, tool, sharedAt, reads)) sound.push(tool);
  disk.sharedProblem = await sharedFolderProblem(context) ?? managed.flatMap(tool => (disk.unreadPaths!.has(tool)
    ? [`${nameOf(tool)}’s skills folder can’t be read, so its links to the shared skills folder can’t be checked.`] : []))[0];
  if (sharedAt) disk.sharedLinks = await linksIn(sharedFolder(context), sharedAt, sharedAt);
  disk.keepingProblem = await keepingProblem(context);
  // Where the links in the tools' own folders lead in the shared folder, there or not: folders it is known to hold.
  const linked = [...disk.dangling.values(), ...[...disk.ways.values()].flatMap(ways => Object.values(ways).map(way => way?.throughShared))];
  disk.sharedNow = await sharedListing(context, recorded, linked.filter((folder): folder is string => !!folder));
  if (typeof disk.sharedNow === 'string') disk.problems.push(disk.sharedNow);
  // While it can't be vouched for, a tool that reads it may have any skill through it: its own copies are unseen too, so nothing
  // is taken in from them, written over or removed (library.ts THE SHARED FOLDER). copyRead and the found copies read this.
  if (typeof disk.sharedNow === 'string') for (const [key, slot] of disk.byKey) for (const tool of managed) {
    if (!slot[tool] || !readsShared(context, tool)) continue;
    const at = `${tool}:${key}`, why = waitsForShared(context, tool);
    disk.unseen.set(at, why); disk.holdsBack!.set(at, why);
  }
  await readAlsoRead(context, disk, managed, sound, sharedAt, reads);
  // A skill's shape: its current version's SKILL.md where the library has it, else a copy's (readShape reads SKILL.md alone,
  // so a stored version whose SKILL.md reads still gives its shape if a companion file under .central-knot is unreadable or a link).
  for (const item of recorded) {
    const version = item.deleted ? undefined : await readVersion(context, item.key, item.hash);
    const shape = version && await readShape(version.directory);
    if (shape) disk.shapes.set(item.key, { ...shape, folder: item.name });
  }
  for (const [key, slot] of [...disk.byKey, ...disk.outside]) if (!disk.shapes.has(key)) disk.shapes.set(key, Object.values(slot).find(Boolean)!.skill);
  // The tools whose own switch keeps every copy they load out: for the rule (librarypass.ts Disk.switchedOff).
  for (const key of new Set([...disk.byKey.keys(), ...disk.outside.keys()])) {
    const off = managed.filter(tool => offIn(context, disk, key, tool));
    if (off.length) disk.switchedOff.set(key, off);
  }
  return disk;
}

/** Notes one tool's way to a skill, or its copy outside its own folder, unless that tool has one there already. */
const add = <T>(map: Map<string, Partial<Record<HarnessId, T>>>, key: string, tool: HarnessId, value: T) => { if (!map.get(key)?.[tool]) map.set(key, { ...map.get(key), [tool]: value }); };
/** A folder's copies and the copies its links lead to. */
const copiesIn = (read: Awaited<ReturnType<typeof readSkillsFolder>>) => [...read.copies, ...read.links.flatMap(link => (link.copy ? [link.copy] : []))];

/**
 * One tool's own skills folder: its copies (Central Knot's to write and remove), its links (a way it has a skill that isn't
 * Central Knot's), and what can't be read. A folder that is itself a link, or another's, is pinned: every skill in it is one
 * the tool has another way, and nothing is written there. True when the folder is sound (another tool's reader may use it).
 */
async function readOwnFolder(context: ShareContext, disk: SkillDisk, tool: HarnessId, sharedAt: string | undefined, reads: FolderReads): Promise<boolean> {
  const root = rootOf(context, tool), read = await readSkillsFolder(tool, root, ownLabel(tool), reads);
  for (const [key, why] of read.unseen) disk.unseen.set(`${tool}:${key}`, why);
  const unread = read.unseen.get('*');
  if (unread) { disk.unreadPaths!.set(tool, root); disk.problems.push(unread); disk.problemPaths!.set(unread, root); }
  for (const key of read.uncopied) disk.uncopied.add(key);
  const pinned = await rootProblem(context, tool), locked = pinned ? undefined : await lockedRoot(context, tool);
  // A link's text is read from the folder that really holds it: one relative to a linked folder above it leads from there.
  const at = await realpath(root).catch(() => root), fixed = pinned ?? locked;
  disk.links.push(...(await linksIn(root, at, sharedAt)).map(link => ({ tool, ...link, ...(fixed ? { fixed } : {}) })));
  const names = new Map<string, string[]>();
  for (const name of await readdir(root).catch(() => [] as string[])) names.set(itemKey(name), [...(names.get(itemKey(name)) ?? []), name]);
  disk.names.set(tool, names);
  if (pinned) {
    disk.locked.set(tool, { why: pinned });
    for (const copy of copiesIn(read)) {
      add(disk.ways, copy.key, tool, { why: `${nameOf(tool)} reads it in ${root}. ${pinned}`, path: copy.directory, from: 'pinned-root' });
      add(disk.outside, copy.key, tool, copy);
    }
    return false;
  }
  if (locked) disk.locked.set(tool, { why: locked });
  for (const copy of read.copies) add(disk.byKey, copy.key, tool, copy);
  for (const link of read.links) {
    const target = resolve(at, link.linkTo), to = pathWords(context, target), throughShared = await sharedName(target, sharedAt);
    const why = `${nameOf(tool)} has it through a link in its skills folder (to ${to}), which is not Central Knot’s copy.`;
    add(disk.ways, link.key, tool, { why, path: link.path, from: 'link', take: 'link', linkTo: link.linkTo, ...(link.copy ? { copy: link.copy } : {}),
      ...(throughShared ? { throughShared } : {}) });
    if (link.copy) add(disk.outside, link.key, tool, link.copy);
  }
  for (const [key, linkTo] of read.broken) disk.dangling.set(`${tool}:${key}`, await sharedName(resolve(at, linkTo), sharedAt));
  return true;
}

/**
 * Why a folder in the shared skills folder can't be moved, whole, into Central Knot's own keeping now (skilltakeover.ts): Central
 * Knot's folder, or the folder it keeps them in, is a link; it is on another disk than the shared folder; or it can't be written.
 */
async function keepingProblem(context: ShareContext): Promise<string | undefined> {
  const store = storeDirectory(context.home), taken = join(store, 'taken'), notPlain = 'Central Knot’s own folder for what it keeps isn’t a plain folder, so nothing is moved there.';
  const [own, kept, shared] = await Promise.all([lstat(store).catch(() => undefined), lstat(taken).catch(() => undefined), stat(sharedFolder(context)).catch(() => undefined)]);
  if ((own && (!own.isDirectory() || own.isSymbolicLink())) || (kept && (!kept.isDirectory() || kept.isSymbolicLink()))) return notPlain;
  // The folder the move is made in, or (not made yet: a first take-over makes it) the nearest one there is on the way to it.
  let nearest = kept ? taken : own ? store : dirname(store), at = await stat(nearest).catch(() => undefined);
  while (!at && dirname(nearest) !== nearest) { nearest = dirname(nearest); at = await stat(nearest).catch(() => undefined); }
  if (!at?.isDirectory()) return notPlain;
  if (shared && shared.dev !== at.dev) return 'Central Knot’s own folder is on another disk than the shared skills folder, so the folder can’t be moved there whole.';
  return await folderAccess(context, nearest, constants.W_OK).then(() => undefined, () => 'Central Knot’s own folder can’t be written.');
}

/** An entry's key in the shared skills folder: its name where the disk tells case apart (Linux), else without case. */
export const sharedKey = (name: string) => (process.platform === 'linux' ? name : itemKey(name));

/**
 * Every link directly in `folder`, whatever it leads to (a skill, a folder with no SKILL.md, a file, nothing): its key, text, the
 * real path it ends at (`landing`, none where it leads nowhere), and its entry in the shared folder where it names one (`through`).
 * `at`: the folder's real path, which a link's text is read from.
 */
async function linksIn(folder: string, at: string, sharedAt: string | undefined): Promise<Omit<LinkSeen, 'tool'>[]> {
  const found: Omit<LinkSeen, 'tool'>[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isSymbolicLink()) continue;
    const path = join(folder, entry.name), linkTo = await readlink(path).catch(() => undefined);
    if (linkTo === undefined) continue;
    const landing = await realpath(path).catch(() => undefined), through = await sharedName(resolve(at, linkTo), sharedAt);
    found.push({ key: itemKey(entry.name), path, linkTo, ...(landing ? { landing } : {}), ...(through ? { through: sharedKey(through) } : {}) });
  }
  return found;
}

/**
 * Why nothing is moved out of the shared skills folder now, if so: ~/.agents or ~/.agents/skills is a link or isn't a folder, so
 * an entry there may really be elsewhere (skilltakeover.ts moves an entry only out of the real ~/.agents/skills of this home).
 */
async function sharedFolderProblem(context: ShareContext): Promise<string | undefined> {
  const shared = sharedFolder(context), at = pathWords(context, shared);
  const [agents, folder] = await Promise.all([lstat(dirname(shared)).catch(() => undefined), lstat(shared).catch(() => undefined)]);
  if (!agents || !folder) return undefined;
  const home = await realpath(context.home).catch(() => undefined), real = await realpath(shared).catch(() => undefined);
  if (agents.isSymbolicLink() || folder.isSymbolicLink() || !folder.isDirectory() || !home || real !== join(home, '.agents', 'skills')) {
    return `The shared skills folder (${at}) is a link or leads elsewhere, so Central Knot takes nothing out of it.`;
  }
  if (!(await folderAccess(context, shared, constants.W_OK).then(() => true, () => false))) return `The shared skills folder (${at}) can’t be written, so nothing is taken out of it.`;
  return undefined;
}

/** The name of `directory` in the shared skills folder (`sharedAt`, its landing), if it is one there. */
const sharedName = async (directory: string, sharedAt: string | undefined) =>
  (await landingOf(dirname(directory)) === sharedAt ? basename(directory) : undefined);

/**
 * The folders each tool also reads: another managed tool's own (`readsFrom`: its copies are that tool's), or one Central Knot
 * doesn't own, whose copies are ways the tool has a skill. A copy in ~/.agents/skills can be taken over, unless a tool's own
 * skills folder is that folder (the only copy it can have). Each tool's own switch file is read here too.
 */
async function readAlsoRead(context: ShareContext, disk: SkillDisk, managed: HarnessId[], sound: HarnessId[], shared: string | undefined, reads: FolderReads) {
  let onlyIn: HarnessId | undefined;
  for (const tool of managed) if (!onlyIn && disk.locked.has(tool) && await landingOf(rootOf(context, tool)) === shared) onlyIn = tool;
  for (const tool of managed) {
    const switches = await readSwitchFile(context, tool);
    disk.switches.set(tool, switches);
    for (const { path, label } of alsoReads(context, tool)) {
      const landing = await landingOf(path);
      const owner = [] as HarnessId[];
      for (const other of sound) if (other !== tool && landing === await landingOf(rootOf(context, other))) owner.push(other);
      if (owner.length) { disk.readsFrom[tool] = owner[0]; continue; }
      const take = landing === shared ? 'shared' as const : undefined;
      const onlyCopy = take && onlyIn ? `${nameOf(onlyIn)}’s own skills folder is the shared skills folder itself, so the copy there is the only one it can have.` : undefined;
      // Another tool's own folder that Central Knot doesn't manage (that tool left out, or not installed): what is there stays
      // as it is, an item Off included, and this tool still loads it.
      let away: HarnessId | undefined;
      for (const other of Object.keys(harnesses) as HarnessId[]) if (!away && other !== tool && !managed.includes(other) && landing === await landingOf(rootOf(context, other))) away = other;
      const why = away ? `${nameOf(tool)} loads the copy in ${nameOf(away)}’s skills folder (${pathWords(context, path)}), which Central Knot doesn’t manage here.`
        : `${nameOf(tool)} also reads a copy at ${pathWords(context, path)}, which is not Central Knot’s.`;
      const from = take ? 'shared' as const : away ? 'tool-folder' as const : 'folder' as const;
      const read = await readSkillsFolder(tool, path, label, reads), linkOf = new Map(read.links.map(link => [link.path, link.linkTo]));
      for (const copy of copiesIn(read)) {
        // In the shared folder itself, or through a link in another tool's folder that leads there (OpenCode reads Claude Code's):
        // while that folder can't be vouched for, no way and no copy found (library.ts THE SHARED FOLDER).
        const throughShared = landing === shared ? copy.name : await sharedName(copy.skill.realDirectory, shared);
        if (throughShared && typeof disk.sharedNow === 'string') continue;
        // A copy its own switch keeps out is no way to the skill while the copy in its own folder is let in (Pi's list goes by
        // path): that one stays, rather than give way to one the tool doesn't load.
        const here = disk.byKey.get(copy.key)?.[tool];
        if (here && isDisabled(context, switches, switchTarget(copy)) && !isDisabled(context, switches, switchTarget(here))) continue;
        // This copy, not a link in the tool's own folder, is the way said and taken over: Central Knot's copy in place of
        // the link would be one too many while the tool still reads this one (library.ts), and go again. Pi loads such a skill
        // by the link's path, which it finds first (measured), so for Pi the link's copy stays the one its switch names.
        if (disk.ways.get(copy.key)?.[tool]?.take === 'link') { delete disk.ways.get(copy.key)![tool]; if (tool !== 'pi-cli') delete disk.outside.get(copy.key)![tool]; }
        const linkTo = linkOf.get(copy.directory), refused = onlyCopy ?? (take && !linkTo ? await holdsGit(copy.directory) : undefined);
        add(disk.ways, copy.key, tool, { why, path: copy.directory, from, ...(away ? { tool: away } : {}), take, copy, ...(linkTo !== undefined ? { linkTo } : {}),
          ...(refused ? { refused } : {}), ...(throughShared ? { throughShared } : {}) });
        add(disk.outside, copy.key, tool, copy);
      }
    }
  }
}

/** Why a folder in the shared skills folder isn't taken over: a Git folder inside, which no version or copy of Central Knot's carries. */
async function holdsGit(directory: string): Promise<string | undefined> {
  const visit = async (folder: string): Promise<boolean> => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name === '.git') return true;
      if (entry.isDirectory() && await visit(join(folder, entry.name))) return true;
    }
    return false;
  };
  const git = await visit(directory).catch(() => undefined);
  return git === undefined ? 'Something in it can’t be read, so it stays where it is.'
    : git ? 'It holds a Git folder (.git), which Central Knot’s copies leave out, so it stays where it is.' : undefined;
}

/**
 * How a tool has a skill another way, if it does, in the order it is said: a plugin brings it; a link in its own folder, or a
 * copy in a folder it reads that Central Knot doesn't own; or the folder of another managed tool it reads, where the skill is
 * really there (wanted in that tool, which can be given it), or where a copy Central Knot didn't put stays. A reader of a
 * tool the skill is kept out of, whose copy there is Central Knot's and leaves this pass, has it no other way.
 */
/** How anotherWay found a tool has a skill: its words (`why`), and where (`fact`: the row's types.ts SkillWay, less what Take over reads). */
type OtherWay = Pick<Way, 'why' | 'throughShared'> & { readsFrom?: HarnessId; way?: Way; fact: { kind: 'plugin'; plugin?: string } | { kind: 'tool-folder'; from: HarnessId; managed: boolean } | undefined };
function anotherWay(disk: SkillDisk, managed: HarnessId[], item: Wanted, tool: HarnessId, depth = 0): OtherWay | undefined {
  // A plugin's item, in a tool that takes the plugin, has no other way than the plugin (cannotTake says the rest).
  const linked = disk.linked(item, tool);
  if (linked) return linked.anotherWay ? { why: linked.why, fact: { kind: 'plugin' } } : undefined;
  const given = pluginFor(disk, item, tool);
  if (given) return { why: throughPlugin(tool, given), fact: { kind: 'plugin', plugin: given.plugin } };
  const way = disk.ways.get(item.key)?.[tool];
  if (way) return { why: way.why, ...(way.throughShared ? { throughShared: way.throughShared } : {}), way, fact: way.tool ? { kind: 'tool-folder', from: way.tool, managed: false } : undefined };
  const source = disk.readsFrom[tool];
  if (!source || !managed.includes(source) || depth) return undefined;
  const there = toolName(source), fact = { kind: 'tool-folder' as const, from: source, managed: true };
  const reallyThere = wantedIn(item, source) && !disk.locked.has(source) && !disk.cannotTake(item, source) && !anotherWay(disk, managed, item, source, depth + 1);
  // Said as it is now: a copy there, or (a found skill, say) the folder it will be in once it is on there;
  // for found rows, libraryrow.ts detailLine shortens this using readBy (who would read that folder per readers).
  if (reallyThere) return disk.byKey.get(item.key)?.[source]
    ? { readsFrom: source, why: `${nameOf(tool)} reads ${there}’s copy, in ${there}’s skills folder.`, fact }
    : { why: `${nameOf(tool)} reads ${there}’s skills folder, so it gets the skill from there once it is on in ${there}.`, fact };
  const left = !!disk.byKey.get(item.key)?.[source] && item.applied[source] === undefined;
  const leftThere = { why: `${nameOf(tool)} reads a copy in ${there}’s skills folder, which is not Central Knot’s.`, fact };
  if (!wantedIn(item, source) && (left || unseenIn(disk, source, item.key))) return leftThere;
  return undefined;
}

/**
 * Managed tools that read `source`'s skills folder and would load `item` from there (can take its shape, no copy or way of
 * their own, not denied in their own settings), when `source` itself is managed, writable and can take a copy of its own.
 */
function readers(context: ShareContext, disk: SkillDisk, managed: HarnessId[], item: Wanted, source: HarnessId): HarnessId[] {
  if (!managed.includes(source) || disk.locked.has(source) || disk.cannotTake(item, source) || anotherWay(disk, managed, item, source, 1) || unseenIn(disk, source, item.key)) return [];
  const shape = disk.shapes.get(item.key);
  const target: SwitchTarget = { folder: item.name, name: shape && !shape.opencodeProblem ? shape.name : item.name, skillFile: join(rootOf(context, source), item.name, 'SKILL.md') };
  return managed.filter(tool => disk.readsFrom[tool] === source && !disk.byKey.get(item.key)?.[tool] && !unseenIn(disk, tool, item.key)
    && !disk.cannotTake(item, tool) && !disk.linked(item, tool) && !pluginFor(disk, item, tool) && !disk.ways.get(item.key)?.[tool]
    && !isDisabled(context, disk.switches.get(tool)!, target));
}

/**
 * The shared skills folder's folders by key when it can be vouched for; else why not (library.ts THE SHARED FOLDER), said once
 * among the problems: it can't be listed; or, of the folders it is known to hold (the record's, and those a link in a tool's own
 * folder leads to: `linked`), it is missing, or lists none of them (a volume not mounted, another folder in its place; and a
 * person who removed every one: the line names them, and the way out). Known to hold none, it is as it lists.
 */
async function sharedListing(context: ShareContext, recorded: LibraryItem[], linked: string[]): Promise<Set<string> | string> {
  const had = recorded.filter(item => !item.deleted && Object.keys(item.throughShared ?? {}).length);
  const known = new Map(had.flatMap(item => Object.values(item.throughShared!).map(folder => [itemKey(folder), item.name] as const)));
  for (const folder of linked) if (!known.has(itemKey(folder))) known.set(itemKey(folder), folder);
  const names = known.size ? ` (${andList([...new Set(known.values())])})` : '';
  const at = pathWords(context, sharedFolder(context));
  const why = (state: string, until: string) =>
    `The shared skills folder (${at}) ${state}, so Central Knot changes nothing for the skills tools read there${names} until ${until}.`;
  let listed: Set<string>;
  try { listed = new Set((await readdir(sharedFolder(context))).map(itemKey)); }
  catch (error) {
    if (errorCode(error) !== 'ENOENT') return why('can’t be read', 'it can be');
    const missing = why('isn’t there', 'it is back; a skill turned on meanwhile waits for it too (if you removed it, turn them off and remove any link into it)');
    return known.size ? missing : new Set();
  }
  const noneOfThem = known.size && ![...known.keys()].some(folder => listed.has(folder));
  return noneOfThem ? why('holds none of them', 'they are back (if you removed them, turn them off and remove any link to them)') : listed;
}

/** Whether a tool reads the shared skills folder itself (Copilot CLI, Codex, Pi and OpenCode do; Claude Code doesn't). */
const readsShared = (context: ShareContext, tool: HarnessId) => alsoReads(context, tool).some(root => root.path === sharedFolder(context));
/** Why a tool that may have a skill through the shared folder is unseen while that folder can't be vouched for. */
const waitsForShared = (context: ShareContext, tool: HarnessId) =>
  `${nameOf(tool)} waits for the shared skills folder (${pathWords(context, sharedFolder(context))}) to be back: nothing is written there until then.`;

/**
 * Disk.lostShared for skills, for a tool with no copy and no other way. While the shared folder can't be vouched
 * for: unseen where the tool may have had the skill through it (it reads that folder, holds a link that leads nowhere, or had it
 * so). Else, for a tool that had it so (`throughShared`): its folder not listed there, the copy was deleted (`copy`); still
 * there: a tool that reads the shared folder can't read it for sure, and a link that leads nowhere is there still (unseen); a tool
 * that doesn't read the shared folder (Claude Code) had it by a link, now gone (`link`).
 */
function lostShared(context: ShareContext, disk: SkillDisk, item: Wanted, tool: HarnessId): 'copy' | 'link' | { unseen: string } | undefined {
  const folder = item.throughShared?.[tool], dangling = disk.dangling.has(`${tool}:${item.key}`), reads = readsShared(context, tool);
  if (typeof disk.sharedNow === 'string') return folder || dangling || reads ? { unseen: waitsForShared(context, tool) } : undefined;
  if (!folder) return undefined;
  if (!disk.sharedNow.has(itemKey(folder))) return 'copy';
  if (!reads && !dangling) return 'link';
  return { unseen: `${nameOf(tool)} can’t reach its copy in the shared skills folder for sure just now. Nothing changes there until it can.` };
}

/**
 * The SKILL.md a tool would be given for `item` as asked: the found copy whose content is the item's version, where one is (a
 * choice of copy asks of the copy chosen: librarypass.ts choiceWrites), else readDisk's shape, the current version's or a copy's.
 */
const shapeOf = (disk: SkillDisk, item: Pick<Wanted, 'key' | 'hash'>): Skill | undefined =>
  [...Object.values(disk.byKey.get(item.key) ?? {}), ...Object.values(disk.outside.get(item.key) ?? {})].find(copy => copy && copy.hash === item.hash)?.skill
    ?? disk.shapes.get(item.key);

/**
 * The plugin a tool has this skill through, if it does: a plugin skill of that name is this one when its SKILL.md is the
 * skill's as asked (shapeOf), or when the skill is linked to that plugin (`link`, as pluginrows.ts onOwnRow folds it: a version taken back in Pi,
 * library.ts TAKEN BACK); another one that only shares the name is not. Turned off there or not, as for every kind (plugins.ts
 * partsHolding).
 */
function pluginFor(disk: SkillDisk, item: Pick<Wanted, 'key' | 'hash'>, tool: HarnessId, link?: string): ThroughPlugin | undefined {
  const given = disk.through.get(tool)?.get(item.key), shape = shapeOf(disk, item);
  if (!given) return undefined;
  const same = given.text !== undefined && !!shape && comparableText(given.text) === comparableText(shape.content);
  if (!same && link !== pluginLink(given.plugin, given.marketplace)) return undefined;
  const { text: _text, ...plugin } = given;
  return plugin;
}

/** Why a tool can't take or load a skill by its name and SKILL.md shape (reserved name, dot folder, missing frontmatter, or tool-specific limit). */
export function skillCannotLoad(tool: HarnessId, name: string, shape?: Skill): string | undefined {
  if (harnesses[tool].reservedSkills.includes(name)) return `${nameOf(tool)} reserves the name “${name}”.`;
  return shape ? targetFor(tool, '', { ...shape, folder: name }).skipped : undefined;
}

/** Why a tool can't be given a skill (librarypass.ts Disk.held, without `anotherWay`): a plugin's item where the plugin isn't, its name, or its shape. */
function cannotTake(context: ShareContext, disk: SkillDisk, item: Wanted, tool: HarnessId): string | undefined {
  const linked = disk.linked(item, tool);
  if (linked && !linked.anotherWay) return linked.why;
  return skillCannotLoad(tool, item.name, shapeOf(disk, item));
}

/**
 * Why a tool won't load a skill of this shape (its SKILL.md's frontmatter), if it won't: the one answer to "will this tool load
 * this content". The plan asks it of the current version (cannotTake, through Disk.refuses), and the pass asks it of what it
 * is about to write (skillKind.refusesToLoad, from librarypass.ts writeCopy), which may be an edit this same pass took in. A
 * give-back (librarypass.ts giveBackCopy) puts a tool's own copy back as it was and doesn't ask.
 */
function wontLoad(context: ShareContext, tool: HarnessId, name: string, shape: Skill): string | undefined {
  return targetFor(tool, join(rootOf(context, tool), name), { ...shape, folder: name }).skipped;
}

// ---------- The skills' Kind ----------

/** Skills as a kind of item (librarypass.ts Kind): one folder per skill in each tool's own skills folder. */
export const skillKind: Kind<SkillContent, SkillCopy, SkillDisk> = {
  kind: 'skill',
  // The item and its copy as the page names them (libraryrow.ts libraryWords); a tool's folder of them only the pass says.
  words: { item: libraryWords.skills.item, copy: libraryWords.skills.copy, folder: () => 'skills folder' },
  // History's skill entries were keyed by the skill's key alone before the library, and still are.
  historyPrefix: '',
  harnesses: tools => [...tools],
  folder: rootOf,
  open: (context, persist = false) => openLibrary(context, persist, readDisk),
  save: saveLibrary,
  store: (context, item, hash, content) => storeVersion(context, item.key, { directory: content.directory, hash }),
  readVersion,
  hashOf: content => content.hash,
  recover: recoverFolders,
  read: readDisk,
  contentOf: copy => ({ directory: copy.directory, hash: copy.hash }),
  // A skill's version is its whole folder: no tool keeps a part of its own.
  ownOf: () => undefined,
  keepOwn: async () => false,
  write: writeSkill,
  refusesToLoad: async (context, item, tool, content) => {
    const read = await readCopy(tool, content.directory, '');
    return 'unseen' in read ? undefined : wontLoad(context, tool, item.name, read.skill);
  },
  remove: async (context, _item, here) => {
    try { await removeFolder(context, here.directory, here.hash); return 'removed'; }
    catch (error) { if (!errorCode(error)) throw error; return ['CK_CHANGED', 'CK_KEPT'].includes(errorCode(error)) ? 'changed' : 'failed'; }
  },
  // Pi's skills list keeps step with Central Knot's copy there (skillswitch.ts followCopy). A list that can't take it leaves the
  // copy read as off in Pi, with Let Pi load it on its line.
  follow: (context, item, tool, placed) => followCopy(context, tool, { folder: item.name, name: item.name, skillFile: join(rootOf(context, tool), item.name, 'SKILL.md') }, placed)
    .catch(error => { if (!errorCode(error)) throw error; return undefined; }),
  // A copy given back by an Undo takes the times it had, file by file, as its stored version kept them (skillstore.ts copyTimes).
  dated: async (context, item, tool, here, hash) => {
    const version = await readVersion(context, item.key, hash), folder = here?.directory ?? join(rootOf(context, tool), item.name);
    const tree = version && await readTree(version.directory).catch(() => undefined);
    if (version && tree) await copyTimes(version.directory, folder, tree);
  },
  historyAction: libraryAction,
  merge: mergeSkill,
};

/**
 * Writes a version into one tool's skills folder: over its copy (only while that holds what was read), or as a new folder
 * named after the skill. An error with no code (a crash) goes on as it is; any other is said, and the next pass tries again.
 */
async function writeSkill(context: ShareContext, item: LibraryItem, tool: HarnessId, here: SkillCopy | undefined, content: SkillContent) {
  const target = here?.directory ?? join(rootOf(context, tool), item.name);
  try {
    if (here) await swapFolder(context, content.directory, target, here.hash);
    else if (await placeFolder(context, tool, content.directory, target, await readTree(content.directory))) {
      return { said: 'in place of a link that led nowhere' };
    }
    return undefined;
  } catch (error) {
    if (!errorCode(error)) throw error;
    const changed = errorCode(error) === 'CK_CHANGED';
    if (errorCode(error) === 'CK_KEPT') return { stopped: `${nameOf(tool)}’s copy: ${(error as Error).message}` };
    return { stopped: changed ? `${nameOf(tool)}’s copy changed just now, so it stays until the next look.` : `Could not write ${nameOf(tool)}’s copy. ${plainError(error)}` };
  }
}

// ---------- The pass, for skills ----------

/** What Pull brings for one skill (gitrepo.ts): the repo's folder for it, or its removal. */
export type PulledSkill = { name: string; folder: string; hash: string } | { removed: true };
type SkillPassOptions = Omit<PassOptions<SkillContent>, 'pulled'> & { pulled?: Map<string, PulledSkill> };

/**
 * One pass over the skills (librarypass.ts runPass): the page's clicks in `changes`, then every skill brought into
 * line. A pass that can't finish (a copy changed while it was being kept) says so; the next pass reads again.
 */
export async function applySkills(context: ShareContext, tools: HarnessId[], changes: Change[], options: SkillPassOptions = {}): Promise<PassResult> {
  const pulled = options.pulled && new Map([...options.pulled].map(([key, brought]) =>
    [key, 'removed' in brought ? brought : { name: brought.name, content: { directory: brought.folder, hash: brought.hash } }] as const));
  try { return await runPass(skillKind, context, tools, changes, { ...options, pulled }); }
  catch (error) {
    if (!errorCode(error)) throw error;
    return { stopped: `That could not finish. ${errorCode(error) === 'CK_CHANGED' ? (error as Error).message : plainError(error)} Click Refresh to see where things stand.`, results: [], writes: 0, reloads: [] };
  }
}

/**
 * A History entry's action on a skill (librarypass.ts restore; historyactions.ts says which click it is). Clear the switch's
 * Undo is no click on the item: it sets that tool's own switch again (switchBack).
 */
export async function restoreSkill(context: ShareContext, tools: HarnessId[], eventId: string, version?: string): Promise<PassResult> {
  const past = (await readHistory(context)).find(event => event.id === eventId);
  if (past && !past.undoneBy && isClearedSwitch(past)) return switchBack(context, tools, past);
  return restore(skillKind, context, tools, eventId, version);
}

/**
 * Clear the switch's Undo: each tool's own switch has the skill off again, as before, with an entry of its own. A tool not
 * managed now (`tools`) is left as it is, as every Undo leaves one, and said; with no tool left to set, it is refused. The skills
 * record's own stop and the gate come before any write, as clearSwitch's do.
 */
async function switchBack(context: ShareContext, tools: HarnessId[], past: HistoryEvent): Promise<PassResult> {
  const stop = (stopped: string): PassResult => ({ stopped, results: [], writes: 0, reloads: [] });
  const recorded = past.switched!.filter(entry => entry.target), away = recorded.filter(entry => !tools.includes(entry.tool));
  const entries = recorded.filter(entry => tools.includes(entry.tool));
  if (!entries.length) return stop(away.map(entry => notManagedHere(entry.tool)).join(' '));
  const already = await Promise.all(entries.map(async ({ tool, target }) => isDisabled(context, await readSwitchFile(context, tool), target!)));
  if (already.every(Boolean)) return stop(`${andList(entries.map(entry => toolName(entry.tool)))}’s own switch has it off already. Nothing was changed.`);
  const { problem } = await (past.of === 'agent' ? agentKind : skillKind).open(context);
  if (problem) return stop(problem);
  const gate = await libraryGate(context, { start: true });
  if ('refused' in gate) return stop(gate.refused);
  for (const { tool, target, listEdit } of entries) {
    try { await setDisabled(context, tool, target!, true, listEdit); }
    catch (error) { return stop(`Could not set ${toolName(tool)}’s switch: ${switchFailure(error)}`); }
  }
  const event: HistoryEvent = { id: randomUUID(), at: new Date().toISOString(), key: past.key, of: past.of, item: past.item, kind: 'switched', cause: 'switch', switched: entries.map(({ listEdit: _edit, ...entry }) => ({ ...entry, disabled: true })), losers: [], orderProved: true };
  const history = await readHistory(context);
  for (const entry of history) if (entry.id === past.id) entry.undoneBy = event.id;
  await replaceHistory(context, [...history, event]);
  const results = entries.map(({ tool }): DestinationResult => ({ item: past.item, harness: tool, outcome: 'switched', disabled: true, message: `${toolName(tool)}’s own switch has it off again.` }));
  results.push(...away.map(({ tool }): DestinationResult => ({ item: past.item, harness: tool, outcome: 'held', message: notManagedHere(tool) })));
  return { results, writes: entries.length, made: [event.id], reloads: destinationReloads(results, past.of === 'agent' ? 'agent' : 'skill') };
}

// ---------- The two actions a Change can't carry ----------

/**
 * Clears a tool's own switch that turns a skill off there (the mark on its line), whoever set it, for a skill in Central Knot
 * or one found in a tool; or Pi's for an agent there (`of`: Pi takes an agent as a skill, agents.ts agentInPi). The switch goes
 * back to what it was before it was set where the tool kept that (Claude Code's override); History's `switched` entry says so,
 * with what it changed in Pi's list, and its Undo sets the switch again (switchBack). Ends with a pass on the item.
 * Its own refusals first; then the kind's record's own stop and the gate (share.ts libraryGate), entered only to write, so
 * nothing is written before either is known. `resume`: the click is a Resume.
 */
export async function clearSwitch(context: ShareContext, tools: HarnessId[], key: string, tool: HarnessId, resume = false, of: 'skill' | 'agent' = 'skill'): Promise<PassResult> {
  const stop = (stopped: string): PassResult => ({ stopped, results: [], writes: 0, reloads: [] });
  if (!tools.includes(tool)) return stop(`${toolName(tool)} isn’t managed here now. Nothing was changed.`);
  const { name, target, problem } = of === 'agent' ? await agentInPi(context, tools, key, tool) : await skillLoads(context, tools, key, tool);
  if (!target || !isDisabled(context, await readSwitchFile(context, tool), target)) return stop(`${toolName(tool)}’s own switch doesn’t turn ${name} off any more. Nothing was changed.`);
  if (problem) return stop(problem);
  const gate = await libraryGate(context, { start: true, resume });
  if ('refused' in gate) return stop(gate.refused);
  let listEdit: ListEdit | undefined;
  try { listEdit = (await setDisabled(context, tool, target, false, await overrideBefore(context, key, tool, target))).edit; }
  catch (error) { return stop(`Could not clear ${toolName(tool)}’s switch: ${switchFailure(error)}`); }
  const switched = { tool, disabled: false, target, ...(listEdit ? { listEdit } : {}) };
  const event: HistoryEvent = { id: randomUUID(), at: new Date().toISOString(), key: of === 'agent' ? `agent:${key}` : key, of, item: name, kind: 'switched', switched: [switched], losers: [], orderProved: true };
  await appendHistory(context, [event]);
  const done = await (of === 'agent' ? applyAgents : applySkills)(context, tools, [], { only: new Set([key]) });
  const cleared: DestinationResult = { item: name, harness: tool, outcome: 'switched', disabled: false, message: `${toolName(tool)} loads it again.` };
  return { ...done, results: [cleared, ...done.results], made: [event.id], reloads: destinationReloads([cleared, ...done.results], of) };
}

/**
 * What Claude Code's override for a skill held before its switch was set (say "name-only"), which clearing it puts back: as
 * skillswitch.ts keeps it, else as a Disable from 0.4.0-preview.1 recorded it only in its History entry.
 */
async function overrideBefore(context: ShareContext, key: string, tool: HarnessId, target: SwitchTarget): Promise<string | undefined> {
  const kept = (await readKeptOverrides(context))[target.folder];
  if (tool !== 'claude-cli' || kept !== undefined) return kept;
  let before: string | undefined;
  for (const event of await readHistory(context)) {
    if (event.kind !== 'switched' || event.key !== key) continue;
    for (const entry of event.switched ?? []) if (entry.tool === tool && entry.disabled && entry.target?.folder === target.folder) before = entry.before;
  }
  return before;
}

// ---------- For the callers around a pass ----------

/** One version's folder, for the Library to show: its SKILL.md and the names of its other files; none when the store no longer has it. */
export async function skillVersion(context: ShareContext, key: string, hash: string): Promise<{ skill: string; files: string[] } | undefined> {
  const version = await readVersion(context, key, hash);
  if (!version) return undefined;
  const tree = await readTree(version.directory);
  return { skill: await readFile(join(version.directory, 'SKILL.md'), 'utf8').catch(() => ''), files: [...tree.files.keys()].filter(name => name !== 'SKILL.md').sort() };
}
/** Regular files under `directory` by name (no hashing; skips .git, editor noise, links and specials), SKILL.md first. */
async function listSkillFiles(directory: string): Promise<string[] | undefined> {
  const files: string[] = [];
  async function visit(current: string) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      if (entry.name === '.git' || notCopied(entry.name, entry.isFile())) continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files.push(displayPath(relative(directory, path)));
    }
  }
  try { await visit(directory); } catch { return undefined; }
  const rest = files.filter(name => name !== 'SKILL.md').sort();
  return files.includes('SKILL.md') ? ['SKILL.md', ...rest] : rest;
}
/** Lists a skill folder's regular files by name and reads one through share.ts shownText; refuses links, specials and unlisted names. */
export async function readSkillFile(directory: string, file: string): Promise<FileRead | undefined> {
  const files = await listSkillFiles(directory);
  if (!files || !files.includes(file)) return undefined;
  const path = join(directory, file);
  const info = await lstat(path).catch(() => undefined);
  if (!info?.isFile()) return undefined;
  const shown = await shownText(path, info.size);
  return shown && { files, ...shown };
}
/** Resolves a found skill copy's real folder in `tool` (narrowed by `rootLabel` when given), following a top-level link in a skills folder. */
async function foundSkillFolder(context: ShareContext, key: string, tool: HarnessId, rootLabel?: string): Promise<string | undefined> {
  const definition = harnesses[tool];
  const roots = definition.skillRoots(toolConfigRoot(context, tool), context.home);
  for (const root of rootLabel ? roots.filter(each => each.label === rootLabel) : roots) {
    const entries = await readdir(root.path, { withFileTypes: true }).catch(() => undefined);
    if (!entries) continue;
    const matches = entries.filter(entry => isSkillEntry(definition, entry) && itemKey(entry.name) === key);
    if (matches.length !== 1) continue;
    const target = join(root.path, matches[0]!.name);
    if (!await stat(target).then(info => info.isDirectory(), () => false)) continue;
    const real = await realpath(target).catch(() => undefined);
    if (real && (await lstat(join(real, 'SKILL.md')).catch(() => undefined))?.isFile()) return real;
  }
  return undefined;
}
/** One regular file of a stored skill version, through readSkillFile. */
export async function skillVersionFile(context: ShareContext, key: string, hash: string, file: string): Promise<FileRead | undefined> {
  const version = await readVersion(context, key, hash);
  return version ? readSkillFile(version.directory, file) : undefined;
}
/** One regular file of a found skill copy in `tool` (narrowed by `rootLabel`), through readSkillFile. */
export async function skillFoundFile(context: ShareContext, key: string, tool: HarnessId, rootLabel: string | undefined, file: string): Promise<FileRead | undefined> {
  const folder = await foundSkillFolder(context, key, tool, rootLabel);
  return folder ? readSkillFile(folder, file) : undefined;
}
/**
 * One regular file of a left-out tool's own copy of a skill, for its Manage question (toolchoice.ts joiningFile), with the folder
 * it is in: the one entry for `key` in the tool's own skills folder (skillfiles.ts rootOf: the copy the question names and the
 * pass writes over or removes; none where two entries there have it), and only where that folder resolves inside it.
 */
export async function leftOutSkillFile(context: ShareContext, key: string, tool: HarnessId, file: string): Promise<FileRead | undefined> {
  const root = rootOf(context, tool);
  const [entry, ...more] = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter(each => isSkillEntry(harnesses[tool], each) && itemKey(each.name) === key);
  const real = entry && !more.length ? await realpath(join(root, entry.name)).catch(() => undefined) : undefined;
  if (!real || !(await inside(root, real))) return undefined;
  const read = await readSkillFile(real, file);
  return read && { ...read, directory: real };
}
type MarketplaceLookup = (marketName: string, plugin: string, source?: string) => Promise<PluginCopy | undefined>;
/** Resolves a plugin skill's folder (installed or marketplace copy) through catalogdetail.ts pluginSkills; refuses parts leaving the plugin's root. */
async function pluginSkillFolder(context: PluginContext, ref: PluginSkillRef, marketplace?: MarketplaceLookup): Promise<{ directory: string; real: string } | undefined> {
  if (!SAFE_NAME.test(ref.marketName) || !SAFE_NAME.test(ref.plugin) || !ref.part || ref.part.includes('\0') || isAbsolute(ref.part)) return undefined;
  const installed = ref.from !== 'marketplace' && takesPlugins(ref.from)
    ? (await installedPlugins(context, ref.from).catch(() => [])).find(entry => entry.plugin === ref.plugin && entry.marketplace === ref.marketName) : undefined;
  const copy = ref.from === 'marketplace' ? await marketplace?.(ref.marketName, ref.plugin, ref.source)
    : installed?.state.state === 'installed' ? { folder: installed.state.path, root: installed.state.path, entry: installed.entry ?? {}, atMarketplaceRoot: !!installed.atMarketplaceRoot } : undefined;
  if (!copy || (ref.from === 'marketplace' && !(await inside(copy.root, copy.folder)))) return undefined;
  const listed = await pluginSkills(copy.folder, copy.entry, ref.from === 'marketplace' ? undefined : ref.from, copy.atMarketplaceRoot, copy.codexOnly);
  if (!listed.some(skill => skill.path === ref.part)) return undefined;
  const candidate = resolve(copy.folder, ref.part);
  if (!pathIn(copy.folder, candidate) || !(await inside(copy.folder, candidate))) return undefined;
  const real = await realpath(candidate).catch(() => undefined);
  return real && (await lstat(join(real, 'SKILL.md')).catch(() => undefined))?.isFile() ? { directory: candidate, real } : undefined;
}
/** One regular file of a plugin skill (installed copy in a tool, or its marketplace copy), through readSkillFile. */
export async function skillPluginFile(context: PluginContext, ref: PluginSkillRef, file: string, marketplace?: MarketplaceLookup): Promise<FileRead | undefined> {
  const found = await pluginSkillFolder(context, ref, marketplace);
  const read = found && await readSkillFile(found.real, file);
  return read ? { ...read, directory: found.directory } : undefined;
}

/**
 * What the Git repo holds for each skill in the library, On or Off (gitrepo.ts Push): its current version's folder, or the
 * edit a tool holds that no pass has taken in yet (it goes as a click's own pass would take it in; no tool is written); none
 * when the store no longer has it.
 */
export async function skillsForRepo(context: ShareContext, tools: HarnessId[]): Promise<{ item: LibraryItem; folder?: string }[]> {
  const { look, live } = await lookFor(skillKind, context, tools);
  return Promise.all(live.map(async item => {
    const takeIn = plan(item, copiesOf(look, item)).takeIn;
    const edit = takeIn ? look.disk.byKey.get(item.key)?.[takeIn] : undefined;
    return { item, folder: edit?.directory ?? (await readVersion(context, item.key, item.hash))?.directory };
  }));
}

// ---------- View ----------

/** The copy a tool loads a skill from, and how its own switch names it: its own folder's first, then the one it has another way, then the one in the folder it reads. */
export function loadedCopy(look: SkillLook, key: string, tool: HarnessId): SkillCopy | undefined {
  const disk = look.disk, source = disk.readsFrom[tool];
  return disk.byKey.get(key)?.[tool] ?? disk.outside.get(key)?.[tool] ?? (source ? disk.byKey.get(key)?.[source] : undefined);
}
export const loadTarget = (copy: SkillCopy | undefined) => copy && switchTarget(copy);
/** The copy in the skills folder of the managed tool `tool` reads (OpenCode reads Claude Code's): that tool's own, or its link's. */
const copyInRead = (disk: SkillDisk, key: string, tool: HarnessId) => {
  const source = disk.readsFrom[tool];
  return !source ? undefined : disk.byKey.get(key)?.[source] ?? (disk.ways.get(key)?.[source]?.take === 'link' ? disk.outside.get(key)?.[source] : undefined);
};
/** The skill a tool's switch is cleared for (clearSwitch): its name, in Central Knot or found in a tool, and the copy the tool loads. */
async function skillLoads(context: ShareContext, tools: HarnessId[], key: string, tool: HarnessId) {
  const { look, live, problem } = await lookFor(skillKind, context, tools);
  const name = live.find(entry => entry.key === key)?.name ?? foundCopies(look, key, [])[0]?.name ?? key;
  return { name, target: loadTarget(loadedCopy(look, key, tool)), problem };
}
/** How a tool's own switch names one copy of a skill. */
const switchTarget = (copy: SkillCopy): SwitchTarget => ({ folder: copy.name, name: copy.skill.name, skillFile: join(copy.directory, 'SKILL.md') });
/**
 * Whether a tool's own switch keeps out every copy of a skill it loads: its own and the one it has another way (Pi can have
 * both: its own folder's and the shared folder's of one name, and loads either), else the copy in the folder it reads.
 */
function offIn(context: ShareContext, disk: SkillDisk, key: string, tool: HarnessId): boolean {
  const source = disk.readsFrom[tool], own = [disk.byKey.get(key)?.[tool], disk.outside.get(key)?.[tool]].filter(copy => !!copy);
  const copies = own.length ? own : source && disk.byKey.get(key)?.[source] ? [disk.byKey.get(key)![source]!] : [];
  return copies.length > 0 && copies.every(copy => isDisabled(context, disk.switches.get(tool)!, switchTarget(copy)));
}

/** Each version's note (library.ts VersionChange): the files that differ, as agents.ts changesOf says it for an agent's fields. */
async function changesOf(context: ShareContext, item: LibraryItem): Promise<VersionChange[]> {
  const trees = new Map<string, Tree | undefined>();
  const treeOf = async (hash: string) => {
    if (!trees.has(hash)) { const version = await readVersion(context, item.key, hash); trees.set(hash, version && await readTree(version.directory).catch(() => undefined)); }
    return trees.get(hash);
  };
  const compare = async (version: Version, against: string) => {
    const [was, is] = await Promise.all([treeOf(against), treeOf(version.hash)]);
    return was && is ? changedFiles(was, is) : undefined;
  };
  return Promise.all(listed(item).map(async (version): Promise<VersionChange> => {
    const basis = noteAgainst(item, version);
    if (typeof basis === 'string') return basis;
    const files = await compare(version, basis.against);
    return !files ? 'unknown' : basis.how === 'differs' ? { differs: files } : { changed: files };
  }));
}

/** The files that differ between two versions of a skill, by name ("SKILL.md", "scripts/run.sh"), and empty folders by theirs. */
export function changedFiles(was: Tree, is: Tree): string[] {
  const names = new Set([...was.files.keys(), ...is.files.keys()]);
  const files = [...names].filter(name => {
    const before = was.files.get(name), after = is.files.get(name);
    return !before || !after || before.sha256 !== after.sha256 || (before.mode & 0o111 ? 1 : 0) !== (after.mode & 0o111 ? 1 : 0);
  });
  const folders = [...new Set([...was.directories, ...is.directories])].filter(name => was.directories.includes(name) !== is.directories.includes(name));
  return [...files, ...folders].sort();
}

/**
 * The Library's skill rows: every skill in the library (On, or Off: in Central Knot only) and every found one (in a managed
 * tool, not in the library). `library` gives the page and History each item as the library holds it, deleted ones too.
 */
export async function skillsView(context: ShareContext, tools: HarnessId[], notices: SyncNotice[] = []): Promise<LibraryView> {
  const { look, live, problem } = await lookFor(skillKind, context, tools);
  const { library, managed } = look;
  // A skill whose folder can't be copied as it is (a link inside, a file it can't read) is a row too, which says why.
  const keys = [...new Set([...look.disk.byKey.keys(), ...look.disk.outside.keys(), ...look.disk.uncopied, ...live.map(item => item.key)])].sort((first, second) => first.localeCompare(second));
  const items: LibraryFacts[] = [], fromSource = await sourceFacts(context, 'skill', library.items, item => copiesOf(look, item));
  for (const key of keys) items.push(await rowFacts(look, key, live.find(item => item.key === key), fromSource.get(key)));
  const gate = problem ? { state: 'stopped' as const, reason: problem } : await syncGate(context);
  const problems = problem ? [problem, ...look.disk.problems] : look.disk.problems;
  const readsFrom = Object.keys(look.disk.readsFrom).length ? { readsFrom: look.disk.readsFrom } : {};
  const rootOfTool = async (tool: HarnessId) => { const id = (await folderIdentity(rootOf(context, tool)))?.id; return { ...(id ? { id } : {}), ...(look.disk.locked.has(tool) ? { locked: true as const } : {}) }; };
  const folders = { roots: Object.fromEntries(await Promise.all(managed.map(async tool => [tool, await rootOfTool(tool)] as const))), shared: (await folderIdentity(sharedFolder(context)))?.id };
  const reasons = unreadReasons(look.disk, managed), unread = unreadIn(look.disk, managed), unreadPaths = unreadPathsOf(look.disk, managed), problemPaths = problemPathsOf(look.disk);
  return { tools: managed, items, library: library.items, access: await writeAccess(context), gate, problems, ...(problemPaths ? { problemPaths } : {}), unread, ...(reasons ? { unreadReasons: reasons } : {}), ...(unreadPaths ? { unreadPaths } : {}), notices, ...readsFrom, folders };
}

/** One copy as the page shows it (types.ts ToolCopy): the copy question quotes its first line of body text; Read both copies opens the Files view. */
const toolCopy = (copy: SkillCopy): ToolCopy => ({
  hash: copy.hash, directory: copy.directory, rootLabel: copy.skill.rootLabel, lines: copy.skill.content.split(/\r?\n/).length, modified: iso(copy.at),
  summary: bodyLine(copy.skill.content), writable: true, folder: copy.name, name: copy.skill.name, ...(copy.leftOut ? { leftOut: copy.leftOut } : {}),
});

/**
 * One skill's row: what each managed tool holds and, for a skill in the library, what the next pass does in each (`plan`, from
 * the same reading a pass makes: copiesOf) and why nothing can happen in one (`unseen`, `cannot`). Besides, what only skills
 * have: how a tool has it another way, which copies outside Central Knot's can be taken over, and each tool's own switch.
 * `fromSource`: the source it is from, as sources.ts sourceFacts says it.
 */
async function rowFacts(look: SkillLook, key: string, item: LibraryItem | undefined, fromSource: LibraryFacts['fromSource']): Promise<LibraryFacts> {
  const disk = look.disk, slot = disk.byKey.get(key) ?? {}, outside = disk.outside.get(key) ?? {};
  const entries = look.managed.flatMap(tool => (slot[tool] ? [slot[tool]!] : []));
  // A found skill has a copy somewhere: its own folder's, else one a tool has another way, else one that can't be read for sure.
  const first: SkillCopy | undefined = entries[0] ?? Object.values(outside).find(Boolean);
  const name = item?.name ?? first?.name ?? key;
  const copies: Partial<Record<HarnessId, ToolCopy>> = {};
  for (const copy of entries) copies[copy.tool] = toolCopy(copy);
  const copiesNow = item ? copiesOf(look, item) : undefined, made = item && copiesNow ? plan(item, copiesNow) : undefined;
  const facts: ToolFacts = { cannot: {}, unseen: {}, plugin: {}, anotherWay: {}, readsFrom: {}, readBy: {}, takeOver: {}, way: {}, loads: {}, alsoLoads: {} };
  for (const tool of look.managed) toolFacts(look, { key, name, item, copiesNow, made, link: fromSource?.link }, tool, facts);
  const switchProblem = Object.fromEntries(Object.keys(facts.loads).flatMap(tool => { const problem = disk.switches.get(tool as HarnessId)?.problem; return problem ? [[tool, problem]] : []; }));
  // Its description is the current version's, else a copy's (readDisk's shapes).
  const description = disk.shapes.get(key)?.description ?? first?.skill.description ?? '';
  const edited = made ? pendingEdits(made) : [];
  const some = <T extends object>(field: string, value: T) => (Object.keys(value).length ? { [field]: value } : {});
  const linked = !item ? foundCopies(look, key, []).filter(copy => !slot[copy.tool]) : [];
  const linkedCopies = Object.fromEntries(linked.map(copy => [copy.tool, { ...toolCopy(copy), directory: copy.skill.realDirectory, writable: false }]));
  const folderHashes = Object.fromEntries([...entries, ...Object.values(outside).filter((copy): copy is SkillCopy => !!copy)].map(copy => [copy.skill.realDirectory, copy.hash]));
  return {
    key, name, description, copies, on: !!item?.on, except: item?.except ?? [], cannot: facts.cannot, edited,
    ...(made && item ? { plan: { ...made, keep: [...made.keep, ...(look.givingWay.get(key) ?? [])] }, versionChanges: await changesOf(look.context, item) }
      : { ...foundFacts(look, key), choiceBlocks: choiceBlocksOf(entries, linked), ...some('choiceAllBlocks', choiceAllBlocksOf(look.managed, name, entries, linked)),
        ...some('linkedCopies', linkedCopies) }),
    // Each folder's content, by real folder: a file panel offers a copy outside Central Knot's own (a link's, the shared one) where it differs.
    ...some('folderHashes', folderHashes),
    ...some('plugin', facts.plugin), ...some('unseen', facts.unseen), ...some('anotherWay', facts.anotherWay),
    ...some('readsFrom', facts.readsFrom), ...some('readBy', facts.readBy), ...some('takeOver', facts.takeOver), ...some('way', facts.way),
    ...some('loads', facts.loads), ...some('alsoLoads', facts.alsoLoads), ...some('switchedOff', Object.keys(facts.loads).filter(tool => facts.loads[tool as HarnessId]!.switchedOff)), ...some('switchProblem', switchProblem),
    ...(fromSource ? { fromSource } : {}),
  };
}

/** What a row says of each tool, filled in by toolFacts: one map per kind of fact, by tool. */
interface ToolFacts {
  cannot: LibraryFacts['cannot']; unseen: NonNullable<LibraryFacts['unseen']>; plugin: NonNullable<LibraryFacts['plugin']>;
  anotherWay: NonNullable<LibraryFacts['anotherWay']>; readsFrom: NonNullable<LibraryFacts['readsFrom']>; readBy: NonNullable<LibraryFacts['readBy']>;
  takeOver: NonNullable<LibraryFacts['takeOver']>; way: NonNullable<LibraryFacts['way']>; loads: NonNullable<LibraryFacts['loads']>; alsoLoads: NonNullable<LibraryFacts['alsoLoads']>;
}
type RowOf = { key: string; name: string; item: LibraryItem | undefined; copiesNow?: ReturnType<typeof copiesOf>; made?: ReturnType<typeof plan>; link?: string };

/**
 * One tool's facts on a skill's row: through a plugin, a copy that can't be read for sure, how it has the skill another way
 * (said On or Off), else why it can't be given it (as agents.ts rowFacts says it), a copy outside it can take over, and
 * what its own switch says.
 */
function toolFacts(look: SkillLook, row: RowOf, tool: HarnessId, facts: ToolFacts) {
  const { key, name, item, copiesNow, made, link } = row, disk = look.disk;
  const here = disk.byKey.get(key)?.[tool], outsideCopy = disk.outside.get(key)?.[tool], copy = copiesNow?.[tool];
  // A found skill is asked about as taking it in would leave it: On everywhere, nothing applied yet.
  const asIf: Wanted = item ?? { key, name, on: true, except: [], applied: {} };
  const given = pluginFor(disk, asIf, tool, link);
  if (given && !here) facts.plugin[tool] = given;
  const hidden = copy?.is === 'unseen' ? copy.why : !copiesNow ? unseenIn(disk, tool, key) : undefined;
  if (hidden) facts.unseen[tool] = hidden;
  // A plugin's part on there is what the tool loads. Turned off there, it loads none: a copy the tool has another way is what it
  // loads, and its line says that way (the pass's `held` still answers with the plugin: anotherWay).
  const pluginLoads = !!given && !given.off, outsideWay = disk.ways.get(key)?.[tool];
  const way: OtherWay | undefined = given?.off && !here && outsideWay ? { why: outsideWay.why, way: outsideWay, fact: undefined } : anotherWay(disk, look.managed, asIf, tool);
  const why = copy?.is === 'held' ? copy.why : (here ? undefined : disk.cannotTake(asIf, tool)) ?? disk.locked.get(tool)?.why;
  const touched = made?.write.includes(tool) || made?.remove.includes(tool);
  if (way) facts.anotherWay[tool] = `${way.why}${outsideCopy && movedOn(item, outsideCopy.hash) ? ` ${MOVED_ON}` : ''}`;
  else if (why && (copy?.is === 'held' || touched || (!copiesNow && !here))) facts.cannot[tool] = why;
  if (way?.readsFrom) facts.readsFrom[tool] = way.readsFrom;
  const readBy = readers(look.context, disk, look.managed, asIf, tool);
  if (readBy.length) facts.readBy[tool] = readBy;
  const fact = way && wayFact(look, asIf, tool, way);
  if (fact) facts.way[tool] = fact;
  // Take over is for a skill in Central Knot and On (a found one is taken in first), of the copy the tool has it through.
  if (item?.on && !item.deleted && (fact?.kind === 'link' || fact?.kind === 'shared')) facts.takeOver[tool] = { kind: fact.kind, path: fact.path, ...(fact.refused ? { refused: fact.refused } : {}) };
  const loaded = pluginLoads && !here ? undefined : loadedCopy(look, key, tool), also = pluginLoads ? undefined : copyInRead(disk, key, tool);
  // The managed tool whose own folder holds a copy, by where it really is: a link's copy is the folder it leads to.
  const holder = (copy: SkillCopy) => { const at = look.managed.find(each => disk.byKey.get(key)?.[each]?.skill.realDirectory === copy.skill.realDirectory); return at ? { in: at } : {}; };
  if (loaded) facts.loads[tool] = { ...switchTarget(loaded), switchedOff: offIn(look.context, disk, key, tool), ...holder(loaded) };
  if (also && also !== loaded) facts.alsoLoads[tool] = holder(also);
}

/** Where a tool has a skill another way, as its row says it (types.ts SkillWay): a copy Take over can take with what it holds and why not, if not. */
function wayFact(look: SkillLook, item: Wanted, tool: HarnessId, other: OtherWay): SkillWay | undefined {
  const way = other.way;
  if (!way) return other.fact;
  if (way.from === 'tool-folder') return { kind: 'tool-folder', from: way.tool!, managed: false };
  if (way.from === 'pinned-root' || way.from === 'folder') return { kind: way.from, path: way.path };
  if (!way.copy) return undefined;
  const refused = takeRefusal(look.context, look.disk, look.managed, item, tool), cannot = look.managed.filter(each => skillCannotLoad(each, item.name, way.copy!.skill));
  const held = { hash: way.copy.hash, at: way.copy.at, ...(refused ? { refused } : {}), ...(cannot.length ? { cannot } : {}) };
  if (way.from === 'link') return { kind: 'link', path: way.path, linkTo: way.linkTo!, target: way.copy.skill.realDirectory, ...held };
  return { kind: 'shared', path: way.path, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), links: linksThrough(look.disk, way.path), ...held };
}

/** The links in managed tools' own skills folders that lead to this entry of the shared folder and that Central Knot can take out with it. */
export const linksThrough = (disk: SkillDisk, path: string): SkillWayLink[] =>
  disk.links.filter(link => link.through === sharedKey(basename(path)) && !link.fixed).map(({ tool, path: at, linkTo }) => ({ tool, path: at, linkTo }));

/**
 * Why Central Knot won't take over the copy `tool` has a skill through, if it won't: the one answer, for the row's facts and for
 * skilltakeover.ts takeOver on a fresh read. Take over is only done where its Undo can put everything back as it was, so each
 * of these keeps the copy where it is, said:
 * - the copy itself: a Git folder in it or one that can't be read through, a tool's only copy (Way refused); in the shared folder,
 *   that folder a link, elsewhere or not writable, or a managed tool's skills folder unreadable (sharedProblem); a folder there
 *   that Central Knot's own keeping can't take whole (keepingProblem);
 * - links to it: one Central Knot can't take out (`fixed`), one of another name, one that reaches it another way (through another
 *   link, into a folder inside it, or, where the entry is itself a link, to what it leads to), one in the shared folder itself;
 * - each tool that would lose it (the one with the link, or each that reads the shared copy or links to it): one kept out of the
 *   skill that holds a link to it (nothing would take the link's place); one with anything of that name in its own skills
 *   folder besides (a copy of its own, a folder or a file that is no skill, a link of its own, one that leads nowhere, another
 *   case of the name) or a copy that can't be read for sure; and, where it would get Central Knot's copy, one whose folder
 *   can't be written, that can't load the skill's current version by name or shape, or whose own settings name that copy
 *   already or can't be read where they would change (Pi's list follows the copy, Codex's rules go by its path, and a tool
 *   that had the copy switched off has the new one switched off).
 */
export function takeRefusal(context: ShareContext, disk: SkillDisk, managed: HarnessId[], item: Wanted, tool: HarnessId): string | undefined {
  const way = disk.ways.get(item.key)?.[tool];
  if (!way?.take) return undefined;
  if (way.refused) return way.refused;
  const stays = 'so it stays where it is.';
  if (way.take === 'shared') {
    if (disk.sharedProblem) return disk.sharedProblem;
    if (way.linkTo === undefined && disk.keepingProblem) return disk.keepingProblem;
    const entry = sharedKey(basename(way.path)), real = way.copy?.skill.realDirectory;
    const into = (link: Omit<LinkSeen, 'tool'>) => !!real && !!link.landing && (link.landing === real || link.landing.startsWith(`${real}${sep}`));
    for (const link of disk.links.filter(each => each.through === entry || into(each))) {
      const at = pathWords(context, link.path);
      if (link.fixed) return `${nameOf(link.tool)} has it through a link (${at}) Central Knot can’t take out, ${stays}`;
      if (link.through !== entry) return `${nameOf(link.tool)} reaches it through another link (${at}), ${stays}`;
      if (link.key !== item.key) return `${nameOf(link.tool)} also has it as “${basename(link.path)}” through a link to it, ${stays}`;
    }
    const sibling = disk.sharedLinks.find(link => link.path !== way.path && (link.through === entry || into(link)));
    if (sibling) return `“${basename(sibling.path)}” in the shared skills folder links to it, ${stays}`;
  }
  const linkers = way.take === 'link' ? [tool] : linksThrough(disk, way.path).map(link => link.tool);
  const losing = [...new Set([...managed.filter(each => disk.ways.get(item.key)?.[each]?.path === way.path), ...linkers])];
  for (const each of losing) {
    const where = nameOf(each), wanted = wantedIn(item, each);
    if (!wanted && linkers.includes(each)) return `It is kept out of ${where}, whose link to it would go with nothing in its place, ${stays}`;
    if (disk.byKey.get(item.key)?.[each]) return `${where} also has a copy of its own, which Central Knot’s would go over, ${stays}`;
    if (disk.unseen.has(`${each}:${item.key}`)) return `${where} has something of that name that can’t be read for sure, ${stays}`;
    const going = linkers.includes(each) ? basename(way.take === 'link' ? way.path : linksThrough(disk, way.path).find(link => link.tool === each)!.path) : undefined;
    const other = (disk.names.get(each)?.get(item.key) ?? []).find(name => name !== going);
    if (other) return `${where} also has “${other}” in its skills folder, which Central Knot’s copy would meet, ${stays}`;
    if (!wanted) continue;
    if (disk.locked.has(each)) return `${where}’s skills folder can’t be written, so it would be left with no copy; ${stays}`;
    // Its name or its shape: a tool a plugin of the skill's is kept out of is left as that plugin leaves it.
    // For a found skill with differing copies (no hash chosen yet), refuse only if none of its copies can load in `each`;
    // Resolve skills checks the chosen copy itself once a person picks one (skillresolve.ts blockedByChoice).
    const shape = shapeOf(disk, item);
    const candidates = item.hash !== undefined ? [shape]
      : [...Object.values(disk.byKey.get(item.key) ?? {}), ...Object.values(disk.outside.get(item.key) ?? {})].map(copy => copy!.skill);
    const checkShapes = candidates.length ? candidates : [shape];
    const cannot = checkShapes.every(candidate => skillCannotLoad(each, item.name, candidate)) ? skillCannotLoad(each, item.name, checkShapes[0]) : undefined;
    if (cannot) return `${cannot} ${where} would be left with no copy, ${stays}`;
    const switches = disk.switches.get(each), carried = !!way.copy && !!switches && isDisabled(context, switches, switchTarget(way.copy));
    const target: SwitchTarget = { folder: item.name, name: shape && !shape.opencodeProblem ? shape.name : item.name, skillFile: join(rootOf(context, each), item.name, 'SKILL.md') };
    if (switches?.problem && (each === 'pi-cli' || each === 'codex-cli' || carried)) return `${where}’s own settings can’t be changed just now (${problemText(switches.problem)}), ${stays}`;
    if (switches && namesCopy(context, switches, target)) return `${where}’s own settings name ${pathWords(context, target.skillFile)} already, ${stays}`;
  }
  return undefined;
}

/** A copy outside a tool's own folder that has moved on since the skill was taken in: neither its current version nor another of its versions. */
const movedOn = (item: LibraryItem | undefined, hash: string) => !!item && !item.deleted && item.hash !== hash && !item.versions.some(version => version.hash === hash);
const MOVED_ON = 'That copy differs from the current version, and isn’t one of its versions.';

/** Found, its copies differing: a copy another tool holding a different one wouldn't load is no choice for that tool. */
const choiceBlocksOf = (entries: SkillCopy[], linked: SkillCopy[]) => Object.fromEntries([...entries, ...linked].map(chosen => [chosen.tool, entries.filter(other => other.hash !== chosen.hash)
  .flatMap(other => { const reason = targetFor(other.tool, other.directory, chosen.skill).skipped; return reason ? [{ tool: other.tool, reason }] : []; })]));

/**
 * Found, its copies differing: for each copy, every managed tool that won't load it (its name kept for itself, or its shape),
 * its own tool's included. Resolve skills picks no such copy by itself: only a person's choice takes it.
 */
function choiceAllBlocksOf(managed: HarnessId[], name: string, entries: SkillCopy[], linked: SkillCopy[]) {
  return Object.fromEntries([...entries, ...linked].flatMap(chosen => {
    const blocks = managed.flatMap(tool => { const reason = skillCannotLoad(tool, name, chosen.skill); return reason ? [{ tool, reason }] : []; });
    return blocks.length ? [[chosen.tool, blocks]] : [];
  }));
}

/** Where each tool keeps its skills, which other apps read that folder too, and why Central Knot doesn't write there, if it doesn't. */
export async function skillFolders(context: ShareContext, tools: HarnessId[]): Promise<SyncView['writes']> {
  const folderOf = async (tool: HarnessId) => ({ to: rootOf(context, tool), alsoReadBy: harnesses[tool].otherReaders, blocked: await rootProblem(context, tool) });
  return Object.fromEntries(await Promise.all(tools.map(async tool => [tool, await folderOf(tool)] as const)));
}

/** The complete folder comparison and SKILL.md texts of this event's retained versions. */
export async function skillChange(context: ShareContext, eventId: string) {
  const past = (await readHistory(context)).find(entry => entry.id === eventId);
  const entry = past && libraryEntry(past), afterHash = past?.winner?.hash || past?.version;
  if (!past?.previous || !afterHash || entry?.kind !== 'skills') return undefined;
  const read = async (hash: string) => {
    const version = await readVersion(context, entry.key, hash);
    if (!version) return;
    const text = await readFile(join(version.directory, 'SKILL.md'), 'utf8').catch(() => undefined);
    return { text, tree: await readTree(version.directory).catch(() => undefined) };
  };
  const [before, after] = await Promise.all([read(past.previous), read(afterHash)]);
  if (before?.text === undefined || after?.text === undefined) return undefined;
  return { before: before.text, after: after.text, files: before.tree && after.tree ? changedFiles(before.tree, after.tree) : undefined };
}
