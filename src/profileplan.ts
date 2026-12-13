// Profiles' rules, pure (no files, no DOM). Read by profiles.ts (which carries a switch out), profilemigrate.ts, the Profiles
// page, History's page and the menus (main.ts), so each says the same. The profiles file and the switch itself are profiles.ts's.
// - A profile names library items (`skill:<key>`, `agent:<key>`, `mcp:<key>`) and, when `switchesPluginItems` is true, plugins'
//   items (`plugin:<kind>:<key>`, pluginItemId). Switching turns named items On and others Off (switchPlan), and when
//   `switchesPluginItems` is true each plugin copy wherever its tool has a switch for one item (pluginPlan).
// - Where it keeps each of its library items out is effectiveOut's alone: of the tools the item's kind is managed in, those
//   outside its `tools` and its `out` for the item; a profile with neither, and any tool not managed, keep the Library's
//   keep-outs. switchPlan's `except` sets them, inUse compares them, listedChanges says them (`Changes tools`), undoPlan puts
//   them back; toolsOf is the tools its strip ticks, withTool a tick there; outNow fills `out` from the Library; itemTools is
//   one item's own tools a row offers, outWithTool a tick there.
// - Claude Code has no switch for one skill of a plugin, so there a profile that chooses plugin items has a plugin on while it
//   ticks any item the plugin brings there and off while it ticks none (takenWhole, the one rule; a skill it leaves out comes on
//   with a ticked one: comesWith, PluginTurn `along`; the plugins a switch turns on or off there: wholeTurns). One run per plugin
//   carries it out (wholeRuns: its MCP servers' and agents' own switches first, then the plugin's), whose steps History keeps for
//   the Undo (`wholeSteps`, pluginUndo); said before by switchPreview and the Profiles page, after by wholeSaid.
// - In Copilot CLI a plugin's MCP server and any other server of the exact same bare name are one switch (`disabledMcpServers`;
//   while both his own and a plugin's are configured, Copilot CLI runs the plugin's). The same rule applies for each copy of a
//   name from what the switch will leave configured: kept on when the profile names it or another live member (`copilotKeptOnBy`),
//   or an unmanaged found entry holds that name; off otherwise. With `switchesPluginItems` false, `pluginPlan` includes only
//   Copilot CLI copies toward on sharing a named server (never held). Two writers share this rule without overlap (`withCopilotOff`):
//   when a switchable Copilot CLI plugin copy covers a name, `pluginPlan` / `pluginUndo` owns it and `plugins.ts setPart` writes it;
//   otherwise a standing rule rides on `LiveItem.copilotOff` (`switchPlan`, `inUse`, `switchPreview`, `copilotUndo`) and
//   `profiles.ts runCopilotRules` writes it.
// - `inUse` holds while a profile is switchable and a switch changes and holds nothing (never stored); while none is, `profileNow`
//   prefers the one in use by match before while Apply or recovery can act on it (`inferredNow`, kept in memory by main.ts from one
//   view of the open home to the next), else the one last switched to (`lastSwitched`, from History, never stored either), named
//   `Everyday · changed` (`applyUndoRestoreId` decides when undoing an Apply restores `inferred`): `profileNow` is the one rule every place that names
//   the profile in use asks; `switchSaid`, `switchOffer` and `listedChangeCount` are the shared rules for switch eligibility and listed changes, and `statusMenuRows` orders the status bar's profile menu (a heading, Apply and See changes… under `changed`). `endedByChanges` says before a Library click which in use it would end (its changes projected over the
//   live and plugin items: projected), by the rule its result says after it (`endedProfiles`), and the name every place would then give;
//   `listedPlugins` is the one rule for which plugin rows
//   a profile lists, `listedChanges` gives each listed changing row once, in one of four groups (CHANGE_GROUPS: Turns on, Still loads,
//   Turns off, the tools-only changes; heads: changeHead), with its cell words (read by Profiles, the status bar menu and
//   `switchPreview`; `allItemsTipWords` words Profiles' `All M` hover). Still loads holds the rows a switch turns off where
//   Central Knot writes them that a copy it doesn't write keeps loading (a plugin's among them, while the switch turns that plugin's
//   item nowhere there): which, how and where (`keptOn`, `stillLoadMap`; how: `keptHow`; where, in the rows' words: `loadPlace`;
//   where they go off and still load, said once for several: `offInWords`, `sharedOffIn`; several counted in one sentence:
//   `stillWords`); what a profile leaves out that still loads, switched to or in use, is `leftLoading`'s. A plugin's item goes among
//   those turned on or off as `plugUp` says. `switchPreview` (`PLUGIN_ITEMS_STAY`, `pluginStayNote`) gives
//   `{ line, menu, card, tip?, forecast? }`: in use, how many it leaves out still load ("Still loads 2", `leftLoading`); else the
//   groups' heads and counts (`line`, the header's links; `menu`, the status bar's row,
//   the card for a plugin item turned both ways or a profile that leaves plugin items alone while plugin items turn); the native
//   menus' sentence, which `switchSaid` gives Switch too (`card`: what it counts, those that still load apart); the `(?)` for what
//   the links don't say (`tip`); Apply to my tools' row naming four or fewer (`forecast`). A switch's result says what it did in the
//   same counts (`switchDid`, `switchDidWords`), those that still load read from the view after it; History's line keeps its
//   own (changeWords over entryTurns). `undoPlan`, `pluginUndo` and `copilotUndo` revert items still as left, never re-disabling a
//   Copilot CLI name a server of his uses now (`onAfterUndo`, `copilotHasYours`), and `undoOffered` (`undoInHome`) is the one rule
//   both History and the header ask. `itemRowState` and `pluginLiveState` word an item's live state for its row tooltip. Dormant ids
//   stay skipped; plugin-linked library items belong to `pluginLive` (`pluginItemKey`), not `liveItems`; found-only rows no
//   profile can tick are listed by `leftOutItems` (`FoundEntry`, worded by `leftOutWords`).
import { aloneIn, earlierRootName, itemKey, wantedIn, type ItemKind, type LibraryItem } from './library.ts';
import { hashesOf, keptByOff, placeOf, type LoadWay } from './libraryrow.ts';
import { plural } from './model.ts';
import { itemThrough, pluginOnIn } from './pluginrows.ts';
import { isWhole, opposites, type PluginOp } from './pluginplan.ts';
import { loadsKind, pageOfPart, pluginOff, samePart } from './pluginstatus.ts';
import { cantSwitch, hasOwnSwitch, itemOffNow, itemSaid, onNow, ownSwitch, type PluginItemAt } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { groupBy } from './model.ts';
import { andList, byToolOrder, changedName, harnessIds, keptOutWords, kindNouns, sameTools, toolNames } from './words.ts';
import type { ExceptSwitched, HarnessId, HistoryEvent, HomeView, InstalledPlugin, LibraryFacts, PluginItem, PluginSwitched, Profile, ProfileEdit, ProfilesView, Change } from './types.ts';

/** What every screen calls the state where no profile is in use and none was last switched to, or that one is gone (profileNow). */
export const NO_PROFILE = 'No profile';

/** A profile's name for a library item: its kind and key, `skill:notes`. */
export const itemId = (kind: ItemKind, key: string) => `${kind}:${key}`;
/**
 * A plugin's item's plan key, one rule for each tool's copy, installed whole (a PluginItem, by its `keyName`) or placed in Pi or
 * OpenCode (a library item linked to the plugin, by its name, as pluginlibrary.ts readPlugin named it): `plugin@marketplace/item`,
 * a skill by its folder's name (one at the plugin's root by the plugin's) and an agent by its file's, compared as library keys
 * are (itemKey), an MCP server by its name as written. Not the name a tool's switch takes (PluginItem `name`).
 */
export const pluginItemKey = ({ plugin, marketName }: { plugin: string; marketName: string }, item: Pick<PluginItem, 'kind' | 'name' | 'keyName'>) =>
  `${plugin}@${marketName}/${item.kind === 'mcp' ? item.name : itemKey(item.keyName ?? item.name)}`;

/**
 * A profile's name for a plugin's item: `plugin:`, its kind and pluginItemKey, `plugin:skill:document-tools@team-tools/pdf`.
 * A library item's id begins with its kind, so none is one of these, whatever its name holds.
 */
export const pluginItemId = (kind: ItemKind, key: string) => `plugin:${itemId(kind, key)}`;

/**
 * A live library item (not deleted) as profiles see it. `except`: tools kept out of; `copilotOff`: exact Copilot CLI name currently
 * disabled in settings.json; `loadsElsewhere`: each tool that still loads it once an Off removes what Central Knot wrote, and how
 * (libraryrow.ts keptByOff, from the view: homeItems), with `copiesIn`, the tools that hold a copy of it now (LibraryFacts `copies`).
 */
export interface LiveItem { id: string; kind: ItemKind; key: string; name: string; on: boolean; except: LibraryItem['except']; copilotOff?: string; loadsElsewhere?: LoadsThere[]; copiesIn?: HarnessId[];
  /** The tools its kind is managed in here, where the caller knows them: only those are a profile's to decide (effectiveOut). */ managed?: HarnessId[] }
/** One tool that still loads an item of his once Off, and how; `through` and `plugin`, for a plugin's copy (way `plugin`), that plugin's item and name. */
export interface LoadsThere { tool: HarnessId; way?: LoadWay; through?: string; plugin?: string }
/**
 * The tools that keep an item on once a switch turns it off (keptOn): for his item, `how`, the one way all of them share
 * (libraryrow.ts LoadWay), and `plugin` when all load through one plugin; for a plugin's, `how: 'plugin'` where every copy keeping it
 * comes from an installed plugin (none placed alone), and `turnsOn` where the switch itself turns one of them on (Copilot CLI's, by its shared name).
 * `off`: the tools it goes off in, which don't keep it on.
 */
export interface KeptOn { tools: HarnessId[]; how?: LoadWay; turnsOn?: true; plugin?: string; off?: HarnessId[] }

/** Each kind's items as the library holds them, deleted ones too (types.ts LibraryView `library`, or a kind's record). */
export type Libraries = Record<ItemKind, Record<string, LibraryItem>>;

const KINDS = ['skill', 'mcp', 'agent'] as const;
/** Whether a library item is linked to a plugin the home records (`plugins`: their ids), so it follows that plugin's switch. */
const linkedToPlugin = (item: LibraryItem, plugins: ReadonlySet<string>) => !!item.source && plugins.has(item.source);

/**
 * Every live library item of the person's own that profiles act on, skills first, then MCP servers, then agents: all but those
 * linked to a plugin (`plugins`: the ids of the plugins the home records), which are that plugin's items (pluginLive); where the
 * managed tools are given, each with those that hold its kind (presence.ts holds): the page and the switch decide the same.
 */
export function liveItems(libraries: Libraries, plugins: ReadonlySet<string>, managed?: readonly HarnessId[]): LiveItem[] {
  return KINDS.flatMap(kind => Object.values(libraries[kind]).filter(item => !item.deleted && !linkedToPlugin(item, plugins))
    .map(({ key, name, on, except }) => ({ id: itemId(kind, key), kind, key, name, on, except, ...(managed ? { managed: managed.filter(tool => holds(tool, kind)) } : {}) })));
}

/** Exact Copilot CLI server name for a library server (`row`: its LibraryFacts, if read). Shared with servers.ts rowFacts. */
export const copilotServerName = (row: Pick<LibraryFacts, 'copies' | 'plugin' | 'copilotName'> | undefined, name: string) => row?.copies['copilot-cli']?.folder ?? row?.plugin?.['copilot-cli']?.name ?? row?.copilotName ?? name;
/** Whether `row` holds an unmanaged found entry of exact name `server` in Copilot CLI (not On or applied there). */
const isFoundCopilot = (row: LibraryFacts, server: string, lib: LibraryItem | undefined, managed: boolean) =>
  row.copies['copilot-cli']?.folder === server && !(managed && (lib?.on || !!lib?.applied?.['copilot-cli']));
// Skills are held by every managed tool, so their page's tools are the managed ones.
const ownHomeItems = (home: Pick<HomeView, 'skills' | 'mcp' | 'agents' | 'profiles'>) => liveItems({ skill: home.skills.library, mcp: home.mcp.library, agent: home.agents.library },
  recordedPlugins(home), home.skills.tools);
/** Attaches uncovered Copilot CLI `disabledMcpServers` blocks (`copilotOff`) to live MCP items, excluding names a switchable Copilot CLI plugin copy covers (`plugins`: pluginLive). */
export function withCopilotOff(items: LiveItem[], rows: readonly LibraryFacts[], plugins: readonly PluginLive[]): LiveItem[] {
  const covered = new Set(plugins.flatMap(item => (item.kind === 'mcp' && item.copies.some(copy => copy.tool === 'copilot-cli' && copy.way === 'switch') ? [item.name] : [])));
  const off = new Map(rows.flatMap(row => (row.copilotOff && !covered.has(row.copilotOff) ? [[row.key, row.copilotOff]] : [])));
  return items.map(item => (item.kind === 'mcp' && off.has(item.key) ? { ...item, copilotOff: off.get(item.key) } : item));
}
/** A home view's live items that profiles act on, with any uncovered Copilot CLI `disabledMcpServers` block (`withCopilotOff`) and where each loads from a copy Central Knot doesn't write (`withLoads`). */
export const homeItems = (home: PluginHome, plugins: readonly PluginLive[] = pluginLive(home)): LiveItem[] =>
  withCopilotOff(ownHomeItems(home), home.mcp.items, plugins).map(item => withLoads(home, item));
/** A live item with the tools that still load it once Off (LiveItem `loadsElsewhere`), from its row in `home`: a plugin's copy where a plugin has it on (pluginrows.ts pluginOnIn). */
function withLoads(home: PluginHome, item: LiveItem): LiveItem {
  const page = pageOfPart[item.kind], view = home[page], facts = view.items.find(row => row.key === item.key);
  if (!facts) return item;
  const row = { ...facts, hashes: hashesOf(facts.copies), pluginOn: pluginOnIn(home, page, facts) };
  const kept = view.tools.flatMap((tool): LoadsThere[] => {
    const left = keptByOff(row, view.library[item.key], tool), via = left?.way === 'plugin' ? pluginItemThrough(home, item.kind, facts, tool) : undefined;
    return left ? [{ tool, ...left, ...via }] : [];
  });
  return kept.length ? { ...item, loadsElsewhere: kept, copiesIn: view.tools.filter(tool => !!facts.copies[tool]) } : item;
}
/** The plugin's item (`through`: pluginItemId) and plugin name whose copy a tool has a row of his through (pluginrows.ts itemThrough), where the tool has that plugin installed. */
function pluginItemThrough(home: PluginHome, kind: ItemKind, facts: LibraryFacts, tool: HarnessId): { through: string; plugin: string } | undefined {
  const at = itemThrough(home, pageOfPart[kind], facts, tool), part = at?.install.items.find(each => samePart(each, at));
  return part && { through: pluginItemId(kind, pluginItemKey(at!.install, part)), plugin: at!.install.plugin };
}
/** The ids of the plugins the home records. */
const recordedPlugins = (home: Pick<HomeView, 'profiles'>) => new Set(home.profiles.plugins?.map(entry => entry.id));

/** One item found in a tool, not in Central Knot yet (leftOutItems). */
export interface FoundEntry { kind: ItemKind; page: (typeof pageOfPart)[ItemKind]; facts: LibraryFacts }

/**
 * Every item found in a tool, not in Central Knot yet (libraryrow.ts placeOf), sorted by display name (case-insensitive,
 * tie-breaking by kind order then key). Deleted-only items with no copy and installed plugins' items are excluded.
 */
export function leftOutItems(home: HomeView): FoundEntry[] {
  return KINDS.flatMap(kind => {
    const page = pageOfPart[kind], { items, library } = home[page];
    return items.filter(row => placeOf(library[row.key]) === 'found').map(facts => ({ kind, page, facts }));
  }).sort((first, second) => first.facts.name.toLowerCase().localeCompare(second.facts.name.toLowerCase())
    || KINDS.indexOf(first.kind) - KINDS.indexOf(second.kind)
    || first.facts.key.localeCompare(second.facts.key));
}

/**
 * The Profiles page's Found fold summary (`line`: "Found, not added 5", the matches while Find has text) and hover (`title`) for
 * `items` (leftOutItems, optionally narrowed by Find); undefined when `items` is empty. The hover ends after the count when no add
 * action is available (`readOnly`, or opened with none addable).
 */
export function leftOutWords(
  items: readonly Pick<FoundEntry, 'kind'>[],
  options?: { find?: string; total?: number; addable?: number; open?: boolean; readOnly?: boolean },
): { line: string; title: string } | undefined {
  if (!items.length) return undefined;
  const counts: Record<ItemKind, number> = { skill: 0, mcp: 0, agent: 0 };
  for (const item of items) counts[item.kind]++;
  const breakdown = andList(KINDS.filter(kind => counts[kind]).map(kind => plural(counts[kind], kindNouns[pageOfPart[kind]].one, kindNouns[pageOfPart[kind]].many)));
  const one = items.length === 1, verb = one ? 'isn’t' : 'aren’t';
  const addable = options?.addable ?? items.length;
  const help = options?.readOnly ? ''
    : addable === 0 ? (options?.open ? '' : 'None can be added now. Open to see why.')
      : options?.open ? `Add ${one ? 'it' : 'an item'} to Central Knot before ticking in a profile.`
        : addable >= items.length ? `Open to add ${one ? 'it' : 'them'} to Central Knot before ticking in a profile.`
          : 'Open to add those that can be added, then tick them here.';
  const titleLead = options?.find ? `${breakdown} matching “${options.find}”` : `${breakdown} in your tools`;
  const more = options?.find && options.total && options.total > items.length ? ` (${options.total} total)` : '';
  return {
    line: `Found, not added ${items.length}`,
    title: `${titleLead} ${verb} in Central Knot yet${more}.${help ? ` ${help}` : ''}`,
  };
}

/** The tools `profile` itself keeps item `id` out of, any tool: outside its `tools`, and its `out` for it; undefined with neither. */
const keptOutBy = (profile: Pick<Profile, 'tools' | 'out'>, id: string) => (!profile.tools && !profile.out ? undefined
  : new Set([...profile.out?.[id] ?? [], ...harnessIds.filter(tool => profile.tools && !profile.tools.includes(tool))]));
/**
 * Where switching to `profile` keeps `item` out, in tool order: in each tool its kind is managed in (LiveItem `managed`; every
 * one where not given), as the profile keeps it out (keptOutBy); in the others, as the Library does. Undefined for a profile
 * with neither field (all saved before they were stored): the item's keep-outs stay as the Library has them.
 */
export function effectiveOut(profile: Pick<Profile, 'tools' | 'out'>, item: Pick<LiveItem, 'id' | 'except' | 'managed'>): HarnessId[] | undefined {
  const own = keptOutBy(profile, item.id);
  return own && harnessIds.filter(tool => (!item.managed || item.managed.includes(tool) ? own.has(tool) : item.except.includes(tool)));
}
/** A profile's `tools` once `tool` is ticked (`on`) or unticked on its strip: an untick leaves out that one, every other tool still in. */
export const withTool = (profile: Pick<Profile, 'tools'>, tool: HarnessId, on: boolean) =>
  (on ? [...profile.tools ?? [], tool] : (profile.tools ?? harnessIds).filter(other => other !== tool));
/** Whether a profile applies in `tool` (its `tools` names it, or it has none): a switch to it changes nothing in a tool it doesn't, a plugin's copy there included. */
export const appliesIn = (profile: Pick<Profile, 'tools'>, tool: HarnessId) => !profile.tools || profile.tools.includes(tool);
/** The managed tools a profile applies to (appliesIn): what its Tools strip ticks and the list counts. */
export const toolsOf = (profile: Pick<Profile, 'tools'>, managed: readonly HarnessId[]) => managed.filter(tool => appliesIn(profile, tool));
/** A profile's `out` as the Library has its ticked items now (`live`): each one's keep-outs, where it has any (profiles.ts saveProfile fills one in so). */
export const outNow = (profile: Pick<Profile, 'items'>, live: LiveItem[]) =>
  Object.fromEntries(live.filter(item => profile.items.includes(item.id) && item.except.length).map(item => [item.id, [...item.except]]));
/**
 * One ticked item's own tools in a profile (the Profiles page's row disclosure): those it offers (`shown`, the tools the profile
 * applies in that hold the item's kind: LiveItem `managed`) and of them those a switch puts it in (`ticked`: not kept out by
 * effectiveOut, or by the Library for a profile with neither field).
 */
export function itemTools(profile: Pick<Profile, 'tools' | 'out'>, item: Pick<LiveItem, 'id' | 'except' | 'managed'>) {
  const shown = toolsOf(profile, item.managed ?? []), out = effectiveOut(profile, item) ?? item.except;
  return { shown, ticked: shown.filter(tool => !out.includes(tool)) };
}
/**
 * A profile's `out` once `tool` is ticked (`on`) or unticked among item `id`'s own tools: its own map, or for a profile with none
 * yet the Library's keep-outs of every item it ticks (outNow), since a map sent whole replaces it and no other row may move; only
 * that entry changes, by that tool alone (never by its `tools`, so a tool ticked back in Applies in takes the item again).
 */
export function outWithTool(profile: Pick<Profile, 'items' | 'out'>, live: LiveItem[], id: string, tool: HarnessId, on: boolean): Record<string, HarnessId[]> {
  const base = profile.out ?? outNow(profile, live), was = base[id] ?? [];
  return { ...base, [id]: on ? was.filter(each => each !== tool) : [...new Set([...was, tool])] };
}
/**
 * The profile fields to save when `tool` is ticked (`on`) or unticked on the Applies in strip: `tools` (withTool), and when
 * unticking leaves any checked personal item with zero eligible tools left in scope (`itemTools(...).ticked` empty, evaluated
 * against `profile.out ?? outNow(profile, live)` so an older profile's Library keep-outs count too), `items` without those rows
 * (and `out` seeded when the profile had none yet, retaining their keep-outs for a tick back).
 */
export function toolsEdit(profile: Pick<Profile, 'items' | 'tools' | 'out'>, live: LiveItem[], tool: HarnessId, on: boolean): Pick<ProfileEdit, 'tools' | 'items' | 'out'> {
  const tools = withTool(profile, tool, on);
  if (on) return { tools };
  const out = profile.out ?? outNow(profile, live), next = { tools, out };
  const dropped = new Set(live.filter(item => profile.items.includes(item.id) && !itemTools(next, item).ticked.length).map(item => item.id));
  if (!dropped.size) return { tools };
  return { tools, items: profile.items.filter(id => !dropped.has(id)), ...(!profile.out ? { out } : {}) };
}

// ---------- A plugin's items ----------

/**
 * One tool's copy of a plugin's item as a switch to a profile meets it. `on`: on there now (pluginswitch.ts onNow; in Pi,
 * OpenCode and Antigravity its library item's On). `way`:
 * - `switch`: the item's own switch there (pluginswitch.ts ownSwitch; in Pi, OpenCode and Antigravity its library item's On and Off);
 * - `whole`: in Claude Code, its whole plugin's switch there (takenWhole): a skill's always, an MCP server's or agent's while
 *   the plugin is off (its own switch is set before the plugin comes on: wholeRuns), but not while the plugins record keeps it off;
 * - `stays`: the tool has none for one item of its kind (an agent in Copilot CLI), so the copy is left as its plugin has it and
 *   agrees with any profile;
 * - `plugin-off`: the whole plugin is off in that tool (placed: Off on Plugins; in Claude Code, only where the plugins record keeps it
 *   off: InstalledPlugin `keptOff`), so the copy is off; no switch turns it on;
 * - `held`: its own switch can't be used now, and `why`;
 * - `unread`: that tool's copy of the plugin couldn't be read (types.ts InstalledPlugin `problem`), so whether it is on isn't
 *   known (`on` is false): it agrees with no profile, and nothing is written there.
 * `target`: what a switch turns, the copy installed whole as pluginswitch.ts click takes it, or the placed copy's library item.
 * `sharesWith`, a server in Copilot CLI: the other members sharing its exact bare name there — `own` (profile ids of his own
 * live servers in Central Knot Copilot CLI has or will have under that exact name; `out`, those kept out of it now), `plugins` (other enabled
 * plugins' servers of that exact name there), and `found` (an unmanaged entry of his in Copilot CLI's file that no profile
 * switches).
 * `gone`, a placed copy: its item is On and was applied there, and the tool has no copy now: deleted by hand since.
 */
export type PluginCopy = { tool: HarnessId; on: boolean; target: PluginItemAt | { libraryKey: string }; sharesWith?: { own: string[]; out?: string[]; plugins: { id: string; plugin: string }[]; found?: true }; gone?: true }
  & ({ way: 'switch' | 'whole' | 'stays' } | { way: 'plugin-off' | 'held' | 'unread'; why: string });

/** A plugin's item some tool has now: its id in a profile (pluginItemId), the plugin's name and marketplace, and each tool's copy. */
export interface PluginLive { id: string; kind: ItemKind; name: string; plugin: string; marketName: string; copies: PluginCopy[] }

/** What pluginLive reads of a home: a page's view, or the read a switch makes (main.ts pluginSide). */
export type PluginHome = Pick<HomeView, 'pluginItems' | 'profiles' | 'skills' | 'mcp' | 'agents'>;

/** Other Copilot CLI servers sharing the exact bare name of a plugin's MCP server there (PluginCopy `sharesWith`). */
function copilotShares(home: PluginHome, at: PluginItemAt): PluginCopy['sharesWith'] {
  if (at.tool !== 'copilot-cli' || at.kind !== 'mcp') return undefined;
  const rows = new Map(home.mcp.items.map(row => [row.key, row]));
  const servers = ownHomeItems(home).filter(item => item.kind === 'mcp'), managed = servers.filter(item => !item.except.includes(at.tool));
  const managedKeys = new Set(managed.map(item => item.key));
  const named = servers.filter(item => copilotServerName(rows.get(item.key), item.name) === at.name), own = named.map(item => item.id);
  const out = named.filter(item => item.except.includes(at.tool)).map(item => item.id);
  const plugins = (home.pluginItems ?? []).flatMap(install => install !== at.install && install.tool === at.tool && !install.off
    ? install.items.filter(part => part.kind === 'mcp' && part.name === at.name).map(part => ({ id: pluginItemId('mcp', pluginItemKey(install, part)), plugin: install.plugin })) : []);
  const found = home.mcp.items.some(row => isFoundCopilot(row, at.name, home.mcp.library[row.key], managedKeys.has(row.key)));
  return own.length || plugins.length || found ? { own, plugins, out, ...(found ? { found: true as const } : {}) } : undefined;
}
/** Whether a plugin's MCP server in Copilot CLI shares its exact bare name with a live server of his own or a found one there. */
export const copilotSharesYours = (home: PluginHome, at: PluginItemAt): boolean => {
  const shared = copilotShares(home, at);
  return !!shared && (!!shared.found || ownHomeItems(home).some(item => item.on && shared.own.includes(item.id) && !shared.out?.includes(item.id)));
};
/**
 * How a switch meets a copy installed whole: in Claude Code, by its whole plugin wherever its own switch alone can't turn it on;
 * elsewhere the whole plugin off in that tool first (the copy is off, whatever its own switch); then a tool with no switch for one
 * item of its kind; then a switch that can't be written (pluginswitch.ts cantSwitch); else the item's own switch (for a Copilot
 * CLI MCP server, carrying `sharesWith` for the exact-name rule).
 */
function installedWay(home: PluginHome, at: PluginItemAt): Pick<PluginCopy, 'way' | 'sharesWith'> & { why?: string } {
  // Kept off by the plugins record (InstalledPlugin `keptOff`): no profile turns it on, in Claude Code either.
  if (at.install.keptOff) return { way: 'plugin-off', why: pluginOff(at.install.plugin, at.tool) };
  if (at.tool === 'claude-cli' && (at.install.off || !ownSwitch(at))) return { way: 'whole' };
  if (at.install.off) return { way: 'plugin-off', why: pluginOff(at.install.plugin, at.tool) };
  if (!ownSwitch(at)) return { way: 'stays' };
  const why = cantSwitch(at);
  if (why) return { way: 'held', why };
  const sharesWith = copilotShares(home, at);
  return { way: 'switch', ...(sharesWith ? { sharesWith } : {}) };
}

/**
 * A root skill an earlier build placed under its copy's name (library.ts earlierRootName, without the folder) keeps, until its
 * plugin's next read moves it (library.ts A PLUGIN, THE MOVE), the key that build gave it: the plugin's name, where a tool has the
 * plugin installed whole as one skill at its root (its PluginItem `keyName`, the plugin's).
 */
function keyedAsBefore(home: PluginHome, kind: ItemKind, item: LibraryItem, entry: { plugin: string; marketName: string }): boolean {
  const atRoot = (install: InstalledPlugin) => install.items.some(part => part.kind === 'skill' && part.keyName === entry.plugin);
  return kind === 'skill' && earlierRootName(item.name) && !!home.pluginItems?.some(install => install.plugin === entry.plugin && install.marketName === entry.marketName && atRoot(install));
}

/**
 * Every plugin's item a tool has now, one per pluginItemKey whichever way each tool has it: installed whole, then placed in Pi,
 * OpenCode or Antigravity, a library item linked to a plugin the home records, in each of those managed tools it isn't kept out
 * of (Off too: its On brings it back there; `plugin-off` while the plugin is Off on Plugins, whose Off turned the item Off:
 * pluginlibrary.ts runItems), and in each managed tool that takes plugins where it is placed alone and the plugin isn't installed,
 * kept out or not (its switch there, whatever the plugin's On: library.ts A PLUGIN, PLACED ALONE), but one placed in no tool
 * (library.ts LibraryItem unplaced). A tool whose copy of a plugin couldn't be read has an `unread` copy of each of that plugin's items
 * another tool has, of the kinds it loads (pluginstatus.ts loadsKind); an item only that copy has isn't known, so isn't listed.
 */
export function pluginLive(home: PluginHome): PluginLive[] {
  const found = new Map<string, PluginLive>();
  const add = (kind: ItemKind, key: string, name: string, of: { plugin: string; marketName: string }, copy: PluginCopy) => {
    const id = pluginItemId(kind, key);
    if (!found.has(id)) found.set(id, { id, kind, name, plugin: of.plugin, marketName: of.marketName, copies: [] });
    found.get(id)!.copies.push(copy);
  };
  for (const install of home.pluginItems ?? []) for (const item of install.items) {
    const at = { kind: item.kind, name: item.name, tool: install.tool, install };
    add(item.kind, pluginItemKey(install, item), item.name, install, { tool: install.tool, on: onNow(at), target: at, ...installedWay(home, at) } as PluginCopy);
  }
  for (const kind of KINDS) {
    const { tools, library } = home[pageOfPart[kind]];
    for (const item of Object.values(library)) {
      const entry = !item.deleted && !item.unplaced && home.profiles.plugins?.find(each => each.id === item.source);
      if (!entry) continue;
      const name = keyedAsBefore(home, kind, item, entry) ? entry.plugin : item.name;
      const key = pluginItemKey(entry, { kind, name }), row = home[pageOfPart[kind]].items.find(each => each.key === item.key);
      // Placed alone in a tool that has the plugin installed whole now (by hand, or an install's Undo that kept it, off): the plugin's
      // copy there is the one listed above, never Central Knot's beside it.
      const whole = (tool: HarnessId) => !!home.pluginItems?.some(install => install.tool === tool && install.plugin === entry.plugin && install.marketName === entry.marketName);
      const alone = aloneIn(entry.alone, kind, item.key).filter(tool => !whole(tool));
      for (const tool of tools.filter(each => (takesPlugins(each) ? alone.includes(each) : !item.except.includes(each)))) {
        const way = entry.on || alone.includes(tool) ? { way: 'switch' as const } : { way: 'plugin-off' as const, why: pluginOff(entry.plugin, tool) };
        const gone = item.on && !!item.applied[tool] && !row?.copies[tool] ? { gone: true as const } : {};
        add(kind, key, item.name, entry, { tool, on: wantedIn(item, tool), target: { libraryKey: item.key }, ...way, ...gone });
      }
    }
  }
  for (const install of (home.pluginItems ?? []).filter(each => each.problem)) {
    for (const item of [...found.values()].filter(each => each.plugin === install.plugin && each.marketName === install.marketName && loadsKind(install.tool, each.kind))) {
      item.copies.push({ tool: install.tool, on: false, target: { kind: item.kind, name: item.name, tool: install.tool, install }, way: 'unread', why: `${toolNames[install.tool]}’s copy of ${install.plugin} couldn’t be read: ${install.problem}` });
    }
  }
  return [...found.values()];
}

/** Why a Copilot CLI copy of a plugin's MCP server is kept on even when `profile` leaves this plugin's item out (pluginPlan, profilespage.ts copyNote, profiles.ts). */
export type CopilotKeptOn = { by: 'own' } | { by: 'plugin'; plugin: string } | { by: 'found' };

/**
 * Whether `copy` (a Copilot CLI MCP server) is kept on by another member sharing its exact bare name even though `profile`
 * leaves `item` out: his own server in Central Knot the switch leaves there (`own`), another enabled plugin's server (`plugin`), or an unmanaged
 * personal entry already on there (`found`). Undefined when `profile` names `item` itself or nothing else keeps it on.
 */
export function copilotKeptOnBy(profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools' | 'out'>, item: Pick<PluginLive, 'id'>, copy: PluginCopy): CopilotKeptOn | undefined {
  const shared = copy.sharesWith;
  if (!shared || (profile.switchesPluginItems && profile.items.includes(item.id))) return undefined;
  const other = profile.switchesPluginItems ? shared.plugins.find(entry => profile.items.includes(entry.id)) : undefined;
  if (other) return { by: 'plugin', plugin: other.plugin };
  // His own counts where the switch leaves it in Copilot CLI: as the profile keeps it out, else as it is kept out now.
  if (shared.own.some(id => profile.items.includes(id) && !(keptOutBy(profile, id)?.has(copy.tool) ?? shared.out?.includes(id)))) return { by: 'own' };
  if (profile.switchesPluginItems && shared.found && copy.on) return { by: 'found' };
  return undefined;
}

/** Whether a personal server of exact name `server` (found, or his own On in `afterOn`) sits in Copilot CLI after Undo's turns. */
export const copilotHasYours = (server: string, rows: readonly LibraryFacts[], library: Record<string, LibraryItem>, afterOn: ReadonlySet<string>) =>
  rows.some(row => isFoundCopilot(row, server, library[row.key], !!library[row.key] && !library[row.key]!.deleted)
    || (afterOn.has(itemId('mcp', row.key)) && !library[row.key]?.except.includes('copilot-cli') && copilotServerName(row, library[row.key]?.name ?? row.name) === server));

/** An uncovered Copilot CLI off-switch cleared by a profile switch, as History keeps it. */
export type CopilotRule = { id: string; name: string; server: string };
/** Which uncovered Copilot CLI rules (`copilotCleared`) Undo puts back (`back`) or leaves off (`keptOff`, personal server present now); shared by `undoTurns` and `profiles.ts undoSwitch`. */
export function copilotUndo(event: Pick<HistoryEvent, 'profile'>, rows: readonly LibraryFacts[], library: Record<string, LibraryItem>, afterOn: ReadonlySet<string>): { back: CopilotRule[]; keptOff: string[] } {
  const back: CopilotRule[] = [], keptOff: string[] = [];
  for (const rule of event.profile?.copilotCleared ?? []) {
    if (rows.some(row => row.copilotOff === rule.server)) continue;
    if (copilotHasYours(rule.server, rows, library, afterOn)) { if (!keptOff.includes(rule.server)) keptOff.push(rule.server); }
    else back.push(rule);
  }
  return { back, keptOff };
}

/**
 * Claude Code's copy of a plugin as a profile has it, the one rule for a plugin there (it has no switch for one skill of one, so
 * the plugin is on or off whole): on while the profile ticks any item the copy brings (`ticked`), off while it ticks none; and
 * the skills it leaves out that come on there with a ticked one (`brought`). A plugin that brings nothing a profile can tick (only
 * hooks or commands) has no copy a profile sees, so it is left as it is.
 */
export function takenWhole(profile: Pick<Profile, 'items'>, install: InstalledPlugin): { ticked: PluginItem[]; brought: PluginItem[] } {
  const ticked = install.items.filter(part => profile.items.includes(pluginItemId(part.kind, pluginItemKey(install, part))));
  return { ticked, brought: ticked.length ? install.items.filter(part => part.kind === 'skill' && !ticked.includes(part)) : [] };
}
/** The plugin a plugin's item comes from as Claude Code has it installed, could read and may turn (not kept off), if it does: what takenWhole is asked of. */
export const claudeInstall = (item: PluginLive): InstalledPlugin | undefined =>
  item.copies.flatMap(copy => (copy.tool === 'claude-cli' && copy.way !== 'unread' && copy.way !== 'plugin-off' && 'install' in copy.target ? [copy.target.install] : []))[0];
/** Whether a plugin's skill comes on in Claude Code only with a ticked item of its plugin there, the profile leaving it out (takenWhole `brought`). */
export const comesWith = (profile: Pick<Profile, 'items'>, item: PluginLive) => {
  const install = claudeInstall(item);
  return !!install && !profile.items.includes(item.id) && takenWhole(profile, install).brought.some(part => samePart(part, item));
};
/** Each plugin in Claude Code a switch to `profile` turns on or off there whole (takenWhole against its own switch now), whether or not an item of it changes. */
export const wholeTurns = (profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools'>, plugins: PluginLive[]) => (!profile.switchesPluginItems || !appliesIn(profile, 'claude-cli') ? []
  : [...new Set(plugins.map(claudeInstall))].filter((install): install is InstalledPlugin => !!install && (takenWhole(profile, install).ticked.length > 0) === !!install.off));

/**
 * What a switch to a profile would do to one plugin's item: the tools it turns on (`on`), those it turns off (`off`), and
 * those it can't (`held`); and where it comes on only with its whole plugin, the profile leaving it out (`along`: Claude Code,
 * takenWhole `brought`), which the switch's counts take in among those it turns on (plugUp). Direction is per tool: a shared Copilot
 * CLI server name can turn on there while turning off in Codex.
 */
export interface PluginTurn { id: string; on: HarnessId[]; off: HarnessId[]; held: { tool: HarnessId; why: string }[]; along?: HarnessId[] }

/**
 * What switching to `profile` would turn of the plugins' items, one item in one tool at a time, in the tools it applies in (appliesIn). When
 * `profile.switchesPluginItems` is false, the only copies in its plan are Copilot CLI MCP copies toward on whose exact name
 * `profile` names among his own servers (never held); otherwise each copy that is not as wanted (on when `profile` names `item`,
 * when `copilotKeptOnBy` keeps that exact Copilot CLI name on, or for a skill in Claude Code when its plugin is on there:
 * takenWhole; off otherwise) is turned where its way is `switch` or `whole` (the whole plugin's: wholeRuns) and held, with why,
 * where it is `plugin-off` or `held`; an `unread` copy is held either way; a copy that `stays` is left. Only items with something
 * turned or held are listed; an id naming nothing any tool has now is dormant.
 */
export function pluginPlan(profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools' | 'out'>, items: PluginLive[]): PluginTurn[] {
  if (!profile.switchesPluginItems) {
    return items.flatMap(item => {
      const on = item.copies.filter(copy => copy.way === 'switch' && !copy.on && appliesIn(profile, copy.tool) && copilotKeptOnBy(profile, item, copy)?.by === 'own').map(copy => copy.tool);
      return on.length ? [{ id: item.id, on, off: [], held: [] }] : [];
    });
  }
  return items.flatMap(item => {
    const ticked = profile.items.includes(item.id), brought = comesWith(profile, item);
    const along = (copy: PluginCopy) => brought && copy.way === 'whole';
    const want = (copy: PluginCopy) => ticked || along(copy) || !!copilotKeptOnBy(profile, item, copy);
    const differ = item.copies.filter(copy => appliesIn(profile, copy.tool) && (copy.way === 'unread' || (copy.way !== 'stays' && copy.on !== want(copy))));
    const turned = differ.filter(copy => copy.way === 'switch' || copy.way === 'whole'), tools = (copies: PluginCopy[]) => copies.map(copy => copy.tool);
    const on = tools(turned.filter(copy => want(copy) && !along(copy))), off = tools(turned.filter(copy => !want(copy))), comes = tools(turned.filter(along));
    const held = differ.flatMap(copy => ('why' in copy ? [{ tool: copy.tool, why: copy.why }] : []));
    return on.length || off.length || held.length || comes.length ? [{ id: item.id, on, off, held, ...(comes.length ? { along: comes } : {}) }] : [];
  });
}

/** A plugin Claude Code takes whole, as one run of a switch or its Undo: the copies of it the run turns, and its steps, run together (pluginplan.ts runPlan). */
export interface WholeRun { copies: CopyTurn[]; ops: PluginOp[] }

/**
 * How a switch to a profile that switches plugin items carries out its turns in Claude Code (CopyTurn, from pluginPlan; `live`:
 * pluginLive), one run per plugin there with a step to take: while the profile ticks any item of it (takenWhole), each MCP
 * server's and agent's own switch toward its tick, then the plugin's own on (profiles.ts turnTogether runs the parts' first, and
 * the plugin's only once they all went through, so nothing the profile leaves out loads meanwhile); while it ticks none, the
 * plugin's own off, the parts' switches left as they are. Each step only where Claude Code has it otherwise now.
 */
export function wholeRuns(profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools'>, copies: CopyTurn[], live: PluginLive[]): WholeRun[] {
  return !profile.switchesPluginItems || !appliesIn(profile, 'claude-cli') ? [] : [...new Set(live.map(claudeInstall))].flatMap(install => {
    if (!install) return [];
    const { ticked } = takenWhole(profile, install), on = ticked.length > 0, turns = copies.filter(turn => 'install' in turn.copy.target && turn.copy.target.install === install);
    const at = { source: install.source ?? '', marketName: install.marketName, plugin: install.plugin, tool: install.tool };
    const parts = on ? install.items.filter(part => hasOwnSwitch(install.tool, part.kind) && itemOffNow(install, part) === ticked.includes(part)) : [];
    const ops = [...parts.map((part): PluginOp => ({ ...at, part: { kind: part.kind, name: part.name }, action: ticked.includes(part) ? 'part-on' : 'part-off' })),
      ...(on === !!install.off ? [{ ...at, action: on ? 'plugin-on' as const : 'plugin-off' as const }] : [])];
    return ops.length || turns.length ? [{ copies: turns, ops }] : [];
  });
}

/** Whether the plugins' items agree with a profile (their part of "in use"): a switch to it would turn none, hold none, and turn no plugin whole in Claude Code. */
export const pluginItemsAgree = (profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools' | 'out'>, items: PluginLive[]) => !pluginPlan(profile, items).length && !wholeTurns(profile, items).length;

/**
 * One copy of a plugin's item to turn in one tool, toward `on`: a switch's (pluginPlan) or its Undo's (pluginUndo), as profiles.ts
 * carries it out; `along`, one that comes on in Claude Code only with its whole plugin (PluginTurn `along`), which History's count and
 * an Undo's leave out (itemsToward).
 */
export interface CopyTurn { item: PluginLive; copy: PluginCopy; on: boolean; along?: true }

/** The live library item ids that will be On once an Undo's `turns` run. */
export const onAfterUndo = (live: LiveItem[], turns: Turns) => new Set(live.filter(item => (item.on && !turns.off.includes(item)) || turns.on.includes(item)).map(item => item.id));

/** Whether Claude Code has a plugin as a switch's steps on it left it: on unless they turned it off, each part's own switch as they set it. */
const asLeft = (install: InstalledPlugin, steps: PluginOp[]) => !install.off === !steps.some(op => op.action === 'plugin-off')
  && steps.every(op => !op.part || itemOffNow(install, op.part) === (op.action === 'part-off'));

/**
 * What the Undo of a switch's History entry turns back of the plugins' items (HistoryEvent profile `plugins`), decided from each
 * copy now: each still as the switch left it, still the plugin's and still turned by its own switch there goes back (`back`),
 * unless putting a Copilot CLI rule back would turn off a server of his there now (`afterOn` or found: `keptOff`); each other
 * is left (`left`), with why (`gone`, or changed since). Each plugin in Claude Code the switch's steps turned (the entry's
 * `wholeSteps`) goes back with those steps reversed, one run with its copies (`whole`), while it is as they left it (asLeft).
 */
export function pluginUndo(event: Pick<HistoryEvent, 'profile'>, items: PluginLive[], afterOn?: ReadonlySet<string>): { back: CopyTurn[]; whole: WholeRun[]; left: { copy: PluginSwitched; why: string }[]; keptOff: string[] } {
  const back: CopyTurn[] = [], left: { copy: PluginSwitched; why: string }[] = [], keptOff: string[] = [];
  const afterProfile = { items: [...(afterOn ?? [])], switchesPluginItems: true };
  const installs = items.flatMap(item => item.copies.flatMap(copy => (copy.tool === 'claude-cli' && 'install' in copy.target ? [copy.target.install] : [])));
  const runs = [...groupBy(event.profile?.wholeSteps ?? [], op => `${op.tool}\u0000${op.marketName}\u0000${op.plugin}`).values()].map(steps => {
    const install = installs.find(each => each.tool === steps[0]!.tool && each.plugin === steps[0]!.plugin && each.marketName === steps[0]!.marketName);
    // A plugin the plugins record keeps off there since (InstalledPlugin `keptOff`) is not turned on by the Undo.
    return { steps, install, asLeft: !!install && !install.problem && !install.keptOff && asLeft(install, steps), run: { copies: [] as CopyTurn[], ops: opposites(steps) } };
  });
  const since = event.profile?.applied ? 'changed since that Apply' : 'changed since the switch';
  for (const done of event.profile?.plugins ?? []) {
    const item = items.find(each => each.id === done.id), copy = item?.copies.find(each => each.tool === done.tool);
    const mine = runs.find(({ steps: [op] }) => op!.tool === done.tool && op!.plugin === item?.plugin && op!.marketName === item.marketName);
    if (mine?.asLeft && item && copy) { back.push({ item, copy, on: !done.on, ...(done.along ? { along: true as const } : {}) }); mine.run.copies.push(back.at(-1)!); continue; }
    if (mine) { left.push({ copy: done, why: mine.install?.problem ? 'its copy couldn’t be read' : since }); continue; }
    const kept = done.on && copy?.way === 'switch' && copy.on && copy.tool === 'copilot-cli' && item?.kind === 'mcp' ? copilotKeptOnBy(afterProfile, item, copy) : undefined;
    if (done.on && copy?.gone) left.push({ copy: done, why: 'deleted by hand since' });
    else if (kept?.by === 'own' || kept?.by === 'found') { if (!keptOff.includes(item!.name)) keptOff.push(item!.name); }
    else if (item && copy?.way === 'switch' && copy.on === done.on) back.push({ item, copy, on: !done.on });
    else left.push({ copy: done, why: since });
  }
  return { back, whole: runs.filter(each => each.asLeft).map(each => each.run), left, keptOff };
}

/** Whether a plugin's item is on for "Start from what’s on now": on in some tool that switches it; where no tool does, in any tool. */
export function pluginItemOn(item: PluginLive): boolean {
  const switched = item.copies.filter(copy => copy.way === 'switch');
  return (switched.length ? switched : item.copies).some(copy => copy.on);
}

/** What a plugin item's row tooltip says for its live state now (`profilespage.ts`): `on`, `off`, or `on in <Tools>` where any copy is on. */
export function pluginLiveState(item: PluginLive): string {
  const on = item.copies.filter(copy => copy.on);
  return !on.length ? 'off' : on.length === item.copies.length ? 'on' : `on in ${andList(on.map(copy => copy.tool).sort(byToolOrder).map(tool => toolNames[tool]))}`;
}

/** What a library item's row tooltip says for its live state now (`profilespage.ts`). */
export const itemRowState = (item: Pick<LiveItem, 'on' | 'copilotOff'>): 'on' | 'off' | 'off in Copilot CLI' =>
  (!item.on ? 'off' : item.copilotOff ? 'off in Copilot CLI' : 'on');

/** Whether a held copy is an installed whole Off copy with a listed marketplace source (eligible for direct recovery UI). */
const recoverableCopy = (copy: PluginCopy) =>
  copy.way === 'plugin-off' && 'install' in copy.target && !!copy.target.install.off && copy.target.install.listed && !!copy.target.install.source;

/** One held off-plugin candidate for profile recovery (`heldWords` / `statusMenuRows`), with how many items in the profile it holds. */
export interface HeldOff { item: PluginLive; copy: PluginCopy; count: number }

/**
 * Why a switch to a profile can't turn what it holds (pluginPlan `held`), in the words the page's header (`short`) and card /
 * menus (`text`) share, without a full stop: each plugin off in a tool, with how many of its items that stops, then how many
 * items are held otherwise; '' when nothing is held. `off`: the first recoverable (else first) plugin off in a tool; `offs`: all deduplicated plugin-off candidates in plan order.
 */
export function heldWords(plan: PluginTurn[], items: PluginLive[]): { text: string; short: string; off?: HeldOff; offs: HeldOff[] } {
  const off = new Map<string, { item: PluginLive; copy: PluginCopy; ids: Set<string> }>(), other = new Set<string>();
  for (const { id, held } of plan) for (const { tool } of held) {
    const item = items.find(each => each.id === id)!, copy = item.copies.find(each => each.tool === tool)!, key = `${item.plugin}@${item.marketName}\u0000${tool}`;
    if (copy.way !== 'plugin-off') other.add(id); else (off.get(key) ?? off.set(key, { item, copy, ids: new Set() }).get(key)!).ids.add(id);
  }
  const offList = [...off.values()];
  const parts = [...offList.map(({ item, copy, ids }) => `${item.plugin} is off in ${toolNames[copy.tool]}, so ${ids.size} of its items can’t be switched from here`),
    ...(other.size ? [`${plural(other.size, 'item')} can’t be switched in a tool, as ${other.size === 1 ? 'its row says' : 'their rows say'}`] : [])];
  const shortParts = [...offList.map(({ item, copy }) => `${item.plugin} is off in ${toolNames[copy.tool]}`), ...(other.size ? [`${plural(other.size, 'item')} can’t be switched`] : [])];
  const offs: HeldOff[] = offList.map(({ item, copy, ids }) => ({ item, copy, count: ids.size }));
  return { text: parts.join('; '), short: shortParts.length > 1 ? `${shortParts[0]} and ${shortParts.length - 1} more` : shortParts[0] ?? '', off: offs.find(({ copy }) => recoverableCopy(copy)) ?? offs[0], offs };
}

/** Plugin items' copies counted as items, one per item, toward `on`: a copy turned in two tools is one item; one that came on only with its whole plugin (`along`) is none. */
const itemsToward = <Copy extends { id: string; on: boolean; along?: true }>(copies: Copy[], on: boolean) => [...new Map(copies.filter(copy => copy.on === on && !copy.along).map(copy => [copy.id, copy])).values()];

/** An item a switch, or its Undo, sets other keep-outs on than it has now: those it sets (`to`). */
export interface ExceptTurn { item: LiveItem; to: HarnessId[] }
/**
 * What a switch, or its Undo, changes: the items it turns On, those it turns Off, and the keep-outs it sets (`except`: a
 * switch's, on each item it turns On or leaves On whose effectiveOut differs from now; an Undo's, those it puts back, on an
 * item it turns Off too).
 */
export interface Turns { on: LiveItem[]; off: LiveItem[]; except: ExceptTurn[] }
/** Of a plan's `except`, the items On before and after: those whose tools alone change, which the counts and rows take in. */
export const toolsChanged = (turns: Turns) => turns.except.filter(turn => !turns.on.includes(turn.item) && !turns.off.includes(turn.item));
/** Whether switching to `profile` clears the Copilot CLI off-switch blocking `item` (LiveItem `copilotOff`): where it leaves the item in Copilot CLI. */
export const clearsCopilotOff = (profile: Pick<Profile, 'tools' | 'out'>, item: LiveItem) => !!item.copilotOff && !effectiveOut(profile, item)?.includes('copilot-cli');
/** Whether a plan changes nothing: no item turned On or Off, and no keep-out set. */
export const unchanged = (turns: Turns) => !changes(turns) && !turns.except.length;

/**
 * What switching to `profile` changes: each item it names that is Off (or blocked by an orphan Copilot CLI off-switch, unless the
 * profile keeps it out of Copilot CLI) turns On, every other On item turns Off, and each item it names is kept out where
 * effectiveOut says, where that differs from now.
 */
export function switchPlan(profile: Pick<Profile, 'items' | 'tools' | 'out'>, live: LiveItem[]): Turns {
  const named = new Set(profile.items), outOf = (item: LiveItem) => (named.has(item.id) ? effectiveOut(profile, item) : undefined);
  return { on: live.filter(item => named.has(item.id) && (!item.on || clearsCopilotOff(profile, item))), off: live.filter(item => !named.has(item.id) && item.on),
    except: live.flatMap(item => { const to = outOf(item); return to && !sameTools(to, item.except) ? [{ item, to }] : []; }) };
}

/** How many of the live items, and when the profile switches them the plugins' items (pluginLive), a profile names: what it has now. */
export const namedCount = (profile: Pick<Profile, 'items' | 'switchesPluginItems'>, live: LiveItem[], plugins: PluginLive[]) =>
  (profile.switchesPluginItems ? [...live, ...plugins] : live).filter(item => profile.items.includes(item.id)).length;

/**
 * Whether a profile is offered to switch to (the page's Switch, the status bar's and the menu bar's menus): one with nothing in
 * it would turn every item off, so it is offered once it has an item.
 */
export const switchable = (profile: Pick<Profile, 'items' | 'switchesPluginItems'>, live: LiveItem[], plugins: PluginLive[]) => namedCount(profile, live, plugins) > 0;
/**
 * What a switch to `profile` will change, in words ('' when it changes nothing — in use or wholly held): what it counts (allTurns),
 * those of its Turns off that still load out of the count and said apart (`changes`' Still loads: stillWords), each plugin's item it
 * turns both ways, then the tools-only and whole-plugin sentences (changeWords). Never '' while a row changes.
 */
export function switchSaid(profile: Profile, live: LiveItem[], plugins: PluginLive[], turns = switchPlan(profile, live), plugs = pluginPlan(profile, plugins),
  whole = wholeTurns(profile, plugins), changes = listedChanges(profile, live, plugins, turns, plugs, whole)) {
  const counted = allTurns(turns, plugs), still = new Set(changes.still.map(change => change.id));
  const items = { ...counted, off: counted.off.filter(item => !still.has(item.id)) };
  const stills = changes.still.map(change => changes.stillMap.get(change.id)!), kept = stills.map(each => each.kept);
  const acted = changes.still.filter(change => !change.context).length;
  const both = plugs.filter(turn => plugUp(turn) && turn.off.length).map(turn => ({ name: plugins.find(item => item.id === turn.id)!.name, up: [...turn.on, ...turn.along ?? []], down: turn.off }));
  return withStill(items, wholeCounts({ installs: whole }), 'will', kept.length, acted, lead => stillWords(kept, lead), bothSaid(both, 'will'), sharedOffIn(stills));
}
/** The header's Switch button label for `name` (profilespage.ts). */
export const switchLabel = (name: string) => (name.length > 18 ? 'Switch to this profile' : `Switch to ${name}`);
/** Whether `profile` has a Switch button offered in `home` right now. */
export const switchOfferedIn = (home: PluginHome, profile: Profile) => {
  const plugins = pluginLive(home);
  return switchOffer(profile, homeItems(home, plugins), plugins, true).offered;
};
/** Whether a switch or apply to `profile` is offered (switchable and has at least one turnable change, even if other items are held) and can run (`canEdit`). Shared by Profiles' header button and the status bar menu's Apply row. */
export function switchOffer(profile: Profile, live: LiveItem[], plugins: PluginLive[], canEdit: boolean, said = switchSaid(profile, live, plugins)) {
  const offered = !!said && switchable(profile, live, plugins);
  return { offered, enabled: offered && canEdit };
}
/** How many listed rows switching to a profile changes (its four groups: CHANGE_GROUPS). */
export const listedChangeCount = (changes: Pick<ListedChanges, ChangeGroup>) => CHANGE_GROUPS.reduce((sum, key) => sum + changes[key].length, 0);

/**
 * The profiles in use: each switchable one switching to which would change nothing and hold nothing, of its library items (switchPlan, their
 * keep-outs too for a profile that holds them: effectiveOut) and
 * of the plugins' items (`plugins`: pluginLive; pluginItemsAgree). A copy that `stays` (a plugin's agent in Copilot CLI) is left
 * out of that, so two profiles that differ only by such an item are both in use. In Claude Code a plugin is on or off whole
 * (takenWhole): a profile that ticks one of its skills stops being in use when the plugin is turned off there by hand, and is in
 * use again once it is back on; two that tick different skills of it are both in use while it is on, as long as neither leaves out
 * an MCP server or agent of it that is on there by its own switch.
 */
export const inUse = (profiles: Profile[], live: LiveItem[], plugins: PluginLive[]) =>
  profiles.filter(profile => switchable(profile, live, plugins) && unchanged(switchPlan(profile, live)) && pluginItemsAgree(profile, plugins));

const standingProfile = (event: HistoryEvent) => event.kind === 'profile' && !!event.profile && !event.profile.undoOf && !event.undoneBy;
const profileRecord = (entry: NonNullable<HistoryEvent['profile']>, profiles: readonly Profile[]) =>
  entry.toId ? profiles.find(profile => profile.id === entry.toId) : profiles.find(profile => profile.name === entry.toName);
const profileOf = (entry: NonNullable<HistoryEvent['profile']>, profiles: readonly Profile[]) => profileRecord(entry, profiles)?.id;

/**
 * The profile last switched to (types.ts ProfilesView `last`), by id: the newest profile entry of `events` (History, newest last)
 * that is not an Undo's own (`undoOf`) and was not undone (`undoneBy`), naming its profile by `toId`, else, written before
 * switches kept it, by `toName`; undefined where that profile is gone or History holds none (its days, or unreadable: []). Never
 * stored: an Undo of a switch marks it undone, so the switch before it is last again.
 */
export function lastSwitched(events: readonly HistoryEvent[], profiles: readonly Profile[]): string | undefined {
  const entry = events.findLast(standingProfile)?.profile;
  return entry ? profileOf(entry, profiles) : undefined;
}
/** Profile id whose inferred changed status should be restored after undoing `eventId`: only when `eventId` was the newest standing profile entry, was an Apply, and the standing entry before it does not resolve to the same profile. */
export function applyUndoRestoreId(events: readonly HistoryEvent[], eventId: string, profiles: readonly Profile[]): string | undefined {
  const stood = events.filter(standingProfile), top = stood.at(-1);
  if (top?.id !== eventId || !top.profile?.applied || !top.profile.toId) return undefined;
  const prev = stood.at(-2)?.profile;
  return prev && profileOf(prev, profiles) === top.profile.toId ? undefined : top.profile.toId;
}

/** One observation of a home's profiles (main.ts followProfiles makes one with each view and each save): the view, and the live and plugins' items. */
export interface ProfilesSeen { view: Pick<ProfilesView, 'profiles' | 'last' | 'inferred'>; live: LiveItem[]; plugins: PluginLive[] }
/**
 * The profile that was in use by match before what is on stopped matching it (types.ts ProfilesView `inferred`), from `before`
 * and `now`: a new switch (`last` changing) clears it unless `fallback` restores an undone Apply; a sole switchable matching
 * profile other than `last` sets it (two matching or an empty all-off profile clear it); while none matches, `before`'s (or
 * `fallback`, passed once after undoing an Apply) is kept across edits while the profile still exists and is switchable.
 */
export function inferredNow(before: ProfilesSeen | undefined, now: ProfilesSeen, fallback?: string): string | undefined {
  const last = now.view.last && now.view.profiles.some(profile => profile.id === now.view.last) ? now.view.last : undefined;
  if (before && last && last !== before.view.last && !fallback) return undefined;
  const matching = inUse(now.view.profiles, now.live, now.plugins);
  if (matching.length) return matching.length === 1 && matching[0]!.id !== last ? matching[0]!.id : undefined;
  const id = before?.view.inferred ?? fallback;
  const profile = id ? now.view.profiles.find(each => each.id === id) : undefined;
  return profile && switchable(profile, now.live, now.plugins) ? id : undefined;
}
/** Consumes a one-shot post-Undo inferred restore once the open home reads History without that `last`; a stale background pass carrying `last === id` leaves it pending. */
export function consumeRestore(pending: { home: string; id: string } | undefined, home: string | undefined, readLast: string | undefined): { fallback?: string; next?: { home: string; id: string } } {
  if (!pending || !home || pending.home !== home) return {};
  return readLast === pending.id ? { next: pending } : { fallback: pending.id };
}

/**
 * The profiles now: those in use, else the one in use before or last switched to (`changed`; `inferred` when not `last`;
 * `canSwitchBack` is the internal name for whether Apply can run now: `switchOffer`), and the name every place says.
 */
export interface ProfileNow { inUse: Profile[]; changed?: Profile; canSwitchBack?: boolean; inferred?: true; name: string }
/**
 * The profiles now, the one rule every place that names the profile in use asks (the status bar and its menu, the menu bar's
 * Profile menu, the tray's tooltip and title, the Profiles list, picker, title and the profile it opens, Harnesses' line, an
 * act's result and the Library's forecast of it): those in use, by name ("Development and Incident"); else, while none is, the
 * one in use before (`inferred`: inferredNow) while Apply or recovery can act on it, else the one last switched to (`last`, from
 * History: lastSwitched), named `Everyday · changed` (words.ts changedName); else No profile.
 */
export function profileNow(view: Pick<ProfilesView, 'profiles' | 'last' | 'inferred'>, live: LiveItem[], plugins: PluginLive[]): ProfileNow {
  const now = inUse(view.profiles, live, plugins), find = (id?: string) => (now.length ? undefined : view.profiles.find(profile => profile.id === id));
  const last = find(view.last), before = find(view.inferred);
  const canRecover = (profile: Profile) => switchable(profile, live, plugins)
    && heldWords(pluginPlan(profile, plugins), plugins).offs.some(({ copy }) => recoverableCopy(copy));
  const usableBefore = before && (switchOffer(before, live, plugins, true).offered || canRecover(before)) ? before : undefined;
  const changed = usableBefore ?? last;
  const name = now.length ? andList(now.map(profile => profile.name)) : changed ? changedName(changed.name) : NO_PROFILE;
  return { inUse: now, ...(changed ? { changed, canSwitchBack: switchOffer(changed, live, plugins, true).offered, ...(changed !== last ? { inferred: true as const } : {}) } : {}), name };
}
/** One profile's name where profiles are listed (both menus, the picker): `Everyday · changed` for profileNow's `changed`. */
export const nameNow = (now: ProfileNow, profile: Profile) => (profile.id === now.changed?.id ? changedName(profile.name) : profile.name);
/** What leads profileNow's name where a sentence says it (the status bar's hover, Harnesses' line): "Profile in use", or for `Everyday · changed` "Profile". */
export const nowLead = (now: ProfileNow) => (now.changed ? 'Profile' : 'Profile in use');
/** Status bar profile menu rows in order (profilespage.ts): each profile, with a heading, Apply (internal kind `'switch-back'`, matching `#status-profile-switch-back`, gated by `switchOffer`), way-past (when wholly held by an off plugin: heldWords) and See changes… (listedChangeCount, or wholly-held recovery) when `now.changed` has actions. */
export type MenuRow =
  | { kind: 'profile' | 'changed-heading' | 'switch-back' | 'see-changes'; profile: Profile }
  | { kind: 'way-past'; profile: Profile; off: HeldOff; offs: HeldOff[]; text: string };
export function statusMenuRows(profiles: readonly Profile[], now: ProfileNow, live: LiveItem[], plugins: PluginLive[], canEdit: boolean): MenuRow[] {
  return profiles.flatMap((profile): MenuRow[] => {
    if (profile.id !== now.changed?.id || !switchable(profile, live, plugins)) return [{ kind: 'profile', profile }];
    const offer = switchOffer(profile, live, plugins, canEdit);
    const held = !offer.offered ? heldWords(pluginPlan(profile, plugins), plugins) : undefined;
    const actions: MenuRow[] = [
      ...(offer.enabled ? [{ kind: 'switch-back' as const, profile }] : []),
      ...(held?.off ? [{ kind: 'way-past' as const, profile, off: held.off, offs: held.offs, text: held.text }] : []),
      ...(listedChangeCount(listedChanges(profile, live, plugins)) > 0 || !!held?.off ? [{ kind: 'see-changes' as const, profile }] : []),
    ];
    return actions.length ? [{ kind: 'changed-heading', profile }, ...actions] : [{ kind: 'profile', profile }];
  });
}

/** profileNow in `home` (its `inUse`: the profiles in use there), from its live and plugin items as the status bar works them out. */
export function profileNowIn(home: PluginHome): ProfileNow {
  if (!home.profiles?.profiles?.length) return { inUse: [], name: NO_PROFILE };
  const plugins = pluginLive(home);
  return profileNow(home.profiles, homeItems(home, plugins), plugins);
}

/** One item's change in a Library click, as libraryrow.ts rowClicks makes it (types.ts Change), with the item's kind. */
export interface ItemChange { kind: ItemKind; change: Pick<Change, 'key' | 'on' | 'deleted' | 'except'> }
/**
 * The live and plugins' items as a click's changes would leave them, each item by its last change (nothing is written): a deleted
 * item goes; a live one takes its change's `on` and `except`, and so does a copy placed from it (pluginLive `libraryKey`: on where
 * the change wants it in that tool); one the library doesn't
 * hold, or holds deleted, comes in On when turned on (Add); a server of his deleted or kept out of Copilot CLI no longer shares its name there (`sharesWith.own`).
 */
function projected(home: PluginHome, live: LiveItem[], plugins: PluginLive[], changes: readonly ItemChange[]) {
  const last = new Map(changes.map(each => [itemId(each.kind, each.change.key), each])), to = (id: string) => last.get(id)?.change;
  const after = live.flatMap(item => (to(item.id)?.deleted ? [] : to(item.id) ? [{ ...item, on: to(item.id)!.on, except: to(item.id)!.except }] : [item]));
  for (const [id, { kind, change: { key, on, except } }] of last) {
    const held = home[pageOfPart[kind]].library[key];
    if (on && !live.some(item => item.id === id) && (!held || held.deleted)) after.push({ id, kind, key, name: key, on, except, managed: home[pageOfPart[kind]].tools });
  }
  const left = (id: string) => !!to(id)?.deleted || !!to(id)?.except.includes('copilot-cli');
  return { live: after, plugins: plugins.map(item => ({ ...item, copies: item.copies.flatMap((copy): PluginCopy[] => {
    const own = 'libraryKey' in copy.target ? to(itemId(item.kind, copy.target.libraryKey)) : undefined;
    const sharesWith = copy.sharesWith && { ...copy.sharesWith, own: copy.sharesWith.own.filter(id => !left(id)) };
    return own?.deleted ? [] : [{ ...copy, on: own ? own.on && !own.except.includes(copy.tool) : copy.on, ...(sharesWith ? { sharesWith } : {}) }];
  }) })) };
}
/**
 * What a Library click's `changes` would do to the profiles, from one projection of them (a click never changes which was last
 * switched to): the profiles in use it would end (`ended`, by the rule its result says after it: endedProfiles), and the one
 * every place would then name `<Profile> · changed` (`changed`: profileNow), if one. matrix.ts endsOf says both before the click.
 */
export function endedByChanges(home: PluginHome, changes: readonly ItemChange[]): { ended: Profile[]; changed?: Profile } {
  if (!home.profiles?.profiles?.length) return { ended: [] };
  const plugins = pluginLive(home), live = homeItems(home, plugins), after = projected(home, live, plugins, changes);
  const now = profileNow(home.profiles, after.live, after.plugins), ended = endedProfiles(inUse(home.profiles.profiles, live, plugins), now.inUse);
  return now.changed ? { ended, changed: now.changed } : { ended };
}

/** Every profile in `before` when none of its ids still matches in `after` (even if another now matches), else empty. */
export function endedProfiles(before: readonly Profile[], after: readonly Profile[]): Profile[] {
  if (!before.length) return [];
  const still = new Set(after.map(profile => profile.id));
  return before.some(profile => still.has(profile.id)) ? [] : [...before];
}

/**
 * Which way a switch turns a plugin's item, the one rule its row (listedChanges), the counts (allTurns) and the result (entryCounted)
 * read: on where a tool turns it on or it comes on with its whole plugin in Claude Code (`along`; after a switch, its entry's copies
 * turned on, those among them), else off.
 */
const plugUp = (turn: { on: readonly HarnessId[]; along?: readonly HarnessId[] }) => turn.on.length > 0 || !!turn.along?.length;
/**
 * A switch's items in three lists, each item once: the library items it turns On and Off (switchPlan) and the plugins' items it
 * turns (pluginPlan), each among those turned on or off as plugUp says; and the library items whose tools alone change, each with
 * its keep-outs before and after (`retooled`: toolsChanged). What the page's Switch offers and switchSaid counts.
 */
export const allTurns = (turns: Turns, plugins: PluginTurn[]) =>
  ({ on: [...turns.on, ...plugins.filter(plugUp)], off: [...turns.off, ...plugins.filter(turn => turn.off.length && !plugUp(turn))], retooled: retools(toolsChanged(turns)) });
/** Keep-outs a plan sets (Turns `except`), as History and a result keep them: each item's before and after. */
export const retools = (list: ExceptTurn[]): ExceptSwitched[] => list.map(({ item, to }) => ({ id: item.id, name: item.name, wasExcept: [...item.except], nowExcept: [...to] }));

/** How many items a plan turns On and Off together. */
export const changes = (turns: { on: unknown[]; off: unknown[] }) => turns.on.length + turns.off.length;

/**
 * The tools that keep an item on once a switch turns it off, from a copy Central Knot doesn't write, given the plugins' items the
 * switch turns (`plugs`: its pluginPlan; after a switch, those its entry turned: entryPlugs):
 * - his item's (`loadsElsewhere`), a plugin's copy in a tool only while `plugs` turns that plugin's item on or off nowhere in that
 *   tool: where it turns it there, that item is in the switch's own count, said once there;
 * - a plugin's (from its copies' own fields), each copy on now and still there (not `gone`), or that its turn turns on (including
 *   Claude Code `along`), and not one it turns off; `how: 'plugin'` only where every such copy comes from an installed plugin, none
 *   placed alone (the one rule for "via plugin").
 * And where it goes off (`off`), each tool seen to hold a copy it loses: his, those holding one now (LiveItem `copiesIn`) that don't
 * keep it on; a plugin's, those its turn turns it off in. Asked before a switch it projects; after one, it reads back (where his were,
 * gone by then, can't be told: stillAfter).
 */
export function keptOn(item: LiveItem | PluginLive, plugs: readonly Pick<PluginTurn, 'id' | 'on' | 'off' | 'along'>[] = []): KeptOn {
  if (!('copies' in item)) {
    const turnedIn = (id: string, tool: HarnessId) => plugs.some(turn => turn.id === id && (turn.on.includes(tool) || turn.off.includes(tool)));
    const kept = (item.loadsElsewhere ?? []).filter(each => !each.through || !turnedIn(each.through, each.tool)), ways = new Set(kept.map(each => each.way));
    const via = kept.every(each => each.plugin) ? new Set(kept.map(each => each.plugin!)) : undefined, tools = kept.map(each => each.tool);
    const off = item.on ? (item.copiesIn ?? []).filter(tool => !tools.includes(tool)) : [];
    return { tools, ...(ways.size === 1 && kept[0]!.way ? { how: kept[0]!.way } : {}), ...(via?.size === 1 ? { plugin: [...via][0]! } : {}), ...(off.length ? { off } : {}) };
  }
  const turn = plugs.find(each => each.id === item.id);
  const comingOn = (tool: HarnessId) => !!turn?.on.includes(tool) || !!turn?.along?.includes(tool);
  const keeping = item.copies.filter(copy => ((copy.on && !copy.gone) || comingOn(copy.tool)) && copy.way !== 'unread' && !turn?.off.includes(copy.tool));
  const tools = keeping.map(copy => copy.tool), installed = keeping.length > 0 && keeping.every(copy => 'install' in copy.target);
  return { tools, ...(installed ? { how: 'plugin' as const } : {}), ...(tools.some(comingOn) ? { turnsOn: true as const } : {}), ...(turn?.off.length ? { off: turn.off } : {}) };
}

/** How items still load (keptOn), said once: the way they all share; '' where their ways differ or aren't known. */
export const loadWords = (kept: readonly KeptOn[]) => (new Set(kept.map(each => each.how)).size === 1 && kept[0]?.how
  ? { shared: 'from the shared skills folder', link: 'through a link', yours: 'from a copy of yours there', tool: 'from another tool’s folder', plugin: 'through a plugin' }[kept[0].how] : '');

const whereTools = (tools: readonly HarnessId[]) => andList([...new Set(tools)].sort(byToolOrder).map(tool => toolNames[tool]));
/**
 * How one item a switch turns off still loads (keptOn), the one place that says it: through the plugin it loads through (`plugin`: a
 * plugin's item's own; his item's keptOn `plugin`, else "a plugin") for a way `plugin`, else loadWords ('' where unknown).
 */
export const keptHow = (kept: KeptOn, plugin = kept.plugin) => (kept.how === 'plugin' ? `through ${plugin ?? 'a plugin'}` : loadWords([kept]));
/** One item of his a switch turns off that still loads (`kept`, from keptOn), in a sentence: how, and in which tools. */
const ownKeptLine = (item: Pick<LiveItem, 'name'>, kept: KeptOn) => {
  const how = keptHow(kept);
  return `${item.name} still loads ${kept.how === 'plugin' ? `${how} ` : how ? `${how}, ` : ''}in ${whereTools(kept.tools)}`;
};
/** One plugin's item a switch turns off that stays on or comes on elsewhere (`kept`, from keptOn), in a sentence: through its plugin, or just where. */
const plugKeptLine = (item: Pick<PluginLive, 'name' | 'plugin'>, kept: KeptOn) => (kept.how === 'plugin'
  ? `${item.name} ${kept.turnsOn ? 'comes' : 'stays'} on in ${whereTools(kept.tools)} through ${item.plugin}`
  : `${item.name} ${kept.turnsOn ? 'comes on' : 'still loads'} in ${whereTools(kept.tools)}`);
/**
 * Where an item a switch turns off is on after it (its keptOn tools), and how where every one loads it one way (keptHow): "in
 * Copilot CLI, through doc-kit", "in Copilot CLI, Codex, Pi and OpenCode, from the shared skills folder"; "on in Pi after switching"
 * where the switch itself turns it on there (`turnsOn`).
 */
export const loadPlace = (kept: KeptOn, plugin = kept.plugin) => {
  const how = keptHow(kept, plugin);
  return kept.turnsOn ? `on in ${whereTools(kept.tools)} after switching` : `in ${whereTools(kept.tools)}${how ? `, ${how}` : ''}`;
};
/**
 * Where one item a switch turns off goes off and where it still loads (keptOn), as it is said once for several: Changes' Still loads
 * head, the status bar menu's line, the card and the result (sharedOffIn): "off in Claude Code; still in Copilot CLI, Codex, Pi and
 * OpenCode (shared skills folder)", from the tools seen to lose a copy (KeptOn `off`); '' where none is. After a switch, where those
 * can't be told, the state it left (`notIn`): "not in Claude Code; still in …".
 */
export const offInWords = (kept: KeptOn, plugin = kept.plugin, notIn?: readonly HarnessId[]) => {
  const how = keptHow(kept, plugin).replace(/^from (the )?/, ''), tools = notIn ?? kept.off ?? [];
  return tools.length ? `${notIn ? 'not' : 'off'} in ${whereTools(tools)}; still in ${whereTools(kept.tools)}${how ? ` (${how})` : ''}` : '';
};
/** The one place (offInWords) every one of `still` goes off and still loads in, else '': where they are said once. */
export const sharedOffIn = (still: readonly { offIn?: string }[]) => (still.every(each => each.offIn === still[0]?.offIn) ? still[0]?.offIn ?? '' : '');


/**
 * A switch's summary with residual loads (`still` total, of which `acted` are turned off by this switch): combines `turnsWords` +
 * `both`, `still` clause (`said`), `retooled`, and whole-plugin sentences (`changeWords`). Contextual-only residuals never invent
 * turns; when all residuals were acted on, preserves the shared-`offIn` / `where Central Knot writes` phrasing.
 */
function withStill(
  items: { on: unknown[]; off: unknown[]; retooled?: readonly Retool[] },
  plugins: { on: number; off: number },
  tense: 'will' | 'did',
  still: number,
  acted: number,
  said: (lead: string) => string,
  both = '',
  offIn = '',
): string {
  const plain = changes(items) ? `${turnsWords(items, tense)}${both}` : '';
  if (!still) return changeWords(items, plugins, tense, plain);
  if (plain) return changeWords(items, plugins, tense, `${plain}; ${said(String(still))}`);
  if (acted > 0) {
    // "off in …" after "turned"; the state a switch left ("not in …") after "turned off,".
    if (acted === still && offIn) {
      return changeWords(items, plugins, tense, tense === 'will' ? `turns ${plural(acted, 'item')} ${offIn}` : `${plural(acted, 'item')} turned ${offIn.startsWith('off ') ? '' : 'off, '}${offIn}`);
    }
    const one = acted === 1, off = tense === 'will' ? `turns ${plural(acted, 'item')} off` : `${plural(acted, 'item')} turned off`;
    return changeWords(items, plugins, tense, `${off} where Central Knot writes ${one ? 'it' : 'them'}; ${said(acted === still ? (one ? 'it' : 'they') : String(still))}`);
  }
  const base = changeWords(items, plugins, tense, '');
  return base ? `${base}; ${said(String(still))}` : '';
}
/** Each plugin's item a switch turns, or turned, on in some tools (`up`) and off in others (`down`): "; issues turns on in Copilot CLI and off in Codex". */
const bothSaid = (both: readonly { name: string; up: readonly HarnessId[]; down: readonly HarnessId[] }[], tense: 'will' | 'did') =>
  both.map(each => `; ${each.name} ${tense === 'will' ? 'turns' : 'turned'} on in ${whereTools(each.up)} and off in ${whereTools(each.down)}`).join('');
/** What a switch's result says of those it turned off that still load: one to three by name and tools (sharing the tool suffix once when 2–3 load in the exact same tools), more by where (keptPlace); `lead` in place of the count ("they"). */
const stillNamed = (still: readonly StillAfter[], lead: string) => {
  const shared = still.length > 1 && still.length <= 3 && still.every(each => sameTools(each.tools, still[0]!.tools));
  const detail = still.length > 3 ? keptPlace(still)
    : shared ? `(${andList(still.map(each => each.name))} in ${whereTools(still[0]!.tools)})`
      : `(${still.map(each => `${each.name} in ${whereTools(each.tools)}`).join(', ')})`;
  return `${lead} still ${still.length === 1 ? 'loads' : 'load'} ${detail}`;
};

/** One item a switch turned off that a tool still loads, read from the view after it (switchDid): its id, name, those tools and where it went off and still loads (`offIn`: offInWords). */
export interface StillAfter { id: string; name: string; tools: HarnessId[]; offIn?: string }
/**
 * What a switch did, as its result says it (app.ts switchOutcome): its items' counts with each plugin's item it turned both ways
 * (`turned.both`), those it turned off that still load (`still`) out of `off` by id and named apart (stillNamed), then its
 * tools-only and whole-plugin sentences (changeWords); '' for nothing.
 */
export function switchDidWords(turned: { on: unknown[]; off: { id: string }[]; retooled?: readonly Retool[]; both?: Parameters<typeof bothSaid>[0] }, plugins: { on: number; off: number }, still: readonly StillAfter[] = []): string {
  const ids = new Set(still.map(each => each.id)), offIds = new Set(turned.off.map(item => item.id));
  const items = { ...turned, off: turned.off.filter(item => !ids.has(item.id)) };
  const acted = still.filter(each => offIds.has(each.id)).length;
  return withStill(items, plugins, 'did', still.length, acted, lead => stillNamed(still, lead), bothSaid(turned.both ?? [], 'did'), sharedOffIn(still));
}
/** What a switch's result says it did (switchDidWords), from its settled entry, each item counted once as before it (entryCounted), and those that still load read from the view after it (`home`). */
export function switchDid(entry: NonNullable<HistoryEvent['profile']>, home: PluginHome): string {
  const turned = entryCounted(entry);
  return switchDidWords(turned, wholeCounts({ steps: entry.wholeSteps }), stillAfter(entry, home, turned));
}
/**
 * A switch's entry counted as before it (allTurns), not as History counts it (entryTurns): each plugin's item once, as plugUp says
 * (one that came on with its whole plugin among those turned on; one a tool turned on and another off among them too, in `both` with
 * the tools each way), and an item whose tools alone it changed only where it isn't among those turned on or off.
 */
function entryCounted(entry: NonNullable<HistoryEvent['profile']>) {
  const turns = entryTurns(entry), plugs = entryPlugs(entry), ids = new Set(plugs.map(turn => turn.id));
  const named = (turn: { id: string }) => ({ id: turn.id, name: entry.plugins!.find(copy => copy.id === turn.id)!.name });
  const on = [...turns.on.filter(item => !ids.has(item.id)), ...plugs.filter(plugUp).map(named)];
  const off = [...turns.off.filter(item => !ids.has(item.id)), ...plugs.filter(turn => !plugUp(turn)).map(named)], turned = new Set([...on, ...off].map(item => item.id));
  const both = plugs.filter(turn => plugUp(turn) && turn.off.length).map(turn => ({ ...named(turn), up: turn.on, down: turn.off }));
  return { ...turns, on, off, retooled: turns.retooled.filter(each => !turned.has(each.id)), both };
}
/**
 * Observed residual loads after a switch, read from the view after it (`home`): resolves the target profile by `toId` (or name for
 * older entries) so retained unticked loads match `leftLoading`, excluding items this switch just turned on (`turned.on`), while
 * keeping confirmed-off `offIn` evidence only for `turned.off` (falling back to `turned.off` alone when no profile resolves).
 */
function stillAfter(entry: NonNullable<HistoryEvent['profile']>, home: PluginHome, turned: { on: readonly { id: string }[]; off: readonly { id: string }[] }): StillAfter[] {
  const offIds = new Set(turned.off.map(each => each.id)), onIds = new Set(turned.on.map(each => each.id));
  const target = profileRecord(entry, home.profiles.profiles), plugins = pluginLive(home), live = homeItems(home, plugins), plugs = entryPlugs(entry);
  const want = (item: LiveItem | PluginLive) => offIds.has(item.id) || (!!target && !target.items.includes(item.id) && !onIds.has(item.id));
  const pick = (items: (LiveItem | PluginLive)[]) => items.flatMap(item => {
    if (!want(item)) return [];
    const kept = keptOn(item, plugs), acted = offIds.has(item.id);
    const offIn = !acted ? '' : 'copies' in item ? offInWords(kept, item.plugin)
      : offInWords(kept, kept.plugin, (item.managed ?? []).filter(tool => !item.except.includes(tool) && !kept.tools.includes(tool)));
    return kept.tools.length ? [{ id: item.id, name: item.name, tools: kept.tools, offIn }] : [];
  });
  const plugScope = target
    ? [...new Map([...listedPlugins(target, plugins, live), ...plugins.filter(item => offIds.has(item.id))].map(item => [item.id, item])).values()]
    : plugins;
  return [...pick(live.filter(item => !item.on)), ...pick(plugScope)];
}
/** What the Undo of a switch's entry left loading, read from the view after it (`home`): each item it turned on that is Off now and that a tool still loads, by name, where and how. */
export const leftLoadingAfter = (entry: NonNullable<HistoryEvent['profile']>, home: PluginHome) => homeItems(home).filter(item => !item.on && !!entry.on?.some(each => each.id === item.id))
  .flatMap(item => { const kept = keptOn(item), how = loadWords([kept]); return kept.tools.length ? [`${item.name} in ${andList(kept.tools.map(tool => toolNames[tool]))}, still loading${how ? ` ${how}` : ''}`] : []; });
/** The plugins' items a switch's entry turned, each with the tools it turned on (those it came on in with its whole plugin among them) and off there (as pluginPlan's turns). */
const entryPlugs = (entry: NonNullable<HistoryEvent['profile']>) => [...new Set((entry.plugins ?? []).map(copy => copy.id))]
  .map(id => { const copies = entry.plugins!.filter(copy => copy.id === id); return { id, on: copies.filter(copy => copy.on).map(copy => copy.tool), off: copies.filter(copy => !copy.on).map(copy => copy.tool) }; });

/**
 * What the Undo of a switch's History entry turns back, decided from each item now: each item it turned On that is still On
 * goes Off, each it turned Off that is still Off goes On, and each whose keep-outs it changed (`except`) that is still kept out
 * exactly so gets its keep-outs before back, On or Off as it is now. An item whose On or Off, or keep-outs, differ now, or one no
 * longer in the library, is left (one turned back and forth since, and now as the switch left it, is turned back like any other).
 */
export function undoPlan(event: Pick<HistoryEvent, 'profile'>, live: LiveItem[]): Turns {
  const kept = event.profile?.except ?? [], toolsAsLeft = (item: LiveItem) => kept.every(each => each.id !== item.id || sameTools(item.except, each.nowExcept));
  const still = (named: { id: string }[] | undefined, on: boolean) => live.filter(item => item.on === on && !!named?.some(entry => entry.id === item.id) && toolsAsLeft(item));
  const except = kept.flatMap(({ id, wasExcept }) => {
    const item = live.find(each => each.id === id);
    return item && toolsAsLeft(item) ? [{ item, to: [...wasExcept] }] : [];
  });
  return { on: still(event.profile?.off, false), off: still(event.profile?.on, true), except };
}

/** What a switch's entry says it did, each item once: its library items, its orphan Copilot CLI clears, and its plugins' items; and the items whose tools alone it changed. */
export function entryTurns(was: NonNullable<HistoryEvent['profile']>) {
  const add = (base: { id: string }[] | undefined, extra: { id: string }[]) => [...(base ?? []), ...extra.filter(item => !base?.some(other => other.id === item.id))];
  const turned = (each: { id: string }) => [...was.on ?? [], ...was.off ?? []].some(item => item.id === each.id);
  return { on: [...add(was.on, was.undoOf ? [] : was.copilotCleared ?? []), ...itemsToward(was.plugins ?? [], true)],
    off: [...add(was.off, was.undoOf ? was.copilotCleared ?? [] : []), ...itemsToward(was.plugins ?? [], false)], retooled: (was.except ?? []).filter(each => !turned(each)) };
}

/** What the Undo of a switch's entry will turn back, each item once: its library items (undoPlan, those whose keep-outs alone go back as `retooled`), uncovered Copilot CLI rules (`copilotUndo`) and plugins' items (pluginUndo). */
export function undoTurns(event: Pick<HistoryEvent, 'profile'>, live: LiveItem[], plugins: PluginLive[], mcp: Pick<HomeView['mcp'], 'items' | 'library'> = { items: [], library: {} }) {
  const library = undoPlan(event, live), afterOn = onAfterUndo(live, library), back = pluginUndo(event, plugins, afterOn).back.map(turn => ({ id: turn.item.id, on: turn.on, ...(turn.along ? { along: turn.along } : {}) }));
  const rules = copilotUndo(event, mcp.items, mcp.library, afterOn).back.filter(rule => !library.off.some(item => item.id === rule.id));
  return { on: [...library.on, ...itemsToward(back, true)], off: [...library.off, ...rules, ...itemsToward(back, false)], retooled: retools(toolsChanged(library)) };
}

/** What undoing a profile entry turns back in `home` as the page read it: its live items, plugins' items and MCP servers from that one read. */
export function undoInHome(event: Pick<HistoryEvent, 'profile'>, home: PluginHome) {
  const plugins = pluginLive(home);
  return undoTurns(event, homeItems(home, plugins), plugins, home.mcp);
}

/** What undoing a profile entry would turn back in `home`, in words (changeWords): its items, and the plugins it turns back whole in Claude Code; '' for nothing. */
export const undoWords = (event: Pick<HistoryEvent, 'profile'>, home: PluginHome) =>
  changeWords(undoInHome(event, home), wholeCounts({ steps: pluginUndo(event, pluginLive(home)).whole.flatMap(run => run.ops) }), 'will');

/** Whether Undo is offered for a profile entry in `home`: only while it would turn something back (undoWords; shared by the header and History). */
export const undoOffered = (event: Pick<HistoryEvent, 'profile'>, home: PluginHome): boolean => !!undoWords(event, home);

/**
 * A plan's counts in words: what it will do ("turns 2 items on and 5 off") or did ("2 items turned on and 5 turned off"); ''
 * for nothing.
 */
export function turnsWords({ on, off }: { on: unknown[]; off: unknown[] }, tense: 'will' | 'did'): string {
  if (tense === 'did') return [on.length && `${plural(on.length, 'item')} turned on`, off.length && `${on.length ? off.length : plural(off.length, 'item')} turned off`].filter(Boolean).join(' and ');
  const both = on.length && off.length;
  return [on.length && `turns ${plural(on.length, 'item')} on`, off.length && (both ? `${off.length} off` : `turns ${plural(off.length, 'item')} off`)].filter(Boolean).join(' and ');
}

/** Shown beside a non-managing profile's count and in its tooltips (switchPreview, profilespage.ts). */
export const PLUGIN_ITEMS_STAY = 'Plugin items stay as they are.';

/** Shown beside a non-managing profile's count and in its tooltips (switchPreview, profilespage.ts): `PLUGIN_ITEMS_STAY`, or its exception when switching clears a shared Copilot CLI off-switch. */
export function pluginStayNote(plugs: PluginTurn[], plugins: PluginLive[]): string {
  const names = [...new Set(plugs.map(turn => plugins.find(item => item.id === turn.id)?.name).filter((name): name is string => !!name))];
  if (!names.length) return PLUGIN_ITEMS_STAY;
  return `Plugin items stay as they are, except the ${names.length === 1 ? `plugin’s “${names[0]}” turns` : `plugins’ ${andList(names.map(name => `“${name}”`))} turn`} on in Copilot CLI (same name as yours).`;
}

/** The live Library row that already covers every copy of a passive plugin item (`way === 'stays'`, on, present) via `loadsElsewhere` plugin evidence; undefined otherwise. */
export const representedBy = (plugin: PluginLive, live: readonly LiveItem[]): LiveItem | undefined =>
  (plugin.copies.length > 0 && plugin.copies.every(copy => copy.on && !copy.gone && copy.way === 'stays')
    ? live.find(item => plugin.copies.every(copy => !!item.loadsElsewhere?.some(each => each.way === 'plugin' && each.through === plugin.id && each.tool === copy.tool)))
    : undefined);

/** The plugins' items a profile lists on the page, in display order: none while `switchesPluginItems` is false, omitting unticked passive rows already represented by one live Library row. */
export const listedPlugins = (profile: Pick<Profile, 'items' | 'switchesPluginItems'>, plugins: PluginLive[], live: readonly LiveItem[]): PluginLive[] =>
  (profile.switchesPluginItems
    ? plugins.filter(item => profile.items.includes(item.id) || !representedBy(item, live))
      .sort((first, second) => first.name.localeCompare(second.name) || first.plugin.localeCompare(second.plugin))
    : []);

/** One listed row's change on switch: its id and its state-cell words, optional full-list hover (`full`), and `context` for retained Still loads rows not turned off by this switch. */
export interface RowChange { id: string; said: string; full?: string; context?: true }

/** The groups a switch's listed rows fall in (listedChanges), in their order on Profiles and in the menus. */
export const CHANGE_GROUPS = ['on', 'still', 'off', 'retooled'] as const;
export type ChangeGroup = typeof CHANGE_GROUPS[number];
/** Each group's head, said here alone; the tools-only group's is the rows' own (`retooled`: retoolHead, "Out of Pi" or "Changes tools"). */
export const changeHead = (key: ChangeGroup, retooled: string) => (key === 'retooled' ? retooled : { on: 'Turns on', still: 'Still loads', off: 'Turns off' }[key]);
/** A switch's listed rows, as listedChanges gives them. */
export type ListedChanges = ReturnType<typeof listedChanges>;
/** The groups with rows, in order, each its key, head (changeHead) and how many: the header's links, the menu's line and the expanded row's labels. */
export const changeGroups = (changes: ListedChanges) => CHANGE_GROUPS.filter(key => changes[key].length > 0)
  .map(key => ({ key, head: changeHead(key, changes.retoolHead), count: changes[key].length }));

/**
 * Each listed row a switch changes, once, in one of four groups (CHANGE_GROUPS): `on` (skills coming on with a plugin in Claude
 * Code, and a plugin's item turned on in one tool and off in another, among them: plugUp), `still` (those it turns off where Central
 * Knot writes them that a tool still loads), `off`, and `retooled` (his items it leaves On kept out elsewhere: toolsChanged, headed
 * `retoolHead`); plugin rows follow `listedPlugins`. Each with its cell words (`said`: one of his turning On kept out of a managed
 * tool by its own choice, the Library's, or the profile's `tools` wherever no `Out of <Tool>` link names that tool says where it
 * won't be; a still row uses `StillLoads.said`: loadPlace, a plugin's own leaving its plugin to its tag). Only the Profiles page
 * reads `said`; the menus and switchPreview read the groups, their counts and names. `stillMap`: stillLoadMap, by id, each item it turns off somewhere that stays on elsewhere: every Still
 * loads row's, and a Turns on row's it turns off in another tool. The one rule read by Profiles, the status bar menu, and `switchPreview`.
 */
export function listedChanges(profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools' | 'out'>, live: LiveItem[], plugins: PluginLive[],
  turns = switchPlan(profile, live), plugs = pluginPlan(profile, plugins), whole = wholeTurns(profile, plugins)) {
  const words = (lead: string, was: HarnessId[], now: HarnessId[]) => {
    const said = keptOutWords(was, now, lead, true), full = keptOutWords(was, now, lead);
    return { said, ...(full !== said ? { full } : {}) };
  };
  const stillMap = leftLoading(profile, live, plugins, plugs), tooled = toolsChanged(turns);
  const retooledList = retools(tooled), linkedOut = leftByAll(retooledList) ?? [];
  const on: RowChange[] = turns.on.map(item => {
    // A tool the profile's own Tools leave out is dropped here only where an `Out of <Tool>` link already names it.
    const notIn = (effectiveOut(profile, item) ?? item.except).filter(tool => (!item.managed || item.managed.includes(tool)) && (appliesIn(profile, tool) || !linkedOut.includes(tool)));
    return { id: item.id, ...(notIn.length ? words('Turns on, not in', [], notIn) : { said: 'Turns on' }) };
  });
  const off: RowChange[] = turns.off.map(item => ({ id: item.id, said: stillMap.get(item.id)?.said ?? 'Turns off' }));
  const retooled: RowChange[] = tooled.map(({ item, to }) => ({ id: item.id, ...words('Out of', item.except, to) }));
  for (const item of listedPlugins(profile, plugins, live)) {
    const turn = plugs.find(each => each.id === item.id);
    const up = [...turn?.on ?? [], ...turn?.along ?? []], down = turn?.off ?? [];
    if (!turn || (!up.length && !down.length)) continue;
    const part = (dir: 'on' | 'off', list: HarnessId[]) => `turns ${dir}${list.length < item.copies.length ? ` in ${andList(list.map(tool => toolNames[tool]))}` : ''}`;
    const text = [up.length && part('on', up), down.length && part('off', down)].filter(Boolean).join('; ');
    const stays = !plugUp(turn) && stillMap.get(item.id);
    (plugUp(turn) ? on : off).push({ id: item.id, said: stays ? stays.said : `${text.charAt(0).toUpperCase()}${text.slice(1)}` });
  }
  const offIds = new Set(off.map(change => change.id)), onIds = new Set(on.map(change => change.id));
  const hasWork = on.length > 0 || off.length > 0 || retooled.length > 0 || whole.length > 0
    || plugs.some(turn => turn.on.length > 0 || turn.off.length > 0 || !!turn.along?.length);
  const still: RowChange[] = hasWork
    ? [...stillMap].flatMap(([id, entry]) => (!onIds.has(id) && !entry.kept.turnsOn ? [{ id, said: entry.said, ...(offIds.has(id) ? {} : { context: true as const }) }] : []))
    : [];
  const rest = off.filter(change => !stillMap.has(change.id));
  return { on, still, off: rest, retooled, retoolHead: retoolHead(retooledList), stillMap, byId: new Map([...on, ...still, ...rest, ...retooled].map(change => [change.id, change])) };
}

/** Profiles' `All N` hover: how many of the N rows are his own Library items and how many plugin items (or why none are), and that found items are counted apart. */
export function allItemsTipWords(ownCount: number, pluginCount: number, excludedPlugins = false, foundCount = 0): string {
  const base = pluginCount ? `${plural(ownCount, 'Library item')} and ${plural(pluginCount, 'plugin item')}`
    : excludedPlugins ? `${plural(ownCount, 'Library item')} (plugin items excluded)` : `${plural(ownCount, 'item')} in Central Knot`;
  return foundCount > 0 ? `${base}. Found items counted separately.` : base;
}

/** His items and plugins' items (`own`, `plug`), each with what keeps it on (keptOn, given the plugin items a switch turns: `plugs`), where that is a tool. */
type KeptEntries = { own: { item: LiveItem; kept: KeptOn }[]; plug: { item: PluginLive; kept: KeptOn }[] };
const keptEach = <Item extends LiveItem | PluginLive>(items: readonly Item[], plugs: readonly PluginTurn[]) =>
  items.map(item => ({ item, kept: keptOn(item, plugs) })).filter(each => each.kept.tools.length > 0);
/**
 * What a profile leaves out that a tool still loads, by id, as stillLoadMap gives each: his items it doesn't tick, and where it
 * chooses plugin items (listedPlugins; an older profile leaves them as they are) a plugin's it doesn't tick, each with a copy a tool
 * keeps on (keptOn, given the plugin items a switch to it turns: `plugs`; none while it is in use): a skill Claude Code brings with
 * its whole plugin, a copy a tool has no switch for or can't switch now. Read once per id, from the copies there: the in-use
 * profile's `Still loads N` and its (?) (switchPreview), and an opened row on Profiles.
 */
export function leftLoading(profile: Pick<Profile, 'items' | 'switchesPluginItems'>, live: LiveItem[], plugins: PluginLive[], plugs: readonly PluginTurn[] = []): Map<string, StillLoads> {
  const left = <Item extends { id: string }>(items: readonly Item[]) => items.filter(item => !profile.items.includes(item.id));
  return stillLoads({ own: keptEach(left(live), plugs), plug: keptEach(left(listedPlugins(profile, plugins, live)), plugs) });
}

/** Where those that still load are on after the switch: their tools, each once, "in" them where all load in the same ones, else "across" them. */
const keptPlace = (kept: readonly Pick<KeptOn, 'tools'>[]) => `${kept.every(each => sameTools(each.tools, kept[0]!.tools)) ? 'in' : 'across'} ${whereTools(kept.flatMap(each => each.tools))}`;
/**
 * How many of those a switch turns off still load (`lead`, else their count), how where all load one way (loadWords), and where
 * (keptPlace): "2 still load through a plugin, across Claude Code and Copilot CLI". The card's and Switch's clause (switchSaid).
 */
export const stillWords = (kept: readonly KeptOn[], lead = String(kept.length)) => {
  const how = loadWords(kept);
  return `${lead} still ${kept.length === 1 ? 'loads' : 'load'} ${how ? `${how}, ` : ''}${keptPlace(kept)}`;
};
/**
 * One item a switch turns off somewhere, or a profile leaves out, that a tool keeps on (stillLoadMap, leftLoading): how
 * (`kept`: keptOn), where (`place`: loadPlace), where it goes off and still loads (`offIn`: offInWords), its row cell words (`said`:
 * shared by listedChanges and switchable All rows), and its sentence where it still loads or comes on (`text`: a Still loads row's hover and opened row).
 */
export interface StillLoads { kept: KeptOn; place: string; offIn: string; said: string; text: string }
/**
 * The items a switch turns off somewhere that stay on elsewhere (keptEntries), by id: how, where, naming the plugin they load
 * through (`place`), where they go off too (`offIn`), their row cell words (`said`), and the sentence a hover gives (`text`: ownKeptLine, plugKeptLine). One the
 * switch also turns on in a tool (`turnsOn`) is a Turns on row (listedChanges); every other is a Still loads row.
 */
export function stillLoadMap(profile: Pick<Profile, 'items' | 'switchesPluginItems' | 'tools' | 'out'>, live: LiveItem[], plugins: PluginLive[],
  _turns = switchPlan(profile, live), plugs = pluginPlan(profile, plugins)): Map<string, StillLoads> {
  return leftLoading(profile, live, plugins, plugs);
}
/** Each entry's StillLoads, by id (stillLoadMap, leftLoading). */
const stillLoads = ({ own, plug }: KeptEntries) => new Map<string, StillLoads>([
  ...own.map(({ item, kept }) => { const place = loadPlace(kept); return [item.id, { kept, place, offIn: offInWords(kept), said: `Still loads ${place}`, text: ownKeptLine(item, kept) }] as const; }),
  ...plug.map(({ item, kept }) => [item.id, { kept, place: loadPlace(kept, item.plugin), offIn: offInWords(kept, item.plugin), said: `Still loads in ${whereTools(kept.tools)}`, text: plugKeptLine(item, kept) }] as const),
]);

/**
 * What the Profiles page's header (`line`, its count links' words, with `tip` in its `(?)`), a profile's row in the status bar's
 * menu (`menu`), native profile menus (`card`), and the status bar menu's Apply to my tools row alone (`forecast`, where it says more
 * than `menu`) say for `profile`.
 */
export interface PreviewWords { line: string; menu: string; card: string; tip?: string; forecast?: string; action?: string }

/**
 * What the Profiles page's header, a profile's row in the status bar's menu, the native profile menus and Apply to my tools' row
 * say for `profile`, from the same rules (`listedChanges`, `switchSaid`, `inUse`): whether it is in use, empty, what switching
 * changes, or why it can't switch. In use, `line` is how many it leaves out still load (leftLoading: "Still loads 2", else ''),
 * `menu` "In use" with it, `tip` naming one to three or saying where more load (stillWords), `card` what it has on. Else `line` and `menu`: the groups with rows, each its head and count (changeGroups), joined by " · ",
 * `menu` adding the plugins it turns whole in Claude Code; with no row listed, the plugins or plugin items it turns; `menu` is the
 * card for a plugin item turned both ways, or a profile that leaves plugin items alone while plugin items turn. `card`: switchSaid.
 * `tip`: what the links don't say, the plugins turned whole in Claude Code and an older profile's note (pluginStayNote).
 * `forecast`: where four or fewer rows change, each group's head and names.
 */
export function switchPreview(profile: Profile, live: LiveItem[], plugins: PluginLive[], verb: 'Switching' | 'Applying' = 'Switching'): PreviewWords {
  const turns = switchPlan(profile, live), plugs = pluginPlan(profile, plugins), whole = wholeTurns(profile, plugins);
  const keep = profile.switchesPluginItems ? '' : `. ${pluginStayNote(plugs, plugins)}`;
  const count = namedCount(profile, live, plugins);
  const pack = (line: string, card: string, plain = line, menu = line): PreviewWords => (card !== plain ? { line, menu, card, tip: card } : { line, menu, card });
  if (!count) return pack('0 items', `0 items${keep}`);
  if (unchanged(turns) && !plugs.length && !whole.length) {
    // In Claude Code a skill left out is on while its plugin is (comesWith): counted apart, not among those off.
    const brought = plugins.filter(item => comesWith(profile, item)), others = live.length + listedPlugins(profile, plugins, live).length - count - brought.length;
    const one = new Set(brought.map(item => `${item.plugin}@${item.marketName}`)).size === 1;
    const more = brought.length ? `, ${brought.length} more on in Claude Code with ${brought.length === 1 ? 'its' : 'their'} plugin${one ? '' : 's'}` : '';
    const rest = !others ? '' : profile.switchesPluginItems ? `, the other ${others} off wherever they can be switched` : `, the other ${others} of yours off`;
    const card = `In use · ${plural(count, 'item')} on${more}${rest}${keep}`;
    // The page and the status bar say only what it leaves out that still loads (leftLoading), once each: naming one to three.
    const loading = [...leftLoading(profile, live, plugins).values()], line = loading.length ? `Still loads ${loading.length}` : '';
    const tip = loading.length > 3 ? `${stillWords(loading.map(each => each.kept))}.` : loading.length ? `${loading.map(each => each.text).join('; ')}.` : '';
    return { line, menu: line ? `In use · ${line}` : 'In use', card, ...(tip ? { tip } : {}) };
  }
  const listed = listedChanges(profile, live, plugins, turns, plugs, whole), wholeCount = wholeCounts({ installs: whole });
  const said = switchSaid(profile, live, plugins, turns, plugs, whole, listed);
  if (!said) { const held = heldWords(plugs, plugins); return pack(`${verb === 'Applying' ? 'Can’t apply' : 'Can’t switch'} · ${held.short}`, `Not in use · ${held.text}`); }
  const card = `${verb} ${said}${keep}`, groups = changeGroups(listed), counted = allTurns(turns, plugs);
  const onlyWhole = [wholeCount.on && `${plural(wholeCount.on, 'plugin')} on`, wholeCount.off && `${plural(wholeCount.off, 'plugin')} off`].filter(Boolean);
  const unlisted = [counted.on.length && `${plural(counted.on.length, 'plugin item')} on`, counted.off.length && `${plural(counted.off.length, 'plugin item')} off`].filter(Boolean);
  const wholeClause = `${onlyWhole.join(', ')} in Claude Code`, stays = !profile.switchesPluginItems && plugs.length > 0;
  const groupsLine = groups.map(group => `${group.head} ${group.count}`).join(' · ');
  const onlyContext = groups.length === 1 && groups[0]!.key === 'still' && listed.still.every(change => change.context);
  const action = onlyContext && (onlyWhole.length || unlisted.length) ? `${verb} turns ${(onlyWhole.length ? onlyWhole : unlisted).join(', ')}` : undefined;
  const line = action ? `${action} · ${groupsLine}` : groups.length ? groupsLine : `${verb} turns ${(onlyWhole.length ? onlyWhole : unlisted).join(', ')}`;
  const mixed = plugs.some(turn => plugUp(turn) && turn.off.length > 0);
  const menu = stays || mixed ? card : !onlyWhole.length ? line
    : action ? `${verb} turns ${wholeClause} · ${groupsLine}`
      : groups.length ? `${groupsLine} · ${wholeClause}` : `${verb} turns ${wholeClause}`;
  const names = new Map([...live, ...plugins].map(item => [item.id, item.name]));
  const forecast = !mixed && groups.length && listedChangeCount(listed) <= 4
    ? `${[...(action && !onlyWhole.length ? [action] : []), ...groups.map(group => `${group.head} ${andList(listed[group.key].map(change => names.get(change.id)!))}`), ...(onlyWhole.length ? [wholeClause] : [])].join(' · ')}${stays ? keep : ''}` : undefined;
  const tip = [changeWords({ on: [], off: [] }, wholeCount, 'will'), keep.replace(/^\.\s*/, '')].filter(Boolean)
    .map(part => `${part.charAt(0).toUpperCase()}${part.slice(1).replace(/\.$/, '')}.`).join(' ');
  return { line, menu, card, ...(tip ? { tip } : {}), ...(forecast && forecast !== menu ? { forecast } : {}), ...(action ? { action } : {}) };
}

/** How many plugins a switch turns on and off whole in Claude Code: before it, those wholeTurns finds (`installs`); after it, its entry's `wholeSteps` (`steps`). */
export const wholeCounts = ({ installs = [], steps = [] }: { installs?: InstalledPlugin[]; steps?: Pick<PluginOp, 'action'>[] }) => ({
  on: installs.filter(install => install.off).length + steps.filter(op => op.action === 'plugin-on').length,
  off: installs.filter(install => !install.off).length + steps.filter(op => op.action === 'plugin-off').length });

/** What saving a profile says: names the profile and how the edit takes effect; appends the migration note only when older profiles were filled in. */
export function saveProfileWords(name: string, mode: 'apply' | 'in-use' | 'other', migrated = false): string {
  const how = mode === 'apply' ? 'Your tools stay as they are until you press Apply to my tools.'
    : mode === 'in-use' ? 'Your tools stay as they are.' : 'Your tools change when you switch to it.';
  return `Saved to ${name}. ${how}${migrated ? ' Other profiles keep their tool choices.' : ''}`;
}

/** A keep-out change, before and after (an ExceptSwitched's, as retools makes it). */
type Retool = Pick<ExceptSwitched, 'wasExcept' | 'nowExcept'>;
/** The one or two tools every item of `list` leaves, in tool order, where each leaves just those and comes back to none; else undefined. */
function leftByAll(list: readonly Retool[]): HarnessId[] | undefined {
  const gone = (each: Retool) => each.nowExcept.filter(tool => !each.wasExcept.includes(tool)), first = list[0];
  const tools = first ? gone(first) : [];
  const same = tools.length >= 1 && tools.length <= 2 && list.every(each => sameTools(gone(each), tools) && each.wasExcept.every(tool => each.nowExcept.includes(tool)));
  return same ? tools.sort(byToolOrder) : undefined;
}
/**
 * How many items' tools alone a switch changes, in words: where each only leaves the same one or two tools (leftByAll), those
 * tools in the rows' words ("4 items out of Codex", after: "4 items now out of Codex"), else counted ("4 items change tools"); ''
 * for none.
 */
export function retoolWords(list: readonly Retool[], tense: 'will' | 'did'): string {
  if (!list.length) return '';
  const count = plural(list.length, 'item'), left = leftByAll(list);
  if (left) return `${count} ${tense === 'did' ? 'now ' : ''}out of ${andList(left.map(tool => toolNames[tool]))}`;
  return `${count} ${tense === 'did' ? 'changed' : list.length === 1 ? 'changes' : 'change'} tools`;
}
/**
 * The heading over a switch's tools-only changes (Profiles' Changes, the status bar's menu): "Out of Pi" where every item leaves
 * the same tools (leftByAll, the rule retoolWords' words follow), as each row says it (words.ts keptOutWords), else "Changes tools".
 */
export const retoolHead = (list: readonly Retool[]): string => {
  const left = leftByAll(list);
  return left ? keptOutWords([], left, 'Out of', true) : 'Changes tools';
};

/**
 * What a switch or its Undo does or did, in words: its items' counts (`said`, turnsWords unless the caller says more: switchSaid,
 * switchDidWords), then how many items' tools alone change, and where (retoolWords), then a sentence for each direction it turns
 * plugins whole in Claude Code ("Turns 1 plugin off in Claude Code", "1 plugin turned off in Claude Code"); '' for nothing. The one
 * answer to "does it change anything?" that the preview, the Switch button and its title, the result, History's line and its
 * Undo's all ask.
 */
export function changeWords(items: { on: unknown[]; off: unknown[]; retooled?: readonly Retool[] }, plugins: { on: number; off: number }, tense: 'will' | 'did',
  said = changes(items) ? turnsWords(items, tense) : ''): string {
  const whole = (['on', 'off'] as const).filter(way => plugins[way])
    .map(way => `${tense === 'will' ? `turns ${plural(plugins[way], 'plugin')} ${way}` : `${plural(plugins[way], 'plugin')} turned ${way}`} in Claude Code`);
  const sentences = [said, retoolWords(items.retooled ?? [], tense), ...whole].filter(Boolean);
  return sentences.map((sentence, at) => (at ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : sentence)).join('. ');
}

/**
 * What a switch's result adds for each plugin whose whole switch in Claude Code its steps turned (HistoryEvent profile
 * `wholeSteps`), in the Library's words (pluginswitch.ts itemSaid) where an item it asked for came or went with it, read from the
 * view after it (`home`): " a is on in Claude Code. Its whole plugin docs was turned on there, with its 2 other skills."; else
 * " The whole plugin docs was turned off in Claude Code."; '' for none.
 */
export function wholeSaid(entry: NonNullable<HistoryEvent['profile']>, home: PluginHome): string {
  const steps = entry.wholeSteps ?? [];
  return steps.filter(op => isWhole(op.action)).flatMap(op => {
    const on = op.action === 'plugin-on', install = home.pluginItems?.find(each => each.tool === op.tool && each.plugin === op.plugin && each.marketName === op.marketName);
    const part = install?.items.find(each => entry.plugins?.some(copy => !copy.along && copy.tool === op.tool && copy.on === on && copy.id === pluginItemId(each.kind, pluginItemKey(install, each))));
    if (!install) return [];
    return [` ${part ? itemSaid({ kind: part.kind, name: part.name, tool: op.tool, install }, on, steps) : `The whole plugin ${op.plugin} was turned ${on ? 'on' : 'off'} in Claude Code.`}`];
  }).join('');
}
