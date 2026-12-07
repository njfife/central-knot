// A profile held by a plugin that is off in a tool (profilespage.ts wayPast, turnOnControl): the header's line, its control in
// Switch's place and its `(?)` card come from one decision. Where one press turns the plugin on there (pluginline.ts lineControl's
// let-in, the Library line's own act) on the Plugins page's view read for the home on screen, it is `Turn on <plugin> in <Tool>`;
// where it can't, the header says why in view, with the link to the plugin's page. A held row has a control of its own only where
// its plugin or tool isn't the header's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, HomeView, InstalledPlugin, PluginsView, Profile } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
let onNavigate: ((page: string) => void) | undefined;
let savedProfiles: unknown[] = [];
let saveProblem: string | undefined;
let saveReply: ((edit: unknown) => Record<string, unknown>) | undefined;
let switchStopped: string | undefined;
let switchReply: ((id: string, home: string, apply?: boolean) => Record<string, unknown>) | undefined;
let switchCalls: unknown[][] = [];
let nextHome: HomeView | null = null;
let pluginsCalls = 0;
let turnPluginCalls: unknown[][] = [];
let applyCalls: { kind: string; changes: unknown[]; resume: boolean; home: string }[] = [];
let applyReply: ((kind: string, changes: unknown[], resume: boolean, home: string) => Record<string, unknown>) | undefined;
let refreshReply: (() => HomeView) | undefined;
let historyReply: (() => { events: unknown[]; days: number }) | undefined;
let restoreReply: ((id: string, home: string) => Record<string, unknown>) | undefined;
let foundFileReply: ((kind: string, key: string, tool: string) => Record<string, unknown> | null) | undefined;
const { announcement, dispatch } = installDom({
  onNavigate: (fn: (page: string) => void) => { onNavigate = fn; },
  saveProfile: async (edit: unknown) => {
    savedProfiles.push(edit);
    if (saveReply) return saveReply(edit);
    return saveProblem ? { problem: saveProblem } : { id: (edit as { id?: string })?.id, profiles: app.home?.profiles };
  },
  switchProfile: async (id: string, home: string, apply?: boolean) => {
    switchCalls.push([id, home, apply]);
    if (switchReply) return switchReply(id, home, apply);
    return switchStopped ? { stopped: switchStopped } : {};
  },
  applySkills: async (changes: unknown[], resume: boolean, home: string) => {
    applyCalls.push({ kind: 'skills', changes, resume, home });
    return applyReply ? applyReply('skills', changes, resume, home) : { results: [], writes: 0, reloads: [], notices: [] };
  },
  applyServers: async (changes: unknown[], resume: boolean, home: string) => {
    applyCalls.push({ kind: 'mcp', changes, resume, home });
    return applyReply ? applyReply('mcp', changes, resume, home) : { results: [], writes: 0, reloads: [], notices: [] };
  },
  applyAgents: async (changes: unknown[], resume: boolean, home: string) => {
    applyCalls.push({ kind: 'agents', changes, resume, home });
    return applyReply ? applyReply('agents', changes, resume, home) : { results: [], writes: 0, reloads: [], notices: [] };
  },
  refresh: async () => (refreshReply ? refreshReply() : app.home),
  history: async () => (historyReply ? historyReply() : { events: [], days: 30 }),
  restore: async (id: string, home: string) => (restoreReply ? restoreReply(id, home) : { results: [], harnessWrites: 0, reloads: [], notices: [] }),
  skillFoundFile: async (key: string, tool: string) => (foundFileReply ? foundFileReply('skills', key, tool) : { files: ['SKILL.md'], text: `Found skill ${key} in ${tool}.`, directory: `/home/.${tool}/skills/${key}` }),
  serverEntry: async (_home: string, key: string, tool: string) => (foundFileReply ? foundFileReply('mcp', key, tool) : { files: [`${tool}.json`], text: `{"command":"npx","args":["${key}"]}`, directory: `/home/.${tool}/mcp.json` }),
  agentFile: async (_home: string, key: string, tool: string) => (foundFileReply ? foundFileReply('agents', key, tool) : { files: [`${key}.md`], text: `---\nname: ${key}\n---\nPrompt in ${tool}.`, directory: `/home/.${tool}/agents/${key}.md` }),
  selectHome: async () => nextHome,
  plugins: async () => { pluginsCalls++; return null; },
  turnPlugin: async (...args: unknown[]) => { turnPluginCalls.push(args); return { done: [] }; },
  readUsage: async () => ({ at: '2026-11-20T00:00:00.000Z', tools: [] }),
  pluginItemTexts: async (_plugin: string, _market: string, kind: string, name: string) => (kind === 'mcp'
    ? [{ tool: 'claude-cli', text: `{\n  "url": "https://issues.example/${name}"\n}` }]
    : [{ tool: 'claude-cli', text: `---\nname: ${name}\n---\nPrompt for ${name}.\n` }]),
}, { byId: id => findById(rendered, id) ?? null });

const { state: app } = await import('../src/app.ts');
const { profilesPage, profileStatus, rowKey } = await import('../src/profilespage.ts');
const { putPageData } = await import('../src/pagedata.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');

const triage = 'plugin:skill:alpha@team/triage';
/** A home where each tool has alpha installed, with its one skill triage, as `installs` says, and the profile Work ticks triage. */
function homeWith(installs: [HarnessId, Partial<InstalledPlugin>][]): HomeView {
  const kind = { tools: installs.map(([tool]) => tool), items: [], library: {}, gate: { state: 'ready' }, notices: [] };
  return { home: '/home', label: 'Home', mode: 'fixture', sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: installs.map(([tool]) => tool) }, skills: kind, mcp: kind, agents: kind,
    pluginItems: installs.map(([tool, install]) => ({ tool, plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'triage', description: '' }], ...install })),
    profiles: { profiles: [{ id: 'work', name: 'Work', items: [triage], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
}
/** The Plugins page's view, read for the home on screen: alpha listed and installed off in each of `tools`, its boxes free to act unless `patch` says otherwise. */
const viewWith = (tools: HarnessId[], patch: Partial<PluginsView> = {}) => ({ home: '/home', canWrite: true, tools, clis: Object.fromEntries(tools.map(tool => [tool, true])),
  marketplaces: [{ source: '/market', name: 'team', kind: 'folder', plugins: [{ name: 'alpha' }], states: { alpha: Object.fromEntries(tools.map(tool => [tool, { state: 'installed', off: true }])) },
    switches: { alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: tools }, tools: Object.fromEntries(tools.map(tool => [tool, { wanted: false, has: 'whole', takes: true }])) } } }],
  ...patch } as unknown as PluginsView);
const all = (node: unknown, match: (el: FakeNode) => boolean): FakeNode[] => (!node || typeof node !== 'object' ? []
  : [...((node as FakeNode).tag && match(node as FakeNode) ? [node as FakeNode] : []), ...((node as FakeNode).children ?? []).flatMap(child => all(child, match))]);
/** As drawn: the header's line, then each way past it, header first, as its id and words, then the held row's notes: those with a press under its name, then those its opened row (›) holds. */
function drawn() {
  rendered = profilesPage() as unknown as FakeNode;
  const ways = all(rendered, el => /^(profile-turn-on|profile-open-plugin|pf-turn-on-|pf-plugin-)/.test(el.attrs?.id ?? '')).map(el => `${el.attrs.id}: ${textOf(el)}`);
  const notes = () => all(rendered, el => el.className.split(/\s+/).includes('pf-note')).map(textOf);
  const opened = findById(rendered, `pf-tools-${triage}`) ? (openRow(triage), notes()) : notes();
  if (findById(rendered, `pf-row-details-${triage}`)) openRow(triage);
  rendered = profilesPage() as unknown as FakeNode;
  return [textOf(findById(rendered, 'profile-preview')), ...ways, ...opened];
}
/** Presses an All row's › and draws the page again (no renderer is set here): its opened row, or undefined once closed. */
function openRow(id: string) {
  findById(rendered, `pf-tools-${id}`)!.click();
  rendered = profilesPage() as unknown as FakeNode;
  return findById(rendered, `pf-row-details-${id}`);
}
const card = () => textOf(findById(rendered, 'profile-preview-info-card'));
const previewLinks = (root = rendered) => all(findById(root, 'profile-preview'), el => el.classList.contains('section-jump-link')).map(textOf);

test('A held profile offers in Switch’s place the one press that turns its plugin on where the Library line would; its row says why, with no second press', () => {
  // Off in Codex or Copilot CLI, or kept off in Claude Code by the plugins record: one press, once the view read for this home is in.
  for (const [tool, name, install] of [['codex-cli', 'Codex', { off: true }], ['copilot-cli', 'Copilot CLI', { off: true }], ['claude-cli', 'Claude Code', { off: true, keptOff: true }]] as const) {
    app.home = homeWith([[tool, install]]);
    resetMarket();
    assert.deepEqual(drawn(), [`Can’t switch · alpha is off in ${name}`, 'profile-open-plugin: Open alpha', `Its plugin is off in ${name}.`], `${name}: before the Plugins page’s view is read, the link`);
    putPageData(market.read, viewWith([tool]));
    assert.deepEqual(drawn(), [`Can’t switch · alpha is off in ${name}`, `profile-turn-on: Turn on alpha in ${name}`, `Its plugin is off in ${name}.`], `${name}: its box can act, so one press`);
  }
  // The (?) card says what the press does, as its hover does: not that it can't be switched from here.
  assert.equal(card(), 'Turns alpha on in Claude Code, as its own switch there does.');
  app.home = homeWith([['codex-cli', { off: true }]]);
  putPageData(market.read, viewWith(['codex-cli']));
  drawn();
  assert.equal(card(), 'Turns alpha on in Codex, as its own switch there does. Its items come on with it there, except those their own switch keeps off; Switch then turns off the ones this profile leaves out, wherever they can be switched.');
  assert.equal(findById(rendered, 'profile-turn-on')?.attrs.title, card());
  // While that view is read again, or after a read that failed, what it says may be gone: the link, until a read answers.
  for (const state of ['reading', 'failed'] as const) {
    market.read.state = state;
    assert.deepEqual(drawn().slice(1, 2), ['profile-open-plugin: Open alpha'], state);
  }
});

test('Where one press can’t clear it, the header says why in view, with the link; a second plugin or tool held gets its own press on its row', () => {
  app.home = homeWith([['codex-cli', { off: true }]]);
  const off = (patch: Partial<PluginsView>) => { putPageData(market.read, viewWith(['codex-cli'], patch)); return drawn().slice(0, 2); };
  assert.deepEqual(off({ clis: { 'codex-cli': false } }), ['Can’t switch · No Codex command-line tool here', 'profile-open-plugin: Open alpha']);
  assert.deepEqual(off({ canWrite: false, reason: 'Preview only.' }), ['Can’t switch · this home can only be previewed', 'profile-open-plugin: Open alpha']);
  assert.deepEqual(off({ marketplaces: [] }), ['Can’t switch · alpha’s marketplace isn’t added here', 'profile-open-plugin: Open alpha']);
  // No listing has alpha (no catalog says it dropped it): the short line and its hover give one reason (pluginline.ts hasIt).
  assert.equal(findById(rendered, 'profile-open-plugin')?.attrs.title, 'Off in Codex. Its marketplace “team” isn’t added in Central Knot or in any tool here, so it can’t be turned on from here.');
  // Its catalog read and no longer listing it (gone), Codex still turns its copy on: one press, and no word that its marketplace isn't added.
  const dropped = viewWith(['codex-cli']);
  Object.assign(dropped.marketplaces[0]!, { fetchedAt: '2026-11-20T00:00:00.000Z', plugins: [{ name: 'alpha', description: 'Stays installed as it is until you uninstall it.', gone: true }] });
  putPageData(market.read, dropped);
  assert.deepEqual(drawn().slice(0, 2), ['Can’t switch · alpha is off in Codex', 'profile-turn-on: Turn on alpha in Codex']);
  // Off in Codex and in Copilot CLI: the header's press is for the first its line names; Copilot CLI's row has its own.
  app.home = homeWith([['copilot-cli', { off: true }], ['codex-cli', { off: true }]]);
  putPageData(market.read, viewWith(['copilot-cli', 'codex-cli']));
  assert.deepEqual(drawn(), ['Can’t switch · alpha is off in Copilot CLI and 1 more', 'profile-turn-on: Turn on alpha in Copilot CLI', `pf-turn-on-${triage}-codex-cli: Turn on alpha in Codex`,
    'Its plugin is off in Codex. Turn on alpha in Codex', 'Its plugin is off in Copilot CLI.']);
  // Off in Claude Code without the record keeping it off: the profile turns the plugin whole there, so nothing is held.
  app.home = homeWith([['claude-cli', { off: true }]]);
  putPageData(market.read, viewWith(['claude-cli']));
  assert.deepEqual(drawn().filter(said => said.startsWith('profile-') || said.startsWith('pf-')), []);
});

test('With no profile in use, the page opens the one last switched to, titled as changed with its (?), and so does Edit profiles… in the status bar’s menu', async () => {
  const { newItem } = await import('../src/library.ts');
  const { profileState } = await import('../src/app.ts');
  const { profileStatus } = await import('../src/profilespage.ts');
  // notes is On and neither First nor Last has it, so neither is in use; Last was switched to last (ProfilesView `last`).
  const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
  app.home = { ...base, skills: kind({ notes: { ...newItem('notes', 'notes'), on: true } }), mcp: kind({}), agents: kind({}),
    profiles: { profiles: [{ id: 'first', name: 'First', items: [], switchesPluginItems: true }, { id: 'last', name: 'Last', items: [], switchesPluginItems: true }], plugins: [], last: 'last' } } as unknown as HomeView;
  profileState.open = undefined;
  rendered = profilesPage() as unknown as FakeNode;
  const title = all(rendered, el => el.tag === 'h2')[0];
  assert.equal(title?.children.slice(0, 2).map(textOf).join(''), 'Last · changed', 'opened by default, before First');
  // Nothing is in Last, so it can't be switched to: its card makes no promise of a switch.
  assert.equal(textOf(findById(rendered, 'profile-changed-title-info-card')), 'What is on differs from Last, the profile in use. Last itself is as you saved it.');
  // Its row in the list says it as every other place does, its name cut, never the words.
  const row = findById(rendered, 'profile-row-last');
  assert.deepEqual([textOf(findNode(row, el => el.className.split(/\s+/).includes('profile-row-head'))), findNode(row, el => el.className.includes('profile-changed '))], ['Last · changed', undefined]);
  // Edit profiles… opens it too, whichever profile was open.
  rendered = profileStatus() as unknown as FakeNode;
  findById(rendered, 'status-profile')?.onclick?.({ stopPropagation() {} });
  rendered = profileStatus() as unknown as FakeNode;
  profileState.open = 'first';
  app.page = 'library';
  findById(rendered, 'status-profile-edit')?.onclick?.({});
  assert.deepEqual([app.page, profileState.open], ['profiles', 'last'], 'it lands on Profiles, with Last open');
});

const { newItem } = await import('../src/library.ts');
function changedHome(home = '/home') {
  const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
  return { ...base, home, skills: kind({ notes: { ...newItem('notes', 'notes'), on: true }, standup: { ...newItem('standup', 'standup'), on: true } }), mcp: kind({}), agents: kind({}),
    profiles: { profiles: [{ id: 'last', name: 'Last', items: ['skill:notes'], switchesPluginItems: true }, { id: 'other', name: 'Other', items: ['skill:standup'], switchesPluginItems: true }], plugins: [], last: 'last' } } as unknown as HomeView;
}

test('Status bar menu frames three profiles with one rule after changed acts and one before Edit profiles…, and pressing a non-changed wholly held profile reads its refusal', async () => {
  const { profileStatus } = await import('../src/profilespage.ts');
  const three = changedHome();
  three.profiles.profiles.splice(1, 0, { id: 'first', name: 'First', items: ['skill:standup'], switchesPluginItems: true });
  app.home = three;
  const toggleMenu = () => { findById(profileStatus() as unknown as FakeNode, 'status-profile')?.onclick?.({ stopPropagation() {} }); return profileStatus() as unknown as FakeNode; };
  rendered = toggleMenu();
  try {
    const kids = (findNode(rendered, el => el.className.split(/\s+/).includes('pf-menu'))?.children ?? []).map(el => {
      const node = el as FakeNode;
      if (node.className.split(/\s+/).includes('pf-menu-row')) return `row:${(node.children[0] as FakeNode)?.attrs?.id}`;
      return node.attrs?.id || node.className;
    });
    assert.deepEqual(kids, ['pf-menu-head', 'status-profile-switch-back', 'status-profile-see-changes', 'pf-menu-sep', 'row:status-profile-first', 'row:status-profile-other', 'pf-menu-sep', 'status-profile-edit']);
  } finally { toggleMenu(); }
  // Non-changed wholly held profile keeps its clickable name row, and pressing it announces the refusal.
  const held = homeWith([['codex-cli', { off: true }]]);
  app.home = held;
  switchStopped = 'alpha is off in Codex. Nothing was switched.';
  rendered = toggleMenu();
  try {
    findById(rendered, 'status-profile-work')?.onclick?.({ detail: 1 });
    await new Promise(done => setImmediate(done));
    assert.equal(textOf(announcement), switchStopped);
  } finally { switchStopped = undefined; if (findNode(profileStatus() as unknown as FakeNode, el => el.className.split(/\s+/).includes('pf-menu'))) toggleMenu(); }
});

test('See changes… saves an unblurred rename through saveRename (skipping unchanged names, surfacing failures), clears Find/delete and closes the menu', async () => {
  const { profileState } = await import('../src/app.ts');
  const { profileStatus } = await import('../src/profilespage.ts');
  const runSeeChanges = async (typed: string) => {
    savedProfiles = [];
    app.page = 'profiles';
    profileState.open = 'other';
    profileState.confirmDelete = 'other';
    profileState.renaming = 'other';
    const input = findById(profilesPage() as unknown as FakeNode, 'profile-name') as unknown as { oninput?: (e: unknown) => void; onblur?: (e: unknown) => void };
    input?.oninput?.({ target: { value: typed } });
    onNavigate?.('settings');
    input?.onblur?.({ target: { value: typed, isConnected: false } });
    assert.deepEqual(savedProfiles, [], 'disconnected blur on Settings shortcut did not save the rename');
    findById(profileStatus() as unknown as FakeNode, 'status-profile')?.onclick?.({ stopPropagation() {} });
    findById(profileStatus() as unknown as FakeNode, 'status-profile-see-changes')?.onclick?.({});
    await new Promise(done => setImmediate(done));
  };
  app.home = changedHome();
  (findById(profilesPage() as unknown as FakeNode, 'profile-find') as unknown as { oninput?: (e: unknown) => void })?.oninput?.({ target: { value: 'zzz' } });
  await runSeeChanges(' Other ');
  assert.deepEqual(savedProfiles, [], 'an unchanged rename saves nothing');
  await runSeeChanges('Other Renamed');
  rendered = profilesPage() as unknown as FakeNode;
  assert.deepEqual([savedProfiles, app.page, profileState.open, profileState.confirmDelete, profileState.renaming, profileState.draft, (findById(rendered, 'profile-find') as unknown as { value?: string })?.value, !!findById(profileStatus() as unknown as FakeNode, 'status-profile-see-changes')],
    [[{ id: 'other', name: 'Other Renamed' }], 'profiles', 'last', undefined, undefined, undefined, '', false]);
  // Read-only or failing save: not silently dropped, leaves the blur's failure announced.
  app.home = { ...app.home, sync: { ...app.home.sync, access: { allowed: false, reason: 'Preview only.' } } };
  saveProblem = 'Preview only.';
  try {
    await runSeeChanges('Other ReadOnly');
    assert.deepEqual([savedProfiles, textOf(announcement)], [[{ id: 'other', name: 'Other ReadOnly' }], 'Preview only.']);
  } finally { saveProblem = undefined; }
});

test('Leaving Profiles ends only See changes…’s pin; the page toggle’s pin survives leaving, and no pin survives another home', async () => {
  const { loadHome, profileState, showPage } = await import('../src/app.ts');
  const { profileStatus } = await import('../src/profilespage.ts');
  const homeA = changedHome();
  app.home = homeA;
  app.page = 'library';
  findById(profileStatus() as unknown as FakeNode, 'status-profile')?.onclick?.({ stopPropagation() {} });
  findById(profileStatus() as unknown as FakeNode, 'status-profile-see-changes')?.onclick?.({});
  const pinnedOff = () => profileState.changes?.off;
  assert.deepEqual(pinnedOff(), ['skill:standup'], 'See changes… pins Changes');
  showPage('library');
  showPage('profiles');
  assert.equal(pinnedOff(), undefined, 'See changes… pin ends on leaving Profiles');
  findById(profilesPage() as unknown as FakeNode, 'profile-changes')?.onclick?.({});
  assert.deepEqual(pinnedOff(), ['skill:standup'], 'page toggle pins Changes');
  showPage('library');
  showPage('profiles');
  const ownSurvived = pinnedOff();
  if (!profileState.changes) findById(profilesPage() as unknown as FakeNode, 'profile-changes')?.onclick?.({});
  nextHome = { ...homeWith([['codex-cli', {}]]), home: '/other-home', profiles: { profiles: [], plugins: [] } } as unknown as HomeView;
  await loadHome('actual');
  nextHome = homeA;
  await loadHome('fixture');
  assert.deepEqual([ownSurvived, profileState.changes], [['skill:standup'], undefined], 'page toggle pin survives leaving Profiles, and no pin survives switching to another home and back');
});

test('Marks cover own items, folded plugin skills, Pi-linked copies, and plugin agents and servers; rowKey keeps server case; mark binds only last few letters; Escape and empty draws keep state true', async t => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const { pageRows } = await import('../src/pluginrows.ts');
  const { pluginLive } = await import('../src/profileplan.ts');
  const draw = () => (rendered = profilesPage() as unknown as FakeNode);
  setRenderer(() => { draw(); });
  try {
    const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
    const held = (key: string, source?: string) => ({ ...newItem(key, key), on: true, hash: `h-${key}`, ...(source ? { source } : {}) });
    const fact = (key: string, extra = {}) => ({ key, name: key, on: true, copies: {}, except: [], ...extra });
    const longWord = 'supercalifragilisticexpialidocious';
    const allWork = ['skill:triage', `skill:${longWord}`, 'mcp:docs', 'agent:reviewer', 'plugin:skill:alpha@team/triage', 'plugin:skill:alpha@team/placed', 'plugin:mcp:alpha@team/Issues', 'plugin:agent:alpha@team/helper'];
    // Work is in use (ticks every live item); Other is not. Own triage has Claude Code through plugin alpha so pageRows folds alpha@team/triage onto it.
    const home = app.home = {
      home: '/tmp/profiles-files-home', readId: 1, snapshots: [],
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], managed: tools },
      skills: { tools, items: [fact('triage', { plugin: { 'claude-cli': { plugin: 'alpha', marketplace: 'team' } } }), fact(longWord), fact('placed')],
        library: { triage: held('triage'), [longWord]: held(longWord), placed: held('placed', 'p1') }, gate: { state: 'ready' } },
      mcp: { tools, items: [fact('docs')], library: { docs: held('docs') }, gate: { state: 'ready' } },
      agents: { tools, items: [fact('reviewer')], library: { reviewer: held('reviewer') }, gate: { state: 'ready' } },
      pluginItems: [{ tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, version: '2.0.0',
        items: [{ kind: 'skill', name: 'Triage', description: '', path: 'skills/triage' }, { kind: 'mcp', name: 'Issues', description: '' }, { kind: 'agent', name: 'Helper', description: '' }] }],
      profiles: { profiles: [{ id: 'work', name: 'Work', items: allWork, switchesPluginItems: true }, { id: 'other', name: 'Other', items: ['skill:triage'], switchesPluginItems: true }],
        plugins: [{ id: 'p1', source: '/market', marketName: 'team', plugin: 'alpha', on: true }] },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'work';
    const rowOfItem = (id: string) => findNode(rendered, el => el.dataset?.item === id);
    const has = (id: string, part: string) => !!findNode(rowOfItem(id), el => el.classList.contains(part));
    const markOf = (id: string) => findNode(rowOfItem(id), el => el.classList.contains('row-file-btn'));
    draw();
    await t.test('rowKey shares the Library’s key rule (keeps MCP server case)', () => {
      const plugged = pluginLive(home);
      assert.deepEqual([rowKey(plugged.find(item => item.kind === 'mcp')!), pageRows(home, 'mcp').rows[0]!.key, rowKey(plugged.find(item => item.name === 'Triage')!)],
        ['alpha@team/Issues', 'alpha@team/Issues', 'alpha@team/triage']);
    });
    await t.test('marks cover folded plugin skills and plugin servers and agents, open their text under the row, and bind only the last few letters of a long word', async () => {
      assert.equal(pageRows(home, 'skills').rows.length, 0);
      assert.deepEqual(['skill:triage', 'mcp:docs', 'agent:reviewer', 'plugin:skill:alpha@team/triage', 'plugin:skill:alpha@team/placed', 'plugin:mcp:alpha@team/Issues', 'plugin:agent:alpha@team/helper'].map(id => has(id, 'row-file-btn')),
        [true, true, true, true, true, true, true]);
      const longRow = rowOfItem(`skill:${longWord}`);
      const keep = findNode(longRow, el => el.classList.contains('pf-mark-keep'));
      assert.deepEqual([textOf(findNode(longRow, el => el.classList.contains('pf-name-text'))), textOf(keep), !!findNode(keep, el => el.classList.contains('row-file-btn'))],
        [longWord, 'ious', true]);
      markOf('plugin:mcp:alpha@team/Issues')!.click();
      await new Promise(done => setImmediate(done));
      const serverRow = rowOfItem('plugin:mcp:alpha@team/Issues');
      assert.deepEqual([serverRow?.classList.contains('file-anchored'), textOf(findNode(serverRow, el => el.classList.contains('file-open-now'))), textOf(findNode(serverRow, el => el.classList.contains('file-open-name'))), textOf(findNode(serverRow, el => el.tag === 'pre'))],
        [true, 'alpha 2.0.0', 'Claude Code’s copy', '{\n  "url": "https://issues.example/Issues"\n}']);
      markOf('plugin:agent:alpha@team/helper')!.click();
      await new Promise(done => setImmediate(done));
      const agentRow = rowOfItem('plugin:agent:alpha@team/helper');
      assert.deepEqual([agentRow?.classList.contains('file-anchored'), textOf(findNode(agentRow, el => el.tag === 'pre'))],
        [true, '---\nname: Helper\n---\nPrompt for Helper.\n']);
      const escEvent = { key: 'Escape', defaultPrevented: false, preventDefault() { escEvent.defaultPrevented = true; } };
      dispatch('keydown', escEvent);
      assert.deepEqual([has('plugin:agent:alpha@team/helper', 'details-file-only'), markOf('plugin:agent:alpha@team/helper')?.focused], [false, 1]);
    });
    await t.test('Rename and active Delete confirmation claim Escape, stale Delete confirmation after Edit profiles… does not, and switching/empty draws clear the place', () => {
      markOf('skill:triage')!.click();
      const esc = (extra = {}) => ({ key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra });
      profileState.renaming = 'work';
      draw();
      const renameEsc = esc({ target: { value: 'Work' } });
      (findById(rendered, 'profile-name') as FakeNode & { onkeydown?: (e: unknown) => void }).onkeydown?.(renameEsc);
      dispatch('keydown', renameEsc);
      assert.deepEqual([profileState.renaming, has('skill:triage', 'details-file-only')], [undefined, true]);
      profileState.confirmDelete = 'work';
      draw();
      dispatch('keydown', esc());
      assert.deepEqual([profileState.confirmDelete, has('skill:triage', 'details-file-only')], [undefined, true]);
      // Arm Delete on a profile not in use, choose Edit profiles… from the status bar's menu, open a file on Work (in use), press Escape: file closes, Delete isn't focused.
      profileState.open = 'other';
      profileState.confirmDelete = 'other';
      draw();
      let status = profileStatus() as unknown as FakeNode;
      findById(status, 'status-profile')?.onclick?.({ stopPropagation() {} });
      status = profileStatus() as unknown as FakeNode;
      findById(status, 'status-profile-edit')?.onclick?.({});
      markOf('skill:triage')!.click();
      dispatch('keydown', esc());
      assert.deepEqual([profileState.open, has('skill:triage', 'details-file-only'), findById(rendered, 'profile-more')?.focused], ['work', false, 0]);
      markOf('skill:triage')!.click();
      findById(rendered, 'profile-row-other')!.click();
      assert.equal(findNode(rendered, el => el.classList.contains('details-file-only')), undefined);
      // Opening Other defaults to Changes (where unchanged triage is hidden); switch to All to test Find clearing its file mark.
      assert.ok(profileState.changes, 'opening not-in-use Other defaults to Changes');
      findById(rendered, 'profile-all-items')!.click();
      markOf('skill:triage')!.click();
      (findById(rendered, 'profile-find') as FakeNode & { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'zzz-none' } });
      findById(rendered, 'profile-find-clear')!.click();
      assert.equal(findNode(rendered, el => el.classList.contains('details-file-only')), undefined);
      markOf('skill:triage')!.click();
      const savedList = home.profiles.profiles;
      home.profiles.profiles = [];
      draw();
      home.profiles.profiles = savedList;
      draw();
      assert.equal(findNode(rendered, el => el.classList.contains('details-file-only')), undefined);
    });
  } finally { setRenderer(() => {}); }
});

const visibleText = (node: unknown): string => (!node ? '' : typeof node === 'string' ? node
  : (node as FakeNode).classList?.contains('info-card') ? '' : ((node as FakeNode).children ?? []).map(visibleText).join(''));

test('Shared-name clash shows a compact inline note with full explanation and remedy behind (?)', async () => {
  const { profileState } = await import('../src/app.ts');
  const makeHome = (serversOff: string[] = []): HomeView => {
    const tools: HarnessId[] = ['copilot-cli'];
    const empty = { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] };
    return {
      home: '/home', label: 'Home', mode: 'fixture',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: empty, agents: empty,
      mcp: { ...empty, items: [{ key: 'issues', name: 'issues', on: true, copies: {}, except: [] }], library: { issues: { ...newItem('issues', 'issues'), on: true } } },
      pluginItems: [
        { tool: 'copilot-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, serversOff,
          items: [{ kind: 'mcp', name: 'issues', description: '' }, { kind: 'mcp', name: 'shared', description: '' }] },
        { tool: 'copilot-cli', plugin: 'beta', marketName: 'team', source: '/market', listed: true,
          items: [{ kind: 'mcp', name: 'shared', description: '' }] },
      ],
      profiles: { profiles: [{ id: 'mine', name: 'Mine', items: ['mcp:issues', 'plugin:mcp:beta@team/shared'], switchesPluginItems: true }], plugins: [] },
    } as unknown as HomeView;
  };
  const issuesId = 'plugin:mcp:alpha@team/issues', sharedId = 'plugin:mcp:alpha@team/shared';
  // The note has no press, so it is in the row's opened details (›).
  const noteOf = (id: string) => findNode(findById(rendered, `pf-row-details-${id}`) ?? openRow(id), el => el.classList.contains('pf-note'));
  profileState.open = 'mine';
  app.home = makeHome([]);
  rendered = profilesPage() as unknown as FakeNode;
  const ownNote = noteOf(issuesId);
  assert.equal(visibleText(ownNote), 'Stays on in Copilot CLI · same name');
  assert.equal(ownNote?.attrs.title, undefined, 'remedy moves out of native title into (?) card');
  assert.equal(textOf(findById(rendered, `pf-same-${issuesId}-copilot-cli-card`)),
    'Copilot CLI runs the plugin’s “issues” instead of yours (same name). To use yours there, rename one of the two or turn the plugin off in Copilot CLI.');
  const pluginNote = noteOf(sharedId);
  assert.equal(visibleText(pluginNote), 'Stays on in Copilot CLI · same name');
  assert.equal(textOf(findById(rendered, `pf-same-${sharedId}-copilot-cli-card`)),
    'beta shares the name “shared” in Copilot CLI.');
  app.home = makeHome(['issues']);
  rendered = profilesPage() as unknown as FakeNode;
  assert.equal(visibleText(noteOf(issuesId)), 'Turns on in Copilot CLI · same name');
  assert.equal(textOf(findById(rendered, `pf-same-${issuesId}-copilot-cli-card`)),
    'Copilot CLI runs the plugin’s “issues” instead of yours (same name). To use yours there, rename one of the two or turn the plugin off in Copilot CLI.');
  openRow(issuesId);
});

test('A section head with a tool lacking per-item plugin switches puts its explanation behind (?) instead of a standing row', async () => {
  const { profileState } = await import('../src/app.ts');
  const base = homeWith([['copilot-cli', { items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'agent', name: 'reviewer', description: '' }] }]]);
  app.home = { ...base, profiles: { profiles: [{ id: 'work', name: 'Work', items: [triage], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
  profileState.open = 'work';
  rendered = profilesPage() as unknown as FakeNode;
  assert.deepEqual(all(rendered, el => el.classList.contains('pf-kind-note')), [], 'no standing kind-note bar');
  const agentHead = all(rendered, el => el.classList.contains('pf-section')).find(el => textOf(findNode(el, n => n.tag === 'strong')) === 'Agents');
  assert.ok(findById(agentHead, 'pf-kind-agent-info'), 'Agents section head carries the (?) mark');
  assert.equal(textOf(findById(rendered, 'pf-kind-agent-info-card')),
    'Copilot CLI has no switch for a single agent of a plugin, so a plugin’s agents stay on there.');
  assert.equal(findById(rendered, 'pf-kind-skill-info'), undefined, 'Skills head has no (?) when Copilot CLI switches single skills');
  const reviewerRow = findNode(rendered, el => el.dataset?.item === 'plugin:agent:alpha@team/reviewer');
  assert.deepEqual(all(reviewerRow, el => el.classList.contains('pf-note')).map(visibleText), [], 'no press: in its opened row');
  const openedReviewer = openRow('plugin:agent:alpha@team/reviewer');
  assert.deepEqual([all(openedReviewer, el => el.classList.contains('pf-details-line')).map(textOf), all(openedReviewer, el => el.classList.contains('pf-note')).map(visibleText)],
    [['reviewer stays on in Copilot CLI through alpha.'], []]);
  openRow('plugin:agent:alpha@team/reviewer');
});

test('Opening a not-in-use profile defaults to Changes with [Changes] [All M] beside the summary, idempotent toggles, and no silent reset on re-clicking the open row', async () => {
  const { profileState, setRenderer, showPage } = await import('../src/app.ts');
  const draw = () => (rendered = profilesPage() as unknown as FakeNode);
  setRenderer(() => { draw(); });
  try {
    const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
    app.home = { ...base, home: '/home-p5a-1', skills: kind({
      notes: { ...newItem('notes', 'notes'), on: true },
      standup: { ...newItem('standup', 'standup'), on: true },
      draft: { ...newItem('draft', 'draft'), on: false },
    }), mcp: kind({}), agents: kind({}),
      profiles: { profiles: [
        { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:standup'], switchesPluginItems: true },
        { id: 'focus', name: 'Focus', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true },
        { id: 'empty', name: 'Empty', items: [], switchesPluginItems: true },
      ], plugins: [] } } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    draw();
    assert.equal(findById(rendered, 'profile-changes'), undefined, 'in-use profile shows no Changes toggle');
    // Clicking Focus opens on Changes automatically, with [Changes] [All 3] on the header's second row (Row C), beside Find.
    findById(rendered, 'profile-row-focus')!.click();
    const subtitle = findNode(rendered, el => el.classList.contains('profile-row-c'));
    const findBarEl = findById(rendered, 'profile-find')?.closest('.toolbar');
    assert.deepEqual([
      !!findById(subtitle, 'profile-changes'),
      !!findById(subtitle, 'profile-all-items'),
      findById(findBarEl, 'profile-changes'),
      textOf(findById(rendered, 'profile-changes')),
      textOf(findById(rendered, 'profile-all-items')),
      findById(rendered, 'profile-changes')?.attrs['aria-pressed'],
      findById(rendered, 'profile-all-items')?.attrs['aria-pressed'],
      all(rendered, el => 'item' in (el.dataset ?? {})).map(el => el.dataset.item),
    ], [true, true, undefined, 'Changes', 'All3', 'true', 'false', ['skill:draft', 'skill:standup']]);
    const changes = () => profileState.changes;
    // Clicking [Changes] while already selected is idempotent (preserves pin and fromMenu).
    const pinRef = changes();
    findById(rendered, 'profile-changes')!.click();
    assert.strictEqual(changes(), pinRef, 'Changes button is idempotent when active');
    // Auto-pin survives leaving Profiles and returning.
    showPage('library');
    showPage('profiles');
    assert.deepEqual(changes()?.on, ['skill:draft'], 'auto-pin survives leaving Profiles');
    // Clicking [All 3] clears pin to All; clicking already-selected Focus row does NOT reset All.
    findById(rendered, 'profile-all-items')!.click();
    assert.deepEqual([changes(), findById(rendered, 'profile-changes')?.attrs['aria-pressed'], findById(rendered, 'profile-all-items')?.attrs['aria-pressed'],
      all(rendered, el => 'item' in (el.dataset ?? {})).length], [undefined, 'false', 'true', 3]);
    findById(rendered, 'profile-row-focus')!.click();
    assert.equal(changes(), undefined, 're-clicking the already-selected list row does not silently re-pin Changes');
    // Narrow picker also defaults a not-in-use profile to Changes and clears for in-use.
    (findById(rendered, 'profile-picker') as FakeNode & { onchange?: (e: unknown) => void })?.onchange?.({ target: { value: 'everyday' } });
    assert.deepEqual([profileState.open, changes()], ['everyday', undefined]);
    (findById(rendered, 'profile-picker') as FakeNode & { onchange?: (e: unknown) => void })?.onchange?.({ target: { value: 'focus' } });
    assert.deepEqual([profileState.open, changes()?.on], ['focus', ['skill:draft']]);
    // Opening in-use Everyday or empty Empty stays on All and clears any prior pin.
    findById(rendered, 'profile-row-everyday')!.click();
    assert.deepEqual([profileState.open, changes()], ['everyday', undefined]);
    findById(rendered, 'profile-row-focus')!.click();
    assert.ok(changes());
    findById(rendered, 'profile-row-empty')!.click();
    assert.deepEqual([profileState.open, changes()], ['empty', undefined]);
  } finally { setRenderer(() => {}); profileState.changes = undefined; }
});

test('Status bar menu expands rows in place with disambiguated names, four a group, keeps 1-click switch & Arrow keys, and clears expansion on close or refresh loss', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
    const skillLib: Record<string, unknown> = { shared: { ...newItem('shared', 'shared'), on: false } };
    const mcpLib: Record<string, unknown> = { shared: { ...newItem('shared', 'shared'), on: true } };
    for (let i = 1; i <= 32; i++) {
      const k = `s${String(i).padStart(2, '0')}`;
      skillLib[k] = { ...newItem(k, k), on: true };
    }
    // Everyday is in use; Focus turns on skill:shared, turns off 32 skills + mcp:shared (34 changes total; mcp:shared is past Turns off's first four).
    app.home = { ...base, home: '/home-p5a-menu', skills: kind(skillLib), mcp: kind(mcpLib), agents: kind({}),
      profiles: { profiles: [
        { id: 'everyday', name: 'Everyday', items: ['mcp:shared', ...Object.keys(skillLib).filter(k => k !== 'shared').map(k => `skill:${k}`)], switchesPluginItems: true },
        { id: 'focus', name: 'Focus', items: ['skill:shared'], switchesPluginItems: true },
      ], plugins: [] } } as unknown as HomeView;
    const activeId = () => (document.activeElement as unknown as FakeNode)?.attrs?.id;
    const sendKey = (key: string) => {
      const menu = findById(statusNode, 'status-profile-menu') as FakeNode & { onkeydown?: (e: unknown) => void };
      let prevented = false;
      menu.onkeydown?.({ key, preventDefault() { prevented = true; } });
      return prevented;
    };
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.ok(findById(statusNode, 'status-profile-menu'), 'menu scroll container has stable id');
    assert.equal(activeId(), 'status-profile-everyday', 'opening menu focuses the in-use profile');
    assert.equal(findById(statusNode, 'status-profile-more-everyday'), undefined, 'in-use profile has no expand chevron');
    const more = findById(statusNode, 'status-profile-more-focus')!;
    assert.deepEqual([more?.attrs.tabindex, more?.attrs['aria-expanded'], more?.attrs.title], ['-1', 'false', 'Show what changes']);
    // Expanding via chevron focuses the expanded row's primary .pf-menu-item (not leaving Everyday focused above), renders Turns on/Turns off,
    // disambiguates `shared · skill` though its twin is past the cap, shows a group's first three names and how many more past four, and
    // puts actions outside .pf-menu-item.
    more.click();
    assert.equal(activeId(), 'status-profile-focus', 'expanding via chevron moves focus to the expanded row’s primary item');
    const panel = findById(statusNode, 'status-profile-changes-focus')!;
    assert.ok(panel, 'expanded changes panel rendered');
    const entries = all(panel, el => el.classList.contains('pf-menu-change-item')).map(textOf);
    assert.equal(entries.length, 4, 'Turns on’s one name and Turns off’s first three');
    assert.equal(entries[0], 'shared · skill', 'duplicate name disambiguated though its twin is past the cap');
    assert.equal(all(panel, el => el.classList.contains('pf-menu-changes-line')).map(textOf)[1], 's01, s02, s03 and 30 more');
    const swBtn = findById(panel, 'status-profile-changes-switch-focus')!;
    const openBtn = findById(panel, 'status-profile-changes-open-focus')!;
    assert.deepEqual([textOf(swBtn), textOf(openBtn), swBtn.classList.contains('pf-menu-item'), openBtn.classList.contains('pf-menu-item')],
      ['Switch to Focus', 'Open in Profiles…', false, false]);
    assert.ok(findById(statusNode, 'status-profile-focus')?.classList.contains('pf-menu-item'));
    assert.equal(findById(statusNode, 'status-profile-edit'), undefined, 'Edit profiles… footer hidden while candidate panel with Open in Profiles… is expanded');
    // Keyboard navigation: ArrowUp/ArrowDown from inside .pf-menu-changes resolves from owning .pf-menu-row's anchor, and ArrowLeft collapses and returns focus to it.
    openBtn.focus();
    assert.equal(sendKey('ArrowUp'), true);
    assert.equal(activeId(), 'status-profile-everyday', 'ArrowUp from inside expanded panel moves to previous choice, never jumps to end');
    openBtn.focus();
    assert.equal(sendKey('ArrowDown'), true);
    assert.equal(activeId(), 'status-profile-everyday', 'ArrowDown from inside expanded panel wraps cleanly without duplicate Edit profiles… footer');
    openBtn.focus();
    assert.equal(sendKey('ArrowLeft'), true);
    assert.deepEqual([findById(statusNode, 'status-profile-changes-focus'), activeId(), !!findById(statusNode, 'status-profile-edit')],
      [undefined, 'status-profile-focus', true], 'ArrowLeft collapses, restores focus to owning .pf-menu-item, and restores Edit profiles… footer');
    // ArrowRight re-expands owning row, keeps focus on it, and clamps scrollTop so focused control stays inside the menu viewport.
    let expandedMenu: FakeNode | undefined;
    setRenderer(() => {
      drawStatus();
      expandedMenu = findById(statusNode, 'status-profile-menu');
      const focusItem = findById(statusNode, 'status-profile-focus');
      const focusRow = focusItem?.closest('.pf-menu-row') ?? null;
      if (expandedMenu && focusRow && focusItem) {
        expandedMenu.rect = { top: 100, bottom: 400, height: 300 };
        focusItem.rect = { top: 150, bottom: 200, height: 50 };
        focusRow.rect = { top: 150, bottom: 520, height: 370 };
      }
    });
    assert.equal(sendKey('ArrowRight'), true);
    assert.equal(activeId(), 'status-profile-focus', 'ArrowRight keeps focus on expanded row’s primary item');
    assert.equal(expandedMenu?.scrollTop, 45, 'scrollTop clamps so focused item stops at menu.top + 5 instead of clipping off the top edge');
    setRenderer(() => { drawStatus(); });
    // Keep activeElement on a panel action before refresh (do NOT clear it!): when Focus loses changes, expansion clears AND focus recovers to a surviving control.
    findById(statusNode, 'status-profile-changes-open-focus')!.focus();
    const savedFocusItems = [...app.home.profiles.profiles[1]!.items];
    app.home.profiles.profiles[1]!.items = [...app.home.profiles.profiles[0]!.items];
    drawStatus();
    assert.equal(findById(statusNode, 'status-profile-changes-focus'), undefined, 'stale expansion cleared when row loses changes');
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile-focus', 'focus recovers from vanished panel action to surviving control');
    // Expanding a regular profile row collapses cleanly when a refresh turns that profile into changed, recovering focus to its new Apply (or See changes…) action rather than an unrelated earlier profile.
    app.home.profiles.profiles[1]!.items = savedFocusItems;
    app.home.profiles.last = undefined;
    (app.home.skills.library as Record<string, { on: boolean }>).s01!.on = true;
    drawStatus();
    findById(statusNode, 'status-profile-more-focus')!.click();
    assert.equal(textOf(findById(statusNode, 'status-profile-changes-switch-focus')), 'Switch to Focus');
    findById(statusNode, 'status-profile-changes-open-focus')!.focus();
    app.home.profiles.last = 'focus';
    (app.home.skills.library as Record<string, { on: boolean }>).s01!.on = false;
    drawStatus();
    assert.deepEqual([findById(statusNode, 'status-profile-changes-focus'), findById(statusNode, 'status-profile-more-focus')], [undefined, undefined], 'regular -> changed transition collapses panel and renders direct Apply without chevron');
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile-switch-back', 'focus recovers to the changed profile’s Apply button instead of an unrelated earlier profile');
    // Same transition in a read-only home (no Apply offered): recovers focus to See changes…, not an earlier profile.
    app.home.profiles.last = undefined;
    (app.home.skills.library as Record<string, { on: boolean }>).s01!.on = true;
    app.home = { ...app.home, sync: { ...app.home.sync, access: { allowed: false, reason: 'Preview only.' } } } as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile-more-focus')!.click();
    findById(statusNode, 'status-profile-changes-open-focus')!.focus();
    app.home.profiles.last = 'focus';
    (app.home.skills.library as Record<string, { on: boolean }>).s01!.on = false;
    drawStatus();
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile-see-changes', 'read-only regular -> changed transition recovers focus to See changes…');
    app.home = { ...app.home, sync: { ...app.home.sync, access: { allowed: true } } } as HomeView;
    // Switching to another home closes the open menu and restores focus to the status-bar trigger.
    app.home = { ...app.home, home: '/home-p5a-menu-other' } as HomeView;
    drawStatus();
    assert.equal(findById(statusNode, 'status-profile-menu'), undefined, 'home change closes open menu');
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile', 'home change closing open menu restores focus to status-bar trigger');
  } finally {
    (document as unknown as { activeElement: unknown }).activeElement = null;
    setRenderer(() => {});
  }
});

test('Read-only home status-bar menu opens on an enabled choice and gives expandable chevrons keyboard access in order', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
    const skillLib: Record<string, unknown> = {
      a: { ...newItem('a', 'a'), on: true },
      b: { ...newItem('b', 'b'), on: false },
    };
    app.home = {
      ...base,
      home: '/home-p5a-ro',
      sync: { ...base.sync, access: { allowed: false, reason: 'Preview only.' } },
      skills: kind(skillLib),
      mcp: kind({}),
      agents: kind({}),
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: ['skill:a'], switchesPluginItems: true },
          { id: 'focus', name: 'Focus', items: ['skill:b'], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    const activeId = () => (document.activeElement as unknown as FakeNode)?.attrs?.id;
    const sendKey = (key: string) => {
      const menu = findById(statusNode, 'status-profile-menu') as FakeNode & { onkeydown?: (e: unknown) => void };
      let prevented = false;
      menu.onkeydown?.({ key, preventDefault() { prevented = true; } });
      return prevented;
    };
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(findById(statusNode, 'status-profile-everyday')?.hasAttribute('disabled'), true);
    assert.equal(activeId(), 'status-profile-more-focus', 'read-only menu opens on first enabled choice instead of disabled checked row');
    assert.equal(findById(statusNode, 'status-profile-more-focus')?.attrs.tabindex, undefined, 'chevron has keyboard entry point when primary is disabled');
    assert.equal(sendKey('ArrowDown'), true);
    assert.equal(activeId(), 'status-profile-edit', 'ArrowDown moves in order from chevron to Edit profiles…');
    assert.equal(sendKey('ArrowUp'), true);
    assert.equal(activeId(), 'status-profile-more-focus', 'ArrowUp returns to chevron');
    assert.equal(sendKey('ArrowRight'), true);
    assert.ok(findById(statusNode, 'status-profile-changes-focus'), 'ArrowRight from chevron expands changes panel in read-only home');
    assert.equal(activeId(), 'status-profile-more-focus', 'focus stays on chevron when primary is disabled');
    assert.equal(findById(statusNode, 'status-profile-changes-switch-focus')?.hasAttribute('disabled'), true, 'Switch action inside read-only panel is disabled');
    assert.equal(findById(statusNode, 'status-profile-edit'), undefined, 'read-only expanded panel omits duplicate Edit profiles… footer');
    const openBtn = findById(statusNode, 'status-profile-changes-open-focus')!;
    openBtn.focus();
    assert.equal(sendKey('ArrowDown'), true);
    assert.equal(activeId(), 'status-profile-more-focus', 'ArrowDown from inside read-only expanded panel stays on remaining choice');
    openBtn.focus();
    assert.equal(sendKey('ArrowLeft'), true);
    assert.deepEqual([findById(statusNode, 'status-profile-changes-focus'), activeId(), !!findById(statusNode, 'status-profile-edit')],
      [undefined, 'status-profile-more-focus', true], 'ArrowLeft from read-only panel collapses, restores focus to chevron, and restores Edit profiles…');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    (document as unknown as { activeElement: unknown }).activeElement = null;
    setRenderer(() => {});
  }
});

test('Way-past plugin recovery renders visible Undo even on History, Instructions, Instruction hooks, Repo and Sources early-return branches', async () => {
  const { turnFromLine } = await import('../src/pluginstate.ts');
  const { historyPage } = await import('../src/historypage.ts');
  const { instructionsPage } = await import('../src/instructionspage.ts');
  const { hooksPage } = await import('../src/hookspage.ts');
  const { repoPage, loadRepo } = await import('../src/repopage.ts');
  const { sourcesPage } = await import('../src/sourcespage.ts');
  const { setRenderer } = await import('../src/app.ts');
  const apiObj = window.centralKnot as unknown as Record<string, unknown>;
  const prevTurn = apiObj.turnPlugin, prevPlugins = apiObj.plugins, prevRefresh = apiObj.refresh, prevRepo = apiObj.repo;
  const prevCss = (globalThis as Record<string, unknown>).CSS;
  (globalThis as Record<string, unknown>).CSS = { escape: (value: string) => value };
  setRenderer(() => {});
  try {
    const held = homeWith([['codex-cli', { off: true }]]);
    held.readId = 9;
    held.profiles.last = 'work';
    app.home = held;
    app.history.state = 'failed'; app.history.data = undefined;
    app.instructions.state = 'failed'; app.instructions.data = undefined;
    resetMarket();
    putPageData(market.read, viewWith(['codex-cli']));
    apiObj.turnPlugin = async () => ({
      done: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-on',
        report: { tool: 'codex-cli', outcome: 'installed', changed: true, message: 'Turned on.', runs: [] } }],
      before: null,
      back: [{ source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off' }],
    });
    apiObj.plugins = async () => viewWith(['codex-cli']);
    apiObj.refresh = async () => ({ ...held, readId: 10 });
    const runRecoveryOn = async (page: 'history' | 'instructions' | 'hooks' | 'repo' | 'sources') => {
      app.page = page;
      app.outcome = undefined;
      turnFromLine({ home: held.home, source: '/market', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', act: 'let-in', item: { kind: 'skill', name: 'triage' }, fromProfile: true });
      for (let i = 0; i < 10; i++) await new Promise(done => setImmediate(done));
    };
    await runRecoveryOn('history');
    assert.ok(findById(historyPage() as unknown as FakeNode, 'outcome-undo'), 'History early-return mounts recovery Undo');
    await runRecoveryOn('instructions');
    assert.ok(findById(instructionsPage() as unknown as FakeNode, 'outcome-undo'), 'Instructions early-return mounts recovery Undo');
    await runRecoveryOn('hooks');
    assert.ok(findById(hooksPage() as unknown as FakeNode, 'outcome-undo'), 'Instruction hooks early-return mounts recovery Undo');
    await runRecoveryOn('repo');
    assert.ok(findById(repoPage() as unknown as FakeNode, 'outcome-undo'), 'Repo reading early-return mounts recovery Undo');
    apiObj.repo = async () => { throw new Error('git unavailable'); };
    await loadRepo();
    assert.ok(findById(repoPage() as unknown as FakeNode, 'outcome-undo'), 'Repo failed early-return mounts recovery Undo');
    await runRecoveryOn('sources');
    assert.ok(findById(sourcesPage() as unknown as FakeNode, 'outcome-undo'), 'Sources early-return mounts recovery Undo');
  } finally {
    apiObj.turnPlugin = prevTurn;
    apiObj.plugins = prevPlugins;
    apiObj.refresh = prevRefresh;
    apiObj.repo = prevRepo;
    if (prevCss === undefined) delete (globalThis as Record<string, unknown>).CSS;
    else (globalThis as Record<string, unknown>).CSS = prevCss;
    app.outcome = undefined;
    app.history.state = 'reading'; app.history.data = undefined;
    app.instructions.state = 'reading'; app.instructions.data = undefined;
    setRenderer(() => {});
    resetMarket();
  }
});

test('Status bar menu way-past row is lazy when closed, uses distinct IDs for Open vs Turn on, and sets viewCurrent after loadPlugins without readId', async () => {
  const { loadPlugins, viewCurrent } = await import('../src/pluginstate.ts');
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const held = homeWith([['codex-cli', { off: true }]]);
    held.readId = 7;
    held.profiles.last = 'work';
    app.home = held;
    app.page = 'overview';
    resetMarket();
    pluginsCalls = 0;
    // Closed menu must NOT start a Plugins read.
    drawStatus();
    await new Promise(done => setImmediate(done));
    assert.equal(pluginsCalls, 0, 'closed status-bar profile item never starts a Plugins read');
    // Open menu while view is not ready: shows Open alpha with open-plugin id (distinct from turn-on id).
    findById(statusNode, 'status-profile')!.click();
    const openId = `status-profile-open-plugin-${triage}-codex-cli`;
    const turnId = `status-profile-turn-on-${triage}-codex-cli`;
    const nameOf = (node: FakeNode | undefined) => textOf(findNode(node, el => el.classList.contains('pf-menu-name')));
    assert.deepEqual([nameOf(findById(statusNode, openId)), findById(statusNode, turnId)], ['Open alpha', undefined], 'shows Open alpha while view is reading');
    await new Promise(done => setImmediate(done));
    assert.ok(pluginsCalls >= 1, 'opening menu on held changed profile triggers lazy Plugins read');
    // Once ready for current readId, shows Turn on alpha in Codex with its distinct turn-on id.
    putPageData(market.read, viewWith(['codex-cli']));
    drawStatus();
    assert.deepEqual([findById(statusNode, openId), nameOf(findById(statusNode, turnId))],
      [undefined, 'Turn on alpha in Codex'], 'once view is current, upgrades to Turn on with distinct ID');
    // Close menu and verify loadPlugins(false) without readId (as showPage('plugins') does) makes viewCurrent() true.
    findById(statusNode, 'status-profile')!.click();
    resetMarket();
    app.page = 'plugins';
    const apiObj = window.centralKnot as unknown as Record<string, unknown>;
    const prevPlugins = apiObj.plugins;
    apiObj.plugins = async () => viewWith(['codex-cli']);
    try {
      await loadPlugins(false);
      assert.equal(viewCurrent(), true, 'loadPlugins(false) without readId marks view current for app.home.readId');
    } finally {
      apiObj.plugins = prevPlugins;
    }
  } finally { setRenderer(() => {}); resetMarket(); }
});

test('No part of the status bar’s profile menu scrolls by itself: an expanded row’s names sit in the menu, which scrolls as a whole, its actions held at the foot of its view', async () => {
  const { readFileSync } = await import('node:fs');
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const tools: HarnessId[] = ['claude-cli'];
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const skillLib: Record<string, unknown> = {
      'bench-runner': { key: 'bench-runner', name: 'bench-runner', description: '', on: false, hash: 'h0', versions: [], except: [], applied: {}, own: {} },
      ...Object.fromEntries(Array.from({ length: 21 }, (_, i) => {
        const k = `item-${String(i + 1).padStart(2, '0')}`;
        return [k, { key: k, name: k, description: '', on: true, hash: `h${i + 1}`, versions: [], except: [], applied: {}, own: {} }];
      })),
    };
    app.home = {
      home: '/home-w10-menu', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(skillLib), mcp: kind({}), agents: kind({}),
      pluginItems: [],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: Object.keys(skillLib).filter(k => k !== 'bench-runner').map(k => `skill:${k}`), switchesPluginItems: true },
          { id: 'focused', name: 'Focused coding', items: ['skill:bench-runner'], switchesPluginItems: true },
          { id: 'incident', name: 'Incident', items: [], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focused')!.click();
    const menu = findById(statusNode, 'status-profile-menu')!, panel = findById(statusNode, 'status-profile-changes-focused')!;
    const actions = findNode(panel, el => el.classList.contains('pf-menu-changes-actions'));
    assert.equal(findNode(menu, el => /pf-menu-changes-(scroll|tall|cols)/.test(el.className) || /overflow/.test(String(el.attrs?.style ?? ''))), undefined, 'no box inside the menu is made to scroll');
    assert.deepEqual([all(panel, el => el.classList.contains('pf-menu-change-item')).length, all(panel, el => el.classList.contains('pf-menu-changes-line')).map(textOf)[1]],
      [4, 'item-01, item-02, item-03 and 18 more'], 'bench-runner, then Turns off’s first three and how many more');
    assert.ok(actions && findById(actions, 'status-profile-changes-switch-focused'), 'Switch sits in the actions after the groups');
    // Of the menu's rules only .pf-menu itself scrolls or caps its height; the expanded row grows with its names (no floor), and its
    // actions stick to the foot of the menu's view while the row runs past it.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const menuRules = [...css.matchAll(/(?:^|\n)\s*([^{}\n]*\.pf-menu[^{}\n]*)\{([^}]*)\}/g)].map(([, selector, body]) => [selector!.trim(), body!] as const);
    assert.deepEqual(menuRules.filter(([selector, body]) => selector !== '.pf-menu' && /overflow(-y)?:\s*(auto|scroll)|max-height/.test(body)).map(([selector]) => selector), []);
    assert.doesNotMatch(menuRules.find(([selector]) => selector === '.pf-menu-changes')?.[1] ?? '', /overflow/, 'the expanded row’s panel clips nothing');
    assert.doesNotMatch(css, /--pf-menu-row-floor/);
    assert.match(menuRules.find(([selector]) => selector === '.pf-menu-changes-actions')?.[1] ?? '', /position:\s*sticky;[^}]*bottom:\s*0/);
  } finally {
    setRenderer(() => {});
  }
});

/** A home with three managed tools, his skills notes (described) and pager (kept out of Codex by the Library), and Everyday ticking both and a dormant id. */
function toolsHome(profile: Record<string, unknown> = {}, more: Record<string, unknown> = {}): HomeView {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const item = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
  const facts = (key: string, description: string) => ({ key, name: key, description, copies: {}, on: true, except: [], cannot: {}, edited: [] });
  const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
  return { home: '/home-w11-tools', label: 'Home', mode: 'custom', sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind({ notes: item('notes', true), pager: item('pager', true, ['codex-cli']), draft: item('draft', false) }, [facts('notes', 'Keeps running notes of the session'), facts('pager', '')]),
    mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'skill:gone'], switchesPluginItems: true, ...profile }], plugins: [] }, ...more } as unknown as HomeView;
}

test('A ticked item’s opened row (›) holds its own tools: its cell says where it isn’t, one row open at a time, a tick saves that one tool with an older profile filled in first, and the last untick leaves the item out with focus on its box', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = toolsHome();
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    savedProfiles = [];
    rendered = profilesPage() as unknown as FakeNode;
    const toggle = (id: string) => findById(rendered, `pf-tools-${id}`);
    const cell = (id: string) => textOf(findNode(findNode(rendered, el => el.dataset?.item === id && el.classList.contains('pf-row')), el => el.classList.contains('pf-state')));
    const boxes = (id: string) => all(findById(rendered, `pf-tools-list-${id}`), el => el.tag === 'input').map(el => [el.attrs.id, (el as unknown as { checked?: boolean }).checked === true]);
    assert.deepEqual([cell('skill:notes'), cell('skill:pager'), !!toggle('skill:draft'), toggle('skill:notes')?.attrs['aria-expanded']], ['', 'Not in Codex', true, 'false'],
      'every tool: nothing said; one left out: said; every row has its ›');
    toggle('skill:pager')!.click();
    const pagerList = findById(rendered, 'pf-tools-list-skill:pager');
    assert.deepEqual([toggle('skill:pager')?.attrs['aria-expanded'], toggle('skill:pager')?.attrs['aria-controls'], toggle('skill:pager')?.attrs['aria-label'],
      pagerList?.attrs['aria-label'], textOf(pagerList?.children[0]), boxes('skill:pager')],
    ['true', 'pf-row-details-skill:pager', 'Hide details for pager', 'Tools for pager', 'Tools for pager',
      [['pf-tool-skill:pager-claude-cli', true], ['pf-tool-skill:pager-codex-cli', false], ['pf-tool-skill:pager-pi-cli', true]]]);
    toggle('skill:notes')!.click();
    assert.deepEqual([toggle('skill:pager')?.attrs['aria-expanded'], findById(rendered, 'pf-tools-list-skill:pager'), toggle('skill:notes')?.attrs['aria-expanded']], ['false', undefined, 'true'], 'one open at a time');
    // Leaving notes out of Claude Code, on an older profile: pager’s keep-out from the Library goes into the map with it, and nothing else.
    (findById(rendered, 'pf-tool-skill:notes-claude-cli') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual(savedProfiles, [{ id: 'everyday', out: { 'skill:pager': ['codex-cli'], 'skill:notes': ['claude-cli'] } }]);
    // As saved: notes in Pi alone. Leaving it out of Pi too leaves it out of the profile, its keep-outs kept for a tick back, and focus goes to its box.
    app.home = toolsHome({ out: { 'skill:pager': ['codex-cli'], 'skill:notes': ['claude-cli', 'codex-cli'], 'skill:gone': [] } });
    rendered = profilesPage() as unknown as FakeNode;
    // Its tools change on Switch: Row C's link says so (Out of Claude Code and Codex 1), so its cell is blank; its opened row says where it is.
    assert.deepEqual([cell('skill:notes'), textOf(findById(rendered, 'profile-count-retooled')), boxes('skill:notes').filter(([, on]) => on)],
      ['', 'Out of Claude Code and Codex 1', [['pf-tool-skill:notes-pi-cli', true]]]);
    savedProfiles = [];
    (findById(rendered, 'pf-tool-skill:notes-pi-cli') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([savedProfiles, (globalThis as unknown as { document: { activeElement?: FakeNode } }).document.activeElement?.attrs.id], [[{ id: 'everyday', items: ['skill:pager', 'skill:gone'] }], 'pf-skill:notes']);
    // Read-only: shown, not changed.
    app.home = { ...toolsHome(), sync: { ...toolsHome().sync, access: { allowed: false, reason: 'Preview only.' } } } as unknown as HomeView;
    rendered = profilesPage() as unknown as FakeNode;
    toggle('skill:pager')!.click();
    assert.ok(boxes('skill:pager').length && all(findById(rendered, 'pf-tools-list-skill:pager'), el => el.tag === 'input').every(el => 'disabled' in el.attrs));
    // Unchecking membership directly closes an open disclosure so re-ticking does not pop it back open.
    app.home = toolsHome();
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(toggle('skill:pager')?.attrs['aria-expanded'], 'true');
    (findById(rendered, 'pf-skill:pager') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(toggle('skill:pager')?.attrs['aria-expanded'], 'false', 'membership uncheck closed the open disclosure');
    // Pinned Changes only shows: notes, out of Codex by its own Tools, sits under the heading naming Codex (a fold, opened), with no Tools of its own there.
    app.home = toolsHome({ out: { 'skill:notes': ['codex-cli'], 'skill:pager': ['codex-cli'], 'skill:gone': [] } });
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    findById(rendered, 'pf-change-title-retooled')!.click();
    const rowOrder = () => all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item);
    assert.deepEqual([all(rendered, el => el.classList.contains('pf-section')).map(textOf), rowOrder(), toggle('skill:notes')], [['Out of Codex1'], ['skill:notes'], undefined]);
  } finally { setRenderer(() => {}); saveReply = undefined; profileState.open = undefined; profileState.changes = undefined; }
});

test('Sole eligible tool keeps its opened row and focus across checking/unchecking; Applies in narrowing drops zero-tool items; editing a default-opened inferred profile behind First stays on it', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const activeId = () => (globalThis as unknown as { document: { activeElement?: FakeNode } }).document.activeElement?.attrs.id;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // 1. Sole eligible tool in scope (Applies in narrowed to Claude Code alone): excluded -> checked retains disclosure & focus; checked -> unchecked removes membership and focuses membership box.
    const soleExcluded = toolsHome({ tools: ['claude-cli'], out: { 'skill:notes': ['claude-cli'], 'skill:pager': [], 'skill:gone': [] } });
    const soleChecked = toolsHome({ tools: ['claude-cli'], out: { 'skill:notes': [], 'skill:pager': [], 'skill:gone': [] } });
    app.home = soleExcluded;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    savedProfiles = [];
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rendered, 'pf-tools-skill:notes'), !!findById(rendered, 'pf-tools-skill:pager')], [true, true], 'sole eligible tool: its › still there');
    findById(rendered, 'pf-tools-skill:notes')!.click();
    const soleBox = findById(rendered, 'pf-tool-skill:notes-claude-cli')!;
    soleBox.focus();
    saveReply = () => ({ id: 'everyday', profiles: soleChecked.profiles });
    (soleBox as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: true } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([savedProfiles, !!findById(rendered, 'pf-tool-skill:notes-claude-cli'), activeId()],
      [[{ id: 'everyday', out: { 'skill:notes': [], 'skill:pager': [], 'skill:gone': [] } }], true, 'pf-tool-skill:notes-claude-cli'],
      'checking the sole excluded tool keeps disclosure open and retains focus');
    savedProfiles = [];
    saveReply = () => ({ id: 'everyday', profiles: toolsHome({ items: ['skill:pager', 'skill:gone'], tools: ['claude-cli'], out: { 'skill:notes': [], 'skill:pager': [], 'skill:gone': [] } }).profiles });
    (findById(rendered, 'pf-tool-skill:notes-claude-cli') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([savedProfiles, activeId()], [[{ id: 'everyday', items: ['skill:pager', 'skill:gone'] }], 'pf-skill:notes'],
      'unchecking the sole checked tool removes membership and focuses membership box');
    saveReply = undefined;

    // 2. Narrowing Applies in drops a checked personal item left with 0 eligible in-scope tools in the same save (retaining its out entry).
    app.home = toolsHome({ out: { 'skill:notes': ['codex-cli', 'pi-cli'], 'skill:pager': [], 'skill:gone': [] } });
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.ok(findById(rendered, 'pf-tools-list-skill:notes'));
    savedProfiles = [];
    (findById(rendered, 'pf-tool-claude-cli') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.equal(savedProfiles.length, 1);
    assert.deepEqual((savedProfiles[0] as { items?: string[]; out?: unknown }).items, ['skill:pager', 'skill:gone'], 'Applies in untick drops notes cleanly');
    assert.equal((savedProfiles[0] as { out?: unknown }).out, undefined, 'retains existing out map without clobbering');

    // 3. Default-opened inferred Everyday behind First: from Changes to All, saving a profile-wide tools edit on All's Tools row whose response clears `inferred` stays on Everyday with focus kept.
    const base = toolsHome();
    base.skills.library.pager = { ...base.skills.library.pager!, on: false };
    const first = { id: 'first', name: 'First', items: ['skill:draft'], switchesPluginItems: true };
    const everyday = base.profiles.profiles[0]!;
    app.home = { ...base, profiles: { profiles: [first, everyday], plugins: [], inferred: 'everyday' } } as unknown as HomeView;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.ok(textOf(findNode(rendered, el => el.tag === 'h2')).startsWith('Everyday'), 'default opens inferred Everyday over First');
    const pinnedId = () => profileState.changes?.profileId;
    findById(rendered, 'profile-changes')!.click();
    // Simulate default-open route even if profileState.open were unset when save lands.
    profileState.open = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([pinnedId(), findById(rendered, 'pf-tool-claude-cli')], ['everyday', undefined], 'the profile’s Tools are All’s alone');
    findById(rendered, 'profile-all-items')!.click();
    profileState.open = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const claudeBox = findById(rendered, 'pf-tool-claude-cli')!;
    claudeBox.focus();
    const updatedEveryday = { ...everyday, tools: ['codex-cli', 'pi-cli'], out: {} };
    saveReply = () => ({ id: 'everyday', profiles: { profiles: [first, updatedEveryday], plugins: [] } });
    (claudeBox as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([profileState.open, pinnedId(), textOf(findNode(rendered, el => el.tag === 'h2')), activeId()],
      ['everyday', undefined, 'Everyday', 'pf-tool-claude-cli'],
      'clearing inferred on save keeps Everyday open, in All, and focus on the edited checkbox');
  } finally { setRenderer(() => {}); saveReply = undefined; profileState.open = undefined; profileState.changes = undefined; }
});

test('Each row’s description is its name’s hover (a plugin’s from its copies in tool order), and in Changes shown under it while the row has focus; save timing lives in the Tools row’s (?)', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const install = (tool: HarnessId, description: string) => ({ tool, plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'triage', description }] });
    // draft is On by hand, so Everyday is not in use and offers Changes.
    const home = toolsHome({ items: ['skill:notes', 'skill:pager', triage] }, { pluginItems: [install('pi-cli', 'Pi’s words'), install('claude-cli', 'Sorts new issues')] });
    home.skills.library.draft = { ...home.skills.library.draft!, on: true };
    app.home = home;
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const nameHover = (id: string) => findNode(findNode(rendered, el => el.dataset?.item === id), el => el.classList.contains('pf-name-text'))?.attrs.title;
    assert.deepEqual([nameHover('skill:notes'), nameHover('skill:pager'), nameHover(triage), findNode(rendered, el => el.classList.contains('pf-desc'))],
      ['Keeps running notes of the session', 'pager', 'Sorts new issues', undefined], 'no description line in All: the name’s hover');
    assert.equal(findNode(rendered, el => el.classList.contains('pf-head')), undefined, 'All has no head row');
    assert.equal(findById(rendered, 'profile-save-info'), undefined, 'All omits retired #profile-save-info');
    assert.deepEqual([findById(rendered, 'profile-tools-info')?.attrs['aria-label'], textOf(findById(rendered, 'profile-tools-info-card'))],
      ['About Tools for this profile', 'Ticks save to Everyday at once; your tools change when you switch to it. Switching keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.']);
    // Changes lists draft, its description (none here) kept for keyboard focus, with no head row and no #profile-save-info.
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([all(rendered, el => el.attrs?.id === 'profile-save-info').length, !!findById(rowCNow(), 'profile-changes'), !!findById(rowCNow(), 'profile-all-items'),
      findNode(rendered, el => el.classList.contains('pf-table'))?.classList.contains('pf-changes')], [0, true, true, true]);
    app.home = { ...home, skills: { ...home.skills, items: [...home.skills.items, { key: 'draft', name: 'draft', description: 'Drafts replies', copies: {}, on: true, except: [], cannot: {}, edited: [] }] } } as HomeView;
    rendered = profilesPage() as unknown as FakeNode;
    const desc = findNode(findNode(rendered, el => el.dataset?.item === 'skill:draft'), el => el.classList.contains('pf-desc'));
    assert.deepEqual([textOf(desc), nameHover('skill:draft')], ['Drafts replies', 'Drafts replies']);
  } finally { setRenderer(() => {}); saveReply = undefined; profileState.open = undefined; profileState.changes = undefined; }
});
/** The header's second row (Row C), as drawn now. */
function rowCNow() { return findNode(rendered, el => el.classList.contains('profile-row-c')); }

test('Launched with Everyday in use and no switch since, a hand change names it `Everyday · changed` in the status bar, its menu offering Apply to my tools, with its own card', async () => {
  const { profileState } = await import('../src/app.ts');
  // pager turned off by hand; Everyday was the one in use (main.ts followProfiles remembers it: ProfilesView `inferred`).
  const home = toolsHome();
  home.skills.library.pager = { ...home.skills.library.pager!, on: false };
  app.home = { ...home, profiles: { ...home.profiles, inferred: 'everyday' } } as unknown as HomeView;
  profileState.open = undefined;
  rendered = profileStatus() as unknown as FakeNode;
  const bar = findById(rendered, 'status-profile');
  assert.equal(textOf(bar), 'Everyday · changed');
  assert.match(bar?.attrs.title ?? '', /^Profile: Everyday · changed\. Everyday was in use earlier\. What is on now differs from it\./);
  bar!.click();
  rendered = profileStatus() as unknown as FakeNode;
  const switchBack = findById(rendered, 'status-profile-switch-back');
  assert.deepEqual([
    textOf(findNode(switchBack, el => el.classList.contains('pf-menu-name'))),
    switchBack?.attrs['aria-label'],
    switchBack?.attrs['aria-describedby'],
    !!findById(rendered, 'status-profile-see-changes'),
  ], ['Apply to my tools', 'Apply to my tools (Everyday)', 'status-profile-switch-back-preview', true]);
  bar!.click();
  rendered = profilesPage() as unknown as FakeNode;
  assert.equal(textOf(findById(rendered, 'profile-changed-title-info-card')), 'Everyday was in use earlier. What is on now differs from it. Everyday itself is as you saved it; applying it sets what Central Knot manages as it says.');
});

test('W12: inferred wholly-held Everyday · changed shows truthful card without switch promise, Turn on + See changes opening All cleared of Find and old Changes pin, and skips blocked first hold to pick a later recoverable one', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const { loadPlugins } = await import('../src/pluginstate.ts');
  const apiObj = window.centralKnot as unknown as Record<string, unknown>;
  const prevPlugins = apiObj.plugins;
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const held = homeWith([['codex-cli', { off: true, keptOff: true }]]);
    held.readId = 19;
    held.profiles.profiles[0]!.name = 'Everyday';
    held.profiles.inferred = 'work';
    app.home = held;
    app.page = 'overview';
    resetMarket();
    apiObj.plugins = async () => viewWith(['codex-cli']);
    await loadPlugins(false);

    // Status bar shows Everyday · changed without switch promise in hover card, and menu shows Turn on (with clear item-dependency subtitle) + See changes…
    drawStatus();
    const bar = findById(statusNode, 'status-profile')!;
    assert.equal(textOf(bar), 'Everyday · changed');
    assert.ok(bar.attrs.title?.includes('Everyday was in use earlier. What is on now differs from it. Everyday itself is as you saved it.'), bar.attrs.title);
    assert.equal(bar.attrs.title?.includes('applying it'), false, 'must not promise Apply when wholly held');
    bar.click();
    const singleTurnBtn = findById(statusNode, `status-profile-turn-on-${triage}-codex-cli`);
    assert.equal(textOf(findNode(singleTurnBtn, el => el.classList.contains('pf-menu-name'))), 'Turn on alpha in Codex');
    assert.equal(textOf(findNode(singleTurnBtn, el => el.classList.contains('pf-menu-preview'))), '1 item in Everyday depends on this plugin', 'singular recovery subtitle for 1 held item');
    assert.ok(findById(statusNode, 'status-profile-see-changes'), 'See changes… is offered for inferred wholly-held profile');

    // Seed a Find query that hides the held row AND an old Changes pin, then click See changes…: opens Everyday in All with Find and Changes cleared and the held row visible!
    profileState.open = 'work';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const findInputEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findInputEl.value = 'zzz-no-match';
    findInputEl.oninput?.({ target: findInputEl });
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.dataset?.item === triage), undefined, 'Find query hides the held row before See changes…');
    profileState.changes = { home: held.home, profileId: 'work', on: ['skill:stale'], still: [], off: [], retooled: [] };
    findById(statusNode, 'status-profile-see-changes')!.click();
    assert.equal(app.page, 'profiles');
    assert.equal(profileState.open, 'work');
    assert.equal(profileState.changes, undefined, 'See changes… on wholly-held profile clears old Changes pin and opens All');
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal((findById(rendered, 'profile-find') as unknown as { value?: string })?.value, '', 'See changes… clears Find query');
    assert.ok(findNode(rendered, el => el.dataset?.item === triage), 'held row is visible after See changes… clears Find');
    assert.ok(findById(rendered, 'profile-turn-on'), 'header recovery button visible on Profiles All');
    assert.equal(findNode(rendered, el => el.classList.contains('pf-table'))?.classList.contains('pf-changes'), false, 'opened in All, not empty Changes');
    assert.equal(textOf(findById(rendered, 'profile-changed-title-info-card')),
      'Everyday was in use earlier. What is on now differs from it. Everyday itself is as you saved it.');

    // Multi-item plural subtitle check: alpha holding 2 items in Everyday says "2 items in Everyday depend on this plugin".
    const multiHeld = homeWith([['codex-cli', { off: true, keptOff: true }]]);
    const triage2 = 'plugin:skill:alpha@team/review';
    multiHeld.readId = 20;
    multiHeld.pluginItems![0]!.items.push({ kind: 'skill', name: 'review', description: '' });
    multiHeld.profiles.profiles = [{ id: 'work', name: 'Everyday', items: [triage, triage2], switchesPluginItems: true }];
    multiHeld.profiles.inferred = 'work';
    app.home = multiHeld;
    apiObj.plugins = async () => viewWith(['codex-cli']);
    await loadPlugins(false);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const multiTurnBtn = findById(statusNode, `status-profile-turn-on-${triage}-codex-cli`);
    assert.equal(textOf(findNode(multiTurnBtn, el => el.classList.contains('pf-menu-preview'))), '2 items in Everyday depend on this plugin', 'plural recovery subtitle for 2 held items');
    findById(statusNode, 'status-profile')!.click();

    // First hold blocked (missing Claude CLI), second hold recoverable: BOTH header and status menu pick the second hold!
    const betaTriage = 'plugin:skill:beta@team/deploy';
    const twoHeld = homeWith([['claude-cli', { off: true, keptOff: true }]]);
    twoHeld.readId = 21;
    twoHeld.sync.managed = ['claude-cli', 'codex-cli'];
    twoHeld.skills.tools = ['claude-cli', 'codex-cli'];
    twoHeld.pluginItems!.push({ tool: 'codex-cli', plugin: 'beta', marketName: 'team', source: '/market', listed: true, off: true, keptOff: true, items: [{ kind: 'skill', name: 'deploy', description: '' }] });
    twoHeld.profiles.profiles = [{ id: 'work', name: 'Everyday', items: [triage, betaTriage], switchesPluginItems: true }];
    twoHeld.profiles.inferred = 'work';
    app.home = twoHeld;
    apiObj.plugins = async () => ({
      home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': false, 'codex-cli': true },
      marketplaces: [{
        source: '/market', name: 'team', kind: 'folder', plugins: [{ name: 'alpha' }, { name: 'beta' }],
        states: { alpha: { 'claude-cli': { state: 'installed', off: true } }, beta: { 'codex-cli': { state: 'installed', off: true } } },
        switches: {
          alpha: { entry: { id: 'e1', source: '/market', marketName: 'team', plugin: 'alpha', on: true, except: ['claude-cli'] }, tools: { 'claude-cli': { wanted: false, has: 'whole', takes: true } } },
          beta: { entry: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: ['codex-cli'] }, tools: { 'codex-cli': { wanted: false, has: 'whole', takes: true } } },
        },
      }],
    } as unknown as PluginsView);
    await loadPlugins(false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-turn-on')), 'Turn on beta in Codex', 'header skips blocked first hold to pick recoverable second hold');
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.ok(findById(statusNode, `status-profile-turn-on-${betaTriage}-codex-cli`), 'status menu resolves the same recoverable second hold');
    findById(statusNode, 'status-profile')!.click();

    // Unlisted first hold (alpha) + listed second hold (beta) with NO direct Turn on (missing CLI, and then marketplace read failure):
    // BOTH header and status menu fall back to Open beta (the preferred listed candidate), never Open alpha!
    const unlistedFirst = homeWith([['claude-cli', { off: true, keptOff: true, listed: false, source: undefined }]]);
    unlistedFirst.readId = 22;
    unlistedFirst.sync.managed = ['claude-cli', 'codex-cli'];
    unlistedFirst.skills.tools = ['claude-cli', 'codex-cli'];
    unlistedFirst.pluginItems!.push({ tool: 'codex-cli', plugin: 'beta', marketName: 'team', source: '/market', listed: true, off: true, keptOff: true, items: [{ kind: 'skill', name: 'deploy', description: '' }] });
    unlistedFirst.profiles.profiles = [{ id: 'work', name: 'Everyday', items: [triage, betaTriage], switchesPluginItems: true }];
    unlistedFirst.profiles.inferred = 'work';
    app.home = unlistedFirst;
    apiObj.plugins = async () => ({
      home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': false, 'codex-cli': false },
      marketplaces: [{
        source: '/market', name: 'team', kind: 'folder', plugins: [{ name: 'beta' }],
        states: { beta: { 'codex-cli': { state: 'installed', off: true } } },
        switches: { beta: { entry: { id: 'e2', source: '/market', marketName: 'team', plugin: 'beta', on: true, except: ['codex-cli'] }, tools: { 'codex-cli': { wanted: false, has: 'whole', takes: true } } } },
      }],
    } as unknown as PluginsView);
    await loadPlugins(false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-open-plugin')), 'Open beta', 'header prefers listed beta over unlisted alpha when neither allows Turn on (CLI unavailable)');
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findNode(findById(statusNode, `status-profile-open-plugin-${betaTriage}-codex-cli`), el => el.classList.contains('pf-menu-name'))), 'Open beta', 'status menu prefers listed beta over unlisted alpha when CLI unavailable');
    assert.equal(findById(statusNode, `status-profile-open-plugin-${triage}-claude-cli`), undefined);
    findById(statusNode, 'status-profile')!.click();

    // Marketplace read failure: still prefers listed beta over unlisted alpha on BOTH header and status menu!
    resetMarket();
    apiObj.plugins = async () => { throw new Error('marketplace offline'); };
    await loadPlugins(false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-open-plugin')), 'Open beta', 'header prefers listed beta over unlisted alpha after marketplace read failure');
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findNode(findById(statusNode, `status-profile-open-plugin-${betaTriage}-codex-cli`), el => el.classList.contains('pf-menu-name'))), 'Open beta', 'status menu prefers listed beta over unlisted alpha after marketplace read failure');
    assert.equal(findById(statusNode, `status-profile-open-plugin-${triage}-claude-cli`), undefined);
    findById(statusNode, 'status-profile')!.click();

    // Negative: no current eligible box (only held copy's box is blocked by missing CLI) -> falls back honestly to Open plugin with Can’t switch preview, never Turn on.
    app.home = held;
    apiObj.plugins = async () => viewWith(['codex-cli'], { clis: { 'codex-cli': false } });
    await loadPlugins(false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-open-plugin')), 'Open alpha', 'header falls back to Open alpha when box is blocked');
    assert.equal(findById(rendered, 'profile-turn-on'), undefined);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const blockedOpenBtn = findById(statusNode, `status-profile-open-plugin-${triage}-codex-cli`);
    assert.ok(blockedOpenBtn, 'status menu falls back to Open alpha when box is blocked');
    assert.match(textOf(findNode(blockedOpenBtn, el => el.classList.contains('pf-menu-preview'))), /^Can’t apply · /);
    assert.equal(findById(statusNode, `status-profile-turn-on-${triage}-codex-cli`), undefined);
    findById(statusNode, 'status-profile')!.click();
  } finally {
    apiObj.plugins = prevPlugins;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
    resetMarket();
  }
});

test('W12: Every All row keeps its cell and ›, an empty cell hidden (in use, or a row that doesn’t change), and an in-use plugin row that still loads says Still loads in Claude Code', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // 1. In use: no row says anything; each still has its › at its end.
    app.home = toolsHome();
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const rows = () => all(rendered, el => el.classList.contains('pf-row') && !!el.dataset?.item);
    assert.deepEqual(rows().map(row => [row.dataset.item, !!findNode(row, el => el.classList.contains('row-open')), findNode(row, el => el.classList.contains('pf-state'))?.classList.contains('pf-state-empty')]),
      [['skill:draft', true, true], ['skill:notes', true, true], ['skill:pager', true, false]], 'notes and draft say nothing; pager says where it isn’t');

    // 2. In use profile with a plugin row left out that still loads in Claude Code.
    const issuesId = 'plugin:skill:alpha@team/issues';
    const quiet = toolsHome({ id: 'quiet', name: 'Quiet', items: ['skill:notes', 'skill:pager', issuesId] }, {
      pluginItems: [
        { tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'issues', description: '' }, { kind: 'skill', name: 'triage', description: '' }] },
        { tool: 'codex-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, skillsOff: ['triage'], items: [{ kind: 'skill', name: 'issues', description: '' }, { kind: 'skill', name: 'triage', description: '' }] },
      ],
    });
    app.home = quiet;
    profileState.open = 'quiet';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const triageState = findNode(findNode(rendered, el => el.dataset?.item === triage), el => el.classList.contains('pf-state'));
    assert.equal(textOf(triageState), 'Still loads in Claude Code');
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});

test('Profiles says a profile’s left-out tool once, by its Tools row, in every state; uses Delete… ellipsis; Find on the header’s second row and Found after the list', async () => {
  const { readFileSync } = await import('node:fs');
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const sixTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    const makeSixHome = (profilePatch: Record<string, unknown> = {}, homePatch: Record<string, unknown> = {}, found = false): HomeView => {
      const item = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
      const facts = (key: string) => ({ key, name: key, description: '', copies: {}, on: true, except: [], cannot: {}, edited: [] });
      const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools: sixTools, items, library, gate: { state: 'ready' }, notices: [] });
      return {
        home: '/home-w13-six', label: 'Home', mode: 'custom',
        sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: sixTools },
        skills: kind({ notes: item('notes', true), draft: item('draft', true) }, found ? [facts('notes'), facts('f1'), facts('f2'), facts('f3'), facts('f4')] : [facts('notes')]),
        mcp: kind({}),
        agents: kind({}, found ? [facts('a1')] : []),
        pluginItems: [],
        profiles: { profiles: [{ id: 'focus', name: 'Focused coding', items: ['skill:notes'], switchesPluginItems: true, ...profilePatch }], plugins: [] },
        ...homePatch,
      } as unknown as HomeView;
    };
    const strip = () => findById(rendered, 'pf-tools-row');
    const toolsCardText = () => textOf(findById(rendered, 'profile-tools-info-card'));
    /** A left-out tool is said once, by its unticked box on All's Tools row; the (?) card never says it again. */
    const codexOnButton = () => (findById(rendered, 'pf-tool-codex-cli') as unknown as { checked?: boolean } | undefined)?.checked === false && !toolsCardText().includes('Leaves out');

    // 1. The profile's Tools are All's first row, its (?) always there; no inline exclusion summary.
    app.home = makeSixHome({}, {}, true);
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    profileState.confirmDelete = undefined;
    profileState.renaming = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const labelEl = findNode(strip(), el => el.classList.contains('pf-tools-label'));
    assert.deepEqual([strip()?.attrs['aria-label'], labelEl?.children[0], findById(rendered, 'profile-tools-info')?.attrs['aria-label'], findNode(strip(), node => node.classList.contains('pf-tools-summary'))],
      ['Tools for Focused coding', 'Tools', 'About Tools for this profile', undefined], 'the Tools row, its label and (?), no summary');
    assert.equal(toolsCardText().includes('Leaves out'), false);
    for (const tools of [['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'], ['claude-cli', 'copilot-cli', 'opencode-cli', 'antigravity-cli'], ['claude-cli']] as HarnessId[][]) {
      app.home = makeSixHome({ tools });
      rendered = profilesPage() as unknown as FakeNode;
      assert.deepEqual([all(strip(), el => el.tag === 'input').filter(el => !(el as unknown as { checked?: boolean }).checked).map(el => el.attrs.id), toolsCardText().includes('Leaves out')],
        [sixTools.filter(tool => !tools.includes(tool)).map(tool => `pf-tool-${tool}`), false], `${tools.length} ticked: the boxes say which are left out`);
    }

    // 2. Non-enabled-Switch states keep the configured omission said (its unticked box) without promising Switch.
    // In use (draft off, notes kept out of codex already):
    const inUseHome = makeSixHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    inUseHome.skills.library.draft = { ...inUseHome.skills.library.draft!, on: false };
    inUseHome.skills.library.notes = { ...inUseHome.skills.library.notes!, except: ['codex-cli'] };
    app.home = inUseHome;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'profile-switch'), codexOnButton()], [undefined, true], 'in use keeps the omission on the Tools row');

    // Read-only (Switch rendered but disabled):
    const roBase = makeSixHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    app.home = { ...roBase, sync: { ...roBase.sync, access: { allowed: false, reason: 'Preview only.' } } } as unknown as HomeView;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rendered, 'profile-switch'), 'disabled' in (findById(rendered, 'profile-switch')?.attrs ?? {}), codexOnButton()],
      [true, true, true], 'read-only keeps the omission on the Tools row');

    // Empty profile (no Switch offered):
    app.home = makeSixHome({ items: [], tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'profile-switch'), codexOnButton()], [undefined, true], 'empty profile keeps the omission on the Tools row');

    // Blocked / wholly held (header shows Open alpha instead of Switch):
    const heldBase = homeWith([['claude-cli', { off: true, keptOff: true }], ['codex-cli', { off: true }]]);
    heldBase.profiles.profiles[0] = { ...heldBase.profiles.profiles[0]!, tools: ['claude-cli'] };
    app.home = heldBase;
    profileState.open = 'work';
    resetMarket();
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rendered, 'profile-open-plugin'), findById(rendered, 'profile-switch'), codexOnButton()],
      [true, undefined, true], 'wholly held profile keeps the omission on the Tools row');

    // Armed Delete confirmation & Delete… ellipsis via #profile-more:
    app.home = makeSixHome({ tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] });
    profileState.open = 'focus';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-delete'), undefined, 'resting header folds Delete… inside #profile-more');
    findById(rendered, 'profile-more')!.click();
    assert.equal(textOf(findById(rendered, 'profile-delete')), 'Delete…', 'menu Delete item has confirmation ellipsis');
    findById(rendered, 'profile-delete')!.click();
    assert.deepEqual([textOf(findById(rendered, 'profile-delete-confirm')), findById(rendered, 'profile-switch'), codexOnButton()],
      ['Delete', undefined, true], 'armed Delete uses plain Delete and keeps the omission on the Tools row');
    findById(rendered, 'profile-delete-cancel')!.click();

    // Renaming (Switch hidden while renaming):
    profileState.renaming = 'focus';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'profile-switch'), codexOnButton()], [undefined, true], 'renaming keeps the omission on the Tools row');
    profileState.renaming = undefined;

    // 3. Found items sit in closed #pf-found after .pf-table; empty Find hides #pf-found when 0 found items match.
    app.home = makeSixHome({}, {}, true);
    rendered = profilesPage() as unknown as FakeNode;
    assert.ok(findById(rendered, 'profile-find')?.closest('.profile-row-c'), 'Find sits on the header’s second row');
    assert.equal(textOf(findById(rendered, 'pf-found-toggle')), 'Found, not added 5');

    // Active Find with hits retains input + Clear inside label.find and result-count beside it; empty Find with 0 matching found items hides #pf-found.
    const findEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'notes';
    findEl.oninput?.({ target: findEl });
    const activeBar = findById(rendered, 'profile-find')?.closest('.profile-row-c');
    const activeLabel = findById(rendered, 'profile-find')?.closest('label');
    assert.deepEqual([!!findById(activeLabel, 'profile-find-clear'), textOf(findNode(activeBar, el => el.classList.contains('result-count')))],
      [true, '1 of 2'], 'active Find keeps Clear with input and shows result-count');
    findEl.value = 'zzz-none';
    findEl.oninput?.({ target: findEl });
    const noneEl = findNode(rendered, el => el.classList.contains('pf-none'));
    assert.equal(textOf(noneEl), 'Nothing matches “zzz-none” in this profile.');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'zero matching found items hides #pf-found');
    findById(rendered, 'profile-find-clear')!.click();

    // Zero Found items omits #pf-found.
    app.home = makeSixHome({}, {}, false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'pf-found'), undefined, 'no #pf-found when Found count is zero');

    // 4. Under 880 px the picker leads Row A and only #profile-scroll scrolls, its heads stuck as at any width (not gated on .pf-changes-view).
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const narrow = css.match(/@container content \(width < 880px\)\s*\{\n\s*\.profiles-split[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(narrow, /\.profiles-split \.list-toolbar\s*\{[^}]*grid-area:\s*1 \/ 1/, 'the picker’s bar is the first row’s first cell');
    assert.match(narrow, /\.profiles-split \.profile-row-a\s*\{[^}]*grid-area:\s*1 \/ 2/, 'Row A beside it');
    assert.match(narrow, /\.profiles-split #profile-scroll\s*\{[^}]*grid-row:\s*5/, 'the list fills the rest and scrolls');
    assert.doesNotMatch(narrow, /overflow-y:\s*auto|position:\s*static/, 'the page no longer scrolls as one, and its heads stay stuck');
    assert.doesNotMatch(narrow, /\.pf-changes-view/, 'narrow compact padding is no longer restricted to Changes');
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    profileState.confirmDelete = undefined;
    profileState.renaming = undefined;
    setRenderer(() => {});
  }
});

test('W14: per-row .pf-state-empty collapse (All + Changes + in-use plugin state), alphabetical All groups preserving withBrought/Find/section-ticks/Changes, and outline Rename + neutral Delete… trigger', async () => {
  const { readFileSync } = await import('node:fs');
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const rowOf = (id: string) => findNode(rendered, el => el.dataset?.item === id);
    const stateOf = (id: string) => findNode(rowOf(id), el => el.classList.contains('pf-state'));
    const skillItems = () => all(rendered, el => !!el.dataset?.item && el.dataset.item.includes('skill:')).map(el => el.dataset.item);

    // 1. Mixed All (switching preview): empty state cells get .pf-state-empty, real state keeps 2 tracks, header stays non-empty.
    const switching = toolsHome({ out: { 'skill:notes': ['codex-cli', 'pi-cli'], 'skill:pager': ['codex-cli'] } });
    switching.skills.library.draft = { ...switching.skills.library.draft!, on: true };
    app.home = switching;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      stateOf('skill:pager')?.classList.contains('pf-state-empty'),
      stateOf('skill:draft')?.classList.contains('pf-state-empty'),
      stateOf('skill:notes')?.classList.contains('pf-state-empty'),
    ], [false, false, true], 'mixed All: pager says where its own Tools leave it out, draft turns off, notes’ tools-only change is Row C’s link’s to say');

    // Changes view: a cell whose words its heading says (Turns off; Out of Codex and Pi, notes' heading, its fold opened) is elided by cellWords and gets .pf-state-empty.
    findById(rendered, 'profile-changes')!.click();
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.deepEqual([
      textOf(stateOf('skill:draft')),
      stateOf('skill:draft')?.classList.contains('pf-state-empty'),
      textOf(stateOf('skill:notes')),
      stateOf('skill:notes')?.classList.contains('pf-state-empty'),
    ], ['', true, '', true], 'Changes marks state cells its headings say empty');
    findById(rendered, 'profile-all-items')!.click();

    // Mixed in-use All (Quiet): triage carries Still loads in Claude Code (no .pf-state-moves, still NOT empty), while blank issues & notes get .pf-state-empty.
    const issuesId = 'plugin:skill:alpha@team/issues';
    const quiet = toolsHome({ id: 'quiet', name: 'Quiet', items: ['skill:notes', 'skill:pager', issuesId] }, {
      pluginItems: [
        { tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'issues', description: '' }, { kind: 'skill', name: 'triage', description: '' }] },
        { tool: 'codex-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, skillsOff: ['triage'], items: [{ kind: 'skill', name: 'issues', description: '' }, { kind: 'skill', name: 'triage', description: '' }] },
      ],
    });
    app.home = quiet;
    profileState.open = 'quiet';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      stateOf(triage)?.classList.contains('pf-state-moves'),
      stateOf(triage)?.classList.contains('pf-state-empty'),
      stateOf(issuesId)?.classList.contains('pf-state-empty'),
      stateOf('skill:notes')?.classList.contains('pf-state-empty'),
    ], [false, false, true, true], 'in-use plugin row with Still loads in Claude Code is not empty while blank sibling and own rows are');

    // CSS contract for per-row empty state collapse.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.pf-row:has\(>\s*\.pf-state-empty\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/, 'per-row empty state collapses to 1 track');
    assert.match(css, /\.pf-row\s*>\s*\.pf-state-empty,\s*\.pf-tail\s*>\s*\.pf-state-empty\s*\{[^}]*display:\s*none/, 'an empty state cell hides cleanly, in Changes and in All’s tail');

    // 2. Alphabetical display order in All: shuffled personal rows, case-insensitive tie stability, interleaved plugins,
    // withBrought keeping children contiguous under root, cross-kind parent sorting child as root, Find hiding parent sorting child as root,
    // section tick retaining original saved ID order, and pinned Changes order untouched.
    const item = (key: string, name: string, on = true) => ({ key, name, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const writeId = 'plugin:skill:writing@team/write';
    const brainId = 'plugin:skill:writing@team/brainstorm';
    const outlineId = 'plugin:skill:writing@team/outline';
    const midId = 'plugin:skill:solo@team/mid';
    const trackerId = 'plugin:mcp:tracker@team/api';
    const crossTriageId = 'plugin:skill:tracker@team/triage';
    const orderHome = {
      home: '/home-w14-order', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind({ zeta: item('zeta', 'Zeta', false), bLow: item('bLow', 'beta', true), bCap: item('bCap', 'Beta', true), storm: item('storm', 'z-storm', false), alpha: item('alpha', 'alpha', true) }),
      mcp: kind({}),
      agents: kind({}),
      pluginItems: [
        { tool: 'claude-cli', plugin: 'writing', marketName: 'team', source: '/m', listed: true, off: true, items: [{ kind: 'skill', name: 'brainstorm', description: '' }, { kind: 'skill', name: 'outline', description: '' }, { kind: 'skill', name: 'write', description: '' }] },
        { tool: 'claude-cli', plugin: 'solo', marketName: 'team', source: '/m', listed: true, items: [{ kind: 'skill', name: 'mid', description: '' }] },
        { tool: 'claude-cli', plugin: 'tracker', marketName: 'team', source: '/m', listed: true, items: [{ kind: 'mcp', name: 'api', description: '' }, { kind: 'skill', name: 'triage', description: '' }] },
      ],
      profiles: { profiles: [{ id: 'ord', name: 'Order', items: ['skill:zeta', writeId, trackerId], switchesPluginItems: true }], plugins: [] },
    } as unknown as HomeView;
    app.home = orderHome;
    profileState.open = 'ord';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(skillItems(), [
      'skill:alpha', 'skill:bLow', 'skill:bCap', midId, crossTriageId, writeId, brainId, outlineId, 'skill:storm', 'skill:zeta',
    ], 'All sorts personal & plugin roots case-insensitively with stable ties, keeps brought children contiguous, and sorts cross-kind child as root');
    assert.deepEqual(all(rendered, el => el.classList.contains('pf-beneath')).map(el => el.dataset.item), [brainId, outlineId],
      'only same-kind brought children are .pf-beneath; cross-kind triage sorts as a root');

    // Find hiding parent (`write`) makes visible child (`brainstorm`) sort as a root ahead of `z-storm`.
    const findEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'storm';
    findEl.oninput?.({ target: findEl });
    assert.deepEqual([skillItems(), all(rendered, el => el.classList.contains('pf-beneath')).map(el => el.dataset.item)],
      [[brainId, 'skill:storm'], []], 'Find hiding parent sorts visible child as a root without .pf-beneath');
    findById(rendered, 'profile-find-clear')!.click();

    // Section tick saves IDs in original unsorted [...list, ...plugged] order, not display-sorted order.
    savedProfiles = [];
    (findById(rendered, 'pf-all-skill') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: true } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual((savedProfiles[0] as { items?: string[] }).items, [
      'skill:zeta', writeId, trackerId, 'skill:bLow', 'skill:bCap', 'skill:storm', 'skill:alpha', brainId, midId, outlineId, crossTriageId,
    ], 'section tick keeps original saved ID order');

    // Changes view keeps pinned plan order (zeta turning on, tracker's triage still loading, then bLow/bCap/alpha turning off in library insertion order), not alphabetical.
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item),
      ['skill:zeta', brainId, outlineId, writeId, crossTriageId, 'skill:bLow', 'skill:bCap', 'skill:alpha', midId],
      'Changes retains pinned plan order untouched');
    findById(rendered, 'profile-all-items')!.click();

    // 3. Button hierarchy: resting header shows outline small More button (folding Rename & neutral Delete… inside #profile-actions-menu); confirmation Delete stays red.
    for (const [label, homeData, id] of [['non-active', orderHome, 'ord'], ['active in-use', quiet, 'quiet']] as const) {
      app.home = homeData;
      profileState.open = id;
      profileState.confirmDelete = undefined;
      profileState.renaming = undefined;
      rendered = profilesPage() as unknown as FakeNode;
      const moreBtn = findById(rendered, 'profile-more')!;
      assert.deepEqual([
        moreBtn.classList.contains('btn') && moreBtn.classList.contains('outline') && moreBtn.classList.contains('small'),
        findById(rendered, 'profile-rename'),
        findById(rendered, 'profile-delete'),
      ], [true, undefined, undefined], `${label}: resting header shows outline small More button and hides bare Rename/Delete`);
      moreBtn.click();
      const renameBtn = findById(rendered, 'profile-rename')!;
      const deleteBtn = findById(rendered, 'profile-delete')!;
      assert.deepEqual([
        renameBtn.classList.contains('pf-menu-item'),
        deleteBtn.classList.contains('pf-menu-item'),
        deleteBtn.classList.contains('text-danger'),
        textOf(renameBtn),
        textOf(deleteBtn),
      ], [true, true, false, 'Rename', 'Delete…'], `${label}: More menu holds neutral Rename and Delete… items`);
      deleteBtn.click();
      const confirmBtn = findById(rendered, 'profile-delete-confirm')!;
      assert.deepEqual([confirmBtn.classList.contains('outline'), confirmBtn.classList.contains('text-danger'), textOf(confirmBtn)],
        [true, true, 'Delete'], `${label}: Delete confirmation keeps danger styling`);
      findById(rendered, 'profile-delete-cancel')!.click();
    }
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    profileState.confirmDelete = undefined;
    profileState.renaming = undefined;
    setRenderer(() => {});
  }
});

test('W15: Profiles save-vs-apply hint, preview (?) attached to final word with external card, each row’s cell and › at its end, the opened row spanning, and the kind heads’ jumps', async () => {
  const { readFileSync } = await import('node:fs');
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const item = (key: string, name: string, on: boolean, desc = '') => ({ key, name, description: desc, on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const makeHome = (profilePatch: Record<string, unknown> = {}, readOnly = false): HomeView => ({
      home: '/home-w15-pf', label: 'Home', mode: 'custom',
      sync: { access: readOnly ? { allowed: false, reason: 'Preview only.' } : { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind({ notes: item('notes', 'notes', true, 'Short handoff notes'), bench: item('bench', 'bench', false, 'Benchmark runner') }),
      mcp: kind({ docs: item('docs', 'docs', true, 'Docs MCP') }),
      agents: kind({ reviewer: item('reviewer', 'reviewer', true, 'Code reviewer') }),
      pluginItems: [],
      profiles: {
        profiles: [{ id: 'focus', name: 'Focused coding', items: ['skill:notes', 'skill:bench', 'mcp:docs', 'agent:reviewer'], switchesPluginItems: true, ...profilePatch }],
        plugins: [],
      },
    } as unknown as HomeView);

    // 1. Standing save hint removed from header (save timing lives in Tools (?)).
    // Give the profile what its links don't say (switchesPluginItems: false: plugin items stay) so preview.tip renders (#profile-preview-info) after the last link, Out of Codex.
    const withTip = makeHome({ tools: ['claude-cli', 'pi-cli'], switchesPluginItems: false });
    withTip.pluginItems = [{ tool: 'claude-cli', plugin: 'alpha', marketName: 'team', source: '/market', listed: true, items: [{ kind: 'skill', name: 'triage', description: '' }] }];
    app.home = withTip;
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const preview = findById(rendered, 'profile-preview')!;
    assert.equal(findNode(rendered, el => el.classList.contains('pf-edit-hint')), undefined, 'standing edit hint removed from header');

    // Preview (?) mark lives inside #profile-preview .pf-mark-keep beside the last link, while popover body sits outside #profile-preview on Row C, in the header[data-info-block].
    const previewMark = findById(preview, 'profile-preview-info');
    const previewCard = findById(rendered, 'profile-preview-info-card');
    const markKeep = previewMark?.closest('.pf-mark-keep');
    const subtitle = preview.closest('.profile-row-c');
    assert.ok(previewMark && markKeep && preview.contains(markKeep), '#profile-preview-info sits inside .pf-mark-keep inside #profile-preview');
    assert.equal(textOf(markKeep), 'Out of Codex 3', 'nowrap wrapper holds the last link beside textless SVG mark');
    assert.ok(previewCard && subtitle?.contains(previewCard) && !preview.contains(previewCard) && 'data-info-block' in (preview.closest('.profile-header')?.attrs ?? {}), 'popover card sits outside #profile-preview on Row C');
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Out of Codex 3'], '#profile-preview renders ordered count links without middots');
    assert.equal(textOf(previewCard), 'Plugin items stay as they are.', 'popover card says what the links don’t');

    // In-use All and read-only both omit standing .pf-edit-hint.
    const inUse = makeHome({ items: ['skill:notes', 'mcp:docs', 'agent:reviewer'] });
    app.home = inUse;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('pf-edit-hint')), undefined);
    app.home = makeHome({}, true);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('pf-edit-hint')), undefined, 'read-only detail omits standing edit hint');

    // 2. Every All row ends in its cell and its › (.pf-tail); the opened row's tools sit in a cell spanning its own detail row.
    app.home = makeHome({ out: { 'mcp:docs': ['codex-cli'] } });
    rendered = profilesPage() as unknown as FakeNode;
    const rowOf = (id: string) => findNode(rendered, el => el.dataset?.item === id)!;
    const tailOf = (id: string) => findNode(rowOf(id), el => el.classList.contains('pf-tail'));
    assert.deepEqual(['skill:bench', 'skill:notes', 'mcp:docs'].map(id => [textOf(findNode(tailOf(id), el => el.classList.contains('pf-state'))), !!findById(tailOf(id), `pf-tools-${id}`)]),
      [['Turns on', true], ['', true], ['', true]], 'what the switch does (docs’ tools-only change is Row C’s link’s to say), then ›');
    const skillCount = () => textOf(findNode(findById(rendered, 'pf-section-skill'), el => el.classList.contains('pf-section-count')));
    assert.equal(skillCount(), '2 of 2 ticked', 'All Skills count before opening Tools');
    findById(rendered, 'pf-tools-skill:bench')!.click();
    const benchToggle = findById(rendered, 'pf-tools-skill:bench')!;
    const benchList = findById(rendered, 'pf-tools-list-skill:bench')!;
    const benchCell = benchList.parent!;
    const benchToolsRow = benchCell.parent!;
    assert.deepEqual(
      [benchToggle.attrs['aria-expanded'], benchToggle.attrs['aria-controls'], benchList.attrs.role, benchCell.attrs.role, benchCell.attrs.id, benchCell.attrs['aria-colspan'], benchToolsRow.attrs.role, benchToolsRow.classList.contains('pf-details-row')],
      ['true', 'pf-row-details-skill:bench', 'group', 'cell', 'pf-row-details-skill:bench', '2', 'row', true],
      'opened row sits inside a spanning table cell in its own detail row with its › pointing at it');
    assert.equal(rowOf('skill:bench').children.some(child => typeof child === 'object' && child !== null && (child as FakeNode).attrs?.role === 'group'), false, 'item row has no bare role="group" direct child');
    assert.equal(skillCount(), '2 of 2 ticked', 'All Skills count stays exact while Tools is expanded');
    findById(rendered, 'pf-tools-skill:bench')!.click();
    assert.equal(skillCount(), '2 of 2 ticked', 'All Skills count stays exact after collapsing Tools');

    // Changes view section count counts its items; their rows have no Tools there (a row's tools are chosen in All).
    const turnsOnCount = () => textOf(findNode(all(rendered, el => el.classList.contains('pf-section')).find(sec => textOf(findNode(sec, el => el.tag === 'strong')) === 'Turns on'), el => el.classList.contains('pf-section-count')));
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([turnsOnCount(), findById(rendered, 'pf-tools-skill:bench')], ['1', undefined], 'Changes Turns on counts its one row, with no Tools there');
    findById(rendered, 'profile-all-items')!.click();

    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.pf-details-row\s*\{[^}]*display:\s*block/, 'opened detail row spans full table width');

    // 3. Each kind head's jumps: the other kinds shown (by Find too), scrolling #profile-scroll to a head's normal-flow position, focusing its title.
    const jumpsOf = (kind: string) => all(findById(rendered, `pf-section-${kind}`), el => el.classList.contains('section-jump-link')).map(el => [el.dataset.jump, textOf(el)]);
    assert.deepEqual([jumpsOf('skill'), jumpsOf('agent')], [[['mcp', 'MCP servers'], ['agent', 'Agents']], [['skill', 'Skills'], ['mcp', 'MCP servers']]]);
    const scrollEl = findById(rendered, 'profile-scroll')!;
    scrollEl.rect = { top: 100, bottom: 500, height: 400 };
    scrollEl.scrollTop = 300;
    const skillSection = findById(rendered, 'pf-section-skill')!;
    // Simulate a stuck sticky heading whose rect is at top (100) while sticky, and normal-flow (-160) once unstuck (position = 'static').
    skillSection.getBoundingClientRect = () => (skillSection.style.position === 'static' ? { top: -160, bottom: -127, height: 33 } : { top: 100, bottom: 133, height: 33 });
    findNode(findById(rendered, 'pf-section-agent'), el => el.dataset?.jump === 'skill')!.click();
    assert.equal(scrollEl.scrollTop, 40, 'jumping back to a stuck sticky heading scrolls to its normal-flow position, the Tools row above it');
    assert.equal(skillSection.style.position, '', 'sticky position restored after measuring normal-flow top');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'pf-section-title-skill', 'focus lands on section heading, not bulk tick');

    // Find filtering down to 1 kind leaves its head no jump; clearing restores them; Changes' heads have none.
    const findEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'docs';
    findEl.oninput?.({ target: findEl });
    assert.equal(findNode(rendered, el => el.classList.contains('pf-section-jump')), undefined, 'single matching kind: no jumps');
    findById(rendered, 'profile-find-clear')!.click();
    assert.deepEqual(jumpsOf('mcp'), [['skill', 'Skills'], ['agent', 'Agents']], 'clearing Find restores the jumps');
    findById(rendered, 'profile-changes')!.click();
    assert.equal(findNode(rendered, el => el.classList.contains('pf-section-jump')), undefined, 'Changes view has no kind jumps');
    findById(rendered, 'profile-all-items')!.click();
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});

test('Profiles moves save timing into the Tools row’s (?), says a profile-wide tool change once by its link (not on each row) while keeping restorations and menu See changes, puts Found in #pf-found after the list, and names the plugin in Claude Code companion notes', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const item = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
    const fact = (key: string) => ({ key, name: key, description: '', copies: {}, on: true, except: [], cannot: {}, edited: [] });
    const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    const makeHome = (profilePatch: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): HomeView => ({
      home: '/home-lane-f', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind({ notes: item('notes', true), pager: item('pager', true, ['pi-cli']), draft: item('draft', false) }, [fact('notes'), fact('found-only')]),
      mcp: kind({}),
      agents: kind({}),
      pluginItems: [{ tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', source: '/m', listed: true,
        items: [{ kind: 'mcp', name: 'tracker-api', description: '' }, { kind: 'skill', name: 'triage', description: '' }] }],
      profiles: {
        profiles: [
          { id: 'focus', name: 'Focused coding', items: ['skill:notes', 'skill:draft', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true, ...profilePatch },
        ],
        plugins: [],
      },
      ...extra,
    } as unknown as HomeView);

    // 1. Save hint leaves the header; Tools (?) carries "Saving leaves your tools as they are." and configured omissions, with no inline .pf-tools-summary.
    app.home = makeHome({ tools: ['claude-cli', 'pi-cli'] });
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('pf-edit-hint')), undefined, 'standing edit hint removed from header');
    assert.equal(findNode(rendered, el => el.classList.contains('pf-tools-summary')), undefined, 'inline Tools exclusion summary removed');
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')),
      'Ticks save to Focused coding at once; your tools change when you switch to it. Switching keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.', 'the Tools button names Codex (· no Codex); the card does not repeat it');

    // 2. Bulk untick of Codex: notes (out of Codex) is truthfully shown in All cell, the header's count links, and Changes pins (under its tools-only fold, opened) alongside draft (turns on) and pager (turns off).
    const stateOf = (id: string) => textOf(findNode(findNode(rendered, el => el.dataset?.item === id), el => el.classList.contains('pf-state')));
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Still loads 1', 'Turns off 1', 'Out of Codex 1'], 'profile-wide Codex row counted truthfully by its link alongside contextual Still loads');
    assert.equal(stateOf('skill:notes'), '', 'profile-wide Codex row: its link says Out of Codex once, its cell nothing');
    findById(rendered, 'profile-changes')!.click();
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item), ['skill:draft', 'plugin:skill:issue-tracker@team/triage', 'skill:pager', 'skill:notes']);
    assert.deepEqual(all(rendered, el => el.classList.contains('pf-section')).map(el => textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? '')))), ['Turns on', 'Still loads', 'Turns off', 'Out of Codex']);
    assert.equal(stateOf('skill:notes'), '', 'blank under the heading that says it');
    findById(rendered, 'profile-all-items')!.click();

    // Individual untick of Pi on notes stays visible alongside bulk untick of Codex.
    app.home = makeHome({ tools: ['claude-cli', 'pi-cli'], out: { 'skill:notes': ['pi-cli'] } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Still loads 1', 'Turns off 1', 'Out of Codex and Pi 1']);
    assert.equal(stateOf('skill:notes'), '', 'said once, by the link');

    // Tool-only bulk untick: both changed and non-changed Everyday show full listedChanges (Still loads 1 + Out of Codex 2).
    const toolOnly = makeHome({ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'plugin:mcp:issue-tracker@team/tracker-api'], tools: ['claude-cli', 'pi-cli'], out: { 'skill:pager': ['pi-cli'] } }, {
      profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true, tools: ['claude-cli', 'pi-cli'], out: { 'skill:pager': ['pi-cli'] } }], plugins: [], last: 'everyday' },
    });
    app.home = toolOnly;
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(previewLinks(), ['Still loads 1', 'Out of Codex 2'], 'changed profile shows full listedChanges including profile-wide tool omissions');
    assert.equal(stateOf('skill:notes'), '', 'changed profile: its link says Out of Codex, not each row');
    app.home = { ...toolOnly, profiles: { ...toolOnly.profiles, last: undefined } };
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(previewLinks(), ['Still loads 1', 'Out of Codex 2'], 'non-changed tool-only bulk untick shows a truthful count');
    assert.equal(stateOf('skill:notes'), '', 'non-changed tool-only bulk untick: said by its link, not the row');
    app.home = toolOnly;
    let status = profileStatus() as unknown as FakeNode;
    findById(status, 'status-profile')!.click();
    status = profileStatus() as unknown as FakeNode;
    assert.ok(findById(status, 'status-profile-see-changes'), 'status bar menu still offers See changes… for tool-only switch');
    assert.equal(findById(status, 'status-profile-more-everyday'), undefined, 'changed Apply row has no redundant disclosure chevron');
    findById(status, 'status-profile')!.click();

    // 3. Found items sit in closed #pf-found after .pf-table, and Find matching 0 found items hides #pf-found.
    app.home = makeHome();
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'pf-found-toggle')), 'Found, not added 1');
    const findEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'found-only';
    findEl.oninput?.({ target: findEl });
    assert.ok(findById(rendered, 'pf-found')?.hasAttribute('open'), 'Find matching 0 profile rows and 1 found item auto-opens #pf-found');
    findEl.value = 'zzz-no-match';
    findEl.oninput?.({ target: findEl });
    const noneEl = findNode(rendered, el => el.classList.contains('pf-none'))!;
    assert.equal(textOf(noneEl), 'Nothing matches “zzz-no-match” in this profile.');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'zero matching found items hides #pf-found');
    findById(rendered, 'profile-find-clear')!.click();

    // 4. Claude Code companion skill note, in the row's opened details (no press), clarifies switching turns it on.
    findById(rendered, 'pf-tools-plugin:mcp:issue-tracker@team/tracker-api')!.click();
    assert.deepEqual(all(findById(rendered, 'pf-row-details-plugin:mcp:issue-tracker@team/tracker-api'), el => el.classList.contains('pf-note')).map(textOf),
      ['Keeps triage on in Claude Code.']);
    findById(rendered, 'pf-tools-plugin:mcp:issue-tracker@team/tracker-api')!.click();
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});

test('See changes… from status menu lands on pinned Changes with profile-wide rows, Tools (?) and the status bar say how edits apply, opened rows say why there are no boxes, companion note opens companion file, and Found stays in #pf-found', async () => {
  const { profileState, saveProfileDef, setRenderer, showPage } = await import('../src/app.ts');
  let statusNode: FakeNode | null = null;
  setRenderer(() => {
    rendered = profilesPage() as unknown as FakeNode;
    statusNode = profileStatus() as unknown as FakeNode;
  });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
  const fact = (key: string) => ({ key, name: key, description: '', copies: {}, on: true, except: [], cannot: {}, edited: [] });
  const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
  const manySkills = Array.from({ length: 35 }, (_, i) => `skill-${String(i + 1).padStart(2, '0')}`);
  const mkHome = (profiles: Profile[], extra: Partial<HomeView['profiles']> = {}, skillNames = ['notes', 'draft', 'pager']): HomeView => ({
    home: '/home-profiles', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind(
      Object.fromEntries(skillNames.map(k => [k, libItem(k, k !== 'draft', k === 'pager' ? ['pi-cli'] : [])])),
      [...skillNames.map(fact), fact('found-one')],
    ),
    mcp: kind({}),
    agents: kind({}),
    pluginItems: [{
      tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', source: '/m', listed: true,
      items: [
        { kind: 'mcp', name: 'tracker-api', description: 'Tracks issues.' },
        { kind: 'skill', name: 'triage', description: 'Triages issues.', path: 'skills/triage' },
      ],
    }],
    profiles: { profiles, plugins: [], ...extra },
  } as unknown as HomeView);
  try {
    // 1a. Clicking See changes… from status menu on tool-only Everyday · changed lands in Changes showing Changes tools and Out of Codex;
    // pressing All keeps the menu list (Changes/All switch + Out of Codex cells), and pressing Changes returns to it.
    const everydayOut: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true, tools: ['claude-cli', 'pi-cli'], out: { 'skill:pager': ['pi-cli'] } };
    app.home = mkHome([everydayOut], { last: 'everyday' });
    app.page = 'overview';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    statusNode = profileStatus() as unknown as FakeNode;
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-see-changes')!.click();
    assert.equal(app.page, 'profiles');
    assert.ok(findNode(rendered, el => el.classList.contains('pf-changes')), 'See changes… opens Profiles in Changes view');
    assert.deepEqual(all(rendered, el => el.classList.contains('pf-section')).map(el => textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? '')))), ['Still loads', 'Out of Codex']);
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.equal(textOf(findNode(findNode(rendered, el => el.dataset?.item === 'skill:notes'), el => el.classList.contains('pf-state'))), '', 'blank under the heading that says it');
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(findNode(rendered, el => el.classList.contains('pf-changes')), undefined, 'All shows full list');
    assert.deepEqual([textOf(findById(rendered, 'profile-changes')), previewLinks()], ['Changes', ['Still loads 1', 'Out of Codex 2']], 'Changes switch stays on All during a menu visit');
    assert.equal(textOf(findNode(findNode(rendered, el => el.dataset?.item === 'skill:notes'), el => el.classList.contains('pf-state'))), '', 'Out of Codex said once, by its link, on All during a menu visit');
    findById(rendered, 'profile-changes')!.click();
    assert.ok(findNode(rendered, el => el.classList.contains('pf-changes')), 'pressing Changes returns to the menu list');
    assert.equal(textOf(findNode(findNode(rendered, el => el.dataset?.item === 'skill:notes'), el => el.classList.contains('pf-state'))), '');
    // Leaving Profiles clears fromMenu; both changed and non-changed profiles keep full listedChanges (Still loads 1 + Out of Codex 2).
    showPage('overview');
    showPage('profiles');
    assert.equal(profileState.fromMenu, undefined, 'leaving Profiles clears fromMenu');
    assert.deepEqual(previewLinks(), ['Still loads 1', 'Out of Codex 2'], 'changed profile keeps full listedChanges');
    app.home = mkHome([everydayOut]);
    profileState.fromMenu = 'everyday';
    showPage('overview');
    showPage('profiles');
    assert.equal(profileState.fromMenu, undefined, 'leaving Profiles clears fromMenu on a non-changed profile');
    assert.deepEqual(previewLinks(), ['Still loads 1', 'Out of Codex 2'], 'non-changed tool-only profile still shows a truthful count');

    // 1b. Clicking Open in Profiles… under "and N more" on a regular non-in-use profile with 35 profile-wide affected items lands in Changes with all 35 rows (its fold opened) and survives All -> Changes.
    const everydayAll35: Profile = { id: 'everyday', name: 'Everyday', items: [...manySkills.map(k => `skill:${k}`), 'plugin:mcp:issue-tracker@team/tracker-api', 'plugin:skill:issue-tracker@team/triage'], switchesPluginItems: true };
    const bulkProfile: Profile = { id: 'bulk', name: 'Bulk', items: [...manySkills.map(k => `skill:${k}`), 'plugin:mcp:issue-tracker@team/tracker-api', 'plugin:skill:issue-tracker@team/triage'], switchesPluginItems: true, tools: ['claude-cli', 'pi-cli'], out: {} };
    app.home = mkHome([everydayAll35, bulkProfile], { last: 'everyday' }, manySkills);
    app.page = 'overview';
    profileState.open = 'bulk';
    profileState.changes = undefined;
    statusNode = profileStatus() as unknown as FakeNode;
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-bulk')!.click();
    assert.ok(textOf(findNode(findById(statusNode, 'status-profile-changes-bulk'), el => el.classList.contains('pf-menu-changes-line'))).endsWith(' and 32 more'));
    findById(statusNode, 'status-profile-changes-open-bulk')!.click();
    assert.ok(findNode(rendered, el => el.classList.contains('pf-changes')), 'Open in Profiles… opens Changes view');
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.equal(all(rendered, el => el.classList.contains('pf-row') && !!el.dataset?.item).length, 35, 'all 35 profile-wide rows are pinned');
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(textOf(findById(rendered, 'profile-preview')), 'Out of Codex 35', 'All preserves all 35 changes');
    findById(rendered, 'profile-changes')!.click();
    assert.equal(all(rendered, el => el.classList.contains('pf-row') && !!el.dataset?.item).length, 35, 'returning to Changes restores all 35 rows');

    // 2a. Tools (?) card explains how edits take effect for any in-use profile (switched-to or inferred) and for not-in-use profiles.
    const everydayInUse: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true };
    const focus: Profile = { id: 'focus', name: 'Focused coding', items: ['skill:notes', 'skill:draft', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true };
    const inUseCard = 'Ticks save to Everyday at once and leave your tools as they are. Applying keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.';
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')), inUseCard);
    app.home = mkHome([everydayInUse, focus]);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')), inUseCard);
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    profileState.open = 'focus';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')),
      'Ticks save to Focused coding at once; your tools change when you switch to it. Switching keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.');

    // 2b. Editing an in-use profile (both switched-to and inferred) puts Apply to my tools in the header and says in the status bar how
    // the edit takes effect, with no band; emptying an in-use profile (no Apply button) omits the button promise; migration adds "Other
    // profiles keep their tool choices."; ordinary not-in-use edit stays quiet.
    const outcome = () => app.outcome;
    const saidNow = () => [outcome(), app.said.text, app.said.quiet];
    for (const [extra, afterExtra] of [[{ last: 'everyday' }, { last: 'everyday' }], [{}, { inferred: 'everyday' }]] as [Partial<HomeView['profiles']>, Partial<HomeView['profiles']>][]) {
      app.home = mkHome([everydayInUse, focus], extra);
      app.page = 'profiles';
      profileState.open = 'everyday';
      app.outcome = undefined;
      saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, ...afterExtra, profiles: [everydayOut, focus] } });
      await saveProfileDef({ id: 'everyday', tools: ['claude-cli', 'pi-cli'] });
      assert.deepEqual(saidNow(), [undefined, 'Saved to Everyday. Your tools stay as they are until you press Apply to my tools.', false]);
      assert.equal(textOf(findById(rendered, 'profile-switch')), 'Apply to my tools', 'Apply to my tools is present in the header after editing');
    }
    // Emptying an in-use profile leaves no Switch button -> band omits the Switch promise.
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    app.outcome = undefined;
    saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, profiles: [{ ...everydayInUse, items: [] }, focus] } });
    await saveProfileDef({ id: 'everyday', items: [] });
    assert.deepEqual(saidNow(), [undefined, 'Saved to Everyday. Your tools stay as they are.', false]);
    assert.equal(findById(rendered, 'profile-switch'), undefined);
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    app.outcome = undefined;
    saveReply = () => ({ id: 'focus', filled: ['Everyday'], profiles: { ...app.home!.profiles, profiles: [everydayInUse, { ...focus, tools: ['claude-cli', 'pi-cli'] }] } });
    await saveProfileDef({ id: 'focus', tools: ['claude-cli', 'pi-cli'] });
    assert.deepEqual(saidNow(), [undefined, 'Saved to Focused coding. Your tools change when you switch to it. Other profiles keep their tool choices.', false]);
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    app.outcome = undefined;
    saveReply = () => ({ id: 'focus', profiles: { ...app.home!.profiles, profiles: [everydayInUse, { ...focus, tools: ['claude-cli', 'pi-cli'] }] } });
    await saveProfileDef({ id: 'focus', tools: ['claude-cli', 'pi-cli'] });
    assert.deepEqual([outcome(), app.said.quiet], [undefined, true], 'ordinary edit on a not-in-use profile stays quiet');
    saveReply = undefined;

    // 4. Unticked personal rows and plugin rows show no dash; their opened rows say why there are no boxes.
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const trackerId = 'plugin:mcp:issue-tracker@team/tracker-api';
    const detailsOf = (id: string) => findById(rendered, `pf-row-details-${id}`) ?? (findById(rendered, `pf-tools-${id}`)!.click(), findById(rendered, `pf-row-details-${id}`));
    const linesOf = (id: string) => all(detailsOf(id), el => el.classList.contains('pf-details-line')).map(textOf);
    assert.equal(findNode(rendered, el => el.classList.contains('pf-tools-none')), undefined, 'no dash');
    assert.deepEqual([linesOf('skill:pager'), linesOf(trackerId)], [['Tick it to choose its tools.'], ['Tracks issues.', 'Its tools follow issue-tracker.']]);

    // 5. Companion note, in the opened row, reads "Keeps triage on in Claude Code." while already on, "Also turns triage on in Claude Code." when plugin is off,
    // disappears when the profile leaves Claude Code out, and carries a file mark for triage.
    const noteEl = findNode(detailsOf(trackerId), el => el.classList.contains('pf-note'))!;
    assert.equal(textOf(noteEl), 'Keeps triage on in Claude Code.');
    const compFileBtn = findNode(noteEl, el => el.classList.contains('row-file-btn'));
    assert.ok(compFileBtn, 'companion skill name carries its own file mark');
    assert.match(compFileBtn.attrs['aria-label'] ?? compFileBtn.attrs.title ?? '', /triage/i);
    compFileBtn.click();
    assert.ok(findById(rendered, 'file-panel-profiles'), 'clicking companion file mark opens triage panel under tracker-api row');
    assert.match(textOf(findById(rendered, 'file-panel-profiles')), /triage/i);
    compFileBtn.click();
    // When Claude Code's plugin is currently off, switching turns triage on -> "Also turns triage on in Claude Code."
    const offHome = mkHome([everydayInUse, focus], { last: 'everyday' });
    (offHome.pluginItems![0] as unknown as { off: boolean }).off = true;
    app.home = offHome;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(detailsOf(trackerId), el => el.classList.contains('pf-note'))), 'Also turns triage on in Claude Code.');
    // When the profile leaves Claude Code out, no companion note appears.
    app.home = mkHome([everydayInUse, { ...focus, tools: ['codex-cli', 'pi-cli'] }], { last: 'everyday' });
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(detailsOf(trackerId), el => el.classList.contains('pf-note')), undefined, 'leaving Claude Code out omits the companion note');
    app.home = mkHome([everydayInUse, focus], { last: 'everyday' });
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, `pf-tools-${trackerId}`)!.click();

    // 6. Closed #pf-found after .pf-table; empty Find hides #pf-found when 0 found items match.
    assert.equal(textOf(findById(rendered, 'pf-found-toggle')), 'Found, not added 1');
    const findEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findEl.value = 'zzz-none';
    findEl.oninput?.({ target: findEl });
    const noneEl = findNode(rendered, el => el.classList.contains('pf-none'))!;
    assert.equal(textOf(noneEl), 'Nothing matches “zzz-none” in this profile.');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'no browse-all #pf-found on zero Find hits');
    findById(rendered, 'profile-find-clear')!.click();
  } finally {
    saveReply = undefined;
    app.outcome = undefined;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});

test('Editing the profile in use offers Apply to my tools with full preview, merges newly changing rows into open Changes, and Applies with Undo', async () => {
  const { profileState, saveProfileDef, setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | null = null;
  setRenderer(() => {
    rendered = profilesPage() as unknown as FakeNode;
    statusNode = profileStatus() as unknown as FakeNode;
  });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
  const kind = (library: Record<string, unknown>, managed: HarnessId[] = tools) => ({ tools: managed, items: [], library, gate: { state: 'ready' }, notices: [] });
  const mkHome = (profiles: Profile[], extra: Partial<HomeView['profiles']> = {}, opts: { managed?: HarnessId[]; readOnly?: boolean; draftOn?: boolean; pagerOn?: boolean } = {}): HomeView => {
    const managed = opts.managed ?? tools;
    return {
      home: '/home-apply', label: 'Home', mode: 'custom',
      sync: { access: opts.readOnly ? { allowed: false, reason: 'Preview only.' } : { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed },
      skills: kind({ notes: libItem('notes', true), pager: libItem('pager', opts.pagerOn ?? true), draft: libItem('draft', opts.draftOn ?? false) }, managed),
      mcp: kind({}, managed),
      agents: kind({}, managed),
      pluginItems: [],
      profiles: { profiles, plugins: [], ...extra },
    } as unknown as HomeView;
  };
  const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager'], switchesPluginItems: true };
  const focus: Profile = { id: 'focus', name: 'Focused coding', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true };
  const outcome = () => app.outcome;
  try {
    // 1. Clean in-use Everyday: no Apply button, no Changes toggle, Tools (?) omits Apply to my tools.
    app.home = mkHome([everyday, focus], { last: 'everyday' });
    app.page = 'profiles';
    app.outcome = undefined;
    profileState.open = 'everyday';
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'profile-switch'), findById(rendered, 'profile-changes')], [undefined, undefined]);
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')),
      'Ticks save to Everyday at once and leave your tools as they are. Applying keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.');

    // 2. Tick skill:draft in Everyday: no library/tool write, the status bar names Apply to my tools (no band), header + preview + Changes + Tools (?) update.
    const edited: Profile = { ...everyday, items: ['skill:notes', 'skill:pager', 'skill:draft'] };
    const snapBefore = JSON.stringify(app.home.skills);
    saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, profiles: [edited, focus] } });
    await saveProfileDef({ id: 'everyday', items: edited.items });
    assert.equal(JSON.stringify(app.home.skills), snapBefore, 'saving profile touches no library item');
    assert.deepEqual([outcome(), app.said.text, app.said.quiet], [undefined, 'Saved to Everyday. Your tools stay as they are until you press Apply to my tools.', false]);
    const applyBtn = findById(rendered, 'profile-switch')!;
    assert.equal(textOf(applyBtn), 'Apply to my tools');
    assert.equal(applyBtn.attrs.title, 'Applies what Changes lists. One step in History.');
    assert.deepEqual([textOf(findById(rendered, 'profile-preview')), findById(rendered, 'profile-preview')?.attrs['aria-label']], ['Turns on 1', 'What applying changes']);
    assert.equal(textOf(findById(rendered, 'profile-changes')), 'Changes');
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')),
      'Ticks save to Everyday at once; your tools change when you press Apply to my tools. Applying keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.');

    // 3. Open Changes, then untick Codex in Tools for this profile (profile-wide tool omission): full listedChanges rows appear immediately.
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item), ['skill:draft']);
    const withoutCodex: Profile = { ...edited, tools: ['claude-cli', 'pi-cli'], out: {} };
    saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, profiles: [withoutCodex, focus] } });
    await saveProfileDef({ id: 'everyday', tools: ['claude-cli', 'pi-cli'] });
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item), ['skill:draft', 'skill:notes', 'skill:pager']);
    assert.deepEqual([all(rendered, el => el.classList.contains('pf-section')).map(el => textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? '')))),
      textOf(findNode(findNode(rendered, el => el.dataset?.item === 'skill:notes'), el => el.classList.contains('pf-state')))], [['Turns on', 'Out of Codex'], '']);
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Out of Codex 2']);
    profileState.changes = undefined;
    app.home = mkHome([edited, focus], { last: 'everyday' });
    rendered = profilesPage() as unknown as FakeNode;

    // 4. Status bar menu shows direct Apply to my tools (accessible name Apply to my tools (Everyday), described by its subtitle) with no undo-2 SVG and no disclosure chevron, with See changes… directly underneath.
    statusNode = profileStatus() as unknown as FakeNode;
    findById(statusNode, 'status-profile')!.click();
    const backBtn = findById(statusNode, 'status-profile-switch-back')!;
    assert.equal(textOf(findNode(backBtn, el => el.classList.contains('pf-menu-name'))), 'Apply to my tools');
    assert.equal(backBtn.attrs['aria-label'], 'Apply to my tools (Everyday)');
    assert.equal(backBtn.attrs['aria-describedby'], 'status-profile-switch-back-preview');
    assert.equal(backBtn.attrs.title, 'Applies what Changes lists. One step in History.');
    assert.equal(textOf(findNode(backBtn, el => el.classList.contains('pf-menu-preview'))), 'Turns on draft', 'Apply names its item');
    const tickSlot = findNode(backBtn, el => el.classList.contains('pf-menu-tick'))!;
    assert.equal(findNode(tickSlot, el => el.tag === 'svg'), undefined, 'Apply row has no undo-2 icon');
    assert.equal(findById(statusNode, 'status-profile-more-everyday'), undefined, 'Apply row has no disclosure chevron');
    assert.equal(backBtn.closest('.pf-menu-row'), null, 'Apply row renders directly without .pf-menu-row wrapper');
    assert.ok(findById(statusNode, 'status-profile-see-changes'), 'See changes… sits directly underneath Apply');
    findById(statusNode, 'status-profile')!.click();

    // 5. Clicking Apply to my tools calls switchProfile(id, home, true), shows Applied profile Everyday: … with Undo.
    switchCalls = [];
    const afterApplyHome = mkHome([edited, focus], { last: 'everyday' }, { draftOn: true });
    switchReply = () => ({
      name: 'Everyday', on: ['draft'], off: [], left: [], results: [], reloads: [], event: 'ev-apply-1',
      profile: { toName: 'Everyday', toId: 'everyday', applied: true as const, on: [{ id: 'skill:draft', name: 'draft' }], off: [] },
      view: afterApplyHome,
    });
    findById(rendered, 'profile-switch')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(switchCalls[0], ['everyday', '/home-apply', true]);
    assert.equal(outcome()?.text, 'Applied profile Everyday: 1 item turned on.');
    assert.equal(textOf(findById(rendered, 'outcome-undo')), 'Undo');
    assert.equal(findById(rendered, 'outcome-undo')?.attrs.title, 'Turns back each item this Apply changed, unless something changed it since.');

    // 6. Non-changed profile keeps Switch to Focused coding; read-only disables Apply with whyReadOnly and omits Apply promise in Tools (?).
    profileState.open = 'focus';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-switch')), 'Switch to Focused coding');
    app.home = mkHome([edited, focus], { last: 'everyday' }, { readOnly: true });
    profileState.open = 'everyday';
    rendered = profilesPage() as unknown as FakeNode;
    const roBtn = findById(rendered, 'profile-switch')!;
    assert.equal(roBtn.hasAttribute('disabled'), true);
    assert.equal(roBtn.attrs.title, 'Preview only.');
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')).includes('Apply to my tools'), false);

    // 7. Wholly held off-plugin on changed profile shows turnOnControl, Can’t apply · …, and omits Apply promise from Tools (?).
    const heldHome = homeWith([['codex-cli', { off: true }]]);
    heldHome.profiles.last = 'work';
    app.home = heldHome;
    profileState.open = 'work';
    putPageData(market.read, viewWith(['codex-cli']));
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-preview')), 'Can’t apply · alpha is off in Codex');
    assert.ok(findById(rendered, 'profile-turn-on'));
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')).includes('Apply to my tools'), false);
    resetMarket();

    // 8. Unmanaged / uninstalled tool in profile.tools: absent when managed tools match, applies only to managed tools when they differ.
    const unmanagedMatch: Profile = { ...everyday, tools: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] };
    app.home = mkHome([unmanagedMatch], { last: 'everyday' }, { managed: ['claude-cli', 'codex-cli'] });
    profileState.open = 'everyday';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-switch'), undefined, 'unmanaged tool in profile.tools does not trigger Apply when managed tools match');
    const unmanagedDiff: Profile = { ...edited, tools: ['claude-cli', 'opencode-cli'] };
    app.home = mkHome([unmanagedDiff], { last: 'everyday' }, { managed: ['claude-cli', 'codex-cli'] });
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-switch')), 'Apply to my tools');
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Out of Codex 2']);
  } finally {
    saveReply = undefined;
    switchReply = undefined;
    switchCalls = [];
    app.outcome = undefined;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});

test('Open Changes on a changed profile stays live: tool re-tick drops reverted rows, and a Library change drops a row it reverts and moves one that turns', async () => {
  const { profileState, saveProfileDef, setRenderer } = await import('../src/app.ts');
  let rendered!: FakeNode;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const mkHome = (profiles: Profile[], on: { notes: boolean; pager: boolean; draft: boolean }): HomeView => ({
    home: '/home-live-changes', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind({ notes: libItem('notes', on.notes), pager: libItem('pager', on.pager), draft: libItem('draft', on.draft) }),
    mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles, plugins: [], last: 'everyday' },
  } as unknown as HomeView);
  const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager'], switchesPluginItems: true };
  const edited: Profile = { ...everyday, items: ['skill:notes', 'skill:pager', 'skill:draft'] };
  const withoutCodex: Profile = { ...edited, tools: ['claude-cli', 'pi-cli'], out: {} };
  const withoutPager: Profile = { ...everyday, items: ['skill:notes'] };
  try {
    // 1. Open Changes with draft turning on -> untick Codex (Out of Codex 2 more, its fold opened) -> tick Codex again (Turns on 1 alone, drops Codex-only rows).
    app.home = mkHome([edited], { notes: true, pager: true, draft: false });
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item), ['skill:draft']);
    saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, profiles: [withoutCodex] } });
    await saveProfileDef({ id: 'everyday', tools: ['claude-cli', 'pi-cli'] });
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.deepEqual([previewLinks(rendered), all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item)],
      [['Turns on 1', 'Out of Codex 2'], ['skill:draft', 'skill:notes', 'skill:pager']]);
    saveReply = () => ({ id: 'everyday', profiles: { ...app.home!.profiles, profiles: [edited] } });
    await saveProfileDef({ id: 'everyday', tools: ['claude-cli', 'codex-cli', 'pi-cli'] });
    assert.deepEqual([textOf(findById(rendered, 'profile-preview')), all(rendered, el => el.classList.contains('pf-section')).map(el => textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? '')))), all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item)],
      ['Turns on 1', ['Turns on'], ['skill:draft']]);

    // 2. Untick pager -> open Changes -> pager and notes turned off in the Library: pager no longer changes and leaves the list (no row reads
    // No change), and notes, which the profile has, moves under Turns on.
    app.home = mkHome([withoutPager], { notes: true, pager: true, draft: false });
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item), ['skill:pager']);
    app.home = mkHome([withoutPager], { notes: false, pager: false, draft: false });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      all(rendered, el => el.classList.contains('pf-section')).map(el => textOf(findNode(el, c => c.tag === 'strong'))),
      all(rendered, el => el.classList.contains('pf-section-count')).map(textOf),
      all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item),
      textOf(findById(rendered, 'profile-preview')),
      textOf(findNode(rendered, el => el.classList.contains('pf-changes'))).includes('No change'),
    ], [['Turns on'], ['1'], ['skill:notes'], 'Turns on 1', false]);
  } finally {
    saveReply = undefined;
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Changed profile uses Apply verb on all seven hovers and bands (ticks, own tools, the Tools row, way-past, older-profile band, empty band)', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  let rendered!: FakeNode;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const mkHome = (profiles: Profile[], last = profiles[0]!.id): HomeView => ({
    home: '/home-apply-hovers', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind({ notes: libItem('notes', true), draft: libItem('draft', false) }),
    mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles, plugins: [], last },
  } as unknown as HomeView);
  try {
    // Item tick, tools strip, per-item own Tools boxes, and Apply hover on changed Everyday.
    const edited: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true };
    app.home = mkHome([edited]);
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(findNode(rendered, el => el.dataset?.item === 'skill:draft')!, el => el.classList.contains('pf-tick'))?.attrs.title,
      'In Everyday: applying it turns draft on. Click to leave it out. draft is off now.');
    assert.equal(findById(rendered, 'pf-tool-codex-cli')?.parent?.attrs.title,
      'Applying Everyday puts your items in Codex, unless an item’s own Tools leave it out. Click to leave Codex out.');
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.equal(findById(rendered, 'pf-tool-skill:notes-claude-cli')?.parent?.attrs.title,
      'Applying Everyday puts notes in Claude Code. Click to leave it out there.');
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.equal(findById(rendered, 'profile-switch')?.attrs.title, 'Applies what Changes lists. One step in History.');

    // Plugin tick box and Codex way-past hover on wholly-held changed profile.
    const heldHome = homeWith([['codex-cli', { off: true }]]);
    heldHome.profiles.last = 'work';
    app.home = heldHome;
    profileState.open = 'work';
    putPageData(market.read, viewWith(['codex-cli']));
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(findById(rendered, 'profile-turn-on')?.attrs.title ?? '', /Apply then turns off the ones this profile leaves out/);
    assert.match(findNode(findNode(rendered, el => el.dataset?.item === triage)!, el => el.classList.contains('pf-tick'))?.attrs.title ?? '',
      /^In Work: applying it turns triage on/);
    resetMarket();

    // Older format-2 choosePluginsBand and empty changed profile band.
    const legacyChanged: Profile = { id: 'old', name: 'Old', items: ['skill:notes', 'skill:draft'], switchesPluginItems: false };
    app.home = mkHome([legacyChanged]);
    profileState.open = 'old';
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(textOf(findById(rendered, 'profile-plugins-note')), /from the next apply/);
    assert.match(findById(rendered, 'profile-choose-plugins')?.attrs.title ?? '', /tools change on Apply\./);
    const emptiedChanged: Profile = { id: 'old', name: 'Old', items: [], switchesPluginItems: true };
    app.home = mkHome([emptiedChanged]);
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(textOf(rendered), /Tick at least one item to apply it, or start from what is on now\./);
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Ordinary preview Changes list appends newly changing rows on Refresh and promotes to live when Apply becomes available', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  let rendered!: FakeNode;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const mkHome = (profiles: Profile[], on: { notes: boolean; pager: boolean; draft: boolean }, last?: string): HomeView => ({
    home: '/home-ordinary-changes', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind({ notes: libItem('notes', on.notes), pager: libItem('pager', on.pager), draft: libItem('draft', on.draft) }),
    mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles, plugins: [], ...(last ? { last } : {}) },
  } as unknown as HomeView);
  const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager'], switchesPluginItems: true };
  const focus: Profile = { id: 'focus', name: 'Focus', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true };
  try {
    // 1. Open Changes on another profile (Focus while Everyday is in use): initially pager turns off and draft turns on.
    app.home = mkHome([everyday, focus], { notes: true, pager: true, draft: false }, 'everyday');
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([previewLinks(rendered), all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item)],
      [['Turns on 1', 'Turns off 1'], ['skill:draft', 'skill:pager']]);
    // 2. Turn notes off in Library and Refresh: ordinary preview must append skill:notes into the open Changes list.
    app.home = mkHome([everyday, focus], { notes: false, pager: true, draft: false }, 'everyday');
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([previewLinks(rendered), all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item).sort()],
      [['Turns on 2', 'Turns off 1'], ['skill:draft', 'skill:notes', 'skill:pager']]);
    // 3. When Focus becomes the changed profile (Apply becomes available), the open pin promotes to live and drops reverted rows.
    app.home = mkHome([everyday, focus], { notes: true, pager: false, draft: false }, 'focus');
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findById(rendered, 'profile-preview')), all(rendered, el => !!el.dataset?.item).map(el => el.dataset.item)],
      ['Turns on 1', ['skill:draft']]);
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Emptying an inferred profile in an all-off home shows No profile and 0 items on Profiles and the status bar', async () => {
  const { profileState, saveProfileDef, setRenderer } = await import('../src/app.ts');
  const { profileStatus } = await import('../src/profilespage.ts');
  let rendered!: FakeNode;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true };
  const emptied: Profile = { ...everyday, items: [] };
  try {
    app.home = {
      home: '/home-empty-all-off', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind({ notes: libItem('notes', false) }), mcp: kind({}), agents: kind({}), pluginItems: [],
      profiles: { profiles: [everyday], plugins: [], inferred: 'everyday' },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(profileStatus() as unknown as FakeNode, 'status-profile')), 'Everyday · changed');
    saveReply = () => ({ id: 'everyday', profiles: { profiles: [emptied], plugins: [] } });
    await saveProfileDef({ id: 'everyday', items: [] });
    assert.deepEqual([
      textOf(findById(profileStatus() as unknown as FakeNode, 'status-profile')),
      textOf(findById(rendered, 'profile-preview')),
    ], ['No profile', '0 items']);
  } finally {
    saveReply = undefined;
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Clean in-use profile uses Apply verb across page hovers and bands, and status bar hover says apply or switch when Apply is offered', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const { profileStatus } = await import('../src/profilespage.ts');
  let rendered!: FakeNode;
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const clean: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true };
  const legacyClean: Profile = { id: 'old', name: 'Old', items: ['skill:notes'], switchesPluginItems: false };
  const edited: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true };
  const mkHome = (profiles: Profile[], last?: string): HomeView => ({
    home: '/home-clean-apply-verb', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind({ notes: libItem('notes', true), draft: libItem('draft', false) }),
    mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles, plugins: [], ...(last ? { last } : {}) },
  } as unknown as HomeView);
  try {
    // Clean in-use Everyday: item ticks, tools strip (with own-Tools exception), own Tools, and status bar hover.
    app.home = mkHome([clean]);
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(findNode(rendered, el => el.dataset?.item === 'skill:notes')!, el => el.classList.contains('pf-tick'))?.attrs.title,
      'In Everyday: applying it turns notes on. Click to leave it out. notes is on now.');
    assert.equal(findNode(findNode(rendered, el => el.dataset?.item === 'skill:draft')!, el => el.classList.contains('pf-tick'))?.attrs.title,
      'Not in Everyday: applying it turns draft off. Click to put it in. draft is off now.');
    assert.equal(findById(rendered, 'pf-tool-codex-cli')?.parent?.attrs.title,
      'Applying Everyday puts your items in Codex, unless an item’s own Tools leave it out. Click to leave Codex out.');
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.equal(findById(rendered, 'pf-tool-skill:notes-claude-cli')?.parent?.attrs.title,
      'Applying Everyday puts notes in Claude Code. Click to leave it out there.');
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.match(findById(profileStatus() as unknown as FakeNode, 'status-profile')?.attrs.title ?? '', /Click to switch profiles\.$/);

    // Clean in-use older format-2 profile uses Apply verb on choosePluginsBand.
    app.home = mkHome([legacyClean]);
    profileState.open = 'old';
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(textOf(findById(rendered, 'profile-plugins-note')), /from the next apply/);
    assert.match(findById(rendered, 'profile-choose-plugins')?.attrs.title ?? '', /tools change on Apply\./);

    // Clean in-use profile with plugin item uses Apply verb on plugin tick hover.
    const cleanPlug = homeWith([['codex-cli', {}]]);
    app.home = cleanPlug;
    profileState.open = 'work';
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(findNode(findNode(rendered, el => el.dataset?.item === triage)!, el => el.classList.contains('pf-tick'))?.attrs.title ?? '',
      /^In Work: applying it turns triage on/);

    // Changed profile offering Apply: status bar hover ends with "Click to apply or switch profiles." and Apply button hover says "Applies what Changes lists. One step in History."
    app.home = mkHome([edited], 'everyday');
    profileState.open = 'everyday';
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(findById(profileStatus() as unknown as FakeNode, 'status-profile')?.attrs.title ?? '', /Click to apply or switch profiles\.$/);
    assert.equal(findById(rendered, 'profile-switch')?.attrs.title, 'Applies what Changes lists. One step in History.');
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Profiles #pf-found: closed at rest, shared Add and gates, focus scope, and default-open pin', async () => {
  const { profileState, setRenderer, showPage } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: `Desc for ${key}`, on, hash: `h-${key}`, versions: [], except: [], applied: { 'claude-cli': `h-${key}`, 'codex-cli': `h-${key}` }, own: {} });
  const copy = (tool: HarnessId, hash: string, summary = 'First line.') => ({ hash, directory: `/h/.${tool}/skills/k`, rootLabel: tool, lines: 5, modified: '2026-12-01T00:00:00.000Z', summary, writable: true });
  const foundFact = (key: string, description = `Found ${key}`) => ({
    key, name: key, description, copies: { 'claude-cli': copy('claude-cli', `h-${key}`) },
    on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { take: 'claude-cli' as HarnessId }, rule: { take: 'claude-cli' as HarnessId } },
  });
  const toggleFold = (open: boolean) => {
    const el = findById(rendered, 'pf-found') as unknown as { ontoggle?: (e: { currentTarget: { open: boolean } }) => void };
    el.ontoggle?.({ currentTarget: { open } });
  };
  const mkHome = ({
    home = '/home-pf-found-2', mode = 'custom' as HomeView['mode'], syncOn = true, access = { allowed: true } as { allowed: boolean; reason?: string },
    mcpGate = { state: 'ready' as const } as { state: 'ready' | 'stopped'; reason?: string },
    skillLib = { notes: libItem('notes', true) } as Record<string, unknown>,
    skillItems = [{ ...foundFact('notes'), on: true }, foundFact('extra'), foundFact('dormant')] as unknown[],
    mcpLib = {} as Record<string, unknown>,
    mcpItems = [foundFact('docs', 'MCP docs server')] as unknown[],
    profileItems = ['skill:notes', 'skill:dormant'] as string[],
    profiles,
  }: {
    home?: string; mode?: HomeView['mode']; syncOn?: boolean; access?: { allowed: boolean; reason?: string };
    mcpGate?: { state: 'ready' | 'stopped'; reason?: string };
    skillLib?: Record<string, unknown>; skillItems?: unknown[]; mcpLib?: Record<string, unknown>; mcpItems?: unknown[];
    profileItems?: string[]; profiles?: Profile[];
  } = {}): HomeView => ({
    home, label: 'Home', mode, syncOn,
    sync: { access, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    snapshots: tools.map(harness => ({
      harness, skills: (skillItems as { key: string; copies?: Record<string, { directory: string; rootLabel: string }> }[])
        .filter(it => it.copies?.[harness]).map(it => ({ folder: it.key, rootLabel: it.copies![harness]!.rootLabel, directory: it.copies![harness]!.directory, realDirectory: it.copies![harness]!.directory })),
    })),
    skills: { tools, items: skillItems, library: skillLib, gate: { state: 'ready' }, notices: [] },
    mcp: { tools, items: mcpItems, library: mcpLib, gate: mcpGate, notices: [] },
    agents: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    pluginItems: [],
    profiles: { profiles: profiles ?? [{ id: 'everyday', name: 'Everyday', items: profileItems, switchesPluginItems: true }, { id: 'other', name: 'Other', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] },
  } as unknown as HomeView);

  try {
    // 1. 50 found items: closed at rest, zero .pf-found-row nodes, its note behind its (?).
    const fifty = Array.from({ length: 50 }, (_, i) => foundFact(`f-${String(i + 1).padStart(2, '0')}`));
    app.home = mkHome({ home: '/home-fifty', skillItems: [{ ...foundFact('notes'), on: true }, ...fifty], mcpItems: [] });
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      findById(rendered, 'pf-found')?.hasAttribute('open'),
      all(rendered, el => el.classList.contains('pf-found-row')).length,
      !!findById(rendered, 'pf-found-info'),
      textOf(findById(rendered, 'pf-found-toggle')),
      findById(rendered, 'pf-found-toggle')?.attrs.title,
    ], [false, 0, true, 'Found, not added 50',
      '50 skills in your tools aren’t in Central Knot yet. Open to add them to Central Knot before ticking in a profile.'],
    '50 found items stay closed at rest with zero row or note nodes');

    // 2. Opening draws writable note, file marks + shared foundAddButton (addLabel with trailing period + endsOnHover forecast); Add works with syncOn: false and never writes profiles.json.
    app.home = mkHome({ syncOn: false });
    app.outcome = undefined;
    savedProfiles = [];
    applyCalls = [];
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    assert.match(textOf(findById(rendered, 'pf-found-info-card')),
      /^Add turns an item on at once in every managed tool that can take it\. (Switching to|Applying) Everyday turns off items it leaves unticked\.$/,
      'a writable fold says what Add does behind its (?)');
    const extraRow = findNode(rendered, el => el.dataset?.found === 'skills:extra');
    assert.ok(extraRow && !extraRow.classList.contains('pf-row') && !extraRow.dataset?.item, 'found row uses .pf-found-row / data-found, not .pf-row / data-item');
    assert.ok(findNode(extraRow, el => el.classList.contains('row-file-btn')), 'readable found row draws a file mark');
    const addExtra = findById(rendered, 'pf-found-add-skills-extra') as FakeNode & { onmouseenter?: (e: unknown) => void };
    assert.ok(addExtra && textOf(addExtra) === 'Add', 'direct Add button rendered via foundAddButton');
    assert.equal(addExtra.attrs.title, 'Not in Central Knot · in Claude Code. Add extra to Central Knot and put it in every tool.');
    // Hover forecast warns that adding extra ends Everyday (which is in use).
    addExtra.onmouseenter?.({ currentTarget: addExtra });
    assert.match(addExtra.attrs.title ?? '', /Everyday/, 'endsOnHover forecasts ending the in-use profile on hover');

    // Click Add on extra (new item arrives unticked, profiles.json untouched, focus moves to #pf-skill:extra).
    let nextView = mkHome({
      syncOn: false,
      skillLib: { notes: libItem('notes', true), extra: libItem('extra', true) },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, foundFact('dormant')],
    });
    applyReply = () => ({ results: [{ item: 'extra', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-extra'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => nextView;
    historyReply = () => ({ events: [{ id: 'ev-extra', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'extra', key: 'extra', page: 'skills', cause: 'click' }], days: 30 });
    addExtra.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(applyCalls.length, 1, 'Add sends applySkills even when syncOn is false');
    assert.equal(savedProfiles.length, 0, 'Add never writes profiles.json');
    const extraTick = findById(rendered, 'pf-skill:extra') as unknown as { checked?: boolean } | undefined;
    assert.equal(extraTick?.checked, false, 'newly added item arrives unticked');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-skill:extra', 'focus lands on the new tick box');
    assert.match(textOf(findNode(rendered, el => el.classList.contains('band-done'))), /extra is in Central Knot now/, 'result band uses carryOut sentence');
    assert.ok(findById(rendered, 'outcome-undo'), 'result band carries Undo');

    // 3. Dormant saved item (skill:dormant already in Everyday.items) revives its saved tick after Add without writing profiles.json.
    const addDormant = findById(rendered, 'pf-found-add-skills-dormant')!;
    nextView = mkHome({
      syncOn: false,
      skillLib: { notes: libItem('notes', true), extra: libItem('extra', true), dormant: libItem('dormant', true) },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, { ...foundFact('dormant'), on: true }],
    });
    applyReply = () => ({ results: [{ item: 'dormant', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-dormant'], writes: 1, reloads: [], notices: [] });
    addDormant.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(savedProfiles.length, 0, 'dormant revival never writes profiles.json');
    assert.equal((findById(rendered, 'pf-skill:dormant') as unknown as { checked?: boolean })?.checked, true, 'dormant saved item revives its saved tick');

    // 4. Race with Add found items automatically: click is refused while refreshed home shows item in library -> honest refusal, no fake added band.
    app.home = mkHome({ home: '/home-race' });
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    const raceAfter = mkHome({ home: '/home-race', skillLib: { notes: libItem('notes', true), extra: libItem('extra', true) }, skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, foundFact('dormant')] });
    applyReply = () => ({ results: [{ item: 'extra', outcome: 'held', unchanged: true, message: 'extra was already added automatically.' }], made: [], writes: 0, reloads: [], notices: [] });
    refreshReply = () => raceAfter;
    findById(rendered, 'pf-found-add-skills-extra')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(textOf(findNode(rendered, el => el.classList.contains('band-done'))), 'Didn’t go through in every tool: extra was already added automatically.');
    assert.equal(findById(rendered, 'outcome-undo'), undefined, 'refused click shows no fake Undo');

    // 5. Focus scoping: user moving focus during busy OR switching profile/page during busy prevents stealing focus.
    app.home = mkHome({ home: '/home-scope-move' });
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    let releaseApply!: () => void;
    applyReply = () => new Promise(resolve => { releaseApply = () => resolve({ results: [{ item: 'extra', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-s1'], writes: 1, reloads: [], notices: [] }); }) as unknown as Record<string, unknown>;
    refreshReply = () => mkHome({ home: '/home-scope-move', skillLib: { notes: libItem('notes', true), extra: libItem('extra', true) }, skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, foundFact('dormant')] });
    const addScope = findById(rendered, 'pf-found-add-skills-extra')!;
    addScope.focus();
    addScope.click();
    const findBox = findById(rendered, 'profile-find')!;
    findBox.focus();
    releaseApply();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal((document.activeElement as FakeNode | null)?.id, 'profile-find', 'moving focus during busy is preserved');

    // Switching open profile during busy drops scoped focus target.
    app.home = mkHome({ home: '/home-scope-prof' });
    profileState.open = 'everyday';
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    applyReply = () => new Promise(resolve => { releaseApply = () => resolve({ results: [{ item: 'extra', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-s2'], writes: 1, reloads: [], notices: [] }); }) as unknown as Record<string, unknown>;
    refreshReply = () => mkHome({ home: '/home-scope-prof', skillLib: { notes: libItem('notes', true), extra: libItem('extra', true) }, skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, foundFact('dormant')] });
    (document as { activeElement: unknown }).activeElement = null;
    findById(rendered, 'pf-found-add-skills-extra')!.click();
    profileState.open = 'other';
    releaseApply();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.notEqual((document.activeElement as FakeNode | null)?.id, 'pf-skill:extra', 'switching profiles prevents old click from focusing new profile’s tick');

    // Leaving Profiles during busy drops scoped focus target.
    app.home = mkHome({ home: '/home-scope-page' });
    profileState.open = 'everyday';
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    applyReply = () => new Promise(resolve => { releaseApply = () => resolve({ results: [{ item: 'extra', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-s3'], writes: 1, reloads: [], notices: [] }); }) as unknown as Record<string, unknown>;
    refreshReply = () => mkHome({ home: '/home-scope-page', skillLib: { notes: libItem('notes', true), extra: libItem('extra', true) }, skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('extra'), on: true }, foundFact('dormant')] });
    (document as { activeElement: unknown }).activeElement = null;
    findById(rendered, 'pf-found-add-skills-extra')!.click();
    showPage('overview');
    releaseApply();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.notEqual((document.activeElement as FakeNode | null)?.id, 'pf-skill:extra', 'leaving Profiles prevents old click from focusing');

    // Default-opened profile stays open on Add even when another profile holds a dormant tick and becomes the sole match.
    app.home = mkHome({
      home: '/home-default-open-stay',
      profiles: [
        { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true },
        { id: 'other', name: 'Other', items: ['skill:notes', 'mcp:docs'], switchesPluginItems: true },
      ],
    });
    app.page = 'profiles';
    profileState.open = undefined;
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(rendered, el => el.tag === 'h2')), 'Everyday', 'Everyday opens by default');
    toggleFold(true);
    const afterDefaultAdd = mkHome({
      home: '/home-default-open-stay',
      mcpLib: { docs: libItem('docs', true) },
      mcpItems: [{ ...foundFact('docs'), on: true }],
      profiles: [
        { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true },
        { id: 'other', name: 'Other', items: ['skill:notes', 'mcp:docs'], switchesPluginItems: true },
      ],
    });
    applyReply = () => ({ results: [{ item: 'docs', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-def'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterDefaultAdd;
    historyReply = () => ({ events: [{ id: 'ev-def', at: '2026-12-03T00:00:00.000Z', kind: 'on', of: 'mcp', item: 'docs', key: 'mcp:docs', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-mcp-docs')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([
      textOf(findNode(rendered, el => el.tag === 'h2')),
      (findById(rendered, 'pf-mcp:docs') as unknown as { checked?: boolean } | undefined)?.checked,
      (document.activeElement as FakeNode | null)?.id,
    ], ['Everyday', false, 'pf-mcp:docs'], 'Add keeps default-opened Everyday open and focuses unticked docs row');
    restoreReply = () => ({ results: [{ item: 'docs', harness: 'codex-cli', outcome: 'removed', message: 'removed' }], harnessWrites: 1, reloads: [], notices: [] });
    refreshReply = () => mkHome({
      home: '/home-default-open-stay',
      profiles: [
        { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true },
        { id: 'other', name: 'Other', items: ['skill:notes', 'mcp:docs'], switchesPluginItems: true },
      ],
    });
    findById(rendered, 'outcome-undo')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([
      textOf(findNode(rendered, el => el.tag === 'h2')),
      (document.activeElement as FakeNode | null)?.id,
    ], ['Everyday', 'pf-found-add-mcp-docs'], 'Undo keeps Everyday open and focuses restored Add');

    // 6. Gates: read-only home, stopped kind alone, busy, writable Practice copy & writable chosen folder.
    app.page = 'profiles';
    profileState.open = 'everyday';
    // Read-only home: Add disabled with reason, file mark still enabled, summary ends after count without promising Add.
    app.home = mkHome({ home: '/home-ro', access: { allowed: false, reason: 'Preview only.' } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'pf-found-toggle')?.attrs.title,
      '2 skills and 1 MCP server in your tools aren’t in Central Knot yet.',
      'read-only summary ends after the count without saying Add');
    toggleFold(true);
    const roAdd = findById(rendered, 'pf-found-add-skills-extra')!;
    const roFile = findNode(findNode(rendered, el => el.dataset?.found === 'skills:extra'), el => el.classList.contains('row-file-btn'))!;
    assert.deepEqual([roAdd.disabled, roAdd.attrs.title, roFile.disabled, findById(rendered, 'pf-found-info'), findById(rendered, 'pf-found-toggle')?.attrs.title],
      [true, 'Preview only.', false, undefined, '2 skills and 1 MCP server in your tools aren’t in Central Knot yet.'],
      'read-only home disables Add, omits writable note, keeps file mark enabled, and ends open hover after the count');

    // Stopped MCP kind alone: closed fold uses partial-addable hover; MCP Add disabled with kind stop reason while skill Add stays enabled.
    app.home = mkHome({ home: '/home-kind-stop', mcpGate: { state: 'stopped', reason: 'MCP record is damaged.' } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'pf-found-toggle')?.attrs.title,
      '2 skills and 1 MCP server in your tools aren’t in Central Knot yet. Open to add those that can be added, then tick them here.',
      'stopped kind uses partial-addable summary hover instead of promising all items');
    toggleFold(true);
    assert.deepEqual([
      findById(rendered, 'pf-found-add-mcp-docs')?.disabled,
      findById(rendered, 'pf-found-add-mcp-docs')?.attrs.title,
      findById(rendered, 'pf-found-add-skills-extra')?.disabled,
    ], [true, 'MCP record is damaged.', false], 'stopped kind disables only that kind’s Add');

    // Busy: Add disabled with acting() reason.
    app.busy = 'Applying…';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'pf-found-add-skills-extra')?.disabled, findById(rendered, 'pf-found-add-skills-extra')?.attrs.title], [true, 'Applying…']);
    app.busy = undefined;

    // Writable Practice copy & writable custom folder enable Add.
    for (const mode of ['fixture', 'custom'] as const) {
      app.home = mkHome({ home: `/home-writable-${mode}`, mode, access: { allowed: true } });
      rendered = profilesPage() as unknown as FakeNode;
      toggleFold(true);
      assert.equal(findById(rendered, 'pf-found-add-skills-extra')?.disabled, false, `${mode} home allows Add`);
    }
  } finally {
    applyReply = undefined;
    refreshReply = undefined;
    historyReply = undefined;
    restoreReply = undefined;
    app.busy = undefined;
    app.outcome = undefined;
    app.page = 'profiles';
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

test('Profiles #pf-found: inline Choose…, Escape stack, and !canAdd unseen reasons', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: `h-${key}`, versions: [], except: [], applied: { 'claude-cli': `h-${key}`, 'codex-cli': `h-${key}` }, own: {} });
  const copy = (tool: HarnessId, hash: string, summary: string, modified = '2026-12-01T00:00:00.000Z') =>
    ({ hash, directory: `/h/.${tool}/skills/k`, rootLabel: tool, lines: 5, modified, summary, writable: true });
  const differing = {
    key: 'lint', name: 'lint', description: 'Check code.',
    copies: {
      'claude-cli': copy('claude-cli', 'h-claude', 'Claude rules.', '2026-12-02T00:00:00.000Z'),
      'codex-cli': copy('codex-cli', 'h-codex', 'Codex rules.', '2026-12-01T00:00:00.000Z'),
    },
    on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { wait: 'differs' as const, latest: 'h-claude' }, rule: { wait: 'differs' as const, latest: 'h-claude' } },
    choiceWrites: { 'h-claude': ['codex-cli' as HarnessId], 'h-codex': ['claude-cli' as HarnessId] },
  };
  const singleCopy = {
    key: 'drift', name: 'drift', description: 'Drifts on disk.',
    copies: { 'claude-cli': copy('claude-cli', 'h-d1', 'Single copy.') },
    on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { take: 'claude-cli' as HarnessId }, rule: { take: 'claude-cli' as HarnessId } },
  };
  const multiRefusal = {
    key: 'broken', name: 'broken', description: 'Broken item.', copies: {}, namedIn: ['claude-cli' as HarnessId], on: false, except: [],
    cannot: { 'codex-cli': 'Codex cannot hold this server.' },
    unseen: {
      'claude-cli': 'Claude Code’s entry for it is not written in a form Central Knot edits, so it is left alone.',
      'pi-cli': 'Pi’s settings file could not be read. Nothing changes there until it reads again.',
    },
    edited: [], takeInAnswers: { click: { leave: 'no-copy' as const }, rule: { leave: 'no-copy' as const } },
  };
  const sharedHold = {
    key: 'held-skill', name: 'held-skill', description: 'Held by shared folder.',
    copies: { 'codex-cli': copy('codex-cli', 'h-held', 'Held body.') },
    loads: { 'pi-cli': { name: 'held-skill', path: '/h/.codex/skills/held-skill', switchedOff: false, in: 'codex-cli' as HarnessId } },
    on: false, except: [], cannot: {},
    unseen: {
      'codex-cli': 'Codex waits for the shared skills folder to be back: nothing is written there until then.',
      'pi-cli': 'Pi’s skills folder could not be checked just now. Nothing changes there until it can.',
    },
    edited: [], takeInAnswers: { click: { leave: 'no-copy' as const }, rule: { leave: 'no-copy' as const } },
  };
  const legacyPart = {
    key: 'legacy', name: 'legacy', description: 'Old part.', copies: {}, on: false, except: [], cannot: {},
    unseen: {
      'claude-cli': 'A plugin’s part of this name is waiting to be moved to the library, so nothing changes here until it is.',
      'codex-cli': 'A plugin’s part of this name is waiting to be moved to the library, so nothing changes here until it is.',
    },
    edited: [], takeInAnswers: { click: { leave: 'no-copy' as const }, rule: { leave: 'no-copy' as const } },
  };
  const loadedHolderOnly = {
    key: 'link-held', name: 'link-held', description: 'Loaded from another tool.', copies: {},
    loads: { 'pi-cli': { name: 'link-held', path: '/h/.codex/skills/link-held', switchedOff: false, in: 'codex-cli' as HarnessId } },
    on: false, except: [], cannot: {},
    unseen: {
      'codex-cli': 'Codex’s copy is a link outside its folder.',
      'pi-cli': 'Pi’s skills folder could not be checked just now. Nothing changes there until it can.',
    },
    edited: [], takeInAnswers: { click: { leave: 'no-copy' as const }, rule: { leave: 'no-copy' as const } },
  };
  const fallbackBad = {
    key: 'empty-why', name: 'empty-why', description: '', copies: {}, on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { leave: 'no-copy' as const }, rule: { leave: 'no-copy' as const } },
  };
  const toggleFold = (open: boolean) => {
    const el = findById(rendered, 'pf-found') as unknown as { ontoggle?: (e: { currentTarget: { open: boolean } }) => void };
    el.ontoggle?.({ currentTarget: { open } });
  };
  const mkHome = ({ home = '/home-pf-found-3', skillItems = [{ key: 'notes', name: 'notes', description: '', copies: { 'claude-cli': copy('claude-cli', 'h-notes', 'Notes.') }, on: true, except: [], cannot: {}, edited: [] }, differing, singleCopy, sharedHold, legacyPart, loadedHolderOnly, fallbackBad] as unknown[], skillLib = { notes: libItem('notes', true) } as Record<string, unknown>, skillGate = { state: 'ready' as const } as { state: 'ready' | 'stopped'; reason?: string } } = {}): HomeView => ({
    home, label: 'Home', mode: 'custom', syncOn: true,
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: [...tools, 'pi-cli'] },
    snapshots: tools.map(harness => ({
      harness, skills: (skillItems as { key: string; copies?: Record<string, { directory: string; rootLabel: string }> }[])
        .filter(it => it.copies?.[harness]).map(it => ({ folder: it.key, rootLabel: it.copies![harness]!.rootLabel, directory: it.copies![harness]!.directory, realDirectory: it.copies![harness]!.directory })),
    })),
    skills: { tools: [...tools, 'pi-cli'], items: skillItems, library: skillLib, gate: skillGate, unread: ['pi-cli'], unreadReasons: { 'pi-cli': 'Pi’s skills folder could not be checked just now. Nothing changes there until it can.' }, notices: [] },
    mcp: { tools: [...tools, 'pi-cli'], items: [multiRefusal], library: {}, gate: { state: 'ready' }, unread: ['pi-cli'], unreadReasons: { 'pi-cli': 'Pi’s settings file could not be read. Nothing changes there until it reads again.' }, notices: [] },
    agents: { tools, items: [], library: {}, gate: { state: 'ready' }, unread: [], notices: [] },
    pluginItems: [],
    profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] },
  } as unknown as HomeView);

  try {
    app.home = mkHome();
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);

    // 1. Differing-copy row: Choose…, no repeated 'copies differ' tag, honest aria-expanded, inline libraryCopyQuestion ('profiles') without Read both copies.
    const lintRow = findNode(rendered, el => el.dataset?.found === 'skills:lint')!;
    const chooseBtn = findById(rendered, 'pf-found-choose-skills-lint')!;
    assert.equal(findNode(lintRow, el => el.classList.contains('row-tag-differs')), undefined, 'no repeated copies differ tag');
    assert.equal(textOf(lintRow).includes('copies differ'), false, 'row text does not repeat copies differ');
    assert.deepEqual([textOf(chooseBtn), chooseBtn.attrs['aria-label'], chooseBtn.attrs['aria-expanded'], chooseBtn.attrs['aria-controls']],
      ['Choose…', 'Choose copy of lint', 'false', undefined]);

    // Open chooser: aria-expanded becomes true, .pf-found-compare drawn with Open marks and no Read both copies link.
    chooseBtn.click();
    const openChoose = findById(rendered, 'pf-found-choose-skills-lint')!;
    const compareRegion = findById(rendered, 'pf-found-compare-skills-lint')!;
    assert.deepEqual([openChoose.attrs['aria-expanded'], openChoose.attrs['aria-controls'], compareRegion.attrs.role, compareRegion.attrs['aria-label']],
      ['true', 'pf-found-compare-skills-lint', 'region', 'Choose copy for lint']);
    assert.equal(findNode(compareRegion, el => textOf(el).includes('Read both copies')), undefined, 'profiles surface omits Read both copies Library link');
    const copyMarks = all(compareRegion, el => el.classList.contains('row-file-btn'));
    assert.equal(copyMarks.length, 2, 'each differing copy has its Open file mark');

    // Open copy file mark inside chooser -> single placePanel attaches panel inside .compare-block; opening table row file mark closes chooser file panel!
    copyMarks[0]!.click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(all(findById(rendered, 'pf-found-compare-skills-lint'), el => el.classList.contains('file-open-box')).length, 1, 'copy file opens inside .compare-block');
    assert.equal(all(rendered, el => el.classList.contains('file-open-box')).length, 1, 'only one file panel open across the whole page');
    // Opening a table row's file mark replaces the copy chooser's open file panel (proving one placePanel call).
    const notesRow = findNode(rendered, el => el.dataset?.item === 'skill:notes')!;
    findNode(notesRow, el => el.classList.contains('row-file-btn'))!.click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual([
      all(findById(rendered, 'pf-found-compare-skills-lint'), el => el.classList.contains('file-open-box')).length,
      all(findNode(rendered, el => el.dataset?.item === 'skill:notes'), el => el.classList.contains('file-open-box')).length,
    ], [0, 1], 'single placePanel moves the open file from chooser to table row');
    // Reopen copy file mark inside chooser, then verify double Escape.
    all(findById(rendered, 'pf-found-compare-skills-lint'), el => el.classList.contains('row-file-btn'))[0]!.click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(all(findById(rendered, 'pf-found-compare-skills-lint'), el => el.classList.contains('file-open-box')).length, 1);

    // Double Escape: first Escape closes open copy file panel (chooser stays open); second Escape closes chooser and refocuses Choose….
    const esc = () => { const ev = { key: 'Escape', defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; } }; dispatch('keydown', ev); };
    esc();
    assert.deepEqual([all(rendered, el => el.classList.contains('file-open-box')).length, !!findById(rendered, 'pf-found-compare-skills-lint')],
      [0, true], 'first Escape closes open copy file panel before chooser');
    esc();
    assert.deepEqual([!!findById(rendered, 'pf-found-compare-skills-lint'), findById(rendered, 'pf-found-choose-skills-lint')?.attrs['aria-expanded'], (document.activeElement as FakeNode | null)?.id],
      [false, 'false', 'pf-found-choose-skills-lint'], 'second Escape closes chooser and refocuses Choose…');

    // Escape precedence: copy question closes before focused Find clears and before armed Delete cancels.
    const findInputEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void; onkeydown?: (e: unknown) => void };
    findInputEl.value = 'lint';
    findInputEl.oninput?.({ target: findInputEl });
    findById(rendered, 'pf-found-choose-skills-lint')!.click();
    const escInFind = { key: 'Escape', defaultPrevented: false, preventDefault() { escInFind.defaultPrevented = true; } };
    (findById(rendered, 'profile-find') as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.(escInFind);
    if (!escInFind.defaultPrevented) dispatch('keydown', escInFind);
    assert.deepEqual([
      !!findById(rendered, 'pf-found-compare-skills-lint'),
      (findById(rendered, 'profile-find') as unknown as { value: string }).value,
    ], [false, 'lint'], 'Escape in focused Find closes copy question before clearing Find');
    findById(rendered, 'profile-find-clear')!.click();
    toggleFold(true);
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-delete')!.click();
    findById(rendered, 'pf-found-choose-skills-lint')!.click();
    assert.deepEqual([!!findById(rendered, 'profile-delete-confirm'), !!findById(rendered, 'pf-found-compare-skills-lint')], [true, true]);
    esc();
    assert.deepEqual([!!findById(rendered, 'profile-delete-confirm'), !!findById(rendered, 'pf-found-compare-skills-lint')],
      [true, false], 'Escape closes copy question before cancelling armed Delete');
    esc();
    assert.equal(findById(rendered, 'profile-delete-confirm'), undefined, 'second Escape cancels armed Delete');

    // Reopen chooser, verify kind becoming stopped drops .pf-found-compare and keeps aria-expanded honest ('false').
    findById(rendered, 'pf-found-choose-skills-lint')!.click();
    assert.equal(findById(rendered, 'pf-found-choose-skills-lint')?.attrs['aria-expanded'], 'true');
    app.home = mkHome({ skillGate: { state: 'stopped', reason: 'Skills record is damaged.' } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([findById(rendered, 'pf-found-compare-skills-lint'), findById(rendered, 'pf-found-choose-skills-lint')?.attrs['aria-expanded']],
      [undefined, 'false'], 'aria-expanded is true only while .pf-found-compare is drawn');

    // Restore ready home, reopen chooser, click Use this copy -> sends use + useHash via applyClick, focuses #pf-skill:lint, closes chooser.
    app.home = mkHome();
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'pf-found-choose-skills-lint')!.click();
    applyCalls = [];
    const useClaude = findById(rendered, 'walk-use-skills-lint-claude-cli')!;
    const afterChoose = mkHome({
      skillLib: { notes: libItem('notes', true), lint: libItem('lint', true) },
      skillItems: [{ key: 'notes', name: 'notes', description: '', copies: { 'claude-cli': copy('claude-cli', 'h-notes', 'Notes.') }, on: true, except: [], cannot: {}, edited: [] }, { ...differing, on: true }, singleCopy, sharedHold, legacyPart, loadedHolderOnly, fallbackBad],
    });
    applyReply = () => ({ results: [{ item: 'lint', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-lint'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterChoose;
    historyReply = () => ({ events: [{ id: 'ev-lint', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'lint', key: 'lint', page: 'skills', cause: 'click' }], days: 30 });
    useClaude.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(applyCalls[0]?.changes, [{ key: 'lint', on: true, except: [], seenOn: false, use: 'claude-cli', useHash: 'h-claude' }], 'Use this copy carries use and useHash');
    assert.equal(findById(rendered, 'pf-found-compare-skills-lint'), undefined, 'chooser closes after Use this copy takes item in');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-skill:lint', 'focus moves to new tick after Use this copy');

    // 2. Live-detected differing copies on Add: row updates to Choose… and receives focus.
    const driftNowDiffers = {
      ...singleCopy,
      copies: { 'claude-cli': copy('claude-cli', 'h-d1', 'A.'), 'codex-cli': copy('codex-cli', 'h-d2', 'B.') },
      takeInAnswers: { click: { wait: 'differs' as const }, rule: { wait: 'differs' as const } },
    };
    const homeLiveDiff = mkHome({
      skillLib: { notes: libItem('notes', true), lint: libItem('lint', true) },
      skillItems: [{ key: 'notes', name: 'notes', description: '', copies: { 'claude-cli': copy('claude-cli', 'h-notes', 'Notes.') }, on: true, except: [], cannot: {}, edited: [] }, { ...differing, on: true }, driftNowDiffers, sharedHold, legacyPart, loadedHolderOnly, fallbackBad],
    });
    applyReply = () => ({ results: [{ item: 'drift', outcome: 'held', differs: true, message: 'drift has different copies.' }], made: [], writes: 0, reloads: [], notices: [] });
    refreshReply = () => homeLiveDiff;
    findById(rendered, 'pf-found-add-skills-drift')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(findById(rendered, 'pf-found-choose-skills-drift'), 'live-detected differing copies switches row to Choose…');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-found-choose-skills-drift', 'focus moves to updated Choose… button');

    // 3. !canAdd rows: no Add button, Can’t be added (?) reading only copy-holding tools' unseen lines (excluding destination-only cannot lines and whole-folder unread lines of tools with no copy, including readers that only load another tool's copy).
    for (const [id, expected, excluded] of [
      ['mcp-broken', ['Claude Code’s entry for it is not written in a form Central Knot edits, so it is left alone.'], ['Codex cannot hold this server.', 'Pi’s settings file could not be read']],
      ['skills-held-skill', ['Codex waits for the shared skills folder to be back: nothing is written there until then.'], ['Pi’s skills folder could not be checked just now']],
      ['skills-link-held', ['Codex’s copy is a link outside its folder.'], ['Pi’s skills folder could not be checked just now']],
      ['skills-legacy', ['A plugin’s part of this name is waiting to be moved to the library, so nothing changes here until it is.'], []],
      ['skills-empty-why', ['Its copy in your tools couldn’t be read, so it can’t be added yet.'], []],
    ] as const) {
      assert.equal(findById(rendered, `pf-found-add-${id}`), undefined, `${id}: no Add button on !canAdd row`);
      const whyBtn: FakeNode | undefined = findById(rendered, `pf-found-why-${id}`);
      assert.ok(whyBtn && textOf(whyBtn).includes('Can’t be added') && whyBtn.classList.contains('pf-found-cant'), `${id}: renders Can’t be added (?)`);
      const cardText = textOf(findById(rendered, `pf-found-why-${id}-card`));
      assert.doesNotMatch(cardText, /its line in the opened row says why/i, `${id}: never uses Library opened-row wording`);
      for (const line of expected) assert.ok(cardText.includes(line), `${id}: card includes "${line}" (got "${cardText}")`);
      for (const line of excluded) assert.equal(cardText.includes(line), false, `${id}: card omits non-holder/destination line "${line}"`);
    }
  } finally {
    applyReply = undefined;
    refreshReply = undefined;
    historyReply = undefined;
    app.outcome = undefined;
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

test('Profiles #pf-found: visible in Changes, Find auto-open, hint cleanup, and Undo reopen', async t => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | null = null;
  setRenderer(() => {
    rendered = profilesPage() as unknown as FakeNode;
    statusNode = profileStatus() as unknown as FakeNode;
  });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean, name = key) => ({ key, name, description: '', on, hash: `h-${key}`, versions: [], except: [], applied: { 'claude-cli': `h-${key}` }, own: {} });
  const copy = (tool: HarnessId, hash: string) => ({ hash, directory: `/h/.${tool}/skills/k`, rootLabel: tool, lines: 3, modified: '2026-12-01T00:00:00.000Z', summary: 'Body.', writable: true });
  const foundFact = (key: string, description = `Desc ${key}`) => ({
    key, name: key, description, copies: { 'claude-cli': copy('claude-cli', `h-${key}`) },
    on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { take: 'claude-cli' as HarnessId }, rule: { take: 'claude-cli' as HarnessId } },
  });
  const setFind = (text: string) => {
    const input = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    input.value = text;
    input.oninput?.({ target: input });
  };
  const toggleFold = (open: boolean) => {
    const el = findById(rendered, 'pf-found') as unknown as { ontoggle?: (e: { currentTarget: { open: boolean } }) => void };
    el.ontoggle?.({ currentTarget: { open } });
  };
  const mkHome = ({
    home = '/home-pf-found-4',
    skillLib = { notes: libItem('notes', true), draft: libItem('draft', false) } as Record<string, unknown>,
    skillItems = [{ ...foundFact('notes'), on: true }, foundFact('alpha-found', 'Unique keyword'), foundFact('beta-found', 'Unique keyword')] as unknown[],
    last = 'everyday',
  } = {}): HomeView => ({
    home, label: 'Home', mode: 'custom', syncOn: true,
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: { tools, items: skillItems, library: skillLib, gate: { state: 'ready' }, notices: [] },
    mcp: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    agents: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    pluginItems: [],
    profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true }], plugins: [], last },
  } as unknown as HomeView);

  try {
    await t.test('unfiltered pinned Changes omits #pf-found while Find still auto-opens #pf-found inside Changes', () => {
      app.home = mkHome();
      app.page = 'overview';
      profileState.open = 'everyday';
      profileState.changes = undefined;
      statusNode = profileStatus() as unknown as FakeNode;
      findById(statusNode, 'status-profile')!.click();
      findById(statusNode, 'status-profile-see-changes')!.click();
      assert.ok(findNode(rendered, el => el.classList.contains('pf-changes')), 'See changes… pins Changes view');
      assert.equal(findById(rendered, 'pf-found'), undefined, 'unfiltered pinned Changes omits #pf-found so changes lead immediately');
      try {
        setFind('alpha-found');
        assert.deepEqual([
          !!findById(rendered, 'pf-found'),
          findById(rendered, 'pf-found')?.hasAttribute('open'),
          all(rendered, el => el.classList.contains('pf-found-row')).length,
          textOf(findNode(rendered, el => el.classList.contains('result-count'))),
          findNode(rendered, el => el.classList.contains('pf-none')) ? textOf(findNode(rendered, el => el.classList.contains('pf-none'))) : undefined,
        ], [true, true, 1, '0 of 1 in Changes', undefined], 'Find matching a found item auto-opens #pf-found inside pinned Changes, says "0 of 1 in Changes", and omits "Nothing matches" while found items show');
        setFind('draft');
        assert.equal(textOf(findNode(rendered, el => el.classList.contains('result-count'))), '1 of 1 in Changes', 'Find matching a row in Changes says "1 of 1 in Changes"');
        setFind('zzz-nothing');
        assert.deepEqual([
          textOf(findNode(rendered, el => el.classList.contains('result-count'))),
          textOf(findNode(rendered, el => el.classList.contains('pf-none'))),
          findById(rendered, 'pf-found'),
        ], ['0 of 1 in Changes', 'Nothing matches “zzz-nothing” in this profile.', undefined], 'Find matching nothing in Changes shows "Nothing matches" alongside the in Changes count');
      } finally {
        findById(rendered, 'profile-find-clear')?.click();
        findById(rendered, 'profile-all-items')?.click();
      }
    });

    await t.test('adding a dormant already-ticked found item via Find in Changes switches to All and focuses its tick', async () => {
      app.home = {
        ...mkHome({
          home: '/home-changes-dormant',
          skillLib: { notes: libItem('notes', true), other: libItem('other', true) },
          skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('other'), on: true }, foundFact('dormant-found', 'Dormant skill')],
        }),
        profiles: {
          profiles: [{ id: 'incident', name: 'Incident', items: ['skill:notes', 'skill:dormant-found'], switchesPluginItems: true }],
          plugins: [],
        },
      } as unknown as HomeView;
      app.page = 'profiles';
      profileState.open = 'incident';
      profileState.changes = undefined;
      rendered = profilesPage() as unknown as FakeNode;
      findById(rendered, 'profile-changes')!.click();
      assert.ok(findNode(rendered, el => el.classList.contains('pf-changes')), 'Incident starts in pinned Changes');
      assert.equal(findById(rendered, 'pf-found'), undefined, 'unfiltered Changes hides #pf-found');
      setFind('dormant-found');
      assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), true, 'Find matching dormant-found auto-opens #pf-found in Changes');
      const afterDormant = {
        ...mkHome({
          home: '/home-changes-dormant',
          skillLib: { notes: libItem('notes', true), other: libItem('other', true), 'dormant-found': libItem('dormant-found', true) },
          skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('other'), on: true }, { ...foundFact('dormant-found', 'Dormant skill'), on: true }],
        }),
        profiles: {
          profiles: [{ id: 'incident', name: 'Incident', items: ['skill:notes', 'skill:dormant-found'], switchesPluginItems: true }],
          plugins: [],
        },
      } as unknown as HomeView;
      applyReply = () => ({ results: [{ item: 'dormant-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-cd'], writes: 1, reloads: [], notices: [] });
      refreshReply = () => afterDormant;
      historyReply = () => ({ events: [{ id: 'ev-cd', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'dormant-found', key: 'dormant-found', page: 'skills', cause: 'click' }], days: 30 });
      findById(rendered, 'pf-found-add-skills-dormant-found')!.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.deepEqual([
        profileState.changes,
        findNode(rendered, el => el.classList.contains('pf-changes')),
        (findById(rendered, 'pf-skill:dormant-found') as unknown as { checked?: boolean })?.checked,
        (document.activeElement as FakeNode | null)?.id,
      ], [undefined, undefined, true, 'pf-skill:dormant-found'], 'adding an already-ticked dormant item from Changes shows its ticked row under All with focus on its tick');
      findById(rendered, 'profile-find-clear')!.click();
    });

    await t.test('adding an item the profile leaves out via Find in Changes, where rows have no box, lands in All with focus on its new unticked box', async () => {
      const home = (skillLib: Record<string, unknown>, newOn: boolean) => ({
        ...mkHome({ home: '/home-changes-add-off', skillLib, skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('other'), on: true }, { ...foundFact('new-found', 'New skill'), on: newOn }] }),
        profiles: { profiles: [{ id: 'incident', name: 'Incident', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] },
      } as unknown as HomeView);
      app.home = home({ notes: libItem('notes', true), other: libItem('other', true) }, false);
      app.page = 'profiles';
      profileState.open = 'incident';
      profileState.changes = undefined;
      rendered = profilesPage() as unknown as FakeNode;
      findById(rendered, 'profile-changes')!.click();
      setFind('new-found');
      applyReply = () => ({ results: [{ item: 'new-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-off'], writes: 1, reloads: [], notices: [] });
      refreshReply = () => home({ notes: libItem('notes', true), other: libItem('other', true), 'new-found': libItem('new-found', true) }, true);
      historyReply = () => ({ events: [{ id: 'ev-off', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'new-found', key: 'new-found', page: 'skills', cause: 'click' }], days: 30 });
      findById(rendered, 'pf-found-add-skills-new-found')!.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.deepEqual([profileState.changes, !!findNode(rendered, el => el.classList.contains('pf-changes')),
        (findById(rendered, 'pf-skill:new-found') as unknown as { checked?: boolean })?.checked, (document.activeElement as FakeNode | null)?.id],
      [undefined, false, false, 'pf-skill:new-found'], 'All, its box unticked and focused');
      findById(rendered, 'profile-find-clear')!.click();
    });

    await t.test('Find auto-open, hidden-tick hint cleanup after Clear, dormant-tick omission, and Undo reopen', async () => {
      app.home = mkHome();
      app.page = 'profiles';
      profileState.open = 'everyday';
      profileState.changes = undefined;
      rendered = profilesPage() as unknown as FakeNode;
      assert.deepEqual([!!findById(rendered, 'pf-found'), findById(rendered, 'pf-found')?.hasAttribute('open')], [true, false]);
    setFind('Unique keyword');
    assert.deepEqual([
      findById(rendered, 'pf-found')?.hasAttribute('open'),
      textOf(findById(rendered, 'pf-found-toggle')),
      all(rendered, el => el.classList.contains('pf-found-row')).length,
    ], [true, 'Found, not added 2', 2], 'auto-opens when Find matches 0 profile rows and >=1 found items');
    assert.doesNotMatch(findById(rendered, 'pf-found-toggle')?.attrs.title ?? '', /Open to add/, 'auto-open summary drops Open to add promise');
    // Collapsible even while auto-open condition holds; changing Find resets manual collapse.
    toggleFold(false);
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), false, 'auto-opened fold stays collapsible');
    setFind('alpha-found');
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), true, 'new Find query re-evaluates auto-open');

    // Find matching 0 found items hides #pf-found (no browse-all); Clear restores closed #pf-found.
    setFind('zzz-nothing');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'zero matching found items hides #pf-found');
    findById(rendered, 'profile-find-clear')!.click();
    assert.deepEqual([!!findById(rendered, 'pf-found'), findById(rendered, 'pf-found')?.hasAttribute('open')], [true, false], 'Clear restores closed #pf-found');

    // 2. Find hiding the added item's tick: beside says Clear Find to tick it in this profile, and focus goes to #pf-found-toggle when another matching found item remains, else #profile-find-clear.
    setFind('Unique keyword');
    // After Add, alpha-found is in library with a name/description that no longer matches 'Unique keyword' (so Find hides its tick).
    const afterAlpha = mkHome({
      skillLib: { notes: libItem('notes', true), draft: libItem('draft', false), 'alpha-found': libItem('alpha-found', true, 'renamed-item') },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('alpha-found', 'Other'), name: 'renamed-item', on: true }, foundFact('beta-found', 'Unique keyword')],
    });
    applyReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-a'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterAlpha;
    historyReply = () => ({ events: [{ id: 'ev-a', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'alpha-found', key: 'alpha-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-alpha-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.match(textOf(findNode(rendered, el => el.classList.contains('band-done'))), /Clear Find to tick it in this profile\./, 'live Find-hidden-tick note drawn in result band');
    assert.doesNotMatch(app.outcome?.text ?? '', /Clear Find to tick it in this profile\./, 'Find-hidden-tick note is drawn from live facts, never stored in state.outcome.text');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-found-toggle', 'focus falls back to #pf-found-toggle while another matching found item remains');

    // Add beta-found too (now 0 matching found items remain while Find hides its tick) -> focus falls back to #profile-find-clear.
    const afterBeta = mkHome({
      skillLib: { notes: libItem('notes', true), draft: libItem('draft', false), 'alpha-found': libItem('alpha-found', true, 'renamed-item'), 'beta-found': libItem('beta-found', true, 'renamed-two') },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('alpha-found', 'Other'), name: 'renamed-item', on: true }, { ...foundFact('beta-found', 'Other'), name: 'renamed-two', on: true }],
    });
    applyReply = () => ({ results: [{ item: 'beta-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-b'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterBeta;
    historyReply = () => ({ events: [{ id: 'ev-b', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'beta-found', key: 'beta-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-beta-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.match(textOf(findNode(rendered, el => el.classList.contains('band-done'))), /Clear Find to tick it in this profile\./);
    assert.equal((document.activeElement as FakeNode | null)?.id, 'profile-find-clear', 'focus falls back to #profile-find-clear when no matching found items remain');

    // 3. Clearing Find drops the "Clear Find to tick it in this profile." hint while keeping Undo; dormant-ticked item never shows the hint.
    findById(rendered, 'profile-find-clear')!.click();
    assert.doesNotMatch(textOf(findNode(rendered, el => el.classList.contains('band-done'))), /Clear Find to tick it in this profile\./, 'clearing Find drops hidden-tick hint');
    assert.ok(findById(rendered, 'outcome-undo'), 'clearing Find preserves Undo button');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'no found items left before Undo');
    const restoredBeta = mkHome({
      skillLib: { notes: libItem('notes', true), draft: libItem('draft', false), 'alpha-found': libItem('alpha-found', true, 'renamed-item') },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('alpha-found', 'Other'), name: 'renamed-item', on: true }, foundFact('beta-found', 'Unique keyword')],
    });
    restoreReply = () => ({ results: [{ item: 'beta-found', harness: 'codex-cli', outcome: 'removed', message: 'removed' }], harnessWrites: 1, reloads: [], notices: [] });
    refreshReply = () => restoredBeta;
    findById(rendered, 'outcome-undo')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), true, 'Undo reopens derived-closed #pf-found');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-found-add-skills-beta-found', 'Undo focuses restored Add button');

    // Dormant-ticked item hidden by Find after Add never tells him to tick it.
    app.home = {
      ...mkHome({ home: '/home-dormant-find', skillItems: [{ ...foundFact('notes'), on: true }, foundFact('dormant-found', 'Dormant match')] }),
      profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:dormant-found'], switchesPluginItems: true }], plugins: [], last: 'everyday' },
    } as unknown as HomeView;
    rendered = profilesPage() as unknown as FakeNode;
    setFind('Dormant match');
    const afterDormantFind = {
      ...mkHome({
        home: '/home-dormant-find',
        skillLib: { notes: libItem('notes', true), 'dormant-found': libItem('dormant-found', true, 'switched-copy') },
        skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('dormant-found', 'Other copy'), name: 'switched-copy', on: true }],
      }),
      profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:dormant-found'], switchesPluginItems: true }], plugins: [], last: 'everyday' },
    } as unknown as HomeView;
    applyReply = () => ({ results: [{ item: 'dormant-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-df'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterDormantFind;
    historyReply = () => ({ events: [{ id: 'ev-df', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'dormant-found', key: 'dormant-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-dormant-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.doesNotMatch(textOf(findNode(rendered, el => el.classList.contains('band-done'))), /Clear Find to tick it in this profile\./, 'dormant already-ticked item omits Clear Find to tick hint');
    assert.doesNotMatch(app.said.text, /Clear Find to tick it in this profile\./, 'dormant already-ticked item never announces Clear Find to tick hint');
    findById(rendered, 'profile-find-clear')!.click();

    // Explicit collapse before Undo: add beta-found, manually close #pf-found (with another item present), then Undo.
    app.home = mkHome({ home: '/home-undo-explicit' });
    rendered = profilesPage() as unknown as FakeNode;
    toggleFold(true);
    const afterOne = mkHome({
      home: '/home-undo-explicit',
      skillLib: { notes: libItem('notes', true), draft: libItem('draft', false), 'alpha-found': libItem('alpha-found', true) },
      skillItems: [{ ...foundFact('notes'), on: true }, { ...foundFact('alpha-found'), on: true }, foundFact('beta-found', 'Unique keyword')],
    });
    applyReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-exp'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterOne;
    historyReply = () => ({ events: [{ id: 'ev-exp', at: '2026-12-03T00:00:00.000Z', kind: 'on', item: 'alpha-found', key: 'alpha-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-alpha-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    toggleFold(false);
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), false);
    restoreReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'removed', message: 'removed' }], harnessWrites: 1, reloads: [], notices: [] });
    refreshReply = () => mkHome({ home: '/home-undo-explicit' });
    findById(rendered, 'outcome-undo')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), true, 'Undo reopens explicitly closed #pf-found');
    assert.equal((document.activeElement as FakeNode | null)?.id, 'pf-found-add-skills-alpha-found', 'Undo returns focus to restored Add button');
    });
  } finally {
    applyReply = undefined;
    refreshReply = undefined;
    historyReply = undefined;
    restoreReply = undefined;
    app.outcome = undefined;
    app.page = 'profiles';
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
  }
});


test('Profiles More actions menu (keyboard, single focus stop, macrotask outside clicks on info/file marks, Escape order, scope reset, Rename/Delete focus, read-only)', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const mkHome = (home = '/home-w17-more', readOnly = false): HomeView => ({
    home, label: 'Home', mode: 'custom',
    sync: { access: readOnly ? { allowed: false, reason: 'Preview only.' } : { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: { tools, items: [{ key: 'notes', name: 'notes', on: true, copies: {}, except: [] }], library: { notes: libItem('notes', true) }, gate: { state: 'ready' }, notices: [] },
    mcp: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    agents: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    pluginItems: [],
    profiles: {
      profiles: [
        { id: 'focus', name: 'Focused coding', items: ['skill:notes'], switchesPluginItems: true },
        { id: 'other', name: 'Other', items: [], switchesPluginItems: true },
      ],
      plugins: [],
    },
  } as unknown as HomeView);
  const activeId = () => (document.activeElement as FakeNode | null)?.id;
  try {
    app.home = mkHome();
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    profileState.renaming = undefined;
    profileState.confirmDelete = undefined;
    rendered = profilesPage() as unknown as FakeNode;

    // Resting header shows #profile-more, hides bare Rename/Delete.
    const more = findById(rendered, 'profile-more')!;
    assert.deepEqual([more.attrs['aria-haspopup'], more.attrs['aria-expanded'], more.attrs['aria-controls'], findById(rendered, 'profile-actions-menu'), findById(rendered, 'profile-rename'), findById(rendered, 'profile-delete')],
      ['menu', 'false', undefined, undefined, undefined, undefined]);

    // Opening focuses #profile-rename; menuitems use single-stop tabindex="-1".
    more.click();
    const menu = findById(rendered, 'profile-actions-menu')!;
    assert.deepEqual([
      findById(rendered, 'profile-more')?.attrs['aria-expanded'],
      findById(rendered, 'profile-more')?.attrs['aria-controls'],
      menu.attrs.role,
      findById(rendered, 'profile-rename')?.attrs.tabindex,
      findById(rendered, 'profile-delete')?.attrs.tabindex,
      activeId(),
    ], ['true', 'profile-actions-menu', 'menu', '-1', '-1', 'profile-rename']);

    // ArrowDown, ArrowUp, Home, End cycle inside #profile-actions-menu.
    const sendMenuKey = (key: string) => {
      const ev = { key, defaultPrevented: false, currentTarget: findById(rendered, 'profile-actions-menu'), preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {} };
      (findById(rendered, 'profile-actions-menu') as unknown as { onkeydown?: (e: unknown) => void })?.onkeydown?.(ev);
      return ev.defaultPrevented;
    };
    assert.equal(sendMenuKey('ArrowDown'), true);
    assert.equal(activeId(), 'profile-delete');
    assert.equal(sendMenuKey('ArrowDown'), true);
    assert.equal(activeId(), 'profile-rename');
    assert.equal(sendMenuKey('End'), true);
    assert.equal(activeId(), 'profile-delete');
    assert.equal(sendMenuKey('Home'), true);
    assert.equal(activeId(), 'profile-rename');
    assert.equal(sendMenuKey('ArrowUp'), true);
    assert.equal(activeId(), 'profile-delete');

    // Escape closes menu and returns focus to #profile-more.
    assert.equal(sendMenuKey('Escape'), true);
    assert.deepEqual([findById(rendered, 'profile-actions-menu'), activeId()], [undefined, 'profile-more']);

    // Trigger-close returns focus to #profile-more.
    findById(rendered, 'profile-more')!.click();
    assert.ok(findById(rendered, 'profile-actions-menu'));
    findById(rendered, 'profile-more')!.click();
    assert.deepEqual([findById(rendered, 'profile-actions-menu'), activeId()], [undefined, 'profile-more']);

    // Outside click on infoMark (which stops bubbling) defers redraw past microtasks to a macrotask so native checkbox/click handlers finish on live DOM, preserves focus, and closes the menu.
    findById(rendered, 'profile-more')!.click();
    const infoBtn = findById(rendered, 'profile-tools-info')!;
    infoBtn.focus();
    dispatch('click', { target: infoBtn });
    assert.ok(findById(rendered, 'profile-actions-menu'), 'outside click defers redraw synchronously');
    await Promise.resolve();
    assert.ok(findById(rendered, 'profile-actions-menu'), 'outside click still defers past microtask queue so native checkbox change fires before detach');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual([findById(rendered, 'profile-actions-menu'), activeId()], [undefined, 'profile-tools-info'],
      'outside click on infoMark closes More menu in macrotask without stealing focus');

    // Outside click on a file mark (.row-file-btn, which stops bubbling and opens its file panel) closes the menu and opens the file.
    findById(rendered, 'profile-more')!.click();
    const fileBtn = findNode(rendered, el => el.classList.contains('row-file-btn'))!;
    dispatch('click', { target: fileBtn });
    fileBtn.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual([findById(rendered, 'profile-actions-menu'), !!findNode(rendered, el => el.classList.contains('details-file-only'))],
      [undefined, true], 'outside click on file mark closes More menu and opens the file panel');
    dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });

    // Tab out of #profile-actions-menu closes the menu.
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-find')!.focus();
    sendMenuKey('Tab');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual([findById(rendered, 'profile-actions-menu'), activeId()], [undefined, 'profile-find'], 'Tab leaving menu closes it and keeps focus on next control');

    // Scope reset on visit/profile/home change.
    findById(rendered, 'profile-more')!.click();
    app.visit++;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-actions-menu'), undefined, 'visit change closes More menu');

    // Rename Escape focuses #profile-more; empty profile Rename Escape focuses #profile-from-now.
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-rename')!.click();
    assert.equal(activeId(), 'profile-name');
    (findById(rendered, 'profile-name') as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.({ key: 'Escape', preventDefault() {}, target: { value: 'Focused coding' } });
    assert.equal(activeId(), 'profile-more', 'Escape from Rename returns focus to #profile-more');

    findById(rendered, 'profile-row-other')!.click();
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-rename')!.click();
    (findById(rendered, 'profile-name') as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.({ key: 'Escape', preventDefault() {}, target: { value: 'Other' } });
    assert.equal(activeId(), 'profile-from-now', 'empty profile Rename Escape prefers #profile-from-now');

    // Delete Cancel & Escape return focus to #profile-more.
    findById(rendered, 'profile-row-focus')!.click();
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-delete')!.click();
    assert.equal(activeId(), 'profile-delete-confirm');
    findById(rendered, 'profile-delete-cancel')!.click();
    assert.equal(activeId(), 'profile-more', 'Cancel Delete returns focus to #profile-more');
    findById(rendered, 'profile-more')!.click();
    findById(rendered, 'profile-delete')!.click();
    dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(activeId(), 'profile-more', 'Escape from armed Delete returns focus to #profile-more');

    // Read-only disables #profile-more and closes any open menu.
    findById(rendered, 'profile-more')!.click();
    app.home = mkHome('/home-w17-more', true);
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(['disabled' in (findById(rendered, 'profile-more')?.attrs ?? {}), findById(rendered, 'profile-actions-menu')], [true, undefined]);
  } finally {
    (document as unknown as { activeElement: unknown }).activeElement = null;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.renaming = undefined;
    profileState.confirmDelete = undefined;
    setRenderer(() => {});
  }
});

test('The profile’s Tools row: a box a managed tool or none, open beside an item’s own, mounted through a busy save, inspectable read-only', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const sixTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  const libItem = (key: string) => ({ key, name: key, description: '', on: true, hash: 'h', versions: [], except: [], applied: {}, own: {} });
  const mkHome = (managed: HarnessId[], profilePatch: Partial<Profile> = {}, readOnly = false): HomeView => ({
    home: '/home-w17-tools', label: 'Home', mode: 'custom',
    sync: { access: readOnly ? { allowed: false, reason: 'Preview only.' } : { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed },
    skills: { tools: managed, items: [], library: { notes: libItem('notes') }, gate: { state: 'ready' }, notices: [] },
    mcp: { tools: managed, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    agents: { tools: managed, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    pluginItems: [],
    profiles: { profiles: [{ id: 'focus', name: 'Focused coding', items: ['skill:notes'], switchesPluginItems: true, ...profilePatch }], plugins: [] },
  } as unknown as HomeView);
  try {
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;

    // The Tools row: a box a managed tool, ticked as the profile applies in it, or none to tick; its (?) whatever the tools.
    const cases: [HarnessId[], Partial<Profile>, [string, boolean][] | string][] = [
      [[], {}, 'ToolsNo managed tools yet.'],
      [['claude-cli'], {}, [['pf-tool-claude-cli', true]]],
      [sixTools, { tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] }, sixTools.map(tool => [`pf-tool-${tool}`, tool !== 'codex-cli'] as [string, boolean])],
      [sixTools, { tools: [] }, sixTools.map(tool => [`pf-tool-${tool}`, false] as [string, boolean])],
    ];
    for (const [managed, patch, expected] of cases) {
      app.home = mkHome(managed, patch);
      rendered = profilesPage() as unknown as FakeNode;
      const row = findById(rendered, 'pf-tools-row')!;
      const boxes = all(row, el => el.tag === 'input').map(el => [el.attrs.id, (el as unknown as { checked?: boolean }).checked === true]);
      assert.deepEqual([typeof expected === 'string' ? visibleText(row) : boxes, !!findById(row, 'profile-tools-info')], [expected, true], `${managed.length} managed`);
    }
    // The profile's Tools and an item's own can be open together.
    app.home = mkHome(sixTools);
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'pf-tools-skill:notes')!.click();
    assert.deepEqual([!!findById(rendered, 'pf-tools-row'), !!findById(rendered, 'pf-tools-list-skill:notes')], [true, true]);
    findById(rendered, 'pf-tools-skill:notes')!.click();

    // The Tools row stays mounted through an in-flight busy save so the checkbox stays mounted and disabled while busy, then re-enables cleanly.
    let finishSave!: (reply: Record<string, unknown>) => void;
    saveReply = () => new Promise(resolve => { finishSave = resolve; }) as unknown as Record<string, unknown>;
    (findById(rendered, 'pf-tool-codex-cli') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    assert.ok(findById(rendered, 'pf-tools-row'), '#pf-tools-row stays mounted while save is busy');
    assert.ok('disabled' in (findById(rendered, 'pf-tool-codex-cli')?.attrs ?? {}), 'checkbox is disabled while busy');
    finishSave({ id: 'focus', profiles: mkHome(sixTools, { tools: ['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'] }).profiles });
    await new Promise(done => setImmediate(done));
    assert.ok(findById(rendered, 'pf-tools-row'), '#pf-tools-row remains mounted after save resolves');
    assert.equal('disabled' in (findById(rendered, 'pf-tool-codex-cli')?.attrs ?? {}), false, 'checkbox re-enables after busy');
    saveReply = undefined;

    // Read-only home: the boxes are shown, not changed.
    app.home = mkHome(sixTools, {}, true);
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rendered, 'pf-tools-row'), 'disabled' in (findById(rendered, 'pf-tool-codex-cli')?.attrs ?? {})], [true, true]);
  } finally {
    saveReply = undefined;
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

test('Found Undo from unfiltered Changes switches to All and focuses restored button (and skips hidden Found toggle on unavailable-row fallback)', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
  const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: `h-${key}`, versions: [], except: [], applied: { 'claude-cli': `h-${key}` }, own: {} });
  const copy = (tool: HarnessId, hash: string) => ({ hash, directory: `/h/.${tool}/skills/k`, rootLabel: tool, lines: 3, modified: '2026-12-01T00:00:00.000Z', summary: 'Body.', writable: true });
  const foundFact = (key: string) => ({
    key, name: key, description: `Desc ${key}`, copies: { 'claude-cli': copy('claude-cli', `h-${key}`) },
    on: false, except: [], cannot: {}, edited: [],
    takeInAnswers: { click: { take: 'claude-cli' as HarnessId }, rule: { take: 'claude-cli' as HarnessId } },
  });
  const mkHome = (skillLib: Record<string, unknown>, skillItems: unknown[]): HomeView => ({
    home: '/home-w17-found-undo', label: 'Home', mode: 'custom', syncOn: true,
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: { tools, items: skillItems, library: skillLib, gate: { state: 'ready' }, notices: [] },
    mcp: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    agents: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
    pluginItems: [],
    profiles: { profiles: [{ id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:draft'], switchesPluginItems: true }], plugins: [], last: 'everyday' },
  } as unknown as HomeView);
  try {
    // 1. Add alpha-found in All, switch to unfiltered Changes (#pf-found hidden), then click Undo -> returns to All with #pf-found open and restored Add focused.
    const initial = mkHome({ notes: libItem('notes', true), draft: libItem('draft', false) }, [{ ...foundFact('notes'), on: true }, foundFact('alpha-found'), foundFact('beta-found')]);
    const afterAdd = mkHome({ notes: libItem('notes', true), draft: libItem('draft', false), 'alpha-found': libItem('alpha-found', true) }, [{ ...foundFact('notes'), on: true }, { ...foundFact('alpha-found'), on: true }, foundFact('beta-found')]);
    app.home = initial;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    (findById(rendered, 'pf-found') as unknown as { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }).ontoggle?.({ currentTarget: { open: true } });
    applyReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-w17-1'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterAdd;
    historyReply = () => ({ events: [{ id: 'ev-w17-1', at: '2026-12-04T00:00:00.000Z', kind: 'on', item: 'alpha-found', key: 'alpha-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-alpha-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    findById(rendered, 'profile-changes')!.click();
    assert.equal(findById(rendered, 'pf-found'), undefined, 'unfiltered Changes hides #pf-found');
    restoreReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'removed', message: 'removed' }], harnessWrites: 1, reloads: [], notices: [] });
    refreshReply = () => initial;
    findById(rendered, 'outcome-undo')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual([
      profileState.changes,
      findById(rendered, 'pf-found')?.hasAttribute('open'),
      (document.activeElement as FakeNode | null)?.id,
    ], [undefined, true, 'pf-found-add-skills-alpha-found'], 'Undo in unfiltered Changes switches to All, opens #pf-found, and focuses restored Add');

    // 2. Undo in unfiltered Changes when restored item is no longer available on disk (another found item still exists): fallback skips hidden #pf-found-toggle and focuses #profile-all-items.
    app.home = initial;
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    applyReply = () => ({ results: [{ item: 'alpha-found', harness: 'codex-cli', outcome: 'written', message: 'written' }], made: ['ev-w17-2'], writes: 1, reloads: [], notices: [] });
    refreshReply = () => afterAdd;
    historyReply = () => ({ events: [{ id: 'ev-w17-2', at: '2026-12-04T00:00:00.000Z', kind: 'on', item: 'alpha-found', key: 'alpha-found', page: 'skills', cause: 'click' }], days: 30 });
    findById(rendered, 'pf-found-add-skills-alpha-found')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    findById(rendered, 'profile-changes')!.click();
    const goneOnUndo = mkHome({ notes: libItem('notes', true), draft: libItem('draft', false) }, [{ ...foundFact('notes'), on: true }, foundFact('beta-found')]);
    refreshReply = () => goneOnUndo;
    findById(rendered, 'outcome-undo')!.click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal((document.activeElement as FakeNode | null)?.id, 'profile-all-items',
      'when restored row is unavailable in unfiltered Changes, fallback skips hidden #pf-found-toggle and lands on All');
  } finally {
    applyReply = undefined;
    refreshReply = undefined;
    historyReply = undefined;
    restoreReply = undefined;
    app.outcome = undefined;
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

test('Status-bar Apply button activates directly via Enter/Space (focus back to trigger) and ignores ArrowRight', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    app.home = changedHome('/home-w17-apply-key');
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const applyBtn = findById(statusNode, 'status-profile-switch-back')!;
    assert.equal(findById(statusNode, 'status-profile-more-last'), undefined, 'Apply has no disclosure chevron');
    applyBtn.focus();
    const rightEv = { key: 'ArrowRight', defaultPrevented: false, currentTarget: findById(statusNode, 'status-profile-menu'), preventDefault() { rightEv.defaultPrevented = true; } };
    (findById(statusNode, 'status-profile-menu') as unknown as { onkeydown?: (e: unknown) => void }).onkeydown?.(rightEv);
    assert.equal(rightEv.defaultPrevented, false, 'ArrowRight on direct Apply row does not expand anything');
    assert.equal(findById(statusNode, 'status-profile-changes-last'), undefined);

    // Keyboard activation (detail: 0, as Enter/Space sends) calls switchProfile(..., true) and returns focus to #status-profile.
    switchCalls = [];
    applyBtn.onclick?.({ detail: 0 });
    await new Promise(done => setImmediate(done));
    assert.deepEqual(switchCalls[0], ['last', '/home-w17-apply-key', true]);
    assert.equal(findById(statusNode, 'status-profile-menu'), undefined);
    assert.equal((document.activeElement as FakeNode | null)?.id, 'status-profile', 'keyboard Apply returns focus to status-bar trigger');
  } finally {
    switchCalls = [];
    (document as unknown as { activeElement: unknown }).activeElement = null;
    setRenderer(() => {});
  }
});

test('Status-bar menu preserves focus on Apply (or See changes… when read-only) when a focused regular in-use profile listed after another profile turns changed on refresh', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  const activeId = () => (document.activeElement as FakeNode | null)?.id;
  const mkHome = (standupOn: boolean, readOnly = false): HomeView => {
    const base = homeWith([]), kind = (library: Record<string, unknown>) => ({ ...base.skills, items: [], library });
    return {
      ...base,
      home: '/home-inuse-to-changed',
      sync: { ...base.sync, access: readOnly ? { allowed: false, reason: 'Preview only.' } : { allowed: true } },
      skills: kind({ notes: { ...newItem('notes', 'notes'), on: true }, standup: { ...newItem('standup', 'standup'), on: standupOn } }),
      mcp: kind({}), agents: kind({}),
      profiles: {
        // Switchable Focus is listed BEFORE Everyday (the in-use profile) so a failed lookup would fall back to #status-profile-focus.
        profiles: [
          { id: 'focus', name: 'Focus', items: ['skill:standup'], switchesPluginItems: true },
          { id: 'everyday', name: 'Everyday', items: ['skill:notes'], switchesPluginItems: true },
        ],
        plugins: [],
        last: 'everyday',
      },
    } as unknown as HomeView;
  };
  try {
    // 1. Writable home: Everyday is focused as a regular in-use choice; refresh makes it Everyday · changed -> focus lands on Apply, not Focus.
    app.home = mkHome(false);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(activeId(), 'status-profile-everyday', 'opening menu focuses the in-use Everyday choice');
    app.home = mkHome(true);
    drawStatus();
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile-switch-back', 'regular in-use -> changed refresh recovers focus to Apply instead of jumping to earlier Focus');
    findById(statusNode, 'status-profile')!.click();

    // 2. Refresh turns the home read-only while Everyday turns changed (no Apply offered): focus recovers to See changes…, not Focus.
    app.home = mkHome(false, false);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(activeId(), 'status-profile-everyday', 'opening menu focuses the in-use Everyday choice before read-only refresh');
    app.home = mkHome(true, true);
    drawStatus();
    await Promise.resolve();
    assert.equal(activeId(), 'status-profile-see-changes', 'read-only regular in-use -> changed refresh recovers focus to See changes… instead of earlier Focus');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    (document as unknown as { activeElement: unknown }).activeElement = null;
    setRenderer(() => {});
  }
});

test('Profiles splits .pf-state-retool from .pf-state-moves for tool-only changes (keeping newly turning-on exclusions emphasized), sets contrast overrides, and the header’s links count each group live', async () => {
  const { readFileSync } = await import('node:fs');
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string, on: boolean, except: HarnessId[] = []) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except, applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  const mkHome = (skillsLib: Record<string, unknown>, prof: Profile, last?: string): HomeView => ({
    home: '/home-retool-split', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind(skillsLib), mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles: [prof], plugins: [], ...(last ? { last } : {}) },
  } as unknown as HomeView);
  const stateEl = (id: string) => findNode(findNode(rendered, el => el.dataset?.item === id), el => el.classList.contains('pf-state'));
  try {
    // 1. Codex unticked: draft turns on (not in Codex -> .pf-state-moves), old turns off (.pf-state-moves), notes leaves Codex (.pf-state-retool), keep stays unchanged.
    const focused: Profile = { id: 'focus', name: 'Focused', items: ['skill:notes', 'skill:draft', 'skill:keep'], switchesPluginItems: true, tools: ['claude-cli', 'pi-cli'], out: {} };
    app.home = mkHome({
      notes: libItem('notes', true),
      keep: libItem('keep', true, ['codex-cli']),
      draft: libItem('draft', false),
      old: libItem('old', true),
    }, focused);
    app.page = 'profiles';
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      stateEl('skill:draft')?.classList.contains('pf-state-moves'),
      stateEl('skill:draft')?.classList.contains('pf-state-retool'),
      textOf(stateEl('skill:draft')),
    ], [true, false, 'Turns on'], 'newly turning-on row stays emphasized with .pf-state-moves (Codex, out of the profile, said once by its Tools)');
    assert.deepEqual([
      stateEl('skill:old')?.classList.contains('pf-state-moves'),
      stateEl('skill:old')?.classList.contains('pf-state-retool'),
    ], [true, false], 'Turns off row keeps .pf-state-moves');
    assert.deepEqual([
      stateEl('skill:notes')?.classList.contains('pf-state-empty'),
      textOf(stateEl('skill:notes')),
    ], [true, ''], 'a tool-only row whose words are the link’s (Out of Codex) says nothing; rows that differ say theirs, quieter (below)');
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Turns off 1', 'Out of Codex 1']);

    // Back in Pi retooled row also gets .pf-state-retool (and mixed destinations head their group "Changes tools").
    const backHome = mkHome({
      notes: libItem('notes', true),
      back: libItem('back', true, ['pi-cli']),
      draft: libItem('draft', false),
      old: libItem('old', true),
    }, { ...focused, items: ['skill:notes', 'skill:back', 'skill:draft'], tools, out: { 'skill:notes': ['codex-cli'] } });
    app.home = backHome;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([
      stateEl('skill:back')?.classList.contains('pf-state-retool'),
      stateEl('skill:back')?.classList.contains('pf-state-moves'),
      textOf(stateEl('skill:back')),
    ], [true, false, 'Back in Pi']);
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Turns off 1', 'Changes tools 2']);

    // 2. The header's links count the live plan: a row gone from the library leaves them, whatever Find shows.
    findById(rendered, 'profile-changes')!.click();
    assert.equal(textOf(findById(rendered, 'profile-changes')), 'Changes');
    // Drop `old` from the library while keeping the frozen pin (syncPin retains the old ID), and type Find narrowing to `notes`.
    app.home = mkHome({
      notes: libItem('notes', true),
      back: libItem('back', true, ['pi-cli']),
      draft: libItem('draft', false),
    }, { ...focused, items: ['skill:notes', 'skill:back', 'skill:draft'], tools: ['claude-cli', 'pi-cli'], out: { 'skill:back': [] } });
    rendered = profilesPage() as unknown as FakeNode;
    const findInputEl = findById(rendered, 'profile-find') as unknown as { value: string; oninput?: (e: unknown) => void };
    findInputEl.value = 'notes';
    findInputEl.oninput?.({ target: findInputEl });
    assert.deepEqual(previewLinks(), ['Turns on 1', 'Changes tools 2'], 'the links leave out the row gone and ignore Find');
    findById(rendered, 'profile-find-clear')!.click();

    // 3. Live Changes pin on a changed profile uses live counts, and a row a Library change reverts leaves it.
    const liveProf: Profile = { id: 'live', name: 'Live', items: ['skill:notes'], switchesPluginItems: true };
    app.home = mkHome({ notes: libItem('notes', true), old: libItem('old', true), extra: libItem('extra', true) }, liveProf, 'live');
    profileState.open = 'live';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.equal(textOf(findById(rendered, 'profile-preview')), 'Turns off 2');
    // `old` turned off in the Library: the link drops to 1.
    app.home = mkHome({ notes: libItem('notes', true), old: libItem('old', false), extra: libItem('extra', true) }, liveProf, 'live');
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-preview')), 'Turns off 1');

    // 4. CSS contrast contracts for .pf-state-retool and anchored light --picked rows.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.pf-state-retool\s*\{[^}]*color:\s*var\(--ink-soft\)[^}]*font-weight:\s*400/);
    assert.match(css, /\.pf-row\.file-anchored\s+\.pf-state-retool\s*\{[^}]*color:\s*var\(--ink\)/);
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

test('Status-bar menu uses preview.menu (the card in its title), draws each group as one labelled line, says on the line where those under Still loads load, scopes compact CSS to #status-profile-menu, and keeps accessible Apply with aria-describedby naming what it turns', async () => {
  const { readFileSync } = await import('node:fs');
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const skills: Record<string, unknown> = { keep: libItem('keep', true) };
    for (let i = 1; i <= 6; i++) skills[`s${i}`] = libItem(`s${i}`, true);
    const home: HomeView = {
      home: '/home-menu-compact', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(skills), mcp: kind({}), agents: kind({}), pluginItems: [],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: Object.keys(skills).map(k => `skill:${k}`), switchesPluginItems: true },
          { id: 'five', name: 'FiveOff', items: ['skill:keep', 'skill:s6'], switchesPluginItems: true },
          { id: 'six', name: 'SixOff', items: ['skill:keep'], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.home = home;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const everydayBtn = findById(statusNode, 'status-profile-everyday')!;
    assert.equal(textOf(findNode(everydayBtn, el => el.classList.contains('pf-menu-preview'))), 'In use', 'in-use menu choice uses concise preview.menu');
    assert.equal(everydayBtn.attrs.title, 'Everyday · In use · 7 items on', 'hover title retains full preview.card');
    const sixBtn = findById(statusNode, 'status-profile-six')!;
    assert.equal(textOf(findNode(sixBtn, el => el.classList.contains('pf-menu-preview'))), 'Turns off 6');
    assert.equal(sixBtn.attrs.title, 'SixOff · Switching turns 6 items off');

    // Five names or six: one line either way, and no place where nothing still loads.
    findById(statusNode, 'status-profile-more-five')!.click();
    assert.equal(findNode(findById(statusNode, 'status-profile-changes-five'), el => el.classList.contains('pf-menu-change-place')), undefined, 'no place when nothing still loads');
    findById(statusNode, 'status-profile-more-six')!.click();
    assert.equal(findNode(findById(statusNode, 'status-profile-menu'), el => /pf-menu-changes-(cols|note)/.test(el.className)), undefined, 'six names: one column, no paragraph under them');
    findById(statusNode, 'status-profile')!.click();

    // The row's title is the card, and the expanded row's Still loads line says where, its name's title the sentence.
    const kitClaude: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
    };
    const kitCodex: InstalledPlugin = {
      tool: 'codex-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }],
    };
    const richSkills: Record<string, unknown> = { keep: libItem('keep', true) };
    for (let i = 1; i <= 5; i++) richSkills[`s${i}`] = libItem(`s${i}`, true);
    app.home = {
      home: '/home-menu-tip-note', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(richSkills), mcp: kind({}), agents: kind({}),
      pluginItems: [kitClaude, kitCodex],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: [...Object.keys(richSkills).map(k => `skill:${k}`), 'plugin:skill:issue-tracker@team/triage', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true },
          { id: 'focused', name: 'Focused coding', items: ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const focusedBtn = findById(statusNode, 'status-profile-focused')!;
    assert.equal(textOf(findNode(focusedBtn, el => el.classList.contains('pf-menu-preview'))), 'Still loads 1 · Turns off 5', 'the line counts each group');
    assert.equal(focusedBtn.attrs.title, 'Focused coding · Switching turns 5 items off; 1 still loads through a plugin, in Claude Code', 'hover title is the card');
    findById(statusNode, 'status-profile-more-focused')!.click();
    const focusedDrawer = findById(statusNode, 'status-profile-changes-focused')!;
    const stillLine = all(focusedDrawer, el => el.classList.contains('pf-menu-changes-line'))[0]!;
    assert.deepEqual([textOf(stillLine), findNode(stillLine, el => el.classList.contains('pf-menu-change-name'))?.attrs.title, findNode(focusedDrawer, el => el.classList.contains('pf-menu-changes-note'))],
      ['triage off in Codex; still in Claude Code (through issue-tracker)', 'triage stays on in Claude Code through issue-tracker.', undefined], 'triage, then where it goes off and stays on, its sentence its title, no paragraph');
    findById(statusNode, 'status-profile')!.click();

    // Changed profile Apply button: short visible label, contiguous accessible name, aria-describedby -> subtitle id, and concise preview.menu (preserving Claude Code whole-plugin warning).
    const claudeInstall: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'writing-kit', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'write', description: '' }],
    };
    const changedHomeView: HomeView = {
      home: '/home-menu-apply', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind({ keep: libItem('keep', true) }), mcp: kind({}), agents: kind({}),
      pluginItems: [claudeInstall],
      profiles: {
        profiles: [{ id: 'mine', name: 'Mine', items: ['skill:keep'], switchesPluginItems: true }],
        plugins: [], last: 'mine',
      },
    } as unknown as HomeView;
    app.home = changedHomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const applyBtn = findById(statusNode, 'status-profile-switch-back')!;
    const subEl = findNode(applyBtn, el => el.classList.contains('pf-menu-preview'))!;
    assert.equal(textOf(findNode(applyBtn, el => el.classList.contains('pf-menu-name'))), 'Apply to my tools');
    assert.equal(applyBtn.attrs['aria-label'], 'Apply to my tools (Mine)');
    assert.ok(subEl.attrs.id && applyBtn.attrs['aria-describedby'] === subEl.attrs.id, 'aria-describedby links Apply button to its subtitle warning');
    assert.equal(textOf(subEl), 'Turns off write · 1 plugin off in Claude Code');
    assert.equal(applyBtn.attrs.title, 'Applies what Changes lists. One step in History.');
    findById(statusNode, 'status-profile')!.click();
    // Apply has no list under it: its line names what it changes, under its group's head, Still loads too (switchPreview forecast).
    app.home = { ...changedHomeView, home: '/home-menu-apply-kept', pluginItems: [],
      skills: { ...kind({ keep: libItem('keep', true), extra: libItem('extra', true) }), items: [{ key: 'extra', name: 'extra', description: '', on: true, except: [], cannot: {}, edited: [], copies: {},
        loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: '~/.agents/skills/extra' } } }] } } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findById(statusNode, 'status-profile-switch-back-preview')), 'Still loads extra');
    findById(statusNode, 'status-profile')!.click();

    // CSS contracts: scoped #status-profile-menu compact media query, and no rule left for what went.
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /\.pf-menu-changes-(note|cols|scroll|count|list)|pf-menu-change-kept/, 'no rules left for the paragraph, the second column, the inner scroller, the counts or the marks');
    assert.match(css, /@media\s*\(max-height:\s*600px\)\s*\{[^}]*#status-profile-menu\s+\.pf-menu-item/);
  } finally {
    setRenderer(() => {});
  }
});

test('The one-column expanded menu keeps duplicate long item kinds visible in spans kept whole and distinct titles (personal and plugin duplicates)', async () => {
  const { readFileSync } = await import('node:fs');
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const longDup = 'very-long-workspace-deployment-checklist-name-for-disambiguation';
    // Four names turn off, so all four show (a group shows its first four).
    const skills: Record<string, unknown> = { keep: libItem('keep', true), [longDup]: libItem(longDup, true) };
    const kitCodex: InstalledPlugin = {
      tool: 'codex-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }],
    };
    app.home = {
      home: '/home-menu-dup-long', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(skills),
      mcp: kind({ triage: libItem('triage', true) }),
      agents: kind({ [longDup]: libItem(longDup, true) }),
      pluginItems: [kitCodex],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: [...Object.keys(skills).map(k => `skill:${k}`), `agent:${longDup}`, 'mcp:triage', 'plugin:skill:issue-tracker@team/triage'], switchesPluginItems: true },
          { id: 'focused', name: 'Focused', items: ['skill:keep'], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focused')!.click();
    const drawer = findById(statusNode, 'status-profile-changes-focused')!;
    const rows = all(drawer, el => el.classList.contains('pf-menu-change-item'));
    const nameOf = (li: FakeNode) => findNode(li, el => el.classList.contains('pf-menu-change-name'))!;
    const byName = (prefix: string) => rows.filter(li => nameOf(li).attrs.title?.startsWith(prefix)).map(li => ({
      title: nameOf(li).attrs.title,
      name: textOf(findNode(li, el => el.classList.contains('pf-menu-change-name'))),
      kind: textOf(findNode(li, el => el.classList.contains('pf-menu-change-kind'))),
    }));
    assert.deepEqual(byName(longDup), [
      { title: `${longDup} · skill`, name: longDup, kind: ' · skill' },
      { title: `${longDup} · agent`, name: longDup, kind: ' · agent' },
    ], 'duplicate personal long items keep distinct titles and separate whole name / non-shrinking kind spans');
    assert.deepEqual(byName('triage'), [
      { title: 'triage · MCP server', name: 'triage', kind: ' · MCP server' },
      { title: 'triage (issue-tracker) · skill', name: 'triage', kind: ' · skill' },
    ], 'plugin duplicate includes plugin and kind in title');
    findById(statusNode, 'status-profile')!.click();
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /\.pf-menu-change-name\s*\{[^}]*(text-overflow|nowrap)/, 'a name is never cut: it wraps inside itself');
    assert.match(css, /\.pf-menu-change-kind\s*\{[^}]*white-space:\s*pre/);
  } finally {
    setRenderer(() => {});
  }
});

test('Explicitly switched wholly-held profile shows See changes… right after recovery row (opening All, not empty Changes) and stays enabled in read-only homes with Open fallback', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const { loadPlugins } = await import('../src/pluginstate.ts');
  const apiObj = window.centralKnot as unknown as Record<string, unknown>;
  const prevPlugins = apiObj.plugins;
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    // 1. Explicitly switched (last: 'work', inferred: undefined) wholly-held profile with 0 listed changes on writable home.
    const explicitHeld = homeWith([['codex-cli', { off: true, keptOff: true }]]);
    explicitHeld.readId = 90;
    explicitHeld.profiles.last = 'work';
    app.home = explicitHeld;
    app.page = 'overview';
    resetMarket();
    apiObj.plugins = async () => viewWith(['codex-cli']);
    await loadPlugins(false);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const menuEl = findById(statusNode, 'status-profile-menu')!;
    const turnOnId = `status-profile-turn-on-${triage}-codex-cli`;
    const itemIds = all(menuEl, el => el.classList.contains('pf-menu-item')).map(el => el.attrs.id);
    assert.deepEqual(itemIds.slice(0, 2), [turnOnId, 'status-profile-see-changes'], 'See changes… sits immediately after recovery row in DOM order');
    assert.equal(findById(statusNode, 'status-profile-see-changes')?.attrs.title, 'Open Work on Profiles to review what holds it.');
    assert.equal(findById(statusNode, 'status-profile-switch-back'), undefined);
    // Clicking See changes… opens Work on Profiles in All (not empty Changes) with the hold/recovery header.
    findById(statusNode, 'status-profile-see-changes')!.click();
    assert.equal(app.page, 'profiles');
    assert.equal(profileState.open, 'work');
    assert.equal(profileState.changes, undefined);
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findNode(rendered, el => el.classList.contains('pf-table'))?.classList.contains('pf-changes'), false);
    assert.ok(findById(rendered, 'profile-turn-on'));

    // 2. Read-only home: See changes… stays enabled, no enabled Turn on or Apply, Open plugin fallback when direct recovery unavailable.
    const readOnlyHeld = homeWith([['codex-cli', { off: true, keptOff: true }]]);
    readOnlyHeld.readId = 91;
    readOnlyHeld.sync.access = { allowed: false, reason: 'Preview only.' };
    readOnlyHeld.profiles.last = 'work';
    app.home = readOnlyHeld;
    app.page = 'overview';
    resetMarket();
    apiObj.plugins = async () => viewWith(['codex-cli'], { canWrite: false });
    await loadPlugins(false);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const roMenu = findById(statusNode, 'status-profile-menu')!;
    const seeBtn = findById(roMenu, 'status-profile-see-changes')!;
    const openBtn = findById(roMenu, `status-profile-open-plugin-${triage}-codex-cli`)!;
    assert.ok(seeBtn && !seeBtn.hasAttribute('disabled'), 'See changes… stays enabled on read-only home');
    assert.ok(openBtn && textOf(findNode(openBtn, el => el.classList.contains('pf-menu-name'))) === 'Open alpha', 'falls back to Open alpha when read-only');
    assert.equal(findById(roMenu, 'status-profile-switch-back'), undefined, 'no Apply button when read-only and wholly held');
    assert.equal(findNode(roMenu, el => (el.attrs.id ?? '').startsWith('status-profile-turn-on-') && !el.hasAttribute('disabled')), undefined, 'no enabled Turn on button on read-only home');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    apiObj.plugins = prevPlugins;
    profileState.open = undefined;
    profileState.changes = undefined;
    profileState.fromMenu = undefined;
    setRenderer(() => {});
    resetMarket();
  }
});

test('Expanded status-bar menu says under Still loads where each loads, one line a place, its sentence its name’s title (duplicate kept item, partial scope); a still row in All says where in its cell, nothing under its name; #profile-all-items carries subtotal tooltip', async () => {
  const { readFileSync } = await import('node:fs');
  const { profileState, setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'];
    const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const sharedFact = (key: string) => ({
      key, name: key, description: '', on: true, except: [], cannot: {}, edited: [],
      copies: { 'claude-cli': { hash: 'h' }, 'copilot-cli': { hash: 'h' }, 'pi-cli': { hash: 'h' } },
      loads: { 'codex-cli': { root: '~/.agents/skills' } },
      takeOver: { 'codex-cli': { kind: 'shared', path: `~/.agents/skills/${key}` } },
    });
    const pluginBackedAgentFact = (key: string) => ({
      key, name: key, description: '', on: true, except: [], cannot: {}, edited: [],
      copies: { 'claude-cli': { folder: key, hash: 'h' } },
      plugin: { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'team', name: key } },
    });
    const kitClaude: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'mcp', name: 'tracker-api', description: '' }],
    };
    const kitCodex: InstalledPlugin = {
      tool: 'codex-cli', plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }],
    };
    const docCopilot: InstalledPlugin = {
      tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'team', listed: true,
      items: [{ kind: 'agent', name: 'sql-reviewer', description: '' }],
    };
    const longDup = 'very-long-workspace-deployment-checklist-name-for-kept-dup';
    const skillsLib: Record<string, unknown> = {
      keep: libItem('keep', true),
      ordinary: libItem('ordinary', true),
      'shared-skill': { ...libItem('shared-skill', true), applied: { 'claude-cli': 'h', 'copilot-cli': 'h', 'pi-cli': 'h' } },
      [longDup]: { ...libItem(longDup, true), applied: { 'claude-cli': 'h', 'copilot-cli': 'h', 'pi-cli': 'h' } },
    };
    for (let i = 1; i <= 4; i++) skillsLib[`s${i}`] = libItem(`s${i}`, true);
    const home: HomeView = {
      home: '/home-menu-inline-kept', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: {
        tools,
        items: [
          sharedFact('shared-skill'),
          sharedFact(longDup),
          { key: 'found-one', name: 'found-one', description: '', on: false, except: [], cannot: {}, edited: [], copies: { 'claude-cli': { folder: 'found-one', hash: 'f1' } } },
        ],
        library: skillsLib, gate: { state: 'ready' }, notices: [],
      },
      mcp: { tools, items: [], library: {}, gate: { state: 'ready' }, notices: [] },
      agents: {
        tools,
        items: [pluginBackedAgentFact('sql-reviewer')],
        library: { 'sql-reviewer': { ...libItem('sql-reviewer', true), applied: { 'claude-cli': 'h' } }, [longDup]: libItem(longDup, true) },
        gate: { state: 'ready' }, notices: [],
      },
      pluginItems: [kitClaude, kitCodex, docCopilot],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: [...Object.keys(skillsLib).map(k => `skill:${k}`), 'agent:sql-reviewer', `agent:${longDup}`, 'plugin:skill:issue-tracker@team/triage', 'plugin:mcp:issue-tracker@team/tracker-api', 'plugin:agent:doc-kit@team/sql-reviewer'], switchesPluginItems: true },
          { id: 'focused', name: 'Focused coding', items: ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api', 'plugin:agent:doc-kit@team/sql-reviewer'], switchesPluginItems: true },
          { id: 'legacy', name: 'Legacy', items: ['skill:keep'], switchesPluginItems: false },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.home = home;

    // 1. #profile-all-items carries accurate personal + plugin subtotals + Found note when found items exist, and excluded-plugins branch when switchesPluginItems is false.
    profileState.open = 'focused';
    profileState.changes = undefined;
    let page = profilesPage() as unknown as FakeNode;
    // A row that still loads names where in its cell, the plugin it loads through too; nothing under its name says it again.
    const sqlRow = findNode(page, el => el.dataset?.item === 'agent:sql-reviewer');
    assert.deepEqual([textOf(findNode(sqlRow, el => el.classList.contains('pf-state'))), findNode(sqlRow, el => el.classList.contains('pf-state'))?.attrs.title, findNode(sqlRow, el => el.classList.contains('pf-note'))],
      ['Still loads in Copilot CLI, through doc-kit', 'sql-reviewer still loads through doc-kit in Copilot CLI.', undefined]);
    assert.equal(findById(page, 'profile-all-items')?.attrs.title, '10 Library items and 3 plugin items. Found items counted separately.');
    profileState.open = 'legacy';
    page = profilesPage() as unknown as FakeNode;
    assert.equal(findById(page, 'profile-all-items')?.attrs.title, '10 Library items (plugin items excluded). Found items counted separately.');
    // Remove found item -> omits "Found items counted separately."
    const noFoundHome: HomeView = { ...home, skills: { ...home.skills, items: home.skills.items.filter(r => r.key !== 'found-one') } } as unknown as HomeView;
    app.home = noFoundHome;
    profileState.open = 'focused';
    page = profilesPage() as unknown as FakeNode;
    assert.equal(findById(page, 'profile-all-items')?.attrs.title, '10 Library items and 3 plugin items');
    // Zero-plugin home -> "<N> items in Central Knot"
    const zeroPlugHome: HomeView = { ...noFoundHome, pluginItems: [] } as unknown as HomeView;
    app.home = zeroPlugHome;
    page = profilesPage() as unknown as FakeNode;
    assert.equal(findById(page, 'profile-all-items')?.attrs.title, '10 items in Central Knot');

    // 2. Still loads gets one line a place: the names that load there, then where; Turns off counts the rest past three.
    app.home = home;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focused')!.click();
    const drawer = findById(statusNode, 'status-profile-changes-focused')!;
    const lineTexts = (label: string) => {
      const group = all(drawer, el => el.classList.contains('pf-menu-changes-group')).find(each => textOf(findNode(each, el => el.classList.contains('pf-menu-changes-head'))) === label);
      return all(group, el => el.classList.contains('pf-menu-changes-line')).map(textOf);
    };
    assert.deepEqual([lineTexts('Still loads'), lineTexts('Turns off')], [[
      `shared-skill and ${longDup} · skill off in Claude Code, Copilot CLI and Pi; still in Codex (shared skills folder)`,
      'sql-reviewer off in Claude Code; still in Copilot CLI (through doc-kit)',
      'triage off in Codex; still in Claude Code (through issue-tracker)',
    ], [`ordinary, s1, s2 and 3 more`]]);
    // Each name under Still loads carries its sentence; the others their name (and kind where two share it); no card a name.
    const titles = all(drawer, el => el.classList.contains('pf-menu-change-name')).map(el => el.attrs.title);
    assert.deepEqual([titles.slice(0, 4), all(drawer, el => el.classList.contains('info-mark')).length, findNode(drawer, el => el.classList.contains('pf-menu-changes-note'))], [[
      'shared-skill still loads from the shared skills folder, in Codex.', `${longDup} still loads from the shared skills folder, in Codex.`,
      'sql-reviewer still loads through doc-kit in Copilot CLI.', 'triage stays on in Claude Code through issue-tracker.'], 0, undefined]);
    findById(statusNode, 'status-profile')!.click();

    // 3. Partial-scope profile with a plugin-sourced item staying on via a placed-alone copy in Pi: its line says where, never "via plugin", and its title agrees.
    const placedPlugEntry = { id: 'p-tracker', plugin: 'issue-tracker', marketName: 'team', source: '/m/team', on: true };
    const placedHome: HomeView = {
      home: '/home-menu-partial-placed', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: ['codex-cli', 'pi-cli'] },
      skills: {
        tools: ['codex-cli', 'pi-cli'],
        items: [],
        library: {
          keep: libItem('keep', true),
          triage: { ...libItem('triage', true), source: 'p-tracker' },
        },
        gate: { state: 'ready' }, notices: [],
      },
      mcp: { tools: ['codex-cli', 'pi-cli'], items: [], library: {}, gate: { state: 'ready' }, notices: [] },
      agents: { tools: ['codex-cli', 'pi-cli'], items: [], library: {}, gate: { state: 'ready' }, notices: [] },
      pluginItems: [kitCodex],
      profiles: {
        profiles: [
          { id: 'codex-only', name: 'Codex only', items: ['skill:keep'], tools: ['codex-cli'], switchesPluginItems: true },
        ],
        plugins: [placedPlugEntry],
      },
    } as unknown as HomeView;
    app.home = placedHome;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-codex-only')!.click();
    const partialDrawer = findById(statusNode, 'status-profile-changes-codex-only')!;
    const partialLine = all(partialDrawer, el => el.classList.contains('pf-menu-changes-line'))[0]!;
    assert.deepEqual([textOf(partialLine), findNode(partialLine, el => el.classList.contains('pf-menu-change-name'))?.attrs.title], ['triage off in Codex; still in Pi', 'triage still loads in Pi.']);
    findById(statusNode, 'status-profile')!.click();

    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    // A name is kept whole on its line with what follows it, wrapping inside itself only where it is longer than the line.
    assert.match(css, /\.pf-menu-change-item\s*\{[^}]*display:\s*inline-block[^}]*max-width:\s*100%[^}]*overflow-wrap:\s*anywhere/);
  } finally {
    profileState.open = undefined;
    profileState.changes = undefined;
    setRenderer(() => {});
  }
});

// ---------- Changes only shows (All edits); a switch's tools-only changes headed by their tools; the menu's preview shows its words ----------

/** A home with notes, pager and keep on and draft off in Claude Code, Codex and Pi (`on` and `except` change that), and `profiles`. */
function changesHome(profiles: Profile[], { last, on = {}, except = {} }: { last?: string; on?: Record<string, boolean>; except?: Record<string, HarnessId[]> } = {}): HomeView {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const item = (key: string) => ({ key, name: key, description: `${key} words`, on: on[key] ?? key !== 'draft', hash: 'h', versions: [], except: except[key] ?? [], applied: {}, own: {} });
  const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
  return { home: '/home-changes-shows', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind(Object.fromEntries(['notes', 'pager', 'draft', 'keep'].map(key => [key, item(key)]))), mcp: kind({}), agents: kind({}), pluginItems: [],
    profiles: { profiles, plugins: [], ...(last ? { last } : {}) } } as unknown as HomeView;
}
const tableNow = () => findNode(rendered, el => el.classList.contains('pf-table'))!;
const headsNow = () => all(tableNow(), el => el.classList.contains('pf-section')).map(el => [textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? ''))), textOf(findNode(el, c => c.classList.contains('pf-section-count')))]);
const cellsNow = () => Object.fromEntries(all(tableNow(), el => !!el.dataset?.item).map(row => [row.dataset.item, textOf(findNode(row, el => el.classList.contains('pf-state')))]));

test('Changes only shows: a row has its kind mark, name, file mark and what switching does, with no box, › or dash; All keeps its box and › on every row and its tick saves', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const focus: Profile = { id: 'focus', name: 'Focus', items: ['skill:notes', 'skill:draft', 'skill:keep'], switchesPluginItems: true };
  const boxes = () => all(tableNow(), el => el.attrs?.type === 'checkbox').map(el => el.attrs.id);
  const toolsToggles = () => all(tableNow(), el => /^pf-tools-/.test(el.attrs?.id ?? '')).map(el => el.attrs.id);
  const dashes = () => all(tableNow(), el => el.classList.contains('pf-tools-none')).map(el => el.attrs.title);
  try {
    app.home = changesHome([focus]);
    app.page = 'profiles';
    savedProfiles = [];
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([tableNow().classList.contains('pf-changes'), Object.keys(cellsNow()), boxes(), toolsToggles(), dashes(),
      all(tableNow(), el => el.classList.contains('kind-mark')).length],
    [true, ['skill:draft', 'skill:pager'], [], [], [], 2]);
    findById(rendered, 'profile-all-items')!.click();
    assert.deepEqual([boxes(), toolsToggles(), dashes()],
      [['pf-all-skill', 'pf-skill:draft', 'pf-skill:keep', 'pf-skill:notes', 'pf-skill:pager'], ['pf-tools-skill:draft', 'pf-tools-skill:keep', 'pf-tools-skill:notes', 'pf-tools-skill:pager'], []]);
    (findById(rendered, 'pf-skill:pager') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: true } });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(savedProfiles, [{ id: 'focus', items: ['skill:notes', 'skill:draft', 'skill:keep', 'skill:pager'] }], 'a tick in All saves at once, as before');

    // A changed profile's Changes follows the live plan: a row a Library change stops changing leaves the list; none reads No change.
    const everyday: Profile = { ...focus, id: 'everyday', name: 'Everyday' };
    app.home = changesHome([everyday], { last: 'everyday' });
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([Object.keys(cellsNow()), boxes()], [['skill:draft', 'skill:pager'], []]);
    app.home = changesHome([everyday], { last: 'everyday', on: { pager: false } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([headsNow(), cellsNow(), textOf(findById(rendered, 'profile-preview')), textOf(tableNow()).includes('No change')],
      [[['Turns on', '1']], { 'skill:draft': '' }, 'Turns on 1', false]);
  } finally {
    setRenderer(() => {});
    savedProfiles = [];
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('A plugin row in Changes keeps what is not a profile edit: its note and the press that turns its plugin on in a tool', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // alpha is off in Claude Code (the profile turns it on whole there) and in Codex, where its switch is held: one press turns it on.
    app.home = homeWith([['claude-cli', { off: true }], ['codex-cli', { off: true }]]);
    putPageData(market.read, viewWith(['codex-cli']));
    profileState.open = 'work';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    const row = findNode(tableNow(), el => el.dataset?.item === triage)!;
    assert.deepEqual([tableNow().classList.contains('pf-changes'), all(row, el => el.attrs?.type === 'checkbox').length,
      textOf(findById(row, `pf-turn-on-${triage}-codex-cli`)), findById(row, `pf-tools-${triage}`)],
    [true, 0, 'Turn on alpha in Codex', undefined]);
  } finally {
    setRenderer(() => {});
    resetMarket();
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Changes heads a switch’s tools-only changes with the tools every row shown leaves, blank under it; Changes tools where the rows differ or no longer change, each saying its own', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const focus: Profile = { id: 'focus', name: 'Focus', items: ['skill:notes', 'skill:draft', 'skill:keep'], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} };
  /** Opens Focus on Changes, its tools-only fold opened. */
  const open = (home: HomeView) => {
    app.home = home;
    profileState.open = 'focus';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    if (findById(rendered, 'pf-change-title-retooled')?.attrs['aria-expanded'] === 'false') findById(rendered, 'pf-change-title-retooled')!.click();
  };
  try {
    app.page = 'profiles';
    // Pi left out: Turns on 1 · Turns off 1 · Out of Pi 2; draft only turns on (the profile's Tools say Pi once); the header's links count the same groups.
    open(changesHome([focus]));
    assert.deepEqual([headsNow(), cellsNow(), previewLinks()],
      [[['Turns on', '1'], ['Turns off', '1'], ['Out of Pi', '2']], { 'skill:draft': '', 'skill:pager': '', 'skill:notes': '', 'skill:keep': '' },
        ['Turns on 1', 'Turns off 1', 'Out of Pi 2']]);
    // Codex and Pi left out: named in tool order, as the rows say it.
    open(changesHome([{ ...focus, tools: ['claude-cli'] }]));
    assert.deepEqual(headsNow()[2], ['Out of Codex and Pi', '2']);
    // keep left out of Codex too: the rows differ, so the plain heading, and each row says its own.
    open(changesHome([{ ...focus, out: { 'skill:keep': ['codex-cli'] } }]));
    assert.deepEqual([headsNow()[2], cellsNow()['skill:notes'], cellsNow()['skill:keep']], [['Changes tools', '2'], 'Out of Pi', 'Out of Codex and Pi']);
    // The list holds still while open: notes, out of Pi by hand since, no longer changes; its row stays and says so, under the plain
    // heading, which counts only keep.
    open(changesHome([focus]));
    app.home = changesHome([focus], { except: { notes: ['pi-cli'] } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([headsNow()[2], cellsNow()['skill:notes'], cellsNow()['skill:keep']], [['Changes tools', '1'], 'No change', 'Out of Pi']);
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('The status bar menu’s preview heads a switch’s tools-only changes with the tools every row leaves: Out of Pi', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    // Everyday (notes, pager and keep) in use; Focus, Pi left out, turns draft on, pager off and takes notes and keep out of Pi.
    const everyday: Profile = { id: 'everyday', name: 'Everyday', items: ['skill:notes', 'skill:pager', 'skill:keep'], switchesPluginItems: true };
    const focus: Profile = { id: 'focus', name: 'Focus', items: ['skill:notes', 'skill:draft', 'skill:keep'], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} };
    app.home = changesHome([everyday, focus]);
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focus')!.click();
    assert.deepEqual(all(findById(statusNode, 'status-profile-changes-focus'), el => el.classList.contains('pf-menu-changes-head')).map(textOf),
      ['Turns on', 'Turns off', 'Out of Pi'], 'the labels without counts: the row above has them');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    setRenderer(() => {});
  }
});

test('The status bar menu’s expanded row: each group its label and its lines, Still loads first after Turns on, a line’s first names and "and N more" on it, then Switch and Open in Profiles…, with no second link and no paragraph; no name is cut', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  const tagged = (node: FakeNode) => (node.children ?? []).filter((kid): kid is FakeNode => !!kid && typeof kid === 'object' && !!(kid as FakeNode).tag);
  try {
    // 35 turn off, triage among them still on in Claude Code through its plugin: it heads Still loads, the 34 others under Turns off, three named and the rest counted.
    const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
    const libItem = (key: string) => ({ key, name: key, description: '', on: true, hash: 'h', versions: [], except: [], applied: {}, own: {} });
    const kind = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const skills: Record<string, unknown> = { keep: libItem('keep') };
    for (let i = 1; i <= 34; i++) skills[`s${String(i).padStart(2, '0')}`] = libItem(`s${String(i).padStart(2, '0')}`);
    const kit = (tool: HarnessId): InstalledPlugin => ({ tool, plugin: 'issue-tracker', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'triage', description: '' }, ...(tool === 'claude-cli' ? [{ kind: 'mcp' as const, name: 'tracker-api', description: '' }] : [])] });
    app.home = { home: '/home-menu-shows-words', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(skills), mcp: kind({}), agents: kind({}), pluginItems: [kit('claude-cli'), kit('codex-cli')],
      profiles: { profiles: [
        { id: 'everyday', name: 'Everyday', items: [...Object.keys(skills).map(key => `skill:${key}`), 'plugin:skill:issue-tracker@team/triage', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true },
        { id: 'focused', name: 'Focused coding', items: ['skill:keep', 'plugin:mcp:issue-tracker@team/tracker-api'], switchesPluginItems: true },
      ], plugins: [] } } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focused')!.click();
    const drawer = findById(statusNode, 'status-profile-changes-focused')!;
    const [still, off] = tagged(drawer);
    assert.deepEqual([tagged(drawer).map(el => el.className.split(/\s+/)[0]), tagged(still!).map(el => el.className.split(/\s+/)[0]),
      all(drawer, el => el.classList.contains('pf-menu-changes-line')).map(textOf), all(off!, el => el.classList.contains('pf-menu-change-name')).map(textOf),
      all(statusNode, el => /^status-profile-changes-more-/.test(el.attrs?.id ?? '')).length, all(tagged(drawer)[2]!, el => el.tag === 'button').map(textOf)],
    [['pf-menu-changes-group', 'pf-menu-changes-group', 'pf-menu-changes-actions'], ['pf-menu-changes-head', 'pf-menu-changes-lines'],
      ['triage off in Codex; still in Claude Code (through issue-tracker)', 's01, s02, s03 and 31 more'], ['s01', 's02', 's03'], 0, ['Switch to Focused coding', 'Open in Profiles…']]);
    findById(statusNode, 'status-profile')!.click();

    // A name is never cut (it wraps inside itself); what sits under a list doesn't shrink.
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const rule = (selector: string) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    assert.deepEqual([/text-overflow|nowrap/.test(rule('.pf-menu-change-name')), /overflow-wrap:\s*anywhere/.test(rule('.pf-menu-change-item')), /flex:\s*none/.test(rule('.pf-menu-changes-more'))],
      [false, true, true]);
  } finally {
    setRenderer(() => {});
  }
});

test('The menu’s expanded row shows a line’s first three names and "and N more" past four, Still loads naming those that load in one place on its line, then where', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    // Focused coding, Pi unticked: bench-runner turns on, o01 to o22 turn off (o01 to o06 still load from the shared folder in
    // Codex), r01 to r50 stay on and leave Pi.
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const libItem = (key: string, on: boolean) => ({ key, name: key, description: '', on, hash: 'h', versions: [], except: [], applied: { 'claude-cli': 'h', 'pi-cli': 'h' }, own: {} });
    const keys = (lead: string, count: number) => Array.from({ length: count }, (_, at) => `${lead}${String(at + 1).padStart(2, '0')}`);
    const off = keys('o', 22), out = keys('r', 50);
    const shared = (key: string) => ({ key, name: key, description: '', on: true, except: [], cannot: {}, edited: [], copies: { 'claude-cli': { hash: 'h' }, 'pi-cli': { hash: 'h' } },
      loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: `~/.agents/skills/${key}` } } });
    const library = Object.fromEntries([['bench-runner', libItem('bench-runner', false)], ...[...off, ...out].map(key => [key, libItem(key, true)])]);
    const kind = (lib: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library: lib, gate: { state: 'ready' }, notices: [] });
    app.home = { home: '/home-menu-four-a-group', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(library, off.slice(0, 6).map(shared)), mcp: kind({}), agents: kind({}), pluginItems: [],
      profiles: { profiles: [
        { id: 'everyday', name: 'Everyday', items: [...off, ...out].map(key => `skill:${key}`), switchesPluginItems: true },
        { id: 'focused', name: 'Focused coding', items: ['skill:bench-runner', ...out.map(key => `skill:${key}`)], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} },
      ], plugins: [] } } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findNode(findById(statusNode, 'status-profile-focused')!, el => el.classList.contains('pf-menu-preview'))), 'Turns on 1 · Still loads 6 · Turns off 16 · Out of Pi 50');
    findById(statusNode, 'status-profile-more-focused')!.click();
    const groups = all(findById(statusNode, 'status-profile-changes-focused')!, el => el.classList.contains('pf-menu-changes-group'));
    assert.deepEqual(groups.map(group => [textOf(findNode(group, el => el.classList.contains('pf-menu-changes-head'))), all(group, el => el.classList.contains('pf-menu-changes-line')).map(textOf)]), [
      ['Turns on', ['bench-runner']],
      // The six that load in one place: one line, three names and how many more, then where they go off and still load (how too, all one way).
      ['Still loads', ['o01, o02, o03 and 3 more off in Claude Code and Pi; still in Codex (shared skills folder)']],
      ['Turns off', ['o07, o08, o09 and 13 more']],
      ['Out of Pi', ['r01, r02, r03 and 47 more']],
    ]);
    findById(statusNode, 'status-profile')!.click();
  } finally {
    setRenderer(() => {});
  }
});

// ---------- A switch's groups: the header's count links, Changes' four groups, the status bar's expanded row ----------
// Walk 21's Focused coding in small: Everyday (every item of his but bench-runner, issue-tracker's two) is in use; Focused coding,
// Pi unticked, turns bench-runner on, s1 and s2 off where Central Knot writes them while Codex still reads them from the shared
// skills folder, issue-tracker's triage off in Codex while Claude Code keeps it on with its plugin, o01 to o05 off, and takes keep out of Pi.

const walkTriage = 'plugin:skill:issue-tracker@team/triage', walkTracker = 'plugin:mcp:issue-tracker@team/tracker-api';
function walkHome({ off = ['o01', 'o02', 'o03', 'o04', 'o05'], shared = ['s1', 's2'], on = {}, except = {}, gone = [], last, extra = [] }: { off?: string[]; shared?: string[]; on?: Record<string, boolean>; except?: Record<string, HarnessId[]>; gone?: string[]; last?: string; extra?: Profile[] } = {}): HomeView {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
  const libItem = (key: string) => ({ key, name: key, description: '', on: on[key] ?? key !== 'bench-runner', hash: 'h', versions: [], except: except[key] ?? [],
    applied: shared.includes(key) ? { 'claude-cli': 'h', 'pi-cli': 'h' } : {}, own: {} });
  // Central Knot's copies in Claude Code and Pi, but where his was removed by hand there (`gone`: Claude Code's); Codex reads the shared folder's.
  const sharedRow = (key: string) => ({ key, name: key, description: '', on: true, except: [], cannot: {}, edited: [],
    copies: { ...(gone.includes(key) ? {} : { 'claude-cli': { hash: 'h' } }), 'pi-cli': { hash: 'h' } },
    loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: `~/.agents/skills/${key}` } } });
  const mine = ['keep', 'bench-runner', ...off, ...shared];
  const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
  const kit = (tool: HarnessId): InstalledPlugin => ({ tool, plugin: 'issue-tracker', marketName: 'team', listed: true,
    items: [{ kind: 'skill', name: 'triage', description: '' }, ...(tool === 'claude-cli' ? [{ kind: 'mcp' as const, name: 'tracker-api', description: '' }] : [])] });
  return { home: '/home-walk-focused', label: 'Home', mode: 'custom',
    sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
    skills: kind(Object.fromEntries(mine.map(key => [key, libItem(key)])), shared.map(sharedRow)), mcp: kind({}), agents: kind({}), pluginItems: [kit('claude-cli'), kit('codex-cli')],
    profiles: { profiles: [
      { id: 'everyday', name: 'Everyday', items: [...mine.filter(key => key !== 'bench-runner').map(key => `skill:${key}`), walkTriage, walkTracker], switchesPluginItems: true },
      { id: 'focused', name: 'Focused coding', items: ['skill:keep', 'skill:bench-runner', walkTracker], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} },
      ...extra,
    ], plugins: [], ...(last ? { last } : {}) } } as unknown as HomeView;
}
const walkActive = () => (document.activeElement as unknown as FakeNode)?.attrs?.id;
/** Changes' group heads as drawn: each one's id, title and count. */
const walkHeads = () => all(tableNow(), el => el.classList.contains('pf-section')).map(el => [el.attrs.id,
  textOf(findNode(el, c => /^pf-change-title-/.test(c.attrs?.id ?? ''))), textOf(findNode(el, c => c.classList.contains('pf-section-count')))]);

test('The header’s count links: one a group with rows, in order, its head and count; Still loads and Out of Pi say on hover what they mean; a click goes to its group in Changes, from All too, Out of Pi opening its fold; none in use or held', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const link = (key: string) => findById(rendered, `profile-count-${key}`);
  try {
    app.home = walkHome();
    app.page = 'profiles';
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const preview = findById(rendered, 'profile-preview')!;
    assert.deepEqual([preview.attrs.role, preview.attrs['aria-label'], previewLinks(), ['on', 'still', 'off', 'retooled'].map(key => [textOf(link(key)), link(key)?.attrs.title ?? '']),
      !!findById(rendered, 'profile-preview-info'), textOf(findById(rendered, 'profile-changes')), findById(rendered, 'profile-changes')?.attrs.title],
    ['group', 'What switching changes', ['Turns on 1', 'Still loads 3', 'Turns off 5', 'Out of Pi 1'], [['Turns on 1', ''],
      ['Still loads 3', 'Switching turns these off where Central Knot writes them; each still loads in the tools named beside it.'], ['Turns off 5', ''],
      ['Out of Pi 1', 'Switching takes this one out of Pi; it stays on in your other tools.']], false, 'Changes', undefined]);
    // It opened on Changes: a click puts focus on its group's title.
    link('still')!.click();
    assert.equal(walkActive(), 'pf-change-title-still');
    // From All, a click opens Changes at that group.
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(findNode(rendered, el => el.classList.contains('pf-changes')), undefined);
    link('off')!.click();
    assert.deepEqual([!!findNode(rendered, el => el.classList.contains('pf-changes')), walkActive()], [true, 'pf-change-title-off']);
    // Out of Pi opens its fold, closed until then.
    assert.deepEqual([findById(rendered, 'pf-change-title-retooled')?.attrs['aria-expanded'], !!findNode(tableNow(), el => el.dataset?.item === 'skill:keep')], ['false', false]);
    link('retooled')!.click();
    assert.deepEqual([findById(rendered, 'pf-change-title-retooled')?.attrs['aria-expanded'], walkActive(), !!findNode(tableNow(), el => el.dataset?.item === 'skill:keep')], ['true', 'pf-change-title-retooled', true]);
    // While Find hides a group, its link clears Find and goes to it.
    (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'o0' } });
    link('still')!.click();
    assert.deepEqual([(findById(rendered, 'profile-find') as unknown as { attrs: { value?: string } })?.attrs.value ?? '', walkActive()], ['', 'pf-change-title-still']);
    // After a Refresh leaves o01 as No change, Find narrowed to it shows Turns off's head over that row alone: its link lands on a
    // row it counts, so it clears Find.
    app.home = walkHome({ on: { o01: false } });
    rendered = profilesPage() as unknown as FakeNode;
    (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'o01' } });
    assert.deepEqual([textOf(findById(rendered, 'pf-change-off')), Object.keys(cellsNow())], ['Turns off0', ['skill:o01']]);
    link('off')!.click();
    assert.deepEqual([(findById(rendered, 'profile-find') as unknown as { attrs: { value?: string } })?.attrs.value ?? '', walkActive(), Object.keys(cellsNow()).includes('skill:o02')], ['', 'pf-change-title-off', true]);
    // For a Still loads row: s1 turned off by hand while its shared copy remains keeps it in Still loads (muted, no off claim);
    // once its surviving shared copy is removed too, Refresh marks it No change with no › disclosure and Still loads' link clears Find.
    app.home = walkHome({ on: { o01: false, s1: false } });
    rendered = profilesPage() as unknown as FakeNode;
    (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 's1' } });
    assert.deepEqual([textOf(findById(rendered, 'pf-change-still')), cellsNow(), cellOf('skill:s1')?.classList.contains('pf-state-moves'), !!findById(rendered, 'pf-tools-skill:s1')],
      ['Still loads1· in Codex, from the shared skills folder', { 'skill:s1': '' }, false, true]);
    app.home = walkHome({ off: ['o01', 'o02', 'o03', 'o04', 'o05', 's1'], on: { o01: false, s1: false }, shared: ['s2'] });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findById(rendered, 'pf-change-still')), cellsNow(), !!findById(rendered, 'pf-tools-skill:s1')], ['Still loads0', { 'skill:s1': 'No change' }, false]);
    link('still')!.click();
    assert.deepEqual([(findById(rendered, 'profile-find') as unknown as { attrs: { value?: string } })?.attrs.value ?? '', walkActive()], ['', 'pf-change-title-still']);
    // Where Still loads' rows all go off and still load in one place, its hover says that place.
    app.home = walkHome({ extra: [{ id: 'shared', name: 'Shared', items: ['skill:keep', 'skill:o01', 'skill:o02', 'skill:o03', 'skill:o04', 'skill:o05', walkTriage, walkTracker], switchesPluginItems: true }] });
    profileState.open = 'shared';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(link('still')?.attrs.title, 'Switching turns these off in Claude Code and Pi; still in Codex (shared skills folder).');
    // An item the switch takes out of the last tool it was in stays on in none: the hover ends after the tools it leaves.
    app.home = walkHome({ except: { keep: ['claude-cli', 'codex-cli'] }, extra: [{ id: 'lone', name: 'Lone', items: ['skill:keep'], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: { 'skill:keep': ['claude-cli', 'codex-cli'] } }] });
    profileState.open = 'lone';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(link('retooled')), link('retooled')?.attrs.title], ['Out of Pi 1', 'Switching takes this one out of Pi.']);
    // In use, no links.
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([link('on'), link('off'), !!findNode(rendered, el => el.classList.contains('profile-in-use'))], [undefined, undefined, true]);
    // Held by a plugin off in a tool: no links either.
    app.home = homeWith([['codex-cli', { off: true }]]);
    profileState.open = 'work';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([link('on'), link('off'), textOf(findById(rendered, 'profile-preview')).startsWith('Can’t switch')], [undefined, undefined, true]);
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Changes groups: Turns on, Still loads, Turns off, then the tools-only fold, each head with its id and the count of rows that change as it says; Still loads cells say where, a plugin’s own without its plugin, one shared place in the head; no note under a still row’s name', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const notes = (id: string) => all(findNode(tableNow(), el => el.dataset?.item === id), el => el.classList.contains('pf-note')).map(textOf);
  const cellTitle = (id: string) => findNode(findNode(tableNow(), el => el.dataset?.item === id), el => el.classList.contains('pf-state'))?.attrs.title;
  try {
    app.home = walkHome();
    app.page = 'profiles';
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(walkHeads(), [['pf-change-on', 'Turns on', '1'], ['pf-change-still', 'Still loads', '3'], ['pf-change-off', 'Turns off', '5'], ['pf-change-retooled', 'Out of Pi', '1']]);
    assert.deepEqual([cellsNow()['skill:s1'], cellsNow()[walkTriage], cellTitle('skill:s1'), cellTitle(walkTriage), notes('skill:s1'), notes(walkTriage)],
      ['in Codex, from the shared skills folder', 'in Claude Code', 's1 still loads from the shared skills folder, in Codex.', 'triage stays on in Claude Code through issue-tracker.', [], []],
      'no note says where it still loads again, nor that triage comes on in Claude Code with tracker-api (its tag and place say it)');
    // The fold: closed, opened by its head, shut again.
    const fold = () => findById(rendered, 'pf-change-title-retooled')!;
    assert.deepEqual([fold().tag, fold().attrs['aria-expanded'], cellsNow()['skill:keep']], ['button', 'false', undefined]);
    fold().click();
    assert.deepEqual([fold().attrs['aria-expanded'], fold().attrs['aria-controls'], cellsNow()['skill:keep']], ['true', 'pf-change-rows-retooled', '']);
    fold().click();
    // Open while Find has text and a row in it matches.
    (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void }).oninput?.({ target: { value: 'keep' } });
    assert.deepEqual([fold().attrs['aria-expanded'], cellsNow()['skill:keep']], ['true', '']);
    (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void }).oninput?.({ target: { value: '' } });
    // A Refresh after o01 was turned off by hand: its row stays, reads No change, and its head no longer counts it.
    app.home = walkHome({ on: { o01: false } });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([walkHeads()[2], cellsNow()['skill:o01'], textOf(findById(rendered, 'profile-count-off'))], [['pf-change-off', 'Turns off', '4'], 'No change', 'Turns off 4']);
    // A Refresh that finds o02 now read from the shared folder in Codex too moves its row from Turns off to Still loads, so its link reaches it.
    app.home = walkHome({ on: { o01: false }, shared: ['s1', 's2', 'o02'] });
    rendered = profilesPage() as unknown as FakeNode;
    // o01, held as No change, goes last in its group.
    assert.deepEqual([walkHeads().map(head => head[2]), Object.keys(cellsNow()), cellsNow()['skill:o02']], [['1', '4', '3', '1'],
      ['skill:bench-runner', 'skill:s1', 'skill:s2', walkTriage, 'skill:o02', 'skill:o03', 'skill:o04', 'skill:o05', 'skill:o01'], 'in Codex, from the shared skills folder']);
    // Where every row under Still loads goes off and loads in one place, the head says both and the cells are blank.
    app.home = walkHome({ extra: [{ id: 'shared', name: 'Shared', items: ['skill:keep', 'skill:o01', 'skill:o02', 'skill:o03', 'skill:o04', 'skill:o05', walkTriage, walkTracker], switchesPluginItems: true }] });
    profileState.open = 'shared';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    const still = findById(rendered, 'pf-change-still')!;
    assert.deepEqual([textOf(still), cellsNow()['skill:s1'], cellsNow()['skill:s2']], ['Still loads2· off in Claude Code and Pi; still in Codex (shared skills folder)', '', '']);
    // Their Claude Code copies removed by hand (with Automatic sync off): the switch takes them from Pi alone, and says only that.
    app.home = walkHome({ gone: ['s1', 's2'], extra: [{ id: 'shared', name: 'Shared', items: ['skill:keep', 'skill:o01', 'skill:o02', 'skill:o03', 'skill:o04', 'skill:o05', walkTriage, walkTracker], switchesPluginItems: true }] });
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual([textOf(findById(rendered, 'pf-change-still')), findById(rendered, 'profile-count-still')?.attrs.title],
      ['Still loads2· off in Pi; still in Codex (shared skills folder)', 'Switching turns these off in Pi; still in Codex (shared skills folder).']);
    // After the switch their copies are gone, so where it took them from can't be read back: the result says where they are not.
    const { switchDid } = await import('../src/profileplan.ts');
    assert.equal(switchDid({ toName: 'Shared', on: [], off: [{ id: 'skill:s1', name: 's1' }, { id: 'skill:s2', name: 's2' }] }, walkHome({ on: { s1: false, s2: false }, gone: ['s1', 's2'] })),
      '2 items turned off, not in Claude Code and Pi; still in Codex (shared skills folder)');
  } finally {
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('The status bar menu: a closed row counts the groups, its title is the card; an expanded row has one labelled line a group, no counts and no card per name, four names or three and "and N more", and Still loads one line a place', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  const linesOf = (id: string) => all(findById(statusNode, `status-profile-changes-${id}`)!, el => el.classList.contains('pf-menu-changes-group')).map(group => [
    textOf(findNode(group, el => el.classList.contains('pf-menu-changes-head'))),
    all(group, el => el.classList.contains('pf-menu-changes-line')).map(textOf)]);
  try {
    app.home = walkHome();
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    const row = findById(statusNode, 'status-profile-focused')!;
    assert.deepEqual([textOf(findNode(row, el => el.classList.contains('pf-menu-preview'))), row.attrs.title],
      ['Turns on 1 · Still loads 3 · Turns off 5 · Out of Pi 1', 'Focused coding · Switching turns 1 item on and 5 off; 3 still load across Claude Code and Codex. 1 item out of Pi']);
    findById(statusNode, 'status-profile-more-focused')!.click();
    assert.deepEqual(linesOf('focused'), [
      ['Turns on', ['bench-runner']],
      ['Still loads', ['s1 and s2 off in Claude Code and Pi; still in Codex (shared skills folder)', 'triage off in Codex; still in Claude Code (through issue-tracker)']],
      ['Turns off', ['o01, o02, o03 and 2 more']],
      ['Out of Pi', ['keep']]]);
    assert.equal(textOf(findById(statusNode, 'status-profile-changes-switch-focused')), 'Switch to Focused coding');
    assert.deepEqual([all(statusNode, el => el.classList.contains('pf-menu-changes-count')).length, all(statusNode, el => el.classList.contains('pf-menu-change-kept')).length,
      findNode(statusNode, el => el.classList.contains('pf-menu-change-name') && textOf(el) === 's1')?.attrs.title], [0, 0, 's1 still loads from the shared skills folder, in Codex.']);
    findById(statusNode, 'status-profile')!.click();
    // Four turn off: all four named.
    app.home = walkHome({ off: ['o01', 'o02', 'o03', 'o04'] });
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-focused')!.click();
    assert.deepEqual(linesOf('focused')[2], ['Turns off', ['o01, o02, o03 and o04']]);
    findById(statusNode, 'status-profile')!.click();
    // A long name: the row above names it, so its Switch reads as the page's does.
    const long = 'Incident response and on-call handover';
    app.home = walkHome({ extra: [{ id: 'long', name: long, items: ['skill:keep', 'skill:bench-runner', walkTracker], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} }] });
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-long')!.click();
    assert.equal(textOf(findById(statusNode, 'status-profile-changes-switch-long')), 'Switch to this profile');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    setRenderer(() => {});
  }
});

test('Still loads in the expanded menu: up to four places, then three and "and N more" counting the items in the rest, its (?) saying how many still load and where', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    // Five of his still load, each by its own way in its own tool: five places.
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
    const keys = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const libItem = (key: string) => ({ key, name: key, description: '', on: true, hash: 'h', versions: [], except: [], applied: Object.fromEntries(tools.map(tool => [tool, 'h'])), own: {} });
    const facts = (key: string, at: number) => ({ key, name: key, description: '', on: true, except: [], cannot: {}, edited: [],
      copies: Object.fromEntries(tools.filter((_, other) => other !== at).map(tool => [tool, { hash: 'h' }])),
      loads: { [tools[at]!]: { root: '~/.agents/skills' } }, takeOver: { [tools[at]!]: { kind: 'shared', path: `~/.agents/skills/${key}` } } });
    const kind = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    app.home = { home: '/home-five-places', label: 'Home', mode: 'custom', sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kind(Object.fromEntries(['keep', ...keys].map(key => [key, libItem(key)])), keys.map(facts)), mcp: kind({}), agents: kind({}), pluginItems: [],
      profiles: { profiles: [{ id: 'all', name: 'All', items: ['keep', ...keys].map(key => `skill:${key}`), switchesPluginItems: true }, { id: 'quiet', name: 'Quiet', items: ['skill:keep'], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    findById(statusNode, 'status-profile-more-quiet')!.click();
    const group = all(findById(statusNode, 'status-profile-changes-quiet')!, el => el.classList.contains('pf-menu-changes-group'))[0]!;
    const more = findNode(group, el => el.classList.contains('pf-menu-changes-more'));
    const words = (node: FakeNode | undefined) => (node?.children ?? []).filter((kid): kid is string => typeof kid === 'string').join('');
    assert.deepEqual([all(group, el => el.classList.contains('pf-menu-changes-line')).map(textOf), words(more), !!findById(more, 'status-profile-kept-quiet-more'), textOf(findById(statusNode, 'status-profile-kept-quiet-more-card'))],
      [['p1 off in Copilot CLI, Codex, Pi and OpenCode; still in Claude Code (shared skills folder)', 'p2 off in Claude Code, Codex, Pi and OpenCode; still in Copilot CLI (shared skills folder)',
        'p3 off in Claude Code, Copilot CLI, Pi and OpenCode; still in Codex (shared skills folder)'], 'and 2 more', true,
        '2 still load from the shared skills folder, across Pi and OpenCode.']);
    findById(statusNode, 'status-profile')!.click();
  } finally {
    setRenderer(() => {});
  }
});

test('A changed profile’s Apply row names what it turns where four or fewer rows change', async () => {
  const { setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => (rendered = statusNode = profileStatus() as unknown as FakeNode);
  setRenderer(() => { drawStatus(); });
  try {
    // Everyday was last switched to; o01 was turned off by hand since: Apply turns it back on.
    app.home = walkHome({ on: { o01: false }, last: 'everyday' });
    drawStatus();
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findById(statusNode, 'status-profile-switch-back-preview')), 'Turns on o01');
    findById(statusNode, 'status-profile')!.click();
  } finally {
    setRenderer(() => {});
  }
});

// ---------- The frame and the rows: two header rows, the profile's Tools first in All, rows at rest and opened (›), heads with
// their jumps, Found last, Claude Code's whole plugins a group in Changes, the in-use badge, and a save with no band ----------

const rowA = () => findNode(rendered, el => el.classList.contains('profile-row-a'));
const rowC = () => findNode(rendered, el => el.classList.contains('profile-row-c'));
const ids = (node: unknown) => all(node, el => !!el.attrs?.id).map(el => el.attrs.id);
const rowOf = (id: string) => findNode(rendered, el => el.dataset?.item === id && el.classList.contains('pf-row'));
const cellOf = (id: string) => findNode(rowOf(id), el => el.classList.contains('pf-state'));
const pressOn = (id: string) => (findById(rendered, id) as unknown as { onchange: (e: unknown) => void }).onchange({ target: {} });
const settled = () => new Promise(done => setImmediate(done));
/** walkHome with a found skill, stray, in Pi that Central Knot doesn't hold. */
function walkFound(options: Parameters<typeof walkHome>[0] = {}) {
  const home = walkHome(options);
  (home.skills.items as unknown[]).push({ key: 'stray', name: 'stray', description: 'Found in Pi', on: true, except: [], cannot: {}, edited: [], copies: { 'pi-cli': { hash: 'h' } },
    takeInAnswers: { click: { take: 'pi-cli' }, rule: { take: 'pi-cli' } } });
  return home;
}

test('Two header rows: the profile, its badge or changed word, Switch and More; then Changes | All drawn as the Library’s segments, the counts and Find, with no Find bar, Tools chip or strip', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkHome();
    app.page = 'profiles';
    profileState.changes = undefined;
    openFromList('focused');
    assert.deepEqual([textOf(findNode(rowA(), el => el.tag === 'h2')), ids(rowA()).filter(id => /^profile-(switch|more)$/.test(id))], ['Focused coding', ['profile-switch', 'profile-more']]);
    const seg = findNode(rowC(), el => el.classList.contains('kind-switch'))!;
    const changes = findById(seg, 'profile-changes')!, allItems = findById(seg, 'profile-all-items')!;
    assert.deepEqual([changes.classList.contains('kind-seg'), changes.classList.contains('kind-seg-on'), changes.attrs['aria-pressed'], textOf(changes), !!findNode(changes, el => el.classList.contains('kind-seg-count')),
      allItems.attrs['aria-pressed'], textOf(findNode(allItems, el => el.classList.contains('kind-seg-label'))), textOf(findNode(allItems, el => el.classList.contains('kind-seg-count')))],
    [true, true, 'true', 'Changes', false, 'false', 'All', '11']);
    assert.deepEqual([!!findById(rowC(), 'profile-preview'), !!findById(rowC(), 'profile-find')], [true, true]);
    for (const gone of ['pf-find-bar', 'pf-view-switch', 'pf-view-seg']) assert.equal(findNode(rendered, el => el.classList.contains(gone)), undefined, gone);
    for (const gone of ['profile-tools-toggle', 'pf-tools-panel']) assert.equal(findById(rendered, gone), undefined, gone);
    // Renaming and deleting keep their places in Row A.
    profileState.renaming = 'focused';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rowA(), 'profile-name'), textOf(rowA()).includes('Enter to save · Esc to cancel')], [true, true]);
    profileState.renaming = undefined;
    profileState.confirmDelete = 'focused';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(rowA()).includes('Delete Focused coding? No item changes.'), !!findById(rowA(), 'profile-delete-confirm')], [true, true]);
    profileState.confirmDelete = undefined;
    // An empty profile's band and an older profile's opt-in sit below the header, in Changes as in All.
    app.home = walkHome({ extra: [{ id: 'new', name: 'New profile', items: [], switchesPluginItems: false }] });
    profileState.open = 'new';
    rendered = profilesPage() as unknown as FakeNode;
    const header = findNode(rendered, el => el.classList.contains('profile-header'));
    assert.deepEqual([!!findById(rendered, 'profile-from-now'), !!findById(header, 'profile-from-now'), !!findById(rendered, 'profile-choose-plugins'), !!findById(header, 'profile-choose-plugins')], [true, false, true, false]);
    app.home = walkHome({ extra: [{ id: 'old', name: 'Older', items: ['skill:keep'], switchesPluginItems: false }] });
    profileState.open = 'old';
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')?.click();
    assert.deepEqual([!!profileState.changes, !!findById(rendered, 'profile-choose-plugins')], [true, true], 'the opt-in stays one click from Changes');
    // Held: Row A holds the way past in Switch’s place; Row C says why.
    app.home = homeWith([['codex-cli', { off: true }]]);
    profileState.open = 'work';
    resetMarket();
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([ids(rowA()).includes('profile-open-plugin'), textOf(findById(rowC(), 'profile-preview'))], [true, 'Can’t switch · alpha is off in Codex']);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; profileState.renaming = undefined; profileState.confirmDelete = undefined; }
});

test('All’s first row is the profile’s Tools: a box a managed tool that saves at once, its (?) saying how; not in Changes; a tool left out is named nowhere on a row', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkHome();
    app.page = 'profiles';
    profileState.changes = undefined;
    openFromList('focused');
    assert.equal(findById(rendered, 'pf-tools-row'), undefined, 'not in Changes');
    findById(rendered, 'profile-all-items')!.click();
    const scroll = findById(rendered, 'profile-scroll')!, row = findById(rendered, 'pf-tools-row')!;
    assert.deepEqual([(scroll.children.find(child => typeof child === 'object') as FakeNode | undefined)?.attrs?.id, row.attrs.role, row.attrs['aria-label']], ['pf-tools-row', 'group', 'Tools for Focused coding']);
    const boxes = all(row, el => el.tag === 'input').map(el => [el.attrs.id, (el as unknown as { checked?: boolean }).checked === true]);
    assert.deepEqual(boxes, [['pf-tool-claude-cli', true], ['pf-tool-codex-cli', true], ['pf-tool-pi-cli', false]]);
    assert.equal(findById(row, 'pf-tool-pi-cli')?.attrs['aria-description'], 'Switching to Focused coding keeps your items out of Pi. Click to put Pi in.');
    assert.equal(textOf(findById(rendered, 'profile-tools-info-card')),
      'Ticks save to Focused coding at once; your tools change when you switch to it. Switching keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.');
    // Pi left out: Row C’s link says it once; no row of All says it; bench-runner only turns on.
    assert.equal(textOf(findById(rendered, 'profile-count-retooled')), 'Out of Pi 1');
    assert.deepEqual([textOf(cellOf('skill:keep')), textOf(cellOf('skill:bench-runner'))], ['', 'Turns on']);
    savedProfiles = [];
    app.outcome = undefined;
    pressOn('pf-tool-codex-cli');
    await settled();
    assert.deepEqual([savedProfiles, app.outcome], [[{ id: 'focused', tools: ['claude-cli'] }], undefined], 'saved at once, with no band');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('A row at rest: its box, name (its description on hover), file mark and tag, one cell and ›; no description line, Tools button or dash; a note without a press waits in the opened row', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = { ...toolsHome(), home: '/home-w22-rest' };
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    for (const gone of ['pf-desc', 'pf-tools-toggle', 'pf-tools-none']) assert.equal(findNode(rendered, el => el.classList.contains(gone)), undefined, gone);
    assert.equal(findNode(rowOf('skill:notes'), el => el.classList.contains('pf-name-text'))?.attrs.title, 'Keeps running notes of the session');
    const opener = findById(rendered, 'pf-tools-skill:notes')!;
    assert.deepEqual([opener.tag, opener.classList.contains('row-open'), opener.attrs['aria-label'], opener.attrs['aria-expanded']], ['button', true, 'Show details for notes', 'false']);
    assert.ok(['skill:pager', 'skill:draft'].every(id => findById(rowOf(id), `pf-tools-${id}`)), '› on every row, ticked or not');
    // pager’s own Tools leave it out of Codex, a tool the profile has: said, with who keeps it out on hover.
    assert.deepEqual([textOf(cellOf('skill:pager')), cellOf('skill:pager')?.attrs.title, textOf(cellOf('skill:notes'))], ['Not in Codex', 'Everyday keeps pager out of Codex.', '']);
    // What the switch does wins over it: draft, ticked and left out of Codex, turns on.
    const turning = { ...toolsHome({ items: ['skill:notes', 'skill:pager', 'skill:draft'], out: { 'skill:draft': ['codex-cli'], 'skill:pager': ['codex-cli'] } }), home: '/home-w22-rest' };
    app.home = turning;
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-all-items')?.click();
    assert.deepEqual([textOf(cellOf('skill:draft')), textOf(cellOf('skill:pager'))], ['Turns on, not in Codex', 'Not in Codex']);
    // A plugin off in a tool: the note with its press stays under the name; the one whose press is the header’s waits in the opened row.
    app.home = homeWith([['copilot-cli', { off: true }], ['codex-cli', { off: true }]]);
    profileState.open = 'work';
    putPageData(market.read, viewWith(['copilot-cli', 'codex-cli']));
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-all-items')?.click();
    const notes = () => all(rowOf(triage), el => el.classList.contains('pf-note')).map(textOf);
    assert.deepEqual(notes(), ['Its plugin is off in Codex. Turn on alpha in Codex']);
    findById(rendered, `pf-tools-${triage}`)!.click();
    assert.deepEqual(all(findById(rendered, `pf-row-details-${triage}`), el => el.classList.contains('pf-note')).map(textOf), ['Its plugin is off in Copilot CLI.']);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; resetMarket(); }
});

test('The opened row (›): his ticked item’s description and own tools, his unticked item’s, a plugin’s, a still-loading one’s sentence, a server’s line, one without a description; one open at a time', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const open = (id: string) => { findById(rendered, `pf-tools-${id}`)!.click(); return findById(rendered, `pf-row-details-${id}`); };
  const lines = (node: unknown) => all(node, el => el.classList.contains('pf-details-line')).map(textOf);
  try {
    const home = { ...toolsHome(), home: '/home-w22-opened' };
    home.mcp = { ...home.mcp, library: { docs: { key: 'docs', name: 'docs', description: '', on: false, hash: 'h', versions: [], except: [], applied: {}, own: {} } },
      items: [{ key: 'docs', name: 'docs', description: 'HTTP · https://docs.example/mcp', copies: {}, on: false, except: [], cannot: {}, edited: [] }] } as HomeView['mcp'];
    app.home = home;
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const notes = open('skill:notes')!;
    assert.deepEqual([findById(rendered, 'pf-tools-skill:notes')?.attrs['aria-expanded'], findById(rendered, 'pf-tools-skill:notes')?.attrs['aria-controls'], findById(rendered, 'pf-tools-skill:notes')?.attrs['aria-label'],
      lines(notes), findById(notes, 'pf-tools-list-skill:notes')?.attrs['aria-label'], all(findById(notes, 'pf-tools-list-skill:notes'), el => el.tag === 'input').map(el => el.attrs.id)],
    ['true', 'pf-row-details-skill:notes', 'Hide details for notes', ['Keeps running notes of the session'], 'Tools for notes',
      ['pf-tool-skill:notes-claude-cli', 'pf-tool-skill:notes-codex-cli', 'pf-tool-skill:notes-pi-cli']]);
    const pager = open('skill:pager')!;
    assert.deepEqual([findById(rendered, 'pf-row-details-skill:notes'), lines(pager), !!findById(pager, 'pf-tools-list-skill:pager')], [undefined, [], true], 'one open at a time; no description, only its tools');
    assert.deepEqual(lines(open('skill:draft')), ['Tick it to choose its tools.']);
    assert.deepEqual(lines(open('mcp:docs')), ['HTTP · https://docs.example/mcp', 'Tick it to choose its tools.']);
    // A plugin’s item; a still-loading one says where, as its row’s hover does.
    app.home = walkHome();
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-all-items')!.click();
    assert.deepEqual(lines(open(walkTracker)), ['Its tools follow issue-tracker.']);
    const s1 = lines(open('skill:s1'));
    assert.deepEqual([s1, s1[0]?.startsWith('s1 still loads')], [[cellOf('skill:s1')?.attrs.title], true]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Kind heads carry the jumps: each names the other kinds shown and Found, a press goes there and focuses its title; Found’s opens it', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const jumps = (kind: string) => all(findById(rendered, `pf-section-${kind}`), el => el.classList.contains('section-jump-link')).map(el => [el.dataset.jump, textOf(el)]);
  try {
    app.home = walkFound();
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([jumps('skill'), jumps('mcp')], [[['mcp', 'MCP servers'], ['found', 'Found 1']], [['skill', 'Skills'], ['found', 'Found 1']]]);
    assert.equal(textOf(findNode(findById(rendered, 'pf-section-skill'), el => el.classList.contains('section-jump-lead'))), 'Jump to:');
    assert.equal(all(rendered, el => /^pf-jump-/.test(el.attrs?.id ?? '')).length, 0, 'no ids: every head carries them');
    findNode(findById(rendered, 'pf-section-skill'), el => el.dataset?.jump === 'mcp')!.click();
    assert.equal(walkActive(), 'pf-section-title-mcp');
    assert.equal(findById(rendered, 'pf-found')?.hasAttribute('open'), false);
    findNode(findById(rendered, 'pf-section-mcp'), el => el.dataset?.jump === 'found')!.click();
    assert.deepEqual([findById(rendered, 'pf-found')?.hasAttribute('open'), walkActive()], [true, 'pf-found-toggle']);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Found is All’s last section: Found, not added N, its (?) saying what Add does and when the profile turns them off; in Changes while Find matches one', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkFound();
    app.page = 'profiles';
    profileState.changes = undefined;
    openFromList('focused');
    assert.equal(findById(rendered, 'pf-found'), undefined, 'Changes without Find');
    findById(rendered, 'profile-all-items')!.click();
    const scroll = findById(rendered, 'profile-scroll')!, kids = scroll.children.filter(child => typeof child === 'object' && child) as FakeNode[];
    assert.deepEqual(kids.map(child => child.attrs?.id ?? child.className.split(' ')[0]), ['pf-tools-row', 'pf-table', 'pf-found-section']);
    assert.deepEqual([textOf(findById(rendered, 'pf-found-toggle')), textOf(findById(rendered, 'pf-found-info-card')), findNode(rendered, el => el.classList.contains('pf-found-note'))],
      ['Found, not added 1', 'Add turns an item on at once in every managed tool that can take it. Switching to Focused coding turns off items it leaves unticked.', undefined]);
    // In Changes, while Find matches it.
    findById(rendered, 'profile-changes')!.click();
    (findById(rendered, 'profile-find') as unknown as { oninput: (e: unknown) => void }).oninput({ target: { value: 'stray' } });
    assert.deepEqual([!!profileState.changes, textOf(findById(rendered, 'pf-found-toggle'))], [true, 'Found, not added 1']);
    // Read-only: no card promising what Add does.
    app.home = { ...walkFound(), sync: { ...walkFound().sync, access: { allowed: false, reason: 'Preview only.' } } } as unknown as HomeView;
    (findById(rendered, 'profile-find') as unknown as { oninput: (e: unknown) => void }).oninput({ target: { value: '' } });
    findById(rendered, 'profile-all-items')?.click();
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!findById(rendered, 'pf-found'), findById(rendered, 'pf-found-info')], [true, undefined]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Claude Code’s whole plugins are a group in Changes: its head, count and rule behind (?), a row a plugin saying what turns with it; none in All; a switch that only turns a plugin whole still opens on it', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const base = homeWith([['claude-cli', {}]]);
    const skills = { ...base.skills, library: { notes: { ...newItem('notes', 'notes'), on: true } } };
    app.home = { ...base, skills, profiles: { profiles: [
      { id: 'in-use', name: 'In use', items: ['skill:notes', triage], switchesPluginItems: true },
      { id: 'turns', name: 'Turns', items: ['skill:notes'], switchesPluginItems: true },
    ], plugins: [] } } as unknown as HomeView;
    app.page = 'profiles';
    profileState.changes = undefined;
    profileState.open = undefined;
    openFromList('in-use');
    assert.equal(findById(rendered, 'pf-change-whole'), undefined);
    openFromList('turns');
    const head = findById(rendered, 'pf-change-whole')!;
    assert.deepEqual([textOf(findById(head, 'pf-change-title-whole')), textOf(findNode(head, el => el.classList.contains('pf-section-count'))), textOf(findById(rendered, 'profile-claude-info-card')),
      all(rendered, el => !!el.dataset?.whole).map(row => [row.dataset.whole, textOf(findNode(row, el => el.classList.contains('pf-state')))])],
    ['Whole plugins in Claude Code', '1', 'Claude Code takes a plugin whole: it is on there while any of its items is ticked, and off while none is.',
      [['alpha', 'Turns off, with its 1 skill and everything else it brings there']]]);
    assert.deepEqual([walkHeads().map(([id]) => id), findById(rendered, 'profile-count-whole'), findById(rendered, 'profile-claude')], [['pf-change-off', 'pf-change-whole'], undefined, undefined]);
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(findById(rendered, 'pf-change-whole'), undefined, 'not in All');
    // Only a plugin turns, whole: Changes is offered, opens on its group, and a Refresh keeps it.
    const onlyServer = homeWith([['claude-cli', { items: [{ kind: 'mcp', name: 'tracker', description: '' }], serversOff: ['tracker'] } as Partial<InstalledPlugin>]]);
    app.home = { ...onlyServer, skills, profiles: { profiles: [{ id: 'turns', name: 'Turns', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
    profileState.open = undefined;
    openFromList('turns');
    assert.deepEqual([!!profileState.changes, !!findById(rendered, 'profile-changes'), walkHeads().map(([id]) => id)], [true, true, ['pf-change-whole']]);
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!profileState.changes, walkHeads().map(([id]) => id), findNode(rendered, el => el.classList.contains('pf-none'))], [true, ['pf-change-whole'], undefined]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

/** Opens profile `id` as the picker does (the default view: Changes where a switch lists something or turns a plugin whole). */
function openFromList(id: string) {
  rendered = profilesPage() as unknown as FakeNode;
  (findById(rendered, 'profile-picker') as unknown as { onchange: (e: unknown) => void }).onchange({ target: { value: id } });
  rendered = profilesPage() as unknown as FakeNode;
}

test('In use: Row A wears the list’s badge; Row C says Still loads N with its (?), or nothing', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkHome();
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const badge = findNode(rowA(), el => el.classList.contains('profile-in-use'));
    assert.deepEqual([textOf(badge), badge?.attrs.title, findById(rendered, 'profile-preview'), findById(rendered, 'profile-changes')],
      ['In use', 'Everyday is in use: what it has is on, and every other item is off wherever it can be switched', undefined, undefined]);
    // bench-runner, left out, still loads from the shared skills folder in Codex.
    const loads = walkHome();
    (loads.skills.items as { key: string }[]).push({ key: 'bench-runner', name: 'bench-runner', description: '', on: false, except: [], cannot: {}, edited: [], copies: {},
      loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: '~/.agents/skills/bench-runner' } } } as unknown as { key: string });
    app.home = loads;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findById(rowC(), 'profile-preview')), textOf(findById(rendered, 'profile-preview-info-card'))], ['Still loads 1', 'bench-runner still loads from the shared skills folder, in Codex.']);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('A save no longer raises a band: a tick that ends the profile’s use and a save that fills in older profiles are said in the status bar; an opt-in keeps its result', async () => {
  const { profileState, saveProfileDef } = await import('../src/app.ts');
  try {
    app.home = toolsHome();
    app.page = 'profiles';
    profileState.open = 'everyday';
    app.outcome = undefined;
    saveReply = () => ({ id: 'everyday', profiles: toolsHome({ items: ['skill:pager', 'skill:gone'] }).profiles });
    await saveProfileDef({ id: 'everyday', items: ['skill:pager', 'skill:gone'] });
    assert.deepEqual([app.outcome, app.said.text, app.said.quiet], [undefined, 'Saved to Everyday. Your tools change when you switch to it.', false]);
    app.home = toolsHome();
    saveReply = () => ({ id: 'everyday', filled: ['Everyday'], profiles: toolsHome({ tools: ['claude-cli', 'pi-cli'] }).profiles });
    await saveProfileDef({ id: 'everyday', tools: ['claude-cli', 'pi-cli'] });
    assert.deepEqual([app.outcome, app.said.text, app.said.quiet], [undefined, 'Saved to Everyday. Your tools change when you switch to it. Other profiles keep their tool choices.', false]);
    // An older profile’s opt-in keeps its own band, even when it fills in the others.
    app.home = toolsHome({ switchesPluginItems: false });
    saveReply = () => ({ id: 'everyday', filled: ['Everyday'], profiles: toolsHome().profiles });
    await saveProfileDef({ id: 'everyday', switchesPluginItems: true }, 'Everyday now switches plugin items for good.', true);
    const told = app.outcome as { band?: boolean; text?: string } | undefined;
    assert.deepEqual([told?.band, told?.text], [true, 'Everyday now switches plugin items for good.']);
    // Any other save stays quiet.
    app.home = toolsHome();
    saveReply = undefined;
    await saveProfileDef({ id: 'everyday', name: 'Everyday' });
    assert.equal(app.said.quiet, true);
  } finally { saveReply = undefined; profileState.open = undefined; app.outcome = undefined; }
});

// ---------- The frame and the rows: left-out tools, in-use still loads, whole-plugin Find, empty profiles ----------

test('A row turning on names the tool the profile’s Tools leave out where no Out of link names it, in Changes and in All', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // Only bench-runner, kept out of Pi by the profile’s Tools: every other item turns off, so no item’s tools alone change and no link says Pi.
    app.home = walkHome({ extra: [{ id: 'bench', name: 'Bench only', items: ['skill:bench-runner'], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} }] });
    app.page = 'profiles';
    profileState.changes = undefined;
    openFromList('bench');
    assert.deepEqual([!!profileState.changes, findById(rendered, 'profile-count-retooled'), textOf(cellOf('skill:bench-runner'))], [true, undefined, 'Turns on, not in Pi']);
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(textOf(cellOf('skill:bench-runner')), 'Turns on, not in Pi');
    // Focused coding keeps keep on, out of Pi: its link says Pi, so bench-runner only turns on (blank under Changes’ Turns on head, "Turns on" in All).
    openFromList('focused');
    assert.deepEqual([textOf(findById(rendered, 'profile-count-retooled')), textOf(cellOf('skill:bench-runner'))], ['Out of Pi 1', '']);
    findById(rendered, 'profile-all-items')!.click();
    assert.equal(textOf(cellOf('skill:bench-runner')), 'Turns on');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

/** walkHome with Everyday in use and bench-runner, which it leaves out, still loading from the shared skills folder in Codex. */
function walkLoading() {
  const home = walkHome();
  (home.skills.items as { key: string }[]).push({ key: 'bench-runner', name: 'bench-runner', description: '', on: false, except: [], cannot: {}, edited: [], copies: {},
    loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: '~/.agents/skills/bench-runner' } } } as unknown as { key: string });
  return home;
}

test('In use, a row it leaves out that still loads says where at rest, in Changes’ words; Still loads N goes to the first of them, clearing a Find that hides them; an opened plugin row says where it still loads', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkLoading();
    app.page = 'profiles';
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(cellOf('skill:bench-runner')), cellOf('skill:bench-runner')?.attrs.title, textOf(cellOf('skill:keep'))],
      ['Still loads in Codex, from the shared skills folder', 'bench-runner still loads from the shared skills folder, in Codex.', '']);
    const link = findById(rowC(), 'profile-count-still')!;
    assert.deepEqual([link.tag, textOf(link), textOf(findById(rendered, 'profile-preview-info-card'))], ['button', 'Still loads 1', 'bench-runner still loads from the shared skills folder, in Codex.']);
    link.click();
    assert.equal(walkActive(), 'pf-skill:bench-runner');
    (findById(rendered, 'profile-find') as unknown as { oninput: (e: unknown) => void }).oninput({ target: { value: 'keep' } });
    assert.equal(rowOf('skill:bench-runner'), undefined, 'Find hides it');
    findById(rowC(), 'profile-count-still')!.click();
    assert.deepEqual([!!rowOf('skill:bench-runner'), findNode(rendered, el => el.classList.contains('result-count')), walkActive()], [true, undefined, 'pf-skill:bench-runner'], 'Find cleared');
    // A plugin’s item left out, on in Claude Code with its whole plugin: its cell says so, and its opened row folds the companion into the one Claude Code line.
    const base = homeWith([['claude-cli', { items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'skill', name: 'sorter', description: 'Sorts the queue' }] } as Partial<InstalledPlugin>]]);
    app.home = { ...base, home: '/home-w22-loading' } as HomeView;
    profileState.open = 'work';
    rendered = profilesPage() as unknown as FakeNode;
    const sorter = 'plugin:skill:alpha@team/sorter';
    assert.deepEqual([textOf(findById(rowC(), 'profile-count-still')), textOf(cellOf(sorter))], ['Still loads 1', 'Still loads in Claude Code']);
    const opened = openRow(sorter)!;
    assert.deepEqual(all(opened, el => el.classList.contains('pf-details-line')).map(textOf), ['Sorts the queue', 'sorter stays on in Claude Code through alpha, with triage.']);
    assert.deepEqual(all(opened, el => el.classList.contains('pf-note')).map(textOf), []);
    assert.match(cellOf(sorter)?.attrs.title ?? '', /^sorter .* in Claude Code.*\.$/);
    openRow(sorter);
    // An unticked plugin item still enabled in a tool left out of the in-use profile (Codex): its cell and opened row name Codex.
    const codexExcluded = homeWith([
      ['claude-cli', { items: [{ kind: 'skill', name: 'triage', description: '' }] }],
      ['codex-cli', { items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'skill', name: 'sorter', description: 'Sorts the queue' }] }],
    ]);
    codexExcluded.profiles.profiles = [{ id: 'work', name: 'Work', items: [triage], tools: ['claude-cli'], out: {}, switchesPluginItems: true }];
    app.home = { ...codexExcluded, home: '/home-w22-loading-codex' } as HomeView;
    profileState.open = 'work';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findById(rowC(), 'profile-count-still')), textOf(cellOf(sorter))], ['Still loads 1', 'Still loads in Codex']);
    const openedCodex = openRow(sorter)!;
    assert.deepEqual(all(openedCodex, el => el.classList.contains('pf-details-line')).map(textOf), ['Sorts the queue', 'sorter stays on in Codex through alpha.']);
    openRow(sorter);
    // Not in use either: opening an unticked Copilot CLI plugin agent shows its observed-load line once, without a duplicate "Stays on in Copilot CLI." note.
    const stayHome = homeWith([['copilot-cli', { items: [{ kind: 'skill', name: 'triage', description: '' }, { kind: 'agent', name: 'reviewer', description: 'Reviews diffs' }] }]]);
    stayHome.skills.library = { draft: { ...newItem('draft', 'draft'), on: false } };
    stayHome.profiles.profiles = [{ id: 'other', name: 'Other', items: [triage, 'skill:draft'], switchesPluginItems: true }];
    app.home = { ...stayHome, home: '/home-w22-loading-stay' } as HomeView;
    profileState.open = 'other';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const openedStay = openRow('plugin:agent:alpha@team/reviewer')!;
    assert.deepEqual([all(openedStay, el => el.classList.contains('pf-details-line')).map(textOf), all(openedStay, el => el.classList.contains('pf-note')).map(textOf)],
      [['Reviews diffs', 'reviewer stays on in Copilot CLI through alpha.'], []]);
    openRow('plugin:agent:alpha@team/reviewer');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; setFindText(''); }
});

/** Clears Find through its box, so a later test starts with none. */
function setFindText(value: string) {
  rendered = profilesPage() as unknown as FakeNode;
  (findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void } | undefined)?.oninput?.({ target: { value } });
}

test('Find filters Changes’ whole plugins too: a query that matches none of them hides their group, and the count and Nothing matches come from what shows', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const base = homeWith([['claude-cli', {}]]);
    const skills = { ...base.skills, library: { notes: { ...newItem('notes', 'notes'), on: true } } };
    app.home = { ...base, home: '/home-w22-whole-find', skills, profiles: { profiles: [{ id: 'turns', name: 'Turns', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
    app.page = 'profiles';
    profileState.changes = undefined;
    profileState.open = undefined;
    openFromList('turns');
    assert.deepEqual(all(rendered, el => !!el.dataset?.whole).map(row => row.dataset.whole), ['alpha']);
    setFindText('zzq');
    assert.deepEqual([all(rendered, el => !!el.dataset?.whole).length, findById(rendered, 'pf-change-whole'), textOf(findNode(rendered, el => el.classList.contains('result-count'))),
      textOf(findNode(rendered, el => el.classList.contains('pf-none')))], [0, undefined, '0 of 2 in Changes', 'Nothing matches “zzq” in this profile.']);
    setFindText('triage');
    assert.deepEqual([all(rendered, el => !!el.dataset?.whole).length, findById(rendered, 'pf-change-whole'), textOf(findNode(rendered, el => el.classList.contains('result-count')))],
      [0, undefined, '1 of 2 in Changes']);
    setFindText('alp');
    assert.deepEqual([all(rendered, el => !!el.dataset?.whole).map(row => row.dataset.whole), textOf(findNode(findById(rendered, 'pf-change-whole'), el => el.classList.contains('pf-section-count'))),
      textOf(findNode(rendered, el => el.classList.contains('result-count')))], [['alpha'], '1', '2 of 2 in Changes']);
    // Whole-only Changes plan (no item rows, only alpha turning off whole): Find filters and counts it too.
    setFindText('');
    const onlyServer = homeWith([['claude-cli', { items: [{ kind: 'mcp', name: 'tracker', description: '' }], serversOff: ['tracker'] } as Partial<InstalledPlugin>]]);
    app.home = { ...onlyServer, home: '/home-w22-whole-only-find', skills, profiles: { profiles: [{ id: 'turns', name: 'Turns', items: ['skill:notes'], switchesPluginItems: true }], plugins: [] } } as unknown as HomeView;
    profileState.changes = undefined;
    profileState.open = undefined;
    openFromList('turns');
    setFindText('zzq');
    assert.deepEqual([all(rendered, el => !!el.dataset?.whole).length, findById(rendered, 'pf-change-whole'), textOf(findNode(rendered, el => el.classList.contains('result-count'))),
      textOf(findNode(rendered, el => el.classList.contains('pf-none')))], [0, undefined, '0 of 1 in Changes', 'Nothing matches “zzq” in this profile.']);
    setFindText('alp');
    assert.deepEqual([all(rendered, el => !!el.dataset?.whole).map(row => row.dataset.whole), textOf(findNode(findById(rendered, 'pf-change-whole'), el => el.classList.contains('pf-section-count'))),
      textOf(findNode(rendered, el => el.classList.contains('result-count')))], [['alpha'], '1', '1 of 1 in Changes']);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; setFindText(''); }
});

test('A profile that can’t switch yet (nothing in it) draws no forecast on its rows; its band says why', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    app.home = walkHome({ extra: [{ id: 'new', name: 'New profile', items: [], switchesPluginItems: true }] });
    app.page = 'profiles';
    profileState.changes = undefined;
    profileState.open = 'new';
    rendered = profilesPage() as unknown as FakeNode;
    const cells = all(rendered, el => el.classList.contains('pf-state')).map(textOf);
    assert.deepEqual([!!findById(rendered, 'profile-from-now'), cells.length > 5, cells.filter(Boolean)], [true, true, []]);
    profileState.confirmDelete = 'new';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(all(rendered, el => el.classList.contains('pf-state')).map(textOf).filter(Boolean), [], 'none beside Delete either');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; profileState.confirmDelete = undefined; }
});

test('Found shows each row’s description, the words Find matched; only a Changes row’s waits for focus; under 880 px a changed title keeps only · changed (?) beside the picker', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\n\.pf-row:not\(:focus-within\) \.pf-desc \{ display: none; \}/);
  assert.doesNotMatch(css, /\n\.pf-desc \{[^}]*display: none/, 'no rule hides every description');
  const narrow = css.match(/@container content \(width < 880px\)\s*\{\n\s*\.profiles-split[\s\S]*?\n\}/)?.[0] ?? '';
  assert.match(narrow, /\.profiles-split \.profile-row-a \.profile-title-name \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\);/);
});

test('An unticked Claude Code sibling folds its companion into the single opened-row line in All (prospective when plugin is off, present when already on) while Changes keeps wholeNote where needed', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const notesId = 'plugin:skill:release-helper@team/release-notes';
    const checkId = 'plugin:skill:release-helper@team/changelog-check';
    const makeHome = (off: boolean, extraTools: [HarnessId, Partial<InstalledPlugin>][] = [], tools?: HarnessId[]) => {
      const installs: [HarnessId, Partial<InstalledPlugin>][] = [
        ['claude-cli', { plugin: 'release-helper', off, items: [
          { kind: 'skill', name: 'release-notes', description: 'Drafts release notes.' },
          { kind: 'skill', name: 'changelog-check', description: 'Checks CHANGELOG.md.' },
        ] }],
        ...extraTools,
      ];
      const base = homeWith(installs);
      const profile: Profile = { id: 'rel', name: 'Release', items: [notesId], switchesPluginItems: true, ...(tools ? { tools, out: {} } : {}) };
      return { ...base, home: `/home-w22-comes-${off}-${extraTools.length}`, profiles: { profiles: [profile], plugins: [] } } as unknown as HomeView;
    };
    // 1. Plugin currently OFF in Claude Code: previewing Release in All shows Turns on on changelog-check, and its opened row says "comes on … with release-notes." once (never "stays on", no duplicate pf-note).
    app.home = makeHome(true);
    app.page = 'profiles';
    profileState.open = 'rel';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(cellOf(checkId)), cellOf(checkId)?.classList.contains('pf-state-moves')], ['Turns on', true]);
    const openedOff = openRow(checkId)!;
    assert.deepEqual([all(openedOff, el => el.classList.contains('pf-details-line')).map(textOf), all(openedOff, el => el.classList.contains('pf-note')).map(textOf)],
      [['Checks CHANGELOG.md.', 'changelog-check comes on in Claude Code through release-helper, with release-notes.'], []]);
    openRow(checkId);
    // In Changes under Turns on, changelog-check keeps its wholeNote under its name.
    findById(rendered, 'profile-changes')!.click();
    assert.deepEqual(all(rowOf(checkId), el => el.classList.contains('pf-note')).map(textOf), ['Comes on in Claude Code too, with release-notes.']);
    findById(rendered, 'profile-all-items')!.click();
    // 2. Plugin already ON in Claude Code (in use): opened row says "stays on … with release-notes." once with no duplicate pf-note.
    app.home = makeHome(false);
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(cellOf(checkId)), cellOf(checkId)?.classList.contains('pf-state-moves')], ['Still loads in Claude Code', false]);
    const openedOn = openRow(checkId)!;
    assert.deepEqual([all(openedOn, el => el.classList.contains('pf-details-line')).map(textOf), all(openedOn, el => el.classList.contains('pf-note')).map(textOf)],
      [['Checks CHANGELOG.md.', 'changelog-check stays on in Claude Code through release-helper, with release-notes.'], []]);
    openRow(checkId);
    // Ticked sibling keeps its companion note in All.
    const openedTicked = openRow(notesId)!;
    assert.deepEqual([all(openedTicked, el => el.classList.contains('pf-details-line')).map(textOf), all(openedTicked, el => el.classList.contains('pf-note')).map(textOf)],
      [['Drafts release notes.', 'Its tools follow release-helper.'], ['Keeps changelog-check on in Claude Code.']]);
    openRow(notesId);
    // 3. Multi-tool still-loading (Claude Code on + Codex excluded from profile Tools): qualifies companion as "in Claude Code".
    app.home = makeHome(false, [['codex-cli', { plugin: 'release-helper', items: [
      { kind: 'skill', name: 'release-notes', description: '' },
      { kind: 'skill', name: 'changelog-check', description: '' },
    ] }]], ['claude-cli']);
    rendered = profilesPage() as unknown as FakeNode;
    const openedMulti = openRow(checkId)!;
    assert.deepEqual([all(openedMulti, el => el.classList.contains('pf-details-line')).map(textOf), all(openedMulti, el => el.classList.contains('pf-note')).map(textOf)],
      [['Checks CHANGELOG.md.', 'changelog-check stays on in Claude Code and Codex through release-helper, with release-notes in Claude Code.'], []]);
    openRow(checkId);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('In All on a switchable profile before switching, unticked still-loading rows show muted Still loads cells at rest; empty and wholly held profiles stay blank', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const notesId = 'plugin:skill:release-helper@team/release-notes';
    const checkId = 'plugin:skill:release-helper@team/changelog-check';
    const sqlId = 'plugin:agent:doc-kit@team/sql-reviewer';
    const base = homeWith([
      ['claude-cli', { plugin: 'release-helper', items: [{ kind: 'skill', name: 'release-notes', description: '' }, { kind: 'skill', name: 'changelog-check', description: '' }] }],
      ['copilot-cli', { plugin: 'doc-kit', items: [{ kind: 'agent', name: 'sql-reviewer', description: '' }] }],
    ]);
    const home = {
      ...base,
      home: '/home-w22-all-still-rest',
      skills: {
        ...base.skills,
        library: {
          draft: { ...newItem('draft', 'draft'), on: false },
          shared: { ...newItem('shared', 'shared'), on: false },
        },
        items: [{ key: 'shared', name: 'shared', description: '', on: false, except: [], cannot: {}, edited: [], copies: {},
          loads: { 'copilot-cli': { root: '~/.agents/skills' } }, takeOver: { 'copilot-cli': { kind: 'shared', path: '~/.agents/skills/shared' } } }],
      },
      profiles: {
        profiles: [
          { id: 'focused', name: 'Focused', items: [notesId, 'skill:draft'], switchesPluginItems: true },
          { id: 'empty', name: 'Empty', items: [], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.home = home;
    app.page = 'profiles';
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    // Focused is NOT in use (skill:draft turns on), so plan.said is truthy: unticked still-loading rows show muted Still loads cells at rest.
    for (const [id, expectedText, expectedTitle] of [
      [checkId, 'Still loads in Claude Code', 'changelog-check stays on in Claude Code through release-helper.'],
      [sqlId, 'Still loads in Copilot CLI', 'sql-reviewer stays on in Copilot CLI through doc-kit.'],
      ['skill:shared', 'Still loads in Copilot CLI, from the shared skills folder', 'shared still loads from the shared skills folder, in Copilot CLI.'],
    ] as const) {
      const cell = cellOf(id);
      assert.deepEqual([textOf(cell), cell?.attrs.title, cell?.classList.contains('pf-state-moves'), cell?.classList.contains('pf-state-empty')],
        [expectedText, expectedTitle, false, false], id);
    }
    // Empty profile: every cell stays blank.
    profileState.open = 'empty';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(cellOf(checkId)), textOf(cellOf(sqlId)), textOf(cellOf('skill:shared'))], ['', '', '']);
    // Wholly held profile (can't switch, plan.said is empty): still-loading rows stay blank at rest.
    const heldBase = homeWith([
      ['codex-cli', { plugin: 'alpha', off: true, items: [{ kind: 'skill', name: 'triage', description: '' }] }],
      ['copilot-cli', { plugin: 'doc-kit', items: [{ kind: 'agent', name: 'sql-reviewer', description: '' }] }],
    ]);
    heldBase.profiles.profiles = [{ id: 'held', name: 'Held', items: [triage], switchesPluginItems: true }];
    app.home = { ...heldBase, home: '/home-w22-held-still' } as unknown as HomeView;
    profileState.open = 'held';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(cellOf(sqlId)), '');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Still loads N jump leaves a pinned Changes view for All after an external match + Refresh, and focuses the row disclosure when the checkbox is disabled', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // 1. Everyday starts with skill:keep off so opening it pins Changes (Turns on 1), while bench-runner is unticked and still loads in Codex.
    const before = walkLoading();
    before.skills.library.keep = { ...before.skills.library.keep!, on: false };
    app.home = { ...before, home: '/home-w22-jump-pin' } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = undefined;
    profileState.changes = undefined;
    openFromList('everyday');
    assert.equal(!!profileState.changes, true, 'starts pinned in Changes');
    // Outside Profiles, skill:keep turns on, then Refresh: Everyday is now in use, Changes stays pinned with "No change" (no › on stale Still loads row), and Row C offers Still loads 1.
    app.home = { ...walkLoading(), home: '/home-w22-jump-pin' } as unknown as HomeView;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([!!profileState.changes, textOf(cellOf('skill:keep')), textOf(cellOf('skill:bench-runner')), !!findById(rendered, 'pf-tools-skill:bench-runner'), textOf(findById(rowC(), 'profile-count-still'))],
      [true, 'No change', 'No change', false, 'Still loads 1']);
    findById(rowC(), 'profile-count-still')!.click();
    assert.deepEqual([profileState.changes, !!rowOf('skill:bench-runner'), walkActive()],
      [undefined, true, 'pf-skill:bench-runner'], 'jump switches to All and focuses the first still-loading box');
    // 2. Read-only home: checkboxes are disabled, so clicking Still loads 1 focuses the row's disclosure button (opener) instead.
    const ro = walkLoading();
    app.home = { ...ro, home: '/home-w22-jump-ro', sync: { ...ro.sync, access: { allowed: false, reason: 'Preview only.' } } } as unknown as HomeView;
    profileState.open = 'everyday';
    profileState.changes = undefined;
    (document as unknown as { activeElement: unknown }).activeElement = null;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'pf-skill:bench-runner')?.hasAttribute('disabled'), true);
    findById(rowC(), 'profile-count-still')!.click();
    assert.equal(walkActive(), 'pf-tools-skill:bench-runner', 'focus lands on opener when checkbox is disabled');
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; (document as unknown as { activeElement: unknown }).activeElement = null; }
});

test('An empty profile with an enabled Claude Code plugin shows plain 0 items without the whole-plugin (?) card', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const base = homeWith([['claude-cli', {}]]);
    const skills = { ...base.skills, library: { notes: { ...newItem('notes', 'notes'), on: true } } };
    app.home = {
      ...base,
      home: '/home-w22-empty-tip',
      skills,
      profiles: {
        profiles: [
          { id: 'empty', name: 'New profile', items: [], switchesPluginItems: true },
          { id: 'older-empty', name: 'Older empty', items: [], switchesPluginItems: false },
          { id: 'notes-only', name: 'Notes only', items: ['skill:notes'], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.changes = undefined;
    // Empty new profile at rest, renaming, and deleting: 0 items with no (?) mark.
    profileState.open = 'empty';
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findById(rowC(), 'profile-preview')), findById(rendered, 'profile-preview-info')], ['0 items', undefined]);
    profileState.renaming = 'empty';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-preview-info'), undefined, 'no stray (?) while renaming');
    profileState.renaming = undefined;
    profileState.confirmDelete = 'empty';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-preview-info'), undefined, 'no stray (?) while deleting');
    profileState.confirmDelete = undefined;
    // Empty older profile keeps its own "Plugin items stay as they are." preview tip (no Claude Code whole-plugin rule).
    profileState.open = 'older-empty';
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(textOf(findById(rendered, 'profile-preview-info-card')), '0 items. Plugin items stay as they are.');
    // Switchable profile turning alpha off whole in Claude Code keeps CLAUDE_WHOLE_RULE in its (?) card.
    profileState.open = 'notes-only';
    rendered = profilesPage() as unknown as FakeNode;
    assert.match(textOf(findById(rendered, 'profile-preview-info-card')), /Claude Code takes a plugin whole/);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; profileState.renaming = undefined; profileState.confirmDelete = undefined; }
});

test('W23 Profiles: count strip drops middots, Changes Still loads rows disclose offIn/text with muted context & mixed-head safety, and Out of <tool> sorts alphabetically across Refresh', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    // 1. Count-strip uses .pf-count-links without breakable middot text nodes.
    app.home = walkHome();
    app.page = 'profiles';
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const preview = findById(rendered, 'profile-preview')!;
    assert.deepEqual([preview.classList.contains('pf-count-links'), preview.children.some(child => typeof child === 'string' && child.includes('·')),
      all(preview, el => el.classList.contains('section-jump-link')).map(textOf)],
    [true, false, ['Turns on 1', 'Still loads 3', 'Turns off 5', 'Out of Pi 1']]);

    // 2. Changes Still loads rows carry › disclosing offIn (acted) or text (context), while other Changes rows have no ›; context rows stay muted and mixed same-place groups do not collapse.
    const notesId = 'plugin:skill:release-helper@team/release-notes', checkId = 'plugin:skill:release-helper@team/changelog-check';
    const mixedBase = walkHome({ off: ['o01'], shared: [] });
    const relClaude: InstalledPlugin = { tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', listed: true,
      items: [{ kind: 'skill', name: 'release-notes', description: '' }, { kind: 'skill', name: 'changelog-check', description: '' }] };
    mixedBase.pluginItems = [...mixedBase.pluginItems!, relClaude];
    mixedBase.profiles.profiles = [{ id: 'mix', name: 'Mix', items: ['skill:keep', 'skill:bench-runner', walkTracker, notesId], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} }];
    app.home = { ...mixedBase, home: '/home-w23-disclosure' } as unknown as HomeView;
    profileState.open = 'mix';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    const stillHead = findById(rendered, 'pf-change-still')!;
    assert.deepEqual([textOf(stillHead), !!findById(rendered, `pf-tools-${walkTriage}`), !!findById(rendered, `pf-tools-${checkId}`),
      !!findById(rendered, 'pf-tools-skill:bench-runner'), !!findById(rendered, 'pf-tools-skill:o01'),
      cellOf(walkTriage)?.classList.contains('pf-state-moves'), cellOf(checkId)?.classList.contains('pf-state-moves'),
      findById(rendered, 'profile-count-still')?.attrs.title],
    ['Still loads2', true, true, false, false, true, false, 'Left out of Mix, but still load after switching; open a row to see which tools turn it off.']);
    findById(rendered, `pf-tools-${walkTriage}`)!.click();
    assert.deepEqual(all(findById(rendered, `pf-row-details-${walkTriage}`)!, el => el.classList.contains('pf-details-line')).map(textOf),
      ['Off in Codex; still in Claude Code (through issue-tracker).']);
    findById(rendered, `pf-tools-${checkId}`)!.click();
    assert.deepEqual(all(findById(rendered, `pf-row-details-${checkId}`)!, el => el.classList.contains('pf-details-line')).map(textOf),
      ['changelog-check stays on in Claude Code through release-helper, with release-notes.']);
    findById(rendered, `pf-tools-${checkId}`)!.click();

    // 3. Out of Pi sorts by ALL_KINDS + case-insensitive name across initial render, Refresh newcomer, and stale No change tail.
    const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const mkLib = (names: string[], exceptMap: Record<string, HarnessId[]> = {}) => Object.fromEntries(names.map(name => [name.toLowerCase(),
      { ...newItem(name.toLowerCase(), name), on: true, except: exceptMap[name] ?? [] }]));
    const kindBox = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const sortHome = (skills: string[], mcps: string[], agents: string[], exceptMap: Record<string, HarnessId[]> = {}) => ({
      home: '/home-w23-sort', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox(mkLib(skills, exceptMap)), mcp: kindBox(mkLib(mcps, exceptMap)), agents: kindBox(mkLib(agents, exceptMap)), pluginItems: [],
      profiles: { profiles: [{ id: 'nopi', name: 'No Pi', items: [
        ...skills.map(n => `skill:${n.toLowerCase()}`), ...mcps.map(n => `mcp:${n.toLowerCase()}`), ...agents.map(n => `agent:${n.toLowerCase()}`),
      ], switchesPluginItems: true, tools: ['claude-cli', 'codex-cli'], out: {} }], plugins: [] },
    }) as unknown as HomeView;
    app.home = sortHome(['zeta-skill', 'Alpha-skill', 'beta-skill'], ['z-srv', 'a-srv'], ['b-agent', 'a-agent']);
    profileState.open = 'nopi';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    findById(rendered, 'pf-change-title-retooled')!.click();
    assert.deepEqual(all(findById(rendered, 'pf-change-rows-retooled')!, el => !!el.dataset?.item).map(el => el.dataset.item),
      ['skill:alpha-skill', 'skill:beta-skill', 'skill:zeta-skill', 'mcp:a-srv', 'mcp:z-srv', 'agent:a-agent', 'agent:b-agent']);
    // Refresh adds aardvark-skill and settles zeta-skill & Alpha-skill (already out of Pi -> stale No change tail, also sorted).
    app.home = sortHome(['zeta-skill', 'Alpha-skill', 'beta-skill', 'aardvark-skill'], ['z-srv', 'a-srv'], ['b-agent', 'a-agent'],
      { 'zeta-skill': ['pi-cli'], 'Alpha-skill': ['pi-cli'] });
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual(all(findById(rendered, 'pf-change-rows-retooled')!, el => !!el.dataset?.item).map(el => [el.dataset.item, textOf(findNode(el, c => c.classList.contains('pf-state')))]), [
      ['skill:aardvark-skill', 'Out of Pi'], ['skill:beta-skill', 'Out of Pi'], ['mcp:a-srv', 'Out of Pi'], ['mcp:z-srv', 'Out of Pi'], ['agent:a-agent', 'Out of Pi'], ['agent:b-agent', 'Out of Pi'],
      ['skill:alpha-skill', 'No change'], ['skill:zeta-skill', 'No change'],
    ]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('W23 R1-1: rendered header keeps action summary beside context-only Still loads', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
    const kindBox = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    const sharedFacts = { key: 'stale', name: 'stale', description: '', on: false, except: [], cannot: {}, edited: [], copies: {},
      loads: { 'codex-cli': { root: '~/.agents/skills' } }, takeOver: { 'codex-cli': { kind: 'shared', path: '~/.agents/skills/stale' } } };
    app.home = {
      home: '/home-w23-r1-action', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({ keep: { ...newItem('keep', 'keep'), on: true }, stale: { ...newItem('stale', 'stale'), on: false } }, [sharedFacts]),
      mcp: kindBox({}), agents: kindBox({}),
      pluginItems: [{ tool: 'claude-cli', plugin: 'tracker', marketName: 'team', listed: true, items: [{ kind: 'mcp', name: 's', description: '' }], serversOff: ['s'] }],
      profiles: { profiles: [{ id: 'mine', name: 'Mine', items: ['skill:keep'], switchesPluginItems: true }], plugins: [] },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'mine';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findNode(findById(rendered, 'profile-preview'), el => el.classList.contains('pf-preview-action'))), previewLinks()],
      ['Switching turns 1 plugin off', ['Still loads 1']]);

    app.home = {
      home: '/home-w23-r1-legacy', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({ stale: { ...newItem('stale', 'stale'), on: false } }, [sharedFacts]),
      mcp: kindBox({ issues: { ...newItem('issues', 'issues'), on: true } },
        [{ key: 'issues', name: 'issues', description: '', on: true, except: [], cannot: {}, edited: [], copies: { 'copilot-cli': { folder: 'issues' } } }]),
      agents: kindBox({}),
      pluginItems: [{ tool: 'copilot-cli', plugin: 'docs', marketName: 'team', listed: true, items: [{ kind: 'mcp', name: 'issues', description: '' }], serversOff: ['issues'] }],
      profiles: { profiles: [{ id: 'legacy', name: 'Legacy', items: ['mcp:issues'], switchesPluginItems: false }], plugins: [] },
    } as unknown as HomeView;
    profileState.open = 'legacy';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([textOf(findNode(findById(rendered, 'profile-preview'), el => el.classList.contains('pf-preview-action'))), previewLinks()],
      ['Switching turns 1 plugin item on', ['Still loads 1']]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('W23 R1-2: contextual Still loads in Changes withholds unrelated off-plugin recovery controls while preserving genuinely held ones', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
    const kindBox = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const notesId = 'plugin:skill:release-helper@team/release-notes', checkId = 'plugin:skill:release-helper@team/changelog-check';
    const relItems = [{ kind: 'skill' as const, name: 'release-notes', description: '' }, { kind: 'skill' as const, name: 'changelog-check', description: '' }];
    app.home = {
      home: '/home-w23-r1-rel', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({ draft: { ...newItem('draft', 'draft'), on: false } }), mcp: kindBox({}), agents: kindBox({}),
      pluginItems: [
        { tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', listed: true, items: relItems },
        { tool: 'codex-cli', plugin: 'release-helper', marketName: 'team', listed: true, off: true, items: relItems },
        { tool: 'claude-cli', plugin: 'alpha', marketName: 'team', listed: true, off: true, items: [{ kind: 'skill', name: 'triage', description: '' }] },
        { tool: 'codex-cli', plugin: 'alpha', marketName: 'team', listed: true, off: true, items: [{ kind: 'skill', name: 'triage', description: '' }] },
      ],
      profiles: { profiles: [{ id: 'rel', name: 'Release', items: ['skill:draft', notesId, triage], switchesPluginItems: true }], plugins: [] },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'rel';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    const checkRow = rowOf(checkId)!;
    assert.deepEqual([all(checkRow, el => el.classList.contains('pf-note')).map(textOf), !!findById(checkRow, `pf-plugin-${checkId}-codex-cli`),
      all(rowOf(triage)!, el => el.classList.contains('pf-note')).map(textOf)],
    [[], false, ['Its plugin is off in Codex. Open alpha']]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('W23 R1-3: opened contextual Still loads row in Changes discloses companion sibling matching All', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  try {
    const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
    const kindBox = (library: Record<string, unknown>) => ({ tools, items: [], library, gate: { state: 'ready' }, notices: [] });
    const notesId = 'plugin:skill:release-helper@team/release-notes', checkId = 'plugin:skill:release-helper@team/changelog-check';
    app.home = {
      home: '/home-w23-r1-why', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({ draft: { ...newItem('draft', 'draft'), on: false } }), mcp: kindBox({}), agents: kindBox({}),
      pluginItems: [{ tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', listed: true,
        items: [{ kind: 'skill', name: 'release-notes', description: '' }, { kind: 'skill', name: 'changelog-check', description: '' }] }],
      profiles: { profiles: [{ id: 'rel', name: 'Release', items: ['skill:draft', notesId], switchesPluginItems: true }], plugins: [] },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'rel';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    findById(rendered, 'profile-changes')!.click();
    findById(rendered, `pf-tools-${checkId}`)!.click();
    assert.deepEqual(all(findById(rendered, `pf-row-details-${checkId}`)!, el => el.classList.contains('pf-details-line')).map(textOf),
      ['changelog-check stays on in Claude Code through release-helper, with release-notes.']);
    findById(rendered, `pf-tools-${checkId}`)!.click();
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Passive plugin twin of a Library agent is hidden on Everyday (0 Still loads) and deduplicated in Focused coding Changes, All and status-bar menu while explicit ticks stay editable', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  let statusNode: FakeNode | undefined;
  const drawStatus = () => { statusNode = profileStatus() as unknown as FakeNode; };
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; drawStatus(); });
  try {
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
    const docAgentId = 'plugin:agent:doc-kit@ck-test-market/sql-reviewer';
    const relId = (name: string) => `plugin:skill:release-helper@ck-test-market/${name}`;
    const docInstall: InstalledPlugin = {
      tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
      items: [{ kind: 'agent', name: 'sql-reviewer', description: 'Reviews SQL migrations.' }],
    };
    const relInstall: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'release-helper', marketName: 'ck-test-market', listed: true,
      items: [
        { kind: 'skill', name: 'release-check', description: 'Checks release.' },
        { kind: 'skill', name: 'changelog-check', description: 'Checks changelog.' },
        { kind: 'skill', name: 'release-notes', description: 'Drafts release notes.' },
      ],
    };
    const kindBox = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    const home: HomeView = {
      home: '/home-passive-twin-page', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({
        keep: { ...newItem('keep', 'keep'), on: true },
        'bench-runner': { ...newItem('bench-runner', 'bench-runner'), on: false },
        other: { ...newItem('other', 'other'), on: true },
      }),
      mcp: kindBox({}),
      agents: kindBox(
        { 'sql-reviewer': { ...newItem('sql-reviewer', 'sql-reviewer'), on: true, applied: { 'claude-cli': 'h1', 'codex-cli': 'h1', 'pi-cli': 'h1', 'opencode-cli': 'h1' } } },
        [{
          key: 'sql-reviewer', name: 'sql-reviewer', description: 'Reviews SQL migrations.', on: true, except: [], cannot: {}, edited: [],
          copies: { 'claude-cli': { folder: 'sql-reviewer', hash: 'h1' }, 'codex-cli': { folder: 'sql-reviewer', hash: 'h1' }, 'pi-cli': { folder: 'sql-reviewer', hash: 'h1' }, 'opencode-cli': { folder: 'sql-reviewer', hash: 'h1' } },
          plugin: { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'ck-test-market', name: 'sql-reviewer' } },
        }],
      ),
      pluginItems: [relInstall, docInstall],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: ['skill:keep', 'skill:other', 'agent:sql-reviewer', relId('release-check'), relId('changelog-check'), relId('release-notes')], switchesPluginItems: true },
          { id: 'focused', name: 'Focused coding', items: ['skill:keep', 'skill:bench-runner', relId('release-check')], switchesPluginItems: true },
          { id: 'ticked', name: 'Saved explicit', items: ['skill:keep', 'agent:sql-reviewer', docAgentId], switchesPluginItems: true },
          { id: 'empty', name: 'Fresh', items: [], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.home = home;
    app.page = 'profiles';

    // 1. Everyday (in use): 0 Still loads in header, single sql-reviewer row in All, status-bar menu says In use without Still loads.
    profileState.open = 'everyday';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    drawStatus();
    assert.deepEqual([findById(rendered, 'profile-count-still'), findById(rendered, 'profile-preview'), !!rowOf('agent:sql-reviewer'), !!rowOf(docAgentId)],
      [undefined, undefined, true, false]);
    findById(statusNode, 'status-profile')!.click();
    assert.equal(textOf(findNode(findById(statusNode, 'status-profile-everyday'), el => el.classList.contains('pf-menu-preview'))), 'In use');
    assert.equal(textOf(findNode(findById(statusNode, 'status-profile-focused'), el => el.classList.contains('pf-menu-preview'))), 'Turns on 1 · Still loads 3 · Turns off 1');
    // Expanding Focused coding in the status-bar menu shows sql-reviewer once with its off/still disclosure and no duplicate kind suffix.
    findById(statusNode, 'status-profile-more-focused')!.click();
    const drawer = findById(statusNode, 'status-profile-changes-focused')!;
    const stillGroup = all(drawer, el => el.classList.contains('pf-menu-changes-group'))
      .find(each => textOf(findNode(each, el => el.classList.contains('pf-menu-changes-head'))) === 'Still loads');
    assert.deepEqual(all(stillGroup, el => el.classList.contains('pf-menu-changes-line')).map(textOf), [
      'sql-reviewer off in Claude Code, Codex, Pi and OpenCode; still in Copilot CLI (through doc-kit)',
      'changelog-check and release-notes in Claude Code, through release-helper',
    ]);
    findById(statusNode, 'status-profile')!.click();

    // 2. Focused coding: header links count Still loads 3; All omits the passive twin; Changes shows one sql-reviewer row (no duplicate "· agent") with disclosure.
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    assert.deepEqual([previewLinks(), findById(rendered, 'profile-all-items')?.attrs.title, !!rowOf(docAgentId)],
      [['Turns on 1', 'Still loads 3', 'Turns off 1'], '4 Library items and 3 plugin items', false]);
    findById(rendered, 'profile-changes')!.click();
    const sqlRowsInChanges = all(rendered, el => el.classList.contains('pf-row') && textOf(el).includes('sql-reviewer'));
    assert.deepEqual(sqlRowsInChanges.map(el => el.dataset?.item), ['agent:sql-reviewer']);
    assert.equal(textOf(findNode(sqlRowsInChanges[0], el => el.classList.contains('pf-name-text'))), 'sql-reviewer');
    findById(rendered, 'pf-tools-agent:sql-reviewer')!.click();
    assert.deepEqual(all(findById(rendered, 'pf-row-details-agent:sql-reviewer')!, el => el.classList.contains('pf-details-line')).map(textOf),
      ['Off in Claude Code, Codex, Pi and OpenCode; still in Copilot CLI (through doc-kit).']);
    findById(rendered, 'pf-tools-agent:sql-reviewer')!.click();

    // 3. Saved profile with explicit plugin tick keeps the row visible and editable (unticking removes docAgentId).
    profileState.open = 'ticked';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const savedBox = findById(rendered, `pf-${docAgentId}`) as unknown as { checked?: boolean; onchange?: (e: unknown) => void } | undefined;
    assert.deepEqual([!!rowOf(docAgentId), savedBox?.checked], [true, true]);
    savedProfiles = [];
    savedBox!.onchange!({ target: { checked: false } });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(savedProfiles, [{ id: 'ticked', items: ['skill:keep', 'agent:sql-reviewer'] }]);

    // 4. "Start from what's on now" on an empty profile ticks agent:sql-reviewer without adding the folded passive plugin twin.
    profileState.open = 'empty';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    savedProfiles = [];
    findById(rendered, 'profile-from-now')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const seeded = (savedProfiles[0] as { items: string[] }).items;
    assert.deepEqual([seeded.includes('agent:sql-reviewer'), seeded.includes(docAgentId)], [true, false]);
  } finally { setRenderer(() => {}); profileState.open = undefined; profileState.changes = undefined; }
});

test('Find matches a folded passive plugin name on the surviving Library row in All and Changes without duplicating rows or breaking independent plugin search', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = profilesPage() as unknown as FakeNode; });
  const typeFind = (value: string) => {
    const input = findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void };
    input.oninput?.({ target: { value } });
  };
  try {
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
    const relId = (name: string) => `plugin:skill:release-helper@ck-test-market/${name}`;
    const docInstall: InstalledPlugin = {
      tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
      items: [{ kind: 'agent', name: 'sql-reviewer', description: 'Checks Postgres index plans.' }],
    };
    const relInstall: InstalledPlugin = {
      tool: 'claude-cli', plugin: 'release-helper', marketName: 'ck-test-market', listed: true,
      items: [
        { kind: 'skill', name: 'release-check', description: 'Checks release.' },
        { kind: 'skill', name: 'changelog-check', description: 'Checks changelog.' },
      ],
    };
    const kindBox = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    app.home = {
      home: '/home-folded-find', label: 'Home', mode: 'custom',
      sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
      skills: kindBox({ keep: { ...newItem('keep', 'keep'), on: true }, other: { ...newItem('other', 'other'), on: true } }),
      mcp: kindBox({}),
      agents: kindBox(
        { 'sql-reviewer': { ...newItem('sql-reviewer', 'sql-reviewer'), on: true, applied: { 'claude-cli': 'h1', 'codex-cli': 'h1' } } },
        [{
          key: 'sql-reviewer', name: 'sql-reviewer', description: 'Reviews SQL migrations.', on: true, except: [], cannot: {}, edited: [],
          copies: { 'claude-cli': { folder: 'sql-reviewer', hash: 'h1' }, 'codex-cli': { folder: 'sql-reviewer', hash: 'h1' } },
          plugin: { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'ck-test-market', name: 'sql-reviewer' } },
        }],
      ),
      pluginItems: [relInstall, docInstall],
      profiles: {
        profiles: [
          { id: 'everyday', name: 'Everyday', items: ['skill:keep', 'skill:other', 'agent:sql-reviewer', relId('release-check')], switchesPluginItems: true },
          { id: 'focused', name: 'Focused coding', items: ['skill:keep', relId('release-check')], switchesPluginItems: true },
        ],
        plugins: [],
      },
    } as unknown as HomeView;
    app.page = 'profiles';
    profileState.open = 'focused';
    profileState.changes = undefined;
    rendered = profilesPage() as unknown as FakeNode;
    const rowIds = () => all(rendered, el => el.classList.contains('pf-row') && !!el.dataset?.item).map(el => el.dataset.item);

    // 1. In Focused coding All: searching folded plugin name "doc-kit" returns agent:sql-reviewer once (never "Nothing matches").
    typeFind('doc-kit');
    assert.deepEqual([rowIds(), !!findNode(rendered, el => el.classList.contains('pf-none'))], [['agent:sql-reviewer'], false]);
    // Searching "sql-reviewer" still returns agent:sql-reviewer once; searching independent plugin "release-helper" still finds its listed rows.
    typeFind('sql-reviewer');
    assert.deepEqual(rowIds(), ['agent:sql-reviewer']);
    typeFind('release-helper');
    assert.deepEqual(rowIds(), [relId('release-check'), relId('changelog-check')]);
    typeFind('');

    // 2. In Focused coding Changes: searching "doc-kit" returns agent:sql-reviewer once, and "sql-reviewer" returns it once.
    findById(rendered, 'profile-changes')!.click();
    typeFind('doc-kit');
    assert.deepEqual([rowIds(), !!findNode(rendered, el => el.classList.contains('pf-none'))], [['agent:sql-reviewer'], false]);
    typeFind('sql-reviewer');
    assert.deepEqual(rowIds(), ['agent:sql-reviewer']);
    typeFind('release-helper');
    assert.deepEqual(rowIds(), [relId('changelog-check')]);
    typeFind('');

    // 3. On Everyday (in use, All): searching folded plugin name "doc-kit" also returns agent:sql-reviewer once.
    findById(rendered, 'profile-row-everyday')!.click();
    typeFind('doc-kit');
    assert.deepEqual([rowIds(), !!findNode(rendered, el => el.classList.contains('pf-none'))], [['agent:sql-reviewer'], false]);
    typeFind('');
  } finally {
    if (findById(rendered, 'profile-find-clear')) findById(rendered, 'profile-find-clear')!.click();
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});

test('Unticking a saved explicit passive plugin checkbox hands keyboard focus to the surviving Library checkbox (with stable fallback when hidden and retention on save failure)', async () => {
  const { profileState, setRenderer } = await import('../src/app.ts');
  const doc = (globalThis as unknown as { document: { activeElement?: FakeNode | null; body: FakeNode } }).document;
  const activeId = () => doc.activeElement?.attrs?.id;
  // Simulate real DOM behavior: when a redraw detaches the currently focused node, focus drops to document.body unless busy() restores a valid target.
  setRenderer(() => {
    const prev = doc.activeElement;
    rendered = profilesPage() as unknown as FakeNode;
    if (prev && prev !== doc.body && !findNode(rendered, el => el === prev)) doc.activeElement = doc.body;
  });
  try {
    const tools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
    const docAgentId = 'plugin:agent:doc-kit@ck-test-market/sql-reviewer';
    const docInstall: InstalledPlugin = {
      tool: 'copilot-cli', plugin: 'doc-kit', marketName: 'ck-test-market', listed: true,
      items: [{ kind: 'agent', name: 'sql-reviewer', description: 'Reviews SQL migrations.' }],
    };
    const kindBox = (library: Record<string, unknown>, items: unknown[] = []) => ({ tools, items, library, gate: { state: 'ready' }, notices: [] });
    const makeHome = (explicitItems: string[], opts: { includeSqlReviewer?: boolean; includeOtherAgent?: boolean; includeDocPlugin?: boolean } = {}): HomeView => {
      const { includeSqlReviewer = true, includeOtherAgent = false, includeDocPlugin = true } = opts;
      return ({
        home: '/home-explicit-focus', label: 'Home', mode: 'custom',
        sync: { access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], takenIn: [], managed: tools },
        skills: kindBox({ keep: { ...newItem('keep', 'keep'), on: true } }),
        mcp: kindBox({}),
        agents: kindBox(
          {
            ...(includeSqlReviewer ? { 'sql-reviewer': { ...newItem('sql-reviewer', 'sql-reviewer'), on: true, applied: { 'claude-cli': 'h1', 'codex-cli': 'h1' } } } : {}),
            ...(includeOtherAgent ? { 'other-agent': { ...newItem('other-agent', 'other-agent'), on: true } } : {}),
          },
          includeSqlReviewer ? [{
            key: 'sql-reviewer', name: 'sql-reviewer', description: 'Reviews SQL migrations.', on: true, except: [], cannot: {}, edited: [],
            copies: { 'claude-cli': { folder: 'sql-reviewer', hash: 'h1' }, 'codex-cli': { folder: 'sql-reviewer', hash: 'h1' } },
            plugin: includeDocPlugin ? { 'copilot-cli': { plugin: 'doc-kit', marketplace: 'ck-test-market', name: 'sql-reviewer' } } : {},
          }] : [],
        ),
        pluginItems: includeDocPlugin ? [docInstall] : [],
        profiles: {
          profiles: [{ id: 'explicit', name: 'Saved explicit', items: explicitItems, switchesPluginItems: true }],
          plugins: [],
        },
      } as unknown as HomeView);
    };

    app.page = 'profiles';
    profileState.open = 'explicit';
    profileState.changes = undefined;
    const setFindInput = (value: string) => {
      const input = findById(rendered, 'profile-find') as unknown as { oninput?: (e: unknown) => void };
      input.oninput?.({ target: { value } });
    };

    // 1. Successful untick folds the plugin row away and moves focus to the surviving Library checkbox (both unfiltered and while Find is "doc-kit").
    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId]);
    rendered = profilesPage() as unknown as FakeNode;
    const savedBox = findById(rendered, `pf-${docAgentId}`)!;
    savedBox.focus();
    assert.equal(activeId(), `pf-${docAgentId}`);
    saveReply = () => ({ id: 'explicit', profiles: makeHome(['skill:keep', 'agent:sql-reviewer']).profiles });
    (savedBox as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([!!findById(rendered, `pf-${docAgentId}`), activeId()], [false, 'pf-agent:sql-reviewer']);

    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId]);
    rendered = profilesPage() as unknown as FakeNode;
    setFindInput('doc-kit');
    const savedBoxUnderFind = findById(rendered, `pf-${docAgentId}`)!;
    savedBoxUnderFind.focus();
    saveReply = () => ({ id: 'explicit', profiles: makeHome(['skill:keep', 'agent:sql-reviewer']).profiles });
    (savedBoxUnderFind as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([!!findById(rendered, `pf-${docAgentId}`), activeId()], [false, 'pf-agent:sql-reviewer']);
    setFindInput('');

    // 2. When the surviving Library checkbox is absent after save, focus falls back cleanly to pf-all-agent -> profile-find-clear -> profile-find, never body.
    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId], { includeOtherAgent: true });
    rendered = profilesPage() as unknown as FakeNode;
    const boxForSectionFallback = findById(rendered, `pf-${docAgentId}`)!;
    boxForSectionFallback.focus();
    saveReply = () => {
      app.home = makeHome(['skill:keep'], { includeSqlReviewer: false, includeOtherAgent: true, includeDocPlugin: false });
      return { id: 'explicit', profiles: app.home.profiles };
    };
    (boxForSectionFallback as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([!!findById(rendered, `pf-${docAgentId}`), !!findById(rendered, 'pf-agent:sql-reviewer'), activeId()], [false, false, 'pf-all-agent']);

    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId]);
    rendered = profilesPage() as unknown as FakeNode;
    setFindInput('doc-kit');
    const boxForClearFallback = findById(rendered, `pf-${docAgentId}`)!;
    boxForClearFallback.focus();
    saveReply = () => {
      app.home = makeHome(['skill:keep'], { includeSqlReviewer: false, includeDocPlugin: false });
      return { id: 'explicit', profiles: app.home.profiles };
    };
    (boxForClearFallback as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([!!findById(rendered, 'pf-all-agent'), activeId()], [false, 'profile-find-clear']);
    setFindInput('');

    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId]);
    rendered = profilesPage() as unknown as FakeNode;
    const boxForFindFallback = findById(rendered, `pf-${docAgentId}`)!;
    boxForFindFallback.focus();
    saveReply = () => {
      app.home = makeHome(['skill:keep'], { includeSqlReviewer: false, includeDocPlugin: false });
      return { id: 'explicit', profiles: app.home.profiles };
    };
    (boxForFindFallback as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.deepEqual([!!findById(rendered, 'pf-all-agent'), !!findById(rendered, 'profile-find-clear'), activeId()], [false, false, 'profile-find']);

    // 3. When save fails, the explicit plugin row remains rendered and retains focus.
    app.home = makeHome(['skill:keep', 'agent:sql-reviewer', docAgentId]);
    rendered = profilesPage() as unknown as FakeNode;
    const boxForFail = findById(rendered, `pf-${docAgentId}`)!;
    boxForFail.focus();
    saveReply = () => ({ problem: 'Disk full' });
    (boxForFail as unknown as { onchange: (e: unknown) => void }).onchange({ target: { checked: false } });
    await new Promise(done => setImmediate(done));
    assert.equal(activeId(), `pf-${docAgentId}`);
  } finally {
    saveReply = undefined;
    saveProblem = undefined;
    setRenderer(() => {});
    profileState.open = undefined;
    profileState.changes = undefined;
  }
});
