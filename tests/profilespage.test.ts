// A profile held by a plugin that is off in a tool (profilespage.ts wayPast, turnOnControl): the header's line, its control in
// Switch's place and its `(?)` card come from one decision. Where one press turns the plugin on there (pluginline.ts lineControl's
// let-in, the Library line's own act) on the Plugins page's view read for the home on screen, it is `Turn on <plugin> in <Tool>`;
// where it can't, the header says why in view, with the link to the plugin's page. A held row has a control of its own only where
// its plugin or tool isn't the header's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, HomeView, InstalledPlugin, PluginsView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
let onNavigate: ((page: string) => void) | undefined;
let savedProfiles: unknown[] = [];
let saveProblem: string | undefined;
let switchStopped: string | undefined;
let nextHome: HomeView | null = null;
const { announcement, dispatch } = installDom({
  onNavigate: (fn: (page: string) => void) => { onNavigate = fn; },
  saveProfile: async (edit: unknown) => { savedProfiles.push(edit); return saveProblem ? { problem: saveProblem } : { profiles: app.home?.profiles }; },
  switchProfile: async () => (switchStopped ? { stopped: switchStopped } : {}),
  selectHome: async () => nextHome,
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
/** As drawn: the header's line, then each way past it, header first, as its id and words, then the held row's note. */
function drawn() {
  rendered = profilesPage() as unknown as FakeNode;
  const ways = all(rendered, el => /^(profile-turn-on|profile-open-plugin|pf-turn-on-|pf-plugin-)/.test(el.attrs?.id ?? '')).map(el => `${el.attrs.id}: ${textOf(el)}`);
  return [textOf(findById(rendered, 'profile-preview')), ...ways, ...all(rendered, el => el.className.split(/\s+/).includes('pf-note')).map(textOf)];
}
const card = () => textOf(findById(rendered, 'profile-preview-info-card'));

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
  assert.equal(findById(rendered, 'profile-open-plugin')?.attrs.title, 'Off in Codex. Its marketplace “team” isn’t added in Central Knot or in any tool here, so it can’t be turned on from here.');
  // Off in Codex and in Copilot CLI: the header's press is for the first its line names; Copilot CLI's row has its own.
  app.home = homeWith([['copilot-cli', { off: true }], ['codex-cli', { off: true }]]);
  putPageData(market.read, viewWith(['copilot-cli', 'codex-cli']));
  assert.deepEqual(drawn(), ['Can’t switch · alpha is off in Copilot CLI and 1 more', 'profile-turn-on: Turn on alpha in Copilot CLI', `pf-turn-on-${triage}-codex-cli: Turn on alpha in Codex`,
    'Its plugin is off in Copilot CLI.', 'Its plugin is off in Codex. Turn on alpha in Codex']);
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
  assert.equal(textOf(findById(rendered, 'profile-changed-title-info-card')), 'What is on differs from Last, the profile you last switched to. Last itself is as you saved it.');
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

test('Status bar menu frames three profiles with one rule after changed acts and one before Edit profiles…, and pressing a wholly held profile reads its refusal', async () => {
  const { profileStatus } = await import('../src/profilespage.ts');
  const three = changedHome();
  three.profiles.profiles.splice(1, 0, { id: 'first', name: 'First', items: ['skill:standup'], switchesPluginItems: true });
  app.home = three;
  const toggleMenu = () => { findById(profileStatus() as unknown as FakeNode, 'status-profile')?.onclick?.({ stopPropagation() {} }); return profileStatus() as unknown as FakeNode; };
  rendered = toggleMenu();
  try {
    const kids = (findNode(rendered, el => el.className.split(/\s+/).includes('pf-menu'))?.children ?? []).map(el => (el as FakeNode).attrs?.id || (el as FakeNode).className);
    assert.deepEqual(kids, ['pf-menu-head', 'status-profile-switch-back', 'status-profile-see-changes', 'pf-menu-sep', 'status-profile-first', 'status-profile-other', 'pf-menu-sep', 'status-profile-edit']);
  } finally { toggleMenu(); }
  // Wholly held changed profile keeps its clickable name row, and pressing it announces the refusal.
  const held = homeWith([['codex-cli', { off: true }]]);
  held.profiles.last = 'work';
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
      assert.deepEqual([profileState.open, has('skill:triage', 'details-file-only'), findById(rendered, 'profile-delete')?.focused], ['work', false, 0]);
      markOf('skill:triage')!.click();
      findById(rendered, 'profile-row-other')!.click();
      assert.equal(findNode(rendered, el => el.classList.contains('details-file-only')), undefined);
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

test('Claude Code whole-plugin band is hidden when nothing turns there, and shows active turns with the rule behind (?)', async () => {
  const { profileState } = await import('../src/app.ts');
  const base = homeWith([['claude-cli', {}]]);
  const skills = { ...base.skills, library: { notes: { ...newItem('notes', 'notes'), on: true } } };
  app.home = { ...base, skills, profiles: { profiles: [
    { id: 'in-use', name: 'In use', items: ['skill:notes', triage], switchesPluginItems: true },
    { id: 'empty', name: 'Empty', items: [], switchesPluginItems: true },
    { id: 'turns', name: 'Turns', items: ['skill:notes'], switchesPluginItems: true },
  ], plugins: [] } } as unknown as HomeView;
  for (const id of ['in-use', 'empty']) {
    profileState.open = id;
    rendered = profilesPage() as unknown as FakeNode;
    assert.equal(findById(rendered, 'profile-claude'), undefined, `${id}: hidden when turns.length === 0`);
  }
  profileState.open = 'turns';
  rendered = profilesPage() as unknown as FakeNode;
  const band = findById(rendered, 'profile-claude');
  assert.ok(band, 'shown when switching turns a plugin in Claude Code');
  assert.equal(textOf(findNode(band, el => el.tag === 'strong')), 'Switching turns, in Claude Code:');
  assert.equal(visibleText(band).includes('Claude Code takes a plugin whole'), false, 'rule stays out of standing text');
  assert.ok(findById(rendered, 'profile-claude-info'), '(?) mark rendered beside heading');
  assert.equal(textOf(findById(rendered, 'profile-claude-info-card')),
    'Claude Code takes a plugin whole: it is on there while any of its items is ticked, and off while none is.');
  assert.deepEqual(all(band, el => el.tag === 'li').map(textOf),
    ['alpha off, with its 1 skill and everything else it brings there']);
});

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
  const noteOf = (id: string) => findNode(findNode(rendered, el => el.dataset?.item === id), el => el.classList.contains('pf-note'));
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
  assert.deepEqual(all(reviewerRow, el => el.classList.contains('pf-note')).map(visibleText), ['Stays on in Copilot CLI.']);
});
