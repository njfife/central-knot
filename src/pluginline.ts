// A tool's line on a plugin's item opened in the Library or on a tool's tab, without the DOM: THE RULE for what a click on it does, in
// one place (lineControl), for both a plugin-only row and a library row a plugin also supplies. A switch where a click changes only this
// item in that tool (pluginswitch.ts click, as before); a button where a click acts on the whole plugin (install it, put its items in a
// tool that takes none, turn it on or off there: its box on the plugin's page, `keep-out`, `let-in`); where the tool lacks the plugin,
// the item is known and the tool holds its kind, `place` with `only` (Put only <item> here) and the whole plugin's act beside it (`alt`);
// a sentence where nothing can be done (`none`). A button's or turn's `title` says what its click does, on its hover.
// Skills lead with the individual action. skillScope sends wider actions through skillscope.ts for review before any writes.
// matrix.ts pluginLine draws the answer in the line's two cells, and works out from the line's facts what no click there changes. Whole
// plugin (wholeCell): a button's act or a tab's turn as the plugin's box (Install, Put all items here, ticked or unticked); where the
// tool has the plugin and no click there turns it, the same box drawn read-only, ticked while it is on, its hover saying what does act
// there (the item's switch, Uninstall…, or the `none` sentence's reason); where it lacks it, a dash with that reason (and for a kind
// the tool loads from no plugin: Codex and an agent). This <kind> (itemCell): the item's switch, Put only as a switch, or a word with
// its card: With plugin, Plugin off, or a dash with the `none` sentence where the tool's copy lacks the item, loads no such item of a
// plugin, or has the plugin's other items. On a tool's tab (`tab`) each line acts on its own tool alone: a whole plugin's Off by that
// tool's own setting (`turn`, and a whole-plugin switch `byTool`: matrix.ts pluginLine), never its box's untick, and its On by its box
// ticked for that tool alone where a listing here has it (hasIt). Every placement writes its own tool alone, its Undo too
// (marketplaces.ts turn `heldTo`), so a tab offers what the Library does. A placement follows the plugin: said once in "In each tool"
// (libraryrow.ts pluginToolsCard), never on each line.
// Where the tool has the item, what a click turns is pluginswitch.ts's answer (wholeTurn); where it lacks the plugin, whether it may go
// in is the plugin's box on its own page (pluginstatus.ts boxOf), asked of the Plugins page's view (pluginstate.ts lineBox).
// Elsewhere: the buttons' clicks (pluginstate.ts turnFromLine, a plugin's turn in main), and their result on the line that acted
// (pluginstate.ts LineResult); Profiles' Turn on <plugin> in <Tool>, this rule's let-in asked for a held profile's plugin off in a tool
// (profilespage.ts wayPast); which of a library row's lines are a plugin's (pluginresolve.ts resolveLibraryPluginLine: in a tool that takes plugins and
// lacks it, and in Pi, OpenCode and Antigravity while the item is Off, where Put all items here puts them there again after its Undo);
// and the others, the library's own (libraryrow.ts detailLine).
import { itemKey } from './library.ts';
import { limitsIn } from './pluginoutcomes.ts';
import { DIRECTORY, FROM_DIRECTORY, limitNote, loadsKind, partWords, samePart, uninstallFacts, versionDiffers } from './pluginstatus.ts';
import { cantSwitch, itemOffNow, onNow, ownSwitch, wholeTurn, type PluginItemAt } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { nameOfFile } from './values.ts';
import { andList, readsIt, toolNames as names } from './words.ts';
import type { Components, HarnessId, InstalledCopy, InstalledPlugin, OfferedPart, PartKind, PartRef, PluginDetail, TakeApartConfirm, YourName } from './types.ts';

/**
 * What a line's button does: install the plugin, put its items in a tool that takes no plugins, or turn the whole plugin off or on
 * there as its box on the plugin's page does (`keep-out`, `let-in`).
 */
export type LineAct = 'install' | 'place' | 'keep-out' | 'let-in';
/** Per-sibling local state fed into the shared Claude Code take-apart eligibility rule (`takeApartSiblings`). */
export interface SiblingFacts {
  personal?: boolean;
  otherOwned?: boolean;
  unseen?: boolean;
  off?: boolean;
}
/** Result of the single shared Claude Code take-apart sibling eligibility rule (`takeApartSiblings`). */
export interface TakeApartSiblings {
  placed: OfferedPart[];
  cannotPlace: OfferedPart[];
  yours: PartRef[];
  alreadyOff: OfferedPart[];
}
/** What taking a plugin apart in Claude Code for one skill will place, leave behind, and stop (reused by hover, confirmation, and main preflight comparison). */
export interface TakeApartPlan {
  placed: OfferedPart[];
  newlyOffered: OfferedPart[];
  mcpPlaced: OfferedPart[];
  cannotPlace: OfferedPart[];
  installedOnly: string[];
  yours: PartRef[];
  alreadyOff: OfferedPart[];
  usesPluginRoot: string[];
  readers: HarnessId[];
  hooks: number;
  hooksUnread: boolean;
  commands: number;
  lspServers: string[];
  outputStyles: string[];
  uninstall?: ReturnType<typeof uninstallFacts>;
}
/**
 * A line's control. A button's `only`: its placement puts that one item in, drawn as an Off switch named `label` (Put only <item> here:
 * matrix.ts pluginLine; marketplaces.ts turn, pluginlibrary.ts ItemsAsk `only`); `alt`: the whole plugin's act beside it, without
 * `only` (install it in a tool that takes plugins, else put all its items there: the line's Whole plugin box); `uninstallTitle`: Claude
 * Code's whole-plugin explanation placed on Uninstall… and in the row's In each tool (?) card (matrix.ts pluginLine); `takeApart`:
 * Claude Code's one-skill take-apart switch and its plan, reused by hover and the confirmation question.
 */
export type LineControl = ({ control: 'switch' }
  | { control: 'button'; act: LineAct; title: string; only?: Pick<YourName, 'kind' | 'key'>; label?: string; alt?: LineAlt }
  /** On a tool's tab, the whole plugin's turn by the item's switch's click (pluginswitch.ts click), by that tool's own setting alone (matrix.ts switchPluginItem `byTool`). */
  | { control: 'turn'; title: string }
  /** `title`: the reason behind a short `sentence`, on its hover. */
  | { control: 'none'; sentence: string; title?: string }) & { uninstallTitle?: string; takeApart?: { title: string; plan: TakeApartPlan } };
export type LineAlt = { title: string; act?: LineAct };
/**
 * A tool's box on the plugin's page, as pluginstatus.ts boxOf answers it: ticked, and off with why, and why in short where it has it
 * (`line`); `installOnly`: off only because the tool can't install the plugin here, so an item can still be put there alone.
 */
export type LineBox = { ticked: boolean; off?: string; line?: string; installOnly?: true };

/** What a tool's line is drawn from: the home's view (`through`, `installed`) and the Plugins page's (`box`, `parts`). */
export interface LineFacts {
  tool: HarnessId;
  kind: PartKind;
  plugin: string;
  marketName: string;
  /** The tool has the item through the plugin as installed there (pluginrows.ts itemThrough, a plugin row's copy). */
  through?: PluginItemAt;
  /** The tool has the plugin installed, but its copy lacks the item or folded onto an own row (`shownOn`). */
  installed?: InstalledPlugin;
  /** When this tool's copy folded onto a personal row of that name (mixed-version retained PluginRow), that row's name. */
  shownOn?: string;
  /**
   * The plugin's box for this tool on its page; undefined while the Plugins page's view is read, `unlisted` where no marketplace
   * here lists the plugin, `ambiguous` where more than one of that name does and the row can't tell which it comes from (or the
   * tools that have it have it from two of them: pluginresolve.ts pluginLineFacts).
   */
  box?: LineBox | 'unlisted' | 'ambiguous';
  /** Names of the plugin's items this tool has of his own, which an install or a placement leaves his (library.ts TAKE; pluginrows.ts yoursIn). */
  yours?: PartRef[];
  /** What its marketplace lists in it, for the counts; undefined where that isn't known. */
  parts?: Components;
  /** The item whose line it is, by its name and its key in the Library (library.ts itemKey), where the caller knows it: Put only <item> here names it. */
  item?: { name: string; key: string };
  /** The tools that read a skill placed in this tool, from its folder (types.ts LibraryView readsFrom: OpenCode, Claude Code's): Put only says so. */
  readers?: HarnessId[];
  /** Whether Uninstall plugin… is enabled (or its confirmation is open) on this line and the current exact marketplace listing still carries the plugin. */
  uninstallOffered?: boolean;
  /** Whether a placement control still survives on this row in the Library after uninstalling this tool's copy of the plugin. */
  rowSurvivesUninstall?: boolean;
  /** Authoritative offered-item evidence from a current marketplace detail read, used to verify exact key, readability and tool eligibility. */
  offeredItems?: OfferedPart[];
  /** Current plugin detail read (installed + offered inventory), used to evaluate and describe taking a plugin apart in Claude Code. */
  detail?: PluginDetail;
  /** Uninstall facts for this tool's installed copy (saved options, version/edit diffs), reused by take-apart's confirmation question. */
  uninstall?: ReturnType<typeof uninstallFacts>;
  /** Whether the target skill already has a standalone copy loaded in Claude Code (suppresses take-apart). */
  standaloneTarget?: boolean;
  /** Whether Claude Code's target skills library/folder couldn't be read (suppresses take-apart). */
  targetUnreadable?: boolean;
  /** Offered sibling parts owned by another source/plugin in Central Knot, so they cannot be placed alone by this plugin. */
  otherOwned?: PartRef[];
  /** Live Claude Code per-sibling state reader (ownership, other source, unseen destination), shared with main via `takeApartSiblings`. */
  inspectSibling?: (part: OfferedPart) => SiblingFacts;
  /**
   * On a tool's tab (that tool's id, or `true` in unit tests); unset in the Library. There every line acts on its own tool alone:
   * a whole plugin's Off by that tool's own setting (`turn`), never by the plugin's box, its On by the box ticked for that tool alone where a listing here has it (hasIt).
   */
  tab?: HarnessId | true;
  /** What the tool has installed isn't known: its own record of its plugins can't be read (its mark on the plugin's page `unknown`). */
  unknownHere?: boolean;
  /** Whether this line is for a canonical item already placed alone in this tool (aloneIn), so it keeps its own Library switch after installing the plugin. */
  placedAlone?: boolean;
  /** The listing's catalog was read and no longer lists the plugin, which a tool still has (pluginstatus.ts cantInstallAgain `gone`). */
  dropped?: boolean;
  /** Whether an items-only tool is selectively filled (Put only) with eligible items still unplaced, so its mixed box widens via Put all items here. */
  selective?: boolean;
}

const button = (act: LineAct, title: string): Extract<LineControl, { control: 'button' }> => ({ control: 'button', act, title });
const none = (sentence: string, title?: string): LineControl => ({ control: 'none', sentence, ...(title ? { title } : {}) });


/** A tool's line: its control, and what its sentence says. */
export function lineControl(facts: LineFacts): LineControl {
  return facts.through ? hasIt(facts.through, facts) : facts.installed ? none(lacksIt(facts.installed, facts.kind, facts.shownOn))
    : takesPlugins(facts.tool) ? install(facts) : place(facts);
}

/** A skill's secondary action always needs review. An install-only blocker still allows compatible individual items. */
export type SkillScope = LineAct | 'place-items';
export function skillScope(facts: LineFacts, control: LineControl): SkillScope | undefined {
  if (facts.kind !== 'skill') return undefined;
  if (control.control === 'turn') return facts.through?.install.off ? 'let-in' : 'keep-out';
  if (!facts.through && !facts.installed && !facts.unknownHere && !facts.dropped
      && typeof facts.box === 'object' && facts.box.installOnly && !facts.box.ticked) return 'place-items';
  if (control.control !== 'button') return undefined;
  return control.only ? control.alt && (control.alt.act ?? 'place') : control.act;
}

/** Why a tool that has the plugin installed has no copy on this row: unreadable files, folded onto an own row, Codex and an agent, or another version. */
export function lacksIt(install: InstalledPlugin, kind: PartKind, shownOn?: string): string {
  const tool = names[install.tool];
  if (install.problem) return `${tool} has ${install.plugin} installed, but its files couldn’t be read.`;
  if (shownOn) return `${tool} has ${install.plugin} installed; its copy is shown on the ${shownOn} row.`;
  if (!loadsKind(install.tool, kind)) return `${tool} has ${install.plugin} installed, but Codex doesn’t load a plugin’s agents.`;
  return `${tool} has ${install.plugin} installed, but its copy doesn’t have this ${partWords[kind][0]}.`;
}

const unlisted = (marketName: string) => `its marketplace “${marketName}” isn’t added in Central Knot or in any tool here`;
/** Why it can't go into a tool from here: its marketplace's catalog no longer lists it (`dropped`, its evidence), or no listing here has it. */
const missing = ({ dropped, marketName, plugin }: LineFacts) => (dropped ? `its marketplace “${marketName}” no longer lists ${plugin}` : unlisted(marketName));
/** Whether the plugin brings anything in its tool besides this item: another item, or hooks. */
const bringsMore = (item: PluginItemAt) => item.install.items.some(entry => !samePart(entry, item)) || !!item.install.hooks?.length
  || !!item.install.hooksUnread?.length || !!item.install.unread?.length;

/**
 * Whether Claude Code's skill, had through its plugin there, could be put in alone once the plugin is uninstalled there: Uninstall…
 * offered, the row still there after it, and the listing's current read offering this one skill, readable, to Claude Code.
 */
export function placesAloneAfterUninstall(item: PluginItemAt, facts: LineFacts): boolean {
  if (item.tool !== 'claude-cli' || item.kind !== 'skill') return false;
  const matches = facts.item && Array.isArray(facts.offeredItems) ? facts.offeredItems.filter(part => part.kind === item.kind && part.key === facts.item!.key) : [];
  const offered = matches.length === 1 ? matches[0] : undefined;
  return !!facts.uninstallOffered && !!facts.rowSurvivesUninstall && !!offered && !offered.unreadable && !offered.leftOut && !offered.cannot?.[item.tool] && !!putOnly(facts);
}
function claudeSkillNote(item: PluginItemAt, facts: LineFacts): string | undefined {
  if (item.tool !== 'claude-cli' || item.kind !== 'skill') return undefined;
  return placesAloneAfterUninstall(item, facts) ? 'Claude Code loads plugins whole: uninstall it to place just this skill here.' : 'Claude Code loads plugins whole.';
}

const pathBase = (path: string) => path.split('/').filter(Boolean).pop() ?? path;
/** Canonical Library key for an installed plugin skill or agent path. */
export const installedPartKey = (kind: 'skill' | 'agent', path: string, plugin: string) =>
  itemKey(path === '.' ? plugin : kind === 'agent' ? nameOfFile(pathBase(path)) : pathBase(path));

/** Set of installed `kind:key` identifiers in Claude Code's installed copy (`inst`) for O(1) membership checks. */
function installedKeySet(inst: InstalledCopy, plugin: string): Set<string> {
  const keys = new Set<string>();
  for (const s of inst.skills) keys.add(`skill:${installedPartKey('skill', s.path, plugin)}`);
  for (const a of inst.agents) keys.add(`agent:${installedPartKey('agent', a.path, plugin)}`);
  for (const m of inst.mcpServers ?? []) keys.add(`mcp:${itemKey(m.name)}`);
  return keys;
}

/** Whether `part` is present in Claude Code's installed copy (`inst`). */
export function partInInstalled(inst: InstalledCopy, plugin: string, part: Pick<OfferedPart, 'kind' | 'key'>): boolean {
  if (part.kind === 'skill') return inst.skills.some(s => installedPartKey('skill', s.path, plugin) === part.key);
  if (part.kind === 'agent') return inst.agents.some(a => installedPartKey('agent', a.path, plugin) === part.key);
  return (inst.mcpServers ?? []).some(m => itemKey(m.name) === part.key);
}

/**
 * Single shared sibling-eligibility rule for taking a plugin apart in Claude Code (used by both renderer `takeApartPlan`
 * and main `marketplaces.ts takeApart`): skips the target skill, respects individually Off siblings without placing them On,
 * excludes unplaceable/other-source/unseen destinations, preserves personal copies, and keeps the remaining siblings to place.
 */
export function takeApartSiblings(offered: readonly OfferedPart[], targetKey: string | undefined, inspect: (part: OfferedPart) => SiblingFacts): TakeApartSiblings {
  const placed: OfferedPart[] = [], cannotPlace: OfferedPart[] = [], yours: PartRef[] = [], alreadyOff: OfferedPart[] = [];
  for (const part of offered) {
    if (targetKey !== undefined && part.kind === 'skill' && part.key === targetKey) continue;
    const state = inspect(part);
    if (state.off) {
      if (state.personal) yours.push({ kind: part.kind, name: part.name });
      else alreadyOff.push(part);
    } else if (!holds('claude-cli', part.kind) || part.unreadable || part.leftOut || part.cannot?.['claude-cli'] || state.otherOwned || state.unseen) {
      cannotPlace.push(part);
    } else if (state.personal) {
      yours.push({ kind: part.kind, name: part.name });
    } else {
      placed.push(part);
    }
  }
  return { placed, cannotPlace, yours, alreadyOff };
}

/** Strictly installed parts that will stop on take-apart: installed unplaceable offered siblings plus installed-only parts (never offered-only or already-Off parts). */
export function installedStoppedParts(
  inst: InstalledCopy, plugin: string, targetKey: string, offered: readonly OfferedPart[], cannotPlace: readonly OfferedPart[],
  isOff: (part: { kind: PartKind; name: string; key?: string }) => boolean,
  instKeys?: ReadonlySet<string>,
): { stoppedCannot: OfferedPart[]; installedOnly: string[] } {
  const installed = instKeys ?? installedKeySet(inst, plugin);
  const offeredKeys = new Set(offered.map(part => `${part.kind}:${part.key}`));
  const stoppedCannot = cannotPlace.filter(part => installed.has(`${part.kind}:${part.key}`));
  const installedOnly: string[] = [];
  for (const s of inst.skills) {
    const key = installedPartKey('skill', s.path, plugin);
    if (key !== targetKey && !offeredKeys.has(`skill:${key}`) && !isOff({ kind: 'skill', name: s.name, key })) installedOnly.push(s.name);
  }
  for (const a of inst.agents) {
    const key = installedPartKey('agent', a.path, plugin);
    if (!offeredKeys.has(`agent:${key}`) && !isOff({ kind: 'agent', name: a.name, key })) installedOnly.push(a.name);
  }
  for (const m of inst.mcpServers ?? []) {
    const key = itemKey(m.name);
    if (!offeredKeys.has(`mcp:${key}`) && !isOff({ kind: 'mcp', name: m.name, key })) installedOnly.push(m.name);
  }
  return { stoppedCannot, installedOnly };
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((value, at) => value === [...b].sort()[at]);

/** Canonical material consequences confirmed before uninstall, built identically in renderer and main. */
export function takeApartConfirm(
  plan: Pick<TakeApartPlan, 'placed' | 'cannotPlace' | 'installedOnly' | 'hooks' | 'hooksUnread' | 'commands' | 'lspServers' | 'outputStyles' | 'uninstall'>,
): TakeApartConfirm {
  const u = plan.uninstall;
  return {
    placed: plan.placed.map(part => `${part.kind}:${part.key}`).sort(),
    ownSettings: u?.ownSettings ?? false,
    installedVersion: u?.version ?? '',
    offeredVersion: u?.offered ?? '',
    copy: u?.copy === 'differs' || u?.copy === 'unknown' ? u.copy : 'same',
    hooks: plan.hooks,
    hooksUnread: plan.hooksUnread,
    commands: plan.commands,
    lspServers: [...plan.lspServers].sort(),
    outputStyles: [...plan.outputStyles].sort(),
    stoppedParts: [...plan.cannotPlace.map(part => part.name), ...plan.installedOnly].sort(),
  };
}

/** Whether confirmed and live take-apart material consequences match. */
export const sameTakeApartConfirm = (a: TakeApartConfirm, b: TakeApartConfirm): boolean =>
  a.ownSettings === b.ownSettings
  && a.installedVersion === b.installedVersion
  && a.offeredVersion === b.offeredVersion
  && a.copy === b.copy
  && a.hooks === b.hooks
  && a.hooksUnread === b.hooksUnread
  && a.commands === b.commands
  && sameList(a.placed, b.placed)
  && sameList(a.lspServers, b.lspServers)
  && sameList(a.outputStyles, b.outputStyles)
  && sameList(a.stoppedParts, b.stoppedParts);

type TakeApartBaseFacts = Pick<LineFacts, 'plugin' | 'uninstallOffered' | 'box' | 'detail' | 'targetUnreadable' | 'inspectSibling' | 'yours' | 'otherOwned'>;

interface TakeApartBase {
  detail: PluginDetail;
  offered: readonly OfferedPart[];
  inst: InstalledCopy;
  offeredSkills: Map<string, OfferedPart | 'dup'>;
  instKeys: Set<string>;
  isOff: (part: { kind: PartKind; name: string; key?: string }) => boolean;
  inspect: (part: OfferedPart) => SiblingFacts;
}

/** Shared plugin-level Claude Code take-apart gate, O(1) offered/installed skill indexes, and sibling state projection. */
function takeApartBase(install: InstalledPlugin, facts: TakeApartBaseFacts): TakeApartBase | undefined {
  if (install.tool !== 'claude-cli' || install.off || !facts.uninstallOffered || facts.targetUnreadable || typeof facts.box !== 'object' || !!facts.box.off) return undefined;
  const detail = facts.detail, offered = detail?.offeredItems, inst = detail?.installed?.['claude-cli'];
  if (!detail || !detail.offered || detail.problem || !Array.isArray(offered) || !inst || inst.unread?.includes('skill')) return undefined;
  const offeredSkills = new Map<string, OfferedPart | 'dup'>();
  for (const part of offered) {
    if (part.kind !== 'skill') continue;
    offeredSkills.set(part.key, offeredSkills.has(part.key) ? 'dup' : part);
  }
  const instKeys = installedKeySet(inst, facts.plugin);
  const isPersonal = (part: OfferedPart) => (facts.yours ?? []).some(y => samePart(y, { kind: part.kind, name: part.name }) || samePart(y, { kind: part.kind, name: part.key }));
  const isOther = (part: OfferedPart) => (facts.otherOwned ?? []).some(o => samePart(o, { kind: part.kind, name: part.name }) || samePart(o, { kind: part.kind, name: part.key }));
  const isOff = (part: { kind: PartKind; name: string; key?: string }) =>
    itemOffNow(install, { kind: part.kind, name: part.name }) || (!!part.key && itemOffNow(install, { kind: part.kind, name: part.key }));
  const inspect = (part: OfferedPart): SiblingFacts => {
    const local = facts.inspectSibling?.(part);
    return {
      off: local?.off ?? isOff(part),
      unseen: !!local?.unseen || (part.kind !== 'skill' && !!install.partSwitchesHeld),
      personal: local ? !!local.personal : isPersonal(part),
      otherOwned: local ? !!local.otherOwned : isOther(part),
    };
  };
  return { detail, offered, inst, offeredSkills, instKeys, isOff, inspect };
}

/** Shared O(1) target-skill eligibility gate for taking a plugin apart in Claude Code (`takeApartPlan` and `prepareTakeApart`). */
function canTakeApartTarget(base: TakeApartBase, item: PluginItemAt, targetKey: string, standaloneTarget = false, targetUnseen = false): boolean {
  if (item.tool !== 'claude-cli' || item.kind !== 'skill' || standaloneTarget || targetUnseen) return false;
  if (cantSwitch(item) || !onNow(item) || ownSwitch(item) || !bringsMore(item)) return false;
  const targetOffered = base.offeredSkills.get(targetKey);
  if (!targetOffered || targetOffered === 'dup' || targetOffered.unreadable || targetOffered.leftOut || targetOffered.cannot?.['claude-cli']) return false;
  return base.instKeys.has(`skill:${targetKey}`);
}

/**
 * Pure plan for taking a plugin apart in Claude Code for one skill (Library and any tool's tab):
 * uses the installed copy's inventory strictly for what stops (hooks, commands, LSP servers, output styles, version-only
 * and installed unplaceable parts, saved options) and the offered copy's inventory for what comes back alone.
 * Returns undefined when any gate fails or zero eligible siblings can be placed.
 */
export function takeApartPlan(item: PluginItemAt, facts: LineFacts): TakeApartPlan | undefined {
  const target = facts.item, base = target ? takeApartBase(item.install, facts) : undefined;
  if (!base || !target || !canTakeApartTarget(base, item, target.key, !!facts.standaloneTarget)) return undefined;
  const { placed, cannotPlace, yours, alreadyOff } = takeApartSiblings(base.offered, target.key, base.inspect);
  if (!placed.length) return undefined;
  const newlyOffered = placed.filter(part => !base.instKeys.has(`${part.kind}:${part.key}`));
  const mcpPlaced = placed.filter(part => part.kind === 'mcp');
  const { stoppedCannot, installedOnly } = installedStoppedParts(base.inst, facts.plugin, target.key, base.offered, cannotPlace, base.isOff, base.instKeys);
  const textByPath = new Map<string, string>();
  for (const s of base.detail.skills) textByPath.set(`skill:${s.path}`, s.text);
  for (const a of base.detail.agents) textByPath.set(`agent:${a.path}`, a.text);
  const usesPluginRoot = placed.filter(part => !!textByPath.get(`${part.kind}:${part.path}`)?.includes('${CLAUDE_PLUGIN_ROOT}')).map(part => part.name);
  return {
    placed, newlyOffered, mcpPlaced, cannotPlace: stoppedCannot, installedOnly, yours, alreadyOff, usesPluginRoot,
    readers: placed.some(part => part.kind === 'skill') ? (facts.readers ?? []) : [],
    hooks: base.inst.hooks?.length ?? 0,
    hooksUnread: !!(base.inst.hooksUnread?.length),
    commands: base.inst.commands.length,
    lspServers: base.inst.lspServers ?? [],
    outputStyles: (base.inst.outputStyles ?? []).map(part => part.name),
    ...(facts.uninstall ? { uninstall: facts.uninstall } : {}),
  };
}

/**
 * Precomputed plugin-wide Claude Code take-apart evaluator (O(N) once per draw, O(1) per skill row):
 * shares `takeApartBase`, `canTakeApartTarget`, and `takeApartSiblings` with `takeApartPlan` and defers >4-sibling lists to the opened question.
 */
export function prepareTakeApart(
  install: InstalledPlugin,
  facts: TakeApartBaseFacts,
): ((through: PluginItemAt, target: { key: string; name: string }, standaloneTarget: boolean, targetUnseen: boolean) => Pick<TakeApartPlan, 'placed' | 'newlyOffered'> | undefined) | undefined {
  const base = takeApartBase(install, facts);
  if (!base) return undefined;
  const { placed: allPlaced } = takeApartSiblings(base.offered, undefined, base.inspect);
  if (!allPlaced.length) return undefined;
  const allPlacedSkills = new Set(allPlaced.filter(part => part.kind === 'skill').map(part => part.key));
  const allNewly = allPlaced.filter(part => !base.instKeys.has(`${part.kind}:${part.key}`));
  return (through, target, standaloneTarget, targetUnseen) => {
    if (!canTakeApartTarget(base, through, target.key, standaloneTarget, targetUnseen)) return undefined;
    const placedCount = allPlaced.length - (allPlacedSkills.has(target.key) ? 1 : 0);
    if (placedCount === 0) return undefined;
    if (placedCount > 4) return { placed: [], newlyOffered: [] };
    const keep = (part: OfferedPart) => !(part.kind === 'skill' && part.key === target.key);
    return { placed: allPlaced.filter(keep), newlyOffered: allNewly.filter(keep) };
  };
}

/** Counted list of installed parts that stop when a plugin is uninstalled ("2 hooks and 1 command", "1 LSP server and 1 output style"). */
export const stoppedPartsWords = (plan: Pick<TakeApartPlan, 'hooks' | 'commands' | 'lspServers' | 'outputStyles'>): string =>
  andList([counted(plan.hooks, 'hook'), counted(plan.commands, 'command'), counted(plan.lspServers.length, 'LSP server'), counted(plan.outputStyles.length, 'output style')].filter(Boolean));

/** Confirmation question lines (change / stops & caveats / permanent losses & Undo) shown under Claude Code's line before taking a plugin apart. */
export function takeApartAskLines(plugin: string, item: string, plan: TakeApartPlan): string[] {
  if (plan.uninstall?.copy === 'comparing') return ['Comparing Claude Code’s copy…'];
  const addedKeys = new Set((plan.newlyOffered ?? []).map(part => `${part.kind}:${part.key}`));
  const putBackNames = plan.placed.filter(part => !addedKeys.has(`${part.kind}:${part.key}`)).map(part => part.name);
  const addedNames = (plan.newlyOffered ?? []).map(part => part.name);
  const pluralPlaced = plan.placed.length > 1;
  const ownNameTail = pluralPlaced ? 'under their own names, each with its own switch.' : 'under its own name, with its own switch.';
  const actionClause = putBackNames.length && addedNames.length
    ? `uninstalls ${plugin} there, puts back ${andList(putBackNames)} and adds ${andList(addedNames)} from the marketplace ${ownNameTail}`
    : addedNames.length
      ? `uninstalls ${plugin} there and adds ${andList(addedNames)} from the marketplace ${ownNameTail}`
      : `uninstalls ${plugin} there and puts back ${andList(putBackNames)} ${ownNameTail}`;
  const lead = `Claude Code loads ${plugin} whole. To turn ${item} off alone, Central Knot ${actionClause}`;
  const placedSkills = plan.placed.filter(part => part.kind === 'skill');
  const readers = placedSkills.length && plan.readers.length
    ? `${andList(plan.readers.map(tool => names[tool]))} ${plan.readers.length === 1 ? 'reads' : 'read'} ${placedSkills.length === 1 ? `${placedSkills[0]!.name} from ` : ''}Claude Code’s skills folder too.` : '';
  const mine = plan.yours.length ? yoursStay(plan.yours) : '';
  const offNames = (plan.alreadyOff ?? []).map(part => part.name);
  const stayOff = offNames.length ? `${andList(offNames)} ${offNames.length === 1 ? 'is' : 'are'} already off in Claude Code and ${offNames.length === 1 ? 'stays' : 'stay'} off.` : '';
  const changeLine = [lead, readers, mine, stayOff].filter(Boolean).join(' ');

  const stopped = stoppedPartsWords(plan), stoppedCount = plan.hooks + plan.commands + plan.lspServers.length + plan.outputStyles.length;
  const stopLine = stopped ? `${plugin}’s ${stopped} ${stoppedCount === 1 ? 'stops' : 'stop'}.` : '';
  const unreadHooks = plan.hooksUnread ? `${plugin}’s hooks couldn’t be read, so any hooks it has stop too.` : '';
  const cantNames = [...plan.cannotPlace.map(part => part.name), ...plan.installedOnly];
  const cant = cantNames.length ? `${andList(cantNames)} can’t be put back alone, and ${cantNames.length === 1 ? 'stops' : 'stop'} too.` : '';
  const mcp = plan.mcpPlaced.length ? `${andList(plan.mcpPlaced.map(part => part.name))} may need signing in again.` : '';
  const folder = plan.usesPluginRoot.length
    ? `${andList(plan.usesPluginRoot)} ${plan.usesPluginRoot.length === 1 ? 'refers' : 'refer'} to \${CLAUDE_PLUGIN_ROOT} and may stop working.`
    : 'A part that uses the plugin’s own folder may stop working.';
  const lossesLine = [stopLine, unreadHooks, cant, mcp, folder].filter(Boolean).join(' ');

  const u = plan.uninstall;
  const options = u?.ownSettings === 'unknown' ? `Claude Code’s record of its plugins couldn’t be read, so it isn’t known whether ${plugin}’s saved options will be deleted.` : '';
  const undoBase = u && versionDiffers(u.version, u.offered) ? `Undo puts ${plugin} back whole as ${u.offered} (this ${u.version} can’t be brought back)`
    : u?.copy === 'differs' ? `Undo puts ${plugin} back whole from the marketplace (edits to this copy are lost)`
      : u?.copy === 'unknown' ? `Undo puts ${plugin} back whole from the marketplace (if this copy was edited, the edits are lost)`
        : `Undo puts ${plugin} back whole`;
  const undoSentence = `${undoBase}${u?.ownSettings === true ? ', without its saved options.' : '.'}`;
  const undoLine = [options, undoSentence].filter(Boolean).join(' ');
  return [changeLine, lossesLine, undoLine].filter(Boolean);
}

/** Confirmation question shown under Claude Code's line before taking a plugin apart for one skill, as one string. */
export const takeApartAsk = (plugin: string, item: string, plan: TakeApartPlan): string =>
  takeApartAskLines(plugin, item, plan).join(' ');

/** Shared action clause describing what taking `plugin` apart in Claude Code puts back for `item`. */
export function takeApartActionPhrase(plugin: string, item: string, plan: Pick<TakeApartPlan, 'placed' | 'newlyOffered'>): string {
  if (!plan.placed.length) return `Off takes ${plugin} apart there so ${item} can be off alone`;
  const addedKeys = new Set(plan.newlyOffered.map(p => `${p.kind}:${p.key}`));
  const back = plan.placed.filter(p => !addedKeys.has(`${p.kind}:${p.key}`)).map(p => p.name);
  const added = plan.newlyOffered.map(p => p.name);
  const putPhrase = back.length && added.length ? `puts back ${andList(back)} and adds ${andList(added)} alone`
    : added.length ? `adds ${andList(added)} alone` : `puts back ${andList(back)} alone`;
  return `Off takes ${plugin} apart there and ${putPhrase}, so ${item} can be off alone`;
}

function hasIt(item: PluginItemAt, facts: LineFacts): LineControl {
  const { box, marketName } = facts;
  const tool = names[item.tool], plugin = item.install.plugin, plan = takeApartPlan(item, facts);
  const takeApart = plan ? { title: `${facts.item!.name} in Claude Code: on, with ${plugin}. ${takeApartActionPhrase(plugin, facts.item!.name, plan)}; it asks first.`, plan } : undefined;
  const note = takeApart ? 'Claude Code loads plugins whole.' : claudeSkillNote(item, facts);
  const reply = <T extends LineControl>(ctrl: T): T => ({ ...ctrl, ...(note ? { uninstallTitle: note } : {}), ...(takeApart ? { takeApart } : {}) });
  // On any tool's tab, an item a tool loads only whole: its line turns the plugin off by that tool's own setting for its installed id
  // alone (matrix.ts switchPluginItem `byTool`), whatever lists it, so no line on a tab unticks the plugin's box (keep-out).
  const asSwitch = !!facts.tab && !ownSwitch(item);
  const whole = wholeTurn(item);
  const turn = (): LineControl => ({ control: 'turn', title: `Turns ${whole}.` });
  // Installed whole and off: shown one way, whoever turned it off; one click ticks its box (marketplaces.ts turn let-in), for its tool
  // alone. On a tab, where no listing here has a box to tick (unlisted, which one can't be told, or held), the tool's own setting.
  if (item.install.off) {
    if (asSwitch && box && (typeof box !== 'object' || box.off)) return reply(turn());
    if (box === 'unlisted') return reply(none(marketName === DIRECTORY ? FROM_DIRECTORY : `Off in ${tool}. ${capital(unlisted(marketName))}, so it can’t be turned on from here.`));
    if (box === 'ambiguous') return reply(none(`Off in ${tool}. ${twoNamed(marketName, plugin)}, so which one to turn on can’t be told here.`));
    if (box?.off) return reply(none(box.off));
    if (!box) return reply(none(`Off in ${tool}.`));
    return reply(button('let-in', `Turns ${plugin} on in ${tool}.`));
  }
  // The switch: a click that turns this item alone, one that can't be written (its reason on it), and a plugin that is this item alone.
  if (cantSwitch(item) || !whole || !bringsMore(item)) return reply({ control: 'switch' });
  if (asSwitch) return reply(turn());
  if (box === 'unlisted') return reply(none(marketName === DIRECTORY ? FROM_DIRECTORY : `${capital(unlisted(marketName))}, so it can’t be turned off from here.`));
  if (box === 'ambiguous') return reply(none(`${twoNamed(marketName, plugin)}, so which one to turn off can’t be told here.`));
  if (box?.off) return reply(none(box.off));
  if (!box) return reply(none(''));
  return reply(button('keep-out', `Turns ${whole}.`));
}

function install(facts: LineFacts): LineControl {
  const { tool, kind, plugin, marketName, box, parts, yours = [], item } = facts;
  const where = names[tool];
  const placeable = typeof box === 'object' && !box.ticked && (!box.off || !!box.installOnly);
  // No listing, or its catalog dropped it: each line its short status, the reason after it (a plugin's row's tag says it once where unlisted).
  if (box === 'unlisted' || facts.dropped) return none('Can’t install here', `${facts.unknownHere ? '' : `Not installed in ${where}. `}${marketName === DIRECTORY && !facts.dropped ? 'It comes from the Anthropic Directory, which only Claude Code installs from.' : `${capital(missing(facts))}, so it can’t be installed from here.`}`);
  if (box === 'ambiguous') return none(`Not installed in ${where}. ${twoNamed(marketName, plugin)}, so which one to install it from can’t be told here.`);
  if (box?.off) return (placeable && putOnly(facts)) || none(box.off);
  if (!box || box.ticked) return none(`Not installed in ${where}.`);
  const mine = yours.length ? yoursStay(yours) : '';
  // Copilot CLI can then switch only its skills and MCP servers one by one.
  const switches = parts ? ' Its skills and MCP servers can then be switched off one by one.' : '';
  const counts = parts && tool === 'claude-cli' ? countOf(parts) : '';
  // Codex's line names its first limit; the hover names each, as "In each tool" says them.
  const limits = parts && tool === 'codex-cli' ? limitsIn(tool, parts).map(limit => `${limit.component} ${limit.text}`) : [];
  const notLoadedNote = !loadsKind(tool, kind)
    ? facts.placedAlone
      ? ` ${where} doesn’t load a plugin’s ${partWords[kind][1]}; ${item ? item.name : `this ${partWords[kind][0]}`} keeps its own switch.`
      : ` ${where} doesn’t load a plugin’s ${partWords[kind][1]}, so installing ${plugin} won’t bring ${item ? item.name : `this ${partWords[kind][0]}`} there${putOnly(facts) ? '; use its switch first to place it alone' : ''}.`
    : '';
  const title = tool === 'copilot-cli' ? [`Installs ${plugin} in ${where}.${switches}`, mine].filter(Boolean).join(' ')
    : `Installs ${plugin} in ${where}${counts ? `, with its ${counts} on` : ''}.${limits.length ? ` In ${where}: ${limits.join('; ')}.` : ''}${yours.length ? ` ${mine}` : ''}`;
  // What comes whole, where its marketplace says what it holds, leads Install's hover (its line's box says no more: matrix.ts
  // pluginLine), beside Put only <item> here or alone.
  const comes = parts ? `${comesWhole(parts, tool, kind, item)}. ` : '';
  const fullTitle = `${comes}${title}${notLoadedNote}`;
  return putOnly(facts, { act: 'install', title: fullTitle }) ?? button('install', fullTitle);
}

/**
 * What installing the plugin in a tool that takes plugins brings beside this item (`kind`, `item`), as its marketplace counts
 * it: "Comes whole, with 1 other skill, 1 MCP server and its hooks". Claude Code: each part it loads, this one not counted
 * (where the listing has it: a skill by its name, where those are known), commands, and its hooks where it runs them. Copilot
 * CLI: its agents, commands and hooks (its skills are read by a rule of its own, a skills folder the entry names). Codex reads
 * its own manifest, which the counts don't follow: its first limit instead (pluginstatus.ts limitNote), as its box says it.
 */
function comesWhole(parts: Components, tool: HarnessId, kind: PartKind, item?: { name: string }): string {
  if (tool === 'codex-cli') return ['Comes whole', limitNote(limitsIn(tool, parts))].filter(Boolean).join('. ');
  const self = kind === 'skill' && item && parts.skillNames && !parts.skillNames.includes(item.name) ? 0 : 1;
  const kinds = (tool === 'claude-cli' ? ['skill', 'mcp', 'agent'] as const : ['agent'] as const).flatMap(each => {
    const n = listed(parts, each) - (each === kind ? Math.min(self, listed(parts, each)) : 0);
    return n ? [`${n} ${each === kind ? 'other ' : ''}${partWords[each][n === 1 ? 0 : 1]}`] : [];
  });
  const along = [...kinds, counted(parts.commands, 'command'), parts.hooksIn.includes(tool) ? 'its hooks' : ''].filter(Boolean);
  return along.length ? `Comes whole, with ${andList(along)}` : 'Comes whole';
}

/**
 * Whole-plugin placement for a tool that takes no plugins (Pi, OpenCode, Antigravity), in words for its box's hover ("Puts <plugin>’s
 * skills and agents into Pi, following the plugin."), when the tool's box is unblocked and unticked (or selectively mixed) and at least one supported part
 * can still go in past his own names; undefined otherwise. Shared by `place` and canonical plugin-linked rows (matrix.ts libraryWhole).
 */
export function placeWhole(facts: LineFacts): string | undefined {
  const { tool, plugin, box, parts, yours = [] } = facts;
  if (takesPlugins(tool) || typeof box !== 'object' || box.off || (box.ticked && !facts.selective)) return undefined;
  const kinds = (['skill', 'agent', 'mcp'] as const).filter(kind => holds(tool, kind) && (!parts || listed(parts, kind) > 0));
  const clashed = (kind: 'skill' | 'agent' | 'mcp') => (kind === 'skill' && parts?.skillNames
    ? parts.skillNames.filter(name => yours.some(part => samePart(part, { kind: 'skill', name }))).length
    : yours.filter(part => part.kind === kind).length);
  if (parts && (!kinds.length || (yours.length && kinds.every(kind => clashed(kind) >= listed(parts, kind))))) return undefined;
  const cannot = [parts?.hooks ? 'hooks' : '', parts?.commands ? 'commands' : ''].filter(Boolean);
  const kindsList = andList(kinds.map(kind => partWords[kind][1]));
  return [`Puts ${plugin}’s ${kindsList} into ${names[tool]}, following the plugin.`, yours.length ? yoursStay(yours) : '',
    cannot.length ? `${capital(andList(cannot))} can’t.` : ''].filter(Boolean).join(' ');
}

function place(facts: LineFacts): LineControl {
  const { tool, plugin, marketName, box, yours = [] } = facts;
  const where = names[tool];
  if (box === 'unlisted' || facts.dropped) return none('Can’t put its items here', `${where} takes no plugins, and ${missing(facts)}, so its items can’t be put there.`);
  if (box === 'ambiguous') return none(`${where} takes no plugins, and ${twoNamed(marketName, plugin).replace(/^M/, 'm')}, so which one to put its items from can’t be told here.`);
  if (box?.off) return none(box.off);
  if (!box) return none(`${where} takes no plugins.`);
  // Ticked (and not selectively filled): the plugin's other items are there, and a tick can't bring this one (its line on the plugin's page has why).
  if (box.ticked && !facts.selective) return none(`${plugin}’s other items are in ${where}, following the plugin; this one isn’t.`);
  // No number is promised: what goes in is counted by the placement itself, in its result (pluginstate.ts runLine). Where a name of
  // his own is there for each of its parts of each kind its marketplace lists, nothing could go in.
  const whole = placeWhole(facts);
  if (!whole) return none(yours.length ? yoursStay(yours, `, so none of ${plugin}’s items can go into ${where}.`) : `None of ${plugin}’s items can go into ${where}.`);
  return putOnly(facts, { title: whole }) ?? button('place', whole);
}

/**
 * Put only <item> here (`only`), where the item is known, the tool holds its kind and it is no name of his there; `alt`: the whole
 * plugin's act beside it, where there is one. Its hover names the tools that read the copy it places (`readers`).
 */
function putOnly({ tool, kind, plugin, yours = [], item, readers = [] }: LineFacts, alt?: LineAlt): LineControl | undefined {
  if (!item || !holds(tool, kind) || yours.some(part => samePart(part, { kind, name: item.name }) || samePart(part, { kind, name: item.key }))) return undefined;
  const also = readers.length ? ` If on, ${readsIt(readers)} too.` : '';
  return { control: 'button', act: 'place', label: `Put only ${item.name} here`, title: `Puts only ${item.name} into ${names[tool]}, following ${plugin}.${also}`,
    only: { kind, key: item.key }, ...(alt ? { alt } : {}) };
}

/** That his own of the plugin's names stay his: "Your own triage stays as it is." A line's hover or sentence says it before its act. */
export const yoursStay = (yours: PartRef[], then = '.') => `Your own ${andList(yours.map(part => part.name))} ${yours.length === 1 ? 'stays as it is' : 'stay as they are'}${then}`;
const twoNamed = (marketName: string, plugin: string) => `More than one marketplace here named “${marketName}” lists ${plugin}`;

/** "1 agent", "2 commands", or '' for none. */
const counted = (count: number, noun: string) => (count ? `${count} ${noun}${count === 1 ? '' : 's'}` : '');
/** How many of a kind its marketplace lists in the plugin. */
const listed = (parts: Components, kind: PartKind) => ({ skill: parts.skills, agent: parts.agents, mcp: parts.mcp })[kind];
/** The plugin's skills, agents and MCP servers its marketplace lists, in words: "3 skills and 1 MCP server". */
const countOf = (parts: Components) => andList((['skill', 'agent', 'mcp'] as const)
  .flatMap(kind => (listed(parts, kind) ? [`${listed(parts, kind)} ${partWords[kind][listed(parts, kind) === 1 ? 0 : 1]}`] : [])));

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
