// Instructions: each tool's own user-wide instruction file, viewed and edited in place (INS-01, INS-02), and for the page's view
// the other files the tool reads with it (instructionparts.ts), shown there. Writes go by destination: a tool's own file is
// written from its card and by the base, whether or not a card also lists it as a part; no other part is written.
// A save is a checked write of one file: it must still hold what the editor opened, the text it replaces is kept first, and every
// earlier version can be put back. Nothing here empties a file; the only deletion is an Undo removing a file its own base save
// created, while it still holds what was written. No project or workspace file is written, and none is read but one a home's
// file imports by its path (shown as a part).
import { lstat, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { lineDiff } from './diff.ts';
import { errorCode, landingOf, managedNow, plainError, recoverParked, removeFileChecked, sha256, storeDirectory, writeAccess, readRecord, writeFileChecked, type ShareContext } from './share.ts';
import { baseAction, brokenBlock, comparableBase, draftedOwn, fileWithBase, readersOfFile, sameBase, splitBase } from './basetext.ts';
import { leftOutSentence, lineCount, linesOf, toolList, toolName } from './words.ts';
import { harnessIds } from './harnesses.ts';
import { isPresent } from './presence.ts';
import { onlyAllowed } from './values.ts';
import { sessionSettings } from './pluginitems.ts';
import { instructionParts } from './instructionparts.ts';
import type { BaseApply, BaseHeld, BaseList, BaseResult, BaseUndo, BaseView, BaseWritten, HarnessId, InstructionFile, InstructionSave, InstructionSync, Snapshot } from './types.ts';

// A failed read must never become a missing destination or a fallback from an unreadable override.
// Decode without dropping the BOM. Check for short/concurrent reads and dangling links before trusting absence.
async function checkedText(path: string): Promise<string | undefined> {
  let info;
  try { info = await stat(path); }
  catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
    if (await lstat(path).then(() => true, error => errorCode(error) !== 'ENOENT')) throw error;
    return undefined;
  }
  if (!info.isFile()) throw new Error(`${basename(path)} is not a regular file.`);
  const bytes = await readFile(path);
  const after = await stat(path);
  if (bytes.length !== info.size || after.size !== info.size || info.ino !== after.ino || info.ctimeMs !== after.ctimeMs)
    throw new Error(`${basename(path)} changed during the read.`);
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
const readText = (path: string) => readFile(path, 'utf8').then(text => text, () => undefined);
/** Every file a save can write in a tool's folder (Pi's CLAUDE.md: the file Pi reads when its folder has no AGENTS.md). */
export const instructionFiles: Record<HarnessId, string[]> = {
  'claude-cli': ['CLAUDE.md'], 'copilot-cli': ['copilot-instructions.md'], 'codex-cli': ['AGENTS.md', 'AGENTS.override.md'], 'pi-cli': ['AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md'],
  'opencode-cli': ['AGENTS.md'], 'antigravity-cli': ['AGENTS.md'],
};
/** Where earlier versions are kept: one folder per tool, and one for the base instructions. */
type Shelf = HarnessId | 'base';
const versionsFolder = (home: string, shelf: Shelf) => join(storeDirectory(home), 'instructions', shelf);
/** The base instructions are one Markdown file in Central Knot's store; which tools get them is kept beside it. */
const basePath = (home: string) => join(storeDirectory(home), 'instructions', 'base.md');
const baseListPath = (home: string) => join(storeDirectory(home), 'instructions', 'base-tools.json');
export const sharedInstructionFiles = (home: string) => [basePath(home), baseListPath(home)];
/** The hash of a base copy as a block holds it, so a copy and the base text it came from compare equal. */
const copyHash = (copy: string) => sha256(comparableBase(copy));
/** A file's hash for checks: '' when there is no file. */
const hashOf = (text: string | undefined) => (text === undefined ? '' : sha256(text));

/** The file a tool actually reads, with what the editor must say about it (capability data §6). */
async function bind(tool: HarnessId, root: string, home: string): Promise<{ path: string; readers: string; notes: string[] }> {
  switch (tool) {
    case 'claude-cli':
      return { path: join(root, 'CLAUDE.md'), readers: 'Claude Code reads this in every session, in the CLI and the Code tab.', notes: [] };
    case 'codex-cli': {
      // A non-empty AGENTS.override.md wins over AGENTS.md: the editor binds the file Codex really reads.
      const override = join(root, 'AGENTS.override.md');
      const text = await checkedText(override);
      if (text && text.trim()) return { path: override, readers: 'Codex reads this in every session, in the CLI and in ChatGPT desktop’s Codex, which share this folder.', notes: ['AGENTS.override.md is not empty, so Codex reads it instead of AGENTS.md. This edits the override.'] };
      return { path: join(root, 'AGENTS.md'), readers: 'Codex reads this in every session, in the CLI and in ChatGPT desktop’s Codex, which share this folder.', notes: [] };
    }
    case 'pi-cli': {
      // Pi documents AGENTS.override.md (untested): bound when present. With no AGENTS.md, Pi reads a CLAUDE.md in the same folder,
      // so that is the file bound: creating AGENTS.md beside it would shadow it (tested).
      const override = join(root, 'AGENTS.override.md');
      const text = await checkedText(override);
      const notes: string[] = [];
      let path = join(root, 'AGENTS.md');
      if (text && text.trim()) { path = override; notes.push('AGENTS.override.md is not empty, so it is the file bound here (documented for Pi, not yet tested).'); }
      else if (await checkedText(path) === undefined && await checkedText(join(root, 'CLAUDE.md')) !== undefined) { path = join(root, 'CLAUDE.md'); notes.push('This folder has no AGENTS.md, so Pi reads its CLAUDE.md, and that is the file shown and changed here.'); }
      notes.push('SYSTEM.md and APPEND_SYSTEM.md, if present, replace or extend Pi’s built-in prompt; they are not shown or changed here.');
      return { path, readers: 'Pi reads this in every session.', notes };
    }
    case 'opencode-cli': {
      // Sent in a new session by 1.19.5 and 2.2.5 alike. With no AGENTS.md here, 1.19.5 sends Claude Code's CLAUDE.md
      // instead and 2.2.5 sends neither (both measured with a stand-in model, 2026-11-10).
      const path = join(root, 'AGENTS.md');
      const fallsBack = await checkedText(path) === undefined && await stat(join(home, '.claude/CLAUDE.md')).then(info => info.isFile(), () => false);
      return { path, readers: 'OpenCode reads this in every session, in the CLI and the desktop app.',
        notes: fallsBack ? ['There is no AGENTS.md here yet, so OpenCode 1.x reads Claude Code’s CLAUDE.md instead (OpenCode 2.x reads neither). Once this file exists, OpenCode 1.x reads it and no longer that one.'] : [] };
    }
    case 'copilot-cli': {
      const notes: string[] = [];
      notes.push('The Copilot app may not read it; that isn’t confirmed yet.');
      return { path: join(root, 'copilot-instructions.md'), readers: 'Copilot CLI reads this in every session.', notes };
    }
    // Its docs: it reads AGENTS.md and GEMINI.md, both here and in ~/.gemini, all four together; GEMINI.md is the Gemini CLI's too.
    case 'antigravity-cli':
      return { path: join(root, 'AGENTS.md'), readers: 'Antigravity reads this in every session, in the CLI, the desktop app and the IDE.',
        notes: ['Antigravity also reads GEMINI.md here, and AGENTS.md and GEMINI.md in ~/.gemini, with this one; they are not shown or changed here.'] };
  }
}

/** A shelf's earlier versions, newest first, with their text. */
async function shelf(home: string, which: Shelf): Promise<{ id: string; text: string }[]> {
  try {
    const names = (await readdir(versionsFolder(home, which))).filter(name => name.endsWith('.md')).sort().reverse();
    return await Promise.all(names.map(async id => ({ id, text: (await readText(join(versionsFolder(home, which), id))) ?? '' })));
  } catch { return []; }
}

/** Each version says what it was: its date, first non-empty line, length and how far it is from `now`. */
const describe = (kept: { id: string; text: string }[], now: string) => kept.map(({ id, text }) => {
  const lines = linesOf(text);
  return { id, at: new Date(Number(id.split('-')[0])).toISOString(), firstLine: (lines.find(line => line.trim()) ?? '').trim().slice(0, 80), lines: lineCount(text), differs: lineDiff(text, now).filter(line => line.kind !== 'same').length };
});

/** Tool ids to hashes as read from base-tools.json: unknown tools and non-string values dropped. */
const toolHashes = (value: unknown): Partial<Record<HarnessId, string>> => Object.fromEntries(Object.entries(value ?? {}).filter(([tool, hash]) => harnessIds.includes(tool as HarnessId) && typeof hash === 'string'));
function parseList(raw: string | undefined): BaseList {
  if (raw === undefined) return { tools: [], written: {}, leftPlain: {} };
  const list = JSON.parse(raw) as BaseList;
  if (!Array.isArray(list?.tools) || (list.all !== undefined && typeof list.all !== 'boolean'))
    throw new Error('The shared instruction tool list is unreadable.');
  const last = list.last;
  return { tools: onlyAllowed(list.tools, harnessIds), written: toolHashes(list.written), leftPlain: toolHashes(list.leftPlain),
    all: list.all === true, locations: toolHashes(list.locations), restored: toolHashes(list.restored),
    last: last && typeof last.id === 'string' && typeof last.before === 'string' && typeof last.after === 'string'
      && [last.origins, last.recipients, last.excluded, last.left].every(Array.isArray) ? last : undefined };
}
const listText = (list: BaseList) => `${JSON.stringify(list, null, 2)}\n`;
const writeBaseList = (home: string, list: BaseList, seen: string | undefined) => writeFileChecked(baseListPath(home), listText(list), seen);

/** Read both halves of the base. Keep the exact observed list for a checked write and UI revision. */
async function readBase(home: string, recover = false) {
  if (recover) await recoverParked(dirname(basePath(home)));
  let raw, record, problem: string | undefined;
  let list = parseList(undefined);
  try { raw = await checkedText(basePath(home)); }
  catch { problem = 'Could not read base.md. Instruction files are read-only until it can be read.'; }
  try { record = await checkedText(baseListPath(home)); list = parseList(record); }
  catch { problem = 'Could not read base-tools.json. Instruction files are read-only until the tool list can be read.'; }
  return { raw, text: raw ?? '', record, revision: hashOf(record), list, problem };
}
type StoredBase = Awaited<ReturnType<typeof readBase>>;

/** The base instructions, which tools get them, and earlier versions of the base. `drafters`: the tools that can write a draft of them here. */
export async function baseView(context: ShareContext, drafters: HarnessId[] = []): Promise<BaseView> {
  const base = await readBase(context.home);
  return { problem: base.problem, revision: base.revision, all: base.list.all || (!base.text && !base.list.tools.length), last: base.list.last,
    path: basePath(context.home), text: base.text, hash: hashOf(base.raw), tools: base.list.tools, versions: describe(await shelf(context.home, 'base'), base.text), drafters };
}

/** How a tool's file holds the base: the same, the copy Central Knot last wrote there (an older base), edited there, or not at
 *  all; and whether its whole text is the plain base text left there when the tool was taken off the list. */
function baseState(text: string, readers: HarnessId[], base: StoredBase, location?: string): BaseHeld {
  // Records are kept for every reader of a file alike; a file is chosen when any of its readers is on the list.
  const [tool] = readers;
  const { own, copy } = splitBase(text);
  const histories = new Set(readers.map(id => base.list.written[id]).filter(Boolean));
  const written = histories.size === 1 ? [...histories][0] : undefined;
  const state = copy === undefined ? 'missing' : sameBase(copy, base.text) ? 'same' : written === copyHash(copy) ? 'older' : 'edited';
  const chosen = !!(base.list.all || readers.some(reader => base.list.tools.includes(reader))) && !!base.text.trim();
  const rebound = readers.some(id => base.list.locations?.[id] && base.list.locations[id] !== location);
  const issue = brokenBlock(text) ? 'markers' : !chosen ? undefined
    : rebound || histories.size > 1 ? (state === 'missing' ? 'missing' : 'unknown')
    : state === 'edited' && !readers.some(id => base.list.locations?.[id]) ? 'unknown'
    : readers.some(id => base.list.restored?.[id] === (copy === undefined ? '' : copyHash(copy))) ? 'restored'
    : state === 'missing' && (written || !base.list.all) ? 'missing'
    : state !== 'edited' ? undefined : !written || !copy?.trim() ? 'unknown'
    : written !== copyHash(base.text) ? 'competing' : undefined;
  return { chosen, state, issue, own, copy, leftPlain: copy === undefined && !!text && base.list.leftPlain[tool] === sha256(text) };
}

/** A file's base part when the file is involved with the base: it gets it, holds a block (left by an Undo, or pasted in), or holds
 *  the plain base text left when its tool was taken off the list. Otherwise none. */
function baseIfInvolved(state: BaseHeld) {
  return state.chosen || state.copy !== undefined || state.leftPlain ? state : undefined;
}

const binding = (root: string, target: string, readers: HarnessId[]) => sha256(JSON.stringify([relative(root, target), [...readers].sort()]));

/**
 * Each file of a tool Central Knot manages here (share.ts managedNow), bound: a tool not installed has no file and a folder is
 * never made for it, and a tool left out (its Manage switch off) has none here. `sameFile`: the other managed tools that read
 * the same physical file (linked dotfiles). `leftOutReads`: a tool left out that reads it too, through a link: such a file is
 * shown, never written (writable), since nothing is written in a tool left out.
 */
async function destinations(context: ShareContext, snapshots: Snapshot[]) {
  const managed = await managedNow(context, snapshots);
  const bound = await Promise.all(snapshots.filter(isPresent).map(async snapshot => {
    try { return { snapshot, ...await bind(snapshot.harness, snapshot.root, context.home), blocked: undefined }; }
    catch (error) {
      return { snapshot, path: join(snapshot.root, instructionFiles[snapshot.harness][0]), readers: '', notes: [] as string[], blocked: `Could not determine the instruction file for ${toolName(snapshot.harness)}.` };
    }
  }));
  const root = await landingOf(context.home) ?? context.home;
  const landings = await Promise.all(bound.map(entry => landingOf(entry.path)));
  const readersWith = (index: number) => bound.filter((other, at) => at !== index && landings[at] && landings[at] === landings[index]).map(other => other.snapshot.harness);
  return bound.flatMap((entry, index) => {
    const tool = entry.snapshot.harness;
    if (!managed.includes(tool)) return [];
    const others = readersWith(index), landing = landings[index];
    // Same bytes can now be another file or be read by more tools than the editor named.
    const location = landing && binding(root, landing, [tool, ...others]);
    return [{ ...entry, location, blocked: entry.blocked ?? (!location ? 'The file location is unknown.' : undefined),
      sameFile: others.filter(id => managed.includes(id)), leftOutReads: others.find(id => !managed.includes(id)) }];
  });
}
type Destination = Awaited<ReturnType<typeof destinations>>[number];
/** The files a save may write: not one a tool left out reads too. */
const writable = (bound: Destination[]) => bound.filter(entry => !entry.leftOutReads && !entry.blocked);
/** Why a file a tool left out reads too is not written. */
const linkedOut = (path: string, tool: HarnessId) => `${basename(path)} is the same file as ${toolName(tool)} reads (a link), and ${toolName(tool)} is left out of Central Knot here`;

/** Lightweight input to the serialized pass, also used by the editor. No hooks, parts or version shelves on a poll. */
export async function instructionFilesNow(context: ShareContext, snapshots: Snapshot[], recover = false) {
  const base = await readBase(context.home, recover);
  const bound = await destinations(context, snapshots);
  const files = await Promise.all(bound.map(async entry => {
    const { snapshot, path, sameFile, leftOutReads } = entry;
    let blocked = base.problem ?? entry.blocked ?? (leftOutReads && linkedOut(path, leftOutReads)), text;
    try { if (!entry.blocked) text = await checkedText(path); }
    catch { blocked = `Could not read ${basename(path)} as a complete UTF-8 file.`; }
    const tool = snapshot.harness;
    const held = baseState(text ?? '', readersOfFile(tool, sameFile), base, entry.location);
    return { ...entry, tool, blocked, exists: text !== undefined, text: text ?? '', hash: hashOf(text), base: baseIfInvolved(held) };
  }));
  return { base, files };
}

/** The editor adds version shelves, imports and hooks to the same instruction read. */
export async function instructionsView(context: ShareContext, snapshots: Snapshot[], withParts = false, recover = true): Promise<InstructionFile[]> {
  const files: InstructionFile[] = [];
  const read = await instructionFilesNow(context, snapshots, recover && (await writeAccess(context)).allowed);
  for (const { snapshot, tool, path, text, hash, exists, readers, notes, sameFile, blocked, leftOutReads, location, base } of read.files) {
    if (sameFile.length) notes.push(`This is the same file as ${toolList(sameFile)} reads (a link), so they get the same base instructions.`);
    if (leftOutReads) notes.push(`This is the same file as ${toolName(leftOutReads)} reads (a link), and ${toolName(leftOutReads)} is left out of Central Knot here, so it can’t be saved from here.`);
    else if (blocked) notes.push(blocked);
    files.push({ tool, path, exists, text, hash, readers, notes, blocked, location, leftOutReads, nextStep: 'Start a new session to use the change.',
      versions: describe(await shelf(context.home, tool), text), base, sameFile,
      ...(withParts ? { parts: await instructionParts(context, tool, snapshot.root, path, text) } : {}),
      ...await sessionSettings(tool, snapshot.root, context.home) });
  }
  // A part that is another tool's own file says so: that tool's card edits it and the base writes it.
  for (const file of files) for (const part of file.parts ?? []) {
    const owner = files.find(other => other.tool !== file.tool && other.path === part.path);
    if (owner) part.ownedBy = owner.tool;
  }
  return files;
}

/** Saves one tool's file: only if it still holds what was opened, keeping the text it replaces first. `restoring`: an earlier
 *  version put back (or a save undone; a take-out passes false); when its base copy is a base text Central Knot kept, base-tools.json records it as that tool's copy, so it
 *  reads as an older base rather than an edit made there. */
export async function saveInstruction(context: ShareContext, snapshots: Snapshot[], tool: HarnessId, text: string, expected: string,
  restoring = false, written?: (file: BaseWritten) => void, openedPath?: string, location?: string): Promise<InstructionSave> {
  const access = await writeAccess(context);
  if (!access.allowed) return { stopped: access.reason };
  const { problem: unreadable } = await readBase(context.home);
  if (unreadable) return { stopped: unreadable };
  // Only a tool managed in this home: a save never recreates the folder of a tool that has gone, nor writes in one left out.
  const snapshot = snapshots.find(entry => entry.harness === tool);
  if (!snapshot || !isPresent(snapshot)) return { stopped: 'That tool is not in this home.' };
  if (!(await managedNow(context, snapshots)).includes(tool)) return { stopped: leftOutSentence(tool) };
  const target = (await destinations(context, snapshots)).find(entry => entry.snapshot.harness === tool);
  if (!target || target.blocked || (await readRecord(context.home)).problem) return { stopped: 'Check this file and its tool settings before saving.' };
  const { path, leftOutReads: shared } = target;
  if (shared) return { stopped: `${linkedOut(path, shared)}, so nothing was saved.` };
  let current;
  try { current = await checkedText(path); } catch (error) { return { stopped: plainError(error) }; }
  if ((openedPath && path !== openedPath) || (location && location !== target.location) || hashOf(current) !== expected) return { stopped: 'The file changed since you opened it, so nothing was saved. Read it again and redo the edit.' };
  if (current === text) return { saved: false };
  try { await keepAndWrite(context.home, tool, path, text, current); }
  catch (error) {
    return { stopped: changedMeanwhile(error) ? 'The file changed just now, so nothing was saved. Read it again and redo the edit.' : `${basename(path)} could not be saved: ${plainError(error)} Nothing was changed.` };
  }
  const copy = splitBase(text).copy;
  const problem = restoring ? await recordRestoredCopy(context, snapshots, tool, copy) : undefined;
  written?.({ tool, path, before: current ?? null, afterHash: sha256(text) });
  return { saved: true, problem };
}

/**
 * After an earlier version is put back: a base copy in it that is a base text Central Knot kept counts as one it wrote (an older
 * base); any other copy was edited by hand back then and stays protected as an edit. Returns a problem to say if the record
 * could not be saved.
 */
async function recordRestoredCopy(context: ShareContext, snapshots: Snapshot[], tool: HarnessId, copy: string | undefined): Promise<string | undefined> {
  const base = await readBase(context.home);
  if (base.problem) return base.problem;
  const destination = (await destinations(context, snapshots)).find(entry => entry.snapshot.harness === tool);
  const readers = readersOfFile(tool, destination?.sameFile ?? []);
  if (!readers.some(reader => base.list.tools.includes(reader))) return undefined;
  const wrote = copy !== undefined && (sameBase(copy, base.text) || (await shelf(context.home, 'base')).some(old => sameBase(copy, old.text)));
  base.list.restored ??= {};
  for (const reader of readers) {
    if (sameBase(copy, base.text)) delete base.list.restored[reader];
    else base.list.restored[reader] = copy === undefined ? '' : copyHash(copy);
  }
  for (const reader of readers) { if (wrote) base.list.written[reader] = copyHash(copy!); else delete base.list.written[reader]; }
  try { await writeBaseList(context.home, base.list, base.record); return undefined; }
  catch (error) { return `Central Knot could not note that its base copy is an older one (${plainError(error)}), so it may show as edited there.`; }
}

/** Keeps a file's text as an earlier version on its shelf. */
async function keep(home: string, shelf: Shelf, current: string, retry = false) {
  const folder = versionsFolder(home, shelf);
  await mkdir(folder, { recursive: true });
  // An unwritable file may wait for many polls. One byte-identical backup covers every retry.
  if (retry) {
    const latest = (await readdir(folder)).filter(name => name.endsWith('.md')).sort().at(-1);
    if (latest && await readText(join(folder, latest)) === current) return;
  }
  // Two writes in one millisecond (a base apply) still get their own names.
  for (let at = Date.now(); ; at++) {
    try { await writeFile(join(folder, `${at}-${sha256(current).slice(0, 12)}.md`), current, { flag: 'wx' }); return; }
    catch (error) { if (errorCode(error) !== 'EEXIST') throw error; }
  }
}
/** Keeps the text a write replaces as an earlier version, then writes only if the file still holds it. */
async function keepAndWrite(home: string, shelf: Shelf, path: string, text: string, current: string | undefined, retry = false) {
  if (current !== undefined) await keep(home, shelf, current, retry);
  await mkdir(dirname(path), { recursive: true });
  await writeFileChecked(path, text, current);
}

/** Writes base.md only if it still holds `seen` (what the caller checked; undefined: no file), else throws. The text it replaces
 *  is kept as an earlier version. Returns what base.md holds now (undefined: still no file). */
async function storeBaseText(home: string, text: string, seen: string | undefined): Promise<string | undefined> {
  if ((seen ?? '') === text) return seen;
  if (seen?.trim()) await keep(home, 'base', seen);
  await writeFileChecked(basePath(home), text, seen);
  return text;
}

/** A checked write refused because the file changed (or appeared) between being read and being written. */
const changedMeanwhile = (error: unknown) => ['CK_CHANGED', 'CK_OCCUPIED'].includes(errorCode(error));

/** A base.md write that failed: changed meanwhile (the review is shown again), or could not be written at all. */
const storeFailure = (error: unknown, ifChanged: BaseResult): BaseResult => (changedMeanwhile(error) ? ifChanged
  : { stopped: `The base instructions could not be saved: ${plainError(error)} Nothing was changed.`, written: [], left: [] });

/**
 * Sets the base instructions and which tools get them, then updates exactly the files the review showed (`request.seen`), each
 * only if it still holds what the review saw: its block is added or replaced, or taken out for a tool taken off the list. Each
 * tool's own text stays as it is, except where `own` gives a chosen tool's own text as a draft sorted it (draftbase.ts): that
 * replaces it. A copy edited in a tool's file is left alone unless `overwrite` names that tool; `adopt` names
 * the tool whose own text became the base, so it moves into the block. Tools reading one physical file (linked dotfiles) are one
 * destination: chosen together and written once. `changed` on a stop: the base or a file changed since the review, so the review
 * should be shown again.
 */
export async function applyBase(context: ShareContext, snapshots: Snapshot[], request: BaseApply,
  pass?: { outcome: InstructionSync; draft: () => boolean }, written = context.instructionWritten): Promise<BaseResult> {
  const access = await writeAccess(context);
  if (!access.allowed) return { stopped: access.reason, written: [], left: [] };
  const baseChanged = { stopped: 'The base instructions changed outside Central Knot since the review, so nothing was saved.', changed: true, written: [], left: [] };
  const stored = await readBase(context.home, true);
  if (stored.problem) return { stopped: stored.problem, written: [], left: [] };
  if (hashOf(stored.raw) !== request.expected || (request.revision !== undefined && request.revision !== stored.revision)) return baseChanged;
  if ((await readRecord(context.home)).problem) return { ...baseChanged, stopped: 'The tool settings could not be read.' };
  if (brokenBlock(request.text) || splitBase(request.text).copy !== undefined)
    return { stopped: 'Use shared text without Central Knot section markers.', written: [], left: [] };
  const all = await destinations(context, snapshots), bound = writable(all);
  // One physical file is chosen when any tool reading it is.
  const defaultAll = stored.list.all || (!stored.text && !stored.list.tools.length);
  const follows = request.all ?? (defaultAll && !!bound.length && bound.every(entry => request.tools.includes(entry.snapshot.harness)));
  const chosen = new Set(request.text.trim() ? bound.filter(entry => follows || request.tools.includes(entry.snapshot.harness)).flatMap(entry => readersOfFile(entry.snapshot.harness, entry.sameFile)) : []);
  if (Object.keys(request.seen).some(tool => !all.some(entry => entry.snapshot.harness === tool))) return baseChanged;
  if (request.adopt && !chosen.has(request.adopt) && request.seen[request.adopt] && !bound.some(entry => entry.snapshot.harness === request.adopt)) {
    const src = all.find(entry => entry.snapshot.harness === request.adopt);
    return { stopped: `${src ? basename(src.path) : 'The source file'} could not be read, so nothing was saved.`, changed: true, written: [], left: [] };
  }
  const files = await reviewedFiles(bound, request.seen);
  if ('changed' in files) return { stopped: `${basename(files.changed)} changed since the review, so nothing was saved.`, changed: true, written: [], left: [] };
  if (pass && (pass.draft() || all.some(({ snapshot, blocked }) => (follows || request.tools.includes(snapshot.harness))
      && (blocked || !request.seen[snapshot.harness])))) return baseChanged;
  if (follows && request.revision !== undefined && bound.some(entry => !request.tools.includes(entry.snapshot.harness))) return baseChanged;
  if (request.retainDraft && request.retainDraft !== stored.text && request.retainDraft !== request.text)
    await keep(context.home, 'base', request.retainDraft);
  let baseNow: string | undefined;
  try { baseNow = await storeBaseText(context.home, request.text, stored.raw); } catch (error) { return storeFailure(error, baseChanged); }
  // A listed tool not found in this home right now (moved, reinstalling) stays on the list; only present tools are re-chosen.
  const absent = stored.list.tools.filter(tool => !bound.some(entry => entry.snapshot.harness === tool));
  const list: BaseList = { all: !!follows && !!request.text.trim(), restored: { ...stored.list.restored }, locations: { ...stored.list.locations },
    tools: [...absent, ...bound.map(entry => entry.snapshot.harness).filter(tool => chosen.has(tool))], written: { ...stored.list.written }, leftPlain: { ...stored.list.leftPlain } };
  const result: BaseResult = { written: [], left: [], undo: { text: stored.text, list: { ...stored.list, restored: { ...stored.list.restored } }, baseHash: hashOf(baseNow), files: [] } };
  // A chosen tool whose file a tool left out reads too keeps it as it is.
  for (const entry of all) if ((entry.leftOutReads || entry.blocked) && (follows || request.tools.includes(entry.snapshot.harness))) {
    result.left.push({ tool: entry.snapshot.harness, why: entry.leftOutReads ? 'left-out' : 'failed' });
  }
  for (const { tool, readers, path, current, location } of files) {
    const text = current ?? '';
    const isChosen = chosen.has(tool);
    const held = baseState(text, readers, stored, location);
    // An explicit adoption may leave the source unchanged. Undo must still protect the returned outside edit.
    if (held.state === 'edited' && held.copy !== undefined && sameBase(held.copy, request.text)) {
      result.undo!.list.restored ??= {};
      for (const id of readers) result.undo!.list.restored[id] = copyHash(held.copy);
    }
    // An automatic pass never takes a block out of an unselected file or rebuilds an uncertain one.
    if (pass && (!isChosen || held.issue)) {
      if (isChosen) result.left.push({ tool, why: 'edited' });
      continue;
    }
    const action = baseAction(readers, request);
    const planned = fileWithBase(text, request.text, { chosen: isChosen, held, action, own: draftedOwn(readers, request.own) });
    if ('left' in planned) { result.left.push({ tool, why: 'edited' }); continue; }
    const { next } = planned;
    // Nothing to change, and a missing file is never created empty.
    const unchanged = current === undefined ? !next : next === current;
    if (!unchanged) {
      // A failed write keeps the tool's records, so a retry still knows what Central Knot wrote and left there.
      try { await keepAndWrite(context.home, tool, path, next, current, pass?.outcome.trigger === 'catch-up'); }
      catch (error) {
        // A failed keep-local or adoption write must never be retried as an ordinary block replacement, losing or duplicating lines.
        if ((pass?.outcome.trigger === 'keep' && pass.outcome.origins.includes(tool) && held.copy !== undefined)
          || (action === 'adopt' && isChosen))
          for (const id of readers) list.restored![id] = held.copy === undefined ? '' : copyHash(held.copy);
        result.left.push({ tool, why: changedMeanwhile(error) ? 'edited' : 'failed' });
        continue;
      }
      const file = { tool, path, location, before: current ?? null, afterHash: sha256(next) };
      result.written.push(file);
      written?.({ ...file, readers, after: next });
      pass?.outcome.written.push({ tool, path, readers, before: file.before, after: next, afterHash: file.afterHash });
      pass?.outcome.recipients.push(...readers);
    }
    // Taken off with nothing of its own: the base stays in the file as plain text (never emptied), and that text is remembered.
    const leftAsPlain = !isChosen && !unchanged && !splitBase(text).own.trim();
    // Not chosen and untouched while it still holds plain base text left earlier (a re-add that failed): that record stays.
    if (!isChosen && unchanged && held.leftPlain) continue;
    for (const reader of readers) {
      if (isChosen && location) list.locations![reader] = location;
      else delete list.locations![reader];
    }
    recordHeld(list, readers, isChosen ? { copy: request.text } : { plain: leftAsPlain ? next : undefined });
  }
  result.undo!.files = result.written;
  // The files are written either way; a list that could not be saved is said, and Undo still puts the files back.
  if (pass) {
    // A failed retry that wrote nothing must not advance the list revision or dismiss a manual Undo.
    if (pass.outcome.trigger === 'catch-up' && !result.written.length && result.left.length) return result;
    result.activity = pass.outcome;
    pass.outcome.left = result.left;
    // A retry or a later tool catching up does not supersede recovery of the shared edit.
    const previous = stored.list.last;
    const retry = pass.outcome.trigger === 'catch-up' && previous?.after === request.text;
    if (pass.outcome.trigger === 'catch-up' && !result.written.length && !result.left.length) {
      // Binding an already matching pre-upgrade file is bookkeeping, never an event.
      list.last = previous;
      result.activity = undefined;
    } else if (retry) {
      const updated = pass.outcome.recipients;
      list.last = { ...previous, recipients: [...new Set([...previous.recipients, ...updated])],
        left: previous.left.filter(entry => !updated.includes(entry.tool)) };
    } else {
      // History owns the per-file diffs. Keep only file identity in the recovery record.
      list.last = { ...pass.outcome, written: result.written.map(({ tool, path, afterHash }) => ({ tool, path, afterHash })) };
    }
  }
  try {
    await writeBaseList(context.home, list, stored.record);
    result.undo!.revision = sha256(listText(list));
  }
  catch (error) {
    result.problem = `The list of tools that get the base could not be saved: ${plainError(error)} The files above were written.`;
    if (result.activity) { result.activity.problem = result.problem; delete result.activity.recoveryId; }
  }
  return result;
}

/** The files a review showed, once per physical file, read now; or the first that is no longer what the review saw (another file
 *  bound, as when an override appeared, or other content). */
async function reviewedFiles(bound: Awaited<ReturnType<typeof destinations>>, seen: BaseApply['seen']) {
  const files: { tool: HarnessId; readers: HarnessId[]; path: string; current: string | undefined; location?: string }[] = [];
  for (const { snapshot, path, sameFile, location } of bound.filter(entry => entry.snapshot.harness in seen)) {
    let current;
    try { current = await checkedText(path); } catch { return { changed: path }; }
    const reviewed = seen[snapshot.harness]!;
    if (path !== reviewed.path || hashOf(current) !== reviewed.hash || (reviewed.location && reviewed.location !== location)) return { changed: path };
    if (files.some(file => sameFile.includes(file.tool))) continue;
    files.push({ tool: snapshot.harness, readers: readersOfFile(snapshot.harness, sameFile), path, current, location });
  }
  return files;
}

/** Sets `list`'s records for these readers to what `from` holds for them (or none). */
function keepRecords(list: BaseList, from: BaseList, readers: HarnessId[]) {
  for (const reader of readers) {
    for (const records of ['written', 'leftPlain'] as const) {
      if (from[records][reader] === undefined) delete list[records][reader]; else list[records][reader] = from[records][reader];
    }
  }
}

/** Records what Central Knot now has in one physical file, for every tool reading it: the base copy it wrote there, or (taken off
 *  the list with nothing of its own) the plain base text it left, so adding the tool again moves that text back into the block.
 *  `{ plain: undefined }`: neither, so both records are cleared. */
function recordHeld(list: BaseList, readers: HarnessId[], held: { copy: string } | { plain: string | undefined }) {
  for (const reader of readers) {
    delete list.restored?.[reader];
    delete list.written[reader]; delete list.leftPlain[reader];
    if ('copy' in held) list.written[reader] = copyHash(held.copy);
    else if (held.plain !== undefined) list.leftPlain[reader] = sha256(held.plain);
  }
}

/**
 * Undo of an apply. It runs only while the base is still what that apply left. It puts the base and its list back as they were
 * (after the very first save, base.md stays as an empty file, which reads as no base), and each file the apply wrote, if not
 * changed since.
 */
export async function undoBase(context: ShareContext, snapshots: Snapshot[], undo: BaseUndo, written = context.instructionWritten): Promise<BaseResult> {
  const access = await writeAccess(context);
  if (!access.allowed) return { stopped: access.reason, written: [], left: [] };
  // The base edited since (in Central Knot or in base.md itself) stays: an Undo never overwrites newer work.
  const baseChanged = { stopped: 'The base instructions changed after that save, so nothing was undone. Earlier versions of the base and of each file are still kept.', written: [], left: [] };
  const { raw, list: now, record, revision, problem } = await readBase(context.home, true);
  if (problem) return { stopped: problem, written: [], left: [] };
  if (hashOf(raw) !== undo.baseHash || (undo.revision && undo.revision !== revision) || (await readRecord(context.home)).problem) return baseChanged;
  try { await storeBaseText(context.home, undo.text, raw); } catch (error) { return storeFailure(error, baseChanged); }
  const all = await destinations(context, snapshots), bound = writable(all);
  const result: BaseResult = { written: [], left: [] };
  for (const file of undo.files) {
    // A tool left out since keeps its file as it is: the undo says so.
    if (!bound.some(entry => entry.snapshot.harness === file.tool) && snapshots.some(entry => entry.harness === file.tool && isPresent(entry))) { result.left.push({ tool: file.tool, why: 'left-out' }); continue; }
    // The very file the save wrote, even if the tool now reads another (an override appeared since): that one is never touched.
    const snapshot = snapshots.find(entry => entry.harness === file.tool);
    const path = file.path;
    if (!snapshot || relative(snapshot.root, path).startsWith('..')) { result.left.push({ tool: file.tool, why: 'failed' }); continue; }
    if (file.location) {
      const target = bound.find(entry => entry.snapshot.harness === file.tool);
      // An override may have appeared. Verify the original file independently in that case.
      const landing = await landingOf(path);
      const location = target?.path === path ? target.location
        : landing && binding(await landingOf(context.home) ?? context.home, landing, [file.tool]);
      if (location !== file.location) { result.left.push({ tool: file.tool, why: 'edited' }); continue; }
    }
    const current = await checkedText(path).catch(() => undefined);
    if (current === undefined || sha256(current) !== file.afterHash) { result.left.push({ tool: file.tool, why: 'edited' }); continue; }
    try {
      // A file this apply created goes again, exactly as it came: only while it still holds what was written.
      if (file.before === null) { await keep(context.home, file.tool, current); await removeFileChecked(path, current); }
      else await keepAndWrite(context.home, file.tool, path, file.before, current);
    } catch { result.left.push({ tool: file.tool, why: 'failed' }); continue; }
    const change = { tool: file.tool, path, before: current, afterHash: file.before === null ? '' : sha256(file.before) };
    result.written.push(change);
    const same = all.find(entry => entry.snapshot.harness === file.tool && entry.path === path)?.sameFile ?? [];
    written?.({ ...change, readers: readersOfFile(file.tool, same), after: file.before });
  }
  // A file the undo left as it is keeps the records that describe it now, so its copy isn't taken for an edit made there.
  const list: BaseList = { ...undo.list, restored: { ...undo.list.restored }, written: { ...undo.list.written }, leftPlain: { ...undo.list.leftPlain } };
  for (const { tool } of result.left) keepRecords(list, now, readersOfFile(tool, all.find(entry => entry.snapshot.harness === tool)?.sameFile ?? []));
  // Undoing a comparison must not turn the returned hand edit into a new automatic change.
  for (const file of result.written) {
    const before = undo.files.find(old => old.tool === file.tool)?.before;
    const copy = before && splitBase(before).copy;
    if (copy && !sameBase(copy, undo.text)) {
      for (const tool of readersOfFile(file.tool, all.find(entry => entry.snapshot.harness === file.tool)?.sameFile ?? []))
        list.restored![tool] = copyHash(copy);
    }
  }
  try { await writeBaseList(context.home, list, record); }
  catch (error) { result.problem = `The list of tools that get the base could not be put back: ${plainError(error)}`; }
  return result;
}

/** An earlier version's text, to load into the editor; putting it back is an ordinary checked save. */
export async function instructionVersion(context: ShareContext, tool: Shelf, id: string): Promise<string | undefined> {
  if (!/^\d+-[0-9a-f]{12}\.md$/.test(id)) return undefined;
  const path = join(versionsFolder(context.home, tool), id);
  try { await stat(path); } catch { return undefined; }
  return readText(path);
}

/**
 * The base as the git repo moves it (gitrepo.ts BaseInstructions): Push reads base.md; Pull sets it to the repo's text (none when
 * the repo removed it), and the tools that get the base get it too, as an apply from Instructions would, leaving a copy edited in
 * a tool's file as it is. What it replaces stays among the base's earlier versions. Says why, when nothing could be set; else
 * returns the apply's Undo.
 */
export function repoBase(context: ShareContext, snapshots: () => Promise<Snapshot[]>) {
  return {
    read: async () => {
      const base = await readBase(context.home);
      if (base.problem) throw new Error(base.problem);
      return base.raw;
    },
    apply: async (text: string | undefined) => {
      const tools = await snapshots();
      const [base, files] = await Promise.all([baseView(context), instructionsView(context, tools)]);
      const seen = Object.fromEntries(files.map(file => [file.tool, { path: file.path, hash: file.hash }]));
      const done = await applyBase(context, tools, { text: text ?? '', expected: base.hash, tools: base.tools, seen, all: base.all && !!text?.trim(), revision: base.revision });
      return { stopped: done.stopped, undo: done.undo };
    },
  };
}
