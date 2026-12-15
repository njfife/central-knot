// The shared block and its two local spans. Preview, save and automatic sync all splice the original file here.
// Only a single intact pair of markers can identify an outside edit. Broken pairs require a deliberate repair.
import { lineDiff } from './diff.ts';
import type { BaseHeld, BaseView, HarnessId, HomeView, InstructionFile, InstructionSync } from './types.ts';
import { PRODUCT } from './values.ts';

// The markers name the product, never a custom build's own name: every build writes and finds the same block.
const START = `<!-- ${PRODUCT} base instructions: start (shared by your tools; edit them in ${PRODUCT}) -->`;
const END = `<!-- ${PRODUCT} base instructions: end -->`;
const markerPrefix = `<!-- ${PRODUCT} base instructions:`;
const isMarker = (line: string, which: 'start' | 'end') => line.trimStart().startsWith(`<!-- ${PRODUCT} base instructions: ${which}`);

/** Base text as a block holds it: ending in a line break. */
export const blockText = (text: string) => (text && !text.endsWith('\n') ? `${text}\n` : text);
const markedBlock = (base: string) => `${START}\n${blockText(base)}${END}\n`;

interface Located { before: string; start: string; copy: string; end: string; after: string }

/** An edit must have one complete pair, in order, with no partial, nested or repeated marker. */
export function brokenBlock(text: string): boolean {
  const marks = text.split('\n').filter(line => line.trimStart().startsWith(markerPrefix)).map(line => line.trim());
  return !!marks.length && !(marks.length === 2 && (marks[0] === START || marks[0] === `<!-- ${PRODUCT} base instructions: start -->`) && marks[1] === END);
}

/** For an explicitly reviewed repair only. Preserve all uncertain text as local, removing just marker lines. */
function repairBlock(text: string) {
  return text.split('\n').flatMap(line => {
    const trimmed = line.trimStart();
    if (!trimmed.startsWith(markerPrefix)) return [line];
    const close = trimmed.indexOf('-->');
    // Keep anything appended to a marker. If a marker was truncated, keep any uncertain prose as local text.
    const rest = close >= 0 ? trimmed.slice(close + 3) : trimmed.slice(markerPrefix.length);
    return rest.trim() && (close >= 0 || !['start', 'end'].some(word => word.startsWith(rest.trim()))) ? [rest] : [];
  }).join('\n');
}

/** Finds the block. A start marker with no end marker runs to the end of the file, so its text is never taken for the tool's own. */
function locate(text: string): Located | undefined {
  let offset = 0, start = -1, copyStart = 0;
  for (const line of text.split('\n')) {
    const next = offset + line.length + 1;
    if (start < 0 && isMarker(line, 'start')) { start = offset; copyStart = Math.min(next, text.length); }
    else if (start >= 0 && isMarker(line, 'end')) return {
      before: text.slice(0, start), start: text.slice(start, copyStart), copy: text.slice(copyStart, offset), end: text.slice(offset, next), after: text.slice(next),
    };
    offset = next;
  }
  return start < 0 ? undefined : { before: text.slice(0, start), start: text.slice(start, copyStart), copy: text.slice(copyStart), end: '', after: '' };
}

const ownBefore = ({ before }: Located) => before.replace(/(\r?\n)\r?\n$/, '$1');

/** A file's own text and, if it has one, its copy of the base. */
export function splitBase(text: string): { own: string; copy?: string } {
  const found = locate(text);
  if (!found) return { own: text };
  // The blank line put before the block when it was added belongs to neither side.
  const before = ownBefore(found);
  return { own: before + found.after, copy: found.copy };
}

/** Base text as compared: as a block holds it, with Windows line breaks read as plain ones (an editor re-saving a file with CRLF
 *  changes nothing anyone wrote). */
export const comparableBase = (text: string) => blockText(text.replace(/\r\n/g, '\n'));
/** Whether a file's copy says the same as this base (a missing final line break or CRLF line breaks don't count). */
export const sameBase = (copy: string | undefined, base: string) => copy !== undefined && comparableBase(copy) === comparableBase(base);

/** The file with this base in it: an existing block is replaced where it stands; otherwise the block goes after the own text. */
export function withBase(text: string, base: string): string {
  if (!base.trim()) return withoutBase(text);
  const found = locate(text);
  if (found) return found.before + found.start + blockText(base) + (found.end || END + '\n') + found.after;
  return text ? `${blockText(text)}\n${markedBlock(base)}` : markedBlock(base);
}

// Map the original boundary through local edits. Unchanged trailing lines always stay after the block,
// including when a line is appended or the preceding paragraph is rewritten.
function boundary(before: string, after: string, own: string): number {
  if (!after) return own.length;
  if (!before || own.startsWith(before)) return before.length;
  if (own === after || own.endsWith('\n' + after)) return own.length - after.length;
  // With edits on both sides, keep the old line boundary between the nearest surviving lines.
  const count = before.split('\n').length - 1;
  let old = 0, now = 0, lower = 0;
  for (const line of lineDiff(before + after, own)) {
    if (line.kind === 'same' && old >= count) break;
    if (line.kind !== 'added') old++;
    if (line.kind !== 'removed') now++;
    if (line.kind === 'same') lower = now;
  }
  const split = Math.min(now, Math.max(lower, count));
  return Math.min(own.split('\n').slice(0, split).reduce((size, line) => size + line.length + 1, 0), own.length);
}

/** Replace local text, preserving the exact shared block, its position and existing separator. */
export function withOwn(text: string, own: string): string {
  const found = locate(text);
  if (!found) return own;
  const before = ownBefore(found);
  if (own === before + found.after) return text;
  const at = boundary(before, found.after, own);
  const prefix = own.slice(0, at);
  const gap = found.before ? found.before.slice(before.length) : '\n';
  return (prefix ? blockText(prefix) + gap : '') + found.start + found.copy + found.end + own.slice(at);
}

/** The file without the block. If nothing of its own would be left, the base text stays as plain text, so the file is never emptied. */
export function withoutBase(text: string): string {
  const { own, copy } = splitBase(text);
  if (copy === undefined) return text;
  return own.trim() ? own : blockText(copy);
}

/**
 * What one tool's file becomes when `base` is saved (a plan, not a write): the block added or replaced (`chosen`), or taken out (not chosen). `held`
 * is how the file holds the base now. A copy edited in the file is left as it is (`edited`), chosen or not, unless the action is
 * 'putBack'. 'adopt': this file's own text became the base, so it moves into the block; plain base text Central Knot left in the
 * file (`held.leftPlain`) moves back the same way, so it is never repeated. `own`: a draft sorted this file's own text into the
 * base and what stays only here, so its own text becomes that (a chosen file only: one not chosen keeps its own text). The
 * renderer previews with this and the main process writes with it, so the review shows what is written. `held` is judged
 * against the base as stored now, not `base`.
 */
export function fileWithBase(text: string, base: string, { chosen, held, action = 'save', own }: { chosen: boolean; held?: BaseHeld; action?: 'save' | 'adopt' | 'putBack'; own?: string }): { next: string } | { left: 'edited' } {
  if (brokenBlock(text)) {
    if (action !== 'putBack') return { left: 'edited' };
    text = repairBlock(text);
    if (brokenBlock(text) || splitBase(text).copy !== undefined) return { left: 'edited' };
  }
  const { copy } = splitBase(text);
  if (held?.state === 'edited' && !sameBase(copy, base) && action !== 'putBack') return { left: 'edited' };
  if (!chosen || !base.trim()) return { next: withoutBase(text) };
  // A draft's own text for this file is what it keeps. Otherwise, text that is (or was) the base moves into the block: what
  // the file had outside the block becomes nothing of its own.
  if (own === undefined && action !== 'adopt' && sameBase(copy, base)) return { next: text };
  const ownAfter = own !== undefined ? own : action === 'adopt' || held?.leftPlain ? '' : undefined;
  return { next: withBase(ownAfter === undefined ? text : withOwn(text, ownAfter), base) };
}

/** A draft's own text for the file `readers` read: the one given for any of them. */
export const draftedOwn = (readers: HarnessId[], own: Partial<Record<HarnessId, string>> | undefined) => readers.map(reader => own?.[reader]).find(text => text !== undefined);

/** Every tool reading one physical file: the tool it is listed under, then the others linked to the same file. */
export const readersOfFile = (tool: HarnessId, sameFile: HarnessId[]) => [tool, ...sameFile];

/** What a save does to one physical file read by `readers`: its own text moves into the base ('adopt': the base started from it),
 *  its edited copy is replaced ('putBack'), or the base is simply saved there. */
export function baseAction(readers: HarnessId[], { adopt, overwrite }: { adopt?: HarnessId; overwrite?: HarnessId[] }): 'save' | 'adopt' | 'putBack' {
  if (adopt && readers.includes(adopt)) return 'adopt';
  return overwrite?.some(tool => readers.includes(tool)) ? 'putBack' : 'save';
}

/**
 * Why a tool's file cannot supply local text to start or replace Shared instructions: missing, unreadable/blocked, holding an
 * edited or uncertain/broken shared section, holding only a plain copy left behind when removed, or holding no local text
 * outside a shared block. Undefined: eligible to adopt.
 */
export function adoptSourceProblem(file: Pick<InstructionFile, 'exists' | 'text' | 'blocked' | 'base'> | undefined): 'missing' | 'blocked' | 'empty' | 'edited' | undefined {
  if (!file) return 'missing';
  if (file.blocked) return 'blocked';
  if (!file.exists) return 'missing';
  if (brokenBlock(file.text)) return 'edited';
  const held = file.base;
  if (held && (held.state === 'edited' || held.issue === 'markers' || held.issue === 'unknown' || held.issue === 'competing')) return 'edited';
  if (held?.leftPlain) return 'empty';
  const own = held ? held.own : file.text;
  if (!own.trim()) return 'empty';
  if (brokenBlock(own) || splitBase(own).copy !== undefined) return 'edited';
  return undefined;
}

/**
 * The lines of a file's own text that a draft carries nowhere word for word: neither in the base nor in what it kept for that
 * file. The tool that wrote the draft reworded them, merged them or left them out; a review shows them. Blank lines and
 * headings don't count: a heading says nothing by itself, and sorting moves lines under other headings.
 */
export function linesNotCarried(before: string, base: string, own: string): string[] {
  const carried = new Set(`${base}\n${own}`.split('\n').map(line => line.trim()));
  return before.split('\n').map(line => line.trim()).filter(line => line && !/^#{1,6}\s/.test(line) && !carried.has(line));
}

/** The shared change can be recovered while every affected reader still has it. A deliberately restored or
 * linked-out file outside the actual write set stays untouched. The renderer and the checked pass use the same rule. */
export function canRecoverShared(last: InstructionSync, files: Pick<InstructionFile, 'tool' | 'base' | 'blocked' | 'leftOutReads'>[]) {
  const affected = new Set([...last.origins, ...last.recipients]);
  return last.trigger === 'outside' && !!last.before.trim() && [...affected].every(id => files.some(file => file.tool === id))
    && files.every(file => (!affected.has(file.tool) && (file.leftOutReads || file.base?.issue === 'restored'))
      || (!file.blocked && !file.base?.issue && file.base?.state === 'same'));
}

// Derive the feed’s action from the actual binding and file state. recoverInstruction repeats the
// checks on the current files at click time. No second copy of the instruction text goes to HomeView.
export function instructionScope(base: Pick<BaseView, 'text' | 'problem' | 'last' | 'all'>,
  files: Pick<InstructionFile, 'tool' | 'base' | 'text' | 'sameFile' | 'blocked' | 'leftOutReads'>[]): HomeView['instructionScope'] {
  if (!base.text.trim()) return { local: [] };
  const chosen = files.filter(f => f.base?.chosen);
  const last = base.last;
  const local = files.filter(f => !f.blocked && !f.base?.leftPlain && (f.base?.own ?? f.text)?.trim()).map(f => f.tool);
  const selected = !base.all ? chosen.map(f => f.tool) : undefined;
  if (!last || base.problem || last.after !== base.text || !canRecoverShared(last, chosen)) return { local, selected };
  const origin = chosen.find(file => file.tool === last.origins[0]);
  const keep = last.addition && last.origins.length === 1 && !origin?.sameFile.length ? origin?.tool : undefined;
  return { local, selected, recovery: { id: last.id, keep } };
}
