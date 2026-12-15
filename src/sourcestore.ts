// Where a home's sources are kept, inside its `.central-knot/` (what a source is, and what reading one does: sources.ts):
//
//   sources.json                  the record: each source the person added (SourceRecord), in the order added
//   sources/<id>/                 a source's last read: its repository one commit deep, swapped in by each Check now that
//                                 fetched it, whole or not
//   sources/.look-<token>/        a link looked at and not added yet (sources.ts previewSource), with what it resolved to
//                                 and its `previews` manifest beside it (.look-<token>.json, read by sources.ts lookItemFile);
//                                 the next look drops both, Add moves the folder to sources/<id>/ and removes the sidecar
//   sources/.stage-<uuid>/        a Check now's fetch, until its turn swaps it in
//
// The last read is a cache, not a record: what reads it are the source's row on the Sources page (what each skill there is to
// the library, and why the read isn't whole), each linked item's row in the Library (whether a version waits there: sources.ts
// sourceFacts, which also says each item a source removed: library.ts removedBy), and Add on a deleted name's row and Replace, Merge
// and Keep mine on a waiting one's (each takes that name from it, with no fetch).
// A missing copy means only "look again": the row reads it as nothing at the link's folder (atlink.ts unreadWhy), and the
// next Check now fetches it. Which items came from a source is the items' own (library.ts LibraryItem `source`,
// `seen`), never this record's, and whom an item is linked to is library.ts linkedTo's alone. While plugins.json has a problem
// (pluginrecord.ts readPluginRecord), `pluginsRecordHold` is the one rule deciding which items are held by their active
// `source` id and stored provenance (asked by librarypass.ts copyRead/click/fromSourceStep and skilltakeover.ts takeOver, and shown
// on tool lines by libraryrow.ts detailLine and harnessLine; gitrepo.ts refuses Pull and Push whole). This module reads and writes what it is given.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LibraryItem } from './library.ts';
import { readPluginRecord } from './pluginrecord.ts';
import { sameSource } from './plugins.ts';
import { pluginLink, pluginOf } from './sourcelink.ts';
import { errorCode, storeDirectory, writeDurably } from './share.ts';
import { NOTHING_CHANGED } from './words.ts';

/** One source, as the home records it (sources.json). */
export interface SourceRecord {
  /** Its own name, which each item linked to it holds (library.ts LibraryItem source). */
  id: string;
  /** The link as the person gave it, which its History entries and the versions it makes name. */
  link: string;
  /** What the link resolves to: the address git fetches; the branch or tag (when the link named none, the default branch as it was at Add); the folder ('' for the root). */
  repository: string; ref: string; folder: string;
  /** The commit last read and its time (a version its read makes current is dated by it), and when it was read (the daily check counts from then: sources.ts checkDue). */
  commit: string; commitAt: string; readAt: string;
  addedAt: string;
  /** Why the last Check now couldn't read it, until a read succeeds. */
  problem?: string;
}

const FORMAT_VERSION = 1;
const recordPath = (home: string) => join(storeDirectory(home), 'sources.json');
export const sourcesFolder = (home: string) => join(storeDirectory(home), 'sources');
/** A source's last whole read. */
export const copyOf = (home: string, id: string) => join(sourcesFolder(home), id);
/** A look's copy (sources.ts previewSource); what the link resolved to is beside it, in `<look>.json`. */
export const lookOf = (home: string, token: string) => join(sourcesFolder(home), `.look-${token}`);
/** A Check now's fetch, until its turn. */
export const stageOf = (home: string, id: string) => join(sourcesFolder(home), `.stage-${id}`);

const isRecord = (value: unknown): value is SourceRecord => {
  const source = value as Partial<SourceRecord> | null;
  return !!source && ['id', 'link', 'repository', 'ref', 'folder', 'commit', 'commitAt', 'readAt', 'addedAt'].every(field => typeof source[field as keyof SourceRecord] === 'string')
    && (source.problem === undefined || typeof source.problem === 'string');
};

/** The home's sources: none when nothing is recorded. A record that can't be read, is damaged or is newer is a `problem` that stops every write. */
export async function readSources(home: string): Promise<{ sources: SourceRecord[]; problem?: string }> {
  let text: string;
  try { text = await readFile(recordPath(home), 'utf8'); }
  catch (error) { return errorCode(error) === 'ENOENT' ? { sources: [] } : { sources: [], problem: `The sources record could not be read. ${NOTHING_CHANGED}` }; }
  try {
    const record = JSON.parse(text) as { formatVersion?: number; sources?: unknown[] } | null;
    if ((record?.formatVersion ?? 0) > FORMAT_VERSION) return { sources: [], problem: `The sources record was written by a newer Central Knot. ${NOTHING_CHANGED}` };
    if (record?.formatVersion === FORMAT_VERSION && Array.isArray(record.sources) && record.sources.every(isRecord)) return { sources: record.sources };
  } catch { /* said below */ }
  return { sources: [], problem: `The sources record is damaged. ${NOTHING_CHANGED}` };
}
export const saveSources = (home: string, sources: SourceRecord[]) => writeDurably(recordPath(home), `${JSON.stringify({ formatVersion: FORMAT_VERSION, sources }, null, 2)}\n`);

/**
 * The source the home reads from `address`, if one (one repository however it is spelt): the Git repo's Connect refuses it
 * (gitrepo.ts connectRepo), since Push would write to a source, as a source refuses the Git repo (sources.ts resolve).
 */
export const sourceAt = async (home: string, address: string) => (await readSources(home)).sources.find(source => sameSource(source.repository, address));

/**
 * Every id an item can be linked to (library.ts linkedSource), the one place they are gathered: each source's in sources.json
 * (`sources`) and each plugin's in plugins.json (library.ts A PLUGIN), with the link each is named by (`links`: a source's as
 * given, a plugin's sourcelink.ts pluginLink), the plugins' entries, and why sources.json or plugins.json could not be read
 * (`sourcesProblem`, `pluginsProblem`, never set for a missing file). A record that can't be read gives none of its ids.
 */
export async function recordedIds(home: string) {
  const [{ sources, problem: sourcesProblem }, { record, problem: pluginsProblem }] = await Promise.all([readSources(home), readPluginRecord(home)]);
  const plugins = record?.plugins ?? [];
  const links = new Map([...sources.map(source => [source.id, source.link] as const), ...plugins.map(entry => [entry.id, pluginLink(entry.plugin, entry.marketName)] as const)]);
  return { ids: new Set(links.keys()), links, plugins, sources: new Set(sources.map(source => source.id)), sourcesProblem, pluginsProblem };
}
export type Recorded = Omit<Awaited<ReturnType<typeof recordedIds>>, 'sourcesProblem' | 'pluginsProblem'> & { sourcesProblem?: string; pluginsProblem?: string };

/**
 * Why an item is held while the plugins record has a problem, if it is: an active `source` id whose latest link provenance
 * since take-in is a plugin, or that isn't in a readable sources.json when sources.json has a problem or the item has no link
 * provenance (a removed Git source's item with readable sources.json and non-plugin provenance is his own). Asked by
 * librarypass.ts copyRead/click/fromSourceStep and skilltakeover.ts takeOver.
 */
export function pluginsRecordHold(item: Pick<LibraryItem, 'source' | 'versions'>, recorded: Recorded): string | undefined {
  if (!recorded.pluginsProblem || !item.source) return undefined;
  const takenIn = item.versions.findIndex(version => version.from.how === 'found' || version.from.how === 'chosen');
  const link = (takenIn < 0 ? item.versions : item.versions.slice(0, takenIn)).find(version => version.from.link)?.from.link;
  if (link && pluginOf(link)) return recorded.pluginsProblem;
  return recorded.sources.has(item.source) || (link && !recorded.sourcesProblem) ? undefined : recorded.pluginsProblem;
}
