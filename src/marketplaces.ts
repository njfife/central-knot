// Marketplaces in the main process: the list added here, each catalog as last read, what each tool has installed, and the
// requests the Plugins page makes. Kept apart from the other features: createMarketplaces holds the logic as plain
// functions (tested), and registerMarketplaces wires them to IPC with a few host functions from main.ts.
import { randomUUID } from 'node:crypto';
import { access, readFile, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { inside, installedContents, marketplacePage, pluginDetail, pluginFiles, projectOfferedItems, readmeIn, sourceLabel, type PluginFiles, type ReadAs } from './catalogdetail.ts';
import { cannotHold } from './mcp.ts';
import { readShape, rootOf } from './skillfiles.ts';
import { isDisabled, readSwitchFile } from './skillswitch.ts';
import { skillCannotLoad } from './skills.ts';
import { searchPath } from './platform.ts';
import { installedPartKey, installedStoppedParts, sameTakeApartConfirm, takeApartConfirm, takeApartSiblings } from './pluginline.ts';
import { itemOffNow } from './pluginswitch.ts';
import { failedFor, notUndone, reverse, runPlan, succeeded, type PlanApi, type PluginDone, type PluginOp } from './pluginplan.ts';
import { clickGoes, clickHeld, clickRuns, entryOf, firstEntry, firstRecord, isAlone, isKeptOut, isSelective, newEntry, owedTo, readPluginRecord, savePluginRecord, scopedEntry, withAlone, withEntry, withoutAloneTool, withoutKeptOut, withoutSelective, withSelective, type Holding, type Owed, type PluginEntry, type PluginRecord, type PluginSwitch, type WaitedBefore } from './pluginrecord.ts';
import { findBinary, probeVersion } from './discovery.ts';
import * as engine from './plugins.ts';
import { suggestedMarketplaces, type SuggestedMarketplace } from './suggested.ts';
import { cleanupFreshItems, hasPersonalCopy, hasStandaloneCopy, holdsItem, itemTools, itemsBack, itemsView, lookAtKinds, noteUndoHistory, parseItems, placedBack, readPlugin, readUndoHistory, removeBatchAlone, runBatchAlone, runItems, settleAlone, verifyFreshBeforeUndo, withItemsOf, type FreshCandidate, type FreshItem, type ItemFiles, type ItemsAsk, type ItemState, type KindLooks } from './pluginlibrary.ts';
import { unseenIn } from './librarypass.ts';
import { recordedIds } from './sourcestore.ts';
import { holds, pluginTools, takesPlugins, type PluginTool } from './presence.ts';
import { waysFrom } from './reload.ts';
import { aloneId, aloneTools, itemKey, wantedIn, type ItemKind } from './library.ts';
import type { ActionReport, BundledView, Catalog, ListedReport, DesktopApp, CatalogPlugin, HarnessId, InstallState, InstalledCopy, InstalledPlugin, MarketplaceView, PartKind, PartRef, PluginActionResult, PluginChange, PluginDetail, PluginScope, PluginTurn, PluginTurnResult, PluginView, PluginsView, Snapshot, SyncNotice, TakeApartConfirm, YourName } from './types.ts';
import { harnessIds } from './harnesses.ts';
import { errorCode, liftFirst, sha256, syncGate, writeDurably, type ShareContext } from './share.ts';
import type { Pending } from './pluginupdates.ts';
import type { Listed } from './plugintext.ts';
import { readRecord as readPartsRecord, type PartsRecord, type PluginNow } from './partsmigrate.ts';
import { MARKET_UNREAD, NO_LONGER_OFFERED, SKILL_SWITCH_TESTED_FROM, blocked, cantInstallAgain, copyDiffers, partWords, firstReadWaits, heldReason, inUseIn, installId, keptOff, keptReason, marketTitle, notCarried, recordUnread, reviewOf, stateOf, toolNow, unavailable, uninstallFacts, uninstallsWhole, updateItemTools, updateTools, validPartTarget, versionToCompare, waitsToMove } from './pluginstatus.ts';
import { readLink } from './sourcelink.ts';
import { everySlot, isFolder, isHttps, onlyAllowed, record, shortBuild } from './values.ts';
import { leftOutSentence, pageNames, toPluginsLabel, toolName } from './words.ts';

/** What runs a tool's plugin commands when it is a desktop app's own copy: "Claude desktop’s Code tab 2.1.321". */
export const viaLabel = (app: DesktopApp, answered = app.carriedVersion) => `${app.name}’s ${app.carries}${answered ? ` ${shortBuild(answered)}` : ''}`;

/** What the marketplace feature needs from the app around it. */
export interface MarketplaceHost {
  /** The home on screen, or undefined before one is open. `actual`: it is this computer's own home, not a folder opened as one; `ready`: a snapshot of this home is in hand. */
  home(): { home: string; overrides?: Partial<Record<HarnessId, string>>; actual?: boolean; ready?: boolean } | undefined;
  /**
   * The tools Central Knot manages in this home (presence.ts managedTools), in the order the page shows them, and the snapshots
   * they were found in: one read (or the read a Refresh or home switch just made, named by `readId`), so the columns and what
   * each tool's install says always agree. `local`: reuse the open home's latest snapshot without starting a fresh discovery read.
   */
  read(readId?: number, local?: boolean): Promise<{ tools: HarnessId[]; snapshots: Snapshot[] }>;
  /** The tools whose Manage switch is off here (share.ts SyncRecord leftOut): no plugin action writes in them, whatever a request names. */
  leftOut?(): Promise<HarnessId[]>;
  /** Whether writing is allowed in this home, and why not. */
  writeAccess(): Promise<{ allowed: boolean; reason?: string }>;
  /** Central Knot's own data folder: the added list here, Git copies under plugins/. */
  dataDir: string;
  pickFolder(): Promise<string | undefined>;
  openExternal(url: string): Promise<void>;
  /**
   * The skills, MCP and agents engines' context for the home on screen, for a plugin's items in Pi, OpenCode and Antigravity (pluginlibrary.ts)
   * and the record of parts from before the library (partsmigrate.ts). Without it, Pi, OpenCode and Antigravity are no columns.
   */
  share?(): ShareContext;
  /** A manual plugin change, in the same serialized turn. Automatic runs report through pluginupdates.ts. */
  updated?(home: string, run: string, done: PluginDone[], stopped: string | undefined, target: { source: string; plugin: string; change?: PluginChange }): Promise<void>;
  /** Why the move of parts from before the library waits, as the last pass gave it (main.ts pass); none when it doesn't. */
  partsWait?(): string | undefined;
  /** A plugin was installed, updated or uninstalled successfully in these tools. An empty list only
   * invalidates a comparison after a placement change, never clears a prior failure. */
  changed?(source: string, plugin: string, tools: HarnessId[]): void;
  /** The app's log, for what a tool's plugin command left running (plugins.ts PluginContext log). */
  log?(line: string): void;
  /** A bundled build's own marketplace (bundle.ts): the folder it is unpacked in, and how the page shows it. Always listed, first. */
  bundled?(): { source: string; view: BundledView } | undefined;
  /** What a run on a plugin's items told the Library (pluginlibrary.ts runItems), to show there once, as a pass's notices are. */
  notices?(kind: ItemKind, notices: SyncNotice[]): void;
  /** The installs the version before waited to make in a tool new here, in the open home (pluginupdates.ts waitedBefore): read once, by the plugins record's first read. */
  waitedBefore?(): Promise<WaitedBefore[]>;
  /** Every marketplace was listed again (a view of them all; `fresh`: each Git catalog was fetched first), for the plugin text (plugintext.ts listed). */
  listed?(listing: Listed, fresh: boolean): void;
}
/** The engine calls that touch Git or a tool, replaceable in tests. */
export interface MarketplaceEngine {
  findClis(): Promise<Routes>;
  checkAccess: typeof engine.checkAccess;
  addMarketplace: typeof engine.addMarketplace;
  readCatalog: typeof engine.readCatalog;
  readRemotePlugin: typeof engine.readRemotePlugin;
  install: typeof engine.install;
  uninstall: typeof engine.uninstall;
  update: typeof engine.update;
  setSkill: typeof engine.setSkill;
  setPart: typeof engine.setPart;
  setWhole: typeof engine.setWhole;
}

/** How the plugins record was read for one view (marketplaces recordFor). */
interface RecordRead { record?: PluginRecord; problem?: string; unknown: HarnessId[]; partsKnown: boolean }

/** The binary each tool's plugin commands run with, and for those that are a desktop app's own copy, which app carries it. */
export interface Routes { binaries: Partial<Record<HarnessId, string>>; apps: Partial<Record<HarnessId, DesktopApp>> }

/**
 * Each tool's plugin route: its own CLI, from the same candidate list version probes use; with no CLI, the copy of the tool
 * its desktop app carries (Claude desktop's Code tab, the GitHub Copilot app's runtime, ChatGPT desktop's Codex), which runs
 * the same commands (PLG-04, proved in V-01). That copy never counts as a CLI install (CD §3). Searched in this computer's
 * own home, not the home on screen: a Practice copy or backup has no tools of its own, and the ones found here are pointed
 * at the home on screen when they run.
 */
async function findClis(): Promise<Routes> {
  const routes: Routes = { binaries: {}, apps: {} };
  const path = await searchPath();
  for (const tool of pluginTools) {
    const found = await findBinary(tool, homedir(), path);
    if (!found) continue;
    routes.binaries[tool] = found.binary;
    if (found.app) routes.apps[tool] = found.app;
  }
  return routes;
}
const realEngine: MarketplaceEngine = { findClis, checkAccess: engine.checkAccess, addMarketplace: engine.addMarketplace, readCatalog: engine.readCatalog, readRemotePlugin: engine.readRemotePlugin, install: engine.install, uninstall: engine.uninstall, update: engine.update, setSkill: engine.setSkill, setPart: engine.setPart, setWhole: engine.setWhole };

/** Tools named by the page: only those that install plugins. */
const toolIds = (value: unknown): PluginTool[] => onlyAllowed(value, pluginTools);
/** Reports go to the page without each run's file bytes (kept only for the record here); the page never reads them. */
const withoutFileBytes = (reports: ActionReport[]): ActionReport[] => reports.map(report => ({ ...report, runs: report.runs.map(run => ({ ...run, changed: run.changed.map(change => ({ path: change.path, before: null, after: null })) })) }));
/** How long a Git source that couldn't be fetched (with no copy to show) waits before it is tried again on its own. */
const RETRY_MS = 60_000;
export { NO_LONGER_OFFERED };
/** A plugin's contents with nothing in them, for a plugin whose files couldn't be read (its `problem` says why). */
const empty: PluginDetail = { skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: false };

/** A plugin's copy on disk inside a known marketplace, returned by `pluginCopy` without fetching. */
export type PluginCopy = { folder: string; root: string; entry: Record<string, unknown>; atMarketplaceRoot: boolean; codexOnly?: boolean };
export function createMarketplaces(host: MarketplaceHost, use: MarketplaceEngine = realEngine, offers: SuggestedMarketplace[] = suggestedMarketplaces) {
  const listPath = join(host.dataDir, 'marketplaces.json');
  /** How the page shows this marketplace when it is the one this build carries; undefined for any other. */
  const carriedAs = (source: string) => { const carried = host.bundled?.(); return carried && engine.sameSource(carried.source, source) ? carried.view : undefined; };
  /** Central Knot's own list of added marketplaces: none where there is no file; undefined where there is one that can't be read. */
  const readOwnList = async (): Promise<string[] | undefined> => {
    try { const list = JSON.parse(await readFile(listPath, 'utf8')); return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : undefined; }
    catch (error) { return errorCode(error) === 'ENOENT' ? [] : undefined; }
  };
  const added = async () => (await readOwnList()) ?? [];
  const saveAdded = (list: string[]) => writeDurably(listPath, `${JSON.stringify(list, null, 2)}\n`);
  // Suggested marketplaces the person said no to (suggested.ts): never offered again on this computer.
  const declinedPath = join(host.dataDir, 'marketplaces-declined.json');
  const declined = async (): Promise<string[]> => {
    try { const list = JSON.parse(await readFile(declinedPath, 'utf8')); return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []; } catch { return []; }
  };
  /** Each CLI's version (`--version`, kept by discovery.ts probeVersion while the binary is the same file), for a plugin skill switch's tested range. */
  const cliVersion = async (binary: string | undefined) => (binary ? (await probeVersion(binary)).version : undefined);
  /** A tool's build: its CLI's, else the one discovery read for this home (ChatGPT desktop's own Codex, which isn't a CLI here). */
  const buildOf = async (ctx: engine.PluginContext, tool: HarnessId, snapshots: Snapshot[]) => (await cliVersion(ctx.binaries[tool])) ?? snapshots.find(snapshot => snapshot.harness === tool)?.probe.version;
  /** A context for one request. `clis`: look for the tools' CLIs; `ways`: read how each tool was found for reload advice. */
  const context = async ({ clis = false, ways = false } = {}): Promise<engine.PluginContext> => {
    const open = host.home();
    if (!open) throw new Error('No home is open.');
    const routes = clis ? await use.findClis() : { binaries: {}, apps: {} };
    return { home: open.home, actual: open.actual, dataDir: join(host.dataDir, 'plugins'), binaries: routes.binaries, apps: routes.apps,
      ...(ways ? { ways: waysFrom((await host.read()).snapshots) } : {}), overrides: open.overrides, log: host.log };
  };

  /**
   * Each Git catalog as known this session: its catalog, why the last fetch failed, and whether it shows an older copy.
   * `at` is when a fetch failed with no copy to show, so an unreachable source is tried again only after RETRY_MS (or on
   * Refresh), not on every redraw of the page.
   */
  const fetched = new Map<string, { catalog?: Catalog; stale?: boolean; problem?: string; at?: number }>();
  /** Drops failed Git catalog entries (those with no catalog to show) so the next read tries them again without waiting RETRY_MS. */
  function forgetFailed(): void {
    for (const [source, entry] of fetched) if (!entry.catalog) fetched.delete(source);
  }
  /** A catalog read again is the moment its plugins kept in other repositories are let go, so they are read again too. */
  const dropRemoteCopies = (ctx: engine.PluginContext, catalog: Catalog) => Promise.all(catalog.plugins.map(item => (item.remote ? rm(engine.remoteCopyFolder(ctx, item.remote), { recursive: true, force: true }) : undefined)));
  /**
   * A marketplace's catalog. A folder is read from disk every time (`counts: false` skips reading every plugin's files
   * for the row counts, when only one plugin is needed). A Git marketplace is never fetched on its own: its copy on disk
   * (from this or an earlier session) is used until `fresh` (Refresh, Refresh all), and the network is used only then or
   * while there is no copy yet. A failed fetch keeps showing the copy, marked stale.
   */
  async function catalogFor(ctx: engine.PluginContext, source: string, { fresh = false, counts = true, local = false } = {}): Promise<{ catalog?: Catalog; stale?: boolean; problem?: string }> {
    if (isFolder(source)) {
      const catalog = await engine.parseCatalog(source, source, 'folder', { counts });
      if (fresh && !catalog.problem) await dropRemoteCopies(ctx, catalog);
      return { catalog, problem: catalog.problem };
    }
    const known = fetched.get(source);
    if (known && !fresh && (known.catalog || Date.now() - (known.at ?? 0) < RETRY_MS)) return known;
    const onDisk = fresh ? undefined : await engine.cachedCatalog(ctx, source, { counts });
    // `local`: only the copy on disk; with none, nothing (the Refresh rules decide when a Git marketplace is fetched).
    if (!onDisk && local) return {};
    const result = onDisk ? { catalog: onDisk } : await fetchFresh(ctx, source, fresh);
    if (counts || !onDisk) fetched.set(source, result.catalog ? result : { ...result, at: Date.now() });
    return result;
  }
  /** Fetches a Git marketplace; on failure, the copy on disk (if any) is kept and marked stale. */
  async function fetchFresh(ctx: engine.PluginContext, source: string, dropCopies: boolean): Promise<{ catalog?: Catalog; stale?: boolean; problem?: string }> {
    const read = await use.readCatalog(ctx, source);
    if (!read.problem) {
      if (dropCopies) await dropRemoteCopies(ctx, read);
      return { catalog: read };
    }
    const older = await engine.cachedCatalog(ctx, source);
    return { catalog: older, problem: read.problem, stale: !!older };
  }

  // A native install records plugin@marketplace. Without a registered source, that id does not
  // distinguish two listings under the same name. Never pick one based on the order of the list.
  async function competingSource(ctx: engine.PluginContext, tool: PluginTool, source: string, marketName: string, plugin: string) {
    if ((await engine.registeredMarketplaces(ctx, tool)).some(each => each.name === marketName && each.source)) return false;
    const { known } = await listedSources(ctx, columns((await host.read(undefined, true)).tools));
    for (const other of known) {
      if (engine.sameSource(other.source, source)) continue;
      const { catalog } = await catalogFor(ctx, other.source, { local: true, counts: false });
      if (catalog?.name === marketName && catalog.plugins.some(each => each.name === plugin)) return true;
    }
    return false;
  }

  const ambiguousSource = (tool: HarnessId) => 'Source ambiguous in ' + toolName(tool) + '. More than one marketplace lists this plugin under the same name.';

  /** The tools' states for the given plugins of one marketplace. A tool holding another marketplace under this name is left alone. */
  async function statesFor(ctx: engine.PluginContext, tools: PluginTool[], catalog: Catalog, source: string, plugins = catalog.plugins): Promise<MarketplaceView['states']> {
    const held = new Map<HarnessId, InstallState>();
    for (const tool of tools) {
      const other = await engine.heldBy(ctx, tool, catalog.name, source);
      if (other) held.set(tool, { state: 'held', reason: heldReason(tool, catalog.name, other) });
    }
    // Each tool's own switch for a whole plugin, read once: one turned off there is still installed, marked off.
    const offIn = new Map(await Promise.all(tools.map(async tool => [tool, new Set((await engine.installedOnce(ctx, tool).catch(() => [])).filter(found => found.off).map(found => `${found.plugin}@${found.marketplace}`))] as const)));
    const states: MarketplaceView['states'] = {};
    for (const plugin of plugins) {
      const pairs = await Promise.all(tools.map(async tool => {
        const read = held.get(tool) ?? await engine.installState(ctx, tool, catalog.name, plugin.name, plugin.entry);
        // Claude Code may have this same plugin from the Anthropic Directory instead; check its Off flag by its real install id.
        const found = read.state === 'not-installed' && tool === 'claude-cli' ? (await engine.fromDirectory(ctx, catalog, plugin)) ?? read : read;
        const id = found.state === 'installed' && found.directory ? found.directory : installId(plugin.name, catalog.name);
        return [tool, found.state === 'installed' && offIn.get(tool)?.has(id) ? { ...found, off: true } : found] as const;
      }));
      states[plugin.name] = Object.fromEntries(pairs);
    }
    return states;
  }

  /**
   * Where a plugin's files are: its folder in the marketplace, or a copy of the repository it lives in (read now if
   * needed), with the entry listing its components (for a plugin elsewhere, without the `source` naming that repository).
   */
  async function locate(ctx: engine.PluginContext, root: string, item: CatalogPlugin, local = false): Promise<{ folder: string; entry: Record<string, unknown>; root: string } | { problem: string; nowhere?: true }> {
    if (item.folder) return { folder: item.folder, entry: item.entry ?? {}, root };
    if (!item.remote) return { problem: 'Its files can’t be read.', nowhere: true };
    const copy = local ? { root: engine.remoteCopyFolder(ctx, item.remote), folder: resolve(engine.remoteCopyFolder(ctx, item.remote), item.remote.path || '.') }
      : await use.readRemotePlugin(ctx, item.remote);
    if ('problem' in copy) return { problem: `Its files couldn’t be read from ${item.from?.label ?? item.remote.url}: ${copy.problem}` };
    if (local && !(await inside(copy.root, copy.folder))) return { problem: 'Its files can’t be read.' };
    // The entry may list its components; its `source` names the repository, not a path in it.
    const { source: _where, ...listed } = item.entry ?? {};
    return { folder: copy.folder, entry: listed, root: copy.root };
  }

  /** A plugin's skill folders, agent files and MCP servers, for its items (pluginlibrary.ts) and the move of its parts (beforeParts). */
  async function filesOf(ctx: engine.PluginContext, catalog: Catalog, plugin: string, local = false): Promise<{ files?: PluginFiles; problem?: string }> {
    const item = catalog.plugins.find(entry => entry.name === plugin);
    if (!item || !catalog.root) return { problem: 'It is no longer in the marketplace as last read. Refresh the marketplace.' };
    const where = await locate(ctx, catalog.root, item, local);
    if ('problem' in where) return where;
    const readAs: ReadAs = catalog.codexOnly ? { mcpCodexOnly: true } : {};
    return { files: await pluginFiles(where.folder, where.entry, where.root, readAs) };
  }

  /** A plugin's files from its marketplace's copy as last read, for its items (pluginlibrary.ts), with when that copy was read. */
  async function itemFiles(ctx: engine.PluginContext, source: string, plugin: string, local = false): Promise<ItemFiles> {
    const { catalog } = await catalogFor(ctx, source, { counts: false, local });
    const read = catalog?.root ? await filesOf(ctx, catalog, plugin, local).catch(() => ({ problem: 'Its files can’t be read.' })) : { problem: MARKET_UNREAD };
    return { ...read, commitAt: catalog?.fetchedAt ?? '' };
  }

  /**
   * Each tool's installed copy of one plugin, read from the folder that tool keeps it in, as that tool reads it (see
   * pluginContents): Claude Code and Copilot CLI by the copy's own plugin.json with the marketplace entry's part lists
   * added (paths a copy of another release doesn't have are simply not found; for Copilot CLI a listed skills folder
   * replaces skills/); Codex by the one manifest it picks, its .codex-plugin one when the copy has it, without the entry. A
   * copy's commands, agents and instruction files are listed as it holds them; "In each tool" says what each tool does with
   * its commands and agents (no tool reads its instruction files). The detail request names just a source and a plugin, so
   * the tools and their install states are read here again.
   */
  async function installedCopies(ctx: engine.PluginContext, catalog: Catalog, source: string, item: CatalogPlugin, only?: PluginTool): Promise<Partial<Record<HarnessId, InstalledCopy>>> {
    // Looking at files must not announce a new tool and schedule its installs (main.ts toolsChangedHere).
    const tools = only ? [only] : toolIds((await host.read(undefined, true)).tools);
    const states = (await statesFor(ctx, tools, catalog, source, [item]))[item.name] ?? {};
    const copies = await Promise.all(Object.entries(states).map(async ([tool, state]) => {
      if (state?.state !== 'installed') return undefined;
      const { skills, commands, agents, instructions, hooks, hooksUnread, mcpServers, lspServers, outputStyles, unread } = await installedContents(tool as HarnessId, state.path, item.entry, !!item.isMarketplaceRoot);
      return [tool, { skills, commands, agents, instructions, hooks, ...(hooksUnread?.length ? { hooksUnread } : {}), mcpServers, lspServers, ...(outputStyles?.length ? { outputStyles } : {}), version: state.version, ...(unread ? { unread } : {}), ...(state.ownSettings ? { ownSettings: state.ownSettings } : {}) }] as const;
    }));
    return Object.fromEntries(copies.filter(copy => !!copy));
  }

  /**
   * The plugins some tool still has installed from this marketplace that its catalog no longer lists, by name. A tool
   * counts only when the marketplace it has under this name is this one (the same source), and only its own record of an
   * install does: nothing is inferred from a catalog that couldn't be read (the caller has one that was).
   */
  async function droppedPlugins(ctx: engine.PluginContext, tools: PluginTool[], catalog: Catalog, source: string): Promise<string[]> {
    const names = new Set<string>();
    for (const tool of tools) {
      const registered = (await engine.registeredMarketplaces(ctx, tool)).find(entry => entry.name === catalog.name);
      if (!registered || !engine.sameSource(registered.source, source)) continue;
      for (const found of await engine.installedOnce(ctx, tool)) if (found.marketplace === catalog.name && found.state.state !== 'not-installed' && !catalog.plugins.some(plugin => plugin.name === found.plugin)) names.add(found.plugin);
    }
    return [...names].sort();
  }

  /**
   * One marketplace on the page. A catalog that can't be read becomes a problem on its entry, never a broken page.
   * `recorded`: the plugins record's entries.
   */
  async function entryView(ctx: engine.PluginContext, tools: HarnessId[], source: string, origins: MarketplaceView['origins'], fresh: boolean, recorded: PluginEntry[], local = false): Promise<MarketplaceView> {
    const bundled = carriedAs(source);
    const base: MarketplaceView = { source, origins, name: '', kind: isFolder(source) ? 'folder' : 'git', plugins: [], states: {}, page: marketplacePage(source), sourceLabel: bundled ? `Comes with ${bundled.app}` : sourceLabel(source), ...(bundled ? { bundled } : {}) };
    try {
      const { catalog: read, stale, problem } = await catalogFor(ctx, source, { fresh, local });
      // A catalog that couldn't be read (no name) lists nothing but the plugins the home records from it (unreadEntry).
      const catalog = read?.name ? read : undefined;
      // The raw entry and remote address stay here; the page gets what it shows.
      const shown: PluginView[] = (catalog?.plugins ?? []).map(({ entry: _entry, remote: _remote, ...plugin }) => plugin);
      if (!catalog) return { ...base, ...await unreadEntry(ctx, tools, source, recorded.filter(entry => engine.sameSource(entry.source, source)), shown), name: recorded.find(entry => engine.sameSource(entry.source, source))?.marketName ?? '', problem: problem ?? read?.problem };
      // A plugin the catalog dropped stays listed while a tool still has it installed: kept as it is, marked, until it is uninstalled (PLG-08).
      const dropped = await droppedPlugins(ctx, tools.filter(takesPlugins), catalog, source);
      for (const name of dropped) {
        const listed = shown.find(plugin => plugin.name === name);
        if (listed) listed.description = NO_LONGER_OFFERED;
        else shown.push({ name, description: NO_LONGER_OFFERED, gone: true });
      }
      const states = await statesFor(ctx, tools.filter(takesPlugins), catalog, source, [...catalog.plugins, ...dropped.map(name => ({ name, description: '' }))]);
      if (base.bundled) base.bundled = { ...base.bundled, addedTo: (await readAdded(catalog.name))[ctx.home] ?? [] };
      const refused = local ? {} : Object.fromEntries((await Promise.all(tools.filter(takesPlugins).map(async tool => [tool, await engine.refusedBy(ctx, tool, source)] as const))).filter(([, said]) => said));
      return { ...base, name: catalog.name, fetchedAt: catalog.fetchedAt, problem, stale, owner: catalog.owner, description: catalog.description, copilotRefuses: catalog.copilotRefuses, codexOnly: catalog.codexOnly, plugins: shown, states, ...(Object.keys(refused).length ? { refusedBy: refused } : {}) };
    } catch { return { ...base, problem: 'It could not be read.' }; }
  }

  /**
   * A marketplace whose catalog can't be read, for the plugins the home records from it: each stays listed, with what each
   * tool's own record says it has, read by the name the record keeps, so a catalog that can't be read never reads as "not
   * installed" (its switch can still turn it off; nothing can go in until the catalog reads).
   */
  async function unreadEntry(ctx: engine.PluginContext, tools: HarnessId[], source: string, recorded: PluginEntry[], shown: PluginView[]): Promise<Pick<MarketplaceView, 'plugins' | 'states'>> {
    const plugins = [...shown];
    for (const entry of recorded) if (!plugins.some(plugin => plugin.name === entry.plugin)) plugins.push({ name: entry.plugin, description: 'Its marketplace can’t be read now. It stays as it is in the tools that have it.', gone: true });
    const states: MarketplaceView['states'] = {};
    for (const marketName of new Set(recorded.map(entry => entry.marketName))) {
      const mine = plugins.filter(plugin => recorded.some(entry => entry.plugin === plugin.name && entry.marketName === marketName));
      Object.assign(states, await statesFor(ctx, tools.filter(takesPlugins), { name: marketName, source, kind: isFolder(source) ? 'folder' : 'git', fetchedAt: '', plugins: [] }, source, mine));
    }
    return { plugins, states };
  }

  /**
   * The home's plugins record (pluginrecord.ts), made by its first read when there is none and saved where writing is allowed.
   * `unknown`: the tools whose own record of their plugins can't be read now, and `partsKnown`, whether the record of parts from
   * before the library (`parts`, partsmigrate.ts readRecord) can be. While one can't, a home with no record yet gets none
   * (`problem` says why), so nothing is decided from a read that isn't whole.
   */
  async function recordFor(ctx: engine.PluginContext, tools: HarnessId[], writable: boolean, parts: PartsRecord): Promise<RecordRead> {
    const unknown = (await Promise.all(tools.filter(takesPlugins).map(async tool => ((await engine.recordReadable(ctx, tool)) ? [] : [tool])))).flat();
    const partsKnown = parts !== 'unreadable';
    const read = await readPluginRecord(ctx.home);
    if (read.problem || read.record) return { ...read, unknown, partsKnown };
    if (unknown.length || !partsKnown) return { problem: firstReadWaits(unknown, partsKnown), unknown, partsKnown };
    const record = firstRecord(tools, await holdingsIn(ctx, tools, parts), await host.waitedBefore?.() ?? []);
    // It names every tool this build knows: on a home an earlier build wrote, saved only once its sync record is lifted.
    const share = host.share?.();
    if (writable && !(share && await liftFirst(share))) await savePluginRecord(ctx.home, record);
    return { record, unknown, partsKnown };
  }

  /**
   * Before a pass while plugin-parts.json is there (main.ts pass; partsmigrate.ts waits for plugins.json): the record's first read
   * (recordFor), and how the migration reads a plugin, from its marketplace's copy on disk only (no fetch). None after.
   */
  async function beforeParts(): Promise<PluginNow | undefined> {
    const share = host.share?.(), parts = share ? await readPartsRecord(share.home) : 'absent';
    if (parts === 'absent') return undefined;
    const ctx = await context();
    await recordFor(ctx, columns((await host.read()).tools), (await host.writeAccess()).allowed && !(await waitsForResume()), parts);
    return async entry => {
      const { catalog } = await catalogFor(ctx, entry.source, { counts: false, local: true });
      const listed = catalog?.root ? catalog.plugins.find(each => each.name === entry.plugin) : undefined;
      const { files } = listed?.folder ? await filesOf(ctx, catalog!, entry.plugin) : {};
      const commitAt = catalog?.fetchedAt ?? '';
      return files && { reads: await readPlugin(files, entry, commitAt, new Set(), []), commitAt };
    };
  }

  /**
   * The plugins the managed tools hold now, for the first read: installed whole from a marketplace the tool's record names, and
   * parts on record (`parts`), in a managed tool or in Pi or OpenCode left out (the move decides those as the record knew them:
   * partsmigrate.ts).
   */
  async function holdingsIn(ctx: engine.PluginContext, tools: HarnessId[], parts: PartsRecord): Promise<Holding[]> {
    const holdings: Holding[] = [];
    for (const tool of tools.filter(takesPlugins)) {
      const registered = await engine.registeredMarketplaces(ctx, tool);
      for (const found of await engine.installedPlugins(ctx, tool)) {
        const source = registered.find(entry => entry.name === found.marketplace)?.source;
        if (source && found.state.state !== 'not-installed') holdings.push({ tool, source, marketName: found.marketplace, plugin: found.plugin });
      }
    }
    const counted = (tool: HarnessId) => tools.includes(tool) || !takesPlugins(tool);
    if (typeof parts === 'object') for (const { install: { tool, source, marketName, plugin } } of parts) if (counted(tool)) holdings.push({ tool, source, marketName, plugin });
    return holdings;
  }

  /** One listed plugin's switch: its entry in `record`, and the table's answer for each tool of the view (pluginrecord.ts owedTo). */
  function switchOf(view: PluginsView, entry: MarketplaceView, plugin: PluginView, known: RecordRead, record = known.record): PluginSwitch {
    const recorded = entryOf(record, entry.source, plugin.name);
    // Off by its own switch in some tool, but for a copy the record keeps off (pluginstatus.ts keptOff), which holds back no tool new here.
    const offSomewhere = view.tools.some(tool => { const state = entry.states[plugin.name]?.[tool]; return state?.state === 'installed' && !!state.off && !keptOff(recorded, tool, true); });
    const owed = (tool: HarnessId): Owed => owedTo(recorded, tool, toolNow(view, entry, plugin.name, tool, plugin.components, known.unknown.includes(tool) || !known.partsKnown), record?.tools ?? [], offSomewhere);
    return { ...(recorded ? { recordId: recorded.id, entry: { on: recorded.on, except: recorded.except, ...(recorded.fixed ? { fixed: true as const } : {}), ...(recorded.alone ? { alone: recorded.alone } : {}), ...(recorded.selective ? { selective: recorded.selective } : {}) } } : {}), tools: Object.fromEntries(view.tools.map(tool => [tool, owed(tool)])) };
  }

  /**
   * Each listed plugin with items (pluginlibrary.ts withItemsOf), read from its marketplace's copy as the table reads it
   * (itemsView): its page's "Its items", and what Pi, OpenCode and Antigravity have of it (pluginstatus.ts toolNow). A plugin that is On with
   * nothing linked is read too, and listed only where none of it can be on in a tool it is wanted in (itemsView `notIn`) or a
   * name it has is his (`yours`), so its page says why. A plugin whose parts wait to be moved (pluginstatus.ts waitsToMove) is not read: it has no Its items, so
   * Update and Update all bring it nothing. The home is looked at once for them all (pluginlibrary.ts lookAtKinds), when the first is read.
   * `put`: Put only's plugin, read as its check read it (look `put`).
   */
  async function withItems(ctx: engine.PluginContext, share: ShareContext, tools: HarnessId[], marketplaces: MarketplaceView[], entries: PluginEntry[], put?: { plugin: string; files: ItemFiles }, local = false) {
    const read = await withItemsOf(share, entries), recorded = (await recordedIds(share.home)).ids;
    const asked = [...read, ...entries.filter(entry => entry.on && !read.includes(entry) && itemTools(tools).some(tool => !entry.except.includes(tool)))];
    let looks: KindLooks | undefined;
    for (const market of marketplaces) for (const plugin of market.plugins) {
      const entry = entryOf({ plugins: asked }, market.source, plugin.name);
      if (!entry || waitsToMove(market, plugin.name)) continue;
      // Put only's plugin as its check read it (its look is of that one marketplace: look `only`).
      const at = put?.plugin === plugin.name ? put.files : plugin.gone ? { commitAt: '', problem: MARKET_UNREAD } : await itemFiles(ctx, market.source, plugin.name, local);
      const reads = at.files && await readPlugin(at.files, entry, at.commitAt, recorded, [], [], at.parsed);
      looks ??= await lookAtKinds(share, tools);
      const shown = await itemsView(tools, looks, entry, reads || undefined, at.problem);
      if (read.includes(entry) || shown.notIn || shown.yours || shown.ready) (market.items ??= {})[plugin.name] = shown;
    }
  }

  /** The page's tools: Pi, OpenCode and Antigravity take no plugins, only their items (pluginlibrary.ts), so each is a column only where those can go in. */
  const columns = (tools: HarnessId[]) => tools.filter(tool => takesPlugins(tool) || !!host.share);

  /** Every marketplace: added here, or already added in a tool. `fresh`: every Git source fetched again; `local`: disk only (no writes, fetches or subprocesses). */
  const view = async (fresh = false, readId?: number, local = false): Promise<PluginsView> => (await look(fresh, readId, undefined, undefined, local)).view;

  /**
   * The marketplaces listed for these tools, each once however it is spelled (sameSource), with where each is listed from; with
   * the record of parts from before the library, which lists the marketplaces its plugins waiting to be moved come from; and
   * whether every list they come from could be read (`complete`).
   */
  async function listedSources(ctx: engine.PluginContext, tools: HarnessId[]) {
    const known: { source: string; origins: MarketplaceView['origins'] }[] = [];
    const note = (source: string, origin: MarketplaceView['origins'][number]) => {
      const entry = known.find(item => engine.sameSource(item.source, source));
      if (entry) { if (!entry.origins.includes(origin)) entry.origins.push(origin); } else known.push({ source, origins: [origin] });
    };
    // The marketplace this build carries comes first, whatever else is added.
    const carried = host.bundled?.();
    if (carried) note(carried.source, 'bundle');
    const ownList = await readOwnList();
    for (const source of ownList ?? []) note(source, 'central-knot');
    // A source that could read as an option is never passed on to a tool or to Git.
    let unread = false;
    for (const tool of tools.filter(candidate => takesPlugins(candidate))) {
      const registered = await engine.registrations(ctx, tool);
      unread ||= registered.unread;
      for (const entry of registered.entries) if (!entry.source.startsWith('-')) note(entry.source, tool);
    }
    // A marketplace a plugin waiting to be moved comes from stays listed (after the tools', so "Added in Codex" still shows), and
    // so does its copy, which the move reads (Remove is not offered for it: pluginspage.ts).
    const share = host.share?.();
    const parts = share ? await readPartsRecord(share.home) : 'absent', onRecord = typeof parts === 'object' ? parts.map(({ install }) => install) : [];
    for (const install of onRecord) if (!known.some(item => engine.sameSource(item.source, install.source))) note(install.source, 'central-knot');
    return { known, parts, onRecord, complete: !!ownList && parts !== 'unreadable' && !unread };
  }

  /** The marketplaces listed in the open home, as the page lists them, for the plugin text (plugintext.ts): no CLI is run and nothing is fetched. */
  async function listings(readId?: number): Promise<Listed | undefined> {
    if (!host.home()) return undefined;
    const { known, complete } = await listedSources(await context(), columns((await host.read(readId)).tools));
    return { sources: known.map(item => item.source), complete };
  }

  /**
   * The view, and how the plugins record was read for it (`known`). `only`: just that marketplace (a click on one of its
   * plugins), with no suggestions. `put`: Put only's (turn), with its plugin's items as read for its check, which this look reads
   * too, and the record's first read kept unsaved (turn records it once the item is in). `unsaved`: that first read kept unsaved
   * alone (an Off by a tool's own setting, which records nothing).
   */
  async function look(fresh = false, readId?: number, only?: string, put?: { plugin: string; files: ItemFiles }, local = false, unsaved = false): Promise<{ view: PluginsView; known: RecordRead }> {
    const ctx: engine.PluginContext = { ...(await context({ clis: true })), reads: new Map() };
    // A comparison uses the current managed tools and reads their install records afresh. Discovering
    // tools here would kick off an automatic toolJoined pass from the comparison itself.
    const read = await host.read(readId, local || (fresh && unsaved));
    const tools = columns(read.tools);
    const writing = await host.writeAccess();
    const { known, parts, onRecord, complete } = await listedSources(ctx, tools);
    const recordRead = await recordFor(ctx, tools, !local && writing.allowed && !put && !unsaved, parts);
    const marketplaces: MarketplaceView[] = [];
    // All at once: one unreachable source doesn't hold up the others.
    const listed = only ? known.filter(item => engine.sameSource(item.source, only)) : known;
    marketplaces.push(...await Promise.all(listed.map(({ source, origins }) => entryView(ctx, tools, source, origins, !local && fresh, recordRead.record?.plugins ?? [], local))));
    if (!only && !local) host.listed?.({ sources: known.map(item => item.source), complete }, fresh);
    // For a full view, heldBy has already eliminated competitors when the tool knows the source.
    // For a one-market turn, consult the other local listings as well.
    for (const tool of tools.filter(takesPlugins)) {
      const installs = new Map<string, { market: MarketplaceView; name: string }[]>();
      for (const market of marketplaces) for (const { name } of market.plugins) {
        const state = market.states[name]?.[tool];
        if (state?.state !== 'installed' || state.directory) continue;
        const key = installId(name, market.name);
        const others = installs.get(key) ?? [];
        if (others.length || (only && await competingSource(ctx, tool, market.source, market.name, name))) {
          for (const duplicate of [...others, { market, name }]) {
            duplicate.market.states[duplicate.name]![tool] = { state: 'not-known', reason: ambiguousSource(tool),
              ambiguous: { id: key, version: state.version } };
          }
        }
        installs.set(key, [...others, { market, name }]);
      }
    }
    for (const market of marketplaces) {
      const waiting = [...new Set(onRecord.filter(install => engine.sameSource(install.source, market.source)).map(install => install.plugin))];
      if (waiting.length) market.waiting = waiting;
    }
    const partsWait = host.partsWait?.();
    const desktopOnly = Object.fromEntries(tools.flatMap(tool => { const app = read.snapshots.find(snapshot => snapshot.harness === tool)?.app; return !ctx.binaries[tool] && app ? [[tool, app.name]] : []; }));
    // The app's own copy, named with the version it answers (the Copilot runtime may run a newer Copilot CLI it updated to).
    const via = Object.fromEntries(await Promise.all(Object.entries(ctx.apps ?? {}).filter(([tool]) => tools.includes(tool as HarnessId)).map(async ([tool, app]) => [tool, viaLabel(app, local ? app.carriedVersion : await cliVersion(ctx.binaries[tool as HarnessId]))] as const)));
    const versions = Object.fromEntries((await Promise.all(tools.filter(tool => SKILL_SWITCH_TESTED_FROM[tool]).map(async tool => [tool, local ? read.snapshots.find(snapshot => snapshot.harness === tool)?.probe.version : await buildOf(ctx, tool, read.snapshots)] as const))).filter(([, version]) => version));
    // What is offered without being looked for: the default of a plugin tool that is here, unless it is listed already (a
    // tool added it, or the person did), was declined, or this build carries its own marketplace.
    const no = await declined();
    const suggested = host.bundled?.() || only ? [] : offers
      .map(offer => ({ source: offer.source, name: offer.name, tools: offer.tools.filter(tool => read.tools.includes(tool)) }))
      .filter(offer => offer.tools.length && ![...known.map(item => item.source), ...no].some(source => engine.sameSource(source, offer.source)));
    const shown: PluginsView = { home: ctx.home, tools, clis: Object.fromEntries(tools.map(tool => [tool, !!ctx.binaries[tool]])), canWrite: writing.allowed, reason: writing.allowed ? undefined : writing.reason, marketplaces, desktopOnly, via, versions, suggested,
      ...(recordRead.problem ? { switchProblem: recordRead.problem } : {}), ...(partsWait ? { partsWait } : {}), ...(complete ? {} : { listUnread: true as const }) };
    // The record of parts from before the library unreadable: no plugin is read as items, and Pi and OpenCode read as unknown.
    const share = host.share?.();
    if (share && recordRead.record && recordRead.partsKnown) await withItems(ctx, share, read.tools, marketplaces, recordRead.record.plugins, put, local);
    for (const entry of marketplaces) entry.switches = Object.fromEntries(entry.plugins.map(plugin => [plugin.name, switchOf(shown, entry, plugin, recordRead)]));
    return { view: shown, known: recordRead };
  }

  /**
   * A plugin's contents and README, from the marketplace's files or, when it lives elsewhere, its own repository; with
   * each tool's installed copy, which may be another version. `local` (the list's background read) reads only what is on
   * disk: a plugin whose files would have to be fetched first is not read (null), as if never asked.
   */
  async function readDetail(source: string, plugin: string, local = false, includeOffered = true): Promise<PluginDetail | null> {
    const ctx = await context();
    const { catalog } = await catalogFor(ctx, source, { counts: false, local });
    const item = catalog?.plugins.find(entry => entry.name === plugin);
    // A plugin the catalog dropped has only what the tools still hold of it.
    if (catalog?.root && !item) {
      const installed = await installedCopies(ctx, catalog, source, { name: plugin, description: '' });
      return Object.keys(installed).length ? { ...empty, installed } : null;
    }
    if (!catalog?.root || !item) return null;
    if (local && item.remote && !(await access(engine.remoteCopyFolder(ctx, item.remote)).then(() => true, () => false))) return null;
    const [offered, installed] = await Promise.all([offeredDetail(ctx, catalog.root, item, includeOffered, local, !!catalog.codexOnly), installedCopies(ctx, catalog, source, item)]);
    if (offered) {
      // The optional Library projection is not the native payload. Compare the same parts on
      // the review read and on the fresh, local read immediately before running an installer.
      const { offeredItems: _projection, ...contents } = offered;
      return { ...offered, installed, reviewRevision: sha256(JSON.stringify([contents, installed])) };
    }
    // Files the marketplace can't give (an npm or pip package) may still be read from a tool that installed it.
    return Object.keys(installed).length ? { ...empty, installed } : null;
  }

  /** Page detail request, including read-only offeredItems projection for unified part switches. */
  const detail = (source: string, plugin: string, local = false) => readDetail(source, plugin, local, true);

  /** Projects offered items with per-tool MCP and skill loadability checks (shared by readOfferedItems and takeApart). */
  const offeredFrom = (files: PluginFiles, parsed: NonNullable<ItemFiles['parsed']>) => projectOfferedItems(files, parsed, {
    mcp: cannotHold,
    skill: async (skillName, dir, tools) => {
      const shape = await readShape(dir);
      const cant: Partial<Record<HarnessId, string>> = {};
      for (const tool of tools) { const why = skillCannotLoad(tool, skillName, shape); if (why) cant[tool] = why; }
      return cant;
    },
  });

  /** Isolates offeredItems projection (pluginFiles -> pluginItems -> projectOfferedItems) so a deep read failure never discards preview/README/installed copies. */
  async function readOfferedItems(folder: string, entry: Record<string, unknown>, root: string, name: string, readAs: ReadAs = {}) {
    try {
      const files = await pluginFiles(folder, entry, root, readAs);
      const parsed = await parseItems({ files, commitAt: '' }, name);
      return parsed.parsed ? await offeredFrom(files, parsed.parsed) : undefined;
    } catch { return undefined; }
  }

  /** What the marketplace offers of one plugin: from its own folder, or read from the repository it is kept in. */
  async function offeredDetail(ctx: engine.PluginContext, root: string, item: CatalogPlugin, includeOffered = false, local = false, codexOnly = false): Promise<PluginDetail | null> {
    const where = await locate(ctx, root, item, local);
    // Nowhere to read it from: no detail at all. A repository that couldn't be read: an empty detail saying why.
    if ('problem' in where) return where.nowhere ? null : { ...empty, problem: where.problem };
    const readAs: ReadAs = codexOnly ? { mcpCodexOnly: true } : {};
    const [shown, offeredItems] = await Promise.all([
      pluginDetail(where.folder, where.entry, where.root, !!item.folder && !!item.isMarketplaceRoot, readAs),
      includeOffered ? readOfferedItems(where.folder, where.entry, where.root, item.name, readAs) : undefined,
    ]);
    return offeredItems ? { ...shown, offeredItems } : shown;
  }

  /** The marketplace's own README, from the copy already read. */
  async function readme(source: string): Promise<string | null> {
    const { catalog } = await catalogFor(await context(), source, { counts: false });
    return catalog?.root ? (await readmeIn(catalog.root)) ?? null : null;
  }

  /**
   * Adds a marketplace to Central Knot's own list (installs nothing, adds nothing to any tool). It is read first, and only
   * a readable one is added; that read is kept as its catalog. Returns the new view, the source as the view spells it (a source
   * already listed under another spelling keeps its first spelling), and whether it was on the page already (`already`: on this
   * list, or added in a tool or by the build). A web link to a branch or a folder is refused: a marketplace is read at its
   * repository's root, from its default branch (Sources' Look reads such a link: sources.ts handOff).
   */
  async function add(source: string): Promise<{ problem?: string; retryable?: true; view?: PluginsView; source?: string; already?: true }> {
    const text = source.trim();
    if (text.startsWith('-')) return { problem: 'That isn’t a marketplace: owner/repo, a Git URL or a folder.' };
    if (/^(\.\.?|~)([\\/]|$)/.test(text)) return { problem: 'Use the folder’s full path, or choose it with Folder…' };
    const link = isFolder(text) ? undefined : readLink(text);
    if (link && 'rest' in link && link.rest) return { problem: `That link names a branch or a folder, and a marketplace is added from its repository’s address (owner/repo, or one git clones), read at its root from its default branch. Paste the link on ${pageNames.sources} instead: Look there says what it holds, and offers ${toPluginsLabel} for a marketplace this page can add.` };
    const ctx = await context();
    // A Git source is asked for access before it is fetched: one that can't be read adds nothing and copies nothing (MKT-05).
    const access = isFolder(text) ? undefined : await use.checkAccess(ctx, text);
    if (access && access.state !== 'ok') return { problem: access.message, retryable: true };
    const catalog = await use.readCatalog(ctx, text);
    if (catalog.problem) return { problem: catalog.problem, ...(!isFolder(text) && !/marketplace\.json/i.test(catalog.problem) ? { retryable: true as const } : {}) };
    const list = await added();
    const listedAs = list.find(item => engine.sameSource(item, text));
    if (!listedAs) await saveAdded([...list, text]);
    const stored = listedAs ?? text;
    // The read just made is the catalog: the view uses it instead of fetching again.
    if (!isFolder(stored)) fetched.set(stored, { catalog });
    const shown = await view(), listed = shown.marketplaces.find(entry => engine.sameSource(entry.source, stored));
    const already = !!listedAs || !!listed?.origins.some(origin => origin !== 'central-knot');
    return { view: shown, source: listed?.source ?? stored, ...(already ? { already } : {}) };
  }

  /** A suggested marketplace the person doesn't want offered: remembered, and not offered again. `again`: offer it again after all (its Undo). */
  async function decline(source: string, again = false): Promise<PluginsView> {
    const others = (await declined()).filter(item => !engine.sameSource(item, source));
    await writeDurably(declinedPath, `${JSON.stringify(again ? others : [...others, source], null, 2)}\n`);
    return view();
  }

  /** Takes a marketplace off Central Knot's own list. Tools that added it keep it, and nothing is uninstalled. */
  async function forget(source: string): Promise<PluginsView> {
    // The marketplace a build carries is part of the build: it stays listed.
    if (carriedAs(source)) return view();
    await saveAdded((await added()).filter(item => !engine.sameSource(item, source)));
    for (const known of fetched.keys()) if (engine.sameSource(known, source)) fetched.delete(known);
    const shown = await view();
    // Its copy goes too, unless a tool still lists it (then the page still shows it, from that copy).
    if (!isFolder(source) && !shown.marketplaces.some(entry => engine.sameSource(entry.source, source))) await rm(engine.catalogFolder(await context(), source), { recursive: true, force: true });
    return shown;
  }

  /** Why plugin work of its own accord (the automatic updates, the record's first read before a pass, a carried marketplace) waits: the home waits for Resume, as its sync passes do. */
  const waitsForResume = async () => { const share = host.share?.(), gate = share && await syncGate(share); return gate?.state === 'needs-resume' ? gate.reason : undefined; };
  // Writes act only on the home on screen, only where writing is allowed there, on a home an earlier build wrote only once its
  // sync record is lifted (share.ts liftFirst: they can name a sixth tool), and in no tool whose Manage switch is off.
  /** Why nothing is done for the page: the home it was drawn for is not the one open (`home`, as the page sent it). */
  const notOpen = (home: unknown) => (home !== host.home()?.home ? 'The home on screen is not the one open. Nothing was changed. Read it again.' : undefined);
  const guard = async (home: unknown, tools: readonly HarnessId[] = [], lift = true) => {
    const away = notOpen(home);
    if (away) return away;
    const writing = await host.writeAccess(), share = host.share?.();
    if (!writing.allowed) return writing.reason ?? 'Writing isn’t allowed in this home, so nothing was changed.';
    return (lift && share && await liftFirst(share)) || leftOutOf(tools);
  };
  /** Why nothing is written in these tools, if one of them is left out here: asked at the moment of writing (host.leftOut). */
  const leftOutOf = async (tools: readonly HarnessId[]) => {
    const out = await host.leftOut?.() ?? [], tool = tools.find(each => out.includes(each));
    return tool && leftOutSentence(tool);
  };

  /**
   * Each tool's own install (or with `run`, its update). A plugin gone from the marketplace, or a marketplace that now
   * gives another name than the one chosen (`marketName`), fails for its tools instead of stopping the whole run.
   */
  async function install(source: string, marketName: string, plugin: string, tools: PluginTool[], home: unknown, run = use.install): Promise<PluginActionResult> {
    const stopped = await guard(home, tools);
    if (stopped) return { stopped, reports: [] };
    const ctx: engine.PluginContext = { ...(await context({ clis: true, ways: true })), checked: new Map() };
    const { catalog } = await catalogFor(ctx, source, { counts: false });
    if (!catalog?.plugins.some(item => item.name === plugin)) return { reports: failedFor(tools, 'It is no longer in the marketplace as last read. Refresh the marketplace.') };
    if (catalog.name !== marketName) return { reports: failedFor(tools, `Its marketplace is now named “${catalog.name}”, not “${marketName}”. Refresh, then choose it again.`) };
    // A plugin the build's marketplace lists but carries no files for is not installed from it.
    // The build's own marketplace: a plugin it no longer offers, kept for the tools that have it, goes into no other tool
    // (an update of it there runs as usual); one it lists but carries no files for is not installed from it.
    const carried = carriedAs(source), left = carried?.unpackaged.find(item => item.name === plugin);
    if (carried?.kept?.includes(plugin)) { if (run === use.install) return { reports: failedFor(tools, keptReason(carried.displayName || catalog.name)) }; }
    else if (carried && left) return { reports: failedFor(tools, notCarried(carried.app, left.reason)) };
    // One tool's error fails that tool only: what earlier tools did stays reported (and undoable), and later tools still run.
    const reports: ActionReport[] = [];
    for (const tool of tools) {
      try { reports.push(await run(ctx, catalog, plugin, tool)); }
      catch (error) { reports.push(...failedFor([tool], `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`)); }
      // An install from the build's own marketplace put it in that tool's list too: noted, so it is never added again by itself.
      if (carried && reports.at(-1)?.outcome === 'installed') await noteAdded(catalog.name, ctx.home, tool).catch(() => undefined);
    }
    // Where items of it were placed alone, the plugin's own copy takes over (promote); what is left is said on its tool's report.
    const stays = run === use.install ? await promote(ctx, source, plugin, marketName, reports.filter(report => succeeded(report) && report.changed).map(report => report.tool)) : new Map<HarnessId, string>();
    const said = reports.map(report => (stays.has(report.tool) ? { ...report, notes: [...report.notes ?? [], stays.get(report.tool)!] } : report));
    return told(source, plugin, { reports: withoutFileBytes(said) });
  }

  /**
   * The plugin installed whole in `tools` where items of it were placed alone (PluginEntry `alone`), however the install was asked
   * (a click, the plugin's page, the automatic updates), its copy there confirmed: Central Knot's copies there taken out at once,
   * whatever Automatic sync is (pluginlibrary.ts settleAlone), then their marks there cleared, recorded. Where the plugin's copy
   * isn't confirmed, or one of Central Knot's isn't taken out, the mark stays, and why is that tool's note: an unconfirmed copy
   * keeps Central Knot's (plugins.ts pluginHolds); a confirmed one wins at the next pass, which takes Central Knot's out.
   */
  async function promote(ctx: engine.PluginContext, source: string, plugin: string, marketName: string, tools: HarnessId[]): Promise<Map<HarnessId, string>> {
    const share = host.share?.(), entry = entryOf((await readPluginRecord(ctx.home)).record, source, plugin), left = new Map<HarnessId, string>(), settled: HarnessId[] = [];
    if (!share || !entry) return left;
    for (const tool of tools.filter((each): each is PluginTool => takesPlugins(each) && aloneTools(entry.alone).includes(each))) {
      const confirmed = (await engine.installState({ ...ctx, reads: new Map() }, tool, marketName, plugin)).state === 'installed';
      const why = confirmed ? await settleAlone({ ...share, kept: undefined, reads: new Map() }, (await host.read()).tools, entry, tool, 'out') : undefined;
      if (confirmed && !why) settled.push(tool);
      else left.set(tool, confirmed ? `${why} The next sync takes it out.` : `${toolName(tool)} lists ${plugin}, but its files aren’t there yet, so what was put there alone stays.`);
    }
    if (settled.length) await changeRecord(ctx.home, now => { const at = entryOf(now, source, plugin); return at ? withEntry(now, source, plugin, settled.reduce(withoutAloneTool, at)) : now; });
    return left;
  }

  /** Tells the host which tools a change to a plugin worked in (host.changed), and gives the result back. */
  function told(source: string, plugin: string, result: PluginActionResult): PluginActionResult {
    const tools = result.reports.filter(succeeded).map(report => report.tool);
    if (tools.length) host.changed?.(source, plugin, tools);
    return result;
  }

  /**
   * Each tool's own update of an installed plugin, checked as install is. Whether the tool's copy differs from the
   * marketplace's is asked as the plugin page asks it (copyDiffers), from both copies read again each time.
   */
  async function update(source: string, marketName: string, plugin: string, tools: PluginTool[], home: unknown,
    options?: { reinstall?: boolean; trigger?: 'automatic' | 'manual'; reviewed?: string }): Promise<PluginActionResult> {
    const trigger = options?.trigger ?? 'manual';
    if (options?.reviewed && !notOpen(home)) {
      const { view } = await look(false, undefined, source, undefined, false, true);
      const listed = view.marketplaces.find(entry => engine.sameSource(entry.source, source));
      const files = await readDetail(source, plugin, true, false);
      if (!listed || reviewOf(view, listed, plugin, files) !== options.reviewed) {
        return { stopped: 'The plugin changed. Review the update again.', trigger, reports: [] };
      }
    }
    const result = await install(source, marketName, plugin, tools, home, async (ctx, catalog, name, tool) => {
      // A background plan or an open review may have waited behind a new scope choice.
      const { record, problem } = await readPluginRecord(ctx.home);
      const entry = entryOf(record, source, plugin);
      if (problem || entry?.except.includes(tool) || (trigger === 'automatic' && entry && !entry.on)) {
        return { tool, outcome: 'held', runs: [], skipped: !problem, message: problem || 'This tool is now excluded or the plugin is off.' };
      }
      if (await competingSource(ctx, tool, source, marketName, name)) {
        return { tool, outcome: 'held', runs: [], message: ambiguousSource(tool) };
      }
      const item = catalog.plugins.find(entry => entry.name === name);
      const differs = async () => {
        if (!catalog.root || !item) return false;
        const [offered, copies] = await Promise.all([offeredDetail(ctx, catalog.root, item, false, false, !!catalog.codexOnly), installedCopies(ctx, catalog, source, item, tool)]);
        return !!offered && !offered.problem && copyDiffers(offered, copies[tool]);
      };
      return use.update(ctx, catalog, name, tool, differs, options);
    });
    return { ...result, trigger };
  }

  /**
   * What is due now, with each Git marketplace fetched again first (as Refresh does). Nothing here writes to a tool.
   * compareOnly also leaves the plugin record untouched and includes items held for a deliberate update.
   * - The updates Update all would choose, but what only a click brings: for each plugin some tool has installed, an update in
   *   each tool whose copy is behind (pluginstatus.updateTools, as the page asks it), and its items read again where it has
   *   something for them without a click (pluginlibrary.ts itemsView `due`, not Update's `ready`). A plugin's files are read
   *   first, as its page reads them (from the repository it is kept in, too), so a copy that differs at the same version counts. Each op carries the version offered. One turned off in a tool is still updated
   *   there, and update() keeps it off. A plugin its catalog dropped is left as it is.
   * - The installs the plugins' table owes the automatic updates (pluginrecord.ts `background`: an On plugin a managed tool
   *   new here lacks), each marked `newHere`.
   * - `newTools`: the managed tools not on the plugins record's `tools`. Each is new for one check: it joins `tools` after the
   *   check that ran for it, whatever its installs came to (pluginupdates.ts, noteJoined). A check that could read no
   *   marketplace at all names none, so it doesn't count.
   * A marketplace that couldn't be read now gives nothing and is named in `unread`: its last copy says nothing about what it
   * offers today (`unreadSources`: the same, as added; `offline`: every Git marketplace did, so the next try can come sooner).
   */
  async function pendingUpdates(home: unknown, compareOnly = false): Promise<Pending> {
    const stopped = (compareOnly ? notOpen(home) : await guard(home)) ?? await waitsForResume();
    if (stopped) return { stopped, ops: [], unread: [], unreadSources: [] };
    const { view: shown, known } = await look(true, undefined, undefined, undefined, false, compareOnly);
    if (compareOnly && !shown.canWrite) return { compared: shown, stopped: shown.reason ?? 'Preview only. Updates cannot be applied here.',
      ops: [], unread: [], unreadSources: [] };
    const ops: Pending['ops'] = [];
    const unread: string[] = [], unreadSources: string[] = [];
    const { record } = known;
    const reached = !shown.marketplaces.length || shown.marketplaces.some(entry => !entry.problem && !!entry.name);
    const fresh = record && reached ? shown.tools.filter(tool => !record.tools.includes(tool)) : [];
    for (const entry of shown.marketplaces) {
      if (entry.problem || !entry.name) { unread.push(marketTitle(entry)); unreadSources.push(entry.source); continue; }
      for (const plugin of entry.plugins) {
        if (plugin.gone) continue;
        for (const [tool, owed] of Object.entries(entry.switches?.[plugin.name]?.tools ?? {}) as [HarnessId, Owed][]) {
          if (owed.background && (owed.act === 'install' || owed.act === 'install-items')) ops.push({ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, action: owed.act, newHere: true });
        }
        // A plugin with items whose read has something for them without a click (pluginlibrary.ts itemsView `due`): read and carried out
        // once, reporting every tool it reaches, including an item placed alone (pluginrecord.ts `alone`).
        for (const tool of updateItemTools(shown, entry, plugin.name, !compareOnly)) {
          ops.push({ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, action: 'update-items' });
        }
        const copied = shown.tools.some(tool => { const state = entry.states[plugin.name]?.[tool]; return state?.state === 'installed' && !state.live && !state.directory; });
        if (!copied) continue;
        const files = await readDetail(entry.source, plugin.name, false, false).catch(() => null);
        const offered = versionToCompare(plugin, files);
        const op = (tool: HarnessId) => ({ source: entry.source, marketName: entry.name, plugin: plugin.name, tool, action: 'update' as const, ...(offered || plugin.version ? { offered: offered ?? plugin.version } : {}) });
        // A copy the record keeps off (row 9) stays as it is until it is turned on again.
        const kept = (tool: HarnessId) => { const state = entry.states[plugin.name]?.[tool]; return keptOff(entry.switches?.[plugin.name]?.entry, tool, state?.state === 'installed' && state.off); };
        ops.push(...updateTools(shown, entry, plugin.name, offered, files).filter(tool => compareOnly || (!kept(tool) && entry.switches?.[plugin.name]?.entry?.on !== false)).map(op));
      }
    }
    // Every Git marketplace failed to read: most likely this computer is offline just now.
    const git = shown.marketplaces.filter(entry => entry.kind === 'git');
    return { ...(compareOnly ? { compared: shown } : {}), ops, unread, unreadSources, newTools: fresh, ...(git.length && git.every(entry => entry.problem) ? { offline: true as const } : {}) };
  }

  /**
   * Every change to an existing plugins record (a click's entry, its Undo's, a tool joining or managed again) is one step: the
   * record read as it is now, changed, saved, one step at a time, so no change writes over another made meanwhile.
   * Undefined when there is no record (nothing is changed).
   */
  let changing: Promise<unknown> = Promise.resolve();
  /** The plugins record changed as it is on disk then; where there is none yet, `first` (its first read, recordFor) is what changes. */
  const changeRecord = (home: string, change: (record: PluginRecord) => PluginRecord, first?: PluginRecord) => {
    const step = changing.then(async () => { const record = (await readPluginRecord(home)).record ?? first; if (record) await savePluginRecord(home, change(record)); return record; });
    changing = step.catch(() => undefined);
    return step;
  };

  const heldScope = (tools: HarnessId[]): ActionReport[] => tools.map(tool =>
    ({ tool, outcome: 'held', skipped: true, message: 'The plugin’s destinations changed.', runs: [] }));

  /** Recheck the plugin choice inside the serialized step. A queued automatic install cannot
   * run after a scope change, an Off or the removal of the plugin's record. */
  async function installJoined(source: string, marketName: string, plugin: string, tools: PluginTool[], home: string): Promise<PluginActionResult> {
    if (notOpen(home)) return { stopped: notOpen(home), reports: [] };
    const record = (await readPluginRecord(home)).record;
    const entry = entryOf(record, source, plugin);
    if (!record || !entry || tools.some(tool => !wantedIn(entry, tool) || record.tools.includes(tool))) {
      return { reports: heldScope(tools), trigger: 'automatic' };
    }
    return { ...await install(source, marketName, plugin, tools, home), trigger: 'automatic' };
  }

  /** Tools no longer new here, after the automatic updates' first check for them: on the plugins record's `tools` from now on (pluginrecord.ts). */
  async function noteJoined(tools: HarnessId[], home: unknown): Promise<void> {
    if (!tools.length || (await guard(home))) return;
    await changeRecord(String(home), record => ({ ...record, tools: [...record.tools, ...tools.filter(tool => !record.tools.includes(tool))] }));
  }

  /** A tool whose Manage switch was turned on again: off the plugins record's `tools`, so it is new here and owed each On plugin not kept out of it. */
  async function toolManaged(tool: HarnessId, home: unknown): Promise<void> {
    if (await guard(home)) return;
    await changeRecord(String(home), record => ({ ...record, tools: record.tools.filter(each => each !== tool) }));
  }

  /**
   * A plugin read and its items brought up to date (pluginlibrary.ts runItems, ItemsAsk `read`): the page's Update and Update all
   * (`click`), the automatic updates' check, and its install in a tool new here (`bring`).
   */
  async function items(source: string, marketName: string, plugin: string, tools: HarnessId[], home: unknown, bring = false, click = false, revision?: string): Promise<PluginActionResult> {
    const stopped = await guard(home, tools);
    if (stopped) return { stopped, reports: [] };
    const share = host.share?.(), entry = entryOf((await readPluginRecord(String(home))).record, source, plugin);
    if (!share || !entry) return { reports: failedFor(tools, 'It has no entry in the plugins record here, so its items aren’t read.') };
    if (bring && tools.some(tool => !wantedIn(entry, tool))) return { reports: heldScope(tools), trigger: 'automatic' };
    // A tool that takes plugins only where an item of it is placed alone (pluginrecord.ts `alone`), and never for its install there.
    const reach = tools.filter(tool => !takesPlugins(tool) || (!bring && aloneTools(entry.alone).includes(tool)));
    if (reach.length < tools.length) return { reports: failedFor(tools, 'That request was malformed, so nothing ran.') };
    const ran = await runItems(share, (await host.read()).tools, entry, { read: tools, revision, ...(bring ? { bring: true as const } : {}), ...(click ? { click: true as const } : {}) }, await itemFiles(await context(), source, plugin), { source, marketName, plugin, action: bring ? 'install-items' : 'update-items' });
    for (const told of ran.notices) host.notices?.(told.kind, told.notices);
    const result: PluginActionResult = { trigger: click ? 'manual' : 'automatic',
      ...(ran.stopped ? { stopped: ran.stopped } : {}), reports: ran.done.map(done => done.report) };
    return click ? told(source, plugin, result) : result;
  }

  /** Bounded opaque main-process handles for guarded Undo cleanup, bound to exact { home, source, marketName, plugin, originalId, priorEntry, cleanOp } and main's issued reversal plan. */
  type CleanupHandle = { home: string; source: string; marketName: string; plugin: string; originalId: string; priorEntry: PluginEntry | null; cleanOp: PluginOp; issued: PluginOp[]; remaining: PluginOp[]; candidates: FreshCandidate[]; mandatory: boolean; completed: boolean };
  const cleanups = new Map<string, CleanupHandle>();
  const registerCleanup = (
    token: string, home: string, source: string, marketName: string, plugin: string, tool: HarnessId,
    originalId: string, priorEntry: PluginEntry | null, issued: PluginOp[], candidates: FreshCandidate[], remaining: PluginOp[] = issued, mandatory = true,
  ): PluginOp => {
    const cleanOp: PluginOp = { source, marketName, plugin, tool, action: 'cleanup-items', cleanup: token };
    if (cleanups.size >= 64) cleanups.delete(cleanups.keys().next().value!);
    cleanups.set(token, {
      home, source, marketName, plugin, originalId,
      priorEntry: structuredClone(priorEntry), cleanOp: structuredClone(cleanOp),
      issued: structuredClone(issued), remaining: structuredClone(remaining),
      candidates, mandatory, completed: false,
    });
    return cleanOp;
  };
  const matchCleanup = (cleanOp: PluginOp, home: string, source: string, plugin: string, before: PluginEntry | null, current?: PluginEntry) => {
    const handle = cleanups.get(cleanOp.cleanup!);
    if (!handle || handle.home !== home || handle.source !== source || handle.plugin !== plugin || handle.marketName !== cleanOp.marketName) return undefined;
    if (JSON.stringify(handle.priorEntry) !== JSON.stringify(before) || JSON.stringify(handle.cleanOp) !== JSON.stringify(cleanOp)) return undefined;
    return !current || current.id === handle.originalId ? handle : undefined;
  };

  /** The calls a turn and its Undo make: this module's own, so each asks what a click asks (guard). */
  const ownApi: PlanApi = {
    install: (source, marketName, plugin, tools, home) => install(source, marketName, plugin, toolIds(tools), home),
    uninstall: (source, marketName, plugin, tool, home) => (takesPlugins(tool) ? uninstall(source, marketName, plugin, tool, home) : Promise.resolve({ reports: failedFor([tool], 'It takes no plugins.') })),
    setSkill: async () => ({ stopped: 'A whole plugin’s switch turns no single skill.', reports: [] }),
    setWhole: (source, marketName, plugin, tool, on, home) => (takesPlugins(tool) ? setWhole(source, marketName, plugin, tool, on, home) : Promise.resolve({ reports: failedFor([tool], 'It takes no plugins.') })),
  };

  /**
   * The entry a turn records: On or Off, Add's On, or one tool's box, by the table's rows for a box (pluginrecord.ts A TOOL'S
   * BOX). `has`: the tools that have it now; `managed`: the home's tools, for the first read's rule.
   */
  function turnedEntry(before: PluginEntry | undefined, what: PluginTurn, tool: HarnessId | undefined, fresh: () => PluginEntry, has: HarnessId[], managed: HarnessId[]): PluginEntry | undefined {
    if (what === 'on' || what === 'off') return { ...(before ?? fresh()), on: what === 'on' };
    if (what === 'add') return before ? undefined : { ...fresh(), on: true };
    if (!tool) return undefined;
    if (before && !before.on && what === 'keep-out') return before;
    const plain = before ?? fresh(), holders = [...new Set(what === 'let-in' ? [...has, tool] : has)].map(each => ({ ...plain, tool: each }));
    const base = before?.on ? before : { ...plain, on: true, except: holders.length ? firstEntry(managed, holders, [], holders[0]!).except : [...harnessIds] };
    // The last untick: no other tool it is let into has it (a copy left where it is kept out doesn't count).
    if (what === 'keep-out' && has.every(each => each === tool || base.except.includes(each))) return { ...base, on: false };
    return { ...base, except: harnessIds.filter(each => (each === tool ? what === 'keep-out' : base.except.includes(each))) };
  }

  /**
   * A click on a whole plugin (`what`): its switch On or Off, Add for a plugin found in a tool, one tool's box unticked or
   * ticked, or Uninstall… in one tool. The entry is recorded first; then the table (pluginrecord.ts owedTo) is asked once with
   * it, and what it owes runs by each tool's own route: On, Add and a tick run only installs and turn kept copies on, Off and an
   * untick only turn copies off (kept installed), Uninstall runs the tool's own uninstall in their place (clickRuns), a box only
   * in its tool. A tool where nothing can run (held, or its record can't be read) is a report saying why. `back` is the Undo:
   * what changed, reversed (pluginplan.ts reverse). `only` (Put only <item> here): that tick puts that one item in (pluginlibrary.ts
   * ItemsAsk `only`), checked first by onlyRefused, which reads the plugin's items once for the look and the run to read too; its
   * entry is recorded once the item is in its tool, so a refusal, or an item that doesn't land (what the run did put back), leaves
   * the record as it was, byte for byte, or none where there was none: nothing to undo. In a tool that takes plugins it never
   * installs the plugin: its entry only marks the item placed alone there (placedEntry), and the table is not asked.
   * Off reaches the items placed alone too, by its switch or an untick of the last tool it is in (their marks stay, for its Undo).
   * A tool's install that goes in clears its marks there once Central Knot's copies there are gone (install's promote).
   * Off from a tool's own page (`tool-off`) acts in that tool alone: where it takes plugins, its copy turned off by its own setting
   * and nothing recorded (its Undo, marked PluginOp `toolOff`, puts back no record); where it takes none, its box unticked as
   * `keep-out` unticks it, but reaching no item placed alone elsewhere, its items kept out of that tool alone (pluginlibrary.ts
   * ItemsAsk `toolOff`). A box ticked for one tool, Put only and that Off write their items in that tool alone, their Undo too
   * (`heldTo`: ItemsAsk and PluginOp `writeIn`).
   */
  const turn = (source: string, plugin: string, what: PluginTurn, tool: HarnessId | undefined, home: unknown, only?: Pick<YourName, 'kind' | 'key'>, confirm?: TakeApartConfirm, scope?: PluginScope, reviewed?: string): Promise<PluginTurnResult> =>
    turnInternal(source, plugin, what, tool, home, only, confirm, undefined, scope, reviewed);
  async function turnInternal(source: string, plugin: string, what: PluginTurn, tool: HarnessId | undefined, home: unknown, only?: Pick<YourName, 'kind' | 'key'>, confirm?: TakeApartConfirm, collectFresh?: FreshCandidate[], scope?: PluginScope, reviewed?: string): Promise<PluginTurnResult> {
    if (reviewed !== undefined) {
      const away = notOpen(home);
      if (away) return { stopped: away, done: [] };
      if (!tool || only || scope || (what !== 'let-in' && what !== 'place-items')) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
      // A placement adds copies at their linked versions. Updating existing versions belongs to Update.
      if (what === 'let-in' && !takesPlugins(tool)) return placeItems(source, plugin, home, [tool], undefined, reviewed);
      if (what === 'place-items') return placeItems(source, plugin, home, nativeBatchTargets(tool), undefined, reviewed);
      if (await reviewChanged(source, plugin, reviewed)) return reviewAgain();
    }
    // A scoped Put only never enters the whole-plugin table, even for a single native destination.
    if (what === 'let-in' && scope !== undefined) {
      if (tool !== undefined || !skillBatch(only, scope)) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
      // Place Claude Code's copy before its folder readers, even when the click came from one of their tabs.
      return placeItems(source, plugin, home, harnessIds.filter(each => scope.includes(each)), only!.key);
    }
    if (what === 'take-apart') return takeApart(source, plugin, tool, home, only, confirm);
    if (what === 'place-items') return placeItems(source, plugin, home, nativeBatchTargets(tool, scope));
    if (what === 'remove-items') return removeItems(source, plugin, tool, home, scope);
    const checked = only && await onlyRefused(home, source, plugin, what, tool, only);
    if (checked && 'refused' in checked) return { stopped: checked.refused, done: [] };
    const confirmUninstall = what === 'uninstall' && !!confirm;
    const stopped = await guard(home, confirmUninstall && tool ? [tool] : [], !confirmUninstall);
    if (stopped) return { stopped, done: [] };
    const native = what === 'tool-off' && !!tool && takesPlugins(tool);
    const { view: shown, known } = await look(false, undefined, source, checked ? { plugin, files: checked.files } : undefined, false, native || confirmUninstall);
    const entry = shown.marketplaces.find(candidate => engine.sameSource(candidate.source, source));
    const listed = entry?.plugins.find(candidate => candidate.name === plugin);
    if (shown.switchProblem || !known.record) return { stopped: shown.switchProblem ?? 'The plugins record isn’t there. Nothing was changed.', done: [] };
    if (!entry || !listed || (tool && !shown.tools.includes(tool))) return { stopped: 'It is no longer listed here, so nothing was changed. Read the page again.', done: [] };
    if (confirmUninstall) {
      const live = tool ? stateOf(entry, plugin, tool) : undefined;
      if (known.unknown.includes(tool!) || !live || live.state !== 'installed' || live.off || live.directory || !uninstallsWhole(entry, plugin, tool!)
        || cantInstallAgain(entry, plugin) || (live.ownSettings ?? false) !== confirm.ownSettings || (live.version ?? '') !== confirm.installedVersion) {
        return { stopped: `What taking ${plugin} apart would do changed since this was read, so nothing was changed.`, changed: true, done: [] };
      }
      const liftStop = await guard(home, tool ? [tool] : []);
      if (liftStop) return { stopped: liftStop, done: [] };
    }
    if (what === 'uninstall' && !(tool && uninstallsWhole(entry, plugin, tool))) return { stopped: 'It can’t be uninstalled there, so nothing was changed. Read the page again.', done: [] };
    const before = entryOf(known.record, source, plugin);
    if (native) {
      // Its copy there by its own setting (setWhole), where it is installed there, else its report says why.
      const ran = await runPlan([{ source: entry.source, marketName: entry.name || before?.marketName || '', plugin, tool: tool!, action: 'plugin-off' }], ownApi, String(home));
      return { done: ran.done, before: before ?? null, back: reverse(ran.done).map(op => ({ ...op, toolOff: true as const })), ...(ran.stopped ? { stopped: ran.stopped } : {}) };
    }
    // A copy that is off is not counted as having it: a tick elsewhere doesn't let it in, and unticking the last copy on turns the plugin Off.
    const has = shown.tools.filter(each => inUseIn(entry, plugin, each));
    const fresh = () => newEntry(entry.source, entry.name || before?.marketName || '', plugin, false);
    // Put only in a tool that takes plugins: what the tool has of the plugin (installed, on or off, listed with its files missing,
    // another marketplace's of that name) or its record unread wins.
    const alone = checked && tool && takesPlugins(tool) ? tool : undefined;
    const aloneHeld = alone && (known.unknown.includes(alone) ? recordUnread(alone) : heldAlone(stateOf(entry, plugin, alone), alone, plugin, only!.key));
    if (aloneHeld) return { stopped: aloneHeld, done: [] };
    // Uninstall, and Off from the own page of a tool that takes no plugins, record what an untick does.
    let after = checked && tool ? placedEntry(before ?? initialPlacement(fresh(), shown, entry), tool, only!)
      : turnedEntry(before, what === 'uninstall' || what === 'tool-off' ? 'keep-out' : what, tool, fresh, has, shown.tools);
    if (!after) return { stopped: 'That doesn’t apply to this plugin now, so nothing was changed. Read the page again.', done: [] };
    // Only in and Sync to all are single turns, with one before-image, even when they add and remove
    // destinations at once. Never briefly turn a plugin on everywhere before narrowing its scope.
    if (scope) {
      if (entry.stale || entry.problem || listed.gone) return { stopped: 'The plugin source is unavailable. Nothing changed.', done: [] };
      if (scope !== 'all' && (!scope.length || scope.some(each => !shown.tools.includes(each)) || new Set(scope).size !== scope.length)) {
        return { stopped: 'The selected tools changed. Review the destinations again.', done: [] };
      }
      after = scopedEntry(after, scope, entry.items?.[plugin]?.lines);
    }
    if (!only && tool && !takesPlugins(tool) && (what === 'let-in' || what === 'keep-out' || what === 'tool-off')) after = withoutSelective(after, tool);
    const record = withEntry(known.record, source, plugin, after);
    const ops: PluginOp[] = [], held: PluginDone[] = [], itemsIn: HarnessId[] = alone ? [alone] : [];
    const marketName = entry.name || after.marketName;
    const switchedTools = alone ? {} as Record<HarnessId, Owed> : switchOf(shown, entry, listed, known, record).tools;
    for (const [each, owed] of Object.entries(switchedTools) as [HarnessId, Owed][]) {
      if (tool && each !== tool) continue;
      // Put only runs its one item in its tool even where the table owes that tool nothing; explicit Put all into a selectively filled tool widens it to every item.
      const direction = scope && !owed.wanted ? 'keep-out' : what;
      const act = clickRuns(direction, owed);
      const widen = what === 'let-in' && !only && !takesPlugins(each) && !!before?.selective?.includes(each) && !owed.held && owed.has !== 'unknown';
      if (act === 'install-items' || act === 'remove-items' || (only && !act) || widen) itemsIn.push(each);
      else if (act) ops.push({ source: entry.source, marketName, plugin, tool: each, action: act });
      // Said on the result, and nothing run there: a record that can't be read; held in this click's way; and for Off and Keep
      // out, a tool holding another marketplace under this name (read from its state: its plugins are not this one's), or a copy
      // off there already (pluginrecord.ts row 9), whose words are the result's "already off in" (nothing changed there: no Undo).
      const other = entry.states[plugin]?.[each];
      const offAlready = clickGoes(what) === 'out' && !act && !owed.held && other?.state === 'installed' && !!other.off;
      const already = { tool: each, outcome: 'plugin-off' as const, message: `Already off in ${toolName(each)}.`, runs: [] };
      if (offAlready) held.push({ source: entry.source, marketName, plugin, tool: each, action: 'plugin-off', report: already });
      const otherMarket = clickGoes(what) === 'out' && other?.state === 'held' ? other.reason : undefined;
      const why = owed.has === 'unknown' ? recordUnread(each) : clickHeld(direction, owed) ?? otherMarket;
      // A one-tool click where that tool cannot act writes nothing and returns the refusal; an items tool whose items only clash
      // still records the tick so its page shows its clashes under its box.
      const clashOnly = !takesPlugins(each) && !waitsToMove(entry, plugin) && unavailable(shown, entry, plugin, each) === blocked(shown, entry, each) && !!entry.items?.[plugin]?.lines.some(line => line.state === 'not-brought' && holds(each, line.kind));
      if (tool && (owed.has === 'unknown' || (clickHeld(what, owed) && !clashOnly))) {
        return { done: [{ source: entry.source, marketName, plugin, tool: each, action: clickGoes(what) === 'out' ? 'plugin-off' : 'install', report: { tool: each, outcome: 'held', message: why!, runs: [] } }], before: before ?? null, back: [] };
      }
      // A tool's refusal of this marketplace is said once, where its state is (pluginstatus.ts blocked), not on every click.
      if (why && why !== entry.refusedBy?.[each]) held.push({ source: entry.source, marketName, plugin, tool: each, action: clickGoes(what) === 'out' ? 'plugin-off' : 'install', report: { tool: each, outcome: 'held', message: why, runs: [] } });
    }
    // The plugin's Off, by its switch or an untick of the last tool it is in (turnedEntry), reaches its items placed alone too: they
    // turn Off with the rest, by the same run (PluginEntry `alone`).
    const offAll = what === 'off' || (what === 'keep-out' && !after.on && !!before?.on);
    if (offAll) itemsIn.push(...aloneTools(after.alone).filter(each => shown.tools.includes(each) && !itemsIn.includes(each)));
    // A scope also reaches existing links when the only change concerns a tool not managed yet.
    // Preserve standalone individual items in whole-plugin-blocked native tools outside explicit removal / Off.
    const excluded = after.except;
    const blockedNative = scope
      ? shown.tools.filter(each => takesPlugins(each) && !switchedTools[each]?.takes && switchedTools[each]?.has !== 'whole')
      : [];
    const itemScope = scope ? {
      out: excluded.filter(each => !blockedNative.includes(each)),
      added: (before?.except.filter(each => !excluded.includes(each)) ?? []).filter(each => !blockedNative.includes(each)),
      wasOn: !!before?.on,
      itemExcept: before?.itemExcept,
    } : undefined;
    if (itemScope && entry.items?.[plugin]) {
      for (const each of shown.tools) {
        if (itemsIn.includes(each) || blockedNative.includes(each) || (takesPlugins(each) && !after.alone?.[each])) continue;
        if (itemScope.out.includes(each) && !before?.except.includes(each) || itemScope.added.includes(each)
          || after.alone?.[each] && itemScope.out.includes(each)) itemsIn.push(each);
      }
      if (!itemsIn.length) {
        const linked = itemTools(shown.tools).find(each => !excluded.includes(each));
        if (linked) itemsIn.push(linked);
      }
    }
    // Written onto the record as it is then, so what a check wrote while this click was reading (a tool joining) stays. Put only's
    // waits for its item to be in its tool (below).
    const written = after !== before && !checked ? await changeRecord(shown.home, now => withEntry(now, source, plugin, after), known.record) : undefined;
    const ran = ops.length ? await runPlan(ops, ownApi, String(home)) : { done: [] as PluginDone[] };
    // Uninstall's Undo puts it back as it was: the marketplace's copy installed (what the uninstall deleted with it staying deleted:
    // `deleted`), then turned off again where it was off; none where it can't be installed again (cantInstallAgain).
    const reversed = reverse(ran.done), copy = tool ? stateOf(entry, plugin, tool) : undefined, was = copy?.state === 'installed' ? copy : undefined;
    if (what === 'uninstall' && was?.ownSettings) for (const step of ran.done) if (step.action === 'remove' && step.report.changed) step.deleted = was.ownSettings;
    const reinstall = reversed.map(op => ({ ...op, ...(was?.ownSettings ? { deleted: was.ownSettings } : {}), ...(isText(was?.version, 200) ? { wasVersion: was.version } : {}) }));
    const offAgain = was?.off ? reversed.map(op => ({ ...op, action: 'plugin-off' as const })) : [];
    const back = what !== 'uninstall' ? reversed : cantInstallAgain(entry, plugin) ? [] : [...reinstall, ...offAgain];
    // Pi, OpenCode and Antigravity: its items (pluginlibrary.ts).
    // An untick that leaves the plugin Off takes its items there as Off does: each item's `except` stays for its next On.
    const put = checked ? { only: only!, files: checked.files } : undefined;
    const catalogFresh = what === 'on' && !tool && !only && !before;
    const autoCleanup = what === 'let-in' && !!tool && (!!only || !takesPlugins(tool));
    const freshEligible = catalogFresh || autoCleanup;
    // A click that adds to one tool (a box ticked for it: a line's Put its <kinds> here, Put all of its items here or Put only, the
    // box on a plugin's page) or is that tool's own Off writes in that tool alone, its Undo too; Sync brings other tools' copies along.
    const heldTo = tool && (what === 'let-in' || what === 'tool-off') ? tool : undefined;
    // Even without a managed items tool, the Library must remember the scope for the next tool.
    const editLinks = !!itemScope && !!entry.items?.[plugin];
    const itemTurn = offAll || (what === 'keep-out' && !after.on) ? 'off' : what;
    const items = (itemsIn.length || editLinks) && !ran.stopped
      ? await turnItems(entry.source, marketName, after, itemTurn, itemsIn, put, freshEligible, heldTo, itemScope) : undefined;
    // Put only whose item didn't land in its tool changes nothing: what its run did is put back (and proven transient rows settled locally),
    // and its entry isn't recorded. What couldn't be put back stays the click's: its entry recorded, its Undo offered, and why said.
    const hasCreated = freshEligible && !!items?.created?.length && !!items?.back;
    const createdToken = hasCreated && !collectFresh ? randomUUID() : undefined;
    const itemsOp = { source: entry.source, marketName, plugin, tool: itemsIn[0] ?? shown.tools[0]!, action: 'items-back' as const,
      items: items?.back ?? [], ...(itemsIn.length ? { tools: itemsIn } : {}), ...(put ? { alone: true as const } : {}),
      ...(what === 'tool-off' ? { toolOff: true as const } : {}), ...(heldTo ? { writeIn: heldTo } : {}), ...(createdToken ? { created: createdToken } : {}) };
    if (put && tool && !items?.done.some(step => step.tool === tool && succeeded(step.report))) {
      const share = host.share?.();
      const localCandidates: FreshCandidate[] | undefined = hasCreated ? items!.created!.map(initial => ({ initial, phase: 'pending' })) : undefined;
      const cleanShare = share ? { ...share, kept: undefined } : undefined;
      const preCheck = localCandidates && cleanShare ? await verifyFreshBeforeUndo(cleanShare, localCandidates, itemsOp) : undefined;
      if (preCheck?.problem) {
        await changeRecord(shown.home, now => withEntry(now, source, plugin, after), known.record);
        if (collectFresh && localCandidates?.length) collectFresh.push(...localCandidates);
        const failBack: PluginOp[] = [itemsOp];
        if (createdToken && localCandidates?.length) {
          failBack.push(registerCleanup(createdToken, String(home), entry.source, marketName, plugin, tool, after.id, before ?? null, [itemsOp], localCandidates));
        }
        const failDone: PluginDone = { ...itemsOp, report: { tool, outcome: 'failed', message: preCheck.problem, runs: [], changed: false } };
        return { done: [...items?.done ?? [], failDone], before: before ?? null, back: failBack, stopped: preCheck.problem };
      }
      const beforeHist = localCandidates && cleanShare ? await readUndoHistory(cleanShare) : undefined;
      // With the entry as the run had it, so a copy placed alone is the library's to take out again (plugins.ts pluginHolds).
      const cleanup = items?.back && share ? await itemsBack({ ...share, extraPlugin: after, kept: undefined }, (await host.read()).tools, after.id, items.back, itemsOp, [tool], tool, localCandidates) : undefined;
      if (localCandidates && cleanShare) await noteUndoHistory(cleanShare, localCandidates, beforeHist);
      const stuck = cleanup && (cleanup.stopped || cleanup.done.some(step => step.report.outcome === 'failed'));
      if (stuck) {
        await changeRecord(shown.home, now => withEntry(now, source, plugin, after), known.record);
        if (collectFresh && localCandidates?.length) collectFresh.push(...localCandidates);
        const failBack: PluginOp[] = [itemsOp];
        if (createdToken && localCandidates?.length) {
          failBack.push(registerCleanup(createdToken, String(home), entry.source, marketName, plugin, tool, after.id, before ?? null, [itemsOp], localCandidates));
        }
        const ended = cleanup?.stopped ?? items?.stopped;
        return { done: [...items?.done ?? [], ...cleanup.done], before: before ?? null, back: failBack, ...(ended ? { stopped: ended } : {}) };
      }
      // Put back whole: the keep-outs as before the click too, as its Undo leaves them (pluginlibrary.ts placedBack), and settle proven transient rows locally.
      if (items?.back && cleanShare) await placedBack(cleanShare, after.id, items.back, tool, cleanup?.skipped);
      let localCleanFail: PluginDone | undefined, localCleanOp: PluginOp | undefined;
      if (localCandidates?.length && cleanShare) {
        const cleaned = await cleanupFreshItems(cleanShare, (await host.read()).tools, localCandidates);
        if (cleaned.stopped || cleaned.failed) {
          const unsettled = localCandidates.filter(c => c.phase === 'pending' || c.phase === 'eligible');
          if (collectFresh && unsettled.length) collectFresh.push(...unsettled);
          else if (createdToken && unsettled.length) {
            localCleanOp = registerCleanup(createdToken, String(home), entry.source, marketName, plugin, tool, after.id, before ?? null, [itemsOp], unsettled, []);
            localCleanFail = { ...localCleanOp, report: { tool, outcome: 'failed', message: cleaned.stopped ?? cleaned.failed!, runs: [], changed: cleaned.removed > 0 } };
          }
        }
      }
      const ended = cleanup?.stopped ?? items?.stopped;
      return { done: [...items?.done ?? [], ...(localCleanFail ? [localCleanFail] : [])], before: before ?? null, back: localCleanOp ? [localCleanOp] : [], ...(ended ? { stopped: ended } : {}) };
    }
    let putWritten: PluginRecord | undefined;
    let saveError: string | undefined;
    if (put && after !== before) {
      try { putWritten = await changeRecord(shown.home, now => withEntry(now, source, plugin, after), known.record); }
      catch (error) { saveError = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`; }
    }
    // Once its items are as the run left them: what an Off from a tool's own page kept out of its tool is marked on the entry
    // (PluginEntry keptOut); the plugin's On, which lets them back (pluginlibrary.ts clickOn), and a tick of that tool clear it.
    // Applied to the current record on disk so cleared `alone` marks from `promote` are never overwritten by a pre-promote snapshot.
    const addKept = what === 'tool-off' && items?.kept?.length ? items.kept : undefined;
    const clearKept = (what === 'on' && !!after.keptOut) || (what === 'let-in' && !only && !!tool && !!after.keptOut?.[tool]);
    if (!saveError && (addKept || clearKept)) {
      try {
        await changeRecord(shown.home, now => {
          const cur = entryOf(now, source, plugin) ?? after;
          const next = addKept
            ? { ...cur, keptOut: { ...cur.keptOut, [tool!]: [...new Set([...cur.keptOut?.[tool!] ?? [], ...addKept])] } }
            : withoutKeptOut(cur, what === 'let-in' ? tool : undefined);
          return withEntry(now, source, plugin, next);
        });
      } catch (error) {
        saveError = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    // Whether the entry on disk changed, from the record each write was made on: a write never made changes nothing.
    const wrote = written ?? putWritten, recorded = wrote && JSON.stringify(entryOf(wrote, source, plugin)) !== JSON.stringify(after) ? { recorded: true as const } : {};
    if (items?.back) back.push(itemsOp);
    if (collectFresh && items?.created?.length) collectFresh.push(...items.created.map(initial => ({ initial, phase: 'pending' as const })));
    if (createdToken && items?.created?.length) {
      const cleanOp = registerCleanup(createdToken, String(home), entry.source, marketName, plugin, itemsOp.tool, after.id, before ?? null, back, items.created.map(initial => ({ initial, phase: 'pending' })), back, autoCleanup);
      if (autoCleanup) back.push(cleanOp);
    }
    if (recorded.recorded) host.changed?.(source, plugin, []);
    const ended = ran.stopped ?? items?.stopped ?? saveError;
    return { done: [...ran.done, ...(items?.done ?? []), ...held], before: before ?? null, back, ...recorded, ...(ended ? { stopped: ended } : {}) };
  }

  /** Resolves and validates native-tool targets for `place-items` and `remove-items` (single native tool or unique native scope). */
  function nativeBatchTargets(tool: HarnessId | undefined, scope?: PluginScope): HarnessId[] | undefined {
    if (tool !== undefined) return takesPlugins(tool) && scope === undefined ? [tool] : undefined;
    if (!Array.isArray(scope) || !scope.length || new Set(scope).size !== scope.length) return undefined;
    return scope.every(each => takesPlugins(each)) ? [...scope] : undefined;
  }

  const reviewChanged = async (source: string, plugin: string, reviewed: string) =>
    (await readDetail(source, plugin, true, false))?.reviewRevision !== reviewed;
  const reviewAgain = (): PluginTurnResult => ({ changed: true, stopped: 'The plugin changed. Review its items again. Nothing was added.', done: [] });

  /**
   * Standalone placement of compatible items in one reviewed tool or blocked native tools, or one skill in all requested tools:
   * reads offered items once (`offeredFrom`), classifies every part per target tool against live disk/Library state
   * (never raw manifest counts), skips personal/other-source conflicts and incompatible items, verifies landing before
   * updating `plugins.json`, and returns reverse-ordered Undo ops plus guarded fresh-item cleanup.
   */
  async function placeItems(source: string, plugin: string, home: unknown, targets: HarnessId[] | undefined, skill?: string, reviewed?: string): Promise<PluginTurnResult> {
    if (!targets) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    const stopped = await guard(home, targets);
    if (stopped) return { stopped, done: [] };
    const { view: shown, known } = await look(false, undefined, source, undefined, false, true);
    if (shown.switchProblem || !known.record) return { stopped: shown.switchProblem ?? 'The plugins record isn’t there. Nothing was changed.', done: [] };
    const entry = shown.marketplaces.find(candidate => engine.sameSource(candidate.source, source));
    const listed = entry?.plugins.find(candidate => candidate.name === plugin);
    if (!entry || !listed || targets.some(each => !shown.tools.includes(each))) {
      return { stopped: 'It is no longer listed here, so nothing was changed. Read the page again.', done: [] };
    }
    if ((skill || reviewed) && !known.partsKnown) return { stopped: shown.partsWait ?? firstReadWaits([], false), done: [] };
    if (waitsToMove(entry, plugin)) {
      return { stopped: 'Wait for this plugin’s earlier parts to finish moving first. Nothing was changed.', done: [] };
    }
    if (entry.stale || entry.problem || listed.gone || cantInstallAgain(entry, plugin)) {
      return { stopped: entry.problem ? `${entry.problem} Nothing was changed.` : 'The plugin source is unavailable. Nothing changed.', done: [] };
    }
    const before = entryOf(known.record, source, plugin);
    const marketName = entry.name || before?.marketName || '';
    const heldDone: PluginDone[] = [];
    const eligibleTools: HarnessId[] = [];
    for (const each of targets) {
      if (known.unknown.includes(each)) {
        heldDone.push({ source: entry.source, marketName, plugin, tool: each, action: 'install-items', report: { tool: each, outcome: 'held', message: recordUnread(each), runs: [], changed: false } });
        continue;
      }
      const st = stateOf(entry, plugin, each);
      if (st.state !== 'not-installed') {
        const why = st.state === 'installed'
          ? `${toolName(each)} already has ${plugin} installed${st.off ? ', turned off there' : ''}.`
          : st.state === 'not-known' ? `${toolName(each)} lists ${plugin}, but its files can’t be confirmed there (${st.reason.replace(/\.$/, '')}).`
            : st.reason;
        heldDone.push({ source: entry.source, marketName, plugin, tool: each, action: 'install-items', report: { tool: each, outcome: 'held', message: why, runs: [], changed: false } });
        continue;
      }
      if (skill || !takesPlugins(each)) { eligibleTools.push(each); continue; }
      const blk = blocked(shown, entry, each);
      const unavail = unavailable(shown, entry, plugin, each);
      if (!blk || unavail !== blk) {
        const why = !blk
          ? `${toolName(each)} can install ${plugin} whole; use its plugin switch instead.`
          : unavail ?? blk;
        heldDone.push({ source: entry.source, marketName, plugin, tool: each, action: 'install-items', report: { tool: each, outcome: 'held', message: why, runs: [], changed: false } });
        continue;
      }
      eligibleTools.push(each);
    }
    if (!eligibleTools.length) return { done: heldDone, before: before ?? null, back: [] };

    const files = await parseItems(await itemFiles(await context(), entry.source, plugin), plugin);
    if (!files.files || !files.parsed) return { stopped: files.problem ? `${files.problem} Nothing was changed.` : 'Its files can’t be read. Nothing was changed.', done: [] };
    const offered = await offeredFrom(files.files, skill ? {
      skill: { items: files.parsed.skill.items.filter(item => item.key === skill) }, agent: { items: [] }, mcp: { items: [] },
    } : files.parsed);
    if (reviewed !== undefined && await reviewChanged(source, plugin, reviewed)) return reviewAgain();
    const share = host.share?.();
    if (!share) return { stopped: 'That doesn’t apply to this plugin now, so nothing was changed. Read the page again.', done: [] };
    if (skill) {
      const part = offered[0];
      if (offered.length !== 1 || !part || part.unreadable || part.leftOut) return { stopped: `${skill} can’t be read from ${plugin} now. Nothing changed.`, done: [] };
      // Disk.switchedOff knows copies already on disk. A tool can also disable a name or path before its first copy.
      const shape = await readShape(join(files.files.folder, part.path));
      for (const each of eligibleTools) {
        const target = { folder: part.name, name: shape?.name ?? part.name, skillFile: join(rootOf(share, each), part.name, 'SKILL.md') };
        if (isDisabled(share, await readSwitchFile(share, each), target)) {
          part.cannot = { ...part.cannot, [each]: `${toolName(each)}’s own settings keep it off` };
        }
      }
    }

    const fresh = () => newEntry(entry.source, marketName, plugin, false);
    const explicit = !!skill || eligibleTools.some(each => !takesPlugins(each));
    const baseEntry = before ?? (explicit ? initialPlacement(fresh(), shown, entry) : fresh());

    const ran = await runBatchAlone(share, shown.tools, baseEntry, eligibleTools, offered, files, { source: entry.source, marketName, plugin, action: 'install-items' }, !!skill);
    for (const told of ran.notices) host.notices?.(told.kind, told.notices);
    if (!ran.anyLanded || !ran.entry) {
      return { done: [...ran.done, ...heldDone], before: before ?? null, back: [], ...(ran.stopped ? { stopped: ran.stopped } : {}) };
    }

    if (explicit) {
      // Only landed copies earn a mark. A skipped destination never becomes owed to the next sync.
      for (const { tool: each } of ran.backOps.toReversed()) {
        ran.entry = placedEntry(ran.entry, each, skill ? { kind: 'skill', key: skill } : undefined);
      }
    }
    let written: PluginRecord | undefined;
    let saveError: string | undefined;
    try { written = await changeRecord(shown.home, now => withEntry(now, source, plugin, ran.entry!), known.record); }
    catch (error) { saveError = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`; }
    const recorded = written && JSON.stringify(entryOf(written, source, plugin)) !== JSON.stringify(ran.entry) ? { recorded: true as const } : {};
    let back: PluginOp[] = ran.backOps;
    if (ran.created.length && ran.backOps.length) {
      const token = randomUUID();
      const issuedOps = ran.backOps.map(op => ({ ...op, created: token }));
      const cleanOp = registerCleanup(token, String(home), entry.source, marketName, plugin, issuedOps[0]!.tool, ran.entry.id, before ?? null, issuedOps, ran.created.map(initial => ({ initial, phase: 'pending' })), issuedOps, true);
      back = [...issuedOps, cleanOp];
    }
    if (recorded.recorded) host.changed?.(source, plugin, []);
    const ended = ran.stopped ?? saveError;
    return { done: [...ran.done, ...heldDone], before: before ?? null, back, ...recorded, ...(ended ? { stopped: ended } : {}) };
  }

  /**
   * Batch standalone removal (`remove-items`) for one or more native plugin tools in one turn:
   * strictly local & unsaved preflight, removes only active plugin-owned standalone (`alone`) items in the requested
   * tools while preserving personal copies and other tools, and returns reverse-ordered Undo ops.
   */
  async function removeItems(source: string, plugin: string, tool: HarnessId | undefined, home: unknown, scope?: PluginScope): Promise<PluginTurnResult> {
    const targets = nativeBatchTargets(tool, scope);
    if (!targets) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    const stopped = await guard(home, targets);
    if (stopped) return { stopped, done: [] };
    const { view: shown, known } = await look(false, undefined, source, undefined, true, true);
    if (shown.switchProblem || !known.record) return { stopped: shown.switchProblem ?? 'The plugins record isn’t there. Nothing was changed.', done: [] };
    const entry = shown.marketplaces.find(candidate => engine.sameSource(candidate.source, source));
    const listed = entry?.plugins.find(candidate => candidate.name === plugin);
    if (!entry || !listed || targets.some(each => !shown.tools.includes(each))) {
      return { stopped: 'It is no longer listed here, so nothing was changed. Read the page again.', done: [] };
    }
    const before = entryOf(known.record, source, plugin);
    const marketName = entry.name || before?.marketName || '';
    const heldDone: PluginDone[] = [];
    const eligibleTools: HarnessId[] = [];
    for (const each of targets) {
      if (known.unknown.includes(each)) {
        heldDone.push({ source: entry.source, marketName, plugin, tool: each, action: 'remove-items', report: { tool: each, outcome: 'held', message: recordUnread(each), runs: [], changed: false } });
        continue;
      }
      const st = stateOf(entry, plugin, each);
      if (st.state !== 'not-installed') {
        const why = st.state === 'installed'
          ? `${toolName(each)} has ${plugin} installed whole${st.off ? ', turned off there' : ''}.`
          : st.state === 'not-known' ? `${toolName(each)} lists ${plugin}, but its files can’t be confirmed there (${st.reason.replace(/\.$/, '')}).`
            : st.reason;
        heldDone.push({ source: entry.source, marketName, plugin, tool: each, action: 'remove-items', report: { tool: each, outcome: 'held', message: why, runs: [], changed: false } });
        continue;
      }
      eligibleTools.push(each);
    }
    if (!eligibleTools.length) return { done: heldDone, before: before ?? null, back: [] };
    if (!before || eligibleTools.every(each => !(before.alone?.[each]?.length))) {
      return {
        done: [...eligibleTools.map(each => ({
          source: entry.source, marketName, plugin, tool: each, action: 'remove-items' as const,
          report: { tool: each, outcome: 'uninstalled' as const, message: `No standalone items of ${plugin} are in ${toolName(each)}.`, runs: [], changed: false },
        })), ...heldDone],
        before: before ?? null,
        back: [],
      };
    }
    const share = host.share?.();
    if (!share) return { stopped: 'That doesn’t apply to this plugin now, so nothing was changed. Read the page again.', done: [] };
    const ran = await removeBatchAlone(share, shown.tools, before, eligibleTools, { source: entry.source, marketName, plugin, action: 'remove-items' });
    for (const told of ran.notices) host.notices?.(told.kind, told.notices);
    return { done: [...ran.done, ...heldDone], before, back: ran.backOps, ...(ran.stopped ? { stopped: ran.stopped } : {}) };
  }

  /**
   * Take a plugin apart in Claude Code for one skill (`keep`): first `turn(..., 'uninstall', 'claude-cli')` (recording the
   * entry before uninstalling and restoring it only if uninstall wrote it and then failed), then `turn(..., 'let-in',
   * 'claude-cli', home, part)` for each other enabled eligible offered part (skills, agents, MCP servers). Preflight uses
   * local-only, unsaved reads and defers format-2 sync-record migration so preflight and confirmation-drift refusals
   * (including the options/version recheck on nested uninstall's own reread) write no files, records, or Git fetches; once
   * uninstall succeeds, any placement failure or record-save error returns all accumulated placement reversals alongside the reinstall op.
   */
  async function takeApart(source: string, plugin: string, tool: HarnessId | undefined, home: unknown, keep?: Pick<YourName, 'kind' | 'key'>, confirm?: TakeApartConfirm): Promise<PluginTurnResult> {
    if (tool !== 'claude-cli' || !keep || keep.kind !== 'skill' || !isText(keep.key, 300) || itemKey(keep.key) !== keep.key || (confirm !== undefined && !isTakeApartConfirm(confirm))) {
      return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    }
    const stopped = await guard(home, ['claude-cli'], false);
    if (stopped) return { stopped, done: [] };
    const CANNOT = 'It can’t be taken apart now, so nothing was changed. Read the page again.';
    const { view: shown, known } = await look(false, undefined, source, undefined, true, true);
    if (shown.switchProblem || !known.record) return { stopped: shown.switchProblem ?? 'The plugins record isn’t there. Nothing was changed.', done: [] };
    if (known.unknown.includes('claude-cli')) return { stopped: recordUnread('claude-cli'), done: [] };
    if (!known.partsKnown) return { stopped: shown.partsWait ?? CANNOT, done: [] };
    const entry = shown.marketplaces.find(candidate => engine.sameSource(candidate.source, source));
    const listed = entry?.plugins.find(candidate => candidate.name === plugin);
    if (!entry || !listed || entry.problem || !shown.tools.includes('claude-cli') || waitsToMove(entry, plugin)) {
      return { stopped: entry?.problem ? `${entry.problem} Nothing was changed.` : CANNOT, done: [] };
    }
    const state = stateOf(entry, plugin, 'claude-cli');
    if (state.state !== 'installed' || state.off || state.directory || !uninstallsWhole(entry, plugin, 'claude-cli') || cantInstallAgain(entry, plugin)) {
      return { stopped: CANNOT, done: [] };
    }
    const ctx: engine.PluginContext = { ...(await context()), reads: new Map() };
    const { catalog } = await catalogFor(ctx, entry.source, { counts: false, local: true });
    const catItem = catalog?.plugins.find(each => each.name === plugin);
    if (!catalog?.root || !catItem) return { stopped: CANNOT, done: [] };
    const [installed, claudeCopies] = await Promise.all([
      installedContents('claude-cli', state.path, catItem.entry ?? {}, !!catItem.isMarketplaceRoot),
      engine.installedCopies(ctx, 'claude-cli').catch(() => undefined),
    ]);
    const claudeCopy = claudeCopies?.find(each => each.plugin === plugin && each.marketplace === entry.name);
    const partSwitchesUnavailable = !claudeCopy || !!claudeCopy.partSwitchesHeld || !claudeCopy.contents;
    if (installed.unread?.includes('skill') || !installed.skills.some(part => installedPartKey('skill', part.path, plugin) === keep.key)) {
      return { stopped: CANNOT, done: [] };
    }
    const where = await locate(ctx, catalog.root, catItem, true);
    if ('problem' in where) return { stopped: where.problem ? `${where.problem} Nothing was changed.` : CANNOT, done: [] };
    const readAs: ReadAs = catalog.codexOnly ? { mcpCodexOnly: true } : {};
    const pluginFileSet = await pluginFiles(where.folder, where.entry, where.root, readAs).catch(() => undefined);
    const files = pluginFileSet ? await parseItems({ files: pluginFileSet, commitAt: catalog.fetchedAt ?? '' }, plugin) : { commitAt: '', problem: 'Its files can’t be read.' };
    if (!files.files || !files.parsed || !holdsItem(files, keep)) return { stopped: files.problem ? `${files.problem} Nothing was changed.` : CANNOT, done: [] };
    const offered = await offeredFrom(files.files, files.parsed);
    if (!offered.some(part => part.kind === 'skill' && part.key === keep.key && !part.unreadable && !part.leftOut && !part.cannot?.['claude-cli'])) {
      return { stopped: CANNOT, done: [] };
    }
    const share = host.share?.();
    if (!share) return { stopped: CANNOT, done: [] };
    const looks = await lookAtKinds({ ...share, kept: undefined }, shown.tools);
    const kindLookOf = (kind: ItemKind) => looks.find(each => each.kind.kind.kind === kind)!;
    const skillKindLook = kindLookOf('skill'), skillLook = skillKindLook.look;
    if (skillKindLook.problem) return { stopped: `${skillKindLook.problem} Nothing was changed.`, done: [] };
    const keepUnseen = unseenIn(skillLook.disk, 'claude-cli', keep.key);
    if (keepUnseen) return { stopped: `${keepUnseen} Nothing was changed.`, done: [] };
    if (hasStandaloneCopy(skillLook, keep.key, 'claude-cli')) {
      return { stopped: `${keep.key} already has its own copy in Claude Code, so taking ${plugin} apart wouldn’t turn it off there. Nothing was changed.`, done: [] };
    }
    const before = entryOf(known.record, entry.source, plugin);
    const offInstall = { serversOff: claudeCopy?.serversOff, agentsOff: claudeCopy?.agentsOff, skillsOff: state.skillsOff?.map(each => each.skill) } as InstalledPlugin;
    const isOff = (part: { kind: PartKind; name: string; key?: string }) =>
      itemOffNow(offInstall, { kind: part.kind, name: part.name }) || (!!part.key && itemOffNow(offInstall, { kind: part.kind, name: part.key }));
    const siblings = takeApartSiblings(offered, keep.key, part => {
      const kindLook = kindLookOf(part.kind), diskLook = kindLook.look;
      const item = diskLook.library.items[part.key], inLib = item && !item.deleted ? item : undefined;
      return {
        off: isOff(part),
        unseen: !!kindLook.problem || !!unseenIn(diskLook.disk, 'claude-cli', part.key) || (part.kind !== 'skill' && partSwitchesUnavailable),
        personal: hasPersonalCopy(diskLook, part.key, 'claude-cli', before?.id) || !!diskLook.disk.outside?.get(part.key)?.['claude-cli'] || (!!inLib && !inLib.source),
        otherOwned: !!inLib && !!inLib.source && (!before?.id || inLib.source !== before.id),
      };
    });
    if (!siblings.placed.length) return { stopped: `${plugin} has no other parts that can be put back alone in Claude Code, so nothing was changed.`, done: [] };
    if (confirm) {
      const offeredShown = await pluginDetail(where.folder, where.entry, where.root, !!catItem.folder && !!catItem.isMarketplaceRoot, readAs);
      const installedCopy: InstalledCopy = {
        skills: installed.skills, commands: installed.commands, agents: installed.agents, instructions: installed.instructions,
        hooks: installed.hooks, ...(installed.hooksUnread?.length ? { hooksUnread: installed.hooksUnread } : {}),
        mcpServers: installed.mcpServers, lspServers: installed.lspServers,
        ...(installed.outputStyles?.length ? { outputStyles: installed.outputStyles } : {}),
        version: state.version, ...(installed.unread ? { unread: installed.unread } : {}),
        ...(state.ownSettings ? { ownSettings: state.ownSettings } : {}),
      };
      const detailLocal: PluginDetail = { ...offeredShown, offeredItems: offered, installed: { 'claude-cli': installedCopy } };
      const { stoppedCannot, installedOnly } = installedStoppedParts(installedCopy, plugin, keep.key, offered, siblings.cannotPlace, isOff);
      const currentConfirm = takeApartConfirm({
        placed: siblings.placed, cannotPlace: stoppedCannot, installedOnly,
        hooks: installed.hooks.length, hooksUnread: !!installed.hooksUnread?.length, commands: installed.commands.length,
        lspServers: installed.lspServers, outputStyles: (installed.outputStyles ?? []).map(part => part.name),
        uninstall: uninstallFacts(entry, listed, 'claude-cli', detailLocal),
      });
      if (!sameTakeApartConfirm(confirm, currentConfirm)) {
        return { stopped: `What taking ${plugin} apart would do changed since this was read, so nothing was changed.`, changed: true, done: [] };
      }
    }
    const removed = await turn(entry.source, plugin, 'uninstall', 'claude-cli', home, undefined, confirm);
    if (removed.stopped || !removed.done.some(step => step.action === 'remove' && step.tool === 'claude-cli' && succeeded(step.report))) {
      if (removed.recorded) await changeRecord(shown.home, now => withEntry(now, entry.source, plugin, removed.before ?? undefined));
      return { done: removed.done, before: removed.before ?? null, back: [], ...(removed.stopped ? { stopped: removed.stopped } : {}), ...(removed.changed ? { changed: true as const } : {}) };
    }
    const done: PluginDone[] = [...removed.done], aloneOps: PluginOp[] = [], collectedFresh: FreshCandidate[] = [];
    const marketName = entry.name || removed.before?.marketName || '';
    let firstStop: string | undefined;
    for (const part of siblings.placed) {
      let placed: PluginTurnResult;
      try {
        placed = await turnInternal(entry.source, plugin, 'let-in', 'claude-cli', home, { kind: part.kind, key: part.key }, undefined, collectedFresh);
      } catch (error) {
        const msg = `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}`;
        firstStop ??= msg;
        done.push({ source: entry.source, marketName, plugin, tool: 'claude-cli', action: 'install-items', part: { kind: part.kind, name: part.name }, report: { tool: 'claude-cli', outcome: 'failed', message: msg, runs: [] } });
        break;
      }
      for (const step of placed.done) done.push({ ...step, part: { kind: part.kind, name: part.name } });
      for (const op of placed.back ?? []) aloneOps.push(op);
      if (placed.stopped) {
        firstStop ??= placed.stopped;
        if (!placed.done.length) {
          done.push({ source: entry.source, marketName, plugin, tool: 'claude-cli', action: 'install-items', part: { kind: part.kind, name: part.name }, report: { tool: 'claude-cli', outcome: 'failed', message: placed.stopped, runs: [] } });
        }
        if (placed.done.some(step => succeeded(step.report)) || await guard(home, ['claude-cli'])) break;
      }
    }
    const merged = mergeAloneBack(aloneOps);
    const uniqueCandidates = [...new Map(collectedFresh.map(cand => [aloneId(cand.initial.kind, cand.initial.key), cand])).values()]
      .filter(cand => cand.phase === 'eligible' || !!merged?.items?.some(st => st.kind === cand.initial.kind && st.key === cand.initial.key && !st.entry && !st.on && st.unplaced));
    let back: PluginOp[] = [...(merged ? [merged] : []), ...(removed.back ?? [])];
    if (uniqueCandidates.length) {
      const token = randomUUID();
      const issuedOps: PluginOp[] = [...(merged ? [{ ...merged, created: token }] : []), ...(removed.back ?? [])];
      back = [...issuedOps, registerCleanup(token, String(home), entry.source, marketName, plugin, 'claude-cli', uniqueCandidates[0]!.initial.pluginId, removed.before ?? null, issuedOps, uniqueCandidates)];
    }
    return { done, before: removed.before ?? null, back, ...(removed.recorded ? { recorded: true as const } : {}), ...(siblings.yours.length ? { yours: siblings.yours } : {}), ...(firstStop ? { stopped: firstStop } : {}) };
  }

  /** Merges sequential `alone` items-back ops in placement order into one op, keeping earliest snapshots and OR-ing `placedIn`. */
  function mergeAloneBack(ops: readonly PluginOp[]): PluginOp | undefined {
    if (!ops.length) return undefined;
    const merged = new Map<string, ItemState>();
    for (const op of ops) {
      for (const state of op.items ?? []) {
        const key = `${state.kind}:${state.key}`, prev = merged.get(key);
        merged.set(key, prev ? { ...prev, ...(state.placedIn ? { placedIn: state.placedIn } : {}) } : { ...state });
      }
    }
    return { ...ops[0]!, items: [...merged.values()] };
  }

  /** Strips settled `alone` items-back ops' `placedIn` entries from a `PluginEntry` so sync never re-writes already-removed copies before an Undo retry. */
  function withoutAloneItems(entry: PluginEntry, ops: readonly PluginOp[]): PluginEntry {
    if (!entry.alone) return entry;
    const alone = { ...entry.alone };
    for (const op of ops) {
      const drop = new Set((op.items ?? []).filter(s => s.placedIn === op.tool).map(s => aloneId(s.kind, s.key)));
      const kept = (alone[op.tool] ?? []).filter(id => !drop.has(id));
      if (kept.length) alone[op.tool] = kept; else delete alone[op.tool];
    }
    const { alone: _old, ...rest } = entry;
    return Object.keys(alone).length ? { ...rest, alone } : rest;
  }

  /** Keep confirmed active installations, without making a tool that joins later a destination for the plugin. */
  function initialPlacement(base: PluginEntry, shown: PluginsView, entry: MarketplaceView): PluginEntry {
    const active = shown.tools.filter(each => {
      const copy = stateOf(entry, base.plugin, each);
      return copy.state === 'installed' && !copy.off;
    });
    return { ...base, on: !!active.length, except: harnessIds.filter(tool => !active.includes(tool)) };
  }

  /** Native tools own a standalone item. Items-only tools follow their selection unless the whole set was requested. */
  function placedEntry(base: PluginEntry, tool: HarnessId, only?: Pick<YourName, 'kind' | 'key'>): PluginEntry {
    if (takesPlugins(tool)) return withAlone({ ...base, except: wantedIn(base, tool) ? [...base.except, tool] : base.except }, tool, only!);
    const next = { ...base, on: true, except: (base.on ? base.except : harnessIds).filter(other => other !== tool) };
    if (!only) return withoutKeptOut(withoutSelective(next, tool), tool);
    return wantedIn(base, tool) ? next : withSelective(next, tool);
  }
  /** Why an item can't be put alone in `tool` for what the tool has of the plugin (`state`), if it can't: anything but not installed. */
  const heldAlone = (state: InstallState, tool: HarnessId, plugin: string, key: string) => {
    const there = state.state === 'installed' ? `${toolName(tool)} has ${plugin} installed${state.off ? ', turned off there' : ''}, so ${key} comes with it there.`
      : state.state === 'not-known' ? `${toolName(tool)} lists ${plugin}, but its files can’t be confirmed there (${state.reason.replace(/\.$/, '')}), so ${key} isn’t put there alone.`
        : state.state === 'held' ? `${state.reason.replace(/\.$/, '')}, so ${key} isn’t put there alone.` : undefined;
    return there && `${there} Nothing was changed.`;
  };

  /**
   * A turn's part in the tools that take no plugins (`tools`), as pluginlibrary.ts ItemsAsk says. Its notices go to their pages.
   * `put`: Put only's one item, with the plugin's files it was checked against (turn), which this run reads. `writeIn`: the one
   * tool it writes in (turn's `heldTo`).
   */
  async function turnItems(source: string, marketName: string, entry: PluginEntry, what: PluginTurn, tools: HarnessId[], put?: { only: Pick<YourName, 'kind' | 'key'>; files: ItemFiles }, fresh = false, writeIn?: HarnessId, scope?: Extract<ItemsAsk, { into: HarnessId[] }>['scope']) {
    const share = host.share?.();
    if (!share) return undefined;
    const goes = clickGoes(what) === 'in', op = { source, marketName, plugin: entry.plugin, action: goes ? 'install-items' as const : 'remove-items' as const };
    // Off from a tool's own page (`tool-off`) takes its items Off only where the plugin goes Off with it, and never beyond its tool.
    const off = what === 'off' || (what === 'tool-off' && !entry.on), own = what === 'tool-off';
    const held = writeIn ? { writeIn } : {};
    const ask: ItemsAsk = goes ? { into: tools, on: true, ...(scope ? { scope } : {}), ...(what === 'let-in' ? { letIn: true as const } : {}), ...(fresh ? { fresh: true as const } : {}), ...(put ? { only: put.only } : {}), ...held }
      : { outOf: tools, ...(off ? { off: true as const } : {}), ...(own ? { toolOff: true as const } : {}), ...held };
    const ran = await runItems(share, (await host.read()).tools, entry, ask, goes ? put?.files ?? await itemFiles(await context(), source, entry.plugin) : { commitAt: '' }, op);
    for (const told of ran.notices) host.notices?.(told.kind, told.notices);
    return ran;
  }

  /**
   * Why Put only <item> here can't run (turn's `only`), if it can't, else the plugin's files with its items read once (pluginlibrary.ts
   * parseItems), which the run reads: the home is the one open and lists the plugin's marketplace (asked without writing: no plugins
   * record is made and nothing is fetched for a refusal there); it is one tool's box ticked, in a tool here that holds the item's
   * kind (one that takes plugins, too: turn refuses it where the plugin is installed there); and those items hold it readable
   * (pluginlibrary.ts holdsItem). Asked before anything is written.
   */
  async function onlyRefused(home: unknown, source: string, plugin: string, what: PluginTurn, tool: HarnessId | undefined, only: Pick<YourName, 'kind' | 'key'>): Promise<{ refused: string } | { files: ItemFiles }> {
    const away = notOpen(home);
    if (away) return { refused: away };
    const tools = (await host.read()).tools;
    if (!(await listedSources(await context(), columns(tools))).known.some(item => engine.sameSource(item.source, source))) return { refused: 'It is no longer listed here, so nothing was changed. Read the page again.' };
    if (what !== 'let-in' || !tool || !holds(tool, only.kind) || !tools.includes(tool)) return { refused: `${only.key} can’t be put there alone, so nothing was changed. Read the page again.` };
    const files = await parseItems(await itemFiles(await context(), source, plugin), plugin);
    if (!holdsItem(files, only)) return { refused: `${files.problem ?? `${plugin} has no ${only.key} that can be read now`}, so nothing was changed. Read the page again.` };
    return { files };
  }

  /**
   * The Undo of a turn: the plugin's entry put back as it was (`before`; null: none), then `back` run as a turn runs. An uninstall's
   * Undo installs first: where that fails, the entry goes back as the uninstall left it, and nothing more runs for a plugin not there.
   */
  async function undoTurn(source: string, plugin: string, before: PluginEntry | null, back: PluginOp[], home: unknown): Promise<{ stopped?: string; done: PluginDone[] }> {
    const stopped = await guard(home);
    if (stopped) return { stopped, done: [] };
    if (badCleanup(back)) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    // An Off by a tool's own setting (PluginOp `toolOff`) wrote no record, so its Undo needs none and puts none back.
    const ownSetting = back.some(op => op.toolOff && op.action === 'plugin-on');
    const { problem, record } = await readPluginRecord(String(home));
    if (!ownSetting && (problem || !record)) return { stopped: problem ?? 'The plugins record isn’t there. Nothing was changed.', done: [] };
    const current = entryOf(record, source, plugin);
    const cleanOp = back.find(op => op.action === 'cleanup-items');
    const handle = cleanOp ? matchCleanup(cleanOp, String(home), source, plugin, before, current) : undefined;
    const incoming = cleanOp ? back.filter(op => op.action !== 'cleanup-items') : [];
    if (cleanOp) {
      const sameOps = (expected: PluginOp[]) => JSON.stringify(incoming) === JSON.stringify(expected);
      if (!handle) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
      if (handle.completed) {
        if (incoming.length > 0 && !sameOps(handle.issued)) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
        return { done: back.flatMap(op => (op.tools ?? [op.tool]).map(tool => ({ ...op, tool, report: { tool, outcome: 'uninstalled' as const, message: 'Already undone.', runs: [], changed: false } }))) };
      }
      if (!sameOps(handle.remaining)) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    }
    const cleanupOnly = !!cleanOp && incoming.length === 0;
    const id = current?.id ?? before?.id ?? handle?.originalId;
    if (!cleanOp) {
      const withoutCreated = (op: PluginOp) => { const { created: _c, ...rest } = op; return rest; };
      const sameOp = (a: PluginOp, b: PluginOp) => JSON.stringify(withoutCreated(a)) === JSON.stringify(withoutCreated(b));
      for (const op of back) {
        if (op.action === 'items-back' && op.created && cleanups.get(op.created)?.mandatory) {
          return { stopped: 'That request was malformed, so nothing ran.', done: [] };
        }
      }
      if (back.length > 0) {
        for (const active of cleanups.values()) {
          if (!active.mandatory || active.completed || active.home !== String(home) || active.source !== source || active.plugin !== plugin) continue;
          if (current && current.id !== active.originalId) continue;
          const hasItemsLeft = active.remaining.some(op => op.action === 'items-back');
          const matchesPending = hasItemsLeft
            ? (JSON.stringify(active.priorEntry) === JSON.stringify(before) && back.length === active.remaining.length && back.every((op, at) => sameOp(op, active.remaining[at]!)))
            : back.every(op => active.remaining.some(rem => sameOp(op, rem)));
          if (matchesPending) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
        }
      }
      for (const op of back) {
        if (op.action === 'items-back' && op.created) {
          const existing = cleanups.get(op.created);
          if (existing && existing.home === String(home) && existing.source === source && existing.plugin === plugin) cleanups.delete(op.created);
        }
      }
    }
    if (cleanOp && handle && host.share) {
      const issuedItemsOps = handle.issued.filter(op => op.action === 'items-back');
      const verified = await verifyFreshBeforeUndo({ ...host.share(), kept: undefined }, handle.candidates, issuedItemsOps);
      if (verified.problem) return { stopped: verified.problem, done: [] };
    }
    // Item reversals run with the entry still as the click left it (its marks and plugin id for each pass's let-go, so a copy
    // changed on disk before Sync is let go rather than removed, even when `before` is null) and put the entry back once items settle.
    const items = back.filter(op => op.action === 'items-back'), hasItems = items.length > 0;
    const aloneOps = items.filter(op => op.alone), hasAlone = aloneOps.length > 0;
    const entryBack = () => changeRecord(String(home), now => withEntry(now, source, plugin, before ?? undefined));
    if (!cleanupOnly && !hasItems && !ownSetting && !(before === null && !current)) await entryBack();
    // Its items as they were (pluginlibrary.ts itemsBack), by the plugin's id as the click knew it, said for the tools its turn
    // named; then the tools' own steps. A restore that stopped, or failed in a tool, leaves its step for Undo the rest with nothing
    // after it run; any already-settled `alone` ops restore their keep-outs and are stripped from `alone` so sync never re-writes them.
    const tools = (await host.read()).tools;
    const done: PluginDone[] = [], settledAlone: PluginOp[] = [], skippedByOp = new Map<PluginOp, ReadonlySet<string>>();
    for (const op of items) if (id && host.share) {
      // With the entry as the click left it, read fresh: an item it placed alone is the library's to take out (plugins.ts pluginHolds).
      const share = { ...host.share(), kept: undefined, ...(current ? { extraPlugin: current } : {}) };
      const beforeHistory = cleanOp && handle ? await readUndoHistory(share) : undefined;
      const ran = await itemsBack(share, tools, id, op.items ?? [], op, op.tools ?? itemTools(tools), op.writeIn, handle?.candidates);
      if (ran.skipped) skippedByOp.set(op, ran.skipped);
      if (cleanOp && handle) await noteUndoHistory(share, handle.candidates, beforeHistory);
      // A stopped run's reports aren't what the tools have: none is said.
      if (!ran.stopped) done.push(...ran.done);
      if (ran.stopped || ran.done.some(step => step.report.outcome === 'failed')) {
        if (handle) handle.remaining = notUndone(handle.remaining, done);
        if (hasAlone && settledAlone.length) {
          const trimmed = current ? withoutAloneItems(current, settledAlone) : undefined;
          if (trimmed) await changeRecord(String(home), now => withEntry(now, source, plugin, trimmed));
          for (const doneOp of settledAlone) await placedBack({ ...host.share(), kept: undefined }, id, doneOp.items ?? [], doneOp.tool, skippedByOp.get(doneOp));
        }
        return { ...(ran.stopped ? { stopped: ran.stopped } : {}), done };
      }
      if (op.alone) settledAlone.push(op);
    }
    if (!cleanupOnly && hasItems && !ownSetting && !(before === null && !current)) await entryBack();
    if (hasAlone && id && host.share) {
      for (const op of aloneOps) await placedBack({ ...host.share(), kept: undefined }, id, op.items ?? [], op.tool, skippedByOp.get(op));
    }
    const installs = await runPlan(back.filter(op => op.action === 'install'), ownApi, String(home));
    for (const step of installs.done) {
      const match = back.find(op => op.action === 'install' && op.tool === step.tool);
      if (match?.deleted) step.deleted = match.deleted;
      if (match?.wasVersion) step.wasVersion = match.wasVersion;
    }
    if (installs.stopped || !installs.done.every(step => succeeded(step.report))) {
      if (handle) handle.remaining = notUndone(handle.remaining, [...done, ...installs.done]);
      const rollback = hasAlone && current ? withoutAloneItems(current, settledAlone) : current;
      await changeRecord(String(home), now => withEntry(now, source, plugin, rollback));
      return { ...installs, done: [...done, ...installs.done] };
    }
    const rest = await runPlan(back.filter(op => op.action !== 'items-back' && op.action !== 'install' && op.action !== 'cleanup-items'), ownApi, String(home));
    const ran = { ...rest, done: [...installs.done, ...rest.done] };
    // Undoing a fresh install of Copilot CLI's live folder copy leaves enabledPlugins false, installed and off (plugins.ts
    // uninstall counts that as `gone`; pluginplan.ts reverse marks the op `keptOff`): end as an Off does so the result says
    // "turned off" (never "removed"). Any off copy reads `Off, kept installed` without writing a record entry.
    const liveOff = ran.done.find(step => step.action === 'remove' && step.tool === 'copilot-cli' && step.report.outcome === 'uninstalled' && step.report.changed);
    if (liveOff) {
      const state = await engine.installState(await context(), 'copilot-cli', liveOff.marketName, plugin);
      if (state.state === 'installed' && state.live && state.off) {
        liveOff.report = { ...liveOff.report, outcome: 'plugin-off', message: 'Turned off in Copilot CLI.' };
      }
    }
    // An install's Undo where items were placed alone before it (the marks back with `before`): once the plugin is out, Central
    // Knot's copies come back there (pluginlibrary.ts settleAlone). Not where it stays installed, off (Copilot CLI's live copy,
    // above): installed, on or off, wins (plugins.ts pluginHolds), so those items wait there until it is uninstalled in the tool.
    // One not back is said on its uninstall's step, failed, so Undo the rest runs it again (the uninstall then finds nothing to do).
    const share = host.share?.();
    for (const step of ran.done.filter(each => each.action === 'remove' && each.report.outcome === 'uninstalled' && aloneTools(before?.alone).includes(each.tool))) {
      const why = share && before ? await settleAlone({ ...share, kept: undefined, reads: new Map() }, tools, before, step.tool, 'in') : undefined;
      if (why) step.report = { ...step.report, outcome: 'failed', message: `Uninstalled from ${toolName(step.tool)}, but what was put there alone isn’t back yet: ${why}` };
    }
    const allDone = [...done, ...ran.done];
    if (handle) handle.remaining = notUndone(handle.remaining, allDone);
    if (cleanOp && handle && !ran.stopped && handle.remaining.length === 0 && share) {
      const cleaned = await cleanupFreshItems({ ...share, kept: undefined }, tools, handle.candidates);
      if (cleaned.stopped) return { stopped: cleaned.stopped, done: allDone };
      if (cleaned.failed) allDone.push({ ...cleanOp, report: { tool: cleanOp.tool, outcome: 'failed', message: cleaned.failed, runs: [], changed: cleaned.removed > 0 } });
      else {
        if (cleaned.settled) handle.completed = true;
        allDone.push({ ...cleanOp, report: { tool: cleanOp.tool, outcome: 'uninstalled', message: 'Removed newly created Library items.', runs: [], changed: cleaned.removed > 0 } });
      }
    }
    return { ...ran, done: allDone };
  }

  /**
   * Use the plugin's (library.ts TAKE): one name he has, the plugin's taken over his in one tool with no installer, by a read of
   * the plugin (pluginlibrary.ts runItems, ItemsAsk `take`); its record doesn't change. Answers as a turn does, so its Undo is
   * a turn's (undoTurn: pluginlibrary.ts itemsBack, by the take's own Undo).
   */
  async function take(source: string, plugin: string, item: Pick<YourName, 'kind' | 'key'>, tool: HarnessId, home: unknown): Promise<PluginTurnResult> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped, done: [] };
    if (!holds(tool, item.kind)) return { stopped: `${toolName(tool)} holds no ${partWords[item.kind][1]}, so the plugin’s ${item.key} can’t go there. Nothing was changed.`, done: [] };
    const share = host.share?.(), entry = entryOf((await readPluginRecord(String(home))).record, source, plugin);
    if (!share || !entry) return { stopped: 'It has no entry in the plugins record here, so nothing was changed.', done: [] };
    const op = { source, marketName: entry.marketName, plugin, action: 'install-items' as const };
    const ran = await runItems(share, (await host.read()).tools, entry, { into: [tool], take: item }, await itemFiles(await context(), source, plugin), op);
    for (const told of ran.notices) host.notices?.(told.kind, told.notices);
    return { done: ran.done, before: entry, ...(ran.back ? { back: [{ ...op, tool, action: 'items-back' as const, items: ran.back }] } : {}), ...(ran.stopped ? { stopped: ran.stopped } : {}) };
  }

  /** One tool's own uninstall of one plugin. `marketName` is the catalog's name for it; `source` is checked against what the tool has. */
  async function uninstall(source: string, marketName: string, plugin: string, tool: PluginTool, home: unknown): Promise<PluginActionResult> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped, reports: [] };
    return told(source, plugin, { reports: withoutFileBytes([await use.uninstall(await context({ clis: true }), marketName, plugin, tool, source)]) });
  }

  /** One tool's own switch for one skill of an installed plugin (ENB-06). `marketName` and `source` as for uninstall. */
  async function setSkill(source: string, marketName: string, plugin: string, skill: string, tool: PluginTool, on: boolean, home: unknown): Promise<PluginActionResult> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped, reports: [] };
    const ctx = await context({ clis: true, ways: true });
    // Its marketplace entry says where its skills are, so the installed copy is read as the page reads the marketplace's
    // (none to read where the tool lists no marketplace of that name now).
    const catalog = source ? (await catalogFor(ctx, source, { counts: false })).catalog : undefined;
    return { reports: withoutFileBytes([await use.setSkill(ctx, marketName, plugin, skill, tool, on, source, catalog?.plugins.find(item => item.name === plugin)?.entry)]) };
  }

  /** One tool's own switch for one MCP server or agent of an installed plugin. `marketName` and `source` as for uninstall. */
  async function setPart(source: string, marketName: string, plugin: string, part: PartRef, tool: PluginTool, on: boolean, home: unknown): Promise<PluginActionResult> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped, reports: [] };
    return { reports: withoutFileBytes([await use.setPart(await context({ ways: true }), marketName, plugin, part, tool, on, source)]) };
  }

  /** One tool's own switch for a whole installed plugin. `marketName` and `source` as for uninstall. Turning on clears any Central Knot standalone copies recorded in `alone` (promote). */
  async function setWhole(source: string, marketName: string, plugin: string, tool: PluginTool, on: boolean, home: unknown): Promise<PluginActionResult> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped, reports: [] };
    const ctx = await context({ clis: true, ways: true });
    const report = await use.setWhole(ctx, marketName, plugin, tool, on, source);
    const stays = on && succeeded(report) && source ? await promote(ctx, source, plugin, marketName, [tool]) : new Map<HarnessId, string>();
    const said = stays.has(tool) ? { ...report, notes: [...report.notes ?? [], stays.get(tool)!] } : report;
    return { reports: withoutFileBytes([said]) };
  }

  // ---------- The build's own marketplace in each tool's own list (ORG-03) ----------

  /**
   * The tools this build has added its marketplace to, by home, kept with the build's other data. A tool is added to once:
   * if the person then takes the marketplace out in the tool, it stays out until they add it again from here. Another
   * marketplace (a build that carries a different one) starts the record again.
   */
  const addedPath = join(host.dataDir, 'bundled', 'added-to-tools.json');
  const readAdded = async (marketName: string): Promise<Record<string, HarnessId[]>> => {
    try {
      const read = JSON.parse(await readFile(addedPath, 'utf8'));
      const homes = read?.marketplace === marketName && read.homes && typeof read.homes === 'object' ? read.homes as Record<string, unknown> : {};
      return Object.fromEntries(Object.entries(homes).map(([home, tools]) => [home, toolIds(tools)]));
    } catch { return {}; }
  };
  const noteAdded = async (marketName: string, home: string, tool: HarnessId) => {
    const homes = await readAdded(marketName);
    if (homes[home]?.includes(tool)) return;
    await writeDurably(addedPath, `${JSON.stringify({ marketplace: marketName, homes: { ...homes, [home]: [...(homes[home] ?? []), tool] } }, null, 2)}\n`);
  };
  /** Tools an automatic add was tried for this session, so one that failed is tried again at the next open, not at every read. */
  const tried = new Set<string>();

  /** Adds the carried marketplace to one tool's own list and notes it when it is there afterwards. */
  async function addCarriedToTool(tool: PluginTool): Promise<ListedReport> {
    const carried = host.bundled?.();
    if (!carried) return { tool, outcome: 'failed', message: 'This build carries no marketplace.' };
    const ctx = await context({ clis: true });
    const { catalog } = await catalogFor(ctx, carried.source, { counts: false });
    if (!catalog?.name) return { tool, outcome: 'failed', message: 'The marketplace this build carries can’t be read now.' };
    const { outcome, message } = await use.addMarketplace(ctx, catalog, tool).catch(error => ({ outcome: 'failed' as const, message: `It stopped unexpectedly: ${error instanceof Error ? error.message : String(error)}` }));
    if (outcome === 'there' || outcome === 'added') await noteAdded(catalog.name, ctx.home, tool);
    return { tool, outcome, message };
  }

  /**
   * At open, and whenever the home is read: the build's marketplace is added to the own list of every tool found here that
   * takes plugins and has not been given it yet, through that tool's own command, so it shows in the tool's own plugin
   * browser. Nothing is installed. Only in this computer's own home, where writing is allowed, and only for a tool whose
   * commands can run (its CLI, or its desktop app's copy). `turn` runs each tool's add in the app's queue, one at a time,
   * so the page's own requests go between them.
   */
  async function addCarried(present: HarnessId[], turn: <T>(work: () => Promise<T>) => Promise<T>): Promise<ListedReport[]> {
    const carried = host.bundled?.(), open = host.home();
    if (!carried || !open?.actual || !(await host.writeAccess()).allowed || await waitsForResume()) return [];
    const marketName = (await catalogFor(await context(), carried.source, { counts: false })).catalog?.name;
    if (!marketName) return [];
    const done = (await readAdded(marketName))[open.home] ?? [];
    const todo = toolIds(present).filter(tool => !done.includes(tool) && !tried.has(`${open.home}\u0000${tool}`));
    if (!todo.length) return [];
    const { binaries } = await use.findClis();
    const reports: ListedReport[] = [];
    for (const tool of todo.filter(candidate => binaries[candidate])) {
      const key = `${open.home}\u0000${tool}`;
      tried.add(key);
      // The home may have been switched (or the tool left out) while this waited its turn: then nothing more is added, and
      // the tools left are tried again the next time this computer's home is read.
      // Its Manage switch may have been turned off meanwhile too: asked again now, as every write asks it (guard).
      const report = await turn(async () => { const now = host.home(); return now?.actual && now.home === open.home && !(await leftOutOf([tool])) ? addCarriedToTool(tool) : undefined; });
      if (report) reports.push(report);
      else { tried.delete(key); break; }
    }
    return reports;
  }

  /** The same for one tool, asked for on the marketplace's About tab: also the way back after taking it out in the tool. */
  async function addCarriedTo(tool: PluginTool, home: unknown): Promise<{ stopped?: string; report?: ListedReport; view?: PluginsView }> {
    const stopped = await guard(home, [tool]);
    if (stopped) return { stopped };
    const report = await addCarriedToTool(tool);
    return { report, view: await view() };
  }

  /** One plugin's marketplace copy on disk among the open home's known marketplaces (no fetch; `wantedSource` narrows for skills:plugin-file, omitted by hook:source). */
  async function pluginCopy(marketName: string, plugin: string, wantedSource?: string): Promise<PluginCopy | undefined> {
    const ctx = await context();
    const { known } = await listedSources(ctx, columns((await host.read()).tools));
    const sources = wantedSource ? known.filter(entry => engine.sameSource(entry.source, wantedSource)) : known;
    for (const { source } of sources) {
      const { catalog } = await catalogFor(ctx, source, { counts: false, local: true });
      const item = catalog?.root && catalog.name === marketName ? catalog.plugins.find(entry => entry.name === plugin) : undefined;
      const where = item ? await locate(ctx, catalog!.root!, item, true) : undefined;
      if (where && !('problem' in where)) return { ...where, atMarketplaceRoot: !!item!.folder && !!item!.isMarketplaceRoot, ...(catalog!.codexOnly ? { codexOnly: true } : {}) };
    }
    return undefined;
  }

  return { view, listings, detail, readme, add, forget, forgetFailed, decline, install, installJoined, update, uninstall, setSkill, setPart, setWhole, items, pendingUpdates, noteJoined, toolManaged, turn, undoTurn, take, addCarried, addCarriedTo, beforeParts, pluginCopy };
}

type Handle = (channel: string, work: (...args: unknown[]) => Promise<unknown>) => void;
const isText = (value: unknown, max = 2000): value is string => typeof value === 'string' && !!value.trim() && value.length <= max;
/** Where a tool has a plugin's marketplace from, for a switch of something installed: '' where the tool lists no marketplace of that name now. */
const isSource = (value: unknown): value is string => value === '' || isText(value);
/** One item's state an Undo of a plugin's switch puts back (pluginlibrary.ts ItemState), as the page sent it back. */
const isItemState = (value: unknown): value is ItemState => {
  const state = record(value);
  return !!state && ['skill', 'agent', 'mcp'].includes(state.kind as string) && isText(state.key, 300) && typeof state.on === 'boolean'
    && everySlot(state.except, tool => harnessIds.includes(tool as HarnessId)) && (state.entry === undefined || isText(state.entry, 100))
    && (state.unplaced === undefined || state.unplaced === true) && (state.placedIn === undefined || takesPlugins(state.placedIn));
};
/** Scoped Put only names exactly one skill and a nonempty, explicit list of distinct destinations. */
function skillBatch(only: unknown, scope: unknown): scope is HarnessId[] {
  const pick = record(only);
  return pick?.kind === 'skill' && isText(pick.key, 300) && itemKey(pick.key) === pick.key
    && Array.isArray(scope) && scope.length > 0 && scope.length <= harnessIds.length
    && everySlot(scope, each => harnessIds.includes(each as HarnessId)) && new Set(scope).size === scope.length;
}
/** One cleanup handle paired with distinct per-tool placement reversals, never with toolOff. */
const badCleanup = (back: PluginOp[]) => {
  const cleanOps = back.filter(op => op.action === 'cleanup-items');
  if (!cleanOps.length) return false;
  const clean = cleanOps[0]!;
  if (cleanOps.length > 1 || !clean.cleanup || back.some(op => op.toolOff || op.marketName !== clean.marketName)) return true;
  const itemOps = back.filter(op => op.action === 'items-back');
  if (itemOps.some(op => op.created !== clean.cleanup)) return true;
  if (itemOps.length <= 1) return false;
  return itemOps.some(op => !op.alone || op.writeIn !== op.tool)
    || new Set(itemOps.map(op => op.tool)).size !== itemOps.length;
};

/** The Undo of an Off from a tool's own page (PluginOp `toolOff`) is that one step alone, so it stays in its one tool. */
const badToolOff = (back: PluginOp[]) => back.some(op => op.toolOff) && back.length !== 1;

/** Validates confirmed take-apart material consequences sent from the renderer before uninstall. */
const isBoundedList = (value: unknown, maxLen: number, maxText = 300): value is string[] =>
  Array.isArray(value) && value.length <= maxLen && everySlot(value, entry => isText(entry, maxText));
const isTakeApartConfirm = (value: unknown): value is TakeApartConfirm => {
  const c = record(value);
  return !!c
    && isBoundedList(c.placed, 500) && c.placed.length > 0
    && (typeof c.ownSettings === 'boolean' || c.ownSettings === 'unknown')
    && typeof c.installedVersion === 'string' && c.installedVersion.length <= 200
    && typeof c.offeredVersion === 'string' && c.offeredVersion.length <= 200
    && (c.copy === 'same' || c.copy === 'differs' || c.copy === 'unknown')
    && typeof c.hooks === 'number' && Number.isInteger(c.hooks) && c.hooks >= 0 && c.hooks <= 10_000
    && typeof c.hooksUnread === 'boolean'
    && typeof c.commands === 'number' && Number.isInteger(c.commands) && c.commands >= 0 && c.commands <= 10_000
    && isBoundedList(c.lspServers, 500)
    && isBoundedList(c.outputStyles, 500)
    && isBoundedList(c.stoppedParts, 500);
};

/** A marketplace or plugin name as the tools accept it; anything else never reaches a command line. */
const isName = (value: unknown): value is string => typeof value === 'string' && engine.SAFE_NAME.test(value);

/**
 * The Plugins page's requests. Each checks its arguments; anything malformed is refused, never guessed at. `handle`
 * queues a request behind the app's other work; `handleNow` answers at once, for requests that change nothing a tool uses.
 */
export function registerMarketplaces({ handle, handleNow }: { handle: Handle; handleNow: Handle }, host: MarketplaceHost): ReturnType<typeof createMarketplaces> {
  const markets = createMarketplaces(host);
  const open = () => !!host.home();
  handle('plugins:view', async (fresh, readId, local) => (open() && (local !== true || host.home()?.ready !== false) ? markets.view(fresh === true, typeof readId === 'number' ? readId : undefined, local === true) : null));
  handleNow('plugins:readme', async source => (open() && isText(source) ? markets.readme(source) : null));
  handleNow('plugins:detail', async (source, plugin, local) => (open() && isText(source) && isName(plugin) ? markets.detail(source, plugin, local === true) : null));
  // Links from READMEs and marketplaces open in the browser: https only, and never inside the app.
  handleNow('open:external', async url => { if (isHttps(url)) await host.openExternal(url); });
  handle('plugins:add', async source => { if (!open() || !isText(source)) throw new Error('Invalid marketplace.'); return markets.add(source); });
  handle('plugins:forget', async source => (open() && isText(source) ? markets.forget(source) : null));
  handle('plugins:decline', async (source, again) => (open() && isText(source) ? markets.decline(source, again === true) : null));
  handle('plugins:pick-folder', async () => (await host.pickFolder()) ?? null);
  handle('plugins:add-carried', async (tool, home) => { const ids = toolIds([tool]); return open() && ids.length ? markets.addCarriedTo(ids[0]!, home) : { stopped: 'That request was malformed, so nothing ran.' }; });
  // A malformed step fails for its tools, so it never stops the rest of a run (an Update all, say).
  const refused = (tools: unknown) => ({ reports: failedFor(toolIds(Array.isArray(tools) ? tools : [tools]), 'That request was malformed, so nothing ran.') });
  handle('plugins:install', async (source, marketName, plugin, tools, home) => {
    if (!open() || !isText(source) || !isName(marketName) || !isName(plugin)) return refused(tools);
    const result = await markets.install(source, marketName, plugin, toolIds(tools), home);
    if (typeof home === 'string' && result.reports.length) await host.updated?.(home, randomUUID(),
      result.reports.map(report => ({ action: 'install', source, marketName, plugin, tool: report.tool, report })), result.stopped, { source, plugin });
    return result;
  });
  const updateStep = (action: 'update' | 'update-items') => async (source: unknown, marketName: unknown, plugin: unknown,
    tools: unknown, home: unknown, reviewed: unknown, run: unknown) => {
    const ids = onlyAllowed(tools, harnessIds);
    if (!open() || !isText(source) || !isName(marketName) || !isName(plugin) || !ids.length
      || (reviewed != null && !isText(reviewed, action === 'update' ? 1_000_000 : 64))) return refused(tools);
    const result = action === 'update' ? await markets.update(source, marketName, plugin, toolIds(tools), home, reviewed ? { reviewed: String(reviewed) } : undefined)
      : await markets.items(source, marketName, plugin, ids, home, false, true, reviewed as string | undefined);
    if (typeof home === 'string') await host.updated?.(home, typeof run === 'string' ? run : randomUUID(),
      result.reports.map(report => ({ action, source, marketName, plugin, tool: report.tool, report })), result.stopped, { source, plugin });
    return result;
  };
  handle('plugins:update', updateStep('update'));
  handle('plugins:items', updateStep('update-items'));
  handle('plugins:uninstall', async (source, marketplace, plugin, tool, home) => {
    const ids = toolIds([tool]);
    return open() && isText(source) && isName(marketplace) && isName(plugin) && ids.length ? markets.uninstall(source, marketplace, plugin, ids[0]!, home) : refused(tool);
  });
  // A skill keeps its own name (Codex writes it into config.toml as a string); the engine refuses one Copilot CLI's command line can't take.
  handle('plugins:skill', async (source, marketplace, plugin, skill, tool, on, home) => {
    const ids = toolIds([tool]);
    return open() && isSource(source) && isName(marketplace) && isName(plugin) && isText(skill, 200) && typeof on === 'boolean' && ids.length ? markets.setSkill(source, marketplace, plugin, skill, ids[0]!, on, home) : refused(tool);
  });
  handle('plugins:part', async (source, marketplace, plugin, part, tool, on, home) => {
    const ids = toolIds([tool]);
    return open() && validPartTarget(source, marketplace, plugin, part) && typeof on === 'boolean' && ids.length
      ? markets.setPart(source as string, marketplace as string, plugin as string, { kind: part.kind, name: part.name }, ids[0]!, on, home)
      : refused(tool);
  });
  // A whole plugin's switch and its Undo (turn, undoTurn). An Undo's steps come back from the page as the turn gave them: each is
  // checked to be one a turn makes, for this plugin, before any runs.
  // Put only's item (`only`): one tool's let-in, and an item by its key as the Library keys it (library.ts itemKey), which an MCP server's name can be.
  // Off from a tool's own page (`tool-off`) names its tool.
  const TURNS: PluginTurn[] = ['on', 'off', 'add', 'keep-out', 'let-in', 'uninstall', 'tool-off', 'take-apart', 'place-items', 'remove-items'];
  const isOnly = (what: unknown, tool: unknown, only: unknown) => {
    const pick = record(only);
    if (what === 'take-apart') return tool === 'claude-cli' && !!pick && pick.kind === 'skill' && isText(pick.key, 300) && itemKey(pick.key) === pick.key;
    return only == null || (what === 'let-in' && tool != null && !!pick && ['skill', 'agent', 'mcp'].includes(pick.kind as string) && isText(pick.key, 300) && itemKey(pick.key) === pick.key);
  };
  const isBatchScope = (what: unknown, tool: unknown, scope: unknown) => {
    if (what !== 'place-items' && what !== 'remove-items') return false;
    if (tool != null) return harnessIds.includes(tool as HarnessId) && takesPlugins(tool as HarnessId) && scope == null;
    return Array.isArray(scope) && scope.length > 0 && scope.length <= harnessIds.length
      && everySlot(scope, each => harnessIds.includes(each as HarnessId) && takesPlugins(each as HarnessId))
      && new Set(scope).size === scope.length;
  };
  async function reportTurn(source: string, plugin: string, home: unknown, change: PluginChange, result: PluginTurnResult) {
    if (typeof home === 'string' && (result.recorded || result.done.length)) {
      await host.updated?.(home, randomUUID(), result.done, result.stopped, { source, plugin, change: { ...change, recorded: result.recorded } });
    }
    return result;
  }
  handle('plugins:turn', async (source, plugin, what, tool, home, only, confirm, scope, reviewed) => {
    const batchTurn = what === 'place-items' || what === 'remove-items';
    const targets = batchTurn ? isBatchScope(what, tool, scope)
      : (tool == null ? what !== 'tool-off' && what !== 'take-apart' : harnessIds.includes(tool as HarnessId))
        && (scope == null || (what === 'on' && tool == null && (scope === 'all' || (Array.isArray(scope) && scope.length > 0
          && scope.length <= harnessIds.length && onlyAllowed(scope, harnessIds).length === scope.length))));
    const putSkill = what === 'let-in' && tool == null && skillBatch(only, scope);
    if (!(open() && isText(source) && isName(plugin) && TURNS.includes(what as PluginTurn)
      && (putSkill || (targets && isOnly(what, tool, only)))
      && (reviewed == null || (isText(reviewed, 64) && (what === 'let-in' || what === 'place-items') && tool != null && only == null && scope == null))
      && (what === 'take-apart' ? isTakeApartConfirm(confirm) : confirm == null))) return { stopped: 'That request was malformed, so nothing ran.', done: [] };
    const change = { turn: what as PluginTurn, tool: (tool ?? undefined) as HarnessId | undefined, scope: (scope ?? undefined) as PluginScope | undefined };
    const result = await markets.turn(source, plugin, change.turn, change.tool, home,
      (only ?? undefined) as Pick<YourName, 'kind' | 'key'> | undefined, (confirm ?? undefined) as TakeApartConfirm | undefined, change.scope, reviewed ?? undefined);
    return reportTurn(source, plugin, home, change, result);
  });
  const isBack = (source: string, plugin: string) => (op: unknown): op is PluginOp => {
    const step = record(op);
    if (!step || step.source !== source || step.plugin !== plugin || !isName(step.marketName) || !harnessIds.includes(step.tool as HarnessId)) return false;
    if (step.action === 'cleanup-items') {
      return isText(step.cleanup, 100) && step.keptOff === undefined && step.deleted === undefined && step.wasVersion === undefined
        && step.items === undefined && step.alone === undefined && step.tools === undefined && step.created === undefined
        && step.toolOff === undefined && step.writeIn === undefined;
    }
    return ['install', 'remove', 'plugin-off', 'plugin-on', 'items-back'].includes(step.action as string)
      && step.cleanup === undefined
      && (step.created === undefined || (step.action === 'items-back' && isText(step.created, 100)))
      && (step.keptOff === undefined || step.keptOff === true) && (step.deleted === undefined || step.deleted === true || step.deleted === 'unknown')
      && (step.wasVersion === undefined || (step.action === 'install' && isText(step.wasVersion, 200)))
      && (step.items === undefined || (step.action === 'items-back' && Array.isArray(step.items) && step.items.length <= 5000 && everySlot(step.items, isItemState)))
      && (step.alone === undefined || (step.alone === true && step.action === 'items-back' && step.tools !== undefined))
      && (step.toolOff === undefined || (step.toolOff === true && isToolOff(step)))
      && (step.writeIn === undefined || isHeld(step))
      && (step.tools === undefined || isItemsTools(step.tools, step));
  };
  /**
   * An items-back step held to one tool (PluginOp writeIn) as turn gives it: its own tool, the one it names, and no take's History
   * entry to restore (restoreAll's pass would not be held there).
   */
  const isHeld = (step: Record<string, unknown>) => step.action === 'items-back' && step.writeIn === step.tool && Array.isArray(step.tools) && step.tools.length === 1
    && ((step.items ?? []) as ItemState[]).every(state => state.entry === undefined);
  /**
   * A step of the Undo of an Off from a tool's own page (PluginOp `toolOff`) as turn gives it, and nothing else: in a tool that
   * takes plugins, its plugin-on; in one that takes none, its items back, each as it was (no take's History entry, no Put only's tool).
   */
  const isToolOff = (step: Record<string, unknown>) => ['alone', 'keptOff', 'deleted', 'wasVersion', 'created', 'skill', 'part', 'forItems'].every(field => step[field] === undefined)
    && (step.action === 'plugin-on' ? takesPlugins(step.tool as HarnessId) && step.items === undefined && step.tools === undefined
      : step.action === 'items-back' && !takesPlugins(step.tool as HarnessId) && step.tools !== undefined && ((step.items ?? []) as ItemState[]).every(state => state.entry === undefined && state.placedIn === undefined));
  /**
   * An items-back step's tools (PluginOp `tools`): tools, each once, its own `tool` (its key) among them; a Put only's (`alone`)
   * and an Off's from a tool's own page (`toolOff`) name that one tool alone. A tool that takes plugins is named where an item was
   * placed alone there (the plugin's Off reaches it). Read index by index, so a hole (which `every` and a Set pass over) is refused.
   */
  const isItemsTools = (tools: unknown, step: Record<string, unknown>) => {
    if (step.action !== 'items-back' || !Array.isArray(tools) || !tools.includes(step.tool) || ((step.alone || step.toolOff) && tools.length !== 1)) return false;
    for (let at = 0; at < tools.length; at++) {
      const tool = tools[at] as HarnessId;
      if (!harnessIds.includes(tool) || tools.indexOf(tool) !== at) return false;
    }
    return true;
  };
  const isEntry = (source: string, plugin: string) => (value: unknown): value is PluginEntry => {
    const entry = record(value);
    return !!entry && typeof entry.id === 'string' && engine.sameSource(String(entry.source), source) && entry.plugin === plugin && isName(entry.marketName) && typeof entry.on === 'boolean'
      && (entry.fixed === undefined || entry.fixed === true) && everySlot(entry.except, tool => harnessIds.includes(tool as HarnessId)) && isAlone(entry.alone) && isKeptOut(entry.keptOut) && isKeptOut(entry.itemExcept) && isSelective(entry.selective);
  };
  handle('plugins:undo-turn', async (source, plugin, before, back, home) => (open() && isText(source) && isName(plugin) && (before === null || isEntry(source, plugin)(before)) && Array.isArray(back) && back.length <= 50
    && everySlot(back, isBack(source, plugin)) && !badCleanup(back as PluginOp[]) && !badToolOff(back as PluginOp[])
    ? reportTurn(source, plugin, home, { turn: 'undo' }, await markets.undoTurn(source, plugin, before as PluginEntry | null, back as PluginOp[], home)) : { stopped: 'That request was malformed, so nothing ran.', done: [] }));
  handle('plugins:take', async (source, plugin, item, tool, home) => {
    const { kind, key } = record(item) ?? {}, ids = itemTools(onlyAllowed([tool], harnessIds));
    return open() && isText(source) && isName(plugin) && ['skill', 'agent', 'mcp'].includes(kind as string) && isText(key, 300) && ids.length
      ? markets.take(source, plugin, { kind: kind as ItemKind, key: key as string }, ids[0]!, home) : { stopped: 'That request was malformed, so nothing ran.', done: [] };
  });
  handle('plugins:whole', async (source, marketplace, plugin, tool, on, home) => {
    const ids = toolIds([tool]);
    return open() && isSource(source) && isName(marketplace) && isName(plugin) && typeof on === 'boolean' && ids.length ? markets.setWhole(source, marketplace, plugin, ids[0]!, on, home) : refused(tool);
  });
  return markets;
}
