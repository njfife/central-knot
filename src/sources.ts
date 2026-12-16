// Sources: a Git link the person gave, which items are read from and which is never written. The model's table for it is
// library.ts's header (A SOURCE: sourceAnswers and fromSource; what counts as changed here: changedHere); the pass carries it
// out in one step before its clicks (librarypass.ts fromSourceStep), one pass per kind a source brings. This module owns what
// is around that step:
// - the kinds a source brings, one table (sourceKinds: a SourceKind each, its Kind, its pass and its reader at a link).
//   Skills, agents and MCP servers are its entries in this version. Every run, click and view goes through it: runSource,
//   rowClick, namesOf, libraryNow, sourcesView and sourceFacts. To add a kind: its entry in sourceKinds, its reader in
//   atlink.ts (given what the kinds before it found), its Merge in merge.ts (Kind.merge: the compiler names it if missing), its
//   view's one call to sourceFacts, and the Sources page's words (sourcespage.ts, which words a line by its kind and a
//   sentence about every source by the kinds the view names, SourcesView `kinds`; its aside names the kinds still to come);
// - a link resolved (sourcelink.ts readLink; its branch, named or the default one, found among the repository's own: refsOf),
//   and fetched (plugins.ts copySource: the shallow copy marketplaces get, this computer's git and its sign-in, nothing asked
//   or kept); each source's last read is kept with its record (sourcestore.ts), read from there by each click and view, and
//   once for a whole build of the home's view, which every kind's view asks (lastFound); what is at it, and each kind's read
//   of it, is atlink.ts's (holdsAt, readOf: whether it was read whole is decided there);
// - the clicks: Look (previewSource: what Add would do, name by name, before anything is kept, recording a sidecar `previews`
//   manifest read before Add by lookItemFile), Add, Check now, a click on one name's line in its kind (rowClick: Add on one
//   the library holds deleted; Replace, Merge and Keep mine on one whose version waits) and Remove (with Undo: restoreSource); Compare on a line whose
//   version waits (compareItem: yours beside the source's, in one form, each kind's SourceKind `compare`); and whether Look hands a
//   marketplace to the Plugins page (handOff: its button, words.ts toPluginsLabel, is the Plugins page's own add, marketplaces.ts add, which the page calls; no source is made, and nothing is kept here);
// - the check once a day (checkDue: the rhythm is here, main.ts only calls it on its schedule's turn, with Automatic sync on);
// - what the table says, as the pages show it: the Sources page's view (sourcesView) and each linked or removed item's row in
//   the Library (sourceFacts), both from the same answers the pass carries out, with the tools read now.
// Kept elsewhere: the page (sourcespage.ts); the words of a source's History entries (historyactions.ts) and of its versions
// (library.ts originWords); the Git repo's refusal of a source (gitrepo.ts connectRepo, through sourcestore.ts sourceAt), as
// a source refuses that repo here (theGitRepo, at Look, Add and restoreSource).
//
// Each click's own refusals come first; then, where it writes, it enters the gate for library writes (share.ts libraryGate):
// Add and Check now before they write the record and run the pass (which enters it too), Remove and restoreSource (at commit,
// after read-only pre-fetch checks) for Central Knot's own file alone (`ownFile`); Look asks it for its own folder; row clicks write
// nothing themselves (their passes enter); Compare writes nothing at all.
//
// A fetch can take a while, so it runs outside the queue main.ts keeps for every change: Look writes only its own folder
// (sources/.look-<token>); Check now and restoreSource fetch into a stage (`withStage`, tracked in `activeStages`) and swap it in
// their turn (`turn`), where any check or daily sweep begun before a source's Remove is dropped even if Undo puts its id back.
// Add and restoreSource clear leftover `.stage-*` folders (`pruneStages`); `createSourceUndo` holds the open home's Remove-Undo receipt.
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { agentsAt, holdsAt, itemsOf, nothingToAddWhy, readOf, serversAt, skillsAt, unreadWhy, wasRead, type Holds, type ReaderAt, type RowClick } from './atlink.ts';
import { agentText, type SharedAgent } from './agentfiles.ts';
import { agentKind, agentVersion, applyAgents } from './agents.ts';
import { inside } from './catalogdetail.ts';
import { connectedRepoAddress } from './gitrepo.ts';
import { changedHere, itemKey, linkedSource, removedBy, sourceAnswers, type Copies, type ItemKind, type LibraryItem } from './library.ts';
import { copiesOf, lookFor, type Kind, type PassOptions, type Seen } from './librarypass.ts';
import { canonical, type NeutralServer } from './mcp.ts';
import { copySource, gitFailure, gitSetupFailure, runGit, sameSource } from './plugins.ts';
import { itemId } from './profileplan.ts';
import { exists, libraryGate, overShown, plainError, readTree, removeTree, shownText, syncGate, writeAccess, writeDurably, type ShareContext, type Tree } from './share.ts';
import { applyServers, serverKind } from './servers.ts';
import { applySkills, readSkillFile, skillKind } from './skills.ts';
import { readVersion as storedSkill, type SkillContent } from './skillstore.ts';
import { readVersion as storedServer } from './serverstore.ts';
import { copyOf, lookOf, readSources, recordedIds, saveSources, sourcesFolder, stageOf, type Recorded, type SourceRecord } from './sourcestore.ts';
import { linkLabel, readLink, splitRef } from './sourcelink.ts';
import type { SourceIssues } from './sourceissues.ts';
import type { Change, CompareFile, DestinationResult, FileRead, HarnessId, LibraryFacts, PassResult, SourceCompare, SourceFound,
  SourceName, SourcePreview, SourceResult, SourceRowClick, SourcesView, SourceView, ToPlugins } from './types.ts';
import { githubRepo, record } from './values.ts';
import { pageNames } from './words.ts';

/** A link as resolved before it is fetched: what a source records of where it reads (its `ref` always a branch or tag's name). */
type Resolved = Pick<SourceRecord, 'link' | 'repository' | 'ref' | 'folder'>;
/** The source a link resolves to already, if one does: one repository however it is spelt, one branch, one folder. */
const twinOf = (sources: SourceRecord[], where: Resolved) =>
  sources.find(source => sameSource(source.repository, where.repository) && source.ref === where.ref && source.folder === where.folder);
/** What removeSource hands main.ts for Undo (restoreSource): the removed record and its slot in sources.json. */
export type RemovedSource = { source: SourceRecord; index: number };
export const SOURCE_RESTORE_GONE = 'That source can no longer be added back from here. Paste that link in Add a source to add it again.';
/** Counts each source's Remove per home so any check or sweep begun before Remove is dropped even after Undo puts the id back. */
const removals = new Map<string, number>(), removalKey = (home: string, id: string) => `${home}\0${id}`;
const removedGen = (home: string, id: string) => removals.get(removalKey(home, id)) ?? 0;

// ---------- The kinds a source brings ----------

/**
 * One kind a source brings, as the table holds it: its Kind (librarypass.ts Kind, with its Merge); its pass (`apply`, the one
 * its page's clicks run), given one read of the source or the items a Merge asks for first; its reader at a link (atlink.ts
 * ReaderAt); what a read with none of it says it found there (`noneThere`, after "No skill, agent or MCP server at its root:");
 * and its two versions on Compare (`compare`: yours, by its key and hash, beside the source's content, in one form; none
 * when yours is no longer kept).
 */
export interface SourceKind<Content = unknown> {
  kind: Kind<Content, Seen>;
  apply(context: ShareContext, tools: HarnessId[], changes: Change[], options: Pick<PassOptions<Content>, 'source' | 'only' | 'writeIn'>): Promise<PassResult>;
  at: ReaderAt<Content>;
  noneThere: string;
  compare(context: ShareContext, key: string, hash: string, theirs: Content, file?: string): Promise<SourceCompare | undefined>;
}
/**
 * Every kind a source brings, in the order a source's lines list them and its readers read (each reader is given what the
 * kinds before it found). Made when asked, not as the module loads: a kind's module imports this one back (its view asks
 * sourceFacts), so its Kind may not be made yet then.
 */
export const sourceKinds = (): readonly SourceKind[] => [skillSource(), agentSource(), serverSource()];
const skillSource = (): SourceKind<SkillContent> =>
  ({ kind: skillKind, apply: applySkills, at: skillsAt, compare: compareSkill, noneThere: 'no SKILL.md there, in a folder inside it, or in skills/' });
// An agent on Compare: both in Claude Code's form, whatever form each was read in.
const agentSource = (): SourceKind<SharedAgent> =>
  ({ kind: agentKind, apply: applyAgents, at: agentsAt, noneThere: 'no agent loose there or one level inside an agents folder (.md files; *.agent.md in .github/agents, *.toml in .codex/agents), and a folder inside an agents folder is read only from a link to it',
    compare: oneText(agentVersion, agent => agentText('claude-cli', agent)) });
// A server on Compare: both as one JSON, every object's keys in order (mcp.ts canonical, as its hash reads it), a list's kept as it is.
const serverSource = (): SourceKind<NeutralServer> =>
  ({ kind: serverKind, apply: applyServers, at: serversAt, noneThere: 'no .mcp.json there',
    compare: oneText(storedServer, server => `${JSON.stringify(canonical(server), null, 2)}\n`) });

/**
 * A source's last read as kept here, what is at its link (none kept reads as nothing at the link's folder: sourcestore.ts):
 * read once per context that keeps its reads (ShareContext `reads`: one build of the home's view, where every kind's view asks).
 */
function lastFound(context: ShareContext, source: SourceRecord): Promise<Holds> {
  const read = async (): Promise<Holds> => {
    const copy = copyOf(context.home, source.id);
    return await exists(copy) ? holdsAt(copy, source.folder, source.repository, sourceKinds()) : { holds: 'missing', kinds: [] };
  };
  const key = `source:${source.id}:${source.commit}`;
  if (!context.reads) return read();
  if (!context.reads.has(key)) context.reads.set(key, read());
  return context.reads.get(key) as Promise<Holds>;
}

/**
 * One kind's library as the table reads it on the page: each item, and what each managed tool holds of it now, from the look
 * a pass makes (librarypass.ts lookFor, copiesOf), so a page says what the pass will answer; and why its record couldn't be
 * read, where it couldn't (its items then none).
 */
async function libraryNow(context: ShareContext, entry: SourceKind, tools: readonly HarnessId[]) {
  const { look, problem } = await lookFor(entry.kind, context, tools);
  return { items: look.library.items, copies: (item: LibraryItem) => copiesOf(look, item), ...(problem ? { problem } : {}) };
}
/** Every kind's library as the page reads it (libraryNow), in the table's order. */
const librariesNow = (context: ShareContext, tools: readonly HarnessId[]) =>
  Promise.all(sourceKinds().map(async entry => ({ entry, library: await libraryNow(context, entry, tools) })));

/**
 * What each item of one kind at a source, and each item of that kind in Central Knot linked to it, is to the library now: the
 * table's own answer for it (library.ts sourceAnswers, on the read as atlink.ts readOf gives it), or `unreadable` with why.
 * One item there whose name can't be read and whose folder's name no item has, beside the one linked item the read doesn't
 * hold, is that item (its file stopped parsing): one line. A deleted item the read doesn't hold is none of the source's
 * business, and has no line. The Sources page words each one.
 */
function namesOf(source: SourceRecord, found: Holds, entry: SourceKind, { items, copies }: Awaited<ReturnType<typeof libraryNow>>, recorded: Recorded): SourceName[] {
  const there = itemsOf(found, entry), read = readOf(source, found, entry, recorded.ids), kind = entry.kind.kind;
  const answers = [...sourceAnswers(items, read, read.recorded, { copies })].filter(([key]) => there.some(one => one.key === key) || !items[key]?.deleted);
  // An item whose name can't be read is keyed by its folder's or file's name; where no item has that name, it may be the one item missing.
  const absent = answers.filter(([key]) => !there.some(one => one.key === key)), nameless = there.filter(one => 'unreadable' in one && !one.name && !items[one.key]);
  const sameOne = absent.length === 1 && nameless.length === 1 ? { item: absent[0][0], there: nameless[0].key } : undefined;
  return answers.filter(([key]) => key !== sameOne?.there).map(([key, answer]): SourceName => {
    const one = there.find(each => each.key === (key === sameOne?.item ? sameOne.there : key)), item = items[key];
    const name = key === sameOne?.item ? item?.name : one?.name ?? item?.name;
    const base = { kind, key, ...(name ? { name } : {}), ...(one ? { there: { folder: one.folder, folderName: one.folderName, files: one.files } } : {}) };
    const on = item && !item.deleted ? { on: item.on } : {};
    if (one && 'unreadable' in one) return { ...base, ...on, state: one.leftOut ? 'leftOut' : 'unreadable', why: one.unreadable };
    const other = answer === 'another' ? recorded.links.get(linkedSource(item, read.recorded) ?? '') : undefined;
    return { ...base, ...on, state: answer, ...(other ? { why: other } : {}) };
  });
}
/** Every line of what is at a source, kind by kind in the table's order (namesOf). */
const linesOf = (source: SourceRecord, found: Holds, libraries: Awaited<ReturnType<typeof librariesNow>>, recorded: Recorded) =>
  libraries.flatMap(({ entry, library }) => namesOf(source, found, entry, library, recorded));

/**
 * The pass for one source's last read: one per kind in the table, each given its kind's read (a row's click only to its own
 * kind's), whose step also decides that pass's scope (librarypass.ts fromSourceStep). Answers what they did: each item a step
 * answered for, with its kind and the tools it was written to, taken out of, or whose write or removal waits for a step of
 * the person's own (from that kind's own results, by its name), every result, and the kinds whose read wasn't whole. A pass
 * that stops stops the rest.
 */
async function runSource(context: ShareContext, tools: HarnessId[], source: SourceRecord, clicked?: { kind: ItemKind; asked: RowClick }) {
  const found = await lastFound(context, source), done: Omit<SourceResult, 'view'> & { results: DestinationResult[] } = { results: [], reloads: [] };
  const { ids } = await recordedIds(context.home);
  for (const entry of sourceKinds()) {
    const read = readOf(source, found, entry, ids, clicked?.kind === entry.kind.kind ? clicked.asked : {});
    const passed = await entry.apply(context, tools, [], { source: read });
    const toolsOf = (name: string, outcome: 'written' | 'removed') => passed.results.filter(each => each.item === name && each.outcome === outcome && each.harness).map(each => each.harness!);
    const sourced = passed.sourced?.map(each => ({ ...each, kind: read.kind, written: toolsOf(each.name, 'written'), removed: toolsOf(each.name, 'removed') }));
    done.results.push(...passed.results);
    done.reloads.push(...passed.reloads);
    if (sourced) done.sourced = [...done.sourced ?? [], ...sourced];
    if (!read.whole) done.notWhole = [...done.notWhole ?? [], read.kind];
    if (passed.stopped) return { ...done, stopped: passed.stopped };
  }
  return done;
}

// ---------- Fetching ----------

/**
 * The repository's branches and tags by name (to split a link's `/tree/` part: sourcelink.ts splitRef), and the branch its
 * default (HEAD) names, if it names one; or why it can't be read.
 */
async function refsOf(repository: string): Promise<{ refs: string[]; head?: string } | { problem: string }> {
  const listed = await runGit(['ls-remote', '--symref', '--quiet', '--', repository, 'HEAD', 'refs/heads/*', 'refs/tags/*'], 30_000);
  if (listed.code !== 0) return { problem: gitFailure(listed.code, listed.output, 'source').message };
  const lines = listed.output.split('\n'), head = lines.find(line => line.startsWith('ref: refs/heads/') && line.endsWith('\tHEAD'));
  const refs = lines.map(line => line.split('\t')[1] ?? '').filter(ref => /^refs\/(heads|tags)\//.test(ref) && !ref.endsWith('^{}')).map(ref => ref.replace(/^refs\/(heads|tags)\//, ''));
  return { refs, ...(head ? { head: head.slice('ref: refs/heads/'.length, -'\tHEAD'.length) } : {}) };
}

/** Why a repository can't be a source: it is the Git repo Pull and Push use here (asked at Look, and again at Add, since Connect may come between). */
async function theGitRepo(context: ShareContext, repository: string): Promise<string | undefined> {
  const repo = await connectedRepoAddress(context.home);
  return repo && sameSource(repo, repository) ? 'That is the Git repo Pull and Push use here, so it can’t be a source too. A source is only ever read; that repo stays on the Git repo page.' : undefined;
}

/**
 * A link, read and resolved to a repository, a branch or tag (the one the link names, else the default branch's name) and a
 * folder, with the default branch's name (`head`, never stored: handOff reads it). Refused when it is no link, is the Git repo
 * Pull and Push use, names a branch the repository hasn't, or names none and the repository says no default branch.
 */
async function resolve(context: ShareContext, link: string): Promise<{ where: Resolved; head?: string } | { refused: string; retryable?: true }> {
  const read = readLink(link);
  if ('refused' in read) return read;
  const isRepo = await theGitRepo(context, read.repository);
  if (isRepo) return { refused: isRepo };
  const listed = await refsOf(read.repository), at = { link: link.trim(), repository: read.repository };
  if ('problem' in listed) return { refused: listed.problem, retryable: true };
  if (!read.rest) return listed.head ? { where: { ...at, ref: listed.head, folder: '' }, head: listed.head }
    : { refused: 'The repository doesn’t say which branch is its default. Paste a link to the branch (…/tree/<branch>).' };
  const split = splitRef(read.rest, listed.refs);
  return split ? { where: { ...at, ...split }, head: listed.head } : { refused: `The repository has no branch or tag named ${read.rest[0]}, or by any longer name this link starts with.` };
}

/**
 * Whether Look hands what a link holds to the Plugins page (the one place it is decided): a marketplace, or a plugin its
 * repository's marketplace lists (atlink.ts holdsAt), whose marketplace the Plugins page can add as it adds one (marketplaces.ts
 * add): at its repository's root, read from its default branch (`head`, as resolve found it). Answers the hand-off (the address
 * that page adds: owner/repo on GitHub, else the repository as git fetches it), or why not, in words; none for anything else.
 */
function handOff(where: Resolved, head: string | undefined, found: Holds): { toPlugins: ToPlugins } | { why: string } | undefined {
  if ((found.holds !== 'marketplace' && found.holds !== 'listed') || !found.market || 'problem' in found.market) return undefined;
  const rule = `the ${pageNames.plugins} page adds a marketplace from its repository’s default branch, at its root`;
  if (found.holds === 'marketplace' && where.folder) return { why: `It is in the folder ${where.folder}, not at its repository’s root, and ${rule}. To use it, clone the repository and add that folder in it with Folder… on ${pageNames.plugins}.` };
  if (where.ref !== head) return { why: `It was read on ${where.ref}, not ${head ? `the default branch, ${head}` : 'a default branch'}, and ${rule}. To use it, clone that branch and add the clone’s folder with Folder… on ${pageNames.plugins}.` };
  return { toPlugins: { address: githubRepo(where.repository) ?? where.repository, name: found.market.name, plugins: found.market.plugins } };
}

/** Fetches a source's branch into `target` (made whole or not at all), and reads its head: the commit and its time. */
async function fetchInto(where: Resolved, target: string): Promise<{ commit: string; commitAt: string } | { problem: string }> {
  try {
    await mkdir(join(target, '..'), { recursive: true });
    const problem = await copySource(where.repository, target, where.ref);
    if (problem) return { problem };
    const log = await runGit(['-C', target, 'log', '-1', '--format=%H%x00%cI'], 15_000);
    const [commit, at] = log.code === 0 ? log.output.split('\0') : [];
    if (!commit || !at) {
      await removeTree(target);
      const setup = log.code !== 0 ? gitSetupFailure(log.code, log.output, 'source') : undefined;
      return { problem: setup?.message ?? 'The repository has no commit to read on that branch yet.' };
    }
    return { commit, commitAt: new Date(at).toISOString() };
  } catch (error) {
    return { problem: `Central Knot’s own folder couldn’t be written. ${plainError(error)}` };
  }
}

// ---------- The clicks ----------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MCP_LABEL = 'MCP entry';
type LookEntry = { folder: string; files: string[] } | { entry: { text: string } | { note: string } };
/** Returns `lstat` info when `path` is a real directory (`dir`) or regular file inside `root`. */
const realIn = async (root: string, path: string, dir = false) => {
  const info = await lstat(path).catch(() => undefined);
  return (dir ? info?.isDirectory() : info?.isFile()) && await inside(root, path) ? info : undefined;
};
/** Removes any earlier Look staging folders and sidecars in `sources/`. */
async function pruneLooks(home: string) {
  const dir = sourcesFolder(home);
  for (const name of await readdir(dir).catch(() => [] as string[])) if (name.startsWith('.look-')) await rm(join(dir, name), { recursive: true, force: true });
}
/** Stage folders held by in-flight Check now or Undo fetches, spared by `pruneStages`. */
const activeStages = new Set<string>();
/** Runs `work` with a fresh stage folder tracked in `activeStages` until it settles. */
async function withStage<T>(home: string, work: (stage: string) => Promise<T>): Promise<T> {
  const stage = stageOf(home, randomUUID());
  activeStages.add(stage);
  try { return await work(stage); } finally { activeStages.delete(stage); }
}
/** Removes leftover `.stage-*` folders in `sources/` not held by an active fetch (`activeStages`). */
async function pruneStages(home: string) {
  const dir = sourcesFolder(home);
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const path = join(dir, name);
    if (name.startsWith('.stage-') && ![...activeStages].some(at => path === at || path.startsWith(`${at}.`))) await removeTree(path).catch(() => undefined);
  }
}

/** Compact per-item preview manifest for a Look sidecar, picking the same first representative as namesOf. */
async function lookIndex(look: string, found: Holds): Promise<Record<string, LookEntry>> {
  const previews: Record<string, LookEntry> = {};
  for (const { entry, items: there } of found.kinds) {
    const kind = entry.kind.kind, seen = new Set<string>();
    for (const one of there) {
      if (seen.has(one.key)) continue;
      seen.add(one.key);
      if (!wasRead(one)) continue;
      const id = itemId(kind, one.key);
      if (kind === 'mcp') { if (one.shownEntry) previews[id] = { entry: one.shownEntry }; continue; }
      const dir = join(look, one.folder);
      if (!(await realIn(look, dir, true))) continue;
      const files = (await Promise.all(one.files.map(async rel => (await realIn(dir, join(dir, rel)) ? rel : '')))).filter(Boolean);
      if (kind === 'skill') {
        if (files.includes('SKILL.md')) previews[id] = { folder: one.folder, files: ['SKILL.md', ...files.filter(each => each !== 'SKILL.md')] };
        continue;
      }
      if (files.length) previews[id] = { folder: one.folder, files };
    }
  }
  return previews;
}

/**
 * One file or MCP entry of a looked-at link before Add (filepanel.ts LookTarget): resolved strictly from the look's sidecar
 * inside `sources/.look-<token>/`, never from a renderer path, with no `directory` returned.
 */
export async function lookItemFile(context: ShareContext, token: string, kind: string, key: string, file?: string): Promise<FileRead | undefined> {
  if (!UUID.test(token) || !sourceKinds().some(each => each.kind.kind === kind)) return undefined;
  const base = sourcesFolder(context.home), look = lookOf(context.home, token), sidecar = `${look}.json`;
  const alive = async () => !!(await realIn(base, look, true) && await realIn(base, sidecar));
  if (!(await alive())) return undefined;
  const previews = record(await readFile(sidecar, 'utf8').then(text => record(JSON.parse(text))?.previews).catch(() => undefined));
  const id = itemId(kind as ItemKind, key);
  const item = previews && Object.hasOwn(previews, id) ? record(previews[id]) : undefined;
  if (!item) return undefined;
  let result: FileRead | undefined;
  if (kind === 'mcp') {
    const entry = record(item.entry);
    if (entry && (file === undefined || file === MCP_LABEL)) {
      if (typeof entry.text === 'string') result = { files: [MCP_LABEL], text: entry.text };
      else if (typeof entry.note === 'string') result = { files: [MCP_LABEL], note: entry.note };
    }
  } else if (typeof item.folder === 'string' && Array.isArray(item.files) && item.files.length && item.files.every(each => typeof each === 'string')) {
    const allowed = item.files as string[], chosen = file ?? allowed[0]!, dir = join(look, item.folder);
    if (allowed.includes(chosen) && await realIn(look, dir, true)) {
      if (kind === 'skill') {
        const read = await readSkillFile(dir, chosen);
        if (read) result = { ...read, files: read.files.filter(each => allowed.includes(each)) };
      } else {
        const info = await realIn(dir, join(dir, chosen));
        const shown = info && await shownText(join(dir, chosen), info.size);
        if (shown) result = { files: allowed, ...shown };
      }
    }
  }
  return result && await alive() ? result : undefined;
}

/**
 * Look: reads a link and says what Add would do with each item there, by the source's table, and what it won't bring in and
 * why; nothing is kept but the look's own copy, which Add takes (`token`) and the next look drops.
 */
export async function previewSource(context: ShareContext, tools: HarnessId[], link: string): Promise<SourcePreview> {
  const refuse = (refused: string, retryable?: true): SourcePreview => ({ refused, link, ...(retryable ? { retryable } : {}) });
  const gate = await libraryGate(context, { ownFile: true });
  if ('refused' in gate) return refuse(gate.refused);
  const { sources, problem } = await readSources(context.home);
  if (problem) return refuse(problem);
  await pruneLooks(context.home);
  const resolved = await resolve(context, link);
  if ('refused' in resolved) return refuse(resolved.refused, resolved.retryable);
  const { where, head } = resolved;
  if (twinOf(sources, where)) return refuse('That link is a source already: its row is below.');
  await mkdir(sourcesFolder(context.home), { recursive: true });
  const token = randomUUID(), look = lookOf(context.home, token);
  const fetched = await fetchInto(where, look);
  if ('problem' in fetched) return refuse(fetched.problem, true);
  const read = { ...where, ...fetched };
  const found = await holdsAt(look, read.folder, read.repository, sourceKinds());
  const previews = await lookIndex(look, found);
  await writeDurably(`${look}.json`, JSON.stringify({ ...read, previews }));
  // Read as Add will record it: a source of this look's own id, among those the home records.
  const names = linesOf({ ...read, id: token, readAt: '', addedAt: '' }, found, await librariesNow(context, tools), await recordedIds(context.home))
    .map(name => (Object.hasOwn(previews, itemId(name.kind, name.key)) ? { ...name, preview: true as const } : name));
  const offer = handOff(read, head, found), refused = [nothingToAddWhy(found, read), offer && 'why' in offer ? offer.why : ''].filter(Boolean).join(' ');
  return { ...foundOf(read, found, names), token, ...(refused ? { refused } : {}), ...(offer && 'toPlugins' in offer ? { toPlugins: offer.toPlugins } : {}) };
}

const foundOf = (source: Resolved & Partial<Pick<SourceRecord, 'commit' | 'commitAt'>>, found: Holds, names: SourceName[]): SourceFound => {
  const unread = unreadWhy(found, source);
  return { link: source.link, repository: source.repository, ref: source.ref, folder: source.folder, commit: source.commit, commitAt: source.commitAt, holds: found.holds, names,
    ...(unread ? { unread } : {}), ...(found.notComing ? { notComing: found.notComing } : {}) };
};

/**
 * A click's answer: why it stopped, what the pass did, why the source wasn't read whole, and the page's view after. A `wait`
 * is told only where the source's row still says it, of that kind and key, once the pass is done: the plan after the step may
 * give a tool's copy way (a tool managed again) or take in the source's own text, and then nothing waits.
 */
async function answer(context: ShareContext, tools: HarnessId[], done: Omit<SourceResult, 'view'>): Promise<SourceResult> {
  const { stopped, results, reloads, notWhole } = done, view = await sourcesView(context, tools);
  const waitsNow = new Set(view.sources.flatMap(source => source.names.filter(name => name.state === 'wait').map(name => itemId(name.kind, name.key))));
  const sourced = done.sourced?.filter(entry => entry.answer !== 'wait' || waitsNow.has(itemId(entry.kind, entry.key ?? itemKey(entry.name))));
  return { ...(stopped ? { stopped } : {}), ...(sourced ? { sourced } : {}), ...(results ? { results } : {}), reloads, ...(notWhole ? { notWhole } : {}), view };
}

/** Add: the look `token` read becomes a source, recorded first, then carried out by the pass: each item there comes in Off. */
export async function addSource(context: ShareContext, tools: HarnessId[], token: string): Promise<SourceResult> {
  const stop = (stopped: string) => answer(context, tools, { stopped, reloads: [] });
  const look = UUID.test(token) ? lookOf(context.home, token) : '';
  const where = look && await readFile(`${look}.json`, 'utf8').then(text => JSON.parse(text) as Resolved & { commit: string; commitAt: string }, () => undefined);
  if (!where || !(await exists(look))) return stop('That look at the link is no longer kept. Look at it again.');
  const { sources, problem } = await readSources(context.home);
  if (problem) return stop(problem);
  if (twinOf(sources, where)) return stop('That link is a source already: its row is below.');
  const isRepo = await theGitRepo(context, where.repository);
  if (isRepo) return stop(isRepo);
  const refused = nothingToAddWhy(await holdsAt(look, where.folder, where.repository, sourceKinds()), where);
  if (refused) return stop(refused);
  const gate = await libraryGate(context, { start: true });
  if ('refused' in gate) return stop(gate.refused);
  await pruneStages(context.home);
  const now = new Date().toISOString();
  const source: SourceRecord = { id: randomUUID(), link: where.link, repository: where.repository, ref: where.ref, folder: where.folder, commit: where.commit, commitAt: where.commitAt, readAt: now, addedAt: now };
  await rename(look, copyOf(context.home, source.id));
  await rm(`${look}.json`, { force: true });
  await saveSources(context.home, [...sources, source]);
  return answer(context, tools, await runSource(context, tools, source));
}

/**
 * Check now: the source read again, then its table carried out by the pass. The fetch runs now, outside the queue; the rest in
 * the queue's `turn`: a source removed meanwhile drops the fetch; a fetch that failed keeps the last read and is said on the
 * source's row (`problem`); any read fetched takes the last one's place, whole or not, so its row says why it isn't.
 * `gen`: the Remove count when the check began (`checkDue` passes the sweep's).
 */
export async function checkSource(context: ShareContext, toolsNow: () => Promise<HarnessId[]>, id: string,
  turn: <T>(work: () => Promise<T>) => Promise<T>, gen = removedGen(context.home, id)): Promise<SourceResult> {
  const stop = async (stopped: string) => answer(context, await toolsNow(), { stopped, reloads: [] });
  // Asked before the fetch, so a home that can't be written fetches nothing; entered in its turn, before anything is written.
  const asked = await libraryGate(context);
  if ('refused' in asked) return stop(asked.refused);
  if (removedGen(context.home, id) !== gen) return stop('That source was removed meanwhile. Nothing was changed.');
  const before = (await readSources(context.home)).sources.find(source => source.id === id);
  if (!before) return stop('That source is no longer recorded. Nothing was changed.');
  return withStage(context.home, async stage => {
    const fetched = await fetchInto(before, stage);
    return turn(async () => {
      const { sources, problem } = await readSources(context.home), source = sources.find(each => each.id === id);
      if (problem || !source || removedGen(context.home, id) !== gen) { await removeTree(stage); return stop(problem ?? 'That source was removed meanwhile. Nothing was changed.'); }
      const gate = await libraryGate(context, { start: true });
      if ('refused' in gate) { await removeTree(stage); return stop(gate.refused); }
      if ('problem' in fetched) {
        await saveSources(context.home, sources.map(each => (each.id === id ? { ...each, problem: fetched.problem } : each)));
        return stop(`Couldn’t read ${linkLabel(source.link)}. ${fetched.problem}`);
      }
      await removeTree(copyOf(context.home, id));
      await rename(stage, copyOf(context.home, id));
      const read: SourceRecord = { ...source, commit: fetched.commit, commitAt: fetched.commitAt, readAt: new Date().toISOString() };
      delete read.problem;
      const now = sources.map(each => (each.id === id ? read : each)), tools = await toolsNow();
      await saveSources(context.home, now);
      return answer(context, tools, await runSource(context, tools, read));
    });
  });
}

/**
 * A click on one name's line at a source, from the source's last read (no fetch), in its kind (types.ts SourceRowClick): Add
 * on a name the library holds deleted brings it back Off (`bringBack`); Replace on one whose version waits makes the source's
 * version current and keeps the one the item had as a version (`replace`); Merge merges it into the current version
 * (`merge`, library.ts MERGE), after a pass of its kind for that item alone, which takes in an edit a tool holds: it is yours;
 * Keep mine keeps the current version and the source's as a version (`keep`, library.ts KEEP MINE). Each is then the table's
 * own answer (library.ts fromSource), carried out by the source's passes (runSource). A kind no entry of the table has, or a
 * click no line has, as main.ts passes on whatever the page sent, is refused and changes nothing.
 */
export async function rowClick(context: ShareContext, tools: HarnessId[], id: string, kind: string, key: string, click: string): Promise<SourceResult> {
  const stop = (stopped: string) => answer(context, tools, { stopped, reloads: [] });
  const entry = sourceKinds().find(each => each.kind.kind === kind);
  const known = entry && ROW_CLICKS.includes(click as SourceRowClick);
  if (!known) return stop(`A source’s line has no click “${click}” for a “${kind}”, so nothing was changed.`);
  const { sources, problem } = await readSources(context.home), source = sources.find(each => each.id === id);
  if (problem || !source) return stop(problem ?? 'That source is no longer recorded. Nothing was changed.');
  if (!(await exists(copyOf(context.home, id)))) return stop('Its last read is no longer kept. Check it now first.');
  const first = click === 'merge' && await entry.apply(context, tools, [], { only: new Set([key]) });
  if (first && first.stopped) return stop(first.stopped);
  const ran = await runSource(context, tools, source, { kind: entry.kind.kind, asked: { [click]: new Set([key]) } });
  return answer(context, tools, first ? { ...ran, reloads: [...first.reloads, ...ran.reloads] } : ran);
}
/** The clicks a source's line has (types.ts SourceRowClick), each a key set its kind's read carries (atlink.ts RowClick). */
const ROW_CLICKS: readonly SourceRowClick[] = ['bringBack', 'replace', 'merge', 'keep'];

/** Remove: the source is forgotten, with its last read. Each item it brought stays as it is, On or Off, with its versions, no longer linked. */
export async function removeSource(context: ShareContext, tools: HarnessId[], id: string): Promise<SourceResult & { removed?: RemovedSource }> {
  const stop = (stopped: string) => answer(context, tools, { stopped, reloads: [] });
  const { sources, problem } = await readSources(context.home);
  if (problem) return stop(problem);
  const index = sources.findIndex(source => source.id === id), removed = index >= 0 ? sources[index] : undefined;
  if (!removed) return stop('That source is no longer recorded. Nothing was changed.');
  const gate = await libraryGate(context, { ownFile: true });
  if ('refused' in gate) return stop(gate.refused);
  await saveSources(context.home, sources.filter(source => source.id !== id));
  const key = removalKey(context.home, id);
  removals.set(key, (removals.get(key) ?? 0) + 1);
  await removeTree(copyOf(context.home, id));
  return { ...(await answer(context, tools, { reloads: [] })), removed: { source: removed, index } };
}

/** Restores a removed source's record and cache by fetching its link and ref without running it or writing History. */
export async function restoreSource(context: ShareContext, toolsNow: () => Promise<HarnessId[]>,
  saved: RemovedSource, turn: <T>(work: () => Promise<T>) => Promise<T>, stillValid = () => true): Promise<SourceResult & { keepUndo?: true }> {
  const label = linkLabel(saved.source.link);
  const stop = (stopped: string, keepUndo?: true): SourceResult & { keepUndo?: true } => ({ stopped, reloads: [], view: null, ...(keepUndo ? { keepUndo } : {}) });
  const checkRecord = async () => {
    const { sources, problem } = await readSources(context.home);
    if (problem) return { sources, refused: problem, keepUndo: true as const };
    if (twinOf(sources, saved.source)) return { sources, refused: 'That link is a source already: its row is below.' };
    if (sources.some(each => each.id === saved.source.id)) {
      return { sources, refused: `Couldn’t add ${label} back. Another source is already recorded in its place. Paste that link in Add a source to add it again.` };
    }
    return { sources, refused: await theGitRepo(context, saved.source.repository) };
  };
  const access = await writeAccess(context), gateBefore = access.allowed ? await syncGate(context) : undefined;
  const before = !access.allowed ? { refused: access.reason, keepUndo: true as const }
    : gateBefore?.state === 'stopped' ? { refused: gateBefore.reason, keepUndo: true as const } : await checkRecord();
  if (before.refused) return stop(before.refused, before.keepUndo);
  return withStage(context.home, async stage => {
    await pruneStages(context.home);
    const fetched = await fetchInto(saved.source, stage);
    if ('problem' in fetched) return stop(`Couldn’t add ${label} back. ${fetched.problem}`, true);
    return turn(async () => {
      const drop = (stopped: string, keepUndo?: true) => removeTree(stage).catch(() => undefined).then(() => stop(stopped, keepUndo));
      const target = copyOf(context.home, saved.source.id);
      let installed = false;
      try {
        if (!stillValid()) return await drop(`Couldn’t add ${label} back. ${SOURCE_RESTORE_GONE}`);
        const { sources, refused, keepUndo } = await checkRecord();
        if (refused) return await drop(refused, keepUndo);
        const gate = await libraryGate(context, { ownFile: true });
        if ('refused' in gate) return await drop(gate.refused, true);
        await removeTree(target);
        await rename(stage, target);
        installed = true;
        const { problem: _problem, ...kept } = saved.source;
        const restored: SourceRecord = fetched.commit === saved.source.commit
          ? kept : { ...kept, commit: fetched.commit, commitAt: fetched.commitAt, readAt: new Date().toISOString() };
        const at = Math.min(Math.max(0, saved.index), sources.length);
        await saveSources(context.home, [...sources.slice(0, at), restored, ...sources.slice(at)]);
      } catch (error) {
        await removeTree(stage).catch(() => undefined);
        if (installed) await removeTree(target).catch(() => undefined);
        return stop(`Couldn’t add ${label} back. Central Knot’s own folder couldn’t be written. ${plainError(error)}`, true);
      }
      return answer(context, await toolsNow(), { reloads: [] });
    });
  });
}

/** Holds the open home's pending Remove-Undo receipt: kept on retryable failures, consumed on success, permanent refusal or home change. */
export function createSourceUndo() {
  let saved: (RemovedSource & { token: string; home: string; busy?: boolean }) | undefined;
  return {
    clear: () => { saved = undefined; },
    remember: (home: string, removed: RemovedSource) => (saved = { token: randomUUID(), home, ...removed }).token,
    async restore(token: string, home: string, openHome: () => string | undefined,
      run: (entry: RemovedSource, stillValid: () => boolean) => Promise<SourceResult & { keepUndo?: true }>): Promise<SourceResult> {
      const entry = saved;
      if (!entry || entry.token !== token || entry.home !== home || entry.busy) return { stopped: SOURCE_RESTORE_GONE, reloads: [], view: null };
      entry.busy = true;
      let keep = false;
      try {
        const { keepUndo, ...result } = await run(entry, () => openHome() === home && saved === entry);
        keep = !!keepUndo && openHome() === home && saved === entry;
        return keep ? { ...result, undoToken: entry.token } : result;
      } finally { entry.busy = false; if (!keep && saved === entry) saved = undefined; }
    },
  };
}

// ---------- Compare ----------

/** Why Compare shows nothing of a source: its last read is gone, couldn't be read, or doesn't hold the line readably (holdsAt and share.ts readTree can't say which). */
const UNREAD_SOURCE = 'The saved source couldn’t be read. Sync this source to try again.';
/** Why Compare shows nothing of a line the page no longer has: another home open, a kind or source id no source has, a key with no line. */
const GONE = 'This line is no longer on the page.';
/** Why Compare shows nothing of a file asked for that neither version has (an agent or a server has none to ask for). */
const NO_FILE = 'That file is in neither version.';

/**
 * Compare, on a line whose version waits (sourcespage.ts compareLine): your current version beside the source's waiting one,
 * in one form (SourceKind `compare`). Only for the home open (`home`, as the page names it), a source it records (its id a UUID,
 * as sourcestore.ts names its folder), a kind of the table and a line the table says waits now, with the tools managed (namesOf
 * on libraryNow: never two hashes alone); else why not (SourceCompare `unavailable`), "no longer waits" only for a line read
 * there, or one absent from its kind's read whole (atlink.ts readOf). Its reads, the tools managed (`toolsNow`: none once the
 * home is no longer open) among them, take one turn in main's queue (`turn`), where Check now swaps a saved read and a tool's
 * management changes, so what waits, the files and the bytes shown are of one read. Nothing is written, no git runs.
 */
export async function compareItem(context: ShareContext, toolsNow: () => Promise<HarnessId[] | undefined>, home: unknown, id: string, kind: string, key: string,
  file?: string, turn: <T>(work: () => Promise<T>) => Promise<T> = work => work()): Promise<SourceCompare> {
  const entry = sourceKinds().find(each => each.kind.kind === kind);
  if (home !== context.home || !entry || !UUID.test(id)) return { unavailable: GONE };
  return turn(async (): Promise<SourceCompare> => {
    const tools = await toolsNow();
    if (!tools) return { unavailable: GONE };
    const { sources, problem } = await readSources(context.home), source = sources.find(each => each.id === id);
    if (problem || !source) return { unavailable: problem ?? 'That source is no longer recorded.' };
    try {
      if (!(await exists(copyOf(context.home, id)))) return { unavailable: UNREAD_SOURCE };
      const found = await lastFound(context, source), library = await libraryNow(context, entry, tools);
      if (library.problem) return { unavailable: library.problem };
      const recorded = await recordedIds(context.home), line = namesOf(source, found, entry, library, recorded).find(name => name.key === key);
      const there = itemsOf(found, entry).find(each => each.key === key), item = Object.hasOwn(library.items, key) ? library.items[key] : undefined;
      if (line?.state === 'wait' && there && !('unreadable' in there) && item) {
        return await entry.compare(context, key, item.hash, there.content, file) ?? { unavailable: 'Your version is no longer kept in Central Knot.' };
      }
      // Answered otherwise only for a line read in the link's folder, or one absent from its kind's read there, read whole.
      const read = there ? (found.holds === 'items' || found.holds === 'plugin') && !('unreadable' in there) : readOf(source, found, entry, recorded.ids).whole;
      if (!read) return { unavailable: UNREAD_SOURCE };
      return { unavailable: line ? 'Its update no longer waits.' : GONE };
    } catch { return { unavailable: UNREAD_SOURCE }; }
  });
}

/** One side of a file on Compare: its text, or why it isn't shown. */
type Side = { text: string } | { note: string };
/**
 * Compare's bounds on a line view, past which it says the texts are too long to compare there: each side's lines (diff.ts
 * lineDiff works in their product, and the view draws a row for each), and every line's words and spaces counted and squared,
 * both sides together (no less than what the changed lines' word diffs cost, editparts.ts diffView: a line is in one pair at most).
 */
const COMPARE_LINES = 1_000, COMPARE_WORD_WORK = 2_000_000;

/**
 * A skill's two versions on Compare (SkillContent: a folder each): every file either has, SKILL.md first, each added at the
 * source, removed there, changed (its bytes, or whether it runs) or the same, by share.ts readTree; the file asked for (none
 * asked: the first that differs) alone has its text read, and one in neither version is refused. Where every file is the same,
 * only empty folders differ (a version's identity holds its folders too), and it says so.
 */
async function compareSkill(context: ShareContext, key: string, hash: string, theirs: SkillContent, asked?: string): Promise<SourceCompare | undefined> {
  const mine = await storedSkill(context, key, hash);
  if (!mine) return undefined;
  const [ours, at] = await Promise.all([readTree(mine.directory), readTree(theirs.directory)]);
  const names = [...new Set([...ours.files.keys(), ...at.files.keys()])].sort(), runs = (file?: { mode: number }) => !!file && (file.mode & 0o111) !== 0;
  const files = [...names.filter(name => name === 'SKILL.md'), ...names.filter(name => name !== 'SKILL.md')].map((name): CompareFile => {
    const a = ours.files.get(name), b = at.files.get(name);
    return { name, state: !a ? 'added' : !b ? 'removed' : a.sha256 !== b.sha256 || runs(a) !== runs(b) ? 'changed' : 'same' };
  });
  // Every version of a skill holds its SKILL.md, so there is a first file.
  const file = asked === undefined ? files.find(each => each.state !== 'same') ?? files[0]! : files.find(each => each.name === asked);
  if (!file) return { unavailable: NO_FILE };
  if (files.every(each => each.state === 'same')) return { files, file: file.name, note: 'Its files are the same: only its empty folders differ.' };
  const onlyRuns = file.state === 'changed' && ours.files.get(file.name)?.sha256 === at.files.get(file.name)?.sha256;
  return { files, file: file.name, ...lineView(await sideOf(mine.directory, ours, file.name), await sideOf(theirs.directory, at, file.name), onlyRuns) };
}

/** A file's side on Compare: empty where that version lacks it (its tab says so); else its text, or why not (share.ts overShown; no UTF-8 text). */
async function sideOf(directory: string, tree: Tree, name: string): Promise<Side> {
  if (!tree.files.has(name)) return { text: '' };
  try {
    const path = join(directory, name), info = await lstat(path), over = info.isFile() ? overShown(info.size) : { note: 'Couldn’t be read.' };
    if (over) return over;
    const bytes = await readFile(path), text = bytes.toString('utf8');
    return bytes.includes(0) || !Buffer.from(text, 'utf8').equals(bytes) ? { note: 'Not a text file.' } : { text };
  } catch { return { note: 'Couldn’t be read.' }; }
}

/**
 * Two sides as Compare's line view (SourceCompare `mine` and `theirs`), or why it shows none: only the run bit changed
 * (`onlyRuns`), a side isn't text, the texts are too long to compare here (COMPARE_LINES, COMPARE_WORD_WORK), or only line
 * endings changed (a carriage return or a last line break, which diff.ts lineDiff marks on no line or on lines that look the same).
 */
function lineView(mine: Side, theirs: Side, onlyRuns = false): { mine: string; theirs: string } | { note: string } {
  const noted = (who: string, side: Side) => ('note' in side ? [`${who}: ${side.note}`] : []);
  if (onlyRuns) return { note: 'Only whether it can run as a program differs.' };
  if ('note' in mine || 'note' in theirs) return { note: [...noted('Yours', mine), ...noted('Source’s', theirs)].join(' ') };
  const a = mine.text.split('\n'), b = theirs.text.split('\n'), plain = (text: string) => text.replace(/\r/g, '').replace(/\n$/, '');
  const wordWork = [...a, ...b].reduce((sum, line) => sum + line.split(/(\s+)/).length ** 2, 0);
  if (Math.max(a.length, b.length) > COMPARE_LINES || wordWork > COMPARE_WORD_WORK) return { note: 'Too long to compare line by line here.' };
  if (mine.text !== theirs.text && plain(mine.text) === plain(theirs.text)) return { note: 'Only its line endings differ.' };
  return { mine: mine.text, theirs: theirs.text };
}
/**
 * A kind of one text on Compare (SourceKind `compare`: an agent, a server): yours read from Central Knot's store (`stored`), and
 * both shown by `text`, in one form. It has no files, so a file asked for is refused.
 */
function oneText<Content>(stored: (context: ShareContext, key: string, hash: string) => Promise<Content | undefined>, text: (content: Content) => string): SourceKind<Content>['compare'] {
  return async (context, key, hash, theirs, file) => {
    if (file !== undefined) return { unavailable: NO_FILE };
    const mine = await stored(context, key, hash);
    return mine && { files: [], file: '', ...lineView({ text: text(mine) }, { text: text(theirs) }) };
  };
}

// ---------- Once a day ----------

/** How often each source is read again by itself (the owner, 2026-11-14: "got sources can be checked once a day"), from its last read (SourceRecord readAt). */
export const SOURCE_CHECK_EVERY_MS = 24 * 60 * 60_000;
/** A source whose fetch failed keeps its last read and its time, so it is due at once again; it is tried by itself no sooner than this after. */
const TRY_AGAIN_MS = 60 * 60_000;
/** When each source (by id) was last tried by checkDue while the app runs: a failed fetch leaves no mark on its record. A restart forgets them. */
const triedAt = new Map<string, number>();

/**
 * The check once a day, on main.ts's schedule's turn (every few minutes, the first a minute after start, so a day passed while
 * the app was closed is caught up at launch): with Automatic sync on (`syncOn`; off, nothing is read by itself, as plugin
 * updates pause), each source whose last read is a day old or more, and that wasn't tried in the last hour, is checked as Check
 * now checks it (checkSource: the fetch outside the queue, the pass in its turn, with the pass's settle window). Answers what
 * each check did, for main.ts to log and tell the page.
 */
export async function checkDue(context: ShareContext, toolsNow: () => Promise<HarnessId[]>, turn: <T>(work: () => Promise<T>) => Promise<T>,
  { syncOn, now = Date.now() }: { syncOn: boolean; now?: number }): Promise<{ link: string; done: SourceResult }[]> {
  const started = new Map(removals);
  const { sources, problem } = syncOn ? await readSources(context.home) : { sources: [] };
  if (problem) return [];
  const due = sources.filter(source => now - Date.parse(source.readAt) >= SOURCE_CHECK_EVERY_MS && now - (triedAt.get(source.id) ?? -Infinity) >= TRY_AGAIN_MS);
  const checked: { link: string; done: SourceResult }[] = [];
  for (const source of due) {
    const gen = started.get(removalKey(context.home, source.id)) ?? 0;
    if (removedGen(context.home, source.id) !== gen) continue;
    triedAt.set(source.id, now);
    checked.push({ link: source.link, done: await checkSource(context, toolsNow, source.id, turn, gen) });
  }
  return checked;
}

// ---------- The page's view ----------

/**
 * The Sources page: each source with its last read, why that read isn't whole if it isn't, what the table says of each item
 * there and of each item linked to it, kind by kind (namesOf), and why the last Check now couldn't fetch it, if it couldn't.
 */
export async function sourcesView(context: ShareContext & { sourceIssues?: SourceIssues }, tools: HarnessId[]): Promise<SourcesView> {
  const access = await writeAccess(context);
  const { sources, problem } = await readSources(context.home);
  const libraries = await librariesNow(context, tools), recorded = await recordedIds(context.home);
  const views = await Promise.all(sources.map(async (source): Promise<SourceView> => {
    const { id, addedAt, readAt } = source, found = await lastFound(context, source);
    return { ...foundOf(source, found, linesOf(source, found, libraries, recorded)), id, addedAt, readAt, ...(source.problem ? { problem: source.problem } : {}) };
  }));
  if (!problem) context.sourceIssues?.library(views);
  return { sources: views, kinds: sourceKinds().map(entry => entry.kind.kind), access, ...(problem ? { problem } : {}) };
}

/**
 * Each item of one kind linked to a source the home records, as its row in the Library says it (types.ts LibraryFacts
 * fromSource): the source's link, and whether that source's last read has a version that waits (the table's `wait`, from the
 * same answers as the Sources page), or else whether it is changed here (library.ts changedHere), so the source's next change
 * will meet it; each item linked to a plugin, with the plugin's link alone (no read of a plugin is kept, and none waits:
 * library.ts A PLUGIN); and each item a source removed (`removed`: library.ts removedBy), with that source's link. `items` and
 * `copies`: the kind's view's own look (skills.ts skillsView, agents.ts agentsView and servers.ts serversView ask it). A kind
 * the table has no entry for has no source.
 */
export async function sourceFacts(context: ShareContext, kind: ItemKind, items: Record<string, LibraryItem>, copies: (item: LibraryItem) => Copies) {
  const facts = new Map<string, NonNullable<LibraryFacts['fromSource']>>(), entry = sourceKinds().find(each => each.kind.kind === kind);
  if (!entry) return facts;
  const { sources } = await readSources(context.home), { ids: recorded, links, plugins } = await recordedIds(context.home);
  for (const item of Object.values(items)) {
    const plugin = !item.deleted && plugins.find(each => each.id === item.source);
    if (plugin) facts.set(item.key, { link: links.get(plugin.id)! });
  }
  const reads = await Promise.all(sources.map(async source => readOf(source, await lastFound(context, source), entry, recorded)));
  for (const [index, source] of sources.entries()) {
    const linked = Object.values(items).filter(item => !item.deleted && linkedSource(item, recorded) === source.id);
    if (!linked.length) continue;
    const answers = sourceAnswers(items, reads[index], recorded, { copies });
    for (const item of linked) {
      const waits = answers.get(item.key) === 'wait', nextWaits = !waits && changedHere(item, item.seen, copies(item));
      facts.set(item.key, { link: source.link, ...(waits ? { waits: true as const } : {}), ...(nextWaits ? { nextWaits: true as const } : {}) });
    }
  }
  for (const item of Object.values(items)) {
    const by = removedBy(item, entry.kind.kind, reads, recorded);
    if (by) facts.set(item.key, { link: by.link, removed: true });
  }
  return facts;
}
