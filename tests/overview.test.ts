// The Overview's words, drawn from real skill files in a temp home (overview.ts overviewPage, firstsetup.ts setupLead and
// copiesLine): what first setup's question says of one found item, what the cards say where no tool can tell use, Yes with
// Automatic sync off, and choosing copies on the Overview itself. Fit, focus and order in a real window are scripts/e2e.mjs
// firstSetupFlow's and syncEverythingFlow's.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { discover } from '../src/discovery.ts';
import type { ShareContext } from '../src/share.ts';
import { skillsView } from '../src/skills.ts';
import type { HarnessId, HomeView } from '../src/types.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** The home main answers with once the question is answered (setSyncEverything), once `yesHeld` lets it go. */
let answered: HomeView | undefined;
let yesHeld: Promise<void> | undefined;
/**
 * A copy's choice in the temp home at `base` (applySkills): Codex's copy put in Claude Code, once `held` lets it go, answered with
 * made entries where `making`; main then reads the home again (refresh: `reread`).
 */
let choosing: { base: string; making?: boolean; held?: Promise<void> } | undefined;
let reread: (() => Promise<HomeView>) | undefined;
let startView: HomeView | null = null;
let setResult: { view?: HomeView; event?: string; reloads: unknown[]; stopped?: string } | undefined;
let historyEvents: unknown[] = [];
const shownFiles: string[] = [];
const api = {
  startHome: async () => startView,
  readUsage: async () => ({ at: new Date().toISOString(), tools: [] }),
  pluginUpdates: async () => null,
  repo: async () => null,
  sources: async () => null,
  setSyncEverything: async () => { await yesHeld; return setResult ?? { view: answered, reloads: [] }; }, onSyncChanged() {}, onSaid() {}, onNavigate() {},
  applySkills: async (changes: { key: string }[]) => {
    await choosing?.held;
    for (const { key } of changes) if (choosing) await writeFile(skillFile(choosing.base, '.claude/skills', key), await readFile(skillFile(choosing.base, '.codex/skills', key), 'utf8'));
    return { results: changes.map(({ key }) => ({ item: key, harness: 'claude-cli', outcome: 'written', message: '' })), writes: changes.length,
      made: choosing?.making ? changes.map(({ key }) => `chosen-${key}`) : [], reloads: [] };
  },
  history: async () => ({ events: historyEvents, days: 30 }),
  refresh: async () => (reread ? reread() : state.home),
  skillFoundFile: async (key: string, tool: string) => ({ files: ['SKILL.md'], text: `Found ${key} in ${tool}` }),
  showFile: async (path: string) => { shownFiles.push(path); },
};
/** The sidebar's Overview button, which the page doesn't draw: where the focus goes once a walk ends with nothing waiting. */
const navOverview = makeElement('button');
navOverview.attrs.id = 'nav-overview';
const extraIds = new Map<string, FakeNode>();
const { announcement, dispatch } = installDom(api, { byId: id => extraIds.get(id) ?? (id === 'nav-overview' ? navOverview : rendered ? findById(rendered, id) ?? null : null) });

const { announce, closeResult, fitStatusMessage, setRenderer, startHome, state, switchSyncEverything } = await import('../src/app.ts');
const { closeInfoCard, h, infoMark } = await import('../src/dom.ts');
const { walkthroughBand } = await import('../src/firstsetup.ts');
const { overviewPage } = await import('../src/overview.ts');
const { libraryPage } = await import('../src/pages.ts');
const { eventActions, homeChooser, pageTitle, scopeButton } = await import('../src/navigation.ts');

const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
const emptyKind = { tools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
const draw = () => { rendered = overviewPage() as unknown as FakeNode; };
setRenderer(draw);
const idle = async () => { for (let tries = 0; tries < 200 && state.busy; tries++) await new Promise(resolve => setTimeout(resolve, 10)); };

/** A home with one skill, notes, found in Claude Code alone; Automatic sync off; the question not answered yet unless `everything`. */
async function homeWithNotes(base: string, everything?: boolean): Promise<HomeView> {
  const home = join(base, 'home');
  await mkdir(join(home, '.claude/skills/notes'), { recursive: true });
  await mkdir(join(home, '.codex/skills'), { recursive: true });
  await writeFile(join(home, '.claude/skills/notes/SKILL.md'), '---\nname: notes\ndescription: Take notes.\n---\n\nTake notes.\n');
  return homeView(base, everything);
}

/** A skill's file in one tool, changed at `at`. */
const skillFile = (base: string, root: string, name: string) => join(base, 'home', root, name, 'SKILL.md');
async function putSkill(base: string, root: string, name: string, body: string, at: number) {
  await mkdir(join(base, 'home', root, name), { recursive: true });
  await writeFile(skillFile(base, root, name), `---\nname: ${name}\ndescription: ${name}.\n---\n\n${body}\n`);
  for (const path of [skillFile(base, root, name), join(base, 'home', root, name)]) await utimes(path, new Date(at), new Date(at));
}

/** A home with two skills whose copies differ, review and tidy, Codex's copy of each changed last; the question not answered. */
async function homeWithCopies(base: string): Promise<HomeView> {
  for (const name of ['review', 'tidy']) {
    await putSkill(base, '.claude/skills', name, `Claude’s ${name}.`, 1_000_000);
    await putSkill(base, '.codex/skills', name, `Codex’s ${name}.`, 9_000_000);
  }
  return homeView(base);
}

/** The view main reads of the temp home's files, each tool's skill folders in its snapshot (where a copy's file is read from). */
async function homeView(base: string, everything?: boolean): Promise<HomeView> {
  const home = join(base, 'home'), roots: Record<string, string> = { 'claude-cli': '.claude/skills', 'codex-cli': '.codex/skills' };
  const snapshots = await Promise.all(tools.map(async harness => ({ harness, skills: (await readdir(join(home, roots[harness]!)).catch(() => [])).map(folder =>
    ({ folder, directory: join(home, roots[harness]!, folder), realDirectory: join(home, roots[harness]!, folder), rootLabel: `~/${roots[harness]}` })) })));
  const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  return {
    home, mode: 'custom', label: 'Test home', readId: 1, syncOn: false, snapshots,
    sync: { managed: tools, present: tools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [], arrived: [], ...(everything === undefined ? {} : { syncEverything: everything }) },
    skills: await skillsView(context, tools), mcp: emptyKind, agents: emptyKind, pluginItems: [], profiles: { profiles: [], plugins: [] },
    sessionCosts: { home, on: false, collecting: false, seq: 1 },
  } as unknown as HomeView;
}

test('one found skill, its tools’ history read with nothing to tell: the (?) speaks of it alone, its card says no more than its count, and no History foot', async () => {
  const base = await mkdtemp('/tmp/ck-overview-one-');
  try {
    state.page = 'overview';
    state.home = await homeWithNotes(base);
    state.usage = { state: 'ready', gen: 1, data: { at: new Date().toISOString(), tools: [] } };
    draw();
    assert.equal(textOf(findById(rendered, 'setup-question-title')), 'Sync skills, MCP servers and agents');
    assert.equal(textOf(findById(rendered, 'setup-yes')), 'Add found items automatically', 'the sync switch stays off');
    assert.equal(findById(rendered, 'setup-yes')!.classList.contains('primary'), false, 'sync-off setup action is not primary');
    assert.equal(textOf(findById(rendered, 'setup-destinations')), 'All compatible tools · Claude Code and Codex Manage tools');
    assert.equal(textOf(findById(rendered, 'setup-shared')), 'Shared instructions and plugins you turn on also default to all compatible managed tools, keeping existing exceptions. Tools you add later join automatically unless left out.');
    assert.equal(findById(rendered, 'setup-question-info')?.attrs['aria-label'], 'About Add found items automatically');
    assert.equal(textOf(findById(rendered, 'setup-now')), '1 of 1 ready to add (waits until sync runs).');
    assert.equal(findById(rendered, 'setup-breakdown'), undefined);
    assert.equal(textOf(findById(rendered, 'setup-future')), 'Turns on ‘Add found items automatically’: each Sync once adds any ready items then, and turning on Automatic sync adds items as they become ready, including in tools you add later (differing copies wait for your choice).');
    assert.equal(textOf(findById(rendered, 'overview-sync-off')), 'Automatic sync is off. If you choose ‘Add found items automatically’, nothing is added until you turn on Automatic sync or press Sync once.');
    assert.equal(textOf(findById(rendered, 'setup-undo-note')), 'You can undo this.');
    assert.equal(textOf(findById(rendered, 'setup-question-info-card')), 'The ready item goes to compatible managed tools that lack it. Undo takes back the items it added, but for any changed since.');
    assert.equal(textOf(findById(rendered, 'overview-skills-usage')), '');
    assert.equal(findById(rendered, 'overview-kept'), undefined);
    // Needs-resume line names the renamed setting in lowercase.
    state.home = { ...state.home, sync: { ...state.home.sync, gate: { state: 'needs-resume', reason: 'Sync paused.' } } } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'setup-resume')), 'Sync paused. Resume Then Central Knot asks whether to add found items automatically.');
  } finally {
    state.usage = { state: 'reading', gen: 0 };
    await rm(base, { recursive: true, force: true });
  }
});

test('while the first usage reading runs, a kind’s card holds its usage line in its short words, the figure still to come', async () => {
  const base = await mkdtemp('/tmp/ck-overview-used-');
  try {
    state.page = 'overview';
    state.home = await homeWithNotes(base);
    state.usage = { state: 'reading', gen: 0 };
    draw();
    assert.equal(textOf(findById(rendered, 'overview-skills-usage')), 'Used in 30 days: …');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Yes with Automatic sync off: the band’s Sync once is the only one, and no lead stands above what needs doing; that band said on Settings, or closed, leaves the Overview’s own', async () => {
  const base = await mkdtemp('/tmp/ck-overview-yes-');
  try {
    state.page = 'overview';
    state.home = await homeWithNotes(base);
    answered = await homeWithNotes(base, true);
    draw();
    assert.equal(textOf(findById(rendered, 'overview-sync-off')), 'Automatic sync is off. If you choose ‘Add found items automatically’, nothing is added until you turn on Automatic sync or press Sync once.');
    findById(rendered, 'setup-yes')!.click();
    await idle();
    draw();
    assert.equal(state.outcome?.act?.id, 'outcome-sync-once');
    assert.equal(findById(rendered, 'overview-sync-off'), undefined);
    assert.equal(state.outcome?.text, 'The ‘Add found items automatically’ setting is on. Nothing is added until you press Sync once or turn on Automatic sync.');
    assert.doesNotMatch(textOf(rendered), /Open one below|Central Knot keeps/);
    assert.equal(findNode(rendered, el => el.classList.contains('overview-more')), undefined, 'no empty box under the tools');
    state.outcome = { ...state.outcome!, page: 'settings' };
    draw();
    assert.equal(textOf(findById(rendered, 'overview-sync-off')), 'Automatic sync is off: edits wait until you turn it on or Sync once.');
    assert.ok(findById(rendered, 'overview-sync-now'));
    closeResult();
    assert.equal(textOf(findById(rendered, 'overview-sync-off')), 'Automatic sync is off: edits wait until you turn it on or Sync once.');
    assert.ok(findById(rendered, 'overview-sync-now'));
  } finally {
    answered = undefined;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

const settle = () => new Promise(resolve => setImmediate(resolve));
const focused = () => (document.activeElement as unknown as FakeNode | null)?.attrs.id;
const band = () => findById(rendered, 'walkthrough');
const walkAt = () => textOf(findNode(band(), el => el.classList.contains('walk-place')));
/** A control pressed: focused, as a click does, then clicked. */
const press = (id: string) => { const control = findById(rendered, id)!; control.focus(); control.click(); };
/** A choice pressed and its click done (busy, then the walk's own step after it). */
const choose = async (id: string) => { press(id); await idle(); await settle(); };

/** A test on the Overview of a home whose skills' copies differ (homeWithCopies; `more` put in first), each choice taking Codex's copy. */
async function onCopies(run: (base: string) => Promise<void>, more?: (base: string) => Promise<void>) {
  const base = await mkdtemp('/tmp/ck-overview-walk-');
  try {
    await more?.(base);
    state.page = 'overview';
    state.home = await homeWithCopies(base);
    reread = () => homeView(base);
    choosing = { base };
    draw();
    await run(base);
  } finally {
    choosing = undefined;
    reread = undefined;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
}

test('Choose copies on the Overview: the walkthrough takes the line’s place, a copy’s file opens inside its question, a choice goes on to the next item’s latest copy, and the last chosen ends it, nothing waiting, the focus on the Overview’s button', () => onCopies(async () => {
  assert.deepEqual([textOf(findById(rendered, 'setup-question-title')), textOf(findById(rendered, 'setup-now')), findById(rendered, 'setup-choosing'), textOf(findById(rendered, 'setup-breakdown')), !!findById(findById(rendered, 'setup-breakdown'), 'setup-choose'), textOf(findById(rendered, 'setup-question-info-card'))],
    ['Sync skills, MCP servers and agents', '0 of 2 ready to add; nothing is added now.', undefined, '2 need a copy choice Choose copies', true,
      'Each item that becomes ready later goes to compatible managed tools that lack it. Undo takes back the items it added, but for any changed since; a copy you choose has its own Undo.']);
  press('setup-choose');
  assert.deepEqual([state.page, walkAt(), !!findById(band(), 'walk-use-skills-review-claude-cli'), findById(rendered, 'setup-choosing'), findById(rendered, 'setup-choose'), textOf(findById(rendered, 'setup-breakdown')), focused()],
    ['overview', ' · 1 of 2', true, undefined, undefined, '2 need a copy choice', 'walk-use-skills-review-codex-cli']);
  // Codex's card mark opens its copy inside the question, in the page's one file place; Escape closes it back to the mark.
  findById(band(), 'file-skills-review-walk-codex-cli')!.click();
  await settle();
  const panel = findById(findNode(band(), el => el.classList.contains('compare-block')), 'file-panel-overview');
  assert.equal(textOf(findNode(panel, el => el.tag === 'pre')), 'Found review in codex-cli');
  dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
  assert.deepEqual([findById(rendered, 'file-panel-overview'), !!band(), focused()], [undefined, true, 'file-skills-review-walk-codex-cli']);
  // Codex's copy chosen: review is taken in, and the walkthrough goes on to tidy, still on the Overview, its latest copy focused.
  await choose('walk-use-skills-review-codex-cli');
  assert.deepEqual([state.page, walkAt(), focused()], ['overview', ' · 2 of 2', 'walk-use-skills-tidy-codex-cli']);
  // The last chosen: the draw after its click ends the walk, and what it finished still moves the focus.
  await choose('walk-use-skills-tidy-codex-cli');
  assert.deepEqual([band(), findById(rendered, 'setup-choosing'), findById(rendered, 'setup-choose'), focused()], [undefined, undefined, undefined, 'nav-overview']);
}));

test('Choose copies on the Overview: a card’s mark says Open, the first word of its accessible name, while its copy is shut and while it is open in the question (pressed)', () => onCopies(async () => {
  press('setup-choose');
  const mark = () => findById(band(), 'file-skills-review-walk-codex-cli')!;
  const says = () => [textOf(mark()), mark().attrs['aria-label'], mark().attrs['aria-pressed']];
  assert.deepEqual(says(), ['Open', 'Open Codex’s copy of review', 'false']);
  mark().click();
  await settle();
  assert.deepEqual(says(), ['Open', 'Open Codex’s copy of review', 'true']);
  mark().click();
  await settle();
  assert.deepEqual(says(), ['Open', 'Open Codex’s copy of review', 'false']);
}));

test('Choose copies, Skip, then the last chosen: the walk ends, the breakdown counts the skipped item, and its inline Choose copy has the focus', () => onCopies(async () => {
  press('setup-choose');
  press('walk-skip');
  assert.deepEqual([walkAt(), focused()], [' · 2 of 2', 'walk-use-skills-tidy-codex-cli']);
  await choose('walk-use-skills-tidy-codex-cli');
  assert.deepEqual([band(), findById(rendered, 'setup-choosing'), textOf(findById(rendered, 'setup-now')), textOf(findById(rendered, 'setup-breakdown')), focused()],
    [undefined, undefined, '1 of 2 ready to add (waits until sync runs); 1 stays untouched.', '1 needs a copy choice Choose copy', 'setup-choose']);
}));

test('Use the latest for the rest moves only the walk it was pressed in: left and opened again while it runs, the new walk stays at what still waits, and the press keeps its result and Undo', () => onCopies(async () => {
  let release = () => {};
  choosing = { ...choosing!, making: true, held: new Promise<void>(resolve => { release = resolve; }) };
  press('setup-choose');
  assert.equal(walkAt(), ' · 1 of 3');
  press('walk-use-latest');
  await settle();
  press('walk-leave');
  press('setup-choose');
  release();
  await idle();
  await settle();
  // plain, with no dates to go by, was skipped by the press: the new walk still asks of it, as its first.
  assert.deepEqual([walkAt(), !!findById(band(), 'walk-use-skills-plain-claude-cli'), state.outcome?.text?.startsWith('Used the latest copy for 2 items. Skipped 1 with no dates'), state.outcome?.choices?.groups.length],
    [' · 1 of 1', true, true, 1]);
}, async base => {
  await putSkill(base, '.claude/skills', 'plain', 'Claude’s plain.', 5_000_000);
  await putSkill(base, '.codex/skills', 'plain', 'Codex’s plain.', 5_000_000);
}));

test('An open walk ends when a read leaves no tool managed: with the tools back, the breakdown asks again, the walk not reopened by itself', () => onCopies(async base => {
  press('setup-choose');
  assert.ok(band());
  state.home = { ...state.home!, sync: { ...state.home!.sync, managed: [] } };
  draw();
  assert.equal(band(), undefined);
  state.home = await homeView(base);
  draw();
  assert.deepEqual([band(), findById(rendered, 'setup-choosing'), textOf(findById(rendered, 'setup-now')), textOf(findById(rendered, 'setup-breakdown'))],
    [undefined, undefined, '0 of 2 ready to add; nothing is added now.', '2 need a copy choice Choose copies']);
}));

/** The view main reads once Yes is stored: the same files, Synchronize everything on, Automatic sync as `syncOn` says. */
const answeredView = async (base: string, syncOn: boolean) => ({ ...await homeView(base, true), syncOn });

test('Synchronize everything with copies that differ and Automatic sync on: the walkthrough opens in the line’s place at the first, the focus on its latest copy, under the switch-on’s result; Use the latest for the rest is offered only while more than one is left', () => onCopies(async base => {
  answered = await answeredView(base, true);
  try {
    press('setup-yes');
    await idle();
    await settle();
    assert.deepEqual([state.page, walkAt(), findById(rendered, 'setup-choosing'), !!findById(band(), 'walk-use-latest'), focused(), state.outcome?.text],
      ['overview', ' · 1 of 2', undefined, true, 'walk-use-skills-review-codex-cli', 'The ‘Add found items automatically’ setting is on.']);
    // The last one left: its own latest copy is the main button, so there is no rest to use the latest for.
    press('walk-skip');
    assert.deepEqual([walkAt(), findById(band(), 'walk-use-latest'), !!findById(band(), 'walk-skip')], [' · 2 of 2', undefined, true]);
    press('walk-leave');
  } finally {
    answered = undefined;
  }
}));

test('Synchronize everything with copies that differ and Automatic sync off: nothing is added until Sync once, so the line stays with its Choose copies and the walkthrough does not open', () => onCopies(async base => {
  answered = await answeredView(base, false);
  try {
    press('setup-yes');
    await idle();
    await settle();
    assert.deepEqual([band(), textOf(findById(rendered, 'setup-choosing')), state.outcome?.act?.id],
      [undefined, '2 found items have copies that differ and wait for your choice. Choose copies', 'outcome-sync-once']);
  } finally {
    answered = undefined;
  }
}));

test('Synchronize everything answered while the person went to another page and came back: the walkthrough opens, but the focus is not taken from where the person is', () => onCopies(async base => {
  answered = await answeredView(base, true);
  let release = () => {};
  yesHeld = new Promise<void>(resolve => { release = resolve; });
  try {
    press('setup-yes');
    await settle();
    // Another page opened and the Overview again: a new visit (app.ts showPage).
    state.visit += 1;
    release();
    await idle();
    await settle();
    assert.equal(walkAt(), ' · 1 of 2');
    assert.notEqual(focused(), 'walk-use-skills-review-codex-cli');
    press('walk-leave');
  } finally {
    yesHeld = undefined;
    answered = undefined;
  }
}));

test('Your tools: unsupported kinds keep their dash (?) and unread counts use per-cell amber ? infoMarks with no #overview-tools-key', async () => {
  const base = await mkdtemp('/tmp/ck-overview-dash-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true);
    // Codex takes no agents here: its Agents cell is the dash.
    state.home = { ...home, agents: { ...home.agents, tools: ['claude-cli'] } } as HomeView;
    draw();
    const dash = findById(rendered, 'overview-codex-cli-agents-reason')!;
    assert.deepEqual([textOf(dash), dash.attrs['aria-label'], textOf(findById(rendered, 'overview-codex-cli-agents-reason-card'))],
      ['—', 'About Codex Agents', 'Central Knot doesn’t handle agents for Codex.']);
    assert.equal(findById(rendered, 'overview-tools-key'), undefined);
    // Codex's skills couldn't be read (no reason string) and Claude Code's MCP couldn't be read (with unreadReasons) and Claude's plugin record unread.
    state.home = {
      ...state.home,
      skills: { ...state.home.skills, unread: ['codex-cli'] },
      mcp: { ...state.home.mcp, unread: ['claude-cli'], unreadReasons: { 'claude-cli': 'Invalid JSON in ~/.claude.json.' } },
      pluginRecordsUnread: ['claude-cli'],
    } as HomeView;
    draw();
    assert.equal(findById(rendered, 'overview-tools-key'), undefined);
    const codexSkills = findById(rendered, 'overview-codex-cli-skills-unread')!;
    assert.deepEqual([textOf(codexSkills), codexSkills.classList.contains('tools-unread'), codexSkills.attrs['aria-label'], textOf(findById(rendered, 'overview-codex-cli-skills-unread-card'))],
      ['?', true, '?, Codex skills couldn’t be read', 'Codex’s skills couldn’t be read.']);
    const claudeMcp = findById(rendered, 'overview-claude-cli-mcp-unread')!;
    assert.deepEqual([textOf(claudeMcp), claudeMcp.classList.contains('tools-unread'), claudeMcp.attrs['aria-label'], textOf(findById(rendered, 'overview-claude-cli-mcp-unread-card'))],
      ['?', true, '?, Claude Code MCP servers couldn’t be read', 'Claude Code’s MCP servers couldn’t be read: Invalid JSON in ~/.claude.json.']);
    const claudePlug = findById(rendered, 'overview-claude-cli-plugins-unread')!;
    assert.deepEqual([textOf(claudePlug), claudePlug.classList.contains('tools-unread'), claudePlug.attrs['aria-label'], textOf(findById(rendered, 'overview-claude-cli-plugins-unread-card'))],
      ['?', true, '?, Claude Code Plugins couldn’t be read', 'What Claude Code has installed isn’t known: its own record of its plugins couldn’t be read.']);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Your tools: with a usage reading, Antigravity sessions says Not read, non-plugin tools say Items only, and unread/partial sessions use per-cell ? infoMarks with no key', async () => {
  const base = await mkdtemp('/tmp/ck-overview-sessions-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true), managed: HarnessId[] = [...tools, 'pi-cli', 'opencode-cli', 'antigravity-cli'];
    state.home = { ...home, sync: { ...home.sync, managed, present: managed }, agents: { ...home.agents, tools: ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] } } as HomeView;
    const read = (tool: HarnessId, extra: Record<string, unknown> = {}) => ({ tool, tells: { skill: 'sure' as const }, sessions: 0, recent: 0, used: [], ...extra });
    state.usage = { state: 'ready', gen: 1, data: { at: new Date().toISOString(), tools: [read('claude-cli'), read('codex-cli'), read('pi-cli'), read('opencode-cli')] } };
    draw();
    const sessions = findById(rendered, 'overview-antigravity-cli-sessions-reason')!;
    assert.deepEqual([textOf(sessions), sessions.attrs['aria-label'], textOf(findById(rendered, 'overview-antigravity-cli-sessions-reason-card'))],
      ['Not read', 'Not read, about Antigravity sessions', 'Central Knot doesn’t read Antigravity’s session history yet.']);
    for (const [tool, label] of [['pi-cli', 'Pi'], ['opencode-cli', 'OpenCode'], ['antigravity-cli', 'Antigravity']] as const) {
      const mark = findById(rendered, `overview-${tool}-plugins-reason`)!;
      assert.deepEqual([textOf(mark), mark.attrs['aria-label'], textOf(findById(rendered, `overview-${tool}-plugins-reason-card`))],
        ['Items only', `Items only, about ${label} Plugins`, `${label} takes a plugin’s items, not the plugin`]);
    }
    assert.equal(textOf(findById(rendered, 'overview-antigravity-cli-agents-reason')), '—', 'unsupported Agents stays an em dash');
    assert.equal(findById(rendered, 'overview-tools-key'), undefined, 'its sentence is no “?”');
    // Unread sessions and partial sessions (1 and 12) use per-cell infoMarks with singular/plural wording and no #overview-tools-key.
    state.usage = { state: 'ready', gen: 2, data: { at: new Date().toISOString(), tools: [
      read('claude-cli', { sessions: 1, recent: 1, unread: true }),
      read('codex-cli', { unread: true }),
      read('pi-cli', { sessions: 12, recent: 12, unread: true }),
    ] } };
    draw();
    assert.equal(findById(rendered, 'overview-tools-key'), undefined);
    const codexSess = findById(rendered, 'overview-codex-cli-sessions-unread')!;
    assert.deepEqual([textOf(codexSess), codexSess.attrs['aria-label'], textOf(findById(rendered, 'overview-codex-cli-sessions-unread-card'))],
      ['?', '?, Codex session history couldn’t be read', 'Codex’s session history couldn’t be read.']);
    const claudeSess = findById(rendered, 'overview-claude-cli-sessions-unread')!;
    assert.deepEqual([textOf(claudeSess), claudeSess.attrs['aria-label'], textOf(findById(rendered, 'overview-claude-cli-sessions-unread-card'))],
      ['1 ?', '1 ?, only part of Claude Code’s session history could be read', 'Only part of Claude Code’s session history could be read. 1 was counted; there may be more.']);
    const piSess = findById(rendered, 'overview-pi-cli-sessions-unread')!;
    assert.deepEqual([textOf(piSess), piSess.attrs['aria-label'], textOf(findById(rendered, 'overview-pi-cli-sessions-unread-card'))],
      ['12 ?', '12 ?, only part of Pi’s session history could be read', 'Only part of Pi’s session history could be read. 12 were counted; there may be more.']);
    state.usage = { state: 'failed', gen: 3 };
    draw();
    const cell = findNode(rendered, el => el.tag === 'tr' && el.dataset.tool === 'antigravity-cli');
    assert.deepEqual([findById(rendered, 'overview-antigravity-cli-sessions-reason'), textOf(findNode(cell, el => el.className.includes('tools-sessions')))], [undefined, '']);
  } finally {
    state.usage = { state: 'reading', gen: 0 };
    await rm(base, { recursive: true, force: true });
  }
});

test('first launch cards say none synced yet while setup asks, none synced once answered with no live library entry, and none on only when retained Off entries exist', async () => {
  const base = await mkdtemp('/tmp/ck-overview-none-');
  try {
    state.page = 'overview';
    const summaryOf = () => textOf(findNode(findNode(rendered, el => el.classList.contains('kind-card') && !!findById(el, 'overview-skills')), el => el.classList.contains('kind-card-summary')));
    // Unanswered setup with empty library: none synced yet.
    const fresh = await homeWithNotes(base);
    state.home = fresh;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced yet');
    // Tombstone only in library while unanswered: still empty for inLibrary(), so none synced yet.
    state.home = { ...fresh, skills: { ...fresh.skills, library: { gone: { on: false, deleted: true, except: [], applied: {} } } } } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced yet');
    // Retained Off item in library: library is non-empty, so none on.
    state.home = { ...fresh, skills: { ...fresh.skills, library: { kept: { on: false, except: [], applied: {} } } } } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none on');
    // Partial deletion (tombstone + surviving retained Off entry): still none on.
    state.home = { ...fresh, skills: { ...fresh.skills, library: { gone: { on: false, deleted: true, except: [], applied: {} }, kept: { on: false, except: [], applied: {} } } } } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none on');
    // Question declined (syncEverything false) with empty library: none synced.
    const declined = await homeWithNotes(base, false);
    state.home = declined;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced');
    // Declined with tombstone-only library: still zero live entries, so none synced.
    state.home = { ...declined, skills: { ...declined.skills, library: { gone: { on: false, deleted: true, except: [], applied: {} } } } } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced');
    // Answered Yes with nothing added (zero live entries): none synced.
    state.home = await homeWithNotes(base, true);
    draw();
    assert.equal(summaryOf(), '1 skill · none synced');
    // Waiting for Resume (asksNow !== 'question') with empty library: none synced.
    state.home = { ...fresh, sync: { ...fresh.sync, gate: { state: 'needs-resume', reason: 'Resume first.' } } } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced');
    // Plugin-only fresh kind: none synced yet before answering, none synced after declining, keeping plugin count.
    const pluginItems = [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'skill', name: 'plug-one' }] }];
    state.home = { ...fresh, skills: { ...fresh.skills, items: [], library: {} }, pluginItems } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced yet · 1 from plugins');
    state.home = { ...declined, skills: { ...declined.skills, items: [], library: {} }, pluginItems } as unknown as HomeView;
    draw();
    assert.equal(summaryOf(), '1 skill · none synced · 1 from plugins');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview kind card sync state links N found, not added to Library Found for that kind, preserves precedence, and excludes retained Off and standalone plugin rows', async () => {
  const base = await mkdtemp('/tmp/ck-overview-sync-state-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, false);
    const makeFact = (key: string, overrides: Record<string, unknown> = {}) => ({
      key, name: key, description: '', on: false, copies: { 'claude-cli': { hash: `h-${key}` } }, except: [], cannot: {}, edited: [],
      ...overrides,
    });
    const onFact = makeFact('alpha', { on: true, copies: { 'claude-cli': { hash: 'h-alpha' }, 'codex-cli': { hash: 'h-alpha' } } });
    const foundOne = makeFact('local-one', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-local-one' } }, rule: { take: { harness: 'claude-cli', hash: 'h-local-one' } } } });
    const foundTwo = makeFact('local-two', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-local-two' } }, rule: { leave: 'deleted' } } });
    const retainedOff = makeFact('kept-off', { on: false });
    const liveOn = { key: 'alpha', name: 'alpha', on: true, except: [], applied: { 'claude-cli': 'h-alpha', 'codex-cli': 'h-alpha' } };
    const liveOff = { key: 'kept-off', name: 'kept-off', on: false, except: [], applied: {} };
    const tombstone = { key: 'local-two', name: 'local-two', on: false, deleted: { at: '2026-11-28T00:00:00Z' }, except: [], applied: {} };
    const stateNode = (kind: 'skills' | 'mcp' | 'agents' = 'skills') => findNode(findNode(rendered, el => el.classList.contains('kind-card') && !!findById(el, `overview-${kind}`)), el => el.classList.contains('kind-card-state'));
    const stateInfo = (kind: 'skills' | 'mcp' | 'agents' = 'skills') => {
      const node = stateNode(kind);
      const btn = node ? findNode(node, el => el.tag === 'button') : undefined;
      const text = node ? textOf(node) : '';
      const ariaLabel = btn?.attrs['aria-label'] ?? null;
      return node ? { text, classes: node.className.split(/\s+/).filter(Boolean), hasIcon: !!node.querySelector('svg'), linkId: btn?.attrs.id ?? null, ariaLabel, containsVisible: ariaLabel ? ariaLabel.includes(text) : null, linkClasses: btn ? btn.className.split(/\s+/).filter(Boolean) : [] } : null;
    };

    // On + ordinary Found: Found shortcut link inside .kind-card-state.tone-muted, elevated with .kind-card-link and accessible name containing visible text + kind.
    const onMcp = makeFact('docs', { on: true });
    const foundMcp = makeFact('local-srv');
    state.home = { ...home, syncOn: true, skills: { ...home.skills, items: [onFact, foundOne], library: { alpha: liveOn } }, mcp: { ...home.mcp, items: [onMcp, foundMcp], library: { docs: liveOn } } } as unknown as HomeView;
    draw();
    assert.deepEqual(stateInfo('skills'), { text: '1 found, not added', classes: ['kind-card-state', 'tone-muted'], hasIcon: true, linkId: 'overview-skills-found', ariaLabel: '1 found, not added, Skills', containsVisible: true, linkClasses: ['kind-card-link', 'kind-card-sorted'] });
    assert.deepEqual(stateInfo('mcp'), { text: '1 found, not added', classes: ['kind-card-state', 'tone-muted'], hasIcon: true, linkId: 'overview-mcp-found', ariaLabel: '1 found, not added, MCP servers', containsVisible: true, linkClasses: ['kind-card-link', 'kind-card-sorted'] });

    // Clicking the Found shortcut opens Library at that kind and moves keyboard focus to its Found section heading.
    const prevQuery = document.querySelector;
    setRenderer(() => { rendered = (state.page === 'library' ? libraryPage() : overviewPage()) as unknown as FakeNode; });
    (document as unknown as { querySelector: (sel: string) => FakeNode | null }).querySelector = sel => {
      const match = /^#([^\s]+)\s+\[data-section="([^"]+)"\]$/.exec(sel);
      if (!match || !rendered) return null;
      const scope = findById(rendered, match[1]!);
      return scope ? findNode(scope, el => el.attrs['data-section'] === match[2]) ?? null : null;
    };
    try {
      findById(rendered, 'overview-skills-found')!.click();
      assert.equal(state.page, 'library');
      assert.equal(state.libraryKind, 'skills');
      const table = findById(rendered, 'table-library-skills')!;
      const heading = findNode(table, el => el.attrs['data-section'] === 'found')!;
      assert.equal(heading.tabIndex, -1);
      assert.equal(document.activeElement as unknown as FakeNode, heading);
    } finally {
      (document as unknown as { querySelector: typeof prevQuery }).querySelector = prevQuery;
      setRenderer(draw);
      state.page = 'overview';
    }

    // On + ordinary Found + surviving copy of a tombstoned key (rule leaves it out): counts both (2 found, not added).
    state.home = { ...home, syncOn: false, skills: { ...home.skills, items: [onFact, foundOne, foundTwo], library: { alpha: liveOn, 'local-two': tombstone } } } as unknown as HomeView;
    draw();
    assert.deepEqual(stateInfo(), { text: '2 found, not added', classes: ['kind-card-state', 'tone-muted'], hasIcon: true, linkId: 'overview-skills-found', ariaLabel: '2 found, not added, Skills', containsVisible: true, linkClasses: ['kind-card-link', 'kind-card-sorted'] });

    // On + retained Off + standalone plugin row (zero Found facts): only the configuration copies are compared.
    state.home = {
      ...home,
      pluginItems: [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'skill', name: 'plug-only' }] }],
      skills: { ...home.skills, items: [onFact, retainedOff], library: { alpha: liveOn, 'kept-off': liveOff } },
    } as unknown as HomeView;
    draw();
    assert.deepEqual(stateInfo(), { text: 'Copies in sync', classes: ['kind-card-state', 'tone-muted'], hasIcon: false, linkId: null, ariaLabel: null, containsVisible: null, linkClasses: [] });

    // Pending change (including Off item with pending removal) takes precedence over Found and copy choices.
    const pendingOff = makeFact('kept-off', { on: false, plan: { write: [], remove: ['claude-cli'], ownCopy: [], current: [] } });
    const copyChoice = makeFact('clash', { takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } } });
    state.home = { ...home, skills: { ...home.skills, items: [onFact, pendingOff, foundOne, copyChoice], library: { alpha: liveOn, 'kept-off': liveOff } } } as unknown as HomeView;
    draw();
    assert.deepEqual(stateInfo(), { text: '1 change waiting to sync', classes: ['kind-card-state', 'tone-warning'], hasIcon: true, linkId: null, ariaLabel: null, containsVisible: null, linkClasses: [] });

    // On + 4 Found items including a differing copy: reports "4 found, not added" link.
    const foundThree = makeFact('local-three', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-local-three' } }, rule: { take: { harness: 'claude-cli', hash: 'h-local-three' } } } });
    state.home = { ...home, syncOn: true, skills: { ...home.skills, items: [onFact, foundOne, foundTwo, foundThree, copyChoice], library: { alpha: liveOn, 'local-two': tombstone } } } as unknown as HomeView;
    draw();
    assert.deepEqual(stateInfo(), { text: '4 found, not added', classes: ['kind-card-state', 'tone-muted'], hasIcon: true, linkId: 'overview-skills-found', ariaLabel: '4 found, not added, Skills', containsVisible: true, linkClasses: ['kind-card-link', 'kind-card-sorted'] });

    // Defensive: On + zero Found facts with a copy-choice fact never claims All in sync.
    const libChoice = makeFact('clash', { takeInAnswers: { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } } });
    state.home = { ...home, skills: { ...home.skills, items: [onFact, libChoice], library: { alpha: liveOn, clash: liveOff } } } as unknown as HomeView;
    draw();
    assert.equal(stateInfo(), null);

    // Unseen copy takes precedence over pending and Found: returns no status.
    const unseen = makeFact('mystery', { unseen: { 'claude-cli': 'Unreadable.' } });
    state.home = { ...home, skills: { ...home.skills, items: [onFact, pendingOff, foundOne, unseen], library: { alpha: liveOn, 'kept-off': liveOff } } } as unknown as HomeView;
    draw();
    assert.equal(stateInfo(), null);

    // Zero On facts + Found (including differing): no status.
    state.home = { ...home, skills: { ...home.skills, items: [foundOne, copyChoice], library: {} } } as unknown as HomeView;
    draw();
    assert.equal(stateInfo(), null);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview standalone copiesLine names a sole differing item, and Overview 1-of-1 walkthrough suppresses Skip while preserving undated note and Close focus restore', async () => {
  const base = await mkdtemp('/tmp/ck-overview-single-walk-');
  try {
    await putSkill(base, '.claude/skills', 'style-check', 'Claude copy.', 1_000_000);
    await putSkill(base, '.codex/skills', 'style-check', 'Codex copy.', 2_000_000);
    state.page = 'overview';
    state.home = await homeView(base, false);
    draw();

    // Standalone launcher names the sole item in the conflict line and renders a small outline Choose copy button with full accessible name.
    assert.equal(textOf(findById(rendered, 'setup-choosing')), 'style-check has copies that differ and waits for your choice. Choose copy');
    const chooseBtn = findById(rendered, 'setup-choose')!;
    assert.equal(textOf(chooseBtn), 'Choose copy');
    assert.equal(chooseBtn.attrs['aria-label'], 'Choose copy for style-check');
    assert.equal(chooseBtn.classList.contains('outline') && chooseBtn.classList.contains('small'), true);

    // Overview 1 of 1 (dated): hides Skip and its explanatory note; Close ends walk and restores focus to #setup-choose.
    press('setup-choose');
    assert.deepEqual([walkAt(), findById(band(), 'walk-skip'), findById(band(), 'walk-note'), !!findById(band(), 'walk-leave')],
      [' · 1 of 1', undefined, undefined, true]);
    press('walk-leave');
    assert.deepEqual([band(), textOf(findById(rendered, 'setup-choose')), focused()],
      [undefined, 'Choose copy', 'setup-choose']);

    // Overview 1 of 1 (undated): still hides Skip, keeps concise "No dates to go by.", and Close restores focus.
    await putSkill(base, '.claude/skills', 'style-check', 'Claude copy.', 5_000_000);
    await putSkill(base, '.codex/skills', 'style-check', 'Codex copy.', 5_000_000);
    state.home = await homeView(base, false);
    draw();
    press('setup-choose');
    assert.deepEqual([walkAt(), findById(band(), 'walk-skip'), textOf(findById(band(), 'walk-note'))],
      [' · 1 of 1', undefined, 'No dates to go by.']);
    // Non-Overview caller (e.g. Library) at 1 of 1 retains Skip and full note.
    state.page = 'library';
    const libBand = walkthroughBand(['skills'], () => null) as unknown as FakeNode;
    assert.deepEqual([!!findById(libBand, 'walk-skip'), textOf(findById(libBand, 'walk-note'))],
      [true, 'No dates to go by: choose one, or skip it. Skip changes no copy.']);
    state.page = 'overview';
    draw();
    press('walk-leave');
    assert.deepEqual([band(), focused()], [undefined, 'setup-choose']);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('usage strip puts the actionable unused link first in DOM order when unused items exist, and omits it when zero', async () => {
  const base = await mkdtemp('/tmp/ck-overview-unused-order-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true);
    const oldAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
    const onSkill = { ...home.skills.items[0]!, on: true, copies: { 'claude-cli': { ...home.skills.items[0]!.copies['claude-cli']!, modified: oldAt } } };
    state.home = { ...home, skills: { ...home.skills, items: [onSkill], library: { [onSkill.key]: { on: true, except: [], applied: { 'claude-cli': 'h1' }, versions: [{ at: oldAt }] } } } } as unknown as HomeView;
    state.usage = { state: 'ready', gen: 1, data: { at: new Date().toISOString(), tools: [{ tool: 'claude-cli', tells: { skill: 'sure' }, sessions: 3, recent: 3, used: [], from: oldAt }] } };
    draw();
    const collected = findNode(rendered, el => el.classList.contains('overview-usage-text') && !el.classList.contains('band-unshown'))!;
    const children = collected.children.filter((c): c is FakeNode => typeof c === 'object' && !!c && 'tag' in c);
    assert.equal(children[0]?.attrs.id, 'overview-unused', 'unused link is first element in collected usage strip');
    assert.equal(children[0]?.classList.contains('overview-unused-btn'), true);
    assert.equal(textOf(children[0]), 'No use seen in 30 days: 1');
    assert.equal(children[1]?.classList.contains('overview-usage-meta'), true, 'metadata group follows the unused link');
    assert.ok(findById(children[1], 'overview-collect-usage'), 'refresh link lives in metadata group after unused link');
    // Zero unused items: unused link omitted, metadata remains.
    state.usage = { state: 'ready', gen: 2, data: { at: new Date().toISOString(), tools: [{ tool: 'claude-cli', tells: { skill: 'sure' }, sessions: 3, recent: 3, used: [{ kind: 'skill', name: onSkill.name, last: new Date().toISOString(), sessions: [0, 1] }], from: oldAt }] } };
    draw();
    assert.equal(findById(rendered, 'overview-unused'), undefined);
    assert.ok(findById(rendered, 'overview-collect-usage'));
  } finally {
    state.usage = { state: 'reading', gen: 0 };
    await rm(base, { recursive: true, force: true });
  }
});

test('First-launch overlap note lives in #setup-question-info-card (singular and plural, counting each Found row once) and stays out of #setup-breakdown', async () => {
  const base = await mkdtemp('/tmp/ck-overview-overlap-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base);
    const makeFound = (key: string, name = key) => ({
      key, name, description: '', on: false, copies: { 'claude-cli': { hash: `h-${key}` } }, except: [], cannot: {}, edited: [],
      takeInAnswers: { click: { take: { harness: 'claude-cli', hash: `h-${key}` }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: `h-${key}` }, chosen: false } },
    });
    // Non-overlap + MCP case mismatch (Docs vs docs: MCP is exact-case): no overlap note in breakdown or card.
    state.home = {
      ...home,
      agents: { ...emptyKind, items: [makeFound('local-agent')] },
      mcp: { ...emptyKind, items: [makeFound('docs', 'Docs')] },
      pluginItems: [{ tool: 'claude-cli', plugin: 'doc-kit', marketName: 'team', items: [{ kind: 'agent', name: 'other-agent' }, { kind: 'mcp', name: 'docs' }] }],
    } as unknown as HomeView;
    draw();
    assert.doesNotMatch(textOf(findById(rendered, 'setup-breakdown')), /shares? a? ?names? with/);
    assert.doesNotMatch(textOf(findById(rendered, 'setup-question-info-card')), /shares? a? ?names? with/);

    // 1 overlapping agent (case-insensitive via samePart), matched in 2 plugins: still counted once, in card only!
    state.home = {
      ...home,
      agents: { ...emptyKind, items: [makeFound('sql-reviewer', 'SQL-Reviewer')] },
      pluginItems: [
        { tool: 'claude-cli', plugin: 'doc-kit', marketName: 'team', items: [{ kind: 'agent', name: 'sql-reviewer' }] },
        { tool: 'codex-cli', plugin: 'other-kit', marketName: 'team', items: [{ kind: 'agent', name: 'sql-reviewer' }] },
      ],
    } as unknown as HomeView;
    draw();
    assert.doesNotMatch(textOf(findById(rendered, 'setup-breakdown')), /shares? a? ?names? with/);
    assert.match(textOf(findById(rendered, 'setup-question-info-card')), / 1 found item shares a name with a plugin item\.$/);

    // 2 overlapping Found items across kinds (1 skill + 1 exact-case MCP server): plural wording in card only.
    state.home = {
      ...home,
      skills: { ...home.skills, items: [makeFound('notes')] },
      mcp: { ...emptyKind, items: [makeFound('docs', 'docs')] },
      pluginItems: [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'skill', name: 'Notes' }, { kind: 'mcp', name: 'docs' }] }],
    } as unknown as HomeView;
    draw();
    assert.doesNotMatch(textOf(findById(rendered, 'setup-breakdown')), /shares? a? ?names? with/);
    assert.match(textOf(findById(rendered, 'setup-question-info-card')), / 2 found items share names with plugin items\.$/);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview Choosing copies notes OpenCode’s Claude Code shared-folder read route only when verified and enabled, suppressing missing, unmanaged, disabled, switch-problem, unread and own-copy cases', async () => {
  const base = await mkdtemp('/tmp/ck-overview-opencode-walk-');
  const sharedNote = 'OpenCode reads this skill from Claude Code’s skills folder.';
  try {
    await putSkill(base, '.claude/skills', 'review', 'Claude’s review.', 1_000_000);
    await putSkill(base, '.codex/skills', 'review', 'Codex’s review.', 9_000_000);
    const home = await homeView(base, false);
    const baseFact = home.skills.items.find(item => item.key === 'review')!;
    const openNote = (mutate: (h: HomeView, fact: Record<string, unknown>) => void) => {
      const next = structuredClone(home) as unknown as HomeView & { skills: { tools: HarnessId[]; unread: HarnessId[]; items: Record<string, unknown>[] } };
      next.sync.managed = ['claude-cli', 'codex-cli', 'opencode-cli'];
      next.skills.tools = ['claude-cli', 'codex-cli', 'opencode-cli'];
      const fact = next.skills.items.find(item => item.key === 'review')! as unknown as Record<string, unknown>;
      fact.loads = { ...(baseFact.loads ?? {}), 'opencode-cli': { folder: 'review', name: 'review', skillFile: '/tmp/SKILL.md', switchedOff: false, in: 'claude-cli' } };
      fact.readsFrom = { 'opencode-cli': 'claude-cli' };
      mutate(next, fact);
      state.page = 'overview';
      state.home = next;
      draw();
      press('setup-choose');
      const note = textOf(findNode(band(), el => el.classList.contains('compare-note')));
      press('walk-leave');
      return note;
    };
    // Verified enabled route: shows OpenCode shared-folder note.
    assert.ok(openNote(() => {}).includes(sharedNote));
    // Missing Claude Code load: suppressed.
    assert.ok(!openNote((_, f) => { delete (f.loads as Record<string, unknown>)['opencode-cli']; }).includes(sharedNote));
    // Unmanaged OpenCode: suppressed.
    assert.ok(!openNote(h => { h.skills.tools = ['claude-cli', 'codex-cli']; }).includes(sharedNote));
    // Disabled (switchedOff): suppressed.
    assert.ok(!openNote((_, f) => { (f.loads as Record<string, { switchedOff: boolean }>)['opencode-cli']!.switchedOff = true; }).includes(sharedNote));
    // Switch problem on OpenCode: suppressed.
    assert.ok(!openNote((_, f) => { f.switchProblem = { 'opencode-cli': { file: 'opencode.json', reason: 'invalid JSON' } }; }).includes(sharedNote));
    // Unread OpenCode skills: suppressed.
    assert.ok(!openNote(h => { h.skills.unread = ['opencode-cli']; }).includes(sharedNote));
    // OpenCode own copy wins: suppressed.
    assert.ok(!openNote((_, f) => {
      (f.copies as Record<string, unknown>)['opencode-cli'] = { hash: 'h-oc', directory: '/oc', rootLabel: '', lines: 1, modified: '', summary: '', writable: true, folder: 'review' };
      (f.loads as Record<string, { in: string }>)['opencode-cli']!.in = 'opencode-cli';
    }).includes(sharedNote));
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview Most used rows group name button and file mark sibling in column 1 with tabular session count in column 2', async () => {
  const base = await mkdtemp('/tmp/ck-overview-top-cols-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true);
    const nowAt = new Date().toISOString();
    state.home = home;
    state.usage = { state: 'ready', gen: 1, data: { at: nowAt, tools: [{ tool: 'claude-cli', tells: { skill: 'sure' }, sessions: 4, recent: 4, used: [{ kind: 'skill', name: 'notes', last: nowAt, sessions: [0, 1, 2, 3] }], from: nowAt }] } };
    draw();
    const row = findNode(findById(rendered, 'overview-skills-usage'), el => el.classList.contains('kind-card-top-row'))!;
    const kids = row.children.filter((c): c is FakeNode => typeof c === 'object' && !!c && 'tag' in c);
    const itemKids = kids[0]?.children.filter((c): c is FakeNode => typeof c === 'object' && !!c && 'tag' in c) ?? [];
    assert.deepEqual([
      kids.length, kids[0]?.classList.contains('kind-card-top-item'), itemKids.length,
      itemKids[0]?.classList.contains('kind-card-top-name'), itemKids[1]?.classList.contains('row-file-btn'),
      kids[1]?.classList.contains('kind-card-top-sessions'), textOf(kids[1]),
    ], [2, true, 2, true, true, true, '4 sessions']);
  } finally {
    state.usage = { state: 'reading', gen: 0 };
    await rm(base, { recursive: true, force: true });
  }
});

test('a skill file opened from a tool has a Skills heading without changing the Agents segment for Back', async () => {
  const base = await mkdtemp('/tmp/ck-file-heading-');
  try {
    state.home = await homeWithNotes(base, true);
    state.page = 'library';
    state.libraryKind = 'agents';
    state.libraryView = 'files';
    assert.equal(pageTitle(), 'Skills');
    state.libraryView = 'list';
    assert.equal(pageTitle(), 'Agents');
  } finally {
    state.libraryView = 'list';
    state.libraryKind = 'all';
    await rm(base, { recursive: true, force: true });
  }
});

test('a failed first read still offers the home menu', () => {
  const button = homeChooser(undefined) as unknown as FakeNode;
  assert.equal(button.attrs.popovertarget, 'homes');
  assert.equal(button.hasAttribute('disabled'), false);
});

test('independent read and write failures both have a route from Recent events', async () => {
  const base = await mkdtemp('/tmp/ck-event-problems-');
  try {
    const home = await homeWithNotes(base, true);
    home.skills.problems = ['Skill not read.'];
    home.sync.caughtUp = [{ item: 'docs', of: 'mcp', harness: 'codex-cli', outcome: 'failed', message: 'Could not write.' }];
    state.home = home;
    const actions = eventActions(home, undefined);
    assert.ok(findById(actions, 'events-problems'));
    assert.ok(findById(actions, 'events-writes'));
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('scope reports a shared reader and never presents an absent tool as an active exclusion', async () => {
  const base = await mkdtemp('/tmp/ck-scope-');
  const panel = Object.assign(makeElement('div'), { matches: () => true });
  extraIds.set('scope-panel', panel);
  try {
    const home = await homeWithNotes(base, true);
    const tools: HarnessId[] = ['claude-cli', 'opencode-cli'];
    home.sync.present = home.sync.managed = home.skills.tools = tools;
    const fact = home.skills.items[0]!;
    const except: HarnessId[] = ['opencode-cli', 'pi-cli'];
    Object.assign(fact, {
      on: true, except, takeInAnswers: undefined,
      anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy.' },
      readsFrom: { 'opencode-cli': 'claude-cli' },
      loads: { 'opencode-cli': { in: 'claude-cli', switchedOff: false } },
    });
    const hash = fact.copies['claude-cli']!.hash;
    home.skills.library.notes = { key: 'notes', name: 'notes', hash, on: true, except, applied: { 'claude-cli': hash }, own: {}, versions: [] };
    state.home = home;
    scopeButton(home);
    const line = textOf(findById(panel, 'exception-skills-notes'));
    assert.match(line, /also read by OpenCode/);
    assert.doesNotMatch(line, /Left out of OpenCode|Pi/);
    fact.except = ['pi-cli'];
    assert.doesNotMatch(textOf(scopeButton(home)), /exceptions/);
    assert.equal(findById(panel, 'exception-skills-notes'), undefined);
    // A plugin may supply the item in a tool with no standalone copy placed there.
    fact.except = ['opencode-cli'];
    fact.plugin = { 'opencode-cli': { plugin: 'kit', marketplace: 'tools' } };
    assert.doesNotMatch(textOf(scopeButton(home)), /exceptions/);
    assert.equal(findById(panel, 'exception-skills-notes'), undefined);
  } finally {
    extraIds.delete('scope-panel');
    await rm(base, { recursive: true, force: true });
  }
});

test('launch opens Recent events after either setup answer, even with sync off, and leaves setup and recovery on Overview', async () => {
  const base = await mkdtemp('/tmp/ck-first-window-');
  try {
    const home = await homeWithNotes(base);
    const launch = async (sync: HomeView['sync']) => {
      state.page = 'overview';
      startView = { ...home, sync };
      await startHome();
      return state.page;
    };
    const answered = { ...home.sync, syncEverything: false };
    assert.equal(await launch(home.sync), 'overview');
    assert.equal(await launch(answered), 'history');
    assert.equal(await launch({ ...answered, syncEverything: true }), 'history');
    assert.equal(await launch({ ...answered, managed: [] }), 'overview');
    assert.equal(await launch({ ...answered, gate: { state: 'needs-resume', reason: 'Resume first.' } }), 'overview');
    assert.equal(textOf(findById(rendered, 'resume')), 'Resume');
    assert.equal(findById(rendered, 'setup-question'), undefined);
    assert.equal(await launch({ ...answered, gate: { state: 'stopped', reason: 'Missing record.' } }), 'overview');
    assert.equal(await launch({ ...answered, access: { allowed: false, reason: 'Preview only' } }), 'overview');
  } finally {
    startView = null;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('startHome quiets only empty or benign no-change actual-home launches, keeping notices, catch-up, unmanaged-tools, and takeover launches visible', async () => {
  const base = await mkdtemp('/tmp/ck-overview-start-');
  try {
    const home = await homeWithNotes(base, true);
    const actualSnaps = home.snapshots.map(s => ({ ...s, probe: {} }));
    for (const label of ['This computer’s home', 'This Mac’s home']) {
      for (const empty of [true, false]) {
        state.page = 'overview';
        state.outcome = undefined;
        startView = { ...home, mode: 'actual', label, snapshots: actualSnaps, tookOver: undefined, skills: empty ? emptyKind : home.skills } as unknown as HomeView;
        await startHome();
        assert.equal(state.outcome, undefined, `ordinary actual-home launch (${label}, empty=${empty}) stores no Outcome`);
        assert.equal(state.said.quiet, true, `ordinary actual-home launch (${label}, empty=${empty}) is quiet`);
        assert.ok(announcement.dataset.text.startsWith(`Opened ${label}.`));
      }
    }
    // Populated launch with sync notices (omits "Nothing changed.") stays visible via tell.
    state.page = 'overview';
    state.outcome = undefined;
    startView = {
      ...home, mode: 'actual', label: 'This computer’s home', snapshots: actualSnaps, tookOver: undefined,
      skills: { ...home.skills, notices: [{ kind: 'taken-in', history: 'h-notice', item: 'notes', tool: 'claude-cli' }] },
    } as unknown as HomeView;
    await startHome();
    assert.ok(state.outcome, 'launch with sync notices stores an Outcome');
    assert.equal(state.said.quiet, false, 'launch with sync notices stays visible');
    assert.doesNotMatch(announcement.dataset.text, /Nothing changed\.$/);

    // Populated launch with catch-up (omits "Nothing changed.") stays visible via tell.
    state.page = 'overview';
    state.outcome = undefined;
    startView = {
      ...home, mode: 'actual', label: 'This computer’s home', snapshots: actualSnaps, tookOver: undefined,
      sync: { ...home.sync, caughtUp: [{ harness: 'codex-cli', outcome: 'written', of: 'skills', item: 'notes', message: '' }] },
    } as unknown as HomeView;
    await startHome();
    assert.ok(state.outcome, 'launch with catch-up stores an Outcome');
    assert.equal(state.said.quiet, false, 'launch with catch-up stays visible');
    assert.doesNotMatch(announcement.dataset.text, /Nothing changed\.$/);

    // Populated launch with no managed tools (!managed.length -> noToolManagedSentence) stays visible via tell.
    state.page = 'overview';
    state.outcome = undefined;
    startView = {
      ...home, mode: 'actual', label: 'This computer’s home', snapshots: actualSnaps, tookOver: undefined,
      sync: { ...home.sync, managed: [], present: ['claude-cli'], leftOut: ['claude-cli'] },
    } as unknown as HomeView;
    await startHome();
    assert.ok(state.outcome, 'launch with no managed tools stores an Outcome');
    assert.equal(state.said.quiet, false, 'launch with no managed tools stays visible');
    assert.match(announcement.dataset.text, /manages none of the tools here/);

    // Non-Overview routine launch with nothing changed is screen-reader-only on every page and at every width (no mark, no visible bar sentence).
    const markEl = makeElement('span') as FakeNode & { hidden: boolean };
    extraIds.set('message-mark', markEl);
    try {
      for (const mode of ['actual', 'custom'] as const) {
        state.page = 'library';
        state.outcome = undefined;
        startView = { ...home, mode, label: mode === 'actual' ? 'This computer’s home' : 'Backup home', snapshots: actualSnaps, tookOver: undefined } as unknown as HomeView;
        await startHome();
        assert.equal(state.outcome, undefined, `non-Overview routine launch (${mode}) stores no Outcome`);
        assert.equal(state.said.quiet, true, `non-Overview routine launch (${mode}) is screen-reader-only`);
        assert.equal(markEl.hidden, true, `routine launch (${mode}) leaves no status-bar mark`);
        assert.match(announcement.dataset.text, /Nothing changed\.$/);
      }

      // Takeover with a routine read says only the take-over sentences (no "Opened ... Nothing changed." tail).
      state.page = 'overview';
      state.outcome = undefined;
      const takeOverMsg = 'Took over this home. Central Knot managed it before. Its settings folder wasn’t found, so History is kept for as long as Central Knot Alpha keeps it; older entries go at its next change.';
      startView = { ...home, mode: 'actual', label: 'This Mac’s home', snapshots: actualSnaps, tookOver: takeOverMsg } as unknown as HomeView;
      await startHome();
      assert.ok(state.outcome, 'takeover launch stores an Outcome');
      assert.equal(state.said.quiet, false, 'takeover launch is announced visibly');
      assert.equal(markEl.hidden, false, 'takeover launch keeps the status-bar mark');
      assert.equal(announcement.dataset.text, takeOverMsg, 'routine takeover omits "Opened ... Nothing changed." tail');
      const firstSpan = findNode(announcement, el => el.className.split(/\s+/).includes('said-first'));
      const restSpan = findNode(announcement, el => el.className.split(/\s+/).includes('said-rest'));
      assert.equal(textOf(firstSpan), 'Took over this home.');
      assert.match(textOf(restSpan), /History is kept for as long as/);
      assert.doesNotMatch(textOf(restSpan), /Nothing changed|Opened This Mac/);

      // Takeover with a non-routine read (sync notice) still keeps the read summary after the take-over sentences.
      state.outcome = undefined;
      startView = {
        ...home, mode: 'actual', label: 'This Mac’s home', snapshots: actualSnaps, tookOver: takeOverMsg,
        skills: { ...home.skills, notices: [{ kind: 'taken-in', history: 'h-takeover', item: 'notes', tool: 'claude-cli' }] },
      } as unknown as HomeView;
      await startHome();
      assert.match(announcement.dataset.text, /Opened This Mac’s home\. Read /);
      assert.doesNotMatch(announcement.dataset.text, /Nothing changed\.$/);
    } finally {
      extraIds.delete('message-mark');
    }
  } finally {
    startView = null;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('first-setup Synchronize everything keeps its banner concise without a folded plugin-entry note', async () => {
  const base = await mkdtemp('/tmp/ck-overview-folded-');
  try {
    const baseHome = await homeWithNotes(base);
    const makeAgent = (key: string, plugin?: Record<string, { plugin: string; marketplace: string }>) => ({
      key, name: key, description: '', on: !!plugin, copies: { 'codex-cli': { hash: 'h1' } }, ...(plugin ? { plugin } : {}), except: [], cannot: {}, edited: [],
      takeInAnswers: plugin ? undefined : { click: { take: { harness: 'codex-cli', hash: 'h1' }, chosen: false }, rule: { take: { harness: 'codex-cli', hash: 'h1' }, chosen: false } },
    });
    const ev = (id: string) => [
      { id, at: '2026-12-01T10:00:00Z', kind: 'everything', item: '', key: '', tools: [], losers: [], everything: { on: true } },
      { id: `${id}-add`, at: '2026-12-01T10:00:01Z', kind: 'on', cause: 'sync-everything', itemKind: 'agent', item: 'sql-reviewer', key: 'sql-reviewer', tools: ['codex-cli'], losers: [], kept: { hash: 'h1', tool: 'codex-cli' } },
    ];
    const runCase = async (beforePlugins: unknown[], afterAgent: unknown, afterPlugins: unknown[], eventId: string, answering = true) => {
      state.page = 'overview';
      state.outcome = undefined;
      state.home = {
        ...baseHome, syncOn: true,
        agents: { ...emptyKind, items: [makeAgent('sql-reviewer')] },
        pluginItems: beforePlugins,
      } as unknown as HomeView;
      const after = {
        ...state.home,
        sync: { ...state.home.sync, syncEverything: true },
        agents: { ...emptyKind, items: [afterAgent], library: { 'sql-reviewer': { key: 'sql-reviewer', name: 'sql-reviewer', on: true, hash: 'h1', versions: [], except: [], applied: {} } } },
        pluginItems: afterPlugins,
      } as unknown as HomeView;
      historyEvents = ev(eventId);
      setResult = { view: after, event: eventId, reloads: [] };
      await switchSyncEverything(true, answering);
      return (state.outcome as { text?: string } | undefined)?.text ?? '';
    };

    const onePlug = [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'agent', name: 'sql-reviewer' }] }];
    assert.equal(
      await runCase(onePlug, makeAgent('sql-reviewer', { 'claude-cli': { plugin: 'kit', marketplace: 'team' } }), onePlug, 'ev-1'),
      'The ‘Add found items automatically’ setting is on. Added 1 item.',
    );

    const twoPlugs = [
      { tool: 'claude-cli', plugin: 'kit-a', marketName: 'team', items: [{ kind: 'agent', name: 'sql-reviewer' }] },
      { tool: 'copilot-cli', plugin: 'kit-b', marketName: 'team', items: [{ kind: 'agent', name: 'sql-reviewer' }] },
    ];
    assert.equal(
      await runCase(twoPlugs, makeAgent('sql-reviewer', { 'claude-cli': { plugin: 'kit-a', marketplace: 'team' }, 'copilot-cli': { plugin: 'kit-b', marketplace: 'team' } }), twoPlugs, 'ev-2'),
      'The ‘Add found items automatically’ setting is on. Added 1 item.',
    );

    // Same-name plugin stays standalone (no fact.plugin link): no folded sentence appended.
    assert.equal(
      await runCase(onePlug, { ...makeAgent('sql-reviewer'), on: true }, onePlug, 'ev-3'),
      'The ‘Add found items automatically’ setting is on. Added 1 item.',
    );

    // Non-first-setup switch (answering=false): no folded sentence appended.
    assert.equal(
      await runCase(onePlug, makeAgent('sql-reviewer', { 'claude-cli': { plugin: 'kit', marketplace: 'team' } }), onePlug, 'ev-4', false),
      'The ‘Add found items automatically’ setting is on. Added 1 item.',
    );

    // Plural added count (2 items) uses "Added 2 items.".
    historyEvents = [
      ...ev('ev-5'),
      { id: 'ev-5-add-2', at: '2026-12-01T10:00:02Z', kind: 'on', cause: 'sync-everything', itemKind: 'agent', item: 'sql-helper', key: 'sql-helper', tools: ['codex-cli'], losers: [], kept: { hash: 'h2', tool: 'codex-cli' } },
    ];
    setResult = { view: { ...baseHome, syncOn: true, sync: { ...baseHome.sync, syncEverything: true } } as unknown as HomeView, event: 'ev-5', reloads: [] };
    await switchSyncEverything(true, false);
    assert.equal((state.outcome as { text?: string } | undefined)?.text, 'The ‘Add found items automatically’ setting is on. Added 2 items.');

    // Turning off, refused, and busy status labels use the renamed setting.
    let releaseBusy = () => {};
    yesHeld = new Promise<void>(resolve => { releaseBusy = resolve; });
    setResult = { view: { ...baseHome, syncOn: true, sync: { ...baseHome.sync, syncEverything: false } } as unknown as HomeView, reloads: [] };
    const offRun = switchSyncEverything(false, false);
    assert.equal(state.busy, 'Turning off ‘Add found items automatically’…');
    releaseBusy();
    await offRun;
    assert.equal(announcement.dataset.text, 'The ‘Add found items automatically’ setting is off. New items found in tools wait for Add.');

    yesHeld = new Promise<void>(resolve => { releaseBusy = resolve; });
    setResult = { stopped: 'Preview only.', reloads: [] };
    const refusedRun = switchSyncEverything(true, false);
    assert.equal(state.busy, 'Turning on ‘Add found items automatically’…');
    releaseBusy();
    await refusedRun;
    assert.equal(announcement.dataset.text, 'The ‘Add found items automatically’ setting stayed as it was. Preview only.');
  } finally {
    yesHeld = undefined;
    setResult = undefined;
    historyEvents = [];
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('paintStatusMessage builds a keyboard-readable infoMark and fitStatusMessage picks full, sentence-1-plus-mark (.message-more), or sentence 1 as far as it fits beside the mark (.message-cut)', () => {
  const box = makeElement('div') as FakeNode & { scrollWidth: number; clientWidth: number };
  const mark = makeElement('span') as FakeNode & { hidden: boolean };
  const classes = new Set<string>();
  box.classList = {
    add: (...names: string[]) => { for (const name of names) classes.add(name); box.className = [...classes].join(' '); },
    remove: (...names: string[]) => { for (const name of names) classes.delete(name); box.className = [...classes].join(' '); },
    contains: (name: string) => classes.has(name),
    toggle: (name: string, on?: boolean) => { if (on ?? !classes.has(name)) classes.add(name); else classes.delete(name); box.className = [...classes].join(' '); },
  } as unknown as FakeNode['classList'];
  const region = announcement as FakeNode & { scrollHeight: number; clientHeight: number };
  const annClasses = new Set<string>();
  const origAnnClassList = announcement.classList;
  announcement.classList = {
    add: (...names: string[]) => { for (const name of names) annClasses.add(name); announcement.className = [...annClasses].join(' '); },
    remove: (...names: string[]) => { for (const name of names) annClasses.delete(name); announcement.className = [...annClasses].join(' '); },
    contains: (name: string) => annClasses.has(name),
    toggle: (name: string, on?: boolean) => { if (on ?? !annClasses.has(name)) annClasses.add(name); else annClasses.delete(name); announcement.className = [...annClasses].join(' '); },
  } as unknown as FakeNode['classList'];
  extraIds.set('status-message', box);
  extraIds.set('message-mark', mark);
  try {
    const full = 'Took over this home. Central Knot managed it before. Its settings folder wasn’t found.';
    announce(full);
    assert.equal(mark.hidden, false);
    const btn = findById(mark, 'message-mark-btn');
    const card = findById(mark, 'message-mark-btn-card');
    assert.ok(btn, 'keyboard-readable infoMark button rendered in #message-mark');
    assert.equal(btn!.attrs['aria-label'], 'About status message');
    assert.equal(btn!.attrs['aria-describedby'], 'message-mark-btn-card');
    assert.deepEqual([findNode(btn!, el => el.className.split(/\s+/).includes('message-mark-label')), textOf(btn!)], [undefined, ''],
      'the mark is the (i) alone, named About status message: no Message label in place of the message’s own words');
    assert.equal(textOf(card), full);
    assert.equal(card!.attrs.role, 'tooltip', 'text-only status card keeps role="tooltip"');

    const first = findNode(announcement, el => el.className.split(/\s+/).includes('said-first')) as FakeNode & { scrollWidth: number; clientWidth: number };
    // Fits whole: neither .message-more nor .message-cut.
    Object.assign(first, { scrollWidth: 200, clientWidth: 200 });
    Object.assign(region, { scrollHeight: 16, clientHeight: 16 });
    fitStatusMessage();
    assert.deepEqual([box.classList.contains('message-more'), box.classList.contains('message-cut')], [false, false]);

    // Sentence 1 fits, sentence 2 wraps -> .message-more (whole sentence 1 + mark).
    Object.assign(region, { scrollHeight: 32, clientHeight: 16 });
    fitStatusMessage();
    assert.deepEqual([box.classList.contains('message-more'), box.classList.contains('message-cut')], [true, false]);

    // Sentence 1 itself clips -> .message-cut (sentence 1 cut with … beside the mark: style.css).
    Object.assign(first, { scrollWidth: 240, clientWidth: 180 });
    fitStatusMessage();
    assert.deepEqual([box.classList.contains('message-more'), box.classList.contains('message-cut')], [false, true]);

    // A message with a link (e.g. Release notes) keeps that link reachable inside #message-mark-btn-card as a labelled region (not a tooltip).
    let openedNotes = 0;
    announce('Updated.', false, { label: 'Release notes', run: () => { openedNotes++; } });
    const linkCard = findById(mark, 'message-mark-btn-card');
    assert.equal(linkCard?.attrs.role, 'region', 'card holding a link uses role="region" instead of tooltip');
    assert.equal(linkCard?.attrs['aria-label'], 'Status message', 'region card is labelled');
    const cardLink = findById(mark, 'message-mark-link') as (FakeNode & { onclick?: () => void }) | undefined;
    assert.equal(textOf(cardLink), 'Release notes', 'link stays reachable in the mark card when cut');
    cardLink?.onclick?.();
    assert.equal(openedNotes, 1, 'clicking the card link invokes the message link handler');

    // Quiet announcement hides both text and mark and clears overflow classes.
    announce(full, true);
    assert.equal(mark.hidden, true);
    assert.deepEqual([box.classList.contains('message-more'), box.classList.contains('message-cut')], [false, false]);
  } finally {
    extraIds.clear();
    announcement.classList = origAnnClassList;
    announcement.className = '';
  }
});

test('infoMark pointer-leave timer stays open while focus is inside an interactive card, and still closes text-only cards', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const wirePopover = (node: FakeNode) => {
    let open = false;
    Object.assign(node, {
      isConnected: true,
      getBoundingClientRect: () => ({ left: 40, top: 40, right: 140, bottom: 60, width: 100, height: 20 }),
      matches: (sel: string) => sel === ':popover-open' && open,
      showPopover: () => { open = true; },
      hidePopover: () => { open = false; },
    });
    return () => open;
  };
  try {
    // 1. Card with a link: Tab onto mark -> Tab onto link -> mouse pointerleave -> after >200ms card stays open while link keeps focus.
    const linkEl = h('button.inline-link', { type: 'button', id: 'test-card-link' }, 'Release notes') as unknown as FakeNode;
    const interactiveWrap = infoMark('test-link-mark', 'status message', ['Updated.', ' ', linkEl as unknown as HTMLElement]) as unknown as FakeNode;
    const interactiveMark = findById(interactiveWrap, 'test-link-mark') as FakeNode & { onfocus?: (e: unknown) => void; onblur?: (e: unknown) => void };
    const interactiveCard = findById(interactiveWrap, 'test-link-mark-card') as FakeNode & { onpointerenter?: (e: unknown) => void; onpointerleave?: (e: unknown) => void; onfocusout?: (e: unknown) => void };
    wirePopover(interactiveMark);
    const interactiveOpen = wirePopover(interactiveCard);
    extraIds.set('test-link-mark', interactiveMark);
    extraIds.set('test-link-mark-card', interactiveCard);
    interactiveMark.focus();
    interactiveMark.onfocus?.({ relatedTarget: navOverview });
    assert.equal(interactiveOpen(), true, 'Tab onto mark opens card unpinned');
    linkEl.focus();
    interactiveMark.onblur?.({ relatedTarget: linkEl });
    assert.equal(interactiveOpen(), true, 'Tab into card link keeps card open');
    interactiveCard.onpointerenter?.({ pointerType: 'mouse' });
    interactiveCard.onpointerleave?.({ pointerType: 'mouse' });
    mock.timers.tick(300);
    assert.equal(interactiveOpen(), true, 'pointer-leave timer does not close card while focus is inside it');
    interactiveCard.onfocusout?.({ relatedTarget: navOverview });
    assert.equal(interactiveOpen(), false, 'Tabbing out of unpinned card still closes it');
    assert.equal(interactiveCard.attrs.role, 'region');
    assert.equal(interactiveCard.attrs['aria-label'], 'Status message');

    // 2. Plain text-only card (no control): hover opens after 300ms and pointerleave closes after 200ms as before.
    const plainWrap = infoMark('test-plain-mark', 'Start at sign-in', 'Only the installed app can start at sign-in.') as unknown as FakeNode;
    const plainMark = findById(plainWrap, 'test-plain-mark') as FakeNode & { onpointerenter?: (e: unknown) => void; onpointerleave?: (e: unknown) => void };
    const plainCard = findById(plainWrap, 'test-plain-mark-card') as FakeNode & { onpointerleave?: (e: unknown) => void };
    wirePopover(plainMark);
    const plainOpen = wirePopover(plainCard);
    extraIds.set('test-plain-mark', plainMark);
    extraIds.set('test-plain-mark-card', plainCard);
    assert.equal(plainCard.attrs.role, 'tooltip');
    navOverview.focus();
    plainMark.onpointerenter?.({ pointerType: 'mouse' });
    mock.timers.tick(350);
    assert.equal(plainOpen(), true, 'hover opens text-only card after 300ms');
    plainCard.onpointerleave?.({ pointerType: 'mouse' });
    mock.timers.tick(250);
    assert.equal(plainOpen(), false, 'pointer-leave timer still closes text-only card after 200ms');

    // 3. Real DOM elements expose HTMLCollection (iterable array-like without .some) on .children: plain spans stay tooltip and nested controls still get region.
    const htmlCollection = <T>(...items: T[]) => ({ ...items, length: items.length, [Symbol.iterator]: function* () { yield* items; } });
    const htmlCollectionSpan = Object.assign(h('span.plugin-icons-only-note', {}, 'Note'), { children: htmlCollection() }) as unknown as HTMLElement;
    const spanWrap = infoMark('test-span-mark', 'Every tool', ['Lead.', htmlCollectionSpan]) as unknown as FakeNode;
    assert.equal(findById(spanWrap, 'test-span-mark-card')?.attrs.role, 'tooltip');
    const nestedWrap = infoMark('test-nested-mark', 'status message', [Object.assign(h('span', {}), { children: htmlCollection(linkEl) }) as unknown as HTMLElement]) as unknown as FakeNode;
    assert.equal(findById(nestedWrap, 'test-nested-mark-card')?.attrs.role, 'region');
  } finally {
    closeInfoCard();
    extraIds.clear();
    mock.timers.reset();
  }
});

test('first-setup Choose items to add wraps openFoundItems so an event argument still opens Library All', async () => {
  const base = await mkdtemp('/tmp/ck-overview-choose-all-');
  try {
    state.page = 'overview';
    state.libraryKind = 'skills';
    const home = await homeWithNotes(base);
    state.home = home;
    answered = { ...home, sync: { ...home.sync, syncEverything: false } };
    draw();
    findById(rendered, 'setup-no')!.click();
    await idle();
    assert.equal(state.outcome?.act?.id, 'setup-choose-items');
    (state.outcome!.act!.run as (arg?: unknown) => void)({ type: 'click' });
    assert.equal(state.page, 'library');
    assert.equal(state.libraryKind, 'all');
  } finally {
    answered = undefined;
    state.outcome = undefined;
    state.page = 'overview';
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview Most used names open that kind sorted by Most used (30 days) for that visit with updated hover and saved Sort untouched', async () => {
  const base = await mkdtemp('/tmp/ck-overview-most-used-visit-');
  const origStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const bag = new Map<string, string>([['ck-items-by-last-updated', '1']]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => { bag.set(k, String(v)); },
      removeItem: (k: string) => { bag.delete(k); },
    },
  });
  const drawCurrent = () => { rendered = (state.page === 'library' ? libraryPage() : overviewPage()) as unknown as FakeNode; };
  try {
    setRenderer(drawCurrent);
    state.page = 'overview';
    state.libraryKind = 'all';
    const home = await homeWithNotes(base, true);
    const nowAt = new Date().toISOString();
    state.home = home;
    state.usage = {
      state: 'ready',
      gen: 1,
      data: {
        at: nowAt,
        tools: [{ tool: 'claude-cli', tells: { skill: 'sure' }, sessions: 4, recent: 4, used: [{ kind: 'skill', name: 'notes', last: nowAt, sessions: [0, 1, 2, 3] }], from: nowAt }],
      },
    };
    drawCurrent();
    const topBtn = findById(rendered, 'overview-skills-top-0')!;
    assert.ok(topBtn, 'Overview renders #overview-skills-top-0');
    assert.equal(topBtn.attrs.title, 'Opens notes’s row in the Library, sorted by most used');
    topBtn.click();
    assert.equal(state.page, 'library');
    assert.equal(state.libraryKind, 'skills');
    const orderSel = findById(rendered, 'item-order')!;
    const selected = findNode(orderSel, el => el.tag === 'option' && 'selected' in el.attrs) as (FakeNode & { value?: string }) | undefined;
    assert.equal(selected?.value, 'most-used');
    assert.equal(textOf(selected), 'Most used (30 days)');
    assert.ok(findNode(rendered, el => el.classList.contains('order-visiting')), 'Sort tinted for the visit');
    assert.equal(findNode(rendered, el => el.dataset?.key === 'skills-notes')?.attrs['aria-expanded'], 'true');
    assert.equal(bag.get('ck-items-by-last-updated'), '1');
    assert.equal(bag.get('ck-items-by-most-used'), undefined);

    // A left-over Find matching the item is cleared on Most used name arrival so Most used (30 days) applies rather than Best match.
    const findInput = findById(rendered, 'find') as FakeNode & { oninput?: (e: unknown) => void };
    findInput.oninput?.({ target: { value: 'notes' } });
    state.page = 'overview';
    drawCurrent();
    findById(rendered, 'overview-skills-top-0')!.click();
    assert.equal((findById(rendered, 'find') as FakeNode & { value?: string })?.value, '');
    const selectedAfterFind = findNode(findById(rendered, 'item-order'), el => el.tag === 'option' && 'selected' in el.attrs) as (FakeNode & { value?: string }) | undefined;
    assert.equal(selectedAfterFind?.value, 'most-used');
    assert.ok(findNode(rendered, el => el.classList.contains('order-visiting')), 'Sort tinted for the visit');
  } finally {
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', origStorage);
    else delete (globalThis as Record<string, unknown>).localStorage;
    setRenderer(draw);
    state.page = 'overview';
    state.libraryKind = 'all';
    state.usage = { state: 'reading', gen: 0 };
    await rm(base, { recursive: true, force: true });
  }
});

test('Your tools: count cells link to each tool tab with partsOf hovers, version tags show detectionLine, and amber read-problem button opens About', async () => {
  const base = await mkdtemp('/tmp/ck-overview-links-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true);
    const managed: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
    const copy = { hash: 'h1', directory: '/home/s', rootLabel: '~/.claude/skills' };
    const viaLoad = { folder: 'on-one', name: 'on-one', skillFile: '/home/s/SKILL.md', switchedOff: false, in: 'claude-cli' as HarnessId };
    state.home = {
      ...home,
      mode: 'actual',
      snapshots: [
        {
          harness: 'claude-cli', root: '/home/.claude', detection: 'Installed',
          probe: { state: 'ok', version: '2.1.330', detail: '' },
          app: { name: 'Claude desktop', version: '4.16336.0', carries: 'Code tab', carriedVersion: '2.1.317' },
          discovery: 'restricted', skills: [], issues: ['~/.claude/skills: folder could not be read.'],
        },
        {
          harness: 'codex-cli', root: '/home/.codex', detection: 'Version unknown',
          probe: { state: 'failed', detail: 'Version probe failed.' },
          discovery: 'missing', skills: [], issues: ['No user-wide skills folder found.'],
        },
        {
          harness: 'pi-cli', root: '/home/.pi', detection: 'App only',
          probe: { state: 'missing', detail: '' },
          app: { name: 'pi-gui (third-party)', version: '0.4.0', carries: '' },
          discovery: 'empty', skills: [], issues: [],
        },
        {
          harness: 'opencode-cli', root: '/home/.config/opencode', detection: 'Installed',
          probe: { state: 'ok', detail: '' },
          discovery: 'empty', skills: [], issues: [],
        },
      ],
      sync: { ...home.sync, managed, present: managed },
      skills: {
        ...home.skills,
        tools: managed,
        items: [
          { key: 'on-one', name: 'on-one', description: '', on: true, copies: { 'claude-cli': copy }, loads: { 'opencode-cli': viaLoad }, except: [], cannot: {}, edited: [] },
          { key: 'found-one', name: 'found-one', description: '', on: false, copies: { 'claude-cli': copy }, except: [], cannot: {}, edited: [] },
          { key: 'off-kept', name: 'off-kept', description: '', on: false, copies: { 'claude-cli': copy }, except: [], cannot: {}, edited: [] },
        ],
        library: {
          'on-one': { key: 'on-one', name: 'on-one', on: true, except: [], applied: { 'claude-cli': 'h1' } },
          'off-kept': { key: 'off-kept', name: 'off-kept', on: false, except: [], applied: {} },
        },
      },
      mcp: {
        ...emptyKind,
        tools: managed,
        items: [{ key: 'docs', name: 'docs', description: '', on: true, copies: { 'pi-cli': copy }, except: [], cannot: {}, edited: [] }],
        library: { docs: { key: 'docs', name: 'docs', on: true, except: [], applied: { 'pi-cli': 'h1' } } },
      },
      agents: { ...emptyKind, tools: managed },
      pluginItems: [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', items: [{ kind: 'skill', name: 'plug-a', description: '' }] }],
    } as unknown as HomeView;
    draw();

    // Claude Code Skills: 4 total (1 on, 1 found, not added, 1 off or kept out, 1 from plugins: sums to 4).
    const claudeSkills = findById(rendered, 'overview-claude-cli-skills')!;
    assert.deepEqual([claudeSkills.tag, claudeSkills.classList.contains('tools-count-link'), textOf(claudeSkills), claudeSkills.attrs.title, claudeSkills.attrs['aria-label']], [
      'button', true, '4',
      '1 on · 1 found, not added · 1 off or kept out · 1 from plugins. Opens Claude Code’s Skills tab.',
      'Claude Code: 4 skills (1 on · 1 found, not added · 1 off or kept out · 1 from plugins). Opens Claude Code’s Skills tab.',
    ]);
    claudeSkills.click();
    assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'claude-cli', 'skills']);
    state.page = 'overview'; state.harness = undefined;
    draw();

    // Known zero is clickable and opens that tool's tab (Codex Plugins 0).
    const codexPlugins = findById(rendered, 'overview-codex-cli-plugins')!;
    assert.deepEqual([codexPlugins.tag, textOf(codexPlugins), codexPlugins.attrs.title, codexPlugins.attrs['aria-label']], [
      'button', '0', 'Opens Codex’s Plugins tab.', 'Codex: 0 installed plugins. Opens Codex’s Plugins tab.',
    ]);
    codexPlugins.click();
    assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'codex-cli', 'plugins']);
    state.page = 'overview'; state.harness = undefined;
    draw();

    // OpenCode shared-folder count opens OpenCode's Skills tab with via hover.
    const ocSkills = findById(rendered, 'overview-opencode-cli-skills')!;
    assert.deepEqual([textOf(ocSkills), ocSkills.attrs.title], ['1', '1 read from Claude Code’s skills folder. Opens OpenCode’s Skills tab.']);

    // All-on count omits breakdown.
    const piMcp = findById(rendered, 'overview-pi-cli-mcp')!;
    assert.deepEqual([textOf(piMcp), piMcp.attrs.title, piMcp.attrs['aria-label']], [
      '1', 'Opens Pi’s MCP servers tab.', 'Pi: 1 MCP server. Opens Pi’s MCP servers tab.',
    ]);

    // Version tags: CLI+app hover, Version unknown, App only, Installed without version.
    const verIn = (tool: HarnessId) => findNode(findNode(rendered, el => el.tag === 'tr' && el.dataset.tool === tool), el => el.classList.contains('tools-version'));
    assert.deepEqual([textOf(verIn('claude-cli')), verIn('claude-cli')?.attrs.title], ['2.1.330', '2.1.330; Claude desktop 4.16336.0 (Code tab 2.1.317)']);
    assert.deepEqual([textOf(verIn('codex-cli')), verIn('codex-cli')?.attrs.title], ['Version unknown', 'Version unknown']);
    assert.deepEqual([textOf(verIn('pi-cli')), verIn('pi-cli')?.attrs.title], ['App only', 'pi-gui (third-party) 0.4.0 · no CLI found']);
    assert.deepEqual([textOf(verIn('opencode-cli')), verIn('opencode-cli')?.attrs.title], ['Installed', 'Installed']);

    // Amber read-problem mark opens an info card with each problem's own sentence and <Tool>’s About where About adds more; missing skills folder shows none.
    const probBtn = findById(rendered, 'overview-claude-cli-problems')!;
    const probCard = findById(rendered, 'overview-claude-cli-problems-card')!;
    const probAbout = findById(rendered, 'overview-claude-cli-problems-about')!;
    assert.deepEqual([probBtn.classList.contains('info-mark'), probBtn.attrs['aria-label'], probCard.attrs.role, findById(rendered, 'overview-codex-cli-problems')], [
      true, 'Claude Code: 1 read problem', 'region', undefined,
    ]);
    assert.match(textOf(probCard), /~\/\.claude\/skills: folder could not be read\./);
    assert.equal(textOf(probAbout), 'Claude Code’s About');
    probAbout.click();
    assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'claude-cli', 'about']);

    // Single-tool empty home says "Nothing found in this home yet.", not the second-tool sentence.
    state.page = 'overview'; state.harness = undefined;
    state.home = {
      ...home,
      sync: { ...home.sync, managed: ['claude-cli'], present: ['claude-cli'], syncEverything: false },
      skills: { ...emptyKind, tools: ['claude-cli'] }, mcp: { ...emptyKind, tools: ['claude-cli'] }, agents: { ...emptyKind, tools: ['claude-cli'] },
    } as unknown as HomeView;
    draw();
    assert.match(textOf(findNode(rendered, el => el.classList.contains('overview-lead'))), /Nothing found in this home yet\.$/);
  } finally {
    state.page = 'overview'; state.harness = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('Your tools: left-out tool stays in harnessIds order, all-left-out keeps actionable table without Open Harnesses, locked disables buttons, and arrival Leave out discloses Resume', async () => {
  const base = await mkdtemp('/tmp/ck-overview-leftout-');
  try {
    state.page = 'overview';
    const home = await homeWithNotes(base, true);
    const present: HarnessId[] = ['pi-cli', 'codex-cli', 'copilot-cli', 'claude-cli'];
    const managed: HarnessId[] = ['claude-cli', 'copilot-cli', 'pi-cli'];
    state.home = {
      ...home,
      sync: { ...home.sync, present, managed, arrived: [{ tool: 'pi-cli', since: '2026-12-01T00:00:00Z', copied: 2 }] },
    } as HomeView;
    draw();

    // Natural harnessIds order preserved with codex-cli left out in place between copilot-cli and pi-cli; #overview-left-out gone.
    const rows: FakeNode[] = [];
    const collectRows = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const el = node as FakeNode;
      if (el.tag === 'tr' && el.dataset.tool) rows.push(el);
      for (const child of el.children ?? []) collectRows(child);
    };
    collectRows(rendered);
    assert.deepEqual(rows.map(r => [r.dataset.tool, r.dataset.leftOut ?? null]), [
      ['claude-cli', null], ['copilot-cli', null], ['codex-cli', 'true'], ['pi-cli', null],
    ]);
    assert.equal(findById(rendered, 'overview-left-out'), undefined);
    const codexRow = rows[2]!;
    const outNote = findNode(codexRow, el => el.classList.contains('tools-out-note'))!;
    assert.deepEqual([textOf(outNote), outNote.attrs.title, outNote.attrs['aria-description']], [
      'Left out', 'Central Knot writes nothing here.', 'Central Knot writes nothing here.',
    ]);
    const manageCodex = findById(codexRow, 'overview-manage-codex-cli')!;
    assert.deepEqual([textOf(manageCodex), manageCodex.classList.contains('link'), manageCodex.attrs['aria-expanded'], manageCodex.attrs.title], [
      'Manage Codex', true, 'false', 'Review what managing Codex would change before turning it on.',
    ]);

    // Arrival line draws Leave Pi out as a small outline button (like Choose copy), not a link.
    const arrived = findById(rendered, 'overview-arrived-pi-cli')!;
    assert.equal(findById(arrived, 'overview-arrived-pi-cli-open'), undefined);
    const leaveBtn = findById(arrived, 'overview-arrived-pi-cli-leave')!;
    assert.deepEqual([arrived.classList.contains('overview-choosing'), leaveBtn.classList.contains('outline'), leaveBtn.classList.contains('small'), textOf(arrived), textOf(leaveBtn), leaveBtn.attrs.title], [
      true, true, true,
      'Central Knot now manages Pi. Copied 2 items. Leave Pi out',
      'Leave Pi out',
      'Stop writing in Pi. Its copies stay, and every item stays as it is.',
    ]);

    // When gate is needs-resume (unlocked), Resume is disclosed with why sync is waiting beside Leave Pi out before the click.
    state.home = {
      ...state.home,
      sync: { ...state.home.sync, gate: { state: 'needs-resume', reason: 'Resume first.' } },
    } as HomeView;
    draw();
    const resumeArrived = findById(rendered, 'overview-arrived-pi-cli')!;
    assert.match(textOf(resumeArrived), /Leave Pi out \(sync is waiting for Resume; this also resumes it\)/);
    assert.match(findById(resumeArrived, 'overview-arrived-pi-cli-leave')!.attrs.title ?? '', /This click resumes sync\./);

    // Preview-only home disables both Manage Codex and Leave Pi out with lock reason and omits Resume note.
    state.home = {
      ...state.home,
      sync: { ...state.home.sync, access: { allowed: false, reason: 'Preview only' }, gate: { state: 'needs-resume', reason: 'Resume first.' } },
    } as HomeView;
    draw();
    const lockedManage = findById(rendered, 'overview-manage-codex-cli')!;
    const lockedLeave = findById(rendered, 'overview-arrived-pi-cli-leave')!;
    assert.equal(lockedManage.disabled, true);
    assert.match(lockedManage.attrs.title ?? '', /Preview only:/);
    assert.match(lockedManage.attrs['aria-description'] ?? '', /Preview only:/);
    assert.equal(lockedLeave.disabled, true);
    assert.match(lockedLeave.attrs.title ?? '', /Preview only:/);
    assert.doesNotMatch(textOf(findById(rendered, 'overview-arrived-pi-cli')!), /resumes sync/);

    // All installed tools left out: concise lead (no enumeration) without #overview-open-harnesses, and actionable table with short "Left out" notes.
    state.home = {
      ...home,
      sync: { ...home.sync, present: ['claude-cli', 'codex-cli'], managed: [], arrived: [] },
    } as HomeView;
    draw();
    assert.equal(textOf(findNode(rendered, el => el.classList.contains('overview-lead'))), 'Central Knot manages none of the tools here.');
    assert.equal(findById(rendered, 'overview-open-harnesses'), undefined);
    assert.ok(findById(rendered, 'overview-manage-claude-cli'));
    assert.ok(findById(rendered, 'overview-manage-codex-cli'));

    // Zero installed tools: shows Choose another home and no table.
    state.home = { ...home, sync: { ...home.sync, present: [], managed: [], arrived: [] } } as HomeView;
    draw();
    assert.ok(findById(rendered, 'overview-choose-home'));
    assert.equal(findNode(rendered, el => el.classList.contains('tools-table')), undefined);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview sole differing item has a file mark opening under the line in Overview’s file panel; plural differing line has no mark', async () => {
  const base = await mkdtemp('/tmp/ck-overview-copies-file-');
  try {
    await putSkill(base, '.claude/skills', 'style-check', 'Claude style.', 1_000_000);
    await putSkill(base, '.codex/skills', 'style-check', 'Codex style.', 2_000_000);
    state.page = 'overview';
    state.visit += 1;
    state.home = await homeView(base, false);
    draw();
    const lineEl = findById(rendered, 'setup-choosing')!;
    const mark = findNode(lineEl, el => el.classList.contains('row-file-btn'));
    assert.ok(mark, 'sole differing item carries a file mark beside its name');
    mark!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const needs = findById(rendered, 'overview-needs')!;
    const at = needs.children.indexOf(findById(rendered, 'setup-choosing')!);
    const panel = needs.children[at + 1] as FakeNode | undefined;
    assert.equal(panel?.attrs.id, 'file-panel-overview', 'panel opens right under #setup-choosing using Overview’s file panel');
    assert.match(textOf(panel), /Found style-check in claude-cli/);

    // Plural differing line names no item and carries no file mark.
    await putSkill(base, '.claude/skills', 'tidy', 'Claude tidy.', 1_000_000);
    await putSkill(base, '.codex/skills', 'tidy', 'Codex tidy.', 2_000_000);
    state.home = await homeView(base, false);
    draw();
    assert.equal(findNode(findById(rendered, 'setup-choosing')!, el => el.classList.contains('row-file-btn')), undefined);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview warning card gives each read problem its file mark or path with Show in folder, and shows <Tool>’s About only when About adds more', async () => {
  const base = await mkdtemp('/tmp/ck-overview-warning-file-');
  try {
    const homeDir = join(base, 'home');
    await mkdir(join(homeDir, '.claude/skills/broken-skill'), { recursive: true });
    await writeFile(join(homeDir, '.claude/skills/broken-skill/SKILL.md'), '---\nname: [broken\n---\n\nRaw broken body.\n');
    const claudeSnap = await discover({ home: homeDir, mode: 'actual', harness: 'claude-cli', runProbes: false });
    const baseHome = await homeWithNotes(base, true);
    state.page = 'overview';
    state.visit += 1;
    shownFiles.length = 0;

    // 1. Readable broken skill: file mark opens raw SKILL.md in Overview's file panel under the tool's row; no redundant About link.
    state.home = {
      ...baseHome,
      mode: 'actual',
      snapshots: [
        { ...claudeSnap, detection: 'Installed', probe: { state: 'ok', version: '2.1.330', detail: '' } },
        { harness: 'codex-cli', root: join(homeDir, '.codex'), detection: 'Installed', probe: { state: 'ok', version: '0.171.0', detail: '' }, discovery: 'empty', skills: [], issues: [] },
      ],
      sync: { ...baseHome.sync, present: ['claude-cli', 'codex-cli'], managed: ['claude-cli', 'codex-cli'], arrived: [] },
    } as unknown as HomeView;
    draw();
    const card1 = findById(rendered, 'overview-claude-cli-problems-card')!;
    assert.match(textOf(card1), /broken-skill: Malformed YAML frontmatter\./);
    assert.equal(findById(rendered, 'overview-claude-cli-problems-about'), undefined, 'no About link when every problem has its file');
    const mark = findNode(card1, el => el.classList.contains('row-file-btn'));
    assert.ok(mark, 'broken-skill carries a file mark inside the warning card');
    mark!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const subRow = findNode(rendered, el => el.tag === 'tr' && el.dataset.issueFor === 'claude-cli');
    assert.ok(subRow && findById(subRow, 'file-panel-overview'), 'broken-skill opens in Overview’s file panel under Claude Code’s row');
    assert.match(textOf(subRow), /Found broken-skill in claude-cli/);

    // 2. Unreadable file/folder (path only, no directory): shows path and Show in folder; omits About link.
    const badPath = join(homeDir, '.claude/skills/locked-skill/SKILL.md');
    state.home = {
      ...state.home,
      snapshots: [
        { harness: 'claude-cli', root: join(homeDir, '.claude'), detection: 'Installed', probe: { state: 'ok', version: '2.1.330', detail: '' }, discovery: 'restricted', skills: [],
          issues: ['locked-skill: Permission restricted.'], issueFiles: [{ path: badPath }] },
        state.home.snapshots[1]!,
      ],
    } as unknown as HomeView;
    draw();
    const card2 = findById(rendered, 'overview-claude-cli-problems-card')!;
    const showBtn = findNode(card2, el => el.tag === 'button' && textOf(el) === 'Show in folder');
    assert.ok(showBtn, 'unreadable problem carries Show in folder');
    assert.equal(findById(rendered, 'overview-claude-cli-problems-about'), undefined, 'omits About when every problem carries path + Show in folder');
    showBtn!.click();
    assert.deepEqual(shownFiles, [badPath]);

    // 3. Problem without a file (where About adds Config folder / details): draws <Tool>’s About.
    state.home = {
      ...state.home,
      snapshots: [
        { harness: 'claude-cli', root: 'relative/claude', detection: 'Installed', probe: { state: 'ok', version: '2.1.330', detail: '' }, discovery: 'failed', skills: [],
          issues: ['CLAUDE_CONFIG_DIR is not absolute; root unknown. No default substituted.', 'Second problem.'] },
        state.home.snapshots[1]!,
      ],
    } as unknown as HomeView;
    draw();
    const card3 = findById(rendered, 'overview-claude-cli-problems-card')!;
    assert.match(textOf(card3), /CLAUDE_CONFIG_DIR is not absolute[\s\S]*Second problem\./, 'multi-problem warning card lists every problem');
    const aboutLink = findById(rendered, 'overview-claude-cli-problems-about');
    assert.equal(textOf(aboutLink), 'Claude Code’s About');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview makes left-out tool names clickable, clears stale tab filters on count landing, shows tools-mode-info and other-apps fold, keeps Caught up off Overview and routes Library folders link to About', async () => {
  const base = await mkdtemp('/tmp/ck-overview-step2-');
  try {
    const home = await homeWithNotes(base, true);
    state.home = {
      ...home,
      mode: 'fixture',
      sync: {
        ...home.sync,
        present: ['claude-cli', 'codex-cli'],
        managed: ['claude-cli'],
        caughtUp: [{ of: 'skills', item: 'notes', harness: 'claude-cli', outcome: 'written', message: '' }],
      },
      otherApps: [
        { name: 'T3 Code', version: '0.1.9-nightly.20261110.4478', says: 'Runs your tools for you.' },
        { name: 'VS Code', version: '1.99.0', says: 'Lists skills.' },
      ],
    } as unknown as HomeView;
    state.page = 'overview';
    state.harness = undefined;
    draw();

    // 1. Practice copy (?) sits beside YOUR TOOLS inside .tools-head; absent on actual.
    const head = findNode(rendered, el => el.classList.contains('tools-head'));
    assert.ok(head && findById(head, 'tools-mode-info'), 'tools-mode-info sits beside YOUR TOOLS');
    // 2. Caught up band stays on Harnesses, NOT on Overview.
    assert.equal(findById(rendered, 'caught-up-dismiss'), undefined, 'caughtUpBand must NOT render on Overview');
    // 3. Left-out tool name is a clickable button opening Harnesses on that tool.
    const outBtn = findById(rendered, 'overview-tool-codex-cli')!;
    assert.equal(outBtn?.tag, 'button', 'left-out tool name is a button');
    assert.equal(outBtn.attrs.title, 'Open Codex (left out)');
    outBtn.click();
    assert.deepEqual([state.page, state.harness], ['harnesses', 'codex-cli']);
    state.page = 'overview';
    draw();

    // 4. Also on <thisMachine> closed fold below .tools-table, no bespoke tooltip, opens to versions + says, resets closed on home switch.
    const foldEl = findById(rendered, 'other-apps')!;
    const toggleEl = findById(rendered, 'other-apps-toggle')!;
    assert.ok(foldEl && toggleEl, '#other-apps fold renders under tools table');
    assert.match(textOf(toggleEl), /^Also on this (Mac|computer): T3 Code, VS Code$/);
    assert.equal(toggleEl.attrs.title, undefined, 'no bespoke tooltip on other-apps fold');
    assert.equal('open' in foldEl.attrs, false, 'starts closed');
    (foldEl as FakeNode & { open?: boolean; ontoggle?: (e: unknown) => void }).open = true;
    (foldEl as FakeNode & { ontoggle?: (e: unknown) => void }).ontoggle!({ currentTarget: foldEl });
    assert.equal('open' in findById(rendered, 'other-apps')!.attrs, true, 'opens in place');
    assert.match(textOf(findById(rendered, 'other-apps')), /T3 Code 0\.1\.9-nightlyRuns your tools for you\./);
    state.home = { ...state.home, home: `${home.home}-other`, mode: 'actual', snapshots: home.snapshots.map(s => ({ ...s, probe: s.probe ?? { version: '1.0.0', detail: '' } })) } as unknown as HomeView;
    draw();
    assert.equal('open' in findById(rendered, 'other-apps')!.attrs, false, 'resets closed on home switch');
    assert.equal(findById(rendered, 'tools-mode-info'), undefined, 'tools-mode-info absent on actual home');

    // 5. Overview count click resets stale Find on the same tool's Skills tab.
    const { itemsTable } = await import('../src/matrix.ts');
    state.page = 'harnesses';
    state.harness = 'claude-cli';
    state.harnessTab = 'skills';
    const tabTree = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    const findBox = findById(tabTree, 'find') as FakeNode & { value?: string; oninput?: (e: unknown) => void };
    findBox.value = 'stale-query';
    findBox.oninput!({ target: findBox });
    state.page = 'overview';
    draw();
    findById(rendered, 'overview-claude-cli-skills')!.click();
    const afterLanding = itemsTable('skills', 'claude-cli') as unknown as FakeNode;
    assert.equal((findById(afterLanding, 'find') as FakeNode & { value?: string }).value ?? '', '', 'Overview count click clears stale same-tool Find');

    // 6. Library's "See which folders were read" lands on managed tool's About tab.
    state.home = { ...state.home, skills: { ...emptyKind, tools: ['claude-cli'] }, mcp: { ...emptyKind, tools: ['claude-cli'] }, agents: { ...emptyKind, tools: ['claude-cli'] } } as unknown as HomeView;
    state.page = 'library';
    const libTree = libraryPage() as unknown as FakeNode;
    findById(libTree, 'library-empty-tools')!.click();
    assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'claude-cli', 'about']);

    // 7. Plugin marketplaces' "See Harnesses" diagnostic links (#market-tools-0 and #plugins-no-tools) land on the target tool's About tab.
    const { pluginsPage } = await import('../src/pluginspage.ts');
    const { market, resetMarket } = await import('../src/pluginstate.ts');
    const { putPageData } = await import('../src/pagedata.ts');
    const { syncHarnessPlace } = await import('../src/places.ts');
    try {
      state.home = { ...state.home, sync: { ...state.home.sync, present: ['claude-cli', 'copilot-cli'], managed: ['claude-cli', 'copilot-cli'] } } as unknown as HomeView;
      putPageData(market.read, {
        home: state.home.home, canWrite: true, tools: ['claude-cli', 'copilot-cli'], clis: { 'claude-cli': true, 'copilot-cli': false },
        marketplaces: [{ source: '/m', name: 'team', kind: 'folder', sourceLabel: '/m', origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z',
          plugins: [{ name: 'alpha', description: 'Alpha.' }], states: { alpha: {} }, switches: {} }],
      } as never);
      state.page = 'plugins';
      state.harness = 'claude-cli';
      state.harnessTab = 'skills';
      const pTree = pluginsPage() as unknown as FakeNode;
      findById(pTree, 'market-tools-0')!.click();
      assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'copilot-cli', 'about']);

      putPageData(market.read, { home: state.home.home, canWrite: true, tools: [], clis: {}, marketplaces: [] } as never);
      state.page = 'plugins';
      state.harness = 'copilot-cli';
      state.harnessTab = 'skills';
      const noToolPlugins = pluginsPage() as unknown as FakeNode;
      findById(noToolPlugins, 'plugins-no-tools')!.click();
      assert.deepEqual([state.page, state.harness, state.harnessTab], ['harnesses', 'claude-cli', 'about']);

      // 8. "Open Harnesses" when all tools are left out follows resolveHarness (remembered tool, else first installed left-out tool).
      state.home = { ...state.home, sync: { ...state.home.sync, present: ['claude-cli', 'codex-cli'], managed: [], leftOut: ['claude-cli', 'codex-cli'] } } as unknown as HomeView;
      state.page = 'library';
      state.harness = 'codex-cli';
      const allOutLib = libraryPage() as unknown as FakeNode;
      findById(allOutLib, 'library-empty-open-harnesses')!.click();
      assert.deepEqual([state.page, syncHarnessPlace()], ['harnesses', { tool: 'codex-cli' }]);
      state.harness = undefined;
      assert.deepEqual(syncHarnessPlace(), { tool: 'claude-cli' });
    } finally {
      resetMarket();
    }
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview omits Open <Kind> on a whole-folder unreadable warning while keeping it on a damaged record', async () => {
  const base = await mkdtemp('/tmp/ck-overview-unread-link-');
  try {
    const folderMsg = 'Codex’s skills folder /home/.codex/skills is there but could not be read. Nothing changes there until it reads again.';
    const tomlMsg = '/home/.codex/config.toml could not be read as TOML, so its servers are not offered and it is never written.';
    const recordMsg = 'The skills record is damaged. Nothing was written or deleted. Put the record back, then try again.';
    const view = await homeWithNotes(base, true);
    state.page = 'overview';
    state.visit += 1;
    state.home = {
      ...view,
      skills: { ...view.skills, problems: [recordMsg, folderMsg], unread: ['codex-cli'], unreadReasons: { 'codex-cli': folderMsg } },
      mcp: { ...view.mcp, unread: ['codex-cli'], unreadReasons: { 'codex-cli': tomlMsg } },
    } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'overview-skills-problem-0-open')), 'Open Skills', 'damaged record keeps Open Skills');
    assert.equal(findById(rendered, 'overview-skills-problem-1-open'), undefined, 'whole-folder unreadable warning omits Open Skills');
    assert.equal(textOf(findById(rendered, 'overview-skills-problem-1')), folderMsg);
    assert.equal(textOf(findById(rendered, 'overview-codex-cli-skills-unread-card')), folderMsg, 'Overview ? card uses a reason that already names the tool without repeating the prefix');
    assert.equal(textOf(findById(rendered, 'overview-codex-cli-mcp-unread-card')), `Codex’s MCP servers couldn’t be read: ${tomlMsg}`, 'Overview ? card keeps the prefix when the reason starts with a file path');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('Overview shortens recorded paths with full-path hover and Show in folder on problem banners and unread ? cards across MCP, Skills and Agents', async () => {
  const base = await mkdtemp('/tmp/ck-overview-unread-paths-');
  try {
    shownFiles.length = 0;
    const view = await homeWithNotes(base, true);
    const homeDir = view.home;
    const copMcpFile = `${homeDir}/.copilot/mcp-config.json`;
    const copMcpMsg = `${copMcpFile} could not be read as JSON, so its servers are not offered and it is never written.`;
    const singleMcpFile = `${homeDir}/.claude.json`;
    const singleMcpMsg = `${singleMcpFile}: “bad” is not written as a server entry Central Knot can edit, so it is left alone.`;
    const codexSkillsDir = `${homeDir}/.codex/skills`;
    const codexSkillsMsg = `Codex’s skills folder ${codexSkillsDir} is there but could not be read. Nothing changes there until it reads again.`;
    const codexAgentsDir = `${homeDir}/.codex/agents`;
    const codexAgentsProblem = `${codexAgentsDir} could not be read.`;
    const codexAgentsReason = `Codex’s agents folder ${codexAgentsDir} is there but could not be read. Nothing changes there until it reads again.`;

    // Actual home: MCP banner + ? card shorten to ~/ and single-entry MCP warning keeps BOTH Show in folder and Open MCP servers.
    state.page = 'overview';
    state.visit += 1;
    state.home = {
      ...view,
      mode: 'actual',
      snapshots: (['claude-cli', 'copilot-cli', 'codex-cli'] as HarnessId[]).map(harness => ({ harness, probe: {}, skills: [] })),
      sync: { ...view.sync, present: ['claude-cli', 'copilot-cli', 'codex-cli'], managed: ['claude-cli', 'copilot-cli', 'codex-cli'] },
      mcp: {
        ...view.mcp,
        tools: ['claude-cli', 'copilot-cli', 'codex-cli'],
        problems: [copMcpMsg, singleMcpMsg],
        problemPaths: { [copMcpMsg]: copMcpFile, [singleMcpMsg]: singleMcpFile },
        unread: ['copilot-cli'],
        unreadReasons: { 'copilot-cli': copMcpMsg },
        unreadPaths: { 'copilot-cli': copMcpFile },
      },
    } as unknown as HomeView;
    draw();
    const mcpLine = findById(rendered, 'overview-mcp-problem-0')!;
    assert.ok(!textOf(mcpLine).includes(homeDir), 'actual-home MCP banner omits raw home path');
    assert.equal(textOf(findNode(mcpLine, el => el.classList.contains('mono'))!), '~/.copilot/mcp-config.json');
    assert.equal(findNode(mcpLine, el => el.classList.contains('mono'))!.attrs.title, copMcpFile);
    findNode(mcpLine, el => el.classList.contains('details-path-show'))!.click();
    assert.equal(findById(rendered, 'overview-mcp-problem-0-open'), undefined, 'whole-file MCP problem omits Open MCP servers');

    const singleLine = findById(rendered, 'overview-mcp-problem-1')!;
    assert.equal(textOf(findNode(singleLine, el => el.classList.contains('mono'))!), '~/.claude.json');
    assert.ok(findNode(singleLine, el => el.classList.contains('details-path-show')), 'single-entry MCP problem renders Show in folder');
    assert.equal(textOf(findById(rendered, 'overview-mcp-problem-1-open')), 'Open MCP servers', 'single-entry MCP problem keeps adjacent Open MCP servers link');

    const mcpCardBtn = findById(rendered, 'overview-copilot-cli-mcp-unread')!;
    const mcpCard = findById(rendered, 'overview-copilot-cli-mcp-unread-card')!;
    let mcpCardOpen = false;
    Object.assign(mcpCardBtn, { isConnected: true, getBoundingClientRect: () => ({ left: 40, top: 40, right: 60, bottom: 60, width: 20, height: 20 }) });
    Object.assign(mcpCard, {
      isConnected: true,
      getBoundingClientRect: () => ({ left: 40, top: 40, right: 140, bottom: 60, width: 100, height: 20 }),
      matches: (sel: string) => sel === ':popover-open' && mcpCardOpen,
      showPopover: () => { mcpCardOpen = true; },
      hidePopover: () => { mcpCardOpen = false; },
    });
    assert.equal(mcpCard.attrs.role, 'region', 'unread ? card with Show in folder uses role="region"');
    assert.ok(!textOf(mcpCard).includes(homeDir), 'actual-home MCP ? card omits raw home path');
    assert.equal(textOf(findNode(mcpCard, el => el.classList.contains('mono'))!), '~/.copilot/mcp-config.json');
    assert.equal(findNode(mcpCard, el => el.classList.contains('mono'))!.attrs.title, copMcpFile);
    mcpCardBtn.click();
    assert.equal(mcpCardOpen, true);
    findNode(mcpCard, el => el.classList.contains('details-path-show'))!.click();
    assert.equal(closeInfoCard(), true, 'closeInfoCard (renderer Escape path) closes the unread ? region card');
    assert.equal(mcpCardOpen, false, 'unread ? region card popover is closed');
    assert.deepEqual(shownFiles, [copMcpFile, copMcpFile]);

    // Custom home: Skills and Agents (whose unreadReason sentence differs from problems) shorten to …/ on both banner and ? card.
    shownFiles.length = 0;
    state.visit += 1;
    state.home = {
      ...view,
      mode: 'custom',
      skills: {
        ...view.skills,
        problems: [codexSkillsMsg],
        problemPaths: { [codexSkillsMsg]: codexSkillsDir },
        unread: ['codex-cli'],
        unreadReasons: { 'codex-cli': codexSkillsMsg },
        unreadPaths: { 'codex-cli': codexSkillsDir },
      },
      agents: {
        ...view.agents,
        problems: [codexAgentsProblem],
        problemPaths: { [codexAgentsProblem]: codexAgentsDir },
        unread: ['codex-cli'],
        unreadReasons: { 'codex-cli': codexAgentsReason },
        unreadPaths: { 'codex-cli': codexAgentsDir },
      },
    } as unknown as HomeView;
    draw();
    for (const [kind, dir, short] of [['skills', codexSkillsDir, '…/.codex/skills'], ['agents', codexAgentsDir, '…/.codex/agents']] as const) {
      const probLine = findById(rendered, `overview-${kind}-problem-0`)!;
      assert.ok(!textOf(probLine).includes(homeDir), `custom-home ${kind} banner omits raw home path`);
      assert.equal(textOf(findNode(probLine, el => el.classList.contains('mono'))!), short);
      assert.equal(findNode(probLine, el => el.classList.contains('mono'))!.attrs.title, dir);
      findNode(probLine, el => el.classList.contains('details-path-show'))!.click();
      const card = findById(rendered, `overview-codex-cli-${kind}-unread-card`)!;
      assert.equal(card.attrs.role, 'region');
      assert.ok(!textOf(card).includes(homeDir), `custom-home ${kind} ? card omits raw home path`);
      assert.equal(textOf(findNode(card, el => el.classList.contains('mono'))!), short);
      assert.equal(findNode(card, el => el.classList.contains('mono'))!.attrs.title, dir);
      findNode(card, el => el.classList.contains('details-path-show'))!.click();
    }
    assert.deepEqual(shownFiles, [codexSkillsDir, codexSkillsDir, codexAgentsDir, codexAgentsDir]);

    // Stylesheet guards: Overview unread banner drops narrow --measure cap, dark ? card link lightens for contrast, and Couldn’t read tab-state lifts contrast.
    const css = await readFile(join(process.cwd(), 'src/style.css'), 'utf8');
    assert.match(css, /\.overview-line:has\(>\s*\.details-path-show\)\s*\{\s*max-width:\s*none;\s*\}/, 'Overview unread banner drops narrow --measure cap at desktop widths');
    assert.match(css, /@media \(prefers-color-scheme: dark\)\s*\{\s*\.info-card > \.inline-link\s*\{\s*color:/, 'dark ? popover Show in folder link uses higher-contrast color');
    assert.match(css, /\[role="rowgroup"\]:has\(>\s*\[data-section="unread"\]\)\s+\.tab-state\s*\{/, 'Couldn’t read tab-state lifts dark/light contrast');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('First setup distinguishes current effects from future automation across 0 of 38, mixed counts, first use, source Off items and future tools', async () => {
  const base = await mkdtemp('/tmp/ck-overview-setup-clarity-');
  try {
    state.page = 'overview';
    for (const key of ['check-notes', 'draft-summary', 'sort-inbox']) {
      await putSkill(base, '.claude/skills', key, `Claude ${key}.`, 1_000_000);
      await putSkill(base, '.codex/skills', key, `Codex ${key}.`, 5_000_000);
    }
    let codexToml = '[plugins."writing-kit@sample-codex"]\nenabled = true\n';
    for (const key of ['paused-1', 'paused-2', 'paused-3']) {
      await putSkill(base, '.codex/skills', key, `Paused ${key}.`, 2_000_000);
      codexToml += `\n[[skills.config]]\nname = "${key}"\nenabled = false\n`;
    }
    await writeFile(join(base, 'home/.codex/config.toml'), codexToml);
    const home = await homeView(base);
    const makeFact = (key: string, overrides: Record<string, unknown> = {}) => ({
      key, name: key, description: '', on: false, copies: { 'claude-cli': { hash: `h-${key}`, directory: join(base, 'home/.claude/skills', key) } },
      except: [], cannot: {}, edited: [], ...overrides,
    });
    const pluginSkills = Array.from({ length: 32 }, (_, i) => ({ kind: 'skill' as const, name: `kit-${i + 1}`, path: `/cache/writing-kit/skills/kit-${i + 1}` }));
    // A Git source's Off library item must never be counted as found, even if a view carried stray takeInAnswers.
    const sourceOffFact = makeFact('from-source', {
      on: false, copies: {}, fromSource: { link: 'https://example.test/team-skills' },
      takeInAnswers: { click: { leave: 'no-copy' }, rule: { leave: 'no-copy' } },
    });
    const sourceOffLib = { key: 'from-source', name: 'from-source', on: false, except: [], applied: {}, own: {}, hash: 'h-src', versions: [], source: 'src-1', seen: 'h-src' };

    // 1) 0 of 38 (32 plugin-only + 3 copy conflicts + 3 switched off, beside an Off source library item).
    state.home = {
      ...home,
      syncOn: true,
      skills: { ...home.skills, items: [...home.skills.items, sourceOffFact], library: { 'from-source': sourceOffLib } },
      pluginItems: [{ tool: 'codex-cli', plugin: 'writing-kit', marketName: 'sample-codex', items: pluginSkills }],
    } as unknown as HomeView;
    draw();
    const yes0 = findById(rendered, 'setup-yes')!;
    assert.equal(textOf(findById(rendered, 'setup-shared')), 'Shared instructions and plugins you turn on also default to all compatible managed tools, keeping existing exceptions. Tools you add later join automatically unless left out.');
    assert.equal(textOf(findById(rendered, 'setup-now')), '0 of 38 ready to add; nothing is added now (copy choices open after).');
    assert.equal(textOf(findById(rendered, 'setup-breakdown')), '3 need a copy choice Choose copies · 3 left as is (switched off) · 32 only from plugins');
    assert.equal(textOf(findById(rendered, 'setup-future')), 'Turns on ‘Add found items automatically’: items are added as they become ready, including in tools you add later (differing copies wait for your choice).');
    assert.equal(textOf(yes0), 'Automatically add items later');
    assert.equal(yes0.classList.contains('primary'), false, '0-ready setup action must not be a prominent primary button');
    assert.equal(textOf(findById(rendered, 'setup-undo-note')), 'You can undo this.');
    assert.equal(findById(rendered, 'setup-question')!.attrs['data-info-block'], undefined, 'info block anchors to heading, not the whole expandable section');
    assert.equal(findNode(findById(rendered, 'setup-question'), el => el.classList.contains('setup-title'))?.attrs['data-info-block'], '');
    const questionChildren = (findById(rendered, 'setup-question')!.children as FakeNode[]);
    const actionsIndex = questionChildren.findIndex(c => c.classList?.contains('setup-actions'));
    const foldIndex = questionChildren.findIndex(c => c.attrs?.id === 'setup-items-fold');
    assert.ok(actionsIndex >= 0 && foldIndex > actionsIndex, 'Review fold sits below the action buttons so expanding it keeps actions and Now/Later in view');
    const foldEl = findById(rendered, 'setup-items-fold')!;
    assert.equal(Boolean(foldEl.attrs.open), false, 'item review fold starts closed');
    assert.equal(textOf(findById(rendered, 'setup-items-toggle')), 'Review 38 items');
    assert.equal(findNode(foldEl, el => el.classList.contains('setup-items-group')), undefined, 'closed fold renders zero item rows');

    // Expanding the fold lists all 38 items grouped cleanly (conflicts, left as is, plugins), never the Off source item, with live file marks.
    (foldEl as unknown as { open: boolean; ontoggle: (e: { currentTarget: { open: boolean } }) => void }).open = true;
    (foldEl as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open: true } });
    const openFold = findById(rendered, 'setup-items-fold')!;
    assert.equal(textOf(openFold).includes('from-source'), false, 'source Off library item is excluded from setup review');
    const groups = (openFold.children as FakeNode[]).flatMap(c => (c.classList?.contains('fold-body') ? c.children as FakeNode[] : [])).filter(c => c.classList?.contains('setup-items-group'));
    assert.deepEqual(groups.map(g => textOf(g.children[0]!)), ['Need a copy choice (3)', 'Left as is (3)', 'Only from plugins (32)']);
    const pausedMark = findNode(groups[1]!, el => el.classList.contains('row-file-btn'));
    assert.ok(pausedMark, 'left-as-is item carries a one-click file mark');
    pausedMark!.click();
    await settle();
    assert.ok(findById(findById(rendered, 'setup-items-fold'), 'file-panel-overview'), 'clicking a setup review mark opens Overview’s file panel inside the fold');
    // Collapsing the fold closes the open setup file panel.
    (findById(rendered, 'setup-items-fold') as unknown as { ontoggle: (e: { currentTarget: { open: boolean } }) => void }).ontoggle({ currentTarget: { open: false } });
    assert.equal(findById(rendered, 'file-panel-overview'), undefined, 'collapsing setup fold closes its open file panel');

    // 2) Mixed counts: 2 ready + 2 plugin-only + 1 copy choice + 1 removed earlier (+ Off source item excluded).
    const readyA = makeFact('ready-a', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-ready-a' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h-ready-a' }, chosen: false } } });
    const readyB = makeFact('ready-b', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-ready-b' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h-ready-b' }, chosen: false } } });
    const deletedOne = makeFact('removed-one', { takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-removed-one' }, chosen: false }, rule: { leave: 'deleted' } } });
    const oneConflict = home.skills.items.find(item => item.key === 'check-notes')!;
    state.home = {
      ...home,
      syncOn: true,
      skills: {
        ...home.skills,
        items: [readyA, readyB, oneConflict, deletedOne, sourceOffFact],
        library: { 'from-source': sourceOffLib, 'removed-one': { key: 'removed-one', name: 'removed-one', on: false, deleted: { at: '2026-12-01T00:00:00Z' }, except: [], applied: {}, own: {}, hash: 'h-removed-one', versions: [] } },
      },
      pluginItems: [{ tool: 'codex-cli', plugin: 'writing-kit', marketName: 'sample-codex', items: pluginSkills.slice(0, 2) }],
    } as unknown as HomeView;
    draw();
    const yesMixed = findById(rendered, 'setup-yes')!;
    assert.equal(textOf(findById(rendered, 'setup-now')), '2 of 6 ready to add now (adds missing copies to Codex); 4 stay as is (copy choice opens after).');
    assert.equal(textOf(findById(rendered, 'setup-breakdown')), '1 needs a copy choice Choose copy · 1 left as is (removed earlier) · 2 only from plugins');
    assert.equal(textOf(yesMixed), 'Add 2 now and items later');
    assert.equal(yesMixed.classList.contains('primary'), true, 'mixed-count setup with ready items keeps primary emphasis');

    // 3) First use (0 items found, beside Off source item) with sync on and sync off.
    state.home = {
      ...home,
      syncOn: true,
      skills: { ...home.skills, items: [sourceOffFact], library: { 'from-source': sourceOffLib } },
      pluginItems: [],
    } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'setup-now')), 'Nothing new in your tools; turning auto-add on changes nothing now.');
    assert.equal(findById(rendered, 'setup-breakdown'), undefined);
    assert.equal(findById(rendered, 'setup-items-fold'), undefined);
    assert.equal(textOf(findById(rendered, 'setup-yes')), 'Automatically add items later');
    assert.equal(findById(rendered, 'setup-yes')!.classList.contains('primary'), false);
    state.home = { ...state.home, syncOn: false } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'overview-sync-off')), 'Automatic sync is off: syncing items and edits waits until you turn it on or Sync once.');
    assert.equal(textOf(findById(rendered, 'setup-future')), 'Turns on ‘Add found items automatically’: each Sync once adds any ready items then, and turning on Automatic sync adds items as they become ready, including in tools you add later (differing copies wait for your choice).');

    // 4) Single managed tool with 1 ready item and 1 left-out tool, plus 2 tools where the other is unseen/unreadable.
    state.home = {
      ...home,
      syncOn: true,
      sync: { ...home.sync, managed: ['claude-cli'], present: ['claude-cli', 'codex-cli'] },
      skills: { ...home.skills, tools: ['claude-cli'], items: [readyA], library: {} },
      mcp: { ...home.mcp, tools: ['claude-cli'] },
      agents: { ...home.agents, tools: ['claude-cli'] },
      pluginItems: [],
    } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'setup-destinations')), 'Managed tools · Claude Code (1 left out) Manage tools');
    assert.equal(textOf(findById(rendered, 'setup-now')), '1 of 1 ready to add now (no other tools to copy to yet).');
    assert.equal(textOf(findById(rendered, 'setup-yes')), 'Add 1 now and items later');
    assert.equal(findById(rendered, 'setup-yes')!.classList.contains('primary'), true);

    const unseenReady = makeFact('ready-unseen', {
      unseen: { 'codex-cli': 'Codex config could not be read.' },
      takeInAnswers: { click: { take: { harness: 'claude-cli', hash: 'h-ready-unseen' }, chosen: false }, rule: { take: { harness: 'claude-cli', hash: 'h-ready-unseen' }, chosen: false } },
    });
    state.home = {
      ...home,
      syncOn: true,
      skills: { ...home.skills, items: [unseenReady], library: {} },
      pluginItems: [],
    } as unknown as HomeView;
    draw();
    assert.equal(textOf(findById(rendered, 'setup-now')), '1 of 1 ready to add now (no tool copies will be written now).');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
