// Resolve skills' band and panel as drawn (src/skillresolveui.ts), on a fake DOM: the band and when it isn't drawn, the presets'
// pressed state under fixed labels, what the preview says, a choice that starts again when what it was made on changes, the
// "Choice set" mark, Cancel letting the draft go, and Apply sending the plan it previewed.
import assert from 'node:assert/strict';
import { lstat, mkdir, readFile, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { newItem, type LibraryItem } from '../src/library.ts';
import { skillsView } from '../src/skills.ts';
import { resolveSkills, undoResolution } from '../src/skilltakeover.ts';
import type { HarnessId, HomeView, LibraryFacts, SkillResolvePlanItem, SkillResolveResult, SkillResolveSteps, SkillUndoResolveResult, SkillWay, ToolCopy } from '../src/types.ts';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';
import { folderOf, put, sandbox, skillText } from './skillclicks.ts';

let sent = undefined as SkillResolvePlanItem[] | undefined;
let onResolve = async (plan: SkillResolvePlanItem[]): Promise<SkillResolveResult> => { sent = plan; return { items: plan.map(each => ({ key: each.key, name: each.name, status: 'done', message: '', made: ['e1'] })), results: [], writes: 1, made: ['e1'], reloads: [] }; };
let onUndo = async (_steps: SkillResolveSteps[]): Promise<SkillUndoResolveResult> => ({ undone: [], skipped: [], results: [], writes: 0, reloads: [] });
let onRefresh = async (): Promise<HomeView | null> => null;
const api = {
  onNavigate() {}, onSettingsChanged() {}, onSyncChanged() {}, onSaid() {}, getSettings: async () => null,
  resolveSkills: (plan: SkillResolvePlanItem[]) => onResolve(plan),
  undoSkillResolution: (steps: SkillResolveSteps[]) => onUndo(steps),
  refresh: () => onRefresh(),
};
installDom(api);
const { setRenderer, state } = await import('../src/app.ts');
const { forgetResolveUi, skillsResolveBand } = await import('../src/skillresolveui.ts');

const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
const copy = (hash: string): ToolCopy => ({ hash, modified: '2026-12-01T00:00:00Z', summary: `${hash} body`, lines: 4, folder: 'x', name: 'x', writable: true } as ToolCopy);
const item = (key: string, hash: string): LibraryItem => ({ ...newItem(key, key), on: true, hash, versions: [{ hash, at: '2026-12-01T00:00:00Z', from: { how: 'found', harness: 'claude-cli' } }] });
const fact = (key: string, extra: Partial<LibraryFacts>): LibraryFacts => ({ key, name: key, description: '', copies: {}, on: true, except: [], cannot: {}, edited: [], ...extra });
const shared = (hash: string): SkillWay => ({ kind: 'shared', path: '/fake/home/.agents/skills/x', hash, at: Date.parse('2026-12-02T00:00:00Z'), links: [] });
const link = (hash: string, linkTo = '/ext/x'): SkillWay => ({ kind: 'link', path: '/fake/home/.claude/skills/x', linkTo, target: linkTo, hash, at: Date.parse('2026-12-03T00:00:00Z') });
function homeOf(items: LibraryFacts[], library: Record<string, LibraryItem>): HomeView {
  const access = { allowed: true }, gate = { state: 'ready' }, empty = { tools: SIX, items: [], library: {}, access, gate, problems: [], unread: [], notices: [] };
  return { mode: 'custom', label: 'test', home: '/fake/home', snapshots: [], syncOn: true, readId: 1,
    sync: { managed: SIX, present: SIX, writes: {}, access, gate, caughtUp: [], arrived: [] },
    skills: { tools: SIX, items, library, access, gate, problems: [], unread: [], notices: [] }, mcp: empty, agents: empty, profiles: { profiles: [] } } as unknown as HomeView;
}
let root: FakeNode | null = null;
const draw = (kinds: readonly string[] = ['skills']) => { root = skillsResolveBand({ kinds }, state.home) as unknown as FakeNode | null; };
/** A select's value as drawn (its option marked selected), and a checkbox's tick. */
const valueOf = (id: string) => ((findById(root!, id)!.children as (FakeNode & { value?: string })[]).find(option => 'selected' in option.attrs))?.value;
const ticked = (id: string) => (findById(root!, id) as FakeNode & { checked?: boolean }).checked;
const change = (node: FakeNode, patch: Record<string, unknown>) => { Object.assign(node, patch); (node as unknown as { onchange: (event: unknown) => void }).onchange({ target: node }); };

test('A skill whose copies outside already match: a band on Skills that can be dismissed, none on All', () => {
  forgetResolveUi();
  state.home = homeOf([fact('matched', { way: { 'codex-cli': shared('h') } })], { matched: item('matched', 'h') });
  setRenderer(() => draw());
  draw(['skills', 'mcp', 'agents']);
  assert.equal(root, null, 'not on All');
  draw();
  assert.match(textOf(root!), /Manage matching copies of 1 skill across your tools/);
  findById(root!, 'skills-resolve-dismiss')!.click();
  assert.equal(root, null);
});

test('The panel: fixed preset labels with their pressed state, which content stays current offered once a differing copy is picked, the preview saying so, and Apply sending what it previewed', async () => {
  forgetResolveUi(); sent = undefined;
  state.home = homeOf([fact('dual', { way: { 'codex-cli': shared('s'), 'claude-cli': link('l') } })], { dual: item('dual', 'lib') });
  setRenderer(() => draw());
  draw();
  assert.match(textOf(root!), /Manage 1 skill across your tools · 1 link · 1 shared copy/);
  findById(root!, 'skills-resolve-open')!.click();
  const links = () => findById(root!, 'resolve-preset-links')!, sharedPreset = () => findById(root!, 'resolve-preset-shared')!;
  assert.deepEqual([textOf(links()), links().attrs['aria-pressed'], textOf(sharedPreset()), sharedPreset().attrs['aria-pressed']], ['Manage linked skills (1)', 'false', 'Manage shared skills (1)', 'false']);
  assert.equal(findById(root!, 'resolve-source-dual'), undefined, 'nothing picked yet: no content to choose');
  sharedPreset().click();
  assert.deepEqual([textOf(sharedPreset()), sharedPreset().attrs['aria-pressed']], ['Manage shared skills (1)', 'true']);
  change(findById(root!, 'resolve-source-dual')!, { value: 'shared' });
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /1 new current version/);
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /Moves 1 shared folder from .*agents\/skills into Central Knot\./);
  const all = findById(root!, 'resolve-preset-all')!;
  assert.equal(textOf(all), 'Add all to managed');
  all.click();
  assert.equal(sent, undefined, 'only Apply sends the plan');
  assert.equal(valueOf('resolve-source-dual'), 'shared');
  assert.equal(links().attrs['aria-pressed'], 'true');
  const preview = textOf(findById(root!, 'skills-resolve-preview')!);
  assert.match(preview, /Replaces 1 link with a managed copy\./);
  findById(root!, 'resolve-apply')!.click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual((sent as SkillResolvePlanItem[] | undefined)?.map(each => [each.key, each.takeOver?.map(step => step.kind), each.adopt]), [['dual', ['shared', 'link'], 'codex-cli']]);
});

test('A choice made on what changed since starts again, and the panel says so; the newest picked by itself goes once it isn’t the newest; a copy picked by hand says Choice set; Cancel lets it all go', () => {
  forgetResolveUi();
  const differ = (latest?: string) => ({ click: { wait: 'choice', ...(latest ? { latest } : {}) }, rule: { wait: 'choice' } }) as unknown as LibraryFacts['takeInAnswers'];
  const tied = fact('tied', { on: false, copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ() });
  const newer = fact('newer', { on: false, copies: { 'claude-cli': copy('c'), 'codex-cli': copy('d') }, takeInAnswers: differ('c') });
  const linked = (to: string, hash: string) => fact('linked', { way: { 'claude-cli': link(hash, to) } });
  state.home = homeOf([tied, newer, linked('/ext/x', 'l')], { linked: item('linked', 'lib') });
  setRenderer(() => draw());
  draw();
  findById(root!, 'skills-resolve-open')!.click();
  assert.equal(valueOf('resolve-copy-newer'), 'claude-cli:c', 'the newest picked by itself');
  assert.equal(valueOf('resolve-copy-tied'), 'skip', 'no newest told: it waits');
  change(findById(root!, 'resolve-copy-tied')!, { value: 'codex-cli:b' });
  assert.match(textOf(findById(root!, 'skills-resolve-list')!), /Choice set/);
  change(findById(root!, 'resolve-link-linked-claude-cli')!, { checked: true });
  assert.equal(ticked('resolve-link-linked-claude-cli'), true);
  // A refresh: the link points elsewhere now, and the newest is no longer told.
  state.home = homeOf([tied, { ...newer, takeInAnswers: differ() }, linked('/ext/y', 'l2')], { linked: item('linked', 'lib') });
  draw();
  assert.deepEqual([ticked('resolve-link-linked-claude-cli'), valueOf('resolve-copy-newer'), valueOf('resolve-copy-tied')],
    [false, 'skip', 'codex-cli:b'], 'only what changed starts again');
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /newer and linked changed since you chose, so their choices start again: look before you apply\./);
  findById(root!, 'resolve-cancel')!.click();
  assert.match(textOf(root!), /Manage 3 skills across your tools/);
  findById(root!, 'skills-resolve-open')!.click();
  assert.equal(valueOf('resolve-copy-tied'), 'skip', 'opened again, from the first choices');
});

test('Open, nothing is picked for a person by a refresh: after Skip all, a skill whose newest copy becomes told stays skipped (said “Skipped”, not waiting for a choice); details buttons name their skill', () => {
  forgetResolveUi();
  const differ = (latest?: string) => ({ click: { wait: 'choice', ...(latest ? { latest } : {}) }, rule: { wait: 'choice' } }) as unknown as LibraryFacts['takeInAnswers'];
  const tied = fact('tied', { on: false, copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ() });
  state.home = homeOf([tied], {});
  setRenderer(() => draw());
  draw();
  findById(root!, 'skills-resolve-open')!.click();
  findById(root!, 'resolve-preset-skip')!.click();
  assert.equal(findById(root!, 'resolve-details-tied')!.attrs['aria-label'], 'Show details of tied');
  state.home = homeOf([{ ...tied, takeInAnswers: differ('a'), copies: { 'claude-cli': copy('a'), 'codex-cli': { ...copy('b'), modified: '2026-11-01T00:00:00Z' } } }], {});
  draw();
  assert.equal(valueOf('resolve-copy-tied'), 'skip', 'still skipped');
  assert.match(textOf(findById(root!, 'skills-resolve-list')!), /Skipped/);
  assert.doesNotMatch(textOf(findById(root!, 'skills-resolve-list')!), /Needs a choice/);
});

test('Each row’s checkboxes are named for their skill too, so a screen reader tells one row’s from another’s', () => {
  forgetResolveUi();
  const one = fact('alpha', { copies: {}, way: { 'copilot-cli': shared('s'), 'claude-cli': link('l') } });
  state.home = homeOf([one], { alpha: item('alpha', 's') });
  setRenderer(() => draw());
  draw();
  findById(root!, 'skills-resolve-open')!.click();
  assert.equal(findById(root!, 'resolve-shared-alpha')!.attrs['aria-label'], 'Manage shared copy: alpha');
  assert.match(findById(root!, 'resolve-link-alpha-claude-cli')!.attrs['aria-label'] as string, /link.*: alpha$/);
});

test('On All, one skill whose only question is which copy to take shows no band (its row asks it); two, or one with a link to take over, do, and the Skills tab always does; a panel open stays open', () => {
  forgetResolveUi();
  const differ = () => ({ click: { wait: 'choice' }, rule: { wait: 'choice' } }) as unknown as LibraryFacts['takeInAnswers'];
  const one = fact('one', { on: false, copies: { 'claude-cli': copy('a'), 'copilot-cli': copy('b') }, takeInAnswers: differ() });
  const two = fact('two', { on: false, copies: { 'claude-cli': copy('c'), 'copilot-cli': copy('d') }, takeInAnswers: differ() });
  const all = ['skills', 'mcp', 'agents'];
  setRenderer(() => draw(all));
  state.home = homeOf([one], {});
  draw(all);
  assert.equal(root, null, 'no band on All for one copy question');
  draw(['skills']);
  assert.ok(findById(root!, 'skills-resolve-band'), 'the Skills tab offers it');
  state.home = homeOf([one, two], {});
  draw(all);
  assert.ok(findById(root!, 'skills-resolve-band'), 'two skills on All: the band');
  state.home = homeOf([{ ...one, way: { 'codex-cli': link('l') } }], {});
  draw(all);
  assert.ok(findById(root!, 'skills-resolve-band'), 'a link to take over on All: the band');
  // Opened, the panel stays as it is on All while one copy question is left.
  findById(root!, 'skills-resolve-open')!.click();
  state.home = homeOf([one], {});
  draw(all);
  assert.ok(findById(root!, 'skills-resolve-panel'), 'the panel open stays open');
  forgetResolveUi();
});

test('Choosing a copy a linked tool cannot load clears and disables that link checkbox with a tooltip explaining why', () => {
  forgetResolveUi();
  const differ = () => ({ click: { wait: 'choice' }, rule: { wait: 'choice' } }) as unknown as LibraryFacts['takeInAnswers'];
  const skill = fact('blocked', {
    on: false,
    copies: { 'codex-cli': copy('good'), 'antigravity-cli': copy('bad') },
    way: { 'pi-cli': link('lnk') },
    takeInAnswers: differ(),
    choiceAllBlocks: { 'antigravity-cli': [{ tool: 'pi-cli', reason: 'no description' }] },
  });
  state.home = homeOf([skill], {});
  setRenderer(() => draw());
  draw();
  findById(root!, 'skills-resolve-open')!.click();
  // Choose loadable copy -> Pi link checkbox is enabled and can be checked.
  change(findById(root!, 'resolve-copy-blocked')!, { value: 'codex-cli:good' });
  const linkCheck = () => findById(root!, 'resolve-link-blocked-pi-cli') as FakeNode & { disabled?: boolean };
  assert.equal(Boolean(linkCheck().disabled), false);
  change(linkCheck(), { checked: true });
  assert.equal(ticked('resolve-link-blocked-pi-cli'), true);
  // Switch to copy Pi cannot load -> checkbox clears and disables, and Manage linked skills preset does not say "Choose a copy first".
  change(findById(root!, 'resolve-copy-blocked')!, { value: 'antigravity-cli:bad' });
  assert.deepEqual([ticked('resolve-link-blocked-pi-cli'), Boolean(linkCheck().disabled)], [false, true]);
  assert.equal(findById(root!, 'resolve-preset-links')!.attrs.title, 'The chosen copy can’t be loaded by those tools');
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /1 skill across 4 tools/);
  assert.doesNotMatch(textOf(findById(root!, 'skills-resolve-preview')!), /Replaces 1 link/);
  // Same for Manage shared skills preset when a chosen copy can't load in the shared readers.
  const sharedBlocked = fact('shared-blocked', {
    on: false,
    copies: { 'claude-cli': copy('bad') },
    way: { 'codex-cli': shared('good') },
    takeInAnswers: differ(),
    choiceAllBlocks: { 'claude-cli': [{ tool: 'codex-cli', reason: 'no description' }] },
  });
  forgetResolveUi();
  state.home = homeOf([sharedBlocked], {});
  draw();
  findById(root!, 'skills-resolve-open')!.click();
  change(findById(root!, 'resolve-copy-shared-blocked')!, { value: 'claude-cli:bad' });
  assert.equal(findById(root!, 'resolve-preset-shared')!.attrs.title, 'The chosen copy can’t be loaded by those tools');
  forgetResolveUi();
});

test('Real-disk Apply and result-band Undo roundtrip through skillsResolveBand: post-preview edit leaves edited skill open while resolved sibling undoes byte for byte', { skip: process.platform === 'win32' && 'links as POSIX keeps them' }, async () => {
  forgetResolveUi();
  const prevResolve = onResolve, prevUndo = onUndo, prevRefresh = onRefresh;
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  const idle = async () => { for (let i = 0; i < 100 && state.busy; i++) await new Promise(r => setTimeout(r, 10)); };
  const readReal = async (): Promise<HomeView> => {
    const view = await skillsView(box.context, box.tools);
    const access = { allowed: true }, gate = { state: 'ready' }, empty = { tools: box.tools, items: [], library: {}, access, gate, problems: [], unread: [], notices: [] };
    return { mode: 'custom', label: 'test', home: box.home, snapshots: [], syncOn: true, readId: 1,
      sync: { managed: box.tools, present: box.tools, writes: {}, access, gate, caughtUp: [], arrived: [] },
      skills: view, mcp: empty, agents: empty, profiles: { profiles: [] } } as unknown as HomeView;
  };
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Newer Claude.', 'newer') }, [], 'newer');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Older Codex.', 'newer') }, [], 'newer');
    await utimes(join(folderOf(box, 'claude-cli', 'newer'), 'SKILL.md'), recent, recent);
    await utimes(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), old, old);
    const ext = join(box.home, 'ext/linked');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText('Linked body.', 'linked'));
    await symlink(ext, folderOf(box, 'claude-cli', 'linked'));
    onResolve = plan => resolveSkills(box.context, box.tools, plan);
    onUndo = steps => undoResolution(box.context, box.tools, steps);
    onRefresh = readReal;
    state.page = 'library';
    state.home = await readReal();
    setRenderer(() => draw());
    draw();
    findById(root!, 'skills-resolve-open')!.click();
    findById(root!, 'resolve-preset-all')!.click();
    // Edit linked target after preview -> only `newer` applies, panel stays open for `linked`, and outcome offers Undo for `newer`.
    await writeFile(join(ext, 'SKILL.md'), skillText('Edited after preview.', 'linked'));
    findById(root!, 'resolve-apply')!.click();
    await idle();
    assert.match(state.outcome?.text ?? '', /Resolved newer\. linked changed since the preview/);
    assert.equal(state.outcome?.act?.id, 'outcome-undo');
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), 'utf8'), skillText('Newer Claude.', 'newer'));
    assert.equal((await lstat(folderOf(box, 'claude-cli', 'linked'))).isSymbolicLink(), true);
    assert.ok(findById(root!, 'skills-resolve-panel'), 'panel remains open for the skill that changed');
    // Click Undo in the result band -> restores Codex's older copy byte for byte.
    state.outcome!.act!.run();
    await idle();
    assert.match(state.outcome?.text ?? '', /Undid 1 step\./);
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'newer'), 'SKILL.md'), 'utf8'), skillText('Older Codex.', 'newer'));
  } finally {
    onResolve = prevResolve; onUndo = prevUndo; onRefresh = prevRefresh;
    state.outcome = undefined;
    forgetResolveUi();
    await box.cleanup();
  }
});
