// The main process (MAP.md, "The app's shell and Settings"): the window, the menu bar icon, the app menu and the Dock; the app's
// own settings (app-settings.json, AppSettings) and log; which home is open; whether another build of Central Knot holds this
// one (heldReason, from otherbuilds.ts: one install at a time), and a home's record taken over from another build (takeOverHome,
// the one place it changes hands); watching its folders and polling; and the queue each change takes its turn in (queued). It
// runs the pass of the whole home (pass, through homepass.ts homePass), builds the view every page reads (syncThenView:
// types.ts HomeView), and registers every IPC channel the page calls through preload.ts
// (the Plugins page's are marketplaces.ts's, registered with this module's handle). Each handler hands its request to an engine;
// a click on an item list goes through the `changes` sanitizer, which must copy each field of types.ts Change. Not here: what a
// change does (the engines: librarypass.ts and each kind, profiles.ts, sources.ts, gitrepo.ts, instructions.ts, plugins.ts) and
// what a page shows (from renderer.ts).
import { DEBOUNCE_MS, jsonObject, onlyAllowed, PRODUCT, record, strings } from './values.ts';
import packageInfo from '../package.json' with { type: 'json' };
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, shell, Tray, type MenuItemConstructorOptions } from 'electron';
import { createHash } from 'node:crypto';
import { homedir, hostname, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { watchTree } from './watch.ts';
import { access, constants, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { discover, findOtherApps, forgetVersions } from './discovery.ts';
import { envOverride, harnesses, harnessIds, toolConfigRoot, writeRoot } from './harnesses.ts';
import { appCandidates, executableCandidates, macPlaces, searchPath, TRAY_ASKS, trayWithin } from './platform.ts';
import { intoFolder, linuxBetaPreferences, lookForBuilds, quitBuild, removeBuild, runsOutside, type BuildsContext } from './otherbuilds.ts';
import {
  errorCode, forgetStale, keepUnreadable, leftOutNow, managedNow, plainError, readRecord, remember, syncGate, takeOverSync, withoutFolderAnswers,
  writeAccess, writeDurably, type ShareContext,
} from './share.ts';
import { everythingEntryAction, setSyncEverything, undoAdded } from './everything.ts';
import { chooseTools, joiningFile, manageRefused, sameJoin, whatJoiningDoes } from './toolchoice.ts';
import { configurationObserver, pluginActivities } from './activity.ts';
import { pruneHistory, readHistory, recordActivity } from './history.ts';
import { applySkills, clearSwitch, restoreSkill, skillChange, skillFolders, skillFoundFile, skillPluginFile, skillVersion, skillVersionFile, skillsView } from './skills.ts';
import { resolveSkills, takeOver, undoResolution, undoTakeOver } from './skilltakeover.ts';
import { agentTools, mcpTools, noteTools, pluginTools, presentTools, takesPlugins } from './presence.ts';
import { forgetRefusals, gitSetupFailure, installedPlugins, pluginRecordFiles, sameSource, unreadableRecordFiles } from './plugins.ts';
import { readPluginRecord } from './pluginrecord.ts';
import { wantedIn } from './library.ts';
import { checkFeed, type FeedCheck } from './bundlefeed.ts';
import { mcpFile, readTool } from './mcp.ts';
import { switchPath } from './skillswitch.ts';
import { applyServers, clearServerSwitch, restoreServer, serverEntry, serversView, serverVersion } from './servers.ts';
import { storedEntry } from './serverstore.ts';
import { agentToolFile, agentVersion, agentsView, applyAgents, restoreAgent } from './agents.ts';
import { agentsFolder } from './agentfiles.ts';
import { isClearedSwitch, libraryEntry } from './historyactions.ts';
import { instructionPass, recoverInstruction, type InstructionPass } from './instructionpass.ts';
import { applyBase, instructionFiles, sharedInstructionFiles, baseView, instructionsView, instructionVersion, repoBase, saveInstruction, undoBase } from './instructions.ts';
import { clearDraftFolders, draftSources, draftTools, promptNow, writeDraft } from './draftbase.ts';
import { registerMarketplaces } from './marketplaces.ts';
import { connectRepo, disconnectRepo, pullRepo, pushRepo, repoItemFile, repoView, undoPulledBase, undoSettingsChange } from './gitrepo.ts';
import { addSource, checkDue, checkSource, compareItem, createSourceUndo, lookItemFile, previewSource, removeSource, restoreSource, rowClick, sourcesView } from './sources.ts';
import { searchFollower, type SearchDoc } from './search.ts';
import { catalogDocs, libraryDocs } from './searchdocs.ts';
import { readUsage } from './usage.ts';
import { readKeptPeriod, readSessionPeriod } from './sessionday.ts';
import { canonicalHome, createSessionKeeper } from './sessionkeep.ts';
import { dayByDay, sessionRows } from './sessionrow.ts';
import { checkSignin, startSignin, stopChecks, stopCopilotCheck, stopSignin } from './mcpsigninrun.ts';
import { callbackPort, createSigninKeeper, hasOwnPort, signinRows, snapshotVersion } from './mcpsignin.ts';
import { linkLabel } from './sourcelink.ts';
import { sourceIssues, type SourceIssues } from './sourceissues.ts';
import { readItemTexts, readPluginItems, sessionSettings } from './pluginitems.ts';
import { parseHookRef, parseHookSourceAsk, readHookSource } from './hooksource.ts';
import { hookRunRefused, runHook, stopHookRun, stopHookRuns } from './hookrun.ts';
import { createHookRunStore } from './hookrunstore.ts';
import { trayIconPng } from './trayicon.ts';
import { forgetMissing, SETTLE_MS } from './librarypass.ts';
import { byHand, observe, passStarts, seenBefore, seenIn, type ToolsSeen } from './arrivals.ts';
import { homePass, passTells, syncOnceReport, takenInReloads, type HomePass } from './homepass.ts';
import { waysFrom } from './reload.ts';
import { deleteProfile, profilesWithLast, saveProfile, switchProfile, undoSwitch, type PluginSide } from './profiles.ts';
import { applyUndoRestoreId, consumeRestore, homeItems, inferredNow, inUse, nameNow, pluginLive, profileNow, switchable, switchOffer, switchPreview, type LiveItem, type PluginHome, type PluginLive } from './profileplan.ts';
import { atMostEvery, defaultHistoryDays, historyDayChoices, holdingBuild, holdsUntil, oneTurn } from './model.ts';
import { analyzeLog, type LogAnalysis } from './logview.ts';
import { keepEntries, linuxPlaces, placeAutostart, readAutostart, signInArgs, signInLabel, signInState, whyNoSignIn } from './signin.ts';
import type { Activity, BaseWritten, InstructionWrite, ActionReport, Appearance, ApplyResult, BuildOutcome, OtherBuild, PartRef, AppPreferences, PluginActionResult, PluginUpdatesView, UpdateView, BaseApply, BaseDraft, BaseUndo, Change, DestinationResult, HarnessId, HistoryDays, HistoryList, HistoryPrune, HistoryWindowSaved, HomeMode, HomeView, PassResult as LibraryPass, ProfilesView, LogFolderOpened, LogTail, SkillResolvePlanItem, SkillResolveSteps, Snapshot, SyncNotice, TakeOverExpected } from './types.ts';
import { machineNames, writesRealHome } from './machine.ts';
import { autoAddName, CHANGED, changedName, HOOK_SOURCE_UNREADABLE, pageNames, toolList, toolName, XCODE_LICENSE_PROBLEM, XCODE_TOOLS_PROBLEM } from './words.ts';
import { buildTag, startUpdater, type PendingUpdate } from './updater.ts';
import { lineApp, releaseLine } from './updates.ts';
import { autoUpdates, CHECK_EVERY_MS, PLUGIN_UPDATES_DEFAULT, type UpdatesRecord } from './pluginupdates.ts';
import { pluginTextJob, type PluginTextJob } from './plugintext.ts';
import { failedFor, runPlan, type PluginDone } from './pluginplan.ts';
import { CARRIED_FOLDER, STANDARD_BUILD, aboutBuild, openBundle, readCustomBuildSync, releaseDate, releaseLabel, type ActiveBundle } from './bundle.ts';

const smoke = process.argv.includes('--smoke-test');
const logPath = () => join(app.getPath('userData'), 'central-knot.log');
/** A short main-process log (window life, failed requests, and what each change came to: see logOutcome) in the app's data folder, for finding out what happened on a tester's Mac. */
function log(line: string) {
  try { appendFileSync(logPath(), `${new Date().toISOString()} ${line}\n`); } catch { /* best effort */ }
}
/** Keeps the log short: once it passes a megabyte, only its newer half stays (from a line's start). Run once, at start. */
function trimLog() {
  try {
    if (statSync(logPath()).size < 1_000_000) return;
    const text = readFileSync(logPath(), 'utf8');
    writeFileSync(logPath(), text.slice(text.indexOf('\n', Math.floor(text.length / 2)) + 1));
  } catch { /* no log yet, or it can't be read: nothing to trim */ }
}
/** A custom build (bundle.ts): its identity file sits beside this code. */
const custom = readCustomBuildSync(__dirname);
/**
 * The app this build is: a custom build's own, or the one its release tag's line is (updates.ts lineApp: an alpha is
 * "Central Knot Alpha"); the standard app otherwise. Any other app than the standard one keeps its settings and log in a
 * folder of its own, so it never shares the standard app's settings (ORG-07); a build reads another's only to keep them when it
 * takes a home's record over from it (settingsFolderOf, keepSettingsOf). A data folder named on the command line (tests) still wins.
 */
const own = custom ?? lineApp(releaseLine(buildTag()));
if (own.bundleId !== STANDARD_BUILD) {
  app.setName(own.name);
  // Named by its bundle id, which no other app's folder is (a build named after a company could otherwise land in that company's own app's folder).
  if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', join(app.getPath('appData'), own.bundleId));
}
// Linux: the windows' app id is the launcher entry's name (signin.ts linuxPlaces), so a Wayland taskbar shows its icon and name.
if (process.platform === 'linux') app.setDesktopName(`${own.bundleId}.desktop`);
if (smoke) app.setPath('userData', mkdtempSync(join(tmpdir(), 'central-knot-smoke-')));
// Test-only, read only when set: an update's restart is opened by macOS afresh, with no arguments and the login's own HOME, so
// a test build carries its throwaway home, data folder and debug port in its environment (Info.plist LSEnvironment) instead
// of HOME, --user-data-dir and --remote-debugging-port (scripts/update-proof.mjs).
if (process.env.CK_TEST_HOME) process.env.HOME = process.env.CK_TEST_HOME;
if (process.env.CK_TEST_USER_DATA) app.setPath('userData', process.env.CK_TEST_USER_DATA);
if (process.env.CK_TEST_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.CK_TEST_DEBUG_PORT);
// Test-only too: CK_TEST_APPS names a folder that stands in for /Applications, the running apps and the Trash (platform.ts
// macPlaces), so a test never looks at or removes the real ones; with it, another build is looked for in a development run too.
const testApps = !!process.env.CK_TEST_APPS;
/** Whether this run looks for other builds of Central Knot (buildsContext): on a Mac in an installed app, or where a test named its stand-ins; never in a smoke run. */
const looksForBuilds = !smoke && ((process.platform === 'darwin' && app.isPackaged) || testApps);
// Asked now, while the window is being made, so the first read of this computer's tools doesn't wait on a shell's startup.
void searchPath();
/** This build's name in a home's sync record: its app's bundle id (the standard app's, the alpha's or a custom build's own). */
const BUILD = own.bundleId;
/** The marketplace a bundled build carries, as unpacked at open (bundle.ts); undefined for any other build, or when it couldn't be unpacked. */
let bundle: ActiveBundle | undefined;
let window: BrowserWindow;
let current: { mode: HomeMode; home: string; label: string; canonical: string; issues?: Partial<Record<'plugins' | 'library', SourceIssues>> } | undefined;
/** Pending receipt for undoing the last source removal in the open home (sources.ts createSourceUndo). */
const sourceUndo = createSourceUndo();
/** Whether the open home can be written; read with each view, so the menus can say "preview only" like the window. */
let homeWritable = true;
let lastManagedCount = 0;
/** The open home's profiles as last read, with the one in use before (ProfilesView `inferred`), for the menu bar's Profile menu. */
let lastProfiles: ProfilesView = { profiles: [] };
/** One-shot inferred profile id to restore after undoing an Apply (so the status bar returns to `<Profile> · changed`). */
let restoreInferred: { home: string; id: string } | undefined;
/** The home those were read in (followProfiles): another home's starts with nothing remembered. */
let lastHome: string | undefined;
/** The library's live items as last read (profileplan.ts LiveItem): which profile is in use is worked out from them. */
let lastItems: LiveItem[] = [];
/** The plugins' items as the last view read them (profileplan.ts pluginLive), the page's own read: which profile is in use is worked out from them too. */
let lastPlugins: PluginLive[] = [];
let practiceHome: string | undefined;

/** Files in the package are read-only, so practice happens on a throwaway copy made for this launch. */
async function copyFixture(source: string, target: string) {
  await mkdir(target, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (entry.isDirectory()) await copyFixture(join(source, entry.name), join(target, entry.name));
    else await writeFile(join(target, entry.name), await readFile(join(source, entry.name)));
  }
}

async function ensurePracticeHome(): Promise<string> {
  if (practiceHome) return practiceHome;
  const home = mkdtempSync(join(tmpdir(), 'central-knot-practice-'));
  await copyFixture(join(app.getAppPath(), 'fixtures/home'), home);
  practiceHome = home;
  return home;
}

const overrideFor = (id: HarnessId) => (current?.mode === 'actual' ? envOverride(harnesses[id], process.env) : undefined);

async function read(): Promise<Snapshot[]> {
  const { mode, home } = current!;
  const path = mode === 'actual' ? await searchPath() : '';
  return Promise.all(harnessIds.map(id => discover({
    home, mode, harness: id, configOverride: overrideFor(id),
    searchPath: path,
    binaries: mode === 'actual' ? executableCandidates(home, path, harnesses[id].binary) : [],
    apps: mode === 'actual' ? appCandidates(home, harnesses[id].binary) : [],
    runProbes: mode === 'actual',
  })));
}

/**
 * The read the page's latest view was built from, handed over as the view's readId. A request made right after it
 * (Plugins after a Refresh or a home switch) passes the id back and uses this read rather than reading the home again.
 */
let handoff = { id: 0, home: '', snapshots: [] as Snapshot[] };
/** Word search's index (search.ts searchFollower, in two parts), which follows each view handed over (syncAndView); the page hears each one published. */
const search = searchFollower(tag => send('search:published', tag.home, tag.readId));
/** The view word search followed last, with its own documents (searchdocs.ts libraryDocs), gathered once for it. */
let followed: { view: HomeView; own: Promise<SearchDoc[]> } | undefined;
/**
 * Word search's index follows a view (`next`, each view handed over), or the last one again: its own documents, and the items
 * of the listed plugins installed in no managed tool (searchdocs.ts catalogDocs), worked out again at each, from the plugin text
 * as it is now. Beside the queue: the view never waits for it.
 */
function followSearch(next = followed) {
  if (!next) return;
  followed = next;
  const { view, own } = next;
  const listed = async () => (await carriedMarket?.listings(view.readId).catch(() => undefined))?.sources ?? [];
  void search.follow(view.home, view.readId, async () => [...await own, ...catalogDocs(view, pluginText?.texts() ?? [], await listed())]).catch(error => logFailure('search index', error));
}
/**
 * The plugin text changed (plugintext.ts pushes its count after each fetch, and as its switch turns): word search takes it in
 * from the last view, at once, then at most once every five seconds while it keeps changing, and once at the end.
 */
const textChanged = atMostEvery(5_000, () => followSearch());

function context(snapshots = handoff.home === current!.home ? handoff.snapshots : undefined): ShareContext {
  return {
    home: current!.home, mode: current!.mode, read, build: BUILD, buildName: own.name,
    settingsPath: join(app.getPath('userData'), 'sharing-settings.json'), realHome: homedir(),
    resumeFirst: resumeFirst?.home === current!.home ? resumeFirst.wait : undefined,
    allowActualWrites: writesRealHome(process.platform) && !smoke,
    overrides: Object.fromEntries(harnessIds.map(id => [id, overrideFor(id)])),
    ...(snapshots ? { ways: waysFrom(snapshots) } : {}),
    historyDays: historyDays(), held: heldReason(), log,
  };
}


// ---------- Sync switch, watching and polling (SYN-03, SYN-04) ----------

const syncSettingsPath = () => join(app.getPath('userData'), 'sync-settings.json');
let syncOn = true;
async function loadSyncSetting() {
  try { syncOn = JSON.parse(await readFile(syncSettingsPath(), 'utf8')).syncOn !== false; } catch { syncOn = true; }
}
async function saveSyncSetting(on: boolean) {
  syncOn = on;
  await mkdir(app.getPath('userData'), { recursive: true });
  await writeFile(syncSettingsPath(), `${JSON.stringify({ syncOn: on }, null, 2)}\n`);
  refreshTray();
  // Plugin updates pause with Automatic sync (off means nothing is written to the tools in the background).
  await pluginUpdatesSwitched(on);
}
/** A switch that plugin updates follow was turned (their own in Settings, or Automatic sync): the page hears of it, and turned on, a check that is due runs now. */
async function pluginUpdatesSwitched(on: boolean) {
  if (!pluginUpdates) return;
  send('plugin-updates:changed', await pluginUpdates.view());
  if (on) void pluginUpdates.tick().catch(error => logFailure('plugin updates', error));
}

/** Sends the page a message, when there is a window to send it to. */
function send(channel: 'history:changed' | 'sync:changed' | 'sync:request' | 'settings:changed' | 'navigate' | 'updates:changed' | 'plugin-updates:changed' | 'plugin-text:changed' | 'session-costs:changed' | 'said' | 'window:shown' | 'search:published', ...args: unknown[]) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

// ---------- Running in the background (PLT-03, PLT-04, D-36) ----------

/** The home last opened, so a start at sign-in syncs it again; and whether to start at sign-in (on by default). */
interface AppSettings { home?: { mode: HomeMode; path?: string }; startAtSignIn?: boolean; /** The first close said once that Central Knot keeps running. */ closeExplained?: boolean; /** Light, dark, or as the system is set (the default). */ appearance?: Appearance; /** How long History keeps things. */ historyDays?: HistoryDays; /** Plugins are updated automatically (pluginupdates.ts). */ pluginUpdates?: boolean; /** What marketplace plugins hold is read (plugintext.ts); on unless turned off. */ pluginText?: boolean; /** An update prepared for the next launch to report on (updater.ts). */ update?: PendingUpdate;
  /** Each home's managed tools as its last pass saw them, and the arrivals its Overview says, by home (arrivals.ts ToolsSeen; read through seenIn). */ toolsSeen?: Record<string, unknown>;
  /** Current read issues dismissed per canonical home and reader (sourceissues.ts). */ dismissedReads?: Record<string, unknown>;
  /** Each home where session costs are kept under `.central-knot/sessions/`, by canonical home path (sessionkeep.ts); absent until enabled. */ keepSessionCosts?: Record<string, unknown>;
  /** Each home's compact saved MCP sign-in outcomes (mcpsignin.ts SavedSigninRecord[]), by canonical home path; skipped for Practice. */ signinKept?: Record<string, unknown> }
const appSettingsPath = () => join(app.getPath('userData'), 'app-settings.json');
let appSettings: AppSettings = {};
/** app-settings.json as read: {} where there is none (a first launch), its object, or undefined where it is there and can't be read as one (values.ts jsonObject). */
const readSettingsFile = (path: string) => readFile(path, 'utf8').then(jsonObject, (error: unknown) => (errorCode(error) === 'ENOENT' ? {} : undefined));
/**
 * An app-settings.json that couldn't be read at this launch, until its note is closed (types.ts HomeView settingsUnread): where it
 * is kept aside (`keptAs`), or, absent, that it is still in place, since it couldn't be moved (no save writes over it).
 */
let settingsUnread: { keptAs?: string } | undefined;
/**
 * No file is a first launch: every setting at its default. A file that is there and can't be read is kept beside it, never
 * written over (share.ts keepUnreadable; where it can't be moved, every save fails until it can: saveAppSettings), and every
 * setting starts at its default; the page says so, and the home opened in its place waits for Resume (startHome). A field of
 * the wrong type falls back to its default alone, where it is read.
 */
async function loadAppSettings() {
  const path = appSettingsPath(), saved = await readSettingsFile(path);
  appSettings = saved ?? {};
  if (saved) return;
  settingsUnread = { keptAs: await keepUnreadable(path).catch(() => undefined) };
  log(`settings: ${path} couldn’t be read, so every setting starts at its default; the old file is ${settingsUnread.keptAs ? `kept as ${settingsUnread.keptAs}` : 'still in place: it couldn’t be moved'}`);
}
/**
 * Every writer (the Settings page, the menu bar menu, the app menu, the first-close dialog, a home switch) saves through this
 * one chain, so writes never interleave. Each merges only its own fields into the settings as last saved, and keeps fields
 * this version doesn't know. It is not the sync queue: a settings change never waits behind sync. The memory copy changes
 * only once the file is written, so a failed save leaves the last saved value in force; the page hears of every saved change.
 */
let settingsWrites: Promise<unknown> = Promise.resolve();
let pendingSettings = 0;
function saveAppSettings(change: Partial<AppSettings> | ((saved: AppSettings) => Partial<AppSettings>)): Promise<void> {
  pendingSettings++;
  const write = settingsWrites.then(async () => {
    const patch = typeof change === 'function' ? change(appSettings) : change;
    if (!Object.keys(patch).length) return;
    const next = { ...appSettings, ...patch };
    if (!smoke) {
      const path = appSettingsPath();
      // Renaming needs only the folder's permission. Respect a read-only settings file too.
      try { await access(path, constants.W_OK); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
      // One there that can't be read is kept aside first, never written over; where it can't be moved, the save fails.
      if (!(await readSettingsFile(path))) { const keptAs = await keepUnreadable(path); if (settingsUnread) settingsUnread.keptAs = keptAs; }
      await writeDurably(path, `${JSON.stringify(next, null, 2)}\n`);
    }
    appSettings = next;
    // The login item follows the saved choice before anyone hears of it, so what they read back is the system's answer to it.
    if ('startAtSignIn' in patch) await applySignIn();
    refreshTray();
    send('settings:changed');
  });
  settingsWrites = write.catch(() => undefined).finally(() => { pendingSettings--; });
  return write;
}
function readIssues(reader: 'plugins' | 'library') {
  const key = JSON.stringify([current!.canonical, reader]);
  return (current!.issues ??= {})[reader] ??= sourceIssues(key, record(appSettings.dismissedReads)?.[key],
    ids => saveAppSettings(saved => {
      const dismissedReads = { ...record(saved.dismissedReads) };
      if (ids.length) dismissedReads[key] = ids; else delete dismissedReads[key];
      return { dismissedReads };
    }), error => logFailure('settings', error));
}

/** Serialized per-home MCP sign-in persistence in `app-settings.json`: joins `settingsWrites` synchronously on arrival and lets reopen/Quit observe pending writes. */
const signinKeeper = createSigninKeeper(
  () => appSettings.signinKept,
  change => saveAppSettings(saved => change(saved.signinKept) ?? {}).catch(error => logFailure('settings', error)),
  () => settingsWrites,
  isAbsolute,
);
const appearances: Appearance[] = ['system', 'light', 'dark'];
/** The settings as the page shows them; a stored value this version doesn't offer counts as the default. */
const appearance = (): Appearance => appSettings.appearance && appearances.includes(appSettings.appearance) ? appSettings.appearance : 'system';
const isHistoryDays = (value: unknown): value is HistoryDays => historyDayChoices.includes(value as HistoryDays);
const historyDays = (): HistoryDays => isHistoryDays(appSettings.historyDays) ? appSettings.historyDays : defaultHistoryDays;
/**
 * Counts History window changes asked for: a queued one whose number is no longer the latest was overtaken and does nothing.
 * The page can't overtake itself (its row takes no other change until main answers); this is the backstop for a second caller.
 */
let historyRequests = 0;
/**
 * Every window change takes its turn in the queue, in the order asked, so none runs beside a sync pass or another change.
 * Whether it is shorter (and so prunes) is decided against the saved window when its turn comes, and one a newer request
 * overtook while it waited does nothing: the newest choice wins and an outdated shorter one never prunes. History reads the
 * saved window either way, so a prune that fails is logged and reported, never undoes the saved window.
 */
async function changeHistoryWindow(days: HistoryDays): Promise<HistoryWindowSaved> {
  const asked = ++historyRequests;
  const pruned = await queued(async (): Promise<HistoryPrune | undefined> => {
    if (asked !== historyRequests) return undefined;
    const shorter = days < historyDays();
    await saveAppSettings({ historyDays: days });
    if (!shorter) return undefined;
    if (!current) return 'no-home';
    return pruneHistory(context()).catch(error => { logFailure('history prune', error); return 'failed' as const; });
  });
  return { settings: preferences(), pruned };
}
/** Whether plugins are updated automatically: as chosen in Settings, else the default. */
const pluginUpdatesOn = () => (typeof appSettings.pluginUpdates === 'boolean' ? appSettings.pluginUpdates : PLUGIN_UPDATES_DEFAULT);
const pluginTextOn = () => appSettings.pluginText !== false;
const preferences = (): AppPreferences => ({ appearance: appearance(), signIn: signIn(), historyDays: historyDays(), pluginUpdates: pluginUpdatesOn(), pluginText: pluginTextOn(), tray: !!tray,
  ...(custom ? { build: aboutBuild(custom, app.getVersion(), bundle && { name: custom.marketplace?.displayName ?? bundle.release.marketplace, date: releaseDate(bundle.release) }) } : {}) });
/**
 * Opens the folder of Central Knot's own log in Finder or Explorer, the log selected; before anything was logged, just the
 * folder it goes in. Linux always just opens the folder: selecting a file there depends on the file manager and, like every
 * selection, reports nothing back, while opening the folder says why it couldn't. So a selection can only be taken as done;
 * the page says which it got.
 */
async function openLogFolder(): Promise<LogFolderOpened> {
  const logged = await access(logPath()).then(() => true, () => false);
  if (logged && process.platform !== 'linux') { shell.showItemInFolder(logPath()); return { selected: true, logged }; }
  const failed = await shell.openPath(app.getPath('userData'));
  if (failed) throw new Error(failed);
  return { selected: false, logged };
}
let cachedLogAnalysis: { length: number; hash: string; analysis: LogAnalysis } | undefined;
const classifyLegacyGit = (message: string): 'xcode-license' | 'xcode-tools' | undefined => {
  if (message.includes(XCODE_LICENSE_PROBLEM)) return 'xcode-license';
  if (message.includes(XCODE_TOOLS_PROBLEM)) return 'xcode-tools';
  const state = gitSetupFailure(1, message, 'repository')?.state;
  return state === 'xcode-license' || state === 'xcode-tools' ? state : undefined;
};
/**
 * The log's last `count` lines for Settings' Show log, read whole (trimLog halves it at each start once it passes a megabyte);
 * none before anything was logged. Analysis is cached by (length, sha256) so Raw-log "Show earlier lines" avoids re-scanning
 * without pinning the raw log string in memory.
 */
async function readLog(count: unknown): Promise<LogTail> {
  if (!Number.isInteger(count) || (count as number) < 1) throw new Error('Invalid line count.');
  const text = await readFile(logPath(), 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return ''; throw error; });
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const shown = lines.slice(-(count as number));
  const hash = createHash('sha256').update(text).digest('hex');
  const analysis = cachedLogAnalysis?.length === text.length && cachedLogAnalysis.hash === hash
    ? cachedLogAnalysis.analysis : analyzeLog(lines, { classifyLegacy: classifyLegacyGit });
  cachedLogAnalysis = { length: text.length, hash, analysis };
  return { lines: shown, earlier: lines.length - shown.length, analysis };
}
/**
 * Applies the appearance setting. Electron's theme source decides `prefers-color-scheme` for the page, so every page's
 * light and dark styles follow it; the window's own background (seen while it draws) follows too.
 */
function applyAppearance() {
  nativeTheme.themeSource = appearance();
  if (window && !window.isDestroyed()) window.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#000000' : '#fbfbfc');
}
/** Shows the window on one of its pages (the Settings… menu item). */
function showPage(page: string) {
  showWindow();
  send('navigate', page);
}

const signInFacts = () => ({ platform: process.platform, packaged: app.isPackaged, exe: app.getPath('exe'), smoke, appImage: process.env.APPIMAGE });
/** Linux: this app's own desktop files and where they go in the home it runs in (signin.ts); only read where whyNoSignIn has no reason, so from an AppImage. */
const linux = () => ({ places: linuxPlaces(app.getPath('home'), process.env, own.bundleId), app: { name: own.name, id: own.bundleId, appImage: process.env.APPIMAGE! } });
/** Whether Central Knot starts at sign-in, as the system has it now, and why not where it can't (see signin.ts). */
const signIn = () => signInState(signInFacts(), () => (process.platform === 'linux' ? readAutostart(linux().places) : app.getLoginItemSettings({ args: signInArgs })));
/**
 * Registers or removes the login item as last chosen (on Linux, writes or removes the autostart file). Only a save calls it (the
 * first launch's too), never a start: one the person turned off in the system stays off. A system that refuses (a Windows
 * policy, a file Central Knot didn't write in its place on Linux) is logged; whoever asked then reads the system's answer.
 */
async function applySignIn() {
  if (whyNoSignIn(signInFacts())) return;
  const on = appSettings.startAtSignIn !== false;
  try {
    if (process.platform !== 'linux') app.setLoginItemSettings({ openAtLogin: on, args: signInArgs });
    else if (!(await placeAutostart(linux().places, linux().app, on))) log(`start at sign-in: ${linux().places.autostart} wasn’t written by Central Knot, so it is left as it is`);
  } catch (error) { logFailure('start at sign-in', error); }
}
/** Linux, from an AppImage: its launcher entry and icon, in place and pointing at the AppImage where it is now (signin.ts keepEntries). */
async function keepLauncher() {
  if (process.platform !== 'linux' || whyNoSignIn(signInFacts())) return;
  try {
    for (const line of await keepEntries(linux().places, linux().app, readFileSync(join(__dirname, '../assets/icon.png')))) log(`desktop: ${line}`);
  } catch (error) { logFailure('launcher entry', error); }
}
/** On by default (PLT-03): registered at the first launch of an installed app, then left alone. */
async function firstSignIn() {
  if (whyNoSignIn(signInFacts()) || appSettings.startAtSignIn !== undefined) return;
  await saveAppSettings({ startAtSignIn: true });
}
/** Every place that turns it on or off (Settings, both menus, the first-close dialog) saves through the settings chain. */
const setStartAtSignIn = (on: boolean) => saveAppSettings({ startAtSignIn: on });
/** A menu or the dialog has nowhere to say a save failed: it is logged, and the menus go back to the system's answer. */
const saveSignInQuietly = (on: boolean) => void setStartAtSignIn(on).catch(error => { logFailure('start at sign-in', error); refreshTray(); });
/** The checkbox both menus show: the system's answer, the reason beside it, and changeable only where it can be. */
function signInItem(): MenuItemConstructorOptions {
  const state = signIn();
  // Held (heldReason), a build adds no login item, and none is changed from its menus.
  return { label: signInLabel(state), type: 'checkbox', checked: state.on, enabled: state.available && !heldReason(), click: item => saveSignInQuietly(item.checked) };
}
/** Where the person finishes or undoes it in the system's own settings: fixed places, never one the page names. */
function openSignInSettings(): Promise<void> {
  if (process.platform === 'darwin') return shell.openExternal('x-apple.systempreferences:com.apple.LoginItems-Settings.extension');
  if (process.platform === 'win32') return shell.openExternal('ms-settings:startupapps');
  return Promise.reject(new Error('No sign-in settings to open on this system.'));
}
const startedHidden = () => process.argv.includes('--hidden') || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin);

let tray: Tray | undefined;
let quitting = false;
let updater: ReturnType<typeof startUpdater> | undefined;
/** Sync changed something while the window was closed or in the background: the menu bar icon shows it until seen. */
let unseen = false;
/** The same for plugins updated automatically, or an update that failed; its menu line opens the Plugins page, where the note is. */
let unseenPlugins: 'updated' | 'failed' | undefined;
/** A plugin update's tool command under way: Quit waits for it (see before-quit), so what follows it is never cut off. */
let pluginStep: Promise<unknown> | undefined;
let pluginUpdates: ReturnType<typeof autoUpdates> | undefined;
/** The reading of what marketplace plugins hold (plugintext.ts): begun when a home opens, stopped at quit. */
let pluginText: PluginTextJob | undefined;
/** Per-home session-cost keeping consent and 15-minute sweep scheduler (sessionkeep.ts). */
let sessionKeep: ReturnType<typeof createSessionKeeper> | undefined;
/** Whether plugin checks run by themselves in this launch (an end-to-end run holds them still). */
let pluginChecksRun = false;
function showWindow() {
  // Startup makes the first window. macOS sends `activate` during startup too: that must never make a second one.
  if (!app.isReady() || !window) return;
  if (window.isDestroyed()) { createWindow(true); return; }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  joinDock();
  // Said here, not from the window's own show event, which macOS sends only once the window is seen on a screen; and said again
  // each time the page loads (createWindow), so a page not yet listening when the window showed still hears it.
  windowShown = true;
  send('window:shown');
}
/** Whether the window has shown since it was made (a start at sign-in makes it hidden): the page is told at each show and each load. */
let windowShown = false;
/**
 * On a Mac, Central Knot is in the Dock (and the ⌘Tab list) only while it has a window: closed, it runs from its menu bar icon
 * alone. A minimised or hidden (⌘H) window still counts as one. Electron drops a request to leave made within a second of the
 * icon's return, so leaving is asked again until it holds or a window is back.
 */
let leavingDock: NodeJS.Timeout | undefined;
let menuBarOnly = false;
let joiningDock = false;
const dock = () => (process.platform === 'darwin' ? app.dock : undefined);
function leaveDock() {
  if (!tray || quitting) return;
  menuBarOnly = true;
  askToLeaveDock();
}
function askToLeaveDock(tries = 10) {
  clearTimeout(leavingDock);
  if (!menuBarOnly || quitting) return;
  dock()?.hide();
  if (tries > 0 && dock()?.isVisible()) leavingDock = setTimeout(() => askToLeaveDock(tries - 1), 400);
}
function joinDock() {
  clearTimeout(leavingDock);
  menuBarOnly = false;
  if (joiningDock || !dock() || dock()?.isVisible()) return;
  joiningDock = true;
  // macOS hands the front to the Dock while the icon is added, so the window is brought forward again once it is there. A
  // window closed meanwhile leaves the Dock again.
  void dock()?.show().then(() => {
    joiningDock = false;
    if (menuBarOnly) askToLeaveDock();
    else if (window && !window.isDestroyed() && window.isVisible()) { app.focus({ steal: true }); window.focus(); }
  });
}
/** One status line for both menus: where, and any news. */
function statusLine() {
  const where = current?.label ?? 'No home open yet';
  return unseen ? `Sync made changes · Show (${where})` : unseenPlugins ? `${unseenPlugins === 'updated' ? 'Plugins were updated' : 'A plugin couldn’t be updated'} · Show (${where})` : `Home: ${where}${current && lastManagedCount === 0 ? ' · nothing synced yet' : ''}`;
}
/** The status line's click: the window, on Plugins when what is unseen is an automatic update. */
const showNews = () => (unseenPlugins && !unseen ? showPage('plugins') : showWindow());
/**
 * A choice in the Profile menu: a switch, unless the profile is in use already (an empty switch would replace the last band's
 * Undo; the menu is only drawn again, since a checkbox item ticks itself when clicked). A switch that couldn't start waits on the
 * page with sync's results; one that changed something goes to the page's band with a fresh view (and Undo where History offers
 * it). The menus then follow the library.
 */
function switchFromMenu(id: string) {
  if (inUse(lastProfiles.profiles, lastItems, lastPlugins).some(profile => profile.id === id)) { refreshTray(); return; }
  void fromTray(async () => {
    if (!current) return;
    const tools = await toolsNow(), result = await switchProfile(context(), tools, id, pluginSide(tools));
    if (result.stopped) pendingResults.push({ item: 'Profile', outcome: 'failed', message: result.stopped });
    pendingResults.push(...result.results.filter(item => item.outcome === 'failed'));
    // Return true so fromTray knows the fresh view already reached the page and skips the redundant sync:changed reread.
    if (result.event && window && !window.isDestroyed()) { window.webContents.send('profile:switched', { ...result, view: await syncThenView() }); return true; }
    await refreshMenus(tools);
  });
}

/**
 * Profile: one click switches, from the menu bar or the app menu. The label names the profile in use (worked out, or the one last
 * switched to, changed: profileplan.ts profileNow), each profile is a checkbox item ticked while it is in use. Before any profile
 * exists, "Profiles…" opens the page that makes one.
 */
function profileMenu(): Electron.MenuItemConstructorOptions {
  if (!lastProfiles.profiles.length) return { label: 'Profiles…', enabled: !!current, click: () => showPage('profiles') };
  const usable = homeWritable && !heldReason() && !!current, now = profileNow(lastProfiles, lastItems, lastPlugins);
  return { label: `Profile: ${now.name}`, submenu: [
    // One not offered (nothing in it or wholly held by an off plugin: switchOffer) is shown disabled, as on the Profiles page; checked in-use rows stay enabled.
    ...lastProfiles.profiles.map(profile => {
      const empty = !switchable(profile, lastItems, lastPlugins), checked = now.inUse.includes(profile), name = nameNow(now, profile);
      const offered = !empty && (checked || switchOffer(profile, lastItems, lastPlugins, true).offered);
      return { label: empty ? `${name} (empty)` : `${name} · ${switchPreview(profile, lastItems, lastPlugins).card}`, type: 'checkbox' as const, checked, enabled: usable && offered, click: () => switchFromMenu(profile.id) };
    }),
    { type: 'separator' },
    { label: 'Edit profiles…', click: () => showPage('profiles') },
  ] };
}

/** Automatic sync and Sync once, as both menus carry them: shown, not offered, where nothing may be written (preview only, or held: heldReason, which no menu calls preview only). */
function syncItems(): MenuItemConstructorOptions[] {
  const usable = homeWritable && !heldReason();
  return [
    { label: usable || heldReason() ? 'Automatic sync' : 'Automatic sync (paused: preview only)', type: 'checkbox', checked: syncOn && usable, enabled: usable, click: item => void fromTray(async () => { await saveSyncSetting(item.checked); }) },
    { label: 'Sync once (automatic sync stays off)', toolTip: 'Apply waiting changes once', visible: !syncOn && usable, enabled: !!current && !syncOnceRunning, click: () => {
      if (!window.isDestroyed()) send('sync:request');
      else void syncOnce(current?.home).catch(error => logFailure('Sync once', error));
    } },
  ];
}

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Open Central Knot', click: showWindow },
    { label: 'Settings…', click: () => showPage('settings') },
    { type: 'separator' },
    profileMenu(),
    { type: 'separator' },
    // The status line says where, and any news; the checkbox below already says whether sync is on.
    { label: statusLine(), enabled: unseen || !!unseenPlugins, click: showNews },
    ...syncItems(),
    { type: 'separator' },
    signInItem(),
    { type: 'separator' },
    { label: syncOn && homeWritable && lastManagedCount > 0 ? 'Quit Central Knot (stops syncing)' : 'Quit Central Knot', click: () => { quitting = true; app.quit(); } },
  ]);
}
function refreshTray() {
  appMenu();
  if (!tray) return;
  tray.setContextMenu(trayMenu());
  const now = lastProfiles.profiles.length ? profileNow(lastProfiles, lastItems, lastPlugins) : undefined, profile = now?.name;
  tray.setToolTip(`Central Knot${profile ? ` · Profile: ${profile}` : ''}${unseen ? ': sync made changes' : unseenPlugins === 'updated' ? ': plugins were updated' : unseenPlugins ? ': a plugin couldn’t be updated' : ''}`);
  // The profile in use is always in sight: its name sits beside the menu bar icon (`Everyday · changed`, or No profile when none is).
  // Shortened past 20 characters, so a long name can't crowd the menu bar (the full name is in the tooltip and the menu): the
  // name is cut, never ` · changed`.
  const cut = (name: string, room: number) => (name.length > room ? `${name.slice(0, room - 1)}…` : name);
  const short = now?.changed ? changedName(cut(now.changed.name, 20 - CHANGED.length)) : profile && cut(profile, 20);
  if (process.platform === 'darwin') tray.setTitle(`${unseen || unseenPlugins ? '•' : ''}${short ? ` ${short}` : ''}`.trim());
}
/** Page and menu share one request, admitted before the queue so repeat clicks cannot start another. */
let syncOnceRunning = false;
async function syncOnce(home: unknown) {
  if (syncOnceRunning || !current || current.home !== home) return null;
  syncOnceRunning = true;
  refreshTray();
  try {
    return await queued(async () => {
      if (home !== current?.home) return null;
      const { view, passes } = await syncAndView(true);
      const { access, gate } = view.sync;
      const stopped = !access.allowed ? access.reason : 'reason' in gate ? gate.reason : undefined;
      const synced = passes.flatMap(pass => pass.synced ?? []);
      const runChanged = (run: { writes: number; notices?: unknown[] } | undefined) => !!run && (run.writes > 0 || !!run.notices?.length);
      const instructions = passes.flatMap(pass => pass.instructions ?? []);
      const did = instructions.some(pass => !!pass.outcome) || synced.some(pass => runChanged(pass.skills) || runChanged(pass.servers) || runChanged(pass.agents));
      return { view, did, ...syncOnceReport(synced, stopped, instructions) };
    });
  } finally { syncOnceRunning = false; refreshTray(); }
}
/** Menu bar actions take their turn like the page's, then tell the page (unless `work` already sent a fresh view). */
async function fromTray(work: () => Promise<boolean | void>) {
  const told = await queued(work).catch(() => undefined);
  refreshTray();
  if (!told) send('sync:changed');
}
/**
 * The app menu carries the menu bar's controls too, so they are always reachable: a crowded menu bar (or the notch) can hide the
 * icon. Edit and Window keep the standard shortcuts (copy, paste, close, minimise).
 */
function appMenu() {
  // Off macOS the window has no menu bar: the tray icon carries these controls, and Electron's stock developer menus never show.
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' },
      { label: 'Check for Updates…', click: () => { showPage('settings/updates'); void updater?.check(); } },
      { label: 'Settings…', accelerator: 'Command+,', click: () => showPage('settings') },
      profileMenu(),
      // The same status line as the menu bar menu: where, and any news.
      { label: statusLine(), enabled: unseen || !!unseenPlugins, click: showNews },
      { type: 'separator' },
      ...syncItems(),
      signInItem(),
      { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
      { type: 'separator' },
      { label: syncOn && homeWritable && lastManagedCount > 0 ? 'Quit Central Knot (stops syncing)' : 'Quit Central Knot', accelerator: 'Command+Q', click: () => { quitting = true; app.quit(); } },
    ] },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]));
}

/** The app's colour icon: the window's and the tray's off a Mac (macOS takes the app's icon from its bundle). */
const appIcon = join(__dirname, '../assets/icon.png');
/**
 * The menu bar or tray icon. A Linux desktop has a tray only while something holds its session bus's StatusNotifierWatcher
 * (platform.ts). At sign-in the panel that holds it may still be starting, so a start at sign-in (--hidden) asks again, about once
 * a second for about ten seconds (trayWithin), before it decides there is none and its window shows; any other start asks once
 * and isn't held up. A Mac never asks.
 */
async function makeTray() {
  if (smoke || tray) return;
  // A Linux desktop with no system tray would show no icon, and Quit is only in its menu: with no tray, closing the window quits.
  if (process.platform === 'linux' && !(await trayWithin(startedHidden() ? TRAY_ASKS : 1))) { log('no system tray on this desktop: closing the window quits'); return; }
  // On a Mac a template image, which macOS draws in the menu bar's own colours; elsewhere the colour icon, seen on a dark panel too.
  const mac = process.platform === 'darwin';
  const image = mac ? nativeImage.createFromBuffer(Buffer.from(trayIconPng, 'base64'), { scaleFactor: 2 })
    : nativeImage.createFromPath(appIcon).resize({ width: 64 });
  image.setTemplateImage(mac);
  tray = new Tray(image);
  tray.on('click', () => { if (process.platform !== 'darwin') showWindow(); });
  // Its menu is rebuilt as the pointer reaches the icon, so it shows a change made in System Settings while no window was open.
  tray.on('mouse-enter', () => tray?.setContextMenu(trayMenu()));
  refreshTray();
}

/** What passes did since the page last read, so no notice is lost between reads. */
let pendingResults: DestinationResult[] = [], pendingNotices: SyncNotice[] = [];
let pendingServerNotices: SyncNotice[] = [], pendingAgentNotices: SyncNotice[] = [];
/** Why the last background pass's kinds stopped (homepass.ts passTells `stopped`), so only a new reason tells an open page at once. */
let lastStopped = '';

interface ServersAndAgentsResult { serverNotices: SyncNotice[]; agentNotices: SyncNotice[]; changed: boolean; settling: boolean }
/**
 * `synced`: the original results by kind for Sync once. `seen`: what a person would see of the home as the pass read it
 * (homepass.ts pageSees), compared with what the page was last given (seenChanged).
 * `told`: what the page is told of the pass, every kind alike (homepass.ts passTells); `done`: every result and owed hold
 * (`results` and `unread`) of the pass, all three kinds, for a caller that says what it did (a tool's Manage switch). `kept`: a pass for a view whose every kind left the
 * home as it read it (homepass.ts HomePass untouched): each kind's read and the plugins it read, for that view (syncAndView).
 */
interface BackgroundPass { activity?: boolean; instructions?: InstructionPass; synced?: HomePass['synced']; seen?: string; skills?: LibraryPass; serversAndAgents?: ServersAndAgentsResult; told?: ReturnType<typeof passTells>;
  done?: DestinationResult[]; kept?: Pick<ShareContext, 'kept' | 'reads'> }

// Git Pull and its Undo already own the event. Exclude only their confirmed file writes at the next pass.
const observeConfiguration = configurationObserver();
const gitWrites = new Map<string, InstructionWrite[]>();
function repoContext() {
  const shared = context();
  shared.instructionWritten = file => gitWrites.set(shared.home, [...gitWrites.get(shared.home) ?? [], file]);
  return shared;
}

/** Each reason the move of plugin parts waited that the log has had this launch (pass). */
const partsWaitsLogged = new Set<string>();
/** Each reason what the page sees couldn't be made (homepass.ts seenFailed) that the log has had this launch (pass). */
const seenFailures = new Set<string>();
/** Why the move of plugin parts waits, as the last pass gave it (homepass.ts partsWait); none when it doesn't. The Plugins page says it (MarketplaceHost partsWait). */
let partsWaiting: string | undefined;
/**
 * One pass on the open home: writes only with Sync on (or when asked explicitly); with Sync off nothing is done in the
 * background, and an edit or a deletion waits for Sync or a click on its item. `snapshots`: the caller's read of the home,
 * which the pass uses instead of reading it again. `forView`: collect each kind's read (librarypass.ts KeptReads) and return
 * it with the plugins read in `kept` when every kind left the home as it read it, so syncAndView can build the view from them.
 * What a pass does, in order, is homepass.ts homePass: a profiles file from before profiles were sets of items is moved before
 * anything else, either way (it does nothing once moved), so no click comes before it.
 */
async function pass(snapshots: Snapshot[], explicit = false, forView = false): Promise<BackgroundPass> {
  const shared: ShareContext = { ...context(snapshots), read: async () => snapshots, reads: new Map(), ...(forView ? { kept: new Map() } : {}) };
  // While plugin parts from before the library wait to be moved there, the plugins record's first read comes first (its install
  // alpha 1 waited for read from pluginUpdates, made before any pass), and the move may read a plugin (homepass.ts step 2).
  const pluginNow = await carriedMarket?.beforeParts().catch((error: unknown) => { logFailure('plugins record', error); return undefined; });
  const managed = await managedNow(shared, snapshots), since = passStarts(current!.home);
  // The tools seen before, seeded from the records before this pass adds a tool to them; then what this pass saw (arrivals.ts).
  const before = await toolsSeenBefore(shared, managed);
  const { synced, seen, seenFailed, profilesFailed, partsFailed, partsWait, untouched } = await homePass(shared, managed, syncOn || explicit, pluginNow);
  const instructions = await instructionPass(shared, snapshots, !!synced, instructionDraftActive)
    .catch((error: unknown): InstructionPass => {
      logFailure('instruction sync', error);
      return { seen: 'unreadable', status: 'blocked', stopped: plainError(error) };
    });
  const activity = await observeConfiguration(shared, snapshots, managed, instructions?.outcome, gitWrites.get(shared.home));
  gitWrites.delete(shared.home);
  if (before) await keepToolsSeen(await observe(shared, before, managed, since, synced));
  partsWaiting = partsWait;
  if (profilesFailed !== undefined) logFailure('moving profiles', profilesFailed);
  if (partsFailed !== undefined) logFailure('moving plugin parts', partsFailed);
  // What the page sees couldn't be made: once per launch and reason, as it may fail again at every poll.
  if (seenFailed !== undefined && !seenFailures.has(String(seenFailed))) { seenFailures.add(String(seenFailed)); logFailure('what the page sees', seenFailed); }
  // Why the move of plugin parts waits, once per launch and reason (a home can wait for good: its rows say only "waiting").
  if (partsWait && !partsWaitsLogged.has(partsWait)) { partsWaitsLogged.add(partsWait); log(`plugin parts: waiting to be moved to the library: ${partsWait}`); }
  const observed = { instructions, activity, seen: [seen, instructions?.seen].join('/') };
  if (!synced) return observed;
  const { skills, servers, agents } = synced;
  const done = ([['skills', skills], ['mcp', servers], ['agents', agents]] as const)
    .flatMap(([of, kind]) => [...(kind?.results ?? []), ...(kind?.unread ?? [])].map(result => ({ ...result, of })));
  return { synced, ...observed, skills: skills ?? { results: [], writes: 0, reloads: [] }, done, told: passTells(synced), serversAndAgents: {
    serverNotices: servers?.notices ?? [], agentNotices: agents?.notices ?? [], settling: !!(servers?.settling || agents?.settling),
    changed: !!(servers?.writes || servers?.notices?.length || agents?.writes || agents?.notices?.length) }, ...(untouched && forView ? { kept: { kept: shared.kept, reads: withoutFolderAnswers(shared.reads) } } : {}) };
}

/** Every home's entry the settings keep (AppSettings toolsSeen), an object whatever a hand edit left there. */
const toolsSeen = () => record(appSettings.toolsSeen) ?? {};
/** The open home's managed tools as last seen (arrivals.ts seenBefore); none for the Practice copy, which is made afresh at each launch. */
const toolsSeenBefore = (shared: ShareContext, managed: HarnessId[]) =>
  (current!.mode === 'fixture' ? Promise.resolve(undefined) : seenBefore(toolsSeen()[current!.home], shared, managed));
/** Keeps the open home's tools seen where they changed; a save that fails is logged, and the next pass tries again. */
async function keepToolsSeen(seen: ToolsSeen) {
  const home = current!.home;
  if (JSON.stringify(seen) === JSON.stringify(toolsSeen()[home])) return;
  await saveAppSettings({ toolsSeen: { ...toolsSeen(), [home]: seen } }).catch(error => logFailure('settings', error));
}

/**
 * What a pass tells the page, kept until it reads: every kind's results (homepass.ts passTells), each kept once, so a pass that
 * finds the same failure again adds nothing; and each kind's notices, for its own page.
 */
function keepPass({ told, skills, serversAndAgents }: BackgroundPass) {
  const same = (one: DestinationResult, other: DestinationResult) => one.of === other.of && one.item === other.item && one.harness === other.harness && one.outcome === other.outcome && one.message === other.message;
  for (const result of [...(told?.stopped ?? []), ...(told?.copies ?? [])]) if (!pendingResults.some(known => same(known, result))) pendingResults.push(result);
  pendingNotices.push(...(skills?.notices ?? []));
  pendingServerNotices.push(...(serversAndAgents?.serverNotices ?? []));
  pendingAgentNotices.push(...(serversAndAgents?.agentNotices ?? []));
}

async function syncThenView(): Promise<HomeView> {
  return (await syncAndView()).view;
}

/** The look for other builds, sync, then the view built from the home as sync left it, with the passes that built it in order. */
async function syncAndView(explicit = false, runPass = true): Promise<{ view: HomeView; passes: BackgroundPass[] }> {
  // First, so the held screen is shown before any pass could write: held, the pass below meets writeAccess's refusal. A record
  // taken over on the way is said with the view (a click on the held screen says it itself: carryOn).
  const tookOver = await lookForOthers();
  const nudgedBefore = nudges, before = await read();
  const passes = !runPass ? [] : explicit ? await explicitPass(before) : [await pass(before, false, true)];
  const passed = passes[passes.length - 1], skills = passed?.skills;
  passes.forEach(keepPass);
  if (passed) {
    lookAgainSoon(passed);
    // The page is given this view, and what it sees is this view's own pass's value, silently: the next pass tells it nothing it
    // already has. Not known (Sync off, a refusal, no record), the next value a pass makes tells it.
    lastSeen = passed.seen;
  }
  const caughtUp = pendingResults.splice(0), notices = pendingNotices.splice(0);
  const profiles = await profilesWithLast(context());
  // The home is read again after a pass that may have written (Sync on, or Sync once): a pass that stopped part-way reports
  // no writes, yet may have made some. An observe-only pass, or one that couldn't run, wrote nothing. A pass whose every kind
  // left the home as it read it gives the view its reads (each kind's taken by its view's look: librarypass.ts lookFor), unless
  // the watcher has seen any change since that read began: then the view reads afresh.
  const snapshots = skills && (syncOn || explicit) ? await read() : before;
  const shared: ShareContext = { ...context(), reads: new Map(), ...(nudges === nudgedBefore ? passed?.kept : {}) };
  const writable = (await writeAccess(shared)).allowed;
  const managed = await managedNow(shared, snapshots), present = presentTools(snapshots);
  const syncEverything = (await readRecord(current!.home)).record?.syncEverything;
  const readId = handoff.id + 1;
  const signinKept = current!.mode === 'fixture' ? [] : await signinKeeper.load(current!.canonical);
  const made: HomeView = {
    instructionSeen: passed?.instructions?.seen, instructionStatus: passed?.instructions?.status, instructionScope: passed?.instructions?.scope,
    mode: current!.mode, label: current!.label, home: current!.home, snapshots, syncOn, practice: practiceAvailable(), readId, profiles, ...(tookOver ? { tookOver } : {}), ...(settingsUnread ? { settingsUnread } : {}), ...(signinKept.length ? { signinKept } : {}),
    // Apps that run the tools or read their files are looked for only on this computer, like the tools' own apps.
    ...(current!.mode === 'actual' ? { otherApps: await findOtherApps(current!.home) } : {}),
    sync: { managed, present, writes: await skillFolders(shared, managed), access: await writeAccess(shared), gate: await syncGate(shared),
      caughtUp, syncEverything, arrived: seenIn(toolsSeen()[current!.home])?.arrived ?? [] },
    skills: await skillsView(shared, managed, notices),
    mcp: await serversView(shared, managed, pendingServerNotices.splice(0)),
    agents: await agentsView(shared, managed, pendingAgentNotices.splice(0)),
  };
  // What plugins installed whole bring, read with the home so the Library shows it without Plugins.
  // With the view's reads (its pass's, where it gives them), so each tool's installed plugins are read once for these rows and the boxes.
  made.pluginItems = await readPluginItems(pluginItemsContext(shared.overrides, shared.reads), managed);
  // An explicit plugin selection may exclude only future tools and have no standalone Library item.
  const pluginScope = (await readPluginRecord(shared.home)).record;
  made.pluginScopes = pluginScope?.plugins.filter(p => p.on && (p.fixed || p.except.some(tool => managed.includes(tool))))
    .map(({ source, plugin, marketName, except }) => ({ source, plugin, marketName, selected: managed.filter(tool => !except.includes(tool)) }));
  // Whose own record of its plugins can't be read, as the Plugins page finds it (marketplaces.ts look): what it has isn't known.
  const records = pluginItemsContext(shared.overrides, shared.reads);
  const unreadRec = await Promise.all(managed.filter(takesPlugins).map(async tool => [tool, await unreadableRecordFiles(records, tool)] as const));
  made.pluginRecordsUnread = unreadRec.filter(([, paths]) => paths.length).map(([tool]) => tool);
  if (made.pluginRecordsUnread.length) made.pluginRecordUnreadPaths = Object.fromEntries(unreadRec.filter(([, paths]) => paths.length));
  const hooksOff = (await Promise.all(managed.filter(tool => tool === 'claude-cli' || tool === 'codex-cli').map(async tool => ((await sessionSettings(tool, toolConfigRoot(records, tool))).ownHooksDisabled ? [tool] : [])))).flat();
  if (hooksOff.length) made.hooksDisabled = hooksOff;
  // What the look above found, and where this copy runs from.
  const builds = buildsContext(), outside = builds && runsOutside(builds);
  if (builds && others !== 'unlooked') {
    made.otherBuilds = others;
    if (outside) made.runsOutside = outside;
  }
  const plugins = pluginLive(made);
  made.profiles = followProfiles(made.profiles, homeItems(made, plugins), plugins);
  // Only once the view is built is anything kept about this home, so a switch that fails leaves nothing behind.
  handoff = { id: readId, home: current!.home, snapshots };
  // Word search's index follows the view, gathered from it and built beside the queue: the view never waits for it.
  followSearch({ view: made, own: libraryDocs(shared, made) });
  toolsChangedHere(snapshots);
  addCarriedSoon(managed);
  if (writable !== homeWritable) { homeWritable = writable; refreshTray(); }
  // How many items are managed, so the first-close note says truthfully whether anything syncs (nothing does with no tool managed).
  lastManagedCount = managed.length ? [...made.skills.items, ...made.mcp.items, ...made.agents.items].filter(fact => fact.on).length : 0;
  if (sessionKeep) made.sessionCosts = sessionKeep.view(current!.home);
  return { view: made, passes };
}

/** What turning `tool`'s Manage switch on would do there now (toolchoice.ts whatJoiningDoes): a look at the home as it is, no pass. */
async function joiningNow(tool: HarnessId) {
  const shared = context(), rule = (await readRecord(current!.home)).record?.syncEverything === true;
  return whatJoiningDoes(shared, await managedNow(shared, await read()), tool, rule);
}

/**
 * The plugins of a marketplace that a tool in this computer's own home has installed. A release of the carried
 * marketplace that no longer packs one of them carries it over, so it keeps working there until it is uninstalled. (By
 * the marketplace's name: a tool with another marketplace under that name keeps a same-named plugin here too, which
 * costs a folder and nothing else.)
 */
async function carriedInstalled(marketplace: string): Promise<string[]> {
  const context = { home: homedir(), dataDir: join(app.getPath('userData'), 'plugins'), binaries: {}, overrides: Object.fromEntries(harnessIds.map(id => [id, envOverride(harnesses[id], process.env)])) };
  const found = await Promise.all(pluginTools.map(tool => installedPlugins(context, tool).catch(() => [])));
  return [...new Set(found.flat().filter(plugin => plugin.marketplace === marketplace && plugin.state.state !== 'not-installed').map(plugin => plugin.plugin))];
}

// ---------- A bundled build's feed of newer plugins (ORG-05; bundlefeed.ts) ----------

const FEED_FIRST_MS = 5_000, FEED_EVERY_MS = 4 * 60 * 60_000, FEED_RETRY_MS = 15 * 60_000;
/** The last look at the feed, for the marketplace's About tab. */
let feedSeen: { checked: number; outcome: FeedCheck['outcome']; message: string } | undefined;
let feedTimer: NodeJS.Timeout | undefined;
let feedLook: Promise<void> | undefined;
/**
 * Looks at the feed: shortly after the app opens, every few hours while it runs (window closed too), sooner again after a
 * look that failed, and when asked on the About tab. One look at a time. Newer plugins are put in use in the app's queue;
 * the page then reads the marketplace again and the status bar says what arrived.
 */
function lookAtFeed(): Promise<void> {
  const feed = custom?.feed;
  // Held, not even the build's own folder, which the tools load the carried marketplace from: freed starts it again.
  if (!feed || smoke || heldReason()) return Promise.resolve();
  feedLook ??= (async () => {
    clearTimeout(feedTimer);
    // Read past the app's web cache: a static server gives no cache rules, and a cached manifest would hide a new release for days.
    const result = await checkFeed({ feed, dataDir: app.getPath('userData'), appVersion: app.getVersion(), fetch: (url, init) => net.fetch(url, { ...init, cache: 'no-store' }), keep: carriedInstalled, turn: queued })
      .catch((error): FeedCheck => ({ outcome: 'failed', message: `Couldn’t check for newer plugins: ${error instanceof Error ? error.message : String(error)}` }));
    feedSeen = { checked: Date.now(), outcome: result.outcome, message: result.message };
    log(`feed: ${result.outcome}: ${result.message}${result.detail ? ` (${result.detail})` : ''}`);
    if (result.outcome === 'updated' && result.active) {
      bundle = result.active;
      send('sync:changed');
      send('said', `${custom?.marketplace?.displayName ?? bundle.release.marketplace} ${result.message.charAt(0).toLowerCase()}${result.message.slice(1)}`);
    }
    feedTimer = setTimeout(() => void lookAtFeed(), result.outcome === 'failed' ? FEED_RETRY_MS : FEED_EVERY_MS);
  })().finally(() => { feedLook = undefined; });
  return feedLook;
}

/**
 * What a look at another build of Central Knot, or a click on one, goes by (otherbuilds.ts BuildsContext); the one guard on all
 * of it: undefined, so nothing is looked for, quit or removed, but on a Mac in an installed app (where macOS can say which apps
 * run), or where a test named its stand-ins (CK_TEST_APPS); never in a smoke run.
 */
function buildsContext(): BuildsContext | undefined {
  if (!looksForBuilds) return undefined;
  const places = macPlaces(homedir());
  return {
    own: BUILD, places, home: homedir(), settingsFolder: settingsFolderOf,
    // Test-only, with stand-ins: where this copy is to say it runs from (CK_TEST_OWN_BUNDLE: an Applications folder, the Trash).
    ...(testApps && process.env.CK_TEST_OWN_BUNDLE ? { ownBundle: process.env.CK_TEST_OWN_BUNDLE } : app.isPackaged ? { ownBundle: process.execPath.replace(/\/Contents\/MacOS\/[^/]+$/, '') } : {}),
    trash: places.trash ? intoFolder(places.trash) : bundle => shell.trashItem(bundle),
  };
}

// ---------- One install at a time (otherbuilds.ts; the page's held screen: otherbuildview.ts) ----------

/**
 * What the last look at other builds of Central Knot found (otherbuilds.ts lookForBuilds), never stored: 'unlooked' until the
 * first look answers, so nothing is written before it; undefined where nothing is looked for or an Applications folder can't be read.
 */
let others: OtherBuild[] | undefined | 'unlooked' = looksForBuilds ? 'unlooked' : undefined;
/** Why this build may write nothing now (share.ts ShareContext held): another build is here (model.ts holdingBuild), or the first look hasn't answered. */
function heldReason(): string | undefined {
  const holder = holdingBuild(others);
  if (holder === 'unlooked') return `${own.name} is still looking for other builds of ${PRODUCT} on this Mac, so nothing is written yet.`;
  return holder && `${holder.name} is also ${holder.installed ? 'installed' : 'running'} on this Mac, and only one build of ${PRODUCT} works at a time, so ${own.name} changes nothing in this home or your tools ${holdsUntil(holder)}.`;
}
/**
 * Whether taking over the open home's record carries the Automatic sync and plugin updates of the build it names, `named`
 * (takeOverHome): only from the build this build was just freed from, `freedFrom`, or on this Mac's own home. The look asks it
 * at the take-over, and asks it ahead for the held screen (OtherBuild carries): Replace or Quit of a found build frees this
 * build from it where no other build is found.
 */
const carriesChoices = (named: string, freedFrom: string | undefined) => named === freedFrom || current!.mode === 'actual';
/**
 * The look (syncAndView's first step), and what follows from it: held, the window is shown, even after a start at sign-in.
 * Not held, where the look could answer, a home's record that names another build is taken over (takeOverHome): at launch, at
 * each view and switch of home, and at the look that frees this build, carrying that build's choices where carriesChoices says
 * so. Then, at the first look or freed, what waits for a build that isn't held (freed). Answers what the take-over said for the
 * page, where it said anything.
 */
async function lookForOthers(): Promise<string | undefined> {
  const builds = buildsContext();
  if (!builds) return undefined;
  const before = holdingBuild(others), owner = (await readRecord(current!.home)).record?.owner;
  const found = await lookForBuilds(builds, owner), alone = (build: string) => !!found?.every(other => other.build === build);
  // The held screen's promise, asked ahead: Replace or Quit of the build the record names frees this build from it where it is alone.
  others = found?.map(each => (each.ownsRecord && carriesChoices(each.build, alone(each.build) ? each.build : undefined) ? { ...each, carries: true as const } : each));
  if (others === undefined) log('other builds: an Applications folder can’t be read, so whether another build is here isn’t known; not held');
  if (heldReason() && (window.isDestroyed() || !window.isVisible())) showWindow();
  if (!!heldReason() !== !!before) refreshTray();
  if (heldReason()) return undefined;
  // A look that couldn't answer takes nothing over: whether another build is here isn't known.
  const freedFrom = before === 'unlooked' ? undefined : before?.build;
  const said = Array.isArray(others) && owner && owner !== BUILD ? await takeOverHome(carriesChoices(owner, freedFrom)) : undefined;
  if (before) await freed();
  return said;
}
/** What waits for a build that isn't held: on Linux its launcher entry, its login item at its first open (firstSignIn) and a bundled build's feed. At launch, else once the look finds none. */
async function freed() {
  await keepLauncher();
  await firstSignIn();
  if (custom?.feed) { clearTimeout(feedTimer); feedTimer = setTimeout(() => void lookAtFeed(), FEED_FIRST_MS); }
}
/**
 * After a click on the build that holds this one (Replace, or Quit X): the look again, which takes the home's record over where
 * this build is free now (lookForOthers); what that said comes first. Then the view.
 */
async function carryOn(other: OtherBuild, outcome: BuildOutcome): Promise<BuildOutcome & { view: HomeView | null }> {
  log(`other build: ${other.name} (${other.build}): ${outcome.said}`);
  const said = [await lookForOthers(), outcome.said].filter(Boolean).join(' ');
  return { said, done: outcome.done, ...(outcome.show ? { show: outcome.show } : {}), view: await syncThenView() };
}
/**
 * Takes the open home's record over from the build it names (share.ts takeOverSync), the one place a record changes hands; only
 * the look calls it (lookForOthers). First, where that build's settings folder is found and the home may be written, History's
 * days, the longer of the two, so no take-over shortens History (keepSettingsOf). Then the record. Then, with `carry`, that
 * build's Automatic sync and automatic plugin updates too, and the record is remembered as this build's (share.ts remember), so
 * it needn't Resume. Not carried, the home waits for Resume where this build has no memory of this record (an older one's is
 * let go: share.ts forgetStale), and only the log says what happened. A take-over that can't be made (a home that can't be
 * written, a record that can't be written) is logged, and the record and the other choices stay as they were. Answers what the
 * page says with the view: a first sentence short enough for the narrowest status bar, the rest in its (i).
 */
async function takeOverHome(carry: boolean): Promise<string | undefined> {
  const shared = context(), named = (await readRecord(current!.home)).record;
  if (!named) return undefined;
  const found = (await writeAccess(shared)).allowed && await keepSettingsOf(named.owner, false);
  // A record that can't be written (a read-only folder) fails here: logged, and the view is built as it would have been.
  const taken = await takeOverSync(shared).catch((error: unknown) => ({ stopped: error instanceof Error ? error.message : String(error), from: undefined }));
  if (!taken.from) {
    log(`sync: ${current!.home}’s record names ${named.owner}, and it wasn’t taken over: ${taken.stopped}${found ? ' History’s days were kept first (the longer of the two).' : ''}`);
    return undefined;
  }
  if (!carry) {
    await forgetStale(shared, named.generation);
    log(`sync: took over ${current!.home}’s record from ${taken.from}${found ? ', keeping the longer History days' : ' (its settings folder wasn’t found)'}`);
    return undefined;
  }
  const kept = found && await keepSettingsOf(named.owner, true);
  log(`sync: took over ${current!.home}’s record from ${taken.from}${kept ? ', keeping its settings' : ' (its settings folder wasn’t found)'}`);
  await remember(shared, named.generation);
  return kept ? `Took over this home. ${taken.from} managed it before. Its settings for Automatic sync and plugin updates are kept, and History is kept for the longer of the two apps’ History periods.`
    : `Took over this home. ${taken.from} managed it before. Its settings folder wasn’t found, so History is kept for as long as ${own.name} keeps it; `
      + 'older entries go at its next change.';
}
/** Where a build keeps its settings: beside this build's folder, named as every build's is (the standard app's by the package's name, any other's by its bundle id: `own` above). */
const settingsFolderOf = (build: string) => join(dirname(app.getPath('userData')), build === STANDARD_BUILD ? packageInfo.name : build);
/**
 * Another build's own choices that decide what is written, read from its settings folder as that build reads them (a value it
 * never saved is its default) and saved as this build's: History's days always, the longer of the two, since they are this
 * build's for every home it opens and a take-over never shortens History (saved only where that changes them); with `all`,
 * Automatic sync and automatic plugin updates too. False, and nothing saved, where that folder isn't there.
 */
async function keepSettingsOf(build: string, all: boolean): Promise<boolean> {
  const folder = settingsFolderOf(build);
  if (!await access(folder).then(() => true, () => false)) return false;
  const read = (name: string) => readFile(join(folder, name), 'utf8').then(text => record(JSON.parse(text))).catch(() => undefined);
  const theirs = (await read('app-settings.json') ?? {}) as AppSettings;
  const days = Math.max(historyDays(), isHistoryDays(theirs.historyDays) ? theirs.historyDays : defaultHistoryDays) as HistoryDays;
  if (!all) { if (days !== historyDays()) await saveAppSettings({ historyDays: days }); return true; }
  await saveAppSettings({ historyDays: days, pluginUpdates: theirs.pluginUpdates });
  await saveSyncSetting((await read('sync-settings.json'))?.syncOn !== false);
  return true;
}

/** The marketplace feature's own work at open (marketplaces.ts); set once its requests are registered. */
let carriedMarket: ReturnType<typeof registerMarketplaces> | undefined;
/**
 * A bundled build adds its marketplace to the own list of each tool found in this computer's home (ORG-03), after the home
 * was read and outside that read: each tool's own command takes its turn in the queue. The page hears when one was added,
 * and the log keeps what each came to.
 */
function addCarriedSoon(present: HarnessId[]) {
  if (!bundle || !carriedMarket) return;
  void carriedMarket.addCarried(present, queued).then(reports => {
    for (const report of reports) log(`bundle: ${bundle?.release.marketplace} in ${report.tool}: ${report.outcome}: ${report.message}`);
    const added = reports.filter(report => report.outcome === 'added').map(report => report.tool);
    if (!added.length) return;
    // The page reads the tools again, and the status bar says once what was done on the person's behalf: first, that nothing
    // was installed, and short enough to be read whole (About names every tool).
    send('sync:changed');
    send('said', `Nothing was installed: ${custom?.marketplace?.displayName ?? bundle?.release.marketplace} is listed in ${added.length > 2 ? 'your tools' : toolList(added)} (see ${pageNames.plugins}).`);
  }, error => logFailure('adding the carried marketplace to the tools', error));
}

/** Background passes run through the same queue as the page's requests, one at a time, and tell the page when something changed. */
const POLL_MS = 20_000;
let watchers: { close(): void }[] = [];
let poller: NodeJS.Timeout | undefined;
let soon: NodeJS.Timeout | undefined;
let followUp: NodeJS.Timeout | undefined;
/**
 * What a person would see of the open home as the page was last given it (homepass.ts pageSees): each view's own pass's value,
 * undefined where that pass made none (syncAndView), then each background pass's that makes one; a background pass whose value
 * differs tells the page, though it wrote nothing (a found item edited, gained or gone; a plugin installed, removed, switched
 * or changed in place). A background pass that makes no value (Sync off, a refusal, no record, a crash) leaves it; a home
 * switch that fails puts it back (selectHome).
 */
let lastSeen: string | undefined;
function seenChanged({ seen }: BackgroundPass): boolean {
  if (seen === undefined || seen === lastSeen) return false;
  lastSeen = seen;
  return true;
}
const AFTER_SETTLE_MS = SETTLE_MS + 500;
const settling = ({ skills, serversAndAgents, instructions }: BackgroundPass) => instructions?.settling || skills?.settling || serversAndAgents?.settling;

/** Only when a kind reports settling, Sync once waits out the window and reads afresh once. */
async function explicitPass(snapshots: Snapshot[]): Promise<BackgroundPass[]> {
  const first = await pass(snapshots, true, true);
  if (!settling(first)) return [first];
  send('said', 'Waiting briefly in case a tool is still saving its files…');
  await new Promise(done => setTimeout(done, AFTER_SETTLE_MS));
  return [first, await pass(await read(), true, true)];
}

/**
 * Something a pass left inside its settle window (a copy missing just now, or a new one Add found items automatically waits to take
 * in while it is still being saved): look again just after the window. This follow-up writes only with Automatic sync on.
 * Sync once waits for its own reread (explicitPass).
 */
function lookAgainSoon(passed: BackgroundPass) {
  if (settling(passed)) { clearTimeout(followUp); followUp = setTimeout(queueBackgroundPass, AFTER_SETTLE_MS); }
}

/**
 * The menus follow the open home's profiles, the library's items and the plugins' items, which say which profile is in use; the
 * profiles are given back with the one in use before, worked out against the last observation of the same home (profileplan.ts
 * inferredNow), which every view and save main.ts gives carries.
 */
function followProfiles(profiles: ProfilesView, items = lastItems, plugins = lastPlugins): ProfilesView {
  const { inferred: _given, ...read } = profiles, before = lastHome === current?.home ? { view: lastProfiles, live: lastItems, plugins: lastPlugins } : undefined;
  const { fallback, next } = consumeRestore(restoreInferred, current?.home, read.last);
  restoreInferred = next;
  const inferred = inferredNow(before, { view: read, live: items, plugins }, fallback), view: ProfilesView = inferred ? { ...read, inferred } : read;
  lastHome = current?.home;
  if (JSON.stringify([view, items, plugins]) === JSON.stringify([lastProfiles, lastItems, lastPlugins])) return view;
  lastProfiles = view;
  lastItems = items;
  lastPlugins = plugins;
  refreshTray();
  return view;
}

/** The home in `tools` as profiles read it (profileplan.ts PluginHome), read now as a view reads it. */
async function profileHome(tools: HarnessId[]): Promise<PluginHome> {
  const shared: ShareContext = { ...context(), reads: new Map() };
  return { pluginItems: await readPluginItems(pluginItemsContext(shared.overrides, shared.reads), tools), profiles: await profilesWithLast(shared),
    skills: await skillsView(shared, tools), mcp: await serversView(shared, tools), agents: await agentsView(shared, tools) };
}

/**
 * What a profile switch and its Undo are given of the plugins' items (profiles.ts PluginSide): each as it is now in `tools`
 * (profileHome, so a switch queued behind another plans from what that one left), and a run of an item's own switch in its tool,
 * or of a whole plugin's in Claude Code (profileplan.ts wholeRuns), through the Plugins page's own steps (marketplaces.ts setSkill,
 * setPart, setWhole); a profile installs and uninstalls nothing.
 */
const pluginSide = (tools: HarnessId[]): PluginSide => ({ live: async () => pluginLive(await profileHome(tools)), run: async ops => {
  const markets = carriedMarket, home = current?.home;
  if (!markets || !home) return [];
  const never = async (tools: HarnessId[]) => ({ reports: failedFor(tools, 'A profile never installs or uninstalls a plugin.') });
  return (await runPlan(ops, { install: (...args) => never(args[3]), uninstall: (...args) => never([args[3]]), setSkill: markets.setSkill, setPart: markets.setPart, setWhole: markets.setWhole }, home)).done;
} });

/** Refreshes the menus' profiles (the one last switched to too), live library items and plugin copies for `tools`, from the same read the page and switch use (profileHome). */
async function refreshMenus(tools: HarnessId[]) {
  const home = await profileHome(tools), plugins = pluginLive(home);
  followProfiles(home.profiles, homeItems(home, plugins), plugins);
}

/** After a profile is made, changed or deleted (Central Knot's own file only, no tool changes): the profiles for the page, and the menus. */
async function profilesSaved(): Promise<ProfilesView> {
  return followProfiles(await profilesWithLast(context()));
}

/**
 * A watcher event since the last pass: with Sync off nothing is written, but the page still shows the edit as pending.
 * `settingsTouched`: one was for a settings file (an MCP settings file or a tool's switch file), whose own switch a tool may
 * have turned, which changes no content and so no write: the page reads again for it whether or not the pass wrote.
 */
let touched = false, settingsTouched = false;
/** How many watcher events have come since launch: a view compares it across its pass (syncAndView). */
let nudges = 0;

/** The tools Central Knot manages in the open home, read fresh (read-only calls that follow the latest view use readFor). */
const toolsNow = async (): Promise<HarnessId[]> => managedNow(context(), await read());

/**
 * The home for a request that names the read it follows (`readId`, from the page's view): that read when it is the one
 * just handed over, else a new read (with `local`, returns this home's latest read whatever the id, else nothing, and
 * never starts a read). A new read that finds the tools changed tells the page, so the sidebar and every page follow it,
 * not only the request that noticed.
 */
async function readFor(readId?: number, local = false): Promise<Snapshot[]> {
  if (current && handoff.home === current.home && (local || readId === handoff.id)) return handoff.snapshots;
  if (local) return [];
  const snapshots = await read();
  if (toolsChangedHere(snapshots)) send('sync:changed');
  return snapshots;
}

/** The tools in the open home as last noted (presence.ts), with the home they were noted in, so a change is acted on once. */
let lastPresent = { home: '', tools: '' };

/**
 * Notes the open home's tools (noteTools); when they changed, the folders are watched again, so a new tool is watched like the
 * rest, and a tool installed since the last note that Central Knot manages (it isn't left out) gets each On plugin not kept out
 * of it at a check made now (pluginupdates.ts toolJoined). The Overview says such a tool (arrivals.ts).
 */
function toolsChangedHere(snapshots: Snapshot[]): boolean {
  const { noted, changed, joined } = noteTools(lastPresent, current?.home ?? '', snapshots);
  lastPresent = noted;
  if (changed) void startWatching();
  const shared = context();
  void leftOutNow(shared).then(leftOut => {
    if (joined.some(tool => !leftOut.includes(tool)) && pluginChecksRun) return pluginUpdates?.toolJoined();
  }).catch(error => logFailure('plugin updates', error));
  return changed;
}

/** The background pass's turn in the queue: one waiting there stands for every ask made meanwhile (model.ts oneTurn). */
const askForPass = oneTurn(queued, () => backgroundPass());
function queueBackgroundPass() { if (current && !smoke) askForPass(); }

async function backgroundPass() {
  if (!current) return;
  const fromEvent = touched, fromSettings = settingsTouched;
  touched = settingsTouched = false;
  // The home is read once per pass, whatever Sync or write access say (reading writes nothing), and the pass uses that read.
  // Whatever the pass finds, the page is told once, at the end (it keeps the news until it can read).
  const snapshots = await read();
  // A tool installed or removed changes every page's columns.
  let changed = toolsChangedHere(snapshots);
  const passed = await pass(snapshots), { skills, serversAndAgents, told } = passed;
  keepPass(passed);
  // The page reads again whether or not the pass wrote: with Sync off an edit or deletion is only noted (it shows as waiting,
  // not as Synced), and a tool's own switch turned in its settings changes no content, only that tool's mark.
  if ((fromEvent && !syncOn) || fromSettings) changed = true;
  // What a person would see changed with nothing written (a found item edited by hand, say): the page hears of it all the same.
  if (seenChanged(passed)) changed = true;
  lookAgainSoon(passed);
  // A kind's pass that could not finish says so on the page at once, instead of failing quietly; the same reason again waits for a read.
  const stopped = (told?.stopped ?? []).map(stop => `${stop.item}: ${stop.message}`).join('\n');
  if (stopped && stopped !== lastStopped) changed = true;
  lastStopped = stopped;
  const wrote = !!passed.instructions?.outcome || !!skills && !!(skills.writes || skills.notices?.length || serversAndAgents?.changed);
  if (wrote || fromSettings) await refreshMenus(await managedNow(context(), snapshots));
  // Nobody saw it: the window is closed, gone or behind other windows (D-36).
  if (wrote && (window.isDestroyed() || !window.isVisible() || !window.isFocused())) { unseen = true; refreshTray(); }
  if (changed || wrote) send('sync:changed');
  else if (passed.activity) send('history:changed', current.home);
}

const nudge = (settings = false) => { nudges++; touched = true; settingsTouched ||= settings; clearTimeout(soon); soon = setTimeout(queueBackgroundPass, DEBOUNCE_MS); };

/** Stops watching the folders and the poll; passes already due (an edit's debounce, a deletion's settle) still run. */
function closeWatchers() {
  for (const watcher of watchers) watcher.close();
  watchers = [];
  clearInterval(poller);
  poller = undefined;
}

/** Stops everything background work would do on the open home: the watch, the poll and any pass already due. */
function stopWatching() {
  closeWatchers();
  clearTimeout(soon); clearTimeout(followUp);
}

/**
 * A folder not made yet: the folder above it is watched for its making, which starts the watch again and reads. One removed
 * and made again while the app is open isn't watched for again: the poll reads it with Sync on; with Sync off, Refresh does.
 */
function watchFor(folder: string) {
  const made = (_event: string, name: string | null) => { if (name === basename(folder)) { void startWatching(); nudge(); } };
  try { watchers.push(watch(dirname(folder), { persistent: false }, made)); } catch { /* not there either: polling covers it */ }
}

/**
 * Watches each tool's skills and agents folders, its settings files and its own record of its plugins (an event only prompts
 * a read, CON-04), with polling as the fallback (T-08: at most 30 s).
 */
async function startWatching() {
  closeWatchers();
  if (!current || smoke) return;
  const roots = new Set<string>(harnessIds.map(id => writeRoot(harnesses[id], current!.home, overrideFor(id))));
  roots.add(join(current.home, '.agents/skills'));
  roots.add(join(toolConfigRoot(context(), 'copilot-cli'), 'hooks'));
  // Agents folders too (Pi's is its skills folder, above): an agent edited in one tool spreads like a skill (D-32).
  for (const id of agentTools) roots.add(agentsFolder(context(), id));
  // MCP settings files and each tool's switch file (skillswitch.ts switchPath; a server's is one or the other): their folders are
  // watched without recursion, and only an event for one of those files prompts a read. Claude Code's MCP file holds no switch
  // (mcpswitch.ts) and Claude Code rewrites it while it runs, so its events are not settings events: the page isn't redrawn for them.
  // Nor are those of each tool's own record of its plugins (plugins.ts pluginRecordFiles, those not already here): with Sync on
  // the pass tells the page what changed there (seenChanged). Claude Code makes its plugins folder at its first install: until
  // then the folder above it is watched for it, and its making starts the watch again.
  const shared = context(), noSwitch = mcpFile(shared, 'claude-cli');
  const settings = [...new Set([...mcpTools.map(id => mcpFile(shared, id)), ...harnessIds.map(id => switchPath(shared, id))])];
  const records = pluginTools.flatMap(tool => pluginRecordFiles(shared, tool)).filter(file => !settings.includes(file));
  // Reuse these non-recursive watches. The pass also catches edits in nested or newly created folders.
  const observed = harnessIds.flatMap(tool => {
    const root = toolConfigRoot(shared, tool);
    return [...instructionFiles[tool], ...(tool === 'codex-cli' ? ['hooks.json'] : [])].map(file => join(root, file));
  }).filter(file => !settings.includes(file));
  const controls = sharedInstructionFiles(shared.home);
  const files = [...settings, ...records, ...observed, ...controls], quiet = [noSwitch, ...records, ...observed, ...controls];
  for (const folder of new Set(files.map(file => dirname(file)))) {
    const names = new Set(files.filter(file => dirname(file) === folder).map(file => basename(file)));
    try { watchers.push(watch(folder, { persistent: false }, (_event, name) => { if (!name || names.has(name)) nudge(!name || !quiet.includes(join(folder, name))); })); } catch {
      // Not there: polling covers it, and a plugin record's folder is watched for.
      if (records.some(file => dirname(file) === folder)) watchFor(folder);
      if (controls.some(file => dirname(file) === folder)) { watchFor(folder); watchFor(dirname(folder)); }
    }
  }
  for (const root of roots) {
    try { watchers.push(watchTree(root, () => nudge())); } catch { /* missing root off Linux (Sync on: poll; Sync off: Refresh) */ }
  }
  poller = setInterval(queueBackgroundPass, POLL_MS);
}


async function selectHome(mode: HomeMode, remembered?: string): Promise<HomeView | null> {
  let next: NonNullable<typeof current>;
  if (mode === 'custom') {
    let folder = remembered;
    if (!folder) {
      const selection = await dialog.showOpenDialog(window, { title: 'Choose a home folder', message: 'Choose a folder that contains .claude, .copilot or .codex.', buttonLabel: 'Open as home', properties: ['openDirectory', 'showHiddenFiles'] });
      if (selection.canceled) return null;
      folder = selection.filePaths[0];
    }
    // A chosen folder is called by its own name everywhere: status bar, results and sidebar.
    next = { mode, home: folder, label: folder.split(/[\\/]/).filter(Boolean).pop() ?? 'Folder', canonical: await canonicalHome(folder) };
  } else if (mode === 'actual') {
    const home = homedir();
    next = { mode, home, label: machineNames(process.platform).home, canonical: await canonicalHome(home) };
  } else {
    const home = await ensurePracticeHome();
    next = { mode, home, label: 'Practice copy', canonical: await canonicalHome(home) };
  }
  // A switch that fails changes nothing: the home on screen stays the home open here, with its hand-off and watchers.
  const previous = { current, handoff, lastPresent, lastSeen, lastProfiles, lastItems, lastPlugins, lastHome, homeWritable, lastManagedCount };
  current = next;
  // A sign-in or Copilot check started in the home before is stopped (mcpsigninrun.ts startSignin, checkSignin).
  stopSignin();
  stopCopilotCheck();
  forgetMissing();
  try {
    const { view: shown, passes } = await syncAndView();
    // Saving the settings rebuilds the menus with the new home.
    await saveAppSettings({ home: { mode: next.mode, path: next.mode === 'custom' ? next.home : undefined } });
    pluginText?.restart();
    if (sessionKeep) shown.sessionCosts = sessionKeep.homeOpened(next.home, next.canonical);
    // Only once the switch has succeeded: passes due on the home before are dropped, and the new home is watched; a window its
    // first pass started is looked at again, as after any pass.
    stopWatching();
    void startWatching();
    lookAgainSoon(passes[passes.length - 1]);
    sourceUndo.clear();
    return shown;
  } catch (error) { ({ current, handoff, lastPresent, lastSeen, lastProfiles, lastItems, lastPlugins, lastHome, homeWritable, lastManagedCount } = previous); refreshTray(); throw error; }
}

/**
 * The Practice copy (throwaway sample files) exists only in dev builds and tests. A released app works on this
 * computer's own home, and other folders can still be opened. Tests switch either way: `--practice-copy` offers it in a
 * packaged build, and `--as-released` makes a development build start as a released one.
 */
const practiceAvailable = () => smoke || process.argv.includes('--practice-copy') || (!app.isPackaged && !process.argv.includes('--as-released'));

/**
 * At launch: the home last opened, else this computer's home. A remembered folder that is gone falls back the same way.
 * Dev builds and tests fall back to the Practice copy instead, so a development run doesn't sync this machine's real tools unasked.
 * Settings that couldn't be read (loadAppSettings) may have named another home: this computer's then waits for Resume (resumeFirst),
 * so its sync passes and take-in, and plugin work of its own accord, wait until the person has read why.
 */
async function startHome(): Promise<HomeView | null> {
  // A window made while a home is already open (reopened from the menu bar or the Dock) shows that home; nothing is read anew.
  if (current) return syncThenView();
  const last = smoke ? undefined : appSettings.home;
  if (last?.mode === 'actual') return selectHome('actual');
  if (last?.mode === 'custom' && last.path) { try { await access(last.path); return await selectHome('custom', last.path); } catch { /* gone */ } }
  if (practiceAvailable()) return selectHome('fixture');
  if (settingsUnread) resumeFirst = { home: homedir(), wait: { reason: 'Central Knot changes nothing in this home by itself until you resume, since its settings file couldn’t be read. Resuming keeps every recorded choice.' } };
  return selectHome('actual');
}

/** The home opened in place of one an unreadable settings file may have named (startHome), and the wait for Resume held there until a Resume (share.ts ShareContext resumeFirst). */
let resumeFirst: { home: string; wait: { reason?: string } } | undefined;

const ids = (value: unknown) => onlyAllowed(value, harnessIds);

/** The draft of the base a tool is writing now, to stop it (draftbase.ts). */
let drafting: AbortController | undefined;
/** That draft's run once its turn in the queue has passed: what Quit waits for on Windows (before-quit). */
let draftRun: Promise<BaseDraft> | undefined;
const instructionDraftHomes = new Set<string>();
const instructionDraftActive = () => !!draftRun || (!!current && instructionDraftHomes.has(current.home));
/** What a write answers when the page shows another home than the one open here. */
const elsewhere = 'The home on screen is not the one open. Nothing was written. Read it again.';

/** Keeps a failed request's error for a problem report; the page says what happened in plain words. */
const logFailure = (channel: string, error: unknown) => log(`request ${channel} failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);

/** What the plugin items reader needs of the open home: files only, so no tool's CLI. */
const pluginItemsContext = (overrides: Partial<Record<HarnessId, string>> | undefined, reads?: Map<string, Promise<unknown>>) => ({ home: current!.home, dataDir: app.getPath('userData'), binaries: {}, overrides, reads });

/**
 * Keeps what a change came to, for a problem report: a refusal for the whole home, each plugin step as its tool reported
 * it (with the tool's own output when its command failed), and each item a change couldn't reach. The words the page
 * showed, and where they name one, the path and the system's error code; never an item's content.
 */
function logOutcome(channel: string, args: unknown[], result: unknown) {
  try { logged(channel, args, result); } catch (error) { logFailure(`${channel} (logging its outcome)`, error); }
}
function logged(channel: string, args: unknown[], result: unknown) {
  if (!result || typeof result !== 'object') return;
  const { stopped, reports, results, done } = result as { stopped?: unknown; reports?: unknown; results?: unknown; done?: unknown };
  if (typeof stopped === 'string') log(`${channel} stopped: ${stopped}`);
  // A plugin step's request names the marketplace and the plugin second and third.
  // One item's switch names the item fourth: a skill by its name, an MCP server or agent as a part.
  const part = channel === 'plugins:part' ? args[3] as PartRef | null : null;
  const switched = part ? ` (${part.kind} ${part.name})` : channel === 'plugins:skill' && typeof args[3] === 'string' ? ` (skill ${args[3]})` : '';
  const plugin = channel.startsWith('plugins:') && typeof args[1] === 'string' && typeof args[2] === 'string' ? ` ${args[2]}@${args[1]}${switched}` : '';
  for (const report of Array.isArray(reports) ? reports as ActionReport[] : []) {
    log(`${channel}${plugin} in ${report.tool}: ${report.outcome}${report.changed ? '' : ', nothing changed'}: ${[report.message, ...(report.notes ?? [])].join(' ')}`);
    for (const run of report.runs.filter(run => !run.ok)) log(`${channel}${plugin} in ${report.tool}: \`${run.command}\` failed: ${run.output.trim().slice(0, 2000)}`);
  }
  for (const item of Array.isArray(results) ? results as DestinationResult[] : []) {
    if (item.outcome === 'failed' || item.outcome === 'held') log(`${channel} ${item.item}${item.harness ? ` in ${item.harness}` : ''}: ${item.outcome}: ${item.message}`);
  }
  // A plugin's switch and its Undo (plugins:turn, plugins:undo-turn): each step it ran names its own plugin, action and tool.
  for (const step of Array.isArray(done) ? done as PluginDone[] : []) {
    log(`${channel} ${step.plugin}@${step.marketName} ${step.action} in ${step.tool}: ${step.report.outcome}${step.report.changed ? '' : ', nothing changed'}: ${[step.report.message, ...(step.report.notes ?? [])].join(' ')}`);
    for (const run of step.report.runs.filter(run => !run.ok)) log(`${channel} ${step.plugin}@${step.marketName} in ${step.tool}: \`${run.command}\` failed: ${run.output.trim().slice(0, 2000)}`);
  }
}

/** One thing at a time: planning and writing never interleave. The page's requests, menu actions and background passes all wait their turn here. */
let queue: Promise<unknown> = Promise.resolve();
const notOpenHome = 'The home on screen is not the one open. Nothing was saved. Read it again.';
const isTools = (value: unknown): value is HarnessId[] => Array.isArray(value) && ids(value).length === value.length;
const isTool = (value: unknown): value is HarnessId => isTools([value]);
/** The Sessions page's local midnights for a period of days (sessionspage.ts boundsOf): two to 32 finite times, each later than the last. */
const dayBounds = (value: unknown): value is number[] => Array.isArray(value) && value.length >= 2 && value.length <= 32
  && value.every((at, index) => Number.isFinite(at) && (index === 0 || at > value[index - 1]));
/** An object keyed by tool ids whose every value passes `valid`. */
/**
 * A copy Take over is asked to take as the page showed it (types.ts TakeOverExpected), field by field; anything else is no copy
 * asked, and the click is refused as changed (skilltakeover.ts takeOver compares it with what is there).
 */
function takeOverAsked(value: unknown): TakeOverExpected | undefined {
  const asked = record(value);
  if (!asked || (asked.kind !== 'link' && asked.kind !== 'shared') || typeof asked.path !== 'string' || typeof asked.hash !== 'string') return undefined;
  if (asked.linkTo !== undefined && typeof asked.linkTo !== 'string') return undefined;
  const links = asked.links === undefined ? undefined : Array.isArray(asked.links) ? asked.links.map(record) : null;
  if (links === null || links?.some(link => !link || !isTool(link.tool) || typeof link.path !== 'string' || typeof link.linkTo !== 'string')) return undefined;
  return { kind: asked.kind, path: asked.path, hash: asked.hash, ...(asked.linkTo !== undefined ? { linkTo: asked.linkTo as string } : {}),
    ...(links ? { links: links.map(link => ({ tool: link!.tool as HarnessId, path: link!.path as string, linkTo: link!.linkTo as string })) } : {}) };
}
/**
 * Resolve skills' plan, item by item (types.ts SkillResolvePlanItem): its key and name, its steps each checked here, and what
 * the page saw (`expected`) passed on whole, since main compares it with its own snapshot of a fresh read and any other shape
 * is simply a change. An item with a malformed step is dropped.
 */
function resolvePlan(value: unknown): SkillResolvePlanItem[] {
  return (Array.isArray(value) ? value : []).flatMap((raw): SkillResolvePlanItem[] => {
    const asked = record(raw);
    if (!asked || typeof asked.key !== 'string' || typeof asked.name !== 'string' || !record(asked.expected)) return [];
    const takeIn = asked.takeIn === undefined ? undefined : record(asked.takeIn);
    if (takeIn === undefined && asked.takeIn !== undefined) return [];
    if (takeIn && (!isTool(takeIn.tool) || typeof takeIn.hash !== 'string')) return [];
    const steps = asked.takeOver === undefined ? [] : Array.isArray(asked.takeOver) ? asked.takeOver : null;
    if (steps === null) return [];
    const takeOverSteps = steps.map(step => { const expected = takeOverAsked(step); return expected && isTool(record(step)?.tool) ? { ...expected, tool: record(step)!.tool as HarnessId } : undefined; });
    if (takeOverSteps.some(step => !step) || (asked.adopt !== undefined && !takeOverSteps.some(step => step!.tool === asked.adopt))) return [];
    return [{ key: asked.key, name: asked.name, expected: JSON.parse(JSON.stringify(asked.expected)) as SkillResolvePlanItem['expected'],
      ...(takeIn ? { takeIn: { tool: takeIn.tool as HarnessId, hash: takeIn.hash as string } } : {}),
      ...(takeOverSteps.length ? { takeOver: takeOverSteps as NonNullable<SkillResolvePlanItem['takeOver']> } : {}), ...(asked.adopt !== undefined ? { adopt: asked.adopt as HarnessId } : {}) }];
  });
}
/** Resolve skills' Undo: each skill's key, name and steps (types.ts SkillResolveSteps), field by field; anything else is dropped. */
const resolveSteps = (value: unknown): SkillResolveSteps[] => (Array.isArray(value) ? value : []).flatMap(raw => {
  const skill = record(raw), made = strings(skill?.made);
  return skill && typeof skill.key === 'string' && typeof skill.name === 'string' && made && Array.isArray(skill.made) && made.length === skill.made.length ? [{ key: skill.key, name: skill.name, made }] : [];
});
const isToolMap = <T>(value: unknown, valid: (entry: T) => boolean) => !!value && typeof value === 'object' && isTools(Object.keys(value)) && Object.values(value as Record<string, T>).every(valid);
const isBaseApply = (value: unknown): value is BaseApply => {
  const request = value as BaseApply;
  return !!request && typeof request.text === 'string' && typeof request.expected === 'string' && isTools(request.tools)
    && (request.all === undefined || typeof request.all === 'boolean')
    && (request.revision === undefined || typeof request.revision === 'string')
    && (request.retainDraft === undefined || typeof request.retainDraft === 'string')
    && isToolMap(request.seen, (seen: { path?: unknown; hash?: unknown }) => typeof seen?.path === 'string' && typeof seen.hash === 'string')
    && (request.adopt === undefined || isTool(request.adopt)) && (request.overwrite === undefined || isTools(request.overwrite))
    && (request.own === undefined || isToolMap(request.own, (text: unknown) => typeof text === 'string'));
};
const isBaseUndo = (value: unknown): value is BaseUndo => {
  const undo = value as BaseUndo;
  const hashes = (value: unknown) => isToolMap(value, (hash: unknown) => typeof hash === 'string');
  return !!undo && typeof undo.text === 'string' && typeof undo.baseHash === 'string' && !!undo.list && isTools(undo.list.tools) && hashes(undo.list.written) && hashes(undo.list.leftPlain)
    && Array.isArray(undo.files) && undo.files.every(file => isTool(file?.tool) && typeof file.path === 'string' && typeof file.afterHash === 'string' && (file.before === null || typeof file.before === 'string'));
};

/** Runs `work` after everything queued before it; its failure reaches the caller but never stalls the queue. */
function queued<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}
/** A page request that takes its turn in the queue. */
const handle = (channel: string, work: (...args: unknown[]) => Promise<unknown>) => handleNow(channel, (...args) => queued(() => work(...args)));

/**
 * A request that touches nothing a tool reads (a README, a plugin's contents, Central Knot's own settings, even saving them):
 * answered at once, outside the queue, so it never waits behind sync and background reads never hold up a change the person asked for.
 */
function handleNow(channel: string, work: (...args: unknown[]) => Promise<unknown>) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== window.webContents) throw new Error('Unexpected sender.');
    return work(...args).then(result => { logOutcome(channel, args, result); return result; }, error => { logFailure(channel, error); throw error; });
  });
}

/**
 * The main window. Closing it hides it and, on a Mac, takes Central Knot out of the Dock (PLT-04); if it is ever gone, Open from
 * the menu bar or tray icon makes a new one. Where there is no tray (makeTray), closing it quits.
 */
let loading: Promise<void> = Promise.resolve();
function createWindow(show: boolean) {
  // One window at a time: a second would get no answers (requests are only taken from the current window).
  if (window && !window.isDestroyed()) { if (show) { window.show(); window.focus(); joinDock(); } return; }
  window = new BrowserWindow({
    width: 1280, height: 800, minWidth: 860, minHeight: 560, show,
    title: 'Central Knot', backgroundColor: nativeTheme.shouldUseDarkColors ? '#000000' : '#fbfbfc',
    // macOS takes the app's icon from its bundle; Windows and Linux take the window's.
    ...(process.platform === 'darwin' ? {} : { icon: appIcon }),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // navigate carries a page name for the menu, or a browser command for this window’s Back/Forward list.
  window.on('app-command', (event, command) => {
    if (command === 'browser-backward' || command === 'browser-forward') { event.preventDefault(); send('navigate', command); }
  });
  window.on('swipe', (_event, direction) => {
    if (direction === 'left' || direction === 'right') send('navigate', direction === 'left' ? 'browser-backward' : 'browser-forward');
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  log('window created');
  if (show) joinDock();
  // However the window comes back, the Dock icon comes with it. (Never the other way: macOS also calls a covered window hidden.)
  window.on('show', joinDock);
  window.on('close', event => {
    // A held build is never left running out of sight: closing its window quits it.
    if (heldReason()) quitting = true;
    log(`window close (${quitting ? 'quitting' : tray ? 'hidden' : 'no tray icon'})`);
    if (quitting || !tray) return;
    event.preventDefault();
    const shown = window;
    shown.hide();
    // The first time only: say where Central Knot went (truthfully: syncing only if something syncs), offer to quit instead, and
    // show the sign-in start it turned on, so neither a hidden window nor a login item is a surprise.
    if (!appSettings.closeExplained && !smoke) {
      void saveAppSettings({ closeExplained: true });
      const icon = machineNames(process.platform).trayIcon;
      const syncing = syncOn && homeWritable && lastManagedCount > 0;
      // The checkbox shows the system's answer as the dialog opens; only a change the person makes to it is saved.
      const signedIn = signIn();
      void dialog.showMessageBox({
        type: 'info', buttons: ['OK', 'Quit instead'], defaultId: 0, cancelId: 0,
        message: syncing ? 'Central Knot keeps syncing in the background' : 'Central Knot is still running',
        detail: syncing ? `Open it again from its ${icon}, or open Central Knot again. To stop syncing, choose Quit Central Knot there.` : `Nothing is syncing yet. Open it again from its ${icon} or by opening Central Knot again. To quit, choose Quit Central Knot from that icon.`,
        ...(signedIn.available ? { checkboxLabel: 'Start Central Knot at sign-in', checkboxChecked: signedIn.on } : {}),
      }).then(({ response, checkboxChecked }) => {
        if (signedIn.available && checkboxChecked !== signedIn.on) saveSignInQuietly(checkboxChecked);
        if (response === 1) { quitting = true; app.quit(); }
        leaveDock();
      });
    } else leaveDock();
  });
  window.on('closed', () => { instructionDraftHomes.clear(); log('window closed'); leaveDock(); });
  window.webContents.on('did-start-loading', () => { instructionDraftHomes.clear(); });
  window.webContents.on('render-process-gone', (_event, details) => {
    instructionDraftHomes.clear();
    log(`page process gone: ${details.reason}`);
  });
  windowShown = show;
  window.webContents.on('did-finish-load', () => { log('page loaded'); if (windowShown) send('window:shown'); });
  // Coming back to the window is when a change made in the system's own settings (Login Items, Startup apps) shows: the menus
  // are rebuilt and the page re-reads, both from this one event. A release published meanwhile shows then too (updateflow.ts).
  window.on('focus', () => { unseen = false; unseenPlugins = undefined; refreshTray(); send('settings:changed'); void updater?.checkIfStale(); });
  // A start with no window tells the page so; it is told when the window shows (showWindow, and each load after): it collects usage then (app.ts collectUsage).
  loading = window.loadFile(join(__dirname, 'index.html'), show ? {} : { query: { start: 'hidden' } });
}

// One Central Knot at a time: a second launch hands over to the first (which shows its window) and exits at once, before it opens
// a window of its own. app.quit() would let it start up first.
const primary = smoke || app.requestSingleInstanceLock();
if (!primary) app.exit(0);
app.on('second-instance', showWindow);
// Opening Central Knot again (the Dock, Finder, Spotlight) while it runs: its window comes back.
app.on('activate', () => { log('opened again'); showWindow(); });
// A tool writing a draft is stopped with the app: it would otherwise keep working with nobody to read its answer. On Windows its
// tree is asked to stop with taskkill (launch.ts stopRun), and its folder is removed after where it can be, else said in the log;
// Quit waits for that: at most launch.ts TREE_STOP_MS for taskkill, then CLOSE_GRACE_MS for its output to close. Elsewhere its
// process group is killed at once, and nothing waits for it.
// A plugin being updated by itself is let finish (a few seconds; fifteen at most): the tool's command runs on whatever the app
// does, and what follows it here (turning a turned-off plugin off again, the note saved) must not be lost. No further step
// starts, so the check ends with that one. A check that is only reading the marketplaces holds nothing up. The reading of what
// plugins hold stops at once, git with it, and what it had finished is saved first (plugintext.ts stop).
/** Quit's wait for the work under way: none yet, waiting (a second Quit waits for it too), or done (the app goes). */
let heldForWork: 'waiting' | 'done' | undefined;
app.on('before-quit', event => {
  quitting = true;
  if (heldForWork) { if (heldForWork === 'waiting') event.preventDefault(); return; }
  drafting?.abort();
  sessionKeep?.quit();
  const draft = process.platform === 'win32' ? draftRun?.catch(() => undefined) : undefined;
  const saving = pluginText?.stop();
  // An MCP sign-in check or hook run under way is stopped, its processes with it, and its temp folder removed before the app goes; none starts after.
  const signins = stopChecks();
  const hooks = stopHookRuns();
  const settings = pendingSettings > 0 ? settingsWrites : undefined;
  if (!pluginStep && !saving && !signins && !draft && !hooks && !settings) return;
  heldForWork = 'waiting';
  event.preventDefault();
  if (pluginStep) log('quit waits for a plugin update under way');
  const check = pluginStep && (pluginUpdates?.underWay() ?? pluginStep).catch(() => undefined);
  void Promise.race([Promise.all([check, saving, signins, draft, hooks, settings]), new Promise(done => setTimeout(done, 15_000))]).then(() => { heldForWork = 'done'; app.quit(); });
});
// A signal to stop is a Quit, not a window close: nothing waits in the menu bar.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { quitting = true; app.quit(); });

app.whenReady().then(async () => {
  if (!primary) return;
  trimLog();
  await loadSyncSetting();
  await loadAppSettings();
  if (process.platform === 'linux' && !smoke && !custom && !settingsUnread && !testApps && releaseLine(buildTag()) === 'final') {
    const previous = await linuxBetaPreferences(homedir(), app.getPath('userData'));
    if (previous) {
      // Preserve deliberate Off choices before startup can schedule an update or create a second login item.
      await saveSyncSetting(previous.syncOn);
      await saveAppSettings({
        historyDays: isHistoryDays(previous.historyDays) ? previous.historyDays : defaultHistoryDays,
        pluginUpdates: typeof previous.pluginUpdates === 'boolean' ? previous.pluginUpdates : undefined,
        pluginText: typeof previous.pluginText === 'boolean' ? previous.pluginText : undefined,
        startAtSignIn: false,
      });
    }
  }
  void clearDraftFolders();
  // A bundled build unpacks the marketplace it carries before the window asks for it. What was in use stays if that fails.
  if (custom?.marketplace && !smoke) {
    const began = Date.now();
    const opened = await openBundle(app.getPath('userData'), join(__dirname, CARRIED_FOLDER), carriedInstalled);
    bundle = opened.active;
    if (opened.kept) log(`bundle: ${opened.kept}`);
    if (opened.problem) log(`bundle: ${opened.problem}`);
    else log(`bundle: ${bundle?.release.marketplace} as of ${bundle ? releaseLabel(bundle.release) : 'nothing'} (sequence ${bundle?.release.sequence}), ready in ${Date.now() - began} ms`);
  }
  applyAppearance();
  // Where other builds are looked for, this waits for the first look to find none (lookForOthers).
  if (!heldReason()) await freed();
  await makeTray();
  // Started at sign-in: no window, the menu bar or tray icon only. With no tray there is nothing to hide in, so the window shows
  // (a Mac always has its tray).
  createWindow(!smoke && (!startedHidden() || !tray));
  if (!smoke && startedHidden()) leaveDock();
  // A read waits for settings writes already under way, so the page never sees a value older than one it just saved.
  handleNow('settings:get', async () => settingsWrites.then(preferences));
  handleNow('settings:appearance', async appearance => {
    if (!appearances.includes(appearance as Appearance)) throw new Error('Invalid appearance.');
    await saveAppSettings({ appearance: appearance as Appearance });
    applyAppearance();
    return preferences();
  });
  handleNow('settings:sign-in', async on => {
    if (typeof on !== 'boolean') throw new Error('Invalid start at sign-in.');
    const why = whyNoSignIn(signInFacts());
    if (why) throw new Error(why.text);
    await setStartAtSignIn(on);
    return preferences();
  });
  handleNow('settings:open-sign-in', openSignInSettings);
  // handleNow, not handle: changeHistoryWindow counts the request on arrival, then takes its own turn in the queue.
  handleNow('settings:history-days', async (days): Promise<HistoryWindowSaved> => {
    if (!isHistoryDays(days)) throw new Error('Invalid history days.');
    return changeHistoryWindow(days);
  });
  handleNow('settings:close-kept', async () => { settingsUnread = undefined; });
  handleNow('settings:open-log-folder', openLogFolder);
  handleNow('settings:read-log', readLog);
  handleNow('settings:plugin-updates', async on => {
    if (typeof on !== 'boolean') throw new Error('Invalid plugin updates setting.');
    await saveAppSettings({ pluginUpdates: on });
    log(`plugin updates: turned ${on ? 'on' : 'off'}`);
    await pluginUpdatesSwitched(on);
    return preferences();
  });
  handleNow('settings:plugin-text', async on => {
    if (typeof on !== 'boolean') throw new Error('Invalid plugin text setting.');
    await saveAppSettings({ pluginText: on });
    log(`plugin text: turned ${on ? 'on' : 'off'}`);
    if (on) pluginText?.restart(true); else pluginText?.stop();
    return preferences();
  });
  handleNow('plugin-text:view', async () => pluginText?.view() ?? { read: 0, of: 0, elsewhere: 0, reading: false, on: pluginTextOn() });
  handleNow('plugin-text:retry', async () => { pluginText?.retry(); });
  handleNow('settings:read-dismissed', async (reader, home, issueId, dismissed) => {
    if (!current || home !== current.home || (reader !== 'plugins' && reader !== 'library') || typeof issueId !== 'string' || typeof dismissed !== 'boolean') throw new Error(notOpenHome);
    const opened = current;
    await readIssues(reader).set(issueId, dismissed);
    if (reader === 'plugins' && current === opened && pluginText) send('plugin-text:changed', pluginText.view());
  });
  sessionKeep = smoke ? undefined : createSessionKeeper({
    context,
    isKept: key => record(appSettings.keepSessionCosts)?.[key] === true,
    saveConsent: (key, on) => saveAppSettings(saved => ({ keepSessionCosts: { ...(record(saved.keepSessionCosts) ?? {}), [key]: on } })),
    changed: view => send('session-costs:changed', view),
    log,
    everyMs: Number(process.env.CK_SESSION_SWEEP_EVERY_MS),
  });
  handleNow('sessions:keep', async (home, on) => {
    if (typeof home !== 'string' || typeof on !== 'boolean') throw new Error('Invalid session costs request.');
    return sessionKeep ? sessionKeep.setKeep(home, on) : { home, on: false, collecting: false, refused: 'Session costs cannot be kept in this mode.' };
  });
  // Updates (PLT-02): checks run outside the queue; the restart waits in it, so it never lands in the middle of a write.
  // A custom build never asks for, or takes, the standard app's releases (ORG-07): it has no updater until it has a location of its own.
  updater = smoke || custom ? undefined : startUpdater({
    log, send: view => send('updates:changed', view), hasPage: () => !!window && !window.isDestroyed(),
    // The restart also waits for Central Knot's own settings file, which is written outside the queue.
    queued: work => queued(async () => { await settingsWrites; return work(); }),
    pending: () => appSettings.update, savePending: update => saveAppSettings({ update }), quitting: on => { quitting = on; },
  });
  const noUpdates = async (): Promise<UpdateView> => ({ shown: false, version: app.getVersion(), checking: false });
  handleNow('updates:view', () => updater?.view() ?? noUpdates());
  handleNow('updates:check', () => updater?.check() ?? noUpdates());
  handleNow('updates:install', () => updater?.install() ?? noUpdates());
  handleNow('updates:restart', async () => { await updater?.restart(); });
  // Asked on the marketplace's About tab; the page reads the Plugins view again when it answers.
  handleNow('bundle:check-feed', () => lookAtFeed());
  handle('discovery:select', async mode => {
    if (!['fixture', 'custom', 'actual'].includes(String(mode))) throw new Error('Invalid home selection.');
    if (smoke && mode !== 'fixture') throw new Error('Smoke test is fixture-only.');
    if (mode === 'fixture' && !practiceAvailable()) throw new Error('The practice copy is only in development builds.');
    return selectHome(mode as HomeMode);
  });
  handle('discovery:start', async () => startHome());
  handle('discovery:refresh', async asked => { if (asked === true) { forgetVersions(); forgetRefusals(); carriedMarket?.forgetFailed(); pluginText?.retry(true); } return current ? syncThenView() : null; });
  // The home looked at again with no pass run, in the queue: a click's check that it still stands as drawn (matrix.ts flipInHarness).
  handle('discovery:look', async () => (current ? (await syncAndView(false, false)).view : null));
  // Writes act only on the home the window says it is showing.
  const toolsOnly = (value: unknown): value is HarnessId[] => Array.isArray(value) && value.every(tool => harnessIds.includes(tool));
  const changes = (value: unknown): Change[] => (Array.isArray(value) ? value : []).filter((change): change is Change =>
    typeof change?.key === 'string' && typeof change.on === 'boolean' && Array.isArray(change.except)
    && (change.scopeFrom === undefined || ((change.scopeFrom === null || toolsOnly(change.scopeFrom))
      && toolsOnly(change.except) && typeof change.seenOn === 'boolean' && change.writeIn === undefined))
    && (change.addOnly === undefined || (toolsOnly(change.addOnly) && change.scopeFrom !== undefined && change.on
      && change.version === undefined && change.deleted === undefined && change.giveBack === undefined))
    && (change.use === undefined || harnessIds.includes(change.use)) && (change.useHash === undefined || typeof change.useHash === 'string') && (change.seenOn === undefined || typeof change.seenOn === 'boolean')
  ).map(change => ({ key: change.key, on: change.on, except: ids(change.except), use: change.use, useHash: change.useHash, seenOn: change.seenOn,
    ...(change.scopeFrom !== undefined ? { scopeFrom: change.scopeFrom === null ? null : ids(change.scopeFrom) } : {}),
    ...(change.addOnly !== undefined ? { addOnly: ids(change.addOnly) } : {}),
    ...(harnessIds.includes(change.writeIn as HarnessId) ? { writeIn: change.writeIn } : {}),
    ...(typeof change.version === 'string' ? { version: change.version } : {}), ...(typeof change.deleted === 'boolean' ? { deleted: change.deleted } : {}),
    ...(change.giveBack && typeof change.giveBack === 'object' ? { giveBack: Object.fromEntries(Object.entries(change.giveBack).filter(([tool, hash]) => harnessIds.includes(tool as HarnessId) && typeof hash === 'string')) } : {}) }));
  // Commands can outlive the page or home they started in. Only their recording takes a queue turn.
  const completed = (opened: typeof current, facts: Activity[]) => {
    const at = Date.now();
    return queued(async () => {
      if (opened && current === opened && await recordActivity(context(), facts, at)) send('history:changed', opened.home);
    });
  };
  // Marketplaces and plugins: their own module, given only what it needs from here.
  const markets = carriedMarket = registerMarketplaces({ handle, handleNow }, {
    home: () => (current ? { home: current.home, overrides: context().overrides, actual: current.mode === 'actual', ready: handoff.home === current.home } : undefined),
    read: async (readId, local) => { const snapshots = await readFor(readId, local); return { tools: await managedNow(context(), snapshots), snapshots }; },
    leftOut: () => leftOutNow(context()),
    writeAccess: () => writeAccess(context()),
    dataDir: app.getPath('userData'),
    pickFolder: async () => { const choice = await dialog.showOpenDialog(window, { title: 'Choose a marketplace folder', properties: ['openDirectory'] }); return choice.canceled ? undefined : choice.filePaths[0]; },
    openExternal: url => shell.openExternal(url),
    share: () => context(),
    updated: async (home, run, done, stopped, target) => {
      if (!current || current.home !== home) return;
      const facts = pluginActivities(done, 'manual', run, stopped, target);
      if (await recordActivity(context(), facts)) send('history:changed', home);
    },
    log,
    partsWait: () => partsWaiting,
    // A change to a plugin that worked (an update, an uninstall) settles what failed there by itself before.
    changed: (source, plugin, tools) => void pluginUpdates?.settled(source, plugin, tools).catch(error => logFailure('plugin updates', error)),
    waitedBefore: async () => pluginUpdates?.waitedBefore() ?? [],
    listed: (listing, fresh) => pluginText?.listed(listing, fresh),
    notices: (kind, told) => { (kind === 'skill' ? pendingNotices : kind === 'mcp' ? pendingServerNotices : pendingAgentNotices).push(...told); },
    bundled: () => (bundle && custom ? { source: bundle.folder, view: {
      app: custom.name, displayName: custom.marketplace?.displayName, logo: custom.marketplace?.logo && `${CARRIED_FOLDER}/${custom.marketplace.logo}`,
      release: releaseDate(bundle.release, true), from: bundle.release.from || undefined, unpackaged: bundle.release.unpackaged, kept: bundle.release.kept,
      ...(custom.feed ? { feed: feedSeen ? { checked: new Date(feedSeen.checked).toISOString(), outcome: feedSeen.outcome, message: feedSeen.message } : {} } : {}),
    } } : undefined),
  });
  // What marketplace plugins hold, read by itself in the background from when a home opens (plugintext.ts). Test-only, read only
  // when set: CK_PLUGIN_TEXT=never for none (the end-to-end run's other flows, which a fetch from GitHub would walk into).
  if (!smoke && process.env.CK_PLUGIN_TEXT !== 'never') {
    pluginText = pluginTextJob({ dataDir: join(app.getPath('userData'), 'plugins'), on: pluginTextOn, log, listings: () => markets.listings(handoff.id),
      issues: () => current && readIssues('plugins'), changed: view => { send('plugin-text:changed', view); textChanged(); } });
    if (current) pluginText.restart();
  }
  // Sources read again by themselves once a day, on the plugin updates' schedule turn below (sources.ts checkDue holds the
  // rhythm, and pauses with Automatic sync); each check is Check now's, its pass taking its turn in the queue.
  const sourceContext = () => ({ ...context(), sourceIssues: readIssues('library') });
  let checkingSources = false;
  async function sourcesTurn() {
    if (!current || checkingSources) return;
    checkingSources = true;
    try {
      const checked = await checkDue(sourceContext(), toolsNow, queued, { syncOn });
      for (const { link, done } of checked) {
        logOutcome(`sources:check ${linkLabel(link)} (by itself)`, [], done);
      }
      // A failed read or a recovery can change the row even when no items changed.
      if (checked.length) send('sync:changed');
    } catch (error) { logFailure('sources (by itself)', error); } finally { checkingSources = false; }
  }
  // Plugin updates that arrive by themselves (pluginupdates.ts): each step takes its turn in the queue, like the page's own
  // steps, and is logged as one; none starts once the app is quitting (one already running is waited for: see before-quit).
  const noPluginUpdates: PluginUpdatesView = { on: false, paused: false, checking: false, updated: [], failed: [], first: false };
  if (!smoke) {
    const recordPath = join(app.getPath('userData'), 'plugin-updates.json');
    const step = (channel: string, args: unknown[], work: () => Promise<PluginActionResult>): Promise<PluginActionResult> => queued(async () => {
      if (quitting) return { stopped: 'Central Knot was quitting.', reports: [] };
      if (!pluginUpdatesOn() || !syncOn) return { stopped: 'Automatic plugin updates paused.', reports: [] };
      const running = pluginStep = work();
      try { const result = await running; logOutcome(`${channel} (by itself)`, args, result); return result; }
      finally { if (pluginStep === running) pluginStep = undefined; }
    });
    // Test-only, read only when set: the time between plugin checks in milliseconds, or `never` for no checks but those asked
    // for, plugins' or sources' (the end-to-end run's other flows, which a check a minute after start would walk into).
    const paced = process.env.CK_PLUGIN_UPDATES_EVERY_MS;
    const every = Number(paced) || CHECK_EVERY_MS;
    pluginUpdates = autoUpdates({
      home: () => current?.home, on: pluginUpdatesOn, paused: () => !syncOn, log, now: Date.now, every,
      pending: (home, compareOnly) => queued(() => markets.pendingUpdates(home, compareOnly)),
      completed: async ({ home, trigger, done, unread, stopped, stoppedStep, available, waiting }) => {
        if (!current || current.home !== home) return;
        const facts: Activity[] = trigger === 'compare'
          ? [{ kind: 'plugin-check', stopped, unread, available, waiting }]
          : pluginActivities(done, 'automatic', undefined, stopped, stoppedStep);
        if (facts.length) await completed(current, facts);
      },
      api: {
        // An install a tool new here is owed runs as the page's own install does.
        install: (source, marketName, plugin, tools, home) => step('plugins:install', [source, marketName, plugin, tools, home], () => markets.installJoined(source, marketName, plugin, onlyAllowed(tools, pluginTools), home)),
        update: (source, marketName, plugin, tools, home) => step('plugins:update', [source, marketName, plugin, tools, home], () => markets.update(source, marketName, plugin, onlyAllowed(tools, pluginTools), home, { reinstall: false, trigger: 'automatic' })),
        items: (source, marketName, plugin, tools, home, bring) => step('plugins:items', [source, marketName, plugin, tools, home, bring], () => markets.items(source, marketName, plugin, tools, home, bring)),
      },
      noteJoined: (tools, home) => queued(() => markets.noteJoined(tools, home)),
      load: async () => { const saved: unknown = JSON.parse(await readFile(recordPath, 'utf8')); return Array.isArray(saved) ? saved as UpdatesRecord[] : undefined; },
      save: async saved => { await mkdir(app.getPath('userData'), { recursive: true }); await writeFile(recordPath, `${JSON.stringify(saved, null, 2)}\n`); },
      changed: (view, news) => {
        send('plugin-updates:changed', view, news);
        if (!news) return;
        // What the tools have changed: every page reads again. Nobody saw it: the menu bar icon says so until the window is back.
        if (news === 'updated') send('sync:changed');
        // An update not yet seen stays the news when a later check only failed.
        if (window.isDestroyed() || !window.isVisible() || !window.isFocused()) { unseenPlugins = unseenPlugins === 'updated' ? 'updated' : news; refreshTray(); }
      },
    });
    if (paced !== 'never') {
      pluginChecksRun = true;
      const updates = pluginUpdates;
      const turn = () => { void updates.tick().catch(error => logFailure('plugin updates', error)); void sourcesTurn(); };
      const pace = Math.min(5 * 60_000, Math.max(1_000, every / 4));
      // The first look comes a minute after start, so opening the app is never slowed by it; then every few minutes it asks whether a check is due.
      setTimeout(turn, Math.min(60_000, pace)).unref();
      setInterval(turn, pace).unref();
    }
  }
  handleNow('plugin-updates:view', async () => pluginUpdates?.view() ?? noPluginUpdates);
  handleNow('plugin-updates:check', async () => pluginUpdates?.compare() ?? noPluginUpdates);
  handleNow('plugin-updates:close', async what => (pluginUpdates && (what === 'updated' || what === 'failed') ? pluginUpdates.close(what) : noPluginUpdates));
  // One plugin item's file or server entry in each tool's copy, read on demand (the home's read leaves file text out).
  handleNow('plugin-items:texts', async (plugin, marketName, kind, name) => (current && [plugin, marketName, name].every(value => typeof value === 'string') && (kind === 'skill' || kind === 'agent' || kind === 'mcp')
    ? readItemTexts(pluginItemsContext(context().overrides), harnessIds, { plugin: plugin as string, marketName: marketName as string, kind, name: name as string }) : []));
  // One hook's entry and script, a Pi/OpenCode settings entry (plus local file), or an unreadable settings/hooks file main itself found, read on click (hooksource.ts). Nothing is run, written or fetched.
  handleNow('hook:source', async (home, ref) => {
    const parsed = parseHookSourceAsk(ref);
    if (!current || home !== current.home || !parsed) return { problem: HOOK_SOURCE_UNREADABLE };
    return readHookSource({ home: current.home, mode: current.mode, overrides: context().overrides, dataDir: join(app.getPath('userData'), 'plugins'),
      marketplace: (marketName, plugin) => markets.pluginCopy(marketName, plugin) }, parsed);
  });
  const hookRunStore = createHookRunStore(join(app.getPath('userData'), 'hook-results.json'));
  // One hook's command run once on click (hookrun.ts), outside the queue; only on this computer's own home, never by itself.
  handleNow('hook:run', async (home, ref, remember) => {
    const parsed = parseHookRef(ref);
    if (!current || home !== current.home || !parsed) return hookRunRefused(HOOK_SOURCE_UNREADABLE);
    const openHome = current.home;
    const result = await runHook({
      home: openHome, mode: current.mode, overrides: context().overrides, dataDir: join(app.getPath('userData'), 'plugins'),
      toolsHome: homedir(), searchPath, stillOpen: () => current?.home === openHome && current.mode === 'actual',
    }, parsed);
    if (remember === true) await hookRunStore.put(openHome, parsed, result).catch(() => undefined);
    return result;
  });
  handleNow('hook:last', async (home, refs) => {
    if (!current || home !== current.home || current.mode !== 'actual' || !Array.isArray(refs)) return [];
    return hookRunStore.get(current.home, refs.map(parseHookRef));
  });
  handleNow('hook:forget', async (home, ref) => {
    const parsed = parseHookRef(ref);
    if (current && home === current.home && current.mode === 'actual' && parsed) await hookRunStore.remove(current.home, parsed).catch(() => undefined);
  });
  handleNow('hook:stop', async (home, ref) => {
    const parsed = parseHookRef(ref);
    if (current && home === current.home && parsed) stopHookRun(current.home, parsed);
  });
  // The window is read in the same turn as the events, so History's caption always describes the events it shows.
  handle('history:list', async (): Promise<HistoryList> => ({ events: current ? await readHistory(context()) : [], days: historyDays() }));
  // Instruction files: read fresh each time; a save writes only the file the editor opened, for the home on screen.
  // Reveal only: the file manager selects it; nothing is opened, run or written.
  handle('file:show', async path => { if (typeof path === 'string' && isAbsolute(path)) shell.showItemInFolder(path); });
  handle('history:change', async eventId => (current && typeof eventId === 'string' ? skillChange(context(), eventId) : undefined));
  // The tools' session history, read when the page collects usage: outside the queue, since usage.ts changes nothing in the home. This
  // computer's home reads OpenCode's data where XDG_DATA_HOME moves it, as each tool's folder follows its own variable.
  handleNow('usage:read', async home => (current && home === current.home
    ? readUsage({ home: current.home, overrides: context().overrides, dataHome: current.mode === 'actual' ? process.env.XDG_DATA_HOME : undefined }) : null));
  // The Sessions page's day: the present tools' session files read for [start, end) and made into rows, outside the queue, since
  // nothing is written; the tools present as the page's view read them (readFor).
  handleNow('sessions:read', async (home, start, end, readId) => (current && home === current.home && Number.isFinite(start) && Number.isFinite(end)
    ? sessionRows(await readSessionPeriod({ home: current.home, overrides: context().overrides }, { start: start as number, end: end as number }, presentTools(await readFor(readId as number | undefined)))) : null));
  // The Sessions page's 7 days: the kept record read for the local days `bounds` cuts (oldest first, the end last), and made into
  // a day's rows each; only for the open home while it keeps session costs, outside the queue, since nothing is written.
  handleNow('sessions:read-kept', async (home, bounds, readId) => (current && home === current.home && sessionKeep?.view(current.home).on && dayBounds(bounds)
    ? dayByDay(await readKeptPeriod(current.home, { start: bounds[0]!, end: bounds.at(-1)! }, presentTools(await readFor(readId as number | undefined))), bounds) : null));
  // A sweep the 7 days ask for once drawn: started or joined by the keeper, for the open home while it keeps; its news says when it ends.
  handleNow('sessions:sweep', async home => { if (typeof home === 'string') sessionKeep?.sweepNow(home); });
  // MCP sign-in: one tool's own check for the home on screen, of the servers the page names, run on a click (mcpsigninrun.ts:
  // list commands for Claude Code, Codex, Pi and OpenCode; an isolated headless protocol 3 or 4 session for Copilot CLI on macOS and Linux):
  // outside the queue, as it can take 70 s and changes nothing of Central Knot's. `searchPath` is passed as a lookup function so
  // Copilot CLI reserves synchronously before async PATH lookup. CK_SIGNIN_LIMIT_MS: an end-to-end run's shorter limit.
  handleNow('mcp-signin:check', async (tool, home, names, off) => {
    const opened = current;
    if (!opened || home !== opened.home || !isTool(tool)) return null;
    const copilotVersion = handoff.home === opened.home ? snapshotVersion(handoff, 'copilot-cli') : undefined;
    const copilotOverride = overrideFor('copilot-cli');
    const answer = await checkSignin(
      { home: opened.home, actual: opened.mode === 'actual', toolsHome: homedir(), searchPath, copilotOverride, copilotVersion },
      tool, strings(names) ?? [], Number(process.env.CK_SIGNIN_LIMIT_MS), log,
    );
    if (answer) void completed(opened, [{ kind: 'check', tool, names: strings(names) ?? [], off: strings(off), answer }]);
    return current === opened ? answer ?? null : null;
  });
  // MCP sign-in started on a click (mcpsigninrun.ts startSignin), outside the queue, as it waits on the browser. What main has of
  // the home now (signinNow) is the Library's own reading, no pass; where the tool's sign-in listens on a port of its own, its
  // server's entry is read from that tool's settings when asked, for the port (mcpsignin.ts hasOwnPort, callbackPort: OpenCode's
  // alone). CK_SIGNIN_START_LIMIT_MS: an end-to-end run's shorter limit.
  const signinNow = async () => {
    const opened = current!, shared = context(), managed = await managedNow(shared, await readFor(handoff.id));
    const copilotVersion = handoff.home === opened.home ? snapshotVersion(handoff, 'copilot-cli') : undefined;
    const copilotOverride = overrideFor('copilot-cli');
    const listensOn = async (tool: HarnessId, name: string) => (hasOwnPort(tool) ? callbackPort((await readTool(shared, tool)).entries.find(entry => entry.name === name)?.extras) : undefined);
    return {
      where: { home: opened.home, actual: opened.mode === 'actual', toolsHome: homedir(), searchPath, copilotOverride, copilotVersion },
      writable: (await writeAccess(shared)).allowed, managed, rows: signinRows(await profileHome(managed)), listensOn,
      openUrl: (url: string) => shell.openExternal(url),
    };
  };
  handleNow('mcp-signin:start', async (tool, home, row, copy) => {
    const opened = current;
    if (opened && typeof home === 'string' && home !== opened.home) return { notStarted: 'Another home is open' };
    if (!opened || typeof home !== 'string' || !isTool(tool) || typeof row !== 'string' || typeof copy !== 'string') {
      return { notStarted: 'Changed since the page showed it' };
    }
    let name: string | undefined;
    const end = await startSignin({ tool, home: opened.home, row, copy }, async () => {
      const now = await signinNow();
      name = now.rows.find(entry => entry.id === row)?.cells[tool]?.name ?? name;
      return now;
    }, Number(process.env.CK_SIGNIN_START_LIMIT_MS), log);
    if (name) void completed(opened, [{ kind: 'signin', tool, name, end }]);
    return end;
  });
  handleNow('mcp-signin:stop', async home => { if (home === current?.home) stopSignin(); });
  // Compact per-home MCP sign-in outcomes persisted in userData/app-settings.json (skipped for Practice; never writes under `.central-knot/`).
  handleNow('mcp-signin:keep', (home, records) => {
    const opened = current;
    if (!opened || opened.mode === 'fixture' || home !== opened.home) return Promise.resolve();
    return signinKeeper.keep(opened.canonical, records);
  });
  // Word search: answered at once from the index last published (search.ts), which reads no file and waits for no pass.
  handleNow('search:ask', async (typed, shown) => search.ask(typeof typed === 'string' ? typed : '', Number.isInteger(shown) ? Number(shown) : 0));
  handleNow('agents:version', async (key, hash) => (current && typeof key === 'string' && typeof hash === 'string' ? (await agentVersion(context(), key, hash)) ?? null : null));
  // One agent's file in a managed tool, read on a click for the home on screen (agents.ts agentToolFile): main finds it by the key; no path comes from the page.
  handleNow('agents:file', async (home, key, tool) => {
    if (!current || typeof key !== 'string' || !isTool(tool)) return null;
    const shared = context();
    return (await agentToolFile(shared, await managedNow(shared, await readFor(handoff.id)), home, key, tool)) ?? null;
  });
  handle('instructions:view', async (readId, readOnly) => (current && (readOnly !== true || handoff.home === current.home) ? instructionsView(context(), await readFor(readId as number | undefined, readOnly === true), true, readOnly !== true) : null));
  handle('instructions:save', async (tool, text, expected, home, restoring, path, location) => {
    if (!current || home !== current.home || !isTool(tool) || typeof text !== 'string' || typeof expected !== 'string') return { stopped: notOpenHome };
    const shared = context(), snapshots = await read();
    let file: BaseWritten | undefined;
    const result = await saveInstruction(shared, snapshots, tool, text, expected, restoring === true, saved => { file = saved; },
      typeof path === 'string' ? path : undefined, typeof location === 'string' ? location : undefined);
    if (file) {
      const { before, ...written } = file;
      const changed = await observeConfiguration(shared, snapshots, await managedNow(shared, snapshots), {
        kind: 'instructions', tool, path: file.path, action: restoring ? 'restored' : 'saved', before, after: text, written: [written], problem: result.problem,
      });
      if (changed) send('history:changed', shared.home);
    }
    return result;
  });
  handle('instructions:version', async (tool, id) => (current && (tool === 'base' || isTool(tool)) && typeof id === 'string' ? instructionVersion(context(), tool, id) : undefined));
  // The tools that can write a draft are this computer's own, whichever home is on screen: the draft is written from the text
  // it is given, so the tool never reads that home.
  let drafters: Partial<Record<HarnessId, string>> = {};
  handle('instructions:base', async () => {
    if (!current) return null;
    drafters = await draftTools(homedir(), await searchPath());
    return baseView(context(), harnessIds.filter(tool => drafters[tool]));
  });
  handle('instructions:draft-prompt', async home => (home === current?.home ? promptNow(await draftSources(context(), await read())) : { stopped: notOpenHome }));
  // The files are read in turn with everything else; the tool then writes its draft outside the queue (it can take minutes,
  // and writes nothing), so sync never waits behind it.
  handleNow('instructions:draft-base', async (tool, home, model, shown): Promise<BaseDraft> => {
    if (home !== current?.home || !isTool(tool) || typeof shown !== 'string') return { stopped: notOpenHome };
    const binary = drafters[tool];
    if (!binary) return { stopped: 'That tool was not found on this computer, so it can’t write a draft.' };
    if (drafting) return { stopped: 'A draft is already being written.' };
    // Once Quit has begun no draft starts; one waiting its turn when Quit comes is stopped there (writeDraft: no tool is started).
    if (quitting) return { cancelled: true };
    const mine = drafting = new AbortController();
    const named = typeof model === 'string' && model.trim() ? model.trim() : undefined;
    try {
      const sources = await queued(async () => draftSources(context(), await read()));
      draftRun = writeDraft(sources, tool, binary, { shown, model: named, signal: mine.signal, log });
      return await draftRun;
    } finally { if (drafting === mine) drafting = draftRun = undefined; }
  });
  handleNow('instructions:cancel-draft', async () => { drafting?.abort(); });
  const otherHome = { stopped: notOpenHome, written: [], left: [] };
  // A keystroke can arrive while the pass is reading. Publish the lock immediately and check it again before writing.
  handleNow('instructions:draft', async (home, active) => {
    if (!current || home !== current.home) return;
    const wasActive = instructionDraftActive();
    if (active === true) instructionDraftHomes.add(current.home); else instructionDraftHomes.delete(current.home);
    if (wasActive && !instructionDraftActive()) queueBackgroundPass();
  });
  handle('instructions:recover', async (home, id, action) => {
    if (!current || home !== current.home || typeof id !== 'string' || (action !== 'undo' && action !== 'keep')) return otherHome;
    const shared = context(), snapshots = await read();
    const result = await recoverInstruction(shared, snapshots, id, action, instructionDraftActive);
    if (result.activity && await observeConfiguration(shared, snapshots, await managedNow(shared, snapshots), result.activity)) {
      send('history:changed', shared.home);
    }
    return result;
  });
  const sharedChange = async (request: BaseApply | BaseUndo) => {
    const shared = context(), snapshots = await read(), undo = 'baseHash' in request;
    const before = undo ? (await baseView(shared)).text : undefined;
    const written: InstructionWrite[] = [];
    const rememberFile = (file: InstructionWrite) => written.push(file);
    const result = undo ? await undoBase(shared, snapshots, request, rememberFile) : await applyBase(shared, snapshots, request, undefined, rememberFile);
    if (result.stopped) return result;
    const changed = await observeConfiguration(shared, snapshots, await managedNow(shared, snapshots), {
      kind: 'instructions', action: undo ? 'undo' : 'shared', before: before ?? result.undo?.text ?? null, after: request.text,
      tool: undo ? undefined : request.adopt,
      path: !undo && request.adopt ? request.seen[request.adopt]?.path : undefined,
      written,
      left: result.left, problem: result.problem,
    });
    if (changed) send('history:changed', shared.home);
    return result;
  };
  handle('instructions:apply-base', async (request, home) => (home === current?.home && isBaseApply(request) ? sharedChange(request) : otherHome));
  handle('instructions:undo-base', async (undo, home) => (home === current?.home && isBaseUndo(undo) ? sharedChange(undo) : otherHome));
  handle('history:restore', async (eventId, home, choice) => (home === current?.home && typeof eventId === 'string'
    ? await (async () => {
      const history = await readHistory(context()), past = history.find(entry => entry.id === eventId);
      if (past?.kind === 'profile') {
        const tools = await toolsNow(), res = await undoSwitch(context(), tools, eventId, pluginSide(tools));
        const restoreId = !res.stopped ? applyUndoRestoreId(history, eventId, lastProfiles.profiles) : undefined;
        if (restoreId) restoreInferred = { home: current!.home, id: restoreId };
        return res;
      }
      // A tool's Manage switch has no Undo (History's row offers the reverse Manage act instead, not history:restore).
      if (past?.kind === 'managing') return { stopped: 'Manage changes have no Undo. Use the tool’s Manage switch if it’s still installed.', results: [], harnessWrites: 0, reloads: [] };
      // Add found items automatically switched on: its one Undo; that Undo's entry: its Restore (everything.ts).
      if (past?.kind === 'everything') return everythingEntryAction(context(), await toolsNow(), eventId);
      // A pull that changed only an agent's Claude Code settings has its own Undo (its earlier file, kept whole).
      if (past?.settingsFile) return undoSettingsChange(context(), eventId);
      // A Pull that edited or deleted the base instructions: the base's own Undo puts the earlier base and its tools back.
      if (past?.base) return undoPulledBase(repoContext(), await read(), eventId);
      // A library item's entry goes to its kind's restore, by the one rule for whose an entry is; any other reaches none.
      const whose = past && libraryEntry(past);
      if (!whose) return { stopped: 'That History entry has nothing Central Knot can undo. Nothing was changed.', results: [], harnessWrites: 0, reloads: [] };
      const version = typeof choice === 'string' ? choice : undefined;
      // A tool's switch cleared: skill and Pi-agent entries undo via restoreSkill; MCP entries route to restoreServer's rule-only branch.
      const shared = context(), tools = await toolsNow();
      // A skill's copy taken over: its Undo puts back what it moved (skilltakeover.ts undoTakeOver).
      if (past.kind === 'took-over' && past.takenOver && past.cause !== 'take-over-undo' && whose.kind === 'skills') {
        const undone = await undoTakeOver(shared, tools, eventId);
        return { stopped: undone.stopped, results: undone.results, harnessWrites: undone.writes, made: undone.made, reloads: undone.reloads };
      }
      const restored = await (isClearedSwitch(past) && !past.undoneBy && whose.kind !== 'mcp' ? restoreSkill
        : whose.kind === 'mcp' ? (ctx: ShareContext, list: HarnessId[], id: string, ver?: string) => restoreServer(ctx, list, id, ver, () => readPluginItems(pluginItemsContext(ctx.overrides), ['copilot-cli']))
        : { skills: restoreSkill, agents: restoreAgent }[whose.kind])(shared, tools, eventId, version);
      return { stopped: restored.stopped, results: restored.results, harnessWrites: restored.writes, made: restored.made, reloads: restored.reloads };
    })()
    : { stopped: elsewhere, results: [], harnessWrites: 0, reloads: [] } satisfies ApplyResult));
  // Batch Undo of one kind in one pass: a taken-in notice's, on Settings or in the notices card (`added`), or Use the latest's (`chosen`), or that Undo's Restore (everything.ts undoAdded).
  handle('history:undo-added', async (kind, eventIds, home, putBack, mode) => (home === current?.home && (kind === 'skills' || kind === 'mcp' || kind === 'agents')
    ? undoAdded(context(), await toolsNow(), kind, strings(eventIds) ?? [], putBack === true, mode === 'chosen' ? 'chosen' : 'added')
    : { stopped: elsewhere, results: [], harnessWrites: 0, reloads: [], undid: [], passed: [] }));
  // Profiles: their definitions are Central Knot's own file; a switch is the library's own On and Off clicks (profiles.ts).
  handle('profiles:save', async (profile, home) => {
    if (home !== current?.home || !profile || typeof profile !== 'object') return { problem: elsewhere };
    const input = profile as { id?: unknown; name?: unknown; items?: unknown; switchesPluginItems?: unknown; tools?: unknown; out?: unknown; restore?: unknown };
    // `tools` and `out` go on as sent: saveProfile keeps only tool ids in them.
    const saved = await saveProfile(context(), { id: typeof input.id === 'string' ? input.id : undefined, name: typeof input.name === 'string' ? input.name : undefined, items: strings(input.items), switchesPluginItems: typeof input.switchesPluginItems === 'boolean' ? input.switchesPluginItems : undefined,
      tools: strings(input.tools) as HarnessId[] | undefined, out: record(input.out) as Record<string, HarnessId[]> | undefined, restore: input.restore === true });
    return saved.problem ? saved : { ...saved, profiles: await profilesSaved() };
  });
  handle('profiles:delete', async (id, home) => {
    if (home !== current?.home || typeof id !== 'string') return { problem: elsewhere };
    const deleted = await deleteProfile(context(), id);
    return deleted.problem ? deleted : { profiles: await profilesSaved() };
  });
  handle('profiles:switch', async (id, home, apply) => {
    if (home !== current?.home || typeof id !== 'string') return { stopped: elsewhere, on: [], off: [], left: [], results: [], reloads: [] };
    const tools = await toolsNow(), result = await switchProfile(context(), tools, id, pluginSide(tools), apply === true);
    return { ...result, view: await syncThenView() };
  });
  handle('sync:set', async on => { await saveSyncSetting(on === true); return current ? syncThenView() : null; });
  // Add found items automatically, the open home's standing rule (everything.ts setSyncEverything): turned on, the pass right after takes
  // in what is found now, with Automatic sync on (with it off, at Sync once), and `event` carries the new switch-on History entry
  // id when the rule moved from off to on. `answering`: first setup's question (firstsetup.ts).
  handle('sync:everything', async (on, home, answering) => {
    if (home !== current?.home) return { stopped: elsewhere, view: null, reloads: [] };
    const set = await setSyncEverything(context(), on === true, answering === true);
    if (!set.stopped) log(`sync: ${autoAddName} turned ${on === true ? 'on' : 'off'} in ${home}`);
    const { view, passes } = await syncAndView();
    const reloads = on === true && !set.stopped ? takenInReloads(passes.flatMap(pass => pass.synced ?? [])) : [];
    return { ...set, view, reloads };
  });
  handleNow('sync:now', syncOnce);
  // One install at a time: the build the held screen names (by its id, and for Replace its bundle) replaced, or quit where it only
  // runs; then this build carries on (carryOn). On a click alone.
  const notHere = { said: 'Another build is replaced or quit only by the installed app on a Mac.', done: false, view: null };
  const named = (build: unknown, path?: unknown) => (Array.isArray(others) ? others : []).find(each => each.build === build && (path === undefined || each.installed === path));
  const gone = async () => ({ said: 'That build isn’t found here any more, so nothing was removed or asked to quit.', done: false, view: await syncThenView() });
  handle('builds:replace', async (path, build) => {
    const builds = buildsContext(), other = named(build, path);
    return !builds || !current ? notHere : other ? carryOn(other, await removeBuild(builds, other)) : gone();
  });
  handle('builds:quit', async build => {
    const builds = buildsContext(), other = named(build);
    return !builds || !current ? notHere : other ? carryOn(other, await quitBuild(builds, other)) : gone();
  });
  handleNow('app:quit', async () => { quitting = true; app.quit(); });
  // A tool's Manage switch (toolchoice.ts chooseTools), then the home read again: with Automatic sync on, that pass brings a tool
  // turned on into line, and what it did there (`did`) is what the page's band says, so it is no arrival (arrivals.ts byHand). A
  // tool turned on is new to the plugins record (marketplaces.ts toolManaged), and gets each On plugin not kept out of it at a
  // check made now.
  handle('tools:manage', async (tool, on, resume, home, expected) => {
    if (home !== current?.home || !isTool(tool) || typeof on !== 'boolean') return { stopped: elsewhere, full: true as const, view: null, did: [] };
    const refused = await manageRefused(context(), await read(), tool, on);
    if (refused) return { stopped: refused, full: true as const, view: (await syncAndView(false, false)).view, did: [] };
    // What its question said it would do there, counted again here: where that changed, nothing is turned and it asks again.
    const now = on ? await joiningNow(tool) : undefined;
    if (now && !sameJoin(now, expected)) return { changed: now, view: null, did: [] };
    const chosen = await chooseTools(context(), tool, on, resume === true);
    if (!chosen.stopped) {
      log(`sync: ${tool} ${on ? 'managed' : 'left out'} in ${home}`);
      const seen = on ? await toolsSeenBefore(context(), await toolsNow()) : undefined;
      if (seen) await keepToolsSeen(byHand(seen, tool));
      if (on) await markets.toolManaged(tool, home).catch(error => logFailure('plugins record', error));
      if (on && pluginChecksRun) void pluginUpdates?.toolJoined().catch(error => logFailure('plugin updates', error));
    }
    const { view, passes } = await syncAndView(false, !chosen.stopped);
    const added = !chosen.stopped && on && passes.some(ran => ran.synced) ? now?.takenIn ?? 0 : 0;
    return { ...chosen, view, did: chosen.stopped ? [] : passes.flatMap(ran => ran.done ?? []).filter(result => result.harness === tool), ...(added ? { added } : {}) };
  });
  // The question before a tool left out is turned on (managecard.ts askManage): what that would do there, read in the queue
  // between passes and never by one (a Refresh's pass could write in the managed tools), or why the click would be refused now.
  handle('tools:joining', async (tool, home) => {
    if (home !== current?.home || !isTool(tool)) return { failed: elsewhere };
    const refused = await manageRefused(context(), await read(), tool, true);
    if (refused) return { failed: refused };
    return Promise.all([joiningNow(tool), pluginsFollow(tool)])
      .then(([counts, plugins]) => ({ counts, plugins }), error => ({ failed: `${toolName(tool)} couldn’t be read: ${plainError(error)}` }));
  });
  // The left-out tool's own copy of an item its question names (toolchoice.ts joiningFile), read at once from the page's last
  // read of the home (a new read could start watching and plugin work), and only while that home is still the one open.
  handleNow('tools:joining-file', async (tool, home, kind, key, file) => {
    if (!current || home !== current.home || handoff.home !== current.home || !isTool(tool)) return null;
    const shared = context(), read = await joiningFile(shared, handoff.snapshots, home, tool, kind, key, file);
    return read && current?.home === shared.home ? read : null;
  });
  // Whether a tool managed again gets a plugin by itself (pluginupdates.ts toolJoined): the automatic updates run, and the plugins
  // record has one On and not kept out of it, from a marketplace listed now; the record read and the marketplaces listed, nothing
  // saved or fetched.
  const pluginsFollow = async (tool: HarnessId) => {
    if (!pluginUpdatesOn() || !syncOn) return false;
    const listed = (await markets.listings())?.sources ?? [];
    return !!(await readPluginRecord(current!.home)).record?.plugins.some(entry => wantedIn(entry, tool) && listed.some(source => sameSource(source, entry.source)));
  };
  // The Overview's line that a tool came under management, closed for good in that home (arrivals.ts), in the queue, so no pass
  // between its read and its save of the tools seen puts it back.
  handle('tools:dismiss-arrival', async (tool, home) => {
    const seen = current && home === current.home ? seenIn(toolsSeen()[current.home]) : undefined;
    if (seen) await keepToolsSeen({ ...seen, arrived: seen.arrived.filter(arrival => arrival.tool !== tool) });
  });
  // With Sync off, a click writes exactly the items it is about; spreading anything else waits for Sync. A tool's line's switch
  // writes in that tool alone and the tools reading its folder, whatever Sync is (types.ts Change writeIn); Sync's own pass follows.
  const scope = (list: Change[]) => {
    const lines = new Set(list.map(change => change.writeIn)), writeIn = lines.size === 1 ? [...lines][0] : undefined;
    return { ...(syncOn ? {} : { only: new Set(list.map(change => change.key)) }), ...(writeIn ? { writeIn, readersToo: true as const } : {}) };
  };
  handle('servers:apply', async (list, resume, home) => (home === current?.home
    ? applyServers(context(), await toolsNow(), changes(list), { resume: resume === true, ...scope(changes(list)) })
    : { stopped: elsewhere, results: [], writes: 0, reloads: [] }));
  handle('agents:apply', async (list, resume, home) => (home === current?.home
    ? applyAgents(context(), await toolsNow(), changes(list), { resume: resume === true, ...scope(changes(list)) })
    : { stopped: 'The home on screen is not the one open. Nothing was written. Read it again.', results: [], writes: 0, reloads: [] }));
  handleNow('servers:version', async (key, hash) => (current && typeof key === 'string' && typeof hash === 'string' ? (await serverVersion(context(), key, hash)) ?? null : null));
  handleNow('servers:stored', async (key, hash) => (current && typeof key === 'string' && typeof hash === 'string' ? (await storedEntry(context(), key, hash)) ?? null : null));
  // One server's entry in a managed tool, read on a click for the home on screen (servers.ts serverEntry): main finds the file and the entry; no path comes from the page.
  handleNow('servers:entry', async (home, key, tool) => {
    if (!current || typeof key !== 'string' || !isTool(tool)) return null;
    const shared = context();
    return (await serverEntry(shared, await managedNow(shared, await readFor(handoff.id)), home, key, tool)) ?? null;
  });
  handle('skills:apply', async (list, resume, home) => (home === current?.home
    ? applySkills(context(), await toolsNow(), changes(list), { resume: resume === true, ...scope(changes(list)) })
    : { stopped: elsewhere, results: [], writes: 0, reloads: [] }));
  // A skill's, Pi agent's or Copilot CLI MCP server's switch cleared, and a copy outside Central Knot's taken over.
  handle('skills:clear-switch', async (key, tool, resume, home, of) => {
    if (home !== current?.home || typeof key !== 'string' || !isTool(tool)) return { stopped: elsewhere, results: [], writes: 0, reloads: [] };
    if (of === undefined || of === 'skill' || of === 'agent') return clearSwitch(context(), await toolsNow(), key, tool, resume === true, of === 'agent' ? 'agent' : 'skill');
    const mcp = record(of), shared = context();
    if (mcp?.kind !== 'mcp' || tool !== 'copilot-cli' || (mcp.expectedName !== undefined && typeof mcp.expectedName !== 'string')) return { stopped: 'That switch cannot be cleared here. Nothing was changed.', results: [], writes: 0, reloads: [] };
    return clearServerSwitch(shared, await toolsNow(), key, tool, resume === true, mcp.expectedName, () => readPluginItems(pluginItemsContext(shared.overrides), ['copilot-cli']));
  });
  handle('skills:take-over', async (key, tool, resume, home, expected) => {
    if (home !== current?.home || typeof key !== 'string' || !isTool(tool)) return { stopped: elsewhere, results: [], writes: 0, reloads: [] };
    const asked = expected === undefined ? undefined : takeOverAsked(expected);
    if (expected !== undefined && !asked) return { stopped: 'That copy changed since the page showed it. Nothing was changed; look again.', results: [], writes: 0, reloads: [] };
    return takeOver(context(), await toolsNow(), key, tool, resume === true, asked);
  });
  // Resolve skills: Apply runs each skill's steps as previewed; Undo takes each skill's entries back, newest first (skilltakeover.ts).
  handle('skills:resolve', async (plan, resume, home) => (home === current?.home
    ? resolveSkills(context(), await toolsNow(), resolvePlan(plan), resume === true)
    : { stopped: elsewhere, items: [], results: [], writes: 0, made: [], reloads: [] }));
  handle('skills:undo-resolve', async (steps, home) => (home === current?.home
    ? undoResolution(context(), await toolsNow(), resolveSteps(steps))
    : { stopped: elsewhere, undone: [], skipped: [], results: [], writes: 0, reloads: [] }));
  handleNow('skills:version', async (key, hash) => (current && typeof key === 'string' && typeof hash === 'string' ? (await skillVersion(context(), key, hash)) ?? null : null));
  handleNow('skills:version-file', async (key, hash, file) => (current && typeof key === 'string' && typeof hash === 'string' && typeof file === 'string' ? (await skillVersionFile(context(), key, hash, file)) ?? null : null));
  handleNow('skills:found-file', async (key, tool, rootLabel, file) => {
    if (!current || typeof key !== 'string' || !isTool(tool) || (rootLabel !== undefined && typeof rootLabel !== 'string') || typeof file !== 'string') return null;
    const shared = context();
    if (!(await managedNow(shared, await readFor(handoff.id))).includes(tool)) return null;
    return (await skillFoundFile(shared, key, tool, rootLabel, file)) ?? null;
  });
  handleNow('skills:plugin-file', async (ref, file) => {
    const ask = record(ref);
    const from = ask?.from === 'marketplace' ? ('marketplace' as const) : isTool(ask?.from) ? ask.from : undefined;
    const source = typeof ask?.source === 'string' && ask.source.trim() ? ask.source : undefined;
    if (!current || !from || (from === 'marketplace' && !source)) return null;
    if (typeof ask?.marketName !== 'string' || typeof ask.plugin !== 'string' || typeof ask.part !== 'string' || typeof file !== 'string') return null;
    const shared = context();
    if (from !== 'marketplace' && !(await managedNow(shared, await readFor(handoff.id))).includes(from)) return null;
    const skill = { marketName: ask.marketName, plugin: ask.plugin, part: ask.part, from, ...(source ? { source } : {}) };
    return (await skillPluginFile(pluginItemsContext(shared.overrides), skill, file, (market, plugin, wanted) => markets.pluginCopy(market, plugin, wanted))) ?? null;
  });
  // The git repo the Managed set lives in. Reading it, and asking the repo for its latest commit, waits for no sync pass;
  // Connect, Pull, Push and Disconnect take their turn with every other change.
  // Every repo call knows whether Automatic sync is on: while it is off, an MCP server's or agent's deletion waits for it.
  // Base instructions travel as instructions/base.md (repoBase).
  const repoOptions = () => ({ syncOn, base: repoBase(repoContext(), read) });
  const repoElsewhere = async () => ({ stopped: elsewhere, results: [], view: await repoView(context(), repoOptions()) });
  handleNow('repo:view', async check => (current ? repoView(context(), { ...repoOptions(), check: check === true }) : null));
  handle('repo:connect', async (url, branch, home) => (home === current?.home && typeof url === 'string' && typeof branch === 'string' ? connectRepo(context(), url, branch, repoOptions()) : repoElsewhere()));
  handle('repo:pull', async home => (home === current?.home ? pullRepo(context(), repoOptions()) : repoElsewhere()));
  handle('repo:push', async home => (home === current?.home ? pushRepo(context(), { ...repoOptions(), from: current!.mode === 'actual' ? hostname() : current!.label }) : repoElsewhere()));
  handle('repo:disconnect', async home => (home === current?.home ? disconnectRepo(context(), repoOptions()) : repoElsewhere()));
  // A commit never changes, so its files are read at once, beside the queue (gitrepo.ts repoItemFile).
  handleNow('repo:file', async (commit, key, file) => (current && typeof commit === 'string' && typeof key === 'string' && (file === undefined || typeof file === 'string')
    ? (await repoItemFile(context(), commit, key, file)) ?? null : null));
  // Sources (sources.ts): a Git link read on a click, never written. Look and Check now fetch outside the queue, so a slow
  // network never holds a sync pass up; what a check brings takes its turn with every other change (`queued`).
  const sourceElsewhere = { stopped: elsewhere, reloads: [], view: null };
  handleNow('sources:view', async () => (current ? sourcesView(sourceContext(), await toolsNow()) : null));
  handleNow('sources:preview', async (link, home) => (home === current?.home && typeof link === 'string' ? previewSource(context(), await toolsNow(), link) : { refused: elsewhere, link: String(link ?? '') }));
  handleNow('sources:look-file', async (home, token, kind, key, file) => (home === current?.home && typeof token === 'string' && typeof kind === 'string' && typeof key === 'string'
    && (file === undefined || typeof file === 'string') ? (await lookItemFile(context(), token, kind, key, file)) ?? null : null));
  // Compare on a waiting line (sources.ts compareItem): read only, its reads in one turn of the queue, where a Check swaps the
  // saved read (its fetch stays outside) and a tool's management changes; the tools managed read in that turn, from the read the
  // page's view was built from and that read alone (no new read, so no probe), and none once another home is open; refused for
  // another home before anything is read, and unanswered once another home opens.
  handleNow('sources:compare', async (home, id, kind, key, file) => {
    const opened = current, snapshots = handoff.snapshots;
    if (!opened || home !== opened.home || handoff.home !== opened.home) return null;
    if (typeof id !== 'string' || typeof kind !== 'string' || typeof key !== 'string' || (file !== undefined && typeof file !== 'string')) return null;
    const shared: ShareContext = { ...context(snapshots), read: async () => snapshots };
    const toolsNow = async () => (current === opened ? managedNow(shared, snapshots) : undefined);
    const answer = await compareItem(shared, toolsNow, home, id, kind, key, file, queued);
    return current === opened ? answer : null;
  });
  handle('sources:add', async (token, home) => (home === current?.home && typeof token === 'string' ? addSource(sourceContext(), await toolsNow(), token) : sourceElsewhere));
  handleNow('sources:check', async (id, home) => (home === current?.home && typeof id === 'string' ? checkSource(sourceContext(), toolsNow, id, queued) : sourceElsewhere));
  // A click on a name's line: its kind and click passed on as sent (as text), and refused there unless both are known.
  handle('sources:row', async (id, kind, key, click, home) => (home === current?.home && typeof id === 'string' && typeof key === 'string'
    ? rowClick(sourceContext(), await toolsNow(), id, String(kind), key, String(click)) : sourceElsewhere));
  handle('sources:remove', async (id, home) => {
    if (typeof home !== 'string' || home !== current?.home || typeof id !== 'string') return sourceElsewhere;
    const { removed, ...result } = await removeSource(sourceContext(), await toolsNow(), id);
    return removed ? { ...result, undoToken: sourceUndo.remember(home, removed) } : result;
  });
  handleNow('sources:restore', async (token, home) => (typeof home === 'string' && home === current?.home && typeof token === 'string'
    ? sourceUndo.restore(token, home, () => current?.home, (saved, stillValid) => restoreSource(sourceContext(), toolsNow, saved, queued, stillValid)) : sourceElsewhere));
  await loading;
  if (smoke) {
    try {
      const result = await window.webContents.executeJavaScript(`new Promise((resolveResult, rejectResult) => {
        const deadline = Date.now() + 5000;
        const check = async () => {
          if (document.body.dataset.ready === 'true') {
            const view = await window.centralKnot.refresh();
            resolveResult({ rows: document.querySelectorAll('.kind-card').length, home: document.querySelector('#home-label').textContent, skills: view.skills.items.map(skill => skill.key + ':' + Object.keys(skill.copies).length).join(','), allowed: view.sync.access.allowed });
          } else if (Date.now() > deadline) rejectResult(new Error('Renderer did not become ready'));
          else setTimeout(check, 30);
        }; check();
      })`);
      const skills = 'notes:2,release-notes:1,review:2,standup:1';
      // The Overview opens first: one card each for skills, MCP servers and agents.
      if (result.rows !== 3 || result.home !== 'Practice copy' || result.skills !== skills || !result.allowed) throw new Error('Unexpected fixture render.');
      console.log(JSON.stringify({ smoke: 'pass', ...result }));
      app.exit(0);
    } catch {
      console.error('Fixture renderer smoke test failed.');
      app.exit(1);
    }
  }
}).catch(() => { console.error('Central Knot could not open.'); app.exit(1); });

app.on('window-all-closed', () => { if (tray && !quitting) return; stopWatching(); app.quit(); });
app.on('will-quit', () => { sessionKeep?.quit(); stopWatching(); search.close(); if (practiceHome) rmSync(practiceHome, { recursive: true, force: true }); });
