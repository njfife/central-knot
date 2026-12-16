// A file panel: an item's file, read and drawn where the item is named. What it reads (FileTarget: a library, found or plugin
// skill's, agent's or MCP server's row, a marketplace skill Find found, or a kept version in Central Knot—the
// last version kept of a deleted item or a live item's kept version named by tool(s): KeptTarget; a left-out tool's own copy
// of an item its Manage question names: LeftOutTarget; a Git repo row's copy: RepoTarget; or a looked-at source item before Add: LookTarget), the copies it offers (fileCopies, or the text Central Knot holds: storedOf), its mark
// (fileButton), the read with its guard against a later one (setFile → skillFoundFile, skillPluginFile, pluginItemTexts, agentFile,
// serverEntry, joiningFile, readRepo, lookItemFile; Central Knot's text by hash, readStored → skillVersionFile, agentVersion, serverStored), which version that text
// is (versionWords), the panel (filePanel: tabs or a label, the copy
// choice, its close, the text, the path), its box's height (settleFileBox) and whether a place's open file stays at a draw
// (keepOpenFile, asked by matrix.ts tableOf, matrix.ts headerNotices and placePanel). A mark may also pin one representative tool's copy (`pinTool` on
// fileButton, itemFile and nameMark, resolved before skill deduplication): it suppresses the chooser, names the item and copy in the
// head, and closes if that copy disappears rather than falling back to another tool's. Where a panel is drawn is its caller's, a FilePlace: a table
// (matrix.ts Table: under a closed row, or in an open row's details' place, matrix.ts openedPart; Escape there is matrix.ts's),
// the Library's Files view (filesPanel: embedded with no close button, keeping multi-copy SKILL.md comparison when copies differ),
// a header sync notice inside the Notices card (matrix.ts noticeFiles; closes with the card, Escape or a table file opening),
// or a page that names items (a PagePlace: the Overview's cards, History's rows, Settings' added lines, the sources page's lines
// and Add band (sourcespage.ts sourceFiles), Harnesses' and Overview's Manage question, the Git repo's rows), in three calls: pagePlace once, for its place and its
// Escape; itemFile at each name, for the Library's mark there,
// at that name's occurrence where the page names an item more than once (a name that may be of an item Central Knot deleted: `itemFile(…) ?? keptFile(…)`, its last version kept;
// itemFile gives a deleted item nothing where the place opens no found rows; `versionFile` for a live item's kept version by hash and tool(s); `repoFile` for a Git repo row's; and `bandMark` for a result band naming one to four items); then placePanel with those marks, for the one
// open and its panel, which the page puts under that name's row, marking the row .file-anchored (its tint on History;
// settleFileBox measures from it). Two rows naming one item need an occurrenceId each: two names that would share a mark in one
// draw get one, the first's. A sentence naming several items (Settings' added line, a taken-in notice in the card) keeps each
// name with its mark and the punctuation after it (namesMarked).
import { rerender, saidInStatusBar, shownPath, state, type Page, type PageKind } from './app.ts';
import { afterLayout, closeButton, fileBlocks, h, icon, pathText, type Child } from './dom.ts';
import { partId, rowId, type ItemRow, type Tool } from './itemrow.ts';
import { itemKey } from './library.ts';
import { asksWhichCopy, inLibrary, type SentencePart } from './libraryrow.ts';
import { libraryPages } from './librarypages.ts';
import { bandNames, idOf, isPluginRow, itemOf, reloadButton, rowOf, showInFolder, toolsFor } from './matrix.ts';
import type { PluginRow } from './pluginrows.ts';
import { pageOfPart } from './pluginstatus.ts';
import type { IconName } from './icons.ts';
import type { FileRead, HarnessId, PartKind, SearchHit } from './types.ts';
import type { VersionPart } from './versionlist.ts';
import { andList, toolName, toolNames } from './words.ts';

/** The file open in a place, kept between draws: the target's id, its version or copy's token, the file shown, the copy's holder (and whether pinned to one tool's copy at an occurrence), the folder its read found, the tab list, and the text read (null: it couldn't be). */
export interface OpenFile { id: string; token: string; file: string; copy?: { tool: HarnessId; rootLabel?: string }; pinned?: boolean; occurrenceId?: string; directory?: string; files?: string[]; loaded?: { text?: string; blocks?: string[]; note?: string; parts?: VersionPart[]; holder?: string } | null }
/**
 * Where a file panel is drawn: the file open there (`view.openFile`), the tool whose copy it offers first (`tool`: a tool's tab's),
 * whether its panels begin with the item's name and say which version it is (`named`: a page's, pagePlace; versionWords),
 * whether a held item's mark opens only the version Central Knot stores (`storedOnly`: Harnesses' Manage question, no tool's
 * copy, chooser or path; its LeftOutTarget brings its own one tool's copy), what the place does as a file opens for an item (`opening`),
 * right after a newly opened file draws (`opened`), and once one newly opened is read (`reveal`). A table's say what a table does (matrix.ts fileHooks). `markOf`: the id of the mark its open file was opened at,
 * where it isn't the item's own (a page's).
 */
export interface FilePlace {
  tool?: Tool; view: { openFile?: OpenFile }; named?: boolean; storedOnly?: boolean; embedded?: boolean;
  opening?: (id: string, occurrenceId?: string) => void; opened?: (id: string, occurrenceId?: string) => void; reveal?: (id: string, occurrenceId?: string) => void; markOf?: (id: string) => string;
}


export type CatalogTarget = { kind: 'catalog'; hit: SearchHit };
/** A kept version in Central Knot: a deleted item's last version (keptFile), or a live item's kept version named by its tool(s) (versionFile). */
export type KeptTarget = { kind: 'kept'; of: PageKind; key: string; hash: string; name: string; tool?: HarnessId | readonly HarnessId[] };
/** A left-out tool's own copy of an item its Manage question names (managecard.ts, leftOutFile), read by main (toolchoice.ts joiningFile): its one copy, offered on a storedOnly place too. */
export type LeftOutTarget = { kind: 'left-out'; of: PartKind; key: string; name: string; tool: HarnessId };
/**
 * A Git repo row's copy (repopage.ts rowMark), by its key: the repo's own, read-only, at the full commit id the page shows (`at`;
 * gitrepo.ts repoItemFile), or this computer's base instructions (`at`: 'here', instructionBase). Only this computer's has a path.
 */
export type RepoTarget = { kind: 'repo'; key: string; name: string; at: string };
/** A looked-at source item before Add (sourcespage.ts, lookFile), read by main (sources.ts lookItemFile): no path footer. */
export type LookTarget = { kind: 'look'; token: string; of: PartKind; key: string; name: string };
/** A skill whose SKILL.md couldn't be parsed (overview.ts warning card, issueFile), read by main (skills.ts skillFoundFile). */
export type IssueTarget = { kind: 'issue'; key: string; name: string; tool: HarnessId; rootLabel: string; directory: string };
export type FileTarget = ItemRow | PluginRow | CatalogTarget | KeptTarget | LeftOutTarget | RepoTarget | LookTarget | IssueTarget;
const isCatalogHit = (target: FileTarget): target is CatalogTarget => target.kind === 'catalog';
const isKept = (target?: FileTarget): target is KeptTarget => target?.kind === 'kept';
const isLeftOut = (target?: FileTarget): target is LeftOutTarget => target?.kind === 'left-out';
const isRepo = (target?: FileTarget): target is RepoTarget => target?.kind === 'repo';
const isLook = (target?: FileTarget): target is LookTarget => target?.kind === 'look';
const isIssue = (target?: FileTarget): target is IssueTarget => target?.kind === 'issue';
/** A left-out copy of an agent or a server: one file, named as the read found it. */
const leftOutDefinition = (target?: FileTarget) => isLeftOut(target) && target.of !== 'skill';
/** A found item not yet in Central Knot (libraryrow.ts inLibrary): no copy is Central Knot's current version. */
const isFoundRow = (target: FileTarget) => !isCatalogHit(target) && !isKept(target) && !isLeftOut(target) && !isRepo(target) && !isLook(target) && !isIssue(target) && !isPluginRow(target) && !inLibrary(itemOf(target));
/** A kept agent's or server's version: one file, its definition, under a label as a row's definition is. */
const keptDefinition = (target?: FileTarget) => isKept(target) && target.of !== 'skills';
/** An ordinary agent's row (in Central Knot or found). A Find hit (CatalogTarget) has no file mark. */
const isAgentRow = (target?: FileTarget): target is ItemRow & { kind: 'agents' } => target?.kind === 'agents';
/** An ordinary MCP server's row (in Central Knot or found). */
const isServerRow = (target?: FileTarget): target is ItemRow & { kind: 'mcp' } => target?.kind === 'mcp' && !('marketName' in target);
/** A plugin's own agent or MCP server (PluginRow of kind 'agent' or 'mcp'): no skill folder, read through pluginItemTexts. */
const isPluginPart = (target?: FileTarget): target is PluginRow & { kind: 'agent' | 'mcp' } => !!target && 'marketName' in target && target.kind !== 'skill';
/** The tools whose settings file has a server's entry: one taken in (its copy's path) or not (LibraryFacts namedIn). */
const entryTools = (row: ItemRow) => [...Object.keys(row.paths ?? {}) as HarnessId[], ...row.namedIn ?? []];
/** A target's id: a row's (kind and key), a hit's, a kept version's kind, key and hash (its item's current version has the row's), a left-out copy's kind, key and tool, a repo row's key and commit. */
const fileTargetId = (target: FileTarget) => (isCatalogHit(target) ? target.hit.id
  : isKept(target) ? partId('kept', rowId(target.of, target.key), target.hash)
  : isLeftOut(target) ? partId('left-out', rowId(pageOfPart[target.of], target.key), target.tool)
  : isRepo(target) ? partId('repo', target.key, target.at)
  : isLook(target) ? partId('look', rowId(pageOfPart[target.of], target.key), target.token)
  : isIssue(target) ? partId('issue', target.tool, target.key) : idOf(target));
const fileTargetName = (target: FileTarget) => (isCatalogHit(target) ? target.hit.item!.name : isKept(target) || isLeftOut(target) || isRepo(target) || isLook(target) || isIssue(target) || isPluginRow(target) ? target.name : target.name ?? target.key);
/** An agent's or a server's current version as Central Knot holds it (storedOf): an agent's parts Read shows (readDefinition), a server's stored file. */
const DEFINITION = 'Central Knot’s definition';
/** Whether a library skill on a non-storedOnly place has a copy (its own, a link's or the shared one) that differs from its stored version. */
const liveDiffers = (t: FilePlace, target?: FileTarget): target is ItemRow => !t.storedOnly && target?.kind === 'skills' && !!inLibrary(itemOf(target))
  && (!!target.edited?.length || [...Object.values(target.hashes ?? {}), ...Object.values(target.folderHashes ?? {})].some(hash => !!hash && hash !== inLibrary(itemOf(target))!.hash));
/**
 * The version in Central Knot whose stored text a target's panel offers, by kind: a library skill's current version (alone
 * when every copy matches, or last after its differing copies: fileCopies; with the path of a tool's copy that holds it, where
 * one does: filePanel); an ordinary agent's definition, where no tool has a copy; an ordinary server's definition, after each
 * tool's entry; a kept version, alone. The stored text is shown where it is asked for or no copy is offered (setFile).
 */
const storedOf = (t: FilePlace, target?: FileTarget): { hash: string } | undefined => (isKept(target) ? target
  : target?.kind === 'skills' || (isAgentRow(target) && !fileCopies(t, target).length) || isServerRow(target) ? inLibrary(itemOf(target as ItemRow)) : undefined);
interface FileCopy { tool: HarnessId; rootLabel?: string; directory?: string; realDirectory?: string; hash?: string; version?: string; part?: string }
/**
 * Every copy a target holds in column order (tab's tool first), before skill/plugin deduplication; used by fileCopies
 * and pinned tool lookup (`includeMatching`: keep matching library skills for pinned own-copy reads).
 */
function rawCopies(t: FilePlace, target: FileTarget, includeMatching = false): FileCopy[] {
  if (isLeftOut(target)) return [{ tool: target.tool }];
  if (isIssue(target)) return [{ tool: target.tool, rootLabel: target.rootLabel, directory: target.directory }];
  if (t.storedOnly) return [];
  if (isAgentRow(target)) return (toolsFor(t, 'agents') as HarnessId[]).filter(tool => target.paths?.[tool]).map(tool => ({ tool }));
  if (isServerRow(target)) return (toolsFor(t, 'mcp') as HarnessId[]).filter(tool => entryTools(target).includes(tool)).map(tool => ({ tool }));
  if (target.kind !== 'skills' && target.kind !== 'skill' && !isPluginPart(target)) return [];
  if (!includeMatching && target.kind === 'skills' && inLibrary(itemOf(target)) && !liveDiffers(t, target)) return [];
  const hashes = target.kind === 'skills' ? target.folderHashes : undefined;
  return (toolsFor(t, isPluginPart(target) ? pageOfPart[target.kind] : 'skills') as HarnessId[]).flatMap<FileCopy>(tool => target.kind === 'skill'
    ? (target.copies[tool]?.path ? [{ tool, part: target.copies[tool]!.path, realDirectory: target.copies[tool]!.realDirectory, version: target.installs[tool]?.version }] : [])
    : isPluginPart(target) ? (target.copies[tool] ? [{ tool, version: target.installs[tool]?.version }] : [])
    : (state.home?.snapshots?.find(entry => entry.harness === tool)?.skills ?? [])
      .filter(entry => itemKey(entry.folder) === target.key)
      .map(entry => ({ tool, rootLabel: entry.rootLabel, directory: entry.directory, realDirectory: entry.realDirectory, hash: hashes?.[entry.realDirectory] ?? (target.kind === 'skills' ? target.hashes?.[tool] : undefined) })));
}
/**
 * The copies a target's panel offers, in column order (tab's tool first): an agent's in each tool with a file for it, a server's
 * in each tool with its entry, each read by itself (one shared hash doesn't
 * make two files the same bytes, including plugin servers); a found skill's, a plugin skill or agent's, or a library skill's differing copies (liveDiffers),
 * collapsed by real folder, or by hash (skill) / version (plugin); none of a matching library skill's, a kept version's or any
 * other target on a `storedOnly` place (its stored version instead: storedOf); a LeftOutTarget's one, its tool's, on any place.
 */
function fileCopies(t: FilePlace, target: FileTarget): FileCopy[] {
  if (target.kind === 'mcp') return rawCopies(t, target);
  const unique: FileCopy[] = [];
  for (const copy of rawCopies(t, target)) {
    // Plugin skills and agents at one version collapse to the first tool's, even if two tools hold different texts (a versioned plugin isn't hashed per file).
    if (!unique.some(kept => (!!kept.realDirectory && kept.realDirectory === copy.realDirectory)
      || (target.kind !== 'skills' ? !!kept.version && kept.version === copy.version : !!kept.hash && kept.hash === copy.hash))) unique.push(copy);
  }
  return unique;
}
/** Resolves a representative tool's copy before skill deduplication (preferring the tool's active path where several roots hold one key). */
const copyForTool = (t: FilePlace, target: FileTarget, pinTool: HarnessId): FileCopy | undefined => {
  const raw = rawCopies(t, target, true).filter(copy => copy.tool === pinTool);
  const dir = !isCatalogHit(target) && !isKept(target) && !isLeftOut(target) && !isRepo(target) && !isLook(target) && !isIssue(target) && !isPluginRow(target) ? target.paths?.[pinTool] : undefined;
  return (dir ? raw.find(copy => copy.directory === dir) : undefined) ?? raw[0];
};
/** Change token for a copy: its hash and real folder when hashed, else the home's readId so an unhashed or plugin copy reloads silently on every new view. */
const copyToken = (copy?: FileCopy) => (copy?.hash ? `${copy.hash}:${copy.realDirectory ?? ''}` : `read:${state.home?.readId ?? 0}`);
/** A repo row's token: its commit, which never changes; this computer's base instructions, the home's read, as an unhashed copy's. */
const repoToken = (target: RepoTarget) => (target.at === 'here' ? copyToken() : target.at);
/**
 * Whether a row has the file mark (fileButton; the reconcile in tableOf asks it too): a skill with a stored version or a copy,
 * a marketplace skill hit with its path, every agent, a server with an entry in a tool or in Central Knot, every repo row's copy.
 */
const hasFile = (t: FilePlace, target: FileTarget) => (isCatalogHit(target) ? target.hit.item?.kind === 'skill' && !!target.hit.item.path
  : isRepo(target) || isLook(target) || !!storedOf(t, target) || fileCopies(t, target).length > 0);
/**
 * A place's open file against the targets it shows now (`shown`), at each draw: its target, read again where its copy changed
 * (syncOpenFile); none, the file let go, where no target shown is it or it has no file any more.
 */
export function keepOpenFile(t: FilePlace, shown: readonly FileTarget[]): FileTarget | undefined {
  const open = t.view.openFile, target = open && shown.find(each => fileTargetId(each) === open.id && hasFile(t, each));
  if (target) syncOpenFile(t, target, open!);
  else t.view.openFile = undefined;
  return t.view.openFile ? target : undefined;
}
/** Reloads an open inline file panel when its stored version, found copy, agent's or server's copy, plugin copy, marketplace copy or repo row's token changes (or its chosen copy disappears; a pinned copy closes instead of falling back). */
function syncOpenFile(t: FilePlace, target: FileTarget, open: OpenFile) {
  if (open.pinned) {
    const matched = open.copy && rawCopies(t, target, true).find(copy => copy.tool === open.copy!.tool && copy.rootLabel === open.copy!.rootLabel);
    if (!matched) { t.view.openFile = undefined; return; }
    if (copyToken(matched) !== open.token) setFile(t, target, open.file, false, undefined, false, matched, { pinned: true, occurrenceId: open.occurrenceId });
    return;
  }
  const offered = storedOf(t, target), copies = fileCopies(t, target);
  const occ = open.occurrenceId !== undefined ? { occurrenceId: open.occurrenceId } : undefined;
  if (isRepo(target)) { if (repoToken(target) !== open.token) setFile(t, target, open.file, false, undefined, false, undefined, occ); return; }
  if (isLook(target)) { if (target.token !== open.token) setFile(t, target, open.file, false, undefined, false, undefined, occ); return; }
  // Its stored text shown (no copy chosen, or none left to show), or a marketplace hit's copy.
  if ((offered && !(open.copy && copies.length)) || isCatalogHit(target)) {
    if (open.copy || (offered ? offered.hash : copyToken()) !== open.token) setFile(t, target, open.file, false, undefined, false, offered && !open.copy ? null : undefined, occ);
    return;
  }
  const matched = open.copy && copies.find(copy => copy.tool === open.copy!.tool && copy.rootLabel === open.copy!.rootLabel);
  const nextCopy = matched ?? copies[0]!;
  if (!matched || copyToken(nextCopy) !== open.token) setFile(t, target, matched ? open.file : undefined, false, undefined, false, nextCopy, occ);
}
/** A tool's copy, as a file panel names it (its chooser; a server's or plugin part's one label). */
const copyName = (tool: HarnessId) => `${toolNames[tool]}’s copy`;
/** The last part of a path: an agent's file name in a tool. */
const fileName = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
/** What a file panel's read brings: a file's text (types.ts FileRead), or an agent's definition as the parts Read shows. */
type PanelRead = FileRead & { parts?: VersionPart[] };
/** An agent's current version as its panel shows it: each part Read shows (librarypages.ts version), under its word. */
const readDefinition = (key: string, hash: string): Promise<PanelRead | null> => libraryPages.agents.version(key, hash)
  .then(parts => (Array.isArray(parts) ? { files: [DEFINITION], parts: parts.filter(part => part.text) } : null));
/** A version Central Knot stores (a row's item's: storedOf; a kept one), by the item's kind and key and its hash: an agent's parts, a server's definition, a skill's file. */
const readStored = (of: PageKind, key: string, hash: string, file: string): Promise<PanelRead | null> => (of === 'agents' ? readDefinition(key, hash)
  : of === 'mcp' ? window.centralKnot.serverStored(key, hash) : window.centralKnot.skillVersionFile(key, hash, file));
/** A repo row's copy: the repo's at its commit (`file` '': the one it opens first), or this computer's base.md with its folder, none while missing (hash ''). */
const readRepo = (target: RepoTarget, file: string): Promise<PanelRead | null> => (target.at !== 'here' ? window.centralKnot.repoItemFile(target.at, target.key, file || undefined)
  : window.centralKnot.instructionBase().then(base => (base?.hash ? { files: [fileName(base.path)], text: base.text, directory: base.path.slice(0, -fileName(base.path).length - 1) } : null)));
const keptWho = (tool: HarnessId | readonly HarnessId[]) => (typeof tool === 'string' ? toolName(tool) : andList(tool.map(toolName)));
/**
 * Which version of Central Knot's text a panel shows, and what it says where its read brings nothing (`nothing`: it came back
 * empty): a live item's kept version named by its tool(s) (`<Tool>’s version · kept`, or just `<Tool>’s version` where nothing
 * was read); a deleted item's last version kept (or, where its read brought nothing, only that it is out of Central Knot); on a `storedOnly`
 * place, Central Knot's version alone; for a plugin's part (skill, agent or server), the plugin and its version when one is shown;
 * for a found item not yet in Central Knot, the tool's copy (`shown`: e.g. `Claude Code’s copy`) with nothing about a version;
 * for a repo row, the repo's copy and its commit, or this computer's copy; elsewhere, the item's current version. Said by a page's panel's header (`now`: each part
 * before one of the header's dots, the first after `glyph`, the bin History's delete rows have; `file`: whether it names the file
 * shown), a page's mark's hover (`open`), the text's accessible name, a table's panel's too (`owner`), and the panel where the
 * read brings nothing (`unread`, a tool's copy's too). A kept version's read brings nothing where it was let go (skillstore.ts
 * pruneDeleted, at History's days), and also where its file is there but can't be read: the read doesn't say which.
 */
const versionWords = (t: FilePlace, target: FileTarget, nothing = false, { version, shown, pinned }: { version?: string; shown?: string; pinned?: boolean } = {}): { now: string[]; glyph?: IconName; file: boolean; open: string; owner: string; unread: string } => {
  if (isKept(target) && target.tool) {
    const who = `${keptWho(target.tool)}’s version`;
    return { now: nothing ? [who] : [who, 'kept'], file: !nothing, open: `Read ${who}`, owner: who, unread: 'Central Knot no longer keeps this version.' };
  }
  if (isKept(target)) return { now: nothing ? ['out of Central Knot'] : ['out of Central Knot', 'last version kept'], glyph: 'trash-2', file: !nothing, open: 'Open the last version kept', owner: 'Central Knot’s last version kept', unread: 'Central Knot no longer keeps this version.' };
  if (isLeftOut(target) || isIssue(target)) return { now: [copyName(target.tool)], file: true, open: `Open ${copyName(target.tool)}`, owner: copyName(target.tool), unread: 'Its file couldn’t be read.' };
  if (isRepo(target)) return target.at === 'here' ? { now: ['this computer’s copy'], file: true, open: 'Open this computer’s copy', owner: 'This computer’s copy', unread: 'Its file couldn’t be read.' }
    : { now: ['the repo’s copy', target.at.slice(0, 7)], file: true, open: 'Open the repo’s copy', owner: 'The repo’s copy', unread: 'Its file couldn’t be read from the repo.' };
  if (isLook(target)) return { now: ['the source’s version, not in Central Knot yet'], file: true, open: 'Open the source’s version', owner: 'The source’s version', unread: 'Its file couldn’t be read from the source.' };
  if (t.storedOnly) return { now: ['Central Knot’s version'], file: true, open: 'Open Central Knot’s version', owner: 'Central Knot’s version', unread: 'Its file couldn’t be read.' };
  if (!isCatalogHit(target) && isPluginRow(target)) return { now: [version ? `${target.plugin} ${version}` : target.plugin], file: true, open: `Open ${target.plugin}’s copy`, owner: `${target.plugin}’s copy`, unread: 'Its file couldn’t be read.' };
  if (isFoundRow(target)) {
    const copies = !shown ? fileCopies(t, target) : [], named = shown ?? (copies.length === 1 ? copyName(copies[0]!.tool) : undefined);
    return { now: named ? [named] : [], file: true, open: named ? `Open ${named}` : 'Open copies', owner: named ?? 'Tool’s copy', unread: 'Its file couldn’t be read.' };
  }
  if (pinned && shown) return { now: [shown], file: true, open: `Open ${shown}`, owner: shown, unread: 'Its file couldn’t be read.' };
  return { now: ['current version'], file: true, open: 'Open the current version', owner: 'Central Knot’s current version', unread: 'Its file couldn’t be read.' };
};
/**
 * Opens a file (`asked`; a skill's SKILL.md when none) of a stored, found, installed plugin or marketplace skill, an agent's file
 * in the chosen tool (or its definition), a server's entry in the chosen tool (its definition where `asked` is DEFINITION, or
 * no tool has an entry), or a kept version's, or closes the file, refocusing its mark when asked. An agent has one file, its
 * holder's (or its definition), so `asked` is not read for it; nor for a kept agent or server (its definition).
 * The place is told as a file opens (FilePlace opening: a table closes the row's copy question unless opened at a card's occurrence) and
 * once one newly opened is read (FilePlace reveal). `pin` may set `pinned: true` to lock to one tool's copy with no fallback,
 * or pass `occurrenceId` alone to scope an unpinned open file to one occurrence (such as a notice) while keeping its copy chooser.
 */
export function setFile(t: FilePlace, target?: FileTarget, asked?: string, refocus = false, event?: Event, draw = true, copy?: FileCopy | null, pin?: { pinned?: true; occurrenceId?: string }) {
  event?.stopPropagation();
  const prev = t.view.openFile;
  const id = target && fileTargetId(target);
  const offered = storedOf(t, target);
  const catalog = target && isCatalogHit(target) ? target.hit.item : undefined;
  // A copy is shown (the one chosen, else the first offered) unless the stored text is asked for (`copy === null` or `asked === DEFINITION`) or none is offered; a pinned mark never falls back.
  const chosen = target && !catalog && copy !== null && !(offered && asked === DEFINITION) ? (copy ?? (pin?.pinned ? undefined : fileCopies(t, target)[0])) : undefined;
  const stored = chosen || pin?.pinned ? undefined : offered;
  // An agent has one file, named as the chosen tool has it; a server or plugin part, its copy in the chosen tool; a skill opens SKILL.md first.
  const first = isAgentRow(target) ? (chosen ? fileName(target.paths![chosen.tool]!) : DEFINITION)
    : isServerRow(target) ? (chosen ? copyName(chosen.tool) : DEFINITION)
    : isPluginPart(target) ? (chosen ? copyName(chosen.tool) : '')
    : keptDefinition(target) ? DEFINITION : leftOutDefinition(target) || isRepo(target) || (isLook(target) && target.of !== 'skill') ? '' : 'SKILL.md';
  const file = isAgentRow(target) || isServerRow(target) || isPluginPart(target) || keptDefinition(target) || leftOutDefinition(target) || (isLook(target) && target.of === 'mcp') ? first : asked && asked !== DEFINITION ? asked : first;
  const sameHolder = !!prev && prev.id === id && prev.copy?.tool === chosen?.tool && prev.copy?.rootLabel === chosen?.rootLabel;
  const sameFile = sameHolder && prev.file === file;
  const next: OpenFile | undefined = id && (stored || catalog || chosen || isRepo(target) || isLook(target))
    ? { id, token: stored ? stored.hash : isRepo(target) ? repoToken(target) : isLook(target) ? target.token : copyToken(chosen), file,
      ...(chosen ? { copy: { tool: chosen.tool, ...(chosen.rootLabel !== undefined ? { rootLabel: chosen.rootLabel } : {}) } } : {}),
      ...(pin?.pinned ? { pinned: true } : {}),
      ...(pin?.occurrenceId !== undefined ? { occurrenceId: pin.occurrenceId } : {}),
      directory: sameHolder ? prev.directory : undefined,
      files: sameHolder ? prev.files : undefined, loaded: sameFile ? prev.loaded : undefined }
    : undefined;
  if (next) t.opening?.(next.id, next.occurrenceId);
  t.view.openFile = next;
  if (draw) rerender();
  if (next && draw && (prev?.id !== next.id || prev?.occurrenceId !== next.occurrenceId)) t.opened?.(next.id, next.occurrenceId);
  if (!next && refocus && prev) document.getElementById(t.markOf?.(prev.id) ?? markId(prev.id, prev.occurrenceId))?.focus();
  if (!next) return;
  const load: Promise<PanelRead | null> = isRepo(target) ? readRepo(target, file)
    : isLook(target) ? (state.home ? window.centralKnot.lookItemFile(state.home.home, target.token, target.of, target.key, file || undefined) : Promise.resolve(null))
    : isKept(target) ? readStored(target.of, target.key, target.hash, file)
    : stored ? readStored((target as ItemRow).kind, (target as ItemRow).key, stored.hash, file)
    : isCatalogHit(target!) ? window.centralKnot.skillPluginFile({ marketName: catalog!.marketName, plugin: catalog!.plugin, part: catalog!.path!, from: 'marketplace', source: catalog!.source }, file)
    : isLeftOut(target) ? window.centralKnot.joiningFile(target.tool, state.home!.home, target.of, target.key, leftOutDefinition(target) ? undefined : file)
    : isPluginPart(target) ? window.centralKnot.pluginItemTexts(target.plugin, target.marketName, target.kind, target.name)
      .then(texts => { const hit = texts.find(each => each.tool === chosen!.tool); return hit ? { files: [file], text: hit.text } : null; })
    : !isIssue(target) && isPluginRow(target!) ? window.centralKnot.skillPluginFile({ marketName: target.marketName, plugin: target.plugin, part: chosen!.part!, from: chosen!.tool }, file)
    : isAgentRow(target) ? window.centralKnot.agentFile(state.home!.home, target.key, chosen!.tool)
    : isServerRow(target) ? window.centralKnot.serverEntry(state.home!.home, target.key, chosen!.tool)
    : window.centralKnot.skillFoundFile(target!.key, chosen!.tool, chosen!.rootLabel, file);
  void load.catch(() => null).then(found => {
    if (t.view.openFile !== next) return;
    // A tab whose file went opens the first file, but on a left-out copy it says so: the question names that tool's copy.
    if (!found && file !== first && !isLeftOut(target)) return setFile(t, target, first, false, undefined, true, chosen, pin);
    const loaded = found ? { text: found.text, blocks: found.blocks, note: found.note, parts: found.parts, holder: found.holder } : null;
    const unchanged = sameFile && JSON.stringify(next.loaded) === JSON.stringify(loaded)
      && (!found || (JSON.stringify(next.files) === JSON.stringify(found.files) && next.directory === found.directory));
    next.loaded = loaded;
    next.directory = found?.directory;
    if (found) next.files = found.files;
    // An agent's footer names the file this read found: the row may still hold its last spelling (a rename in capitals); a left-out copy's agent or server has only that.
    if ((isAgentRow(target) || leftOutDefinition(target)) && found?.directory) next.file = found.files[0]!;
    // A repo row's or look item's first read names the file it opened (first in `files`).
    if ((isRepo(target) || isLook(target)) && !file && found) next.file = found.files[0] ?? '';
    if (draw && (prev?.id !== next.id || prev?.occurrenceId !== next.occurrenceId)) t.reveal?.(next.id, next.occurrenceId);
    if (!unchanged) rerender();
  });
}
/** A file mark: its id, its hover, whether its file is open, what a press does (a table's: fileButton; a page's: itemFile). */
const markButton = (target: FileTarget, id: string, title: string, open: boolean, onclick: (event: Event) => void, namedCopy = false, fullLabel?: string) => h('button.row-file-btn',
  { type: 'button', id, title, 'aria-label': fullLabel ?? ((isKept(target) && target.tool) || namedCopy ? `${title} of ${fileTargetName(target)}` : `Open file: ${fileTargetName(target)}`), 'aria-pressed': String(open), onclick }, icon('file-text', 14));
/** Open file mark right after a row's name, an occurrence (e.g. a header notice), or pinned to one tool's copy on a copy-question card or own-copy line. */
export function fileButton(t: FilePlace, target: FileTarget, occurrenceId?: string, pinTool?: HarnessId) {
  const copy = pinTool ? copyForTool(t, target, pinTool) : undefined;
  if (pinTool ? !copy : !hasFile(t, target)) return null;
  const id = fileTargetId(target), open = t.view.openFile?.id === id && t.view.openFile.occurrenceId === occurrenceId;
  const ownTitle = pinTool && occurrenceId?.startsWith('own-') ? `Open ${toolNames[pinTool]}’s own copy of ${fileTargetName(target)}` : undefined;
  const title = ownTitle ?? (pinTool ? versionWords(t, target, false, { shown: copyName(pinTool), pinned: true }).open : 'Open file');
  const pin = pinTool ? { pinned: true as const, occurrenceId } : occurrenceId !== undefined ? { occurrenceId } : undefined;
  return markButton(target, markId(id, occurrenceId), title, open, event => setFile(t, open ? undefined : target, undefined, false, event, true, copy, pin), !!pinTool, ownTitle);
}
/**
 * A sentence naming items (libraryrow.ts takenInParts) with each name's mark after it (`markAt` its index), the name's last word,
 * its mark and the punctuation after it kept in one unbroken `look` (Settings' added line, a notice in the notices card), so
 * wrapping leaves none alone; the words before it wrap as the sentence does, so a long name never pushes its mark out of sight.
 */
export function namesMarked(parts: readonly SentencePart[], markAt: (index: number) => HTMLElement | null | undefined, look: string): Child[] {
  const LEADING_PUNCT = /^[,.;:]/, BASELINE_PUNCT = /^[,.;]/;
  return parts.flatMap<Child>((part, at) => {
    if (typeof part !== 'string') {
      const next = parts[at + 1], punct = typeof next === 'string' && LEADING_PUNCT.test(next) ? next[0] : '';
      const mark = markAt(part.index), cut = part.name.lastIndexOf(' ') + 1;
      return mark ? [part.name.slice(0, cut) || null, h(`${look}${BASELINE_PUNCT.test(punct) ? '.mark-with-punct' : ''}`, {}, part.name.slice(cut), mark, punct)] : `${part.name}${punct}`;
    }
    const prev = parts[at - 1];
    return prev && typeof prev !== 'string' && LEADING_PUNCT.test(part) ? part.slice(1) : part;
  });
}
/**
 * A skill's, an agent's or a server's open file: wrapping tabs (an agent's and a server's one: a label), copy chooser where copies
 * differ (suppressed when pinned to one card's tool), close mark, fileBlocks
 * body and path footer (a server's entry: its settings file), the item's name first where the place asks (FilePlace named) or when pinned.
 * Under its closed row alone; `back` is the "‹ Back to details" over it in its open row's details' place, under the row or in
 * the dock (openedPart). `bare`: no band of its own (the dock's, the Overview's, a copy question's). `showName`: show the item's
 * name beside its files in a row panel's head (standalone or inline under "‹ Back to details", without changing `t.named` rules).
 */
export function filePanel(t: FilePlace, target: FileTarget, open: OpenFile, bare = false, back?: HTMLElement, showName = false, compare?: HTMLElement[]) {
  const id = fileTargetId(target), name = fileTargetName(target);
  const offered = storedOf(t, target), stored = !!offered && !open.copy && !open.pinned;
  const copies = fileCopies(t, target);
  const raw = open.pinned ? rawCopies(t, target, true) : copies;
  const activeAt = open.copy ? raw.findIndex(copy => copy.tool === open.copy!.tool && copy.rootLabel === open.copy!.rootLabel) : -1;
  const active = stored ? undefined : raw[activeAt >= 0 ? activeAt : 0];
  const copyLabel = (entry: FileCopy) => (entry.version ? `${copyName(entry.tool)} · ${entry.version}`
    : entry.rootLabel && raw.filter(other => other.tool === entry.tool).length > 1 ? `${copyName(entry.tool)} (${entry.rootLabel})` : copyName(entry.tool));
  const words = versionWords(t, target, open.loaded === null, { version: copies.length > 1 ? undefined : active?.version, shown: active && copyLabel(active), pinned: open.pinned });
  const tabs = open.files ?? [open.file];
  // A stored skill's version shows the path of a tool's copy that holds it unless the place is storedOnly; an agent's or a
  // server's definition has none; an agent's file and a server's settings file are the ones its read found (setFile).
  const storedPath = (row: ItemRow) => row.paths?.[toolsFor(t, 'skills').find(each => row.hashes?.[each] === open.token && row.paths?.[each]) ?? ''];
  const dir = isLook(target) ? undefined : !stored ? active?.directory ?? open.directory : !t.storedOnly && target.kind === 'skills' ? storedPath(target as ItemRow) : undefined;
  const leaf = isServerRow(target) ? open.files?.[0] ?? '' : open.file;
  const full = dir && (dir.includes('\\') ? `${dir}\\${leaf.replaceAll('/', '\\')}` : `${dir}/${leaf}`);
  const missing = open.loaded === undefined ? 'Reading…' : words.unread;
  const note = open.loaded ? open.loaded.note : missing;
  const comparing = !!compare?.length && open.file === 'SKILL.md';
  // The stored text is the last choice where copies are offered too (Central Knot's version for skills, Central Knot's definition for servers).
  const choices = [...copies.map(copyLabel), ...(offered && copies.length ? [target.kind === 'skills' ? 'Central Knot’s version' : DEFINITION] : [])], shownAt = stored ? copies.length : copies.indexOf(active!);
  const occ = open.pinned ? { pinned: true as const, occurrenceId: open.occurrenceId } : open.occurrenceId !== undefined ? { occurrenceId: open.occurrenceId } : undefined;
  const chooseCopy = (event: Event) => {
    const picked = copies[Number((event.target as HTMLSelectElement).value)];
    setFile(t, target, undefined, false, undefined, true, picked ?? null, occ);
  };
  const chooser = !open.pinned && choices.length > 1 ? h('span.select.file-copy-select', {},
    h('select', { id: partId('file-holder', id), 'aria-label': target.kind === 'mcp' ? 'Entry to show' : 'Copy to show', title: choices[shownAt], onchange: chooseCopy },
      choices.map((label, index) => h('option', { value: String(index), selected: index === shownAt }, label))),
    icon('chevrons-up-down', 14)) : null;
  const tab = (file: string) => h(`button.file-tab${file === open.file ? '.is-active' : ''}`, { type: 'button', role: 'tab',
    'aria-selected': String(file === open.file), onclick: () => { if (file !== open.file) setFile(t, target, file, false, undefined, true, stored ? null : active, occ); } }, file);
  // In its details' place or Files view the file has no × of its own: Back to details, its icon and Escape close it, the dock's × the dock.
  const close = back || t.embedded ? null : closeButton(() => setFile(t, undefined, undefined, true),
    { id: partId('file-close', id), label: `Close file for ${name}`, title: 'Close', look: '.file-open-close' });
  const blockId = partId('file-text', id, ...(active ? [String(Math.max(0, activeAt))] : []), String(Math.max(0, tabs.indexOf(open.file))));
  const owner = () => (active ? copyLabel(active) : isCatalogHit(target) ? `${target.hit.item!.marketName}’s copy` : words.owner);
  const headNamesOwner = !!open.pinned && !!active && words.now.includes(copyLabel(active));
  // A Codex entry's blocks, each apart: between two, a separator named for the lines between them, its words drawn by CSS from
  // that name, so no selection or copy of the blocks holds them.
  const body = comparing ? compare
    : note ? [h('p.file-open-state', {}, note)]
    : open.loaded?.parts ? fileBlocks(blockId, `${name} ${open.file}`, open.loaded.parts, holders => andList(holders.map(part => part.name)), { named: true })
    : open.loaded?.blocks ? open.loaded.blocks.flatMap((text, index) => [index ? h('div.file-open-gap', { role: 'separator', 'aria-label': 'Other lines in the file' }) : null,
      ...fileBlocks(`${blockId}-${index}`, `${name} ${open.file}`, [{ text }], owner)])
    : fileBlocks(blockId, `${name} ${open.file}`, [{ text: open.loaded!.text ?? '' }], owner, { named: !!active && liveDiffers(t, target) && !headNamesOwner });
  // A server's path is copied by a button in words: beside its JSON a bare copy icon would read as copying the entry.
  const copy = full && reloadButton(isServerRow(target) ? { chip: 'Copy path', command: full, title: full } : { command: full, title: 'Copy path' }, partId('file-copy', id));
  // Where the stored text is shown, a table's foot says so; a page's header has said which version it is, and it has no foot.
  const foot = comparing ? [] : full ? [pathText(shownPath(full), full), h('span.file-open-foot-actions', {}, showInFolder(full), copy)]
    : stored && !t.named ? [h('span.file-open-stored', {}, 'Stored in Central Knot')] : [];
  // An agent's or a server's panel shows one file, or its definition: its name is a label, with nothing to press. A server's
  // entry says where in the file it is, left of its chooser, or of its label after a dot (its chooser or pinned head names it).
  const lookLabel = isLook(target) && (target.of === 'mcp' || (target.of === 'agent' && tabs.length < 2));
  const label = open.file ? h(`span.file-open-name${stored || isPluginPart(target) || (isLook(target) && target.of === 'mcp') ? '.file-open-definition' : ''}`, {}, open.file) : null;
  const where = open.loaded?.holder ? h('span.file-open-where', {}, `In ${open.loaded.holder}`) : null;
  const lead = isServerRow(target) ? (open.pinned || chooser || (t.named && words.now.includes(open.file)) ? (where ? h('span.file-open-lead', {}, where) : null)
    : where || label ? h('span.file-open-lead', {}, where, where ? h('span.meta-dot', { 'aria-hidden': 'true' }, '·') : null, label) : null) : null;
  // On a table with a chooser, an empty span holds column 1 of .file-open-head's two-column grid so the controls stay right.
  const shows = isAgentRow(target) || keptDefinition(target) || leftOutDefinition(target) || lookLabel || (isRepo(target) && tabs.length < 2) ? label
    : isPluginPart(target) ? (chooser ? null : label)
    : isServerRow(target) ? lead
    : h('span.file-open-tabs', { role: 'tablist', 'aria-label': `Files in ${name}` }, tabs.map(tab));
  const headLead = t.named || open.pinned
    ? h('span.file-open-named', {}, h('strong.file-open-item', {}, name),
      ...words.now.map((part, index) => h('span.file-open-now', {}, index || !words.glyph ? null : icon(words.glyph, 12), part)), words.file ? shows : null)
    : showName ? h('span.file-open-named', {}, h('strong.file-open-item', {}, name), shows)
    : shows ?? h('span', {});
  return h(`div.details.details-file-only${bare ? '.details-bare' : ''}`, { role: 'region', 'aria-label': `File for ${name}` }, back ?? null, h(`div.file-open-box${t.embedded ? '.file-open-embedded' : ''}`, {},
    h('div.file-open-head', {}, headLead,
      h('span.file-open-controls', {}, chooser, close)),
    // A table panel keeps its foot's room while its read is out (Reading…), then drops it if the read leaves nothing to say.
    ...body, foot.length || (!t.named && !comparing && open.loaded === undefined) ? h('div.file-open-foot', {}, ...foot) : null));
}

const filesPlace: FilePlace = { view: {}, embedded: true };
let filesHome: string | undefined;
/** Embedded inline file panel for the Library's Files view (pages.ts): tabs, path and Show in folder with no close button, keeping differing SKILL.md comparison. */
export function filesPanel(skill: ItemRow, compare?: HTMLElement[]): HTMLElement | null {
  if (filesHome !== state.home?.home) { filesHome = state.home?.home; filesPlace.view.openFile = undefined; }
  if (!hasFile(filesPlace, skill)) return null;
  if (filesPlace.view.openFile?.id !== fileTargetId(skill)) setFile(filesPlace, skill, undefined, false, undefined, false);
  else syncOpenFile(filesPlace, skill, filesPlace.view.openFile);
  return filesPlace.view.openFile ? filePanel(filesPlace, skill, filesPlace.view.openFile, true, undefined, false, compare) : null;
}

// ---------- A page that names items (the header's three calls) ----------

/** What a page's scroll box differs by when sizing an open file box (settleFileBox): its scroll container, sticky height above it, and bottom padding. */
export interface BoxRoom { scroller: HTMLElement; sticky?: number; padding?: number }
/**
 * A page as a file panel's place (pagePlace): its page; the name its open file was opened at (`occurrenceId`); the home and
 * visit that file belongs to (`on`: thisVisit); whether its names open a found copy's or a plugin's row too (`foundAndPlugins`);
 * the marks drawn since it last placed its panel (`drawn`: itemFile, placePanel).
 */
export interface PagePlace extends FilePlace { page: Page; panelId: string; occurrenceId?: string; on?: string; foundAndPlugins?: boolean; drawn?: Set<string> }
/** A name's mark (itemFile): the name's occurrence, the row its file is read from, the mark. */
export interface FileMark { occurrenceId?: string; target: FileTarget; mark: HTMLElement }
/** A mark's id on a page: the item's own (`file-<row id>`, as a table's), then the name's occurrence where there is one. */
const markId = (id: string, occurrenceId?: string) => partId('file', id, ...(occurrenceId === undefined ? [] : [occurrenceId]));
const boxRooms = new Map<string, (box: HTMLElement) => BoxRoom | undefined>();

/**
 * A page's place, its Escape heard on the window: after every listener on the document (a confirmation's on Settings, Profiles
 * and History, History's Manage question and the Git repo's Disconnect question first; on Harnesses and Overview, managecard.ts
 * leaves Escape to this panel while it is open).
 */
export function pagePlace(page: Page, options: Pick<PagePlace, 'foundAndPlugins' | 'storedOnly'> & { panelId?: string; boxRoom?: (box: HTMLElement) => BoxRoom | undefined } = {}): PagePlace {
  const { boxRoom, panelId: customPanelId, ...placeOptions } = options;
  const id = customPanelId ?? `file-panel-${page}`;
  if (boxRoom) boxRooms.set(id, boxRoom);
  const place: PagePlace = { page, panelId: id, ...placeOptions, view: {}, named: true, markOf: targetId => markId(targetId, place.occurrenceId),
    reveal: () => requestAnimationFrame(() => {
      // A direct child of .bands sits outside .scroll at the top of .page; scrollIntoView could only shift body (overflow: hidden) if a tall band overflows.
      const el = document.getElementById(id);
      if (!el || el.parentElement?.classList.contains('bands')) return;
      el.scrollIntoView({ block: 'nearest' });
      const compare = el.closest<HTMLElement>('.pf-found-compare'), room = compare && boxRooms.get(id)?.(el.querySelector<HTMLElement>('.file-open-box') ?? el);
      if (compare && room) {
        const over = room.scroller.getBoundingClientRect().top + (room.sticky ?? 0) - compare.getBoundingClientRect().top;
        if (over > 0) room.scroller.scrollTop = Math.max(0, room.scroller.scrollTop - over);
      }
    }) };
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && state.page === page && place.view.openFile) setFile(place, undefined, undefined, true);
  });
  return place;
}
/** A page's place holds its file for the home and the visit it was opened on (app.ts state.visit): on another, none is open. */
function thisVisit(place: PagePlace) {
  const on = `${state.home?.home} ${state.visit}`;
  if (place.on !== on) Object.assign(place, { on, view: {}, occurrenceId: undefined, drawn: undefined });
}
/** The mark at a name of an item Central Knot holds (found and plugin rows too where the place or caller asks for them), at its occurrence; `pinTool` pins that tool's copy. */
export function itemFile(place: PagePlace, kind: PageKind, key: string, occurrenceId?: string, found = false, pinTool?: HarnessId): FileMark | undefined {
  thisVisit(place);
  const target = inLibrary(state.home?.[kind].library[key]) || place.foundAndPlugins || found ? rowOf(kind, key) : undefined;
  return target && nameMark(place, target, occurrenceId, pinTool);
}
/** An exact plugin row, including a folded subset whose other tool copies share its key on a standalone row. */
export function pluginEntryFile(place: PagePlace, row: PluginRow, occurrenceId: string) {
  thisVisit(place);
  return nameMark(place, row, occurrenceId);
}
/** The mark at a name of an item Central Knot deleted, at its occurrence: the last version its tombstone keeps (KeptTarget). */
export function keptFile(place: PagePlace, kind: PageKind, key: string, occurrenceId?: string): FileMark | undefined {
  thisVisit(place);
  const item = state.home?.[kind].library[key];
  return item?.deleted ? nameMark(place, { kind: 'kept', of: kind, key, hash: item.hash, name: item.name }, occurrenceId) : undefined;
}
/** The mark for a kept version of a live item (historypage.ts), at its occurrence: read by hash with its tool's name (KeptTarget). */
export function versionFile(place: PagePlace, kind: PageKind, key: string, hash: string, tool: HarnessId | readonly HarnessId[], occurrenceId?: string): FileMark | undefined {
  thisVisit(place);
  const item = state.home?.[kind].library[key];
  return item && !item.deleted ? nameMark(place, { kind: 'kept', of: kind, key, hash, name: item.name, tool }, occurrenceId) : undefined;
}
/** The mark at a left-out tool's own copy of an item its Manage question names (managecard.ts): LeftOutTarget. */
export function leftOutFile(place: PagePlace, of: PartKind, key: string, name: string, tool: HarnessId, occurrenceId?: string): FileMark | undefined {
  thisVisit(place);
  return nameMark(place, { kind: 'left-out', of, key, name, tool }, occurrenceId);
}
/** The mark at a Git repo row (repopage.ts rowMark), at its side: the repo's copy at commit `at`, or this computer's base instructions ('here'): RepoTarget. */
export function repoFile(place: PagePlace, key: string, name: string, at: string, occurrenceId?: string): FileMark | undefined {
  thisVisit(place);
  return nameMark(place, { kind: 'repo', key, name, at }, occurrenceId);
}
/** The mark at a looked-at source item before Add (sourcespage.ts nameRow): LookTarget. */
export function lookFile(place: PagePlace, token: string, of: PartKind, key: string, name: string, occurrenceId?: string): FileMark | undefined {
  thisVisit(place);
  return nameMark(place, { kind: 'look', token, of, key, name }, occurrenceId);
}
/** The mark for a skill whose SKILL.md couldn't be parsed (overview.ts warning card): IssueTarget. */
export const issueFile = (place: PagePlace, tool: HarnessId, folder: string, rootLabel: string, directory: string, occurrenceId?: string): FileMark | undefined =>
  (thisVisit(place), nameMark(place, { kind: 'issue', key: itemKey(folder), name: folder, tool, rootLabel, directory }, occurrenceId));
/** The file marks for a result band naming one to four items (matrix.ts outcomeBand): each item's current version, or last kept if deleted. */
export function bandMark(place: PagePlace, shown = true): Map<string, FileMark> {
  const marks = new Map<string, FileMark>();
  const outcome = shown ? state.outcome : undefined;
  const listed = outcome ? (outcome.items ?? (outcome.item ? [outcome.item] : [])) : [];
  if (!outcome || outcome.page !== place.page || saidInStatusBar(outcome) || !outcome.rows?.length || outcome.rows.length > 4 || listed.length !== outcome.rows.length) return marks;
  const byName = new Map(listed.map((name, at) => [name, outcome.rows![at]!]));
  for (const { name } of bandNames(outcome)) {
    const row = !marks.has(name) ? byName.get(name) : undefined;
    const mark = row && (itemFile(place, row.kind, row.key, 'band') ?? keptFile(place, row.kind, row.key, 'band'));
    if (mark) marks.set(name, mark);
  }
  return marks;
}
/** A target's mark at a name (itemFile, keptFile, versionFile), once a draw; pressed, its file opens there (`pinTool` pins that tool's copy). */
function nameMark(place: PagePlace, target: FileTarget, occurrenceId?: string, pinTool?: HarnessId): FileMark | undefined {
  const copy = pinTool ? copyForTool(place, target, pinTool) : undefined;
  if (pinTool ? !copy : !hasFile(place, target)) return undefined;
  const id = fileTargetId(target), drawn = (place.drawn ??= new Set()), open = place.view.openFile?.id === id && place.occurrenceId === occurrenceId;
  // A second name with the same mark in one draw (an entry stored twice, two most used found as one row) has none.
  if (drawn.has(markId(id, occurrenceId))) return undefined;
  drawn.add(markId(id, occurrenceId));
  // Pressed at another name of the open item, its file moves there and is brought into view.
  const moves = !open && place.view.openFile?.id === id;
  const pin = pinTool ? { pinned: true as const, occurrenceId } : undefined;
  const title = versionWords(place, target, false, pinTool ? { shown: copyName(pinTool) } : undefined).open;
  const onclick = (event: Event) => { place.occurrenceId = occurrenceId; setFile(place, open ? undefined : target, undefined, false, event, true, copy, pin); if (moves) place.reveal?.(id, occurrenceId); };
  return { occurrenceId, target, mark: markButton(target, markId(id, occurrenceId), title, open, onclick, !!pinTool || !!place.storedOnly) };
}
/** The open file against the marks drawn now (`shown`): the very mark it was opened at, with its panel; else none, the file let go. */
export function placePanel(place: PagePlace, shown: readonly (FileMark | undefined)[]): { mark: FileMark; panel: HTMLElement } | undefined {
  thisVisit(place);
  place.drawn = undefined;
  const here = shown.filter((mark): mark is FileMark => !!mark && mark.occurrenceId === place.occurrenceId), target = keepOpenFile(place, here.map(mark => mark.target));
  const mark = here.find(each => each.target === target);
  if (!mark) return undefined;
  const panel = filePanel(place, mark.target, place.view.openFile!, true);
  panel.setAttribute('id', place.panelId);
  return { mark, panel };
}
/**
 * Room for a panel drawn in `.bands` above a page's scroll: measures against `.page`, keeping the list in sight (at least
 * three History rows at 860×560 when the band is short) while leaving at least 120 px for the panel itself.
 * 232 px holds ~3 rows on History at 860×560; 0.48 keeps roughly half of taller windows for the list; 120 px is the box floor.
 */
function bandBoxRoom(box: HTMLElement): BoxRoom | undefined {
  const panel = box.parentElement;
  const page = panel?.parentElement?.classList.contains('bands') ? panel.parentElement.closest<HTMLElement>('.page') : null;
  if (!page || !panel) return undefined;
  const style = getComputedStyle(panel);
  const after = (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  const sides = page.getBoundingClientRect();
  const avail = sides.bottom - box.getBoundingClientRect().top - after;
  const reserve = Math.min(Math.max(232, Math.round(sides.height * 0.48)), Math.max(0, avail - 120));
  return { scroller: page, padding: reserve + after };
}
/**
 * Sizes the open file's box to what its scroll container (the list, the dock, a page) leaves under it, at most what is left once
 * its row (a table's, just before it; a page's, .file-anchored; elsewhere, the top of what scrolls) is at the container's top,
 * never under eight lines of its last block's text (an agent's definition: its prompt; a custom BoxRoom or bandBoxRoom can cap
 * below that), and one with no text (a sentence: Reading…, a version no longer kept, a file that couldn't be read) never under
 * its own height. It is measured before the page puts its scroll back (renderer.ts renderWindow), so where it is then may not be
 * where it is drawn. A place's reveal (FilePlace) brings it into view.
 */
let lastFileBox: { key: string; height: number; width: number } | undefined;
export function settleFileBox(): void {
  const box = document.querySelector<HTMLElement>('.file-open-box');
  if (!box || box.classList?.contains('file-open-embedded')) { lastFileBox = undefined; return; }
  const custom = (box.parentElement?.id ? boxRooms.get(box.parentElement.id)?.(box) : undefined) ?? bandBoxRoom(box);
  const scroller = custom?.scroller ?? box.closest<HTMLElement>('#notices-card, .scroll, .page');
  if (!scroller) return;
  const inNotices = !custom && scroller.id === 'notices-card';
  const band = !custom && !box.closest('.scroll') ? box.closest<HTMLElement>('.band-walk') : null;
  const sides = scroller.getBoundingClientRect(), before = box.parentElement?.previousElementSibling;
  const row = before?.matches('.ov-row') ? before : box.closest?.('.pf-found-compare') ?? scroller.querySelector('.file-anchored');
  const sticky = custom?.sticky ?? (inNotices ? (scroller.querySelector<HTMLElement>('.notices-head')?.offsetHeight ?? 0) + 8 : 0);
  // A page's panel leaves its scroll margin under it (style.css: a row's height); inside the walkthrough band, also leave its
  // bottom padding plus 1px bottom border so the panel stays inside .page, capping to `under` when at least 110px remain (header,
  // footer and a few lines) and otherwise letting .band-walk scroll. Inside #notices-card, clamp to at least 160px so a tall
  // sibling (such as an open See change diff) scrolls the card instead of collapsing the file box.
  const end = Math.max(8, parseFloat(getComputedStyle(band ?? scroller).paddingBottom) + (custom?.padding ?? (band ? 1 : 0)))
    + (parseFloat(getComputedStyle(box.parentElement!).scrollMarginBottom) || 0);
  // The notices card is as tall as its notices up to its cap (style.css .result-whole): the box may grow it up to that cap.
  const cap = inNotices ? parseFloat(getComputedStyle(scroller).maxHeight) : NaN, height = Number.isNaN(cap) ? sides.height : cap;
  const fit = () => {
    const anchor = row?.closest?.('.ov-opened') ?? row;
    const top = box.getBoundingClientRect().top, from = anchor ? anchor.getBoundingClientRect().top : sides.top - scroller.scrollTop;
    const room = Math.floor(height - sticky - (top - from) - end), under = Math.floor(sides.top + height - top - end);
    const limit = band && under >= 110 ? Math.min(room, under) : inNotices ? Math.max(160, room) : room;
    const pre = [...box.querySelectorAll<HTMLElement>('pre.content')].at(-1), text = pre && getComputedStyle(pre);
    const least = !pre || !text ? box.scrollHeight + box.offsetHeight - box.clientHeight
      : box.offsetHeight - pre.offsetHeight + 8 * parseFloat(text.lineHeight) + parseFloat(text.paddingTop) + parseFloat(text.paddingBottom);
    const floor = !pre || !text ? least : custom || band || inNotices ? Math.min(least, Math.max(0, limit)) : least;
    box.style.maxHeight = `${Math.ceil(Math.max(floor, under >= floor ? Math.min(under, limit) : limit))}px`;
  };
  fit();
  // When a resize, sidebar toggle or section-jump strip tightens the list around a standalone row file panel, reveal it without pushing its row past its top margin.
  const key = before?.getAttribute?.('data-key') ?? '';
  const tightened = !!key && lastFileBox?.key === key && (sides.height < lastFileBox.height - 1 || sides.width < lastFileBox.width - 1);
  lastFileBox = key ? { key, height: sides.height, width: sides.width } : undefined;
  if (tightened && before?.matches('.ov-row.ov-file-anchored') && box.parentElement?.matches('.details.details-file-only')) {
    const past = box.parentElement.getBoundingClientRect().bottom - sides.bottom;
    const room = (before.closest?.('.ov-opened') ?? before).getBoundingClientRect().top - sides.top - (parseFloat(getComputedStyle(before).scrollMarginTop) || 0);
    if (past > 0 && room > 0) { scroller.scrollTop += Math.min(past, room); fit(); }
  }
}
afterLayout(settleFileBox);

let lastFoundBox: { key: string; height: number; width: number } | undefined;
/** Post-scroll-restore tightening for Profiles found-row and copy-chooser file panels only (renderer.ts renderWindow, ResizeObserver). */
export function settleFoundFileBox(): void {
  const box = document.querySelector<HTMLElement>('.pf-found-row.file-anchored .file-open-box, .pf-found-compare .file-open-box');
  const anchor = box?.closest<HTMLElement>('.pf-found-row.file-anchored, .pf-found-compare');
  if (!box || !anchor || box.classList?.contains('file-open-embedded')) { lastFoundBox = undefined; return; }
  const custom = box.parentElement?.id ? boxRooms.get(box.parentElement.id)?.(box) : undefined;
  const scroller = custom?.scroller ?? box.closest<HTMLElement>('.scroll, .page');
  if (!scroller) return;
  const sides = scroller.getBoundingClientRect();
  const key = anchor.getAttribute('data-found') ?? anchor.id;
  const tightened = !!key && lastFoundBox?.key === key && (sides.height < lastFoundBox.height - 1 || sides.width < lastFoundBox.width - 1);
  lastFoundBox = key ? { key, height: sides.height, width: sides.width } : undefined;
  if (tightened && box.parentElement?.matches('.details.details-file-only')) {
    const past = box.parentElement.getBoundingClientRect().bottom - sides.bottom;
    const room = anchor.getBoundingClientRect().top - sides.top - (custom?.sticky ?? 0);
    if (past > 0 && room > 0) { scroller.scrollTop += Math.min(past, room); settleFileBox(); }
    else if (room < 0 && anchor.matches('.pf-found-compare')) { scroller.scrollTop = Math.max(0, scroller.scrollTop + room); settleFileBox(); }
  }
}
