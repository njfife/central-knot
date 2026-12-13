// The renderer calls compare() for a read-only comparison. check() applies the automatic queue.
// Plugin updates that arrive by themselves (PLG-09). Every few hours, with or without a window, Central Knot reads the
// marketplaces again and runs what Update all would choose on the Plugins page, through each tool's own command: the same
// route as the button, so a plugin turned off stays off, one a tool no longer has is not put back, and one its marketplace
// dropped is left as it is; but a plugin's version an item was taken back from waits for a click (library.ts TAKEN BACK:
// marketplaces.ts pendingUpdates reads pluginlibrary.ts itemsView `due`). It also makes the installs a plugin's table owes a
// tool new here (pluginrecord.ts `background`), once: after that check the tool is on the plugins record's `tools`. It never
// uninstalls. What it did is kept for the page's
// note and the Settings row; a failed update is tried again, less often each time. The steps are here, without Electron;
// main.ts gives them the app's parts (AutoUpdateHost).
import { resultLines, runPlan, staleMarketplaceNotes, succeeded, type PlanApi, type PluginDone, type PluginOp, type Step } from './pluginplan.ts';
import type { WaitedBefore } from './pluginrecord.ts';
import type { HarnessId, PluginUpdateLine, PluginUpdatesView, PluginsView } from './types.ts';
import { toolNames as names } from './words.ts';

/** How often the marketplaces are checked: the app's own update rhythm. A plugin release is never urgent, and each check fetches every Git marketplace again. */
export const CHECK_EVERY_MS = 4 * 60 * 60_000;
/** After a check that reached no Git marketplace (offline, most likely: a laptop just woken) or stopped partway, the next one comes this soon. */
const SOON_MS = 30 * 60_000;
/** Records are kept for this many homes, the most recently checked. */
const HOMES_KEPT = 8;
/**
 * Whether plugins are updated automatically before the person has chosen in Settings. On: these are plugins the person
 * installed, from marketplaces they chose, updated by each tool's own command; the note and the log say what changed.
 */
export const PLUGIN_UPDATES_DEFAULT = true;
/** A failed update is tried again at the next check, then after two, four… checks' time, and at least once a day. */
const RETRY_CAP_MS = 24 * 60 * 60_000;
/** The note keeps this many lines of what was updated; older ones stay in the log. */
const NOTE_LINES = 40;

/** What is due: the op Update all would choose, with the version the marketplace offers, or (`newHere`) an install a plugin's table owes a tool new here. */
export type DueUpdate = PluginOp & { offered?: string; newHere?: true };

/**
 * An update that failed: which, what the tool said, when it was last tried and how often, and whether the note about it
 * was closed. `manual`: trying again can't help (the tool's own update kept a copy that differs at the same version, and
 * nothing is uninstalled to be reinstalled with nobody watching): it waits for Update on the plugin's page.
 */
interface Failure { key: string; source: string; marketName?: string; plugin: string; tool: HarnessId; offered?: string; text: string; at: number; tries: number; closed?: boolean; manual?: true; staleMarketplace?: true }

/** What is kept between checks about one home (plugin-updates.json in Central Knot's data folder holds one of these per home). */
export interface UpdatesRecord {
  home: string;
  checked?: PluginUpdatesView['checked'];
  /** What was updated since the note was last closed, oldest first. */
  updated: PluginUpdateLine[];
  failures: Failure[];
  /** A note of updates was closed here once: it no longer says that plugins update by themselves now. */
  told?: true;
}

/**
 * What a check found to do (marketplaces.pendingUpdates). Only compare() receives the fresh PluginsView as compared. `unread`: the marketplaces that couldn't be read, by name, and
 * `unreadSources`, as added. `newTools`: the tools new here whose owed installs are all among `ops`; each goes on the plugins
 * record's `tools` once every one of its installs is in.
 */
export interface Pending { compared?: PluginsView; stopped?: string; ops: DueUpdate[]; unread: string[]; unreadSources: string[]; offline?: true; newTools?: HarnessId[] }

/** The optional the activity feed producer receives explicit comparisons and actual automatic operations.
 * Group by source and plugin inside this batch. The event store owns persistence and recovery. */
export interface PluginUpdateBatch {
  home: string;
  at: number;
  trigger: 'compare' | 'automatic';
  ops: DueUpdate[];
  stoppedStep?: Step;
  available?: number; waiting?: number;
  done: PluginDone[];
  stopped?: string;
  unread: string[];
}

/** What the automatic updates need from the app around them. */
export interface AutoUpdateHost {
  /** The home open now, if one is. */
  home(): string | undefined;
  /** Whether the switch in Settings is on. */
  on(): boolean;
  /** Automatic sync is off: Central Knot then writes nothing to the tools in the background, plugin updates included. The manual comparison still runs. */
  paused(): boolean;
  /** What is due now: reads every marketplace again; `stopped` when nothing may be changed in this home. */
  pending(home: string, compareOnly?: boolean): Promise<Pending>;
  /** The calls an update makes, as the Plugins page makes them (an update without the reinstall route: see plugins.update; a plugin's items read again), and the install a tool new here is owed. */
  api: Required<Pick<PlanApi, 'update' | 'install' | 'items'>>;
  /** These tools are no longer new here: on the plugins record's `tools` from now on (marketplaces.ts noteJoined). */
  noteJoined(tools: HarnessId[], home: string): Promise<void>;
  /** Every home's record as last saved, if the file is there and can be read. */
  load(): Promise<UpdatesRecord[] | undefined>;
  save(records: UpdatesRecord[]): Promise<void>;
  log(line: string): void;
  /** The view changed. `news`: this check updated something, or else an update failed that the note doesn't already say. */
  changed(view: PluginUpdatesView, news?: 'updated' | 'failed'): void;
  completed?(batch: PluginUpdateBatch): Promise<void>;
  now(): number;
  /** The time between checks (CHECK_EVERY_MS, shorter in tests). */
  every: number;
}

const keyOf = (op: Pick<PluginOp, 'source' | 'plugin' | 'tool'>) => `${op.source}\u0000${op.plugin}\u0000${op.tool}`;

/** How long after its last try a failed update waits: one check's time, doubled with each try, up to a day. */
export const retryAfter = (tries: number, every: number) => Math.min(RETRY_CAP_MS, every * 2 ** Math.max(0, tries - 1));

export function autoUpdates(host: AutoUpdateHost) {
  // Only updates run by themselves, and the installs a tool new here is owed: nothing here uninstalls or switches a skill.
  const never = async () => ({ stopped: 'Only updates and installs run by themselves.', reports: [] });
  const api: PlanApi = { uninstall: never, setSkill: never, ...host.api };
  /** Each home's record, read from the file once. A note, its failures and the time of the last check are about one home's tools. */
  let records: Map<string, UpdatesRecord> | undefined;
  let running: Promise<PluginUpdatesView> | undefined;
  /** Forced retry of the apply queue (check(true), retained for programmatic callers). The UI only calls compare(). */
  let runningAsked = false;
  // Comparisons are deliberately outside the schedule and its retry record. No background operation is
  // dispatched or settled, even if new tools or previously failed updates appear in the comparison.
  let comparison: { home: string; checked: NonNullable<PluginUpdatesView['checked']> } | undefined;

  async function completed(batch: PluginUpdateBatch) {
    try { await host.completed?.(batch); }
    catch (error) { host.log('The plugin outcome couldn’t be recorded. ' + String(error)); }
  }

  async function compare(): Promise<PluginUpdatesView & { compared?: PluginsView }> {
    const home = host.home();
    if (!home) return shown();
    await recordFor(home);
    const pending = await host.pending(home, true);
    if (host.home() !== home) return shown();
    const { ops, unread, compared, stopped } = pending;
    const available = new Set(ops.filter(op => !op.newHere).map(op => op.source + '\0' + op.plugin)).size;
    comparison = { home, checked: { trigger: 'compare', at: host.now(), updated: 0, failed: 0, available,
      waiting: ops.filter(op => op.newHere).length, unread, ...(stopped ? { stopped } : {}) } };
    await completed({ home, at: comparison.checked.at, trigger: 'compare', ops, done: [], unread, stopped, available, waiting: comparison.checked.waiting });
    return { ...shown(), compared };
  }

  async function recordFor(home: string): Promise<UpdatesRecord> {
    records ??= new Map(((await host.load().catch(() => undefined)) ?? []).filter(saved => typeof saved?.home === 'string').map(saved => [saved.home, saved]));
    if (!records.has(home)) records.set(home, { home, updated: [], failures: [] });
    return records.get(home)!;
  }

  const shown = (): PluginUpdatesView => {
    const mine = records?.get(host.home() ?? ''), open = (mine?.failures ?? []).filter(failure => !failure.closed), failedAdvice = staleMarketplaceNotes(open);
    return { on: host.on(), paused: host.paused(), checking: !!running, checked: comparison && comparison.home === host.home() ? comparison.checked : mine?.checked, updated: mine?.updated ?? [],
      failed: open.map(({ at, source, plugin, text, manual }) => ({ at, source, plugin, text, ...(manual ? {} : { again: true as const }) })), ...(failedAdvice.length ? { failedAdvice } : {}), first: !mine?.told };
  };

  /** The check under way, if one is (Quit waits for it while a tool's command runs, so its note is saved). */
  const underWay = (): Promise<unknown> | undefined => running;

  /** The view, with the saved records read if they haven't been yet. */
  async function view(): Promise<PluginUpdatesView> {
    const home = host.home();
    if (home) await recordFor(home);
    return shown();
  }

  /**
   * Saves every home's record, the most recently checked first and no more than HOMES_KEPT of them (a practice copy is a
   * new folder each launch). `news` is `about` one home: told only while that home is still the one open.
   */
  async function save(about?: UpdatesRecord, news?: 'updated' | 'failed') {
    const open = host.home();
    const kept = [...(records?.values() ?? [])].sort((first, second) => Number(second.home === open) - Number(first.home === open) || (second.checked?.at ?? 0) - (first.checked?.at ?? 0)).slice(0, HOMES_KEPT);
    records = new Map(kept.map(saved => [saved.home, saved]));
    await host.save(kept).catch(error => host.log(`plugin updates: the record couldn’t be saved: ${error instanceof Error ? error.message : String(error)}`));
    host.changed(shown(), about && about.home === host.home() ? news : undefined);
  }

  /** How many failures the note still shows: the Settings row counts these, so it never points at a note that was closed. */
  const open = (mine: UpdatesRecord) => mine.failures.filter(failure => !failure.closed).length;

  /**
   * One check. Reads what is due, leaves out failed updates still waiting for their next try (`asked`: a check the person
   * asked for tries them all), runs the rest, and keeps what happened. Two checks never run at once: a second waits for the
   * first's answer, and one the person asked for while a scheduled one runs is made after it, so it does try them all.
   */
  function check(asked = false): Promise<PluginUpdatesView> {
    if (running) return asked && !runningAsked ? running.then(() => check(true)) : running;
    runningAsked = asked;
    running = run(asked).finally(() => { running = undefined; }).then(() => { const view = shown(); host.changed(view); return view; });
    return running;
  }

  async function run(asked: boolean): Promise<void> {
    const home = host.home();
    if (!home) return;
    // This home's record, held through the whole check: a home switched meanwhile never gets this check's results, and never loses them.
    const mine = await recordFor(home);
    host.changed(shown());
    const at = host.now();
    let due: Pending;
    try { due = await host.pending(home); } catch (error) {
      host.log(`plugin updates: the marketplaces couldn’t be read: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      due = { stopped: 'The marketplaces couldn’t be read. The log file says why.', ops: [], unread: [], unreadSources: [] };
    }
    // The home was switched while the marketplaces were read: what is due was worked out for the other one.
    if (host.home() !== home) return;
    if (comparison?.home === home) comparison = undefined;
    if (due.stopped) {
      host.log(`plugin updates: not checked: ${due.stopped}`);
      mine.checked = { at, updated: 0, failed: open(mine), unread: [], stopped: due.stopped };
      await save();
      return;
    }
    // A failure whose update is no longer due is settled (updated by hand, uninstalled, the marketplace moved back or was
    // taken off the list): unless its marketplace couldn't be read just now, which says nothing about its plugins.
    mine.failures = mine.failures.filter(failure => due.unreadSources.includes(failure.source) || due.ops.some(op => keyOf(op) === failure.key));
    const waits = (op: DueUpdate) => {
      const failure = mine.failures.find(known => known.key === keyOf(op));
      return !!failure && failure.offered === op.offered && (!!failure.manual || (!asked && at < failure.at + retryAfter(failure.tries, host.every)));
    };
    // The installs a tool new here is owed run only while plugins change by themselves here (the switch on, Automatic sync on);
    // until then the tool stays off the plugins record's `tools`, and its plugins' pages say what waits.
    const auto = host.on() && !host.paused();
    const ops = due.ops.filter(op => (auto || !op.newHere) && !waits(op));
    host.log(`plugin updates: checked${due.unread.length ? ` (couldn’t read ${due.unread.join(', ')})` : ''}: ${due.ops.length} due${due.ops.length > ops.length ? `, ${due.ops.length - ops.length} waiting` : ''}`);
    const { done, stopped, stoppedStep } = await runPlan(ops, api, home);
    if (stopped) host.log(`plugin updates: stopped: ${stopped}`);
    // A tool new here is new for this one check: it joins the record's `tools` whatever its installs came to. One that didn't
    // go in is said in the note, and on the plugin's page, where its tool's box puts it in; nothing tries it again by itself.
    const joined = auto && !stopped ? due.newTools ?? [] : [];
    if (joined.length) await host.noteJoined(joined, home).catch(error => host.log(`plugin updates: the plugins record couldn’t be saved: ${error instanceof Error ? error.message : String(error)}`));
    // The version before's selections that waited (`seenTools`, `waiting`, `joins`) were read by this check's plugins record
    // (its first read: waitedBefore); once a check of this home has run through, they are not written again.
    if (!stopped) { const old = mine as UpdatesRecord & Partial<Record<'seenTools' | 'waiting' | 'joins', unknown>>; delete old.seenTools; delete old.waiting; delete old.joins; }
    const news = keep(mine, ops, done, at);
    if (ops.length && (stopped || done.some(step => !step.report.skipped))) {
      await completed({ home, at, trigger: 'automatic', ops, done, unread: due.unread, stopped, ...(stoppedStep ? { stoppedStep } : {}) });
    }
    mine.checked = { at, updated: done.filter(entry => succeeded(entry.report) && entry.report.changed).length, failed: open(mine), unread: due.unread, ...(due.offline ? { offline: true as const } : {}), ...(stopped ? { stopped, partway: true as const } : {}) };
    await save(mine, news);
  }

  /**
   * Keeps what a check came to: the note's lines for what changed, and each failure with its count of tries. Says what is news:
   * something went in or was updated, also when another failed in the same check.
   */
  function keep(mine: UpdatesRecord, ops: DueUpdate[], done: PluginDone[], at: number): 'updated' | 'failed' | undefined {
    const changed = done.filter(entry => succeeded(entry.report) && (entry.report.changed || entry.report.notes?.length));
    const newHere = (entry: PluginDone) => ops.some(op => op.newHere && keyOf(op) === keyOf(entry) && op.action === entry.action);
    // The words the Plugins page uses, one line per plugin, as read afterwards (Settings says an update can't be undone); a note
    // (a server the update couldn't turn off again, say) is a line of its own to read. An install says why it happened: nobody clicked it.
    const said = (entries: PluginDone[], why = '') => resultLines(entries, false, { after: true }).map(line => {
      const reloads = line.ok ? entries.filter(step => step.source === line.source && step.plugin === line.plugin && step.report.changed)
        .flatMap(step => step.report.reloads ?? []) : [];
      return { at, source: line.source, plugin: line.plugin, text: line.ok ? line.text + why : line.text,
        ...(reloads.length ? { reloads } : {}), ...(line.ok ? {} : { warn: true as const }) };
    });
    const lines = [...said(changed.filter(entry => !newHere(entry))), ...said(changed.filter(newHere), ' (new here; the plugin is on)')];
    mine.updated = [...mine.updated, ...lines].slice(-NOTE_LINES);
    let failedNew = false;
    for (const entry of done) {
      const key = keyOf(entry);
      const before = mine.failures.find(failure => failure.key === key);
      mine.failures = mine.failures.filter(failure => failure.key !== key);
      if (succeeded(entry.report) || entry.report.skipped) continue;
      const offered = ops.find(op => keyOf(op) === key)?.offered;
      // The tool's own words usually name it; where they don't, its name goes first. A tool new here is new for one check only.
      const once = ops.some(op => op.newHere && keyOf(op) === key && op.action === entry.action);
      const said = entry.report.message.includes(names[entry.tool]) ? entry.report.message : `${names[entry.tool]}: ${entry.report.message}`;
      const text = once ? `${said} It isn’t tried again by itself: ticking that tool on the plugin’s page puts it in.` : said;
      // A note the person closed stays closed while the same update fails for the same reason.
      const closed = !!before?.closed && before.text === text && before.offered === offered;
      if (!closed) failedNew = true;
      mine.failures.push({ key, source: entry.source, ...(entry.marketName ? { marketName: entry.marketName } : {}), plugin: entry.plugin, tool: entry.tool, ...(offered ? { offered } : {}), text, at, tries: (before && before.offered === offered ? before.tries : 0) + 1, ...(closed ? { closed } : {}), ...(entry.report.kept || once ? { manual: true as const } : {}), ...(entry.report.staleMarketplace ? { staleMarketplace: true as const } : {}) });
    }
    return lines.length ? 'updated' : failedNew ? 'failed' : undefined;
  }

  /**
   * The schedule's turn (main calls it every few minutes, so a computer that slept through a check's time checks soon after
   * it wakes): a check, when the switch is on, Automatic sync is too, and the last check in this home is long enough ago.
   * One that reached no Git marketplace, or stopped partway through its updates, is made again sooner. (A home where
   * nothing may be changed is looked at again at the usual time.)
   */
  async function tick(): Promise<void> {
    const home = host.home();
    if (!host.on() || host.paused() || running || !home) return;
    const last = (await recordFor(home)).checked;
    if (last && host.now() - last.at < (last.offline || last.partway ? Math.min(host.every, SOON_MS) : host.every)) return;
    await check();
  }

  /**
   * The person changed a plugin in these tools on its page, and it worked (an update, an uninstall): what failed there
   * before is settled now, not at the next check.
   */
  async function settled(source: string, plugin: string, tools: string[]): Promise<void> {
    const home = host.home();
    if (!home) return;
    const mine = await recordFor(home);
    if (comparison?.home === home && !comparison.checked.changedSince) {
      comparison.checked = { ...comparison.checked, changedSince: true };
      host.changed(shown());
    }
    const left = mine.failures.filter(failure => !(failure.source === source && failure.plugin === plugin && tools.includes(failure.tool)));
    if (left.length === mine.failures.length) return;
    mine.failures = left;
    if (mine.checked) mine.checked = { ...mine.checked, failed: open(mine) };
    await save();
  }

  /**
   * Closes one half of the note: what was updated is no longer listed, or the failures shown now are not shown again while
   * they stay the same. Either way the person has seen a note, so later ones no longer say that this is new.
   */
  async function close(what: 'updated' | 'failed'): Promise<PluginUpdatesView> {
    const home = host.home();
    if (!home) return shown();
    const mine = await recordFor(home);
    mine.told = true;
    if (what === 'updated') mine.updated = [];
    else for (const failure of mine.failures) failure.closed = true;
    if (mine.checked) mine.checked = { ...mine.checked, failed: open(mine) };
    await save();
    return shown();
  }

  /**
   * A managed tool turned up in the open home, or was managed again: with plugins changing by themselves, a check now rather
   * than at the schedule's next turn, so it gets each On plugin not kept out of it soon.
   */
  async function toolJoined(): Promise<void> {
    if (host.home() && host.on() && !host.paused() && !running) await check();
  }

  /**
   * The installs the version before waited to make in a tool new here (its record's `waiting`, which this version no longer
   * writes), in the open home: the plugins record's first read leaves those tools out of `except` (pluginrecord.ts firstRecord).
   */
  async function waitedBefore(): Promise<WaitedBefore[]> {
    const home = host.home();
    const waiting = home ? (await recordFor(home) as UpdatesRecord & { waiting?: unknown }).waiting : undefined;
    return (Array.isArray(waiting) ? waiting : []).filter((wait): wait is WaitedBefore => typeof wait?.tool === 'string' && typeof wait.source === 'string' && typeof wait.plugin === 'string');
  }

  return { view, compare, check, tick, close, settled, underWay, toolJoined, waitedBefore };
}
