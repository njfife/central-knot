// History: the log of what changed in a home, kept in `.central-knot/history.json`, newest last. Its writers: the library's
// pass for skills, MCP servers and agents, skills.ts's Clear the switch (and its Undo), skilltakeover.ts's Take over (and its
// Undo); profiles.ts and profilemigrate.ts; everything.ts; toolchoice.ts; gitrepo.ts (Pull, the base instructions' included);
// activity.ts and main.ts (recordActivity, completed actions and observed configuration changes). What an entry says and
// offers is each kind's own (historyactions.ts for the library's kinds and Synchronize everything, historypage.ts for the
// rest). History's days (Settings) are its only retention rule, applied on every read and by pruneHistory (main.ts, when the
// days are shortened); after a write, a deleted skill's versions older than those days go too (skillstore.ts pruneDeleted), so
// nothing History can no longer restore is kept for it. One exception: a take-over not undone yet stays whatever its age, since its
// Undo is the only way to the folder Central Knot keeps for it (skillstore.ts takenFolder).
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DAY_MS, defaultHistoryDays } from './model.ts';
import { errorCode, keepUnreadable, storeDirectory, syncsHere, writeAccess, writeDurably, type ShareContext } from './share.ts';
import { pruneDeleted } from './skillstore.ts';
import type { Activity, HistoryEvent, HistoryPrune } from './types.ts';

/** Now, as this home's context tells it (tests set it). */
export const clock = (context: ShareContext) => context.now?.() ?? Date.now();

const historyPath = (home: string) => join(storeDirectory(home), 'history.json');

/** The oldest moment History keeps: the days chosen in Settings back from now. */
export const historyCutoff = (context: ShareContext) => clock(context) - (context.historyDays ?? defaultHistoryDays) * DAY_MS;

/**
 * History, newest last, without entries older than its days (but a take-over not undone yet). Applying the days on every read
 * means that once they shorten, no home's History offers what it can no longer restore. Unreadable History reads as empty; sync
 * never depends on it.
 */
export async function readHistory(context: ShareContext): Promise<HistoryEvent[]> {
  let events: HistoryEvent[];
  try { const parsed = JSON.parse(await readFile(historyPath(context.home), 'utf8')); events = Array.isArray(parsed?.events) ? parsed.events : []; } catch { return []; }
  // A take-over not undone yet stays, whatever its age: its Undo is the only way to the folder Central Knot keeps for it.
  const cutoff = historyCutoff(context);
  return events.filter(entry => entry && (Date.parse(entry.at) >= cutoff || (!!entry.takenOver && !entry.undoneBy && entry.cause !== 'take-over-undo')));
}

/** Writes History as given (for marking an entry done alongside a new one). */
export const replaceHistory = (context: ShareContext, events: HistoryEvent[]) => saveHistory(context, events);

/** Adds entries to History. */
export async function appendHistory(context: ShareContext, events: HistoryEvent[]) {
  if (events.length) await saveHistory(context, [...await readHistory(context), ...events]);
}

/** Writes History. History that can't be read, or is not History, is moved aside, never overwritten: it may be recoverable by hand. */
async function writeHistory(home: string, events: HistoryEvent[]) {
  let sound = true;
  try { sound = Array.isArray(JSON.parse(await readFile(historyPath(home), 'utf8'))?.events); } catch (error) { sound = errorCode(error) === 'ENOENT'; }
  if (!sound) await keepUnreadable(historyPath(home)).catch(() => undefined);
  await writeDurably(historyPath(home), `${JSON.stringify({ events }, null, 2)}\n`);
}

/** Every History write goes through here; in a home this build syncs and may write, a deleted skill's old versions go after it. */
async function saveHistory(context: ShareContext, events: HistoryEvent[]) {
  await writeHistory(context.home, events);
  if (await syncsHere(context)) await pruneDeleted(context, historyCutoff(context));
}

/**
 * Applies a shortened window to this home at once (Settings): History loses what is now older, and a deleted skill's versions
 * that only it kept go. Only in a home this build syncs and may write ('done'). Elsewhere this build's next History write there
 * applies it ('later'): with one install at a time, no other build writes History on this Mac.
 */
export async function pruneHistory(context: ShareContext): Promise<Exclude<HistoryPrune, 'no-home' | 'failed'>> {
  if (!(await syncsHere(context))) return 'later';
  await saveHistory(context, await readHistory(context));
  return 'done';
}

/**
 * Main-process API for completed outcomes. Await inside main.ts's queued turn, after checking the initiating
 * home is still open. Never enqueue from inside a turn. Recording is best effort, independent of the action.
 * Steps of one plugin update share a run id. Only that run's exact source and plugin may extend its row.
 */
export async function recordActivity(context: ShareContext, facts: Activity[], at = clock(context)): Promise<boolean> {
  if (!facts.length) return false;
  try {
    if (!(await writeAccess(context)).allowed) return false;
    const events = await readHistory(context);
    for (const fact of facts) {
      if (fact.kind === 'plugin') {
        const previous = events.findLast(({ activity: a }) => a?.kind === 'plugin' && a.run === fact.run
          && a.plugin === fact.plugin && a.source === fact.source && a.trigger === fact.trigger);
        if (previous?.activity?.kind === 'plugin') {
          previous.activity.reports.push(...fact.reports);
          if (fact.stopped) previous.activity.stopped = fact.stopped;
          continue;
        }
      }
      const item = fact.kind === 'plugin' ? fact.plugin : fact.kind === 'hook' ? fact.event
        : fact.kind === 'signin' ? fact.name : fact.kind === 'check' ? fact.names.join(', ')
          : fact.kind === 'instructions' ? 'Instructions' : 'Plugin check';
      // Keep a nonempty identity even for older plugin Undo readers that validate the whole log.
      const id = randomUUID();
      events.push({ kind: 'activity', activity: fact, id, at: new Date(at).toISOString(),
        item, key: 'activity:' + id, losers: [], orderProved: true });
    }
    await saveHistory(context, events);
    return true;
  } catch (error) {
    context.log?.(`Activity could not be saved: ${String(error)}`);
    return false;
  }
}
