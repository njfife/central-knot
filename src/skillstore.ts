// Where the skills' part of Central Knot's library (library.ts) is kept, inside the home's `.central-knot/`:
//
//   skills.json                                the record: each skill as a LibraryItem, and each tool's skills folder as last seen
//   sync.v1.json                               sync.json as it was before the library (skillmigrate.ts made skills.json from it)
//   items/skills/<folder>/versions/<hash>/     one version: the skill's whole folder, byte for byte (share.ts readTree)
//   items/<folder>/<hash>/                     revisions kept before the library: read once by the migration, never deleted
//                                              (the move of plugin parts reads alpha 1's there: partsmigrate.ts keptOf)
//   taken/<entry>/<name>/, taken/<entry>.json  a folder Take over moved out of the shared skills folder whole, as it was, kept
//                                              for its Undo (skilltakeover.ts), with when and where from; it goes once that
//                                              is older than History's days, as the entry does (pruneTaken)
//
// `<folder>` is the skill's key as share.ts storeFolder writes it, so a skill keyed `agents` or `mcp` never lands among the
// agents' or MCP servers' files. Every version is named by its content, so a second never replaces a first. Versions are kept
// until the skill is deleted from Central Knot; a deleted skill's versions go once its deletion is older than History's days
// (pruneDeleted), and its tombstone stays. The pass (librarypass.ts, through skills.ts skillKind) changes the items, and two
// callers outside it: skilltakeover.ts takeOver keeps a version (library.ts keepVersion), and the profiles migration turns items Off,
// once (profilemigrate.ts). This module only reads and writes what it is given.
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { emptyLibrary, readLibraryFile, saveLibraryFile, type RecordFile, type StoredLibrary } from './kindstore.ts';
import type { LibraryItem } from './library.ts';
import type { KindLibrary } from './librarypass.ts';
import { FORMAT_VERSION, copyTree, exists, finishCopy, readRecord, readTree, removeTree, saveRecord, storeDirectory, storeFolder, writeDurably, type ShareContext } from './share.ts';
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
  } finally { await removeTree(staging).catch(() => undefined); }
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

const takenRoot = (context: ShareContext) => join(storeDirectory(context.home), 'taken');
/** Where Take over keeps a folder it moved out of the shared skills folder (`kept`, as its record names it: `<entry>/<name>`). */
export const takenFolder = (context: ShareContext, kept: string) => join(takenRoot(context), kept);
/** Its note: when it was moved and from where, written before the move (pruneTaken reads `at`). */
export const takenNote = (context: ShareContext, entry: string) => join(takenRoot(context), `${entry}.json`);

/**
 * Lets go of what Take over kept for an Undo History no longer offers: each folder whose note is older than `cutoff`, History's
 * days (history.ts calls it, as it calls pruneDeleted). A note that can't be read is left, with its folder.
 */
export async function pruneTaken(context: ShareContext, cutoff: number): Promise<void> {
  for (const name of (await readdir(takenRoot(context)).catch(() => [] as string[])).filter(each => each.endsWith('.json'))) {
    const at = await readFile(join(takenRoot(context), name), 'utf8').then(text => Date.parse((JSON.parse(text) as { at?: string }).at ?? ''), () => NaN);
    if (!(at < cutoff)) continue;
    await removeTree(join(takenRoot(context), name.slice(0, -'.json'.length))).catch(() => undefined);
    await rm(join(takenRoot(context), name), { force: true }).catch(() => undefined);
  }
}
