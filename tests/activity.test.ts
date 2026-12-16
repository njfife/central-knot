// Real files, one observer per open window and the same History writer as a sync pass.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discover } from '../src/discovery.ts';
import { configurationObserver } from '../src/activity.ts';
import { appendHistory, readHistory, recordActivity } from '../src/history.ts';
import type { ShareContext } from '../src/share.ts';
import { libraryEntry } from '../src/historyactions.ts';

async function sandbox(t: TestContext) {
  const home = await mkdtemp(join(tmpdir(), 'ck-events-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = join(home, '.claude');
  await mkdir(root);
  const read = async () => [await discover({ home, mode: 'custom', harness: 'claude-cli' })];
  const ctx: ShareContext = { home, mode: 'custom', build: 'test', settingsPath: join(home, 'test.json'), realHome: join(tmpdir(), 'other-home'), read };
  const file = join(root, 'settings.json');
  const hook = (command: string, extra = {}) => writeFile(file, JSON.stringify({
    hooks: { SessionStart: [{ hooks: [{ type: 'command', command }] }] }, ...extra,
  }));
  const instructions = join(root, 'CLAUDE.md');
  const events = async () => (await readHistory(ctx)).map(e => e.activity);
  return { ctx, root, file, hook, instructions, events };
}

test('Only changed declarations are events. Bad reads keep the last good commands. Observing runs nothing.', async t => {
  const { ctx, hook, file, root, events } = await sandbox(t);
  const observe = configurationObserver();
  const pass = async () => observe(ctx, await ctx.read(), ['claude-cli']);
  await hook('before');
  await pass();
  await hook('before', { other: true });
  await pass();
  await writeFile(file, '{');
  await pass();
  assert.deepEqual(await events(), []);
  const command = 'touch ' + join(root, 'ran');
  await hook(command);
  assert.ok(await pass());
  await pass();
  const [change] = await events();
  assert.ok(change?.kind === 'hook');
  assert.equal(change.path, file);
  assert.match(change.before, /before/);
  assert.ok(change.after.includes(command));
  assert.deepEqual(await readdir(root), ['settings.json']);
  await rm(file);
  await pass();
  assert.equal((await events()).length, 2);
  await configurationObserver()(ctx, await ctx.read(), ['claude-cli']);
  assert.equal((await events()).length, 2);
});

test('Instruction changes retain exact text, ignored tools and another home never supply a baseline', async t => {
  const observe = configurationObserver();
  const a = await sandbox(t), b = await sandbox(t);
  const pass = async (ctx: ShareContext, on = true) => observe(ctx, await ctx.read(), on ? ['claude-cli'] : []);
  await writeFile(a.instructions, 'original\n');
  await pass(a.ctx);
  await writeFile(a.instructions, 'next\n\n');
  await pass(a.ctx);
  await pass(a.ctx, false);
  await writeFile(a.instructions, 'ignored');
  await pass(a.ctx);
  await pass(b.ctx);
  await writeFile(b.instructions, 'another');
  await pass(b.ctx);
  const [change] = await a.events();
  assert.ok(change?.kind === 'instructions');
  assert.equal(change.before, 'original\n');
  assert.equal(change.after, 'next\n\n');
  assert.equal((await a.events()).length, 1);
  assert.equal((await b.events()).length, 1);
});

test('Activities share the retention window, preserve earlier Undo entries and never write in a preview', async t => {
  const { ctx } = await sandbox(t);
  const entry = { kind: 'check' as const, tool: 'codex-cli' as const, names: ['docs'], answer: { servers: { docs: { is: 'not-known' as const } } } };
  await recordActivity({ ...ctx, held: 'preview' }, [entry]);
  assert.deepEqual(await readHistory(ctx), []);
  const past = { id: 'old', at: new Date().toISOString(), key: 'docs', item: 'docs', kind: 'on' as const, losers: [], orderProved: true };
  await appendHistory(ctx, [past]);
  await recordActivity(ctx, [entry]);
  const history = await readHistory(ctx);
  assert.deepEqual(history[0], past);
  assert.deepEqual(history[1].activity, entry);
  assert.equal(libraryEntry(history[1]), undefined);
  const { readUndoHistory } = await import('../src/pluginlibrary.ts');
  assert.deepEqual(await readUndoHistory(ctx), { events: history }, 'plugin cleanup accepts the whole log, including non-library outcomes');
  assert.deepEqual(await readHistory({ ...ctx, now: () => Date.now() + 400 * 86400000 }), []);
  const dir = join(ctx.home, '.central-knot');
  await writeFile(join(dir, 'history.json'), '{corrupt');
  await recordActivity(ctx, [entry]);
  assert.equal((await readHistory(ctx)).length, 1);
  const kept = (await readdir(dir)).find(name => name !== 'history.json')!;
  assert.equal(await readFile(join(dir, kept), 'utf8'), '{corrupt');
});

test('A completed shared save is one event even after the watcher follows it. A competing later edit is separate.', async t => {
  const { ctx, instructions, events } = await sandbox(t);
  const { sha256 } = await import('../src/share.ts');
  const observe = configurationObserver(), snapshots = await ctx.read();
  await observe(ctx, snapshots, ['claude-cli']);
  await writeFile(instructions, 'hello');
  await observe(ctx, snapshots, ['claude-cli'], { kind: 'instructions', action: 'shared', before: '', after: 'hello',
    written: [{ tool: 'claude-cli', path: instructions, afterHash: sha256('hello') }], left: [{ tool: 'codex-cli', why: 'failed' }] });
  await observe(ctx, snapshots, ['claude-cli']);
  await writeFile(instructions, 'hello!\n');
  await observe(ctx, snapshots, ['claude-cli']);
  assert.deepEqual((await events()).map(a => a?.kind === 'instructions' && a.action), ['shared', 'observed']);
});

test('A plugin and its linked skills group by run and source. A no-op automatic poll is silent.', async t => {
  const { ctx, events } = await sandbox(t);
  const { pluginActivities } = await import('../src/activity.ts');
  const step = { action: 'update' as const, source: 'team', marketName: 'team', plugin: 'release-helper', tool: 'claude-cli' as const,
    report: { tool: 'claude-cli' as const, message: 'Updated', outcome: 'updated' as const, previousVersion: '1', version: '2', runs: [] } };
  assert.deepEqual(pluginActivities([step], 'automatic'), []);
  const done = { ...step, report: { ...step.report, changed: true } };
  await recordActivity(ctx, pluginActivities([done, { ...done, source: 'other' }], 'automatic', 'one'));
  await recordActivity(ctx, pluginActivities([{ ...step, action: 'update-items', tool: 'pi-cli',
    report: { tool: 'pi-cli', outcome: 'held', message: 'Local edit', runs: [],
      linked: [{ kind: 'skill', name: 'release-notes', history: 'item-edit', destinations: [] }] } }], 'automatic', 'one'));
  await recordActivity(ctx, pluginActivities([done], 'manual', 'two'));
  const list = await events();
  assert.deepEqual(list.map(a => a?.kind === 'plugin' && [a.source, a.trigger, a.reports.length]),
    [['team', 'automatic', 2], ['other', 'automatic', 1], ['team', 'manual', 1]]);
  const first = list[0];
  assert.ok(first?.kind === 'plugin');
  assert.equal(first.reports[1].linked?.[0].history, 'item-edit');
  assert.deepEqual([first.reports[0].previousVersion, first.reports[0].version, first.reports[1].outcome], ['1', '2', 'held']);
});

test('The existing pass also observes a command edited in an installed plugin without treating installation as an edit', async t => {
  const { ctx, root, events } = await sandbox(t);
  const observe = configurationObserver(), installPath = join(root, 'plugins/cache/team/notes/1');
  const pass = async () => observe({ ...ctx, reads: new Map() }, await ctx.read(), ['claude-cli']);
  const file = join(installPath, 'hooks/hooks.json');
  await mkdir(join(installPath, 'hooks'), { recursive: true });
  await writeFile(join(root, 'plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'notes@team': [{ scope: 'user', installPath, version: '1' }] } }));
  const edit = (command: string) => writeFile(file, JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command }] }] } }));
  await edit('original');
  await pass();
  await edit('edited');
  await pass();
  const list = await events();
  assert.equal(list.length, 1);
  assert.ok(list[0]?.kind === 'hook' && list[0].plugin === 'notes@team');
  assert.match(list[0].before, /original/);
  assert.match(list[0].after, /edited/);
  const prompt = async (value: string) => writeFile(file, JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'prompt', prompt: value }] }] } }));
  await prompt('review');
  await pass();
  await prompt('review carefully');
  await pass();
  const changed = (await events()).at(-1);
  assert.ok(changed?.kind === 'hook');
  assert.match(changed.after, /review carefully/);
});

test('A stop on the linked step belongs to its plugin and cannot turn a partial result into success', async t => {
  const { ctx, events } = await sandbox(t);
  const { pluginActivities } = await import('../src/activity.ts');
  const { activityWords } = await import('../src/activityview.ts');
  const tool = 'claude-cli', target = { source: '/market', plugin: 'kit' };
  await recordActivity(ctx, pluginActivities([{ ...target, marketName: 'team', action: 'update', tool,
    report: { tool, outcome: 'updated', message: 'Changed.', changed: true, runs: [] } }], 'manual', 'one'));
  await recordActivity(ctx, pluginActivities([], 'manual', 'one', 'Could not read the items.', target));
  const list = await events();
  assert.equal(list.length, 1);
  const words = activityWords(list[0]!);
  assert.match(words.text, /incomplete.*Claude Code/);
  assert.match(words.details.join(' '), /Could not read the items/);
});

test('A check keeps disabled entries off and names a Copilot fallback in words', async () => {
  const { activityWords } = await import('../src/activityview.ts');
  const words = activityWords({ kind: 'check', tool: 'codex-cli', names: ['docs'], off: ['docs'], answer: { servers: { docs: { is: 'no-sign-in' } } } });
  assert.match(words.text, /Off in Codex/);
  const manual = activityWords({ kind: 'check', tool: 'copilot-cli', names: ['calendar'], answer: { fallback: true, reason: 'unsupported-protocol' } });
  assert.match(manual.text, /doesn’t support this version/);
});

test('A linked-item read never counts the requesting tool as a recipient', async () => {
  const { activityWords } = await import('../src/activityview.ts');
  const words = activityWords({ kind: 'plugin', run: 'item', source: 'team', plugin: 'kit', trigger: 'automatic', reports: [
    { action: 'update-items', tool: 'pi-cli', outcome: 'updated', message: 'Nothing in Pi.', linked: [
      { kind: 'skill', name: 'notes', destinations: [{ harness: 'opencode-cli', outcome: 'written', message: 'Added.' }] },
    ] },
  ] });
  assert.match(words.text, /Updated.*OpenCode/);
  assert.doesNotMatch(words.text, /Pi/);
});

test('Git writes and the source of a shared edit are already covered. Unrelated changes in the same pass remain visible.', async t => {
  const { ctx, instructions, events } = await sandbox(t);
  const { sha256 } = await import('../src/share.ts');
  const observe = configurationObserver(), snapshots = await ctx.read();
  await observe(ctx, snapshots, ['claude-cli']);
  await writeFile(instructions, 'pulled');
  await observe(ctx, snapshots, ['claude-cli'], undefined, [{ tool: 'claude-cli', path: instructions, afterHash: sha256('pulled') }]);
  assert.deepEqual(await events(), []);
  await writeFile(instructions, 'outside');
  await observe(ctx, snapshots, ['claude-cli'], { kind: 'instructions', action: 'automatic', before: 'pulled', after: 'outside',
    tool: 'claude-cli', path: instructions, sourceHash: sha256('outside') });
  assert.equal((await events()).length, 1);
  await writeFile(instructions, 'newer');
  await observe(ctx, snapshots, ['claude-cli'], undefined, [{ tool: 'claude-cli', path: instructions, afterHash: sha256('older') }]);
  assert.equal((await events()).length, 2);
});

test('An automatic item check that only found a waiting local edit adds no event', async () => {
  const { pluginActivities } = await import('../src/activity.ts');
  assert.deepEqual(pluginActivities([{ action: 'update-items', source: 'team', marketName: 'team', plugin: 'kit', tool: 'pi-cli',
    report: { tool: 'pi-cli', outcome: 'updated', message: 'Waiting.', runs: [], linked: [
      { kind: 'skill', name: 'notes', answer: 'wait', destinations: [] },
    ] } }], 'automatic'), []);
});

test('Combined check history never attributes a duplicated CLI name to a particular server', async () => {
  const { activityWords } = await import('../src/activityview.ts');
  const name = 'plugin:tracker:issues';
  const words = activityWords({ kind: 'check', tool: 'claude-cli', names: [name, name],
    answer: { servers: { [name]: { is: 'connected' } } } });
  assert.deepEqual(words.details, [name + ' · Ambiguous name']);
  assert.doesNotMatch(words.text, /Connected/);
  const checked = activityWords({ kind: 'check', tool: 'claude-cli', names: ['docs', 'linear'],
    answer: { servers: { docs: { is: 'connected' }, linear: { is: 'needs-sign-in' } } } });
  assert.match(checked.text, /linear · Needs sign-in/);
  assert.equal(checked.details.length, 2);
});

test('Plugin scope events name the saved selection and keep actual per-tool results and linked recovery', async () => {
  const { pluginActivities } = await import('../src/activity.ts');
  const { activityWords } = await import('../src/activityview.ts');
  const target = { source: 'team', plugin: 'kit', change: { turn: 'on' as const, scope: ['pi-cli' as const], recorded: true } };
  const [saved] = pluginActivities([], 'manual', 'one', undefined, target);
  assert.match(activityWords(saved).text, /Only in Pi/);
  const [skill] = pluginActivities([], 'manual', 'skill', undefined,
    { ...target, change: { turn: 'let-in', scope: ['codex-cli', 'pi-cli'], recorded: true } });
  assert.match(activityWords(skill).text, /skill.*Codex.*Pi/);
  const [removed] = pluginActivities([{ source: 'team', marketName: 'team', plugin: 'kit', action: 'plugin-off', tool: 'claude-cli',
    report: { tool: 'claude-cli', outcome: 'plugin-off', changed: true, message: 'Off', runs: [] } }], 'manual', 'two', undefined,
    { source: 'team', plugin: 'kit', change: { turn: 'keep-out', tool: 'claude-cli', recorded: true } });
  assert.match(activityWords(removed).text, /Kept out of Claude Code/);
  assert.match(activityWords(removed).details.join(' '), /Claude Code.*Off/);
});
