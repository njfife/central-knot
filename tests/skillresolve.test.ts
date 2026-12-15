// Resolve skills' plan as worked examples on the rows' facts alone (src/skillresolve.ts): which skills are offered and why not,
// the newest copy picked only where it is told and loads everywhere another does, the presets, what the preview says, the plan
// it builds, and the snapshot Apply checks each skill against. What Apply does on disk is tests/skilltakeover.test.ts's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newItem, type LibraryItem } from '../src/library.ts';
import { initialDraft, isPresetActive, previewResolution, resolvableSkills, sameSnapshot, snapshotOf, withPreset } from '../src/skillresolve.ts';
import type { HarnessId, HomeView, LibraryFacts, SkillWay, ToolCopy } from '../src/types.ts';

const SIX: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
const copy = (hash: string, modified = '2026-12-01T00:00:00Z'): ToolCopy => ({ hash, modified, summary: `${hash} body`, lines: 4, folder: 'x', name: 'x', writable: true } as ToolCopy);
const item = (key: string, hash: string, extra: Partial<LibraryItem> = {}): LibraryItem =>
  ({ ...newItem(key, key), on: true, hash, versions: [{ hash, at: '2026-12-01T00:00:00Z', from: { how: 'found', harness: 'claude-cli' } }], ...extra });
const fact = (key: string, extra: Partial<LibraryFacts> = {}): LibraryFacts => ({ key, name: key, description: '', copies: {}, on: false, except: [], cannot: {}, edited: [], ...extra });
const shared = (hash: string, extra: Partial<Extract<SkillWay, { kind: 'shared' }>> = {}): SkillWay => ({ kind: 'shared', path: '/h/.agents/skills/x', hash, at: Date.parse('2026-12-02T00:00:00Z'), links: [], ...extra });
const link = (hash: string, extra: Partial<Extract<SkillWay, { kind: 'link' }>> = {}): SkillWay => ({ kind: 'link', path: '/h/.claude/skills/x', linkTo: '/ext/x', target: '/ext/x', hash, at: Date.parse('2026-12-03T00:00:00Z'), ...extra });
const differ = (latest?: string) => ({ click: { wait: 'choice' as const, ...(latest ? { latest } : {}) }, rule: { wait: 'choice' as const } }) as unknown as LibraryFacts['takeInAnswers'];
const same = (tool: HarnessId, hash: string) => ({ click: { take: { harness: tool, hash }, chosen: false }, rule: { take: { harness: tool, hash }, chosen: false } }) as unknown as LibraryFacts['takeInAnswers'];
function home(items: LibraryFacts[], library: Record<string, LibraryItem> = {}, readsFrom: HomeView['skills']['readsFrom'] = {}): HomeView {
  return { home: '/h', sync: { managed: SIX, writes: {} }, skills: { tools: SIX, items, library, readsFrom } } as unknown as HomeView;
}

test('Offered: found copies that differ, a found skill a tool links to, an On skill read from the shared folder; never one Off, one with an edit waiting, one a tool can’t read, or a copy that won’t be taken over', () => {
  const offered = resolvableSkills(home([
    fact('differ', { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ('a') }),
    fact('linked', { copies: { 'codex-cli': copy('l') }, way: { 'claude-cli': link('l') }, takeInAnswers: same('codex-cli', 'l') }),
    fact('read', { on: true, way: { 'codex-cli': shared('s') } }),
    fact('off', { way: { 'codex-cli': shared('s') } }),
    fact('edited', { on: true, edited: ['claude-cli'], way: { 'codex-cli': shared('s') } }),
    fact('unseen', { on: true, unseen: { 'pi-cli': 'can’t read' }, way: { 'codex-cli': shared('s') } }),
    fact('refused', { on: true, way: { 'codex-cli': shared('s', { refused: 'It holds a Git folder (.git).' }) } }),
    fact('plain', { copies: { 'claude-cli': copy('p') }, takeInAnswers: same('claude-cli', 'p') }),
  ], { read: item('read', 's'), off: { ...item('off', 's'), on: false }, edited: item('edited', 's'), unseen: item('unseen', 's'), refused: item('refused', 'r') }));
  assert.deepEqual(offered.map(skill => [skill.key, skill.attention, skill.needsChoice, !!skill.shared, skill.links.length]),
    [['differ', 'align', true, false, 0], ['linked', 'align', false, false, 1], ['read', 'optional', false, true, 0]]);
});

test('The newest copy is picked by itself only where its times tell it and every tool that loads another copy loads it; else the skill waits, saying why', () => {
  const blocked = fact('blocked', { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ('a'),
    choiceAllBlocks: { 'claude-cli': [{ tool: 'codex-cli', reason: 'no description' }] } });
  const tied = fact('tied', { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ() });
  const told = fact('told', { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ('b') });
  const skills = resolvableSkills(home([blocked, tied, told]));
  assert.deepEqual(skills.map(skill => [skill.key, skill.newest, skill.ambiguous]), [
    ['blocked', undefined, 'The newest copy can’t be loaded by Codex: choose a copy.'],
    ['tied', undefined, 'The copies were changed within a second of each other: choose a copy.'],
    ['told', { tool: 'codex-cli', hash: 'b' }, undefined]]);
  assert.deepEqual(Object.values(initialDraft(skills)).map(choice => choice.copy), ['skip', 'skip', { tool: 'codex-cli', hash: 'b' }]);
});

test('Presets: Include links and Include shared turn on every one that can be picked, and off again; a link that leads to a shared copy picked goes with it; Skip all leaves everything', () => {
  const both = fact('both', { on: true, way: { 'copilot-cli': shared('s', { links: [{ tool: 'claude-cli', path: '/h/.claude/skills/x', linkTo: '../../.agents/skills/x' }] }), 'claude-cli': link('s') } });
  const waiting = fact('waiting', { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ(), way: { 'pi-cli': link('c', { path: '/h/.pi/agent/skills/x' }) } });
  const skills = resolvableSkills(home([both, waiting], { both: item('both', 's') }));
  let draft = withPreset(skills, initialDraft(skills), 'links');
  assert.deepEqual([draft.both!.takeLinks, draft.waiting!.takeLinks, isPresetActive(skills, draft, 'links')], [['claude-cli'], [], true], 'a skill waiting for a choice of copy takes no link yet');
  draft = withPreset(skills, draft, 'shared');
  assert.deepEqual([draft.both!.takeShared, draft.both!.takeLinks, draft.waiting!.takeShared], [true, [], false], 'the link to the shared copy goes with it');
  assert.equal(withPreset(skills, draft, 'shared').both!.takeShared, false, 'pressed again, off');
  assert.deepEqual(withPreset(skills, draft, 'skip-all').both, { copy: 'keep', takeShared: false, takeLinks: [] });
});

test('The preview counts the tools written in the managed tools’ order, skips a tool that reads another’s folder that will hold a copy, and builds each skill’s steps: Add, Take over, one made current', () => {
  const found = fact('found', { copies: { 'codex-cli': copy('b'), 'claude-cli': copy('a') }, takeInAnswers: differ('a') });
  const adopted = fact('adopted', { on: true, copies: { 'claude-cli': copy('l'), 'codex-cli': copy('l') }, way: { 'pi-cli': shared('s'), 'copilot-cli': shared('s') } });
  const view = home([found, adopted], { adopted: item('adopted', 'l') }, { 'opencode-cli': 'claude-cli' });
  const skills = resolvableSkills(view), draft = withPreset(skills, initialDraft(skills), 'shared');
  draft.adopted = { ...draft.adopted!, adopt: 'shared' };
  const preview = previewResolution(skills, draft, view);
  assert.deepEqual(preview.plan.map(each => [each.key, each.takeIn, each.takeOver?.map(step => [step.tool, step.kind]), each.adopt]), [
    ['found', { tool: 'claude-cli', hash: 'a' }, undefined, undefined],
    ['adopted', undefined, [['copilot-cli', 'shared']], 'copilot-cli'],
  ]);
  // found: Codex's copy written over, Copilot CLI, Pi, Antigravity get one, OpenCode reads Claude Code's. adopted: every tool ends with the shared content.
  assert.deepEqual(preview.writes, [['claude-cli', 1], ['copilot-cli', 2], ['codex-cli', 2], ['pi-cli', 2], ['antigravity-cli', 1]]);
  // Kept anew: Codex's own copy of found; adopted's copies hold its current version already, and the shared one becomes it.
  assert.deepEqual([preview.active, preview.adopted, preview.versionsKept, preview.shared.map(each => each.name)], [2, 1, 1, ['adopted']]);
});

test('A skill’s snapshot changes with any copy (what it holds, where, when), the newest, how a tool has it another way, the item, the managed tools or any managed tool’s skills folder, and with nothing else', () => {
  const base = fact('x', { on: true, copies: { 'claude-cli': copy('a') }, way: { 'codex-cli': shared('s') } }), held = item('x', 'a');
  const folders = { roots: { 'claude-cli': { id: '1:2' }, 'codex-cli': { id: '1:3' }, 'pi-cli': { id: '1:4' } }, shared: '1:5' };
  const snap = (one: LibraryFacts, managed = SIX, at = held, where: HomeView['skills']['folders'] = folders) => snapshotOf(one, managed, at, where);
  const was = snap(base);
  assert.ok(sameSnapshot(was, snap({ ...base, description: 'said otherwise' })), 'its description is no part of it');
  assert.ok(!sameSnapshot(was, snap(base, SIX, held, { ...folders, roots: { ...folders.roots, 'pi-cli': { id: '9:9' } } })), 'nor even the folder of a tool it isn’t in: every managed tool’s');
  for (const [what, now] of [
    ['a copy', snap({ ...base, copies: { 'claude-cli': copy('a2') } })],
    ['a copy’s time', snap({ ...base, copies: { 'claude-cli': copy('a', '2026-12-09T00:00:00Z') } })],
    ['a copy’s place', snap({ ...base, copies: { 'claude-cli': { ...copy('a'), directory: '/elsewhere' } } })],
    ['the shared copy', snap({ ...base, way: { 'codex-cli': shared('s2') } })],
    ['a link to it', snap({ ...base, way: { 'codex-cli': shared('s', { links: [{ tool: 'pi-cli', path: '/p', linkTo: '/q' }] }) } })],
    ['why it won’t be taken over', snap({ ...base, way: { 'codex-cli': shared('s', { refused: 'It holds a Git folder (.git).' }) } })],
    ['another way of another kind', snap({ ...base, way: { ...base.way, 'pi-cli': { kind: 'pinned-root', path: '/pinned' } } })],
    ['a copy that can’t be read', snap({ ...base, unseen: { 'pi-cli': 'can’t read' } })],
    ['kept out', snap(base, SIX, { ...held, except: ['pi-cli'] })],
    ['the managed tools', snap(base, SIX.slice(0, 5))],
    ['an edit waiting', snap({ ...base, edited: ['claude-cli'] })],
    ['the newest', snap({ ...base, takeInAnswers: differ('a') })],
    ['the folder of a tool it is in', snap(base, SIX, held, { ...folders, roots: { ...folders.roots, 'claude-cli': { id: '9:9' } } })],
    ['the shared folder', snap(base, SIX, held, { ...folders, shared: '9:9' })],
    ['a tool’s skills folder that can’t be written now', snap(base, SIX, held, { ...folders, roots: { ...folders.roots, 'pi-cli': { id: '1:4', locked: true } } })],
    ['a tool’s skills folder made since', snap(base, SIX, held, { ...folders, roots: { ...folders.roots, 'antigravity-cli': { id: '1:6' } } })],
    ['a tool that can’t load the copy', snap({ ...base, cannot: { 'pi-cli': 'no description' } } as LibraryFacts)],
    ['a copy holding what no version keeps', snap({ ...base, copies: { 'claude-cli': { ...copy('a'), leftOut: '.git' } } })],
  ] as const) assert.ok(!sameSnapshot(was, now), what);
});

test('A copy taken over is made current only where every tool the skill is in can load it, as the copy chosen is: one a wanted tool can’t load is taken over and kept, never made current; a tool kept out is no reason', () => {
  const unloadable = fact('unloadable', { on: true, copies: { 'claude-cli': copy('l') }, way: { 'copilot-cli': shared('s', { cannot: ['codex-cli'] }) } });
  const keptOut = fact('kept', { on: true, copies: { 'claude-cli': copy('l') }, way: { 'copilot-cli': shared('s', { cannot: ['codex-cli'] }) } });
  const view = home([unloadable, keptOut], { unloadable: item('unloadable', 'l'), kept: item('kept', 'l', { except: ['codex-cli'] }) });
  const skills = resolvableSkills(view);
  assert.deepEqual(skills.map(skill => [skill.key, skill.shared?.adoptable]), [['unloadable', false], ['kept', true]]);
  const draft = withPreset(skills, initialDraft(skills), 'shared');
  for (const key of ['unloadable', 'kept']) draft[key] = { ...draft[key]!, adopt: 'shared' };
  const plan = previewResolution(skills, draft, view).plan;
  assert.deepEqual(plan.map(each => [each.key, each.takeOver?.map(step => step.tool), each.adopt]), [['unloadable', ['copilot-cli'], undefined], ['kept', ['copilot-cli'], 'copilot-cli']]);
});
