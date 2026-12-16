// Worked examples of the strip on each tool's card on the Instructions page, "Hooks that can add text" (or Pi's packages,
// OpenCode's plugins): what it says of the plugins installed in the tool (sessionhooks.ts sessionStrip, from HomeView
// pluginItems) and of what the tool's own settings name (read by pluginitems.ts sessionSettings). Nothing here runs a hook:
// the commands are plain strings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { withLock } from './fslock.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { discover } from '../src/discovery.ts';
import { instructionsView } from '../src/instructions.ts';
import * as sessionHooks from '../src/sessionhooks.ts';
const { HOOK_RUN_WARN, ORIGIN_COLOURS, hookFoldLabel, originMark, sessionStrip } = sessionHooks;
import { readPluginItems, sessionSettings } from '../src/pluginitems.ts';
import { installedImpact } from '../src/pluginswitch.ts';
import { hookEventLabel, outcomes, sessionTextCardNote, sessionTextNote } from '../src/pluginoutcomes.ts';
import type { ShareContext } from '../src/share.ts';
import type { DeclaredHook, HarnessId, InstalledPlugin } from '../src/types.ts';

const plugin = (tool: HarnessId, name: string, hooks: DeclaredHook[], extra: Partial<InstalledPlugin> = {}): InstalledPlugin =>
  ({ tool, plugin: name, marketName: 'team', source: '/markets/team', listed: true, items: [], hooks, ...extra });
/** A hook its plugin's hooks.json declares, run by a shell; `more` gives its matcher or another launch. */
const declared = (event: string, shell: string, at = 0, more: Partial<DeclaredHook> = {}): DeclaredHook => ({ declaredIn: '/copy/hooks/hooks.json', event, at, launch: { shell }, ...more });
const atStart = (...shells: string[]) => shells.map((shell, at) => declared('SessionStart', shell, at));
/** What the strip shows: each origin by name, with when each of its hooks runs and its command. */
const shown = (strip: ReturnType<typeof sessionStrip>) => strip?.groups.map(group => [group.name, group.hooks.map(hook => [hook.when, hook.command])]);
const START = 'when a session starts', PROMPT = 'when you send a prompt';
const put = async (path: string, text: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, text); };

test('a plugin’s hooks that can add text are one group under its name, each with when it runs and its command, arguments kept', () => {
  const helper = plugin('claude-cli', 'release-helper', [
    declared('PreToolUse', 'echo checked'),
    declared('SessionStart', 'echo hello'),
    declared('SessionStart', '', 1, { launch: { program: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/hooks/remind.mjs', '--days', '2'] } }),
    declared('UserPromptSubmit', './check "two words"'),
    // A hook that starts no program (a prompt hook, one that calls a URL) is not one of these.
    { declaredIn: '/copy/hooks/hooks.json', event: 'UserPromptSubmit', at: 1 },
  ]);
  const strip = sessionStrip('claude-cli', [helper], {});
  assert.deepEqual(shown(strip), [['release-helper', [
    [START, 'echo hello'], [START, 'node ${CLAUDE_PLUGIN_ROOT}/hooks/remind.mjs --days 2'], [PROMPT, './check "two words"'],
  ]]]);
  // Its page holds its switch; Claude Code takes a hook's text as it is, so it has no note.
  assert.deepEqual([strip!.groups[0]!.plugin, strip!.note], [helper, undefined]);
});

test('the strip has its kind and no standing prose paragraph, and no hook’s row repeats a standing note', () => {
  const strip = sessionStrip('claude-cli', [plugin('claude-cli', 'a', atStart('one', 'two'))], {})! as unknown as { kind: string; groups: { hooks: { when: string }[] }[] };
  assert.equal(strip.kind, 'hooks');
  assert.equal('about' in strip, false);
  assert.ok(strip.groups.every(group => group.hooks.every(hook => !/known only/.test(hook.when))));
});

test('can it add text is each tool’s own rule: Copilot CLI takes only start-of-session hooks, and each tool knows only its own event names', () => {
  const hooks = [declared('sessionStart', './start.sh'), declared('SessionStart', './Start.sh'), declared('userPromptSubmitted', './prompt.sh'), declared('UserPromptSubmit', './Prompt.sh')];
  const commands = (tool: HarnessId) => sessionStrip(tool, [plugin(tool, 'p', hooks)], {})?.groups.flatMap(group => group.hooks.map(hook => hook.command));
  assert.deepEqual(commands('copilot-cli'), ['./start.sh', './Start.sh']);
  assert.deepEqual(commands('claude-cli'), ['./Start.sh', './Prompt.sh']);
  assert.deepEqual(commands('codex-cli'), ['./Start.sh', './Prompt.sh']);
  // Copilot CLI with only prompt hooks: no row, and its note says why.
  const prompts = sessionStrip('copilot-cli', [plugin('copilot-cli', 'p', [declared('userPromptSubmitted', './prompt.sh')])], {})!;
  assert.deepEqual([prompts.groups, prompts.note], [[], sessionTextCardNote('copilot-cli', false)]);
  assert.equal('about' in prompts, false);
  // The outcome table asks the same rule, tool by tool.
  const table = (tool: HarnessId, sessionTextHooks: HarnessId[]) => outcomes(tool, { skills: 0, commands: 0, agents: 0, hooks: true, hooksIn: [tool], startHooksIn: [tool], promptHooksIn: [], mcp: 0, mcpRootVariable: false, bin: false, sessionTextHooks })
    .some(outcome => outcome.component === 'Session text');
  assert.deepEqual([table('claude-cli', ['claude-cli']), table('copilot-cli', ['claude-cli'])], [true, false]);
});

test('when a start-of-session hook runs is what its matcher says, in Claude Code’s and Codex’s words; a prompt hook’s matcher and Copilot CLI’s are ignored', () => {
  const when = (tool: HarnessId, event: string, matcher: string) => sessionStrip(tool, [plugin(tool, 'p', [declared(event, 'x', 0, { matcher })])], {})?.groups[0]?.hooks[0]?.when;
  assert.deepEqual([when('claude-cli', 'SessionStart', 'compact'), when('claude-cli', 'SessionStart', 'resume'), when('claude-cli', 'SessionStart', 'startup|resume'), when('claude-cli', 'SessionStart', '*')],
    ['after the conversation is compacted', 'when a session resumes', 'when a session starts or when a session resumes', START]);
  assert.deepEqual([when('codex-cli', 'SessionStart', 'fork'), when('claude-cli', 'SessionStart', 'start.*')], ['when a session is forked', `${START} (matcher “start.*”)`]);
  assert.deepEqual([when('claude-cli', 'UserPromptSubmit', 'compact'), when('copilot-cli', 'sessionStart', 'resume')], [PROMPT, START]);
});

test('only the tool’s own plugins that are on there have a group: one turned off has none; a copy or a hooks file that couldn’t be read is said', () => {
  const items = [
    plugin('claude-cli', 'quiet', atStart('echo off'), { off: true }),
    plugin('copilot-cli', 'elsewhere', [declared('sessionStart', './hello.sh')]),
    plugin('claude-cli', 'broken', [], { problem: 'Claude Code lists it, but its files are not where it records them.' }),
    plugin('claude-cli', 'garbled', atStart('echo still read'), { hooksUnread: ['/copy/hooks/extra.json'] }),
  ];
  const strip = sessionStrip('claude-cli', items, {})!;
  assert.deepEqual(strip.groups.map(group => [group.name, group.problem ?? null, group.unread, group.hooks.length]),
    [['broken', 'Claude Code lists it, but its files are not where it records them. What its hooks add isn’t known.', [], 0], ['garbled', null, ['/copy/hooks/extra.json'], 1]]);
  // With nothing to show, there is no strip.
  assert.equal(sessionStrip('claude-cli', items.slice(0, 2), {}), undefined);
});

test('one plugin name in two marketplaces gives two groups told apart by their marketplace', () => {
  const ours = plugin('claude-cli', 'style', atStart('cat ours.md')), theirs = plugin('claude-cli', 'style', atStart('cat theirs.md'), { marketName: 'vendor' });
  const strip = sessionStrip('claude-cli', [ours, theirs], {});
  assert.deepEqual(shown(strip), [['style (team)', [[START, 'cat ours.md']]], ['style (vendor)', [[START, 'cat theirs.md']]]]);
  assert.deepEqual(strip!.groups.map(group => group.plugin), [ours, theirs]);
});

test('a plugin whose marketplace isn’t added keeps its group with listed false and no duplicate says field', () => {
  const [group] = sessionStrip('claude-cli', [plugin('claude-cli', 'directory-one', atStart('echo hi'), { listed: false, marketName: 'anthropic-plugin-directory' })], {})!.groups;
  assert.deepEqual([group!.plugin?.listed, 'says' in group!], [false, false]);
});

test('sessionSettings reports disableAllHooks so installedImpact omits hooks without a second settings read', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ck-sessionhooks-'));
  try {
    const installPath = join(home, '.claude/plugins/cache/team/helper/1.0.0');
    await put(join(installPath, 'skills/notes/SKILL.md'), '---\nname: notes\ndescription: Notes.\n---\nBody.\n');
    await put(join(installPath, 'hooks/hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } }));
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'helper@team': [{ scope: 'user', installPath, version: '1.0.0' }] } }));
    await put(join(home, '.claude/plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'directory', path: '/markets/team' } } }));
    await put(join(home, '.claude/settings.json'), JSON.stringify({ disableAllHooks: true }));
    const [install] = await readPluginItems({ home, dataDir: home, binaries: {} }, ['claude-cli']);
    const settings = await sessionSettings('claude-cli', join(home, '.claude'));
    assert.deepEqual([settings.ownHooksDisabled, installedImpact(install!, undefined, !!settings.ownHooksDisabled).words], ['disableAllHooks', '1 skill']);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('Codex and Copilot CLI carry their short card note on the strip and their longer note in the plugins’ outcome table', () => {
  const codex = sessionStrip('codex-cli', [plugin('codex-cli', 'a', atStart('one')), plugin('codex-cli', 'b', atStart('two'))], {});
  const copilot = sessionStrip('copilot-cli', [plugin('copilot-cli', 'c', [declared('sessionStart', 'three')])], {});
  assert.deepEqual([codex!.groups.length, codex!.note, copilot!.note], [2, sessionTextCardNote('codex-cli', true), sessionTextCardNote('copilot-cli', true)]);
  // Trusting a project is not enough in Codex: each hook is trusted in its /hooks (https://learn.chatgpt.com/docs/hooks).
  assert.equal(codex!.note, 'Codex runs a hook only after you trust it in its /hooks command.');
  assert.equal(copilot!.note, 'Copilot CLI uses only top-level additionalContext from start-of-session hooks (not hookSpecificOutput) and ignores what prompt hooks print.');
  const table = (tool: HarnessId) => outcomes(tool, { skills: 0, commands: 0, agents: 0, hooks: true, hooksIn: [tool], startHooksIn: [tool], promptHooksIn: [], mcp: 0, mcpRootVariable: false, bin: false, sessionTextHooks: [tool] })
    .find(outcome => outcome.component === 'Session text')!.text;
  assert.deepEqual([table('codex-cli'), table('copilot-cli')], [`waits for trust: ${sessionTextNote('codex-cli')}`, `is limited: ${sessionTextNote('copilot-cli')}`]);
});

test('the person’s own hooks are marked yours, a group for each file that holds them, before the plugins’, in each tool that keeps them', async () => {
  const base = await mkdtemp(join(tmpdir(), 'ck-session-'));
  try {
    const claude = join(base, '.claude'), codex = join(base, '.codex'), copilot = join(base, '.copilot');
    await put(join(claude, 'settings.json'), JSON.stringify({ enabledPlugins: {}, hooks: {
      SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: '~/bin/greet.sh', args: ['--short', 'two words'] }] }],
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'guard' }] }] } }));
    await put(join(codex, 'hooks.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'python3 ~/.codex/hooks/prompt.py' }] }] } }));
    // Codex's inline form in config.toml, its hooks in their own tables or as an inline list, beside the table where it keeps
    // which hooks are trusted (never read for the strip).
    await put(join(codex, 'config.toml'), 'model = "x"\n\n[[hooks.SessionStart]]\nmatcher = "startup|resume"\n\n[[hooks.SessionStart.hooks]]\ntype = "command"\ncommand = "echo from toml"\ntimeout = 5\n\n'
      + '[[hooks.SessionStart]]\nmatcher = "compact"\nhooks = [{ type = "command", command = "echo inline" }]\n\n[hooks.state]\nabc = "trusted"\n');
    await put(join(copilot, 'hooks/team.json'), JSON.stringify({ version: 1, hooks: { sessionStart: [{ type: 'command', bash: './team.sh', powershell: './team.ps1' }] } }));
    await put(join(copilot, 'settings.json'), `// Copilot CLI's settings\n${JSON.stringify({ hooks: { sessionStart: [{ type: 'command', bash: 'echo mine' }] } })}`);
    const claudeFile = await sessionSettings('claude-cli', claude);
    const strip = sessionStrip('claude-cli', [plugin('claude-cli', 'helper', atStart('echo plugin'))], claudeFile);
    assert.deepEqual(shown(strip), [['yours', [[START, '~/bin/greet.sh --short "two words"']]], ['helper', [[START, 'echo plugin']]]]);
    assert.deepEqual([strip!.groups[0]!.settings, strip!.groups[0]!.mark, strip!.groups[0]!.plugin], [join(claude, 'settings.json'), 'origin-yours', undefined]);
    const codexFile = await sessionSettings('codex-cli', codex);
    assert.deepEqual(shown(sessionStrip('codex-cli', [], codexFile)), [['yours', [[PROMPT, 'python3 ~/.codex/hooks/prompt.py']]],
      ['yours', [['when a session starts or when a session resumes', 'echo from toml'], ['after the conversation is compacted', 'echo inline']]]]);
    // Each is kept as declared, for the step that runs one: where, its matcher, its place, how it starts, its time limit.
    assert.deepEqual(codexFile.ownHooks![1], { declaredIn: join(codex, 'config.toml'), event: 'SessionStart', matcher: 'startup|resume', at: 0, launch: { shell: 'echo from toml' }, timeout: 5 });
    const copilotStrip = sessionStrip('copilot-cli', [], await sessionSettings('copilot-cli', copilot));
    assert.deepEqual([shown(copilotStrip)!.map(([, hooks]) => hooks), copilotStrip!.groups.map(group => group.settings)],
      [[[[START, 'echo mine']], [[START, './team.sh']]], [join(copilot, 'settings.json'), join(copilot, 'hooks/team.json')]]);
    // A tool with no settings of its own adds nothing.
    assert.deepEqual(await sessionSettings('codex-cli', join(base, 'nowhere')), { ownHooks: [], ownHooksUnread: [] });
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('the person’s own settings that can’t be read, or don’t parse, are said in their own group, never read as no hooks', async t => {
  const base = await mkdtemp(join(tmpdir(), 'ck-session-'));
  try {
    const claude = join(base, '.claude'), copilot = join(base, '.copilot');
    await put(join(claude, 'settings.json'), '{ "hooks": ');
    const garbled = await sessionSettings('claude-cli', claude);
    assert.deepEqual(garbled, { ownHooks: [], ownHooksUnread: [join(claude, 'settings.json')] });
    assert.deepEqual(sessionStrip('claude-cli', [], garbled)!.groups.map(group => [group.name, group.settings, group.unread]),
      [['yours', join(claude, 'settings.json'), [join(claude, 'settings.json')]]]);
    await t.test('an unreadable Copilot hooks file is reported in ownHooksUnread', async () => {
      await put(join(copilot, 'hooks/locked.json'), JSON.stringify({ hooks: { sessionStart: [{ type: 'command', bash: './x.sh' }] } }));
      await withLock(join(copilot, 'hooks/locked.json'), 'file-unreadable', async () => {
        assert.deepEqual((await sessionSettings('copilot-cli', copilot)).ownHooksUnread, process.getuid?.() === 0 ? [] : [join(copilot, 'hooks/locked.json')]);
      });
    });
    // Codex's config.toml that doesn't parse (a string left open): its inline hooks aren't known, so it is named.
    await put(join(base, '.codex/config.toml'), 'model = "unterminated\n');
    assert.deepEqual((await sessionSettings('codex-cli', join(base, '.codex'))).ownHooksUnread, [join(base, '.codex/config.toml')]);
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('Pi’s packages and OpenCode’s plugins are named as their settings list them, under each tool’s own word, and only the running tool knows their text', async () => {
  const base = await mkdtemp(join(tmpdir(), 'ck-session-'));
  try {
    const pi = join(base, '.pi/agent'), opencode = join(base, '.config/opencode');
    await put(join(pi, 'settings.json'), JSON.stringify({ packages: ['npm:@example/pi-tools@1.0.0', { source: 'git:github.com/example/pi-style@v1', skills: [] }, { source: './skills-only', extensions: [] }] }));
    await put(join(opencode, 'opencode.json'), '{\n  // mine\n  "plugin": ["opencode-wakatime", "file:///home/example/pkgs/plug-one"],\n}\n');
    const piSettings = await sessionSettings('pi-cli', pi);
    const piStrip = sessionStrip('pi-cli', [], piSettings)! as unknown as { kind: string; note?: string; groups: { name: string; settings?: string; hooks: { when: string; command: string }[] }[] };
    // A package told to load no extensions (`"extensions": []`) can't add text, so it isn't named.
    assert.deepEqual(shown(piStrip as any), [['npm:@example/pi-tools@1.0.0', []], ['git:github.com/example/pi-style@v1', []]]);
    assert.deepEqual([piStrip.kind, 'about' in piStrip, piStrip.note], ['packages', false, undefined]);
    const openCodeSettings = await sessionSettings('opencode-cli', opencode);
    const openCodeStrip = sessionStrip('opencode-cli', [], openCodeSettings)! as unknown as { kind: string; groups: { name: string; settings?: string; hooks: { when: string; command: string }[] }[] };
    assert.deepEqual([shown(openCodeStrip as any)!.map(([name]) => name), openCodeStrip.kind, 'about' in openCodeStrip], [['opencode-wakatime', 'file:///home/example/pkgs/plug-one'], 'plugins', false]);
    assert.deepEqual(
      [piSettings.extensionsSettings, piStrip.groups.map(group => group.settings), openCodeSettings.extensionsSettings, openCodeStrip.groups.map(group => group.settings)],
      [join(pi, 'settings.json'), [join(pi, 'settings.json'), join(pi, 'settings.json')], join(opencode, 'opencode.json'), [join(opencode, 'opencode.json'), join(opencode, 'opencode.json')]],
    );
    // Unparseable Pi and OpenCode settings are reported in ownHooksUnread, never read as empty.
    const badPi = join(base, '.pi-bad'), badOc = join(base, '.opencode-bad');
    await put(join(badPi, 'settings.json'), '{ "packages": ');
    await put(join(badOc, 'opencode.json'), '{ "plugin": ');
    assert.deepEqual((await sessionSettings('pi-cli', badPi)).ownHooksUnread, [join(badPi, 'settings.json')]);
    assert.deepEqual((await sessionSettings('opencode-cli', badOc)).ownHooksUnread, [join(badOc, 'opencode.json')]);
    // When both opencode.json and opencode.jsonc exist, opencode.jsonc wins for both the entries and their provenance.
    await put(join(opencode, 'opencode.jsonc'), '{\n  // jsonc wins\n  "plugin": ["opencode-context", "opencode-notes"],\n}\n');
    const jsoncSettings = await sessionSettings('opencode-cli', opencode);
    const jsoncStrip = sessionStrip('opencode-cli', [], jsoncSettings)!;
    assert.deepEqual(
      [jsoncSettings.extensionsSettings, jsoncStrip.groups.map(group => [group.name, group.settings])],
      [join(opencode, 'opencode.jsonc'), [['opencode-context', join(opencode, 'opencode.jsonc')], ['opencode-notes', join(opencode, 'opencode.jsonc')]]],
    );
    // Missing or no valid plugin entries: no extension group and no declaring settings path.
    const emptyOpenCode = join(base, '.config/opencode-empty');
    await put(join(emptyOpenCode, 'opencode.json'), JSON.stringify({ plugin: ['', 42, null] }));
    const emptySettings = await sessionSettings('opencode-cli', emptyOpenCode);
    assert.deepEqual([emptySettings, sessionStrip('opencode-cli', [], emptySettings)], [{ extensions: [] }, undefined]);
    assert.equal(sessionStrip('opencode-cli', [], await sessionSettings('opencode-cli', join(base, 'nowhere'))), undefined);
    assert.equal(sessionStrip('pi-cli', [], await sessionSettings('pi-cli', join(base, 'nowhere'))), undefined);
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('a plugin’s mark comes from its name and marketplace, the same in every tool; style.css draws neutral origin icons with zero rainbow origin rules and draws Turn off plugin in <Tool> quiet, in ink, underlined', async () => {
  const marks = ['release-helper', 'superpowers', 'tavily', 'postman', 'stripe', 'zyte', 'outputai', 'learning-output-style', 'pdf', 'x'].map(name => originMark(`${name}@team`));
  const css = await readFile(join(import.meta.dirname, '../src/style.css'), 'utf8');
  assert.ok(marks.every(mark => new RegExp(`^origin-[0-${ORIGIN_COLOURS - 1}]$`).test(mark)), marks.join(' '));
  assert.ok(new Set(marks).size > 3, 'ten names spread over the colours');
  for (let colour = 0; colour < ORIGIN_COLOURS; colour++) assert.doesNotMatch(css, new RegExp(`\\.origin-${colour}\\s*\\{`), `style.css drops rainbow origin-${colour}`);
  assert.doesNotMatch(css, /\.origin-yours\s*\{/, 'style.css drops unused .origin-yours color rule');
  assert.match(css, /\.origin-mark\s*\{[^}]*width:\s*12px[^}]*height:\s*12px[^}]*color:\s*var\(--ink-soft\)/);
  assert.doesNotMatch(css, /\.origin-mark\s*\{[^}]*border-radius:\s*50%/);
  assert.match(css, /\.session-head\s*>\s*\.session-plugin-off\s*\{[^}]*margin-left:\s*auto[^}]*text-align:\s*right[^}]*font-size:\s*11\.5px[^}]*color:\s*var\(--ink\);[^}]*text-decoration:\s*underline/);
  const [inClaude] = sessionStrip('claude-cli', [plugin('claude-cli', 'tavily', atStart('x'))], {})!.groups;
  const [inCodex] = sessionStrip('codex-cli', [plugin('codex-cli', 'tavily', atStart('x'))], {})!.groups;
  assert.deepEqual([inClaude!.mark, inCodex!.mark], [originMark('tavily@team'), originMark('tavily@team')]);
});

test('hookEventLabel keeps each platform’s meaning and leaves unknown or prototype ids verbatim', () => {
  assert.equal(hookEventLabel(declared('SessionStart', 'x', 0, { matcher: 'compact' })), 'after the conversation is compacted');
  assert.equal(hookEventLabel(declared('sessionStart', 'x', 0, { matcher: 'compact' })), 'when a session starts');
  assert.equal(hookEventLabel(declared('userPromptSubmitted', 'x')), 'when you send a prompt');
  assert.equal(hookEventLabel(declared('PreToolUse', 'x')), 'before a tool runs');
  assert.equal(hookEventLabel(declared('postToolUse', 'x')), 'after a tool runs');
  assert.equal(hookEventLabel(declared('agentStop', 'x')), 'when the agent stops');
  assert.equal(hookEventLabel(declared('sessionEnd', 'x')), 'when a session ends');
  assert.equal(hookEventLabel(declared('constructor', 'x')), 'constructor');
  assert.equal(hookEventLabel(declared('constructor', 'x'), 'claude-cli'), 'constructor');
  assert.equal(hookEventLabel(declared('CustomFutureHook', 'x')), 'CustomFutureHook');
});

test('the fold says what a tool’s hooks are, and HOOK_RUN_WARN_NAMED names the button while keeping HOOK_RUN_WARN', () => {
  const { hookFoldLabel, HOOK_RUN_WARN_NAMED } = sessionHooks as any;
  assert.equal(typeof hookFoldLabel, 'function', 'hookFoldLabel exported');
  assert.equal(HOOK_RUN_WARN, 'Runs locally (may change files); nothing is added to any session.');
  assert.equal(HOOK_RUN_WARN_NAMED, '“See what it adds” runs locally (may change files); nothing is added to any session.');
  const three = sessionStrip('claude-cli', [plugin('claude-cli', 'a', atStart('one', 'two', 'three'))], {});
  assert.deepEqual(hookFoldLabel('claude-cli', three, {}), { text: '3 hooks can also add text' });
  const one = sessionStrip('claude-cli', [plugin('claude-cli', 'a', atStart('one'))], {});
  assert.deepEqual(hookFoldLabel('claude-cli', one, {}), { text: '1 hook can also add text' });
  const piOne = sessionStrip('pi-cli', [], { extensions: ['npm:@example/pi-context@1.0.0'], extensionsSettings: '/h/.pi/agent/settings.json' });
  assert.deepEqual(hookFoldLabel('pi-cli', piOne, {}), { text: '1 package can also add text' });
  const ocTwo = sessionStrip('opencode-cli', [], { extensions: ['a', 'b'], extensionsSettings: '/h/.config/opencode/opencode.json' });
  assert.deepEqual(hookFoldLabel('opencode-cli', ocTwo, {}), { text: '2 plugins can also add text' });
  const copPrompt = sessionStrip('copilot-cli', [plugin('copilot-cli', 'p', [declared('userPromptSubmitted', './p.sh')])], {});
  assert.equal(hookFoldLabel('copilot-cli', copPrompt, {}), undefined);
  const unreadOnly = sessionStrip('claude-cli', [], { ownHooksUnread: ['/h/.claude/settings.json'] });
  assert.deepEqual(hookFoldLabel('claude-cli', unreadOnly, {}), { warn: 'Hooks couldn’t be read' });
  const twoAndUnread = sessionStrip('claude-cli', [plugin('claude-cli', 'a', atStart('one', 'two'))], { ownHooksUnread: ['/h/.claude/settings.json'] });
  assert.deepEqual(hookFoldLabel('claude-cli', twoAndUnread, {}), { text: '2 hooks can also add text', warn: 'some couldn’t be read' });
  assert.deepEqual(hookFoldLabel('claude-cli', three, { ownHooksDisabled: 'disableAllHooks' }), { text: 'Hooks are turned off in Claude Code’s settings' });
  const piUnread = sessionStrip('pi-cli', [], { ownHooksUnread: ['/h/.pi/agent/settings.json'] });
  assert.deepEqual(hookFoldLabel('pi-cli', piUnread, {}), { warn: 'Packages couldn’t be read' });
  const ocUnread = sessionStrip('opencode-cli', [], { ownHooksUnread: ['/h/.config/opencode/opencode.json'] });
  assert.deepEqual(hookFoldLabel('opencode-cli', ocUnread, {}), { warn: 'Plugins couldn’t be read' });
  // Item 5 & Item 6: hooks-off Codex card omits trust note; hooksPageHelp mentions Pi packages and OpenCode plugins when present.
  const { hookStripCard, hooksPageHelp } = sessionHooks as any;
  const codexStrip = sessionStrip('codex-cli', [], { ownHooks: [declared('SessionStart', '~/bin/c.sh')] })!;
  assert.equal(hookStripCard('codex-cli', codexStrip, { first: false, anyRunnable: false, runnable: false, hooksOff: true }), undefined, 'Item 5: hooks-off Codex card omits trust note');
  assert.match(hooksPageHelp(false, false, true), /Pi’s packages and OpenCode’s plugins are listed because they can add text too\./, 'Item 6: hooksPageHelp includes packages and plugins sentence when present');
  assert.doesNotMatch(hooksPageHelp(false, false, false), /Pi’s packages/, 'Item 6: hooksPageHelp omits packages and plugins sentence when absent');
  // Last 1: hookFoldLabel reflects an unreadable plugin record when listing hooks or when listing none.
  assert.deepEqual((hookFoldLabel as any)('claude-cli', one, {}, true), { text: '1 hook can also add text', warn: 'some couldn’t be read' });
  assert.deepEqual((hookFoldLabel as any)('claude-cli', undefined, {}, true), { warn: 'Hooks couldn’t be read' });
});

test('HOOKS_PAGE_SCOPE matches actual supported tools, text events, command-launch filter and Antigravity exclusion', async () => {
  const { hookTools } = await import('../src/presence.ts');
  const { addsText, ignoresText, isTextEvent } = await import('../src/pluginoutcomes.ts');
  const { toolNames } = await import('../src/words.ts');
  const scope = sessionHooks.HOOKS_PAGE_SCOPE;
  // Supported tools in hookTools vs excluded Antigravity.
  for (const tool of hookTools) assert.ok(scope.includes(toolNames[tool]), `names supported tool ${tool}`);
  assert.equal(hookTools.includes('antigravity-cli'), false);
  assert.deepEqual(await sessionSettings('antigravity-cli', '/nonexistent'), {});
  assert.match(scope, /Not listed here: .*Antigravity\./);
  // Claude Code & Codex take start + prompt hooks with commands; Copilot CLI takes start only and ignores prompt hooks.
  assert.deepEqual(
    [isTextEvent('claude-cli', 'SessionStart'), isTextEvent('claude-cli', 'UserPromptSubmit'),
      isTextEvent('codex-cli', 'SessionStart'), isTextEvent('codex-cli', 'UserPromptSubmit'),
      isTextEvent('copilot-cli', 'sessionStart'), isTextEvent('copilot-cli', 'userPromptSubmitted'),
      ignoresText('copilot-cli', declared('userPromptSubmitted', './p.sh'))],
    [true, true, true, true, true, false, true],
  );
  assert.deepEqual(
    [addsText('claude-cli', declared('SessionStart', 'echo hi')), addsText('claude-cli', { declaredIn: '/h.json', event: 'SessionStart', at: 0 }),
      addsText('claude-cli', declared('PreToolUse', 'echo hi'))],
    [true, false, false],
  );
  assert.match(scope, /session-start and prompt hooks with commands \(Claude Code, Codex\); session-start hooks only \(Copilot CLI\); Pi’s packages and OpenCode’s plugins\./);
  assert.match(scope, /user settings and enabled plugins/);
  assert.match(scope, /Your own hooks aren’t copied between tools\./);
});

test('enumerating a multi-tool home with mixed supported and unsupported hooks lists only supported entries and never executes any script', async () => {
  const base = await mkdtemp(join(tmpdir(), 'ck-hooks-enum-'));
  try {
    const home = join(base, 'home'), dataDir = join(base, 'data'), sentinel = join(base, 'executed.log');
    const sentinelMjs = join(home, 'bin', 'sentinel.mjs'), sentinelSh = join(home, 'bin', 'sentinel.sh');
    const ocExt = join(home, '.config', 'opencode', 'local-plugin.mjs');
    const writer = `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(sentinel)}, 'ran\\n');\n`;
    await put(sentinelMjs, writer);
    await put(sentinelSh, `#!/bin/sh\nprintf 'ran\\n' >> ${JSON.stringify(sentinel)}\n`);
    await put(join(home, '.pi', 'agent', 'local-ext.mjs'), writer);
    await put(ocExt, writer);
    if (process.platform !== 'win32') await chmod(sentinelSh, 0o755);

    const claude = join(home, '.claude'), activeInstall = join(claude, 'plugins/cache/team/active-kit/1.0.0');
    const pausedInstall = join(claude, 'plugins/cache/team/paused-kit/1.0.0');
    await put(join(claude, 'settings.json'), JSON.stringify({
      enabledPlugins: { 'active-kit@team': true, 'paused-kit@team': false },
      hooks: {
        SessionStart: [{ matcher: 'startup', hooks: [
          { type: 'http', url: 'http://127.0.0.1:1/never' },
          { type: 'prompt', prompt: 'Skip' },
          { type: 'mcp', server: 'notes', tool: 'read' },
          { type: 'command', command: 'node ~/bin/sentinel.mjs claude-start' },
        ] }],
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: '~/bin/sentinel.sh claude-prompt' }] }],
        PreToolUse: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs claude-pre' }] }],
      },
    }));
    await put(join(home, 'project', '.claude', 'settings.json'), JSON.stringify({
      hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs project' }] }] },
    }));
    await put(join(activeInstall, 'hooks/hooks.json'), JSON.stringify({
      hooks: {
        SessionStart: [{ hooks: [{ type: 'http', url: 'http://127.0.0.1:1/p' }, { type: 'command', command: 'node ~/bin/sentinel.mjs plugin-on' }] }],
        PreToolUse: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs plugin-pre' }] }],
      },
    }));
    await put(join(pausedInstall, 'hooks/hooks.json'), JSON.stringify({
      hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs plugin-off' }] }] },
    }));
    await put(join(claude, 'plugins/installed_plugins.json'), JSON.stringify({
      version: 2,
      plugins: {
        'active-kit@team': [{ scope: 'user', installPath: activeInstall, version: '1.0.0' }],
        'paused-kit@team': [{ scope: 'user', installPath: pausedInstall, version: '1.0.0' }],
      },
    }));
    await put(join(claude, 'plugins/known_marketplaces.json'), JSON.stringify({ team: { source: { source: 'directory', path: '/markets/team' } } }));

    await put(join(home, '.codex/hooks.json'), JSON.stringify({
      hooks: {
        SessionStart: [{ hooks: [{ type: 'http', url: 'http://127.0.0.1:1/codex' }] }],
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs codex-prompt' }] }],
        PreToolUse: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs codex-pre' }] }],
      },
    }));
    await put(join(home, '.codex/config.toml'), '[[hooks.SessionStart]]\nhooks = [{ type = "command", command = "node ~/bin/sentinel.mjs codex-start" }]\n[[hooks.Stop]]\nhooks = [{ type = "command", command = "node ~/bin/sentinel.mjs codex-stop" }]\n');
    await put(join(home, '.copilot/settings.json'), JSON.stringify({
      hooks: {
        sessionStart: [{ type: 'http', url: 'http://127.0.0.1:1/cop' }, { type: 'command', bash: 'node ~/bin/sentinel.mjs cop-start' }],
        userPromptSubmitted: [{ type: 'command', bash: 'node ~/bin/sentinel.mjs cop-prompt' }],
        preToolUse: [{ type: 'command', bash: 'node ~/bin/sentinel.mjs cop-pre' }],
      },
    }));
    const ocUrl = pathToFileURL(ocExt).href;
    await put(join(home, '.pi/agent/settings.json'), JSON.stringify({ packages: ['./local-ext.mjs', { source: './skills-only', extensions: [] }] }));
    await put(join(home, '.config/opencode/opencode.json'), JSON.stringify({ plugin: [ocUrl] }));
    await put(join(home, '.gemini/config/hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node ~/bin/sentinel.mjs agy' }] }] } }));

    const allTools: HarnessId[] = ['claude-cli', 'codex-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    const snapshots = await Promise.all(allTools.map(harness => discover({ home, mode: 'custom', harness })));
    const context: ShareContext = { home, mode: 'custom', build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), read: async () => snapshots };
    const [files, pluginItems] = await Promise.all([
      instructionsView(context, snapshots, true),
      readPluginItems({ home, dataDir: join(dataDir, 'plugins'), binaries: {} }, allTools),
    ]);
    const fileOf = (tool: HarnessId) => files.find(f => f.tool === tool)!;
    const stripOf = (tool: HarnessId) => sessionStrip(tool, pluginItems, fileOf(tool));

    assert.deepEqual(shown(stripOf('claude-cli')), [
      ['yours', [[START, 'node ~/bin/sentinel.mjs claude-start'], [PROMPT, '~/bin/sentinel.sh claude-prompt']]],
      ['active-kit', [[START, 'node ~/bin/sentinel.mjs plugin-on']]],
    ]);
    assert.deepEqual(shown(stripOf('codex-cli')), [
      ['yours', [[PROMPT, 'node ~/bin/sentinel.mjs codex-prompt']]],
      ['yours', [[START, 'node ~/bin/sentinel.mjs codex-start']]],
    ]);
    assert.deepEqual(shown(stripOf('copilot-cli')), [['yours', [[START, 'node ~/bin/sentinel.mjs cop-start']]]]);
    assert.deepEqual(shown(stripOf('pi-cli')), [['./local-ext.mjs', []]]);
    assert.deepEqual(shown(stripOf('opencode-cli')), [[ocUrl, []]]);
    assert.equal(stripOf('antigravity-cli'), undefined);
    assert.deepEqual(hookFoldLabel('claude-cli', stripOf('claude-cli'), fileOf('claude-cli')), { text: '3 hooks can also add text' });
    await assert.rejects(stat(sentinel), { code: 'ENOENT' });
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
