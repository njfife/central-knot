// Profiles as sets of library items, worked examples: the rules (profileplan.ts), a switch and its Undo on real files in a temp
// home with three tools (profiles.ts), which profile is in use as the library changes, and the move of a profiles file from
// before (profilemigrate.ts). The temp home has Claude Code, Copilot CLI and Codex.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { withLock } from './fslock.ts';
import { join } from 'node:path';
import { agentsView, applyAgents } from '../src/agents.ts';
import { readHistory } from '../src/history.ts';
import { newItem, type ItemKind } from '../src/library.ts';
import { readTool, writeEntry } from '../src/mcp.ts';
import { mcpSwitchPath, withMcpSwitch } from '../src/mcpswitch.ts';
import { hashesOf, libraryWords, sentences } from '../src/libraryrow.ts';
import { migrateProfiles } from '../src/profilemigrate.ts';
import { allItemsTipWords, allTurns, applyUndoRestoreId, changeWords, consumeRestore, copilotKeptOnBy, effectiveOut, inferredNow, itemTools, keptOn, outWithTool, toolsEdit, leftLoading, leftLoadingAfter, copilotServerName, copilotSharesYours, entryTurns, homeItems, itemRowState, pluginItemOn, inUse, lastSwitched, leftOutItems, leftOutWords, listedChanges, listedPlugins, liveItems, namedCount, PLUGIN_ITEMS_STAY, pluginItemsAgree, pluginLive, pluginLiveState, pluginPlan, pluginStayNote, pluginUndo, retoolHead, retoolWords, saveProfileWords, statusMenuRows, stillLoadMap, stillWords, switchable, switchOffer, switchPlan, switchPreview, switchDid, switchDidWords, switchSaid, takenWhole, turnsWords, undoInHome, undoOffered, undoPlan, undoTurns, wholeSaid, wholeTurns, withCopilotOff, toolsOf, withTool, type FoundEntry, type Libraries, type PluginHome, type PluginLive, endedByChanges, endedProfiles, nameNow, profileNow, profileNowIn } from '../src/profileplan.ts';
import { NO_PLUGINS, deleteProfile, profilesNaming, profilesWithLast, readLibraries, readProfiles, saveProfile, saveProfiles, switchProfile, undoSwitch, type PluginSide } from '../src/profiles.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { pluginOnIn } from '../src/pluginrows.ts';
import { runPlan, type PlanApi } from '../src/pluginplan.ts';
import { savePluginRecord } from '../src/pluginrecord.ts';
import { harnessIds } from '../src/harnesses.ts';
import { setPart, setSkill, setWhole } from '../src/plugins.ts';
import type { PluginTool } from '../src/presence.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import { keepDenies } from '../src/serverstore.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import { setDisabled } from '../src/skillswitch.ts';
import type { HarnessId, HistoryEvent, HomeView, InstalledPlugin, LibraryFacts, Profile, ThroughPlugin, Change } from '../src/types.ts';
import type { LiveItem, PluginCopy } from '../src/profileplan.ts';
import { bytes, folderOf, put, sandbox, skillText, type Box, type Tool } from './skillclicks.ts';
import { standIn } from './standin.ts';
import { changedCard } from '../src/words.ts';

// ---------- The rules ----------

const libraryOf = (items: [ItemKind, string, boolean, boolean?][]): Libraries => {
  const libraries: Libraries = { skill: {}, mcp: {}, agent: {} };
  for (const [kind, key, on, deleted] of items) libraries[kind][key] = { ...newItem(key, key), on, ...(deleted ? { deleted: { at: '' } } : {}) };
  return libraries;
};
const ids = (items: { id: string }[]) => items.map(item => item.id);
/** Every tool but these, as a profile's `tools`. */
const without = (...out: HarnessId[]) => harnessIds.filter(tool => !out.includes(tool));
const profile = (name: string, items: string[], switchesPluginItems = true): Profile => ({ id: name, name, items, switchesPluginItems });

test('A switch turns what the profile names On and every other library item Off; an id naming no live item is skipped', () => {
  const live = liveItems(libraryOf([['skill', 'dev', true], ['skill', 'pager', true], ['skill', 'gone', true, true], ['mcp', 'docs', false], ['agent', 'writer', true]]), new Set());
  assert.deepEqual(ids(live), ['skill:dev', 'skill:pager', 'mcp:docs', 'agent:writer'], 'a deleted item is not live');
  // skill:gone was deleted and skill:loose is only found in a tool: both skipped, and both stay in the profile.
  const turns = switchPlan(profile('Work', ['skill:dev', 'mcp:docs', 'skill:gone', 'skill:loose']), live);
  assert.deepEqual([ids(turns.on), ids(turns.off)], [['mcp:docs'], ['skill:pager', 'agent:writer']]);
  assert.equal(turnsWords(turns, 'will'), 'turns 1 item on and 2 off');
  assert.equal(turnsWords(turns, 'did'), '1 item turned on and 2 turned off');
  assert.equal(turnsWords({ on: [], off: [1] }, 'will'), 'turns 1 item off');
});

test('A profile is in use exactly while switchable and switching to it would change nothing: two with the same items both are, an empty one never is', () => {
  const live = liveItems(libraryOf([['skill', 'dev', true], ['agent', 'writer', true], ['mcp', 'docs', false], ['skill', 'gone', false, true]]), new Set());
  const dev = profile('Dev', ['skill:dev', 'agent:writer']), same = profile('Same', ['agent:writer', 'skill:dev', 'skill:gone', 'skill:loose']);
  const all = profile('All', ['skill:dev', 'agent:writer', 'mcp:docs']), empty = profile('Empty', []);
  assert.deepEqual(inUse([dev, same, all, empty], live, []), [dev, same], 'ids naming no live item are skipped here too');
  assert.equal(profileNow({ profiles: [dev, same, all, empty] }, live, []).name, 'Dev and Same');
  assert.equal(profileNow({ profiles: [all, empty] }, live, []).name, 'No profile');
  const nothingOn = liveItems(libraryOf([['skill', 'dev', false]]), new Set());
  assert.deepEqual(inUse([dev, empty], nothingOn, []), []);
  assert.equal(switchPreview(empty, nothingOn, []).line, '0 items');
  // A profile with nothing live in it is not offered to switch to: it would turn every item off.
  assert.deepEqual([dev, empty, profile('Gone', ['skill:gone', 'skill:loose'])].map(each => switchable(each, live, [])), [true, false, false]);
});

/** A profile entry as History holds one (types.ts HistoryEvent `profile`): a switch's, its Undo's or the migration's. */
const profileEntry = (id: string, profile: NonNullable<HistoryEvent['profile']>, more: Partial<HistoryEvent> = {}): HistoryEvent =>
  ({ id, at: '2026-11-27T10:00:00.000Z', key: 'profiles:switch', item: profile.toName ?? '', kind: 'profile', losers: [], orderProved: true, profile: { on: [], off: [], ...profile }, ...more });

test('The profile last switched to is History’s newest switch not undone, by its id, else by its name for an entry from before; none once it is gone or History holds none', () => {
  const work = profile('Work', ['skill:dev']), dev = { ...profile('Dev', ['skill:dev']), id: 'dev-id' };
  const toWork = profileEntry('a', { toId: 'Work', toName: 'Work' }), toDev = profileEntry('b', { toId: 'dev-id', toName: 'Dev' });
  const handClick: HistoryEvent = { id: 'c', at: '2026-11-27T10:01:00.000Z', key: 'notes', of: 'skill', item: 'notes', kind: 'off', cause: 'switch', losers: [], orderProved: true };
  assert.equal(lastSwitched([toWork, toDev, handClick], [work, dev]), 'dev-id', 'the newest switch, whatever came after it');
  assert.equal(lastSwitched([toWork, { ...toDev, undoneBy: 'd' }], [work, dev]), 'Work', 'one undone gives way to the switch before it');
  assert.equal(lastSwitched([toWork, { ...toDev, undoneBy: 'd' }, profileEntry('d', { toId: 'dev-id', toName: 'Dev', undoOf: 'b' })], [work, dev]), 'Work',
    'the Undo’s own entry names the profile too, and is skipped');
  assert.equal(lastSwitched([toDev, profileEntry('m', { toName: 'Work', migrated: true })], [work, dev]), 'Work', 'the migration’s entry names the profile last switched to before it, by name');
  assert.equal(lastSwitched([toDev], [work, { ...dev, name: 'Dev renamed' }]), 'dev-id', 'a profile renamed since is found by its id');
  const older = profileEntry('o', { toName: 'Dev' });
  assert.equal(lastSwitched([older], [work, dev]), 'dev-id', 'an entry from before switches kept the id names it by its name');
  assert.equal(lastSwitched([older], [work, { ...dev, name: 'Dev renamed' }]), undefined, '…which a rename since loses');
  assert.equal(lastSwitched([toWork, toDev], [work]), undefined, 'the one last switched to deleted is none, not the one before it');
  assert.equal(lastSwitched([], [work, dev]), undefined, 'History empty, past its days or unreadable (history.ts readHistory gives [])');
});

test('Every place names the profiles now by one rule: those in use; else, while none is, the one last switched to, changed; else No profile', () => {
  const live = liveItems(libraryOf([['skill', 'dev', true], ['agent', 'writer', true], ['mcp', 'docs', false]]), new Set());
  const dev = profile('Dev', ['skill:dev', 'agent:writer']), all = profile('All', ['skill:dev', 'agent:writer', 'mcp:docs']);
  assert.deepEqual(profileNow({ profiles: [dev, all], last: 'All' }, live, []), { inUse: [dev], name: 'Dev' }, 'one in use: the one last switched to is not named');
  const now = profileNow({ profiles: [dev, all], last: 'All' }, liveItems(libraryOf([['skill', 'dev', true], ['agent', 'writer', false], ['mcp', 'docs', false]]), new Set()), []);
  assert.deepEqual(now, { inUse: [], changed: all, canSwitchBack: true, name: 'All · changed' }, 'none in use: the one last switched to, changed, which can be switched to');
  const emptied = { ...all, items: [] };
  assert.equal(profileNow({ profiles: [dev, emptied], last: 'All' }, liveItems(libraryOf([['skill', 'dev', true], ['agent', 'writer', false]]), new Set()), []).canSwitchBack, false,
    'with nothing left in it, it can’t be switched to: switchable');
  assert.deepEqual([nameNow(now, all), nameNow(now, dev)], ['All · changed', 'Dev'], 'where profiles are listed, only it is named so');
  assert.deepEqual(profileNow({ profiles: [all] }, live, []), { inUse: [], name: 'No profile' }, 'none switched to within History’s days');
  assert.deepEqual(profileNow({ profiles: [all], last: 'gone' }, live, []), { inUse: [], name: 'No profile' }, 'or the one last switched to gone');
});

test('Apply and See changes in the status bar menu follow switchOffer and listedChanges in order', () => {
  const live = liveItems(libraryOf([['skill', 'dev', true], ['skill', 'notes', true]]), new Set());
  const first = profile('First', ['skill:notes']), last = profile('Last', ['skill:dev']), both = profile('Both', ['skill:dev', 'skill:notes']), other = profile('Other', ['skill:notes']);
  const heldCopy: PluginCopy = { tool: 'codex-cli', on: false, way: 'plugin-off', why: 'off', target: { libraryKey: 'p' } };
  const heldPlugin: PluginLive = { id: 'plugin:skill:a@m/p', kind: 'skill', name: 'p', plugin: 'a', marketName: 'm', copies: [heldCopy] };
  const heldProf = { ...profile('Held', [heldPlugin.id]), switchesPluginItems: true };
  const partHeldProf = { ...profile('PartHeld', ['skill:dev', heldPlugin.id]), switchesPluginItems: true };
  const kinds = (rows: ReturnType<typeof statusMenuRows>) => rows.map(row => `${row.kind}:${row.profile.name}`);
  assert.deepEqual({
    writable: switchOffer(last, live, [], true),
    readOnly: switchOffer(last, live, [], false),
    empty: switchOffer({ ...last, items: [] }, live, [], true),
    inUse: switchOffer(both, live, [], true),
    whollyHeld: switchOffer(heldProf, liveItems(libraryOf([]), new Set()), [heldPlugin], true),
    partHeld: switchOffer(partHeldProf, live, [heldPlugin], true),
  }, {
    writable: { offered: true, enabled: true },
    readOnly: { offered: true, enabled: false },
    empty: { offered: false, enabled: false },
    inUse: { offered: false, enabled: false },
    whollyHeld: { offered: false, enabled: false },
    partHeld: { offered: true, enabled: true },
  });
  const changed = profileNow({ profiles: [first, last, other], last: 'Last' }, live, []);
  const heldOtherCopy: PluginCopy = { tool: 'codex-cli', on: false, way: 'held', why: 'unreadable', target: { libraryKey: 'q' } };
  const heldOtherPlugin: PluginLive = { id: 'plugin:skill:b@m/q', kind: 'skill', name: 'q', plugin: 'b', marketName: 'm', copies: [heldOtherCopy] };
  const heldOtherProf = { ...profile('HeldOther', [heldOtherPlugin.id]), switchesPluginItems: true };
  assert.deepEqual(kinds(statusMenuRows([first, last, other], changed, live, [], true)), ['profile:First', 'changed-heading:Last', 'switch-back:Last', 'see-changes:Last', 'profile:Other']);
  assert.deepEqual(kinds(statusMenuRows([first, last], changed, live, [], false)), ['profile:First', 'changed-heading:Last', 'see-changes:Last'], 'read-only hides Apply, keeps heading and See changes');
  assert.deepEqual(kinds(statusMenuRows([partHeldProf], profileNow({ profiles: [partHeldProf], last: 'PartHeld' }, live, [heldPlugin]), live, [heldPlugin], false)),
    ['changed-heading:PartHeld', 'see-changes:PartHeld'], 'read-only partly held profile is still offered, so no way-past row');
  assert.deepEqual(kinds(statusMenuRows([first, { ...last, items: [] }], profileNow({ profiles: [first, { ...last, items: [] }], last: 'Last' }, live, []), live, [], true)), ['profile:First', 'profile:Last'], 'empty offers neither');
  const explicitHeldNow = profileNow({ profiles: [heldProf], last: 'Held' }, [], [heldPlugin]);
  assert.equal(explicitHeldNow.inferred, undefined, 'explicitly switched wholly held profile is not inferred');
  assert.deepEqual(kinds(statusMenuRows([heldProf], explicitHeldNow, [], [heldPlugin], true)),
    ['changed-heading:Held', 'way-past:Held', 'see-changes:Held'], 'wholly held changed profile with off plugin emits heading, way-past and See changes…');
  assert.deepEqual(kinds(statusMenuRows([heldProf], explicitHeldNow, [], [heldPlugin], false)),
    ['changed-heading:Held', 'way-past:Held', 'see-changes:Held'], 'wholly held changed profile with off plugin emits way-past and See changes… even when read-only');
  assert.deepEqual(kinds(statusMenuRows([heldProf], profileNow({ profiles: [heldProf] }, [], [heldPlugin]), [], [heldPlugin], true)),
    ['profile:Held'], 'non-changed wholly held profile stays a plain profile row');
  assert.deepEqual(kinds(statusMenuRows([heldOtherProf], profileNow({ profiles: [heldOtherProf], last: 'HeldOther' }, [], [heldOtherPlugin]), [], [heldOtherPlugin], true)),
    ['profile:HeldOther'], 'wholly held changed profile without off plugin stays a plain profile row');
  assert.deepEqual(kinds(statusMenuRows([both], profileNow({ profiles: [both], last: 'Both' }, live, []), live, [], true)), ['profile:Both'], 'in use offers neither');
});

test('Before a Library click, the profiles in use it would end are worked out from the click’s own changes, by the rule the result says after it', () => {
  // dev and pager On, notes Off; papa On, placed in Pi by the plugin pi-pack (the profiles name it as its item). Everyday and Also
  // (which names a deleted item too) both match; Focus, which leaves pager out, doesn't.
  const library = libraryOf([['skill', 'dev', true], ['skill', 'pager', true], ['skill', 'notes', false], ['skill', 'gone', false, true], ['skill', 'papa', true]]);
  library.skill.papa!.source = 'pi-pack-id';
  const home = viewOf({ library, recorded: [{ id: 'pi-pack-id', plugin: 'pi-pack', marketName: 'team-tools', on: true }], rows: { skill: [], mcp: [], agent: [] } });
  const papa = 'plugin:skill:pi-pack@team-tools/papa';
  const everyday = profile('Everyday', ['skill:dev', 'skill:pager', papa]), also = profile('Also', ['skill:dev', 'skill:pager', 'skill:gone', papa]);
  home.profiles!.profiles = [everyday, also, profile('Focus', ['skill:dev', papa])];
  const ending = (...changes: [string, Partial<Change>][]) => endedByChanges(home, changes.map(([key, change]) => ({ kind: 'skill', change: { key, on: !!library.skill[key]?.on, except: [], ...change } }))).ended.map(each => each.name);
  assert.deepEqual(profileNowIn(home).inUse.map(each => each.name), ['Everyday', 'Also']);
  assert.deepEqual(ending(['pager', { on: false }]), ['Everyday', 'Also'], 'Off of an item they name ends both: two that match end together');
  assert.deepEqual(ending(['notes', { on: true }]), ['Everyday', 'Also'], 'On of one they leave out, in every tool');
  assert.deepEqual(ending(['notes', { on: true, except: ['copilot-cli', 'codex-cli'] }]), ['Everyday', 'Also'], 'or in one tool only (libraryrow.ts rowClicks.onOnly)');
  assert.deepEqual(ending(['loose', { on: true }]), ['Everyday', 'Also'], 'a found item taken in comes in On');
  assert.deepEqual(ending(['gone', { on: true }]), [], 'an item deleted before, added again, comes in On: Also names it and stays in use, so none is ended');
  assert.deepEqual(ending(['pager', { deleted: true }]), [], 'Delete of an item they name leaves both matching what is left');
  assert.deepEqual(ending(['dev', {}], ['notes', { on: false }], ['pager', { except: ['codex-cli'] }]), [], 'changes that leave each On or Off as it is (a no-op, a tool kept out) end none');
  assert.deepEqual(ending(['papa', { on: false }]), ['Everyday', 'Also'], 'Off of the item papa is placed from turns the plugin’s copy off, which they name');
  assert.deepEqual(ending(['papa', { on: true }]), [], 'and On of it, on already, changes nothing: it is never taken for a found one of his');
  assert.deepEqual(ending(['pager', { on: false }], ['pager', { on: true }]), [], 'later changes of one click apply over earlier ones');
  home.profiles!.profiles = [everyday];
  assert.deepEqual(ending(['gone', { on: true }]), ['Everyday'], 'with Everyday alone in use, the deleted item added again ends it');
  home.profiles!.profiles = [profile('Focus', ['skill:dev', papa])];
  assert.deepEqual(ending(['pager', { on: false }]), [], 'with no profile in use before, none is ended, whichever comes into use');
});

test('The profile preview for Add to selected uses the chosen destinations, including keep-outs for tools managed later', () => {
  const home = viewOf({ library: libraryOf([['skill', 'dev', true]]), rows: { skill: [], mcp: [], agent: [] } });
  const base = profile('Base', ['skill:dev']), work = { ...profile('Work', ['skill:dev', 'skill:notes']), out: { 'skill:notes': ['pi-cli' as const] } };
  home.profiles!.profiles = [base, work];
  home.profiles!.last = 'Base';
  const after = (except: HarnessId[]) => endedByChanges(home, [{ kind: 'skill', change: { key: 'notes', on: true, except } }]).changed?.name;
  assert.equal(after([]), 'Base', 'an unrestricted addition matches neither profile');
  assert.equal(after(['pi-cli', 'codex-cli']), undefined, 'Work matches when notes is added to Claude Code alone');
});

test('Before a Library click that would end the profile in use, from one projection: the profiles it ends and the name it would then have, the one last switched to, changed, unless another comes into use', () => {
  const home = viewOf({ library: libraryOf([['skill', 'dev', true], ['skill', 'pager', true], ['skill', 'notes', false]]), rows: { skill: [], mcp: [], agent: [] } });
  const everyday = profile('Everyday', ['skill:dev', 'skill:pager']), notes = profile('Notes', ['skill:dev', 'skill:pager', 'skill:notes']);
  home.profiles!.profiles = [everyday, notes];
  home.profiles!.last = 'Everyday';
  const after = (key: string, on: boolean) => { const { ended, changed } = endedByChanges(home, [{ kind: 'skill', change: { key, on, except: [] } }]); return [ended.map(each => each.name), changed?.name]; };
  assert.deepEqual(after('pager', false), [['Everyday'], 'Everyday'], 'Off of an item it names: then Everyday · changed');
  assert.deepEqual(after('notes', true), [['Everyday'], undefined], 'On of notes ends Everyday and brings Notes into use: then Notes, and the sentence as before');
  // Switched to Notes last, then notes turned off by hand: Everyday came into use without a switch. A click ending Everyday names
  // Notes after it (the one last switched to).
  home.profiles!.last = 'Notes';
  assert.deepEqual(after('pager', false), [['Everyday'], 'Notes'], 'it ends Everyday; Notes, the one last switched to, is then named changed');
  delete home.profiles!.last;
  assert.deepEqual(after('pager', false), [['Everyday'], undefined], 'with none last switched to: No profile, and the sentence as before');
});

test('Deleting his server ends a profile that names only it, where a plugin’s server of its name in Copilot CLI was on only by it: said after the click, and forecast before', () => {
  const kit: InstalledPlugin = { tool: 'copilot-cli', plugin: 'kit', marketName: 'team', listed: true, items: [{ kind: 'mcp', name: 'issues', description: '' }] };
  const home = (deleted: boolean) => viewOf({ library: libraryOf([['mcp', 'issues', true, deleted]]), rows: { skill: [], mcp: [row('issues')], agent: [] }, installed: [kit], tools: ['copilot-cli'] });
  const before = home(false), after = home(true), mine = profile('Mine', ['mcp:issues']);
  before.profiles!.profiles = after.profiles!.profiles = [mine];
  assert.deepEqual(profileNowIn(before).inUse, [mine], 'kit’s issues is on by his issues’s name (copilotKeptOnBy own)');
  assert.deepEqual(endedProfiles(profileNowIn(before).inUse, profileNowIn(after).inUse), [mine], 'the result after the Delete: kit’s issues is on for no one Mine names');
  const ending = (change: Partial<Change>) => endedByChanges(before, [{ kind: 'mcp', change: { key: 'issues', on: true, except: [], ...change } }]).ended;
  assert.deepEqual([ending({ deleted: true }), ending({ except: ['copilot-cli'] }), ending({ except: ['claude-cli'] })], [[mine], [mine], []], 'forecast for the Delete, and for keeping it out of Copilot CLI; not of another tool');
});

test('The Undo of a switch turns back each item still as the switch left it, decided from each item now', () => {
  const entry = { profile: { toName: 'Dev', on: [{ id: 'mcp:docs', name: 'docs' }], off: [{ id: 'skill:pager', name: 'pager' }, { id: 'skill:notes', name: 'notes' }, { id: 'agent:gone', name: 'gone' }] } };
  // Since the switch: pager was turned back on by hand, docs was turned off by hand, and agent gone was deleted.
  const live = liveItems(libraryOf([['skill', 'pager', true], ['skill', 'notes', false], ['mcp', 'docs', false], ['agent', 'gone', false, true]]), new Set());
  const back = undoPlan(entry, live);
  assert.deepEqual([ids(back.on), ids(back.off)], [['skill:notes'], []]);
  assert.deepEqual(undoPlan({ profile: { toName: 'Old' } }, live), { on: [], off: [], except: [] }, 'an entry from before profiles were sets of items has nothing to undo');
});

test('Where switching to a profile keeps an item out (effectiveOut): with neither field, nowhere of its own (the Library’s keep-outs stand); else the tools outside its `tools`, and its `out` for the item', () => {
  const everyday = profile('Everyday', ['skill:dev', 'skill:pager']), dev = { id: 'skill:dev', except: [] }, pager = { id: 'skill:pager', except: [] };
  assert.equal(effectiveOut(everyday, dev), undefined);
  const twoTools = harnessIds.filter(tool => tool !== 'copilot-cli' && tool !== 'pi-cli');
  assert.deepEqual(effectiveOut({ ...everyday, tools: twoTools }, dev), ['copilot-cli', 'pi-cli'], '`tools` only: out of the unticked tools');
  assert.deepEqual([effectiveOut({ ...everyday, out: { 'skill:dev': ['codex-cli'] } }, dev), effectiveOut({ ...everyday, out: { 'skill:dev': ['codex-cli'] } }, pager)],
    [['codex-cli'], []], '`out` only: its own entry, and an item with none in every tool');
  assert.deepEqual(effectiveOut({ ...everyday, tools: twoTools, out: { 'skill:dev': ['codex-cli', 'pi-cli'] } }, dev), ['copilot-cli', 'codex-cli', 'pi-cli'], 'both: each tool once, in tool order');
  // Only the tools its kind is managed in are the profile's: Pi, not managed here, keeps the Library's keep-out, and Copilot CLI's none.
  const managedTwo = { ...dev, except: ['pi-cli' as const], managed: ['claude-cli', 'codex-cli'] as HarnessId[] };
  assert.deepEqual([effectiveOut({ ...everyday, tools: ['claude-cli'] }, managedTwo), effectiveOut({ ...everyday, tools: without('pi-cli', 'copilot-cli') }, managedTwo)],
    [['codex-cli', 'pi-cli'], ['pi-cli']]);
  // An untick leaves out that one tool, every other (managed now or later) still in; a tick puts it back.
  assert.deepEqual([withTool(everyday, 'codex-cli', false), withTool({ ...everyday, tools: without('codex-cli') }, 'codex-cli', true)], [without('codex-cli'), [...without('codex-cli'), 'codex-cli']]);
});

test('In use compares keep-outs for a profile that holds them: a keep-out made by hand on the Library ends a format 4 profile’s use, and leaves a format 3 one in use; a tool not managed counts for neither', () => {
  const library = libraryOf([['skill', 'dev', true], ['skill', 'pager', false]]);
  library.skill.dev!.except = ['codex-cli'];
  const live = liveItems(library, new Set());
  const older = profile('Everyday', ['skill:dev']), owns: Profile = { ...profile('Focused', ['skill:dev']), out: {} };
  assert.deepEqual(inUse([older, owns], live, []).map(each => each.name), ['Everyday']);
  const plan = switchPlan(owns, live);
  assert.deepEqual([ids(plan.on), ids(plan.off), plan.except.map(turn => [turn.item.id, turn.to])], [[], [], [['skill:dev', []]]]);
  assert.deepEqual(inUse([{ ...owns, out: { 'skill:dev': ['codex-cli'] } }], live, []).map(each => each.name), ['Focused'], 'its own keep-out, the same one');
  // Pi unticked in the profile while Pi is not managed: nothing would be written there, so it is in use and counts no change.
  const managed = live.map(item => ({ ...item, managed: ['claude-cli', 'codex-cli'] as HarnessId[] })), noPi: Profile = { ...owns, tools: without('pi-cli'), out: { 'skill:dev': ['codex-cli'] } };
  assert.deepEqual([inUse([noPi], managed, []).length, listedChanges(noPi, managed, []).retooled], [1, []]);
  // Said before a Library click as after it: keeping dev out of Pi ends a profile that holds its keep-outs.
  const home = viewOf({ library: libraryOf([['skill', 'dev', true]]), rows: { skill: [row('dev')], mcp: [], agent: [] } });
  home.profiles.profiles = [{ ...profile('Focused', ['skill:dev']), out: {} }];
  assert.deepEqual(endedByChanges(home, [{ kind: 'skill', change: { key: 'dev', on: true, except: ['pi-cli'] } }]).ended.map(each => each.name), ['Focused']);
});

test('A switch that changes where items are says so from one list: the header’s clause, a row under Changes tools saying where, a row turning on where it won’t be, the menus’ card, and History’s line after', () => {
  const library = libraryOf([['skill', 'dev', true], ['skill', 'pager', true], ['skill', 'notes', false], ['skill', 'old', true]]);
  library.skill.pager!.except = ['codex-cli'];
  library.skill.notes!.except = ['pi-cli'];
  const live = liveItems(library, new Set());
  assert.deepEqual(listedChanges(profile('Plain', ['skill:notes']), live, []).on, [{ id: 'skill:notes', said: 'Turns on, not in Pi' }], 'the Library’s keep-out, for a profile with neither field');
  const noCodex: Profile = { ...profile('Focused', ['skill:dev', 'skill:pager', 'skill:notes']), tools: without('codex-cli'), out: {} };
  const listed = listedChanges(noCodex, live, []);
  assert.deepEqual([listed.on, listed.off, listed.retooled], [[{ id: 'skill:notes', said: 'Turns on' }], [{ id: 'skill:old', said: 'Turns off' }], [{ id: 'skill:dev', said: 'Out of Codex' }]],
    'pager is out of Codex already; notes turns on out of Codex (the profile’s Tools say so), counted once, as on');
  const words = switchPreview(noCodex, live, []);
  assert.deepEqual([words.line, words.card], ['Turns on 1 · Turns off 1 · Out of Codex 1', 'Switching turns 1 item on and 1 off. 1 item out of Codex'], 'the rows’ own words');
  const four: Profile = { ...noCodex, tools: ['claude-cli'], out: { 'skill:pager': [] } };
  assert.deepEqual(listedChanges(four, live, []).retooled, [{ id: 'skill:dev', said: 'Out of 5 tools', full: 'Out of Copilot CLI, Codex, Pi, OpenCode and Antigravity' },
    { id: 'skill:pager', said: 'Out of 4 tools', full: 'Out of Copilot CLI, Pi, OpenCode and Antigravity' }]);
  assert.equal(switchPreview(four, live, []).line, 'Turns on 1 · Turns off 1 · Changes tools 2', 'they leave different tools: counted');
  const back: Profile = { ...profile('Back', ['skill:pager']), out: {} };
  assert.deepEqual([listedChanges(back, live, []).retooled, switchPreview(back, live, []).line], [[{ id: 'skill:pager', said: 'Back in Codex' }], 'Turns off 2 · Changes tools 1']);
  assert.equal(switchPreview({ ...back, items: ['skill:pager', 'skill:dev', 'skill:old'] }, live, []).line, 'Changes tools 1');
  const entry = { toName: 'Focused', on: [{ id: 'skill:notes', name: 'notes' }], off: [], except: [{ id: 'skill:dev', name: 'dev', wasExcept: [], nowExcept: ['codex-cli' as const] },
    { id: 'skill:pager', name: 'pager', wasExcept: [], nowExcept: ['codex-cli' as const] }, { id: 'skill:notes', name: 'notes', wasExcept: ['pi-cli' as const], nowExcept: ['codex-cli' as const] }] };
  assert.deepEqual(entryTurns(entry).retooled, entry.except.slice(0, 2), 'notes, turned on, is counted as on');
  assert.deepEqual([changeWords(entryTurns(entry), { on: 0, off: 0 }, 'did'), changeWords({ on: [], off: [], retooled: [entry.except[0]!, { wasExcept: ['codex-cli'], nowExcept: [] }] }, { on: 0, off: 0 }, 'did')],
    ['1 item turned on. 2 items now out of Codex', '2 items changed tools']);
  assert.deepEqual([saveProfileWords('Everyday', 'apply'), saveProfileWords('Everyday', 'in-use'), saveProfileWords('Focused coding', 'other'), saveProfileWords('Focused coding', 'other', true)], [
    'Saved to Everyday. Your tools stay as they are until you press Apply to my tools.',
    'Saved to Everyday. Your tools stay as they are.',
    'Saved to Focused coding. Your tools change when you switch to it.',
    'Saved to Focused coding. Your tools change when you switch to it. Other profiles keep their tool choices.'], 'what saving a profile says for each state and migration');
  assert.deepEqual([toolsOf(noCodex, ['claude-cli', 'codex-cli', 'pi-cli']), toolsOf(back, ['claude-cli', 'codex-cli'])], [['claude-cli', 'pi-cli'], ['claude-cli', 'codex-cli']],
    'the managed tools a profile applies to, as its Tools strip ticks them and the list counts them');
});

test('A switch is planned against where it leaves things: an On server Copilot CLI blocks is not turned on there by a profile that keeps it out of Copilot CLI, and a server of his of a plugin’s name keeps that name on there only where the profile will have it', () => {
  const library = libraryOf([['mcp', 'issues', true]]);
  const blocked = liveItems(library, new Set()).map(item => ({ ...item, copilotOff: 'issues' }));
  const noCopilot: Profile = { ...profile('Quiet', ['mcp:issues']), tools: without('copilot-cli'), out: {} };
  const plan = switchPlan(noCopilot, blocked);
  assert.deepEqual([ids(plan.on), listedChanges(noCopilot, blocked, []).retooled.map(row => row.said)], [[], ['Out of Copilot CLI']], 'its off-switch is left, and it leaves Copilot CLI');
  assert.deepEqual(ids(switchPlan(profile('Old', ['mcp:issues']), blocked).on), ['mcp:issues'], 'a profile with neither field clears it, as before');
  const copy: PluginCopy = { tool: 'copilot-cli', on: false, way: 'switch', target: { libraryKey: 'x' }, sharesWith: { own: ['mcp:issues'], plugins: [], out: [] } };
  const item = { id: 'plugin:mcp:docs@team/issues' }, his = profile('Mine', ['mcp:issues']);
  assert.deepEqual([copilotKeptOnBy(his, item, copy), copilotKeptOnBy({ ...his, out: { 'mcp:issues': ['copilot-cli'] } }, item, copy)], [{ by: 'own' }, undefined], 'his own, kept out of Copilot CLI by the profile, keeps nothing on there');
  const keptOutNow = { ...copy, sharesWith: { own: ['mcp:issues'], plugins: [], out: ['mcp:issues'] } };
  assert.deepEqual([copilotKeptOnBy(his, item, keptOutNow), copilotKeptOnBy({ ...his, out: {} }, item, keptOutNow)], [undefined, { by: 'own' }], 'kept out now: as now with neither field, let in by one that holds them');
});

test('A ticked item’s own tools in a profile: those it applies in that hold the item’s kind, ticked where a switch puts it; a tick changes that one tool of that one item, an older profile filled in from the Library first so no other row moves', () => {
  const library = libraryOf([['skill', 'notes', true], ['skill', 'pager', true], ['agent', 'writer', true]]);
  library.skill.pager!.except = ['codex-cli', 'pi-cli'];
  // Pi is not managed here, and Antigravity holds no agent.
  const live = liveItems(library, new Set(), ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli']), [notes, pager, writer] = live;
  const everyday = profile('Everyday', ['skill:notes', 'skill:pager', 'agent:writer', 'skill:gone']);
  assert.deepEqual([itemTools(everyday, notes!), itemTools(everyday, pager!), itemTools(everyday, writer!).shown], [
    { shown: ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'], ticked: ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'] },
    { shown: ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'], ticked: ['claude-cli', 'copilot-cli', 'antigravity-cli'] },
    ['claude-cli', 'copilot-cli', 'codex-cli']], 'an older profile shows the Library’s keep-outs');
  // The first untick on an older profile fills in every ticked item’s keep-outs (Pi’s too, which isn’t managed here), so pager keeps its own.
  const out = outWithTool(everyday, live, 'skill:notes', 'copilot-cli', false);
  assert.deepEqual(out, { 'skill:pager': ['codex-cli', 'pi-cli'], 'skill:notes': ['copilot-cli'] });
  assert.deepEqual(switchPlan({ ...everyday, out }, live).except.map(turn => [turn.item.id, turn.to]), [['skill:notes', ['copilot-cli']]], 'only notes changes tools');
  assert.deepEqual(outWithTool({ ...everyday, out }, live, 'skill:notes', 'copilot-cli', true), { 'skill:pager': ['codex-cli', 'pi-cli'], 'skill:notes': [] }, 'ticked back: none of its own');
  // A profile that holds its own keep-outs is the map: its empty entry stands over the Library’s, a dormant id’s entry is kept, and its
  // Applies in never goes into an item’s entry, so ticking Codex back there puts the item back in Codex.
  const focused: Profile = { ...profile('Focused', ['skill:notes', 'skill:pager']), tools: without('codex-cli'), out: { 'skill:pager': [], 'skill:gone': ['claude-cli'] } };
  assert.deepEqual(itemTools(focused, pager!), { shown: ['claude-cli', 'copilot-cli', 'antigravity-cli'], ticked: ['claude-cli', 'copilot-cli', 'antigravity-cli'] });
  const kept = outWithTool(focused, live, 'skill:pager', 'antigravity-cli', false);
  assert.deepEqual(kept, { 'skill:pager': ['antigravity-cli'], 'skill:gone': ['claude-cli'] });
  assert.deepEqual(itemTools({ ...focused, tools: withTool(focused, 'codex-cli', true), out: kept }, pager!).ticked, ['claude-cli', 'copilot-cli', 'codex-cli']);
  // A keep-out in a tool outside Applies in now stays through a tick in another, for when that tool is ticked back.
  const outside = { ...focused, out: { 'skill:notes': ['codex-cli' as const] } };
  assert.deepEqual([outWithTool(outside, live, 'skill:notes', 'claude-cli', false), itemTools(outside, notes!).ticked], [{ 'skill:notes': ['codex-cli', 'claude-cli'] }, ['claude-cli', 'copilot-cli', 'antigravity-cli']]);
  // Narrowing Applies in drops any checked personal item left with zero eligible in-scope tools (retaining its `out` entry, and seeding `out` on an older profile).
  const narrowLive = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'pager', true]]), new Set(), ['claude-cli', 'copilot-cli', 'codex-cli']);
  const scoped: Profile = { ...profile('Scoped', ['skill:notes', 'skill:pager', 'skill:gone']), out: { 'skill:notes': ['copilot-cli', 'codex-cli'], 'skill:pager': [] } };
  assert.deepEqual(toolsEdit(scoped, narrowLive, 'claude-cli', false), { tools: without('claude-cli'), items: ['skill:pager', 'skill:gone'] }, 'drops notes cleanly, keeps pager, dormant id, and existing out map');
  assert.deepEqual(toolsEdit(scoped, narrowLive, 'codex-cli', false), { tools: without('codex-cli') }, 'keeps items when every checked item still has an eligible tool');
  assert.deepEqual(toolsEdit({ ...scoped, tools: without('claude-cli') }, narrowLive, 'claude-cli', true), { tools: [...without('claude-cli'), 'claude-cli'] }, 're-enabling a tool sends tools alone');
  const legacyLib = libraryOf([['skill', 'notes', true], ['skill', 'pager', true]]);
  legacyLib.skill.notes!.except = ['copilot-cli', 'codex-cli'];
  const legacyLive = liveItems(legacyLib, new Set(), ['claude-cli', 'copilot-cli', 'codex-cli']);
  assert.deepEqual(toolsEdit(profile('Legacy', ['skill:notes', 'skill:pager']), legacyLive, 'claude-cli', false),
    { tools: without('claude-cli'), items: ['skill:pager'], out: { 'skill:notes': ['copilot-cli', 'codex-cli'] } },
    'older profile evaluates against Library keep-outs and seeds out so dropped item keeps its prior exclusions');
});

test('With no switch to go by, the one profile in use is remembered when what is on stops matching it: named `Everyday · changed` with its own card while a switch to it would change something; edits keep it while two in use, a switch, its deletion or emptying forget it', () => {
  const live = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', true]]), new Set());
  const drifted = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', false]]), new Set());
  const everyday = profile('Everyday', ['skill:notes', 'agent:writer']), focus = profile('Focus', ['skill:notes', 'skill:draft']);
  type Seen = Parameters<typeof inferredNow>[1];
  const seen = (profiles: Profile[], items = live, last?: string): Seen => ({ view: { profiles, ...(last ? { last } : {}) }, live: items, plugins: [] });
  /** One observation after another, as main.ts followProfiles makes them: each view carries what the one before it remembered. */
  const follow = (before: Seen | undefined, now: Seen): Seen => { const inferred = inferredNow(before, now); return { ...now, view: { ...now.view, ...(inferred ? { inferred } : {}) } }; };
  const launch = follow(undefined, seen([everyday, focus]));
  assert.equal(launch.view.inferred, 'Everyday', 'at launch Everyday alone is in use');
  const handOff = follow(launch, seen([everyday, focus], drifted));
  assert.deepEqual(profileNow(handOff.view, drifted, []), { inUse: [], changed: everyday, canSwitchBack: true, inferred: true, name: 'Everyday · changed' }, 'a hand click');
  assert.deepEqual([nameNow(profileNow(handOff.view, drifted, []), everyday), changedCard('Everyday', true, true), changedCard('Everyday', true)], ['Everyday · changed',
    'Everyday was in use earlier. What is on now differs from it. Everyday itself is as you saved it; applying it sets what Central Knot manages as it says.',
    'What is on differs from Everyday, the profile in use. Everyday itself is as you saved it; applying it sets what Central Knot manages as it says.']);
  assert.equal(profileNow(follow(handOff, seen([everyday, focus])).view, live, []).name, 'Everyday', 'Undo by hand: in use again');
  const renamed = follow(handOff, seen([{ ...everyday, name: 'Daily' }, focus], drifted));
  assert.equal(profileNow(renamed.view, drifted, []).name, 'Daily · changed', 'a rename keeps it');
  // Forgotten: two in use at once (a later mismatch can’t tell which), one switched to (History’s, which stands), and Everyday deleted.
  const both = follow(launch, seen([everyday, focus, { ...everyday, id: 'Same', name: 'Same' }]));
  assert.deepEqual([both.view.inferred, profileNow(follow(both, seen([everyday, focus, { ...everyday, id: 'Same', name: 'Same' }], drifted)).view, drifted, []).name], [undefined, 'No profile']);
  assert.deepEqual([follow(launch, seen([everyday, focus], live, 'Focus')).view.inferred, follow(handOff, seen([focus], drifted)).view.inferred], [undefined, undefined]);
  // Editing an inferred in-use profile keeps it in use (`Everyday · changed`) across edits; emptying it clears `inferred`.
  const ticked = { ...everyday, items: [...everyday.items, 'skill:draft'] };
  assert.equal(follow(launch, seen([ticked, focus])).view.inferred, 'Everyday', 'editing an inferred in-use profile keeps inferred');
  assert.equal(follow(handOff, seen([ticked, focus], drifted)).view.inferred, 'Everyday', 'further edits while changed keep inferred');
  assert.equal(follow(launch, seen([{ ...everyday, items: [] }, focus])).view.inferred, undefined, 'emptying an inferred profile clears inferred');
  // Its keep-outs filled in from the Library (profiles.ts saveProfile, after a Tools untick on another profile) keeps it.
  assert.equal(follow(launch, seen([{ ...everyday, out: {} }, focus], drifted)).view.inferred, 'Everyday');
  // Reordered items, tools and `out` keys/arrays in profiles.json keep `Everyday · changed`.
  const shaped: Profile = { ...everyday, items: ['skill:notes', 'agent:writer'], tools: ['claude-cli', 'codex-cli'], out: { 'skill:notes': ['pi-cli', 'opencode-cli'], 'agent:writer': [] } };
  const reordered: Profile = { ...everyday, items: ['agent:writer', 'skill:notes'], tools: ['codex-cli', 'claude-cli'], out: { 'agent:writer': [], 'skill:notes': ['opencode-cli', 'pi-cli'] } };
  const shapedLive = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', true]]), new Set(), ['claude-cli', 'codex-cli']);
  const shapedDrifted = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', false]]), new Set(), ['claude-cli', 'codex-cli']);
  const shapedLaunch = follow(undefined, seen([shaped, focus], shapedLive));
  assert.equal(follow(shapedLaunch, seen([reordered, focus], shapedDrifted)).view.inferred, 'Everyday', 'reordered arrays/keys keep inferred');
  // An unresolvable `last` does not block an inferred match; a read-only home still shows `Everyday · changed` while omitting Apply from its menu.
  assert.equal(follow(undefined, seen([everyday, focus], live, 'deleted-id')).view.inferred, 'Everyday');
  assert.deepEqual(statusMenuRows([everyday, focus], profileNow(handOff.view, drifted, []), drifted, [], false).map(r => r.kind),
    ['changed-heading', 'see-changes', 'profile'], 'read-only home keeps Everyday · changed and See changes…, without offering Apply');
  // Only while a switch would change something: Everyday’s items deleted since can’t be brought back by one.
  const deleted = liveItems(libraryOf([['skill', 'notes', true, true], ['skill', 'draft', false], ['skill', 'extra', true], ['agent', 'writer', true, true]]), new Set());
  assert.equal(profileNow(follow(handOff, seen([everyday, focus], deleted)).view, deleted, []).name, 'No profile');
  // Before a Library click, from the same rule: turning writer off would name Everyday changed.
  const home = viewOf({ library: libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', true]]), rows: { skill: [], mcp: [], agent: [] } });
  home.profiles = { profiles: [everyday, focus], inferred: 'Everyday' };
  assert.deepEqual(endedByChanges(home, [{ kind: 'agent', change: { key: 'writer', on: false, except: [] } }]), { ended: [everyday], changed: everyday });
});

/** A plugin as the home records it (pluginrecord.ts PluginEntry), as the view carries it. */
type Recorded = { id: string; plugin: string; marketName: string; on: boolean };
/** A home's view as the Profiles page reads it: each kind's rows and library (types.ts LibraryView), the plugins installed whole and those recorded. */
function viewOf({ rows, library, installed = [], recorded = [], tools = ['claude-cli', 'pi-cli'] }: { rows: Record<ItemKind, LibraryFacts[]>; library: Libraries; installed?: InstalledPlugin[]; recorded?: Recorded[]; tools?: HarnessId[] }) {
  const kind = (which: ItemKind) => ({ tools, items: rows[which], library: library[which] });
  return { skills: kind('skill'), mcp: kind('mcp'), agents: kind('agent'), pluginItems: installed, profiles: { profiles: [], plugins: recorded } } as unknown as HomeView;
}
/** A row of the Library as the kind's view gives it: `plugin`, a tool with no copy of its own that has it through that plugin. */
const row = (key: string, plugin?: Partial<Record<HarnessId, ThroughPlugin>>): LibraryFacts => ({ key, name: key, description: '', copies: {}, on: false, except: [], cannot: {}, edited: [], ...(plugin ? { plugin } : {}) });

test('The Profiles page says what the Library lists that no profile can tick, items only found in a tool; a plugin’s items are ticked as the plugin’s', () => {
  // In Central Knot: notes (Claude Code also has it through document-tools, so that plugin's notes is notes' own row), pager,
  // and papa, which Pi has from the plugin pi-pack. document-tools brings pdf and forms into Claude Code: rows of their own.
  // Only found in a tool: the skill loose (deleted from Central Knot once, and a tool has it again) and the MCP server docs.
  const library = libraryOf([['skill', 'notes', true], ['skill', 'pager', false], ['skill', 'papa', true], ['skill', 'loose', true, true]]);
  library.skill.papa!.source = 'pi-pack-id';
  const throughDocs = { 'claude-cli': { plugin: 'document-tools', marketplace: 'team-tools' } };
  const home = viewOf({ library, recorded: [{ id: 'pi-pack-id', plugin: 'pi-pack', marketName: 'team-tools', on: true }],
    rows: { skill: [row('notes', throughDocs), row('pager'), row('papa'), row('loose')], mcp: [row('docs')], agent: [] },
    installed: [{ tool: 'claude-cli', plugin: 'document-tools', marketName: 'team-tools', listed: true, items: ['notes', 'pdf', 'forms'].map(name => ({ kind: 'skill', name, description: '' })) }] });
  assert.deepEqual(ids(homeItems(home)), ['skill:notes', 'skill:pager'], 'the person’s own items: what is in Central Knot, not linked to a plugin');
  assert.deepEqual(pluginLive(home).map(item => item.id).sort(), ['plugin:skill:document-tools@team-tools/forms', 'plugin:skill:document-tools@team-tools/notes',
    'plugin:skill:document-tools@team-tools/pdf', 'plugin:skill:pi-pack@team-tools/papa'], 'the plugins’ items, each listed as its plugin’s');
  const found = leftOutItems(home);
  assert.deepEqual(found.map(entry => [entry.kind, entry.page, entry.facts.key]), [['mcp', 'mcp', 'docs'], ['skill', 'skills', 'loose']],
    'leftOutItems lists only found items across kinds, sorted alphabetically');
  // Case-insensitive sort, tie-breaking by KINDS index (skill -> mcp -> agent) then facts.key.
  const tiedHome = viewOf({
    library: libraryOf([]),
    rows: {
      skill: [{ ...row('z-skill'), name: 'Zeta' }, { ...row('alpha-2'), name: 'Alpha' }, { ...row('alpha-1'), name: 'alpha' }],
      mcp: [{ ...row('alpha-m'), name: 'alpha' }],
      agent: [{ ...row('alpha-a'), name: 'Alpha' }, { ...row('beta-a'), name: 'beta' }],
    },
  });
  assert.deepEqual(leftOutItems(tiedHome).map(e => `${e.kind}:${e.facts.key}`),
    ['skill:alpha-1', 'skill:alpha-2', 'mcp:alpha-m', 'agent:alpha-a', 'agent:beta-a', 'skill:z-skill'],
    'leftOutItems sorts case-insensitively, tie-breaking by kind order then key');

  const ofKinds = (...kinds: ItemKind[]): Pick<FoundEntry, 'kind'>[] => kinds.map(kind => ({ kind }));
  const words = [
    leftOutWords(found),
    leftOutWords(ofKinds('skill')),
    leftOutWords(ofKinds('mcp'), { addable: 0 }),
    leftOutWords(ofKinds('mcp'), { addable: 0, open: true }),
    leftOutWords(ofKinds('skill', 'skill', 'skill', 'skill', 'agent')),
    leftOutWords(ofKinds('skill', 'skill', 'skill', 'skill', 'agent'), { addable: 3 }),
    leftOutWords(ofKinds('skill', 'skill', 'skill', 'skill', 'agent'), { addable: 0 }),
    leftOutWords(ofKinds('skill', 'skill', 'skill', 'skill', 'agent'), { addable: 0, open: true }),
    leftOutWords(ofKinds('skill'), { open: true }),
    leftOutWords(ofKinds('skill', 'mcp'), { readOnly: true }),
    leftOutWords(ofKinds('skill', 'mcp'), { readOnly: true, open: true }),
    leftOutWords(ofKinds('skill'), { find: 'draft', total: 5 }),
    leftOutWords(ofKinds('skill'), { find: 'draft', total: 5, open: true }),
    leftOutWords(Array.from({ length: 50 }, () => ({ kind: 'skill' as const }))),
  ];
  assert.deepEqual(words[0], {
    line: 'Found, not added 2',
    title: '1 skill and 1 MCP server in your tools aren’t in Central Knot yet. Open to add them to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[1], {
    line: 'Found, not added 1',
    title: '1 skill in your tools isn’t in Central Knot yet. Open to add it to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[2], {
    line: 'Found, not added 1',
    title: '1 MCP server in your tools isn’t in Central Knot yet. None can be added now. Open to see why.',
  });
  assert.deepEqual(words[3], {
    line: 'Found, not added 1',
    title: '1 MCP server in your tools isn’t in Central Knot yet.',
  });
  assert.deepEqual(words[4], {
    line: 'Found, not added 5',
    title: '4 skills and 1 agent in your tools aren’t in Central Knot yet. Open to add them to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[5], {
    line: 'Found, not added 5',
    title: '4 skills and 1 agent in your tools aren’t in Central Knot yet. Open to add those that can be added, then tick them here.',
  });
  assert.deepEqual(words[6], {
    line: 'Found, not added 5',
    title: '4 skills and 1 agent in your tools aren’t in Central Knot yet. None can be added now. Open to see why.',
  });
  assert.deepEqual(words[7], {
    line: 'Found, not added 5',
    title: '4 skills and 1 agent in your tools aren’t in Central Knot yet.',
  });
  assert.deepEqual(words[8], {
    line: 'Found, not added 1',
    title: '1 skill in your tools isn’t in Central Knot yet. Add it to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[9], {
    line: 'Found, not added 2',
    title: '1 skill and 1 MCP server in your tools aren’t in Central Knot yet.',
  });
  assert.deepEqual(words[10], {
    line: 'Found, not added 2',
    title: '1 skill and 1 MCP server in your tools aren’t in Central Knot yet.',
  });
  assert.deepEqual(words[11], {
    line: 'Found, not added 1',
    title: '1 skill matching “draft” isn’t in Central Knot yet (5 total). Open to add it to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[12], {
    line: 'Found, not added 1',
    title: '1 skill matching “draft” isn’t in Central Knot yet (5 total). Add it to Central Knot before ticking in a profile.',
  });
  assert.deepEqual(words[13], {
    line: 'Found, not added 50',
    title: '50 skills in your tools aren’t in Central Knot yet. Open to add them to Central Knot before ticking in a profile.',
  });
  for (const said of words) {
    assert.ok(said && !/Library/i.test(`${said.line} ${said.title}`), 'leftOutWords never mentions the Library');
  }

  // Everything in Central Knot; gone, deleted, still linked to pi-pack (no row anywhere); and a plugin's item only on a row of the
  // person's own: nothing left out.
  const kept = libraryOf([['skill', 'notes', true], ['skill', 'gone', false, true], ['agent', 'writer', false]]);
  kept.skill.gone!.source = 'pi-pack-id';
  const all = viewOf({ library: kept, recorded: [{ id: 'pi-pack-id', plugin: 'pi-pack', marketName: 'team-tools', on: true }],
    rows: { skill: [row('notes', throughDocs)], mcp: [], agent: [row('writer')] },
    installed: [{ tool: 'claude-cli', plugin: 'document-tools', marketName: 'team-tools', listed: true, items: [{ kind: 'skill', name: 'notes', description: '' }] }] });
  assert.deepEqual(ids(homeItems(all)), ['skill:notes', 'agent:writer']);
  assert.deepEqual(leftOutItems(all), []);
  assert.equal(leftOutWords(leftOutItems(all)), undefined, 'no line');
});

// ---------- A plugin's items: what a switch will change, tool by tool ----------
// document-tools from the marketplace team-tools brings the skills pdf-reader and spreadsheet (each in a folder of its name).
// Claude Code has no switch for one skill of a plugin; Codex has one; Pi takes no plugins, so it has the plugin's items placed,
// as library items linked to the plugin.

const DOCS: Recorded = { id: 'docs-id', plugin: 'document-tools', marketName: 'team-tools', on: true };
const pdfId = 'plugin:skill:document-tools@team-tools/pdf-reader', sheetId = 'plugin:skill:document-tools@team-tools/spreadsheet';
const skill = (name: string) => ({ kind: 'skill' as const, name, keyName: name, description: '' });
/** document-tools as one tool has it installed. */
const docsIn = (tool: HarnessId, extra: Partial<InstalledPlugin> = {}): InstalledPlugin =>
  ({ tool, plugin: 'document-tools', marketName: 'team-tools', listed: true, items: [skill('pdf-reader'), skill('spreadsheet')], ...extra });
/**
 * A home with Claude Code, Copilot CLI, Codex and Pi: `installed`, each tool's install of document-tools; `placed`, its skills in
 * Pi (linked to it unless `source` says otherwise); `own`, the person's own items; `mcp`, the MCP servers' rows of the Library;
 * `docs`, what the home records of document-tools beside DOCS.
 */
function docsHome(installed: InstalledPlugin[], placed: { key: string; on: boolean; except?: HarnessId[]; source?: string }[] = [], own: [ItemKind, string, boolean][] = [], mcp: LibraryFacts[] = [], docs: Partial<Recorded> = {}) {
  const library = libraryOf([...own, ...placed.map(({ key, on }): [ItemKind, string, boolean] => ['skill', key, on])]);
  for (const { key, except = [], ...item } of placed) Object.assign(library.skill[key]!, { except, source: 'source' in item ? item.source : DOCS.id });
  return viewOf({ library, recorded: [{ ...DOCS, ...docs }], installed, tools: ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'], rows: { skill: [], mcp, agent: [] } });
}
/** Each plugin item's copies, one word list per tool: "codex-cli on", or with how a switch meets it where that isn't its own switch. */
const copiesIn = (home: HomeView) => Object.fromEntries(pluginLive(home).map(item => [item.id, item.copies.map(copy => `${copy.tool} ${copy.on ? 'on' : 'off'}${copy.way === 'switch' ? '' : ` ${copy.way}`}`)]));

test('His case: a plugin’s skill in Claude Code, Codex and Pi turns off in Codex and Pi for a profile that leaves it out, stays on in Claude Code with its ticked sibling (the plugin is whole there), and comes back for one that has it', () => {
  const work = profile('Work', [pdfId, sheetId]), other = profile('Other', [sheetId]);
  const before = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [{ key: 'pdf-reader', on: true }, { key: 'spreadsheet', on: true }]);
  assert.deepEqual(copiesIn(before)[pdfId], ['claude-cli on whole', 'codex-cli on', 'pi-cli on'], 'one item, whichever way each tool has it');
  assert.deepEqual([pluginItemsAgree(work, pluginLive(before)), pluginItemsAgree(other, pluginLive(before))], [true, false]);
  assert.deepEqual(pluginPlan(other, pluginLive(before)), [{ id: pdfId, on: [], off: ['codex-cli', 'pi-cli'], held: [] }]);
  // What a switch acts on in each: the copy installed whole, as the Library's switch takes it (pluginswitch.ts); Pi's library item.
  assert.deepEqual(pluginLive(before).find(item => item.id === pdfId)!.copies.map(({ target }) => ('libraryKey' in target ? target : [target.tool, target.name])),
    [['claude-cli', 'pdf-reader'], ['codex-cli', 'pdf-reader'], { libraryKey: 'pdf-reader' }]);
  // As that switch leaves it: off by Codex's own switch, Pi's copy out (its library item Off), on in Claude Code.
  const after = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { skillsOff: ['pdf-reader'] })], [{ key: 'pdf-reader', on: false }, { key: 'spreadsheet', on: true }]);
  assert.deepEqual(copiesIn(after)[pdfId], ['claude-cli on whole', 'codex-cli off', 'pi-cli off']);
  assert.deepEqual([pluginItemsAgree(work, pluginLive(after)), pluginItemsAgree(other, pluginLive(after))], [false, true], 'Other agrees with Claude Code’s copy on');
  assert.deepEqual(pluginPlan(work, pluginLive(after)), [{ id: pdfId, on: ['codex-cli', 'pi-cli'], off: [], held: [] }]);
  // The person's own items are none of these: the plugin's items are listed and switched as the plugin's.
  assert.deepEqual(ids(homeItems(after)), []);
});

test('A profile that leaves out one skill of a plugin turns that one alone: its sibling, and the plugin, are left as they are in every tool', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [{ key: 'pdf-reader', on: true }, { key: 'spreadsheet', on: true }]);
  assert.deepEqual(pluginPlan(profile('Sheets', [sheetId]), pluginLive(home)), [{ id: pdfId, on: [], off: ['codex-cli', 'pi-cli'], held: [] }]);
});

test('A copy Pi edited, let go of its plugin, is the person’s own item: the plugin’s id goes dormant there, and his own is another id', () => {
  // The pass let pdf-reader go when Pi's copy was edited (library.ts A PLUGIN, let go): it is linked to nothing now.
  const work = profile('Work', [pdfId]);
  const piOnly = docsHome([], [{ key: 'pdf-reader', on: true, source: undefined }]);
  assert.deepEqual([pluginLive(piOnly), ids(homeItems(piOnly))], [[], ['skill:pdf-reader']]);
  assert.deepEqual([pluginPlan(work, pluginLive(piOnly)), pluginItemsAgree(work, pluginLive(piOnly))], [[], true], 'dormant: nothing to plan, nothing against it');
  // Where Codex still has the plugin installed, the plugin's item is Codex's alone.
  assert.deepEqual(copiesIn(docsHome([docsIn('codex-cli')], [{ key: 'pdf-reader', on: true, source: undefined }]))[pdfId], ['codex-cli on']);
});

test('A profile applies to its tools for a plugin’s items too: a tool it leaves unticked gets no switch of theirs, and its copy there agrees whatever it is', () => {
  const after = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { skillsOff: ['pdf-reader'] })], [{ key: 'pdf-reader', on: false }, { key: 'spreadsheet', on: true }]);
  const noCodex: Profile = { ...profile('Work', [pdfId, sheetId]), tools: without('codex-cli'), out: {} };
  assert.deepEqual(pluginPlan(noCodex, pluginLive(after)), [{ id: pdfId, on: ['pi-cli'], off: [], held: [] }], 'Pi turned on, Codex left as it is');
  // One that ticks none of it would turn the whole plugin off in Claude Code; with Claude Code unticked, it leaves it there.
  const none = profile('None', ['skill:gone']);
  assert.deepEqual([wholeTurns(none, pluginLive(after)).length, wholeTurns({ ...none, tools: without('claude-cli') }, pluginLive(after)).length], [1, 0]);
});

test('A plugin’s item has an id of its own form, `plugin:` before its kind, which no item of the person’s own can have, whatever its name holds', () => {
  // His own server is named, letter for letter, as document-tools' issues is keyed.
  const home = docsHome([docsIn('codex-cli', { items: [{ kind: 'mcp', name: 'issues', description: '' }] })], [], [['mcp', 'document-tools@team-tools/issues', true]]);
  assert.deepEqual([ids(homeItems(home)), pluginLive(home).map(item => item.id)], [['mcp:document-tools@team-tools/issues'], ['plugin:mcp:document-tools@team-tools/issues']]);
});

test('In Copilot CLI one exact server name is one switch: kept on without holding when the profile names another member (his own or another plugin’s), turned off when it names neither; case differs is two names', () => {
  const issues = { kind: 'mcp' as const, name: 'issues', description: '' }, issuesId = 'plugin:mcp:document-tools@team-tools/issues';
  const installs = [docsIn('copilot-cli', { items: [issues] }), docsIn('codex-cli', { items: [issues] })];
  /** The person's own server in Copilot CLI, spelled as its file has it (types.ts ToolCopy `folder`). */
  const mine = (spelled: string) => ({ ...row('issues'), copies: { 'copilot-cli': { folder: spelled } } }) as unknown as LibraryFacts;
  const quiet = profile('Quiet', ['mcp:issues']), neither = profile('Neither', []);
  const plan = (prof: Profile, home: HomeView) => pluginPlan(prof, pluginLive(home)).map(each => [each.id, each.on, each.off, each.held]);
  // Profile has his own `issues` (same exact name): stays on in Copilot CLI (no hold, copilotKeptOnBy says 'own'), turns off in Codex.
  const sameName = docsHome(installs, [], [['mcp', 'issues', true]], [mine('issues')]);
  assert.deepEqual(plan(quiet, sameName), [[issuesId, [], ['codex-cli'], []]]);
  const copilotCopy = pluginLive(sameName).find(item => item.id === issuesId)!.copies.find(copy => copy.tool === 'copilot-cli')!;
  assert.deepEqual(copilotKeptOnBy(quiet, { id: issuesId }, copilotCopy), { by: 'own' });
  // Profile has neither: turns off in both Copilot CLI and Codex in one plan (no hold).
  assert.deepEqual(plan(neither, sameName), [[issuesId, [], ['copilot-cli', 'codex-cli'], []]]);
  // Another plugin's server of that exact name there: profile wanting one keeps Copilot CLI on (copilotKeptOnBy says 'plugin'); neither turns both off.
  const tracker: InstalledPlugin = { tool: 'copilot-cli', plugin: 'tracker', marketName: 'team-tools', listed: true, items: [issues] };
  const twoPlugins = docsHome([...installs, tracker]);
  const wantTracker = profile('Tracker', ['plugin:mcp:tracker@team-tools/issues']);
  assert.deepEqual(plan(wantTracker, twoPlugins), [[issuesId, [], ['codex-cli'], []]]);
  assert.deepEqual(copilotKeptOnBy(wantTracker, { id: issuesId }, pluginLive(twoPlugins).find(item => item.id === issuesId)!.copies.find(copy => copy.tool === 'copilot-cli')!),
    { by: 'plugin', plugin: 'tracker' });
  assert.deepEqual(plan(neither, twoPlugins), [[issuesId, [], ['copilot-cli', 'codex-cli'], []], ['plugin:mcp:tracker@team-tools/issues', [], ['copilot-cli'], []]]);
  // Exact spelling (case-sensitive): his own `Issues` is another name, so Quiet turns the plugin's `issues` off in Copilot CLI too.
  assert.deepEqual(plan(quiet, docsHome(installs, [], [['mcp', 'issues', true]], [mine('Issues')])), [[issuesId, [], ['copilot-cli', 'codex-cli'], []]]);
});

test('A plugin that is one skill at its root is one item installed and placed: Claude Code’s copy and Pi’s are both named for the plugin; a placed skill of another name is another item', () => {
  // Claude Code read document-tools as one skill, SKILL.md at its root; Pi has it from the marketplace under the plugin's name (pluginlibrary.ts readPlugin).
  const root = docsIn('claude-cli', { items: [{ kind: 'skill', name: 'docs-skill', keyName: 'document-tools', description: '' }] });
  const rootId = 'plugin:skill:document-tools@team-tools/document-tools';
  assert.deepEqual(copiesIn(docsHome([root], [{ key: 'document-tools', on: true }])), { [rootId]: ['claude-cli on whole', 'pi-cli on'] });
  // Placed from another version of the plugin, whose one skill is in a folder (bundle): its own item, by its own name.
  assert.deepEqual(Object.keys(copiesIn(docsHome([root], [{ key: 'bundle', on: true }]))).sort(), [rootId, 'plugin:skill:document-tools@team-tools/bundle'].sort());
});

test('A copy placed in Pi is held while its plugin is Off on Plugins: a profile never turns on what the plugin’s Off turned off', () => {
  const off = docsHome([], [{ key: 'pdf-reader', on: false }, { key: 'spreadsheet', on: false }], [], [], { on: false });
  assert.deepEqual(copiesIn(off)[pdfId], ['pi-cli off plugin-off']);
  assert.deepEqual(pluginPlan(profile('Docs', [pdfId]), pluginLive(off)), [{ id: pdfId, on: [], off: [], held: [{ tool: 'pi-cli', why: 'The whole plugin document-tools is off in Pi.' }] }]);
  assert.equal(pluginItemsAgree(profile('Empty', []), pluginLive(off)), true);
});

test('After an update drops a plugin’s skill and brings another, a profile still plans: the dropped one dormant, the new one turned off as one it leaves out', () => {
  const work = profile('Work', [pdfId, sheetId]), home = docsHome([docsIn('codex-cli', { items: [skill('spreadsheet'), skill('forms')] })]);
  assert.deepEqual(pluginPlan(work, pluginLive(home)), [{ id: 'plugin:skill:document-tools@team-tools/forms', on: [], off: ['codex-cli'], held: [] }]);
  assert.equal(pluginItemsAgree(work, pluginLive(home)), false, 'not in use until switched again');
});

test('With the whole plugin off in Codex a switch changes nothing there: its items count as off, held for a profile that has them, agreeing with one that leaves them out', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { off: true })]), codexOnly = docsHome([docsIn('codex-cli', { off: true })]);
  assert.deepEqual(copiesIn(home)[pdfId], ['claude-cli on whole', 'codex-cli off plugin-off']);
  const off = { tool: 'codex-cli', why: 'The whole plugin document-tools is off in Codex.' };
  assert.deepEqual(pluginPlan(profile('Docs', [pdfId, sheetId]), pluginLive(home)), [{ id: pdfId, on: [], off: [], held: [off] }, { id: sheetId, on: [], off: [], held: [off] }]);
  assert.equal(pluginItemsAgree(profile('Empty', []), pluginLive(codexOnly)), true);
  // Off in Claude Code too, where a skill has no switch of its own: off there by its whole plugin, which a profile turns on.
  assert.deepEqual(copiesIn(docsHome([docsIn('claude-cli', { off: true })]))[pdfId], ['claude-cli off whole']);
});

test('Which tools a profile switches a plugin’s item in: each with a switch for that one item; Pi and OpenCode where it isn’t kept out, Off too; one whose switch can’t be written held', () => {
  const agent = { kind: 'agent' as const, name: 'reviewer', keyName: 'reviewer', description: '' };
  const home = docsHome([docsIn('claude-cli', { items: [agent] }), docsIn('copilot-cli', { items: [agent] }), docsIn('codex-cli', { switchesHeld: 'Codex’s config.toml writes skills.config as a value.' })],
    [{ key: 'pdf-reader', on: false, except: [] }, { key: 'spreadsheet', on: true, except: ['pi-cli'] }, { key: 'forms', on: true }]);
  // forms is deleted, still linked to the plugin (library.ts A PLUGIN: a name of its own he deleted): in no tool.
  home.skills.library.forms!.deleted = { at: '' };
  assert.deepEqual(copiesIn(home), {
    'plugin:agent:document-tools@team-tools/reviewer': ['claude-cli on', 'copilot-cli on stays'],
    [pdfId]: ['codex-cli on held', 'pi-cli off'],
    [sheetId]: ['codex-cli on held'],
  });
  assert.deepEqual(pluginPlan(profile('Sheets', [sheetId]), pluginLive(home)).map(each => [each.id, each.on, each.off, each.held.map(held => held.why)]), [
    ['plugin:agent:document-tools@team-tools/reviewer', [], ['claude-cli'], []],
    [pdfId, [], [], ['Codex’s config.toml writes skills.config as a value.']],
  ]);
});

test('A tool whose copy of the plugin can’t be read: what it has there isn’t known, so no profile is in use by its items, and a switch holds them there', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { items: [], problem: 'Its plugin.json can’t be read.' })]);
  assert.deepEqual(copiesIn(home)[pdfId], ['claude-cli on whole', 'codex-cli off unread']);
  const unread = { tool: 'codex-cli', why: 'Codex’s copy of document-tools couldn’t be read: Its plugin.json can’t be read.' };
  assert.deepEqual(pluginPlan(profile('Docs', [pdfId, sheetId]), pluginLive(home)), [{ id: pdfId, on: [], off: [], held: [unread] }, { id: sheetId, on: [], off: [], held: [unread] }]);
  assert.deepEqual([pluginItemsAgree(profile('Docs', [pdfId, sheetId]), pluginLive(home)), pluginItemsAgree(profile('Empty', []), pluginLive(home))], [false, false], 'neither way');
  // An item only the unread copy could have isn't known at all: nothing is listed for it.
  assert.deepEqual(pluginLive(docsHome([docsIn('codex-cli', { items: [], problem: 'Unreadable.' })])), []);
});

test('In use takes in the plugins’ items wherever a tool can switch them, and in Claude Code its whole plugin: two profiles that tick different skills of it are both in use while it is on, one that ticks none is not', () => {
  const own: [ItemKind, string, boolean][] = [['skill', 'notes', true]];
  const claudeOnly = docsHome([docsIn('claude-cli')], [], own), live = homeItems(claudeOnly), plugins = pluginLive(claudeOnly);
  const work = profile('Work', ['skill:notes', pdfId, sheetId]), pdf = profile('Pdf', ['skill:notes', pdfId]), lean = profile('Lean', ['skill:notes']);
  assert.deepEqual(inUse([work, pdf, lean], live, plugins), [work, pdf], 'Lean would turn document-tools off in Claude Code');
  assert.equal(profileNow({ profiles: [work, pdf, lean] }, live, plugins).name, 'Work and Pdf');
  // Turned off there by hand: Pdf is no longer in use, and Lean is.
  const offByHand = docsHome([docsIn('claude-cli', { off: true })], [], own);
  assert.deepEqual(inUse([work, pdf, lean], homeItems(offByHand), pluginLive(offByHand)), [lean]);
  // With Codex too, which can switch each skill: Lean leaves them out, and Codex has them on, so only Work is in use.
  const both = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], own);
  assert.deepEqual(inUse([work, lean], homeItems(both), pluginLive(both)), [work]);
  // A profile of a plugin's items alone is offered to switch to; one naming only items no tool has is not.
  assert.deepEqual([switchable(profile('Docs', [pdfId]), [], pluginLive(both)), switchable(profile('Gone', ['plugin:skill:document-tools@team-tools/gone']), [], pluginLive(both))], [true, false]);
});

test('A switch’s count takes each plugin’s item once however many tools turn it, and an item only held is not counted as turned', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { skillsOff: ['spreadsheet'] })], [{ key: 'pdf-reader', on: true }, { key: 'spreadsheet', on: true }], [['skill', 'notes', true]]);
  const sheets = profile('Sheets', ['skill:notes', sheetId]), plan = pluginPlan(sheets, pluginLive(home));
  assert.deepEqual(plan.map(each => [each.id, each.on, each.off]), [[pdfId, [], ['codex-cli', 'pi-cli']], [sheetId, ['codex-cli'], []]]);
  assert.equal(turnsWords(allTurns(switchPlan(sheets, homeItems(home)), plan), 'will'), 'turns 1 item on and 1 off');
  const off = docsHome([docsIn('codex-cli', { off: true })]);
  assert.deepEqual(allTurns(switchPlan(profile('Docs', [pdfId]), homeItems(off)), pluginPlan(profile('Docs', [pdfId]), pluginLive(off))), { on: [], off: [], retooled: [] });
  const held = docsHome([docsIn('codex-cli', { switchesHeld: 'Codex’s config.toml writes skills.config as a value.' })]), none = profile('None', ['skill:gone']);
  assert.deepEqual(allTurns(switchPlan(none, homeItems(held)), pluginPlan(none, pluginLive(held))), { on: [], off: [], retooled: [] }, 'held on, a profile that leaves them out turns none off');
});

test('The Undo of a switch turns back each plugin copy still as the switch left it and still the plugin’s; one changed since, or let go, is left', () => {
  const entry = { profile: { toName: 'Sheets', on: [], off: [], plugins: [
    { id: pdfId, name: 'pdf-reader', tool: 'codex-cli' as const, on: false }, { id: pdfId, name: 'pdf-reader', tool: 'pi-cli' as const, on: false }, { id: sheetId, name: 'spreadsheet', tool: 'pi-cli' as const, on: false }] } };
  // Since the switch: pdf-reader turned back on in Codex by hand; spreadsheet's Pi copy let go (his own now: no plugin copy).
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [{ key: 'pdf-reader', on: false }, { key: 'spreadsheet', on: false, source: undefined }]);
  const { back, left } = pluginUndo(entry, pluginLive(home));
  assert.deepEqual([back.map(turn => [turn.item.id, turn.copy.tool, turn.on]), left.map(({ copy, why }) => [copy.name, copy.tool, why])], [[[pdfId, 'pi-cli', true]], [['pdf-reader', 'codex-cli', 'changed since the switch'], ['spreadsheet', 'pi-cli', 'changed since the switch']]]);
  assert.deepEqual(undoTurns(entry, homeItems(home), pluginLive(home)), { on: [{ id: pdfId, on: true }], off: [], retooled: [] });
  assert.equal(turnsWords(entryTurns(entry.profile), 'did'), '2 items turned off', 'History says what the switch did, each item once');
  // The whole plugin turned off in Codex since: off there, as the switch left it, but no switch of that one item can put it back
  // (its click would turn the plugin on), so it is left.
  const pluginOff = docsHome([docsIn('codex-cli', { off: true })], [{ key: 'pdf-reader', on: false }]);
  assert.deepEqual(pluginUndo(entry, pluginLive(pluginOff)).back.map(turn => turn.copy.tool), ['pi-cli']);
});

test('The Undo of a switch that turned a plugin off in Claude Code leaves it off where the plugins record keeps it off since', () => {
  const op = { source: '', marketName: 'team-tools', plugin: 'document-tools', tool: 'claude-cli' as const, action: 'plugin-off' as const };
  const entry = { profile: { toName: 'Lean', on: [], off: [], plugins: [], wholeSteps: [op] } };
  // Off there as the switch left it: its Undo turns it on. Turned Off on its page since (kept off): its Undo leaves it.
  const offThere = (more: Partial<InstalledPlugin>) => pluginLive(docsHome([docsIn('claude-cli', { off: true, ...more })]));
  assert.deepEqual([pluginUndo(entry, offThere({})).whole.flatMap(run => run.ops.map(each => each.action)), pluginUndo(entry, offThere({ keptOff: true })).whole], [['plugin-on'], []]);
  // A profile switch with the plugin's skill included still leaves a kept-off copy off in both Claude Code and Codex.
  const keptHome = pluginLive(docsHome([docsIn('claude-cli', { off: true, keptOff: true }), docsIn('codex-cli', { off: true, keptOff: true })]));
  const planned = pluginPlan(profile('Docs', [pdfId]), keptHome).find(item => item.id === pdfId)!;
  assert.deepEqual([planned.on, planned.held.map(each => each.tool)], [[], ['claude-cli', 'codex-cli']]);
});

test('His own server not in Copilot CLI now is compared by the exact spelling Copilot CLI will write (kept copilotName, else its item name)', () => {
  const issues = { kind: 'mcp' as const, name: 'issues', description: '' }, issuesId = 'plugin:mcp:document-tools@team-tools/issues';
  const installs = [docsIn('copilot-cli', { items: [issues] }), docsIn('codex-cli', { items: [issues] })];
  const mine = profile('Mine', ['mcp:issues']);
  // Item named `Issues` with no kept Copilot CLI own part: writes `Issues`, not `issues`, so Copilot CLI turns plugin's `issues` off.
  const capital = docsHome(installs, [], [['mcp', 'issues', false]]);
  capital.mcp.library.issues!.name = 'Issues';
  assert.deepEqual(pluginPlan(mine, pluginLive(capital)), [{ id: issuesId, on: [], off: ['copilot-cli', 'codex-cli'], held: [] }]);
  // Item named `Issues` whose kept Copilot CLI own part spells it `issues`: matches exact name, so Copilot CLI stays on (no hold).
  const keptLower = docsHome(installs, [], [['mcp', 'issues', false]], [{ ...row('issues'), copilotName: 'issues' }]);
  keptLower.mcp.library.issues!.name = 'Issues';
  assert.deepEqual(pluginPlan(mine, pluginLive(keptLower)), [{ id: issuesId, on: [], off: ['codex-cli'], held: [] }]);
  // Item named `Issues` served through the plugin in Copilot CLI (same content as plugin's `issues`, servers.ts viaPlugin): matches the plugin's exact name there.
  const viaPlug = docsHome(installs, [], [['mcp', 'issues', false]], [row('issues', { 'copilot-cli': { plugin: 'document-tools', marketplace: 'team-tools', name: 'issues' } })]);
  viaPlug.mcp.library.issues!.name = 'Issues';
  assert.deepEqual(pluginPlan(mine, pluginLive(viaPlug)), [{ id: issuesId, on: [], off: ['codex-cli'], held: [] }]);
});

test('A plugin’s item is on, for Start from what’s on now and the row alike, where a tool switches it: Claude Code’s copy that stays on doesn’t count while Codex has it off', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { skillsOff: ['pdf-reader'] })]);
  assert.deepEqual(pluginLive(home).map(item => [item.id, pluginItemOn(item)]), [[pdfId, false], [sheetId, true]]);
  const fromNow = profile('From now', pluginLive(home).filter(pluginItemOn).map(item => item.id));
  assert.deepEqual(inUse([fromNow], homeItems(home), pluginLive(home)), [fromNow], 'started from what is on, it is in use');
  // A skill only Claude Code has, which no tool switches: on where it is.
  assert.equal(pluginItemOn(pluginLive(docsHome([docsIn('claude-cli')]))[0]!), true);
});

test('A tool whose copy of a plugin can’t be read is unknown only for the kinds it loads: Codex loads no plugin’s agents, so its unread copy blocks no agent', () => {
  const agent = { kind: 'agent' as const, name: 'reviewer', keyName: 'reviewer', description: '' };
  const home = docsHome([docsIn('claude-cli', { items: [skill('pdf-reader'), agent] }), docsIn('codex-cli', { items: [], problem: 'Unreadable.' })]);
  assert.deepEqual(copiesIn(home), { [pdfId]: ['claude-cli on whole', 'codex-cli off unread'], 'plugin:agent:document-tools@team-tools/reviewer': ['claude-cli on'] });
});

// ---------- A switch on real files ----------

type Three = 'claude-cli' | 'copilot-cli' | 'codex-cli';
const tools: Three[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
const MCP: Record<Three, string> = { 'claude-cli': '.claude.json', 'copilot-cli': '.copilot/mcp-config.json', 'codex-cli': '.codex/config.toml' };
const SETTINGS: Record<Three, string> = { 'claude-cli': '.claude/settings.json', 'copilot-cli': '.copilot/settings.json', 'codex-cli': '.codex/config.toml' };
const AGENTS: Record<Three, string> = { 'claude-cli': '.claude/agents/writer.md', 'copilot-cli': '.copilot/agents/writer.agent.md', 'codex-cli': '.codex/agents/writer.toml' };
const text = (box: Box, path: string) => readFile(join(box.home, path), 'utf8').catch(() => undefined);
/** A server's entry in each tool (its content, and its own fields), and the rest of each settings file without it. */
const entries = async (box: Box, name: string) => Object.fromEntries(await Promise.all(tools.map(async tool => {
  const entry = (await readTool(box.context, tool)).entries.find(each => each.name === name), file = await text(box, MCP[tool]);
  return [tool, { entry: entry && { hash: entry.hash, own: entry.extras }, rest: file && writeEntry(file, tool, name, undefined) }] as const;
})));
/** Every file the home's items live in, as a test compares them: skill folders byte for byte, agent files, settings files. */
const everything = async (box: Box, skills: string[], servers: string[]) => ({
  skills: Object.fromEntries(await Promise.all(skills.flatMap(name => tools.map(async tool => [`${tool}/${name}`, await bytes(folderOf(box, tool, name))] as const)))),
  servers: Object.fromEntries(await Promise.all(servers.map(async name => [name, await entries(box, name)] as const))),
  agents: await Promise.all(tools.map(tool => text(box, AGENTS[tool]))),
  settings: await Promise.all(tools.map(tool => (tool === 'codex-cli' ? undefined : text(box, SETTINGS[tool])))),
});
const history = async (box: Box) => readHistory(box.context);
/** The live library items now, from the records (profiles.ts readLibraries). */
const live = async (box: Box) => { const read = await readLibraries(box.context); return 'stop' in read ? [] : liveItems(read.libraries, read.plugins); };
const names = (items: { name: string }[]) => items.map(item => item.name);

/**
 * A home where everything is in Central Knot and On: skills dev and pager in every tool, the server sentry (Codex has fields of
 * its own; kept out of Copilot CLI), and the agent writer.
 */
async function home() {
  const box = await sandbox(tools);
  for (const name of ['dev', 'pager']) for (const tool of tools) await put(box, tool, { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
  await writeFile(join(box.home, MCP['claude-cli']), `${JSON.stringify({ numStartups: 3, mcpServers: { sentry: { type: 'stdio', command: 'sentry', timeout: 30 } } }, null, 2)}\n`);
  await writeFile(join(box.home, MCP['codex-cli']), 'model = "gpt-6"\n\n[mcp_servers.sentry]\ncommand = "sentry"\n# mine\nstartup_timeout_sec = 9\n');
  await writeFile(join(box.home, SETTINGS['claude-cli']), '{\n  "theme": "dark"\n}\n');
  for (const tool of tools) await mkdir(join(box.home, AGENTS[tool], '..'), { recursive: true });
  await writeFile(join(box.home, AGENTS['claude-cli']), '---\nname: writer\ndescription: Writes docs\nmodel: opus\n---\n\nYou write docs.\n');
  await applySkills(box.context, box.tools, [{ key: 'dev', on: true, except: [] }, { key: 'pager', on: true, except: [] }]);
  await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: ['copilot-cli'] }]);
  await applyAgents(box.context, box.tools, [{ key: 'writer', on: true, except: [] }]);
  const made = async (name: string, items: string[]) => (await saveProfile(box.context, { name, items })).id!;
  return { box, made, profiles: async () => (await readProfiles(box.home)).profiles };
}

test('Switching turns what a profile leaves out Off in one History entry, Claude Code’s server too, and switching back puts every file back', async () => {
  const { box, made, profiles } = await home();
  try {
    const before = await everything(box, ['dev', 'pager'], ['sentry']), entriesBefore = (await history(box)).length;
    const dev = await made('Dev', ['skill:dev', 'agent:writer']);
    const switched = await switchProfile(box.context, box.tools, dev, NO_PLUGINS);
    assert.deepEqual([switched.stopped, switched.on, switched.off, switched.results], [undefined, [], ['pager', 'sentry'], []]);
    // One entry, the switch's: the items' own Off entries are not written for it.
    const told = (await history(box)).slice(entriesBefore);
    assert.deepEqual(told.map(entry => [entry.kind, entry.item, names(entry.profile?.off ?? [])]), [['profile', 'Dev', ['pager', 'sentry']]]);
    assert.deepEqual(await Promise.all(tools.map(tool => bytes(folderOf(box, tool, 'pager')))), [undefined, undefined, undefined]);
    const sentry = await entries(box, 'sentry');
    assert.deepEqual([sentry['claude-cli'].entry, sentry['codex-cli'].entry], [undefined, undefined], 'out of Claude Code and Codex at once');
    assert.deepEqual((await inUse(await profiles(), await live(box), [])).map(each => each.name), ['Dev']);
    // Switching to the profile in use changes nothing, and writes no entry.
    const count = (await history(box)).length;
    const again = await switchProfile(box.context, box.tools, dev, NO_PLUGINS);
    assert.deepEqual([again.event, (await history(box)).length], [undefined, count]);
    // Back: each item On where it was, sentry still kept out of Copilot CLI, every file as before.
    const all = await made('All', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    const back = await switchProfile(box.context, box.tools, all, NO_PLUGINS);
    assert.deepEqual([back.on, back.off], [['pager', 'sentry'], []]);
    assert.deepEqual(await everything(box, ['dev', 'pager'], ['sentry']), before);
    assert.deepEqual((await inUse(await profiles(), await live(box), [])).map(each => each.name), ['All']);
  } finally { await box.cleanup(); }
});

/** The home as the Profiles page and the menus read it (profileplan.ts PluginHome), with no plugins. */
const homeNow = async (box: Box) => ({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.context, box.tools),
  mcp: await serversView(box.context, box.tools), agents: await agentsView(box.context, box.tools) }) as unknown as HomeView;
/** A skill's folder in the shared skills folder (~/.agents/skills), which Central Knot never writes. */
const putShared = (box: Box, name: string, body = `The ${name} skill.`) => putFile(join(box.home, '.agents/skills', name, 'SKILL.md'), skillText(body, name));
/** What a switch to `name` would do, as the page's header and both menus say it, read from the home now. */
const preview = async (box: Box, name: string) => {
  const view = await homeNow(box), profile = view.profiles.profiles.find(each => each.name === name)!;
  return switchPreview(profile, homeItems(view), pluginLive(view)).card;
};

test('His case: six of his skills in a tool’s folder and four only in the shared folder, all On; a profile with none of them says it turns ten off and that four still load, in the tools that read the shared folder; with none of those, the words as before', async () => {
  const five: Tool[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], box = await sandbox(five);
  try {
    const own = ['one', 'two', 'three', 'four', 'five', 'six'], shared = ['s-one', 's-two', 's-three', 's-four'];
    for (const name of [...own, 'keep']) await put(box, 'claude-cli', { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
    for (const name of shared) await putShared(box, name);
    await applySkills(box.context, box.tools, [...own, ...shared, 'keep'].map(key => ({ key, on: true, except: [] })));
    // One unrelated item ticked, so Switch is offered (profileplan.ts switchable).
    await saveProfile(box.context, { name: 'Writing', items: ['skill:keep'] });
    await saveProfile(box.context, { name: 'Shared', items: ['skill:keep', ...shared.map(key => `skill:${key}`)] });
    // Off takes Central Knot's copies out of every tool (Claude Code's of the shared ones too); the shared folder stays as it is,
    // and Copilot CLI, Codex, Pi and OpenCode read it by themselves.
    assert.equal(await preview(box, 'Writing'), 'Switching turns 6 items off; 4 still load from the shared skills folder, in Copilot CLI, Codex, Pi and OpenCode');
    assert.equal(await preview(box, 'Shared'), 'Switching turns 6 items off', 'none of the six still loads: the words as before');
    // The switch's result asks the home read again after it, not the preview: an item its entry names that is On there now is
    // not one it turned off.
    assert.equal(switchDid({ toName: 'Writing', on: [], off: [{ id: 'skill:s-one', name: 's-one' }] }, await homeNow(box)), '1 item turned off');
    const writing = (await readProfiles(box.home)).profiles.find(each => each.name === 'Writing')!;
    const switched = await switchProfile(box.context, box.tools, writing.id, NO_PLUGINS);
    assert.equal(switchDid(switched.profile!, await homeNow(box)), '6 items turned off; 4 still load in Copilot CLI, Codex, Pi and OpenCode');
  } finally { await box.cleanup(); }
});

test('Still loading after a switch is what the read decides of each copy that stays: a link into the shared folder does, a link to a copy Central Knot wrote in another tool doesn’t, a folder of his in a tool the item is kept out of does', async () => {
  const box = await sandbox(tools);
  try {
    // linked: Claude Code has it by a link into the shared folder, which Copilot CLI and Codex read; nothing of Central Knot's anywhere.
    await putShared(box, 'linked');
    await mkdir(join(box.home, '.claude/skills'), { recursive: true });
    await symlink('../../.agents/skills/linked', join(box.home, '.claude/skills/linked'));
    // via-codex: Codex's folder, taken in (Central Knot's from then on), and Claude Code's link to it: Off removes the folder, so the link leads nowhere.
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Via Codex.', 'via-codex') }, [], 'via-codex');
    await symlink('../../.codex/skills/via-codex', join(box.home, '.claude/skills/via-codex'));
    // kept: kept out of Codex, where he has a folder of his own by that name, which Off leaves alone.
    for (const name of ['kept', 'keep']) await put(box, 'claude-cli', { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
    await applySkills(box.context, box.tools, [{ key: 'linked', on: true, except: [] }, { key: 'via-codex', on: true, except: [] }, { key: 'kept', on: true, except: ['codex-cli'] }, { key: 'keep', on: true, except: [] }]);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('His own, in Codex.', 'kept') }, [], 'kept');
    await saveProfile(box.context, { name: 'Other', items: ['skill:keep'] });
    assert.equal(await preview(box, 'Other'), 'Switching turns 1 item off; 2 still load across Claude Code, Copilot CLI and Codex');
  } finally { await box.cleanup(); }
});

test('A link of his in Claude Code’s folder still loads after a switch in Claude Code and in OpenCode, which reads that folder: before it and after it alike', async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli', 'opencode-cli']);
  try {
    await putFile(join(box.home, 'my-skills/external/SKILL.md'), skillText('External.', 'external'));
    await mkdir(join(box.home, '.claude/skills'), { recursive: true });
    await symlink('../../my-skills/external', join(box.home, '.claude/skills/external'));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('The keep skill.', 'keep') }, [], 'keep');
    await applySkills(box.context, box.tools, [{ key: 'external', on: true, except: [] }, { key: 'keep', on: true, except: [] }]);
    await saveProfile(box.context, { name: 'Other', items: ['skill:keep'] });
    const header = await preview(box, 'Other');
    const other = (await readProfiles(box.home)).profiles.find(each => each.name === 'Other')!;
    const switched = await switchProfile(box.context, box.tools, other.id, NO_PLUGINS);
    assert.deepEqual([header, switchDid(switched.profile!, await homeNow(box))],
      ['Switching turns 1 item off in Copilot CLI and Codex; still in Claude Code and OpenCode', '1 item turned off, not in Copilot CLI and Codex; still in Claude Code and OpenCode']);
  } finally { await box.cleanup(); }
});

test('A server whose entry Claude Code lost while its removal was owed (as alpha 2 left it) turns Off again in the switch that turns it On: the result says so, and History says why', async () => {
  const { box, made, profiles } = await home();
  try {
    // The switch's removal from Claude Code is left owed (its file can't be read meanwhile), as alpha 2 left it.
    await withLock(join(box.home, MCP['claude-cli']), 'file-unreadable', async () => {
      await switchProfile(box.context, box.tools, await made('Dev', ['skill:dev', 'agent:writer']), NO_PLUGINS);
    });
    // Claude Code rewrote its file without servers before a pass took sentry out.
    await writeFile(join(box.home, MCP['claude-cli']), `${JSON.stringify({ numStartups: 4 })}\n`);
    const back = await switchProfile(box.context, box.tools, await made('All', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']), NO_PLUGINS);
    assert.deepEqual([back.on, back.off, back.left], [['pager'], [], ['sentry']]);
    assert.equal(profileNow({ profiles: await profiles() }, await live(box), []).name, 'No profile');
    assert.deepEqual((await history(box)).slice(-2).map(entry => [entry.kind, entry.item, entry.cause]), [['profile', 'All', undefined], ['off', 'sentry', 'deleted-by-hand']]);
  } finally { await box.cleanup(); }
});

test('Undo of a switch turns back only what is still as the switch left it, each with its own entry', async () => {
  const { box, made } = await home();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: false, except: ['copilot-cli'], seenOn: true }]);
    // Dev turns sentry On and pager and notes Off.
    const switched = await switchProfile(box.context, box.tools, await made('Dev', ['skill:dev', 'mcp:sentry', 'agent:writer']), NO_PLUGINS);
    assert.deepEqual([switched.on, switched.off], [['sentry'], ['pager', 'notes']]);
    // Since then, by hand: pager On again, sentry Off again.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: [], seenOn: false }]);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: false, except: ['copilot-cli'], seenOn: true }]);
    const count = (await history(box)).length;
    const undone = await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS);
    assert.deepEqual([undone.stopped, undone.switched], [undefined, { on: ['notes'], off: [], left: [] }]);
    const items = Object.fromEntries((await live(box)).map(item => [item.name, item.on]));
    assert.deepEqual([items.notes, items.pager, items.sentry], [true, true, false], 'pager and sentry stay as the person left them');
    const after = await history(box);
    assert.deepEqual(after.slice(count).map(entry => [entry.kind, entry.item]), [['on', 'notes']]);
    assert.equal(after.find(entry => entry.id === switched.event)?.undoneBy, after.at(-1)!.id);
    assert.match((await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS)).stopped ?? '', /nothing to undo/);
  } finally { await box.cleanup(); }
});

test('After a switch and a hand click the home’s profiles name the one last switched to, changed, through a rename; its Undo leaves the switch before it last', async () => {
  const { box, made } = await home();
  try {
    // What main.ts gives the page and the menus with every view and after every save (profilesWithLast), named as they name it.
    const now = async () => profileNow(await profilesWithLast(box.context), await live(box), []).name;
    const dev = await made('Dev', ['skill:dev', 'agent:writer']), all = await made('All', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    assert.equal(await now(), 'All', 'everything is on: All is in use, with no switch yet');
    await switchProfile(box.context, box.tools, dev, NO_PLUGINS);
    const toAll = await switchProfile(box.context, box.tools, all, NO_PLUGINS);
    assert.deepEqual([(await history(box)).at(-1)?.profile?.toId, (await readFile(join(box.home, '.central-knot/profiles.json'), 'utf8')).includes('last')], [all, false],
      'a switch’s entry names its profile by id; the profiles file holds nothing of it');
    await applyAgents(box.context, box.tools, [{ key: 'writer', on: false, except: [], seenOn: true }]);
    assert.equal(await now(), 'All · changed', 'a hand click');
    await saveProfile(box.context, { id: all, name: 'Everything' });
    assert.equal(await now(), 'Everything · changed', 'renamed since: the view a save gives keeps it (main.ts profilesSaved)');
    await applyAgents(box.context, box.tools, [{ key: 'writer', on: true, except: [], seenOn: false }]);
    assert.equal(await now(), 'Everything', 'the hand click undone by hand: in use again');
    await undoSwitch(box.context, box.tools, toAll.event!, NO_PLUGINS);
    assert.equal(await now(), 'Dev', 'Undo of the switch: Dev, as it was before it, is in use');
    await applyAgents(box.context, box.tools, [{ key: 'writer', on: false, except: [], seenOn: true }]);
    assert.equal(await now(), 'Dev · changed', 'the switch undone, the one before it is the one last switched to');
    await deleteProfile(box.context, dev);
    assert.equal(await now(), 'No profile', 'that one deleted: none, not the undone switch to Everything');
  } finally { await box.cleanup(); }
});

test('Which profile is in use follows the library: Delete, a hand click, an item taken in or pulled, a copy deleted by hand; a newer or unreadable profiles file is left alone', async () => {
  const { box, made, profiles } = await home();
  const name = async () => profileNow({ profiles: await profiles() }, await live(box), []).name;
  try {
    await switchProfile(box.context, box.tools, await made('Dev', ['skill:dev', 'agent:writer']), NO_PLUGINS);
    await made('Also dev', ['agent:writer', 'skill:dev', 'skill:pager', 'skill:never-taken-in']);
    assert.equal(await name(), 'Dev', 'Also dev names pager, which is Off');
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: [], deleted: true }]);
    assert.equal(await name(), 'Dev and Also dev', 'an id naming an item since deleted, or never taken in, is skipped');
    await applyAgents(box.context, box.tools, [{ key: 'writer', on: false, except: [], seenOn: true }]);
    assert.equal(await name(), 'No profile', 'a hand click');
    await applyAgents(box.context, box.tools, [{ key: 'writer', on: true, except: [], seenOn: false }]);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('New.', 'fresh') }, [], 'fresh');
    await applySkills(box.context, box.tools, [{ key: 'fresh', on: true, except: [] }]);
    assert.equal(await name(), 'No profile', 'an item taken in is On and in no profile');
    await applySkills(box.context, box.tools, [{ key: 'fresh', on: true, except: [], deleted: true }]);
    await applyServers(box.context, box.tools, [], { pulled: new Map([['pulled', { name: 'pulled', server: { transport: 'stdio', command: 'pulled' } }]]) });
    assert.equal(await name(), 'No profile', 'a server new here that Pull brings is On and in no profile');
    await applyServers(box.context, box.tools, [{ key: 'pulled', on: true, except: [], deleted: true }]);
    assert.equal(await name(), 'Dev and Also dev');
    await rm(folderOf(box, 'codex-cli', 'dev'), { recursive: true });
    await applySkills(box.context, box.tools, []);
    assert.equal(await name(), 'No profile', 'a copy deleted by hand turns its item Off');
    // A profiles file this Central Knot can't use is reported and never written.
    for (const file of ['{ not json', '{ "formatVersion": 5, "profiles": [] }']) {
      await writeFile(join(box.home, '.central-knot/profiles.json'), file);
      assert.ok((await readProfiles(box.home)).problem);
      assert.ok((await saveProfile(box.context, { name: 'Other' })).problem);
      assert.ok((await switchProfile(box.context, box.tools, 'Dev', NO_PLUGINS)).stopped);
      assert.equal(await text(box, '.central-knot/profiles.json'), file);
    }
  } finally { await box.cleanup(); }
});

test('Profiles save only the fields given, a deleted one comes back with its id, deleting one changes no item, and a switch waits for Resume', async () => {
  const { box, made, profiles } = await home();
  try {
    const dev = await made('Development', ['skill:dev']);
    // A plugin's item is kept by its own form, `plugin:` before its kind (profileplan.ts pluginItemId); a plugin of no kind is not.
    await saveProfile(box.context, { id: dev, items: ['skill:dev', 'agent:writer', 'plugin:skill:document-tools@team-tools/pdf', 'plugin:tool:x', 'nonsense', 'tool:x'] });
    await saveProfile(box.context, { id: dev, name: '  Dev   work ' });
    assert.deepEqual(await profiles(), [{ id: dev, name: 'Dev work', items: ['skill:dev', 'agent:writer', 'plugin:skill:document-tools@team-tools/pdf'], switchesPluginItems: true }]);
    assert.equal((await saveProfile(box.context, { name: 'dev WORK' })).problem, 'There is already a profile called “dev WORK”.');
    const before = await live(box);
    await switchProfile(box.context, box.tools, dev, NO_PLUGINS);
    const on = await live(box);
    await deleteProfile(box.context, dev);
    assert.deepEqual([await profiles(), await live(box)], [[], on]);
    assert.notDeepEqual(on, before);
    await saveProfile(box.context, { id: dev, name: 'Dev work', items: ['skill:dev'], restore: true });
    assert.equal((await profiles())[0]?.id, dev);
    // A record this app has no memory of: every pass would refuse, so the switch refuses first and writes no entry.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: [], seenOn: false }]);
    const count = (await history(box)).length;
    const resumeFirst = await switchProfile({ ...box.context, settingsPath: join(box.home, 'elsewhere.json') }, box.tools, dev, NO_PLUGINS);
    assert.match(resumeFirst.stopped ?? '', /no memory of it.*Nothing was switched\./);
    assert.deepEqual([(await history(box)).length, (await live(box)).find(item => item.key === 'pager')?.on], [count, true]);
  } finally { await box.cleanup(); }
});

// ---------- Which tools a profile applies to, on real files ----------

const profilesFile = async (box: Box) => JSON.parse((await text(box, '.central-knot/profiles.json'))!) as { formatVersion: number; profiles: Profile[] };
/** Each live item's keep-outs now, by id. */
const keptOut = async (box: Box) => Object.fromEntries((await live(box)).map(item => [item.id, item.except]));

test('His worked example: an older profile opened, shown, ticked and saved keeps its meaning, and the first save of a Tools untick fills each profile in from the Library and says which', async () => {
  const { box, profiles } = await home();
  try {
    // (1) Saved by the build before: Everyday has all four items; in the Library, pager is kept out of Codex by hand.
    const all = ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer'];
    const format3 = `${JSON.stringify({ formatVersion: 3, profiles: [{ id: 'everyday', name: 'Everyday', items: all, switchesPluginItems: true },
      { id: 'focused', name: 'Focused coding', items: ['skill:dev', 'skill:pager'], switchesPluginItems: true }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), format3);
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['codex-cli'], seenOn: true }]);
    // (2) Opened: read as it is with nothing written, every tool ticked; it follows the Library, so it stays in use.
    const view = await homeNow(box), everyday = view.profiles.profiles[0]!;
    assert.deepEqual([everyday, toolsOf(everyday, box.tools)], [{ id: 'everyday', name: 'Everyday', items: all, switchesPluginItems: true }, box.tools]);
    assert.deepEqual([switchPreview(everyday, homeItems(view), []).menu, await text(box, '.central-knot/profiles.json')], ['In use', format3]);
    // (3) Copilot CLI unticked in Focused coding: the first write of format 4, which first fills in each profile from the
    // Library's keep-outs for its ticked items, and says which others it filled in.
    const saved = await saveProfile(box.context, { id: 'focused', tools: without('copilot-cli') });
    const everydayNow = { ...everyday, out: { 'skill:pager': ['codex-cli'], 'mcp:sentry': ['copilot-cli'] } };
    const focusedNow = { id: 'focused', name: 'Focused coding', items: ['skill:dev', 'skill:pager'], switchesPluginItems: true, tools: without('copilot-cli'), out: { 'skill:pager': ['codex-cli'] } };
    assert.deepEqual([saved.filled, await profilesFile(box)], [['Everyday'], { formatVersion: 4, profiles: [everydayNow, focusedNow] }]);
    assert.deepEqual(inUse(await profiles(), await live(box), []).map(each => each.name), ['Everyday'], 'it means the same');
    // (4) Saved again, a rename and a tick: format 4, both fields carried, nothing more filled in.
    assert.equal((await saveProfile(box.context, { id: 'everyday', name: 'Every day' })).filled, undefined);
    await saveProfile(box.context, { id: 'everyday', items: all.slice(0, 3) });
    assert.deepEqual(await profilesFile(box), { formatVersion: 4, profiles: [{ ...everydayNow, name: 'Every day', items: all.slice(0, 3) }, focusedNow] });
  } finally { await box.cleanup(); }
});

test('A → B → A returns every item’s keep-outs exactly, and the Undo of a switch to Claude Code alone puts every item back in every tool', async () => {
  const { box, made, profiles } = await home();
  try {
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['codex-cli'], seenOn: true }]);
    const before = await everything(box, ['dev', 'pager'], ['sentry']), keptBefore = await keptOut(box);
    const all = ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer'];
    const everyday = await made('Everyday', all), claudeOnly = await made('Claude only', all);
    assert.deepEqual((await saveProfile(box.context, { id: claudeOnly, tools: without('copilot-cli', 'codex-cli') })).filled, ['Everyday']);
    assert.deepEqual(inUse(await profiles(), await live(box), []).map(each => each.name), ['Everyday']);
    // B: every item out of Copilot CLI and Codex, in one History entry with what each was kept out of before; Claude Code as it was.
    const switched = await switchProfile(box.context, box.tools, claudeOnly, NO_PLUGINS);
    assert.deepEqual([switched.stopped, switched.on, switched.off, names(switched.retooled ?? [])], [undefined, [], [], ['dev', 'pager', 'sentry', 'writer']]);
    const entry = (await history(box)).find(each => each.id === switched.event)!.profile!;
    const both = ['copilot-cli', 'codex-cli'];
    assert.deepEqual(entry.except?.map(each => [each.name, each.wasExcept, each.nowExcept]), [['dev', [], both], ['pager', ['codex-cli'], both], ['sentry', ['copilot-cli'], both], ['writer', [], both]]);
    const after = await everything(box, ['dev', 'pager'], ['sentry']);
    assert.deepEqual([after.skills['claude-cli/dev'], after.skills['claude-cli/pager'], after.servers.sentry!['claude-cli'], after.agents[0]],
      [before.skills['claude-cli/dev'], before.skills['claude-cli/pager'], before.servers.sentry!['claude-cli'], before.agents[0]]);
    assert.deepEqual([after.skills['copilot-cli/dev'], after.skills['codex-cli/dev'], after.skills['codex-cli/pager'], after.servers.sentry!['codex-cli'].entry, after.agents[1], after.agents[2]],
      [undefined, undefined, undefined, undefined, undefined, undefined]);
    assert.deepEqual(inUse(await profiles(), await live(box), []).map(each => each.name), ['Claude only']);
    // A again: every keep-out and every file as before.
    const back = await switchProfile(box.context, box.tools, everyday, NO_PLUGINS);
    assert.deepEqual([names(back.retooled ?? []), await keptOut(box), await everything(box, ['dev', 'pager'], ['sentry'])], [['dev', 'pager', 'sentry', 'writer'], keptBefore, before]);
    // B again, then its Undo: the same, each item with its own entry naming every tool it is back in.
    const again = await switchProfile(box.context, box.tools, claudeOnly, NO_PLUGINS), count = (await history(box)).length;
    const undone = await undoSwitch(box.context, box.tools, again.event!, NO_PLUGINS);
    assert.deepEqual([undone.stopped, names(undone.switched?.retooled ?? [])], [undefined, ['dev', 'pager', 'sentry', 'writer']]);
    assert.deepEqual([await keptOut(box), await everything(box, ['dev', 'pager'], ['sentry'])], [keptBefore, before]);
    assert.deepEqual((await history(box)).slice(count).map(each => [each.item, each.kind, each.only, each.exceptOnly, each.nowExcept]),
      [['dev', 'on', undefined, true, []], ['pager', 'on', 'copilot-cli', undefined, undefined], ['sentry', 'on', 'codex-cli', undefined, undefined], ['writer', 'on', undefined, true, []]],
      'back in two tools, one entry naming both; back in one, as a single tool’s');
    assert.match((await undoSwitch(box.context, box.tools, again.event!, NO_PLUGINS)).stopped ?? '', /nothing to undo/);
  } finally { await box.cleanup(); }
});

test('The Undo of a switch puts back the tools of each item still as the switch left them, and names the rest', async () => {
  const { box, made } = await home();
  try {
    const all = ['skill:dev', 'skill:pager'];
    await made('Everyday', all);
    const noCodex = await made('No Codex', all);
    await saveProfile(box.context, { id: noCodex, tools: without('codex-cli') });
    const switched = await switchProfile(box.context, box.tools, noCodex, NO_PLUGINS);
    assert.deepEqual(names(switched.retooled ?? []), ['dev', 'pager']);
    // Since then, by hand: pager let back into Codex.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: [], seenOn: true }]);
    const undone = await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS);
    assert.deepEqual([names(undone.switched?.retooled ?? []), undone.switched?.since, (await keptOut(box))['skill:dev']], [['dev'], ['pager’s tools, changed since the switch'], []]);
  } finally { await box.cleanup(); }
});

test('A switch keeps a tool choice he made on an item it turns On: its Undo turns the item Off kept out where it was, so the Library’s next On leaves it out there', async () => {
  const { box, made } = await home();
  try {
    const everyday = await made('Everyday', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    await saveProfile(box.context, { id: everyday, tools: without() });
    // Since, by hand: pager kept out of Codex, then turned Off.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['codex-cli'], seenOn: true }]);
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: ['codex-cli'], seenOn: true }]);
    const switched = await switchProfile(box.context, box.tools, everyday, NO_PLUGINS);
    assert.deepEqual([switched.on, (await keptOut(box))['skill:pager'], !!(await bytes(folderOf(box, 'codex-cli', 'pager')))], [['pager'], [], true], 'Everyday has pager in every tool');
    assert.deepEqual((await history(box)).find(each => each.id === switched.event)?.profile?.except, [{ id: 'skill:pager', name: 'pager', wasExcept: ['codex-cli'], nowExcept: [] }]);
    await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS);
    assert.deepEqual((await keptOut(box))['skill:pager'], ['codex-cli'], 'Off again, kept out of Codex as he left it');
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['codex-cli'], seenOn: false }]);
    assert.deepEqual([!!(await bytes(folderOf(box, 'claude-cli', 'pager'))), await bytes(folderOf(box, 'codex-cli', 'pager'))], [true, undefined]);
    // Switched again (dev and pager off by then), then pager kept out of Copilot CLI by hand: the Undo turns dev back off, and
    // leaves pager On as he left it, Codex's copy kept, and names it.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: ['codex-cli'], seenOn: true }, { key: 'dev', on: false, except: [], seenOn: true }]);
    const again = await switchProfile(box.context, box.tools, everyday, NO_PLUGINS);
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['copilot-cli'], seenOn: true }]);
    const undone = await undoSwitch(box.context, box.tools, again.event!, NO_PLUGINS);
    assert.deepEqual([undone.switched?.off, undone.switched?.since, (await keptOut(box))['skill:pager'], !!(await bytes(folderOf(box, 'codex-cli', 'pager')))],
      [['dev'], ['pager’s tools, changed since the switch'], ['copilot-cli'], true]);
  } finally { await box.cleanup(); }
});

test('An item ticked into a profile that holds its own keep-outs takes the Library’s keep-outs for it: Start from what’s on now on a new profile, and a tick on an older one, are in use at once', async () => {
  const { box, made, profiles } = await home();
  try {
    const dev = await made('Dev', ['skill:dev']);
    await saveProfile(box.context, { id: dev, tools: without() });
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['codex-cli'], seenOn: true }]);
    const now = await made('Now', []);
    await saveProfile(box.context, { id: now, items: ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer'] });
    await saveProfile(box.context, { id: dev, items: ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer'] });
    const stored = await profilesFile(box);
    assert.deepEqual(stored.profiles.map(each => [each.name, each.out]), [['Dev', { 'skill:pager': ['codex-cli'], 'mcp:sentry': ['copilot-cli'] }], ['Now', { 'skill:pager': ['codex-cli'], 'mcp:sentry': ['copilot-cli'] }]]);
    assert.deepEqual(inUse(await profiles(), await live(box), []).map(each => each.name), ['Dev', 'Now']);
    // Unticked, pager keeps its keep-out in the profile, so a later tick puts it back where it was.
    await saveProfile(box.context, { id: dev, items: ['skill:dev', 'mcp:sentry', 'agent:writer'] });
    assert.deepEqual((await profilesFile(box)).profiles[0]!.out, { 'skill:pager': ['codex-cli'], 'mcp:sentry': ['copilot-cli'] });
  } finally { await box.cleanup(); }
});

test('The page and the switch decide the same tools for each kind: with Antigravity unticked, an agent (Antigravity holds none) keeps its keep-outs, and the result says what the preview did', async () => {
  const { box, made } = await home();
  try {
    const tools = [...box.tools, 'antigravity-cli'] as HarnessId[], id = await made('No Antigravity', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    await saveProfile(box.context, { id, tools: without('antigravity-cli') });
    const read = await readLibraries(box.context), plan = 'stop' in read ? undefined : liveItems(read.libraries, read.plugins, tools);
    const preview = listedChanges((await profilesFile(box)).profiles.find(each => each.id === id)!, plan!, []).retooled.map(row => row.id);
    const switched = await switchProfile(box.context, tools, id, NO_PLUGINS);
    assert.deepEqual([preview, (switched.retooled ?? []).map(each => each.id), (await keptOut(box))['agent:writer']], [['skill:dev', 'skill:pager', 'mcp:sentry'], ['skill:dev', 'skill:pager', 'mcp:sentry'], []]);
  } finally { await box.cleanup(); }
});

test('The Undo of a switch gives an item he turned Off since its keep-outs back, and leaves it Off', async () => {
  const { box, made } = await home();
  try {
    const everyday = await made('Everyday', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    await saveProfile(box.context, { id: everyday, tools: without() });
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: ['codex-cli'], seenOn: true }]);
    const switched = await switchProfile(box.context, box.tools, everyday, NO_PLUGINS);
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: [], seenOn: true }]);
    await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS);
    const pager = (await live(box)).find(item => item.id === 'skill:pager')!;
    assert.deepEqual([pager.on, pager.except], [false, ['codex-cli']]);
  } finally { await box.cleanup(); }
});

test('The Undo of a switch names an item it turned off that a tool still loads: his own copy, put back by hand where the item is kept out', async () => {
  const { box, made } = await home();
  try {
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: ['codex-cli'], seenOn: true }]);
    const id = await made('Claude only', ['skill:dev', 'skill:pager', 'mcp:sentry', 'agent:writer']);
    await saveProfile(box.context, { id, tools: without('codex-cli', 'copilot-cli') });
    const switched = await switchProfile(box.context, box.tools, id, NO_PLUGINS);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Mine.', 'pager') }, [], 'pager');
    await applySkills(box.context, box.tools, []);
    await undoSwitch(box.context, box.tools, switched.event!, NO_PLUGINS);
    const entry = (await history(box)).find(each => each.id === switched.event)!.profile!;
    assert.deepEqual([leftLoadingAfter(entry, await homeNow(box)), !!(await bytes(folderOf(box, 'codex-cli', 'pager')))], [['pager in Codex, still loading from a copy of yours there'], true]);
  } finally { await box.cleanup(); }
});

test('A server Off and blocked in Copilot CLI that a profile keeps out of Copilot CLI turns On elsewhere, its off-switch left there and nothing said of it', async () => {
  const { box, made } = await home();
  try {
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: true }]);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: false, except: [], seenOn: true }]);
    await writeFile(join(box.home, SETTINGS['copilot-cli']), `${JSON.stringify({ disabledMcpServers: ['sentry'] }, null, 2)}\n`);
    const id = await made('Quiet', ['mcp:sentry']);
    await saveProfile(box.context, { id, tools: without('copilot-cli') });
    const switched = await switchProfile(box.context, box.tools, id, NO_PLUGINS);
    assert.deepEqual([switched.on, switched.settingsChanged, JSON.parse((await text(box, SETTINGS['copilot-cli']))!).disabledMcpServers, (await keptOut(box))['mcp:sentry']],
      [['sentry'], undefined, ['sentry'], ['copilot-cli']]);
  } finally { await box.cleanup(); }
});

test('Each writer leaves a format 3 file format 3 (a rename, a delete and its Undo, a plugin’s read renaming an id), and on a format 4 file keeps `tools` and `out`, `out` keyed by the new id', async () => {
  const { box, made } = await home();
  const one = async (id: string) => (await profilesFile(box)).profiles.find(each => each.id === id);
  try {
    const dev = await made('Dev', ['skill:dev', 'skill:pager']), other = await made('Other', ['skill:dev', 'skill:old']);
    await saveProfile(box.context, { id: dev, name: 'Dev work' });
    const gone = (await one(other))!;
    await deleteProfile(box.context, other);
    await saveProfile(box.context, { ...gone, restore: true });
    assert.deepEqual(await profilesNaming(box.context, ['skill:old'], 'skill:new'), ['Other']);
    assert.deepEqual([(await profilesFile(box)).formatVersion, await one(other)], [3, { ...gone, items: ['skill:dev', 'skill:new'] }]);
    // Codex unticked in Dev work, with pager kept out of Copilot CLI on the Library: format 4, each profile filled in.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: ['copilot-cli'], seenOn: true }]);
    await saveProfile(box.context, { id: dev, tools: without('codex-cli') });
    const owned = { id: dev, name: 'Dev work', items: ['skill:dev', 'skill:pager'], switchesPluginItems: true, tools: without('codex-cli'), out: { 'skill:pager': ['copilot-cli'] } };
    assert.deepEqual([(await profilesFile(box)).formatVersion, await one(dev), (await one(other))?.out], [4, owned, {}]);
    await saveProfile(box.context, { id: dev, name: 'Dev' });
    const filled = (await one(other))!;
    await deleteProfile(box.context, other);
    assert.deepEqual([(await profilesFile(box)).formatVersion, await one(dev)], [4, { ...owned, name: 'Dev' }]);
    // Since the delete, dev kept out of Codex by hand: the profile comes back with its own `out`, not one filled in again.
    await applySkills(box.context, box.tools, [{ key: 'dev', on: true, except: ['codex-cli'], seenOn: true }]);
    await saveProfile(box.context, { ...filled, restore: true });
    assert.deepEqual(await one(other), filled, 'Undo of Delete brings its `out` back');
    assert.deepEqual(await profilesNaming(box.context, ['skill:pager'], 'skill:pager-root'), ['Dev']);
    assert.deepEqual(await one(dev), { ...owned, name: 'Dev', items: ['skill:dev', 'skill:pager-root'], out: { 'skill:pager-root': ['copilot-cli'] } });
  } finally { await box.cleanup(); }
});

// ---------- A plugin's items, switched on real files ----------
// docs@team brings the skills pdf-reader and spreadsheet and the MCP server issues. Claude Code and Codex have it installed, from
// the marketplace /m; Pi takes no plugins, so its skills are placed there as library items linked to it. A switch plans from the
// home as the page read it (sideNow) and turns each copy by its own switch: Codex's rule in config.toml, Pi's library item.

const DOCS_ID = 'docs-id', docsId = (kind: ItemKind, key: string) => `plugin:${kind}:docs@team/${key}`;
const CODEX_BEFORE = '[marketplaces.team]\nsource = "/m"\n\n[plugins."docs@team"]\nenabled = true\n';
const putFile = async (path: string, body: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, body); };

/**
 * docs@team installed in Claude Code and Codex and placed in Pi; with `copilot`, installed in Copilot CLI too, beside a server of
 * the person's own named issues there; with `opencode`, placed in OpenCode too.
 */
async function pluginHome({ copilot = false, opencode = false } = {}) {
  const box = await sandbox(['claude-cli', 'codex-cli', 'pi-cli', ...(copilot ? ['copilot-cli' as const] : []), ...(opencode ? ['opencode-cli' as const] : [])]);
  const copyIn = async (folder: string) => {
    for (const name of ['pdf-reader', 'spreadsheet']) await putFile(join(folder, 'skills', name, 'SKILL.md'), skillText(`The ${name} skill.`, name));
    await putFile(join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['issues'] } } }));
    await putFile(join(folder, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'docs', version: '1.0.0' }));
    await putFile(join(folder, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'docs', version: '1.0.0', skills: './skills', mcpServers: './.mcp.json' }));
  };
  const market = { team: { source: { source: 'directory', path: '/m' } } }, claude = join(box.home, '.claude/plugins/cache/team/docs/1.0.0');
  await copyIn(claude);
  await putFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'docs@team': [{ scope: 'user', installPath: claude, version: '1.0.0' }] } }));
  await putFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ extraKnownMarketplaces: market, enabledPlugins: { 'docs@team': true } }, null, 2)}\n`);
  await copyIn(join(box.home, '.codex/plugins/cache/team/docs/1.0.0'));
  await putFile(join(box.home, '.codex/config.toml'), CODEX_BEFORE);
  if (copilot) {
    const cache = join(box.home, '.copilot/installed-plugins/team/docs');
    await copyIn(cache);
    await putFile(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [{ name: 'docs', marketplace: 'team', version: '1.0.0', cache_path: cache, enabled: true }] }));
    await putFile(join(box.home, '.copilot/settings.json'), `${JSON.stringify({ extraKnownMarketplaces: market }, null, 2)}\n`);
    await putFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { command: 'mine' } } }, null, 2)}\n`);
  }
  // Placed in Pi: each skill taken in from Pi alone, then linked to the plugin, as the plugin's own run leaves them (pluginlibrary.ts).
  for (const name of ['pdf-reader', 'spreadsheet']) await put(box, 'pi-cli', { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
  await applySkills(box.context, ['pi-cli'], ['pdf-reader', 'spreadsheet'].map(key => ({ key, on: true, except: [] })));
  const record = join(box.home, '.central-knot/skills.json'), stored = JSON.parse(await readFile(record, 'utf8'));
  for (const key of ['pdf-reader', 'spreadsheet']) Object.assign(stored.items[key], { source: DOCS_ID, seen: stored.items[key].hash });
  await writeFile(record, JSON.stringify(stored));
  await savePluginRecord(box.home, { tools: box.tools, knows: [...harnessIds], plugins: [{ id: DOCS_ID, source: '/m', marketName: 'team', plugin: 'docs', on: true, except: [] }] });
  // OpenCode's copies, as a pass places an item that is On in each tool it isn't kept out of.
  if (opencode) await applySkills(box.context, box.tools, []);
  const made = async (name: string, items: string[]) => (await saveProfile(box.context, { name, items })).id!;
  return { box, made };
}

/**
 * The home as the page reads it, for the profiles (homeItems, pluginLive), and what a switch is given of the plugins' items:
 * planned from that one read, each copy turned through its tool's own switch (plugins.ts setSkill, setPart), as main.ts pluginSide does.
 */
async function sideNow(box: Box) {
  let binaries: Partial<Record<PluginTool, string>> = {};
  if (box.tools.includes('copilot-cli')) {
    // Copilot CLI's `skill enable|disable <name>`, as the real one writes it: disabledSkills in its settings.json (tests/standin.ts).
    const js = `const fs=require("fs"),p=require("path"),[a,b,c]=process.argv.slice(1);if(a==="skill"&&(b==="enable"||b==="disable")&&c){const f=p.join(process.env.HOME,".copilot/settings.json"),j=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,"utf8")):{};const l=(Array.isArray(j.disabledSkills)?j.disabledSkills:[]).filter(x=>x!==c);if(b==="disable")l.push(c);if(l.length)j.disabledSkills=l;else delete j.disabledSkills;fs.writeFileSync(f,JSON.stringify(j,null,2)+"\\n");process.exit(0);}process.exit(9);`;
    binaries = { 'copilot-cli': await standIn(join(box.base, 'bin/copilot'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} -e '${js}' "$@"\n`, js) };
  }
  if (box.tools.includes('claude-cli')) {
    // Claude Code's `plugin enable|disable <id>`, as the real one writes it: enabledPlugins in its settings.json, every other key
    // kept; each call also listed in the box's claude-calls; refused while the box has refuse-<enable|disable>-<id>.
    const calls = JSON.stringify(join(box.base, 'claude-calls')), refused = JSON.stringify(box.base);
    const js = `const fs=require("fs"),p=require("path"),[a,b,c]=process.argv.slice(1);if(a==="plugin"&&(b==="enable"||b==="disable")&&c){const f=p.join(process.env.HOME,".claude/settings.json"),j=JSON.parse(fs.readFileSync(f,"utf8"));j.enabledPlugins={...j.enabledPlugins,[c]:b==="enable"};fs.writeFileSync(f,JSON.stringify(j,null,2)+"\\n");process.exit(0);}process.exit(9);`;
    const listedAndRefused = `const [, , did, id] = process.argv; require("fs").appendFileSync(${calls}, did + " " + id + "\\n"); if (require("fs").existsSync(${refused} + "/refuse-" + did + "-" + id)) process.exit(9);\n`;
    binaries = { ...binaries, 'claude-cli': await standIn(join(box.base, 'bin/claude'),
      `#!/bin/sh\necho "$2 $3" >> ${calls}\n[ -f ${refused}/refuse-$2-$3 ] && exit 9\nexec ${JSON.stringify(process.execPath)} -e '${js}' "$@"\n`, `${listedAndRefused}${js}`) };
  }
  const context = { ...box.context, dataDir: join(box.base, 'data'), binaries };
  const view = { pluginItems: await readPluginItems(context, box.tools), profiles: await readProfiles(box.home), skills: await skillsView(box.context, box.tools),
    mcp: await serversView(box.context, box.tools), agents: await agentsView(box.context, box.tools) } as unknown as HomeView;
  const plugins = pluginLive(view), never = async () => { throw new Error('A profile never installs or uninstalls.'); };
  const api: PlanApi = { install: never, uninstall: never,
    setSkill: async (source, marketName, plugin, skill, tool, on) => ({ reports: [await setSkill(context, marketName, plugin, skill, tool as PluginTool, on, source)] }),
    setPart: async (source, marketName, plugin, part, tool, on) => ({ reports: [await setPart(context, marketName, plugin, part, tool as PluginTool, on, source)] }),
    setWhole: async (source, marketName, plugin, tool, on) => ({ reports: [await setWhole(context, marketName, plugin, tool as PluginTool, on, source)] }) };
  const side: PluginSide = { live: async () => plugins, run: async ops => (await runPlan(ops, api, box.home)).done };
  return { view, live: homeItems(view), plugins, side, binaries, inUse: async () => inUse((await readProfiles(box.home)).profiles, homeItems(view), plugins).map(each => each.name) };
}
/** The files a plugin's items live in: Codex's and Claude Code's settings, and each skill's folder in Pi. */
const pluginFiles = async (box: Box) => ({ codex: await text(box, '.codex/config.toml'), claude: await text(box, '.claude/settings.json'),
  pi: { 'pdf-reader': await bytes(folderOf(box, 'pi-cli', 'pdf-reader')), spreadsheet: await bytes(folderOf(box, 'pi-cli', 'spreadsheet')) } });
const pdfOffInCodex = `${CODEX_BEFORE}\n[[skills.config]]\nname = "docs:pdf-reader"\nenabled = false\n`;

test('His case on real files: a plugin’s skill left out by a profile goes off in Codex by its own rule and out of Pi, stays on in Claude Code with its ticked sibling, the plugin untouched; that profile is in use; switching back puts every file back', async () => {
  const { box, made } = await pluginHome();
  try {
    const work = await made('Work', [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), other = await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]);
    const before = await pluginFiles(box), first = await sideNow(box);
    assert.deepEqual(await first.inUse(), ['Work']);
    const switched = await switchProfile(box.context, box.tools, other, first.side);
    assert.deepEqual([switched.on, switched.off, switched.left, switched.results], [[], ['pdf-reader'], [], []]);
    const after = await pluginFiles(box);
    assert.deepEqual([after.codex, after.pi['pdf-reader'], after.pi.spreadsheet, after.claude], [pdfOffInCodex, undefined, before.pi.spreadsheet, before.claude],
      'Codex’s rule for pdf-reader alone (the plugin still enabled), Pi’s copy out, spreadsheet and Claude Code as they were');
    assert.deepEqual((await history(box)).at(-1)!.profile, { toName: 'Other', toId: other, on: [], off: [], plugins: [
      { id: docsId('skill', 'pdf-reader'), name: 'pdf-reader', tool: 'codex-cli', on: false }, { id: docsId('skill', 'pdf-reader'), name: 'pdf-reader', tool: 'pi-cli', on: false }] });
    const now = await sideNow(box);
    assert.deepEqual(await now.inUse(), ['Other']);
    assert.deepEqual(now.plugins.find(item => item.id === docsId('skill', 'pdf-reader'))!.copies.map(copy => [copy.tool, copy.on, copy.way]), [['claude-cli', true, 'whole'], ['codex-cli', false, 'switch'], ['pi-cli', false, 'switch']]);
    const back = await switchProfile(box.context, box.tools, work, now.side);
    assert.deepEqual([back.on, back.off, back.results], [['pdf-reader'], [], []]);
    assert.deepEqual(await pluginFiles(box), before);
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Work']);
  } finally { await box.cleanup(); }
});

test('Undo of a switch after Codex was changed by hand: Pi’s copy comes back, Codex is left as the person left it and said, and nothing is left to undo', async () => {
  const { box, made } = await pluginHome();
  try {
    await made('Work', [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]);
    const before = await pluginFiles(box);
    const switched = await switchProfile(box.context, box.tools, await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), (await sideNow(box)).side);
    await writeFile(join(box.home, '.codex/config.toml'), CODEX_BEFORE);
    const undone = await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.stopped, undone.switched], [undefined, { on: ['pdf-reader'], off: [], left: [], since: ['pdf-reader in Codex, changed since the switch'] }]);
    assert.deepEqual(await pluginFiles(box), before, 'Pi’s copy back; Codex as the person left it, which is as before');
    assert.match((await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side)).stopped ?? '', /nothing to undo/i);
  } finally { await box.cleanup(); }
});

test('A copy Pi edited is the person’s own: a switch writes nothing over it, and turns the plugin’s item in Codex alone', async () => {
  const { box, made } = await pluginHome();
  try {
    // Edited just before the switch, so the switch's own pass lets it go (library.ts A PLUGIN): its click is then not taken.
    await writeFile(join(folderOf(box, 'pi-cli', 'pdf-reader'), 'SKILL.md'), skillText('Mine now.', 'pdf-reader'));
    const mine = await bytes(folderOf(box, 'pi-cli', 'pdf-reader')), other = await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]);
    const switched = await switchProfile(box.context, box.tools, other, (await sideNow(box)).side);
    // History: the switch, with Codex's copy alone; Pi's copy let go as his own; his edit kept as its version.
    assert.deepEqual([switched.off, switched.left, (await history(box)).map(entry => [entry.kind, entry.cause, entry.profile?.plugins?.map(copy => copy.tool)]).slice(-3)],
      [['pdf-reader'], ['pdf-reader'], [['profile', undefined, ['codex-cli']], ['edit', 'own-now', undefined], ['edit', undefined, undefined]]]);
    assert.deepEqual([await text(box, '.codex/config.toml'), await bytes(folderOf(box, 'pi-cli', 'pdf-reader'))], [pdfOffInCodex, mine]);
    // From then on the plugin's item is Codex's copy alone; his own pdf-reader is another id, which Other leaves out.
    assert.deepEqual((await sideNow(box)).plugins.find(item => item.id === docsId('skill', 'pdf-reader'))!.copies.map(copy => copy.tool), ['claude-cli', 'codex-cli']);
  } finally { await box.cleanup(); }
});

test('A copy already as asked when its switch runs (turned by hand after the plan was read) is not recorded, so the Undo leaves it', async () => {
  const { box, made } = await pluginHome();
  try {
    const other = await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), side = (await sideNow(box)).side;
    await writeFile(join(box.home, '.codex/config.toml'), pdfOffInCodex);
    const switched = await switchProfile(box.context, box.tools, other, side);
    assert.deepEqual([switched.off, switched.left, switched.results, (await history(box)).at(-1)!.profile?.plugins?.map(copy => copy.tool)], [['pdf-reader'], [], [], ['pi-cli']], 'neither a change nor a failure');
    await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    assert.equal(await text(box, '.codex/config.toml'), pdfOffInCodex, 'off by hand before the switch, it stays off');
  } finally { await box.cleanup(); }
});

test('A tool whose write fails is said, and is in neither the History entry nor its Undo; the other tools are switched', async () => {
  const { box, made } = await pluginHome();
  try {
    // Codex's folder can't be written: its config.toml is replaced through a file beside it (share.ts writeFileChecked).
    const codex = join(box.home, '.codex'), other = await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), side = (await sideNow(box)).side;
    const switched = await withLock(codex, 'dir-readonly', () => switchProfile(box.context, box.tools, other, side));
    assert.deepEqual([switched.off, switched.left, switched.results.map(result => [result.harness, result.outcome])], [['pdf-reader'], ['pdf-reader'], [['codex-cli', 'failed']]]);
    assert.deepEqual([await text(box, '.codex/config.toml'), await bytes(folderOf(box, 'pi-cli', 'pdf-reader'))], [CODEX_BEFORE, undefined]);
    assert.deepEqual((await history(box)).at(-1)!.profile?.plugins?.map(copy => copy.tool), ['pi-cli']);
    const undone = await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.switched, await text(box, '.codex/config.toml')], [{ on: ['pdf-reader'], off: [], left: [] }, CODEX_BEFORE]);
  } finally { await box.cleanup(); }
});

test('A server of his only found in Copilot CLI (not in Central Knot) is never disabled by a profile: Quiet leaves Copilot CLI’s files intact, turns Claude Code and Codex off, and is in use', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    const copilotBefore = await text(box, '.copilot/settings.json'), mcpBefore = await text(box, '.copilot/mcp-config.json');
    const quiet = await made('Quiet', [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet')]);
    const switched = await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
    assert.deepEqual([switched.off, switched.results], [['issues'], []]);
    assert.deepEqual([await text(box, '.copilot/settings.json'), await text(box, '.copilot/mcp-config.json'), await text(box, '.codex/config.toml'), JSON.parse((await text(box, '.claude/settings.json'))!).deniedMcpServers],
      [copilotBefore, mcpBefore, `${CODEX_BEFORE}\n[plugins."docs@team".mcp_servers.issues]\nenabled = false\n`, [{ serverName: 'plugin:docs:issues' }]]);
    const now = await sideNow(box);
    assert.deepEqual(await now.inUse(), ['Quiet'], 'standing fact of Copilot CLI’s found entry does not hold Quiet back');
    const quietProfile = (await readProfiles(box.home)).profiles.find(each => each.id === quiet)!;
    const copilotCopy = now.plugins.find(item => item.id === issuesId2)!.copies.find(copy => copy.tool === 'copilot-cli')!;
    assert.deepEqual(copilotKeptOnBy(quietProfile, { id: issuesId2 }, copilotCopy), { by: 'found' });
  } finally { await box.cleanup(); }
});

test('After an update drops a skill and brings another, a switch runs without error: the dropped one dormant in the profile, the new one turned off', async () => {
  const { box, made } = await pluginHome();
  try {
    const work = await made('Work', [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]);
    for (const cache of ['.claude/plugins/cache/team/docs/1.0.0', '.codex/plugins/cache/team/docs/1.0.0']) {
      await rm(join(box.home, cache, 'skills/spreadsheet'), { recursive: true });
      await putFile(join(box.home, cache, 'skills/forms/SKILL.md'), skillText('Forms.', 'forms'));
    }
    // The update's read let Pi's spreadsheet go as dropped: Off, linked to nothing (librarypass.ts).
    const record = join(box.home, '.central-knot/skills.json'), stored = JSON.parse(await readFile(record, 'utf8'));
    Object.assign(stored.items.spreadsheet, { on: false, source: undefined });
    await writeFile(record, JSON.stringify(stored));
    const switched = await switchProfile(box.context, box.tools, work, (await sideNow(box)).side);
    assert.deepEqual([switched.stopped, switched.on, switched.off, switched.results], [undefined, [], ['forms'], []]);
    assert.equal(await text(box, '.codex/config.toml'), `${CODEX_BEFORE}\n[[skills.config]]\nname = "docs:forms"\nenabled = false\n`);
    assert.deepEqual((await readProfiles(box.home)).profiles.find(each => each.id === work)?.items, [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')], 'the dropped one stays named, dormant');
  } finally { await box.cleanup(); }
});

test('With the whole plugin off in Codex a switch writes nothing there: it is off there for a profile that leaves it out, and held for one that has it', async () => {
  const { box, made } = await pluginHome();
  try {
    const off = CODEX_BEFORE.replace('enabled = true', 'enabled = false');
    await writeFile(join(box.home, '.codex/config.toml'), off);
    const other = await switchProfile(box.context, box.tools, await made('Other', [docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), (await sideNow(box)).side);
    // Off in Codex counts as off there: pdf-reader agrees with leaving it out; Other's two, which Codex can't turn on, are held.
    assert.deepEqual([other.off, other.results.map(result => result.message), await text(box, '.codex/config.toml'), await bytes(folderOf(box, 'pi-cli', 'pdf-reader'))],
      [['pdf-reader'], ['spreadsheet: The whole plugin docs is off in Codex.', 'issues: The whole plugin docs is off in Codex.'], off, undefined]);
    const work = await switchProfile(box.context, box.tools, await made('Work', [docsId('skill', 'pdf-reader'), docsId('skill', 'spreadsheet'), docsId('mcp', 'issues')]), (await sideNow(box)).side);
    assert.deepEqual([work.on, work.results.map(result => result.message)], [['pdf-reader'], ['pdf-reader: The whole plugin docs is off in Codex.', 'spreadsheet: The whole plugin docs is off in Codex.', 'issues: The whole plugin docs is off in Codex.']]);
    assert.deepEqual([await text(box, '.codex/config.toml'), await (await sideNow(box)).inUse()], [off, []]);
  } finally { await box.cleanup(); }
});

// ---------- Claude Code takes a plugin whole ----------
// Claude Code has no switch for one skill of a plugin, so a profile that chooses plugin items has a plugin on there while it ticks
// any item the plugin brings there, and off while it ticks none. docs@team, in Claude Code alone, brings the skills a, b and c, and
// with `parts` the MCP server s and the agent g; `enabled` false: off there. Its switch there is `claude plugin enable` (sideNow's
// stand-in writes enabledPlugins as the real one does).

async function wholeHome({ enabled = true, parts = false, skills = ['a', 'b', 'c'], denied = [] as string[], notes = false } = {}) {
  const box = await sandbox(['claude-cli']), cache = join(box.home, '.claude/plugins/cache/team/docs/1.0.0');
  for (const name of skills) await putFile(join(cache, 'skills', name, 'SKILL.md'), skillText(`The ${name} skill.`, name));
  await putFile(join(cache, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'docs', version: '1.0.0' }));
  if (parts) {
    await putFile(join(cache, '.mcp.json'), JSON.stringify({ mcpServers: { s: { command: 'npx', args: ['s'] } } }));
    await putFile(join(cache, 'agents/g.md'), '---\nname: g\ndescription: Reviews a change.\n---\n\nYou review changes.\n');
  }
  await putFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'docs@team': [{ scope: 'user', installPath: cache, version: '1.0.0' }] } }));
  const deny = denied.length ? { deniedMcpServers: denied.map(name => ({ serverName: `plugin:docs:${name}` })) } : {};
  await putFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ extraKnownMarketplaces: { team: { source: { source: 'directory', path: '/m' } } }, enabledPlugins: { 'docs@team': enabled }, ...deny }, null, 2)}\n`);
  // With `notes`, a skill of his own in Claude Code, On: a profile of it alone has something to switch to.
  if (notes) { await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes'); await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]); }
  const made = async (name: string, items: string[]) => (await saveProfile(box.context, { name, items })).id!;
  /** What the page's header and both menus say of a switch to `id`, from the home as it is now. */
  const preview = async (id: string) => { const now = await sideNow(box); return switchPreview((await readProfiles(box.home)).profiles.find(each => each.id === id)!, now.live, now.plugins).card; };
  /** A switch to `id`, and what its result adds of the plugin, read from the home after it (app.ts switchOutcome). */
  const switched = async (id: string) => { const done = await switchProfile(box.context, box.tools, id, (await sideNow(box)).side); return { ...done, said: done.profile ? wholeSaid(done.profile, (await sideNow(box)).view) : '' }; };
  const settings = async () => JSON.parse((await text(box, '.claude/settings.json'))!);
  return { box, made, preview, switched, settings };
}
const [aId, sId, gId] = [docsId('skill', 'a'), docsId('mcp', 's'), docsId('agent', 'g')];

test('Claude Code takes a plugin whole: with docs off there, a profile that ticks a alone counts first that docs comes on there, and the switch turns docs on there', async () => {
  const { box, made, preview, switched, settings } = await wholeHome({ enabled: false });
  try {
    const work = await made('Work', [aId]), before = await text(box, '.claude/settings.json');
    assert.equal(await preview(work), 'Switching turns 3 items on. Turns 1 plugin on in Claude Code', 'a, and b and c coming on with docs');
    const done = await switched(work);
    assert.deepEqual([done.stopped, done.on, done.results, (await settings()).enabledPlugins], [undefined, ['a'], [], { 'docs@team': true }]);
    assert.equal(done.said, ' a is on in Claude Code. Its whole plugin docs was turned on there, with its 2 other skills.', 'the result, in the Library’s words');
    assert.deepEqual(done.profile?.wholeSteps?.map(op => op.action), ['plugin-on'], 'History keeps the step, for the Undo');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Work']);
    // Example 7: its Undo from History turns docs off there again, and the file is as it was.
    const undone = await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.stopped, undone.switched?.off, await text(box, '.claude/settings.json')], [undefined, ['a'], before]);
  } finally { await box.cleanup(); }
});

test('With docs on in Claude Code, a profile that ticks none of it counts first that docs goes off there, a plugin installed since the profile was saved too; the switch turns it off', async () => {
  const { box, made, preview, switched, settings } = await wholeHome({ notes: true });
  try {
    const quiet = await made('Quiet', ['skill:notes']);
    assert.equal(await preview(quiet), 'Switching turns 3 items off. Turns 1 plugin off in Claude Code');
    const done = await switched(quiet);
    assert.deepEqual([done.off, (await settings()).enabledPlugins, done.said], [['a', 'b', 'c'], { 'docs@team': false }, ' a is off in Claude Code. Its whole plugin docs was turned off there, with its 2 other skills.']);
  } finally { await box.cleanup(); }
});

test('A profile that ticks every skill of docs says nothing of other skills, and writes nothing in Claude Code', async () => {
  const { box, made, preview, switched } = await wholeHome();
  try {
    const all = await made('All', ['a', 'b', 'c'].map(name => docsId('skill', name))), before = await text(box, '.claude/settings.json');
    assert.deepEqual([await preview(all), (await switched(all)).event, await text(box, '.claude/settings.json')], ['In use · 3 items on', undefined, before]);
  } finally { await box.cleanup(); }
});

test('A plugin of one skill goes on and off with it in Claude Code, said before and after as any plugin is, with no other skill to name', async () => {
  const { box, made, preview, switched, settings } = await wholeHome({ enabled: false, skills: ['a'], notes: true });
  try {
    const work = await made('Work', ['skill:notes', aId]), quiet = await made('Quiet', ['skill:notes']);
    assert.equal(await preview(work), 'Switching turns 1 item on. Turns 1 plugin on in Claude Code');
    assert.deepEqual([(await switched(work)).said, (await settings()).enabledPlugins], [' a is on in Claude Code. Its whole plugin docs was turned on there.', { 'docs@team': true }]);
    assert.equal(await preview(quiet), 'Switching turns 1 item off. Turns 1 plugin off in Claude Code');
    assert.deepEqual([(await switched(quiet)).said, (await settings()).enabledPlugins], [' a is off in Claude Code. Its whole plugin docs was turned off there.', { 'docs@team': false }]);
  } finally { await box.cleanup(); }
});

test('docs off, its server s off by its own switch: a profile that ticks a and s and not the agent g has s on and g off by their own switches before docs comes on; its Undo puts every byte back', async () => {
  const { box, made, switched, settings } = await wholeHome({ enabled: false, parts: true, denied: ['s'] });
  try {
    const work = await made('Work', [aId, sId]), before = await text(box, '.claude/settings.json');
    const done = await switched(work), now = await settings();
    assert.deepEqual([done.results, now.enabledPlugins, now.deniedMcpServers, now.permissions?.deny], [[], { 'docs@team': true }, undefined, ['Agent(docs:g)']]);
    assert.deepEqual(done.profile?.wholeSteps?.map(op => `${op.action} ${op.part?.name ?? ''}`.trim()), ['part-on s', 'part-off g', 'plugin-on'], 'each part’s own switch first, in the steps History keeps');
    await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    assert.equal(await text(box, '.claude/settings.json'), before);
  } finally { await box.cleanup(); }
});

test('docs off, a profile that ticks only its server s: docs comes on for it, with its three skills, as the preview counts first', async () => {
  const { box, made, preview, switched, settings } = await wholeHome({ enabled: false, parts: true });
  try {
    const servers = await made('Servers', [sId]), profileNow = (await readProfiles(box.home)).profiles.find(each => each.id === servers)!;
    assert.equal(await preview(servers), 'Switching turns 4 items on. Turns 1 plugin on in Claude Code', 's, and its three skills coming on with docs');
    assert.deepEqual(takenWhole(profileNow, (await sideNow(box)).view.pluginItems![0]!).brought.map(part => part.name), ['a', 'b', 'c']);
    const done = await switched(servers);
    assert.deepEqual([(await settings()).enabledPlugins, (await settings()).permissions?.deny, done.said], [{ 'docs@team': true }, ['Agent(docs:g)'], ' s is on in Claude Code. Its whole plugin docs was turned on there, with its 3 skills.']);
  } finally { await box.cleanup(); }
});

test('An Undo Claude Code refuses for one of two plugins leaves the switch undoable for it: once the refusal clears, a second Undo turns it back', async () => {
  const { box, made, switched, settings } = await wholeHome({ enabled: false });
  try {
    // A second plugin, solo@team, one skill, off in Claude Code beside docs.
    const solo = join(box.home, '.claude/plugins/cache/team/solo/1.0.0'), record = join(box.home, '.claude/plugins/installed_plugins.json');
    await putFile(join(solo, 'skills/single/SKILL.md'), skillText('The single skill.', 'single'));
    await putFile(join(solo, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'solo', version: '1.0.0' }));
    const installed = JSON.parse((await text(box, '.claude/plugins/installed_plugins.json'))!);
    await writeFile(record, JSON.stringify({ ...installed, plugins: { ...installed.plugins, 'solo@team': [{ scope: 'user', installPath: solo, version: '1.0.0' }] } }));
    await writeFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ ...(await settings()), enabledPlugins: { 'docs@team': false, 'solo@team': false } }, null, 2)}\n`);
    const done = await switched(await made('Both', [aId, 'plugin:skill:solo@team/single']));
    assert.deepEqual((await settings()).enabledPlugins, { 'docs@team': true, 'solo@team': true });
    await writeFile(join(box.base, 'refuse-disable-docs@team'), '');
    const refused = await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    const entry = async () => (await history(box)).find(each => each.id === done.event)!;
    assert.deepEqual([refused.results.map(result => result.outcome), (await settings()).enabledPlugins, (await entry()).undoneBy, undoOffered({ profile: done.profile }, (await sideNow(box)).view)],
      [['failed'], { 'docs@team': true, 'solo@team': false }, undefined, true], 'solo went back; docs, refused, is still undoable');
    await rm(join(box.base, 'refuse-disable-docs@team'));
    const again = await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    assert.deepEqual([again.results, (await settings()).enabledPlugins, !!(await entry()).undoneBy], [[], { 'docs@team': false, 'solo@team': false }, true]);
  } finally { await box.cleanup(); }
});

test('docs turned off by hand after a switch turned it on: the Undo leaves it and says it changed since', async () => {
  const { box, made, switched, settings } = await wholeHome({ enabled: false });
  try {
    const done = await switched(await made('Work', [aId]));
    await writeFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ ...(await settings()), enabledPlugins: { 'docs@team': false } }, null, 2)}\n`);
    const byHand = await text(box, '.claude/settings.json'), undone = await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.stopped, await text(box, '.claude/settings.json')], ['Nothing to undo: each item that switch changed was changed again since.', byHand]);
    assert.equal(undoOffered({ profile: done.profile }, (await sideNow(box)).view), false, 'no Undo offered either');
  } finally { await box.cleanup(); }
});

test('Where Claude Code doesn’t turn docs on (its command fails), every part switch made for it is put back, the server’s deny as well as the agent’s rule, and History keeps nothing of it', async () => {
  const { box, made } = await wholeHome({ enabled: false, parts: true, denied: ['s'] });
  try {
    const work = await made('Work', [aId, sId]), before = await text(box, '.claude/settings.json'), now = await sideNow(box);
    await rm(now.binaries['claude-cli']!);
    const done = await switchProfile(box.context, box.tools, work, now.side);
    assert.deepEqual([done.results.map(result => [result.harness, result.outcome]), done.left, await text(box, '.claude/settings.json')], [[['claude-cli', 'failed']], ['a', 's'], before]);
    assert.deepEqual([done.profile?.plugins, done.profile?.wholeSteps], [[], undefined]);
  } finally { await box.cleanup(); }
});

test('Where a part’s own switch can’t be written, docs is not turned on in Claude Code with a part the profile leaves out', async () => {
  const { box, made, settings } = await wholeHome({ enabled: false, parts: true });
  try {
    // A `permissions` that is not an object: the agent's rule can't be written into it.
    await writeFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ ...(await settings()), permissions: 'odd' }, null, 2)}\n`);
    const done = await switchProfile(box.context, box.tools, await made('Work', [aId]), (await sideNow(box)).side);
    assert.deepEqual([done.results.map(result => result.outcome), (await settings()).enabledPlugins, await text(box, '../claude-calls')], [['failed'], { 'docs@team': false }, undefined], 'Claude Code never asked to enable it');
  } finally { await box.cleanup(); }
});

test('A plugin a profile leaves out goes off in Claude Code even when none of its items changes: said first, not in use, switched, and undone', async () => {
  const { box, made, preview, switched, settings } = await wholeHome({ skills: [], parts: true, denied: ['s'], notes: true });
  try {
    await writeFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ ...(await settings()), permissions: { deny: ['Agent(docs:g)'] } }, null, 2)}\n`);
    const quiet = await made('Quiet', ['skill:notes']), before = await text(box, '.claude/settings.json');
    assert.deepEqual([await preview(quiet), await (await sideNow(box)).inUse()], ['Switching turns 1 plugin off in Claude Code', []]);
    const done = await switched(quiet);
    assert.deepEqual([(await settings()).enabledPlugins, done.said, await (await sideNow(box)).inUse()], [{ 'docs@team': false }, ' The whole plugin docs was turned off in Claude Code.', ['Quiet']]);
    assert.equal(undoOffered({ profile: done.profile }, (await sideNow(box)).view), true, 'its Undo is offered though no item of it changed');
    await undoSwitch(box.context, box.tools, done.event!, (await sideNow(box)).side);
    assert.equal(JSON.parse((await text(box, '.claude/settings.json'))!).enabledPlugins['docs@team'], JSON.parse(before!).enabledPlugins['docs@team']);
  } finally { await box.cleanup(); }
});

test('Each plugin a switch turns on or off whole in Claude Code is counted, one sentence per direction, one-skill and skill-less ones too', () => {
  const kit = (plugin: string, items: InstalledPlugin['items'], off = false): InstalledPlugin => ({ tool: 'claude-cli', plugin, marketName: 'team-tools', listed: true, items, ...(off ? { off } : {}) });
  const server = { kind: 'mcp' as const, name: 's', description: '' }, three = ['brainstorm', 'outline', 'write'].map(skill);
  const on = docsHome([kit('writing-kit', three), kit('solo', [skill('single')]), kit('tracker', [server])], [], [['skill', 'notes', true]]);
  assert.equal(switchPreview(profile('Mine', ['skill:notes']), homeItems(on), pluginLive(on)).card, 'Switching turns 5 items off. Turns 3 plugins off in Claude Code');
  const off = docsHome([kit('writing-kit', three, true), kit('solo', [skill('single')]), kit('tracker', [server], true)], [], [['skill', 'notes', true]]);
  assert.equal(switchPreview(profile('Write', ['skill:notes', 'plugin:skill:writing-kit@team-tools/write']), homeItems(off), pluginLive(off)).card, 'Switching turns 3 items on and 1 off. Turns 1 plugin on in Claude Code. Turns 1 plugin off in Claude Code');
});

test('A switch’s result counts an already-On server whose Copilot CLI off-switch it cleared once, among those turned on, though the switch kept it out of Pi too', () => {
  const cleared = { id: 'mcp:issues', name: 'issues', server: 'issues' }, entry = { toName: 'Mine', copilotCleared: [cleared], except: [{ ...cleared, wasExcept: [], nowExcept: ['pi-cli' as const] }] };
  assert.equal(switchDid(entry, docsHome([])), '1 item turned on');
  assert.equal(changeWords(entryTurns(entry), { on: 0, off: 0 }, 'did'), '1 item turned on. 1 item now out of Pi', 'History’s words as they were');
});

test('The result names the copy of a plugin from the marketplace each step was for, where two marketplaces bring one of that name', () => {
  const copy = (marketName: string, names: string[], off = false): InstalledPlugin => ({ tool: 'claude-cli', plugin: 'review-kit', marketName, listed: true, items: names.map(skill), ...(off ? { off } : {}) });
  const home = { pluginItems: [copy('team-a', ['read-a', 'scan-a']), copy('team-b', ['read-b', 'scan-b'], true)] } as unknown as PluginHome;
  const op = (marketName: string, action: 'plugin-on' | 'plugin-off') => ({ source: '', marketName, plugin: 'review-kit', tool: 'claude-cli' as const, action });
  const entry = { plugins: [{ id: 'plugin:skill:review-kit@team-a/read-a', name: 'read-a', tool: 'claude-cli' as const, on: true }, { id: 'plugin:skill:review-kit@team-b/read-b', name: 'read-b', tool: 'claude-cli' as const, on: false }],
    wholeSteps: [op('team-a', 'plugin-on'), op('team-b', 'plugin-off')] };
  assert.equal(wholeSaid(entry, home), ' read-a is on in Claude Code. Its whole plugin review-kit was turned on there, with its other skill, scan-a. read-b is off in Claude Code. Its whole plugin review-kit was turned off there, with its other skill, scan-b.');
});

test('A skill that comes on in Claude Code with its plugin is said to be on there after the switch, not to have stayed on, and History lists its copy', async () => {
  const { box, made } = await pluginHome();
  try {
    await writeFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ extraKnownMarketplaces: { team: { source: { source: 'directory', path: '/m' } } }, enabledPlugins: { 'docs@team': false } }, null, 2)}\n`);
    const switched = await switchProfile(box.context, box.tools, await made('One', [pdfId2]), (await sideNow(box)).side);
    // Counted once, among those turned on (it also went off in Codex and Pi), as the preview counts it; then the plugin turned on whole.
    assert.equal(switchDid(switched.profile!, (await sideNow(box)).view), '2 items turned on and 1 turned off; spreadsheet turned on in Claude Code and off in Codex and Pi. 1 plugin turned on in Claude Code');
    assert.ok(switched.profile?.plugins?.some(copy => copy.id === sheetId2 && copy.tool === 'claude-cli' && copy.on), 'spreadsheet’s copy brought on in Claude Code is in History’s list');
  } finally { await box.cleanup(); }
});

test('In use, the skills on in Claude Code with a ticked one are counted apart, and leftLoading gives "Still loads in Claude Code" where another tool has it off', () => {
  const claudeOnly = docsHome([docsIn('claude-cli')]), pdf = profile('Pdf', [pdfId]);
  assert.equal(switchPreview(pdf, homeItems(claudeOnly), pluginLive(claudeOnly)).card, 'In use · 1 item on, 1 more on in Claude Code with its plugin');
  const both = docsHome([docsIn('claude-cli'), docsIn('codex-cli', { skillsOff: ['spreadsheet'] })]);
  assert.deepEqual([inUse([pdf], homeItems(both), pluginLive(both)), leftLoading(pdf, homeItems(both), pluginLive(both)).get(sheetId)?.said], [[pdf], 'Still loads in Claude Code']);
});

test('Nothing is done in Claude Code for a plugin only in Codex; an unreadable Claude Code copy is held, and nothing is written there', () => {
  const codexOnly = docsHome([docsIn('codex-cli')]), work = profile('Work', [pdfId]);
  assert.deepEqual([pluginPlan(work, pluginLive(codexOnly)), wholeTurns(work, pluginLive(codexOnly))], [[{ id: sheetId, on: [], off: ['codex-cli'], held: [] }], []]);
  const unread = docsHome([docsIn('claude-cli', { items: [], problem: 'Unreadable.' }), docsIn('codex-cli')]);
  assert.deepEqual(pluginPlan(work, pluginLive(unread)).map(turn => [turn.id, turn.on, turn.off, turn.held.map(held => held.tool)]), [[pdfId, [], [], ['claude-cli']], [sheetId, [], ['codex-cli'], ['claude-cli']]]);
});

// ---------- A plugin's items: the fix round's examples, on real files ----------

const pdfId2 = docsId('skill', 'pdf-reader'), sheetId2 = docsId('skill', 'spreadsheet'), issuesId2 = docsId('mcp', 'issues');

test('A switch that turns his own Copilot CLI server on leaves the plugin’s server of that name on there without holding it, and Mine is in use', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    // His own issues, taken in for Copilot CLI alone, then turned Off: not there now.
    const others: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    await applyServers(box.context, box.tools, [{ key: 'issues', on: true, except: others }]);
    await applyServers(box.context, box.tools, [{ key: 'issues', on: false, except: others, seenOn: true }]);
    assert.equal(JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues, undefined);
    const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
    const switched = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
    assert.deepEqual(switched.results, []);
    assert.deepEqual([JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues?.command, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
      ['mine', undefined], 'his own server back, and no rule that would turn it off');
    const now = await sideNow(box);
    assert.deepEqual(await now.inUse(), ['Mine']);
    const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mine)!;
    const copilotCopy = now.plugins.find(item => item.id === issuesId2)!.copies.find(copy => copy.tool === 'copilot-cli')!;
    assert.deepEqual(copilotKeptOnBy(mineProfile, { id: issuesId2 }, copilotCopy), { by: 'own' });
  } finally { await box.cleanup(); }
});

test('A placed copy counts as turned only in the tools whose own removal went through: Pi’s folder not writable, OpenCode’s copy goes, Pi’s stays, and History has OpenCode', async () => {
  const { box, made } = await pluginHome({ opencode: true });
  try {
    const other = await made('Other', [sheetId2, issuesId2]), side = (await sideNow(box)).side, pi = join(box.home, '.pi/agent/skills');
    const switched = await withLock(pi, 'dir-readonly', () => switchProfile(box.context, box.tools, other, side));
    assert.deepEqual([!!(await bytes(folderOf(box, 'pi-cli', 'pdf-reader'))), await bytes(folderOf(box, 'opencode-cli', 'pdf-reader'))], [true, undefined]);
    assert.deepEqual((await history(box)).find(entry => entry.id === switched.event)!.profile?.plugins?.map(copy => copy.tool), ['codex-cli', 'opencode-cli']);
  } finally { await box.cleanup(); }
});

test('A plugin’s skill and server of one name placed in Pi, one held there: the other’s change is the switch’s, by its kind, and its Undo puts it back', async () => {
  for (const held of ['skill', 'mcp'] as const) {
    // docs's skill issues and server issues in Pi, each taken in from Pi and linked to the plugin, as its own run leaves them; his anchor beside them.
    const box = await sandbox(['pi-cli']), mcp = join(box.home, '.pi/agent/mcp.json');
    try {
      for (const key of ['issues', 'anchor']) await put(box, 'pi-cli', { 'SKILL.md': skillText(key, key) }, [], key);
      await writeFile(mcp, JSON.stringify({ mcpServers: { issues: { command: 'fixture-server' } } }));
      await applySkills(box.context, box.tools, ['issues', 'anchor'].map(key => ({ key, on: true, except: [] })));
      await applyServers(box.context, box.tools, [{ key: 'issues', on: true, except: [] }]);
      for (const store of ['skills.json', 'mcp.json']) {
        const record = join(box.home, '.central-knot', store), stored = JSON.parse(await readFile(record, 'utf8'));
        Object.assign(stored.items.issues, { source: DOCS_ID, seen: stored.items.issues.hash });
        await writeFile(record, JSON.stringify(stored));
      }
      await savePluginRecord(box.home, { tools: box.tools, knows: [...harnessIds], plugins: [{ id: DOCS_ID, source: '/m', marketName: 'team', plugin: 'docs', on: true, except: [] }] });
      const side: PluginSide = { live: async () => pluginLive({ pluginItems: [], profiles: await readProfiles(box.home), skills: await skillsView(box.context, box.tools),
        mcp: await serversView(box.context, box.tools), agents: await agentsView(box.context, box.tools) } as unknown as HomeView), run: async () => { throw new Error('Pi has placed copies only.'); } };
      const files = async () => ({ skill: await bytes(folderOf(box, 'pi-cli', 'issues')), server: JSON.parse(await readFile(mcp, 'utf8')).mcpServers.issues?.command });
      const before = await files(), folder = join(box.home, held === 'skill' ? '.pi/agent/skills' : '.pi/agent');
      const anchorOnly = (await saveProfile(box.context, { name: 'Anchor only', items: ['skill:anchor'] })).id!;
      const switched = await withLock(folder, 'dir-readonly', () => switchProfile(box.context, box.tools, anchorOnly, side));
      const went = held === 'skill' ? 'mcp' : 'skill', after = await files();
      assert.deepEqual([after, (await history(box)).find(entry => entry.id === switched.event)!.profile?.plugins?.map(copy => [copy.id, copy.tool, copy.on])],
        [held === 'skill' ? { skill: before.skill, server: undefined } : { skill: undefined, server: 'fixture-server' }, [[`plugin:${went}:docs@team/issues`, 'pi-cli', false]]],
        `Pi’s ${held} held: it stays, and the entry has the ${went}’s copy, which went`);
      await undoSwitch(box.context, box.tools, switched.event!, side);
      assert.deepEqual(await files(), before, `Pi’s ${held} held: the Undo puts the ${went} back`);
    } finally { await box.cleanup(); }
  }
});

test('An Undo is one History entry, the switch marked undone by it, whether it turned back installed copies alone or a placed copy too', async () => {
  const { box, made } = await pluginHome();
  try {
    const undoOnce = async (profile: string) => {
      const switched = await switchProfile(box.context, box.tools, profile, (await sideNow(box)).side), count = (await history(box)).length;
      await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
      const after = await history(box), entry = after.at(-1)!;
      return [after.length - count, after.find(each => each.id === switched.event)!.undoneBy === entry.id, entry.kind, entry.profile?.undoOf === switched.event, entry.profile?.plugins?.map(copy => copy.tool)];
    };
    // issues alone: installed in Claude Code and Codex.
    assert.deepEqual(await undoOnce(await made('Quiet', [pdfId2, sheetId2])), [1, true, 'profile', true, ['claude-cli', 'codex-cli']]);
    // pdf-reader: Codex's own switch, and Pi's placed copy (no library entry of its own).
    assert.deepEqual(await undoOnce(await made('Other', [sheetId2, issuesId2])), [1, true, 'profile', true, ['codex-cli', 'pi-cli']]);
  } finally { await box.cleanup(); }
});

test('An Undo turns a placed copy off only in the tools its switch turned it on in: OpenCode, let in since, keeps its copy (kept out of Pi alone)', async () => {
  const { box, made } = await pluginHome({ opencode: true });
  try {
    const keepOut = (except: HarnessId[], seenOn: boolean) => applySkills(box.context, box.tools, [{ key: 'pdf-reader', on: seenOn, except, seenOn, forPlugin: DOCS_ID }]);
    await keepOut(['opencode-cli'], true);
    await switchProfile(box.context, box.tools, await made('Other', [sheetId2, issuesId2]), (await sideNow(box)).side);
    const work = await switchProfile(box.context, box.tools, await made('Work', [pdfId2, sheetId2, issuesId2]), (await sideNow(box)).side);
    await keepOut([], true);
    assert.ok(await bytes(folderOf(box, 'opencode-cli', 'pdf-reader')), 'let into OpenCode after the switch');
    const undone = await undoSwitch(box.context, box.tools, work.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.switched?.off, await bytes(folderOf(box, 'pi-cli', 'pdf-reader')), !!(await bytes(folderOf(box, 'opencode-cli', 'pdf-reader'))), await text(box, '.codex/config.toml')],
      [['pdf-reader'], undefined, true, pdfOffInCodex]);
  } finally { await box.cleanup(); }
});

test('An Undo names each placed copy it left and why: edited by hand since, so his own now; deleted by hand since', async () => {
  for (const [hand, why] of [['edit', 'edited by hand since, so it is your own now'], ['delete', 'deleted by hand since']] as const) {
    const { box, made } = await pluginHome();
    try {
      await switchProfile(box.context, box.tools, await made('Other', [sheetId2, issuesId2]), (await sideNow(box)).side);
      const work = await switchProfile(box.context, box.tools, await made('Work', [pdfId2, sheetId2, issuesId2]), (await sideNow(box)).side);
      if (hand === 'edit') await writeFile(join(folderOf(box, 'pi-cli', 'pdf-reader'), 'SKILL.md'), skillText('Mine now.', 'pdf-reader'));
      else await rm(folderOf(box, 'pi-cli', 'pdf-reader'), { recursive: true });
      const undone = await undoSwitch(box.context, box.tools, work.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.switched?.off, undone.switched?.left, undone.switched?.since], [['pdf-reader'], [], [`pdf-reader in Pi, ${why}`]], hand);
    } finally { await box.cleanup(); }
  }
});

test('A profile whose every difference is held is not switched, and says why in words the page and the menus share', async () => {
  const { box, made } = await pluginHome();
  try {
    await writeFile(join(box.home, '.codex/config.toml'), CODEX_BEFORE.replace('enabled = true', 'enabled = false'));
    const switched = await switchProfile(box.context, box.tools, await made('Docs', [pdfId2, sheetId2, issuesId2]), (await sideNow(box)).side);
    assert.equal(switched.stopped, 'docs is off in Codex, so 3 of its items can’t be switched from here. Nothing was switched.');
  } finally { await box.cleanup(); }
});

test('A disable rule an earlier switch wrote for the plugin’s server goes when a switch turns his own server of that name on: Quiet, then Dev, then Undo restores the prior rule', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    const others: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    await applyServers(box.context, box.tools, [{ key: 'issues', on: true, except: others }]);
    await applyServers(box.context, box.tools, [{ key: 'issues', on: false, except: others, seenOn: true }]);
    const copilot = async () => ({ his: !!JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues, disabled: JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers ?? [] });
    await switchProfile(box.context, box.tools, await made('Quiet', [pdfId2, sheetId2]), (await sideNow(box)).side);
    assert.deepEqual(await copilot(), { his: false, disabled: ['issues'] }, 'Quiet: neither, so the plugin’s goes off by its name');
    const dev = await switchProfile(box.context, box.tools, await made('Dev', ['mcp:issues', pdfId2, sheetId2]), (await sideNow(box)).side);
    assert.deepEqual([await copilot(), dev.results, dev.settingsChanged],
      [{ his: true, disabled: [] }, [], ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']], 'Dev: his back, rule gone, no hold');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Dev']);
    await undoSwitch(box.context, box.tools, dev.event!, (await sideNow(box)).side);
    assert.deepEqual(await copilot(), { his: false, disabled: ['issues'] }, 'Undo puts the earlier disable rule back');
  } finally { await box.cleanup(); }
});

test('An Undo’s History row counts all it put back, his own items and the plugins’', async () => {
  const { box, made } = await pluginHome();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    const switched = await switchProfile(box.context, box.tools, await made('Other', [sheetId2, issuesId2]), (await sideNow(box)).side);
    await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    const undo = (await history(box)).find(entry => entry.profile?.undoOf === switched.event)!;
    assert.equal(turnsWords(entryTurns(undo.profile!), 'did'), '2 items turned on');
    assert.match((await undoSwitch(box.context, box.tools, undo.id, (await sideNow(box)).side)).stopped ?? '', /nothing to undo/i, 'an Undo’s own row has no Undo');
  } finally { await box.cleanup(); }
});

// ---------- His item, which a plugin still loads ----------
// kit@team, installed in Claude Code (`claude` false: not there; `enabled` false: turned off there) and with `codex` in Codex, brings the skill triage, and
// with `parts` the MCP server tracker and the agent reviewer, each of the same content as his. His own triage and keep are in the
// folder of `mine` (Codex's by default), taken in and On: Central Knot writes keep into the other tool, and nothing of triage where
// the plugin brings the same skill (skills.ts pluginFor). A profile names its items; a plugin's by docsId's form for kit.

const kitId = (kind: ItemKind, key: string) => `plugin:${kind}:kit@team/${key}`;
const KIT_TRACKER = { command: 'npx', args: ['-y', 'tracker'] }, KIT_REVIEWER = { name: 'reviewer', description: 'Reviews a change.', prompt: 'You review changes.' };

async function kitHome({ claude = true, codex = false, enabled = true, triage = 'The triage skill.', mine = 'codex-cli' as Three, shared = [] as string[], parts = false, sibling = false } = {}) {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  const copyIn = async (folder: string) => {
    await putFile(join(folder, 'skills/triage/SKILL.md'), skillText(triage, 'triage'));
    // With `sibling`, a second skill, sort, which a profile can tick to keep kit on in Claude Code while its triage goes off in Codex.
    if (sibling) await putFile(join(folder, 'skills/sort/SKILL.md'), skillText('The sort skill.', 'sort'));
    await putFile(join(folder, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', version: '1.0.0' }));
    await putFile(join(folder, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'kit', version: '1.0.0', skills: './skills' }));
    if (!parts) return;
    await putFile(join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { tracker: KIT_TRACKER } }));
    await putFile(join(folder, 'agents/reviewer.md'), `---\nname: ${KIT_REVIEWER.name}\ndescription: ${KIT_REVIEWER.description}\n---\n\n${KIT_REVIEWER.prompt}\n`);
  };
  if (claude) {
    const market = { team: { source: { source: 'directory', path: '/m' } } }, cache = join(box.home, '.claude/plugins/cache/team/kit/1.0.0');
    await copyIn(cache);
    await putFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'kit@team': [{ scope: 'user', installPath: cache, version: '1.0.0' }] } }));
    await putFile(join(box.home, '.claude/settings.json'), `${JSON.stringify({ extraKnownMarketplaces: market, enabledPlugins: { 'kit@team': enabled } }, null, 2)}\n`);
  }
  if (codex) {
    await copyIn(join(box.home, '.codex/plugins/cache/team/kit/1.0.0'));
    await putFile(join(box.home, '.codex/config.toml'), '[marketplaces.team]\nsource = "/m"\n\n[plugins."kit@team"]\nenabled = true\n');
  }
  for (const name of ['triage', 'keep']) if (!shared.includes(name)) await put(box, mine, { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
  for (const name of shared) await putShared(box, name);
  await applySkills(box.context, box.tools, ['triage', 'keep', ...shared.filter(name => name !== 'triage')].map(key => ({ key, on: true, except: [] })));
  if (parts) {
    await putFile(join(box.home, '.codex/config.toml'), `[mcp_servers.tracker]\ncommand = "npx"\nargs = ["-y", "tracker"]\n`);
    await putFile(join(box.home, '.codex/agents/reviewer.toml'), `name = "reviewer"\ndescription = "${KIT_REVIEWER.description}"\ndeveloper_instructions = "${KIT_REVIEWER.prompt}"\n`);
    await applyServers(box.context, box.tools, [{ key: 'tracker', on: true, except: [] }]);
    await applyAgents(box.context, box.tools, [{ key: 'reviewer', on: true, except: [] }]);
  }
  const made = async (name: string, items: string[]) => (await saveProfile(box.context, { name, items })).id!;
  /** What a switch to `name` would do (the native menus' card), and what its result says once switched (app.ts switchOutcome: switchDid over the view read after it). */
  const preview = async (name: string) => { const now = await sideNow(box); return switchPreview((await readProfiles(box.home)).profiles.find(each => each.name === name)!, now.live, now.plugins).card; };
  const result = async (id: string) => {
    const switched = await switchProfile(box.context, box.tools, id, (await sideNow(box)).side);
    return switchDid(switched.profile!, (await sideNow(box)).view);
  };
  return { box, made, preview, result };
}
/** The plugin's files in Claude Code: its settings, its record and its copy. */
const kitFiles = async (box: Box) => ({ settings: await text(box, '.claude/settings.json'), record: await text(box, '.claude/plugins/installed_plugins.json'),
  triage: await bytes(join(box.home, '.claude/plugins/cache/team/kit/1.0.0/skills/triage')) });

test('His triage in Codex, the same skill a plugin brings in Claude Code: a switch that turns his off says Claude Code still loads it through a plugin, before and after; Codex’s folder goes, the plugin’s files stay', async () => {
  const { box, made, preview, result } = await kitHome();
  try {
    const quiet = await made('Quiet', ['skill:keep', kitId('skill', 'triage')]), before = await kitFiles(box);
    // Where it goes off and where it still loads; after, its copy gone, where it is not.
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off in Codex; still in Claude Code (through kit)');
    assert.equal(await result(quiet), '1 item turned off, not in Codex; still in Claude Code (through kit)');
    assert.deepEqual([await bytes(folderOf(box, 'codex-cli', 'triage')), await kitFiles(box)], [undefined, before], 'Codex’s copy gone; the plugin as it was');
  } finally { await box.cleanup(); }
});

test('A plugin’s copy keeps nothing of his that the same switch turns off: kit in Codex, his triage in Claude Code’s folder, a profile that leaves both out turns both off and nothing still loads', async () => {
  const { box, made, preview, result } = await kitHome({ claude: false, codex: true, mine: 'claude-cli' });
  try {
    const quiet = await made('Quiet', ['skill:keep']);
    assert.equal(await preview('Quiet'), 'Switching turns 2 items off');
    assert.equal(await result(quiet), '2 items turned off');
  } finally { await box.cleanup(); }
});

test('A plugin turned off in Claude Code keeps nothing on: his triage’s switch says nothing still loads', async () => {
  const { box, made, preview } = await kitHome({ enabled: false });
  try {
    await made('Quiet', ['skill:keep']);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off');
  } finally { await box.cleanup(); }
});

test('A plugin’s triage with other content is another item: nothing is said of his', async () => {
  const { box, made, preview } = await kitHome({ triage: 'Another triage.' });
  try {
    await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off');
  } finally { await box.cleanup(); }
});

test('His triage kept out of Claude Code, where a plugin’s triage with other content is on: a switch that turns his off says nothing of Claude Code, before it or after it', async () => {
  const { box, made, preview, result } = await kitHome({ triage: 'Another triage.' });
  try {
    // Kept out: Central Knot's copy leaves Claude Code, so no copy of his is there to hide the plugin's another skill of that name.
    await applySkills(box.context, box.tools, [{ key: 'triage', on: true, except: ['claude-cli'] }]);
    const quiet = await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.deepEqual([await bytes(folderOf(box, 'claude-cli', 'triage')), await preview('Quiet')], [undefined, 'Switching turns 1 item off']);
    assert.equal(await result(quiet), '1 item turned off');
  } finally { await box.cleanup(); }
});

test('His triage only in the shared folder, which Codex reads, and through the plugin in Claude Code: one item, still loading another way, in either', async () => {
  const { box, made, preview } = await kitHome({ shared: ['triage'] });
  try {
    await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off where Central Knot writes it; it still loads in Claude Code and Codex');
  } finally { await box.cleanup(); }
});

test('Two of his skills, one kept by the plugin in Claude Code and one by the shared folder in Codex: both counted, said as the mixed case', async () => {
  const { box, made, preview } = await kitHome({ shared: ['notes'] });
  try {
    await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.equal(await preview('Quiet'), 'Switching turns 2 items off where Central Knot writes them; they still load across Claude Code and Codex');
  } finally { await box.cleanup(); }
});

test('The plugin in Claude Code and Codex, his triage in Codex, a profile that leaves both out: the plugin goes off in Claude Code too, so only Codex’s folder, his own there (Central Knot never wrote it: Codex has the plugin’s), still loads, as before', async () => {
  const { box, made, preview, result } = await kitHome({ codex: true });
  try {
    const quiet = await made('Quiet', ['skill:keep']);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off; 1 still loads from a copy of yours there, in Codex. Turns 1 plugin off in Claude Code');
    assert.equal(await result(quiet), '1 item turned off; 1 still loads (triage in Codex). 1 plugin turned off in Claude Code');
  } finally { await box.cleanup(); }
});

/**
 * His triage's row in the Library, as the page makes it from the home now (matrix.ts rowsOf: the view's facts, with where a
 * plugin has it on): its tag, and what Codex's cell reads (whether Codex loads a copy, and how its line says Codex has it).
 */
async function triageRow(box: Box) {
  const { view } = await sideNow(box), facts = view.skills.items.find(each => each.key === 'triage')!;
  const row = { ...facts, hashes: hashesOf(facts.copies), pluginOn: pluginOnIn(view, 'skills', facts) };
  return { tag: sentences(libraryWords.skills).placeTag(row, view.skills.library.triage, view.skills.tools), codex: { loads: !!facts.loads?.['codex-cli'], way: facts.anotherWay?.['codex-cli'] } };
}

test('The plugin in Claude Code and Codex, his triage in Codex, both turned off by a switch: his row says it is in Central Knot, Claude Code and Codex, and its tooltip says why of each', async () => {
  const { box, made, result } = await kitHome({ codex: true, sibling: true });
  try {
    // Quiet ticks kit's sort, so kit stays on in Claude Code with its triage; Codex turns its triage off by its own switch.
    await result(await made('Quiet', ['skill:keep', kitId('skill', 'sort')]));
    assert.match((await text(box, '.codex/config.toml'))!, /name = "kit:triage"\nenabled = false/);
    assert.deepEqual((await triageRow(box)).tag, { text: 'in Central Knot, Claude Code and Codex', title: 'Central Knot keeps this skill and its versions. '
      + 'Claude Code has it on through its plugin: its switch there, in the opened row, turns that off. Codex has a copy of its own, left alone while the skill is off.' });
  } finally { await box.cleanup(); }
});

test('The same, then his copy in Codex switched off by path in Codex’s own settings: Codex loads nothing, so his row says it is on in Claude Code only, through its plugin, as its tooltip does', async () => {
  const { box, made, result } = await kitHome({ codex: true, sibling: true });
  try {
    await result(await made('Quiet', ['skill:keep', kitId('skill', 'sort')]));
    await setDisabled(box.context, 'codex-cli', { folder: 'triage', name: 'triage', skillFile: join(folderOf(box, 'codex-cli', 'triage'), 'SKILL.md') }, true);
    assert.deepEqual((await triageRow(box)).tag, { text: 'on in Claude Code only, through its plugin',
      title: 'Central Knot keeps this skill and its versions. Claude Code has it on through its plugin: its switch there, in the opened row, turns that off.' });
  } finally { await box.cleanup(); }
});

test('His triage only in the shared folder, which Codex reads, and the same skill through a plugin in Codex, both turned off by a switch: Codex then loads the shared folder’s, and the result, his row and Codex’s cell say so; the preview, read while the plugin’s part is on, can’t', async () => {
  const { box, made, preview, result } = await kitHome({ claude: false, codex: true, shared: ['triage'] });
  try {
    const quiet = await made('Quiet', ['skill:keep']);
    assert.equal(await preview('Quiet'), 'Switching turns 2 items off');
    assert.equal(await result(quiet), '1 item turned off; 1 still loads (triage in Codex)');
    const { tag, codex } = await triageRow(box);
    assert.deepEqual([tag?.text, codex], ['in Central Knot and Codex', { loads: true, way: 'Codex also reads a copy at …/.agents/skills, which is not Central Knot’s.' }]);
  } finally { await box.cleanup(); }
});

test('The same, with the shared folder’s triage switched off by path in Codex’s own settings: nothing still loads, and neither the preview nor the result says one does', async () => {
  const { box, made, preview, result } = await kitHome({ claude: false, codex: true, shared: ['triage'] });
  try {
    await setDisabled(box.context, 'codex-cli', { folder: 'triage', name: 'triage', skillFile: join(box.home, '.agents/skills/triage/SKILL.md') }, true);
    const quiet = await made('Quiet', ['skill:keep']);
    assert.deepEqual([await preview('Quiet'), await result(quiet)], ['Switching turns 2 items off', '2 items turned off']);
  } finally { await box.cleanup(); }
});

test('A profiles file from before, where Codex’s plugin part is off and Codex loads his triage from the shared folder: the move releases the rule it listed for that copy, turns triage Off as held everywhere, and History says so', async () => {
  const { box } = await kitHome({ claude: false, codex: true, shared: ['triage'] });
  try {
    const config = join(box.home, '.codex/config.toml'), partOff = '\n[[skills.config]]\nname = "kit:triage"\nenabled = false\n';
    await writeFile(config, `${await readFile(config, 'utf8')}${partOff}`);
    // What the earlier profile switch set: Claude Code's override for its folder, Codex's rule for the copy it loads.
    await setDisabled(box.context, 'claude-cli', { folder: 'triage', name: 'triage', skillFile: join(folderOf(box, 'claude-cli', 'triage'), 'SKILL.md') }, true);
    await setDisabled(box.context, 'codex-cli', { folder: 'triage', name: 'triage', skillFile: join(box.home, '.agents/skills/triage/SKILL.md') }, true);
    const old = { formatVersion: 1, profiles: [{ id: 'dev', name: 'Dev', items: ['skill:keep'] }], offByProfile: { 'skill:triage': ['claude-cli', 'codex-cli'] } };
    await writeFile(join(box.home, '.central-knot/profiles.json'), JSON.stringify(old));
    await migrateProfiles(box.context, box.tools);
    const [told] = (await history(box)).filter(entry => entry.kind === 'profile');
    assert.deepEqual([await text(box, '.codex/config.toml'), await text(box, '.claude/settings.json'), Object.fromEntries((await live(box)).map(item => [item.id, item.on])), names(told.profile?.off ?? [])],
      ['[marketplaces.team]\nsource = "/m"\n\n[plugins."kit@team"]\nenabled = true\n' + partOff, '{}\n', { 'skill:triage': false, 'skill:keep': true }, ['triage']]);
  } finally { await box.cleanup(); }
});

test('His triage only in the shared folder turned off, the same skill through a plugin kept on in Codex: the plugin’s is what Codex loads, and what is said', async () => {
  const { box, made, preview, result } = await kitHome({ claude: false, codex: true, shared: ['triage'] });
  try {
    const quiet = await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off in Claude Code; still in Codex (through kit)');
    assert.equal(await result(quiet), '1 item turned off, not in Claude Code; still in Codex (through kit)');
    const { tag, codex } = await triageRow(box);
    assert.deepEqual([tag?.text, codex.loads], ['on in Codex only, through its plugin', false]);
  } finally { await box.cleanup(); }
});

test('His triage in Codex turned off, the same skill through a plugin in Claude Code alone: his row says it is on in Claude Code only, through its plugin', async () => {
  const { box, made, result } = await kitHome();
  try {
    await result(await made('Quiet', ['skill:keep', kitId('skill', 'triage')]));
    assert.equal((await triageRow(box)).tag?.text, 'on in Claude Code only, through its plugin');
  } finally { await box.cleanup(); }
});

test('An MCP server and an agent of his that the plugin brings alike in Claude Code still load there through it while the profile keeps the plugin’s; one that turns the plugin’s off too leaves nothing', async () => {
  const { box, made, preview, result } = await kitHome({ parts: true });
  try {
    const plugin = [kitId('mcp', 'tracker'), kitId('agent', 'reviewer')];
    const servers = await made('No tracker', ['skill:keep', 'skill:triage', 'agent:reviewer', ...plugin]);
    await made('No reviewer', ['skill:keep', 'skill:triage', 'mcp:tracker', ...plugin]);
    await made('Bare', ['skill:keep', 'skill:triage']);
    // Bare ticks nothing of kit, so kit goes off in Claude Code: his server and agent, and kit's skill, server and agent.
    // No tracker / No reviewer leave kit's triage unticked while kit stays on in Claude Code, so both count 2 still load before and after.
    const two = 'Switching turns 1 item off where Central Knot writes it; 2 still load through a plugin, in Claude Code';
    assert.deepEqual([await preview('No tracker'), await preview('No reviewer'), await preview('Bare')], [two, two, 'Switching turns 5 items off. Turns 1 plugin off in Claude Code']);
    assert.equal(await result(servers), '1 item turned off where Central Knot writes it; 2 still load (tracker and triage in Claude Code)');
  } finally { await box.cleanup(); }
});

test('A switch that turns the plugin’s server on in Claude Code, where its own switch had it off, counts it as turned on and says nothing more of his: before the switch and after it alike', async () => {
  const { box, made, preview, result } = await kitHome({ parts: true });
  try {
    const settings = join(box.home, '.claude/settings.json');
    await writeFile(settings, `${JSON.stringify({ ...JSON.parse((await text(box, '.claude/settings.json'))!), deniedMcpServers: [{ serverName: 'plugin:kit:tracker' }] }, null, 2)}\n`);
    const theirs = await made('Theirs', ['skill:keep', 'skill:triage', 'agent:reviewer', kitId('mcp', 'tracker'), kitId('agent', 'reviewer')]);
    assert.equal(await preview('Theirs'), 'Switching turns 1 item on and 1 off; 1 still loads through a plugin, in Claude Code');
    assert.equal(await result(theirs), '1 item turned on and 1 turned off; 1 still loads (triage in Claude Code)');
  } finally { await box.cleanup(); }
});

// ---------- A profiles file from before ----------

/**
 * A home as the earlier Central Knot left it with the profile Dev in use: what Dev left out was turned off by each tool's own
 * switch, and `offByProfile` lists those switches.
 *   pager   left out, held off in every tool                 → Off; its switches cleared; its folders taken out
 *   half    held off in Claude Code only (on in the others)  → stays On; Claude Code's switch cleared
 *   back    held off in every tool, then turned back on in Codex by hand (still listed) → stays On; the others cleared
 *   mine    switched off in Codex by hand (not listed)       → stays as it is, switch and all
 *   fresh   taken in since the last switch                   → stays On
 *   loose   only found in Codex, held off there              → its switch cleared, nothing else
 *   sentry  held off in every tool: Claude Code's deny, Copilot CLI's list, Codex's `enabled = false` in its table
 *           → Off; every switch cleared (Codex's before its entry goes), and its entries taken out by the same pass
 *   docs    held off in Codex only                           → stays On; Codex's switch cleared
 *   writer  an agent, On                                     → joins every profile
 */
async function oldHome(active?: string) {
  const box = await sandbox(tools);
  for (const name of ['pager', 'half', 'back', 'mine', 'fresh']) for (const tool of tools) await put(box, tool, { 'SKILL.md': skillText(`The ${name} skill.`, name) }, [], name);
  await put(box, 'codex-cli', { 'SKILL.md': skillText('Loose.', 'loose') }, [], 'loose');
  const entry = { 'claude-cli': { type: 'stdio', command: 'x' }, 'copilot-cli': { type: 'local', command: 'x', tools: ['*'] } };
  const servers = (tool: 'claude-cli' | 'copilot-cli') => ({ sentry: { ...entry[tool], command: 'sentry' }, docs: { ...entry[tool], command: 'docs' } });
  await writeFile(join(box.home, MCP['claude-cli']), `${JSON.stringify({ mcpServers: servers('claude-cli') }, null, 2)}\n`);
  await writeFile(join(box.home, MCP['copilot-cli']), `${JSON.stringify({ mcpServers: servers('copilot-cli') }, null, 2)}\n`);
  await writeFile(join(box.home, MCP['codex-cli']), 'model = "gpt-6"\n\n[mcp_servers.sentry]\ncommand = "sentry"\nstartup_timeout_sec = 9\n\n[mcp_servers.docs]\ncommand = "docs"\n');
  for (const tool of tools) await mkdir(join(box.home, AGENTS[tool], '..'), { recursive: true });
  await writeFile(join(box.home, AGENTS['claude-cli']), '---\nname: writer\ndescription: Writes docs\n---\n\nYou write docs.\n');
  await applySkills(box.context, box.tools, ['pager', 'half', 'back', 'mine'].map(key => ({ key, on: true, except: [] })));
  await applyServers(box.context, box.tools, ['sentry', 'docs'].map(key => ({ key, on: true, except: [] })));
  await applyAgents(box.context, box.tools, [{ key: 'writer', on: true, except: [] }]);
  // The switches, as the earlier profile switch (and the person, for mine) set them.
  const skillOff = (tool: Tool, name: string) => setDisabled(box.context, tool, { folder: name, name, skillFile: join(folderOf(box, tool, name), 'SKILL.md') }, true);
  for (const tool of tools) await skillOff(tool, 'pager');
  for (const tool of ['claude-cli', 'copilot-cli'] as const) await skillOff(tool, 'back');
  await skillOff('claude-cli', 'half');
  await skillOff('codex-cli', 'mine');
  await skillOff('codex-cli', 'loose');
  const serverOff = async (tool: Tool, name: string) => writeFile(mcpSwitchPath(box.context, tool), withMcpSwitch(tool, await readFile(mcpSwitchPath(box.context, tool), 'utf8').catch(() => ''), name, true));
  for (const tool of tools) await serverOff(tool, 'sentry');
  await serverOff('codex-cli', 'docs');
  await applySkills(box.context, box.tools, [{ key: 'fresh', on: true, except: [] }]);
  const old = { formatVersion: 1, profiles: [{ id: 'dev', name: 'Dev', items: ['skill:half', 'skill:mine', 'mcp:docs'] }, { id: 'all', name: 'All', items: ['skill:pager', 'mcp:Sentry'] }],
    ...(active ? { active } : {}), offByProfile: { 'skill:pager': tools, 'skill:half': ['claude-cli'], 'skill:back': tools, 'skill:loose': ['codex-cli'], 'mcp:sentry': tools, 'mcp:docs': ['codex-cli'] } };
  await writeFile(join(box.home, '.central-knot/profiles.json'), `${JSON.stringify(old, null, 2)}\n`);
  return { box, old: await text(box, '.central-knot/profiles.json') };
}
/** Every file the old home's items live in, by path, as text (a folder: its files). */
async function files(box: Box) {
  const found: Record<string, unknown> = {};
  for (const tool of tools) {
    for (const name of ['pager', 'half', 'back', 'mine', 'fresh', 'loose']) found[`${tool} skill ${name}`] = await bytes(folderOf(box, tool, name));
    found[`${tool} mcp`] = await text(box, MCP[tool]);
    found[`${tool} settings`] = await text(box, SETTINGS[tool]);
    found[`${tool} agent`] = await text(box, AGENTS[tool]);
  }
  return found;
}
const changed = (before: Record<string, unknown>, after: Record<string, unknown>) => Object.keys(after).filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));

test('Migration clears the switches profiles set and turns Off only what they held off in every tool; one pass after it writes nothing', async () => {
  const { box, old } = await oldHome('dev');
  try {
    const before = await files(box);
    await migrateProfiles(box.context, box.tools);
    const after = await files(box);
    // Changed: the settings that held the listed switches (Codex's config.toml holds its skill rules and servers), the MCP files
    // the server Off was taken out of, and pager's folders.
    assert.deepEqual(changed(before, after), ['claude-cli skill pager', 'claude-cli mcp', 'claude-cli settings', 'copilot-cli skill pager', 'copilot-cli mcp', 'copilot-cli settings', 'codex-cli skill pager', 'codex-cli mcp', 'codex-cli settings']);
    const claude = JSON.parse(after['claude-cli settings'] as string);
    assert.deepEqual([claude.skillOverrides ?? {}, claude.deniedMcpServers], [{}, undefined], 'pager’s, half’s and back’s overrides cleared, and sentry’s deny, as every tool’s switch');
    assert.deepEqual([Object.keys(JSON.parse(after['claude-cli mcp'] as string).mcpServers), await text(box, '.central-knot/claude-denies.json')], [['docs'], undefined], 'no deny kept for later');
    assert.deepEqual(JSON.parse(after['copilot-cli settings'] as string), {}, 'Copilot CLI’s lists emptied');
    assert.deepEqual(Object.keys(JSON.parse(after['copilot-cli mcp'] as string).mcpServers), ['docs']);
    const codex = after['codex-cli mcp'] as string;
    assert.match(codex, /\[mcp_servers\.docs\]\ncommand = "docs"\n\n\[\[skills/, 'docs’s switch cleared; sentry’s entry gone');
    assert.deepEqual(['sentry', 'pager/SKILL.md', 'loose/SKILL.md', 'mine/SKILL.md'].map(word => codex.includes(word)), [false, false, false, true], 'mine’s switch, set by hand, stays');
    const items = Object.fromEntries((await live(box)).map(item => [item.id, item.on]));
    assert.deepEqual(items, { 'skill:back': true, 'skill:half': true, 'skill:mine': true, 'skill:pager': false, 'skill:fresh': true, 'mcp:docs': true, 'mcp:sentry': false, 'agent:writer': true });
    // The old file is kept; the new one has no holds and no profile in use, MCP servers by key, and the agent On in each profile.
    assert.equal(await text(box, '.central-knot/profiles.v1.json'), old);
    assert.deepEqual(JSON.parse((await text(box, '.central-knot/profiles.json'))!), { formatVersion: 2, profiles: [
      { id: 'dev', name: 'Dev', items: ['skill:half', 'skill:mine', 'mcp:docs', 'agent:writer'] }, { id: 'all', name: 'All', items: ['skill:pager', 'mcp:sentry', 'agent:writer'] }] });
    const [told] = (await history(box)).filter(entry => entry.kind === 'profile');
    assert.deepEqual([told.item, told.profile?.migrated, names(told.profile?.off ?? [])], ['Dev', true, ['pager', 'sentry']]);
    // Once moved, nothing is left to do: the migration and a pass write nothing more.
    await migrateProfiles(box.context, box.tools);
    for (const pass of [applySkills, applyServers, applyAgents]) assert.equal((await pass(box.context, box.tools, [])).writes, 0);
    assert.deepEqual(await files(box), after);
  } finally { await box.cleanup(); }
});

test('Migration: a server held off in Codex and Claude Code comes back on with its entry in each, switched on', async () => {
  const { box } = await oldHome('dev');
  try {
    await migrateProfiles(box.context, box.tools);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: false }]);
    assert.match((await text(box, MCP['codex-cli']))!, /\[mcp_servers\.sentry\]\ncommand = "sentry"\nstartup_timeout_sec = 9\n$/);
    assert.deepEqual([!!(await entries(box, 'sentry'))['claude-cli'].entry, JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers], [true, undefined]);
  } finally { await box.cleanup(); }
});

test('A list of Claude Code denies an earlier build’s migration kept is drained: each deny stays while its server is Off, and goes once it is wanted in Claude Code', async () => {
  const { box } = await oldHome();
  try {
    // What such a build left: sentry Off with its deny in Claude Code's settings, listed as kept.
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: false, except: [], seenOn: true }]);
    await keepDenies(box.home, ['sentry']);
    const denied = async () => JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers ?? [];
    await applyServers(box.context, box.tools, []);
    assert.deepEqual([await denied(), await text(box, '.central-knot/claude-denies.json')], [[{ serverName: 'sentry' }], '["sentry"]\n']);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: false }]);
    assert.deepEqual([await denied(), await text(box, '.central-knot/claude-denies.json'), !!(await entries(box, 'sentry'))['claude-cli'].entry], [[], '[]\n', true]);
  } finally { await box.cleanup(); }
});

test('A deny kept by an earlier build, cleared after a pass that found nothing to do: that pass leaves its read to no view, as Claude Code’s settings changed after it (librarypass.ts KeptReads)', async () => {
  const { box } = await oldHome();
  try {
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: false }]);
    // What such a build left: sentry On, with its deny still in Claude Code's settings and listed as kept.
    const settings = join(box.home, SETTINGS['claude-cli']);
    await writeFile(settings, withMcpSwitch('claude-cli', (await text(box, SETTINGS['claude-cli'])) ?? '', 'sentry', true));
    await keepDenies(box.home, ['sentry']);
    const kept = new Map(), done = await applyServers({ ...box.context, kept }, box.tools, [], { background: true });
    assert.deepEqual([done.untouched, kept.has('mcp'), JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers ?? []], [undefined, false, []]);
  } finally { await box.cleanup(); }
});

test('A deny kept by an earlier build stays while a tool’s line switches a server in another tool, and while its Undo runs: Claude Code’s settings are written only by a pass that may write there', async () => {
  const { box } = await oldHome();
  try {
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: false }]);
    // What such a build left: sentry On, with its deny still in Claude Code's settings and listed as kept.
    const settings = join(box.home, SETTINGS['claude-cli']);
    await writeFile(settings, withMcpSwitch('claude-cli', (await text(box, SETTINGS['claude-cli'])) ?? '', 'sentry', true));
    await keepDenies(box.home, ['sentry']);
    const kept = async () => [await text(box, SETTINGS['claude-cli']), await text(box, '.central-knot/claude-denies.json')];
    const before = await kept();
    // Codex's line's switch takes docs out of Codex alone (main.ts scope), then its Undo puts it back there.
    const line = await applyServers(box.context, box.tools, [{ key: 'docs', on: true, except: ['codex-cli'], seenOn: true, writeIn: 'codex-cli' }], { writeIn: 'codex-cli', readersToo: true });
    assert.deepEqual([line.writes, await kept()], [1, before]);
    await restoreServer(box.context, box.tools, line.made![0]!);
    assert.deepEqual([(await text(box, MCP['codex-cli']))!.includes('[mcp_servers.docs]'), await kept()], [true, before]);
    // The next pass that may write in Claude Code drains it.
    await applyServers(box.context, box.tools, []);
    assert.deepEqual([JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers ?? [], await text(box, '.central-knot/claude-denies.json')], [[], '[]\n']);
  } finally { await box.cleanup(); }
});

test('Migration: the first switch after it turns no agent Off, and an old file with no profile in use moves the same way', async () => {
  const { box } = await oldHome();
  try {
    await migrateProfiles(box.context, box.tools);
    const [told] = (await history(box)).filter(entry => entry.kind === 'profile');
    assert.deepEqual([told.item, told.profile?.toName], ['Profiles', undefined]);
    const switched = await switchProfile(box.context, box.tools, 'dev', NO_PLUGINS);
    assert.deepEqual([switched.stopped, switched.on, switched.off], [undefined, [], ['back', 'fresh']]);
    assert.equal((await live(box)).find(item => item.id === 'agent:writer')?.on, true);
    assert.equal(profileNow({ profiles: (await readProfiles(box.home)).profiles }, await live(box), []).name, 'Dev');
    // Undo of the migration's entry turns back on what it turned off.
    const undone = await undoSwitch(box.context, box.tools, told.id, NO_PLUGINS);
    assert.deepEqual(undone.switched?.on, ['pager', 'sentry']);
  } finally { await box.cleanup(); }
});

test('Migration waits where a pass may not write, and does nothing to a file it can’t read', async () => {
  const { box, old } = await oldHome('dev');
  try {
    const before = await files(box);
    await migrateProfiles({ ...box.context, settingsPath: join(box.home, 'elsewhere.json') }, box.tools);
    assert.deepEqual([await files(box), await text(box, '.central-knot/profiles.json')], [before, old], 'a record this app has no memory of waits for Resume');
    assert.ok((await saveProfile(box.context, { name: 'New' })).problem, 'an old file is not edited before it is moved');
    await writeFile(join(box.home, '.central-knot/profiles.json'), '{ not json');
    await migrateProfiles(box.context, box.tools);
    assert.deepEqual([await files(box), await text(box, '.central-knot/profiles.json')], [before, '{ not json']);
  } finally { await box.cleanup(); }
});

// ---------- A profiles file from before, with copies that are not there now ----------

/**
 * A home where a format 1 profile held switches off whose copies are gone now: docs held off in Claude Code (its deny) and in
 * Codex (`enabled = false` in its table), then turned Off and written out of Claude Code, so Codex's own part keeps the switch;
 * web held off in Codex, then kept out of Codex; pager held off in Codex (its rule, by path), then turned Off.
 */
async function goneHome() {
  const box = await sandbox(tools);
  for (const tool of tools) await put(box, tool, { 'SKILL.md': skillText('The pager skill.', 'pager') }, [], 'pager');
  await writeFile(join(box.home, MCP['claude-cli']), `${JSON.stringify({ mcpServers: { docs: { type: 'stdio', command: 'docs' } } }, null, 2)}\n`);
  await writeFile(join(box.home, MCP['codex-cli']), 'model = "gpt-6"\n\n[mcp_servers.docs]\ncommand = "docs"\nstartup_timeout_sec = 9\n\n[mcp_servers.web]\ncommand = "web"\n');
  await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: [] }]);
  await applyServers(box.context, box.tools, ['docs', 'web'].map(key => ({ key, on: true, except: [] })));
  const serverOff = async (tool: Three, name: string) => writeFile(mcpSwitchPath(box.context, tool), withMcpSwitch(tool, await readFile(mcpSwitchPath(box.context, tool), 'utf8').catch(() => ''), name, true));
  await serverOff('claude-cli', 'docs'); await serverOff('codex-cli', 'docs'); await serverOff('codex-cli', 'web');
  await setDisabled(box.context, 'codex-cli', { folder: 'pager', name: 'pager', skillFile: join(folderOf(box, 'codex-cli', 'pager'), 'SKILL.md') }, true);
  await writeFile(join(box.home, '.central-knot/profiles.json'), `${JSON.stringify({ formatVersion: 1, profiles: [{ id: 'all', name: 'All', items: ['mcp:docs', 'mcp:web', 'skill:pager'] }],
    offByProfile: { 'mcp:docs': ['claude-cli', 'codex-cli'], 'mcp:web': ['codex-cli'], 'skill:pager': ['codex-cli'] } }, null, 2)}\n`);
  // Then, in the earlier build: docs and pager Off (and docs written out of Claude Code), web kept out of Codex.
  await applyServers(box.context, box.tools, [{ key: 'docs', on: false, except: [], seenOn: true }, { key: 'web', on: true, except: ['codex-cli'], seenOn: true }]);
  await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: [], seenOn: true }]);
  return box;
}

test('Migration releases a profile’s switch on a copy that is not there now: in a server’s kept own part, in Claude Code’s and Codex’s settings; turned On again, nothing is left switched off', async () => {
  const box = await goneHome();
  try {
    assert.deepEqual([(await entries(box, 'docs'))['codex-cli'].entry, (await entries(box, 'web'))['codex-cli'].entry, await bytes(folderOf(box, 'codex-cli', 'pager'))], [undefined, undefined, undefined]);
    await migrateProfiles(box.context, box.tools);
    // Claude Code's deny goes at once, as every tool's switch, and nothing is kept for later.
    assert.deepEqual([JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers, await text(box, '.central-knot/claude-denies.json')], [undefined, undefined]);
    await switchProfile(box.context, box.tools, 'all', NO_PLUGINS);
    await applyServers(box.context, box.tools, [{ key: 'web', on: true, except: [], seenOn: true }]);
    const servers = await serversView(box.context, box.tools), skills = await skillsView(box.context, box.tools);
    assert.deepEqual(['docs', 'web'].map(key => servers.items.find(row => row.key === key)?.switchedOff ?? []), [[], []]);
    assert.deepEqual(Object.values(skills.items.find(row => row.key === 'pager')?.loads ?? {}).map(at => at?.switchedOff), [false, false, false]);
    assert.match((await text(box, MCP['codex-cli']))!, /\[mcp_servers\.docs\]\ncommand = "docs"\nstartup_timeout_sec = 9\n/, 'Codex’s other own field stays');
  } finally { await box.cleanup(); }
});

test('Migration with Automatic sync off leaves an item that stays On to the ordinary sync rule: a waiting hand edit is not copied', async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    await put(box, 'claude-cli');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await setDisabled(box.context, 'claude-cli', { folder: 'notes', name: 'notes', skillFile: join(folderOf(box, 'claude-cli'), 'SKILL.md') }, true);
    await writeFile(join(box.home, '.central-knot/profiles.json'), JSON.stringify({ formatVersion: 1, profiles: [{ id: 'dev', name: 'Dev', items: [] }], offByProfile: { 'skill:notes': ['claude-cli'] } }));
    const claudeCopy = await bytes(folderOf(box, 'claude-cli'));
    await writeFile(join(folderOf(box, 'codex-cli'), 'SKILL.md'), skillText('A hand edit, waiting while Automatic sync is off.'));
    await migrateProfiles(box.context, box.tools);
    assert.deepEqual([await bytes(folderOf(box, 'claude-cli')), (await skillsView(box.context, box.tools)).items[0]?.loads?.['claude-cli']?.switchedOff], [claudeCopy, false]);
  } finally { await box.cleanup(); }
});

test('Migration keeps no Claude Code deny for a listed switch a person had turned back on, and a deny set by hand later stays', async () => {
  const { box } = await oldHome('dev');
  try {
    const settings = mcpSwitchPath(box.context, 'claude-cli');
    const deny = async (off: boolean) => writeFile(settings, withMcpSwitch('claude-cli', await readFile(settings, 'utf8'), 'sentry', off));
    // sentry is turned Off and its switch in Claude Code is turned back on by hand, before the upgrade.
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: false, except: [] }]);
    await deny(false);
    await migrateProfiles(box.context, box.tools);
    assert.doesNotMatch((await text(box, '.central-knot/claude-denies.json')) ?? '', /sentry/);
    // A deny the person sets later is theirs: turning sentry On leaves it.
    await deny(true);
    await applyServers(box.context, box.tools, [{ key: 'sentry', on: true, except: [], seenOn: false }]);
    assert.deepEqual(JSON.parse((await text(box, SETTINGS['claude-cli']))!).deniedMcpServers, [{ serverName: 'sentry' }]);
  } finally { await box.cleanup(); }
});

test('A migration stopped part-way is finished by the next pass, with one History entry', async () => {
  const box = await goneHome();
  try {
    // pager is On again before the upgrade and held off in every tool: the migration turns it Off, with its one entry; docs stays Off.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: true, except: [], seenOn: false }]);
    await writeFile(join(box.home, '.central-knot/profiles.json'), `${JSON.stringify({ formatVersion: 1, profiles: [], offByProfile: { 'mcp:sentry': tools, 'skill:pager': tools } }, null, 2)}\n`);
    for (const tool of tools) await setDisabled(box.context, tool, { folder: 'pager', name: 'pager', skillFile: join(folderOf(box, tool, 'pager'), 'SKILL.md') }, true);
    const crash = { ...box.context, fault: (at: string) => { if (at === 'before-remove') throw new Error('crash'); } };
    await assert.rejects(migrateProfiles(crash, box.tools), /crash/);
    assert.equal(JSON.parse((await text(box, '.central-knot/profiles.json'))!).formatVersion, 1);
    await migrateProfiles(box.context, box.tools);
    assert.equal(JSON.parse((await text(box, '.central-knot/profiles.json'))!).formatVersion, 2);
    assert.deepEqual([(await live(box)).find(item => item.key === 'pager')?.on, await bytes(folderOf(box, 'codex-cli', 'pager'))], [false, undefined]);
    assert.equal((await history(box)).filter(entry => entry.profile?.migrated).length, 1);
  } finally { await box.cleanup(); }
});

// ---------- An older profile leaves plugin items alone until chosen ----------

/** Sets up docs@team in Claude Code, Codex, Copilot CLI and Pi, with pdf-reader on in Codex and off in Copilot CLI, plus his own skill `notes` (Off). */
async function mixedPluginHome() {
  const { box, made } = await pluginHome({ copilot: true });
  await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes');
  await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
  await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], seenOn: true }]);
  // pdf-reader stays on in Codex, and is off in Copilot CLI by its own switch (`plugin:skill`).
  const copilotSettings = JSON.parse((await text(box, '.copilot/settings.json'))!);
  await writeFile(join(box.home, '.copilot/settings.json'), `${JSON.stringify({ ...copilotSettings, disabledSkills: ['docs:pdf-reader'] }, null, 2)}\n`);
  return { box, made };
}

const mixedPluginFiles = async (box: Box) => ({
  codex: await text(box, '.codex/config.toml'),
  copilot: await text(box, '.copilot/settings.json'),
  claude: await text(box, '.claude/settings.json'),
  piPdf: await bytes(folderOf(box, 'pi-cli', 'pdf-reader')),
  piSheet: await bytes(folderOf(box, 'pi-cli', 'spreadsheet')),
});

test('A format 2 profile leaves mixed plugin copies alone on switch and Undo, is in use by his own items, and never rewrites the format 2 file', async () => {
  const { box } = await mixedPluginHome();
  try {
    const format2 = `${JSON.stringify({ formatVersion: 2, profiles: [{ id: 'legacy', name: 'Legacy', items: ['skill:notes'] }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), format2);
    const beforeFiles = await mixedPluginFiles(box);
    const read = await readProfiles(box.home), legacy = read.profiles[0]!;
    assert.equal(legacy.switchesPluginItems, false);
    const first = await sideNow(box);
    assert.deepEqual(pluginPlan(legacy, first.plugins), [], 'a non-managing profile plans no plugin copy');
    assert.equal(pluginItemsAgree(legacy, first.plugins), true);

    // Switch: turns his own skill `notes` On, leaves every plugin copy and profiles.json byte for byte.
    const switched = await switchProfile(box.context, box.tools, 'legacy', first.side);
    assert.deepEqual([switched.stopped, switched.on, switched.off, switched.results], [undefined, ['notes'], [], []]);
    assert.deepEqual(await mixedPluginFiles(box), beforeFiles, 'Codex, Copilot CLI, Claude Code and Pi plugin copies byte for byte');
    assert.equal(await text(box, '.central-knot/profiles.json'), format2, 'profiles.json stays format 2, byte for byte');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Legacy'], 'in use by his own items alone');
    assert.equal((await history(box)).at(-1)!.profile?.plugins, undefined, 'History records no plugin change');

    // Undo: turns `notes` back Off, still leaves every plugin copy and format 2 profiles.json byte for byte.
    const undone = await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.stopped, undone.switched], [undefined, { on: [], off: ['notes'], left: [] }]);
    assert.deepEqual(await mixedPluginFiles(box), beforeFiles);
    assert.equal(await text(box, '.central-knot/profiles.json'), format2);
    assert.deepEqual(await (await sideNow(box)).inUse(), []);
  } finally { await box.cleanup(); }
});

test('Choosing plugin items on an older profile keeps his own tick, starts with no plugin tick, switches plugin copies on and off, writes format 3, and survives reopening', async () => {
  const { box } = await mixedPluginHome();
  try {
    const format2 = `${JSON.stringify({ formatVersion: 2, profiles: [{ id: 'legacy', name: 'Legacy', items: ['skill:notes'] }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), format2);
    const beforeFiles = await mixedPluginFiles(box);

    // Choose plugin items: changes only profiles.json (now format 3 with switchesPluginItems: true); no plugin ticks added, no tool written.
    const chosen = await saveProfile(box.context, { id: 'legacy', switchesPluginItems: true });
    assert.equal(chosen.problem, undefined);
    assert.deepEqual(await mixedPluginFiles(box), beforeFiles, 'choosing writes no tool file');
    const saved = JSON.parse((await text(box, '.central-knot/profiles.json'))!);
    assert.deepEqual(saved, { formatVersion: 3, profiles: [{ id: 'legacy', name: 'Legacy', items: ['skill:notes'], switchesPluginItems: true }] });

    // Tick pdf-reader (keeping his own notes ticked) and switch: pdf-reader is on in both Codex and Copilot CLI.
    await saveProfile(box.context, { id: 'legacy', items: ['skill:notes', pdfId2] });
    const onBoth = await switchProfile(box.context, box.tools, 'legacy', (await sideNow(box)).side);
    assert.equal(onBoth.stopped, undefined);
    assert.equal(await text(box, '.codex/config.toml'), `${CODEX_BEFORE}\n[[skills.config]]\nname = "docs:spreadsheet"\nenabled = false\n\n[plugins."docs@team".mcp_servers.issues]\nenabled = false\n`, 'pdf-reader stays on in Codex while unticked items turn off');
    assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledSkills, ['docs:spreadsheet'], 'pdf-reader turned on in Copilot CLI; unticked spreadsheet turned off');

    // Untick pdf-reader (keeping his own notes ticked) and switch: pdf-reader is off in both Codex and Copilot CLI, and docs, now
    // with nothing ticked, goes off in Claude Code with spreadsheet, which had come on there with pdf-reader.
    await saveProfile(box.context, { id: 'legacy', items: ['skill:notes'] });
    const offBoth = await switchProfile(box.context, box.tools, 'legacy', (await sideNow(box)).side);
    assert.deepEqual([offBoth.stopped, offBoth.off], [undefined, ['pdf-reader', 'spreadsheet']]);
    assert.match((await text(box, '.codex/config.toml'))!, /name = "docs:pdf-reader"\nenabled = false/);
    assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledSkills.sort(), ['docs:pdf-reader', 'docs:spreadsheet']);

    // Reopen (fresh read from disk): format 3 keeps switchesPluginItems: true, even if a save omits or passes false (no way back).
    await saveProfile(box.context, { id: 'legacy', switchesPluginItems: false });
    const reopened = (await readProfiles(box.home)).profiles[0]!;
    assert.deepEqual(reopened, { id: 'legacy', name: 'Legacy', items: ['skill:notes'], switchesPluginItems: true });
    await writeFile(join(box.home, '.codex/config.toml'), CODEX_BEFORE);
    assert.ok(pluginPlan(reopened, (await sideNow(box)).plugins).some(turn => turn.id === pdfId2 && turn.off.includes('codex-cli')));
  } finally { await box.cleanup(); }
});

test('A new empty profile cannot be switched; ticking one item of his own lets an empty plugin selection turn every switchable plugin item off, and the whole plugin off in Claude Code', async () => {
  const { box } = await pluginHome({ copilot: true });
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    const freshId = (await saveProfile(box.context, { name: 'Fresh', items: [] })).id!;
    const fresh = (await readProfiles(box.home)).profiles[0]!;
    assert.equal(fresh.switchesPluginItems, true);
    assert.equal(JSON.parse((await text(box, '.central-knot/profiles.json'))!).formatVersion, 3);
    const before = await sideNow(box);
    assert.equal(switchable(fresh, await live(box), before.plugins), false, 'empty profile is not offered to switch to');

    // Tick his own `notes` (already On): now switchable, and the empty plugin selection turns every switchable plugin item off.
    await saveProfile(box.context, { id: freshId, items: ['skill:notes'] });
    const ready = (await readProfiles(box.home)).profiles[0]!;
    assert.equal(switchable(ready, await live(box), before.plugins), true);
    const plan = pluginPlan(ready, before.plugins);
    assert.deepEqual(plan.filter(turn => turn.off.length).map(turn => turn.id).sort(), [issuesId2, pdfId2, sheetId2]);
    const switched = await switchProfile(box.context, box.tools, freshId, before.side);
    assert.deepEqual([switched.stopped, switched.on, switched.off.sort()], [undefined, [], ['issues', 'pdf-reader', 'spreadsheet']]);
    assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledSkills.sort(), ['docs:pdf-reader', 'docs:spreadsheet']);
    assert.deepEqual(await bytes(folderOf(box, 'pi-cli', 'pdf-reader')), undefined);
    assert.deepEqual(await bytes(folderOf(box, 'pi-cli', 'spreadsheet')), undefined);
    const claude = JSON.parse((await text(box, '.claude/settings.json'))!);
    assert.deepEqual([claude.enabledPlugins, claude.deniedMcpServers], [{ 'docs@team': false }, undefined], 'off whole there; its server’s own switch left as it was');
  } finally { await box.cleanup(); }
});

test('A plugin installed after a managing and a non-managing profile: the managing one turns its items off at the next switch, the non-managing one leaves them', async () => {
  const { box } = await pluginHome({ copilot: true });
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await writeFile(join(box.home, '.central-knot/profiles.json'), `${JSON.stringify({ formatVersion: 3, profiles: [
      { id: 'old', name: 'Old', items: ['skill:notes'], switchesPluginItems: false },
      { id: 'modern', name: 'Modern', items: ['skill:notes', pdfId2, sheetId2, issuesId2], switchesPluginItems: true },
    ] }, null, 2)}\n`);
    // A second plugin `tracker` (with skill `triage`) is installed later in Codex and Copilot CLI.
    const trackerCodex = join(box.home, '.codex/plugins/cache/team/tracker/1.0.0');
    const trackerCopilot = join(box.home, '.copilot/installed-plugins/team/tracker');
    for (const folder of [trackerCodex, trackerCopilot]) {
      await putFile(join(folder, 'skills/triage/SKILL.md'), skillText('Triage.', 'triage'));
      await putFile(join(folder, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'tracker', version: '1.0.0', skills: './skills' }));
    }
    await writeFile(join(box.home, '.codex/config.toml'), `${CODEX_BEFORE}\n[plugins."tracker@team"]\nenabled = true\n`);
    const copilotCfg = JSON.parse((await text(box, '.copilot/config.json'))!);
    copilotCfg.installedPlugins.push({ name: 'tracker', marketplace: 'team', version: '1.0.0', cache_path: trackerCopilot, enabled: true });
    await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify(copilotCfg));

    const beforeCodex = await text(box, '.codex/config.toml'), beforeCopilot = await text(box, '.copilot/settings.json');
    const now = await sideNow(box), [old, modern] = (await readProfiles(box.home)).profiles;
    assert.deepEqual(pluginPlan(old!, now.plugins), [], 'Old leaves the newly installed plugin alone');
    assert.deepEqual(await now.inUse(), ['Old'], 'Old stays in use; Modern does not until switched');
    assert.deepEqual(pluginPlan(modern!, now.plugins).map(turn => [turn.id, turn.on, turn.off]),
      [['plugin:skill:tracker@team/triage', [], ['codex-cli', 'copilot-cli']]]);

    // Switching to Old (with notes off first so the switch runs) leaves tracker's triage untouched.
    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], seenOn: true }]);
    await switchProfile(box.context, box.tools, 'old', (await sideNow(box)).side);
    assert.deepEqual([await text(box, '.codex/config.toml'), await text(box, '.copilot/settings.json')], [beforeCodex, beforeCopilot]);

    // Switching to Modern turns tracker's triage off in both Codex and Copilot CLI.
    const switched = await switchProfile(box.context, box.tools, 'modern', (await sideNow(box)).side);
    assert.deepEqual([switched.stopped, switched.off], [undefined, ['triage']]);
    assert.match((await text(box, '.codex/config.toml'))!, /name = "tracker:triage"\nenabled = false/);
    assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledSkills, ['tracker:triage']);
  } finally { await box.cleanup(); }
});

test('Renaming, ticking, or deleting and undoing a non-managing profile keeps it non-managing in format 3, with dormant ticks intact; format 1 migration stays format 2 non-managing', async () => {
  const { box } = await mixedPluginHome();
  try {
    const format2 = `${JSON.stringify({ formatVersion: 2, profiles: [{ id: 'legacy', name: 'Legacy', items: ['skill:notes', 'skill:dormant'] }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), format2);

    // Rename: file becomes format 3 and records switchesPluginItems: false; dormant tick stays.
    await saveProfile(box.context, { id: 'legacy', name: 'Old work' });
    assert.deepEqual(JSON.parse((await text(box, '.central-knot/profiles.json'))!),
      { formatVersion: 3, profiles: [{ id: 'legacy', name: 'Old work', items: ['skill:notes', 'skill:dormant'], switchesPluginItems: false }] });

    // Ticking his own items keeps switchesPluginItems: false.
    await saveProfile(box.context, { id: 'legacy', items: ['skill:notes', 'skill:dormant', 'skill:extra'] });
    assert.equal((await readProfiles(box.home)).profiles[0]?.switchesPluginItems, false);

    // Delete -> Undo (restore) keeps switchesPluginItems: false and dormant ticks.
    const gone = (await readProfiles(box.home)).profiles[0]!;
    await deleteProfile(box.context, gone.id);
    assert.deepEqual((await readProfiles(box.home)).profiles, []);
    await saveProfile(box.context, { ...gone, restore: true });
    assert.deepEqual((await readProfiles(box.home)).profiles, [gone]);
  } finally { await box.cleanup(); }

  // Format 1 migration writes format 2, and every moved profile is read as non-managing.
  const { box: migrated } = await oldHome('dev');
  try {
    await migrateProfiles(migrated.context, migrated.tools);
    assert.equal(JSON.parse((await text(migrated, '.central-knot/profiles.json'))!).formatVersion, 2);
    assert.deepEqual((await readProfiles(migrated.home)).profiles.map(each => each.switchesPluginItems), [false, false]);
  } finally { await migrated.cleanup(); }
});

test('Saving writes format 3 (above format 2), and this reader’s format > FORMAT_VERSION rule refuses a format 5 file without changing a byte', async () => {
  const { box } = await home();
  try {
    await saveProfile(box.context, { name: 'Modern', items: ['skill:dev'] });
    const raw = (await text(box, '.central-knot/profiles.json'))!;
    assert.equal(JSON.parse(raw).formatVersion, 3, 'saved in format 3, so a format 2 reader refuses it under format > FORMAT_VERSION');
    // The reader's own format > FORMAT_VERSION check refuses any file saved by a newer format without touching it.
    const newer = `${JSON.stringify({ formatVersion: 5, profiles: [{ id: 'future', name: 'Future', items: ['skill:dev'], switchesPluginItems: true }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), newer);
    assert.match((await readProfiles(box.home)).problem ?? '', /saved by a newer Central Knot.*Nothing in it was changed/);
    assert.match((await saveProfile(box.context, { name: 'Other' })).problem ?? '', /saved by a newer Central Knot/);
    assert.match((await switchProfile(box.context, box.tools, 'future', NO_PLUGINS)).stopped ?? '', /saved by a newer Central Knot/);
    assert.equal(await text(box, '.central-knot/profiles.json'), newer, 'newer file left byte for byte');
  } finally { await box.cleanup(); }
});

test('Choosing plugin items on a non-managing profile that already holds a plugin id drops plugin ids while keeping live and dormant personal ids', async () => {
  const { box } = await mixedPluginHome();
  try {
    const format2 = `${JSON.stringify({ formatVersion: 2, profiles: [{ id: 'hand', name: 'Hand', items: ['skill:notes', 'skill:dormant', pdfId2] }] }, null, 2)}\n`;
    await writeFile(join(box.home, '.central-knot/profiles.json'), format2);

    // Choose (false -> true): drops plugin ids, keeps live and dormant personal ids, starts with zero plugin ticks.
    assert.equal((await saveProfile(box.context, { id: 'hand', switchesPluginItems: true })).problem, undefined);
    assert.deepEqual(JSON.parse((await text(box, '.central-knot/profiles.json'))!),
      { formatVersion: 3, profiles: [{ id: 'hand', name: 'Hand', items: ['skill:notes', 'skill:dormant'], switchesPluginItems: true }] });

    // Switching without ticking anything must not turn pdf-reader on in Copilot CLI; it turns unticked plugin items off.
    const switched = await switchProfile(box.context, box.tools, 'hand', (await sideNow(box)).side);
    assert.equal(switched.stopped, undefined);
    assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledSkills.sort(), ['docs:pdf-reader', 'docs:spreadsheet']);
    assert.match((await text(box, '.codex/config.toml'))!, /name = "docs:pdf-reader"\nenabled = false/);

    // Already managing: ticking a plugin id and saving again with switchesPluginItems: true keeps that plugin tick.
    await saveProfile(box.context, { id: 'hand', items: ['skill:notes', 'skill:dormant', pdfId2] });
    await saveProfile(box.context, { id: 'hand', switchesPluginItems: true });
    assert.deepEqual((await readProfiles(box.home)).profiles[0]?.items, ['skill:notes', 'skill:dormant', pdfId2]);
  } finally { await box.cleanup(); }
});

test('saveProfiles is the one writer of profiles.json: format 3 by default, format 2 (omitting switchesPluginItems) for the format 1 move', async () => {
  const { box } = await home();
  try {
    const list: Profile[] = [{ id: 'a', name: 'A', items: ['skill:dev'], switchesPluginItems: true }];
    await saveProfiles(box.home, list, 2);
    assert.deepEqual(JSON.parse((await text(box, '.central-knot/profiles.json'))!),
      { formatVersion: 2, profiles: [{ id: 'a', name: 'A', items: ['skill:dev'] }] });
    await saveProfiles(box.home, list);
    assert.deepEqual(JSON.parse((await text(box, '.central-knot/profiles.json'))!),
      { formatVersion: 3, profiles: list });
    assert.equal(PLUGIN_ITEMS_STAY, 'Plugin items stay as they are.');
  } finally { await box.cleanup(); }
});

test('switchPreview gives the same line for the page header and both menus: managing and non-managing profiles across every state, and namedCount ignores plugin ids while non-managing', () => {
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], [['skill', 'notes', false], ['skill', 'pager', true]]);
  const liveList = homeItems(home), plugs = pluginLive(home);
  const legacy = profile('Legacy', ['skill:notes'], false);
  const legacyWithPluginId = profile('Legacy', [pdfId], false);
  assert.deepEqual([namedCount(legacyWithPluginId, liveList, plugs), switchable(legacyWithPluginId, liveList, plugs)], [0, false], 'non-managing profile ignores plugin ids');
  assert.equal(switchPreview(legacy, liveList, plugs).card, 'Switching turns 1 item on and 1 off. Plugin items stay as they are.');
  assert.equal(switchPreview(profile('EmptyOld', [], false), liveList, plugs).card, '0 items. Plugin items stay as they are.');
  assert.equal(switchPreview(profile('EmptyNew', [], true), liveList, plugs).card, '0 items');
  // pdf and sheet turn off in Codex, and in Claude Code, which has no switch for one skill of a plugin, with the whole plugin.
  assert.equal(switchPreview(profile('Modern', ['skill:notes'], true), liveList, plugs).card, 'Switching turns 1 item on and 3 off. Turns 1 plugin off in Claude Code');
  // notes on, pager off: Legacy is in use (other personal item off, plugin items left alone); Modern is not (plugin items still on).
  const notesOn = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], [['skill', 'notes', true], ['skill', 'pager', false]]);
  assert.equal(switchPreview(legacy, homeItems(notesOn), pluginLive(notesOn)).card, 'In use · 1 item on, the other 1 of yours off. Plugin items stay as they are.');
  const onlyNotes = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], [['skill', 'notes', true]]);
  assert.equal(switchPreview(legacy, homeItems(onlyNotes), pluginLive(onlyNotes)).card, 'In use · 1 item on. Plugin items stay as they are.');
  // Managing profile with plugin off in Codex: held line from heldWords, no "Plugin items stay as they are."
  const offInCodex = docsHome([docsIn('codex-cli', { off: true })], [], [['skill', 'notes', true]]);
  assert.equal(switchPreview(profile('Docs', ['skill:notes', pdfId, sheetId], true), homeItems(offInCodex), pluginLive(offInCodex)).card,
    'Not in use · document-tools is off in Codex, so 2 of its items can’t be switched from here');
});

// ---------- Copilot CLI shared MCP server name: one name is one switch ----------

/** Takes his own server in `.copilot/mcp-config.json` into Central Knot for Copilot CLI alone, On. */
async function takeInCopilotServer(box: Box, key = 'issues') {
  const others = box.tools.filter(tool => tool !== 'copilot-cli');
  await applyServers(box.context, box.tools, [{ key, on: true, except: others }]);
}
const copilotFiles = async (box: Box) => ({
  settings: await text(box, '.copilot/settings.json'),
  mcp: await text(box, '.copilot/mcp-config.json'),
  codex: await text(box, '.codex/config.toml'),
  claude: await text(box, '.claude/settings.json'),
});

test('Copilot shared name example 1: both configured, a managing profile with his and without the plugin’s writes nothing to Copilot CLI, turns Claude Code and Codex off, and is in use', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    const before = await copilotFiles(box);
    const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
    const switched = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
    assert.deepEqual([switched.stopped, switched.on, switched.off, switched.results], [undefined, [], ['issues'], []]);
    const after = await copilotFiles(box);
    assert.deepEqual([after.settings, after.mcp], [before.settings, before.mcp], 'Copilot CLI’s two files untouched');
    assert.equal(after.codex, `${CODEX_BEFORE}\n[plugins."docs@team".mcp_servers.issues]\nenabled = false\n`);
    assert.deepEqual(JSON.parse(after.claude!).deniedMcpServers, [{ serverName: 'plugin:docs:issues' }]);
    const now = await sideNow(box);
    assert.deepEqual(await now.inUse(), ['Mine']);
    const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mine)!;
    assert.match(switchPreview(mineProfile, await live(box), now.plugins).card, /^In use · /);
  } finally { await box.cleanup(); }
});

test('Copilot shared name examples 2, 3 and 4: Quiet turns both off in one switch with byte-exact Undo; PluginOnly clears the rule; Mine restores his, clears the rule and says so', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    // Realistic Copilot CLI entry shape (`type: 'local'`, `tools: ['*']` as mcp.ts writes it) so Off -> On restores byte for byte.
    await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
    await takeInCopilotServer(box);
    const initial = await copilotFiles(box);
    const quiet = await made('Quiet', [pdfId2, sheetId2]);
    const pluginOnly = await made('PluginOnly', [pdfId2, sheetId2, issuesId2]);
    const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
    const profileById = async (id: string) => (await readProfiles(box.home)).profiles.find(each => each.id === id)!;

    // Example 2: Quiet previews two off, turns both off in one switch, is in use, and Undo puts every file back byte for byte.
    const beforeQuiet = await sideNow(box);
    assert.equal(switchPreview(await profileById(quiet), await live(box), beforeQuiet.plugins).card, 'Switching turns 2 items off');
    const toQuiet = await switchProfile(box.context, box.tools, quiet, beforeQuiet.side);
    assert.deepEqual([toQuiet.stopped, toQuiet.on, toQuiet.off, toQuiet.results], [undefined, [], ['issues', 'issues'], []]);
    const atQuiet = await copilotFiles(box);
    assert.deepEqual([JSON.parse(atQuiet.mcp!).mcpServers.issues, JSON.parse(atQuiet.settings!).disabledMcpServers], [undefined, ['issues']]);
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Quiet']);
    await undoSwitch(box.context, box.tools, toQuiet.event!, (await sideNow(box)).side);
    assert.deepEqual(await copilotFiles(box), initial, 'Undo of Quiet restores every file byte for byte');

    // Back to Quiet for examples 3 and 4.
    await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);

    // Example 3: PluginOnly clears the rule, keeps his entry out, and preview, result and History agree on 1 item on.
    const beforePlugin = await sideNow(box);
    assert.equal(switchPreview(await profileById(pluginOnly), await live(box), beforePlugin.plugins).card, 'Switching turns 1 item on');
    const toPlugin = await switchProfile(box.context, box.tools, pluginOnly, beforePlugin.side);
    assert.deepEqual([toPlugin.stopped, toPlugin.on, toPlugin.off, toPlugin.results, toPlugin.settingsChanged], [undefined, ['issues'], [], [], undefined]);
    assert.deepEqual([JSON.parse((await copilotFiles(box)).mcp!).mcpServers.issues, JSON.parse((await copilotFiles(box)).settings!).disabledMcpServers], [undefined, undefined]);
    assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '1 item turned on');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['PluginOnly']);

    // Back to Quiet for example 4.
    await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
    const quietAgain = await copilotFiles(box);

    // Example 4: Mine puts his entry back, clears the rule (plugin's on there too, said in the result), preview == result == History, in use, and Undo restores the prior rule.
    const beforeMine = await sideNow(box);
    assert.equal(switchPreview(await profileById(mine), await live(box), beforeMine.plugins).card, 'Switching turns 2 items on');
    const toMine = await switchProfile(box.context, box.tools, mine, beforeMine.side);
    assert.deepEqual([toMine.stopped, toMine.on, toMine.off, toMine.results, toMine.settingsChanged], [undefined, ['issues', 'issues'], [], [],
      ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']]);
    const atMine = await copilotFiles(box);
    assert.deepEqual([JSON.parse(atMine.mcp!).mcpServers.issues?.command, JSON.parse(atMine.settings!).disabledMcpServers], ['mine', undefined]);
    assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '2 items turned on');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
    await undoSwitch(box.context, box.tools, toMine.event!, (await sideNow(box)).side);
    assert.deepEqual(await copilotFiles(box), quietAgain, 'Undo of Mine restores the prior disabledMcpServers rule byte for byte');
  } finally { await box.cleanup(); }
});

test('Copilot shared name example 5: a non-managing profile naming his server clears a standing Copilot CLI rule and says so in preview and result; one not naming it leaves the rule intact', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await switchProfile(box.context, box.tools, await made('Quiet', [pdfId2, sheetId2]), (await sideNow(box)).side);
    await saveProfile(box.context, { name: 'Legacy', items: ['mcp:issues'], switchesPluginItems: false });
    await saveProfile(box.context, { name: 'NotesOnly', items: ['skill:notes'], switchesPluginItems: false });
    const atQuiet = await copilotFiles(box);
    const profiles = (await readProfiles(box.home)).profiles;
    const legacy = profiles.find(each => each.name === 'Legacy')!;
    const notesOnly = profiles.find(each => each.name === 'NotesOnly')!;

    // A non-managing profile that does not touch his issues keeps the rule untouched and shows no exception.
    const beforeNotes = await sideNow(box);
    assert.equal(switchPreview(notesOnly, await live(box), beforeNotes.plugins).card, 'Switching turns 1 item on. Plugin items stay as they are.');
    const toNotes = await switchProfile(box.context, box.tools, notesOnly.id, beforeNotes.side);
    assert.deepEqual([toNotes.stopped, toNotes.settingsChanged, await copilotFiles(box)], [undefined, undefined, atQuiet]);

    // Legacy (non-managing, names mcp:issues): preview carries the exception, switch clears the rule, Claude & Codex untouched, in use, Undo restores.
    const beforeLegacy = await sideNow(box);
    assert.equal(switchPreview(legacy, beforeLegacy.live, beforeLegacy.plugins).card,
      'Switching turns 2 items on and 1 off. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).');
    const toLegacy = await switchProfile(box.context, box.tools, legacy.id, beforeLegacy.side);
    assert.deepEqual([toLegacy.stopped, toLegacy.on, toLegacy.off, toLegacy.results, toLegacy.settingsChanged], [undefined, ['issues', 'issues'], ['notes'], [],
      ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']]);
    const atLegacy = await copilotFiles(box);
    assert.deepEqual([JSON.parse(atLegacy.mcp!).mcpServers.issues?.command, JSON.parse(atLegacy.settings!).disabledMcpServers, atLegacy.claude, atLegacy.codex],
      ['mine', undefined, atQuiet.claude, atQuiet.codex], 'only Copilot CLI’s rule cleared; Claude Code and Codex plugin copies untouched');
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Legacy']);

    // When his issues is already On and only the Copilot CLI rule stands: not in use, preview says 1 item on with the exception, switch clears it.
    await writeFile(join(box.home, '.copilot/settings.json'), atQuiet.settings!);
    const standing = await sideNow(box);
    assert.deepEqual(await standing.inUse(), [], 'rule standing blocks In use even though his item is On');
    assert.equal(switchPreview(legacy, standing.live, standing.plugins).card,
      'Switching turns 1 item on. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).');
    const cleared = await switchProfile(box.context, box.tools, legacy.id, standing.side);
    assert.deepEqual([cleared.on, cleared.off, cleared.settingsChanged], [['issues'], [],
      ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']]);
    assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined);
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Legacy']);
    // pluginStayNote handles zero, one, and two shared names cleanly.
    const two = [
      { id: 'plugin:mcp:docs@team/issues', kind: 'mcp' as const, name: 'issues', plugin: 'docs', marketName: 'team', copies: [] },
      { id: 'plugin:mcp:docs@team/tracker', kind: 'mcp' as const, name: 'tracker', plugin: 'docs', marketName: 'team', copies: [] },
    ];
    assert.equal(pluginStayNote([], two), PLUGIN_ITEMS_STAY);
    assert.equal(pluginStayNote([{ id: two[0]!.id, on: ['copilot-cli'], off: [], held: [] }], two),
      'Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).');
    assert.equal(pluginStayNote(two.map(item => ({ id: item.id, on: ['copilot-cli'], off: [], held: [] })), two),
      'Plugin items stay as they are, except the plugins’ “issues” and “tracker” turn on in Copilot CLI (same name as yours).');
  } finally { await box.cleanup(); }
});

test('Copilot shared name example 6: names differing only in case (Issues vs issues) are two switches with no shared rule, whether On or Off', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { Issues: { command: 'mine' } } }, null, 2)}\n`);
    await takeInCopilotServer(box);
    const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
    const quiet = await made('Quiet', [pdfId2, sheetId2]);
    // Both on: Mine leaves out plugin's `issues` and keeps his `Issues` -> writes disabledMcpServers: ['issues'] in one switch.
    const toMine = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
    assert.deepEqual([toMine.results, toMine.settingsChanged], [[], undefined]);
    assert.deepEqual([JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.Issues?.command, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers], ['mine', ['issues']]);
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
    // Quiet turns his `Issues` off too; switching back to Mine restores `Issues` without clearing `disabledMcpServers: ['issues']`.
    await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
    const backToMine = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
    assert.deepEqual([backToMine.on, backToMine.off, backToMine.settingsChanged], [['Issues'], [], undefined]);
    assert.deepEqual([JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.Issues?.command, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers], ['mine', ['issues']]);
    assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
  } finally { await box.cleanup(); }
});

test('Copilot shared name example 7: when .copilot/settings.json cannot be written, the result says so, History holds only what was confirmed, and the profile is not in use', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    await switchProfile(box.context, box.tools, await made('Quiet', [pdfId2, sheetId2]), (await sideNow(box)).side);
    const pluginOnly = await made('PluginOnly', [pdfId2, sheetId2, issuesId2]);
    const side = (await sideNow(box)).side;
    const copilotDir = join(box.home, '.copilot');
    const switched = await withLock(copilotDir, 'dir-readonly', () => switchProfile(box.context, box.tools, pluginOnly, side));
    assert.deepEqual([switched.on, switched.left, switched.results.map(result => [result.harness, result.outcome])], [['issues'], ['issues'], [['copilot-cli', 'failed']]]);
    assert.deepEqual((await history(box)).at(-1)!.profile?.plugins?.map(copy => copy.tool), ['claude-cli', 'codex-cli'], 'History keeps only confirmed tools');
    assert.deepEqual(await (await sideNow(box)).inUse(), [], 'rule still stands, so not in use');
  } finally { await box.cleanup(); }
});

test('Copilot shared name sequences: (a) box-written rule flips on in Copilot CLI and off in Claude Code and Codex; (b) found entry then plugin profile; (c) same-content server held back by viaPlugin; (d) two plugins sharing a name', async () => {
  // Sequence (a): Copilot CLI off-switch written by the Plugins/Library box while Claude Code & Codex still have issues on, then Mine.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await takeInCopilotServer(box);
      const settingsPath = join(box.home, '.copilot/settings.json');
      await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
      const before = await copilotFiles(box);
      const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
      const planNow = await sideNow(box);
      const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mine)!;
      // The plugin's issues turns off in Claude Code and Codex and on in Copilot CLI, where it then runs: one item, counted once among
      // those turned on, the card saying both ways, as the result does after (History's line counts each way, as before).
      assert.equal(switchPreview(mineProfile, planNow.live, planNow.plugins).card, 'Switching turns 1 item on; issues turns on in Copilot CLI and off in Claude Code and Codex');
      const switched = await switchProfile(box.context, box.tools, mine, planNow.side);
      assert.equal(switchDid(switched.profile!, (await sideNow(box)).view), '1 item turned on; issues turned on in Copilot CLI and off in Claude Code and Codex');
      assert.deepEqual([switched.on, switched.off, switched.results, switched.settingsChanged], [['issues'], ['issues'], [],
        ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']]);
      assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '1 item turned on and 1 turned off');
      assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined);
      assert.deepEqual(JSON.parse((await text(box, '.claude/settings.json'))!).deniedMcpServers, [{ serverName: 'plugin:docs:issues' }]);
      assert.match((await text(box, '.codex/config.toml'))!, /\[plugins\."docs@team"\.mcp_servers\.issues\]\nenabled = false/);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
      // Undo puts Claude Code & Codex back on, and leaves Copilot CLI's off-switch off because his own issues is On there now.
      const undone = await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.switched?.on, undone.switched?.off, undone.switched?.settingsChanged],
        [['issues'], [], ['Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.']]);
      const afterUndo = await copilotFiles(box);
      assert.deepEqual([afterUndo.codex, afterUndo.claude, afterUndo.mcp, JSON.parse(afterUndo.settings!).disabledMcpServers],
        [before.codex, before.claude, before.mcp, undefined]);
    } finally { await box.cleanup(); }
  }

  // Sequence (b): found-only personal entry in Copilot CLI (not in Central Knot) — Quiet writes no rule and is in use; then Work (with plugin's) is in use.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      const copilotBefore = await text(box, '.copilot/settings.json');
      const quiet = await made('Quiet', [pdfId2, sheetId2]);
      const work = await made('Work', [pdfId2, sheetId2, issuesId2]);
      const toQuiet = await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
      assert.deepEqual([toQuiet.off, toQuiet.results, await text(box, '.copilot/settings.json')], [['issues'], [], copilotBefore]);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Quiet']);
      const toWork = await switchProfile(box.context, box.tools, work, (await sideNow(box)).side);
      assert.deepEqual([toWork.on, toWork.results, await text(box, '.copilot/settings.json')], [['issues'], [], copilotBefore]);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Work']);
    } finally { await box.cleanup(); }
  }

  // Sequence (c): his own issues has the same content as the plugin's (servers.ts viaPlugin holds his entry back in Copilot CLI).
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`);
      await putFile(join(box.home, '.pi/agent/mcp.json'), `${JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['issues'] } } }, null, 2)}\n`);
      await applyServers(box.context, box.tools, [{ key: 'issues', on: true, except: [] }]);
      assert.equal(JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues, undefined, 'held back in Copilot CLI because same content as plugin’s');
      const quiet = await made('Quiet', [pdfId2, sheetId2]);
      const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2]);
      await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
      assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, ['issues']);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Quiet']);
      const toMine = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
      assert.deepEqual([toMine.results, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues],
        [[], undefined, undefined]);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
    } finally { await box.cleanup(); }
  }

  // Sequence (d): two plugins sharing exact name `issues` in Copilot CLI — one rule, absent when profile wants either, present when it wants neither.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`);
      const trackerCache = join(box.home, '.copilot/installed-plugins/team/tracker');
      await putFile(join(trackerCache, '.mcp.json'), JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['tracker-issues'] } } }));
      await putFile(join(trackerCache, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'tracker', version: '1.0.0' }));
      const cfg = JSON.parse((await text(box, '.copilot/config.json'))!);
      cfg.installedPlugins.push({ name: 'tracker', marketplace: 'team', version: '1.0.0', cache_path: trackerCache, enabled: true });
      await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify(cfg));
      const trackerIssues = 'plugin:mcp:tracker@team/issues';
      const docsOnly = await made('DocsOnly', [pdfId2, sheetId2, issuesId2]);
      const neither = await made('Neither', [pdfId2, sheetId2]);
      // DocsOnly wants docs' issues and not tracker's: rule stays absent, in use!
      assert.deepEqual(await (await sideNow(box)).inUse(), ['DocsOnly']);
      // Neither wants neither: preview says 2 off, one switch writes disabledMcpServers: ['issues'], result & History count 2 off, Undo restores both.
      const beforeNeither = await sideNow(box);
      const neitherProfile = (await readProfiles(box.home)).profiles.find(each => each.id === neither)!;
      assert.equal(switchPreview(neitherProfile, await live(box), beforeNeither.plugins).card, 'Switching turns 2 items off');
      const toNeither = await switchProfile(box.context, box.tools, neither, beforeNeither.side);
      assert.deepEqual([toNeither.off.length, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers], [2, ['issues']]);
      assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '2 items turned off');
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Neither']);
      // Switching to DocsOnly clears the shared rule and counts 2 on (matching preview).
      const beforeDocs = await sideNow(box);
      const docsProfile = (await readProfiles(box.home)).profiles.find(each => each.id === docsOnly)!;
      assert.equal(switchPreview(docsProfile, await live(box), beforeDocs.plugins).card, 'Switching turns 2 items on');
      const toDocs = await switchProfile(box.context, box.tools, docsOnly, beforeDocs.side);
      assert.deepEqual([toDocs.on.length, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, toDocs.settingsChanged], [2, undefined, undefined]);
      assert.deepEqual(await (await sideNow(box)).inUse(), ['DocsOnly']);
    } finally { await box.cleanup(); }
  }
});

test('Copilot shared name fix 1: a disabledMcpServers rule outliving the plugin (whole-off, uninstalled, or server removed) is cleared for his server, confirmed, counted, said and undone', async t => {
  // 1a. Whole plugin turned off in Copilot CLI after Quiet wrote disabledMcpServers: ['issues']; both non-managing OldMine and managing Mine clear it and Undo puts it back.
  for (const mode of ['whole-off', 'uninstalled', 'removed'] as const) {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
      await takeInCopilotServer(box);
      const quiet = await made('Quiet', [pdfId2, sheetId2]);
      const mine = await made('Mine', ['mcp:issues']);
      await saveProfile(box.context, { name: 'OldMine', items: ['mcp:issues'], switchesPluginItems: false });
      const oldMine = (await readProfiles(box.home)).profiles.find(each => each.name === 'OldMine')!;
      await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
      assert.deepEqual(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, ['issues']);
      const cfgPath = join(box.home, '.copilot/config.json'), cfg = JSON.parse((await text(box, '.copilot/config.json'))!);
      if (mode === 'whole-off') { cfg.installedPlugins[0].enabled = false; await writeFile(cfgPath, JSON.stringify(cfg)); }
      else if (mode === 'uninstalled') { cfg.installedPlugins = []; await writeFile(cfgPath, JSON.stringify(cfg)); }
      else { await writeFile(join(cfg.installedPlugins[0].cache_path, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'npx', args: ['other'] } } })); }
      const beforeOld = await sideNow(box);
      assert.equal(switchPreview(oldMine, beforeOld.live, beforeOld.plugins).card, 'Switching turns 1 item on. Plugin items stay as they are.');
      const toOld = await switchProfile(box.context, box.tools, oldMine.id, beforeOld.side);
      assert.deepEqual([toOld.on, toOld.off, toOld.left, toOld.results, toOld.settingsChanged],
        [['issues'], [], [], [], ['Copilot CLI’s off-switch for “issues” was cleared, so yours is on there.']], mode);
      assert.deepEqual([JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues?.command, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        ['mine', undefined], mode);
      assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '1 item turned on');
      assert.ok((await (await sideNow(box)).inUse()).includes('OldMine'), mode);
      const undone = await undoSwitch(box.context, box.tools, toOld.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.results, JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        [[], undefined, ['issues']], `${mode} undo restores rule`);
      // Managing profile Mine clears it too.
      const beforeMine = await sideNow(box);
      const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mine)!;
      const toMine = await switchProfile(box.context, box.tools, mineProfile.id, beforeMine.side);
      assert.deepEqual([toMine.on, toMine.results, toMine.settingsChanged, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        [['issues'], [], ['Copilot CLI’s off-switch for “issues” was cleared, so yours is on there.'], mode === 'removed' ? ['other'] : undefined], `${mode} managing`);
      assert.ok((await (await sideNow(box)).inUse()).includes('Mine'), `${mode} managing inUse`);
      // Undo of Mine after a found entry of his own appeared since: turns pdf/spreadsheet back on in Codex/Pi, leaves Copilot CLI's rule off and says so.
      await applyServers(box.context, box.tools, [{ key: 'issues', on: false, except: box.tools.filter(t => t !== 'copilot-cli'), seenOn: true }]);
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'hand', tools: ['*'] } } }, null, 2)}\n`);
      const blockedUndo = await undoSwitch(box.context, box.tools, toMine.event!, (await sideNow(box)).side);
      assert.deepEqual(blockedUndo.switched?.settingsChanged, ['Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.']);
      assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined);
    } finally { await box.cleanup(); }
  }
  // 1b. Already On in mcp-config.json with orphan disabledMcpServers: not in use, preview says 1 on, switch clears it and is in use; unwritable settings.json fails honestly.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await takeInCopilotServer(box);
      const cfgPath = join(box.home, '.copilot/config.json');
      await writeFile(cfgPath, JSON.stringify({ installedPlugins: [] }));
      const settingsPath = join(box.home, '.copilot/settings.json');
      await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
      const mine = await made('Mine', ['mcp:issues', pdfId2, sheetId2, issuesId2]);
      const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mine)!;
      const before = await sideNow(box);
      assert.deepEqual(await before.inUse(), [], 'orphan rule blocks In use');
      assert.equal(switchPreview(mineProfile, before.live, before.plugins).card, 'Switching turns 1 item on');
      // Unwritable .copilot: fails cleanly, not in use, no false settingsChanged.
      await t.test('unwritable .copilot fails cleanly without false settingsChanged', async () => {
        const failed = await withLock(join(box.home, '.copilot'), 'dir-readonly', () => switchProfile(box.context, box.tools, mine, before.side));
        assert.deepEqual([failed.left, failed.results.map(r => [r.harness, r.outcome]), failed.settingsChanged], [['issues'], [['copilot-cli', 'failed']], undefined]);
        assert.deepEqual(await (await sideNow(box)).inUse(), [], 'failed clear leaves not in use');
      });
      // Writable again: clears rule, counts 1 on, in use.
      const ok = await switchProfile(box.context, box.tools, mine, (await sideNow(box)).side);
      assert.deepEqual([ok.on, ok.left, ok.results, ok.settingsChanged, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        [['issues'], [], [], ['Copilot CLI’s off-switch for “issues” was cleared, so yours is on there.'], undefined]);
      assert.equal(turnsWords(entryTurns((await history(box)).at(-1)!.profile!), 'did'), '1 item turned on');
      assert.deepEqual(await (await sideNow(box)).inUse(), ['Mine']);
      // Undo when his server is still On (nothing else to undo): stops with the exact Item 2 message and leaves settings.json intact.
      const blockedStop = await undoSwitch(box.context, box.tools, ok.event!, (await sideNow(box)).side);
      assert.equal(blockedStop.stopped, 'Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.');
      assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined);
    } finally { await box.cleanup(); }
  }
});

test('Copilot shared name fix 2: Undo does not put disabledMcpServers back when a server of his (found or his own On) came since, and says so once', async () => {
  // 2a. Neither -> Plugin (two plugins sharing `issues` in Copilot CLI), then hand-add personal `issues` in mcp-config.json -> Undo turns Claude & Codex off, leaves settings.json alone, says so once.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`);
      const trackerCache = join(box.home, '.copilot/installed-plugins/team/tracker');
      await putFile(join(trackerCache, '.mcp.json'), JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['tracker-issues'] } } }));
      await putFile(join(trackerCache, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'tracker', version: '1.0.0' }));
      const cfg = JSON.parse((await text(box, '.copilot/config.json'))!);
      cfg.installedPlugins.push({ name: 'tracker', marketplace: 'team', version: '1.0.0', cache_path: trackerCache, enabled: true });
      await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify(cfg));
      const neither = await made('Neither', [pdfId2, sheetId2]);
      const pluginOnly = await made('Plugin', [pdfId2, sheetId2, issuesId2]);
      await switchProfile(box.context, box.tools, neither, (await sideNow(box)).side);
      const toPlugin = await switchProfile(box.context, box.tools, pluginOnly, (await sideNow(box)).side);
      assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined);
      // Hand-add personal `issues` in Copilot CLI.
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
      const undone = await undoSwitch(box.context, box.tools, toPlugin.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.stopped, undone.results, undone.switched?.off, undone.switched?.settingsChanged],
        [undefined, [], ['issues'], ['Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.']]);
      assert.equal(JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undefined, 'new personal server not disabled');
      assert.deepEqual(JSON.parse((await text(box, '.claude/settings.json'))!).deniedMcpServers, [{ serverName: 'plugin:docs:issues' }]);
      assert.match((await text(box, '.codex/config.toml'))!, /\[plugins\."docs@team"\.mcp_servers\.issues\]\nenabled = false/);
    } finally { await box.cleanup(); }
  }
  // 2b. Neither -> Plugin, then user turns his own library `mcp:issues` On -> Undo leaves disabledMcpServers off and says so.
  {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await takeInCopilotServer(box);
      const neither = await made('Neither', [pdfId2, sheetId2]);
      const pluginOnly = await made('Plugin', [pdfId2, sheetId2, issuesId2]);
      await switchProfile(box.context, box.tools, neither, (await sideNow(box)).side);
      const toPlugin = await switchProfile(box.context, box.tools, pluginOnly, (await sideNow(box)).side);
      await applyServers(box.context, box.tools, [{ key: 'issues', on: true, except: box.tools.filter(t => t !== 'copilot-cli') }]);
      const undone = await undoSwitch(box.context, box.tools, toPlugin.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.stopped, undone.switched?.off, undone.switched?.settingsChanged, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        [undefined, ['issues'], ['Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.'], undefined]);
    } finally { await box.cleanup(); }
  }
});

test('Copilot shared name fix 3: exact words say the plugin’s server runs instead of yours in preview and result', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    await switchProfile(box.context, box.tools, await made('Quiet', [pdfId2, sheetId2]), (await sideNow(box)).side);
    await saveProfile(box.context, { name: 'Legacy', items: ['mcp:issues'], switchesPluginItems: false });
    const legacy = (await readProfiles(box.home)).profiles.find(each => each.name === 'Legacy')!;
    const before = await sideNow(box);
    assert.equal(switchPreview(legacy, before.live, before.plugins).card,
      'Switching turns 2 items on. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).');
    const switched = await switchProfile(box.context, box.tools, legacy.id, before.side);
    assert.deepEqual(switched.settingsChanged, ['Copilot CLI’s off-switch for “issues” was cleared; there the plugin’s “issues” runs, not yours (same name).']);
  } finally { await box.cleanup(); }
});

test('pluginLiveState names live copies across switchable and unswitchable tools, and copilotKeptOnBy prefers another named plugin over own', async () => {
  const issues = { kind: 'mcp' as const, name: 'issues', description: '' }, issuesId = 'plugin:mcp:document-tools@team-tools/issues';
  const mine = { ...row('issues'), copies: { 'copilot-cli': { folder: 'issues' } } } as unknown as LibraryFacts;
  const home = docsHome([docsIn('copilot-cli', { items: [issues] }), docsIn('codex-cli', { items: [issues], serversOff: ['issues'] }), docsIn('claude-cli', { items: [issues], serversOff: ['issues'] })], [], [['mcp', 'issues', true]], [mine]);
  const item = pluginLive(home).find(each => each.id === issuesId)!;
  assert.equal(pluginLiveState(item), 'on in Copilot CLI');
  const allOff = docsHome([docsIn('copilot-cli', { items: [issues], serversOff: ['issues'] }), docsIn('codex-cli', { items: [issues], serversOff: ['issues'] })], [], [], []);
  const offItem = pluginLive(allOff).find(each => each.id === issuesId)!;
  assert.equal(pluginLiveState(offItem), 'off');
  // Unswitchable copy on (Copilot CLI plugin agent `stays`) while switchable Claude Code copy is off: hover never says `off`.
  const reviewer = { kind: 'agent' as const, name: 'reviewer', description: '' };
  const staysHome = docsHome([docsIn('claude-cli', { items: [reviewer], agentsOff: ['reviewer'] }), docsIn('copilot-cli', { items: [reviewer] })], [], [], []);
  const staysItem = pluginLive(staysHome).find(each => each.id === 'plugin:agent:document-tools@team-tools/reviewer')!;
  assert.equal(pluginLiveState(staysItem), 'on in Copilot CLI');
  // Two plugins + his own server: when one plugin AND his own server are both named, the other plugin is kept on by the named plugin (not `own`), so clearedForHis stays silent.
  const tracker: InstalledPlugin = { tool: 'copilot-cli', plugin: 'tracker', marketName: 'team-tools', listed: true, items: [issues] };
  const bothHome = docsHome([docsIn('copilot-cli', { items: [issues] }), tracker], [], [['mcp', 'issues', true]], [mine]);
  const trackerItem = pluginLive(bothHome).find(each => each.id === 'plugin:mcp:tracker@team-tools/issues')!;
  assert.deepEqual(copilotKeptOnBy(profile('BothAndHis', ['mcp:issues', issuesId]), trackerItem, trackerItem.copies[0]!), { by: 'plugin', plugin: 'document-tools' });
});

test('Copilot shared name short 1: the menus’ live items (homeItems, as main.ts refreshMenus reads them) carry uncovered copilotOff, so the menus agree with the page', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [] }));
    const settingsPath = join(box.home, '.copilot/settings.json');
    await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
    const mineId = await made('Mine', ['mcp:issues', pdfId2, sheetId2, issuesId2]);
    const mineProfile = (await readProfiles(box.home)).profiles.find(each => each.id === mineId)!;
    const { plugins, live: menuItems } = await sideNow(box);
    assert.equal(menuItems.find(item => item.id === 'mcp:issues')?.copilotOff, 'issues');
    assert.deepEqual(inUse([mineProfile], menuItems, plugins), [], 'menu must not say In use while off-switch stands');
    assert.equal(switchPreview(mineProfile, menuItems, plugins).card, 'Switching turns 1 item on');
  } finally { await box.cleanup(); }
});

test('Copilot shared name short 2: Undo clears an orphan disabledMcpServers rule when plugin was uninstalled or turned off whole since the switch', async () => {
  for (const mode of ['uninstalled', 'whole-off'] as const) {
    const { box, made } = await pluginHome({ copilot: true });
    try {
      await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
      await takeInCopilotServer(box);
      const quiet = await made('Quiet', [pdfId2, sheetId2]);
      const toQuiet = await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
      assert.deepEqual([JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers],
        [undefined, ['issues']], mode);
      const cfgPath = join(box.home, '.copilot/config.json'), cfg = JSON.parse((await text(box, '.copilot/config.json'))!);
      if (mode === 'uninstalled') cfg.installedPlugins = []; else cfg.installedPlugins[0].enabled = false;
      await writeFile(cfgPath, JSON.stringify(cfg));
      const undone = await undoSwitch(box.context, box.tools, toQuiet.event!, (await sideNow(box)).side);
      assert.deepEqual([undone.stopped, undone.results, JSON.parse((await text(box, '.copilot/mcp-config.json'))!).mcpServers.issues?.command,
        JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers, undone.switched?.settingsChanged],
        [undefined, [], 'mine', undefined, ['Copilot CLI’s off-switch for “issues” was cleared, so yours is on there.']], mode);
      assert.ok(undone.switched?.on.includes('issues'), mode);
      const undoEntry = (await history(box)).find(entry => entry.profile?.undoOf === toQuiet.event);
      assert.deepEqual(undoEntry?.settingsChanged, ['Copilot CLI’s off-switch for “issues” was cleared, so yours is on there.'], mode);
    } finally { await box.cleanup(); }
  }
});

test('Copilot shared name short 3: History undoTurns uses the same found-entry guard as undoSwitch and offers no Undo that can only refuse', async () => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
    await takeInCopilotServer(box);
    const quiet = await made('Quiet', [pdfId2, sheetId2]);
    await switchProfile(box.context, box.tools, quiet, (await sideNow(box)).side);
    await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [] }));
    await saveProfile(box.context, { name: 'OldMine', items: ['mcp:issues'], switchesPluginItems: false });
    const oldMine = (await readProfiles(box.home)).profiles.find(each => each.name === 'OldMine')!;
    const switched = await switchProfile(box.context, box.tools, oldMine.id, (await sideNow(box)).side);
    const event = (await history(box)).find(entry => entry.id === switched.event)!;
    // Turn mcp:issues Off in the library (so undoPlan is empty) and hand-add personal `issues` in Copilot CLI.
    await applyServers(box.context, box.tools, [{ key: 'issues', on: false, except: box.tools.filter(t => t !== 'copilot-cli'), seenOn: true }]);
    await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'hand', tools: ['*'] } } }, null, 2)}\n`);
    const now = await sideNow(box);
    const mcp = await serversView(box.context, box.tools);
    const planned = undoTurns(event, now.live, now.plugins, mcp);
    assert.deepEqual(planned, { on: [], off: [], retooled: [] }, 'History must not offer an Undo that can only leave the off-switch off');
    const refused = await undoSwitch(box.context, box.tools, event.id, now.side);
    assert.equal(refused.stopped, 'Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.');
  } finally { await box.cleanup(); }
});

test('Copilot shared name short 4: one withCopilotOff & copilotServerName helper; runCopilotRules writes existing empty settings.json and refuses unreadable JSON in plain words', async () => {
  // Single spelling helper and single covered/uncovered attach helper.
  assert.equal(copilotServerName({ copies: { 'copilot-cli': { folder: 'Hand' } as never }, plugin: { 'copilot-cli': { plugin: 'p', marketplace: 'm', name: 'plug' } }, copilotName: 'kept' }, 'fallback'), 'Hand');
  assert.equal(copilotServerName({ copies: {}, plugin: { 'copilot-cli': { plugin: 'p', marketplace: 'm', name: 'plug' } }, copilotName: 'kept' }, 'fallback'), 'plug');
  assert.equal(copilotServerName({ copies: {}, copilotName: 'kept' }, 'fallback'), 'kept');
  assert.equal(copilotServerName(undefined, 'fallback'), 'fallback');
  const blocked = { ...row('issues'), copilotOff: 'issues' }, ownItem = [{ id: 'mcp:issues', kind: 'mcp' as const, key: 'issues', name: 'issues', on: true, except: [] }];
  const switchablePlugin = pluginLive(docsHome([docsIn('copilot-cli', { items: [{ kind: 'mcp', name: 'issues', description: '' }] })]));
  const offPlugin = pluginLive(docsHome([docsIn('copilot-cli', { off: true, items: [{ kind: 'mcp', name: 'issues', description: '' }] })]));
  assert.equal(withCopilotOff(ownItem, [blocked], switchablePlugin)[0]!.copilotOff, undefined, 'covered by switchable Copilot CLI plugin');
  assert.equal(withCopilotOff(ownItem, [blocked], offPlugin)[0]!.copilotOff, 'issues', 'uncovered when plugin is off whole');
  // Empty existing settings.json + malformed JSON refusal through runCopilotRules on Undo of an orphan clear.
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await writeFile(join(box.home, '.copilot/mcp-config.json'), `${JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'mine', tools: ['*'] } } }, null, 2)}\n`);
    await takeInCopilotServer(box);
    await switchProfile(box.context, box.tools, await made('Quiet', [pdfId2, sheetId2]), (await sideNow(box)).side);
    await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [] }));
    await saveProfile(box.context, { name: 'OldMine', items: ['mcp:issues'], switchesPluginItems: false });
    const oldMine = (await readProfiles(box.home)).profiles.find(each => each.name === 'OldMine')!;
    const switched = await switchProfile(box.context, box.tools, oldMine.id, (await sideNow(box)).side);
    // Replace settings.json with an existing empty (0-byte) file: Undo must still write disabledMcpServers: ['issues'].
    await writeFile(join(box.home, '.copilot/settings.json'), '');
    const undone = await undoSwitch(box.context, box.tools, switched.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.results, JSON.parse((await text(box, '.copilot/settings.json'))!).disabledMcpServers], [[], ['issues']], 'empty existing settings.json written cleanly');
    // Malformed settings.json: refusal uses plain words, not raw SyntaxError.
    const switched2 = await switchProfile(box.context, box.tools, oldMine.id, (await sideNow(box)).side);
    await writeFile(join(box.home, '.copilot/settings.json'), '{');
    const bad = await undoSwitch(box.context, box.tools, switched2.event!, (await sideNow(box)).side);
    assert.deepEqual(bad.results.map(r => [r.harness, r.outcome, r.message]),
      [['copilot-cli', 'failed', 'issues: Copilot CLI’s settings.json couldn’t be read, so it was left as it is.']]);
  } finally { await box.cleanup(); }
});

test('A profile switch returns the settled History profile payload, and undoOffered agrees on the result and History entry', async t => {
  const { box, made } = await pluginHome({ copilot: true });
  try {
    await takeInCopilotServer(box);
    await writeFile(join(box.home, '.copilot/config.json'), JSON.stringify({ installedPlugins: [] }));
    const settingsPath = join(box.home, '.copilot/settings.json');
    await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
    const mineId = await made('Mine', ['mcp:issues', pdfId2, sheetId2, issuesId2]);
    const homeNow = async (): Promise<HomeView> => ({
      pluginItems: await readPluginItems({ home: box.home, dataDir: box.home, binaries: {}, overrides: {} }, box.tools),
      profiles: await readProfiles(box.home),
      skills: await skillsView(box.context, box.tools),
      mcp: await serversView(box.context, box.tools),
      agents: await agentsView(box.context, box.tools),
    } as unknown as HomeView);
    // Worked example 1: orphan clear alone -> settled profile payload matches History entry and undoOffered is false for both.
    const cleared = await switchProfile(box.context, box.tools, mineId, (await sideNow(box)).side);
    const entry = (await history(box)).find(each => each.id === cleared.event)!;
    assert.deepEqual(cleared.profile, entry.profile, 'switch result carries the settled profile entry for the header');
    const afterCleared = await homeNow();
    assert.equal(undoOffered(cleared, afterCleared), false);
    assert.equal(undoOffered(entry, afterCleared), false);
    assert.deepEqual(undoInHome(cleared, afterCleared), { on: [], off: [], retooled: [] });
    // Failed orphan Copilot CLI clear: settleEntry drops copilotCleared from History and returns that exact payload (no drift).
    await t.test('failed orphan Copilot CLI clear drops copilotCleared from History and result', async () => {
      await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
      await withLock(join(box.home, '.copilot'), 'dir-readonly', async () => {
        const failedClear = await switchProfile(box.context, box.tools, mineId, (await sideNow(box)).side);
        const failedEntry = (await history(box)).find(each => each.id === failedClear.event)!;
        assert.equal(failedEntry.profile?.copilotCleared, undefined);
        assert.deepEqual(failedClear.profile, failedEntry.profile);
        assert.equal(undoOffered(failedClear, await homeNow()), false);
      });
    });
    // Worked example 2: two items turned on + orphan clear -> undoOffered is true (2 items), and undoSwitch turns them back while leaving the off-switch off.
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Notes.', 'notes') }, [], 'notes');
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Standup.', 'standup') }, [], 'standup');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }, { key: 'standup', on: true, except: [] }]);
    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], seenOn: true }, { key: 'standup', on: false, except: [], seenOn: true }]);
    await writeFile(settingsPath, `${JSON.stringify({ ...JSON.parse((await text(box, '.copilot/settings.json'))!), disabledMcpServers: ['issues'] }, null, 2)}\n`);
    const withTwoId = await made('WithTwo', ['skill:notes', 'skill:standup', 'mcp:issues']);
    const withTwo = await switchProfile(box.context, box.tools, withTwoId, (await sideNow(box)).side);
    const twoEntry = (await history(box)).find(each => each.id === withTwo.event)!;
    assert.deepEqual(withTwo.profile, twoEntry.profile);
    const afterTwo = await homeNow();
    assert.equal(undoOffered(withTwo, afterTwo), true);
    assert.equal(undoOffered(twoEntry, afterTwo), true);
    assert.equal(undoInHome(withTwo, afterTwo).off.length, 2);
    const undone = await undoSwitch(box.context, box.tools, withTwo.event!, (await sideNow(box)).side);
    assert.deepEqual([undone.stopped, undone.switched?.off.sort(), undone.switched?.settingsChanged],
      [undefined, ['notes', 'standup'], ['Copilot CLI’s off-switch for “issues” was left off: a server of yours has that name there now.']]);
    // When settleEntry finds no History entry (e.g. removed mid-switch), switchProfile returns what settleEntry returned (undefined) instead of rebuilding a separate payload.
    const { side } = await sideNow(box);
    const pruneMidSwitch: PluginSide = {
      live: () => side.live(),
      run: async ops => { await rm(join(box.home, '.central-knot/history.json'), { force: true }); return ops.map(op => ({ ...op, report: { tool: op.tool, outcome: 'failed' as const, changed: false, message: 'failed', runs: [] } })); },
    };
    const emptyId = await made('EmptyAfterPrune', []);
    const pruned = await switchProfile(box.context, box.tools, emptyId, pruneMidSwitch);
    assert.equal(pruned.profile, undefined);
    assert.equal(pruned.profile, (await history(box)).find(each => each.id === pruned.event)?.profile);
  } finally { await box.cleanup(); }
});

test('A library item’s row tooltip words (itemRowState): an off-switch standing in Copilot CLI is never called on', () => {
  assert.equal(itemRowState({ on: true }), 'on');
  assert.equal(itemRowState({ on: false }), 'off');
  assert.equal(itemRowState({ on: false, copilotOff: 'github' }), 'off');
  assert.equal(itemRowState({ on: true, copilotOff: 'github' }), 'off in Copilot CLI');
});

test('copilotSharesYours: true only when his own On server or a found server in Copilot CLI shares the exact bare name', () => {
  const copilotInstall: InstalledPlugin = { tool: 'copilot-cli', plugin: 'docs', marketName: 'team', version: '1.0.0', listed: true, source: '/m', items: [{ kind: 'mcp', name: 'issues', description: '' }] };
  const otherInstall: InstalledPlugin = { tool: 'copilot-cli', plugin: 'other', marketName: 'team', version: '1.0.0', listed: true, source: '/m', items: [{ kind: 'mcp', name: 'issues', description: '' }] };
  const at = { kind: 'mcp' as const, name: 'issues', tool: 'copilot-cli' as const, install: copilotInstall };
  const fact = (key: string, folder?: string): LibraryFacts => ({ key, name: key, description: '', on: false, except: [], cannot: {}, edited: [], copies: folder ? { 'copilot-cli': { hash: 'h', directory: '', rootLabel: '', lines: 1, modified: '', summary: '', writable: true, folder } } : {} });
  const home = (library: Record<string, ReturnType<typeof newItem>>, items: LibraryFacts[], pluginItems: InstalledPlugin[] = [copilotInstall]): PluginHome =>
    ({ pluginItems, profiles: { profiles: [], plugins: [] }, skills: { items: [], library: {} }, agents: { items: [], library: {} }, mcp: { items, library } } as unknown as PluginHome);
  // No server of his: false (even if another plugin shares the name, or for a skill/non-Copilot copy).
  assert.equal(copilotSharesYours(home({}, [], [copilotInstall, otherInstall]), at), false);
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: true } }, [fact('issues', 'issues')]), { ...at, tool: 'codex-cli' }), false);
  // His own Library server On in Copilot CLI: true.
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: true } }, [fact('issues', 'issues')]), at), true);
  // His own Library server Off with no unmanaged copy: false; with an unmanaged copy in Copilot CLI: true.
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: false } }, [fact('issues')]), at), false);
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: false } }, [fact('issues', 'issues')]), at), true);
  // Kept out of Copilot CLI with no copy: false; with an unmanaged copy in Copilot CLI: true.
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: true, except: ['copilot-cli'] } }, [fact('issues')]), at), false);
  assert.equal(copilotSharesYours(home({ issues: { ...newItem('issues', 'issues'), on: true, except: ['copilot-cli'] } }, [fact('issues', 'issues')]), at), true);
  // Found-only server of his in Copilot CLI: true; different case: false (Copilot CLI matches exact bare name).
  assert.equal(copilotSharesYours(home({}, [fact('issues', 'issues')]), at), true);
  assert.equal(copilotSharesYours(home({}, [fact('issues', 'Issues')]), at), false);
});

test('switchPreview gives the groups’ counts as the header line and the menu summary, the native card, and a tip only for what the links don’t say; listed row counts match across all three edge cases', () => {
  const words = (text: string) => text.trim().split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  // Apply's forecast is its own test's (Apply’s forecast names what it changes…).
  const checkBoth = ({ forecast: _, ...got }: { line: string; menu: string; card: string; tip?: string; forecast?: string }, line: string, card: string, hasTip: boolean | string, menu = line) => {
    assert.deepEqual(got, hasTip ? { line, menu, card, tip: typeof hasTip === 'string' ? hasTip : card } : { line, menu, card });
    assert.ok(words(line) <= 10, `expected <=10 words, got ${words(line)}: ${line}`);
  };
  const home = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], [['skill', 'notes', false], ['skill', 'pager', true]]);
  const liveList = homeItems(home), plugs = pluginLive(home);
  checkBoth(switchPreview(profile('Legacy', ['skill:notes'], false), liveList, plugs),
    'Turns on 1 · Turns off 1', 'Switching turns 1 item on and 1 off. Plugin items stay as they are.', 'Plugin items stay as they are.');
  checkBoth(switchPreview(profile('Modern', ['skill:notes'], true), liveList, plugs),
    'Turns on 1 · Turns off 3', 'Switching turns 1 item on and 3 off. Turns 1 plugin off in Claude Code', 'Turns 1 plugin off in Claude Code.',
    'Turns on 1 · Turns off 3 · 1 plugin off in Claude Code');
  // Plain preview with no caveats has no tip.
  const plainHome = docsHome([], [], [['skill', 'notes', false], ['skill', 'pager', true]]);
  checkBoth(switchPreview(profile('Plain', ['skill:notes'], true), homeItems(plainHome), []),
    'Turns on 1 · Turns off 1', 'Switching turns 1 item on and 1 off', false);
  checkBoth(switchPreview(profile('EmptyOld', [], false), liveList, plugs), '0 items', '0 items. Plugin items stay as they are.', true);
  checkBoth(switchPreview(profile('EmptyNew', [], true), liveList, plugs), '0 items', '0 items', false);
  const notesOn = docsHome([docsIn('claude-cli'), docsIn('codex-cli')], [], [['skill', 'notes', true], ['skill', 'pager', false]]);
  // In use: the line says only what it leaves out that still loads (nothing here), the menu In use; the card says what it has on.
  checkBoth(switchPreview(profile('Legacy', ['skill:notes'], false), homeItems(notesOn), pluginLive(notesOn)),
    '', 'In use · 1 item on, the other 1 of yours off. Plugin items stay as they are.', false, 'In use');
  const plainInUse = docsHome([], [], [['skill', 'notes', true], ['skill', 'pager', false]]);
  checkBoth(switchPreview(profile('PlainInUse', ['skill:notes'], true), homeItems(plainInUse), []),
    '', 'In use · 1 item on, the other 1 off wherever they can be switched', false, 'In use');
  const allOnHome = docsHome([], [], [['skill', 'notes', true], ['skill', 'pager', true]]);
  checkBoth(switchPreview(profile('AllOn', ['skill:notes', 'skill:pager'], true), homeItems(allOnHome), []),
    '', 'In use · 2 items on', false, 'In use');
  const claudeOnly = docsHome([docsIn('claude-cli')]);
  checkBoth(switchPreview(profile('Pdf', [pdfId]), homeItems(claudeOnly), pluginLive(claudeOnly)),
    'Still loads 1', 'In use · 1 item on, 1 more on in Claude Code with its plugin', 'spreadsheet stays on in Claude Code through document-tools.', 'In use · Still loads 1');
  const kit = (name: string, items: InstalledPlugin['items'], off = false): InstalledPlugin => ({ tool: 'claude-cli', plugin: name, marketName: 'team-tools', listed: true, items, ...(off ? { off } : {}) });
  const twoBrought = docsHome([kit('kit-a', [skill('a1'), skill('a2')]), kit('kit-b', [skill('b1'), skill('b2')])], [], [['skill', 'notes', false]]);
  checkBoth(switchPreview(profile('Two', ['plugin:skill:kit-a@team-tools/a1', 'plugin:skill:kit-b@team-tools/b1']), homeItems(twoBrought), pluginLive(twoBrought)),
    'Still loads 2', 'In use · 2 items on, 2 more on in Claude Code with their plugins, the other 1 off wherever they can be switched',
    'a2 stays on in Claude Code through kit-a; b2 stays on in Claude Code through kit-b.', 'In use · Still loads 2');
  // Held profile: says why in view ("Can’t switch · <plugin> is off in <Tool>"), full sentence in card and tip; multiple plugins add "and 1 more".
  const offInCodex = docsHome([docsIn('codex-cli', { off: true })], [], [['skill', 'notes', true]]);
  const held = 'Not in use · document-tools is off in Codex, so 2 of its items can’t be switched from here';
  checkBoth(switchPreview(profile('Docs', ['skill:notes', pdfId, sheetId], true), homeItems(offInCodex), pluginLive(offInCodex)),
    'Can’t switch · document-tools is off in Codex', held, true);
  const secondOff: InstalledPlugin = { tool: 'codex-cli', plugin: 'ops-kit', marketName: 'team-tools', listed: true, off: true, items: [skill('deploy')] };
  const twoOff = docsHome([docsIn('codex-cli', { off: true }), secondOff], [], [['skill', 'notes', true]]);
  const heldTwo = `${held}; ops-kit is off in Codex, so 1 of its items can’t be switched from here`;
  checkBoth(switchPreview(profile('TwoHeld', ['skill:notes', pdfId, sheetId, 'plugin:skill:ops-kit@team-tools/deploy'], true), homeItems(twoOff), pluginLive(twoOff)),
    'Can’t switch · document-tools is off in Codex and 1 more', heldTwo, true);
  // Whole plugin only (0 listed rows change).
  const onlyWhole = docsHome([kit('tracker', [{ kind: 'mcp', name: 's', description: '' }])], [], [['skill', 'notes', true]]);
  onlyWhole.pluginItems![0]!.serversOff = ['s'];
  checkBoth(switchPreview(profile('Mine', ['skill:notes']), homeItems(onlyWhole), pluginLive(onlyWhole)),
    'Switching turns 1 plugin off', 'Switching turns 1 plugin off in Claude Code', 'Turns 1 plugin off in Claude Code.',
    'Switching turns 1 plugin off in Claude Code');
  // Edge case 1: Claude Code whole plugin bringing 2 sibling skills along: the 3 listed rows turning on are the 3 items the card
  // and the result count, each sibling once.
  const writingKit = docsHome([kit('writing-kit', [skill('write'), skill('brainstorm'), skill('outline')], true)]);
  const writingProfile = profile('Writing', ['plugin:skill:writing-kit@team-tools/write']);
  const writingListed = listedChanges(writingProfile, homeItems(writingKit), pluginLive(writingKit));
  assert.deepEqual([writingListed.on.map(c => c.id), writingListed.off.map(c => c.id)],
    [['plugin:skill:writing-kit@team-tools/brainstorm', 'plugin:skill:writing-kit@team-tools/outline', 'plugin:skill:writing-kit@team-tools/write'], []]);
  checkBoth(switchPreview(writingProfile, homeItems(writingKit), pluginLive(writingKit)),
    'Turns on 3', 'Switching turns 3 items on. Turns 1 plugin on in Claude Code', 'Turns 1 plugin on in Claude Code.',
    'Turns on 3 · 1 plugin on in Claude Code');
  const writeCopy = (name: string, along = false) => ({ id: `plugin:skill:writing-kit@team-tools/${name}`, name, tool: 'claude-cli' as const, on: true, ...(along ? { along: true as const } : {}) });
  const writingOn = { source: '', marketName: 'team-tools', plugin: 'writing-kit', tool: 'claude-cli' as const, action: 'plugin-on' as const };
  const writingAfter = docsHome([kit('writing-kit', [skill('write'), skill('brainstorm'), skill('outline')])]);
  assert.equal(switchDid({ toName: 'Writing', plugins: [writeCopy('write'), writeCopy('brainstorm', true), writeCopy('outline', true)], wholeSteps: [writingOn] }, writingAfter),
    '3 items turned on. 1 plugin turned on in Claude Code');
  // Edge case 2: older non-managing profile with Copilot CLI same-name server (1 listed row turns on; card & menu keep 2 items on + exception).
  const issuesPart = { kind: 'mcp' as const, name: 'issues', description: '' };
  const copilotMine = { ...row('issues'), copies: { 'copilot-cli': { folder: 'issues' } } } as unknown as LibraryFacts;
  const legacyHome = docsHome([docsIn('copilot-cli', { items: [issuesPart], serversOff: ['issues'] })], [], [['mcp', 'issues', false]], [copilotMine]);
  const legacyProfile = profile('Legacy', ['mcp:issues'], false);
  const legacyListed = listedChanges(legacyProfile, homeItems(legacyHome), pluginLive(legacyHome));
  assert.deepEqual([legacyListed.on.map(c => c.id), legacyListed.off.map(c => c.id)], [['mcp:issues'], []]);
  const sharedCard1 = 'Switching turns 2 items on. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).';
  checkBoth(switchPreview(legacyProfile, homeItems(legacyHome), pluginLive(legacyHome)),
    'Turns on 1', sharedCard1, 'Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).', sharedCard1);
  const standingLegacy = docsHome([docsIn('copilot-cli', { items: [issuesPart], serversOff: ['issues'] })], [], [['mcp', 'issues', true]], [copilotMine]);
  const sharedCard2 = 'Switching turns 1 item on. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).';
  checkBoth(switchPreview(legacyProfile, homeItems(standingLegacy), pluginLive(standingLegacy)),
    'Switching turns 1 plugin item on', sharedCard2, 'Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).', sharedCard2);
  // Edge case 3: one plugin row turning on in one tool and off in another counts once under Turns on, the card saying both ways,
  // and status-bar menu falls back to full card so neither direction is dropped (for both Switch and Apply).
  const bothWays = docsHome([docsIn('copilot-cli', { items: [issuesPart], serversOff: ['issues'] }), docsIn('codex-cli', { items: [issuesPart] })], [], [['mcp', 'issues', true]], [copilotMine]);
  const bothProfile = profile('Mine', ['mcp:issues'], true);
  const bothListed = listedChanges(bothProfile, homeItems(bothWays), pluginLive(bothWays));
  assert.deepEqual([bothListed.on, bothListed.off], [[{ id: 'plugin:mcp:document-tools@team-tools/issues', said: 'Turns on in Copilot CLI; turns off in Codex' }], []]);
  const bothCard = 'Switching turns 1 item on; issues turns on in Copilot CLI and off in Codex';
  checkBoth(switchPreview(bothProfile, homeItems(bothWays), pluginLive(bothWays)),
    'Turns on 1', bothCard, false, bothCard);
  const bothApply = switchPreview(bothProfile, homeItems(bothWays), pluginLive(bothWays), 'Applying');
  assert.equal(bothApply.menu, bothApply.card, 'Applying mixed-direction plugin turn preserves both directions on status-bar menu');
  assert.equal(bothApply.menu, 'Applying turns 1 item on; issues turns on in Copilot CLI and off in Codex');
  // Edge case 3b: Claude Code `along` route (sibling turns off in Codex while coming on with its plugin in Claude Code) also preserves both directions on menu for Switch and Apply.
  const alongHome = docsHome([
    kit('writing-kit', [skill('write'), skill('brainstorm')], true),
    { tool: 'codex-cli', plugin: 'writing-kit', marketName: 'team-tools', listed: true, items: [skill('write'), skill('brainstorm')] },
  ]);
  const alongProfile = profile('Writing', ['plugin:skill:writing-kit@team-tools/write']);
  const alongPlugs = pluginLive(alongHome), alongPlan = pluginPlan(alongProfile, alongPlugs);
  const brainItem = alongPlugs.find(item => item.name === 'brainstorm')!;
  assert.deepEqual(keptOn(brainItem, alongPlan), { tools: ['claude-cli'], how: 'plugin', turnsOn: true, off: ['codex-cli'] }, 'keptOn treats Claude Code along like on for surviving tools and turnsOn, through the installed plugin');
  const alongListed = listedChanges(alongProfile, homeItems(alongHome), alongPlugs);
  assert.deepEqual([alongListed.on.map(c => [c.id, c.said]), alongListed.off], [
    [['plugin:skill:writing-kit@team-tools/brainstorm', 'Turns on in Claude Code; turns off in Codex'],
      ['plugin:skill:writing-kit@team-tools/write', 'Turns on in Claude Code']], []]);
  const alongCard = 'Switching turns 2 items on; brainstorm turns on in Claude Code and off in Codex. Turns 1 plugin on in Claude Code';
  checkBoth(switchPreview(alongProfile, homeItems(alongHome), alongPlugs),
    'Turns on 2', alongCard, 'Turns 1 plugin on in Claude Code.', alongCard);
  // Beside it, a skill turned off in Codex that stays on in Pi by a copy placed alone: the line counts brainstorm once, among those it
  // turns on, and triage under Still loads; the menu is the card, which says both ways, and Apply has no forecast of its own.
  const placedTriage: PluginLive = { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } }, { tool: 'pi-cli', on: true, way: 'switch', target: { libraryKey: 'triage-pi' } }] };
  const notPi: Profile = { ...alongProfile, tools: ['claude-cli', 'codex-cli'] };
  const besidePlaced = switchPreview(notPi, homeItems(alongHome), [...alongPlugs, placedTriage]);
  assert.deepEqual([besidePlaced.line, besidePlaced.menu === besidePlaced.card, besidePlaced.forecast], ['Turns on 2 · Still loads 1', true, undefined]);
  const alongApply = switchPreview(alongProfile, homeItems(alongHome), alongPlugs, 'Applying');
  assert.equal(alongApply.menu, alongApply.card, 'Applying Claude Code along mixed-direction turn preserves both directions on status-bar menu');
  assert.equal(alongApply.menu, 'Applying turns 2 items on; brainstorm turns on in Claude Code and off in Codex. Turns 1 plugin on in Claude Code');
});

test('A switch’s line counts each group, those that still load under Still loads, and its card says how and where they load; Apply’s row names four or fewer (forecast)', () => {
  const mk = (id: string, name: string, on: boolean, extra: Partial<LiveItem> = {}): LiveItem => ({ id, kind: 'skill', key: name, name, on, except: [], ...extra });
  // Focused coding with Pi unticked: bench turns on, a, b and c turn off (b still loads from the shared folder in Codex, c through
  // kit in Claude Code), keep stays on and leaves Pi.
  const live = [
    mk('skill:keep', 'keep', true), mk('skill:bench', 'bench', false), mk('skill:a', 'a', true),
    mk('skill:b', 'b', true, { loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] }),
    mk('skill:c', 'c', true, { loadsElsewhere: [{ tool: 'claude-cli', way: 'plugin', plugin: 'kit' }] }),
  ];
  const focused: Profile = { ...profile('Focused coding', ['skill:keep', 'skill:bench']), tools: without('pi-cli'), out: {} };
  // `forecast` is worked out for either verb; only Apply to my tools' row reads it (with 'Applying': profilespage.ts menuRow).
  const p = switchPreview(focused, live, []);
  assert.deepEqual([p.line, p.menu, p.card, p.tip, p.forecast], [
    'Turns on 1 · Still loads 2 · Turns off 1 · Out of Pi 1',
    'Turns on 1 · Still loads 2 · Turns off 1 · Out of Pi 1',
    'Switching turns 1 item on and 1 off; 2 still load across Claude Code and Codex. 1 item out of Pi',
    undefined, undefined,
  ]);
  // Every exception a plugin's: the card says how, once.
  const viaPlugins = live.map(item => (item.id === 'skill:b' ? { ...item, loadsElsewhere: [{ tool: 'copilot-cli' as const, way: 'plugin' as const, plugin: 'doc-kit' }] } : item));
  assert.equal(switchPreview(focused, viaPlugins, []).card, 'Switching turns 1 item on and 1 off; 2 still load through a plugin, across Claude Code and Copilot CLI. 1 item out of Pi');
  // Four still loading, nothing else off: the card says they go where Central Knot writes them and still load, where and how.
  const four = [mk('skill:keep', 'keep', true), ...['a', 'b', 'c', 'd'].map(key => mk(`skill:${key}`, key, true, { loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] }))];
  const r = switchPreview(profile('Writing', ['skill:keep']), four, []);
  assert.deepEqual([r.line, r.card, r.tip, r.forecast], ['Still loads 4', 'Switching turns 4 items off where Central Knot writes them; they still load from the shared skills folder, in Codex', undefined, 'Still loads a, b, c and d']);
  // Nothing still loads; only tools change: the one group.
  const plain = switchPreview(profile('Plain', ['skill:keep']), [live[0]!, live[2]!], []);
  assert.deepEqual([plain.line, plain.forecast], ['Turns off 1', 'Turns off a']);
  assert.equal(switchPreview({ ...profile('OnlyOut', ['skill:keep', 'skill:a', 'skill:b']), tools: without('pi-cli'), out: {} }, [live[0]!, live[2]!, live[3]!], []).line, 'Out of Pi 3');
  // A whole plugin turned in Claude Code: the menu's line and the forecast name it after the groups.
  const writingInstall: InstalledPlugin = { tool: 'claude-cli', plugin: 'writing-kit', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'write', description: '' }] };
  const wholePlug: PluginLive[] = [{ id: 'plugin:skill:writing-kit@team/write', kind: 'skill', name: 'write', plugin: 'writing-kit', marketName: 'team',
    copies: [{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'write', tool: 'claude-cli', install: writingInstall } }] }];
  const whole = switchPreview(profile('Mine', ['skill:keep']), [live[0]!, live[4]!], wholePlug);
  assert.deepEqual([whole.line, whole.menu, whole.forecast, whole.tip], [
    'Still loads 1 · Turns off 1', 'Still loads 1 · Turns off 1 · 1 plugin off in Claude Code', 'Still loads c · Turns off write · 1 plugin off in Claude Code', 'Turns 1 plugin off in Claude Code.']);
});

test('The card says how many still load, how and where (one or several plugin copies, another way or mixed, counted once over tools, a same-name copy the switch turns not counted, before the keep-out)', () => {
  const mk = (id: string, name: string, on: boolean, extra: Partial<ReturnType<typeof liveItems>[number]> = {}) =>
    ({ id, kind: 'skill' as const, key: name, name, on, except: [] as HarnessId[], ...extra });
  const plugItem = (id: string, name: string, copies: PluginCopy[]): PluginLive =>
    ({ id, kind: 'skill', name, plugin: 'kit', marketName: 'team', copies });
  const copy = (tool: HarnessId, on: boolean, way: 'switch' | 'whole' = 'switch'): PluginCopy =>
    ({ tool, on, way, target: { libraryKey: 'x' } });

  // 1. Singular personal via plugin (even surviving in 2 tools: counted once).
  const oneOwnPlugin = [
    mk('skill:keep', 'keep', true),
    mk('skill:triage', 'triage', true, { loadsElsewhere: [{ tool: 'claude-cli', way: 'plugin' }, { tool: 'copilot-cli', way: 'plugin' }] }),
  ];
  const p1 = switchPreview(profile('Quiet', ['skill:keep']), oneOwnPlugin, []);
  assert.deepEqual([p1.line, p1.forecast, p1.card, p1.tip], [
    'Still loads 1',
    'Still loads triage',
    'Switching turns 1 item off where Central Knot writes it; it still loads through a plugin, in Claude Code and Copilot CLI',
    undefined,
  ]);

  // 2. Plural combined personal (how === 'plugin') + plugin surviving entry (Walk 13 Focused coding shape).
  const walkOwn = [
    mk('skill:keep', 'keep', true),
    mk('skill:bench', 'bench', false),
    mk('skill:notes', 'notes', true, { loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin' }] }),
  ];
  const kitInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'kit', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker', description: '' }],
  };
  const walkPlug: PluginLive[] = [
    plugItem('plugin:skill:kit@team/triage', 'triage', [
      { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
      copy('codex-cli', true, 'switch'),
    ]),
    { id: 'plugin:mcp:kit@team/tracker', kind: 'mcp', name: 'tracker', plugin: 'kit', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker', tool: 'claude-cli', install: kitInstall } }] },
  ];
  const p2 = switchPreview(profile('Focused', ['skill:keep', 'skill:bench', 'plugin:mcp:kit@team/tracker']), walkOwn, walkPlug);
  assert.deepEqual([p2.line, p2.forecast, p2.card, p2.tip], [
    'Turns on 1 · Still loads 2',
    'Turns on bench · Still loads notes and triage',
    'Switching turns 1 item on; 2 still load through a plugin, across Claude Code and Copilot CLI',
    undefined,
  ]);

  // 3. Shared: how and where; mixed ways: where alone.
  const oneShared = [
    mk('skill:keep', 'keep', true),
    mk('skill:s1', 's1', true, { loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] }),
  ];
  assert.equal(switchPreview(profile('Quiet', ['skill:keep']), oneShared, []).card, 'Switching turns 1 item off where Central Knot writes it; it still loads from the shared skills folder, in Codex');

  const mixedOne = [
    mk('skill:keep', 'keep', true),
    mk('skill:s1', 's1', true, { loadsElsewhere: [{ tool: 'claude-cli', way: 'plugin' }, { tool: 'codex-cli', way: 'shared' }] }),
  ];
  assert.equal(switchPreview(profile('Quiet', ['skill:keep']), mixedOne, []).card, 'Switching turns 1 item off where Central Knot writes it; it still loads in Claude Code and Codex');

  const mixedTwo = [
    mk('skill:keep', 'keep', true),
    mk('skill:s1', 's1', true, { loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] }),
  ];
  assert.equal(switchPreview(profile('Quiet', ['skill:keep', 'plugin:mcp:kit@team/tracker']), mixedTwo, walkPlug).card, 'Switching turns 2 items off where Central Knot writes them; they still load across Claude Code and Codex');

  // 4. Personal same-name suppression stays intact: when the plugin item itself is turned, personal `through` is suppressed.
  const suppressedOwn = [
    mk('skill:keep', 'keep', true),
    mk('skill:triage', 'triage', true, { loadsElsewhere: [{ tool: 'codex-cli', way: 'plugin', through: 'plugin:skill:kit@team/triage' }] }),
  ];
  const codexOnlyPlug = [plugItem('plugin:skill:kit@team/triage', 'triage', [copy('codex-cli', true, 'switch')])];
  const pSup = switchPreview(profile('Quiet', ['skill:keep']), suppressedOwn, codexOnlyPlug);
  assert.deepEqual([pSup.line, pSup.card, pSup.tip], ['Turns off 2', 'Switching turns 2 items off', undefined], 'suppressed personal plugin copy is no Still loads row');

  // 5. Combined: the tools-only group after Still loads; the card's out-of sentence after its still clause.
  const combinedProfile: Profile = { ...profile('Focused', ['skill:keep']), tools: without('codex-cli'), out: {} };
  const pComb = switchPreview(combinedProfile, oneOwnPlugin, []);
  assert.deepEqual([pComb.line, pComb.forecast, pComb.card, retoolWords([{ wasExcept: [], nowExcept: ['codex-cli'] }], 'did')], [
    'Still loads 1 · Out of Codex 1',
    'Still loads triage · Out of Codex keep',
    'Switching turns 1 item off where Central Knot writes it; it still loads through a plugin, in Claude Code and Copilot CLI. 1 item out of Codex',
    '1 item now out of Codex',
  ]);
});

test('W12: inferred Everyday · changed stays retained on a held installed Off plugin with listed source, sets canSwitchBack from switchOffer, emits way-past + See changes, and keeps negative cases as No profile', () => {
  const skill = (name: string) => ({ kind: 'skill' as const, name, description: '' });
  const releaseId = 'plugin:skill:release-helper@team-tools/release-notes';
  const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', releaseId], switchesPluginItems: true };
  const live = liveItems(libraryOf([['skill', 'notes', true]]), new Set());
  const installedOff: InstalledPlugin = { tool: 'claude-cli', plugin: 'release-helper', marketName: 'team-tools', listed: true, source: '/market', off: true, keptOff: true, items: [skill('release-notes')] };
  const offHome = viewOf({ library: libraryOf([['skill', 'notes', true]]), rows: { skill: [], mcp: [], agent: [] }, installed: [installedOff] });
  const offPlugins = pluginLive(offHome);

  // Inferred wholly-held profile with listed installed Off copy retains Everyday · changed with canSwitchBack: false and inferred: true.
  const now = profileNow({ profiles: [everyday], inferred: 'everyday' }, live, offPlugins);
  assert.deepEqual(now, { inUse: [], changed: everyday, canSwitchBack: false, inferred: true, name: 'Everyday · changed' });
  assert.deepEqual(statusMenuRows([everyday], now, live, offPlugins, true).map(r => `${r.kind}:${r.profile.name}`),
    ['changed-heading:Everyday', 'way-past:Everyday', 'see-changes:Everyday']);

  // Explicitly switched wholly-held profile also sets canSwitchBack: false (never promises Apply when switchOffer is false).
  const explicit = profileNow({ profiles: [everyday], last: 'everyday' }, live, offPlugins);
  assert.equal(explicit.canSwitchBack, false);
  assert.equal(explicit.name, 'Everyday · changed');

  // Negative 1: no inferred match (inferred undefined) -> No profile.
  assert.equal(profileNow({ profiles: [everyday] }, live, offPlugins).name, 'No profile');

  // Negative 2: unlisted installed Off copy (no listed source) -> No profile.
  const unlistedOff: InstalledPlugin = { tool: 'claude-cli', plugin: 'release-helper', marketName: 'team-tools', listed: false, off: true, keptOff: true, items: [skill('release-notes')] };
  const unlistedPlugins = pluginLive(viewOf({ library: libraryOf([['skill', 'notes', true]]), rows: { skill: [], mcp: [], agent: [] }, installed: [unlistedOff] }));
  assert.equal(profileNow({ profiles: [everyday], inferred: 'everyday' }, live, unlistedPlugins).name, 'No profile');

  // Negative 3: placed-only plugin-off hold (not installed whole) -> No profile.
  const placedCopy: PluginCopy = { tool: 'pi-cli', on: false, way: 'plugin-off', why: 'release-helper is off in Pi', target: { libraryKey: 'release-notes' } };
  const placedPlugins: PluginLive[] = [{ id: releaseId, kind: 'skill', name: 'release-notes', plugin: 'release-helper', marketName: 'team-tools', copies: [placedCopy] }];
  assert.equal(profileNow({ profiles: [everyday], inferred: 'everyday' }, live, placedPlugins).name, 'No profile');

  // Negative 4: uninstalled plugin (copy removed from pluginItems, dormant ID) -> Everyday matches remaining live items (dormant-ID policy untouched).
  assert.equal(profileNow({ profiles: [everyday], inferred: 'everyday' }, live, []).name, 'Everyday');
});

test('listedChanges is the unified change projection covering both mixed and tool-only profile-wide tool omissions', () => {
  const library = libraryOf([['skill', 'dev', true], ['skill', 'pager', true], ['skill', 'solo', true], ['skill', 'notes', false], ['skill', 'old', true]]);
  library.skill.pager!.except = ['pi-cli'];
  const live = liveItems(library, new Set());
  // Bulk untick of Codex: dev goes out of Codex (profile-wide), solo drops Codex + Pi, pager restores Pi while dropping Codex,
  // notes turns on out of Codex, old turns off. Every affected row appears in listedChanges.
  const mixed: Profile = { ...profile('Focused', ['skill:dev', 'skill:pager', 'skill:solo', 'skill:notes']), tools: without('codex-cli'), out: { 'skill:solo': ['pi-cli'] } };
  const shared = listedChanges(mixed, live, []);
  assert.deepEqual([shared.on.map(r => r.id), shared.off.map(r => r.id), shared.retooled.map(r => r.id), shared.byId.get('skill:dev')?.said],
    [['skill:notes'], ['skill:old'], ['skill:dev', 'skill:pager', 'skill:solo'], 'Out of Codex']);
  // Tool-only bulk untick: listedChanges reports all 4 retooled rows, matching statusMenuRows and switchPreview.
  const toolOnly: Profile = { ...profile('Everyday', ['skill:dev', 'skill:pager', 'skill:solo', 'skill:old']), tools: without('codex-cli'), out: { 'skill:pager': ['pi-cli'] } };
  const toolOnlyChanges = listedChanges(toolOnly, live, []);
  assert.deepEqual([toolOnlyChanges.on, toolOnlyChanges.off, toolOnlyChanges.retooled.map(r => r.id)],
    [[], [], ['skill:dev', 'skill:pager', 'skill:solo', 'skill:old']]);
  const now = profileNow({ profiles: [toolOnly], last: toolOnly.id }, live, []);
  assert.ok(statusMenuRows([toolOnly], now, live, [], true).some(row => row.kind === 'see-changes'), 'status menu still offers See changes… for a tool-only switch');
  assert.equal(switchPreview(toolOnly, live, []).line, 'Out of Codex 4');
  // Save band wording: Apply to my tools for an edited in-use profile; legacy migration appends that other profiles keep their tool choices.
  assert.equal(saveProfileWords('Everyday', 'apply', false), 'Saved to Everyday. Your tools stay as they are until you press Apply to my tools.');
  assert.equal(saveProfileWords('Everyday', 'apply', true), 'Saved to Everyday. Your tools stay as they are until you press Apply to my tools. Other profiles keep their tool choices.');
});

test('switchPreview’s tip names up to three items on with their plugin while in use; before a switch the card counts those that still load, however many, and there is no tip', () => {
  const kitInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
  };
  const own = [
    { id: 'skill:keep', kind: 'skill' as const, key: 'keep', name: 'keep', on: true, except: [] as HarnessId[] },
    { id: 'skill:bench', kind: 'skill' as const, key: 'bench', name: 'bench', on: false, except: [] as HarnessId[] },
    { id: 'agent:release-reviewer', kind: 'agent' as const, key: 'release-reviewer', name: 'release-reviewer', on: true, except: [] as HarnessId[],
      loadsElsewhere: [{ tool: 'copilot-cli' as HarnessId, way: 'plugin' as const, plugin: 'release-helper' }] },
  ];
  const plugs: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } },
      ] },
    { id: 'plugin:mcp:issue-tracker@team/tracker-api', kind: 'mcp', name: 'tracker-api', plugin: 'issue-tracker', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker-api', tool: 'claude-cli', install: kitInstall } }] },
  ];
  const prev = switchPreview(profile('Focused coding', ['skill:keep', 'skill:bench', 'plugin:mcp:issue-tracker@team/tracker-api']), own, plugs);
  assert.equal(prev.tip, undefined, 'each still-loading row says where; the links say how many');
  assert.equal(prev.card, 'Switching turns 1 item on; 2 still load through a plugin, across Claude Code and Copilot CLI');

  // After switching (in use): the (?) names the one to three it leaves out that still load, with a full stop, while the card says what is on.
  const afterOwn = [
    { ...own[0]!, on: true },
    { ...own[1]!, on: true },
    { ...own[2]!, on: false },
  ];
  const afterPlugs: PluginLive[] = [
    { ...plugs[0]!, copies: [{ ...plugs[0]!.copies[0]!, on: true }, { ...plugs[0]!.copies[1]!, on: false }] },
    plugs[1]!,
  ];
  const inUsePrev = switchPreview(profile('Focused coding', ['skill:keep', 'skill:bench', 'plugin:mcp:issue-tracker@team/tracker-api']), afterOwn, afterPlugs);
  assert.equal(inUsePrev.tip, 'release-reviewer still loads through release-helper in Copilot CLI; triage stays on in Claude Code through issue-tracker.');
  assert.equal(inUsePrev.card, 'In use · 3 items on, 1 more on in Claude Code with its plugin, the other 1 off wherever they can be switched');

  // Four or more: counted in one clause.
  const fourShared = [1, 2, 3, 4].map(n => ({ id: `skill:s${n}`, kind: 'skill' as const, key: `s${n}`, name: `s${n}`, on: true, except: [] as HarnessId[],
    loadsElsewhere: [{ tool: 'codex-cli' as HarnessId, way: 'shared' as const }] }));
  const grouped = switchPreview(profile('Only keep', ['skill:keep']), [own[0]!, ...fourShared], []);
  assert.deepEqual([grouped.tip, grouped.card], [undefined, 'Switching turns 4 items off where Central Knot writes them; they still load from the shared skills folder, in Codex']);
});

test('inferredNow retains inferred across edits, clears it on emptying without resurrecting on re-populate, restores via fallback on Apply Undo, and gives matching profiles precedence', () => {
  const live = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', true]]), new Set());
  const otherLive = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', true], ['agent', 'writer', false]]), new Set());
  const everyday = profile('Everyday', ['skill:notes', 'agent:writer']);
  const focus = profile('Focus', ['skill:notes', 'skill:draft']);
  type Seen = Parameters<typeof inferredNow>[1];
  const seen = (profiles: Profile[], items = live, last?: string): Seen => ({ view: { profiles, ...(last ? { last } : {}) }, live: items, plugins: [] });
  const follow = (before: Seen | undefined, now: Seen, fallback?: string): Seen => {
    const inferred = inferredNow(before, now, fallback);
    return { ...now, view: { ...now.view, ...(inferred ? { inferred } : {}) } };
  };
  // Launch: Everyday inferred; editing once and twice keeps inferred = Everyday (`Everyday · changed`).
  const launch = follow(undefined, seen([everyday, focus]));
  assert.equal(launch.view.inferred, 'Everyday');
  const edit1Profile = { ...everyday, items: ['skill:notes', 'agent:writer', 'skill:draft'] };
  const edit1 = follow(launch, seen([edit1Profile, focus]));
  assert.equal(edit1.view.inferred, 'Everyday', 'first edit to inferred profile keeps inferred');
  assert.equal(profileNow(edit1.view, live, []).name, 'Everyday · changed');
  const edit2Profile = { ...edit1Profile, tools: without('codex-cli'), out: {} };
  const edit2 = follow(edit1, seen([edit2Profile, focus]));
  assert.equal(edit2.view.inferred, 'Everyday', 'second edit to inferred profile keeps inferred');
  // Emptying an inferred profile (!switchable) drops to No profile and clears inferred; adding an item later does not resurrect Everyday · changed.
  const emptyProfile = { ...everyday, items: [] };
  const emptied = follow(edit2, seen([emptyProfile, focus]));
  assert.equal(emptied.view.inferred, undefined, 'emptying inferred profile clears inferred');
  assert.equal(profileNow(emptied.view, live, []).name, 'No profile');
  const repopulated = follow(emptied, seen([{ ...everyday, items: ['skill:draft'] }, focus]));
  assert.equal(repopulated.view.inferred, undefined, 're-populating does not resurrect inferred');
  assert.equal(profileNow(repopulated.view, live, []).name, 'No profile');
  // After an inferred profile's first Apply (last set, inferred cleared) followed by Undo (last cleared, fallback = Everyday):
  const appliedState = follow(edit1, seen([edit1Profile, focus], live, 'Everyday'));
  assert.equal(appliedState.view.inferred, undefined, 'Apply sets last and clears inferred');
  const afterUndo = follow(appliedState, seen([edit1Profile, focus], live), 'Everyday');
  assert.equal(afterUndo.view.inferred, 'Everyday', 'Undo fallback restores Everyday · changed');
  assert.equal(profileNow(afterUndo.view, live, []).name, 'Everyday · changed');
  // Matching profile takes precedence over fallback.
  const matchedOther = follow(appliedState, seen([edit1Profile, focus], otherLive), 'Everyday');
  assert.equal(matchedOther.view.inferred, 'Focus', 'another matching profile takes precedence over fallback');
  // Deleted profile returns undefined even with fallback.
  const deletedFallback = follow(appliedState, seen([focus], live), 'Everyday');
  assert.equal(deletedFallback.view.inferred, undefined, 'deleted profile does not restore from fallback');

  // switchPreview with verb === 'Applying' vs default 'Switching'.
  const toolOnly: Profile = { ...everyday, tools: without('codex-cli'), out: {} };
  const heldPlug: PluginLive[] = [{
    id: 'plugin:skill:docs@team/pdf', kind: 'skill', name: 'pdf', plugin: 'docs', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: false, way: 'plugin-off', why: 'docs is off in Codex.', target: { libraryKey: 'x' } }],
  }];
  const heldProfile = profile('Held', ['skill:notes', 'agent:writer', 'plugin:skill:docs@team/pdf']);
  assert.deepEqual([
    switchPreview(edit1Profile, live, [], 'Applying').line,
    switchPreview(toolOnly, live, [], 'Applying').line,
    switchPreview(heldProfile, live, heldPlug, 'Applying').line,
    switchPreview(edit1Profile, live, []).line,
    switchPreview(toolOnly, live, []).line,
    switchPreview(heldProfile, live, heldPlug).line,
  ], [
    'Turns on 1',
    'Out of Codex 2',
    'Can’t apply · docs is off in Codex',
    'Turns on 1',
    'Out of Codex 2',
    'Can’t switch · docs is off in Codex',
  ]);
  assert.deepEqual([saveProfileWords('Everyday', 'apply', false), saveProfileWords('Everyday', 'apply', true)], [
    'Saved to Everyday. Your tools stay as they are until you press Apply to my tools.',
    'Saved to Everyday. Your tools stay as they are until you press Apply to my tools. Other profiles keep their tool choices.',
  ]);
});

test('Editing a matched profile after an earlier switch keeps that profile as · changed', () => {
  type Seen = Parameters<typeof inferredNow>[1];
  const seen = (profiles: Profile[], items: ReturnType<typeof liveItems>, last?: string): Seen => ({ view: { profiles, ...(last ? { last } : {}) }, live: items, plugins: [] });
  const follow = (before: Seen | undefined, now: Seen, fallback?: string): Seen => {
    const inferred = inferredNow(before, now, fallback);
    return { ...now, view: { ...now.view, ...(inferred ? { inferred } : {}) } };
  };
  const incident = profile('Incident', ['skill:notes']);
  const everyday = profile('Everyday', ['skill:notes', 'skill:draft', 'agent:writer']);
  const incidentLive = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', false]]), new Set());
  const everydayLive = liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', true], ['agent', 'writer', true]]), new Set());
  const onIncident = follow(undefined, seen([everyday, incident], incidentLive, 'Incident'));
  assert.equal(onIncident.view.inferred, undefined);
  const onEveryday = follow(onIncident, seen([everyday, incident], everydayLive, 'Incident'));
  assert.equal(onEveryday.view.inferred, 'Everyday', 'sole matched profile becomes inferred even when an earlier switch stands in History');
  const editedEveryday = { ...everyday, items: ['skill:notes', 'agent:writer'] };
  const afterEdit = follow(onEveryday, seen([editedEveryday, incident], everydayLive, 'Incident'));
  const nowAfterEdit = profileNow(afterEdit.view, everydayLive, []);
  assert.deepEqual([afterEdit.view.inferred, nowAfterEdit.changed?.id, nowAfterEdit.inferred, nowAfterEdit.name], ['Everyday', 'Everyday', true, 'Everyday · changed']);
  // Applying Everyday moves last to Everyday; undoing that Apply exposes Incident as last again, and fallback restores Everyday · changed.
  const applied = follow(afterEdit, seen([editedEveryday, incident], liveItems(libraryOf([['skill', 'notes', true], ['skill', 'draft', false], ['agent', 'writer', true]]), new Set()), 'Everyday'));
  assert.equal(applied.view.inferred, undefined);
  const undone = follow(applied, seen([editedEveryday, incident], everydayLive, 'Incident'), 'Everyday');
  assert.equal(profileNow(undone.view, everydayLive, []).name, 'Everyday · changed');
});

test('Emptying the sole inferred profile in an all-off home clears inferred and re-ticking does not resurrect · changed', () => {
  type Seen = Parameters<typeof inferredNow>[1];
  const seen = (profiles: Profile[], items: ReturnType<typeof liveItems>): Seen => ({ view: { profiles }, live: items, plugins: [] });
  const follow = (before: Seen | undefined, now: Seen): Seen => {
    const inferred = inferredNow(before, now);
    return { ...now, view: { ...now.view, ...(inferred ? { inferred } : {}) } };
  };
  const sole = profile('Everyday', ['skill:notes']);
  const oneOn = liveItems(libraryOf([['skill', 'notes', true]]), new Set());
  const allOff = liveItems(libraryOf([['skill', 'notes', false]]), new Set());
  const started = follow(undefined, seen([sole], oneOn));
  const turnedOff = follow(started, seen([sole], allOff));
  assert.equal(turnedOff.view.inferred, 'Everyday');
  const emptied = follow(turnedOff, seen([{ ...sole, items: [] }], allOff));
  assert.deepEqual([emptied.view.inferred, profileNow(emptied.view, allOff, []).name, switchPreview({ ...sole, items: [] }, allOff, []).line],
    [undefined, 'No profile', '0 items'], 'empty profile matching all-off clears inferred, shows No profile, and previews 0 items');
  const repopulated = follow(emptied, seen([sole], allOff));
  assert.deepEqual([repopulated.view.inferred, profileNow(repopulated.view, allOff, []).name], [undefined, 'No profile']);
});

test('consumeRestore keeps one-shot restore pending across a stale background pass carrying the undone Apply last, and applyUndoRestoreId follows the newest standing event and its predecessor', () => {
  const pending = { home: '/home', id: 'everyday' };
  const stale = consumeRestore(pending, '/home', 'everyday');
  assert.deepEqual(stale, { next: pending }, 'stale pass carrying undone Apply last does not spend restoreInferred');
  const fresh = consumeRestore(stale.next, '/home', undefined);
  assert.deepEqual(fresh, { fallback: 'everyday' }, 'fresh pass without that last consumes restoreInferred once');
  assert.deepEqual(consumeRestore(pending, '/other', undefined), {}, 'switching homes clears pending restore without returning fallback');

  const everyday = profile('Everyday', ['skill:notes']), incident = profile('Incident', ['skill:notes']);
  const swEvery = profileEntry('e1', { toId: 'Everyday', toName: 'Everyday' });
  const swInc = profileEntry('e2', { toId: 'Incident', toName: 'Incident' });
  const apEvery = profileEntry('e3', { toId: 'Everyday', toName: 'Everyday', applied: true });
  const apLegacy = profileEntry('e0', { toName: 'Everyday' });
  assert.equal(applyUndoRestoreId([swEvery, swInc, apEvery], 'e3', [everyday, incident]), 'Everyday', 'older Everyday switch before Incident does not suppress restore');
  assert.equal(applyUndoRestoreId([apEvery, swInc], 'e3', [everyday, incident]), undefined, 'undoing an older Apply after a newer switch does not displace the newer switch');
  assert.equal(applyUndoRestoreId([swEvery, apEvery], 'e3', [everyday, incident]), undefined, 'same-profile predecessor already keeps Everyday as last');
  assert.equal(applyUndoRestoreId([apLegacy, apEvery], 'e3', [everyday, incident]), undefined, 'legacy name-only same-profile predecessor also keeps Everyday as last');
  assert.equal(applyUndoRestoreId([apEvery], 'e3', [everyday, incident]), 'Everyday', 'first Apply with no predecessor restores inferred');
});

test('switchProfile(..., true) records applied, refuses Needs Resume with Apply wording, succeeds with sync off and unanswered setup, and undoSwitch carries applied wording', async () => {
  const { box, made } = await home();
  try {
    const dev = await made('Dev', ['skill:dev']);
    // Switch without apply omits applied.
    const sw = await switchProfile(box.context, box.tools, dev, NO_PLUGINS, false);
    assert.equal(sw.profile?.applied, undefined, 'ordinary switch omits applied');
    assert.equal((await history(box)).at(-1)?.profile?.applied, undefined);

    // Edit Dev to add pager, then Apply (apply = true) on a home with syncOn false (not passed to libraryGate) and unanswered first setup (syncEverything absent).
    await saveProfile(box.context, { id: dev, items: ['skill:dev', 'skill:pager'] });
    // Needs Resume refuses with Nothing was applied. and writes nothing.
    const countBeforeResume = (await history(box)).length;
    const refused = await switchProfile({ ...box.context, settingsPath: join(box.home, 'elsewhere.json') }, box.tools, dev, NO_PLUGINS, true);
    assert.match(refused.stopped ?? '', /no memory of it.*Nothing was applied\./);
    assert.equal((await history(box)).length, countBeforeResume);
    assert.equal((await live(box)).find(item => item.key === 'pager')?.on, false);

    // Missing profile refuses with Nothing was applied.
    const gone = await switchProfile(box.context, box.tools, 'no-such-id', NO_PLUGINS, true);
    assert.equal(gone.stopped, 'That profile is gone. Nothing was applied.');

    // Explicit Apply succeeds with unanswered first setup (syncEverything undefined in record) and records applied: true.
    const applied = await switchProfile(box.context, box.tools, dev, NO_PLUGINS, true);
    assert.equal(applied.stopped, undefined);
    assert.equal(applied.profile?.applied, true);
    assert.equal((await history(box)).at(-1)?.profile?.applied, true);

    // Change pager by hand so nothing is left to undo -> undoSwitch returns Apply-specific refusal wording.
    await applySkills(box.context, box.tools, [{ key: 'pager', on: false, except: [], seenOn: true }]);
    const nothingToUndo = await undoSwitch(box.context, box.tools, applied.event!, NO_PLUGINS);
    assert.equal(nothingToUndo.stopped, 'Nothing to undo: each item that Apply changed was changed again since.');

    // Apply again, undo cleanly, then trying to undo the already-undone Apply returns "That Apply has nothing to undo."
    const applied2 = await switchProfile(box.context, box.tools, dev, NO_PLUGINS, true);
    const undone = await undoSwitch(box.context, box.tools, applied2.event!, NO_PLUGINS);
    assert.equal(undone.stopped, undefined);
    const alreadyUndone = await undoSwitch(box.context, box.tools, applied2.event!, NO_PLUGINS);
    assert.equal(alreadyUndone.stopped, 'That Apply has nothing to undo.');

    // Plugin/rule Undo entry carries applied: true on the Undo profile entry it writes, and pluginUndo uses "changed since that Apply".
    const pluginId = 'plugin:skill:docs@team/pdf';
    const plugCopy: PluginCopy = { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } };
    const plugLive: PluginLive[] = [{ id: pluginId, kind: 'skill', name: 'pdf', plugin: 'docs', marketName: 'team', copies: [plugCopy] }];
    const changedSince = pluginUndo({ profile: { applied: true, plugins: [{ id: pluginId, name: 'pdf', tool: 'codex-cli', on: false }] } }, plugLive);
    assert.equal(changedSince.left[0]?.why, 'changed since that Apply');
    // Undo of a keep-out change modified since that Apply names "changed since that Apply".
    await saveProfile(box.context, { id: dev, items: ['skill:dev'], tools: without('codex-cli'), out: {} });
    const appliedTools = await switchProfile(box.context, box.tools, dev, NO_PLUGINS, true);
    await applySkills(box.context, box.tools, [{ key: 'dev', on: true, except: ['pi-cli'], seenOn: true }]);
    const undoneTools = await undoSwitch(box.context, box.tools, appliedTools.event!, NO_PLUGINS);
    assert.equal(undoneTools.stopped, 'Nothing to undo: each item that Apply changed was changed again since.');
    // Undo entry created when plugin copies are turned back carries applied: true.
    let copyOn = false;
    const plugSide: PluginSide = {
      live: async () => [{
        id: pluginId, kind: 'skill', name: 'pdf', plugin: 'docs', marketName: 'team',
        copies: [{ tool: 'codex-cli', on: copyOn, way: 'switch', target: { kind: 'skill', name: 'pdf', tool: 'codex-cli', install: { tool: 'codex-cli', plugin: 'docs', marketName: 'team', listed: true, items: [{ kind: 'skill', name: 'pdf', description: '' }] } } }],
      }],
      run: async ops => { copyOn = !copyOn; return ops.map(op => ({ ...op, report: { tool: op.tool, runs: [], outcome: op.action === 'skill-on' ? 'skill-on' as const : 'skill-off' as const, changed: true, message: 'ok' } })); },
    };
    await saveProfile(box.context, { id: dev, items: ['skill:dev', pluginId], tools: box.tools, out: {} });
    const appliedPlug = await switchProfile(box.context, box.tools, dev, plugSide, true);
    const undonePlug = await undoSwitch(box.context, box.tools, appliedPlug.event!, plugSide);
    assert.equal(undonePlug.stopped, undefined);
    const undoEntry = (await history(box)).find(e => e.profile?.undoOf === appliedPlug.event);
    assert.equal(undoEntry?.profile?.applied, true, 'Undo entry written for an Apply carries applied: true');
  } finally { await box.cleanup(); }
});

test('switchPreview line puts the tools-only group last, the card its sentence after the still clause; tools alone changing is that one group, named by the tools every row leaves or counted', () => {
  const mk = (id: string, name: string, on: boolean, extra: Partial<LiveItem> = {}): LiveItem => ({ id, kind: 'skill', key: name, name, on, except: [], ...extra });
  const live: LiveItem[] = [
    mk('skill:keep', 'keep', true),
    mk('skill:draft', 'draft', false),
    mk('skill:triage', 'triage', true, { loadsElsewhere: [{ tool: 'claude-cli', way: 'plugin', plugin: 'issue-tracker' }] }),
  ];
  const focused: Profile = { ...profile('Focused', ['skill:keep', 'skill:draft']), tools: without('codex-cli'), out: {} };
  const preview = switchPreview(focused, live, []);
  assert.deepEqual([preview.line, preview.forecast], ['Turns on 1 · Still loads 1 · Out of Codex 1', 'Turns on draft · Still loads triage · Out of Codex keep']);
  assert.equal(preview.card, 'Switching turns 1 item on; 1 still loads through a plugin, in Claude Code. 1 item out of Codex');
  assert.equal(retoolWords([{ wasExcept: [], nowExcept: ['codex-cli'] }], 'did'), '1 item now out of Codex');
  // Tools alone: `Out of <Tool> N`, and where the rows leave different tools, `Changes tools N`.
  const retoolOnly: Profile = { ...profile('OnlyOut', ['skill:keep', 'skill:triage']), tools: without('codex-cli'), out: {} };
  assert.equal(switchPreview(retoolOnly, live, []).line, 'Out of Codex 2');
  const mixedTools: Profile = { ...profile('Mixed', ['skill:keep', 'skill:triage']), tools: ['claude-cli'], out: { 'skill:triage': ['pi-cli'] } };
  assert.equal(switchPreview(mixedTools, live, []).line, 'Changes tools 2');
});

test('retoolHead heads a switch’s tools-only changes with the tools every item leaves, as its rows say them, by the rule the header’s words use', () => {
  const out = (now: HarnessId[], was: HarnessId[] = []) => ({ wasExcept: was, nowExcept: now });
  // Every item leaves Pi and none comes back anywhere: the heading names Pi, as each row's "Out of Pi" does (one already out of Codex too).
  assert.equal(retoolHead([out(['pi-cli']), out(['codex-cli', 'pi-cli'], ['codex-cli'])]), 'Out of Pi');
  assert.equal(retoolWords([out(['pi-cli']), out(['codex-cli', 'pi-cli'], ['codex-cli'])], 'will'), '2 items out of Pi');
  // Two tools, in tool order whatever the order kept.
  assert.equal(retoolHead([out(['pi-cli', 'codex-cli'])]), 'Out of Codex and Pi');
  // Mixed: two items leaving different tools, one coming back to a tool, or three tools (which a row counts): the plain heading, as the header counts.
  assert.equal(retoolHead([out(['pi-cli']), out(['codex-cli'])]), 'Changes tools');
  assert.equal(retoolWords([out(['pi-cli']), out(['codex-cli'])], 'will'), '2 items change tools');
  assert.equal(retoolHead([out(['codex-cli'], ['pi-cli'])]), 'Changes tools');
  assert.equal(retoolHead([out(['claude-cli', 'codex-cli', 'pi-cli'])]), 'Changes tools');
  assert.equal(retoolHead([]), 'Changes tools');
});

test('switchPreview.menu keeps status-bar menu subtitles concise while preserving Claude Code whole-plugin counts and non-managing Copilot CLI shared-name warnings (the card, forecast and all)', () => {
  const kitInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
  };
  const writingInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'writing-kit', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'write', description: '' }, { kind: 'skill', name: 'outline', description: '' }],
  };
  const live: LiveItem[] = [
    { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] },
    { id: 'skill:bench', kind: 'skill', key: 'bench', name: 'bench', on: false, except: [] },
    { id: 'agent:reviewer', kind: 'agent', key: 'reviewer', name: 'reviewer', on: true, except: [],
      loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', plugin: 'release-helper' }] },
  ];
  const plugs: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } },
      ] },
    { id: 'plugin:mcp:issue-tracker@team/tracker-api', kind: 'mcp', name: 'tracker-api', plugin: 'issue-tracker', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker-api', tool: 'claude-cli', install: kitInstall } }] },
  ];
  // 1. Empty, plain In use, and In use leaving out two that still load all use a concise 1-line menu while the card stays full.
  assert.equal(switchPreview(profile('Empty', []), live, plugs).menu, '0 items');
  const inUsePlain = switchPreview(profile('Everyday', ['skill:keep', 'agent:reviewer', 'plugin:skill:issue-tracker@team/triage', 'plugin:mcp:issue-tracker@team/tracker-api']), live, plugs);
  assert.equal(inUsePlain.menu, 'In use');
  assert.equal(inUsePlain.card, 'In use · 4 items on, the other 1 off wherever they can be switched');
  const inUseNamedPlugs: PluginLive[] = [
    { ...plugs[0]!, copies: [{ ...plugs[0]!.copies[0]!, on: true }, { ...plugs[0]!.copies[1]!, on: false }] },
    plugs[1]!,
  ];
  const inUseNamed = switchPreview(profile('Focused', ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api']),
    [{ ...live[0]!, on: true }, { ...live[1]!, on: false }, { ...live[2]!, on: false }], inUseNamedPlugs);
  assert.equal(inUseNamed.menu, 'In use · Still loads 2');
  assert.ok(inUseNamed.tip?.includes('triage stays on in Claude Code through issue-tracker'));

  // 2. Plugin-kept switch: the menu's line counts each group (its expanded list says where those under Still loads load), Apply's
  // forecast names them, the native card says how and where in one clause.
  const keptSwitch = switchPreview(profile('Focused', ['skill:keep', 'skill:bench', 'plugin:mcp:issue-tracker@team/tracker-api']), live, plugs);
  assert.deepEqual([keptSwitch.menu, keptSwitch.forecast], ['Turns on 1 · Still loads 2', 'Turns on bench · Still loads reviewer and triage']);
  assert.equal(keptSwitch.card, 'Switching turns 1 item on; 2 still load through a plugin, across Claude Code and Copilot CLI');

  // 3. Mixed item turns + Claude Code whole-plugin turns keep compact Claude Code clause on menu.
  const wholePlugs: PluginLive[] = [
    { id: 'plugin:skill:writing-kit@team/write', kind: 'skill', name: 'write', plugin: 'writing-kit', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'write', tool: 'claude-cli', install: writingInstall } }] },
    { id: 'plugin:skill:writing-kit@team/outline', kind: 'skill', name: 'outline', plugin: 'writing-kit', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'outline', tool: 'claude-cli', install: writingInstall } }] },
  ];
  const mixedWhole = switchPreview(profile('Mine', ['skill:keep']), [live[0]!], wholePlugs);
  assert.equal(mixedWhole.menu, 'Turns off 2 · 1 plugin off in Claude Code');

  // 4. Whole-plugin-only apply (alone and alongside a tool-only retool change) qualifies the plugin clause itself so `in Claude Code` never lands after `out of Codex`.
  const onlyWholeInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'tracker-kit', marketName: 'team', listed: true,
    items: [{ kind: 'mcp', name: 'tracker', description: '' }],
  };
  const onlyWholePlug: PluginLive[] = [{
    id: 'plugin:mcp:tracker-kit@team/tracker', kind: 'mcp', name: 'tracker', plugin: 'tracker-kit', marketName: 'team',
    copies: [{ tool: 'claude-cli', on: false, way: 'switch', target: { kind: 'mcp', name: 'tracker', tool: 'claude-cli', install: onlyWholeInstall } }],
  }];
  assert.equal(switchPreview(profile('Mine', ['skill:keep']), [live[0]!], onlyWholePlug, 'Applying').menu,
    'Applying turns 1 plugin off in Claude Code');
  const wholePlusRetool: Profile = { ...profile('Mine', ['skill:keep']), tools: without('codex-cli'), out: {} };
  assert.equal(switchPreview(wholePlusRetool, [live[0]!], onlyWholePlug, 'Applying').menu,
    'Out of Codex 1 · 1 plugin off in Claude Code');

  // 5. Non-managing profile without shared-name exception stays concise; with Copilot CLI shared-name exception preserves full card warning.
  const nonManagingPlain = switchPreview({ ...profile('Legacy', ['skill:keep', 'skill:bench']), switchesPluginItems: false }, [live[0]!, live[1]!], []);
  assert.equal(nonManagingPlain.menu, 'Turns on 1');
  const sharedServer: LiveItem[] = [{ id: 'mcp:issues', kind: 'mcp', key: 'issues', name: 'issues', on: false, except: [] }];
  const sharedPlug: PluginLive[] = [{
    id: 'plugin:mcp:kit@team/issues', kind: 'mcp', name: 'issues', plugin: 'kit', marketName: 'team',
    copies: [{ tool: 'copilot-cli', on: false, way: 'switch', target: { libraryKey: 'x' }, sharesWith: { own: ['mcp:issues'], plugins: [], out: [] } }],
  }];
  const sharedPreview = switchPreview({ ...profile('OldWork', ['mcp:issues']), switchesPluginItems: false }, sharedServer, sharedPlug);
  // Apply's short forecast names the item and keeps the older profile's warning.
  assert.deepEqual([sharedPreview.menu, sharedPreview.forecast],
    [sharedPreview.card, 'Turns on issues. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).']);
  assert.ok(sharedPreview.menu.includes('except the plugin’s “issues” turns on in Copilot CLI (same name as yours).'));

  // 6. Held Can't apply / Can't switch uses concise line on menu.
  const heldPlug: PluginLive[] = [{
    id: 'plugin:skill:docs@team/pdf', kind: 'skill', name: 'pdf', plugin: 'docs', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: false, way: 'plugin-off', why: 'docs is off in Codex.', target: { libraryKey: 'x' } }],
  }];
  assert.equal(switchPreview(profile('Held', ['plugin:skill:docs@team/pdf']), [], heldPlug, 'Applying').menu,
    'Can’t apply · docs is off in Codex');
});

test('stillLoadMap gives each item the sentence its hover says and where it still loads', () => {
  const kitInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
  };
  const live: LiveItem[] = [
    { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] },
    { id: 'agent:reviewer', kind: 'agent', key: 'reviewer', name: 'reviewer', on: true, except: [],
      loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', plugin: 'release-helper' }] },
  ];
  const plugs: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } },
      ] },
    { id: 'plugin:mcp:issue-tracker@team/tracker-api', kind: 'mcp', name: 'tracker-api', plugin: 'issue-tracker', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker-api', tool: 'claude-cli', install: kitInstall } }] },
  ];
  assert.equal(stillLoadMap(profile('AllOn', ['skill:keep', 'agent:reviewer', 'plugin:skill:issue-tracker@team/triage', 'plugin:mcp:issue-tracker@team/tracker-api']), live, plugs).size, 0);
  assert.deepEqual([...stillLoadMap(profile('Focused', ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api']), live, plugs).values()].map(each => each.text),
    ['reviewer still loads through release-helper in Copilot CLI', 'triage stays on in Claude Code through issue-tracker']);
  const fourShared: LiveItem[] = ['a', 'b', 'c', 'd'].map(k => ({
    id: `skill:${k}`, kind: 'skill', key: k, name: k, on: true, except: [],
    loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }],
  }));
  // Four or more: each still has its own place and sentence (the card counts them: switchPreview).
  assert.deepEqual([...stillLoadMap(profile('Writing', ['skill:keep']), [live[0]!, ...fourShared], []).values()].map(each => [each.place, each.text]),
    ['a', 'b', 'c', 'd'].map(key => ['in Codex, from the shared skills folder', `${key} still loads from the shared skills folder, in Codex`]));
});

test('stillLoadMap gives each turned-off item that keeps loading (via an installed plugin, or a copy placed alone or another way) where it stays on and its sentence; stillWords counts several together and says how; allItemsTipWords counts All N’s own and plugin rows', () => {
  const kitInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
  };
  const live: LiveItem[] = [
    { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] },
    { id: 'skill:ordinary', kind: 'skill', key: 'ordinary', name: 'ordinary', on: true, except: [] },
    { id: 'agent:sql-reviewer', kind: 'agent', key: 'sql-reviewer', name: 'sql-reviewer', on: true, except: [],
      loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', plugin: 'doc-kit' }] },
    { id: 'skill:shared-only', kind: 'skill', key: 'shared-only', name: 'shared-only', on: true, except: [],
      loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] },
  ];
  const plugs: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } },
      ] },
    { id: 'plugin:mcp:issue-tracker@team/tracker-api', kind: 'mcp', name: 'tracker-api', plugin: 'issue-tracker', marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker-api', tool: 'claude-cli', install: kitInstall } }] },
  ];
  const focused = profile('Focused', ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api']);
  const map = stillLoadMap(focused, live, plugs);
  const said = (entry?: { place: string; text: string }) => entry && { place: entry.place, text: entry.text };
  assert.deepEqual(said(map.get('agent:sql-reviewer')), { place: 'in Copilot CLI, through doc-kit', text: 'sql-reviewer still loads through doc-kit in Copilot CLI' });
  assert.deepEqual(said(map.get('plugin:skill:issue-tracker@team/triage')), { place: 'in Claude Code, through issue-tracker', text: 'triage stays on in Claude Code through issue-tracker' });
  assert.deepEqual(said(map.get('skill:shared-only')), { place: 'in Codex, from the shared skills folder', text: 'shared-only still loads from the shared skills folder, in Codex' });
  assert.equal(map.has('skill:ordinary'), false, 'an item going wholly off has no mark');
  // Several the menu's Still loads leaves unnamed: counted, "in" their tools where they load in the same ones, else "across" them,
  // each tool once in tool order, with how where they all load one way (nothing where their ways differ: each row names its own).
  assert.equal(stillWords([...map.values()].map(each => each.kept)), '3 still load across Claude Code, Copilot CLI and Codex');
  assert.equal(stillWords([{ tools: ['codex-cli', 'pi-cli'], how: 'shared' }, { tools: ['pi-cli', 'codex-cli'], how: 'shared' }]), '2 still load from the shared skills folder, in Codex and Pi');
  assert.equal(stillWords([{ tools: ['codex-cli'], how: 'shared' }, { tools: ['pi-cli'], how: 'shared' }]), '2 still load from the shared skills folder, across Codex and Pi');

  // A profile for Codex alone turns a plugin's item off there while a copy placed alone stays on in Pi (or that and the plugin's own in Claude Code):
  // "still", in the mark and its sentence alike, never "through <plugin>".
  const placedAlonePlug: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } },
        { tool: 'pi-cli', on: true, way: 'switch', target: { libraryKey: 'triage-pi' } },
      ] },
  ];
  const codexOnly: Profile = { ...profile('CodexOnly', ['skill:keep']), tools: ['codex-cli'] };
  assert.deepEqual(said(stillLoadMap(codexOnly, [live[0]!], placedAlonePlug).get('plugin:skill:issue-tracker@team/triage')), { place: 'in Pi', text: 'triage still loads in Pi' });

  const mixedPlug: PluginLive[] = [
    { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
      copies: [
        { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
        { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } },
        { tool: 'pi-cli', on: true, way: 'switch', target: { libraryKey: 'triage-pi' } },
      ] },
  ];
  assert.deepEqual(said(stillLoadMap(codexOnly, [live[0]!], mixedPlug).get('plugin:skill:issue-tracker@team/triage')), { place: 'in Claude Code and Pi', text: 'triage still loads in Claude Code and Pi' });

  // allItemsTipWords: All N's own Library rows and listed plugin rows, and "Found items counted separately." while any found item is in its fold; no claim about shared names.
  assert.equal(allItemsTipWords(71, 8, false, 5), '71 Library items and 8 plugin items. Found items counted separately.');
  assert.equal(allItemsTipWords(71, 8, false, 0), '71 Library items and 8 plugin items');
  assert.equal(allItemsTipWords(1, 1, false, 1), '1 Library item and 1 plugin item. Found items counted separately.');
  assert.equal(allItemsTipWords(12, 0, true, 0), '12 Library items (plugin items excluded)');
  assert.equal(allItemsTipWords(12, 0, true, 3), '12 Library items (plugin items excluded). Found items counted separately.');
  assert.equal(allItemsTipWords(12, 0, false, 0), '12 items in Central Knot');
  assert.equal(allItemsTipWords(12, 0, false, 2), '12 items in Central Knot. Found items counted separately.');
});

test('A plugin’s item kept on only by a copy placed alone is never said to load via a plugin: the card, its row’s place and its sentence say the same', () => {
  const keep: LiveItem = { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] };
  const codexOnly: Profile = { ...profile('CodexOnly', ['skill:keep']), tools: ['codex-cli'] };
  /** A plugin's skill placed alone in Codex and in Pi (on there unless `offInPi`). */
  const placed = (name: string, offInPi = false): PluginLive => ({ id: `plugin:skill:issue-tracker@team/${name}`, kind: 'skill', name, plugin: 'issue-tracker', marketName: 'team',
    copies: [
      { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: `${name}-codex` } },
      { tool: 'pi-cli', on: !offInPi, way: 'switch', target: { libraryKey: `${name}-pi` } },
    ] });
  const said = (entry?: { place: string; text: string }) => entry && { place: entry.place, text: entry.text };
  // One: a Still loads row; the card says where it still loads, its row the place, Apply's forecast names it.
  const one = [placed('triage')], onePreview = switchPreview(codexOnly, [keep], one);
  assert.deepEqual([onePreview.line, onePreview.card, onePreview.forecast, said(stillLoadMap(codexOnly, [keep], one).get(one[0]!.id))],
    ['Still loads 1 · Changes tools 1', 'Switching turns 1 item off in Codex; still in Pi. 1 item changes tools', 'Still loads triage · Changes tools keep',
      { place: 'in Pi', text: 'triage still loads in Pi' }]);
  // Four: the card counts them where they stay on, never "through their plugins".
  const four = ['triage', 'labels', 'dedupe', 'assign'].map(name => placed(name)), fourPreview = switchPreview(codexOnly, [keep], four);
  assert.deepEqual([fourPreview.line, fourPreview.card], ['Still loads 4 · Changes tools 1', 'Switching turns 4 items off in Codex; still in Pi. 1 item changes tools']);
  // One this switch turns on in Pi while it turns it off in Codex: on there after switching, not still in it.
  const turning = placed('triage', true);
  const plugs = [{ id: turning.id, on: ['pi-cli' as const], off: ['codex-cli' as const], held: [] }];
  assert.equal(stillLoadMap(codexOnly, [keep], [turning], undefined, plugs).get(turning.id)?.place, 'on in Pi after switching');
});

// ---------- One count of a switch, said the same everywhere ----------
// Walk 21's Focused coding in small: bench-runner turns on, nineteen of his turn off, his sql-reviewer turns off but Copilot CLI
// still loads it through doc-kit, issue-tracker's triage turns off in Codex but stays on in Claude Code with its plugin, and with
// Pi unticked keep leaves Pi.

const ISSUES = 'issue-tracker';
const triageW = `plugin:skill:${ISSUES}@team/triage`, trackerW = `plugin:mcp:${ISSUES}@team/tracker-api`;
function walkFocused() {
  const kitInstall: InstalledPlugin = { tool: 'claude-cli', plugin: ISSUES, marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }] };
  const mk = (id: string, name: string, on: boolean, extra: Partial<LiveItem> = {}): LiveItem => ({ id, kind: id.startsWith('agent:') ? 'agent' : 'skill', key: name, name, on, except: [], ...extra });
  const offKeys = Array.from({ length: 19 }, (_, at) => `o${String(at + 1).padStart(2, '0')}`);
  const live = [mk('skill:keep', 'keep', true), mk('skill:bench-runner', 'bench-runner', false), ...offKeys.map(key => mk(`skill:${key}`, key, true)),
    mk('agent:sql-reviewer', 'sql-reviewer', true, { loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', plugin: 'doc-kit' }] })];
  const plugs: PluginLive[] = [
    { id: triageW, kind: 'skill', name: 'triage', plugin: ISSUES, marketName: 'team', copies: [
      { tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: kitInstall } },
      { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'x' } }] },
    { id: trackerW, kind: 'mcp', name: 'tracker-api', plugin: ISSUES, marketName: 'team',
      copies: [{ tool: 'claude-cli', on: true, way: 'switch', target: { kind: 'mcp', name: 'tracker-api', tool: 'claude-cli', install: kitInstall } }] },
  ];
  const focused: Profile = { ...profile('Focused coding', ['skill:keep', 'skill:bench-runner', trackerW]), tools: without('pi-cli'), out: {} };
  return { live, plugs, focused, offKeys };
}

test('One count, said the same everywhere: each row in one group (Turns on, Still loads, Turns off, Out of Pi), the header line and the menu count the groups, and the card and Switch’s words count Turns off without the two that still load, said apart', () => {
  const { live, plugs, focused } = walkFocused();
  const listed = listedChanges(focused, live, plugs);
  assert.deepEqual([listed.on, listed.still, listed.off, listed.retooled].map(group => group.length), [1, 2, 19, 1]);
  assert.deepEqual(listed.still, [{ id: 'agent:sql-reviewer', said: 'Still loads in Copilot CLI, through doc-kit' }, { id: triageW, said: 'Still loads in Claude Code' }],
    'his own says the plugin it loads through; a plugin’s own row leaves its plugin to its tag');
  assert.equal(listed.off.some(change => change.id === 'agent:sql-reviewer'), false, 'each row in one group');
  const words = switchPreview(focused, live, plugs);
  const card = 'Switching turns 1 item on and 19 off; 2 still load through a plugin, across Claude Code and Copilot CLI. 1 item out of Pi';
  assert.deepEqual([words.line, words.menu, words.card, words.tip, words.forecast], ['Turns on 1 · Still loads 2 · Turns off 19 · Out of Pi 1', 'Turns on 1 · Still loads 2 · Turns off 19 · Out of Pi 1', card, undefined, undefined]);
  assert.equal(`Switching ${switchSaid(focused, live, plugs)}`, card, 'Switch’s title and the card say the same');
  assert.deepEqual([...listed.stillMap].map(([id, entry]) => [id, entry.place, entry.text]), [
    ['agent:sql-reviewer', 'in Copilot CLI, through doc-kit', 'sql-reviewer still loads through doc-kit in Copilot CLI'],
    [triageW, 'in Claude Code, through issue-tracker', 'triage stays on in Claude Code through issue-tracker']]);
});

test('Only still-loading items: the switch is offered, and its words say they go where Central Knot writes them and still load', () => {
  const { live, plugs, offKeys } = walkFocused();
  const only = profile('Only', ['skill:keep', ...offKeys.map(key => `skill:${key}`), trackerW]);
  assert.deepEqual([switchSaid(only, live, plugs), switchOffer(only, live, plugs, true).offered, switchPreview(only, live, plugs).line],
    ['turns 2 items off where Central Knot writes them; they still load through a plugin, across Claude Code and Copilot CLI', true, 'Still loads 2']);
  const one = profile('One', ['skill:keep', ...offKeys.map(key => `skill:${key}`), trackerW, triageW]);
  assert.equal(switchPreview(one, live, plugs).card, 'Switching turns 1 item off where Central Knot writes it; it still loads through a plugin, in Copilot CLI');
});

test('The place an item still loads: its tools, and how where every tool loads it one way; a plugin’s own row leaves out its plugin; one the switch turns on somewhere is on there after switching', () => {
  const keep: LiveItem = { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] };
  const own = (key: string, loadsElsewhere: LiveItem['loadsElsewhere']): LiveItem => ({ id: `skill:${key}`, kind: 'skill', key, name: key, on: true, except: [], loadsElsewhere });
  const shared = own('legacy-deploy', ['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'].map(tool => ({ tool: tool as HarnessId, way: 'shared' as const })));
  const mixed = own('mixed', [{ tool: 'claude-cli', way: 'plugin', plugin: 'kit' }, { tool: 'codex-cli', way: 'shared' }]);
  const map = listedChanges(profile('Keep', ['skill:keep']), [keep, shared, mixed], []).stillMap;
  assert.deepEqual([map.get(shared.id)?.place, map.get(mixed.id)?.place],
    ['in Copilot CLI, Codex, Pi and OpenCode, from the shared skills folder', 'in Claude Code and Codex']);
  // A plugin's skill placed alone in Codex and Pi, off in Pi: a switch for Codex alone turns it on in Pi and off in Codex, so it is a
  // Turns on row, its place on in Pi after switching.
  const turning: PluginLive = { id: 'plugin:skill:kit@team/triage', kind: 'skill', name: 'triage', plugin: 'kit', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } }, { tool: 'pi-cli', on: false, way: 'switch', target: { libraryKey: 'triage-pi' } }] };
  const plugs = [{ id: turning.id, on: ['pi-cli' as const], off: ['codex-cli' as const], held: [] }];
  const both = listedChanges(profile('Keep', ['skill:keep']), [keep], [turning], undefined, plugs);
  assert.deepEqual([both.on.map(change => change.id), both.still, both.stillMap.get(turning.id)?.place], [[turning.id], [], 'on in Pi after switching']);
});

test('Still loads reads the copies there: a placed copy deleted by hand keeps nothing on, and his item through a plugin still loads where the switch leaves that plugin’s item alone', () => {
  const keep: LiveItem = { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] };
  const gonePi: PluginLive = { id: 'plugin:skill:kit@team/triage', kind: 'skill', name: 'triage', plugin: 'kit', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } }, { tool: 'pi-cli', on: true, way: 'switch', gone: true, target: { libraryKey: 'triage-pi' } }] };
  // A profile for Codex alone leaves Pi's copy as it is: there, but on and gone (deleted by hand since), it keeps nothing on.
  const codexOnly: Profile = { ...profile('Keep', ['skill:keep']), tools: ['codex-cli'] };
  const present: PluginLive = { ...gonePi, copies: gonePi.copies.map(copy => ({ ...copy, gone: undefined })) };
  assert.deepEqual([listedChanges(codexOnly, [keep], [present]).still.map(change => change.said), listedChanges(codexOnly, [keep], [gonePi]).still],
    [['Still loads in Pi'], []], 'Pi’s copy is gone: nothing still loads it');
  const through = 'plugin:skill:kit@team/notes';
  const notes: LiveItem = { id: 'skill:notes', kind: 'skill', key: 'notes', name: 'notes', on: true, except: [],
    loadsElsewhere: [{ tool: 'claude-cli', way: 'plugin', through, plugin: 'kit' }, { tool: 'copilot-cli', way: 'plugin', through, plugin: 'kit' }] };
  assert.deepEqual(keptOn(notes, [{ id: through, on: [], off: ['claude-cli'] }]), { tools: ['copilot-cli'], how: 'plugin', plugin: 'kit' },
    'the switch turns kit’s notes off in Claude Code only: Copilot CLI’s still loads his');
});

test('An item a switch turns on in one tool and off in another is one row, counted once among those it turns on, the card saying both ways', () => {
  const issuesPart = { kind: 'mcp' as const, name: 'issues', description: '' };
  const copilotMine = { ...row('issues'), copies: { 'copilot-cli': { folder: 'issues' } } } as unknown as LibraryFacts;
  const bothWays = docsHome([docsIn('copilot-cli', { items: [issuesPart], serversOff: ['issues'] }), docsIn('codex-cli', { items: [issuesPart] })], [], [['mcp', 'issues', true]], [copilotMine]);
  const mine = profile('Mine', ['mcp:issues'], true), words = switchPreview(mine, homeItems(bothWays), pluginLive(bothWays));
  assert.deepEqual([allTurns(switchPlan(mine, homeItems(bothWays)), pluginPlan(mine, pluginLive(bothWays))).off.length, words.line, words.card, words.menu === words.card],
    [0, 'Turns on 1', 'Switching turns 1 item on; issues turns on in Copilot CLI and off in Codex', true]);
});

test('Apply’s forecast names what it changes where four or fewer rows change, each group its head and its names; else none', () => {
  const mk = (key: string, on: boolean): LiveItem => ({ id: `skill:${key}`, kind: 'skill', key, name: key, on, except: [] });
  const changed = (items: string[], live: LiveItem[]) => switchPreview(profile('Focused coding', items), live, [], 'Applying').forecast;
  assert.equal(changed(['skill:keep', 'skill:a11y-check'], [mk('keep', true), mk('a11y-check', false)]), 'Turns on a11y-check');
  assert.equal(changed(['skill:keep', 'skill:a11y-check'], [mk('keep', true), mk('a11y-check', false), mk('csv-report', true)]), 'Turns on a11y-check · Turns off csv-report');
  assert.equal(changed(['skill:keep', 'skill:a11y-check'], [mk('keep', true), mk('a11y-check', false), ...['a', 'b', 'c', 'd'].map(key => mk(key, true))]), undefined);
});

test('The result says what the switch did with those that still load counted apart and named, from the view read after it: one to three by name, four or more by where', () => {
  const { live } = walkFocused();
  const none = { on: 0, off: 0 };
  assert.equal(switchDidWords({ on: [{ id: 'skill:bench-runner' }], off: [...live.slice(2).map(item => ({ id: item.id })), { id: triageW }], retooled: [{ wasExcept: [], nowExcept: ['pi-cli'] }] }, none,
    [{ id: 'agent:sql-reviewer', name: 'sql-reviewer', tools: ['copilot-cli'] }, { id: triageW, name: 'triage', tools: ['claude-cli'] }]),
  '1 item turned on and 19 turned off; 2 still load (sql-reviewer in Copilot CLI, triage in Claude Code). 1 item now out of Pi');
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((key, at) => ({ id: `skill:${key}`, name: key, tools: [at % 2 ? 'claude-cli' : 'pi-cli'] as HarnessId[] }));
  assert.equal(switchDidWords({ on: [], off: [...six, { id: 'skill:z' }] }, none, six), '1 item turned off; 6 still load across Claude Code and Pi');
  assert.equal(switchDidWords({ on: [], off: six.slice(0, 2) }, none, six.slice(0, 2)), '2 items turned off where Central Knot writes them; they still load (a in Pi, b in Claude Code)');
  assert.equal(switchDidWords({ on: [{ id: 'skill:x' }], off: [] }, { on: 0, off: 1 }, []), '1 item turned on. 1 plugin turned off in Claude Code');
});

test('The result of a real switch counts those it turned off that still load apart, by name and where, from the home read after it', async () => {
  const { box, made, preview, result } = await kitHome({ shared: ['s1'] });
  try {
    await put(box, 'codex-cli', { 'SKILL.md': skillText('The plain skill.', 'plain') }, [], 'plain');
    await applySkills(box.context, box.tools, [{ key: 'plain', on: true, except: [] }]);
    const quiet = await made('Quiet', ['skill:keep', kitId('skill', 'triage')]);
    assert.equal(await preview('Quiet'), 'Switching turns 1 item off; 2 still load across Claude Code and Codex');
    assert.equal(await result(quiet), '1 item turned off; 2 still load (triage in Claude Code, s1 in Codex)');
  } finally { await box.cleanup(); }
});

// ---------- The frame and the rows (Profiles redesign, step 2) ----------

/** Walk 21's Focused coding once switched to, in use: keep and bench-runner on (out of Pi), the rest off; sql-reviewer still loads through doc-kit in Copilot CLI, and triage comes on in Claude Code with tracker-api. */
function walkInUse() {
  const { live, plugs, focused } = walkFocused();
  const ticked = (id: string) => focused.items.includes(id);
  const after = live.map(item => ({ ...item, on: ticked(item.id), except: ticked(item.id) ? ['pi-cli'] as HarnessId[] : [] }));
  const plugsAfter: PluginLive[] = [{ ...plugs[0]!, copies: [plugs[0]!.copies[0]!, { ...plugs[0]!.copies[1]!, on: false }] }, plugs[1]!];
  return { live: after, plugs: plugsAfter, focused };
}

test('An in-use profile says only how many it leaves out still load: Still loads N, else nothing; the menu In use, with it; its (?) names one to three, else counts where; the native card stays', () => {
  const { live, plugs, focused } = walkInUse();
  assert.equal(inUse([focused], live, plugs).length, 1, 'in use');
  const two = switchPreview(focused, live, plugs);
  assert.deepEqual([two.line, two.menu, two.tip], ['Still loads 2', 'In use · Still loads 2',
    'sql-reviewer still loads through doc-kit in Copilot CLI; triage stays on in Claude Code through issue-tracker.']);
  assert.match(two.card, /^In use · 3 items on, 1 more on in Claude Code with its plugin, the other 20 off wherever they can be switched$/, 'the native menus’ card as before');
  // An unticked skill a tool reads from the shared skills folder, and a plugin’s agent Copilot CLI can’t switch alone: each once.
  const helper: InstalledPlugin = { tool: 'copilot-cli', plugin: 'release-helper', marketName: 'team', listed: true, items: [{ kind: 'agent', name: 'reviewer', description: '' }] };
  const reviewer: PluginLive = { id: 'plugin:agent:release-helper@team/reviewer', kind: 'agent', name: 'reviewer', plugin: 'release-helper', marketName: 'team',
    copies: [{ tool: 'copilot-cli', on: true, way: 'stays', target: { kind: 'agent', name: 'reviewer', tool: 'copilot-cli', install: helper } }] };
  const shared: LiveItem = { id: 'skill:s1', kind: 'skill', key: 's1', name: 's1', on: false, except: [], loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] };
  const four = switchPreview(focused, [...live, shared], [...plugs, reviewer]);
  assert.deepEqual([four.line, four.menu, four.tip], ['Still loads 4', 'In use · Still loads 4', '4 still load across Claude Code, Copilot CLI and Codex.']);
  const three = switchPreview(focused, [...live, shared], plugs);
  assert.equal(three.tip, 'sql-reviewer still loads through doc-kit in Copilot CLI; s1 still loads from the shared skills folder, in Codex; triage stays on in Claude Code through issue-tracker.');
  // An older profile leaves plugin items as they are: none of theirs is counted.
  const older = { ...focused, switchesPluginItems: false };
  assert.deepEqual([switchPreview(older, [...live, shared], [...plugs, reviewer]).line, switchPreview(older, [...live, shared], [...plugs, reviewer]).menu], ['Still loads 2', 'In use · Still loads 2']);
  // Nothing left out still loads: no words at all, and no (?).
  const plain = switchPreview(profile('Plain', ['skill:a']), [{ id: 'skill:a', kind: 'skill', key: 'a', name: 'a', on: true, except: [] }, { id: 'skill:b', kind: 'skill', key: 'b', name: 'b', on: false, except: [] }], []);
  assert.deepEqual([plain.line, plain.menu, plain.tip, plain.card], ['', 'In use', undefined, 'In use · 1 item on, the other 1 off wherever they can be switched']);
});

test('A row turning on names the tools its own choice leaves it out of, and one the profile’s Tools leave out only where no Out of link names it', () => {
  const library = libraryOf([['skill', 'bench', false], ['skill', 'keep', true]]);
  const live = liveItems(library, new Set());
  const noCodex: Profile = { ...profile('Focused', ['skill:bench', 'skill:keep']), tools: without('codex-cli'), out: {} };
  assert.deepEqual([listedChanges(noCodex, live, []).on, listedChanges(noCodex, live, []).retoolHead], [[{ id: 'skill:bench', said: 'Turns on' }], 'Out of Codex'],
    'keep stays on out of Codex: the link names Codex once');
  // Only bench: keep turns off, no item’s tools alone change, and no link names Codex, so the row does.
  assert.deepEqual(listedChanges({ ...noCodex, items: ['skill:bench'] }, live, []).on, [{ id: 'skill:bench', said: 'Turns on, not in Codex' }], 'no link names it');
  // keep leaves Codex and comes back in Pi: Row C’s link says Changes tools, not Out of Codex, so bench still names Codex.
  const mixedLive = live.map(item => (item.id === 'skill:keep' ? { ...item, except: ['pi-cli'] as HarnessId[] } : item));
  assert.deepEqual([listedChanges(noCodex, mixedLive, []).retoolHead, listedChanges(noCodex, mixedLive, []).on],
    ['Changes tools', [{ id: 'skill:bench', said: 'Turns on, not in Codex' }]], 'Changes tools link names no tool, so bench does');
  assert.deepEqual(listedChanges({ ...noCodex, out: { 'skill:bench': ['pi-cli'] } }, live, []).on, [{ id: 'skill:bench', said: 'Turns on, not in Pi' }], 'its own Tools leave out Pi');
  assert.deepEqual(listedChanges(profile('Plain', ['skill:bench', 'skill:keep']), live.map(item => ({ ...item, except: item.id === 'skill:bench' ? ['codex-cli'] as HarnessId[] : [] })), []).on,
    [{ id: 'skill:bench', said: 'Turns on, not in Codex' }], 'the Library’s keep-out, for a profile with neither field');
});

test('Found’s line says what it holds and how many: Found, not added N, the matches while Find has text; its hover as before', () => {
  const ofKinds = (...kinds: ItemKind[]): Pick<FoundEntry, 'kind'>[] => kinds.map(kind => ({ kind }));
  assert.deepEqual(leftOutWords(ofKinds('skill', 'mcp')), { line: 'Found, not added 2',
    title: '1 skill and 1 MCP server in your tools aren’t in Central Knot yet. Open to add them to Central Knot before ticking in a profile.' });
  assert.deepEqual(leftOutWords(ofKinds('skill'), { find: 'draft', total: 5 }), { line: 'Found, not added 1',
    title: '1 skill matching “draft” isn’t in Central Knot yet (5 total). Open to add it to Central Knot before ticking in a profile.' });
});

test('leftLoading and stillLoadMap use prospective wording when kept.turnsOn is true, alongside already-on present wording', () => {
  const mkPlugin = (off: boolean, withCodex = false): PluginLive[] => {
    const install: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', listed: true, off,
      items: [{ kind: 'skill', name: 'release-notes', description: '' }, { kind: 'skill', name: 'changelog-check', description: '' }],
    };
    return [
      { id: 'plugin:skill:release-helper@team/release-notes', kind: 'skill', name: 'release-notes', plugin: 'release-helper', marketName: 'team',
        copies: [{ tool: 'claude-cli', on: !off, way: 'whole', target: { kind: 'skill', name: 'release-notes', tool: 'claude-cli', install } }] },
      { id: 'plugin:skill:release-helper@team/changelog-check', kind: 'skill', name: 'changelog-check', plugin: 'release-helper', marketName: 'team',
        copies: [
          { tool: 'claude-cli', on: !off, way: 'whole', target: { kind: 'skill', name: 'changelog-check', tool: 'claude-cli', install } },
          ...(withCodex ? [{ tool: 'codex-cli' as const, on: true, way: 'switch' as const, target: { libraryKey: 'changelog-codex' } }] : []),
        ] },
    ];
  };
  const notesId = 'plugin:skill:release-helper@team/release-notes', checkId = 'plugin:skill:release-helper@team/changelog-check';
  const prof = profile('Release', [notesId]);
  // Plugin currently off in Claude Code: unticked sibling comes on through the plugin (never "stays on").
  const offPlugs = mkPlugin(true), offPlan = pluginPlan(prof, offPlugs), offEntry = leftLoading(prof, [], offPlugs, offPlan).get(checkId);
  assert.deepEqual([offEntry?.kept.turnsOn, offEntry?.text], [true, 'changelog-check comes on in Claude Code through release-helper']);
  // Same when also turning off in Codex (stillLoadMap entry carries prospective wording too).
  const mixedPlugs = mkPlugin(true, true), mixedPlan = pluginPlan(prof, mixedPlugs), mixedEntry = stillLoadMap(prof, [], mixedPlugs, undefined, mixedPlan).get(checkId);
  assert.deepEqual([mixedEntry?.kept.turnsOn, mixedEntry?.text], [true, 'changelog-check comes on in Claude Code through release-helper']);
  // Plugin already on in Claude Code: unticked sibling stays on through the plugin.
  const onPlugs = mkPlugin(false), onPlan = pluginPlan(prof, onPlugs), onEntry = leftLoading(prof, [], onPlugs, onPlan).get(checkId);
  assert.deepEqual([onEntry?.kept.turnsOn, onEntry?.text], [undefined, 'changelog-check stays on in Claude Code through release-helper']);
  // Placed-alone copy turning on in Pi while turning off in Codex: prospective wording without "through <plugin>".
  const placed: PluginLive = { id: 'plugin:skill:issue-tracker@team/triage', kind: 'skill', name: 'triage', plugin: 'issue-tracker', marketName: 'team',
    copies: [
      { tool: 'codex-cli', on: true, way: 'switch', target: { libraryKey: 'triage-codex' } },
      { tool: 'pi-cli', on: false, way: 'switch', target: { libraryKey: 'triage-pi' } },
    ] };
  const placedPlan = [{ id: placed.id, on: ['pi-cli' as const], off: ['codex-cli' as const], held: [] }];
  assert.equal(stillLoadMap(profile('Empty', []), [], [placed], undefined, placedPlan).get(placed.id)?.text, 'triage comes on in Pi');
});

test('W23 unified Still loads: Changes, menu, settled banner and active header agree across acted and contextual residuals without inventing turns', () => {
  const { live, plugs, focused, offKeys } = walkFocused();
  const relInstall: InstalledPlugin = { tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'release-check', description: '' }, { kind: 'skill', name: 'changelog-check', description: '' }, { kind: 'skill', name: 'release-notes', description: '' }] };
  const relId = (name: string) => `plugin:skill:release-helper@team/${name}`;
  const relPlugs: PluginLive[] = ['release-check', 'changelog-check', 'release-notes'].map(name => ({
    id: relId(name), kind: 'skill', name, plugin: 'release-helper', marketName: 'team',
    copies: [{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name, tool: 'claude-cli', install: relInstall } }],
  }));
  const allPlugs = [...plugs, ...relPlugs];
  const docAgentId = 'plugin:agent:doc-kit@team/sql-reviewer';
  const focusedRel: Profile = { ...focused, items: [...focused.items, relId('release-check'), docAgentId] };
  const listed = listedChanges(focusedRel, live, allPlugs);
  assert.deepEqual([listed.on.length, listed.still.map(c => [c.id, !!c.context]), listed.off.length, listed.retooled.length], [
    1,
    [['agent:sql-reviewer', false], [relId('changelog-check'), true], [relId('release-notes'), true], [triageW, false]],
    19, 1,
  ]);
  assert.deepEqual([listed.stillMap.get(triageW)?.offIn, listed.stillMap.get(relId('changelog-check'))?.offIn],
    ['off in Codex; still in Claude Code (through issue-tracker)', '']);
  const preview = switchPreview(focusedRel, live, allPlugs);
  const expectedCard = 'Switching turns 1 item on and 19 off; 4 still load through a plugin, across Claude Code and Copilot CLI. 1 item out of Pi';
  assert.deepEqual([preview.line, preview.menu, preview.card],
    ['Turns on 1 · Still loads 4 · Turns off 19 · Out of Pi 1', 'Turns on 1 · Still loads 4 · Turns off 19 · Out of Pi 1', expectedCard]);

  // Settled home after switch: banner (switchDid) and active header (leftLoading) agree on the exact same 4 residuals.
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const docInstall: InstalledPlugin = { tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', listed: true,
    items: [{ kind: 'agent', name: 'sql-reviewer', description: '' }] };
  const kitClaude: InstalledPlugin = { tool: 'claude-cli', plugin: ISSUES, marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }] };
  const kitCodex: InstalledPlugin = { tool: 'codex-cli', plugin: ISSUES, marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }], skillsOff: ['triage'] };
  const settledHome = {
    pluginItems: [kitClaude, kitCodex, relInstall, docInstall],
    profiles: { profiles: [focusedRel], plugins: [] },
    skills: { tools, items: [], library: Object.fromEntries([
      ['keep', { ...newItem('keep', 'keep'), on: true, except: ['pi-cli'] }],
      ['bench-runner', { ...newItem('bench-runner', 'bench-runner'), on: true, except: ['pi-cli'] }],
      ...offKeys.map(key => [key, { ...newItem(key, key), on: false }]),
    ]) },
    mcp: { tools, items: [], library: {} },
    agents: { tools, items: [{ key: 'sql-reviewer', name: 'sql-reviewer', description: '', on: false, except: [], cannot: {}, edited: [], copies: {},
      plugin: { 'copilot-cli': { plugin: 'doc-kit', name: 'sql-reviewer' } } }],
      library: { 'sql-reviewer': { ...newItem('sql-reviewer', 'sql-reviewer'), on: false } } },
  } as unknown as PluginHome;
  const settledEntry: NonNullable<HistoryEvent['profile']> = {
    toId: focusedRel.id, toName: focusedRel.name,
    on: [{ id: 'skill:bench-runner', name: 'bench-runner' }],
    off: [...offKeys.map(key => ({ id: `skill:${key}`, name: key })), { id: 'agent:sql-reviewer', name: 'sql-reviewer' }],
    plugins: [{ id: triageW, name: 'triage', tool: 'codex-cli', on: false }],
    except: [{ id: 'skill:keep', name: 'keep', wasExcept: [], nowExcept: ['pi-cli'] }],
  };
  assert.equal(switchDid(settledEntry, settledHome),
    '1 item turned on and 19 turned off; 4 still load across Claude Code and Copilot CLI. 1 item now out of Pi');
  const activePreview = switchPreview(focusedRel, homeItems(settledHome), pluginLive(settledHome));
  assert.deepEqual([activePreview.line, activePreview.menu], ['Still loads 4', 'In use · Still loads 4']);
  // Deleted toId falls back to event-only residuals.
  assert.equal(switchDid({ ...settledEntry, toId: 'deleted-id' }, settledHome),
    '1 item turned on and 19 turned off; 2 still load (sql-reviewer in Copilot CLI, triage in Claude Code). 1 item now out of Pi');

  // Already-off Library item with stale copiesIn never invents kept.off / offIn.
  const staleOff: LiveItem = { id: 'skill:stale', kind: 'skill', key: 'stale', name: 'stale', on: false, except: [],
    copiesIn: ['claude-cli'], loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] };
  assert.deepEqual([keptOn(staleOff).off, leftLoading(profile('Keep', ['skill:keep']), [staleOff], []).get(staleOff.id)?.offIn], [undefined, '']);

  // Contextual-only residuals never enable Switch or populate Changes (in-use or wholly held).
  const keepOn: LiveItem = { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] };
  const inUseProf = profile('InUse', ['skill:keep']);
  assert.deepEqual([listedChanges(inUseProf, [keepOn, staleOff], []).still, switchSaid(inUseProf, [keepOn, staleOff], []), switchOffer(inUseProf, [keepOn, staleOff], [], true).offered],
    [[], '', false]);
  const heldPlug: PluginLive = { id: 'plugin:skill:docs@team/pdf', kind: 'skill', name: 'pdf', plugin: 'docs', marketName: 'team',
    copies: [{ tool: 'codex-cli', on: false, way: 'plugin-off', why: 'docs is off in Codex.', target: { libraryKey: 'pdf' } }] };
  const heldProf = profile('Held', ['skill:keep', heldPlug.id]);
  assert.deepEqual([listedChanges(heldProf, [keepOn, staleOff], [heldPlug]).still, switchOffer(heldProf, [keepOn, staleOff], [heldPlug], true).offered,
    statusMenuRows([heldProf], { inUse: [], changed: heldProf, canSwitchBack: false, name: 'Held · changed' }, [keepOn, staleOff], [heldPlug], true).map(r => r.kind)],
  [[], false, ['changed-heading', 'way-past', 'see-changes']]);

  // Keep-out-only and whole-plugin-only actions append contextual residuals truthfully without inventing turn-offs.
  const retoolOnly: Profile = { ...profile('NoPi', ['skill:keep']), tools: without('pi-cli'), out: {} };
  assert.deepEqual([listedChanges(retoolOnly, [keepOn, staleOff], []).still.map(c => c.id), switchSaid(retoolOnly, [keepOn, staleOff], [])],
    [['skill:stale'], '1 item out of Pi; 1 still loads from the shared skills folder, in Codex']);
  const wholeOnlyHome = docsHome([{ tool: 'claude-cli', plugin: 'tracker', marketName: 'team-tools', listed: true, items: [{ kind: 'mcp', name: 's', description: '' }], serversOff: ['s'] }], [], [['skill', 'keep', true], ['skill', 'stale', false]]);
  const wholeOnlyLive: LiveItem[] = [keepOn, staleOff], wholeOnlyPlugs = pluginLive(wholeOnlyHome);
  assert.deepEqual([listedChanges(inUseProf, wholeOnlyLive, wholeOnlyPlugs).still.map(c => c.id), switchSaid(inUseProf, wholeOnlyLive, wholeOnlyPlugs)],
    [['skill:stale'], 'turns 1 plugin off in Claude Code; 1 still loads from the shared skills folder, in Codex']);

  // Mixed acted + contextual with no other turns: turn count comes from acted only, residual count from all.
  const mixedProf = profile('Mixed', ['skill:keep', ...offKeys.map(k => `skill:${k}`), trackerW, relId('release-check')]);
  assert.equal(switchSaid(mixedProf, live, allPlugs),
    'turns 2 items off where Central Knot writes them; 4 still load through a plugin, across Claude Code and Copilot CLI');

  // Legacy switchesPluginItems: false excludes plugin residuals while keeping own items loading via a plugin.
  const legacyProf: Profile = { ...focusedRel, switchesPluginItems: false };
  assert.deepEqual(listedChanges(legacyProf, live, allPlugs).still.map(c => c.id), ['agent:sql-reviewer']);
  assert.equal(switchDid({ ...settledEntry, toId: legacyProf.id, plugins: [] },
    { ...settledHome, profiles: { profiles: [legacyProf], plugins: [] } }),
  '1 item turned on and 19 turned off; 1 still loads (sql-reviewer in Copilot CLI). 1 item now out of Pi');

  // Explicit parity exception: newly loaded Claude Code sibling stays in Turns on and is not double-counted in switchDid.
  const writeSkill = (name: string) => ({ kind: 'skill' as const, name, description: '' });
  const writingInstall: InstalledPlugin = { tool: 'claude-cli', plugin: 'writing-kit', marketName: 'team-tools', listed: true, items: [writeSkill('write'), writeSkill('brainstorm')] };
  const writingProf = profile('Writing', ['plugin:skill:writing-kit@team-tools/write']);
  const writingHome = { ...docsHome([writingInstall]), profiles: { profiles: [writingProf], plugins: [] } } as unknown as PluginHome;
  assert.equal(switchDid({
    toId: writingProf.id, toName: writingProf.name,
    plugins: [{ id: 'plugin:skill:writing-kit@team-tools/write', name: 'write', tool: 'claude-cli', on: true },
      { id: 'plugin:skill:writing-kit@team-tools/brainstorm', name: 'brainstorm', tool: 'claude-cli', on: true, along: true }],
    wholeSteps: [{ source: '', marketName: 'team-tools', plugin: 'writing-kit', tool: 'claude-cli', action: 'plugin-on' }],
  }, writingHome), '2 items turned on. 1 plugin turned on in Claude Code');

  // Wholly failed switch (empty entry) with contextual residual returns '' (never invents turns).
  assert.equal(switchDid({ toId: focusedRel.id, toName: focusedRel.name, on: [], off: [], plugins: [] }, settledHome), '');
});

test('W23 R1-1: switchPreview keeps action summary when all listed rows are contextual', () => {
  const keepOn: LiveItem = { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] };
  const staleOff: LiveItem = { id: 'skill:stale', kind: 'skill', key: 'stale', name: 'stale', on: false, except: [],
    loadsElsewhere: [{ tool: 'codex-cli', way: 'shared' }] };
  // Whole-plugin-only + contextual Still loads keeps the whole-plugin action beside Still loads 1.
  const wholeOnlyHome = docsHome([{ tool: 'claude-cli', plugin: 'tracker', marketName: 'team-tools', listed: true,
    items: [{ kind: 'mcp', name: 's', description: '' }], serversOff: ['s'] }], [], [['skill', 'keep', true], ['skill', 'stale', false]]);
  const wholePreview = switchPreview(profile('Mine', ['skill:keep']), [keepOn, staleOff], pluginLive(wholeOnlyHome));
  assert.deepEqual([wholePreview.line, wholePreview.menu, wholePreview.action],
    ['Switching turns 1 plugin off · Still loads 1', 'Switching turns 1 plugin off in Claude Code · Still loads 1', 'Switching turns 1 plugin off']);

  // Legacy same-name Copilot CLI server + contextual Still loads keeps "Switching turns 1 plugin item on" beside Still loads 1.
  const issuesPart = { kind: 'mcp' as const, name: 'issues', description: '' };
  const copilotMine = { ...row('issues'), copies: { 'copilot-cli': { folder: 'issues' } } } as unknown as LibraryFacts;
  const legacyHome = docsHome([docsIn('copilot-cli', { items: [issuesPart], serversOff: ['issues'] })], [], [['mcp', 'issues', true], ['skill', 'stale', false]], [copilotMine]);
  const legacyLive: LiveItem[] = [...homeItems(legacyHome).filter(item => item.id !== 'skill:stale'), staleOff];
  const legacyPreview = switchPreview(profile('Legacy', ['mcp:issues'], false), legacyLive, pluginLive(legacyHome));
  assert.deepEqual([legacyPreview.line, legacyPreview.action, legacyPreview.menu === legacyPreview.card, legacyPreview.forecast],
    ['Switching turns 1 plugin item on · Still loads 1', 'Switching turns 1 plugin item on', true,
      'Switching turns 1 plugin item on · Still loads stale. Plugin items stay as they are, except the plugin’s “issues” turns on in Copilot CLI (same name as yours).']);
});

test('W23 R1-4: stillNamed shares identical tool suffixes across 2–3 items while preserving distinct tools', () => {
  const none = { on: 0, off: 0 };
  const claude = (name: string) => ({ id: `skill:${name}`, name, tools: ['claude-cli'] as HarnessId[] });
  assert.equal(switchDidWords({ on: [{ id: 'skill:x' }], off: [] }, none, [claude('triage'), claude('changelog-check'), claude('release-notes')]),
    '1 item turned on; 3 still load (triage, changelog-check and release-notes in Claude Code)');
  assert.equal(switchDidWords({ on: [{ id: 'skill:x' }], off: [] }, none,
    [{ id: 'skill:a', name: 'a', tools: ['codex-cli', 'claude-cli'] }, { id: 'skill:b', name: 'b', tools: ['claude-cli', 'codex-cli'] }]),
  '1 item turned on; 2 still load (a and b in Claude Code and Codex)');
  assert.equal(switchDidWords({ on: [{ id: 'skill:x' }], off: [] }, none,
    [claude('a'), { id: 'skill:b', name: 'b', tools: ['codex-cli'] }]),
  '1 item turned on; 2 still load (a in Claude Code, b in Codex)');
});

test('An unticked passive plugin copy already represented by a live Library row is omitted from listedPlugins, Still loads, preview and settled switchDid, while saved ticks stay editable', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const docAgentId = 'plugin:agent:doc-kit@ck-test-market/sql-reviewer';
  const relId = (name: string) => `plugin:skill:release-helper@ck-test-market/${name}`;
  const docInstall: InstalledPlugin = {
    tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
    items: [{ kind: 'agent', name: 'sql-reviewer', description: 'Reviews SQL.' }],
  };
  const relInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'release-helper', marketName: 'ck-test-market', listed: true,
    items: [
      { kind: 'skill', name: 'release-check', description: '' },
      { kind: 'skill', name: 'changelog-check', description: '' },
      { kind: 'skill', name: 'release-notes', description: '' },
    ],
  };
  const live: LiveItem[] = [
    { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [], managed: tools },
    { id: 'skill:bench-runner', kind: 'skill', key: 'bench-runner', name: 'bench-runner', on: false, except: [], managed: tools },
    { id: 'skill:other', kind: 'skill', key: 'other', name: 'other', on: true, except: [], managed: tools },
    {
      id: 'agent:sql-reviewer', kind: 'agent', key: 'sql-reviewer', name: 'sql-reviewer', on: true, except: [], managed: tools,
      copiesIn: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'],
      loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', through: docAgentId, plugin: 'doc-kit' }],
    },
  ];
  const plugs: PluginLive[] = [
    {
      id: docAgentId, kind: 'agent', name: 'sql-reviewer', plugin: 'doc-kit', marketName: 'ck-test-market',
      copies: [{ tool: 'copilot-cli', on: true, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }],
    },
    ...['release-check', 'changelog-check', 'release-notes'].map((name): PluginLive => ({
      id: relId(name), kind: 'skill', name, plugin: 'release-helper', marketName: 'ck-test-market',
      copies: [{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name, tool: 'claude-cli', install: relInstall } }],
    })),
  ];

  // Everyday ticks the Library agent (and all release-helper skills), not doc-kit's passive twin: 0 Still loads and accurate "other N" card.
  const everyday = profile('Everyday', ['skill:keep', 'skill:other', 'agent:sql-reviewer', relId('release-check'), relId('changelog-check'), relId('release-notes')]);
  assert.deepEqual(ids(listedPlugins(everyday, plugs, live)), [relId('changelog-check'), relId('release-check'), relId('release-notes')]);
  assert.equal(inUse([everyday], live, plugs).length, 1);
  assert.equal(leftLoading(everyday, live, plugs).size, 0);
  const everydayPreview = switchPreview(everyday, live, plugs);
  assert.deepEqual([everydayPreview.line, everydayPreview.menu, everydayPreview.tip, everydayPreview.card],
    ['', 'In use', undefined, 'In use · 6 items on, the other 1 off wherever they can be switched']);

  // Focused coding leaves sql-reviewer unticked: single sql-reviewer row and Still loads 3 (not 4) across Changes, stillLoadMap and preview.
  const focused = profile('Focused coding', ['skill:keep', 'skill:bench-runner', relId('release-check')]);
  const listed = listedChanges(focused, live, plugs);
  assert.deepEqual(listed.still.map(each => each.id), ['agent:sql-reviewer', relId('changelog-check'), relId('release-notes')]);
  assert.equal(stillLoadMap(focused, live, plugs).has(docAgentId), false);
  assert.deepEqual([listed.stillMap.get('agent:sql-reviewer')?.said, listed.stillMap.get('agent:sql-reviewer')?.offIn],
    ['Still loads in Copilot CLI, through doc-kit', 'off in Claude Code, Codex, Pi and OpenCode; still in Copilot CLI (through doc-kit)']);
  const focusedPreview = switchPreview(focused, live, plugs);
  assert.deepEqual([focusedPreview.line, focusedPreview.menu, focusedPreview.card], [
    'Turns on 1 · Still loads 3 · Turns off 1',
    'Turns on 1 · Still loads 3 · Turns off 1',
    'Switching turns 1 item on and 1 off; 3 still load through a plugin, across Claude Code and Copilot CLI',
  ]);

  // Settled post-switch homes with real matching marketplace on agents facts: switchDid and active preview agree on 3 for Focused coding and 0 for Everyday.
  const settledHome = (sqlOn: boolean, profilesList: Profile[]): PluginHome => ({
    pluginItems: [relInstall, docInstall],
    profiles: { profiles: profilesList, plugins: [] },
    skills: {
      tools, items: [],
      library: {
        keep: { ...newItem('keep', 'keep'), on: true },
        'bench-runner': { ...newItem('bench-runner', 'bench-runner'), on: !sqlOn },
        other: { ...newItem('other', 'other'), on: sqlOn },
      },
    },
    mcp: { tools, items: [], library: {} },
    agents: {
      tools,
      items: [{
        key: 'sql-reviewer', name: 'sql-reviewer', description: 'Reviews SQL.', on: sqlOn, except: [], cannot: {}, edited: [],
        copies: sqlOn ? { 'claude-cli': { hash: 'h1' }, 'codex-cli': { hash: 'h1' }, 'pi-cli': { hash: 'h1' }, 'opencode-cli': { hash: 'h1' } } : {},
        plugin: { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'ck-test-market', name: 'sql-reviewer' } },
      }],
      library: { 'sql-reviewer': { ...newItem('sql-reviewer', 'sql-reviewer'), on: sqlOn } },
    },
  } as unknown as PluginHome);

  const afterFocused = settledHome(false, [everyday, focused]);
  const focusedEntry: NonNullable<HistoryEvent['profile']> = {
    toId: focused.id, toName: focused.name,
    on: [{ id: 'skill:bench-runner', name: 'bench-runner' }],
    off: [{ id: 'skill:other', name: 'other' }, { id: 'agent:sql-reviewer', name: 'sql-reviewer' }],
    plugins: [],
  };
  assert.equal(switchDid(focusedEntry, afterFocused),
    '1 item turned on and 1 turned off; 3 still load (sql-reviewer in Copilot CLI, changelog-check in Claude Code, release-notes in Claude Code)');
  const activeFocusedPreview = switchPreview(focused, homeItems(afterFocused), pluginLive(afterFocused));
  assert.deepEqual([activeFocusedPreview.line, activeFocusedPreview.menu], ['Still loads 3', 'In use · Still loads 3']);

  // Switching back to Everyday (agent:sql-reviewer now On, docAgentId unticked): stillAfter uses full post-switch live list, so 0 residuals.
  const afterEveryday = settledHome(true, [everyday, focused]);
  const everydayEntry: NonNullable<HistoryEvent['profile']> = {
    toId: everyday.id, toName: everyday.name,
    on: [{ id: 'skill:other', name: 'other' }, { id: 'agent:sql-reviewer', name: 'sql-reviewer' }],
    off: [{ id: 'skill:bench-runner', name: 'bench-runner' }],
    plugins: [],
  };
  assert.equal(switchDid(everydayEntry, afterEveryday), '2 items turned on and 1 turned off');
  const activeEverydayPreview = switchPreview(everyday, homeItems(afterEveryday), pluginLive(afterEveryday));
  assert.deepEqual([activeEverydayPreview.line, activeEverydayPreview.menu], ['', 'In use']);

  // Saved explicit plugin tick stays visible and switchable (even when it is the profile's only ticked ID); switchesPluginItems: false keeps omitting all plugins.
  const onlyTicked = profile('OnlyTicked', [docAgentId]);
  assert.equal(listedPlugins(onlyTicked, plugs, live).some(item => item.id === docAgentId), true);
  assert.deepEqual([namedCount(onlyTicked, live, plugs), switchable(onlyTicked, live, plugs)], [1, true]);
  const legacy = profile('Legacy', ['skill:keep'], false);
  assert.deepEqual(listedPlugins(legacy, plugs, live), []);
  assert.deepEqual([...leftLoading(legacy, live, plugs).keys()], ['agent:sql-reviewer']);
});

test('Counterexamples stay listed in listedPlugins: switchable, Claude Code whole, inactive/gone, empty, partially covered or non-matching plugin items are never folded', () => {
  const docId = 'plugin:agent:doc-kit@ck-test-market/sql-reviewer';
  const docInstall: InstalledPlugin = {
    tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
    items: [{ kind: 'agent', name: 'sql-reviewer', description: '' }],
  };
  const claudeInstallObj: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }],
  };
  const baseProf = profile('Work', ['skill:keep']);
  const liveWith = (loadsElsewhere: LiveItem['loadsElsewhere']): LiveItem[] => [
    { id: 'skill:keep', kind: 'skill', key: 'keep', name: 'keep', on: true, except: [] },
    { id: 'agent:sql-reviewer', kind: 'agent', key: 'sql-reviewer', name: 'sql-reviewer', on: true, except: [], loadsElsewhere },
  ];
  const coveredLive = liveWith([{ tool: 'copilot-cli', way: 'plugin', through: docId, plugin: 'doc-kit' }]);
  const plugWith = (copies: PluginCopy[], id = docId, kind: ItemKind = 'agent'): PluginLive => ({
    id, kind, name: kind === 'skill' ? 'triage' : 'sql-reviewer', plugin: 'doc-kit', marketName: 'ck-test-market', copies,
  });

  // 1. way: 'switch' stays listed even when covered by loadsElsewhere.
  const switchablePlug = plugWith([{ tool: 'copilot-cli', on: true, way: 'switch', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  assert.deepEqual(ids(listedPlugins(baseProf, [switchablePlug], coveredLive)), [docId]);

  // 2. way: 'whole' (Claude Code) stays listed even when covered by loadsElsewhere.
  const wholeId = 'plugin:skill:doc-kit@ck-test-market/triage';
  const wholePlug = plugWith([{ tool: 'claude-cli', on: true, way: 'whole', target: { kind: 'skill', name: 'triage', tool: 'claude-cli', install: claudeInstallObj } }], wholeId, 'skill');
  assert.deepEqual(ids(listedPlugins(baseProf, [wholePlug], liveWith([{ tool: 'claude-cli', way: 'plugin', through: wholeId, plugin: 'doc-kit' }]))), [wholeId]);

  // 3. Non-active, gone, held, plugin-off, unread, or empty copies stay listed.
  const offStays = plugWith([{ tool: 'copilot-cli', on: false, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  const goneStays = plugWith([{ tool: 'copilot-cli', on: true, gone: true, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  const heldPlug = plugWith([{ tool: 'copilot-cli', on: true, way: 'held', why: 'locked', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  const pluginOffPlug = plugWith([{ tool: 'copilot-cli', on: false, way: 'plugin-off', why: 'off', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  const unreadPlug = plugWith([{ tool: 'copilot-cli', on: false, way: 'unread', why: 'bad', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  const emptyPlug = plugWith([]);
  for (const candidate of [offStays, goneStays, heldPlug, pluginOffPlug, unreadPlug, emptyPlug]) {
    assert.deepEqual(ids(listedPlugins(baseProf, [candidate], coveredLive)), [docId]);
  }

  // 4. Multi-copy plugin where one copy is uncovered or split across two different Library rows stays listed.
  const twoCopies = plugWith([
    { tool: 'copilot-cli', on: true, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } },
    { tool: 'codex-cli', on: true, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'codex-cli', install: { ...docInstall, tool: 'codex-cli' } } },
  ]);
  assert.deepEqual(ids(listedPlugins(baseProf, [twoCopies], coveredLive)), [docId], 'second copy uncovered');
  const splitLive: LiveItem[] = [
    { id: 'agent:sql-a', kind: 'agent', key: 'sql-a', name: 'sql-a', on: true, except: [], loadsElsewhere: [{ tool: 'copilot-cli', way: 'plugin', through: docId, plugin: 'doc-kit' }] },
    { id: 'agent:sql-b', kind: 'agent', key: 'sql-b', name: 'sql-b', on: true, except: [], loadsElsewhere: [{ tool: 'codex-cli', way: 'plugin', through: docId, plugin: 'doc-kit' }] },
  ];
  assert.deepEqual(ids(listedPlugins(baseProf, [twoCopies], splitLive)), [docId], 'coverage split across two rows');
  const singleCoveringBoth: LiveItem[] = [{
    id: 'agent:sql-reviewer', kind: 'agent', key: 'sql-reviewer', name: 'sql-reviewer', on: true, except: [],
    loadsElsewhere: [
      { tool: 'copilot-cli', way: 'plugin', through: docId, plugin: 'doc-kit' },
      { tool: 'codex-cli', way: 'plugin', through: docId, plugin: 'doc-kit' },
    ],
  }];
  assert.deepEqual(ids(listedPlugins(baseProf, [twoCopies], singleCoveringBoth)), [], 'single Library row covers every passive copy');

  // 5. Missing through, wrong way, different marketplace/edition through, or no Library row all keep the plugin row listed.
  const passive = plugWith([{ tool: 'copilot-cli', on: true, way: 'stays', target: { kind: 'agent', name: 'sql-reviewer', tool: 'copilot-cli', install: docInstall } }]);
  for (const liveCase of [
    liveWith([{ tool: 'copilot-cli', way: 'plugin', plugin: 'doc-kit' }]),
    liveWith([{ tool: 'copilot-cli', way: 'shared', through: docId, plugin: 'doc-kit' }]),
    liveWith([{ tool: 'copilot-cli', way: 'plugin', through: 'plugin:agent:doc-kit@other-market/sql-reviewer', plugin: 'doc-kit' }]),
    liveWith([{ tool: 'codex-cli', way: 'plugin', through: docId, plugin: 'doc-kit' }]),
    [],
  ]) {
    assert.deepEqual(ids(listedPlugins(baseProf, [passive], liveCase)), [docId]);
  }
});
