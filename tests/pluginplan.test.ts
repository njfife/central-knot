import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { batches, consequentialRun, notUndone, resultLines, resultParts, resultSentence, reverse, runPlan, shortOf, staleMarketplaceNotes, undoTitle, unreachedOps, type PlanApi, type PluginDone, type PluginOp, type ResultLine } from '../src/pluginplan.ts';
import type { ActionReport, HarnessId } from '../src/types.ts';

const op = (plugin: string, tool: HarnessId, action: PluginOp['action'] = 'install'): PluginOp => ({ source: 'anthropics/skills', marketName: 'anthropic-agent-skills', plugin, tool, action });

test('A run does each plugin’s installs as one command, then its removals tool by tool', () => {
  const plan = batches([op('pdf', 'claude-cli'), op('docx', 'codex-cli', 'remove'), op('pdf', 'codex-cli'), op('pdf', 'copilot-cli', 'remove')]);
  assert.deepEqual(plan.map(batch => [batch.plugin, batch.action, batch.tools]), [
    ['pdf', 'install', ['claude-cli', 'codex-cli']],
    ['pdf', 'remove', ['copilot-cli']],
    ['docx', 'remove', ['codex-cli']],
  ]);
});

test('Updates run after a plugin’s installs as one command, are never undone, and the result names the new version and says so', () => {
  assert.deepEqual(batches([op('pdf', 'claude-cli', 'update'), op('pdf', 'copilot-cli'), op('pdf', 'codex-cli', 'update')]).map(step => [step.action, step.tools]),
    [['install', ['copilot-cli']], ['update', ['claude-cli', 'codex-cli']]]);
  const updated = (tool: HarnessId, version: string, changed = true): PluginDone => ({ ...op('pdf', tool, 'update'), report: { tool, outcome: 'updated', message: '', runs: [], version, ...(changed ? { changed } : {}) } });
  const done = [updated('codex-cli', '2.0.0'), updated('claude-cli', '2.0.0'), updated('copilot-cli', '2.0.0', false)];
  assert.deepEqual(reverse(done), [], 'an update has no way back');
  assert.equal(resultLines(done)[0]?.text, 'updated to 2.0.0 in Claude Code and Codex, which can’t be undone; already up to date in Copilot CLI');
  assert.equal(resultLines([updated('codex-cli', '2.0.0'), updated('claude-cli', '1.9.5')])[0]?.text, 'updated to 1.9.5 in Claude Code; to 2.0.0 in Codex, which can’t be undone');
  // A copy that differed at the same version says how it was brought up to date.
  const byContent = (tool: HarnessId, how: 'update' | 'reinstall'): PluginDone => ({ ...updated(tool, '1.2.0'), report: { ...updated(tool, '1.2.0').report, byContent: how } });
  assert.equal(resultLines([byContent('claude-cli', 'reinstall'), byContent('codex-cli', 'update'), updated('copilot-cli', '2.0.0')])[0]?.text,
    'reinstalled from the marketplace’s copy of 1.2.0 in Claude Code; updated to 2.0.0 in Copilot CLI; updated to the marketplace’s copy of 1.2.0 in Codex, which can’t be undone');
});

test('Undo reverses only what really changed, and the report names each plugin once per marketplace', () => {
  const done: PluginDone[] = [
    { ...op('pdf', 'claude-cli'), report: { tool: 'claude-cli', outcome: 'installed', message: 'Installed.', runs: [], changed: true } },
    { ...op('pdf', 'codex-cli'), report: { tool: 'codex-cli', outcome: 'failed', message: 'It stopped with exit code 1.', runs: [] } },
    { ...op('docx', 'copilot-cli', 'remove'), report: { tool: 'copilot-cli', outcome: 'uninstalled', message: 'Uninstalled.', runs: [], changed: true } },
    // Already installed before this run (the view was stale): Undo must not remove what the person already had.
    { ...op('pdf', 'claude-cli'), source: 'other/market', report: { tool: 'claude-cli', outcome: 'installed', message: 'Already installed in Claude Code.', runs: [] } },
  ];
  assert.deepEqual(reverse(done).map(entry => [entry.plugin, entry.tool, entry.action]), [['docx', 'copilot-cli', 'install'], ['pdf', 'claude-cli', 'remove']], 'last first');
  assert.deepEqual(resultLines(done), [
    { source: 'anthropics/skills', plugin: 'pdf', ok: true, text: 'installed in Claude Code', short: 'installed in Claude Code' },
    { source: 'anthropics/skills', plugin: 'pdf', tool: 'codex-cli', ok: false, text: 'Codex: It stopped with exit code 1.', short: 'Codex: It stopped with exit code 1.' },
    { source: 'anthropics/skills', plugin: 'docx', ok: true, text: 'uninstalled from Copilot CLI', short: 'uninstalled from Copilot CLI' },
    { source: 'other/market', plugin: 'pdf', ok: true, text: 'already in Claude Code', short: 'already in Claude Code' },
  ]);
});

test('A run goes on past a step that throws, and a refusal stops it there: the rest doesn’t run', async () => {
  const ops = [op('pdf', 'claude-cli'), op('docx', 'claude-cli'), op('xlsx', 'claude-cli')];
  const seen: string[] = [];
  const api = {
    install: async (_source: string, _marketName: string, plugin: string, tools: HarnessId[]) => {
      seen.push(plugin);
      if (plugin === 'pdf') throw new Error('IPC gone');
      if (plugin === 'xlsx') return { stopped: 'Writing isn’t allowed here.', reports: [] };
      return { reports: tools.map(tool => ({ tool, outcome: 'installed' as const, message: '', runs: [], changed: true })) };
    },
    uninstall: async () => ({ reports: [] }),
    setSkill: async () => ({ reports: [] }),
  };
  const result = await runPlan(ops, api, '/home');
  assert.deepEqual(seen, ['pdf', 'docx', 'xlsx']);
  assert.deepEqual(result.done.map(entry => [entry.plugin, entry.report.outcome]), [['pdf', 'failed'], ['docx', 'installed']]);
  assert.equal(result.stopped, 'Writing isn’t allowed here.');
  assert.equal(result.stoppedStep?.plugin, 'xlsx');
  assert.deepEqual(result.stoppedStep?.tools, ['claude-cli']);
  const { stoppedTool } = await import('../src/pluginplan.ts');
  const { leftOutSentence } = await import('../src/words.ts');
  assert.equal(stoppedTool(leftOutSentence('claude-cli'), ['claude-cli', 'codex-cli']), 'claude-cli');
  assert.equal(stoppedTool('Writing isn’t allowed here.', ['claude-cli']), undefined);
});

test('An uninstall’s Undo says it installs the marketplace’s copy again, and where the uninstall deleted settings, that it comes back without them', () => {
  const back: PluginOp[] = [{ ...op('pdf', 'claude-cli'), deleted: true }, op('pdf', 'claude-cli', 'plugin-off')];
  assert.equal(undoTitle(back, { plugin: 'pdf' }), 'Installs pdf again in Claude Code, from the marketplace, without its saved options, off as it was.');
  assert.equal(undoTitle([op('pdf', 'codex-cli')], { plugin: 'pdf' }), 'Installs pdf again in Codex, from the marketplace.');
  const done: PluginDone[] = [{ ...back[0]!, report: { tool: 'claude-cli', outcome: 'installed', message: '', runs: [], changed: true } }];
  assert.equal(resultSentence(resultLines(done, true), true), 'Undone: pdf reinstalled in Claude Code, without its saved options.');
  const removedClaude: PluginDone[] = [{ ...op('pdf', 'claude-cli', 'remove'), deleted: true, report: { tool: 'claude-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } }];
  assert.equal(resultSentence(resultLines(removedClaude, false), false), 'pdf: uninstalled from Claude Code; its saved options were deleted.');
  const removedCodex: PluginDone[] = [{ ...op('pdf', 'codex-cli', 'remove'), deleted: true, report: { tool: 'codex-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } }];
  assert.equal(resultSentence(resultLines(removedCodex, false), false), 'pdf: uninstalled from Codex; its MCP servers’ settings were deleted.');
  const unknownBack: PluginOp[] = [{ ...op('pdf', 'claude-cli'), deleted: 'unknown' }];
  assert.equal(undoTitle(unknownBack, { plugin: 'pdf' }), 'Installs pdf again in Claude Code, from the marketplace; its record couldn’t be read, so it isn’t known whether its saved options are still there.');
  assert.equal(undoTitle([...unknownBack, op('pdf', 'claude-cli', 'plugin-off')], { plugin: 'pdf' }), 'Installs pdf again in Claude Code, from the marketplace, off as it was; its record couldn’t be read, so it isn’t known whether its saved options are still there.');
  assert.equal(undoTitle([{ ...op('pdf', 'codex-cli'), deleted: 'unknown' }], { plugin: 'pdf' }), 'Installs pdf again in Codex, from the marketplace; its record couldn’t be read, so it isn’t known whether its MCP servers’ settings are still there.');
  const unknownRemoved: PluginDone[] = [{ ...op('pdf', 'claude-cli', 'remove'), deleted: 'unknown', report: { tool: 'claude-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } }];
  assert.equal(resultSentence(resultLines(unknownRemoved, false), false), 'pdf: uninstalled from Claude Code; its record couldn’t be read, so it isn’t known whether its saved options are still there.');
  const unknownDone: PluginDone[] = [{ ...unknownBack[0]!, report: { tool: 'claude-cli', outcome: 'installed', message: '', runs: [], changed: true } }];
  assert.equal(resultSentence(resultLines(unknownDone, true), true), 'Undone: pdf reinstalled in Claude Code; its record couldn’t be read, so it isn’t known whether its saved options are still there.');
  const step = (action: PluginOp['action'], changed = true): PluginDone => ({ ...op('pdf', 'claude-cli', action), report: { tool: 'claude-cli', outcome: action === 'remove' ? 'uninstalled' : action === 'update' ? 'updated' : action === 'install' ? 'installed' : 'plugin-off', message: '', runs: [], changed } });
  assert.deepEqual([
    consequentialRun(undefined),
    consequentialRun({ done: [step('remove')], undo: false, home: '/h' }),
    consequentialRun({ done: [step('update')], undo: false, home: '/h' }),
    consequentialRun({ done: [step('install')], undo: true, home: '/h' }),
    consequentialRun({ done: [step('install')], undo: false, home: '/h' }),
    consequentialRun({ done: [step('plugin-off')], undo: false, home: '/h' }),
    consequentialRun({ done: [step('remove', false)], undo: false, home: '/h' }),
  ], [false, true, false, true, false, false, false]);
});

test('An Undo says what came back, and keeps what it did not get to', () => {
  const undoOps = [op('pdf', 'claude-cli', 'remove'), op('docx', 'codex-cli', 'install'), op('xlsx', 'claude-cli', 'remove'), op('pptx', 'codex-cli', 'remove')];
  const done: PluginDone[] = [
    { ...undoOps[0]!, report: { tool: 'claude-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } },
    { ...undoOps[1]!, report: { tool: 'codex-cli', outcome: 'installed', message: '', runs: [], changed: true } },
    // Already gone when the Undo reached it: nothing left to do, so "Undo the rest" doesn't offer it again.
    { ...undoOps[3]!, report: { tool: 'codex-cli', outcome: 'uninstalled', message: 'Not installed in Codex.', runs: [] } },
  ];
  assert.equal(resultSentence(resultLines(done.slice(0, 2), true), true), 'Undone: pdf removed from Claude Code; docx reinstalled in Codex.');
  assert.deepEqual(resultParts(resultLines(done.slice(0, 1), true), true), ['Undone: ', { plugin: 'pdf', source: 'anthropics/skills' }, ' removed from Claude Code', '.']);
  // Undo of a fresh live Copilot CLI install leaves it off rather than removed: "turned off in", distinct from an Off-then-On's "off again in".
  const liveUndone: PluginDone[] = [
    { ...op('pdf', 'copilot-cli', 'remove'), report: { tool: 'copilot-cli', outcome: 'plugin-off', message: '', runs: [], changed: true } },
    { ...op('docx', 'claude-cli', 'plugin-off'), report: { tool: 'claude-cli', outcome: 'plugin-off', message: '', runs: [], changed: true } },
  ];
  assert.equal(resultSentence(resultLines(liveUndone, true), true), 'Undone: pdf turned off in Copilot CLI; docx off again in Claude Code.');
  // Undo's hover uses the same rule via reverse(): a live Copilot CLI fresh install says "turns it off in Copilot CLI, kept installed"; Claude Code and cached copies still say "uninstalls".
  const installed = (tool: HarnessId, live?: true): PluginDone => ({ ...op('pdf', tool), report: { tool, outcome: 'installed', message: '', runs: [], changed: true, ...(live ? { live } : {}) } });
  assert.equal(undoTitle(reverse([installed('copilot-cli', true)]), { plugin: 'pdf' }),
    'Reverses what changed for pdf, through each tool’s own command or switch: turns it off in Copilot CLI, kept installed.');
  assert.equal(undoTitle(reverse([installed('claude-cli'), installed('copilot-cli', true)]), { plugin: 'pdf' }),
    'Reverses what changed for pdf, through each tool’s own command or switch: uninstalls it from Claude Code and turns it off in Copilot CLI, kept installed.');
  assert.equal(undoTitle(reverse([installed('copilot-cli')]), { plugin: 'pdf' }),
    'Reverses what changed for pdf, through each tool’s own command or switch: uninstalls it from Copilot CLI.');
  assert.equal(undoTitle(reverse([installed('claude-cli', true)]), { plugin: 'pdf' }),
    'Reverses what changed for pdf, through each tool’s own command or switch: uninstalls it from Claude Code.');
  assert.deepEqual(notUndone(undoOps, done).map(entry => entry.plugin), ['xlsx']);
  // A held items-back step is already settled (the take was undone and applied released), so "Undo the rest" is not offered; a held install/remove still stays in notUndone.
  const heldBack = op('kit', 'pi-cli', 'items-back');
  const heldRemove = op('kit', 'claude-cli', 'remove');
  assert.deepEqual(notUndone([heldBack, heldRemove], [
    { ...heldBack, report: { tool: 'pi-cli', outcome: 'held', message: 'maps: Couldn’t put Pi’s own copy back: it keeps the copy it has.', runs: [] } },
    { ...heldRemove, report: { tool: 'claude-cli', outcome: 'held', message: 'Held.', runs: [] } },
  ]).map(entry => [entry.tool, entry.action]), [['claude-cli', 'remove']]);
  // A run where nothing succeeded has no result sentence (its failures show in the problem band).
  const failed: PluginDone[] = [{ ...undoOps[2]!, report: { tool: 'claude-cli', outcome: 'failed', message: 'x', runs: [] } }];
  assert.equal(resultSentence(resultLines(failed, true), true), '');
});

test('The toolbar counts three or more tools; the full sentence names them', () => {
  const done: PluginDone[] = [op('pdf', 'claude-cli'), op('pdf', 'copilot-cli'), op('pdf', 'codex-cli')].map(entry => ({ ...entry, report: { tool: entry.tool, outcome: 'installed', message: '', runs: [], changed: true } }));
  const lines = resultLines(done);
  assert.equal(lines[0]!.text, 'installed in Claude Code, Copilot CLI and Codex');
  assert.deepEqual(resultParts(lines, false, { short: true }), [{ plugin: 'pdf', source: 'anthropics/skills' }, ': installed in 3 tools', '.']);
  const twoSame: ResultLine[] = [
    { source: '/m', plugin: 'alpha', ok: true, text: 'its items were put in OpenCode', short: 'its items were put in OpenCode' },
    { source: '/m', plugin: 'beta', ok: true, text: 'its items were put in OpenCode', short: 'its items were put in OpenCode' },
  ];
  assert.deepEqual(resultParts(twoSame, false, { short: true }), [{ plugin: 'alpha', source: '/m' }, ': its items were put in OpenCode', '; ', { plugin: 'beta', source: '/m' }, ': its items were put in OpenCode', '.']);
  assert.deepEqual(resultParts(twoSame, false, { short: true, group: true }), [{ plugin: 'alpha', source: '/m' }, ' and ', { plugin: 'beta', source: '/m' }, ': their items were put in OpenCode', '.']);
});

test('Grouped bulk results use “their items” for two plugins, keep names for short alone, and omit repeated names only when named matches', () => {
  const partialTwo: ResultLine[] = [
    { source: '/m', plugin: 'fail-alpha', ok: true, text: 'its items were put in Pi, OpenCode and Antigravity', short: 'its items were put in 3 tools' },
    { source: '/m', plugin: 'fail-alpha', tool: 'claude-cli', ok: false, text: 'Claude Code: Not installed.', short: 'Claude Code: Not installed.' },
    { source: '/m', plugin: 'fail-beta', ok: true, text: 'its items were put in Pi, OpenCode and Antigravity', short: 'its items were put in 3 tools' },
    { source: '/m', plugin: 'fail-beta', tool: 'claude-cli', ok: false, text: 'Claude Code: Not installed.', short: 'Claude Code: Not installed.' },
  ];
  const both = [{ source: '/m', plugin: 'fail-alpha' }, { source: '/m', plugin: 'fail-beta' }];
  // `short` alone only counts tools and never drops plugin names.
  assert.deepEqual(resultParts(partialTwo, false, { short: true, group: true }),
    [{ plugin: 'fail-alpha', source: '/m' }, ' and ', { plugin: 'fail-beta', source: '/m' }, ': their items were put in 3 tools', '.']);
  // Explicit `named` matching the single succeeded group drops the repeated names (both short and full forms).
  assert.deepEqual(resultParts(partialTwo, false, { short: true, group: true, named: both }), ['Their items were put in 3 tools', '.']);
  assert.deepEqual(resultParts(partialTwo, false, { short: false, group: true, named: both }), ['Their items were put in Pi, OpenCode and Antigravity', '.']);
  // Single plugin partial failure: omits repeated name when `named` matches, keeping singular pronoun.
  assert.deepEqual(resultParts(partialTwo.slice(0, 2), false, { short: true, named: [both[0]!] }), ['Its items were put in 3 tools', '.']);
  // One success + one failure with same ok text: keeps both names because only one was named in the lead.
  const oneFailOneOk: ResultLine[] = [
    { source: '/m', plugin: 'alpha', ok: true, text: 'its items were put in 3 tools', short: 'its items were put in 3 tools' },
    { source: '/m', plugin: 'fail-beta', ok: true, text: 'its items were put in 3 tools', short: 'its items were put in 3 tools' },
    { source: '/m', plugin: 'fail-beta', tool: 'claude-cli', ok: false, text: 'Claude Code: Not installed.', short: 'Claude Code: Not installed.' },
  ];
  assert.deepEqual(resultParts(oneFailOneOk, false, { short: true, group: true, named: [both[1]!] }), [{ plugin: 'alpha', source: '/m' }, ' and ', { plugin: 'fail-beta', source: '/m' }, ': their items were put in 3 tools', '.']);
  // Only one of two failed plugins had items placed: keeps that plugin's name.
  const oneOfTwoPlaced: ResultLine[] = [
    { source: '/m', plugin: 'fail-alpha', tool: 'claude-cli', ok: false, text: 'Claude Code: Not installed.', short: 'Claude Code: Not installed.' },
    { source: '/m', plugin: 'fail-beta', ok: true, text: 'its items were put in 3 tools', short: 'its items were put in 3 tools' },
    { source: '/m', plugin: 'fail-beta', tool: 'claude-cli', ok: false, text: 'Claude Code: Not installed.', short: 'Claude Code: Not installed.' },
  ];
  assert.deepEqual(resultParts(oneOfTwoPlaced, false, { short: true, group: true, named: both }), [{ plugin: 'fail-beta', source: '/m' }, ': its items were put in 3 tools', '.']);
  // Undo never has a failure lead, so grouped names stay even if `named` were passed.
  const undoTwo: ResultLine[] = [
    { source: '/m', plugin: 'fail-alpha', ok: true, text: 'its items are out of 3 tools again', short: 'its items are out of 3 tools again' },
    { source: '/m', plugin: 'fail-alpha', tool: 'claude-cli', ok: false, text: 'Claude Code: Failed.', short: 'Claude Code: Failed.' },
    { source: '/m', plugin: 'fail-beta', ok: true, text: 'its items are out of 3 tools again', short: 'its items are out of 3 tools again' },
    { source: '/m', plugin: 'fail-beta', tool: 'claude-cli', ok: false, text: 'Claude Code: Failed.', short: 'Claude Code: Failed.' },
  ];
  assert.deepEqual(resultParts(undoTwo, true, { short: true, group: true, named: both }), ['Undone: ', { plugin: 'fail-alpha', source: '/m' }, ' and ', { plugin: 'fail-beta', source: '/m' }, ': their items are out of 3 tools again', '.']);
  // Full resultSentence (used without failureLead in bands and announcements) always keeps plugin names.
  assert.equal(resultSentence(partialTwo, false), 'fail-alpha: its items were put in Pi, OpenCode and Antigravity; fail-beta: its items were put in Pi, OpenCode and Antigravity.');
  // resultLines carries staleMarketplace onto failed ResultLines, and staleMarketplaceNotes deduplicates per (tool, marketplace) in tool order.
  const staleStep = (plugin: string, tool: HarnessId, staleMarketplace?: true, outcome: ActionReport['outcome'] = 'failed', source = '/m', marketName = 'team'): PluginDone =>
    ({ ...op(plugin, tool), source, marketName, report: { tool, outcome, message: 'Not installed.', runs: [], ...(staleMarketplace ? { staleMarketplace } : {}) } });
  const staleLines = resultLines([staleStep('a', 'codex-cli', true), staleStep('b', 'claude-cli', true), staleStep('c', 'claude-cli', true), staleStep('d', 'copilot-cli', true, 'installed')]);
  assert.deepEqual(staleMarketplaceNotes(staleLines), [
    'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
    'Codex uses its own copy of team, which may be older than the one Central Knot reads: update it in Codex, then try again.',
  ]);
  const twoMarketLines = resultLines([staleStep('a', 'claude-cli', true, 'failed', '/m1', 'team-a'), staleStep('b', 'claude-cli', true, 'failed', '/m2', 'team-b')]);
  assert.deepEqual(staleMarketplaceNotes(twoMarketLines), [
    'Claude Code uses its own copy of team-a, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
    'Claude Code uses its own copy of team-b, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
  ]);
});

test('A skill’s switch runs between installs and removals, its Undo turns it back, and the report names the skill', () => {
  const off = (tool: HarnessId, skill = 'pdf-reader'): PluginOp => ({ ...op('docs', tool, 'skill-off'), skill });
  assert.deepEqual(batches([op('docs', 'codex-cli', 'update'), off('codex-cli'), op('docs', 'claude-cli'), op('docs', 'copilot-cli', 'remove')]).map(step => [step.action, step.skill]), [['install', undefined], ['update', undefined], ['skill-off', 'pdf-reader'], ['remove', undefined]]);
  const done = (tool: HarnessId, outcome: 'skill-off' | 'skill-on', changed?: boolean): PluginDone => ({ ...off(tool), action: outcome, report: { tool, outcome, message: '', runs: [], changed } });
  const run = [done('codex-cli', 'skill-off', true), done('copilot-cli', 'skill-off', true), done('claude-cli', 'skill-off')];
  assert.deepEqual(reverse(run).map(back => [back.tool, back.action, back.skill]), [['copilot-cli', 'skill-on', 'pdf-reader'], ['codex-cli', 'skill-on', 'pdf-reader']], 'last first');
  assert.equal(resultLines(run)[0]!.text, 'pdf-reader turned off in Copilot CLI and Codex; pdf-reader already off in Claude Code');
  assert.equal(resultSentence(resultLines([done('codex-cli', 'skill-on', true)], true), true), 'Undone: docs: pdf-reader back on in Codex.');
});

/** A pretend engine for runPlan: each call answers with these reports, by action, and is counted. */
const engine = (answer: (action: string, tool: HarnessId) => Omit<ActionReport, 'tool' | 'runs'>) => {
  const calls: string[] = [];
  const reply = (action: string, tools: HarnessId[]) => { calls.push(`${action} ${tools.join(' ')}`); return { reports: tools.map(tool => ({ tool, runs: [], ...answer(action, tool) })) }; };
  const api: PlanApi = {
    install: async (_s, _m, _p, tools) => reply('install', tools), uninstall: async (_s, _m, _p, tool) => reply('remove', [tool]),
    setSkill: async (_s, _m, _p, _skill, tool, on) => reply(on ? 'skill-on' : 'skill-off', [tool]),
    update: async (_s, _m, _p, tools) => reply('update', tools),
  };
  return { api, calls };
};

test('Update runs at once and offers no Undo', async () => {
  const { api } = engine(() => ({ outcome: 'updated', message: '', changed: true, version: '2.0.0' }));
  const alone = await runPlan([op('pdf', 'claude-cli', 'update')], api, '/h');
  assert.deepEqual(reverse(alone.done), [], 'an update has no way back');
  assert.equal(resultLines(alone.done)[0]?.text, 'updated to 2.0.0 in Claude Code, which can’t be undone');
});

test('A click on a view out of date: what the tool already has, or no longer has, is said as the tool said it, and nothing is offered to undo', async () => {
  // The background updated it a moment ago, and it was uninstalled from Codex by hand: the page still showed both.
  const { api } = engine(action => (action === 'update' ? { outcome: 'updated', message: 'Already up to date in Claude Code.', version: '2.0.0' }
    : { outcome: 'failed', message: 'It isn’t installed in Codex now.' }));
  const { done } = await runPlan([op('docs', 'claude-cli', 'update'), { ...op('docs', 'codex-cli', 'skill-off'), skill: 'pdf-reader' }], api, '/h');
  assert.deepEqual(resultLines(done).map(line => [line.ok, line.text]), [[true, 'already up to date in Claude Code'], [false, 'Codex, pdf-reader: It isn’t installed in Codex now.']]);
  assert.deepEqual(reverse(done), []);
});

test('An update the automatic check made first is made once: the click’s own update then finds it current and says so, with nothing to undo', async () => {
  // One tool's record, as the tool keeps it: an update moves it to the version offered, once.
  let version = '1.0.0';
  const { api, calls } = engine(() => (version === '2.0.0' ? { outcome: 'updated', message: 'Already up to date in Claude Code.', version }
    : (version = '2.0.0', { outcome: 'updated', message: 'Updated to 2.0.0.', changed: true, version })));
  // Both go through main's one queue: the background's turn first, then the click's, for the same plugin and tool.
  const background = await runPlan([op('pdf', 'claude-cli', 'update')], api, '/h');
  const click = await runPlan([op('pdf', 'claude-cli', 'update')], api, '/h');
  assert.equal(resultLines(background.done, false, { after: true })[0]?.text, 'updated to 2.0.0 in Claude Code', 'the automatic note');
  assert.deepEqual([click.done[0]?.report.changed, resultLines(click.done)[0]?.text, reverse(click.done)], [undefined, 'already up to date in Claude Code', []]);
  assert.deepEqual(calls, ['update claude-cli', 'update claude-cli']);
});


test('What a run left undone is counted by marketplace and name, a plugin that failed in one tool and a stopped run’s unreached ones too', () => {
  const line = (source: string, plugin: string, ok: boolean): ResultLine => ({ source, plugin, ok, text: '', short: '' });
  // helper from two marketplaces is two plugins; editor installed in one tool and refused in another fell short.
  assert.deepEqual(shortOf([line('one', 'helper', false), line('two', 'helper', false), line('one', 'editor', true), line('one', 'editor', false)]),
    { items: [{ source: 'one', plugin: 'helper' }, { source: 'two', plugin: 'helper' }, { source: 'one', plugin: 'editor' }], of: 3 });
  // A run stopped after `kit` went through in Claude Code: kit's Codex step and `later` are unreached, so both fell short.
  const ops = [op('kit', 'claude-cli'), op('kit', 'codex-cli'), op('later', 'claude-cli')], ran = [{ ...ops[0]!, report: { tool: 'claude-cli', outcome: 'installed', message: '', runs: [] } } as PluginDone];
  assert.deepEqual(unreachedOps(ops, ran).map(each => `${each.plugin} ${each.tool}`), ['kit codex-cli', 'later claude-cli']);
  assert.deepEqual(shortOf(resultLines(ran), unreachedOps(ops, ran)),
    { items: [{ source: 'anthropics/skills', plugin: 'kit' }, { source: 'anthropics/skills', plugin: 'later' }], of: 2 });
  assert.deepEqual(shortOf([line('one', 'done', true)]), { items: [], of: 1 });
});

test('A plugin’s Update that also changed a tool’s own settings with its items says so after them', () => {
  const said = '+skills/maps/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out.';
  const updated: PluginDone = { ...op('maps', 'pi-cli', 'update-items'), report: { tool: 'pi-cli', outcome: 'updated', message: '', runs: [], changed: true, notes: [said] } };
  assert.equal(resultLines([updated])[0]?.text, 'its items were updated in Pi; +skills/maps/SKILL.md added to Pi’s skills list (settings.json), where a pattern keeps skills out');
});

test('An Undo of a plugin’s items uses possessive grammar for one plugin, keeps “already” grammatical, and reads on after a tool’s own step', () => {
  const back = (tool: HarnessId, outcome: ActionReport['outcome'], changed: boolean): PluginDone => ({ ...op('kit', tool, 'items-back'), report: { tool, outcome, message: '', runs: [], changed } });
  assert.equal(resultSentence(resultLines([back('pi-cli', 'uninstalled', true)], true), true), 'Undone: kit’s items are out of Pi again.');
  assert.equal(resultSentence(resultLines([back('opencode-cli', 'uninstalled', false)], true), true), 'Undone: kit’s items are already out of OpenCode.');
  const removed: PluginDone = { ...op('kit', 'claude-cli', 'remove'), report: { tool: 'claude-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } };
  assert.equal(resultSentence(resultLines([removed, back('pi-cli', 'uninstalled', true)], true), true), 'Undone: kit removed from Claude Code; its items are out of Pi again.');
});

test('Item Undo results use possessive single-plugin grammar, plural grouped grammar, preserve no-ops, and format single-item lines without double prefix', () => {
  const back = (plugin: string, tool: HarnessId, outcome: ActionReport['outcome'], changed: boolean): PluginDone =>
    ({ ...op(plugin, tool, 'items-back'), report: { tool, outcome, message: '', runs: [], changed } });
  assert.equal(resultSentence(resultLines([back('kit', 'pi-cli', 'uninstalled', true)], true), true), 'Undone: kit’s items are out of Pi again.');
  assert.equal(resultSentence(resultLines([back('kit', 'pi-cli', 'installed', true)], true), true), 'Undone: kit’s items are back in Pi.');
  assert.equal(resultSentence(resultLines([back('kit', 'opencode-cli', 'uninstalled', false)], true), true), 'Undone: kit’s items are already out of OpenCode.');
  // Every item verb form carries a finite verb ("were put in", "were taken out of", "were updated in", "are already in", "are already out of", "are already up to date in").
  const itemDone = (action: PluginOp['action'], outcome: ActionReport['outcome'], changed: boolean): PluginDone =>
    ({ ...op('kit', 'pi-cli', action), report: { tool: 'pi-cli', outcome, message: '', runs: [], changed } });
  assert.deepEqual([
    resultSentence(resultLines([itemDone('install-items', 'installed', true)], false), false),
    resultSentence(resultLines([itemDone('remove-items', 'uninstalled', true)], false), false),
    resultSentence(resultLines([itemDone('update-items', 'updated', true)], false), false),
    resultSentence(resultLines([itemDone('install-items', 'installed', false)], false), false),
    resultSentence(resultLines([itemDone('remove-items', 'uninstalled', false)], false), false),
    resultSentence(resultLines([itemDone('update-items', 'updated', false)], false), false),
  ], [
    'kit: its items were put in Pi.',
    'kit: its items were taken out of Pi.',
    'kit: its items were updated in Pi.',
    'kit: its items are already in Pi.',
    'kit: its items are already out of Pi.',
    'kit: its items are already up to date in Pi.',
  ]);
  const removed: PluginDone = { ...op('kit', 'claude-cli', 'remove'), report: { tool: 'claude-cli', outcome: 'uninstalled', message: '', runs: [], changed: true } };
  assert.equal(resultSentence(resultLines([removed, back('kit', 'pi-cli', 'uninstalled', true)], true), true), 'Undone: kit removed from Claude Code; its items are out of Pi again.');
  // Multi-plugin grouped undo switches to "their items" without breaking grouping.
  const grouped = resultParts(resultLines([back('alpha', 'pi-cli', 'uninstalled', true), back('beta', 'pi-cli', 'uninstalled', true)], true), true, { group: true });
  assert.deepEqual(grouped, ['Undone: ', { plugin: 'alpha', source: 'anthropics/skills' }, ' and ', { plugin: 'beta', source: 'anthropics/skills' }, ': their items are out of Pi again', '.']);
  // Single-item Put only line renders "<item>: put in <Tool>." directly without double plugin prefix and without grouping across plugins.
  const onlyLine: ResultLine = {
    source: '/m', plugin: 'release-helper',
    only: { kind: 'skill', key: 'release-notes', name: 'release-notes', tool: 'pi-cli' },
    ok: true, text: 'release-notes: put in Pi', short: 'release-notes: put in Pi',
  };
  assert.deepEqual(resultParts([onlyLine], false, { short: true, group: true }), ['release-notes: put in Pi', '.']);
  assert.equal(resultSentence([onlyLine], false), 'release-notes: put in Pi.');
  const planSource = readFileSync(new URL('../src/pluginplan.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(planSource, /\bcapitalized\b/, 'dead capitalized helper removed with dead here option');
  assert.doesNotMatch(planSource, /here\?:\s*\{/, 'dead here option removed from resultParts');
});

test('notUndone matches by action and item step so one succeeded alone items-back never drops a failed sibling items-back or an unrun install', () => {
  const stepA: PluginOp = {
    ...op('release-helper', 'claude-cli', 'items-back'),
    alone: true, writeIn: 'claude-cli', tools: ['claude-cli'],
    items: [{ kind: 'skill', key: 'changelog-check', on: false, except: ['pi-cli'], unplaced: true, placedIn: 'claude-cli' }],
  };
  const stepB: PluginOp = {
    ...op('release-helper', 'claude-cli', 'items-back'),
    alone: true, writeIn: 'claude-cli', tools: ['claude-cli'],
    items: [{ kind: 'agent', key: 'release-reviewer', on: false, except: ['pi-cli'], unplaced: true, placedIn: 'claude-cli' }],
  };
  const reinstall: PluginOp = { ...op('release-helper', 'claude-cli', 'install'), deleted: true };
  const done: PluginDone[] = [
    { ...stepA, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Its items are as they were in Claude Code.', runs: [], changed: true } },
    { ...stepB, report: { tool: 'claude-cli', outcome: 'failed', message: 'release-reviewer: Read-only folder.', runs: [], changed: false } },
  ];
  const left = notUndone([stepA, stepB, reinstall], done);
  assert.deepEqual(left.map(entry => [entry.action, entry.items?.map(i => i.key)]), [
    ['items-back', ['release-reviewer']],
    ['install', undefined],
  ], 'failed sibling items-back and unrun install both remain for Undo the rest');
  // Once both items-back ops settle (one held because user edited it, one uninstalled), an unrun/failed install STILL remains.
  const doneAllItems: PluginDone[] = [
    { ...stepA, report: { tool: 'claude-cli', outcome: 'held', message: 'changelog-check: changed in Claude Code since it was put there.', runs: [], changed: false } },
    { ...stepB, report: { tool: 'claude-cli', outcome: 'uninstalled', message: 'Its items are as they were in Claude Code.', runs: [], changed: true } },
    { ...reinstall, report: { tool: 'claude-cli', outcome: 'failed', message: 'Network unreachable.', runs: [], changed: false } },
  ];
  assert.deepEqual(notUndone([stepA, stepB, reinstall], doneAllItems).map(entry => entry.action), ['install'], 'settled items-back never drops failed install');
  assert.deepEqual(unreachedOps([stepA, stepB, reinstall], done).map(entry => entry.action), ['install'], 'unreachedOps distinguishes install from completed items-back');
});

test('W23: Plain Uninstall Undo resultLines appends "as <version>" only when both removed and restored versions are known and differ, grouping distinct restored versions and preserving saved-options suffix', () => {
  const mk = (tool: HarnessId, wasVersion?: string, version?: string, deleted?: true | 'unknown'): PluginDone => ({
    ...op('release-helper', tool, 'install'),
    ...(wasVersion ? { wasVersion } : {}),
    ...(deleted ? { deleted } : {}),
    report: { tool, outcome: 'installed', message: 'Installed.', runs: [], changed: true, ...(version ? { version } : {}) },
  } as PluginDone);

  assert.equal(resultSentence(resultLines([mk('claude-cli', '0.4.1', '0.5.0')], true), true),
    'Undone: release-helper reinstalled in Claude Code as 0.5.0.');
  assert.equal(resultSentence(resultLines([mk('claude-cli', '0.4.1', '0.5.0', true)], true), true),
    'Undone: release-helper reinstalled in Claude Code as 0.5.0, without its saved options.');
  assert.equal(resultSentence(resultLines([mk('claude-cli', '0.4.1', '0.4.1')], true), true),
    'Undone: release-helper reinstalled in Claude Code.', 'equal versions stay plain');
  assert.equal(resultSentence(resultLines([mk('claude-cli', undefined, '0.5.0')], true), true),
    'Undone: release-helper reinstalled in Claude Code.', 'unknown removed version stays plain');
  assert.equal(resultSentence(resultLines([mk('claude-cli', '0.4.1', undefined)], true), true),
    'Undone: release-helper reinstalled in Claude Code.', 'unknown restored version stays plain');
  assert.equal(resultSentence(resultLines([mk('claude-cli', '0.4.1', '0.5.0'), mk('codex-cli', '0.4.1', '0.4.5')], true), true),
    'Undone: release-helper reinstalled in Claude Code as 0.5.0; reinstalled in Codex as 0.4.5.', 'distinct restored versions grouped separately');
});

test('W23-R1 #9: Plain Uninstall Undo already-installed retry appends "as <version>" when verified version differs', () => {
  const mkAlready = (tool: HarnessId, wasVersion?: string, version?: string, deleted?: true | 'unknown'): PluginDone => ({
    ...op('release-helper', tool, 'install'),
    ...(wasVersion ? { wasVersion } : {}),
    ...(deleted ? { deleted } : {}),
    report: { tool, outcome: 'installed', message: 'Already installed.', runs: [], changed: false, ...(version ? { version } : {}) },
  } as PluginDone);
  assert.equal(resultSentence(resultLines([mkAlready('claude-cli', '0.4.1', '0.5.0')], true), true),
    'Undone: release-helper already in Claude Code as 0.5.0.', 'already-installed retry shows changed restored version');
  assert.equal(resultSentence(resultLines([mkAlready('claude-cli', '0.4.1', '0.5.0', true)], true), true),
    'Undone: release-helper already in Claude Code as 0.5.0.', 'already-installed retry shows changed version without saved-options tail');
  assert.equal(resultSentence(resultLines([mkAlready('claude-cli', '0.4.1', '0.4.1')], true), true),
    'Undone: release-helper already in Claude Code.', 'already-installed retry stays plain when version unchanged');
  assert.equal(resultSentence(resultLines([mkAlready('claude-cli', '0.4.1', '0.5.0'), mkAlready('codex-cli', '0.4.1', '0.4.5')], true), true),
    'Undone: release-helper already in Claude Code as 0.5.0; already in Codex as 0.4.5.', 'distinct already-installed versions grouped separately');
});
