// A whole plugin's one switch: the table row by row (pluginrecord.ts owedTo, one worked example per row of its header), the
// first read that makes plugins.json from what the tools hold, and the file itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clickHeld, clickRuns, firstRecord, owedTo, placedAlone, readPluginRecord, savePluginRecord, withAlone, withEntry, withoutAloneTool, type Holding, type PluginEntry, type PluginRecord, type ToolNow } from '../src/pluginrecord.ts';
import { harnessIds } from '../src/harnesses.ts';
import type { HarnessId } from '../src/types.ts';

const on = { on: true, except: [] }, off = { on: false, except: [] };
const now = (has: ToolNow['has'], route: ToolNow['route'] = 'whole', stuck?: string): ToolNow => ({ has, route, ...(stuck ? { stuck } : {}) });
/** The table's answer for Codex, with Codex already on the home's `tools` unless `seen` says otherwise. */
const codex = (entry: Parameters<typeof owedTo>[0], tool: ToolNow, seen: HarnessId[] = ['codex-cli']) => owedTo(entry, 'codex-cli', tool, seen);

test('Row 1: a tool whose record of its plugins can’t be read owes nothing, whatever the switch says', () => {
  assert.deepEqual(codex(on, now('unknown')), { wanted: true, has: 'unknown', takes: true });
  assert.deepEqual(codex(off, now('unknown')), { wanted: false, has: 'unknown', takes: true });
});

test('Row 2: a plugin with no entry (found in a tool, or never turned on) owes nothing anywhere: its row offers Add', () => {
  assert.deepEqual(codex(undefined, now('whole')), { wanted: false, has: 'whole', takes: true });
  assert.deepEqual(codex(undefined, now('none')), { wanted: false, has: 'none', takes: true });
});

test('Rows 3 to 6: wanted (On, not kept out): in line where it is; installed by its route where it lacks it; held where it can’t go', () => {
  assert.deepEqual(codex(on, now('whole')), { wanted: true, has: 'whole', takes: true });
  assert.deepEqual(owedTo(on, 'pi-cli', now('items', 'items'), ['pi-cli']), { wanted: true, has: 'items', takes: true });
  assert.deepEqual(codex(on, now('none')), { wanted: true, has: 'none', takes: true, act: 'install' });
  assert.deepEqual(owedTo(on, 'pi-cli', now('none', 'items'), ['pi-cli']), { wanted: true, has: 'none', takes: true, act: 'install-items' });
  assert.deepEqual(owedTo(on, 'copilot-cli', now('none', { cannot: 'Copilot CLI refuses this marketplace.' }), ['copilot-cli']), { wanted: true, has: 'none', takes: false, held: 'Copilot CLI refuses this marketplace.' });
});

test('A tool’s box: once its entry is changed, a tick runs only an install the table owes there, an untick only plugin-off; a hold is said on the click’s way alone', () => {
  const kept = { on: true, except: ['codex-cli' as HarnessId] };
  // Ticked: Codex leaves `except`, so row 4 owes the install. Unticked: it joins `except`, so row 9 owes plugin-off.
  assert.equal(clickRuns('let-in', owedTo(on, 'codex-cli', now('none'), ['codex-cli'])), 'install');
  assert.equal(clickRuns('keep-out', owedTo(kept, 'codex-cli', now('whole'), ['codex-cli'])), 'plugin-off');
  // Neither runs the other way, and a tool owed nothing runs nothing.
  assert.deepEqual([clickRuns('keep-out', owedTo(on, 'codex-cli', now('none'), ['codex-cli'])), clickRuns('let-in', owedTo(kept, 'codex-cli', now('whole'), ['codex-cli'])), clickRuns('let-in', owedTo(on, 'codex-cli', now('whole'), ['codex-cli']))], [undefined, undefined, undefined]);
  // Copilot CLI refuses the marketplace: a tick says why; an untick has nothing to take out, and says nothing.
  const refused = owedTo(on, 'copilot-cli', now('none', { cannot: 'Copilot CLI refuses it.' }), ['copilot-cli']);
  assert.deepEqual([clickHeld('let-in', refused), clickHeld('keep-out', refused)], ['Copilot CLI refuses it.', undefined]);
});

test('An install is owed to the automatic updates only in a tool not on the home’s tools: one removed by hand in a tool already there waits for a tick on its box', () => {
  assert.equal(codex(on, now('none'), ['claude-cli']).background, true, 'Codex is new here');
  assert.equal(codex(on, now('none'), ['claude-cli', 'codex-cli']).background, undefined, 'Codex has had it: taken out by hand since');
  assert.equal(codex({ on: true, except: ['codex-cli'] }, now('none'), ['claude-cli']).act, undefined, 'kept out of Codex: nothing at all');
  // Off in some tool's own settings: not wanted everywhere, so a tool new here gets it only at a click.
  assert.deepEqual(owedTo(on, 'codex-cli', now('none'), ['claude-cli'], true), { wanted: true, has: 'none', takes: true, act: 'install', offElsewhere: true });
});

test('Rows 7 to 10: not wanted (Off, or kept out): in line where it lacks it; turned off or its items turned off where it has it; held where it can’t be taken out', () => {
  const kept = { on: true, except: ['codex-cli' as const] };
  assert.deepEqual(codex(off, now('none')), { wanted: false, has: 'none', takes: true });
  assert.deepEqual(owedTo(off, 'claude-cli', now('whole', 'whole', 'Claude Code has its copy from the Anthropic Directory.'), []), { wanted: false, has: 'whole', takes: true, held: 'Claude Code has its copy from the Anthropic Directory.' });
  assert.deepEqual(codex(kept, now('whole')), { wanted: false, has: 'whole', takes: true, act: 'plugin-off' });
  assert.deepEqual(owedTo(off, 'pi-cli', now('items', 'items'), ['pi-cli']), { wanted: false, has: 'items', takes: true, act: 'remove-items' });
});

test('Row 9 by the tool’s own switch: every whole copy is turned off there and kept installed; one already off is in line', () => {
  const kept = { on: true, except: ['codex-cli' as const] };
  assert.deepEqual(codex(kept, now('whole')), { wanted: false, has: 'whole', takes: true, act: 'plugin-off' });
  assert.deepEqual(codex(off, { ...now('whole'), off: true }), { wanted: false, has: 'whole', takes: true });
  assert.deepEqual(owedTo(off, 'copilot-cli', now('whole'), ['copilot-cli']), { wanted: false, has: 'whole', takes: true, act: 'plugin-off' });
  // Wanted again (On, or its box ticked): the copy kept off there is turned on, never installed again; a click out never turns it on,
  // and nor does Add, which leaves a copy he turned off himself.
  const back = codex(on, { ...now('whole'), off: true });
  assert.deepEqual([back.act, clickRuns('on', back), clickRuns('let-in', back), clickRuns('off', back), clickRuns('add', back)], ['plugin-on', 'plugin-on', 'plugin-on', undefined, undefined]);
  // A stuck copy that is off cannot be turned back on either: held in its own words.
  const stuckOff = owedTo(on, 'claude-cli', { ...now('whole', 'whole', 'No Claude CLI.'), off: true }, ['claude-cli']);
  assert.deepEqual([stuckOff.act, stuckOff.held, clickHeld('let-in', stuckOff)], [undefined, 'No Claude CLI.', 'No Claude CLI.']);
});

const team = '/markets/team';
const has = (tool: Holding['tool'], plugin: string, source = team): Holding => ({ tool, source, marketName: 'team', plugin });

test('The first read: a plugin every managed tool has is On everywhere; one some lack is kept out of every tool that lacks it, managed or not', () => {
  const record = firstRecord(['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'], [
    has('claude-cli', 'pdf'), has('copilot-cli', 'pdf'), has('codex-cli', 'pdf'), has('pi-cli', 'pdf'),
    has('claude-cli', 'notes'), has('pi-cli', 'notes'),
  ], []);
  assert.deepEqual(record.plugins.map(entry => [entry.plugin, entry.on, entry.except]), [
    ['pdf', true, []],
    ['notes', true, ['copilot-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli']]]);
  assert.deepEqual(record.tools, ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli']);
  assert.deepEqual(record.plugins.map(entry => [entry.source, entry.marketName, typeof entry.id]), [[team, 'team', 'string'], [team, 'team', 'string']]);
});

test('The first read keeps a tool out of nothing an install waited for in the version before: that tool stays off `tools`, so the install still happens', () => {
  const record = firstRecord(['claude-cli', 'codex-cli'], [has('claude-cli', 'pdf')], [{ tool: 'codex-cli', source: `${team}/`, plugin: 'pdf' }]);
  assert.deepEqual(record.plugins.map(entry => [entry.plugin, entry.except]), [['pdf', ['copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']]]);
  assert.deepEqual(record.tools, ['claude-cli']);
  assert.equal(owedTo(record.plugins[0], 'codex-cli', now('none'), record.tools).background, true);
});

test('The first read records only what a managed tool has, one entry per plugin however its marketplace is spelt', () => {
  const record = firstRecord(['claude-cli'], [has('claude-cli', 'pdf'), has('codex-cli', 'xlsx'), has('claude-cli', 'pdf', `${team}/`)], []);
  assert.deepEqual(record.plugins.map(entry => entry.plugin), ['pdf'], 'Codex is left out here: its plugin is not read');
});

test('plugins.json written knowing five tools: a plugin kept out of some of them is kept out of a tool it never knew; one in all five is not', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ck-pluginrecord-'));
  try {
    const entry = (plugin: string, except: HarnessId[]) => ({ id: plugin, source: '/m', marketName: 'm', plugin, on: true, except });
    await mkdir(join(home, '.central-knot'));
    await writeFile(join(home, '.central-knot/plugins.json'), JSON.stringify({ formatVersion: 1, tools: ['pi-cli'], plugins: [entry('kept', ['claude-cli', 'copilot-cli', 'codex-cli']), entry('everywhere', [])] }));
    const { record } = await readPluginRecord(home);
    assert.deepEqual(record?.plugins.map(each => [each.plugin, each.except]), [['kept', ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli']], ['everywhere', []]]);
    assert.deepEqual(record?.knows, ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'], 'what it knew, until bringForward records more');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('plugins.json: none is no record; one damaged or newer stops writes; one saved reads back', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ck-pluginrecord-'));
  try {
    assert.deepEqual(await readPluginRecord(home), {});
    const record = firstRecord(['claude-cli'], [has('claude-cli', 'pdf')], []);
    await savePluginRecord(home, record);
    assert.deepEqual(await readPluginRecord(home), { record });
    await writeFile(join(home, '.central-knot/plugins.json'), '{ "formatVersion": 1, "tools": [], "plugins": [{ "id": 1 }] }');
    assert.equal((await readPluginRecord(home)).problem, 'The plugins record is damaged. Nothing was written or deleted. Put the record back, then try again. Its plugins’ items are held as they are until then. The next sync takes them up again once the record is back.');
    await writeFile(join(home, '.central-knot/plugins.json'), '{ "formatVersion": 2 }');
    assert.equal((await readPluginRecord(home)).problem, 'The plugins record was written by a newer Central Knot. Nothing was written or deleted. Put the record back, then try again. Its plugins’ items are held as they are until then. The next sync takes them up again once the record is back.');
    await rm(join(home, '.central-knot/plugins.json'));
    await mkdir(join(home, '.central-knot/plugins.json'));
    assert.equal((await readPluginRecord(home)).problem, 'The plugins record could not be read. Nothing was written or deleted. Put the record back, then try again. Its plugins’ items are held as they are until then. The next sync takes them up again once the record is back.');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('An entry’s items placed alone (`alone`): each a kind and a key as the Library keys it, by a tool that takes plugins, split at the first colon; read back as saved; any other shape is a damaged record', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ck-pluginrecord-'));
  try {
    const entry: PluginEntry = { id: 'kit-id', source: '/markets/team', marketName: 'team', plugin: 'kit', on: false, except: [...harnessIds] };
    const placed = withAlone(withAlone(entry, 'copilot-cli', { kind: 'skill', key: 'notes' }), 'codex-cli', { kind: 'mcp', key: 'jira:prod' });
    assert.deepEqual(placed.alone, { 'copilot-cli': ['skill:notes'], 'codex-cli': ['mcp:jira:prod'] });
    assert.deepEqual([placedAlone(placed, 'copilot-cli', 'skill', 'notes'), placedAlone(placed, 'codex-cli', 'mcp', 'jira:prod'), placedAlone(placed, 'claude-cli', 'skill', 'notes'), placedAlone(entry, 'copilot-cli', 'skill', 'notes')],
      [true, true, false, false]);
    assert.equal(withAlone(placed, 'copilot-cli', { kind: 'skill', key: 'notes' }).alone?.['copilot-cli']?.length, 1, 'marked once');
    assert.deepEqual(withoutAloneTool(placed, 'copilot-cli').alone, { 'codex-cli': ['mcp:jira:prod'] });
    assert.equal('alone' in withoutAloneTool(withoutAloneTool(placed, 'copilot-cli'), 'codex-cli'), false, 'none left: no field');
    await savePluginRecord(home, { tools: ['claude-cli'], knows: [...harnessIds], plugins: [placed] });
    assert.deepEqual((await readPluginRecord(home)).record?.plugins[0]?.alone, placed.alone);
    for (const alone of [{ 'pi-cli': ['skill:notes'] }, { 'copilot-cli': ['hook:notes'] }, { 'copilot-cli': ['skill:Notes'] }, { 'copilot-cli': ['skill:'] }, { 'copilot-cli': ['notes'] },
      { 'copilot-cli': 'skill:notes' }, { 'copilot-cli': [1] }, ['skill:notes'], null]) {
      await writeFile(join(home, '.central-knot/plugins.json'), JSON.stringify({ formatVersion: 1, tools: [], knows: [...harnessIds], plugins: [{ ...entry, alone }] }));
      assert.match((await readPluginRecord(home)).problem ?? '', /damaged/, JSON.stringify(alone));
    }
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('An entry’s marks with a tool whose list is empty read back without it, and none left, without the field; a blank key is damaged', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ck-pluginrecord-'));
  try {
    const entry: PluginEntry = { id: 'kit-id', source: '/markets/team', marketName: 'team', plugin: 'kit', on: false, except: [...harnessIds] };
    const write = (alone: unknown) => mkdir(join(home, '.central-knot'), { recursive: true }).then(() => writeFile(join(home, '.central-knot/plugins.json'), JSON.stringify({ formatVersion: 1, tools: [], knows: harnessIds, plugins: [{ ...entry, alone }] })));
    await write({ 'copilot-cli': [], 'codex-cli': ['skill:notes'] });
    assert.deepEqual((await readPluginRecord(home)).record?.plugins[0]?.alone, { 'codex-cli': ['skill:notes'] });
    await write({ 'copilot-cli': [] });
    assert.equal('alone' in (await readPluginRecord(home)).record!.plugins[0]!, false);
    for (const alone of [{ 'copilot-cli': ['skill: '] }, { 'copilot-cli': ['skill:notes', 'skill:notes'] }]) {
      await write(alone);
      assert.match((await readPluginRecord(home)).problem ?? '', /damaged/, JSON.stringify(alone));
    }
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('withEntry replaces an existing plugin entry in place so updating and undoing preserves plugins.json order', () => {
  const mk = (plugin: string, source = '/markets/team', on = true): PluginEntry => ({ id: `${plugin}-id`, source, marketName: 'team', plugin, on, except: [] });
  const record: PluginRecord = { tools: ['claude-cli'], knows: [...harnessIds], plugins: [mk('alpha'), mk('beta'), mk('gamma')] };
  const updatedFirst = withEntry(record, '/markets/team/', 'alpha', { ...record.plugins[0]!, on: false });
  assert.deepEqual(updatedFirst.plugins.map(each => [each.plugin, each.on]), [['alpha', false], ['beta', true], ['gamma', true]]);
  const restoredFirst = withEntry(updatedFirst, '/markets/team', 'alpha', record.plugins[0]!);
  assert.deepEqual(restoredFirst.plugins, record.plugins);
  const updatedMid = withEntry(record, '/markets/team', 'beta', { ...record.plugins[1]!, on: false });
  assert.deepEqual(updatedMid.plugins.map(each => each.plugin), ['alpha', 'beta', 'gamma']);
  const appended = withEntry(record, '/markets/team', 'delta', mk('delta'));
  assert.deepEqual(appended.plugins.map(each => each.plugin), ['alpha', 'beta', 'gamma', 'delta']);
  const removed = withEntry(record, '/markets/team', 'beta', undefined);
  assert.deepEqual(removed.plugins.map(each => each.plugin), ['alpha', 'gamma']);
});
