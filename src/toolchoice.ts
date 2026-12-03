// A tool's Manage switch (Harnesses and History): the one place the tools Central Knot manages in a home change (chooseTools),
// main's pre-check for a click that would change nothing (manageRefused), and what turning one on would do there (whatJoiningDoes),
// which the question before that click says (managecard.ts askManage, on Harnesses, Overview and History alike), and the tool's own copy
// of an item that question names, for its file mark (joiningFile). The choice is kept as
// the tools left out (share.ts SyncRecord leftOut) and read by presence.ts managedTools. What a tool that leaves or comes back means for
// each item is the model's (library.ts, "A HARNESS THAT LEAVES" and "A HARNESS MANAGED AGAIN"); main.ts runs the switch in its
// queue and reads the home again after it, which is the pass that brings a tool turned on into line. The switch, question and
// shared click are managecard.ts's; the switch's History entry and its in-row button are historypage.ts's.
import { randomUUID } from 'node:crypto';
import { agentFile, isAgentTool } from './agentfiles.ts';
import { agentKind } from './agents.ts';
import { openLibrary } from './agentstore.ts';
import { harnessIds } from './harnesses.ts';
import { appendHistory } from './history.ts';
import { forgetFolders, joinCounts } from './librarypass.ts';
import { entryText } from './mcp.ts';
import { agentsKeptIn, holds, presentTools } from './presence.ts';
import { serverKind } from './servers.ts';
import { leftOutNow, libraryGate, saveRecord, syncGate, writeAccess, type ShareContext } from './share.ts';
import { leftOutSkillFile, skillKind } from './skills.ts';
import type { FileRead, HarnessId, HistoryEvent, JoinCounts, Snapshot } from './types.ts';
import { toolName } from './words.ts';

/** Why a Manage click would change nothing now (tool gone, writes stopped, or already in that state); checked in main's queue before chooseTools. */
export async function manageRefused(context: ShareContext, snapshots: Snapshot[], tool: HarnessId, on: boolean): Promise<string | undefined> {
  if (!presentTools(snapshots).includes(tool)) return `${toolName(tool)} is no longer present here. Nothing was changed.`;
  const access = await writeAccess(context);
  if (!access.allowed) return access.reason;
  const gate = await syncGate(context);
  if (gate.state === 'stopped') return gate.reason;
  if ((await leftOutNow(context)).includes(tool) !== on) return `${toolName(tool)} is already ${on ? 'managed' : 'left out'}. Nothing was changed.`;
  return undefined;
}

/**
 * Turns Central Knot's care of one tool on or off. Off: every kind lets go of that tool's folder (an MCP server's: its settings
 * file), so whenever it is managed again the library wins there, whether or not a pass ran meanwhile (librarypass.ts
 * guardFolders); its copies stay as they are and every item stays as it is. On: it is managed again, and the next pass brings it
 * into line. Refused, as a click is, where nothing may be written (preview only, a damaged record); in a
 * home that waits for Resume it resumes, as a click does, only when asked (`resume`: the page showed that state). The first act
 * in a home with no record makes the record (Synchronize everything is left unanswered); a switch that is so already makes no record and resumes nothing. One History entry says it; it has no
 * Undo, since turning the tool back on Harnesses or on its History entry is the way back. Run between passes, like any other write to the records.
 */
export async function chooseTools(context: ShareContext, tool: HarnessId, on: boolean, resume = false): Promise<{ stopped?: string }> {
  // A switch that is so already changes nothing, so it enters no gate: no record made, no home resumed.
  if ((await leftOutNow(context)).includes(tool) !== on) return {};
  const gate = await libraryGate(context, { start: true, resume });
  if ('refused' in gate) return { stopped: gate.refused };
  const { record } = gate, leftOut = record.leftOut ?? [];
  const next = on ? leftOut.filter(other => other !== tool) : [...leftOut, tool];
  // The records let go first: if a write here fails, the record is unchanged and nothing is half left out.
  if (!on) {
    const kept = harnessIds.filter(other => !next.includes(other));
    await forgetFolders(serverKind, context, kept);
    await forgetFolders(agentKind, context, kept);
    await forgetFolders(skillKind, context, kept);
  }
  if (next.length) record.leftOut = next; else delete record.leftOut;
  await saveRecord(context.home, record);
  await appendHistory(context, [managingEntry(context, tool, on)]);
  return {};
}

const managingEntry = (context: ShareContext, tool: HarnessId, on: boolean): HistoryEvent => ({
  id: randomUUID(), at: new Date(context.now?.() ?? Date.now()).toISOString(), key: `tool:${tool}`, item: toolName(tool),
  kind: 'managing', managing: { tool, on }, losers: [], orderProved: true,
});

/**
 * What turning `tool`'s Manage switch on would do there now, every kind's counts added up but the found items', which stay by
 * kind (librarypass.ts joinCounts: the look and plans the pass then makes, with the tool added to `managed`), and the kinds it
 * can't tell (`unread`). A look only: nothing is written. `rule`: the home's Synchronize everything is on. Read when its
 * question is asked, and again by the click that answers it, which turns nothing where the two differ (main.ts
 * `tools:joining`, `tools:manage`; sameJoin).
 */
export async function whatJoiningDoes(context: ShareContext, managed: readonly HarnessId[], tool: HarnessId, rule: boolean): Promise<JoinCounts> {
  const tools = harnessIds.filter(other => other === tool || managed.includes(other));
  const each = [await joinCounts(skillKind, context, tools, tool, rule), await joinCounts(serverKind, context, tools, tool, rule), await joinCounts(agentKind, context, tools, tool, rule)];
  const held = each.flatMap(counts => counts.held ?? []), stopped = each.flatMap(counts => counts.stopped ?? []);
  return { written: sum(each, 'written'), kept: sum(each, 'kept'), removed: sum(each, 'removed'), found: Object.assign({}, ...each.map(counts => counts.found)), takenIn: sum(each, 'takenIn'),
    changing: each.flatMap(counts => counts.changing), unread: each.flatMap(counts => counts.unread), ...(held.length ? { held } : {}), ...(stopped.length ? { stopped } : {}) };
}
const sum = (each: JoinCounts[], field: 'written' | 'kept' | 'removed' | 'takenIn') => each.reduce((total, counts) => total + counts[field], 0);
/**
 * Whether what a question showed (`shown`, as the page sent it back) is what whatJoiningDoes counts now: the counts, the kinds
 * not read, each waiting item, and each planned item's kind, key, what it does there and the copies it saves, in plan order. Nothing shown is a change.
 */
export const sameJoin = (now: JoinCounts, shown: unknown) => JSON.stringify(now) === JSON.stringify(shown);

/**
 * A left-out tool's own copy of one item its question names, for that question's file mark (main.ts `tools:joining-file`,
 * filepanel.ts LeftOutTarget): only for the home open (`home`, as the page names it), a tool present in its last read
 * (`snapshots`) and left out there before and after the read, found by `key` as each kind's reader finds it: a skill's `file`
 * among its listed files (SKILL.md when none) in its own skills folder (skills.ts leftOutSkillFile), an agent's file (Pi's told
 * apart by the record) or a server's entry, with no `file` named; each only where it resolves inside its folder, checked before
 * it is read. Read only.
 */
export async function joiningFile(context: ShareContext, snapshots: Snapshot[], home: unknown, tool: HarnessId, kind: unknown, key: unknown, file: unknown): Promise<FileRead | undefined> {
  const leftOut = async () => (await leftOutNow(context)).includes(tool);
  if (home !== context.home || !presentTools(snapshots).includes(tool) || typeof key !== 'string' || !key || !(await leftOut())) return undefined;
  const read = kind === 'skill' ? (file === undefined || typeof file === 'string' ? await leftOutSkillFile(context, key, tool, file ?? 'SKILL.md') : undefined)
    : file !== undefined ? undefined
    // Only agents kept in a skills folder (Pi's) are told apart by the record; opening it may migrate an older one, which reads every tool's agents.
    : kind === 'agent' && isAgentTool(tool) ? await agentFile(context, tool, key, agentsKeptIn[tool] === 'skills folder' ? (await openLibrary(context)).library.items : {}, true)
    : kind === 'mcp' && holds(tool, 'mcp') ? await entryText(context, tool, key, true) : undefined;
  return read && await leftOut() ? read : undefined;
}
