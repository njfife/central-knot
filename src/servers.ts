// MCP servers on Central Knot's library: the adapter for one kind. Read library.ts first (the model, and the one rule for an
// item in the library), then librarypass.ts (the pass, the same for every kind, and `Kind`, the contract a kind implements).
// This module is the servers' Kind (serverKind) and nothing the pass does itself:
// - a copy is one entry in a tool's settings file (mcp.ts mcpFile), which holds other things too: read, written and removed
//   through mcp.ts, which keeps every other byte of the file. A version is the entry's shared part (mcp.ts NeutralServer,
//   hashed by serverHash); everything else is that tool's own: its name there, its place (OpenCode's), its own fields and,
//   in Codex, the comment lines of its table. That is kept per tool as its own part (mcp.ts OwnPart, serverstore.ts keepOwn) and put
//   back with the entry, so Off then On gives each tool back its entry. An entry has no time of its own (library.ts: of two
//   edits the first tool wins).
// - what is never taken in (readDisk, Disk.unseen with its reason): a server that belongs to an app (mcp.ts hostBound), an
//   entry in a form Central Knot doesn't edit, and two names in one file that differ only by case (a plugin's part from before
//   the library waits unseen too, as every kind's does: partsmigrate.ts). A settings file that can't be read or parsed makes the whole tool
//   unseen; a missing one is away (folderSeen), so its entries are written back once it can be, never read as deletions.
// - why a tool can't be given a server (Disk.held): it can't hold its transport (mcp.ts cannotHold), or it has the server
//   through a plugin and no entry of its own.
// - Claude Code's file is written by the same passes as every tool's, holding Claude Code's own lock (mcp.ts editEntry): a
//   running Claude Code saves it under that lock and keeps what another write put there.
// - Merge of a source's version (merge.ts mergeServer); what at a link is a server is atlink.ts serversAt.
// - a tool's own switch for a server (mcpswitch.ts) is read at each look for its mark (`switchedOff`) and never written by a
//   pass. Where it lives inside the entry (Codex, Pi, OpenCode, Antigravity) it is that tool's own field, so it comes back with the entry.
//   One write follows a pass: a Claude Code deny an earlier build's profiles migration kept is cleared once the server is wanted
//   there (releaseKeptDenies).
// Around the pass: applyServers and restoreServer run it (the page's clicks);
// serversView is the Library's reading of MCP servers (types.ts LibraryView), with each row's source (sources.ts sourceFacts);
// serversForRepo is what the Git repo's Push sends; serverVersion and serverEntry are what a server's row reads on a click (Read
// in its versions; its file panel: each tool's entry as written; its definition is serverstore.ts storedEntry). Elsewhere: the
// formats, mcp.ts; where things are kept and the migration from the earlier record, serverstore.ts and servermigrate.ts; the
// row and its words, libraryrow.ts with librarypages.ts; History's sentences and actions, historyactions.ts.
import { randomUUID } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { sep } from 'node:path';
import { appendHistory, readHistory, replaceHistory } from './history.ts';
import { isClearedSwitch, libraryAction, libraryKey } from './historyactions.ts';
import { listed, noteAgainst, pendingEdits, plan, wantedIn } from './library.ts';
import type { LibraryItem, Version, VersionChange } from './library.ts';
import { agreedFoundHash, copiesOf, foundFacts, lookFor, problemPathsOf, restore, runPass, sharedFileAt, unreadIn, unreadPathsOf, unreadReasons } from './librarypass.ts';
import type { Disk, Kind, KindLibrary, Look, PassOptions, Wanted } from './librarypass.ts';
import { libraryWords } from './libraryrow.ts';
import { mergeServer } from './merge.ts';
import { cannotHold, editEntry, entryText, fromJson, isRemoteEntry, launchProblem, mcpFile, ownPartOf, readTool, recoverSettings, SERVER_PARTS, serverHash, type McpEntry, type NeutralServer } from './mcp.ts';
import { copilotDisabledServers, mcpDisabled, mcpSwitchPath, readMcpSwitches, withMcpSwitch } from './mcpswitch.ts';
import { readPluginItems } from './pluginitems.ts';
import { partsHolding, pluginHolds, type ThroughWhichPlugin } from './plugins.ts';
import { copilotServerName } from './profileplan.ts';
import { mcpTools } from './presence.ts';
import { destinationReloads } from './reload.ts';
import { keepDenies, keepOwn, keptDenies, keptOwn, openLibrary, readVersion, recordedServers, saveLibrary, storeVersion } from './serverstore.ts';
import { errorCode, itemKey, landingOf, libraryGate, plainError, sha256, syncGate, writeAccess, writeFileChecked, type ShareContext } from './share.ts';
import type { SwitchFile } from './skillswitch.ts';
import { sourceFacts } from './sources.ts';
import type { Change, DestinationResult, HarnessId, HistoryEvent, InstalledPlugin, LibraryFacts, LibraryView, PassResult, SyncNotice, ToolCopy } from './types.ts';
import { andList, notManagedHere, throughPlugin, toolName } from './words.ts';
import { record, withoutBom } from './values.ts';

/** A server in one line, as its row and the copy question say it: "Command · npx -y docs", or "HTTP · https://…". */
export const summary = (server: NeutralServer) =>
  (server.transport === 'stdio' ? `Command · ${[server.command, ...(server.args ?? [])].filter(Boolean).join(' ')}` : `${server.transport.toUpperCase()} · ${server.url ?? ''}`);

// ---------- What the tools hold ----------

/** What the managed tools hold of MCP servers now (librarypass.ts Disk), and what the page and the held reasons read besides. */
interface ServerDisk extends Disk<McpEntry> {
  /** Each content's shape, by its hash: every version in the library and every entry a tool has (whether a tool can hold it). */
  shapes: Map<string, NeutralServer>;
  /** The names of servers seen only in a form never taken in (Disk.unseen says why), by key: each a row. */
  unseenNames: Map<string, string>;
  /** By key, each tool whose settings hold such a name: the file panel reads the entry there (LibraryFacts namedIn). */
  namedIn: Map<string, Set<HarnessId>>;
  /** By key, each tool whose settings hold an enabled incomplete entry not taken in (LibraryFacts incomplete). */
  incomplete: Map<string, Set<HarnessId>>;
  /** By key, every exact direct server name present in Copilot CLI’s mcp-config.json (including invalid and case-duplicate entries). */
  copilotDirectNames: Map<string, Set<string>>;
  /** The plugin a tool has a server through, if it has one (librarypass.ts Disk.viaPlugin; only the same server: serversThroughPlugins). */
  viaPlugin: ThroughWhichPlugin;
  /** Each tool's own switch file for servers, read once (mcpswitch.ts). */
  switches: Map<HarnessId, SwitchFile>;
  switchedOff: Map<string, HarnessId[]>;
  /** For an item linked to a plugin, in a tool that takes the plugin: plugins.ts pluginHolds, asked before every other reason. */
  linked: Awaited<ReturnType<typeof pluginHolds>>;
}
type ServerLook = Look<NeutralServer, McpEntry, ServerDisk>;

/** Reads each managed tool's settings file; `library`: the pass's record, which says what a plugin's server is linked to. */
async function readDisk(context: ShareContext, managed: HarnessId[], library: KindLibrary): Promise<ServerDisk> {
  const disk: ServerDisk = {
    byKey: new Map(), unseen: new Map(), locked: new Map(), problems: [], problemPaths: new Map(), unreadPaths: new Map(), shapes: new Map(), unseenNames: new Map(), namedIn: new Map(), incomplete: new Map(), copilotDirectNames: new Map(), switchedOff: new Map(),
    viaPlugin: await serversThroughPlugins(context, managed, library.items), switches: await readMcpSwitches(context, managed), linked: await pluginHolds(context, managed, 'mcp'),
    held: (item, tool) => {
      const linked = disk.linked(item, tool);
      if (linked) return linked;
      // A plugin installed there that brings the server is a way it has it: Central Knot's entry goes (library.ts THE RULE).
      const given = disk.viaPlugin(item, tool);
      if (given) return { why: throughPlugin(tool, given, 'MCP server'), anotherWay: true };
      const why = cannotTake(disk, item, tool);
      // If a pre-existing broken entry was already applied in this tool and removed from disk by hand, let copyRead see its absence instead of wedging it as held.
      if (why && item.applied?.[tool] !== undefined && !disk.byKey.get(item.key)?.[tool]) {
        const shape = item.hash ? disk.shapes.get(item.hash) : undefined;
        if (shape && launchProblem(shape)) return undefined;
      }
      return why ? { why } : undefined;
    },
    // A tool that can't hold the current version (an SSE server, in Codex), or gets a plugin's server only with the plugin, keeps the entry it has.
    // Exception: if the recorded current version itself has a launchProblem and the user manually repaired the copy on disk into a valid entry, let copyRead take the repair in.
    refuses: (item, tool) => {
      const linked = disk.linked(item, tool);
      if (linked && !linked.anotherWay) return linked.why;
      const here = disk.byKey.get(item.key)?.[tool], current = item.hash ? disk.shapes.get(item.hash) : undefined;
      if (here && current && launchProblem(current) && here.hash !== item.hash && !cannotHold(tool, here.server)) return undefined;
      return cannotTake(disk, item, tool);
    },
  };
  for (const tool of managed) {
    const read = await readTool(context, tool), file = mcpFile(context, tool);
    if (read.problem) { disk.unseen.set(`${tool}:*`, read.problem); disk.unreadPaths!.set(tool, file); disk.problems.push(read.problem); disk.problemPaths!.set(read.problem, file); continue; }
    if (tool === 'copilot-cli') {
      for (const name of [...read.entries.map(e => e.name), ...(read.invalid ?? [])]) {
        const key = itemKey(name);
        disk.copilotDirectNames.set(key, (disk.copilotDirectNames.get(key) ?? new Set<string>()).add(name));
      }
    }
    const notTaken = (name: string, why: string, incomplete = false) => {
      const key = itemKey(name);
      disk.unseen.set(`${tool}:${key}`, why); disk.unseenNames.set(key, name);
      disk.namedIn.set(key, (disk.namedIn.get(key) ?? new Set<HarnessId>()).add(tool));
      if (incomplete) {
        const swFile = disk.switches.get(tool);
        const offHere = !!swFile && !swFile.problem && mcpDisabled(tool, swFile.text, name);
        if (!offHere) disk.incomplete.set(key, (disk.incomplete.get(key) ?? new Set<HarnessId>()).add(tool));
      }
    };
    for (const name of read.invalid ?? []) {
      notTaken(name, `${toolName(tool)}’s entry for it is not written in a form Central Knot edits, so it is left alone.`, read.malformed?.has(name));
      const msg = `${file}: “${name}” is not written as a server entry Central Knot can edit, so it is left alone.`;
      disk.problems.push(msg); disk.problemPaths!.set(msg, file);
    }
    const twice = `Two servers whose names differ only by case are in ${toolName(tool)}’s settings. Rename one so Central Knot can tell them apart.`;
    const seen = new Map<string, McpEntry>();
    for (const entry of read.entries) {
      const key = itemKey(entry.name);
      const item = library.items[key];
      const recordedSame = !!item && !item.deleted && (item.hash === entry.hash || item.applied[tool] === entry.hash);
      const problem = launchProblem(entry.server);
      const why = entry.rawProblem
        ?? (!recordedSame ? (entry.hostBound ?? problem) : undefined)
        ?? (seen.has(key) || disk.unseen.has(`${tool}:${key}`) ? twice : undefined);
      if (why) {
        // Only genuinely malformed or unlaunchable entries block local-spawning checks and advise editing settings;
        // valid host-owned .app servers (e.g., Xcode mcpbridge, ChatGPT node_repl) stay untouched without blocking Check.
        notTaken(entry.name, why, !!entry.rawProblem || (!entry.hostBound && !!problem));
      } else seen.set(key, entry);
    }
    // A name seen twice is unseen for both entries.
    for (const [key, entry] of seen) if (!disk.unseen.has(`${tool}:${key}`)) disk.byKey.set(key, { ...disk.byKey.get(key), [tool]: entry });
  }
  for (const item of Object.values(await recordedServers(context.home))) for (const { hash } of item.versions) {
    const version = await readVersion(context, item.key, hash);
    if (version) disk.shapes.set(hash, version);
  }
  for (const slot of disk.byKey.values()) for (const entry of Object.values(slot)) disk.shapes.set(entry.hash, entry.server);
  // Each entry its tool's own switch turns off there, read for its mark and for the rule (librarypass.ts Disk.switchedOff).
  for (const [key, slot] of disk.byKey) {
    const off = Object.values(slot).filter(entry => { const file = disk.switches.get(entry.tool); return !!file && !file.problem && mcpDisabled(entry.tool, file.text, entry.name); });
    if (off.length) disk.switchedOff.set(key, off.map(entry => entry.tool));
  }
  return disk;
}

/**
 * Why a tool can't be given the server (mcp.ts cannotHold: SSE in Codex, Pi, OpenCode and Antigravity, no command, no URL), as this pass's
 * clicks left it: its current version (Make current may have just changed it), or a found server's copy.
 */
const cannotTake = (disk: ServerDisk, item: Wanted, tool: HarnessId) => {
  const hash = item.hash ?? Object.values(disk.byKey.get(item.key) ?? {}).find(Boolean)?.hash, shape = hash && disk.shapes.get(hash);
  return shape ? cannotHold(tool, shape) : undefined;
};

/**
 * The plugin a tool has a server through, if it has one (plugins.ts partsHolding): such a tool gets no entry of its own beside
 * the plugin's. A plugin's server is the same server when its shared part is the item's current version.
 */
const serversThroughPlugins = (context: ShareContext, tools: HarnessId[], items: Record<string, LibraryItem>): Promise<ThroughWhichPlugin> =>
  partsHolding(context, tools, 'mcp', items, (key, part) => {
    const fields = part.text === undefined ? undefined : record(JSON.parse(part.text));
    const parsed = fields && fromJson(part.name ?? key, 'claude-cli', '', fields);
    return parsed && !parsed.rawProblem ? parsed.hash : undefined;
  });

// ---------- The servers' Kind ----------

/** MCP servers as a kind of item (librarypass.ts Kind): one entry per server in each tool's settings file. */
export const serverKind: Kind<NeutralServer, McpEntry, ServerDisk> = {
  kind: 'mcp',
  // The item and its copy as the page names them (libraryrow.ts libraryWords); a tool's file of them only the pass says.
  words: { item: libraryWords.mcp.item, copy: libraryWords.mcp.copy, folder: () => 'settings file' },
  // History's MCP entries were keyed `mcp:<name>` before the library, and still are (by the server's key now).
  historyPrefix: 'mcp:',
  harnesses: tools => tools.filter(tool => mcpTools.includes(tool)),
  folder: mcpFile,
  folderSeen: (context, tool) => sharedFileAt(mcpFile(context, tool)),
  open: openLibrary,
  save: saveLibrary,
  store: (context, item, _hash, server) => storeVersion(context, item.key, server),
  readVersion,
  hashOf: serverHash,
  recover: recoverSettings,
  read: readDisk,
  contentOf: entry => entry.server,
  ownOf: ownPartOf,
  keepOwn,
  write: writeServer,
  refusesToLoad: async (_context, _item, tool, server) => cannotHold(tool, server),
  remove: async (context, _item, here) => {
    context.fault?.('before-remove');
    const stopped = await editEntry(context, here.tool, here.name, here.hash, undefined, here.extras, here.place, here.urlKey);
    return !stopped ? 'removed' : stopped.locked ? { held: stopped.stopped } : stopped.changed ? 'changed' : 'failed';
  },
  historyAction: libraryAction,
  merge: mergeServer,
};

/**
 * Writes a version into one tool's settings file: over its entry (only while that holds what was read), the tool's own
 * fields as they are there now; else as the entry the tool last had (its kept own part: its name, place and own fields), or
 * a new one under the item's name. What it wrote is kept as that tool's own part by the next pass that reads it, before any
 * removal there (librarypass.ts syncItem keepOwn).
 */
async function writeServer(context: ShareContext, item: LibraryItem, tool: HarnessId, here: McpEntry | undefined, server: NeutralServer) {
  context.fault?.('before-rename');
  const kept = here ? undefined : await keptOwn(context, item, tool);
  let writtenOwn: string | undefined;
  const stopped = await editEntry(context, tool, here?.name ?? kept?.name ?? item.name, here?.hash, server, kept?.extras, kept?.place, kept?.urlKey,
    emitted => { writtenOwn = sha256(ownPartOf(emitted)); });
  if (stopped) return { stopped: stopped.stopped };
  return writtenOwn ? { writtenOwn } : undefined;
}

// ---------- The pass, for servers ----------

/** What Pull brings for one server (gitrepo.ts): its name and shared part, or its removal. */
export type PulledServer = { name: string; server: NeutralServer } | { removed: true };
type ServerPassOptions = Omit<PassOptions<NeutralServer>, 'pulled'> & { pulled?: Map<string, PulledServer> };

/** One pass over the servers (librarypass.ts runPass): the page's clicks in `changes`, then every server brought into line. */
export async function applyServers(context: ShareContext, tools: HarnessId[], changes: Change[], options: ServerPassOptions = {}): Promise<PassResult> {
  const pulled = options.pulled && new Map([...options.pulled].map(([key, brought]) =>
    [key, 'removed' in brought ? brought : { name: brought.name, content: brought.server }] as const));
  return releaseKeptDenies(context, tools, await runPass(serverKind, context, tools, changes, { ...options, pulled }), options.writeIn);
}

/**
 * After a pass that ran (`done`): drains the list of Claude Code denies an earlier build's profiles migration kept while a
 * server's entry waited to leave Claude Code (serverstore.ts keptDenies; nothing adds to it now: the migration releases Claude
 * Code's deny at once, as every tool's). Each is cleared once its server is wanted in Claude Code, so it is never left switched
 * off there once it is On. A settings file that can't be read or changed meanwhile keeps the deny for the next pass, as does a
 * pass held to another tool (`writeIn`: a tool's line's switch and its Undo), which writes nothing in Claude Code.
 */
async function releaseKeptDenies(context: ShareContext, tools: HarnessId[], done: PassResult, writeIn?: HarnessId): Promise<PassResult> {
  const kept = done.stopped || !tools.includes('claude-cli') || (writeIn && writeIn !== 'claude-cli') ? [] : await keptDenies(context.home);
  if (!kept.length) return done;
  const { library } = await openLibrary(context);
  const wanted = kept.filter(name => { const item = library.items[itemKey(name)]; return !!item && wantedIn(item, 'claude-cli'); });
  if (!wanted.length) return done;
  // Claude Code's settings are written after the pass: its read no longer stands (librarypass.ts KeptReads).
  context.kept?.delete('mcp'); delete done.untouched;
  const file = mcpSwitchPath(context, 'claude-cli');
  try {
    const text = await readFile(file, 'utf8').catch(error => { if (errorCode(error) === 'ENOENT') return ''; throw error; });
    const cleared = wanted.reduce((now, name) => withMcpSwitch('claude-cli', now, name, false), text);
    if (cleared !== text) await writeFileChecked(file, cleared, text);
    await keepDenies(context.home, kept.filter(name => !wanted.includes(name)));
  } catch { /* the next pass tries again */ }
  return done;
}

const stopPass = (stopped: string): PassResult => ({ stopped, results: [], writes: 0, reloads: [] });
const utf8Strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Validates raw Copilot CLI settings.json text: non-blank JSON object whose `disabledMcpServers`, if present, is a list. */
function copilotRuleList(text: string): string[] | undefined {
  if (!withoutBom(text).trim()) return undefined;
  try { return copilotDisabledServers(text); } catch { return undefined; }
}

/** Resolves Copilot CLI's settings.json destination and enforces the custom-home write boundary (same-home symlinks stay allowed). */
async function copilotSettingsTarget(context: ShareContext, path: string): Promise<{ target: string } | { stopped: string }> {
  let target: string;
  try { target = await realpath(path); } catch (error) {
    return { stopped: errorCode(error) === 'ENOENT' ? 'Copilot CLI’s settings.json is missing, so nothing was changed.' : `Copilot CLI’s settings.json couldn’t be read: ${plainError(error)}` };
  }
  if (context.mode !== 'actual') {
    const roots = (await Promise.all([landingOf(context.home), ...(context.overrides?.['copilot-cli'] ? [landingOf(context.overrides['copilot-cli'])] : [])])).filter((root): root is string => !!root);
    const folded = process.platform === 'linux' ? target : target.toLowerCase();
    if (!roots.length || !roots.some(root => folded === root || folded.startsWith(root.endsWith(sep) ? root : root + sep))) {
      return { stopped: 'Copilot CLI’s settings.json points outside this home, so it was left as it is.' };
    }
  }
  return { target };
}

/** Reads raw bytes strictly as UTF-8 and validates Copilot CLI's settings.json (missing, invalid UTF-8, blank, invalid, or wrong-shaped files refuse). */
async function readCopilotSettings(path: string): Promise<{ bytes: Buffer; text: string; disabled: string[] } | { stopped: string }> {
  const raw = await readFile(path).catch(error => error as NodeJS.ErrnoException);
  if (!(raw instanceof Uint8Array)) return { stopped: errorCode(raw) === 'ENOENT' ? 'Copilot CLI’s settings.json is missing, so nothing was changed.' : `Copilot CLI’s settings.json couldn’t be read: ${plainError(raw)}` };
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  let text: string;
  try { text = utf8Strict.decode(bytes); } catch { return { stopped: 'Copilot CLI’s settings.json isn’t valid UTF-8, so it was left as it is.' }; }
  const disabled = copilotRuleList(text);
  return disabled ? { bytes, text, disabled } : { stopped: 'Copilot CLI’s settings.json isn’t a valid settings object with a disabledMcpServers list, so it was left as it is.' };
}

/** Finds the sole standalone Copilot CLI server entry matching `norm` (and optional exact `expectedName`). */
async function copilotStandaloneEntry(context: ShareContext, norm: string, label: string, expectedName?: string): Promise<{ entry: McpEntry } | { stopped: string }> {
  const read = await readTool(context, 'copilot-cli');
  if (read.problem) return { stopped: read.problem };
  const matches = read.entries.filter(entry => itemKey(entry.name) === norm);
  const entry = matches.length === 1 && !(read.invalid ?? []).some(name => itemKey(name) === norm) ? matches[0] : undefined;
  if (!entry || entry.rawProblem || entry.hostBound || (expectedName !== undefined && entry.name !== expectedName)) {
    return { stopped: entry?.rawProblem ?? entry?.hostBound ?? `Copilot CLI has no matching standalone entry for ${label} now. Nothing was changed.` };
  }
  return { entry };
}

/** Checked rule-only edit of Copilot CLI's `disabledMcpServers` for clear (`disabled: false`) and History Undo (`disabled: true`). */
async function editCopilotServerSwitch(
  context: ShareContext, tools: HarnessId[], key: string, disabled: boolean,
  opts: { resume?: boolean; expectedName?: string; past?: HistoryEvent; readPlugins?: () => Promise<InstalledPlugin[]> },
): Promise<PassResult> {
  if (!tools.includes('copilot-cli')) return stopPass(opts.past ? notManagedHere('copilot-cli') : 'Copilot CLI isn’t managed here now. Nothing was changed.');
  const norm = itemKey(key), label = opts.expectedName ?? opts.past?.item ?? key;
  const [{ library, problem }, found] = await Promise.all([openLibrary(context), copilotStandaloneEntry(context, norm, label, opts.expectedName)]);
  if (problem) return stopPass(problem);
  if ('stopped' in found) return stopPass(found.stopped);
  const exactName = found.entry.name, item = library.items[norm], itemName = opts.past?.item ?? (item && !item.deleted ? item.name : exactName);
  const path = mcpSwitchPath(context, 'copilot-cli'), resolved = await copilotSettingsTarget(context, path);
  if ('stopped' in resolved) return stopPass(resolved.stopped);
  const before = await readCopilotSettings(resolved.target);
  if ('stopped' in before) return stopPass(before.stopped);
  if (before.disabled.includes(exactName) === disabled) return stopPass(`Copilot CLI’s own switch ${disabled ? `has “${exactName}” off already` : `doesn’t turn “${exactName}” off any more`}. Nothing was changed.`);
  let next: string | undefined;
  try { next = (before.text.startsWith('\uFEFF') ? '\uFEFF' : '') + withMcpSwitch('copilot-cli', withoutBom(before.text), exactName, disabled); } catch { /* handled below */ }
  if (!next || copilotRuleList(next)?.includes(exactName) !== disabled) return stopPass('Could not prepare the update to Copilot CLI’s settings.json. Nothing was changed.');
  const gate = await libraryGate(context, { start: true, resume: opts.resume });
  if ('refused' in gate) return stopPass(gate.refused);
  const [liveEntry, liveTarget] = await Promise.all([copilotStandaloneEntry(context, norm, label, exactName), copilotSettingsTarget(context, path)]);
  if ('stopped' in liveEntry) return stopPass(liveEntry.stopped);
  if ('stopped' in liveTarget) return stopPass(liveTarget.stopped);
  if (liveTarget.target !== resolved.target) return stopPass('Could not update Copilot CLI’s settings.json: it changed while updating it, so it was left as it is. Try again.');
  try { await writeFileChecked(resolved.target, next, before.bytes, false, true); } catch (error) { return stopPass(`Could not update Copilot CLI’s settings.json: ${errorCode(error) === 'CK_CHANGED' ? 'it changed while updating it, so it was left as it is. Try again.' : plainError(error)}`); }
  const after = await readCopilotSettings(resolved.target);
  if ('stopped' in after || after.disabled.includes(exactName) !== disabled) return stopPass('Copilot CLI’s settings.json did not take the change.');
  context.kept?.delete('mcp');
  const installs = await (opts.readPlugins ?? (() => readPluginItems({ home: context.home, dataDir: '', binaries: {}, overrides: context.overrides }, ['copilot-cli'])))().catch((): InstalledPlugin[] => []);
  const shared = [...new Set(installs.filter(install => install.tool === 'copilot-cli' && !install.off && install.items.some(part => part.kind === 'mcp' && part.name === exactName)).map(install => install.plugin))].sort((a, b) => a.localeCompare(b));
  const sharedNote = shared.length ? (disabled
    ? `Also turns off “${exactName}” in enabled Copilot CLI ${shared.length === 1 ? 'plugin' : 'plugins'} ${andList(shared)} (same bare name).`
    : `Also lets enabled Copilot CLI ${shared.length === 1 ? 'plugin' : 'plugins'} ${andList(shared)} load “${exactName}” (same bare name).`) : undefined;
  const event: HistoryEvent = {
    id: randomUUID(), at: new Date().toISOString(), key: opts.past?.key ?? `mcp:${norm}`, of: 'mcp', item: itemName, kind: 'switched', only: 'copilot-cli',
    ...(opts.past ? { cause: 'switch' as const } : {}), switched: [{ tool: 'copilot-cli', disabled, serverName: exactName }], losers: [], orderProved: true,
    ...(sharedNote ? { settingsChanged: [sharedNote] } : {}),
  };
  try {
    if (opts.past) await replaceHistory(context, [...(await readHistory(context)).map(each => (each.id === opts.past!.id ? { ...each, undoneBy: event.id } : each)), event]);
    else await appendHistory(context, [event]);
  } catch (error) {
    try {
      await writeFileChecked(resolved.target, before.text, Buffer.from(next, 'utf8'), false, true);
      const back = await readCopilotSettings(resolved.target);
      if ('stopped' in back || !back.bytes.equals(before.bytes)) throw new Error('the restored file did not match what was there before.');
      return stopPass(`History couldn’t be updated (${plainError(error)}), so Copilot CLI’s settings.json was put back as it was.`);
    } catch (rollbackError) {
      const regular = await lstat(resolved.target).then(info => !info.isSymbolicLink(), () => false);
      const observed = regular ? await readCopilotSettings(resolved.target) : undefined;
      if (!observed || 'stopped' in observed) {
        return stopPass(`History couldn’t be recorded (${plainError(error)}) and putting Copilot CLI’s settings.json back failed (${plainError(rollbackError)}); its current contents could not be verified.`);
      }
      if (observed.disabled.includes(exactName) !== disabled) {
        return stopPass(`History couldn’t be recorded (${plainError(error)}) and putting Copilot CLI’s settings.json back failed (${plainError(rollbackError)}), but Copilot CLI’s settings.json already has the original rule for “${exactName}” restored on disk.`);
      }
      return stopPass(`Copilot CLI’s settings.json was updated, but History couldn’t be recorded (${plainError(error)}) and putting settings.json back failed (${plainError(rollbackError)}). The rule change remains in Copilot CLI’s settings.json without a History entry.`);
    }
  }
  const message = [disabled ? 'Copilot CLI’s own switch has it off again.' : 'Copilot CLI loads it again.', sharedNote].filter(Boolean).join(' ');
  const result: DestinationResult = { item: itemName, harness: 'copilot-cli', outcome: 'switched', disabled, message, ...(sharedNote ? { settingsChanged: sharedNote } : {}) };
  return { results: [result], writes: 1, made: [event.id], reloads: destinationReloads([result], 'mcp') };
}

/** Clears Copilot CLI's own `disabledMcpServers` rule for one exact standalone server entry without running a content pass. */
export const clearServerSwitch = (context: ShareContext, tools: HarnessId[], key: string, tool: HarnessId, resume = false, expectedName?: string, readPlugins?: () => Promise<InstalledPlugin[]>): Promise<PassResult> =>
  (tool === 'copilot-cli' ? editCopilotServerSwitch(context, tools, key, false, { resume, expectedName, readPlugins }) : Promise.resolve(stopPass('Only Copilot CLI’s MCP switch can be cleared here. Nothing was changed.')));

/** A History entry's action on a server (librarypass.ts restore; historyactions.ts says which click it is). Copilot CLI switch clears undo rule-only. */
export async function restoreServer(context: ShareContext, tools: HarnessId[], eventId: string, version?: string, readPlugins?: () => Promise<InstalledPlugin[]>): Promise<PassResult> {
  const past = (await readHistory(context)).find(event => event.id === eventId);
  if (past && isClearedSwitch(past)) {
    if (past.undoneBy) return stopPass('That change has already been undone. Nothing was changed.');
    const serverName = past.switched?.find(entry => entry.tool === 'copilot-cli')?.serverName;
    if (!serverName) return stopPass('That History entry has no Copilot CLI server name to restore. Nothing was changed.');
    return editCopilotServerSwitch(context, tools, libraryKey('mcp', past.key).key, true, { expectedName: serverName, past, readPlugins });
  }
  return releaseKeptDenies(context, tools, await restore(serverKind, context, tools, eventId, version), past?.writeIn);
}

// ---------- For the callers around a pass ----------

/** One version's content, for the Library to show: undefined when the store no longer has it. */
export const serverVersion = (context: ShareContext, key: string, hash: string) => readVersion(context, key, hash);
/**
 * One server's entry in a tool as its settings file has it now, read on a click for the file panel (mcp.ts entryText): only for
 * the home open (`home`, as the page names it) and a tool managed there (`managed`). Nothing is written.
 */
export const serverEntry = async (context: ShareContext, managed: HarnessId[], home: unknown, key: string, tool: HarnessId) =>
  (home === context.home && managed.includes(tool) ? entryText(context, tool, key) : undefined);

/**
 * What the Git repo holds for each server in the library, On or Off (gitrepo.ts Push): its current version, or the edit a
 * tool holds that no pass has taken in yet (it goes as a click's own pass would take it in; no tool is written), none when
 * the store no longer has it; with Claude Code's own fields for it where Central Knot has them.
 */
export async function serversForRepo(context: ShareContext, tools: HarnessId[]): Promise<{ item: LibraryItem; server?: NeutralServer; claudeOwn?: Record<string, unknown> }[]> {
  const { look, live } = await lookFor(serverKind, context, tools);
  return Promise.all(live.map(async item => {
    const slot = look.disk.byKey.get(item.key) ?? {}, takeIn = plan(item, copiesOf(look, item)).takeIn;
    const server = (takeIn ? slot[takeIn]?.server : undefined) ?? await readVersion(context, item.key, item.hash);
    return { item, server, claudeOwn: slot['claude-cli']?.extras ?? (await keptOwn(context, item, 'claude-cli'))?.extras };
  }));
}

// ---------- View ----------

/** The parts of a server a version's note names (mcp.ts SERVER_PARTS), in the order a sentence lists them. */
const changedParts = (was: NeutralServer, is: NeutralServer) => SERVER_PARTS.filter(([part]) => JSON.stringify(was[part] ?? null) !== JSON.stringify(is[part] ?? null)).map(([, words]) => words);

/** Each version's note (library.ts VersionChange), as agents.ts changesOf says it for an agent's fields. */
async function changesOf(context: ShareContext, item: LibraryItem): Promise<VersionChange[]> {
  const compare = async (version: Version, against: string) => {
    const [was, is] = await Promise.all([readVersion(context, item.key, against), readVersion(context, item.key, version.hash)]);
    return was && is ? changedParts(was, is) : undefined;
  };
  return Promise.all(listed(item).map(async (version): Promise<VersionChange> => {
    const basis = noteAgainst(item, version);
    if (typeof basis === 'string') return basis;
    const parts = await compare(version, basis.against);
    return !parts ? 'unknown' : basis.how === 'differs' ? { differs: parts } : { changed: parts };
  }));
}

/**
 * The Library's MCP server rows: every server in the library (On, or Off: in Central Knot only), every one found in a managed
 * tool, and every one seen only in a form never taken in (it says why). `library` gives the page and History each item as the
 * library holds it, deleted ones too.
 */
export async function serversView(context: ShareContext, tools: HarnessId[], notices: SyncNotice[] = []): Promise<LibraryView> {
  const { look, live, problem } = await lookFor(serverKind, context, tools);
  const { library, managed } = look;
  const keys = [...new Set([...look.disk.byKey.keys(), ...look.disk.unseenNames.keys(), ...live.map(item => item.key)])].sort((first, second) => first.localeCompare(second));
  const items: LibraryFacts[] = [], fromSource = await sourceFacts(context, 'mcp', library.items, item => copiesOf(look, item));
  for (const key of keys) items.push(await rowFacts(look, key, live.find(item => item.key === key), fromSource.get(key)));
  const gate = problem ? { state: 'stopped' as const, reason: problem } : await syncGate(context);
  const problems = problem ? [problem, ...look.disk.problems] : look.disk.problems;
  const unread = unreadIn(look.disk, managed), reasons = unreadReasons(look.disk, managed), unreadPaths = unreadPathsOf(look.disk, managed), problemPaths = problemPathsOf(look.disk);
  return { tools: managed, items, library: library.items, access: await writeAccess(context), gate, problems, ...(problemPaths ? { problemPaths } : {}), unread, ...(reasons ? { unreadReasons: reasons } : {}), ...(unreadPaths ? { unreadPaths } : {}), notices };
}

/** One entry as the page shows it (types.ts ToolCopy): the copy question quotes its summary; `ownPart` names its own fields. */
const toolCopy = (entry: McpEntry): ToolCopy => {
  const problem = launchProblem(entry.server);
  return {
    hash: entry.hash, directory: entry.file, rootLabel: toolName(entry.tool), lines: 0, modified: '', summary: summary(entry.server), writable: true,
    folder: entry.name, ownPart: Object.keys(entry.extras).filter(key => !key.startsWith('#')).map(key => key.replace(/^\[(.*)\]$/, '$1')), ownHash: sha256(ownPartOf(entry)),
    transport: entry.server.transport,
    ...(entry.server.transport !== 'stdio' ? { remoteUrl: isRemoteEntry(entry) } : {}),
    ...(problem ? { launchProblem: problem } : {}),
  };
};

/**
 * One server's row: what each managed tool holds and, for a server in the library, what the next pass does in each (`plan`,
 * from the same reading a pass makes: copiesOf) and why nothing can happen in one (`unseen`, `cannot`), each tool's own
 * switch (`switchedOff`), and the source it is from, as sources.ts sourceFacts says it (`fromSource`).
 */
async function rowFacts(look: ServerLook, key: string, item: LibraryItem | undefined, fromSource: LibraryFacts['fromSource']): Promise<LibraryFacts> {
  const disk = look.disk, slot = disk.byKey.get(key) ?? {};
  const entries = look.managed.flatMap(tool => (slot[tool] ? [slot[tool]!] : []));
  const name = item?.name ?? entries[0]?.name ?? disk.unseenNames.get(key) ?? key;
  const copies = Object.fromEntries(entries.map(entry => [entry.tool, toolCopy(entry)]));
  const copiesNow = item ? copiesOf(look, item) : undefined, made = item && copiesNow ? plan(item, copiesNow) : undefined;
  const cannot: LibraryFacts['cannot'] = {}, plugin: NonNullable<LibraryFacts['plugin']> = {}, unseen: NonNullable<LibraryFacts['unseen']> = {};
  // A found server is asked about as taking it in would leave it: On everywhere, nothing applied yet.
  const asIf: Wanted = item ?? { key, name, on: true, except: [], applied: {} };
  const foundHash = item ? undefined : agreedFoundHash(disk, look.managed, key);
  const pluginMatch = item ?? (foundHash ? { key, hash: foundHash } : undefined);
  for (const tool of look.managed) {
    const given = pluginMatch && disk.viaPlugin(pluginMatch, tool);
    if (given && !slot[tool]) plugin[tool] = given;
    const copy = copiesNow?.[tool], hidden = copy?.is === 'unseen' ? copy.why : !copiesNow ? disk.unseen.get(`${tool}:${key}`) ?? disk.unseen.get(`${tool}:*`) : undefined;
    if (hidden) unseen[tool] = hidden;
    const why = copy?.is === 'held' ? copy.why : slot[tool] ? undefined : disk.held(asIf, tool)?.why;
    const touched = made?.write.includes(tool) || made?.remove.includes(tool);
    if (why && (copy?.is === 'held' || touched || (!copiesNow && !slot[tool]))) cannot[tool] = why;
  }
  const switchedOff = disk.switchedOff.get(key) ?? [];
  const switchProblem = Object.fromEntries(entries.flatMap(entry => { const problem = disk.switches.get(entry.tool)?.problem; return problem ? [[entry.tool, problem]] : []; }));
  const edited = made ? pendingEdits(made) : [];
  const shape = item ? await readVersion(look.context, key, item.hash) : entries[0]?.server;
  const storedLaunchProblem = item && shape ? launchProblem(shape) : undefined;
  const copilotName = item && !slot['copilot-cli'] && item.own['copilot-cli'] ? (await keptOwn(look.context, item, 'copilot-cli'))?.name : undefined;
  const copilotSpell = copilotServerName({ copies, plugin, copilotName }, name);
  const copilotFile = disk.switches.get('copilot-cli'), copilotEntry = slot['copilot-cli'];
  const copilotOff = item && !item.except.includes('copilot-cli') && copilotFile && !copilotFile.problem && mcpDisabled('copilot-cli', copilotFile.text, copilotSpell) ? copilotSpell : undefined;
  const copilotCleared = copilotEntry && copilotFile?.exists && !copilotFile.problem && copilotRuleList(copilotFile.text)?.includes(copilotEntry.name) === false ? copilotEntry.name : undefined;
  const some = (field: string, value: object) => (Object.keys(value).length ? { [field]: value } : {});
  return {
    key, name, description: shape ? summary(shape) : '', copies, on: !!item?.on, except: item?.except ?? [], cannot, edited,
    // The copies a tool managed again gives way with are kept before the plan, by the pass (librarypass.ts cameBack): said with it.
    ...(made && item ? { plan: { ...made, keep: [...made.keep, ...(look.givingWay.get(key) ?? [])] }, versionChanges: await changesOf(look.context, item) }
      : foundFacts(look, key)),
    ...some('plugin', plugin), ...some('unseen', unseen), ...some('switchedOff', switchedOff), ...some('switchProblem', switchProblem),
    ...(copilotName ? { copilotName } : {}), ...(copilotOff ? { copilotOff } : {}), ...(copilotCleared ? { copilotCleared } : {}), ...(disk.copilotDirectNames.has(key) ? { copilotNames: [...disk.copilotDirectNames.get(key)!] } : {}), ...(shape ? { transport: shape.transport } : {}),
    ...(fromSource ? { fromSource } : {}), ...(disk.namedIn.has(key) ? { namedIn: [...disk.namedIn.get(key)!] } : {}),
    ...(storedLaunchProblem ? { storedLaunchProblem } : {}),
    ...(disk.incomplete.has(key) ? { incomplete: [...disk.incomplete.get(key)!] } : {}),
  };
}
