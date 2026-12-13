import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoUpdates, retryAfter, type AutoUpdateHost, type PluginUpdateBatch, type DueUpdate, type UpdatesRecord } from '../src/pluginupdates.ts';
import type { ActionReport, HarnessId, PluginUpdatesView } from '../src/types.ts';

const HOUR = 60 * 60_000;
const due = (plugin: string, tool: HarnessId, action: DueUpdate['action'] = 'update', offered = '2.0.0'): DueUpdate => ({ source: '/market', marketName: 'team', plugin, tool, action, offered });

/** A stand-in app: what is due, what each tool answers (by `plugin tool`), the clock, and everything the updates said or saved. */
function setup(options: { on?: boolean; every?: number } = {}) {
  const box = {
    home: '/home/a' as string | undefined, on: options.on ?? true, paused: false, offline: false, clock: 1_000_000, due: [] as DueUpdate[], unread: [] as string[], stopped: undefined as string | undefined, newTools: undefined as HarnessId[] | undefined, joined: [] as HarnessId[][],
    events: [] as PluginUpdateBatch[], unreadSources: [] as string[], stops: new Set<string>(), answers: new Map<string, Partial<ActionReport>>(), calls: [] as string[], logs: [] as string[], said: [] as { view: PluginUpdatesView; news?: 'updated' | 'failed' }[], saved: undefined as UpdatesRecord[] | undefined,
    /** The saved record of the home that is open. */
    record: () => box.saved?.find(saved => saved.home === box.home),
  };
  const report = (plugin: string, tool: HarnessId): ActionReport => ({ tool, outcome: 'updated', changed: true, version: '2.0.0', message: 'Updated to 2.0.0.', runs: [], ...box.answers.get(`${plugin} ${tool}`) });
  const host: AutoUpdateHost = {
    home: () => box.home, on: () => box.on, paused: () => box.paused, now: () => box.clock, every: options.every ?? 4 * HOUR, log: line => box.logs.push(line),
    pending: async () => ({ stopped: box.stopped, ops: box.stopped ? [] : box.due, unread: box.unread, unreadSources: box.unreadSources, ...(box.offline ? { offline: true as const } : {}), ...(box.newTools ? { newTools: box.newTools } : {}) }),
    noteJoined: async tools => { box.joined.push(tools); },
    api: {
      install: async (_source, _market, plugin, tools) => { box.calls.push(`install ${plugin} ${tools.join(',')}`); return { reports: tools.map(tool => ({ ...report(plugin, tool), outcome: 'installed' as const, message: 'Installed.', ...box.answers.get(`${plugin} ${tool}`) })) }; },
      update: async (_source, _market, plugin, tools) => {
        if (box.stops.has(plugin)) return { stopped: 'Central Knot was quitting.', reports: [] };
        box.calls.push(`update ${plugin} ${tools.join(',')}`);
        return { reports: tools.map(tool => report(plugin, tool)) };
      },
      items: async (_source, _market, plugin, tools) => { box.calls.push(`items ${plugin} ${tools.join(',')}`); return { reports: tools.map(tool => report(plugin, tool)) }; },
    },
    completed: async batch => { box.events.push(batch); },
    load: async () => box.saved, save: async records => { box.saved = structuredClone(records); },
    changed: (view, news) => box.said.push({ view: structuredClone(view), news }),
  };
  return { box, updates: autoUpdates(host), host };
}

test('A check runs what Update all would choose and keeps a plain note of it: the plugin, the version and the tools', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli'), due('document-tools', 'codex-cli')];
  box.unread = ['private-market'];
  const view = await updates.check();
  assert.deepEqual(box.calls, ['update document-tools claude-cli,codex-cli']);
  assert.deepEqual(view.updated.map(line => [line.plugin, line.text, line.at]), [
    ['document-tools', 'updated to 2.0.0 in Claude Code and Codex', 1_000_000]]);
  assert.deepEqual([view.failed, view.checked, view.checking], [[], { at: 1_000_000, updated: 2, failed: 0, unread: ['private-market'] }, false]);
  assert.equal(box.said.some(said => said.news), true, 'the page and the menu bar hear there is news');
  assert.equal(box.said[0]!.view.checking, true, 'and first that a check is under way');
  assert.match(box.logs.join('\n'), /plugin updates: checked \(couldn’t read private-market\): 2 due/);
  assert.deepEqual(box.record()?.updated.length, 1, 'the note is saved, so it is still there after a restart');
});

test('The schedule checks when the last check is long enough ago, and not at all while the switch is off', async () => {
  const { box, updates } = setup();
  await updates.tick();
  assert.equal(box.record()?.checked?.at, 1_000_000, 'never checked: it checks');
  assert.equal(box.said.some(said => said.news), false, 'nothing due is no news');
  box.clock += 4 * HOUR - 1;
  box.due = [due('document-tools', 'claude-cli')];
  await updates.tick();
  assert.deepEqual(box.calls, [], 'not yet');
  box.clock += 1;
  box.on = false;
  await updates.tick();
  assert.deepEqual(box.calls, [], 'due, but turned off');
  box.on = true;
  await updates.tick();
  assert.deepEqual(box.calls, ['update document-tools claude-cli']);
  // A restart reads the saved record: the next check waits its time again.
  const restarted = setup();
  restarted.box.saved = box.saved;
  restarted.box.clock = box.clock + HOUR;
  restarted.box.due = [due('issue-tracker', 'claude-cli')];
  await restarted.updates.tick();
  assert.deepEqual(restarted.box.calls, []);
  assert.equal((await restarted.updates.view()).updated.length, 1, 'and the note is shown again');
});

test('A failed update is said with the tool’s own words and tried again later: next check, then less often, and at once when asked', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli'), due('document-tools', 'codex-cli')];
  box.answers.set('document-tools codex-cli', { outcome: 'failed', changed: undefined, message: 'Could not refresh Codex’s copy of the marketplace, so nothing was updated.' });
  let view = await updates.check();
  assert.deepEqual(view.failed.map(line => [line.plugin, line.text, line.again]), [['document-tools', 'Could not refresh Codex’s copy of the marketplace, so nothing was updated.', true]], 'the tool’s words name it already');
  assert.deepEqual(view.updated.map(line => line.text), ['updated to 2.0.0 in Claude Code']);
  assert.deepEqual([view.checked?.updated, view.checked?.failed], [1, 1]);
  // Claude Code is up to date now; Codex is still due.
  box.due = [due('document-tools', 'codex-cli')];
  box.calls.length = 0;
  box.clock += 4 * HOUR;
  await updates.tick();
  assert.deepEqual(box.calls, ['update document-tools codex-cli'], 'tried again at the next check');
  box.calls.length = 0;
  box.clock += 4 * HOUR;
  await updates.tick();
  assert.deepEqual(box.calls, [], 'after two failures it waits two checks');
  assert.match(box.logs.at(-1)!, /1 due, 1 waiting/);
  box.clock += 4 * HOUR;
  await updates.tick();
  assert.deepEqual(box.calls, ['update document-tools codex-cli']);
  assert.deepEqual([1, 2, 3, 4, 9].map(tries => retryAfter(tries, 4 * HOUR) / HOUR), [4, 8, 16, 24, 24], 'never less often than once a day');
  // Forced retry tries it whatever it is waiting for; once it works, the failure goes.
  box.calls.length = 0;
  box.answers.clear();
  view = await updates.check(true);
  assert.deepEqual([box.calls, view.failed, view.checked?.failed], [['update document-tools codex-cli'], [], 0]);
});

test('A failure whose update is no longer due is settled, and a new version offered is tried without waiting', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'codex-cli'), due('issue-tracker', 'codex-cli')];
  for (const plugin of ['document-tools', 'issue-tracker']) box.answers.set(`${plugin} codex-cli`, { outcome: 'failed', changed: undefined, message: 'Still 1.0.0 in Codex; the marketplace has 2.0.0.' });
  for (let round = 0; round < 2; round++) { await updates.check(true); }
  // The person uninstalled document-tools; the marketplace moved issue-tracker on to 3.0.0.
  box.due = [due('issue-tracker', 'codex-cli', 'update', '3.0.0')];
  box.calls.length = 0;
  box.clock += 4 * HOUR;
  const view = await updates.check();
  assert.deepEqual(box.calls, ['update issue-tracker codex-cli'], 'two failures would wait two checks, but this is another update');
  assert.deepEqual(view.failed.map(line => line.plugin), ['issue-tracker']);
  assert.equal(box.record()?.failures.find(failure => failure.plugin === 'issue-tracker')?.tries, 1);
});

test('Closing the note empties it; a failure that stays the same stays closed, and one that fails differently is said again', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli'), due('issue-tracker', 'codex-cli')];
  box.answers.set('issue-tracker codex-cli', { outcome: 'failed', changed: undefined, message: 'Codex said no.' });
  await updates.check();
  let view = await updates.close('updated');
  assert.deepEqual([view.updated, view.failed.length], [[], 1], 'each half of the note closes on its own');
  view = await updates.close('failed');
  assert.deepEqual([view.updated, view.failed], [[], []]);
  box.due = [due('issue-tracker', 'codex-cli')];
  box.said.length = 0;
  view = await updates.check(true);
  assert.deepEqual([view.failed, box.said.some(said => said.news), view.checked?.failed, box.record()?.failures.length], [[], false, 0, 1], 'still failing the same way: not said again, and Settings counts only what the note shows');
  box.answers.set('issue-tracker codex-cli', { outcome: 'failed', changed: undefined, message: 'Codex’s command-line tool wasn’t found.' });
  view = await updates.check(true);
  assert.deepEqual([view.failed.map(line => line.text), box.said.at(-1)?.news ?? box.said.find(said => said.news)?.news], [['Codex’s command-line tool wasn’t found.'], 'failed'], 'a failure alone is news of its own kind, never "updated"');
});

test('A home where nothing may be changed is checked and left alone, saying why; the note is about one home', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli')];
  await updates.check();
  box.home = '/home/b';
  assert.deepEqual((await updates.view()).updated, [], 'another home shows none of the first home’s note');
  box.due = [];
  await updates.check();
  box.home = '/home/a';
  assert.deepEqual([(await updates.view()).updated.length, box.saved?.map(saved => saved.home).sort()], [1, ['/home/a', '/home/b']], 'and the first home’s note is still there when it is opened again: each home keeps its own');
  box.home = '/home/b';
  box.due = [due('document-tools', 'claude-cli')];
  box.stopped = 'Preview only: nothing can be changed in this home.';
  box.calls.length = 0;
  const view = await updates.check();
  assert.deepEqual([box.calls, view.checked?.stopped, view.checked?.partway, view.updated], [[], 'Preview only: nothing can be changed in this home.', undefined, []]);
  box.clock += 4 * HOUR - 1;
  box.logs.length = 0;
  await updates.tick();
  assert.deepEqual(box.logs, [], 'and looked at again at the usual time, not sooner');
  box.home = undefined;
  assert.equal((await updates.check()).checked, undefined, 'no home open: nothing to check');
});

test('A note on an update (a server it couldn’t turn off again) is in the note as a line to read; a second check asked for meanwhile waits for the first', async () => {
  const { box, updates } = setup();
  box.due = [due('issue-tracker', 'claude-cli')];
  const first = updates.check(true), second = updates.check(true);
  assert.equal(first, second);
  await first;
  assert.deepEqual(box.calls, ['update issue-tracker claude-cli']);
  // The update's answer when it turned on a server that was off there and couldn't turn it off again (plugins.ts).
  const again = setup();
  again.box.due = [due('issue-tracker', 'claude-cli')];
  again.box.answers.set('issue-tracker claude-cli', { notes: ['Its MCP server issues was off in Claude Code, and the update turned it on.'] });
  const view = await again.updates.check();
  assert.deepEqual(view.updated.map(line => [line.text, line.warn]), [['updated to 2.0.0 in Claude Code', undefined], ['Claude Code: Its MCP server issues was off in Claude Code, and the update turned it on.', true]]);
  assert.deepEqual(view.failed, []);
});

test('With Automatic sync off nothing is updated by itself, though a check the person asks for still runs; back on, a check that came due runs', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli')];
  box.paused = true;
  await updates.tick();
  assert.deepEqual([box.calls, (await updates.view()).paused, (await updates.view()).checked], [[], true, undefined]);
  await updates.check(true);
  assert.deepEqual(box.calls, ['update document-tools claude-cli'], 'Forced retry is an explicit apply request');
  box.calls.length = 0;
  box.due = [due('issue-tracker', 'claude-cli')];
  box.clock += 4 * HOUR;
  await updates.tick();
  assert.deepEqual(box.calls, []);
  box.paused = false;
  await updates.tick();
  assert.deepEqual(box.calls, ['update issue-tracker claude-cli']);
});

test('A check that reached no Git marketplace is tried again in half an hour, not at the next check’s time', async () => {
  const { box, updates } = setup();
  box.offline = true;
  box.unread = ['team-tools'];
  await updates.tick();
  assert.deepEqual((await updates.view()).checked, { at: 1_000_000, updated: 0, failed: 0, unread: ['team-tools'], offline: true });
  box.offline = false;
  box.unread = [];
  box.due = [due('document-tools', 'claude-cli')];
  box.clock += 29 * 60_000;
  await updates.tick();
  assert.deepEqual(box.calls, []);
  box.clock += 60_000;
  await updates.tick();
  assert.deepEqual(box.calls, ['update document-tools claude-cli']);
});

test('The note says once that plugins update by themselves now: until a note is first closed in that home', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli')];
  assert.equal((await updates.check()).first, true);
  assert.equal((await updates.close('updated')).first, false);
  box.due = [due('issue-tracker', 'claude-cli')];
  assert.equal((await updates.check(true)).first, false);
  assert.equal(box.record()?.told, true, 'kept across restarts');
});

test('A failure retrying can’t fix waits for the person: it is said once without a promise, and neither the schedule nor Forced retry runs it again', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli')];
  box.answers.set('document-tools claude-cli', { outcome: 'failed', changed: undefined, kept: true, message: 'Claude Code’s own update kept the copy it had, which still differs from the marketplace’s. Update it on its page to reinstall it.' });
  let view = await updates.check();
  assert.deepEqual(view.failed.map(line => [line.text, line.again]), [['Claude Code’s own update kept the copy it had, which still differs from the marketplace’s. Update it on its page to reinstall it.', undefined]]);
  box.calls.length = 0;
  box.clock += 48 * HOUR;
  await updates.tick();
  await updates.check(true);
  assert.deepEqual(box.calls, [], 'not tried again while the marketplace offers the same');
  // The person updates it on its page: its failure is settled at once, not at the next check.
  await updates.settled('/market', 'document-tools', ['claude-cli']);
  view = await updates.view();
  assert.deepEqual([view.failed, view.checked?.failed], [[], 0]);
});

test('A marketplace that couldn’t be read settles nothing: its failures stay as they are, closed ones closed, until it is read again', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'codex-cli')];
  box.answers.set('document-tools codex-cli', { outcome: 'failed', changed: undefined, message: 'Codex said no.' });
  await updates.check();
  await updates.close('failed');
  // Offline: nothing is due because nothing could be read.
  box.due = []; box.unreadSources = ['/market']; box.unread = ['team']; box.offline = true;
  box.clock += 4 * HOUR;
  await updates.check();
  assert.deepEqual([box.record()?.failures.map(failure => [failure.plugin, failure.tries, failure.closed]), (await updates.view()).checked?.failed], [[['document-tools', 1, true]], 0], 'kept, and still closed: the count is of what the note shows');
  // Back online and still failing the same way: not news again.
  box.due = [due('document-tools', 'codex-cli')]; box.unreadSources = []; box.unread = []; box.offline = false;
  box.said.length = 0;
  await updates.check(true);
  assert.deepEqual([box.said.some(said => said.news), (await updates.view()).failed], [false, []]);
});

test('Forced retry during a check the schedule started is made after it, so the updates waiting for a later try are tried too; a check that stopped partway is made again soon', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'codex-cli')];
  box.answers.set('document-tools codex-cli', { outcome: 'failed', changed: undefined, message: 'Codex said no.' });
  await updates.check(true);
  await updates.check(true);
  box.calls.length = 0;
  box.clock += 4 * HOUR;
  const scheduled = updates.check(), asked = updates.check(true);
  await Promise.all([scheduled, asked]);
  assert.deepEqual(box.calls, ['update document-tools codex-cli'], 'the scheduled check left it waiting (two failures); the one asked for ran it');
  // The app was quitting when the second update's turn came: the check says how far it got, and is made again in half an hour.
  const stopping = setup();
  stopping.box.due = [due('document-tools', 'claude-cli'), due('issue-tracker', 'claude-cli')];
  stopping.box.stops.add('issue-tracker');
  const view = await stopping.updates.check();
  assert.deepEqual([view.checked?.updated, view.checked?.stopped, view.checked?.partway, view.updated.map(line => line.plugin)], [1, 'Central Knot was quitting.', true, ['document-tools']]);
  stopping.box.stops.clear();
  stopping.box.due = [due('issue-tracker', 'claude-cli')];
  stopping.box.calls.length = 0;
  stopping.box.clock += 30 * 60_000;
  await stopping.updates.tick();
  assert.deepEqual(stopping.box.calls, ['update issue-tracker claude-cli']);
});

test('News is told only of the home that is open: a home switched during a check’s updates keeps its record, and the new home hears nothing', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'claude-cli')];
  // The person switches homes while Claude Code's update runs.
  box.answers.set('document-tools claude-cli', {});
  const answers = box.answers.get.bind(box.answers);
  box.answers.get = key => { box.home = '/home/b'; return answers(key); };
  await updates.check();
  assert.deepEqual(box.said.filter(said => said.news), [], 'nothing is said about home b');
  assert.deepEqual(box.saved?.find(saved => saved.home === '/home/a')?.updated.map(line => line.plugin), ['document-tools'], 'and home a has its note when it is opened again');
});

test('A failure whose marketplace was taken off the list is settled at the next check', async () => {
  const { box, updates } = setup();
  box.due = [due('document-tools', 'codex-cli')];
  box.answers.set('document-tools codex-cli', { outcome: 'failed', changed: undefined, message: 'Codex said no.' });
  await updates.check();
  // The marketplace is gone from every list: neither read nor unreadable, and nothing of it is due.
  box.due = [];
  const view = await updates.check(true);
  assert.deepEqual([view.failed, view.checked?.failed], [[], 0]);
});

/** An install a plugin's table owes a tool new here (pluginrecord.ts `background`). */
const owed = (plugin: string, tool: HarnessId): DueUpdate => ({ source: '/market', marketName: 'team', plugin, tool, action: 'install', newHere: true });

test('A tool new here gets each install it is owed at the check, said with why, and is new for that one check: an install that failed is said as not tried again by itself', async () => {
  const { box, updates } = setup();
  box.newTools = ['codex-cli', 'pi-cli'];
  box.due = [owed('issue-tracker', 'codex-cli'), owed('spark', 'codex-cli')];
  box.answers.set('spark codex-cli', { outcome: 'failed', changed: false, message: 'Codex is not signed in.' });
  const view = await updates.check();
  assert.deepEqual(box.calls, ['install issue-tracker codex-cli', 'install spark codex-cli']);
  assert.deepEqual(view.updated.map(line => [line.plugin, line.text]), [['issue-tracker', 'installed in Codex (new here; the plugin is on)']]);
  assert.deepEqual(box.joined, [['codex-cli', 'pi-cli']], 'both join, whatever each install came to');
  assert.deepEqual(view.failed.map(failure => [failure.plugin, failure.text, failure.again]), [['spark', 'Codex is not signed in. It isn’t tried again by itself: ticking that tool on the plugin’s page puts it in.', undefined]]);
});

test('The installs a tool new here is owed run only while plugins change by themselves: with the switch or Automatic sync off, nothing installs and the tool waits off the list', async () => {
  const { box, updates } = setup();
  box.newTools = ['codex-cli'];
  box.due = [owed('issue-tracker', 'codex-cli'), due('document-tools', 'claude-cli')];
  box.paused = true;
  await updates.check(true);
  assert.deepEqual([box.calls, box.joined], [['update document-tools claude-cli'], []], 'A forced retry still updates; the install waits');
  box.paused = false;
  box.on = false;
  box.calls.length = 0;
  await updates.check(true);
  assert.deepEqual([box.calls, box.joined], [['update document-tools claude-cli'], []]);
  box.on = true;
  box.calls.length = 0;
  box.due = [owed('issue-tracker', 'codex-cli')];
  await updates.check();
  assert.deepEqual([box.calls, box.joined], [['install issue-tracker codex-cli'], [['codex-cli']]]);
});

test('A managed tool turning up asks for a check now while plugins change by themselves, and not otherwise', async () => {
  const { box, updates } = setup();
  box.newTools = ['codex-cli'];
  box.due = [owed('issue-tracker', 'codex-cli')];
  box.paused = true;
  await updates.toolJoined();
  assert.deepEqual([box.calls, box.said.length], [[], 0], 'no check at all');
  box.paused = false;
  await updates.toolJoined();
  assert.deepEqual(box.calls, ['install issue-tracker codex-cli']);
});

test('The installs the version before waited to make for a tool new here are read from its saved record, for the plugins record’s first read', async () => {
  const { box, updates } = setup();
  const waiting = [{ source: '/market', marketName: 'team', plugin: 'spark', tool: 'codex-cli', action: 'install', tries: 1, at: 5 }];
  box.saved = [{ home: '/home/a', updated: [], failures: [], waiting: [...waiting, { nonsense: true }] }, { home: '/home/b', updated: [], failures: [], waiting }] as unknown as UpdatesRecord[];
  assert.deepEqual(await updates.waitedBefore(), waiting);
  const left = (home: string) => Object.keys(box.saved?.find(saved => saved.home === home) ?? {}).filter(key => ['waiting', 'seenTools', 'joins'].includes(key));
  // A check this home can't run (preview only, say) keeps them for the check that can.
  box.stopped = 'Preview only.';
  await updates.check(true);
  assert.deepEqual([left('/home/a'), await updates.waitedBefore()], [['waiting'], [...waiting, { nonsense: true }].filter(wait => 'tool' in wait)]);
  // Nor does a check whose updates stopped partway (Central Knot quitting).
  box.stopped = undefined;
  box.due = [due('document-tools', 'claude-cli')];
  box.stops.add('document-tools');
  await updates.check(true);
  assert.deepEqual(left('/home/a'), ['waiting']);
  // Read once: after a check of this home that ran through, they are not written again; another home's record keeps its own.
  box.stops.clear();
  box.due = [];
  await updates.check(true);
  assert.deepEqual([left('/home/a'), await updates.waitedBefore(), left('/home/b')], [[], [], ['waiting']]);
});

test('Background install failures emit marketplace-update advice once per tool and marketplace in failedAdvice, never per line', async () => {
  const { box, updates } = setup();
  box.due = [due('fail-alpha', 'claude-cli', 'install'), due('fail-gamma', 'claude-cli', 'install'), due('fail-beta', 'codex-cli', 'install')];
  box.answers.set('fail-alpha claude-cli', { outcome: 'failed', changed: undefined, staleMarketplace: true, message: 'Not installed. Plugin "fail-alpha" not found in marketplace "team".' });
  box.answers.set('fail-gamma claude-cli', { outcome: 'failed', changed: undefined, staleMarketplace: true, message: 'Not installed. Plugin "fail-gamma" not found in marketplace "team".' });
  box.answers.set('fail-beta codex-cli', { outcome: 'failed', changed: undefined, message: 'Not installed. TLS handshake timed out.' });
  const view = await updates.check(true);
  const byPlugin = new Map(view.failed.map(line => [line.plugin, line.text]));
  assert.equal(byPlugin.get('fail-alpha'), 'Claude Code: Not installed. Plugin "fail-alpha" not found in marketplace "team".');
  assert.equal(byPlugin.get('fail-gamma'), 'Claude Code: Not installed. Plugin "fail-gamma" not found in marketplace "team".');
  assert.equal(byPlugin.get('fail-beta'), 'Codex: Not installed. TLS handshake timed out.');
  assert.deepEqual(view.failedAdvice, [
    'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
  ]);
  // Two different stale marketplaces in Claude Code emit one note each, naming the marketplace.
  box.due = [
    due('fail-alpha', 'claude-cli', 'install'),
    { source: '/markets/other', marketName: 'other', plugin: 'fail-delta', tool: 'claude-cli', action: 'install', newHere: true },
  ];
  box.answers.set('fail-delta claude-cli', { outcome: 'failed', changed: undefined, staleMarketplace: true, message: 'Not installed.' });
  const twoMarkets = await updates.check(true);
  assert.deepEqual(twoMarkets.failedAdvice, [
    'Claude Code uses its own copy of team, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
    'Claude Code uses its own copy of other, which may be older than the one Central Knot reads: update it in Claude Code, then try again.',
  ]);
});

test('Check for updates compares only, even with auto off, paused, a linked change and a new tool waiting', async () => {
  for (const [on, paused] of [[true, true], [false, false], [true, false]] as const) {
    const { box, updates } = setup({ on });
    box.paused = paused;
    box.due = [due('pdf', 'claude-cli'), due('pdf', 'pi-cli', 'update-items'), { ...due('pdf', 'codex-cli', 'install'), newHere: true }];
    box.newTools = ['codex-cli'];
    box.unread = ['team-offline'];
    const view = await updates.compare();
    assert.deepEqual([box.calls, box.joined, box.saved, view.updated, view.failed], [[], [], undefined, [], []]);
    assert.deepEqual(view.checked, { at: box.clock, updated: 0, failed: 0, unread: box.unread, available: 1, waiting: 1, trigger: 'compare' });
    assert.equal((await updates.view()).checked?.trigger, 'compare');
    box.on = true;
    box.paused = false;
    await updates.tick();
    assert.equal(box.calls.length, 3, 'a comparison never postpones a scheduled update');
    assert.deepEqual(box.joined, [['codex-cli']]);
    assert.deepEqual(box.events.map(batch => [batch.trigger, batch.done.length]), [['compare', 0], ['automatic', 3]]);
    box.due = [];
    await updates.check();
    assert.equal(box.events.length, 2, 'an empty automatic poll is not a new event');
  }
});

test('A delayed step made ineligible by a new exclusion is never logged as a retryable failure', async () => {
  const { box, updates } = setup();
  box.due = [due('pdf', 'claude-cli'), due('notes', 'codex-cli')];
  box.answers.set('pdf claude-cli', { outcome: 'held', skipped: true, changed: false });
  const view = await updates.check();
  assert.deepEqual(view.failed, []);
  assert.deepEqual(view.updated.map(line => line.plugin), ['notes']);
  await updates.compare();
  await updates.settled('/market', 'notes', ['codex-cli']);
  assert.equal((await updates.view()).checked?.changedSince, true);
});

test('Combined automatic update keeps completed skill reports if a later kind stops', async () => {
  const { box, host } = setup();
  box.due = [due('pdf', 'pi-cli', 'update-items')];
  host.api.items = async () => ({ stopped: 'Could not read agents.', reports: [{
    tool: 'pi-cli', outcome: 'updated', changed: true, message: 'Skill changed.', runs: [],
    linked: [{ kind: 'skill', name: 'pdf', history: 'restore-pdf', destinations: [] }],
  }] });
  await autoUpdates(host).check(true);
  const [event] = box.events;
  assert.equal(event?.stopped, 'Could not read agents.');
  assert.equal(event?.done[0]?.report.linked?.[0]?.history, 'restore-pdf');
});
