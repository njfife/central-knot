// Small helpers both the main process and the page use (but atMostEvery and oneTurn, main's alone): times in words (dayAndTime, timeAgo, timesApart, timeOrDay), History's days (the choices
// and the default: historyDayChoices, defaultHistoryDays), counts (plural), a tool's monogram, one install at a time (what
// holds this build: holdingBuild, holdsUntil, QUIT_WAIT_MS), a notice's names, what the Caught up band names (caughtUpNames),
// the notices a view set aside brought, carried into the next view (withSetAside), grouping, a call paced to at most once
// every so often (atMostEvery), and one turn waiting in a queue for every ask made meanwhile (oneTurn).
// Pure: no DOM, no files. Tools' and kinds' names and lists in words are words.ts's.
import type { HarnessId, HistoryDays, HomeView, OtherBuild, Snapshot, SyncNotice } from './types.ts';
import { rowNames } from './words.ts';

const monograms: Record<HarnessId, string> = { 'claude-cli': 'Cc', 'copilot-cli': 'Cp', 'codex-cli': 'Cx', 'pi-cli': 'Pi', 'opencode-cli': 'Oc', 'antigravity-cli': 'Ag' };
export { toolName } from './words.ts';
export const toolMonogram = (tool: HarnessId) => monograms[tool];
export const fullToolName = (snapshot: Snapshot) => `${snapshot.harnessName} ${snapshot.surface}`;
/** A clock time in the person's own format: "9:20 AM". */
export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
/**
 * A kept time as it reads on the day it is shown: its clock time on the day it was kept ("9:20 AM"), else its day (dayWords:
 * "yesterday", "Nov 8", "Nov 8, 2025"); every space a no-break one, so it is never split across two lines.
 */
export const timeOrDay = (iso: string) => (nearDay(iso) === 'today' ? clockTime(iso) : dayWords(iso)).replace(/\s/g, '\u00a0');
/**
 * One install at a time: what holds this build, from what the looks have found so far (main.ts others, types.ts HomeView
 * otherBuilds): 'unlooked' until the first look answers, so nothing is written before it; else the first other build the last
 * look found; else none, also where whether one is here can't be told. Main's gate (main.ts heldReason, which share.ts
 * writeAccess obeys) and the page's held screen (otherbuildview.ts) both go by it.
 */
export function holdingBuild(found: OtherBuild[] | undefined): OtherBuild | undefined;
export function holdingBuild(found: OtherBuild[] | undefined | 'unlooked'): OtherBuild | 'unlooked' | undefined;
export function holdingBuild(found: OtherBuild[] | undefined | 'unlooked') { return found === 'unlooked' ? found : found?.[0]; }
/** How long a build that holds this one keeps it from changing anything: while it is installed, or, one only running, while it is open. */
export const holdsUntil = (other: OtherBuild) => (other.installed ? 'until one of the two is gone' : 'while both are open');
/** How long Replace and Quit wait for a build asked to quit: longer than the 15 s a build holds its quit for a plugin step under way (main.ts before-quit). */
export const QUIT_WAIT_MS = 20_000;

/** The items a sync notice names: its one item, or every item Synchronize everything took in. */
export const noticeNames = (notice: SyncNotice) => (notice.kind === 'taken-in' ? notice.items : [notice.item]);
/**
 * What the Caught up band names (matrix.ts caughtUpBand): the items of every kind the passes since the last read wrote where
 * they were missing (types.ts SyncView caughtUp), and the tools they were written to, leaving out an item a sync notice of its own
 * kind already tells.
 */
export function caughtUpNames(view: Pick<HomeView, 'sync' | 'skills' | 'mcp' | 'agents'>): { items: string[]; tools: HarnessId[] } {
  // By kind and name (DestinationResult of): a skill's notice doesn't tell an agent of its name, and the two are named apart.
  const told = new Set((['skills', 'mcp', 'agents'] as const).flatMap(kind => view[kind].notices.flatMap(noticeNames).map(name => `${kind}:${name}`)));
  const written = view.sync.caughtUp.flatMap(result => (result.outcome === 'written' && result.of && !told.has(`${result.of}:${result.item}`) ? [{ ...result, of: result.of }] : []));
  const rows = [...new Map(written.map(result => [`${result.of}:${result.item}`, { kind: result.of, name: result.item }])).values()];
  return { items: rowNames(rows), tools: [...new Set(written.flatMap(result => (result.harness ? [result.harness] : [])))] };
}
/**
 * A view the page set aside (it arrived while an action ran) gave main's pending notices and caught-up results to the page,
 * so they go into the next view taken of the same home rather than being lost. Each is told once.
 */
export function withSetAside(aside: HomeView | undefined, view: HomeView): HomeView {
  if (!aside || aside.home !== view.home) return view;
  const once = <T>(earlier: T[], later: T[]) => [...new Map([...earlier, ...later].map(entry => [JSON.stringify(entry), entry])).values()];
  return {
    ...view,
    sync: { ...view.sync, caughtUp: once(aside.sync.caughtUp, view.sync.caughtUp) },
    skills: { ...view.skills, notices: once(aside.skills.notices, view.skills.notices) },
    mcp: { ...view.mcp, notices: once(aside.mcp.notices, view.mcp.notices) },
    agents: { ...view.agents, notices: once(aside.agents.notices, view.agents.notices) },
  };
}
/** One day, for ages and windows counted in days. */
export const DAY_MS = 86_400_000;
/** How many days History can keep changes and deleted items (Settings), and how many it keeps unless told otherwise. */
export const historyDayChoices: readonly HistoryDays[] = [7, 30, 90];
export const defaultHistoryDays: HistoryDays = 30;
/**
 * 'today' or 'yesterday' for a time on one of those days, in the person's own time zone; undefined otherwise. Yesterday is the
 * calendar day before, not 24 hours back: the night the clocks go back has 25.
 */
export function nearDay(iso: string): 'today' | 'yesterday' | undefined {
  const day = new Date(iso).toDateString(), before = new Date();
  before.setDate(before.getDate() - 1);
  return day === new Date().toDateString() ? 'today' : day === before.toDateString() ? 'yesterday' : undefined;
}
/** "today", "yesterday", else "Nov 8" (with the year when it isn't this one). */
export function dayWords(iso: string): string {
  const date = new Date(iso);
  return nearDay(iso) ?? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
/** "today at 9:20 AM", "yesterday at 9:20 AM", else "Nov 8 at 9:20 AM" (with the year when it isn't this one). */
export const dayAndTime = (iso: string) => `${dayWords(iso)} at ${clockTime(iso)}`;
/** How long ago `iso` was, floored ("just now", "3 min ago", "2 h ago"). */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}
/**
 * When each row of one list happened, every row in the same form so they read alike (History, an agent's versions): how
 * long ago ("just now", "3 min ago", "2 h ago") when every row is today and no two would read the same; else the clock
 * time, to the second when two rows would read the same, unless `seconds` is false (History and a version list keep minutes).
 * `withDay`: a row before today says its day too ("yesterday at 9:20 AM"); History, under day headings, says the time alone.
 */
export function timesApart(isos: readonly string[], now = Date.now(), withDay = false, seconds = true): string[] {
  const ago = isos.map(iso => timeAgo(iso, now));
  const today = new Date(now).toDateString();
  return isos.every(iso => new Date(iso).toDateString() === today) && apart(ago) ? ago : clockTimesApart(isos, now, withDay, seconds);
}
const apart = (said: readonly string[]) => new Set(said).size === said.length;
/** timesApart's clock form alone, for a time named in a sentence (History's, a result's), which "3 min ago" would leave behind. */
export function clockTimesApart(isos: readonly string[], now = Date.now(), withDay = false, seconds = true): string[] {
  const days = isos.map(iso => new Date(iso).toDateString()), today = new Date(now).toDateString();
  const clock = (seconds: boolean) => isos.map(iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) }));
  const minutes = clock(false);
  const times = !seconds || apart(minutes.map((time, index) => `${days[index]} ${time}`)) ? minutes : clock(true);
  return times.map((time, index) => (withDay && days[index] !== today ? `${dayWords(isos[index])} at ${time}` : time));
}
export const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
/** How first setup and Sync once count the items the standing rule took in. */
export const tookInCount = (count: number, more = false) => `took in ${plural(count, more ? 'more item' : 'item')}`;

/** Distinct skills: the same folder name in two of a tool's folders is one skill to that tool. */
export const skillCount = (snapshot: Snapshot) => new Set(snapshot.skills.map(skill => skill.folder.normalize('NFC').toLowerCase())).size;

/** Items grouped by a key, groups and items in the order first seen (Map.groupBy, which ES2023 lacks). */
export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const at = key(item);
    const group = groups.get(at);
    if (group) group.push(item); else groups.set(at, [item]);
  }
  return groups;
}

/**
 * `run` paced: a call runs it at once, unless it ran less than `ms` ago; then it runs once when those `ms` end, however many calls
 * came meanwhile, so the last of a burst is never lost (main.ts takes plugin text into word search so).
 */
export function atMostEvery(ms: number, run: () => void): () => void {
  let waiting: ReturnType<typeof setTimeout> | undefined, owed = false;
  const call = () => {
    if (waiting) { owed = true; return; }
    run();
    waiting = setTimeout(() => { waiting = undefined; if (owed) { owed = false; call(); } }, ms);
  };
  return call;
}

/**
 * Asks for `work`'s turn on `queue`: none is queued while one waits there unbegun, since it will run after every ask made
 * meanwhile; once it begins, the next ask queues another (main.ts asks so for the background pass: poll, watcher and retry).
 */
export function oneTurn(queue: (work: () => Promise<void>) => Promise<unknown>, work: () => Promise<void>): () => void {
  let waiting = false;
  return () => {
    if (waiting) return;
    waiting = true;
    void queue(async () => { waiting = false; await work(); }).catch(() => undefined);
  };
}
