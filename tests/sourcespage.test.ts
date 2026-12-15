// Library sources page (sourcespage.ts): row and band Turn on (matching the Library's click, live state at the press, exact Undo),
// waiting band and three-line info card, per-row Sync (?), mixed Add/Sync bands, profile-end forecast, mixed-case keys, and each
// line's and the Add band's file mark (Central Knot's own text of an item it holds, opened inside that line or under the band;
// none on one coming in or one Central Knot has a different item for).
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentToolFile, agentVersion, applyAgents, agentsView, restoreAgent } from '../src/agents.ts';
import { readHistory } from '../src/history.ts';
import type { ItemKind } from '../src/library.ts';
import { libraryEntry } from '../src/historyactions.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import { applySkills, restoreSkill, skillsView, skillVersionFile } from '../src/skills.ts';
import { addSource, checkSource, compareItem, createSourceUndo, lookItemFile, previewSource, removeSource, restoreSource, rowClick, SOURCE_RESTORE_GONE, sourcesView } from '../src/sources.ts';
import type { Change, FileRead, HarnessId, HomeView, InstalledPlugin, Profile, SourceCompare, SourceName, SourcePreview, SourceResult, SourceRowClick, SourcesView, SourceView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';
import { everywhere, folderOf, put, sandbox, skillText, type Box } from './skillclicks.ts';
import { repository, standInHosts } from './sourcerepo.ts';

const hosts = await standInHosts();
test.after(() => hosts.cleanup());

let rendered: FakeNode | undefined;
let boxNow: Box | undefined;
let extraHome: Partial<HomeView> = {};
let patchSkills: ((skills: HomeView['skills']) => HomeView['skills']) | undefined;
let pluginCalls: unknown[][] = [];
let sourcesNow: SourcesView | undefined;
let lookFileHook: ((home: string, token: string, kind: string, key: string, file?: string) => Promise<FileRead | null>) | undefined;
let addSourceHook: ((token: string) => Promise<SourceResult>) | undefined;
let previewSourceHook: ((link: string) => Promise<SourcePreview>) | undefined;
let compareHook: ((file?: string) => Promise<SourceCompare | null>) | undefined;
let sourcesHook: (() => Promise<SourcesView | null>) | undefined;

async function readBoxHome(box: Box): Promise<HomeView> {
  const [rawSkills, agents, mcp] = await Promise.all([
    skillsView(box.context, box.tools),
    agentsView(box.context, box.tools),
    serversView(box.context, box.tools),
  ]);
  const skills = patchSkills ? patchSkills(rawSkills) : rawSkills;
  return {
    home: box.home, mode: 'custom', label: 'Test home', readId: 1, syncOn: true, practice: false,
    snapshots: box.tools.map(harness => ({ harness, root: box.home, discovery: 'found', detection: 'Installed', probe: { version: '1.0', detail: '' }, skills: [], issues: [] })),
    sync: { managed: box.tools, present: box.tools, leftOut: [], access: { allowed: true, reason: '' }, gate: { state: 'ready' }, syncEverything: false, caughtUp: [] },
    skills, agents, mcp, pluginItems: [], profiles: { profiles: [], plugins: [] },
    ...extraHome,
  } as unknown as HomeView;
}

let refreshHook: (() => Promise<HomeView | null>) | undefined;
let lookHook: (() => Promise<HomeView | null>) | undefined;
let removeSourceHook: ((id: string, home: string) => Promise<SourceResult>) | undefined;
let restoreSourceHook: ((token: string, home: string, run: () => Promise<SourceResult>) => Promise<SourceResult>) | undefined;
let refreshCount = 0;
let lookCount = 0;
let applyCount = 0;
const sourceUndo = createSourceUndo();
let lastUndoToken: string | undefined;
const sourceElsewhere = { stopped: 'The home on screen is not the one open. Nothing was written. Read it again.', reloads: [], view: null };

const api = {
  sources: async () => (sourcesHook ? sourcesHook() : boxNow ? sourcesView(boxNow.context, boxNow.tools) : sourcesNow ?? null),
  refresh: async () => { refreshCount++; return refreshHook ? refreshHook() : boxNow ? readBoxHome(boxNow) : state.home; },
  look: async () => { lookCount++; return lookHook ? lookHook() : boxNow ? readBoxHome(boxNow) : state.home; },
  applySkills: async (changes: Change[]) => { applyCount++; return applySkills(boxNow!.context, boxNow!.tools, changes); },
  skillVersionFile: async (key: string, hash: string, file: string) => skillVersionFile(boxNow!.context, key, hash, file),
  agentVersion: async (key: string, hash: string) => agentVersion(boxNow!.context, key, hash),
  agentFile: async (home: string, key: string, tool: HarnessId) => agentToolFile(boxNow!.context, boxNow!.tools, home, key, tool),
  applyAgents: async (changes: Change[]) => applyAgents(boxNow!.context, boxNow!.tools, changes),
  applyServers: async (changes: Change[]) => applyServers(boxNow!.context, boxNow!.tools, changes),
  setPluginSkill: async (...args: unknown[]) => {
    pluginCalls.push(args);
    return { reports: [{ tool: args[4] as HarnessId, outcome: (args[5] ? 'skill-on' : 'skill-off') as 'skill-on' | 'skill-off', changed: true, message: 'Switched.', runs: [] }] };
  },
  previewSource: async (link: string) => (previewSourceHook ? previewSourceHook(link) : previewSource(boxNow!.context, boxNow!.tools, link)),
  lookItemFile: async (home: string, token: string, kind: string, key: string, file?: string) => (lookFileHook ? lookFileHook(home, token, kind, key, file) : (await lookItemFile(boxNow!.context, token, kind, key, file)) ?? null),
  addSource: async (token: string) => (addSourceHook ? addSourceHook(token) : addSource(boxNow!.context, boxNow!.tools, token)),
  removeSource: async (id: string, home: string): Promise<SourceResult> => {
    if (removeSourceHook) return removeSourceHook(id, home);
    if (home !== boxNow?.home) return sourceElsewhere;
    const { removed, ...result } = await removeSource(boxNow.context, boxNow.tools, id);
    if (!removed) return result;
    lastUndoToken = sourceUndo.remember(home, removed);
    return { ...result, undoToken: lastUndoToken };
  },
  restoreSource: async (token: string, home: string): Promise<SourceResult> => {
    const run = async (): Promise<SourceResult> => (home === boxNow?.home && typeof token === 'string'
      ? sourceUndo.restore(token, home, () => boxNow?.home, (saved, stillValid) => restoreSource(boxNow!.context, async () => boxNow!.tools, saved, work => work(), stillValid))
      : sourceElsewhere);
    return restoreSourceHook ? restoreSourceHook(token, home, run) : run();
  },
  checkSource: async (id: string) => checkSource(boxNow!.context, async () => boxNow!.tools, id, work => work()),
  rowClick: async (id: string, kind: ItemKind, key: string, click: SourceRowClick) => rowClick(boxNow!.context, boxNow!.tools, id, kind, key, click),
  compareSourceItem: async (home: string, id: string, kind: ItemKind, key: string, file?: string) =>
    (compareHook ? compareHook(file) : compareItem(boxNow!.context, async () => boxNow!.tools, home, id, kind, key, file)),
  history: async () => ({ events: boxNow ? await readHistory(boxNow.context) : [], days: 30 }),
  restore: async (id: string) => {
    const events = await readHistory(boxNow!.context);
    const entry = events.find(event => event.id === id);
    const kind = entry && libraryEntry(entry)?.kind;
    if (kind === 'agents') return restoreAgent(boxNow!.context, boxNow!.tools, id);
    if (kind === 'mcp') return restoreServer(boxNow!.context, boxNow!.tools, id);
    return restoreSkill(boxNow!.context, boxNow!.tools, id);
  },
  getSettings: async () => ({ historyDays: 30 }),
  onWindowShown() {},
  onSyncRequest() {},
  onNavigate() {},
  onSettingsChanged() {},
  onSessionCostsChanged() {},
  onSyncChanged() {},
  onSaid() {},
  onProfileSwitched() {},
  onPluginUpdatesChanged() {},
};

const { dispatch } = installDom(api, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });

const { readAgain, setRenderer, state } = await import('../src/app.ts');
const { clickList, drop, endRun } = await import('../src/clicklist.ts');
const { libraryTable } = await import('../src/matrix.ts');
const { forgetSourcePrompts, loadSources, sources, sourcesPage, whatItDid } = await import('../src/sourcespage.ts');

const draw = () => { rendered = (state.page === 'library' ? libraryTable() : sourcesPage()) as unknown as FakeNode; };
setRenderer(draw);

const flush = async () => {
  const deadline = Date.now() + 15_000;
  for (let i = 0; i < 3 || state.busy || clickList.running; i++) {
    if (Date.now() >= deadline) assert.fail(`flush timed out while ${state.busy ? `busy (${state.busy})` : 'clickList.running'}`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};
// flush waits only for state.busy and clickList.running; file and Compare reads set neither, so wait until the drawn panel no longer says Reading….
const waitForPanel = async (panelId = 'file-panel-sources') => {
  if (!findById(rendered, panelId)) assert.fail(`${panelId} is not drawn`);
  const deadline = Date.now() + 15_000;
  while (/Reading…/.test(textOf(findById(rendered, panelId)))) {
    if (Date.now() >= deadline) assert.fail(`${panelId} timed out while Reading…`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

const allNodes = (node: unknown, match: (el: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && match(el)) out.push(el);
  for (const child of el.children ?? []) allNodes(child, match, out);
  return out;
};

async function openOnBox(box: Box, extra: Partial<HomeView> = {}, onSkills?: (skills: HomeView['skills']) => HomeView['skills']) {
  boxNow = box;
  extraHome = extra;
  patchSkills = onSkills;
  pluginCalls = [];
  sourcesNow = undefined;
  lookFileHook = undefined;
  addSourceHook = undefined;
  previewSourceHook = undefined;
  compareHook = undefined;
  sourcesHook = undefined;
  lookHook = undefined;
  removeSourceHook = undefined;
  restoreSourceHook = undefined;
  refreshCount = 0;
  lookCount = 0;
  sourceUndo.clear();
  lastUndoToken = undefined;
  drop(() => true);
  endRun();
  state.page = 'sources';
  state.libraryKind = 'all';
  state.outcome = undefined;
  state.busy = undefined;
  state.home = await readBoxHome(box);
  sources.view = await sourcesView(box.context, box.tools);
  sources.preview = undefined;
  sources.confirmRemove = undefined;
  sources.problem = undefined;
  draw();
}

async function addViaPage(box: Box, link: string) {
  const look = await previewSource(box.context, box.tools, link);
  assert.ok('token' in look && !look.refused, `preview failed: ${'refused' in look ? look.refused : ''}`);
  sources.preview = look;
  draw();
  findById(rendered, 'source-add')!.click();
  await flush();
}

const sourceViewOf = (id: string, link: string, names: SourceName[]): SourceView => ({
  id, link, repository: link, ref: 'main', folder: '', commit: 'abcdef1234567', commitAt: '2026-11-26T10:00:00Z',
  addedAt: '2026-11-26T10:00:00Z', readAt: '2026-11-26T10:00:00Z', holds: 'items', names,
});

const kitFiles = {
  'notes/SKILL.md': skillText('Take notes.', 'notes'),
  'agents/reviewer.md': '---\nname: reviewer\ndescription: Reviews code.\ntools: Read, Grep\n---\n\nYou review code.\n',
  '.mcp.json': `${JSON.stringify({ mcpServers: { relay: { command: 'relay-mcp', env: { A: '1' } } } }, null, 2)}\n`,
};

test('Turn it on on Library sources matches the Library switch by making the same disk writes and enabling a disabled plugin item', async () => {
  const repo = await repository(hosts, 'https://github.com/team/plugin-match');
  await repo.commit({ 'SKILL.md': skillText('Take notes.', 'notes') }, '2026-11-01T10:00:00Z');
  const pluginItems: InstalledPlugin[] = [{
    tool: 'copilot-cli', source: '/market', marketName: 'team', plugin: 'kit', off: false,
    skillsOff: ['notes'], listed: true,
    items: [{ kind: 'skill', name: 'notes', description: '' }],
  }];
  const withPlugin = (s: HomeView['skills']): HomeView['skills'] => ({
    ...s,
    items: s.items.map(fact => (fact.key === 'notes'
      ? { ...fact, plugin: { 'copilot-cli': { plugin: 'kit', marketplace: 'team', off: true as const } } } : fact)),
  });
  const fromSources = await sandbox(), fromLibrary = await sandbox();
  try {
    for (const box of [fromSources, fromLibrary]) {
      const look = await previewSource(box.context, box.tools, 'https://github.com/team/plugin-match');
      assert.ok('token' in look);
      await addSource(box.context, box.tools, look.token);
    }
    await openOnBox(fromSources, { pluginItems }, withPlugin);
    const sid = sources.view!.sources[0]!.id;
    findById(rendered, `source-switch-${sid}-skill-notes`)!.click();
    await flush();
    const sourcesPlugins = pluginCalls.map(call => call.slice(0, 6));
    const sourcesDisk = await everywhere(fromSources, 'notes');

    await openOnBox(fromLibrary, { pluginItems }, withPlugin);
    state.page = 'library';
    draw();
    findById(rendered, 'switch-skills-notes')!.click();
    await flush();
    const libraryPlugins = pluginCalls.map(call => call.slice(0, 6));
    const libraryDisk = await everywhere(fromLibrary, 'notes');

    assert.equal(sourcesPlugins.length, 1, 'Sources row Turn it on turns on the matching disabled plugin skill in Copilot CLI');
    assert.deepEqual(sourcesPlugins, libraryPlugins, 'Sources row Turn it on and the Library switch make the exact same plugin switch calls');
    assert.deepEqual(sourcesDisk, libraryDisk, 'Sources row Turn it on and the Library switch make the exact same disk writes');
    assert.ok(existsSync(join(folderOf(fromSources, 'claude-cli', 'notes'), 'SKILL.md')));

    const multiBox = await sandbox();
    try {
      const kitRepo = await repository(hosts, 'https://github.com/team/plugin-match-multi');
      await kitRepo.commit(kitFiles, '2026-11-01T10:00:00Z');
      await openOnBox(multiBox, { pluginItems }, withPlugin);
      await addViaPage(multiBox, 'https://github.com/team/plugin-match-multi');
      findById(rendered, 'source-turn-made-on')!.click();
      await flush();
      assert.deepEqual(pluginCalls.map(call => call.slice(0, 6)), libraryPlugins, 'Sources band Turn them on also makes the same plugin switch call');
    } finally { await multiBox.cleanup(); }
  } finally {
    await fromSources.cleanup();
    await fromLibrary.cleanup();
  }
});

test('Band Turn them on skips an item turned on meanwhile without reporting a stale-page error', async () => {
  const repo = await repository(hosts, 'https://github.com/team/kit-already-on');
  await repo.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/kit-already-on');

    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    findById(rendered, 'source-turn-made-on')!.click();
    await flush();

    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(state.outcome?.warn, false, `unexpected warning: ${text}`);
    assert.doesNotMatch(text, /changed since the page was read/);
    assert.match(text, /reviewer and relay/);
    assert.match(text, /1 was already on\./);
    assert.ok(existsSync(join(box.home, '.claude/agents/reviewer.md')));
  } finally { await box.cleanup(); }
});

test('Band Turn them on leaves out an item deleted meanwhile even when a tool holds its own copy of that key', async () => {
  const repo = await repository(hosts, 'https://github.com/team/kit-deleted');
  await repo.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/kit-deleted');

    // Delete notes from Central Knot and place a tool's own copy of notes in Claude Code.
    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My own copy.', 'notes') }, [], 'notes');
    const before = await everywhere(box, 'notes');

    findById(rendered, 'source-turn-made-on')!.click();
    await flush();

    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    const view = await skillsView(box.context, box.tools);
    assert.equal(view.library.notes?.deleted !== undefined, true, 'deleted skill must not be taken in from the tool copy');
    assert.deepEqual(await everywhere(box, 'notes'), before, 'tool’s own copy stays untouched and is not copied to other tools');
    assert.equal(before['copilot-cli'], undefined);
    assert.equal(before['codex-cli'], undefined);
    assert.match(text, /reviewer and relay/);
    assert.match(text, /notes: no longer in Central Knot/);
    assert.ok(existsSync(join(box.home, '.claude/agents/reviewer.md')));
  } finally { await box.cleanup(); }
});

test('Band Turn them on does not turn on an item replaced meanwhile by another source’s item of the same name', async () => {
  const repoA = await repository(hosts, 'https://github.com/team/kit-src-a');
  await repoA.commit(kitFiles, '2026-11-01T10:00:00Z');
  const repoB = await repository(hosts, 'https://github.com/team/kit-src-b');
  await repoB.commit({ 'SKILL.md': skillText('Other source notes.', 'notes') }, '2026-11-01T11:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/kit-src-a');

    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    const lookB = await previewSource(box.context, box.tools, 'https://github.com/team/kit-src-b');
    assert.ok('token' in lookB);
    await addSource(box.context, box.tools, lookB.token);
    const sourceB = (await sourcesView(box.context, box.tools)).sources.find(source => source.link.includes('kit-src-b'))!;
    await rowClick(box.context, box.tools, sourceB.id, 'skill', 'notes', 'bringBack');

    findById(rendered, 'source-turn-made-on')!.click();
    await flush();

    const view = await skillsView(box.context, box.tools);
    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(view.library.notes?.source, sourceB.id);
    assert.equal(view.library.notes?.on, false, 'other source’s Off item must stay Off');
    assert.match(text, /notes: now from another source/);
    assert.ok(existsSync(join(box.home, '.claude/agents/reviewer.md')));
  } finally { await box.cleanup(); }
});

async function setupUndoBatch(slug: string, extra: Partial<HomeView> = {}, onSkills?: (skills: HomeView['skills']) => HomeView['skills']) {
  const repo = await repository(hosts, `https://github.com/team/${slug}`);
  await repo.commit({
    'notes/SKILL.md': skillText('Take notes.', 'notes'),
    'spare/SKILL.md': skillText('Spare notes.', 'spare'),
    'agents/reviewer.md': kitFiles['agents/reviewer.md'],
  }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  await openOnBox(box, extra, onSkills);
  await addViaPage(box, `https://github.com/team/${slug}`);
  findById(rendered, 'source-turn-made-on')!.click();
  await flush();
  return box;
}

test('Undo of Turn them on leaves an item turned off and on again by hand and still turns off siblings of the same kind and other kinds', async () => {
  const box = await setupUndoBatch('kit-undo-hand');
  try {
    // Turn notes off and back on again by hand before clicking Undo.
    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [] }]);
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);

    findById(rendered, 'outcome-undo')!.click();
    await flush();

    const skills = await skillsView(box.context, box.tools);
    const agents = await agentsView(box.context, box.tools);
    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(skills.library.notes?.on, true, 'item toggled off and on by hand stays On');
    assert.equal(skills.library.spare?.on, false, 'same-kind sibling still as left turns Off');
    assert.equal(agents.library.reviewer?.on, false, 'other-kind item still as left turns Off');
    assert.match(text, /Left as it is: notes/);
  } finally { await box.cleanup(); }
});

test('Undo of Turn them on does not stop at an item already off and still turns off same-kind and other-kind siblings', async () => {
  const box = await setupUndoBatch('kit-undo-off');
  try {
    await applySkills(box.context, box.tools, [{ key: 'spare', on: false, except: [] }]);

    findById(rendered, 'outcome-undo')!.click();
    await flush();

    const skills = await skillsView(box.context, box.tools);
    const agents = await agentsView(box.context, box.tools);
    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(skills.library.notes?.on, false, 'same-kind sibling still on turns Off even though spare was already Off');
    assert.equal(skills.library.spare?.on, false);
    assert.equal(agents.library.reviewer?.on, false);
    assert.match(text, /Left as it is: spare/);
  } finally { await box.cleanup(); }
});

test('Add band states the kinds covered, caps long lists, and forecasts an ended profile before the press', async () => {
  const repo = await repository(hosts, 'https://github.com/team/kit-kinds');
  await repo.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Kept.', 'kept') }, [], 'kept');
    await applySkills(box.context, box.tools, [{ key: 'kept', on: true, except: [] }]);
    const everyday: Profile = { id: 'p1', name: 'Everyday', items: ['skill:kept'], switchesPluginItems: true };
    await openOnBox(box, { profiles: { profiles: [everyday], plugins: [] } });

    await addViaPage(box, 'https://github.com/team/kit-kinds');
    const bandText = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(bandText, 'Added github.com/team/kit-kinds. 1 skill, 1 agent and 1 MCP server (notes, reviewer and relay) are in Central Knot. All 3 are off.');
    assert.equal(findById(rendered, 'source-turn-made-profile'), undefined, 'no visible profile-stop beside Turn them on');
    const bandBtn = findById(rendered, 'source-turn-made-on')! as FakeNode & { onmouseenter?: (e: unknown) => void; onfocus?: (e: unknown) => void };
    bandBtn.onmouseenter?.({ currentTarget: bandBtn });
    assert.match(bandBtn.attrs.title ?? '', /Everyday stays saved but stops being the profile in use\./);
    bandBtn.onfocus?.({ currentTarget: bandBtn });
    assert.equal(bandBtn.attrs['aria-description'], 'Everyday stays saved but stops being the profile in use.');
    // Everyday the one last switched to (ProfilesView `last`): hover/focus says what every place will then call it.
    state.home!.profiles = { ...state.home!.profiles, last: 'p1' };
    draw();
    assert.equal(findById(rendered, 'source-turn-made-profile'), undefined);
    const bandBtnChanged = findById(rendered, 'source-turn-made-on')! as FakeNode & { onfocus?: (e: unknown) => void };
    bandBtnChanged.onfocus?.({ currentTarget: bandBtnChanged });
    assert.equal(bandBtnChanged.attrs['aria-description'], 'The status bar will say Everyday · changed.');
    state.home!.profiles = { ...state.home!.profiles, last: undefined };
    draw();

    const sid = sources.view!.sources[0]!.id;
    const rowBtn = findById(rendered, `source-switch-${sid}-skill-notes`)! as FakeNode & { onfocus?: (e: unknown) => void };
    rowBtn.onfocus?.({ currentTarget: rowBtn });
    assert.match(rowBtn.attrs['aria-description'] ?? '', /Everyday stays saved but stops being the profile in use\./);

    const many = whatItDid({
      sourced: [
        { kind: 'skill', key: 'a', name: 'a', answer: 'make', written: [], removed: [] },
        { kind: 'skill', key: 'b', name: 'b', answer: 'make', written: [], removed: [] },
        { kind: 'skill', key: 'c', name: 'c', answer: 'make', written: [], removed: [] },
        { kind: 'skill', key: 'd', name: 'd', answer: 'make', written: [], removed: [] },
        { kind: 'skill', key: 'e', name: 'e', answer: 'make', written: [], removed: [] },
        { kind: 'agent', key: 'rev', name: 'rev', answer: 'make', written: [], removed: [] },
      ],
    }, 'github.com/team/many');
    assert.equal(many.text, '5 skills and 1 agent (a, b, c and 3 more) are in Central Knot. All 6 are off.');
  } finally { await box.cleanup(); }
});

test('Add of one item leaves Turn it on and Open in the Library to its card, keeping the band’s file mark; Add of several keeps Turn them on', async () => {
  const lone = await repository(hosts, 'https://github.com/team/lone');
  await lone.commit({ 'deslop/SKILL.md': skillText('Remove slop.', 'deslop') }, '2026-11-01T10:00:00Z');
  const kit = await repository(hosts, 'https://github.com/team/kit-band');
  await kit.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/lone');
    const loneId = sources.view!.sources[0]!.id;
    assert.match(textOf(findNode(rendered, el => el.className.includes('band-text'))), /^Added github\.com\/team\/lone\. The skill deslop.* is in Central Knot\. It is off\.$/);
    assert.deepEqual([findById(rendered, 'source-turn-made-on'), findById(rendered, 'source-open-library')], [undefined, undefined],
      'the band repeats neither of the card’s buttons');
    assert.ok(findById(rendered, 'file-skills-deslop-band'), 'the band keeps deslop’s file mark');
    const loneSwitch = findById(rendered, `source-switch-${loneId}-skill-deslop`);
    assert.equal(loneSwitch?.attrs.role, 'switch');
    assert.equal(loneSwitch?.attrs['aria-checked'], 'false');
    const openLibBtn = findById(rendered, `source-library-${loneId}`)!;
    const removeBtn = findById(rendered, `source-remove-${loneId}`)!;
    assert.equal(textOf(openLibBtn), 'Open in the Library');
    assert.equal(openLibBtn.classList.contains('link') && openLibBtn.classList.contains('small'), true, 'Open in the Library uses .btn.link.small');
    assert.equal(removeBtn.classList.contains('outline') && removeBtn.classList.contains('small'), true, 'Remove… uses .btn.outline.small');

    await addViaPage(box, 'https://github.com/team/kit-band');
    const kitId = sources.view!.sources.find(source => source.link === 'https://github.com/team/kit-band')!.id;
    assert.equal(textOf(findById(rendered, 'source-turn-made-on')), 'Turn them on', 'several items keep one grouped Turn them on');
    assert.equal(findById(rendered, 'source-open-library'), undefined);
    assert.equal(textOf(findById(rendered, `source-library-${kitId}`)), 'Open in the Library');
  } finally { await box.cleanup(); }
});

test('A mixed Sync names the new item on its Turn button, uses Open in the Library everywhere, and drops the misplaced trailing History link', async () => {
  const repo = await repository(hosts, 'https://github.com/team/mixed-sync');
  await repo.commit({ 'deslop/SKILL.md': skillText('One.', 'deslop') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/mixed-sync');
    await applySkills(box.context, box.tools, [{ key: 'deslop', on: true, except: [] }]);
    await openOnBox(box);

    await repo.commit({
      'deslop/SKILL.md': skillText('Two.', 'deslop'),
      'unslop/SKILL.md': skillText('New.', 'unslop'),
    }, '2026-11-02T10:00:00Z');
    const sid = sources.view!.sources[0]!.id;
    findById(rendered, `source-check-${sid}`)!.click();
    await flush();

    const bandText = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.doesNotMatch(bandText, /See each change, or undo it, in History\./);
    assert.equal(findById(rendered, 'outcome-note-history'), undefined);
    const undoBtn = findById(rendered, 'outcome-undo')!;
    assert.equal(textOf(undoBtn), 'Undo the update');
    assert.ok(undoBtn.className.includes('btn') && undoBtn.className.includes('outline'), `expected outline button, got ${undoBtn.className}`);
    assert.equal(textOf(findById(rendered, 'source-turn-made-on')), 'Turn unslop on');
    assert.equal(textOf(findById(rendered, 'source-open-skills')), 'Open in the Library');
    assert.equal(textOf(findById(rendered, `source-library-${sid}`)), 'Open in the Library');
  } finally { await box.cleanup(); }
});

test('Waiting band warns and states both sides changed; Update waiting card has three lines; every source has its own Sync (?)', async () => {
  const box = await sandbox();
  try {
    await openOnBox(box);
    const waiting = whatItDid({ sourced: [{ kind: 'skill', key: 'deslop', name: 'deslop', answer: 'wait', written: [], removed: [] }] }, 'github.com/team/one');
    assert.equal(waiting.warns, true);
    assert.equal(waiting.text, 'deslop changed at the source and here: choose on its row.');
    const twoWaiting = whatItDid({
      sourced: [
        { kind: 'skill', key: 'deslop', name: 'deslop', answer: 'wait', written: [], removed: [] },
        { kind: 'skill', key: 'notes', name: 'notes', answer: 'wait', written: [], removed: [] },
      ],
    }, 'github.com/team/one');
    assert.equal(twoWaiting.text, 'deslop and notes changed at the source and here: choose on each one’s row.');

    boxNow = undefined;
    sources.view = {
      kinds: ['skill', 'agent', 'mcp'], access: { allowed: true, reason: '' },
      sources: [
        sourceViewOf('s1', 'https://github.com/team/one', [{ kind: 'skill', key: 'deslop', name: 'deslop', state: 'wait', on: true }]),
        sourceViewOf('s2', 'https://github.com/team/two', [{ kind: 'skill', key: 'notes', name: 'notes', state: 'nothing', on: false }]),
      ],
    };
    draw();

    const waitCard = findById(rendered, 'source-wait-info-s1-skill-deslop-card')!;
    const lines = allNodes(waitCard, el => el.className.includes('info-line')).map(textOf);
    assert.equal(lines.length, 3, 'Update waiting card is three plain lines');

    const sync1 = textOf(findById(rendered, 'source-sync-info-s1-card'));
    const sync2 = textOf(findById(rendered, 'source-sync-info-s2-card'));
    assert.equal(sync1, sync2);
    assert.equal(findById(rendered, 'source-check-s2')?.attrs['aria-describedby'], 'source-sync-info-s2-card');

    sources.confirmRemove = 's1';
    draw();
    assert.equal(findById(rendered, 'source-sync-info-s1'), undefined);
    assert.ok(findById(rendered, 'source-sync-info-s2-card'));
  } finally { await box.cleanup(); }
});

test('Mixed-case item names carry the engine key from fromSourceStep and fall back to lowercase itemKey', async () => {
  const repo = await repository(hosts, 'https://github.com/team/mixed-case');
  await repo.commit({ 'SKILL.md': skillText('Mixed case.', 'MySkill') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/mixed-case');
    assert.ok('token' in look);
    const added = await addSource(box.context, box.tools, look.token);
    assert.equal(added.sourced?.[0]?.key, 'myskill');
    const derived = whatItDid({ sourced: [{ kind: 'skill', name: 'MySkill', answer: 'make', written: [], removed: [] }] }, 'github.com/team/mixed-case');
    assert.equal(derived.made?.[0]?.key, 'myskill');
    const carried = whatItDid({ sourced: [{ kind: 'skill', key: 'custom-folder', name: 'MySkill', answer: 'make', written: [], removed: [] }] }, 'github.com/team/mixed-case');
    assert.equal(carried.made?.[0]?.key, 'custom-folder');
  } finally { await box.cleanup(); }
});

test('Stale removed-at-source row Turn it on refuses to turn on another source’s Off item of the same key', async () => {
  const repoA = await repository(hosts, 'https://github.com/team/removed-a');
  await repoA.commit({
    'notes/SKILL.md': skillText('From A.', 'notes'),
    'spare/SKILL.md': skillText('Spare A.', 'spare'),
  }, '2026-11-01T10:00:00Z');
  const repoB = await repository(hosts, 'https://github.com/team/removed-b');
  await repoB.commit({ 'SKILL.md': skillText('From B.', 'notes') }, '2026-11-01T11:00:00Z');
  const box = await sandbox();
  try {
    const lookA = await previewSource(box.context, box.tools, 'https://github.com/team/removed-a');
    assert.ok('token' in lookA);
    await addSource(box.context, box.tools, lookA.token);
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await repoA.commit({ 'notes/SKILL.md': null }, '2026-11-02T10:00:00Z');
    const sourceA = (await sourcesView(box.context, box.tools)).sources[0]!;
    await checkSource(box.context, async () => box.tools, sourceA.id, work => work());

    await openOnBox(box);
    const staleBtn = findById(rendered, 'source-turn-on-skill-notes');
    assert.ok(staleBtn, 'removed row renders Turn it on');

    // Meanwhile delete A's removed notes and bring B's notes in Off.
    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [], deleted: true }]);
    const lookB = await previewSource(box.context, box.tools, 'https://github.com/team/removed-b');
    assert.ok('token' in lookB);
    await addSource(box.context, box.tools, lookB.token);
    const sourceB = (await sourcesView(box.context, box.tools)).sources.find(source => source.link.includes('removed-b'))!;
    await rowClick(box.context, box.tools, sourceB.id, 'skill', 'notes', 'bringBack');

    staleBtn.click();
    await flush();

    const view = await skillsView(box.context, box.tools);
    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(view.library.notes?.source, sourceB.id);
    assert.equal(view.library.notes?.on, false, 'stale removed row from A must not turn on B’s Off item');
    assert.equal(state.outcome?.warn, true);
    assert.match(text, /notes: now from another source/);
  } finally { await box.cleanup(); }
});

test('Undo of Turn them on leaves a hand-changed plugin skill whole without touching its plugin switch', async () => {
  const pluginItems: InstalledPlugin[] = [{
    tool: 'copilot-cli', source: '/market', marketName: 'team', plugin: 'kit', off: false,
    skillsOff: ['notes'], listed: true,
    items: [{ kind: 'skill', name: 'notes', description: '' }],
  }];
  const withPlugin = (s: HomeView['skills']): HomeView['skills'] => ({
    ...s,
    items: s.items.map(fact => (fact.key === 'notes'
      ? { ...fact, plugin: { 'copilot-cli': { plugin: 'kit', marketplace: 'team', off: true as const } } } : fact)),
  });
  const box = await setupUndoBatch('kit-undo-plugin', { pluginItems }, withPlugin);
  try {
    assert.equal(pluginCalls.length, 1, 'Turn them on enabled notes’s disabled plugin skill');
    pluginCalls = [];

    await applySkills(box.context, box.tools, [{ key: 'notes', on: false, except: [] }]);
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);

    findById(rendered, 'outcome-undo')!.click();
    await flush();

    const skills = await skillsView(box.context, box.tools);
    const agents = await agentsView(box.context, box.tools);
    const text = textOf(findNode(rendered, el => el.className.includes('band-text')));
    assert.equal(pluginCalls.length, 0, 'Undo must not flip the plugin switch of an item left as it is');
    assert.equal(skills.library.notes?.on, true);
    assert.equal(skills.library.spare?.on, false);
    assert.equal(agents.library.reviewer?.on, false);
    assert.match(text, /Left as it is: notes/);
  } finally { await box.cleanup(); }
});

test('Library switch Undo still turns an item off after sync copies it into another tool', async () => {
  const repo = await repository(hosts, 'https://github.com/team/lib-undo-sync');
  await repo.commit({ 'SKILL.md': skillText('Take notes.', 'notes') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/lib-undo-sync');
    assert.ok('token' in look);
    await addSource(box.context, box.tools, look.token);

    // Start with two managed tools, turn notes On through the Library switch, then let sync copy it into Codex.
    box.tools = ['claude-cli', 'copilot-cli'];
    await openOnBox(box);
    state.page = 'library';
    draw();
    findById(rendered, 'switch-skills-notes')!.click();
    await flush();
    assert.equal(state.outcome?.act?.label, 'Undo');

    box.tools = ['claude-cli', 'copilot-cli', 'codex-cli'];
    await applySkills(box.context, box.tools, []);
    const historyAfterSync = await readHistory(box.context);
    assert.ok(historyAfterSync.some(event => event.cause === 'in-line' && event.key === 'notes'), 'sync wrote an in-line History entry');

    state.outcome!.act!.run();
    await flush();

    const view = await skillsView(box.context, box.tools);
    assert.equal(view.library.notes?.on, false, 'Library Undo turns notes back Off even after sync copied it into Codex');
    assert.equal(state.outcome?.warn, false, `unexpected warning: ${state.outcome?.text}`);
    assert.match(state.outcome?.text ?? '', /Undone: notes is as before\./);
  } finally { await box.cleanup(); }
});

test('Look rows (coming in or differing) open the source’s version before Add; after Add, saved rows and Add’s band open Central Knot’s own version', async () => {
  const repo = await repository(hosts, 'https://github.com/team/marks');
  await repo.commit({ 'deslop/SKILL.md': skillText('Remove slop.', 'deslop'), 'notes/SKILL.md': skillText('The source’s notes.', 'notes') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My own notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await openOnBox(box);
    assert.equal(textOf(findById(rendered, 'source-add-title')), 'Add a source', 'the heading does not repeat the field’s label');
    const line = (key: string, rowState: string) => findNode(rendered, el => el.tag === 'li' && el.dataset.key === key && el.dataset.state === rowState);
    const markIn = (key: string, rowState: string) => findNode(line(key, rowState), el => el.className.split(/\s+/).includes('row-file-btn'));
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/marks');
    assert.ok('token' in look);
    sources.preview = look;
    draw();
    assert.ok(line('deslop', 'make') && line('notes', 'differs'));
    // Look marks open the source's version inline before Add for both `make` and `differs`.
    markIn('deslop', 'make')!.click();
    await waitForPanel();
    const deslopLookPanel = findById(line('deslop', 'make'), 'file-panel-sources');
    assert.match(textOf(deslopLookPanel), /the source’s version, not in Central Knot yet/);
    assert.match(textOf(deslopLookPanel), /Remove slop\./);
    assert.equal(findNode(deslopLookPanel, el => el.classList.contains('file-open-foot')), undefined, 'Look panel shows no path footer');

    markIn('notes', 'differs')!.click();
    await waitForPanel();
    const notesLookPanel = findById(line('notes', 'differs'), 'file-panel-sources');
    assert.match(textOf(notesLookPanel), /The source’s notes\./, 'differs Look row opens the source’s copy');
    assert.doesNotMatch(textOf(notesLookPanel), /My own notes\./, 'not Central Knot’s differing copy');

    findById(rendered, 'source-add')!.click();
    await flush();
    assert.equal(findById(rendered, 'file-panel-sources'), undefined, 'Add closes the Look panel');
    assert.equal(markIn('notes', 'differs'), undefined, 'saved source row for differing item still has no Central Knot mark');
    findById(rendered, 'file-skills-deslop-band')!.click();
    await waitForPanel();
    const bands = findNode(rendered, el => el.className.split(/\s+/).includes('bands'));
    assert.match(textOf(findById(bands, 'file-panel-sources')), /Remove slop\./, 'the band’s mark beside deslop opens its text under the band');
    markIn('deslop', 'nothing')!.click();
    await waitForPanel();
    assert.match(textOf(findById(line('deslop', 'nothing'), 'file-panel-sources')), /Remove slop\./, 'its line’s mark opens it inside that line');

    await applySkills(box.context, box.tools, [{ key: 'deslop', on: false, except: [], deleted: true }]);
    await openOnBox(box);
    assert.ok(markIn('deslop', 'deleted'), 'deleted from Central Knot: its mark opens the last version kept');
  } finally { await box.cleanup(); }
});

test('A line’s mark opens Central Knot’s own version, not a tool’s copy that differs from it', async () => {
  const repo = await repository(hosts, 'https://github.com/team/stored');
  await repo.commit({ 'agents/reviewer.md': kitFiles['agents/reviewer.md'] }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    box.tools = ['claude-cli'];
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/stored');
    assert.ok('token' in look);
    await addSource(box.context, box.tools, look.token);
    await applyAgents(box.context, box.tools, [{ key: 'reviewer', on: true, except: [] }]);
    const inClaude = join(box.home, '.claude/agents/reviewer.md');
    await writeFile(inClaude, (await readFile(inClaude, 'utf8')).replace('You review code.', 'You review code, my way.'));
    await openOnBox(box);
    findNode(findNode(rendered, el => el.tag === 'li' && el.dataset.key === 'reviewer'), el => el.className.split(/\s+/).includes('row-file-btn'))!.click();
    await waitForPanel();
    const panel = textOf(findById(rendered, 'file-panel-sources'));
    assert.match(panel, /You review code\./);
    assert.doesNotMatch(panel, /my way/, 'Claude Code’s edited copy is not what the source’s line opens');
  } finally { await box.cleanup(); }
});

test('Readable Look rows get a 1-click file mark and no .source-files fold; unreadable multi-file rows keep the count disclosure fallback', async () => {
  const eight = {
    'SKILL.md': skillText('Remove slop.', 'deslop'),
    'references/phrases.md': 'Phrases.\n',
    'references/structures.md': 'Structures.\n',
    'references/examples.md': 'Examples.\n',
    'references/checklist.md': 'Checklist.\n',
    'README.md': '# skill-deslop\n',
    'LICENSE': 'MIT\n',
    '.gitignore': '.DS_Store\n',
  };
  const broken = {
    'SKILL.md': '---\nname: [broken\n---\nBroken.\n',
    'references/one.md': 'One.\n',
    'references/two.md': 'Two.\n',
  };
  const multi = await repository(hosts, 'https://github.com/team/deslop-eight');
  await multi.commit(eight, '2026-11-01T10:00:00Z');
  const brokenRepo = await repository(hosts, 'https://github.com/team/broken-multi');
  await brokenRepo.commit(broken, '2026-11-01T10:00:00Z');
  const singles = await repository(hosts, 'https://github.com/team/singles-kit');
  await singles.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    const line = (key: string, rowState: string) => findNode(rendered, el => el.tag === 'li' && el.dataset.key === key && el.dataset.state === rowState);
    const hasFiles = (row: FakeNode | undefined) => !!findNode(row, el => el.classList.contains('source-files') || el.tag === 'details');

    // Skill, agent and MCP server in Look all get 1-click Look marks and draw no .source-files disclosure.
    const singleLook = await previewSource(box.context, box.tools, 'https://github.com/team/singles-kit');
    assert.ok('token' in singleLook);
    sources.preview = singleLook;
    draw();
    for (const key of ['notes', 'reviewer', 'relay']) {
      const row = line(key, 'make');
      assert.ok(row, `${key} appears in Look`);
      assert.ok(findNode(row, el => el.classList.contains('row-file-btn')), `${key} gets a Look file mark`);
      assert.equal(hasFiles(row), false, `${key} draws no .source-files line or disclosure`);
    }
    findNode(line('reviewer', 'make'), el => el.classList.contains('row-file-btn'))!.click();
    await waitForPanel();
    assert.match(textOf(findById(line('reviewer', 'make'), 'file-panel-sources')), /You review code\./);
    findNode(line('relay', 'make'), el => el.classList.contains('row-file-btn'))!.click();
    await waitForPanel();
    const relayPanel = findById(line('relay', 'make'), 'file-panel-sources');
    assert.match(textOf(relayPanel), /MCP entry/);
    assert.match(textOf(relayPanel), /relay-mcp/);

    // Readable multi-file skill (8 files) in Look gets a file mark (opening SKILL.md + 8 tabs) and NO `8 files` fold.
    const multiLook = await previewSource(box.context, box.tools, 'https://github.com/team/deslop-eight');
    assert.ok('token' in multiLook);
    sources.preview = multiLook;
    draw();
    const lookRow = line('deslop', 'make')!;
    const lookMark = findNode(lookRow, el => el.classList.contains('row-file-btn'));
    assert.ok(lookMark, 'readable multi-file Look row gets a file mark');
    assert.equal(hasFiles(lookRow), false, 'readable multi-file Look row draws no 8 files fold');
    lookMark!.click();
    await waitForPanel();
    const openPanel = findById(line('deslop', 'make'), 'file-panel-sources');
    assert.match(textOf(openPanel), /Remove slop\./);
    const tabs = allNodes(openPanel, el => el.classList.contains('file-tab')).map(textOf);
    assert.equal(tabs.length, 8);
    assert.equal(tabs[0], 'SKILL.md');

    // After Add, deslop is held (`nothing`) with a file mark and ZERO .source-files / disclosure.
    findById(rendered, 'source-add')!.click();
    await flush();
    const heldRow = line('deslop', 'nothing');
    assert.ok(heldRow, 'deslop appears on the saved source row');
    assert.ok(findNode(heldRow, el => el.classList.contains('row-file-btn')), 'held deslop row draws its file mark');
    assert.equal(hasFiles(heldRow), false, 'held deslop row draws no .source-files line or disclosure');

    // Unreadable multi-file Look row has no mark and keeps its collapsed count disclosure.
    const brokenLook = await previewSource(box.context, box.tools, 'https://github.com/team/broken-multi');
    assert.ok('token' in brokenLook);
    sources.preview = brokenLook;
    draw();
    const badRow = line('broken-multi', 'unreadable')!;
    assert.equal(findNode(badRow, el => el.classList.contains('row-file-btn')), undefined, 'unreadable Look row has no file mark');
    const foldEl = findById(badRow, 'source-files-look-skill-broken-multi') as (FakeNode & { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }) | undefined;
    assert.ok(foldEl && foldEl.tag === 'details' && foldEl.classList.contains('fold'), 'unreadable multi-file row keeps details.fold');
    assert.equal('open' in foldEl.attrs, false, 'file list disclosure starts collapsed');
    assert.equal(textOf(findById(foldEl, 'source-files-toggle-look-skill-broken-multi')), '3 files');
    foldEl.ontoggle?.({ currentTarget: { open: true } });
    draw();
    assert.equal('open' in findById(line('broken-multi', 'unreadable'), 'source-files-look-skill-broken-multi')!.attrs, true);
    forgetSourcePrompts();
    draw();
    assert.equal('open' in findById(line('broken-multi', 'unreadable'), 'source-files-look-skill-broken-multi')!.attrs, false, 'forgetSourcePrompts clears open file folds');

    // Held `same` row also draws its file mark and no .source-files inventory.
    sources.view = { ...sources.view!, sources: sources.view!.sources.map(src => ({ ...src, names: src.names.map(item => ({ ...item, state: 'same' as const })) })) };
    draw();
    const sameRow = line('deslop', 'same');
    assert.ok(sameRow && findNode(sameRow, el => el.classList.contains('row-file-btn')), 'held same row draws its file mark');
    assert.equal(hasFiles(sameRow), false, 'held same row draws no .source-files line or disclosure');
  } finally { await box.cleanup(); }
});

test('Look lifecycle: Cancel/Add/replacement Look close only the Look panel, suppress outgoing Look marks while running, discard late reads, keep failed Add reopenable, and keep refused Add cards previewable', async () => {
  const savedRepo = await repository(hosts, 'https://github.com/team/saved-life');
  await savedRepo.commit({ 'SKILL.md': skillText('Saved skill.', 'saved') }, '2026-11-01T10:00:00Z');
  const nextRepo = await repository(hosts, 'https://github.com/team/next-life');
  await nextRepo.commit({ 'SKILL.md': skillText('Next skill.', 'next') }, '2026-11-01T10:00:00Z');
  const refusedRepo = await repository(hosts, 'https://github.com/team/refused-leftout');
  await refusedRepo.commit({ '.mcp.json': JSON.stringify({ mcpServers: { local: { command: './bin/run' } } }) }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    const savedLook = await previewSource(box.context, box.tools, 'https://github.com/team/saved-life');
    assert.ok('token' in savedLook);
    await addSource(box.context, box.tools, savedLook.token);
    await openOnBox(box);

    // Refused Add card with a previewable leftOut server still has a Look mark that opens its entry.
    const refLook = await previewSource(box.context, box.tools, 'https://github.com/team/refused-leftout');
    assert.ok('token' in refLook && refLook.refused);
    sources.preview = refLook;
    draw();
    const localLine = findNode(findById(rendered, 'source-preview'), el => el.tag === 'li' && el.dataset.key === 'local');
    findNode(localLine, el => el.classList.contains('row-file-btn'))!.click();
    await waitForPanel();
    assert.match(textOf(findById(rendered, 'file-panel-sources')), /\.\/bin\/run/);

    // Cancel clears the draft URL, focuses #source-link, closes the Look panel, and discards a late lookFile read.
    let finishLate: ((r: FileRead | null) => void) | undefined;
    lookFileHook = () => new Promise(resolve => { finishLate = resolve; });
    const nextLook = await previewSource(box.context, box.tools, 'https://github.com/team/next-life');
    assert.ok('token' in nextLook);
    sources.draft = 'https://github.com/team/next-life';
    sources.preview = nextLook;
    draw();
    findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn'))!.click();
    findById(rendered, 'source-cancel')!.click();
    finishLate!({ files: ['SKILL.md'], text: 'late read' });
    await flush();
    assert.deepEqual([findById(rendered, 'file-panel-sources'), sources.draft, (findById(rendered, 'source-link') as unknown as { value?: string } | undefined)?.value, findById(rendered, 'source-link')?.focused],
      [undefined, '', '', 1], 'Cancel clears draft URL, focuses input, closes Look panel, and discards late reads');
    lookFileHook = undefined;

    // Cancel leaves a saved source row's open file panel untouched!
    findNode(findNode(rendered, el => el.classList.contains('source-row')), el => el.classList.contains('row-file-btn'))!.click();
    await waitForPanel();
    assert.match(textOf(findById(rendered, 'file-panel-sources')), /Saved skill\./);
    sources.preview = nextLook;
    draw();
    findById(rendered, 'source-cancel')!.click();
    assert.match(textOf(findById(rendered, 'file-panel-sources')), /Saved skill\./, 'Cancel leaves saved source file panel open');

    // Start of Add closes the Look panel, suppresses outgoing Look marks while running, and a failed Add keeps the card reopenable.
    sources.preview = nextLook;
    draw();
    findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn'))!.click();
    await waitForPanel();
    assert.match(textOf(findById(rendered, 'file-panel-sources')), /Next skill\./);
    let resolveAdd!: (res: SourceResult) => void;
    addSourceHook = () => new Promise(resolve => { resolveAdd = resolve; });
    findById(rendered, 'source-add')!.click();
    assert.equal(findById(rendered, 'file-panel-sources'), undefined, 'Add closes the Look panel immediately at start');
    assert.equal(findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn')), undefined, 'Add suppresses outgoing Look marks while running');
    resolveAdd({ stopped: 'Home is read-only.', reloads: [], view: sources.view! });
    await flush();
    addSourceHook = undefined;
    const reopenMark = findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn'));
    assert.ok(reopenMark, 'failed Add restores Look mark for reopening');
    reopenMark!.click();
    await waitForPanel();
    assert.match(textOf(findById(rendered, 'file-panel-sources')), /Next skill\./, 'failed Add card stays reopenable');

    // Replacement Look closes the outgoing Look panel at start and suppresses outgoing marks while running.
    let resolveLook!: (res: SourcePreview) => void;
    previewSourceHook = () => new Promise(resolve => { resolveLook = resolve; });
    sources.draft = 'https://github.com/team/refused-leftout';
    draw();
    findById(rendered, 'source-look')!.click();
    assert.equal(findById(rendered, 'file-panel-sources'), undefined, 'replacement Look closes outgoing Look panel immediately');
    assert.equal(findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn')), undefined, 'replacement Look suppresses outgoing Look marks while running');
    resolveLook(refLook);
    await flush();
    previewSourceHook = undefined;
    assert.ok(findNode(findById(rendered, 'source-preview'), el => el.classList.contains('row-file-btn')), 'replacement Look shows new Look marks');

    // Removing a saved source preserves an unrelated typed draft in #source-link.
    const savedRow = findNode(rendered, el => el.classList.contains('source-row'))!;
    const savedId = savedRow.dataset.source!;
    sources.draft = 'https://github.com/team/unrelated-draft';
    draw();
    findById(rendered, `source-remove-${savedId}`)!.click();
    findById(rendered, `source-remove-confirm-${savedId}`)!.click();
    await flush();
    assert.equal(sources.draft, 'https://github.com/team/unrelated-draft', 'removing a saved source keeps an unrelated typed draft');
  } finally { await box.cleanup(); }
});

test('Look says Comes in, Off once, places Add’s (?) directly after Add and before Cancel, hides it when refused, and omits redundant its root folder', async () => {
  const box = await sandbox();
  try {
    await openOnBox(box);
    const item: SourceName = { kind: 'skill', key: 'deslop', name: 'deslop', state: 'make', there: { folder: '', folderName: 'skill-deslop', files: ['SKILL.md'] } };
    const found = { link: 'https://github.com/team/deslop', repository: 'https://github.com/team/deslop', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'items' as const, names: [item] };
    sources.preview = { ...found, token: 'tok1' };
    sources.view = { ...sources.view!, sources: [sourceViewOf('s1', found.link, [item])] };
    draw();
    const preview = findById(rendered, 'source-preview');
    assert.equal(textOf(findNode(preview, el => el.classList.contains('source-name-state'))), 'Comes in, Off');
    assert.equal(findNode(preview, el => el.classList.contains('source-note')), undefined, 'Look preview has no standing .source-note');
    assert.equal(findById(preview, 'source-add')?.attrs['aria-describedby'], 'source-add-info-card');
    assert.equal(textOf(findById(preview, 'source-add-info-card')), 'New items come into Central Knot Off, in no tool, until you turn them on. Nothing is ever written to the source.');
    const actions = findNode(preview, el => el.classList.contains('source-preview-actions'));
    assert.equal('data-info-block' in actions!.attrs, true);
    const actionIds = allNodes(actions, el => el.tag === 'button' && !!el.attrs.id).map(el => el.attrs.id);
    assert.deepEqual(actionIds, ['source-add', 'source-add-info', 'source-cancel'], '(?) sits right after Add and before Cancel');
    assert.match(textOf(findNode(preview, el => el.classList.contains('source-where'))), /^Branch main · commit abcdef1$/);
    assert.equal(textOf(findNode(findById(rendered, 'source-s1'), el => el.classList.contains('source-name-state'))), 'Comes in, Off, at the next Sync this source');

    sources.preview = { ...found, token: 'tok2', refused: 'Already added.' };
    draw();
    assert.equal(findById(rendered, 'source-add'), undefined);
    assert.equal(findById(rendered, 'source-add-info'), undefined);
  } finally { await box.cleanup(); }
});

test('Library sources renders inline role="switch" on synced On and Off rows, turns On and Off with Undo focus return, rechecks owner/seenOn, and gates on acting() and home/kind write reasons', async () => {
  const repo = await repository(hosts, 'https://github.com/team/inline-switch');
  await repo.commit({ 'deslop/SKILL.md': skillText('Remove slop.', 'deslop') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/inline-switch');
    const sid = sources.view!.sources[0]!.id;
    const swId = `source-switch-${sid}-skill-deslop`;

    // Off synced row has role="switch" aria-checked="false" (no Turn it on link).
    assert.equal(findById(rendered, `source-turn-on-${sid}-skill-deslop`), undefined);
    const offSw = findById(rendered, swId)!;
    assert.equal(offSw.attrs.role, 'switch');
    assert.equal(offSw.attrs['aria-checked'], 'false');

    // Toggle On -> writes disk, switch stays rendered as aria-checked="true", Undo restores Off and focuses switch!
    offSw.click();
    await flush();
    assert.ok(existsSync(join(folderOf(box, 'claude-cli', 'deslop'), 'SKILL.md')));
    const onSw = findById(rendered, swId)!;
    assert.equal(onSw.attrs.role, 'switch');
    assert.equal(onSw.attrs['aria-checked'], 'true');
    assert.ok(onSw.focused > 0, 'focus lands on Sources switch after turning On');

    findById(rendered, 'outcome-undo')!.click();
    await flush();
    assert.equal(existsSync(join(folderOf(box, 'claude-cli', 'deslop'), 'SKILL.md')), false);
    const afterUndoOn = findById(rendered, swId)!;
    assert.equal(afterUndoOn.attrs['aria-checked'], 'false');
    assert.ok(afterUndoOn.focused > 0, 'Undo of Turn on returns focus to Sources switch');

    // Turn On again, then toggle Off inline -> removes disk copies, Undo restores On and returns focus to switch!
    afterUndoOn.click();
    await flush();
    findById(rendered, swId)!.click();
    await flush();
    assert.equal(existsSync(join(folderOf(box, 'claude-cli', 'deslop'), 'SKILL.md')), false);
    const turnedOff = findById(rendered, swId)!;
    assert.equal(turnedOff.attrs['aria-checked'], 'false');
    assert.ok(turnedOff.focused > 0, 'focus lands on Sources switch after turning Off');
    findById(rendered, 'outcome-undo')!.click();
    await flush();
    assert.ok(existsSync(join(folderOf(box, 'claude-cli', 'deslop'), 'SKILL.md')));
    const afterUndoOff = findById(rendered, swId)!;
    assert.equal(afterUndoOff.attrs['aria-checked'], 'true');
    assert.ok(afterUndoOff.focused > 0, 'Undo of Turn off returns focus to Sources switch');

    // Kind write gate stopped -> switch is disabled with the kind gate's reason and refuses activation.
    state.home!.skills.gate = { state: 'stopped', reason: 'Skills record is damaged.' };
    draw();
    const gatedSw = findById(rendered, swId)!;
    assert.equal('disabled' in gatedSw.attrs, true);
    assert.equal(gatedSw.attrs.title, 'Skills record is damaged.');
    gatedSw.click();
    await flush();
    assert.ok(existsSync(join(folderOf(box, 'claude-cli', 'deslop'), 'SKILL.md')), 'gated click does not mutate disk');
    state.home!.skills.gate = { state: 'ready' };

    // acting() busy -> switch is disabled with busy message and refuses activation.
    state.busy = 'Applying…';
    draw();
    const busySw = findById(rendered, swId)!;
    assert.equal('disabled' in busySw.attrs, true);
    assert.equal(busySw.attrs.title, 'Applying…');
    state.busy = undefined;
    draw();

    // Turning Off when item was already turned Off meanwhile says already off (no stale error).
    await applySkills(box.context, box.tools, [{ key: 'deslop', on: false, except: [] }]);
    findById(rendered, swId)!.click();
    await flush();
    assert.match(textOf(findNode(rendered, el => el.className.includes('band-text'))), /deslop is already off\./);
    assert.equal(state.outcome?.warn, false);

    // Refresh returning null never falls back to cached home/owner and submits zero apply calls.
    applyCount = 0;
    refreshHook = async () => null;
    findById(rendered, swId)!.click();
    await flush();
    assert.equal(applyCount, 0, 'zero apply calls when refresh returns null');
    assert.equal(state.outcome?.warn, true);
    assert.match(state.outcome?.text ?? '', /Could not read this home\./);

    // Refresh returning a newly read-only kind gate submits zero apply calls and reports why.
    refreshHook = async () => {
      const fresh = await readBoxHome(box);
      fresh.skills.gate = { state: 'stopped', reason: 'Skills record is now read-only.' };
      return fresh;
    };
    findById(rendered, swId)!.click();
    await flush();
    assert.equal(applyCount, 0, 'zero apply calls when refreshed kind write gate is closed');
    assert.equal(state.outcome?.warn, true);
    assert.ok(state.outcome?.reasons?.some(r => String(r).includes('Skills record is now read-only.')), 'reports refreshed read-only kind gate');
  } finally {
    refreshHook = undefined;
    await box.cleanup();
  }
});

/** A home whose skill notes, edited here in Claude Code, waits for the source’s change; its source’s id. */
async function waitingNotes(box: Box, slug: string) {
  const repo = await repository(hosts, `https://github.com/team/${slug}`);
  await repo.commit({ 'SKILL.md': skillText('Take notes.', 'notes') }, '2026-11-01T10:00:00Z');
  const look = await previewSource(box.context, box.tools, `https://github.com/team/${slug}`);
  assert.ok('token' in look);
  await addSource(box.context, box.tools, look.token);
  await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
  await put(box, 'claude-cli', { 'SKILL.md': skillText('My notes.', 'notes') }, [], 'notes');
  await applySkills(box.context, box.tools, []);
  await repo.commit({ 'SKILL.md': skillText('Their notes.', 'notes') }, '2026-11-02T10:00:00Z');
  const id = (await sourcesView(box.context, box.tools)).sources[0]!.id;
  await checkSource(box.context, async () => box.tools, id, work => work());
  return id;
}
const escape = (taken = false) => dispatch('keydown', { key: 'Escape', defaultPrevented: taken, preventDefault() {} });
const focusedId = () => ((globalThis as unknown as { document: { activeElement?: FakeNode | null } }).document.activeElement)?.attrs.id;

test('Compare on an Update waiting line: first beside Merge, it opens yours against the source’s under the line, in the one place its file mark opens too; the toggle, Escape (after an info card’s), Keep mine and leaving the page close it, the focus back on Compare', async () => {
  const box = await sandbox();
  try {
    const id = await waitingNotes(box, 'compare-page');
    await openOnBox(box);
    const toggleId = `source-compare-${id}-skill-notes`, panelId = `source-diff-${id}-skill-notes`;
    const line = () => findNode(rendered, el => el.tag === 'li' && el.dataset.key === 'notes')!;
    const toggle = () => findById(rendered, toggleId)!;
    const open = () => [!!findById(line(), panelId), toggle()?.attrs['aria-expanded']];
    assert.deepEqual(allNodes(findNode(line(), el => el.className.includes('source-name-actions')), el => el.tag === 'button').map(textOf), ['Compare', 'Merge', 'Replace mine', 'Keep mine']);
    assert.deepEqual([toggle().attrs['aria-expanded'], toggle().attrs['aria-controls']], ['false', panelId]);

    toggle().click();
    await waitForPanel(panelId);
    assert.deepEqual(open(), [true, 'true']);
    const panel = findById(line(), panelId)!;
    const mergeNote = findNode(panel, el => el.className.split(/\s+/).includes('source-compare-note'));
    const baseLegend = findNode(panel, el => el.className.split(/\s+/).includes('base-legend'));
    assert.equal(textOf(mergeNote), 'Merge combines your changes with the source’s. If they clash, it leaves your version as it is.');
    assert.ok(panel.children.indexOf(mergeNote!) >= 0 && panel.children.indexOf(mergeNote!) < panel.children.indexOf(baseLegend!), 'merge note sits directly before the diff legend');
    assert.equal(textOf(baseLegend), '− Yours+ Source’s', 'the legend names each side');
    const marked = (kind: string) => allNodes(panel, el => el.className.includes(`ins-${kind}`)).map(el => textOf(el).trim());
    assert.deepEqual([marked('removed'), marked('added')], [['−My notes.'], ['+Their notes.']], 'only the changed line is marked; the rest folds');
    assert.equal(findNode(line(), el => el.className.includes('source-name-main'))?.parent, panel.parent, 'drawn under the line, beside its words');

    findNode(line(), el => el.className.split(/\s+/).includes('row-file-btn'))!.click();
    await flush();
    assert.deepEqual([!!findById(line(), 'file-panel-sources'), ...open()], [true, false, 'false'], 'the file mark opens Central Knot’s version there, and Compare closes');
    toggle().click();
    await flush();
    assert.deepEqual([!!findById(line(), 'file-panel-sources'), ...open()], [false, true, 'true'], 'Compare closes the file in turn');

    toggle().click();
    assert.deepEqual(open(), [false, 'false'], 'the toggle closes it');
    toggle().click();
    await flush();
    escape(true);
    assert.deepEqual(open(), [true, 'true'], 'an Escape an info card took first leaves it open');
    escape();
    assert.deepEqual([...open(), focusedId()], [false, 'false', toggleId], 'Escape closes it, the focus back on Compare');

    toggle().click();
    await flush();
    forgetSourcePrompts();
    draw();
    assert.deepEqual(open(), [false, 'false'], 'leaving the page closes it');

    toggle().click();
    await flush();
    findById(rendered, `source-keep-${id}-skill-notes`)!.click();
    assert.equal(findById(rendered, panelId), undefined, 'Keep mine closes it as it starts');
    await flush();
    assert.deepEqual([findById(rendered, toggleId), line().dataset.state], [undefined, 'nothing'], 'nothing waits: no Compare');
  } finally { await box.cleanup(); }
});

test('Compare draws only the answer to what is asked now: one that lands after it closed or after another file was asked is dropped; a skill’s files that differ are tabs, marked by how each differs, with those the same behind a toggle, and one alone has none', async () => {
  const box = await sandbox();
  try {
    const id = await waitingNotes(box, 'compare-late');
    await openOnBox(box);
    const panelId = `source-diff-${id}-skill-notes`, toggle = () => findById(rendered, `source-compare-${id}-skill-notes`)!;
    const asked: { file?: string; answer: (read: SourceCompare | null) => void }[] = [];
    compareHook = file => new Promise(answer => { asked.push({ file, answer }); });
    const files = [{ name: 'SKILL.md', state: 'changed' }, { name: 'more.md', state: 'same' }, { name: 'notes.md', state: 'added' }, { name: 'same.md', state: 'same' }] as const;
    const two = (file: string, mine: string, theirs: string): SourceCompare => ({ files: [...files], file, mine, theirs });

    toggle().click();
    assert.match(textOf(findById(rendered, panelId)), /Reading…/);
    assert.equal(findNode(findById(rendered, panelId), el => el.className.split(/\s+/).includes('source-compare-note')), undefined, 'merge note is omitted while Reading…');
    toggle().click();
    asked.shift()!.answer(two('SKILL.md', 'Mine.\n', 'Theirs.\n'));
    await flush();
    assert.equal(findById(rendered, panelId), undefined, 'closed before it landed: not drawn');

    toggle().click();
    asked.shift()!.answer(two('SKILL.md', 'Mine.\n', 'Theirs.\n'));
    await flush();
    const multiPanel = findById(rendered, panelId)!;
    const filesBar = findNode(multiPanel, el => el.className.split(/\s+/).includes('source-compare-files'))!;
    const multiNote = findNode(multiPanel, el => el.className.split(/\s+/).includes('source-compare-note'))!;
    const multiLegend = findNode(multiPanel, el => el.className.split(/\s+/).includes('base-legend'))!;
    assert.ok(multiPanel.children.indexOf(filesBar) < multiPanel.children.indexOf(multiNote) && multiPanel.children.indexOf(multiNote) < multiPanel.children.indexOf(multiLegend),
      'merge note sits between file controls and diff legend');
    const tabs = () => allNodes(findById(rendered, panelId), el => el.attrs.role === 'tab').map(tab => [tab.attrs.id, textOf(tab), tab.attrs['aria-selected'], tab.attrs.title]);
    const same = () => findById(rendered, `${panelId}-same`)!;
    const fileHeading = () => findNode(findById(rendered, panelId), el => el.classList.contains('source-compare-file'));
    const changedCount = () => findNode(findById(rendered, panelId), el => el.classList.contains('source-compare-count'));
    assert.deepEqual([tabs(), fileHeading(), textOf(changedCount()), textOf(same()), same().attrs['aria-expanded']], [[
      [`${panelId}-file-SKILL.md`, 'SKILL.md', 'true', 'Changed'], [`${panelId}-file-notes.md`, '+ notes.md', 'false', 'Only in the source’s version'],
    ], undefined, '2 changed files', '2 files the same', 'false'], 'the files that differ are tabs with a 2 changed files count (including added); the 2 the same are behind their toggle');
    same().click();
    assert.deepEqual(tabs().map(tab => tab[1]), ['SKILL.md', 'more.md', '+ notes.md', 'same.md'], 'the toggle shows them as tabs too, in their order');
    findById(rendered, `${panelId}-file-notes.md`)!.click();
    findById(rendered, `${panelId}-file-SKILL.md`)!.click();
    assert.deepEqual(asked.map(each => each.file), ['notes.md', 'SKILL.md']);
    asked.shift()!.answer(two('notes.md', '', 'Only theirs.\n'));
    await flush();
    assert.doesNotMatch(textOf(findById(rendered, panelId)), /Only theirs/, 'the answer for a file no longer asked is dropped');
    asked.shift()!.answer({ files: [{ name: 'SKILL.md', state: 'changed' }, { name: 'a.md', state: 'same' }], file: 'SKILL.md', mine: 'Mine.\n', theirs: 'Theirs.\n' });
    await flush();
    assert.deepEqual(tabs().map(tab => tab[1]), ['SKILL.md', 'a.md'], 'the files the same stay shown while their toggle is open');
    same().click();
    assert.deepEqual([tabs(), textOf(fileHeading()), textOf(changedCount()), textOf(same()), same().attrs['aria-expanded']], [[], 'SKILL.md', '1 changed file', '1 file the same', 'false'], 'one file alone that differs shows its static filename label and 1 changed file beside the unchanged toggle, with zero tabs');

    // Singleton changed file with ZERO unchanged files still shows the static filename label and 1 changed file (even for added/removed single-sided files).
    toggle().click();
    toggle().click();
    asked.shift()!.answer({ files: [{ name: 'SKILL.md', state: 'changed' }], file: 'SKILL.md', mine: 'Mine.\n', theirs: 'Theirs.\n' });
    await flush();
    assert.deepEqual([tabs(), textOf(fileHeading()), textOf(changedCount()), findById(rendered, `${panelId}-same`)], [[], 'SKILL.md', '1 changed file', undefined],
      'singleton with zero unchanged files still displays static filename and 1 changed file');

    toggle().click();
    toggle().click();
    asked.shift()!.answer({ unavailable: 'Its update no longer waits.' });
    await flush();
    assert.match(textOf(findById(rendered, panelId)), /Its update no longer waits\./, 'why nothing can be compared, in its place');
    assert.equal(findNode(findById(rendered, panelId), el => el.className.split(/\s+/).includes('source-compare-note')), undefined, 'merge note is omitted when unavailable');
  } finally { await box.cleanup(); }
});

test('The sources read twice draw only the reading asked last, and none asked before the home changed; Refresh closes Compare at once and drops its answer still to come', async () => {
  const box = await sandbox();
  try {
    const id = await waitingNotes(box, 'compare-refresh');
    await openOnBox(box);
    const before = sources.view!, lands: ((view: SourcesView | null) => void)[] = [];
    sourcesHook = () => new Promise(resolve => { lands.push(resolve); });
    const older = loadSources(), newer = loadSources();
    lands[1]!({ ...before, sources: [] });
    await newer;
    lands[0]!(before);
    await older;
    assert.deepEqual(sources.view?.sources, [], 'the older reading, landing last, doesn’t put back the newer one’s rows');
    const stale = loadSources();
    forgetSourcePrompts(true);
    lands[2]!(before);
    await stale;
    assert.equal(sources.view, undefined, 'a reading asked before the home changed is not that home’s');

    sourcesHook = undefined;
    await loadSources();
    let answer: (read: SourceCompare | null) => void = () => {};
    compareHook = () => new Promise(resolve => { answer = resolve; });
    findById(rendered, `source-compare-${id}-skill-notes`)!.click();
    const refreshing = readAgain();
    assert.equal(findById(rendered, `source-diff-${id}-skill-notes`), undefined, 'Refresh closes Compare as it starts');
    answer({ files: [], file: '', mine: 'Mine.\n', theirs: 'Theirs.\n' });
    await refreshing;
    await flush();
    assert.deepEqual([findById(rendered, `source-diff-${id}-skill-notes`), findById(rendered, `source-compare-${id}-skill-notes`)?.attrs['aria-expanded']], [undefined, 'false'],
      'its answer, landing after, is dropped');
  } finally { await box.cleanup(); }
});

test('Hiding the files the same while one of them is shown, or still asked for, asks for the first that differs in its place: no file the same is left without its tab', async () => {
  const box = await sandbox();
  try {
    const id = await waitingNotes(box, 'compare-hide');
    await openOnBox(box);
    const panelId = `source-diff-${id}-skill-notes`, panel = () => textOf(findById(rendered, panelId));
    const asked: { file?: string; answer: (read: SourceCompare | null) => void }[] = [];
    compareHook = file => new Promise(answer => { asked.push({ file, answer }); });
    const files = [{ name: 'SKILL.md', state: 'changed' }, { name: 'a.md', state: 'same' }, { name: 'b.md', state: 'same' }] as const;
    const read = (file: string, text: string): SourceCompare => ({ files: [...files], file, mine: `${text} mine.\n`, theirs: `${text} theirs.\n` });
    const press = (end: string) => findById(rendered, `${panelId}-${end}`)!.click();
    const tabs = () => allNodes(findById(rendered, panelId), el => el.attrs.role === 'tab').map(textOf);
    findById(rendered, `source-compare-${id}-skill-notes`)!.click();
    asked.shift()!.answer(read('SKILL.md', 'Skill'));
    await flush();

    press('same');
    press('file-a.md');
    asked.shift()!.answer(read('a.md', 'Same'));
    await flush();
    assert.match(panel(), /Same mine\./);
    press('same');
    assert.deepEqual([asked.map(each => each.file), tabs()], [['SKILL.md'], []], 'a file the same shown when they are hidden: the one that differs is asked for');
    asked.shift()!.answer(read('SKILL.md', 'Skill'));
    await flush();
    assert.match(panel(), /Skill mine\./);

    press('same');
    press('file-b.md');
    press('same');
    assert.deepEqual(asked.map(each => each.file), ['b.md', 'SKILL.md'], 'one still asked for when they are hidden: the one that differs is asked for instead');
    asked.shift()!.answer(read('b.md', 'Late'));
    asked.shift()!.answer(read('SKILL.md', 'Skill again'));
    await flush();
    assert.deepEqual([/Late/.test(panel()), /Skill again mine\./.test(panel()), tabs()], [false, true, []]);
  } finally { await box.cleanup(); }
});

test('Compare on an agent asks for no file, then or when the sources are read again, so it stays open on its two texts', async () => {
  const repo = await repository(hosts, 'https://github.com/team/compare-agent');
  await repo.commit({ 'agents/reviewer.md': kitFiles['agents/reviewer.md'] }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/compare-agent');
    assert.ok('token' in look);
    await addSource(box.context, box.tools, look.token);
    await applyAgents(box.context, box.tools, [{ key: 'reviewer', on: true, except: [] }]);
    const inClaude = join(box.home, '.claude/agents/reviewer.md');
    await writeFile(inClaude, (await readFile(inClaude, 'utf8')).replace('You review code.', 'You review code, my way.'));
    await applyAgents(box.context, box.tools, []);
    await repo.commit({ 'agents/reviewer.md': kitFiles['agents/reviewer.md'].replace('Reviews code.', 'Reviews code closely.') }, '2026-11-02T10:00:00Z');
    const id = (await sourcesView(box.context, box.tools)).sources[0]!.id;
    await checkSource(box.context, async () => box.tools, id, work => work());
    await openOnBox(box);
    const asks: (string | undefined)[] = [], panelId = `source-diff-${id}-agent-reviewer`;
    let landed = 0;
    compareHook = file => { asks.push(file); return compareItem(box.context, async () => box.tools, box.home, id, 'agent', 'reviewer', file).then(read => { landed += 1; return read; }); };
    const answered = async (count: number) => {
      for (let tries = 0; tries < 200 && landed < count; tries++) await new Promise(resolve => setTimeout(resolve, 10));
      await flush();
    };
    findById(rendered, `source-compare-${id}-agent-reviewer`)!.click();
    await answered(1);
    await loadSources();
    await answered(2);
    assert.deepEqual([asks, /my way/.test(textOf(findById(rendered, panelId))), /neither version/.test(textOf(findById(rendered, panelId)))], [[undefined, undefined], true, false]);
  } finally { await box.cleanup(); }
});

test('Library sources labels submit button Preview source, labels saved switch rows On/Off while keeping named switches and preview/leftOut states explicit, shortens plugin preview and remove result while keeping remove confirmation explicit', async () => {
  const repo = await repository(hosts, 'https://github.com/team/wording-check');
  await repo.commit({ 'deslop/SKILL.md': skillText('Remove slop.', 'deslop') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    assert.equal(textOf(findById(rendered, 'source-look')), 'Preview source');

    await addViaPage(box, 'https://github.com/team/wording-check');
    const sid = sources.view!.sources[0]!.id;
    const savedState = () => textOf(findNode(findById(rendered, `source-${sid}`), el => el.classList.contains('source-name-state')));
    const sw = () => findById(rendered, `source-switch-${sid}-skill-deslop`)!;
    assert.equal(savedState(), 'Off', 'Off saved row with inline switch says Off');
    assert.match(sw().attrs['aria-label'] ?? '', /^Turn deslop on in every tool/);

    sw().click();
    await flush();
    assert.equal(savedState(), 'On', 'On saved row with inline switch says On');
    assert.match(sw().attrs['aria-label'] ?? '', /^Turn deslop off in every tool/);

    // Preview row without inline switch still states On/Off in words.
    const sameOn: SourceName = { kind: 'skill', key: 'deslop', name: 'deslop', state: 'same', on: true, there: { folder: 'deslop', folderName: 'deslop', files: ['SKILL.md'] } };
    const sameOff: SourceName = { kind: 'skill', key: 'other', name: 'other', state: 'nothing', on: false, there: { folder: 'other', folderName: 'other', files: ['SKILL.md'] } };
    sources.preview = { link: 'https://github.com/team/wording-check', repository: 'https://github.com/team/wording-check', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'items', names: [sameOn, sameOff], token: 'tok-wording' };
    draw();
    assert.deepEqual(allNodes(findById(rendered, 'source-preview'), el => el.classList.contains('source-name-state')).map(textOf), ['In Central Knot, On', 'In Central Knot, Off']);

    // Plugin source preview uses one unconditional sentence across addable, colliding (differs without refusal), empty and all-refused previews;
    // colliding rows point to the Library rather than removed kind pages.
    const pluginSentence = /This link holds a plugin\. Each item below comes in separately, or says why not\./;
    const pluginItem: SourceName = { kind: 'skill', key: 'pdf', name: 'pdf', state: 'make', there: { folder: 'pdf', folderName: 'pdf', files: ['SKILL.md'] } };
    sources.preview = { link: 'https://github.com/team/plugin-ok', repository: 'https://github.com/team/plugin-ok', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'plugin', names: [pluginItem], notComing: { commands: 0, hooks: true, lspServers: 0, bin: false }, token: 'tok-plugin-ok' };
    draw();
    assert.match(textOf(findById(rendered, 'source-preview')), pluginSentence);

    const pluginCollision: SourceName = { kind: 'skill', key: 'pdf', name: 'pdf', state: 'differs', there: { folder: 'pdf', folderName: 'pdf', files: ['SKILL.md'] } };
    sources.preview = { link: 'https://github.com/team/plugin-differs', repository: 'https://github.com/team/plugin-differs', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'plugin', names: [pluginCollision], token: 'tok-plugin-differs' };
    draw();
    const collisionPreview = textOf(findById(rendered, 'source-preview'));
    assert.match(collisionPreview, pluginSentence);
    assert.doesNotMatch(collisionPreview, /come in as separate items/);
    assert.equal(textOf(findNode(findById(rendered, 'source-preview'), el => el.classList.contains('source-name-state'))),
      'Not brought in: Central Knot already has a different pdf. To take this one instead, delete yours in the Library (that also takes it out of every tool it is on in), then once the source is added, press Add on its row.');

    const pluginEmpty: SourcePreview = { link: 'https://github.com/team/hooks-only', repository: 'https://github.com/team/hooks-only', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'plugin', names: [], notComing: { commands: 0, hooks: true, lspServers: 0, bin: false }, refused: 'The plugin at its root holds no skill, agent or MCP server.', token: 'tok-plugin' };
    sources.preview = pluginEmpty;
    draw();
    assert.match(textOf(findById(rendered, 'source-preview')), pluginSentence);

    const pluginAllRefused: SourcePreview = { link: 'https://github.com/team/local-only', repository: 'https://github.com/team/local-only', ref: 'main', folder: '', commit: 'abcdef1234567', holds: 'plugin', names: [{ kind: 'mcp', key: 'srv', name: 'srv', state: 'leftOut', why: 'it runs local files' }], refused: 'No skill, agent or MCP server there can be brought in: each one’s line says why.', token: 'tok-plugin-refused' };
    sources.preview = pluginAllRefused;
    draw();
    assert.match(textOf(findById(rendered, 'source-preview')), pluginSentence);
    sources.preview = undefined;

    // Saved colliding row points to the Library and "press Add on this row", never removed kind pages.
    const differsSaved: SourceName = { kind: 'mcp', key: 'docs', name: 'docs', state: 'differs', there: { folder: '', folderName: '.mcp.json', files: ['.mcp.json'] } };
    const savedSourcesBefore = sources.view!;
    sources.view = { ...savedSourcesBefore, sources: [sourceViewOf('s-differs', 'https://github.com/team/differs', [differsSaved])] };
    draw();
    assert.equal(textOf(findNode(findById(rendered, 'source-s-differs'), el => el.classList.contains('source-name-state'))),
      'Not brought in: Central Knot already has a different docs. To take this one instead, delete yours in the Library (that also takes it out of every tool it is on in), then press Add on this row.');
    sources.view = savedSourcesBefore;
    draw();

    // Remove confirmation keeps full explanation; remove result band is shortened.
    findById(rendered, `source-remove-${sid}`)!.click();
    const confirmBand = findNode(findById(rendered, `source-${sid}`), el => el.classList.contains('source-confirm'))!;
    assert.equal(textOf(findNode(confirmBand, el => el.classList.contains('band-text'))),
      'Remove this source? Its skills, agents and MCP servers stay in Central Knot as they are, On or Off, with their versions; they are no longer from it.');
    findById(rendered, `source-remove-confirm-${sid}`)!.click();
    await flush();
    assert.equal(textOf(findNode(rendered, el => 'data-outcome' in el.attrs)?.querySelector('.band-text')),
      'Removed github.com/team/wording-check. Its items stay in Central Knot.');

    // Unread marketplace source prose uses "preview its link again" and leftOut keeps "In Central Knot, On, as it was".
    const leftOutItem: SourceName = { kind: 'mcp', key: 'srv', name: 'srv', state: 'leftOut', on: true, why: 'it runs local files' };
    sources.view = { ...sources.view!, sources: [{ ...sourceViewOf('s-mkt', 'https://github.com/team/mkt', [leftOutItem]), holds: 'marketplace', unread: 'This link holds a marketplace.' }] };
    draw();
    assert.match(textOf(findById(rendered, 'source-s-mkt')), /Remove this source, then preview its link again, above,/);
    assert.match(textOf(findNode(findById(rendered, 'source-s-mkt'), el => el.classList.contains('source-name-state'))), /^In Central Knot, On, as it was:/);
  } finally { await box.cleanup(); }
});

test('Remove result band offers Undo using api().look() (never refresh), focuses the restored row or error dismiss, keeps draft, guards double press and other-home receipts, and gates stale visits', async () => {
  const box = await sandbox();
  const otherBox = await sandbox();
  const repo = await repository(hosts, 'https://github.com/team/undo-page');
  await repo.commit({ 'SKILL.md': skillText('Undo page test.', 'undo-page'), 'skills/sub/SKILL.md': skillText('Sub skill.', 'sub-skill') }, '2026-11-01T10:00:00Z');
  let movedAway = false;
  try {
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/undo-page');
    const id = sources.view!.sources[0]!.id;
    sources.draft = 'https://github.com/team/draft-kept';
    draw();

    // Remove -> Confirm shows band with #outcome-undo, "(at main)" help (link had no branch), and focuses #outcome-undo.
    findById(rendered, `source-remove-${id}`)!.click();
    findById(rendered, `source-remove-confirm-${id}`)!.click();
    await flush();
    const band = findNode(rendered, el => 'data-outcome' in el.attrs)!;
    assert.equal(textOf(band.querySelector('.band-text')), 'Removed github.com/team/undo-page. Its items stay in Central Knot.');
    const undoBtn = findById(rendered, 'outcome-undo')!;
    assert.ok(undoBtn, 'Remove band includes #outcome-undo');
    assert.equal(textOf(undoBtn), 'Undo');
    assert.equal(undoBtn.attrs.title, 'Add github.com/team/undo-page back as a source (at main)');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'outcome-undo', 'focus lands on Undo after confirming Remove');
    const firstToken = lastUndoToken!;

    // Click #outcome-undo: uses api().look(), never api().refresh(), restores row, keeps draft, focuses #source-remove-<id>.
    refreshCount = 0;
    lookCount = 0;
    undoBtn.click();
    await flush();
    assert.equal(lookCount, 1, 'successful Undo calls api().look() once');
    assert.equal(refreshCount, 0, 'successful Undo never calls api().refresh()');
    assert.ok(findById(rendered, `source-${id}`), 'restored source row returns with same id');
    assert.equal(textOf(findNode(rendered, el => 'data-outcome' in el.attrs)?.querySelector('.band-text')), 'Added github.com/team/undo-page back.');
    assert.equal(sources.draft, 'https://github.com/team/draft-kept');
    assert.equal((document.activeElement as FakeNode | null)?.id, `source-remove-${id}`);
    // Consumed receipt cannot be reused after success.
    assert.equal((await api.restoreSource(firstToken, box.home)).stopped, SOURCE_RESTORE_GONE);

    // Unreachable remote: neither look() nor refresh() runs, red problemBand focuses #source-retry-undo ("Try again"),
    // draft stays, AND Try again stays offered so a second press tries again and succeeds once reachable.
    findById(rendered, `source-remove-${id}`)!.click();
    findById(rendered, `source-remove-confirm-${id}`)!.click();
    await flush();
    const failToken = lastUndoToken!;
    await rename(repo.dir, `${repo.dir}.away`);
    movedAway = true;
    refreshCount = 0;
    lookCount = 0;
    findById(rendered, 'outcome-undo')!.click();
    await flush();
    assert.equal(lookCount, 0, 'failed Undo reads nothing (no look)');
    assert.equal(refreshCount, 0, 'failed Undo reads nothing (no refresh)');
    assert.equal(findById(rendered, `source-${id}`), undefined, 'source stays absent on failure');
    const danger = findNode(rendered, el => el.classList.contains('band-danger'))!;
    assert.ok(danger, 'red problemBand is drawn');
    assert.equal(danger.attrs.role, 'alert');
    assert.ok(textOf(danger.querySelector('.band-text')).startsWith('Couldn’t add github.com/team/undo-page back.'));
    assert.equal((document.activeElement as FakeNode | null)?.id, 'source-retry-undo', 'focus lands on Try again when retry is offered');
    assert.equal(sources.draft, 'https://github.com/team/draft-kept');
    const retryBtn = findById(danger, 'source-retry-undo')!;
    assert.ok(retryBtn, 'failed fetch keeps Try again offered with its own id on the danger band');
    assert.equal(findById(danger, 'outcome-undo'), undefined, 'retry button does not reuse #outcome-undo');
    assert.equal(textOf(retryBtn), 'Try again');
    assert.equal(retryBtn.attrs.title, 'Add github.com/team/undo-page back as a source (at main)');

    // Second press succeeds once the remote is reachable again, and only then consumes the receipt.
    await rename(`${repo.dir}.away`, repo.dir);
    movedAway = false;
    refreshCount = 0;
    lookCount = 0;
    retryBtn.click();
    await flush();
    assert.equal(lookCount, 1);
    assert.equal(refreshCount, 0);
    assert.ok(findById(rendered, `source-${id}`), 'retrying Undo restores the same source row');
    assert.equal(textOf(findNode(rendered, el => 'data-outcome' in el.attrs)?.querySelector('.band-text')), 'Added github.com/team/undo-page back.');
    assert.equal((document.activeElement as FakeNode | null)?.id, `source-remove-${id}`);
    assert.equal((await api.restoreSource(failToken, box.home)).stopped, SOURCE_RESTORE_GONE, 'successful retry consumes receipt');

    // Permanent refusal (link re-added before Undo) drops retry button, focuses ×, and consumes the receipt.
    findById(rendered, `source-remove-${id}`)!.click();
    findById(rendered, `source-remove-confirm-${id}`)!.click();
    await flush();
    const permToken = lastUndoToken!;
    const lookRe = await previewSource(box.context, box.tools, 'https://github.com/team/undo-page');
    assert.ok('token' in lookRe);
    await addSource(box.context, box.tools, lookRe.token);
    findById(rendered, 'outcome-undo')!.click();
    await flush();
    const permDanger = findNode(rendered, el => el.classList.contains('band-danger'))!;
    assert.equal(textOf(permDanger.querySelector('.band-text')), 'That link is a source already: its row is below.');
    assert.equal(findById(permDanger, 'source-retry-undo'), undefined, 'permanent refusal drops Try again');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'source-problem-dismiss', 'final refusal focuses ×');
    assert.equal((await api.restoreSource(permToken, box.home)).stopped, SOURCE_RESTORE_GONE);
    await loadSources();
    const readdedId = sources.view!.sources[0]!.id;
    findById(rendered, `source-remove-${readdedId}`)!.click();
    findById(rendered, `source-remove-confirm-${readdedId}`)!.click();
    await flush();

    // Expired receipt clicked from Remove band names the removed source’s link and says "Paste that link", focusing ×.
    sourceUndo.clear();
    findById(rendered, 'outcome-undo')!.click();
    await flush();
    const goneDanger = findNode(rendered, el => el.classList.contains('band-danger'))!;
    assert.equal(textOf(goneDanger.querySelector('.band-text')), 'Couldn’t add github.com/team/undo-page back. That source can no longer be added back from here. Paste that link in Add a source to add it again.');
    assert.equal(findById(goneDanger, 'source-retry-undo'), undefined);
    assert.equal((document.activeElement as FakeNode | null)?.id, 'source-problem-dismiss');

    // Branch and branch/folder already named in link label omit repeated "(at main)" from hover; Remove without Undo focuses #outcome-dismiss.
    await addViaPage(box, 'https://github.com/team/undo-page/tree/main/skills');
    const folderId = sources.view!.sources[0]!.id;
    findById(rendered, `source-remove-${folderId}`)!.click();
    findById(rendered, `source-remove-confirm-${folderId}`)!.click();
    await flush();
    assert.equal(findById(rendered, 'outcome-undo')!.attrs.title, 'Add github.com/team/undo-page (main/skills) back as a source');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'outcome-undo');

    await addViaPage(box, 'https://github.com/team/undo-page/tree/main');
    const branchId = sources.view!.sources[0]!.id;
    findById(rendered, `source-remove-${branchId}`)!.click();
    findById(rendered, `source-remove-confirm-${branchId}`)!.click();
    await flush();
    assert.equal(findById(rendered, 'outcome-undo')!.attrs.title, 'Add github.com/team/undo-page (main) back as a source');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'outcome-undo');
    findById(rendered, 'outcome-undo')!.click();
    await flush();
    removeSourceHook = async (rid, home) => {
      const { removed: _drop, ...res } = await removeSource(box.context, box.tools, rid);
      return res;
    };
    findById(rendered, `source-remove-${branchId}`)!.click();
    findById(rendered, `source-remove-confirm-${branchId}`)!.click();
    await flush();
    removeSourceHook = undefined;
    assert.equal(findById(rendered, 'outcome-undo'), undefined);
    assert.equal((document.activeElement as FakeNode | null)?.id, 'outcome-dismiss', 'focus lands on band × when no Undo is offered');

    // Double press: clicking #outcome-undo twice while busy sends only one restore, and a concurrent IPC call hits saved.busy.
    await addViaPage(box, 'https://github.com/team/undo-page');
    const id2 = sources.view!.sources[0]!.id;
    findById(rendered, `source-remove-${id2}`)!.click();
    findById(rendered, `source-remove-confirm-${id2}`)!.click();
    await flush();
    let releaseDouble!: () => void;
    let restoreCalls = 0;
    restoreSourceHook = async (token, home, run) => {
      restoreCalls++;
      if (restoreCalls === 1) {
        const pending = run();
        const concurrent = await api.restoreSource(token, home);
        assert.equal(concurrent.stopped, SOURCE_RESTORE_GONE, 'concurrent IPC double press is refused by saved.busy');
        await new Promise<void>(done => { releaseDouble = done; });
        return pending;
      }
      return run();
    };
    const doubleBtn = findById(rendered, 'outcome-undo')!;
    doubleBtn.click();
    doubleBtn.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(restoreCalls, 2, 'second button click ignored while busy; only the explicit concurrent IPC probe ran');
    releaseDouble();
    await flush();
    restoreSourceHook = undefined;
    assert.ok(findById(rendered, `source-${id2}`));

    // Undo from another home: switching homes drops the receipt and rejects both old-home and new-home restore calls.
    findById(rendered, `source-remove-${id2}`)!.click();
    findById(rendered, `source-remove-confirm-${id2}`)!.click();
    await flush();
    const homeAToken = lastUndoToken!;
    await openOnBox(otherBox);
    assert.equal((await api.restoreSource(homeAToken, box.home)).stopped, sourceElsewhere.stopped);
    assert.equal((await api.restoreSource(homeAToken, otherBox.home)).stopped, SOURCE_RESTORE_GONE);

    // Visit gating: leaving Sources (and returning on a newer visit) while Undo or Remove is pending drops late band, error, and focus.
    await openOnBox(box);
    await addViaPage(box, 'https://github.com/team/undo-page');
    const id3 = sources.view!.sources[0]!.id;
    for (const mode of ['succeed', 'fail'] as const) {
      if (!sources.view!.sources.length) await addViaPage(box, 'https://github.com/team/undo-page');
      const curId = sources.view!.sources[0]!.id;
      findById(rendered, `source-remove-${curId}`)!.click();
      findById(rendered, `source-remove-confirm-${curId}`)!.click();
      await flush();
      let releaseVisit!: () => void;
      restoreSourceHook = async (_t, _h, run) => {
        await new Promise<void>(done => { releaseVisit = done; });
        return mode === 'fail' ? { stopped: 'Couldn’t add github.com/team/undo-page back. Simulated.', reloads: [], view: null } : run();
      };
      findById(rendered, 'outcome-undo')!.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      state.visit += 1;
      const sentinel = { page: 'library' as const, text: 'Keep this outcome.' };
      state.outcome = sentinel;
      (document as unknown as { activeElement: FakeNode | null }).activeElement = null;
      releaseVisit();
      await flush();
      restoreSourceHook = undefined;
      assert.equal(state.outcome, sentinel, `stale visit (${mode}) does not replace later outcome`);
      assert.equal(sources.problem, undefined, `stale visit (${mode}) does not set sources.problem`);
      assert.equal((document.activeElement as FakeNode | null)?.id ?? '', '', `stale visit (${mode}) does not steal focus`);
    }
    assert.ok(id3);

    // Visit gating mid-Remove: navigating away while Remove is pending suppresses stale Remove band.
    if (!sources.view!.sources.length) await addViaPage(box, 'https://github.com/team/undo-page');
    const remId = sources.view!.sources[0]!.id;
    let releaseRem!: () => void;
    removeSourceHook = async (rid, home) => {
      await new Promise<void>(done => { releaseRem = done; });
      const { removed, ...result } = await removeSource(box.context, box.tools, rid);
      return removed ? { ...result, undoToken: sourceUndo.remember(home, removed) } : result;
    };
    findById(rendered, `source-remove-${remId}`)!.click();
    findById(rendered, `source-remove-confirm-${remId}`)!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    state.visit += 1;
    const remSentinel = { page: 'overview' as const, text: 'Other page outcome.' };
    state.outcome = remSentinel;
    releaseRem();
    await flush();
    removeSourceHook = undefined;
    assert.equal(state.outcome, remSentinel, 'stale visit mid-Remove does not replace another page outcome');
    assert.equal(sources.problem, undefined);
  } finally {
    restoreSourceHook = undefined;
    removeSourceHook = undefined;
    if (movedAway) await rename(`${repo.dir}.away`, repo.dir);
    await otherBox.cleanup();
    await box.cleanup();
  }
});

test('Library sources CSS keeps synced item switches inline in a top-aligned two-column grid at every width without gating on 900px', async () => {
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /@container\s+content\s*\(\s*width\s*>=\s*900px\s*\)\s*\{[^}]*\.source-name-main/,
    '.source-name-main is not gated behind @container content (width >= 900px)');
  assert.match(css, /\.source-name-main:has\(>\s*\.source-name-state\s*>\s*\.switch\)\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto[^}]*align-items:\s*start/,
    'synced switch rows use a top-aligned two-column grid');
  assert.match(css, /\.source-name-state:has\(>\s*\.switch\)\s*\{[^}]*justify-self:\s*end[^}]*white-space:\s*nowrap/,
    'switch state stays flush-right and single-line');
});

test('Library sources states what a source does and that new items arrive Off visibly without hover in empty, nonempty and read-only states', async () => {
  const box = await sandbox();
  try {
    await openOnBox(box);
    const addSection = findNode(rendered, el => el.classList.contains('source-add'));
    const lead = findById(addSection, 'source-lead');
    const empty = findById(rendered, 'source-empty');
    assert.ok(lead, 'visible lead renders inside Add a source');
    assert.equal(textOf(lead), 'Reads skills, agents and MCP servers from a Git link without writing to it. New items arrive Off.');
    assert.ok(empty, 'empty state renders #source-empty');
    assert.equal(textOf(empty), 'No sources yet');
    assert.equal('data-info-block' in empty!.attrs, false, 'empty state has no leftover data-info-block');
    assert.equal(findById(rendered, 'source-empty-info'), undefined, 'empty state does not hide the explanation in a (?) tooltip');
    assert.equal(findById(rendered, 'source-link')?.attrs['aria-describedby'], 'source-link-info-card');

    // Nonempty state keeps the single visible lead in Add a source without duplicating it on source rows, and hides #source-empty.
    const item: SourceName = { kind: 'skill', key: 'deslop', name: 'deslop', state: 'nothing', on: false, there: { folder: '', folderName: 'skill-deslop', files: ['SKILL.md'] } };
    sources.view = { kinds: ['skill', 'agent', 'mcp'], access: { allowed: true, reason: '' }, sources: [sourceViewOf('s1', 'https://github.com/team/deslop', [item])] };
    draw();
    assert.equal(allNodes(rendered, el => el.attrs.id === 'source-lead').length, 1, 'nonempty state keeps one visible lead');
    assert.equal(textOf(findById(rendered, 'source-lead')), 'Reads skills, agents and MCP servers from a Git link without writing to it. New items arrive Off.');
    assert.equal(findById(rendered, 'source-empty'), undefined, 'nonempty state hides #source-empty');
    assert.doesNotMatch(textOf(findById(rendered, 'source-s1')), /New items arrive Off/, 'source row does not repeat the page lead');

    // Read-only home keeps the visible lead accurate while disabling input controls.
    sources.view = { kinds: ['skill', 'agent', 'mcp'], access: { allowed: false, reason: 'Preview only.' }, sources: [] };
    draw();
    assert.equal(textOf(findById(rendered, 'source-lead')), 'Reads skills, agents and MCP servers from a Git link without writing to it. New items arrive Off.');
    assert.equal('disabled' in findById(rendered, 'source-link')!.attrs, true);

    // Lead adapts dynamically to view.kinds and handles an empty kinds list without broken grammar.
    sources.view = { kinds: ['skill'], access: { allowed: true, reason: '' }, sources: [] };
    draw();
    assert.equal(textOf(findById(rendered, 'source-lead')), 'Reads skills from a Git link without writing to it. New items arrive Off.');
    sources.view = { kinds: [], access: { allowed: true, reason: '' }, sources: [] };
    draw();
    assert.equal(textOf(findById(rendered, 'source-lead')), 'Reads items from a Git link without writing to it. New items arrive Off.');

    // CSS uses block wrapping prose for .source-lead and .source-empty and bounds .source-actions on narrow widths.
    const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.source-lead\s*\{[^}]*max-width:\s*var\(--measure\)/, '.source-lead caps reading width with --measure');
    assert.doesNotMatch(css, /\.source-empty\s*\{[^}]*display:\s*inline-flex/, '.source-empty is no longer inline-flex');
    assert.match(css, /\.source-actions\s*\{[^}]*max-width:\s*100%/, '.source-actions bounds width for narrow cards');
  } finally { await box.cleanup(); }
});
