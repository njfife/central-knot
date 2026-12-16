// First setup as worked examples on real files in temp homes (src/everything.ts, src/setupcounts.ts, library.ts latestCopy): the
// one question, asked once per home; what Yes does, and its one Undo in History, with that Undo's Restore; which copy is the
// latest; the walkthrough of the copies that differ, left half way; the one Undo meeting later changes; and Yes with Automatic
// sync off, a profile in use and a tool left out. Each background pass here is main.ts's (`background`, every kind in turn),
// the only pass Synchronize everything takes found items in. The page's own part (the question's place, the walkthrough's band)
// is scripts/e2e.mjs firstSetupFlow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { agentsView, applyAgents } from '../src/agents.ts';
import { everythingEntryAction, setSyncEverything, undoAdded } from '../src/everything.ts';
import { readHistory, replaceHistory } from '../src/history.ts';
import { entriesNow, everythingAction, everythingDone, everythingPlan, everythingSentence, libraryAction, libraryEntry } from '../src/historyactions.ts';
import { rowClicks } from '../src/libraryrow.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import { asksNow, latestDone, setupSummary, takenOutEarlier, waitingForChoice, walkPlace, whatYesDoes, type Waiting } from '../src/setupcounts.ts';
import { newRecord, readRecord, remember, saveRecord, syncGate, writeAccess, type ShareContext } from '../src/share.ts';
import { partsRecordPath } from '../src/partsmigrate.ts';
import { applySkills, restoreSkill, skillKind, skillsView } from '../src/skills.ts';
import { takeOver } from '../src/skilltakeover.ts';
import { restoreAll } from '../src/librarypass.ts';
import { chooseTools } from '../src/toolchoice.ts';
import { inUse, liveItems } from '../src/profileplan.ts';
import { readLibraries, readProfiles, saveProfile, switchProfile } from '../src/profiles.ts';
import type { Change, HarnessId, HistoryEvent, HomeView, LibraryFacts, LibraryView } from '../src/types.ts';
import { slashPath } from './wincompat.ts';

const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
const skillRoot = { 'claude-cli': '.claude/skills', 'copilot-cli': '.copilot/skills', 'codex-cli': '.codex/skills' } as Record<HarnessId, string>;
const SHARED = '.agents/skills';
const mcpFile = { 'claude-cli': '.claude.json', 'copilot-cli': '.copilot/mcp-config.json', 'codex-cli': '.codex/config.toml' } as Record<HarnessId, string>;

async function sandbox() {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-first-setup-')));
  const home = join(base, 'home');
  for (const folder of [...Object.values(skillRoot), SHARED, '.claude/agents', '.copilot/agents', '.codex/agents']) await mkdir(join(home, folder), { recursive: true });
  const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  return { base, home, context, cleanup: () => rm(base, { recursive: true, force: true }) };
}
type Box = Awaited<ReturnType<typeof sandbox>>;

const skill = (name: string, body = 'Take notes.') => `---\nname: ${name}\ndescription: ${name} things.\n---\n\n${body}\n`;
/** A skill's folder in `root` (a tool's skills folder, or ~/.agents/skills), last changed at `at` (ms) where given. */
async function putSkill(box: Box, root: string, name: string, body?: string, at?: number) {
  const folder = join(box.home, root, name);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'SKILL.md'), skill(name, body));
  if (at !== undefined) { const when = new Date(at); await utimes(join(folder, 'SKILL.md'), when, when); await utimes(folder, when, when); }
}
async function putServers(box: Box, tool: HarnessId, servers: Record<string, unknown>) {
  const toml = Object.entries(servers).map(([name, server]) => `[mcp_servers.${name}]\ncommand = "${(server as { command: string }).command}"\nargs = ${JSON.stringify((server as { args?: string[] }).args ?? [])}\n`).join('\n');
  await mkdir(join(box.home, mcpFile[tool], '..'), { recursive: true });
  await writeFile(join(box.home, mcpFile[tool]), tool === 'codex-cli' ? toml : `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`);
}

/** main.ts's pass of the whole home, every kind in turn (the background pass, or Sync once). */
async function background(box: Box, managed = tools) {
  const whole = { background: true } as const;
  return [await applySkills(box.context, managed, [], whole), await applyServers(box.context, managed, [], whole), await applyAgents(box.context, managed, [], whole)];
}
/** The home as main.ts's view gives it to the page (types.ts HomeView), in the parts first setup reads. */
async function homeView(box: Box, managed = tools): Promise<HomeView> {
  const { record } = await readRecord(box.home);
  return { sync: { managed, present: tools, writes: {}, access: await writeAccess(box.context), gate: await syncGate(box.context), caughtUp: [], syncEverything: record?.syncEverything },
    skills: await skillsView(box.context, managed), mcp: await serversView(box.context, managed), agents: await agentsView(box.context, managed) } as unknown as HomeView;
}
/** Every file in the home but Central Knot's own store, with its bytes: what "byte for byte" compares. */
async function filesIn(box: Box): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const walk = async (folder: string) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name), rel = slashPath(relative(box.home, path));
      if (entry.isDirectory()) { if (rel !== '.central-knot') await walk(path); }
      else if (entry.isSymbolicLink()) found[rel] = `link:${await readlink(path)}`;
      else found[rel] = (await readFile(path)).toString('base64');
    }
  };
  await walk(box.home);
  return found;
}
const history = (box: Box) => readHistory(box.context);
const switchesOn = async (box: Box) => (await history(box)).filter(event => event.kind === 'everything' && event.everything?.ruleOn && !event.everything.undo);
/** Each entry's item and what the tools hold of it now, as History's page decides its actions (historyactions.ts entriesNow). */
const entryItems = async (box: Box, managed = tools) => entriesNow(await homeView(box, managed));
const rowOf = (view: LibraryView, key: string) => view.items.find(item => item.key === key)!;
const pageRow = (fact: LibraryFacts) => ({ key: fact.key, name: fact.name, hashes: Object.fromEntries(Object.entries(fact.copies).map(([tool, copy]) => [tool, copy!.hash])), plan: fact.plan, takeInAnswers: fact.takeInAnswers });
/** The copy question's click for one tool's copy (libraryrow.ts rowClicks.on, `use`), as the row shows it now. */
const choose = (view: LibraryView, key: string, tool: HarnessId): Change => rowClicks.on(pageRow(rowOf(view, key)), undefined, tool);
const recordOf = async (box: Box) => (await readRecord(box.home)).record;

// ---------- The question, asked once per home ----------

test('A new home is asked: Yes switches the rule on with one History entry, and the home is not asked again', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    assert.equal(asksNow(await homeView(box)), 'question');
    assert.equal((await setSyncEverything(box.context, true, true)).stopped, undefined);
    assert.deepEqual([(await recordOf(box))?.syncEverything, asksNow(await homeView(box)), (await switchesOn(box)).length, (await switchesOn(box))[0]?.item], [true, undefined, 1, 'Add found items automatically']);
    // Asked again from a page read before the answer (a second window): refused, and nothing changes.
    assert.match((await setSyncEverything(box.context, false, true)).stopped ?? '', /This home was asked already\. The ‘Add found items automatically’ setting is on\. You can change it in Settings under This home\./);
    assert.deepEqual([(await recordOf(box))?.syncEverything, (await history(box)).length], [true, 1]);
  } finally { await box.cleanup(); }
});

test('Yes counts only the kinds whose records let the pass run', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['codex-cli'], 'notes');
    await putServers(box, 'claude-cli', { docs: { command: 'docs' } });
    const view = await homeView(box);
    view.skills.gate = { state: 'stopped', reason: 'The skills record is damaged.' };
    assert.deepEqual(whatYesDoes(view), { takes: 1, to: tools.filter(tool => tool !== 'claude-cli'), choosing: 0 });
  } finally { await box.cleanup(); }
});

test('whatYesDoes omits a tool that already provides a folded Found item through an installed plugin', async () => {
  const box = await sandbox();
  try {
    await putServers(box, 'copilot-cli', { issues: { command: 'npx', args: ['-y', 'issues-mcp'] } });
    const pluginPath = join(box.home, '.claude/plugins/cache/team/issue-kit/1.0.0');
    await mkdir(join(pluginPath, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginPath, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'issue-kit', version: '1.0.0' }));
    await writeFile(join(pluginPath, '.mcp.json'), JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['-y', 'issues-mcp'] } } }));
    await mkdir(join(box.home, '.claude/plugins'), { recursive: true });
    await writeFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'issue-kit@team': [{ scope: 'user', installPath: pluginPath, version: '1.0.0' }] } }));
    const view = await homeView(box);
    assert.equal(view.mcp.items.find(item => item.key === 'issues')?.plugin?.['claude-cli']?.plugin, 'issue-kit');
    assert.deepEqual(whatYesDoes(view), { takes: 1, to: ['codex-cli'], choosing: 0 }, 'Claude Code already provides issues via plugin so only Codex receives a written copy');
  } finally { await box.cleanup(); }
});

test('No stores the rule off with no History entry and changes no file; the home is not asked again, and Settings can still switch it on', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await putServers(box, 'claude-cli', { docs: { command: 'npx' } });
    const before = await filesIn(box);
    assert.deepEqual(await setSyncEverything(box.context, false, true), {});
    await background(box);
    assert.deepEqual([await filesIn(box), (await recordOf(box))?.syncEverything, await history(box), asksNow(await homeView(box))], [before, false, [], undefined]);
    // The Settings row's switch is the way back: switching it on then is a switch-on entry, with its one Undo.
    assert.equal((await setSyncEverything(box.context, true)).stopped, undefined);
    assert.equal((await switchesOn(box)).length, 1);
  } finally { await box.cleanup(); }
});

test('A home from before this step, with items On and the rule never answered, is asked once; No changes no file; a home whose rule was chosen in Settings is not asked', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await applySkills(box.context, tools, [rowClicks.on(pageRow(rowOf(await skillsView(box.context, tools), 'notes')), undefined)]);
    await putSkill(box, skillRoot['codex-cli'], 'tidy');
    assert.equal((await recordOf(box))?.syncEverything, undefined, 'the first click made the record and left the rule unanswered');
    // A restart between the question and the answer: nothing is kept but the record, so it is asked again.
    assert.equal(asksNow(await homeView(box)), 'question');
    assert.equal(asksNow(await homeView(box)), 'question');
    const before = await filesIn(box);
    await setSyncEverything(box.context, false, true);
    await background(box);
    assert.deepEqual([await filesIn(box), asksNow(await homeView(box))], [before, undefined]);
    const chosen = await sandbox();
    try {
      await setSyncEverything(chosen.context, true);
      assert.equal(asksNow(await homeView(chosen)), undefined);
    } finally { await chosen.cleanup(); }
  } finally { await box.cleanup(); }
});

test('Not asked where nothing may be written: a preview-only home, one with no tool managed; Resume first where the home waits for it', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    // This build's record, but no memory of it: Resume first.
    await saveRecord(box.home, newRecord(box.context));
    assert.equal(asksNow(await homeView(box)), 'resume');
    assert.match((await setSyncEverything(box.context, true, true)).stopped ?? '', /no memory of it/);
    await remember(box.context, (await recordOf(box))!.generation);
    assert.equal(asksNow(await homeView(box)), 'question', 'asked once resumed');
    // With no tool managed the Overview points to Harnesses instead; a home that reaches the real one is preview only.
    assert.equal(asksNow(await homeView(box, [])), undefined);
    const preview = { ...(await homeView(box)) };
    preview.sync = { ...preview.sync, access: { allowed: false, reason: 'Preview only.' } };
    assert.equal(asksNow(preview), undefined);
    // A tool's Manage switch turned in a home with no record makes the record and leaves the rule unanswered (step 5a).
    const fresh = await sandbox();
    try {
      await chooseTools(fresh.context, 'codex-cli', false);
      assert.deepEqual([(await recordOf(fresh))?.leftOut, asksNow(await homeView(fresh, ['claude-cli', 'copilot-cli']))], [['codex-cli'], 'question']);
    } finally { await fresh.cleanup(); }
  } finally { await box.cleanup(); }
});

// ---------- Yes, its one Undo, and that Undo's Restore ----------

/**
 * A home like the owner's: 44 found skills, 38 of them in ~/.agents/skills (which Copilot CLI and Codex read, Claude Code not), 7 of
 * those with Claude Code's own copy that differs, 6 in Claude Code alone; a server whose Claude Code and Codex entries differ; and
 * two servers in a form Central Knot can't take.
 */
async function ownersHome(box: Box) {
  const shared = Array.from({ length: 38 }, (_, index) => `shared-${String(index).padStart(2, '0')}`);
  for (const name of shared) await putSkill(box, SHARED, name, 'From the shared folder.', 1_000_000);
  const differing = shared.slice(0, 7);
  for (const name of differing) await putSkill(box, skillRoot['claude-cli'], name, 'Claude Code’s own.', 2_000_000);
  const own = Array.from({ length: 6 }, (_, index) => `own-${index}`);
  for (const name of own) await putSkill(box, skillRoot['claude-cli'], name);
  await putServers(box, 'claude-cli', { docs: { command: 'npx', args: ['docs'] }, odd: 42 });
  await putServers(box, 'codex-cli', { docs: { command: 'npx', args: ['docs', '--v2'] } });
  await mkdir(join(box.home, '.copilot'), { recursive: true });
  await writeFile(join(box.home, mcpFile['copilot-cli']), `${JSON.stringify({ mcpServers: { strange: 'yes' } }, null, 2)}\n`);
  return { shared, differing, own };
}

test('Yes in a home like the owner’s: only new files are written, nothing there changes, the 8 wait; the one Undo puts every tool file back byte for byte with the rule off; its Restore brings it all back', async () => {
  const box = await sandbox();
  try {
    const { differing, own } = await ownersHome(box);
    const before = await filesIn(box);
    // What the question says, counted from the look the pass uses.
    const asked = whatYesDoes(await homeView(box));
    assert.deepEqual(asked, { takes: 37, to: tools, choosing: 8 });
    assert.deepEqual(waitingForChoice(await homeView(box)).map(item => item.key), [...differing, 'docs']);
    await setSyncEverything(box.context, true, true);
    await background(box);
    const afterYes = await filesIn(box);
    for (const [path, bytes] of Object.entries(before)) assert.equal(afterYes[path], bytes, `${path} is as it was`);
    const added = Object.keys(afterYes).filter(path => !(path in before)).sort();
    assert.equal(added.length, 31 + 12, 'Claude Code gets the 31 shared skills it lacks; Copilot CLI and Codex the 6 of Claude Code’s own');
    assert.ok(added.every(path => /^\.claude\/skills\/shared-|^\.(copilot|codex)\/skills\/own-/.test(path)));
    const view = await homeView(box);
    assert.deepEqual([waitingForChoice(view).length, whatYesDoes(view).takes, Object.keys(view.skills.library).length], [8, 0, 37]);
    assert.deepEqual(own.map(name => view.skills.library[name]?.on), own.map(() => true));

    // The one Undo: every take-in by its own Undo; each tool file back as it was before Yes, byte for byte; the rule off.
    const [switchOn] = await switchesOn(box);
    const offered = everythingAction(switchOn, await history(box), await entryItems(box, tools));
    assert.deepEqual(offered, { label: 'Undo', help: 'Turn off ‘Add found items automatically’ and take back the 37 items it took in since, each tool they were found in keeping its own' });
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(await filesIn(box), before);
    assert.deepEqual([(await recordOf(box))?.syncEverything, asksNow(await homeView(box))], [false, undefined]);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual([undo.everything?.undo?.itemUndos.length, undo.everything?.undo?.left, everythingSentence(undo).text],
      [37, [], 'Undone: switched off. 37 items are out of Central Knot; each tool they were found in keeps its own.']);
    assert.equal((await history(box)).find(event => event.id === switchOn.id)?.undoneBy, undo.id);
    // Each take-in is marked undone by the entry its own Undo made, as History shows it ("Undone"), and those are what it took back.
    const takeIns = (await history(box)).filter(event => event.cause === 'sync-everything');
    assert.deepEqual([takeIns.length, takeIns.map(event => event.undoneBy).sort()], [37, [...undo.everything!.undo!.itemUndos].sort()]);
    // A pass after it takes nothing back in: each is a tombstone the rule leaves (Add, or Restore, brings it back).
    await background(box);
    assert.deepEqual(await filesIn(box), before);

    // Its Restore: the rule on again, and each item back by its own Restore.
    assert.equal(everythingAction(undo, await history(box), await entryItems(box, tools))?.label, 'Restore');
    const restored = await everythingEntryAction(box.context, tools, undo.id);
    assert.equal(restored.stopped, undefined);
    assert.deepEqual([await filesIn(box), (await recordOf(box))?.syncEverything], [afterYes, true]);
    assert.equal(everythingAction(undo, await history(box), await entryItems(box, tools)), undefined, 'used');
    assert.deepEqual(Object.values((await homeView(box)).skills.library).filter(item => item.on && !item.deleted).length, 37);
  } finally { await box.cleanup(); }
});

// ---------- Which copy is the latest ----------

/** One of the owner's seven: Claude Code's own copy, edited after the copy every other tool reads from ~/.agents/skills. */
async function sharedAndOwn(box: Box) {
  await putSkill(box, SHARED, 'review', 'From the shared folder.', 1_000_000);
  await putSkill(box, skillRoot['claude-cli'], 'review', 'Claude Code’s own, edited later.', 2_000_000);
  return { shared: await readFile(join(box.home, SHARED, 'review/SKILL.md'), 'utf8'), own: await readFile(join(box.home, skillRoot['claude-cli'], 'review/SKILL.md'), 'utf8') };
}

test('The owner’s seven, choosing the tool’s own copy (the latest): it becomes the item; ~/.agents/skills is not Central Knot’s to write, so Copilot CLI and Codex go on reading the shared copy, as their lines say', async () => {
  const box = await sandbox();
  try {
    const { shared, own } = await sharedAndOwn(box);
    const view = await skillsView(box.context, tools);
    const [waiting] = waitingForChoice(await homeView(box));
    assert.deepEqual(waiting, { kind: 'skills', key: 'review', name: 'review', latest: { tool: 'claude-cli', hash: rowOf(view, 'review').copies['claude-cli']!.hash } });
    await applySkills(box.context, tools, [choose(view, 'review', 'claude-cli')]);
    const after = await skillsView(box.context, tools), row = rowOf(after, 'review');
    assert.deepEqual([await readFile(join(box.home, SHARED, 'review/SKILL.md'), 'utf8'), await readFile(join(box.home, skillRoot['claude-cli'], 'review/SKILL.md'), 'utf8')], [shared, own]);
    assert.deepEqual([after.library.review.on, after.library.review.hash === row.copies['claude-cli']?.hash], [true, true]);
    assert.deepEqual(Object.keys(row.anotherWay ?? {}).sort(), ['codex-cli', 'copilot-cli'], 'they have it another way: the shared copy, not the one chosen');
    assert.deepEqual(await readdir(join(box.home, skillRoot['codex-cli'])), [], 'nothing of Central Knot’s goes where a tool has it another way');
  } finally { await box.cleanup(); }
});

test('The owner’s seven, choosing the shared copy: Claude Code’s own copy is written over with it, kept as a version first; ~/.agents/skills is not written', async () => {
  const box = await sandbox();
  try {
    const { shared, own } = await sharedAndOwn(box);
    const view = await skillsView(box.context, tools), ownHash = rowOf(view, 'review').copies['claude-cli']!.hash;
    await applySkills(box.context, tools, [choose(view, 'review', 'codex-cli')]);
    const after = await skillsView(box.context, tools);
    assert.deepEqual([await readFile(join(box.home, SHARED, 'review/SKILL.md'), 'utf8'), await readFile(join(box.home, skillRoot['claude-cli'], 'review/SKILL.md'), 'utf8')], [shared, shared]);
    assert.ok(after.library.review.versions.some(version => version.hash === ownHash), `Claude Code’s own (“${own.trim().split('\n').at(-1)}”) is a version`);
    const chosen = (await history(box)).at(-1)!;
    assert.deepEqual([chosen.kind, chosen.losers.map(loser => loser.tool)], ['chosen', ['claude-cli']]);
    assert.equal(libraryAction(chosen, after.library.review, { managed: tools, pending: [] })?.label, 'Undo', 'its own Undo');
  } finally { await box.cleanup(); }
});

test('A copy that changes between the question and the click is refused, and asked again with the copies as they now are', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Older.', 1_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Newer.', 5_000_000);
    const shown = await skillsView(box.context, tools);
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Newer still.', 6_000_000);
    const refused = await applySkills(box.context, tools, [choose(shown, 'notes', 'codex-cli')]);
    assert.deepEqual(refused.results.map(result => [result.unchanged, result.chooseAgain]), [[true, true]]);
    assert.equal(await readFile(join(box.home, skillRoot['claude-cli'], 'notes/SKILL.md'), 'utf8'), skill('notes', 'Older.'));
    const now = await skillsView(box.context, tools), asks = rowOf(now, 'notes').takeInAnswers?.rule;
    assert.deepEqual(asks, { wait: 'choice', latest: rowOf(now, 'notes').copies['codex-cli']!.hash });
    await applySkills(box.context, tools, [choose(now, 'notes', 'codex-cli')]);
    assert.equal(await readFile(join(box.home, skillRoot['claude-cli'], 'notes/SKILL.md'), 'utf8'), skill('notes', 'Newer still.'));
  } finally { await box.cleanup(); }
});

test('No latest to preselect where the dates can’t tell: MCP entries (no time of their own), and two copies saved in the same second', async () => {
  const box = await sandbox();
  try {
    await putServers(box, 'claude-cli', { docs: { command: 'npx', args: ['docs'] } });
    await putServers(box, 'codex-cli', { docs: { command: 'npx', args: ['docs', '--v2'] } });
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'One.', 7_000_100);
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Two.', 7_000_900);
    const waiting = waitingForChoice(await homeView(box));
    assert.deepEqual(waiting.map(item => [item.key, item.latest]), [['notes', undefined], ['docs', undefined]]);
  } finally { await box.cleanup(); }
});

test('Two skill folders unpacked at one moment: their files’ own times tell the latest, for the question’s lines and button and for “Use the latest for the rest”', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Older.', 1_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Newer.', 5_000_000);
    // Claude Code's copy has a script in a folder of its own, which the unpacking made anew too: no folder's time is a file's.
    const scripts = join(box.home, skillRoot['claude-cli'], 'notes/scripts'), unpacked = new Date(9_000_000);
    await mkdir(scripts);
    await writeFile(join(scripts, 'run.sh'), 'echo notes\n');
    await utimes(join(scripts, 'run.sh'), new Date(1_000_000), new Date(1_000_000));
    for (const folder of [scripts, join(box.home, skillRoot['claude-cli'], 'notes'), join(box.home, skillRoot['codex-cli'], 'notes')]) await utimes(folder, unpacked, unpacked);
    const row = rowOf(await skillsView(box.context, tools), 'notes'), hashOf = (tool: HarnessId) => row.copies[tool]!.hash;
    assert.deepEqual(row.takeInAnswers?.click, { wait: 'choice', latest: hashOf('codex-cli'), datedByFiles: { [hashOf('claude-cli')]: 1_000_000, [hashOf('codex-cli')]: 5_000_000 } });
    assert.deepEqual(waitingForChoice(await homeView(box)).map(item => item.latest), [{ tool: 'codex-cli', hash: hashOf('codex-cli') }]);
  } finally { await box.cleanup(); }
});

// ---------- The walkthrough, left half way ----------

test('The walkthrough left half way: nothing is stored about where it was; what was chosen is in, the rest found and unchanged, through a background pass, a choice’s Undo and “Use the latest for the rest” with three that have no dates', async () => {
  const box = await sandbox();
  try {
    for (const [index, name] of ['alpha', 'beta', 'gamma', 'delta'].entries()) {
      await putSkill(box, skillRoot['claude-cli'], name, 'Older.', 1_000_000 + index);
      await putSkill(box, skillRoot['codex-cli'], name, 'Newer.', 9_000_000 + index);
    }
    for (const name of ['one', 'two', 'three']) {
      const servers = async (tool: HarnessId, args: string[]) => { const text = await readFile(join(box.home, mcpFile[tool]), 'utf8').catch(() => ''); await putServers(box, tool, { ...(tool === 'codex-cli' ? {} : JSON.parse(text || '{}').mcpServers), [name]: { command: 'npx', args } }); };
      await servers('claude-cli', [name]);
      await servers('copilot-cli', [name, '--other']);
    }
    await setSyncEverything(box.context, true, true);
    await background(box);
    const list = () => homeView(box).then(waitingForChoice);
    assert.deepEqual((await list()).map(item => [item.key, item.latest?.tool]), [['alpha', 'codex-cli'], ['beta', 'codex-cli'], ['delta', 'codex-cli'], ['gamma', 'codex-cli'], ['one', undefined], ['three', undefined], ['two', undefined]]);
    const untouched = await filesIn(box);
    // Two chosen, by the click their question's main button sends (the latest), then a background pass between two choices.
    for (const key of ['alpha', 'beta']) await applySkills(box.context, tools, [choose(await skillsView(box.context, tools), key, 'codex-cli')]);
    await background(box);
    assert.deepEqual((await list()).map(item => item.key), ['delta', 'gamma', 'one', 'three', 'two']);
    // The app quits: the record holds the answer and nothing about the walkthrough.
    assert.deepEqual(Object.keys((await recordOf(box))!).sort(), ['formatVersion', 'generation', 'owner', 'syncEverything']);
    // beta's own Undo in History while the walkthrough is open: found again, each tool with its own copy; the rule leaves it, so the
    // walkthrough doesn't ask it again, and its row still does (a click's answer waits for a choice).
    const betaChosen = (await history(box)).find(event => event.kind === 'chosen' && event.item === 'beta')!;
    await restoreSkill(box.context, tools, betaChosen.id);
    const beta = rowOf(await skillsView(box.context, tools), 'beta');
    assert.deepEqual([beta.takeInAnswers?.rule, 'wait' in beta.takeInAnswers!.click], [{ leave: 'deleted' }, true]);
    assert.equal((await filesIn(box))[`${skillRoot['claude-cli']}/beta/SKILL.md`], untouched[`${skillRoot['claude-cli']}/beta/SKILL.md`]);
    // "Use the latest for the rest": each item left with a latest gets the click its main button sends; the three servers, with no
    // dates to go by, are skipped and stay found with their copies as they were.
    const left = await list();
    for (const item of left.filter(each => each.latest)) await applySkills(box.context, tools, [rowClicks.on({ key: item.key, hashes: { [item.latest!.tool]: item.latest!.hash } }, undefined, item.latest!.tool)]);
    assert.deepEqual((await list()).map(item => item.key), ['one', 'three', 'two']);
    const now = await filesIn(box);
    for (const tool of ['claude-cli', 'copilot-cli', 'codex-cli'] as const) assert.equal(now[mcpFile[tool]], untouched[mcpFile[tool]], `${tool}’s MCP settings as they were`);
    assert.deepEqual((await history(box)).filter(event => event.kind === 'chosen' && !event.undoneBy).map(event => event.item), ['alpha', 'delta', 'gamma']);
  } finally { await box.cleanup(); }
});

test('The walkthrough leaves a plugin’s parts alone: a part’s name, waiting to be moved to the library, is no item it asks about, and its row says it waits', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['codex-cli'], 'kit-skill', 'The plugin’s.', 1_000_000);
    await putSkill(box, skillRoot['claude-cli'], 'kit-skill', 'Mine.', 9_000_000);
    await putSkill(box, skillRoot['claude-cli'], 'mine', 'Older.', 1_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'mine', 'Newer.', 9_000_000);
    await mkdir(join(box.home, '.central-knot'), { recursive: true });
    await writeFile(partsRecordPath(box.home), JSON.stringify({ installs: [{ source: 'example/market', marketName: 'market', plugin: 'kit', tool: 'codex-cli', at: '2026-11-13T09:00:00Z', digest: 'd', items: [{ kind: 'skill', name: 'kit-skill', hash: '' }] }] }));
    const view = await homeView(box);
    const kit = rowOf(view.skills, 'kit-skill');
    assert.deepEqual([waitingForChoice(view).map(item => item.key), kit.takeInAnswers!.click], [['mine'], { leave: 'no-copy' }]);
    assert.match(kit.unseen!['claude-cli']!, /waiting to be moved to the library/, 'his own copy of the name too');
    assert.equal(whatYesDoes(view).choosing, 1);
  } finally { await box.cleanup(); }
});

test('The walkthrough’s place: the first item not passed, its number among them all, and none once every item left was passed, though they still wait', () => {
  const review: Waiting = { kind: 'skills', key: 'review', name: 'review' }, docs: Waiting = { kind: 'mcp', key: 'docs', name: 'docs' };
  assert.deepEqual([walkPlace([review, docs], []).at, walkPlace([review, docs], ['skills:review']).number, walkPlace([review, docs], ['skills:review']).of], [review, 2, 2]);
  assert.equal(walkPlace([review, docs], ['skills:review', 'mcp:docs']).at, undefined);
});

test('“Use the latest for the rest” says what happened to each: taken in, skipped with no dates, changed meanwhile, or not chosen because its pass stopped', () => {
  const item = (key: string, kind: Waiting['kind'] = 'skills'): Waiting => ({ kind, key, name: key, latest: { tool: 'codex-cli', hash: key } });
  const [notes, review, plan] = [item('notes'), item('review'), item('plan', 'agents')], docs: Waiting = { kind: 'mcp', key: 'docs', name: 'docs' };
  const done = latestDone([notes, review, plan], [docs], [
    { kind: 'skills', result: { writes: 1, reloads: [], results: [{ item: 'review', outcome: 'held', unchanged: true, chooseAgain: true, message: 'The copy you chose changed since you chose it.' }] } },
    { kind: 'agents', result: { stopped: 'The sync record is damaged. Nothing was written or deleted. Put the record back, then try again.', results: [], writes: 0, reloads: [] } },
  ], [review, plan, docs]);
  assert.deepEqual(done, { warn: true, text: 'Used the latest copy for 1 item. Skipped 1 with no dates to go by (docs): it stays found, and its row asks which copy. '
    + 'review changed meanwhile, so it is asked again. plan wasn’t chosen: The sync record is damaged. Nothing was written or deleted. Put the record back, then try again.' });
});

// ---------- The one Undo meets later changes ----------

test('The one Undo after later changes: each take-in edited, turned Off, deleted or taken over since is left and named, as are two copies chosen; the rest go, a server found in Claude Code too, and no copy it says it leaves is removed', async () => {
  const box = await sandbox();
  try {
    for (const name of ['edited', 'offed', 'deleted', 'plain', 'other']) await putSkill(box, skillRoot['claude-cli'], name);
    await putSkill(box, SHARED, 'shared');
    await putServers(box, 'claude-cli', { docs: { command: 'npx', args: ['docs'] } });
    for (const name of ['first', 'second']) { await putSkill(box, skillRoot['claude-cli'], name, 'Mine.', 1_000_000); await putSkill(box, skillRoot['codex-cli'], name, 'Theirs.', 9_000_000); }
    await setSyncEverything(box.context, true, true);
    await background(box);
    const view = await skillsView(box.context, tools);
    // Since: one edited in a tool (the edit taken in), one turned Off, one deleted from Central Knot, the shared one taken over in
    // Codex, and two chosen in the walkthrough.
    await putSkill(box, skillRoot['copilot-cli'], 'edited', 'Edited in Copilot.');
    await background(box);
    await applySkills(box.context, tools, [{ ...rowClicks.off(pageRow(rowOf(view, 'offed')), view.library.offed) }]);
    await applySkills(box.context, tools, [{ ...rowClicks.remove(pageRow(rowOf(view, 'deleted')), view.library.deleted) }]);
    assert.equal((await takeOver(box.context, tools, 'shared', 'codex-cli')).stopped, undefined);
    for (const name of ['first', 'second']) await applySkills(box.context, tools, [choose(await skillsView(box.context, tools), name, 'codex-cli')]);
    const before = await filesIn(box);
    const [switchOn] = await switchesOn(box);
    const plan = everythingPlan(switchOn, await history(box), await entryItems(box));
    assert.deepEqual(plan.takeBack.map(event => event.item).sort(), ['docs', 'other', 'plain']);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.equal(everythingSentence(undo).text, 'Undone: switched off. 3 items are out of Central Knot; each tool they were found in keeps its own. Left in: '
      + 'deleted (deleted from Central Knot since), edited (changed since), offed (turned off since), shared (Central Knot now manages a copy where it was found) '
      + 'and first and second (you chose their copies: each has its own Undo).');
    const after = await filesIn(box), docsPut = ['.copilot/mcp-config.json', '.codex/config.toml'];
    for (const [path, bytes] of Object.entries(before)) {
      const gone = /^\.(copilot|codex)\/skills\/(plain|other)\//.test(path);
      if (docsPut.includes(path)) assert.doesNotMatch(Buffer.from(after[path] ?? '', 'base64').toString(), /docs/, `${path}: Central Knot’s docs goes`);
      else assert.equal(after[path], gone ? undefined : bytes, `${path}: ${gone ? 'Central Knot’s copy goes' : 'as it was'}`);
    }
    assert.deepEqual([after[`${skillRoot['claude-cli']}/plain/SKILL.md`], (await recordOf(box))?.syncEverything], [before[`${skillRoot['claude-cli']}/plain/SKILL.md`], false]);
  } finally { await box.cleanup(); }
});

test('A switch-on’s Undo after Settings switched the rule off and on again takes back only what it took in, and leaves the later switch as it is, with its own Undo', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'first');
    await setSyncEverything(box.context, true, true);
    await background(box);
    await setSyncEverything(box.context, false);
    await setSyncEverything(box.context, true);
    await putSkill(box, skillRoot['claude-cli'], 'second');
    await background(box);
    const [yes, again] = await switchesOn(box);
    await everythingEntryAction(box.context, tools, yes.id);
    const library = (await skillsView(box.context, tools)).library;
    assert.deepEqual([library.first.deleted !== undefined, library.second.on && !library.second.deleted, (await recordOf(box))?.syncEverything], [true, true, true]);
    const undo = (await history(box)).find(event => event.everything?.undo)!;
    assert.deepEqual([undo.everything?.undo?.switchedOff, everythingSentence(undo).text], [false, 'Undone: 1 item is out of Central Knot; each tool it was found in keeps its own.']);
    // The later switch-on still takes back what it took in since, and switches the rule off.
    assert.equal(everythingAction(again, await history(box), await entryItems(box, tools))?.help, 'Turn off ‘Add found items automatically’ and take back the 1 item it took in since, each tool it was found in keeping its own copy');
    // Refresh / background pass while the later switch stays On does NOT silently re-add `first` (its older-interval Undo had switchOff === false).
    await background(box);
    assert.equal((await skillsView(box.context, tools)).library.first.deleted !== undefined, true);
  } finally { await box.cleanup(); }
});

// ---------- The one Undo, and a take-in's own, leave what they promise to leave ----------
// A take-in is taken back only while every place it was found in still holds the copy it held then, in a tool still managed
// (historyactions.ts takeInHeld); anything else is left in and named, by the one Undo and by the take-in's own Undo alike.

/** The take-in's own Undo as History offers it now (its button's label), for the item as main reads it. */
const ownUndo = async (box: Box, key: string, managed = tools) => {
  const entry = (await history(box)).find(event => event.cause === 'sync-everything' && event.key === key)!;
  const about = await entryItems(box, managed);
  return libraryAction(entry, about(entry).item, about(entry).now)?.label;
};

test('A tool left out since, the only one the item was found in: the take-in is left in and named, so the person’s own copy is still there once the tool is managed again', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['copilot-cli'], 'notes', 'My own notes skill.');
    const own = await readFile(join(box.home, skillRoot['copilot-cli'], 'notes/SKILL.md'), 'utf8');
    await setSyncEverything(box.context, true, true);
    await background(box);
    await chooseTools(box.context, 'copilot-cli', false);
    const managed: HarnessId[] = ['claude-cli', 'codex-cli'];
    assert.notEqual(await ownUndo(box, 'notes', managed), 'Undo', 'its own Undo is not offered while Copilot CLI is left out');
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, managed, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual(undo.everything?.undo?.left, [{ item: 'notes', why: 'left-out' }]);
    await chooseTools(box.context, 'copilot-cli', true);
    await background(box);
    assert.equal(await readFile(join(box.home, skillRoot['copilot-cli'], 'notes/SKILL.md'), 'utf8'), own);
  } finally { await box.cleanup(); }
});

for (const edited of ['claude-cli', 'codex-cli'] as const) test(`A hand edit in ${edited} not taken in yet (Automatic sync off): the take-in is left in as changed, and no file is written over or removed`, async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    await putSkill(box, skillRoot[edited], 'notes', 'My newer edit.');
    const before = await filesIn(box);
    assert.notEqual(await ownUndo(box, 'notes'), 'Undo');
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual([undo.everything?.undo?.left, (await skillsView(box.context, tools)).library.notes.deleted, await filesIn(box)], [[{ item: 'notes', why: 'changed' }], undefined, before]);
  } finally { await box.cleanup(); }
});

test('The copy deleted by hand in the tool it was found in, not taken in yet (Automatic sync off): the take-in is left in as changed, and the Undo says nothing of a copy that is gone', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    await rm(join(box.home, skillRoot['claude-cli'], 'notes'), { recursive: true });
    const before = await filesIn(box);
    assert.notEqual(await ownUndo(box, 'notes'), 'Undo');
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual([undo.everything?.undo?.left, (await skillsView(box.context, tools)).library.notes.deleted, await filesIn(box)], [[{ item: 'notes', why: 'changed' }], undefined, before]);
  } finally { await box.cleanup(); }
});

test('After the one switch-off Undo, cleanly reversed take-ins return to ordinary Found eligibility: unchanged originals would be added again, differing ones wait for a copy choice, and removed items stay empty', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await putSkill(box, skillRoot['claude-cli'], 'plan');
    assert.deepEqual(takenOutEarlier(await homeView(box)), []);
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [switchOn] = await switchesOn(box);
    await everythingEntryAction(box.context, tools, switchOn.id);
    await putSkill(box, skillRoot['codex-cli'], 'plan', 'Plan another way.');
    const view = await homeView(box);
    assert.deepEqual([whatYesDoes(view).takes, waitingForChoice(view).map(item => item.key), takenOutEarlier(view)], [1, ['plan'], []]);
  } finally { await box.cleanup(); }
});

// ---------- An added line's own Undo on Settings (everything.ts undoAdded) ----------

test('An added line’s Undo takes back its take-ins of one kind in one pass, each tool it was found in keeping its own copy byte for byte; its Restore puts back just those deletions', async () => {
  const box = await sandbox();
  try {
    for (const [root, name] of [[skillRoot['claude-cli'], 'deploy'], [skillRoot['codex-cli'], 'lint'], [skillRoot['claude-cli'], 'other']]) await putSkill(box, root, name);
    await setSyncEverything(box.context, true, true);
    await background(box);
    const before = await filesIn(box), takeIns = (await history(box)).filter(event => event.cause === 'sync-everything' && event.key !== 'other').map(event => event.id);
    const undone = await undoAdded(box.context, tools, 'skills', takeIns, false);
    const after = await history(box), view = await homeView(box);
    // Each tool keeps its own copy (deploy Claude Code's, lint Codex's), byte for byte; the copies Central Knot put in go; nothing else changes.
    const kept = Object.fromEntries(Object.entries(before).filter(([path]) => !/skills\/(deploy|lint)\//.test(path) || /^\.claude\/skills\/deploy\/|^\.codex\/skills\/lint\//.test(path)));
    assert.deepEqual([undone.undid.map(each => each.id), undone.passed, await filesIn(box)], [takeIns, [], kept]);
    assert.deepEqual([undone.undid.map(each => after.find(event => event.id === each.by)?.kind), takeIns.map(id => after.find(event => event.id === id)?.undoneBy), takenOutEarlier(view).map(item => item.key)],
      [['deleted', 'deleted'], undone.undid.map(each => each.by), ['deploy', 'lint']]);
    // Its Restore: a Delete clicked since is no deletion of that Undo, and is passed over.
    await applySkills(box.context, tools, [{ key: 'other', on: true, except: [], seenOn: true, deleted: true }]);
    const clicked = (await history(box)).findLast(event => event.kind === 'deleted')!;
    const back = await undoAdded(box.context, tools, 'skills', [...undone.undid.map(each => each.by), clicked.id], true), library = (await skillsView(box.context, tools)).library;
    assert.deepEqual([back.undid.map(each => each.id), back.passed, ['deploy', 'lint', 'other'].map(key => !library[key].deleted)],
      [undone.undid.map(each => each.by), [{ id: clicked.id, why: 'changed' }], [true, true, false]]);
  } finally { await box.cleanup(); }
});

test('An added line’s Undo works its Undo out again in the pass: it takes back the sibling and passes over one edited since (never turning it off), one undone already and one History no longer has', async () => {
  const box = await sandbox();
  try {
    for (const name of ['deploy', 'edited', 'undone']) await putSkill(box, skillRoot['claude-cli'], name);
    await setSyncEverything(box.context, true, true);
    await background(box);
    const id = async (key: string) => (await history(box)).find(event => event.cause === 'sync-everything' && event.key === key)!.id;
    await restoreSkill(box.context, tools, await id('undone'));
    await putSkill(box, skillRoot['claude-cli'], 'edited', 'Edited by hand.');
    await background(box);
    const asked = [await id('deploy'), await id('edited'), await id('undone'), 'pruned-entry'];
    const done = await undoAdded(box.context, tools, 'skills', asked, false), library = (await skillsView(box.context, tools)).library;
    assert.deepEqual([done.undid.map(each => each.id), done.passed], [[asked[0]], [{ id: asked[1], why: 'changed' }, { id: asked[2], why: 'done' }, { id: 'pruned-entry', why: 'gone' }]]);
    assert.deepEqual([!!library.deploy.deleted, library.edited.on, await readFile(join(box.home, skillRoot['codex-cli'], 'edited/SKILL.md'), 'utf8')], [true, true, skill('edited', 'Edited by hand.')]);
  } finally { await box.cleanup(); }
});

test('Bulk copy choices’ Undo takes back chosen and converged found skills byte for byte into removed items, passes over edited and already-undone ones, and Restore puts back only what went', async () => {
  const box = await sandbox();
  try {
    for (const [index, name] of ['alpha', 'beta', 'gamma'].entries()) {
      await putSkill(box, skillRoot['claude-cli'], name, `${name} older.`, 1_000_000 + index * 2000);
      await putSkill(box, skillRoot['codex-cli'], name, `${name} newer.`, 9_000_000 + index * 2000);
    }
    // `same` had differing copies when shown, then converged to Codex's copy before the press (logged as on/found).
    await putSkill(box, skillRoot['claude-cli'], 'same', 'Converged copy.', 9_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'same', 'Converged copy.', 9_000_000);
    const before = await filesIn(box), view = await skillsView(box.context, tools);
    const changes = ['alpha', 'beta', 'gamma', 'same'].map(key => choose(view, key, 'codex-cli'));
    const chosen = await applySkills(box.context, tools, changes);
    const made = chosen.made ?? [];
    assert.equal(made.length, 4);
    const afterChoose = await filesIn(box);
    // Undoing all 4: files back byte for byte, all 4 now among removed items, History holds 4 deleted Undos.
    const undoneAll = await undoAdded(box.context, tools, 'skills', made, false, 'chosen');
    assert.deepEqual([undoneAll.undid.map(each => each.id), undoneAll.passed, await filesIn(box)], [made, [], before]);
    const removedView = await homeView(box);
    assert.deepEqual([waitingForChoice(removedView), takenOutEarlier(removedView).map(item => [item.key, item.differs])],
      [[], [['alpha', true], ['beta', true], ['gamma', true], ['same', false]]]);
    // Restore puts all 4 choices back byte for byte.
    const restoredAll = await undoAdded(box.context, tools, 'skills', undoneAll.undid.map(each => each.by), true, 'chosen');
    assert.deepEqual([restoredAll.undid.length, restoredAll.passed, await filesIn(box)], [4, [], afterChoose]);
    // Second round: edit beta (unseen on disk) and same (converged on/found, edited + synced) and undo gamma in History.
    const fresh = await applySkills(box.context, tools, changes); // no-op: already on; test fresh choices on 3 new skills.
    assert.equal((fresh.made ?? []).length, 0);
    const box2 = await sandbox();
    try {
      for (const [index, name] of ['alpha', 'beta', 'gamma'].entries()) {
        await putSkill(box2, skillRoot['claude-cli'], name, `${name} older.`, 1_000_000 + index * 2000);
        await putSkill(box2, skillRoot['codex-cli'], name, `${name} newer.`, 9_000_000 + index * 2000);
      }
      await putSkill(box2, skillRoot['claude-cli'], 'same', 'Converged copy.', 9_000_000);
      await putSkill(box2, skillRoot['codex-cli'], 'same', 'Converged copy.', 9_000_000);
      const v2 = await skillsView(box2.context, tools);
      const ids = (await applySkills(box2.context, tools, ['alpha', 'beta', 'gamma', 'same'].map(key => choose(v2, key, 'codex-cli')))).made!;
      await restoreSkill(box2.context, tools, ids[2]!); // gamma undone in History first
      await putSkill(box2, skillRoot['claude-cli'], 'beta', 'Edited beta in Claude.');
      await putSkill(box2, skillRoot['claude-cli'], 'same', 'Edited same in Claude.');
      await background(box2);
      const partial = await undoAdded(box2.context, tools, 'skills', ids, false, 'chosen');
      const lib2 = (await skillsView(box2.context, tools)).library;
      assert.deepEqual([partial.undid.map(each => each.id), partial.passed], [[ids[0]], [{ id: ids[1], why: 'changed' }, { id: ids[2], why: 'done' }, { id: ids[3], why: 'changed' }]]);
      assert.deepEqual([!!lib2.alpha.deleted, lib2.beta.on, lib2.same.on], [true, true, true], 'edited chosen and converged copies stay On, never turned off');
      // Restore puts back only alpha (what went); a manual deletion of beta is passed over.
      await applySkills(box2.context, tools, [{ key: 'beta', on: true, except: [], seenOn: true, deleted: true }]);
      const manualDel = (await history(box2)).findLast(event => event.kind === 'deleted')!;
      const back = await undoAdded(box2.context, tools, 'skills', [partial.undid[0]!.by, manualDel.id], true, 'chosen');
      const lib3 = (await skillsView(box2.context, tools)).library;
      assert.deepEqual([back.undid.map(each => each.id), back.passed, [!lib3.alpha.deleted, !!lib3.beta.deleted]],
        [[partial.undid[0]!.by], [{ id: manualDel.id, why: 'changed' }], [true, true]]);
    } finally { await box2.cleanup(); }
  } finally { await box.cleanup(); }
});

test('Mixed-kind bulk copy Undo across skills, MCP servers and agents: one kind stopped leaves the others undone, and Restore restores only those that went', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'alpha', 'Older.', 1_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'alpha', 'Newer.', 9_000_000);
    await putServers(box, 'claude-cli', { docs: { type: 'stdio', command: 'npx', args: ['docs'] } });
    await putServers(box, 'codex-cli', { docs: { command: 'npx', args: ['docs', '--v2'] } });
    await writeFile(join(box.home, '.claude/agents/planner.md'), '---\nname: planner\ndescription: Plans.\n---\n\nOlder prompt.\n');
    await writeFile(join(box.home, '.codex/agents/planner.toml'), 'name = "planner"\ndescription = "Plans."\ndeveloper_instructions = "Newer prompt."\n');
    await utimes(join(box.home, '.claude/agents/planner.md'), new Date(1_000_000), new Date(1_000_000));
    await utimes(join(box.home, '.codex/agents/planner.toml'), new Date(9_000_000), new Date(9_000_000));
    const before = await filesIn(box);
    const skMade = (await applySkills(box.context, tools, [choose(await skillsView(box.context, tools), 'alpha', 'codex-cli')])).made!;
    const mcMade = (await applyServers(box.context, tools, [choose(await serversView(box.context, tools), 'docs', 'codex-cli')])).made!;
    const agMade = (await applyAgents(box.context, tools, [choose(await agentsView(box.context, tools), 'planner', 'codex-cli')])).made!;
    // Damage agents.json so the agents pass stops while skills and mcp succeed.
    await writeFile(join(box.home, '.central-knot/agents.json'), '{not json');
    const uSkills = await undoAdded(box.context, tools, 'skills', skMade, false, 'chosen');
    const uMcp = await undoAdded(box.context, tools, 'mcp', mcMade, false, 'chosen');
    const uAgents = await undoAdded(box.context, tools, 'agents', agMade, false, 'chosen');
    assert.deepEqual([uSkills.undid.length, uMcp.undid.length, !!uAgents.stopped, uAgents.undid.length, uAgents.passed], [1, 1, true, 0, []]);
    assert.equal(await readFile(join(box.home, '.claude/skills/alpha/SKILL.md'), 'utf8'), Buffer.from(before['.claude/skills/alpha/SKILL.md'], 'base64').toString('utf8'));
    assert.equal(await readFile(join(box.home, '.claude.json'), 'utf8'), Buffer.from(before['.claude.json'], 'base64').toString('utf8'));
    // Restore only skills and mcp (those that went).
    const rSkills = await undoAdded(box.context, tools, 'skills', uSkills.undid.map(each => each.by), true, 'chosen');
    const rMcp = await undoAdded(box.context, tools, 'mcp', uMcp.undid.map(each => each.by), true, 'chosen');
    assert.deepEqual([rSkills.undid.length, rMcp.undid.length, !(await skillsView(box.context, tools)).library.alpha.deleted, !(await serversView(box.context, tools)).library.docs.deleted], [1, 1, true, true]);
  } finally { await box.cleanup(); }
});

test('The Restore of an Undo switches the rule on only while no switch came after that Undo: off again in Settings since, it stays off', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    await setSyncEverything(box.context, true);
    await setSyncEverything(box.context, false);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.doesNotMatch(everythingAction(undo, await history(box), await entryItems(box, tools))?.help ?? '', /Turn ‘Add found items automatically’ back on/);
    const restored = await everythingEntryAction(box.context, tools, undo.id);
    const made = (await history(box)).filter(event => restored.made?.includes(event.id));
    assert.deepEqual([(await recordOf(box))?.syncEverything, (await skillsView(box.context, tools)).library.notes.on], [false, true], 'the item is back; the rule is as Settings left it');
    assert.equal(everythingDone(undo, made, made.filter(event => event.kind === 'restored').length, false), 'Restored 1 item; the switch-on’s Undo takes it back.');
  } finally { await box.cleanup(); }
});

test('Taken over since in a tool that read it from ~/.agents/skills, though another tool’s identical copy was the one taken in: the take-in is left in as taken over, and no tool loses it', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Identical.');
    await putSkill(box, SHARED, 'notes', 'Identical.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    assert.equal((await takeOver(box.context, tools, 'notes', 'codex-cli')).stopped, undefined);
    const before = await filesIn(box);
    assert.notEqual(await ownUndo(box, 'notes'), 'Undo');
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual([undo.everything?.undo?.left, await filesIn(box)], [[{ item: 'notes', why: 'taken-over' }], before]);
  } finally { await box.cleanup(); }
});

test('Undo, Restore, then the switch-on’s Undo again: it takes back exactly what the Restore put back, every file as before Yes', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original.');
    const before = await filesIn(box);
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [yes] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, yes.id);
    const restored = await everythingEntryAction(box.context, tools, undone.made![0]);
    assert.equal(restored.stopped, undefined);
    await background(box);
    const again = (await switchesOn(box)).filter(event => !event.undoneBy).at(-1)!;
    assert.equal(everythingAction(again, await history(box), await entryItems(box))?.help, 'Turn off ‘Add found items automatically’ and take back the 1 item it took in since, each tool it was found in keeping its own copy');
    await everythingEntryAction(box.context, tools, again.id);
    assert.deepEqual([await filesIn(box), (await recordOf(box))?.syncEverything], [before, false]);
  } finally { await box.cleanup(); }
});

test('The Restore passes over an item added, changed or deleted since the Undo, and names it; the others come back', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original.');
    await putSkill(box, skillRoot['claude-cli'], 'tidy');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [yes] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, yes.id);
    // notes is added again by hand, edited, and deleted from Central Knot.
    await applySkills(box.context, tools, [{ key: 'notes', on: true, except: [] }]);
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'New incarnation.');
    await background(box);
    await applySkills(box.context, tools, [{ key: 'notes', on: true, except: [], deleted: true }]);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.match(everythingAction(undo, await history(box), await entryItems(box))?.help ?? '', /put back the 1 item this took out of Central Knot.*; notes was added, changed or deleted since, and stays as it is$/);
    const restored = await everythingEntryAction(box.context, tools, undo.id);
    const library = (await skillsView(box.context, tools)).library;
    assert.deepEqual([library.notes.deleted !== undefined, library.tidy.on && !library.tidy.deleted], [true, true]);
    assert.deepEqual(restored.results.filter(result => result.outcome === 'held').map(result => result.message), ['notes was added, changed or deleted since the Undo, so it stays as it is.']);
  } finally { await box.cleanup(); }
});

test('The band after an Undo’s Restore says what was restored, also where a later switch kept the rule on (the Undo’s entry then reads on)', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [first] = await switchesOn(box);
    await setSyncEverything(box.context, false);
    await setSyncEverything(box.context, true);
    const undone = await everythingEntryAction(box.context, tools, first.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.equal(undo.everything?.ruleOn, true, 'the rule is on: the later switch-on set it');
    const restored = await everythingEntryAction(box.context, tools, undo.id);
    const made = (await history(box)).filter(event => restored.made?.includes(event.id));
    assert.equal(everythingDone(undo, made, made.filter(event => event.kind === 'restored').length, false), 'Restored 1 item; the switch-on’s Undo takes it back.');
  } finally { await box.cleanup(); }
});

test('Yes with Automatic sync off adds nothing until Sync once; the app quits, Sync once runs the next day, and the one Undo takes back what that Sync once took in', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await putSkill(box, skillRoot['codex-cli'], 'tidy');
    const before = await filesIn(box);
    await setSyncEverything(box.context, true, true);
    // A click's pass with Automatic sync off concerns its own item and takes nothing in.
    await applySkills(box.context, tools, [], { only: new Set(['nothing']) });
    assert.deepEqual([await filesIn(box), Object.keys((await skillsView(box.context, tools)).library)], [before, []]);
    // The next day: Sync once is a pass of the whole home.
    await background(box);
    assert.deepEqual(Object.keys((await skillsView(box.context, tools)).library).sort(), ['notes', 'tidy']);
    const [switchOn] = await switchesOn(box);
    await everythingEntryAction(box.context, tools, switchOn.id);
    assert.deepEqual([await filesIn(box), (await recordOf(box))?.syncEverything], [before, false]);
  } finally { await box.cleanup(); }
});

test('Yes with a profile in use and a tool left out: the profile’s name drops as after any Add; the tool left out is not counted or written; one left out between Yes and the Undo keeps what it has, and the Undo says so', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes');
    await applySkills(box.context, tools, [rowClicks.on(pageRow(rowOf(await skillsView(box.context, tools), 'notes')), undefined)]);
    await saveProfile(box.context, { name: 'Work', items: ['skill:notes'] });
    const live = async () => { const read = await readLibraries(box.context); return 'libraries' in read ? liveItems(read.libraries, read.plugins) : []; };
    assert.deepEqual(inUse((await readProfiles(box.home)).profiles, await live(), []).map(profile => profile.name), ['Work']);
    await putSkill(box, skillRoot['claude-cli'], 'tidy');
    await putSkill(box, skillRoot['claude-cli'], 'plan');
    // Codex is left out: what Yes would do names Claude Code and Copilot CLI only.
    await chooseTools(box.context, 'codex-cli', false);
    const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
    assert.deepEqual(whatYesDoes(await homeView(box, managed)), { takes: 2, to: ['copilot-cli'], choosing: 0 });
    const codexBefore = (await readdir(join(box.home, skillRoot['codex-cli']))).sort();
    await setSyncEverything(box.context, true, true);
    await background(box, managed);
    assert.deepEqual([inUse((await readProfiles(box.home)).profiles, await live(), []), (await readdir(join(box.home, skillRoot['codex-cli']))).sort()], [[], codexBefore]);
    // Copilot CLI is left out between Yes and the Undo: it keeps what it has, and the Undo says so.
    await chooseTools(box.context, 'copilot-cli', false);
    const copilotBefore = (await readdir(join(box.home, skillRoot['copilot-cli']))).sort();
    assert.deepEqual(copilotBefore, ['notes', 'plan', 'tidy']);
    const [switchOn] = await switchesOn(box);
    assert.match(everythingAction(switchOn, await history(box), await entryItems(box, ['claude-cli']))?.help ?? '', /Copilot CLI isn’t managed now, so it keeps Central Knot’s copy until it is$/);
    const undone = await everythingEntryAction(box.context, tools.filter(tool => tool === 'claude-cli'), switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    assert.deepEqual([(await readdir(join(box.home, skillRoot['copilot-cli']))).sort(), undo.everything?.undo?.keptIn], [copilotBefore, ['copilot-cli']]);
    assert.match(everythingSentence(undo).text, /Copilot CLI isn’t managed now, so it keeps Central Knot’s copy until it is\.$/);
  } finally { await box.cleanup(); }
});

test('Aggregate switch-off Undo keeps Restore working across fresh read, and ties stale deletion entries so re-add → explicit Delete only offers Restore on the current deletion (including deletionsTold repair)', async () => {
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original notes.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, tools, switchOn.id);
    const undo = (await history(box)).find(event => event.id === undone.made![0])!;
    const firstDel = (await history(box)).find(event => event.id === undo.everything?.undo?.itemUndos[0])!;
    assert.ok(firstDel && firstDel.kind === 'deleted');
    // Fresh read (simulating Refresh/relaunch): aggregate Restore and per-item Restore both remain offered, while notes is also Found-eligible.
    const freshAbout = await entryItems(box);
    assert.equal(everythingAction(undo, await history(box), freshAbout)?.label, 'Restore');
    assert.equal(libraryAction(firstDel, freshAbout(firstDel).item, freshAbout(firstDel).now)?.label, 'Restore');
    assert.deepEqual([whatYesDoes(await homeView(box)).takes, takenOutEarlier(await homeView(box))], [1, []]);
    // Same-name leftover in Codex alone (after removing Claude Code's original) is NOT sufficient for re-entry.
    await rm(join(box.home, skillRoot['claude-cli'], 'notes'), { recursive: true });
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Leftover copy.');
    assert.deepEqual([whatYesDoes(await homeView(box)).takes, takenOutEarlier(await homeView(box)).map(item => item.key)], [0, ['notes']]);
    // Put original back in Claude Code and remove leftover in Codex → eligible again → switch On re-adds automatically.
    await rm(join(box.home, skillRoot['codex-cli'], 'notes'), { recursive: true });
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original notes.');
    await setSyncEverything(box.context, true);
    await background(box);
    const liveView = await skillsView(box.context, tools);
    assert.equal(liveView.library.notes.deleted, undefined);
    // Explicit Delete creates a new tombstone: ONLY the new Delete entry offers Restore; the stale aggregate Undo deletion cannot.
    await applySkills(box.context, tools, [{ ...rowClicks.remove(pageRow(rowOf(liveView, 'notes')), liveView.library.notes) }]);
    const allEvents = await history(box);
    const secondDel = allEvents.findLast(event => event.kind === 'deleted' && event.cause !== 'in-line')!;
    assert.notEqual(secondDel.id, firstDel.id);
    const afterDelAbout = await entryItems(box);
    assert.equal(libraryAction(firstDel, afterDelAbout(firstDel).item, afterDelAbout(firstDel).now), undefined, 'stale aggregate deletion must not offer Restore on later explicit Delete');
    assert.equal(libraryAction(secondDel, afterDelAbout(secondDel).item, afterDelAbout(secondDel).now)?.label, 'Restore', 'current explicit Delete offers Restore');
    assert.equal(everythingAction(undo, allEvents, afterDelAbout), undefined, 'stale aggregate Undo must not offer Restore after re-add and explicit Delete');
    // Explicit Delete stays permanently suppressed on Refresh (ordinary tombstone).
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original notes.');
    assert.deepEqual([whatYesDoes(await homeView(box)).takes, takenOutEarlier(await homeView(box)).map(item => item.key)], [0, ['notes']]);
    // deletionsTold repair path: if the current Delete entry were missing after a crash, deletionsTold repairs it with the current tombstone's identity even though stale firstDel exists.
    await replaceHistory(box.context, allEvents.filter(event => event.id !== secondDel.id));
    await applySkills(box.context, tools, []);
    const repaired = (await history(box)).findLast(event => event.kind === 'deleted' && event.cause !== 'in-line')!;
    assert.notEqual(repaired.id, firstDel.id);
    const repairedAbout = await entryItems(box);
    assert.equal(libraryAction(firstDel, repairedAbout(firstDel).item, repairedAbout(firstDel).now), undefined);
    assert.equal(libraryAction(repaired, repairedAbout(repaired).item, repairedAbout(repaired).now)?.label, 'Restore');
  } finally { await box.cleanup(); }
});

test('Aggregate switch-off Undo stays blocked across Refresh/restart when removal is held (managed or left-out tool) until cleanup finishes on a fresh pass', async () => {
  // Part A: held removal in a managed tool (Codex folder read-only during Undo).
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['claude-cli'], 'notes', 'Original notes.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [switchOn] = await switchesOn(box);
    const codexDir = join(box.home, skillRoot['codex-cli']);
    await chmod(codexDir, 0o555);
    try {
      await everythingEntryAction(box.context, tools, switchOn.id);
      const blockedView = await homeView(box);
      assert.deepEqual([whatYesDoes(blockedView).takes, takenOutEarlier(blockedView).map(item => item.key)], [0, ['notes']], 'held removal keeps item blocked across Refresh');
    } finally {
      await chmod(codexDir, 0o755);
    }
    // Turn rule back On while Codex removal is still owed: first pass runs takeInByRule BEFORE syncItem, so it removes Codex without early re-add!
    await setSyncEverything(box.context, true);
    await background(box);
    assert.equal((await skillsView(box.context, tools)).library.notes.deleted !== undefined, true, 'first pass cleans up Codex without early take-in');
    assert.deepEqual(Object.keys((await skillsView(box.context, tools)).library.notes.applied), []);
    // Next fresh pass takes the clean eligible original back in!
    await background(box);
    assert.equal((await skillsView(box.context, tools)).library.notes.deleted, undefined, 'next fresh pass re-adds once cleanup is proved');
  } finally { await box.cleanup(); }

  // Part B: left-out destination tool returning later.
  const box2 = await sandbox();
  try {
    await putSkill(box2, skillRoot['claude-cli'], 'notes', 'Original notes.');
    await setSyncEverything(box2.context, true, true);
    await background(box2);
    await chooseTools(box2.context, 'copilot-cli', false);
    const managedNow: HarnessId[] = ['claude-cli', 'codex-cli'];
    const [switchOn] = await switchesOn(box2);
    await everythingEntryAction(box2.context, managedNow, switchOn.id);
    // While Copilot CLI is left out and still holds an applied copy, notes stays blocked.
    const whileOut = await homeView(box2, managedNow);
    assert.deepEqual([whatYesDoes(whileOut).takes, takenOutEarlier(whileOut).map(item => item.key)], [0, ['notes']]);
    // Re-manage Copilot CLI with rule back On: first pass removes Copilot CLI's owed copy without early take-in; next fresh pass re-adds.
    await chooseTools(box2.context, 'copilot-cli', true);
    await setSyncEverything(box2.context, true);
    await background(box2, tools);
    assert.equal((await skillsView(box2.context, tools)).library.notes.deleted !== undefined, true, 'cleanup pass removes returning tool copy before re-entry');
    await background(box2, tools);
    assert.equal((await skillsView(box2.context, tools)).library.notes.deleted, undefined, 'eligible again on the next fresh pass');
  } finally { await box2.cleanup(); }
});

test('Aggregate switch-off Undo stays blocked across Refresh/restart when give-back fails, does not claim originals were kept, and unlocks only once the expected copy is verified on a fresh read', async () => {
  const box = await sandbox();
  try {
    // Agent found in Claude Code beside an installed plugin of the same content: pass 1 takes over Claude Code's copy (`tookFrom`);
    // pass 2 removes it since the plugin provides it (`applied` becomes empty after Codex removal on Undo, `tookFrom` drives untouched give-back).
    const agentText = (body: string) => `---\nname: writer\ndescription: Writes notes.\n---\n\n${body}\n`;
    const claudeAgents = join(box.home, '.claude/agents');
    await mkdir(claudeAgents, { recursive: true });
    await writeFile(join(claudeAgents, 'writer.md'), agentText('Original writer.'));
    const pluginPath = join(box.home, '.claude/plugins/cache/local-market/kit/1.0.0');
    await mkdir(join(pluginPath, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginPath, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', version: '1.0.0' }));
    await mkdir(join(pluginPath, 'agents'), { recursive: true });
    await writeFile(join(pluginPath, 'agents/writer.md'), agentText('Original writer.'));
    await mkdir(join(box.home, '.claude/plugins'), { recursive: true });
    await writeFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'kit@local-market': [{ scope: 'user', installPath: pluginPath, version: '1.0.0' }] } }));
    await setSyncEverything(box.context, true, true);
    await background(box);
    await background(box);
    await chmod(claudeAgents, 0o555);
    let undo!: HistoryEvent;
    try {
      const [switchOn] = await switchesOn(box);
      const undone = await everythingEntryAction(box.context, tools, switchOn.id);
      undo = (await history(box)).find(event => event.id === undone.made![0])!;
      assert.doesNotMatch(everythingSentence(undo).text, /keeps its own|keeping its own/, 'failed give-back must not claim every tool kept its own copy');
      assert.ok(undone.results.some(r => r.harness === 'claude-cli' && r.outcome === 'held'), 'held feedback is preserved for failed give-back');
      // Even though item.applied is empty, unresolved give-back keeps writer blocked across Refresh/restart.
      const lib = (await agentsView(box.context, tools)).library.writer;
      assert.deepEqual(Object.keys(lib.applied), []);
      assert.ok(lib.deleted?.ruleUndo?.giveBack?.['claude-cli'], 'durable expected-copy give-back evidence persists on disk');
      const viewWhileBlocked = await homeView(box);
      assert.equal(whatYesDoes(viewWhileBlocked).takes, 0);
    } finally {
      await chmod(claudeAgents, 0o755);
    }
    // Writing a DIFFERENT copy into Claude Code does not satisfy the unresolved give-back expectation.
    await writeFile(join(claudeAgents, 'writer.md'), agentText('Different content.'));
    const viewDiff = await homeView(box);
    assert.deepEqual([whatYesDoes(viewDiff).takes, takenOutEarlier(viewDiff).map(item => item.key)], [0, ['writer']]);
    // Restoring the expected original copy satisfies the fresh-read verification and unlocks Found eligibility.
    await writeFile(join(claudeAgents, 'writer.md'), agentText('Original writer.'));
    const viewFixed = await homeView(box);
    assert.deepEqual([whatYesDoes(viewFixed).takes, takenOutEarlier(viewFixed)], [1, []]);
  } finally { await box.cleanup(); }

  // Also cover syncItem's `remove` give-back refusal path (librarypass.ts:867-873): `applied` is released to protect the tool's copy,
  // yet durable ruleUndo.giveBack keeps the item blocked across Refresh/restart until the expected copy is verified on a fresh read.
  const box2 = await sandbox();
  try {
    await putSkill(box2, skillRoot['claude-cli'], 'notes', 'Original notes.');
    await setSyncEverything(box2.context, true, true);
    await background(box2);
    const view1 = await skillsView(box2.context, tools);
    const origHash = view1.library.notes.hash;
    // Simulate a take-in where Claude Code held an earlier own copy (kept as a version) that remove-path give-back must restore,
    // and where writing that copy back is refused.
    const takeIn = (await history(box2)).find(event => event.cause === 'sync-everything' && event.key === 'notes')!;
    const libPath = join(box2.home, '.central-knot/skills.json');
    const stored = JSON.parse(await readFile(libPath, 'utf8'));
    const altHash = 'expected-own-copy-hash';
    stored.items.notes.versions.push({ hash: altHash, at: '2026-11-01T00:00:00Z', from: { how: 'was-in', harness: 'claude-cli' } });
    await writeFile(libPath, JSON.stringify(stored, null, 2));
    await replaceHistory(box2.context, (await history(box2)).map(ev => (ev.id === takeIn.id ? { ...ev, tookFrom: [{ tool: 'claude-cli', hash: altHash }] } : ev)));
    const done = await restoreAll(skillKind, box2.context, tools, [takeIn.id], undefined, undefined, true);
    assert.equal(done.giveBackFailed, true, 'missing stored give-back version fails the remove-path give-back');
    const afterRefusal = (await skillsView(box2.context, tools)).library.notes;
    assert.deepEqual(Object.keys(afterRefusal.applied), [], 'remove-path refusal releases applied to protect the tool copy');
    assert.equal(afterRefusal.deleted?.ruleUndo?.giveBack?.['claude-cli'], altHash, 'durable expected-copy evidence persists on disk');
    // Across Refresh/restart: still blocked because Claude Code's copy hash !== altHash.
    const blocked = await homeView(box2);
    assert.deepEqual([whatYesDoes(blocked).takes, takenOutEarlier(blocked).map(item => item.key)], [0, ['notes']]);
    // Once the expected hash matches what Claude Code actually holds on a fresh read, eligibility unlocks.
    const stored2 = JSON.parse(await readFile(libPath, 'utf8'));
    stored2.items.notes.deleted.ruleUndo.giveBack['claude-cli'] = origHash;
    await writeFile(libPath, JSON.stringify(stored2, null, 2));
    const unlocked = await homeView(box2);
    assert.deepEqual([whatYesDoes(unlocked).takes, takenOutEarlier(unlocked)], [1, []]);
  } finally { await box2.cleanup(); }
});

test('Durable ruleUndo give-back survives unreadable originals (active-applied and plugin untouched), newer user edits, and mid-batch interruptions across Refresh', async () => {
  // (a) Temporary unreadable (000) Claude Code skill original during Undo -> held result names Claude Code ->
  // restore 0644 -> Refresh preserves original bytes (never deletes) and restores Found eligibility.
  const boxA = await sandbox();
  try {
    await putSkill(boxA, skillRoot['claude-cli'], 'notes', 'Original notes.');
    const origPath = join(boxA.home, skillRoot['claude-cli'], 'notes/SKILL.md');
    const origBytes = await readFile(origPath, 'utf8');
    await setSyncEverything(boxA.context, true, true);
    await background(boxA);
    const [switchOn] = await switchesOn(boxA);
    await chmod(origPath, 0o000);
    try {
      const undone = await everythingEntryAction(boxA.context, tools, switchOn.id);
      const undo = (await history(boxA)).find(event => event.id === undone.made![0])!;
      assert.ok(undone.results.some(r => r.harness === 'claude-cli' && r.outcome === 'held'), 'unread active-applied give-back emits held result naming claude-cli');
      assert.doesNotMatch(everythingSentence(undo).text, /keeps its own|keeping its own/, 'held unread give-back omits keeps its own');
      const libWhileUnreadable = (await skillsView(boxA.context, tools)).library.notes;
      assert.ok(libWhileUnreadable.applied['claude-cli'] && libWhileUnreadable.deleted?.ruleUndo?.giveBack?.['claude-cli'], 'applied and durable giveBack stay pending while unread');
      assert.equal(whatYesDoes(await homeView(boxA)).takes, 0);
    } finally {
      await chmod(origPath, 0o644);
    }
    await background(boxA);
    assert.equal(await readFile(origPath, 'utf8'), origBytes, 'Refresh preserves original bytes in Claude Code instead of deleting them');
    assert.equal(existsSync(join(boxA.home, skillRoot['codex-cli'], 'notes/SKILL.md')), false, 'propagated Codex copy stays removed');
    const libAfterA = (await skillsView(boxA.context, tools)).library.notes;
    assert.deepEqual([Object.keys(libAfterA.applied), libAfterA.deleted?.ruleUndo?.giveBack], [[], undefined]);
    const eligibleA = await homeView(boxA);
    assert.deepEqual([whatYesDoes(eligibleA).takes, takenOutEarlier(eligibleA)], [1, []]);
  } finally { await boxA.cleanup(); }

  // (b) Temporary unreadable (000) original during Undo -> restore 0644 AND write a newer user edit before Refresh ->
  // Refresh preserves newer user edit (never deletes/overwrites, no bogus edit entry) and keeps automatic re-entry blocked.
  const boxB = await sandbox();
  try {
    await putSkill(boxB, skillRoot['claude-cli'], 'notes', 'Original notes.');
    const origPath = join(boxB.home, skillRoot['claude-cli'], 'notes/SKILL.md');
    await setSyncEverything(boxB.context, true, true);
    await background(boxB);
    const [switchOn] = await switchesOn(boxB);
    await chmod(origPath, 0o000);
    try {
      await everythingEntryAction(boxB.context, tools, switchOn.id);
    } finally {
      await chmod(origPath, 0o644);
    }
    await putSkill(boxB, skillRoot['claude-cli'], 'notes', 'Newer user edit.');
    const editedBytes = await readFile(origPath, 'utf8');
    await background(boxB);
    assert.equal(await readFile(origPath, 'utf8'), editedBytes, 'Refresh preserves newer user edit in Claude Code');
    assert.equal((await history(boxB)).some(event => event.kind === 'edit'), false, 'Refresh must not take newer edit into tombstone');
    const libAfterB = (await skillsView(boxB.context, tools)).library.notes;
    assert.deepEqual(Object.keys(libAfterB.applied), []);
    assert.ok(libAfterB.deleted?.ruleUndo?.giveBack?.['claude-cli'], 'ruleUndo.giveBack remains persisted to block automatic re-entry');
    const blockedB = await homeView(boxB);
    assert.deepEqual([whatYesDoes(blockedB).takes, takenOutEarlier(blockedB).map(i => i.key)], [0, ['notes']]);
    await setSyncEverything(boxB.context, true);
    await background(boxB);
    assert.equal(await readFile(origPath, 'utf8'), editedBytes, 'switching rule back On still preserves newer user edit');
    assert.equal(existsSync(join(boxB.home, skillRoot['codex-cli'], 'notes/SKILL.md')), false, 'automatic re-entry stays blocked');
  } finally { await boxB.cleanup(); }

  // (c) Unreadable plugin-matched agent original (untouched branch) -> Undo emits held result naming claude-cli ->
  // restoring folder permissions and running Refresh safely writes back the missing original and unlocks eligibility.
  const boxC = await sandbox();
  try {
    const agentText = (body: string) => `---\nname: writer\ndescription: Writes notes.\n---\n\n${body}\n`;
    const claudeAgents = join(boxC.home, '.claude/agents');
    await mkdir(claudeAgents, { recursive: true });
    await writeFile(join(claudeAgents, 'writer.md'), agentText('Original writer.'));
    const pluginPath = join(boxC.home, '.claude/plugins/cache/local-market/kit/1.0.0');
    await mkdir(join(pluginPath, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginPath, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', version: '1.0.0' }));
    await mkdir(join(pluginPath, 'agents'), { recursive: true });
    await writeFile(join(pluginPath, 'agents/writer.md'), agentText('Original writer.'));
    await mkdir(join(boxC.home, '.claude/plugins'), { recursive: true });
    await writeFile(join(boxC.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'kit@local-market': [{ scope: 'user', installPath: pluginPath, version: '1.0.0' }] } }));
    await setSyncEverything(boxC.context, true, true);
    await background(boxC);
    await background(boxC);
    await chmod(claudeAgents, 0o000);
    try {
      const [switchOn] = await switchesOn(boxC);
      const undone = await everythingEntryAction(boxC.context, tools, switchOn.id);
      const undo = (await history(boxC)).find(event => event.id === undone.made![0])!;
      assert.ok(undone.results.some(r => r.harness === 'claude-cli' && r.outcome === 'held'), 'unread untouched plugin-matched give-back emits held result naming claude-cli');
      assert.doesNotMatch(everythingSentence(undo).text, /keeps its own|keeping its own/);
    } finally {
      await chmod(claudeAgents, 0o755);
    }
    await background(boxC);
    assert.equal(await readFile(join(claudeAgents, 'writer.md'), 'utf8'), agentText('Original writer.'), 'Refresh safely restores displaced original via checked giveBackCopy');
    const eligibleC = await homeView(boxC);
    assert.deepEqual([whatYesDoes(eligibleC).takes, takenOutEarlier(eligibleC)], [1, []]);
  } finally { await boxC.cleanup(); }

  // (d) Mid-batch interruption (durable tombstone with ruleUndo.giveBack and applied still set across all tools) ->
  // Refresh removes propagated copies while preserving Claude Code's original and unlocking Found eligibility.
  const boxD = await sandbox();
  try {
    await putSkill(boxD, skillRoot['claude-cli'], 'notes', 'Original notes.');
    const origPath = join(boxD.home, skillRoot['claude-cli'], 'notes/SKILL.md');
    const origBytes = await readFile(origPath, 'utf8');
    await setSyncEverything(boxD.context, true, true);
    await background(boxD);
    await setSyncEverything(boxD.context, false);
    const libPath = join(boxD.home, '.central-knot/skills.json');
    const stored = JSON.parse(await readFile(libPath, 'utf8'));
    const origHash = stored.items.notes.hash;
    stored.items.notes.deleted = { at: '2026-12-01T00:00:00Z', id: 'interrupted-del', ruleUndo: { from: [{ harness: 'claude-cli', where: 'own:.claude/skills/notes' }], giveBack: { 'claude-cli': origHash } } };
    await writeFile(libPath, JSON.stringify(stored, null, 2));
    await background(boxD);
    assert.equal(await readFile(origPath, 'utf8'), origBytes, 'Refresh preserves originating tool copy after mid-batch interruption');
    assert.deepEqual([existsSync(join(boxD.home, skillRoot['codex-cli'], 'notes/SKILL.md')), existsSync(join(boxD.home, skillRoot['copilot-cli'], 'notes/SKILL.md'))], [false, false], 'Refresh removes propagated copies');
    const libAfterD = (await skillsView(boxD.context, tools)).library.notes;
    assert.deepEqual([Object.keys(libAfterD.applied), libAfterD.deleted?.ruleUndo?.giveBack], [[], undefined]);
    const eligibleD = await homeView(boxD);
    assert.deepEqual([whatYesDoes(eligibleD).takes, takenOutEarlier(eligibleD)], [1, []]);
  } finally { await boxD.cleanup(); }
});

test('Aggregate switch-off Undo records exact take-in location: rejects route swaps before or after Undo and distinct outside locations, while allowing edits at the original location', async () => {
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';

  // (1) Codex-own deleted + unrelated .agents/skills namesake created after Undo -> blocked in forecast and background take-in;
  // editing at original Codex-own location -> eligible in both.
  const box = await sandbox();
  try {
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Codex own original.');
    await setSyncEverything(box.context, true, true);
    await background(box);
    const [switchOn] = await switchesOn(box);
    await everythingEntryAction(box.context, tools, switchOn.id);
    assert.deepEqual((await skillsView(box.context, tools)).library.notes.deleted?.ruleUndo?.from, [{ harness: 'codex-cli', where: 'own:.codex/skills/notes' }]);
    await rm(join(box.home, skillRoot['codex-cli'], 'notes'), { recursive: true });
    await putSkill(box, '.agents/skills', 'notes', 'Unrelated shared namesake.');
    const sharedBytes = await readFile(join(box.home, '.agents/skills/notes/SKILL.md'), 'utf8');
    const forecastBlocked = await homeView(box);
    assert.deepEqual([whatYesDoes(forecastBlocked).takes, takenOutEarlier(forecastBlocked).map(i => i.key)], [0, ['notes']]);
    await setSyncEverything(box.context, true);
    await background(box);
    assert.equal((await skillsView(box.context, tools)).library.notes.deleted !== undefined, true, 'background take-in must not lift tombstone for route-switched copy');
    assert.equal(existsSync(join(box.home, skillRoot['claude-cli'], 'notes/SKILL.md')), false, 'route-switched copy must not propagate to Claude Code');
    assert.equal(await readFile(join(box.home, '.agents/skills/notes/SKILL.md'), 'utf8'), sharedBytes);
    await setSyncEverything(box.context, false);
    await rm(join(box.home, '.agents/skills/notes'), { recursive: true });
    await putSkill(box, skillRoot['codex-cli'], 'notes', 'Edited at original Codex-own location.');
    const editedBytes = await readFile(join(box.home, skillRoot['codex-cli'], 'notes/SKILL.md'), 'utf8');
    const forecastEligible = await homeView(box);
    assert.deepEqual([whatYesDoes(forecastEligible).takes, takenOutEarlier(forecastEligible)], [1, []]);
    await setSyncEverything(box.context, true);
    await background(box);
    assert.equal((await skillsView(box.context, tools)).library.notes.deleted, undefined, 'edited copy at original location is taken in');
    assert.equal(await readFile(join(box.home, skillRoot['claude-cli'], 'notes/SKILL.md'), 'utf8'), editedBytes);
  } finally { await box.cleanup(); }

  // (2) Route changed BEFORE Undo: take in through a link in Codex's skills folder, replace the link with different
  // content in .agents/skills before running aggregate Undo -> Undo preserves take-in link location so .agents/skills stays blocked.
  const box2 = await sandbox();
  try {
    const extTarget = join(box2.base, 'ext-codex/notes');
    await mkdir(extTarget, { recursive: true });
    await writeFile(join(extTarget, 'SKILL.md'), skill('notes', 'Linked original.'));
    const codexLink = join(box2.home, skillRoot['codex-cli'], 'notes');
    await symlink(extTarget, codexLink, linkType);
    await setSyncEverything(box2.context, true, true);
    await background(box2);
    assert.equal(existsSync(join(box2.home, skillRoot['claude-cli'], 'notes/SKILL.md')), true);
    // Replace Codex link with an unrelated .agents/skills copy BEFORE running aggregate Undo.
    await rm(codexLink);
    await putSkill(box2, '.agents/skills', 'notes', 'Unrelated shared content placed before Undo.');
    const sharedBytes = await readFile(join(box2.home, '.agents/skills/notes/SKILL.md'), 'utf8');
    const [switchOn] = await switchesOn(box2);
    await everythingEntryAction(box2.context, tools, switchOn.id);
    assert.deepEqual((await skillsView(box2.context, tools)).library.notes.deleted?.ruleUndo?.from,
      [{ harness: 'codex-cli', where: `outside:.codex/skills/notes->${resolve(extTarget)}` }]);
    const forecastBlocked = await homeView(box2);
    assert.deepEqual([whatYesDoes(forecastBlocked).takes, takenOutEarlier(forecastBlocked).map(i => i.key)], [0, ['notes']]);
    await setSyncEverything(box2.context, true);
    await background(box2);
    assert.equal((await skillsView(box2.context, tools)).library.notes.deleted !== undefined, true, 'pre-Undo route swap to .agents/skills must not auto-import');
    assert.equal(existsSync(join(box2.home, skillRoot['claude-cli'], 'notes/SKILL.md')), false);
    assert.equal(await readFile(join(box2.home, '.agents/skills/notes/SKILL.md'), 'utf8'), sharedBytes);
    // Restoring the original link (even with an edited target) matches the recorded take-in location and is eligible.
    await setSyncEverything(box2.context, false);
    await rm(join(box2.home, '.agents/skills/notes'), { recursive: true });
    await writeFile(join(extTarget, 'SKILL.md'), skill('notes', 'Edited linked original.'));
    await symlink(extTarget, codexLink, linkType);
    const forecastRestored = await homeView(box2);
    assert.deepEqual([whatYesDoes(forecastRestored).takes, takenOutEarlier(forecastRestored)], [1, []]);
  } finally { await box2.cleanup(); }

  // (3) Two distinct outside locations: OpenCode + Codex managed (Claude Code unmanaged); take in via a link in
  // OpenCode's own skills folder, Undo, remove the link, and place an unrelated namesake in .claude/skills -> blocked.
  const box3 = await sandbox();
  try {
    const ocManaged: HarnessId[] = ['opencode-cli', 'codex-cli'];
    const ocSkills = join(box3.home, '.config/opencode/skills');
    await mkdir(ocSkills, { recursive: true });
    const extTarget = join(box3.base, 'ext-opencode/notes');
    await mkdir(extTarget, { recursive: true });
    await writeFile(join(extTarget, 'SKILL.md'), skill('notes', 'OpenCode linked original.'));
    const ocLink = join(ocSkills, 'notes');
    await symlink(extTarget, ocLink, linkType);
    await setSyncEverything(box3.context, true, true);
    await background(box3, ocManaged);
    assert.equal(existsSync(join(box3.home, skillRoot['codex-cli'], 'notes/SKILL.md')), true);
    const [switchOn] = await switchesOn(box3);
    await everythingEntryAction(box3.context, ocManaged, switchOn.id);
    assert.deepEqual((await skillsView(box3.context, ocManaged)).library.notes.deleted?.ruleUndo?.from,
      [{ harness: 'opencode-cli', where: `outside:.config/opencode/skills/notes->${resolve(extTarget)}` }]);
    // Remove OpenCode's link and place an unrelated namesake in unmanaged Claude Code's skills folder (also read as outside by OpenCode).
    await rm(ocLink);
    await putSkill(box3, skillRoot['claude-cli'], 'notes', 'Unrelated Claude Code folder namesake.');
    const claudeBytes = await readFile(join(box3.home, skillRoot['claude-cli'], 'notes/SKILL.md'), 'utf8');
    const forecastBlocked = await homeView(box3, ocManaged);
    assert.deepEqual([whatYesDoes(forecastBlocked).takes, takenOutEarlier(forecastBlocked).map(i => i.key)], [0, ['notes']]);
    await setSyncEverything(box3.context, true);
    await background(box3, ocManaged);
    assert.equal((await skillsView(box3.context, ocManaged)).library.notes.deleted !== undefined, true, 'distinct outside folder (.claude/skills) must not match OpenCode link provenance');
    assert.equal(existsSync(join(box3.home, skillRoot['codex-cli'], 'notes/SKILL.md')), false);
    assert.equal(await readFile(join(box3.home, skillRoot['claude-cli'], 'notes/SKILL.md'), 'utf8'), claudeBytes);
    // Removing the .claude/skills namesake and restoring the original OpenCode link with an edit stays eligible.
    await setSyncEverything(box3.context, false);
    await rm(join(box3.home, skillRoot['claude-cli'], 'notes'), { recursive: true });
    await writeFile(join(extTarget, 'SKILL.md'), skill('notes', 'Edited OpenCode linked original.'));
    await symlink(extTarget, ocLink, linkType);
    const forecastEligible = await homeView(box3, ocManaged);
    assert.deepEqual([whatYesDoes(forecastEligible).takes, takenOutEarlier(forecastEligible)], [1, []]);
    await setSyncEverything(box3.context, true);
    await background(box3, ocManaged);
    assert.equal((await skillsView(box3.context, ocManaged)).library.notes.deleted, undefined);
    assert.equal(await readFile(join(box3.home, skillRoot['codex-cli'], 'notes/SKILL.md'), 'utf8'), skill('notes', 'Edited OpenCode linked original.'));
  } finally { await box3.cleanup(); }
});

test('setupSummary partitions 0 of 38, mixed counts with multiple left-as-is reasons, stopped kinds and first use without counting source Off library items', async () => {
  const box = await sandbox();
  try {
    // 1) 0 of 38 on real files: 32 plugin-only skills, 3 differing skills, 3 switched-off skills.
    for (const name of ['check-notes', 'draft-summary', 'sort-inbox']) {
      await putSkill(box, skillRoot['claude-cli'], name, 'Claude copy.', 1_000_000);
      await putSkill(box, skillRoot['codex-cli'], name, 'Codex copy.', 5_000_000);
    }
    let codexToml = '[plugins."writing-kit@sample-codex"]\nenabled = true\n';
    for (let i = 1; i <= 3; i++) {
      const name = `paused-${i}`;
      await putSkill(box, skillRoot['codex-cli'], name, 'Disabled copy.', 2_000_000);
      codexToml += `\n[[skills.config]]\nname = "${name}"\nenabled = false\n`;
    }
    await writeFile(join(box.home, '.codex/config.toml'), codexToml);
    const pluginItems = [{
      tool: 'codex-cli' as HarnessId,
      plugin: 'writing-kit',
      marketName: 'sample-codex',
      items: Array.from({ length: 32 }, (_, i) => ({ kind: 'skill' as const, name: `kit-${i + 1}` })),
    }];
    const zeroView = { ...(await homeView(box)), pluginItems } as unknown as HomeView;
    const zeroSum = setupSummary(zeroView);
    assert.deepEqual([zeroSum.found, zeroSum.ready.length, zeroSum.choosing.length, zeroSum.fromPlugins.length, zeroSum.onHold.length, zeroSum.left.length],
      [38, 0, 3, 32, 0, 3]);
    assert.deepEqual(zeroSum.leftByReason, [{ reason: 'switched-off', count: 3 }]);
    assert.equal(zeroSum.ready.length, whatYesDoes(zeroView).takes);
    // Turning the rule on in this 0-of-38 home changes zero tool files now.
    const beforeZero = await filesIn(box);
    await setSyncEverything(box.context, true, true);
    await background(box);
    assert.deepEqual(await filesIn(box), beforeZero);

    // 2) Mixed counts + multiple left reasons (deleted + switched-off) + stopped kind + Off source library item excluded.
    const mixedBox = await sandbox();
    try {
      await putSkill(mixedBox, skillRoot['claude-cli'], 'ready-a', 'Ready A.');
      await putSkill(mixedBox, skillRoot['claude-cli'], 'ready-b', 'Ready B.');
      await putSkill(mixedBox, skillRoot['claude-cli'], 'clash', 'Claude clash.', 1_000_000);
      await putSkill(mixedBox, skillRoot['codex-cli'], 'clash', 'Codex clash.', 5_000_000);
      await putSkill(mixedBox, skillRoot['codex-cli'], 'paused', 'Paused copy.');
      await writeFile(join(mixedBox.home, '.codex/config.toml'), '[[skills.config]]\nname = "paused"\nenabled = false\n');
      // Create and delete `removed-one` so a tombstone exists while a tool still has a copy.
      await putSkill(mixedBox, skillRoot['claude-cli'], 'removed-one', 'Removed.');
      await applySkills(mixedBox.context, tools, [rowClicks.on(pageRow(rowOf(await skillsView(mixedBox.context, tools), 'removed-one')), undefined)]);
      const withRemoved = await skillsView(mixedBox.context, tools);
      await applySkills(mixedBox.context, tools, [rowClicks.remove(pageRow(rowOf(withRemoved, 'removed-one')), withRemoved.library['removed-one'])]);
      await putSkill(mixedBox, skillRoot['claude-cli'], 'removed-one', 'Removed.');
      // Create a found agent in a stopped kind.
      await writeFile(join(mixedBox.home, '.claude/agents/scout.md'), '---\nname: scout\ndescription: Scout.\n---\nScout.\n');
      const mixedView = { ...(await homeView(mixedBox)), pluginItems: [{ ...pluginItems[0]!, items: pluginItems[0]!.items.slice(0, 2) }] } as unknown as HomeView;
      mixedView.agents = { ...mixedView.agents, gate: { state: 'stopped', reason: 'The agents record is damaged.' } };
      // Inject an Off source library item (with stray takeInAnswers to prove the live-library guard).
      mixedView.skills.library['from-source'] = { key: 'from-source', name: 'from-source', on: false, except: [], applied: {}, own: {}, hash: 'h-src', versions: [], source: 'src-1', seen: 'h-src' };
      mixedView.skills.items.push({ key: 'from-source', name: 'from-source', description: '', on: false, copies: {}, except: [], cannot: {}, edited: [],
        fromSource: { link: 'https://example.test/skills' }, takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } } } as never);
      const mixedSum = setupSummary(mixedView);
      const bucketTotal = mixedSum.ready.length + mixedSum.choosing.length + mixedSum.fromPlugins.length + mixedSum.onHold.length + mixedSum.left.length;
      const leftTotal = mixedSum.leftByReason.reduce((sum, entry) => sum + entry.count, 0);
      assert.equal(mixedSum.found, bucketTotal);
      assert.equal(mixedSum.left.length, leftTotal);
      assert.deepEqual([mixedSum.found, mixedSum.ready.length, mixedSum.choosing.length, mixedSum.fromPlugins.length, mixedSum.onHold.length, mixedSum.left.length],
        [8, 2, 1, 2, 1, 2]);
      assert.deepEqual(mixedSum.stoppedKinds, ['agents']);
      assert.deepEqual(mixedSum.leftByReason, [{ reason: 'deleted', count: 1 }, { reason: 'switched-off', count: 1 }]);
      assert.equal(mixedSum.ready.length, whatYesDoes(mixedView).takes);
      assert.equal([...mixedSum.ready, ...mixedSum.choosing, ...mixedSum.fromPlugins, ...mixedSum.onHold, ...mixedSum.left].some(item => item.key === 'from-source'), false);
    } finally { await mixedBox.cleanup(); }

    // 3) First use: empty tools beside an Off source library item -> 0 found.
    const emptyBox = await sandbox();
    try {
      const emptyView = await homeView(emptyBox);
      emptyView.skills.library['from-source'] = { key: 'from-source', name: 'from-source', on: false, except: [], applied: {}, own: {}, hash: 'h-src', versions: [], source: 'src-1', seen: 'h-src' };
      emptyView.skills.items.push({ key: 'from-source', name: 'from-source', description: '', on: false, copies: {}, except: [], cannot: {}, edited: [],
        fromSource: { link: 'https://example.test/skills' }, takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } } } as never);
      const emptySum = setupSummary(emptyView);
      assert.deepEqual([emptySum.found, emptySum.ready.length, emptySum.to.length, emptySum.choosing.length, emptySum.fromPlugins.length, emptySum.onHold.length, emptySum.left.length],
        [0, 0, 0, 0, 0, 0, 0]);
    } finally { await emptyBox.cleanup(); }

    // 4) Unseen harness destination (unreadable Codex config beside readable Claude MCP server): ready count stays 1, unseen tool omitted from copy targets.
    const unseenBox = await sandbox();
    try {
      await writeFile(join(unseenBox.home, '.claude.json'), JSON.stringify({ mcpServers: { docs: { command: 'npx', args: ['-y', '@example/docs'] } } }));
      await writeFile(join(unseenBox.home, '.codex/config.toml'), '[mcp_servers.broken\n');
      const unseenView = await homeView(unseenBox, ['claude-cli', 'codex-cli']);
      const docsFact = unseenView.mcp.items.find(item => item.key === 'docs');
      assert.ok(docsFact?.unseen?.['codex-cli'], 'unreadable Codex config marks codex-cli unseen on the found MCP server');
      const unseenSum = setupSummary(unseenView);
      assert.deepEqual([unseenSum.found, unseenSum.ready.length, unseenSum.to, unseenSum.ready[0]?.to], [1, 1, [], []]);
      assert.deepEqual(whatYesDoes(unseenView), { takes: 1, to: [], choosing: 0 });
      // Preview-only home (access.allowed === false) puts found items on hold without mislabeling healthy kinds as stopped.
      const previewOnly = { ...unseenView, sync: { ...unseenView.sync, access: { allowed: false, reason: 'Preview only.' } } } as unknown as HomeView;
      const previewSum = setupSummary(previewOnly);
      assert.deepEqual([previewSum.ready.length, previewSum.onHold.length, previewSum.stoppedKinds], [0, 1, []]);
    } finally { await unseenBox.cleanup(); }

    // 5) Prototype-key item names (constructor, __proto__) on a structured-cloned view (as IPC returns) are never hidden as library items.
    const protoBox = await sandbox();
    try {
      await putSkill(protoBox, skillRoot['claude-cli'], 'constructor', 'Constructor skill.');
      await putSkill(protoBox, skillRoot['claude-cli'], '__proto__', 'Proto Claude.', 1_000_000);
      await putSkill(protoBox, skillRoot['codex-cli'], '__proto__', 'Proto Codex.', 5_000_000);
      await putSkill(protoBox, skillRoot['claude-cli'], 'normal', 'Normal skill.');
      const cloned = structuredClone(await homeView(protoBox, ['claude-cli', 'codex-cli']));
      const protoSum = setupSummary(cloned);
      assert.deepEqual([protoSum.found, protoSum.ready.map(item => item.key), protoSum.choosing.map(item => item.key)],
        [3, ['constructor', 'normal'], ['__proto__']]);
      assert.deepEqual([whatYesDoes(cloned).takes, whatYesDoes(cloned).choosing, waitingForChoice(cloned).map(item => item.key)],
        [2, 1, ['__proto__']]);
    } finally { await protoBox.cleanup(); }
  } finally { await box.cleanup(); }
});

test('Mixed 5-tool home parity & roundtrip: initial setupSummary counts and per-item destinations match actual take-in 1-to-1 across real plugins, shared/linked skills, transports, collisions and exclusions, and Undo restores byte for byte; post-preview edits re-evaluate cleanly', async () => {
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  // Part A: mixed 5-tool home (Claude Code, Copilot CLI, Codex, Pi, OpenCode) with real on-disk installed plugin.
  const five: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const box = await sandbox();
  try {
    for (const dir of ['.pi/agent/skills', '.config/opencode/skills', '.config/opencode/agents', '.copilot', '.codex']) {
      await mkdir(join(box.home, dir), { recursive: true });
    }
    // Ready skills: plain Claude (OpenCode reads Claude), shared ~/.agents/skills (Claude only), linked Claude, folded plugin match in Codex, Pi skill colliding with agent name.
    await putSkill(box, skillRoot['claude-cli'], 'plain', 'Plain body.');
    await putSkill(box, SHARED, 'shared-ready', 'Shared body.');
    const ext = join(box.base, 'ext-linked');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skill('linked-ready', 'Linked body.'));
    await symlink(ext, join(box.home, skillRoot['claude-cli'], 'linked-ready'), linkType);
    await putSkill(box, skillRoot['codex-cli'], 'folded-skill', 'Same plugin content.');
    await putSkill(box, '.pi/agent/skills', 'collide-agent', 'Pi skill body.');
    // Differing dated skill (choosing) + switched-off skill in Codex (left: switched-off).
    await putSkill(box, skillRoot['claude-cli'], 'diff-skill', 'Older.', 1_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'diff-skill', 'Newer.', 9_000_000);
    await putSkill(box, skillRoot['codex-cli'], 'paused-skill', 'Paused.');
    // MCP servers: ready stdio (4 destinations), ready SSE (Copilot CLI only), differing MCP (choosing), switched-off Codex MCP, incomplete Codex MCP + invalid Claude MCP (left: no-copy).
    await writeFile(join(box.home, '.claude.json'), `${JSON.stringify({ mcpServers: {
      stdioReady: { command: 'npx', args: ['-y', 'stdio-srv'] },
      sseReady: { type: 'sse', url: 'https://example.test/sse' },
      mcpClash: { command: 'npx', args: ['v1'] },
      badEntry: 123,
    } }, null, 2)}\n`);
    await writeFile(join(box.home, '.codex/config.toml'), [
      '[[skills.config]]\nname = "paused-skill"\nenabled = false',
      '[mcp_servers.mcpClash]\ncommand = "npx"\nargs = ["v2"]',
      '[mcp_servers.codexOff]\ncommand = "npx"\nargs = ["off"]\nenabled = false',
      '[mcp_servers.incompleteMcp]\nenabled = true',
    ].join('\n\n') + '\n');
    // Agent in Claude colliding with Pi skill of same name (`to` omits Pi).
    await writeFile(join(box.home, '.claude/agents/collide-agent.md'), '---\nname: collide-agent\ndescription: Agent.\n---\nPrompt.\n');
    // Real installed Claude plugin with: standalone plugin-only skill, same-content folded skill, differing-content shared-name skill.
    const pluginDir = join(box.home, '.claude/plugins/cache/team/kit/1.0.0');
    await mkdir(join(pluginDir, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit', version: '1.0.0' }));
    for (const [name, body] of [['kit-only', 'Kit only.'], ['folded-skill', 'Same plugin content.'], ['plain', 'Different plugin body.']] as const) {
      await mkdir(join(pluginDir, 'skills', name), { recursive: true });
      await writeFile(join(pluginDir, 'skills', name, 'SKILL.md'), skill(name, body));
    }
    await mkdir(join(box.home, '.claude/plugins'), { recursive: true });
    await writeFile(join(box.home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'kit@team': [{ scope: 'user', installPath: pluginDir, version: '1.0.0' }] } }));

    const before = await filesIn(box);
    const view = {
      ...(await homeView(box, five)),
      syncOn: true,
      pluginItems: await readPluginItems({ home: box.home, dataDir: join(box.base, 'data'), binaries: {} }, five),
    } as unknown as HomeView;
    const sum = setupSummary(view);
    assert.equal(sum.found, sum.ready.length + sum.choosing.length + sum.fromPlugins.length + sum.onHold.length + sum.left.length);
    assert.deepEqual([sum.ready.length, sum.choosing.length, sum.fromPlugins.length, sum.left.length, sum.sharedNames], [8, 2, 2, 4, 1]);
    assert.deepEqual(sum.leftByReason, [{ reason: 'switched-off', count: 2 }, { reason: 'no-copy', count: 2 }]);
    assert.deepEqual(sum.fromPlugins.map(item => item.key), ['kit@team/kit-only', 'kit@team/plain'], 'same-content folded plugin skill is not double-counted');

    await setSyncEverything(box.context, true, true);
    await background(box, five);
    const taken = (await history(box)).filter(event => event.cause === 'sync-everything');
    const actualByKey = taken.map(event => {
      const at = libraryEntry(event)!;
      return `${at.kind}:${at.key}->${event.losers.map(loser => loser.tool).join(',')}`;
    }).sort();
    const expectedByKey = sum.ready.map(item => `${item.kind}:${item.key}->${(item.to ?? []).join(',')}`).sort();
    assert.deepEqual(actualByKey, expectedByKey, 'initial setupSummary ready items and per-item destination tools match actual take-in 1-to-1');
    // Excluded/conflicting/switched-off/plugin files are untouched byte for byte.
    for (const untouched of ['.claude/skills/diff-skill/SKILL.md', '.codex/skills/diff-skill/SKILL.md', '.codex/skills/paused-skill/SKILL.md', '.agents/skills/shared-ready/SKILL.md']) {
      assert.equal((await filesIn(box))[untouched], before[untouched], `${untouched} untouched`);
    }
    // The one Undo restores every pre-existing file byte for byte, and empties any MCP config files first created for added servers.
    const [switchOn] = await switchesOn(box);
    const undone = await everythingEntryAction(box.context, five, switchOn.id);
    assert.equal(undone.stopped, undefined);
    const afterUndo = await filesIn(box);
    for (const [path, emptyJson] of [['.copilot/mcp-config.json', { mcpServers: {} }], ['.pi/agent/mcp.json', { mcpServers: {} }], ['.config/opencode/opencode.json', { mcp: {} }]] as const) {
      assert.deepEqual(JSON.parse(Buffer.from(afterUndo[path]!, 'base64').toString('utf8')), emptyJson, `${path} emptied`);
      delete afterUndo[path];
    }
    assert.deepEqual(afterUndo, before, 'every pre-existing file and symlink restored byte for byte');
  } finally { await box.cleanup(); }

  // Part B: left-out tool excluded from preview + edits on disk after preview before Sync once (paused sync) + exact Undo.
  const box2 = await sandbox();
  try {
    await chooseTools(box2.context, 'codex-cli', false);
    const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
    await putSkill(box2, skillRoot['codex-cli'], 'codex-only', 'Left out.');
    await putSkill(box2, skillRoot['claude-cli'], 'stays-ready', 'Initial ready.');
    await putSkill(box2, skillRoot['claude-cli'], 'becomes-clash', 'Original.');
    await putSkill(box2, skillRoot['claude-cli'], 'converges', 'Older.', 1_000_000);
    await putSkill(box2, skillRoot['copilot-cli'], 'converges', 'Newer.', 5_000_000);
    const preview = setupSummary(await homeView(box2, managed));
    assert.deepEqual([preview.ready.map(i => i.key), preview.choosing.map(i => i.key)], [['becomes-clash', 'stays-ready'], ['converges']], 'left-out Codex skill excluded from preview');

    // Sync paused: Yes stores the rule without writing; user edits disk before Sync once runs.
    await setSyncEverything(box2.context, true, true);
    await putSkill(box2, skillRoot['claude-cli'], 'stays-ready', 'Edited ready.');
    await putSkill(box2, skillRoot['copilot-cli'], 'becomes-clash', 'Different copy after preview.');
    await putSkill(box2, skillRoot['claude-cli'], 'converges', 'Newer.', 5_000_000);
    const beforeSync = await filesIn(box2);
    const freshPreview = setupSummary(await homeView(box2, managed));
    assert.deepEqual([freshPreview.ready.map(i => i.key), freshPreview.choosing.map(i => i.key)], [['converges', 'stays-ready'], ['becomes-clash']]);

    await background(box2, managed);
    const taken = (await history(box2)).filter(event => event.cause === 'sync-everything').map(event => event.key).sort();
    assert.deepEqual(taken, ['converges', 'stays-ready'], 'post-preview clash waits while converged and edited ready items take in');
    assert.equal(await readFile(join(box2.home, skillRoot['copilot-cli'], 'stays-ready/SKILL.md'), 'utf8'), skill('stays-ready', 'Edited ready.'));
    assert.equal(await readFile(join(box2.home, skillRoot['copilot-cli'], 'becomes-clash/SKILL.md'), 'utf8'), skill('becomes-clash', 'Different copy after preview.'));
    assert.deepEqual(await readdir(join(box2.home, skillRoot['codex-cli'])), ['codex-only'], 'left-out Codex untouched');
    const [switchOn] = await switchesOn(box2);
    assert.equal((await everythingEntryAction(box2.context, managed, switchOn.id)).stopped, undefined);
    assert.deepEqual(await filesIn(box2), beforeSync, 'Undo restores exact post-edit pre-sync disk state byte for byte');
  } finally { await box2.cleanup(); }
});
