// Library sources page (sourcespage.ts): row and band Turn on (matching the Library's click, live state at the press, exact Undo),
// waiting band and three-line info card, per-row Sync (?), mixed Add/Sync bands, profile-end forecast, mixed-case keys, and each
// line's and the Add band's file mark (Central Knot's own text of an item it holds, opened inside that line or under the band;
// none on one coming in or one Central Knot has a different item for).
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentToolFile, agentVersion, applyAgents, agentsView, restoreAgent } from '../src/agents.ts';
import { readHistory } from '../src/history.ts';
import { libraryEntry } from '../src/historyactions.ts';
import { applyServers, restoreServer, serversView } from '../src/servers.ts';
import { applySkills, restoreSkill, skillsView, skillVersionFile } from '../src/skills.ts';
import { addSource, checkSource, previewSource, rowClick, sourcesView } from '../src/sources.ts';
import type { Change, HarnessId, HomeView, InstalledPlugin, Profile, SourceName, SourcesView, SourceView } from '../src/types.ts';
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

const api = {
  sources: async () => (boxNow ? sourcesView(boxNow.context, boxNow.tools) : sourcesNow ?? null),
  refresh: async () => (boxNow ? readBoxHome(boxNow) : state.home),
  applySkills: async (changes: Change[]) => applySkills(boxNow!.context, boxNow!.tools, changes),
  skillVersionFile: async (key: string, hash: string, file: string) => skillVersionFile(boxNow!.context, key, hash, file),
  agentVersion: async (key: string, hash: string) => agentVersion(boxNow!.context, key, hash),
  agentFile: async (home: string, key: string, tool: HarnessId) => agentToolFile(boxNow!.context, boxNow!.tools, home, key, tool),
  applyAgents: async (changes: Change[]) => applyAgents(boxNow!.context, boxNow!.tools, changes),
  applyServers: async (changes: Change[]) => applyServers(boxNow!.context, boxNow!.tools, changes),
  setPluginSkill: async (...args: unknown[]) => {
    pluginCalls.push(args);
    return { reports: [{ tool: args[4] as HarnessId, outcome: (args[5] ? 'skill-on' : 'skill-off') as 'skill-on' | 'skill-off', changed: true, message: 'Switched.', runs: [] }] };
  },
  addSource: async (token: string) => addSource(boxNow!.context, boxNow!.tools, token),
  checkSource: async (id: string) => checkSource(boxNow!.context, async () => boxNow!.tools, id, work => work()),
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

installDom(api, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });

const { setRenderer, state } = await import('../src/app.ts');
const { clickList, drop, endRun } = await import('../src/clicklist.ts');
const { libraryTable } = await import('../src/matrix.ts');
const { forgetSourcePrompts, sources, sourcesPage, whatItDid } = await import('../src/sourcespage.ts');

const draw = () => { rendered = (state.page === 'library' ? libraryTable() : sourcesPage()) as unknown as FakeNode; };
setRenderer(draw);

const flush = async () => {
  for (let i = 0; i < 80 && (i < 3 || state.busy || clickList.running); i++) await new Promise(resolve => setTimeout(resolve, 10));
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
    findById(rendered, `source-turn-on-${sid}-skill-notes`)!.click();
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
    assert.equal(textOf(findById(rendered, 'source-turn-made-profile')), 'Everyday would stop being the profile in use');
    // Everyday the one last switched to (ProfilesView `last`): the band says what every place will then call it, as after the press.
    state.home!.profiles = { ...state.home!.profiles, last: 'p1' };
    draw();
    assert.equal(textOf(findById(rendered, 'source-turn-made-profile')), 'The status bar will say Everyday · changed');
    state.home!.profiles = { ...state.home!.profiles, last: undefined };
    draw();

    const bandBtn = findById(rendered, 'source-turn-made-on')! as FakeNode & { onmouseenter?: (e: unknown) => void };
    bandBtn.onmouseenter?.({ currentTarget: bandBtn });
    assert.match(bandBtn.attrs.title ?? '', /Everyday stays saved but stops being the profile in use\./);

    const sid = sources.view!.sources[0]!.id;
    const rowBtn = findById(rendered, `source-turn-on-${sid}-skill-notes`)! as FakeNode & { onfocus?: (e: unknown) => void };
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

test('A line Central Knot holds the text of has a file mark beside its name, opening that text inside the line, as the Add band’s does under the band; a line coming in or differing has none', async () => {
  const repo = await repository(hosts, 'https://github.com/team/marks');
  await repo.commit({ 'deslop/SKILL.md': skillText('Remove slop.', 'deslop'), 'notes/SKILL.md': skillText('The source’s notes.', 'notes') }, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await put(box, 'claude-cli', { 'SKILL.md': skillText('My own notes.', 'notes') }, [], 'notes');
    await applySkills(box.context, box.tools, [{ key: 'notes', on: true, except: [] }]);
    await openOnBox(box);
    assert.equal(textOf(findById(rendered, 'source-add-title')), 'Add a source', 'the heading does not repeat the field’s label');
    const line = (key: string, state: string) => findNode(rendered, el => el.tag === 'li' && el.dataset.key === key && el.dataset.state === state);
    const markIn = (key: string, state: string) => findNode(line(key, state), el => el.className.split(/\s+/).includes('row-file-btn'));
    const look = await previewSource(box.context, box.tools, 'https://github.com/team/marks');
    assert.ok('token' in look);
    sources.preview = look;
    draw();
    assert.ok(line('deslop', 'make') && line('notes', 'differs'));
    assert.equal(markIn('deslop', 'make'), undefined, 'Comes in, Off: no text in Central Knot yet, so no mark');
    assert.equal(markIn('notes', 'differs'), undefined, 'Central Knot’s notes is a different one, not the source’s: no mark');

    findById(rendered, 'source-add')!.click();
    await flush();
    findById(rendered, 'file-skills-deslop-band')!.click();
    await flush();
    const bands = findNode(rendered, el => el.className.split(/\s+/).includes('bands'));
    assert.match(textOf(findById(bands, 'file-panel-sources')), /Remove slop\./, 'the band’s mark beside deslop opens its text under the band');
    markIn('deslop', 'nothing')!.click();
    await flush();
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
    await flush();
    const panel = textOf(findById(rendered, 'file-panel-sources'));
    assert.match(panel, /You review code\./);
    assert.doesNotMatch(panel, /my way/, 'Claude Code’s edited copy is not what the source’s line opens');
  } finally { await box.cleanup(); }
});

test('Held multi-file rows draw no .source-files inventory; non-held single-file rows draw none; non-held multi-file rows fold all paths behind a count disclosure', async () => {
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
  const multi = await repository(hosts, 'https://github.com/team/deslop-eight');
  await multi.commit(eight, '2026-11-01T10:00:00Z');
  const singles = await repository(hosts, 'https://github.com/team/singles-kit');
  await singles.commit(kitFiles, '2026-11-01T10:00:00Z');
  const box = await sandbox();
  try {
    await openOnBox(box);
    const line = (key: string, rowState: string) => findNode(rendered, el => el.tag === 'li' && el.dataset.key === key && el.dataset.state === rowState);
    const hasFiles = (row: FakeNode | undefined) => !!findNode(row, el => el.classList.contains('source-files') || el.tag === 'details');

    // Non-held single-file agent and MCP server (and single-file skill) in Look draw no .source-files or disclosure.
    const singleLook = await previewSource(box.context, box.tools, 'https://github.com/team/singles-kit');
    assert.ok('token' in singleLook);
    sources.preview = singleLook;
    draw();
    for (const key of ['notes', 'reviewer', 'relay']) {
      const row = line(key, 'make');
      assert.ok(row, `${key} appears in Look`);
      assert.equal(hasFiles(row), false, `single-file non-held ${key} draws no .source-files line or disclosure`);
    }

    // Non-held multi-file skill (8 files) in Look draws a collapsed `8 files` fold that expands to show all 8 filenames.
    const multiLook = await previewSource(box.context, box.tools, 'https://github.com/team/deslop-eight');
    assert.ok('token' in multiLook);
    sources.preview = multiLook;
    draw();
    const lookRow = line('deslop', 'make')!;
    assert.equal(findNode(lookRow, el => el.classList.contains('row-file-btn')), undefined, 'non-held Look row has no file mark');
    const foldEl = findById(lookRow, 'source-files-look-skill-deslop') as (FakeNode & { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }) | undefined;
    assert.ok(foldEl && foldEl.tag === 'details' && foldEl.classList.contains('fold'), 'multi-file non-held row draws a details.fold disclosure');
    assert.equal('open' in foldEl.attrs, false, 'file list disclosure starts collapsed');
    assert.equal(foldEl.attrs.title, undefined, 'no mouse-only title tooltip trap on disclosure');
    const summary = findById(foldEl, 'source-files-toggle-look-skill-deslop');
    assert.ok(summary && summary.tag === 'summary', 'disclosure uses a keyboard-focusable summary control');
    assert.equal(textOf(summary), '8 files', 'disclosure label says 8 files');

    foldEl.ontoggle?.({ currentTarget: { open: true } });
    draw();
    const openedFold = findById(line('deslop', 'make'), 'source-files-look-skill-deslop') as (FakeNode & { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }) | undefined;
    assert.equal('open' in openedFold!.attrs, true, 'toggling open keeps the fold open across redraw');
    const listText = textOf(findNode(openedFold, el => el.classList.contains('source-files')));
    for (const file of Object.keys(eight)) assert.ok(listText.includes(file), `expanded disclosure lists ${file}`);

    openedFold!.ontoggle?.({ currentTarget: { open: false } });
    draw();
    assert.equal('open' in findById(line('deslop', 'make'), 'source-files-look-skill-deslop')!.attrs, false, 'toggling off closes the fold');

    // Leaving the page (forgetSourcePrompts) clears open file folds.
    (findById(line('deslop', 'make'), 'source-files-look-skill-deslop') as FakeNode & { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }).ontoggle?.({ currentTarget: { open: true } });
    forgetSourcePrompts();
    draw();
    assert.equal('open' in findById(line('deslop', 'make'), 'source-files-look-skill-deslop')!.attrs, false, 'forgetSourcePrompts clears open file folds');

    // After Add, deslop is held (`nothing`) with a file mark and ZERO .source-files / disclosure.
    findById(rendered, 'source-add')!.click();
    await flush();
    const heldRow = line('deslop', 'nothing');
    assert.ok(heldRow, 'deslop appears on the saved source row');
    assert.ok(findNode(heldRow, el => el.classList.contains('row-file-btn')), 'held deslop row draws its file mark');
    assert.equal(hasFiles(heldRow), false, 'held deslop row draws no .source-files line or disclosure');

    // Held `same` row also draws its file mark and no .source-files inventory.
    sources.view = { ...sources.view!, sources: sources.view!.sources.map(src => ({ ...src, names: src.names.map(item => ({ ...item, state: 'same' as const })) })) };
    draw();
    const sameRow = line('deslop', 'same');
    assert.ok(sameRow && findNode(sameRow, el => el.classList.contains('row-file-btn')), 'held same row draws its file mark');
    assert.equal(hasFiles(sameRow), false, 'held same row draws no .source-files line or disclosure');
  } finally { await box.cleanup(); }
});

test('Look says Comes in, Off once, moves the source write policy behind Add’s (?) card, hides it when refused, and omits redundant its root folder', async () => {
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
    assert.equal(textOf(findById(preview, 'source-add-info-card')), 'Each comes into Central Knot Off, in no tool, until you turn it on. Nothing is ever written to the source.');
    assert.match(textOf(findNode(preview, el => el.classList.contains('source-where'))), /^Branch main · commit abcdef1$/);
    assert.equal(textOf(findNode(findById(rendered, 'source-s1'), el => el.classList.contains('source-name-state'))), 'Comes in, Off, at the next Sync this source');

    sources.preview = { ...found, token: 'tok2', refused: 'Already added.' };
    draw();
    assert.equal(findById(rendered, 'source-add'), undefined);
    assert.equal(findById(rendered, 'source-add-info'), undefined);
  } finally { await box.cleanup(); }
});
