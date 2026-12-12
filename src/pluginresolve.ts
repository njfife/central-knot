// Pure resolution of a plugin item's marketplace identity, box state, and Library row eligibility from explicit HomeView
// and PluginsView snapshots. Owns snapshot listing/box lookup (listingIn, lineBoxIn), canonical provenance and sole-listing
// compatibility (resolvePluginTarget), PluginLineFact assembly (pluginLineFacts), and the Library opened-row plugin-line /
// Whole-plugin-cell decision (resolveLibraryPluginLine). Does not read or mutate renderer state (wantView lives in
// pluginstate.ts), build DOM, compute wording (pluginline.ts), or dispatch clicks.
import type { ItemRow, Tool } from './itemrow.ts';
import type { LibraryItem } from './library.ts';
import { toolSwitch } from './libraryrow.ts';
import type { LineFacts } from './pluginline.ts';
import { itemThrough, pluginKindNotLoaded, throughPluginHere, yoursIn } from './pluginrows.ts';
import { boxOf, cantInstallAgain, itemsAllIn, partOfPage, toolMark } from './pluginstatus.ts';
import type { PluginItemAt } from './pluginswitch.ts';
import { takesPlugins } from './presence.ts';
import { toItemKind } from './reload.ts';
import { pluginMarketOf, pluginOf } from './sourcelink.ts';
import type { HarnessId, HomeView, InstalledPlugin, MarketplaceView, PartKind, PluginsView } from './types.ts';
import { sameSource, sourceKey } from './values.ts';

/** Marketplace-qualified plugin identity keeping same-name plugins from different marketplaces apart in results and Undo. */
export type PluginTarget = { plugin?: string; marketName?: string; source?: string };
/** Normalized `plugin@source` (or `plugin@marketName`) key for comparing marketplace-qualified plugin identities. */
export const pluginTargetKey = (aim: { plugin: string; marketName: string; source?: string }) =>
  `${aim.plugin}@${aim.source ? sourceKey(aim.source) : aim.marketName}`;
/** A tool's resolved plugin line facts (pluginline.ts LineFacts), with the listing's source spelling and entry for dispatch. */
export type PluginLineFact = LineFacts & { source?: string; entry?: MarketplaceView };

/** Rendering decision for one tool's line in an opened Library row: full plugin line, Whole plugin cell beside switch, or ordinary line alone. */
export type LibraryPluginLine =
  | { kind: 'plugin-line'; facts: PluginLineFact; needsRead: true }
  | { kind: 'whole-native'; facts: PluginLineFact; installed?: InstalledPlugin; rejected: boolean; target?: PluginTarget; needsRead: true }
  | { kind: 'whole-items'; facts: PluginLineFact; target?: PluginTarget; needsRead: true }
  | { kind: 'ordinary'; target?: PluginTarget; needsRead: boolean };

/** Listing of `plugin` in `view`, matching normalized `source` first, then `marketName`. */
export function listingIn(view: PluginsView | undefined, plugin: string, marketName: string | undefined, source?: string): MarketplaceView | undefined {
  const lists = (entry: MarketplaceView) => entry.plugins.some(item => item.name === plugin);
  return view?.marketplaces.find(entry => !!source && sameSource(entry.source, source) && lists(entry))
    ?? view?.marketplaces.find(entry => !!marketName && entry.name === marketName && lists(entry));
}

/** One tool's box for a plugin from a PluginsView snapshot (never-read/tool-absent, unlisted, ambiguous, or toolMark/boxOf). */
export function lineBoxIn(view: PluginsView | undefined, plugin: string, marketName: string, source: string | undefined, tool: HarnessId) {
  const entry = listingIn(view, plugin, marketName, source);
  if (!view || !view.tools.includes(tool)) return { box: undefined };
  if (!entry) return { box: 'unlisted' as const };
  const named = view.marketplaces.filter(each => each.name === marketName && each.plugins.some(item => item.name === plugin));
  if ((!source || !sameSource(entry.source, source)) && named.length > 1) return { box: 'ambiguous' as const };
  const marked = toolMark(view, entry, plugin, tool, entry.switches?.[plugin]?.tools[tool]);
  const parts = entry.plugins.find(item => item.name === plugin)?.components;
  return { box: boxOf(view, entry, plugin, tool, marked), mark: marked.mark, words: marked.words, source: entry.source, entry, parts };
}

/**
 * Pure PluginLineFact builder from explicit HomeView and PluginsView snapshots.
 * `knownSource`: proven source string; `null` to suppress cross-tool borrowing; `undefined` for legacy install/borrowing lookup.
 */
export function pluginLineFacts(
  home: HomeView | undefined, view: PluginsView | undefined, kind: PartKind, plugin: string, marketName: string,
  tool: HarnessId, through?: PluginItemAt, installed?: InstalledPlugin, withYours = true, knownSource?: string | null,
): PluginLineFact {
  const borrowed = knownSource === undefined && !through && !installed
    ? home?.pluginItems?.filter(install => install.plugin === plugin && install.marketName === marketName && install.source) ?? [] : [];
  const twoSources = new Set(borrowed.map(install => pluginTargetKey({ ...install, source: install.source! }))).size > 1;
  const known = knownSource !== undefined ? knownSource ?? undefined : through?.install.source ?? installed?.source ?? borrowed[0]?.source;
  const box = lineBoxIn(view, plugin, marketName, known, tool);
  const yours = withYours && home ? yoursIn(home, plugin, marketName, tool, takesPlugins(tool) ? undefined : box.parts?.skillNames) : undefined;
  const dropped = !!box.entry && cantInstallAgain(box.entry, plugin) === 'gone', unknownHere = box.mark === 'unknown';
  const selective = !takesPlugins(tool) && typeof box.box === 'object' && box.box.ticked
    && !!box.entry?.switches?.[plugin]?.entry?.selective?.includes(tool) && !itemsAllIn(box.entry, plugin, tool);
  return {
    tool, kind, plugin, marketName, through, installed, box: twoSources ? 'ambiguous' : box.box,
    parts: box.parts, source: box.source, entry: box.entry,
    ...(yours?.length ? { yours } : {}), ...(dropped ? { dropped } : {}), ...(unknownHere ? { unknownHere } : {}), ...(selective ? { selective } : {}),
  };
}

/** A tool's native install qualified by `source` (`string` proven, `null` unproven canonical, `undefined` legacy). */
function installedFor(home: HomeView | undefined, plugin: string, marketName: string, tool: HarnessId, source: string | null | undefined, sameNamed: number): InstalledPlugin | undefined {
  const matches = (home?.pluginItems ?? []).filter(install => install.plugin === plugin && install.marketName === marketName && install.tool === tool);
  if (source) return matches.find(install => (install.source ? sameSource(install.source, source) : sameNamed <= 1));
  if (source === null) return sameNamed > 1 || matches.length !== 1 ? undefined : matches[0];
  return matches[0];
}

/**
 * Single canonical provenance and sole-listing compatibility calculation for a plugin-linked Library row.
 * Parses `fromSource.link` once; proves a source from one linked/update/going line (skipping ID proof if multiple
 * match) or else a unique record-ID match, and decides whether a sole name fallback is compatible.
 */
function canonicalProvenance(view: PluginsView | undefined, row: Pick<ItemRow, 'kind' | 'key' | 'fromSource'>, item: LibraryItem | undefined) {
  const link = row.fromSource?.link ?? '', plugin = pluginOf(link), marketName = pluginMarketOf(link);
  if (!plugin || !marketName) return undefined;
  const allNamed = (view?.marketplaces ?? []).filter(entry => entry.name === marketName);
  const listed = allNamed.filter(entry => entry.plugins.some(each => each.name === plugin));
  const itemKind = toItemKind(row.kind);
  const linksRow = (entry: MarketplaceView) => !!entry.items?.[plugin]?.lines.some(
    line => line.kind === itemKind && line.key === row.key && (line.state === 'linked' || line.state === 'update' || line.state === 'going'),
  );
  let proven: string | null = null;
  if (item) {
    const linked = listed.filter(linksRow);
    if (linked.length === 1) proven = linked[0]!.source;
    else if (linked.length === 0 && item.source) {
      const byId = listed.filter(entry => (entry.switches?.[plugin]?.recordId ?? (entry.switches?.[plugin]?.entry as { id?: string } | undefined)?.id) === item.source);
      if (byId.length === 1) proven = byId[0]!.source;
    }
  }
  const sole = listed.length === 1 ? listed[0] : undefined;
  const sw = sole?.switches?.[plugin], entryId = sw?.recordId ?? (sw?.entry as { id?: string } | undefined)?.id;
  const fallbackCompatible = !!sole && (!item || (
    allNamed.length <= 1
    && !(sole.items?.[plugin] && !linksRow(sole))
    && !(!!item.source && ((!!sw && !sw.entry) || (!!entryId && entryId !== item.source)))
  ));
  const target: PluginTarget | undefined = proven ? { plugin, marketName, source: proven }
    : fallbackCompatible ? { plugin, marketName, source: sole!.source }
    : listed.length ? undefined : { plugin, marketName };
  return { plugin, marketName, proven, sourceMode: item ? proven : undefined, sameNamed: allNamed.length, fallbackCompatible, target };
}

/** Proven or compatible marketplace-qualified plugin target for a plugin-linked row (opened source tag & ordinary result target). */
export const resolvePluginTarget = (view: PluginsView | undefined, row: Pick<ItemRow, 'kind' | 'key' | 'fromSource'>, item: LibraryItem | undefined): PluginTarget | undefined =>
  canonicalProvenance(view, row, item)?.target;

/**
 * Single decision seam for one tool's line in an opened Library row: whether to draw a full plugin line, a native or
 * items-only Whole plugin cell beside the ordinary switch, or the ordinary line alone, carrying `target` and `needsRead`.
 */
export function resolveLibraryPluginLine(home: HomeView | undefined, view: PluginsView | undefined, row: ItemRow, item: LibraryItem | undefined, tool: Tool): LibraryPluginLine {
  const through = itemThrough(home, row.kind, row, tool), kind = partOfPage[row.kind];
  if (through) return { kind: 'plugin-line', facts: pluginLineFacts(home, view, kind, through.install.plugin, through.install.marketName, tool as HarnessId, through), needsRead: true };
  const prov = canonicalProvenance(view, row, item);
  if (!prov) return { kind: 'ordinary', needsRead: false };
  const { plugin, marketName, proven, sourceMode, sameNamed, fallbackCompatible, target } = prov, atTool = tool as HarnessId;
  if (row.getsWithPlugin?.includes(tool)) {
    return { kind: 'plugin-line', facts: pluginLineFacts(home, view, kind, plugin, marketName, atTool, undefined, undefined, true, sourceMode), needsRead: true };
  }
  if (!row.copies[tool] && pluginKindNotLoaded(row.kind, row, tool)) {
    const installed = installedFor(home, plugin, marketName, atTool, sourceMode, sameNamed);
    const facts = pluginLineFacts(home, view, kind, plugin, marketName, atTool, undefined, installed, true, sourceMode);
    const resolved = !proven && item && facts.entry && !fallbackCompatible
      ? { ...facts, installed: undefined, box: 'unlisted' as const, source: undefined, entry: undefined, parts: undefined } : facts;
    return { kind: 'plugin-line', facts: resolved, needsRead: true };
  }
  const native = takesPlugins(atTool);
  let needsRead = false;
  if (!native && !row.on) {
    needsRead = true;
    const facts = pluginLineFacts(home, view, kind, plugin, marketName, atTool, undefined, undefined, true, sourceMode);
    if (typeof facts.box === 'object' && !facts.box.ticked && !facts.box.off) return { kind: 'plugin-line', facts, needsRead: true };
  }
  if (!item) return { kind: 'ordinary', target, needsRead };
  const at = !native && !throughPluginHere(row, tool) ? toolSwitch(row, item, tool) : 'none';
  if (native ? !row.aloneIn?.includes(tool) : !item.on || (at !== 'switch' && at !== 'own-copy')) {
    return { kind: 'ordinary', target, needsRead };
  }
  const installed = native ? installedFor(home, plugin, marketName, atTool, proven, sameNamed) : undefined;
  const facts = pluginLineFacts(home, view, kind, plugin, marketName, atTool, undefined, installed, true, proven);
  const rejected = !proven && !!facts.entry && !fallbackCompatible;
  if (native) return { kind: 'whole-native', facts, installed, rejected, target, needsRead: true };
  return rejected ? { kind: 'ordinary', target, needsRead: true } : { kind: 'whole-items', facts, target, needsRead: true };
}
