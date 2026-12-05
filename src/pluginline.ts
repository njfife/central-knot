// A tool's line on a plugin's item opened in the Library or on a tool's tab, without the DOM: THE RULE for its control and visible
// line words, in one place (lineControl), for both a plugin-only row and a library row a plugin also supplies. A switch where a click
// changes only this item in that tool (pluginswitch.ts click, as before); a button where a click acts on the whole plugin (Install
// <plugin>, Put its <kinds> here, Turn the plugin on or off; matrix.ts pluginLine draws static On/Off beside a non-switch installed
// line), with only what the button and tool name don't already say; where the tool lacks the plugin, the item is known and the tool
// holds its kind, `place` with `only` (drawn as an Off switch for Put only <item> here in matrix.ts pluginLine) and Install whole
// plugin or Put all of <plugin>'s items here as a second act (`alt`); a sentence alone where nothing can be done. On a tool's tab
// (`tab`) each line acts on its own tool alone (Install, Put only, Turn the plugin on or off, Uninstall…): a whole plugin's Off by
// that tool's own setting (`turn`, and a whole-plugin switch `byTool`: matrix.ts pluginLine), never its box's untick, and its On by
// its box ticked for that tool alone where a listing here has it (hasIt); whole placement is not offered there (`libraryOnly`: the row
// says once where it is done, placedInLibrary).
// A placement follows the plugin (act `place`): said once in “In each tool” (matrix.ts pluginDetails / details, from `follows`),
// never on each line.
// Where the tool has the item, what a click turns is pluginswitch.ts's answer (wholeTurn); where it lacks the plugin, whether it may go
// in is the plugin's box on its own page (pluginstatus.ts boxOf), asked of the Plugins page's view (pluginstate.ts lineBox).
// Elsewhere: the buttons' clicks (pluginstate.ts turnFromLine, a plugin's turn in main), and their result on the line that acted
// (pluginstate.ts LineResult); the line drawn (matrix.ts pluginLine); Profiles' Turn on <plugin> in <Tool>, this rule's let-in asked
// for a held profile's plugin off in a tool (profilespage.ts wayPast); which of a library row's lines are a plugin's (matrix.ts
// rowPluginFacts: in a tool that takes plugins and lacks it, and in Pi, OpenCode and Antigravity while the item is Off, where
// Put its <kinds> here puts them there again after its Undo); and the others, the library's own (libraryrow.ts detailLine).
import { limitsIn } from './pluginoutcomes.ts';
import { DIRECTORY, FROM_DIRECTORY, limitNote, loadsKind, partWords, samePart } from './pluginstatus.ts';
import { cantSwitch, ownSwitch, wholeAlso, wholeTurn, type PluginItemAt } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { andList, orList, readsIt, toolNames as names } from './words.ts';
import type { Components, HarnessId, InstalledPlugin, OfferedPart, PartKind, PartRef, YourName } from './types.ts';

/**
 * What a line's button does: install the plugin, put its items in a tool that takes no plugins, or turn the whole plugin off or on
 * there as its box on the plugin's page does (`keep-out`, `let-in`).
 */
export type LineAct = 'install' | 'place' | 'keep-out' | 'let-in';
/**
 * A line's control. A button's `only`: its placement puts that one item in (drawn as an Off switch by matrix.ts pluginLine;
 * marketplaces.ts turn, pluginlibrary.ts ItemsAsk `only`); `alt`: a second act beside it, without `only` (Install whole
 * plugin in a tool that takes plugins, else Put all of <plugin>'s items here); `uninstallTitle`: Claude Code's whole-plugin
 * explanation placed on Uninstall… and in the row's In each tool (?) card (matrix.ts pluginLine); `libraryOnly`: on a tool's tab,
 * where the Library offers the whole plugin's placement, not offered (its pass and its Undo can write in other tools): the row
 * says once where it is done, for every such line (placedInLibrary).
 */
export type LineControl = ({ control: 'switch'; sentence: string }
  | { control: 'button'; act: LineAct; label: string; sentence: string; title: string; only?: Pick<YourName, 'kind' | 'key'>; alt?: LineAlt }
  /** On a tool's tab, the whole plugin's turn by the item's switch's click (pluginswitch.ts click), by that tool's own setting alone (matrix.ts switchPluginItem `byTool`). */
  | { control: 'turn'; label: string; sentence: string; title: string }
  /** `title`: the reason behind a short `sentence`, on its hover. */
  | { control: 'none'; sentence: string; title?: string }) & { uninstallTitle?: string; libraryOnly?: true };
export type LineAlt = { label: string; title: string; act?: LineAct };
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
   * tools that have it have it from two of them: matrix.ts lineFacts).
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
  /**
   * On a tool's tab; unset in the Library. There every line acts on its own tool alone: a whole plugin's Off by that tool's own setting
   * (`turn`), never by the plugin's box, its On by the box ticked for that tool alone where a listing here has it (hasIt); whole
   * placement into a tool that takes no plugins is not offered (`libraryOnly`).
   */
  tab?: true;
  /** What the tool has installed isn't known: its own record of its plugins can't be read (its mark on the plugin's page `unknown`). */
  unknownHere?: boolean;
  /** The listing's catalog was read and no longer lists the plugin, which a tool still has (pluginstatus.ts cantInstallAgain `gone`). */
  dropped?: boolean;
}

const button = (act: LineAct, label: string, sentence: string, title: string): Extract<LineControl, { control: 'button' }> => ({ control: 'button', act, label, sentence, title });
const none = (sentence: string, title?: string): LineControl => ({ control: 'none', sentence, ...(title ? { title } : {}) });

/** Whether a line's control places the item, or the plugin's items, there following the plugin (Put only, Put its <kinds> here): what the “In each tool” card says once. */
export const follows = (control: LineControl) => control.control === 'button' && control.act === 'place';

/** A tool's line: its control, and what its sentence says. */
export function lineControl(facts: LineFacts): LineControl {
  return facts.through ? hasIt(facts.through, facts) : facts.installed ? none(lacksIt(facts.installed, facts.kind, facts.shownOn))
    : takesPlugins(facts.tool) ? install(facts) : place(facts);
}

/** On a tool's tab, said once under a row's lines: where the Library offers putting the plugin's items into `tools` (its `libraryOnly` lines). */
export const placedInLibrary = (tools: HarnessId[]) => `Putting its items into ${orList(tools.map(tool => names[tool]))} is done in the Library ›`;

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
/** The line's words beside Turn the plugin off: what else of the plugin turns with this item there. */
const withPlugin = (item: PluginItemAt) => { const also = wholeAlso(item).words; return also ? `With the plugin · ${also}` : 'With the plugin'; };
/** Whether the plugin brings anything in its tool besides this item: another item, or hooks. */
const bringsMore = (item: PluginItemAt) => item.install.items.some(entry => !samePart(entry, item)) || !!item.install.hooks?.length;

function claudeSkillNote(item: PluginItemAt, facts: LineFacts): string | undefined {
  if (item.tool !== 'claude-cli' || item.kind !== 'skill') return undefined;
  const matches = facts.item && Array.isArray(facts.offeredItems) ? facts.offeredItems.filter(part => part.kind === item.kind && part.key === facts.item!.key) : [];
  const offered = matches.length === 1 ? matches[0] : undefined;
  const canPlace = !!facts.uninstallOffered && !!facts.rowSurvivesUninstall && !!offered && !offered.unreadable && !offered.leftOut && !offered.cannot?.[item.tool] && !!putOnly(facts);
  return canPlace ? 'Claude Code loads plugins whole: uninstall it to place just this skill here.' : 'Claude Code loads plugins whole.';
}

function hasIt(item: PluginItemAt, facts: LineFacts): LineControl {
  const { box, marketName } = facts;
  const tool = names[item.tool], plugin = item.install.plugin, note = claudeSkillNote(item, facts);
  const reply = <T extends LineControl>(ctrl: T): T => (note ? { ...ctrl, uninstallTitle: note } : ctrl);
  // On any tool's tab, an item a tool loads only whole: its line turns the plugin off by that tool's own setting for its installed id
  // alone (matrix.ts switchPluginItem `byTool`), whatever lists it, so no line on a tab unticks the plugin's box (keep-out).
  const asSwitch = !!facts.tab && !ownSwitch(item);
  const whole = wholeTurn(item);
  const turn = (label: string, sentence: string): LineControl => ({ control: 'turn', label, sentence, title: `Turns ${whole}.` });
  // Installed whole and off: shown one way, whoever turned it off; one click ticks its box (marketplaces.ts turn let-in), for its tool
  // alone. On a tab, where no listing here has a box to tick (unlisted, which one can't be told, or held), the tool's own setting.
  if (item.install.off) {
    if (asSwitch && box && (typeof box !== 'object' || box.off)) return reply(turn('Turn the plugin on', 'Installed'));
    if (box === 'unlisted') return reply(none(marketName === DIRECTORY ? FROM_DIRECTORY : `Off in ${tool}. ${capital(unlisted(marketName))}, so it can’t be turned on from here.`));
    if (box === 'ambiguous') return reply(none(`Off in ${tool}. ${twoNamed(marketName, plugin)}, so which one to turn on can’t be told here.`));
    if (box?.off) return reply(none(box.off));
    if (!box) return reply(none(`Off in ${tool}.`));
    return reply(button('let-in', 'Turn the plugin on', 'Installed', `Turns ${plugin} on in ${tool}.`));
  }
  // The switch: a click that turns this item alone, one that can't be written (said beside it), and a plugin that is this item alone.
  const held = cantSwitch(item);
  if (held) return reply({ control: 'switch', sentence: held });
  if (!whole) return reply({ control: 'switch', sentence: '' });
  if (!bringsMore(item)) return reply({ control: 'switch', sentence: 'Whole plugin' });
  if (asSwitch) return reply(turn('Turn the plugin off', withPlugin(item)));
  if (box === 'unlisted') return reply(none(marketName === DIRECTORY ? FROM_DIRECTORY : `${capital(unlisted(marketName))}, so it can’t be turned off from here.`));
  if (box === 'ambiguous') return reply(none(`${twoNamed(marketName, plugin)}, so which one to turn off can’t be told here.`));
  if (box?.off) return reply(none(box.off));
  if (!box) return reply(none(''));
  return reply(button('keep-out', 'Turn the plugin off', withPlugin(item), `Turns ${whole}.`));
}

function install(facts: LineFacts): LineControl {
  const { tool, kind, plugin, marketName, box, parts, yours = [], item } = facts;
  const where = names[tool];
  // Installing the plugin there wouldn't give this item (Codex loads no plugin's agents): only put alone, where its box can act, or
  // is off only for installing (installOnly).
  const placeable = typeof box === 'object' && !box.ticked && (!box.off || !!box.installOnly);
  if (!loadsKind(tool, kind)) return (placeable && putOnly(facts)) || none(`${where} doesn’t load a plugin’s ${partWords[kind][1]}.`);
  // No listing, or its catalog dropped it: each line its short status, the reason on its hover (the strip says it once where unlisted).
  if (box === 'unlisted' || facts.dropped) return none('Can’t install here', `${facts.unknownHere ? '' : `Not installed in ${where}. `}${marketName === DIRECTORY && !facts.dropped ? 'It comes from the Anthropic Directory, which only Claude Code installs from.' : `${capital(missing(facts))}, so it can’t be installed from here.`}`);
  if (box === 'ambiguous') return none(`Not installed in ${where}. ${twoNamed(marketName, plugin)}, so which one to install it from can’t be told here.`);
  if (box?.off) return (placeable && putOnly(facts)) || none(box.off);
  if (!box || box.ticked) return none(`Not installed in ${where}.`);
  const mine = yours.length ? yoursStay(yours) : '';
  // What comes with this item, before Install, where its marketplace says what it holds: one sentence for the three tools.
  const sentence = [parts ? comesWhole(parts, tool, kind, item) : '', mine].filter(Boolean).join('. ');
  // Copilot CLI can then switch only its skills and MCP servers one by one.
  const switches = parts ? ' Its skills and MCP servers can then be switched off one by one.' : '';
  const counts = parts && tool === 'claude-cli' ? countOf(parts) : '';
  // Codex's line names its first limit; the hover names each, as "In each tool" says them.
  const limits = parts && tool === 'codex-cli' ? limitsIn(tool, parts).map(limit => `${limit.component} ${limit.text}`) : [];
  const title = tool === 'copilot-cli' ? [`Installs ${plugin} in ${where}.${switches}`, mine].filter(Boolean).join(' ')
    : `Installs ${plugin} in ${where}${counts ? `, with its ${counts} on` : ''}.${limits.length ? ` In ${where}: ${limits.join('; ')}.` : ''}${yours.length ? ` ${mine}` : ''}`;
  // Beside Put only <item> here, what comes whole leads Install whole plugin's hover.
  const comes = parts ? `${comesWhole(parts, tool, kind, item)}. ` : '';
  return putOnly(facts, { act: 'install', label: 'Install whole plugin', title: `${comes}${title}` }) ?? button('install', `Install ${plugin}`, sentence, title);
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
 * Whole-plugin placement for a tool that takes no plugins (Pi, OpenCode, Antigravity): its primary label ("Put its <kinds> here"),
 * alternate ("Put all of <plugin>’s items here") and tooltip, when the tool's box is unblocked and unticked and at least one
 * supported part can still go in past his own names; undefined otherwise. Shared by `place` and canonical plugin-linked rows.
 */
export function placeWhole(facts: LineFacts): { label: string; alt: LineAlt; title: string } | undefined {
  const { tool, plugin, box, parts, yours = [] } = facts;
  if (takesPlugins(tool) || typeof box !== 'object' || box.off || box.ticked) return undefined;
  const kinds = (['skill', 'agent', 'mcp'] as const).filter(kind => holds(tool, kind) && (!parts || listed(parts, kind) > 0));
  const clashed = (kind: 'skill' | 'agent' | 'mcp') => (kind === 'skill' && parts?.skillNames
    ? parts.skillNames.filter(name => yours.some(part => samePart(part, { kind: 'skill', name }))).length
    : yours.filter(part => part.kind === kind).length);
  if (parts && (!kinds.length || (yours.length && kinds.every(kind => clashed(kind) >= listed(parts, kind))))) return undefined;
  const cannot = [parts?.hooks ? 'hooks' : '', parts?.commands ? 'commands' : ''].filter(Boolean);
  const kindsList = andList(kinds.map(kind => partWords[kind][1]));
  const title = [`Puts ${plugin}’s ${kindsList} into ${names[tool]}, following the plugin.`, yours.length ? yoursStay(yours) : '',
    cannot.length ? `${capital(andList(cannot))} can’t.` : ''].filter(Boolean).join(' ');
  return { label: kinds.length ? `Put its ${kindsList} here` : 'Put its items here', alt: { label: `Put all of ${plugin}’s items here`, title }, title };
}

function place(facts: LineFacts): LineControl {
  const { tool, plugin, marketName, box, yours = [] } = facts;
  const where = names[tool];
  if (box === 'unlisted' || facts.dropped) return none('Can’t put its items here', `${where} takes no plugins, and ${missing(facts)}, so its items can’t be put there.`);
  if (box === 'ambiguous') return none(`${where} takes no plugins, and ${twoNamed(marketName, plugin).replace(/^M/, 'm')}, so which one to put its items from can’t be told here.`);
  if (box?.off) return none(box.off);
  if (!box) return none(`${where} takes no plugins.`);
  // Ticked: the plugin's other items are there, and a tick can't bring this one (its line on the plugin's page has why).
  if (box.ticked) return none(`${plugin}’s other items are in ${where}, following the plugin; this one isn’t.`);
  // No number is promised: what goes in is counted by the placement itself, in its result (pluginstate.ts runLine). Where a name of
  // his own is there for each of its parts of each kind its marketplace lists, nothing could go in.
  const whole = placeWhole(facts);
  if (!whole) return none(yours.length ? yoursStay(yours, `, so none of ${plugin}’s items can go into ${where}.`) : `None of ${plugin}’s items can go into ${where}.`);
  if (!facts.tab) return putOnly(facts, whole.alt) ?? button('place', whole.label, yours.length ? yoursStay(yours) : '', whole.title);
  // On a tool's tab the whole placement stays in the Library (its pass and its Undo can write in other tools): not offered.
  return { ...(putOnly(facts) ?? none(yours.length ? yoursStay(yours) : '')), libraryOnly: true };
}

/**
 * Put only <item> here (`only`), where the item is known, the tool holds its kind and it is no name of his there; `alt`: the whole
 * plugin's act beside it, where there is one. Its sentence says the tool's state where it takes plugins (Not installed, unless what
 * it has can't be read) and his own names there that stay his; its hover, the tools that read the copy it places (`readers`).
 */
function putOnly({ tool, kind, plugin, yours = [], item, readers = [], unknownHere }: LineFacts, alt?: LineAlt): LineControl | undefined {
  if (!item || !holds(tool, kind) || yours.some(part => samePart(part, { kind, name: item.name }) || samePart(part, { kind, name: item.key }))) return undefined;
  const sentence = [takesPlugins(tool) && !unknownHere ? 'Not installed' : '', yours.length ? yoursStay(yours) : ''].filter(Boolean).join('. ');
  const also = readers.length ? ` If on, ${readsIt(readers)} too.` : '';
  return { control: 'button', act: 'place', label: `Put only ${item.name} here`, sentence, title: `Puts only ${item.name} into ${names[tool]}, following ${plugin}.${also}`,
    only: { kind, key: item.key }, ...(alt ? { alt } : {}) };
}

/** That his own of the plugin's names stay his: "Your own triage stays as it is." A line's sentence before its act says it. */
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
