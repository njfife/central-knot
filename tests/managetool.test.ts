// A tool's Manage switch on real files, one worked example for each way it can go wrong (toolchoice.ts chooseTools, and what
// turning a tool on does there: whatJoiningDoes). A home with Claude Code, Copilot CLI and Codex installed (their folders: a
// chosen folder is read by its folders), holding one skill (notes), one MCP server (docs) and one agent (reviewer); passes run
// as main.ts runs them (homepass.ts homePass with the managed tools of the moment). Codex is the tool switched.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { lockSkip, withLock } from './fslock.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentsView, applyAgents, restoreAgent } from '../src/agents.ts';
import { readHistory } from '../src/history.ts';
import { homePass } from '../src/homepass.ts';
import { applyBase, baseView, instructionsView, saveInstruction, undoBase } from '../src/instructions.ts';
import type { LibraryItem } from '../src/library.ts';
import { libraryAction, librarySentence, versionChoices } from '../src/historyactions.ts';
import { libraryWords, sentences, statusLine } from '../src/libraryrow.ts';
import { NO_PLUGINS, saveProfile, switchProfile } from '../src/profiles.ts';
import { setDisabled } from '../src/skillswitch.ts';
import { applyServers, serversView } from '../src/servers.ts';
import { setSyncEverything } from '../src/everything.ts';
import { managedNow, readRecord, syncGate, type ShareContext } from '../src/share.ts';
import { applySkills, clearSwitch, restoreSkill, skillsView, takeOver } from '../src/skills.ts';
import { chooseTools, joiningFile, manageRefused, sameJoin, whatJoiningDoes } from '../src/toolchoice.ts';
import type { Change, HarnessId, JoinCounts, PassResult } from '../src/types.ts';
import { connectRepo, pullRepo, pushRepo } from '../src/gitrepo.ts';
import { applySkillsIn, seedServerAndAgent, skill, skillText as repoSkill, world } from './gitrepo-world.ts';
import { appContext, filesIn } from './upgrade/start.ts';

const skillText = (body = 'Take notes.') => `---\nname: notes\ndescription: Notes.\n---\n\n${body}\n`;
const agentText = (prompt = 'Review code.') => `---\nname: reviewer\ndescription: Reviews code\n---\n\n${prompt}\n`;
const codexAgentText = (prompt: string) => `name = "reviewer"\ndescription = "Reviews code"\ndeveloper_instructions = """\n${prompt}\n"""\n`;
const docs = (port = 7) => ({ mcpServers: { docs: { type: 'local', command: 'docs-server', args: ['--port', String(port)], tools: ['*'] } } });
const CODEX = { skill: '.codex/skills/notes/SKILL.md', agent: '.codex/agents/reviewer.toml', config: '.codex/config.toml' };

/** Each kind's items as its record holds them, by the page's name for the kind. */
type Items = Record<string, Record<string, LibraryItem>>;

/** The home: three tools' folders (OpenCode's too, `opencode`), notes and reviewer in Claude Code, docs in Copilot CLI; nothing in Central Knot yet. */
async function box({ opencode = false } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-manage-')));
  const home = join(base, 'home');
  for (const folder of ['.claude/skills/notes', '.claude/agents', '.copilot/skills', '.copilot/agents', '.codex/skills', '.codex/agents', ...(opencode ? ['.config/opencode'] : [])]) await mkdir(join(home, folder), { recursive: true });
  await writeFile(join(home, '.claude/skills/notes/SKILL.md'), skillText());
  await writeFile(join(home, '.claude/agents/reviewer.md'), agentText());
  await writeFile(join(home, '.copilot/mcp-config.json'), JSON.stringify(docs()));
  const context: ShareContext = { ...appContext(home, join(base, 'data')), settleMs: 0 };
  const managed = async () => managedNow(context, await context.read());
  /** A pass of the whole home, as main.ts runs it with Automatic sync on. */
  const pass = async () => (await homePass({ ...context, reads: new Map() }, await managed(), true)).synced!;
  /** Turns notes, docs and reviewer On, as their Add does. */
  const turnOn = async () => {
    const tools = await managed(), on = (key: string): Change[] => [{ key, on: true, except: [] }];
    const done = [await applySkills(context, tools, on('notes')), await applyServers(context, tools, on('docs')), await applyAgents(context, tools, on('reviewer'))];
    assert.deepEqual(done.map(result => result.stopped), [undefined, undefined, undefined]);
  };
  const read = (path: string) => readFile(join(home, path), 'utf8').catch(() => undefined);
  /** Every file outside .central-knot: its bytes, and a stamp that changes whenever it is written. */
  const toolFiles = async () => {
    const all = await filesIn(home), mine = (path: string) => !path.startsWith('.central-knot/');
    return { sha256: Object.fromEntries(Object.entries(all.sha256).filter(([path]) => mine(path))), stamp: Object.fromEntries(Object.entries(all.stamp).filter(([path]) => mine(path))) };
  };
  /** Each kind's items as its record holds them. */
  const items = async (): Promise<Items> => Object.fromEntries(await Promise.all(['skills', 'mcp', 'agents'].map(async kind =>
    [kind, JSON.parse(await readFile(join(home, '.central-knot', `${kind}.json`), 'utf8').catch(() => '{}')).items ?? {}] as const)));
  const history = () => readHistory(context);
  return { base, home, context, managed, pass, turnOn, read, toolFiles, items, history, cleanup: () => rm(base, { recursive: true, force: true }) };
}
type Box = Awaited<ReturnType<typeof box>>;

/**
 * What a pass did in one tool, counted as the question before the click counts it (types.ts JoinCounts): writes, removals and
 * writes that wait from its results; copies kept from that tool from the versions it added; the items those are about, by name;
 * items taken in from the items it made live; and the found items there, by kind, from the pages' own rows (a copy of its own, or one it
 * has another way) after it.
 */
async function didIn(b: Box, tool: HarnessId, done: { skills?: PassResult; servers?: PassResult; agents?: PassResult }, before: Items): Promise<Said> {
  const after = await b.items(), managed = await b.managed();
  const results = [done.skills, done.servers, done.agents].flatMap(result => result?.results ?? []).filter(result => result.harness === tool);
  const kept = Object.entries(after).flatMap(([kind, list]) => Object.values(list).flatMap(item => item.versions
    .filter(version => version.from.harness === tool && version.from.how === 'was-in' && !before[kind]?.[item.key]?.versions.some(old => old.hash === version.hash)).map(() => item.name)));
  const changed = results.filter(result => result.outcome === 'written' || result.outcome === 'removed').map(result => result.item);
  const live = (list: Record<string, LibraryItem> | undefined, key: string) => !!list?.[key] && !list[key].deleted;
  const takenIn = Object.entries(after).flatMap(([kind, list]) => Object.keys(list).filter(key => live(list, key) && !live(before[kind], key)));
  const views = [['skill', await skillsView(b.context, managed)], ['mcp', await serversView(b.context, managed)], ['agent', await agentsView(b.context, managed)]] as const;
  const found = views.map(([kind, view]) => [kind, view.items.filter(fact => !live(view.library, fact.key) && (fact.copies[tool] || fact.anotherWay?.[tool])).length] as const);
  return { written: results.filter(result => result.outcome === 'written').length, kept: kept.length, removed: results.filter(result => result.outcome === 'removed').length,
    found: Object.fromEntries(found.filter(([, count]) => count)), takenIn: takenIn.length, changing: [...new Set([...changed, ...kept])].sort(), unread: [] };
}
/** What a question said or a pass did (types.ts JoinCounts), the items written, removed or with a copy saved there by name, sorted. */
type Said = Omit<JoinCounts, 'changing'> & { changing: string[] };
const counts = (some: Partial<Said>): Said => ({ written: 0, kept: 0, removed: 0, found: {}, takenIn: 0, changing: [], unread: [], ...some });

/** A tool turned on, with what its question said before the click, and what the pass then did there. */
async function turnOnTool(b: Box, tool: HarnessId = 'codex-cli', rule = false) {
  const asked = await whatJoiningDoes(b.context, await b.managed(), tool, rule);
  const said: Said = { ...asked, changing: asked.changing.filter(item => item.does !== 'take').map(item => item.name).sort() };
  const before = await b.items();
  assert.deepEqual(await chooseTools(b.context, tool, true), {});
  const did = await didIn(b, tool, await b.pass(), before);
  return { said, did };
}
const turnCodexOn = (b: Box) => turnOnTool(b);

test('Off then On with nothing changed writes no file, in the tools or in the records’ items, either time; History has the two flips', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    const files = await b.toolFiles(), items = await b.items(), told = (await b.history()).length;
    assert.deepEqual(await chooseTools(b.context, 'codex-cli', false), {});
    await b.pass();
    assert.deepEqual([await b.toolFiles(), await b.items()], [files, items], 'turned off');
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([await b.toolFiles(), await b.items()], [files, items], 'turned on again');
    assert.deepEqual([said, did], [counts({}), counts({})], 'its question said nothing would change, and nothing did');
    const added = (await b.history()).slice(told);
    assert.deepEqual(added.map(event => [event.kind, event.key, event.item, event.managing]), [
      ['managing', 'tool:codex-cli', 'Codex', { tool: 'codex-cli', on: false }], ['managing', 'tool:codex-cli', 'Codex', { tool: 'codex-cli', on: true }]]);
  } finally { await b.cleanup(); }
});

test('As the first act in a home with no record, turning a tool off makes the record, leaves Synchronize everything unanswered, and is remembered', async () => {
  const b = await box();
  try {
    assert.equal((await syncGate(b.context)).state, 'first-setup');
    assert.deepEqual(await chooseTools(b.context, 'codex-cli', false), {});
    const { record } = await readRecord(b.home);
    assert.deepEqual([record?.leftOut, 'syncEverything' in record!, (await syncGate(b.context)).state], [['codex-cli'], false, 'ready']);
    assert.deepEqual((await readdir(join(b.home, '.central-knot'))).sort(), ['history.json', 'sync.json'], 'no library record is written for a folder nothing knew');
    assert.deepEqual(await b.managed(), ['claude-cli', 'copilot-cli']);
    // On again, the record keeps no list: a home with none left out reads as every installed tool managed.
    await chooseTools(b.context, 'codex-cli', true);
    assert.equal((await readRecord(b.home)).record?.leftOut, undefined);
  } finally { await b.cleanup(); }
});

test('A tool never managed before, with differing copies of items that are On: each copy is kept as a version, then written over, as its question said', async () => {
  const b = await box();
  try {
    await chooseTools(b.context, 'codex-cli', false);
    await mkdir(join(b.home, '.codex/skills/notes'), { recursive: true });
    await writeFile(join(b.home, CODEX.skill), skillText('Codex’s own notes.'));
    await writeFile(join(b.home, CODEX.agent), codexAgentText('Codex’s own reviewer.'));
    await writeFile(join(b.home, CODEX.config), '[mcp_servers.docs]\ncommand = "docs-server"\nargs = ["--port", "9"]\n');
    await b.turnOn();
    const codexBefore = { skill: await b.read(CODEX.skill), agent: await b.read(CODEX.agent) };
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([said, did], [counts({ written: 3, kept: 3, changing: ['docs', 'notes', 'reviewer'] }), counts({ written: 3, kept: 3, changing: ['docs', 'notes', 'reviewer'] })]);
    assert.equal(await b.read(CODEX.skill), skillText());
    assert.match((await b.read(CODEX.config))!, /"--port", "7"/);
    // Every content that was in Codex is a version now, from Codex, and History says each copy that was written over.
    const items = await b.items();
    for (const [kind, key] of [['skills', 'notes'], ['mcp', 'docs'], ['agents', 'reviewer']]) {
      assert.ok(items[kind][key].versions.some(version => version.from.how === 'was-in' && version.from.harness === 'codex-cli'), `${key}: Codex’s copy is a version`);
    }
    assert.ok(codexBefore.skill && codexBefore.agent);
    const written = (await b.history()).filter(event => event.losers.some(loser => loser.tool === 'codex-cli'));
    assert.deepEqual(written.map(event => event.key).sort(), ['agent:reviewer', 'mcp:docs', 'notes']);
  } finally { await b.cleanup(); }
});

test('Off, a hand edit in the tool, On: the edit is kept as a version (History can make it current), and the library wins there', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, CODEX.skill), skillText('Edited in Codex while it was left out.'));
    await b.pass();
    assert.equal(await b.read('.claude/skills/notes/SKILL.md'), skillText(), 'an edit in a tool left out does not spread');
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([said, did], [counts({ written: 1, kept: 1, changing: ['notes'] }), counts({ written: 1, kept: 1, changing: ['notes'] })], 'one item, named: its copy saved, then written over');
    assert.equal(await b.read(CODEX.skill), skillText());
    const kept = (await b.history()).find(event => event.kind === 'kept-edit' && event.cause === 'tool-back');
    assert.deepEqual(kept?.losers.map(loser => loser.tool), ['codex-cli'], 'History says the copy that gave way');
  } finally { await b.cleanup(); }
});

test('Off and On again with no pass between (Automatic sync off): a hand edit made there meanwhile is kept as a version, not spread', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, CODEX.skill), skillText('Edited in Codex while it was left out.'));
    await chooseTools(b.context, 'codex-cli', true);
    await b.pass();
    assert.deepEqual([await b.read('.claude/skills/notes/SKILL.md'), await b.read(CODEX.skill)], [skillText(), skillText()], 'the library wins in Codex, and nothing spread');
    assert.ok((await b.items()).skills.notes.versions.some(version => version.from.how === 'was-in' && version.from.harness === 'codex-cli'));
  } finally { await b.cleanup(); }
});

test('With Automatic sync off, as the card says: a click on an item brings that item into line in a tool turned on again, and Sync once the rest', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await mkdir(join(b.home, '.claude/skills/todo'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/todo/SKILL.md'), '---\nname: todo\ndescription: Todo.\n---\n\nDo things.\n');
    await applySkills(b.context, await b.managed(), [{ key: 'todo', on: true, except: [] }]);
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, CODEX.skill), skillText('Edited in Codex while it was left out.'));
    await chooseTools(b.context, 'codex-cli', true);
    // A click on todo, as the page sends it with Automatic sync off: a pass about todo alone.
    await applySkills(b.context, await b.managed(), [{ key: 'todo', on: false, except: [], seenOn: true }], { only: new Set(['todo']) });
    assert.deepEqual([await b.read('.codex/skills/todo/SKILL.md'), await b.read(CODEX.skill)], [undefined, skillText('Edited in Codex while it was left out.')], 'todo is brought into line there; notes waits');
    await b.pass();
    assert.equal(await b.read(CODEX.skill), skillText(), 'Sync once brings the rest');
  } finally { await b.cleanup(); }
});

test('Off, the item turned Off meanwhile, On: its copy in the tool goes then, and that content is a version', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    const tools = await b.managed(), view = await skillsView(b.context, tools);
    await applySkills(b.context, tools, [{ key: 'notes', on: false, except: [], seenOn: true }]);
    assert.equal(await b.read(CODEX.skill), skillText(), 'an item turned Off stays in the tool left out until it is back');
    // Its row and the result say no tool Central Knot manages has it, not that no tool has it: Codex still does.
    const off = await skillsView(b.context, tools), row = off.items.find(fact => fact.key === 'notes')!, say = sentences(libraryWords.skills);
    const hashes = Object.fromEntries(Object.entries(row.copies).map(([tool, copy]) => [tool, copy!.hash]));
    assert.deepEqual([statusLine({ ...row, hashes }, off.library.notes, tools, false), say.placeTag({ ...row, hashes }, off.library.notes, tools, ['codex-cli'])?.text, say.said.off('notes', [], tools, ['codex-cli'])],
      ['On puts it in each tool below that can take it.', 'in no tool Central Knot manages', 'notes is off: no tool Central Knot manages has it. Central Knot keeps it, and turning it on puts each folder back as it was.']);
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([said, did], [counts({ removed: 1, changing: ['notes'] }), counts({ removed: 1, changing: ['notes'] })]);
    assert.equal(await b.read(CODEX.skill), undefined);
    const item = (await b.items()).skills.notes;
    assert.ok(item.versions.some(version => version.hash === view.library.notes.hash), 'the content removed is the current version');
    assert.ok((await b.history()).some(event => event.key === 'notes' && event.kind === 'off' && event.losers.some(loser => loser.tool === 'codex-cli')), 'History says it left Codex');
  } finally { await b.cleanup(); }
});

test('Off, the copy deleted by hand in the tool, On: it is written again, and nothing turns Off', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await rm(join(b.home, '.codex/skills/notes'), { recursive: true });
    await b.pass();
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([said, did], [counts({ written: 1, changing: ['notes'] }), counts({ written: 1, changing: ['notes'] })]);
    assert.equal(await b.read(CODEX.skill), skillText());
    assert.equal((await b.items()).skills.notes.on, true);
  } finally { await b.cleanup(); }
});

test('An item deleted from Central Knot while a tool was left out: its copy there is counted as removed, not as found too, as the pass does', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: [], deleted: true }]);
    const { said, did } = await turnCodexOn(b);
    assert.deepEqual([said, did], [counts({ removed: 1, changing: ['notes'] }), counts({ removed: 1, changing: ['notes'] })]);
  } finally { await b.cleanup(); }
});

test('A skill a tool left out has through a link is counted as found, and with Synchronize everything on as taken in, as the pass does', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await mkdir(join(b.home, 'depot/later'), { recursive: true });
    await writeFile(join(b.home, 'depot/later/SKILL.md'), '---\nname: later\ndescription: Later.\n---\n\nA linked skill.\n');
    await symlink(join(b.home, 'depot/later'), join(b.home, '.codex/skills/later'));
    assert.deepEqual((await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false)).found, { skill: 1 });
    await setSyncEverything(b.context, true);
    const { said, did } = await turnOnTool(b, 'codex-cli', true);
    assert.deepEqual([said, did], [counts({ takenIn: 1 }), counts({ takenIn: 1 })]);
  } finally { await b.cleanup(); }
});

test('OpenCode turned on while Claude Code is left out: a skill in Claude Code’s folder, which OpenCode reads, is counted as taken in, as the pass does', async () => {
  const b = await box({ opencode: true });
  try {
    await chooseTools(b.context, 'claude-cli', false);
    await chooseTools(b.context, 'opencode-cli', false);
    // Synchronize everything takes in what Copilot CLI and Codex have (docs) first; then notes and a new skill wait in Claude
    // Code's folder, which only OpenCode, once back, reads.
    await setSyncEverything(b.context, true);
    await b.pass();
    await mkdir(join(b.home, '.claude/skills/later'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/later/SKILL.md'), '---\nname: later\ndescription: Later.\n---\n\nLater.\n');
    const { said, did } = await turnOnTool(b, 'opencode-cli', true);
    assert.deepEqual([said, did], [counts({ written: 1, takenIn: 2, changing: ['docs'] }), counts({ written: 1, takenIn: 2, changing: ['docs'] })], 'docs written there; notes and later taken in');
  } finally { await b.cleanup(); }
});

test('A tool turned on counts a skill only it has as found, and with Synchronize everything on, as taken in, as the pass then does', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await mkdir(join(b.home, '.codex/skills/later'), { recursive: true });
    await writeFile(join(b.home, '.codex/skills/later/SKILL.md'), '---\nname: later\ndescription: Later.\n---\n\nLater.\n');
    const managed = await b.managed();
    assert.deepEqual([(await whatJoiningDoes(b.context, managed, 'codex-cli', false)).found, (await whatJoiningDoes(b.context, managed, 'codex-cli', true)).takenIn], [{ skill: 1 }, 1]);
    await setSyncEverything(b.context, true);
    await chooseTools(b.context, 'codex-cli', true);
    await b.pass();
    assert.equal((await b.items()).skills.later?.on, true, 'taken in by the rule');
    assert.equal(await b.read('.claude/skills/later/SKILL.md'), '---\nname: later\ndescription: Later.\n---\n\nLater.\n');
  } finally { await b.cleanup(); }
});

test('The same counts about another item are another forecast: a skill notes to write again, or an MCP server notes', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await writeFile(join(b.home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { ...docs().mcpServers, notes: { type: 'local', command: 'notes-server', tools: ['*'] } } }));
    await applyServers(b.context, await b.managed(), [{ key: 'notes', on: true, except: [] }]);
    await b.pass();
    await chooseTools(b.context, 'codex-cli', false);
    const config = (await b.read(CODEX.config))!, said = () => whatJoiningDoes(b.context, ['claude-cli', 'copilot-cli'], 'codex-cli', false);
    await rm(join(b.home, '.codex/skills/notes'), { recursive: true });
    const skillGone = await said();
    await mkdir(join(b.home, '.codex/skills/notes'), { recursive: true });
    await writeFile(join(b.home, CODEX.skill), skillText());
    await writeFile(join(b.home, CODEX.config), config.split(/(?=^\[)/m).filter(section => !section.startsWith('[mcp_servers.notes')).join(''));
    const serverGone = await said();
    assert.deepEqual([skillGone.written, skillGone.kept, serverGone.written, serverGone.kept], [1, 0, 1, 0], 'the same counts, each about notes');
    assert.equal(sameJoin(serverGone, skillGone), false, 'Manage on what was shown for the skill writes the server: asked again');
    assert.equal(sameJoin(serverGone, await said()), true, 'read again with nothing changed: the same');
  } finally { await b.cleanup(); }
});

test('A kind that can’t be read, in the tool turned on or in Central Knot’s own record of it, is not known: never counted as no change', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    await chooseTools(b.context, 'codex-cli', false);
    const said = () => whatJoiningDoes(b.context, ['claude-cli', 'copilot-cli'], 'codex-cli', false);
    assert.deepEqual((await said()).unread, [], 'every kind read');
    await writeFile(join(b.home, CODEX.config), '[mcp_servers.docs\ncommand = "docs-server"\n');
    assert.deepEqual((await said()).unread, ['mcp'], 'Codex’s settings file, which holds its MCP servers, isn’t TOML');
    await writeFile(join(b.home, '.central-knot/agents.json'), '{ not json');
    const both = await said();
    assert.deepEqual([both.unread, both.stopped?.map(entry => entry.kind)], [['mcp'], ['agent']], 'and Central Knot’s record of agents is damaged (carried in stopped, not blamed on Codex)');
    assert.match(both.stopped?.[0]?.reason ?? '', /The agents record is damaged/);
  } finally { await b.cleanup(); }
});

test('With a tool left out, nothing Central Knot does writes there: a skill turned On, a profile switch, an instruction file, an Undo', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    await chooseTools(b.context, 'codex-cli', false);
    const codex = async () => Object.fromEntries(Object.entries((await b.toolFiles()).sha256).filter(([path]) => path.startsWith('.codex/')));
    const untouched = await codex();
    const tools = await b.managed();
    // A skill turned On: a found one, taken in by its Add.
    await mkdir(join(b.home, '.claude/skills/brief'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/brief/SKILL.md'), '---\nname: brief\ndescription: Brief.\n---\n\nBe brief.\n');
    const added = await applySkills(b.context, tools, [{ key: 'brief', on: true, except: [] }]);
    assert.deepEqual(await codex(), untouched, 'a skill turned On');
    // An Undo of reviewer's Add, which put it in Codex: it leaves Central Knot again, Codex keeps its copy, and the result says so.
    const reviewerOn = (await b.history()).find(event => event.key === 'agent:reviewer' && event.kind === 'on')!;
    const undoReviewer = await restoreAgent(b.context, tools, reviewerOn.id);
    assert.equal(undoReviewer.stopped, undefined);
    assert.deepEqual(await codex(), untouched, 'an Undo of an entry that wrote Codex');
    const inCodex = undoReviewer.results.filter(result => result.harness === 'codex-cli');
    assert.deepEqual(inCodex.map(result => [result.outcome, result.message]), [['held', 'Codex isn’t managed here now, so this changed nothing there.']]);
    // A tool's own switch cleared, or a copy taken over: refused there.
    assert.match((await clearSwitch(b.context, tools, 'notes', 'codex-cli')).stopped ?? '', /^Codex isn’t managed here now\./);
    assert.match((await takeOver(b.context, tools, 'notes', 'codex-cli')).stopped ?? '', /^Codex isn’t managed here now\./);
    // A profile switch that turns notes Off and back.
    const made = await saveProfile(b.context, { name: 'Bare', items: [] });
    const switched = await switchProfile(b.context, tools, made.id!, NO_PLUGINS);
    assert.equal(switched.stopped, undefined);
    assert.deepEqual(await codex(), untouched, 'a profile switch');
    // An instruction file: a save in Codex is refused, and the base goes to the managed tools only.
    await writeFile(join(b.home, '.codex/AGENTS.md'), 'Codex’s own.\n');
    const before = await codex();
    assert.match((await saveInstruction(b.context, await b.context.read(), 'codex-cli', 'Changed.\n', '')).stopped ?? '', /^Codex is left out of Central Knot here/);
    const files = await instructionsView(b.context, await b.context.read());
    assert.deepEqual(files.map(file => file.tool), ['claude-cli', 'copilot-cli'], 'Instructions shows only the managed tools');
    const seen = Object.fromEntries(files.map(file => [file.tool, { path: file.path, hash: file.hash }]));
    const base = await applyBase(b.context, await b.context.read(), { text: 'Be kind.\n', expected: (await baseView(b.context)).hash, tools: ['claude-cli', 'copilot-cli', 'codex-cli'], seen });
    assert.deepEqual(base.written.map(file => file.tool), ['claude-cli', 'copilot-cli']);
    assert.deepEqual(await codex(), before, 'an instruction file');
    // An Undo of brief's Add, made while Codex was left out: it touches only the managed tools, and names no other.
    const entry = (await b.history()).find(event => event.key === 'brief' && event.cause === 'found')!;
    assert.ok(added.made?.includes(entry.id));
    const undone = await restoreSkill(b.context, tools, entry.id);
    assert.deepEqual([await codex(), undone.results.filter(result => result.harness === 'codex-cli')], [before, []], 'an Undo');
    // The base's Undo leaves Codex's file as it is (it wrote nothing there) and says nothing about it.
    await undoBase(b.context, await b.context.read(), base.undo!);
    assert.deepEqual(await codex(), before);
  } finally { await b.cleanup(); }
});

test('A Pull with a tool left out brings the repo’s skill, MCP server and agent into the managed tools only', async () => {
  const repos = await world();
  try {
    const first = await repos.home('first');
    await skill(first, '.claude/skills', 'notes');
    await applySkillsIn(first, [{ key: 'notes', on: true, except: [] }]);
    await seedServerAndAgent(first);
    await connectRepo(first, repos.remote, '');
    await pushRepo(first);
    const second = await repos.home('second', ['claude-cli', 'copilot-cli', 'codex-cli']);
    await chooseTools(second, 'codex-cli', false);
    await connectRepo(second, repos.remote, '');
    const pulled = await pullRepo(second);
    assert.equal(pulled.stopped, undefined);
    assert.equal(await readFile(join(second.home, '.claude/skills/notes/SKILL.md'), 'utf8'), repoSkill('notes'));
    assert.deepEqual(Object.keys((await filesIn(join(second.home, '.codex'))).sha256), [], 'nothing was written in Codex');
  } finally { await repos.cleanup(); }
});

test('What a pass removes or writes over that no click of it asked for has its History entry, whichever pass makes it', async () => {
  // Automatic sync off: Codex left out, notes turned Off, Codex back; an Undo of another skill's entry runs a pass about that
  // skill alone; then Sync once takes notes out of Codex.
  const b = await box();
  try {
    await b.turnOn();
    await mkdir(join(b.home, '.claude/skills/todo'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/todo/SKILL.md'), '---\nname: todo\ndescription: Todo.\n---\n\nDo things.\n');
    await applySkills(b.context, await b.managed(), [{ key: 'todo', on: true, except: [] }]);
    const todoOn = (await b.history()).find(event => event.key === 'todo' && event.kind === 'on')!;
    await chooseTools(b.context, 'codex-cli', false);
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: false, except: [], seenOn: true }]);
    await chooseTools(b.context, 'codex-cli', true);
    await restoreSkill(b.context, await b.managed(), todoOn.id);
    assert.ok(await b.read(CODEX.skill), 'the Undo’s pass was about todo alone');
    await b.pass();
    assert.equal(await b.read(CODEX.skill), undefined);
    const removed = (await b.history()).filter(event => event.key === 'notes' && event.losers.some(loser => loser.tool === 'codex-cli'));
    assert.deepEqual(removed.map(event => [event.kind, event.cause]).at(-1), ['off', 'in-line']);
  } finally { await b.cleanup(); }
  // A tool back with an older version of an item that is On: written over, and said.
  const c = await box();
  try {
    await c.turnOn();
    await writeFile(join(c.home, '.claude/skills/notes/SKILL.md'), skillText('New notes.'));
    await c.pass();
    await chooseTools(c.context, 'codex-cli', false);
    await writeFile(join(c.home, CODEX.skill), skillText());
    const since = (await c.history()).length;
    await turnCodexOn(c);
    assert.equal(await c.read(CODEX.skill), skillText('New notes.'));
    const told = (await c.history()).slice(since).filter(event => event.key === 'notes');
    assert.deepEqual(told.map(event => [event.kind, event.cause, event.losers.map(loser => loser.tool)]), [['on', 'in-line', ['codex-cli']]]);
    const item = (await c.items()).skills.notes;
    assert.ok(item.versions.some(version => version.hash === told[0].losers[0].hash), 'what Codex held is one of its versions');
  } finally { await c.cleanup(); }
});

test('What a pass puts in a tool with no click of his behind it has its own entry, “Copied to Codex”, whose action takes that copy out again', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    const copiedTo = async () => (await b.history()).filter(event => event.cause === 'in-line' && event.only);
    assert.deepEqual(await copiedTo(), [], 'a first setup: every copy is its click’s own, in that click’s entry');
    // todo turned On while Codex is left out: its click puts it in Claude Code and Copilot CLI; turning Codex on puts it there.
    await chooseTools(b.context, 'codex-cli', false);
    await mkdir(join(b.home, '.claude/skills/todo'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/todo/SKILL.md'), '---\nname: todo\ndescription: Todo.\n---\n\nDo things.\n');
    await applySkills(b.context, await b.managed(), [{ key: 'todo', on: true, except: [] }]);
    await turnCodexOn(b);
    const [entry, ...more] = await copiedTo();
    const item = (await b.items()).skills.todo, now = { managed: await b.managed(), pending: [] };
    assert.deepEqual([more, entry.key, entry.kind, entry.only, entry.losers, librarySentence(entry, libraryWords.skills, await b.managed(), item)?.text, libraryAction(entry, item, now)?.label],
      [[], 'todo', 'on', 'codex-cli', [{ tool: 'codex-cli', hash: '' }], 'Copied to Codex.', 'Turn it off in Codex'], 'one entry, for the one copy put there; the copies Codex kept while left out are not written');
    assert.ok(await b.read('.codex/skills/todo/SKILL.md'));
    await restoreSkill(b.context, await b.managed(), entry.id);
    assert.deepEqual([await b.read('.codex/skills/todo/SKILL.md'), !!(await b.read('.copilot/skills/todo/SKILL.md')), (await b.items()).skills.todo.except], [undefined, true, ['codex-cli']],
      'its action takes the copy out of Codex alone');
  } finally { await b.cleanup(); }
});

test('An entry about one tool offers nothing while that tool is not managed, and says so; its action asked anyway changes nothing and marks nothing done', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    // notes kept out of Codex, then let in again: its "Turned on in Codex" offers Turn it off in Codex while Codex is managed.
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: ['codex-cli'] }]);
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: [] }]);
    const entry = (await b.history()).filter(event => event.key === 'notes' && event.only === 'codex-cli').at(-1)!;
    await chooseTools(b.context, 'codex-cli', false);
    const managed = await b.managed(), item = (await b.items()).skills.notes;
    const offered = libraryAction(entry, item, { managed, pending: [] })?.label, said = librarySentence(entry, libraryWords.skills, managed, item)?.text;
    await restoreSkill(b.context, managed, entry.id);
    assert.deepEqual([offered, said, (await b.history()).find(event => event.id === entry.id)?.undoneBy, !!(await b.read(CODEX.skill)), (await b.items()).skills.notes.except],
      [undefined, 'Turned on in Codex: its folder there is back. Codex isn’t managed now.', undefined, true, []]);
  } finally { await b.cleanup(); }
});

test('Use Codex’s copy on an entry about Codex still works once Codex is not managed: the version is made current in the tools that are', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    // notes kept out of Codex, Codex's own copy written there, then notes let in again: the click takes that copy over (a version).
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: ['codex-cli'] }]);
    await mkdir(join(b.home, '.codex/skills/notes'));
    await writeFile(join(b.home, CODEX.skill), skillText('Codex’s own notes.'));
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: [] }]);
    const entry = (await b.history()).filter(event => event.key === 'notes' && event.only === 'codex-cli').at(-1)!;
    await chooseTools(b.context, 'codex-cli', false);
    const managed = await b.managed(), [choice] = versionChoices(entry, (await b.items()).skills.notes);
    const offered = libraryAction(entry, (await b.items()).skills.notes, { managed, pending: [] }, choice?.hash)?.label;
    await restoreSkill(b.context, managed, entry.id, choice?.hash);
    assert.deepEqual([choice?.tool, offered, await b.read('.claude/skills/notes/SKILL.md')], ['codex-cli', 'Use it', skillText('Codex’s own notes.')]);
  } finally { await b.cleanup(); }
});

test('A copy a pass could not put in a tool has no entry until a later pass puts it there: a skills folder that can’t be written', { skip: lockSkip }, async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await mkdir(join(b.home, '.claude/skills/todo'), { recursive: true });
    await writeFile(join(b.home, '.claude/skills/todo/SKILL.md'), '---\nname: todo\ndescription: Todo.\n---\n\nDo things.\n');
    await applySkills(b.context, await b.managed(), [{ key: 'todo', on: true, except: [] }]);
    const codexSkills = join(b.home, '.codex/skills');
    const lockedReason = `Codex’s skills folder (${codexSkills}) can’t be written, so Central Knot can’t change the skill there. Once the folder’s permissions let it, Codex catches up when sync runs.`;
    let lockedForecast: JoinCounts;
    await withLock(codexSkills, 'dir-readonly', async () => {
      lockedForecast = await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false);
      assert.deepEqual([lockedForecast.written, lockedForecast.changing, lockedForecast.held],
        [0, [], [{ kind: 'skill', key: 'todo', name: 'todo', reason: lockedReason }]], 'forecast names the waiting item and locked folder path');
    });
    // Unlocking between the question and confirm changes the forecast so nothing is written before asking again.
    const unlockedForecast = await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false);
    assert.deepEqual([unlockedForecast.written, unlockedForecast.held, sameJoin(unlockedForecast, lockedForecast!)], [1, undefined, false]);
    await withLock(codexSkills, 'dir-readonly', async () => {
      assert.equal(sameJoin(await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false), lockedForecast!), true, 'order stays stable while still locked');
      assert.deepEqual(await chooseTools(b.context, 'codex-cli', true), {});
      const done = await b.pass();
      assert.deepEqual(done.skills?.results.filter(result => result.harness === 'codex-cli'), [], 'regular pass results stay quiet on held locked folders');
      assert.deepEqual(done.skills?.unread?.filter(result => result.harness === 'codex-cli'),
        [{ item: 'todo', harness: 'codex-cli', outcome: 'held', removal: false, message: lockedReason }], 'pass unread carries the blocked item and path reason');
      assert.deepEqual([await b.read('.codex/skills/todo/SKILL.md'), (await b.history()).filter(event => event.cause === 'in-line' && event.only)], [undefined, []]);
    });
    await b.pass();
    assert.deepEqual([!!(await b.read('.codex/skills/todo/SKILL.md')), (await b.history()).filter(event => event.cause === 'in-line' && event.only).map(event => [event.key, event.only])],
      [true, [['todo', 'codex-cli']]], 'the pass that puts it there once it can is the one whose entry says so');
  } finally { await b.cleanup(); }
});

test('A copy of a deleted item removed from a tool managed again: its entry says it was deleted; the Delete’s entry keeps the Restore', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await applySkills(b.context, await b.managed(), [{ key: 'notes', on: true, except: [], deleted: true }]);
    await turnCodexOn(b);
    const entry = (await b.history()).filter(event => event.key === 'notes').at(-1)!;
    const item = (await b.items()).skills.notes;
    assert.deepEqual([entry.kind, entry.cause, librarySentence(entry, libraryWords.skills, await b.managed(), item)?.text, libraryAction(entry, item, { managed: await b.managed(), pending: [] })?.label],
      ['deleted', 'in-line', 'Deleted from Central Knot, so its folder in Codex was removed when sync reached it. History can restore it.', undefined]);
    const deletions = (await b.history()).filter(event => event.key === 'notes' && event.kind === 'deleted'), settled = { managed: await b.managed(), pending: [] };
    assert.deepEqual(deletions.map(event => [event.cause, libraryAction(event, item, settled)?.label]), [[undefined, 'Restore'], ['in-line', undefined]]);
  } finally { await b.cleanup(); }
});

test('A History Undo of a cleared switch writes nothing in a tool left out since: it is refused, in the words of the other Undos', async () => {
  const b = await box();
  try {
    await b.turnOn();
    const target = { folder: 'notes', name: 'notes', skillFile: join(b.home, CODEX.skill) };
    await setDisabled(b.context, 'codex-cli', target, true);
    assert.equal((await clearSwitch(b.context, await b.managed(), 'notes', 'codex-cli')).stopped, undefined);
    const cleared = (await b.history()).find(event => event.kind === 'switched')!;
    await chooseTools(b.context, 'codex-cli', false);
    const config = await b.read(CODEX.config);
    const undone = await restoreSkill(b.context, await b.managed(), cleared.id);
    assert.deepEqual([undone.stopped, await b.read(CODEX.config)], ['Codex isn’t managed here now, so this changed nothing there.', config]);
  } finally { await b.cleanup(); }
});

test('An instruction file that is the same file as a tool left out reads (a link) is not written: the save says why, and so does its card', async () => {
  const b = await box();
  try {
    await writeFile(join(b.home, '.codex/AGENTS.md'), 'Shared instructions.\n');
    await symlink('../.codex/AGENTS.md', join(b.home, '.claude/CLAUDE.md'));
    await chooseTools(b.context, 'codex-cli', false);
    const claude = (await instructionsView(b.context, await b.context.read())).find(file => file.tool === 'claude-cli')!;
    assert.ok(claude.notes.includes('This is the same file as Codex reads (a link), and Codex is left out of Central Knot here, so it can’t be saved from here.'), claude.notes.join(' | '));
    const saved = await saveInstruction(b.context, await b.context.read(), 'claude-cli', 'Changed via Claude Code.\n', claude.hash);
    assert.deepEqual([saved.stopped, await b.read('.codex/AGENTS.md')], ['CLAUDE.md is the same file as Codex reads (a link), and Codex is left out of Central Knot here, so nothing was saved.', 'Shared instructions.\n']);
    const seen = { 'claude-cli': { path: claude.path, hash: claude.hash } };
    const base = await applyBase(b.context, await b.context.read(), { text: 'Be kind.\n', expected: (await baseView(b.context)).hash, tools: ['claude-cli'], seen });
    assert.deepEqual([base.written, base.left, await b.read('.codex/AGENTS.md')], [[], [{ tool: 'claude-cli', why: 'left-out' }], 'Shared instructions.\n']);
  } finally { await b.cleanup(); }
});

test('A base written into a tool that is then left out: its Undo leaves that file as it is, and says why', async () => {
  const b = await box();
  try {
    await b.turnOn();
    const files = await instructionsView(b.context, await b.context.read());
    const seen = Object.fromEntries(files.map(file => [file.tool, { path: file.path, hash: file.hash }]));
    const base = await applyBase(b.context, await b.context.read(), { text: 'Be kind.\n', expected: (await baseView(b.context)).hash, tools: ['claude-cli', 'codex-cli'], seen });
    assert.deepEqual(base.written.map(file => file.tool), ['claude-cli', 'codex-cli']);
    await chooseTools(b.context, 'codex-cli', false);
    const codexFile = await b.read('.codex/AGENTS.md');
    const undone = await undoBase(b.context, await b.context.read(), base.undo!);
    assert.deepEqual([undone.written.map(file => file.tool), undone.left], [['claude-cli'], [{ tool: 'codex-cli', why: 'left-out' }]]);
    assert.equal(await b.read('.codex/AGENTS.md'), codexFile);
  } finally { await b.cleanup(); }
});

test('Turning a tool on or off in a home waiting for Resume is refused, as a click is, unless asked to resume: then it resumes', async () => {
  const b = await box();
  try {
    await b.turnOn();
    // This app forgets the home (its settings file gone): the record is intact, and a click resumes.
    await rm(b.context.settingsPath);
    assert.equal((await syncGate(b.context)).state, 'needs-resume');
    assert.match((await chooseTools(b.context, 'codex-cli', false)).stopped ?? '', /no memory of it/);
    assert.deepEqual(await chooseTools(b.context, 'codex-cli', false, true), {});
    assert.deepEqual([(await syncGate(b.context)).state, await b.managed()], ['ready', ['claude-cli', 'copilot-cli']]);
  } finally { await b.cleanup(); }
});

test('A tool left out stays left out when it is uninstalled and installed again; one installed later is managed by itself', async () => {
  const b = await box();
  try {
    await chooseTools(b.context, 'codex-cli', false);
    await rm(join(b.home, '.codex'), { recursive: true });
    assert.deepEqual(await b.managed(), ['claude-cli', 'copilot-cli']);
    await mkdir(join(b.home, '.codex'), { recursive: true });
    assert.deepEqual(await b.managed(), ['claude-cli', 'copilot-cli'], 'installed again, still left out');
    await mkdir(join(b.home, '.config/opencode'), { recursive: true });
    assert.deepEqual(await b.managed(), ['claude-cli', 'copilot-cli', 'opencode-cli'], 'a tool installed later is managed');
  } finally { await b.cleanup(); }
});

test('manageRefused refuses a Manage click that would change nothing (already so, or tool gone) and leaves a damaged record’s stop reason intact', async () => {
  const b = await box();
  try {
    const snaps = () => b.context.read();
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', true), 'Codex is already managed. Nothing was changed.');
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', false), undefined);
    assert.equal((await syncGate(b.context)).state, 'first-setup', 'refusing a no-op creates no record');
    assert.deepEqual(await chooseTools(b.context, 'codex-cli', false), {});
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', false), 'Codex is already left out. Nothing was changed.');
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', true), undefined);
    await rm(join(b.home, '.codex'), { recursive: true });
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', true), 'Codex is no longer present here. Nothing was changed.');
    assert.equal(await manageRefused(b.context, await snaps(), 'codex-cli', false), 'Codex is no longer present here. Nothing was changed.');
    await mkdir(join(b.home, '.codex'), { recursive: true });
    await writeFile(join(b.home, '.central-knot/sync.json'), '{broken');
    assert.match((await manageRefused(b.context, await snaps(), 'codex-cli', true)) ?? '', /Nothing was written or deleted/);
  } finally { await b.cleanup(); }
});


test('Each item its question names says whether the tool left out has a copy of it now: one already kept is written over, saving nothing; none is a first write', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, '.claude/skills/notes/SKILL.md'), skillText('Edited in Claude Code.'));
    await b.pass();
    const notes = async () => (await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false)).changing.find(item => item.key === 'notes');
    assert.deepEqual(await notes(), { kind: 'skill', key: 'notes', name: 'notes', does: 'write', saves: 0, present: true }, 'Codex holds the version before the edit, kept already');
    await rm(join(b.home, '.codex/skills/notes'), { recursive: true });
    assert.deepEqual(await notes(), { kind: 'skill', key: 'notes', name: 'notes', does: 'write', saves: 0 }, 'no copy there: a first write');
  } finally { await b.cleanup(); }
});

test('A tool left out shows its own copy of an item its question names, read only: a skill’s listed files, an agent’s file, a server’s entry, nothing outside its own folders', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, CODEX.skill), skillText('Codex’s own notes.'));
    await writeFile(join(b.home, '.codex/skills/notes/extra.md'), 'Extra.\n');
    // A link from Codex's skills and agents folders to a folder outside them; a skill in Codex's own folder and the shared one
    // it also reads, and one in the shared one only (Codex's own copy is the one its question names and acts on).
    await mkdir(join(b.base, 'outside/away'), { recursive: true });
    await writeFile(join(b.base, 'outside/away/SKILL.md'), '---\nname: away\ndescription: Away.\n---\n\nOutside.\n');
    await writeFile(join(b.base, 'outside/spy.toml'), codexAgentText('Outside.'));
    await symlink(join(b.base, 'outside/away'), join(b.home, '.codex/skills/away'));
    await symlink(join(b.base, 'outside/spy.toml'), join(b.home, '.codex/agents/spy.toml'));
    for (const [root, body] of [['.codex/skills/twice', 'Codex’s twice.'], ['.agents/skills/twice', 'Shared twice.'], ['.agents/skills/shared', 'Shared only.']]) {
      await mkdir(join(b.home, root), { recursive: true });
      await writeFile(join(b.home, root, 'SKILL.md'), `---\nname: twice\ndescription: Twice.\n---\n\n${body}\n`);
    }
    const snapshots = await b.context.read(), before = await b.toolFiles();
    const file = (tool: HarnessId, kind: unknown, key: unknown, name?: unknown, home: unknown = b.home) => joiningFile(b.context, snapshots, home, tool, kind, key, name);
    const skill = await file('codex-cli', 'skill', 'notes');
    assert.deepEqual([skill?.text, skill?.files, skill?.directory], [skillText('Codex’s own notes.'), ['SKILL.md', 'extra.md'], join(b.home, '.codex/skills/notes')], 'SKILL.md first, with its folder');
    assert.equal((await file('codex-cli', 'skill', 'notes', 'extra.md'))?.text, 'Extra.\n', 'another file, by the name its tabs list');
    assert.match((await file('codex-cli', 'skill', 'twice'))?.text ?? '', /Codex’s twice\./, 'Codex’s own copy, though the shared folder has one too');
    const agent = await file('codex-cli', 'agent', 'reviewer'), entry = await file('codex-cli', 'mcp', 'docs');
    assert.deepEqual([agent?.text, agent?.files, entry?.files, entry?.directory], [codexAgentText('Review code.'), ['reviewer.toml'], ['config.toml'], join(b.home, '.codex')]);
    assert.match(entry?.blocks?.join('\n') ?? '', /docs-server/, 'Codex’s entry, in its blocks');
    assert.deepEqual(await Promise.all([
      file('codex-cli', 'skill', 'notes', undefined, '/another/home'), file('claude-cli', 'skill', 'notes'), file('pi-cli', 'skill', 'notes'),
      file('codex-cli', 'skill', 'notes', '../../../.claude/skills/notes/SKILL.md'), file('codex-cli', 'skill', 'notes', join(b.home, CODEX.skill)),
      file('codex-cli', 'agent', 'reviewer', 'reviewer.toml'), file('codex-cli', 'mcp', 'docs', 'config.toml'), file('codex-cli', 'plugin', 'notes'), file('codex-cli', 'skill', ''),
      file('codex-cli', 'skill', 'away'), file('codex-cli', 'agent', 'spy'), file('codex-cli', 'skill', 'shared'),
    ]), Array(12).fill(undefined), 'another home; a managed or absent tool; a path out of the folder; a file named for an agent or a server; no such kind or key; a link out of its folders; none in its own folder');
    await chooseTools(b.context, 'codex-cli', true);
    assert.equal(await file('codex-cli', 'skill', 'notes'), undefined, 'managed again, it is no longer read here');
    assert.deepEqual((await b.toolFiles()).sha256, before.sha256, 'nothing written in any tool');
  } finally { await b.cleanup(); }
});

test('A left-out agent’s or server’s file is checked against its folder before it is read, and only Pi’s agents open the agents record', async () => {
  const b = await box();
  try {
    await b.turnOn();
    await chooseTools(b.context, 'codex-cli', false);
    // An agents record from before the library whose migration can't run (a copy on it is no object): opening it throws.
    await writeFile(join(b.home, '.central-knot/agents.json'), JSON.stringify({ formatVersion: 2, items: { x: { name: 'x', state: 'shared', off: [], hash: 'h', copies: [null] } } }));
    const snapshots = await b.context.read(), file = (kind: string, key: string) => joiningFile(b.context, snapshots, b.home, 'codex-cli', kind, key, undefined);
    assert.equal((await file('agent', 'reviewer'))?.text, codexAgentText('Review code.'), 'Codex’s agent is found without the record (no migration reads every tool’s agents)');
    await rename(join(b.home, CODEX.config), join(b.base, 'outside.toml'));
    await symlink(join(b.base, 'outside.toml'), join(b.home, CODEX.config));
    assert.equal(await file('mcp', 'docs'), undefined, 'Codex’s settings file a link out of its folder');
  } finally { await b.cleanup(); }
});

test('Manage rejoin keeps malformed MCP bytes untouched, reports a kind stopped on its own record beside a write, and counts a saved copy apart from a blocked write', { skip: lockSkip }, async () => {
  // Owed MCP server with malformed config.toml + 0 owed items with malformed config.toml.
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    await chooseTools(b.context, 'codex-cli', false);
    const brokenToml = '[mcp_servers.docs\ncommand = "docs-server"\n';
    await writeFile(join(b.home, CODEX.config), brokenToml);
    // 0 MCP items owed (docs already applied before Codex left out): pass.servers.unread is empty, view carries unread + unreadReasons.
    await chooseTools(b.context, 'codex-cli', true);
    const zeroPass = await b.pass();
    const zeroView = await serversView(b.context, await b.managed());
    assert.deepEqual([zeroPass.servers?.unread, zeroView.unread, await b.read(CODEX.config)], [[], ['codex-cli'], brokenToml]);
    assert.match(zeroView.unreadReasons?.['codex-cli'] ?? '', /config\.toml could not be read as TOML/);
    // Now add a new On MCP server while Codex is left out: forecast names relay with the parse reason and pass.servers.unread carries it held.
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { ...docs().mcpServers, relay: { type: 'local', command: 'relay-server', tools: ['*'] } } }));
    await applyServers(b.context, await b.managed(), [{ key: 'relay', on: true, except: [] }]);
    const brokenJoin = await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false);
    assert.deepEqual([brokenJoin.unread, brokenJoin.held?.map(h => [h.kind, h.key, h.name])], [['mcp'], [['mcp', 'relay', 'relay']]]);
    assert.match(brokenJoin.held?.[0]?.reason ?? '', /config\.toml could not be read as TOML/);
    await chooseTools(b.context, 'codex-cli', true);
    const owedPass = await b.pass();
    const heldRelay = owedPass.servers?.unread?.filter(result => result.harness === 'codex-cli');
    assert.deepEqual(heldRelay?.map(r => [r.item, r.outcome, r.removal]), [['relay', 'held', false]]);
    assert.match(heldRelay?.[0]?.message ?? '', /config\.toml could not be read as TOML/);
    assert.equal(await b.read(CODEX.config), brokenToml);
  } finally { await b.cleanup(); }

  // One kind stopped on its own record (agents.json damaged) while another kind writes (todo skill) + one success beside one refusal (locked agents folder).
  const c = await box();
  try {
    await c.turnOn();
    await c.pass();
    await chooseTools(c.context, 'codex-cli', false);
    await mkdir(join(c.home, '.claude/skills/todo'), { recursive: true });
    await writeFile(join(c.home, '.claude/skills/todo/SKILL.md'), '---\nname: todo\ndescription: Todo.\n---\n\nDo things.\n');
    await applySkills(c.context, await c.managed(), [{ key: 'todo', on: true, except: [] }]);
    const savedAgents = await readFile(join(c.home, '.central-knot/agents.json'), 'utf8');
    await writeFile(join(c.home, '.central-knot/agents.json'), '{ not json');
    const forecast = await whatJoiningDoes(c.context, await c.managed(), 'codex-cli', false);
    assert.deepEqual([forecast.written, forecast.unread, (forecast as { stopped?: { kind: string; reason: string }[] }).stopped?.map(s => s.kind)], [1, [], ['agent']]);
    assert.match((forecast as { stopped?: { kind: string; reason: string }[] }).stopped?.[0]?.reason ?? '', /The agents record is damaged/);
    await chooseTools(c.context, 'codex-cli', true);
    const mixedStop = await c.pass();
    const aView = await agentsView(c.context, await c.managed());
    assert.deepEqual([mixedStop.skills?.results.filter(r => r.harness === 'codex-cli').map(r => [r.item, r.outcome]), aView.gate.state, (await syncGate(c.context)).state],
      [[['todo', 'written']], 'stopped', 'ready']);
    assert.match(aView.gate.state === 'stopped' ? aView.gate.reason : '', /The agents record is damaged/);
    // Restore agents.json; now one success (skills write) beside one refusal (locked agents folder holding a new agent).
    await writeFile(join(c.home, '.central-knot/agents.json'), savedAgents);
    await chooseTools(c.context, 'codex-cli', false);
    await mkdir(join(c.home, '.claude/skills/second'), { recursive: true });
    await writeFile(join(c.home, '.claude/skills/second/SKILL.md'), '---\nname: second\ndescription: Second.\n---\n\nSecond.\n');
    await applySkills(c.context, await c.managed(), [{ key: 'second', on: true, except: [] }]);
    await writeFile(join(c.home, '.claude/agents/planner.md'), '---\nname: planner\ndescription: Plans.\n---\n\nPlan work.\n');
    await applyAgents(c.context, await c.managed(), [{ key: 'planner', on: true, except: [] }]);
    const codexAgents = join(c.home, '.codex/agents');
    await withLock(codexAgents, 'dir-readonly', async () => {
      const mixForecast = await whatJoiningDoes(c.context, await c.managed(), 'codex-cli', false);
      assert.deepEqual([mixForecast.written, mixForecast.held?.map(h => [h.kind, h.key, h.name])], [1, [['agent', 'planner', 'planner']]]);
      assert.ok(mixForecast.held?.[0]?.reason.includes(codexAgents), mixForecast.held?.[0]?.reason ?? '');
      await chooseTools(c.context, 'codex-cli', true);
      const mixPass = await c.pass();
      assert.deepEqual(mixPass.skills?.results.filter(r => r.harness === 'codex-cli').map(r => [r.item, r.outcome]), [['second', 'written']]);
      assert.deepEqual(mixPass.agents?.unread?.filter(r => r.harness === 'codex-cli').map(r => [r.item, r.outcome]), [['planner', 'held']]);
      assert.ok(mixPass.agents?.unread?.[0]?.message.includes(codexAgents));
    });
  } finally { await c.cleanup(); }

  // A saved version (does: 'keep') and a blocked write (plugins.json damaged holding a plugin-linked skill) are counted apart.
  const d = await box();
  try {
    await d.turnOn();
    await d.pass();
    const skillsPath = join(d.home, '.central-knot/skills.json');
    const skillsRecord = JSON.parse(await readFile(skillsPath, 'utf8'));
    skillsRecord.items.notes.source = 'plug-1';
    skillsRecord.items.notes.versions[0].from = { how: 'source', link: 'plugin:kit@team' };
    await writeFile(skillsPath, JSON.stringify(skillsRecord));
    await chooseTools(d.context, 'codex-cli', false);
    await writeFile(join(d.home, CODEX.skill), skillText('Codex’s edited copy while left out.'));
    await writeFile(join(d.home, '.central-knot/plugins.json'), '{ damaged');
    const keepAndHold = await whatJoiningDoes(d.context, await d.managed(), 'codex-cli', false);
    assert.deepEqual([keepAndHold.kept, keepAndHold.written, keepAndHold.changing.map(item => [item.key, item.does, item.saves]), keepAndHold.held?.map(h => [h.kind, h.key])],
      [1, 0, [['notes', 'keep', 1]], [['skill', 'notes']]]);
    assert.match(keepAndHold.held?.[0]?.reason ?? '', /plugins record is damaged/i);
  } finally { await d.cleanup(); }

  // Synchronize everything take-in while Codex's skills folder is locked: reported once in results, not duplicated in unread.
  const e = await box();
  try {
    await e.turnOn();
    await e.pass();
    await setSyncEverything(e.context, true);
    await mkdir(join(e.home, '.claude/skills/auto-held'), { recursive: true });
    await writeFile(join(e.home, '.claude/skills/auto-held/SKILL.md'), '---\nname: auto-held\ndescription: Auto.\n---\n\nAuto.\n');
    await withLock(join(e.home, '.codex/skills'), 'dir-readonly', async () => {
      const first = await e.pass();
      assert.deepEqual(first.skills?.results.filter(r => r.harness === 'codex-cli').map(r => [r.item, r.outcome]), [['auto-held', 'held']]);
      assert.deepEqual(first.skills?.unread?.filter(r => r.harness === 'codex-cli'), [], 'already in results, so unread does not duplicate it');
      const next = await e.pass();
      assert.deepEqual(next.skills?.results.filter(r => r.harness === 'codex-cli'), [], 'later pass keeps results quiet');
      assert.deepEqual(next.skills?.unread?.filter(r => r.harness === 'codex-cli').map(r => [r.item, r.outcome]), [['auto-held', 'held']]);
    });
  } finally { await e.cleanup(); }
});

test('Manage forecast reports an edited or Off copy waiting in a read-only folder, and catches an owed update behind an unreadable applied copy', { skip: lockSkip }, async () => {
  // Read-only skills folder holding an edited copy (On) and an Off copy: forecast never promises a write or removal.
  const a = await box();
  try {
    await a.turnOn();
    await a.pass();
    await chooseTools(a.context, 'codex-cli', false);
    await writeFile(join(a.home, CODEX.skill), skillText('Codex’s edited copy while left out.'));
    const codexSkills = join(a.home, '.codex/skills');
    await withLock(codexSkills, 'dir-readonly', async () => {
      const editJoin = await whatJoiningDoes(a.context, await a.managed(), 'codex-cli', false);
      assert.deepEqual([editJoin.written, editJoin.kept, editJoin.changing.map(item => [item.key, item.does, item.saves]), editJoin.held?.map(h => [h.kind, h.key, h.name])],
        [0, 1, [['notes', 'keep', 1]], [['skill', 'notes', 'notes']]]);
      assert.ok(editJoin.held?.[0]?.reason.includes(codexSkills), editJoin.held?.[0]?.reason ?? '');
    });
    await applySkills(a.context, await a.managed(), [{ key: 'notes', on: false, except: [] }]);
    await withLock(codexSkills, 'dir-readonly', async () => {
      const offEdited = await whatJoiningDoes(a.context, await a.managed(), 'codex-cli', false);
      assert.deepEqual([offEdited.removed, offEdited.kept, offEdited.changing.map(item => [item.key, item.does, item.saves]), offEdited.held?.map(h => [h.kind, h.key, h.name])],
        [0, 1, [['notes', 'keep', 1]], [['skill', 'notes', 'notes']]]);
    });
    await writeFile(join(a.home, CODEX.skill), skillText());
    await withLock(codexSkills, 'dir-readonly', async () => {
      const offJoin = await whatJoiningDoes(a.context, await a.managed(), 'codex-cli', false);
      assert.deepEqual([offJoin.removed, offJoin.changing, offJoin.held?.map(h => [h.kind, h.key, h.name])], [0, [], [['skill', 'notes', 'notes']]]);
      assert.ok(offJoin.held?.[0]?.reason.includes(codexSkills), offJoin.held?.[0]?.reason ?? '');
    });
  } finally { await a.cleanup(); }

  // Unreadable applied agent file in Codex while Claude Code holds a newer edit: forecast sees the owed update from plan's chosen hash.
  const b = await box();
  try {
    await b.turnOn();
    await b.pass();
    await chooseTools(b.context, 'codex-cli', false);
    await writeFile(join(b.home, '.claude/agents/reviewer.md'), '---\nname: reviewer\ndescription: Reviews code.\n---\n\nUpdated in Claude Code.\n');
    const codexAgent = join(b.home, '.codex/agents/reviewer.toml');
    await withLock(codexAgent, 'file-unreadable', async () => {
      const staleJoin = await whatJoiningDoes(b.context, await b.managed(), 'codex-cli', false);
      assert.deepEqual([staleJoin.written, staleJoin.held?.map(h => [h.kind, h.key, h.name])], [0, [['agent', 'reviewer', 'reviewer']]]);
      assert.match(staleJoin.held?.[0]?.reason ?? '', /could not be read/);
    });
  } finally { await b.cleanup(); }
});
