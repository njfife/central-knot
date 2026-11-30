import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { connectRepo, pullRepo, pushRepo, repoItemFile, repoView, undoSettingsChange } from '../src/gitrepo.ts';
import { readHistory } from '../src/history.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import { agentsView, applyAgents, restoreAgent } from '../src/agents.ts';
import { tools, git, world, skill, skillText, live, rows, seedServerAndAgent, serverAndAgentOnTwo, edit, applySkillsIn, skillRows, restoreIn } from './gitrepo-world.ts';

test('Push puts the Managed set in the repo’s layout; another computer pulls it into its tools, Managed, and is then up to date', async () => {
  const box = await world();
  try {
    const first = await box.home('first');
    await skill(first, '.claude/skills', 'review');
    await writeFile(join(first.home, '.claude/skills/review/notes.log'), 'kept as-is\n');
    assert.ok(!(await applySkillsIn(first, [{ key: 'review', on: true, except: [] }])).stopped);
    await seedServerAndAgent(first);
    let view = live((await connectRepo(first, box.remote, '')).view);
    assert.equal(view.branch, 'main');
    assert.deepEqual(rows(view.outgoing), ['docs:added', 'planner:added', 'review:added']);
    assert.equal(view.pushBlocked, undefined, 'an empty repo can take a push at once');
    const pushed = await pushRepo(first);
    assert.equal(pushed.stopped, undefined);
    view = live(pushed.view);
    assert.deepEqual([view.incoming, view.outgoing], [[], []]);
    const noopPush = await pushRepo(first);
    assert.equal(noopPush.stopped, 'No ready changes to push.');
    assert.doesNotMatch(noopPush.stopped ?? '', /Managed set/);
    // The layout, as anyone browsing the repo sees it.
    assert.deepEqual(git(box.remote, 'ls-tree', '-r', '--name-only', 'main').split('\n'), ['agents/planner.md', 'mcp/docs.json', 'skills/review/SKILL.md', 'skills/review/notes.log']);
    assert.deepEqual(JSON.parse(git(box.remote, 'show', 'main:mcp/docs.json')), { type: 'stdio', command: 'docs-server', args: ['--port', '7'], env: { TOKEN: 'abc' } });
    assert.match(git(box.remote, 'show', 'main:agents/planner.md'), /model: opus/, 'Claude Code’s own agent file goes as written');
    // The repo is sent each agent's current version from Central Knot's library, so copies no tool can read just now change nothing.
    const planners = [join(first.home, '.copilot/agents/planner.agent.md'), join(first.home, '.claude/agents/planner.md')];
    const kept = await Promise.all(planners.map(file => readFile(file, 'utf8')));
    for (const file of planners) await writeFile(file, 'half saved');
    assert.deepEqual(live(await repoView(first)).outgoing, []);
    for (const [index, file] of planners.entries()) await writeFile(file, kept[index]);

    const second = await box.home('second');
    view = live((await connectRepo(second, box.remote, '')).view);
    assert.deepEqual(rows(view.incoming), ['docs:added', 'planner:added', 'review:added']);
    assert.equal((await skillRows(second)).length, 0, 'connecting writes nothing to the tools');
    // With Sync off, Pull still does what it shows (each item's pass runs for that item alone).
    const pulled = await pullRepo(second, { syncOn: false });
    assert.equal(pulled.stopped, undefined);
    assert.equal(pulled.pulled, 3);
    for (const root of ['.claude/skills', '.copilot/skills']) assert.equal(await readFile(join(second.home, root, 'review/notes.log'), 'utf8'), 'kept as-is\n');
    assert.ok((await skillRows(second)).find(item => item.key === 'review')!.on);
    const docs = (await serversView(second, tools)).items.find(server => server.key === 'docs')!;
    assert.ok(docs.on && docs.copies['copilot-cli'] && docs.copies['claude-cli'], 'in Claude Code too, written by the same pass');
    assert.ok((await agentsView(second, tools)).items.find(agent => agent.key === 'planner')!.on);
    assert.deepEqual((await agentsView(second, tools)).library!.planner.versions.map(version => version.from), [{ how: 'pulled' }], 'its version says where it came from');
    assert.match(await readFile(join(second.home, '.claude/agents/planner.md'), 'utf8'), /model: opus/);
    view = live(pulled.view);
    assert.deepEqual([view.incoming, view.outgoing, view.base?.id], [[], [], view.latest?.id]);
    // A skill, an MCP server or an agent Pull brought in is in Central Knot now: its entry turns it off, which takes it out of
    // every tool and keeps it.
    const addedBy = (key: string, kind = 'added') => readHistory(second).then(events => events.find(event => event.key === key && event.kind === kind)!);
    const serverIn = await addedBy('mcp:docs', 'on');
    assert.deepEqual([serverIn.via, serverIn.cause], ['repo', 'pulled']);
    assert.equal((await restoreServer(second, tools, serverIn.id)).stopped, undefined);
    const skillIn = await addedBy('review', 'on');
    assert.deepEqual([skillIn.via, skillIn.cause, skillIn.losers.map(loser => loser.tool).sort()], ['repo', 'pulled', tools]);
    assert.equal((await restoreIn(second, skillIn.id)).stopped, undefined);
    const takenIn = await addedBy('agent:planner', 'on');
    assert.deepEqual([takenIn.via, takenIn.cause], ['repo', 'pulled']);
    assert.equal((await restoreAgent(second, tools, takenIn.id)).stopped, undefined);
    assert.deepEqual((await serversView(second, tools)).items.map(server => [server.key, server.on, Object.keys(server.copies)]), [['docs', false, []]]);
    assert.deepEqual((await skillRows(second)).map(item => [item.key, item.on, Object.keys(item.copies)]), [['review', false, []]]);
    assert.deepEqual((await agentsView(second, tools)).items.map(agent => [agent.key, agent.on, Object.keys(agent.copies)]), [['planner', false, []]]);
    // A push when every outgoing change is held refuses with held-specific wording.
    await skill(first, '.claude/skills', 'linked');
    await applySkillsIn(first, [{ key: 'linked', on: true, except: [] }]);
    await rm(join(first.home, '.central-knot/items/skills/linked'), { recursive: true, force: true });
    assert.deepEqual(live(await repoView(first)).outgoing.map(row => [row.name, Boolean(row.held)]), [['linked', true]]);
    assert.equal((await pushRepo(first)).stopped, 'Nothing to push: every outgoing change here is held.');
  } finally { await box.cleanup(); }
});

test('An MCP server’s edit and an agent setting only Claude Code has arrive through Pull; that setting’s Pull has its own Undo and Redo', async () => {
  const box = await world();
  try {
    const { first, second, firstPlanner, secondPlanner } = await serverAndAgentOnTwo(box);
    await writeFile(join(first.home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { docs: { type: 'local', command: 'docs-server', args: ['--port', '8'], env: { TOKEN: 'abc' }, tools: ['*'] } } }));
    await applyServers(first, tools, [], { settleMs: 0 });
    await edit(firstPlanner, 'model: opus', 'model: sonnet');
    assert.deepEqual(rows(live(await repoView(first)).outgoing), ['docs:changed', 'planner:changed']);
    await pushRepo(first);
    await pullRepo(second);
    assert.deepEqual(JSON.parse(await readFile(join(second.home, '.copilot/mcp-config.json'), 'utf8')).mcpServers.docs.args, ['--port', '8']);
    assert.match(await readFile(secondPlanner, 'utf8'), /model: sonnet/);
    const settings = (await readHistory(second)).filter(event => event.key === 'agent:planner' && event.via === 'repo').at(-1)!;
    await applyAgents(second, tools, []);
    assert.equal((await undoSettingsChange(second, settings.id)).stopped, undefined, 'Undo still works after a sync pass');
    assert.match(await readFile(secondPlanner, 'utf8'), /model: opus/, 'Undo of a settings-only pull puts the earlier file back');
    const redo = (await readHistory(second)).find(event => event.undoneBy === undefined && event.kind === 'restored' && event.key === 'agent:planner')!;
    assert.equal((await undoSettingsChange(second, redo.id)).stopped, undefined, 'and Redo puts the pulled one back');
    assert.match(await readFile(secondPlanner, 'utf8'), /model: sonnet/);
    // An edit made since is never undone away.
    const redone = (await readHistory(second)).find(event => event.undoneBy === undefined && event.kind === 'restored' && event.key === 'agent:planner')!;
    await writeFile(secondPlanner, `${await readFile(secondPlanner, 'utf8')}Also check the tests.\n`);
    assert.match((await undoSettingsChange(second, redone.id)).stopped ?? '', /edited since/);
  } finally { await box.cleanup(); }
});

test('A repo change to an agent comes in though one tool’s copy can’t be read just now; that tool gets it once its copy reads again', async () => {
  const box = await world();
  try {
    const { first, second, firstPlanner, secondPlanner } = await serverAndAgentOnTwo(box);
    const secondCopilot = join(second.home, '.copilot/agents/planner.agent.md');
    const readable = await readFile(secondCopilot, 'utf8');
    await writeFile(secondCopilot, 'half saved');
    await edit(firstPlanner, 'Plan carefully.', 'Plan in small steps.');
    await applyAgents(first, tools, []);
    await pushRepo(first);
    assert.equal((await pullRepo(second)).pulled, 1);
    assert.match(await readFile(secondPlanner, 'utf8'), /Plan in small steps/);
    assert.equal(await readFile(secondCopilot, 'utf8'), 'half saved', 'a copy that can’t be read is never written over');
    await writeFile(secondCopilot, readable);
    await applyAgents(second, tools, []);
    assert.match(await readFile(secondCopilot, 'utf8'), /Plan in small steps/);
  } finally { await box.cleanup(); }
});

test('Push sends every server in Central Knot, On or Off, with Claude Code’s own fields for it; a server only found is not sent', async () => {
  const box = await world();
  try {
    const first = await box.home('first');
    await writeFile(join(first.home, '.claude.json'), JSON.stringify({ mcpServers: { docs: { type: 'stdio', command: 'docs-server', timeout: 30 }, found: { type: 'stdio', command: 'found-server' } } }));
    await writeFile(join(first.home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { off: { type: 'local', command: 'off-server', tools: ['*'] } } }));
    assert.ok(!(await applyServers(first, tools, [{ key: 'docs', on: true, except: [] }, { key: 'off', on: true, except: [] }])).stopped);
    assert.ok(!(await applyServers(first, tools, [{ key: 'off', on: false, except: [], seenOn: true }])).stopped);
    await connectRepo(first, box.remote, '');
    await pushRepo(first);
    assert.deepEqual(git(box.remote, 'ls-tree', '-r', '--name-only', 'main').split('\n').filter(path => path.startsWith('mcp/')), ['mcp/docs.json', 'mcp/off.json']);
    assert.deepEqual(JSON.parse(git(box.remote, 'show', 'main:mcp/docs.json')), { type: 'stdio', command: 'docs-server', timeout: 30 });
  } finally { await box.cleanup(); }
});

test('The repo’s own copy of an item is read at the commit the page shows, its paths from that commit: a skill’s files with SKILL.md first, a server’s JSON, an agent’s file, the base instructions; never a submodule, a tag or tree, or a name the commit doesn’t hold', async () => {
  const box = await world();
  try {
    const author = join(box.base, 'author');
    const files: Record<string, string | Buffer> = {
      'skills/review/SKILL.md': skillText('review'), 'skills/review/README.md': 'Read me.\n', 'skills/review/notes/usage.md': 'How to use it.\n',
      'skills/review/logo.png': Buffer.from([0x89, 0x50, 0, 1]), 'skills/review/big.txt': 'x'.repeat(1024 * 1024 + 1), 'skills/review/empty.md': '',
      'mcp/docs.json': '{ "command": "docs-server" }\n', 'agents/planner.md': '---\nname: planner\ndescription: Plans work.\n---\n\nPlan carefully.\n', 'instructions/base.md': 'Be brief.\n',
    };
    for (const [path, bytes] of Object.entries(files)) { await mkdir(join(author, path, '..'), { recursive: true }); await writeFile(join(author, path), bytes); }
    const commit = (message: string) => git(author, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '--quiet', '-m', message);
    git(author, 'init', '--quiet', '--initial-branch=main');
    git(author, 'add', '-A');
    // A submodule inside a skill, and a skill that is one: neither has a file to show.
    for (const path of ['skills/review/vendor', 'skills/vendored']) git(author, 'update-index', '--add', '--cacheinfo', `160000,${'a'.repeat(40)},${path}`);
    commit('start');
    git(author, '-c', 'user.name=a', '-c', 'user.email=a@b', 'tag', '-a', '-m', 'one', 'v1');
    git(author, 'push', '--quiet', box.remote, 'HEAD:main', 'refs/tags/v1');
    const here = await box.home('here');
    const at = live((await connectRepo(here, box.remote, '')).view).latest!.id;
    const read = (key: string, file?: string, id = at) => repoItemFile(here, id, key, file);
    const reviewFiles = ['SKILL.md', 'README.md', 'big.txt', 'empty.md', 'logo.png', 'notes/usage.md'];
    assert.deepEqual(await read('review'), { files: reviewFiles, text: skillText('review') });
    assert.deepEqual(await Promise.all(['notes/usage.md', 'empty.md', 'logo.png'].map(file => read('review', file))), [
      { files: reviewFiles, text: 'How to use it.\n' }, { files: reviewFiles, text: '' }, { files: reviewFiles, note: 'Not a text file.' }]);
    // A file over 1 MB is said to be one from its size alone: its bytes are never read into memory (git's own trace of what ran).
    const trace = join(box.base, 'git-trace.log');
    process.env.GIT_TRACE = trace;
    try { assert.deepEqual(await read('review', 'big.txt'), { files: reviewFiles, note: 'Over 1 MB, so not shown here.' }); } finally { delete process.env.GIT_TRACE; }
    assert.doesNotMatch(await readFile(trace, 'utf8'), /cat-file --batch/);
    assert.deepEqual(await Promise.all(['mcp:docs', 'agent:planner', 'instructions:base'].map(key => read(key))), [
      { files: ['docs.json'], text: files['mcp/docs.json'] }, { files: ['planner.md'], text: files['agents/planner.md'] }, { files: ['base.md'], text: 'Be brief.\n' }]);
    // Nothing for a submodule, a path the page makes up, a key the commit doesn't hold, or an id that isn't this full commit's.
    assert.deepEqual(await Promise.all([read('review', 'vendor'), read('review', '../../mcp/docs.json'), read('vendored'), read('skills/review/SKILL.md'), read('nope'),
      read('review', undefined, at.slice(0, 7)), read('review', undefined, at.toUpperCase()), read('review', undefined, 'f'.repeat(40)),
      read('review', undefined, git(author, 'rev-parse', 'v1')), read('review', undefined, git(author, 'rev-parse', 'HEAD^{tree}'))]), Array(10).fill(undefined));
    // A later commit is read at its own id; the one the page showed before still reads as it was.
    await writeFile(join(author, 'skills/review/SKILL.md'), skillText('review', 'Changed.'));
    git(author, 'add', '-A');
    commit('change');
    git(author, 'push', '--quiet', box.remote, 'HEAD:main');
    const later = live(await repoView(here, { check: true })).latest!.id;
    assert.deepEqual([(await read('review', undefined, later))?.text, (await read('review'))?.text], [skillText('review', 'Changed.'), skillText('review')]);
  } finally { await box.cleanup(); }
});

test('A submodule whose commit is in the clone, named as a skill’s SKILL.md or a server’s file, never runs into the items read beside it: the skill is held, the server’s file left as it is', async () => {
  const box = await world();
  try {
    const author = join(box.base, 'author');
    const commit = (message: string) => { git(author, 'add', '-A'); git(author, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '--quiet', '-m', message); };
    await mkdir(join(author, 'mcp'), { recursive: true });
    await mkdir(join(author, 'skills/tidy'), { recursive: true });
    await writeFile(join(author, 'skills/tidy/SKILL.md'), skillText('tidy'));
    await writeFile(join(author, 'mcp/docs.json'), '{ "command": "docs-server" }\n');
    git(author, 'init', '--quiet', '--initial-branch=main');
    commit('start');
    // Each points at the first commit, which the clone holds: read as a file, its bytes would run into the next item's.
    const first = git(author, 'rev-parse', 'HEAD');
    for (const path of ['skills/sub/SKILL.md', 'mcp/aaa.json']) git(author, 'update-index', '--add', '--cacheinfo', `160000,${first},${path}`);
    git(author, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '--quiet', '-m', 'submodules');
    git(author, 'push', '--quiet', box.remote, 'HEAD:main');
    const here = await box.home('here');
    const view = live((await connectRepo(here, box.remote, '')).view);
    // mcp/aaa.json, a submodule, lists no row.
    assert.deepEqual(view.incoming.map(row => [row.name, row.held ?? '']).sort(), [
      ['docs', ''], ['sub', 'It contains a submodule (skills/sub/SKILL.md), which Central Knot does not put in your tools.'], ['tidy', '']]);
  } finally { await box.cleanup(); }
});
