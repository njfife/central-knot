// Table-driven Undo round-trip invariant suite across all 6 tools, supported actions, refusal cells,
// same-named marketplaces, personal edits, partial retry + save faults, and explicit contract deviations.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { agentKind } from '../src/agents.ts';
import { homePass } from '../src/homepass.ts';
import type { ItemKind } from '../src/library.ts';
import { notUndone, type PluginOp } from '../src/pluginplan.ts';
import { entryOf, type PluginEntry } from '../src/pluginrecord.ts';
import * as engine from '../src/plugins.ts';
import { holds, takesPlugins } from '../src/presence.ts';
import { serverKind } from '../src/servers.ts';
import { keptOwn } from '../src/serverstore.ts';
import { skillKind } from '../src/skills.ts';
import type { HarnessId, PluginTurn } from '../src/types.ts';
import {
  ALL_TOOLS, ITEM_TOOLS, NATIVE_TOOLS, createInvariantHome, putFile, snapshotHome, type HomeSnapshot,
} from './pluginfixture.ts';

const FRESH_KEYS: Record<ItemKind, string[]> = {
  skill: ['alpha-skill', 'beta-skill'],
  agent: ['kit-agent'],
  mcp: ['kit-mcp'],
};

/** Asserts tool bytes/links and all 4 JSON records (ordered) match `before`, while History and version storage only grew cleanly. */
function assertExactRoundTrip(before: HomeSnapshot, after: HomeSnapshot, label: string, expectedPresent: Partial<Record<ItemKind, string[]>> = {}) {
  assert.deepEqual(after.toolDisk, before.toolDisk, `${label}: tool disk files and symlinks must match pre-action snapshot exactly`);
  assert.deepEqual(after.records, before.records, `${label}: all 4 JSON records (including plugins.json order) must match pre-action snapshot`);
  assert.equal(after.sync, before.sync, `${label}: sync.json must stay unchanged`);
  assert.ok(before.historyEvents.length >= 1, `${label}: baseline fixture must contain >= 1 prior History event`);
  assert.ok(Object.keys(before.versions).length >= 1, `${label}: baseline fixture must contain >= 1 stored version file`);
  assert.deepEqual(after.historyEvents.slice(0, before.historyEvents.length), before.historyEvents, `${label}: append-only History prefix must stay intact`);
  for (const [rel, body] of Object.entries(before.versions)) {
    assert.equal(after.versions[rel], body, `${label}: pre-existing stored version ${rel} must stay intact`);
  }
  const libMap = {
    skill: (after.records.skills as { items: Record<string, unknown> }).items,
    agent: (after.records.agents as { items: Record<string, unknown> }).items,
    mcp: (after.records.mcp as { items: Record<string, unknown> }).items,
  };
  assert.ok(libMap.skill['control-off'], `${label}: unrelated Off cleanup-control row must survive`);
  for (const kind of ['skill', 'agent', 'mcp'] as const) {
    const allowed = new Set(expectedPresent[kind] ?? []);
    for (const key of FRESH_KEYS[kind]) {
      if (!allowed.has(key)) assert.equal(libMap[kind][key], undefined, `${label}: fresh ${kind} key ${key} must be absent after Undo`);
    }
  }
}

/** Expected relative tool file paths when `kit`'s standalone item lands in `tool`. */
function expectedItemPath(tool: HarnessId, kind: ItemKind, key: string): string {
  const roots: Record<HarnessId, string> = {
    'claude-cli': '.claude', 'copilot-cli': '.copilot', 'codex-cli': '.codex',
    'pi-cli': '.pi/agent', 'opencode-cli': '.config/opencode', 'antigravity-cli': '.gemini/config',
  };
  if (kind === 'skill') return `${roots[tool]}/skills/${key}/SKILL.md`;
  if (kind === 'agent') {
    if (tool === 'pi-cli') return `.pi/agent/skills/${key}.md`;
    if (tool === 'copilot-cli') return `.copilot/agents/${key}.agent.md`;
    if (tool === 'codex-cli') return `.codex/agents/${key}.toml`;
    return `${roots[tool]}/agents/${key}.md`;
  }
  const mcpPaths: Record<HarnessId, string> = {
    'claude-cli': '.claude.json', 'copilot-cli': '.copilot/mcp-config.json', 'codex-cli': '.codex/config.toml',
    'pi-cli': '.pi/agent/mcp.json', 'opencode-cli': '.config/opencode/opencode.json', 'antigravity-cli': '.gemini/config/mcp_config.json',
  };
  return mcpPaths[tool];
}

describe('Undo round-trip invariant matrix and overlays (isolated temp homes)', { concurrency: true }, () => {

// ---------- 1. Capability matrix: Put all (all 6 tools, fresh install + kept-off enable + item library) ----------

test('Undo round-trip matrix: Put all across all 6 tools (native fresh install, native kept-off enable, item-only library)', async () => {
  type PutAllCase = { label: string; tool: HarnessId; seedOff?: boolean };
  const cases: PutAllCase[] = [
    ...NATIVE_TOOLS.map(tool => ({ label: `Put all fresh native install (${tool})`, tool })),
    ...NATIVE_TOOLS.map(tool => ({ label: `Put all enable kept-off native copy (${tool})`, tool, seedOff: true })),
    ...ITEM_TOOLS.map(tool => ({ label: `Put all item library (${tool})`, tool })),
  ];

  await Promise.all(cases.map(async row => {
    const box = await createInvariantHome();
    try {
      if (row.seedOff) await box.installOnDisk(box.market, 'team', 'kit', row.tool, { off: true });
      await box.settle();
      const before = await snapshotHome(box.home);
      box.calls.length = 0;

      const forward = await box.markets.turn(box.market, 'kit', 'let-in', row.tool, box.home);
      assert.equal(forward.stopped, undefined, `${row.label}: forward stopped unexpectedly`);
      assert.ok((forward.back?.length ?? 0) > 0, `${row.label}: forward must issue Undo ops`);
      const mid = await snapshotHome(box.home);
      assert.notDeepEqual(mid.toolDisk, before.toolDisk, `${row.label}: forward action must land on tool disk`);

      // Verify per-tool supported placements landed.
      if (!takesPlugins(row.tool)) {
        for (const skill of FRESH_KEYS.skill) assert.ok(mid.toolDisk[expectedItemPath(row.tool, 'skill', skill)], `${row.label}: ${skill} placed`);
        assert.ok(mid.toolDisk[expectedItemPath(row.tool, 'mcp', 'kit-mcp')]!.includes('kit-mcp'), `${row.label}: kit-mcp placed`);
        const agentPath = expectedItemPath(row.tool, 'agent', 'kit-agent');
        assert.equal(!!mid.toolDisk[agentPath], holds(row.tool, 'agent'), `${row.label}: agent placement matches tool capability`);
      }

      const undo = await box.markets.undoTurn(box.market, 'kit', forward.before ?? null, forward.back ?? [], box.home);
      assert.equal(undo.stopped, undefined, `${row.label}: Undo stopped`);
      assert.deepEqual(notUndone(forward.back ?? [], undo.done), [], `${row.label}: notUndone must be empty`);
      assertExactRoundTrip(before, await snapshotHome(box.home), row.label);
    } finally { await box.cleanup(); }
  }));
});

// ---------- 2. Capability matrix: Put only across all 6 tools and every supported item kind ----------

test('Undo round-trip matrix: Put only across all 6 tools for every supported kind (skill, agent, mcp)', async () => {
  const kinds: { kind: ItemKind; key: string }[] = [
    { kind: 'skill', key: 'alpha-skill' },
    { kind: 'agent', key: 'kit-agent' },
    { kind: 'mcp', key: 'kit-mcp' },
  ];
  const cells = ALL_TOOLS.flatMap(tool => kinds.filter(item => holds(tool, item.kind)).map(item => ({ tool, item })));
  await Promise.all(cells.map(async ({ tool, item }) => {
    const label = `Put only ${item.kind} (${item.key}) in ${tool}`;
    const box = await createInvariantHome();
    try {
      await box.settle();
      const before = await snapshotHome(box.home);

      const forward = await box.markets.turn(box.market, 'kit', 'let-in', tool, box.home, item);
      assert.equal(forward.stopped, undefined, `${label}: forward stopped`);
      assert.ok((forward.back?.length ?? 0) > 0, `${label}: forward must issue Undo ops`);
      const mid = await snapshotHome(box.home);
      const targetPath = expectedItemPath(tool, item.kind, item.key);
      assert.ok(mid.toolDisk[targetPath]?.includes(item.key), `${label}: expected item written at ${targetPath}`);
      // Sibling skill beta-skill must never materialize on Put only.
      assert.equal(mid.toolDisk[expectedItemPath(tool, 'skill', 'beta-skill')], undefined, `${label}: unrequested sibling must not land`);

      const undo = await box.markets.undoTurn(box.market, 'kit', forward.before ?? null, forward.back ?? [], box.home);
      assert.equal(undo.stopped, undefined, `${label}: Undo stopped`);
      assert.deepEqual(notUndone(forward.back ?? [], undo.done), [], `${label}: notUndone must be empty`);
      const afterDirect = await snapshotHome(box.home);
      assertExactRoundTrip(before, afterDirect, label);

      // For MCP on every tool, also prove an intervening Sync-on refresh (which fills item.own[tool] on disk) still leaves 0 orphan Off rows on Undo.
      if (item.kind === 'mcp') {
        const refreshLabel = `${label} + Sync-on refresh`;
        const forward2 = await box.markets.turn(box.market, 'kit', 'let-in', tool, box.home, item);
        assert.equal(forward2.stopped, undefined, `${refreshLabel}: forward stopped`);
        await homePass({ ...box.share, reads: new Map() }, box.tools, true);
        const undo2 = await box.markets.undoTurn(box.market, 'kit', forward2.before ?? null, forward2.back ?? [], box.home);
        assert.equal(undo2.stopped, undefined, `${refreshLabel}: Undo stopped`);
        assert.deepEqual(notUndone(forward2.back ?? [], undo2.done), [], `${refreshLabel}: notUndone must be empty`);
        const afterRefresh = await snapshotHome(box.home);
        assert.equal((afterRefresh.records.mcp as { items: Record<string, unknown> }).items['kit-mcp'], undefined, `${refreshLabel}: kit-mcp must leave 0 orphan Off rows after Sync-on refresh + Undo`);
        assertExactRoundTrip(afterDirect, afterRefresh, refreshLabel);
      }
    } finally { await box.cleanup(); }
  }));
});

test('Add to all puts only the selected plugin skill in six tools through a sync, and one Undo restores the home', async () => {
  const box = await createInvariantHome();
  try {
    await box.settle();
    const before = await snapshotHome(box.home);
    const only = { kind: 'skill', key: 'alpha-skill' } as const;
    const put = () => box.markets.turn(box.market, 'kit', 'let-in', undefined, box.home, only, undefined, ALL_TOOLS.toReversed());
    const result = await put();
    assert.equal(result.stopped, undefined);
    assert.deepEqual(new Set(result.done.filter(step => step.report.changed).map(step => step.tool)), new Set(ALL_TOOLS));
    assert.deepEqual(new Set(result.done.flatMap(step => step.report.reloads?.map(r => r.tool) ?? [])), new Set(ALL_TOOLS));
    const record = entryOf(await box.pluginRecord(), box.market, 'kit')!;
    assert.deepEqual(new Set(record.selective), new Set(ITEM_TOOLS));
    for (const tool of NATIVE_TOOLS) {
      assert.ok(record.except.includes(tool));
      assert.deepEqual(record.alone?.[tool], ['skill:alpha-skill']);
    }
    assert.equal((await snapshotHome(box.home)).toolDisk[expectedItemPath('opencode-cli', 'skill', only.key)], undefined, 'no duplicate copy to clean up on sync');
    await box.settle();
    const refresh = await box.markets.items(box.market, 'team', 'kit', ALL_TOOLS, box.home);
    assert.equal(refresh.stopped, undefined);
    const after = await snapshotHome(box.home);
    for (const tool of ALL_TOOLS.filter(t => t !== 'opencode-cli')) assert.match(after.toolDisk[expectedItemPath(tool, 'skill', only.key)] ?? '', /alpha-skill/, tool);
    assert.equal(after.toolDisk[expectedItemPath('opencode-cli', 'skill', only.key)], undefined, 'OpenCode reads Claude Code’s folder');
    assert.equal((await box.markets.view()).marketplaces.find(e => e.source === box.market)?.items?.kit?.on['opencode-cli'], 1);
    assert.deepEqual(Object.keys((after.records.skills as { items: object }).items).sort(), ['alpha-skill', 'control-off']);
    assert.deepEqual(after.records.agents, before.records.agents);
    assert.deepEqual(after.records.mcp, before.records.mcp);
    assert.deepEqual((await put()).back, [], 'retry is a no-op');
    assert.deepEqual(await snapshotHome(box.home), after);
    const undo = await box.markets.undoTurn(box.market, 'kit', result.before ?? null, result.back!, box.home);
    assert.equal(undo.stopped, undefined);
    assert.deepEqual(notUndone(result.back!, undo.done), []);
    await box.settle();
    assertExactRoundTrip(before, await snapshotHome(box.home), 'Add to all, sync and Undo');
    assert.deepEqual(box.calls, []);
  } finally { await box.cleanup(); }
});

test('Add to all preserves an active plugin and leaves its siblings and installed copy off after plugin Off', async () => {
  const box = await createInvariantHome();
  try {
    await box.settle();
    const only = { kind: 'skill', key: 'alpha-skill' } as const;
    await box.installOnDisk(box.market, 'team', 'kit', 'codex-cli');
    const external = await box.markets.turn(box.market, 'kit', 'let-in', undefined, box.home, only, undefined, ['pi-cli']);
    const found = entryOf(await box.pluginRecord(), box.market, 'kit')!;
    assert.deepEqual(ALL_TOOLS.filter(tool => !found.except.includes(tool)), ['codex-cli', 'pi-cli'], 'preserve an active install found outside the record');
    assert.equal((await box.markets.undoTurn(box.market, 'kit', null, external.back!, box.home)).stopped, undefined);
    assert.deepEqual(box.calls, []);
    await box.markets.turn(box.market, 'kit', 'on', undefined, box.home, undefined, undefined, ['pi-cli', 'codex-cli']);
    await box.settle();
    box.calls.length = 0;
    const active = await snapshotHome(box.home);
    const more = await box.markets.turn(box.market, 'kit', 'let-in', undefined, box.home, only, undefined, ALL_TOOLS);
    assert.deepEqual(more.back!.map(op => op.tool).sort(), ['antigravity-cli', 'claude-cli', 'copilot-cli', 'opencode-cli']);
    await box.settle();
    const current = entryOf(await box.pluginRecord(), box.market, 'kit')!;
    assert.deepEqual(current.selective, ['opencode-cli', 'antigravity-cli']);
    assert.ok(!current.except.includes('codex-cli') && !current.except.includes('pi-cli'));
    assert.equal((await box.markets.undoTurn(box.market, 'kit', more.before!, more.back!, box.home)).stopped, undefined);
    await box.settle();
    const restored = await snapshotHome(box.home);
    assert.deepEqual(restored.toolDisk, active.toolDisk);
    assert.deepEqual(restored.records, active.records);
    assert.deepEqual(box.calls, []);
    await box.markets.turn(box.market, 'kit', 'off', undefined, box.home);
    await box.settle();
    box.calls.length = 0;
    const before = await snapshotHome(box.home);
    const result = await box.markets.turn(box.market, 'kit', 'let-in', undefined, box.home, only, undefined, ['codex-cli', 'copilot-cli', 'pi-cli']);
    assert.equal(result.stopped, undefined);
    assert.equal(result.done.find(step => step.tool === 'codex-cli')?.report.outcome, 'held');
    assert.equal(result.done.filter(step => step.report.changed).length, 2);
    await box.settle();
    const record = entryOf(await box.pluginRecord(), box.market, 'kit')!;
    assert.deepEqual(record.selective, ['pi-cli']);
    assert.deepEqual(ALL_TOOLS.filter(t => !record.except.includes(t)), ['pi-cli']);
    assert.deepEqual(record.alone, { 'copilot-cli': ['skill:alpha-skill'] });
    const after = await snapshotHome(box.home);
    const expected = { ...before.toolDisk };
    for (const t of ['pi-cli', 'copilot-cli'] as const) {
      const path = expectedItemPath(t, 'skill', only.key);
      assert.match(after.toolDisk[path] ?? '', /alpha-skill/);
      expected[path] = after.toolDisk[path]!;
    }
    assert.deepEqual(after.toolDisk, expected);
    assert.equal((await box.markets.undoTurn(box.market, 'kit', result.before!, result.back!, box.home)).stopped, undefined);
    await box.settle();
    const undone = await snapshotHome(box.home);
    assert.deepEqual(undone.records, before.records);
    assert.deepEqual(undone.toolDisk, before.toolDisk);
    assert.deepEqual(box.calls, []);
  } finally { await box.cleanup(); }
});

test('Add to all gives OpenCode its own file when Claude Code has only a native plugin and Pi has a personal copy', async () => {
  const key = 'release-notes', body = `---\nname: ${key}\ndescription: ${'x'.repeat(1050)}\n---\nSkill body.\n`;
  const box = await createInvariantHome({ plugins: [{ plugin: 'kit', skills: { [key]: body } }] });
  try {
    await box.settle();
    await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
    await putFile(box.at(expectedItemPath('pi-cli', 'skill', key)), body + 'Personal copy.\n');
    const before = await snapshotHome(box.home);
    const put = await box.markets.turn(box.market, 'kit', 'let-in', undefined, box.home, { kind: 'skill', key }, undefined, ALL_TOOLS);
    assert.deepEqual(put.done.filter(step => step.report.changed).map(step => step.tool), ['codex-cli', 'opencode-cli', 'antigravity-cli']);
    await box.settle();
    assert.equal(await readFile(box.at(expectedItemPath('opencode-cli', 'skill', key)), 'utf8'), body);
    assert.equal((await box.markets.undoTurn(box.market, 'kit', put.before ?? null, put.back!, box.home)).stopped, undefined);
    assert.deepEqual((await snapshotHome(box.home)).toolDisk, before.toolDisk);
    assert.deepEqual(box.calls, []);
  } finally { await box.cleanup(); }
});

test('Single Put only with every managed tool occupied never owes a future tool an install', async () => {
  const box = await createInvariantHome({ tools: ['claude-cli', 'pi-cli'] });
  try {
    await box.settle();
    await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
    const single = await box.markets.turn(box.market, 'kit', 'let-in', 'pi-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    assert.equal(single.stopped, undefined);
    box.tools.push('codex-cli', 'antigravity-cli');
    assert.deepEqual((await box.markets.pendingUpdates(box.home)).ops.filter(op => op.plugin === 'kit' && op.action.startsWith('install')), []);
    const entry = entryOf(await box.pluginRecord(), box.market, 'kit')!;
    assert.deepEqual(ALL_TOOLS.filter(t => !entry.except.includes(t)), ['claude-cli', 'pi-cli']);
    assert.deepEqual(entry.selective, ['pi-cli']);
  } finally { await box.cleanup(); }
});

test('Reviewed placement uses the existing linked version in another tool and Undo leaves Pi unchanged', async () => {
  const box = await createInvariantHome();
  try {
    await box.settle();
    await box.markets.turn(box.market, 'kit', 'let-in', 'pi-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    const before = await snapshotHome(box.home);
    const original = before.toolDisk[expectedItemPath('pi-cli', 'skill', 'alpha-skill')]!;
    await putFile(join(box.market, 'plugins/kit/skills/alpha-skill/SKILL.md'), original + 'New marketplace version.\n');
    const reviewed = (await box.markets.detail(box.market, 'kit'))!.reviewRevision!;
    assert.ok(reviewed);
    const put = await box.markets.turn(box.market, 'kit', 'let-in', 'antigravity-cli', box.home, undefined, undefined, undefined, reviewed);
    assert.equal(put.stopped, undefined);
    await box.settle();
    const after = await snapshotHome(box.home);
    for (const t of ['pi-cli', 'antigravity-cli'] as const) assert.equal(after.toolDisk[expectedItemPath(t, 'skill', 'alpha-skill')], original);
    assert.ok(after.toolDisk[expectedItemPath('antigravity-cli', 'skill', 'beta-skill')]);
    assert.equal((await box.markets.undoTurn(box.market, 'kit', put.before!, put.back!, box.home)).stopped, undefined);
    await box.settle();
    assertExactRoundTrip(before, await snapshotHome(box.home), 'Reviewed placement', { skill: ['alpha-skill'] });
  } finally { await box.cleanup(); }
});

// ---------- 3. Capability matrix: Take apart on enabled Claude Code install (with 2-entry plugins.json order check) ----------

test('Undo round-trip matrix: Take apart on enabled Claude Code install omits target skill, leaves zero transient rows, and preserves plugins.json order', async () => {
  const box = await createInvariantHome({
    initialEntries: [
      { id: 'kit-id', source: '', marketName: 'team', plugin: 'kit', on: true, except: ALL_TOOLS.filter(t => t !== 'claude-cli') },
      { id: 'other-id', source: '', marketName: 'team', plugin: 'other-plugin', on: false, except: [...ALL_TOOLS] },
    ],
  });
  try {
    // Bind initialEntries to box.market (placed first before other-plugin so withEntry order preservation is verified!).
    const rec = (await box.pluginRecord())!;
    rec.plugins[0]!.source = box.market;
    rec.plugins[1]!.source = box.market;
    const { savePluginRecord } = await import('../src/pluginrecord.ts');
    await savePluginRecord(box.home, rec);
    await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
    await box.settle();
    const before = await snapshotHome(box.home);

    const forward = await box.markets.turn(box.market, 'kit', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    assert.equal(forward.stopped, undefined);
    const mid = await snapshotHome(box.home);
    assert.equal(mid.toolDisk['.claude/skills/alpha-skill/SKILL.md'], undefined, 'omitted skill never written on disk');
    assert.equal((mid.records.skills as { items: Record<string, unknown> }).items['alpha-skill'], undefined, 'omitted skill never materialized in skills.json');
    assert.ok(mid.toolDisk['.claude/skills/beta-skill/SKILL.md'], 'sibling skill placed');
    assert.ok(mid.toolDisk['.claude/agents/kit-agent.md'], 'sibling agent placed');
    assert.ok(mid.toolDisk['.claude.json']!.includes('kit-mcp'), 'sibling MCP placed');

    const undo = await box.markets.undoTurn(box.market, 'kit', forward.before ?? null, forward.back ?? [], box.home);
    assert.equal(undo.stopped, undefined);
    assert.deepEqual(notUndone(forward.back ?? [], undo.done), []);
    assertExactRoundTrip(before, await snapshotHome(box.home), 'Take apart on Claude Code');
  } finally { await box.cleanup(); }
});

// ---------- 4. Capability matrix: Reversible Uninstall across the 3 native tools (first of 2 entries in plugins.json) ----------

test('Undo round-trip matrix: Reversible Uninstall across Claude Code, Copilot CLI, and Codex restores exact disk and plugins.json order', async () => {
  const { savePluginRecord } = await import('../src/pluginrecord.ts');
  await Promise.all(NATIVE_TOOLS.map(async tool => {
    const label = `Reversible Uninstall (${tool})`;
    const box = await createInvariantHome();
    try {
      await savePluginRecord(box.home, {
        tools: [...ALL_TOOLS], knows: [...ALL_TOOLS],
        plugins: [
          { id: 'kit-id', source: box.market, marketName: 'team', plugin: 'kit', on: true, except: ALL_TOOLS.filter(t => t !== tool) },
          { id: 'other-id', source: box.market, marketName: 'team', plugin: 'other-plugin', on: false, except: [...ALL_TOOLS] },
        ],
      });
      await box.installOnDisk(box.market, 'team', 'kit', tool);
      await box.settle();
      const before = await snapshotHome(box.home);

      const forward = await box.markets.turn(box.market, 'kit', 'uninstall', tool, box.home);
      assert.equal(forward.stopped, undefined, `${label}: forward stopped`);
      assert.ok((forward.back?.length ?? 0) > 0, `${label}: forward issues reinstall Undo op`);
      const mid = await snapshotHome(box.home);
      assert.notDeepEqual(mid.toolDisk, before.toolDisk, `${label}: plugin removed from tool disk`);

      const undo = await box.markets.undoTurn(box.market, 'kit', forward.before ?? null, forward.back ?? [], box.home);
      assert.equal(undo.stopped, undefined, `${label}: Undo stopped`);
      assert.deepEqual(notUndone(forward.back ?? [], undo.done), [], `${label}: notUndone must be empty`);
      assertExactRoundTrip(before, await snapshotHome(box.home), label);
    } finally { await box.cleanup(); }
  }));
});

// ---------- 5. Unsupported cells grouped as refusal cases (zero native calls, unchanged disk & records) ----------

test('Undo round-trip matrix: Unsupported tool/action cells refuse with zero native calls and unchanged disk and records', async () => {
  const refusals: { label: string; seedClaude?: boolean; act: (box: Awaited<ReturnType<typeof createInvariantHome>>) => Promise<{ stopped?: string; done: { report: { outcome: string } }[] }> }[] = [
    { label: 'Put only agent in Antigravity', act: b => b.markets.turn(b.market, 'kit', 'let-in', 'antigravity-cli', b.home, { kind: 'agent', key: 'kit-agent' }) },
    ...(['copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] as HarnessId[]).map(tool => ({
      label: `Take apart on non-Claude tool (${tool})`,
      act: (b: Awaited<ReturnType<typeof createInvariantHome>>) => b.markets.turn(b.market, 'kit', 'take-apart' as PluginTurn, tool, b.home, { kind: 'skill', key: 'alpha-skill' }),
    })),
    { label: 'Take apart on non-skill kind (agent) in Claude Code', seedClaude: true, act: b => b.markets.turn(b.market, 'kit', 'take-apart' as PluginTurn, 'claude-cli', b.home, { kind: 'agent', key: 'kit-agent' }) },
    ...ITEM_TOOLS.map(tool => ({
      label: `Uninstall on item-only tool (${tool})`,
      act: (b: Awaited<ReturnType<typeof createInvariantHome>>) => b.markets.turn(b.market, 'kit', 'uninstall', tool, b.home),
    })),
    { label: 'Put only on Claude Code when plugin already installed whole', seedClaude: true, act: b => b.markets.turn(b.market, 'kit', 'let-in', 'claude-cli', b.home, { kind: 'skill', key: 'alpha-skill' }) },
  ];

  await Promise.all(refusals.map(async row => {
    const box = await createInvariantHome();
    try {
      if (row.seedClaude) await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
      await box.settle();
      const before = await snapshotHome(box.home);
      box.calls.length = 0;

      const res = await row.act(box);
      const refused = !!res.stopped || res.done.length === 0 || res.done.every(s => s.report.outcome === 'held' || s.report.outcome === 'failed');
      assert.ok(refused, `${row.label}: expected refusal`);
      assert.deepEqual(box.calls, [], `${row.label}: zero native tool calls allowed`);
      assertExactRoundTrip(before, await snapshotHome(box.home), row.label);
    } finally { await box.cleanup(); }
  }));
});

// ---------- 6. Overlay: Same-named marketplaces (two local sources, same name, different payloads, native held refusal) ----------

test('Overlay: Same-named marketplaces keep payloads and entry order distinct across Put only + Undo, and refuse native install when tool claims the other source', async () => {
  const eastBody = '---\nname: alpha-skill\ndescription: East.\n---\nEAST PAYLOAD\n';
  const westBody = '---\nname: alpha-skill\ndescription: West.\n---\nWEST PAYLOAD\n';
  const box = await createInvariantHome({
    plugins: [{ plugin: 'kit', skills: { 'alpha-skill': eastBody, 'beta-skill': '---\nname: beta-skill\ndescription: East B.\n---\nEAST B\n' } }],
    extraCatalogs: [{ dir: 'market-west', name: 'team', plugins: [{ plugin: 'kit', skills: { 'alpha-skill': westBody, 'beta-skill': '---\nname: beta-skill\ndescription: West B.\n---\nWEST B\n' } }] }],
  });
  try {
    const west = box.extraRoots['market-west']!;
    const { savePluginRecord } = await import('../src/pluginrecord.ts');
    const eastEntry: PluginEntry = { id: 'east-id', source: box.market, marketName: 'team', plugin: 'kit', on: false, except: [...ALL_TOOLS] };
    const westEntry: PluginEntry = { id: 'west-id', source: west, marketName: 'team', plugin: 'kit', on: false, except: [...ALL_TOOLS] };
    await savePluginRecord(box.home, { tools: [...ALL_TOOLS], knows: [...ALL_TOOLS], plugins: [eastEntry, westEntry] });
    await box.settle();
    const before = await snapshotHome(box.home);

    // 1. Put only from east into Pi -> exact east payload lands; west entry untouched; Undo restores exact snapshot and entry order [east, west].
    const putEast = await box.markets.turn(box.market, 'kit', 'let-in', 'pi-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    assert.equal(putEast.stopped, undefined);
    assert.equal(await readFile(box.at('.pi/agent/skills/alpha-skill/SKILL.md'), 'utf8'), eastBody);
    const midRec = (await box.pluginRecord())!;
    assert.deepEqual(midRec.plugins.map(p => p.id), ['east-id', 'west-id'], 'east entry updated in place ahead of west');
    assert.deepEqual(entryOf(midRec, west, 'kit'), westEntry, 'west entry untouched');
    const undoEast = await box.markets.undoTurn(box.market, 'kit', putEast.before ?? null, putEast.back ?? [], box.home);
    assert.deepEqual(notUndone(putEast.back ?? [], undoEast.done), []);
    assertExactRoundTrip(before, await snapshotHome(box.home), 'same-named marketplace Put only + Undo');

    // 2. Native refusal: Claude Code claims box.market for "team", so installing west's "kit" in Claude Code is held with zero native calls and unchanged disk/records.
    box.calls.length = 0;
    const held = await box.markets.turn(west, 'kit', 'let-in', 'claude-cli', box.home);
    assert.deepEqual(held.done.map(step => step.report.outcome), ['held']);
    assert.deepEqual(box.calls, [], 'zero native calls on same-name held refusal');
    assertExactRoundTrip(before, await snapshotHome(box.home), 'same-named marketplace native held refusal');
  } finally { await box.cleanup(); }
});

// ---------- 7. Overlay: Personal edits (untouched tool + eligible personal sibling in Take apart target tool) ----------

test('Overlay: Personal copies in an untouched tool and an eligible personal sibling in Take apart’s target tool keep exact bytes after action and after Undo', async () => {
  const box = await createInvariantHome();
  try {
    const personalUntouched = '---\nname: beta-skill\ndescription: Personal in Pi.\n---\nMY OWN PI COPY\n';
    const personalSibling = '---\nname: kit-agent\ndescription: Personal agent in Claude.\n---\nMY OWN CLAUDE AGENT\n';
    await putFile(box.at('.pi/agent/skills/beta-skill/SKILL.md'), personalUntouched);
    await putFile(box.at('.claude/agents/kit-agent.md'), personalSibling);
    await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
    await box.settle();
    const before = await snapshotHome(box.home);

    const taken = await box.markets.turn(box.market, 'kit', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    assert.equal(taken.stopped, undefined);
    // Personal copies must retain exact bytes after Take apart!
    assert.equal(await readFile(box.at('.pi/agent/skills/beta-skill/SKILL.md'), 'utf8'), personalUntouched, 'personal copy in untouched tool preserved after action');
    assert.equal(await readFile(box.at('.claude/agents/kit-agent.md'), 'utf8'), personalSibling, 'personal sibling in Claude Code preserved after Take apart');
    assert.ok(await readFile(box.at('.claude/skills/beta-skill/SKILL.md'), 'utf8'), 'plugin beta-skill placed in Claude Code');

    const undone = await box.markets.undoTurn(box.market, 'kit', taken.before ?? null, taken.back ?? [], box.home);
    assert.equal(undone.stopped, undefined);
    assert.deepEqual(notUndone(taken.back ?? [], undone.done), []);
    assert.equal(await readFile(box.at('.pi/agent/skills/beta-skill/SKILL.md'), 'utf8'), personalUntouched, 'personal copy in untouched tool preserved after Undo');
    assert.equal(await readFile(box.at('.claude/agents/kit-agent.md'), 'utf8'), personalSibling, 'personal sibling in Claude Code preserved after Undo');
    const after = await snapshotHome(box.home);
    assert.deepEqual(after.toolDisk, before.toolDisk, 'Take apart with personal edits: whole-home tool disk matches pre-action snapshot');
    assert.deepEqual(after.records.plugins, before.records.plugins, 'plugins.json matches pre-action snapshot');
    assert.deepEqual(after.records.agents, before.records.agents, 'agents.json matches pre-action snapshot');
    assert.deepEqual(after.records.mcp, before.records.mcp, 'mcp.json cleaned up to pre-action snapshot');
    // Pre-existing standalone copy of beta-skill in excluded Pi keeps beta-skill retained Off per cleanupFreshItems contract, while alpha-skill stays absent and control-off survives.
    const skillsItems = (after.records.skills as { items: Record<string, { on: boolean }> }).items;
    assert.equal(skillsItems['alpha-skill'], undefined, 'omitted target alpha-skill never materialized');
    assert.ok(skillsItems['control-off'], 'unrelated Off control row survived');
    assert.equal(skillsItems['beta-skill']?.on, false, 'standalone personal copy in Pi preserves Off row on cleanup');
  } finally { await box.cleanup(); }
});

// ---------- 8. Explicit contract cases ----------

test('Contract cases: changed marketplace version, edited cache overwritten on reinstall, deleted native settings, Copilot live folder, and hand-edited MCP extras', async () => {
  // 8a. Changed marketplace version (1.0.0 installed -> catalog bumped to 2.0.0 -> Uninstall + Undo reinstalls 2.0.0 and reports wasVersion/version).
  const runVer = async () => {
    const bVer = await createInvariantHome();
    try {
      await bVer.installOnDisk(bVer.market, 'team', 'kit', 'claude-cli', { version: '1.0.0' });
      await bVer.settle();
      const beforeRec = (await snapshotHome(bVer.home)).records;
      const catPath = join(bVer.market, '.claude-plugin/marketplace.json');
      const cat = JSON.parse(await readFile(catPath, 'utf8'));
      cat.plugins.find((p: { name: string }) => p.name === 'kit').version = '2.0.0';
      await writeFile(catPath, `${JSON.stringify(cat, null, 2)}\n`);
      const un = await bVer.markets.turn(bVer.market, 'kit', 'uninstall', 'claude-cli', bVer.home);
      const installOp = un.back?.find(op => op.action === 'install') as (PluginOp & { wasVersion?: string }) | undefined;
      assert.equal(installOp?.wasVersion, '1.0.0');
      const undone = await bVer.markets.undoTurn(bVer.market, 'kit', un.before ?? null, un.back ?? [], bVer.home);
      const step = undone.done.find(s => s.action === 'install') as (typeof undone.done[number] & { wasVersion?: string }) | undefined;
      assert.deepEqual([step?.wasVersion, step?.report.version], ['1.0.0', '2.0.0']);
      assert.deepEqual((await snapshotHome(bVer.home)).records, beforeRec, 'records restore even when reinstalled version advances');
    } finally { await bVer.cleanup(); }
  };

  // 8b. Edited installed cache overwritten on reinstall (contract: reinstalls clean marketplace copy).
  const runEdit = async () => {
    const bEdit = await createInvariantHome();
    try {
      await bEdit.installOnDisk(bEdit.market, 'team', 'kit', 'claude-cli');
      const cachedSkill = bEdit.at('.claude/plugins/cache/team/kit/1.0.0/skills/alpha-skill/SKILL.md');
      const cleanMarketplaceBytes = await readFile(join(bEdit.market, 'plugins/kit/skills/alpha-skill/SKILL.md'), 'utf8');
      await writeFile(cachedSkill, 'EDITED BY HAND IN CACHE\n');
      await bEdit.settle();
      const beforeRec = (await snapshotHome(bEdit.home)).records;
      const un = await bEdit.markets.turn(bEdit.market, 'kit', 'uninstall', 'claude-cli', bEdit.home);
      const undone = await bEdit.markets.undoTurn(bEdit.market, 'kit', un.before ?? null, un.back ?? [], bEdit.home);
      assert.deepEqual(notUndone(un.back ?? [], undone.done), []);
      assert.equal(await readFile(cachedSkill, 'utf8'), cleanMarketplaceBytes, 'reinstall restores marketplace copy, overwriting cache edit');
      assert.deepEqual((await snapshotHome(bEdit.home)).records, beforeRec);
    } finally { await bEdit.cleanup(); }
  };

  // 8c. Deleted native settings (Claude Code pluginConfigs + Codex extra plugin table key): marked deleted on Uninstall & Undo, not restored on reinstall.
  const runDeleted = async (tool: 'claude-cli' | 'codex-cli') => {
    const bSet = await createInvariantHome();
    try {
      await bSet.installOnDisk(bSet.market, 'team', 'kit', tool, tool === 'claude-cli' ? { claudeOptions: { env: 'prod' } } : { codexExtra: 'custom_key = "keep"' });
      await bSet.settle();
      const beforeRec = (await snapshotHome(bSet.home)).records;
      const un = await bSet.markets.turn(bSet.market, 'kit', 'uninstall', tool, bSet.home);
      assert.equal(un.done.find(s => s.action === 'remove')?.deleted, true, `${tool}: uninstall marks ownSettings deleted`);
      assert.equal(un.back?.find(op => op.action === 'install')?.deleted, true, `${tool}: Undo install op carries deleted flag`);
      const undone = await bSet.markets.undoTurn(bSet.market, 'kit', un.before ?? null, un.back ?? [], bSet.home);
      assert.equal(undone.done.find(s => s.action === 'install')?.deleted, true, `${tool}: Undo install step reports deleted settings`);
      if (tool === 'claude-cli') assert.equal(JSON.parse(await readFile(bSet.at('.claude/settings.json'), 'utf8')).pluginConfigs, undefined);
      else assert.equal((await readFile(bSet.at('.codex/config.toml'), 'utf8')).includes('custom_key'), false);
      assert.deepEqual((await snapshotHome(bSet.home)).records, beforeRec);
    } finally { await bSet.cleanup(); }
  };

  // 8d. Copilot CLI live directory marketplace stays installed-and-Off on Undo of a fresh install.
  const runLive = async () => {
    const bLive = await createInvariantHome({ copilotLive: true });
    try {
      await bLive.settle();
      const beforeRec = (await snapshotHome(bLive.home)).records;
      const put = await bLive.markets.turn(bLive.market, 'kit', 'let-in', 'copilot-cli', bLive.home);
      assert.equal(put.stopped, undefined);
      const undone = await bLive.markets.undoTurn(bLive.market, 'kit', put.before ?? null, put.back ?? [], bLive.home);
      assert.equal(undone.stopped, undefined);
      assert.deepEqual(notUndone(put.back ?? [], undone.done), []);
      assert.equal(undone.done.find(s => s.tool === 'copilot-cli')?.report.outcome, 'plugin-off', 'live Copilot Undo reports plugin-off');
      const state = await engine.installState({ home: bLive.home, dataDir: join(bLive.base, 'data'), binaries: {}, reads: new Map() }, 'copilot-cli', 'team', 'kit');
      assert.equal(state.state, 'installed');
      assert.equal(state.live, true);
      assert.equal(state.off, true, 'Copilot CLI live folder stays installed and Off after Undo');
      assert.deepEqual((await snapshotHome(bLive.home)).records, beforeRec, 'Central Knot records restore cleanly');
    } finally { await bLive.cleanup(); }
  };

  // 8e. Post-return hand-edited MCP tool-specific `extras` (Copilot timeout: 5000) before Undo is preserved on Off row with exact extras.
  const runOwnEdit = async () => {
    const bOwnEdit = await createInvariantHome();
    try {
      await bOwnEdit.settle();
      const put = await bOwnEdit.markets.turn(bOwnEdit.market, 'kit', 'let-in', 'copilot-cli', bOwnEdit.home, { kind: 'mcp', key: 'kit-mcp' });
      const mcpPath = bOwnEdit.at('.copilot/mcp-config.json');
      const cfg = JSON.parse(await readFile(mcpPath, 'utf8'));
      cfg.mcpServers['kit-mcp'].timeout = 5000;
      await writeFile(mcpPath, `${JSON.stringify(cfg, null, 2)}\n`);
      const undone = await bOwnEdit.markets.undoTurn(bOwnEdit.market, 'kit', put.before ?? null, put.back ?? [], bOwnEdit.home);
      assert.deepEqual(notUndone(put.back ?? [], undone.done), []);
      const row = (await serverKind.open(bOwnEdit.share)).library.items['kit-mcp'];
      assert.ok(row && !row.on, 'post-return hand-edited MCP row must stay preserved Off after Undo');
      assert.equal((await keptOwn(bOwnEdit.share, row, 'copilot-cli'))?.extras?.timeout, 5000, 'keptOwn preserves post-return timeout: 5000');
    } finally { await bOwnEdit.cleanup(); }
  };

  await Promise.all([runVer(), runEdit(), runDeleted('claude-cli'), runDeleted('codex-cli'), runLive(), runOwnEdit()]);
});

});

// ---------- 9a. Concurrent MCP edit between write and turn return (isolated serial test because serverKind.write is wrapped briefly) ----------

test('Contract: concurrent MCP extras edit (timeout: 5000) right after serverKind.write before turn returns is preserved on Undo (Put only and Pi Put all, direct and after Sync-on refresh)', async () => {
  const runCase = async (label: string, tool: HarnessId, mcpRel: string, only: { kind: ItemKind; key: string } | undefined, withRefresh: boolean) => {
    const box = await createInvariantHome();
    try {
      await box.settle();
      const mcpPath = box.at(mcpRel);
      const origWrite = serverKind.write;
      let injected = false;
      serverKind.write = async (context, item, harness, here, content) => {
        const res = await origWrite(context, item, harness, here, content);
        if (!injected && context.home === box.home && harness === tool && item.key === 'kit-mcp') {
          injected = true;
          const cfg = JSON.parse(await readFile(mcpPath, 'utf8'));
          cfg.mcpServers['kit-mcp'].timeout = 5000;
          await writeFile(mcpPath, `${JSON.stringify(cfg, null, 2)}\n`);
        }
        return res;
      };
      let put: Awaited<ReturnType<typeof box.markets.turn>>;
      try {
        put = await box.markets.turn(box.market, 'kit', 'let-in', tool, box.home, only);
      } finally { serverKind.write = origWrite; }
      assert.equal(injected, true, `${label}: concurrent edit injected right after serverKind.write`);
      assert.equal(put.stopped, undefined, `${label}: turn stopped`);
      if (withRefresh) await homePass({ ...box.share, reads: new Map() }, box.tools, true);

      const undone = await box.markets.undoTurn(box.market, 'kit', put.before ?? null, put.back ?? [], box.home);
      assert.equal(undone.stopped, undefined, `${label}: Undo stopped`);
      assert.deepEqual(notUndone(put.back ?? [], undone.done), [], `${label}: notUndone must be empty`);
      const row = (await serverKind.open(box.share)).library.items['kit-mcp'];
      assert.ok(row && !row.on, `${label}: concurrently hand-edited MCP row must stay preserved Off after Undo`);
      assert.equal((await keptOwn(box.share, row, tool))?.extras?.timeout, 5000, `${label}: keptOwn preserves concurrent timeout: 5000`);
    } finally { await box.cleanup(); }
  };

  await runCase('Copilot Put only (direct Undo)', 'copilot-cli', '.copilot/mcp-config.json', { kind: 'mcp', key: 'kit-mcp' }, false);
  await runCase('Pi Put all (direct Undo)', 'pi-cli', '.pi/agent/mcp.json', undefined, false);
  await runCase('Pi Put all (with intervening Sync-on homePass)', 'pi-cli', '.pi/agent/mcp.json', undefined, true);
});

// ---------- 9. Overlay: Partial retry (isolated serial test because serverKind.save is patched briefly in try/finally) ----------

test('Overlay: Partial Undo retry survives reinstall failure and mid-cleanup Library save fault, preserves exact call counts, restores equality, and no-ops on completed replay', async () => {
  let failInstallOnce = true;
  const box = await createInvariantHome({
    onInstall: (plugin, tool) => (failInstallOnce && plugin === 'kit' && tool === 'claude-cli' ? (failInstallOnce = false, 'Simulated reinstall failure.') : undefined),
  });
  try {
    await box.installOnDisk(box.market, 'team', 'kit', 'claude-cli');
    await box.settle();
    const before = await snapshotHome(box.home);
    box.calls.length = 0;

    const taken = await box.markets.turn(box.market, 'kit', 'take-apart' as PluginTurn, 'claude-cli', box.home, { kind: 'skill', key: 'alpha-skill' });
    assert.equal(taken.stopped, undefined);
    assert.deepEqual(box.calls, ['uninstall kit@team claude-cli']);

    // Attempt 1: items-back removes standalone copies, then native reinstall fails.
    const attempt1 = await box.markets.undoTurn(box.market, 'kit', taken.before ?? null, taken.back ?? [], box.home);
    const left1 = notUndone(taken.back ?? [], attempt1.done);
    assert.deepEqual(left1.map(op => op.action), ['install', 'cleanup-items'], 'items-back settled; install + cleanup-items remain');
    assert.deepEqual(box.calls, ['uninstall kit@team claude-cli', 'install kit claude-cli']);
    const afterAttempt1 = await snapshotHome(box.home);
    assert.equal(afterAttempt1.toolDisk['.claude/skills/beta-skill/SKILL.md'], undefined, 'standalone skill already removed after attempt 1');
    assert.ok((afterAttempt1.records.skills as { items: Record<string, unknown> }).items['beta-skill'], 'transient Library rows stay until reinstall + cleanup settle');

    // Attempt 2: retry exact remaining plan `left1`, injecting one-shot save fault on serverKind (after skillKind + agentKind clean up!).
    const origServerSave = serverKind.save;
    let failServerSaveOnce = true;
    serverKind.save = async (homeDir, library) => {
      if (failServerSaveOnce && homeDir === box.home && !library.items['kit-mcp']) { failServerSaveOnce = false; throw new Error('Simulated cleanup save fault'); }
      return origServerSave(homeDir, library);
    };
    let attempt2: Awaited<ReturnType<typeof box.markets.undoTurn>>;
    try {
      attempt2 = await box.markets.undoTurn(box.market, 'kit', taken.before ?? null, left1, box.home);
    } finally { serverKind.save = origServerSave; }

    const left2 = notUndone(left1, attempt2.done);
    assert.deepEqual(left2.map(op => op.action), ['cleanup-items'], 'reinstall succeeded; only cleanup-items remains after serverKind save fault');
    assert.deepEqual(box.calls, ['uninstall kit@team claude-cli', 'install kit claude-cli', 'install kit claude-cli'], 'install ran once on retry');
    assert.equal((await skillKind.open(box.share)).library.items['beta-skill'], undefined, 'earlier kind (skills) already cleaned up');
    assert.equal((await agentKind.open(box.share)).library.items['kit-agent'], undefined, 'earlier kind (agents) already cleaned up');
    assert.ok((await serverKind.open(box.share)).library.items['kit-mcp'], 'failed later kind (mcp) awaits retry');

    // Attempt 3: retry exact remaining plan `left2` (`[cleanup-items]`) on the same instance -> zero native calls, exact final equality!
    const attempt3 = await box.markets.undoTurn(box.market, 'kit', taken.before ?? null, left2, box.home);
    assert.equal(attempt3.stopped, undefined);
    assert.deepEqual(notUndone(left2, attempt3.done), []);
    assert.equal(box.calls.filter(c => c.startsWith('install')).length, 2, 'cleanup-only retry runs zero native installs');
    const finalSnap = await snapshotHome(box.home);
    assertExactRoundTrip(before, finalSnap, 'partial retry final state');

    // Attempt 4: replay completed cleanup plan -> idempotent Already undone, zero native calls, zero disk/record mutation!
    const callsBeforeReplay = [...box.calls];
    const replay = await box.markets.undoTurn(box.market, 'kit', taken.before ?? null, left2, box.home);
    assert.equal(replay.stopped, undefined);
    assert.deepEqual(replay.done.map(s => s.report.message), ['Already undone.']);
    assert.deepEqual(box.calls, callsBeforeReplay, 'replay triggers zero native calls');
    assert.deepEqual(await snapshotHome(box.home), finalSnap, 'replay mutates zero bytes or records');
  } finally { await box.cleanup(); }
});
