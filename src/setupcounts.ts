// First setup's counts and decisions, pure (no DOM), for the page that asks (firstsetup.ts) and for Settings' row: whether the open
// home is asked the question (asksNow), what Yes would do now (whatYesDoes), the complete partitioned pre-enablement summary
// (setupSummary: ready items, differing-copy conflicts, standalone plugin items, stopped-kind items on hold, and left-as-is items
// with their rule reasons) and which found items wait for a choice of copy (waitingForChoice), each read from the take-in table's
// rule column as each kind's view gives it (library.ts takeInAnswer through librarypass.ts takeInAnswers), excluding any live
// library item (such as a source's Off item), the same look the pass then uses; and the walkthrough's place (walkPlace) and what
// its "Use the latest for the rest" did (latestDone). tests/firstsetup.test.ts holds them to what the pass does.
import { kindSource } from './itemrow.ts';
import type { LeftFound } from './library.ts';
import { inLibrary } from './libraryrow.ts';
import { pageRows } from './pluginrows.ts';
import { partOfPage, samePart } from './pluginstatus.ts';
import { heldKinds } from './presence.ts';
import type { HarnessId, HomeView, LibraryFacts, PassResult } from './types.ts';
import { andList } from './words.ts';

/** The pages that list items (app.ts PageKind, written here so this module needs no page). */
type PageKind = 'skills' | 'mcp' | 'agents';

/**
 * Whether the home is asked first setup's question now: never answered (types.ts SyncView syncEverything absent), a tool managed
 * (with none, the Overview points to Harnesses instead), and writable by this build (not preview only, its record whole). In a home that waits for Resume, Resume comes first (`resume`), and the question after it.
 */
export function asksNow(home: HomeView): 'question' | 'resume' | undefined {
  const { syncEverything, managed, access, gate } = home.sync;
  if (syncEverything !== undefined || !managed.length || !access.allowed || gate.state === 'stopped') return undefined;
  return gate.state === 'needs-resume' ? 'resume' : 'question';
}

/** The library kinds, in the pages' order. */
export const KINDS: PageKind[] = ['skills', 'mcp', 'agents'];

/** The kinds whose found items Yes can take in now. */
export const setupKinds = (home: HomeView) => KINDS.filter(kind => home.sync.access.allowed && home[kind].gate.state !== 'stopped');

/** A found item that waits for a choice of copy. `latest`: a tool holding its latest copy (library.ts latestCopy), and that content. */
export interface Waiting { kind: PageKind; key: string; name: string; latest?: { tool: HarnessId; hash: string } }

/** Exhaustive display order for every rule leave reason from library.ts takeInAnswer. */
const leftReasonOrder: Record<LeftFound, true> = {
  deleted: true,
  'switched-off': true,
  'held-back': true,
  'no-copy': true,
  settling: true,
  'choice-changed': true,
};
const LEFT_REASONS = Object.keys(leftReasonOrder) as LeftFound[];

/** One item classified in first setup's pre-enablement summary. */
export interface SetupItem {
  kind: PageKind;
  key: string;
  name: string;
  /** Compatible managed tools that lack a copy and would receive one when added (ready items). */
  to?: HarnessId[];
  /** Standalone plugin name (only-from-plugins items). */
  plugin?: string;
  /** Why Add found items automatically leaves this found item as is (left-as-is items). */
  leave?: LeftFound;
}

/**
 * Complete partitioned summary of found items and standalone plugin items for first setup: every counted item lands in exactly one
 * bucket (`ready`, `choosing`, `fromPlugins`, `onHold`, or `left`), so `found` is their sum and `leftByReason` sums to `left.length`.
 */
export interface SetupSummary {
  held: PageKind[];
  found: number;
  ready: SetupItem[];
  to: HarnessId[];
  choosing: Waiting[];
  fromPlugins: SetupItem[];
  onHold: SetupItem[];
  stoppedKinds: PageKind[];
  left: SetupItem[];
  leftByReason: { reason: LeftFound; count: number }[];
  sharedNames: number;
}

/** Own library entry lookup safe against prototype keys such as `constructor` or `__proto__` on structured-cloned views. */
const ownLibrary = <T>(library: Record<string, T>, key: string): T | undefined =>
  (Object.hasOwn(library, key) ? library[key] : undefined);

/** Genuine found facts of `kind` (never a live library item such as a source's Off item), sorted as tables list them. */
function foundFactsOf(home: HomeView, kind: PageKind) {
  const { facts, library, tools } = kindSource(home, kind);
  return {
    tools,
    facts: facts
      .filter(fact => !inLibrary(ownLibrary(library, fact.key)) && !!fact.takeInAnswers)
      .sort((first, second) => first.key.replace(/^\./, '').localeCompare(second.key.replace(/^\./, ''))),
  };
}

/** Compatible managed tools that lack a copy of `fact` and would receive one when taken in (library.ts decide skips unseen). */
const missingTools = (fact: LibraryFacts, tools: readonly HarnessId[]) =>
  tools.filter(tool => !fact.copies[tool] && !fact.plugin?.[tool] && !fact.cannot[tool] && !fact.anotherWay?.[tool] && !fact.unseen?.[tool]);

/** One waiting item from a found fact whose take-in rule waits for a choice of copy. */
function waitingItem(kind: PageKind, fact: LibraryFacts, tools: readonly HarnessId[]): Waiting | undefined {
  const rule = fact.takeInAnswers?.rule;
  if (!rule || !('wait' in rule)) return undefined;
  // The copy question offers no tool that can't take the item (matrix.ts compareChoices): nor does the latest.
  const tool = tools.find(each => rule.latest && (fact.copies[each] ?? fact.linkedCopies?.[each])?.hash === rule.latest && !fact.cannot[each]);
  return { kind, key: fact.key, name: fact.name, ...(tool ? { latest: { tool, hash: rule.latest! } } : {}) };
}

/**
 * Every found item that waits for a choice of copy as Synchronize everything leaves it (the take-in table's rule column, so not
 * a plugin's part), in the pages' order: skills, MCP servers, agents, each by name as its table lists it.
 */
export function waitingForChoice(home: HomeView): Waiting[] {
  const held = new Set(heldKinds(home));
  return setupKinds(home).filter(kind => held.has(kind)).flatMap(kind => {
    const { facts, tools } = foundFactsOf(home, kind);
    return facts.flatMap(fact => {
      const item = waitingItem(kind, fact, tools);
      return item ? [item] : [];
    });
  });
}

/** A found item taken out of Central Knot earlier, and whether its copies differ, so a click's Add asks which (its click answer waits). */
export interface TakenOut { kind: PageKind; key: string; name: string; differs: boolean }
/**
 * The found items the rule leaves for good because Central Knot holds them as deleted (the take-in table's rule column, `deleted`):
 * taken out earlier, by Delete or by an Undo of their take-in, and not added by themselves again, each split by what a click's
 * Add would answer (its click column). Settings counts and lists them, Add on each that doesn't differ, so "nothing would be
 * added" beside a page full of found items says why.
 */
export const takenOutEarlier = (home: HomeView): TakenOut[] => KINDS.flatMap(kind => foundFactsOf(home, kind).facts.flatMap(fact => {
  const answers = fact.takeInAnswers!;
  return 'leave' in answers.rule && answers.rule.leave === 'deleted' ? [{ kind, key: fact.key, name: fact.name, differs: 'wait' in answers.click }] : [];
}));

/**
 * What Yes would do now, counted from setupSummary's single take-in rule pass: the items it takes in, the tools that get one
 * (a tool with no copy that can take it, is readable, and has it no other way), and the items that wait for a choice of copy.
 */
export function whatYesDoes(home: HomeView) {
  const summary = setupSummary(home);
  return { takes: summary.ready.length, to: summary.to, choosing: summary.choosing.length };
}

/**
 * Partitioned pre-enablement summary for first setup: every found item of a held kind (excluding live library items) and every
 * standalone plugin row is placed into exactly one bucket from the single take-in rule decision (`takeInAnswers.rule`).
 */
export function setupSummary(home: HomeView): SetupSummary {
  const held = heldKinds(home), readyKinds = new Set(setupKinds(home));
  const ready: SetupItem[] = [], choosing: Waiting[] = [], fromPlugins: SetupItem[] = [], onHold: SetupItem[] = [], left: SetupItem[] = [];
  const stoppedKinds: PageKind[] = [];
  let sharedNames = 0;
  for (const kind of held) {
    const { facts, tools } = foundFactsOf(home, kind);
    const pluginRows = pageRows(home, kind).rows, partKind = partOfPage[kind];
    if (pluginRows.length) {
      sharedNames += facts.filter(fact => pluginRows.some(row => samePart(row, { kind: partKind, name: fact.name || fact.key }))).length;
      for (const row of pluginRows) fromPlugins.push({ kind, key: row.key, name: row.name, plugin: row.plugin });
    }
    if (!readyKinds.has(kind)) {
      if (facts.length && home[kind].gate.state === 'stopped') stoppedKinds.push(kind);
      for (const fact of facts) onHold.push({ kind, key: fact.key, name: fact.name });
      continue;
    }
    for (const fact of facts) {
      const rule = fact.takeInAnswers!.rule;
      if ('take' in rule) ready.push({ kind, key: fact.key, name: fact.name, to: missingTools(fact, tools) });
      else if ('wait' in rule) choosing.push(waitingItem(kind, fact, tools)!);
      else left.push({ kind, key: fact.key, name: fact.name, leave: rule.leave });
    }
  }
  const to = home.sync.managed.filter(tool => ready.some(item => item.to?.includes(tool)));
  const leftByReason = LEFT_REASONS
    .map(reason => ({ reason, count: left.filter(item => item.leave === reason).length }))
    .filter(entry => entry.count > 0);
  const found = ready.length + choosing.length + fromPlugins.length + onHold.length + left.length;
  return { held, found, ready, to, choosing, fromPlugins, onHold, stoppedKinds, left, leftByReason, sharedNames };
}

// ---------- The walkthrough ----------

/** An item's place in the walkthrough: its kind and key. */
export const walkId = (item: Waiting) => `${item.kind}:${item.key}`;

/**
 * Where the walkthrough is among the items that wait (`list`: waitingForChoice), given those it passed in this window (`passed`:
 * a copy chosen, or skipped): the item it is at (the first that waits and was not passed), the items left, and its place ("2 of 7").
 */
export function walkPlace(list: Waiting[], passed: readonly string[]) {
  const left = list.filter(item => !passed.includes(walkId(item)));
  return { at: left[0] as Waiting | undefined, left, number: passed.length + 1, of: passed.length + left.length };
}

/** What Use the latest's hover promises about Undo (shared by Settings and the walkthrough). */
export const bulkUndoNote = (dated: number) => (dated > 1 ? ` You can undo all ${dated} at once.` : dated === 1 ? ' You can undo it.' : '');

/**
 * What "Use the latest for the rest" did, item by item, from each kind's pass (`sent`) and what still waits after (`still`): the items
 * whose latest copy was taken in; those with no dates to go by, skipped; and each dated one still waiting, by what its pass said.
 */
export function latestDone(dated: Waiting[], undated: Waiting[], sent: { kind: PageKind; result: PassResult }[], still: Waiting[]): { text: string; warn: boolean } {
  const names = (list: Waiting[]) => andList(list.map(item => item.name)), waiting = dated.filter(item => still.some(other => walkId(other) === walkId(item)));
  const used = dated.length - waiting.length, said = (item: Waiting) => sent.find(each => each.kind === item.kind)?.result;
  // Why each still waits: its kind's pass stopped, its copy changed since (asked again), or what its pass said of it.
  const why = (item: Waiting) => { const result = said(item), own = result?.results.find(each => each.item === item.name && (each.unchanged || each.outcome !== 'written'));
    return result?.stopped ?? (own?.chooseAgain ? 'again' : own?.message ?? 'again'); };
  const again = waiting.filter(item => why(item) === 'again'), others = waiting.filter(item => why(item) !== 'again');
  const text = [`Used the latest copy for ${used} ${used === 1 ? 'item' : 'items'}.`,
    undated.length ? `Skipped ${undated.length} with no dates to go by (${names(undated)}): ${undated.length === 1 ? 'it stays' : 'they stay'} found, and ${undated.length === 1 ? 'its row asks' : 'each row asks'} which copy.` : '',
    again.length ? `${names(again)} changed meanwhile, so ${again.length === 1 ? 'it is' : 'they are'} asked again.` : '',
    ...others.map(item => `${item.name} wasn’t chosen: ${why(item)}`)].filter(Boolean).join(' ');
  return { text, warn: waiting.length > 0 };
}
