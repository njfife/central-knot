// Agents on Central Knot's library: the adapter for one kind. Read library.ts first (the model, and the one rule for an item
// in the library), then librarypass.ts (the pass, the same for every kind, and `Kind`, the contract a kind implements).
// This module is the agents' `Kind` (agentKind) and nothing the pass does itself: where each harness keeps its agents (one
// file per agent in its agents folder; in Pi, which has no agents, a skill in its skills folder: presence.ts agentsKeptIn),
// how a file is read and written in each harness's format (agentfiles.ts), a harness's own part (the rest of its file:
// agentstore.ts keepOwn), why a harness can't take an agent (agentHeld, and cannotTake for the page), and its Merge of a
// source's version (merge.ts mergeAgent). What at a source's link is an agent is atlink.ts agentsAt's.
// Writes and removals are checked (share.ts), so a save that lands meanwhile is never lost.
//
// Around the pass: applyAgents and restoreAgent run it for agents (the page's clicks);
// agentsView is the Library's reading of agents (types.ts LibraryView: lookFor, copiesOf, plan), so a mark says what a pass will
// do; agentsForRepo is what the Git repo's Push sends; agentVersion and agentToolFile are what an agent's row reads on a
// click. Elsewhere: where each thing is kept on disk, agentstore.ts; the
// harnesses' file formats, agentfiles.ts; an agent's row, the clicks its controls send and its words, libraryrow.ts (the
// same row for every kind on the library) with librarypages.ts; History's sentences and actions for agents,
// historyactions.ts; the Git repo's Push and Pull, gitrepo.ts (agentsForRepo,
// and Pull through applyAgents).
import { constants } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { agentFile, agentHash, agentText, agentsFolder, changedFields, fileFor, isAgentTool, nameProblem, oneFileName, parseAgent, readAgents, type AgentEntry, type SharedAgent } from './agentfiles.ts';
import { fileTextFor, keepOwn, openLibrary, readVersion, saveLibrary, storeVersion } from './agentstore.ts';
import { harnesses, toolConfigRoot } from './harnesses.ts';
import { libraryAction } from './historyactions.ts';
import { itemKey, listed, noteAgainst, pendingEdits, plan } from './library.ts';
import { libraryWords } from './libraryrow.ts';
import type { LibraryItem, Version, VersionChange } from './library.ts';
import { agreedFoundHash, copiesOf, foundFacts, lookFor, problemPathsOf, restore, runPass, unreadIn, unreadPathsOf, unreadReasons, unseenIn, type Disk, type Kind, type KindLibrary, type Look, type PassOptions, type Wanted } from './librarypass.ts';
import { mergeAgent } from './merge.ts';
import { partsHolding, pluginHolds, type ThroughWhichPlugin } from './plugins.ts';
import { agentsKeptIn, type AgentTool } from './presence.ts';
import { errorCode, exists, folderAccess, recoverParked, removeFileChecked, syncGate, writeAccess, writeFileChecked } from './share.ts';
import { rootProblem } from './skillfiles.ts';
import { followCopy, isDisabled, readSwitchFile } from './skillswitch.ts';
import { sourceFacts } from './sources.ts';
import type { ShareContext } from './share.ts';
import type { Change, HarnessId, LibraryFacts, LibraryView, PassResult, SwitchTarget, SyncNotice, ToolCopy } from './types.ts';
import { throughPlugin, toolName } from './words.ts';

const iso = (ms: number) => new Date(ms).toISOString();
const nameOf = (tool: HarnessId) => toolName(tool);

// ---------- What the harnesses hold ----------

/**
 * The managed harnesses' agent files now (librarypass.ts Disk), what each harness's plugins bring, which the page shows, and
 * (`skills`) the keys of the person's skills in a harness that keeps agents as skills, which hold the agent there (agentHeld).
 */
interface AgentDisk extends Disk<AgentEntry> { viaPlugin: ThroughWhichPlugin; skills: Map<HarnessId, Set<string>>; linked: Awaited<ReturnType<typeof pluginHolds>> }
type AgentLook = Look<SharedAgent, AgentEntry, AgentDisk>;

/**
 * Reads each managed harness's agents folder (`managed`: the harnesses that hold agents, agentKind.harnesses); in a skills
 * folder only the agents the record (`library`) says were applied there, every other loose file there being the person's
 * skill (agentfiles.ts readAgents).
 */
async function readDisk(context: ShareContext, managed: HarnessId[], library: KindLibrary): Promise<AgentDisk> {
  const disk: AgentDisk = {
    byKey: new Map(), unseen: new Map(), locked: new Map(), problems: [], problemPaths: new Map(), unreadPaths: new Map(), viaPlugin: await agentsThroughPlugins(context, managed, library.items),
    skills: await skillsLoaded(context, managed),
    // A plugin's item, in a tool that takes the plugin, is held by the plugin alone (plugins.ts pluginHolds); its can't-take
    // answer keeps a copy the tool has.
    linked: await pluginHolds(context, managed, 'agent'),
    held: (item, tool) => {
      const linked = disk.linked(item, tool);
      if (linked) return linked;
      // A plugin installed there that brings the agent is a way it has it: Central Knot's copy goes (library.ts THE RULE).
      const given = disk.viaPlugin(item, tool);
      if (given) return { why: throughPlugin(tool, given, 'agent'), anotherWay: true };
      const why = agentHeld(disk, managed, item, tool);
      return why ? { why } : undefined;
    },
    refuses: (item, tool) => { const linked = disk.linked(item, tool); return linked && !linked.anotherWay ? linked.why : undefined; },
  };
  for (const tool of managed as AgentTool[]) {
    const read = await readAgents(context, tool, library.items), folder = agentsFolder(context, tool);
    disk.problems.push(...read.problems);
    for (const [msg, at] of read.problemPaths) disk.problemPaths!.set(msg, at);
    for (const key of read.skills) disk.skills.get(tool)?.add(key);
    const locked = `${nameOf(tool)}’s ${agentsKeptIn[tool]} (${folder}) can’t be written. `
      + `Once the folder’s permissions let it, ${nameOf(tool)} catches up when sync runs.`;
    const pinned = await pinnedFolder(context, tool);
    if (pinned) disk.locked.set(tool, { why: pinned });
    else if (await exists(folder) && await folderAccess(context, folder, constants.W_OK).then(() => false, () => true)) disk.locked.set(tool, { why: locked });
    for (const [key, path] of read.unreadable) {
      const what = key === '*' ? `${agentsKeptIn[tool]} ${path}` : `file for this agent (${path})`;
      if (key === '*') disk.unreadPaths!.set(tool, path);
      disk.unseen.set(`${tool}:${key}`, `${nameOf(tool)}’s ${what} is there but could not be read. Nothing changes there until it reads again.`);
    }
    for (const entry of read.entries) {
      const slot = disk.byKey.get(entry.key) ?? {};
      // Two files whose names differ only by case (a case-sensitive disk): which is which can't be told.
      const twice = `Two files whose names differ only by case are in ${nameOf(tool)}. Rename one so Central Knot can tell them apart.`;
      if (slot[tool]) disk.unseen.set(`${tool}:${entry.key}`, twice);
      slot[tool] = entry;
      disk.byKey.set(entry.key, slot);
    }
  }
  return disk;
}

/**
 * The skill folders a harness that keeps agents as skills (Pi) reads, by key: in each skills folder it reads (its own and
 * ~/.agents/skills: harnesses.ts skillRoots), links to folders too. readDisk adds the loose files in its own skills folder
 * that are no agent's copy (agentfiles.ts readAgents `skills`). Of two skills with one name Pi loads only the first it finds
 * (measured on Pi 1.5.0), so a skill of the agent's name holds the agent there (agentHeld).
 */
async function skillsLoaded(context: ShareContext, managed: HarnessId[]): Promise<Map<HarnessId, Set<string>>> {
  const loaded = new Map<HarnessId, Set<string>>();
  for (const tool of (managed as AgentTool[]).filter(tool => agentsKeptIn[tool] === 'skills folder')) {
    const keys = new Set<string>();
    for (const { path } of harnesses[tool].skillRoots(toolConfigRoot(context, tool), context.home)) {
      for (const entry of await readdir(path, { withFileTypes: true }).catch(() => [])) {
        const folder = entry.isDirectory() || (entry.isSymbolicLink() && await stat(join(path, entry.name)).then(info => info.isDirectory(), () => false));
        if (folder) keys.add(itemKey(entry.name));
      }
    }
    loaded.set(tool, keys);
  }
  return loaded;
}

/**
 * The plugin a harness has an agent through, if it has one (plugins.ts partsHolding): such a harness gets no file of its own
 * beside the plugin's. A plugin's agent is the same agent when its shared part is the item's current version.
 */
const agentsThroughPlugins = (context: ShareContext, tools: HarnessId[], items: Record<string, LibraryItem>): Promise<ThroughWhichPlugin> =>
  partsHolding(context, tools, 'agent', items, (key, part) => {
    const agent = part.text === undefined ? undefined : parseAgent('claude-cli', part.name ?? key, part.text);
    return agent && agentHash(agent);
  });

/**
 * Why a harness with no copy can't be given the agent, for an agent's own reasons (Disk.held, after a plugin that brings it):
 * a harness that keeps agents as skills has a skill of its name (a folder, a link to one, or a loose file Central Knot didn't
 * put there: readDisk), or its name can't be stored there (unless that harness held it under that name before). Worked out at
 * each look and never stored.
 */
function agentHeld(disk: AgentDisk, managed: HarnessId[], item: Wanted, tool: HarnessId): string | undefined {
  if (disk.skills.get(tool)?.has(item.key)) {
    return `${nameOf(tool)} has a skill named “${item.name}” and loads only one skill of a name. Delete or rename that skill to use this agent in ${nameOf(tool)}.`;
  }
  // A harness that held the agent under this name (its own part is kept: LibraryItem own) can be given it back: the name was
  // that harness's own, so an agent only it can hold goes Off and On again there. Every other harness still can't store it.
  // Only a name that is one file's name: an own part can be on record for a tool that never held the file (Pull records one for
  // Claude Code from the repo's file), and a name with a path in it is written nowhere.
  const why = item.own?.[tool] === undefined || !oneFileName(item.name) ? nameProblem(item.name) : undefined;
  // Where to rename it: a tool that has it.
  const holder = managed.find(other => disk.byKey.get(item.key)?.[other]);
  return why && `${nameOf(tool)} can’t store this name (${why}). Rename it ${holder ? `in ${nameOf(holder)} ` : ''}to use it there.`;
}
/**
 * Why a harness can't take the agent, as the page says it (rowFacts): agentHeld where it has no copy, else (or then) its agents
 * folder can't be written. A pass reads the same: Disk.held, and the folder's lock, which it adds itself (librarypass.ts
 * copyIn). An edit in a folder that can't be written is still read and taken in; only the writes and removals there wait.
 */
function cannotTake(disk: AgentDisk, managed: HarnessId[], item: Wanted, tool: HarnessId, hasCopy: boolean): string | undefined {
  return (hasCopy ? undefined : agentHeld(disk, managed, item, tool)) ?? disk.locked.get(tool)?.why;
}

/**
 * Why a harness's agents folder is never written, where it is its skills folder (Pi's) and that folder is a link or the same folder
 * as another tool's or the shared one: the skills writer's own check (skillfiles.ts rootProblem), so its agents are held there as its
 * skills are, and nothing a crash left there is finished from here.
 */
const pinnedFolder = (context: ShareContext, tool: AgentTool) => (agentsKeptIn[tool] === 'skills folder' ? rootProblem(context, tool) : Promise.resolve(undefined));

// ---------- The agents' Kind ----------

/** Agents as a kind of item (librarypass.ts Kind): one file per agent in each harness's agents folder (Pi's: its skills folder). */
export const agentKind: Kind<SharedAgent, AgentEntry, AgentDisk> = {
  kind: 'agent',
  // The item and its copy as the page names them (libraryrow.ts libraryWords); a harness's folder of them only the pass says.
  words: { item: libraryWords.agents.item, copy: libraryWords.agents.copy, folder: tool => agentsKeptIn[tool as AgentTool] },
  historyPrefix: 'agent:',
  harnesses: tools => tools.filter(isAgentTool),
  folder: agentsFolder,
  open: openLibrary,
  save: saveLibrary,
  store: (context, item, hash, agent) => storeVersion(context, item.key, hash, agent),
  readVersion,
  hashOf: agentHash,
  recover: async (context, tool) => { if (!(await pinnedFolder(context, tool as AgentTool))) await recoverParked(agentsFolder(context, tool as AgentTool)); },
  read: readDisk,
  contentOf: entry => entry.agent,
  // A harness's own part is its whole file: a version writes only the name, description and prompt into it.
  ownOf: entry => entry.text,
  keepOwn,
  write: writeAgent,
  remove: async (context, _item, here) => {
    context.fault?.('before-remove');
    try { await removeFileChecked(here.file, here.text); return 'removed'; }
    catch (error) { return errorCode(error) === 'CK_CHANGED' ? 'changed' : 'failed'; }
  },
  // In Pi an agent is a skill, a loose file in its skills folder, which its skills list keeps step with (skillswitch.ts followCopy).
  follow: (context, item, tool, placed) => followCopy(context, tool, { folder: item.name, name: item.name, skillFile: fileFor(context, tool as AgentTool, item.name) }, placed)
    .catch(error => { if (!errorCode(error)) throw error; return undefined; }),
  historyAction: libraryAction,
  merge: mergeAgent,
};

/**
 * Writes a version into one harness's agents folder: a harness with a file keeps every other byte of it; one without gets
 * back the file it had (the kept own part), or a new one. Keeps what it wrote as that harness's own part.
 */
async function writeAgent(context: ShareContext, item: LibraryItem, harness: HarnessId, here: AgentEntry | undefined, agent: SharedAgent) {
  const tool = harness as AgentTool;
  let text: string;
  try { text = here ? agentText(tool, agent, here.text) : await fileTextFor(context, item, tool, agent); }
  catch { return { stopped: 'This file could not be updated without changing other parts of it.' }; }
  const path = here?.file ?? fileFor(context, tool, item.name);
  context.fault?.('before-rename');
  try { await writeFileChecked(path, text, here?.text); }
  catch (error) { return { stopped: errorCode(error).startsWith('CK_') ? (error as Error).message : `Could not write ${nameOf(tool)}’s copy.` }; }
  await keepOwn(context, item, tool, text);
  return undefined;
}

// ---------- The pass, for agents ----------

/**
 * What Pull brings for one agent (gitrepo.ts): the name of its file in the repo, which names the item as a found agent's file
 * names it (whatever its front matter says), its shared part and the repo's whole file (Claude Code's own part); or its removal.
 */
export type PulledAgent = { name: string; agent: SharedAgent; claudeFile: string } | { removed: true };
type AgentPassOptions = Omit<PassOptions<SharedAgent>, 'pulled'> & { pulled?: Map<string, PulledAgent> };

/** One pass over the agents (librarypass.ts runPass): the page's clicks in `changes`, then every agent brought into line. */
export function applyAgents(context: ShareContext, tools: HarnessId[], changes: Change[], options: AgentPassOptions = {}): Promise<PassResult> {
  // The repo's file is Claude Code's own part of the agent.
  const own = (claudeFile: string) => ({ harness: 'claude-cli' as const, text: claudeFile });
  const pulled = options.pulled && new Map([...options.pulled].map(([key, brought]) =>
    [key, 'removed' in brought ? brought : { name: brought.name, content: brought.agent, own: own(brought.claudeFile) }] as const));
  return runPass(agentKind, context, tools, changes, { ...options, pulled });
}

/** A History entry's action on an agent (librarypass.ts restore; historyactions.ts says which click it is). */
export const restoreAgent = (context: ShareContext, tools: HarnessId[], eventId: string, version?: string) => restore(agentKind, context, tools, eventId, version);

/** An agent's file in Pi as Pi's own switch names it (skillswitch.ts): Pi takes it as a skill. None in another tool. */
const piSwitchTarget = (copy: AgentEntry | undefined, name: string): SwitchTarget | undefined => (copy?.tool === 'pi-cli' ? { folder: name, name, skillFile: copy.file } : undefined);
/** The agent Pi's switch is cleared for (skills.ts clearSwitch): its name, its file in Pi when `tool` is Pi, and the record's stop. */
export async function agentInPi(context: ShareContext, tools: HarnessId[], key: string, tool: HarnessId) {
  const { look, live, problem } = await lookFor(agentKind, context, tools);
  const copy = look.disk.byKey.get(key)?.[tool], name = live.find(entry => entry.key === key)?.name ?? copy?.name ?? key;
  return { name, target: piSwitchTarget(copy, name), problem };
}

// ---------- For the callers around a pass ----------

/** One version's content, for the Library to show: undefined when the store no longer has it. */
export const agentVersion = (context: ShareContext, key: string, hash: string) => readVersion(context, key, hash);
/**
 * One agent's file in a tool as that tool has it now, read on a click for the file panel (agentfiles.ts agentFile): only for the
 * home open (`home`, as the page names it) and a tool managed there (`managed`) that holds agents. The record says which loose
 * files in Pi's skills folder are agents. Nothing is written.
 */
export async function agentToolFile(context: ShareContext, managed: HarnessId[], home: unknown, key: string, tool: HarnessId) {
  if (home !== context.home || !managed.includes(tool) || !isAgentTool(tool)) return undefined;
  return agentFile(context, tool, key, (await openLibrary(context)).library.items);
}

/**
 * What the Git repo holds for each agent in the library, On or Off (gitrepo.ts Push): its current version, or the edit a tool
 * holds that no pass has taken in yet (it goes as a click's own pass would take it in; no tool is written), none when the
 * store no longer has it; and, where Central Knot has one, Claude Code's file for it: Claude Code's own file when it holds
 * that version, else the file the library kept for Claude Code with that version written into it.
 */
type ForRepo = { item: LibraryItem; agent?: SharedAgent; claudeFile?: string };
export async function agentsForRepo(context: ShareContext, tools: HarnessId[]): Promise<ForRepo[]> {
  const { look, live } = await lookFor(agentKind, context, tools);
  return Promise.all(live.map(async item => {
    const slot = look.disk.byKey.get(item.key) ?? {}, takeIn = plan(item, copiesOf(look, item)).takeIn as AgentTool | undefined;
    const edit = takeIn ? slot[takeIn] : undefined, hash = edit?.hash ?? item.hash;
    const agent = edit?.agent ?? await readVersion(context, item.key, item.hash);
    const kept = agent && item.own['claude-cli'] ? await fileTextFor(context, { ...item, hash }, 'claude-cli', agent) : undefined;
    return { item, agent, claudeFile: slot['claude-cli']?.hash === hash ? slot['claude-cli'].text : kept };
  }));
}

// ---------- View ----------

/** Each listed version's note (library.ts VersionChange): its fields compared with the version library.ts noteAgainst names. */
async function changesOf(context: ShareContext, item: LibraryItem): Promise<VersionChange[]> {
  const compare = async (version: Version, against: string) => {
    const [was, is] = await Promise.all([readVersion(context, item.key, against), readVersion(context, item.key, version.hash)]);
    return was && is ? changedFields(was, is) : undefined;
  };
  return Promise.all(listed(item).map(async (version): Promise<VersionChange> => {
    const basis = noteAgainst(item, version);
    if (typeof basis === 'string') return basis;
    const fields = await compare(version, basis.against);
    return !fields ? 'unknown' : basis.how === 'differs' ? { differs: fields } : { changed: fields };
  }));
}

/**
 * The Library's agent rows: every agent in the library (On, or Off: in Central Knot only) and every found one (in a managed
 * harness, not in the library). `library` gives the page and History each item as the library holds it, deleted ones too.
 */
export async function agentsView(context: ShareContext, tools: HarnessId[], notices: SyncNotice[] = []): Promise<LibraryView> {
  // The page's look applies the guards in memory, as a pass would; it never saves.
  const { look, live, problem } = await lookFor(agentKind, context, tools);
  const { library, managed } = look;
  const keys = [...new Set([...look.disk.byKey.keys(), ...live.map(item => item.key)])].sort((first, second) => first.localeCompare(second));
  const items: LibraryFacts[] = [], fromSource = await sourceFacts(context, 'agent', library.items, item => copiesOf(look, item));
  for (const key of keys) items.push(await rowFacts(look, key, live.find(item => item.key === key), fromSource.get(key)));
  const gate = problem ? { state: 'stopped' as const, reason: problem } : await syncGate(context);
  const problems = problem ? [problem, ...look.disk.problems] : look.disk.problems;
  const reasons = unreadReasons(look.disk, managed), unread = unreadIn(look.disk, managed), unreadPaths = unreadPathsOf(look.disk, managed), problemPaths = problemPathsOf(look.disk);
  return { tools: managed, items, library: library.items, access: await writeAccess(context), gate, problems, ...(problemPaths ? { problemPaths } : {}), unread, ...(reasons ? { unreadReasons: reasons } : {}), ...(unreadPaths ? { unreadPaths } : {}), notices };
}

/**
 * One agent's row: what each managed harness holds and, for an agent in the library, what the next pass does in each
 * (`plan`, from the same reading a pass makes: copiesOf) and why nothing can happen in one (`unseen`, `cannot`). A found
 * agent's row says whether its copies differ, so its switch asks which one to take in. `fromSource`: the source it is from,
 * as sources.ts sourceFacts says it.
 */
async function rowFacts(look: AgentLook, key: string, item: LibraryItem | undefined, fromSource: LibraryFacts['fromSource']): Promise<LibraryFacts> {
  const slot = look.disk.byKey.get(key) ?? {};
  const entries = look.managed.flatMap(tool => (slot[tool] ? [slot[tool]!] : []));
  const name = item?.name ?? entries[0].name;
  const current = item ? await readVersion(look.context, key, item.hash) : entries[0].agent;
  const copies: Partial<Record<HarnessId, ToolCopy>> = {};
  for (const { tool, hash, file, agent, at, name: folder } of entries) {
    const lines = agent.prompt.split('\n').length, ownPart = Object.keys(agent.fields);
    // What a copy question compares is the prompt (libraryrow.ts libraryWords: its `body`).
    const { description: summary, prompt: body } = agent;
    copies[tool] = { hash, directory: file, rootLabel: nameOf(tool), lines, modified: iso(at), summary, body, writable: true, folder, ownPart };
  }
  const cannot: LibraryFacts['cannot'] = {}, plugin: NonNullable<LibraryFacts['plugin']> = {}, unseen: NonNullable<LibraryFacts['unseen']> = {};
  const foundHash = item ? undefined : agreedFoundHash(look.disk, look.managed, key);
  const pluginMatch = item ?? (foundHash ? { key, hash: foundHash } : undefined);
  for (const tool of look.managed) { const given = pluginMatch && look.disk.viaPlugin(pluginMatch, tool); if (given && !slot[tool]) plugin[tool] = given; }
  const copiesNow = item ? copiesOf(look, item) : undefined, made = item && copiesNow ? plan(item, copiesNow) : undefined;
  const tombstone = item ? undefined : look.library.items[key];
  for (const tool of look.managed) {
    const copy = copiesNow?.[tool], touched = made?.write.includes(tool) || made?.remove.includes(tool);
    if (copy?.is === 'unseen') unseen[tool] = copy.why;
    // Why it can't take the agent (cannotTake): a held copy says it; so does a copy the plan writes over or removes, and a
    // harness a found agent would go to once taken in.
    // A found agent is asked about as taking it in would leave it: On everywhere.
    const why = copy?.is === 'held' ? copy.why : cannotTake(look.disk, look.managed, item ?? { key, name, on: true, except: [], applied: {} }, tool, !!slot[tool]);
    if (why && (copy?.is === 'held' || touched || (!copiesNow && !slot[tool]))) cannot[tool] = why;
    if (copiesNow) continue;
    // A found agent: what can't be seen there. One deleted from Central Knot whose copy there is still owed a removal says so.
    const owed = tombstone?.applied[tool] !== undefined && slot[tool] && look.disk.locked.get(tool);
    const removedLater = `Central Knot removes this copy once it can write in ${nameOf(tool)}’s ${agentsKeptIn[tool as AgentTool]}.`;
    const hidden = unseenIn(look.disk, tool, key) ?? (owed ? removedLater : undefined);
    if (hidden) unseen[tool] = hidden;
  }
  // The edits the next pass handles: the one that becomes the current version, and any that give way to it.
  const edited = made ? pendingEdits(made) : [];
  // Pi takes an agent as a skill: where its own list keeps the file out, its line says so and offers to let it in, as a skill's.
  const pi = piSwitchTarget(slot['pi-cli'], name), off = !!pi && isDisabled(look.context, await readSwitchFile(look.context, 'pi-cli'), pi);
  return {
    ...(off ? { switchedOff: ['pi-cli' as HarnessId] } : {}),
    key, name, description: current?.description ?? '', copies, on: !!item?.on, except: item?.except ?? [], cannot, edited,
    // The copies a harness managed again gives way with are kept before the plan, by the pass (librarypass.ts cameBack): said with it.
    ...(made && item ? { plan: { ...made, keep: [...made.keep, ...(look.givingWay.get(key) ?? [])] }, versionChanges: await changesOf(look.context, item) }
      : foundFacts(look, key)),
    ...(Object.keys(plugin).length ? { plugin } : {}), ...(Object.keys(unseen).length ? { unseen } : {}), ...(fromSource ? { fromSource } : {}),
  };
}
