// Plugins: the steps one click runs, their order, their words and their way back: for the Plugins page's clicks
// (pluginstate.ts applyPluginOps), a plugin's one switch (marketplaces.ts turn), the item lists' switches (app.ts) and the
// automatic updates (pluginupdates.ts). What a switch owes each tool is pluginrecord.ts's. Also the item lists' scratch for one
// click (PluginDraft). Pure functions over plain data, so a run can be read, tested and changed without the page or the engine.
import { ownSettingsWords, partWords, toolSaid, versionDiffers } from './pluginstatus.ts';
import { takesPlugins } from './presence.ts';
import type { ItemKind } from './library.ts';
import type { ItemState } from './pluginlibrary.ts';
import type { PluginEntry } from './pluginrecord.ts';
import type { ActionReport, HarnessId, PartRef, PluginActionResult } from './types.ts';
import { andList, byToolOrder, leftOutSentence, sentence, toolNames as names } from './words.ts';

/**
 * Install, update or uninstall a plugin, turn one of its skills (ENB-06: skill-off, skill-on) or one of its MCP servers or
 * agents (part-off, part-on) off or back on, or turn the whole plugin off or back on in the tool's own settings (plugin-off,
 * plugin-on), in one tool. The Plugins page's clicks run update and a skill's switch; a plugin's switch runs install, plugin-on
 * and plugin-off; `remove` is Uninstall… in one tool (marketplaces.ts turn `uninstall`) and the Undo of a fresh install
 * (uninstalling a cached copy, or turning a live Copilot CLI copy off in marketplaces.ts undoTurn). The four items actions
 * (isItems) are a plugin's items in Pi, OpenCode and Antigravity (pluginlibrary.ts).
 */
export type PluginAction = 'install' | 'update' | 'remove' | 'skill-off' | 'skill-on' | 'part-off' | 'part-on' | 'plugin-off' | 'plugin-on'
  | 'install-items' | 'remove-items' | 'update-items' | 'items-back' | 'cleanup-items';
/** A run on a plugin's items in Pi, OpenCode and Antigravity (pluginlibrary.ts), which an Undo reverses by their states (items-back), never by an opposite step. */
export const isItems = (action: PluginAction) => action === 'install-items' || action === 'remove-items' || action === 'update-items' || action === 'items-back';
/** One tool's change for one plugin from one marketplace. */
export interface PluginOp {
  /** The marketplace as added (its address). */
  source: string;
  /** The name its catalog gives it, as the tools write plugin@marketName. */
  marketName: string;
  plugin: string;
  tool: HarnessId;
  action: PluginAction;
  /** The skill a skill-off or skill-on switches, by its name. */
  skill?: string;
  /** The MCP server or agent a part-off or part-on switches, by its name in the plugin. */
  part?: PartRef;
  /**
   * On a plugin-on: chosen so that single items of a plugin that is off came on, its other items held off (pluginswitch.ts),
   * not by a click on something that takes the whole plugin. Once those items are all off again the choice has no reason left.
   */
  forItems?: true;
  /** On a `remove` op: undoing a fresh install of Copilot CLI's live copy turns it off, kept installed, rather than uninstalling it (plugins.ts install, marketplaces.ts undoTurn). */
  keptOff?: true;
  /** On an `install` that undoes an uninstall: the uninstall deleted settings the tool kept for it (InstallState ownSettings), which stay deleted (`unknown` when its settings couldn't be read). */
  deleted?: true | 'unknown';
  /** On an `install` that undoes an uninstall: the version the tool had before uninstall, so Undo names the restored version only when both are known and differ. */
  wasVersion?: string;
  /** For items-back: each item as it was before the switch (pluginlibrary.ts ItemState). */
  items?: ItemState[];
  /** For items-back: a Put only's (pluginlibrary.ts onlyRun). */
  alone?: true;
  /**
   * The one step of the Undo of an Off from a tool's own page (PluginTurn `tool-off`, marketplaces.ts turn), in its `tool` alone:
   * a plugin-on (the tool's own setting), which puts back no plugins record, since its Off wrote none; or an items-back.
   */
  toolOff?: true;
  /**
   * For items-back: the one tool its turn's items run wrote in (marketplaces.ts turn), where its Undo writes too (itemsBack
   * `writeIn`); always its own `tool`, named alone in `tools` (main's check: marketplaces.ts isHeld).
   */
  writeIn?: HarnessId;
  /** For items-back: the tools its turn reported on (marketplaces.ts turn), which its Undo reports on; none: every tool with no installer. */
  tools?: HarnessId[];
  /** On a fresh whole-On items-back op: inert main-issued handle for created Library items; only the catalog Undo closure activates it via cleanup-items. */
  created?: string;
  /** On a cleanup-items op: opaque main-issued handle requesting guarded removal of fresh Library items created by that turn. */
  cleanup?: string;
}
/** One line of a run's result: a plugin and what happened to it ("installed in Codex"), or one tool's failure. */
export interface ResultLine {
  source: string;
  plugin: string;
  /** Set on a skill switch's line: its text starts with the skill's name. */
  skill?: string;
  /** Set on an MCP server's or agent's switch's line: its text starts with what it is and its name. */
  part?: PartRef;
  /** Set on a single-item placement's line (Put only), keeping isolated sibling results distinct in one run. */
  only?: OnlyRun;
  /** The tool that failed (or was stopped for), when known on a failed line (pluginspage.ts failureLead). */
  tool?: HarnessId;
  /** Set on a failed install whose tool's readable marketplace copy lacked the plugin (`marketName`: marketplace title). */ staleMarketplace?: true; marketName?: string;
  ok: boolean;
  text: string;
  /** The same with three or more tools counted, not named ("installed in 3 tools"), for a narrow place; a skill's tools are always named. */
  short: string;
}
/** What one op did, as its tool reported it. */
export interface PluginDone extends PluginOp { report: ActionReport }

/** One click's choices while the item lists work them out (pluginswitch.ts), keyed by marketplace source, plugin and tool. Nothing here has run. */
export type PluginDraft = Map<string, PluginOp>;

/** A failure for each tool of a step that could not run at all, so the report says so and Undo leaves it alone. */
export const failedFor = (tools: HarnessId[], message: string): ActionReport[] => tools.map(tool => ({ tool, outcome: 'failed', message, runs: [] }));

/** One plugin in one marketplace: two marketplaces may both offer a plugin with the same name. */
export const pluginKey = (source: string, plugin: string) => `${source}\u0000${plugin}`;
/** What names one choice among a tool's for a plugin: the plugin's own change by nothing, a switch by its skill, MCP server or agent. */
type OpSlot = Pick<PluginOp, 'source' | 'plugin' | 'tool' | 'skill' | 'part'> & { action?: PluginAction };
/** A plugin's own change in a tool, and the switch of each of its skills, MCP servers and agents there, are separate choices. */
const opKey = (op: OpSlot) => `${pluginKey(op.source, op.plugin)}\u0000${op.tool}\u0000${op.action === 'cleanup-items' ? CLEANUP_SLOT : isWhole(op.action) ? WHOLE_SLOT : switchSlot(op)}`;
/** Exact identity of one reversal or run step (action + switch target + items-back payload/cleanup handle), so distinct steps on one plugin/tool never collide in notUndone or unreachedOps. */
const itemStep = (op: PluginOp) => (op.action === 'items-back'
  ? `${(op.items ?? []).map(s => `${s.kind}:${s.key}:${s.placedIn ?? ''}:${s.entry ?? ''}`).sort().join('\u0002')}\u0003${op.alone ? '1' : ''}\u0003${op.created ?? ''}\u0003${op.writeIn ?? ''}`
  : op.action === 'cleanup-items' ? (op.cleanup ?? '') : '');
const stepKey = (op: PluginOp, tool: HarnessId = op.tool) => `${pluginKey(op.source, op.plugin)}\u0000${tool}\u0000${op.action}\u0000${switchSlot(op)}\u0000${itemStep(op)}`;
/** An item's switch's place among a tool's choices: a skill's name, or for an MCP server or agent its kind and name (no skill's name starts so). */
const switchSlot = (op: Pick<PluginOp, 'skill' | 'part'>) => (op.part ? `\u0001${op.part.kind}\u0000${op.part.name}` : op.skill ?? '');
/** The whole plugin's switch's place among a tool's choices: no skill has this name. */
const WHOLE_SLOT = '\u0001whole';
/** Guarded Library-record cleanup slot, kept distinct from same-tool item ops so completion never collides. */
const CLEANUP_SLOT = '\u0001cleanup';
/** Whether an action is the whole plugin's own switch. */
export const isWhole = (action?: PluginAction) => action === 'plugin-on' || action === 'plugin-off';
/** Whether a plugin key (or a key made from one) belongs to this marketplace. */
export const forSource = (key: string, source: string) => key.startsWith(`${source}\u0000`);

/** In an item-page click's draft: the switch chosen for one skill of a plugin in a tool, if one is. */
export const chosenSkill = (draft: PluginDraft, source: string, plugin: string, tool: HarnessId, skill: string) => draft.get(opKey({ source, plugin, tool, skill }))?.action;
/** In an item-page click's draft: the switch chosen for one MCP server or agent of a plugin in a tool, if one is. */
export const chosenPart = (draft: PluginDraft, source: string, plugin: string, tool: HarnessId, part: PartRef) => draft.get(opKey({ source, plugin, tool, part }))?.action;
/** In an item-page click's draft: the whole plugin's switch chosen in a tool, if one is: the choice itself, and its action. */
export const wholeChoice = (draft: PluginDraft, source: string, plugin: string, tool: HarnessId) => draft.get(opKey({ source, plugin, tool, action: 'plugin-on' }));
export const chosenWhole = (draft: PluginDraft, source: string, plugin: string, tool: HarnessId) => wholeChoice(draft, source, plugin, tool)?.action;

/** Takes one choice back out of the draft. */
export const clear = (draft: PluginDraft, op: OpSlot) => { draft.delete(opKey(op)); };

/** Adds one choice to the draft, in place of any other in its place. */
export function choose(draft: PluginDraft, op: PluginOp): void {
  draft.set(opKey(op), op);
}

/** One step of a run: one tool command, apart from an install or update, which runs for every tool chosen at once. */
export interface Step { source: string; marketName: string; plugin: string; action: PluginAction; tools: HarnessId[]; skill?: string; part?: PartRef }

/**
 * Runs in a fixed, readable order: per plugin, installs first, then updates (each one command per tool set), then each
 * item's own switch (a skill's, an MCP server's, an agent's), then the whole plugin's switches (so a plugin turned on for one
 * item has its other items off before it loads), then removals, tool by tool.
 */
export function batches(ops: PluginOp[]): Step[] {
  const out: Step[] = [];
  const plugins = [...new Map(ops.map(op => [pluginKey(op.source, op.plugin), op])).values()];
  const one = (op: PluginOp): Step => ({ source: op.source, marketName: op.marketName, plugin: op.plugin, action: op.action, tools: [op.tool], ...(op.skill ? { skill: op.skill } : {}), ...(op.part ? { part: op.part } : {}) });
  for (const first of plugins) {
    const mine = ops.filter(op => op.source === first.source && op.plugin === first.plugin);
    for (const action of ['install', 'update', 'install-items', 'update-items'] as const) {
      const tools = mine.filter(op => op.action === action).map(op => op.tool);
      if (tools.length) out.push({ source: first.source, marketName: first.marketName, plugin: first.plugin, action, tools });
    }
    out.push(...mine.filter(op => isItemSwitch(op.action)).map(one), ...mine.filter(op => isWhole(op.action)).map(one), ...mine.filter(op => op.action === 'remove').map(one));
  }
  return out;
}

/** Whether an action is one item's own switch: a skill's, an MCP server's or an agent's. */
const isItemSwitch = (action: PluginAction) => action === 'skill-off' || action === 'skill-on' || action === 'part-off' || action === 'part-on';

const OPPOSITE: Partial<Record<PluginAction, PluginAction>> = { install: 'remove', remove: 'install', 'skill-off': 'skill-on', 'skill-on': 'skill-off', 'part-off': 'part-on', 'part-on': 'part-off', 'plugin-off': 'plugin-on', 'plugin-on': 'plugin-off' };

/**
 * The way back: only what this run really changed, reversed, last first (so each Codex skill switch is undone onto the
 * file it wrote, and its earlier bytes come back). "Already installed", failures and unknowns are left alone. An update has
 * no way back (the tools keep no earlier copy to return to), so it is left out; a plugin's items have theirs (items-back).
 */
export const reverse = (done: PluginDone[]): PluginOp[] => opposites(done
  .filter(entry => entry.report.changed && entry.action !== 'update' && !isItems(entry.action))
  .map(({ report, ...op }) => (op.action === 'install' && op.tool === 'copilot-cli' && report.live ? { ...op, keptOff: true as const } : op)));
/** Steps that changed, each turned the other way, last first: a profile's Undo of the steps History kept (profileplan.ts pluginUndo). */
export const opposites = (ops: PluginOp[]): PluginOp[] => ops.map(op => ({ ...op, action: OPPOSITE[op.action]! })).reverse();

/**
 * What a run left behind that nobody asked for: a plugin was to come on with other items held off, the items' switches
 * were written first (so the plugin never loads with them on) and then the plugin's own switch failed. Those held
 * switches, for the caller to put back.
 */
export const strayHolds = (done: PluginDone[]): PluginDone[] => done.filter(entry => (entry.action === 'skill-off' || entry.action === 'part-off') && entry.report.changed
  && done.some(whole => whole.action === 'plugin-on' && !succeeded(whole.report) && whole.source === entry.source && whole.plugin === entry.plugin && whole.tool === entry.tool));

/** A tool did what was asked (installed, updated, uninstalled, turned a skill, an MCP server, an agent or the plugin off or on), whether this run changed it or it already was. */
export const succeeded = (report: ActionReport) => report.outcome !== 'held' && report.outcome !== 'failed' && report.outcome !== 'not-known';

/**
 * One line per plugin (or per skill of it) and outcome, e.g. "document-tools: installed in Claude Code and Codex" or
 * "document-tools: pdf-reader turned off in Codex". What a tool already had is said as such ("already in Codex"), never
 * as a change this run made. An update names the version each tool records now and says plainly that it can't be undone.
 * For an Undo, the verbs say what came back: "removed from" for an install reversed, "reinstalled
 * in" for an uninstall reversed (the marketplace's copy now, which may be newer), "back on in" for a skill turned off. `after`: for a note read later (an update made with
 * nobody watching), without "which can't be undone", which is said before a click.
 */
export function resultLines(ran: PluginDone[], undo = false, { after = false } = {}): ResultLine[] {
  const lines: ResultLine[] = [];
  // A plugin that came on with other items held off (one item turned on in a plugin that was off, pluginswitch.ts) is one
  // line, "turned on in Codex with triage left off", not a line more for each item held.
  const itemSaid = (entry: PluginDone) => (entry.part ? `${partWords[entry.part.kind][0]} ${entry.part.name}` : entry.skill!);
  // (Its Undo is the same the other way round: the plugin is off again, and the items' own switches going back say nothing more.)
  const heldWith = (whole: PluginDone) => (whole.action !== (undo ? 'plugin-off' : 'plugin-on') || !whole.report.changed ? []
    : ran.filter(entry => entry.source === whole.source && entry.plugin === whole.plugin && entry.tool === whole.tool && entry.report.changed
      && (undo ? entry.action === 'skill-on' || entry.action === 'part-on' : entry.action === 'skill-off' || entry.action === 'part-off')));
  const folded = new Set(ran.flatMap(heldWith));
  const done = ran.filter(entry => !folded.has(entry));
  const lineKey = (entry: PluginDone) => `${pluginKey(entry.source, entry.plugin)}\u0000${switchSlot(entry)}`;
  for (const key of new Set(done.map(lineKey))) {
    const mine = done.filter(entry => lineKey(entry) === key);
    const { plugin, source, skill, part } = mine[0]!;
    // A switch's line starts with the item it switched: the skill's name, or "MCP server" or "agent" and its name.
    const item = part ? `${partWords[part.kind][0]} ${part.name}` : skill;
    const named = { ...(skill ? { skill } : {}), ...(part ? { part } : {}) };
    // Tools in the page's column order, so "Codex and Pi" never reads "Pi and Codex" the next time.
    const tools = (outcome: ActionReport['outcome'], changed: boolean) => mine
      .filter(entry => entry.report.outcome === outcome && !!entry.report.changed === changed && !isItems(entry.action) && entry.action !== 'cleanup-items')
      .sort((first, second) => byToolOrder(first.tool, second.tool)).map(entry => names[entry.tool]);
    const [off, on] = part ? ['part-off', 'part-on'] as const : ['skill-off', 'skill-on'] as const;
    const onWith = undo ? [] : mine.filter(entry => heldWith(entry).length);
    // A plugin's items in Pi, OpenCode and Antigravity (pluginlibrary.ts): what each tool has of them now, said apart from installs.
    // Native plugin tools (`takesPlugins`) placing or removing standalone individual items use explicit "compatible/individual items" phrasing so they never read as a whole-plugin install.
    const itemRuns = (outcome: ActionReport['outcome'], changed: boolean, native: boolean) => mine
      .filter(entry => isItems(entry.action) && takesPlugins(entry.tool) === native && entry.report.outcome === outcome && !!entry.report.changed === changed)
      .sort((first, second) => byToolOrder(first.tool, second.tool));
    const items = (outcome: ActionReport['outcome'], changed: boolean, native = false) => itemRuns(outcome, changed, native).map(entry => names[entry.tool]);
    // What putting its items in or taking them out also changed in a tool's own settings (pluginlibrary.ts reportIn's notes) follows.
    const noted = (outcome: ActionReport['outcome'], native = false) => itemRuns(outcome, true, native).flatMap(entry => entry.report.notes ?? []).map(note => `; ${note.replace(/\.$/, '')}`).join('');
    const itemGroups: Group[] = [
      [items('installed', true, false), undo ? `${ITEMS} are back in` : `${ITEMS} were put in`, noted('installed', false)],
      [items('uninstalled', true, false), undo ? `${ITEMS} are out of` : `${ITEMS} were taken out of`, `${undo ? ' again' : ''}${noted('uninstalled', false)}`],
      [items('updated', true, false), `${ITEMS} were updated in`, noted('updated', false)],
      [items('installed', false, false), `${ITEMS} are already in`],
      [items('uninstalled', false, false), `${ITEMS} are already out of`],
      [items('updated', false, false), `${ITEMS} are already up to date in`],
      [items('installed', true, true), undo ? 'individual items are back in' : 'compatible items were put in', noted('installed', true)],
      [items('uninstalled', true, true), undo ? 'individual items are out of' : 'individual items were taken out of', `${undo ? ' again' : ''}${noted('uninstalled', true)}`],
      [items('updated', true, true), 'individual items were updated in', noted('updated', true)],
      [items('installed', false, true), 'compatible items are already in'],
      [items('uninstalled', false, true), 'individual items are already out of'],
      [items('updated', false, true), 'individual items are already up to date in'],
    ];
    const turnedOff = mine.filter(entry => entry.action === 'remove' && entry.report.outcome === 'plugin-off' && !!entry.report.changed)
      .sort((first, second) => byToolOrder(first.tool, second.tool)).map(entry => names[entry.tool]);
    const offAgain = tools('plugin-off', true).filter(tool => !turnedOff.includes(tool));
    const removed = !undo ? mine.find(entry => entry.action === 'remove' && entry.deleted && entry.report.changed) : undefined;
    const groups: Group[] = item
      ? [[tools(off, true), undo ? `${item} off again in` : `${item} turned off in`], [tools(on, true), undo ? `${item} back on in` : `${item} turned on in`],
        [tools(off, false), `${item} already off in`], [tools(on, false), `${item} already on in`]]
      : [...(undo ? reinstalledGroups(mine) : [[tools('installed', true), 'installed in'] as Group]), ...updatedGroups(mine, !after), [tools('updated', false), 'already up to date in'], [tools('uninstalled', true), undo ? 'removed from' : 'uninstalled from', removed && withoutDeleted(removed.tool, removed.deleted!, true)],
        ...(undo ? reinstalledGroups(mine, false) : [[tools('installed', false), 'already in'] as Group]), [tools('uninstalled', false), 'wasn’t installed in'],
        [offAgain, undo ? 'off again in' : 'turned off in'], [turnedOff, 'turned off in'], [tools('plugin-on', true).filter(tool => !onWith.some(entry => names[entry.tool] === tool)), undo ? 'back on in' : 'turned on in'],
        // Past three, the items left off are counted, not named.
        ...onWith.map((entry): Group => { const held = heldWith(entry); return [[names[entry.tool]], 'turned on in', ` with ${held.length > 3 ? `${held.length} items` : andList(held.map(itemSaid))} left off`]; }),
        [tools('plugin-off', false), 'already off in'], [tools('plugin-on', false), 'already on in'], ...itemGroups];
    // An item's switch only ever reaches the few tools that have one, so its tools are always named.
    const said = (counted: boolean) => groups.filter(([list]) => list.length).map(([list, verb, after = '']) => `${verb} ${counted && !item && list.length > 2 ? `${list.length} tools` : andList(list)}${after}`).join('; ');
    if (said(false)) lines.push({ source, plugin, ...named, ok: true, text: said(false), short: said(true) });
    for (const entry of mine.filter(candidate => !succeeded(candidate.report))) {
      const text = entry.action === 'cleanup-items' ? entry.report.message
        : item ? `${names[entry.tool]}, ${item}: ${entry.report.message}` : toolSaid(entry.tool, entry.report.message);
      lines.push({ source, plugin, ...named, ...(entry.action === 'cleanup-items' ? {} : { tool: entry.tool }), ...(entry.report.staleMarketplace ? { staleMarketplace: true as const, marketName: entry.marketName } : {}), ok: false, text, short: text });
    }
    // A note on a step that worked (an update that couldn't turn a server off again, plugins.ts) needs reading, like a failure.
    for (const entry of mine.filter(candidate => succeeded(candidate.report) && candidate.report.notes?.length && !isItems(candidate.action))) {
      const text = `${names[entry.tool]}: ${entry.report.notes!.join(' ')}`;
      lines.push({ source, plugin, tool: entry.tool, ok: false, text, short: text });
    }
  }
  return lines;
}

/** A result group: its tools, the words before them, and any after. */
type Group = [string[], string, string?];
/** How every group of a plugin's items in Pi, OpenCode and Antigravity starts: after the plugin's name it takes a colon (resultParts). */
const ITEMS = 'its items';
/** The verified version an Undo reinstalled, when both removed and restored versions are known and differ. */
export const restoredVersion = (step: Pick<PluginDone, 'wasVersion' | 'report'>): string | undefined =>
  (versionDiffers(step.wasVersion, step.report.version) ? step.report.version : undefined);
/** Tools where an Undo reinstalled (or found already installed) a plugin, grouped by restored version (when it differs from the removed copy) and deleted saved-options note. */
function reinstalledGroups(mine: PluginDone[], changed = true): Group[] {
  const entries = mine.filter(entry => entry.report.outcome === 'installed' && !!entry.report.changed === changed && !isItems(entry.action) && entry.action !== 'cleanup-items')
    .sort((first, second) => byToolOrder(first.tool, second.tool));
  const keyOf = (entry: PluginDone) => `${restoredVersion(entry) ?? ''}\u0000${changed && entry.deleted ? `${entry.tool}:${entry.deleted}` : ''}`;
  return [...new Set(entries.map(keyOf))].map((key): Group => {
    const group = entries.filter(entry => keyOf(entry) === key);
    const version = restoredVersion(group[0]!);
    const tail = `${version ? ` as ${version}` : ''}${changed && group[0]!.deleted ? withoutDeleted(group[0]!.tool, group[0]!.deleted!) : ''}`;
    return [group.map(entry => names[entry.tool]), changed ? 'reinstalled in' : 'already in', tail || undefined];
  });
}
/**
 * The tools an update changed, by the version each records now ("updated to 2.0.0 in Claude Code and Codex"), and apart
 * from those, the copies that differed at the same version, by how each was brought up to date ("updated to the
 * marketplace's copy of 1.2.0 in Codex", "reinstalled from the marketplace's copy of 1.2.0 in Claude Code"). The last
 * group says it can't be undone.
 */
function updatedGroups(mine: PluginDone[], warn = true): Group[] {
  const changed = mine.filter(entry => entry.report.outcome === 'updated' && entry.report.changed && !isItems(entry.action)).sort((first, second) => byToolOrder(first.tool, second.tool));
  const keyOf = (entry: PluginDone) => `${entry.report.byContent ?? ''}\u0000${entry.report.version ?? ''}`;
  const keys = [...new Set(changed.map(keyOf))];
  const firstPlain = keys.findIndex(key => key.startsWith('\u0000'));
  return keys.map((key, at): Group => {
    const [how, version] = key.split('\u0000') as [string, string];
    const copy = `the marketplace’s copy${version ? ` of ${version}` : ''}`;
    const verb = how === 'reinstall' ? `reinstalled from ${copy} in` : how === 'update' ? `updated to ${copy} in` : `${at === firstPlain ? 'updated ' : ''}${version ? `to ${version} ` : ''}in`;
    return [changed.filter(entry => keyOf(entry) === key).map(entry => names[entry.tool]), verb, warn && at === keys.length - 1 ? ', which can’t be undone' : undefined];
  });
}

/** One marketplace-update note per (tool, marketplace) whose failed install hit a stale copy, in tool order (plugins.ts install). */
export const staleMarketplaceNotes = (entries: readonly { tool?: HarnessId; source: string; marketName?: string; staleMarketplace?: true }[]): string[] =>
  [...new Map(entries.filter((e): e is { tool: HarnessId; source: string; marketName: string; staleMarketplace: true } => !!e.staleMarketplace && !!e.tool && !!e.marketName).map(e => [`${e.tool}\0${e.source}`, e])).values()]
    .sort((a, b) => byToolOrder(a.tool, b.tool))
    .map(e => `${names[e.tool]} uses its own copy of ${e.marketName}, which may be older than the one Central Knot reads: update it in ${names[e.tool]}, then try again.`);

/**
 * The successful lines as one sentence, in pieces (`short`: tools counted; `named`: plugins a lead already named in full, omitted when
 * matching the single succeeded group): "document-tools: installed in Codex." or "Undone: document-tools removed from Codex." Empty when nothing succeeded.
 */
export function resultParts(lines: ResultLine[], undo: boolean, { short = false, group = false, named }: { short?: boolean; group?: boolean; named?: readonly { source: string; plugin: string }[] } = {}): (string | { plugin: string; source: string })[] {
  const ok = lines.filter(line => line.ok);
  if (!ok.length) return [];
  const parts: (string | { plugin: string; source: string })[] = undo ? ['Undone: '] : [];
  // On a tool's own Plugins tab (`group`), plugins sharing the exact same outcome group ("A and B: uninstalled from Claude Code.") so both stay visible beside Undo.
  const grouped: ResultLine[][] = [];
  for (const line of ok) {
    const match = group && !line.skill && !line.part && !line.only ? grouped.find(each => !each[0]!.skill && !each[0]!.part && !each[0]!.only && (short ? each[0]!.short === line.short : each[0]!.text === line.text)) : undefined;
    if (match) match.push(line); else grouped.push([line]);
  }
  const leadKeys = named?.length ? new Set(named.map(line => pluginKey(line.source, line.plugin))) : undefined;
  const sameAsLead = !!leadKeys && !undo && grouped.length === 1 && new Set(grouped[0]!.map(line => pluginKey(line.source, line.plugin))).size === leadKeys.size
    && grouped[0]!.every(line => leadKeys.has(pluginKey(line.source, line.plugin)));
  grouped.forEach((group, at) => {
    const first = group[0]!, text = short ? first.short : first.text;
    if (at) parts.push('; ');
    if (first.only && !undo && !first.part) parts.push(text);
    // "Undone: document-tools removed from Codex" reads on; single "its items are" takes possessive ("kit’s items"); grouped take "their items"; drop names matching `named`.
    else {
      const body = new Set(group.map(line => pluginKey(line.source, line.plugin))).size > 1 ? text.replace(/\bits items\b/g, 'their items') : text;
      if (sameAsLead && !first.skill && !first.part) { parts.push(sentence(body)); return; }
      group.forEach((line, index) => {
        if (index) parts.push(index === group.length - 1 ? ' and ' : ', ');
        parts.push({ plugin: line.plugin, source: line.source });
      });
      const isItemsLead = text.startsWith(ITEMS) || text.startsWith('compatible items') || text.startsWith('individual items');
      if (undo && !first.skill && !first.part && group.length === 1 && text.startsWith(`${ITEMS} are `)) parts.push(`’s ${text.slice(4)}`);
      else if (undo && !first.skill && !first.part && group.length === 1 && text.startsWith('individual items are ')) parts.push(`’s ${text}`);
      else parts.push(`${undo && !first.skill && !first.part && !isItemsLead ? ' ' : ': '}${body}`);
    }
  });
  return [...parts, '.'];
}

/**
 * The plugins a run left undone (`items`, by marketplace and name) and how many plugins it was asked for (`of`): failed lines
 * (including any that succeeded in another tool) plus, for a stopped run, plugins never reached (LastRun unreached).
 * Shared by pluginstate.ts runDisplay and pluginspage.ts failureLead so visibility and the lead use one rule.
 */
export function shortOf(lines: ResultLine[], unreached: { source: string; plugin: string }[] = []) {
  const byKey = (list: { source: string; plugin: string }[]) => new Map(list.map(line => [pluginKey(line.source, line.plugin), { source: line.source, plugin: line.plugin }]));
  return { items: [...byKey([...lines.filter(line => !line.ok), ...unreached]).values()], of: byKey([...lines, ...unreached]).size };
}

/** The steps of a run that stopped before them: each operation, by plugin, tool, action and item step, that left no report (LastRun unreached). */
export const unreachedOps = (ops: PluginOp[], done: PluginDone[]) => ops.filter(op => (op.tools ?? [op.tool]).some(tool => !done.some(entry => stepKey(entry) === stepKey(op, tool))));

/** resultParts as plain text, for the screen reader and the tooltip. */
export const resultSentence = (lines: ResultLine[], undo: boolean, label = (part: { source: string; plugin: string }) => part.plugin, opts?: Parameters<typeof resultParts>[2]) =>
  resultParts(lines, undo, opts).map(part => (typeof part === 'string' ? part : label(part))).join('');

/**
 * What each kind of step an Undo runs does, in Undo's hover, matching resultLines: a live Copilot CLI fresh install's `remove`
 * (`keptOff`) turns it off, kept installed, rather than uninstalling it. Items in Pi, OpenCode and Antigravity (`items-back`)
 * have no words: Central Knot puts them back itself, through no tool's command.
 */
const UNDO_CLAUSES: [(op: PluginOp) => boolean, string, string?][] = [
  [op => op.action === 'remove' && !op.keptOff, 'uninstalls it from'],
  [op => op.action === 'remove' && !!op.keptOff, 'turns it off in', ', kept installed'],
  [op => op.action === 'install', 'reinstalls it in'],
  [op => isItemSwitch(op.action) || isWhole(op.action), 'turns each switch back as it was in'],
];

/** The tail after an uninstall or its Undo (resultLines and undoTitle): deleted settings when known, or that its record couldn't be read so it isn't known whether they are still there. */
const withoutDeleted = (tool: HarnessId, deleted: true | 'unknown', removed = false) =>
  (deleted === 'unknown' ? `; its record couldn’t be read, so it isn’t known whether ${ownSettingsWords(tool)} are still there`
    : removed ? `; ${ownSettingsWords(tool)} were deleted` : `, without ${ownSettingsWords(tool)}`);

/**
 * Undo's tooltip, from what it will run (`back`): what it reverses where, and that an update in the same run stays; for an
 * uninstall's (its installs: marketplaces.ts turn), that it installs the marketplace's copy, and without what the uninstall deleted.
 */
export function undoTitle(back: PluginOp[], { plugin, updated = false }: { plugin?: string; updated?: boolean } = {}): string {
  const where = (match: (op: PluginOp) => boolean) => andList([...new Set(back.filter(match).map(op => op.tool))].sort(byToolOrder).map(tool => names[tool]));
  const installs = where(op => op.action === 'install'), off = back.some(op => op.action === 'plugin-off') ? ', off as it was' : '', deleted = back.find(op => op.deleted);
  if (plugin && installs) {
    const unknown = deleted?.deleted === 'unknown';
    return `Installs ${plugin} again in ${installs}, from the marketplace${deleted && !unknown ? withoutDeleted(deleted.tool, true) : ''}${off}${unknown ? withoutDeleted(deleted.tool, 'unknown') : ''}.`;
  }
  const does = UNDO_CLAUSES.flatMap(([match, verb, after = '']) => {
    const list = where(match);
    return list ? [`${verb} ${list}${after}`] : [];
  });
  const said = [
    `Reverses what changed${plugin ? ` for ${plugin}` : ''}${does.length ? `, through each tool’s own command or switch: ${andList(does)}` : ''}.`,
    updated ? 'The update itself stays: it can’t be undone.' : '',
  ];
  return said.filter(Boolean).join(' ');
}

/**
 * What an Undo did not get to: ops it was given that did not succeed (it stopped before them, or they failed). One that
 * found nothing left to do ("wasn't installed"), or a held `items-back` (already undone, its tool keeping the copy it has),
 * is settled so "Undo the rest" never offers it again. An `items-back` naming several tools (`tools`) is settled in each it
 * names; what is left of it names only those it isn't settled in yet.
 */
export const notUndone = (ops: PluginOp[], done: PluginDone[]): PluginOp[] => ops.flatMap(op => {
  const settled = (tool: HarnessId) => done.some(entry => (succeeded(entry.report) || (entry.action === 'items-back' && entry.report.outcome === 'held')) && stepKey(entry) === stepKey(op, tool));
  const left = (op.tools ?? [op.tool]).filter(tool => !settled(tool));
  return !left.length ? [] : op.tools ? [{ ...op, tool: left[0]!, tools: left }] : [op];
});

/** Whether a plugin run is an uninstall or an uninstall's Undo: shown in the header even without Undo, its sentence allowed to wrap while reload details stay behind its disclosure. */
export const consequentialRun = (last: LastRun | undefined): boolean => !!last && last.done.some(step =>
  step.report.changed && (last.undo ? step.action === 'install' : step.action === 'remove'));

/** Tail for an irreversible uninstall (changed `remove` with no Undo): said in the header, band and announcement. */
export const noUndoNote = (last: LastRun | undefined, hasUndo: boolean): string =>
  (!hasUndo && !!last && !last.undo && last.done.some(step => step.action === 'remove' && step.report.changed) ? ' Can’t be undone.' : '');

/**
 * Where a plugin run or problem belongs: Plugins (`'plugins'`); a bare tool id, that tool's Plugins tab under Harnesses;
 * the hooks page (`'hooks'`); Instructions (`'instructions'`); `'instructions:<tool>'`, that tool's Instructions tab. The
 * first two say it in the window's header, the band places in a band on the page (pluginspage.ts runBand).
 */
export type RunPlace = 'plugins' | HarnessId | 'hooks' | 'instructions' | `instructions:${HarnessId}`;

/** Single-item placement metadata (Put only), shared by clicks, result lines and Undo. */
export interface OnlyRun { kind: ItemKind; key: string; name: string; tool: HarnessId; switchId?: string; fallbackId?: string }

/** One plugin turn's reversal: its record before the turn (`null`: none) and the tool operations to reverse it (`back`, possibly empty for a record-only change). */
export interface PluginTurnUndo {
  source: string;
  plugin: string;
  before: PluginEntry | null;
  back: PluginOp[];
  only?: OnlyRun;
}

/** The Plugins page's last run (a click, a plugin's switch, a bulk turn or an Undo): each tool's report, whether it was an Undo, in which home, and for an Undo the reversals that didn't succeed. */
export interface LastRun { done: PluginDone[]; undo: boolean; home: string; /** Where the run was made (default `'plugins'`). */ place?: RunPlace; rest?: PluginOp[]; /** Read again since (Refresh): what the tools have now may differ from what this run says it did. */ reread?: boolean;
  /** The stop main gave the click that made the run, as its plugin's line: said once the list's clicks are gone (pluginstate.ts lastLines). */
  stop?: ResultLine;
  /** Extra refusal or failure lines from a bulk run or its Undo. */
  stops?: ResultLine[];
  /** Record-only plugin results with no tool operations (e.g. Off on an On record with no active copies, or its Undo). */
  recordLines?: ResultLine[];
  /** Tail sentence appended to a bulk result (e.g. skipped rows already in the asked state or ineligible). */
  tail?: string;
  /** Explanations for skipped ineligible rows in a bulk run, shown in the problem band. */
  notes?: string[];
  /** The plugins a run that stopped never reached (pluginstate.ts applyPluginOps, turnPluginsBulk, undoTurns). */
  unreached?: { source: string; plugin: string }[];
  /** Appended app.ts profileUseLine words (`Everyday · changed`, or profileLeftUse's or profileCameIntoUse's sentence) when the run ended every profile in use or brought one into use from No profile (pluginstate.ts, pluginspage.ts). */
  profileLine?: string;
  /** Parts turned off with the plugin on Instructions (pluginswitch.ts installedImpact), for the band sentence. */
  also?: string;
  /**
   * Set when a plugin's switch made the run (marketplaces.ts turn): the plugin's entry before it (null: none) and its Undo as main gave it (`back`).
   */
  turn?: PluginTurnUndo;
  /**
   * Set when a bulk selection made the run (pluginstate.ts turnPluginsBulk): one reversal per changed plugin in execution order
   * (Undo reverses them in reverse order; after a partial Undo, holds only the remaining unfinished entries).
   */
  turns?: PluginTurnUndo[] }

/** The calls a run needs, as the page's API gives them (tests pass their own). */
export interface PlanApi {
  install(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string): Promise<PluginActionResult>;
  uninstall(source: string, marketName: string, plugin: string, tool: HarnessId, home: string): Promise<PluginActionResult>;
  setSkill(source: string, marketName: string, plugin: string, skill: string, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  setPart?(source: string, marketName: string, plugin: string, part: PartRef, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  setWhole?(source: string, marketName: string, plugin: string, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  update?(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string): Promise<PluginActionResult>;
  /** A plugin read and its items brought up to date (marketplaces.ts items): Update, or with `bring` a tool new here's install, `tools` then counted as where it is. */
  items?(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string, bring?: boolean): Promise<PluginActionResult>;
}

/** Tool attributed to a tool-specific guard stop (`leftOutSentence`), or undefined for home-wide stops. */
export const stoppedTool = (stopped: string | undefined, tools: readonly HarnessId[]): HarnessId | undefined =>
  stopped ? tools.find(tool => stopped === leftOutSentence(tool)) : undefined;

/**
 * Runs the ops in batches() order and returns what each tool did. A step whose call throws fails for its tools and the run
 * goes on. A refusal for the whole home (it changed, or writing isn't allowed) stops the run; later steps do not run. A linked-items step can report partial progress
 * before a later kind stops. `stoppedStep` preserves the step stopped by guard(home, tools) so attributable stops keep their tool.
 */
export async function runPlan(ops: PluginOp[], api: PlanApi, home: string, onStep: (step: Step) => void = () => {}): Promise<{ done: PluginDone[]; stopped?: string; stoppedStep?: Step }> {
  const done: PluginDone[] = [];
  for (const step of batches(ops)) {
    onStep(step);
    let result: PluginActionResult;
    try {
      result = step.action === 'install' ? await api.install(step.source, step.marketName, step.plugin, step.tools, home)
        : step.action === 'update' ? (api.update ? await api.update(step.source, step.marketName, step.plugin, step.tools, home) : { reports: failedFor(step.tools, 'Plugins can’t be updated here.') })
        : step.action === 'remove' ? await api.uninstall(step.source, step.marketName, step.plugin, step.tools[0]!, home)
        : isItems(step.action) ? (api.items ? await api.items(step.source, step.marketName, step.plugin, step.tools, home, step.action === 'install-items') : { reports: failedFor(step.tools, 'Its items can’t be read here.') })
        : isWhole(step.action) ? (api.setWhole ? await api.setWhole(step.source, step.marketName, step.plugin, step.tools[0]!, step.action === 'plugin-on', home) : { reports: failedFor(step.tools, 'Plugins can’t be turned on or off here.') })
        : step.part ? (api.setPart ? await api.setPart(step.source, step.marketName, step.plugin, step.part, step.tools[0]!, step.action === 'part-on', home) : { reports: failedFor(step.tools, 'That can’t be turned on or off here.') })
        : step.skill ? await api.setSkill(step.source, step.marketName, step.plugin, step.skill, step.tools[0]!, step.action === 'skill-on', home)
        : { reports: failedFor(step.tools, 'That choice named no skill, so nothing ran.') };
    } catch { result = { reports: failedFor(step.tools, 'It stopped unexpectedly. Refresh to see where it stands.') }; }
    for (const report of result.reports) done.push({ source: step.source, marketName: step.marketName, plugin: step.plugin, tool: report.tool, action: step.action, ...(step.skill ? { skill: step.skill } : {}), ...(step.part ? { part: step.part } : {}), report });
    if (result.stopped) return { done, stopped: result.stopped, stoppedStep: step };
  }
  return { done };
}
