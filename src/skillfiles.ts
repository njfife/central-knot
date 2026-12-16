// A skill's folder in a tool, as Central Knot reads, writes and removes it. The skills kind (skills.ts) builds its reading of
// the managed tools from these, and nothing here decides anything: which copy is the item's, and what happens to it, is the
// library's (library.ts) and the pass's (librarypass.ts).
//
// - Where: each tool keeps its own skills in one folder (rootOf, its first skill root); some tools also read others
//   (`~/.agents/skills`, and OpenCode reads Claude Code's), which Central Knot never writes (skills.ts says what they mean).
// - What a copy is: a real folder directly in a skills folder, with a SKILL.md that can be read as a skill (discovery.ts
//   parseSkill) and no link or special file inside (share.ts readTree). Its content, and a version's, is the folder as
//   readTree hashes it: every file's bytes, the executable bit, empty folders; Finder's and editors' leftovers and a nested
//   .git are no part of it. Its time (folderTime) is the latest change among the folder and what is in it, so a file removed
//   inside counts; the same walk gives the latest among its files alone, which only the copy question reads (SkillCopy
//   filesAt). One readDisk shares a local FolderReads map so each real folder is hashed once; nothing is kept past it.
// - What a copy is not: a folder whose SKILL.md is missing or can't be read, or with a link inside, is `unseen` (its why);
//   a link in a skills folder is no copy of Central Knot's, read as the copy it leads to (`links`).
// - Writing and removing, each checked: a copy is written over (swapFolder) or removed (removeFolder) only while it still
//   holds what was read, and the folder moved aside for it is named beside its target (`.ck-parked-*` with a note of where it
//   goes and what was read) until the step is done, so recoverFolders puts it back after a crash and a copy moved aside is
//   never read as gone.
import { randomUUID } from 'node:crypto';
import { constants, lstat, mkdir, readFile, readdir, readlink, realpath, rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { loadProblems, parseSkill } from './discovery.ts';
import { configRoot, harnesses, isSkillEntry, writeRoot } from './harnesses.ts';
import {
  changedWhileSyncing, clearStaleStages, copyTree, denied, errorCode, finishCopy, folderAccess, itemKey, landingOf, notCopied, placeCopy,
  readTree, removeTree, retryWhileHeld, storeDirectory, vacant, writeDurably, type ShareContext, type Tree,
} from './share.ts';
import type { FolderIdentity, HarnessId, Skill } from './types.ts';
import { toolName } from './words.ts';

/** Where a tool keeps its own skills: the folder Central Knot writes copies into. */
export const rootOf = (context: ShareContext, tool: HarnessId) => writeRoot(harnesses[tool], context.home, context.overrides?.[tool]);
/** The other skills folders a tool reads besides its own (the shared ~/.agents/skills; for OpenCode, Claude Code's too). */
export const alsoReads = (context: ShareContext, tool: HarnessId) =>
  harnesses[tool].skillRoots(configRoot(harnesses[tool], context.home, context.overrides?.[tool]), context.home).slice(1);
/** The shared skills folder several tools read (Copilot, Codex, Pi, OpenCode), and other apps too. Central Knot never writes it. */
export const sharedFolder = (context: ShareContext) => join(context.home, '.agents/skills');

/**
 * Why a tool's own skills folder can't be written, if it can't: one that is a link, or the same folder as another tool's or
 * the shared one, is never written through, since a copy there would land in a folder Central Knot doesn't own.
 */
export async function rootProblem(context: ShareContext, tool: HarnessId): Promise<string | undefined> {
  const root = rootOf(context, tool), name = toolName(tool);
  try {
    const to = await readlink(root).then(target => ` to ${target}`, () => '');
    if ((await lstat(root)).isSymbolicLink()) return `${name}’s skills folder is a link${to}, so Central Knot does not write through it.`;
  }
  catch (error) { if (errorCode(error) !== 'ENOENT') return `${name}’s skills folder could not be checked.`; }
  // A folder not made yet still lands somewhere: through a linked parent, or where another tool's folder is.
  const real = await landingOf(root);
  if (!real) return `${name}’s skills folder could not be checked.`;
  const others = [...(Object.keys(harnesses) as HarnessId[]).filter(other => other !== tool).map(other => rootOf(context, other)), sharedFolder(context)];
  for (const other of others) if (await landingOf(other) === real) return `${name}’s skills folder is the same folder as ${other}, so Central Knot does not write there.`;
  return undefined;
}

/** Why a tool's own skills folder can't be written now, if it is there and can't: no copy in it can be written or removed. */
export async function lockedRoot(context: ShareContext, tool: HarnessId): Promise<string | undefined> {
  const root = rootOf(context, tool);
  const there = await stat(root).then(info => info.isDirectory(), () => false);
  if (!there || await folderAccess(context, root, constants.W_OK).then(() => true, () => false)) return undefined;
  return `${toolName(tool)}’s skills folder (${root}) can’t be written. `
    + `Once the folder’s permissions let it, ${toolName(tool)} catches up when sync runs.`;
}

// ---------- Reading ----------

/** One copy of a skill: a real folder in a skills folder, its content's hash and time (library.ts HarnessCopy), and its SKILL.md. */
export interface SkillCopy {
  tool: HarnessId;
  /** The folder's name, which the item takes, and its key (share.ts itemKey). */
  name: string; key: string;
  hash: string;
  /** The latest change among the folder and what is in it (ms): folderTime. */
  at: number;
  /**
   * The latest change among its files alone (ms): folderTime. Only the copy question reads it (library.ts latestCopy), where
   * two folders made at one moment tie by `at`; never stored.
   */
  filesAt: number;
  directory: string;
  /** Its SKILL.md as each tool reads it (discovery.ts), for whether a tool would load it (share.ts targetFor) and for the page. */
  skill: Skill;
  /** The first entry in it no version keeps (share.ts Tree leftOut): a .git, an editor's leftover. */
  leftOut?: string;
}

/** A skills folder as read: its copies, its links (each read as the copy it leads to, if it leads to one), and what can't be seen. */
export interface FolderRead {
  copies: SkillCopy[];
  links: { key: string; name: string; path: string; linkTo: string; copy?: SkillCopy }[];
  /** A link that leads nowhere, by key: where it led. A copy written there replaces it. */
  broken: Map<string, string>;
  /** Why a folder by that key can't be read as a copy for sure, by key; `*`: the whole skills folder. */
  unseen: Map<string, string>;
  /** Of those, the ones with a skill's SKILL.md that can't be copied as they are (a link inside, a file it can't read): rows of their own. */
  uncopied: Set<string>;
}

/**
 * The latest change time (ms) among a folder and everything in it (`at`), and among its files alone (`filesAt`; -Infinity where
 * it has none), Finder's and editors' leftovers and a nested .git left out.
 */
export async function folderTime(directory: string): Promise<{ at: number; filesAt: number }> {
  const latest = { at: (await stat(directory)).mtimeMs, filesAt: -Infinity };
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || notCopied(entry.name, entry.isFile())) continue;
    const path = join(directory, entry.name);
    const inside = entry.isDirectory() ? await folderTime(path) : await lstat(path).then(info => ({ at: info.mtimeMs, filesAt: info.mtimeMs }));
    latest.at = Math.max(latest.at, inside.at);
    latest.filesAt = Math.max(latest.filesAt, inside.filesAt);
  }
  return latest;
}

/**
 * One real folder's content, shared within one readDisk (skills.ts) and never kept across reads: an edit made by hand,
 * even one that keeps its time stamp, must be seen at the next read (share.ts ShareContext.read).
 */
type FolderContent = { real: string; content: string; hash: string; at: number; filesAt: number; leftOut?: string } | { unseen: (where: string) => string; isSkill?: true };
export type FolderReads = Map<string, FolderContent>;

/** Builds a Skill from a folder's SKILL.md text as a tool loads it under `directory`'s own folder name. */
function asSkill(directory: string, content: string, real: string, rootLabel: string): Skill {
  const name = directory.split(sep).at(-1)!;
  return { folder: name, ...parseSkill(content, name), path: join(directory, 'SKILL.md'), directory, realDirectory: real, rootLabel, content, status: '', ...loadProblems(content, name) };
}

/** Reads only a folder's SKILL.md as a Skill shape (no tree hash or folder time), or undefined when it can't be read. */
export async function readShape(directory: string): Promise<Skill | undefined> {
  const file = join(directory, 'SKILL.md');
  if (!(await lstat(file).catch(() => undefined))?.isFile()) return undefined;
  try { return asSkill(directory, await readFile(file, 'utf8'), await realpath(directory), ''); }
  catch { return undefined; }
}

/** Reads one real folder's SKILL.md, tree hash and folderTime, independent of which tool or link name reached it. */
async function readFolder(directory: string): Promise<FolderContent> {
  try {
    const file = join(directory, 'SKILL.md'), info = await lstat(file).catch(error => { if (errorCode(error) === 'ENOENT') return undefined; throw error; });
    if (!info) return { unseen: where => `${where} has no SKILL.md, so it is no skill just now. Nothing changes there until it has one.` };
    if (!info.isFile()) return { unseen: where => `${where}’s SKILL.md is not a plain file, so Central Knot leaves it as it is.` };
    const content = await readFile(file, 'utf8');
    // Frontmatter errors depend only on content, never folder name (discovery.ts frontmatter); check before hashing.
    try { parseSkill(content, ''); } catch (error) {
      return { unseen: where => `${where}’s SKILL.md can’t be read as a skill (${error instanceof Error ? error.message : 'its frontmatter'}). Nothing changes there until it can.` };
    }
    const tree = await readTree(directory);
    if (tree.held) return { unseen: where => `${where} can’t be copied as it is: ${tree.held!.replace(/^It\b/, 'it')}`, isSkill: true };
    return { real: await realpath(directory), content, hash: tree.hash, ...await folderTime(directory), ...(tree.leftOut ? { leftOut: tree.leftOut } : {}) };
  } catch (error) {
    return { unseen: where => `${where} is there but could not be read${denied(error) ? ' (permission denied)' : ''}. Nothing changes there until it reads again.` };
  }
}

/** Reads one folder as a copy, or why it can't be one for sure. `reads` (one readDisk's local map) hashes each real folder once. */
export async function readCopy(tool: HarnessId, directory: string, rootLabel: string, reads: FolderReads = new Map()): Promise<SkillCopy | { unseen: string; isSkill?: true }> {
  const name = directory.split(sep).at(-1)!, where = `${toolName(tool)}’s copy`;
  const real = await realpath(directory).catch(() => undefined);
  const entry = (real ? reads.get(real) : undefined) ?? await readFolder(real ?? directory);
  if (real && !reads.has(real)) reads.set(real, entry);
  if ('unseen' in entry) return { unseen: entry.unseen(where), ...(entry.isSkill ? { isSkill: true } : {}) };
  return { tool, name, key: itemKey(name), hash: entry.hash, at: entry.at, filesAt: entry.filesAt, directory, skill: asSkill(directory, entry.content, entry.real, rootLabel), ...(entry.leftOut ? { leftOut: entry.leftOut } : {}) };
}

/**
 * Reads one skills folder as `tool` reads it: each entry a tool would load (no dot-folder where it skips them, no name it
 * reserves). Two entries whose names differ only by case (a case-sensitive disk) can't be told apart, so both are unseen.
 */
export async function readSkillsFolder(tool: HarnessId, folder: string, rootLabel: string, reads?: FolderReads): Promise<FolderRead> {
  const read: FolderRead = { copies: [], links: [], broken: new Map(), unseen: new Map(), uncopied: new Set() };
  let entries;
  try { entries = await readdir(folder, { withFileTypes: true }); }
  catch (error) {
    if (errorCode(error) !== 'ENOENT') read.unseen.set('*', `${toolName(tool)}’s skills folder ${folder} is there but could not be read. Nothing changes there until it reads again.`);
    return read;
  }
  const definition = harnesses[tool], seen = new Set<string>();
  for (const entry of entries.sort((first, second) => first.name.localeCompare(second.name))) {
    if (!isSkillEntry(definition, entry)) continue;
    const key = itemKey(entry.name), path = join(folder, entry.name);
    if (seen.has(key)) { read.unseen.set(key, `Two folders whose names differ only by case are in ${toolName(tool)}’s skills folder. Rename one so Central Knot can tell them apart.`); continue; }
    seen.add(key);
    if (entry.isSymbolicLink()) {
      const linkTo = await readlink(path).catch(() => '');
      const leads = await stat(path).then(info => info.isDirectory(), () => undefined);
      if (leads === undefined) { read.broken.set(key, linkTo); continue; }
      if (!leads) continue;
      const copy = await readCopy(tool, path, rootLabel, reads);
      read.links.push({ key, name: entry.name, path, linkTo, ...('unseen' in copy ? {} : { copy }) });
      continue;
    }
    const copy = await readCopy(tool, path, rootLabel, reads);
    if ('unseen' in copy) { read.unseen.set(key, copy.unseen); if (copy.isSkill) read.uncopied.add(key); } else read.copies.push(copy);
  }
  return read;
}

// ---------- Writing and removing ----------

/** A folder as it is now: its real path and `dev:ino`; none where it is a link, isn't a folder, or can't be read. */
export async function folderIdentity(path: string): Promise<FolderIdentity | undefined> {
  const info = await lstat(path).catch(() => undefined);
  if (!info?.isDirectory()) return undefined;
  const real = await realpath(path).catch(() => undefined);
  return real ? { real, id: `${info.dev}:${info.ino}` } : undefined;
}
/** Whether `path` is still the folder `identity` names: the same real path and `dev:ino` (where it has one), and no link. */
export const isFolder = async (path: string, identity: FolderIdentity) => {
  const now = await folderIdentity(path);
  return !!now && now.real === identity.real && (identity.id === undefined || now.id === identity.id);
};
/** The refusal when a folder Central Knot was about to change in is no longer the one it read. */
export const folderMoved = (path: string) => Object.assign(new Error(`${path} is no longer the folder Central Knot read (it was moved, replaced or made a link), so nothing was changed in it.`), { code: 'CK_CHANGED' });

/** Beside a skills folder, on the same volume, where nothing loads as a skill (Claude Code lists dot-folders inside its own). */
async function besideRoot(context: ShareContext, root: string): Promise<string> {
  const beside = await realpath(root).then(dirname, () => dirname(root));
  if (await folderAccess(context, beside, constants.W_OK).then(() => true, () => false)) return beside;
  const fallback = join(storeDirectory(context.home), 'staging');
  await mkdir(fallback, { recursive: true });
  return fallback;
}

/** A folder moved aside while a write or removal is under way, and the note beside it that says where it goes back. */
const PARKED = /^\.ck-parked-[0-9a-f-]{36}$/;
async function park(context: ShareContext, directory: string, expected: string): Promise<{ parked: string; note: string }> {
  const parked = join(await besideRoot(context, dirname(directory)), `.ck-parked-${randomUUID()}`), note = `${parked}.json`;
  await writeDurably(note, JSON.stringify({ target: directory, expected }));
  // A move refused leaves nothing moved: its note goes too, so no recovery reads one for a folder still in its place.
  try { await retryWhileHeld(() => rename(directory, parked)); }
  catch (error) { await done(note).catch(() => undefined); throw error; }
  return { parked, note };
}
const done = (note: string) => rm(note, { force: true });

/**
 * Where ShareContext keepLeftOut asks it: refuses (CK_KEPT, naming the entry) a folder holding something its version leaves out,
 * which writing over it or removing it would lose.
 */
async function keptWhole(context: ShareContext, directory: string): Promise<void> {
  if (!context.keepLeftOut) return;
  const leftOut = await readTree(directory).then(tree => tree.leftOut, () => undefined);
  if (leftOut) throw Object.assign(new Error(`It holds ${leftOut}, which Central Knot’s copy leaves out, so it stays as it is.`), { code: 'CK_KEPT' });
}

/** Where a folder's content is now, or none when it is gone or unreadable (a check, never a throw). */
const hashOf = (directory: string) => readTree(directory).then(tree => (tree.held ? undefined : tree.hash), () => undefined);

/**
 * Writes `source`'s folder over the copy at `target`, only while that copy still holds `expected`: the new one is staged and
 * checked, the copy is moved aside and checked there (an edit saved meanwhile is put back, CK_CHANGED), then the new one is put
 * in its place. A crash in between leaves the copy moved aside with its note, which recoverFolders puts back.
 */
export async function swapFolder(context: ShareContext, source: string, target: string, expected: string): Promise<void> {
  if ((await lstat(target)).isSymbolicLink()) throw Object.assign(new Error('That copy is a link.'), { code: 'CK_LINK' });
  if (await hashOf(target) !== expected) throw changedWhileSyncing();
  const tree = await readTree(source);
  const stage = join(await besideRoot(context, dirname(target)), `.ck-stage-${randomUUID()}`);
  await copyTree(source, stage, tree);
  try {
    if (await hashOf(stage) !== tree.hash) throw new Error('The staged copy did not match its source.');
    context.fault?.('before-rename');
    await keptWhole(context, target);
    const { parked, note } = await park(context, target, expected);
    if (await hashOf(parked) !== expected) { await rename(parked, target); await done(note); throw changedWhileSyncing(); }
    context.fault?.('mid-replace');
    // On Windows the new one may wait to go in (retryWhileHeld): before each further try the copy moved aside must still be what
    // was read and its place empty, and once it is in after a wait, that copy is compared again before it goes. A save made into
    // it meanwhile goes back, and the write says it changed just now.
    let waited = false;
    const parkedHolds = async () => {
      waited = true;
      if (await hashOf(parked) !== expected) throw changedWhileSyncing();
      await vacant(target);
    };
    try {
      await retryWhileHeld(() => rename(stage, target), parkedHolds);
    } catch (error) {
      // A put-back refused on Windows keeps its note, so recoverFolders finishes it; elsewhere the note goes, as before.
      const back = await rename(parked, target).then(() => true, () => false);
      if (back || process.platform !== 'win32') await done(note);
      throw error;
    }
    if (waited && await hashOf(parked) !== expected) {
      await rename(target, stage);
      await rename(parked, target);
      await done(note);
      throw changedWhileSyncing();
    }
    await finishCopy(source, target);
    await removeTree(parked).catch(() => undefined);
    await done(note);
  } finally { await removeTree(stage).catch(() => undefined); }
}

/**
 * Puts `source`'s folder at `target`, where nothing is (a link there that leads nowhere is removed first: it holds nothing). True
 * when it took such a link's place, which the result says.
 */
export async function placeFolder(context: ShareContext, tool: HarnessId, source: string, target: string, tree: Tree): Promise<boolean> {
  await mkdir(dirname(target), { recursive: true });
  const broken = await lstat(target).then(info => info.isSymbolicLink(), () => false) && await stat(target).then(() => false, () => true);
  // Resolve skills replaces nothing of a person's, a link that leads nowhere included (ShareContext keepLeftOut).
  if (broken && context.keepLeftOut) throw Object.assign(new Error('A link of that name that leads nowhere is there, so nothing is put in its place.'), { code: 'CK_KEPT' });
  if (broken) await unlink(target);
  await placeCopy(context, source, { harness: tool, directory: target, limits: [] }, tree);
  return broken;
}

/**
 * Removes the copy at `directory` only while it still holds `expected`: it is moved aside and checked there, so an edit saved
 * meanwhile is put back untouched (CK_CHANGED). A crash in between leaves it moved aside with its note (recoverFolders).
 * `parent`: the folder it must be in, as folderIdentity found it, checked again just before it is moved (CK_CHANGED otherwise).
 */
export async function removeFolder(context: ShareContext, directory: string, expected: string, parent?: FolderIdentity, exact?: () => Promise<boolean>): Promise<void> {
  context.fault?.('before-remove');
  if ((await lstat(directory)).isSymbolicLink()) throw Object.assign(new Error('That copy is a link.'), { code: 'CK_LINK' });
  if (await hashOf(directory) !== expected) throw changedWhileSyncing();
  if (parent && !(await isFolder(dirname(directory), parent))) throw folderMoved(dirname(directory));
  await keptWhole(context, directory);
  if (exact && !(await exact())) throw changedWhileSyncing();
  const { parked, note } = await park(context, directory, expected);
  if (await hashOf(parked) !== expected) { await rename(parked, directory); await done(note); throw changedWhileSyncing(); }
  await removeTree(parked);
  await done(note);
}

/**
 * Finishes what a crash interrupted beside a tool's skills folder: a copy moved aside (`.ck-parked-*`) goes back where its
 * note says, if nothing is there. If something is (the write landed), it goes while it is still what its note says was read,
 * since that content was kept before the write; one not known to be stays beside it, and the app's log names it (ShareContext
 * log). Stray staged folders go too. Only names Central Knot makes are touched.
 */
export async function recoverFolders(context: ShareContext, tool: HarnessId): Promise<void> {
  const root = rootOf(context, tool);
  const beside = [await realpath(root).then(dirname, () => dirname(root)), join(storeDirectory(context.home), 'staging')];
  for (const folder of new Set(beside)) {
    for (const name of (await readdir(folder).catch(() => [] as string[])).filter(entry => PARKED.test(entry))) {
      const parked = join(folder, name), note = `${parked}.json`;
      const said = await readFile(note, 'utf8').then(text => JSON.parse(text) as { target?: string; expected?: string }, () => undefined);
      const target = said?.target;
      if (!target || relative(root, target).startsWith('..')) continue;
      const taken = await lstat(target).then(() => true, () => false);
      const asRead = taken && said?.expected !== undefined && await hashOf(parked) === said.expected;
      // The note goes only once its folder is put back or gone: one that couldn't be is finished by the next recovery.
      let finished = true;
      if (asRead) finished = await removeTree(parked).then(() => true, () => false);
      else if (taken) context.log?.(`Kept ${parked} beside ${target}: its place was taken, and it isn't known to be the copy read before it was moved aside.`);
      else finished = await rename(parked, target).then(() => true, () => false);
      if (finished) await done(note);
    }
  }
  await clearStaleStages(context, [root]);
}
