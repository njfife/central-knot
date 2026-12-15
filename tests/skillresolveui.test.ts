// Resolve skills' band and panel as drawn (src/skillresolveui.ts), on a fake DOM: the band and when it isn't drawn, the presets'
// pressed state under fixed labels, what the preview says, a choice that starts again when what it was made on changes, the
// "Choice set" mark, Cancel letting the draft go, and Apply sending the plan it previewed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newItem, type LibraryItem } from '../src/library.ts';
import type { HarnessId, HomeView, LibraryFacts, SkillResolvePlanItem, SkillWay, ToolCopy } from '../src/types.ts';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';

let sent = undefined as SkillResolvePlanItem[] | undefined;
const api = {
  onNavigate() {}, onSettingsChanged() {}, onSyncChanged() {}, onSaid() {}, getSettings: async () => null,
  resolveSkills: async (plan: SkillResolvePlanItem[]) => { sent = plan; return { items: plan.map(each => ({ key: each.key, name: each.name, status: 'done', message: '', made: ['e1'] })), results: [], writes: 1, made: ['e1'], reloads: [] }; },
  refresh: async () => null,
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
  assert.match(textOf(root!), /1 skill has a shared copy or a link that matches Central Knot/);
  findById(root!, 'skills-resolve-dismiss')!.click();
  assert.equal(root, null);
});

test('The panel: fixed preset labels with their pressed state, which content stays current offered once a differing copy is picked, the preview saying so, and Apply sending what it previewed', async () => {
  forgetResolveUi(); sent = undefined;
  state.home = homeOf([fact('dual', { way: { 'codex-cli': shared('s'), 'claude-cli': link('l') } })], { dual: item('dual', 'lib') });
  setRenderer(() => draw());
  draw();
  assert.match(textOf(root!), /1 skill needs bringing into line: 1 link, 1 shared copy\./);
  findById(root!, 'skills-resolve-open')!.click();
  const links = () => findById(root!, 'resolve-preset-links')!, sharedPreset = () => findById(root!, 'resolve-preset-shared')!;
  assert.deepEqual([textOf(links()), links().attrs['aria-pressed'], textOf(sharedPreset()), sharedPreset().attrs['aria-pressed']], ['Include links (1)', 'false', 'Include shared (1)', 'false']);
  assert.equal(findById(root!, 'resolve-source-dual'), undefined, 'nothing picked yet: no content to choose');
  sharedPreset().click();
  assert.deepEqual([textOf(sharedPreset()), sharedPreset().attrs['aria-pressed']], ['Include shared (1)', 'true']);
  change(findById(root!, 'resolve-source-dual')!, { value: 'shared' });
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /makes 1 copy outside current/);
  assert.match(textOf(findById(root!, 'skills-resolve-preview')!), /Moves 1 folder of .* into Central Knot’s keeping, as it is: other apps that read that folder won’t find it there until you undo it\./);
  links().click();
  const preview = textOf(findById(root!, 'skills-resolve-preview')!);
  assert.match(preview, /Replaces 1 link with Central Knot’s copy; what it leads to stays as it is\. Undo makes it again\./);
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
  assert.match(textOf(root!), /needs? bringing into line/);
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
  assert.equal(findById(root!, 'resolve-shared-alpha')!.attrs['aria-label'], 'Take over shared copy: alpha');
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
