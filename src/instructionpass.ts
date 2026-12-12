// Automatic instructions, called by main.ts inside the existing home pass. No second queue or timer.
// instructions.ts owns binding, checked writes and version shelves. This module decides whether the
// shared text has a reliable origin and supplies the same checked save for recovery and catch-up.
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { blockText, brokenBlock, canRecoverShared, comparableBase, sameBase } from './basetext.ts';
import { applyBase, instructionFilesNow } from './instructions.ts';
import { isPresent } from './presence.ts';
import { sha256, syncsHere, type ShareContext } from './share.ts';
import type { BaseApply, BaseResult, HarnessId, HomeView, InstructionSync, Snapshot } from './types.ts';
import { DEBOUNCE_MS } from './values.ts';

type Reading = Awaited<ReturnType<typeof instructionFilesNow>>;
type File = Reading['files'][number];

export interface InstructionPass {
  scope?: HomeView['instructionScope'];
  seen: string;
  status?: 'compare' | 'updated' | 'blocked';
  settling?: boolean;
  /** Only a real operation supplies an event. The ordinary idle poll has none. */
  outcome?: InstructionSync;
  stopped?: string;
}

/** A single added nonblank line, preserving its original ending. No replacement, removal or larger insertion. */
function addedLine(before: string, after: string): string | undefined {
  const lines = (text: string) => blockText(text).match(/[^\n]*\n/g) ?? [];
  const a = lines(before), b = lines(after);
  if (b.length !== a.length + 1) return;
  const first = a.findIndex((line, index) => !sameBase(line, b[index]));
  const at = first < 0 ? a.length : first;
  if (b[at].trim() && a.slice(at).every((line, index) => sameBase(line, b[at + index + 1]))) return b[at];
}

const targets = (read: Reading) => read.files.filter(file => file.base?.chosen);
const needsChoice = (file: File) => file.base?.issue && file.base.issue !== 'restored';
const edited = (file: File) => file.base?.state === 'edited' && !file.base.issue;

function requestFor({ base }: Reading, chosen: File[], text: string): BaseApply {
  return {
    text, expected: sha256(base.text), revision: base.revision, all: base.list.all, tools: chosen.map(file => file.tool),
    seen: Object.fromEntries(chosen.map(file => [file.tool, { path: file.path, hash: file.hash, location: file.location }])),
  };
}

function event(read: Reading, snapshots: Snapshot[], trigger: InstructionSync['trigger'], origins: HarnessId[], after: string): InstructionSync {
  const before = read.base.text;
  const excluded = snapshots.filter(isPresent).map(s => s.harness).filter(id => !targets(read).some(file => file.tool === id));
  const source = read.files.find(file => file.tool === origins[0]);
  const local = targets(read).filter(file => file.base?.own.trim() && !file.base.leftPlain).map(file => file.tool);
  const id = randomUUID();
  return { id, at: new Date().toISOString(), trigger, before, after, origins, recipients: [], excluded, left: [],
    kind: 'instructions', action: trigger === 'undo' ? 'undo' : trigger === 'keep' ? 'shared' : 'automatic',
    tool: source?.tool, path: source?.path, sourceHash: source?.hash, written: [], local, recoveryId: trigger === 'outside' ? id : undefined,
    addition: trigger === 'outside' && origins.length === 1 ? addedLine(before, after) : undefined };
}

// Derive the feed’s action from the actual binding and file state. recoverInstruction repeats the
// checks on the current files at click time. No second copy of the instruction text goes to HomeView.
function scopeOf(read: Reading): HomeView['instructionScope'] {
  const { base, files } = read;
  const chosen = targets(read);
  const last = base.list.last;
  const local = files.filter(f => !f.blocked && !f.base?.leftPlain && (f.base?.own ?? f.text)?.trim()).map(f => f.tool);
  const selected = !base.list.all && base.text.trim() ? chosen.map(f => f.tool) : undefined;
  if (!last || base.problem || last.after !== base.text || !canRecoverShared(last, chosen)) return { local, selected };
  const origin = chosen.find(file => file.tool === last.origins[0]);
  const keep = last.addition && last.origins.length === 1 && !origin?.sameFile.length ? origin?.tool : undefined;
  return { local, selected, recovery: { id: last.id, keep } };
}

/** Observe on paused passes too, for live local file updates. Only a known block may become the new base.
 * An intact but unrelated block (e.g. a new override) must be compared before any reconstruction. */
export async function instructionPass(context: ShareContext, snapshots: Snapshot[], active: boolean, draft: () => boolean): Promise<InstructionPass> {
  const read = await instructionFilesNow(context, snapshots);
  const { base } = read;
  const signature = ({ base, files }: Reading) => sha256(JSON.stringify([context.home, base.revision, base.text, base.problem,
    files.map(file => [file.tool, file.path, file.location, file.hash, file.blocked, file.sameFile])]));
  const seen = signature(read), current = { seen, scope: scopeOf(read) };
  if (base.problem) return { ...current, status: 'blocked', stopped: base.problem };
  if (!active || !base.text.trim()) return current;
  const chosen = targets(read);
  if (!chosen.length) return current;
  if (brokenBlock(base.text) || chosen.some(file => file.blocked && !file.leftOutReads)) return { ...current, status: 'blocked' };
  const eligible = chosen.filter(file => !file.blocked);
  const edits = eligible.filter(edited);
  const copies = new Set(edits.map(file => comparableBase(file.base!.copy!)));
  if (copies.size > 1 || eligible.some(needsChoice) || (edits.length && draft())) return { ...current, status: 'compare' };
  if (draft()) return current;
  const waiting = eligible.some(file => !file.base?.issue && ((file.base?.state === 'same' && !base.list.locations?.[file.tool])
    || file.base?.state === 'older'
    || (file.base?.state === 'missing' && base.list.all) || (base.list.all && !base.list.tools.includes(file.tool))));
  if (!edits.length && !waiting) return current;
  if (!await syncsHere(context)) return current;
  // A view may read in the middle of a save, before the file watch's debounce. Use the pass's settle follow-up.
  for (const file of edits) {
    const modified = (await stat(file.path)).mtimeMs;
    if (Math.abs(Date.now() - modified) < DEBOUNCE_MS) return { ...current, settling: true };
  }
  const text = edits[0]?.base?.copy ?? base.text;
  const outcome = event(read, snapshots, edits.length ? 'outside' : 'catch-up', edits.map(file => file.tool), text);
  const request = requestFor(read, chosen, text);
  const result = await applyBase(context, snapshots, request, { outcome, draft });
  if (result.stopped) return { seen, stopped: result.stopped, status: 'blocked' };
  const final = result.activity || !result.left.length
    ? await instructionFilesNow(context, snapshots).then(next => ({ seen: signature(next), scope: scopeOf(next) }), () => ({ seen: 'unreadable' }))
    : current;
  if (!result.activity && !result.problem && !result.left.length) return final;
  return { ...final, outcome: result.activity, stopped: result.problem, status: result.problem || result.left.length ? 'blocked' : 'updated' };
}

/** Recover only the current shared change. A later shared edit, draft, lost origin or changed link invalidates the action.
 * Recompute from the files now, so intervening local lines survive. Never trust text or paths supplied by a feed row. */
export async function recoverInstruction(context: ShareContext, snapshots: Snapshot[], id: string, action: 'undo' | 'keep',
  draft: () => boolean): Promise<BaseResult> {
  const stopped = { stopped: 'Shared instructions changed or are unavailable. Compare the current files first.', written: [], left: [] };
  if (draft()) return { ...stopped, stopped: 'Save or discard the open instruction drafts before recovery.' };
  if (!await syncsHere(context)) return stopped;
  const read = await instructionFilesNow(context, snapshots);
  const last = read.base.list.last, chosen = targets(read);
  if (read.base.problem || !last || last.id !== id || last.after !== read.base.text || !canRecoverShared(last, chosen)) return stopped;
  const request = requestFor(read, chosen, last.before);
  if (action === 'keep') {
    const source = chosen.find(file => file.tool === last.origins[0]);
    const addition = addedLine(last.before, last.after);
    if (!source || source.sameFile.length || last.origins.length !== 1 || !addition) return stopped;
    request.own = { [source.tool]: blockText(source.base!.own) + addition };
  }
  const outcome = event(read, snapshots, action, last.origins, last.before);
  return applyBase(context, snapshots, request, { outcome, draft });
}
