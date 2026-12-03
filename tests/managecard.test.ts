// The question asked before a tool left out is managed again (managecard.ts askManage, manageQuestion), on Harnesses' left-out
// tool page and Overview's tools table: read when the switch or button is pressed (main.ts `tools:joining`), answered by
// Manage <tool> with the counts it showed, asked again with main's new counts when those changed, and the reason where the read
// failed; and the band after the click (doneWords). A stand-in for main answers; nothing is written.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, HomeView, JoinCounts, JoinItem } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** What the page asked main, in order; and what main answers next. */
const asked: unknown[][] = [];
const answers: { read?: unknown; manage?: unknown; copy?: unknown } = {};
const { dispatch } = installDom({
  whatJoiningDoes: async (...args: unknown[]) => { asked.push(['read', ...args]); return answers.read; },
  manageTool: async (...args: unknown[]) => { asked.push(['manage', ...args]); return answers.manage; },
  // A copy's notes.md is listed, and gone by the time its tab is pressed.
  joiningFile: async (...args: unknown[]) => { asked.push(['copy', ...args]); return args[4] === 'notes.md' ? null : answers.copy; },
  skillVersionFile: async (...args: unknown[]) => { asked.push(['stored', ...args]); return { files: ['SKILL.md'], text: 'Central Knot’s standup.' }; },
  history: async () => ({ events: [], days: 30 }),
}, { byId: id => findById(rendered, id) ?? null });

const { rerender, setHome, setRenderer, state: app } = await import('../src/app.ts');
const { goHarness, harnessesPage } = await import('../src/harnesspage.ts');
const { overviewPage } = await import('../src/overview.ts');
const { OVERVIEW_MANAGE, askManage, doneWords, manageQuestion, manageTool } = await import('../src/managecard.ts');
setRenderer(() => { rendered = (app.page === 'overview' ? overviewPage() : harnessesPage()) as unknown as FakeNode; });

const counts = (some: Partial<JoinCounts>): JoinCounts => ({ written: 0, kept: 0, removed: 0, found: {}, takenIn: 0, changing: [], unread: [], ...some });
/** One item of a forecast, as joinCounts plans it: a skill unless said. */
const item = (name: string, does: JoinItem['does'], saves = 0, kind: JoinItem['kind'] = 'skill'): JoinItem => ({ kind, key: name, name, does, saves });
const settle = () => new Promise(done => setTimeout(done, 0));
const press = async (id: string) => { findById(rendered, id)!.click(); await settle(); };
const question = () => (findById(rendered, 'manage-codex-cli-text') ? textOf(findById(rendered, 'manage-codex-cli-text')) : undefined);
const buttons = () => ['cancel', 'close', 'retry', 'confirm'].filter(part => findById(rendered, `manage-codex-cli-${part}`));

/** This computer's home: Claude Code managed, Codex installed and left out. */
function open({ syncOn = true } = {}) {
  const present: HarnessId[] = ['claude-cli', 'codex-cli'];
  const kind = { tools: ['claude-cli'], items: [], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' }, library: {} };
  app.home = {
    home: '/home', mode: 'actual', label: 'This computer', syncOn, readId: 1,
    snapshots: present.map(harness => ({ harness, root: `/home/.${harness}`, discovery: 'found', detection: 'Installed', probe: { version: '1.0.0', detail: '' }, skills: [], issues: [] })),
    sync: { present, managed: ['claude-cli'], writes: {}, caughtUp: [], arrived: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: kind, mcp: kind, agents: kind, pluginItems: [], pluginRecordsUnread: [], profiles: { profiles: [] }, otherApps: [],
  } as unknown as HomeView;
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', busy: undefined, outcome: undefined, instructions: { state: 'ready', data: [], gen: 0 } });
  asked.length = 0;
  rerender();
}

test('A left-out tool’s switch asks first: what managing it does is read at the press, and Manage Codex sends the counts it showed', async () => {
  open();
  const shown = counts({ kept: 1, written: 2, found: { skill: 1, mcp: 1 }, changing: [item('standup', 'write', 1), item('notes', 'write')] });
  answers.read = { counts: shown, plugins: true };
  findById(rendered, 'manage-codex-cli')!.click();
  assert.deepEqual([question(), buttons()], ['Reading Codex…', ['cancel']], 'the question opens at once, Cancel in it');
  await settle();
  assert.equal(question(), 'Saves 1 of Codex’s copies as a version. Writes Central Knot’s version of 2 items in Codex. '
    + 'Codex keeps 1 other skill and 1 MCP server as its own. Codex also gets each plugin that is on and not kept out of it.');
  assert.deepEqual([asked, findById(rendered, 'manage-codex-cli')!.attrs['aria-checked']], [[['read', 'codex-cli', '/home']], 'false'], 'read for that tool and home; nothing turned yet');
  answers.manage = { view: null, did: [] };
  await press('manage-codex-cli-confirm');
  assert.deepEqual([asked.at(-1), question()], [['manage', 'codex-cli', true, false, '/home', shown], undefined], 'answered with what it showed; the question is gone');
});

test('What managing it does changed before Manage Codex: main turns nothing, and the question asks again with main’s new counts', async () => {
  open({ syncOn: false });
  answers.read = { counts: counts({ found: { skill: 1 } }), plugins: false };
  await press('manage-codex-cli');
  assert.equal(question(), 'Changes no item in Codex. Codex keeps 1 skill as its own. With Automatic sync off, Sync once brings it into line; a click on an item brings that item.');
  const now = counts({ kept: 1, written: 1, found: { skill: 1 }, changing: [item('standup', 'write', 1)] });
  answers.manage = { changed: now, view: null, did: [] };
  await press('manage-codex-cli-confirm');
  assert.equal(question(), 'Changed since this was read; nothing was written. Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version. '
    + 'Codex keeps 1 other skill as its own. With Automatic sync off, Sync once brings it into line; a click on an item brings that item.');
  assert.deepEqual([asked.at(-1)?.[5], findById(rendered, 'manage-codex-cli')!.attrs['aria-checked'], app.outcome], [counts({ found: { skill: 1 } }), 'false', undefined], 'the counts it showed went with the click; no band');
  answers.manage = { view: null, did: [] };
  await press('manage-codex-cli-confirm');
  assert.deepEqual([asked.at(-1)?.[5], question()], [now, undefined], 'the second Manage Codex sends the counts asked again');
});

test('A Manage click no question asked that main finds changed asks the question on the card, and says no “manages … now”', async () => {
  open();
  answers.manage = { changed: counts({ written: 1, changing: [item('notes', 'write')] }), view: null, did: [] };
  await manageTool('codex-cli', true, '/home');
  assert.deepEqual([question(), app.outcome], ['Changed since this was read; nothing was written. Writes Central Knot’s notes in Codex.', undefined]);
});

test('A read that fails says why, with Close and Try again; a kind not read is unknown, never “no item”', async () => {
  open();
  answers.read = { failed: 'Codex is no longer present here. Nothing was changed.' };
  await press('manage-codex-cli');
  assert.deepEqual([question(), buttons(), findById(rendered, 'manage-codex-cli-close')!.focused], ['Codex is no longer present here. Nothing was changed.', ['close', 'retry'], 1],
    'the failure takes the focus, on Close');
  answers.read = { counts: counts({ written: 1, changing: [item('standup', 'write')] }), plugins: false };
  await press('manage-codex-cli-retry');
  assert.deepEqual([question(), buttons()], ['Writes Central Knot’s standup in Codex.', ['cancel', 'confirm']], 'Try again reads again');
  answers.read = null;
  await press('manage-codex-cli');
  assert.equal(question(), 'Couldn’t read what managing Codex would do. Nothing was changed.', 'no answer is no forecast');
  await press('manage-codex-cli-close');
  assert.deepEqual([question(), findById(rendered, 'manage-codex-cli')!.focused], [undefined, 1], 'closed, the switch has the focus');
  answers.read = { counts: counts({ unread: ['mcp'] }), plugins: false };
  await press('manage-codex-cli');
  assert.equal(question(), 'Codex’s MCP servers couldn’t be read, so what it does to them isn’t known.');
  answers.read = { counts: counts({ written: 1, changing: [item('standup', 'write')], unread: ['mcp', 'agent'] }), plugins: false };
  await press('manage-codex-cli');
  assert.equal(question(), 'Writes Central Knot’s standup in Codex. Codex’s MCP servers and agents couldn’t be read, so what it does to them isn’t known.');
});

test('The one item it changes is named from its plan, in the order things happen; two items, or two copies saved, are counted', async () => {
  open();
  const said = async (some: Partial<JoinCounts>) => { answers.read = { counts: counts(some), plugins: false }; await press('manage-codex-cli'); return question(); };
  assert.deepEqual([
    await said({ removed: 1, kept: 1, changing: [item('notes', 'remove', 1)] }), await said({ removed: 1, changing: [item('notes', 'remove')] }),
    await said({ kept: 1, changing: [item('notes', 'keep', 1)] }),
    await said({ kept: 1, written: 2, changing: [item('notes', 'write', 1), item('notes', 'write', 0, 'mcp')] }), await said({ kept: 2, written: 1, changing: [item('notes', 'write', 2)] }),
    await said({ removed: 2, takenIn: 1, changing: [item('a', 'remove'), item('b', 'remove'), item('c', 'take')] }),
    await said({ written: 1, found: { skill: 2, mcp: 1, agent: 1 }, changing: [item('docs', 'write', 0, 'mcp')] }),
  ], [
    'Saves Codex’s copy of notes as a version, then removes it: notes is off.', 'Removes notes from Codex: it is off.',
    'Saves Codex’s copy of notes as a version.',
    'Saves 1 of Codex’s copies as a version. Writes Central Knot’s version of 2 items in Codex.',
    'Saves 2 of Codex’s copies as versions. Writes Central Knot’s version of 1 item in Codex.',
    'Removes Codex’s copies of 2 items that are off. Adds 1 of Codex’s items to the Library because ‘Add found items automatically’ is on.',
    // What it keeps is said by kind; "other" only for a kind it named or counted before.
    'Writes Central Knot’s docs in Codex. Codex keeps 2 skills, 1 other MCP server and 1 agent as its own.',
  ]);
});

test('History’s own Manage question keeps the restore parenthetical while dropping the Found clause', async () => {
  open();
  answers.read = { counts: counts({ kept: 1, written: 1, found: { mcp: 2 }, changing: [item('standup', 'write', 1)] }), plugins: false };
  await askManage('codex-cli', 'hist-1');
  const oneQ = manageQuestion(app.home!, 'codex-cli', 'hist-1') as unknown as FakeNode;
  assert.equal(textOf(findById(oneQ, 'history-manage-text-hist-1')),
    'Managing Codex: Saves Codex’s copy of standup as a version (it can be restored here), then replaces it in Codex with Central Knot’s version. Codex keeps 2 MCP servers as its own.');
  answers.read = { counts: counts({ kept: 2, written: 1, changing: [item('standup', 'write', 2)] }), plugins: false };
  await askManage('codex-cli', 'hist-1');
  const manyQ = manageQuestion(app.home!, 'codex-cli', 'hist-1') as unknown as FakeNode;
  assert.equal(textOf(findById(manyQ, 'history-manage-text-hist-1')),
    'Managing Codex: Saves 2 of Codex’s copies as versions (they can be restored here). Writes Central Knot’s version of 1 item in Codex.');
});

test('The band after the click names the one item the pass changed there, in the question’s words; more are counted', () => {
  const written = (item: string, replaced = false) => ({ item, harness: 'codex-cli' as const, outcome: 'written' as const, message: '', ...(replaced ? { replaced: true as const } : {}) });
  assert.deepEqual([
    doneWords('codex-cli', true, true, [written('standup', true)]).text, doneWords('codex-cli', true, true, [written('standup')]).text,
    doneWords('codex-cli', true, true, [{ item: 'notes', harness: 'codex-cli', outcome: 'removed', message: '' }]).text,
    doneWords('codex-cli', true, true, [written('standup', true), written('notes')]).text,
  ], [
    'Central Knot manages Codex now: Codex’s copy of standup is saved as a version (History can restore it), and Central Knot’s is written over it.',
    'Central Knot manages Codex now: Central Knot’s standup is written there.',
    'Central Knot manages Codex now: notes, which is off, is removed there.',
    'Central Knot manages Codex now: Central Knot’s version written there for 2 items (1 over Codex’s copy, saved as a version: History can restore it).',
  ]);
});

test('A single named library item gets a file mark opening Central Knot’s panel after its card; deleted or several items get none, and closing forgets its panel', async () => {
  open();
  const held = { versions: [], except: [], applied: {}, own: {} };
  app.home!.skills = { ...app.home!.skills, items: [{ key: 'standup', name: 'standup', on: true, copies: {}, except: [] }, { key: 'gone', name: 'gone', copies: {}, except: [] }],
    library: { standup: { key: 'standup', name: 'standup', on: true, hash: 'h1', ...held }, gone: { key: 'gone', name: 'gone', on: false, deleted: true, hash: 'h2', ...held } } } as unknown as HomeView['skills'];
  const ask = async (some: Partial<JoinCounts>) => { answers.read = { counts: counts(some), plugins: false }; await press('manage-codex-cli'); };
  await ask({ written: 2, changing: [item('standup', 'write'), item('notes', 'write')] });
  assert.equal(findNode(findById(rendered, 'manage-codex-cli-text'), el => el.classList.contains('row-file-btn')), undefined, 'several items: no mark');
  await ask({ removed: 1, changing: [item('gone', 'remove')] });
  assert.equal(findNode(findById(rendered, 'manage-codex-cli-text'), el => el.classList.contains('row-file-btn')), undefined, 'deleted item: no mark');
  await ask({ kept: 1, changing: [item('standup', 'keep', 1)] });
  assert.deepEqual([
    findNode(findById(rendered, 'manage-codex-cli-text'), el => el.classList.contains('row-file-btn')),
    question(),
  ], [undefined, 'Saves Codex’s copy of standup as a version.'], 'keep-only wording: no mark');
  await ask({ kept: 1, written: 1, changing: [item('standup', 'write', 1)] });
  const group = findNode(rendered, el => el.classList.contains('manage-question'))!;
  const textNode = findById(rendered, 'manage-codex-cli-text')!;
  const mark = findById(textNode, 'file-skills-standup')!;
  const splitAt = (root: FakeNode, target: FakeNode): [string, string] => {
    const out = ['', '']; let after = 0;
    const walk = (child: unknown) => {
      if (child === target) { after = 1; return; }
      if (typeof child === 'string') out[after] += child;
      else if (child && typeof child === 'object') for (const sub of (child as FakeNode).children ?? []) walk(sub);
    };
    walk(root);
    return [out[0], out[1]];
  };
  assert.deepEqual([mark?.attrs.title, question(), splitAt(textNode, mark), group.attrs['aria-label'], group.attrs['aria-labelledby']], [
    'Open Central Knot’s version',
    'Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version.',
    ['Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version', '.'],
    'Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version.',
    undefined,
  ]);
  mark.click();
  const askBox = findNode(rendered, el => el.classList.contains('harness-out-ask'))!;
  assert.deepEqual([askBox.classList.contains('file-anchored'), (askBox.children as FakeNode[]).map(el => el.attrs?.id ?? el.className)],
    [true, ['band manage-question', 'file-panel-harnesses']]);
  await ask({ kept: 1, changing: [item('standup', 'keep', 1)] });
  const keepGroup = findNode(rendered, el => el.classList.contains('manage-question'))!;
  assert.deepEqual([
    findNode(findById(rendered, 'manage-codex-cli-text'), el => el.classList.contains('row-file-btn')),
    findById(rendered, 'file-panel-harnesses'),
    question(),
    keepGroup.attrs['aria-label'],
    keepGroup.attrs['aria-labelledby'],
  ], [undefined, undefined, 'Saves Codex’s copy of standup as a version.', undefined, 'manage-codex-cli-text'], 'keep-only wording: no mark and no panel');
  await ask({ kept: 1, written: 1, changing: [item('standup', 'write', 1)] });
  findById(rendered, 'file-skills-standup')!.click();
  await press('manage-codex-cli-cancel');
  await ask({ kept: 1, written: 1, changing: [item('standup', 'write', 1)] });
  assert.equal(findById(rendered, 'file-panel-harnesses'), undefined, 'closing the question forgets its open panel');
  await ask({ kept: 1, removed: 1, changing: [item('standup', 'remove', 1)] });
  const removeText = findById(rendered, 'manage-codex-cli-text')!;
  assert.deepEqual(splitAt(removeText, findById(removeText, 'file-skills-standup')!), [
    'Saves Codex’s copy of standup as a version, then removes it: standup', ' is off.',
  ]);
});

test('Codex’s copy and Central Knot’s version each open in one click under the card, in one panel; Escape, Cancel and Manage Codex close it, and a copy not read says so', async () => {
  open();
  const held = { versions: [], except: [], applied: {}, own: {} };
  app.home!.skills = { ...app.home!.skills, items: [{ key: 'standup', name: 'standup', on: true, copies: {}, except: [] }],
    library: { standup: { key: 'standup', name: 'standup', on: true, hash: 'h1', ...held } } } as unknown as HomeView['skills'];
  const there = (does: JoinItem['does'], saves = 0): JoinItem => ({ ...item('standup', does, saves), present: true });
  const ask = async (one: JoinItem) => { answers.read = { counts: counts({ written: one.does === 'write' ? 1 : 0, kept: one.saves, changing: [one] }), plugins: false }; await press('manage-codex-cli'); };
  const copy = 'file-left-out-skills-standup-codex-cli', version = 'file-skills-standup';
  /** The open panel's header after the name, and its foot's path or what it says instead of a text. */
  const panel = () => { const box = findById(rendered, 'file-panel-harnesses'), said = box?.querySelector('.file-open-state');
    return box && [...box.querySelectorAll('.file-open-now').map(textOf), said ? textOf(said) : box.querySelector('.path-text')?.attrs.title]; };
  const marks = (...ids: string[]) => ids.map(id => [findById(rendered, id)?.attrs['aria-label'], findById(rendered, id)?.attrs['aria-pressed']]);
  answers.copy = { files: ['SKILL.md', 'notes.md'], directory: '/home/.codex/skills/standup', text: 'Codex’s own standup.' };
  await ask(there('write', 1));
  assert.deepEqual([question(), marks(copy, version)], ['Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version.',
    [['Open Codex’s copy of standup', 'false'], ['Open Central Knot’s version of standup', 'false']]]);
  await press(copy);
  assert.deepEqual([asked.at(-1), panel(), marks(copy, version).map(mark => mark[1])], [['copy', 'codex-cli', '/home', 'skill', 'standup', 'SKILL.md'], ['Codex’s copy', '/home/.codex/skills/standup/SKILL.md'], ['true', 'false']]);
  assert.match(textOf(findById(rendered, 'file-panel-harnesses')!), /standup.*Codex’s own standup\./);
  const tab = (active = false) => findNode(findById(rendered, 'file-panel-harnesses'), el => el.classList.contains('file-tab') && (!active || el.classList.contains('is-active')) && (active || textOf(el) === 'notes.md'));
  tab()!.click();
  await settle();
  assert.deepEqual([asked.at(-1)?.[5], textOf(tab(true)!), panel()], ['notes.md', 'notes.md', ['Codex’s copy', 'Its file couldn’t be read.']], 'a tab whose file went says so, with no other file instead');
  await press(version);
  assert.deepEqual([asked.at(-1), panel()?.[0], marks(copy, version).map(mark => mark[1])], [['stored', 'standup', 'h1', 'SKILL.md'], 'Central Knot’s version', ['false', 'true']], 'the other mark switches the one panel');
  await press(version);
  assert.equal(panel(), undefined, 'the open mark, pressed again, closes it');
  await press(copy);
  const escape = { key: 'Escape', defaultPrevented: false, preventDefault() { escape.defaultPrevented = true; } };
  dispatch('keydown', escape);
  assert.deepEqual([panel(), question() !== undefined, findById(rendered, copy)!.focused], [undefined, true, 1], 'Escape closes the panel first, its mark focused');
  answers.copy = null;
  await press(copy);
  assert.deepEqual(panel(), ['Codex’s copy', 'Its file couldn’t be read.'], 'a copy gone or out of its folders: no other copy instead');
  await press('manage-codex-cli-cancel');
  await ask(there('write', 1));
  assert.equal(panel(), undefined, 'Cancel let it go');
  await press(copy);
  answers.manage = { changed: counts({ written: 1, changing: [there('write')] }), view: null, did: [] };
  await press('manage-codex-cli-confirm');
  assert.deepEqual([question(), panel()], ['Changed since this was read; nothing was written. Writes Central Knot’s standup over Codex’s copy.', undefined], 'Manage Codex let it go; asked again, fresh');
  const said = async (one: JoinItem) => { await ask(one); const text = findById(rendered, 'manage-codex-cli-text')!; return [question(), [copy, version].filter(id => findById(text, id))]; };
  assert.deepEqual([await said(there('keep', 1)), await said(there('remove')), await said(item('standup', 'write'))], [
    ['Saves Codex’s copy of standup as a version.', [copy]],
    ['Removes Codex’s copy of standup: standup is off.', [copy, version]],
    ['Writes Central Knot’s standup in Codex.', [version]],
  ], 'the copy’s mark wherever Codex has one; a first write has none');
});

test('The words before a file mark open it too: a click on Codex’s copy of standup or Central Knot’s version presses its mark, which stays the one control', async () => {
  open();
  const held = { versions: [], except: [], applied: {}, own: {} };
  app.home!.skills = { ...app.home!.skills, items: [{ key: 'standup', name: 'standup', on: true, copies: {}, except: [] }],
    library: { standup: { key: 'standup', name: 'standup', on: true, hash: 'h1', ...held } } } as unknown as HomeView['skills'];
  answers.copy = { files: ['SKILL.md'], directory: '/home/.codex/skills/standup', text: 'Codex’s own standup.' };
  const ask = async (one: JoinItem) => { answers.read = { counts: counts({ written: one.does === 'write' ? 1 : 0, kept: one.saves, removed: one.does === 'remove' ? 1 : 0, changing: [one] }), plugins: false }; await press('manage-codex-cli'); };
  const there = (does: JoinItem['does'], saves = 0): JoinItem => ({ ...item('standup', does, saves), present: true });
  const copy = 'file-left-out-skills-standup-codex-cli', version = 'file-skills-standup';
  /** Each span of words with its mark in the question: its words, the mark it presses, what keeps to one line with the mark, and whether it is a control of its own. */
  const named = () => {
    const out: FakeNode[] = [];
    const walk = (node: unknown) => { if (node && typeof node === 'object') { const el = node as FakeNode; if (el.classList?.contains('manage-question-named')) out.push(el); (el.children ?? []).forEach(walk); } };
    walk(findById(rendered, 'manage-codex-cli-text'));
    return out;
  };
  const together = (span: FakeNode) => (span.parent?.classList.contains('manage-question-mark') ? textOf(span.parent) : 'wraps freely');
  const shown = () => named().map(span => [textOf(span), [copy, version].find(id => findById(span, id)), together(span), span.attrs.role ?? span.attrs.tabindex ?? 'not a control']);
  const pressed = () => [copy, version].map(id => findById(rendered, id)?.attrs['aria-pressed']);
  await ask(there('write', 1));
  assert.deepEqual([question(), shown()], ['Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version.', [
    ['Codex’s copy of standup', copy, 'wraps freely', 'not a control'], ['Central Knot’s version', version, 'Central Knot’s version.', 'not a control']]]);
  const [copyWords, versionWords] = named();
  copyWords!.onclick!({ target: copyWords });
  await settle();
  assert.deepEqual([asked.at(-1)?.[0], pressed()], ['copy', ['true', 'false']], 'a click on Codex’s copy of standup opens Codex’s copy');
  versionWords!.onclick!({ target: versionWords });
  await settle();
  assert.deepEqual([asked.at(-1)?.[0], pressed()], ['stored', ['false', 'true']], 'a click on Central Knot’s version switches the panel to it');
  const before = asked.length;
  versionWords!.onclick!({ target: findById(versionWords, version) });
  assert.deepEqual([asked.length, pressed()], [before, ['false', 'true']], 'a click on the mark itself is the mark’s alone: not pressed twice');
  await ask(there('write'));
  assert.deepEqual(shown().map(([words, mark, kept]) => [words, mark, kept]), [['Central Knot’s standup', version, 'wraps freely'], ['Codex’s copy', copy, 'Codex’s copy.']], 'a write with no copy saved: both phrases');
  await ask(there('remove'));
  assert.deepEqual(shown().map(([words, mark]) => [words, mark]), [['Codex’s copy of standup', copy], ['standup', version]], 'a removal: the copy and the item’s name');
});

test('Leaving a tool out on Harnesses offers Manage <Tool> again on the result band, opening the safe forecast without writing until confirmed, and guards home/state changes', async () => {
  open();
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  rerender();
  const afterOff = structuredClone(app.home!);
  afterOff.sync.managed = ['claude-cli'];
  answers.manage = { view: afterOff, did: [] };
  await manageTool('codex-cli', false, '/home');
  const staleAct = app.outcome!.act!;
  assert.equal(staleAct.id, 'manage-again-codex-cli');
  assert.equal(staleAct.label, 'Manage Codex again');
  assert.equal(staleAct.whyOff?.(), undefined);
  // Clicking the band action opens the existing card forecast (reads whatJoiningDoes) with zero manage writes until confirmed.
  const forecast = counts({ written: 1, changing: [item('standup', 'write')] });
  answers.read = { counts: forecast, plugins: false };
  const callsBefore = asked.length;
  staleAct.run();
  await settle();
  assert.deepEqual(asked.slice(callsBefore), [['read', 'codex-cli', '/home']], 'opens forecast only; writes nothing yet');
  assert.equal(question(), 'Writes Central Knot’s standup in Codex.');
  // Confirming runs manageTool(true) with the forecast counts.
  answers.manage = { view: null, did: [] };
  await press('manage-codex-cli-confirm');
  assert.deepEqual(asked.at(-1), ['manage', 'codex-cli', true, false, '/home', forecast]);
  // Guard: once Codex is managed again (or home changes), whyOff disables and run is a no-op.
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  assert.ok(staleAct.whyOff?.());
  const beforeStale = asked.length;
  staleAct.run();
  await settle();
  assert.equal(asked.length, beforeStale, 'guarded when already managed again');
  app.home!.sync.managed = ['claude-cli'];
  app.home!.home = '/other-home';
  assert.ok(staleAct.whyOff?.());
  staleAct.run();
  await settle();
  assert.equal(asked.length, beforeStale, 'guarded when home changed');
});

test('The Manage question names waiting items and groups identical reasons, keeping same-named items apart and Sync off words intact', async () => {
  const lockMsg = 'Codex’s skills folder (/home/.codex/skills) can’t be written. Once the folder’s permissions let it, Codex catches up when sync runs.';
  const agentMsg = 'Codex’s agents folder (/home/.codex/agents) can’t be written. Once the folder’s permissions let it, Codex catches up when sync runs.';
  const tomlMsg = '/home/.codex/config.toml could not be read as TOML, so its servers are not offered and it is never written.';
  const stoppedMsg = 'The agents record is damaged. Nothing was written or deleted. Put the record back, then try again.';
  open();
  const said = async (some: Partial<JoinCounts>) => {
    answers.read = { counts: counts(some), plugins: false };
    await press('manage-codex-cli');
    return question();
  };
  assert.equal(await said({ held: [{ kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg }] }),
    `standup will wait: ${lockMsg}`, '1 held item replaces Changes no item');
  assert.equal(await said({ held: [{ kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg }, { kind: 'skill', key: 'todo', name: 'todo', reason: lockMsg }] }),
    `standup and todo will wait: ${lockMsg}`, '2 held items are named with the shared locked folder sentence');
  assert.equal(await said({ held: [
    { kind: 'skill', key: 'alpha', name: 'alpha', reason: lockMsg },
    { kind: 'skill', key: 'beta', name: 'beta', reason: lockMsg },
    { kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg },
    { kind: 'skill', key: 'todo', name: 'todo', reason: lockMsg },
  ] }), `alpha, beta, standup and todo will wait: ${lockMsg}`, '4 held items are all named by fewNames');
  assert.equal(await said({ held: [
    { kind: 'skill', key: 'alpha', name: 'alpha', reason: lockMsg },
    { kind: 'skill', key: 'beta', name: 'beta', reason: lockMsg },
    { kind: 'skill', key: 'gamma', name: 'gamma', reason: lockMsg },
    { kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg },
    { kind: 'skill', key: 'todo', name: 'todo', reason: lockMsg },
  ] }), `alpha, beta, gamma and 2 more will wait: ${lockMsg}`, '5+ held items name the first three and how many more');
  assert.equal(await said({ held: [{ kind: 'skill', key: 'notes', name: 'notes', reason: lockMsg }, { kind: 'agent', key: 'notes', name: 'notes', reason: agentMsg }] }),
    `notes (skill) will wait: ${lockMsg} notes (agent) will wait: ${agentMsg}`, 'same-named items of two kinds are told apart');
  assert.equal(await said({ unread: ['mcp'], held: [{ kind: 'mcp', key: 'relay', name: 'relay', reason: tomlMsg }] }),
    `relay will wait: ${tomlMsg}`, 'malformed settings file with an owed server names the server and gives the parse reason');
  assert.deepEqual([
    await said({ stopped: [{ kind: 'agent', reason: stoppedMsg }] }),
    await said({ stopped: [{ kind: 'skill', reason: 'The skills record is damaged. Nothing was written or deleted. Put the record back, then try again.' }] }),
    await said({ stopped: [{ kind: 'mcp', reason: 'The MCP record is damaged. Nothing was written or deleted. Put the record back, then try again.' }] }),
    await said({ kept: 1, changing: [item('notes', 'keep', 1)], held: [{ kind: 'skill', key: 'notes', name: 'notes', reason: lockMsg }] }),
    await said({
      written: 1, changing: [item('notes', 'write', 0, 'agent')],
      held: [{ kind: 'skill', key: 'notes', name: 'notes', reason: lockMsg }, { kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg }],
    }),
  ], [
    'Central Knot’s agents record is damaged. Central Knot won’t change agents until the record is put back.',
    'Central Knot’s skills record is damaged. Central Knot won’t change skills until the record is put back.',
    'Central Knot’s MCP record is damaged. Central Knot won’t change MCP servers until the record is put back.',
    `Saves Codex’s copy of notes as a version. Central Knot’s version will wait: ${lockMsg}`,
    `Writes Central Knot’s notes (agent) in Codex. notes (skill) and standup will wait: ${lockMsg}`,
  ], 'damaged record names Central Knot’s record for every kind, saved+waiting names Central Knot’s version, and written item carries its kind beside a same-named waiting item');
  open({ syncOn: false });
  assert.equal(await said({ held: [{ kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg }] }),
    `standup will wait: ${lockMsg} With Automatic sync off, Sync once brings it into line; a click on an item brings that item.`, 'Sync off sentence stays');
});

test('The Manage result reports held items, unread locations, stopped kinds and automatic adds truthfully, with History note only when something changed', async () => {
  const lockMsg = 'Codex’s skills folder (/home/.codex/skills) can’t be written. Once the folder’s permissions let it, Codex catches up when sync runs.';
  const tomlMsg = '/home/.codex/config.toml could not be read as TOML, so its servers are not offered and it is never written.';
  const stoppedMsg = 'The agents record is damaged. Nothing was written or deleted. Put the record back, then try again.';
  const scopedStopped = 'Central Knot’s agents record is damaged. No agents were changed. Put the record back, then try again.';
  const written = (name: string, of?: 'skills' | 'mcp' | 'agents') => ({ item: name, harness: 'codex-cli' as const, outcome: 'written' as const, message: '', ...(of ? { of } : {}) });
  const held = (name: string, message: string, of?: 'skills' | 'mcp' | 'agents') => ({ item: name, harness: 'codex-cli' as const, outcome: 'held' as const, message, ...(of ? { of } : {}) });
  // 1 held item alone: names item, bare reason below, warn true, no History note, no "No item there needed changing." or "(its row says why)".
  assert.deepEqual(doneWords('codex-cli', true, true, [held('standup', lockMsg, 'skills')]), {
    text: 'Central Knot manages Codex now. standup wasn’t changed.',
    reasons: [lockMsg], warn: true,
  });
  // 2–5 held items sharing 1 reason: names up to four, then first three and N more, with the shared reason once.
  assert.deepEqual(doneWords('codex-cli', true, true, [held('standup', lockMsg, 'skills'), held('todo', lockMsg, 'skills')]), {
    text: 'Central Knot manages Codex now. standup and todo weren’t changed.',
    reasons: [lockMsg], warn: true,
  });
  assert.deepEqual(doneWords('codex-cli', true, true, [held('alpha', lockMsg, 'skills'), held('beta', lockMsg, 'skills'), held('standup', lockMsg, 'skills'), held('todo', lockMsg, 'skills')]), {
    text: 'Central Knot manages Codex now. alpha, beta, standup and todo weren’t changed.',
    reasons: [lockMsg], warn: true,
  });
  assert.deepEqual(doneWords('codex-cli', true, true, [
    held('alpha', lockMsg, 'skills'), held('beta', lockMsg, 'skills'), held('gamma', lockMsg, 'skills'), held('standup', lockMsg, 'skills'), held('todo', lockMsg, 'skills'),
  ]), {
    text: 'Central Knot manages Codex now. alpha, beta, gamma and 2 more weren’t changed.',
    reasons: [lockMsg], warn: true,
  });
  // 2 held items of same name across two kinds with distinct reasons: each item named with kind before its reason.
  assert.deepEqual(doneWords('codex-cli', true, true, [held('notes', lockMsg, 'skills'), held('notes', tomlMsg, 'mcp')], [tomlMsg]), {
    text: 'Central Knot manages Codex now. notes (skill) and notes (MCP server) weren’t changed.',
    reasons: [['notes (skill)', `: ${lockMsg}`], ['notes (MCP server)', `: ${tomlMsg}`]], warn: true,
  });
  // Real result takes precedence over a duplicate held result for the same kind and item; what wasn't changed is its own sentence after writes.
  assert.deepEqual(doneWords('codex-cli', true, true, [held('notes', lockMsg, 'skills'), written('notes', 'skills'), held('notes', tomlMsg, 'mcp')]), {
    text: 'Central Knot manages Codex now: Central Knot’s version written there for 1 item. notes (MCP server) wasn’t changed.',
    note: 'Each change there is in History.', reasons: [tomlMsg], warn: true,
  });
  assert.deepEqual(doneWords('codex-cli', true, true, [written('notes', 'agents'), held('notes', lockMsg, 'skills'), held('standup', lockMsg, 'skills')]), {
    text: 'Central Knot manages Codex now: Central Knot’s version written there for 1 item. notes (skill) and standup weren’t changed.',
    note: 'Each change there is in History.', reasons: [lockMsg], warn: true,
  });
  // 0 owed items with an unread location: no "so nothing changed there", no History note.
  assert.deepEqual(doneWords('codex-cli', true, true, [], [tomlMsg]), {
    text: 'Central Knot manages Codex now.',
    reasons: [tomlMsg], warn: true,
  });
  // Automatic add alone and alongside a write: never says "No item there needed changing."
  assert.deepEqual(doneWords('codex-cli', true, true, [], [], 1), {
    text: 'Central Knot manages Codex now. Added 1 of Codex’s items to the Library because ‘Add found items automatically’ is on.',
    note: 'Each change there is in History.',
  });
  assert.deepEqual(doneWords('codex-cli', true, true, [written('notes', 'skills')], [], 2), {
    text: 'Central Knot manages Codex now: Central Knot’s notes is written there. Added 2 of Codex’s items to the Library because ‘Add found items automatically’ is on.',
    note: 'Each change there is in History.',
  });
  // 1 written item alongside a kind stopped on its own record: keeps single-write wording + History note + kind-scoped stopped reason.
  assert.deepEqual(doneWords('codex-cli', true, true, [written('notes', 'skills')], [scopedStopped]), {
    text: 'Central Knot manages Codex now: Central Knot’s notes is written there.',
    note: 'Each change there is in History.', reasons: [scopedStopped], warn: true,
  });

  // Wiring through manageTool: scopes damaged agents record to agents (never denying the skill write), distinguishes tool's own unread location from another tool's.
  open();
  const after = structuredClone(app.home!);
  after.sync = { ...after.sync, managed: ['claude-cli', 'codex-cli'] };
  after.skills = { ...after.skills, tools: ['claude-cli', 'codex-cli'] };
  after.mcp = { ...after.mcp, tools: ['claude-cli', 'codex-cli'], unread: ['claude-cli'], unreadReasons: { 'claude-cli': '/home/.claude.json could not be read.' } };
  after.agents = { ...after.agents, tools: ['claude-cli', 'codex-cli'], gate: { state: 'stopped', reason: stoppedMsg },
    unread: ['codex-cli'], unreadReasons: { 'codex-cli': 'Codex’s agents folder /home/.codex/agents is there but could not be read.' } };
  answers.manage = { view: after, did: [written('notes', 'skills')] };
  await manageTool('codex-cli', true, '/home');
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.note, app.outcome?.reasons], [
    'Central Knot manages Codex now: Central Knot’s notes is written there.',
    true, 'Each change there is in History.',
    [scopedStopped, 'Codex’s agents folder /home/.codex/agents is there but could not be read.'],
  ], 'reports kind-scoped stopped agents record and Codex’s unread agents folder, ignoring Claude Code’s unread MCP file');

  // A stopped kind the tool does not support (Antigravity does not hold agents) is omitted.
  const anti = structuredClone(after);
  anti.sync.present = ['claude-cli', 'antigravity-cli'];
  anti.sync.managed = ['claude-cli', 'antigravity-cli'];
  anti.skills.tools = ['claude-cli', 'antigravity-cli'];
  anti.mcp.tools = ['claude-cli', 'antigravity-cli'];
  anti.agents.tools = ['claude-cli'];
  answers.manage = { view: anti, did: [] };
  app.home = { ...app.home!, sync: { ...app.home!.sync, present: ['claude-cli', 'antigravity-cli'] } };
  app.harness = 'antigravity-cli';
  await manageTool('antigravity-cli', true, '/home');
  assert.deepEqual([app.outcome?.text, app.outcome?.warn, app.outcome?.reasons], [
    'Central Knot manages Antigravity now. No item there needed changing.', undefined, undefined,
  ], 'unsupported stopped kind is not reported for Antigravity');

  // Single waiting item gets its one-click file mark in the Manage question on Harnesses; History Manage result passes items/rows for bandMark.
  open();
  app.home!.skills = {
    ...app.home!.skills,
    items: [{ key: 'standup', name: 'standup', description: '', on: true, copies: { 'claude-cli': { hash: 'h1', directory: '/home/.claude/skills/standup', rootLabel: '~/.claude/skills' } }, except: [] }],
    library: { standup: { key: 'standup', name: 'standup', on: true, hash: 'h1', versions: [], except: [], applied: { 'claude-cli': 'h1' }, own: {} } },
  } as unknown as HomeView['skills'];
  answers.read = { counts: counts({ held: [{ kind: 'skill', key: 'standup', name: 'standup', reason: lockMsg }] }), plugins: false };
  await press('manage-codex-cli');
  const waitBtn = findNode(findById(rendered, 'manage-codex-cli-text')!, el => el.classList.contains('row-file-btn'));
  assert.ok(waitBtn, 'single waiting item in Manage question draws its file mark');
  // Harnesses and Overview pass items (for bold weight) without rows (no file panel wired there); History passes both items and rows.
  answers.manage = { view: after, did: [held('standup', lockMsg, 'skills')] };
  await manageTool('codex-cli', true, '/home');
  assert.deepEqual([app.outcome?.items, app.outcome?.rows], [['standup'], undefined], 'Harnesses Manage result passes items without rows');
  app.page = 'overview';
  await manageTool('codex-cli', true, '/home');
  assert.deepEqual([app.outcome?.items, app.outcome?.rows], [['standup'], undefined], 'Overview Manage result passes items without rows');
  app.page = 'history';
  await manageTool('codex-cli', true, '/home');
  assert.deepEqual([app.outcome?.items, app.outcome?.rows], [['standup'], [{ kind: 'skills', key: 'standup' }]], 'History Manage result passes items and rows for bandMark');
});

test('Overview Manage question omits History restore clause, namespaces marks beside Most used, coordinates file panels both ways, obeys Escape order, guards visit on changed reply, and offers Manage again on Overview', async () => {
  open();
  const held = { versions: [], except: [], applied: { 'claude-cli': 'h1' }, own: {} };
  const nowAt = new Date().toISOString();
  app.home!.skills = {
    ...app.home!.skills,
    items: [{ key: 'standup', name: 'standup', description: '', on: true, copies: { 'claude-cli': { hash: 'h1', directory: '/home/.claude/skills/standup', rootLabel: '~/.claude/skills' } }, except: [] }],
    library: { standup: { key: 'standup', name: 'standup', on: true, hash: 'h1', ...held } },
  } as unknown as HomeView['skills'];
  app.usage = { state: 'ready', gen: 1, data: { at: nowAt, tools: [{ tool: 'claude-cli', tells: { skill: 'sure' }, sessions: 3, recent: 3, used: [{ kind: 'skill', name: 'standup', last: nowAt, sessions: [0, 1, 2] }], from: nowAt }] } };
  app.page = 'overview';
  app.visit += 1;
  rerender();

  // Ask from Overview's left-out row: renders Managing Codex prefix without History's "(it can be restored here)" and marks Manage button aria-expanded.
  const one: JoinItem = { ...item('standup', 'write', 1), present: true };
  answers.read = { counts: counts({ kept: 1, written: 1, changing: [one] }), plugins: false };
  answers.copy = { files: ['SKILL.md'], directory: '/home/.codex/skills/standup', text: 'Codex standup.' };
  assert.equal(findById(rendered, 'overview-manage-codex-cli')?.attrs['aria-expanded'], 'false');
  await press('overview-manage-codex-cli');
  assert.equal(findById(rendered, 'overview-manage-codex-cli')?.attrs['aria-expanded'], 'true');
  const qText = textOf(findById(rendered, 'overview-manage-codex-cli-text'));
  assert.equal(qText, 'Managing Codex: Saves Codex’s copy of standup as a version, then replaces it in Codex with Central Knot’s version.');
  assert.doesNotMatch(qText, /can be restored here/);

  // Same stored item in Most used and Manage forecast has distinct mark IDs (no duplicate IDs).
  const ids: string[] = [];
  const walkIds = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const el = node as FakeNode;
    if (el.attrs?.id) ids.push(el.attrs.id);
    for (const child of el.children ?? []) walkIds(child);
  };
  walkIds(rendered);
  const dupes = ids.filter((id, at) => ids.indexOf(id) !== at);
  assert.deepEqual(dupes, [], 'no duplicate element IDs on Overview');
  const topMark = 'file-skills-standup';
  const manageVersion = 'file-skills-standup-manage';
  const manageCopy = 'file-left-out-skills-standup-codex-cli-manage';
  assert.ok(findById(rendered, topMark) && findById(rendered, manageVersion) && findById(rendered, manageCopy));

  // Opening Manage file panel opens #file-panel-overview-manage; opening Most used closes it and opens #file-panel-overview, and vice versa.
  await press(manageVersion);
  assert.deepEqual([!!findById(rendered, 'file-panel-overview-manage'), !!findById(rendered, 'file-panel-overview')], [true, false]);
  await press(topMark);
  assert.deepEqual([!!findById(rendered, 'file-panel-overview-manage'), !!findById(rendered, 'file-panel-overview')], [false, true]);
  // Escape with Most used file + Manage question open: 1st Escape closes Most used file (focuses topMark, keeps question); 2nd closes question (focuses opener).
  const esc = () => { const e = { key: 'Escape', defaultPrevented: false, preventDefault() { e.defaultPrevented = true; } }; dispatch('keydown', e); };
  esc();
  assert.deepEqual([findById(rendered, 'file-panel-overview'), !!findById(rendered, 'overview-manage-codex-cli-text'), findById(rendered, topMark)!.focused > 0], [undefined, true, true]);
  // Other direction: Manage file open, 1st Escape closes Manage file (focuses manageVersion, keeps question); 2nd closes question (focuses #overview-manage-codex-cli).
  await press(manageVersion);
  assert.ok(findById(rendered, 'file-panel-overview-manage'));
  esc();
  assert.deepEqual([findById(rendered, 'file-panel-overview-manage'), !!findById(rendered, 'overview-manage-codex-cli-text'), findById(rendered, manageVersion)!.focused > 0], [undefined, true, true]);
  esc();
  assert.deepEqual([findById(rendered, 'overview-manage-codex-cli-text'), findById(rendered, 'overview-manage-codex-cli')!.focused > 0], [undefined, true]);

  // Pressing Manage <Tool> a second time while its question is open closes the question without re-asking or disturbing unrelated state.
  const readCalls = () => asked.filter(call => call[0] === 'read').length;
  const readsBefore = readCalls();
  await press('overview-manage-codex-cli');
  assert.equal(findById(rendered, 'overview-manage-codex-cli')!.attrs['aria-expanded'], 'true');
  assert.equal(readCalls(), readsBefore + 1);
  // Open Most used file panel alongside the Manage question, then toggle Manage Codex closed: Most used file stays open!
  await press(topMark);
  assert.ok(findById(rendered, 'file-panel-overview'));
  await press('overview-manage-codex-cli');
  assert.deepEqual([
    findById(rendered, 'overview-manage-codex-cli-text'),
    findById(rendered, 'overview-manage-codex-cli')!.attrs['aria-expanded'],
    readCalls(),
    !!findById(rendered, 'file-panel-overview'),
    findById(rendered, 'overview-manage-codex-cli')!.focused > 0,
  ], [undefined, 'false', readsBefore + 1, true, true], 'second press closes Manage question without re-asking or closing unrelated file panel');
  esc(); // clean up Most used file panel

  // Works when ALL installed tools are left out.
  app.home!.sync.managed = [];
  rerender();
  await press('overview-manage-codex-cli');
  assert.ok(findById(rendered, 'overview-manage-codex-cli-confirm'));

  // Changed reply on Overview reopens Overview's question; but if visit changed mid-flight, it does NOT reopen.
  const changedNow = counts({ written: 1, changing: [item('standup', 'write')] });
  answers.manage = { changed: changedNow, view: null, did: [] };
  await press('overview-manage-codex-cli-confirm');
  assert.match(textOf(findById(rendered, 'overview-manage-codex-cli-text')), /^Changed since this was read; nothing was written\. Managing Codex:/);
  let releaseManage = () => {};
  const origManage = (globalThis as { window: { centralKnot: { manageTool: unknown } } }).window.centralKnot.manageTool;
  answers.manage = { changed: changedNow, view: null, did: [] };
  const pending = new Promise<void>(resolve => { releaseManage = resolve; });
  const prevAsk = asked.length;
  (globalThis as { window: { centralKnot: { manageTool: (...a: unknown[]) => Promise<unknown> } } }).window.centralKnot.manageTool = async (...a: unknown[]) => {
    asked.push(['manage', ...a]);
    await pending;
    return answers.manage;
  };
  try {
    const run = manageTool('codex-cli', true, '/home', { read: { counts: changedNow, plugins: false }, at: OVERVIEW_MANAGE });
    await settle();
    app.visit += 1;
    releaseManage();
    await run;
    assert.equal(findById(rendered, 'overview-manage-codex-cli-text'), undefined, 'stale changed reply after navigation does not reopen question');
    assert.ok(asked.length > prevAsk);
  } finally {
    (globalThis as { window: { centralKnot: { manageTool: unknown } } }).window.centralKnot.manageTool = origManage;
  }

  // Leaving a tool out on Overview offers Manage <Tool> again that opens Overview's question (not Harnesses card),
  // and Escape returns focus to #manage-again-<tool> while it stays on the page (falling back to the row button if gone).
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  rerender();
  const afterOff = structuredClone(app.home!);
  afterOff.sync.managed = ['claude-cli'];
  answers.manage = { view: afterOff, did: [] };
  await manageTool('codex-cli', false, '/home');
  const again = app.outcome!.act!;
  assert.deepEqual([again.id, again.label], ['manage-again-codex-cli', 'Manage Codex again']);
  answers.read = { counts: counts({ found: { skill: 1 } }), plugins: false };
  again.run();
  await settle();
  assert.match(textOf(findById(rendered, 'overview-manage-codex-cli-text')), /^Managing Codex: Changes no item in Codex\./);
  esc();
  assert.equal(findById(rendered, 'manage-again-codex-cli')!.focused > 0, true, 'Escape returns focus to Manage again button while still on page');
  // Pressing Cancel or Close on a question opened from Manage again also returns focus to #manage-again-<tool> (not the row link).
  again.run();
  await settle();
  await press('overview-manage-codex-cli-cancel');
  assert.equal((globalThis as { document: { activeElement?: FakeNode | null } }).document.activeElement?.attrs.id, 'manage-again-codex-cli', 'Cancel returns focus to Manage again button');
  answers.read = null;
  again.run();
  await settle();
  await press('overview-manage-codex-cli-close');
  assert.equal((globalThis as { document: { activeElement?: FakeNode | null } }).document.activeElement?.attrs.id, 'manage-again-codex-cli', 'Close returns focus to Manage again button');
  answers.read = { counts: counts({ found: { skill: 1 } }), plugins: false };
  // Reopen from Manage again, then drop the result band before Escape: focus falls back to the table row button.
  again.run();
  await settle();
  app.outcome = undefined;
  rerender();
  esc();
  assert.equal(findById(rendered, 'overview-manage-codex-cli')!.focused > 0, true, 'Escape falls back to row opener once band button is gone');

  // doneWords includes held/failed reasons in the band so Overview shows why without an item row.
  const heldRes = doneWords('codex-cli', true, true, [
    { item: 'standup', harness: 'codex-cli', outcome: 'held', message: 'Codex’s folder could not be written.' },
  ]);
  assert.equal(heldRes.text, 'Central Knot manages Codex now. standup wasn’t changed.');
  assert.equal(heldRes.warn, true);
  assert.equal(heldRes.note, undefined);
  assert.deepEqual(heldRes.reasons, ['Codex’s folder could not be written.']);
  app.usage = { state: 'reading', gen: 0 };
});

test('Manage question belongs to the selected tool, closes open or in-flight forecasts on tool switch or disappearance, renders in .harness-out-ask and never consumes Escape while hidden', async () => {
  open();
  app.harness = 'codex-cli';
  rerender();
  // 1. In-flight forecast cancelled by segment switch cannot redraw on Claude Code or reappear on return to Codex.
  let finishRead!: (value: unknown) => void;
  const ck = (globalThis as unknown as { window: { centralKnot: { whatJoiningDoes: (...args: unknown[]) => Promise<unknown> } } }).window.centralKnot;
  const origRead = ck.whatJoiningDoes;
  ck.whatJoiningDoes = () => new Promise(resolve => { finishRead = resolve; });
  try {
    findById(rendered, 'manage-codex-cli')!.click();
    assert.ok(findNode(rendered, el => el.classList.contains('harness-out-ask')), 'question sits in full-width .harness-out-ask');
    assert.equal(question(), 'Reading Codex…');
    goHarness('claude-cli');
    finishRead({ counts: counts({ found: { skill: 1 } }), plugins: false });
    await settle();
    assert.equal(question(), undefined, 'late forecast does not draw on Claude Code');
    // Escape while on Claude Code must NOT be consumed by a hidden Manage question.
    const esc = { key: 'Escape', defaultPrevented: false, preventDefault() { esc.defaultPrevented = true; } };
    dispatch('keydown', esc);
    assert.equal(esc.defaultPrevented, false, 'Escape is not consumed when no Manage question is open');
    // Returning to Codex does NOT bring the dropped question back.
    goHarness('codex-cli');
    assert.equal(question(), undefined, 'dropped forecast does not reappear on return');
  } finally {
    ck.whatJoiningDoes = origRead;
  }

  // 2. Hidden Manage question (e.g. home became locked while open) never consumes Escape.
  answers.read = { counts: counts({ found: { skill: 1 } }), plugins: false };
  await press('manage-codex-cli');
  assert.ok(question());
  app.home!.sync.access = { allowed: false, reason: 'Preview only' };
  const hiddenEsc = { key: 'Escape', defaultPrevented: false, preventDefault() { hiddenEsc.defaultPrevented = true; } };
  dispatch('keydown', hiddenEsc);
  assert.equal(hiddenEsc.defaultPrevented, false, 'Escape is not consumed when Manage question is hidden by lock');
  app.home!.sync.access = { allowed: true, reason: '' };

  // 3. Disappearance of selected tool via setHome drops the open Manage question and file panel.
  const withoutCodex = structuredClone(app.home!);
  withoutCodex.sync.present = ['claude-cli'];
  withoutCodex.snapshots = withoutCodex.snapshots.filter(s => s.harness === 'claude-cli');
  setHome(withoutCodex, { reload: false });
  rerender();
  assert.equal(question(), undefined, 'tool disappearing via setHome closes its Manage question');
});

test('Manage result belongs to its tool on Harnesses and never shows above another tool or carries across a background disappearance', async () => {
  const { listResult } = await import('../src/matrix.ts');
  const { showPage } = await import('../src/app.ts');

  // Item 1a: confirm Manage Codex, move to Library and then Claude Code while the pass runs; Codex's result must NOT show above Claude Code.
  open();
  answers.read = { counts: counts({ found: { skill: 1 } }), plugins: false };
  await press('manage-codex-cli');
  let finishManage!: (value: unknown) => void;
  const ck = (globalThis as unknown as { window: { centralKnot: { manageTool: (...args: unknown[]) => Promise<unknown> } } }).window.centralKnot;
  const origManage = ck.manageTool;
  ck.manageTool = () => new Promise(resolve => { finishManage = resolve; });
  try {
    findById(rendered, 'manage-codex-cli-confirm')!.click();
    showPage('library');
    goHarness('claude-cli', 'about');
    const joined = structuredClone(app.home!);
    joined.sync.managed = ['claude-cli', 'codex-cli'];
    finishManage({ view: joined, did: [] });
    await settle();
    assert.deepEqual([app.page, app.harness], ['harnesses', 'claude-cli']);
    assert.equal(app.outcome, undefined, 'navigated-away Codex Manage pass does not store a stale outcome');
    assert.deepEqual(listResult(), [], 'Codex Manage result must not show above Claude Code');
  } finally {
    ck.manageTool = origManage;
  }

  // Item 1b: leaving Codex out shows its result above Codex; a background read removing Codex must NOT carry Codex's result onto Claude Code.
  open();
  app.home!.sync.managed = ['claude-cli', 'codex-cli'];
  app.harness = 'codex-cli';
  rerender();
  const leftOutView = structuredClone(app.home!);
  leftOutView.sync.managed = ['claude-cli'];
  answers.manage = { view: leftOutView, did: [] };
  await press('manage-codex-cli');
  assert.ok(listResult().length > 0, 'leave-out result shows above Codex');
  assert.equal((app.outcome as { text?: string } | undefined)?.text, 'Codex is left out.', 'Harnesses leave-out band uses the single short sentence');
  const codexGone = structuredClone(leftOutView);
  codexGone.sync.present = ['claude-cli'];
  codexGone.snapshots = codexGone.snapshots.filter(s => s.harness === 'claude-cli');
  setHome(codexGone, { reload: false, background: true });
  rerender();
  assert.equal(app.harness, 'claude-cli');
  assert.equal(app.outcome, undefined, 'uninstalling Codex clears its stored Harnesses result');
  assert.deepEqual(listResult(), [], 'Codex leave-out result must not carry onto fallback Claude Code');
  // Even if a Harnesses outcome for Codex is held in state, outcomeShown hides it while viewing Claude Code.
  app.outcome = { page: 'harnesses', tool: 'codex-cli', band: true, text: 'Codex is left out.' };
  assert.deepEqual(listResult(), [], 'outcomeShown suppresses another tool’s Harnesses result');
  app.outcome = undefined;
});

test('An unrelated Harnesses tool disappearing on Refresh keeps Overview’s open Manage question and file panel open', async () => {
  const { showPage } = await import('../src/app.ts');
  const { manageOverviewFile } = await import('../src/managecard.ts');

  // Item 2: visit Claude Code on Harnesses, go to Overview, open Codex's Manage question and file; Claude Code disappearing on Refresh must keep Codex's Overview question and file open.
  open();
  app.harness = 'claude-cli';
  showPage('overview');
  answers.read = { counts: counts({ kept: 1, written: 1, changing: [{ ...item('standup', 'write', 1), present: true }] }), plugins: false };
  answers.copy = { files: ['SKILL.md'], text: 'Codex copy of standup.' };
  await askManage('codex-cli', OVERVIEW_MANAGE);
  await settle();
  rerender();
  findById(rendered, 'file-left-out-skills-standup-codex-cli-manage')!.click();
  await settle();
  rerender();
  assert.ok(findById(rendered, 'overview-manage-codex-cli-text'), 'Overview Codex question open before refresh');
  assert.ok(findById(rendered, 'file-panel-overview-manage'), 'Overview Codex file panel open before refresh');
  const claudeGone = structuredClone(app.home!);
  claudeGone.sync.present = ['codex-cli'];
  claudeGone.sync.managed = [];
  claudeGone.snapshots = claudeGone.snapshots.filter(s => s.harness === 'codex-cli');
  setHome(claudeGone, { reload: false });
  rerender();
  assert.ok(findById(rendered, 'overview-manage-codex-cli-text'), 'unrelated Claude Code disappearing keeps Overview Codex question open');
  assert.ok(manageOverviewFile(app.home).panel, 'unrelated Claude Code disappearing keeps Overview Codex file panel open');

  // Uninstalling Codex itself discards Overview's open Codex question and file so reinstalling Codex never resurrects the old forecast.
  const codexGone = structuredClone(claudeGone);
  codexGone.sync.present = [];
  codexGone.snapshots = [];
  setHome(codexGone, { reload: false });
  rerender();
  assert.equal(findById(rendered, 'overview-manage-codex-cli-text'), undefined, 'uninstalling Codex hides Overview Codex question');
  const codexBack = structuredClone(claudeGone);
  setHome(codexBack, { reload: false });
  rerender();
  assert.equal(findById(rendered, 'overview-manage-codex-cli-text'), undefined, 'reinstalling Codex does not resurrect stale Overview Manage question');
  assert.equal(manageOverviewFile(app.home).panel, undefined, 'reinstalling Codex does not resurrect stale Overview Manage file panel');
});
