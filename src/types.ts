// The shapes main and the page share (MAP.md, "The app's shell and Settings"): what crosses preload.ts (DesktopApi), the view
// every page reads (HomeView: SyncView, each kind's LibraryView), a click on an item (Change), a pass's answer (PassResult), a
// History entry (HistoryEvent), and the views of plugins, instructions, sources, the Git repo and profiles. Types alone: nothing
// here decides anything. Not here: the library's own shapes (library.ts LibraryItem, Plan), the pass's (librarypass.ts Kind,
// Disk), and each store's record (kindstore.ts, sourcestore.ts, share.ts SyncRecord).
import type { AddedPassed, BatchUndo, LeftIn } from './historyactions.ts';
import type { ItemKind, LibraryItem, Plan, RuleUndoOrigin, RuleUndoTombstone, SourceAnswer, TakeInAnswer, VersionChange } from './library.ts';
import type { LogAnalysis } from './logview.ts';
import type { NeutralServer } from './mcp.ts';
import type { PluginDone, PluginOp } from './pluginplan.ts';
import type { PluginEntry, PluginSwitch } from './pluginrecord.ts';
import type { ReloadChange } from './reload.ts';
import type { DayRows, PeriodRows } from './sessionrow.ts';

export type HomeMode = 'fixture' | 'custom' | 'actual';
export type HarnessId = 'claude-cli' | 'copilot-cli' | 'codex-cli' | 'pi-cli' | 'opencode-cli' | 'antigravity-cli';
export type ProbeState = 'ok' | 'missing' | 'timeout' | 'failed' | 'malformed' | 'restricted' | 'not-run';

export interface ProbeResult {
  state: ProbeState;
  version?: string;
  detail: string;
}

/** A desktop app found on this computer, its version, and the version of the tool it carries inside when that can be read. */
export interface DesktopApp {
  name: string;
  version?: string;
  /** What the app carries: "Code tab", "Codex", "Copilot runtime". */
  carries: string;
  carriedVersion?: string;
  /** The tool's own binary the app carries, where it is on disk: the plugin route when the tool has no CLI here (PLG-04). */
  binary?: string;
}

/** An app found on this computer that runs the tools or reads their files without being a tool Central Knot manages (T3 Code, VS Code). */
export interface OtherApp { name: string; version?: string; says: string }

/**
 * Another build of Central Knot on this Mac, as the last look found it (otherbuilds.ts lookForBuilds; never stored): its bundle
 * id, the name its Info.plist gives, and one of its bundles in an Applications folder (`installed`: Replace takes it), or, for a
 * build with none there, the build running from somewhere else (no `installed`: Quit). `running`: where each running copy of
 * that build runs from (otherbuilds.ts runningCopies, every copy by its bundle id); empty when none runs, unset when that can't
 * be told. `settingsFound`: its settings folder is there, so its settings are kept when the home's record passes from it.
 * `ownsRecord`: the open home's sync record names it. `carries`: Replace or Quit of it carries its Automatic sync and plugin
 * updates here (main.ts carriesChoices, asked ahead by the look); History's days are kept, the longer of the two, either way.
 */
export interface OtherBuild { build: string; name: string; installed?: string; running?: string[]; settingsFound?: true; ownsRecord?: true; carries?: true }

/**
 * What a click on another build came to (otherbuilds.ts removeBuild and quitBuild, then main.ts carryOn): its words, whether it
 * did what was asked (the bundle is in the Trash, or the build has quit), and the bundle to show in Finder where macOS refused
 * to move it.
 */
export interface BuildOutcome { said: string; done: boolean; show?: string }

export interface Skill {
  /** Folder name: what the harness root holds and what a copy is called. */
  folder: string;
  name: string;
  description: string;
  path: string;
  /** Entry inside the harness root, possibly a user's link. */
  directory: string;
  realDirectory: string;
  rootLabel: string;
  hasFrontmatter: boolean;
  metadataKeys: string[];
  /** Why Copilot CLI refuses this skill, measured against 1.0.107. */
  copilotProblem?: string;
  /** Why Codex would refuse this skill, by the rules measured on Codex 0.142.3. */
  codexProblem?: string;
  /** Why Pi would not load it: Pi 1.5.0 silently drops a skill with no frontmatter, invalid YAML or no description (CD §4). */
  piProblem?: string;
  /** Why OpenCode's older line would not load it: 1.19.5 silently leaves out a skill with no frontmatter or no name in it (2.2.5 loads it). */
  opencodeProblem?: string;
  content: string;
  notes: string[];
  status: string;
}

export interface Snapshot {
  harness: HarnessId;
  harnessName: string;
  surface: string;
  mode: HomeMode;
  label: string;
  root: string;
  /** 'Installed' and 'Version unknown' are about the CLI; 'App only': its desktop app, with no CLI found. */
  detection: 'Installed' | 'Config found but app not detected' | 'Not found' | 'Version unknown' | 'App only';
  probe: ProbeResult;
  /** The tool's desktop app, when found (Claude desktop, the GitHub Copilot app, ChatGPT desktop): never counted as the CLI (CD §3). */
  app?: DesktopApp;
  discovery: 'ready' | 'empty' | 'missing' | 'restricted' | 'failed';
  skills: Skill[];
  issues: string[];
  /** Same order as `issues`, where a problem names a path on disk (`directory`/`folder`/`rootLabel` when SKILL.md is readable). */
  issueFiles?: ({ path: string; directory?: string; folder?: string; rootLabel?: string } | undefined)[];
}

export interface PlanTarget { harness: HarnessId; directory: string; limits: string[]; note?: string; skipped?: string }

export interface WriteAccess { allowed: boolean; reason: string }

export type SyncGate =
  | { state: 'first-setup' | 'ready' }
  | { state: 'needs-resume'; reason: string }
  | { state: 'stopped'; reason: string };

export interface DestinationResult { item: string; harness?: HarnessId; /** `switched`: disabled or enabled there with the tool's own switch. */ outcome: 'written' | 'kept' | 'held' | 'removed' | 'switched' | 'stayed' | 'failed'; message: string; /** A held or failed removal. */ removal?: boolean; replaced?: true; chooseAgain?: true; /** A refusal made before anything was changed, the record included: the click did nothing. */ unchanged?: true; /** `switched`: which way. */ disabled?: boolean; /** `held`: its copies differ, so it waits for a choice of copy (not a failure). */ differs?: true; /** `written`, but the tool's own settings keep it out there (librarypass.ts Kind.follow). */ switchedOff?: true; /** What the write or removal also changed in the tool's own settings, in words (Kind.follow). */ settingsChanged?: string; /** The kind of the item, where a pass of the whole home tells it (homepass.ts passTells), so two kinds' items of one name stay apart. */ of?: 'skills' | 'mcp' | 'agents'; }

export interface HomeView {
  /** Changes even on a local-only file edit. Used to refresh an open editor without losing its draft. */
  instructionSeen?: string;
  instructionStatus?: 'compare' | 'updated' | 'blocked';
  /** Verified during the same pass as instructionSeen. These are scopes, never evidence of a completed write. */
  instructionScope?: { selected?: HarnessId[]; local: HarnessId[]; recovery?: { id: string; keep?: HarnessId } };
  pluginScopes?: { plugin: string; source: string; marketName: string; selected: HarnessId[] }[];
  mode: HomeMode; label: string; home: string; snapshots: Snapshot[]; /** The home as a whole: its tools, access, its record's gate and what the background did. */ sync: SyncView; /** Skills: those in Central Knot's library (library.ts) and those found in a tool. */ skills: LibraryView; /** MCP servers: those in Central Knot's library (library.ts) and those found in a tool. */ mcp: LibraryView; /** Agents: those in Central Knot's library (library.ts) and those found in a harness. */ agents: LibraryView; /** The Sync switch (SYN-03): off stops background writes; explicit actions still run. */ syncOn: boolean; /** The plugins installed whole in this home's tools, with what each brings. */ pluginItems?: InstalledPlugin[]; /** The tools whose own record of their plugins can't be read (plugins.ts recordReadable): what they have installed isn't known. */ pluginRecordsUnread?: HarnessId[]; /** The specific plugin-record files that couldn't be read for each tool in `pluginRecordsUnread` (plugins.ts unreadableRecordFiles). */ pluginRecordUnreadPaths?: Partial<Record<HarnessId, string[]>>; /** The tools whose own settings currently turn hooks off (pluginitems.ts sessionSettings ownHooksDisabled). */ hooksDisabled?: HarnessId[]; /** This computer's home only: apps found here that run the tools or read their files (T3 Code, VS Code). */ otherApps?: OtherApp[]; /** Other builds of Central Knot on this Mac (otherbuilds.ts): while one is found this build is held (model.ts holdingBuild) and the window shows only the held screen. Unset where they aren't looked for (main.ts buildsContext: only an installed app on a Mac, or a test with its stand-ins) and where an Applications folder can't be read. */ otherBuilds?: OtherBuild[]; /** Where this copy of the app runs from, when that is not the top of an Applications folder (otherbuilds.ts runsOutside): it replaces no build from there. */ runsOutside?: string; /** What this build said on taking the home's record over at this view's look, where it carried the other build's choices (main.ts lookForOthers, takeOverHome): the page says it once. */ tookOver?: string; /** Central Knot's own settings file couldn't be read at this launch (main.ts loadAppSettings): the Overview and Settings say so this launch, until closed on Settings (settingspage.ts keptNote). `keptAs`: where it is kept aside; absent, it is still in place. */ settingsUnread?: { keptAs?: string }; /** Whether this build offers the Practice copy (dev builds and tests only). */ practice: boolean; /** The read this view was built from, to pass back for a request made right after (DesktopApi.plugins). */ readId: number; /** Profiles: named sets of library items to have On (profileplan.ts). */ profiles: ProfilesView; /** Whether session costs are kept for this home and whether a sweep runs (sessionkeep.ts). */ sessionCosts?: SessionCostsView; /** Saved MCP sign-in check outcomes for this home from app-settings.json (mcpsignin.ts); absent for Practice. */ signinKept?: SavedSigninRecord[] }

/** Session-cost keeping state for the open home (sessionkeep.ts). */
export interface SessionCostsView { home: string; on: boolean; collecting: boolean; refused?: string; /** Monotonic counter raised by `sessionkeep.ts` whenever published state changes; an older `seq` never replaces a newer one for the same home (`app.ts keepUnshown`, `applySessionCosts`). */ seq?: number }

/** A reason under a result: its own words, or a tool's refusal in the parts the header draws (matrix.ts problemLines): the item's name, then its tool and what failed. */
export type Reason = string | [item: string, what: string];

export interface DesktopApi {
  selectHome(mode: HomeMode): Promise<HomeView | null>;
  /** The home read again, after a pass. `asked`: the person's Refresh, which asks each tool its version again too (discovery.ts forgetVersions). */
  refresh(asked?: boolean): Promise<HomeView | null>;
  /** The home looked at again with no pass run (main.ts syncAndView): what a click reads before it acts, so a refused one changes nothing. */
  look(): Promise<HomeView | null>;
  applySkills(changes: Change[], resume: boolean, home: string): Promise<PassResult>;
  /** Clears a tool's own switch that turns a skill, Pi agent, or Copilot CLI MCP server off there (skills.ts clearSwitch, servers.ts clearServerSwitch). `resume`: as a click's (app.ts clickResumes). */
  clearSkillSwitch(key: string, tool: HarnessId, resume: boolean, home: string, of?: 'skill' | 'agent' | { kind: 'mcp'; expectedName?: string }): Promise<PassResult>;
  /**
   * Makes a copy outside Central Knot's own (a link, a folder in ~/.agents/skills) Central Knot's (skilltakeover.ts takeOver), as
   * the page showed it (`expected`: refused if it changed since). `resume`: as a click's. Its History entry's Undo puts it back.
   */
  takeOverSkill(key: string, tool: HarnessId, resume: boolean, home: string, expected?: TakeOverExpected): Promise<PassResult>;
  /** Resolve skills' Apply: each skill's steps as previewed, a skill that changed since left alone (skilltakeover.ts resolveSkills). */
  resolveSkills(items: SkillResolvePlanItem[], resume: boolean, home: string): Promise<SkillResolveResult>;
  /** Resolve skills' Undo: each skill's History entries undone newest first, stopping at a skill's first that can't be (skilltakeover.ts undoResolution). */
  undoSkillResolution(skills: SkillResolveSteps[], home: string): Promise<SkillUndoResolveResult>;
  /** One version of a skill: its SKILL.md and the names of its other files (skills.ts skillVersion). */
  skillVersion(key: string, hash: string): Promise<{ skill: string; files: string[] } | null>;
  /** One regular file of a stored skill version, with every regular file of its folder (skills.ts skillVersionFile). */
  skillVersionFile(key: string, hash: string, file: string): Promise<FileRead | null>;
  /** One regular file of a found skill copy in `tool` (narrowed by `rootLabel`), with every regular file of its folder (skills.ts skillFoundFile). */
  skillFoundFile(key: string, tool: HarnessId, rootLabel: string | undefined, file: string): Promise<FileRead | null>;
  /** One regular file of a plugin skill (installed in a tool or from its marketplace copy), with every regular file of its folder (skills.ts skillPluginFile). */
  skillPluginFile(ref: PluginSkillRef, file: string): Promise<FileRead | null>;
  history(): Promise<HistoryList>;
  applyServers(changes: Change[], resume: boolean, home: string): Promise<PassResult>;
  /** One version of an MCP server: its shared part (servers.ts serverVersion). */
  serverVersion(key: string, hash: string): Promise<NeutralServer | null>;
  applyAgents(changes: Change[], resume: boolean, home: string): Promise<PassResult>;
  /** The home last opened, else this computer's home (dev builds: the practice copy). */
  startHome(): Promise<HomeView | null>;
  setSync(on: boolean): Promise<HomeView | null>;
  syncNow(home: string): Promise<{ view: HomeView; text: string; reasons: Reason[]; warn: boolean; history: boolean; reloads: ReloadChange[]; did?: boolean } | null>;
  onSyncRequest(callback: () => void): void;
  /**
   * Turns the open home's standing rule, Synchronize everything, on or off (everything.ts setSyncEverything), then reads and syncs
   * the home. `answering`: first setup's question answers it, which is refused once the home has an answer (another window's).
   * `event`: the switch-on's History entry id, only when the rule moved from off (or unanswered) to on.
   */
  setSyncEverything(on: boolean, home: string, answering?: boolean): Promise<{ stopped?: string; event?: string; view: HomeView | null; reloads: ReloadChange[] }>;
  /**
   * A tool's Manage switch (toolchoice.ts chooseTools): Central Knot's care of it turned on or off, then the home read and synced.
   * `resume`: the page showed a home that waits for Resume, which the switch resumes as a click does. `did`: what that pass did in
   * the tool (its results there), which the band after the click says. `full`: `stopped` is already a complete sentence.
   * `expected`: for On, what its question said it would do there (whatJoiningDoes); where main counts otherwise now, nothing is
   * turned and `changed` is what it counts.
   */
  manageTool(tool: HarnessId, on: boolean, resume: boolean, home: string, expected?: JoinCounts)
    : Promise<{ stopped?: string; full?: true; view: HomeView | null; did: DestinationResult[]; added?: number; changed?: JoinCounts }>;
  /**
   * What turning a left-out tool's Manage switch on would do there now (toolchoice.ts whatJoiningDoes), read for its question
   * with nothing saved or fetched; `plugins`: it would get a plugin by itself (main.ts pluginsFollow); or why it can't be read
   * or turned.
   */
  whatJoiningDoes(tool: HarnessId, home: string): Promise<{ counts: JoinCounts; plugins: boolean } | { failed: string }>;
  /** A left-out tool's own copy of an item its question names (toolchoice.ts joiningFile): a skill's `file` (SKILL.md when none), an agent's or a server's one file. */
  joiningFile(tool: HarnessId, home: string, kind: PartKind, key: string, file?: string): Promise<FileRead | null>;
  /** The Overview's line that `tool` came under management in `home` (arrivals.ts), closed for good. */
  dismissArrival(tool: HarnessId, home: string): Promise<void>;
  /** Replace: the build the held screen names, its bundle at `path`, quit and moved to the Trash (main.ts builds:replace, otherbuilds.ts removeBuild). */
  replaceOtherBuild(path: string, build: string): Promise<BuildOutcome & { view: HomeView | null }>;
  /** Asks every running copy of the build the held screen names to quit (otherbuilds.ts quitBuild). */
  quitOtherBuild(build: string): Promise<BuildOutcome & { view: HomeView | null }>;
  /** Quits this app (the held screen's Quit). */
  quit(): Promise<void>;
  onActivity?(callback: (home: string) => void): void;
  onSyncChanged(callback: () => void): void;
  /** Main did something on the person's behalf outside any request (a bundled build added its marketplace to their tools): words for the status bar. */
  onSaid(callback: (text: string) => void): void;
  /** Central Knot's own settings (how the app looks), as stored by the main process. */
  getSettings(): Promise<AppPreferences>;
  /** Closes the note that the settings file couldn't be read (HomeView settingsUnread): no later view has it. */
  closeSettingsKept(): Promise<void>;
  /** Sets the appearance; the window follows at once. Returns the settings as saved. */
  setAppearance(appearance: Appearance): Promise<AppPreferences>;
  /** Turns starting at sign-in on or off. Returns the settings as saved, with the system's answer. */
  setStartAtSignIn(on: boolean): Promise<AppPreferences>;
  /** How long History keeps things. A shorter window also removes what is now older from the open home's History. Returns the settings as saved, and what became of that older History. */
  setHistoryDays(days: HistoryDays): Promise<HistoryWindowSaved>;
  /** Opens the system's own sign-in settings: Login Items on macOS, Startup apps on Windows. */
  openSignInSettings(): Promise<void>;
  /** The settings may have changed: main saved a change (this page, a menu, a dialog), or the window came back (the system's own settings may have changed meanwhile). */
  onSettingsChanged(callback: () => void): void;
  /** The window has shown (main.ts sends it at each show, and at each load once it has shown): a start with no window collects usage then (app.ts collectUsage). */
  onWindowShown(callback: () => void): void;
  /** Opens the folder of Central Knot's own log in the file manager, the log selected where the system can. */
  openLogFolder(): Promise<LogFolderOpened>;
  /** Central Knot's own log, its last `count` lines (Settings' Show log). */
  readLog(count: number): Promise<LogTail>;
  /** Turns automatic plugin updates on or off (pluginupdates.ts). */
  setPluginUpdates(on: boolean): Promise<AppPreferences>;
  /** Automatic plugin updates: the last check, and the note of what was updated and what couldn't be. */
  pluginUpdates(): Promise<PluginUpdatesView>;
  /** Compares the current home with fresh listings. No install, update, sync pass or change to the automatic schedule. */
  checkPluginUpdates(): Promise<PluginUpdatesView & { compared?: PluginsView }>;
  /** Closes one half of the note of what automatic updates did: what was updated, or what couldn't be. */
  closePluginUpdates(what: 'updated' | 'failed'): Promise<PluginUpdatesView>;
  /** Automatic plugin updates changed (a check began or ended). `news`: it updated something, or else an update failed. */
  onPluginUpdatesChanged(callback: (view: PluginUpdatesView, news?: 'updated' | 'failed') => void): void;
  /** Turns the reading of what marketplace plugins hold on or off (plugintext.ts). */
  setPluginText(on: boolean): Promise<AppPreferences>;
  /** How much of what marketplace plugins hold has been read. */
  pluginText(): Promise<PluginTextView>;
  /** Tries unread plugin-text sources again now (plugintext.ts retry). */
  retryPluginText(): Promise<void>;
  /** Hides or restores one current read issue in this home. Does not change what is read or retried. */
  setReadDismissed(reader: 'plugins' | 'library', home: string, issueId: string, dismissed: boolean): Promise<void>;
  /** The reading moved on: a plugin read, a run begun or ended. */
  onPluginTextChanged(callback: (view: PluginTextView) => void): void;
  /** The main process asks for a page (the Settings… menu item). */
  onNavigate(callback: (page: string) => void): void;
  /** Updates (updates.ts): what this build is, whether it can update itself, and the last check or update. */
  updates(): Promise<UpdateView>;
  /** Asks GitHub now for a newer release; answers once the check is done. */
  checkForUpdates(): Promise<UpdateView>;
  /** Downloads the newer release and prepares it; progress and the outcome come through onUpdatesChanged. */
  installUpdate(): Promise<UpdateView>;
  /** Restarts into the prepared update, once no write is under way. */
  restartToUpdate(): Promise<void>;
  /** Main's update state changed (a check, download progress, ready, failed). */
  onUpdatesChanged(callback: (view: UpdateView) => void): void;
  /** `choice`: which overwritten edit to put back, for an event with several. */
  restore(eventId: string, home: string, choice?: string): Promise<ApplyResult>;
  /** Batch Undo of one kind in one pass: a taken-in notice's, on Settings or in the notices card (`added`), or Use the latest's (`chosen`), or (`putBack`) its Restore (everything.ts undoAdded). */
  undoAdded(kind: 'skills' | 'mcp' | 'agents', eventIds: string[], home: string, putBack: boolean, mode?: BatchUndo): Promise<UndoneAdded>;
  /** Each tool's own instruction file (INS-01); `readOnly` skips parked base recovery for read-only views. */
  instructions(readId?: number, readOnly?: boolean): Promise<InstructionFile[] | null>;
  /** One version of an agent as Central Knot's library holds it: its name, description and prompt; null when it is no longer kept. */
  agentVersion(key: string, hash: string): Promise<{ name: string; description: string; prompt: string } | null>;
  /** One agent's file in a managed tool of the home open, as that tool has it, with its folder (agents.ts agentToolFile). */
  agentFile(home: string, key: string, tool: HarnessId): Promise<FileRead | null>;
  /** One MCP server's entry in a managed tool of the home open, as its settings file has it (servers.ts serverEntry). */
  serverEntry(home: string, key: string, tool: HarnessId): Promise<FileRead | null>;
  /** One version of an MCP server as Central Knot's store holds its file (serverstore.ts storedEntry); null where it has none. */
  serverStored(key: string, hash: string): Promise<FileRead | null>;
  /** Reads which skills, agents and MCP servers the tools' session history shows were used (usage.ts readUsage), when the page collects usage (app.ts collectUsage); null for another home than the open one. */
  readUsage(home: string): Promise<UsageReading | null>;
  /**
   * Reads the present tools' sessions in [start, end) (two local midnights) and makes them rows (sessionday.ts readSessionPeriod,
   * sessionrow.ts sessionRows), for the Sessions page (sessionspage.ts loadSessions); null for another home than the open one.
   */
  readSessions(home: string, start: number, end: number, readId?: number): Promise<DayRows | null>;
  /**
   * Reads the kept record for the local days `bounds` cuts (oldest first, the end last) and makes them a day's rows each
   * (sessionday.ts readKeptPeriod, sessionrow.ts dayByDay), for the Sessions page's 7 days; null for another home than the open
   * one, or one that does not keep session costs.
   */
  readKeptSessions(home: string, bounds: number[], readId?: number): Promise<PeriodRows | null>;
  /** Asks the keeper for a sweep of the open home while it keeps, or to join the one under way (sessionkeep.ts sweepNow); its news says when it ends. */
  sweepSessions(home: string): Promise<void>;
  /** Turns keeping session costs on or off for `home` (sessionkeep.ts); refuses without writing when the home cannot be written. */
  setKeepSessionCosts(home: string, on: boolean): Promise<SessionCostsView>;
  /** Session-cost keeping or collection state changed for the open home (sessionkeep.ts). */
  onSessionCostsChanged(callback: (view: SessionCostsView) => void): void;
  /** Runs one tool's own MCP sign-in check for the open home of the servers `names` (mcpsigninrun.ts checkSignin); null for another home, cancellation, or a tool that cannot check here. */
  checkSignin(tool: HarnessId, home: string, names: string[], off?: string[]): Promise<SigninAnswer | null>;
  /** Starts `tool`'s own sign-in for row `row`'s server, the copy the cell showed (`copy`: mcpsignin.ts cellKey), and answers how it ended (mcpsigninrun.ts startSignin). */
  startSignin(tool: HarnessId, home: string, row: string, copy: string): Promise<SigninEnd>;
  /** Stops the sign-in under way, if the open home is `home` (mcpsigninrun.ts stopSignin). */
  stopSignin(home: string): Promise<void>;
  /** Saves the open home's compact MCP sign-in check records in app-settings.json (skipped for Practice; never writes under `.central-knot/`). */
  keepSignin(home: string, records: SavedSigninRecord[]): Promise<void>;
  /**
   * Word search over what the Library holds and the items of listed plugins installed in no managed tool (search.ts), answered
   * beside main's queue from the index last published; `shown`: how many of those plugins' items the page draws (search.ts drawnAtOnce).
   */
  search(typed: string, shown?: number): Promise<SearchAnswer>;
  /** A search index was published: built or tagged again for a newer view of `home` (search.ts searchFollower). */
  onSearchPublished(callback: (home: string, readId: number) => void): void;
  /** A skill edit's SKILL.md before and after, for "See change". */
  eventChange(eventId: string): Promise<{ before: string; after: string; files?: string[] } | undefined>;
  /** Shows a file in the system file manager (Finder, Explorer); nothing is opened or changed. */
  showFile(path: string): Promise<void>;
  /** A marketplace's own README, from the copy already read. */
  marketplaceReadme(source: string): Promise<string | null>;
  /** One plugin's contents and README; null when its files can't be found, or with `local` when they would have to be fetched first. */
  pluginDetail(source: string, plugin: string, local?: boolean): Promise<PluginDetail | null>;
  /** Opens an https link in the browser. */
  openExternal(url: string): Promise<void>;
  /** `restoring`: an earlier version put back (or a save undone): its base copy is judged again, counting as one Central Knot
   *  wrote only when it matches a base text Central Knot kept; otherwise it stays protected as an edit. */
  saveInstruction(tool: HarnessId, text: string, expected: string, home: string, restoring?: boolean, path?: string, location?: string): Promise<InstructionSave>;
  instructionVersion(tool: HarnessId | 'base', id: string): Promise<string | undefined>;
  /** The base instructions and the tools that get them (INS-03). */
  instructionBase(): Promise<BaseView | null>;
  applyBase(request: BaseApply, home: string): Promise<BaseResult>;
  /** The prompt a draft of the base would send now, shown before anything runs; or why there is nothing to draft from. */
  draftPrompt(home: string): Promise<{ prompt: string } | { stopped: string }>;
  /** Has `tool` write a draft of the base from every tool's own instructions, on `model` ('' for the tool's own default), sent
   *  `shown`, the prompt the person saw (draftbase.ts writeDraft). Nothing is saved: the draft is reviewed first. */
  draftBase(tool: HarnessId, home: string, model: string, shown: string): Promise<BaseDraft>;
  /** Stops the draft being written, if one is. */
  cancelDraft(): Promise<void>;
  instructionDraft(home: string, active: boolean): Promise<void>;
  recoverInstruction(home: string, id: string, action: 'undo' | 'keep'): Promise<BaseResult>;
  undoBase(undo: BaseUndo, home: string): Promise<BaseResult>;
  /** Marketplaces and installs; `fresh` fetches every Git marketplace again, `readId` reuses that read when latest, and `local` reads only disk state without writing records, spawning CLIs or fetching catalogs. */
  plugins(fresh?: boolean, readId?: number, local?: boolean): Promise<PluginsView | null>;
  /** Adds a marketplace; `source` is how it was stored, so the page can open exactly that one. */
  /** `already`: the marketplace was on the Plugins page before (on Central Knot's list, or added in a tool). */
  addMarketplace(source: string): Promise<{ problem?: string; retryable?: true; view?: PluginsView; source?: string; already?: true }>;
  forgetMarketplace(source: string): Promise<PluginsView | null>;
  /** Stops offering a suggested marketplace; `again`: offers it again (the Undo of that). */
  declineMarketplace(source: string, again?: boolean): Promise<PluginsView | null>;
  /** Adds the marketplace this build carries to one tool's own plugin list, with that tool's own command. Installs nothing. */
  addCarriedTo(tool: HarnessId, home: string): Promise<{ stopped?: string; report?: ListedReport; view?: PluginsView }>;
  /** Looks now at a bundled build's feed for newer plugins, and takes them if there are any. The Plugins view is read again afterwards. */
  checkCarriedFeed(): Promise<void>;
  pickMarketplaceFolder(): Promise<string | null>;
  installPlugin(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string): Promise<PluginActionResult>;
  uninstallPlugin(source: string, marketName: string, plugin: string, tool: HarnessId, home: string): Promise<PluginActionResult>;
  updatePlugin(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string, reviewed?: string, run?: string): Promise<PluginActionResult>;
  /**
   * A whole plugin's switch (`on`, `off`), Add, or one tool's box on its page (`keep-out`, `let-in`): recorded first, then run as its table
   * owes (marketplaces.ts turn). With `let-in`, `only` selects one item for a tool or one skill for the explicit tools in `scope`.
   * With `take-apart` it identifies the skill to turn off alone, paired with `confirm`. A broader click from skill details
   * supplies `reviewed` from the plugin detail it showed, checked before acting.
   */
  turnPlugin(source: string, plugin: string, what: PluginTurn, tool: HarnessId | undefined, home: string, only?: Pick<YourName, 'kind' | 'key'>, confirm?: TakeApartConfirm, scope?: PluginScope, reviewed?: string): Promise<PluginTurnResult>;
  /** The Undo of a turn: its record put back, then `back` run (marketplaces.ts undoTurn). */
  undoPluginTurn(source: string, plugin: string, before: PluginEntry | null, back: PluginOp[], home: string): Promise<{ stopped?: string; done: PluginDone[] }>;
  /** Use the plugin's: one name he has, the plugin's taken over his in one tool (marketplaces.ts take); its Undo is a turn's (undoPluginTurn). */
  takePluginItem(source: string, plugin: string, item: Pick<YourName, 'kind' | 'key'>, tool: HarnessId, home: string): Promise<PluginTurnResult>;
  /** The git repo the Managed set lives in, if any. `check` asks the repo for its latest commit first. */
  repo(check?: boolean): Promise<RepoView | null>;
  connectRepo(url: string, branch: string, home: string): Promise<RepoResult>;
  pullRepo(home: string): Promise<RepoResult>;
  pushRepo(home: string): Promise<RepoResult>;
  disconnectRepo(home: string): Promise<RepoResult>;
  /** The repo's own copy of one item at a full commit id the page shows (gitrepo.ts repoItemFile): a skill's `file` (SKILL.md when none), else its one file. */
  repoItemFile(commit: string, key: string, file?: string): Promise<FileRead | null>;
  /** The home's sources, each as its last read found it (sources.ts sourcesView). */
  sources(): Promise<SourcesView | null>;
  /** Reads a link and says what Add would do, name by name; nothing is kept (sources.ts previewSource). */
  previewSource(link: string, home: string): Promise<SourcePreview>;
  /** One file or MCP entry of a looked-at link before Add (`token`, `kind`, `key`, optional tab `file`: sources.ts lookItemFile). */
  lookItemFile(home: string, token: string, kind: ItemKind, key: string, file?: string): Promise<FileRead | null>;
  /** Compare on a line whose version waits: yours beside the source's, a skill's `file` asked for or its first that differs (sources.ts compareItem). */
  compareSourceItem(home: string, id: string, kind: ItemKind, key: string, file?: string): Promise<SourceCompare | null>;
  /** Adds the source a preview read (`token`): what it holds comes into Central Knot, Off (sources.ts addSource). */
  addSource(token: string, home: string): Promise<SourceResult>;
  /** Reads a source again and carries out its table (sources.ts checkSource). */
  checkSource(id: string, home: string): Promise<SourceResult>;
  /** A click on one name's line at a source, from its last read, in that name's kind: Add, Replace, Merge or Keep mine (sources.ts rowClick). */
  rowClick(id: string, kind: ItemKind, key: string, click: SourceRowClick, home: string): Promise<SourceResult>;
  /** Forgets a source: its items stay as they are, On or Off, with their versions (sources.ts removeSource). */
  removeSource(id: string, home: string): Promise<SourceResult>;
  /** Puts the last removed source back from its one-shot receipt (`token`), re-fetching its link and ref without running it (sources.ts restoreSource). */
  restoreSource(token: string, home: string): Promise<SourceResult>;
  /** Adds or changes a profile's name and items (Central Knot's own file; no tool is written). */
  saveProfile(profile: ProfileEdit, home: string): Promise<{ problem?: string; id?: string; filled?: string[]; profiles?: ProfilesView }>;
  deleteProfile(id: string, home: string): Promise<{ problem?: string; profiles?: ProfilesView }>;
  /** Switches to or applies a profile: what it names On, every other library item Off. One History entry, with Undo. */
  switchProfile(id: string, home: string, apply?: boolean): Promise<ProfileSwitchResult>;
  /** A switch made from the menu bar: what it did, so the page can show it with Undo. */
  onProfileSwitched(callback: (result: ProfileSwitchResult) => void): void;
  /** Turns one skill of an installed plugin off (`on` false) or back on in one tool, with that tool's own switch (ENB-06). */
  setPluginSkill(source: string, marketName: string, plugin: string, skill: string, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  /** Turns one MCP server or agent of an installed plugin off (`on` false) or back on in one tool, with that tool's own switch (partswitch.ts). */
  setPluginPart(source: string, marketName: string, plugin: string, part: PartRef, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  /** Turns a whole installed plugin off (`on` false) or back on in one tool, with that tool's own switch. */
  setPluginOn(source: string, marketName: string, plugin: string, tool: HarnessId, on: boolean, home: string): Promise<PluginActionResult>;
  /** A plugin's items in Pi, OpenCode and Antigravity brought up to date from its marketplace's copy (marketplaces.ts items). */
  pluginItems(source: string, marketName: string, plugin: string, tools: HarnessId[], home: string, revision?: string, run?: string): Promise<PluginActionResult>;
  /** One skill's or agent's file as each tool's installed copy of a plugin has it, read when its row is opened. */
  pluginItemTexts(plugin: string, marketName: string, kind: PartKind, name: string): Promise<{ tool: HarnessId; text: string }[]>;
  /** One hook's declaring entry and script, a Pi/OpenCode settings entry (plus local file), or an unreadable settings/hooks file main itself found, read on click (hooksource.ts). Nothing is run. */
  hookSource(home: string, ref: HookSourceAsk): Promise<HookSource>;
  /** Runs one hook's command once as its tool would on click (hookrun.ts); only on this computer's own home. */
  hookRun(home: string, ref: HookSourceRef, remember?: boolean): Promise<HookRunResult>;
  /** Stops a hook run currently under way for this home and hook identity (hookrun.ts). */
  hookStop(home: string, ref: HookSourceRef): Promise<void>;
  /** Reads the last kept result for each hook in `refs` on `home` in one batch (hookrunstore.ts). */
  hookLast(home: string, refs: HookSourceRef[]): Promise<(HookRunResult | null)[]>;
  /** Forgets the kept result for one hook on `home` (hookrunstore.ts, called on Forget or Escape). */
  hookForget(home: string, ref: HookSourceRef): Promise<void>;
}

/** A deliberate placement for one plugin. A named subset excludes even tools not yet managed. */
export type PluginScope = 'all' | HarnessId[];
export interface PluginActionResult {
  /** Set by the update route. Both routes report the source, plugin and tools through the original request. */
  trigger?: 'automatic' | 'manual';
  stopped?: string;
  reports: ActionReport[];
}
/**
 * What a click on a whole plugin asks (DesktopApi.turnPlugin): its switch On or Off, Add, one tool's box on its page unticked
 * (`keep-out`: turned off there, kept installed where the tool can, and kept out) or ticked (`let-in`: let in, and turned on or
 * installed there), Uninstall… in one tool (`uninstall`: kept out as by `keep-out`, and uninstalled by the tool's own command),
 * Off pressed on that tool's own page, its Plugins tab or its hooks' Turn off plugin (`tool-off`: that tool alone, marketplaces.ts turn),
 * taking a plugin apart in Claude Code for one skill (`take-apart`: uninstalls there, places each other eligible part alone),
 * or batch-placing / batch-removing compatible standalone individual items in whole-plugin-blocked native tools (`place-items`, `remove-items`).
 */
export type PluginTurn = 'on' | 'off' | 'add' | 'keep-out' | 'let-in' | 'uninstall' | 'tool-off' | 'take-apart' | 'place-items' | 'remove-items';
/** Confirmed material consequences of taking a plugin apart in Claude Code, compared against fresh preflight facts before uninstall. */
export interface TakeApartConfirm {
  placed: string[];
  ownSettings: boolean | 'unknown';
  installedVersion: string;
  offeredVersion: string;
  copy: 'same' | 'differs' | 'unknown';
  hooks: number;
  hooksUnread: boolean;
  commands: number;
  lspServers: string[];
  outputStyles: string[];
  stoppedParts: string[];
}
/**
 * What a turn did: each tool's report (`done`), the plugin's entry before it (`before`, null: none), its Undo (`back`),
 * whether it wrote the entry changed (`recorded`: its `except` alone counts, which a Undo with no steps puts back),
 * any personal copies left untouched in Claude Code by `take-apart` (`yours`), and `changed` when `take-apart` refused
 * because confirmed material consequences changed before uninstall.
 */
export interface PluginTurnResult { stopped?: string; done: PluginDone[]; before?: PluginEntry | null; back?: PluginOp[]; recorded?: true; yours?: PartRef[]; changed?: true }

// ---------- Managing skills across tools ----------


/**
 * A file panel's read: one regular file of a skill's folder, with every regular file listed by name (skills.ts skillVersionFile,
 * skillFoundFile, skillPluginFile), an agent's one file in a tool, with its folder (agentfiles.ts agentFile), an MCP server's
 * entry, with its settings file and the keys of the object holding it (`holder`: mcp.ts entryText; in Codex, in place of `text`,
 * `blocks`: each run of its tables and lines as the file has them, in the file's order, shown apart), or a server's stored
 * definition, with no file (serverstore.ts storedEntry).
 */
export interface FileRead { files: string[]; text?: string; blocks?: string[]; note?: string; directory?: string; holder?: string }
/** What names a plugin's skill for main to resolve on disk without the page sending a path (`source` for a Find hit's marketplace; skills.ts skillPluginFile). */
export interface PluginSkillRef { marketName: string; plugin: string; part: string; from: HarnessId | 'marketplace'; source?: string }

export interface ToolCopy {
  hash: string;
  directory: string;
  /** Skills: the first entry in the folder no version keeps (share.ts Tree leftOut: a .git, an editor's leftover): Resolve skills writes over no such copy. */
  leftOut?: string;
  rootLabel: string;
  lines: number;
  modified: string;
  /**
   * What a copy question quotes to tell differing copies apart (copywords.ts shortQuote shortens it): a skill's first body
   * line, whole; an agent's description; an MCP entry's "Command · …" or "HTTP · …".
   */
  summary: string;
  /**
   * A library kind: the part of a copy the copy question compares and shows side by side, under the kind's word for it
   * (libraryrow.ts RowWords body: an agent's prompt).
   */
  body?: string;
  /** Whether Central Knot may write over this copy (an MCP entry's file). */
  writable: boolean;
  /** Folder name as found, with its case. */
  folder: string;
  /** Skills: the name this tool reads for this copy (its frontmatter name), which Copilot's switch goes by. */
  name?: string;
  /** A library kind: the names in this harness's own part of its copy (an agent's settings in its file: tools, model, …), which never leave it. */
  ownPart?: string[];
  /** MCP servers: the hash of this tool's own part of the copy (mcp.ts ownPartOf: its own fields, `extras`, with its name and place), which `hash` leaves out. */
  ownHash?: string;
  /** MCP servers: how this tool's own copy runs (stdio, http or sse), which can differ from the row's shared transport. */
  transport?: NeutralServer['transport'];
  /** MCP servers: for a remote copy, whether it has a non-empty URL and no local command (copilotmcp.ts copilotScope). */
  remoteUrl?: boolean;
  /** MCP servers: why this tool's copy cannot launch as configured (mcp.ts launchProblem: bare interpreter, host-bound runtime, unresolved host template). */
  launchProblem?: string;
}

/** The plugin a tool has an item through: its name, the marketplace as that tool added it, and the installed copy's version. `off`: turned off there. */
export interface ThroughPlugin { plugin: string; marketplace: string; source?: string; version?: string; off?: true; /** The item's own name in the plugin (a skill's SKILL.md name), which the tool's switch goes by. */ name?: string; /** MCP servers: sha256 digest of the installed entry JSON (plugins.ts partsHolding). */ hash?: string }

/** Why a tool's skill switch can't be used: its settings file, and what is wrong with it ("isn’t valid JSON."). */
export interface SwitchProblem { file: string; reason: string }

/** One tool's copy of a skill, as its switch names it: Claude Code by folder, Copilot by name, Codex and Pi by SKILL.md path. */
export interface SwitchTarget { folder: string; name: string; /** Absolute path to the copy's SKILL.md (where it is, or where it will be written). */ skillFile: string }

/**
 * One switch a 'switched' History event changed: which way, and for a skill the entry it named and a Claude Code override it
 * replaced ("name-only"). An MCP server's switch goes by the server's name (the event's item), so it has no `target`.
 */
export interface SwitchRecord { tool: HarnessId; disabled: boolean; target?: SwitchTarget; before?: string; /** Pi and Antigravity: what this Enable changed in its list (skillswitch.ts ListEdit: Pi's exact `-` taken out, a `+` added; Antigravity's entries taken out), which its Undo takes back exactly. */ listEdit?: { added: string[]; removed: string[] }; /** MCP servers: the exact Copilot CLI server name in `disabledMcpServers`, for exact rule-only Undo. */ serverName?: string }

/**
 * What is true of the open home as a whole, which every page reads: the tools Central Knot manages, where each keeps its
 * skills, whether Central Knot may write here and who syncs it, and what the background passes did since the page last read.
 */
export interface SyncView {
  /** The tools Central Knot manages here (presence.ts managedTools): every page but Harnesses and Overview's tools table shows only these. */
  managed: HarnessId[];
  /** The tools installed here, managed or not (presence.ts presentTools): Harnesses lists each in its strip, and Overview's tools table shows left-out ones in place with Left out and Manage. */
  present: HarnessId[];
  /** Where each tool's skills folder is, which other apps read it too, and why Central Knot does not write there, if it does not. */
  writes: Partial<Record<HarnessId, { to: string; alsoReadBy: string[]; blocked?: string }>>;
  access: WriteAccess;
  gate: SyncGate;
  /**
   * What the passes of the whole home did since the page last read, every kind alike (homepass.ts passTells): copies written or
   * removed, what failed, and each kind's pass that stopped part-way; and what a switch from the Profile menu could not do
   * (main.ts syncAndView).
   */
  caughtUp: DestinationResult[];
  /**
   * The home's standing rule, Synchronize everything (share.ts SyncRecord syncEverything): on, found items are taken in by
   * themselves; off, each waits for Add; absent, never answered, so first setup asks it (firstsetup.ts).
   */
  syncEverything?: boolean;
  /** The tools that came under management by themselves here, as the Overview says them until each is dismissed (arrivals.ts). */
  arrived: Arrival[];
}

/**
 * A tool that came under management by itself (arrivals.ts observe): `since` when, its "Copied to <tool>" entries in History
 * counting from then; `copied` how many there were at the end of the first pass that brought the home into line, absent until it.
 */
export interface Arrival { tool: HarnessId; since: string; copied?: number }

/**
 * What managing one more tool would do there now, each kind's added up (librarypass.ts joinCounts, from the same look and plans
 * the pass then uses, with the tool added): items written there; copies there that differ, kept as versions first; copies of
 * items that are Off there, removed; and items there Central Knot doesn't hold, found (counted by kind, a kind with none absent),
 * or taken in by Synchronize everything where it is on. `changing`: each item those are about, from its own plan, in plan order.
 * `unread`: the kinds whose file or folder there can't be read, so what it does to them is not known. `stopped`: kinds stopped on
 * Central Knot's own record (absent when empty). `held`: items waiting on an unseen copy or locked folder there (absent when empty).
 */
export interface JoinCounts {
  written: number; kept: number; removed: number; found: Partial<Record<ItemKind, number>>; takenIn: number;
  changing: JoinItem[]; unread: ItemKind[]; held?: JoinHeld[]; stopped?: { kind: ItemKind; reason: string }[];
}
/** One item managing a tool again leaves waiting because its copy is unseen or its destination folder is locked. */
export interface JoinHeld { kind: ItemKind; key: string; name: string; reason: string }
/**
 * One item managing a tool again changes, from its own plan (librarypass.ts joinCounts): its kind, key and name; what the pass
 * does there (writes Central Knot's version, removes a copy of an item that is off, only saves its copy, or takes a found item
 * in by Synchronize everything); how many copies there it saves as versions first; and `present` where the tool has a copy of
 * it now, which its question opens (a write that saves none can still be over one Central Knot keeps already).
 */
export interface JoinItem { kind: ItemKind; key: string; name: string; does: 'write' | 'remove' | 'keep' | 'take'; saves: number; present?: true }

/**
 * One click on an item, as the page and History send it to any kind's engine, and as the library's pass takes it. `on` and
 * `except` always say how the item should be afterwards (On or Off, and the harnesses it is kept out of: library.ts
 * LibraryItem): a caller changing only switches or removals passes the item's current ones, with `seenOn`, or it changes those
 * too. A field added here reaches an engine only once main.ts's `changes` sanitizer copies it.
 */
export interface Change {
  key: string;
  on: boolean;
  except: HarnessId[];
  /** Previous exceptions as shown at a whole-item switch or destination edit, or null for Add to selected.
   * A source may be outside the selection. */
  scopeFrom?: HarnessId[] | null;
  /** Standalone skill Add to all: destinations shown empty, to include only if still vacant when written. */
  addOnly?: HarnessId[];
  /** A found item: the tool whose copy the selected destinations should use. */
  use?: HarnessId;
  /** The content ID of the chosen copy as the person saw it. A copy changed since is not used. */
  useHash?: string;
  /** Whether the page showed it On: a change made from an older read is refused if that no longer holds. */
  seenOn?: boolean;
  /**
   * The one tool this click writes or removes copies in (librarypass.ts PassOptions writeIn), kept by its History entry so its Undo
   * does the same (HistoryEvent writeIn): a tool's line's switch on the item (matrix.ts libraryHarnessSwitch), on a tool's tab or in
   * the Library, with the tools that read its folder (readersToo); and a plugin's items run held to one tool, without them
   * (pluginlibrary.ts ItemsAsk writeIn: marketplaces.ts turn).
   */
  writeIn?: HarnessId;
  /** A library item: the version to make current (its hash), in every harness the item is on in. */
  version?: string;
  /** A library item: true deletes it from Central Knot (out of every harness; History can restore it); false restores a deleted one. */
  deleted?: boolean;
  /**
   * A library item, sent by an Undo (History's entry `tookFrom`): each harness whose own copy the undone click took over, and
   * that copy's content (a version). Where the item no longer goes there after this click, that copy is given back as the
   * harness's own instead of being removed.
   */
  giveBack?: Partial<Record<HarnessId, string>>;
  /**
   * With `version`, History's Undo of a Replace (HistoryEvent seen): the source's content the item had taken before it, which
   * becomes its `seen` again (library.ts LibraryItem seen), so where the item had been changed here the source's version waits
   * again. Made by History's action in main alone (librarypass.ts restoreAll), never sent by the page.
   */
  seen?: string;
  /**
   * A click a plugin's switch makes on its item (pluginlibrary.ts), the plugin's id: taken only while the item is linked to that
   * plugin (library.ts A PLUGIN). Made in main alone, never sent by the page.
   */
  forPlugin?: string;
  /** With `forPlugin`: Put only <item> here's click, whose History entry keeps the keep-outs before and after (librarypass.ts turn). Made in main alone. */
  putOnly?: true;
  /** With `forPlugin`, its Undo's: the item goes back to placed in no tool (library.ts LibraryItem unplaced). Made in main alone. */
  unplaced?: true;
  /** With `forPlugin` and `writeIn`: refuse overwriting an unmanaged personal or outside copy on disk inside the locked pass (librarypass.ts click). Made in main alone. */
  keepOwn?: true;
  /**
   * With `version`, `on` and `except`, the Undo of a take (HistoryEvent cause `plugin-taken`; library.ts TAKE): the item made his
   * own again, unlinked, at his version, On or Off and kept out as before the take; each tool the take let go, with the copy it
   * held then (HistoryEvent took `copies`). Made by History's action in main alone, never sent by the page.
   */
  untake?: Partial<Record<HarnessId, string>>;
  /** With `deleted: true`, switch-off aggregate Undo provenance and expected give-backs (everything.ts). Made in main alone. */
  ruleUndo?: RuleUndoTombstone;
}

export interface ApplyResult { stopped?: string; /** An Undo refused before it wrote anything: why, without "so nothing was undone", for a band that also says what else was undone. */ refused?: string; results: DestinationResult[]; harnessWrites: number; /** The History events the asked changes made (copies added, switches flipped, copies removed, a copy chosen, copies taken over), for their one Undo; never what sync did alongside. */ made?: string[]; /** An Undo of a profile switch (profiles.ts undoSwitch): as types.ts ProfileSwitchResult says them, what it turned On and Off, what is not as it asked, any settings notes, and each plugin item's copy it left (`since`). */ switched?: Pick<ProfileSwitchResult, 'on' | 'off' | 'retooled' | 'left' | 'settingsChanged'> & { since?: string[]; /** The plugins it turned back whole in Claude Code, by direction (profileplan.ts wholeCounts). */ plugins?: { on: number; off: number } }; /** Confirmed changes for reload advice (reload.ts). */ reloads: ReloadChange[]; /** Automatic resolutions to tell the person about (CON-02). */ notices?: SyncNotice[]; /** A copy went missing and is inside its settle window: look again shortly. */ settling?: boolean }

/** What an added line's Undo, or its Restore, did entry by entry (everything.ts undoAdded): each entry done and the entry its action made (`by`), and each passed over, with why. */
export interface UndoneAdded extends ApplyResult { undid: { id: string; by: string }[]; passed: { id: string; why: AddedPassed }[] }

/**
 * What sync did on its own, told once in the Library: to one item (ItemNotice), the found items Synchronize everything
 * took in, in one pass (TakenInNotice), or what a plugin did to one of its items (PluginItemNotice). Each is keyed by `history`.
 */
export type SyncNotice = ItemNotice | TakenInNotice | PluginItemNotice;
/**
 * An item a plugin brought (library.ts A PLUGIN) that is the person's own now, changed here (`let-go`), or that the plugin's update
 * no longer has, so it is Off (`dropped`; History's entry turns it on again, as the person's own). `link`: the plugin's.
 */
export interface PluginItemNotice { kind: 'let-go' | 'dropped'; key: string; item: string; link: string; history: string }

/** What sync did to one item on its own: an edit spread, competing edits resolved, or a copy deleted by hand that turned it off. */
export interface ItemNotice {
  key: string;
  item: string;
  kind: 'edit' | 'conflict' | 'deleted-by-hand' | 'kept-edit';
  /** The tool whose edit or deletion won. */
  winner: HarnessId;
  /** Tools whose differing copies gave way, or still hold the item after a deletion lost. */
  losers: HarnessId[];
  /** On an 'edit' or 'conflict': whether times proved the edit taken in the latest (library.ts Plan orderProved); else true. */
  orderProved: boolean;
  /** The History event to Undo or Restore from. */
  history: string;
  /**
   * 'deleted-by-hand', where `winner` had it only through the shared skills folder: its copy there (`copy`) or its link to it
   * (`link`) was deleted (library.ts THE SHARED FOLDER).
   */
  sharedWay?: 'copy' | 'link';
  /** 'deleted-by-hand': the tools that still read the shared copy (after only a link to it was deleted). */
  stillRead?: HarnessId[];
  /** As its History entry's (HistoryEvent settingsChanged). */
  settingsChanged?: string[];
}

/**
 * What Synchronize everything took into Central Knot in one pass of one kind (librarypass.ts takeInByRule): the items, by name
 * and matching `keys`, and the tools they were found in. Each has its own History entry, with an Add's Undo; `history` is the first, which keys the notice.
 */
export interface TakenInNotice {
  kind: 'taken-in'; items: string[]; keys: string[]; from: HarnessId[]; history: string;
  /** Each taken-in item's own History entry id, matching `items` (`history` is the first, keying the notice). */ histories?: string[];
  /** As its items' History entries' (HistoryEvent settingsChanged). */ settingsChanged?: string[];
}

/**
 * Skills: how a tool has a skill outside Central Knot's own folder, by where it is (skills.ts toolFacts, from its Way), which its
 * line names (libraryrow.ts anotherWayWord): a folder in the shared skills folder (~/.agents/skills, itself a folder or a link
 * there), a link in the tool's own skills folder, another tool's skills folder it reads (managed here or not), a plugin, its own
 * skills folder being a link or another's (`pinned-root`), or another folder. The two Take over can make Central Knot's,
 * `shared` and `link`, say what they hold now (`hash`, and `at`, ms) and why Central Knot won't take them over, if it won't
 * (`refused`, skills.ts takeRefusal), and the managed tools that couldn't load what it holds (`cannot`); `shared` also names
 * the links in managed tools' folders that lead to it, which go with it.
 */
export type SkillWay =
  | { kind: 'shared'; path: string; hash: string; at: number; linkTo?: string; links: SkillWayLink[]; refused?: string; cannot?: HarnessId[] }
  | { kind: 'link'; path: string; linkTo: string; target: string; hash: string; at: number; refused?: string; cannot?: HarnessId[] }
  | { kind: 'tool-folder'; from: HarnessId; managed: boolean }
  | { kind: 'plugin'; plugin?: string }
  | { kind: 'pinned-root'; path: string }
  | { kind: 'folder'; path: string };
/** A link in a managed tool's own skills folder that leads to a folder in the shared skills folder. */
export interface SkillWayLink { tool: HarnessId; path: string; linkTo: string }

/** A copy Take over is asked to make Central Knot's, as the page showed it: refused when what is there now differs. */
export interface TakeOverExpected { kind: 'link' | 'shared'; path: string; hash: string; linkTo?: string; links?: SkillWayLink[] }

/**
 * A folder as Take over found it (skillfiles.ts folderIdentity): its real path and `dev:ino`, checked again before each change
 * in it; only the real path where it wasn't there yet (a tool's skills folder the pass after makes: skilltakeover.ts rootAt).
 */
export interface FolderIdentity { real: string; id?: string }

/**
 * Take over's record on its History entry (skilltakeover.ts), written before anything moves: what its Undo puts back. Only
 * entries with it have an Undo.
 */
export interface TakenOver {
  /** The current version when it was taken over: its Undo takes out only Central Knot's copies that still hold it. */
  placed: string;
  /** Tools that had the skill through it and no copy of their own, with their skills folder: Central Knot's copy there goes with Undo. */
  tools: { tool: HarnessId; root: FolderIdentity }[];
  /** Links taken out of tools' skills folders, each with its text: Undo puts each back. */
  links: { tool: HarnessId; path: string; linkTo: string; root: FolderIdentity }[];
  /**
   * The entry in the shared skills folder: a folder moved whole into Central Knot's keeping (`kept`, skillstore.ts takenFolder,
   * with its `dev:ino` as `id`), or a link there taken out (`linkTo`). Undo moves the folder back, or makes the link again.
   */
  shared?: { path: string; root: FolderIdentity; kept?: string; id?: string; linkTo?: string };
  /** What Take over changed in tools' own switches so a copy kept off there stays off: Undo takes back exactly this. */
  switches?: TakeOverSwitch[];
  /** Set as its Undo starts: an Undo that stopped part way is finished by the next one. */
  undoing?: true;
}
/** One tool's switch edit a take-over made (skillswitch.ts revertTakeOverSwitch): for Pi, the list entries it added for the copy. */
export interface TakeOverSwitch { tool: HarnessId; target: SwitchTarget; listEdit?: { added: string[]; removed: string[] } }

/**
 * What Resolve skills saw of one skill, as skillresolve.ts snapshotOf reads it from its row's facts: Apply refuses a skill whose
 * snapshot, read again in main from a fresh look, differs.
 */
export interface SkillSnapshot {
  managed: HarnessId[];
  item?: { on: boolean; hash: string; except: HarnessId[] };
  /** Each tool's copy, its own or a link's: what it holds, where, when it changed, and anything in it no version keeps. */
  copies: Partial<Record<HarnessId, { hash: string; directory?: string; modified: string; leftOut?: string }>>;
  /** How each tool has it another way, whole (types.ts SkillWay: what a copy outside holds, its links, why it won't be taken over). */
  way: Partial<Record<HarnessId, SkillWay>>;
  /** Why a tool's copy can't be read for sure. */
  unseen: Partial<Record<HarnessId, string>>;
  /** Every managed tool's skills folder (`dev:ino` where it is there, can't be written) and, where a tool reads the shared copy, the shared one's. */
  folders: { roots: Partial<Record<HarnessId, { id?: string; locked?: true }>>; shared?: string };
  /** Why a tool can't be given it, and, found with copies differing, the tools each copy chosen writes to (LibraryFacts cannot, choiceWrites). */
  cannot: Partial<Record<HarnessId, string>>;
  choiceWrites?: Record<string, HarnessId[]>;
  latest?: string;
  pending: HarnessId[];
}

/** One skill's steps in Resolve skills, as previewed: Add from a chosen copy, Take over copies outside Central Knot's, and one of those made current. */
export interface SkillResolvePlanItem {
  key: string;
  name: string;
  expected: SkillSnapshot;
  /** A found skill taken in from this copy (a click's Add with `use` and `useHash`). */
  takeIn?: { tool: HarnessId; hash: string };
  takeOver?: (TakeOverExpected & { tool: HarnessId })[];
  /** The tool of the step in `takeOver` whose content becomes the current version once taken over (an ordinary version click). */
  adopt?: HarnessId;
}
/** One skill's steps as Apply made them, in order (SkillResolveOutcome made): what its Undo is given. */
export interface SkillResolveSteps { key: string; name: string; made: string[] }
/** What Apply did for one skill: done; left alone because it changed since the preview; stopped before any step; or stopped after some. */
export interface SkillResolveOutcome { key: string; name: string; status: 'done' | 'changed' | 'failed' | 'partial'; message: string; made: string[] }
export interface SkillResolveResult { stopped?: string; items: SkillResolveOutcome[]; results: DestinationResult[]; writes: number; made: string[]; reloads: ReloadChange[] }
export interface SkillUndoResolveResult {
  stopped?: string;
  /** The entries undone. */
  undone: string[];
  /** The entries not undone, each with why (a later step of the same skill that couldn't be undone stops the earlier ones). */
  skipped: { id: string; item: string; reason: string }[];
  results: DestinationResult[]; writes: number; reloads: ReloadChange[];
}

/**
 * A skill's take-over from before the library (Replace with managed copies), as its History entry recorded it: links replaced
 * by real copies, shared copies removed, copies made for tools that read the shared one. Only read to tell such an entry
 * apart (historyactions.ts librarySentence): it shows as past, with no action.
 */
export interface TookOver {
  /** Each link and its text. `placed`: the content put in its place (none: a link left leading nowhere, removed). */
  links: { tool: HarnessId; path: string; linkTo: string; hash: string; placed?: string }[];
  shared: { path: string; hash: string; linkTo?: string }[];
  placed: { tool: HarnessId; path: string; hash: string }[];
  /** The same click started syncing the skill: Undo also undoes that. */
  managedNow?: boolean;
  /** The 'added' event the same click made for this skill's new copies: one Undo undoes both. */
  addedId?: string;
}

/** One observed or completed action. Only library records, referenced by id, own library recovery. */
export type Activity =
  | { kind: 'hook'; tool: HarnessId; path: string; event: string; plugin?: string; before: string; after: string }
  | InstructionActivity
  | { kind: 'check'; tool: HarnessId; names: string[]; off?: string[]; answer: SigninAnswer }
  | { kind: 'signin'; tool: HarnessId; name: string; end: SigninEnd }
  | { kind: 'plugin'; trigger: 'automatic' | 'check' | 'manual'; source: string; plugin: string; run: string;
      reports: PluginActivityReport[]; change?: PluginChange; stopped?: string }
  | { kind: 'plugin-check'; stopped?: string; unread: string[]; available?: number; waiting?: number };

/** `null` is a missing file. Written paths and hashes come from the writer, never from a subsequent scan. */
export interface InstructionActivity {
  kind: 'instructions'; action: 'observed' | 'saved' | 'restored' | 'shared' | 'undo' | 'automatic';
  tool?: HarnessId; readers?: HarnessId[]; path?: string; before: string | null; after: string | null;
  written?: InstructionWrite[];
  left?: BaseResult['left']; problem?: string;
  /** Automatic sharing only. Recovery is revalidated by Instructions. */
  recoveryId?: string; local?: HarnessId[];
  /** Hash of the originating tool file already covered by an automatic change. */
  sourceHash?: string;
}
export type InstructionWrite = Pick<BaseWritten, 'tool' | 'path' | 'afterHash'> & {
  readers?: HarnessId[]; before?: string | null; after?: string | null;
};
export interface LinkedChange extends PartRef {
  history?: string; answer?: SourceAnswer;
  destinations: Pick<DestinationResult, 'harness' | 'outcome' | 'message'>[];
}
export interface PluginChange { turn: PluginTurn | 'undo'; tool?: HarnessId; scope?: PluginScope; recorded?: boolean }
export type PluginActivityReport = Pick<ActionReport, 'tool' | 'outcome' | 'message' | 'changed' | 'version' | 'previousVersion' | 'notes' | 'linked'> &
  { action: PluginOp['action'] };

/** One entry in History: what changed, which content won, and what is kept to Undo or Restore it. */
export interface HistoryEvent {
  /** Non-library outcomes. The key is activity:<id>, distinguished by kind (historyactions.ts entryKind). */
  activity?: Activity;
  /** Library destinations that could not take this change, captured by the pass that tried it. */
  skipped?: { tool: HarnessId; reason: string }[];
  id: string;
  at: string;
  key: string;
  item: string;
  /**
   * The kind of library item this entry is about: a skill, an MCP server or an agent. Written with every entry about a library item
   * since this build, because a skill's key is its folder's name and may itself start "agent:" or "mcp:"; an entry written before
   * has none, and is read by its key's start, as it always was (historyactions.ts entryKind).
   */
  of?: PartKind;
  /** 'profile': a profile switch, or the profiles migration (key 'profiles:switch', item the profile's name: `profile`).
   * 'switched': a skill's tool switch cleared, or its Undo (`switched`).
   * 'took-over': a skill's copy outside Central Knot taken over (`losers`: that copy; `takenOver`: what its Undo puts back), or
   *   (`cause` 'take-over-undo') that Undo.
   * From before an item was on the library, read only for their sentences (historypage.ts describe): 'added' (copies a change
   * wrote, `rejoined` where it synced to more tools), 'removed', 'written' (Claude Code's
   * own entry written over, which History didn't hold), 'restored', and 'took-over' with `tookOver`.
   * Library items (historyactions.ts has each one's action):
   * 'on' / 'off': it was turned On or Off (`cause` says why), in every harness or (`only`) in one; `losers` are the harnesses
   *   written or removed (one whose write or removal the pass held is taken out after the writes: librarypass.ts untell).
   * 'current': an earlier version (`version`) was made current; `previous` is the one before.
   * 'edit' / 'conflict': an edit taken in (`winner`), or Pull's (`cause`); `losers` are the harnesses written, each with what
   *   it held before, and on a 'conflict' the edits that gave way. 'kept-edit': edits not taken in that gave way to the current
   *   version (`losers`), or (`cause: 'tool-back'`) a copy a tool managed again held, which gave way to it.
   * 'deleted': it was deleted from Central Knot; with `cause: 'in-line'`, not a deletion: a copy of an item already deleted was
   *   removed from a harness (librarypass.ts logItem), so a reader counting deletions leaves that cause out. 'chosen': it was taken in with the `winner`'s copy, where the found copies differed.
   * 'managing': a tool's Manage switch was turned (`managing`; key `tool:<id>`, item the tool's name), which has no Undo.
   * 'everything': Add found items automatically switched on or off (`everything`; key `home:everything`, item `words.ts autoAddName`,
   *   older entries `'Synchronize everything'`, both shown by kind in `historypage.ts entryName`); everything.ts's header says what each offers. */
  kind: 'edit' | 'conflict' | 'deleted' | 'kept-edit' | 'restored' | 'chosen' | 'added' | 'switched' | 'removed' | 'profile' | 'took-over' | 'written' | 'on' | 'off' | 'current' | 'managing' | 'everything' | 'activity';
  /**
   * 'everything': `ruleOn`, whether Synchronize everything is on once this entry is made (a switch: which way it was switched). A
   * switch-on's one Undo is an 'everything' entry too, with `undo` (the switch-on's `undoneBy` names it): whether it switched the
   * rule off, `itemUndos` the entries its items' own Undos made (one per take-in taken back; each one's Restore brings that item
   * back), `left` each take-in it left in and each copy chosen meanwhile, by name, with why (historyactions.ts LeftIn), and
   * `keptIn` the tools no longer managed that keep Central Knot's copy until they are.
   */
  everything?: { ruleOn: boolean; undo?: { switchedOff: boolean; itemUndos: string[]; left: LeftIn[]; keptIn: HarnessId[]; giveBackFailed?: true } };
  /** 'deleted': matches the tombstone's `deleted.id`, so a stale deletion entry cannot offer Restore on a later deletion. */
  deletionId?: string;
  /**
   * A found item's take-in (on with cause `found` or `sync-everything`, or `chosen`): the managed harnesses it was found in, with a
   * copy of their own or one they had another way. Its Undo is offered only while each still holds that and is managed
   * (historyactions.ts takeInHeld); an entry from before it was recorded counts where it was taken from and its own copies.
   */
  foundIn?: HarnessId[];
  /** Normalized take-in source locations matching `foundIn`, captured at take-in so switch-off Undo provenance stays exact. */
  foundFrom?: RuleUndoOrigin[];
  /** 'managing': the tool, and whether Central Knot manages it from then on (toolchoice.ts chooseTools). */
  managing?: { tool: HarnessId; on: boolean };
  /** 'on' / 'off': the one harness it was turned on or off in, or (`cause` 'in-line') put in. */
  only?: HarnessId;
  /**
   * 'on' / 'off' (`cause` 'switch'): keep-outs before and after when a person's switch changed `on` together with `except`, or
   * (`exceptOnly`) when a destination edit changed only `except` (kind 'off' when it kept any out, else 'on').
   */
  wasExcept?: HarnessId[];
  nowExcept?: HarnessId[];
  exceptOnly?: true;
  /** An explicit destination edit, including while Off. Its Undo restores the whole set without flipping On/Off. */
  scopeOn?: boolean;
  /** 'on' (`cause` 'switch', one tool): managed tools that also read that tool's skills folder at the click (skills.ts readers). */
  alsoRead?: HarnessId[];
  /**
   * Made by a pass held to one tool (librarypass.ts PassOptions writeIn: a tool's line's switch, a plugin's items run held to one
   * tool, or such an entry's own Undo): the tool it wrote in, where its action writes too.
   */
  writeIn?: HarnessId;
  /**
   * A library item's: what made it happen, read by historyactions.ts alone. `switch`: the person's switch ('on' / 'off'). `found`:
   * a found item taken in by a click on Add ('on'; `winner`: where it was found). `sync-everything`: the same, taken in by the
   * home's standing rule, Synchronize everything, with no click. `pulled`: Pull did it ('on' for an item new here, 'edit',
   * 'deleted'). `source`: a source's read did it (`link`): 'off' for an item it brought in, Off ('on' for one a plugin brought in
   * with its On: library.ts A PLUGIN); 'edit' for its content made current (by itself, or by Replace: `seen`). `source-merged`: Merge made the source's version merged into the current one
   * current ('edit'; `link`, `seen`). `source-kept`: Keep mine, or a Merge whose result was exactly the current version, kept
   * the source's version beside it and moved only `seen` on ('edit', `previous` = `version`; `link`, `seen`). `source-dropped`: the source no longer
   * has it, so it was turned Off and is no longer linked ('off'). `own-now`: an item a plugin brought, changed here, was let go:
   * the person's own from then on, no longer linked ('edit', `previous` = `version`; `link`: the plugin's). `plugin-taken`: a
   * plugin's version taken over his item of that name by Use the plugin's, or as the same content (library.ts TAKE: 'edit', `took`,
   * `link`: the plugin's), and its Undo ('current'). `deleted-by-hand`: its copy was deleted by hand ('off'; `winner`: where). `tool-back`: a tool managed again held a
   * copy the item didn't have ('kept-edit'; `losers`: that copy), which gave way to the current version (library.ts managedAgain).
   * `own-copy`: a harness's own copy, which Central Knot had never put there and no click took over, gave way to the current
   * version ('kept-edit'; `losers`). `in-line`: a pass no click asked brought harnesses into line with the item: copies written
   * over ('on'; `losers`, each with what it held), a copy put in one harness that had none ('on', `only`), or copies removed
   * ('off', or 'deleted' for a deleted item) (librarypass.ts logItem).
   */
  cause?: 'switch' | 'found' | 'sync-everything' | 'pulled' | 'source' | 'source-merged' | 'source-kept' | 'source-dropped' | 'own-now' | 'plugin-taken' | 'deleted-by-hand' | 'tool-back' | 'own-copy' | 'in-line' | 'take-over-undo';
  /**
   * A take's 'edit' (`cause` 'plugin-taken'): his item's On and the tools it was kept out of before it, and each other tool it let
   * go with the copy it held then (`copies`, a hash each), which its Undo puts back.
   */
  took?: { on: boolean; except: HarnessId[]; copies: Partial<Record<HarnessId, string>> };
  /** A source's entry (`cause` 'source', 'source-merged', 'source-kept' or 'source-dropped'): its link as the person gave it, kept here since the source may be removed later. */
  link?: string;
  /**
   * A Replace's, a Merge's or Keep mine's 'edit' (`cause` 'source', 'source-merged' or 'source-kept'): the source's content the
   * item had taken before it (library.ts LibraryItem seen), which its Undo puts back (Change seen), with the version before it
   * but for Keep mine's, which moves only `seen`; after a Replace's or a Merge's, where it had been changed here, the source's version waits again. On the 'current' entry that Undo
   * makes: the one it replaced, which the Undo of that Undo puts back; an Undo's entry that moved only `seen` (`previous` = `version`) offers none.
   */
  seen?: string;
  /**
   * The version current once this entry's change was made: 'current', the version made current; an 'edit' Pull made, the
   * version pulled; 'on' / 'off' by a switch, the version it was at (historyactions.ts asTheClickLeftIt).
   */
  version?: string;
  /** 'took-over' from before the library: what was replaced, removed and placed (read only to tell such an entry apart). */
  tookOver?: TookOver;
  /** 'took-over': what its Undo puts back (skilltakeover.ts); on that Undo's own entry (`take-over-undo`), what it put back. */
  takenOver?: TakenOver;
  /**
   * 'profile': a profile switch (`toName`: the profile, by its name then; `toId`, by its id), or the profiles migration's one entry (`migrated`,
   * `toName` the profile last switched to before it, written when it turns something Off): the library items it turned On and
   * Off, and a switch's plugins' items' copies it turned (`plugins`: written as planned before the switch, then as each tool
   * confirmed). Its Undo turns back each item and copy still as it left it (profileplan.ts undoPlan, pluginUndo), the copies told
   * in an entry of the Undo's own (`undoOf`: the switch's entry; `plugins`: what it turned them back to; `on` and `off`: his items
   * it turned back too, which have entries of their own as well), which has no Undo. A switch's `wholeSteps`: the steps it ran on
   * the plugins Claude Code takes whole (profileplan.ts wholeRuns: written as planned, then those that changed), each plugin's
   * reversed by its Undo while the plugin is as they left it (profileplan.ts pluginUndo). `except`: the library items whose
   * keep-outs it changed, turned On or On before and after (a profile that holds them: profileplan.ts effectiveOut), each put
   * back by its Undo while as it left them. An entry from before profiles were sets of items has neither `on` nor `off`: it is past.
   */
  profile?: { toName?: string;
    /** The profile by its id (profileplan.ts lastSwitched finds the one last switched to by it): on a switch's entry, from this build; an older entry, and an Undo's own, have only `toName`. */
    toId?: string;
    /** Set when Apply to my tools applies the `· changed` profile; absent on switches between profiles and older entries. */
    applied?: true;
    on?: SwitchedItem[]; off?: SwitchedItem[]; except?: ExceptSwitched[]; plugins?: PluginSwitched[]; wholeSteps?: PluginOp[]; copilotCleared?: { id: string; name: string; server: string }[]; migrated?: true; undoOf?: string };
  /** 'switched': each tool and whether it was disabled there (true) or enabled (false); `before`, a Claude Code override it replaced ("name-only"), for Undo. */
  switched?: SwitchRecord[];
  /** What the pass changed in a tool's own settings with the copies, in words (librarypass.ts Kind.follow): Pi's skills list. */
  settingsChanged?: string[];
  /** 'added', from before the library: copies for tools a synced item synced to again. */
  rejoined?: boolean;
  winner?: { tool: HarnessId; hash: string };
  /** 'off', `deleted-by-hand`: as types.ts ItemNotice `sharedWay` says it. */
  sharedWay?: 'copy' | 'link';
  /** As `kind` says: the harnesses written or removed, each with what it held; content that gave way; or the copy taken over. */
  losers: { tool: HarnessId; hash: string;
    /** 'took-over': the copy taken over was outside the tool's own folder (in ~/.agents/skills), at this path. */ path?: string;
    /** 'took-over': the copy was a link with this text. */ linkTo?: string }[];
  /**
   * A library item's click: each harness whose own copy (one Central Knot had not put there) the click took over, by writing
   * over it or by counting it as the item's because it was the same, with that copy's content. Its Undo gives each back.
   */
  tookFrom?: { tool: HarnessId; hash: string }[];
  /** A library item's Undo: the harnesses whose own copy it gave back instead of removing it (the undone entry's `tookFrom`). */
  gaveBack?: HarnessId[];
  /** The synced content before this event, to put back on Undo. */
  previous?: string;
  /**
   * On a library item's 'edit' or 'conflict': whether times proved the edit taken in the latest (library.ts Plan orderProved);
   * true on every other entry. An entry from before the library holds false where the fixed tool order decided.
   */
  orderProved: boolean;
  /** Set once undone or restored, naming the event that did it (one from before the library may name none: 'already-as-it-was'). */
  undoneBy?: string;
  /** Made by Pull from the git repo. */
  via?: 'repo';
  /**
   * A change to only an agent's Claude Code settings (by Pull, or by undoing one): that tool's file, the file it replaced (kept whole,
   * what Undo puts back), and a hash of what it wrote (Undo goes ahead only while the file still holds that).
   */
  settingsFile?: { path: string; kept: string; wrote: string };
  /** 'edit' or 'deleted' by Pull, of the base instructions (key 'instructions:base'): what the base's own Undo puts back, the base and its tools. */
  base?: BaseUndo;
}

// ---------- Marketplaces and plugins ----------
export interface Components {
  skills: number; commands: number; agents: number; mcp: number; mcpRootVariable: boolean; bin: boolean;
  /** It holds hooks, as read for every tool: the row's summary says so (pluginstatus.ts summaryOf). */
  hooks: boolean;
  /** It holds hooks alone: no skills, commands, agents, MCP servers, bin, language servers, instruction files, or unreadable files (pluginoutcomes.ts componentsFrom). */
  hooksOnly?: boolean;
  /** The tools that would run one of its hooks, each by its own rule (PluginContents.hooksByTool): their Hooks line in "In each tool". */
  hooksIn: HarnessId[];
  /** Those in which one of them runs when a session starts, or when a prompt is sent: the kinds Copilot CLI and Codex are known to run (pluginoutcomes.ts knownToRun). */
  startHooksIn: HarnessId[];
  promptHooksIn: HarnessId[];
  /** The tools in which one of the hooks they would run can add text to sessions (pluginoutcomes.ts addsText). */
  sessionTextHooks: HarnessId[];
  /** The skills' folder names, to show how a tool will name them. */
  skillNames?: string[];
}

export interface CatalogPlugin {
  name: string;
  description: string;
  version?: string;
  /** The plugin's folder, when it sits inside the marketplace itself. Elsewhere its components are not known before install. */
  folder?: string;
  /** Its folder is the marketplace's own root ("source": "./"), whose entry may list the plugin's skills. */
  isMarketplaceRoot?: boolean;
  components?: Components;
  /** Total offered parts counted when local catalog contents were read (skills, commands, agents, instructions, hooks, MCP, LSP, bin), omitted if hooks were unreadable or contents weren't read. */
  partCount?: number;
  /** True when local catalog contents were only partly readable (e.g. unreadable hooks), so pre-open Parts stays unnumbered. */
  partsIncomplete?: true;
  /** True when local catalog files hold instruction files alone (catalogdetail.ts holdsOnlyInstructions), so installing writes nothing any tool reads. */
  onlyInstructions?: boolean;
  displayName?: string;
  category?: string;
  author?: string;
  /** An https page for the plugin, as the marketplace gives it. */
  homepage?: string;
  license?: string;
  keywords?: string[];
  /** For a plugin outside the marketplace: where it comes from, in words, and a web link when there is one. */
  from?: { label: string; url?: string };
  /** For a plugin outside the marketplace: the https Git repository to read it from (main process only). */
  remote?: { url: string; path: string; ref?: string; sha?: string };
  /** Its entry in marketplace.json as written, for the paths it lists (main process only; not sent to the page). */
  entry?: Record<string, unknown>;
  /** What it holds, kept only when its catalog was read with `keepContents` (plugins.ts parseCatalog, for plugintext.ts; main process only). */
  contents?: PluginContents;
  /** No longer in the catalog, listed only because a tool still has it, or the home records it while its marketplace can't be read. */
  gone?: boolean;
}

/** A marketplace as read from its marketplace.json. */
export interface Catalog {
  /** The name it gives itself; tools address its plugins as plugin@name. */
  name: string;
  /** Where it was added from: owner/repo, a Git URL or a folder. */
  source: string;
  kind: 'folder' | 'git';
  /** When it was read (a Git copy: when it was fetched). */
  fetchedAt: string;
  plugins: CatalogPlugin[];
  /** Why it couldn't be read; then it has no plugins. */
  problem?: string;
  /** The folder its files were read from. */
  root?: string;
  owner?: string;
  description?: string;
  /** Why Copilot CLI would refuse this whole marketplace (MKT-06), if it would. */
  copilotRefuses?: string;
  /** Why only Codex can take this marketplace's plugins (it is in Codex's own format), if so. */
  codexOnly?: string;
}

/**
 * One of an installed plugin's skills that a tool has turned off (ENB-06), by its name (SKILL.md's, or its folder's).
 * `held`: why it can't be turned back on from here: the switch holding it off isn't this plugin's own.
 */
export interface SkillOff { skill: string; held?: string }

export type InstallState = { state: 'installed'; path: string; live?: boolean;
  /**
   * Claude Code has this plugin from the Anthropic Directory, not from this marketplace: the same plugin (the same
   * repository and folder), under this id there. It is installed for the person, and Claude Code keeps it.
   */
  directory?: string;
  /** The version the tool records for its copy, or its copy's manifest gives (see plugins.ts copyVersion). */
  version?: string;
  /** Where the tool has a switch for one skill of a plugin: the skills the installed copy holds, and those of them turned off. */
  skills?: string[]; skillsOff?: SkillOff[];
  /** Why none of its skills can be switched here, whatever the skill: the tool's config is written in a form Central Knot doesn't edit. */
  switchesHeld?: string;
  /** The tool's own switch has the whole plugin turned off there (a mark: the plugin is still installed). */
  off?: true;
  /** The tool keeps settings of its own for it, which its uninstall deletes and an install doesn't bring back (`unknown` when its settings file couldn't be read: plugins.ts ownSettings). */
  ownSettings?: true | 'unknown' } | { state: 'not-installed' } | { state: 'not-known'; reason: string; unreadable?: true;
    /** One native id matches multiple listings, with no known marketplace source. */
    ambiguous?: { id: string; version?: string } }
  /** The tool has a different marketplace under the same name: Central Knot neither reads nor changes its plugins. */
  | { state: 'held'; reason: string };

/** One component's outcome on one tool (capability data, Appendix D). */
export interface Outcome { component: string; result: 'works' | 'limited' | 'ignored' | 'fails' | 'unknown'; text: string; /** The tool prefixes these with the plugin's name (`plugin:skill`); the page shows the real names. */ names?: 'skill' | 'agent' }

export interface NativeRun { tool: HarnessId; command: string; ok: boolean; output: string; changed: { path: string; before: string | null; after: string | null }[] }

export interface ActionReport {
  /** Facts from this update, kept with its result for the activity feed. */
  linked?: LinkedChange[];
  tool: HarnessId; outcome: 'installed' | 'uninstalled' | 'updated' | 'skill-off' | 'skill-on' | 'part-off' | 'part-on' | 'plugin-off' | 'plugin-on' | 'held' | 'failed' | 'not-known'; message: string; runs: NativeRun[]; /** This action changed what the tool has (Undo reverses only these). */ changed?: boolean;
  /** An install: loaded live from its marketplace folder (plugins.ts install). */ live?: true;
  /** An install or update: the version the tool records now. */ version?: string;
  /** Update facts for the activity feed, including partial failures. Unreported versions remain unknown. */
  previousVersion?: string;
  /** The requested automatic write became ineligible before its turn. No failure or retry. */
  skipped?: boolean;
  offeredVersion?: string;
  itemChanges?: (DestinationResult & { kind: ItemKind; history?: string })[];
  /** An update of a copy that differed at the same version: done by the tool's own update, or by uninstalling and installing again. */ byContent?: 'update' | 'reinstall';
  /** A failed update with nobody watching: the tool's own update kept its copy, and only a reinstall (never made unasked) would change that. */ kept?: true;
  /** A failed install: the tool's own separate readable copy of this already-added marketplace doesn't list this plugin (plugins.ts install). */ staleMarketplace?: true;
  /** Said beside what a step did, to be read (an update that turned a server on and couldn't turn it off again: plugins.ts; what a run on a plugin's items changed in a tool's own settings: pluginlibrary.ts reportIn). */ notes?: string[];
  /** Confirmed item changes for reload advice (plugins.ts, pluginlibrary.ts). */ reloads?: ReloadChange[] }

// ---------- A plugin's parts: the skills, MCP servers and agents it holds, installed with it ----------
export type PartKind = 'skill' | 'mcp' | 'agent';
/** A part by kind and name. */
export interface PartRef { kind: PartKind; name: string }

// ---------- What a plugin installed whole brings (pluginitems.ts) ----------
/**
 * One skill, MCP server or agent inside a tool's installed copy of a plugin, by the name the tool loads it by (it calls it
 * `plugin:name`, and its own switch for the item takes that name). Its key in a profile's plan is profileplan.ts pluginItemKey's.
 */
export interface PluginItem { kind: PartKind; name: string; description: string; /** MCP servers: what it runs or connects to. */ runs?: string;
  /** MCP servers: how it runs, where its entry says (PluginContents mcpServers). */ transport?: NeutralServer['transport'];
  /** MCP servers: for a remote entry, whether it has a non-empty URL and no local command (mcp.ts isRemoteEntry). */ remoteUrl?: boolean;
  /** A known incomplete launch definition in this tool’s installed plugin. */ launchProblem?: string;
  /** MCP servers: sha256 digest of the installed entry JSON (pluginitems.ts). */ hash?: string;
  /**
   * Skills and agents: the name its plan key is made of (profileplan.ts pluginItemKey): a skill's folder's and an agent's file's
   * without .md (values.ts nameOfFile), as Pi, OpenCode and Antigravity name its placed copy; for the skill of a plugin that is one skill,
   * SKILL.md at its root (catalogdetail.ts skillsIn: its path is "."), the plugin's. An MCP server has none: its name is both.
   */
  keyName?: string;
  /** Skills: the skill's folder relative to its plugin's root ('.' for the root itself) and its real folder. */
  path?: string; realDirectory?: string }
/** A plugin installed whole in one tool, read from that tool's own records and its copy of the plugin. */
export interface InstalledPlugin { tool: HarnessId; plugin: string; marketName: string; version?: string;
  /** The whole plugin is turned off in that tool. */ off?: boolean;
  /** Copilot CLI: settings.json enabledPlugins disables this plugin's MCP servers while config.json has it enabled (scoped to MCP check/sign-in). */ mcpOff?: true;
  /** Copilot CLI: config.json and settings.json enabledPlugins disagree on whether this plugin is enabled (scoped to MCP collision conservatism). */ mcpFlagDisagrees?: true;
  /** Worked out as the home is read, never stored: off there and kept so by the plugins record (pluginstatus.ts keptOff). */ keptOff?: true;
  /** Its skills that tool has turned off one by one (Copilot CLI's and Codex's switch). */ skillsOff?: string[];
  /** Its MCP servers and agents that tool has turned off one by one (partswitch.ts). */ serversOff?: string[]; agentsOff?: string[];
  /** Why none of its skills can be switched here (Codex's skill rules in a form not edited), if so. */ switchesHeld?: string;
  /** Skills held off by a switch that isn't this plugin's own, each with why it can't be turned on here. */ skillsHeld?: Record<string, string>;
  /** MCP servers whose switch can't be written here, each with why. */ serversHeld?: Record<string, string>;
  /** Why this tool's MCP server and agent switches couldn't be read from its settings file (`partswitch.ts`), if so. */ partSwitchesHeld?: string;
  /** Loaded live from a folder marketplace, nothing copied. */ live?: boolean;
  items: PluginItem[];
  /** Its hooks as that tool's installed copy declares them; absent when it has none or `problem`. */ hooks?: DeclaredHook[];
  /** Each hooks file of that copy that couldn't be read as JSON (PluginContents hooksUnread). */ hooksUnread?: string[];
  /** Item kinds whose installed files couldn't be completely read (PluginContents unread). */ unread?: PartKind[];
  /** Why what it brings couldn't be read; then `items` is empty. */ problem?: string;
  /** Whether the copy's files are missing from where the tool records them, or present but unreadable. */ problemKind?: 'missing' | 'unreadable';
  /** Its marketplace is on the Plugins page (it is added in a tool), so the plugin's page can be opened there. */ listed: boolean;
  /** Where that tool has its marketplace from, as it records it. */ source?: string }

/** A catalog plugin as the page gets it: what the catalog says about it, without its raw entry or repository address. */
export type PluginView = Omit<CatalogPlugin, 'remote' | 'entry'>;

/** What adding a marketplace to one tool's own list came to: already `there`, `added`, `held` (left alone, with why) or `failed`. */
export interface ListedReport { tool: HarnessId; outcome: 'there' | 'added' | 'held' | 'failed'; message: string }

/**
 * The marketplace a bundled build carries, as the page shows it: the app's name, the name and picture the build gave the
 * marketplace, its release ("November 10, 2026", made from "GitHub: acme/plugins at 1a2b3c4d5e"), and each plugin the
 * marketplace lists whose files the build doesn't carry, with why.
 */
export interface BundledView { app: string; displayName?: string; logo?: string; /** Its release's date and time, in words. */ release: string; /** What the release was made from, for whoever needs to tell releases apart. */ from?: string; unpackaged: { name: string; reason: string }[]; /** The tools of the open home this build added the marketplace to (by itself or when asked), as its own record has it. */ addedTo?: HarnessId[];
  /** Plugins the marketplace no longer offers that stay because a tool here has them installed. */ kept?: string[];
  /** Set when the build has a feed of newer plugins: when it was last looked at, and what that came to, in words (bundlefeed.ts). */ feed?: { checked?: string; outcome?: 'current' | 'updated' | 'held' | 'failed'; message?: string } }

export interface MarketplaceView {
  source: string;
  /** Where it is known from: added in Central Knot, carried by this build (a bundled build), or already added in a tool. */
  origins: ('central-knot' | 'bundle' | HarnessId)[];
  /** Set for the marketplace this build carries. */
  bundled?: BundledView;
  name: string;
  kind: 'folder' | 'git';
  fetchedAt?: string;
  /** Why the catalog could not be read just now; a last fetched copy may still show. */
  problem?: string;
  /** Showing the last fetched copy, because the source could not be reached. */
  stale?: boolean;
  plugins: PluginView[];
  states: Record<string, Partial<Record<HarnessId, InstallState>>>;
  owner?: string;
  description?: string;
  /** Its web page, for GitHub sources. */
  page?: string;
  /** Where it comes from, short: "GitHub: owner/repo", "Folder: name", or the source as given. */
  sourceLabel: string;
  /** Why Copilot CLI would refuse this whole marketplace (MKT-06), if it would. */
  copilotRefuses?: string;
  /** Why only Codex can take this marketplace's plugins (it is in Codex's own format), if so. */
  codexOnly?: string;
  /** Tools whose own add refused this marketplace while the app runs, each with why in its words (plugins.ts refusedBy). */
  refusedBy?: Partial<Record<HarnessId, string>>;
  /**
   * The plugins of this marketplace with a part on the record of the parts written before the library, while that record waits to
   * be moved (partsmigrate.ts): such a plugin waits in Pi and OpenCode until it is (pluginstatus.ts waitsToMove).
   */
  waiting?: string[];
  /** Each listed plugin's one switch, by plugin (pluginrecord.ts PluginSwitch). */
  switches?: Record<string, PluginSwitch>;
  /** The plugins with items in the library (pluginlibrary.ts itemsView), by plugin: "Its items" and "has it" in Pi, OpenCode and Antigravity. */
  items?: Record<string, PluginItemsView>;
}
/**
 * One line of a plugin's "Its items" (pluginlibrary.ts itemsView): an item linked to it (`linked`; its update ready: `update`;
 * no longer in the plugin, so its Update turns it Off: `going`), a name not yet in the Library (`new`; `canCreate` when Update would add it), one its update removed, Off
 * and no longer linked (`removed`), one of its own he deleted (`deleted`), one not brought in, with why (`not-brought`), or one he
 * has of the same content, his as it is (`alike`).
 */
export interface PluginItemLine { kind: ItemKind; key: string; name: string; restored?: true; localEdit?: true; state: 'linked' | 'update' | 'going' | 'new' | 'removed' | 'deleted' | 'not-brought' | 'alike'; on?: boolean; except?: HarnessId[]; switchedOff?: HarnessId[]; why?: string; stagedByPutOnly?: true; canCreate?: true }
/**
 * A plugin's items as its page shows them: its lines; of its `of` items (those linked to it and the names he has), how many are
 * there in each tool with no installer, as the page's look reads them, his of the same content counting (`on`); whether Update has
 * something to do (`ready`), and whether the automatic check has (`due`: library.ts TAKEN BACK); and why the plugin can't be read now. `notIn`: for a plugin On, each tool it is wanted in where none is on, why,
 * one sentence per reason but a name of his (pluginstatus.ts notInWhy), whether a tick on that tool's box brings some in
 * (`tickHelps`), and `nonClash`, the reasons other than own/shared clashes shown by the page alongside `clashes`.
 * `clashes`: structured `own` and `shared` clashes per tool, before names are grouped (never stored).
 * `yours`: for a plugin On, each tool with no installer it is wanted in, each name it has that he has his own of,
 * whatever else is so, said under that tool's box (pluginstatus.ts yourSaid).
 */
export interface PluginItemClash { tool: HarnessId; kind: ItemKind; key: string; name: string; clash: 'own' | 'shared' }
export interface PluginItemsView {
  /** Compared source hashes and placement choices. A stale manual review cannot apply a different version. */
  revision?: string;
  lines: PluginItemLine[]; on: Partial<Record<HarnessId, number>>; /** Of those on, how many the tool's own settings keep out (it doesn't load them): the `keptOut` marks in `onNames`. */ keptOut?: Partial<Record<HarnessId, number>>; /** The items counted in `on`, in each tool, by name: his of the same content (`yours`), and those its own settings keep out (`keptOut`, so counted) marked. */ onNames: Partial<Record<HarnessId, { name: string; yours?: true; keptOut?: true }[]>>; /** Its items each tool holds the kind of (presence.ts holds). */ of: Partial<Record<HarnessId, number>>; ready?: true; due?: true; problem?: string; notIn?: Partial<Record<HarnessId, { reasons: string[]; tickHelps: boolean; nonClash?: string[] }>>; clashes?: PluginItemClash[]; yours?: Partial<Record<HarnessId, YourName[]>> }
/**
 * A name of a plugin's he has his own of, in one tool (PluginItemsView yours): Use the plugin's is offered there, but where it is
 * the same content (`same`) or the take can't land there (`held`: why, librarypass.ts takeHeld; `shared`: his through the shared skills folder).
 * `hasCopy`: that tool holds a local copy of his own item on disk as this look read it.
 */
export interface YourName { kind: ItemKind; key: string; name: string; hasCopy?: true; same?: true; held?: { why: string; shared?: true } }

/**
 * One named part of a plugin (a skill, command, agent or instruction file): what it says it does, its whole file (SKILL.md,
 * NAME.md, CLAUDE.md…) as written, where it sits in the plugin (`path`, the same in every copy of the plugin), and its local
 * file path on disk (`file`, when read from a local file).
 */
export interface NamedPart { name: string; description: string; text: string; path: string; file?: string }
/** One hook event a plugin listens to, such as PreToolUse, with each command its hooks run then, as written (never run here). */
/**
 * One hook as a file declares it (catalogdetail.ts readHooks), for a plugin's copy and the person's own settings alike. Nothing
 * here is run. `declaredIn`: the hooks or settings file, or for one written inline in a plugin's manifest or marketplace entry, the
 * plugin's folder (a plugin's installed revision is its InstalledPlugin version). `matcher` as written; `at`: its place among its
 * event's hooks in that declaration. `launch`, where it starts a program here (macOS and Linux): a command line handed to a shell,
 * or a program started directly with its arguments kept apart (Claude Code's `args`, Copilot CLI's `exec`); none for a hook that
 * starts nothing (a prompt or agent hook, one for PowerShell alone). `timeout` in seconds, `cwd` and `env` as declared: only
 * Copilot CLI reads `cwd` and `env`.
 */
export interface DeclaredHook {
  declaredIn: string; event: string; matcher?: string; at: number;
  launch?: { shell: string } | { program: string; args: string[] };
  /** Non-command hook type when `launch` was still extracted for display (refused at run time by hookrun.ts). */
  type?: string;
  /** Claude Code's explicit `shell` field when set (e.g. 'bash', 'powershell'). */
  shell?: string;
  timeout?: number; cwd?: string; env?: Record<string, string>;
}
/** Which owner declares a hook (own tool settings, a tool's installed plugin copy, or a marketplace copy by name). */
export type HookSourceOwner =
  | { from: 'own'; tool: HarnessId }
  | { from: 'installed'; tool: HarnessId; plugin: string; marketName: string }
  | { from: 'marketplace'; marketName: string; plugin: string };
/** Which hook the page asks main to read or run (hook:source / hook:run); main re-finds it on disk and checks its declaration fingerprint. */
export type HookSourceRef = { declaredIn: string; event: string; at: number; command: string; fingerprint: string } & HookSourceOwner;
/** Any source the page asks main to show on click (hook:source): a hook, a Pi/OpenCode extension entry, or an unreadable settings/hooks file. */
export type HookSourceAsk =
  | HookSourceRef
  | { from: 'extension'; tool: 'pi-cli' | 'opencode-cli'; name: string; at: number }
  | { from: 'unread'; tool: HarnessId; path: string; plugin?: string; marketName?: string };
/** One hook's declaring entry and script (hooksource.ts readHookSource), or why it couldn't be read. */
export interface HookSource {
  problem?: string; file?: string; entry?: string;
  script?: { path: string; text?: string; problem?: string };
}
/** What a hook run came to (hookrun.ts whatHookWouldAdd / runHook): each row of the tool output rules plus gate refusals. */
export type HookRunOutcome = 'adds' | 'empty' | 'copilot-ignored' | 'claude-exit-2' | 'failed' | 'timeout' | 'stopped' | 'missing' | 'not-added' | 'refused';
/** Why `HookRunOutcome` is `'not-added'` (cases outside the short outcome sentences, kept for A2's wording). */
export type HookNotAddedDetail = 'json-no-context' | 'json-block' | 'invalid-json' | 'codex-prompt-exit-2' | 'overflow' | 'spawn-error';
/** One hook run's complete result from main (hook:run); the last keepable result per hook is kept by hookrunstore.ts. */
export interface HookRunResult {
  outcome: HookRunOutcome; detail?: HookNotAddedDetail; added?: string; allPrinted: string; stderr: string;
  exitCode?: number; signal?: NodeJS.Signals; source?: string; durationMs: number; at: string; cwd: string; emptyPrompt: boolean;
  overLimit?: { limit: number; unit: 'chars' | 'tokens' }; limitSec?: number; program?: string; problem?: string;
  missingOptions?: true; pluginVersion?: string;
}
/** What a plugin holds, read from its files (catalogdetail.ts); the row counts come from the same read. */
export interface PluginContents {
  skills: NamedPart[];
  commands: NamedPart[];
  agents: NamedPart[];
  /** Its instruction files (catalogdetail.ts INSTRUCTION_FILES), each named by its path in the plugin. No tool reads one. */
  instructions: NamedPart[];
  /** It holds instruction files and nothing else that could be a part, so installing it makes no tool read anything of it (catalogdetail.ts holdsOnlyInstructions). */
  onlyInstructions: boolean;
  /** Its hooks, each as it is declared: as `ReadAs.tool` reads them, or for a copy read for every tool, hooks/hooks.json and what its manifest or entry names. */
  hooks: DeclaredHook[];
  /** The hooks each tool would run of this copy, by its own rule (catalogdetail.ts pluginHooks): every tool with plugins for a copy read for every tool, the one `ReadAs.tool` names otherwise. */
  hooksByTool: Partial<Record<HarnessId, DeclaredHook[]>>;
  /** Raw declarations in a tool’s copy, for observing changes beyond the fields used at launch. */
  hookDeclarations?: { file: string; entries: Record<string, unknown> }[];
  /** Each hooks file it has that couldn't be read as JSON: what those declare isn't known (catalogdetail.ts pluginHooks). */
  hooksUnread?: string[];
  /** Item kinds whose files or manifest couldn't be completely read: absence of an unfound item of that kind isn't known. */
  unread?: PartKind[];
  /** Each MCP server with what it runs or connects to, how where its entry is an object (catalogdetail.ts entryTransport), and its entry as the plugin writes it, as JSON. */
  mcpServers: { name: string; runs: string; transport?: NeutralServer['transport']; entry: string }[];
  /** Some server refers to ${CLAUDE_PLUGIN_ROOT}, which only Claude Code fills in. */
  mcpUsesPluginRoot: boolean;
  lspServers: string[];
  /** Output styles declared under output-styles/ or the manifest's `outputStyles` (catalogdetail.ts pluginContents). */
  outputStyles?: NamedPart[];
  /** A top-level bin/ folder (account routes refuse it). */
  bin: boolean;
  /** Its version: its plugin.json's, else its marketplace entry's, as Claude Code reads them. */
  version?: string;
}
/** One offered skill, agent or MCP server projected from the placement reader (atlink.ts pluginItems): its source path, Library key, readable/excluded state and per-tool MCP limits. */
export interface OfferedPart {
  kind: ItemKind;
  path: string;
  key: string;
  name: string;
  unreadable?: string;
  leftOut?: true;
  cannot?: Partial<Record<HarnessId, string>>;
}
/** A plugin's contents and README, read when its page opens; for a plugin kept elsewhere, from its own repository. */
export interface PluginDetail extends PluginContents {
  /** Identity of the offered files and installed copies compared for a native update. */
  reviewRevision?: string;
  readme?: string;
  /** Why its files couldn't be read. */
  problem?: string;
  /** Whether the marketplace's own copy of its files was read; when not, its parts come only from the tools' copies. */
  offered: boolean;
  /** Authoritative offered-part identity and readability from pluginFiles -> pluginItems (marketplaces.ts detail). */
  offeredItems?: OfferedPart[];
  /** Each tool's installed copy, read from where that tool keeps it: its version and its parts with their files. */
  installed?: Partial<Record<HarnessId, InstalledCopy>>;
}
/** What one tool has installed of a plugin, read from that tool's own copy, and the settings the tool keeps for it (InstallState ownSettings). */
export type InstalledCopy = Pick<PluginContents, 'skills' | 'commands' | 'agents' | 'instructions' | 'version' | 'unread'>
  & Partial<Pick<PluginContents, 'hooks' | 'hooksUnread' | 'mcpServers' | 'lspServers' | 'outputStyles'>>
  & { ownSettings?: true | 'unknown' };

export interface PluginsView {
  home: string;
  tools: HarnessId[];
  /** Tools whose plugin commands can run: through their own CLI, or with none, through the copy their desktop app carries (`via`). */
  clis: Partial<Record<HarnessId, boolean>>;
  /** Tools with no CLI whose plugin commands run through their desktop app's own copy, each with what that copy is: "Claude desktop’s Code tab 2.1.321". */
  via?: Partial<Record<HarnessId, string>>;
  canWrite: boolean;
  reason?: string;
  marketplaces: MarketplaceView[];
  /** Tools present here only as their desktop app, with no CLI and no copy of the tool in the app to run plugin commands: each with the app's name. */
  desktopOnly?: Partial<Record<HarnessId, string>>;
  /** Each found CLI's version, where it could be read (a plugin skill's switch is offered only from a tested build). */
  versions?: Partial<Record<HarnessId, string>>;
  /** Marketplaces offered without being looked for (suggested.ts): each with the tools here it is the default of. One click adds one; nothing is fetched before. */
  suggested?: { source: string; name: string; tools: HarnessId[] }[];
  /** Why no plugin's switch can be used now (the plugins record can't be read, or before it is first made, a tool's record can't be). */
  switchProblem?: string;
  /** Why the move of the parts written before the library waits, as the last pass gave it (homepass.ts partsWait), while it does. */
  partsWait?: string;
  /** True when Central Knot’s marketplaces list, a tool’s list of marketplaces, or the older parts record could not be read (marketplaces.ts listedSources). */
  listUnread?: true;
}

// ---------- Usage, read from the tools' session history (usage.ts) ----------

/**
 * What one tool's records say of each kind (usage.ts readers): `sure`, every use leaves a record, so none seen means none;
 * `seen`, a record found is a use, but a use may leave none. A kind left out has no record there.
 */
export type UsageTells = Partial<Record<ItemKind, 'sure' | 'seen'>>;
/**
 * One name a tool's sessions used, in that tool's own spelling: the sessions within USAGE_DAYS that used it, by their number
 * in that tool's reading (so a session that used two spellings of one item counts once), and its newest use at any time.
 */
export interface UsedName { kind: ItemKind; name: string; sessions: number[]; last: string }
/**
 * One tool's history as read: what it can tell, how many sessions it keeps, how many of those started within USAGE_DAYS of the
 * reading (`recent`), when its history starts (none: no session), each name used, and `unread` when its history is there and
 * couldn't be read at all.
 */
export interface ToolUsage {
  tool: HarnessId; tells: UsageTells; sessions: number; recent: number; from?: string; used: UsedName[]; unread?: true;
  /** Its session files that are there and couldn't be read: skipped, the rest counted. */
  skipped?: number;
}
/** What a tool's own MCP sign-in check said of one server (mcpsignin.ts readAnswer, mcpsigninrun.ts). `connected`: it answered, which Claude Code, Copilot CLI, Pi and OpenCode say without telling a sign-in from none needed. `expired`: sign-in needs refreshing (Copilot CLI probe `refresh`). `unread`: its line, in a state the reader doesn't know. */
export type SigninSaid = { is: 'no-sign-in' | 'signed-in' | 'connected' | 'needs-sign-in' | 'expired' | 'not-known' } | { is: 'unreachable'; why: string } | { is: 'unread'; line: string };
/** Closed outcome enum saved per copy and tool in app-settings.json (no raw output, URL or config body). */
export type SavedSigninOutcome = SigninSaid['is'] | 'not-reported';
/** One compact persisted MCP sign-in answer for a copy in one checkable tool (mcpsignin.ts readSavedSignin). */
export interface SavedSigninRecord { serverKey: string; tool: HarnessId; outcome: SavedSigninOutcome; checkedAt: string }
/**
 * One tool's MCP sign-in check: what it said of each server, by its own name for it; or that it couldn't be run or didn't end in time; or the first line of an answer in a shape not known; or a manual fallback when Copilot CLI's version, protocol or plugin scope is unsupported.
 * `unconfirmed`: Copilot CLI didn't confirm removing the session Central Knot made for it (copilotmcp.ts deleteUnconfirmed).
 */
export type SigninAnswer = ({ servers: Record<string, SigninSaid> } | { failed: 'missing' | 'timeout' } | { unreadable: string } | { fallback: true; reason: string; version?: string }) & { unconfirmed?: true };
/**
 * How a sign-in ended (mcpsigninrun.ts startSignin, mcpsignin.ts signinEnd): its tool said it signed in; its tool ended otherwise
 * (`unfinished`: the line that says why); it was stopped, or no command line was found (`failed`); the port its tool listens on
 * for the browser's answer was in use (`portInUse`: that port); main started nothing (`notStarted`: why); or Copilot CLI's
 * version, protocol or effective server scope required falling back the column to manual (`fallback`). `unconfirmed`: as SigninAnswer's.
 */
export type SigninEnd = ({ signedIn: true } | { unfinished: string } | { failed: 'timeout' | 'stopped' | 'missing' } | { portInUse: number } | { notStarted: string } | { fallback: true; reason: string; version?: string }) & { unconfirmed?: true };
/** One reading of a home's session history, made when the page collects usage (app.ts collectUsage): when, and every tool's. */
export interface UsageReading { at: string; tools: ToolUsage[] }

// ---------- Word search (search.ts) ----------

/**
 * An item of a listed plugin installed in no managed tool (searchdocs.ts catalogDocs): what its row in Find's group "In plugins
 * you don't have" draws, and the plugin's page it opens (`source`: its marketplace, spelled as listed). Never a Library row.
 */
export interface CatalogItem { kind: PartKind; name: string; description: string; plugin: string; marketName: string; source: string; path?: string }
/**
 * One row a search found: its id (a Library row's, itemrow.ts rowId; or a catalog item's, `catalog:` and more, which alone has a
 * `kind`); and for a row the page draws at once (search.ts drawnAtOnce), where it matched only in its text, a fragment of that
 * text around the match (`excerpt`), and a catalog item's `item`. The others are sent as their id and kind only, for the counts.
 */
export interface SearchHit { id: string; excerpt?: string; kind?: PartKind; item?: CatalogItem }
/**
 * A search's answer: not ready while main holds no index (before the first, and from a switch of home until that home's
 * first); else from the index last published, for the home and the read (HomeView readId) it names, which the page compares
 * both with its own view's, and the rows found, best first.
 */
export type SearchAnswer = { ready: false } | { ready: true; home: string; readId: number; rows: SearchHit[] };

// ---------- A kind on Central Knot's library (library.ts): its page's view ----------

/**
 * A library kind as the Library reads it (agents.ts agentsView): every item in the library and every one found in a managed harness, read
 * the way a pass reads them, so each mark says what the next pass will do. The page reads it through itemrow.ts kindSource.
 */
export interface LibraryView {
  /** The managed harnesses that can hold this kind. */
  tools: HarnessId[];
  /** One row per item: in the library (On or Off), or found in a harness. */
  items: LibraryFacts[];
  /** Every item in the library by key, deleted ones too, as the library holds it. */
  library: Record<string, LibraryItem>;
  access: WriteAccess;
  gate: SyncGate;
  /** What could not be read, so it is not offered. */
  problems: string[];
  /** Native disk path for each `problems` entry that names a file or folder (keyed by the exact problem string). */
  problemPaths?: Record<string, string>;
  /** The managed tools whose whole file or folder of this kind couldn't be read, or isn't there just now: what they hold of it isn't known (librarypass.ts unreadIn). */
  unread: HarnessId[];
  /** Per-tool reasons for entries in `unread` (librarypass.ts unreadReasons). */
  unreadReasons?: Partial<Record<HarnessId, string>>;
  /** Native disk path for each `unread` tool’s unreadable file or folder (librarypass.ts unreadPathsOf). */
  unreadPaths?: Partial<Record<HarnessId, string>>;
  /** What a pass did on its own since the page last read. */
  notices: SyncNotice[];
  /** Skills: each managed tool that reads another managed tool's skills folder, by the tool it reads (skills.ts SkillDisk readsFrom). */
  readsFrom?: Partial<Record<HarnessId, HarnessId>>;
  /**
   * Skills: each managed tool's own skills folder (its `dev:ino` where it is there; `locked` where it can't be written now) and the
   * shared skills folder's `dev:ino`, as this read found them: a Resolve skills snapshot names them (skillresolve.ts snapshotOf).
   */
  folders?: { roots: Partial<Record<HarnessId, { id?: string; locked?: true }>>; shared?: string };
}

/** One row of a library kind in the Library: what each managed harness holds of the item and, for one in the library, what the next pass does. */
export interface LibraryFacts {
  key: string;
  name: string;
  description: string;
  /** Each managed harness's copy. */
  copies: Partial<Record<HarnessId, ToolCopy>>;
  /** On (library.ts LibraryItem `on`); false for an item that is Off and for one only found. */
  on: boolean;
  /** The harnesses it is kept out of. */
  except: HarnessId[];
  /** Why a harness it should be in can't be given a copy (a held copy, or one its plan would write but can't). */
  cannot: Partial<Record<HarnessId, string>>;
  /** Harnesses with no copy of their own that have it through a plugin installed there. */
  plugin?: Partial<Record<HarnessId, ThroughPlugin>>;
  /** Harnesses whose copy can't be seen for sure right now, and why. Nothing changes there until it can. */
  unseen?: Partial<Record<HarnessId, string>>;
  /** Harnesses whose copy holds an edit the next pass takes in, or that gives way to that edit. */
  edited: HarnessId[];
  /** In the library: what the next pass does in each harness (library.ts plan, from librarypass.ts copiesOf), which the marks say. */
  plan?: Plan;
  /** In the library: for each version as library.ts listed orders them, what it changed. */
  versionChanges?: VersionChange[];
  /**
   * Found, not in the library: what a click on its Add does, and what Synchronize everything does with it (library.ts
   * takeInAnswer, each kind's view through librarypass.ts foundFacts).
   */
  takeInAnswers?: { click: TakeInAnswer; rule: TakeInAnswer };
  /**
   * Found, its copies differing (a click's take-in answer waits for a choice): by each copy's content (its hash), the managed
   * tools with no copy of it that taking it in from that copy writes to (librarypass.ts choiceWrites). One can hang on the copy
   * chosen: a plugin there brings one of the contents, or the tool can't hold one of them (an SSE server, in Codex).
   */
  choiceWrites?: Record<string, HarnessId[]>;
  /** Additional readable link/shared-folder sources for a found skill. Never count these as tool-owned copies. */
  linkedCopies?: Partial<Record<HarnessId, ToolCopy>>;
  /**
   * Skills: how a tool has it another way (a link, a folder Central Knot doesn't own, another tool's folder it reads, a plugin;
   * where a plugin's part is turned off there and the tool has no copy in its own folder, the fallback copy), as its line
   * says it, On or Off (skills.ts anotherWay, toolFacts). Nothing of Central Knot's goes there while it does.
   */
  anotherWay?: Partial<Record<HarnessId, string>>;
  /** Skills: for a tool reading another managed tool's skills folder (skills.ts anotherWay), which tool's copy it reads, set only where that tool holds a copy now. */
  readsFrom?: Partial<Record<HarnessId, HarnessId>>;
  /** Skills: for each tool, managed tools that read its skills folder and would load the skill from there (skills.ts readers). */
  readBy?: Partial<Record<HarnessId, HarnessId[]>>;
  /**
   * Skills, found with copies that differ: what stops one tool's copy being the one every tool takes (the copy question): a
   * tool holding another copy that wouldn't load this one, with why (copywords.ts cantUse leads it in).
   */
  choiceBlocks?: Partial<Record<HarnessId, { tool: HarnessId; reason: string }[]>>;
  /**
   * Skills, in Central Knot and On: a copy outside Central Knot's own that Take over can make Central Knot's, by tool: a link in
   * its folder, or a folder in ~/.agents/skills; with why it won't now, if it won't (`refused`). What it holds is in `way`.
   */
  takeOver?: Partial<Record<HarnessId, { kind: 'link' | 'shared'; path: string; refused?: string }>>;
  /** Skills: how each tool has it outside Central Knot's own folder, by where it is (SkillWay). */
  way?: Partial<Record<HarnessId, SkillWay>>;
  /**
   * Skills, found with copies that differ: for each copy (by the tool holding it), every managed tool that can't load it, with
   * why. A copy with any is no "newest" Resolve skills picks by itself.
   */
  choiceAllBlocks?: Partial<Record<HarnessId, { tool: HarnessId; reason: string }[]>>;
  /**
   * Skills: the copy each tool loads (its own, or one it has another way where no plugin's part on there gives it; never a
   * plugin's), as its own switch names it, and whether that switch turns it off there (`switchedOff`): the copy stays, and the
   * tool doesn't load it. `in`: the managed tool whose own skills folder holds that copy (its own, or another's it reads or
   * links to); none for the shared folder or a folder of his elsewhere. Read at each look.
   */
  loads?: Partial<Record<HarnessId, SwitchTarget & { switchedOff: boolean; in?: HarnessId }>>;
  /**
   * Skills: for a tool that reads another managed tool's skills folder (OpenCode reads Claude Code's), the copy there it can load
   * that `loads` doesn't name (a link there, or one beside its own folder's), and which managed tool's folder holds it (`in`).
   */
  alsoLoads?: Partial<Record<HarnessId, { in?: HarnessId }>>;
  /** Skills and MCP servers: why a tool's own switch can't be read (its settings file), for the tools that have a copy. */
  switchProblem?: Partial<Record<HarnessId, SwitchProblem>>;
  /** MCP servers: tools whose own switch turns it off there (mcpswitch.ts), read at each look: the entry stays, and the tool doesn't start it. */
  switchedOff?: HarnessId[];
  /** MCP servers: how it runs (stdio: on this computer), as its version in the library or its first copy found holds it; none where that can't be read. */
  transport?: NeutralServer['transport'];
  /** MCP servers: the exact name Copilot CLI will write from its kept own part (servers.ts writeServer) when it has no copy there now. */
  copilotName?: string;
  /** MCP servers: the server's exact Copilot CLI name while `disabledMcpServers` in Copilot CLI's settings.json holds it off (managed and not kept out). */
  copilotOff?: string;
  /** MCP servers: exact standalone Copilot CLI copy name when Copilot CLI's settings.json is present, valid and does not disable it (historyactions.ts). */
  copilotCleared?: string;
  /** MCP servers: exact direct server names present in Copilot CLI’s mcp-config.json for this key, including invalid and case-duplicate entries (servers.ts readDisk). */
  copilotNames?: string[];
  /** MCP servers: the tools whose settings name it in an entry never taken in, so no copy (servers.ts readDisk notTaken): the file panel reads it. */
  namedIn?: HarnessId[];
  /** Why the stored MCP definition cannot be written back to a tool, even by Undo. */
  storedLaunchProblem?: string;
  /** MCP servers: the tools where this server has an enabled incomplete/bare-Node entry not taken in (servers.ts readDisk). */
  incomplete?: HarnessId[];
  /** Skills, found: each read copy's folder content hash by its real directory (own and outside copies), for deduplication and reload detection. */
  folderHashes?: Record<string, string>;
  /**
   * In the library, from a source the home records: that source's link, as given. Linked to it (library.ts LibraryItem source):
   * whether its last read has a version that waits because the item was changed here (`waits`: library.ts A SOURCE `wait`), or
   * else, the item changed here, whether the source's next change would wait (`nextWaits`: library.ts changedHere). Or no longer
   * linked, since that source removed it (`removed`: library.ts removedBy). At most one of the three is set.
   */
  fromSource?: { link: string; waits?: true; nextWaits?: true; removed?: true };
}

/**
 * What one pass did (librarypass.ts runPass, restore). `made`: the History entries the
 * asked changes made, for their one Undo (ApplyResult.made). `outcome: 'held'` on a result is an action not done this time
 * (DestinationResult), not a held copy.
 */
export interface PassResult {
  /** Owed copies skipped at read time in this whole-home pass (unseen copies and locked folders). Sync once and Manage report the final read. */
  unread?: DestinationResult[];
  stopped?: string; results: DestinationResult[]; writes: number; reloads: ReloadChange[]; made?: string[]; notices?: SyncNotice[];
  /** True when any give-back copy write was refused or left unresolved in this pass (everything.ts). */
  giveBackFailed?: true;
  /** Emitted per-tool own-part hashes proven directly from what Central Knot wrote in this pass (never post-write disk reads). */
  writtenOwn?: Record<string, Partial<Record<HarnessId, string>>>;
  /** A deletion is inside its settle window: look again shortly. */
  settling?: boolean;
  /** It left the home as it read it (no result, no setting followed, its record as opened; History may gain an earlier Delete's entry): librarypass.ts runPass. */
  untouched?: true;
  /**
   * A pass of the whole home (librarypass.ts PassOptions background): each found key it left found, with the hash of each
   * managed harness's copy it would be taken in from (librarypass.ts foundCopies). homepass.ts pageSees puts it in what the
   * page sees.
   */
  found?: Record<string, Partial<Record<HarnessId, string>>>;
  /**
   * A pass with a source's read (librarypass.ts fromSourceStep): the table's answer for each item, but `nothing` and `same`
   * (which change nothing a person sees), with the History entry that says it, whether the item is On once the step is done
   * (`on`), and for the item a click on Merge asked for, what Merge did (`merge`).
   */
  sourced?: { key?: string; name: string; answer: SourceAnswer; history?: string; on?: true; merge?: MergeDone; /** A take that can't land in its tool: why, and nothing changed (library.ts TAKE). */ held?: string }[];
}
/**
 * What a click on Merge did (library.ts MERGE; librarypass.ts mergeIn): the merged version made current (`merged`); merged to
 * exactly the version it had, so only the source's version it follows moved on (`had`); or nothing: a tool's copy still held a
 * change (`unsettled`), parts conflict (`conflicts`, in the kind's words: a skill's file by its path in the skill's folder, an
 * agent's part as "the prompt": merge.ts), or it couldn't run (`couldNot`, why).
 */
export type MergeDone = 'merged' | 'had' | 'unsettled' | { conflicts: string[] } | { couldNot: string };

// ---------- Instructions ----------

/** One tool's personal instruction file, as the editor shows it (INS-01, INS-02). */
export interface InstructionFile {
  tool: HarnessId;
  path: string;
  exists: boolean;
  text: string;
  /** Of the text opened, so a save writes only over what was seen. '' when there is no file yet. */
  hash: string;
  /** Fingerprint of the physical file and readers, checked at save time. */
  location?: string;
  leftOutReads?: HarnessId;
  /** An unreadable file or a link also read by an unmanaged tool cannot be written. */
  blocked?: string;
  /** Who reads this file. */
  readers: string;
  notes: string[];
  nextStep: string;
  /** Earlier versions kept before each save, newest first. */
  versions: InstructionVersion[];
  /** Other tools reading this same physical file (linked dotfiles): one destination for the base. */
  sameFile: HarnessId[];
  /** The person's own hooks, as the tool's own settings declare them (pluginitems.ts sessionSettings). */
  ownHooks?: DeclaredHook[];
  /** Each of those settings files that is there but couldn't be read or doesn't parse: its hooks aren't known. */
  ownHooksUnread?: string[];
  /** Hooks turned off in the tool's settings (the setting key found: e.g. `disableAllHooks`, `[features] hooks = false`, `[features] codex_hooks = false`): declared, not run. */
  ownHooksDisabled?: string;
  /** Pi's packages and OpenCode's plugins, each as its settings list it (pluginitems.ts sessionSettings): code that can add to its sessions. */
  extensions?: string[];
  /** The settings file that declared Pi's or OpenCode's `extensions`, when any were found (settings.json, opencode.jsonc or opencode.json). */
  extensionsSettings?: string;
  /** Entries of `extensions` that point to an existing local file on disk (so the page offers View source rather than View entry). */
  extensionFiles?: string[];
  /** Set when this tool gets the base instructions (`chosen`) or its file holds a base block: its own text, its copy of the base,
   *  and how that copy compares (see BaseHeld.state). */
  base?: BaseHeld;
  /** The other files the tool reads with this one, in its order (instructionparts.ts), read for the page's view only (absent
   *  elsewhere): shown there. One is written only where it is some tool's own file: from that tool's card and by the base. */
  parts?: InstructionPart[];
}
/** A file a tool reads beside its own instruction file: its text, why it is not shown, or why the tool can't read it. */
export type InstructionPart = {
  /** An absolute path, or an OpenCode entry as written (a pattern, a relative path, a web address). */
  path: string;
  /** How the tool comes to read it: "imported by CLAUDE.md, line 12", "a rule", "named in opencode.jsonc". */
  from: string;
  /** The files it is read for, when only some (a rule's `paths`, an instructions file's `applyTo`); absent: every session. */
  only?: string;
  /** Set when the file is another tool's own instruction file, which that tool's card edits and the base writes. */
  ownedBy?: HarnessId;
} & ({ text: string } | { notShown: string } | { problem: string });
/** How a tool's file holds the base. */
export interface BaseHeld {
  /** The tool is on the base list and the base isn't blank (a blank base reaches no tool). */
  chosen: boolean;
  /** Its copy: the same as the base, the older base Central Knot last wrote there, edited in the file (anything else), or none. */
  state: 'same' | 'older' | 'edited' | 'missing';
  /** Only a previously written, intact shared copy can supply an automatic edit. */
  issue?: 'missing' | 'markers' | 'unknown' | 'restored' | 'competing';
  own: string;
  copy?: string;
  /** Its whole text is exactly the base text Central Knot left as plain text when the tool was taken off the list. Adding the
   *  tool again moves that text back into the block instead of repeating it. */
  leftPlain?: boolean;
}
export interface InstructionVersion { id: string; at: string; firstLine: string; lines: number; /** Lines that differ from the text as it is now. */ differs: number }

/** A tool file save: stopped (why), or saved; `problem`: something after the write could not be finished, said with the result. */
export interface InstructionSave { stopped?: string; saved?: boolean; problem?: string }

/** The base instructions: one text Central Knot keeps in every chosen tool's file, after that tool's own text. */
export interface BaseView {
  problem?: string;
  /** A new shared editor starts with all present and future managed tools. Older lists are fixed. */
  all?: boolean;
  revision?: string;
  last?: InstructionSync;
  path: string; text: string; hash: string; tools: HarnessId[]; versions: InstructionVersion[];
  /** The tools on this computer that can write a draft of the base (INS-06): each has a CLI, or a desktop app carrying one. */
  drafters: HarnessId[] }
/** Set the base and its tools. `expected`: the base's hash when opened. `adopt`: the tool whose own text became the base.
 *  `overwrite`: tools whose edited copy is replaced by the base. `own`: for a draft a tool wrote, each chosen tool's own text
 *  as the draft sorted it, which replaces that tool's own text. */
export interface BaseApply {
  all?: boolean;
  revision?: string;
  /** A shared draft being passed over in a comparison goes on the same shelf as other earlier versions. */
  retainDraft?: string;
  text: string; expected: string; tools: HarnessId[];
  /** The files the review showed, by tool: the path and the hash it held then ('' for no file). Only these are written. */
  seen: Partial<Record<HarnessId, { path: string; hash: string; location?: string }>>;
  adopt?: HarnessId; overwrite?: HarnessId[]; own?: Partial<Record<HarnessId, string>> }
/**
 * A draft of the base written by one of the person's tools (INS-06): `stopped` says why there is none, `cancelled` that the
 * person stopped it. The draft: who wrote it, the base, each sorted tool's own text (a tool's file that had none is not
 * listed), and the hash of each file and of the base it was written from, so a review can tell what changed since.
 */
export interface BaseDraft { stopped?: string; cancelled?: true;
  /** Nothing ran: the files changed after the prompt was shown, and this is the prompt as it would be sent now. */
  promptNow?: string;
  draft?: { by: HarnessId; base: string; own: Partial<Record<HarnessId, string>>; read: Partial<Record<HarnessId, string>>; baseHash: string } }
/** What an apply or undo did per tool. */
export interface BaseResult { stopped?: string; /** Stopped because the base or a file changed since the review. */ changed?: boolean;
  written: BaseWritten[];
  /** Not written: its copy was edited there (for an undo: the file changed since), the write failed, or (an undo) the tool is left out of Central Knot now. */
  left: { tool: HarnessId; why: 'edited' | 'failed' | 'left-out' }[];
  /** Something after the files were written could not be finished, said with the result. */ problem?: string;
  activity?: InstructionSync;
  undo?: BaseUndo }
/** One file written: where, the text before (null: the write created it) and the hash of the text after. */
export interface BaseWritten { tool: HarnessId; path: string; location?: string; before: string | null; afterHash: string }
/**
 * What Central Knot keeps beside base.md: which tools get the base; for each, the hash of the base copy it last wrote into that
 * tool's file (a copy matching it but not the base is just older; anything else was edited there); and, for each tool taken off
 * the list whose file then held nothing but the base, the hash of the plain text left there (only that exact text moves back
 * into the block when the tool is added again).
 */
export interface BaseList {
  all?: boolean;
  last?: InstructionSync;
  /** Physical file identity when the copy was last saved. A newly bound override is a different source. */
  locations?: Partial<Record<HarnessId, string>>;
  /** A restored tool copy stays local until the next explicit update. */
  restored?: Partial<Record<HarnessId, string>>;
  tools: HarnessId[]; written: Partial<Record<HarnessId, string>>; leftPlain: Partial<Record<HarnessId, string>> }
/** The actual outcome of an instruction pass. Keep the latest with the base for checked recovery across restarts.
 * The activity feed can retain earlier outcomes, but an older id can never recover over a subsequent change. */
export interface InstructionSync {
  id: string;
  /** Compatible with the configuration observer. The origin was observed, written contains only confirmed writes. */
  kind: 'instructions';
  action: 'automatic' | 'undo' | 'shared';
  tool?: HarnessId;
  path?: string;
  sourceHash?: string;
  readers?: HarnessId[];
  written: InstructionWrite[];
  local: HarnessId[];
  recoveryId?: string;
  problem?: string;
  at: string;
  trigger: 'outside' | 'catch-up' | 'undo' | 'keep';
  before: string;
  after: string;
  origins: HarnessId[];
  recipients: HarnessId[];
  excluded: HarnessId[];
  left: BaseResult['left'];
  addition?: string;
}
/** Everything an apply changed, to put back: the base and its tools, and each file it wrote, by path. */
export interface BaseUndo { revision?: string; text: string; list: BaseList;
  /** The base's hash right after the apply: Undo runs only while it still holds that. */ baseHash: string; files: BaseWritten[] }

/** How Central Knot looks: as macOS (or the system) is set, or always light or dark. */
export type Appearance = 'system' | 'light' | 'dark';
/** Why starting at sign-in can't be changed here, or why the system has it off (see signin.ts for each one's words). */
export type SignInReason = 'testing' | 'dev' | 'appImage' | 'applications' | 'approval' | 'startupApps' | 'another';
/** The system's own place for start at sign-in, in its words: the action that opens it, and what the page says around it. */
export interface SignInPlace { open: string; unopened: string; unchanged: string }
/**
 * Whether Central Knot starts at sign-in, as the system has it. `reason`: why it can't be changed here (`available` false) or,
 * where it can, why the system has it off. `place`: where the system keeps it, wherever it can be changed here.
 */
export interface SignIn { on: boolean; available: boolean; reason?: { key: SignInReason; text: string }; place?: SignInPlace }
/**
 * Central Knot's own settings, shown on its Settings page. `pluginUpdates`: plugins are updated automatically (pluginupdates.ts).
 * `pluginText`: what marketplace plugins hold is read (plugintext.ts). `tray`: whether this run has a menu bar or system tray
 * icon, so closing the window keeps Central Knot running (main.ts makeTray).
 */
export interface AppPreferences { appearance: Appearance; signIn: SignIn; historyDays: HistoryDays; pluginUpdates: boolean; pluginText: boolean; tray?: boolean; /** A custom build's own lines about itself (bundle.ts aboutBuild); none for the standard app. */ build?: string[] }
/**
 * One failed plugin-text read (plugintext.ts): which operation failed, which repository/source and plugin(s) were affected,
 * why (when known, preserving server ambiguity without guessing), what output stream was truncated if an output cap stopped
 * the command, and when the next automatic retry is actually scheduled (`retryAt` in ms since epoch; omitted when reading is
 * off or while that source is actively being retried).
 */
export interface PluginTextFailure extends Partial<ReadIssue> {
  /** What operation failed (e.g. "Checking server capabilities", "Listing plugin files", "Reading plugin files"). */
  operation: string;
  /** Short readable repository label (e.g. "SAP/open-ux-tools" or "example.test/missing"). */
  sourceLabel: string;
  /** Repository URL as fetched. */
  source: string;
  /** Ref or commit requested (e.g. "HEAD" or pinned SHA). */
  at: string;
  /** Affected plugin name(s) from this source. */
  plugins: string[];
  /** Marketplace name(s) listing those plugin(s). */
  marketplaces: string[];
  /** Why it failed (when known), including what to check or do where applicable; preserves server ambiguity. */
  reason: string;
  /** Present only when a Git command hit an output limit: names exactly what output stream was cut and at what byte limit. */
  truncated?: { what: string; limitBytes: number };
  /** True when these plugins already have earlier text kept at this source (a daily refresh failed rather than an initial read). */
  kept?: true;
  /** When the next automatic retry is actually scheduled (epoch ms); omitted while off or while retrying. */
  retryAt?: number;
}
/**
 * How much of what the listed marketplaces' plugins hold is read (plugintext.ts): `read` of the `of` plugins that can be read have
 * text read at the pin now listed (one whose pin moved and whose new read hasn't landed is not counted); `elsewhere` of them are
 * kept in other repositories (what the first reading downloads); `reading` while a run goes on; `on`: its switch (Settings);
 * `failures`: current failed reads for listed plugins, grouped by source and cause (omitted when none failed).
 * `readingOther`: while failures are listed, another plugin without a diagnosis is also being fetched.
 */
export interface PluginTextView { read: number; of: number; elsewhere: number; reading: boolean; on: boolean; failures?: PluginTextFailure[]; readingOther?: true }
/** One line of what automatic plugin updates did: when, which plugin of which marketplace, and the words. `warn`: it needs reading (a step failed, or has a note). */
export interface PluginUpdateLine { at: number; source: string; plugin: string; text: string; reloads?: ReloadChange[]; warn?: true; /** A failed update that is tried again by itself. */ again?: true }
/**
 * Automatic plugin updates as the main process has them, for the open home. `on`: the switch in Settings; `paused`:
 * Automatic sync is off, so nothing is updated by itself whatever the switch says. `checking`: a check is under way.
 * `checked`: the last check: when, how many updates it made, how many are failing now, the
 * marketplaces it couldn't read (`offline`: every Git one, so it is tried again sooner), and why it did nothing (`stopped`;
 * `partway`: it stopped during its updates, so the rest are tried again sooner). `failed` counts the failures the note still shows.
 * The note: `updated`, what was updated since the note was last closed, oldest first, and `failed`, the updates that couldn't
 * be made (`again`: tried again by itself). `first`: no note has been closed in this home yet, so the note says once that
 * plugins update by themselves now.
 */
export interface PluginUpdatesView {
  on: boolean; paused: boolean; checking: boolean;
  checked?: { at: number; /** Manual comparisons count distinct plugins and pending new-tool placements separately. */
    trigger?: 'compare'; changedSince?: true; available?: number; waiting?: number; updated: number; failed: number; unread: string[]; offline?: true; stopped?: string; partway?: true };
  updated: PluginUpdateLine[]; failed: PluginUpdateLine[]; failedAdvice?: string[]; first: boolean;
}
/** Why this copy can't update itself (see updates.ts for each one's words). */
export type UpdateReason = 'dev' | 'untagged' | 'unsigned' | 'applications' | 'readonly' | 'linux';
/**
 * A newer release: its tag, this platform's download of it (where and how many bytes: a Mac's zip, which the updater installs;
 * Linux's AppImage, which nothing downloads yet), its page, which has the release notes, and `otherApp` when it belongs to
 * another app than this build (derived when found: this copy never installs it, only opens its page).
 */
export interface UpdateRelease { tag: string; download: string; size: number; page: string; otherApp?: string }
/**
 * Updates as the main process has them. `shown`: false where there are no releases (not macOS or Linux), and nothing is said anywhere.
 * `tag`: the release tag this build was made from; `reason`: why it can't update itself. `checked`: the last check, and why
 * it failed. `available`: a newer release; `step` and `progress` (0 to 1): an update under way; `failed`: why the last update
 * stopped (the installed app unchanged). `updated`: this launch is the first after an update to that release.
 */
export interface UpdateView {
  shown: boolean; version: string; tag?: string; reason?: { key: UpdateReason; text: string };
  checking: boolean; checked?: { at: number; failed?: string };
  available?: UpdateRelease; step?: 'downloading' | 'installing' | 'ready'; progress?: number; failed?: string;
  updated?: { tag: string; page: string };
}
/** How many days History keeps changes and deleted items (Settings); the choices are in model.ts. */
export type HistoryDays = 7 | 30 | 90;
/**
 * What a shorter History window did to the History already recorded. The window is saved in every case. `done`: removed from
 * the open home at once. `later`: this build doesn't sync the open home now (share.ts syncsHere: preview only, held, or waiting
 * for Resume, say), and its next History write there applies the window. `no-home`: no home is open. `failed`: tried and couldn't
 * (the log says why).
 */
export type HistoryPrune = 'done' | 'later' | 'no-home' | 'failed';
/** History as main reads it: the events the window covers, and the window, read together so they always agree. */
export interface HistoryList { events: HistoryEvent[]; days: HistoryDays }
/** A saved History window: the settings as saved, and `pruned` when it was shorter; none when nothing was shorter or a newer request overtook it. */
export interface HistoryWindowSaved { settings: AppPreferences; pruned?: HistoryPrune }
/** What Open log folder did: selected the log in the file manager, or only opened its folder (and whether anything is logged yet). */
export interface LogFolderOpened { selected: boolean; logged: boolean }
/** The log's last lines as Show log reads them (main.ts readLog): oldest first, none before anything was logged; `earlier`: how many lines come before them; `analysis`: root-cause groups and recovery evidence over the full file (logview.ts analyzeLog). */
export interface LogTail { lines: string[]; earlier: number; analysis: LogAnalysis }


// ---------- Sources ----------

/**
 * What a name at a source is to the library now, as the Sources page says it: the source's table's own answer for it (library.ts
 * SourceAnswer, from sourceAnswers: `nothing` for one in Central Knot from this source as the source has it), or an item there
 * not brought in, with why: `unreadable`, one that can't be read, which holds back its kind's drops, or `leftOut`, one read and
 * not brought in by a rule (atlink.ts ItemThere `leftOut`), which holds back none.
 */
export type SourceNameState = SourceAnswer | 'unreadable' | 'leftOut';
/** One item at a source's read, or one item linked to the source that the read doesn't hold (sources.ts namesOf). */
export interface SourceName {
  /** Its kind; its name (a skill's as its SKILL.md gives it, absent when that can't be read; an agent's its file's base name); and its key in its kind. */
  kind: ItemKind; name?: string; key: string;
  /**
   * Where it is at the read (atlink.ts ItemThere): its folder from the repository's root ('' for the root: a skill's own
   * folder, or the folder that holds an agent's files), that folder's own name (the repository's, for the root), and its files
   * by path inside the folder (every file of a skill; an agent's files). Absent for an item linked to the source that the read doesn't hold.
   */
  there?: { folder: string; folderName: string; files: string[] };
  state: SourceNameState;
  /** `unreadable` and `leftOut`: why. `another`: the other source's link. */
  why?: string;
  /** An item in Central Knot (not deleted): whether it is On. */
  on?: boolean;
  /** In a Look preview (sources.ts previewSource), whether the staged copy has a safely readable file or entry before Add. */
  preview?: true;
}
/**
 * What a link holds, read from its files (atlink.ts holdsAt): items of a kind a source brings (`items`), a plugin's own folder,
 * read for its skills, agents and MCP servers (`plugin`), a marketplace or a plugin its repository's marketplace lists (`listed`),
 * neither read (each goes on the Plugins page), none (`empty`), or no folder there (`missing`).
 */
export type SourceHolds = 'items' | 'plugin' | 'listed' | 'marketplace' | 'empty' | 'missing';
/** What of a plugin's own folder doesn't come with its items (atlink.ts holdsAt): how many commands and LSP servers, and whether it has hooks and a bin folder. */
export interface NotComing { commands: number; hooks: boolean; lspServers: number; bin: boolean }
/** One read of a link, as a preview and a source's row show it. */
export interface SourceFound {
  link: string;
  /** What it resolves to: the address git fetches, the branch or tag, and the folder ('' for the repository's root). */
  repository: string; ref: string; folder: string;
  /** The commit read and its time. */
  commit?: string; commitAt?: string;
  holds: SourceHolds;
  names: SourceName[];
  /**
   * Why the read can't be read (no folder there, a marketplace or a plugin one lists, nothing of any kind there), in words; absent
   * when it can. An item there that can't be read says why on its own line (SourceName `why`).
   */
  unread?: string;
  /** A plugin's own folder (`holds: 'plugin'`): what of it doesn't come, worked out at each read. */
  notComing?: NotComing;
}
/**
 * A source as the Sources page shows it: its last read (sourcestore.ts: a cache; none kept here reads as nothing at the link's
 * folder), when it was read, and why the last Check now couldn't fetch it (`problem`).
 */
export interface SourceView extends SourceFound {
  id: string; addedAt: string; readAt?: string; problem?: string;
  issues?: Partial<Record<'problem' | 'unread', ReadIssue>>;
}
/** Local presentation of one current read problem. The reader keeps its full diagnosis either way. */
export interface ReadIssue { issueId: string; dismissed?: true }
/** The Sources page: each source, and the kinds a source brings in this version (sources.ts's table, in its order), which its sentences about every source name. */
export interface SourcesView { sources: SourceView[]; kinds: ItemKind[]; access: WriteAccess; problem?: string }
/**
 * A link read before anything is kept: what Add would do (`token` names it for Add), or why it can't be added; for a marketplace
 * the Plugins page can add (sources.ts handOff), what the hand-off button (words.ts toPluginsLabel) gives it (`toPlugins`: the
 * address it adds, the catalog's name and how many plugins it lists), Add itself still refused.
 */
export type SourcePreview = (SourceFound & { token: string; refused?: string; toPlugins?: ToPlugins }) | { refused: string; link: string; retryable?: true };
/** A marketplace handed from Sources to the Plugins page (SourcePreview `toPlugins`). */
export interface ToPlugins { address: string; name: string; plugins: number }
/** A click on one name's line at a source (sources.ts rowClick): Add on one held deleted, Replace, Merge or Keep mine on one whose version waits. */
export type SourceRowClick = 'bringBack' | 'replace' | 'merge' | 'keep';
/** One file of a skill on Compare (SourceCompare), read as the diff reads, yours to the source's: `added` only at the source, `removed` only in yours. */
export interface CompareFile { name: string; state: 'added' | 'removed' | 'changed' | 'same' }
/**
 * Compare on a line whose version waits (sources.ts compareItem): `files`, a skill's every file of either version, SKILL.md
 * first (none for an agent or a server, whose one text is shown); `file`, the one shown; then yours and the source's text in one
 * form (`mine`, `theirs`; a file one of them lacks is empty there), or why no line view is shown (`note`: a side not text or
 * over 1 MB, too long to compare here, or a change no line shows). Or why nothing can be compared (`unavailable`).
 */
export type SourceCompare = ({ files: CompareFile[]; file: string } & ({ mine: string; theirs: string } | { note: string })) | { unavailable: string };
/**
 * One item a source's click did something to: its pass's answer (PassResult sourced), its kind, and the tools it was written to
 * and taken out of (`written`, `removed`), from that pass's results for it.
 */
export type SourcedItem = NonNullable<PassResult['sourced']>[number] & { kind: ItemKind; written: HarnessId[]; removed: HarnessId[] };
/**
 * What a source's click did: each kind's pass's answers (SourcedItem, but a `wait` the source's row no longer says once the
 * passes are done: sources.ts answer), and their results; why it stopped; the kinds the source wasn't read whole for, in the
 * table's order (`notWhole`: the source turned nothing of those kinds off, though a pass may have, for a copy deleted by hand;
 * the source's row says why), absent when every kind was read whole; `undoToken`, an opaque one-shot receipt returned by `sources:remove` on success; and the page's view after.
 */
export interface SourceResult {
  stopped?: string; sourced?: SourcedItem[]; results?: DestinationResult[]; reloads: ReloadChange[]; notWhole?: ItemKind[]; undoToken?: string; view: SourcesView | null;
}

// ---------- Git repo ----------

/** What one item of the Managed set is, in the repo's layout. */
export type RepoKind = 'skill' | 'mcp' | 'agent' | 'base';

/** One item that differs between the Managed set here and the repo. */
export interface RepoChange {
  /** History's key for the item (a skill's key, `mcp:<name>`, `agent:<key>`), or `instructions:base`. */
  key: string;
  kind: RepoKind;
  name: string;
  /** What happened to it on the side it comes from. */
  change: 'added' | 'changed' | 'removed';
  /** Incoming: it changed here too since the last pull (or was removed here, or is no longer Managed), or the repo adds one by the name of an item here that isn't Managed. The repo's version wins on Pull; History keeps yours. */
  alsoHere?: 'changed' | 'removed' | 'unmanaged';
  /** Incoming, an MCP server's or agent's deletion: 'waits' while Automatic sync is off (Pull can't spread it); 'ready' once sync is on after a Pull left it waiting. */
  sync?: 'waits' | 'ready';
  /** Incoming: what Pull does with it now: brings it in, tries it again (the last Pull left it), leaves it until Automatic sync is on, or can't take it. */
  pull?: 'moves' | 'again' | 'waits' | 'stuck';
  /** Outgoing: removed in the repo but changed here, so your change stays and goes back with the next Push. */
  keptHere?: boolean;
  /** Why it can't be brought across, if it can't. */
  held?: string;
  /** Held only because the last Pull couldn't finish it: the next Pull tries again. */
  retry?: boolean;
}

export interface RepoCommit { id: string; subject: string; at: string }

export type RepoView =
  | { connected: false; access: WriteAccess }
  | {
    connected: true;
    access: WriteAccess;
    url: string;
    branch: string;
    /** This computer's validated local clone folder. */
    localPath: string;
    /** The commit last pulled or pushed here, and the repo's latest commit as last checked. */
    base?: RepoCommit;
    latest?: RepoCommit;
    pulledAt?: string;
    pushedAt?: string;
    checkedAt?: string;
    /** Why the last check could not reach the repo (`problem`), or why Pull and Push are held (`held`). */
    problem?: string;
    /** Local Git could not read or compare the clone (e.g. blocked Xcode shim), so commit and change state are unknown. */
    comparisonUnavailable?: true;
    held?: string;
    incoming: RepoChange[];
    outgoing: RepoChange[];
    /** Why Push can't run now. */
    pushBlocked?: string;
    /** The repo no longer has this branch: Push puts it back. */
    branchGone?: boolean;
  };
/** The page of a connected repo. */
export type ConnectedRepoView = Extract<RepoView, { connected: true }>;

export interface RepoResult { view: RepoView; stopped?: string; /** Connect: the field the refusal concerns. */ field?: 'url' | 'branch'; results: DestinationResult[]; /** Push: the commit made. */ pushed?: RepoCommit; /** Pull: how many items came in. */ pulled?: number }
// ---------- Profiles ----------

/**
 * A named set of items to have on (profileplan.ts): library items as `skill:<key>`, `agent:<key>` and `mcp:<key>`, and, when
 * `switchesPluginItems` is true, plugins' items as `plugin:<kind>:<key>` (profileplan.ts pluginItemId). Switching to it turns
 * those library items On and every other Off; when `switchesPluginItems` is true it also turns each plugin's item on or off in
 * each tool that can switch that one item, and when false it leaves every plugin copy as it stands except clearing a Copilot CLI
 * off-switch blocking a server of yours that it names. Which profile is in use is worked out. `tools` (the tools it applies
 * to: its items are kept out of every other) and `out` (per library item id, the tools it keeps that item out of besides)
 * are stored only in a format 4 file; a profile with neither leaves each item's keep-outs as the Library has them
 * (profileplan.ts effectiveOut, the one rule).
 */
export interface Profile { id: string; name: string; items: string[]; switchesPluginItems: boolean; tools?: HarnessId[]; out?: Record<string, HarnessId[]> }

export interface ProfilesView {
  profiles: Profile[];
  /**
   * The plugins the home records (pluginrecord.ts PluginEntry): an item linked to one is outside the profiles' own items
   * (profileplan.ts liveItems), and is that plugin's item (profileplan.ts pluginLive), the library's where placed alone in a tool
   * that takes plugins (`alone`: library.ts A PLUGIN, PLACED ALONE), which the Library's rows read too (pluginrows.ts).
   */
  plugins?: { id: string; plugin: string; marketName: string; on: boolean; alone?: Partial<Record<HarnessId, string[]>> }[];
  /** Why profiles can't be read or saved here, if they can't. */
  problem?: string;
  /**
   * The profile last switched to, by id, worked out from History each time main.ts reads profiles (profileplan.ts lastSwitched,
   * through profiles.ts profilesWithLast; never stored), so every view of them main.ts gives has looked for it: while no profile
   * is in use, it is named `<Profile> · changed` (profileplan.ts profileNow). Unset where none was switched to within History's
   * days, or it is gone.
   */
  last?: string;
  /**
   * The profile that was the one in use by match before what is on stopped matching it, by id (profileplan.ts inferredNow,
   * preferred over `last` by profileplan.ts profileNow while Apply or recovery can act on it): kept in memory by main.ts
   * followProfiles from one view of the open home to the next, given with every view of it, and never stored; named
   * `<Profile> · changed` like `last`. Unset for a home just opened until a view finds one.
   */
  inferred?: string;
}

/**
 * A profile to add (no `id`) or change: only the fields given change, so a rename and a tick never undo each other. `restore`
 * makes a deleted profile again with its own `id` (Undo of Delete). `switchesPluginItems` defaults to true on a new profile,
 * stays as stored on edits, and once true stays true.
 */
export interface ProfileEdit { id?: string; name?: string; items?: string[]; switchesPluginItems?: boolean; tools?: HarnessId[]; out?: Record<string, HarnessId[]>; restore?: boolean }

/** A library item a profile switch named, as History keeps it: its id (profileplan.ts itemId) and its name then. */
export interface SwitchedItem { id: string; name: string }
/** A library item whose keep-outs a profile switch changed, as History keeps it: its keep-outs before and after. */
export interface ExceptSwitched extends SwitchedItem { wasExcept: HarnessId[]; nowExcept: HarnessId[] }

/**
 * One copy of a plugin's item a profile switch turned, as History keeps it: the item's id (profileplan.ts pluginItemId) and its
 * name then, the tool, and what the switch turned it to (`on`); it was the other before. A copy placed in Pi, OpenCode and Antigravity is its
 * library item turned once, kept as one of these for each tool it is in.
 */
export interface PluginSwitched { id: string; name: string; tool: HarnessId; on: boolean; /** Came on in Claude Code only with its whole plugin, the profile leaving it out (profileplan.ts comesWith): History's count leaves it out (entryTurns), the switch's result counts it among those turned on (entryCounted). */ along?: true }

/**
 * What a switch did: the profile's name, the items it turned On and Off and those not as it asked once its passes ran (`left`:
 * one turned Off again because a copy was deleted by hand; History says so), by name, a plugin's item once however many tools it
 * was turned in; and what could not be done in a tool (`results`: a plugin item's copy held or failed there too). `event`: its
 * History entry; none when nothing changed.
 */
export interface ProfileSwitchResult { stopped?: string; name?: string; on: string[]; off: string[]; /** The items it left On whose tools alone it changed, with their keep-outs before and after (HistoryEvent profile `except`); absent when none. */ retooled?: ExceptSwitched[]; left: string[]; results: DestinationResult[]; event?: string; /** The settled profile entry written to History, so the header asks profileplan.ts undoOffered without rereading History. */ profile?: HistoryEvent['profile']; view?: HomeView; /** As its History entry's (HistoryEvent settingsChanged). */ settingsChanged?: string[]; /** Confirmed changes for reload advice (reload.ts). */ reloads: ReloadChange[] }
