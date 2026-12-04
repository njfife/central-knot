import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { discover } from '../src/discovery.ts';
import { harnessIds } from '../src/harnesses.ts';
import { agentsView, applyAgents } from '../src/agents.ts';
import { managedNow } from '../src/share.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import { applyServers, serversView } from '../src/servers.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { recordReadable } from '../src/plugins.ts';
import { placedAloneIn, pluginOffIn, pluginOnIn, pluginUnreadIn, withPluginOnly } from '../src/pluginrows.ts';
import { hashesOf, libraryWords, sentences, type LibraryRow } from '../src/libraryrow.ts';
import { takesPlugins } from '../src/presence.ts';
import type { ShareContext } from '../src/share.ts';
import type { HarnessId, HomeView } from '../src/types.ts';

const text = (name: string) => `---\nname: ${name}\ndescription: The ${name} skill.\n---\n\nBody.\n`;
const exists = (path: string) => lstat(path).then(() => true, () => false);
const put = async (path: string, content: string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, content); };

test('a tool that has a skill through an installed plugin has it another way, and gets no separate copy', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugin-skills-')));
  const home = join(base, 'home');
  try {
    // Pi has the skill as its own item (as a plugin's parts leave it); Copilot CLI is here with nothing.
    await put(join(home, '.pi/agent/skills/triage/SKILL.md'), text('triage'));
    await put(join(home, '.pi/agent/skills/notes/SKILL.md'), text('notes'));
    await mkdir(join(home, '.copilot'), { recursive: true });
    // Claude Code has the plugin: its copy holds `triage` and `notes`, and Claude Code also has its own copy of `notes`.
    const copy = join(home, '.claude/plugins/cache/team/issue-tracker/1.2.0');
    await put(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'issue-tracker', version: '1.2.0' }));
    await put(join(copy, 'skills/triage/SKILL.md'), text('triage'));
    await put(join(copy, 'skills/notes/SKILL.md'), text('notes'));
    await put(join(home, '.claude/skills/notes/SKILL.md'), text('notes'));
    // A skill of Pi's own that only shares its name with one of the plugin's: another skill.
    await put(join(home, '.pi/agent/skills/standup/SKILL.md'), text('standup'));
    await put(join(copy, 'skills/standup/SKILL.md'), '---\nname: standup\ndescription: Something else entirely.\n---\n\nOther.\n');
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'issue-tracker@team': [{ scope: 'user', installPath: copy, version: '1.2.0' }] } }));
    const read = () => Promise.all(harnessIds.map(harness => discover({ home, mode: 'custom', harness })));
    const context: ShareContext = { home, mode: 'custom', read, build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real') };

    const tools = await managedNow(context, await read());
    const facts = (await skillsView(context, tools)).items;
    const triage = facts.find(skill => skill.key === 'triage')!;
    assert.deepEqual(triage.plugin, { 'claude-cli': { plugin: 'issue-tracker', marketplace: 'team', version: '1.2.0', name: 'triage' } });
    assert.match(triage.anotherWay?.['claude-cli'] ?? '', /^Claude Code has this skill through the plugin issue-tracker \(version 1\.2\.0\), so no separate copy is placed there\.$/);
    // A copy of its own is the tool's copy, whatever a plugin also holds: no plugin row for it there.
    assert.equal(facts.find(skill => skill.key === 'notes')!.plugin, undefined);
    // A name alone doesn't make two skills one: Pi's own standup stays an ordinary skill Claude Code has no copy of.
    const standup = facts.find(skill => skill.key === 'standup')!;
    assert.deepEqual([standup.plugin, standup.anotherWay?.['claude-cli']], [undefined, undefined]);

    // Taken in: the tool without it gets a copy; the tool with the plugin gets none beside it.
    const result = await applySkills(context, tools, [{ key: 'triage', on: true, except: [] }]);
    assert.equal(result.stopped, undefined);
    assert.deepEqual([await exists(join(home, '.copilot/skills/triage/SKILL.md')), await exists(join(home, '.claude/skills/triage'))], [true, false]);
    assert.equal((await applySkills({ ...context, settleMs: 0 }, tools, [])).writes, 0, 'and it stays so');
    // Taken in where a tool has it through the plugin and a copy of its own: that copy, never Central Knot's, stays (both ways).
    await applySkills(context, tools, [{ key: 'notes', on: true, except: [] }]);
    assert.equal(await readFile(join(home, '.claude/skills/notes/SKILL.md'), 'utf8'), text('notes'));

    // The plugin turned off in Claude Code still holds the skill there: said so, and still no separate copy.
    await put(join(home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'issue-tracker@team': false } }));
    const off = (await skillsView(context, tools)).items.find(skill => skill.key === 'triage')!;
    assert.equal(off.plugin?.['claude-cli']?.off, true);
    assert.match(off.anotherWay?.['claude-cli'] ?? '', /turned off there/);
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('an MCP server or agent a tool has through a plugin is not claimed by its name alone, nor by a part of its name waiting to be moved to the library, and while one waits nothing of that name is taken in or written', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugin-parts-')));
  const home = join(base, 'home');
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  try {
    // Codex has both as its own items (as a plugin's parts leave them); Copilot CLI has the server as the person's own, and no agent.
    await put(join(home, '.codex/config.toml'), '[mcp_servers.issues]\ncommand = "npx"\nargs = ["-y", "@example/issues-mcp"]\n');
    await put(join(home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'npx', args: ['-y', '@example/issues-mcp'], tools: ['*'] } } }));
    await put(join(home, '.codex/agents/triager.toml'), 'name = "triager"\ndescription = "Sorts issues"\ndeveloper_instructions = "Sort new issues."\n');
    await mkdir(join(home, '.copilot/agents'), { recursive: true });
    await put(join(home, '.claude.json'), '{}\n');
    // Claude Code has the plugin, which holds a server and an agent of those names.
    const copy = join(home, '.claude/plugins/cache/team/issue-tracker/1.2.0');
    await put(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'issue-tracker', version: '1.2.0' }));
    await put(join(copy, '.mcp.json'), JSON.stringify({ mcpServers: { issues: { command: 'npx', args: ['-y', '@example/issues-mcp'] } } }));
    await put(join(copy, 'agents/triager.md'), '---\nname: triager\ndescription: Sorts issues\n---\n\nSort new issues.\n');
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'issue-tracker@team': [{ scope: 'user', installPath: copy, version: '1.2.0' }] } }));
    const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real') };
    // Identical-content found copies match Claude Code's plugin before setup; differing content (name alone) does not.
    assert.equal((await serversView(context, tools)).items.find(item => item.key === 'issues')!.plugin?.['claude-cli']?.plugin, 'issue-tracker');
    assert.equal((await agentsView(context, tools)).items.find(item => item.key === 'triager')!.plugin?.['claude-cli']?.plugin, 'issue-tracker');
    await put(join(home, '.codex/config.toml'), '[mcp_servers.issues]\ncommand = "npx"\nargs = ["-y", "@example/other-issues-mcp"]\n');
    await put(join(home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'npx', args: ['-y', '@example/other-issues-mcp'], tools: ['*'] } } }));
    await put(join(home, '.codex/agents/triager.toml'), 'name = "triager"\ndescription = "Sorts issues"\ndeveloper_instructions = "Sort bugs another way."\n');
    assert.equal((await serversView(context, tools)).items.find(item => item.key === 'issues')!.plugin, undefined);
    assert.equal((await agentsView(context, tools)).items.find(item => item.key === 'triager')!.plugin, undefined);
    // Restore identical copies before writing plugin-parts.json: while a part waits to be moved, hideParts marks copies unseen so plugin stays undefined.
    await put(join(home, '.codex/config.toml'), '[mcp_servers.issues]\ncommand = "npx"\nargs = ["-y", "@example/issues-mcp"]\n');
    await put(join(home, '.copilot/mcp-config.json'), JSON.stringify({ mcpServers: { issues: { type: 'local', command: 'npx', args: ['-y', '@example/issues-mcp'], tools: ['*'] } } }));
    await put(join(home, '.codex/agents/triager.toml'), 'name = "triager"\ndescription = "Sorts issues"\ndeveloper_instructions = "Sort new issues."\n');
    await put(join(home, '.central-knot/plugin-parts.json'), JSON.stringify({ installs: [{ source: '/markets/team', marketName: 'team', plugin: 'issue-tracker', version: '1.2.0', tool: 'codex-cli', at: '2026-11-10T00:00:00.000Z', digest: 'd',
      items: [{ kind: 'mcp', name: 'issues', hash: 'h' }, { kind: 'agent', name: 'triager', hash: 'h' }] }] }));

    const server = (await serversView(context, tools)).items.find(item => item.key === 'issues')!;
    // Codex's entry is the plugin's part there, and Copilot CLI's of that name his own: both wait (partsmigrate.ts hideParts).
    const waiting = 'A plugin’s part of this name is waiting to be moved to the library, so nothing changes here until it is.';
    assert.deepEqual([server.plugin, server.unseen?.['codex-cli'], server.unseen?.['copilot-cli']], [undefined, waiting, waiting]);
    const agent = (await agentsView(context, tools)).items.find(item => item.key === 'triager')!;
    assert.deepEqual([agent.plugin, agent.unseen?.['codex-cli']], [undefined, waiting]);
    const before = [await readFile(join(home, '.claude.json'), 'utf8'), await readFile(join(home, '.codex/config.toml'), 'utf8'), await readFile(join(home, '.copilot/mcp-config.json'), 'utf8')];
    const served = await applyServers(context, tools, [{ key: 'issues', on: true, except: [] }]);
    const sorted = await applyAgents(context, tools, [{ key: 'triager', on: true, except: [] }]);
    assert.deepEqual([served.results[0]?.message, sorted.results[0]?.message], ['No tool has a copy of it to take in any more.', 'No tool has a copy of it to take in any more.']);
    assert.deepEqual([await readFile(join(home, '.claude.json'), 'utf8'), await readFile(join(home, '.codex/config.toml'), 'utf8'), await readFile(join(home, '.copilot/mcp-config.json'), 'utf8')], before);
    assert.deepEqual([await exists(join(home, '.copilot/agents/triager.agent.md')), await exists(join(home, '.claude/agents/triager.md'))], [false, false]);
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('closed placeTag from assembled home facts distinguishes a disabled native Codex plugin and excludes an unreadable or missing-cache Codex plugin from confirmed absence', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugin-placetag-')));
  const home = join(base, 'home');
  const six: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const pluginTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const skillTag = sentences(libraryWords.skills).placeTag;
  try {
    // Market + Claude Code installed copy (enabled), Copilot CLI standalone copy (placed alone), Pi/OpenCode/Antigravity empty.
    for (const folder of ['.copilot', '.codex', '.pi/agent', '.config/opencode', '.gemini/config', '.central-knot']) {
      await mkdir(join(home, folder), { recursive: true });
    }
    const claudeCopy = join(home, '.claude/plugins/cache/ck-test-market/release-helper/0.4.1');
    await put(join(claudeCopy, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'release-helper', version: '0.4.1' }));
    await put(join(claudeCopy, 'skills/release-notes/SKILL.md'), text('release-notes'));
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'release-helper@ck-test-market': [{ scope: 'user', installPath: claudeCopy, version: '0.4.1' }] } }));
    await put(join(home, '.copilot/skills/release-notes/SKILL.md'), text('release-notes'));
    await put(join(home, '.central-knot/plugins.json'), JSON.stringify({
      formatVersion: 1, tools: six, knows: six,
      plugins: [{ id: 'seeded-release', source: '/markets/ck-test-market', marketName: 'ck-test-market', plugin: 'release-helper', on: true, except: six.slice(1), alone: { 'copilot-cli': ['skill:release-notes'] } }],
    }));

    const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real') };
    // Take release-notes into the library placed alone in Copilot CLI (no standalone copy in Codex, Pi, OpenCode, or Antigravity),
    // then link it to seeded-release with only the non-plugin tools in except (matching pluginlibrary.ts placeAlone).
    const took = await applySkills(context, six, [{ key: 'release-notes', on: true, except: ['codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] }]);
    assert.equal(took.stopped, undefined);
    const skillsRecordPath = join(home, '.central-knot/skills.json');
    const skillsRecord = JSON.parse(await readFile(skillsRecordPath, 'utf8'));
    skillsRecord.items['release-notes'].source = 'seeded-release';
    skillsRecord.items['release-notes'].except = ['pi-cli', 'opencode-cli', 'antigravity-cli'];
    await writeFile(skillsRecordPath, `${JSON.stringify(skillsRecord, null, 2)}\n`);

    const assemble = async (tools: HarnessId[]) => {
      const skills = await skillsView(context, tools);
      const pctx = { home, dataDir: '', binaries: {} };
      const pluginItems = await readPluginItems(pctx, tools);
      const unread: HarnessId[] = [];
      for (const tool of tools.filter(takesPlugins)) if (!(await recordReadable(pctx, tool))) unread.push(tool);
      const fakeHome = { skills, pluginItems, profiles: { profiles: [], plugins: [] }, ...(unread.length ? { pluginRecordsUnread: unread } : {}) } as unknown as HomeView;
      const fact = skills.items.find(each => each.key === 'release-notes')!;
      const item = skills.library['release-notes']!;
      const row: LibraryRow = {
        key: fact.key, name: fact.name, fromSource: fact.fromSource, unseen: fact.unseen, plan: fact.plan,
        cannot: fact.cannot, hashes: hashesOf(fact.copies), loads: fact.loads, alsoLoads: fact.alsoLoads,
        anotherWay: fact.anotherWay, switchedOff: fact.switchedOff,
        aloneIn: placedAloneIn(fakeHome, 'skills', fact),
        pluginOn: pluginOnIn(fakeHome, 'skills', fact),
        pluginOff: pluginOffIn(fakeHome, 'skills', fact),
        pluginUnread: pluginUnreadIn(fakeHome, 'skills', fact),
        getsWithPlugin: withPluginOnly(fakeHome, 'skills', fact),
      };
      return { fact, item, row, pluginItems };
    };

    // 1. Disabled native Codex plugin (enabled = false, cached skill readable): Codex is named as turned off, NEVER under "not in",
    //    and when no other tools are absent the tooltip does not promise the switch puts it in.
    const codexCopy = join(home, '.codex/plugins/cache/ck-test-market/release-helper/0.4.1');
    await put(join(codexCopy, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'release-helper', version: '0.4.1' }));
    await put(join(codexCopy, 'skills/release-notes/SKILL.md'), text('release-notes'));
    await put(join(home, '.codex/config.toml'), '[plugins."release-helper@ck-test-market"]\nenabled = false\n');

    const disabledSix = await assemble(six);
    assert.deepEqual(disabledSix.row.pluginOff, ['codex-cli']);
    assert.deepEqual(disabledSix.row.pluginUnread, []);
    const disabledSixTag = skillTag(disabledSix.row, disabledSix.item, six)!;
    assert.equal(disabledSixTag.text, 'in 2 of 6 tools · not in Pi, OpenCode and Antigravity · turned off in Codex');
    assert.equal(disabledSixTag.text.includes('not in Codex'), false);
    assert.ok(disabledSixTag.title.includes('Codex has it turned off through its plugin. Its line in the opened row turns it on.'));

    const disabledThree = await assemble(pluginTools);
    const disabledThreeTag = skillTag(disabledThree.row, disabledThree.item, pluginTools)!;
    assert.equal(disabledThreeTag.text, 'turned off in Codex');
    assert.equal(disabledThreeTag.title.includes('puts it in'), false, 'disabled plugin tooltip never promises a switch puts a copy in');

    // 2. Unreadable / missing-cache native Codex plugin (listed enabled in config.toml, cache removed -> install.problem):
    //    Codex is excluded from confirmed absence ("not in") while preserving the observed loaded count (2 of 6).
    await rm(join(home, '.codex/plugins/cache'), { recursive: true, force: true });
    await put(join(home, '.codex/config.toml'), '[plugins."release-helper@ck-test-market"]\nenabled = true\n');

    const missingSix = await assemble(six);
    assert.ok(missingSix.pluginItems.some(each => each.tool === 'codex-cli' && each.plugin === 'release-helper' && !!each.problem));
    assert.deepEqual(missingSix.row.pluginOff, []);
    assert.deepEqual(missingSix.row.pluginUnread, ['codex-cli']);
    const missingSixTag = skillTag(missingSix.row, missingSix.item, six)!;
    assert.equal(missingSixTag.text, 'in 2 of 6 tools · not in Pi, OpenCode and Antigravity');
    assert.equal(missingSixTag.text.includes('Codex'), false);

    // 3. Unreadable Codex config.toml (pluginRecordsUnread): Codex is also excluded from confirmed absence.
    await put(join(home, '.codex/config.toml'), '[[[invalid toml\n');
    const unreadSix = await assemble(six);
    assert.deepEqual(unreadSix.row.pluginUnread, ['codex-cli']);
    const unreadSixTag = skillTag(unreadSix.row, unreadSix.item, six)!;
    assert.equal(unreadSixTag.text, 'in 2 of 6 tools · not in Pi, OpenCode and Antigravity');
    assert.equal(unreadSixTag.text.includes('Codex'), false);
  } finally { await rm(base, { recursive: true, force: true }); }
});
