// Settings row words and transitions (settingspage.ts, pluginupdateview.ts):
// download-estimate hint and unread-count tails, plugin-update card truth, and Synchronize everything copy, its added lines' Undo and the taken-out fold.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentsView, applyAgents } from '../src/agents.ts';
import { undoAdded as runUndoAdded } from '../src/everything.ts';
import { readHistory } from '../src/history.ts';
import { dayAndTime } from '../src/model.ts';
import { resetPageData } from '../src/pagedata.ts';
import type { ShareContext } from '../src/share.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import type { AppPreferences, HarnessId, HistoryDays, HistoryEvent, HistoryWindowSaved, HomeView, LogTail, PluginTextView, PluginUpdatesView } from '../src/types.ts';
import { analyzeLog } from '../src/logview.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

// preload.ts registers both the Library and Settings subscribers, in either module initialization order.
const textListeners = new Set<(view: PluginTextView) => void>();
const onPluginText = (view: PluginTextView) => textListeners.forEach(listener => listener(view));
let rendered: FakeNode | undefined;
let redraws = 0;
let historyReads = 0;
let saveHistoryImpl: (days: HistoryDays) => Promise<HistoryWindowSaved> = async days => ({ settings: { ...settings, historyDays: days }, pruned: 'done' });
let setPluginTextImpl: (on: boolean) => Promise<AppPreferences> = async on => { settings = { ...settings, pluginText: on }; return { ...settings }; };
let retryPluginTextImpl: () => Promise<void> = async () => {};
let retryPluginTextCalls = 0;
let checkPluginUpdatesImpl: () => Promise<PluginUpdatesView> = async () => pluginUpdates.view!;
let historyEvents: HistoryEvent[] = [];
/** History's read fails while this is true (main answers nothing). */
let historyFails = false;
/** The home main opens next (Settings' home change), and each Undo of added lines main was asked for. */
let nextHome: HomeView | undefined;
let undoAddedImpl: ((...call: unknown[]) => Promise<unknown>) | undefined;
let refreshHome: HomeView | undefined;
let readLogImpl: (count: number) => Promise<LogTail> = async () => ({ lines: [], earlier: 0, analysis: analyzeLog([]) });
const undoCalls: unknown[][] = [];
const applySkillCalls: unknown[][] = [];
const fileReads: unknown[][] = [];

let settings: AppPreferences = {
  appearance: 'system',
  historyDays: 30,
  pluginUpdates: true,
  pluginText: true,
  signIn: { on: false, available: true },
  tray: true,
};

const api = {
  getSettings: async () => ({ ...settings }),
  readLog: (count: number) => readLogImpl(count),
  setHistoryDays: (days: HistoryDays) => saveHistoryImpl(days),
  setPluginText: (on: boolean) => setPluginTextImpl(on),
  history: async () => { historyReads++; return historyFails ? null : { events: historyEvents, days: settings.historyDays }; },
  selectHome: async () => nextHome,
  refresh: async () => refreshHome ?? state.home!,
  applySkills: async (...call: unknown[]) => { applySkillCalls.push(call); return { results: [] as unknown[], writes: 1, made: [] as string[], reloads: [] as unknown[] }; },
  applyAgents: async (..._call: unknown[]) => ({ results: [] as unknown[], writes: 0, made: [] as string[], reloads: [] as unknown[] }),
  skillFoundFile: async (...call: unknown[]) => { fileReads.push(['found', ...call]); return { files: ['SKILL.md'], text: `Found ${call[0]} in ${call[1]}` }; },
  skillVersionFile: async (key: string, hash: string, ...rest: unknown[]) => { fileReads.push(['stored', key, hash, ...rest]); return { files: ['SKILL.md'], text: `${key}@${hash} body.` }; },
  undoAdded: async (...call: unknown[]) => { undoCalls.push(call); return undoAddedImpl ? undoAddedImpl(...call) : { results: [] as unknown[], harnessWrites: 0, reloads: [] as unknown[], undid: [] as { id: string; by: string }[], passed: [] as { id: string; why: string }[] }; },
  checkPluginUpdates: () => checkPluginUpdatesImpl(),
  pluginText: async (): Promise<PluginTextView> => ({ read: 0, of: 0, elsewhere: 0, reading: false, on: true }),
  retryPluginText: () => { retryPluginTextCalls++; return retryPluginTextImpl(); },
  setReadDismissed: async () => {},
  onPluginTextChanged: (listener: (view: PluginTextView) => void) => { textListeners.add(listener); },
  onUpdatesChanged() {},
  onPluginUpdatesChanged() {},
  onNavigate() {},
  onSettingsChanged() {},
  onSyncChanged() {},
  onSessionCostsChanged() {},
  onSaid() {},
};

const { dispatch } = installDom(api, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });

const { loadHistory, loadHome, setRenderer, showPage, state, undoAdded } = await import('../src/app.ts');
const { coverageTitle, coverageWords } = await import('../src/matrix.ts');
const { formatRetryWhen, historyWindowControl, loadSettings, openHistoryWindow, openSettings, settingsPage } = await import('../src/settingspage.ts');
const { checkPluginsNow, checkedWords, pluginUpdates } = await import('../src/pluginupdateview.ts');

const emptyKind = () => ({ tools: ['claude-cli', 'codex-cli'], items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] });
const makeHome = (overrides: Record<string, unknown> = {}) => ({
  home: '/tmp/fake-settings-home',
  mode: 'custom',
  label: 'Test home',
  readId: 1,
  syncOn: true,
  sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
  skills: emptyKind(),
  mcp: emptyKind(),
  agents: emptyKind(),
  pluginItems: [],
  profiles: { profiles: [], plugins: [] },
  sessionCosts: { home: '/tmp/fake-settings-home', on: false, collecting: false, seq: 1 },
  ...overrides,
}) as unknown as HomeView;
state.home = makeHome();

const draw = () => { redraws++; rendered = settingsPage() as unknown as FakeNode; };
setRenderer(draw);
state.page = 'settings';
await loadSettings();

test('plugin text hint comes and goes once per transition and keeps aria-describedby live', () => {
  assert.ok(textListeners.size, 'onPluginTextChanged registered');
  onPluginText({ read: 2, of: 5, elsewhere: 0, reading: true, on: true });
  draw();
  const drawsBefore = redraws;
  assert.equal(findById(rendered, 'setting-plugin-text-hint'), undefined);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-title')), 'Read plugin items for Find');
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-label'], 'Read plugin items for Find');
  assert.equal(findById(rendered, 'setting-plugin-text-info')?.attrs['aria-label'], 'About Read plugin items for Find');
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-describedby'], 'setting-plugin-text-info-card setting-plugin-text-notice');

  // Hint appears when elsewhere grows from 0 to 2 (only the download estimate stays on the page; the refresh rule sits in the card).
  onPluginText({ read: 4, of: 5, elsewhere: 2, reading: true, on: true });
  assert.equal(redraws, drawsBefore + 1);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-hint')), 'The 2 outside their marketplace are downloaded once (under 1 MB).');
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-describedby'], 'setting-plugin-text-info-card setting-plugin-text-hint setting-plugin-text-notice');
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-info-card')),
    'Keeps plugin items’ names, descriptions and first lines, so Find can search them. After the first download, only changes are fetched (daily on a branch). Any plugin that can’t be read is tried again later.');

  // Changing count while hint stays visible updates in place with no redraw.
  onPluginText({ read: 4, of: 5, elsewhere: 1, reading: true, on: true });
  assert.equal(redraws, drawsBefore + 1);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-hint')), 'The one plugin outside its marketplace is downloaded once (under 1 MB).');

  // Hint disappears again when elsewhere drops back to 0.
  onPluginText({ read: 4, of: 5, elsewhere: 0, reading: true, on: true });
  assert.equal(redraws, drawsBefore + 2);
  assert.equal(findById(rendered, 'setting-plugin-text-hint'), undefined);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-title')), 'Read plugin items for Find');
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-label'], 'Read plugin items for Find');
  assert.equal(findById(rendered, 'setting-plugin-text-info')?.attrs['aria-label'], 'About Read plugin items for Find');
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-describedby'], 'setting-plugin-text-info-card setting-plugin-text-notice');
});

test('plugin text reading state transitions redraw once on each change and stay idle at zero counts', () => {
  onPluginText({ read: 4, of: 5, elsewhere: 0, reading: true, on: true });
  draw();
  const drawsBefore = redraws;
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-progress'), true);

  // Reading finishes: redraws once to clear progress tone and role; unread count drops the standing retry tail.
  onPluginText({ read: 4, of: 5, elsewhere: 0, reading: false, on: true });
  assert.equal(redraws, drawsBefore + 1);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 4 of 5 plugins. 1 couldn’t be read.');
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-progress'), false);
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.attrs.role, undefined);

  // In-place update once all plugins read stays at one redraw.
  onPluginText({ read: 5, of: 5, elsewhere: 0, reading: false, on: true });
  assert.equal(redraws, drawsBefore + 1);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 5 of 5 plugins.');

  // Reading resumes for a new plugin: redraws once to restore progress tone and role.
  onPluginText({ read: 5, of: 6, elsewhere: 0, reading: true, on: true });
  assert.equal(redraws, drawsBefore + 2);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Reading: 5 of 6 plugins.');
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-progress'), true);
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.attrs.role, 'status');

  // Counts clear to zero: redraws once, then a repeated zero update skips redraw.
  onPluginText({ read: 0, of: 0, elsewhere: 0, reading: false, on: true });
  assert.equal(redraws, drawsBefore + 3);
  assert.equal(findById(rendered, 'setting-plugin-text-notice'), undefined);
  assert.equal(findById(rendered, 'plugin-text-on')?.attrs['aria-describedby'], 'setting-plugin-text-info-card');

  onPluginText({ read: 0, of: 0, elsewhere: 0, reading: false, on: true });
  assert.equal(redraws, drawsBefore + 3);
});

test('Dismissing a plugin read issue leaves other failures, real counts, retries and a way back', async () => {
  const failures = ['SAP/open-ux-tools', 'sumup/sumup-skills'].map(sourceLabel => ({
    sourceLabel, source: `https://github.com/${sourceLabel}.git`, operation: 'Checking server capabilities', at: 'HEAD',
    plugins: ['sample'], marketplaces: ['market'], reason: 'Unable to read.', issueId: sourceLabel.split('/')[0]!,
  }));
  const view = { read: 332, of: 334, elsewhere: 262, reading: false, on: true, failures };
  onPluginText(structuredClone(view));
  findById(rendered, 'plugin-text-dismiss-SAP')!.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.activeElement?.id, 'setting-plugin-text-dismissed-toggle', 'focus moves even before the pushed view arrives');
  const one = { ...view, failures: [{ ...failures[0]!, dismissed: true as const }, failures[1]!] };
  onPluginText(one);
  assert.doesNotMatch(textOf(findById(rendered, 'setting-plugin-text-failures')), /SAP/);
  assert.match(textOf(findById(rendered, 'setting-plugin-text-failures')), /1 active source issue.*sumup/);
  assert.match(textOf(findById(rendered, 'setting-plugin-text-dismissed')), /SAP/);
  assert.ok(findById(rendered, 'plugin-text-restore-SAP'));
  assert.doesNotMatch(coverageTitle(one), /SAP/);
  assert.match(coverageTitle(one), /sumup/);
  const both = { ...view, failures: failures.map(f => ({ ...f, dismissed: true as const })) };
  onPluginText(both);
  assert.equal(coverageTitle(both), '');
  assert.equal(findById(rendered, 'setting-plugin-text-failures'), undefined);
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-attention'), false);
  assert.match(textOf(findById(rendered, 'setting-plugin-text-notice')), /Read 332 of 334 plugins/);
  assert.equal(findById(rendered, 'plugin-text-retry')?.disabled, false);
  const retry = { ...both, reading: true };
  onPluginText(retry);
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-progress'), false);
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 332 of 334 plugins.');
  assert.equal(coverageWords(retry), '332 of 334 plugins read');
  assert.equal(findById(rendered, 'plugin-text-retry')?.disabled, true);
  const more = { ...retry, of: 335, readingOther: true as const };
  onPluginText(more);
  assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-progress'), true);
  assert.match(coverageWords(more)!, /still reading/);
  onPluginText({ ...view, read: 334, failures: [{ ...failures[0]!, dismissed: true, kept: true }] });
  assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 334 of 334 plugins. Earlier text kept for 1 source.');
  onPluginText({ ...view, read: 334, failures: [] });
  assert.equal(findById(rendered, 'setting-plugin-text-dismissed'), undefined);
});

test('plugin text failure fold shows operation, source, exact truncation/ambiguity, actual retry time and Try again control', async () => {
  const savedRetry = retryPluginTextImpl;
  const savedSettings = { ...settings };
  try {
    // Deterministic midnight-safe coverage of formatRetryWhen: shortly, same day, and next day.
    const baseMorning = new Date(2025, 0, 15, 10, 0, 0).getTime();
    assert.equal(formatRetryWhen(baseMorning + 500, baseMorning), 'shortly');
    assert.match(formatRetryWhen(baseMorning + 10 * 60_000, baseMorning), /^at /);
    const lateNight = new Date(2025, 0, 15, 23, 55, 0).getTime();
    assert.match(formatRetryWhen(lateNight + 10 * 60_000, lateNight), /Jan 16/);

    retryPluginTextCalls = 0;
    const retryAt = Date.now() + 10 * 60_000;
    const expectedWhen = formatRetryWhen(retryAt);
    const failures = [
      {
        operation: 'Checking server capabilities',
        sourceLabel: 'SAP/open-ux-tools',
        source: 'https://github.com/SAP/open-ux-tools.git',
        at: 'HEAD',
        plugins: ['open-ux-tools'],
        marketplaces: ['sap-tools'],
        reason: 'Git capability-check packet trace (stderr) exceeded the 4 MB output limit and was cut.',
        truncated: { what: 'Git capability-check packet trace (stderr)', limitBytes: 4 * 1024 * 1024 },
        retryAt,
      },
      {
        operation: 'Checking server capabilities',
        sourceLabel: 'sumup/sumup-skills',
        source: 'https://github.com/sumup/sumup-skills.git',
        at: 'HEAD',
        plugins: ['sumup-skills'],
        marketplaces: ['community'],
        reason: 'No access, or no repository there: the server doesn’t say which. Check the address and that your account can read it.',
        retryAt,
      },
    ];
    onPluginText({ read: 332, of: 334, elsewhere: 262, reading: false, on: true, failures });
    draw();
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 332 of 334 plugins. 2 couldn’t be read.');
    assert.equal(findById(rendered, 'setting-plugin-text-notice')?.classList.contains('setting-attention'), true);
    const retryBtn = findById(rendered, 'plugin-text-retry')!;
    assert.ok(retryBtn, 'Try again control shown on-page when failures exist');
    assert.equal(retryBtn.disabled, false);
    const details = findById(rendered, 'setting-plugin-text-failures')!;
    const toggle = findById(rendered, 'setting-plugin-text-failures-toggle')!;
    assert.ok(details && toggle, 'secondary failure details live behind a closed fold');
    assert.equal('open' in details.attrs, false);
    assert.equal(textOf(toggle), `2 sources couldn’t be read · next retry ${expectedWhen}`);

    // Open fold: verify source, operation, exact truncation (no repo-size inference), ambiguity, and retry time.
    (details as unknown as { ontoggle?: (event: { currentTarget: { open: boolean } }) => void }).ontoggle?.({ currentTarget: { open: true } });
    draw();
    assert.equal('open' in findById(rendered, 'setting-plugin-text-failures')!.attrs, true);
    const bodyText = textOf(findById(rendered, 'setting-plugin-text-failures')!);
    assert.match(bodyText, /SAP\/open-ux-tools/);
    assert.match(bodyText, /Checking server capabilities: Git capability-check packet trace \(stderr\) exceeded the 4 MB output limit and was cut\./);
    assert.doesNotMatch(bodyText, /repository.*(size|large|big)/i);
    assert.match(bodyText, /sumup\/sumup-skills/);
    assert.match(bodyText, /No access, or no repository there: the server doesn’t say which\./);
    assert.ok(bodyText.includes(`Next automatic retry ${expectedWhen}.`), `expected retry time "${expectedWhen}" in: ${bodyText}`);

    // Rapid double-click on Try again triggers IPC once, disables button and shows Retrying… immediately until main pushes.
    let finishRetry!: () => void;
    retryPluginTextImpl = () => new Promise<void>(resolve => { finishRetry = resolve; });
    retryBtn.click();
    findById(rendered, 'plugin-text-retry')!.click();
    assert.equal(retryPluginTextCalls, 1, 'rapid double-click sends only one retry IPC');
    assert.equal(findById(rendered, 'plugin-text-retry')?.disabled, true);
    assert.match(textOf(findById(rendered, 'setting-plugin-text-failures')!), /Retrying…/);
    finishRetry();
    await new Promise(done => setTimeout(done, 0));
    // Still guarded until onPluginTextChanged arrives from main.
    findById(rendered, 'plugin-text-retry')!.click();
    assert.equal(retryPluginTextCalls, 1);
    onPluginText({ read: 332, of: 334, elsewhere: 262, reading: true, on: true, failures: failures.map(({ retryAt: _r, ...rest }) => rest) });
    assert.equal(findById(rendered, 'plugin-text-retry')?.disabled, true);
    assert.match(textOf(findById(rendered, 'setting-plugin-text-failures')!), /Retrying…/);

    // Failed IPC re-enables Try again so user isn't stuck.
    retryPluginTextImpl = async () => { throw new Error('ipc busy'); };
    onPluginText({ read: 332, of: 334, elsewhere: 262, reading: false, on: true, failures });
    draw();
    findById(rendered, 'plugin-text-retry')!.click();
    await new Promise(done => setTimeout(done, 0));
    assert.equal(findById(rendered, 'plugin-text-retry')?.disabled, false);
    retryPluginTextImpl = async () => {};

    // Two failure entries in the same repository still count as 1 source, not 2.
    onPluginText({
      read: 3, of: 5, elsewhere: 2, reading: false, on: true,
      failures: [
        { ...failures[0]!, operation: 'Listing plugin files', plugins: ['p-missing'], reason: 'Its folder is not in the repository at that commit.', truncated: undefined },
        { ...failures[0]!, operation: 'Reading plugin files', plugins: ['p-big'], reason: 'Git plugin-file content output (stdout) exceeded the 32 MB output limit and was cut.' },
      ],
    });
    draw();
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-failures-toggle')), `1 source couldn’t be read · next retry ${expectedWhen}`);

    // Mixed multi-plugin unread (2 unread plugins in 1 repo) + kept refresh failure (1 kept source) uses explicit `kept` flags, never a heuristic.
    onPluginText({
      read: 1, of: 3, elsewhere: 3, reading: false, on: true,
      failures: [
        { ...failures[0]!, plugins: ['gone-a', 'gone-b'] },
        { ...failures[1]!, kept: true },
      ],
    });
    draw();
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 1 of 3 plugins. 2 couldn’t be read; 1 source couldn’t be refreshed (earlier text kept).');
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-failures-toggle')), `2 sources couldn’t be read or refreshed · next retry ${expectedWhen}`);
    assert.ok(textOf(findById(rendered, 'setting-plugin-text-failures')!).includes(`Earlier text kept. Next automatic retry ${expectedWhen}.`));

    // Without tray (closing window quits), retry line says so truthfully.
    settings = { ...settings, tray: false };
    await loadSettings();
    onPluginText({ read: 332, of: 334, elsewhere: 262, reading: false, on: true, failures });
    draw();
    assert.match(textOf(findById(rendered, 'setting-plugin-text-failures')!), /while Central Knot stays open\./);

    // When off, no Try again button and no fake retry timestamp.
    settings = { ...settings, pluginText: false };
    await loadSettings();
    onPluginText({ read: 332, of: 334, elsewhere: 262, reading: false, on: false, failures: failures.map(({ retryAt: _r, ...rest }) => rest) });
    draw();
    assert.equal(findById(rendered, 'plugin-text-retry'), undefined);
    assert.match(textOf(findById(rendered, 'setting-plugin-text-failures')!), /Automatic retries are off while Read plugin items for Find is off\./);

    // Already-read unpinned refresh failure says earlier text is kept and fold says "couldn’t be refreshed".
    settings = { ...settings, pluginText: true, tray: true };
    await loadSettings();
    onPluginText({ read: 5, of: 5, elsewhere: 1, reading: false, on: true, failures: [{ ...failures[1]!, kept: true }] });
    draw();
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 5 of 5 plugins. 1 source couldn’t be refreshed (earlier text kept).');
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-failures-toggle')), `1 source couldn’t be refreshed · next retry ${expectedWhen}`);
    assert.ok(textOf(findById(rendered, 'setting-plugin-text-failures')!).includes(`Earlier text kept. Next automatic retry ${expectedWhen}.`));

    // Fresh visit to Settings (openSettings) closes the failure fold again.
    openSettings();
    await new Promise(done => setTimeout(done, 0));
    draw();
    assert.equal('open' in findById(rendered, 'setting-plugin-text-failures')!.attrs, false);

    // matrix.ts coverageTitle summarizes up to 3 failing sources and links the rest to Settings.
    assert.equal(coverageTitle({ read: 5, of: 5, elsewhere: 0, reading: false, on: true }), '');
    const fourFailures = [
      failures[0]!,
      failures[1]!,
      { ...failures[1]!, sourceLabel: 'org/three', source: 'https://github.com/org/three.git' },
      { ...failures[1]!, sourceLabel: 'org/four', source: 'https://github.com/org/four.git' },
    ];
    const tip = coverageTitle({ read: 330, of: 334, elsewhere: 262, reading: false, on: true, failures: fourFailures });
    assert.match(tip, /SAP\/open-ux-tools — Checking server capabilities:/);
    assert.match(tip, /sumup\/sumup-skills — Checking server capabilities:/);
    assert.match(tip, /\+1 more in Settings$/);

    // Full recovery clears Try again and failure fold cleanly.
    onPluginText({ read: 334, of: 334, elsewhere: 262, reading: false, on: true });
    assert.equal(findById(rendered, 'plugin-text-retry'), undefined);
    assert.equal(findById(rendered, 'setting-plugin-text-failures'), undefined);
    assert.equal(textOf(findById(rendered, 'setting-plugin-text-notice')), 'Read 334 of 334 plugins.');
  } finally {
    retryPluginTextImpl = savedRetry;
    settings = savedSettings;
    await loadSettings();
    onPluginText({ read: 0, of: 0, elsewhere: 0, reading: false, on: true });
    draw();
  }
});

test('Update plugins automatically card says its schedule only while true, notes Check now while paused, and checkedWords uses the short paused line', async () => {
  assert.deepEqual(checkedWords({ on: true, paused: false, checking: false, updated: [], failed: [], first: true }),
    { text: 'Not checked yet in this home.', tone: 'info' });
  const checkedAt = Date.UTC(2026, 10, 28, 12, 0, 0);
  assert.deepEqual(checkedWords({ on: true, paused: true, checking: false, updated: [], failed: [], first: true }),
    { text: 'Paused: Automatic sync is off.', tone: 'attention', note: false });
  assert.deepEqual(checkedWords({ on: true, paused: true, checking: false, checked: { at: checkedAt, updated: 0, failed: 0, unread: [] }, updated: [], failed: [], first: false }),
    { text: `Paused: Automatic sync is off. Last checked ${dayAndTime(new Date(checkedAt).toISOString())}.`, tone: 'attention', note: false });

  const setPrefs = async (patch: Partial<AppPreferences>) => {
    settings = { ...settings, ...patch };
    await loadSettings();
    draw();
    return textOf(findById(rendered, 'setting-plugin-updates-info-card'));
  };

  pluginUpdates.view = { on: true, paused: false, checking: false, updated: [], failed: [], first: true };
  assert.equal(await setPrefs({ pluginUpdates: true, tray: true }),
    'Checks every four hours (soon after opening when one is due), window closed too. A plugin you turned off stays off.');
  assert.equal(textOf(findById(rendered, 'setting-plugin-updates-notice')), 'Not checked yet in this home.');

  // Without a system tray, closing the window quits, so "window closed too" is untrue.
  assert.equal(await setPrefs({ pluginUpdates: true, tray: false }),
    'Checks every four hours (soon after opening when one is due) while this window stays open. A plugin you turned off stays off.');

  // Switch off: qualifies the schedule with "When on" and still respects tray absence.
  assert.equal(await setPrefs({ pluginUpdates: false, tray: true }),
    'When on, checks every four hours (soon after opening when one is due), window closed too. A plugin you turned off stays off.');
  assert.equal(await setPrefs({ pluginUpdates: false, tray: false }),
    'When on, checks every four hours (soon after opening when one is due) while this window stays open. A plugin you turned off stays off.');

  // Automatic sync off: when on, the page shows the short paused line and the card notes Check now; when off, the card says it waits while Automatic sync is off.
  pluginUpdates.view = { on: true, paused: true, checking: false, updated: [], failed: [], first: true };
  assert.equal(await setPrefs({ pluginUpdates: true, tray: true }),
    'Check for updates compares versions and files. Apply updates separately. A plugin you turned off stays off.');
  assert.equal(await setPrefs({ pluginUpdates: false, tray: true }),
    'When on, checks every four hours (soon after opening when one is due), window closed too. It waits while Automatic sync is off. A plugin you turned off stays off.');
  assert.equal(await setPrefs({ pluginUpdates: false, tray: false }),
    'When on, checks every four hours (soon after opening when one is due) while this window stays open. It waits while Automatic sync is off. A plugin you turned off stays off.');
  pluginUpdates.view = undefined;
  state.home = makeHome({ syncOn: false });
  assert.equal(await setPrefs({ pluginUpdates: true, tray: true }),
    'Check for updates compares versions and files. Apply updates separately. A plugin you turned off stays off.');

  state.home = makeHome();
  settings = { ...settings, pluginUpdates: true, tray: true };
  await loadSettings();
});

test('Check now while Automatic sync is off announces what the check found while keeping the row’s Paused line', async () => {
  const checkedAt = Date.UTC(2026, 10, 28, 12, 0, 0);
  const expectedTime = dayAndTime(new Date(checkedAt).toISOString());
  const pausedView: PluginUpdatesView = {
    on: true, paused: true, checking: false,
    checked: { at: checkedAt, updated: 0, failed: 0, unread: [] },
    updated: [], failed: [], first: false,
  };
  const savedCheck = checkPluginUpdatesImpl;
  try {
    state.page = 'settings';
    state.home = makeHome({ syncOn: false });
    pluginUpdates.view = { on: true, paused: true, checking: false, updated: [], failed: [], first: false };
    checkPluginUpdatesImpl = async () => pausedView;
    draw();
    await checkPluginsNow();
    assert.equal(state.said.text, `Last checked ${expectedTime}. Nothing needed updating.`);
    assert.equal(state.said.quiet, false);
    assert.equal(textOf(findById(rendered, 'setting-plugin-updates-notice')), `Paused: Automatic sync is off. Last checked ${expectedTime}.`);

    // Unpaused Check now still announces quietly since the row already shows the same words.
    const activeView: PluginUpdatesView = { ...pausedView, paused: false };
    checkPluginUpdatesImpl = async () => activeView;
    await checkPluginsNow();
    assert.equal(state.said.text, `Last checked ${expectedTime}. Nothing needed updating.`);
    assert.equal(state.said.quiet, true);
  } finally {
    checkPluginUpdatesImpl = savedCheck;
    pluginUpdates.view = undefined;
    state.home = makeHome();
  }
});

const takeFact = (key: string) => ({
  key, name: key, description: '', copies: {}, except: [], cannot: {}, edited: [],
  takeInAnswers: { click: { take: 'claude-cli' }, rule: { take: 'claude-cli' } },
});
const deletedFact = (key: string) => ({
  key, name: key, description: '', copies: {}, except: [], cannot: {}, edited: [],
  takeInAnswers: { click: { take: 'h1' }, rule: { leave: 'deleted' } },
});
const waitingFact = (key: string, latest = 'h2') => ({
  key, name: key, description: '', on: false, except: [], cannot: {}, edited: [],
  copies: {
    'claude-cli': { hash: 'h1', directory: `/tmp/ck/.claude/skills/${key}`, rootLabel: '~/.claude/skills', lines: 3, modified: '2026-11-27T08:00:00.000Z', summary: 'Older.', writable: true, folder: key },
    'codex-cli': { hash: 'h2', directory: `/tmp/ck/.codex/skills/${key}`, rootLabel: '~/.codex/skills', lines: 3, modified: '2026-11-27T09:00:00.000Z', summary: 'Newer.', writable: true, folder: key },
  },
  takeInAnswers: { click: { wait: 'copies-differ', ...(latest ? { latest } : {}) }, rule: { wait: 'copies-differ', ...(latest ? { latest } : {}) } },
});
const waitingSnaps = (keys: string[]) => [
  { harness: 'claude-cli', skills: keys.map(key => ({ folder: key, directory: `/tmp/ck/.claude/skills/${key}`, realDirectory: `/tmp/ck/.claude/skills/${key}`, rootLabel: '~/.claude/skills' })) },
  { harness: 'codex-cli', skills: keys.map(key => ({ folder: key, directory: `/tmp/ck/.codex/skills/${key}`, realDirectory: `/tmp/ck/.codex/skills/${key}`, rootLabel: '~/.codex/skills' })) },
];

test('Add found items automatically omits the redundant subtitle in writable mode, preserves Paused notice and card text, and shows the fault line when read-only', () => {
  state.outcome = undefined;
  resetPageData(state.history);
  state.dismissed.clear();
  state.home = makeHome({
    skills: { ...emptyKind(), items: [takeFact('new-one'), deletedFact('old-one'), waitingFact('review')] },
  });
  draw();
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-title')), 'Add found items automatically');
  assert.equal(findById(rendered, 'setting-sync-everything-info')?.attrs['aria-label'], 'About Add found items automatically');
  assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-label'], 'Add found items automatically');
  assert.equal(findById(rendered, 'setting-sync-everything-hint'), undefined);
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-notice')), '1 item ready to add.');
  assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-describedby'],
    'setting-sync-everything-info-card setting-sync-everything-notice');
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-info-card')),
    'What turns up in a tool is turned on in every tool Central Knot manages that can take it; items whose copies differ wait for your choice. '
    + 'Automatic sync in the header keeps what’s already in Central Knot in step. When Automatic sync is off, Sync once takes new items in.');
  assert.equal(textOf(findById(rendered, 'setting-plugin-updates-hint')), 'Whole-plugin updates can’t be undone.');

  // Plural ready count while off.
  state.home = makeHome({
    skills: { ...emptyKind(), items: [takeFact('a'), takeFact('b'), takeFact('c'), takeFact('d')] },
  });
  draw();
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-notice')), '4 items ready to add.');

  // Writable with rule on and Automatic sync on (no notice): no hint and aria-describedby points only at info card.
  state.home = makeHome({ sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] } });
  draw();
  assert.equal(findById(rendered, 'setting-sync-everything-hint'), undefined);
  assert.equal(findById(rendered, 'setting-sync-everything-notice'), undefined);
  assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-describedby'], 'setting-sync-everything-info-card');

  // Writable with rule on and Automatic sync off: no hint, keeps attention notice and info card in aria-describedby.
  state.home = makeHome({ syncOn: false, sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] } });
  draw();
  assert.equal(findById(rendered, 'setting-sync-everything-hint'), undefined);
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-notice')), 'Paused: Automatic sync is off.');
  assert.equal(findById(rendered, 'setting-sync-everything-notice')?.classList.contains('setting-attention'), true);
  assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-describedby'], 'setting-sync-everything-info-card setting-sync-everything-notice');

  // Busy while otherwise writable still omits the hint.
  state.busy = 'Working…';
  try {
    draw();
    assert.equal(findById(rendered, 'setting-sync-everything-hint'), undefined);
    assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-describedby'], 'setting-sync-everything-info-card setting-sync-everything-notice');
  } finally {
    state.busy = undefined;
  }

  // When read-only, the fault line renders in the hint slot and aria-describedby includes hint while omitting the info card.
  state.home = makeHome({ sync: { managed: ['claude-cli'], present: ['claude-cli'], leftOut: [], access: { allowed: false, reason: 'Preview only.' }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] } });
  draw();
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-hint')), 'Preview only.');
  assert.equal(findById(rendered, 'sync-everything-on')?.attrs['aria-describedby'], 'setting-sync-everything-hint setting-sync-everything-notice');
});

test('Synchronize everything lists waiting items above removed rows with marks, Choose copy, and Use the latest copy for all N, while removed rows keep their kept-version marks and put Choose copy in Add’s column', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  state.outcome = undefined;
  resetPageData(state.history);
  state.dismissed.clear();
  fileReads.length = 0;
  // Worked example 1 (rule on, 2 waiting skills): shut fold, marks, kind, Choose copy, Use the latest for all 2, no Choose copies link.
  state.home = makeHome({
    snapshots: waitingSnaps(['review', 'triage']),
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: { ...emptyKind(), items: [waitingFact('review'), waitingFact('triage')] },
  });
  draw();
  const waitRows = () => ((findById(rendered, 'setting-waiting')?.querySelector('.setting-waiting-list')?.children ?? []) as FakeNode[])
    .filter(child => child.classList?.contains('setting-waiting-row'));
  assert.deepEqual([
    textOf(findById(rendered, 'setting-waiting-toggle')),
    findById(rendered, 'setting-waiting')?.attrs.open,
    textOf(findById(rendered, 'setting-waiting-latest')),
    findById(rendered, 'setting-sync-everything-notice'),
    findById(rendered, 'setup-choose'),
  ], ['Choose copies for 2 found items', undefined, 'Use the latest copy for all 2', undefined, undefined]);
  assert.deepEqual(waitRows().map(row => [textOf(row), !!row.querySelector('.row-file-btn'), row.querySelector('.setting-waiting-act')?.querySelector('button')?.attrs.id]), [
    ['review skillChoose copy', true, 'setting-waiting-choose-skills-review'],
    ['triage skillChoose copy', true, 'setting-waiting-choose-skills-triage'],
  ]);
  // Waiting row's mark opens the found copy; removed row beside it (also in snapshots) keeps its kept-version mark.
  const differing = { ...waitingFact('split'), takeInAnswers: { click: { wait: 'choice' }, rule: { leave: 'deleted' } } };
  const kept = { key: 'old-one', name: 'old-one', on: false, hash: 'h-old', versions: [{ hash: 'h-old', at: '2026-11-27T19:00:00Z', from: { how: 'found', harness: 'claude-cli' } }], except: [], applied: {}, deleted: { at: '2026-11-28T00:00:00Z' } };
  state.home = makeHome({
    snapshots: waitingSnaps(['old-one', 'review']),
    skills: { ...emptyKind(), items: [deletedFact('old-one'), differing, waitingFact('review')], library: { 'old-one': kept } },
    agents: { ...emptyKind(), items: [deletedFact('helper')] },
  });
  draw();
  const outRows = () => ((findById(rendered, 'setting-taken-out')?.querySelector('.setting-taken-out-list')?.children ?? []) as FakeNode[])
    .filter(child => child.classList?.contains('setting-taken-out-row'));
  const foldIds = (findById(rendered, 'setting-sync-everything')?.children ?? [])
    .filter((child): child is FakeNode => !!child && typeof child === 'object' && 'tag' in child)
    .map(child => child.attrs.id)
    .filter(id => id === 'setting-waiting' || id === 'setting-taken-out');
  assert.deepEqual(foldIds, ['setting-waiting', 'setting-taken-out']);
  assert.deepEqual([
    findById(rendered, 'setting-sync-everything-notice'),
    textOf(findById(rendered, 'setting-taken-out-toggle')),
    textOf(findById(rendered, 'setting-waiting-toggle')),
    findById(rendered, 'setting-waiting-latest'),
  ], [undefined, '3 removed items stay out of Central Knot.', 'Choose a copy for 1 found item', undefined]);
  assert.deepEqual(outRows().map(row => [textOf(row), row.querySelector('.setting-taken-out-act')?.querySelector('button')?.attrs.id]),
    [['old-one skillAdd', 'setting-taken-out-add-skills-old-one'], ['split skillChoose copycopies differ', 'setting-taken-out-choose-skills-split'], ['helper agentAdd', 'setting-taken-out-add-agents-helper']]);
  assert.deepEqual([
    outRows()[0].querySelector('.row-file-btn')?.attrs.id,
    outRows()[1].querySelector('.row-tag')?.attrs.title,
    waitRows()[0].querySelector('.row-file-btn')?.attrs.id,
  ], ['file-kept-skills-old-one-h-old-taken-out', 'Its tools’ copies differ, so adding it needs a choice of copy.', 'file-skills-review-waiting']);
  findById(rendered, 'file-skills-review-waiting')!.click();
  await settle();
  findById(rendered, 'file-kept-skills-old-one-h-old-taken-out')!.click();
  await settle();
  assert.deepEqual(fileReads.map(call => [call[0], call[1]]), [['found', 'review'], ['stored', 'old-one']]);

  // Mixed dated/undated waiting items say how many it takes; two undated disable Use the latest copy with a reason.
  state.home = makeHome({
    snapshots: waitingSnaps(['a', 'b', 'c']),
    skills: { ...emptyKind(), items: [waitingFact('a'), waitingFact('b'), waitingFact('c', '')] },
  });
  draw();
  assert.equal(textOf(findById(rendered, 'setting-waiting-latest')), 'Use the latest copy for 2 of 3');
  state.home = makeHome({
    snapshots: waitingSnaps(['a', 'b']),
    skills: { ...emptyKind(), items: [waitingFact('a', ''), waitingFact('b', '')] },
  });
  draw();
  assert.deepEqual([textOf(findById(rendered, 'setting-waiting-latest')), 'disabled' in (findById(rendered, 'setting-waiting-latest')?.attrs ?? {})],
    ['Use the latest copy for all 2', true]);

  // With nothing found at all while off, still says nothing would be added.
  state.home = makeHome();
  draw();
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-notice')),
    'No items ready to add.');
});

test('Synchronize everything copy questions read Close while open, close on Close or Escape back to Choose copy, focus the fold toggle after an answer, and Use the latest copy for all 2 works with the rule off', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const pressEscape = () => {
    const event = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    dispatch('keydown', event);
    return event.defaultPrevented;
  };
  state.outcome = undefined;
  resetPageData(state.history);
  state.dismissed.clear();
  applySkillCalls.length = 0;

  // Rule off, two waiting items (Worked examples 2, 3, 4, 5).
  const twoWaiting = makeHome({
    snapshots: waitingSnaps(['review', 'triage']),
    skills: { ...emptyKind(), items: [waitingFact('review'), waitingFact('triage')] },
  });
  state.home = twoWaiting;
  refreshHome = twoWaiting;
  draw();

  // Worked example 3: Choose copy opens question (button reads Close while open, aria-expanded=true);
  // pressing Close again and Escape both close it and restore Choose copy, writing nothing.
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  assert.deepEqual([textOf(findById(rendered, 'setting-waiting-choose-skills-review')), findById(rendered, 'setting-waiting-choose-skills-review')?.attrs['aria-expanded']],
    ['Close', 'true']);
  assert.ok(findById(rendered, 'walk-use-skills-review-claude-cli'), 'copy question opens under the row');
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  assert.deepEqual([textOf(findById(rendered, 'setting-waiting-choose-skills-review')), findById(rendered, 'setting-waiting-choose-skills-review')?.attrs['aria-expanded'], findById(rendered, 'walk-use-skills-review-claude-cli')],
    ['Choose copy', 'false', undefined]);
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  assert.equal(pressEscape(), true);
  assert.deepEqual([textOf(findById(rendered, 'setting-waiting-choose-skills-review')), findById(rendered, 'walk-use-skills-review-claude-cli'), (document.activeElement as unknown as FakeNode | null)?.attrs.id, applySkillCalls.length],
    ['Choose copy', undefined, 'setting-waiting-choose-skills-review', 0]);

  // Worked example 2: answer one copy question -> taken in, row goes, label says one, focus goes to the list's toggle.
  const oneWaiting = makeHome({
    snapshots: waitingSnaps(['triage']),
    skills: { ...emptyKind(), items: [waitingFact('triage')] },
  });
  refreshHome = oneWaiting;
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  findById(rendered, 'walk-use-skills-review-claude-cli')!.click();
  for (let round = 0; round < 6; round++) await settle();
  assert.equal(applySkillCalls.length, 1);
  assert.equal(textOf(findById(rendered, 'setting-waiting-toggle')), 'Choose a copy for 1 found item');
  assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'setting-waiting-toggle');

  // Same Escape and post-answer focus on a differing removed row.
  const diffRemoved = { ...waitingFact('split'), takeInAnswers: { click: { wait: 'copies-differ', latest: 'h2' }, rule: { leave: 'deleted' } } };
  state.home = makeHome({
    skills: { ...emptyKind(), items: [diffRemoved, deletedFact('helper')] },
  });
  refreshHome = makeHome({
    skills: { ...emptyKind(), items: [deletedFact('helper')] },
  });
  draw();
  findById(rendered, 'setting-taken-out-choose-skills-split')!.click();
  assert.deepEqual([textOf(findById(rendered, 'setting-taken-out-choose-skills-split')), findById(rendered, 'setting-taken-out-choose-skills-split')?.attrs['aria-expanded']],
    ['Close', 'true']);
  assert.ok(findById(rendered, 'walk-use-skills-split-claude-cli'));
  assert.equal(pressEscape(), true);
  assert.deepEqual([textOf(findById(rendered, 'setting-taken-out-choose-skills-split')), (document.activeElement as unknown as FakeNode | null)?.attrs.id],
    ['Choose copy', 'setting-taken-out-choose-skills-split']);
  findById(rendered, 'setting-taken-out-choose-skills-split')!.click();
  findById(rendered, 'walk-use-skills-split-claude-cli')!.click();
  for (let round = 0; round < 6; round++) await settle();
  assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'setting-taken-out-toggle');

  // Worked examples 4 & 5: Use the latest for all 2 with the rule off takes both in, list goes, Settings' band says so;
  // when one item still waits (changed meanwhile), it stays on Settings and focuses the toggle instead of jumping to Library.
  applySkillCalls.length = 0;
  state.home = twoWaiting;
  refreshHome = oneWaiting;
  draw();
  findById(rendered, 'setting-waiting-latest')!.click();
  for (let round = 0; round < 6; round++) await settle();
  assert.equal(state.page, 'settings');
  assert.equal((document.activeElement as unknown as FakeNode | null)?.attrs.id, 'setting-waiting-toggle');

  applySkillCalls.length = 0;
  state.home = twoWaiting;
  refreshHome = makeHome();
  draw();
  findById(rendered, 'setting-waiting-latest')!.click();
  for (let round = 0; round < 6; round++) await settle();
  assert.equal(applySkillCalls.length, 1);
  assert.equal(findById(rendered, 'setting-waiting'), undefined);
  assert.equal(textOf(findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'))?.querySelector('.band-text')),
    'Used the latest copy for 2 items.');
  refreshHome = undefined;
  state.outcome = undefined;
});

test('Use the latest copy on Settings replaces the History hover, shows live Undo all N from History (dropping to Undo all 2 when one is undone), and Restore sends only what Undo took back', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const live = (key: string) => ({
    key, name: key, on: true, hash: 'h2', except: [], applied: { 'claude-cli': 'h2', 'codex-cli': 'h2' },
    versions: [{ hash: 'h1', at: '2026-11-27T08:00:00Z', from: { how: 'was-in', harness: 'claude-cli' } }, { hash: 'h2', at: '2026-11-27T09:00:00Z', from: { how: 'chosen', harness: 'codex-cli' } }],
  });
  const chosenEv = (id: string, key: string): HistoryEvent => ({
    id, at: '2026-11-28T00:00:00Z', kind: 'chosen', of: 'skill', key, item: key, orderProved: true,
    winner: { tool: 'codex-cli', hash: 'h2' }, losers: [{ tool: 'claude-cli', hash: 'h1' }],
    foundIn: ['claude-cli', 'codex-cli'], tookFrom: [{ tool: 'claude-cli', hash: 'h1' }, { tool: 'codex-cli', hash: 'h2' }],
  });
  const savedApply = api.applySkills, savedUndo = api.undoAdded;
  try {
    state.outcome = undefined;
    state.dismissed.clear();
    undoCalls.length = 0;
    // Hover check: 3 of 3 dated vs 1 of 2 dated replace the History promise.
    state.home = makeHome({ snapshots: waitingSnaps(['alpha', 'beta']), skills: { ...emptyKind(), items: [waitingFact('alpha'), waitingFact('beta', '')] } });
    draw();
    assert.equal(findById(rendered, 'setting-waiting-latest')?.attrs.title,
      'Use the copy changed last for 1 of the 2 items (1 with no dates to go by is skipped). You can undo it.');

    state.home = makeHome({ snapshots: waitingSnaps(['alpha', 'beta', 'gamma']), skills: { ...emptyKind(), items: [waitingFact('alpha'), waitingFact('beta'), waitingFact('gamma')] } });
    refreshHome = makeHome({ skills: { ...emptyKind(), library: { alpha: live('alpha'), beta: live('beta'), gamma: live('gamma') } } });
    historyEvents = [chosenEv('ch-alpha', 'alpha'), chosenEv('ch-beta', 'beta'), chosenEv('ch-gamma', 'gamma')];
    api.applySkills = async () => ({ results: [], writes: 3, made: ['ch-alpha', 'ch-beta', 'ch-gamma'], reloads: [] });
    draw();
    assert.equal(findById(rendered, 'setting-waiting-latest')?.attrs.title,
      'Use the copy changed last for all 3 items. You can undo all 3 at once.');

    findById(rendered, 'setting-waiting-latest')!.click();
    for (let round = 0; round < 6; round++) await settle();
    assert.deepEqual([
      textOf(findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'))?.querySelector('.band-text')),
      textOf(findById(rendered, 'outcome-undo')),
      findById(rendered, 'outcome-undo')?.attrs.title,
      findById(rendered, 'outcome-history'),
      (document.activeElement as unknown as FakeNode | null)?.attrs.id,
    ], [
      'Used the latest copy for 3 items.',
      'Undo all 3',
      'Take alpha, beta and gamma out of Central Knot again: each tool gets back what it had before.',
      undefined,
      'outcome-undo',
    ]);

    // When History already shows beta undone at draw time, the live label drops to Undo all 2 and hover names only alpha and gamma.
    historyEvents[1] = { ...historyEvents[1]!, undoneBy: 'del-beta' };
    state.history.data = [...historyEvents];
    draw();
    assert.deepEqual([textOf(findById(rendered, 'outcome-undo')), findById(rendered, 'outcome-undo')?.attrs.title],
      ['Undo all 2', 'Take alpha and gamma out of Central Knot again: each tool gets back what it had before.']);

    // Pressing Undo all 2 sends all 3 press IDs with mode 'chosen'; beta reported undone already; Restore all 2 sends only the 2 that went.
    api.undoAdded = async (...call: unknown[]) => {
      undoCalls.push(call);
      if (call[3]) {
        const rowFact = (key: string) => ({ key, name: key, description: '', on: true, copies: {}, except: [], cannot: {}, edited: [] });
        historyEvents = historyEvents.map(ev => (ev.id === 'del-alpha' || ev.id === 'del-gamma' ? { ...ev, undoneBy: `res-${ev.key}` } : ev));
        refreshHome = makeHome({ skills: { ...emptyKind(), items: [rowFact('alpha'), rowFact('gamma')], library: { alpha: live('alpha'), beta: { ...live('beta'), deleted: { at: '2026-11-28T00:01:00Z' } }, gamma: live('gamma') } } });
        return { results: [], harnessWrites: 2, reloads: [], undid: [{ id: 'del-alpha', by: 'res-alpha' }, { id: 'del-gamma', by: 'res-gamma' }], passed: [] };
      }
      historyEvents = [
        ...historyEvents,
        { ...chosenEv('del-alpha', 'alpha'), kind: 'deleted' },
        { ...chosenEv('del-gamma', 'gamma'), kind: 'deleted' },
      ];
      refreshHome = makeHome({ skills: { ...emptyKind(), library: {
        alpha: { ...live('alpha'), deleted: { at: '2026-11-28T00:01:00Z' } },
        beta: { ...live('beta'), deleted: { at: '2026-11-28T00:01:00Z' } },
        gamma: { ...live('gamma'), deleted: { at: '2026-11-28T00:01:00Z' } },
      } } });
      return { results: [], harnessWrites: 2, reloads: [], undid: [{ id: 'ch-alpha', by: 'del-alpha' }, { id: 'ch-gamma', by: 'del-gamma' }], passed: [{ id: 'ch-beta', why: 'done' }] };
    };
    findById(rendered, 'outcome-undo')!.click();
    for (let round = 0; round < 6; round++) await settle();
    assert.deepEqual(undoCalls[0], ['skills', ['ch-alpha', 'ch-beta', 'ch-gamma'], '/tmp/fake-settings-home', false, 'chosen']);
    const undoBand = findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'));
    assert.deepEqual([
      textOf(undoBand?.querySelector('.band-text')),
      textOf(findById(rendered, 'outcome-undo')),
      undoBand?.querySelectorAll('.row-file-btn').map(el => el.attrs.id),
    ], [
      'alpha and gamma are out of Central Knot again, and listed with the removed items below. Each tool has what it had before. Not taken back: beta (undone already).',
      'Restore all 2',
      ['file-kept-skills-alpha-h2-band', 'file-kept-skills-gamma-h2-band', 'file-kept-skills-beta-h2-band'],
    ]);
    findById(rendered, 'outcome-undo')!.click();
    for (let round = 0; round < 6; round++) await settle();
    assert.deepEqual(undoCalls[1], ['skills', ['del-alpha', 'del-gamma'], '/tmp/fake-settings-home', true, 'chosen']);
    const restoreBand = findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'));
    assert.deepEqual([
      textOf(restoreBand?.querySelector('.band-text')),
      restoreBand?.querySelectorAll('.row-file-btn').map(el => el.attrs.id),
    ], [
      'alpha and gamma are back in Central Knot.',
      ['file-skills-alpha-band', 'file-skills-gamma-band'],
    ]);
  } finally {
    api.applySkills = savedApply;
    api.undoAdded = savedUndo;
    refreshHome = undefined;
    historyEvents = [];
    resetPageData(state.history);
    state.outcome = undefined;
  }
});

test('Use the latest copy that ends after leaving Settings and returning installs no band or Undo on the new visit', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const savedApply = api.applySkills;
  try {
    state.page = 'settings';
    state.outcome = undefined;
    state.home = makeHome({ snapshots: waitingSnaps(['alpha', 'beta']), skills: { ...emptyKind(), items: [waitingFact('alpha'), waitingFact('beta')] } });
    refreshHome = makeHome();
    let finish!: (result: { results: unknown[]; writes: number; made: string[]; reloads: unknown[] }) => void;
    api.applySkills = () => new Promise(resolve => { finish = resolve; });
    draw();
    findById(rendered, 'setting-waiting-latest')!.click();
    await settle();
    showPage('library');
    showPage('settings');
    finish({ results: [], writes: 2, made: ['ch-alpha', 'ch-beta'], reloads: [] });
    for (let round = 0; round < 6; round++) await settle();
    assert.deepEqual([state.outcome, findById(rendered, 'outcome-undo')], [undefined, undefined]);
  } finally {
    api.applySkills = savedApply;
    refreshHome = undefined;
    state.page = 'settings';
    state.outcome = undefined;
  }
});

test('Mixed-blocked real-file bulk Undo does not claim a blocked item went back cleanly and names it once with its tool and failure while Restore all 2 covers both', async () => {
  const waitIdle = async () => {
    for (let tries = 0; tries < 200 && state.busy; tries++) await new Promise(resolve => setTimeout(resolve, 10));
    await new Promise(resolve => setTimeout(resolve, 10));
  };
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const tmp = await mkdtemp('/tmp/ck-bulk-undo-blocked-');
  const home = join(tmp, 'home');
  const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(tmp, 'settings.json'), realHome: join(tmp, 'real'), settleMs: 0 };
  const claudeSkill = join(home, '.claude/skills/alpha/SKILL.md'), codexSkill = join(home, '.codex/skills/alpha/SKILL.md');
  const claudeAgentsDir = join(home, '.claude/agents'), claudeAgent = join(claudeAgentsDir, 'writer.md'), codexAgent = join(home, '.codex/agents/writer.toml');
  const savedApplySkills = api.applySkills, savedApplyAgents = api.applyAgents, savedUndo = api.undoAdded, savedHistory = api.history, savedRefresh = api.refresh;
  const readRealHome = async () => makeHome({
    home,
    skills: await skillsView(context, tools) as unknown as Record<string, unknown>,
    agents: await agentsView(context, tools) as unknown as Record<string, unknown>,
  });
  try {
    await mkdir(join(home, '.claude/skills/alpha'), { recursive: true });
    await mkdir(join(home, '.codex/skills/alpha'), { recursive: true });
    await mkdir(claudeAgentsDir, { recursive: true });
    await mkdir(join(home, '.codex/agents'), { recursive: true });
    const olderSkill = '---\nname: alpha\ndescription: Skill.\n---\n\nOlder alpha.\n';
    const newerSkill = '---\nname: alpha\ndescription: Skill.\n---\n\nNewer alpha.\n';
    const olderAgent = '---\nname: writer\ndescription: Drafts notes.\n---\n\nDraft short notes.\n';
    const newerAgent = 'name = "writer"\ndescription = "Drafts notes."\ndeveloper_instructions = "Draft detailed notes."\n';
    await writeFile(claudeSkill, olderSkill);
    await writeFile(codexSkill, newerSkill);
    await writeFile(claudeAgent, olderAgent);
    await writeFile(codexAgent, newerAgent);
    const oldTime = new Date(Date.UTC(2026, 9, 1, 7, 0, 0)), newTime = new Date(Date.UTC(2026, 9, 1, 9, 0, 0));
    for (const file of [claudeSkill, join(home, '.claude/skills/alpha'), claudeAgent]) await utimes(file, oldTime, oldTime);
    for (const file of [codexSkill, join(home, '.codex/skills/alpha'), codexAgent]) await utimes(file, newTime, newTime);
    api.applySkills = async (changes: unknown) => applySkills(context, tools, changes as never) as never;
    api.applyAgents = async (changes: unknown) => applyAgents(context, tools, changes as never) as never;
    api.undoAdded = async (kind: unknown, ids: unknown, _home: unknown, putBack: unknown, mode: unknown) =>
      runUndoAdded(context, tools, kind as 'skills' | 'mcp' | 'agents', ids as string[], putBack as boolean, mode as 'added' | 'chosen') as never;
    api.history = async () => ({ events: await readHistory(context), days: 30 });
    api.refresh = readRealHome;

    state.page = 'settings';
    state.outcome = undefined;
    state.dismissed.clear();
    state.home = await readRealHome();
    draw();
    findById(rendered, 'setting-waiting-latest')!.click();
    await waitIdle();
    assert.equal(textOf(findById(rendered, 'outcome-undo')), 'Undo all 2');
    const chosenAgentText = await readFile(claudeAgent, 'utf8');
    assert.ok(chosenAgentText.includes('Draft detailed notes.'), 'press wrote newer copy into Claude Code');

    // Lock Claude Code's agents folder and file, then press Undo all 2.
    await chmod(claudeAgent, 0o444);
    await chmod(claudeAgentsDir, 0o555);
    findById(rendered, 'outcome-undo')!.click();
    await waitIdle();
    assert.equal(await readFile(claudeSkill, 'utf8'), olderSkill, 'unblocked skill copy is back byte for byte');
    assert.equal(await readFile(claudeAgent, 'utf8'), chosenAgentText, 'blocked agent file stays as chosen');
    const band = findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'));
    const bandText = textOf(band?.querySelector('.band-text'));
    const reasons = (band?.querySelectorAll('.band-reason') ?? []).map(textOf);
    assert.equal(bandText,
      'alpha is out of Central Knot again, and listed with the removed items below. Each tool has what it had before. Agents: writer (Claude Code): Couldn’t put Claude Code’s own copy back: it keeps the copy it has.');
    assert.deepEqual(reasons, ['Agents: writer (Claude Code): Couldn’t put Claude Code’s own copy back: it keeps the copy it has.']);
    assert.equal(bandText.match(/\bwriter\b/g)?.length, 1, 'blocked item is named once, with its tool and failure, and not in the success sentence');
    assert.deepEqual([textOf(findById(rendered, 'outcome-undo')), findById(rendered, 'outcome-undo')?.attrs.title],
      ['Restore all 2', 'Put alpha and writer back in Central Knot as they were']);

    // When the only item in a bulk Undo hits a blocked write, the band says it could not put every tool's copy back (not "Nothing was taken back"), names it once, and offers singular Restore.
    await chmod(claudeAgentsDir, 0o755);
    await chmod(claudeAgent, 0o644);
    const soloClaude = join(claudeAgentsDir, 'solo.md'), soloCodex = join(home, '.codex/agents/solo.toml');
    await writeFile(soloClaude, '---\nname: solo\ndescription: Solo.\n---\n\nSolo older.\n');
    await writeFile(soloCodex, 'name = "solo"\ndescription = "Solo."\ndeveloper_instructions = "Solo newer."\n');
    await utimes(soloClaude, oldTime, oldTime);
    await utimes(soloCodex, newTime, newTime);
    const soloView = await agentsView(context, tools);
    const soloMade = (await applyAgents(context, tools, [{ key: 'solo', on: true, except: [], use: 'codex-cli', useHash: soloView.items.find(item => item.key === 'solo')!.copies['codex-cli']!.hash }])).made!;
    state.home = await readRealHome();
    state.history.data = await readHistory(context);
    await chmod(soloClaude, 0o444);
    await chmod(claudeAgentsDir, 0o555);
    state.outcome = { page: 'settings', band: true, settingsBand: true, text: 'Used the latest copy for 1 item.', choices: { groups: [{ kind: 'agents', names: new Map([[soloMade[0]!, 'solo']]) }] } };
    draw();
    findById(rendered, 'outcome-undo')!.click();
    await waitIdle();
    const onlyBand = findNode(rendered, el => 'data-outcome' in el.attrs && !!el.querySelector('.band-text'));
    assert.deepEqual([textOf(onlyBand?.querySelector('.band-text')), textOf(findById(rendered, 'outcome-undo'))],
      ['Could not put every tool’s copy back. solo (Claude Code): Couldn’t put Claude Code’s own copy back: it keeps the copy it has.', 'Restore']);
  } finally {
    await chmod(claudeAgentsDir, 0o755).catch(() => undefined);
    await chmod(claudeAgent, 0o644).catch(() => undefined);
    await chmod(join(claudeAgentsDir, 'solo.md'), 0o644).catch(() => undefined);
    await rm(tmp, { recursive: true, force: true });
    api.applySkills = savedApplySkills;
    api.applyAgents = savedApplyAgents;
    api.undoAdded = savedUndo;
    api.history = savedHistory;
    api.refresh = savedRefresh;
    resetPageData(state.history);
    state.outcome = undefined;
  }
});

test('Synchronize everything puts what was taken in before its notice and waiting fold, with no Choose copies link', () => {
  const notice = { kind: 'taken-in', items: ['notes'], keys: ['notes'], from: ['claude-cli'], history: 'take-notes', histories: ['take-notes'] };
  state.outcome = undefined;
  resetPageData(state.history);
  state.dismissed.clear();
  state.home = makeHome({
    syncOn: false,
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: { ...emptyKind(), items: [waitingFact('review')], notices: [notice] },
  });
  draw();
  const rowKids = (findById(rendered, 'setting-sync-everything')?.children ?? [])
    .filter((child): child is FakeNode => !!child && typeof child === 'object' && 'tag' in child);
  const addedIndex = rowKids.findIndex(child => child.className.split(/\s+/).includes('setting-added'));
  const noticeIndex = rowKids.findIndex(child => child.attrs.id === 'setting-sync-everything-notice');
  const waitingIndex = rowKids.findIndex(child => child.attrs.id === 'setting-waiting');
  assert.ok(addedIndex >= 0 && noticeIndex > addedIndex && waitingIndex > noticeIndex,
    `expected .setting-added (${addedIndex}) before #setting-sync-everything-notice (${noticeIndex}) and #setting-waiting (${waitingIndex})`);
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-notice')), 'Paused: Automatic sync is off.');
  assert.equal(findById(rendered, 'setting-sync-everything-notice')?.classList.contains('setting-attention'), true);
  assert.equal(textOf(findById(rendered, 'setting-waiting-toggle')), 'Choose a copy for 1 found item');
});

test('An added line has its own outline Undo once History is read, omits lines with no Undo left, and hides Undo while the band covers it', async () => {
  const oldNotice = { kind: 'taken-in' as const, items: ['early'], keys: ['early'], from: ['claude-cli' as const], history: 'take-early', histories: ['take-early'] };
  const notesNotice = { kind: 'taken-in' as const, items: ['notes'], keys: ['notes'], from: ['claude-cli' as const], history: 'take-notes', histories: ['take-notes'] };
  const editedNotice = { kind: 'taken-in' as const, items: ['edited'], keys: ['edited'], from: ['claude-cli' as const], history: 'take-edited', histories: ['take-edited'] };
  const mcpNotice = { kind: 'taken-in' as const, items: ['files'], keys: ['files'], from: ['codex-cli' as const], history: 'take-files', histories: ['take-files'] };
  const live = (key: string, hash = 'v1') => ({
    key, name: key, on: true, hash, except: [], versions: [{ hash, at: '2026-11-27T19:00:00Z', from: { how: 'found', harness: 'claude-cli' } }],
    applied: { 'claude-cli': hash, 'codex-cli': hash },
  });
  const ev = (id: string, kind: HistoryEvent['kind'], extra: Partial<HistoryEvent> = {}) =>
    ({ id, at: '2026-11-27T19:00:00Z', kind, item: id, key: id, losers: [], ...extra }) as HistoryEvent;
  const takeEv = (id: string, of: 'skill' | 'mcp', key: string, tool: 'claude-cli' | 'codex-cli') => ev(id, 'on', {
    of, key: of === 'mcp' ? `mcp:${key}` : key, item: key, cause: 'sync-everything', version: 'v1', winner: { tool, hash: 'v1' },
    tookFrom: [{ tool, hash: 'v1' }], foundIn: [tool],
  });
  const addedLines = () => (findById(rendered, 'setting-sync-everything')?.querySelector('.setting-added')?.children ?? [])
    .filter((child): child is FakeNode => !!child && typeof child === 'object' && 'tag' in child);
  // What each line has in its Undo's place: the action button's label, or nothing.
  const undos = () => addedLines().map(line => textOf(findById(line, `${line.attrs.id}-action`)));

  state.dismissed.clear();
  state.home = makeHome({
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: {
      ...emptyKind(),
      library: { early: live('early'), notes: live('notes'), edited: live('edited') },
      notices: [oldNotice, notesNotice, editedNotice],
    },
    mcp: { ...emptyKind(), library: { files: live('files') }, notices: [mcpNotice] },
  });

  // Switch on -> take-early -> off -> switch on again (sw2) -> take-notes, take-edited, take-files.
  historyEvents = state.history.data = [
    ev('sw1', 'everything', { everything: { ruleOn: true } }),
    takeEv('take-early', 'skill', 'early', 'claude-cli'),
    ev('sw-off', 'everything', { everything: { ruleOn: false } }),
    ev('sw2', 'everything', { everything: { ruleOn: true } }),
    takeEv('take-notes', 'skill', 'notes', 'claude-cli'),
    takeEv('take-edited', 'skill', 'edited', 'claude-cli'),
    takeEv('take-files', 'mcp', 'files', 'codex-cli'),
  ];
  try {
    state.outcome = { page: 'settings', band: true, settingsBand: true, everythingUndo: 'sw2', text: 'The ‘Add found items automatically’ setting is on. Added 3 items.', act: { label: 'Undo', id: 'outcome-undo', run() {} } };
    // While History is being read (the read the first draw asked for), a line names what it added and offers nothing yet.
    state.history.state = 'reading';
    draw();
    draw();
    assert.deepEqual([addedLines().map(textOf), undos()], [
      ['Added skill early from Claude Code.', 'Added skill notes from Claude Code.', 'Added skill edited from Claude Code.', 'Added MCP server files from Codex.'], ['', '', '', '']]);
    state.history.state = 'ready';
    draw();
    assert.deepEqual(undos(), ['Undo', '', '', ''], 'only early, which the band’s Undo doesn’t take back, has its own');
    // Two lines of one kind each have their own ids, so a redraw puts the focus back on the line it was on.
    assert.deepEqual(addedLines().map(line => line.attrs.id), ['take-early', 'take-notes', 'take-edited', 'take-files'].map((id, at) => `setting-sync-everything-added-${at < 3 ? 'skills' : 'mcp'}-${id}`));
    assert.equal(findById(rendered, 'setting-sync-everything-added-skills-take-early-action')?.attrs.title, 'Take early out of Central Knot again: the copies it put in tools go, and each tool it was found in keeps its own');

    // Edit `edited` in its tool once History is ready: it has no Undo left, so its dead line is omitted while live/covered lines stay.
    state.home.skills.library.edited = live('edited', 'v2') as never;
    draw();
    assert.deepEqual(addedLines().map(line => line.attrs.id), ['setting-sync-everything-added-skills-take-early', 'setting-sync-everything-added-skills-take-notes', 'setting-sync-everything-added-mcp-take-files']);
    assert.deepEqual(undos(), ['Undo', '', '']);
    assert.equal(findById(rendered, 'setting-sync-everything-added-skills-take-edited'), undefined);

    // No band, or a band holding no switch-on's Undo: every line whose take-ins offer it has its own outline Undo button; of several, all of them.
    state.home.skills.library.edited = live('edited', 'v1') as never;
    state.home.skills.notices = [oldNotice, { ...notesNotice, items: ['notes', 'edited'], keys: ['notes', 'edited'], histories: ['take-notes', 'take-edited'] }];
    for (const outcome of [undefined, { page: 'settings' as const, band: true, settingsBand: true, text: 'Other Undo.', act: { label: 'Undo', id: 'outcome-undo', run() {} } }]) {
      state.outcome = outcome;
      draw();
      assert.deepEqual(undos(), ['Undo', 'Undo all 2', 'Undo'], `${outcome?.text}`);
      const undoAll = findById(rendered, 'setting-sync-everything-added-skills-take-notes-action');
      assert.deepEqual([
        undoAll?.classList.contains('btn'),
        undoAll?.classList.contains('outline'),
        undoAll?.classList.contains('micro'),
        undoAll?.classList.contains('text-action'),
        undoAll?.attrs.title,
      ], [true, true, true, false, 'Take notes and edited out of Central Knot again: the copies it put in tools go, and each tool they were found in keeps its own']);
    }
  } finally {
    await new Promise(resolve => setImmediate(resolve));
    state.outcome = undefined;
    resetPageData(state.history);
    historyEvents = [];
  }
});

test('A line of two, one changed since: its Undo names the other, Undo notes, and its press sends that one alone', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const live = (key: string, hash: string) => ({ key, name: key, on: true, hash, except: [], versions: [{ hash, at: '2026-11-27T19:00:00Z', from: { how: 'found', harness: 'claude-cli' } }], applied: { 'claude-cli': hash, 'codex-cli': hash } });
  const take = (key: string) => ({ id: `take-${key}`, at: '2026-11-27T19:00:00Z', kind: 'on', of: 'skill', key, item: key, losers: [], orderProved: true, cause: 'sync-everything',
    version: 'v1', winner: { tool: 'claude-cli', hash: 'v1' }, tookFrom: [{ tool: 'claude-cli', hash: 'v1' }], foundIn: ['claude-cli'] }) as HistoryEvent;
  state.outcome = undefined;
  state.dismissed.clear();
  state.home = makeHome({ skills: { ...emptyKind(), library: { notes: live('notes', 'v1'), edited: live('edited', 'v2') },
    notices: [{ kind: 'taken-in', items: ['notes', 'edited'], keys: ['notes', 'edited'], from: ['claude-cli'], history: 'take-notes', histories: ['take-notes', 'take-edited'] }] } });
  historyEvents = [take('notes'), take('edited')];
  state.history.data = historyEvents;
  state.history.state = 'ready';
  draw();
  await settle();
  draw();
  const undo = findById(rendered, 'setting-sync-everything-added-skills-take-notes-action');
  assert.deepEqual([textOf(undo), undo?.attrs.title, undo?.classList.contains('btn'), undo?.classList.contains('outline'), undo?.classList.contains('micro'), undo?.classList.contains('text-action')],
    ['Undo notes', 'Take notes out of Central Knot again: the copies it put in tools go, and each tool it was found in keeps its own', true, true, true, false]);
  undo!.click();
  for (let round = 0; round < 5; round++) await settle();
  assert.deepEqual(undoCalls.at(-1), ['skills', ['take-notes'], '/tmp/fake-settings-home', false, 'added']);
  state.outcome = undefined;
  resetPageData(state.history);
  historyEvents = [];
});

test('An added line’s Undo comes back after a change of home and back, and after a History read that failed: History is read for it again', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const live = { key: 'notes', name: 'notes', on: true, hash: 'v1', except: [], versions: [{ hash: 'v1', at: '2026-11-27T19:00:00Z', from: { how: 'found', harness: 'claude-cli' } }], applied: { 'claude-cli': 'v1', 'codex-cli': 'v1' } };
  const homeA = makeHome({ skills: { ...emptyKind(), library: { notes: live }, notices: [{ kind: 'taken-in', items: ['notes'], keys: ['notes'], from: ['claude-cli'], history: 'take-notes', histories: ['take-notes'] }] } });
  historyEvents = [{ id: 'take-notes', at: '2026-11-27T19:00:00Z', kind: 'on', of: 'skill', key: 'notes', item: 'notes', losers: [], orderProved: true, cause: 'sync-everything',
    version: 'v1', winner: { tool: 'claude-cli', hash: 'v1' }, tookFrom: [{ tool: 'claude-cli', hash: 'v1' }], foundIn: ['claude-cli'] } as HistoryEvent];
  state.dismissed.clear();
  const undo = async () => { draw(); for (let round = 0; round < 3; round++) await settle(); draw(); return textOf(findById(rendered, 'setting-sync-everything-added-skills-take-notes-action')); };
  nextHome = homeA;
  await loadHome('custom');
  state.outcome = undefined;
  assert.equal(await undo(), 'Undo', 'in A, once History is read');
  for (const home of [makeHome({ home: '/tmp/fake-settings-other' }), homeA]) { nextHome = home; await loadHome('custom'); }
  state.outcome = undefined;
  assert.equal(await undo(), 'Undo', 'back in A, its line is read for again');
  historyFails = true;
  await loadHistory();
  historyFails = false;
  assert.equal(await undo(), 'Undo', 'a read that failed is asked again at the next draw');
  state.outcome = undefined;
  resetPageData(state.history);
  historyEvents = [];
});

test('A line of two, the first undone in History: it names the other alone, where it was found, its mark, and the band covers it by that one alone; History is read once for it', async () => {
  const live = (key: string) => ({ key, name: key, on: true, hash: 'v1', except: [], versions: [{ hash: 'v1', at: '2026-11-27T19:00:00Z', from: { how: 'found', harness: 'claude-cli' } }], applied: { 'claude-cli': 'v1', 'codex-cli': 'v1' } });
  const take = (id: string, key: string, tool: 'claude-cli' | 'codex-cli', more: Partial<HistoryEvent> = {}) => ({ id, at: '2026-11-27T19:00:00Z', kind: 'on', of: 'skill', key, item: key, losers: [], cause: 'sync-everything',
    version: 'v1', winner: { tool, hash: 'v1' }, tookFrom: [{ tool, hash: 'v1' }], foundIn: [tool], ...more }) as HistoryEvent;
  state.dismissed.clear();
  state.home = makeHome({
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: { ...emptyKind(), items: [{ key: 'lint', name: 'lint', description: '', copies: {}, except: [], cannot: {}, edited: [] }], library: { deploy: { ...live('deploy'), deleted: { at: '2026-11-27T19:01:00Z' } }, lint: live('lint') },
      notices: [{ kind: 'taken-in', items: ['deploy', 'lint'], keys: ['deploy', 'lint'], from: ['claude-cli', 'codex-cli'], history: 'take-deploy', histories: ['take-deploy', 'take-lint'] }] },
  });
  state.history.data = [{ id: 'sw', at: '2026-11-27T19:00:00Z', kind: 'everything', item: 'Synchronize everything', key: 'home:everything', losers: [], orderProved: true, everything: { ruleOn: true } } as HistoryEvent,
    take('take-deploy', 'deploy', 'claude-cli', { undoneBy: 'gone-deploy' }), take('take-lint', 'lint', 'codex-cli')];
  state.history.state = 'ready';
  state.outcome = { page: 'settings', band: true, settingsBand: true, everythingUndo: 'sw', text: 'The ‘Add found items automatically’ setting is on. Added 2 items.' };
  const reads = historyReads;
  historyEvents = state.history.data!;
  draw();
  draw();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(historyReads - reads, 1, 'a line naming take-ins History wasn’t read for in this visit reads it, once');
  const line = findById(rendered, 'setting-sync-everything-added-skills-take-deploy');
  assert.deepEqual([textOf(line), !!findById(rendered, 'file-skills-lint-take-deploy'), !!findById(line, 'setting-sync-everything-added-skills-take-deploy-action')], ['Added skill lint from Codex.', true, false]);
  state.outcome = undefined;
  draw();
  assert.equal(textOf(findById(rendered, 'setting-sync-everything-added-skills-take-deploy')), 'Added skill lint from Codex.Undo');
  resetPageData(state.history);
  historyEvents = [];
});

test('Synchronize everything marks added items Central Knot holds, opens the file under that line, and drops it when gone', () => {
  const held = (key: string, name = key, deleted = false) => ({ key, name, on: !deleted, hash: `h-${key}`, versions: [], except: [], applied: {}, own: {}, ...(deleted ? { deleted: { at: '2026-11-28T00:00:00Z' } } : {}) });
  const fact = (key: string, name = key) => ({ key, name, description: '', on: key !== 'gone', copies: {}, except: [], cannot: {}, edited: [] });
  state.dismissed.clear();
  state.home = makeHome({
    snapshots: [{ harness: 'claude-cli', skills: [{ folder: 'gone', directory: '/found/gone', realDirectory: '/found/gone', rootLabel: '~/.claude/skills' }] }],
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: {
      ...emptyKind(),
      items: [fact('notes', 'Notes'), fact('lint'), fact('tidy'), fact('gone', 'Gone')],
      library: { notes: held('notes', 'Notes'), lint: held('lint'), tidy: held('tidy'), gone: held('gone', 'Gone', true) },
      notices: [
        { kind: 'taken-in', items: ['Notes', 'Gone'], keys: ['notes', 'gone'], from: ['claude-cli'], history: 'take-1', histories: ['take-1', 'take-gone'] },
        { kind: 'taken-in', items: ['Notes', 'lint', 'tidy'], keys: ['notes', 'lint', 'tidy'], from: ['claude-cli', 'codex-cli'], history: 'take-2', histories: ['take-2', 'take-lint', 'take-tidy'] },
      ],
    },
  });
  draw();
  const kids = () => (findById(rendered, 'setting-sync-everything')?.querySelector('.setting-added')?.children ?? [])
    .filter((child): child is FakeNode => !!child && typeof child === 'object' && 'tag' in child);
  // Held items get marks (by key even when name differs), deleted/found-only gets none, same item on two lines gets distinct ids.
  assert.deepEqual(['file-skills-notes-take-1', 'file-skills-gone-take-1', 'file-skills-notes-take-2', 'file-skills-lint-take-2', 'file-skills-tidy-take-2'].map(id => !!findById(rendered, id)), [true, false, true, true, true]);
  assert.equal(textOf(kids()[0]), 'Added 2 skills from Claude Code: Notes and Gone.');
  const partsOf = (node: unknown): string[] => {
    if (typeof node === 'string') return node ? [node] : [];
    if (!node || typeof node !== 'object') return [];
    const el = node as FakeNode;
    if (el.tag === 'button') return [`[${el.attrs.id}]`];
    const inner = (el.children ?? []).flatMap(partsOf);
    return el.classList.contains('setting-added-name') ? [`(${inner.join('')})`] : inner;
  };
  assert.deepEqual(partsOf(kids()[1].querySelector('.setting-message-text')),
    ['Added 3 skills from Claude Code and Codex: ', '(Notes[file-skills-notes-take-2],)', ' ', '(lint[file-skills-lint-take-2])', ' and ', '(tidy[file-skills-tidy-take-2].)']);
  const addedSpans = kids()[1].querySelectorAll('.setting-added-name');
  assert.deepEqual(addedSpans.map(el => [textOf(el), el.classList.contains('mark-with-punct')]),
    [['Notes,', true], ['lint', false], ['tidy.', true]]);
  findById(rendered, 'file-skills-notes-take-1')!.click();
  assert.deepEqual(kids().map(el => [el.attrs.id, el.classList.contains('file-anchored')]), [['setting-sync-everything-added-skills-take-1', true], ['file-panel-settings', false], ['setting-sync-everything-added-skills-take-2', false]]);
  findById(rendered, 'file-skills-notes-take-2')!.click();
  assert.deepEqual(kids().map(el => [el.attrs.id, el.classList.contains('file-anchored')]), [['setting-sync-everything-added-skills-take-1', false], ['setting-sync-everything-added-skills-take-2', true], ['file-panel-settings', false]]);
  // Clearing notices (and drawing without a home) calls placePanel and drops the open file.
  const savedHome = state.home, savedNotices = savedHome.skills.notices;
  for (const clear of [() => { savedHome.skills.notices = []; }, () => { state.home = undefined; }]) {
    findById(rendered, 'file-skills-lint-take-2')!.click();
    assert.ok(findById(rendered, 'file-panel-settings'), 'clearing case starts with the file open');
    clear();
    draw();
    state.home = savedHome;
    savedHome.skills.notices = savedNotices;
    draw();
    assert.equal(findById(rendered, 'file-panel-settings'), undefined);
  }
});

test('History and Settings share one Keep label and one-sentence shortening warning with icon beside text', () => {
  draw();
  const settingsLabel = textOf(findById(rendered, 'setting-history-title'));
  const control = historyWindowControl() as unknown as FakeNode;
  const historyLabel = textOf(findById(control, 'history-keep-label'));
  assert.equal(historyLabel, 'Keep history for');
  assert.equal(settingsLabel, historyLabel);

  const select = findById(control, 'history-days') as unknown as { onchange?: (event: unknown) => void };
  select.onchange?.({ target: { value: '7' } });
  const withWarn = historyWindowControl() as unknown as FakeNode;
  const question = findById(withWarn, 'setting-history-question');
  assert.ok(question);
  assert.equal(question.classList.contains('notice'), false);
  const body = findNode(question, el => el.classList.contains('setting-confirm-body'));
  assert.ok(body, 'icon and text share a non-wrapping body');
  assert.equal(
    textOf(findById(body, 'history-shorten-text')),
    'In every home, History entries older than 7 days will be removed and can’t be restored.',
  );
  findById(withWarn, 'history-shorten-cancel')?.click();
});

test('a failed Keep save on History keeps prior History and shows a retryable error, and retry succeeds', async () => {
  const keptEvent: HistoryEvent = { id: 'kept-1', at: new Date().toISOString(), key: 'notes', of: 'skill', item: 'notes', kind: 'on', cause: 'switch', losers: [], orderProved: true };
  state.page = 'history';
  state.history.data = [keptEvent];
  state.history.state = 'ready';
  historyEvents = [keptEvent];
  openHistoryWindow();
  setRenderer(() => { rendered = historyWindowControl() as unknown as FakeNode; });
  rendered = historyWindowControl() as unknown as FakeNode;

  saveHistoryImpl = async () => { throw new Error('EACCES: permission denied'); };
  const select = findById(rendered, 'history-days') as unknown as { onchange?: (event: unknown) => void };
  select.onchange?.({ target: { value: '90' } });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(state.history.data, [keptEvent]);
  assert.equal(
    textOf(findById(rendered, 'setting-history-message')),
    'Couldn’t save: Central Knot can’t write its settings file. History is still kept for 30 days. Check the file’s permissions, then try again.',
  );
  assert.equal('disabled' in (findById(rendered, 'history-days')?.attrs ?? {}), false);

  const readsBefore = historyReads;
  saveHistoryImpl = async days => {
    settings.historyDays = days;
    return { settings: { ...settings }, pruned: 'failed' };
  };
  const retrySelect = findById(rendered, 'history-days') as unknown as { onchange?: (event: unknown) => void };
  retrySelect.onchange?.({ target: { value: '7' } });
  findById(rendered, 'history-shorten')?.click();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(settings.historyDays, 7);
  assert.equal(historyReads, readsBefore + 1);
  assert.match(textOf(findById(rendered, 'setting-history-message')), /^Saved, but History before .+ couldn’t be removed\./);
});

test('Settings copy question cards have sibling file marks outside the choice button, open that tool’s copy under the cards with no Read both copies, respect Escape order, and clear on fold close', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const pressEscape = () => {
    const event = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    dispatch('keydown', event);
    return event.defaultPrevented;
  };
  state.page = 'settings';
  state.outcome = undefined;
  resetPageData(state.history);
  state.dismissed.clear();
  applySkillCalls.length = 0;
  fileReads.length = 0;
  setRenderer(draw);
  state.home = makeHome({
    snapshots: waitingSnaps(['review']),
    skills: { ...emptyKind(), items: [waitingFact('review')] },
  });
  draw();

  // Worked example 1: open waiting copy question; sibling marks outside button.version; no Read both copies.
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  const block = findNode(rendered, el => el.classList.contains('compare-block'));
  assert.ok(block, 'copy question is open');
  assert.equal(textOf(rendered).includes('Read both copies'), false, 'no Read both copies on Settings');
  const claudeMark = findById(block, 'file-skills-review-waiting-claude-cli');
  const codexMark = findById(block, 'file-skills-review-waiting-codex-cli');
  const codexChoice = findById(block, 'walk-use-skills-review-codex-cli');
  assert.ok(claudeMark && codexMark && codexChoice, 'each card has a file mark and choice button');
  assert.equal(codexMark.closest('button.version'), null, 'file mark is outside the choice button');

  // Press Codex's mark: opens Codex's copy inside the question with head Codex’s copy, no chooser, nothing chosen.
  codexMark.click();
  await settle();
  const panel = findById(findNode(rendered, el => el.classList.contains('compare-block')), 'file-panel-settings');
  assert.ok(panel, 'panel opens inside the question under the cards');
  assert.deepEqual([
    textOf(findNode(panel, el => el.classList.contains('file-open-now'))),
    !!findNode(panel, el => el.tag === 'select'),
    textOf(findNode(panel, el => el.tag === 'pre')),
    applySkillCalls.length,
  ], ['Codex’s copy', false, 'Found review in codex-cli', 0]);

  // Switch from card mark to row's own mark (has chooser) and back to card mark (no chooser).
  findById(rendered, 'file-skills-review-waiting')!.click();
  await settle();
  assert.equal(!!findNode(findById(rendered, 'file-panel-settings'), el => el.tag === 'select'), true, 'row mark keeps chooser');
  findById(rendered, 'file-skills-review-waiting-codex-cli')!.click();
  await settle();
  assert.equal(!!findNode(findById(rendered, 'file-panel-settings'), el => el.tag === 'select'), false, 'card mark suppresses chooser');

  // Escape closes file first (question stays, focus returns to Codex's mark); second Escape closes question.
  pressEscape();
  assert.deepEqual([
    findById(rendered, 'file-panel-settings'),
    !!findNode(rendered, el => el.classList.contains('compare-block')),
    (document.activeElement as unknown as FakeNode | null)?.attrs.id,
  ], [undefined, true, 'file-skills-review-waiting-codex-cli']);
  pressEscape();
  assert.deepEqual([
    !!findNode(rendered, el => el.classList.contains('compare-block')),
    (document.activeElement as unknown as FakeNode | null)?.attrs.id,
  ], [false, 'setting-waiting-choose-skills-review']);

  // Shutting the fold clears an open card file panel.
  const waitingDetails = () => findById(rendered, 'setting-waiting') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void };
  waitingDetails().ontoggle({ currentTarget: { open: true } });
  findById(rendered, 'setting-waiting-choose-skills-review')!.click();
  findById(rendered, 'file-skills-review-waiting-codex-cli')!.click();
  await settle();
  assert.ok(findById(rendered, 'file-panel-settings'));
  waitingDetails().ontoggle({ currentTarget: { open: false } });
  draw();
  assert.equal(findById(rendered, 'file-panel-settings'), undefined);
});

test('Settings single-item bands (Add, 1-item Undo and Restore) mark their item and open in .bands under the band; 12-item Undo has no mark', async () => {
  const all = (node: unknown, match: (el: FakeNode) => boolean): FakeNode[] => (!node || typeof node !== 'object' ? []
    : [...(match(node as FakeNode) ? [node as FakeNode] : []), ...((node as FakeNode).children ?? []).flatMap(child => all(child, match))]);
  const live = (key: string) => ({ key, name: key, on: true, hash: `h-${key}`, except: [], versions: [], applied: {}, own: {} });
  const fact = (key: string) => ({ key, name: key, description: '', on: true, copies: {}, except: [], cannot: {}, edited: [] });
  state.page = 'settings';
  setRenderer(draw);
  state.home = makeHome({
    sync: { managed: ['claude-cli', 'codex-cli'], present: ['claude-cli', 'codex-cli'], leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, syncEverything: true, caughtUp: [] },
    skills: { ...emptyKind(), items: [fact('notes')], library: { notes: live('notes') } },
  });
  // Example 2a: Add on a removed item notes -> band marks notes and opens its current version in .bands under the band.
  state.outcome = { page: 'settings', items: ['notes'], rows: [{ kind: 'skills', key: 'notes' }], band: true,
    text: 'notes is in Central Knot now, and on in Claude Code and Codex.' };
  draw();
  const addBand = findNode(rendered, el => el.classList.contains('band-done'));
  const addMark = findById(addBand, 'file-skills-notes-band');
  assert.ok(addMark, 'Settings Add band carries the item’s file mark');
  assert.equal(textOf(findNode(addBand, el => el.classList.contains('band-text'))), 'notes is in Central Knot now, and on in Claude Code and Codex.');
  addMark.click();
  await new Promise(resolve => setImmediate(resolve));
  draw();
  const pageKids = () => rendered!.children.filter((child): child is FakeNode => !!child && typeof child === 'object');
  const bandsKids = () => findNode(rendered, el => el.classList.contains('bands'))?.children.filter((child): child is FakeNode => !!child && typeof child === 'object') ?? [];
  const inBands = () => bandsKids().at(-1);
  assert.deepEqual(pageKids().map(el => el.attrs.id ?? el.className), ['bands', 'settings-scroll']);
  assert.deepEqual(bandsKids().map(el => el.attrs.id ?? (el.classList.contains('band-done') ? 'band-done' : el.className)), ['band-done', 'file-panel-settings']);
  assert.equal(findById(findById(rendered, 'settings-scroll'), 'file-panel-settings'), undefined);
  assert.equal(textOf(findNode(inBands(), el => el.tag === 'pre')), 'notes@h-notes body.');
  findById(rendered, 'outcome-dismiss')!.click();
  draw();
  assert.equal(findById(rendered, 'file-panel-settings'), undefined, 'closing the Settings band closes its panel');
  // Example 2b: 1-item Undo takes notes out (tombstone) -> band marks notes and opens its kept version; Restore brings back current version.
  const takeEv: HistoryEvent = { id: 'take-notes', at: '2026-11-28T10:00:00Z', kind: 'on', cause: 'sync-everything', of: 'skill', key: 'notes', item: 'notes', losers: [], orderProved: true };
  const delEv: HistoryEvent = { id: 'gone-notes', at: '2026-11-28T10:01:00Z', kind: 'deleted', of: 'skill', key: 'notes', item: 'notes', losers: [], orderProved: true };
  historyEvents = [takeEv];
  undoAddedImpl = async (_kind, ids, _home, putBack) => {
    const list = ids as string[];
    if (!putBack) {
      if (list.length === 1) {
        (state.home!.skills.library.notes as { deleted?: { at: string } }).deleted = { at: '2026-11-28T10:01:00Z' };
        historyEvents = [{ ...takeEv, undoneBy: 'gone-notes' }, delEv];
      }
      return { results: [], harnessWrites: list.length, reloads: [], undid: list.map(id => ({ id, by: `gone-${id.replace(/^take-/, '')}` })), passed: [] };
    }
    delete (state.home!.skills.library.notes as { deleted?: unknown }).deleted;
    return { results: [], harnessWrites: list.length, reloads: [], undid: list.map(id => ({ id, by: `restored-${id}` })), passed: [] };
  };
  try {
    await undoAdded('skills', new Map([['take-notes', 'notes']]));
    draw();
    assert.deepEqual(state.outcome?.rows, [{ kind: 'skills', key: 'notes' }]);
    const undoBand = findNode(rendered, el => el.classList.contains('band-done'));
    const keptMark = findById(undoBand, 'file-kept-skills-notes-h-notes-band');
    assert.ok(keptMark, '1-item Undo band marks the taken-out item with its kept-version mark');
    keptMark.click();
    await new Promise(resolve => setImmediate(resolve));
    draw();
    assert.deepEqual(pageKids().map(el => el.attrs.id ?? el.className), ['bands', 'settings-scroll']);
    assert.deepEqual(bandsKids().map(el => el.attrs.id ?? (el.classList.contains('band-done') ? 'band-done' : el.className)), ['band-done', 'file-panel-settings']);
    assert.equal(findById(findById(rendered, 'settings-scroll'), 'file-panel-settings'), undefined);
    assert.deepEqual(all(inBands(), el => el.classList.contains('file-open-now')).map(textOf), ['out of Central Knot', 'last version kept']);
    assert.equal(textOf(findNode(inBands(), el => el.tag === 'pre')), 'notes@h-notes body.');
    // Restore puts notes back: old kept panel closes, Restore band gets live mark.
    findById(rendered, 'outcome-undo')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    draw();
    assert.deepEqual(state.outcome?.rows, [{ kind: 'skills', key: 'notes' }]);
    assert.equal(findById(rendered, 'file-panel-settings'), undefined, 'restoring closes the deleted-version panel');
    assert.ok(findById(findNode(rendered, el => el.classList.contains('band-done')), 'file-skills-notes-band'), 'Restore band gets live mark');
    // Example 3: 12-item Undo -> twelve bold names, zero marks in the band.
    const twelve = Array.from({ length: 12 }, (_, at) => [`take-${at}`, `skill-${at}`] as const);
    await undoAdded('skills', new Map(twelve));
    draw();
    const twelveBand = findNode(rendered, el => el.classList.contains('band-done'));
    assert.deepEqual([
      all(twelveBand, el => el.tag === 'strong' && el.classList.contains('item-name')).length,
      all(twelveBand, el => el.classList.contains('row-file-btn')).length,
    ], [12, 0]);
  } finally {
    undoAddedImpl = undefined;
    state.outcome = undefined;
    resetPageData(state.history);
    historyEvents = [];
  }
});

test('Settings Keep session costs (?) uses lowercase turning this off after the semicolon', async () => {
  settings = { ...settings, pluginText: true };
  await loadSettings();
  draw();
  assert.equal(textOf(findById(rendered, 'setting-session-costs-info-card')),
    'Keeps each session’s project, request times, models, token counts and costs in this home’s Central Knot folder. '
    + 'No message text is kept; turning this off saves nothing more, hides the 7-day view and leaves the saved costs in that folder.');
});

test('Read plugin items for Find announcements and failure fallback name plugin items for Find', async () => {
  const savedSet = setPluginTextImpl;
  try {
    settings = { ...settings, pluginText: true };
    await loadSettings();
    draw();
    findById(rendered, 'plugin-text-on')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.said.text, 'Central Knot no longer reads plugin items for Find. What it read is kept.');

    draw();
    findById(rendered, 'plugin-text-on')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.said.text, 'Central Knot reads plugin items for Find from now on.');

    setPluginTextImpl = async () => { throw new Error('disk full'); };
    draw();
    findById(rendered, 'plugin-text-on')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    draw();
    assert.match(textOf(findById(rendered, 'setting-plugin-text-message')), /Plugin items for Find are still read\./);
  } finally {
    setPluginTextImpl = savedSet;
    settings = { ...settings, pluginText: true };
    await loadSettings();
  }
});

test('Combined same-home look without a pass keeps the last instruction facts, and a different home does not', async () => {
  const { setHome } = await import('../src/app.ts');
  const prior = state.home;
  try {
    const scope = { selected: ['codex-cli'], local: [], recovery: { id: 'event-1' } };
    state.home = makeHome({ instructionSeen: 'rev', instructionScope: scope, instructionStatus: 'compare' });
    setHome(makeHome({ instructionSeen: undefined }), { reload: false });
    assert.deepEqual(state.home?.instructionScope, scope);
    assert.equal(state.home?.instructionStatus, 'compare');
    setHome(makeHome({ home: '/tmp/other-fixture' }), { reload: false });
    assert.equal(state.home?.instructionScope, undefined);
  } finally { state.home = prior; }
});

test('Settings Log groups repeated failures, separates search-match pagination from Show all, uses status count, omits misleading cause pill, and resets cleanly', async () => {
  const savedRead = readLogImpl;
  try {
    // 30 repos in Xcode group: 26 match "match-" and 4 are "other-"; plus ambiguous no-access, stack-trace error, and warning.
    const xcodeLines = [
      ...Array.from({ length: 26 }, (_, i) => `2026-12-15T10:00:${String(i).padStart(2, '0')}.000Z plugin text: https://github.com/acme/match-${i}.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/match-${i}.git ref=main step=probe retry_min=10]`),
      ...Array.from({ length: 4 }, (_, i) => `2026-12-15T10:01:${String(i).padStart(2, '0')}.000Z plugin text: https://github.com/acme/other-${i}.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/other-${i}.git ref=main step=probe retry_min=10]`),
    ];
    const allLines = [
      ...xcodeLines,
      '2026-12-15T10:01:10.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access, or no repository there: the server doesn’t say which. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe]',
      '2026-12-15T10:01:30.000Z request sync:apply failed: Error: ENOENT',
      '    at applySkills (/app/dist/main.cjs:12:3)',
      '2026-12-15T10:02:00.000Z plugin updates: stopped: Automatic sync is off.',
      '2026-12-15T10:12:00.000Z plugin text: recovered https://github.com/acme/match-0.git at main: read 1 of 1 plugin. [ck op=plugin-text status=recovered repo=https://github.com/acme/match-0.git ref=main read=1 of=1 plugins=a]',
      ...Array.from({ length: 220 }, (_, i) => `2026-12-15T10:13:${String(i % 60).padStart(2, '0')}.000Z plugin text: https://github.com/ok/repo-${i}.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/ok/repo-${i}.git ref=main read=1 of=1 plugins=p]`),
    ];
    readLogImpl = async count => ({
      lines: allLines.slice(-count),
      earlier: Math.max(0, allLines.length - count),
      analysis: analyzeLog(allLines),
    });

    draw();
    findById(rendered, 'show-log')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));

    // Opens in Summary mode with all 4 groups discoverable despite 220 trailing success lines.
    assert.equal(findById(rendered, 'log-view-summary')?.attrs['aria-pressed'], 'true');
    assert.equal(findById(rendered, 'log-text'), undefined);
    const groupsEl = findById(rendered, 'log-groups');
    assert.ok(groupsEl);
    assert.equal(groupsEl.children.length, 4);
    assert.match(textOf(findById(rendered, 'log-window-note')), /Analyzed all 255 lines/);
    // Card .log-op pill stays neutral ("plugin text") and never prints misleading "no access" code slug.
    const noAccessCard = groupsEl.children.find(c => textOf(c).includes('No access, or no repository there'))!;
    assert.equal(textOf(findNode(noAccessCard, el => el.classList.contains('log-op'))), 'plugin text');
    // Closed toggle omits dangling aria-controls.
    const firstToggle = findNode(groupsEl, el => el.id.startsWith('log-group-toggle-'))!;
    assert.equal(firstToggle.attrs['aria-controls'], undefined);

    // Searching "match-" matches 26 of 30 repos, updates role="status" #log-find-count, and paginates at 25.
    const findEl = findById(rendered, 'log-find') as FakeNode & { oninput?: (event: unknown) => void };
    findEl.oninput?.({ target: { value: 'match-' } });
    assert.equal(findById(rendered, 'log-groups')?.children.length, 1);
    assert.equal(textOf(findById(rendered, 'log-find-count')), '1 of 4');
    assert.equal(findById(rendered, 'log-find-count')?.attrs.role, 'status');
    const moreBtn = findNode(findById(rendered, 'log-groups'), el => el.id.startsWith('log-group-more-'))!;
    const groupId = moreBtn.id.slice('log-group-more-'.length);
    assert.equal(textOf(moreBtn), 'Show all 26 matches');
    assert.equal(textOf(findById(rendered, `log-group-all-${groupId}`)), 'Show all 30 repositories');

    // Clicking "Show all 26" reveals ALL 26 matching repos (NOT the 4 unmatched "other-" repos!) and focuses row 26.
    moreBtn.click();
    const after26 = textOf(findById(rendered, 'log-groups'));
    assert.match(after26, /acme\/match-0/);
    assert.doesNotMatch(after26, /acme\/other-0/);
    assert.equal(findById(rendered, `log-repo-${groupId}-25`)?.focused, 1);

    // Clicking "Show all 30" then reveals all 30 repos (including other-0) and moves focus to #log-group-toggle-<id>.
    findById(rendered, `log-group-all-${groupId}`)!.click();
    assert.match(textOf(findById(rendered, 'log-groups')), /acme\/other-0/);
    assert.equal(findById(rendered, `log-group-toggle-${groupId}`)?.focused, 1);

    // Collapse while still searching, then clear search -> group stays collapsed (no pop-open quirk).
    findById(rendered, `log-group-toggle-${groupId}`)!.click();
    findById(rendered, 'log-find-clear')!.click();
    assert.equal(findById(rendered, `log-group-body-${groupId}`), undefined);
    assert.equal(findById(rendered, 'log-groups')?.children.length, 4);

    // Refresh keeps active filters and mode.
    const st = findById(rendered, 'log-filter-status') as FakeNode & { onchange?: (event: unknown) => void };
    st.onchange?.({ target: { value: 'logged' } });
    assert.equal(findById(rendered, 'log-groups')?.children.length, 2);
    assert.equal(textOf(findById(rendered, 'log-find-count')), '2 of 4');
    findById(rendered, 'log-refresh')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'log-groups')?.children.length, 2);

    // Warning severity + Resolved status triggers empty filter state with Clear filters.
    const sev = findById(rendered, 'log-filter-severity') as FakeNode & { onchange?: (event: unknown) => void };
    sev.onchange?.({ target: { value: 'warning' } });
    assert.equal(findById(rendered, 'log-groups')?.children.length, 1);
    (findById(rendered, 'log-filter-status') as FakeNode & { onchange?: (event: unknown) => void }).onchange?.({ target: { value: 'resolved' } });
    assert.ok(findById(rendered, 'log-clear-filters'));
    findById(rendered, 'log-clear-filters')!.click();
    assert.equal(findById(rendered, 'log-groups')?.children.length, 4);

    // Non-repo stack-trace group expands with selectable detail <pre id="log-group-detail-...">.
    const detailToggle = findNode(findById(rendered, 'log-groups'), el => el.id.startsWith('log-group-toggle-') && textOf(el).includes('details'))!;
    detailToggle.click();
    const detailPre = findNode(findById(rendered, 'log-groups'), el => el.id.startsWith('log-group-detail-'));
    assert.ok(detailPre && textOf(detailPre).includes('applySkills'));

    // Switch to Raw log shows last 200 lines and Show 55 earlier lines.
    findById(rendered, 'log-view-raw')!.click();
    assert.equal(findById(rendered, 'log-view-raw')?.attrs['aria-pressed'], 'true');
    assert.ok(findById(rendered, 'log-text'));
    assert.equal(textOf(findById(rendered, 'log-earlier')), 'Show 55 earlier lines');

    // Hide log resets mode, filters and expand state on re-open.
    findById(rendered, 'log-foot-show-log')!.click();
    assert.equal(findById(rendered, 'setting-log-lines'), undefined);
    findById(rendered, 'show-log')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'log-view-summary')?.attrs['aria-pressed'], 'true');
    assert.equal(textOf(findById(rendered, 'log-find-count')), '');
    assert.equal(findById(rendered, `log-group-body-${groupId}`), undefined);

    // Failed async Refresh does NOT steal focus if focus moved outside the log while readLog was pending!
    let rejectSlow!: (err: Error) => void;
    readLogImpl = () => new Promise<LogTail>((_, reject) => { rejectSlow = reject; });
    findById(rendered, 'log-refresh')!.focus();
    findById(rendered, 'log-refresh')!.click();
    findById(rendered, 'history-days')!.focus();
    rejectSlow(new Error('EACCES'));
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'setting-log-lines'), undefined);
    assert.equal(findById(rendered, 'show-log')?.focused, 0);

    // Re-open, then failed Refresh while focus stays inside the log returns focus to #show-log.
    readLogImpl = async count => ({ lines: allLines.slice(-count), earlier: Math.max(0, allLines.length - count), analysis: analyzeLog(allLines) });
    findById(rendered, 'show-log')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    findById(rendered, 'log-refresh')!.focus();
    readLogImpl = async () => { throw new Error('EACCES'); };
    findById(rendered, 'log-refresh')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'setting-log-lines'), undefined);
    assert.equal(findById(rendered, 'show-log')?.focused, 1);

    // Late readLog resolution after Hide log is ignored.
    let resolveLate!: (tail: LogTail) => void;
    readLogImpl = () => new Promise<LogTail>(resolve => { resolveLate = resolve; });
    findById(rendered, 'show-log')!.click();
    openSettings();
    resolveLate({ lines: allLines.slice(-200), earlier: 55, analysis: analyzeLog(allLines) });
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'setting-log-lines'), undefined);

    // Info-only log omits filter toolbar and offers #log-empty-raw.
    const infoOnly = ['2026-12-15T10:00:00.000Z window created', '2026-12-15T10:00:01.000Z page loaded'];
    readLogImpl = async () => ({ lines: infoOnly, earlier: 0, analysis: analyzeLog(infoOnly) });
    findById(rendered, 'show-log')!.click();
    for (let round = 0; round < 5; round++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(findById(rendered, 'log-find'), undefined);
    assert.ok(findById(rendered, 'log-empty-raw'));
    findById(rendered, 'log-empty-raw')!.click();
    assert.ok(findById(rendered, 'log-text'));
    findById(rendered, 'log-foot-show-log')!.click();
  } finally {
    readLogImpl = savedRead;
  }
});
