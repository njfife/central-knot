// What plugins installed whole bring, as rows of the Library (no DOM): one row per item of a
// plugin across every tool that has the plugin. An item the person also has as their own (the same skill, or the plugin's item
// linked to it in Pi, OpenCode and Antigravity) stays on that row, whose box says "Through a plugin" (types.ts LibraryFacts plugin); one
// that only shares a name is a row of its own here. These rows are never managed: no sync, no repo; each tool's line in the
// opened row turns the item on or off there, or installs the plugin, puts its items in or removes it (pluginline.ts), and a profile
// ticks the item by its own rows (profileplan.ts pluginLive). Which tools have such a row of his on through a plugin is decided here
// too (pluginOnIn), for the Library's rows and for what a profile switch leaves loaded.
import { aloneIn } from './library.ts';
import { DIRECTORY, loadsKind, partOfPage, samePart, versionWord } from './pluginstatus.ts';
import { lacksIt } from './pluginline.ts';
import { onNow, type PluginItemAt } from './pluginswitch.ts';
import { takesPlugins } from './presence.ts';
import { andList, byToolOrder, toolNames as names } from './words.ts';
import type { HarnessId, HomeView, InstalledPlugin, LibraryFacts, PartKind, PartRef, PluginItem, ThroughPlugin } from './types.ts';
import { kindSource } from './itemrow.ts';
import { pluginLink, pluginMarketOf, pluginOf } from './sourcelink.ts';

type Page = keyof typeof partOfPage;

/** One item of a plugin, by the plugin it comes with, and what each tool's installed copy of that plugin has of it. */
export interface PluginRow {
  /**
   * Unique beside the page's own keys. A file name never holds "/". A server name may, so pageRows
   * disambiguates a plugin key that matches a direct server. Not across kinds: a plugin's skill and MCP
   * server of one name share it, so a row is known by its kind and key (itemrow.ts rowId).
   */
  key: string;
  kind: PartKind;
  name: string;
  description: string;
  plugin: string;
  marketName: string;
  /** Each tool's copy of the item, in the tool's copy of the plugin. */
  copies: Partial<Record<HarnessId, PluginItem>>;
  /** The plugin as each tool that has it installed has it, whether or not its copy brings this item (or folded onto an own row). */
  installs: Partial<Record<HarnessId, InstalledPlugin>>;
  /** Tools whose matching copy folded onto a personal row of that name (retained standalone mixed-version rows only). */
  folded?: Partial<Record<HarnessId, string>>;
}

/**
 * A page's plugin rows (those no row of the person's own already shows), those a row of the person's own shows (`folded`,
 * by that row's key: word search reads their copies' texts), and copies that couldn't be read.
 */
export interface PageRows { rows: PluginRow[]; folded: Map<string, PluginRow[]>; unread: InstalledPlugin[] }

/** Whether this tool's copy of the plugin has this item turned off, and how: the whole plugin, or the item's own switch (a skill's, an MCP server's, an agent's). */
export function offIn(row: PluginRow, tool: HarnessId): 'plugin' | 'item' | undefined {
  const install = row.installs[tool];
  if (!install || !row.copies[tool]) return undefined;
  if (install.off) return 'plugin';
  const off = { skill: install.skillsOff, mcp: install.serversOff, agent: install.agentsOff }[row.kind];
  return off?.some(name => samePart({ kind: row.kind, name }, row)) ? 'item' : undefined;
}

/** A tool has its own copies, items its plugins give it, and skill copies it reads through a link or another folder, even when its own switch has the copy off. */
export const inTool = (fact: Pick<LibraryFacts, 'copies' | 'plugin' | 'loads'>, tool: HarnessId) =>
  fact.copies[tool] !== undefined || !!fact.plugin?.[tool] || !!fact.loads?.[tool];

/**
 * Whether a row of the person's own (of `row`'s kind) already stands for this plugin item in at least one tool or by plugin link
 * (library.ts A PLUGIN): used by Find's uninstalled catalog documents (searchdocs.ts catalogDocs). For installed plugins,
 * `pageRows` folds matching tool copies per tool and keeps any uncovered tool copy on a standalone `PluginRow`.
 */
export const onOwnRow = (fact: LibraryFacts, row: Pick<PluginRow, 'kind' | 'name' | 'plugin' | 'marketName'>) => [fact.key, fact.name].some(name => !!name && samePart(row, { kind: row.kind, name }))
  && (Object.values(fact.plugin ?? {}).some(given => given.plugin === row.plugin && given.marketplace === row.marketName)
    || fact.fromSource?.link === pluginLink(row.plugin, row.marketName));

/** A row of the person's own as its tools have it through plugins: the kind's view's (types.ts LibraryFacts) or the page's (itemrow.ts ItemRow). */
type OwnRow = { key: string; name?: string; copies: Partial<Record<string, unknown>>; plugin?: Partial<Record<string, ThroughPlugin>> };
/** The plugin a tool has a row's item through, where the tool has no copy of its own (types.ts LibraryFacts plugin). */
export const throughPluginHere = (row: Pick<OwnRow, 'copies' | 'plugin'>, tool: string): ThroughPlugin | undefined => (row.copies[tool] === undefined ? row.plugin?.[tool] : undefined);
/** The item a tool has through a plugin on a row of the person's own (throughPluginHere), with that plugin as the tool has it installed in `home`. */
export function itemThrough(home: Pick<HomeView, 'pluginItems'> | undefined, page: Page, row: OwnRow, tool: string): PluginItemAt | undefined {
  const given = throughPluginHere(row, tool);
  const install = given && home?.pluginItems?.find(entry => entry.tool === tool && entry.plugin === given.plugin && entry.marketName === given.marketplace);
  return install ? { kind: partOfPage[page], name: given.name ?? row.name ?? row.key, tool: tool as HarnessId, install } : undefined;
}
/**
 * A row's `pluginOn` (libraryrow.ts LibraryRow): the tools of its kind with no copy of their own that have its item on through an
 * installed plugin (pluginswitch.ts onNow; with no install read, the plugin's own `off`). The Library's rows ask it (matrix.ts
 * rowsOf), and so does what a profile switch leaves loaded (profileplan.ts withLoads).
 */
export const pluginOnIn = (home: Pick<HomeView, 'pluginItems' | Page> | undefined, page: Page, row: OwnRow): string[] => (home ? kindSource(home, page).tools : [])
  .filter(tool => { const given = throughPluginHere(row, tool), item = itemThrough(home, page, row, tool); return item ? onNow(item) : !!given && !given.off; });
/** Tools of its kind with no copy of their own whose readable installed plugin has this item turned off (plugin or item switch). */
export const pluginOffIn = (home: Pick<HomeView, 'pluginItems' | Page> | undefined, page: Page, row: OwnRow): string[] => (home ? kindSource(home, page).tools : [])
  .filter(tool => { const given = throughPluginHere(row, tool), item = itemThrough(home, page, row, tool); return item ? !item.install.problem && !onNow(item) : !!given && !!given.off; });
/** Tools of its kind with no copy of their own whose matching installed plugin (or plugin record) could not be read. */
export function pluginUnreadIn(home: Pick<HomeView, 'pluginItems' | 'pluginRecordsUnread' | Page> | undefined, page: Page, row: OwnRow & { fromSource?: { link: string } }): string[] {
  if (!home) return [];
  const link = row.fromSource?.link ?? '', plugin = pluginOf(link), marketName = pluginMarketOf(link);
  return kindSource(home, page).tools.filter(tool => {
    if (row.copies[tool] !== undefined) return false;
    if (itemThrough(home, page, row, tool)?.install.problem) return true;
    return !!plugin && loadsKind(tool, partOfPage[page])
      && (!!home.pluginRecordsUnread?.includes(tool) || !!home.pluginItems?.some(install => install.tool === tool && install.plugin === plugin && install.marketName === marketName && !!install.problem));
  });
}

const memo = new WeakMap<Pick<HomeView, 'pluginItems' | Page>, Partial<Record<Page, PageRows>>>();

/** A plugin row's key in the Library (`PluginRow.key`): MCP servers keep their case, skills and agents fold case. */
export const pluginRowKey = (plugin: string, marketName: string, kind: PartKind, name: string) =>
  `${plugin}@${marketName}/${kind === 'mcp' ? name : name.normalize('NFC').toLowerCase()}`;

/**
 * The page's plugin rows for a home, worked out once per read: one per item of a plugin, across the tools that have it
 * installed, left out where a row of the person's own already shows that item as there through the plugin.
 */
export function pageRows(home: Pick<HomeView, 'pluginItems' | Page>, page: Page): PageRows {
  const known = memo.get(home) ?? {};
  if (known[page]) return known[page]!;
  const kind = partOfPage[page];
  const { facts } = kindSource(home, page);
  const byKey = new Map<string, PluginRow>();
  const itemDesc = (item: PluginItem) => {
    // An MCP server reads as the page's own do (servers.ts summary): "Command · …", "HTTP · …", "SSE · …" (URL only when transport is absent).
    const mcpKind = item.transport === 'stdio' ? 'Command' : item.transport ? item.transport.toUpperCase() : /^https?:/i.test(item.runs ?? '') ? 'URL' : 'Command';
    return kind === 'mcp' ? (item.runs ? `${mcpKind} · ${item.runs}` : '') : item.description;
  };
  for (const install of home.pluginItems ?? []) for (const item of install.items.filter(entry => entry.kind === kind)) {
    const id = pluginRowKey(install.plugin, install.marketName, kind, item.name);
    const row = byKey.get(id) ?? { key: id, kind, name: item.name, description: '', plugin: install.plugin, marketName: install.marketName, copies: {}, installs: {} };
    row.copies[install.tool] = item;
    row.description ||= itemDesc(item);
    byKey.set(id, row);
  }
  // A user can name an MCP server exactly like a plugin row (including the slash). Reserve both namespaces
  // before the Library, its file marks and Connections use a key to find a target. Keep other row ids stable.
  if (kind === 'mcp') {
    const reserved = new Set([...facts.map(fact => fact.key), ...byKey.keys()]);
    for (const fact of facts) {
      const collision = byKey.get(fact.key);
      if (!collision) continue;
      do { collision.key = `Plugin:${collision.key}`; } while (reserved.has(collision.key));
      reserved.add(collision.key);
    }
  }
  // Every tool with the plugin, so a copy without this item (Codex and an agent, another version) says so in its cell.
  for (const row of byKey.values()) for (const install of home.pluginItems ?? []) if (install.plugin === row.plugin && install.marketName === row.marketName) row.installs[install.tool] = install;
  // One row per distinct installed copy: each tool's plugin copy folds onto the own row that holds it via plugin link or
  // matching fact.plugin[tool] (never personal fact.copies[tool]), and any uncovered tool copies stay on the standalone PluginRow.
  const ownsCopy = (fact: LibraryFacts, row: PluginRow, tool: HarnessId) =>
    [fact.key, fact.name].some(name => !!name && samePart(row, { kind: row.kind, name }))
    && (fact.fromSource?.link === pluginLink(row.plugin, row.marketName)
      || (fact.plugin?.[tool]?.plugin === row.plugin && fact.plugin?.[tool]?.marketplace === row.marketName));
  const folded = new Map<string, PluginRow[]>();
  const rows: PluginRow[] = [];
  for (const row of byKey.values()) {
    const kept: PluginRow['copies'] = {};
    const claimed = new Map<string, PluginRow['copies']>();
    const foldedTools: Partial<Record<HarnessId, string>> = {};
    for (const [tool, copy] of Object.entries(row.copies) as [HarnessId, PluginItem][]) {
      // A broken installed server needs its own definition and switch if a direct entry would hide it.
      const own = facts.find(fact => ownsCopy(fact, row, tool) && !(copy.launchProblem
        && (fact.copies[tool] || fact.namedIn?.includes(tool) || fact.plugin?.[tool]?.plugin !== row.plugin || fact.plugin[tool]?.marketplace !== row.marketName)));
      if (own) {
        (claimed.get(own.key) ?? claimed.set(own.key, {}).get(own.key)!)[tool] = copy;
        foldedTools[tool] = own.name || own.key;
      } else kept[tool] = copy;
    }
    for (const [key, copies] of claimed) folded.set(key, [...(folded.get(key) ?? []), { ...row, copies }]);
    const remaining = Object.values(kept);
    if (remaining.length) rows.push(claimed.size ? { ...row, copies: kept, folded: foldedTools, description: remaining.map(itemDesc).find(Boolean) ?? '' } : row);
  }
  rows.sort((first, second) => first.name.localeCompare(second.name));
  const unread = (home.pluginItems ?? []).filter(install => install.problem);
  const made = { rows, folded, unread };
  memo.set(home, { ...known, [page]: made });
  return made;
}

/** How many plugin rows the page lists; in `tool`, those it has there. */
export const pluginItemCount = (home: HomeView, page: Page, tool?: HarnessId): number => pageRows(home, page).rows.filter(row => !tool || row.copies[tool]).length;

/** The rows a page has: its own items and a plugin's. None: the page shows its empty state instead. */
export const rowCount = (home: HomeView, page: Page): number => kindSource(home, page).facts.length + pluginItemCount(home, page);

/** The tools that have this item through the plugin, in column order. */
export const pluginTools = (row: PluginRow) => (Object.keys(row.copies) as HarnessId[]).sort(byToolOrder);

/** "varo-dev 1.2.0 in Claude Code and Copilot CLI", with each version where they differ. */
export function inWhere(row: PluginRow): string {
  const tools = pluginTools(row);
  const versions = new Set(tools.map(tool => row.installs[tool]?.version));
  if (versions.size === 1) { const [version] = versions; return `${row.plugin}${version ? ` (${versionWord(version)})` : ''}, installed in ${andList(tools.map(tool => names[tool]))}`; }
  return `${row.plugin}, installed in ${andList(tools.map(tool => `${names[tool]}${row.installs[tool]?.version ? ` (${row.installs[tool]!.version})` : ''}`))}`;
}

/** A row's tag's hover text: it is inside the installed plugin. */
export const insideTitle = (row: PluginRow) => `Inside the plugin ${inWhere(row)}. It comes and goes with the plugin${listedHere(row) ? ', on the plugin’s page' : ''}`;

/** Why a tool has no copy of this item, as a sentence naming that tool (a mark's tooltip; the opened row's line says what can be done: pluginline.ts). */
function missingWhy(row: PluginRow, tool: HarnessId): string {
  const install = row.installs[tool];
  if (install) return lacksIt(install, row.kind, row.folded?.[tool]);
  return takesPlugins(tool) ? `Not installed in ${names[tool]}.` : `${names[tool]} takes no plugins.`;
}

/** One tool's cell, in words: there through the plugin (on or off), or why not. */
export function cellWords(row: PluginRow, tool: HarnessId): string {
  if (!row.copies[tool]) return missingWhy(row, tool).replace(/\.$/, '');
  const name = names[tool];
  const off = offIn(row, tool);
  const version = row.installs[tool]?.version ? ` ${row.installs[tool]!.version}` : '';
  return `${name}: in the plugin ${row.plugin}${version}${off === 'plugin' ? `; the whole plugin is turned off in ${name}` : off === 'item' ? `; turned off in ${name}` : ''}`;
}

/** Whether the plugin's marketplace is on the Plugins page (it is added in some tool that has it), so it has a page there. */
const listedHere = (row: PluginRow) => Object.values(row.installs).some(install => install?.listed);
/**
 * How a plugin whose marketplace is on no page here is handled, in one sentence (the opened row's strip says it: matrix.ts
 * pluginStrip): from the Anthropic Directory by Claude Code itself, else by each tool's own plugin commands; '' where it is listed.
 * `installedIn`: the tools that have it installed, as the strip names them (with each version where they differ). `turnsHere`: a
 * line of the opened row turns the plugin (pluginline.ts hasIt on a tool's tab), so the tool's own commands are left to update or
 * remove it.
 */
export function handledWhere(row: PluginRow, installedIn: string, turnsHere = false): string {
  if (listedHere(row)) return '';
  const tools = Object.values(row.installs).filter(install => !!install).map(install => names[install!.tool]);
  if (row.marketName === DIRECTORY) return `Installed in ${installedIn} from the Anthropic Directory. Claude Code’s own /plugin ${turnsHere ? 'updates or removes' : 'updates, turns off or removes'} it.`;
  return `Installed in ${installedIn} from the marketplace “${row.marketName}”, which isn’t added in Central Knot or in ${tools.length === 1 ? 'that tool' : 'those tools'} now, so the plugin has no page here. ${tools.length === 1 ? `${tools[0]}’s` : 'Each tool’s'} own plugin commands ${turnsHere ? 'update or remove' : 'update, turn off or remove'} it.`;
}

type PluginRowRef = { fromSource?: { link: string }; aloneIn?: readonly string[] };
/**
 * Whether a library item from a plugin (library.ts A PLUGIN) goes through the plugin in `tool`, which takes plugins, unless it is
 * placed alone there (`aloneIn`: placedAloneIn), where its own switch is its line. Kept out or not: letting it in there goes by Put
 * only <item> here, which marks it so first.
 */
const pluginHandles = (row: PluginRowRef, tool: string) =>
  !!pluginOf(row.fromSource?.link ?? '') && takesPlugins(tool as HarnessId) && !row.aloneIn?.includes(tool);

/**
 * The tools that take plugins where a library item from a plugin is placed alone (library.ts A PLUGIN, PLACED ALONE), by its
 * plugin's entry as the home's profiles view carries it (types.ts ProfilesView `plugins`): a row's `aloneIn` (matrix.ts rowsOf).
 */
export function placedAloneIn(home: Pick<HomeView, 'profiles' | Page> | undefined, page: Page, row: { key: string }): HarnessId[] {
  const source = home?.[page].library[row.key]?.source, entry = source ? home?.profiles.plugins?.find(each => each.id === source) : undefined;
  return entry ? aloneIn(entry.alone, partOfPage[page], row.key) : [];
}

/**
 * The tools a library item from a plugin (library.ts A PLUGIN) gets only by installing that plugin, or by Put only <item> here:
 * those that take plugins, load its kind (pluginstatus.ts loadsKind) and don't have it installed, but one it is placed alone in.
 * There its row's line offers both (pluginline.ts), and its mark says it gets it with the plugin (matrix.ts markOf); its switch's
 * result doesn't count it among the tools it is on in (matrix.ts canHave).
 */
export function withPluginOnly(home: Pick<HomeView, 'pluginItems' | Page> | undefined, page: Page, row: PluginRowRef): HarnessId[] {
  const link = row.fromSource?.link ?? '', plugin = pluginOf(link), marketName = pluginMarketOf(link);
  if (!home || !plugin) return [];
  return kindSource(home, page).tools.filter(tool => pluginHandles(row, tool) && loadsKind(tool, partOfPage[page])
    && !home.pluginItems?.some(install => install.tool === tool && install.plugin === plugin && install.marketName === marketName));
}

/**
 * Whether a library item from a plugin (library.ts A PLUGIN) cannot load in `tool`, which takes plugins, because `tool` does
 * not load a plugin's items of this kind (pluginstatus.ts loadsKind), unless it is placed alone there (a Codex agent, say).
 * Asked by matrix.ts canHave (never counted as on in a click's result) and pluginresolve.ts resolveLibraryPluginLine (its opened-row line
 * explains why, and offers Put only <item> here).
 */
export const pluginKindNotLoaded = (page: Page, row: PluginRowRef, tool: string): boolean =>
  pluginHandles(row, tool) && !loadsKind(tool as HarnessId, partOfPage[page]);

/**
 * The names of a plugin's items a tool has of his own (any copy there but Central Knot's current copy of an item from the plugin),
 * which an install or a placement leaves his (library.ts TAKE). Its names: its items as any tool has it installed, any skill names
 * offered by its current marketplace catalog (`offeredSkills`), and its items in the library. A line's sentence names them before its act (pluginline.ts yoursStay).
 */
export function yoursIn(home: HomeView, plugin: string, marketName: string, tool: HarnessId, offeredSkills?: readonly string[]): PartRef[] {
  const link = pluginLink(plugin, marketName);
  const installed = (home.pluginItems ?? []).filter(install => install.plugin === plugin && install.marketName === marketName).flatMap(install => install.items);
  return (['skills', 'mcp', 'agents'] as const).flatMap(page => (home[page].tools.includes(tool) ? home[page].items : []).flatMap(fact => {
    const copy = fact.copies[tool], linked = fact.fromSource?.link === link, part = { kind: partOfPage[page], name: fact.name };
    const offered = page === 'skills' && !!offeredSkills?.some(name => samePart({ kind: 'skill', name }, part));
    return copy && (linked ? copy.hash !== home[page].library[fact.key]?.hash : offered || installed.some(item => samePart(item, part))) ? [part] : [];
  }));
}
