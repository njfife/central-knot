// Where the skills' part of Central Knot's library (library.ts) is kept, inside the home's `.central-knot/`:
//
//   skills.json                                the record: each skill as a LibraryItem, and each tool's skills folder as last seen
//   sync.v1.json                               sync.json as it was before the library (skillmigrate.ts made skills.json from it)
//   items/skills/<folder>/versions/<hash>/     one version: the skill's whole folder, byte for byte (share.ts readTree)
//   items/<folder>/<hash>/                     revisions kept before the library: read once by the migration, never deleted
//                                              (the move of plugin parts reads alpha 1's there: partsmigrate.ts keptOf)
//   taken/<entry>/<name>/                      a folder Take over moved out of the shared skills folder whole, as it was, kept
//                                              for its Undo (skilltakeover.ts): it stays until that Undo moves it back
//                                              (takenFolder; nothing here lists or clears the taken folder as a whole)
//
// `<folder>` is the skill's key as share.ts storeFolder writes it, so a skill keyed `agents` or `mcp` never lands among the
// agents' or MCP servers' files. Every version is named by its content, so a second never replaces a first. Versions are kept
// until the skill is deleted from Central Knot; a deleted skill's versions go once its deletion is older than History's days
// (pruneDeleted), and its tombstone stays. The pass (librarypass.ts, through skills.ts skillKind) changes the items, and two
// callers outside it: skilltakeover.ts takeOver keeps a version (library.ts keepVersion), and the profiles migration turns items Off,
// once (profilemigrate.ts). This module only reads and writes what it is given.
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, rename, rmdir, stat, utimes } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { emptyLibrary, readLibraryFile, saveLibraryFile, type RecordFile, type StoredLibrary } from './kindstore.ts';
import type { LibraryItem } from './library.ts';
import type { KindLibrary } from './librarypass.ts';
import { FORMAT_VERSION, copyTree, errorCode, exists, finishCopy, readRecord, readTree, removeTree, saveRecord, storeDirectory, storeFolder, writeDurably, type ShareContext, type Tree } from './share.ts';
import { NOTHING_CHANGED } from './words.ts';
import { migrateSkills, type Migrated, type ToolsRead } from './skillmigrate.ts';
import type { HarnessId } from './types.ts';

/** A version's content: the folder that holds it (in the store, or a tool's copy being taken in) and its hash. */
export interface SkillContent { directory: string; hash: string }

/** skills.json, format 1: the library's from the start (the skills before it were in sync.json). */
const RECORD: RecordFile = { file: 'skills.json', format: 1, said: 'The skills record' };

/**
 * The skills' library in this home; empty when nothing is recorded yet. Skills recorded before the library (in sync.json,
 * format 1) are migrated on the way (skillmigrate.ts): only in memory for a reader, and written by the first caller that may
 * write (`persist`), in an order that leaves the earlier files as they were whatever stops it: the versions first (new
 * names only), then sync.json's copy (sync.v1.json), then skills.json, then sync.json without its skills. A crash after
 * skills.json is written is finished by the next opening (finishMigration).
 */
export async function openLibrary(context: ShareContext, persist: boolean, read: (context: ShareContext, managed: HarnessId[]) => Promise<ToolsRead>)
  : Promise<{ library: StoredLibrary; problem?: string }> {
  const found = await readLibraryFile(context.home, RECORD);
  if ('problem' in found) return { library: emptyLibrary(RECORD), problem: found.problem };
  const { record, problem } = await readRecord(context.home);
  if ('library' in found) {
    if (persist && record?.formatVersion === 1) await finishMigration(context);
    return { library: found.library };
  }
  if (problem || record?.formatVersion !== 1) return { library: emptyLibrary(RECORD) };
  let migrated: Migrated;
  try { migrated = await migrateSkills(context, record, read); }
  catch (error) { return { library: emptyLibrary(RECORD), problem: `The skills recorded before could not be read: ${error instanceof Error ? error.message : String(error)} ${NOTHING_CHANGED}` }; }
  const library: StoredLibrary = { ...emptyLibrary(RECORD), items: migrated.items, folders: migrated.folders };
  // A reader, or a home that can't be written: the migrated versions are read where they are until a writer stores them.
  for (const version of migrated.versions) notStoredYet.set(versionPath(context, version.key, version.hash), version.directory);
  if (!persist) return { library };
  for (const version of migrated.versions) await storeVersion(context, version.key, { directory: version.directory, hash: version.hash });
  context.fault?.('before-replace');
  await writeDurably(join(storeDirectory(context.home), 'sync.v1.json'), migrated.recordText);
  context.fault?.('mid-replace');
  await saveLibrary(context.home, library);
  context.fault?.('after-rename');
  await finishMigration(context);
  return { library };
}

/** The skills recorded in skills.json as they are, for a reading of the tools: none before the migration has written it. */
export async function recordedSkills(home: string): Promise<Record<string, LibraryItem>> {
  const read = await readLibraryFile(home, RECORD);
  return 'library' in read ? read.library.items : {};
}

/** sync.json without the skills it held before the library, in this build's format (share.ts FORMAT_VERSION): who owns this home, its generation and its tools stay. */
async function finishMigration(context: ShareContext) {
  const { record } = await readRecord(context.home);
  if (record?.formatVersion !== 1) return;
  const backup = join(storeDirectory(context.home), 'sync.v1.json');
  if (!(await exists(backup))) await writeDurably(backup, `${JSON.stringify(record, null, 2)}\n`);
  const { items: _items, roots: _roots, lastStartId: _last, activeStartId: _active, ...kept } = record as typeof record & Record<string, unknown>;
  await saveRecord(context.home, { ...kept, formatVersion: FORMAT_VERSION });
}

export const saveLibrary = (home: string, library: KindLibrary) => saveLibraryFile(home, RECORD, library);

// ---------- Versions ----------

const itemFolder = (context: ShareContext, key: string) => join(storeDirectory(context.home), 'items', 'skills', storeFolder(key));
export const versionPath = (context: ShareContext, key: string, hash: string) => join(itemFolder(context, key), 'versions', hash);

/**
 * Stores one version under the skill, once: its folder is copied, checked against its hash, then put in place. A folder that
 * no longer holds that content (an edit landed since it was read) is refused (CK_CHANGED), and nothing is stored.
 */
export async function storeVersion(context: ShareContext, key: string, { directory, hash }: SkillContent): Promise<void> {
  const target = versionPath(context, key, hash);
  if (await exists(target)) return;
  await mkdir(dirname(target), { recursive: true });
  const staging = `${target}.${randomUUID()}.tmp`;
  try {
    const tree = await readTree(directory);
    if (tree.hash !== hash || tree.held) throw Object.assign(new Error('It changed while it was being kept, so it was left as it is. The next pass reads it again.'), { code: 'CK_CHANGED' });
    await copyTree(directory, staging, tree);
    if ((await readTree(staging)).hash !== hash) throw Object.assign(new Error('It changed while it was being kept.'), { code: 'CK_CHANGED' });
    await rename(staging, target);
    await finishCopy(directory, target);
    await copyTimes(directory, target, tree);
  } finally { await removeTree(staging).catch(() => undefined); }
}

/**
 * Gives `to`'s files and folders the times `from`'s have, by `tree`'s names: each file, then each folder from the deepest, the top
 * one last (a folder's time moves as its files are touched). A version keeps the times of the copy it was stored from, so a copy
 * an Undo gives back (skills.ts skillKind dated) has its own again, and which copy is the latest reads as before (library.ts
 * latestCopy). One that can't be set is let go.
 */
export async function copyTimes(from: string, to: string, tree: Tree): Promise<void> {
  const give = async (name: string) => {
    const info = await stat(join(from, name)).catch(() => undefined);
    if (info) await utimes(join(to, name), info.atime, info.mtime).catch(() => undefined);
  };
  for (const name of tree.files.keys()) await give(name);
  for (const name of [...tree.directories].sort((first, second) => second.length - first.length)) await give(name);
  await give('');
}

/** Versions a migration found that no writer has stored yet (openLibrary), by where they will be stored: where they are now. */
const notStoredYet = new Map<string, string>();
const VERSION_ID = /^[0-9a-f]{64}$/;
/** A version's content, or undefined when the store no longer has it or `hash` is not a store version id. */
export async function readVersion(context: ShareContext, key: string, hash: string): Promise<SkillContent | undefined> {
  if (!VERSION_ID.test(hash)) return undefined;
  const path = versionPath(context, key, hash);
  if ((await lstat(path).catch(() => undefined))?.isDirectory()) return { directory: path, hash };
  const before = notStoredYet.get(path);
  return before && (await exists(before)) ? { directory: before, hash } : undefined;
}

/**
 * Lets a deleted skill's versions go once its deletion is older than `cutoff`, History's days (history.ts calls it: its
 * Restore has left History by then); its tombstone stays, so a stale copy that turns up is still found, never taken in by
 * itself. A live skill keeps every version.
 */
export async function pruneDeleted(context: ShareContext, cutoff: number): Promise<void> {
  const read = await readLibraryFile(context.home, RECORD);
  if (!('library' in read)) return;
  for (const item of Object.values(read.library.items)) {
    if (item.deleted && Date.parse(item.deleted.at) < cutoff) await removeTree(join(itemFolder(context, item.key), 'versions')).catch(() => undefined);
  }
}

// ---------- What Take over keeps for its Undo ----------

/** An entry id Central Knot makes (a History entry's), and a folder name that stays one folder: nothing else is ever joined to a path here. */
const ENTRY = /^[0-9A-Za-z_-]+$/;
const oneName = (name: string) => !!name && name !== '.' && name !== '..' && !/[\\/\0]/.test(name);
/** Whether `path` is a real folder now (never a link to one). */
const realFolder = (path: string) => lstat(path).then(info => info.isDirectory() && !info.isSymbolicLink(), () => false);

/**
 * Where Take over keeps a folder it moved out of the shared skills folder (skilltakeover.ts): `taken/<entry>/<name>` in the store,
 * or why not. Only an entry id and a name of one folder are taken, and only while `.central-knot`, `taken` and `taken/<entry>`
 * are real folders, no link among them; `make`: Take over makes `taken` (once) and `taken/<entry>` (new each time) first.
 */
export async function takenFolder(context: ShareContext, entry: string, name: string, make = false): Promise<string | { refused: string }> {
  const refused = { refused: 'Central Knot’s own folder for what it keeps isn’t as it should be, so nothing is moved there.' };
  const store = storeDirectory(context.home), taken = join(store, 'taken'), held = join(taken, entry);
  if (!ENTRY.test(entry) || !oneName(name) || !(await realFolder(store))) return refused;
  if (make) {
    await mkdir(taken).catch(error => { if (errorCode(error) !== 'EEXIST') throw error; });
    if (!(await realFolder(taken))) return refused;
    await mkdir(held);
  }
  return await realFolder(taken) && await realFolder(held) ? join(held, name) : refused;
}
/** Lets go of `taken/<entry>` once it is empty (its Undo moved the folder back, or a take-over that stopped moved nothing there). */
export async function emptyTaken(context: ShareContext, entry: string): Promise<void> {
  if (ENTRY.test(entry) && await realFolder(join(storeDirectory(context.home), 'taken'))) await rmdir(join(storeDirectory(context.home), 'taken', entry)).catch(() => undefined);
}
